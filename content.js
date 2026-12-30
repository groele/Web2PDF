// Generated from src/content.js by npm run build. Edit the source modules.
(() => {
  // src/core/memory.js
  var MAX_RENDER_PIXELS = 48 * 1024 * 1024;
  var MAX_CANVAS_EDGE = 32767;
  function getSafeScale({ width, height }, requestedScale, margins) {
    const extra = (a, b) => margins && (margins[a] || margins[b]) ? (margins[a] + margins[b]) * 96 / 25.4 + 2 : 0;
    const cssWidth = Math.max(1, Math.ceil(width + extra("left", "right")));
    const cssHeight = Math.max(1, Math.ceil(height + extra("top", "bottom")));
    const maxScale = Math.min(
      Math.sqrt(MAX_RENDER_PIXELS / (cssWidth * cssHeight)),
      MAX_CANVAS_EDGE / cssWidth,
      MAX_CANVAS_EDGE / cssHeight
    );
    return Math.min(requestedScale, maxScale);
  }
  function pageBatches(width, ends) {
    const heightLimit = Math.min(MAX_CANVAS_EDGE, Math.floor(MAX_RENDER_PIXELS / width));
    const preferred = Math.min(16384, Math.floor(16 * 1024 * 1024 / width));
    const batches = [];
    let start = 0, first = 0;
    for (let index = 0; index < ends.length; index++) {
      const previous = ends[index - 1] ?? 0;
      if (ends[index] - previous > heightLimit) throw new Error("单页过大，请降低倍率");
      if (index > first && ends[index] - start > preferred) {
        batches.push({ start, end: previous, first, after: index });
        start = previous;
        first = index;
      }
    }
    batches.push({ start, end: ends.at(-1), first, after: ends.length });
    return batches;
  }
  function createRenderCanvas({ width, height, scale }, outputFormat, margins, usePng, pixelHeight) {
    const image = outputFormat !== "pdf";
    const padding = (edge) => image ? Math.round(margins[edge] * 96 / 25.4 * scale) : 0;
    const left = padding("left");
    const top = padding("top");
    const contentWidth = Math.floor(width * scale);
    const contentHeight = pixelHeight ?? Math.floor(height * scale);
    const paddedWidth = contentWidth + left + padding("right");
    const paddedHeight = contentHeight + top + padding("bottom");
    if (!contentWidth || !contentHeight) throw new Error("导出范围为空，请重新选择");
    if (paddedWidth > MAX_CANVAS_EDGE || paddedHeight > MAX_CANVAS_EDGE || paddedWidth * paddedHeight > MAX_RENDER_PIXELS) {
      throw new Error("图片过大，请降低倍率或减小留白");
    }
    const padded = paddedWidth !== contentWidth || paddedHeight !== contentHeight;
    if (!padded && !pixelHeight && (image || !usePng)) return;
    const canvas = document.createElement("canvas");
    canvas.width = paddedWidth;
    canvas.height = paddedHeight;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("画布分配失败，请降低倍率或缩小选区");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, paddedWidth, paddedHeight);
    if (padded) {
      ctx.translate(left, top);
      ctx.beginPath();
      ctx.rect(0, 0, contentWidth, contentHeight);
      ctx.clip();
      ctx.beginPath();
    }
    return canvas;
  }

  // src/core/scroll.js
  function createScrollCapturePlan(root) {
    const expandNodes = /* @__PURE__ */ new Set([root]);
    const descendants = root.querySelectorAll("*");
    for (const element of descendants) {
      if (element.clientHeight > 0 && element.scrollHeight > element.clientHeight + 2 && /(auto|scroll|overlay)/.test(getComputedStyle(element).overflowY)) {
        for (let node = element; node && root.contains(node); node = node.parentElement) expandNodes.add(node);
      }
    }
    const attribute = "data-wos-capture-" + Math.random().toString(36).slice(2);
    const nodes = [root, ...descendants].filter((element) => expandNodes.has(element));
    const geometry = nodes.map((element, index) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return {
        index,
        element,
        width: rect.width,
        scrollbar: Math.max(0, element.offsetWidth - element.clientWidth - parseFloat(style.borderLeftWidth || 0) - parseFloat(style.borderRightWidth || 0)),
        paddingRight: parseFloat(style.paddingRight) || 0
      };
    });
    return {
      geometry,
      attribute,
      mark() {
        geometry.forEach((entry) => entry.element.setAttribute(attribute, String(entry.index)));
      },
      restore() {
        geometry.forEach((entry) => entry.element.removeAttribute(attribute));
      }
    };
  }
  function expandScrollCapture(clonedDocument, root, plan) {
    const nodes = [root];
    for (const element of root.querySelectorAll(`[${plan.attribute}]`)) {
      nodes[Number(element.getAttribute(plan.attribute))] = element;
    }
    if (plan.geometry.some((entry) => !nodes[entry.index])) throw new Error("滚动区域结构已变化，请重新选择后导出");
    const set = (element, property, value) => element.style.setProperty(property, value, "important");
    set(root, "bottom", "auto");
    for (const entry of plan.geometry) {
      const element = nodes[entry.index];
      set(element, "box-sizing", "border-box");
      set(element, "width", entry.width + "px");
      set(element, "min-width", entry.width + "px");
      set(element, "max-width", entry.width + "px");
      if (entry.scrollbar) {
        set(element, "scrollbar-gutter", "auto");
        set(element, "padding-right", entry.paddingRight + entry.scrollbar + "px");
      }
      set(element, "overflow", "visible");
      set(element, "max-height", "none");
      set(element, "height", "auto");
      set(element, "flex-shrink", "0");
      element.scrollTop = 0;
      element.scrollLeft = 0;
    }
    for (const element of [root, ...root.querySelectorAll("*")]) {
      if (clonedDocument.defaultView.getComputedStyle(element).position === "sticky") {
        set(element, "position", "relative");
        set(element, "top", "auto");
        set(element, "bottom", "auto");
      }
    }
    for (const entry of [...plan.geometry].reverse()) {
      const element = nodes[entry.index];
      const height = Math.max(element.scrollHeight + element.offsetHeight - element.clientHeight, element.getBoundingClientRect().height);
      set(element, "height", Math.ceil(height) + "px");
    }
    set(root, "bottom", "auto");
    set(root, "max-height", "none");
  }
  function freezeCaptureScroll() {
    const viewport = { x: window.scrollX, y: window.scrollY, width: document.documentElement.clientWidth, height: window.innerHeight };
    const positions = /* @__PURE__ */ new Map();
    const attribute = "data-wos-scroll-" + Math.random().toString(36).slice(2);
    for (const element of document.querySelectorAll("*")) {
      if (element.scrollHeight > element.clientHeight || element.scrollWidth > element.clientWidth) {
        const id = String(positions.size);
        positions.set(element, { left: element.scrollLeft, top: element.scrollTop, id });
      }
    }
    for (const [element, position] of positions) element.setAttribute(attribute, position.id);
    const prevent = (event) => {
      if (event.cancelable) event.preventDefault();
      event.stopImmediatePropagation();
      event.stopPropagation();
    };
    const keydown = (event) => {
      if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) return;
      if (event.key === " " && event.target?.closest?.("#wos-export-progress button")) return;
      prevent(event);
    };
    const keepPosition = (event) => {
      const element = event.target;
      if (element === document || element === document.documentElement || element === document.body) {
        if (window.scrollX !== viewport.x || window.scrollY !== viewport.y) {
          window.scrollTo({ left: viewport.x, top: viewport.y, behavior: "instant" });
        }
      } else {
        const position = positions.get(element);
        if (position && (element.scrollLeft !== position.left || element.scrollTop !== position.top)) {
          element.scrollTo({ ...position, behavior: "instant" });
        }
      }
    };
    window.addEventListener("wheel", prevent, { capture: true, passive: false });
    window.addEventListener("touchmove", prevent, { capture: true, passive: false });
    window.addEventListener("keydown", keydown, true);
    window.addEventListener("scroll", keepPosition, true);
    const restorePositions = () => {
      if (window.scrollX !== viewport.x || window.scrollY !== viewport.y) window.scrollTo({ left: viewport.x, top: viewport.y, behavior: "instant" });
      for (const [element, position] of positions) {
        if (element.isConnected && (element.scrollLeft !== position.left || element.scrollTop !== position.top)) element.scrollTo({ left: position.left, top: position.top, behavior: "instant" });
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
        window.removeEventListener("wheel", prevent, true);
        window.removeEventListener("touchmove", prevent, true);
        window.removeEventListener("keydown", keydown, true);
        window.removeEventListener("scroll", keepPosition, true);
      }
    };
  }

  // src/core/pagination.js
  var MAX_CONTINUOUS_HEIGHT_MM = 5e3;
  var MIN_FILL = 0.62;
  var MAX_PAGES = 1e3;
  var pageLimitMessage = "分页过多，请增加选区宽度或分段导出";
  function collectLineGaps(element, crop, lines) {
    const range = element.ownerDocument.createRange();
    range.selectNodeContents(element);
    const fragments = Array.from(range.getClientRects()).filter((rect) => rect.width && rect.height && rect.right > crop.left && rect.left < crop.right && rect.bottom > crop.top && rect.top < crop.bottom).sort((a, b) => a.top - b.top);
    let previousBottom;
    for (const rect of fragments) {
      if (previousBottom != null && rect.top >= previousBottom) {
        lines.push((previousBottom + rect.top) / 2 - crop.top);
      }
      previousBottom = Math.max(previousBottom ?? rect.bottom, rect.bottom);
    }
  }
  function collectBoundaries(root, crop = null, pageHeight2 = Infinity) {
    const origin = root.getBoundingClientRect();
    const left = origin.left + (crop?.x ?? 0);
    const right = left + (crop?.width ?? origin.width);
    const top = origin.top + (crop?.y ?? 0);
    const bottom = top + (crop?.height ?? origin.height);
    const blocks = [], lines = [];
    for (const el of root.querySelectorAll("h1,h2,h3,h4,p,li,blockquote,pre,figure,table,tr,img,section,article")) {
      const box = el.getBoundingClientRect();
      if (!box.height || !box.width || box.right <= left || box.left >= right || box.bottom <= top || box.top >= bottom) continue;
      const heading = /^H[1-4]$/.test(el.tagName) && el.nextElementSibling;
      const breakAt = heading ? box.top : box.bottom;
      if (breakAt > top && breakAt < bottom) blocks.push(breakAt - top);
      if (box.height > pageHeight2 * (1 - MIN_FILL) && el.matches("p,pre,li,blockquote") && !el.querySelector("p,pre,li,blockquote,table,figure")) {
        collectLineGaps(el, { left, right, top, bottom }, lines);
      }
    }
    return { blocks, lines };
  }
  function getPreferredPageBreaks(canvasHeight, defaultPageHeightPx, scale, { blocks, lines }) {
    function makeCursor(boundaries) {
      const candidates = boundaries.map((y) => Math.round(y * scale)).filter((bottom) => bottom > 0 && bottom < canvasHeight).sort((a, b) => a - b);
      let index = 0;
      return (minimum, ideal) => {
        while (index < candidates.length && candidates[index] <= ideal) index++;
        const last = candidates[index - 1];
        return last >= minimum ? last : null;
      };
    }
    const lastBlock = makeCursor(blocks);
    const lastLine = makeCursor(lines);
    const breaks = [];
    let top = 0;
    while (top + defaultPageHeightPx < canvasHeight) {
      if (breaks.length >= MAX_PAGES - 1) throw new Error(pageLimitMessage);
      const ideal = top + defaultPageHeightPx;
      const minimum = top + Math.max(65, Math.floor(defaultPageHeightPx * MIN_FILL));
      top = lastBlock(minimum, ideal) ?? lastLine(minimum, ideal) ?? ideal;
      breaks.push(top);
    }
    return breaks;
  }
  function planPdfPages(canvas, { mode, margins, scale, targetElement, boundaries, capture }) {
    if (mode === "adaptive" || mode === "continuous") {
      const widthMm2 = canvas.width / scale * 25.4 / 96;
      const pageWidth2 = widthMm2 + margins.left + margins.right;
      const pageHeight2 = canvas.height / scale * 25.4 / 96 + margins.top + margins.bottom;
      if (Math.max(pageWidth2, pageHeight2) <= MAX_CONTINUOUS_HEIGHT_MM) {
        return {
          page: { orientation: pageWidth2 > pageHeight2 ? "l" : "p", unit: "mm", format: [pageWidth2, pageHeight2] },
          widthMm: widthMm2,
          ends: [canvas.height]
        };
      }
    }
    const widthMm = 210 - margins.left - margins.right;
    const pageHeightPx = Math.floor((297 - margins.top - margins.bottom) * canvas.width / widthMm);
    if (pageHeightPx < 1 || canvas.height / pageHeightPx > MAX_PAGES) throw new Error(pageLimitMessage);
    const ends = canvas.height <= pageHeightPx ? [] : getPreferredPageBreaks(
      canvas.height,
      pageHeightPx,
      scale,
      boundaries ?? collectBoundaries(targetElement, capture, pageHeightPx / scale)
    );
    ends.push(canvas.height);
    return { page: { orientation: "p", unit: "mm", format: "a4" }, widthMm, ends };
  }

  // src/core/clone.js
  function prepareCaptureClone(clonedDocument, captureRoot = null) {
    const view = clonedDocument.defaultView;
    const isWos = /(^|\.)(webofscience\.com|clarivate\.(com|cn))$/i.test(location.hostname);
    const hiddenRoots = [];
    for (const element of captureRoot ? [captureRoot, ...captureRoot.querySelectorAll("*")] : clonedDocument.querySelectorAll("*")) {
      if (element === captureRoot) continue;
      const style = view.getComputedStyle(element);
      if (!isWos && style.position !== "fixed" && style.position !== "sticky") continue;
      const box = element.getBoundingClientRect();
      if (box.height <= 0 || box.height > Math.min(180, view.innerHeight * 0.3)) continue;
      const text = (element.textContent || "").replace(/\s+/g, " ").trim();
      if (text.length >= 1200) continue;
      const toolbarLike = element.matches('nav,header,[role="toolbar"]') || /toolbar|action[-_ ]?bar/i.test(`${element.id} ${element.className}`);
      const floatingCandidate = !captureRoot && box.width >= 240 && (style.position === "fixed" || style.position === "sticky" && toolbarLike);
      let controlCount = 0;
      if (floatingCandidate) {
        const walker = clonedDocument.createTreeWalker(element, 1);
        while (walker.nextNode()) {
          if (walker.currentNode.matches('button,[role="button"],a[href],input[type="button"],input[type="submit"]') && ++controlCount === 2) break;
        }
      }
      const isFloatingActions = floatingCandidate && controlCount >= 2;
      const wosFullText = /出版商处的全文|全文链接|Full text links|Full text at publisher/i.test(text);
      const wosActions = /添加到标记|标记结果列表|Add to marked|Marked List/i.test(text);
      const isWosActionGroup = isWos && wosFullText && wosActions && /导出|Export/i.test(text);
      const label = [element.getAttribute("aria-label"), element.getAttribute("title"), element.id, typeof element.className === "string" ? element.className : ""].join(" ");
      const isHelpWidget = style.position === "fixed" && box.width <= 240 && box.height <= 180 && /help|support|chat|帮助|客服/i.test(label);
      if (element === captureRoot || !isFloatingActions && !isWosActionGroup && !isHelpWidget) continue;
      hiddenRoots.push(element);
    }
    for (const element of hiddenRoots) {
      element.setAttribute("data-html2canvas-ignore", "true");
      element.style.setProperty("visibility", "hidden", "important");
      for (const child of element.querySelectorAll("*")) child.style.setProperty("visibility", "hidden", "important");
    }
    if (captureCloneMayUseModernColors(clonedDocument, captureRoot)) {
      normalizeCaptureColors(clonedDocument, captureRoot);
    }
  }
  function captureCloneMayUseModernColors(clonedDocument, captureRoot = null) {
    const modern = /\b(?:oklch|oklab|lch|lab|color-mix|color|light-dark)\(/i;
    const hasSyntax = (value) => typeof value === "string" && modern.test(value);
    const scanRules = (rules) => {
      for (const rule of Array.from(rules || [])) {
        if (hasSyntax(rule.cssText)) return true;
        if (rule.cssRules && scanRules(rule.cssRules)) return true;
      }
      return false;
    };
    for (const sheet of Array.from(clonedDocument.styleSheets || [])) {
      try {
        if (scanRules(sheet.cssRules)) return true;
      } catch (_) {
        return true;
      }
    }
    const scope = captureRoot ? [captureRoot, ...captureRoot.querySelectorAll("[style]")] : Array.from(clonedDocument.querySelectorAll("[style]"));
    return scope.some((element) => hasSyntax(element.getAttribute("style") || ""));
  }
  function normalizeCaptureColors(clonedDocument, captureRoot = null) {
    const view = clonedDocument.defaultView;
    const canvas = clonedDocument.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const cache = /* @__PURE__ */ new Map();
    const modern = /\b(?:oklch|oklab|lch|lab|color-mix|color|light-dark)\(/i;
    const properties = [
      "color",
      "background-color",
      "background-image",
      "border-top-color",
      "border-right-color",
      "border-bottom-color",
      "border-left-color",
      "outline-color",
      "text-decoration-color",
      "text-emphasis-color",
      "column-rule-color",
      "box-shadow",
      "text-shadow",
      "fill",
      "stroke",
      "stop-color",
      "flood-color",
      "lighting-color",
      "-webkit-text-fill-color",
      "-webkit-text-stroke-color"
    ];
    function rgb(token) {
      if (cache.has(token)) return cache.get(token);
      if (!ctx || !view.CSS.supports("color", token)) throw new Error("无法转换页面颜色：" + token);
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = token;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      const converted = "rgba(" + [r, g, b, a / 255].join(",") + ")";
      cache.set(token, converted);
      return converted;
    }
    function normalize(value) {
      let match;
      while (match = modern.exec(value)) {
        let end = match.index + match[0].length;
        let depth = 1;
        while (end < value.length && depth) {
          if (value[end] === "(") depth++;
          if (value[end] === ")") depth--;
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
    for (const element of captureRoot ? [captureRoot, ...captureRoot.querySelectorAll("*")] : clonedDocument.querySelectorAll("*")) {
      for (const pseudo of [null, "::before", "::after"]) {
        const computed = view.getComputedStyle(element, pseudo);
        if (pseudo && ["none", "normal"].includes(computed.content)) continue;
        const declarations = [];
        for (const property of properties) {
          const value = computed.getPropertyValue(property);
          if (modern.test(value)) declarations.push([property, normalize(value)]);
        }
        if (!declarations.length) continue;
        if (pseudo) {
          const id = String(index++);
          element.setAttribute("data-wos-capture-color", id);
          pseudoRules.push({ element, pseudo, declarations });
        } else updates.push({ element, declarations });
      }
    }
    for (const { element, declarations } of updates) {
      for (const [property, value] of declarations) element.style.setProperty(property, value, "important");
    }
    const sheet = clonedDocument.createElement("style");
    sheet.textContent = pseudoRules.map(
      ({ element, pseudo, declarations }) => '[data-wos-capture-color="' + element.getAttribute("data-wos-capture-color") + '"]' + pseudo + "{" + declarations.map(([key, value]) => key + ":" + value + "!important").join(";") + "}"
    ).join("\n");
    (clonedDocument.head || clonedDocument.documentElement).appendChild(sheet);
  }

  // src/ui/overlays.js
  function hideExtensionUi() {
    const elements = Array.from(document.querySelectorAll(
      "#wos-mask-overlay,#wos-guidance-banner,#wos-pdf-floating-widget,#wos-picker-banner,#wos-smart-preview,#wos-toast-message,#wos-export-target-marker,#wos-region-adjuster,#wos-region-adjuster-panel"
    ));
    const states = elements.map((el) => ({ el, visibility: el.style.visibility }));
    elements.forEach((el) => {
      el.style.visibility = "hidden";
    });
    return () => states.forEach(({ el, visibility }) => {
      el.style.visibility = visibility;
    });
  }
  function createMaskOverlay() {
    let overlay = document.getElementById("wos-mask-overlay");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "wos-mask-overlay";
      overlay.setAttribute("aria-hidden", "true");
      overlay.setAttribute("data-html2canvas-ignore", "true");
      overlay.innerHTML = `
      <div class="wos-mask-panel top"></div>
      <div class="wos-mask-panel bottom"></div>
      <div class="wos-mask-panel left"></div>
      <div class="wos-mask-panel right"></div>
    `;
      document.documentElement.appendChild(overlay);
    }
    const topPanel = overlay.querySelector(".top");
    const bottomPanel = overlay.querySelector(".bottom");
    const leftPanel = overlay.querySelector(".left");
    const rightPanel = overlay.querySelector(".right");
    const update = (rect) => {
      if (!rect || rect.width <= 0 || rect.height <= 0) {
        topPanel.style.height = "100vh";
        bottomPanel.style.top = "100vh";
        leftPanel.style.width = "0";
        rightPanel.style.left = "100vw";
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
  function createGuidanceBanner(icon, text, shortcuts = []) {
    let banner = document.getElementById("wos-guidance-banner");
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "wos-guidance-banner";
      banner.setAttribute("data-html2canvas-ignore", "true");
      document.documentElement.appendChild(banner);
    }
    const iconNode = document.createElement("span");
    iconNode.className = "wos-guidance-icon";
    const textNode = document.createElement("span");
    textNode.className = "wos-guidance-text";
    const badges = document.createElement("div");
    badges.className = "wos-guidance-badges";
    banner.replaceChildren(iconNode, textNode, badges);
    const renderContent = (curIcon, curText, curShortcuts) => {
      if (iconNode.textContent !== curIcon) iconNode.textContent = curIcon;
      if (textNode.textContent !== curText) textNode.textContent = curText;
      if (badges.childElementCount === curShortcuts.length && curShortcuts.every((key, i) => badges.children[i].textContent === key)) return;
      badges.replaceChildren(...curShortcuts.map((key) => {
        const badge = document.createElement("span");
        badge.className = "wos-guidance-key";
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
  function createExportTargetMarker() {
    const marker = document.createElement("div");
    marker.id = "wos-export-target-marker";
    marker.setAttribute("aria-hidden", "true");
    marker.setAttribute("data-html2canvas-ignore", "true");
    marker.hidden = true;
    marker.innerHTML = '<span class="wos-export-target-marker__label"><i></i><b>将导出此区域</b></span>';
    document.documentElement.appendChild(marker);
    const label = marker.querySelector("b");
    return {
      update(rect, tag) {
        marker.hidden = !rect;
        if (!rect) return;
        Object.assign(marker.style, {
          left: rect.left + "px",
          top: rect.top + "px",
          width: rect.width + "px",
          height: rect.height + "px"
        });
        marker.classList.toggle("wos-marker-flip-label", rect.top < 38);
        const text = `<${tag}> ${rect.width} × ${rect.height} px · 点击锁定`;
        if (label.textContent !== text) label.textContent = text;
      },
      remove() {
        marker.remove();
      }
    };
  }
  function showToast(message, type = "info", duration = 2500) {
    let toast = document.getElementById("wos-toast-message");
    if (toast) toast.remove();
    toast = document.createElement("div");
    toast.id = "wos-toast-message";
    toast.setAttribute("data-html2canvas-ignore", "true");
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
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

  // src/core/renderer.js
  async function waitForRenderableAssets(targetElement, capture, signal) {
    const cleanups = [];
    const imageTasks = Array.from(targetElement.querySelectorAll("img")).filter((img) => {
      if (img.complete) return false;
      if (!capture) return true;
      const rect = img.getBoundingClientRect();
      if (!rect.width || !rect.height) return img.loading !== "lazy" && img.getClientRects().length > 0;
      const left = capture.x - window.scrollX;
      const top = capture.y - window.scrollY;
      return rect.right > left && rect.left < left + capture.width && rect.bottom > top && rect.top < top + capture.height;
    }).map((img) => new Promise((resolve) => {
      img.addEventListener("load", resolve, { once: true });
      img.addEventListener("error", resolve, { once: true });
      cleanups.push(() => {
        img.removeEventListener("load", resolve);
        img.removeEventListener("error", resolve);
      });
    }));
    const fontsReady = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
    let timer;
    try {
      await Promise.race([
        Promise.allSettled([fontsReady, ...imageTasks]),
        new Promise((resolve) => {
          signal.addEventListener("abort", resolve, { once: true });
          cleanups.push(() => signal.removeEventListener("abort", resolve));
        }),
        new Promise((resolve) => {
          timer = setTimeout(resolve, 2500);
        })
      ]);
    } finally {
      clearTimeout(timer);
      cleanups.forEach((cleanup) => cleanup());
    }
  }
  var yieldToBrowser = () => new Promise((resolve) => setTimeout(resolve, 0));
  async function renderSelection(targetElement, { capture, requestedScale, scale, mode, outputFormat, margins, usePng, job, scrollLock, fullScroll, pixelHeight }) {
    let canvas, cloneFrame, scrollPlan, clonedLayout;
    const restoreExtensionUi = hideExtensionUi();
    try {
      document.getElementById("wos-toast-message")?.remove();
      job.check();
      if (!targetElement.isConnected) throw new Error("选中的内容已被页面移除，请重新选择");
      if (fullScroll) {
        scrollPlan = createScrollCapturePlan(targetElement);
        scrollPlan.mark();
      }
      await yieldToBrowser();
      job.check();
      const renderOptions = {
        scale,
        useCORS: true,
        allowTaint: false,
        logging: false,
        backgroundColor: "#ffffff",
        onclone: (doc, root) => {
          cloneFrame = doc.defaultView.frameElement;
          job.check();
          scrollLock.restoreClone(doc);
          if (scrollPlan) {
            expandScrollCapture(doc, root, scrollPlan);
            prepareCaptureClone(doc, root);
            const bounds = root.getBoundingClientRect();
            scale = getSafeScale(bounds, requestedScale, outputFormat === "pdf" ? null : margins);
            if (scale < 0.75) throw new Error("滚动内容过长，请缩小范围后导出");
            renderOptions.scale = scale;
            renderOptions.width = Math.ceil(bounds.width);
            renderOptions.height = Math.ceil(bounds.height);
            if (outputFormat === "pdf") {
              clonedLayout = planPdfPages({
                width: Math.floor(renderOptions.width * scale),
                height: Math.floor(renderOptions.height * scale)
              }, { mode, margins, scale, targetElement: root });
            }
          } else prepareCaptureClone(doc);
          canvas = createRenderCanvas(renderOptions, outputFormat, margins, usePng, pixelHeight);
          if (canvas) renderOptions.canvas = canvas;
        },
        windowWidth: scrollLock.viewport.width,
        windowHeight: scrollLock.viewport.height,
        scrollX: scrollLock.viewport.x,
        scrollY: scrollLock.viewport.y,
        ...capture ? { x: capture.x, y: capture.y, width: capture.width, height: capture.height } : {}
      };
      canvas = await html2canvas(capture ? document.documentElement : targetElement, renderOptions);
      job.check();
      if (!canvas.width || !canvas.height) throw new Error("导出范围为空，请重新选择");
      return { canvas, scale, clonedLayout };
    } catch (error) {
      if (canvas) canvas.width = 0;
      throw error;
    } finally {
      scrollPlan?.restore();
      cloneFrame?.remove();
      restoreExtensionUi();
    }
  }

  // src/core/encoder.js
  function getJsPdfInstance() {
    if (window.jspdf && window.jspdf.jsPDF) return window.jspdf.jsPDF;
    if (typeof jsPDF !== "undefined") return jsPDF;
    return null;
  }
  function setPdfMetadata(pdf, fileName) {
    pdf.setProperties({
      title: fileName.replace(/\.pdf$/i, ""),
      subject: "Exported webpage region",
      creator: "Web Region PDF Exporter"
    });
  }
  async function downloadCanvasAsImage(canvas, fileName, outputFormat, job) {
    const isPng = outputFormat === "png";
    const mimeType = isPng ? "image/png" : "image/jpeg";
    const extension = isPng ? "png" : "jpg";
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, mimeType, isPng ? void 0 : 0.96));
    if (!blob) throw new Error("无法编码图片");
    job?.check();
    job?.stage("4 / 4 · 开始下载", 100);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${fileName.replace(/\.pdf$/i, "")}.${extension}`;
    link.style.display = "none";
    document.body.appendChild(link);
    try {
      link.click();
    } finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1e3);
    }
  }
  async function encodeCanvas(canvas, mimeType, quality) {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, mimeType, quality));
    if (!blob) throw new Error("无法编码图片，请缩小选区或降低倍率");
    return new Uint8Array(await blob.arrayBuffer());
  }
  function pngChunkString(data, fallback) {
    if (data.length <= 65536 && typeof data.toBase64 === "function") return atob(data.toBase64());
    return fallback(data);
  }
  function useCanvasPngStream(pdf) {
    const decode = pdf.processPNG;
    const toBinary = pdf.__addimage__?.arrayBufferToBinaryString;
    if (!decode || !toBinary || !pdf.decode?.FLATE_DECODE) return;
    pdf.processPNG = function(bytes, index, alias, compression) {
      const fallback = () => decode.call(this, bytes, index, alias, compression);
      if (!(bytes instanceof Uint8Array) || bytes.length < 45) return fallback();
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      if (view.getUint32(8) !== 13 || view.getUint32(12) !== 1229472850 || bytes[24] !== 8 || bytes[25] !== 2 || bytes[26] || bytes[27] || bytes[28]) return fallback();
      const width = view.getUint32(16);
      const height = view.getUint32(20);
      const chunks = [];
      for (let offset = 33; offset + 12 <= bytes.length; ) {
        const length = view.getUint32(offset);
        const type = view.getUint32(offset + 4);
        const end = offset + 8 + length;
        if (end + 4 > bytes.length) return fallback();
        if (type === 1229209940) {
          chunks.push(pngChunkString(bytes.subarray(offset + 8, end), toBinary));
        } else if (type === 1229278788 && chunks.length) {
          return {
            alias,
            index,
            width,
            height,
            data: chunks.join(""),
            colorSpace: "DeviceRGB",
            bitsPerComponent: 8,
            filter: pdf.decode.FLATE_DECODE,
            decodeParameters: "/Predictor 15 /Colors 3 /BitsPerComponent 8 /Columns " + width
          };
        } else if (type === 1951551059 || !(bytes[offset + 4] & 32)) {
          return fallback();
        }
        offset = end + 4;
      }
      return fallback();
    };
  }
  function createPdfWriter({ page, widthMm, ends }, { JsPDFClass, fileName, margins, usePng, job }) {
    const pdf = new JsPDFClass(page);
    setPdfMetadata(pdf, fileName);
    if (usePng) useCanvasPngStream(pdf);
    let next = 0;
    async function append(canvas, after = ends.length) {
      const source = after === next + 1 ? canvas : document.createElement("canvas");
      const start = ends[next - 1] ?? 0;
      if (ends[after - 1] - start !== canvas.height) throw new Error("分页尺寸已变化，请重试");
      try {
        let ctx;
        if (source !== canvas) {
          source.width = canvas.width;
          ctx = source.getContext("2d", { alpha: false });
          if (!ctx) throw new Error("分页画布分配失败，请降低倍率");
        }
        let top = 0;
        for (; next < after; next++) {
          const height = ends[next] - start - top;
          job.stage(`3 / 4 · 正在编码第 ${next + 1} / ${ends.length} 页`, 35 + 60 * next / ends.length);
          if (ctx) {
            if (source.height !== height) source.height = height;
            ctx.fillStyle = "#fff";
            ctx.fillRect(0, 0, source.width, height);
            ctx.drawImage(canvas, 0, top, canvas.width, height, 0, 0, source.width, height);
          }
          const bytes = await encodeCanvas(source, usePng ? "image/png" : "image/jpeg", usePng ? void 0 : 0.96);
          job.check();
          if (next) pdf.addPage();
          pdf.addImage(
            bytes,
            usePng ? "PNG" : "JPEG",
            margins.left,
            margins.top,
            widthMm,
            height * widthMm / canvas.width,
            "page-" + (next + 1),
            "FAST"
          );
          top += height;
        }
      } finally {
        if (source !== canvas) source.width = 0;
      }
    }
    return {
      append,
      save() {
        job.check();
        if (next !== ends.length) throw new Error("分页尚未完成");
        pdf.save(fileName);
      }
    };
  }

  // src/ui/progress.js
  function createExportJob() {
    const controller = new AbortController();
    const started = performance.now();
    const panel = document.createElement("section");
    panel.id = "wos-export-progress";
    panel.setAttribute("data-html2canvas-ignore", "true");
    panel.setAttribute("aria-label", "导出进度");
    panel.innerHTML = '<div class="wos-progress-heading"><strong>正在导出</strong><span class="wos-progress-time" aria-hidden="true">0.0 s</span></div><div class="wos-progress-track" aria-hidden="true"><i></i></div><p role="status" aria-live="polite"></p><button type="button">取消导出</button>';
    document.documentElement.appendChild(panel);
    const status = panel.querySelector("p");
    const button = panel.querySelector("button");
    const cancel = () => {
      controller.abort();
      button.disabled = true;
      status.textContent = "取消已请求，等待当前处理阶段结束…";
    };
    const onKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        cancel();
      }
    };
    button.addEventListener("click", cancel);
    document.addEventListener("keydown", onKey, true);
    const timer = setInterval(() => {
      panel.querySelector(".wos-progress-time").textContent = ((performance.now() - started) / 1e3).toFixed(1) + " s";
    }, 200);
    return {
      signal: controller.signal,
      get cancelled() {
        return controller.signal.aborted;
      },
      check() {
        if (controller.signal.aborted) throw new DOMException("已取消导出", "AbortError");
      },
      stage(text, progress) {
        this.check();
        status.textContent = text;
        panel.querySelector(".wos-progress-track i").style.width = progress + "%";
      },
      elapsed() {
        return ((performance.now() - started) / 1e3).toFixed(1);
      },
      close() {
        clearInterval(timer);
        document.removeEventListener("keydown", onKey, true);
        panel.remove();
      }
    };
  }

  // src/core/capture.js
  function getCleanFileName() {
    const heading = document.querySelector("h1") || document.querySelector("h2") || document.title;
    let titleText = typeof heading === "string" ? heading : heading.innerText || document.title;
    titleText = titleText.replace(/\s*[-_–|]\s*(Web of Science|Clarivate|Nature|ScienceDirect|SpringerLink|Wiley Online Library|PubMed|IEEE Xplore|CNKI|知网|百度学术|核心合集).*$/i, "").trim();
    const clean = titleText.replace(/[\\/:*?"<>|\r\n]+/g, "_").replace(/\s+/g, "_").substring(0, 70);
    return clean ? `${clean}.pdf` : "Academic_Document.pdf";
  }
  function getRequestedFileName(fileName) {
    const clean = String(fileName || "").trim().replace(/\.(pdf|png|jpe?g)$/i, "").replace(/[\\/:*?"<>|\r\n]+/g, "_").replace(/\s+/g, "_").substring(0, 70);
    return clean ? `${clean}.pdf` : getCleanFileName();
  }
  async function resolveMargins(outputFormat, mode, saved) {
    const defaults = outputFormat !== "pdf" ? { top: 0, bottom: 0, left: 0, right: 0 } : mode === "a4" ? { top: 12, bottom: 12, left: 10, right: 10 } : { top: 6, bottom: 6, left: 6, right: 6 };
    if (saved === void 0 && chrome.storage?.local) {
      saved = (await chrome.storage.local.get(["wos_margins"]))?.wos_margins;
    }
    return Object.fromEntries(Object.entries(defaults).map(([edge, fallback]) => {
      const value = saved?.[edge];
      const n = Number(value);
      return [edge, value == null || value === "" || !Number.isFinite(n) ? fallback : Math.max(0, Math.min(50, n))];
    }));
  }
  async function renderLongPdf(target, settings, pdfOptions) {
    const { capture, job, margins, requestedScale } = settings;
    const ratio = (297 - margins.top - margins.bottom) / (210 - margins.left - margins.right);
    const scale = getSafeScale({ width: capture.width, height: capture.width * ratio }, requestedScale);
    if (scale < 0.75) throw new Error("选区过宽，请缩小范围");
    const size = { width: Math.floor(capture.width * scale), height: Math.floor(capture.height * scale) };
    const layout = planPdfPages(size, { mode: "a4", margins, scale, targetElement: target, capture });
    const batches = pageBatches(size.width, layout.ends);
    const writer = createPdfWriter(layout, pdfOptions);
    for (const { start, end, first, after } of batches) {
      job.stage(`正在分段渲染第 ${first + 1}–${after} 页，共 ${layout.ends.length} 页`, 35 + 60 * first / layout.ends.length);
      const { canvas } = await renderSelection(target, {
        ...settings,
        scale,
        pixelHeight: end - start,
        capture: { ...capture, y: capture.y + start / scale, height: (end - start) / scale }
      });
      try {
        await writer.append(canvas, after);
      } finally {
        canvas.width = 0;
      }
    }
    return { writer, scale, pages: layout.ends.length };
  }
  async function renderFile(target, settings, pdfOptions, mode) {
    const { capture, outputFormat, margins, job, requestedScale } = settings;
    const size = capture || { width: target.scrollWidth, height: target.scrollHeight };
    const limit = getSafeScale(size, requestedScale, outputFormat === "pdf" ? null : margins);
    if (capture && outputFormat === "pdf" && mode === "a4" && limit < requestedScale) {
      return renderLongPdf(target, settings, pdfOptions);
    }
    if (limit < 0.75) throw new Error("选区过大，请缩小范围或使用 A4 页面矩形");
    job.stage("2 / 4 · 渲染选区，复杂页面可能需要更久", 30);
    const { canvas, scale, clonedLayout } = await renderSelection(target, { ...settings, mode, scale: limit });
    try {
      job.stage("3 / 4 · 编码文件", 35);
      await yieldToBrowser();
      job.check();
      if (outputFormat !== "pdf") {
        await downloadCanvasAsImage(canvas, pdfOptions.fileName, outputFormat, job);
        return { scale, width: canvas.width, height: canvas.height };
      }
      const layout = clonedLayout ?? planPdfPages(canvas, { mode, margins, scale, targetElement: target, capture });
      if (mode !== "a4" && layout.page.format === "a4") showToast("选区超出单页尺寸上限，已切换 A4 分页");
      const writer = createPdfWriter(layout, pdfOptions);
      await writer.append(canvas);
      return { writer, scale, pages: layout.ends.length };
    } finally {
      canvas.width = 0;
    }
  }
  async function exportSelection(target, options) {
    const { captureRect: capture, fullScroll, exportMode: mode, losslessPng: usePng, outputFormat } = options;
    const requested = Number(options.resolutionScale);
    const requestedScale = Number.isFinite(requested) && requested > 0 ? Math.min(4, requested) : 2;
    const primary = document.getElementById("wos-btn-auto-export");
    const job = createExportJob();
    let scrollLock;
    try {
      scrollLock = freezeCaptureScroll();
      primary?.classList.add("loading");
      const JsPDFClass = getJsPdfInstance();
      if (typeof html2canvas === "undefined" || outputFormat === "pdf" && !JsPDFClass) {
        throw new Error("导出组件未加载，请刷新页面重试");
      }
      job.stage("1 / 4 · 准备页面与图片", 10);
      await yieldToBrowser();
      job.check();
      const margins = await resolveMargins(outputFormat, mode, options.margins);
      job.check();
      await waitForRenderableAssets(target, capture, job.signal);
      job.check();
      const fileName = getRequestedFileName(options.fileName);
      const result = await renderFile(
        target,
        { job, capture, fullScroll, scrollLock, outputFormat, usePng, requestedScale, margins },
        { JsPDFClass, job, fileName, margins, usePng },
        mode
      );
      if (result.writer) {
        job.stage("4 / 4 · 开始下载", 100);
        await yieldToBrowser();
        result.writer.save();
      }
      const dimensions = result.pages ? `${result.pages} 页` : `${result.width} × ${result.height} px`;
      showToast(`✅ ${outputFormat.toUpperCase()} · ${dimensions} · ${result.scale.toFixed(2)}× · ${job.elapsed()} s · 已开始下载`, "success", 4e3);
      return true;
    } catch (err) {
      if (job.cancelled || err?.name === "AbortError") {
        showToast("已取消导出，选区已保留", "info", 3e3);
      } else {
        console.error("导出异常:", err);
        showToast("❌ 生成失败: " + (err?.message || "未知错误"), "warning", 4e3);
      }
      return false;
    } finally {
      primary?.classList.remove("loading");
      job.close();
      scrollLock?.restore();
    }
  }

  // src/selection/edges.js
  var SNAP_DISTANCE = 6;
  function pageBounds(rect, x, y, width, height) {
    if (rect.right <= rect.left || rect.bottom <= rect.top) return null;
    const left = Math.max(0, Math.floor(rect.left + x));
    const top = Math.max(0, Math.floor(rect.top + y));
    const right = Math.min(width, Math.ceil(rect.right + x));
    const bottom = Math.min(height, Math.ceil(rect.bottom + y));
    if (right <= left || bottom <= top) return null;
    return { left, top, right, bottom };
  }
  var pageWidth = () => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth, innerWidth);
  var pageHeight = () => Math.max(document.documentElement.scrollHeight, document.body.scrollHeight, innerHeight);
  function isVisible(element) {
    if (element.checkVisibility) {
      return element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
    }
    if (getComputedStyle(element).visibility !== "visible") return false;
    for (let el = element; el; el = el.parentElement) {
      if (getComputedStyle(el).opacity === "0") return false;
    }
    return true;
  }
  function clippingBox(parent) {
    const style = getComputedStyle(parent);
    if (style.display === "inline" || style.display === "contents" || style.overflowX === "visible" && style.overflowY === "visible") return null;
    const clip = parent.getBoundingClientRect();
    const sx = parent.offsetWidth ? clip.width / parent.offsetWidth : 1;
    const sy = parent.offsetHeight ? clip.height / parent.offsetHeight : 1;
    const left = clip.left + parent.clientLeft * sx;
    const top = clip.top + parent.clientTop * sy;
    return {
      left: style.overflowX === "visible" ? -Infinity : left,
      right: style.overflowX === "visible" ? Infinity : left + parent.clientWidth * sx,
      top: style.overflowY === "visible" ? -Infinity : top,
      bottom: style.overflowY === "visible" ? Infinity : top + parent.clientHeight * sy
    };
  }
  function visibleBox(element, rect, clips) {
    if (!rect.width || !rect.height || !isVisible(element)) return null;
    const box = { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
    for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      if (parent === document.documentElement) break;
      if (!clips.has(parent)) clips.set(parent, clippingBox(parent));
      const clip = clips.get(parent);
      if (!clip) continue;
      box.left = Math.max(clip.left, box.left);
      box.right = Math.min(clip.right, box.right);
      box.top = Math.max(clip.top, box.top);
      box.bottom = Math.min(clip.bottom, box.bottom);
      if (box.right <= box.left || box.bottom <= box.top) return null;
    }
    return box;
  }
  function elementBounds(element) {
    const box = visibleBox(element, element.getBoundingClientRect(), /* @__PURE__ */ new Map());
    return box && pageBounds(box, scrollX, scrollY, pageWidth(), pageHeight());
  }
  function viewportRect(bounds) {
    return {
      left: bounds.left - scrollX,
      top: bounds.top - scrollY,
      width: bounds.right - bounds.left,
      height: bounds.bottom - bounds.top
    };
  }
  var overlays = "#wos-region-adjuster,#wos-region-adjuster-panel,#wos-export-target-marker,#wos-mask-overlay,#wos-guidance-banner,#wos-pdf-floating-widget,#wos-toast-message";
  function snapEdges(sides, x, y) {
    const d = SNAP_DISTANCE + 1;
    const offsets = [0, -d, d];
    const horizontal = sides.some((side) => side === "left" || side === "right");
    const vertical = sides.some((side) => side === "top" || side === "bottom");
    const seen = /* @__PURE__ */ new Set();
    const clips = /* @__PURE__ */ new Map();
    const result = {};
    const sx = scrollX, sy = scrollY;
    function consider(el) {
      if (seen.has(el) || el === document.body || el === document.documentElement) return;
      seen.add(el);
      if (el.closest(overlays)) return;
      const rect = el.getBoundingClientRect();
      if (rect.width < 8 || rect.height < 8) return;
      if (getComputedStyle(el).display === "inline") return;
      const box = visibleBox(el, rect, clips);
      if (!box) return;
      for (const side of sides) {
        const isX = side === "left" || side === "right";
        const position = isX ? x : y;
        const round = side === "left" || side === "top" ? Math.floor : Math.ceil;
        for (const edge of isX ? [box.left, box.right] : [box.top, box.bottom]) {
          const candidate = round(edge + (isX ? sx : sy));
          const gap = Math.abs(candidate - position);
          if (gap <= SNAP_DISTANCE && (result[side] == null || gap < Math.abs(result[side] - position))) {
            result[side] = candidate;
          }
        }
      }
    }
    for (const dx of horizontal ? offsets : [0]) {
      for (const dy of vertical ? offsets : [0]) {
        const px = x - sx + dx, py = y - sy + dy;
        if (px < 0 || py < 0 || px >= innerWidth || py >= innerHeight) continue;
        for (const el of document.elementsFromPoint(px, py)) consider(el);
        if (sides.every((side) => result[side] === (side === "left" || side === "right" ? x : y))) return result;
      }
    }
    return result;
  }

  // src/selection/drag.js
  var MIN_SIZE = 1;
  function bindDrag({ state, handles, adjuster, render, pending, disabled }) {
    let scrollFrame = 0;
    let pointerX = 0;
    let pointerY = 0;
    let bypassSnap = false;
    let initialEdge;
    let grabOffsetX = 0;
    let grabOffsetY = 0;
    const moveEdge = () => {
      if (!state.dragging) return;
      const pointX = pointerX + window.scrollX - grabOffsetX;
      const pointY = pointerY + window.scrollY - grabOffsetY;
      const pWidth = pageWidth();
      const pHeight = pageHeight();
      if (state.dragging === "move") {
        const w = state.right - state.left;
        const h = state.bottom - state.top;
        state.left = Math.max(0, Math.min(Math.round(pointX), pWidth - w));
        state.right = state.left + w;
        state.top = Math.max(0, Math.min(Math.round(pointY), pHeight - h));
        state.bottom = state.top + h;
      } else {
        const snapped = [];
        const sides = state.dragging.split("-");
        const x = Math.round(pointX), y = Math.round(pointY);
        const raw = { left: x, right: x, top: y, bottom: y };
        const moved = sides.some((side) => initialEdge[side] !== raw[side]);
        const edges = moved && !bypassSnap ? snapEdges(sides, x, y) : {};
        for (const side of sides) {
          const edge = initialEdge[side] === raw[side] ? null : edges[side];
          const value = edge ?? raw[side];
          if (side === "top") state.top = Math.max(0, Math.min(value, state.bottom - MIN_SIZE));
          if (side === "bottom") state.bottom = Math.min(pHeight, Math.max(value, state.top + MIN_SIZE));
          if (side === "left") state.left = Math.max(0, Math.min(value, state.right - MIN_SIZE));
          if (side === "right") state.right = Math.min(pWidth, Math.max(value, state.left + MIN_SIZE));
          if (state[side] === edge) snapped.push(side);
        }
        adjuster.dataset.snapped = snapped.join(" ");
      }
      render();
    };
    const scheduleRender = () => {
      if (!pending() && !scrollFrame) scrollFrame = requestAnimationFrame(updateFrame);
    };
    const updateFrame = () => {
      scrollFrame = 0;
      if (pending()) return;
      if (!state.dragging) return render();
      const deltaY = pointerY < 48 ? -16 : pointerY > window.innerHeight - 48 ? 16 : 0;
      const deltaX = pointerX < 48 ? -16 : pointerX > window.innerWidth - 48 ? 16 : 0;
      if (deltaY || deltaX) {
        const { scrollX: scrollX2, scrollY: scrollY2 } = window;
        window.scrollBy({ left: deltaX, top: deltaY, behavior: "instant" });
        if (scrollX2 !== window.scrollX || scrollY2 !== window.scrollY) scheduleRender();
      }
      moveEdge();
    };
    const finishDrag = (event) => {
      if (event?.pointerId != null && event.pointerId !== state.pointerId) return;
      cancelAnimationFrame(scrollFrame);
      scrollFrame = 0;
      if (!state.dragging) return;
      if (event?.type === "pointerup") {
        pointerX = event.clientX;
        pointerY = event.clientY;
        bypassSnap = event.altKey;
      }
      moveEdge();
      state.dragging = null;
      initialEdge = null;
      delete adjuster.dataset.snapped;
      document.body.classList.remove(
        "wos-region-resizing",
        "wos-moving-region",
        "wos-resizing-top",
        "wos-resizing-bottom",
        "wos-resizing-left",
        "wos-resizing-right",
        "wos-resizing-top-left",
        "wos-resizing-top-right",
        "wos-resizing-bottom-left",
        "wos-resizing-bottom-right"
      );
      document.removeEventListener("pointermove", onPointerMove, true);
      document.removeEventListener("pointerup", finishDrag, true);
      document.removeEventListener("pointercancel", finishDrag, true);
    };
    const onPointerMove = (event) => {
      if (!state.dragging || event.pointerId !== state.pointerId) return;
      event.preventDefault();
      pointerX = event.clientX;
      pointerY = event.clientY;
      bypassSnap = event.altKey;
      scheduleRender();
    };
    const startDrag = (event) => {
      if (event.button !== 0 || state.dragging || disabled()) return;
      event.preventDefault();
      event.stopPropagation();
      const edge = event.currentTarget.dataset.edge;
      state.pointerId = event.pointerId;
      state.dragging = edge;
      initialEdge = { ...state };
      pointerX = event.clientX;
      pointerY = event.clientY;
      bypassSnap = event.altKey;
      if (edge === "move") {
        grabOffsetX = pointerX + window.scrollX - state.left;
        grabOffsetY = pointerY + window.scrollY - state.top;
      } else {
        if (edge.includes("top")) grabOffsetY = pointerY + window.scrollY - state.top;
        else if (edge.includes("bottom")) grabOffsetY = pointerY + window.scrollY - state.bottom;
        else grabOffsetY = 0;
        if (edge.includes("left")) grabOffsetX = pointerX + window.scrollX - state.left;
        else if (edge.includes("right")) grabOffsetX = pointerX + window.scrollX - state.right;
        else grabOffsetX = 0;
      }
      event.currentTarget.setPointerCapture(event.pointerId);
      scheduleRender();
      document.body.classList.add("wos-region-resizing");
      if (edge === "move") document.body.classList.add("wos-moving-region");
      else document.body.classList.add(`wos-resizing-${edge}`);
      document.addEventListener("pointermove", onPointerMove, true);
      document.addEventListener("pointerup", finishDrag, true);
      document.addEventListener("pointercancel", finishDrag, true);
    };
    const events = new AbortController();
    const options = { capture: true, signal: events.signal };
    handles.forEach((el) => el.addEventListener("pointerdown", startDrag, options));
    window.addEventListener("scroll", scheduleRender, options);
    window.addEventListener("resize", scheduleRender, options);
    window.addEventListener("blur", finishDrag, options);
    return {
      finish: finishDrag,
      dispose() {
        events.abort();
        finishDrag();
      }
    };
  }

  // src/selection/detector.js
  var nonContent = 'nav,aside,footer,[role="navigation"],[role="complementary"],[role="toolbar"],[aria-hidden="true"],[data-html2canvas-ignore]';
  function visibleContent(el) {
    if (el.closest(nonContent)) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && isVisible(el);
  }
  function findSmartContentContainer() {
    const textCache = /* @__PURE__ */ new Map();
    const readText = (element) => {
      if (!textCache.has(element)) textCache.set(element, element.innerText || "");
      return textCache.get(element);
    };
    for (const heading of document.querySelectorAll("h1, h2")) {
      if (!visibleContent(heading)) continue;
      const article = heading.closest('article,[role="article"],.paper-content,.full-record,.main-record');
      let curr = heading.parentElement;
      while (curr && curr !== document.body && curr !== document.documentElement) {
        if (textCache.has(curr)) break;
        const text = readText(curr);
        const hasCore = text.includes("摘要") || text.includes("Abstract") || text.includes("作者") || text.includes("Authors") || text.includes("DOI");
        const hasRight = text.includes("引文网络") || text.includes("Citation Network") || text.includes("被引频次");
        const hasLeft = text.includes("我的 Web of Science") || text.includes("个人信息通知");
        if (hasCore && !hasRight && !hasLeft && !curr.matches("header,hgroup") && visibleContent(curr)) {
          if (article && article.contains(curr) && visibleContent(article)) return article;
          if (!curr.querySelector('aside,[role="complementary"]')) return curr;
        }
        curr = curr.parentElement;
      }
    }
    const genericSelectors = [
      "app-record-full .full-record-container",
      "app-full-record .main-record",
      "article",
      '[role="article"]',
      '[role="main"]',
      "main",
      ".article-container",
      ".paper-content",
      ".full-record",
      "#main-content"
    ];
    let bestCandidate = null;
    let bestScore = -Infinity;
    for (const el of document.querySelectorAll(genericSelectors.join(","))) {
      if (!(el instanceof HTMLElement) || !visibleContent(el)) continue;
      const text = readText(el).trim();
      if (!text || text.length <= 100 && !el.matches('article,[role="article"]')) continue;
      const score = getContentScore(el, text);
      if (score > bestScore) {
        bestCandidate = el;
        bestScore = score;
      }
    }
    if (bestCandidate) return bestCandidate;
    const allArticles = document.querySelectorAll("div, section, article");
    let bestEl = null;
    let maxLen = 0;
    for (const el of allArticles) {
      const text = textCache.get(el) ?? el.innerText ?? "";
      const len = text.trim().length;
      if (len > maxLen && len < 5e4 && visibleContent(el)) {
        if (!text.includes("我的 Web of Science") && !text.includes("引文网络")) {
          maxLen = len;
          bestEl = el;
        }
      }
    }
    return bestEl;
  }
  function getContentScore(el, text) {
    const textScore = Math.min(text.length, 18e3);
    const linkText = Array.from(el.querySelectorAll("a")).reduce((total, link) => total + (link.innerText || "").trim().length, 0);
    const linkPenalty = Math.min(linkText / Math.max(text.length, 1), 1) * 8e3;
    const tagBonus = el.matches('article,[role="article"]') ? 3500 : el.matches('main,[role="main"]') ? 2500 : 0;
    const classBonus = /article|content|paper|record|document|post/i.test(`${el.id} ${el.className}`) ? 1400 : 0;
    const chromePenalty = el.querySelector('aside,[role="complementary"]') ? 18e3 : 0;
    return textScore + tagBonus + classBonus - linkPenalty - chromePenalty;
  }
  function findScrollCaptureTarget(selected) {
    const isScrollable = (element) => {
      const style = getComputedStyle(element);
      return /(auto|scroll|overlay)/.test(style.overflowY) && element.clientHeight > 0 && element.scrollHeight > element.clientHeight + 2;
    };
    let scroller = null;
    for (let node = selected; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
      if (isScrollable(node)) {
        scroller = node;
        break;
      }
    }
    if (!scroller) {
      let panel = null;
      for (let node = selected; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
        if (node.matches('aside,dialog,[role="dialog"]') || getComputedStyle(node).position === "fixed") {
          panel = node;
          break;
        }
      }
      if (!panel) return null;
      const searchRoot = panel || selected;
      scroller = [...searchRoot.querySelectorAll("*")].find((node) => isScrollable(node) && node.getBoundingClientRect().width >= searchRoot.getBoundingClientRect().width * 0.6);
    }
    if (!scroller) return null;
    let root = scroller;
    for (let node = scroller; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
      const rect = node.getBoundingClientRect();
      if (rect.width > window.innerWidth * 0.9) break;
      if (getComputedStyle(node).position === "fixed" || node.matches('[role="dialog"],dialog,aside')) root = node;
    }
    return root;
  }

  // src/selection/adjuster.js
  function openRegionAdjuster(target, options, source, { onClose, onRepick, onExport }) {
    const scrollTarget = findScrollCaptureTarget(target);
    let fullScroll = Boolean(scrollTarget);
    const initialCoords = elementBounds(target);
    if (!initialCoords) {
      onClose();
      showToast("选区不可见，请重新选择", "warning");
      return;
    }
    const state = { ...initialCoords, dragging: null };
    const MIN_SIZE2 = 1;
    let exportPending = false;
    let estimatedHeight = 0;
    if (scrollTarget) {
      let extra = 0;
      for (const element of scrollTarget.querySelectorAll("*")) {
        if (/(auto|scroll|overlay)/.test(getComputedStyle(element).overflowY)) extra = Math.max(extra, element.scrollHeight - element.clientHeight);
      }
      estimatedHeight = Math.max(scrollTarget.scrollHeight, scrollTarget.getBoundingClientRect().height + extra);
    }
    const maskOverlay = createMaskOverlay();
    const bannerPrompt = source === "smart" ? "已自动识别正文主体 · 拖动手柄调整选区 · Enter 确认导出" : "已锁定选区 · 拖动手柄调整边界 · 拖动框体平移 · Enter 确认导出";
    const guidanceBanner = createGuidanceBanner(source === "smart" ? "✨" : "📐", bannerPrompt, ["Enter 导出", "方向键 微调", "Esc 取消"]);
    const adjuster = document.createElement("div");
    adjuster.id = "wos-region-adjuster";
    adjuster.setAttribute("data-html2canvas-ignore", "true");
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
    const panel = document.createElement("div");
    panel.id = "wos-region-adjuster-panel";
    panel.setAttribute("data-html2canvas-ignore", "true");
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
      const mode = document.createElement("select");
      mode.className = "wos-region-scroll-mode";
      mode.setAttribute("aria-label", "截图范围模式");
      mode.innerHTML = '<option value="scroll">完整滚动区域（自动展开全部内容）</option><option value="page">页面矩形（手动调整大小）</option>';
      panel.querySelector(".wos-region-size-inputs").before(mode);
      mode.addEventListener("change", () => {
        drag.finish();
        fullScroll = mode.value === "scroll";
        render();
      });
    }
    const hud = adjuster.querySelector(".wos-region-hud");
    const hudDim = hud.querySelector(".wos-region-hud-dim");
    const hudMeta = hud.querySelector(".wos-region-hud-meta");
    const widthInput = panel.querySelector('[data-size="width"]');
    const heightInput = panel.querySelector('[data-size="height"]');
    const handles = adjuster.querySelectorAll(".wos-region-handle, .wos-region-move-surface");
    const resetButton = panel.querySelector('[data-action="reset-size"]');
    const formatLabel = `${options.outputFormat.toUpperCase()} · ${options.resolutionScale}×`;
    let renderedMode;
    const render = () => {
      if (exportPending) return;
      if (renderedMode !== fullScroll) {
        renderedMode = fullScroll;
        guidanceBanner.update(fullScroll ? "📜" : "📐", fullScroll ? "将导出整个滚动容器（包括标题）· 高度为估算，文件尺寸以实际展开为准" : "拖动边缘自动吸附 · 按住 Alt 自由调整 · 方向键微调", ["Enter 导出", "Esc 取消"]);
        resetButton.disabled = widthInput.disabled = heightInput.disabled = fullScroll;
        handles.forEach((el) => {
          el.hidden = fullScroll;
          el.style.display = fullScroll ? "none" : "";
        });
        hudMeta.textContent = fullScroll ? "完整滚动区域" : formatLabel;
      }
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
      const dimensions = `${width} × ${fullScroll ? "约 " : ""}${height} px`;
      if (hudDim.textContent !== dimensions) hudDim.textContent = dimensions;
      hud.classList.toggle("flipped", viewRect.top < 42);
      Object.assign(adjuster.style, {
        left: `${viewRect.left}px`,
        top: `${viewRect.top}px`,
        width: `${viewRect.width}px`,
        height: `${viewRect.height}px`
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
      panel.style.bottom = "auto";
      panel.style.right = "auto";
    };
    const drag = bindDrag({
      state,
      handles,
      adjuster,
      render,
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
      document.removeEventListener("keydown", onKeyDown, true);
    };
    const triggerExport = async () => {
      if (exportPending) return;
      if (!(fullScroll ? scrollTarget : target).isConnected) {
        showToast("原区域已被页面移除，请重选", "warning");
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
        showToast("页面范围已变化，请重新选择", "warning");
        return;
      }
      exportPending = true;
      panel.setAttribute("aria-busy", "true");
      panel.querySelectorAll("button,input,select").forEach((el) => {
        el.disabled = true;
      });
      let success = false;
      try {
        success = await onExport(fullScroll ? scrollTarget : document.documentElement, {
          ...options,
          fullScroll,
          captureRect: fullScroll ? void 0 : captureRect
        });
      } finally {
        exportPending = false;
        if (success) close();
        else {
          panel.removeAttribute("aria-busy");
          panel.querySelectorAll("button,input,select").forEach((el) => {
            el.disabled = false;
          });
          renderedMode = void 0;
          render();
          panel.querySelector('[data-action="export"]').focus({ preventScroll: true });
        }
      }
    };
    const onKeyDown = (event) => {
      if (exportPending) return;
      if (event.key === "Escape") {
        close();
        showToast("已取消选区", "info", 1500);
        return;
      }
      if (event.key === "Enter" && !["INPUT", "SELECT", "BUTTON"].includes(document.activeElement?.tagName)) {
        event.preventDefault();
        triggerExport();
        return;
      }
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) {
        if (fullScroll || ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName) || document.activeElement?.isContentEditable) return;
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
        const dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
        const edge = document.activeElement?.dataset?.edge;
        if (edge && edge !== "move") {
          if (edge.includes("left")) state.left = Math.max(0, Math.min(state.right - MIN_SIZE2, state.left + dx));
          if (edge.includes("right")) state.right = Math.min(pageWidth(), Math.max(state.left + MIN_SIZE2, state.right + dx));
          if (edge.includes("top")) state.top = Math.max(0, Math.min(state.bottom - MIN_SIZE2, state.top + dy));
          if (edge.includes("bottom")) state.bottom = Math.min(pageHeight(), Math.max(state.top + MIN_SIZE2, state.bottom + dy));
        } else {
          const x = Math.max(-state.left, Math.min(dx, pageWidth() - state.right));
          const y = Math.max(-state.top, Math.min(dy, pageHeight() - state.bottom));
          state.left += x;
          state.right += x;
          state.top += y;
          state.bottom += y;
        }
        render();
      }
    };
    const applySize = () => {
      const w = Number(widthInput.value);
      const h = Number(heightInput.value);
      if (Number.isFinite(w) && w >= MIN_SIZE2) {
        state.right = Math.min(pageWidth(), state.left + w);
      }
      if (Number.isFinite(h) && h >= MIN_SIZE2) {
        state.bottom = Math.min(pageHeight(), state.top + h);
      }
      widthInput.value = String(Math.round(state.right - state.left));
      heightInput.value = String(Math.round(state.bottom - state.top));
      render();
    };
    [widthInput, heightInput].forEach((input) => {
      input.addEventListener("change", applySize);
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          applySize();
          input.blur();
        }
      });
    });
    panel.addEventListener("click", (event) => {
      if (exportPending) return;
      const action = event.target.closest("button")?.dataset.action;
      if (action === "export") {
        triggerExport();
      } else if (action === "reset-size") {
        state.left = initialCoords.left;
        state.top = initialCoords.top;
        state.right = initialCoords.right;
        state.bottom = initialCoords.bottom;
        render();
      } else if (action === "repick") {
        close();
        onRepick();
      } else if (action === "cancel") {
        close();
        showToast("已取消选区", "info", 1500);
      }
    });
    document.addEventListener("keydown", onKeyDown, true);
    render();
  }

  // src/selection/picker.js
  var ignored = "#wos-guidance-banner,#wos-pdf-floating-widget,#wos-mask-overlay,#wos-export-target-marker";
  function startElementPicker(onSelect, onCancel) {
    const banner = createGuidanceBanner("🎯", "移动鼠标高亮选择区块 · 点击锁定", ["↑ 选父级", "Esc 退出"]);
    const mask = createMaskOverlay();
    const marker = createExportTargetMarker();
    let current, point, frame, expanded = false;
    const observer = new ResizeObserver(schedule);
    function hit(x, y) {
      let el = document.elementFromPoint(x, y);
      if (!el || el.closest(ignored)) return null;
      if (!isVisible(el)) {
        el = document.elementsFromPoint(x, y).find((node) => !node.closest(ignored) && isVisible(node));
        if (!el) return null;
      }
      return el.ownerSVGElement || el;
    }
    function highlight(target) {
      if (current !== target) {
        observer.disconnect();
        current?.classList.remove("wos-element-highlighted");
        current = target;
        if (current) {
          current.classList.add("wos-element-highlighted");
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
      if (expanded) banner.update("🎯", "移动鼠标高亮选择区块 · 点击锁定", ["↑ 选父级", "Esc 退出"]);
      point = { x: event.clientX, y: event.clientY };
      expanded = false;
      schedule();
    }
    function onClick(event) {
      if (event.target.closest(ignored)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const selected = expanded && current?.isConnected ? current : hit(event.clientX, event.clientY);
      if (!selected || !elementBounds(selected)) return;
      stop();
      onSelect(selected);
    }
    function onKeyDown(event) {
      if (event.key === "ArrowUp" && point) {
        event.preventDefault();
        const target = expanded ? current : hit(point.x, point.y);
        const parent = target?.parentElement;
        if (!parent || parent === document.body || parent === document.documentElement) return;
        expanded = true;
        highlight(parent);
        banner.update("🎯", `已扩大至父级元素: <${parent.tagName.toLowerCase()}> · 点击确认锁定`, ["↑ 选父级", "Esc 退出"]);
      } else if (event.key === "Escape") {
        stop();
        onCancel();
        showToast("已退出选择", "info", 1500);
      }
    }
    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };
    function stop() {
      listeners.abort();
      observer.disconnect();
      cancelAnimationFrame(frame);
      current?.classList.remove("wos-element-highlighted");
      marker.remove();
      mask.remove();
      banner.remove();
    }
    document.addEventListener("mousemove", onMouseMove, options);
    document.addEventListener("click", onClick, options);
    document.addEventListener("keydown", onKeyDown, options);
    window.addEventListener("resize", schedule, options);
    window.addEventListener("scroll", schedule, options);
  }

  // src/ui/widget.js
  function createWidget(prefs, launch, busy) {
    function getOutputLabel() {
      return prefs.outputFormat === "pdf" ? "PDF" : prefs.outputFormat.toUpperCase();
    }
    function updateFloatingBadge() {
      const label = document.querySelector("#wos-btn-auto-export > span");
      if (label && !busy()) label.textContent = `智能导出 ${getOutputLabel()}`;
      const badge = document.getElementById("wos-quick-badge");
      if (badge) {
        const modeText = prefs.exportMode === "a4" ? "A4 纸" : "自适应";
        badge.textContent = `${prefs.resolutionScale}x · ${prefs.outputFormat === "pdf" ? modeText : getOutputLabel()}`;
        badge.disabled = prefs.outputFormat !== "pdf";
      }
    }
    function initFloatingWidget() {
      if (document.getElementById("wos-pdf-floating-widget")) return;
      const widget = document.createElement("div");
      widget.id = "wos-pdf-floating-widget";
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
        ${prefs.resolutionScale}x · ${prefs.exportMode === "a4" ? "A4 纸" : "自适应"}
      </button>

      <div class="wos-widget-divider"></div>
      <button class="wos-widget-close" id="wos-btn-minimize" title="最小化">✕</button>
    `;
      document.body.appendChild(widget);
      widget.setAttribute("data-html2canvas-ignore", "true");
      updateFloatingBadge();
      const autoBtn = widget.querySelector("#wos-btn-auto-export");
      const pickBtn = widget.querySelector("#wos-btn-pick-export");
      const badgeBtn = widget.querySelector("#wos-quick-badge");
      const minBtn = widget.querySelector("#wos-btn-minimize");
      badgeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        prefs.exportMode = prefs.exportMode === "a4" ? "adaptive" : "a4";
        updateFloatingBadge();
        if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
          chrome.storage.local.set({ wos_export_mode: prefs.exportMode });
        }
        showToast(`已切换规格: ${prefs.exportMode === "a4" ? "A4 纸张 (标准分页)" : "自适应大小 (依图定幅)"}`, "info", 1500);
      });
      autoBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        launch("preview_smart");
      });
      pickBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        launch("start_picker");
      });
      minBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        widget.classList.add("minimized");
      });
      widget.addEventListener("click", () => {
        if (widget.classList.contains("minimized")) {
          widget.classList.remove("minimized");
        }
      });
    }
    return { init: initFloatingWidget, update: updateFloatingBadge };
  }

  // src/content.js
  function initialize() {
    const prefs = { exportMode: "a4", resolutionScale: 2, losslessPng: true, outputFormat: "pdf" };
    let phase = "idle";
    const widget = createWidget(prefs, launch, () => phase === "exporting");
    const isWos = location.hostname.includes("webofscience") || location.hostname.includes("clarivate");
    function updatePreferences(values) {
      if (["pdf", "png", "jpeg"].includes(values.wos_output_format)) prefs.outputFormat = values.wos_output_format;
      if (["a4", "adaptive", "continuous"].includes(values.wos_export_mode)) prefs.exportMode = values.wos_export_mode;
      const scale = Number(values.wos_resolution_scale);
      if ([1.5, 2, 3, 4].includes(scale)) prefs.resolutionScale = scale;
      if (typeof values.wos_lossless_png === "boolean") prefs.losslessPng = values.wos_lossless_png;
      widget.update();
    }
    chrome.storage?.local?.get(
      ["wos_output_format", "wos_export_mode", "wos_resolution_scale", "wos_lossless_png"],
      (values) => updatePreferences(values || {})
    );
    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area === "local") updatePreferences(Object.fromEntries(
        Object.entries(changes).map(([key, change]) => [key, change.newValue])
      ));
    });
    function launch(action, overrides) {
      if (phase === "exporting") {
        const message = "文件正在生成，请等待当前导出完成";
        showToast(message);
        return { success: false, message };
      }
      if (phase !== "idle") {
        showToast("已有截图选区，已为你保留当前窗口");
        return { success: true, reused: true };
      }
      const options = { ...prefs, ...overrides };
      const close = () => {
        phase = "idle";
      };
      function pick() {
        phase = "picking";
        startElementPicker((target) => adjust(target, "picker"), close);
      }
      function adjust(target, source) {
        phase = "adjusting";
        openRegionAdjuster(target, options, source, {
          onClose: close,
          onRepick: pick,
          async onExport(element, settings) {
            phase = "exporting";
            try {
              return await exportSelection(element, settings);
            } finally {
              phase = "adjusting";
              widget.update();
            }
          }
        });
      }
      if (action === "start_picker") {
        pick();
      } else {
        const target = findSmartContentContainer();
        if (!target) {
          showToast("未识别到主体阅读区，请在页面上手动选择");
          pick();
        } else {
          const rect = target.getBoundingClientRect();
          if (rect.top < 50 || rect.bottom > innerHeight - 50) {
            target.scrollIntoView({ behavior: "instant", block: "start" });
          }
          adjust(target, "smart");
        }
      }
      return { success: true };
    }
    chrome.runtime.onMessage.addListener((request, sender, reply) => {
      if (request.action === "check_status") {
        reply({
          isWos,
          currentMode: prefs.exportMode,
          currentScale: prefs.resolutionScale,
          losslessPng: prefs.losslessPng,
          outputFormat: prefs.outputFormat,
          version: "4.1.1"
        });
      } else if (["preview_smart", "export_smart", "export_middle", "start_picker"].includes(request.action)) {
        reply(launch(request.action, request.options));
      }
      return false;
    });
    if (isWos || location.href.includes("wos") || location.href.includes("alps")) {
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", widget.init, { once: true });
      else widget.init();
    }
  }
  if (!window.__WOS_PDF_EXPORTER_INITIALIZED__) {
    initialize();
    window.__WOS_PDF_EXPORTER_INITIALIZED__ = true;
    window.__WOS_PDF_EXPORTER_VERSION__ = "4.1.1";
  }
})();
