// Ghi kiểu dáng (màu, độ mờ, chuyển màu, viền, hiệu ứng, chỉnh ảnh, vị trí) thẳng vào XML của trang chiếu PPTX. Dùng cho:
// 1. bản xuất mới: PptxGenJS không ghi được chuyển màu, độ mờ của viền, viền mềm, phản chiếu, cắt ảnh, đổi màu ảnh…
// 2. tệp gốc: chỉ sửa đúng thuộc tính người dùng vừa đổi, phần còn lại của tệp (hiệu ứng, bố cục, đối tượng khác) giữ nguyên.
import { SHADOWS, REFLECT, parseGrad, parseDuo, isHex, clamp, matchText, spliceRuns } from './style.js';

const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const P = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const EMU = 9525; // 1 px của trang 1280×720 khi trang rộng 33,87 cm

export const all = (n, k) => (n ? Array.from(n.getElementsByTagNameNS('*', k)) : []);
export const kid = (n, k) => (n ? [...n.children].find((c) => c.localName === k) || null : null);
const make = (doc, tag, attrs = {}, kids = [], ns = A) => {
  const n = doc.createElementNS(ns, (ns === P ? 'p:' : 'a:') + tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, String(v));
  n.append(...kids.filter(Boolean));
  return n;
};
/** Chèn `n` vào đúng thứ tự lược đồ: ngay sau phần tử con cuối cùng có tên trong `before` */
function place(parent, n, before) {
  const prev = [...parent.children].filter((c) => before.includes(c.localName)).pop();
  parent.insertBefore(n, prev ? prev.nextSibling : parent.firstChild);
}
const drop = (parent, names) => { for (const c of [...(parent?.children || [])]) if (names.includes(c.localName)) c.remove(); };

const FILLS = ['noFill', 'solidFill', 'gradFill', 'blipFill', 'pattFill', 'grpFill'];
const GEOMS = ['custGeom', 'prstGeom'];

function color(doc, c, alpha = 1) {
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c || '') || [0, '000000'];
  const a = (m[2] ? parseInt(m[2], 16) / 255 : 1) * alpha;
  return make(doc, 'srgbClr', { val: m[1].toUpperCase() }, [a < 1 && make(doc, 'alpha', { val: Math.round(clamp(a, 0, 1) * 100000) })]);
}
const solid = (doc, c, a) => make(doc, 'solidFill', {}, [color(doc, c, a)]);
function gradient(doc, css, alpha) {
  const g = parseGrad(css);
  if (!g) return null;
  return make(doc, 'gradFill', { rotWithShape: 1 }, [
    make(doc, 'gsLst', {}, g.stops.map((s) => make(doc, 'gs', { pos: Math.round(clamp(s.pos, 0, 100) * 1000) }, [color(doc, s.color, alpha)]))),
    make(doc, 'lin', { ang: Math.round((((g.angle - 90) % 360) + 360) % 360) * 60000, scaled: 0 }),
  ]);
}

function setFill(spPr, o) {
  const doc = spPr.ownerDocument, a = o.opacity ?? 1;
  const c = o.type === 'text' ? o.fillColor : o.color;
  const n = (o.type !== 'text' && o.grad && gradient(doc, o.grad, a)) || (isHex(c) ? solid(doc, c, a) : make(doc, 'noFill'));
  drop(spPr, FILLS);
  place(spPr, n, ['xfrm', ...GEOMS]);
}

