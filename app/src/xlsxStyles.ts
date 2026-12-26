// Định dạng ô của tệp Excel mà SheetJS (bản miễn phí) bỏ qua khi đọc/ghi:
// viền, màu nền, phông chữ (tên, cỡ, đậm, nghiêng, gạch, màu), căn lề, xuống dòng, xoay chữ,
// kiểu theo hàng/cột, cố định ô (freeze), ẩn đường lưới, màu thẻ trang tính, trang tính ẩn,
// định dạng có điều kiện và xác thực dữ liệu.
// Đọc: đồng bộ (dùng bộ giải nén có sẵn trong SheetJS) để gộp thẳng vào IWorkbookData của Univer.
// Ghi: hậu xử lý tệp xlsx do SheetJS tạo (viết lại styles.xml và thuộc tính s của từng ô).
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { lang } from './lang';

/* ======================= Tiện ích XML ======================= */
type Style = Record<string, unknown>;
// Phần lớn giá trị không có thực thể &...; -> trả ngay (hàm này chạy hàng trăm nghìn lần khi mở tệp lớn)
const unesc = (s: string) => !s.includes('&') ? s : s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function attrs(s: string): Record<string, string> {
  const o: Record<string, string> = {};
  // Giữ tiền tố r: (r:id), bỏ các tiền tố namespace khác
  for (const m of s.matchAll(/([\w:]+)\s*=\s*"([^"]*)"/g)) o[m[1].startsWith('r:') ? m[1] : m[1].replace(/^\w+:/, '')] = unesc(m[2]);
  return o;
}
/** Các phần tử con <tag ...>...</tag> hoặc <tag .../> (bỏ tiền tố namespace) */
function elems(xml: string, tag: string): { a: Record<string, string>; body: string }[] {
  const out: { a: Record<string, string>; body: string }[] = [];
  const re = new RegExp(`<(?:\\w+:)?${tag}\\b([^>]*?)(\\/>|>([\\s\\S]*?)<\\/(?:\\w+:)?${tag}>)`, 'g');
  for (const m of xml.matchAll(re)) out.push({ a: attrs(m[1]), body: m[3] ?? '' });
  return out;
}
const first = (xml: string, tag: string) => elems(xml, tag)[0];
const truthy = (v?: string) => v != null && v !== '0' && v !== 'false';
/** Phần tử bật/tắt kiểu <b/>, <b val="0"/> */
const flag = (xml: string, tag: string) => { const e = first(xml, tag); return e ? (e.a.val == null || truthy(e.a.val)) : false; };

