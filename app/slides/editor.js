import { bindDocumentTouch, fitWidth } from '../src/mobileGesture.ts';
import PptxGenJS from 'pptxgenjs';
import JSZip from 'jszip';
import { readPptx as readPptxFile, typeface } from './pptx-reader.js';
import {
  TRANSITIONS,
  ANIM_EFFECTS,
  applySlideTransition,
  createSlideRunner,
  unlockAudio,
  setAudioMuted,
  isAudioMuted,
} from './animations.js';
import { CHART_TYPES, CHART_COLORS, chartSvg, parseChartText, chartToText } from './chart-svg.js';
import { ARTS, applyArt, artPptx, tint } from './extras2.js';
import { SHAPES, THEMES, themeById, retheme, GRADS, gradCss, gradToPng, SYMBOLS, CASES, normalizeLink } from './extras.js';

const $ = (id) => document.getElementById(id),
  el = (tag, parent, cls = '') => {
    const n = document.createElement(tag);
    n.className = cls;
    parent.append(n);
    return n;
  };

function applySlideTheme(raw) {
  let id = raw;
  if (!id) {
    try { id = localStorage.getItem('gl.theme') || 'light'; } catch { id = 'light'; }
  }
  if (id === 'auto') {
    const m = new Date().getMonth() + 1;
    id = m <= 3 ? 'spring' : m <= 6 ? 'summer' : m <= 9 ? 'autumn' : 'winter';
  }
  if (!id || id === 'light') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = id;
}
applySlideTheme();
window.addEventListener('message', (e) => { if (e.data?.type === 'gl-theme') applySlideTheme(e.data.theme); });
window.addEventListener('storage', (e) => { if (e.key === 'gl.theme') applySlideTheme(e.newValue || 'light'); });

const key = 'greenlight.slides.v1.' + (new URLSearchParams(location.search).get('id') || 'default');
const text = (value, x = 100, y = 100, w = 950, h = 120, size = 44, color = '#153c36', bold = false) => ({
  type: 'text',
  value,
  x,
  y,
  w,
  h,
  size,
  color,
  bold,
});
const shape = (type, x, y, w, h, color) => ({ type, x, y, w, h, color });

const LAYOUTS = [
  { kind: 0, label: 'Trang bìa' },
  { kind: 1, label: 'Tiêu đề & Nội dung' },
  { kind: 2, label: 'Trang trắng' },
  { kind: 3, label: 'Hai cột' },
  { kind: 4, label: 'Chỉ tiêu đề' },
];

function baseLayout(kind = 1) {
  let items = [];
  if (kind === 0) {
    items = [
      shape('rect', 840, 0, 440, 720, '#104b40'),
      shape('ellipse', 890, 80, 340, 340, '#50ba8d'),
      shape('ellipse', 890, 320, 340, 340, '#c6ed99'),
      shape('rect', 80, 115, 90, 10, '#e25a2b'),
      text('GREENLIGHT   /   OFFICE', 80, 148, 700, 50, 24, '#14745b', true),
      text('Tiêu đề bài\ntrình chiếu', 75, 235, 740, 240, 88, '#103f35', true),
      text('Nhấp đúp để thêm phụ đề', 80, 530, 720, 100, 34, '#55716b'),
    ];
  } else if (kind === 1) {
    items = [
      text('Tiêu đề trang', 80, 65, 1120, 105, 62, '#104b40', true),
      shape('rect', 80, 180, 110, 8, '#e25a2b'),
      text('Nhấp đúp để thêm nội dung', 80, 235, 1120, 425, 36),
    ];
  } else if (kind === 3) {
    items = [
      text('Tiêu đề trang', 80, 65, 1120, 95, 58, '#104b40', true),
      shape('rect', 80, 170, 110, 8, '#e25a2b'),
      text('Cột nội dung trái', 80, 220, 535, 440, 32),
      text('Cột nội dung phải', 665, 220, 535, 440, 32),
    ];
  } else if (kind === 4) {
    items = [
      text('Tiêu đề trang', 80, 65, 1120, 105, 62, '#104b40', true),
      shape('rect', 80, 180, 110, 8, '#e25a2b'),
    ];
  }
  return { bg: '#ffffff', notes: '', layoutKind: kind, items };
}

let deck = { name: 'Bài trình chiếu 1', slides: [baseLayout(0)] },
  index = 0,
  selected = -1,
  tab = 1,
  scale = 1,
  playing = 0;

const themeOf = () => themeById(deck.theme);
/** Bố cục trang mới, đã đổi sang màu và phông của chủ đề đang dùng */
function layout(kind = 1) {
  return retheme(baseLayout(kind), THEMES[0], themeOf());
}
let viewZoom = 0, // 0 = vừa khung
  showGrid = false,
  showNotes = true,
  painter = null;

const undo = [],
  redo = [],
  slide = () => deck.slides[index],
  item = () => slide().items[selected];

let host,
  revision = 0,
  showRunner = null,
  previewRunner = null;

function stopPreview() {
  previewRunner?.destroy();
  previewRunner = null;
}

function closePopovers() {
  document.querySelectorAll('.sl-ctx,.sl-pop').forEach((n) => n.remove());
}

function save() {
  deck.slides.forEach((s, i) => {
    for (const o of s.items) if (o.role === 'sldNum' && o.value !== String(i + 1)) { o.value = String(i + 1); delete o.paragraphs; }
  });
  revision++;
  if (host) {
    host.dirty();
    $('status').textContent = 'Chưa lưu';
    return;
  }
  try {
    localStorage.setItem(key, JSON.stringify(deck));
    $('status').textContent = '✓ Đã lưu trên máy';
  } catch {
    $('status').textContent = 'Chưa lưu · Hãy lưu PPTX';
  }
}

function snapshot() {
  return {
    index,
    deck: {
      ...deck,
      slides: deck.slides.map((s) => ({
        ...s,
        masterItems: (s.masterItems || []).map((o) => (o.type === 'image' ? { ...o } : structuredClone(o))),
        items: s.items.map((o) => (o.type === 'image' ? { ...o } : structuredClone(o))),
      })),
    },
  };
}

function checkpoint() {
  undo.push(snapshot());
  if (undo.length > 25) undo.shift();
  redo.length = 0;
}

function historyStep(from, to) {
  if (!from.length) return;
  to.push(snapshot());
  ({ deck, index } = from.pop());
  selected = -1;
  commit();
}

function commit() {
  stopPreview();
  closePopovers();
  save();
  render();
}

function change(fn) {
  checkpoint();
  fn();
  commit();
}

function scrollThumbIntoView(i) {
  $('list').querySelector(`.thumb[data-slide="${i}"]`)?.scrollIntoView({ block: 'nearest' });
}

function go(i) {
  stopPreview();
  closePopovers();
  index = Math.max(0, Math.min(deck.slides.length - 1, i));
  selected = -1;
  render();
  scrollThumbIntoView(index);
}

function insert(s) {
  change(() => {
    deck.slides.splice(++index, 0, s);
    selected = -1;
  });
  scrollThumbIntoView(index);
}

function add(o) {
  change(() => (selected = slide().items.push(o) - 1));
}

function update(p) {
  if (item()) {
    change(() => {
      const o = item();
      if (o.paragraphs) {
        for (const para of o.paragraphs) {
          if (p.align) para.align = p.align;
          for (const run of para.runs) Object.assign(run, p);
        }
      }
      Object.assign(o, p);
    });
  }
}

function position(n, o) {
  Object.assign(n.style, { left: o.x + 'px', top: o.y + 'px', width: o.w + 'px', height: o.h + 'px' });
}

