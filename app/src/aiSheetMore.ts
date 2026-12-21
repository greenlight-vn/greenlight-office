// Công cụ AI bổ sung cho Bảng tính: thiết lập trang in, loại bỏ trùng lặp, tên vùng.
// Không nhập tĩnh giá trị nào của Univer (AiPanel cũng tải ở phân hệ Ảnh / Trình chiếu): phần cần Univer nạp bằng import() động.
import type Anthropic from '@anthropic-ai/sdk';
import type { FUniver } from '@univerjs/presets';
import type { PageMargins, PageSetup } from './xlsxExtras';
import { MARGIN_PRESETS, PAPER_SIZES, colName, marginsOf, normArea, normCols, normRows, paperOf, scaleOf, withScale, keepSheetScaling } from './sheetPageSetup';
import { sheetPagesOf } from './sheetPages';

const T = (x: Anthropic.Beta.BetaTool): Anthropic.Beta.BetaTool => ({ ...x, eager_input_streaming: true });
const HF = { type: 'object', properties: { left: { type: 'string' }, center: { type: 'string' }, right: { type: 'string' } }, additionalProperties: false } as const;
export const SHEET_MORE_TOOLS: Anthropic.Beta.BetaTool[] = [
  T({
    name: 'page_setup',
    description: 'Read or change how a sheet prints (Page Layout tab): orientation, paper size, margins, scaling, print area, rows/columns repeated on every page, manual page breaks, gridlines/headings, centering, header/footer. Only the given properties change; call with no properties to read the current setup. Applies when printing, exporting PDF and in the saved .xlsx.',
    input_schema: { type: 'object', properties: {
      sheet: { type: 'string', description: 'Sheet name (default: active sheet)' },
      orientation: { type: 'string', enum: ['portrait', 'landscape'] },
      paper: { type: 'string', enum: PAPER_SIZES.map((p) => p.label) },
      margin_preset: { type: 'string', enum: ['normal', 'wide', 'narrow'] },
      margins_cm: { type: 'object', description: 'Custom margins in centimetres', properties: { top: { type: 'number' }, bottom: { type: 'number' }, left: { type: 'number' }, right: { type: 'number' }, header: { type: 'number' }, footer: { type: 'number' } }, additionalProperties: false },
      fit_width: { type: 'integer', description: 'Shrink to this many pages wide (0 = automatic)' },
      fit_height: { type: 'integer', description: 'Shrink to this many pages tall (0 = automatic)' },
      scale: { type: 'integer', description: 'Print scale in percent (10-400); turns off fit_width/fit_height' },
      print_area: { type: 'string', description: 'A1 range such as A1:F40 (several ranges separated by commas); empty string clears it' },
      title_rows: { type: 'string', description: 'Rows repeated at the top of every page, e.g. 1:2; empty string clears' },
      title_cols: { type: 'string', description: 'Columns repeated at the left of every page, e.g. A:B; empty string clears' },
      add_row_breaks: { type: 'array', items: { type: 'integer' }, description: 'Row numbers (1-based) that must start a new page' },
      add_col_breaks: { type: 'array', items: { type: 'string' }, description: 'Column letters that must start a new page' },
      clear_breaks: { type: 'boolean', description: 'Remove all manual page breaks first' },
      print_gridlines: { type: 'boolean' }, print_headings: { type: 'boolean' },
      center_horizontally: { type: 'boolean' }, center_vertically: { type: 'boolean' },
      header: { ...HF, description: 'Header text; codes: &P page number, &N page count, &D date, &T time, &F file name, &A sheet name' },
      footer: { ...HF, description: 'Footer text; same codes as header' },
    }, additionalProperties: false },
  }),
  T({
    name: 'remove_duplicates',
    description: 'Delete duplicate rows inside a range (Data > Remove Duplicates). Rows are compared on the given columns (default: all columns of the range); the first occurrence is kept and the remaining rows move up. Cells outside the range are not touched.',
    input_schema: { type: 'object', properties: {
      range: { type: 'string', description: 'A1 range of the table including its header row, e.g. A1:D200' },
      columns: { type: 'array', items: { type: 'string' }, description: 'Column letters (or header texts) to compare; omit to compare whole rows' },
      has_header: { type: 'boolean', description: 'First row of the range is a header (default true)' },
      sheet: { type: 'string' },
    }, required: ['range'], additionalProperties: false },
  }),
  T({
    name: 'define_name',
    description: 'Manage named ranges (Formulas > Name Manager). Give name + refers_to to create or replace a name; name + delete:true to remove it; no arguments to list every name. Names can then be used in formulas, e.g. =SUM(DoanhThu).',
    input_schema: { type: 'object', properties: {
      name: { type: 'string', description: 'Starts with a letter or underscore, no spaces' },
      refers_to: { type: 'string', description: "Absolute reference with sheet name, e.g. 'Sheet 1'!$B$2:$B$50, or a formula starting with =" },
      comment: { type: 'string' },
      scope_sheet: { type: 'string', description: 'Limit the name to this sheet (default: whole workbook)' },
      delete: { type: 'boolean' },
    }, additionalProperties: false },
  }),
  T({
    name: 'format_as_table',
    description: 'Style a data range as a table (Home > Format as Table): coloured bold header row, banded rows, cell borders, and filter buttons on the header. Only formatting changes; values stay as they are.',
    input_schema: { type: 'object', properties: {
      range: { type: 'string', description: 'A1 range of the table including its header row, e.g. A1:E40' },
      style: { type: 'string', enum: ['green', 'blue', 'orange', 'purple', 'gold', 'gray'] },
      has_header: { type: 'boolean', description: 'First row is a header (default true)' },
      banded_rows: { type: 'boolean', description: 'Alternate row shading (default true)' },
      filter: { type: 'boolean', description: 'Add filter buttons to the header (default true)' },
      sheet: { type: 'string' },
    }, required: ['range'], additionalProperties: false },
  }),
  T({
    name: 'goal_seek',
    description: 'Goal Seek (Data > Goal Seek): find the number to put in one input cell so that a formula cell returns the target value, e.g. the price that gives a profit of 50,000,000. Writes the found value into the input cell.',
    input_schema: { type: 'object', properties: {
      set_cell: { type: 'string', description: 'Cell holding the formula, e.g. B6' },
      to_value: { type: 'number' },
      by_changing_cell: { type: 'string', description: 'Input cell holding a number (not a formula) that the formula depends on, e.g. B2' },
      sheet: { type: 'string' },
    }, required: ['set_cell', 'to_value', 'by_changing_cell'], additionalProperties: false },
  }),
  T({
    name: 'insert_chart',
    description: 'Draw a chart from a data range and place it on the sheet to the right of the data (Insert > Chart). First row = series names, first column = category labels. The chart is a picture: it is saved and printed with the workbook but does not update when the data changes, so insert it again after editing data.',
    input_schema: { type: 'object', properties: {
      range: { type: 'string', description: 'A1 range with labels and numbers, e.g. A1:C8' },
      type: { type: 'string', enum: ['column', 'bar', 'line', 'pie'] },
      title: { type: 'string' },
      sheet: { type: 'string' },
    }, required: ['range', 'type'], additionalProperties: false },
  }),
];
const NAMES = new Set(SHEET_MORE_TOOLS.map((x) => x.name));
export const isSheetMoreTool = (name: string) => NAMES.has(name);

