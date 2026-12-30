import { pageWidth, pageHeight, snapEdges } from './edges.js';

const MIN_SIZE = 1;

export function bindDrag({ state, handles, adjuster, render, pending, disabled }) {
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

    if (state.dragging === 'move') {
      const w = state.right - state.left;
      const h = state.bottom - state.top;
      state.left = Math.max(0, Math.min(Math.round(pointX), pWidth - w));
      state.right = state.left + w;
      state.top = Math.max(0, Math.min(Math.round(pointY), pHeight - h));
      state.bottom = state.top + h;
    } else {
      const snapped = [];
      const sides = state.dragging.split('-');
      const x = Math.round(pointX), y = Math.round(pointY);
      const raw = { left: x, right: x, top: y, bottom: y };
      const moved = sides.some(side => initialEdge[side] !== raw[side]);
      const edges = moved && !bypassSnap ? snapEdges(sides, x, y) : {};
      for (const side of sides) {
        const edge = initialEdge[side] === raw[side] ? null : edges[side];
        const value = edge ?? raw[side];
        if (side === 'top') state.top = Math.max(0, Math.min(value, state.bottom - MIN_SIZE));
        if (side === 'bottom') state.bottom = Math.min(pHeight, Math.max(value, state.top + MIN_SIZE));
        if (side === 'left') state.left = Math.max(0, Math.min(value, state.right - MIN_SIZE));
        if (side === 'right') state.right = Math.min(pWidth, Math.max(value, state.left + MIN_SIZE));
        if (state[side] === edge) snapped.push(side);
      }
      adjuster.dataset.snapped = snapped.join(' ');
    }
    render();
  };

  // Pointer, scroll and resize events share one frame. Only keep requesting
  // frames while dragging at an edge where the document can still scroll.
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
      const { scrollX, scrollY } = window;
      window.scrollBy({ left: deltaX, top: deltaY, behavior: 'instant' });
      if (scrollX !== window.scrollX || scrollY !== window.scrollY) scheduleRender();
    }
    moveEdge();
  };

  const finishDrag = (event) => {
    if (event?.pointerId != null && event.pointerId !== state.pointerId) return;
    cancelAnimationFrame(scrollFrame);
    scrollFrame = 0;
    if (!state.dragging) return;
    // A quick release may arrive before the scheduled pointermove frame.
    if (event?.type === 'pointerup') {
      pointerX = event.clientX;
      pointerY = event.clientY;
      bypassSnap = event.altKey;
    }
    moveEdge();
    state.dragging = null;
    initialEdge = null;
    delete adjuster.dataset.snapped;
    document.body.classList.remove(
      'wos-region-resizing',
      'wos-moving-region',
      'wos-resizing-top', 'wos-resizing-bottom', 'wos-resizing-left', 'wos-resizing-right',
      'wos-resizing-top-left', 'wos-resizing-top-right', 'wos-resizing-bottom-left', 'wos-resizing-bottom-right'
    );
    document.removeEventListener('pointermove', onPointerMove, true);
    document.removeEventListener('pointerup', finishDrag, true);
    document.removeEventListener('pointercancel', finishDrag, true);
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

    if (edge === 'move') {
      grabOffsetX = pointerX + window.scrollX - state.left;
      grabOffsetY = pointerY + window.scrollY - state.top;
    } else {
      if (edge.includes('top')) grabOffsetY = pointerY + window.scrollY - state.top;
      else if (edge.includes('bottom')) grabOffsetY = pointerY + window.scrollY - state.bottom;
      else grabOffsetY = 0;

      if (edge.includes('left')) grabOffsetX = pointerX + window.scrollX - state.left;
      else if (edge.includes('right')) grabOffsetX = pointerX + window.scrollX - state.right;
      else grabOffsetX = 0;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    scheduleRender();
    document.body.classList.add('wos-region-resizing');
    if (edge === 'move') document.body.classList.add('wos-moving-region');
    else document.body.classList.add(`wos-resizing-${edge}`);

    document.addEventListener('pointermove', onPointerMove, true);
    document.addEventListener('pointerup', finishDrag, true);
    document.addEventListener('pointercancel', finishDrag, true);
  };

  const events = new AbortController();
  const options = { capture: true, signal: events.signal };
  handles.forEach(el => el.addEventListener('pointerdown', startDrag, options));
  window.addEventListener('scroll', scheduleRender, options);
  window.addEventListener('resize', scheduleRender, options);
  window.addEventListener('blur', finishDrag, options);
  return {
    finish: finishDrag,
    dispose() {
      events.abort();
      finishDrag();
    }
  };
}