function setTextStyle(elNode, o) {
  const family = typeface(o.font).replace(/["\\]/g, '');
  const isBold = o.bold || /\b(bold|black|heavy|semibold|extrabold)\b/i.test(family);
  Object.assign(elNode.style, {
    color: o.color,
    fontWeight: isBold ? 'bold' : 'normal',
    fontStyle: o.italic ? 'italic' : 'normal',
    fontFamily: '"' + family + '", Arial, sans-serif',
    textDecoration: [o.underline && 'underline', o.strike && 'line-through'].filter(Boolean).join(' ') || 'none',
  });
}

function renderText(c, o) {
  c.replaceChildren();
  setTextStyle(c, o);
  c.style.textAlign = o.align || 'left';
  c.style.fontSize = o.size + 'px';
  c.style.backgroundColor = o.fillColor || '';
  c.style.border = o.strokeColor ? `${o.strokeWidth || 2}px ${o.strokeDash || 'solid'} ${o.strokeColor}` : '';
  c.style.borderRadius = o.radius ? o.radius + 'px' : '';
  applyArt(c, o);
  const flex = !o.imported && (o.anchor === 'ctr' || o.anchor === 'b');
  c.style.display = flex ? 'flex' : '';
  c.style.flexDirection = flex ? 'column' : '';
  c.style.justifyContent = flex ? (o.anchor === 'ctr' ? 'center' : 'flex-end') : '';
  if (!o.imported) {
    c.style.lineHeight = o.line ? String(o.line) : '';
    c.textContent = o.value;
    return;
  }
  c.style.padding = (o.insets || [4, 8, 4, 8]).map((v) => v + 'px').join(' ');
  c.style.lineHeight = '1.13';
  if (o.paragraphs) {
    for (const para of o.paragraphs) {
      const p = el('div', c);
      p.style.textAlign = para.align;
      p.style.marginTop = para.before + 'px';
      p.style.marginBottom = para.after + 'px';
      if (para.line) p.style.lineHeight = para.line;
      if (para.bullet) {
        const bSpan = el('span', p);
        bSpan.textContent = para.bullet;
        const firstRun = para.runs[0];
        if (firstRun) {
          bSpan.style.fontSize = firstRun.size / o.size + 'em';
          setTextStyle(bSpan, firstRun);
        }
      }
      if (!para.runs.length && !para.bullet) p.textContent = '\u00a0';
      for (const r of para.runs) {
        const run = el('span', p);
        run.textContent = r.value;
        run.style.fontSize = r.size / o.size + 'em';
        setTextStyle(run, r);
        if (r.highlight) {
          run.style.backgroundColor = r.highlight;
          run.style.padding = '0 2px';
        }
      }
    }
  } else c.textContent = o.value;

  if (!c.clientHeight || !o.value.trim()) return;
  const exceeds = () => c.scrollHeight > c.clientHeight + 1 || c.scrollWidth > c.clientWidth + 1;
  if (exceeds()) {
    let low = 0.15,
      high = 1;
    for (let i = 0; i < 8; i++) {
      const mid = (low + high) / 2;
      c.style.fontSize = o.size * mid + 'px';
      if (exceeds()) high = mid;
      else low = mid;
    }
    c.style.fontSize = o.size * low + 'px';
  }
  if (o.anchor === 'ctr' || o.anchor === 'b') {
    const rows = Array.from(c.children);
    const used = rows.reduce(
      (n, p) =>
        n + p.offsetHeight + parseFloat(p.style.marginTop || 0) + parseFloat(p.style.marginBottom || 0),
      0,
    );
    const insets = o.insets || [4, 8, 4, 8];
    if (used) {
      c.style.paddingTop =
        insets[0] +
        Math.max(0, o.h - insets[0] - insets[2] - used) * (o.anchor === 'ctr' ? 0.5 : 1) +
        'px';
    }
  }
}

function itemMatchesAnim(o, idx, a) {
  if (a.itemIdx != null && a.itemIdx === idx) return true;
  if (!a.spid) return false;
  return o.spid === a.spid || (Array.isArray(o.groupSpids) && o.groupSpids.includes(a.spid));
}

let arrowMarkerSeq = 0;

function applyShapeRadius(target, o) {
  if (o.radiusCss) target.style.borderRadius = o.radiusCss;
  else if (o.radius) target.style.borderRadius = o.radius === 9999 ? '50%' : o.radius + 'px';
}

function addSvgArrowMarker(defs, type, strokeColor, isStart) {
  const id = `gl-arr-${++arrowMarkerSeq}`;
  const m = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
  m.setAttribute('id', id);
  m.setAttribute('viewBox', '0 0 10 10');
  m.setAttribute('refX', type === 'oval' || type === 'diamond' ? '5' : '8');
  m.setAttribute('refY', '5');
  m.setAttribute('markerWidth', '4.5');
  m.setAttribute('markerHeight', '4.5');
  m.setAttribute('orient', isStart ? 'auto-start-reverse' : 'auto');
  const shapeEl = document.createElementNS('http://www.w3.org/2000/svg', type === 'oval' ? 'circle' : 'path');
  if (type === 'oval') {
    shapeEl.setAttribute('cx', '5');
    shapeEl.setAttribute('cy', '5');
    shapeEl.setAttribute('r', '4');
  } else if (type === 'diamond') {
    shapeEl.setAttribute('d', 'M5 0 L10 5 L5 10 L0 5 Z');
  } else if (type === 'stealth') {
    shapeEl.setAttribute('d', 'M0 1 L10 5 L0 9 L2.8 5 Z');
  } else {
    shapeEl.setAttribute('d', 'M0 1 L10 5 L0 9 Z');
  }
  shapeEl.setAttribute('fill', strokeColor);
  m.append(shapeEl);
  defs.append(m);
  return `url(#${id})`;
}

function buildSvgGradient(defs, gradCss) {
  const m = gradCss?.match(/^linear-gradient\(\s*([-\d.]+)deg\s*,\s*(.+)\)$/i);
  if (!m) return null;
  const deg = Number(m[1]);
  const rad = ((deg - 90) * Math.PI) / 180;
  const x2 = 50 + Math.cos(rad) * 50;
  const y2 = 50 + Math.sin(rad) * 50;
  const x1 = 100 - x2;
  const y1 = 100 - y2;
  const id = `gl-grad-${++arrowMarkerSeq}`;
  const lg = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient');
  lg.setAttribute('id', id);
  lg.setAttribute('x1', x1.toFixed(1) + '%');
  lg.setAttribute('y1', y1.toFixed(1) + '%');
  lg.setAttribute('x2', x2.toFixed(1) + '%');
  lg.setAttribute('y2', y2.toFixed(1) + '%');
  for (const part of m[2].split(/,(?![^(]*\))/)) {
    const sm = part.trim().match(/^(.+?)\s+([-\d.]+)%$/);
    if (!sm) continue;
    const stop = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
    stop.setAttribute('offset', sm[2] + '%');
    stop.setAttribute('stop-color', sm[1].trim());
    lg.append(stop);
  }
  if (!lg.children.length) return null;
  defs.append(lg);
  return `url(#${id})`;
}

// PowerPoint never mirrors text: flipH leaves a text box's glyphs readable,
// and flipV turns them upside down (a 180° turn), not into a mirror image.
function itemTransform(o) {
  const tf = [];
  if (o.type === 'text') {
    const deg = ((o.rot || 0) + (o.flipV ? 180 : 0)) % 360;
    if (deg) tf.push(`rotate(${deg}deg)`);
    return tf.join(' ');
  }
  if (o.rot) tf.push(`rotate(${o.rot}deg)`);
  if (o.flipH) tf.push('scaleX(-1)');
  if (o.flipV) tf.push('scaleY(-1)');
  return tf.join(' ');
}

function paintItemNode(page, o, idx, rootId, isEdit, s) {
  const n = el('div', page, o.master ? 'obj master-obj' : 'obj');
  if (o.master) n.style.pointerEvents = 'none';
  position(n, o);

  const baseTransform = itemTransform(o);
  if (baseTransform) {
    n.style.transform = baseTransform;
    n.dataset.baseTransform = baseTransform;
  }

  if (!o.master) {
    n.dataset.idx = String(idx);
    if (o.spid) n.dataset.spid = String(o.spid);
    if (o.groupSpids?.length) n.dataset.groupspids = o.groupSpids.join(' ');
  }

  const filters = [];
  if (o.shadow === 'soft') filters.push('drop-shadow(0 4px 10px rgba(0,0,0,.28))');
  if (o.shadow === 'strong') filters.push('drop-shadow(0 8px 18px rgba(0,0,0,.48))');
  if (o.glow) filters.push(`drop-shadow(0 0 10px ${o.glow})`);
  if (filters.length) n.style.filter = filters.join(' ');

  if (o.type === 'image') {
    if (o.crop) {
      const wrap = el('div', n, 'obj-crop-wrap');
      const img = el('img', wrap);
      img.loading = isEdit || rootId === 'screen' ? 'eager' : 'lazy';
      img.src = o.data;
      img.draggable = false;
      const { l = 0, t = 0, r = 0, b = 0 } = o.crop;
      const cw = Math.max(0.05, 1 - l - r);
      const ch = Math.max(0.05, 1 - t - b);
      Object.assign(img.style, {
        width: (100 / cw) + '%',
        height: (100 / ch) + '%',
        left: (-l * 100 / cw) + '%',
        top: (-t * 100 / ch) + '%',
      });
      if (o.clip) wrap.style.clipPath = o.clip;
      applyShapeRadius(wrap, o);
      if (o.strokeColor) wrap.style.border = `${o.strokeWidth || 2}px ${o.strokeDash || 'solid'} ${o.strokeColor}`;
      if (o.opacity != null) wrap.style.opacity = o.opacity;
    } else {
      const c = el('img', n, 'content');
      c.loading = isEdit || rootId === 'screen' ? 'eager' : 'lazy';
      c.src = o.data;
      c.draggable = false;
      c.style.objectFit = 'fill';
      if (o.clip) c.style.clipPath = o.clip;
      applyShapeRadius(c, o);
      if (o.strokeColor) c.style.border = `${o.strokeWidth || 2}px ${o.strokeDash || 'solid'} ${o.strokeColor}`;
      if (o.opacity != null) c.style.opacity = o.opacity;
    }
    return { n, c: n.firstElementChild };
  }

  const c = el('div', n, 'content');
  if (o.type === 'line') {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'obj-line-svg');
    const sw = Math.max(1, o.strokeWidth || 2);
    const w = Math.max(1, o.w);
    const h = Math.max(1, o.h);
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    const strokeCol = o.strokeColor || o.color || '#153c36';
    const ln = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    if (o.h < 2 || o.flat) {
      ln.setAttribute('x1', '0'); ln.setAttribute('y1', String(h / 2));
      ln.setAttribute('x2', String(w)); ln.setAttribute('y2', String(h / 2));
    } else if (o.w < 2) {
      ln.setAttribute('x1', String(w / 2)); ln.setAttribute('y1', '0');
      ln.setAttribute('x2', String(w / 2)); ln.setAttribute('y2', String(h));
    } else {
      ln.setAttribute('x1', '0'); ln.setAttribute('y1', '0');
      ln.setAttribute('x2', String(w)); ln.setAttribute('y2', String(h));
    }
    ln.setAttribute('stroke', strokeCol);
    ln.setAttribute('stroke-width', String(sw));
    if (o.strokeDash === 'dashed') ln.setAttribute('stroke-dasharray', `${sw * 4} ${sw * 2}`);
    if (o.strokeDash === 'dotted') ln.setAttribute('stroke-dasharray', `${sw} ${sw * 2}`);
    if (o.headEnd || o.tailEnd) {
      const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
      if (o.headEnd) ln.setAttribute('marker-start', addSvgArrowMarker(defs, o.headEnd, strokeCol, true));
      if (o.tailEnd) ln.setAttribute('marker-end', addSvgArrowMarker(defs, o.tailEnd, strokeCol, false));
      svg.append(defs);
    }
    svg.append(ln);
    c.append(svg);
  } else if (o.type === 'text') {
    renderText(c, o);
    if (o.opacity != null) c.style.opacity = o.opacity;
  } else if (o.type === 'chart') {
    renderChart(c, o);
  } else if (o.type === 'table') {
    renderTable(c, o);
  } else if (o.svgPath) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'obj-shape-svg');
    svg.setAttribute('viewBox', `0 0 ${o.svgPath.w} ${o.svgPath.h}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    const gradUrl = o.grad ? buildSvgGradient(defs, o.grad) : null;
    if (defs.children.length) svg.append(defs);
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', o.svgPath.d);
    path.setAttribute('fill', gradUrl || (o.color && o.color !== 'transparent' ? o.color : 'none'));
    if (o.strokeColor) {
      const sw = Math.max(1, o.strokeWidth || 2);
      path.setAttribute('stroke', o.strokeColor);
      path.setAttribute('stroke-width', String(sw));
      path.setAttribute('vector-effect', 'non-scaling-stroke');
      if (o.strokeDash === 'dashed') path.setAttribute('stroke-dasharray', `${sw * 4} ${sw * 2}`);
      if (o.strokeDash === 'dotted') path.setAttribute('stroke-dasharray', `${sw} ${sw * 2}`);
    }
    svg.append(path);
    c.append(svg);
    c.style.opacity = o.opacity ?? 1;
  } else {
    c.style.backgroundColor = o.color || 'transparent';
    if (o.grad) c.style.backgroundImage = o.grad;
    c.style.opacity = o.opacity ?? 1;
    if (o.clip) c.style.clipPath = o.clip;
    if (o.type === 'ellipse') c.style.borderRadius = '50%';
    else applyShapeRadius(c, o);
    if (o.strokeColor) c.style.border = `${o.strokeWidth || 2}px ${o.strokeDash || 'solid'} ${o.strokeColor}`;
  }

  if (o.link && !o.master) {
    n.title = o.link;
    if (isEdit) el('div', n, 'link-badge').textContent = '🔗';
    else {
      n.style.cursor = 'pointer';
      n.onclick = (e) => {
        e.stopPropagation();
        window.open(o.link, '_blank', 'noopener');
      };
    }
  }
  if (isEdit && tab === 5 && s.animations?.length) {
    const order = s.animations.findIndex((a) => itemMatchesAnim(o, idx, a));
    if (order >= 0) {
      const b = el('div', n, 'anim-badge');
      b.textContent = String(order + 1);
    }
  }
  return { n, c };
}

function paint(root, s, z, edit = false) {
  root.replaceChildren();
  const page = el('div', root, 'page');
  page.style.backgroundColor = s.bg || '#ffffff';
  if (s.bgImage) {
    page.style.backgroundImage = `url("${s.bgImage}")`;
    page.style.backgroundSize = 'cover';
    page.style.backgroundPosition = 'center';
  } else if (s.bgGrad) {
    page.style.backgroundImage = s.bgGrad;
  }
  page.style.transform = 'scale(' + z + ')';

  for (const mo of s.masterItems || []) paintItemNode(page, mo, -1, root.id, false, s);

  s.items.forEach((o, i) => {
    const { n, c } = paintItemNode(page, o, i, root.id, edit, s);
    if (!edit) return;
    if (i === selected) {
      n.classList.add('chosen');
      el('div', n, 'handle');
    }
    n.onpointerdown = (e) => {
      if (c.isContentEditable || e.target.isContentEditable) return;
      closePopovers();
      document.activeElement?.blur();
      e.preventDefault();
      e.stopPropagation();
      if (painter && i !== selected) {
        const src = painter;
        setPainter(null);
        checkpoint();
        applyPainter(o, src);
        selected = i;
        save();
        render();
        return;
      }
      if (i !== selected) {
        page.querySelector('.chosen')?.classList.remove('chosen');
        page.querySelector('.handle')?.remove();
        selected = i;
        n.classList.add('chosen');
        el('div', n, 'handle');
        toolbar();
      }
      const resize = e.target.classList.contains('handle'),
        start = { ...o };
      let moved = false;
      n.setPointerCapture(e.pointerId);
      n.onpointermove = (m) => {
        const dx = (m.clientX - e.clientX) / scale,
          dy = (m.clientY - e.clientY) / scale;
        if (!moved) {
          if (Math.abs(dx) + Math.abs(dy) < 3) return;
          checkpoint();
          moved = true;
        }
        if (resize) {
          o.w = Math.max(15, start.w + dx);
          o.h = Math.max(8, start.h + dy);
        } else {
          o.x = Math.max(-o.w + 20, Math.min(1260, start.x + dx));
          o.y = Math.max(-o.h + 20, Math.min(700, start.y + dy));
        }
        position(n, o);
        if (resize && o.type === 'text') renderText(c, o);
        if (resize && o.type === 'chart') renderChart(c, o);
      };
      n.onpointerup = n.onpointercancel = () => {
        n.onpointermove = null;
        if (moved) {
          save();
          thumbs();
        }
      };
    };
    if (o.type === 'chart') n.ondblclick = () => chartDialog(o);
    // Con trỏ đang bị "bắt" bởi khung đối tượng nên e.target là khung: tìm ô theo toạ độ
    if (o.type === 'table') n.ondblclick = (e) => editTableCell(o, document.elementsFromPoint(e.clientX, e.clientY).find((x) => x.tagName === 'TD' && n.contains(x)));
    if (o.type === 'text') {
      n.ondblclick = () => {
        if (c.isContentEditable) return;
        c.style.display = '';
        c.contentEditable = 'plaintext-only';
        c.focus();
        getSelection().selectAllChildren(c);
        let dirty = false;
        c.oninput = () => {
          if (!dirty) checkpoint();
          dirty = true;
          o.value = c.innerText;
          delete o.paragraphs;
          save();
          thumbs();
        };
        c.onblur = () => {
          c.contentEditable = 'false';
          renderText(c, o);
        };
      };
    }
  });
  if (edit) {
    if (showGrid) el('div', page, 'grid-overlay');
    page.onpointerdown = (e) => {
      if (e.target === page) {
        setPainter(null);
        selected = -1;
        closePopovers();
        render();
      }
    };
  }
  return page;
}

let slideClip = null;

function askModal(title, initial, onConfirm) {
  closePopovers();
  const pop = el('div', document.body, 'sl-pop');
  Object.assign(pop.style, {
    left: '50%', top: '140px', transform: 'translateX(-50%)', minWidth: '280px',
  });
  el('div', pop, 'sl-pop-h').textContent = title;
  const inp = el('input', pop, 'sl-ctx-search');
  inp.value = initial || '';
  inp.style.marginBottom = '8px';
  const row = el('div', pop, 'sl-pop-row');
  const cancel = el('button', row, 'sl-pop-btn');
  cancel.textContent = 'Hủy';
  cancel.onclick = closePopovers;
  const ok = el('button', row, 'sl-pop-btn on');
  ok.textContent = 'Lưu';
  ok.onclick = () => {
    const val = inp.value.trim();
    closePopovers();
    onConfirm(val);
  };
  inp.onkeydown = (e) => {
    if (e.key === 'Enter') ok.click();
    if (e.key === 'Escape') closePopovers();
  };
  inp.focus();
  inp.select();
}

async function slideToPngDataUrl(s) {
  const c = document.createElement('canvas');
  c.width = 1280;
  c.height = 720;
  const ctx = c.getContext('2d');
  ctx.fillStyle = s.bg || '#ffffff';
  ctx.fillRect(0, 0, 1280, 720);

  const loadImg = (src) =>
    new Promise((ok) => {
      const im = new Image();
      im.onload = () => ok(im);
      im.onerror = () => ok(null);
      im.src = src;
    });

  if (s.bgImage) {
    const im = await loadImg(s.bgImage);
    if (im) ctx.drawImage(im, 0, 0, 1280, 720);
  }

  for (const o of [...(s.masterItems || []), ...s.items]) {
    ctx.save();
    ctx.globalAlpha = o.opacity ?? 1;
    if (o.rot) {
      ctx.translate(o.x + o.w / 2, o.y + o.h / 2);
      ctx.rotate((o.rot * Math.PI) / 180);
      ctx.translate(-(o.x + o.w / 2), -(o.y + o.h / 2));
    }
    if (o.type === 'image') {
      const im = await loadImg(o.data);
      if (im) ctx.drawImage(im, o.x, o.y, o.w, o.h);
    } else if (o.type === 'line') {
      ctx.strokeStyle = o.strokeColor || '#153c36';
      ctx.lineWidth = o.strokeWidth || 2;
      ctx.beginPath();
      ctx.moveTo(o.x, o.h < 2 ? o.y + o.h / 2 : o.y);
      ctx.lineTo(o.x + o.w, o.h < 2 ? o.y + o.h / 2 : o.y + o.h);
      ctx.stroke();
    } else if (o.type === 'rect' || o.type === 'ellipse') {
      if (o.color && o.color !== 'transparent') {
        ctx.fillStyle = o.color;
        ctx.beginPath();
        if (o.type === 'ellipse') ctx.ellipse(o.x + o.w / 2, o.y + o.h / 2, o.w / 2, o.h / 2, 0, 0, Math.PI * 2);
        else ctx.rect(o.x, o.y, o.w, o.h);
        ctx.fill();
      }
      if (o.strokeColor) {
        ctx.strokeStyle = o.strokeColor;
        ctx.lineWidth = o.strokeWidth || 2;
        ctx.stroke();
      }
    } else if (o.type === 'text') {
      if (o.fillColor) {
        ctx.fillStyle = o.fillColor;
        ctx.fillRect(o.x, o.y, o.w, o.h);
      }
      const fz = o.size || 24;
      ctx.fillStyle = o.color || '#153c36';
      ctx.font = `${o.italic ? 'italic ' : ''}${o.bold ? 'bold ' : ''}${fz}px ${typeface(o.font)}, Arial, sans-serif`;
      ctx.textBaseline = 'top';
      const lines = (o.value || '').split('\n');
      let ly = o.y + 8;
      for (const line of lines) {
        ctx.fillText(line, o.x + 8, ly, Math.max(20, o.w - 16));
        ly += fz * 1.25;
      }
    }
    ctx.restore();
  }
  return c.toDataURL('image/png');
}

function applyLayoutToSlide(si, kind) {
  const cur = deck.slides[si];
  const texts = cur.items.filter((o) => o.type === 'text').map((o) => o.value).filter(Boolean);
  const next = layout(kind);
  next.bg = cur.bg || next.bg;
  next.notes = cur.notes || '';
  if (cur.section) next.section = cur.section;
  if (cur.hidden) next.hidden = true;
  if (cur.comment) next.comment = cur.comment;
  const slots = next.items.filter((o) => o.type === 'text');
  slots.forEach((slot, k) => {
    if (texts[k]) {
      slot.value = texts[k];
      delete slot.paragraphs;
    }
  });
  change(() => {
    deck.slides[si] = next;
    index = si;
    selected = -1;
  });
}

function openSlideCtxMenu(e, si) {
  e.preventDefault();
  e.stopPropagation();
  closePopovers();
  if (si !== index) go(si);

  const menu = el('div', document.body, 'sl-ctx');
  const search = el('input', menu, 'sl-ctx-search');
  search.placeholder = 'Tìm kiếm trong menu...';
  search.onclick = (ev) => ev.stopPropagation();

  const items = [];
  const addItem = (ico, label, kbd, fn, disabled = false) => {
    const b = el('button', menu, 'sl-ctx-item');
    b.disabled = disabled;
    const iSpan = el('span', b, 'sl-ctx-ico');
    iSpan.textContent = ico;
    const tSpan = el('span', b);
    tSpan.textContent = label;
    if (kbd) {
      const kSpan = el('span', b, 'sl-ctx-key');
      kSpan.textContent = kbd;
    }
    b.onclick = (ev) => {
      ev.stopPropagation();
      closePopovers();
      fn();
    };
    b.dataset.label = label.toLowerCase();
    items.push(b);
    return b;
  };
  const addSep = () => el('div', menu, 'sl-ctx-sep');

  addItem('✂', 'Cắt', 'Ctrl+X', () => {
    slideClip = structuredClone(deck.slides[si]);
    change(() => {
      deck.slides.splice(si, 1);
      if (!deck.slides.length) deck.slides.push(layout(2));
      index = Math.min(si, deck.slides.length - 1);
      selected = -1;
    });
  });
  addItem('⧉', 'Sao chép', 'Ctrl+C', () => {
    slideClip = structuredClone(deck.slides[si]);
  });

  const pasteRow = el('div', menu, 'sl-ctx-paste');
  el('span', pasteRow).textContent = 'Tùy chọn dán:';
  const pKeep = el('button', pasteRow);
  pKeep.textContent = 'Giữ';
  pKeep.title = 'Dán giữ nguyên định dạng';
  pKeep.disabled = !slideClip;
  pKeep.onclick = () => {
    if (!slideClip) return;
    closePopovers();
    const copy = structuredClone(slideClip);
    delete copy.path;
    insert(copy);
  };
  const pImg = el('button', pasteRow);
  pImg.textContent = 'Ảnh';
  pImg.title = 'Dán trang dưới dạng ảnh';
  pImg.disabled = !slideClip;
  pImg.onclick = async () => {
    if (!slideClip) return;
    closePopovers();
    const data = await slideToPngDataUrl(slideClip);
    const ns = layout(2);
    ns.items.push({ type: 'image', x: 0, y: 0, w: 1280, h: 720, data });
    insert(ns);
  };
  addSep();

  addItem('＋', 'Trang mới', 'Ctrl+M', () => insert(layout(1)));
  addItem('❐', 'Nhân đôi trang', 'Ctrl+D', () => {
    const copy = structuredClone(deck.slides[si]);
    delete copy.path;
    insert(copy);
  });
  addItem('🗑', 'Xóa trang', 'Del', () => {
    change(() => {
      deck.slides.splice(si, 1);
      if (!deck.slides.length) deck.slides.push(layout(2));
      index = Math.min(si, deck.slides.length - 1);
      selected = -1;
    });
  });

  const curSlide = deck.slides[si];
  addItem('▤', curSlide.section ? 'Đổi tên phần...' : 'Thêm phần...', '', () => {
    askModal(curSlide.section ? 'Đổi tên phần (để trống để xóa)' : 'Tên phần mới', curSlide.section || 'Phần mới', (val) => {
      change(() => {
        if (val) curSlide.section = val;
        else delete curSlide.section;
      });
    });
  });
  addSep();

  const layWrap = el('div', menu, 'sl-sub-wrap');
  const layBtn = el('button', layWrap, 'sl-ctx-item');
  el('span', layBtn, 'sl-ctx-ico').textContent = '⊞';
  el('span', layBtn).textContent = 'Bố cục';
  el('span', layBtn, 'sl-ctx-key').textContent = '▸';
  layBtn.dataset.label = 'bố cục layout';
  items.push(layWrap);

  const sub = el('div', layWrap, 'sl-ctx-sub');
  for (const l of LAYOUTS) {
    const sb = el('button', sub, 'sl-ctx-item');
    el('span', sb).textContent = l.label;
    sb.onclick = (ev) => {
      ev.stopPropagation();
      closePopovers();
      applyLayoutToSlide(si, l.kind);
    };
  }
  layWrap.onmouseenter = () => {
    const r = layWrap.getBoundingClientRect();
    sub.style.display = 'block';
    const sr = sub.getBoundingClientRect();
    sub.style.left = Math.min(innerWidth - sr.width - 8, r.right + 2) + 'px';
    sub.style.top = Math.max(8, Math.min(innerHeight - sr.height - 8, r.top)) + 'px';
  };
  layWrap.onmouseleave = () => { sub.style.display = 'none'; };

  addItem('↺', 'Đặt lại trang', '', () => applyLayoutToSlide(si, curSlide.layoutKind ?? 1));
  addItem('🎨', 'Định dạng nền...', '', () => { tab = 3; render(); });
  addSep();

  addItem(curSlide.hidden ? '👁' : '🚫', curSlide.hidden ? 'Hiện trang' : 'Ẩn trang', '', () => {
    change(() => { curSlide.hidden = !curSlide.hidden; });
  });
  addItem('💬', curSlide.comment ? 'Sửa nhận xét...' : 'Nhận xét mới...', '', () => {
    askModal('Nhận xét trang chiếu (để trống để xóa)', curSlide.comment || '', (val) => {
      change(() => {
        if (val) curSlide.comment = val;
        else delete curSlide.comment;
      });
    });
  });

  search.oninput = () => {
    const q = search.value.trim().toLowerCase();
    for (const node of items) {
      const txt = node.dataset.label || node.textContent.toLowerCase();
      node.style.display = !q || txt.includes(q) ? '' : 'none';
    }
  };

  const mr = menu.getBoundingClientRect();
  menu.style.left = Math.max(8, Math.min(innerWidth - mr.width - 8, e.clientX)) + 'px';
  menu.style.top = Math.max(8, Math.min(innerHeight - mr.height - 8, e.clientY)) + 'px';
  search.focus();
}

function thumbs() {
  const list = $('list');
  list.replaceChildren();
  deck.slides.forEach((s, i) => {
    if (s.section) {
      const sec = el('div', list, 'sec-hdr');
      el('span', sec).textContent = '▾ ' + s.section;
      sec.title = 'Nhấp để đổi tên / xóa phần';
      sec.onclick = (ev) => {
        ev.stopPropagation();
        askModal('Đổi tên phần (để trống để xóa)', s.section, (val) => {
          change(() => {
            if (val) s.section = val;
            else delete s.section;
          });
        });
      };
    }

    const row = el('div', list, 'thumb' + (s.hidden ? ' hidden-slide' : ''));
    row.dataset.slide = String(i);
    const numCol = el('div', row, 'tnum-col');
    el('span', numCol, 'tnum').textContent = String(i + 1);
    if (s.transition?.type || s.animations?.length) {
      const star = el('span', numCol, 'thumb-anim');
      star.textContent = '★';
      star.title = 'Có chuyển trang / hoạt ảnh';
    }

    const box = el('div', row, i === index ? 'current' : '');
    paint(box, s, box.getBoundingClientRect().width / 1280);
    if (s.comment) {
      const cmt = el('div', row, 'thumb-cmt');
      cmt.textContent = '💬';
      cmt.title = s.comment;
    }

    row.onclick = () => go(i);
    row.oncontextmenu = (e) => openSlideCtxMenu(e, i);
    row.draggable = true;
    row.ondragstart = (e) => e.dataTransfer.setData('application/x-slide', i);
    row.ondragover = (e) => e.preventDefault();
    row.ondrop = (e) => {
      e.preventDefault();
      const a = e.dataTransfer.getData('application/x-slide');
      if (a !== '') {
        change(() => {
          deck.slides.splice(i, 0, ...deck.slides.splice(+a, 1));
          index = i;
          selected = -1;
        });
      }
    };
  });
}

function fit() {
  const d = $('desk');
  scale = viewZoom || Math.max(0.05, Math.min((d.clientWidth - 48) / 1280, (d.clientHeight - 48) / 720));
  const f = $('frame');
  f.style.width = 1280 * scale + 'px';
  f.style.height = 720 * scale + 'px';
  // Phóng to quá khung: cho cuộn và neo góc trên trái để không mất phần bị tràn
  const over = 1280 * scale + 48 > d.clientWidth || 720 * scale + 48 > d.clientHeight;
  d.style.overflow = over ? 'auto' : '';
  d.style.placeItems = over ? 'start' : '';
  f.style.position = over ? 'relative' : '';
  f.style.margin = over ? '24px' : '';
  paint(f, slide(), scale, true);

  d.querySelector('.slide-cmt-badge')?.remove();
  if (slide().comment) {
    const b = el('div', d, 'slide-cmt-badge');
    b.title = 'Nhấp để sửa nhận xét';
    b.innerHTML = '💬 ';
    el('span', b).textContent = slide().comment;
    b.onclick = () => {
      askModal('Nhận xét trang chiếu (để trống để xóa)', slide().comment, (val) => {
        change(() => {
          if (val) slide().comment = val;
          else delete slide().comment;
        });
      });
    };
  }
  if (!$('show').hidden) present(playing);
}

function render() {
  $('title').value = deck.name;
  $('notes').value = slide().notes || '';
  $('count').textContent = 'Trang ' + (index + 1) + ' / ' + deck.slides.length + (slide().hidden ? ' · Đã ẩn' : '');
  thumbs();
  fit();
  toolbar();
}

const icons = {
  Tệp: ['M3 6h18M3 12h18M3 18h18', 'white'],
  'Bài mới': ['M5 3h10l4 4v14H5zM14 3v5h5M9 14h6M12 11v6', '#3874ce'],
  'Mở tệp': ['M3 18V5h7l2 3h8v3M3 19l3-8h16l-3 8z', '#d18a14'],
  'Lưu PPTX': ['M4 3h13l3 3v15H4zM8 3v6h8V3M8 21v-8h8v8', '#346fd3'],
  'Trình chiếu': ['M4 4h16v13H4zM10 8l5 3-5 3zM12 17v4m-4 0h8', 'white'],
  '↶': ['M9 5 3 11l6 6M3 11h11q7 0 7 8', '#425976'],
  '↷': ['M15 5l6 6-6 6m6-6H10q-7 0-7 8', '#425976'],
  '＋ Trang mới': ['M13 5H3v15h18V10M6 10h7M6 14h9M18 2v6M15 5h6', '#db572a'],
  'Nhân đôi trang': ['M8 8h13v12H8zM4 16H3V4h13v1M11 12h7M11 16h4', '#3873ce'],
  'Xóa trang': ['M4 6h16M7 6l1 15h8l1-15M9 6V3h6v3M10 10v7M14 10v7', '#d14a42'],
  'T Hộp chữ': ['M3 6V3h3M18 3h3v3M3 18v3h3M21 18v3h-3M7 10V7h10v3M12 7v10M9 17h6', '#2879c6'],
  'Ảnh từ máy': ['M3 4h18v16H3zM3 17l5-6 4 4 3-3 6 6M17 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0', '#159073'],
  '▭ Chữ nhật': ['M3 5h18v14H3z', '#397bcc'],
  '◯ Hình tròn': ['M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0', '#8657d4'],
  '＋ Trang bìa': ['M2 5h20v14H2zM15 5v14M5 10h7M5 14h4', '#e05c33'],
  '＋ Nội dung': ['M2 5h20v14H2zM5 9h13M5 13h5M5 16h7', '#376ec8'],
  '＋ Trang trắng': ['M2 5h20v14H2z', '#557593'],
  'Đưa lên trên': ['M9 3h12v12H9zM6 9H3v12h12v-3', '#3778ce'],
  'Đưa ra sau': ['M3 9h12v12H3zM9 6V3h12v12h-3', '#8863cc'],
  'Tìm tiếp': ['M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6', '#346dca'],
  'Thay tất cả': ['M4 8h16l-4-4M20 16H4l4 4', '#118878'],
  Trái: ['M3 5h18M3 10h12M3 15h18M3 20h9', '#435673'],
  Giữa: ['M3 5h18M6 10h12M3 15h18M8 20h8', '#435673'],
  Phải: ['M3 5h18M9 10h12M3 15h18M12 20h9', '#435673'],
  '• Danh sách': ['M4 6h1M4 12h1M4 18h1M9 6h12M9 12h12M9 18h12', '#435673'],
  '▶ Xem trước': ['M7 5v14l11-7z', '#15803d'],
  'Ẩn trang': ['M3 3l18 18M10.5 10.5A3 3 0 0 0 13.5 13.5M2 12s4-7 10-7c2.3 0 4.3.9 6 2.2M22 12s-4 7-10 7c-2.3 0-4.3-.9-6-2.2', '#64748b'],
};
icons['Nhân bản'] = icons['Nhân đôi trang'];
Object.assign(icons, {
  'Đều hai bên': ['M3 5h18M3 10h18M3 15h18M3 20h18', '#435673'],
  'Đánh số': ['M4 4v5M3 5l1-1M3 15h2.5L3 19h3M9 6h12M9 12h12M9 18h12', '#435673'],
  'Hình dạng': ['M3 11l5-8 5 8zM14 3h7v7h-7zM17.5 21a4 4 0 1 0 0-8 4 4 0 0 0 0 8M3 14h8v7H3z', '#1b8976'],
  'Đường kẻ': ['M4 20 20 4', '#435673'],
  'Mũi tên': ['M4 20 20 4M11 4h9v9', '#2f6fd0'],
  'Liên kết': ['M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1', '#2563eb'],
  'Ký hiệu': ['M5 20h5v-2.2A7 7 0 1 1 14 17.8V20h5', '#7c4dcc'],
  'Chân trang': ['M3 4h18v16H3zM6 16h7M16 16h2', '#d97706'],
  'Chủ đề': ['M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2s-.5-1.6-.5-2.5S14.3 15 15.5 15H18a3 3 0 0 0 3-3c0-5-4-9-9-9M7.5 11.5h.01M10 7.5h.01M14.5 7.5h.01', '#db2777'],
  'Nền chuyển màu': ['M3 5h18v14H3zM3 19 21 5M3 12l7-7M11 19l10-8', '#0f9488'],
  'Ảnh nền': ['M3 4h18v16H3zM3 17l5-6 4 4 3-3 6 6M17 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0', '#7c4dcc'],
  'Bỏ ảnh nền': ['M3 4h18v16H3zM8 9l8 6M16 9l-8 6', '#64748b'],
  'Nền cho tất cả': ['M4 7h12v12H4zM8 3h12v12', '#2563eb'],
  Bảng: ['M3 4h18v16H3zM3 9.5h18M3 15h18M9 4v16M15 4v16', '#2f6fd0'],
  'Biểu đồ': ['M4 3v18h17M8 17v-5M12.5 17V7M17 17v-8', '#ea580c'],
  'Sửa số liệu': ['M4 3v18h17M8 17v-5M12.5 17V7M17 17v-8', '#ea580c'],
  'Chữ nghệ thuật': ['M5 20 12 4l7 16M7.6 14h8.8M3 22h18', '#db2777'],
  'Chế độ diễn giả': ['M2 4h13v10H2zM17 6h5v4h-5zM17 12h5M17 15h3M8.5 14v4M5 20h7', '#7c4dcc'],
  'Vừa khung': ['M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5M8 8h8v8H8z', '#346dca'],
  'Ghi chú': ['M4 4h16v12H4zM4 20h10M7 8h10M7 12h6', '#d18a14'],
  'Đường lưới': ['M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18', '#557593'],
  '▲ Sớm hơn': ['M12 19V6m-6 6 6-6 6 6', '#15803d'],
  '▼ Muộn hơn': ['M12 5v13m-6-6 6 6 6-6', '#b45309'],
});
// Chuyển trang (transitions) & Hoạt ảnh (animations) effect buttons
Object.assign(icons, {
  Không: ['M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M5.6 5.6l12.8 12.8', '#64748b'],
  'Mờ dần': ['M3 5h18v14H3zM7 5v14M11 5v14M15 5v14', '#0f9488'],
  Đẩy: ['M2 6h9v12H2zM13 6h9v12h-9M15 12h5m-2-2 2 2-2 2', '#2f6fd0'],
  Quét: ['M3 5h18v14H3zM12 5v14M14 9l3 3-3 3', '#7c4dcc'],
  'Vòng tròn': ['M3 5h18v14H3zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0', '#d97706'],
  'Phóng to': ['M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6M10 7v6M7 10h6', '#16a34a'],
  'Tách đôi': ['M3 5h18v14H3zM12 5v14M9 12H6m0 0 1.5-1.5M6 12l1.5 1.5M15 12h3m0 0-1.5-1.5M18 12l-1.5 1.5', '#db2777'],
  'Che phủ': ['M3 5h18v14H3zM9 5h12v14H9z', '#2563eb'],
  'Xuất hiện': ['M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1', '#eab308'],
  'Bay vào': ['M12 21V7m-5 5 5-5 5 5M5 3h14', '#2f6fd0'],
  Nảy: ['M4 20h16M7 16q2-10 5-10t5 10', '#ea580c'],
  'Nhấn mạnh': ['M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6-4.5-4.2 6.1-.7z', '#ca8a04'],
  Xoay: ['M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5', '#7c4dcc'],
  'Bay ra': ['M12 3v14m-5-5 5 5 5-5M5 21h14', '#d14a42'],
  'Biến mất': ['M3 5h18v14H3zM8 9l8 6M16 9l-8 6', '#64748b'],
});
icons['Xóa'] = icons['Xóa trang'];
icons['Xuất PowerPoint'] = icons['Lưu PPTX'];
icons['▷ Từ đầu (F5)'] = [icons['Trình chiếu'][0], '#d64c27'];
icons['▷ Từ trang này'] = [icons['Trình chiếu'][0], '#137f66'];
icons['Áp dụng tất cả'] = ['M4 7h12v12H4zM8 3h12v12', '#2563eb'];
icons['Xóa hiệu ứng'] = icons['Xóa trang'];

function decorate(b, label, large) {
  const icon = icons[label];
  if (!icon) return;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('stroke', icon[1]);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('stroke-width', '1.7');
  path.setAttribute('d', icon[0]);
  svg.append(path);
  if (['Trái', 'Giữa', 'Phải', 'Đều hai bên', '• Danh sách', 'Đánh số'].includes(label)) {
    b.title = label;
    b.setAttribute('aria-label', label);
    b.classList.add('align');
    b.textContent = '';
  } else {
    if (large) b.classList.add('action');
    b.textContent = label
      .replace(/^(＋ |▷ |▭ |◯ |T |▲ |▼ )/, '')
      .replace('↶', 'Hoàn tác')
      .replace('↷', 'Làm lại');
  }
  b.prepend(svg);
}
decorate($('export'), 'Lưu PPTX', false);
decorate($('play'), 'Trình chiếu', false);

for (const nav of [$('tools'), $('tabs')]) {
  nav.addEventListener(
    'wheel',
    (e) => {
      if (nav.scrollWidth > nav.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        nav.scrollLeft += e.deltaY;
      }
    },
    { passive: false },
  );
}

function button(label, fn, parent = $('tools'), active = false) {
  const b = el('button', parent, active ? 'active' : '');
  b.textContent = label;
  if (parent === $('tools') || label === 'Tệp') decorate(b, label, parent === $('tools'));
  if (label === '↶') { b.setAttribute('aria-label', 'Hoàn tác'); b.disabled = !undo.length; }
  if (label === '↷') { b.setAttribute('aria-label', 'Làm lại'); b.disabled = !redo.length; }
  b.onclick = fn;
  return b;
}

const SWATCHES = [
  '#104b40', '#1b8976', '#2563eb', '#dc2626', '#ea580c', '#eab308',
  '#ffffff', '#f1f5f9', '#dcfce7', '#ffedd5', '#dbeafe', '#1e293b',
];

function openAnchorPopover(anchorEl, buildFn) {
  closePopovers();
  const pop = el('div', document.body, 'sl-pop');
  pop.onclick = (e) => e.stopPropagation();
  buildFn(pop);
  const ar = anchorEl.getBoundingClientRect();
  const pr = pop.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(innerWidth - pr.width - 8, ar.left)) + 'px';
  pop.style.top = Math.min(innerHeight - pr.height - 8, ar.bottom + 4) + 'px';
}

function addDrawingColumn(t, o) {
  const col = el('div', t, 'sl-col');
  const fillBtn = el('button', col);
  fillBtn.textContent = '🎨 Tô màu hình ▾';
  fillBtn.disabled = !o || o.type === 'image' || o.type === 'line';
  fillBtn.onclick = (e) => {
    e.stopPropagation();
    openAnchorPopover(fillBtn, (pop) => {
      el('div', pop, 'sl-pop-h').textContent = 'Màu nền hình';
      const grid = el('div', pop, 'sl-swatches');
      for (const hex of SWATCHES) {
        const sw = el('button', grid, 'sl-swatch');
        sw.style.background = hex;
        sw.onclick = () => {
          closePopovers();
          change(() => {
            if (o.type === 'text') o.fillColor = hex;
            else { o.color = hex; delete o.grad; }
          });
        };
      }
      const row = el('div', pop, 'sl-pop-row');
      const none = el('button', row, 'sl-pop-btn');
      none.textContent = 'Không tô màu';
      none.onclick = () => {
        closePopovers();
        change(() => {
          if (o.type === 'text') delete o.fillColor;
          else { o.color = 'transparent'; delete o.grad; }
        });
      };
      const pick = el('input', row);
      pick.type = 'color';
      pick.value = /^#[0-9a-f]{6}$/i.test(o.fillColor || o.color || '') ? (o.fillColor || o.color) : '#1b8976';
      pick.onchange = () => {
        closePopovers();
        change(() => {
          if (o.type === 'text') o.fillColor = pick.value;
          else { o.color = pick.value; delete o.grad; }
        });
      };
    });
  };

  const lineBtn = el('button', col);
  lineBtn.textContent = '✎ Viền hình ▾';
  lineBtn.disabled = !o;
  lineBtn.onclick = (e) => {
    e.stopPropagation();
    openAnchorPopover(lineBtn, (pop) => {
      el('div', pop, 'sl-pop-h').textContent = 'Màu viền';
      const grid = el('div', pop, 'sl-swatches');
      for (const hex of SWATCHES) {
        const sw = el('button', grid, 'sl-swatch');
        sw.style.background = hex;
        sw.onclick = () => {
          closePopovers();
          change(() => { o.strokeColor = hex; if (!o.strokeWidth) o.strokeWidth = 2; });
        };
      }
      el('div', pop, 'sl-pop-h').textContent = 'Độ dày & kiểu viền';
      const wRow = el('div', pop, 'sl-pop-row');
      for (const w of [1, 2, 3, 5]) {
        const wb = el('button', wRow, 'sl-pop-btn' + (o.strokeWidth === w ? ' on' : ''));
        wb.textContent = w + 'px';
        wb.onclick = () => {
          closePopovers();
          change(() => {
            if (!o.strokeColor) o.strokeColor = '#1e293b';
            o.strokeWidth = w;
          });
        };
      }
      const dRow = el('div', pop, 'sl-pop-row');
      for (const [k, lb] of [['solid', 'Liền'], ['dashed', 'Đứt'], ['dotted', 'Chấm']]) {
        const db = el('button', dRow, 'sl-pop-btn' + ((o.strokeDash || 'solid') === k ? ' on' : ''));
        db.textContent = lb;
        db.onclick = () => {
          closePopovers();
          change(() => {
            if (!o.strokeColor) o.strokeColor = '#1e293b';
            o.strokeDash = k;
          });
        };
      }
      if (o.type !== 'line') {
        const r2 = el('div', pop, 'sl-pop-row');
        const noLn = el('button', r2, 'sl-pop-btn');
        noLn.textContent = 'Không viền';
        noLn.onclick = () => {
          closePopovers();
          change(() => { delete o.strokeColor; delete o.strokeWidth; delete o.strokeDash; });
        };
      }
    });
  };

  const effBtn = el('button', col);
  effBtn.textContent = '✦ Hiệu ứng hình ▾';
  effBtn.disabled = !o || o.type === 'line';
  effBtn.onclick = (e) => {
    e.stopPropagation();
    openAnchorPopover(effBtn, (pop) => {
      el('div', pop, 'sl-pop-h').textContent = 'Đổ bóng';
      const sRow = el('div', pop, 'sl-pop-row');
      for (const [k, lb] of [['', 'Không'], ['soft', 'Nhẹ'], ['strong', 'Đậm']]) {
        const sb = el('button', sRow, 'sl-pop-btn' + ((o.shadow || '') === k ? ' on' : ''));
        sb.textContent = lb;
        sb.onclick = () => {
          closePopovers();
          change(() => { if (k) o.shadow = k; else delete o.shadow; });
        };
      }
      el('div', pop, 'sl-pop-h').textContent = 'Phát sáng & bo góc';
      const gRow = el('div', pop, 'sl-pop-row');
      for (const [c, lb] of [['', 'Tắt sáng'], ['#38bdf8', 'Xanh'], ['#f59e0b', 'Vàng']]) {
        const gb = el('button', gRow, 'sl-pop-btn' + ((o.glow || '') === c ? ' on' : ''));
        gb.textContent = lb;
        gb.onclick = () => {
          closePopovers();
          change(() => { if (c) o.glow = c; else delete o.glow; });
        };
      }
      const rRow = el('div', pop, 'sl-pop-row');
      for (const [rad, lb] of [[0, 'Vuông'], [14, 'Bo góc'], [28, 'Bo lớn']]) {
        const rb = el('button', rRow, 'sl-pop-btn' + ((o.radius || 0) === rad ? ' on' : ''));
        rb.textContent = lb;
        rb.onclick = () => {
          closePopovers();
          change(() => { if (rad) o.radius = rad; else delete o.radius; });
        };
      }
    });
  };
}

function normAngle(deg) {
  const d = ((Math.round(Number(deg) * 10) / 10) % 360 + 360) % 360;
  return d;
}

function setRotation(o, deg) {
  const d = normAngle(deg);
  if (d) o.rot = d;
  else delete o.rot;
}

function addArrangeColumn(t, o) {
  const col = el('div', t, 'sl-col');
  const isText = o?.type === 'text';

  const rotBtn = el('button', col);
  rotBtn.textContent = '⟳ Xoay & lật ▾';
  rotBtn.title = 'Xoay, lật và chỉnh góc của hộp chữ, hình, ảnh';
  rotBtn.disabled = !o;
  rotBtn.onclick = (e) => {
    e.stopPropagation();
    openAnchorPopover(rotBtn, (pop) => {
      el('div', pop, 'sl-pop-h').textContent = 'Xoay';
      const rRow = el('div', pop, 'sl-pop-row');
      for (const [lb, d] of [['⟳ Phải 90°', 90], ['⟲ Trái 90°', -90], ['↻ 180°', 180]]) {
        const b = el('button', rRow, 'sl-pop-btn');
        b.textContent = lb;
        b.onclick = () => {
          closePopovers();
          change(() => setRotation(o, (o.rot || 0) + d));
        };
      }

      el('div', pop, 'sl-pop-h').textContent = 'Lật';
      const fRow = el('div', pop, 'sl-pop-row');
      const fh = el('button', fRow, 'sl-pop-btn' + (o.flipH && !isText ? ' on' : ''));
      fh.textContent = '⇋ Lật ngang';
      if (isText) {
        fh.disabled = true;
        fh.title = 'Chữ không bị lật gương (giống PowerPoint). Dùng Xoay hoặc Lật dọc.';
      }
      fh.onclick = () => {
        closePopovers();
        change(() => { if (o.flipH) delete o.flipH; else o.flipH = true; });
      };
      const fv = el('button', fRow, 'sl-pop-btn' + (o.flipV ? ' on' : ''));
      fv.textContent = '⇅ Lật dọc';
      fv.onclick = () => {
        closePopovers();
        change(() => { if (o.flipV) delete o.flipV; else o.flipV = true; });
      };

      el('div', pop, 'sl-pop-h').textContent = 'Góc xoay (độ)';
      const aRow = el('div', pop, 'sl-pop-row');
      const angle = el('input', aRow);
      angle.type = 'number';
      angle.min = '-360';
      angle.max = '360';
      angle.step = '1';
      angle.value = String(o.rot || 0);
      angle.style.width = '72px';
      angle.setAttribute('aria-label', 'Góc xoay (độ)');
      const apply = el('button', aRow, 'sl-pop-btn');
      apply.textContent = 'Áp dụng';
      const applyAngle = () => {
        const v = Number(angle.value);
        if (!Number.isFinite(v)) return;
        closePopovers();
        change(() => setRotation(o, v));
      };
      apply.onclick = applyAngle;
      angle.onkeydown = (ev) => { if (ev.key === 'Enter') applyAngle(); };

      const xRow = el('div', pop, 'sl-pop-row');
      const reset = el('button', xRow, 'sl-pop-btn');
      reset.textContent = 'Bỏ xoay & lật';
      reset.disabled = !o.rot && !o.flipH && !o.flipV;
      reset.onclick = () => {
        closePopovers();
        change(() => { delete o.rot; delete o.flipH; delete o.flipV; });
      };
    });
  };

  const ordBtn = el('button', col);
  ordBtn.textContent = '⊞ Căn & thứ tự ▾';
  ordBtn.title = 'Căn đối tượng theo trang và đổi thứ tự lớp';
  ordBtn.disabled = !o;
  ordBtn.onclick = (e) => {
    e.stopPropagation();
    openAnchorPopover(ordBtn, (pop) => {
      el('div', pop, 'sl-pop-h').textContent = 'Thứ tự lớp';
      const r1 = el('div', pop, 'sl-pop-row');
      for (const [lb, mode] of [['Lên một lớp', 'forward'], ['Xuống một lớp', 'backward'], ['Trên cùng', 'front'], ['Dưới cùng', 'back']]) {
        const b = el('button', r1, 'sl-pop-btn');
        b.textContent = lb;
        b.onclick = () => reorderItem(mode);
      }
      el('div', pop, 'sl-pop-h').textContent = 'Căn theo trang';
      for (const group of [[['⇤ Trái', 'left'], ['↔ Giữa ngang', 'center'], ['⇥ Phải', 'right']], [['⤒ Trên', 'top'], ['↕ Giữa dọc', 'middle'], ['⤓ Dưới', 'bottom']]]) {
        const r = el('div', pop, 'sl-pop-row');
        for (const [lb, how] of group) {
          const b = el('button', r, 'sl-pop-btn');
          b.textContent = lb;
          b.onclick = () => change(() => alignItem(o, how));
        }
      }
    });
  };

  const quick = el('div', col, 'sl-pop-row');
  for (const [lb, title, fn] of [
    ['⟲', 'Xoay trái 90°', () => setRotation(o, (o.rot || 0) - 90)],
    ['⟳', 'Xoay phải 90°', () => setRotation(o, (o.rot || 0) + 90)],
    ['⇋', 'Lật ngang', () => { if (o.flipH) delete o.flipH; else o.flipH = true; }],
    ['⇅', 'Lật dọc', () => { if (o.flipV) delete o.flipV; else o.flipV = true; }],
  ]) {
    const b = el('button', quick);
    b.textContent = lb;
    b.title = title;
    b.setAttribute('aria-label', title);
    b.disabled = !o || (isText && lb === '⇋');
    b.onclick = () => change(fn);
  }
}

// ───────── Các nút bổ sung (đối chiếu ONLYOFFICE): hình dạng, chủ đề, nền, chân trang, căn chỉnh, định dạng chữ ─────────
function makeShape(id, color) {
  const def = SHAPES.find((x) => x.id === id) || SHAPES[0];
  const fill = color || themeOf().fill;
  if (def.id === 'line' || def.id === 'arrow') {
    return { type: 'line', x: 440, y: 350, w: 400, h: 20, flat: true, strokeColor: color || themeOf().text, strokeWidth: 3, ...(def.id === 'arrow' ? { tailEnd: 'triangle' } : {}) };
  }
  if (def.id === 'rect') return shape('rect', 500, 270, 280, 180, fill);
  if (def.id === 'roundRect') return { ...shape('rect', 500, 270, 280, 180, fill), radius: 28 };
  if (def.id === 'ellipse') return shape('ellipse', 530, 250, 220, 220, color || themeOf().fill2);
  const wide = /Arrow|chevron|Callout|parallelogram|trapezoid/.test(def.id);
  return { ...shape('rect', wide ? 480 : 520, wide ? 270 : 240, wide ? 320 : 240, wide ? 180 : 240, fill), geom: def.id, svgPath: { w: 100, h: 100, d: def.d } };
}

function shapeIcon(def, size = 22) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '-6 -6 112 112');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', def.d);
  path.setAttribute('fill', def.open ? 'none' : '#cfe6df');
  path.setAttribute('stroke', '#1b6f5f');
  path.setAttribute('stroke-width', '7');
  path.setAttribute('stroke-linejoin', 'round');
  path.setAttribute('stroke-linecap', 'round');
  svg.append(path);
  return svg;
}

function shapesButton(t) {
  const b = button('Hình dạng', () => {}, t);
  b.title = 'Thư viện hình: tam giác, mũi tên, ngôi sao, khung chú thích…';
  b.onclick = (e) => {
    e.stopPropagation();
    openAnchorPopover(b, (pop) => {
      el('div', pop, 'sl-pop-h').textContent = 'Chọn hình để chèn vào trang';
      const grid = el('div', pop, 'sl-shape-grid');
      for (const def of SHAPES) {
        const sb = el('button', grid);
        sb.title = def.label;
        sb.setAttribute('aria-label', def.label);
        sb.append(shapeIcon(def));
        sb.onclick = () => { closePopovers(); add(makeShape(def.id)); };
      }
    });
  };
  return b;
}

function reorderItem(mode) {
  const items = slide().items, o = item();
  if (!o) return;
  change(() => {
    const before = [...items], i = selected;
    items.splice(i, 1);
    const j = mode === 'front' ? items.length : mode === 'back' ? 0 : mode === 'forward' ? Math.min(items.length, i + 1) : Math.max(0, i - 1);
    items.splice(j, 0, o);
    selected = j;
    // Hoạt ảnh gắn theo vị trí đối tượng: đổi theo vị trí mới
    for (const a of slide().animations || []) {
      if (!a.spid && a.itemIdx != null && before[a.itemIdx]) a.itemIdx = items.indexOf(before[a.itemIdx]);
    }
  });
}

function alignItem(o, how) {
  if (how === 'left') o.x = 0;
  if (how === 'center') o.x = (1280 - o.w) / 2;
  if (how === 'right') o.x = 1280 - o.w;
  if (how === 'top') o.y = 0;
  if (how === 'middle') o.y = (720 - o.h) / 2;
  if (how === 'bottom') o.y = 720 - o.h;
}

function numbering(o) {
  const lines = o.value.split('\n').map((x) => x.replace(/^• /, '')),
    on = lines.every((x) => !x || /^\d+\. /.test(x));
  let n = 0;
  change(() => {
    o.value = lines.map((x) => (!x ? x : on ? x.replace(/^\d+\. /, '') : ++n + '. ' + x)).join('\n');
    delete o.paragraphs;
  });
}

function changeCase(o, mode) {
  const fn = CASES[mode];
  change(() => {
    o.value = fn(o.value);
    for (const para of o.paragraphs || []) for (const r of para.runs) r.value = fn(r.value);
  });
}

function stepFontSize(o, dir) {
  const k = slide().pt || 4 / 3, pt = o.size / k;
  const next = Math.max(6, Math.min(400, Math.round(pt) + dir * (pt >= 48 ? 8 : pt >= 24 ? 4 : 2)));
  const f = next / pt;
  change(() => {
    o.size *= f;
    for (const para of o.paragraphs || []) for (const r of para.runs) if (r.size) r.size *= f;
  });
}

function clearFormat(o) {
  const th = themeOf();
  change(() => {
    for (const obj of [o, ...(o.paragraphs || []).flatMap((para) => para.runs)]) {
      for (const k of ['bold', 'italic', 'underline', 'strike', 'highlight', 'art']) delete obj[k];
      obj.color = th.text;
      obj.font = th.font;
    }
    for (const k of ['align', 'line', 'anchor', 'fillColor', 'strokeColor', 'strokeWidth', 'strokeDash', 'shadow', 'glow', 'radius']) delete o[k];
    for (const para of o.paragraphs || []) { para.align = 'left'; delete para.line; }
  });
}

function setLineSpacing(o, v) {
  change(() => {
    if (v) o.line = v; else delete o.line;
    for (const para of o.paragraphs || []) { if (v) para.line = v; else delete para.line; }
  });
}

function editLink(o) {
  if (!o) return;
  askModal('Liên kết web hoặc email (để trống để gỡ)', o.link || '', (val) => {
    const url = normalizeLink(val);
    if (val && !url) { alert('Liên kết không hợp lệ. Chỉ nhận địa chỉ web (http, https), email hoặc số điện thoại (tel:).'); return; }
    change(() => { if (url) o.link = url; else delete o.link; });
  });
}

function insertSymbol(ch) {
  const o = item();
  if (o?.type === 'text') {
    change(() => {
      o.value += ch;
      const r = o.paragraphs?.at(-1)?.runs.at(-1);
      if (r) r.value += ch; else delete o.paragraphs;
    });
  } else {
    const t = text(ch, 600, 310, 90, 90, 64, themeOf().text);
    t.align = 'center';
    add(t);
  }
}

function symbolButton(b) {
  b.title = 'Chèn ký hiệu vào cuối hộp chữ đang chọn (hoặc tạo hộp chữ mới)';
  b.onclick = (e) => {
    e.stopPropagation();
    openAnchorPopover(b, (pop) => {
      el('div', pop, 'sl-pop-h').textContent = 'Ký hiệu';
      const grid = el('div', pop, 'sl-sym-grid');
      for (const ch of SYMBOLS) {
        const sb = el('button', grid);
        sb.textContent = ch;
        sb.onclick = () => insertSymbol(ch);
      }
    });
  };
  return b;
}

const PAINT_TEXT = ['font', 'size', 'bold', 'italic', 'underline', 'strike', 'color', 'align', 'line', 'anchor', 'fillColor', 'art'];
const PAINT_BOX = ['strokeColor', 'strokeWidth', 'strokeDash', 'shadow', 'glow', 'opacity'];
const PAINT_SHAPE = ['color', 'grad', 'radius'];
const paintKind = (o) => (o.type === 'text' ? 'text' : o.type === 'image' ? 'image' : o.type === 'line' ? 'line' : o.type === 'chart' || o.type === 'table' ? o.type : 'shape');

function setPainter(o) {
  painter = o ? { kind: paintKind(o), style: structuredClone(Object.fromEntries([...PAINT_TEXT, ...PAINT_BOX, ...PAINT_SHAPE].map((k) => [k, o[k]]))) } : null;
  document.body.classList.toggle('painting', !!painter);
}

function applyPainter(o, src) {
  const kind = paintKind(o);
  const keys = [...PAINT_BOX, ...(src.kind === 'text' && kind === 'text' ? PAINT_TEXT : []), ...(src.kind === 'shape' && kind === 'shape' ? PAINT_SHAPE : [])];
  for (const k of keys) {
    if (src.style[k] === undefined) delete o[k];
    else o[k] = src.style[k];
  }
  if (kind === 'text' && src.kind === 'text') {
    for (const para of o.paragraphs || []) {
      para.align = o.align || 'left';
      if (o.line) para.line = o.line; else delete para.line;
      for (const r of para.runs) for (const k of ['font', 'size', 'bold', 'italic', 'underline', 'strike', 'color']) {
        if (src.style[k] === undefined) delete r[k];
        else r[k] = src.style[k];
      }
    }
  }
}

function addTextColumn(t, o) {
  const col = el('div', t, 'sl-col');
  const styleBtn = el('button', col);
  styleBtn.textContent = 'Aa Kiểu chữ ▾';
  styleBtn.title = 'Tăng giảm cỡ chữ, đổi chữ hoa/thường, xóa định dạng';
  styleBtn.onclick = (e) => {
    e.stopPropagation();
    openAnchorPopover(styleBtn, (pop) => {
      el('div', pop, 'sl-pop-h').textContent = 'Cỡ chữ';
      const r1 = el('div', pop, 'sl-pop-row');
      for (const [lb, d] of [['A▲ Tăng cỡ chữ', 1], ['A▼ Giảm cỡ chữ', -1]]) {
        const b = el('button', r1, 'sl-pop-btn');
        b.textContent = lb;
        b.onclick = () => stepFontSize(o, d);
      }
      el('div', pop, 'sl-pop-h').textContent = 'Chữ hoa / chữ thường';
      const r2 = el('div', pop, 'sl-pop-row');
      for (const [lb, mode] of [['CHỮ HOA', 'upper'], ['chữ thường', 'lower'], ['Hoa Đầu Từ', 'title'], ['Hoa đầu câu', 'sentence']]) {
        const b = el('button', r2, 'sl-pop-btn');
        b.textContent = lb;
        b.onclick = () => changeCase(o, mode);
      }
      el('div', pop, 'sl-pop-h').textContent = 'Chữ nghệ thuật';
      const ra = el('div', pop, 'sl-art-row');
      for (const art of [{ id: '', label: 'Không' }, ...ARTS]) {
        const b = el('button', ra, (o.art || '') === art.id ? 'on' : '');
        b.title = art.label;
        const a = el('span', b);
        a.textContent = 'A';
        applyArt(a, { art: art.id, color: '#1b8976', size: 22 });
        b.onclick = () => change(() => { if (art.id) o.art = art.id; else delete o.art; });
      }
      const r3 = el('div', pop, 'sl-pop-row');
      const clr = el('button', r3, 'sl-pop-btn');
      clr.textContent = '⌫ Xóa định dạng';
      clr.title = 'Bỏ đậm, nghiêng, gạch, màu, viền, nền và căn lề của hộp chữ';
      clr.onclick = () => clearFormat(o);
    });
  };

  const paraBtn = el('button', col);
  paraBtn.textContent = '¶ Đoạn văn ▾';
  paraBtn.title = 'Căn chữ theo chiều dọc và giãn dòng';
  paraBtn.onclick = (e) => {
    e.stopPropagation();
    openAnchorPopover(paraBtn, (pop) => {
      el('div', pop, 'sl-pop-h').textContent = 'Căn chữ theo chiều dọc';
      const r1 = el('div', pop, 'sl-pop-row');
      const cur = o.anchor === 'ctr' || o.anchor === 'b' ? o.anchor : 't';
      for (const [lb, a] of [['⤒ Trên', 't'], ['↕ Giữa', 'ctr'], ['⤓ Dưới', 'b']]) {
        const b = el('button', r1, 'sl-pop-btn' + (cur === a ? ' on' : ''));
        b.textContent = lb;
        b.onclick = () => change(() => { if (a === 't' && !o.imported) delete o.anchor; else o.anchor = a; });
      }
      el('div', pop, 'sl-pop-h').textContent = 'Giãn dòng';
      const r2 = el('div', pop, 'sl-pop-row');
      for (const [lb, v] of [['Mặc định', 0], ['1.0', 1], ['1.5', 1.5], ['2.0', 2], ['2.5', 2.5]]) {
        const b = el('button', r2, 'sl-pop-btn' + ((o.line || 0) === v ? ' on' : ''));
        b.textContent = lb;
        b.onclick = () => setLineSpacing(o, v);
      }
    });
  };

  const symBtn = el('button', col);
  symBtn.textContent = 'Ω Ký hiệu ▾';
  symbolButton(symBtn);
}

function addFormatColumn(t, o) {
  const col = el('div', t, 'sl-col');
  const pb = el('button', col, painter ? 'active' : '');
  pb.textContent = '🖌 Chép định dạng';
  pb.title = 'Chép định dạng của đối tượng này: nhấn nút, rồi nhấp vào đối tượng cần áp dụng (Esc để hủy)';
  pb.onclick = () => { setPainter(painter ? null : o); toolbar(); };
  const lb = el('button', col, o.link ? 'active' : '');
  lb.textContent = '🔗 Liên kết…';
  lb.title = o.link ? 'Đang gắn: ' + o.link : 'Gắn liên kết web hoặc email cho đối tượng này';
  lb.onclick = () => editLink(o);
}

// Số trang, ngày tháng, chân trang: là hộp chữ thường có `role`, số trang tự cập nhật khi đổi thứ tự trang
const FIELD_BOX = { date: [60, 668, 300, 32, 'left'], footer: [380, 668, 520, 32, 'center'], sldNum: [1020, 668, 200, 32, 'right'] };
function footerState(s) {
  const g = (r) => s.items.find((o) => o.role === r);
  return { num: !!g('sldNum'), date: !!g('date'), text: g('footer')?.value || '' };
}
function setFooter(s, si, st) {
  const th = themeOf();
  s.items = s.items.filter((o) => !FIELD_BOX[o.role]);
  const mk = (role, value) => {
    const [x, y, w, h, align] = FIELD_BOX[role];
    const o = text(value, x, y, w, h, 18 * ((s.pt || 4 / 3) / (4 / 3)), th.muted);
    Object.assign(o, { align, role, anchor: 'ctr' });
    if (th.font !== 'Arial') o.font = th.font;
    s.items.push(o);
  };
  if (st.date) mk('date', new Date().toLocaleDateString('vi-VN'));
  if (st.text) mk('footer', st.text);
  if (st.num) mk('sldNum', String(si + 1));
}

function footerButton(b) {
  b.title = 'Thêm số trang, ngày tháng và dòng chân trang';
  b.onclick = (e) => {
    e.stopPropagation();
    openAnchorPopover(b, (pop) => {
      const st = footerState(slide());
      el('div', pop, 'sl-pop-h').textContent = 'Chân trang';
      const chk = (label, on) => {
        const lab = el('label', pop, 'sl-check');
        const c = el('input', lab);
        c.type = 'checkbox';
        c.checked = on;
        lab.append(' ' + label);
        return c;
      };
      const num = chk('Số trang (góc dưới phải)', st.num);
      const date = chk('Ngày tháng (góc dưới trái)', st.date);
      const inp = el('input', pop, 'sl-ctx-search');
      inp.placeholder = 'Dòng chân trang (để trống nếu không cần)';
      inp.value = st.text;
      inp.style.margin = '6px 0 8px';
      const row = el('div', pop, 'sl-pop-row');
      const apply = (all) => {
        const v = { num: num.checked, date: date.checked, text: inp.value.trim() };
        change(() => {
          if (all) deck.slides.forEach((s, i) => setFooter(s, i, v));
          else setFooter(slide(), index, v);
          selected = -1;
        });
      };
      const one = el('button', row, 'sl-pop-btn');
      one.textContent = 'Áp dụng';
      one.onclick = () => apply(false);
      const all = el('button', row, 'sl-pop-btn on');
      all.textContent = 'Áp dụng cho tất cả';
      all.onclick = () => apply(true);
    });
  };
  return b;
}

function applyTheme(id) {
  const from = themeOf(), to = themeById(id);
  change(() => {
    for (const s of deck.slides) retheme(s, from, to);
    if (to.id === 'default') delete deck.theme;
    else deck.theme = to.id;
  });
}

function themeButton(b) {
  b.title = 'Đổi bộ màu và phông chữ cho cả bài';
  b.onclick = (e) => {
    e.stopPropagation();
    openAnchorPopover(b, (pop) => {
      el('div', pop, 'sl-pop-h').textContent = 'Chủ đề (áp dụng cho cả bài)';
      const grid = el('div', pop, 'sl-theme-grid');
      for (const th of THEMES) {
        const card = el('button', grid, 'sl-theme' + (themeOf() === th ? ' on' : ''));
        const pv = el('div', card, 'sl-theme-pv');
        pv.style.background = th.bg;
        const aa = el('b', pv);
        aa.textContent = 'Aa';
        aa.style.color = th.dark;
        aa.style.fontFamily = `"${th.font}", Arial, sans-serif`;
        const dots = el('span', pv);
        for (const k of ['accent', 'a1', 'fill', 'fill2']) el('i', dots).style.background = th[k];
        el('span', card, 'sl-theme-name').textContent = th.label;
        card.onclick = () => applyTheme(th.id);
      }
    });
  };
  return b;
}

function setGradient(from, to, angle) {
  change(() => {
    const s = slide();
    s.bg = from;
    s.bgGrad = gradCss(from, to, angle);
    delete s.bgImage;
  });
}

function gradientButton(b) {
  b.title = 'Nền chuyển dần giữa hai màu';
  b.onclick = (e) => {
    e.stopPropagation();
    openAnchorPopover(b, (pop) => {
      el('div', pop, 'sl-pop-h').textContent = 'Mẫu có sẵn';
      const grid = el('div', pop, 'sl-swatches');
      for (const [a, z] of GRADS) {
        const sw = el('button', grid, 'sl-swatch');
        sw.style.background = gradCss(a, z);
        sw.title = `${a} → ${z}`;
        sw.onclick = () => setGradient(a, z, 135);
      }
      el('div', pop, 'sl-pop-h').textContent = 'Tự chọn';
      const row = el('div', pop, 'sl-pop-row');
      const c1 = el('input', row), c2 = el('input', row);
      c1.type = c2.type = 'color';
      c1.value = /^#[0-9a-f]{6}$/i.test(slide().bg || '') ? slide().bg : '#ffffff';
      c2.value = themeOf().a1;
      c1.title = 'Màu đầu';
      c2.title = 'Màu cuối';
      const dir = el('select', row);
      for (const [lb, v] of [['Chéo ↘', 135], ['Trái → phải', 90], ['Trên ↓ dưới', 180], ['Chéo ↗', 45]]) dir.add(new Option(lb, v));
      const ok = el('button', row, 'sl-pop-btn on');
      ok.textContent = 'Áp dụng';
      ok.onclick = () => setGradient(c1.value, c2.value, Number(dir.value));
    });
  };
  return b;
}

function pickBackgroundImage() {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'image/png,image/jpeg,image/webp';
  inp.onchange = () => {
    const f = inp.files[0];
    if (!f || !/^image\/(png|jpeg|webp)$/i.test(f.type)) return;
    const reader = new FileReader();
    reader.onload = async () => {
      // Thu nhỏ ảnh lớn về tối đa 1920px và lưu JPEG để tệp trình chiếu không phình to
      const img = new Image();
      img.src = reader.result;
      await img.decode();
      const k = Math.min(1, 1920 / img.width, 1920 / img.height);
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.width * k);
      cv.height = Math.round(img.height * k);
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
      const data = cv.toDataURL('image/jpeg', 0.88);
      change(() => { slide().bgImage = data; delete slide().bgGrad; });
    };
    reader.readAsDataURL(f);
  };
  inp.click();
}

// ───────── Đợt 2: Biểu đồ, Bảng, Chữ nghệ thuật, Chế độ diễn giả ─────────
function renderChart(c, o) {
  const dark = /^#[0-9a-f]{6}$/i.test(slide().bg || '') && parseInt(slide().bg.slice(1, 3), 16) * 0.3 + parseInt(slide().bg.slice(3, 5), 16) * 0.59 + parseInt(slide().bg.slice(5, 7), 16) * 0.11 < 110;
  c.innerHTML = chartSvg(o.chart || {}, { w: Math.max(120, o.w), h: Math.max(90, o.h), text: o.textColor || (dark && !slide().bgImage ? '#e5e7eb' : '#1f2937') });
  const svg = c.firstElementChild;
  if (svg) Object.assign(svg.style, { width: '100%', height: '100%', display: 'block', pointerEvents: 'none' });
  c.style.opacity = o.opacity ?? 1;
}

function chartDialog(o) {
  closePopovers();
  const cur = o?.chart || {
    type: 'column', title: 'Doanh thu theo quý',
    categories: ['Quý 1', 'Quý 2', 'Quý 3', 'Quý 4'],
    series: [{ name: 'Năm nay', values: [120, 150, 135, 180] }, { name: 'Năm trước', values: [100, 125, 140, 150] }],
  };
  let type = cur.type || 'column';
  const pop = el('div', document.body, 'sl-pop sl-dialog');
  el('div', pop, 'sl-pop-h').textContent = o ? 'Sửa biểu đồ' : 'Chèn biểu đồ';
  const types = el('div', pop, 'sl-pop-row');
  const title = el('input', pop, 'sl-ctx-search');
  title.placeholder = 'Tiêu đề biểu đồ (có thể để trống)';
  title.value = cur.title || '';
  title.style.margin = '8px 0 6px';
  el('div', pop, 'sl-pop-h').textContent = 'Số liệu: hàng đầu là tên chuỗi, cột đầu là tên mục, cách nhau bằng phím Tab hoặc dấu chấm phẩy. Có thể dán từ Excel.';
  const ta = el('textarea', pop, 'sl-chart-data');
  ta.value = chartToText(cur);
  ta.spellcheck = false;
  const pv = el('div', pop, 'sl-chart-pv');
  const data = () => ({ ...parseChartText(ta.value), type, title: title.value.trim() });
  const refresh = () => {
    pv.innerHTML = chartSvg(data(), { w: 420, h: 230 });
    [...types.children].forEach((b) => b.classList.toggle('on', b.dataset.k === type));
  };
  for (const ct of CHART_TYPES) {
    const b = el('button', types, 'sl-pop-btn');
    b.textContent = ct.label;
    b.dataset.k = ct.id;
    b.onclick = () => { type = ct.id; refresh(); };
  }
  ta.oninput = title.oninput = refresh;
  ta.onkeydown = (e) => {
    if (e.key === 'Tab') { e.preventDefault(); ta.setRangeText('\t', ta.selectionStart, ta.selectionEnd, 'end'); refresh(); }
  };
  const row = el('div', pop, 'sl-pop-row');
  row.style.justifyContent = 'flex-end';
  const cancel = el('button', row, 'sl-pop-btn');
  cancel.textContent = 'Hủy';
  cancel.style.flex = 'none';
  cancel.onclick = closePopovers;
  const ok = el('button', row, 'sl-pop-btn on');
  ok.textContent = o ? 'Cập nhật' : 'Chèn';
  ok.style.flex = 'none';
  ok.onclick = () => {
    const d = data();
    if (!d.series.length || !d.categories.length) { alert('Hãy nhập ít nhất một hàng số liệu.'); return; }
    closePopovers();
    if (o) change(() => { o.chart = d; });
    else add({ type: 'chart', x: 290, y: 170, w: 700, h: 420, chart: d });
  };
  refresh();
}

const tableText = (o) => o.textColor || '#1f2937';
function renderTable(c, o) {
  c.replaceChildren();
  const tb = el('table', c, 'sl-table');
  const accent = /^#[0-9a-f]{6}$/i.test(o.color || '') ? o.color : '#1b8976';
  tb.style.fontSize = (o.size || 20) + 'px';
  tb.style.color = tableText(o);
  tb.style.fontFamily = `"${typeface(o.font).replace(/["\\]/g, '')}", Arial, sans-serif`;
  tb.style.setProperty('--tb-line', tint(accent, 0.45));
  (o.rows || []).forEach((r, i) => {
    const tr = el('tr', tb);
    tr.style.height = 100 / o.rows.length + '%';
    const head = o.head !== false && i === 0;
    r.forEach((v, j) => {
      const td = el('td', tr);
      td.textContent = v;
      td.dataset.r = String(i);
      td.dataset.c = String(j);
      if (head) Object.assign(td.style, { background: accent, color: '#ffffff', fontWeight: 'bold' });
      else td.style.background = (i - (o.head !== false ? 1 : 0)) % 2 === 1 ? tint(accent, 0.14) : '#ffffff';
    });
  });
  c.style.opacity = o.opacity ?? 1;
}

