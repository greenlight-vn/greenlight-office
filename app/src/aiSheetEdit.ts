// Công cụ AI thao tác trên nội dung CÓ SẴN của Bảng tính: định dạng ô (kể cả viền, gộp ô), định dạng các ô tìm được theo chữ,
// thêm / xóa / ẩn hàng cột và đổi kích thước, hình ảnh trên trang tính.
// Không nhập tĩnh giá trị nào của Univer (AiPanel cũng tải ở phân hệ Ảnh / Trình chiếu); kiểu viền dùng thẳng giá trị của enum.
import type Anthropic from '@anthropic-ai/sdk';
import type { FUniver } from '@univerjs/presets';
import type { PasteOp, PasteWhat } from './sheetPaste';

type In = Record<string, unknown>;
type FWb = NonNullable<ReturnType<FUniver['getActiveWorkbook']>>;
type FWs = ReturnType<FWb['getActiveSheet']>;
type FRg = ReturnType<FWs['getRange']>;
type Pic = { getId(): string; setSizeAsync(w: number, h: number): Promise<unknown>; setPositionAsync(row: number, col: number, rowOff?: number, colOff?: number): Promise<unknown>; getPlacement(): unknown };
type PicSheet = { getImages(): Pic[]; insertImage(src: string, col: number, row: number): Promise<unknown>; deleteImages(p: Pic[]): unknown };
export type SheetImageAtt = (id: number) => { data: string; media: string } | undefined;

const COLOR = '#rrggbb';
/** Thuộc tính định dạng dùng chung cho format_range và format_matching_cells */
export const CELL_FORMAT_PROPS: Record<string, unknown> = {
  bold: { type: 'boolean' }, italic: { type: 'boolean' }, underline: { type: 'boolean' }, strikethrough: { type: 'boolean' },
  font_color: { type: 'string', description: COLOR }, background: { type: 'string', description: `Cell fill (highlight), ${COLOR}; "none" removes it` },
  font_size: { type: 'number' }, font_family: { type: 'string', description: 'Font name, e.g. Times New Roman' },
  number_format: { type: 'string', description: 'Excel pattern, e.g. #,##0 or 0.00% or dd/mm/yyyy' },
  align: { type: 'string', enum: ['left', 'center', 'right'] }, vertical_align: { type: 'string', enum: ['top', 'middle', 'bottom'] }, wrap: { type: 'boolean' },
  border: { type: 'object', description: 'Borders of the range', properties: {
    type: { type: 'string', enum: ['all', 'outside', 'inside', 'horizontal', 'vertical', 'top', 'bottom', 'left', 'right', 'none'], description: 'all = grid (default); none removes the borders' },
    style: { type: 'string', enum: ['thin', 'medium', 'thick', 'dashed', 'dotted', 'double'], description: 'Default thin' },
    color: { type: 'string', description: COLOR },
  }, additionalProperties: false },
};
const BORDER_STYLE: Record<string, number> = { thin: 1, dotted: 3, dashed: 4, double: 7, medium: 8, thick: 13 };

/** Áp các thuộc tính định dạng lên một vùng; trả về số thuộc tính đã đặt */
export function applyCellFormat(r: FRg, input: In): number {
  let n = 0;
  const on = (ok: boolean, fn: () => void) => { if (ok) { fn(); n++; } };
  on(typeof input.bold === 'boolean', () => r.setFontWeight(input.bold ? 'bold' : 'normal'));
  on(typeof input.italic === 'boolean', () => r.setFontStyle(input.italic ? 'italic' : 'normal'));
  if (typeof input.underline === 'boolean' || typeof input.strikethrough === 'boolean') {
    // Univer đặt gạch chân và gạch ngang bằng cùng một hàm; đặt lần lượt từng cái được yêu cầu
    const line = r as unknown as { setFontLine(v: 'underline' | 'line-through' | 'none'): unknown };
    if (input.underline === true) line.setFontLine('underline');
    if (input.strikethrough === true) line.setFontLine('line-through');
    if (input.underline === false && input.strikethrough !== true) line.setFontLine('none');
    if (input.strikethrough === false && input.underline !== true) line.setFontLine('none');
    n++;
  }
  on(typeof input.font_color === 'string' && !!input.font_color, () => r.setFontColor(input.font_color as string));
  on(typeof input.background === 'string' && !!input.background, () => r.setBackgroundColor(/^(none|transparent)$/i.test(input.background as string) ? (null as unknown as string) : (input.background as string)));
  on(typeof input.font_size === 'number', () => r.setFontSize(input.font_size as number));
  on(typeof input.font_family === 'string' && !!input.font_family, () => r.setFontFamily(input.font_family as string));
  on(typeof input.align === 'string', () => r.setHorizontalAlignment(input.align as 'left'));
  on(typeof input.vertical_align === 'string', () => r.setVerticalAlignment(input.vertical_align as 'top'));
  on(typeof input.wrap === 'boolean', () => r.setWrap(input.wrap as boolean));
  on(typeof input.number_format === 'string', () => (r as unknown as { setNumberFormat(p: string): void }).setNumberFormat(input.number_format as string));
  if (input.border && typeof input.border === 'object') {
    const b = input.border as { type?: string; style?: string; color?: string };
    const type = b.type ?? 'all';
    (r as unknown as { setBorder(t: string, s: number, c?: string): unknown }).setBorder(type, type === 'none' ? 0 : (BORDER_STYLE[b.style ?? 'thin'] ?? 1), b.color || '#000000');
    n++;
  }
  return n;
}

