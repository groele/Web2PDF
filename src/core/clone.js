export function prepareCaptureClone(clonedDocument, captureRoot = null) {
  const view = clonedDocument.defaultView;
  // Sticky toolbars can move from normal flow to the top after scrolling.
  // Detect compact action groups, not a particular edge or scroll position.
  // Visibility preserves the original layout and crop coordinates.
  const isWos = /(^|\.)(webofscience\.com|clarivate\.(com|cn))$/i.test(location.hostname);
  const hiddenRoots = [];
  for (const element of (captureRoot ? [captureRoot, ...captureRoot.querySelectorAll('*')] : clonedDocument.querySelectorAll('*'))) {
    if (element === captureRoot) continue;
    const style = view.getComputedStyle(element);
    if (!isWos && style.position !== 'fixed' && style.position !== 'sticky') continue;
    const box = element.getBoundingClientRect();
    if (box.height <= 0 || box.height > Math.min(180, view.innerHeight * 0.3)) continue;
    const text = (element.textContent || '').replace(/\s+/g, ' ').trim();
    if (text.length >= 1200) continue;
    const toolbarLike = element.matches('nav,header,[role="toolbar"]')
      || /toolbar|action[-_ ]?bar/i.test(`${element.id} ${element.className}`);
    const floatingCandidate = !captureRoot && box.width >= 240
      && (style.position === 'fixed' || (style.position === 'sticky' && toolbarLike));
    let controlCount = 0;
    if (floatingCandidate) {
      const walker = clonedDocument.createTreeWalker(element, 1);
      while (walker.nextNode()) {
        if (walker.currentNode.matches('button,[role="button"],a[href],input[type="button"],input[type="submit"]') && ++controlCount === 2) break;
      }
    }
    const isFloatingActions = floatingCandidate && controlCount >= 2;
    // WOS may position an outer wrapper while the action group itself is static.
    // Require multiple distinctive labels so article metadata is not mistaken for UI.
    const wosFullText = /出版商处的全文|全文链接|Full text links|Full text at publisher/i.test(text);
    const wosActions = /添加到标记|标记结果列表|Add to marked|Marked List/i.test(text);
    const isWosActionGroup = isWos && wosFullText && wosActions && /导出|Export/i.test(text);
    const label = [element.getAttribute('aria-label'), element.getAttribute('title'), element.id, typeof element.className === 'string' ? element.className : ''].join(' ');
    const isHelpWidget = style.position === 'fixed' && box.width <= 240 && box.height <= 180
      && /help|support|chat|帮助|客服/i.test(label);
    if (element === captureRoot || (!isFloatingActions && !isWosActionGroup && !isHelpWidget)) continue;
    hiddenRoots.push(element);
  }
  for (const element of hiddenRoots) {
    element.setAttribute('data-html2canvas-ignore', 'true');
    element.style.setProperty('visibility', 'hidden', 'important');
    // Descendants may explicitly set visibility:visible.
    for (const child of element.querySelectorAll('*')) child.style.setProperty('visibility', 'hidden', 'important');
  }
  // html2canvas 1.4 needs a compatibility pass for modern CSS colours, but
  // asking for three computed styles on every cloned node is expensive on
  // long papers. Inspect authored rules first and retain the conservative
  // full pass whenever a stylesheet cannot be inspected.
  if (captureCloneMayUseModernColors(clonedDocument, captureRoot)) {
    normalizeCaptureColors(clonedDocument, captureRoot);
  }
}

function captureCloneMayUseModernColors(clonedDocument, captureRoot = null) {
  const modern = /\b(?:oklch|oklab|lch|lab|color-mix|color|light-dark)\(/i;
  const hasSyntax = value => typeof value === 'string' && modern.test(value);
  const scanRules = rules => {
    for (const rule of Array.from(rules || [])) {
      if (hasSyntax(rule.cssText)) return true;
      // Grouping rules such as @media can be represented without their
      // nested declarations in cssText on some Chromium versions.
      if (rule.cssRules && scanRules(rule.cssRules)) return true;
    }
    return false;
  };

  for (const sheet of Array.from(clonedDocument.styleSheets || [])) {
    try {
      if (scanRules(sheet.cssRules)) return true;
    } catch (_) {
      // Cross-origin stylesheets cannot be read. Keep correctness over the
      // optimization because they may still supply modern computed colours.
      return true;
    }
  }

  const scope = captureRoot
    ? [captureRoot, ...captureRoot.querySelectorAll('[style]')]
    : Array.from(clonedDocument.querySelectorAll('[style]'));
  return scope.some(element => hasSyntax(element.getAttribute('style') || ''));
}

// html2canvas 1.4 cannot parse modern CSS colors. Normalize only its cloned DOM.
function normalizeCaptureColors(clonedDocument, captureRoot = null) {
  const view = clonedDocument.defaultView;
  const canvas = clonedDocument.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const cache = new Map();
  const modern = /\b(?:oklch|oklab|lch|lab|color-mix|color|light-dark)\(/i;
  const properties = [
    'color', 'background-color', 'background-image',
    'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
    'outline-color', 'text-decoration-color', 'text-emphasis-color', 'column-rule-color',
    'box-shadow', 'text-shadow', 'fill', 'stroke', 'stop-color', 'flood-color',
    'lighting-color', '-webkit-text-fill-color', '-webkit-text-stroke-color'
  ];
  function rgb(token) {
    if (cache.has(token)) return cache.get(token);
    if (!ctx || !view.CSS.supports('color', token)) throw new Error('无法转换页面颜色：' + token);
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = token;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    const converted = 'rgba(' + [r, g, b, a / 255].join(',') + ')';
    cache.set(token, converted);
    return converted;
  }
  function normalize(value) {
    let match;
    while ((match = modern.exec(value))) {
      let end = match.index + match[0].length;
      let depth = 1;
      while (end < value.length && depth) {
        if (value[end] === '(') depth++;
        if (value[end] === ')') depth--;
        end++;
      }
      if (depth) break;
      value = value.slice(0, match.index) + rgb(value.slice(match.index, end)) + value.slice(end);
    }
    return value;
  }
  const updates = [];
  const pseudoRules = [];
  let index = 0;
  for (const element of (captureRoot ? [captureRoot, ...captureRoot.querySelectorAll('*')] : clonedDocument.querySelectorAll('*'))) {
    // Read computed values before writing to avoid inherited-color changes.
    for (const pseudo of [null, '::before', '::after']) {
      const computed = view.getComputedStyle(element, pseudo);
      if (pseudo && ['none', 'normal'].includes(computed.content)) continue;
      const declarations = [];
      for (const property of properties) {
        const value = computed.getPropertyValue(property);
        if (modern.test(value)) declarations.push([property, normalize(value)]);
      }
      if (!declarations.length) continue;
      if (pseudo) {
        const id = String(index++);
        element.setAttribute('data-wos-capture-color', id);
        // One unique selector per pseudo, without relying on page IDs or classes.
        pseudoRules.push({ element, pseudo, declarations });
      } else updates.push({ element, declarations });
    }
  }
  for (const { element, declarations } of updates) {
    for (const [property, value] of declarations) element.style.setProperty(property, value, 'important');
  }
  const sheet = clonedDocument.createElement('style');
  sheet.textContent = pseudoRules.map(({ element, pseudo, declarations }) =>
    '[data-wos-capture-color="' + element.getAttribute('data-wos-capture-color') + '"]' + pseudo +
    '{' + declarations.map(([key, value]) => key + ':' + value + '!important').join(';') + '}'
  ).join('\n');
  (clonedDocument.head || clonedDocument.documentElement).appendChild(sheet);
}
