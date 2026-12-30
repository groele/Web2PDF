import { showToast } from './overlays.js';

export function createWidget(prefs, launch, busy) {
  // --- 悬浮操作胶囊更新 ---
  function getOutputLabel() {
    return prefs.outputFormat === 'pdf' ? 'PDF' : prefs.outputFormat.toUpperCase();
  }

  function updateFloatingBadge() {
    const label = document.querySelector('#wos-btn-auto-export > span');
    if (label && !busy()) label.textContent = `智能导出 ${getOutputLabel()}`;
    const badge = document.getElementById('wos-quick-badge');
    if (badge) {
      const modeText = prefs.exportMode === 'a4' ? 'A4 纸' : '自适应';
      badge.textContent = `${prefs.resolutionScale}x · ${prefs.outputFormat === 'pdf' ? modeText : getOutputLabel()}`;
      badge.disabled = prefs.outputFormat !== 'pdf';
    }
  }
  function initFloatingWidget() {
    if (document.getElementById('wos-pdf-floating-widget')) return;

    const widget = document.createElement('div');
    widget.id = 'wos-pdf-floating-widget';
    widget.innerHTML = `
      <span class="wos-widget-logo-icon" title="展开 PDF 导出助手">📄</span>
      <button class="wos-widget-btn primary" id="wos-btn-auto-export" title="识别主体，调整范围后确认导出">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="margin-right:2px">
          <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
        </svg>
        <span>智能导出 ${getOutputLabel()}</span>
      </button>

      <button class="wos-widget-btn secondary" id="wos-btn-pick-export" title="点击自由选择页面任意区域导出">
        <span>手动选区</span>
      </button>

      <!-- 紧凑规格徽标 (点击可快速轮换模式) -->
      <button class="wos-badge-chip" id="wos-quick-badge" title="当前页面规格（点击切换 A4 纸张/自适应大小）">
        ${prefs.resolutionScale}x · ${prefs.exportMode === 'a4' ? 'A4 纸' : '自适应'}
      </button>

      <div class="wos-widget-divider"></div>
      <button class="wos-widget-close" id="wos-btn-minimize" title="最小化">✕</button>
    `;

    document.body.appendChild(widget);
    widget.setAttribute('data-html2canvas-ignore', 'true');
    updateFloatingBadge();

    const autoBtn = widget.querySelector('#wos-btn-auto-export');
    const pickBtn = widget.querySelector('#wos-btn-pick-export');
    const badgeBtn = widget.querySelector('#wos-quick-badge');
    const minBtn = widget.querySelector('#wos-btn-minimize');

    // 点击徽标轮换 A4 / 自适应大小
    badgeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      prefs.exportMode = prefs.exportMode === 'a4' ? 'adaptive' : 'a4';
      updateFloatingBadge();
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ wos_export_mode: prefs.exportMode });
      }
      showToast(`已切换规格: ${prefs.exportMode === 'a4' ? 'A4 纸张 (标准分页)' : '自适应大小 (依图定幅)'}`, 'info', 1500);
    });

    autoBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      launch('preview_smart');
    });

    pickBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      launch('start_picker');
    });

    minBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      widget.classList.add('minimized');
    });

    widget.addEventListener('click', () => {
      if (widget.classList.contains('minimized')) {
        widget.classList.remove('minimized');
      }
    });
  }

  return { init: initFloatingWidget, update: updateFloatingBadge };
}