function editTableCell(o, td) {
  if (!td || td.isContentEditable) return;
  const r = Number(td.dataset.r), col = Number(td.dataset.c);
  td.contentEditable = 'plaintext-only';
  td.focus();
  getSelection().selectAllChildren(td);
  let dirty = false;
  td.oninput = () => {
    if (!dirty) checkpoint();
    dirty = true;
    o.rows[r][col] = td.innerText.replace(/\n$/, '');
    save();
  };
  td.onblur = () => {
    td.contentEditable = 'false';
    if (dirty) thumbs();
  };
  td.onkeydown = (e) => {
    if (e.key !== 'Tab' && !(e.key === 'Enter' && !e.shiftKey)) return;
    e.preventDefault();
    const cells = [...td.closest('table').querySelectorAll('td')];
    const step = e.key === 'Enter' ? o.rows[0].length : e.shiftKey ? -1 : 1;
    const next = cells[cells.indexOf(td) + step];
    td.blur();
    if (next) editTableCell(o, next);
  };
}

function makeTable(rows, cols) {
  const th = themeOf();
  const data = Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => (i === 0 ? `Cột ${j + 1}` : '')));
  const w = Math.min(1120, Math.max(360, cols * 190)), h = Math.min(560, rows * 54);
  return { type: 'table', x: (1280 - w) / 2, y: Math.max(150, (720 - h) / 2), w, h, rows: data, head: true, color: th.fill, size: 20, ...(th.font !== 'Arial' ? { font: th.font } : {}) };
}

