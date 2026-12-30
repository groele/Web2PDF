import { bindDrag } from './drag.js';
import { elementBounds, pageWidth, pageHeight, viewportRect } from './edges.js';
import { createMaskOverlay, createGuidanceBanner, showToast } from '../ui/overlays.js';
import { findScrollCaptureTarget } from './detector.js';

export function openRegionAdjuster(target, options, source, { onClose, onRepick, onExport }) {
  const scrollTarget = findScrollCaptureTarget(target);
  let fullScroll = Boolean(scrollTarget);
  const initialCoords = elementBounds(target);
  if (!initialCoords) {
    onClose();
    showToast('选区不可见，请重新选择', 'warning');
    return;
  }
  const state = { ...initialCoords, dragging: null };
  const MIN_SIZE = 1;
  let exportPending = false;
  let estimatedHeight = 0;
  if (scrollTarget) {
    let extra = 0;
    for (const element of scrollTarget.querySelectorAll('*')) {
      if (/(auto|scroll|overlay)/.test(getComputedStyle(element).overflowY)) extra = Math.max(extra, element.scrollHeight - element.clientHeight);
    }
    estimatedHeight = Math.max(scrollTarget.scrollHeight, scrollTarget.getBoundingClientRect().height + extra);
  }

  // 遮罩与顶部引导条
  const maskOverlay = createMaskOverlay();
  const bannerPrompt = source === 'smart'
    ? '已自动识别正文主体 · 拖动手柄调整选区 · Enter 确认导出'
    : '已锁定选区 · 拖动手柄调整边界 · 拖动框体平移 · Enter 确认导出';
  const guidanceBanner = createGuidanceBanner(source === 'smart' ? '✨' : '📐', bannerPrompt, ['Enter 导出', '方向键 微调', 'Esc 取消']);

  // 选区调整框
  const adjuster = document.createElement('div');
  adjuster.id = 'wos-region-adjuster';
  adjuster.setAttribute('data-html2canvas-ignore', 'true');
  adjuster.innerHTML = `
    <div class="wos-region-move-surface" data-edge="move" title="按住拖动平移整个选区"></div>
    <div class="wos-region-frame"></div>
    <div class="wos-region-hud">
      <span class="wos-region-hud-dot"></span>
      <span class="wos-region-hud-dim">0 × 0 px</span>
      <span class="wos-region-hud-meta"></span>
    </div>
    <button type="button" class="wos-region-handle top" data-edge="top" aria-label="拖动调整上边缘" title="拖动调整上边缘"><i></i></button>
    <button type="button" class="wos-region-handle bottom" data-edge="bottom" aria-label="拖动调整下边缘" title="拖动调整下边缘"><i></i></button>
    <button type="button" class="wos-region-handle left" data-edge="left" aria-label="拖动调整左边缘" title="拖动调整左边缘"><i></i></button>
    <button type="button" class="wos-region-handle right" data-edge="right" aria-label="拖动调整右边缘" title="拖动调整右边缘"><i></i></button>
    <button type="button" class="wos-region-handle top-left" data-edge="top-left" aria-label="拖动调整左上角" title="拖动调整左上角"></button>
    <button type="button" class="wos-region-handle top-right" data-edge="top-right" aria-label="拖动调整右上角" title="拖动调整右上角"></button>
    <button type="button" class="wos-region-handle bottom-left" data-edge="bottom-left" aria-label="拖动调整左下角" title="拖动调整左下角"></button>
    <button type="button" class="wos-region-handle bottom-right" data-edge="bottom-right" aria-label="拖动调整右下角" title="拖动调整右下角"></button>
  `;

  // 智能吸附操作面板
  const panel = document.createElement('div');
  panel.id = 'wos-region-adjuster-panel';
  panel.setAttribute('data-html2canvas-ignore', 'true');
  panel.innerHTML = `
    <div class="wos-region-size-inputs">
      <span>宽</span><input type="number" data-size="width" aria-label="选区宽度" min="1" step="1">
      <span>× 高</span><input type="number" data-size="height" aria-label="选区高度" min="1" step="1">
      <span>px</span>
    </div>
    <button type="button" data-action="reset-size" title="恢复为最初识别/选取的尺寸">↺ 原始尺寸</button>
    <div class="wos-region-divider"></div>
    <button type="button" data-action="export" title="导出此选区 (Enter)">导出文件 ↗</button>
    <button type="button" data-action="repick" title="重新在页面上选择区块">重选</button>
    <button type="button" data-action="cancel" aria-label="取消选区" title="取消并退出 (Esc)">✕</button>
  `;
  document.documentElement.append(adjuster, panel);

  if (scrollTarget) {
    const mode = document.createElement('select');
    mode.className = 'wos-region-scroll-mode';
    mode.setAttribute('aria-label', '截图范围模式');
    mode.innerHTML = '<option value="scroll">完整滚动区域（自动展开全部内容）</option><option value="page">页面矩形（手动调整大小）</option>';
    panel.querySelector('.wos-region-size-inputs').before(mode);
    mode.addEventListener('change', () => { drag.finish(); fullScroll = mode.value === 'scroll'; render(); });
  }

  const hud = adjuster.querySelector('.wos-region-hud');
  const hudDim = hud.querySelector('.wos-region-hud-dim');
  const hudMeta = hud.querySelector('.wos-region-hud-meta');
  const widthInput = panel.querySelector('[data-size="width"]');
  const heightInput = panel.querySelector('[data-size="height"]');

  const handles = adjuster.querySelectorAll('.wos-region-handle, .wos-region-move-surface');
  const resetButton = panel.querySelector('[data-action="reset-size"]');
  const formatLabel = `${options.outputFormat.toUpperCase()} · ${options.resolutionScale}×`;
  let renderedMode;
  const render = () => {
    if (exportPending) return;
    if (renderedMode !== fullScroll) {
      renderedMode = fullScroll;
      guidanceBanner.update(fullScroll ? '📜' : '📐', fullScroll
        ? '将导出整个滚动容器（包括标题）· 高度为估算，文件尺寸以实际展开为准'
        : '拖动边缘自动吸附 · 按住 Alt 自由调整 · 方向键微调', ['Enter 导出', 'Esc 取消']);
      resetButton.disabled = widthInput.disabled = heightInput.disabled = fullScroll;
      handles.forEach(el => {
        el.hidden = fullScroll;
        el.style.display = fullScroll ? 'none' : '';
      });
      hudMeta.textContent = fullScroll ? '完整滚动区域' : formatLabel;
    }

    // Read layout before updating any overlay position or input values.
    const panelWidth = panel.offsetWidth || 360;
    const panelHeight = panel.offsetHeight || 44;
    const viewRect = fullScroll ? scrollTarget.getBoundingClientRect() : viewportRect(state);
    if (!fullScroll) {
      const maxWidth = String(pageWidth() - state.left);
      const maxHeight = String(pageHeight() - state.top);
      if (widthInput.max !== maxWidth) widthInput.max = maxWidth;
      if (heightInput.max !== maxHeight) heightInput.max = maxHeight;
    }
    const width = String(Math.round(viewRect.width));
    const height = String(Math.round(fullScroll ? estimatedHeight : viewRect.height));
    if (document.activeElement !== widthInput && widthInput.value !== width) widthInput.value = width;
    if (document.activeElement !== heightInput && heightInput.value !== height) heightInput.value = height;
    const dimensions = `${width} × ${fullScroll ? '约 ' : ''}${height} px`;
    if (hudDim.textContent !== dimensions) hudDim.textContent = dimensions;
    hud.classList.toggle('flipped', viewRect.top < 42);
    Object.assign(adjuster.style, {
      left: `${viewRect.left}px`, top: `${viewRect.top}px`,
      width: `${viewRect.width}px`, height: `${viewRect.height}px`
    });
    maskOverlay.update(viewRect);

    let panelTop = viewRect.top + viewRect.height + 12;
    if (panelTop + panelHeight > window.innerHeight - 12) {
      panelTop = viewRect.top - panelHeight - 12;
    }
    if (panelTop < 12) {
      panelTop = window.innerHeight - panelHeight - 16;
    }
    let panelLeft = viewRect.left + (viewRect.width - panelWidth) / 2;
    panelLeft = Math.max(12, Math.min(window.innerWidth - panelWidth - 12, panelLeft));

    panel.style.top = `${Math.max(12, Math.min(window.innerHeight - panelHeight - 12, panelTop))}px`;
    panel.style.left = `${panelLeft}px`;
    panel.style.bottom = 'auto';
    panel.style.right = 'auto';
  };

  const drag = bindDrag({
    state, handles, adjuster, render,
    pending: () => exportPending,
    disabled: () => fullScroll || exportPending
  });

  const close = () => {
    onClose();
    drag.dispose();
    adjuster.remove();
    panel.remove();
    maskOverlay.remove();
    guidanceBanner.remove();
    document.removeEventListener('keydown', onKeyDown, true);
  };

  const triggerExport = async () => {
    if (exportPending) return;
    if (!(fullScroll ? scrollTarget : target).isConnected) {
      showToast('原区域已被页面移除，请重选', 'warning');
      return;
    }
    drag.finish();
    if (!fullScroll) applySize();
    const captureRect = {
      x: Math.max(0, state.left),
      y: Math.max(0, state.top),
      width: Math.min(state.right - state.left, pageWidth() - state.left),
      height: Math.min(state.bottom - state.top, pageHeight() - state.top)
    };
    if (captureRect.width < 1 || captureRect.height < 1) {
      showToast('页面范围已变化，请重新选择', 'warning');
      return;
    }
    exportPending = true;
    panel.setAttribute('aria-busy', 'true');
    panel.querySelectorAll('button,input,select').forEach(el => { el.disabled = true; });
    let success = false;
    try {
      success = await onExport(fullScroll ? scrollTarget : document.documentElement, {
        ...options, fullScroll, captureRect: fullScroll ? undefined : captureRect
      });
    } finally {
      exportPending = false;
      if (success) close();
      else {
        panel.removeAttribute('aria-busy');
        panel.querySelectorAll('button,input,select').forEach(el => { el.disabled = false; });
        renderedMode = undefined;
        render();
        panel.querySelector('[data-action="export"]').focus({ preventScroll: true });
      }
    }
  };

  const onKeyDown = (event) => {
    if (exportPending) return;
    if (event.key === 'Escape') {
      close();
      showToast('已取消选区', 'info', 1500);
      return;
    }
    if (event.key === 'Enter' && !['INPUT', 'SELECT', 'BUTTON'].includes(document.activeElement?.tagName)) {
      event.preventDefault();
      triggerExport();
      return;
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
      if (fullScroll || ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName) || document.activeElement?.isContentEditable) return;
      event.preventDefault();
      const step = event.shiftKey ? 10 : 1;
      const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
      const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
      const edge = document.activeElement?.dataset?.edge;
      if (edge && edge !== 'move') {
        if (edge.includes('left')) state.left = Math.max(0, Math.min(state.right - MIN_SIZE, state.left + dx));
        if (edge.includes('right')) state.right = Math.min(pageWidth(), Math.max(state.left + MIN_SIZE, state.right + dx));
        if (edge.includes('top')) state.top = Math.max(0, Math.min(state.bottom - MIN_SIZE, state.top + dy));
        if (edge.includes('bottom')) state.bottom = Math.min(pageHeight(), Math.max(state.top + MIN_SIZE, state.bottom + dy));
      } else {
        const x = Math.max(-state.left, Math.min(dx, pageWidth() - state.right));
        const y = Math.max(-state.top, Math.min(dy, pageHeight() - state.bottom));
        state.left += x; state.right += x; state.top += y; state.bottom += y;
      }
      render();
    }
  };


  const applySize = () => {
    const w = Number(widthInput.value);
    const h = Number(heightInput.value);
    if (Number.isFinite(w) && w >= MIN_SIZE) {
      state.right = Math.min(pageWidth(), state.left + w);
    }
    if (Number.isFinite(h) && h >= MIN_SIZE) {
      state.bottom = Math.min(pageHeight(), state.top + h);
    }
    widthInput.value = String(Math.round(state.right - state.left));
    heightInput.value = String(Math.round(state.bottom - state.top));
    render();
  };
  [widthInput, heightInput].forEach(input => {
    input.addEventListener('change', applySize);
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter') { event.preventDefault(); applySize(); input.blur(); }
    });
  });

  panel.addEventListener('click', (event) => {
    if (exportPending) return;
    const action = event.target.closest('button')?.dataset.action;
    if (action === 'export') {
      triggerExport();
    } else if (action === 'reset-size') {
      state.left = initialCoords.left;
      state.top = initialCoords.top;
      state.right = initialCoords.right;
      state.bottom = initialCoords.bottom;
      render();
    } else if (action === 'repick') {
      close();
      onRepick();
    } else if (action === 'cancel') {
      close();
      showToast('已取消选区', 'info', 1500);
    }
  });

  document.addEventListener('keydown', onKeyDown, true);
  render();
}