function setLine(spPr, o, pxEmu) {
  const doc = spPr.ownerDocument;
  let ln = kid(spPr, 'ln');
  if (!ln) {
    ln = make(doc, 'ln');
    place(spPr, ln, ['xfrm', ...GEOMS, ...FILLS]);
  }
  drop(ln, [...FILLS, 'prstDash', 'custDash']);
  const c = o.strokeColor || (o.type === 'line' ? '#153c36' : '');
  if (!isHex(c)) {
    ln.prepend(make(doc, 'noFill'));
    return;
  }
  ln.setAttribute('w', String(Math.round((o.strokeWidth || 2) * pxEmu)));
  ln.prepend(solid(doc, c, o.strokeOpacity ?? o.opacity ?? 1));
  if (o.strokeDash === 'dashed' || o.strokeDash === 'dotted') place(ln, make(doc, 'prstDash', { val: o.strokeDash === 'dashed' ? 'dash' : 'sysDot' }), FILLS);
  if (o.type !== 'line') return;
  drop(ln, ['headEnd', 'tailEnd']);
  for (const k of ['headEnd', 'tailEnd']) if (o[k]) place(ln, make(doc, k, { type: o[k] }), [...FILLS, 'prstDash', 'custDash', 'round', 'bevel', 'miter', 'headEnd']);
}

const FX_ORDER = ['blur', 'fillOverlay', 'glow', 'innerShdw', 'outerShdw', 'prstShdw', 'reflection', 'softEdge'];
function setEffects(spPr, o, pxEmu) {
  const doc = spPr.ownerDocument, px = (v) => Math.round(v * pxEmu);
  let eff = kid(spPr, 'effectLst');
  if (!eff) {
    if (!o.shadow && !o.glow && !o.soft && !o.reflect && !kid(spPr.parentNode, 'style')) return;
    drop(spPr, ['effectDag']);
    eff = make(doc, 'effectLst');
    place(spPr, eff, ['xfrm', ...GEOMS, ...FILLS, 'ln']);
  }
  drop(eff, ['glow', 'outerShdw', 'prstShdw', 'reflection', 'softEdge']);
  const put = (n) => place(eff, n, FX_ORDER.slice(0, FX_ORDER.indexOf(n.localName)));
  if (isHex(o.glow)) put(make(doc, 'glow', { rad: px((o.glowSize || 10) * 1.2) }, [color(doc, o.glow, 0.6)]));
  const sh = SHADOWS[o.shadow];
  if (sh) {
    const ang = ((Math.atan2(sh.dy, sh.dx) * 180) / Math.PI + 360) % 360;
    put(make(doc, 'outerShdw', { blurRad: px(sh.blur * 2), dist: px(Math.hypot(sh.dx, sh.dy)), dir: Math.round(ang * 60000), algn: 'ctr', rotWithShape: 0 }, [color(doc, '#000000', sh.a)]));
  }
  if (o.reflect) put(make(doc, 'reflection', { blurRad: 6350, stA: Math.round(REFLECT.a * 1e5), endA: 0, endPos: Math.round(REFLECT.size * 1e5), dir: 5400000, sy: -100000, algn: 'bl', rotWithShape: 0 }));
  if (o.soft) put(make(doc, 'softEdge', { rad: px(o.soft) }));
}

function setPreset(spPr, prst, adj) {
  const doc = spPr.ownerDocument;
  drop(spPr, GEOMS);
  place(spPr, make(doc, 'prstGeom', { prst }, [make(doc, 'avLst', {}, [adj != null && make(doc, 'gd', { name: 'adj', fmla: 'val ' + adj })])]), ['xfrm']);
}
function setGeometry(spPr, o) {
  if (o.type === 'line') return;
  if (o.type === 'ellipse' || o.radius === 9999) setPreset(spPr, 'ellipse');
  else if (o.geom) setPreset(spPr, o.geom);
  else if (o.radius) setPreset(spPr, 'roundRect', Math.round(clamp(o.radius / Math.max(1, Math.min(o.w, o.h)), 0, 0.5) * 100000));
  else setPreset(spPr, 'rect');
}

