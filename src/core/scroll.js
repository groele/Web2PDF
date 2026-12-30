export function createScrollCapturePlan(root) {
  const expandNodes = new Set([root]);
  const descendants = root.querySelectorAll('*');
  for (const element of descendants) {
    if (element.clientHeight > 0 && element.scrollHeight > element.clientHeight + 2
      && /(auto|scroll|overlay)/.test(getComputedStyle(element).overflowY)) {
      for (let node = element; node && root.contains(node); node = node.parentElement) expandNodes.add(node);
    }
  }
  const attribute = 'data-wos-capture-' + Math.random().toString(36).slice(2);
  const nodes = [root, ...descendants].filter(element => expandNodes.has(element));
  const geometry = nodes.map((element, index) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return { index, element, width: rect.width,
      scrollbar: Math.max(0, element.offsetWidth - element.clientWidth - parseFloat(style.borderLeftWidth || 0) - parseFloat(style.borderRightWidth || 0)),
      paddingRight: parseFloat(style.paddingRight) || 0 };
  });
  return { geometry, attribute,
    mark() { geometry.forEach(entry => entry.element.setAttribute(attribute, String(entry.index))); },
    restore() { geometry.forEach(entry => entry.element.removeAttribute(attribute)); }
  };
}

export function expandScrollCapture(clonedDocument, root, plan) {
  const nodes = [root];
  for (const element of root.querySelectorAll(`[${plan.attribute}]`)) {
    nodes[Number(element.getAttribute(plan.attribute))] = element;
  }
  if (plan.geometry.some(entry => !nodes[entry.index])) throw new Error('滚动区域结构已变化，请重新选择后导出');
  const set = (element, property, value) => element.style.setProperty(property, value, 'important');
  set(root, 'bottom', 'auto');
  // Preserve computed content width when removing a scrollbar.
  for (const entry of plan.geometry) {
    const element = nodes[entry.index];
    set(element, 'box-sizing', 'border-box');
    set(element, 'width', entry.width + 'px');
    set(element, 'min-width', entry.width + 'px');
    set(element, 'max-width', entry.width + 'px');
    if (entry.scrollbar) {
      set(element, 'scrollbar-gutter', 'auto');
      set(element, 'padding-right', (entry.paddingRight + entry.scrollbar) + 'px');
    }
    set(element, 'overflow', 'visible');
    set(element, 'max-height', 'none');
    set(element, 'height', 'auto');
    set(element, 'flex-shrink', '0');
    element.scrollTop = 0;
    element.scrollLeft = 0;
  }
  for (const element of [root, ...root.querySelectorAll('*')]) {
    if (clonedDocument.defaultView.getComputedStyle(element).position === 'sticky') {
      set(element, 'position', 'relative');
      set(element, 'top', 'auto');
      set(element, 'bottom', 'auto');
    }
  }
  // Work from inner scroll areas outwards; offsetHeight includes padding/borders.
  for (const entry of [...plan.geometry].reverse()) {
    const element = nodes[entry.index];
    const height = Math.max(element.scrollHeight + element.offsetHeight - element.clientHeight, element.getBoundingClientRect().height);
    set(element, 'height', Math.ceil(height) + 'px');
  }
  // Its position inside the page should not constrain the isolated capture.
  set(root, 'bottom', 'auto');
  set(root, 'max-height', 'none');
}

export function freezeCaptureScroll() {
  const viewport = { x: window.scrollX, y: window.scrollY, width: document.documentElement.clientWidth, height: window.innerHeight };
  const positions = new Map();
  const attribute = 'data-wos-scroll-' + Math.random().toString(36).slice(2);
  for (const element of document.querySelectorAll('*')) {
    if (element.scrollHeight > element.clientHeight || element.scrollWidth > element.clientWidth) {
      const id = String(positions.size);
      positions.set(element, { left: element.scrollLeft, top: element.scrollTop, id });
    }
  }
  for (const [element, position] of positions) element.setAttribute(attribute, position.id);
  const prevent = event => {
    if (event.cancelable) event.preventDefault();
    event.stopImmediatePropagation();
    event.stopPropagation();
  };
  const keydown = event => {
    if (!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','PageUp','PageDown','Home','End',' '].includes(event.key)) return;
    // Keep the progress dialog's keyboard-accessible cancel action working.
    if (event.key === ' ' && event.target?.closest?.('#wos-export-progress button')) return;
    prevent(event);
  };
  const keepPosition = event => {
    const element = event.target;
    if (element === document || element === document.documentElement || element === document.body) {
      if (window.scrollX !== viewport.x || window.scrollY !== viewport.y) {
        window.scrollTo({ left: viewport.x, top: viewport.y, behavior: 'instant' });
      }
    } else {
      const position = positions.get(element);
      if (position && (element.scrollLeft !== position.left || element.scrollTop !== position.top)) {
        element.scrollTo({ ...position, behavior: 'instant' });
      }
    }
  };
  window.addEventListener('wheel', prevent, { capture: true, passive: false });
  window.addEventListener('touchmove', prevent, { capture: true, passive: false });
  window.addEventListener('keydown', keydown, true);
  window.addEventListener('scroll', keepPosition, true);
  // Scroll events may be delayed in background tabs or by page scripts.
  const restorePositions = () => {
    if (window.scrollX !== viewport.x || window.scrollY !== viewport.y) window.scrollTo({ left: viewport.x, top: viewport.y, behavior: 'instant' });
    for (const [element, position] of positions) {
      if (element.isConnected && (element.scrollLeft !== position.left || element.scrollTop !== position.top)) element.scrollTo({ left: position.left, top: position.top, behavior: 'instant' });
    }
  };
  const watchdog = setInterval(restorePositions, 50);
  return {
    viewport,
    restoreClone(doc) {
      if (!positions.size) return;
      const byId = Array.from(positions.values());
      for (const element of doc.querySelectorAll(`[${attribute}]`)) {
        const position = byId[element.getAttribute(attribute)];
        element.scrollLeft = position.left;
        element.scrollTop = position.top;
        element.removeAttribute(attribute);
      }
    },
    restore() {
      clearInterval(watchdog);
      restorePositions();
      for (const element of positions.keys()) element.removeAttribute(attribute);
      window.removeEventListener('wheel', prevent, true);
      window.removeEventListener('touchmove', prevent, true);
      window.removeEventListener('keydown', keydown, true);
      window.removeEventListener('scroll', keepPosition, true);
    }
  };
}
