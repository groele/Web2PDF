export function getJsPdfInstance() {
  if (window.jspdf && window.jspdf.jsPDF) return window.jspdf.jsPDF;
  if (typeof jsPDF !== 'undefined') return jsPDF;
  return null;
}

function setPdfMetadata(pdf, fileName) {
  pdf.setProperties({
    title: fileName.replace(/\.pdf$/i, ''),
    subject: 'Exported webpage region',
    creator: 'Web Region PDF Exporter'
  });
}

// --- 高保真直出 PDF 引擎 ---
export async function downloadCanvasAsImage(canvas, fileName, outputFormat, job) {
  const isPng = outputFormat === 'png';
  const mimeType = isPng ? 'image/png' : 'image/jpeg';
  const extension = isPng ? 'png' : 'jpg';
  const blob = await new Promise(resolve => canvas.toBlob(resolve, mimeType, isPng ? undefined : 0.96));
  if (!blob) throw new Error('无法编码图片');
  job?.check();
  job?.stage('4 / 4 · 开始下载', 100);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileName.replace(/\.pdf$/i, '')}.${extension}`;
  link.style.display = 'none';
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

async function encodeCanvas(canvas, mimeType, quality) {
  const blob = await new Promise(resolve => canvas.toBlob(resolve, mimeType, quality));
  if (!blob) throw new Error('无法编码图片，请缩小选区或降低倍率');
  return new Uint8Array(await blob.arrayBuffer());
}

// jsPDF needs a binary string, with one code unit per byte. Native conversion
// avoids passing every byte as an argument. Bound the temporary Base64 string.
export function pngChunkString(data, fallback) {
  if (data.length <= 65536 && typeof data.toBase64 === 'function') return atob(data.toBase64());
  return fallback(data);
}

// Canvas-generated, non-interlaced RGB PNGs already contain the zlib
// stream PDF needs for FlateDecode with PNG prediction. Leave all other
// layouts (including transparency) to the bundled jsPDF decoder.
function useCanvasPngStream(pdf) {
  const decode = pdf.processPNG;
  const toBinary = pdf.__addimage__?.arrayBufferToBinaryString;
  if (!decode || !toBinary || !pdf.decode?.FLATE_DECODE) return;
  pdf.processPNG = function (bytes, index, alias, compression) {
    const fallback = () => decode.call(this, bytes, index, alias, compression);
    if (!(bytes instanceof Uint8Array) || bytes.length < 45) return fallback();
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    // jsPDF has identified the PNG signature. Check the IHDR layout.
    if (view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452 ||
        bytes[24] !== 8 || bytes[25] !== 2 || bytes[26] || bytes[27] || bytes[28]) return fallback();
    const width = view.getUint32(16);
    const height = view.getUint32(20);
    const chunks = [];
    for (let offset = 33; offset + 12 <= bytes.length;) {
      const length = view.getUint32(offset);
      const type = view.getUint32(offset + 4);
      const end = offset + 8 + length;
      if (end + 4 > bytes.length) return fallback();
      if (type === 0x49444154) { // IDAT
        chunks.push(pngChunkString(bytes.subarray(offset + 8, end), toBinary));
      } else if (type === 0x49454e44 && chunks.length) { // IEND
        return {
          alias, index, width, height, data: chunks.join(''),
          colorSpace: 'DeviceRGB', bitsPerComponent: 8, filter: pdf.decode.FLATE_DECODE,
          decodeParameters: '/Predictor 15 /Colors 3 /BitsPerComponent 8 /Columns ' + width
        };
      } else if (type === 0x74524e53 || !(bytes[offset + 4] & 32)) {
        // tRNS or an unexpected critical chunk.
        return fallback();
      }
      offset = end + 4;
    }
    return fallback();
  };
}

export function createPdfWriter({ page, widthMm, ends }, { JsPDFClass, fileName, margins, usePng, job }) {
  const pdf = new JsPDFClass(page);
  setPdfMetadata(pdf, fileName);
  if (usePng) useCanvasPngStream(pdf);
  let next = 0;

  async function append(canvas, after = ends.length) {
    const source = after === next + 1 ? canvas : document.createElement('canvas');
    const start = ends[next - 1] ?? 0;
    if (ends[after - 1] - start !== canvas.height) throw new Error('分页尺寸已变化，请重试');
    try {
      let ctx;
      if (source !== canvas) {
        source.width = canvas.width;
        ctx = source.getContext('2d', { alpha: false });
        if (!ctx) throw new Error('分页画布分配失败，请降低倍率');
      }
      let top = 0;
      for (; next < after; next++) {
        const height = ends[next] - start - top;
        job.stage(`3 / 4 · 正在编码第 ${next + 1} / ${ends.length} 页`, 35 + 60 * next / ends.length);
        if (ctx) {
          if (source.height !== height) source.height = height;
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, source.width, height);
          ctx.drawImage(canvas, 0, top, canvas.width, height, 0, 0, source.width, height);
        }
        const bytes = await encodeCanvas(source, usePng ? 'image/png' : 'image/jpeg', usePng ? undefined : 0.96);
        job.check();
        if (next) pdf.addPage();
        pdf.addImage(bytes, usePng ? 'PNG' : 'JPEG', margins.left, margins.top,
          widthMm, height * widthMm / canvas.width, 'page-' + (next + 1), 'FAST');
        top += height;
      }
    } finally {
      if (source !== canvas) source.width = 0;
    }
  }

  return {
    append,
    save() {
      job.check();
      if (next !== ends.length) throw new Error('分页尚未完成');
      pdf.save(fileName);
    }
  };
}