function setPicture(node, o) {
  const blip = all(node, 'blip')[0], doc = node.ownerDocument;
  if (!blip) return;
  drop(blip, ['alphaModFix', 'biLevel', 'duotone', 'grayscl', 'lum']);
  const kids = [], duo = parseDuo(o.recolor);
  if (o.recolor === 'gray') kids.push(make(doc, 'grayscl'));
  if (o.recolor === 'bw') kids.push(make(doc, 'biLevel', { thresh: 50000 }));
  if (duo) kids.push(make(doc, 'duotone', {}, duo.map((c) => color(doc, c))));
  if (o.bright || o.contrast) kids.push(make(doc, 'lum', { bright: o.bright ? Math.round(o.bright * 1000) : null, contrast: o.contrast ? Math.round(o.contrast * 1000) : null }));
  if (o.opacity != null && o.opacity < 1) kids.push(make(doc, 'alphaModFix', { amt: Math.round(o.opacity * 100000) }));
  blip.prepend(...kids);
}
function setCropXml(node, o) {
  const fill = all(node, 'blipFill')[0], doc = node.ownerDocument;
  if (!fill) return;
  drop(fill, ['srcRect']);
  if (o.crop) place(fill, make(doc, 'srcRect', Object.fromEntries(['l', 't', 'r', 'b'].map((k) => [k, o.crop[k] ? Math.round(o.crop[k] * 100000) : null]))), ['blip']);
  if (!kid(fill, 'stretch') && !kid(fill, 'tile')) fill.append(make(doc, 'stretch', {}, [make(doc, 'fillRect')]));
}

/** Độ mờ của chữ: ghi vào màu của từng đoạn chữ */
function setTextAlpha(body, a, fallback) {
  const doc = body.ownerDocument;
  for (const r of all(body, 'rPr')) {
    let f = kid(r, 'solidFill');
    if (!f) {
      if (kid(r, 'gradFill') || kid(r, 'noFill')) continue;
      f = solid(doc, isHex(fallback) ? fallback : '#000000');
      place(r, f, ['ln']);
    }
    const c = f.firstElementChild;
    drop(c, ['alpha']);
    if (a < 1) c.append(make(doc, 'alpha', { val: Math.round(a * 100000) }));
  }
}

// ───────── Bản xuất mới ─────────
/** Hoàn thiện một đối tượng do PptxGenJS vừa ghi */
export function finishItem(node, o) {
  const spPr = kid(node, 'spPr');
  if (!spPr) return;
  if (o.type === 'image') {
    setPicture(node, o);
    setCropXml(node, o);
    if (o.radius || o.geom) setGeometry(spPr, o);
  } else if (o.type !== 'line' && !(o.type !== 'text' && o.custPts?.length)) {
    if (o.type !== 'text' || o.radius) setGeometry(spPr, o);
  }
  if (o.type !== 'image' && o.type !== 'line') setFill(spPr, o);
  setLine(spPr, o, EMU);
  // Chữ nghệ thuật dùng bóng, phát sáng riêng của chữ
  if (o.shadow || o.glow || o.soft || o.reflect) setEffects(spPr, o, EMU);
  const body = kid(node, 'txBody');
  if (o.type === 'text' && body && o.paragraphs) writeRuns(body, o);
  if (o.type === 'text' && body && o.opacity != null && o.opacity < 1) setTextAlpha(body, o.opacity, o.color);
}
/** Gộp hộp chữ vào hình nằm ngay dưới nó: PowerPoint coi là một hình có chữ */
export function mergeText(shapeNode, textNode) {
  const body = kid(textNode, 'txBody'), old = kid(shapeNode, 'txBody');
  if (!body || shapeNode.localName !== 'sp') return false;
  if (old) old.replaceWith(body);
  else shapeNode.append(body);
  textNode.remove();
  return true;
}

// ───────── Tệp gốc ─────────
const GEO = ['x', 'y', 'w', 'h', 'rot', 'flipH', 'flipV'];
const FX = ['shadow', 'glow', 'glowSize', 'soft', 'reflect'];
const LINE = ['strokeColor', 'strokeWidth', 'strokeDash'];
const FORM = ['geom', 'svgPath', 'custPts', 'clip', 'radius', 'radiusCss', 'type'];
const RUN = ['font', 'size', 'bold', 'italic', 'underline', 'strike', 'color'];
const PARA = ['align', 'anchor', 'line'];
const OK = {
  image: new Set([...GEO, ...FX, ...LINE, 'opacity', 'strokeOpacity', 'bright', 'contrast', 'recolor', 'crop', 'geom', 'clip', 'radius', 'radiusCss']),
  line: new Set([...GEO, ...FX, ...LINE, 'headEnd', 'tailEnd', 'opacity', 'strokeOpacity']),
  text: new Set([...GEO, ...FX, ...LINE, ...RUN, ...PARA, 'opacity', 'strokeOpacity', 'fillColor', 'radius', 'highlight', 'value']),
  shape: new Set([...GEO, ...FX, ...LINE, ...FORM, 'opacity', 'strokeOpacity', 'color', 'grad']),
};
const kindOf = (o) => (['image', 'line', 'text'].includes(o.type) ? o.type : o.type === 'rect' || o.type === 'ellipse' ? 'shape' : '');

