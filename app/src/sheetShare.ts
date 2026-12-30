// Gói dữ liệu gốc của vùng ô vào HTML trong bảng tạm, để dán sang tệp khác (thẻ khác, cửa sổ khác) không mất gì.
// Ứng dụng khác (Excel, Word, web) bỏ qua thuộc tính data-gl-cells này và vẫn đọc bảng HTML như cũ.
import type { ICellData, IDocumentData, IStyleData } from '@univerjs/presets';
import type { Discrete, SrcCell } from './sheetPaste';

export interface SharedCells {
  rows: number; cols: number;
  /** Hàng / cột ở tệp gốc: để dời tham chiếu trong công thức */
  at: Discrete;
  widths: (number | undefined)[];
  cell(r: number, c: number): SrcCell;
}

/** Ô trong gói: chỉ số kiểu (-1 = không có), hoặc [kiểu, giá trị, loại, công thức, chữ nhiều định dạng, gộp hàng, gộp cột] */
type Packed = number | [s: number, v?: ICellData['v'], t?: ICellData['t'], f?: string | null, p?: IDocumentData | null, rowSpan?: number, colSpan?: number];
interface Pack { ver: 1; at: Discrete; w: (number | null)[]; s: IStyleData[]; c: Packed[][] }

const ATTR = 'data-gl-cells';
/** Chỉ giữ liên kết web, thư, điện thoại và liên kết trong tệp: HTML trong bảng tạm có thể do trang web bất kỳ ghi */
const safeUrl = (u: unknown) => typeof u === 'string' && /^(https?:|mailto:|tel:|#)/i.test(u.trim());
const richOf = (p: IDocumentData): IDocumentData => ({
  id: p.id, documentStyle: p.documentStyle,
  body: p.body && { ...p.body, customRanges: p.body.customRanges?.filter((x) => !x.properties || !('url' in x.properties) || safeUrl(x.properties.url)) },
});

/** Ứng dụng khác, nhất là Word: số không căn phải và chữ mất gạch chân nếu chỉ ghi trong kiểu của <td>, nên ghi thêm cho rõ. */
function dressTable(html: string, x: SharedCells): string {
  const list: SrcCell[] = [], hidden = new Set<number>();
  for (let r = 0; r < x.rows; r++) for (let k = 0; k < x.cols; k++) {
    if (hidden.has(r * x.cols + k)) continue;
    const c = x.cell(r, k);
    if (c.rowSpan && c.colSpan) for (let y = r; y < r + c.rowSpan; y++) for (let z = k; z < k + c.colSpan; z++) hidden.add(y * x.cols + z);
    list.push(c);
  }
  // Số thẻ <td> không khớp số ô (Univer đổi cách ghi) thì thôi, không gắn nhầm ô
  if ((html.match(/<td\b/g) ?? []).length !== list.length) return html;
  let i = 0;
  return html.replace(/<td\b([^>]*)>([\s\S]*?)<\/td>/g, (all, attrs: string, inner: string) => {
    const c = list[i++], s = typeof c.s === 'object' ? c.s : null;
    const right = typeof c.v === 'number' && c.t !== 3 && !s?.ht, ul = !!s?.ul?.s, st = !!s?.st?.s;
    if (!right && !ul && !st) return all;
    const at = !right ? attrs : / style="/.test(attrs) ? attrs.replace(' style="', ' style="text-align:right;') : `${attrs} style="text-align:right"`;
    const text = !inner || c.p ? inner : `${ul ? '<u>' : ''}${st ? '<s>' : ''}${inner}${st ? '</s>' : ''}${ul ? '</u>' : ''}`;
    return `<td${at}>${text}</td>`;
  });
}

/** Gắn dữ liệu ô vào thẻ <table> của HTML mà Univer vừa tạo. */
export function stampCells(html: string, x: SharedCells): string {
  const styles: IStyleData[] = [], known = new Map<string, number>();
  const styleNo = (s: SrcCell['s']) => {
    if (!s || typeof s !== 'object' || !Object.keys(s).length) return -1;
    const key = JSON.stringify(s);
    let i = known.get(key);
    if (i === undefined) { known.set(key, i = styles.length); styles.push(s); }
    return i;
  };
  const c = Array.from({ length: x.rows }, (_, r) => Array.from({ length: x.cols }, (_, k): Packed => {
    const { v = null, t = null, f = null, p, s, rowSpan, colSpan } = x.cell(r, k), i = styleNo(s);
    const out = [i, v, t, f, p?.body ? richOf(p) : null, rowSpan ?? null, colSpan ?? null];
    while (out.length > 1 && out[out.length - 1] === null) out.pop();
    return out.length === 1 ? i : out as Packed;
  }));
  const pack: Pack = { ver: 1, at: x.at, w: x.widths.map((w) => w ?? null), s: styles, c };
  // < > & chỉ có trong chuỗi JSON: viết thành \uXXXX để không cắt ngang thẻ HTML; khoảng trắng cứng để khỏi thành &nbsp;
  const json = JSON.stringify(pack).replace(/[<>&\u00a0]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`);
  return dressTable(html, x).replace(/<table data-copy-id="[^"]*"/, (tag) => `${tag} ${ATTR}="${json.replace(/"/g, '&quot;')}"`);
}

let last: { html: string; cells: SharedCells | null } | null = null;
/** Đọc lại dữ liệu ô; null nếu HTML không do bảng tính của ứng dụng này ghi (hoặc bản cũ chưa có gói). */
export function cellsFrom(html: string): SharedCells | null {
  if (!html.includes(ATTR)) return null;
  if (last?.html !== html) last = { html, cells: unpack(html) };
  return last.cells;
}
function unpack(html: string): SharedCells | null {
  const raw = new RegExp(`<table [^>]*?${ATTR}="([^"]*)"`).exec(html)?.[1];
  if (!raw) return null;
  try {
    const x = JSON.parse(raw.replace(/&quot;/g, '"').replace(/&amp;/g, '&')) as Pack;
    const rows = x.c.length, cols = x.c[0]?.length ?? 0;
    const line = (a: unknown, n: number) => Array.isArray(a) && a.length === n && a.every((i) => Number.isInteger(i) && i >= 0);
    if (x.ver !== 1 || !rows || !cols || !x.c.every((r) => r.length === cols) || !line(x.at.rows, rows) || !line(x.at.cols, cols)) return null;
    return {
      rows, cols, at: { rows: x.at.rows, cols: x.at.cols }, widths: x.w.map((w) => w ?? undefined),
      cell: (r, k) => {
        const one = x.c[r][k];
        const [i, v, t, f, p, rowSpan, colSpan] = typeof one === 'number' ? [one] : one;
        // Bản sao riêng cho từng ô: nơi nhận có thể sửa thẳng vào kiểu
        return { v: v ?? null, t: t ?? null, f: f ?? null, p: p ? richOf(structuredClone(p)) : null, s: x.s[i] ? structuredClone(x.s[i]) : null, rowSpan: rowSpan ?? undefined, colSpan: colSpan ?? undefined };
      },
    };
  } catch (e) { console.warn('shared cells', e); return null; }
}
