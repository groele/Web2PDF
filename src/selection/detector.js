import { isVisible } from './edges.js';

const nonContent = 'nav,aside,footer,[role="navigation"],[role="complementary"],[role="toolbar"],[aria-hidden="true"],[data-html2canvas-ignore]';

function visibleContent(el) {
  if (el.closest(nonContent)) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && isVisible(el);
}

// --- 全网通用的智能主要内容定位引擎 ---
export function findSmartContentContainer() {
  // 1. 优先定位学术网站 (Web of Science / PubMed / CNKI 等) 的核心文章白底卡片
  const textCache = new Map();
  const readText = element => {
    if (!textCache.has(element)) textCache.set(element, element.innerText || '');
    return textCache.get(element);
  };
  for (const heading of document.querySelectorAll('h1, h2')) {
    if (!visibleContent(heading)) continue;
    const article = heading.closest('article,[role="article"],.paper-content,.full-record,.main-record');
    let curr = heading.parentElement;
    while (curr && curr !== document.body && curr !== document.documentElement) {
      // An earlier heading has already checked this entire ancestor chain.
      if (textCache.has(curr)) break;
      const text = readText(curr);
      const hasCore = text.includes('摘要') || text.includes('Abstract') || text.includes('作者') || text.includes('Authors') || text.includes('DOI');
      const hasRight = text.includes('引文网络') || text.includes('Citation Network') || text.includes('被引频次');
      const hasLeft = text.includes('我的 Web of Science') || text.includes('个人信息通知');

      // 定位到包含核心文献信息、同时避开侧栏的最内层完整卡片
      if (hasCore && !hasRight && !hasLeft && !curr.matches('header,hgroup') && visibleContent(curr)) {
        // Metadata in a header should not truncate the rest of its article.
        if (article && article.contains(curr) && visibleContent(article)) return article;
        if (!curr.querySelector('aside,[role="complementary"]')) return curr;
      }

      curr = curr.parentElement;
    }
  }

  // 2. 通用学术/文章页面标签检测
  const genericSelectors = [
    'app-record-full .full-record-container',
    'app-full-record .main-record',
    'article', '[role="article"]', '[role="main"]',
    'main',
    '.article-container',
    '.paper-content',
    '.full-record',
    '#main-content'
  ];

  let bestCandidate = null;
  let bestScore = -Infinity;
  for (const el of document.querySelectorAll(genericSelectors.join(','))) {
    if (!(el instanceof HTMLElement) || !visibleContent(el)) continue;
    const text = readText(el).trim();
    if (!text || (text.length <= 100 && !el.matches('article,[role="article"]'))) continue;
    const score = getContentScore(el, text);
    if (score > bestScore) {
      bestCandidate = el;
      bestScore = score;
    }
  }
  if (bestCandidate) return bestCandidate;

  // 3. 兜底方案：页面最大的内容区块
  const allArticles = document.querySelectorAll('div, section, article');
  let bestEl = null;
  let maxLen = 0;

  for (const el of allArticles) {
    const text = textCache.get(el) ?? el.innerText ?? '';
    const len = text.trim().length;
    if (len > maxLen && len < 50000 && visibleContent(el)) {
      if (!text.includes('我的 Web of Science') && !text.includes('引文网络')) {
        maxLen = len;
        bestEl = el;
      }
    }
  }

  return bestEl;
}

function getContentScore(el, text) {
  const textScore = Math.min(text.length, 18000);
  const linkText = Array.from(el.querySelectorAll('a'))
    .reduce((total, link) => total + (link.innerText || '').trim().length, 0);
  const linkPenalty = Math.min(linkText / Math.max(text.length, 1), 1) * 8000;
  const tagBonus = el.matches('article,[role="article"]') ? 3500 : el.matches('main,[role="main"]') ? 2500 : 0;
  const classBonus = /article|content|paper|record|document|post/i.test(`${el.id} ${el.className}`) ? 1400 : 0;
  const chromePenalty = el.querySelector('aside,[role="complementary"]') ? 18000 : 0;
  return textScore + tagBonus + classBonus - linkPenalty - chromePenalty;
}

export function findScrollCaptureTarget(selected) {
  const isScrollable = element => {
    const style = getComputedStyle(element);
    return /(auto|scroll|overlay)/.test(style.overflowY) && element.clientHeight > 0
      && element.scrollHeight > element.clientHeight + 2;
  };
  let scroller = null;
  for (let node = selected; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
    if (isScrollable(node)) { scroller = node; break; }
  }
  if (!scroller) {
    let panel = null;
    for (let node = selected; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
      if (node.matches('aside,dialog,[role="dialog"]') || getComputedStyle(node).position === 'fixed') { panel = node; break; }
    }
    // A normal article containing a small scrolling table is still an article.
    if (!panel) return null;
    const searchRoot = panel || selected;
    scroller = [...searchRoot.querySelectorAll('*')].find(node => isScrollable(node)
      && node.getBoundingClientRect().width >= searchRoot.getBoundingClientRect().width * 0.6);
  }
  if (!scroller) return null;
  // Include a drawer's title and footer if they wrap its independently scrolling body.
  let root = scroller;
  for (let node = scroller; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
    const rect = node.getBoundingClientRect();
    if (rect.width > window.innerWidth * 0.9) break;
    if (getComputedStyle(node).position === 'fixed' || node.matches('[role="dialog"],dialog,aside')) root = node;
  }
  return root;
}
