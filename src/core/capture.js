import { getSafeScale, pageBatches } from './memory.js';
import { freezeCaptureScroll } from './scroll.js';
import { renderSelection, yieldToBrowser, waitForRenderableAssets } from './renderer.js';
import { planPdfPages } from './pagination.js';
import { getJsPdfInstance, createPdfWriter, downloadCanvasAsImage } from './encoder.js';
import { showToast } from '../ui/overlays.js';
import { createExportJob } from '../ui/progress.js';

// 获取页面标题生成文件名（智能过滤学术网站冗余后缀）
function getCleanFileName() {
  const heading = document.querySelector('h1') || document.querySelector('h2') || document.title;
  let titleText = typeof heading === 'string' ? heading : (heading.innerText || document.title);
  titleText = titleText
    .replace(/\s*[-_–|]\s*(Web of Science|Clarivate|Nature|ScienceDirect|SpringerLink|Wiley Online Library|PubMed|IEEE Xplore|CNKI|知网|百度学术|核心合集).*$/i, '')
    .trim();

  const clean = titleText
    .replace(/[\\/:*?"<>|\r\n]+/g, '_')
    .replace(/\s+/g, '_')
    .substring(0, 70);
  return clean ? `${clean}.pdf` : 'Academic_Document.pdf';
}

function getRequestedFileName(fileName) {
  const clean = String(fileName || '').trim()
    .replace(/\.(pdf|png|jpe?g)$/i, '')
    .replace(/[\\/:*?"<>|\r\n]+/g, '_')
    .replace(/\s+/g, '_')
    .substring(0, 70);
  return clean ? `${clean}.pdf` : getCleanFileName();
}

async function resolveMargins(outputFormat, mode, saved) {
  const defaults = outputFormat !== 'pdf' ? { top: 0, bottom: 0, left: 0, right: 0 }
    : mode === 'a4' ? { top: 12, bottom: 12, left: 10, right: 10 }
    : { top: 6, bottom: 6, left: 6, right: 6 };
  if (saved === undefined && chrome.storage?.local) {
    saved = (await chrome.storage.local.get(['wos_margins']))?.wos_margins;
  }
  return Object.fromEntries(Object.entries(defaults).map(([edge, fallback]) => {
    const value = saved?.[edge];
    const n = Number(value);
    return [edge, value == null || value === '' || !Number.isFinite(n) ? fallback : Math.max(0, Math.min(50, n))];
  }));
}

// A4 rectangles can be rendered in batches at a higher scale than a single
// canvas allows. Keep each slice in the same page coordinate system.
async function renderLongPdf(target, settings, pdfOptions) {
  const { capture, job, margins, requestedScale } = settings;
  const ratio = (297 - margins.top - margins.bottom) / (210 - margins.left - margins.right);
  const scale = getSafeScale({ width: capture.width, height: capture.width * ratio }, requestedScale);
  if (scale < 0.75) throw new Error('选区过宽，请缩小范围');
  const size = { width: Math.floor(capture.width * scale), height: Math.floor(capture.height * scale) };
  const layout = planPdfPages(size, { mode: 'a4', margins, scale, targetElement: target, capture });
  const batches = pageBatches(size.width, layout.ends);
  const writer = createPdfWriter(layout, pdfOptions);
  for (const { start, end, first, after } of batches) {
    job.stage(`正在分段渲染第 ${first + 1}–${after} 页，共 ${layout.ends.length} 页`, 35 + 60 * first / layout.ends.length);
    const { canvas } = await renderSelection(target, {
      ...settings, scale, pixelHeight: end - start,
      capture: { ...capture, y: capture.y + start / scale, height: (end - start) / scale }
    });
    try {
      await writer.append(canvas, after);
    } finally {
      canvas.width = 0;
    }
  }
  return { writer, scale, pages: layout.ends.length };
}

async function renderFile(target, settings, pdfOptions, mode) {
  const { capture, outputFormat, margins, job, requestedScale } = settings;
  const size = capture || { width: target.scrollWidth, height: target.scrollHeight };
  const limit = getSafeScale(size, requestedScale, outputFormat === 'pdf' ? null : margins);
  if (capture && outputFormat === 'pdf' && mode === 'a4' && limit < requestedScale) {
    return renderLongPdf(target, settings, pdfOptions);
  }
  if (limit < 0.75) throw new Error('选区过大，请缩小范围或使用 A4 页面矩形');
  job.stage('2 / 4 · 渲染选区，复杂页面可能需要更久', 30);
  const { canvas, scale, clonedBoundaries } = await renderSelection(target, { ...settings, scale: limit });
  try {
    job.stage('3 / 4 · 编码文件', 35);
    await yieldToBrowser();
    job.check();
    if (outputFormat !== 'pdf') {
      await downloadCanvasAsImage(canvas, pdfOptions.fileName, outputFormat, job);
      return { scale, width: canvas.width, height: canvas.height };
    }
    const layout = planPdfPages(canvas, { mode, margins, scale, targetElement: target, clonedBoundaries, capture });
    if (mode !== 'a4' && layout.page.format === 'a4') showToast('选区超出单页尺寸上限，已切换 A4 分页');
    const writer = createPdfWriter(layout, pdfOptions);
    await writer.append(canvas);
    return { writer, scale, pages: layout.ends.length };
  } finally {
    canvas.width = 0;
  }
}

export async function exportSelection(target, options) {
  const { captureRect: capture, fullScroll, exportMode: mode, losslessPng: usePng, outputFormat } = options;
  const requested = Number(options.resolutionScale);
  const requestedScale = Number.isFinite(requested) && requested > 0 ? Math.min(4, requested) : 2;
  const primary = document.getElementById('wos-btn-auto-export');
  const job = createExportJob();
  let scrollLock;
  try {
    // Lock before the first asynchronous yield. All exit paths share cleanup.
    scrollLock = freezeCaptureScroll();
    primary?.classList.add('loading');
    const JsPDFClass = getJsPdfInstance();
    if (typeof html2canvas === 'undefined' || (outputFormat === 'pdf' && !JsPDFClass)) {
      throw new Error('导出组件未加载，请刷新页面重试');
    }
    job.stage('1 / 4 · 准备页面与图片', 10);
    await yieldToBrowser();
    job.check();
    const margins = await resolveMargins(outputFormat, mode, options.margins);
    job.check();
    await waitForRenderableAssets(target, capture, job.signal);
    job.check();
    const fileName = getRequestedFileName(options.fileName);
    const result = await renderFile(target,
      { job, capture, fullScroll, scrollLock, outputFormat, usePng, requestedScale, margins },
      { JsPDFClass, job, fileName, margins, usePng }, mode);
    if (result.writer) {
      job.stage('4 / 4 · 开始下载', 100);
      await yieldToBrowser();
      result.writer.save();
    }
    const dimensions = result.pages ? `${result.pages} 页` : `${result.width} × ${result.height} px`;
    showToast(`✅ ${outputFormat.toUpperCase()} · ${dimensions} · ${result.scale.toFixed(2)}× · ${job.elapsed()} s · 已开始下载`, 'success', 4000);
    return true;
  } catch (err) {
    if (job.cancelled || err?.name === 'AbortError') {
      showToast('已取消导出，选区已保留', 'info', 3000);
    } else {
      console.error('导出异常:', err);
      showToast('❌ 生成失败: ' + (err?.message || '未知错误'), 'warning', 4000);
    }
    return false;
  } finally {
    primary?.classList.remove('loading');
    job.close();
    scrollLock?.restore();
  }
}
