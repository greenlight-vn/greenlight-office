// Trợ lý AI cho Bảng tính: đọc/ghi ô, công thức và định dạng qua API của Univer.
import type Anthropic from '@anthropic-ai/sdk';
import type { FUniver, Injector } from '@univerjs/presets';
import { CELL_FORMAT_PROPS, applyCellFormat } from './aiSheetEdit';

const COLS = 40, ROWS = 300; // phần dữ liệu gửi kèm mỗi tin nhắn (đủ cho bảng thường gặp)

const col = (n: number) => { let s = ''; n++; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

export const SHEET_SYSTEM = `You are the AI assistant built into GreenLight Spreadsheet (like Excel). The user is working in a workbook; each message includes <sheet> with the active sheet's used cells as a grid (row number, then values separated by " | "; formulas shown as =...), and <selection> with the selected range.
- Answer in the user's language (usually Vietnamese).
- When the user asks to fill in, calculate, total, clean up, sort, format or create data, change the sheet with the tools - do not paste tables into the chat instead. Prefer real Excel formulas (SUM, SUMIF, VLOOKUP, XLOOKUP, IF, ROUND, TEXT...) so results stay live.
- Use A1 references. Keep the user's existing data unless asked to change it. Never invent numbers; ask when data is missing.
- For analysis questions (totals, trends, checks), read the data and answer clearly; you may also write the result into cells if useful.
- To change how existing cells look, use format_range (fill, font, borders, alignment) or format_matching_cells (finds cells by their text, e.g. highlight every cell containing a word) - never rewrite the values for that. Rows / columns: edit_rows_columns (insert, delete, hide, resize); copying a range, pasting values / formats only, transposing or multiplying a range by a cell: copy_range; merged cells: merge_cells; pictures on the sheet: get_images, insert_attachment_image, edit_image.
- To show only some rows, use the filter tool (Excel AutoFilter: rows that do not match are hidden, not deleted; <filter> shows the current filter). To reorder rows use the sort tool. Never rewrite cells to filter or sort.
- After editing, reply with one or two short sentences saying what you changed. Edits can be undone with Ctrl+Z.`;

const T = (x: Anthropic.Beta.BetaTool): Anthropic.Beta.BetaTool => ({ ...x, eager_input_streaming: true });
export const SHEET_TOOLS: Anthropic.Beta.BetaTool[] = [
  T({ name: 'read_range', description: 'Read a range of the active sheet (or another sheet) as a grid of values and formulas. Use it for data beyond what <sheet> shows.', input_schema: { type: 'object', properties: { range: { type: 'string', description: 'A1 range, e.g. A1:H200' }, sheet: { type: 'string', description: 'Sheet name (default: active sheet)' } }, required: ['range'], additionalProperties: false } }),
  T({ name: 'write_cells', description: 'Write values or formulas into a block of cells starting at the top-left cell. Strings starting with "=" are formulas. Numbers should be JSON numbers.', input_schema: { type: 'object', properties: { start: { type: 'string', description: 'Top-left cell, e.g. B2' }, values: { type: 'array', items: { type: 'array', items: { type: ['string', 'number', 'boolean', 'null'] } }, description: 'Rows of cell values' }, sheet: { type: 'string' } }, required: ['start', 'values'], additionalProperties: false } }),
  T({ name: 'format_range', description: 'Format a range of cells that already hold data (fill / highlight, font, alignment, number format, borders). Only the given properties change. clear_format=true removes all formatting of the range first.', input_schema: { type: 'object', properties: {
    range: { type: 'string' }, sheet: { type: 'string' }, clear_format: { type: 'boolean' },
    ...CELL_FORMAT_PROPS,
  }, required: ['range'], additionalProperties: false } }),
  T({ name: 'clear_range', description: 'Clear the contents of a range (formatting is kept).', input_schema: { type: 'object', properties: { range: { type: 'string' }, sheet: { type: 'string' } }, required: ['range'], additionalProperties: false } }),
  T({ name: 'add_sheet', description: 'Add a new sheet and make it active.', input_schema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'], additionalProperties: false } }),
  T({ name: 'filter', description: 'Filter a table like Excel AutoFilter (filter arrows on its header row): set the criteria of ONE column; rows that do not match are hidden, criteria on other columns are kept. Give exactly one of values, condition, fill_color, font_color.', input_schema: { type: 'object', properties: {
    sheet: { type: 'string' },
    range: { type: 'string', description: 'The table INCLUDING its header row, e.g. A2:L53. Required when the sheet has no filter yet; omit to use the existing filter.' },
    column: { type: 'string', description: 'Column letter (e.g. C) or the exact header text' },
    values: { type: 'array', items: { type: 'string' }, description: 'Show only rows whose cell shows one of these texts (as displayed, e.g. "25/03/2026", "1.000.000"). Use "" for blank cells.' },
    condition: { type: 'object', description: 'Condition filter. Numbers and dates (yyyy-mm-dd) for greater/less operators.', properties: {
      operator: { type: 'string', enum: ['equal', 'notEqual', 'greaterThan', 'greaterThanOrEqual', 'lessThan', 'lessThanOrEqual', 'contains', 'notContains', 'beginsWith', 'endsWith'] },
      value: { type: ['string', 'number'] },
      operator2: { type: 'string', enum: ['equal', 'notEqual', 'greaterThan', 'greaterThanOrEqual', 'lessThan', 'lessThanOrEqual', 'contains', 'notContains', 'beginsWith', 'endsWith'] },
      value2: { type: ['string', 'number'] },
      join: { type: 'string', enum: ['and', 'or'], description: 'How to combine the two conditions (default and)' },
    }, required: ['operator', 'value'], additionalProperties: false },
    fill_color: { type: 'string', description: '#rrggbb: show only rows whose cell in this column has this fill color' },
    font_color: { type: 'string', description: '#rrggbb: show only rows whose cell in this column has this font color' },
  }, required: ['column'], additionalProperties: false } }),
  T({ name: 'clear_filter', description: 'Show all rows again. With column: clear only that column\'s criteria. With remove=true: remove the filter arrows too.', input_schema: { type: 'object', properties: { sheet: { type: 'string' }, column: { type: 'string' }, remove: { type: 'boolean' } }, additionalProperties: false } }),
  T({ name: 'sort', description: 'Sort the rows of a table by one column, like Excel Sort A to Z / Z to A, or bring rows with a given fill/font color in that column to the top. The header row stays on top; whole rows of the table move together; hidden (filtered) rows are not moved.', input_schema: { type: 'object', properties: {
    sheet: { type: 'string' },
    range: { type: 'string', description: 'The table including its header row, e.g. A2:L53 (omit to use the filter range)' },
    column: { type: 'string', description: 'Column letter (e.g. C) or the exact header text' },
    order: { type: 'string', enum: ['asc', 'desc'], description: 'asc = A to Z / smallest first (default)' },
    has_header: { type: 'boolean', description: 'Whether the first row of range is a header (default true)' },
    fill_color: { type: 'string', description: '#rrggbb: sort by this fill color (rows with it go first)' },
    font_color: { type: 'string', description: '#rrggbb: sort by this font color (rows with it go first)' },
  }, required: ['column'], additionalProperties: false } }),
];

const OPS = new Set(['equal', 'notEqual', 'greaterThan', 'greaterThanOrEqual', 'lessThan', 'lessThanOrEqual']);
const norm = (v: string) => v.normalize('NFC').trim().toLowerCase();
const letterIndex = (v: string) => (/^[A-Z]{1,3}$/i.test(v.trim()) ? v.trim().toUpperCase().split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : -1);
/** Số hoặc ngày (yyyy-mm-dd, dd/mm/yyyy) -> số; ngày thành số ngày kiểu Excel */
function toNumber(v: unknown): number {
  if (typeof v === 'number') return v;
  const s = String(v).trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s), y = 0, mo = 0, d = 0;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; } else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s))) { d = +m[1]; mo = +m[2]; y = +m[3]; }
  if (y) return (Date.UTC(y, mo - 1, d) - Date.UTC(1899, 11, 30)) / 86400000;
  const n = Number(s.replace(/\s/g, ''));
  if (Number.isNaN(n)) throw new Error(`"${s}" is not a number or date`);
  return n;
}
/** '#RRGGBB' / '#RGB' / 'rgb(r,g,b)' -> 'rgb(r,g,b)' (cùng dạng ColorKit.toRgbString của Univer) */
function rgbString(v: string): string {
  const s = v.trim();
  let m = /^#?([0-9a-f]{6})$/i.exec(s);
  if (m) { const n = parseInt(m[1], 16); return `rgb(${n >> 16},${(n >> 8) & 255},${n & 255})`; }
  m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(s);
  if (m) return `rgb(${parseInt(m[1] + m[1], 16)},${parseInt(m[2] + m[2], 16)},${parseInt(m[3] + m[3], 16)})`;
  m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(s);
  if (m) return `rgb(${+m[1]},${+m[2]},${+m[3]})`;
  throw new Error(`"${v}" is not a color like #RRGGBB`);
}