type ZipEntry = { content?: Uint8Array | number[] };
/** Các tệp đã giải nén khi SheetJS đọc sổ (XLSX.read với bookFiles) — dùng lại để khỏi giải nén cả gói lần thứ hai */
export type BookFiles = { keys?: string[]; files?: Record<string, ZipEntry> };
/** Đọc các tệp trong gói xlsx bằng bộ giải nén của SheetJS (đồng bộ) */
function openZip(data: ArrayBuffer, book?: BookFiles) {
  const byPath = new Map<string, ZipEntry>();
  const add = (p: string, e: ZipEntry | undefined) => { const k = p.replace(/^(Root Entry)?\/+/i, '').toLowerCase(); if (e && !byPath.has(k)) byPath.set(k, e); };
  if (book?.keys?.length && book.files) for (const k of book.keys) add(k, book.files[k]);
  else {
    const cfb = XLSX.CFB.read(new Uint8Array(data), { type: 'array' }) as unknown as { FullPaths: string[]; FileIndex: ZipEntry[] };
    cfb.FullPaths.forEach((p, i) => add(p, cfb.FileIndex[i]));
  }
  const dec = new TextDecoder('utf-8');
  return (path: string) => {
    const want = path.replace(/^\//, '').toLowerCase();
    let e = byPath.get(want);
    if (!e) for (const [k, v] of byPath) if (k.endsWith('/' + want)) { e = v; break; }
    const c = e?.content;
    return c ? dec.decode(c instanceof Uint8Array ? c : Uint8Array.from(c)) : undefined;
  };
}
/** Giá trị một thuộc tính của thẻ (nhanh hơn attrs() khi chỉ cần vài thuộc tính của hàng trăm nghìn ô) */
function attr1(tag: string, name: string): string | undefined {
  const i = tag.indexOf(` ${name}="`);
  if (i < 0) return undefined;
  const st = i + name.length + 3, ed = tag.indexOf('"', st);
  return ed < 0 ? undefined : unesc(tag.slice(st, ed));
}
/** Khóa ô "hàng, cột" dạng số cho Map (Excel có tối đa 16384 cột) */
const COLS = 16384;
export const cellKey = (r: number, c: number) => r * COLS + c;
export const cellOf = (k: number): [number, number] => [Math.floor(k / COLS), k % COLS];
const dirOf = (p: string) => p.slice(0, p.lastIndexOf('/') + 1);
function resolvePath(base: string, target: string) {
  if (target.startsWith('/')) return target.slice(1);
  const out: string[] = [];
  for (const x of (dirOf(base) + target).split('/')) { if (x === '..') out.pop(); else if (x !== '.') out.push(x); }
  return out.join('/');
}
function rels(xml?: string) {
  const m = new Map<string, string>();
  for (const r of elems(xml ?? '', 'Relationship')) if (r.a.Id && r.a.Target) m.set(r.a.Id, r.a.Target);
  return m;
}

/* ======================= Màu ======================= */
// Bảng màu chỉ số mặc định của Excel (indexed 0..63)
const INDEXED = ['000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF', '000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF',
  '800000', '008000', '000080', '808000', '800080', '008080', 'C0C0C0', '808080', '9999FF', '993366', 'FFFFCC', 'CCFFFF', '660066', 'FF8080', '0066CC', 'CCCCFF',
  '000080', 'FF00FF', 'FFFF00', '00FFFF', '800080', '800000', '008080', '0000FF', '00CCFF', 'CCFFFF', 'CCFFCC', 'FFFF99', '99CCFF', 'FF99CC', 'CC99FF', 'FFCC99',
  '3366FF', '33CCCC', '99CC00', 'FFCC00', 'FF9900', 'FF6600', '666699', '969696', '003366', '339966', '003300', '333300', '993300', '993366', '333399', '333333'];
const DEFAULT_THEME = ['FFFFFF', '000000', 'E7E6E6', '44546A', '4472C4', 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47', '0563C1', '954F72'];

function applyTint(hex: string, tint: number) {
  if (!tint) return hex;
  const r = parseInt(hex.slice(0, 2), 16) / 255, g = parseInt(hex.slice(2, 4), 16) / 255, b = parseInt(hex.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0, l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
  }
  l = tint < 0 ? l * (1 + tint) : l * (1 - tint) + tint;
  const hue = (p: number, q: number, t: number) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  let R = l, G = l, Bv = l;
  if (s) { const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; R = hue(p, q, h + 1 / 3); G = hue(p, q, h); Bv = hue(p, q, h - 1 / 3); }
  return [R, G, Bv].map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}

type Ctx = { theme: string[]; indexed: string[] };
/** <color rgb|theme|indexed tint> -> "#RRGGBB" */
function colorOf(a: Record<string, string> | undefined, ctx: Ctx): string | undefined {
  if (!a) return undefined;
  let hex: string | undefined;
  if (a.rgb) hex = a.rgb.length === 8 ? a.rgb.slice(2) : a.rgb.slice(-6);
  else if (a.theme != null) hex = ctx.theme[+a.theme];
  else if (a.indexed != null) { const i = +a.indexed; if (i === 64 || i === 65) return undefined; hex = ctx.indexed[i]; }
  else return undefined;
  if (!hex || !/^[0-9a-f]{6}$/i.test(hex)) return undefined;
  return '#' + applyTint(hex.toUpperCase(), +(a.tint ?? 0));
}

function readTheme(get: (p: string) => string | undefined): string[] {
  const wbRels = rels(get('xl/_rels/workbook.xml.rels'));
  let path = 'xl/theme/theme1.xml';
  for (const [, t] of wbRels) if (/theme\d*\.xml$/i.test(t)) path = resolvePath('xl/workbook.xml', t);
  const xml = get(path);
  const scheme = xml && /<a:clrScheme\b[\s\S]*?<\/a:clrScheme>/.exec(xml)?.[0];
  if (!scheme) return DEFAULT_THEME;
  const val = (tag: string) => {
    const b = new RegExp(`<a:${tag}>([\\s\\S]*?)</a:${tag}>`).exec(scheme)?.[1] ?? '';
    return /srgbClr\s+val="([0-9A-Fa-f]{6})"/.exec(b)?.[1] ?? /lastClr="([0-9A-Fa-f]{6})"/.exec(b)?.[1];
  };
  // Thứ tự chỉ số theme trong styles.xml: lt1, dk1, lt2, dk2, accent1..6, hlink, folHlink
  return ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'].map((t, i) => val(t) ?? DEFAULT_THEME[i]);
}

/* ======================= Kiểu ô ======================= */
// Mã định dạng số dựng sẵn của Excel
const BUILTIN_FMT: Record<number, string> = {
  0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??',
  14: 'm/d/yy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'm/d/yy h:mm',
  37: '#,##0 ;(#,##0)', 38: '#,##0 ;[Red](#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;[Red](#,##0.00)', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mmss.0', 48: '##0.0E+0', 49: '@',
};
// Mã dựng sẵn phụ thuộc vùng miền (Excel/WPS bản Trung, Nhật, Hàn, Thái ghi 27-36, 50-81, vd. ngày = 58):
// quy về mã chuẩn tương đương (giống SheetJS) để ngày không hiện thành số (46106)
const LOCALE_FMT: Record<number, number> = {
  5: 37, 6: 38, 7: 39, 8: 40, 23: 0, 24: 0, 25: 0, 26: 0,
  27: 14, 28: 14, 29: 14, 30: 14, 31: 14, 32: 20, 33: 21, 34: 18, 35: 19, 36: 14,
  50: 14, 51: 14, 52: 14, 53: 14, 54: 14, 55: 18, 56: 19, 57: 14, 58: 14,
  59: 1, 60: 2, 61: 3, 62: 4, 67: 9, 68: 10, 69: 12, 70: 13, 71: 14, 72: 14, 73: 15, 74: 16, 75: 17,
  76: 20, 77: 21, 78: 22, 79: 45, 80: 46, 81: 47,
};
/** Ngày ngắn (mã 14) hiển thị theo vùng của máy như Excel: tiếng Việt / vùng ngày-trước-tháng -> dd/mm/yyyy */
function dayFirst() {
  if (lang === 'vi') return true;
  try {
    const parts = new Intl.DateTimeFormat(undefined).formatToParts(new Date(2000, 10, 22));
    return parts.findIndex((p) => p.type === 'day') < parts.findIndex((p) => p.type === 'month');
  } catch { return false; }
}
/** Mẫu định dạng của mã dựng sẵn khi ĐỌC tệp (khi ghi chỉ dùng BUILTIN_FMT để giữ đúng mẫu người dùng chọn) */
function builtinFmt(id: number): string | undefined {
  const n = LOCALE_FMT[id] ?? id;
  if ((n === 14 || n === 22) && dayFirst()) return n === 14 ? 'dd/mm/yyyy' : 'dd/mm/yyyy h:mm';
  return BUILTIN_FMT[n];
}
const BORDER_IN: Record<string, number> = { thin: 1, hair: 2, dotted: 3, dashed: 4, dashDot: 5, dashDotDot: 6, double: 7, medium: 8, mediumDashed: 9, mediumDashDot: 10, mediumDashDotDot: 11, slantDashDot: 12, thick: 13 };
const BORDER_OUT = Object.fromEntries(Object.entries(BORDER_IN).map(([k, v]) => [v, k])) as Record<number, string>;
const HALIGN_IN: Record<string, number> = { left: 1, center: 2, centerContinuous: 2, right: 3, justify: 4, distributed: 6, fill: 1 };
const HALIGN_OUT: Record<number, string> = { 1: 'left', 2: 'center', 3: 'right', 4: 'justify', 5: 'justify', 6: 'distributed' };
const VALIGN_IN: Record<string, number> = { top: 1, center: 2, justify: 2, distributed: 2, bottom: 3 };
const VALIGN_OUT: Record<number, string> = { 1: 'top', 2: 'center', 3: 'bottom' };

type Font = { name?: string; sz?: number; b?: boolean; i?: boolean; u?: string; strike?: boolean; color?: string; va?: string };
function fontStyle(f: Font | undefined): Style {
  const s: Style = {};
  if (!f) return s;
  if (f.name) s.ff = f.name;
  if (f.sz) s.fs = f.sz;
  if (f.b) s.bl = 1;
  if (f.i) s.it = 1;
  if (f.u && f.u !== 'none') s.ul = { s: 1 };
  if (f.strike) s.st = { s: 1 };
  if (f.color) s.cl = { rgb: f.color };
  if (f.va === 'superscript') s.va = 3; else if (f.va === 'subscript') s.va = 2;
  return s;
}
function parseFont(body: string, ctx: Ctx): Font {
  const f: Font = {};
  f.name = first(body, 'name')?.a.val ?? first(body, 'rFont')?.a.val;
  const sz = first(body, 'sz')?.a.val; if (sz) f.sz = +sz;
  f.b = flag(body, 'b'); f.i = flag(body, 'i'); f.strike = flag(body, 'strike');
  const u = first(body, 'u'); if (u) f.u = u.a.val ?? 'single';
  f.color = colorOf(first(body, 'color')?.a, ctx);
  f.va = first(body, 'vertAlign')?.a.val;
  return f;
}
function parseBorder(e: { a: Record<string, string>; body: string }, ctx: Ctx) {
  const bd: Record<string, unknown> = {};
  const side = (tag: string) => {
    const x = first(e.body, tag);
    const st = x?.a.style ? BORDER_IN[x.a.style] : 0;
    return st ? { s: st, cl: { rgb: colorOf(first(x!.body, 'color')?.a, ctx) ?? '#000000' } } : undefined;
  };
  const l = side('left') ?? side('start'), r = side('right') ?? side('end'), t = side('top'), b = side('bottom'), d = side('diagonal');
  if (l) bd.l = l; if (r) bd.r = r; if (t) bd.t = t; if (b) bd.b = b;
  if (d && truthy(e.a.diagonalDown)) bd.tl_br = d;
  if (d && truthy(e.a.diagonalUp)) bd.bl_tr = d;
  return Object.keys(bd).length ? bd : undefined;
}
function parseFill(body: string, ctx: Ctx): string | undefined {
  const p = first(body, 'patternFill');
  if (p) {
    const type = p.a.patternType ?? (first(p.body, 'fgColor') ? 'solid' : 'none');
    if (type === 'none') return undefined;
    // Mẫu chấm (gray125...) không có trong Univer: dùng màu tiền cảnh (gần giống nhất)
    const fg = colorOf(first(p.body, 'fgColor')?.a, ctx), bg = colorOf(first(p.body, 'bgColor')?.a, ctx);
    if (type === 'solid') return fg ?? bg;
    return type === 'gray125' || type === 'gray0625' ? undefined : fg ?? bg;
  }
  const g = first(body, 'gradientFill');
  if (g) return colorOf(first(first(g.body, 'stop')?.body ?? '', 'color')?.a, ctx);
  return undefined;
}

/** Mọi kiểu ô (cellXfs) của tệp chuyển sang IStyleData của Univer */
function readStyles(get: (p: string) => string | undefined, ctx: Ctx) {
  const xml = get('xl/styles.xml') ?? '';
  const fmts = new Map<number, string>();
  for (const n of elems(first(xml, 'numFmts')?.body ?? '', 'numFmt')) fmts.set(+n.a.numFmtId, n.a.formatCode);
  const fonts = elems(first(xml, 'fonts')?.body ?? '', 'font').map((f) => parseFont(f.body, ctx));
  const fills = elems(first(xml, 'fills')?.body ?? '', 'fill').map((f) => parseFill(f.body, ctx));
  const borders = elems(first(xml, 'borders')?.body ?? '', 'border').map((b) => parseBorder(b, ctx));
  const xfs = elems(first(xml, 'cellXfs')?.body ?? '', 'xf').map((x) => {
    const s: Style = fontStyle(fonts[+(x.a.fontId ?? 0)]);
    const fill = fills[+(x.a.fillId ?? 0)]; if (fill) s.bg = { rgb: fill };
    const bd = borders[+(x.a.borderId ?? 0)]; if (bd) s.bd = bd;
    const nid = +(x.a.numFmtId ?? 0);
    const pat = fmts.get(nid) ?? builtinFmt(nid);
    if (nid && pat && pat !== 'General') s.n = { pattern: pat };
    const al = first(x.body, 'alignment')?.a;
    if (al) {
      if (al.horizontal && HALIGN_IN[al.horizontal]) s.ht = HALIGN_IN[al.horizontal];
      if (al.vertical && VALIGN_IN[al.vertical]) s.vt = VALIGN_IN[al.vertical];
      if (truthy(al.wrapText)) s.tb = 3;
      if (truthy(al.shrinkToFit)) s.stf = 1;
      const rot = +(al.textRotation ?? 0);
      if (rot === 255) s.tr = { a: 0, v: 1 };
      // Excel: 1..90 = xoay ngược chiều kim đồng hồ (chữ đi lên); Univer: góc dương = xuôi chiều
      else if (rot > 0 && rot <= 90) s.tr = { a: -rot };
      else if (rot > 90 && rot <= 180) s.tr = { a: rot - 90 };
      if (+(al.indent ?? 0) > 0) s.pd = { l: 2 + Math.round(+al.indent * 9) };
    }
    return s;
  });
  const dxfs = elems(first(xml, 'dxfs')?.body ?? '', 'dxf').map((d) => {
    const s: Style = {};
    const f = first(d.body, 'font');
    if (f) { const ff = fontStyle(parseFont(f.body, ctx)); delete ff.ff; delete ff.fs; Object.assign(s, ff); }
    const fi = first(d.body, 'fill');
    if (fi) {
      // Trong dxf, màu nền của mẫu solid nằm ở bgColor
      const p = first(fi.body, 'patternFill');
      const c = colorOf(first(p?.body ?? '', 'bgColor')?.a, ctx) ?? colorOf(first(p?.body ?? '', 'fgColor')?.a, ctx);
      if (c) s.bg = { rgb: c };
    }
    const b = first(d.body, 'border'); if (b) { const bd = parseBorder(b, ctx); if (bd) s.bd = bd; }
    return s;
  });
  return { xfs, dxfs, defaultFont: fonts[0] };
}

/** Độ rộng chữ số lớn nhất (px) của phông mặc định — đơn vị độ rộng cột của Excel (Calibri 11 = 7 px, Times New Roman 12 = 8 px) */
export function maxDigitWidth(st?: { ff?: unknown; fs?: unknown } | null): number {
  const ff = String(st?.ff ?? 'Calibri'), fs = Number(st?.fs ?? 11);
  if (/^(calibri|arial)$/i.test(ff) && fs === 11) return 7;
  // Phông mặc định của Excel/WPS bản tiếng Trung (等线, 宋体): 8 px mỗi chữ số ở cỡ 11 (cột mặc định 72 px).
  // Máy không cài phông này thì đo ra 7 px -> cột hẹp hơn WPS ~12%, chữ bị xuống dòng/chồng lên nhau
  if (/^(等线|dengxian|宋体|simsun|新宋体|nsimsun)$/i.test(ff.trim()) && fs === 11) return 8;
  try {
    const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(10, 10) : typeof document !== 'undefined' ? document.createElement('canvas') : null;
    const ctx = cv?.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null | undefined;
    if (ctx) {
      ctx.font = `${fs * 4 / 3}px "${ff}", Calibri, Arial, sans-serif`;
      const w = Math.round(Math.max(...'0123456789'.split('').map((d) => ctx.measureText(d).width)));
      if (w >= 4 && w <= 30) return w;
    }
  } catch { /* ignore */ }
  return Math.max(5, Math.round(7 * fs / 11));
}

/* ======================= Đọc trang tính ======================= */
const colIndex = (s: string) => { let n = 0; for (const ch of s.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
function decodeRef(ref: string) {
  // Đường nhanh cho địa chỉ thường gặp ("AB12"), không dùng biểu thức chính quy
  let i = 0, c = 0, r = 0;
  for (; i < ref.length; i++) { const k = ref.charCodeAt(i); if (k < 65 || k > 90) break; c = c * 26 + k - 64; }
  if (i > 0 && i < ref.length) {
    let j = i;
    for (; j < ref.length; j++) { const k = ref.charCodeAt(j); if (k < 48 || k > 57) break; r = r * 10 + k - 48; }
    if (j === ref.length) return { r: r - 1, c: c - 1 };
  }
  const m = /^\$?([A-Z]+)\$?(\d+)$/i.exec(ref.trim());
  return m ? { r: +m[2] - 1, c: colIndex(m[1]) } : null;
}
function decodeSqref(sq: string) {
  return sq.trim().split(/\s+/).map((p) => {
    const [a, b] = p.split(':'); const s = decodeRef(a), e = b ? decodeRef(b) : s;
    return s && e ? { startRow: s.r, startColumn: s.c, endRow: e.r, endColumn: e.c } : null;
  }).filter((x): x is { startRow: number; startColumn: number; endRow: number; endColumn: number } => !!x);
}
const uid = () => Math.random().toString(36).slice(2, 10);

export type SheetFormat = {
  cellStyle: Map<number, number>; // cellKey(r, c) -> chỉ số xf
  rowStyle: Map<number, number>; colStyle: Map<number, number>;
  maxR: number; maxC: number;
  defaultRowHeight?: number; defaultColWidth?: number; // px
  freeze?: { xSplit: number; ySplit: number; startRow: number; startColumn: number };
  hideGrid?: boolean; tabColor?: string; hidden?: boolean; selected?: boolean;
  cf: unknown[]; dv: unknown[];
  /** Quy tắc định dạng có điều kiện chỉ giữ để ghi lại khi lưu, không đưa vào Univer (xem readCF) */
  cfKeep?: unknown[];
  autoFilter?: AutoFilterRaw;
  rich: Map<number, RichRun[]>; // cellKey(r, c) -> chữ nhiều kiểu trong một ô
};
/** Điều kiện lọc của một cột trong <autoFilter> (cột tuyệt đối, tính từ 0) */
export type FilterColRaw = {
  col: number;
  values?: string[]; blank?: boolean;
  dates?: { y: number; m?: number; d?: number; h?: number; mi?: number; s?: number; g: string }[];
  custom?: { and: boolean; items: { op?: string; val: string }[] };
  color?: { fill: boolean; rgb?: string };
};
/** Bộ lọc tự động (AutoFilter) của trang tính hoặc của Bảng (Table) đầu tiên trên trang */
export type AutoFilterRaw = { ref: { startRow: number; endRow: number; startColumn: number; endColumn: number }; cols: FilterColRaw[]; hasCriteria: boolean };
export type WorkbookFormat = { styles: Record<string, Style>; sheets: SheetFormat[]; defaultStyle: Style; mdw: number; names: WorkbookName[] };
/** Tham chiếu ô/vùng thuần (vd 'Trang 1'!$A$1:$C$10, A:C, 1:5), không phải công thức */
export const isPlainRef = (s: string) => /^(('[^']+'|[^'!,=+\-*/()\s]+)!)?\$?[A-Za-z]{1,3}\$?\d+(:\$?[A-Za-z]{1,3}\$?\d+)?$/.test(s) || /^(('[^']+'|[^'!,=+\-*/()\s]+)!)?(\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3}|\$?\d+:\$?\d+)$/.test(s);
/** Tên vùng của người dùng trong workbook.xml (bỏ tên hệ thống _xlnm., tên ẩn, tham chiếu hỏng / tới tệp khác) */
export type WorkbookName = { name: string; ref: string; local?: number; comment?: string };
export function readWorkbookNames(wbXml: string): WorkbookName[] {
  const out: WorkbookName[] = [];
  for (const d of elems(wbXml, 'definedName')) {
    const name = d.a.name ?? '', ref = unesc(d.body).trim();
    if (!name || !ref || /^_xlnm\./i.test(name)) continue;
    if (/^(1|true)$/.test(d.a.hidden ?? '') || /#REF!|\[\d+\]/.test(ref)) continue;
    out.push({ name, ref, local: d.a.localSheetId != null ? +d.a.localSheetId : undefined, comment: d.a.comment || undefined });
  }
  return out;
}

/* ======================= Chữ nhiều kiểu trong một ô (rich text) ======================= */
/** Một đoạn chữ cùng kiểu; font = kiểu riêng của đoạn (không có thì dùng phông của ô) */
export type RichRun = { text: string; font?: Style };
const FONT_KEYS = ['ff', 'fs', 'bl', 'it', 'ul', 'st', 'cl', 'va'];
const fontOnly = (st?: Style | null) => Object.fromEntries(FONT_KEYS.filter((k) => st?.[k] !== undefined).map((k) => [k, st![k]])) as Style;
/** Chữ trong <t>: thực thể XML và mã _x000D_ của Excel */
const xmlText = (s: string) => unesc(s).replace(/_x([0-9a-f]{4})_/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
/** Các đoạn <r> của một chuỗi (<si> trong sharedStrings hoặc <is> của ô); undefined nếu là chữ thường */
function parseRuns(xml: string, ctx: Ctx): RichRun[] | undefined {
  const rs = elems(xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, ''), 'r');
  if (!rs.length) return undefined;
  return rs.map((r) => {
    const rp = first(r.body, 'rPr');
    const text = elems(r.body, 't').map((x) => xmlText(x.body)).join('');
    // Đoạn có <rPr>: thuộc tính không ghi (đậm, nghiêng, gạch) là "không", cỡ/phông/màu không ghi thì theo ô
    return rp ? { text, font: { bl: 0, it: 0, ul: { s: 0 }, st: { s: 0 }, va: 1, ...fontStyle(parseFont(rp.body, ctx)) } } : { text };
  });
}
/** Tài liệu chữ nhiều kiểu của Univer cho một ô (xuống dòng = đoạn mới "\r") */
export function richDoc(runs: RichRun[], cellFont: Style) {
  const base = fontOnly(cellFont);
  let ds = '';
  const textRuns: { st: number; ed: number; ts: Style }[] = [], paragraphs: { startIndex: number }[] = [];
  for (const r of runs) {
    const st = ds.length;
    for (const ch of r.text.replace(/\r\n?/g, '\n')) {
      if (ch === '\n') { paragraphs.push({ startIndex: ds.length }); ds += '\r'; } else ds += ch;
    }
    if (ds.length > st) textRuns.push({ st, ed: ds.length, ts: { ...base, ...(r.font ?? {}) } });
  }
  paragraphs.push({ startIndex: ds.length });
  return { id: 'd', body: { dataStream: ds + '\r\n', textRuns, paragraphs, sectionBreaks: [{ startIndex: ds.length + 1 }] }, documentStyle: {} };
}

const CF_NUM_OPS: Record<string, string> = { greaterThan: 'greaterThan', greaterThanOrEqual: 'greaterThanOrEqual', lessThan: 'lessThan', lessThanOrEqual: 'lessThanOrEqual', between: 'between', notBetween: 'notBetween', equal: 'equal', notEqual: 'notEqual' };
const cfValue = (a: Record<string, string>) => {
  const t = a.type, v = a.val;
  if (t === 'min' || t === 'max') return { type: t };
  if (t === 'percent') return { type: 'percent', value: +(v ?? 0) };
  if (t === 'percentile') return { type: 'percentile', value: +(v ?? 50) };
  if (t === 'formula') return { type: 'formula', value: '=' + (v ?? '') };
  return { type: 'num', value: +(v ?? 0) };
};
function readCF(xml: string, dxfs: Style[], ctx: Ctx, keep: unknown[] = []) {
  const out: unknown[] = [];
  for (const blk of elems(xml, 'conditionalFormatting')) {
    const ranges = decodeSqref(blk.a.sqref ?? '');
    if (!ranges.length) continue;
    for (const r of elems(blk.body, 'cfRule')) {
      const t = r.a.type, op = r.a.operator ?? '';
      const fx = elems(r.body, 'formula').map((f) => unesc(f.body));
      const style = dxfs[+(r.a.dxfId ?? -1)] ?? {};
      const base = { cfId: uid(), ranges, stopIfTrue: truthy(r.a.stopIfTrue) };
      let rule: Record<string, unknown> | null = null;
      const num = (s?: string) => (s != null && s.trim() !== '' && !isNaN(+s) ? +s : null);
      if (t === 'cellIs' && CF_NUM_OPS[op]) {
        const a = num(fx[0]), b = num(fx[1]);
        if (a != null && (op === 'between' || op === 'notBetween' ? b != null : true)) {
          rule = { type: 'highlightCell', subType: 'number', operator: op, value: op === 'between' || op === 'notBetween' ? [a, b] : a, style };
        } else if (fx[0] && /^".*"$/.test(fx[0]) && (op === 'equal' || op === 'notEqual')) {
          rule = { type: 'highlightCell', subType: 'text', operator: op, value: fx[0].slice(1, -1), style };
        } else if (fx[0]) {
          // So với công thức/ô khác: chuyển thành quy tắc công thức của ô góc trên-trái
          const tl = String.fromCharCode(65 + ranges[0].startColumn) + (ranges[0].startRow + 1);
          const sym: Record<string, string> = { greaterThan: '>', greaterThanOrEqual: '>=', lessThan: '<', lessThanOrEqual: '<=', equal: '=', notEqual: '<>' };
          const f = sym[op] ? `${tl}${sym[op]}${fx[0]}` : op === 'between' ? `AND(${tl}>=${fx[0]},${tl}<=${fx[1]})` : `OR(${tl}<${fx[0]},${tl}>${fx[1]})`;
          rule = { type: 'highlightCell', subType: 'formula', value: '=' + f, style };
        }
      } else if (t === 'expression' && fx[0]) {
        rule = { type: 'highlightCell', subType: 'formula', value: '=' + fx[0], style };
      } else if (t === 'containsText' || t === 'notContainsText' || t === 'beginsWith' || t === 'endsWith') {
        rule = { type: 'highlightCell', subType: 'text', operator: t === 'containsText' ? 'containsText' : t === 'notContainsText' ? 'notContainsText' : t, value: r.a.text ?? '', style };
      } else if (t === 'containsBlanks' || t === 'notContainsBlanks' || t === 'containsErrors' || t === 'notContainsErrors') {
        rule = { type: 'highlightCell', subType: 'text', operator: t, style };
      } else if (t === 'duplicateValues' || t === 'uniqueValues') {
        rule = { type: 'highlightCell', subType: t, style };
      } else if (t === 'top10') {
        rule = { type: 'highlightCell', subType: 'rank', isBottom: truthy(r.a.bottom), isPercent: truthy(r.a.percent), value: +(r.a.rank ?? 10), style };
      } else if (t === 'aboveAverage') {
        const above = r.a.aboveAverage == null || truthy(r.a.aboveAverage), eq = truthy(r.a.equalAverage);
        rule = { type: 'highlightCell', subType: 'average', operator: above ? (eq ? 'greaterThanOrEqual' : 'greaterThan') : (eq ? 'lessThanOrEqual' : 'lessThan'), style };
      } else if (t === 'timePeriod' && r.a.timePeriod) {
        rule = { type: 'highlightCell', subType: 'timePeriod', operator: r.a.timePeriod, style };
      } else if (t === 'colorScale') {
        const cs = first(r.body, 'colorScale');
        const vs = elems(cs?.body ?? '', 'cfvo'), cs2 = elems(cs?.body ?? '', 'color');
        if (vs.length >= 2) rule = { type: 'colorScale', config: vs.map((v, i) => ({ index: i, color: colorOf(cs2[i]?.a, ctx) ?? '#FFFFFF', value: cfValue(v.a) })) };
      } else if (t === 'dataBar') {
        const db = first(r.body, 'dataBar');
        const vs = elems(db?.body ?? '', 'cfvo');
        const color = colorOf(first(db?.body ?? '', 'color')?.a, ctx) ?? '#638EC6';
        rule = { type: 'dataBar', isShowValue: db?.a.showValue == null || truthy(db.a.showValue), config: { min: cfValue(vs[0]?.a ?? { type: 'min' }), max: cfValue(vs[1]?.a ?? { type: 'max' }), isGradient: true, positiveColor: color, nativeColor: '#FF0000' } };
      }
      // Công thức gọi hàm _xludf.* (hàm Excel/WPS không biết, hay gặp ở tệp xuất từ Google Trang tính): Excel/WPS báo #NAME?
      // nên quy tắc không bao giờ tô màu. Univer lại tính nó cho từng ô (tệp "Quản lý vật tư": 45.000 ô) và với
      // _xludf.ISFORMULA(A3) còn báo nhầm tham chiếu vòng rồi ghi số 0 vào hàng nghìn ô trống, làm sai các công thức khác.
      // Không đưa vào Univer, chỉ giữ lại để ghi trả khi lưu tệp.
      if (rule && fx.some((x) => /\b_xludf\./i.test(x))) { keep.push({ ...base, rule }); continue; }
      if (rule) out.push({ ...base, rule, _p: +(r.a.priority ?? 0) });
    }
  }
  // Univer: quy tắc đứng trước có ưu tiên cao hơn
  return (out as { _p: number }[]).sort((a, b) => a._p - b._p).map(({ _p, ...x }) => { void _p; return x; });
}
function readAutoFilter(el: { a: Record<string, string>; body: string } | undefined, dxfs: Style[]): AutoFilterRaw | undefined {
  const ref = el && decodeSqref(el.a.ref ?? '')[0];
  if (!el || !ref) return undefined;
  const cols: FilterColRaw[] = [];
  let hasCriteria = false;
  for (const fc of elems(el.body, 'filterColumn')) {
    const c: FilterColRaw = { col: ref.startColumn + +(fc.a.colId ?? 0) };
    const f = first(fc.body, 'filters'), cu = first(fc.body, 'customFilters'), cl = first(fc.body, 'colorFilter');
    if (f) {
      c.values = elems(f.body, 'filter').map((x) => x.a.val ?? '');
      if (truthy(f.a.blank)) c.blank = true;
      const dg = elems(f.body, 'dateGroupItem').map((x) => ({
        y: +(x.a.year ?? 0), m: x.a.month ? +x.a.month : undefined, d: x.a.day ? +x.a.day : undefined,
        h: x.a.hour ? +x.a.hour : undefined, mi: x.a.minute ? +x.a.minute : undefined, s: x.a.second ? +x.a.second : undefined,
        g: x.a.dateTimeGrouping ?? 'day',
      })).filter((x) => x.y);
      if (dg.length) c.dates = dg;
    } else if (cu) {
      c.custom = { and: truthy(cu.a.and), items: elems(cu.body, 'customFilter').map((x) => ({ op: x.a.operator, val: x.a.val ?? '' })) };
    } else if (cl) {
      const fill = cl.a.cellColor == null || truthy(cl.a.cellColor);
      const st = dxfs[+(cl.a.dxfId ?? -1)] as { bg?: { rgb?: string }; cl?: { rgb?: string } } | undefined;
      c.color = { fill, rgb: fill ? st?.bg?.rgb : st?.cl?.rgb };
    }
    // Có điều kiện thật (không chỉ ẩn nút lọc): hàng bị ẩn trong vùng lọc là hàng đã bị lọc
    if (f || cu || cl || /<(?:\w+:)?(top10|dynamicFilter|iconFilter)\b/.test(fc.body)) hasCriteria = true;
    cols.push(c);
  }
  return { ref, cols, hasCriteria };
}
function readDV(xml: string) {
  const out: unknown[] = [];
  for (const d of elems(first(xml, 'dataValidations')?.body ?? '', 'dataValidation')) {
    const ranges = decodeSqref(d.a.sqref ?? '');
    const type = d.a.type ?? 'none';
    if (!ranges.length || type === 'none') continue;
    const r1 = first(d.body, 'formula1')?.body, r2 = first(d.body, 'formula2')?.body;
    const f1 = r1 != null ? unesc(r1) : undefined, f2 = r2 != null ? unesc(r2) : undefined;
    const rule: Record<string, unknown> = { uid: uid(), type, ranges, allowBlank: truthy(d.a.allowBlank) };
    if (type === 'list') {
      // "a,b,c" -> danh sách giá trị; tham chiếu vùng -> =Sheet!A1:A5
      rule.formula1 = f1 && /^".*"$/.test(f1) ? f1.slice(1, -1) : f1 ? '=' + f1 : '';
    } else {
      if (f1 != null) rule.formula1 = /^-?[\d.]+$/.test(f1) || type === 'custom' ? (type === 'custom' ? '=' + f1 : f1) : '=' + f1;
      if (f2 != null) rule.formula2 = /^-?[\d.]+$/.test(f2) ? f2 : '=' + f2;
      if (type !== 'custom') rule.operator = d.a.operator ?? 'between';
    }
    if (truthy(d.a.showErrorMessage)) { rule.showErrorMessage = true; rule.errorStyle = d.a.errorStyle === 'warning' ? 2 : d.a.errorStyle === 'information' ? 0 : 1; }
    if (d.a.error) rule.error = d.a.error;
    if (d.a.errorTitle) rule.errorTitle = d.a.errorTitle;
    if (truthy(d.a.showInputMessage) && d.a.prompt) { rule.showInputMessage = true; rule.prompt = d.a.prompt; rule.promptTitle = d.a.promptTitle; }
    out.push(rule);
  }
  return out;
}

/** Đọc toàn bộ định dạng của tệp xlsx; trả null nếu không phải gói OOXML */
export function readXlsxFormat(data: ArrayBuffer, book?: BookFiles): WorkbookFormat | null {
  let get: (p: string) => string | undefined;
  try { get = openZip(data, book); } catch { return null; }
  const wbXml = get('xl/workbook.xml');
  if (!wbXml) return null;
  const ctx: Ctx = { theme: readTheme(get), indexed: [...INDEXED] };
  // Bảng màu chỉ số tùy chỉnh
  const st = get('xl/styles.xml') ?? '';
  const ic = elems(first(st, 'indexedColors')?.body ?? '', 'rgbColor');
  ic.forEach((c, i) => { if (c.a.rgb) ctx.indexed[i] = c.a.rgb.slice(-6); });
  const { xfs, dxfs, defaultFont } = readStyles(get, ctx);
  const styles: Record<string, Style> = {};
  xfs.forEach((s, i) => { if (Object.keys(s).length) styles['x' + i] = s; });
  const xfNames = xfs.map((_, i) => !!styles['x' + i]); // kiểu thứ i có định dạng gì không
  const wbRels = rels(get('xl/_rels/workbook.xml.rels'));
  // Chuỗi dùng chung có nhiều kiểu chữ (vd. tên công ty đỏ đậm, địa chỉ xanh nhỏ trong cùng một ô)
  const sstPath = [...wbRels.values()].find((x) => /sharedStrings\.xml$/i.test(x));
  const sstXml = (sstPath ? get(resolvePath('xl/workbook.xml', sstPath)) : undefined) ?? get('xl/sharedStrings.xml') ?? '';
  const sstRich: (RichRun[] | undefined)[] = [];
  if (/<(?:\w+:)?r>/.test(sstXml)) elems(sstXml, 'si').forEach((si, i) => { sstRich[i] = parseRuns(si.body, ctx); });
  const sheets: SheetFormat[] = [];
  for (const sh of elems(wbXml, 'sheet')) {
    const rid = sh.a['r:id'] ?? sh.a.id;
    const target = rid ? wbRels.get(rid) : undefined;
    const path = target ? resolvePath('xl/workbook.xml', target) : '';
    const full = (path && get(path)) || '';
    // Tách riêng phần dữ liệu ô (chiếm gần hết tệp): các phần khác chỉ cần tìm trong phần còn lại, nhanh hơn nhiều với tệp lớn
    const head = /<sheetData\b[^>]*>/.exec(full);
    const dataAt = head && !head[0].endsWith('/>') ? head.index + head[0].length : -1;
    const dataEnd = dataAt >= 0 ? full.indexOf('</sheetData>', dataAt) : -1;
    const sd = dataEnd >= 0 ? full.slice(dataAt, dataEnd) : '';
    const xml = dataEnd >= 0 ? full.slice(0, dataAt) + full.slice(dataEnd) : full;
    const f: SheetFormat = { cellStyle: new Map(), rowStyle: new Map(), colStyle: new Map(), maxR: 0, maxC: 0, cf: [], dv: [], rich: new Map() };
    if (sh.a.state === 'hidden' || sh.a.state === 'veryHidden') f.hidden = true;
    for (const c of elems(first(xml, 'cols')?.body ?? '', 'col')) {
      if (!c.a.style || +c.a.style === 0 || !styles['x' + c.a.style]) continue;
      const lo = +c.a.min - 1, hi = Math.min(+c.a.max - 1, lo + 255);
      for (let i = lo; i <= hi; i++) f.colStyle.set(i, +c.a.style);
    }
    // Thẻ viết khác thường (có dấu cách quanh dấu =): đọc thuộc tính bằng cách chậm mà chắc
    const odd = /\s=|=\s/;
    const get1 = (tag: string, name: string) => (odd.test(tag) ? attrs(tag)[name] : attr1(tag, name));
    let curRow = -1, col = -1;
    const tagRe = /<(row|c)\b([^>]*)>/g;
    for (let m = tagRe.exec(sd); m; m = tagRe.exec(sd)) {
      const a = m[2], ref = get1(a, 'r'), sx = get1(a, 's');
      if (m[1] === 'row') {
        curRow = ref ? +ref - 1 : curRow + 1; col = -1;
        if (sx && +sx > 0 && truthy(get1(a, 'customFormat'))) f.rowStyle.set(curRow, +sx);
        continue;
      }
      const p = ref ? decodeRef(ref) : { r: curRow, c: col + 1 };
      if (!p || p.r < 0) continue;
      col = p.c;
      if (!a.endsWith('/')) {
        const t = get1(a, 't');
        if ((t === 's' && sstRich.length) || t === 'inlineStr') {
          const at = m.index + m[0].length, end = sd.indexOf('</c>', at);
          const body = end > 0 ? sd.slice(at, end) : '';
          const runs = t === 's' ? sstRich[+(/<(?:\w+:)?v>\s*(\d+)/.exec(body)?.[1] ?? -1)] : parseRuns(first(body, 'is')?.body ?? '', ctx);
          if (runs) f.rich.set(cellKey(p.r, p.c), runs);
        }
      }
      const xf = +(sx ?? 0);
      if (xf > 0 && xfNames[xf]) {
        f.cellStyle.set(cellKey(p.r, p.c), xf);
        if (p.r > f.maxR) f.maxR = p.r;
        if (p.c > f.maxC) f.maxC = p.c;
      } else if (!xf && xfNames[0] && (f.rowStyle.has(p.r) || f.colStyle.has(p.c))) {
        // Ô có trong tệp mà không ghi kiểu = kiểu mặc định (xf 0), không lấy kiểu của cả hàng/cột như ô trống
        f.cellStyle.set(cellKey(p.r, p.c), 0);
      }
    }
    const fp = first(xml, 'sheetFormatPr')?.a;
    if (fp?.defaultRowHeight) f.defaultRowHeight = Math.round(+fp.defaultRowHeight * 4 / 3);
    const mdw = maxDigitWidth(fontStyle(defaultFont));
    if (fp?.defaultColWidth) f.defaultColWidth = Math.round(+fp.defaultColWidth * mdw);
    else f.defaultColWidth = Math.round((+(fp?.baseColWidth ?? 8) + 0.43) * mdw + 5) || undefined;
    const sv = first(xml, 'sheetView');
    if (sv) {
      if (sv.a.showGridLines === '0' || sv.a.showGridLines === 'false') f.hideGrid = true;
      if (truthy(sv.a.tabSelected)) f.selected = true;
      const pane = first(sv.body, 'pane')?.a;
      if (pane && (pane.state === 'frozen' || pane.state === 'frozenSplit')) {
        const x = Math.round(+(pane.xSplit ?? 0)), y = Math.round(+(pane.ySplit ?? 0));
        if (x || y) f.freeze = { xSplit: x, ySplit: y, startRow: y || -1, startColumn: x || -1 };
      }
    }
    const tc = first(first(xml, 'sheetPr')?.body ?? '', 'tabColor')?.a;
    if (tc) f.tabColor = colorOf(tc, ctx);
    const cfKeep: unknown[] = [];
    f.cf = readCF(xml, dxfs, ctx, cfKeep);
    if (cfKeep.length) f.cfKeep = cfKeep;
    f.dv = readDV(xml);
    // Bộ lọc (nút mũi tên ở hàng tiêu đề): của trang tính, nếu không có thì của Bảng (Table) đầu tiên
    try {
      f.autoFilter = readAutoFilter(first(xml.replace(/<extLst\b[\s\S]*?<\/extLst>/g, ''), 'autoFilter'), dxfs);
      if (!f.autoFilter && path) {
        const sr = rels(get(`${dirOf(path)}_rels/${path.slice(path.lastIndexOf('/') + 1)}.rels`));
        for (const tp of elems(xml, 'tablePart')) {
          const tt = sr.get(tp.a['r:id'] ?? tp.a.id ?? '');
          const tx = tt ? get(resolvePath(path, tt)) : undefined;
          const ta = tx ? first(tx, 'table')?.a : undefined;
          if (!tx || ta?.headerRowCount === '0') continue;
          f.autoFilter = readAutoFilter(first(tx, 'autoFilter'), dxfs);
          if (f.autoFilter) break;
        }
      }
    } catch (e) { console.warn('autoFilter', e); }
    sheets.push(f);
  }
  completeCellStyles(styles, sheets);
  return { styles, sheets, defaultStyle: fontStyle(defaultFont), mdw: maxDigitWidth(fontStyle(defaultFont)), names: readWorkbookNames(wbXml) };
}

/** Giá trị "không có" cho từng thuộc tính kiểu (để kiểu riêng của ô không bị lẫn kiểu của cả hàng/cột) */
const NEUTRAL: Record<string, unknown> = {
  bl: 0, it: 0, ul: { s: 0 }, st: { s: 0 }, va: 1, cl: { rgb: '#000000' }, bg: { rgb: null }, bd: {},
  ht: 0, vt: 0, tb: 0, stf: 0, tr: { a: 0 }, n: null, pd: {},
};
/**
 * Trong Excel mỗi ô có kiểu riêng (xf) là kiểu đầy đủ: thuộc tính nào xf không có thì là mặc định,
 * không lấy từ kiểu của cả hàng/cột. Univer thì ghép kiểu cột/hàng với kiểu ô, nên ô in nghiêng/tô màu
 * theo cột dù tệp không như vậy (vd. tiêu đề in đậm bị nghiêng vì cả cột in nghiêng).
 * Thêm giá trị "không có" cho các thuộc tính mà kiểu hàng/cột của sổ có dùng.
 */
function completeCellStyles(styles: Record<string, Style>, sheets: SheetFormat[]) {
  const keys = new Set<string>();
  for (const f of sheets) for (const xf of [...f.rowStyle.values(), ...f.colStyle.values()]) for (const k of Object.keys(styles['x' + xf] ?? {})) keys.add(k);
  keys.delete('ff'); keys.delete('fs'); // phông/cỡ chữ: xf nào cũng có sẵn từ phông của nó
  if (!keys.size) return;
  for (const s of Object.values(styles)) for (const k of keys) if (s[k] === undefined && k in NEUTRAL) s[k] = NEUTRAL[k];
}

/* ======================= Ghi ======================= */
type USheet = {
  name: string; hidden?: number; tabColor?: string; showGridlines?: number;
  freeze?: { xSplit: number; ySplit: number; startRow: number; startColumn: number };
  cellData?: Record<number, Record<number, { s?: string | Style | null }>>;
  rowData?: Record<number, { s?: string | Style | null }>; columnData?: Record<number, { s?: string | Style | null; w?: number; hd?: number }>;
  defaultStyle?: string | Style | null; defaultRowHeight?: number;
};
type UWorkbook = { styles?: Record<string, Style | null>; sheetOrder: string[]; sheets: Record<string, unknown>; resources?: { name: string; data: string }[] };

const hex8 = (c?: { rgb?: string | null } | null) => {
  const v = c?.rgb ?? '';
  const m = /^#?([0-9a-f]{6})$/i.exec(v) ?? /^#?([0-9a-f]{3})$/i.exec(v);
  if (m) return 'FF' + (m[1].length === 3 ? m[1].split('').map((x) => x + x).join('') : m[1]).toUpperCase();
  const r = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(v);
  return r ? 'FF' + [r[1], r[2], r[3]].map((x) => (+x).toString(16).padStart(2, '0')).join('').toUpperCase() : undefined;
};
const colName = (c: number) => { let s = ''; c++; while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); } return s; };
const refOf = (r: number, c: number) => colName(c) + (r + 1);
const rangeRef = (g: { startRow: number; endRow: number; startColumn: number; endColumn: number }) => {
  const a = refOf(g.startRow, g.startColumn), b = refOf(g.endRow, g.endColumn);
  return a === b ? a : `${a}:${b}`;
};

