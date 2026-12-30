import { createGuidanceBanner, createMaskOverlay, createExportTargetMarker, showToast } from '../ui/overlays.js';
import { elementBounds, isVisible, viewportRect } from './edges.js';

const ignored = '#wos-guidance-banner,#wos-pdf-floating-widget,#wos-mask-overlay,#wos-export-target-marker';

export function startElementPicker(onSelect, onCancel) {
  const banner = createGuidanceBanner('🎯', '移动鼠标高亮选择区块 · 点击锁定', ['↑ 选父级', 'Esc 退出']);
  const mask = createMaskOverlay();
  const marker = createExportTargetMarker();
  let current, point, frame, expanded = false;
  const observer = new ResizeObserver(schedule);

  function hit(x, y) {
    let el = document.elementFromPoint(x, y);
    if (!el || el.closest(ignored)) return null;
    // A transparent overlay can still receive pointer events.
    if (!isVisible(el)) {
      el = document.elementsFromPoint(x, y).find(node => !node.closest(ignored) && isVisible(node));
      if (!el) return null;
    }
    // SVG paths often cover only a small part of the visible icon or chart.
    return el.ownerSVGElement || el;
  }

  function highlight(target) {
    if (current !== target) {
      observer.disconnect();
      current?.classList.remove('wos-element-highlighted');
      current = target;
      if (current) {
        current.classList.add('wos-element-highlighted');
        observer.observe(current);
      }
    }
    const bounds = current?.isConnected && elementBounds(current);
    const rect = bounds ? viewportRect(bounds) : null;
    mask.update(rect);
    marker.update(rect, current?.tagName.toLowerCase());
  }

  function schedule() {
    if (!point || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      highlight(expanded && current?.isConnected ? current : hit(point.x, point.y));
    });
  }

  function onMouseMove(event) {
    if (point?.x === event.clientX && point?.y === event.clientY) return;
    if (expanded) banner.update('🎯', '移动鼠标高亮选择区块 · 点击锁定', ['↑ 选父级', 'Esc 退出']);
    point = { x: event.clientX, y: event.clientY };
    expanded = false;
    schedule();
  }

  function onClick(event) {
    if (event.target.closest(ignored)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    // Re-test at click time in case scrolling or a layout shift changed the hit.
    const selected = expanded && current?.isConnected ? current : hit(event.clientX, event.clientY);
    if (!selected || !elementBounds(selected)) return;
    stop();
    onSelect(selected);
  }

  function onKeyDown(event) {
    if (event.key === 'ArrowUp' && point) {
      event.preventDefault();
      const target = expanded ? current : hit(point.x, point.y);
      const parent = target?.parentElement;
      if (!parent || parent === document.body || parent === document.documentElement) return;
      expanded = true;
      highlight(parent);
      banner.update('🎯', `已扩大至父级元素: <${parent.tagName.toLowerCase()}> · 点击确认锁定`, ['↑ 选父级', 'Esc 退出']);
    } else if (event.key === 'Escape') {
      stop();
      onCancel();
      showToast('已退出选择', 'info', 1500);
    }
  }

  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  function stop() {
    listeners.abort();
    observer.disconnect();
    cancelAnimationFrame(frame);
    current?.classList.remove('wos-element-highlighted');
    marker.remove();
    mask.remove();
    banner.remove();
  }

  document.addEventListener('mousemove', onMouseMove, options);
  document.addEventListener('click', onClick, options);
  document.addEventListener('keydown', onKeyDown, options);
  window.addEventListener('resize', schedule, options);
  window.addEventListener('scroll', schedule, options);
}