function customFilter(op: string, val: unknown) {
  const t = String(val ?? '');
  switch (op) {
    case 'contains': return { val: `*${t}*` };
    case 'notContains': return { operator: 'notEqual', val: `*${t}*` };
    case 'beginsWith': return { val: `${t}*` };
    case 'endsWith': return { val: `*${t}` };
    case 'equal': return typeof val === 'number' ? { operator: 'equal', val } : { val: t };
    case 'notEqual': return typeof val === 'number' ? { operator: 'notEqual', val } : { operator: 'notEqual', val: t };
  }
  if (!OPS.has(op)) throw new Error(`Unknown operator "${op}"`);
  return { operator: op, val: toNumber(val) };
}

type FWs = NonNullable<ReturnType<NonNullable<ReturnType<FUniver['getActiveWorkbook']>>['getActiveSheet']>>;
type FRg = ReturnType<FWs['getRange']>;

/** Cột theo chữ cái (C) hoặc theo chữ ở hàng tiêu đề của bảng; phải nằm trong bảng */
function columnOf(ws: FWs, rg: FRg, spec: string): number {
  let c = letterIndex(spec);
  if (c < 0) {
    for (let i = rg.getColumn(); i <= rg.getLastColumn() && c < 0; i++) if (norm(String(ws.getRange(rg.getRow(), i).getDisplayValue() ?? '')) === norm(spec)) c = i;
    if (c < 0) throw new Error(`No column "${spec}" in the header row of ${rg.getA1Notation()}`);
  }
  if (c < rg.getColumn() || c > rg.getLastColumn()) throw new Error(`Column ${col(c)} is outside ${rg.getA1Notation()}`);
  return c;
}