/** Các thuộc tính đã đổi giữa bản lúc mở và bản hiện tại; null nếu có thay đổi mà cách sửa tại chỗ không ghi được */
export function diffStyle(before, now) {
  const a = JSON.parse(before), b = JSON.parse(now), kind = kindOf(b);
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  if (!keys.length) return [];
  if (!kind || kindOf(a) !== kind || !b.spid || a.spid !== b.spid) return null;
  return keys.every((k) => OK[kind].has(k)) ? keys : null;
}

/** Tọa độ trong nhóm → tọa độ trên trang: x' = kx * x + dx (tính qua mọi nhóm bao ngoài) */
function groupMap(node) {
  let m = { kx: 1, dx: 0, ky: 1, dy: 0 };
  for (let g = node.parentNode; g && g.localName === 'grpSp'; g = g.parentNode) {
    const xf = kid(kid(g, 'grpSpPr'), 'xfrm');
    const v = (k, a) => Number(kid(xf, k)?.getAttribute(a) || 0);
    const kx = v('chExt', 'cx') && v('ext', 'cx') ? v('ext', 'cx') / v('chExt', 'cx') : 1;
    const ky = v('chExt', 'cy') && v('ext', 'cy') ? v('ext', 'cy') / v('chExt', 'cy') : 1;
    m = { kx: m.kx * kx, dx: v('off', 'x') + (m.dx - v('chOff', 'x')) * kx, ky: m.ky * ky, dy: v('off', 'y') + (m.dy - v('chOff', 'y')) * ky };
  }
  return m;
}
function setFrame(node, spPr, o, unit) {
  const doc = node.ownerDocument, g = groupMap(node);
  let xf = kid(spPr, 'xfrm');
  if (!xf) { xf = make(doc, 'xfrm'); spPr.prepend(xf); }
  drop(xf, ['off', 'ext']);
  const n = Math.round;
  xf.prepend(
    make(doc, 'off', { x: n((o.x * unit.x - g.dx) / g.kx), y: n((o.y * unit.y - g.dy) / g.ky) }),
    make(doc, 'ext', { cx: Math.max(0, n((o.w * unit.x) / g.kx)), cy: Math.max(0, n((o.h * unit.y) / g.ky)) }),
  );
  for (const [k, v] of [['rot', o.rot ? n(o.rot * 60000) : 0], ['flipH', o.flipH ? 1 : 0], ['flipV', o.flipV ? 1 : 0]]) {
    if (v) xf.setAttribute(k, String(v));
    else xf.removeAttribute(k);
  }
}

