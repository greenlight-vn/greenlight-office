// Giao diện định dạng đối tượng của Trình chiếu: bảng màu, độ mờ, viền, hiệu ứng, chỉnh ảnh, thanh nút nhanh cạnh đối tượng,
// thẻ Định dạng, menu chuột phải. Rê chuột lên một lựa chọn thì đối tượng trên trang đổi theo ngay (xem trước), rời chuột thì trả lại;
// kéo trong bảng màu hoặc thanh trượt thì đổi liên tục, mỗi lần kéo là một bước Hoàn tác.
import { SHAPES, SYMBOLS } from './extras.js';
import { SHADOWS, SEPIA, duoOf, makeGrad, parseGrad, mixHex, isHex, clamp, setGeom, setCrop, polygonOf, hasImageFx } from './style.js';
import { say } from './lang.js';

const STANDARD = [['#c00000', say('Đỏ đậm')], ['#ff0000', say('Đỏ')], ['#ffc000', say('Cam')], ['#ffff00', say('Vàng')], ['#92d050', say('Xanh lá nhạt')], ['#00b050', say('Xanh lá')], ['#00b0f0', say('Xanh da trời')], ['#0070c0', say('Xanh dương')], ['#002060', say('Xanh đậm')], ['#7030a0', say('Tím')]];
const RECENT = 'gl.slides.colors.v1', BAR = 'gl.slides.bar.v1';
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const lum = (c) => [1, 3, 5].reduce((s, k, i) => s + parseInt(c.slice(k, k + 2), 16) * [0.299, 0.587, 0.114][i], 0);

function toHsv(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), M = Math.max(r, g, b), d = M - Math.min(r, g, b);
  const h = !d ? 0 : M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, M ? d / M : 0, M];
}
function fromHsv(h, s, v) {
  const f = (n) => { const k = (n + h / 60) % 6; return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255).toString(16).padStart(2, '0'); };
  return '#' + f(5) + f(3) + f(1);
}

