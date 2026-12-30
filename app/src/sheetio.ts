// Chuyển đổi giữa file Excel (qua SheetJS) và dữ liệu Univer (IWorkbookData).
// Giữ: giá trị, công thức, định dạng số, ô gộp, độ rộng cột, chiều cao dòng.
// Định dạng ô (viền, màu, phông, căn lề...), cố định ô, định dạng có điều kiện... đọc ở xlsxStyles.ts
import * as XLSX from 'xlsx';
import { readXlsxFormat, maxDigitWidth, richDoc, cellOf, type BookFiles, isPlainRef, type SheetFormat, type AutoFilterRaw, type WorkbookName } from './xlsxStyles';
import { decodeText, isTextSheet } from './textDecode';
import { canonicalFormula } from './formulaText';
import type { PageSetup } from './xlsxExtras';
import { ColorKit, getNumfmtLocaleTag, LocaleType, numfmt, type IWorkbookData } from '@univerjs/presets';

type Cell = { v?: string | number | boolean; f?: string; t?: number; s?: { n?: { pattern: string } } | string; p?: { body?: { dataStream?: string } } };
// Univer CellValueType: 1 chuỗi, 2 số, 3 boolean
const T_STRING = 1, T_NUMBER = 2, T_BOOL = 3;

/* ---------- Tên vùng (Name Manager) ---------- */
// Nạp tên vùng cùng lúc với sổ (tài nguyên SHEET_DEFINED_NAME_PLUGIN) thay vì thêm từng tên sau khi mở:
// mỗi lần thêm tên bằng lệnh, Univer quét lại toàn bộ công thức của sổ (tệp có 60.000 công thức mất hàng chục giây)
export const NAMES_RES = 'SHEET_DEFINED_NAME_PLUGIN';
function namesResource(names: WorkbookName[], ids: string[]) {
  const out: Record<string, { id: string; name: string; formulaOrRefString: string; comment?: string; localSheetId: string }> = {};
  const seen = new Set<string>();
  names.forEach((n, i) => {
    const scope = n.local != null ? ids[n.local] : 'AllDefaultWorkbook';
    if (!scope || seen.has(scope + '\n' + n.name.toLowerCase())) return;
    seen.add(scope + '\n' + n.name.toLowerCase());
    const body = n.ref.replace(/^=/, '');
    const id = `gl-name-${i}`;
    out[id] = { id, name: n.name, formulaOrRefString: isPlainRef(body) ? body : '=' + body, localSheetId: scope, ...(n.comment ? { comment: n.comment } : {}) };
  });
  return out;
}

/* ---------- Bộ lọc tự động (AutoFilter) ---------- */
// Univer lưu bộ lọc trong tài nguyên SHEET_FILTER_PLUGIN: { [id trang tính]: IAutoFilter }, colId là cột tuyệt đối
export const FILTER_RES = 'SHEET_FILTER_PLUGIN';
type URange = { startRow: number; endRow: number; startColumn: number; endColumn: number };
export type UFilterColumn = {
  colId: number;
  filters?: { filters?: string[]; blank?: true };
  customFilters?: { and?: 1; customFilters: { operator?: string; val: string | number }[] };
  colorFilters?: { cellFillColors?: (string | null)[]; cellTextColors?: string[] };
};
export type UFilter = { ref: URange; filterColumns?: UFilterColumn[]; cachedFilteredOut?: number[] };
const CUSTOM_OPS = new Set(['greaterThan', 'greaterThanOrEqual', 'lessThan', 'lessThanOrEqual', 'notEqual']);

/** AutoFilter đọc từ tệp -> dữ liệu bộ lọc của Univer. Hàng bị ẩn trong vùng lọc (Excel ẩn hàng đã lọc) được
 *  chuyển thành "hàng đã lọc" để bỏ lọc là hiện lại, không thành hàng ẩn thủ công. */
