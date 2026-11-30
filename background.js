const ENGINE_FILES = ['libs/html2canvas.min.js', 'libs/jspdf.umd.min.js'];

function enginesPresent() {
  const pdf = window.jspdf?.jsPDF || window.jsPDF;
  return typeof window.html2canvas === 'function' && !!pdf;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.action !== 'ensure_engines') return;
  const tabId = sender.tab?.id;
  if (!tabId) {
    sendResponse({ ok: false, message: '无法在此页面加载渲染组件' });
    return;
  }
  const target = { tabId };
  if (Number.isInteger(sender.frameId)) target.frameIds = [sender.frameId];
  chrome.scripting.executeScript({ target, func: enginesPresent })
    .then(results => {
      if (results?.[0]?.result) return { ok: true };
      return chrome.scripting.executeScript({ target, files: ENGINE_FILES }).then(() => ({ ok: true }));
    })
    .then(result => sendResponse(result))
    .catch(error => sendResponse({ ok: false, message: error?.message || '渲染组件加载失败' }));
  return true;
});