function patchRun(rPr, r, keys, pt) {
  const doc = rPr.ownerDocument, flag = (k, on, val = '1', off = '0') => rPr.setAttribute(k, on ? val : off);
  if (keys.includes('size') && r.size) rPr.setAttribute('sz', String(Math.round((r.size / pt) * 100)));
  if (keys.includes('bold')) flag('b', r.bold);
  if (keys.includes('italic')) flag('i', r.italic);
  if (keys.includes('underline')) flag('u', r.underline, 'sng', 'none');
  if (keys.includes('strike')) flag('strike', r.strike, 'sngStrike', 'noStrike');
  if (keys.includes('color') && isHex(r.color)) {
    drop(rPr, FILLS);
    place(rPr, solid(doc, r.color), ['ln']);
  }
  if (keys.includes('font') && r.font) {
    drop(rPr, ['latin', 'ea', 'cs', 'sym']);
    for (const k of ['cs', 'latin']) place(rPr, make(doc, k, { typeface: r.font }), ['ln', ...FILLS, 'effectLst', 'effectDag', 'highlight', 'uLnTx', 'uLn', 'uFillTx', 'uFill']);
  }
}
/** Viết lại các đoạn chữ của hộp chữ vừa xuất theo từng mẩu (PptxGenJS chỉ được giao chữ thường, một phông cho cả hộp) */
function writeRuns(body, o) {
  const doc = body.ownerDocument, ps = [...body.children].filter((c) => c.localName === 'p');
  const tplRun = all(body, 'r')[0], tplP = tplRun?.parentNode;
  if (!tplRun || o.paragraphs.map((p) => p.runs.map((r) => r.value).join('')).join('\n') !== o.value) return;
  const next = o.paragraphs.map((para) => {
    const p = tplP.cloneNode(false), pPr = kid(tplP, 'pPr')?.cloneNode(true), end = kid(tplP, 'endParaRPr')?.cloneNode(true);
    if (pPr) {
      pPr.setAttribute('algn', { center: 'ctr', right: 'r', justify: 'just' }[para.align || o.align] || 'l');
      p.append(pPr);
    }
    for (const r of para.runs) {
      const n = tplRun.cloneNode(true), rPr = kid(n, 'rPr');
      patchRun(rPr, r, RUN, 4 / 3);
      drop(rPr, ['highlight']);
      if (isHex(r.highlight)) place(rPr, make(doc, 'highlight', {}, [color(doc, r.highlight)]), ['ln', ...FILLS, 'effectLst', 'effectDag']);
      if (r.value === '\n') { p.append(make(doc, 'br', {}, [rPr])); continue; }
      kid(n, 't').textContent = r.value;
      p.append(n);
    }
    const last = para.runs.at(-1) || o;
    if (end) { if (last.size) end.setAttribute('sz', String(Math.round(last.size * 75))); p.append(end); }
    return p;
  });
  ps.forEach((p) => p.remove());
  body.append(...next);
}
function patchText(body, o, keys, before, pt) {
  const doc = body.ownerDocument, ps = [...body.children].filter((c) => c.localName === 'p');
  const old = before && o.paragraphs ? JSON.parse(before) : null;
  ps.forEach((p, i) => {
    const runs = [...p.children].filter((c) => ['r', 'fld', 'br'].includes(c.localName)), para = o.paragraphs?.[i];
    runs.forEach((n, j) => {
      const now = para?.runs[j] || o, was = old?.[i]?.runs[j];
      const ks = was ? RUN.filter((k) => JSON.stringify(was[k]) !== JSON.stringify(now[k])) : keys.filter((k) => RUN.includes(k));
      if (!ks.length) return;
      let rPr = kid(n, 'rPr');
      if (!rPr) { rPr = make(doc, 'rPr'); n.prepend(rPr); }
      patchRun(rPr, now, ks, pt);
    });
    if (keys.includes('align') || keys.includes('line')) {
      let pp = kid(p, 'pPr');
      if (!pp) { pp = make(doc, 'pPr'); p.prepend(pp); }
      if (keys.includes('align')) pp.setAttribute('algn', { center: 'ctr', right: 'r', justify: 'just' }[para?.align || o.align] || 'l');
      if (keys.includes('line')) {
        drop(pp, ['lnSpc']);
        if (o.line) pp.prepend(make(doc, 'lnSpc', {}, [make(doc, 'spcPct', { val: Math.round((o.line / 1.13) * 100000) })]));
      }
    }
  });
  if (keys.includes('anchor')) kid(body, 'bodyPr')?.setAttribute('anchor', o.anchor || 't');
}