export function createFormatUi(ed) {
  const { el } = ed;
  let previewed = null, lastRect = null, barOn = store.get(BAR, true);

  // ───────── Xem trước và áp dụng ─────────
  /** fn nhận { o, box, txt }: đối tượng đang chọn, phần hình và phần chữ của nó */
  const parts = (o) => ({ o, box: ed.boxOf(o), txt: ed.textOf(o) });
  function preview(fn) {
    const o = ed.item();
    if (!o) return;
    const p = parts(o), copies = new Map();
    const copy = (x) => { if (x && !copies.has(x)) copies.set(x, ed.cloneItem(x)); return copies.get(x); };
    const c = { o: copy(p.o), box: copy(p.box), txt: copy(p.txt) };
    fn(c);
    for (const [x, as] of copies) ed.repaintItem(x, as);
    previewed = [...copies.keys()];
  }
  function clearPreview() {
    if (!previewed) return;
    const list = previewed;
    previewed = null;
    for (const x of list) ed.repaintItem(x);
  }
  function settle(list) {
    for (const x of list) ed.repaintItem(x);
    ed.save();
    ed.refreshThumb();
    ed.toolbar();
    placeBar();
  }
  const targets = () => { const p = parts(ed.item()); return [...new Set([p.o, p.box, p.txt].filter(Boolean))]; };
  /** Chọn xong một giá trị: một bước Hoàn tác */
  function pick(fn, keep) {
    if (!ed.item()) return;
    clearPreview();
    ed.checkpoint();
    fn(parts(ed.item()));
    if (!keep) ed.closePopovers();
    settle(targets());
  }
  /** Kéo liên tục: live(fn) nhiều lần rồi done() */
  function dragger() {
    let started = false;
    return {
      live(fn) {
        if (!ed.item()) return;
        clearPreview();
        if (!started) { ed.checkpoint(); started = true; }
        fn(parts(ed.item()));
        for (const x of targets()) ed.repaintItem(x);
      },
      done() {
        if (!started) return;
        started = false;
        settle(targets());
      },
    };
  }
  const hover = (b, fn) => {
    b.onpointerenter = (e) => { if (e.pointerType !== 'touch') preview(fn); };
    b.onpointerleave = clearPreview;
  };
  /** Nút trong bảng chọn: rê chuột để xem trước, bấm để áp dụng */
  function option(parent, label, on, fn, { keep = false, cls = 'sl-pop-btn', again } = {}) {
    const b = el('button', parent, cls + (on ? ' on' : ''));
    if (label) b.textContent = label;
    hover(b, fn);
    b.onclick = () => { pick(fn, keep); if (keep) again?.(); };
    return b;
  }

  // ───────── Khung bảng chọn ─────────
  const head = (pop, s) => { el('div', pop, 'sl-pop-h').textContent = s; };
  const row = (pop, cls = 'sl-pop-row') => el('div', pop, cls);
  /** Mở bảng chọn cạnh nút, tránh che đối tượng đang chọn để còn thấy nó đổi theo */
  function open(anchor, build) {
    ed.closePopovers();
    const pop = el('div', document.body, 'sl-pop sl-fmt');
    pop.onclick = (e) => e.stopPropagation();
    const draw = () => { const y = pop.scrollTop; pop.replaceChildren(); build(pop, draw); pop.scrollTop = y; };
    draw();
    // Nút vừa bấm có thể đã được vẽ lại sau khi áp dụng: dùng chỗ đứng gần nhất của nó
    if (!(anchor instanceof Element)) lastRect = anchor;
    else if (anchor.isConnected) lastRect = anchor.getBoundingClientRect();
    const a = lastRect;
    const r = pop.getBoundingClientRect(), node = ed.item() && ed.nodeOf(ed.item()), t = node?.getBoundingClientRect();
    const fitX = (x) => clamp(x, 8, Math.max(8, innerWidth - r.width - 8)), fitY = (y) => clamp(y, 8, Math.max(8, innerHeight - r.height - 8));
    const spots = [[a.left, a.bottom + 4]];
    if (t) spots.push([t.right + 14, Math.max(t.top, a.top)], [t.left - r.width - 14, Math.max(t.top, a.top)], [a.left, t.bottom + 14], [a.left, t.top - r.height - 14]);
    spots.push([innerWidth - r.width - 16, a.bottom + 4]);
    const cover = ([x, y]) => (t ? Math.max(0, Math.min(x + r.width, t.right) - Math.max(x, t.left)) * Math.max(0, Math.min(y + r.height, t.bottom) - Math.max(y, t.top)) : 0);
    const best = spots.map(([x, y]) => [fitX(x), Math.max(fitY(y), Math.min(a.bottom + 4, innerHeight - r.height - 8))]).reduce((m, s) => (cover(s) < cover(m) - 1 ? s : m));
    pop.style.left = best[0] + 'px';
    pop.style.top = Math.max(8, best[1]) + 'px';
    return pop;
  }

  function slider(pop, label, { value, min = 0, max = 100, unit = '%', set, marks }) {
    const r = row(pop, 'sl-slide'), d = dragger();
    if (label) el('span', r, 'sl-slide-l').textContent = label;
    const s = el('input', r), n = el('input', r);
    s.type = 'range'; n.type = 'number';
    for (const x of [s, n]) { x.min = String(min); x.max = String(max); x.step = '1'; x.value = String(value); x.setAttribute('aria-label', label || say('Giá trị')); }
    el('span', r).textContent = unit;
    // Nút mức có sẵn sáng theo giá trị đang chọn, kể cả khi đang kéo
    const levels = new Map(), mark = (k) => levels.forEach((b, v) => b.classList.toggle('on', v === k));
    const put = (v) => { const k = clamp(Math.round(Number(v) || 0), min, max); d.live((p) => set(p, k)); mark(k); return k; };
    s.oninput = () => { n.value = String(put(s.value)); };
    s.onchange = () => d.done();
    n.oninput = () => { if (n.value !== '' && n.value !== '-') s.value = String(put(n.value)); };
    n.onchange = () => { const k = put(n.value); n.value = s.value = String(k); d.done(); };
    n.onkeydown = (e) => { if (e.key === 'Enter') n.blur(); };
    if (marks) {
      const m = row(pop);
      for (const v of marks) {
        const b = option(m, v + unit, value === v, (p) => set(p, v), { keep: true });
        const go = b.onclick;
        b.onclick = () => { go(); s.value = n.value = String(v); mark(v); };
        levels.set(v, b);
      }
    }
    return r;
  }

  // ───────── Bảng màu ─────────
  function remember(c) {
    if (!isHex(c)) return;
    const list = store.get(RECENT, []).filter((x) => isHex(x) && x !== c);
    store.set(RECENT, [c, ...list].slice(0, 10));
  }
  /** Bảng màu dùng chung. hoverFn(màu) xem trước, leave() trả lại, pickFn(màu) áp dụng, live(màu) và done() khi kéo trong ô màu */
  function palette(pop, { value, none, noneLabel = say('Không tô màu'), hoverFn, leave, pickFn, live, done }) {
    const sw = (g, c, name) => {
      const b = el('button', g, 'sl-c' + (c === value?.toLowerCase() ? ' on' : ''));
      b.style.background = c;
      b.title = name ? `${name} (${c})` : c;
      b.setAttribute('aria-label', b.title);
      b.dataset.color = c;
      b.onpointerenter = (e) => { if (e.pointerType !== 'touch') hoverFn(c); };
      b.onpointerleave = leave;
      b.onclick = () => { remember(c); pickFn(c); };
    };
    head(pop, say('Màu chủ đề'));
    const th = ed.themeOf(), base = [th.bg === '#ffffff' ? '#ffffff' : th.bg, '#000000', th.text, th.dark, th.fill, th.fill2, th.brand, th.accent, th.a1, th.muted];
    const g = row(pop, 'sl-cgrid');
    for (const c of base) sw(g, c);
    for (const k of [0.8, 0.6, 0.35, -0.25, -0.5]) {
      for (const c of base) sw(g, lum(c) > 235 ? mixHex(c, '#000000', { 0.8: 0.05, 0.6: 0.15, 0.35: 0.25, '-0.25': 0.38, '-0.5': 0.5 }[k]) : lum(c) < 20 ? mixHex(c, '#ffffff', { 0.8: 0.5, 0.6: 0.38, 0.35: 0.26, '-0.25': 0.15, '-0.5': 0.06 }[k]) : k > 0 ? mixHex(c, '#ffffff', k) : mixHex(c, '#000000', -k));
    }
    head(pop, say('Màu chuẩn'));
    const g2 = row(pop, 'sl-cgrid');
    for (const [c, n] of STANDARD) sw(g2, c, n);
    const recent = store.get(RECENT, []).filter(isHex);
    if (recent.length) {
      head(pop, say('Đã dùng gần đây'));
      const g3 = row(pop, 'sl-cgrid');
      for (const c of recent) sw(g3, c);
    }
    if (none || window.EyeDropper) {
      const r = row(pop);
      if (none) {
        const b = el('button', r, 'sl-pop-btn' + (!value || value === 'transparent' ? ' on' : ''));
        b.textContent = noneLabel;
        b.onpointerenter = (e) => { if (e.pointerType !== 'touch') hoverFn(''); };
        b.onpointerleave = leave;
        b.onclick = () => pickFn('');
      }
      if (window.EyeDropper) {
        const b = el('button', r, 'sl-pop-btn');
        b.textContent = say('🖉 Hút màu');
        b.title = say('Lấy màu của một điểm bất kỳ trên màn hình');
        b.onclick = async () => {
          try {
            const c = (await new window.EyeDropper().open()).sRGBHex.toLowerCase();
            if (isHex(c)) { remember(c); pickFn(c); }
          } catch {}
        };
      }
    }
    head(pop, say('Màu khác: kéo trong ô để đổi ngay trên trang'));
    mixer(pop, isHex(value) ? value : '#1b8976', live, (c) => { remember(c); done(c); });
  }
  /** Ô pha màu: ô vuông đậm nhạt, thanh sắc độ, mã màu */
  function mixer(pop, start, live, done) {
    let [h, s, v] = toHsv(start);
    const box = el('div', pop, 'sl-mix'), sq = el('div', box, 'sl-mix-sv'), dot = el('i', sq), hue = el('div', box, 'sl-mix-h'), bar = el('i', hue);
    const r = el('div', box, 'sl-mix-row'), chip = el('span', r, 'sl-mix-chip'), code = el('input', r);
    code.maxLength = 7;
    code.spellcheck = false;
    code.setAttribute('aria-label', say('Mã màu'));
    const show = (typing) => {
      const c = fromHsv(h, s, v);
      sq.style.backgroundColor = `hsl(${h} 100% 50%)`;
      dot.style.left = s * 100 + '%';
      dot.style.top = (1 - v) * 100 + '%';
      bar.style.left = (h / 360) * 100 + '%';
      chip.style.background = c;
      if (!typing) code.value = c;
      return c;
    };
    const drag = (area, move) => {
      area.onpointerdown = (e) => {
        e.preventDefault();
        area.setPointerCapture(e.pointerId);
        const at = (m) => {
          const b = area.getBoundingClientRect();
          move(clamp((m.clientX - b.left) / b.width, 0, 1), clamp((m.clientY - b.top) / b.height, 0, 1));
          live(show());
        };
        at(e);
        area.onpointermove = at;
        area.onpointerup = area.onpointercancel = () => { area.onpointermove = area.onpointerup = area.onpointercancel = null; done(show()); };
      };
    };
    drag(sq, (x, y) => { s = x; v = 1 - y; });
    drag(hue, (x) => { h = Math.min(359.9, x * 360); if (s < 0.05) s = 1; if (v < 0.05) v = 1; });
    code.oninput = () => {
      const c = (code.value.startsWith('#') ? code.value : '#' + code.value).toLowerCase();
      if (!isHex(c)) return;
      [h, s, v] = toHsv(c);
      live(show(true));
    };
    code.onchange = () => done(show());
    code.onkeydown = (e) => { if (e.key === 'Enter') code.blur(); };
    show();
  }
  /** Bảng màu cho một thuộc tính của đối tượng đang chọn */
  function objectPalette(pop, { value, none, noneLabel, set }) {
    const d = dragger();
    palette(pop, {
      value, none, noneLabel,
      hoverFn: (c) => preview((p) => set(p, c)),
      leave: clearPreview,
      pickFn: (c) => pick((p) => set(p, c)),
      live: (c) => d.live((p) => set(p, c)),
      done: () => d.done(),
    });
  }
  /** Bảng màu cho thứ không phải đối tượng (nền trang): show(màu) vẽ tạm, null = trả lại; apply(màu) ghi một bước Hoàn tác */
  function pageColor(anchor, title, value, show, apply) {
    open(anchor, (pop) => {
      if (title) head(pop, title);
      let last = '';
      palette(pop, { value, hoverFn: show, leave: () => show(null), pickFn: apply, live: (c) => show((last = c)), done: (c) => apply(c || last, true) });
    });
  }

  // ───────── Đặt giá trị ─────────
  const setFillOf = (p, c) => {
    const b = p.box;
    if (b.type === 'text') { if (c) b.fillColor = c; else delete b.fillColor; return; }
    b.color = c || 'transparent';
    if (b.type !== 'table') delete b.grad;
  };
  const setTextColor = (p, c) => {
    const t = p.txt;
    if (!t || !c) return;
    t.color = c;
    for (const para of t.paragraphs || []) for (const r of para.runs) r.color = c;
  };
  const setStroke = (p, c) => {
    const b = p.box;
    if (!c) { for (const k of ['strokeColor', 'strokeWidth', 'strokeDash', 'strokeOpacity']) delete b[k]; return; }
    b.strokeColor = c;
    b.strokeWidth ||= b.type === 'line' ? 3 : 2;
  };
  const strokeOn = (b) => { if (!b.strokeColor) b.strokeColor = '#1e293b'; b.strokeWidth ||= 2; };
  const fades = (o) => o && !['chart', 'table'].includes(o.type);
  /** Độ trong suốt 0 (rõ) đến 100 (không còn thấy) */
  const setFade = (p, v) => {
    const b = p.box, keep = b.strokeOpacity != null && b.strokeOpacity > (b.opacity ?? 1);
    if (v) b.opacity = Math.round(100 - v) / 100; else delete b.opacity;
    if (!keep) delete b.strokeOpacity;
  };
  const put = (b, k, v) => { if (v) b[k] = v; else delete b[k]; };

  // ───────── Các bảng chọn ─────────
  const M = {
    fill: (a) => open(a, (pop, draw) => {
      const b = ed.boxOf(ed.item()), text = b.type === 'text', solid = text ? b.fillColor : b.grad ? '' : b.color;
      objectPalette(pop, { value: solid, none: b.type !== 'table', set: setFillOf });
      if (text || b.type === 'table') return;
      const g = parseGrad(b.grad), c1 = g?.stops[0].color.slice(0, 7) || (isHex(b.color) ? b.color : ed.themeOf().fill), c2 = g?.stops.at(-1).color.slice(0, 7) || mixHex(c1, '#ffffff', 0.65), ang = g?.angle ?? 135;
      const setG = (x, y, z) => (p) => { p.box.color = x; p.box.grad = makeGrad(x, y, z); };
      head(pop, say('Chuyển màu'));
      const gr = row(pop, 'sl-cgrid big');
      const th = ed.themeOf();
      for (const [x, y] of [[c1, mixHex(c1, '#ffffff', 0.65)], [c1, mixHex(c1, '#000000', 0.5)], [th.dark, th.a1], [th.fill, th.fill2], ['#1d4ed8', '#7dd3fc'], ['#6d28d9', '#f472b6'], ['#c2410c', '#fde68a'], ['#0f172a', '#64748b']]) {
        const s = option(gr, '', false, setG(x, y, ang), { cls: 'sl-c' });
        s.style.background = makeGrad(x, y, 135);
        s.title = say('Chuyển màu {x} → {y}', { x, y });
      }
      const dir = row(pop);
      for (const [lb, z] of [['→', 90], ['↓', 180], ['↘', 135], ['↗', 45]]) option(dir, lb, !!g && g.angle === z, setG(c1, c2, z), { keep: true, again: draw }).title = say('Hướng chuyển màu');
      if (g) {
        const ends = row(pop);
        for (const [lb, k] of [[say('Màu đầu…'), 0], [say('Màu cuối…'), 1]]) {
          const e = el('button', ends, 'sl-pop-btn');
          e.textContent = lb;
          e.style.borderBottom = '4px solid ' + (k ? c2 : c1);
          e.onclick = () => open(a, (q) => { head(q, k ? say('Màu cuối của chuyển màu') : say('Màu đầu của chuyển màu')); objectPalette(q, { value: k ? c2 : c1, set: (p, c) => { if (c) setG(k ? c1 : c, k ? c : c2, ang)(p); } }); });
        }
      }
    }),

    textColor: (a) => open(a, (pop) => objectPalette(pop, { value: ed.textOf(ed.item())?.color, set: setTextColor })),

    line: (a) => open(a, (pop, draw) => {
      const b = ed.boxOf(ed.item()), isLine = b.type === 'line', k = { keep: true, again: draw };
      head(pop, say('Độ dày'));
      const w = row(pop);
      for (const v of [1, 2, 3, 5, 8, 12]) option(w, v + 'px', Math.round(b.strokeWidth || 0) === v, (p) => { strokeOn(p.box); p.box.strokeWidth = v; }, k);
      head(pop, say('Kiểu nét'));
      const d = row(pop);
      for (const [v, lb] of [['solid', say('━ Liền')], ['dashed', say('╍ Đứt')], ['dotted', say('┅ Chấm')]]) option(d, lb, !!b.strokeColor && (b.strokeDash || 'solid') === v, (p) => { strokeOn(p.box); p.box.strokeDash = v; }, k);
      if (isLine) {
        head(pop, say('Đầu mũi tên'));
        const r = row(pop);
        for (const [lb, s, e] of [['━', '', ''], ['━▶', '', 'triangle'], ['◀━', 'triangle', ''], ['◀━▶', 'triangle', 'triangle'], ['━●', '', 'oval'], ['●━●', 'oval', 'oval']]) option(r, lb, (b.headEnd || '') === s && (b.tailEnd || '') === e, (p) => { put(p.box, 'headEnd', s); put(p.box, 'tailEnd', e); }, k);
      }
      objectPalette(pop, { value: b.strokeColor, none: !isLine, noneLabel: say('Không viền'), set: setStroke });
    }),

    fade: (a) => open(a, (pop) => {
      const b = ed.boxOf(ed.item()), v = Math.round((1 - (b.opacity ?? 1)) * 100);
      head(pop, say('Độ trong suốt (0% là rõ hoàn toàn)'));
      slider(pop, '', { value: v, set: setFade, marks: [0, 25, 50, 75, 90] });
      if (b.strokeColor && b.type !== 'line') {
        const l = el('label', pop, 'sl-check'), c = el('input', l);
        c.type = 'checkbox';
        c.checked = b.strokeOpacity != null && b.strokeOpacity > (b.opacity ?? 1);
        el('span', l).textContent = say('Giữ viền rõ, chỉ làm mờ phần bên trong');
        c.onchange = () => pick((p) => { if (c.checked) p.box.strokeOpacity = 1; else delete p.box.strokeOpacity; }, true);
      }
    }),

    effects: (a) => open(a, (pop, draw) => {
      const b = ed.boxOf(ed.item()), k = { keep: true, again: draw };
      head(pop, say('Đổ bóng'));
      const s = row(pop);
      option(s, say('Không'), !b.shadow, (p) => { delete p.box.shadow; }, k);
      for (const [id, sh] of Object.entries(SHADOWS)) option(s, sh.label, b.shadow === id, (p) => { p.box.shadow = id; }, k);
      head(pop, say('Phát sáng'));
      const g = row(pop, 'sl-cgrid big'), th = ed.themeOf();
      const off = option(g, '✕', !b.glow, (p) => { delete p.box.glow; delete p.box.glowSize; }, { ...k, cls: 'sl-c' });
      off.title = say('Tắt phát sáng');
      for (const c of ['#38bdf8', '#f59e0b', '#22c55e', '#ef4444', '#a855f7', '#ec4899', th.fill]) {
        const x = option(g, '', b.glow === c, (p) => { p.box.glow = c; }, { ...k, cls: 'sl-c' });
        x.style.background = c;
        x.title = say('Phát sáng {c}', { c });
      }
      if (b.glow) slider(pop, say('Cỡ sáng'), { value: b.glowSize || 10, min: 4, max: 40, unit: 'px', set: (p, v) => { p.box.glowSize = v; } });
      if (b.type !== 'text') {
        head(pop, say('Viền mềm (nhòe mép)'));
        const r = row(pop);
        for (const v of [0, 8, 16, 30, 50]) option(r, v ? v + 'px' : say('Không'), (b.soft || 0) === v, (p) => put(p.box, 'soft', v), k);
      }
      head(pop, say('Phản chiếu'));
      const f = row(pop);
      option(f, say('Không'), !b.reflect, (p) => { delete p.box.reflect; }, k);
      option(f, say('Bóng gương bên dưới'), !!b.reflect, (p) => { p.box.reflect = true; }, k);
      if ((b.type === 'rect' && !b.geom && !b.svgPath) || b.type === 'image' || b.type === 'text') {
        head(pop, say('Bo góc'));
        const r = row(pop);
        for (const [v, lb] of [[0, say('Vuông')], [14, say('Nhẹ')], [28, say('Lớn')], [60, say('Rất lớn')]]) option(r, lb, (b.radius || 0) === v && !b.geom, (p) => { delete p.box.radiusCss; if (p.box.geom) { delete p.box.geom; delete p.box.clip; } put(p.box, 'radius', v); }, k);
      }
    }),

    shape: (a) => open(a, (pop) => {
      const b = ed.boxOf(ed.item()), image = b.type === 'image', now = b.geom || (b.radius === 9999 || b.type === 'ellipse' ? 'ellipse' : b.radius ? 'roundRect' : 'rect');
      head(pop, image ? say('Cắt ảnh theo hình') : say('Đổi sang hình khác (giữ màu, viền và chữ)'));
      const g = row(pop, 'sl-shape-grid');
      for (const def of SHAPES) {
        if (def.open || (image && !['rect', 'roundRect', 'ellipse'].includes(def.id) && !polygonOf(def.id))) continue;
        const x = option(g, '', def.id === now, (p) => setGeom(p.box, def.id), { cls: '' });
        x.title = def.label;
        x.setAttribute('aria-label', def.label);
        x.append(ed.shapeIcon(def));
      }
    }),

    style: (a) => open(a, (pop) => {
      head(pop, say('Kiểu dựng sẵn: rê chuột để xem trước'));
      const image = ed.boxOf(ed.item()).type === 'image', g = row(pop, image ? 'sl-styles pic' : 'sl-styles');
      for (const st of image ? pictureStyles() : shapeStyles()) styleButton(g, st);
    }),

    adjust: (a) => open(a, (pop, draw) => {
      const b = ed.boxOf(ed.item());
      head(pop, say('Độ sáng và tương phản'));
      slider(pop, say('Độ sáng'), { value: b.bright || 0, min: -100, set: (p, v) => put(p.box, 'bright', v) });
      slider(pop, say('Tương phản'), { value: b.contrast || 0, min: -100, set: (p, v) => put(p.box, 'contrast', v) });
      head(pop, say('Mẫu có sẵn'));
      const g = row(pop, 'sl-styles pic');
      for (const br of [20, 0, -20]) for (const ct of [-20, 0, 20, 40]) {
        if (br === 0 && ct === 40) continue;
        picOption(g, b, say('Sáng {a}%, tương phản {b}%', { a: br, b: ct }), (o) => { put(o, 'bright', br); put(o, 'contrast', ct); }, (b.bright || 0) === br && (b.contrast || 0) === ct, draw);
      }
    }),

    recolor: (a) => open(a, (pop, draw) => {
      const b = ed.boxOf(ed.item()), th = ed.themeOf();
      head(pop, say('Đổi màu ảnh: rê chuột để xem trước'));
      const g = row(pop, 'sl-styles pic');
      const set = (r) => (o) => put(o, 'recolor', r);
      for (const [lb, r] of [[say('Màu gốc'), ''], [say('Thang xám'), 'gray'], [say('Nâu cổ điển'), SEPIA], [say('Đen trắng'), 'bw']]) picOption(g, b, lb, set(r), (b.recolor || '') === r, draw);
      picOption(g, b, say('Bạc màu (làm nền chữ)'), (o) => { o.bright = 45; o.contrast = -50; }, false, draw);
      for (const c of [th.fill, th.fill2, th.brand, '#2563eb', '#dc2626', '#7c3aed', '#ca8a04']) picOption(g, b, say('Ánh màu {c}', { c }), set(duoOf(c)), b.recolor === duoOf(c), draw);
      head(pop, say('Ánh màu khác'));
      const d = dragger(), m = /^duo:/.test(b.recolor || '') ? mixHex(b.recolor.slice(4, 11), '#ffffff', 0.3) : th.fill;
      mixer(pop, m, (c) => d.live((p) => { p.box.recolor = duoOf(c); }), () => d.done());
    }),

    crop: (a) => open(a, (pop, draw) => {
      const b = ed.boxOf(ed.item()), c = b.crop || { l: 0, t: 0, r: 0, b: 0 };
      head(pop, say('Cắt ảnh'));
      for (const [k, lb] of [['l', say('Bên trái')], ['r', say('Bên phải')], ['t', say('Phía trên')], ['b', say('Phía dưới')]]) {
        slider(pop, lb, { value: Math.round(c[k] * 100), max: 90, set: (p, v) => setCrop(p.box, { l: 0, t: 0, r: 0, b: 0, ...p.box.crop, [k]: v / 100 }) });
      }
      head(pop, say('Cắt theo tỉ lệ'));
      const r = row(pop);
      const ratio = (k) => (p) => {
        const x = p.box, now = { l: 0, t: 0, r: 0, b: 0, ...x.crop }, W = x.w / (1 - now.l - now.r), H = x.h / (1 - now.t - now.b);
        const w = Math.min(W, H * k) / W, h = Math.min(H, W / k) / H;
        setCrop(x, { l: (1 - w) / 2, r: (1 - w) / 2, t: (1 - h) / 2, b: (1 - h) / 2 });
      };
      for (const [lb, k] of [['1:1', 1], ['4:3', 4 / 3], ['16:9', 16 / 9], ['3:4', 3 / 4], ['9:16', 9 / 16]]) option(r, lb, false, ratio(k), { keep: true, again: draw });
      const q = row(pop);
      const shape = el('button', q, 'sl-pop-btn');
      shape.textContent = say('Cắt theo hình…');
      shape.onclick = () => M.shape(a);
      const un = option(q, say('Bỏ cắt'), false, (p) => setCrop(p.box, {}), { keep: true, again: draw });
      un.disabled = !b.crop;
    }),
  };

  function styleButton(g, st) {
    const b = option(g, '', false, (p) => st.set(p), { cls: 'sl-style' });
    b.title = st.label;
    b.setAttribute('aria-label', st.label);
    st.show(el('span', b));
    return b;
  }
  const wipe = (b) => { for (const k of ['grad', 'opacity', 'strokeOpacity', 'strokeColor', 'strokeWidth', 'strokeDash', 'shadow', 'glow', 'glowSize', 'soft', 'reflect']) delete b[k]; };
  function shapeStyles() {
    const th = ed.themeOf(), set = (fill, line, extra = {}, ink) => (p) => {
      wipe(p.box);
      if (p.box.type === 'text') p.box.fillColor = fill; else p.box.color = fill;
      Object.assign(p.box, line ? { strokeColor: line, strokeWidth: 3 } : {}, extra);
      setTextColor(p, ink);
    };
    const cols = [th.fill, th.fill2, th.brand, th.accent, '#2563eb', '#475569'];
    return [
      ...cols.map((c) => ({ label: say('Nền trắng, viền màu'), set: set('#ffffff', c, {}, c), show: (s) => { s.style.cssText = `background:#fff;border:2px solid ${c};color:${c}`; } })),
      ...cols.map((c) => ({ label: say('Nền nhạt'), set: set(mixHex(c, '#ffffff', 0.82), c, {}, mixHex(c, '#000000', 0.45)), show: (s) => { s.style.cssText = `background:${mixHex(c, '#ffffff', 0.82)};border:2px solid ${c};color:${mixHex(c, '#000000', 0.45)}`; } })),
      ...cols.map((c) => ({ label: say('Tô đặc'), set: set(c, '', {}, '#ffffff'), show: (s) => { s.style.cssText = `background:${c};color:#fff`; } })),
      ...cols.map((c) => ({ label: say('Chuyển màu, đổ bóng'), set: (p) => set(c, '', p.box.type === 'text' ? { shadow: 'soft' } : { shadow: 'soft', grad: makeGrad(mixHex(c, '#ffffff', 0.25), mixHex(c, '#000000', 0.25), 180) }, '#ffffff')(p), show: (s) => { s.style.cssText = `background:${makeGrad(mixHex(c, '#ffffff', 0.25), mixHex(c, '#000000', 0.25), 180)};color:#fff;box-shadow:0 2px 4px #0005`; } })),
      ...cols.map((c) => ({ label: say('Trong suốt nhẹ'), set: set(c, c, { opacity: 0.3, strokeOpacity: 1 }, mixHex(c, '#000000', 0.45)), show: (s) => { s.style.cssText = `background:${c}4d;border:2px solid ${c};color:${mixHex(c, '#000000', 0.45)}`; } })),
    ].map((x) => ({ ...x, show: (s) => { s.textContent = 'Abc'; x.show(s); } }));
  }
  function pictureStyles() {
    const src = ed.boxOf(ed.item()).data, set = (props) => (p) => {
      const b = p.box;
      wipe(b);
      if (b.geom) { delete b.geom; delete b.clip; }
      delete b.radius; delete b.radiusCss;
      Object.assign(b, props);
    };
    const show = (css) => (s) => { s.style.cssText = `background:url("${src}") center/cover;${css}`; };
    return [
      { label: say('Bỏ kiểu'), set: set({}), show: show('') },
      { label: say('Khung trắng, đổ bóng'), set: set({ strokeColor: '#ffffff', strokeWidth: 10, shadow: 'soft' }), show: show('border:3px solid #fff;box-shadow:0 1px 4px #0008') },
      { label: say('Khung đen'), set: set({ strokeColor: '#111827', strokeWidth: 10 }), show: show('border:3px solid #111827') },
      { label: say('Bo góc, đổ bóng'), set: set({ radius: 28, shadow: 'strong' }), show: show('border-radius:9px;box-shadow:0 2px 5px #0008') },
      { label: say('Bo góc, phản chiếu'), set: set({ radius: 28, reflect: true }), show: show('border-radius:9px;border-bottom:3px solid #0002') },
      { label: say('Hình elip'), set: set({ radius: 9999 }), show: show('border-radius:50%') },
      { label: say('Elip mép mềm'), set: set({ radius: 9999, soft: 30 }), show: show('border-radius:50%;filter:blur(1px)') },
      { label: say('Mép mềm'), set: set({ soft: 30 }), show: show('filter:blur(1.2px)') },
      { label: say('Bóng xiên'), set: set({ shadow: 'hard' }), show: show('box-shadow:3px 3px 0 #0007') },
      { label: say('Viền màu chủ đề'), set: set({ strokeColor: ed.themeOf().fill, strokeWidth: 8, radius: 14 }), show: show(`border:3px solid ${ed.themeOf().fill};border-radius:5px`) },
      { label: say('Phát sáng'), set: set({ glow: '#38bdf8', glowSize: 18, radius: 14 }), show: show('border-radius:5px;box-shadow:0 0 6px 2px #38bdf8') },
      { label: say('Khung kép cổ điển'), set: set({ strokeColor: '#f8fafc', strokeWidth: 16, shadow: 'right' }), show: show('border:4px solid #f8fafc;box-shadow:2px 2px 4px #0009') },
    ];
  }
  /** Ô ảnh thu nhỏ có áp thử một cách chỉnh màu */
  function picOption(g, b, label, fn, on, draw) {
    const x = option(g, '', on, (p) => fn(p.box), { cls: 'sl-style', keep: true, again: draw });
    x.title = label;
    x.setAttribute('aria-label', label);
    const o = { type: 'image', data: b.data, w: 60, h: 44, ...(b.recolor ? { recolor: b.recolor } : {}), ...(b.bright ? { bright: b.bright } : {}), ...(b.contrast ? { contrast: b.contrast } : {}) };
    fn(o);
    ed.thumbImage(el('span', x), o);
  }

  // ───────── Danh sách nút theo loại đối tượng ─────────
  const TITLES = {
    fill: ['Tô màu', say('Tô màu hình: rê chuột trên bảng màu, hình đổi theo ngay')], textColor: ['Màu chữ', say('Đổi màu chữ')], line: ['Viền', say('Màu, độ dày và kiểu nét của viền')],
    fade: ['Làm mờ', say('Làm mờ (độ trong suốt) của hình hoặc ảnh')], effects: ['Hiệu ứng', say('Đổ bóng, phát sáng, viền mềm, phản chiếu, bo góc')], shape: ['Đổi hình', say('Đổi sang hình khác, giữ màu và chữ')],
    style: ['Kiểu mẫu', say('Các kiểu dựng sẵn')], adjust: ['Chỉnh sáng', say('Độ sáng và tương phản của ảnh')], recolor: ['Màu ảnh', say('Thang xám, nâu cổ điển, đen trắng, ánh màu')], crop: ['Cắt ảnh', say('Cắt bớt mép ảnh, cắt theo tỉ lệ hoặc theo hình')],
  };
  function menusFor(o, short) {
    const b = ed.boxOf(o), t = ed.textOf(o);
    if (b.type === 'image') return short ? ['fade', 'recolor', 'adjust', 'crop', 'line', 'effects'] : ['style', 'fade', 'adjust', 'recolor', 'crop', 'line', 'effects'];
    if (b.type === 'line') return ['line', 'fade', 'effects'];
    if (b.type === 'table') return ['fill'];
    if (b.type === 'chart') return [];
    return [...(short ? [] : ['style']), 'fill', ...(t ? ['textColor'] : []), 'line', 'fade', 'effects', ...(short || b.type === 'text' ? [] : ['shape'])];
  }
  const labelOf = (id, o) => (id === 'fill' && ed.boxOf(o).type === 'text' ? say('Màu nền') : id === 'line' && ed.boxOf(o).type === 'line' ? say('Màu và nét') : say(TITLES[id][0]));
  /** Vạch màu đang dùng, vẽ dưới nút */
  const colorOf = (id, o) => { const b = ed.boxOf(o); return id === 'fill' ? (b.type === 'text' ? b.fillColor : b.grad || b.color) : id === 'line' ? b.strokeColor : id === 'textColor' ? ed.textOf(o)?.color : ''; };
  function menuButton(parent, id, o, large) {
    const b = ed.button(TITLES[id][0], () => {}, parent, large);
    const span = [...b.childNodes].find((n) => n.nodeType === 3);
    if (span) span.textContent = labelOf(id, o) + ' ▾';
    b.title = TITLES[id][1];
    b.dataset.menu = id;
    const c = colorOf(id, o);
    if (['fill', 'line', 'textColor'].includes(id)) { b.classList.add('has-color'); b.style.setProperty('--now', c && c !== 'transparent' ? c : 'transparent'); }
    b.onclick = (e) => { e.stopPropagation(); M[id](b); };
    return b;
  }

  // ───────── Thanh nút nhanh cạnh đối tượng ─────────
  let bar = null;
  function hideBar() { bar?.remove(); bar = null; }
  function placeBar() {
    hideBar();
    const o = ed.item(), n = o && ed.nodeOf(o);
    if (!barOn || !n || !ed.editing()) return;
    bar = el('div', document.body, 'sl-mini');
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', say('Định dạng nhanh'));
    for (const id of menusFor(o, true)) menuButton(bar, id, o, false);
    if (o.type === 'chart') { const b = ed.button('Sửa số liệu', () => ed.chartDialog(o), bar, false); b.title = say('Sửa số liệu biểu đồ'); }
    const more = el('button', bar);
    more.textContent = '⋯';
    more.title = say('Thêm lệnh khác');
    more.onclick = (e) => { e.stopPropagation(); const r = more.getBoundingClientRect(); objectMenu(r.left, r.bottom + 4); };
    const desk = ed.desk().getBoundingClientRect(), r = bar.getBoundingClientRect();
    const rects = [n, ...n.querySelectorAll('.turn,.handle')].map((x) => x.getBoundingClientRect());
    const top = Math.min(...rects.map((x) => x.top)), bottom = Math.max(...rects.map((x) => x.bottom)), mid = (Math.min(...rects.map((x) => x.left)) + Math.max(...rects.map((x) => x.right))) / 2;
    let y = top - r.height - 8;
    if (y < desk.top + 4) y = bottom + 8;
    if (y + r.height > desk.bottom - 4) y = clamp(top + 34, desk.top + 4, desk.bottom - r.height - 4);
    if (bottom < desk.top || top > desk.bottom) { hideBar(); return; }
    bar.style.left = clamp(mid - r.width / 2, desk.left + 4, Math.max(desk.left + 4, Math.min(desk.right, innerWidth) - r.width - 4)) + 'px';
    bar.style.top = y + 'px';
  }
  function setBar(on) { barOn = on; store.set(BAR, on); placeBar(); }

  // ───────── Thẻ Định dạng ─────────
  function tab(t, o) {
    const b = ed.boxOf(o), image = b.type === 'image';
    const menus = menusFor(o, false);
    // Vài kiểu mẫu bấm ngay trên thanh công cụ
    if (menus.includes('style')) {
      const g = el('div', t, 'sl-styles strip');
      const list = image ? pictureStyles() : shapeStyles();
      for (const st of image ? list.slice(0, 8) : [6, 0, 12, 13, 18, 19, 24, 25].map((i) => list[i])) styleButton(g, st);
    }
    for (const id of menus) menuButton(t, id, o, true);
    if (fades(b)) {
      const col = el('div', t, 'sl-col sl-fade-col');
      el('span', col).textContent = say('Độ trong suốt');
      slider(col, '', { value: Math.round((1 - (b.opacity ?? 1)) * 100), set: setFade });
    }
    if (image) {
      ed.button('Đổi ảnh', () => ed.replacePicture(b), t, true).title = say('Thay bằng ảnh khác, giữ vị trí và kiểu');
      const r = ed.button('Đặt lại ảnh', () => ed.change(() => resetPicture(b)), t, true);
      r.title = say('Bỏ mọi chỉnh sửa màu, độ mờ, viền, hiệu ứng và phần đã cắt');
      r.disabled = !(hasImageFx(b) || b.opacity != null || b.crop || b.strokeColor || b.shadow || b.glow || b.soft || b.reflect || b.radius || b.geom);
    }
    el('div', t, 'divider');
    ed.addArrange(t, o);
    const size = el('div', t, 'sl-col sl-size');
    for (const [lb, k, min] of [[say('Rộng'), 'w', 15], [say('Cao'), 'h', 8]]) {
      const l = el('label', size), CM = 33.867 / 1280;
      el('span', l).textContent = lb;
      const n = el('input', l);
      n.type = 'number'; n.step = '0.1'; n.min = '0.2';
      n.value = (o[k] * CM).toFixed(2);
      el('span', l).textContent = 'cm';
      n.onchange = () => {
        const v = clamp(Number(n.value) / CM || o[k], min, 2600), f = v / o[k];
        ed.change(() => { if (image) { o.w *= f; o.h *= f; } else o[k] = v; });
      };
    }
  }
  function resetPicture(b) {
    setCrop(b, {});
    wipe(b);
    for (const k of ['bright', 'contrast', 'recolor', 'radius', 'radiusCss', 'geom', 'clip']) delete b[k];
  }

  // ───────── Menu chuột phải ─────────
  function menu(x, y, build) {
    ed.closePopovers();
    const m = el('div', document.body, 'sl-ctx');
    m.oncontextmenu = (e) => e.preventDefault();
    build({
      item(ico, label, key, fn, off = false) {
        const b = el('button', m, 'sl-ctx-item');
        el('span', b, 'sl-ctx-ico').textContent = ico;
        el('span', b).textContent = label;
        if (key) el('span', b, 'sl-ctx-key').textContent = key;
        b.disabled = off;
        b.onclick = (e) => { e.stopPropagation(); ed.closePopovers(); fn(); };
      },
      sep: () => el('div', m, 'sl-ctx-sep'),
    });
    const r = m.getBoundingClientRect();
    m.style.left = clamp(x, 8, Math.max(8, innerWidth - r.width - 8)) + 'px';
    m.style.top = clamp(y, 8, Math.max(8, innerHeight - r.height - 8)) + 'px';
  }
  function objectMenu(x, y) {
    const o = ed.item();
    if (!o) return;
    const b = ed.boxOf(o), at = { left: x, right: x, top: y, bottom: y, width: 0, height: 0 };
    menu(x, y, ({ item, sep }) => {
      item('✂', say('Cắt'), 'Ctrl+X', ed.cut);
      item('⧉', say('Sao chép'), 'Ctrl+C', ed.copy);
      item('📋', say('Dán'), 'Ctrl+V', ed.paste);
      item('❐', say('Nhân bản'), 'Ctrl+D', ed.duplicate);
      sep();
      if (b.type === 'chart') item('📊', say('Sửa số liệu…'), '', () => ed.chartDialog(o));
      else if (!['image', 'line', 'table'].includes(b.type) || o.type === 'text') item('✎', ed.textOf(o)?.value ? say('Sửa chữ') : say('Thêm chữ'), say('Nhấp đúp'), ed.typeText);
      const icons = { fill: '🎨', textColor: 'A', line: '▢', fade: '◐', effects: '✦', shape: '⬠', adjust: '☀', recolor: '🎞', crop: '⌗' };
      for (const id of menusFor(o, false)) if (id !== 'style') item(icons[id], labelOf(id, o) + '…', '', () => M[id](at));
      if (b.type === 'image') {
        item('🖼', say('Đổi ảnh…'), '', () => ed.replacePicture(b));
        item('💾', say('Lưu thành tệp ảnh…'), '', () => ed.savePicture(b));
      }
      sep();
      item('⤒', say('Đưa lên trên cùng'), '', () => ed.reorder('front'));
      item('↑', say('Lên một lớp'), '', () => ed.reorder('forward'));
      item('↓', say('Xuống một lớp'), '', () => ed.reorder('backward'));
      item('⤓', say('Đưa ra sau cùng'), '', () => ed.reorder('back'));
      sep();
      item('🔗', o.link ? say('Sửa liên kết…') : say('Liên kết…'), '', () => ed.editLink(o));
      item('🗑', say('Xóa'), 'Del', ed.remove);
    });
  }
  function pageMenu(x, y) {
    menu(x, y, ({ item, sep }) => {
      item('📋', say('Dán'), 'Ctrl+V', ed.paste);
      sep();
      item('T', say('Thêm hộp chữ'), '', ed.addText);
      item('🖼', say('Thêm ảnh từ máy…'), '', ed.addPicture);
      sep();
      item('🎨', say('Màu nền trang…'), '', () => ed.backgroundMenu({ left: x, right: x, top: y, bottom: y, width: 0, height: 0 }));
      item('▦', ed.gridOn() ? say('Ẩn đường lưới') : say('Hiện đường lưới'), '', ed.toggleGrid);
      item('▭', barOn ? say('Ẩn thanh nút nhanh') : say('Hiện thanh nút nhanh'), '', () => setBar(!barOn));
    });
  }

  return { open, menus: M, menusFor, menuButton, objectPalette, pageColor, clearPreview, placeBar, hideBar, setBar, barOn: () => barOn, tab, objectMenu, pageMenu, preview, pick, fades, setFade };
}
