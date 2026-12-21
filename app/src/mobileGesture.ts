// The browser scrolls ordinary one-finger drags. After a pinch the browser
// cannot resume that same touch stream, so pan the remaining finger ourselves.
type Target = { scroller: HTMLElement; content: HTMLElement; zoom: number; min: number };
export function bindDocumentTouch(root: HTMLElement, resolve: () => Target | null, commit: (zoom: number) => void) {
  let pinch: (Target & {
    ids: number[]; distance: number; x: number; y: number; left: number; top: number; sx: number; sy: number;
    transform: string; origin: string; willChange: string; scale: number; dx: number; dy: number;
  }) | null = null;
  let pan: { id: number; x: number; y: number; scroller: HTMLElement } | null = null;
  // PDF.js can replace its text/canvas nodes before the last finger lifts.
  // Touch events keep going to the original target even when it is detached.
  let stopTracking = () => {};
  let blocked = false;
  let restore = 0;
  let pending: (() => void) | null = null;
  const flush = () => {
    cancelAnimationFrame(restore);
    const run = pending;
    pending = null;
    run?.();
  };
  const clear = () => {
    if (!pinch) return;
    const { content, origin, transform, willChange } = pinch;
    Object.assign(content.style, { transform, transformOrigin: origin, willChange });
    pinch = null;
  };
  const start = (e: TouchEvent) => {
    flush();
    stopTracking();
    pan = null;
    if (e.touches.length === 1) { clear(); blocked = false; return; }
    if (blocked || e.touches.length !== 2) { clear(); blocked = true; return; }
    const target = resolve();
    if (!target || !target.scroller.clientWidth) return;
    const [a, b] = [e.touches[0], e.touches[1]];
    const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    if (distance < 16) return;
    if (e.cancelable) e.preventDefault();
    const rect = target.content.getBoundingClientRect();
    const { transform, transformOrigin: origin, willChange } = target.content.style;
    pinch = { ...target, transform, origin, willChange, ids: [a.identifier, b.identifier], distance,
      x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2,
      left: rect.left, top: rect.top, sx: target.scroller.scrollLeft, sy: target.scroller.scrollTop, scale: 1, dx: 0, dy: 0 };
  };
  const move = (e: TouchEvent) => {
    if (pan && e.touches.length === 1 && e.touches[0].identifier === pan.id) {
      if (e.cancelable) e.preventDefault();
      const finger = e.touches[0];
      flush();
      pan.scroller.scrollBy(pan.x - finger.clientX, pan.y - finger.clientY);
      pan.x = finger.clientX; pan.y = finger.clientY;
      return;
    }
    const p = pinch;
    if (!p || e.touches.length !== 2 || blocked) return;
    const a = e.touches[0], b = e.touches[1];
    if (!p.ids.includes(a.identifier) || !p.ids.includes(b.identifier)) { clear(); return; }
    if (e.cancelable) e.preventDefault();
    const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    // Ignore jitter and parallel drags, and never round below fit width.
    const ratio = Math.abs(d - p.distance) < 6 ? 1 : d / p.distance;
    p.scale = Math.max(p.min, Math.min(Math.max(4, p.min * 2), p.zoom * ratio)) / p.zoom;
    p.dx = (a.clientX + b.clientX) / 2 - p.x;
    p.dy = (a.clientY + b.clientY) / 2 - p.y;
    const x = p.zoom <= p.min + 1e-6 && p.scale === 1 ? 0 : p.dx + (p.x - p.left) * (1 - p.scale);
    const y = p.dy + (p.y - p.top) * (1 - p.scale);
    // CSS zoom changes the coordinate space of translations.
    const z = parseFloat(getComputedStyle(p.content).zoom) || 1;
    Object.assign(p.content.style, { transformOrigin: '0 0', willChange: 'transform',
      transform: 'translate3d(' + x / z + 'px,' + y / z + 'px,0) scale(' + p.scale + ') ' + p.transform });
  };
  const end = (e: TouchEvent) => {
    const p = pinch;
    stopTracking();
    clear();
    pan = null;
    if (!p || blocked || e.touches.length > 1) return;
    const sc = p.scroller;
    const next = Math.max(p.min, p.zoom * p.scale);
    const left = p.sx + (p.x - p.left) * (p.scale - 1) - p.dx;
    const top = p.sy + (p.y - p.top) * (p.scale - 1) - p.dy;
    if (Math.abs(next - p.zoom) > 0.000001) commit(next);
    pending = () => sc.scrollTo(next <= p.min + 0.000001 ? 0 : left, top);
    restore = requestAnimationFrame(flush);
    if (e.touches.length === 1) {
      const finger = e.touches[0];
      pan = { id: finger.identifier, x: finger.clientX, y: finger.clientY, scroller: sc };
      const target = finger.target;
      if (target instanceof HTMLElement && target !== root) {
        const forward = (event: TouchEvent) => {
          if (root.contains(target)) return;
          if (event.type === 'touchmove') move(event);
          else cancel();
        };
        target.addEventListener('touchmove', forward, { passive: false });
        target.addEventListener('touchend', forward);
        target.addEventListener('touchcancel', forward);
        stopTracking = () => {
          target.removeEventListener('touchmove', forward);
          target.removeEventListener('touchend', forward);
          target.removeEventListener('touchcancel', forward);
          stopTracking = () => {};
        };
      }
    }
  };
  const cancel = () => { stopTracking(); clear(); pan = null; blocked = false; pending = null; cancelAnimationFrame(restore); };
  root.addEventListener('touchstart', start, { passive: false });
  root.addEventListener('touchmove', move, { passive: false });
  root.addEventListener('touchend', end);
  root.addEventListener('touchcancel', cancel);
  window.addEventListener('blur', cancel);
  window.addEventListener('resize', cancel);
  return () => {
    cancel();
    root.removeEventListener('touchstart', start);
    root.removeEventListener('touchmove', move);
    root.removeEventListener('touchend', end);
    root.removeEventListener('touchcancel', cancel);
    window.removeEventListener('blur', cancel);
    window.removeEventListener('resize', cancel);
  };
}

export function fitWidth(viewport: number, page: number, margin = 24) {
  return Math.max(1, viewport - margin) / Math.max(1, page);
}