function toUniverFilter(af: AutoFilterRaw, cells: Record<number, Record<number, Cell>>, rows: Record<number, { h?: number; hd?: number }>, patternOf: (c: Cell) => string | undefined): UFilter {
  const { ref } = af;
  const filterColumns: UFilterColumn[] = [];
  const locale = getNumfmtLocaleTag(LocaleType.VI_VN); // sổ luôn tạo với locale viVN (xem wrap)
  for (const c of af.cols) {
    if (c.col < ref.startColumn || c.col > ref.endColumn) continue;
    if (c.values || c.blank || c.dates) {
      const vals = new Set(c.values ?? []);
      // Lọc theo ngày (dateGroupItem): lấy đúng chữ hiển thị của các ô ngày khớp nhóm năm/tháng/ngày
      if (c.dates?.length) for (let r = ref.startRow + 1; r <= ref.endRow; r++) {
        const cell = cells[r]?.[c.col];
        const pat = cell && typeof cell.v === 'number' ? patternOf(cell) : undefined;
        if (!pat || !numfmt.isDateFormat(pat)) continue;
        const [y, m, d, h, mi, s] = numfmt.dateFromSerial(cell!.v as number);
        const hit = c.dates.some((g) => g.y === y && (g.g === 'year' || (g.m === m && (g.g === 'month' || (g.d === d
          && (g.g === 'day' || (g.h === h && (g.g === 'hour' || (g.mi === mi && (g.g === 'minute' || g.s === s))))))))));
        if (hit) vals.add(numfmt.format(pat, cell!.v as number, { locale, throws: false }));
      }
      filterColumns.push({ colId: c.col, filters: { ...(vals.size ? { filters: [...vals] } : {}), ...(c.blank ? { blank: true as const } : {}) } });
    } else if (c.custom?.items.length) {
      const items = c.custom.items.slice(0, 2).map((x) => ({ ...(x.op && CUSTOM_OPS.has(x.op) ? { operator: x.op } : {}), val: x.val }));
      filterColumns.push({ colId: c.col, customFilters: { ...(c.custom.and && items.length > 1 ? { and: 1 as const } : {}), customFilters: items } });
    } else if (c.color?.rgb) {
      const rgb = new ColorKit(c.color.rgb).toRgbString();
      filterColumns.push({ colId: c.col, colorFilters: c.color.fill ? { cellFillColors: [rgb] } : { cellTextColors: [rgb] } });
    }
  }
  const out: UFilter = { ref, filterColumns };
  if (af.hasCriteria) {
    const hidden: number[] = [];
    for (let r = ref.startRow + 1; r <= ref.endRow; r++) {
      const row = rows[r];
      if (!row?.hd) continue;
      hidden.push(r);
      delete row.hd;
      if (!row.h) delete rows[r];
    }
    out.cachedFilteredOut = hidden;
  }
  return out;
}

/** Các đoạn hàng [đầu, cuối] có ô xuống dòng mà tệp không ghi chiều cao: Excel tự giãn khi mở, nếu không chữ tràn sang hàng khác */
function wrappedRows(cells: Record<number, Record<number, Cell>>, rows: Record<number, { h?: number }>, cols: Record<number, { s?: string }>, styleOf: (s: unknown) => { tb?: number } | undefined): [number, number][] {
  const list: number[] = [];
  for (const [rs, row] of Object.entries(cells)) {
    const r = +rs;
    if (rows[r]?.h) continue;
    const rowStyle = styleOf((rows[r] as { s?: string } | undefined)?.s);
    for (const [cs, cell] of Object.entries(row)) {
      if (cell.v == null || cell.v === '') continue;
      const st = styleOf(cell.s) ?? rowStyle ?? styleOf(cols[+cs]?.s);
      if (st?.tb === 3) { list.push(r); break; }
    }
    if (list.length >= 5000) break; // tệp rất lớn: chỉ giãn phần đầu để mở nhanh
  }
  list.sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (const r of list) {
    const last = out[out.length - 1];
    if (last && last[1] === r - 1) last[1] = r; else out.push([r, r]);
  }
  return out;
}