const T = (x: Anthropic.Beta.BetaTool): Anthropic.Beta.BetaTool => ({ ...x, eager_input_streaming: true });
/** Kiểu dán và phép tính của copy_range -> lựa chọn của sheetPaste.ts */
const PASTE_AS: Record<string, PasteWhat> = {
  all: 'all', values: 'values', formulas: 'formulas', formats: 'formats', values_and_number_formats: 'valuesNum', formulas_and_number_formats: 'formulasNum',
  values_and_formats: 'valuesSrc', all_except_borders: 'noBorders', all_with_widths: 'allWidths', column_widths: 'widths', validation: 'validation', link: 'link',
};
const PASTE_OP: Record<string, PasteOp> = { add: 'add', subtract: 'sub', multiply: 'mul', divide: 'div' };
export const SHEET_EDIT_TOOLS: Anthropic.Beta.BetaTool[] = [
  T({ name: 'format_matching_cells', description: 'Find the cells whose displayed text contains (or equals) a text and format those cells, without rewriting them: e.g. fill yellow every cell that contains "Hà Nội". With whole_row=true the whole table row of each match is formatted (columns of range). Only the properties you give change. Returns the matching cells.', input_schema: { type: 'object', properties: {
    find: { type: 'string' }, sheet: { type: 'string' },
    range: { type: 'string', description: 'Where to look, e.g. A1:H200 (default: the used range of the sheet)' },
    match: { type: 'string', enum: ['contains', 'equals', 'starts_with', 'ends_with'], description: 'Default contains' },
    match_case: { type: 'boolean' }, whole_row: { type: 'boolean' },
    ...CELL_FORMAT_PROPS,
  }, required: ['find'], additionalProperties: false } }),
  T({ name: 'edit_rows_columns', description: 'Insert, delete, hide, show or resize whole rows or columns of the sheet (formulas adjust like in Excel). Give rows as numbers ("5" or "5:8") or columns as letters ("C" or "C:E"). insert puts new empty rows above / columns to the left of the first one given (count = how many, default = the size of the span). resize needs size_px (row height or column width in px) or auto_fit=true.', input_schema: { type: 'object', properties: {
    sheet: { type: 'string' },
    action: { type: 'string', enum: ['insert', 'delete', 'hide', 'show', 'resize'] },
    rows: { type: 'string', description: 'e.g. 5 or 5:8' }, columns: { type: 'string', description: 'e.g. C or C:E' },
    count: { type: 'integer' }, size_px: { type: 'number' }, auto_fit: { type: 'boolean' },
  }, required: ['action'], additionalProperties: false } }),
  T({ name: 'copy_range', description: 'Copy a range to another place like Excel Copy + Paste Special (the user\'s clipboard is not touched). Use it instead of rewriting cells to duplicate a table, turn formulas into plain values (paste=values onto the same range), copy only formatting, switch rows and columns (transpose=true), link cells, copy column widths, or add / subtract / multiply / divide a whole range by a cell (operation). Formula references shift like in Excel. If "to" is a multiple of the copied size, the copy is repeated to fill it.', input_schema: { type: 'object', properties: {
    from: { type: 'string', description: 'Range to copy, e.g. A1:D20' }, to: { type: 'string', description: 'Top-left cell (or range) to paste into, e.g. F1' },
    sheet: { type: 'string', description: 'Sheet to copy from (default: active sheet)' }, to_sheet: { type: 'string', description: 'Sheet to paste into (default: same as sheet)' },
    paste: { type: 'string', enum: Object.keys(PASTE_AS), description: 'What to paste (default all). all_with_widths also copies column widths; link writes =A1 style references to the source.' },
    operation: { type: 'string', enum: Object.keys(PASTE_OP), description: 'Combine with the numbers already in "to": result = existing value (operation) copied value' },
    skip_blanks: { type: 'boolean', description: 'Blank copied cells do not overwrite existing cells' }, transpose: { type: 'boolean' },
  }, required: ['from', 'to'], additionalProperties: false } }),
  T({ name: 'merge_cells', description: 'Merge a range into one cell (the top-left value is kept), or unmerge it with unmerge=true.', input_schema: { type: 'object', properties: { range: { type: 'string' }, sheet: { type: 'string' }, unmerge: { type: 'boolean' } }, required: ['range'], additionalProperties: false } }),
  T({ name: 'get_images', description: 'List the pictures (including charts inserted as pictures) on the sheet as JSON: number, top-left cell, width and height in px.', input_schema: { type: 'object', properties: { sheet: { type: 'string' } }, additionalProperties: false } }),
  T({ name: 'insert_attachment_image', description: 'Insert an image the user attached in this chat onto the sheet, with its top-left corner at a cell.', input_schema: { type: 'object', properties: { attachment_id: { type: 'integer', description: 'The id shown as [attachment N]' }, cell: { type: 'string', description: 'e.g. H2 (default: the selected cell)' }, width_px: { type: 'number', description: 'Display width; the height keeps the aspect ratio' }, sheet: { type: 'string' } }, required: ['attachment_id'], additionalProperties: false } }),
  T({ name: 'edit_image', description: 'Move, resize or delete a picture on the sheet. Give width_px or height_px alone to keep the aspect ratio.', input_schema: { type: 'object', properties: {
    image: { type: 'integer', description: 'Picture number from get_images, starting at 1' }, sheet: { type: 'string' },
    cell: { type: 'string', description: 'Move the top-left corner to this cell' }, width_px: { type: 'number' }, height_px: { type: 'number' }, delete: { type: 'boolean' },
  }, required: ['image'], additionalProperties: false } }),
];
const NAMES = new Set(SHEET_EDIT_TOOLS.map((x) => x.name));
export const isSheetEditTool = (name: string) => NAMES.has(name);