function tableButton(b) {
  b.title = 'Chèn bảng: rê chuột chọn số hàng và số cột';
  b.onclick = (e) => {
    e.stopPropagation();
    openAnchorPopover(b, (pop) => {
      const cap = el('div', pop, 'sl-pop-h');
      cap.textContent = 'Chọn kích thước bảng';
      const grid = el('div', pop, 'sl-tbl-pick');
      const cells = [];
      for (let r = 1; r <= 6; r++) for (let c = 1; c <= 8; c++) {
        const d = el('button', grid);
        d.dataset.r = String(r);
        d.dataset.c = String(c);
        d.setAttribute('aria-label', `${r} hàng × ${c} cột`);
        cells.push(d);
        d.onmouseenter = d.onfocus = () => {
          cap.textContent = `${r} hàng × ${c} cột`;
          for (const x of cells) x.classList.toggle('on', Number(x.dataset.r) <= r && Number(x.dataset.c) <= c);
        };
        d.onclick = () => { closePopovers(); add(makeTable(r, c)); };
      }
    });
  };
  return b;
}

function addTableColumn(t, o) {
  const col = el('div', t, 'sl-col');
  const rc = el('button', col);
  rc.textContent = '▦ Hàng & cột ▾';
  rc.title = 'Thêm, xóa hàng hoặc cột của bảng';
  rc.onclick = (e) => {
    e.stopPropagation();
    openAnchorPopover(rc, (pop) => {
      const w = o.rows[0]?.length || 1, h = o.rows.length;
      el('div', pop, 'sl-pop-h').textContent = `Bảng ${h} hàng × ${w} cột`;
      const ops = [
        ['＋ Thêm hàng cuối', () => { o.rows.push(Array(w).fill('')); o.h += o.h / h; }, false],
        ['＋ Thêm cột cuối', () => { o.rows.forEach((r, i) => r.push(i === 0 && o.head !== false ? `Cột ${w + 1}` : '')); o.w = Math.min(1280, o.w + o.w / w); }, false],
        ['－ Xóa hàng cuối', () => { o.rows.pop(); o.h -= o.h / h; }, h <= 1],
        ['－ Xóa cột cuối', () => { o.rows.forEach((r) => r.pop()); o.w -= o.w / w; }, w <= 1],
      ];
      for (let i = 0; i < ops.length; i += 2) {
        const r = el('div', pop, 'sl-pop-row');
        for (const [lb, fn, off] of ops.slice(i, i + 2)) {
          const b = el('button', r, 'sl-pop-btn');
          b.textContent = lb;
          b.disabled = off;
          b.onclick = () => change(fn);
        }
      }
      const r3 = el('div', pop, 'sl-pop-row');
      const hd = el('button', r3, 'sl-pop-btn' + (o.head !== false ? ' on' : ''));
      hd.textContent = 'Hàng tiêu đề';
      hd.onclick = () => change(() => { o.head = o.head === false; });
    });
  };
  const fs = el('div', col, 'sl-pop-row');
  for (const [lb, title, d] of [['A▲', 'Tăng cỡ chữ của bảng', 2], ['A▼', 'Giảm cỡ chữ của bảng', -2]]) {
    const b = el('button', fs);
    b.textContent = lb;
    b.title = title;
    b.onclick = () => change(() => { o.size = Math.max(8, Math.min(72, (o.size || 20) + d)); });
  }
}

