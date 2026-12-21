// Chỉnh sửa PDF cơ bản: thêm chữ, thêm ảnh, che (xoá) vùng, sửa dòng chữ có sẵn, thao tác trang.
// Chỉ dùng thư viện mã nguồn mở: pdf-lib + @pdf-lib/fontkit (MIT), phông Arimo/Tinos (SIL OFL 1.1).
// Toạ độ của các đối tượng là "điểm nhìn": đơn vị pt, gốc trên-trái của trang như đang hiển thị (đã tính xoay trang).
import { PDFDocument, PDFFont, PDFPage, rgb, pushGraphicsState, popGraphicsState, concatTransformationMatrix } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

export type FontFamily = 'sans' | 'serif';
export interface Box { x: number; y: number; w: number; h: number }
export interface TextStyle { family: FontFamily; size: number; color: string; bold: boolean; italic: boolean }
interface Base { id: string; page: number; x: number; y: number }
/** Hộp chữ. `cover`: vùng chữ gốc bị che khi sửa một dòng chữ có sẵn. */
export interface TextEdit extends Base, TextStyle { kind: 'text'; text: string; cover?: Box & { color: string } }
export interface ImageEdit extends Base { kind: 'image'; w: number; h: number; bytes: Uint8Array; mime: 'image/png' | 'image/jpeg'; url: string }
export interface CoverEdit extends Base { kind: 'cover'; w: number; h: number; color: string }
export type EditObj = TextEdit | ImageEdit | CoverEdit;

/** Giãn dòng của hộp chữ (lần cỡ chữ) */
export const LINE = 1.2;
/** Khoảng từ mép trên dòng đến đường chân chữ (lần cỡ chữ), theo số đo của phông với giãn dòng LINE */
export const BASELINE: Record<FontFamily, number> = { sans: 0.9467, serif: 0.9374 };
export const FONT_LABEL: Record<FontFamily, string> = { sans: 'Arimo (Arial)', serif: 'Tinos (Times New Roman)' };
/** Tên phông CSS dùng để hiện hộp chữ trên trang, cùng tệp phông sẽ nhúng vào PDF */
export const CSS_FAMILY: Record<FontFamily, string> = { sans: 'GL PDF Sans', serif: 'GL PDF Serif' };

const fontFile = (f: FontFamily, bold: boolean, italic: boolean) =>
  `${f === 'sans' ? 'Arimo' : 'Tinos'}-${bold ? 'Bold' : ''}${italic ? 'Italic' : ''}${!bold && !italic ? 'Regular' : ''}.ttf`;