/** Sổ mới: phông Times New Roman 12; cột, hàng rộng cao như Excel với phông này */
const NEW_FONT = { ff: 'Times New Roman', fs: 12 };
export function blankWorkbook(name = 'Bảng tính'): IWorkbookData {
  const fmt: SheetFormat = { cellStyle: new Map(), rowStyle: new Map(), colStyle: new Map(), rich: new Map(), maxR: 0, maxC: 0, cf: [], dv: [], defaultColWidth: 72, defaultRowHeight: 21 };
  return wrap(name, [{ name: 'Trang tính1', cells: {}, merges: [], cols: {}, rows: {}, maxR: 0, maxC: 0, fmt }], {}, NEW_FONT);
}
/** Thiết lập trang của sổ mới: A4, lề theo Nghị định 30/2020/NĐ-CP (trên, dưới, phải 2 cm, trái 3 cm; ở đây tính bằng inch) */
export const NEW_SHEET_PAGE: PageSetup = { paper: 9, margins: { l: 1.18, r: 0.79, t: 0.79, b: 0.79, h: 0.3, f: 0.3 } };

type SheetConfig = { defaultStyle?: unknown; defaultRowHeight?: number; defaultColumnWidth?: number };
/** Trang tính thêm vào sổ lấy phông mặc định của trang đang mở, như Excel (Univer để trống thì ra Arial 11) */
export function installSheetDefaults(commands: { beforeCommandExecuted(fn: (c: { id: string; params?: unknown }) => void): { dispose(): void } }, current: () => SheetConfig | undefined) {
  return commands.beforeCommandExecuted(({ id, params }) => {
    if (id !== 'sheet.mutation.insert-sheet') return;
    const s = (params as { sheet?: SheetConfig }).sheet, from = current();
    if (!s || s.defaultStyle || !from?.defaultStyle) return;
    s.defaultStyle = structuredClone(from.defaultStyle);
    s.defaultRowHeight = from.defaultRowHeight; s.defaultColumnWidth = from.defaultColumnWidth;
  });
}

/** SheetJS đôi khi đọc tên tác giả UTF-8 thành Latin-1 ("Nguyá»n") -> giải mã lại */
function fixMojibake(s: string) {
  if (!/[\u00c0-\u00ff]/.test(s) || /[^\u0000-\u00ff]/.test(s)) return s;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(s, (ch) => ch.charCodeAt(0))); } catch { return s; }
}
/** Ghi chú / bình luận ô đọc từ tệp (Univer nhận qua API sau khi tạo sổ) */
export type CellComment = { sheet: number; r: number; c: number; author: string; text: string };

/** Chữ hiện trong ô lỗi theo mã lỗi của SheetJS */
const ERR_TEXT: Record<number, string> = { 0x00: '#NULL!', 0x07: '#DIV/0!', 0x0f: '#VALUE!', 0x17: '#REF!', 0x1d: '#NAME?', 0x24: '#NUM!', 0x2a: '#N/A', 0x2b: '#GETTING_DATA' };
/** Gói .xlsx/.xlsm (kể cả .xls thật ra là xlsx đổi đuôi) */
function isOoxml(data: ArrayBuffer, name: string) {
  const b = new Uint8Array(data, 0, Math.min(2, data.byteLength));
  return b[0] === 0x50 && b[1] === 0x4b && /\.(xlsx|xlsm|xltx|xltm|xls|xlt)$/i.test(name);
}