function artButton(b) {
  b.title = 'Chèn chữ nghệ thuật: chữ viền, đổ bóng, chuyển màu, phát sáng, nổi khối';
  b.onclick = (e) => {
    e.stopPropagation();
    openAnchorPopover(b, (pop) => {
      el('div', pop, 'sl-pop-h').textContent = 'Chọn kiểu chữ nghệ thuật';
      const row = el('div', pop, 'sl-art-row big');
      for (const art of ARTS) {
        const ab = el('button', row);
        ab.title = art.label;
        const a = el('span', ab);
        a.textContent = 'A';
        applyArt(a, { art: art.id, color: themeOf().fill, size: 34 });
        ab.onclick = () => {
          closePopovers();
          const th = themeOf(), o = text('Chữ nghệ thuật', 240, 290, 800, 140, 96, th.fill, true);
          Object.assign(o, { art: art.id, align: 'center', anchor: 'ctr' });
          if (th.font !== 'Arial') o.font = th.font;
          tab = 1;
          add(o);
        };
      }
    });
  };
  return b;
}

function addEditingColumn(t) {
  const col = el('div', t, 'sl-col');
  const fBtn = el('button', col);
  fBtn.textContent = '🔍 Tìm kiếm';
  fBtn.onclick = () => { tab = 8; toolbar(); };

  const rBtn = el('button', col);
  rBtn.textContent = '⇄ Thay thế';
  rBtn.onclick = () => { tab = 8; toolbar(); $('tools').querySelectorAll('input')[1]?.focus(); };

  const sBtn = el('button', col);
  sBtn.textContent = '↖ Chọn ▾';
  sBtn.onclick = (e) => {
    e.stopPropagation();
    openAnchorPopover(sBtn, (pop) => {
      el('div', pop, 'sl-pop-h').textContent = `Đối tượng trên trang (${slide().items.length})`;
      const row = el('div', pop, 'sl-pop-row');
      const clr = el('button', row, 'sl-pop-btn');
      clr.textContent = 'Bỏ chọn';
      clr.onclick = () => { closePopovers(); selected = -1; render(); };
      const top = el('button', row, 'sl-pop-btn');
      top.textContent = 'Lớp trên cùng';
      top.disabled = !slide().items.length;
      top.onclick = () => { closePopovers(); selected = slide().items.length - 1; render(); };

      const typeNames = { image: 'Ảnh', rect: 'Hình chữ nhật', ellipse: 'Hình tròn', line: 'Đường kẻ' };
      slide().items.forEach((it, idx) => {
        const ob = el('button', pop, 'sl-ctx-item');
        const tag = it.type === 'text' ? 'T' : it.type === 'image' ? '🖼' : it.type === 'line' ? '╱' : '▭';
        const snippet = it.type === 'text' ? it.value.replace(/\s+/g, ' ').slice(0, 26) : (typeNames[it.type] || it.type);
        const span = el('span', ob);
        span.style.overflow = 'hidden';
        span.style.textOverflow = 'ellipsis';
        span.textContent = `${idx + 1}. ${tag} ${snippet || '(trống)'}`;
        if (idx === selected) ob.style.fontWeight = '700';
        ob.onclick = () => { closePopovers(); selected = idx; render(); };
      });
    });
  };
}

