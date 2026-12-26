// Kiểu dáng của hình và ảnh trong Trình chiếu: độ mờ, chuyển màu, hiệu ứng, chỉnh màu ảnh.
// Hàm thuần dùng chung cho phần vẽ (editor.js), phần đọc (pptx-reader.js) và phần ghi tệp (pptx-style.js).
import { SHAPES } from './extras.js';
import { say } from './lang.js';

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const isHex = (c) => /^#[0-9a-f]{6}$/i.test(c || '');
const hex2 = (n) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, '0');

/** '#rrggbb' + độ rõ (0..1) → '#rrggbbaa'; độ rõ 1 thì giữ nguyên màu. Nhân tiếp nếu màu đã có sẵn phần mờ */
export function withAlpha(color, a = 1) {
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(color || '');
  if (!m) return color;
  const k = (m[2] ? parseInt(m[2], 16) / 255 : 1) * a;
  return k >= 1 ? '#' + m[1] : '#' + m[1] + hex2(k * 255);
}
export const mixHex = (a, b, k) => {
  const p = (c, i) => parseInt(c.slice(i, i + 2), 16);
  return '#' + [1, 3, 5].map((i) => hex2(p(a, i) + (p(b, i) - p(a, i)) * k)).join('');
};

// ───────── Chuyển màu ─────────
/** 'linear-gradient(135deg, #a 0%, #b 100%)' → { angle, stops: [{ color, pos }] }; null nếu không đọc được */
export function parseGrad(css) {
  const m = /^linear-gradient\(\s*([-\d.]+)deg\s*,\s*(.+)\)$/is.exec(String(css || '').trim());
  if (!m) return null;
  const parts = m[2].split(/,(?![^(]*\))/).map((x) => x.trim());
  const stops = parts.map((p, i) => {
    const s = /^(#[0-9a-f]{6}(?:[0-9a-f]{2})?)(?:\s+([-\d.]+)%)?$/i.exec(p);
    return s && { color: s[1], pos: s[2] != null ? Number(s[2]) : (100 * i) / Math.max(1, parts.length - 1) };
  });
  return stops.length > 1 && stops.every(Boolean) ? { angle: Number(m[1]), stops } : null;
}
export const makeGrad = (from, to, angle = 135) => `linear-gradient(${Math.round(angle)}deg, ${from} 0%, ${to} 100%)`;
export function gradAlpha(css, a) {
  const g = a < 1 && parseGrad(css);
  return g ? `linear-gradient(${g.angle}deg, ${g.stops.map((s) => `${withAlpha(s.color, a)} ${s.pos}%`).join(', ')})` : css;
}

// ───────── Hiệu ứng ─────────
/** Kiểu bóng: dx, dy, blur tính bằng px của trang 1280×720 */
export const SHADOWS = {
  soft: { label: say('Nhẹ'), dx: 0, dy: 4, blur: 10, a: 0.28 },
  strong: { label: say('Đậm'), dx: 0, dy: 8, blur: 18, a: 0.48 },
  right: { label: say('Dưới phải'), dx: 7, dy: 7, blur: 6, a: 0.4 },
  left: { label: say('Dưới trái'), dx: -7, dy: 7, blur: 6, a: 0.4 },
  up: { label: say('Phía trên'), dx: 0, dy: -7, blur: 8, a: 0.36 },
  hard: { label: say('Sắc nét'), dx: 8, dy: 8, blur: 0, a: 0.5 },
};
export const REFLECT = { a: 0.45, size: 0.5 };

/** Chuỗi CSS filter của bóng và phát sáng */
export function effectFilter(o) {
  const out = [], sh = SHADOWS[o.shadow];
  // drop-shadow dùng độ lệch chuẩn, bằng nửa bán kính mờ của PowerPoint
  if (sh) out.push(`drop-shadow(${sh.dx}px ${sh.dy}px ${sh.blur}px rgba(0,0,0,${sh.a}))`);
  if (o.glow) {
    const r = o.glowSize || 10;
    out.push(`drop-shadow(0 0 ${r}px ${o.glow})`);
    if (r > 14) out.push(`drop-shadow(0 0 ${Math.round(r / 2)}px ${o.glow})`);
  }
  return out.join(' ');
}

// ───────── Chỉnh màu ảnh ─────────
export const SEPIA = 'duo:#2b1a0b:#fbeed5';
/** Ánh màu: hai đầu tối và sáng của một màu */
export const duoOf = (c) => `duo:${mixHex(c, '#000000', 0.72)}:${mixHex(c, '#ffffff', 0.86)}`;
export const parseDuo = (r) => {
  const m = /^duo:(#[0-9a-f]{6}):(#[0-9a-f]{6})$/i.exec(r || '');
  return m && [m[1], m[2]];
};
export const hasImageFx = (o) => !!(o.bright || o.contrast || o.recolor);

const NS = 'http://www.w3.org/2000/svg';
let seq = 0;
const node = (tag, attrs, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  parent?.append(n);
  return n;
};
const filterHost = (box) => {
  const svg = node('svg', { width: 0, height: 0, 'aria-hidden': 'true' }, box);
  svg.style.cssText = 'position:absolute;width:0;height:0;pointer-events:none';
  return svg;
};

/** Bộ lọc màu của ảnh (đổi màu rồi tới sáng, tương phản), đặt trong `box`; trả về 'url(#…)' hoặc '' */
export function imageFilter(box, o) {
  if (!hasImageFx(o)) return '';
  const id = 'gl-img-' + ++seq;
  const f = node('filter', { id, x: 0, y: 0, width: 1, height: 1, 'color-interpolation-filters': 'sRGB' }, filterHost(box));
  if (o.recolor) node('feColorMatrix', { type: 'matrix', values: '.299 .587 .114 0 0 .299 .587 .114 0 0 .299 .587 .114 0 0 0 0 0 1 0' }, f);
  const duo = parseDuo(o.recolor);
  const funcs = (make) => {
    const t = node('feComponentTransfer', {}, f);
    ['R', 'G', 'B'].forEach((ch, i) => node('feFunc' + ch, make(i), t));
  };
  if (o.recolor === 'bw') funcs(() => ({ type: 'discrete', tableValues: '0 1' }));
  if (duo) funcs((i) => ({ type: 'table', tableValues: duo.map((c) => (parseInt(c.slice(1 + i * 2, 3 + i * 2), 16) / 255).toFixed(4)).join(' ') }));
  if (o.bright || o.contrast) {
    const c = clamp((o.contrast || 0) / 100, -1, 0.99), k = c <= 0 ? 1 + c : 1 / (1 - c);
    funcs(() => ({ type: 'linear', slope: k.toFixed(4), intercept: (0.5 - 0.5 * k + (o.bright || 0) / 100).toFixed(4) }));
  }
  return `url(#${id})`;
}

/** Bộ lọc viền mềm (Soft Edges): thu hẹp vùng nhìn thấy rồi làm nhòe mép */
export function softFilter(box, o) {
  if (!o.soft) return '';
  const id = 'gl-soft-' + ++seq, r = Math.min(o.soft, Math.min(o.w, o.h) / 3);
  const f = node('filter', { id, x: '-5%', y: '-5%', width: '110%', height: '110%', 'color-interpolation-filters': 'sRGB' }, filterHost(box));
  // Làm nhòe vùng nhìn thấy rồi kéo dốc: ngay mép còn 0, vào sâu đúng bằng bán kính thì rõ hẳn
  node('feGaussianBlur', { in: 'SourceAlpha', stdDeviation: (r / 2).toFixed(1), result: 'e' }, f);
  node('feFuncA', { type: 'linear', slope: 2, intercept: -1 }, node('feComponentTransfer', { in: 'e', result: 'b' }, f));
  node('feComposite', { in: 'SourceGraphic', in2: 'b', operator: 'in' }, f);
  return `url(#${id})`;
}

// ───────── Hình ─────────
const PLAIN = new Set(['rect', 'roundRect', 'ellipse', 'line', 'arrow']);
export const shapeDef = (id) => SHAPES.find((x) => x.id === id);
/** Hình có đường vẽ riêng (không phải chữ nhật, elip, đường kẻ) */
export const pathShape = (id) => (PLAIN.has(id) ? null : shapeDef(id) || null);
/** Đa giác cắt ảnh theo hình (chỉ các hình toàn cạnh thẳng); '' nếu hình có đường cong */
export function polygonOf(id) {
  const d = pathShape(id)?.d;
  if (!d || /[ACQS]/i.test(d)) return '';
  const pts = [];
  let x = 0, y = 0;
  for (const m of d.matchAll(/([MLHVZ])([^MLHVZ]*)/gi)) {
    if (/[a-y]/.test(m[1])) return '';
    const n = (m[2].match(/-?[\d.]+/g) || []).map(Number);
    if (m[1] === 'Z') break;
    if (m[1] === 'M' && pts.length) return '';
    if (m[1] === 'H') for (const v of n) pts.push([(x = v), y]);
    else if (m[1] === 'V') for (const v of n) pts.push([x, (y = v)]);
    else for (let i = 0; i + 1 < n.length; i += 2) pts.push([(x = n[i]), (y = n[i + 1])]);
  }
  return `polygon(${pts.map((p) => p.map((v) => v + '%').join(' ')).join(',')})`;
}

/** Đổi hình của một đối tượng (giữ màu, viền, chữ, vị trí) */
export function setGeom(o, id) {
  for (const k of ['geom', 'svgPath', 'custPts', 'clip', 'radius', 'radiusCss']) delete o[k];
  const image = o.type === 'image';
  if (id === 'roundRect') o.radius = Math.round(Math.min(o.w, o.h) * 0.16667);
  if (image) {
    if (id === 'ellipse') o.radius = 9999;
    else if (polygonOf(id)) { o.geom = id; o.clip = polygonOf(id); }
    return;
  }
  o.type = id === 'ellipse' ? 'ellipse' : 'rect';
  const def = pathShape(id);
  if (def) { o.geom = id; o.svgPath = { w: 100, h: 100, d: def.d }; }
}

// ───────── Khung của đối tượng đã xoay hoặc lật ─────────
export function frameOf(o) {
  const t = o.type === 'text', a = (((o.rot || 0) + (t && o.flipV ? 180 : 0)) * Math.PI) / 180;
  return { cos: Math.cos(a), sin: Math.sin(a), sx: !t && o.flipH ? -1 : 1, sy: !t && o.flipV ? -1 : 1 };
}
/** Độ dời của con trỏ trên trang → độ dời theo trục riêng của đối tượng */
export function toLocal(o, dx, dy) {
  const { cos, sin, sx, sy } = frameOf(o);
  return [(dx * cos + dy * sin) * sx, (dy * cos - dx * sin) * sy];
}
/** Dời bốn cạnh theo trục riêng (dương = sang phải / xuống dưới), cạnh không dời đứng yên trên trang dù đã xoay */
export function moveEdges(o, s, l, t, r, b) {
  const { cos, sin, sx, sy } = frameOf(o), w = s.w + r - l, h = s.h + b - t;
  const cx = ((l + r) / 2) * sx, cy = ((t + b) / 2) * sy;
  const X = s.x + s.w / 2 + cx * cos - cy * sin, Y = s.y + s.h / 2 + cx * sin + cy * cos;
  Object.assign(o, { w, h, x: X - w / 2, y: Y - h / 2 });
}
/** Cắt ảnh: phần còn lại đứng yên trên trang, khung thu theo (như PowerPoint) */
export function setCrop(o, crop) {
  const a = { l: 0, t: 0, r: 0, b: 0, ...o.crop };
  const c = Object.fromEntries(['l', 't', 'r', 'b'].map((k) => [k, clamp(Number(crop[k]) || 0, 0, 0.95)]));
  if (c.l + c.r > 0.95) c.r = 0.95 - c.l;
  if (c.t + c.b > 0.95) c.b = 0.95 - c.t;
  const W = o.w / Math.max(0.05, 1 - a.l - a.r), H = o.h / Math.max(0.05, 1 - a.t - a.b);
  moveEdges(o, { x: o.x, y: o.y, w: o.w, h: o.h }, (c.l - a.l) * W, (c.t - a.t) * H, (a.r - c.r) * W, (a.b - c.b) * H);
  if (c.l || c.t || c.r || c.b) o.crop = c;
  else delete o.crop;
}

// ───────── Sửa chữ mà giữ định dạng từng đoạn ─────────
/** Khớp chữ mới với các đoạn cũ (`old`: chữ của từng đoạn): đoạn không đổi ở đầu và cuối giữ nguyên, phần giữa ghép lần lượt.
    Trả về các đoạn mới { from: đoạn cũ mà nó lấy định dạng, text, same: không đổi, fresh: đoạn chèn thêm } */
export function matchText(old, value) {
  const lines = value.split('\n'), head = [], tail = [];
  let a = 0, z = old.length, i = 0, j = lines.length;
  // Một đoạn cũ có thể chiếm nhiều dòng (ngắt dòng trong đoạn)
  const size = (k) => old[k].split('\n').length;
  for (; a < z && i + size(a) <= j && lines.slice(i, i + size(a)).join('\n') === old[a]; i += size(a), a++) head.push({ from: a, text: old[a], same: true });
  for (; z > a && j - size(z - 1) >= i && lines.slice(j - size(z - 1), j).join('\n') === old[z - 1]; j -= size(z - 1), z--) tail.unshift({ from: z - 1, text: old[z - 1], same: true });
  const mid = lines.slice(i, j);
  if (z - a === 1 && mid.length === size(a)) return [...head, { from: a, text: mid.join('\n') }, ...tail];
  return [...head, ...mid.map((text, k) => ({ from: Math.max(0, Math.min(a + k, z > a ? z - 1 : a - 1, old.length - 1)), text, fresh: z <= a })), ...tail];
}
/** Chia chữ mới của một đoạn vào các mẩu chữ cũ (`vals`): chỉ mẩu có chữ vừa sửa thay đổi, chữ gõ thêm theo định dạng của chữ đứng trước.
    null: không chia được (chỗ ngắt dòng bị sửa) */
export function spliceRuns(vals, text) {
  const old = vals.join(''), max = Math.min(old.length, text.length);
  let p = 0, s = 0, at = 0, put = false;
  while (p < max && old[p] === text[p]) p++;
  while (s < max - p && old[old.length - 1 - s] === text[text.length - 1 - s]) s++;
  const end = old.length - s, add = text.slice(p, text.length - s), spot = end > p ? p : Math.max(0, p - 1);
  const out = vals.map((v) => {
    const b = at + v.length, here = !put && spot >= at && spot < b;
    const r = v.slice(0, Math.max(0, p - at)) + (here ? add : '') + v.slice(Math.min(v.length, Math.max(0, end - at)));
    if (here) put = true;
    at = b;
    return r;
  });
  if (out.join('') !== text || out.some((v, i) => (vals[i] === '\n' ? v && v !== '\n' : v.includes('\n')))) return null;
  return out;
}