const cm = (inch: number) => Math.round(inch * 254) / 100;
const colIndex = (s: string) => { let n = 0; for (const ch of s.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
function describe(sheet: string, p: PageSetup) {
  const m = marginsOf(p), sc = scaleOf(p), paper = paperOf(p.paper);
  return JSON.stringify({
    sheet,
    orientation: p.landscape ? 'landscape' : 'portrait',
    paper: paper.label,
    margins_cm: { top: cm(m.t), bottom: cm(m.b), left: cm(m.l), right: cm(m.r), header: cm(m.h), footer: cm(m.f) },
    scaling: sc.w || sc.h ? { fit_width: sc.w, fit_height: sc.h } : { scale: sc.scale },
    print_area: p.printArea ?? '(whole sheet)',
    title_rows: p.titleRows ?? '', title_cols: p.titleCols ?? '',
    row_breaks: (p.rowBreaks ?? []).map((r) => r + 1), col_breaks: (p.colBreaks ?? []).map(colName),
    print_gridlines: !!p.gridlines, print_headings: !!p.headings,
    center_horizontally: !!p.centerH, center_vertically: !!p.centerV,
    header: p.header ?? {}, footer: p.footer ?? {},
  });
}

export async function runSheetMoreTool(api: FUniver | null, name: string, input: Record<string, unknown>): Promise<string> {
  const wb = api?.getActiveWorkbook();
  if (!api || !wb) throw new Error('No workbook');
  const sheetOf = (key = 'sheet') => {
    const n = input[key];
    if (typeof n === 'string' && n) { const s = wb.getSheetByName(n); if (!s) throw new Error(`No sheet named "${n}"`); return s; }
    return wb.getActiveSheet();
  };
  switch (name) {
    case 'page_setup': {
      const pages = sheetPagesOf(api);
      if (!pages) throw new Error('Page setup is not available for this workbook');
      const ws = sheetOf();
      let p: PageSetup = { ...pages.get(ws.getSheetId()) };
      const before = JSON.stringify(p);
      if (input.orientation === 'portrait' || input.orientation === 'landscape') p.landscape = input.orientation === 'landscape';
      if (typeof input.paper === 'string') {
        const ps = PAPER_SIZES.find((x) => x.label.toLowerCase() === String(input.paper).toLowerCase() || x.label.toLowerCase().startsWith(String(input.paper).toLowerCase()));
        if (!ps) throw new Error(`Unknown paper size "${input.paper}". Use one of: ${PAPER_SIZES.map((x) => x.label).join(', ')}`);
        p.paper = ps.code === 9 ? undefined : ps.code;
      }
      if (typeof input.margin_preset === 'string') {
        const mp = MARGIN_PRESETS.find((x) => x.k === input.margin_preset);
        if (!mp) throw new Error('margin_preset must be normal, wide or narrow');
        p.margins = mp.k === 'normal' ? undefined : { ...mp.m };
      }
      if (input.margins_cm && typeof input.margins_cm === 'object') {
        const src = input.margins_cm as Record<string, unknown>;
        const m: PageMargins = { ...marginsOf(p) };
        const map: Record<string, keyof PageMargins> = { top: 't', bottom: 'b', left: 'l', right: 'r', header: 'h', footer: 'f' };
        for (const [k, key] of Object.entries(map)) {
          const v = src[k];
          if (typeof v !== 'number') continue;
          if (!(v >= 0 && v <= 25)) throw new Error(`margins_cm.${k} must be between 0 and 25`);
          m[key] = Math.round((v / 2.54) * 1000) / 1000;
        }
        p.margins = m;
      }
      const sc = scaleOf(p);
      if (typeof input.scale === 'number') {
        if (!(input.scale >= 10 && input.scale <= 400)) throw new Error('scale must be between 10 and 400');
        p = withScale(p, 0, 0, Math.round(input.scale));
      } else if (typeof input.fit_width === 'number' || typeof input.fit_height === 'number') {
        const w = typeof input.fit_width === 'number' ? Math.max(0, Math.round(input.fit_width)) : sc.w;
        const h = typeof input.fit_height === 'number' ? Math.max(0, Math.round(input.fit_height)) : sc.h;
        p = withScale(p, w, h, sc.scale);
      }
      if (typeof input.scale === 'number' || typeof input.fit_width === 'number' || typeof input.fit_height === 'number') keepSheetScaling();
      if (typeof input.print_area === 'string') {
        const a = input.print_area.trim() ? normArea(input.print_area) : '';
        if (a == null) throw new Error('print_area must be an A1 range such as A1:F40');
        p.printArea = a || undefined;
      }
      if (typeof input.title_rows === 'string') {
        const r = normRows(input.title_rows);
        if (r == null) throw new Error('title_rows must look like 1:2');
        p.titleRows = r || undefined;
      }
      if (typeof input.title_cols === 'string') {
        const c = normCols(input.title_cols);
        if (c == null) throw new Error('title_cols must look like A:B');
        p.titleCols = c || undefined;
      }
      if (input.clear_breaks === true) { p.rowBreaks = undefined; p.colBreaks = undefined; }
      if (Array.isArray(input.add_row_breaks)) {
        const rows = input.add_row_breaks.filter((x): x is number => typeof x === 'number' && x >= 2).map((x) => Math.round(x) - 1);
        p.rowBreaks = [...new Set([...(p.rowBreaks ?? []), ...rows])].sort((a, b) => a - b);
      }
      if (Array.isArray(input.add_col_breaks)) {
        const cols = input.add_col_breaks.filter((x): x is string => typeof x === 'string' && /^[A-Za-z]{1,3}$/.test(x)).map(colIndex).filter((x) => x > 0);
        p.colBreaks = [...new Set([...(p.colBreaks ?? []), ...cols])].sort((a, b) => a - b);
      }
      if (typeof input.print_gridlines === 'boolean') p.gridlines = input.print_gridlines || undefined;
      if (typeof input.print_headings === 'boolean') p.headings = input.print_headings || undefined;
      if (typeof input.center_horizontally === 'boolean') p.centerH = input.center_horizontally || undefined;
      if (typeof input.center_vertically === 'boolean') p.centerV = input.center_vertically || undefined;
      for (const part of ['header', 'footer'] as const) {
        const v = input[part];
        if (!v || typeof v !== 'object') continue;
        const o = v as Record<string, unknown>;
        const txt = (k: string) => (typeof o[k] === 'string' && o[k] ? String(o[k]) : undefined);
        const hf = { l: txt('left'), c: txt('center'), r: txt('right') };
        p[part] = hf.l || hf.c || hf.r ? hf : undefined;
      }
      if (JSON.stringify(p) !== before) pages.set(ws.getSheetId(), p);
      return describe(ws.getSheetName(), p);
    }
    case 'remove_duplicates': {
      const { removeDuplicates } = await import('./sheetTools');
      const ws = sheetOf();
      if (typeof input.range !== 'string' || !input.range) throw new Error('"range" must be an A1 range');
      const r = ws.getRange(input.range);
      const box = { r0: r.getRow(), c0: r.getColumn(), r1: r.getLastRow(), c1: r.getLastColumn() };
      const header = input.has_header !== false;
      let cols = Array.from({ length: box.c1 - box.c0 + 1 }, (_, i) => box.c0 + i);
      if (Array.isArray(input.columns) && input.columns.length) {
        const heads = header ? ws.getRange(box.r0, box.c0, 1, cols.length).getValues()[0].map((v) => String(v ?? '').trim().toLowerCase()) : [];
        cols = input.columns.map((x) => {
          const s = String(x).trim();
          const byHead = heads.indexOf(s.toLowerCase());
          if (byHead >= 0) return box.c0 + byHead;
          if (/^[A-Za-z]{1,3}$/.test(s)) { const c = colIndex(s); if (c >= box.c0 && c <= box.c1) return c; }
          throw new Error(`Column "${s}" is not in ${input.range}`);
        });
      }
      const res = removeDuplicates(api, ws, box, [...new Set(cols)], header);
      return res.removed ? `${res.removed} duplicate row(s) removed; ${res.remain} unique row(s) remain.` : 'No duplicate rows found.';
    }
    case 'format_as_table': {
      const { formatAsTable, parseBox } = await import('./sheetMore');
      const { boxA1 } = await import('./sheetTools');
      const ws = sheetOf();
      const box = typeof input.range === 'string' ? parseBox(input.range) : null;
      if (!box) throw new Error('"range" must be an A1 range such as A1:E40');
      const err = formatAsTable(api, ws, box, typeof input.style === 'string' ? input.style : 'green', { header: input.has_header !== false, banded: input.banded_rows !== false, filter: input.filter !== false });
      if (err) throw new Error(err);
      return `Formatted ${boxA1(box)} as a table.`;
    }
    case 'goal_seek': {
      const { goalSeek } = await import('./sheetMore');
      const ws = sheetOf();
      if (typeof input.to_value !== 'number') throw new Error('"to_value" must be a number');
      const r = await goalSeek(api, ws, String(input.set_cell ?? ''), input.to_value, String(input.by_changing_cell ?? ''));
      if (r.error) throw new Error(r.error);
      return r.ok
        ? `Solution found after ${r.iterations} step(s): ${String(input.by_changing_cell).toUpperCase()} = ${r.value}, which makes ${String(input.set_cell).toUpperCase()} = ${r.result}.`
        : `No solution found; the closest value tried was ${r.value}. ${String(input.by_changing_cell).toUpperCase()} was left unchanged.`;
    }
    case 'insert_chart': {
      const { insertChart, parseBox } = await import('./sheetMore');
      const ws = sheetOf();
      const box = typeof input.range === 'string' ? parseBox(input.range) : null;
      if (!box) throw new Error('"range" must be an A1 range such as A1:C8');
      const kind = (['column', 'bar', 'line', 'pie'] as const).find((k) => k === input.type);
      if (!kind) throw new Error('"type" must be column, bar, line or pie');
      const err = await insertChart(ws, box, kind, typeof input.title === 'string' ? input.title : '');
      if (err) throw new Error(err);
      return `Inserted a ${kind} chart (as a picture) to the right of ${String(input.range)}.`;
    }
    case 'define_name': {
      const { defineName, listDefinedNames } = await import('./sheetTools');
      const list = () => JSON.stringify(listDefinedNames(api).map((n) => ({ name: n.name, refers_to: n.ref, scope: n.local ? (wb.getSheetBySheetId(n.local)?.getSheetName() ?? 'sheet') : 'workbook', comment: n.comment })));
      if (typeof input.name !== 'string' || !input.name.trim()) return list();
      const nm = input.name.trim();
      if (input.delete === true) {
        const ok = wb.deleteDefinedName(nm);
        if (!ok) throw new Error(`No name "${nm}"`);
        return `Deleted name ${nm}.`;
      }
      if (typeof input.refers_to !== 'string' || !input.refers_to.trim()) throw new Error('"refers_to" is required to define a name');
      const scope = typeof input.scope_sheet === 'string' && input.scope_sheet ? sheetOf('scope_sheet').getSheetId() : undefined;
      const err = defineName(api, nm, input.refers_to, { sheetId: scope, comment: typeof input.comment === 'string' ? input.comment : undefined });
      if (err) throw new Error(err);
      return `Name ${nm} now refers to ${input.refers_to.trim()}.`;
    }
  }
  throw new Error(`Unknown tool ${name}`);
}