let fontBase = '';
/** Thư mục chứa tệp phông (scripts/pdfjs-assets.mjs chép vào public/pdfjs/fonts/) */
export function setFontBase(url: string) { fontBase = url; }
const fontCache = new Map<string, Promise<Uint8Array>>();
let fontLoader = (file: string): Promise<Uint8Array> => fetch(fontBase + file).then(async (r) => {
  if (!r.ok) throw new Error(`Font ${file}: HTTP ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
});
/** Dùng khi kiểm thử ngoài trình duyệt */
export function setFontLoader(f: (file: string) => Promise<Uint8Array>) { fontLoader = f; fontCache.clear(); }
function fontBytes(file: string) {
  let p = fontCache.get(file);
  if (!p) { p = fontLoader(file); fontCache.set(file, p); p.catch(() => fontCache.delete(file)); }
  return p;
}

let cssReady: Promise<void> | null = null;
/** Nạp 8 kiểu phông vào trang để hộp chữ hiện đúng như khi ghi vào PDF */
export function loadEditFonts(): Promise<void> {
  cssReady ??= (async () => {
    const jobs: Promise<unknown>[] = [];
    for (const f of ['sans', 'serif'] as const) for (const bold of [false, true]) for (const italic of [false, true]) {
      jobs.push(fontBytes(fontFile(f, bold, italic)).then((b) => {
        const face = new FontFace(CSS_FAMILY[f], b.slice().buffer, { weight: bold ? '700' : '400', style: italic ? 'italic' : 'normal' });
        document.fonts.add(face);
        return face.load();
      }));
    }
    await Promise.all(jobs);
  })();
  cssReady.catch(() => { cssReady = null; });
  return cssReady;
}

/**
 * Rút gọn tệp phông TrueType: giữ nguyên số thứ tự glyph, chỉ giữ hình vẽ của các glyph cần dùng
 * (và các glyph thành phần của chữ ghép dấu), bỏ các bảng không cần khi nhúng vào PDF.
 * Tự làm vì bộ rút gọn có sẵn của fontkit làm mất chữ với Arimo/Tinos.
 */
export function trimFont(src: Uint8Array, gids: Iterable<number>): Uint8Array {
  const dv = new DataView(src.buffer, src.byteOffset, src.byteLength);
  const tables = new Map<string, Uint8Array>();
  for (let i = 0, n = dv.getUint16(4); i < n; i++) {
    const o = 12 + i * 16, tag = String.fromCharCode(src[o], src[o + 1], src[o + 2], src[o + 3]);
    tables.set(tag, src.subarray(dv.getUint32(o + 8), dv.getUint32(o + 8) + dv.getUint32(o + 12)));
  }
  const head = tables.get('head'), maxp = tables.get('maxp'), loca = tables.get('loca'), glyf = tables.get('glyf');
  if (!head || !maxp || !loca || !glyf) return src; // không phải phông TrueType (glyf): nhúng nguyên tệp
  const view = (t: Uint8Array) => new DataView(t.buffer, t.byteOffset, t.byteLength);
  const count = view(maxp).getUint16(4), long = view(head).getInt16(50) === 1, lv = view(loca), gv = view(glyf);
  const at = (g: number) => (long ? lv.getUint32(g * 4) : lv.getUint16(g * 2) * 2);
  const keep = new Set<number>([0]);
  const add = (g: number) => {
    if (g >= count || keep.has(g)) return;
    keep.add(g);
    const a = at(g), b = at(g + 1);
    if (b - a < 10 || gv.getInt16(a) >= 0) return;
    for (let p = a + 10; p + 4 <= b;) { // glyph ghép: giữ cả các glyph thành phần
      const flags = gv.getUint16(p); add(gv.getUint16(p + 2));
      p += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0);
      if (!(flags & 0x20)) break;
    }
  };
  for (const g of gids) add(g);
  const newLoca = new Uint8Array((count + 1) * 4), nl = view(newLoca), parts: Uint8Array[] = [];
  let pos = 0;
  for (let g = 0; g < count; g++) {
    nl.setUint32(g * 4, pos);
    if (!keep.has(g)) continue;
    const d = glyf.subarray(at(g), at(g + 1));
    parts.push(d); pos += d.length;
    if (pos % 4) { parts.push(new Uint8Array(4 - (pos % 4))); pos += 4 - (pos % 4); }
  }
  nl.setUint32(count * 4, pos);
  const newGlyf = new Uint8Array(pos);
  parts.reduce((o, d) => { newGlyf.set(d, o); return o + d.length; }, 0);
  const newHead = head.slice();
  view(newHead).setInt16(50, 1); view(newHead).setUint32(8, 0);
  const out = new Map<string, Uint8Array>([['head', newHead], ['loca', newLoca], ['glyf', newGlyf]]);
  for (const tag of ['OS/2', 'cmap', 'cvt ', 'fpgm', 'hhea', 'hmtx', 'maxp', 'name', 'prep']) { const t = tables.get(tag); if (t) out.set(tag, t); }
  const post = tables.get('post');
  if (post && post.length >= 32) { const p3 = post.slice(0, 32); view(p3).setUint32(0, 0x00030000); out.set('post', p3); } // bỏ bảng tên glyph
  const tags = [...out.keys()].sort();
  const n = tags.length, pow = 2 ** Math.floor(Math.log2(n));
  let size = 12 + n * 16;
  const offs = tags.map((tag) => { const o = size; size += (out.get(tag)!.length + 3) & ~3; return o; });
  const file = new Uint8Array(size), fv = view(file);
  const sum = (b: Uint8Array) => { let s = 0; const v = view(b); for (let i = 0; i + 4 <= b.length; i += 4) s = (s + v.getUint32(i)) >>> 0; return s; };
  fv.setUint32(0, 0x00010000); fv.setUint16(4, n); fv.setUint16(6, pow * 16); fv.setUint16(8, Math.log2(pow)); fv.setUint16(10, n * 16 - pow * 16);
  tags.forEach((tag, i) => {
    const t = out.get(tag)!, o = 12 + i * 16;
    file.set(t, offs[i]);
    for (let c = 0; c < 4; c++) file[o + c] = tag.charCodeAt(c);
    fv.setUint32(o + 4, sum(file.subarray(offs[i], offs[i] + ((t.length + 3) & ~3)))); fv.setUint32(o + 8, offs[i]); fv.setUint32(o + 12, t.length);
  });
  fv.setUint32(offs[tags.indexOf('head')] + 8, (0xb1b0afba - sum(file)) >>> 0);
  return file;
}

const hex = (c: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(c); const n = m ? parseInt(m[1], 16) : 0; return rgb((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
export const hasContent = (e: EditObj) => e.kind !== 'text' || !!e.text.trim() || !!e.cover;
export const textLines = (s: string) => s.replace(/\r/g, '').replace(/\t/g, '    ').split('\n');

async function load(data: ArrayBuffer | Uint8Array) {
  try { return await PDFDocument.load(data, { updateMetadata: false }); }
  catch (e) { throw new Error(/encrypt/i.test(String(e)) ? 'PDF_ENCRYPTED' : (e as Error).message); }
}
const out = async (doc: PDFDocument) => (await doc.save()).buffer as ArrayBuffer;

/** Khung nhìn của trang giống PDF.js: CropBox cắt trong MediaBox */
function viewBox(page: PDFPage) {
  const m = page.getMediaBox(), c = page.getCropBox();
  const x0 = Math.max(m.x, c.x), y0 = Math.max(m.y, c.y), x1 = Math.min(m.x + m.width, c.x + c.width), y1 = Math.min(m.y + m.height, c.y + c.height);
  return x1 > x0 && y1 > y0 ? { x0, y0, x1, y1 } : { x0: m.x, y0: m.y, x1: m.x + m.width, y1: m.y + m.height };
}
/** Điểm nhìn (gốc trên-trái, đã xoay `rot` độ theo chiều kim đồng hồ) -> toạ độ PDF */
export function viewToPdf(b: { x0: number; y0: number; x1: number; y1: number }, rot: number, vx: number, vy: number): [number, number] {
  switch (((rot % 360) + 360) % 360) {
    case 90: return [b.x0 + vy, b.y0 + vx];
    case 180: return [b.x1 - vx, b.y0 + vy];
    case 270: return [b.x1 - vy, b.y1 - vx];
    default: return [b.x0 + vx, b.y1 - vy];
  }
}

/**
 * Ghi các đối tượng chỉnh sửa vào nội dung trang. Tệp được viết lại (chữ ký số cũ, nếu có, sẽ mất hiệu lực).
 * `extraRotation`: góc xoay đang chờ của trình xem (chưa ghi vào tệp) mà các toạ độ đã tính theo.
 */
export async function applyEdits(data: ArrayBuffer, edits: EditObj[], extraRotation = 0): Promise<ArrayBuffer> {
  const list = edits.filter(hasContent);
  if (!list.length) return data;
  const doc = await load(data);
  doc.registerFontkit(fontkit);
  // Mỗi kiểu phông chỉ nhúng các chữ thực sự dùng (xem trimFont), nên tệp chỉ tăng vài chục KB
  const chars = new Map<string, Set<number>>();
  for (const e of list) {
    if (e.kind !== 'text') continue;
    const file = fontFile(e.family, e.bold, e.italic);
    const set = chars.get(file) ?? new Set<number>();
    for (const ch of textLines(e.text).join('')) set.add(ch.codePointAt(0)!);
    chars.set(file, set);
  }
  const fonts = new Map<string, Promise<PDFFont>>();
  const font = (s: TextStyle) => {
    const file = fontFile(s.family, s.bold, s.italic);
    let p = fonts.get(file);
    if (!p) {
      p = fontBytes(file).then((b) => {
        const fk = fontkit.create(b as unknown as Parameters<typeof fontkit.create>[0]);
        const gids = [...(chars.get(file) ?? [])].map((cp) => fk.glyphForCodePoint(cp).id);
        return doc.embedFont(trimFont(b, gids), { subset: false });
      });
      fonts.set(file, p);
    }
    return p;
  };
  const pages = doc.getPages();
  for (const e of list) {
    const page = pages[e.page];
    if (!page) continue;
    const vb = viewBox(page), rot = page.getRotation().angle + extraRotation;
    /** Vẽ trong hệ toạ độ riêng của một khung: gốc ở góc dưới-trái của khung như đang nhìn, trục y hướng lên */
    const frame = async (b: Box, draw: () => void | Promise<void>) => {
      const o = viewToPdf(vb, rot, b.x, b.y + b.h), ex = viewToPdf(vb, rot, b.x + 1, b.y + b.h), ey = viewToPdf(vb, rot, b.x, b.y + b.h - 1);
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(ex[0] - o[0], ex[1] - o[1], ey[0] - o[0], ey[1] - o[1], o[0], o[1]));
      try { await draw(); } finally { page.pushOperators(popGraphicsState()); }
    };
    if (e.kind === 'cover') {
      await frame(e, () => page.drawRectangle({ x: 0, y: 0, width: e.w, height: e.h, color: hex(e.color) }));
    } else if (e.kind === 'image') {
      const img = e.mime === 'image/jpeg' ? await doc.embedJpg(e.bytes) : await doc.embedPng(e.bytes);
      await frame(e, () => page.drawImage(img, { x: 0, y: 0, width: e.w, height: e.h }));
    } else {
      const c = e.cover;
      if (c) await frame(c, () => page.drawRectangle({ x: 0, y: 0, width: c.w, height: c.h, color: hex(c.color) }));
      if (!e.text.trim()) continue;
      const f = await font(e), lines = textLines(e.text), h = lines.length * e.size * LINE;
      await frame({ x: e.x, y: e.y, w: 0, h }, () => {
        lines.forEach((ln, i) => {
          if (ln) page.drawText(ln, { x: 0, y: h - (BASELINE[e.family] + i * LINE) * e.size, size: e.size, font: f, color: hex(e.color) });
        });
      });
    }
  }
  return out(doc);
}

/* ---------------- Thao tác trang ---------------- */
export async function deletePage(data: ArrayBuffer, index: number): Promise<ArrayBuffer> {
  const doc = await load(data);
  if (doc.getPageCount() < 2) throw new Error('PDF_LAST_PAGE');
  doc.removePage(index);
  return out(doc);
}
/** Chuyển trang `index` đến vị trí `to` */
export async function movePage(data: ArrayBuffer, index: number, to: number): Promise<ArrayBuffer> {
  const doc = await load(data);
  const n = doc.getPageCount();
  if (to < 0 || to >= n || to === index) return data;
  const [copy] = await doc.copyPages(doc, [index]);
  doc.removePage(index);
  doc.insertPage(to, copy);
  return out(doc);
}
/** Chèn một trang trắng cùng khổ ngay sau trang `index` */
export async function insertBlankPage(data: ArrayBuffer, index: number): Promise<ArrayBuffer> {
  const doc = await load(data);
  const ref = doc.getPage(Math.min(index, doc.getPageCount() - 1));
  const vb = viewBox(ref), turned = ref.getRotation().angle % 180 !== 0;
  const w = vb.x1 - vb.x0, h = vb.y1 - vb.y0;
  doc.insertPage(index + 1, turned ? [h, w] : [w, h]);
  return out(doc);
}
/**
 * Thay trang `index` bằng ảnh chụp của chính nó (JPEG, đã xoay đúng chiều đang nhìn).
 * Sau bước này chữ và hình nằm dưới các vùng che không còn trong tệp.
 */
export async function flattenPage(data: ArrayBuffer, index: number, jpeg: Uint8Array, wPt: number, hPt: number): Promise<ArrayBuffer> {
  const doc = await load(data);
  const img = await doc.embedJpg(jpeg);
  doc.removePage(index);
  doc.insertPage(index, [wPt, hPt]).drawImage(img, { x: 0, y: 0, width: wPt, height: hPt });
  return out(doc);
}
