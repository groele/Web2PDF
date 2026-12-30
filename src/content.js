import { exportSelection } from './core/capture.js';
import { openRegionAdjuster } from './selection/adjuster.js';
import { findSmartContentContainer } from './selection/detector.js';
import { startElementPicker } from './selection/picker.js';
import { showToast } from './ui/overlays.js';
import { createWidget } from './ui/widget.js';

function initialize() {
  const prefs = { exportMode: 'a4', resolutionScale: 2, losslessPng: true, outputFormat: 'pdf' };
  let phase = 'idle';
  const widget = createWidget(prefs, launch, () => phase === 'exporting');
  const isWos = location.hostname.includes('webofscience') || location.hostname.includes('clarivate');

  function updatePreferences(values) {
    if (['pdf', 'png', 'jpeg'].includes(values.wos_output_format)) prefs.outputFormat = values.wos_output_format;
    if (['a4', 'adaptive', 'continuous'].includes(values.wos_export_mode)) prefs.exportMode = values.wos_export_mode;
    const scale = Number(values.wos_resolution_scale);
    if ([1.5, 2, 3, 4].includes(scale)) prefs.resolutionScale = scale;
    if (typeof values.wos_lossless_png === 'boolean') prefs.losslessPng = values.wos_lossless_png;
    widget.update();
  }

  chrome.storage?.local?.get(['wos_output_format', 'wos_export_mode', 'wos_resolution_scale', 'wos_lossless_png'],
    values => updatePreferences(values || {}));
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area === 'local') updatePreferences(Object.fromEntries(
      Object.entries(changes).map(([key, change]) => [key, change.newValue])
    ));
  });

  function launch(action, overrides) {
    if (phase === 'exporting') {
      const message = '文件正在生成，请等待当前导出完成';
      showToast(message);
      return { success: false, message };
    }
    if (phase !== 'idle') {
      showToast('已有截图选区，已为你保留当前窗口');
      return { success: true, reused: true };
    }
    const options = { ...prefs, ...overrides };
    const close = () => { phase = 'idle'; };
    function pick() {
      phase = 'picking';
      startElementPicker(target => adjust(target, 'picker'), close);
    }
    function adjust(target, source) {
      phase = 'adjusting';
      openRegionAdjuster(target, options, source, {
        onClose: close,
        onRepick: pick,
        async onExport(element, settings) {
          phase = 'exporting';
          try {
            return await exportSelection(element, settings);
          } finally {
            phase = 'adjusting';
            widget.update();
          }
        }
      });
    }
    if (action === 'start_picker') {
      pick();
    } else {
      const target = findSmartContentContainer();
      if (!target) {
        showToast('未识别到主体阅读区，请在页面上手动选择');
        pick();
      } else {
        const rect = target.getBoundingClientRect();
        if (rect.top < 50 || rect.bottom > innerHeight - 50) {
          target.scrollIntoView({ behavior: 'instant', block: 'start' });
        }
        adjust(target, 'smart');
      }
    }
    return { success: true };
  }

  chrome.runtime.onMessage.addListener((request, sender, reply) => {
    if (request.action === 'check_status') {
      reply({ isWos, currentMode: prefs.exportMode, currentScale: prefs.resolutionScale,
        losslessPng: prefs.losslessPng, outputFormat: prefs.outputFormat, version: __WEB2PDF_VERSION__ });
    } else if (['preview_smart', 'export_smart', 'export_middle', 'start_picker'].includes(request.action)) {
      reply(launch(request.action, request.options));
    }
    return false;
  });

  if (isWos || location.href.includes('wos') || location.href.includes('alps')) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', widget.init, { once: true });
    else widget.init();
  }
}

if (!window.__WOS_PDF_EXPORTER_INITIALIZED__) {
  initialize();
  window.__WOS_PDF_EXPORTER_INITIALIZED__ = true;
  window.__WOS_PDF_EXPORTER_VERSION__ = __WEB2PDF_VERSION__;
}
