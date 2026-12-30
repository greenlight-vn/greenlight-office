// Dán từ Văn bản (ONLYOFFICE) sang Bảng tính. Cách đọc HTML có sẵn của Univer dồn mọi đoạn văn vào một ô, ghi tên phông kèm dấu nháy,
// bỏ phần lẻ của cỡ chữ (11,5 thành 11) và đoán sai số. Ở đây đọc như Excel: mỗi đoạn một hàng, mỗi ô của bảng một ô.
import type { IBorderStyleData, IDocumentData, IStyleData } from '@univerjs/presets';
import type { SrcCell } from './sheetPaste';
import { richDoc, type RichRun } from './xlsxStyles';

export interface WordCells { rows: number; cols: number; cell(r: number, c: number): SrcCell }

type Font = Pick<IStyleData, 'ff' | 'fs' | 'bl' | 'it' | 'ul' | 'st' | 'cl' | 'va' | 'bg'>;
const NUMBER = 2, STRING = 1; // CellValueType
const firstFont = (x: string) => (x.split(',')[0] ?? '').trim().replace(/^["']+|["']+$/g, '');
const points = (x: string) => { const n = parseFloat(x); return !(n > 0) ? undefined : /px\s*$/i.test(x) ? Math.round(n * 75) / 100 : /pt\s*$/i.test(x) ? n : undefined; };
const colour = (x: string) => (x && !/^(transparent|inherit|initial|auto|none)$/i.test(x) ? { rgb: x } : undefined);

/* ---------------- Số ---------------- */
const VN = /^(-?)([$€£¥₫]\s?)?(\d{1,3}(?:\.\d{3})+|\d+)(,\d+)?(\s?(?:%|₫|đ|VNĐ|VND|USD|[$€£¥]))?$/i;
const US = /^(-?)([$€£¥₫]\s?)?(\d{1,3}(?:,\d{3})+)(\.\d+)(\s?(?:%|₫|đ|VNĐ|VND|USD|[$€£¥]))?$/i;
const DATE = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/;
/**
 * Đọc số, tiền, phần trăm, ngày kiểu Việt Nam và giữ đúng cách viết. Không chắc thì để là chữ: mã có số 0 ở đầu, dãy dài hơn 11 chữ số
 * (số tài khoản, CCCD), "1234.5" hay "1.5" (có thể là số mục).
 */
export function readNumber(raw: string): { v: number; pattern?: string } | null {
  const s = raw.replace(/\u00a0/g, ' ').trim();
  const d = DATE.exec(s);
  if (d) {
    const [day, month, year] = [+d[1], +d[2], +d[3]], at = new Date(Date.UTC(year, month - 1, day));
    if (year < 1901 || at.getUTCMonth() !== month - 1 || at.getUTCDate() !== day) return null;
    const sep = s.includes('/') ? '/' : '-';
    return { v: at.getTime() / 864e5 + 25569, pattern: [d[1].length > 1 ? 'dd' : 'd', d[2].length > 1 ? 'mm' : 'm', 'yyyy'].join(sep) };
  }
  const vn = VN.exec(s), m = vn ?? US.exec(s);
  if (!m) return null;
  const [, sign, before = '', whole, part = '', after = ''] = m, digits = whole.replace(/\D/g, ''), grouped = digits !== whole;
  if (/^0\d/.test(digits) || (!grouped && digits.length > 11) || digits.length + part.length > 16 || (before && after)) return null;
  const n = Number(`${sign}${digits}${part.replace(',', '.')}`), percent = after.trim() === '%';
  const quote = (x: string) => (x ? `"${x}"` : '');
  const body = (grouped ? '#,##0' : '0') + (part ? `.${'0'.repeat(part.length - 1)}` : '');
  const v = percent ? Number((n / 100).toPrecision(15)) : n;
  return !grouped && !part && !before && !after ? { v } : { v, pattern: quote(before) + body + (percent ? after : quote(after)) };
}

/* ---------------- Chữ ---------------- */
const TAGS: Record<string, Font> = { B: { bl: 1 }, STRONG: { bl: 1 }, I: { it: 1 }, EM: { it: 1 }, U: { ul: { s: 1 } }, S: { st: { s: 1 } }, STRIKE: { st: { s: 1 } }, DEL: { st: { s: 1 } }, SUB: { va: 2 }, SUP: { va: 3 } };
function fontOf(el: HTMLElement, from: Font): Font {
  const s = el.style, out: Font = { ...from, ...TAGS[el.tagName] };
  if (s.fontFamily) out.ff = firstFont(s.fontFamily);
  const size = points(s.fontSize); if (size) out.fs = size;
  if (s.fontWeight) out.bl = s.fontWeight === 'bold' || +s.fontWeight > 400 ? 1 : 0;
  if (s.fontStyle) out.it = s.fontStyle === 'italic' ? 1 : 0;
  const line = s.textDecorationLine || s.textDecoration;
  if (/underline/.test(line)) out.ul = { s: 1 };
  if (/line-through/.test(line)) out.st = { s: 1 };
  const cl = colour(s.color); if (cl) out.cl = cl;
  const bg = colour(s.backgroundColor); if (bg && el.tagName === 'SPAN') out.bg = bg;
  return out;
}
/** Các đoạn chữ cùng kiểu trong một đoạn văn, tiêu đề hoặc ô; mỗi đoạn văn bên trong bắt đầu một dòng mới. */
function runsOf(root: HTMLElement): RichRun[] {
  const out: RichRun[] = [];
  const add = (text: string, font: Font) => {
    const last = out[out.length - 1];
    if (last && JSON.stringify(last.font) === JSON.stringify(font)) last.text += text; else out.push({ text, font: font as RichRun['font'] });
  };
  const walk = (node: Node, font: Font) => {
    if (node.nodeType === Node.TEXT_NODE) { const text = (node.nodeValue ?? '').replace(/[\r\n]+/g, ' ').replace(/\u00a0/g, ' '); if (text) add(text, font); return; }
    if (!(node instanceof HTMLElement) || /^(STYLE|SCRIPT)$/.test(node.tagName)) return;
    if (node.tagName === 'BR') { add('\n', font); return; }
    if (node !== root && /^(P|H\d|LI|TR)$/.test(node.tagName) && out.length && !out[out.length - 1].text.endsWith('\n')) add('\n', font);
    const own = fontOf(node, font);
    node.childNodes.forEach((x) => walk(x, own));
  };
  walk(root, {});
  // Word kết thúc đoạn trống bằng một <br> hoặc khoảng trắng cứng
  while (out.length && !out[out.length - 1].text.trim()) out.pop();
  return out;
}
const HT: Record<string, number> = { center: 2, right: 3, end: 3 };
function alignOf(el: HTMLElement): number | undefined {
  const all = [...(el.matches('p,h1,h2,h3,h4,h5,h6') ? [el] : el.querySelectorAll<HTMLElement>('p,h1,h2,h3,h4,h5,h6'))].map((x) => x.style.textAlign);
  return all.length && all.every((x) => x === all[0]) ? HT[all[0]] : undefined;
}
function cellOf(el: HTMLElement, box: IStyleData = {}): SrcCell {
  const runs = runsOf(el), text = runs.map((x) => x.text).join(''), ht = alignOf(el);
  const s: IStyleData = { ...(ht && { ht }), ...box };
  if (!text.trim()) return { s };
  const many = text.includes('\n');
  if (runs.length === 1 || !many && readNumber(text)) {
    const n = many ? null : readNumber(text), { bg, ...font } = runs[0].font as Font;
    Object.assign(s, font, bg && !s.bg ? { bg } : null);
    if (n) { const { tb: _tb, ...one } = s; return { v: n.v, t: NUMBER, s: n.pattern ? { ...one, n: { pattern: n.pattern } } : one }; }
    if (!many) return { v: text.trim(), t: STRING, s: /^\s*[-+]?\d+\s*$/.test(text) ? { ...s, n: { pattern: '@' } } : s };
  }
  // Kiểu chung của ô lấy theo đoạn chữ đầu tiên
  const { bg: _bg, ...first } = runs[0].font as Font;
  return { v: text, t: STRING, p: richDoc(runs, first as never) as unknown as IDocumentData, s: { ...first, ...s, ...(many && { tb: 3 }) } };
}

/* ---------------- Bảng ---------------- */
const SIDES = [['l', 'Left'], ['r', 'Right'], ['t', 'Top'], ['b', 'Bottom']] as const;
function lineOf(td: HTMLElement, side: 'Left' | 'Right' | 'Top' | 'Bottom'): IBorderStyleData | undefined {
  const s = td.style, kind = s[`border${side}Style`], w = points(s[`border${side}Width`]);
  if (!w || !kind || kind === 'none' || kind === 'hidden') return undefined;
  const line = kind === 'double' ? 7 : kind === 'dotted' ? 3 : kind === 'dashed' ? 4 : w >= 2.25 ? 13 : w >= 1.5 ? 8 : 1;
  return { s: line, cl: colour(s[`border${side}Color`]) ?? { rgb: '#000000' } };
}
function boxOf(td: HTMLElement): IStyleData {
  const bd = Object.fromEntries(SIDES.map(([k, side]) => [k, lineOf(td, side)]).filter(([, x]) => x)) as IStyleData['bd'];
  const bg = colour(td.style.backgroundColor), vt = { middle: 2, bottom: 3 }[td.style.verticalAlign];
  return { ...(Object.keys(bd!).length && { bd }), ...(bg && { bg }), ...(vt && { vt }), tb: 3 };
}

let last: { html: string; cells: WordCells | null } | null = null;
/** Ô tương ứng với nội dung chép từ Văn bản của ứng dụng; null nếu HTML từ nơi khác, hoặc không có chữ (chỉ có ảnh). */
export function wordCells(html: string): WordCells | null {
  if (!html.includes('docData;')) return null;
  if (last?.html !== html) last = { html, cells: read(html) };
  return last.cells;
}
function read(html: string): WordCells | null {
  // DOMParser: tài liệu rời, không chạy mã và không tải ảnh trong HTML
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  const rows: SrcCell[][] = [];
  const table = (el: HTMLTableElement) => {
    const at = rows.length;
    [...el.rows].forEach((tr, i) => {
      const line = rows[at + i] ??= [];
      let c = 0;
      for (const td of tr.cells) {
        while (line[c]) c++;
        const colSpan = Math.max(1, td.colSpan), rowSpan = Math.max(1, Math.min(td.rowSpan || 1, el.rows.length - i));
        const cell = cellOf(td, boxOf(td));
        for (let y = 0; y < rowSpan; y++) for (let x = 0; x < colSpan; x++) (rows[at + i + y] ??= [])[c + x] = { s: cell.s?.valueOf() as IStyleData };
        line[c] = rowSpan * colSpan > 1 ? { ...cell, rowSpan, colSpan } : cell;
        c += colSpan;
      }
    });
  };
  const walk = (box: Element) => {
    for (const el of box.children) {
      if (el instanceof HTMLTableElement) table(el);
      else if (el instanceof HTMLElement && /^(P|H\d|SPAN|A|B|I|U|S)$/.test(el.tagName)) rows.push([cellOf(el)]);
      else walk(el);
    }
  };
  walk(body);
  const cols = Math.max(0, ...rows.map((r) => r.length));
  if (!cols || !rows.some((r) => r.some((c) => c && (c.v ?? '') !== ''))) return null;
  return { rows: rows.length, cols, cell: (r, c) => { const x = rows[r]?.[c]; return x ? structuredClone(x) : {}; } };
}

/* ---------------- HTML từ ứng dụng khác (Excel, Word, web): sửa chỗ Univer đọc sai phông ---------------- */
const MARK = 100000;
/** Univer cắt phần lẻ của cỡ chữ: ghi tạm 11.5pt thành số nguyên 101150pt, đọc xong đổi lại bằng fixFont. */
export const keepSizes = (html: string) => html.replace(/(font-size\s*:\s*)(\d*\.\d+)(pt|px)/gi, (_, a: string, n: string, unit: string) => `${a}${MARK + Math.round(+n * (/px/i.test(unit) ? 75 : 100))}pt`);
const TEXT = '\uE0F0', AS_TEXT = /mso-number-format\s*:\s*"?\\@/i;
/** Ô Excel định dạng Chữ (mã "0987", số tài khoản): Univer thấy toàn chữ số thì đổi ra số, mất số 0 ở đầu. Đánh dấu ô đó, đọc xong đổi lại bằng textCell. */
export function keepText(html: string): string {
  if (!AS_TEXT.test(html)) return html;
  const names = new Set([...html.matchAll(/\.([\w-]+)\s*\{([^}]*)\}/g)].filter((m) => AS_TEXT.test(m[2])).map((m) => m[1]));
  return html.replace(/(<td\b[^>]*>)([^<]+)(<\/td>)/gi, (all, open: string, text: string, end: string) => {
    const own = /\bclass\s*=\s*["']?([^"'>]*)/i.exec(open)?.[1].split(/\s+/) ?? [];
    return AS_TEXT.test(open) || own.some((x) => names.has(x)) ? open + text + TEXT + end : all;
  });
}
export function textCell(x: SrcCell) {
  if (typeof x.v !== 'string' || !x.v.includes(TEXT)) return;
  x.v = x.v.replace(TEXT, ''); x.t = STRING; x.p = undefined;
  x.s = { ...(typeof x.s === 'object' ? x.s : null), n: { pattern: '@' } };
}
/** Tên phông lấy theo CSS ("Times New Roman", serif): giữ tên đầu, bỏ dấu nháy; để nguyên thì tệp lưu ra có tên phông sai, Excel hiện phông khác. */
export function fixFont<T extends Pick<IStyleData, 'ff' | 'fs'>>(s: T): T {
  const ff = s.ff ? firstFont(s.ff) : s.ff, fs = s.fs && s.fs >= MARK ? (s.fs - MARK) / 100 : s.fs;
  return ff === s.ff && fs === s.fs ? s : { ...s, ff, fs };
}
