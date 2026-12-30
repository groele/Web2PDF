export function createExportJob() {
  const controller = new AbortController();
  const started = performance.now();
  const panel = document.createElement('section');
  panel.id = 'wos-export-progress';
  panel.setAttribute('data-html2canvas-ignore', 'true');
  panel.setAttribute('aria-label', '导出进度');
  panel.innerHTML = '<div class="wos-progress-heading"><strong>正在导出</strong><span class="wos-progress-time" aria-hidden="true">0.0 s</span></div><div class="wos-progress-track" aria-hidden="true"><i></i></div><p role="status" aria-live="polite"></p><button type="button">取消导出</button>';
  document.documentElement.appendChild(panel);
  const status = panel.querySelector('p');
  const button = panel.querySelector('button');
  const cancel = () => {
    controller.abort();
    button.disabled = true;
    status.textContent = '取消已请求，等待当前处理阶段结束…';
  };
  const onKey = event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); cancel(); }
  };
  button.addEventListener('click', cancel);
  document.addEventListener('keydown', onKey, true);
  const timer = setInterval(() => { panel.querySelector('.wos-progress-time').textContent = ((performance.now() - started) / 1000).toFixed(1) + ' s'; }, 200);
  return {
    signal: controller.signal,
    get cancelled() { return controller.signal.aborted; },
    check() { if (controller.signal.aborted) throw new DOMException('已取消导出', 'AbortError'); },
    stage(text, progress) {
      this.check();
      status.textContent = text;
      panel.querySelector('.wos-progress-track i').style.width = progress + '%';
    },
    elapsed() { return ((performance.now() - started) / 1000).toFixed(1); },
    close() { clearInterval(timer); document.removeEventListener('keydown', onKey, true); panel.remove(); }
  };
}