export function readWorkbook(data: ArrayBuffer, name: string, comments: CellComment[] = []): IWorkbookData {
  // CSV/TSV: tự giải mã UTF-8 / bảng mã tiếng Việt để không lỗi dấu
  const wb = isTextSheet(name)
    ? XLSX.read(decodeText(data), { type: 'string', cellFormula: true, cellNF: true, cellDates: false, ...(/\.(tsv|tab)$/i.test(name) ? { FS: '\t' } : {}) })
    // cellStyles: bắt buộc để SheetJS đọc độ rộng cột / chiều cao hàng / cột ẩn của tệp gốc
    : XLSX.read(data, { type: 'array', cellFormula: true, cellNF: true, cellDates: false, cellStyles: true, bookFiles: true,
      // Không cần chữ đã định dạng sẵn của từng ô (Univer tự định dạng khi vẽ): bớt khoảng 1/5 thời gian đọc tệp lớn
      ...(isOoxml(data, name) ? { cellText: false, cellHTML: false } : {}) });
  // Định dạng ô của tệp xlsx (SheetJS bản miễn phí không đọc)
  let fmt: ReturnType<typeof readXlsxFormat> = null;
  if (!isTextSheet(name)) { try { fmt = readXlsxFormat(data, wb as BookFiles); } catch (e) { console.warn('xlsx format', e); } }
  const sheets = wb.SheetNames.map((sn, si) => {
    const ws = wb.Sheets[sn] ?? {};
    const cells: Record<number, Record<number, Cell>> = {};
    const notes: CellComment[] = [];
    // Duyệt đúng các ô có trong tệp, không duyệt cả vùng <dimension> tệp tự khai: có tệp khai tới XFD1048576
    // (17 tỉ ô, treo máy), có tệp lại khai thiếu, vd. "A1:B2" (trước đây các ô nằm ngoài bị mất)
    let endR = 0, endC = 0;
    for (const ref of Object.keys(ws)) {
      if (ref.charCodeAt(0) === 33 /* ! */) continue;
      const x = ws[ref] as XLSX.CellObject | undefined;
      const { r, c } = XLSX.utils.decode_cell(ref);
      if (r < 0 || c < 0) continue;
      if (r > endR) endR = r;
      if (c > endC) endC = c;
      if (x?.c?.length) for (const k of x.c) if (k.t?.trim()) notes.push({ sheet: si, r, c, author: fixMojibake(k.a || ''), text: fixMojibake(k.t.trim()) });
      if (!x || (x.v === undefined && !x.f)) continue;
      const cell: Cell = {};
      if (x.f) cell.f = canonicalFormula('=' + x.f); // tệp do bản cũ lưu có thể còn =ROUND(A1;0)
      if (x.t === 'n') { cell.v = x.v as number; cell.t = T_NUMBER; }
      else if (x.t === 'b') { cell.v = x.v ? 1 : 0; cell.t = T_BOOL; }
      else if (x.t === 'e') { cell.v = x.w ?? ERR_TEXT[x.v as number] ?? '#ERR'; cell.t = T_STRING; }
      else if (x.v !== undefined) { cell.v = String(x.v); cell.t = T_STRING; }
      if (x.z && x.z !== 'General' && typeof x.z === 'string') cell.s = { n: { pattern: x.z } };
      (cells[r] ??= {})[c] = cell;
    }
    notes.sort((a, b) => a.r - b.r || a.c - b.c);
    comments.push(...notes);
    for (const m of ws['!merges'] || []) { endR = Math.max(endR, m.e.r); endC = Math.max(endC, m.e.c); }
    const sf = fmt?.sheets[si];
    if (sf) for (const [k, xf] of sf.cellStyle) {
      const [r, c] = cellOf(k);
      const cell = ((cells[r] ??= {})[c] ??= {});
      cell.s = 'x' + xf; // kiểu đầy đủ (gồm định dạng số) nằm trong bảng styles của sổ
    }
    // Độ rộng cột theo cách Excel tính (theo độ rộng chữ số của phông mặc định, Calibri 11 = 7 px), chiều cao hàng: pt -> px
    const mdw = fmt?.mdw ?? 7;
    const cols: Record<number, { w: number; hd?: number; s?: string }> = {};
    // Tệp hay khai báo độ rộng/kiểu cho cả dải cột tới XFD (16384 cột): chỉ giữ phần cần dùng,
    // nếu không khi lưu sẽ ghi 16384 thẻ cột (tệp to gấp hàng chục lần)
    const colLimit = Math.max(256, endC + 11);
    (ws['!cols'] || []).forEach((col, i) => {
      if (!col || i >= colLimit) return;
      const w = col.width != null ? Math.round(col.width * mdw) : col.wch != null ? Math.round(col.wch * mdw + 5) : col.wpx;
      if (w || col.hidden) cols[i] = { w: w || 0, ...(col.hidden ? { hd: 1 } : {}) };
    });
    const rows: Record<number, { h: number; hd?: number; ia?: number; s?: string }> = {};
    (ws['!rows'] || []).forEach((row, i) => {
      if (!row) return;
      const h = row.hpt != null ? Math.round(row.hpt * 4 / 3) : row.hpx;
      // ia: 0 -> giữ đúng chiều cao trong tệp, không tự giãn theo nội dung
      if (h || row.hidden) rows[i] = { h: h || 0, ...(h ? { ia: 0 } : {}), ...(row.hidden ? { hd: 1 } : {}) };
    });
    if (sf) {
      for (const [r, xf] of sf.rowStyle) (rows[r] ??= { h: 0 } as { h: number }).s = 'x' + xf;
      for (const [c, xf] of sf.colStyle) (cols[c] ??= { w: 0 } as { w: number }).s = 'x' + xf;
      for (const r of Object.keys(rows)) if (!rows[+r].h) delete (rows[+r] as { h?: number }).h;
      for (const c of Object.keys(cols)) if (!cols[+c].w) delete (cols[+c] as { w?: number }).w;
    }
    const merges = (ws['!merges'] || []).map((m) => ({ startRow: m.s.r, endRow: m.e.r, startColumn: m.s.c, endColumn: m.e.c }));
    const styleOf = (s: unknown) => (typeof s === 'string' ? fmt?.styles[s] : s) as { n?: { pattern?: string }; tb?: number } | undefined;
    // Ô chữ nhiều kiểu (vd. dòng tên công ty đỏ đậm + địa chỉ xanh nhỏ): giữ từng đoạn như Excel/WPS
    if (sf?.rich.size) for (const [k, runs] of sf.rich) {
      const [r, c] = cellOf(k);
      const cell = cells[r]?.[c];
      if (!cell || cell.f || cell.t !== T_STRING) continue;
      cell.p = richDoc(runs, { ...fmt?.defaultStyle, ...(styleOf(cell.s) as Record<string, unknown> | undefined) });
    }
    const filter = sf?.autoFilter ? toUniverFilter(sf.autoFilter, cells, rows, (c) => styleOf(c.s)?.n?.pattern) : undefined;
    const autoRows = wrappedRows(cells, rows, cols, styleOf);
    // Trang tính ẩn khi không đọc được định dạng xlsx (vd .xls mở trực tiếp): lấy từ SheetJS
    const hidden = !sf && !!wb.Workbook?.Sheets?.[si]?.Hidden;
    return { name: sn, cells, merges, cols, rows, maxR: Math.max(endR, sf?.maxR ?? 0), maxC: Math.max(endC, sf?.maxC ?? 0), fmt: sf, filter, autoRows, hidden };
  });
  return wrap(name, sheets, fmt?.styles, fmt?.defaultStyle, fmt?.names);
}