const colName = (n: number) => { let s = ''; n++; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const colIndex = (v: string) => v.toUpperCase().split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
/** "5" / "5:8" hoặc "C" / "C:E" -> chỉ số đầu (từ 0) và số lượng */
function span(v: unknown, kind: 'rows' | 'columns'): { start: number; n: number } {
  const s = String(v ?? '').trim().replace(/\$/g, '');
  const m = kind === 'rows' ? /^(\d+)(?::(\d+))?$/.exec(s) : /^([A-Za-z]{1,3})(?::([A-Za-z]{1,3}))?$/.exec(s);
  if (!m) throw new Error(kind === 'rows' ? '"rows" must look like 5 or 5:8' : '"columns" must look like C or C:E');
  const a = kind === 'rows' ? +m[1] - 1 : colIndex(m[1]), b = m[2] ? (kind === 'rows' ? +m[2] - 1 : colIndex(m[2])) : a;
  if (a < 0 || b < a) throw new Error(`Invalid ${kind} "${s}"`);
  return { start: a, n: b - a + 1 };
}
const placeOf = (p: Pic) => p.getPlacement() as { column?: number; row?: number; width?: number; height?: number; from?: { column: number; row: number } };
function picInfo(p: Pic, i: number) {
  const q = placeOf(p), c = q.from?.column ?? q.column ?? 0, r = q.from?.row ?? q.row ?? 0;
  return { image: i + 1, cell: `${colName(c)}${r + 1}`, width_px: Math.round(q.width ?? 0), height_px: Math.round(q.height ?? 0) };
}

export async function runSheetEditTool(api: FUniver | null, name: string, input: In, att?: SheetImageAtt): Promise<string> {
  const wb = api?.getActiveWorkbook();
  if (!api || !wb) throw new Error('No workbook');
  const sheetOf = () => {
    const n = input.sheet;
    if (typeof n === 'string' && n) { const s = wb.getSheetByName(n); if (!s) throw new Error(`No sheet named "${n}"`); return s; }
    return wb.getActiveSheet();
  };
  const ws = sheetOf();
  const pics = () => ws as unknown as PicSheet;
  switch (name) {
    case 'format_matching_cells': {
      const find = typeof input.find === 'string' ? input.find : '';
      if (!find) throw new Error('"find" must be a non-empty string');
      const rg = typeof input.range === 'string' && input.range ? ws.getRange(input.range) : ws.getRange(0, 0, ws.getLastRow() + 1, ws.getLastColumn() + 1);
      const cs = input.match_case === true, mode = typeof input.match === 'string' ? input.match : 'contains';
      const norm = (v: string) => { const s = v.normalize('NFC'); return cs ? s : s.toLocaleLowerCase('vi'); };
      const f = norm(find);
      const hit = (v: string) => { const s = norm(v); return mode === 'equals' ? s.trim() === f.trim() : mode === 'starts_with' ? s.startsWith(f) : mode === 'ends_with' ? s.endsWith(f) : s.includes(f); };
      const vals = rg.getDisplayValues(), r0 = rg.getRow(), c0 = rg.getColumn(), width = rg.getLastColumn() - c0 + 1;
      const cells: string[] = []; const rows = new Set<number>(); let props = 0;
      vals.forEach((row, i) => row.forEach((v, j) => {
        if (!hit(String(v ?? ''))) return;
        cells.push(`${colName(c0 + j)}${r0 + i + 1}`);
        if (input.whole_row === true) { if (rows.has(i)) return; rows.add(i); props = applyCellFormat(ws.getRange(r0 + i, c0, 1, width), input); }
        else props = applyCellFormat(ws.getRange(r0 + i, c0 + j), input);
      }));
      if (!cells.length) return `No cell in ${rg.getA1Notation()} ${mode === 'equals' ? 'equals' : 'matches'} "${find}".`;
      if (!props) throw new Error('Give at least one formatting property (background, bold, font_color, border...)');
      return `Formatted ${input.whole_row === true ? `${rows.size} row(s)` : `${cells.length} cell(s)`}: ${cells.slice(0, 30).join(', ')}${cells.length > 30 ? ', …' : ''}`;
    }
    case 'edit_rows_columns': {
      const isRows = typeof input.rows === 'string' && !!input.rows;
      if (!isRows && !(typeof input.columns === 'string' && input.columns)) throw new Error('Give "rows" (e.g. 5:8) or "columns" (e.g. C:E)');
      const sp = span(isRows ? input.rows : input.columns, isRows ? 'rows' : 'columns');
      const count = typeof input.count === 'number' && input.count > 0 ? Math.round(input.count) : sp.n;
      const label = isRows ? `row(s) ${sp.start + 1}${sp.n > 1 ? `:${sp.start + sp.n}` : ''}` : `column(s) ${colName(sp.start)}${sp.n > 1 ? `:${colName(sp.start + sp.n - 1)}` : ''}`;
      switch (input.action) {
        case 'insert':
          if (isRows) ws.insertRowsBefore(sp.start, count); else ws.insertColumnsBefore(sp.start, count);
          return `Inserted ${count} ${isRows ? 'row(s) above row' : 'column(s) left of column'} ${isRows ? sp.start + 1 : colName(sp.start)}.`;
        case 'delete':
          if (isRows) ws.deleteRows(sp.start, sp.n); else ws.deleteColumns(sp.start, sp.n);
          return `Deleted ${label}.`;
        case 'hide': if (isRows) ws.hideRows(sp.start, sp.n); else ws.hideColumns(sp.start, sp.n); return `Hid ${label}.`;
        case 'show': if (isRows) ws.showRows(sp.start, sp.n); else ws.showColumns(sp.start, sp.n); return `Showed ${label}.`;
        case 'resize': {
          if (input.auto_fit === true) {
            if (isRows) for (let r = sp.start; r < sp.start + sp.n; r++) ws.autoFitRow(r); else ws.autoResizeColumns(sp.start, sp.n);
            return `Auto-fitted ${label}.`;
          }
          const px = typeof input.size_px === 'number' ? input.size_px : 0;
          if (!(px >= 2 && px <= 2000)) throw new Error('"size_px" must be between 2 and 2000 (or use auto_fit)');
          if (isRows) ws.setRowHeightsForced(sp.start, sp.n, px); else ws.setColumnWidths(sp.start, sp.n, px);
          return `Set ${isRows ? 'height' : 'width'} of ${label} to ${px}px.`;
        }
      }
      throw new Error('"action" must be insert, delete, hide, show or resize');
    }
    case 'copy_range': {
      if (typeof input.from !== 'string' || !input.from || typeof input.to !== 'string' || !input.to) throw new Error('"from" and "to" must be A1 ranges');
      const n = input.to_sheet;
      const dest = typeof n === 'string' && n ? wb.getSheetByName(n) : ws;
      if (!dest) throw new Error(`No sheet named "${String(n)}"`);
      const what = PASTE_AS[String(input.paste ?? 'all')], op = input.operation === undefined ? 'none' : PASTE_OP[String(input.operation)];
      if (!what) throw new Error(`"paste" must be one of ${Object.keys(PASTE_AS).join(', ')}`);
      if (!op) throw new Error(`"operation" must be one of ${Object.keys(PASTE_OP).join(', ')}`);
      const from = ws.getRange(input.from), to = dest.getRange(input.to);
      // Nạp khi cần: tệp này dùng cả ở chế độ Ảnh, Trình chiếu nên không kéo thư viện bảng tính vào
      const { copyRange } = await import('./sheetPaste');
      const err = await copyRange(api, from, to, { what, op, skipBlanks: input.skip_blanks === true, transpose: input.transpose === true });
      if (err) throw new Error(err);
      return `Copied ${from.getA1Notation()} to ${dest.getSheetName()}!${to.getA1Notation()} (${String(input.paste ?? 'all')}${op === 'none' ? '' : `, ${String(input.operation)}`}${input.transpose === true ? ', transposed' : ''}).`;
    }
    case 'merge_cells': {
      if (typeof input.range !== 'string' || !input.range) throw new Error('"range" must be an A1 range');
      const r = ws.getRange(input.range);
      if (input.unmerge === true) { r.breakApart(); return `Unmerged ${r.getA1Notation()}.`; }
      if (r.getLastRow() === r.getRow() && r.getLastColumn() === r.getColumn()) throw new Error('Give a range of at least two cells');
      r.merge();
      return `Merged ${r.getA1Notation()}.`;
    }
    case 'get_images': return JSON.stringify(pics().getImages().map(picInfo));
    case 'insert_attachment_image': {
      const a = att?.(Number(input.attachment_id));
      if (!a) throw new Error('No image attachment with that id');
      const at = typeof input.cell === 'string' && input.cell ? ws.getRange(input.cell) : ws.getActiveRange();
      const before = new Set(pics().getImages().map((x) => x.getId()));
      await pics().insertImage(`data:${a.media};base64,${a.data}`, at?.getColumn() ?? 0, at?.getRow() ?? 0);
      const im = pics().getImages().find((x) => !before.has(x.getId()));
      if (!im) throw new Error('The image could not be inserted');
      const w = typeof input.width_px === 'number' ? input.width_px : 0;
      if (w > 0) { const q = placeOf(im); if (q.width && q.height) await im.setSizeAsync(Math.round(w), Math.round((w * q.height) / q.width)); }
      return `Inserted. ${JSON.stringify(picInfo(im, pics().getImages().findIndex((x) => x.getId() === im.getId())))}`;
    }
    case 'edit_image': {
      const list = pics().getImages(), k = Math.round(Number(input.image) || 0);
      if (!list.length) throw new Error('The sheet has no picture.');
      if (k < 1 || k > list.length) throw new Error(`No picture ${k}: the sheet has ${list.length} picture(s).`);
      const im = list[k - 1];
      if (input.delete === true) { pics().deleteImages([im]); return `Deleted picture ${k}; ${list.length - 1} left.`; }
      const q = placeOf(im), w = typeof input.width_px === 'number' ? input.width_px : 0, h = typeof input.height_px === 'number' ? input.height_px : 0;
      if ((w > 0 || h > 0) && q.width && q.height) await im.setSizeAsync(Math.round(w > 0 ? w : (h * q.width) / q.height), Math.round(h > 0 ? h : (w * q.height) / q.width));
      if (typeof input.cell === 'string' && input.cell) { const at = ws.getRange(input.cell); await im.setPositionAsync(at.getRow(), at.getColumn(), 0, 0); }
      return `ok. ${JSON.stringify(picInfo(pics().getImages()[k - 1] ?? im, k - 1))}`;
    }
  }
  throw new Error(`Unknown tool ${name}`);
}
