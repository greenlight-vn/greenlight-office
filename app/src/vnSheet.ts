// Bảng tính hiện và đọc số theo kiểu Việt Nam (quy tắc ở vnNumber.ts), ở cả hai ngôn ngữ giao diện vì sổ luôn có vùng viVN (sheetio.ts):
// ô có định dạng số vốn đã hiện 1.234,50. Cách viết công thức (dấu ;) chỉ đổi ở giao diện tiếng Việt. Dữ liệu lưu trong sổ và trong tệp
// vẫn là số và công thức gốc: tệp mở bằng Excel, WPS ở máy nào cũng đúng. Chữ dùng để lọc, và chữ AI đọc, không đổi.
import { CellValueType, isDefaultFormat } from '@univerjs/core';
import { FontCache, SpreadsheetSkeleton } from '@univerjs/preset-sheets-core';
import { canonicalFormula } from './formulaText';
import { generalText, parseVnNumber, vnFormula, vnText } from './vnNumber';

type Cell = { v?: unknown; t?: number | null; f?: string | null; p?: unknown; s?: unknown };
type Style = { n?: { pattern?: string } | null; pd?: { l?: number; r?: number } | null; tr?: { a?: number; v?: number } | null; ht?: number | null };
type Font = { cellData?: Cell; displayText?: string; documentSkeleton?: unknown; fontString: string };
type Coord = { isMergedMainCell?: boolean; startX: number; endX: number; mergeInfo: { startX: number; endX: number } };
type Skeleton = {
  _renderRawFormula?: boolean;
  getCellWithCoordByIndex(r: number, c: number, header: boolean): Coord;
  _applyNumberDisplay(r: number, c: number, font: Font, style: Style): void;
  _setFontStylesCache(r: number, c: number, cell: Cell, style: Style, merge?: boolean): void;
};

const isNumber = (c: Cell | null | undefined): c is Cell & { v: number } => !!c && !c.p && typeof c.v === 'number' && c.t !== CellValueType.BOOLEAN;

let on = false;
export function patchVnSheet(formulas: boolean) {
  if (on) return;
  on = true;
  (globalThis as { __glVn?: object }).__glVn = {
    parse: parseVnNumber,
    ...(formulas && { formula: (f: string) => canonicalFormula(f, true) }),
    // displayV: chữ của ô có định dạng số, đã đúng kiểu
    copy: (c: Cell | null) => (c && isNumber(c) && !Number.isInteger(c.v) && String((c as { displayV?: unknown }).displayV ?? c.v) === String(c.v) ? vnText(c.v) : undefined),
  };
  const S = (SpreadsheetSkeleton as unknown as { prototype: Skeleton }).prototype;
  if (typeof S?._applyNumberDisplay !== 'function' || typeof S._setFontStylesCache !== 'function') { console.warn('univer number display patch skipped'); return; }
  const show = S._applyNumberDisplay, font = S._setFontStylesCache;
  S._applyNumberDisplay = function (row, col, item, style) {
    show.call(this, row, col, item, style);
    const cell = item.cellData;
    if (item.documentSkeleton || !isNumber(cell) || !isDefaultFormat(style.n?.pattern)) return;
    const at = this.getCellWithCoordByIndex(row, col, false), { startX, endX } = at.isMergedMainCell ? at.mergeInfo : at;
    const room = endX - startX - (style.pd?.l ?? 2) - (style.pd?.r ?? 2);
    item.displayText = vnText(generalText(cell.v, (s) => FontCache.getMeasureText(s, item.fontString).width <= room) ?? item.displayText ?? cell.v);
  };
  S._setFontStylesCache = function (row, col, cell, style, merge) {
    // Ô xoay chữ, căn đều: Univer dựng từ nội dung ô chứ không từ displayText. Hiện công thức: viết theo kiểu Việt Nam
    if (this._renderRawFormula && cell?.f) { if (formulas) cell = { ...cell, f: vnFormula(cell.f) }; } else if ((style?.tr || (style?.ht ?? 0) > 3) && isNumber(cell) && !Number.isInteger(cell.v) && isDefaultFormat(style.n?.pattern)) cell = { ...cell, v: vnText(cell.v), t: CellValueType.NUMBER };
    font.call(this, row, col, cell, style, merge);
  };
}

type Interceptors = { writeCellInterceptor: { fetchThroughInterceptors(point: unknown): (cell: Cell | null, ctx: unknown) => Cell | null } };
/** Mở ô có công thức để sửa (và ở thanh công thức): hiện =ROUND(A1;0) */
export function installVnFormulaEdit(interceptors: Interceptors, point: unknown) {
  const w = interceptors.writeCellInterceptor, fetch = w.fetchThroughInterceptors;
  w.fetchThroughInterceptors = function (p) {
    const run = fetch.call(this, p);
    if (p !== point) return run;
    return (cell, ctx) => { const r = run(cell, ctx); return r?.f ? { ...r, f: vnFormula(r.f) } : r; };
  };
  return () => { w.fetchThroughInterceptors = fetch; };
}