type SheetIn = { name: string; cells: Record<number, Record<number, Cell>>; merges: unknown[]; cols: Record<number, { w: number; hd?: number }>; rows: Record<number, { h: number; hd?: number }>; maxR: number; maxC: number; fmt?: SheetFormat; filter?: UFilter; autoRows?: [number, number][]; hidden?: boolean };
function wrap(name: string, sheets: SheetIn[], styles: Record<string, unknown> = {}, defaultStyle?: Record<string, unknown>, names: WorkbookName[] = []): IWorkbookData {
  const ids = sheets.map((_, i) => `sheet-${i + 1}`);
  const out: Record<string, unknown> = {};
  const cf: Record<string, unknown[]> = {}, dv: Record<string, unknown[]> = {}, flt: Record<string, UFilter> = {};
  sheets.forEach((s, i) => {
    const f = s.fmt;
    out[ids[i]] = {
      id: ids[i], name: s.name,
      rowCount: Math.max(1000, s.maxR + 100), columnCount: Math.max(26, s.maxC + 10),
      defaultColumnWidth: f?.defaultColWidth ?? 64, defaultRowHeight: f?.defaultRowHeight ?? 20,
      cellData: s.cells, mergeData: s.merges, columnData: s.cols, rowData: s.rows,
      ...(defaultStyle && Object.keys(defaultStyle).length ? { defaultStyle } : {}),
      ...(f?.freeze ? { freeze: f.freeze } : {}),
      ...(f?.hideGrid ? { showGridlines: 0 } : {}),
      ...(f?.tabColor ? { tabColor: f.tabColor } : {}),
      ...(f?.hidden || s.hidden ? { hidden: 1 } : {}),
      // glActive: trang tính đang mở khi lưu tệp (Excel/WPS mở lại đúng trang này)
      // glAutoRows: các hàng có chữ xuống dòng mà tệp không ghi chiều cao -> tự giãn khi mở (như Excel)
      // glCfKeep: định dạng có điều kiện không đưa vào Univer, chỉ ghi lại khi lưu (xlsxStyles.ts readCF)
      ...(f?.selected && !f.hidden || s.autoRows?.length || f?.cfKeep?.length ? { custom: { ...(f?.selected && !f.hidden ? { glActive: 1 } : {}), ...(s.autoRows?.length ? { glAutoRows: s.autoRows } : {}), ...(f?.cfKeep?.length ? { glCfKeep: f.cfKeep } : {}) } } : {}),
    };
    if (f?.cf.length) cf[ids[i]] = f.cf;
    if (f?.dv.length) dv[ids[i]] = f.dv;
    if (s.filter) flt[ids[i]] = s.filter;
  });
  const resources = [
    ...(Object.keys(cf).length ? [{ name: 'SHEET_CONDITIONAL_FORMATTING_PLUGIN', data: JSON.stringify(cf) }] : []),
    ...(Object.keys(dv).length ? [{ name: 'SHEET_DATA_VALIDATION_PLUGIN', data: JSON.stringify(dv) }] : []),
    ...(Object.keys(flt).length ? [{ name: FILTER_RES, data: JSON.stringify(flt) }] : []),
    ...(names.length ? [{ name: NAMES_RES, data: JSON.stringify(namesResource(names, ids)) }] : []),
  ];
  // Không thể ẩn mọi trang tính: luôn hiện trang đầu tiên nếu tất cả bị ẩn
  if (ids.every((id) => (out[id] as { hidden?: number }).hidden)) delete (out[ids[0]] as { hidden?: number }).hidden;
  // Trang đầu bị ẩn và tệp không ghi trang đang mở: mở trang hiện đầu tiên
  type OutSheet = { hidden?: number; custom?: { glActive?: number } };
  if ((out[ids[0]] as OutSheet).hidden && !ids.some((id) => (out[id] as OutSheet).custom?.glActive)) {
    const vis = ids.find((id) => !(out[id] as OutSheet).hidden);
    if (vis) { const o = out[vis] as OutSheet; o.custom = { ...o.custom, glActive: 1 }; }
  }
  return { id: `wb-${Date.now()}`, name, appVersion: '1', locale: 'viVN', styles, sheetOrder: ids, sheets: out, ...(resources.length ? { resources } : {}) } as unknown as IWorkbookData;
}

