import { collectBoundaries } from './pagination.js';
import { createRenderCanvas, getSafeScale } from './memory.js';
import { prepareCaptureClone } from './clone.js';
import { createScrollCapturePlan, expandScrollCapture } from './scroll.js';
import { hideExtensionUi } from '../ui/overlays.js';

export async function waitForRenderableAssets(targetElement, capture, signal) {
  const cleanups = [];
  const imageTasks = Array.from(targetElement.querySelectorAll('img'))
    .filter(img => {
      if (img.complete) return false;
      if (!capture || img.loading !== 'lazy') return true;
      // Offscreen lazy images may never load while capture scroll is locked.
      const rect = img.getBoundingClientRect();
      const left = capture.x - window.scrollX;
      const top = capture.y - window.scrollY;
      return rect.right > left && rect.left < left + capture.width
        && rect.bottom > top && rect.top < top + capture.height;
    })
    .map(img => new Promise(resolve => {
      img.addEventListener('load', resolve, { once: true });
      img.addEventListener('error', resolve, { once: true });
      cleanups.push(() => { img.removeEventListener('load', resolve); img.removeEventListener('error', resolve); });
    }));
  const fontsReady = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  let timer;
  try {
    await Promise.race([
      Promise.allSettled([fontsReady, ...imageTasks]),
      new Promise(resolve => {
        signal.addEventListener('abort', resolve, { once: true });
        cleanups.push(() => signal.removeEventListener('abort', resolve));
      }),
      new Promise(resolve => { timer = setTimeout(resolve, 2500); })
    ]);
  } finally {
    clearTimeout(timer);
    cleanups.forEach(cleanup => cleanup());
  }
}

// Yield between expensive stages. html2canvas itself cannot be interrupted safely.
export const yieldToBrowser = () => new Promise(resolve => setTimeout(resolve, 0));

export async function renderSelection(targetElement, { capture, requestedScale, scale, outputFormat, margins, usePng, job, scrollLock, fullScroll, pixelHeight }) {
  let canvas, cloneFrame, scrollPlan, clonedBoundaries;
  const restoreExtensionUi = hideExtensionUi();
  try {
    document.getElementById('wos-toast-message')?.remove();

    job.check();
    if (!targetElement.isConnected) throw new Error('选中的内容已被页面移除，请重新选择');
    if (fullScroll) {
      scrollPlan = createScrollCapturePlan(targetElement);
      scrollPlan.mark();
    }

    await yieldToBrowser();
    job.check();
    const renderOptions = {
      scale,
      useCORS: true,
      allowTaint: false,
      logging: false,
      backgroundColor: '#ffffff',
      onclone: (doc, root) => {
        cloneFrame = doc.defaultView.frameElement;
        job.check();
        scrollLock.restoreClone(doc);
        if (scrollPlan) {
          expandScrollCapture(doc, root, scrollPlan);
          prepareCaptureClone(doc, root);
          const bounds = root.getBoundingClientRect();
          scale = getSafeScale(bounds, requestedScale, outputFormat === 'pdf' ? null : margins);
          if (scale < 0.75) throw new Error('滚动内容过长，请缩小范围后导出');
          renderOptions.scale = scale;
          renderOptions.width = Math.ceil(bounds.width);
          renderOptions.height = Math.ceil(bounds.height);
          if (outputFormat === 'pdf') clonedBoundaries = collectBoundaries(root);
        } else prepareCaptureClone(doc);
        canvas = createRenderCanvas(renderOptions, outputFormat, margins, usePng, pixelHeight);
        if (canvas) renderOptions.canvas = canvas;
      },
      windowWidth: scrollLock.viewport.width,
      windowHeight: scrollLock.viewport.height,
      scrollX: scrollLock.viewport.x,
      scrollY: scrollLock.viewport.y,
      ...(capture ? { x: capture.x, y: capture.y, width: capture.width, height: capture.height } : {})
    };
    canvas = await html2canvas(capture ? document.documentElement : targetElement, renderOptions);

    job.check();
    if (!canvas.width || !canvas.height) throw new Error('导出范围为空，请重新选择');
    return { canvas, scale, clonedBoundaries };
  } catch (error) {
    if (canvas) canvas.width = 0;
    throw error;
  } finally {
    scrollPlan?.restore();
    cloneFrame?.remove();
    restoreExtensionUi();
  }
}