function toolbar() {
  const t = $('tools'),
    o = item();
  t.replaceChildren();
  [...$('tabs').children].forEach((b, i) => b.classList.toggle('active', tab === i));
  const btn = (...args) => button(...args),
    color = (label, value, fn) => {
      el('span', t).textContent = label;
      const c = el('input', t);
      c.type = 'color';
      c.value = /^#[0-9a-f]{6}$/i.test(value || '') ? value : '#153c36';
      c.onchange = () => fn(c.value);
    };

  if (tab === 0) {
    btn('Bài mới', () => {
      if (confirm('Thay bản hiện tại bằng bài mới?')) {
        change(() => {
          deck = { name: 'Bài trình chiếu mới', slides: [layout(0)] };
          index = 0;
          selected = -1;
        });
      }
    });
    btn('Mở tệp', () => (host ? host.open() : $('file').click()));
    btn('In (Ctrl+P)', openPrintPreview);
    btn('Xuất PowerPoint', exportPptx);
  }

  if (tab === 1) {
    btn('↶', () => historyStep(undo, redo)).title = 'Hoàn tác';
    btn('↷', () => historyStep(redo, undo)).title = 'Làm lại';
    el('div', t, 'divider');
    btn('＋ Trang mới', () => insert(layout()));
    btn('Nhân đôi trang', () => {
      const copy = structuredClone(slide());
      delete copy.path;
      insert(copy);
    });
    btn('Xóa trang', () =>
      change(() => {
        deck.slides.splice(index, 1);
        if (!deck.slides.length) deck.slides.push(layout(2));
        index = Math.min(index, deck.slides.length - 1);
        selected = -1;
      }),
    );
    el('div', t, 'divider');
    if (o?.type === 'text') {
      const font = el('select', t);
      for (const face of new Set([
        o.font || 'Arial', 'Arial', 'Calibri', 'Aptos', 'Segoe UI', 'Tahoma', 'Georgia', 'Verdana', 'Times New Roman', 'Courier New',
      ]))
        font.add(new Option(face, face));
      font.value = o.font || 'Arial';
      font.onchange = () => update({ font: font.value });
      const size = el('input', t);
      size.id = 'size';
      size.type = 'number';
      size.title = 'Cỡ chữ (pt)';
      size.value = Math.round((10 * o.size) / (slide().pt || 4 / 3)) / 10;
      size.onchange = () => {
        const v = Number(size.value);
        if (!Number.isFinite(v) || v <= 0) {
          size.value = String(Math.round((10 * o.size) / (slide().pt || 4 / 3)) / 10);
          return;
        }
        update({ size: Math.max(1, Math.min(400, v)) * (slide().pt || 4 / 3) });
      };
      btn('𝐁', () => update({ bold: !o.bold }), t, o.bold);
      btn('𝐼', () => update({ italic: !o.italic }), t, o.italic);
      btn('U̲', () => update({ underline: !o.underline }), t, o.underline).title = 'Gạch chân';
      btn('S̶', () => update({ strike: !o.strike }), t, o.strike).title = 'Gạch ngang chữ';
      btn('• Danh sách', () => bullets(o));
      btn('Đánh số', () => numbering(o));
      ['left', 'center', 'right', 'justify'].forEach((a, i) =>
        btn(['Trái', 'Giữa', 'Phải', 'Đều hai bên'][i], () => update({ align: a }), t, (o.align || 'left') === a),
      );
      addTextColumn(t, o);
    }
    if (o && o.type !== 'image' && o.type !== 'chart') {
      color('Màu', o.color || o.strokeColor, (c) =>
        o.type === 'line' ? update({ strokeColor: c }) : update({ color: c }),
      );
    }
    if (o) {
      btn('Đưa lên trên', () => reorderItem('front'));
      btn('Đưa ra sau', () => reorderItem('back'));
      btn('Nhân bản', () => pasteObject(o));
      btn('Xóa', remove);
      if (o.type === 'table') addTableColumn(t, o);
      if (o.type === 'chart') btn('Sửa số liệu', () => chartDialog(o)).title = 'Sửa loại biểu đồ, tiêu đề và số liệu (hoặc nhấp đúp vào biểu đồ)';
      addFormatColumn(t, o);
    } else {
      btn('T Hộp chữ', addText);
      btn('Ảnh từ máy', () => $('photo').click());
      shapesButton(t);
    }
    el('div', t, 'divider');
    addArrangeColumn(t, o);
    el('div', t, 'divider');
    addDrawingColumn(t, o);
    el('div', t, 'divider');
    addEditingColumn(t);
  }

  if (tab === 2) {
    btn('T Hộp chữ', addText);
    btn('Ảnh từ máy', () => $('photo').click());
    shapesButton(t);
    btn('▭ Chữ nhật', () => add(makeShape('rect')));
    btn('◯ Hình tròn', () => add(makeShape('ellipse')));
    btn('Đường kẻ', () => add(makeShape('line')));
    btn('Mũi tên', () => add(makeShape('arrow')));
    el('div', t, 'divider');
    tableButton(btn('Bảng', () => {}));
    btn('Biểu đồ', () => chartDialog(null)).title = 'Chèn biểu đồ cột, thanh ngang, đường hoặc tròn; nhấp đúp vào biểu đồ để sửa số liệu';
    artButton(btn('Chữ nghệ thuật', () => {}));
    el('div', t, 'divider');
    const lk = btn('Liên kết', () => editLink(o));
    lk.disabled = !o;
    lk.title = o ? 'Gắn liên kết web hoặc email cho đối tượng đang chọn' : 'Chọn một hộp chữ, hình hoặc ảnh để gắn liên kết';
    symbolButton(btn('Ký hiệu', () => {}));
    el('div', t, 'divider');
    footerButton(btn('Chân trang', () => {}));
  }

  if (tab === 3) {
    btn('＋ Trang bìa', () => insert(layout(0)));
    btn('＋ Nội dung', () => insert(layout(1)));
    btn('＋ Trang trắng', () => insert(layout(2)));
    color('Nền trang', slide().bg, (c) => change(() => { slide().bg = c; delete slide().bgGrad; delete slide().bgImage; }));
    for (const c of ['#ffffff', '#e5f5ed', '#ffeedc', '#e1ebff', '#182e3c']) {
      const b = btn('', () => change(() => { slide().bg = c; delete slide().bgGrad; delete slide().bgImage; }));
      b.style.cssText = 'width:34px;height:32px;border:1px solid #aaa;background:' + c;
      b.title = c;
    }
    el('div', t, 'divider');
    themeButton(btn('Chủ đề', () => {}));
    gradientButton(btn('Nền chuyển màu', () => {}));
    btn('Ảnh nền', pickBackgroundImage).title = 'Dùng một ảnh trong máy làm nền trang';
    const clr = btn('Bỏ ảnh nền', () => change(() => { delete slide().bgImage; delete slide().bgGrad; }));
    clr.disabled = !slide().bgImage && !slide().bgGrad;
    clr.title = 'Bỏ ảnh nền hoặc nền chuyển màu, trở về màu nền';
    btn('Nền cho tất cả', () => {
      const src = slide();
      change(() => {
        for (const s of deck.slides) {
          if (s === src) continue;
          s.bg = src.bg;
          if (src.bgGrad) s.bgGrad = src.bgGrad; else delete s.bgGrad;
          if (src.bgImage) s.bgImage = src.bgImage; else delete s.bgImage;
        }
      });
    }).title = 'Dùng nền của trang này cho mọi trang';
  }

  if (tab === 4) {
    const tr = slide().transition || { type: '', dur: 600 };
    btn('▶ Xem trước', () => {
      unlockAudio();
      const pg = $('frame').querySelector('.page');
      if (pg) applySlideTransition(pg, slide().transition);
    });
    el('div', t, 'divider');
    for (const itemTr of TRANSITIONS) {
      btn(
        itemTr.label,
        () =>
          change(() => {
            if (!itemTr.type) delete slide().transition;
            else slide().transition = { type: itemTr.type, dur: tr.dur || 600 };
          }),
        t,
        (tr.type || '') === itemTr.type,
      );
    }
    el('div', t, 'divider');
    el('span', t).textContent = 'Thời lượng (s)';
    const durIn = el('input', t);
    durIn.type = 'number';
    durIn.step = '0.1';
    durIn.min = '0.2';
    durIn.max = '4';
    durIn.style.width = '64px';
    durIn.style.borderColor = '#cfd6da';
    durIn.value = String(((tr.dur || 600) / 1000).toFixed(1));
    durIn.onchange = () => {
      const ms = Math.max(200, Math.min(4000, Math.round(Number(durIn.value) * 1000) || 600));
      change(() => {
        if (!slide().transition) slide().transition = { type: 'fade', dur: ms };
        else slide().transition.dur = ms;
      });
    };
    btn('Áp dụng tất cả', () => {
      const src = slide().transition ? { ...slide().transition } : null;
      change(() => {
        for (const s of deck.slides) {
          if (src) s.transition = { ...src };
          else delete s.transition;
        }
      });
    });
  }

  if (tab === 5) {
    const anims = slide().animations || [];
    btn('▶ Xem trước', () => {
      unlockAudio();
      if (previewRunner) {
        stopPreview();
        fit();
        return;
      }
      const pg = paint($('frame'), slide(), scale, false);
      previewRunner = createSlideRunner(pg, slide());
      const stepNext = () => {
        if (!previewRunner) return;
        if (previewRunner.next()) setTimeout(stepNext, 900);
        else setTimeout(() => { stopPreview(); fit(); }, 1100);
      };
      setTimeout(stepNext, 450);
    }, t, !!previewRunner);
    el('div', t, 'divider');

    const curAnimIdx = o ? anims.findIndex((a) => itemMatchesAnim(o, selected, a)) : -1;
    const curAnim = curAnimIdx >= 0 ? anims[curAnimIdx] : null;
    for (const ef of ANIM_EFFECTS) {
      const b = btn(
        ef.label,
        () => {
          if (!o) return;
          change(() => {
            slide().animations = slide().animations || [];
            if (!ef.effect) {
              slide().animations = slide().animations.filter((a) => !itemMatchesAnim(o, selected, a));
              return;
            }
            const nextEntry = {
              cls: ef.cls,
              effect: ef.effect,
              dir: ef.dir || '',
              trigger: curAnim?.trigger || 'click',
              delay: curAnim?.delay || 0,
              dur: ef.effect === 'appear' || ef.effect === 'disappear' ? 1 : (curAnim?.dur > 1 ? curAnim.dur : 500),
              ...(o.spid ? { spid: o.spid } : {}),
              itemIdx: selected,
            };
            if (curAnimIdx >= 0) slide().animations[curAnimIdx] = nextEntry;
            else slide().animations.push(nextEntry);
          });
        },
        t,
        curAnim ? curAnim.effect === ef.effect : ef.effect === '' && !!o,
      );
      b.disabled = !o;
    }
    el('div', t, 'divider');
    const trig = el('select', t);
    trig.title = 'Cách bắt đầu hiệu ứng';
    trig.disabled = !curAnim;
    for (const [k, lb] of [['click', 'Khi nhấp chuột'], ['with', 'Cùng hiệu ứng trước'], ['after', 'Sau hiệu ứng trước']]) {
      trig.add(new Option(lb, k));
    }
    trig.value = curAnim?.trigger || 'click';
    trig.onchange = () => curAnim && change(() => { curAnim.trigger = trig.value; });

    const instant = !curAnim || curAnim.effect === 'appear' || curAnim.effect === 'disappear';
    for (const [lb, prop, def, max, off] of [['Thời lượng (s)', 'dur', 500, 10000, instant], ['Trễ (s)', 'delay', 0, 30000, !curAnim]]) {
      el('span', t).textContent = lb;
      const inp = el('input', t);
      inp.type = 'number';
      inp.step = '0.1';
      inp.min = '0';
      inp.max = String(max / 1000);
      inp.style.width = '62px';
      inp.style.borderColor = '#cfd6da';
      inp.title = prop === 'dur' ? 'Hiệu ứng chạy trong bao lâu' : 'Chờ bao lâu rồi mới chạy hiệu ứng';
      inp.disabled = off;
      inp.value = off && prop === 'dur' ? '' : String((((curAnim?.[prop] ?? def) || 0) / 1000).toFixed(1));
      inp.onchange = () => {
        const ms = Math.max(prop === 'dur' ? 100 : 0, Math.min(max, Math.round(Number(inp.value) * 1000) || 0));
        change(() => { curAnim[prop] = ms; });
      };
    }
    const moveAnim = (d) => change(() => {
      const a = slide().animations, j = curAnimIdx + d;
      [a[curAnimIdx], a[j]] = [a[j], a[curAnimIdx]];
    });
    const earlier = btn('▲ Sớm hơn', () => moveAnim(-1));
    earlier.disabled = curAnimIdx <= 0;
    earlier.title = 'Cho hiệu ứng này chạy sớm hơn một bước';
    const later = btn('▼ Muộn hơn', () => moveAnim(1));
    later.disabled = curAnimIdx < 0 || curAnimIdx >= anims.length - 1;
    later.title = 'Cho hiệu ứng này chạy muộn hơn một bước';

    const infoSpan = el('span', t);
    infoSpan.style.fontSize = '12px';
    infoSpan.style.opacity = '0.78';
    infoSpan.textContent = o
      ? `${anims.length} hiệu ứng trên trang`
      : 'Chọn 1 đối tượng để gắn hoạt ảnh';

    if (curAnim) {
      btn('Xóa hiệu ứng', () => {
        change(() => {
          slide().animations = (slide().animations || []).filter((_, i) => i !== curAnimIdx);
        });
      });
    }
  }

  if (tab === 6) {
    btn('▷ Từ đầu (F5)', () => start(0));
    btn('▷ Từ trang này', () => start(index));
    btn('Chế độ diễn giả', () => start(index, true)).title = 'Trình chiếu kèm trang kế tiếp, ghi chú và đồng hồ trên cùng một màn hình (để tập dượt hoặc khi chỉ có một màn hình)';
    el('div', t, 'divider');
    btn('Ẩn trang', () => change(() => { slide().hidden = !slide().hidden; }), t, !!slide().hidden);
  }

  if (tab === 7) {
    for (const [lb, z] of [['Vừa khung', 0], ['50%', 0.5], ['75%', 0.75], ['100%', 1], ['150%', 1.5], ['200%', 2]]) {
      btn(lb, () => { viewZoom = z; fit(); toolbar(); }, t, viewZoom === z).title = z ? 'Thu phóng ' + lb : 'Thu phóng vừa khung nhìn';
    }
    el('div', t, 'divider');
    btn('Ghi chú', () => {
      showNotes = !showNotes;
      $('notes').style.display = showNotes ? '' : 'none';
      fit();
      toolbar();
    }, t, showNotes).title = 'Hiện hoặc ẩn ô ghi chú của người thuyết trình';
    btn('Đường lưới', () => { showGrid = !showGrid; fit(); toolbar(); }, t, showGrid).title = 'Hiện lưới căn chỉnh trên trang (không in, không trình chiếu)';
    el('div', t, 'divider');
    btn('▷ Từ đầu (F5)', () => start(0));
  }

  if (tab === 8) {
    const query = el('input', t),
      replacement = el('input', t);
    query.placeholder = 'Tìm trong bài';
    replacement.placeholder = 'Thay bằng';
    for (const field of [query, replacement]) field.style.borderColor = '#bac6ca';
    const message = el('span', t);
    function matches() {
      const k = query.value.normalize('NFC').toLocaleLowerCase('vi');
      return k
        ? deck.slides
            .flatMap((s, i) => s.items.map((o, j) => ({ o, i, j })))
            .filter(({ o }) => o.type === 'text' && o.value.normalize('NFC').toLocaleLowerCase('vi').includes(k))
        : [];
    }
    const find = () => {
      const a = matches(),
        next = a.find(({ i, j }) => i > index || (i === index && j > selected)) || a[0];
      message.textContent = a.length + ' hộp chữ';
      if (next) {
        index = next.i;
        selected = next.j;
        thumbs();
        fit();
        $('notes').value = slide().notes || '';
        $('count').textContent = 'Trang ' + (index + 1) + ' / ' + deck.slides.length;
        scrollThumbIntoView(index);
      }
    };
    btn('Tìm tiếp', find);
    query.onkeydown = (e) => {
      if (e.key === 'Enter') find();
    };
    btn('Thay tất cả', () => {
      const a = matches();
      if (!a.length) return find();
      const k = query.value.normalize('NFC').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pattern = new RegExp(k, 'giu');
      change(() => {
        for (const { o } of a) {
          o.value = o.value.normalize('NFC').replace(pattern, () => replacement.value);
          delete o.paragraphs;
        }
      });
    });
    query.focus();
  }
}

function addText() {
  tab = 1;
  const th = themeOf(), o = text('Nhập văn bản', 340, 320, 600, 120, 44, th.text);
  if (th.font !== 'Arial') o.font = th.font;
  add(o);
}

function remove() {
  if (item()) {
    change(() => {
      slide().items.splice(selected, 1);
      selected = -1;
    });
  }
}

['Tệp', 'Trang đầu', 'Chèn', 'Thiết kế', 'Chuyển trang', 'Hoạt ảnh', 'Trình chiếu', 'Xem', 'Tìm kiếm'].forEach(
  (s, i) =>
    button(
      s,
      () => {
        tab = i;
        stopPreview();
        closePopovers();
        fit();
        toolbar();
      },
      $('tabs'),
    ),
);

for (const id of ['title', 'notes']) {
  const field = $(id);
  let changed = false;
  field.onfocus = () => { changed = false; };
  field.oninput = () => {
    if (!changed) checkpoint();
    changed = true;
    if (id === 'title') deck.name = field.value;
    else slide().notes = field.value;
    save();
  };
}

let clip = null,
  source = null;

function pasteObject(original) {
  const o = structuredClone(original);
  delete o.sourceId;
  delete o.spid;
  delete o.groupSpids;
  o.x = Math.max(0, Math.min(Math.max(0, 1280 - o.w), o.x + 12));
  o.y = Math.max(0, Math.min(Math.max(0, 720 - o.h), o.y + 12));
  add(o);
}

function bullets(o) {
  const lines = o.value.split('\n'),
    on = lines.every((s) => !s || s.startsWith('• '));
  change(() => {
    o.value = lines.map((s) => (!s ? s : on ? s.slice(2) : '• ' + s)).join('\n');
    delete o.paragraphs;
  });
}

function summary(s) {
  return {
    path: s.path,
    bg: s.bg,
    bgFx: (s.bgGrad || '') + '|' + (s.bgImage || ''),
    notes: s.notes,
    hidden: !!s.hidden,
    transition: s.transition ? JSON.stringify(s.transition) : '',
    animations: s.animations ? JSON.stringify(s.animations) : '',
    items: s.items.map(({ paragraphs, data, value, ...rest }) => ({
      style: JSON.stringify(rest),
      value,
      data,
    })),
  };
}

async function preserveSource() {
  if (!source || deck.slides.length !== source.model.length) return null;
  const changes = [];
  for (const [i, s] of deck.slides.entries()) {
    const base = source.model[i],
      now = summary(s);
    if (
      !s.path ||
      s.path !== base.path ||
      s.bg !== base.bg ||
      now.bgFx !== base.bgFx ||
      s.notes !== base.notes ||
      now.hidden !== base.hidden ||
      now.transition !== base.transition ||
      now.animations !== base.animations ||
      s.items.length !== base.items.length
    )
      return null;
    for (const [j, it] of now.items.entries()) {
      const prev = base.items[j];
      if (prev.style !== it.style || prev.data !== it.data) return null;
      if (it.value !== prev.value) {
        const o = s.items[j];
        if (!o.sourceId) return null;
        changes.push({ path: s.path, id: o.sourceId, value: o.value });
      }
    }
  }
  if (!changes.length) return source.data.slice(0);
  const zip = await JSZip.loadAsync(source.data);
  const allNodes = (n, k) => Array.from(n.getElementsByTagNameNS('*', k));
  for (const path of new Set(changes.map((c) => c.path))) {
    const doc = new DOMParser().parseFromString(await zip.file(path).async('string'), 'application/xml');
    for (const edit of changes.filter((x) => x.path === path)) {
      const node = allNodes(doc, 'sp').find((n) => allNodes(n, 'cNvPr')[0]?.getAttribute('id') === edit.id);
      if (!node) return null;
      const body = allNodes(node, 'txBody')[0];
      if (!body) return null;
      const ps = allNodes(body, 'p'),
        lines = edit.value.split('\n');
      const first = ps.find((p) => allNodes(p, 'r').some((r) => allNodes(r, 't').length));
      if (!first) return null;
      lines.forEach((v, i) => {
        const p = ps[i] || body.appendChild(first.cloneNode(true));
        if (
          !allNodes(p, 'br').length &&
          allNodes(p, 't').map((n) => n.textContent).join('') === v
        )
          return;
        const srcRun = allNodes(p, 'r').find((r) => allNodes(r, 't').length) || allNodes(first, 'r').find((r) => allNodes(r, 't').length);
        if (!srcRun) return;
        const run = srcRun.cloneNode(true);
        for (const child of Array.from(p.children))
          if (['r', 'fld', 'br'].includes(child.localName)) child.remove();
        allNodes(run, 't')[0].textContent = v;
        p.insertBefore(run, allNodes(p, 'endParaRPr')[0] || null);
      });
      ps.slice(lines.length).forEach((p) => p.remove());
    }
    zip.file(path, new XMLSerializer().serializeToString(doc));
  }
  return zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
}