export function writeWorkbook(data: IWorkbookData, fileName: string, comments: { sheetId: string; r: number; c: number; author: string; text: string }[] = []): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  const ext = fileName.toLowerCase().endsWith('.csv') ? 'csv' : 'xlsx';
  const styles = (data.styles || {}) as Record<string, { n?: { pattern?: string } }>;
  // Độ rộng cột lưu theo đơn vị ký tự của phông mặc định (giống lúc đọc)
  const ds = (data.sheets[data.sheetOrder[0]] as { defaultStyle?: unknown } | undefined)?.defaultStyle;
  const mdw = maxDigitWidth((typeof ds === 'string' ? styles[ds] : ds) as { ff?: string; fs?: number } | undefined);
  // Bộ lọc của từng trang tính (nút lọc ở hàng tiêu đề, hàng đã lọc ghi là hàng ẩn như Excel)
  let filters: Record<string, UFilter> = {};
  try { filters = JSON.parse(data.resources?.find((r) => r.name === FILTER_RES)?.data || '{}'); } catch { /* bỏ qua */ }
  for (const id of data.sheetOrder) {
    const s = data.sheets[id] as unknown as {
      name: string; cellData?: Record<number, Record<number, Cell & { s?: unknown }>>;
      mergeData?: { startRow: number; endRow: number; startColumn: number; endColumn: number }[];
      columnData?: Record<number, { w?: number; hd?: number }>; rowData?: Record<number, { h?: number; hd?: number }>;
    };
    const ws: XLSX.WorkSheet = {};
    let maxR = 0, maxC = 0;
    for (const [rs, row] of Object.entries(s.cellData || {})) {
      for (const [cs, cell] of Object.entries(row || {})) {
        const r = +rs, c = +cs;
        // Ô chữ định dạng nhiều kiểu (rich text) chỉ lưu nội dung trong p
        if (cell && cell.v == null && cell.p?.body?.dataStream) cell.v = cell.p.body.dataStream.replace(/\r?\n$/, '').replace(/\r/g, '\n');
        if (cell == null || (cell.v == null && !cell.f)) continue;
        const o: XLSX.CellObject = { t: 's' };
        if (cell.f) o.f = String(cell.f).replace(/^=/, '');
        if (cell.t === T_NUMBER || (cell.t == null && typeof cell.v === 'number')) { o.t = 'n'; o.v = Number(cell.v ?? 0); }
        else if (cell.t === T_BOOL) { o.t = 'b'; o.v = !!Number(cell.v) || cell.v === true; }
        else { o.t = 's'; o.v = cell.v == null ? '' : String(cell.v); }
        const st = typeof cell.s === 'string' ? styles[cell.s] : (cell.s as { n?: { pattern?: string } } | undefined);
        if (st?.n?.pattern) o.z = st.n.pattern;
        ws[XLSX.utils.encode_cell({ r, c })] = o;
        maxR = Math.max(maxR, r); maxC = Math.max(maxC, c);
      }
    }
    // Bình luận ô -> ghi chú Excel (hiện khi rê chuột vào ô có tam giác đỏ)
    for (const k of comments) {
      if (k.sheetId !== id) continue;
      const ref = XLSX.utils.encode_cell({ r: k.r, c: k.c });
      const cell = (ws[ref] ??= { t: 'z' } as XLSX.CellObject);
      const list = (cell.c ??= [] as unknown as XLSX.Comments);
      list.push({ a: k.author, t: k.text });
      list.hidden = true;
      maxR = Math.max(maxR, k.r); maxC = Math.max(maxC, k.c);
    }
    ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: maxR, c: maxC } });
    ws['!merges'] = (s.mergeData || []).map((m) => ({ s: { r: m.startRow, c: m.startColumn }, e: { r: m.endRow, c: m.endColumn } }));
    const cols: XLSX.ColInfo[] = [];
    for (const [c, v] of Object.entries(s.columnData || {})) if (v?.w || v?.hd) cols[+c] = { ...(v.w ? { width: v.w / mdw } : {}), ...(v.hd ? { hidden: true } : {}) };
    ws['!cols'] = cols;
    const rows: XLSX.RowInfo[] = [];
    for (const [r, v] of Object.entries(s.rowData || {})) if (v?.h || v?.hd) rows[+r] = { ...(v.h ? { hpt: v.h * 3 / 4 } : {}), ...(v.hd ? { hidden: true } : {}) };
    const flt = filters[id];
    if (flt?.ref && ext !== 'csv') {
      const { ref } = flt;
      ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: ref.startRow, c: ref.startColumn }, e: { r: ref.endRow, c: ref.endColumn } }) };
      for (const r of flt.cachedFilteredOut ?? []) if (r > ref.startRow && r <= ref.endRow) rows[r] = { ...rows[r], hidden: true };
      // Tên ẩn _xlnm._FilterDatabase như Excel (SheetJS điền vùng khi ghi)
      const names = ((wb.Workbook ??= {}).Names ??= []);
      names.push({ Name: '_xlnm._FilterDatabase', Sheet: wb.SheetNames.length, Ref: '', Hidden: true } as XLSX.DefinedName);
      if (ref.endRow > maxR || ref.endColumn > maxC) ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(maxR, ref.endRow), c: Math.max(maxC, ref.endColumn) } });
    }
    ws['!rows'] = rows;
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  return XLSX.write(wb, { type: 'array', bookType: ext, cellStyles: true }) as ArrayBuffer;
}

/** Nội dung mọi trang tính dạng CSV */
export function bookText(data: ArrayBuffer): string {
  const wb = XLSX.read(new Uint8Array(data), { type: 'array' });
  return wb.SheetNames.map((s) => `### ${s}\n${XLSX.utils.sheet_to_csv(wb.Sheets[s])}`).join('\n\n');
}
/** Sổ của SheetJS cho trình xem đơn giản */
export const readBookSync = (data: ArrayBuffer) => XLSX.read(data, { type: 'array', cellFormula: true, cellStyles: true, cellDates: true });