/* --- Ghi chữ nhiều kiểu: <is><r><rPr>…</rPr><t>…</t></r>…</is> --- */
type UDoc = { body?: { dataStream?: string; textRuns?: { st: number; ed: number; ts?: Style | null }[] } };
/** Khóa so sánh phông (bỏ qua khác biệt "không ghi" và "tắt") */
function fontKey(ts: Style) {
  const on = (v: unknown) => (v && typeof v === 'object' ? ((v as { s?: number }).s ? 1 : 0) : v ? 1 : 0);
  const va = ts.va === 2 || ts.va === 3 ? ts.va : 1;
  return [ts.ff ?? '', ts.fs ?? 11, on(ts.bl), on(ts.it), on(ts.ul), on(ts.st), va, hex8(ts.cl as { rgb?: string } | undefined) ?? 'FF000000'].join('|');
}
function rPrXml(ts: Style) {
  const cl = hex8(ts.cl as { rgb?: string } | undefined);
  const on = (v: unknown) => !!(v && typeof v === 'object' ? (v as { s?: number }).s : v);
  return '<rPr>' + (on(ts.bl) ? '<b/>' : '') + (on(ts.it) ? '<i/>' : '') + (on(ts.st) ? '<strike/>' : '') + (on(ts.ul) ? '<u/>' : '')
    + (ts.va === 3 ? '<vertAlign val="superscript"/>' : ts.va === 2 ? '<vertAlign val="subscript"/>' : '')
    + `<sz val="${+(ts.fs as number) || 11}"/>` + (cl ? `<color rgb="${cl}"/>` : '') + `<rFont val="${esc(String(ts.ff ?? 'Calibri'))}"/></rPr>`;
}
/** Các đoạn <r> của ô chữ nhiều kiểu; '' nếu cả ô chỉ một kiểu như kiểu ô (lưu như chữ thường) */
function richXml(doc: UDoc, cellStyle: Style): string {
  const text = (doc.body?.dataStream ?? '').replace(/\r?\n$/, '');
  const runs = (doc.body?.textRuns ?? []).filter((r) => r.ed > r.st).sort((a, b) => a.st - b.st);
  if (!text || !runs.length) return '';
  const base = fontOnly(cellStyle);
  const segs: { st: number; ed: number; ts: Style }[] = [];
  let pos = 0;
  for (const r of runs) {
    const st = Math.max(r.st, pos), ed = Math.min(r.ed, text.length);
    if (st > pos) segs.push({ st: pos, ed: st, ts: base });
    if (ed > st) segs.push({ st, ed, ts: { ...base, ...fontOnly(r.ts) } });
    pos = Math.max(pos, ed);
  }
  if (pos < text.length) segs.push({ st: pos, ed: text.length, ts: base });
  const keys = new Set(segs.map((g) => fontKey(g.ts)));
  if (keys.size === 1 && keys.has(fontKey(base))) return '';
  return segs.map((g) => `<r>${rPrXml(g.ts)}<t xml:space="preserve">${esc(text.slice(g.st, g.ed).replace(/\r/g, '\n'))}</t></r>`).join('');
}