let saving = false;
// snap === true: chỉ trả về { data, name } của bản hiện tại (dùng cho tự động lưu), không lưu, không hỏi, không báo.
// Ngược lại: lưu qua app (host.save trả về false khi người dùng hủy hộp thoại Lưu); trả về true khi đã lưu.
async function exportPptx(snap) {
  snap = snap === true;
  if (saving) {
    if (snap) throw new Error('busy');
    return false;
  }
  saving = true;
  try {
    const startRevision = revision,
      p = new PptxGenJS();
    p.layout = 'LAYOUT_WIDE';
    p.author = 'GreenLight Office';
    p.title = deck.name;
    const name = (deck.name.trim().replace(/\.pptx$/i, '') || 'Presentation') + '.pptx';
    const original = await preserveSource();
    if (original) {
      if (snap) return { data: original, name };
      let ok = true;
      if (host) ok = (await host.save(original, name, startRevision !== revision)) !== false;
      else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([original]));
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      }
      if (ok && startRevision === revision) $('status').textContent = '✓ Đã xuất PPTX';
      return ok;
    }
    if (
      !snap &&
      deck.slides.some((s) => s.path) &&
      !confirm(
        'Bố cục đã thay đổi. Bản xuất mới có thể mất hiệu ứng và định dạng phức tạp. Tiếp tục lưu bản sao?',
      )
    )
      return false;
    for (const s of deck.slides) {
      const page = p.addSlide();
      const bgData = s.bgImage && /^data:image\//.test(s.bgImage) ? s.bgImage : s.bgGrad ? gradToPng(s.bgGrad) : null;
      page.background = bgData ? { data: bgData } : { color: (/^#[0-9a-f]{6}$/i.test(s.bg || '') ? s.bg : '#ffffff').slice(1) };
      for (const o of [...(s.masterItems || []), ...s.items]) {
        const bounds = { x: o.x / 96, y: o.y / 96, w: Math.max(0.05, o.w / 96), h: Math.max(0.05, o.h / 96) };
        const rotate = o.rot ? Math.round(o.rot) : undefined;
        const flipProps = { ...(o.flipH ? { flipH: true } : {}), ...(o.flipV ? { flipV: true } : {}) };
        const transparency = o.opacity != null && o.opacity < 1 ? Math.round((1 - o.opacity) * 100) : undefined;
        const fillOpt =
          o.color && o.color !== 'transparent'
            ? { color: o.color.slice(1), ...(transparency ? { transparency } : {}) }
            : { transparency: 100 };
        const lineOpt = o.strokeColor
          ? {
              color: o.strokeColor.slice(1),
              pt: (o.strokeWidth || 2) * 0.75,
              ...(o.headEnd ? { beginArrowType: o.headEnd } : {}),
              ...(o.tailEnd ? { endArrowType: o.tailEnd } : {}),
            }
          : { transparency: 100 };

        if (o.type === 'chart') {
          const ch = o.chart || {}, kind = ch.type || 'column', cats = ch.categories || [];
          page.addChart(kind === 'line' ? p.ChartType.line : kind === 'pie' ? p.ChartType.pie : p.ChartType.bar,
            (kind === 'pie' ? (ch.series || []).slice(0, 1) : ch.series || []).map((sr) => ({ name: sr.name || '', labels: cats, values: cats.map((_, i) => Number(sr.values?.[i]) || 0) })),
            {
              ...bounds,
              ...(kind === 'column' ? { barDir: 'col' } : kind === 'bar' ? { barDir: 'bar' } : {}),
              chartColors: CHART_COLORS.map((x) => x.slice(1)),
              showTitle: !!ch.title, title: ch.title || '', titleFontSize: 14,
              showLegend: kind === 'pie' || (ch.series || []).length > 1, legendPos: 'b',
              ...(kind === 'pie' ? { showPercent: true, dataLabelColor: 'FFFFFF' } : {}),
            });
        } else if (o.type === 'table') {
          const accent = /^#[0-9a-f]{6}$/i.test(o.color || '') ? o.color : '#1b8976';
          const nR = o.rows.length || 1, nC = o.rows[0]?.length || 1;
          page.addTable(
            o.rows.map((r, i) => r.map((v) => {
              const head = o.head !== false && i === 0;
              return { text: v, options: head ? { bold: true, color: 'FFFFFF', fill: { color: accent.slice(1) } } : { color: tableText(o).slice(1), fill: { color: ((i - (o.head !== false ? 1 : 0)) % 2 === 1 ? tint(accent, 0.14) : '#ffffff').slice(1) } } };
            })),
            { x: bounds.x, y: bounds.y, w: bounds.w, colW: Array(nC).fill(bounds.w / nC), rowH: bounds.h / nR, fontFace: o.font || 'Arial', fontSize: (o.size || 20) * 0.75, valign: 'middle', margin: 4, border: { type: 'solid', pt: 0.75, color: tint(accent, 0.45).slice(1) } },
          );
        } else if (o.type === 'text') {
          page.addText(o.value, {
            ...artPptx(o),
            ...bounds,
            rotate,
            ...flipProps,
            margin: 0,
            fontFace: o.font || 'Arial',
            fontSize: o.size * 0.75,
            color: (o.color || '#153c36').slice(1),
            bold: !!o.bold,
            italic: !!o.italic,
            underline: o.underline ? { style: 'sng' } : undefined,
            ...(o.strike ? { strike: 'sngStrike' } : {}),
            align: o.align || 'left',
            valign: o.anchor === 'ctr' ? 'middle' : o.anchor === 'b' ? 'bottom' : 'top',
            ...(o.line ? { lineSpacingMultiple: o.line } : {}),
            ...(o.link ? { hyperlink: { url: o.link } } : {}),
            paraSpaceAfter: 0,
            ...(o.fillColor ? { fill: { color: o.fillColor.slice(1) } } : {}),
            ...(o.strokeColor ? { line: { color: o.strokeColor.slice(1), pt: (o.strokeWidth || 2) * 0.75 } } : {}),
          });
        } else if (o.type === 'image') {
          page.addImage({ ...bounds, data: o.data, rotate, ...flipProps, rounding: o.radius === 9999 });
        } else if (o.type === 'line') {
          page.addShape('line', {
            ...bounds,
            ...(o.flat ? { y: (o.y + o.h / 2) / 96, h: 0 } : {}),
            rotate,
            ...flipProps,
            line: {
              color: (o.strokeColor || '#153c36').slice(1),
              pt: (o.strokeWidth || 2) * 0.75,
              ...(o.headEnd ? { beginArrowType: o.headEnd } : {}),
              ...(o.tailEnd ? { endArrowType: o.tailEnd } : {}),
            },
          });
        } else if (o.custPts?.length) {
          const pts = o.custPts.map((pt) => {
            if (pt.t === 'Z') return { close: true };
            if (pt.t === 'M') return { x: pt.x * bounds.w, y: pt.y * bounds.h, moveTo: true };
            if (pt.t === 'L') return { x: pt.x * bounds.w, y: pt.y * bounds.h };
            if (pt.t === 'C')
              return {
                x: pt.x * bounds.w,
                y: pt.y * bounds.h,
                curve: { type: 'cubic', x1: pt.x1 * bounds.w, y1: pt.y1 * bounds.h, x2: pt.x2 * bounds.w, y2: pt.y2 * bounds.h },
              };
            if (pt.t === 'Q')
              return {
                x: pt.x * bounds.w,
                y: pt.y * bounds.h,
                curve: { type: 'quadratic', x1: pt.x1 * bounds.w, y1: pt.y1 * bounds.h },
              };
            return {
              x: 0,
              y: 0,
              curve: { type: 'arc', wR: pt.wR * bounds.w, hR: pt.hR * bounds.h, stAng: pt.stAng, swAng: pt.swAng },
            };
          });
          page.addShape('custGeom', {
            ...bounds,
            rotate,
            ...flipProps,
            points: pts,
            fill: fillOpt,
            line: lineOpt,
          });
        } else if (o.geom) {
          page.addShape(o.geom, { ...bounds, rotate, ...flipProps, fill: fillOpt, line: lineOpt, ...(o.link ? { hyperlink: { url: o.link } } : {}) });
        } else if (o.type === 'rect' && o.radius) {
          page.addShape('roundRect', {
            ...bounds,
            rotate,
            ...flipProps,
            rectRadius: Math.min(o.radius / 96, Math.min(bounds.w, bounds.h) / 2),
            fill: fillOpt,
            line: lineOpt,
          });
        } else {
          page.addShape(o.type, {
            ...bounds,
            rotate,
            ...flipProps,
            fill: fillOpt,
            line: lineOpt,
          });
        }
      }
      if (s.notes) page.addNotes(s.notes);
    }
    if (snap) return { data: await p.write({ outputType: 'arraybuffer', compression: true }), name };
    let ok = true;
    if (host) {
      const data = await p.write({ outputType: 'arraybuffer', compression: true });
      ok = (await host.save(data, name, startRevision !== revision)) !== false;
    } else await p.writeFile({ fileName: name });
    if (ok && startRevision === revision) $('status').textContent = '✓ Đã xuất PPTX';
    return ok;
  } catch (e) {
    if (snap) throw e;
    alert('Lỗi lưu PPTX: ' + e.message);
    return false;
  } finally {
    saving = false;
  }
}

async function readPptx(data) {
  const res = await readPptxFile(data, { layout, shape, text, summary });
  source = res.source;
  return res.slides;
}

$('photo').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f || !/^image\/(png|jpeg|webp|gif|svg\+xml)$/i.test(f.type)) return;
  const reader = new FileReader();
  reader.onload = async () => {
    const img = new Image();
    img.src = reader.result;
    await img.decode();
    const k = Math.min(1, 960 / (img.width || 960), 600 / (img.height || 600)),
      w = (img.width || 480) * k,
      h = (img.height || 320) * k;
    add({ type: 'image', data: reader.result, x: (1280 - w) / 2, y: (720 - h) / 2, w, h });
  };
  reader.readAsDataURL(f);
};

$('file').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const slides = await readPptx(await f.arrayBuffer());
    change(() => {
      deck = { name: f.name.replace(/\.pptx$/i, ''), slides };
      index = 0;
      selected = -1;
    });
  } catch {
    alert('Không đọc được tệp PPTX');
  }
};

function findVisibleSlide(from, step) {
  let j = from;
  while (j >= 0 && j < deck.slides.length) {
    if (!deck.slides[j].hidden) return j;
    j += step;
  }
  return -1;
}

function updateShowHud(status) {
  const info = $('show-info');
  if (!info) return;
  const base = `Trang ${playing + 1} / ${deck.slides.length}`;
  if (status?.totalWaves) info.textContent = `${base} · Hiệu ứng ${status.wave}/${status.totalWaves}`;
  else if (status?.hasTriggers) info.textContent = `${base} · Nhấp nút tương tác`;
  else info.textContent = base;
}

function present(i, applyTrans = true) {
  const target = findVisibleSlide(i, i >= playing ? 1 : -1);
  if (target < 0) {
    if (i >= deck.slides.length) stopShow();
    return;
  }
  showRunner?.destroy();
  showRunner = null;
  playing = target;
  const s = deck.slides[playing];
  const z = presenterMode ? Math.min((innerWidth * 0.66 - 40) / 1280, (innerHeight - 96) / 720) : Math.min(innerWidth / 1280, innerHeight / 720),
    screen = $('screen');
  screen.style.width = 1280 * z + 'px';
  screen.style.height = 720 * z + 'px';
  const pageEl = paint(screen, s, z, false);
  if (applyTrans) applySlideTransition(pageEl, s.transition);
  showRunner = createSlideRunner(pageEl, s, updateShowHud);
  updateShowHud(showRunner.getStatus());
  if (presenterMode) updatePresenter();
}

// Chế độ diễn giả: trang đang chiếu bên trái; trang kế tiếp, ghi chú và đồng hồ bên phải (trên cùng một màn hình)
let presenterMode = false,
  showStartedAt = 0,
  presenterTick = 0;
const two = (n) => String(n).padStart(2, '0');
function tickPresenter() {
  const now = new Date(), sec = Math.max(0, Math.floor((Date.now() - showStartedAt) / 1000));
  $('pv-clock').textContent = `${two(now.getHours())}:${two(now.getMinutes())}`;
  $('pv-timer').textContent = `${two(Math.floor(sec / 3600))}:${two(Math.floor(sec / 60) % 60)}:${two(sec % 60)}`;
}
function updatePresenter() {
  const next = findVisibleSlide(playing + 1, 1), box = $('pv-next');
  const w = Math.max(160, $('presenter').clientWidth - 36), z = w / 1280;
  box.style.width = w + 'px';
  box.style.height = 720 * z + 'px';
  if (next >= 0) paint(box, deck.slides[next], z, false);
  else {
    box.replaceChildren();
    el('div', box, 'pv-end').textContent = 'Hết bài trình chiếu';
  }
  $('pv-next-label').textContent = next >= 0 ? `Trang kế tiếp (${next + 1} / ${deck.slides.length})` : 'Trang kế tiếp';
  $('pv-notes').textContent = deck.slides[playing].notes?.trim() || 'Trang này chưa có ghi chú.';
  tickPresenter();
}

function showAdvance() {
  if (showRunner?.next()) return;
  const next = findVisibleSlide(playing + 1, 1);
  if (next < 0) stopShow();
  else present(next, true);
}

function showBack() {
  if (showRunner?.prev()) return;
  const prev = findVisibleSlide(playing - 1, -1);
  if (prev >= 0) present(prev, false);
}

function start(i, presenter = false) {
  unlockAudio();
  stopPreview();
  closePopovers();
  presenterMode = presenter;
  $('show').classList.toggle('presenter', presenter);
  $('presenter').hidden = !presenter;
  clearInterval(presenterTick);
  if (presenter) {
    showStartedAt = Date.now();
    presenterTick = setInterval(tickPresenter, 500);
  }
  const initial = findVisibleSlide(i, 1);
  playing = initial >= 0 ? initial : 0;
  $('show').hidden = false;
  present(playing, true);
  $('show').requestFullscreen?.().catch(() => {});
}

function stopShow() {
  clearInterval(presenterTick);
  showRunner?.destroy();
  showRunner = null;
  $('show').hidden = true;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}

document.onfullscreenchange = () => {
  if (!document.fullscreenElement) stopShow();
};
$('show').onclick = (e) => {
  unlockAudio();
  if (e.target.closest('#show-hud') || e.target.closest('#presenter')) return;
  showAdvance();
};
$('show-hud').onclick = (e) => e.stopPropagation();
$('pv-reset').onclick = () => { showStartedAt = Date.now(); tickPresenter(); };
$('show-prev').onclick = () => { unlockAudio(); showBack(); };
$('show-next').onclick = () => { unlockAudio(); showAdvance(); };
$('show-mute').onclick = () => {
  const m = !isAudioMuted();
  setAudioMuted(m);
  $('show-mute').textContent = m ? '🔇' : '🔊';
  if (!m) unlockAudio();
};
$('exit').onclick = stopShow;
$('play').onclick = () => start(index);
$('export').onclick = exportPptx;

document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('.sl-ctx,.sl-pop')) closePopovers();
});
window.addEventListener('resize', closePopovers);

document.onkeydown = (e) => {
  const k = e.key.toLowerCase(),
    ctrl = e.ctrlKey || e.metaKey;
  // Đang xem trước khi in: chỉ nhận phím của khung xem trước
  if (printPreview) {
    if (ctrl && (k === 'p' || k === 'f2')) { e.preventDefault(); printSlides(); }
    else if (k === 'escape') { e.preventDefault(); closePrintPreview(); }
    else if (e.target instanceof HTMLInputElement) return;
    else if (['pagedown', 'arrowright', 'arrowdown'].includes(k)) { e.preventDefault(); printPreview.go(printPreview.page + 1); }
    else if (['pageup', 'arrowleft', 'arrowup'].includes(k)) { e.preventDefault(); printPreview.go(printPreview.page - 1); }
    else if (k === 'home') { e.preventDefault(); printPreview.go(1); }
    else if (k === 'end') { e.preventDefault(); printPreview.go(printPreview.total); }
    return;
  }
  if (!$('show').hidden) {
    unlockAudio();
    e.preventDefault();
    if (k === 'escape') stopShow();
    if (['arrowright', 'arrowdown', ' ', 'enter', 'pagedown'].includes(k)) showAdvance();
    if (['arrowleft', 'arrowup', 'pageup'].includes(k)) showBack();
    return;
  }
  if (ctrl && k === 'o') {
    e.preventDefault();
    host ? host.open() : $('file').click();
    return;
  }
  if (ctrl && k === 's') {
    e.preventDefault();
    exportPptx();
    return;
  }
  if (ctrl && (k === 'p' || k === 'f2')) {
    e.preventDefault();
    openPrintPreview();
    return;
  }
  if (k === 'f5') {
    e.preventDefault();
    start(e.shiftKey ? index : 0);
    return;
  }
  if (e.target.isContentEditable || e.target.matches('input,textarea,select')) {
    if (k === 'escape') {
      closePopovers();
      e.target.blur();
    }
    return;
  }
  if (ctrl && (k === 'f' || k === 'h')) {
    e.preventDefault();
    tab = 8;
    toolbar();
    return;
  }
  if (ctrl && k === 'v' && clip) {
    e.preventDefault();
    pasteObject(clip);
    return;
  }
  if (item()) {
    const o = item();
    if (ctrl && ['c', 'x'].includes(k)) {
      e.preventDefault();
      clip = structuredClone(o);
      if (k === 'x') remove();
      return;
    }
    if (ctrl && o.type === 'text' && ['b', 'i', 'u'].includes(k)) {
      e.preventDefault();
      const field = { b: 'bold', i: 'italic', u: 'underline' }[k];
      update({ [field]: !o[field] });
      return;
    }
    const direction = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] }[k];
    if (direction) {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      change(() => {
        o.x = Math.max(-o.w + 20, Math.min(1260, o.x + step * direction[0]));
        o.y = Math.max(-o.h + 20, Math.min(700, o.y + step * direction[1]));
      });
      return;
    }
  }
  if (ctrl && k === 'm') {
    e.preventDefault();
    insert(layout());
  }
  if (ctrl && k === 'z') {
    e.preventDefault();
    historyStep(undo, redo);
  }
  if (ctrl && k === 'y') {
    e.preventDefault();
    historyStep(redo, undo);
  }
  if (ctrl && k === 'd') {
    e.preventDefault();
    if (item()) pasteObject(item());
    else {
      const copy = structuredClone(slide());
      delete copy.path;
      insert(copy);
    }
  }
  if (k === 'delete') remove();
  if (k === 'escape') {
    closePopovers();
    setPainter(null);
    selected = -1;
    render();
  }
  if (!item() && k === 'arrowdown') go(index + 1);
  if (!item() && k === 'arrowup') go(index - 1);
};

// In: mỗi trang chiếu (không tính trang ẩn) là một trang giấy khổ 16:9, giống "In trang chiếu toàn trang" của PowerPoint
let printing = false;
async function printSlides() {
  if (printing) return;
  printing = true;
  document.getElementById('sl-print')?.remove();
  document.getElementById('sl-print-style')?.remove();
  const style = el('style', document.head);
  style.id = 'sl-print-style';
  style.textContent = `@page { size: 1280px 720px; margin: 0; }
    #sl-print { display: none; }
    @media print {
      html, body { background: #fff !important; height: auto !important; overflow: visible !important; display: block !important; }
      body > *:not(#sl-print) { display: none !important; }
      #sl-print { display: block !important; }
      #sl-print > div { position: relative; width: 1280px; height: 720px; overflow: hidden; break-after: page; page-break-after: always; }
      #sl-print > div:last-child { break-after: auto; page-break-after: auto; }
    }`;
  const root = el('div', document.body);
  root.id = 'sl-print';
  deck.slides.forEach((s) => { if (!s.hidden) paint(el('div', root), s, 1, false); });
  const imgs = [...root.querySelectorAll('img')];
  imgs.forEach((im) => (im.loading = 'eager'));
  await Promise.all(imgs.map((im) => (im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; setTimeout(r, 4000); }))));
  const done = () => {
    removeEventListener('afterprint', done);
    setTimeout(() => { root.remove(); style.remove(); printing = false; }, 100);
  };
  addEventListener('afterprint', done);
  setTimeout(() => print(), 50);
}
window.printSlides = () => (printPreview ? printSlides() : openPrintPreview());

