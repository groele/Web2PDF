export function hideExtensionUi() {
  const elements = Array.from(document.querySelectorAll(
    '#wos-mask-overlay,#wos-guidance-banner,#wos-pdf-floating-widget,#wos-picker-banner,#wos-smart-preview,#wos-toast-message,#wos-export-target-marker,#wos-region-adjuster,#wos-region-adjuster-panel'
  ));
  const states = elements.map(el => ({ el, visibility: el.style.visibility }));
  elements.forEach(el => { el.style.visibility = 'hidden'; });
  return () => states.forEach(({ el, visibility }) => { el.style.visibility = visibility; });
}

// --- 聚光灯暗色遮罩系统 (4-Panel Spotlight Mask) ---
export function createMaskOverlay() {
  let overlay = document.getElementById('wos-mask-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'wos-mask-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.setAttribute('data-html2canvas-ignore', 'true');
    overlay.innerHTML = `
      <div class="wos-mask-panel top"></div>
      <div class="wos-mask-panel bottom"></div>
      <div class="wos-mask-panel left"></div>
      <div class="wos-mask-panel right"></div>
    `;
    document.documentElement.appendChild(overlay);
  }
  const topPanel = overlay.querySelector('.top');
  const bottomPanel = overlay.querySelector('.bottom');
  const leftPanel = overlay.querySelector('.left');
  const rightPanel = overlay.querySelector('.right');

  const update = (rect) => {
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      topPanel.style.height = '100vh';
      bottomPanel.style.top = '100vh';
      leftPanel.style.width = '0';
      rightPanel.style.left = '100vw';
      return;
    }
    const t = Math.max(0, rect.top);
    const b = Math.max(0, rect.top + rect.height);
    const l = Math.max(0, rect.left);
    const r = Math.max(0, rect.left + rect.width);
    const h = Math.max(0, rect.height);

    topPanel.style.height = `${t}px`;
    bottomPanel.style.top = `${b}px`;
    leftPanel.style.top = `${t}px`;
    leftPanel.style.height = `${h}px`;
    leftPanel.style.width = `${l}px`;
    rightPanel.style.top = `${t}px`;
    rightPanel.style.height = `${h}px`;
    rightPanel.style.left = `${r}px`;
  };

  const remove = () => {
    overlay.remove();
  };

  return { update, remove, element: overlay };
}

// --- 顶部流程引导横幅 (Top Guidance Banner) ---
export function createGuidanceBanner(icon, text, shortcuts = []) {
  let banner = document.getElementById('wos-guidance-banner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'wos-guidance-banner';
    banner.setAttribute('data-html2canvas-ignore', 'true');
    document.documentElement.appendChild(banner);
  }
  const iconNode = document.createElement('span');
  iconNode.className = 'wos-guidance-icon';
  const textNode = document.createElement('span');
  textNode.className = 'wos-guidance-text';
  const badges = document.createElement('div');
  badges.className = 'wos-guidance-badges';
  banner.replaceChildren(iconNode, textNode, badges);
  const renderContent = (curIcon, curText, curShortcuts) => {
    // Dragging and scrolling repeatedly request the same guidance.
    if (iconNode.textContent !== curIcon) iconNode.textContent = curIcon;
    if (textNode.textContent !== curText) textNode.textContent = curText;
    if (badges.childElementCount === curShortcuts.length &&
        curShortcuts.every((key, i) => badges.children[i].textContent === key)) return;
    badges.replaceChildren(...curShortcuts.map(key => {
      const badge = document.createElement('span');
      badge.className = 'wos-guidance-key';
      badge.textContent = key;
      return badge;
    }));
  };
  renderContent(icon, text, shortcuts);
  return {
    update(newIcon, newText, newShortcuts = []) {
      renderContent(newIcon, newText, newShortcuts);
    },
    remove() {
      banner?.remove();
    }
  };
}

export function createExportTargetMarker() {
  const marker = document.createElement('div');
  marker.id = 'wos-export-target-marker';
  marker.setAttribute('aria-hidden', 'true');
  marker.setAttribute('data-html2canvas-ignore', 'true');
  marker.hidden = true;
  marker.innerHTML = '<span class="wos-export-target-marker__label"><i></i><b>将导出此区域</b></span>';
  document.documentElement.appendChild(marker);

  const label = marker.querySelector('b');
  return {
    update(rect, tag) {
      marker.hidden = !rect;
      if (!rect) return;
      Object.assign(marker.style, {
        left: rect.left + 'px', top: rect.top + 'px',
        width: rect.width + 'px', height: rect.height + 'px'
      });
      marker.classList.toggle('wos-marker-flip-label', rect.top < 38);
      const text = `<${tag}> ${rect.width} × ${rect.height} px · 点击锁定`;
      if (label.textContent !== text) label.textContent = text;
    },
    remove() { marker.remove(); }
  };
}

// --- 轻量 Toast 提示 ---
export function showToast(message, type = 'info', duration = 2500) {
  let toast = document.getElementById('wos-toast-message');
  if (toast) toast.remove();

  toast = document.createElement('div');
  toast.id = 'wos-toast-message';
  toast.setAttribute('data-html2canvas-ignore', 'true');
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  toast.className = type;
  toast.innerText = message;
  document.body.appendChild(toast);
  if (duration <= 0) return;
  setTimeout(() => {
    if (toast && toast.parentNode) {
      toast.parentNode.removeChild(toast);
    }
  }, duration);
}