/** Bảng kiểu dùng khi ghi styles.xml (gộp trùng) */
class StyleTable {
  fonts: string[] = []; fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
  numFmts = new Map<string, number>(); xfs: string[] = []; dxfs: string[] = [];
  private keyXf = new Map<string, number>();
  readonly defFont: Style;
  constructor(defFont: Style) {
    this.defFont = defFont;
    this.fonts.push(this.fontXml(defFont));
    this.xfs.push('<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>');
  }
  private idx(list: string[], x: string) { const i = list.indexOf(x); if (i >= 0) return i; list.push(x); return list.length - 1; }
  fontXml(s: Style, dxf = false) {
    const p: string[] = [];
    if (s.bl) p.push('<b/>'); if (s.it) p.push('<i/>');
    if ((s.st as { s?: number })?.s) p.push('<strike/>');
    if ((s.ul as { s?: number })?.s) p.push('<u/>');
    if (s.va === 3) p.push('<vertAlign val="superscript"/>'); else if (s.va === 2) p.push('<vertAlign val="subscript"/>');
    if (!dxf) p.push(`<sz val="${+(s.fs ?? this.defFont?.fs ?? 11)}"/>`);
    const c = hex8(s.cl as { rgb?: string }); if (c) p.push(`<color rgb="${c}"/>`); else if (!dxf) p.push('<color theme="1"/>');
    if (!dxf) p.push(`<name val="${esc(String(s.ff ?? this.defFont?.ff ?? 'Calibri'))}"/>`);
    return `<font>${p.join('')}</font>`;
  }
  borderXml(bd: Record<string, { s: number; cl?: { rgb?: string } } | null | undefined> | undefined) {
    const side = (tag: string, v?: { s: number; cl?: { rgb?: string } } | null) => {
      const name = v ? BORDER_OUT[v.s] : undefined;
      if (!name) return `<${tag}/>`;
      const c = hex8(v!.cl);
      return `<${tag} style="${name}">${c ? `<color rgb="${c}"/>` : '<color auto="1"/>'}</${tag}>`;
    };
    const diag = bd?.tl_br ?? bd?.bl_tr;
    return `<border${bd?.bl_tr ? ' diagonalUp="1"' : ''}${bd?.tl_br ? ' diagonalDown="1"' : ''}>${side('left', bd?.l)}${side('right', bd?.r)}${side('top', bd?.t)}${side('bottom', bd?.b)}${side('diagonal', diag)}</border>`;
  }
  numFmtId(pattern?: string) {
    if (!pattern || pattern === 'General') return 0;
    for (const [id, p] of Object.entries(BUILTIN_FMT)) if (p === pattern) return +id;
    if (!this.numFmts.has(pattern)) this.numFmts.set(pattern, 164 + this.numFmts.size);
    return this.numFmts.get(pattern)!;
  }
  /** Kiểu Univer -> chỉ số xf */
  xf(s: Style | null | undefined): number {
    if (!s || !Object.keys(s).length) return 0;
    const key = JSON.stringify(s);
    const hit = this.keyXf.get(key); if (hit != null) return hit;
    const fontId = this.idx(this.fonts, this.fontXml(s));
    const bg = hex8(s.bg as { rgb?: string });
    const fillId = bg ? this.idx(this.fills, `<fill><patternFill patternType="solid"><fgColor rgb="${bg}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
    const borderId = s.bd ? this.idx(this.borders, this.borderXml(s.bd as never)) : 0;
    const numFmtId = this.numFmtId((s.n as { pattern?: string })?.pattern);
    const al: string[] = [];
    if (s.ht && HALIGN_OUT[s.ht as number]) al.push(`horizontal="${HALIGN_OUT[s.ht as number]}"`);
    if (s.vt && VALIGN_OUT[s.vt as number]) al.push(`vertical="${VALIGN_OUT[s.vt as number]}"`);
    if (s.tb === 3) al.push('wrapText="1"');
    if (s.stf) al.push('shrinkToFit="1"');
    const tr = s.tr as { a?: number; v?: number } | undefined;
    if (tr?.v) al.push('textRotation="255"');
    else if (tr?.a) al.push(`textRotation="${tr.a < 0 ? Math.min(90, -tr.a) : 90 + Math.min(90, tr.a)}"`);
    const pdl = (s.pd as { l?: number })?.l;
    if (pdl && pdl > 6) al.push(`indent="${Math.round((pdl - 2) / 9)}"`);
    const xml = `<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0"`
      + `${numFmtId ? ' applyNumberFormat="1"' : ''}${fontId ? ' applyFont="1"' : ''}${fillId ? ' applyFill="1"' : ''}${borderId ? ' applyBorder="1"' : ''}`
      + (al.length ? ` applyAlignment="1"><alignment ${al.join(' ')}/></xf>` : '/>');
    const id = this.idx(this.xfs, xml);
    this.keyXf.set(key, id);
    return id;
  }
  dxf(s: Style | undefined) {
    const p: string[] = [];
    if (s && (s.bl || s.it || s.cl || s.st || s.ul)) p.push(this.fontXml(s, true));
    const bg = hex8(s?.bg as { rgb?: string });
    if (bg) p.push(`<fill><patternFill patternType="solid"><fgColor rgb="${bg}"/><bgColor rgb="${bg}"/></patternFill></fill>`);
    if (s?.bd) p.push(this.borderXml(s.bd as never));
    this.dxfs.push(`<dxf>${p.join('')}</dxf>`);
    return this.dxfs.length - 1;
  }
  xml() {
    const nf = [...this.numFmts].map(([p, id]) => `<numFmt numFmtId="${id}" formatCode="${esc(p)}"/>`);
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      + (nf.length ? `<numFmts count="${nf.length}">${nf.join('')}</numFmts>` : '')
      + `<fonts count="${this.fonts.length}">${this.fonts.join('')}</fonts>`
      + `<fills count="${this.fills.length}">${this.fills.join('')}</fills>`
      + `<borders count="${this.borders.length}">${this.borders.join('')}</borders>`
      + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
      + `<cellXfs count="${this.xfs.length}">${this.xfs.join('')}</cellXfs>`
      + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
      + `<dxfs count="${this.dxfs.length}">${this.dxfs.join('')}</dxfs>`
      + '<tableStyles count="0" defaultTableStyle="TableStyleMedium9" defaultPivotStyle="PivotStyleMedium4"/></styleSheet>';
  }
}

function insertBefore(xml: string, el: string, before: string[]) {
  for (const b of before) {
    const i = xml.search(new RegExp(`<${b}\\b`));
    if (i >= 0) return xml.slice(0, i) + el + xml.slice(i);
  }
  return xml.replace('</worksheet>', el + '</worksheet>');
}
const AFTER_CF = ['dataValidations', 'hyperlinks', 'printOptions', 'pageMargins', 'pageSetup', 'headerFooter', 'rowBreaks', 'colBreaks', 'customProperties', 'cellWatches', 'ignoredErrors', 'smartTags', 'drawing', 'legacyDrawing', 'legacyDrawingHF', 'picture', 'oleObjects', 'controls', 'webPublishItems', 'tableParts', 'extLst'];
const AFTER_DV = AFTER_CF.slice(1);

function cfXml(rules: { ranges: { startRow: number; endRow: number; startColumn: number; endColumn: number }[]; stopIfTrue?: boolean; rule: Record<string, unknown> }[], tbl: StyleTable) {
  let prio = 1;
  const out: string[] = [];
  const cfvo = (v: { type?: string; value?: unknown }) => {
    const t = v?.type ?? 'num';
    if (t === 'min' || t === 'max') return `<cfvo type="${t}"/>`;
    const val = t === 'formula' ? String(v.value ?? '').replace(/^=/, '') : String(v.value ?? 0);
    return `<cfvo type="${t === 'formula' ? 'formula' : t === 'percent' ? 'percent' : t === 'percentile' ? 'percentile' : 'num'}" val="${esc(val)}"/>`;
  };
  for (const r of rules) {
    if (!r.ranges?.length) continue;
    const sq = r.ranges.map(rangeRef).join(' ');
    const tl = refOf(r.ranges[0].startRow, r.ranges[0].startColumn);
    const x = r.rule; const st = r.stopIfTrue ? ' stopIfTrue="1"' : '';
    let body = '';
    if (x.type === 'highlightCell') {
      const d = () => tbl.dxf(x.style as Style);
      const sub = x.subType as string, op = x.operator as string;
      if (sub === 'number') {
        const v = x.value as number | [number, number];
        const fs = Array.isArray(v) ? `<formula>${v[0]}</formula><formula>${v[1]}</formula>` : `<formula>${v ?? 0}</formula>`;
        body = `<cfRule type="cellIs" dxfId="${d()}" priority="${prio}" operator="${op}"${st}>${fs}</cfRule>`;
      } else if (sub === 'text') {
        const v = String(x.value ?? '').replace(/"/g, '""');
        const fx: Record<string, string> = {
          containsText: `NOT(ISERROR(SEARCH("${v}",${tl})))`, notContainsText: `ISERROR(SEARCH("${v}",${tl}))`,
          beginsWith: `LEFT(${tl},LEN("${v}"))="${v}"`, endsWith: `RIGHT(${tl},LEN("${v}"))="${v}"`,
          containsBlanks: `LEN(TRIM(${tl}))=0`, notContainsBlanks: `LEN(TRIM(${tl}))>0`,
          containsErrors: `ISERROR(${tl})`, notContainsErrors: `NOT(ISERROR(${tl}))`,
        };
        if (op === 'equal' || op === 'notEqual') body = `<cfRule type="cellIs" dxfId="${d()}" priority="${prio}" operator="${op}"${st}><formula>"${esc(v)}"</formula></cfRule>`;
        else if (fx[op]) body = `<cfRule type="${op}" dxfId="${d()}" priority="${prio}"${['containsText', 'notContainsText', 'beginsWith', 'endsWith'].includes(op) ? ` operator="${op === 'containsText' ? 'containsText' : op === 'notContainsText' ? 'notContains' : op}" text="${esc(String(x.value ?? ''))}"` : ''}${st}><formula>${esc(fx[op])}</formula></cfRule>`;
      } else if (sub === 'formula') {
        body = `<cfRule type="expression" dxfId="${d()}" priority="${prio}"${st}><formula>${esc(String(x.value ?? '').replace(/^=/, ''))}</formula></cfRule>`;
      } else if (sub === 'duplicateValues' || sub === 'uniqueValues') {
        body = `<cfRule type="${sub}" dxfId="${d()}" priority="${prio}"${st}/>`;
      } else if (sub === 'rank') {
        body = `<cfRule type="top10" dxfId="${d()}" priority="${prio}" rank="${x.value ?? 10}"${x.isBottom ? ' bottom="1"' : ''}${x.isPercent ? ' percent="1"' : ''}${st}/>`;
      } else if (sub === 'average') {
        const below = op === 'lessThan' || op === 'lessThanOrEqual', eq = op === 'greaterThanOrEqual' || op === 'lessThanOrEqual';
        body = `<cfRule type="aboveAverage" dxfId="${d()}" priority="${prio}"${below ? ' aboveAverage="0"' : ''}${eq ? ' equalAverage="1"' : ''}${st}/>`;
      } else if (sub === 'timePeriod') {
        body = `<cfRule type="timePeriod" dxfId="${d()}" priority="${prio}" timePeriod="${op}"${st}><formula>TODAY()</formula></cfRule>`;
      }
    } else if (x.type === 'colorScale') {
      const cfg = [...(x.config as { index: number; color: string; value: { type?: string; value?: unknown } }[])].sort((a, b) => a.index - b.index);
      body = `<cfRule type="colorScale" priority="${prio}"><colorScale>${cfg.map((c) => cfvo(c.value)).join('')}${cfg.map((c) => `<color rgb="${hex8({ rgb: c.color }) ?? 'FFFFFFFF'}"/>`).join('')}</colorScale></cfRule>`;
    } else if (x.type === 'dataBar') {
      const c = x.config as { min: { type?: string; value?: unknown }; max: { type?: string; value?: unknown }; positiveColor: string };
      body = `<cfRule type="dataBar" priority="${prio}"><dataBar${x.isShowValue === false ? ' showValue="0"' : ''}>${cfvo(c.min)}${cfvo(c.max)}<color rgb="${hex8({ rgb: c.positiveColor }) ?? 'FF638EC6'}"/></dataBar></cfRule>`;
    }
    if (body) { out.push(`<conditionalFormatting sqref="${sq}">${body}</conditionalFormatting>`); prio++; }
  }
  return out.join('');
}
function dvXml(rules: Record<string, unknown>[]) {
  const out: string[] = [];
  const f = (v: unknown) => String(v ?? '').replace(/^=/, '');
  for (const r of rules) {
    const ranges = r.ranges as { startRow: number; endRow: number; startColumn: number; endColumn: number }[];
    let type = String(r.type);
    if (!ranges?.length || type === 'none' || type === 'checkbox') continue;
    if (type === 'listMultiple') type = 'list';
    if (!['list', 'whole', 'decimal', 'date', 'time', 'textLength', 'custom'].includes(type)) continue;
    let f1 = '', f2 = '';
    if (type === 'list') {
      const v = String(r.formula1 ?? '');
      f1 = v.startsWith('=') ? v.slice(1) : `"${v}"`;
    } else {
      f1 = f(r.formula1); if (r.formula2 != null && r.formula2 !== '') f2 = f(r.formula2);
    }
    const es = r.errorStyle === 2 ? ' errorStyle="warning"' : r.errorStyle === 0 ? ' errorStyle="information"' : '';
    const op = type !== 'list' && type !== 'custom' && r.operator && r.operator !== 'between' ? ` operator="${r.operator}"` : '';
    out.push(`<dataValidation type="${type}"${op}${es}${r.allowBlank ? ' allowBlank="1"' : ''}${r.showInputMessage ? ' showInputMessage="1"' : ''}${r.showErrorMessage ? ' showErrorMessage="1"' : ''}`
      + `${r.errorTitle ? ` errorTitle="${esc(String(r.errorTitle))}"` : ''}${r.error ? ` error="${esc(String(r.error))}"` : ''}${r.promptTitle ? ` promptTitle="${esc(String(r.promptTitle))}"` : ''}${r.prompt ? ` prompt="${esc(String(r.prompt))}"` : ''}`
      + ` sqref="${ranges.map(rangeRef).join(' ')}">${f1 ? `<formula1>${esc(f1)}</formula1>` : ''}${f2 ? `<formula2>${esc(f2)}</formula2>` : ''}</dataValidation>`);
  }
  return out.length ? `<dataValidations count="${out.length}">${out.join('')}</dataValidations>` : '';
}

type UFilterCol = { colId: number; filters?: { filters?: string[]; blank?: boolean }; customFilters?: { and?: number; customFilters?: { operator?: string; val?: unknown }[] }; colorFilters?: { cellFillColors?: (string | null)[]; cellTextColors?: string[] } };
/** Bộ lọc của Univer -> <autoFilter> của Excel (kèm điều kiện từng cột) */
function autoFilterXml(f: { ref: { startRow: number; endRow: number; startColumn: number; endColumn: number }; filterColumns?: UFilterCol[] }, tbl: StyleTable) {
  const cols = (f.filterColumns ?? []).filter((c) => c.colId >= f.ref.startColumn && c.colId <= f.ref.endColumn)
    .sort((a, b) => a.colId - b.colId).map((c) => {
      let body = '';
      if (c.filters) {
        body = `<filters${c.filters.blank ? ' blank="1"' : ''}>${(c.filters.filters ?? []).map((v) => `<filter val="${esc(String(v))}"/>`).join('')}</filters>`;
      } else if (c.customFilters?.customFilters?.length) {
        body = `<customFilters${c.customFilters.and ? ' and="1"' : ''}>${c.customFilters.customFilters.map((x) => `<customFilter${x.operator ? ` operator="${x.operator}"` : ''} val="${esc(String(x.val ?? ''))}"/>`).join('')}</customFilters>`;
      } else if (c.colorFilters) {
        // Excel lọc theo một màu mỗi cột: màu nền ô hoặc màu chữ
        const fill = c.colorFilters.cellFillColors?.find((x) => x), text = c.colorFilters.cellTextColors?.find((x) => x);
        if (fill) body = `<colorFilter dxfId="${tbl.dxf({ bg: { rgb: fill } })}"/>`;
        else if (text) body = `<colorFilter dxfId="${tbl.dxf({ cl: { rgb: text } })}" cellColor="0"/>`;
      }
      return body ? `<filterColumn colId="${c.colId - f.ref.startColumn}">${body}</filterColumn>` : '';
    }).join('');
  return cols ? `<autoFilter ref="${rangeRef(f.ref)}">${cols}</autoFilter>` : `<autoFilter ref="${rangeRef(f.ref)}"/>`;
}

/** Ghi định dạng ô, cố định ô, màu thẻ, ẩn lưới, định dạng có điều kiện, xác thực dữ liệu vào tệp xlsx của SheetJS */
export async function patchXlsxFormat(buf: ArrayBuffer, wbData: UWorkbook): Promise<ArrayBuffer> {
  const zip = await JSZip.loadAsync(buf);
  const wbXmlPath = 'xl/workbook.xml';
  let wbXml = await zip.file(wbXmlPath)?.async('string');
  if (!wbXml) return buf;
  const wbRels = rels(await zip.file('xl/_rels/workbook.xml.rels')?.async('string'));
  const sheetTags = [...wbXml.matchAll(/<sheet\b[^>]*\/>/g)].map((m) => m[0]);
  const named = wbData.styles ?? {};
  const styleOf = (s: string | Style | null | undefined): Style | null => (typeof s === 'string' ? named[s] ?? null : s ?? null);
  const first0 = wbData.sheets[wbData.sheetOrder[0]] as USheet | undefined;
  const defStyle = styleOf(first0?.defaultStyle) ?? {};
  const tbl = new StyleTable({ ff: defStyle.ff ?? 'Calibri', fs: defStyle.fs ?? 11 });
  const res = (name: string) => { try { return JSON.parse(wbData.resources?.find((r) => r.name === name)?.data || '{}'); } catch { return {}; } };
  const cfAll = res('SHEET_CONDITIONAL_FORMATTING_PLUGIN') as Record<string, never[]>;
  const dvAll = res('SHEET_DATA_VALIDATION_PLUGIN') as Record<string, Record<string, unknown>[]>;
  const fltAll = res('SHEET_FILTER_PLUGIN') as Record<string, { ref: { startRow: number; endRow: number; startColumn: number; endColumn: number }; filterColumns?: UFilterCol[] }>;

  for (let si = 0; si < wbData.sheetOrder.length && si < sheetTags.length; si++) {
    const id = wbData.sheetOrder[si];
    const sh = wbData.sheets[id] as USheet;
    const tag = sheetTags[si];
    const a = attrs(tag);
    const target = wbRels.get(a['r:id'] ?? a.id ?? '');
    if (!target) continue;
    const path = resolvePath(wbXmlPath, target);
    let xml = await zip.file(path)?.async('string');
    if (!xml) continue;
    const merged = (s: string | Style | null | undefined) => {
      const st = styleOf(s);
      return st ? { ...defStyle, ...st } : null;
    };
    // Kiểu đầy đủ của ô như đang thấy trên màn hình: mặc định < cột < hàng < ô (giống Univer khi vẽ, xem IS_ROW_STYLE_PRECEDE_COLUMN_STYLE).
    // Kiểu riêng của ô trong Univer thường chỉ có phần vừa đổi (gõ ngày: chỉ có định dạng số; tô màu: chỉ có nền), phông và căn lề vẫn
    // lấy từ cột / hàng. Trong tệp xlsx thì kiểu của ô thay hẳn kiểu cột / hàng, nên phải ghi đủ, nếu không ô thành phông mặc định.
    const full = (r: number, c: number, s: string | Style | null | undefined): Style | null => {
      const parts = [styleOf(sh.columnData?.[c]?.s), styleOf(sh.rowData?.[r]?.s), styleOf(s)].filter((x): x is Style => !!x);
      if (!parts.length) return null;
      const out: Style = { ...defStyle };
      for (const p of parts) for (const k of Object.keys(p)) if (p[k] !== undefined) out[k] = p[k];
      return out;
    };
    // --- Ô: viết lại thuộc tính s, thêm ô trống có định dạng (viền/nền) ---
    const seen = new Map<string, number>(); // cùng kiểu cột, hàng, ô thì cùng xf (tệp lớn có hàng trăm nghìn ô)
    const styleKey = (s: string | Style | null | undefined) => (typeof s === 'string' ? s : s ? JSON.stringify(s) : '');
    const colKeys = new Map<number, string>();
    for (const [c, v] of Object.entries(sh.columnData ?? {})) if (v?.s) colKeys.set(+c, styleKey(v.s));
    const xfAt = (r: number, c: number, s: string | Style | null | undefined) => {
      const key = `${colKeys.get(c) ?? ''}\n${styleKey(sh.rowData?.[r]?.s)}\n${styleKey(s)}`;
      let x = seen.get(key);
      if (x == null) seen.set(key, x = tbl.xf(full(r, c, s)));
      return x;
    };
    const want = new Map<string, number>(); // "r,c" -> xf
    for (const [rs, row] of Object.entries(sh.cellData ?? {})) for (const [cs, cell] of Object.entries(row ?? {})) {
      if (!styleOf(cell?.s)) continue; // ô không có kiểu riêng: lấy theo hàng / cột ở dưới
      const x = xfAt(+rs, +cs, cell!.s);
      if (x) want.set(`${rs},${cs}`, x);
    }
    const rowXf = new Map<number, number>();
    for (const [r, v] of Object.entries(sh.rowData ?? {})) { const x = tbl.xf(merged(v?.s)); if (x) rowXf.set(+r, x); }
    const colXf = new Map<number, number>();
    for (const [c, v] of Object.entries(sh.columnData ?? {})) { const x = tbl.xf(merged(v?.s)); if (x) colXf.set(+c, x); }
    // Nơi hàng và cột có kiểu giao nhau: xlsx chỉ lấy kiểu của hàng, nên ghi hẳn ô trống khi phần của cột còn thấy được
    for (const [r, rx] of rowXf) for (const c of colXf.keys()) {
      const k = `${r},${c}`, x = want.has(k) ? rx : xfAt(r, c, null);
      if (x !== rx) want.set(k, x);
    }
    // Phông mặc định của trang (vd. Times New Roman 12) cho ô không có kiểu riêng
    const baseXf = Object.keys(defStyle).length && (defStyle.ff !== tbl.defFont.ff || defStyle.fs !== tbl.defFont.fs) ? tbl.xf(defStyle) : 0;
    const sdM = /<sheetData\b[^>]*>([\s\S]*?)<\/sheetData>|<sheetData\b[^>]*\/>/.exec(xml);
    if (sdM) {
      const rows = new Map<number, { a: string; cells: Map<number, string> }>();
      for (const rm of (sdM[1] ?? '').matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
        const r = +(attrs(rm[1]).r ?? 0) - 1;
        const cells = new Map<number, string>();
        for (const cm of (rm[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
          const ref = attrs(cm[1]).r; const p = ref ? decodeRef(ref) : null; if (!p) continue;
          const x = want.get(`${r},${p.c}`) ?? rowXf.get(r) ?? colXf.get(p.c) ?? baseXf;
          const at = cm[1].replace(/\s+s="\d+"/, '') + (x ? ` s="${x}"` : '');
          // Chữ nhiều kiểu trong ô: ghi thành chuỗi nội dòng có từng đoạn (SheetJS chỉ ghi chữ thường)
          const cd = (sh.cellData?.[r] as Record<number, { p?: UDoc; f?: string; s?: string | Style | null }> | undefined)?.[p.c];
          const rich = cd?.p && !cd.f ? richXml(cd.p, full(r, p.c, cd.s) ?? defStyle) : '';
          if (rich) { cells.set(p.c, `<c${at.replace(/\s+t="[^"]*"/, '')} t="inlineStr"><is>${rich}</is></c>`); continue; }
          cells.set(p.c, cm[2] != null ? `<c${at}>${cm[2]}</c>` : `<c${at}/>`);
        }
        rows.set(r, { a: rm[1].replace(/\s+(s|customFormat|spans)="[^"]*"/g, ''), cells });
      }
      for (const [k, x] of want) {
        const [r, c] = k.split(',').map(Number);
        const row = rows.get(r) ?? { a: ` r="${r + 1}"`, cells: new Map() };
        rows.set(r, row);
        if (!row.cells.has(c)) row.cells.set(c, `<c r="${refOf(r, c)}" s="${x}"/>`);
      }
      for (const [r] of rowXf) if (!rows.has(r)) rows.set(r, { a: ` r="${r + 1}"`, cells: new Map() });
      const body = [...rows.entries()].sort((p, q) => p[0] - q[0]).map(([r, row]) => {
        const rx = rowXf.get(r);
        const cells = [...row.cells.entries()].sort((p, q) => p[0] - q[0]).map((e) => e[1]).join('');
        const at = row.a + (rx ? ` s="${rx}" customFormat="1"` : '');
        return cells ? `<row${at}>${cells}</row>` : `<row${at}/>`;
      }).join('');
      xml = xml.slice(0, sdM.index) + `<sheetData>${body}</sheetData>` + xml.slice(sdM.index + sdM[0].length);
      // Cập nhật vùng dữ liệu
      let maxR = 0, maxC = 0;
      for (const [r, row] of rows) { maxR = Math.max(maxR, r); for (const c of row.cells.keys()) maxC = Math.max(maxC, c); }
      xml = xml.replace(/<dimension\b[^>]*\/>/, `<dimension ref="A1:${refOf(maxR, maxC)}"/>`);
    }
    // --- Cột có kiểu ---
    if (colXf.size) {
      const cols = new Map<number, Record<string, string>>();
      for (const c of elems(first(xml, 'cols')?.body ?? '', 'col')) for (let i = +c.a.min - 1; i <= +c.a.max - 1 && i < 16384; i++) cols.set(i, { ...c.a });
      for (const [c, x] of colXf) cols.set(c, { ...(cols.get(c) ?? { width: '9.140625' }), style: String(x) });
      const list = [...cols.entries()].sort((p, q) => p[0] - q[0]).map(([c, at]) => {
        const { min: _a, max: _b, ...rest } = at; void _a; void _b;
        return `<col min="${c + 1}" max="${c + 1}"${Object.entries(rest).map(([k, v]) => ` ${k}="${esc(v)}"`).join('')}/>`;
      }).join('');
      xml = /<cols\b/.test(xml) ? xml.replace(/<cols\b[\s\S]*?<\/cols>|<cols\b[^>]*\/>/, `<cols>${list}</cols>`) : insertBefore(xml, `<cols>${list}</cols>`, ['sheetData']);
    }
    // --- Khung nhìn: cố định ô, ẩn lưới ---
    const fz = sh.freeze;
    const fx = fz && fz.xSplit > 0 ? fz.xSplit : 0, fy = fz && fz.ySplit > 0 ? fz.ySplit : 0;
    const hideGrid = sh.showGridlines === 0;
    if (fx || fy || hideGrid) {
      const pane = fx || fy
        ? `<pane${fx ? ` xSplit="${fx}"` : ''}${fy ? ` ySplit="${fy}"` : ''} topLeftCell="${refOf(fy, fx)}" activePane="${fx && fy ? 'bottomRight' : fy ? 'bottomLeft' : 'topRight'}" state="frozen"/>`
        : '';
      const view = `<sheetViews><sheetView${hideGrid ? ' showGridLines="0"' : ''}${si === 0 ? ' tabSelected="1"' : ''} workbookViewId="0">${pane}</sheetView></sheetViews>`;
      xml = /<sheetViews\b/.test(xml) ? xml.replace(/<sheetViews\b[\s\S]*?<\/sheetViews>|<sheetViews\b[^>]*\/>/, view) : insertBefore(xml, view, ['sheetFormatPr', 'cols', 'sheetData']);
    }
    // --- Chiều cao hàng mặc định (SheetJS không ghi): giữ như tệp gốc để hàng không bị thấp đi sau khi lưu ---
    const drh = sh.defaultRowHeight;
    if (drh && Math.abs(drh - 20) > 0.5 && !/<sheetFormatPr\b/.test(xml)) {
      xml = insertBefore(xml, `<sheetFormatPr defaultRowHeight="${+(drh * 0.75).toFixed(2)}" customHeight="1"/>`, ['cols', 'sheetData']);
    }
    // --- Màu thẻ trang tính ---
    const tab = sh.tabColor ? hex8({ rgb: sh.tabColor }) : undefined;
    if (tab) {
      const tc = `<tabColor rgb="${tab}"/>`;
      if (/<sheetPr\b[^>]*\/>/.test(xml)) xml = xml.replace(/<sheetPr\b([^>]*)\/>/, `<sheetPr$1>${tc}</sheetPr>`);
      else if (/<sheetPr\b/.test(xml)) xml = xml.replace(/<tabColor\b[^>]*\/>/, '').replace(/(<sheetPr\b[^>]*>)/, `$1${tc}`);
      else xml = xml.replace(/(<worksheet\b[^>]*>)/, `$1<sheetPr>${tc}</sheetPr>`);
    }
    // --- Định dạng có điều kiện, xác thực dữ liệu ---
    const cf = cfXml([...(cfAll[id] ?? []), ...((sh as { custom?: { glCfKeep?: never[] } }).custom?.glCfKeep ?? [])], tbl);
    if (cf) xml = insertBefore(xml.replace(/<conditionalFormatting\b[\s\S]*?<\/conditionalFormatting>/g, ''), cf, AFTER_CF);
    const dv = dvXml(dvAll[id] ?? []);
    if (dv) xml = insertBefore(xml.replace(/<dataValidations\b[\s\S]*?<\/dataValidations>/, ''), dv, AFTER_DV);
    // --- Bộ lọc: SheetJS chỉ ghi <autoFilter ref/>, thêm điều kiện lọc của từng cột ---
    const flt = fltAll[id];
    if (flt?.ref && /<autoFilter\b/.test(xml)) {
      try { xml = xml.replace(/<autoFilter\b[^>]*\/>|<autoFilter\b[\s\S]*?<\/autoFilter>/, autoFilterXml(flt, tbl)); } catch (e) { console.warn('autoFilter', e); }
    }
    zip.file(path, xml);
    // --- Trang tính ẩn ---
    if (sh.hidden) wbXml = wbXml.replace(tag, tag.replace(/\s+state="[^"]*"/, '').replace(/\/>$/, ' state="hidden"/>'));
  }
  zip.file(wbXmlPath, wbXml);
  // styles.xml mới; bảo đảm có trong gói
  zip.file('xl/styles.xml', tbl.xml());
  let ct = await zip.file('[Content_Types].xml')?.async('string') ?? '';
  if (!/PartName="\/xl\/styles\.xml"/.test(ct)) {
    ct = ct.replace('</Types>', '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>');
    zip.file('[Content_Types].xml', ct);
  }
  const wr = await zip.file('xl/_rels/workbook.xml.rels')?.async('string');
  if (wr && !/styles\.xml/.test(wr)) {
    let n = 1; while (wr.includes(`Id="rIdS${n}"`)) n++;
    zip.file('xl/_rels/workbook.xml.rels', wr.replace('</Relationships>', `<Relationship Id="rIdS${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`));
  }
  for (const p of Object.keys(zip.files)) if (zip.files[p].dir) delete zip.files[p];
  return zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
}