/* Xem trước khi in: các trang chiếu sẽ in, có "‹ Trang X / Y ›" để biết đang xem trang nào */
let printPreview = null;
function closePrintPreview() {
  if (!printPreview) return;
  printPreview.dispose();
  printPreview = null;
}
function openPrintPreview() {
  if (printPreview || printing) return;
  const list = deck.slides.filter((s) => !s.hidden);
  if (!list.length) return;
  const ov = el('div', document.body, 'sl-pp');
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-label', 'Xem trước khi in');
  const bar = el('div', ov, 'sl-pp-bar');
  el('b', bar).textContent = 'Xem trước khi in';
  el('span', bar, 'sl-pp-note').textContent = list.length < deck.slides.length ? `${list.length} trang (bỏ qua trang đã ẩn)` : `${list.length} trang`;
  el('span', bar, 'sl-pp-spacer');
  const printBtn = el('button', bar, 'sl-pp-primary');
  printBtn.textContent = 'In (Ctrl+P)';
  printBtn.onclick = () => printSlides();
  const closeBtn = el('button', bar);
  closeBtn.textContent = 'Đóng';
  closeBtn.onclick = closePrintPreview;
  const body = el('div', ov, 'sl-pp-body');
  const z = Math.max(0.2, Math.min(0.75, (body.clientWidth - 64) / 1280));
  const pages = list.map((s) => {
    const box = el('div', body, 'sl-pp-page');
    box.style.width = 1280 * z + 'px';
    box.style.height = 720 * z + 'px';
    paint(box, s, z);
    return box;
  });
  const foot = el('div', ov, 'sl-pp-foot');
  const prev = el('button', foot, 'sl-pp-nav');
  prev.textContent = '‹';
  prev.title = 'Trang trước';
  el('span', foot).textContent = 'Trang';
  const input = el('input', foot);
  input.setAttribute('aria-label', 'Trang');
  input.size = String(list.length).length;
  el('span', foot).textContent = '/ ' + list.length;
  const next = el('button', foot, 'sl-pp-nav');
  next.textContent = '›';
  next.title = 'Trang sau';
  const state = { page: 1, total: list.length };
  const show = () => {
    input.value = String(state.page);
    prev.disabled = state.page <= 1;
    next.disabled = state.page >= state.total;
  };
  const measure = () => {
    const r = body.getBoundingClientRect();
    let best = -Infinity, page = 1;
    pages.forEach((p, i) => {
      const b = p.getBoundingClientRect();
      const v = Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top);
      if (v > best + 0.5) { best = v; page = i + 1; }
    });
    if (page !== state.page) { state.page = page; if (document.activeElement !== input) show(); }
  };
  let raf = 0;
  body.onscroll = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; measure(); }); };
  state.go = (n) => {
    const v = Math.max(1, Math.min(state.total, Math.round(Number(n)) || 1));
    state.page = v;
    show();
    pages[v - 1].scrollIntoView({ block: 'start' });
  };
  prev.onclick = () => state.go(state.page - 1);
  next.onclick = () => state.go(state.page + 1);
  input.oninput = () => { input.value = input.value.replace(/\D/g, ''); };
  input.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); state.go(input.value); input.blur(); } };
  input.onfocus = () => input.select();
  input.onblur = show;
  state.dispose = () => { cancelAnimationFrame(raf); ov.remove(); };
  printPreview = state;
  show();
  printBtn.focus();
}
window.startSlideShow = (fromCurrent) => start(fromCurrent ? index : 0);
window.openFileTab = () => {
  tab = 0;
  toolbar();
};
window.saveSlides = () => exportPptx();
// Thanh Truy nhập Nhanh của app (góc trái trên cùng) gọi Hoàn tác / Làm lại qua đây
window.undoSlides = () => historyStep(undo, redo);
window.redoSlides = () => historyStep(redo, undo);
window.snapshotSlides = () => exportPptx(true);
window.setSlidesAiActive = (on) => $('aiBtn')?.classList.toggle('on', !!on);
$('aiBtn').onclick = () => host?.toggleAi?.();

function slideObj(n) {
  const s = deck.slides[n - 1];
  if (!s) throw Error(`Slide ${n} not found`);
  return s;
}
function ptScale(s) { return s.pt || 4 / 3; }
function cleanRows(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 30) throw Error('rows must be an array of 1 to 30 rows');
  const w = Math.max(1, ...rows.map((r) => (Array.isArray(r) ? r.length : 0)));
  if (w > 12) throw Error('A table can have at most 12 columns');
  return rows.map((r) => Array.from({ length: w }, (_, i) => String((Array.isArray(r) ? r[i] : '') ?? '')));
}
function cleanChart(c) {
  const type = CHART_TYPES.some((x) => x.id === c.type) ? c.type : 'column';
  const series = (Array.isArray(c.series) ? c.series : []).slice(0, 8).map((sr, i) => ({ name: String(sr?.name ?? `Chuỗi ${i + 1}`), values: (Array.isArray(sr?.values) ? sr.values : []).map((v) => Number(v) || 0) }));
  if (!series.length || !series[0].values.length) throw Error('A chart needs at least one series with values');
  const n = Math.max(...series.map((sr) => sr.values.length));
  return { type, title: String(c.title ?? ''), categories: Array.from({ length: n }, (_, i) => String(c.categories?.[i] ?? i + 1)), series };
}

window.slidesAi = {
  getSummary: () => ({
    name: deck.name,
    theme: themeOf().id,
    activeSlide: index + 1,
    totalSlides: deck.slides.length,
    canvas: { w: 1280, h: 720 },
    slides: deck.slides.map((s, si) => {
      const k = ptScale(s);
      return {
        slide_number: si + 1,
        bg: s.bg,
        ...(s.bgGrad ? { bg_gradient: s.bgGrad } : {}),
        ...(s.bgImage ? { bg_image: true } : {}),
        notes: s.notes || '',
        hidden: !!s.hidden,
        items: s.items.map((o, ii) => ({
          index: ii,
          type: o.type,
          x: Math.round(o.x), y: Math.round(o.y), w: Math.round(o.w), h: Math.round(o.h),
          ...(o.type === 'text' ? { value: o.value, size: Math.round((o.size / k) * 10) / 10, color: o.color, bold: !!o.bold, italic: !!o.italic, align: o.align || 'left', ...(o.strike ? { strike: true } : {}), ...(o.role ? { role: o.role } : {}) } : {}),
          ...(o.type === 'rect' || o.type === 'ellipse' ? { color: o.color } : {}),
          ...(o.geom ? { shape: o.geom } : {}),
          ...(o.art ? { art: o.art } : {}),
          ...(o.type === 'table' ? { rows: o.rows, has_header: o.head !== false, color: o.color, size: Math.round(((o.size || 20) / k) * 10) / 10 } : {}),
          ...(o.type === 'chart' ? { chart: o.chart } : {}),
          ...(o.link ? { link: o.link } : {}),
          ...(o.strokeColor ? { strokeColor: o.strokeColor } : {}),
        })),
      };
    }),
  }),
  goToSlide: (n) => go(n - 1),
  addSlide: ({ layout: kind = 'content', after_slide, bg, title, body, notes } = {}) => {
    const s = layout(kind === 'cover' ? 0 : kind === 'blank' ? 2 : 1);
    if (bg) s.bg = bg;
    if (notes) s.notes = notes;
    if (title != null || body != null) {
      const texts = s.items.filter((o) => o.type === 'text');
      if (kind === 'cover') {
        if (title != null && texts[1]) { texts[1].value = title; delete texts[1].paragraphs; }
        if (body != null && texts[2]) { texts[2].value = body; delete texts[2].paragraphs; }
      } else if (kind === 'content') {
        if (title != null && texts[0]) { texts[0].value = title; delete texts[0].paragraphs; }
        if (body != null && texts[1]) { texts[1].value = body; delete texts[1].paragraphs; }
      } else {
        if (title != null) s.items.push(text(title, 80, 65, 1120, 105, 56, '#104b40', true));
        if (body != null) s.items.push(text(body, 80, 210, 1120, 440, 32));
      }
    }
    const at = after_slide == null ? index + 1 : Math.max(0, Math.min(deck.slides.length, after_slide));
    change(() => {
      deck.slides.splice(at, 0, s);
      index = at;
      selected = -1;
    });
    return index + 1;
  },
  deleteSlide: (n) => {
    slideObj(n);
    change(() => {
      deck.slides.splice(n - 1, 1);
      if (!deck.slides.length) deck.slides.push(layout(2));
      index = Math.min(index, deck.slides.length - 1);
      selected = -1;
    });
  },
  duplicateSlide: (n) => {
    const copy = structuredClone(slideObj(n));
    delete copy.path;
    for (const o of copy.items) delete o.sourceId;
    change(() => {
      deck.slides.splice(n, 0, copy);
      index = n;
      selected = -1;
    });
    return index + 1;
  },
  moveSlide: (from, to) => {
    slideObj(from);
    const dst = Math.max(0, Math.min(deck.slides.length - 1, to - 1));
    change(() => {
      const [moved] = deck.slides.splice(from - 1, 1);
      deck.slides.splice(dst, 0, moved);
      index = dst;
      selected = -1;
    });
  },
  setSlideBackground: (n, color, opts = {}) => {
    const src = slideObj(n);
    change(() => {
      for (const s of opts.all_slides ? deck.slides : [src]) {
        s.bg = color;
        delete s.bgImage;
        if (opts.gradient_to) s.bgGrad = gradCss(color, opts.gradient_to, Number.isFinite(Number(opts.angle)) ? Number(opts.angle) : 135);
        else delete s.bgGrad;
      }
    });
  },
  setTheme: (id) => {
    if (!THEMES.some((x) => x.id === id)) throw Error(`Unknown theme ${id}. Available: ${THEMES.map((x) => x.id).join(', ')}`);
    applyTheme(id);
  },
  setFooter: ({ slide_number, all_slides, show_number, show_date, text: ft }) => {
    const one = all_slides ? null : slideObj(slide_number ?? index + 1);
    change(() => {
      deck.slides.forEach((s, i) => {
        if (one && s !== one) return;
        const cur = footerState(s);
        setFooter(s, i, { num: show_number ?? cur.num, date: show_date ?? cur.date, text: ft ?? cur.text });
      });
      selected = -1;
    });
  },
  arrangeItem: ({ slide_number, item_index, order, align }) => {
    const s = slideObj(slide_number);
    if (!s.items[item_index]) throw Error(`Item ${item_index} not found on slide ${slide_number}`);
    index = slide_number - 1;
    selected = item_index;
    const o = s.items[item_index];
    if (align) change(() => { for (const how of [].concat(align)) alignItem(o, how); });
    if (order) reorderItem(order);
    if (!align && !order) render();
    return selected;
  },
  setSlideNotes: (n, notes) => {
    const s = slideObj(n);
    change(() => { s.notes = notes; });
  },
  updateItem: ({ slide_number, item_index, text: val, x, y, w, h, size, color, bold, italic, underline, strike, align, valign, line_spacing, link, font, rotation, flip_h, flip_v, art, rows, chart }) => {
    const s = slideObj(slide_number);
    const o = s.items[item_index];
    if (!o) throw Error(`Item ${item_index} not found on slide ${slide_number}`);
    const k = ptScale(s);
    change(() => {
      const p = {};
      if (color !== undefined) p.color = color;
      if (bold !== undefined) p.bold = bold;
      if (italic !== undefined) p.italic = italic;
      if (underline !== undefined) p.underline = underline;
      if (strike !== undefined) p.strike = strike;
      if (align !== undefined) p.align = align;
      if (font !== undefined) p.font = font;
      if (size !== undefined) p.size = Math.max(4, Math.min(400, size)) * k;
      if (o.paragraphs) {
        for (const para of o.paragraphs) {
          if (p.align) para.align = p.align;
          for (const run of para.runs) Object.assign(run, p);
        }
      }
      Object.assign(o, p);
      if (val !== undefined) { o.value = val; delete o.paragraphs; }
      if (x !== undefined) o.x = Math.max(0, Math.min(1280, x));
      if (y !== undefined) o.y = Math.max(0, Math.min(720, y));
      if (w !== undefined) o.w = Math.max(15, Math.min(1280, w));
      if (h !== undefined) o.h = Math.max(8, Math.min(720, h));
      if (valign !== undefined) { if (valign === 'middle') o.anchor = 'ctr'; else if (valign === 'bottom') o.anchor = 'b'; else if (o.imported) o.anchor = 't'; else delete o.anchor; }
      if (line_spacing !== undefined) {
        const v = Math.max(0, Math.min(5, Number(line_spacing) || 0));
        if (v) o.line = v; else delete o.line;
        for (const para of o.paragraphs || []) { if (v) para.line = v; else delete para.line; }
      }
      if (link !== undefined) {
        const url = normalizeLink(link);
        if (link && !url) throw Error('Invalid link: only http(s), mailto and tel links are allowed');
        if (url) o.link = url; else delete o.link;
      }
      if (art !== undefined && o.type === 'text') { if (ARTS.some((a) => a.id === art)) o.art = art; else delete o.art; }
      if (rows !== undefined && o.type === 'table') o.rows = cleanRows(rows);
      if (chart !== undefined && o.type === 'chart') o.chart = cleanChart({ ...o.chart, ...chart });
      if (rotation !== undefined && Number.isFinite(Number(rotation))) setRotation(o, rotation);
      if (flip_h !== undefined) { if (flip_h) o.flipH = true; else delete o.flipH; }
      if (flip_v !== undefined) { if (flip_v) o.flipV = true; else delete o.flipV; }
    });
  },
  addText: ({ slide_number, text: val, x = 80, y = 200, w = 1120, h = 140, size = 28, color = '#153c36', bold = false, italic = false, align = 'left' }) => {
    const s = slideObj(slide_number);
    const k = ptScale(s);
    const o = text(val, x, y, w, h, size * k, color, bold);
    o.italic = italic;
    o.align = align;
    change(() => {
      index = slide_number - 1;
      selected = s.items.push(o) - 1;
    });
    return selected;
  },
  addShape: ({ slide_number, shape: kind, x, y, w, h, color }) => {
    const s = slideObj(slide_number);
    const o = makeShape(SHAPES.some((d) => d.id === kind) ? kind : 'rect', color);
    if (x !== undefined) o.x = x;
    if (y !== undefined) o.y = y;
    if (w !== undefined) o.w = Math.max(15, w);
    if (h !== undefined && o.type !== 'line') o.h = Math.max(8, h);
    change(() => {
      index = slide_number - 1;
      selected = s.items.push(o) - 1;
    });
    return selected;
  },
  addTable: ({ slide_number, rows, x, y, w, h, has_header, color, size }) => {
    const s = slideObj(slide_number);
    const data = cleanRows(rows);
    const o = { ...makeTable(data.length, data[0].length), rows: data };
    if (x !== undefined) o.x = x;
    if (y !== undefined) o.y = y;
    if (w !== undefined) o.w = Math.max(80, w);
    if (h !== undefined) o.h = Math.max(30, h);
    if (has_header === false) o.head = false;
    if (/^#[0-9a-f]{6}$/i.test(color || '')) o.color = color;
    if (size !== undefined) o.size = Math.max(6, Math.min(72, size)) * ptScale(s);
    change(() => {
      index = slide_number - 1;
      selected = s.items.push(o) - 1;
    });
    return selected;
  },
  addChart: ({ slide_number, x = 290, y = 170, w = 700, h = 420, ...chart }) => {
    const s = slideObj(slide_number);
    const o = { type: 'chart', x, y, w: Math.max(120, w), h: Math.max(90, h), chart: cleanChart(chart) };
    change(() => {
      index = slide_number - 1;
      selected = s.items.push(o) - 1;
    });
    return selected;
  },
  insertImage: async ({ slide_number, dataUrl, x, y, w, h }) => {
    const s = slideObj(slide_number);
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const k = Math.min(1, 960 / img.width, 600 / img.height);
    const iw = w ?? img.width * k, ih = h ?? img.height * k;
    const ix = x ?? (1280 - iw) / 2, iy = y ?? (720 - ih) / 2;
    change(() => {
      index = slide_number - 1;
      selected = s.items.push({ type: 'image', data: dataUrl, x: ix, y: iy, w: iw, h: ih }) - 1;
    });
    return selected;
  },
  deleteItem: (slide_number, item_index) => {
    const s = slideObj(slide_number);
    if (!s.items[item_index]) throw Error(`Item ${item_index} not found`);
    change(() => {
      s.items.splice(item_index, 1);
      selected = -1;
    });
  },
  replaceDeck: ({ name, slides }) => {
    if (!Array.isArray(slides) || !slides.length) throw Error('Slides array is empty');
    change(() => {
      if (name) deck.name = name;
      deck.slides = slides.map((sl) => ({
        bg: sl.bg || '#ffffff',
        notes: sl.notes || '',
        items: (sl.items || []).map((it) => {
          if (it.type === 'rect' || it.type === 'ellipse') return shape(it.type, it.x, it.y, it.w, it.h, it.color || '#1b8976');
          const o = text(it.text || '', it.x, it.y, it.w, it.h, (it.size || 28) * (4 / 3), it.color || '#153c36', !!it.bold);
          o.italic = !!it.italic;
          o.align = it.align || 'left';
          return o;
        }),
      }));
      index = 0;
      selected = -1;
    });
  },
};

// Chế độ chỉ xem (Protected View của app): vẽ mọi trang chiếu thành một danh sách cuộn dọc bằng chính bộ đọc và bộ vẽ
// của trình soạn, không hiện ribbon hay công cụ sửa. Trả về số trang; ném lỗi nếu tệp không đọc được.
let viewDeck = null, currentViewZoom = 1, viewPinchReady = false;
function paintViewer(zoom, reset = false) {
  currentViewZoom = zoom || 1;
  const host = $('viewer');
  if (reset) host.replaceChildren();
  const z = 0.75 * currentViewZoom;
  viewDeck.forEach((s, i) => {
    const box = host.children[i] || el('div', host, 'view-slide');
    box.id = 'view-' + i;
    box.style.width = 1280 * z + 'px';
    box.style.height = 720 * z + 'px';
    // Preserve the node under the remaining finger when the second one lifts.
    if (box.firstElementChild) box.firstElementChild.style.transform = 'scale(' + z + ')';
    else paint(box, s, z);
  });
}
function setupViewerPinch() {
  if (viewPinchReady) return;
  viewPinchReady = true;
  const viewer = $('viewer');
  bindDocumentTouch(document.body, () => {
    if (!document.body.classList.contains('view-mode')) return null;
    const scroller = getComputedStyle(document.documentElement).overflow === 'visible' ? document.scrollingElement : document.body;
    return { scroller, content: viewer, zoom: currentViewZoom, min: fitWidth(window.innerWidth, 960) };
  }, paintViewer);
}
window.viewSlides = async (data, zoom) => {
  const res = await readPptxFile(data, { layout, shape, text, summary, view: true });
  // Có biểu đồ, SmartArt hoặc đối tượng nhúng mà bộ vẽ chưa hỗ trợ: báo lỗi để app chuyển sang xem bản PDF đầy đủ
  if (res.unsupported) throw Error('Unsupported content');
  viewDeck = res.slides.filter((s) => !s.hidden);
  document.body.classList.add('view-mode');
  setupViewerPinch();
  paintViewer(zoom, true);
  document.body.inert = false;
  return viewDeck.length;
};
window.setViewZoom = (zoom) => {
  if (!viewDeck || zoom === currentViewZoom) return;
  const slide = Array.from($('viewer').children).find(node => node.getBoundingClientRect().bottom > 0);
  const top = slide?.getBoundingClientRect().top;
  const id = slide?.id;
  paintViewer(zoom);
  if (id) {
    const scroller = getComputedStyle(document.documentElement).overflow === 'visible' ? document.scrollingElement : document.body;
    scroller.scrollTop += $(id).getBoundingClientRect().top - top;
    scroller.scrollLeft = 0;
  }
};

window.initSlides = async (name, data, callbacks) => {
  host = callbacks;
  $('aiBtn').hidden = !host?.toggleAi;
  if (data) {
    deck.slides = await readPptx(data);
    $('status').textContent = 'Bản sao · Có thể mất định dạng phức tạp';
  }
  const stem = name.replace(/\.[^.]+$/, '').replace(/(\s*-\s*Bản sao)+$/i, '');
  deck.name = stem + (data ? ' - Bản sao' : '');
  render();
  $('frame').style.visibility = 'visible';
  document.body.inert = false;
};

if (window === parent) {
  try {
    const d = JSON.parse(localStorage.getItem(key));
    if (d?.slides?.length) deck = d;
  } catch {}
  render();
} else {
  document.body.inert = true;
  $('frame').style.visibility = 'hidden';
}

let rafFit = 0;
new ResizeObserver(() => {
  cancelAnimationFrame(rafFit);
  rafFit = requestAnimationFrame(() => {
    fit();
    thumbs();
  });
}).observe($('desk'));