/** Ghi chữ mới của một hộp chữ vào trang gốc, chỉ động tới đoạn và mẩu chữ đã sửa; `before`: JSON các đoạn chữ lúc mở */
export function patchValue(body, value, before) {
  const doc = body.ownerDocument, old = JSON.parse(before), ps = all(body, 'p');
  const runsOf = (p) => [...p.children].filter((c) => ['r', 'fld', 'br'].includes(c.localName));
  const first = ps.flatMap(runsOf).find((n) => n.localName === 'r' && kid(n, 't'));
  if (!first || old.length !== ps.length) return false;
  const plain = (from, text) => {
    const n = make(doc, 'r'), rPr = kid(from, 'rPr')?.cloneNode(true), t = make(doc, 't');
    t.textContent = text;
    n.append(...(rPr ? [rPr] : []), t);
    return n;
  };
  const next = matchText(old.map((p) => p.runs.map((r) => r.value).join('')), value).map((u) => {
    const p = ps[u.from].cloneNode(true);
    if (u.same) return p;
    const nodes = runsOf(p), was = old[u.from].runs.map((r) => r.value), now = !u.fresh && was.length === nodes.length && spliceRuns(was, u.text);
    if (now) nodes.forEach((n, i) => { if (!now[i]) n.remove(); else if (now[i] !== was[i]) n.replaceWith(plain(n, now[i])); });
    if (now && now.some(Boolean)) return p;
    nodes.forEach((n) => n.remove());
    if (u.text) p.insertBefore(plain(nodes.findLast((n) => n.localName === 'r') || first, u.text), kid(p, 'endParaRPr'));
    return p;
  });
  ps.forEach((p) => p.remove());
  body.append(...next);
  return true;
}

/** Ghi các thuộc tính đã đổi (`keys`) của một đối tượng vào trang gốc; false nếu không tìm thấy đúng đối tượng.
    before: JSON các đoạn chữ lúc mở; unit: EMU trên mỗi px theo hai chiều; pt: px trên mỗi point */
export function patchItem(doc, o, keys, before, unit, pt) {
  const nodes = all(doc, 'cNvPr').filter((n) => n.getAttribute('id') === o.spid && !n.closest?.('Fallback')).map((n) => n.parentNode.parentNode);
  if (nodes.length !== 1 || !['sp', 'pic', 'cxnSp'].includes(nodes[0].localName)) return false;
  const node = nodes[0], has = (...ks) => ks.some((k) => keys.includes(k)), px = 12700 / pt;
  const spPr = kid(node, 'spPr');
  if (!spPr) return false;
  if (has(...GEO)) setFrame(node, spPr, o, unit);
  const image = o.type === 'image', line = o.type === 'line', text = o.type === 'text';
  if (has('geom', 'svgPath', 'clip', 'radius', 'type', 'custPts')) setGeometry(spPr, o);
  if (!image && !line && (has('grad', 'fillColor') || (!text && has('color')) || (has('opacity') && (!text || o.fillColor)))) setFill(spPr, o);
  if (has(...LINE, 'headEnd', 'tailEnd') || (has('opacity', 'strokeOpacity') && o.strokeColor)) setLine(spPr, o, px);
  if (has(...FX)) setEffects(spPr, o, px);
  if (image && has('opacity', 'bright', 'contrast', 'recolor')) setPicture(node, o);
  if (image && has('crop')) setCropXml(node, o);
  const body = kid(node, 'txBody');
  if (text && body) {
    patchText(body, o, keys, before, pt);
    if (has('opacity') || (has('color') && o.opacity != null && o.opacity < 1)) setTextAlpha(body, o.opacity ?? 1, o.color);
  }
  return true;
}

/** Đổi nền trang (một màu hoặc chuyển màu) ngay trong tệp gốc */
export function patchBackground(doc, s) {
  const cSld = all(doc, 'cSld')[0];
  const fill = (s.bgGrad && gradient(doc, s.bgGrad, 1)) || (isHex(s.bg) && solid(doc, s.bg));
  if (!cSld || !fill) return false;
  drop(cSld, ['bg']);
  cSld.prepend(make(doc, 'bg', {}, [make(doc, 'bgPr', {}, [fill, make(doc, 'effectLst')], P)], P));
  return true;
}