/** Lưới chữ của một vùng: "số hàng: ô | ô | ..." (công thức hiện dạng =...) */
function grid(ws: FWs, r0: number, c0: number, r1: number, c1: number) {
  if (r1 < r0 || c1 < c0) return '(empty)';
  const rg = ws.getRange(r0, c0, r1 - r0 + 1, c1 - c0 + 1);
  const vals = rg.getDisplayValues(), fx = rg.getFormulas();
  const head = `   | ${Array.from({ length: c1 - c0 + 1 }, (_, i) => col(c0 + i)).join(' | ')}`;
  const lines = vals.map((row, i) => {
    const cells = row.map((v, j) => (fx[i]?.[j] ? fx[i][j] : String(v ?? '')).replace(/\n/g, ' '));
    while (cells.length && !cells[cells.length - 1]) cells.pop();
    return cells.length ? `${r0 + i + 1}: ${cells.join(' | ')}` : '';
  }).filter(Boolean);
  return [head, ...lines].join('\n');
}

export function sheetContext(api: FUniver | null) {
  const wb = api?.getActiveWorkbook(), ws = wb?.getActiveSheet();
  if (!wb || !ws) return '<sheet>(no workbook)</sheet>';
  const lr = ws.getLastRow(), lc = ws.getLastColumn();
  const r1 = Math.min(lr, ROWS - 1), c1 = Math.min(lc, COLS - 1);
  const more = lr > r1 || lc > c1 ? `\n(sheet has data up to ${col(lc)}${lr + 1}; use read_range for the rest)` : '';
  const sel = ws.getActiveRange()?.getA1Notation() ?? '';
  const sheets = wb.getSheets().map((s) => s.getSheetName()).join(', ');
  return `<workbook sheets="${sheets}" active="${ws.getSheetName()}" />\n<sheet>\n${grid(ws, 0, 0, r1, c1)}${more}\n</sheet>\n<selection>${sel}</selection>${filterInfo(ws)}`;
}

/** Bộ lọc đang có trên trang tính (để AI biết dòng nào đang bị ẩn) */
function filterInfo(ws: FWs) {
  try {
    const f = ws.getFilter();
    if (!f) return '';
    const rg = f.getRange();
    const cols: string[] = [];
    for (let c = rg.getColumn(); c <= rg.getLastColumn(); c++) {
      const k = f.getColumnFilterCriteria(c);
      if (k) cols.push(`${col(c)}: ${JSON.stringify({ ...k, colId: undefined })}`);
    }
    return `\n<filter range="${rg.getA1Notation()}" hidden_rows="${f.getFilteredOutRows().length}">${cols.join('; ')}</filter>`;
  } catch { return ''; }
}

export async function runSheetTool(api: FUniver | null, name: string, input: Record<string, unknown>): Promise<string> {
  const wb = api?.getActiveWorkbook();
  if (!wb) throw new Error('No workbook');
  const sheetOf = () => {
    const n = input.sheet;
    if (typeof n === 'string' && n) { const s = wb.getSheetByName(n); if (!s) throw new Error(`No sheet named "${n}"`); return s; }
    return wb.getActiveSheet();
  };
  const str = (k: string) => { const v = input[k]; if (typeof v !== 'string' || !v) throw new Error(`"${k}" must be a non-empty string`); return v; };
  switch (name) {
    case 'read_range': {
      const ws = sheetOf(), r = ws.getRange(str('range'));
      return grid(ws, r.getRow(), r.getColumn(), r.getLastRow(), r.getLastColumn());
    }
    case 'write_cells': {
      const ws = sheetOf(), start = ws.getRange(str('start'));
      const rows = input.values;
      if (!Array.isArray(rows) || !rows.length) throw new Error('"values" must be a non-empty array of rows');
      let n = 0;
      rows.forEach((row, i) => {
        if (!Array.isArray(row)) return;
        row.forEach((v, j) => {
          const cell = ws.getRange(start.getRow() + i, start.getColumn() + j);
          if (v === null || v === undefined) return;
          if (typeof v === 'string' && v.startsWith('=')) cell.setFormula(v);
          else cell.setValue(v as string | number | boolean);
          n++;
        });
      });
      return `Wrote ${n} cell(s).`;
    }
    case 'format_range': {
      const r = sheetOf().getRange(str('range'));
      if (input.clear_format === true) r.clearFormat();
      const n = applyCellFormat(r, input);
      if (!n && input.clear_format !== true) throw new Error('Give at least one formatting property');
      return 'ok';
    }
    case 'clear_range': sheetOf().getRange(str('range')).clearContent(); return 'ok';
    case 'add_sheet': { const s = wb.insertSheet(str('name')); wb.setActiveSheet(s); return 'ok'; }
    case 'filter': {
      const ws = sheetOf();
      let f = ws.getFilter();
      const want = typeof input.range === 'string' && input.range ? ws.getRange(input.range) : null;
      if (want && f && f.getRange().getA1Notation() !== want.getA1Notation()) { f.remove(); f = null; }
      if (!f) {
        if (!want) throw new Error('The sheet has no filter yet: give "range" = the table including its header row');
        f = want.createFilter();
        if (!f) throw new Error('Could not create a filter on ' + want.getA1Notation());
      }
      const rg = f.getRange();
      const c = columnOf(ws, rg, str('column'));
      const notes: string[] = [];
      let criteria: Record<string, unknown>;
      if (Array.isArray(input.values)) {
        // Khớp với chữ đang hiện trong cột (bỏ qua hoa/thường, khoảng trắng thừa, kiểu gõ dấu)
        const actual = new Map<string, Set<string>>();
        for (let r = rg.getRow() + 1; r <= rg.getLastRow(); r++) {
          const v = String(ws.getRange(r, c).getDisplayValue() ?? '');
          if (v) { const k = norm(v); if (!actual.has(k)) actual.set(k, new Set()); actual.get(k)!.add(v); }
        }
        const vals = new Set<string>(); let blank = false;
        for (const v of input.values.map((x) => String(x ?? ''))) {
          if (!v.trim()) { blank = true; continue; }
          const hit = actual.get(norm(v));
          if (hit) hit.forEach((x) => vals.add(x)); else { vals.add(v); notes.push(v); }
        }
        criteria = { colId: c, filters: { ...(vals.size ? { filters: [...vals] } : {}), ...(blank ? { blank: true } : {}) } };
      } else if (input.condition && typeof input.condition === 'object') {
        const k = input.condition as { operator: string; value: unknown; operator2?: string; value2?: unknown; join?: string };
        const list = [customFilter(k.operator, k.value)];
        if (k.operator2) list.push(customFilter(k.operator2, k.value2));
        criteria = { colId: c, customFilters: { ...(list.length > 1 && k.join !== 'or' ? { and: 1 } : {}), customFilters: list } };
      } else if (typeof input.fill_color === 'string') criteria = { colId: c, colorFilters: { cellFillColors: [rgbString(input.fill_color)] } };
      else if (typeof input.font_color === 'string') criteria = { colId: c, colorFilters: { cellTextColors: [rgbString(input.font_color)] } };
      else throw new Error('Give one of: values, condition, fill_color, font_color');
      f.setColumnFilterCriteria(c, criteria as never);
      const total = rg.getLastRow() - rg.getRow();
      const hidden = f.getFilteredOutRows().length;
      return `Filter ${rg.getA1Notation()}, column ${col(c)}: ${total - hidden} of ${total} row(s) shown.` + (notes.length ? ` No cell shows: ${notes.join(', ')}.` : '');
    }
    case 'clear_filter': {
      const ws = sheetOf(), f = ws.getFilter();
      if (!f) return 'The sheet has no filter.';
      if (input.remove === true) { f.remove(); return 'Filter removed; all rows are shown.'; }
      if (typeof input.column === 'string' && input.column) { const c = columnOf(ws, f.getRange(), input.column); f.removeColumnFilterCriteria(c); return `Cleared the filter of column ${col(c)}.`; }
      f.removeFilterCriteria();
      return 'Cleared all filter criteria; all rows are shown.';
    }
    case 'sort': {
      const ws = sheetOf();
      const rg = typeof input.range === 'string' && input.range ? ws.getRange(input.range) : ws.getFilter()?.getRange();
      if (!rg) throw new Error('Give "range" = the table including its header row');
      const c = columnOf(ws, rg, str('column'));
      const top = rg.getRow() + (input.has_header === false ? 0 : 1);
      if (top >= rg.getLastRow()) throw new Error('Nothing to sort: the table needs at least two data rows');
      const color = typeof input.fill_color === 'string' ? input.fill_color : typeof input.font_color === 'string' ? input.font_color : '';
      if (color) {
        const inj = (api as unknown as { _injector?: Injector })._injector;
        if (!inj) throw new Error('Sorting by color is not available');
        const { sortByColor } = await import('./sheetFilter');
        let err = '';
        const fm = { unitId: wb.getId(), subUnitId: ws.getSheetId(), getRange: () => ({ startRow: top - 1, endRow: rg.getLastRow(), startColumn: rg.getColumn(), endColumn: rg.getLastColumn() }) };
        const ok = sortByColor(inj, fm, c, typeof input.fill_color === 'string' ? 'bg' : 'cl', rgbString(color), (m) => { err = m; });
        if (err) throw new Error(err);
        return ok ? `Rows with color ${color} in column ${col(c)} moved to the top.` : `No visible row has color ${color} in column ${col(c)}.`;
      }
      const data = ws.getRange(top, rg.getColumn(), rg.getLastRow() - top + 1, rg.getLastColumn() - rg.getColumn() + 1);
      data.sort({ column: c - rg.getColumn(), ascending: input.order !== 'desc' });
      return `Sorted ${data.getA1Notation()} by column ${col(c)} (${input.order === 'desc' ? 'Z to A' : 'A to Z'}).`;
    }
  }
  throw new Error(`Unknown tool ${name}`);
}

export const SHEET_QUICK = ['Summarize the data in this sheet', 'Add a total row with formulas', 'Check the formulas for errors', 'Format the table neatly (header, number format, borders)', 'Make a summary table by category'];
