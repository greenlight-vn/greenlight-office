// Dán đặc biệt và Ẩn / Bỏ ẩn hàng, cột của bảng tính, theo cách làm của Microsoft Excel.
// - pasteSpecial(): dán theo lựa chọn (tất cả, công thức, giá trị, định dạng, liên kết, độ rộng cột...),
//   kèm phép tính (cộng, trừ, nhân, chia), bỏ qua ô trống, chuyển hàng thành cột.
// - setHidden() / hiddenNear(): ẩn, bỏ ẩn hàng hoặc cột theo vùng đang chọn.
// - shareCopies(): chép sang tệp khác (thẻ khác, cửa sổ khác) giữ đủ giá trị, công thức và định dạng; dán từ Văn bản cũng đi đường này.
// Kiểu dán nào Univer làm đúng thì gọi thẳng Univer; phần còn lại (Univer không có, hoặc làm khác Excel) tự tính ở đây.
// Mỗi lần dán là một bước Hoàn tác.
import {
  AbsoluteRefType, CellValueType, ErrorService, ICommandService, IUndoRedoService, IUniverInstanceService, LocaleService, ObjectMatrix, UniverInstanceType,
  getNumfmtLocaleTag, numfmt,
  type FUniver, type ICellData, type IRange, type IStyleData, type Workbook, type Worksheet,
} from '@univerjs/presets';
import {
  AddMergeUndoMutationFactory, AddWorksheetMergeMutation, FormulaDataModel, IClipboardInterfaceService, ISheetClipboardService, LexerTreeBuilder,
  RemoveMergeUndoMutationFactory, RemoveWorksheetMergeMutation, SetRangeValuesMutation, SetRangeValuesUndoMutationFactory,
  SetSelectionsOperation, SetWorksheetActiveOperation, SetWorksheetColWidthMutation, SetWorksheetColWidthMutationFactory, SheetsSelectionsService, getPrimaryForRange,
  deserializeRangeWithSheet, generateStringWithSequence, sequenceNodeType, serializeRange, serializeRangeToRefString, serializeRangeWithSheet,
} from '@univerjs/preset-sheets-core';
import { t } from './i18n';
import { lastClip, setClip } from './appClip';
import { fixFont, keepSizes, keepText, textCell, wordCells } from './sheetFromWord';
import { cellsFrom, stampCells, type SharedCells } from './sheetShare';

export type PasteWhat = 'all' | 'formulas' | 'formulasNum' | 'values' | 'valuesNum' | 'valuesSrc' | 'formats' | 'validation' | 'noBorders' | 'widths' | 'allWidths' | 'link';
export type PasteOp = 'none' | 'add' | 'sub' | 'mul' | 'div';
export interface PasteOptions { what: PasteWhat; op?: PasteOp; skipBlanks?: boolean; transpose?: boolean }

type FRange = NonNullable<ReturnType<ReturnType<NonNullable<ReturnType<FUniver['getActiveWorkbook']>>['getActiveSheet']>['getActiveRange']>>;
type Accessor = Parameters<typeof SetRangeValuesUndoMutationFactory>[0];
type Injector = { get<T>(token: unknown): T; invoke<T>(fn: (accessor: Accessor) => T): T };
type Mut = { id: string; params: object };
export type Discrete = { rows: number[]; cols: number[] };
export type SrcCell = ICellData & { rowSpan?: number; colSpan?: number };
interface PasteTo { unitId: string; subUnitId: string; range: IRange }
interface Pasted { unitId: string; subUnitId: string; pastedRange: Discrete }
interface CopyCache { unitId: string; subUnitId: string; range: Discrete; matrix: ObjectMatrix<SrcCell> | null; copyType: 'COPY' | 'CUT'; skipCellCopy?: boolean }
interface Hook {
  id: string;
  onPasteRows?(to: object): { redos: Mut[]; undos: Mut[] };
  onPasteColumns?(to: object, cols: object[], payload: object): { redos: Mut[]; undos: Mut[] };
  onPasteCells?(from: object | null, to: object, data: unknown, payload: object): { redos: Mut[]; undos: Mut[] };
}
/** Phần của dịch vụ bảng tạm Univer 1.6 dùng ở đây (vài hàm là hàm nội bộ: xem lại khi nâng cấp Univer). */
interface ClipSvc {
  copyContentCache(): { get(id: string): CopyCache | undefined; set(id: string, x: CopyCache): void; del(id: string): void; getLastCopyId(): string | null };
  generateCopyContent(unitId: string, subUnitId: string, range: IRange, options?: { copyType?: 'COPY' | 'CUT'; copyHookType?: string }): { copyId: string; html: string; plain: string; matrixFragment: ObjectMatrix<SrcCell>; discreteRange: Discrete } | null;
  getClipboardHooks(): Hook[];
  capturePasteTarget(): PasteTo | null;
  disposePasteOptionsCache(): void;
  paste(item: ClipboardItem, type?: string, to?: PasteTo): Promise<boolean>;
  pasteByCopyId(id: string, type?: string, to?: PasteTo): Promise<boolean>;
  _pasteExternal(html: string, type: string, formulas: string | undefined, to: PasteTo): Promise<boolean>;
  _htmlToUSM: { convert(html: string): { cellMatrix: ObjectMatrix<SrcCell> | null; colProperties?: { width?: string | number }[] } };
  _applyFormulaClipboardPayload(m: ObjectMatrix<SrcCell>, text: string): Discrete | undefined;
  _getPastedRange(m: ObjectMatrix<SrcCell>, to: PasteTo): Pasted | null;
  _getPastedRangeAutoHeightMutation(unitId: string, subUnitId: string, r: Discrete): { redo: Mut; undo: Mut } | null;
  _getSetSelectionOperation(unitId: string, subUnitId: string, r: Discrete, m: ObjectMatrix<SrcCell>, type: string): Mut | null;
}

/** Nội dung đang được sao chép: ô (đã kèm kiểu và công thức), vị trí gốc nếu chép từ chính ứng dụng. */
interface Source {
  rows: number; cols: number;
  cell(r: number, c: number): SrcCell;
  /** Hàng / cột gốc: để dời tham chiếu trong công thức */
  at?: Discrete;
  /** Trang tính gốc (chỉ khi chép trong ứng dụng) */
  sheet?: { unitId: string; subUnitId: string };
  widths?: (number | undefined)[];
  /** Chép từ tệp khác của chính ứng dụng: biết chắc giá trị, định dạng gốc, không phải đoán từ chữ hiển thị */
  exact?: boolean;
  copyId?: string; item?: ClipboardItem;
}

const injectorOf = (u: FUniver) => (u as unknown as { _injector: Injector })._injector;
const FORMULA_MIME = 'application/x-univer-sheets-formula';
const VALIDATION_HOOK = 'SHEET_DATA_VALIDATION_PLUGIN';
const clean = (n: number) => Number(n.toPrecision(15));
const isF = (s: unknown): s is string => typeof s === 'string' && s.length > 1 && s.startsWith('=');
const plainOf = (c: SrcCell) => c.p?.body?.dataStream?.replace(/\r\n$/, '').replace(/\r/g, '\n');
const valueOf = (c: SrcCell) => (c.v !== undefined && c.v !== null ? c.v : plainOf(c));
const isBlank = (c: SrcCell) => !isF(c.f) && (valueOf(c) ?? '') === '';
const errText = {
  nothing: () => t('There is nothing to paste. Copy some cells first.'),
  cut: () => t('Paste Special is not available after Cut. Use Copy instead.'),
  onlyInside: () => t('This option only works with cells copied in the same file.'),
};

/* ---------------- Đọc nội dung đã sao chép ---------------- */
/** pasteSpecial() trả về khi không được đọc bảng tạm: phải chờ người dùng bấm Ctrl+V để lấy nội dung qua sự kiện dán. */
export const NEED_KEY = 'need-ctrl-v';
/** Nội dung lấy từ sự kiện dán (Ctrl+V) của trình duyệt */
export interface PasteData { html: string; text: string }

/**
 * Vùng vừa chép trong ứng dụng và chắc chắn còn nằm trong bảng tạm. Cần đến khi không được đọc bảng tạm:
 * app Windows chạy trang http://greenlight.app, mà trình duyệt chỉ cho trang https đọc.
 */
let lastCopy: string | null = null;
/** Theo dõi lệnh Sao chép / Cắt. Chép thứ khác hoặc rời cửa sổ thì bảng tạm có thể đã đổi, không dùng bản cũ nữa. */
export function watchCopies(u: FUniver): () => void {
  const inj = injectorOf(u);
  const cache = inj.get<ClipSvc>(ISheetClipboardService).copyContentCache();
  const forget = () => { lastCopy = null; };
  const done = inj.get<{ onCommandExecuted(fn: (c: { id: string }) => void): { dispose(): void } }>(ICommandService)
    .onCommandExecuted((c) => {
      if (c.id !== 'univer.command.copy' && c.id !== 'univer.command.cut') return;
      lastCopy = cache.getLastCopyId();
      // Để dán ngay sang tệp đang mở ở thẻ khác: mỗi thẻ là một bảng tính Univer riêng, không thấy bản chụp của nhau
      setClip(lastCopy && stamped?.id === lastCopy ? { html: stamped.html, text: stamped.text } : null);
    });
  const off = new AbortController();
  for (const type of ['copy', 'cut']) window.addEventListener(type, forget, { capture: true, signal: off.signal });
  window.addEventListener('blur', forget, { signal: off.signal }); // không capture: chỉ tính lúc cả cửa sổ mất tiêu điểm
  return () => { done.dispose(); off.abort(); };
}

/** Lần chép ô gần nhất ở bất kỳ cửa sổ nào của ứng dụng. */
interface Stamped { id: string; html: string; text: string }
let stamped: Stamped | null = null;
const oneText = (s: string) => s.replace(/\r\n?/g, '\n').trimEnd();
/**
 * App Windows: Ctrl+Shift+V chỉ nhận được chữ, mà đoán số từ chữ thì sai ("1234.5" thành 12345). Các cửa sổ báo cho nhau
 * lần chép vừa rồi; chữ nhận được đúng là của lần chép đó thì lấy dữ liệu gốc.
 */
const windows = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('gl.sheet.copy');
windows?.addEventListener('message', (e: MessageEvent<Stamped>) => { stamped = e.data; });
/**
 * Dán sang tệp khác: Univer chỉ gửi bảng HTML gồm chữ đang hiển thị ("1.500.000 ₫") và kiểu chữ, không có định dạng số,
 * nên nơi nhận phải đoán: tiền thành chữ, cỡ 11,5 thành 11, mã "0987" thành 987. Ở đây gắn thêm dữ liệu gốc của ô vào HTML
 * lúc chép (sheetShare.ts) và đọc lại lúc dán. Dán trong cùng tệp vẫn do Univer làm.
 */
export function shareCopies(u: FUniver) {
  const inj = injectorOf(u);
  const svc = inj.get<ClipSvc>(ISheetClipboardService);
  const copy = svc.generateCopyContent.bind(svc), paste = svc._pasteExternal.bind(svc);
  svc.generateCopyContent = (unitId, subUnitId, range, options) => {
    const got = copy(unitId, subUnitId, range, options);
    // Không có options: copyRange() của AI, không đụng bảng tạm. Sao chép riêng công thức: bảng tạm chứa chữ của công thức, không phải ô
    if (!got || !options || (options.copyHookType ?? 'default-copy') !== 'default-copy') return got;
    try {
      const src = insideSource(inj, got.copyId, { unitId, subUnitId, range: got.discreteRange, matrix: got.matrixFragment, copyType: 'COPY' });
      got.html = stampCells(got.html, { rows: src.rows, cols: src.cols, at: got.discreteRange, widths: src.widths ?? [], cell: src.cell });
      stamped = { id: got.copyId, html: got.html, text: oneText(got.plain) };
      windows?.postMessage(stamped);
    } catch (e) { console.warn('share cells', e); }
    return got;
  };
  // HTML của ứng dụng khác vẫn do Univer đọc, chỉ sửa tên phông, cỡ chữ lẻ và ô định dạng Chữ
  const read = svc._htmlToUSM.convert.bind(svc._htmlToUSM);
  svc._htmlToUSM.convert = (html) => {
    const got = read(keepSizes(keepText(html)));
    got.cellMatrix?.forValue((_r, _c, x) => {
      if (!x) return;
      textCell(x);
      if (x.s && typeof x.s === 'object') x.s = fixFont(x.s);
      for (const run of x.p?.body?.textRuns ?? []) if (run.ts) run.ts = fixFont(run.ts);
    });
    return got;
  };
  svc._pasteExternal = async (html, type, formulas, to) => {
    const src = type === 'default-paste' ? exactSource(inj, html) : null;
    if (!src) return paste(html, type, formulas, to);
    const err = own(inj, svc, src, to, { what: 'all' });
    svc.disposePasteOptionsCache();
    if (err) inj.get<{ emit(m: string): void }>(ErrorService).emit(err);
    return !err;
  };
}
/** Nội dung do chính ứng dụng ghi ra (bảng tính ở tệp khác, hoặc Văn bản); null nếu từ ứng dụng khác. */
function exactSource(inj: Injector, html: string, item?: ClipboardItem): Source | null {
  const cells = cellsFrom(html);
  if (cells) return sharedSource(inj, cells, item);
  const word = wordCells(html);
  return word && { ...word, exact: true, item };
}
/** Ô chép từ tệp khác. Công thức trỏ sang trang tính khác, tên vùng hoặc bảng chỉ có nghĩa ở tệp gốc: lấy kết quả của nó. */
function sharedSource(inj: Injector, x: SharedCells, item?: ClipboardItem): Source {
  const lx = inj.get<LexerTreeBuilder>(LexerTreeBuilder);
  // Univer ghi tên vùng và tên bảng như tên hàm: tên không có "(" theo sau thì không phải hàm
  const travels = (f: string) => (lx.sequenceNodesBuilder(f) ?? []).every((n, i, all) => {
    if (typeof n === 'string') return true;
    if (n.nodeType === sequenceNodeType.REFERENCE) return !n.token.includes('!');
    if (n.nodeType === sequenceNodeType.FUNCTION) return /^(true|false)$/i.test(n.token) || String(all[i + 1]).trimStart().startsWith('(');
    return n.nodeType !== sequenceNodeType.DEFINED_NAME && n.nodeType !== sequenceNodeType.TABLE;
  });
  const memo = new Map<string, boolean>();
  const keeps = (f: string) => { let y = memo.get(f); if (y === undefined) memo.set(f, y = travels(f)); return y; };
  return {
    rows: x.rows, cols: x.cols, at: x.at, widths: x.widths, exact: true, item,
    cell: (r, c) => { const cell = x.cell(r, c); return isF(cell.f) && !keeps(cell.f) ? { ...cell, f: null } : cell; },
  };
}
type ClipReader = { supportClipboard: boolean; read(): Promise<ClipboardItem[]> };
/** Dán được ngay, không phải chờ Ctrl+V: đọc được bảng tạm, hoặc vừa chép trong ứng dụng. */
export function canPasteNow(u: FUniver): boolean {
  const inj = injectorOf(u);
  return inj.get<ClipReader>(IClipboardInterfaceService).supportClipboard
    || !!lastClip() || !!lastCopy && !!inj.get<ClipSvc>(ISheetClipboardService).copyContentCache().get(lastCopy)?.matrix;
}

const itemOf = ({ html, text }: PasteData) => {
  const data: Record<string, string> = { ...(html && { 'text/html': html }), ...(text && { 'text/plain': text }) };
  return { types: Object.keys(data), getType: async (type: string) => new Blob([data[type]], { type }) } as unknown as ClipboardItem;
};
const readBlob = async (item: ClipboardItem, type: string) => {
  const k = item.types.find((x) => x === type || x === `web ${type}`);
  if (!k) return '';
  try { return await (await item.getType(k)).text(); } catch { return ''; }
};

/** Chép trong ứng dụng: lấy bản chụp của Univer lúc chép, thêm kiểu ô và công thức đầy đủ. */
function insideSource(inj: Injector, copyId: string, copy: CopyCache, item?: ClipboardItem): Source {
  const wb = inj.get<{ getUnit(id: string): Workbook | null }>(IUniverInstanceService).getUnit(copy.unitId);
  const ws = wb?.getSheetBySheetId(copy.subUnitId);
  const fm = inj.get<FormulaDataModel>(FormulaDataModel);
  const { rows, cols } = copy.range;
  const memo = new Map<number, SrcCell>();
  return {
    rows: rows.length, cols: cols.length, at: copy.range, sheet: { unitId: copy.unitId, subUnitId: copy.subUnitId }, copyId, item,
    widths: cols.map((c) => ws?.getColumnWidth(c)),
    cell: (r, c) => {
      const key = r * cols.length + c;
      const had = memo.get(key);
      if (had) return had;
      const raw = copy.matrix?.getValue(r, c) ?? {};
      const style = ws?.getComposedCellStyleByCellData(rows[r], cols[c], ws.getCellRaw(rows[r], cols[c]));
      const f = isF(raw.f) ? raw.f : raw.si ? fm.getFormulaStringByCell(rows[r], cols[c], copy.subUnitId, copy.unitId) : null;
      const out: SrcCell = { ...raw, f: isF(f) ? f : null, si: null, s: style ?? null };
      memo.set(key, out);
      return out;
    },
  };
}

/** Chép từ ứng dụng khác (Excel, web, văn bản): đọc bảng HTML, hoặc tách văn bản theo Tab và xuống dòng. */
async function outsideSource(inj: Injector, svc: ClipSvc, item: ClipboardItem, wb: Workbook | null): Promise<Source | null> {
  const html = await readBlob(item, 'text/html');
  const exact = exactSource(inj, html, item);
  if (exact) return exact;
  const text = await readBlob(item, 'text/plain');
  const opts = wb ? { locale: getNumfmtLocaleTag(wb.getSnapshot().locale), dateSystem: wb.getDateSystem() } : undefined;
  const parse = (raw: string): { v?: unknown; z?: string } | null => {
    try { return numfmt.parseValue(raw, opts as never) as { v?: unknown; z?: string } | null; } catch { return null; }
  };
  const toCell = (raw: string, s?: ICellData['s']): SrcCell => {
    const own = typeof s === 'object' ? s : null;
    if (own?.n?.pattern === '@') return { v: raw, t: CellValueType.STRING, s: own };
    // Ô có định dạng số: Univer đã đọc ra số, viết kiểu 1234.56
    if (own?.n?.pattern && raw.trim() !== '' && Number.isFinite(Number(raw))) return { v: Number(raw), t: CellValueType.NUMBER, s: own };
    const p = parse(raw);
    // Số có số 0 ở đầu (mã hàng, số điện thoại) giữ nguyên là chữ
    if (p && typeof p.v === 'number' && !/^\s*0\d/.test(raw)) return { v: p.v, t: CellValueType.NUMBER, s: own?.n?.pattern || !p.z ? own : { ...own, n: { pattern: p.z } } };
    if (/^(true|false)$/i.test(raw)) return { v: /^true$/i.test(raw) ? 1 : 0, t: CellValueType.BOOLEAN, s: own };
    return raw === '' ? { s: own } : { v: raw, t: CellValueType.STRING, s: own };
  };
  if (/<table/i.test(html)) {
    const { cellMatrix, colProperties } = svc._htmlToUSM.convert(html);
    if (cellMatrix) {
      const payload = await readBlob(item, FORMULA_MIME);
      const at = payload ? svc._applyFormulaClipboardPayload(cellMatrix, payload) : undefined;
      const { endRow, endColumn } = cellMatrix.getDataRange();
      if (endRow >= 0 && endColumn >= 0) return {
        rows: endRow + 1, cols: endColumn + 1, item, at,
        widths: colProperties?.map((x) => parseFloat(String(x.width)) || undefined),
        cell: (r, c) => {
          const x = cellMatrix.getValue(r, c);
          if (!x) return {};
          return { ...toCell(String(valueOf(x) ?? ''), x.s), p: x.p, f: isF(x.f) ? x.f : null, rowSpan: x.rowSpan, colSpan: x.colSpan };
        },
      };
    }
  }
  if (!text) return null;
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map((l) => l.split('\t'));
  return { rows: lines.length, cols: Math.max(...lines.map((l) => l.length)), item, cell: (r, c) => toCell(lines[r][c] ?? '') };
}

const copyIdIn = (html: string) => /data-copy-id="([^"]+)"/.exec(html)?.[1];
type Read = { copyId?: string; copy?: CopyCache; item?: ClipboardItem; denied?: boolean };
async function readClipboard(inj: Injector, svc: ClipSvc, data?: PasteData): Promise<Read> {
  const cache = svc.copyContentCache();
  const inside = (copyId?: string | null, item?: ClipboardItem): Read | null => {
    const copy = copyId ? cache.get(copyId) : undefined;
    return copy?.matrix ? { copyId: copyId!, copy, item } : null;
  };
  if (data) {
    if (!data.html && !data.text) return {};
    const got = inside(copyIdIn(data.html));
    if (got) lastCopy = got.copyId!; // vừa thấy bản chép này trong bảng tạm: lần sau dán được ngay
    const html = data.html || (stamped?.text && stamped.text === oneText(data.text) ? stamped.html : '');
    return got ?? { item: itemOf({ ...data, html }) };
  }
  const cb = inj.get<ClipReader>(IClipboardInterfaceService);
  if (cb.supportClipboard) {
    try {
      const item = (await cb.read())[0];
      if (!item) return {};
      return inside(copyIdIn(await readBlob(item, 'text/html')), item) ?? { item };
    } catch { /* bị từ chối quyền: như không đọc được */ }
  }
  const clip = lastClip();
  return inside(lastCopy) ?? (clip ? { item: itemOf(clip) } : { denied: true });
}

/* ---------------- Công thức ---------------- */
/** Đổi tham chiếu khi chuyển hàng thành cột: lệch (hàng, cột) thành lệch (cột, hàng); tham chiếu có $ giữ nguyên ô. */
function transposeFormula(lx: LexerTreeBuilder, f: string, sr: number, sc: number, dr: number, dc: number) {
  const nodes = lx.sequenceNodesBuilder(f);
  if (!nodes) return f;
  return '=' + generateStringWithSequence(nodes.map((n) => {
    if (typeof n === 'string') return n;
    if (n.nodeType === sequenceNodeType.STRING) return { ...n, token: `"${n.token.slice(1, -1).replace(/"/g, '""')}"` };
    if (n.nodeType !== sequenceNodeType.REFERENCE) return n;
    const g = deserializeRangeWithSheet(n.token);
    const { startRow, endRow, startColumn, endColumn, startAbsoluteRefType: a = AbsoluteRefType.NONE, endAbsoluteRefType: b = AbsoluteRefType.NONE } = g.range;
    if ([startRow, endRow, startColumn, endColumn].some(Number.isNaN) || a !== AbsoluteRefType.NONE || b !== AbsoluteRefType.NONE) return n;
    const range = { ...g.range, startRow: dr + startColumn - sc, endRow: dr + endColumn - sc, startColumn: dc + startRow - sr, endColumn: dc + endRow - sr };
    const token = range.startRow < 0 || range.startColumn < 0 ? '#REF!' : serializeRangeToRefString({ unitId: g.unitId, sheetName: g.sheetName, range });
    return { ...n, token };
  }));
}
const transposeStyle = (s: IStyleData | null): IStyleData | null => {
  if (!s?.bd) return s;
  const { t: top, l, b, r, ...rest } = s.bd;
  return { ...s, bd: { ...rest, t: l, l: top, b: r, r: b } };
};

/* ---------------- Dán ---------------- */
const FULL_STYLE = new Set<PasteWhat>(['all', 'noBorders', 'allWidths', 'formats', 'valuesSrc']);
const NUM_STYLE = new Set<PasteWhat>(['valuesNum', 'formulasNum']);
const NO_CONTENT = new Set<PasteWhat>(['formats', 'widths', 'validation']);
const WITH_FORMULA = new Set<PasteWhat>(['all', 'noBorders', 'allWidths', 'formulas', 'formulasNum']);

/**
 * Dán theo lựa chọn vào vùng đang chọn. Trả về '' nếu xong, NEED_KEY nếu phải chờ Ctrl+V, hoặc câu báo lỗi để hiện cho người dùng.
 * from: bản chép có sẵn (copyId) hoặc nội dung từ sự kiện dán; không có thì tự đọc bảng tạm.
 */
export async function pasteSpecial(u: FUniver, opts: PasteOptions, from?: { copyId: string; to?: PasteTo } | PasteData): Promise<string> {
  const inj = injectorOf(u);
  const svc = inj.get<ClipSvc>(ISheetClipboardService);
  const copied = from && 'copyId' in from ? from : undefined;
  const to = copied?.to ?? svc.capturePasteTarget();
  if (!to) return errText.nothing();
  const { what } = opts;
  const op = NO_CONTENT.has(what) || what === 'link' ? 'none' : opts.op ?? 'none';
  const transpose = !!opts.transpose && what !== 'widths' && what !== 'validation' && what !== 'link';
  const plain = op === 'none' && !transpose && !opts.skipBlanks;

  const onlyInside = what === 'link' || what === 'validation';
  const got: Read = copied ? { copyId: copied.copyId, copy: svc.copyContentCache().get(copied.copyId) } : await readClipboard(inj, svc, from as PasteData | undefined);
  const native = (type: string) => (got.item ? svc.paste(got.item, type, to) : got.copyId ? svc.pasteByCopyId(got.copyId, type, to) : Promise.resolve(false));
  if (got.denied) return onlyInside && !svc.copyContentCache().getLastCopyId() ? errText.onlyInside() : NEED_KEY;
  if (!got.item && !got.copy) return errText.nothing();
  // Ảnh, biểu đồ hoặc vùng vừa Cắt: chỉ dán nguyên trạng được
  if (got.copy && (got.copy.copyType === 'CUT' || got.copy.skipCellCopy)) {
    if (what === 'all' && plain) return (await native('default-paste')) ? '' : errText.nothing();
    return got.copy.copyType === 'CUT' ? errText.cut() : errText.nothing();
  }
  // Ô của tệp khác thì tự dán: đường của Univer còn hiện lời nhắc "hãy dùng phím tắt" như với Excel
  const html = got.item && !got.copy ? await readBlob(got.item, 'text/html') : '';
  const fromOtherFile = (!!cellsFrom(html) || !!wordCells(html)) && !svc.copyContentCache().get(copyIdIn(html) ?? '');
  if (what === 'all' && plain && !fromOtherFile) return (await native('default-paste')) ? '' : errText.nothing();

  const unit = inj.get<{ getUnit(id: string, type?: number): Workbook | null }>(IUniverInstanceService).getUnit(to.unitId, UniverInstanceType.UNIVER_SHEET);
  const src = got.copy ? insideSource(inj, got.copyId!, got.copy, got.item) : await outsideSource(inj, svc, got.item!, unit);
  if (!src) return errText.nothing();
  if (!src.sheet && onlyInside) return errText.onlyInside();
  if (what === 'link' && src.sheet!.unitId !== to.unitId) return t('Paste Link only works inside the same file.');

  // Vài thao tác ghi riêng nhưng gộp thành một bước Hoàn tác
  const batch = inj.get<IUndoRedoService>(IUndoRedoService).beginUndoRedoGroup(to.unitId, `gl.paste.${Date.now()}`, 'append');
  try {
    if (plain && (src.sheet || src.exact)) {
      const pasteAll = async () => (src.sheet ? native('default-paste') : !own(inj, svc, src, to, { what: 'all' }));
      if (what === 'formats' && src.sheet) return (await native('special-paste-format')) ? '' : errText.nothing();
      if (what === 'allWidths' || what === 'noBorders') {
        const bd = what === 'noBorders' ? bordersAt(unit, to, src) : null;
        if (!(await pasteAll())) return errText.nothing();
        return own(inj, svc, src, to, what === 'allWidths' ? { what: 'widths' } : { what: 'borders', bd: bd! });
      }
      if (what === 'valuesSrc' && src.sheet) return own(inj, svc, src, to, { what: 'values' }) || ((await native('special-paste-format')) ? '' : errText.nothing());
    }
    return own(inj, svc, src, to, { what, op, transpose, skipBlanks: opts.skipBlanks });
  } finally {
    batch.dispose();
    svc.disposePasteOptionsCache();
  }
}

/** Chép thẳng một vùng sang chỗ khác, không đụng tới bảng tạm của người dùng (công cụ AI copy_range). */
export async function copyRange(u: FUniver, from: FRange, to: FRange, opts: PasteOptions): Promise<string> {
  const svc = injectorOf(u).get<ClipSvc>(ISheetClipboardService);
  const got = svc.generateCopyContent(from.getUnitId(), from.getSheetId(), from.getRange());
  if (!got) return errText.nothing();
  const { copyId, matrixFragment: matrix, discreteRange: range } = got;
  svc.copyContentCache().set(copyId, { unitId: from.getUnitId(), subUnitId: from.getSheetId(), range, matrix, copyType: 'COPY' });
  // Đặt vùng chọn ở trang tính khác làm Univer nhảy sang trang đó: xong thì quay về trang đang mở
  const open = u.getActiveWorkbook()?.getActiveSheet();
  try {
    return await pasteSpecial(u, opts, { copyId, to: { unitId: to.getUnitId(), subUnitId: to.getSheetId(), range: to.getRange() } });
  } finally {
    svc.copyContentCache().del(copyId);
    if (open && u.getActiveWorkbook()?.getActiveSheet().getSheetId() !== open.getSheetId()) open.activate();
  }
}

type Bd = NonNullable<IStyleData['bd']> | null;
type OwnOpts = Omit<PasteOptions, 'what'> & ({ what: PasteWhat } | { what: 'borders'; bd: (r: number, c: number) => Bd });

/** "Tất cả trừ viền" của Excel giữ viền sẵn có ở nơi dán: chụp lại trước khi dán. */
function bordersAt(wb: Workbook | null, to: PasteTo, src: Source) {
  const ws = wb?.getSheetBySheetId(to.subUnitId);
  const { startRow: r0, startColumn: c0, endRow, endColumn } = to.range;
  const r1 = Math.max(endRow, r0 + src.rows - 1), c1 = Math.max(endColumn, c0 + src.cols - 1);
  const old = new Map<string, Bd>();
  if (ws) for (let r = r0; r <= Math.min(r1, ws.getMaxRows() - 1); r++) for (let c = c0; c <= Math.min(c1, ws.getMaxColumns() - 1); c++) {
    const bd = ws.getComposedCellStyleByCellData(r, c, ws.getCellRaw(r, c))?.bd;
    if (bd) old.set(`${r},${c}`, JSON.parse(JSON.stringify(bd)) as Bd);
  }
  return (r: number, c: number) => old.get(`${r},${c}`) ?? null;
}

function own(inj: Injector, svc: ClipSvc, src: Source, to: PasteTo, o: OwnOpts): string {
  const cmd = inj.get<{ syncExecuteCommand(id: string, params: object): boolean }>(ICommandService);
  const wb = inj.get<{ getUnit(id: string, type?: number): Workbook | null }>(IUniverInstanceService).getUnit(to.unitId, UniverInstanceType.UNIVER_SHEET);
  const ws = wb?.getSheetBySheetId(to.subUnitId);
  if (!wb || !ws) return errText.nothing();
  const { what, transpose } = o;
  const op = o.op ?? 'none';
  const H = transpose ? src.cols : src.rows, W = transpose ? src.rows : src.cols;
  const at = (i: number, j: number) => (transpose ? src.cell(j % W, i % H) : src.cell(i % H, j % W));

  // Vùng nhận: Univer lặp lại vùng chép khi vùng chọn là bội số, và bỏ qua hàng đang bị lọc
  const shape = new ObjectMatrix<SrcCell>();
  for (let i = 0; i < H; i++) for (let j = 0; j < W; j++) {
    const { rowSpan, colSpan } = at(i, j);
    shape.setValue(i, j, transpose ? { rowSpan: colSpan, colSpan: rowSpan } : { rowSpan, colSpan });
  }
  const pasted = svc._getPastedRange(shape, to);
  if (!pasted) return errText.nothing();
  const { rows, cols } = pasted.pastedRange;
  const inRange = (m: IRange) => rows.some((r) => r >= m.startRow && r <= m.endRow) && cols.some((c) => c >= m.startColumn && c <= m.endColumn);
  const [r0, r1, c0, c1] = [rows[0], rows[rows.length - 1], cols[0], cols[cols.length - 1]];
  const merges = ws.getMergeData().filter(inRange);
  if (what !== 'widths' && merges.some((m) => m.startRow < r0 || m.endRow > r1 || m.startColumn < c0 || m.endColumn > c1)) {
    return inj.get<LocaleService>(LocaleService).t('sheets-ui.clipboard.paste.overlappingMergedCells');
  }

  const base = { unitId: to.unitId, subUnitId: to.subUnitId };
  const target = { ...base, range: pasted.pastedRange };
  const redos: Mut[] = [], undos: Mut[] = [];
  const hooks = svc.getClipboardHooks();
  // Dán quá mép bảng: thêm hàng / cột
  for (const h of hooks) {
    const got = h.id === 'default-paste-rows' ? h.onPasteRows?.(target) : h.id === 'default-paste-columns' ? h.onPasteColumns?.(target, [], {}) : null;
    if (got) { redos.push(...got.redos); undos.push(...got.undos); }
  }

  if (what === 'widths') {
    const colWidth: Record<number, number> = {};
    cols.forEach((c, j) => { const w = src.widths?.[j % src.cols]; if (w) colWidth[c] = w; });
    if (!Object.keys(colWidth).length) return errText.onlyInside();
    const params = { ...base, ranges: [{ startRow: 0, endRow: ws.getMaxRows() - 1, startColumn: c0, endColumn: c1 }], colWidth };
    redos.push({ id: SetWorksheetColWidthMutation.id, params });
    undos.unshift({ id: SetWorksheetColWidthMutation.id, params: SetWorksheetColWidthMutationFactory(params as never, ws) });
  } else if (what === 'validation') {
    const got = hooks.find((h) => h.id === VALIDATION_HOOK)?.onPasteCells?.(
      { ...src.sheet!, range: src.at! }, target, shape, { copyType: 'COPY', copyId: src.copyId, pasteType: 'default-paste' });
    if (!got?.redos.length) return t('The copied cells have no data validation.');
    redos.push(...got.redos); undos.push(...got.undos);
  } else {
    const cells = new ObjectMatrix<ICellData>();
    const lx = inj.get<LexerTreeBuilder>(LexerTreeBuilder);
    const fm = inj.get<FormulaDataModel>(FormulaDataModel);
    const srcWs = src.sheet ? wb.getSheetBySheetId(src.sheet.subUnitId) : null;
    const single = src.rows === 1 && src.cols === 1;
    const hasNumFmt = (r: number, c: number) => !!ws.getComposedCellStyleByCellData(r, c, ws.getCellRaw(r, c))?.n?.pattern;
    rows.forEach((r, i) => cols.forEach((c, j) => {
      const s = at(i, j);
      if (o.skipBlanks && isBlank(s)) return;
      const cell: ICellData = {};
      if (what === 'borders') {
        const now = ws.getComposedCellStyleByCellData(r, c, ws.getCellRaw(r, c)) ?? {};
        const keep = o.bd(r, c);
        if (!now.bd && !keep) return;
        const { bd: _drop, ...rest } = now;
        cells.setValue(r, c, { s: keep ? { ...rest, bd: keep } : rest });
        return;
      }
      const [si, sj] = transpose ? [j % W, i % H] : [i % H, j % W];
      const style = (typeof s.s === 'object' ? s.s : null) as IStyleData | null;
      if (what === 'link') {
        const row = src.at!.rows[si], col = src.at!.cols[sj], abs = single ? AbsoluteRefType.ALL : AbsoluteRefType.NONE;
        const rg = { startRow: row, endRow: row, startColumn: col, endColumn: col, startAbsoluteRefType: abs, endAbsoluteRefType: abs };
        const here = src.sheet!.subUnitId === to.subUnitId;
        set(cell, { f: '=' + (here ? serializeRange(rg) : serializeRangeWithSheet(srcWs?.getName() ?? '', rg)) });
        if (style?.n && !hasNumFmt(r, c)) cell.s = { n: style.n };
        cells.setValue(r, c, cell);
        return;
      }
      if (!NO_CONTENT.has(what)) {
        let f: string | null = null;
        if (WITH_FORMULA.has(what) && isF(s.f)) {
          f = !src.at ? s.f : transpose
            ? transposeFormula(lx, s.f, src.at.rows[si], src.at.cols[sj], r, c)
            : lx.moveFormulaRefOffset(s.f, c - src.at.cols[sj], r - src.at.rows[si]);
        }
        if (op === 'none') {
          if (f) set(cell, { f });
          else {
            const rich = FULL_STYLE.has(what) && what !== 'valuesSrc' && s.p?.body ? s.p : null;
            set(cell, { v: valueOf(s) ?? null, t: s.t, p: rich });
          }
        } else {
          const old = ws.getCellRaw(r, c) ?? {};
          const oldF = isF(old.f) ? old.f : old.si ? fm.getFormulaStringByCell(r, c, to.subUnitId, to.unitId) : null;
          const got = calc(op, old, isF(oldF) ? oldF : null, s, f);
          if (got) {
            set(cell, got);
            // Số lưu dạng chữ được đổi thành số: bỏ định dạng Văn bản để ô không bị coi là chữ nữa
            if (!FULL_STYLE.has(what) && ws.getComposedCellStyleByCellData(r, c, old)?.n?.pattern === '@') cell.s = { n: null };
          }
        }
      }
      if (FULL_STYLE.has(what)) {
        const st = transpose ? transposeStyle(style) : style;
        if (what === 'noBorders' && st) { const { bd: _drop, ...rest } = st; cell.s = rest; } else cell.s = st;
      } else if (NUM_STYLE.has(what)) cell.s = { n: style?.n ?? null };
      // Ngày, phần trăm, tiền chép từ ứng dụng khác: giữ cách hiện khi ô đích chưa có định dạng số
      else if (!src.sheet && !src.exact && style?.n && cell.v !== undefined && !hasNumFmt(r, c)) cell.s = { n: style.n };
      if (Object.keys(cell).length) cells.setValue(r, c, cell);
    }));

    const params = { ...base, cellValue: cells.getMatrix(), ...(what === 'borders' || FULL_STYLE.has(what) ? { isOverrideStyle: true } : {}) };
    const undo = inj.invoke((a) => SetRangeValuesUndoMutationFactory(a, params));
    redos.push({ id: SetRangeValuesMutation.id, params });
    undos.unshift({ id: SetRangeValuesMutation.id, params: undo });

    // Ô gộp đi theo định dạng
    if (what !== 'borders' && FULL_STYLE.has(what)) {
      const add: IRange[] = [];
      for (let i = 0; i + H <= rows.length; i += H) for (let j = 0; j + W <= cols.length; j += W) {
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const { rowSpan = 1, colSpan = 1 } = at(y, x);
          const [h, w] = transpose ? [colSpan, rowSpan] : [rowSpan, colSpan];
          if ((h > 1 || w > 1) && !(o.skipBlanks && isBlank(at(y, x)))) add.push({ startRow: rows[i + y], endRow: rows[Math.min(i + y + h, rows.length) - 1], startColumn: cols[j + x], endColumn: cols[Math.min(j + x + w, cols.length) - 1] });
        }
      }
      if (merges.length && !o.skipBlanks) {
        const p = { ...base, ranges: merges };
        redos.push({ id: RemoveWorksheetMergeMutation.id, params: p });
        undos.push({ id: AddWorksheetMergeMutation.id, params: inj.invoke((a) => RemoveMergeUndoMutationFactory(a, p)) });
      }
      if (add.length) {
        const p = { ...base, ranges: add };
        redos.push({ id: AddWorksheetMergeMutation.id, params: p });
        undos.unshift({ id: RemoveWorksheetMergeMutation.id, params: inj.invoke((a) => AddMergeUndoMutationFactory(a, p)) });
      }
    }
  }

  const sel = svc._getSetSelectionOperation(to.unitId, to.subUnitId, pasted.pastedRange, shape, FULL_STYLE.has(what as PasteWhat) ? 'default-paste' : 'special-paste-value');
  if (sel) redos.push(sel);
  undos.push({ id: SetWorksheetActiveOperation.id, params: base });
  if (!redos.every((m) => cmd.syncExecuteCommand(m.id, m.params))) return errText.nothing();
  const auto = what === 'widths' || what === 'validation' ? null : svc._getPastedRangeAutoHeightMutation(to.unitId, to.subUnitId, pasted.pastedRange);
  if (auto) {
    cmd.syncExecuteCommand(auto.redo.id, auto.redo.params);
    redos.push(auto.redo); undos.unshift(auto.undo);
  }
  inj.get<{ pushUndoRedo(x: object): void }>(IUndoRedoService).pushUndoRedo({ unitID: to.unitId, undoMutations: undos, redoMutations: redos });
  return '';
}

/** Ghi nội dung ô, xóa phần nội dung cũ còn sót (công thức chung, chữ có định dạng). */
function set(cell: ICellData, x: { v?: ICellData['v']; t?: ICellData['t']; f?: string | null; p?: ICellData['p'] }) {
  Object.assign(cell, { v: x.v ?? null, f: x.f ?? null, p: x.p ?? null, si: null, ft: null, fd: null }, x.v !== undefined && x.v !== null && x.t ? { t: x.t } : {});
}

/** Số trong ô: ô trống là 0, chữ toàn số cũng được tính (mẹo "nhân với 1" của Excel); chữ khác trả về null. */
function numOf(c: SrcCell): number | null {
  const v = valueOf(c);
  if (v === undefined || v === null || v === '') return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const s = v.trim();
  return s !== '' && Number.isFinite(Number(s)) ? Number(s) : null;
}
const SIGN = { add: '+', sub: '-', mul: '*', div: '/' } as const;
/** Cộng / Trừ / Nhân / Chia ô đích với ô chép. null = giữ nguyên ô đích (một bên là chữ). */
function calc(op: Exclude<PasteOp, 'none'>, old: SrcCell, oldF: string | null, src: SrcCell, srcF: string | null): { v?: number; t?: CellValueType; f?: string } | null {
  const a = numOf(old), b = numOf(src);
  if ((!oldF && a === null) || (!srcF && b === null)) return null;
  if (!oldF && !srcF && !(op === 'div' && b === 0)) {
    const v = op === 'add' ? a! + b! : op === 'sub' ? a! - b! : op === 'mul' ? a! * b! : a! / b!;
    return { v: clean(v), t: CellValueType.NUMBER };
  }
  const side = (f: string | null, n: number) => (f ? `(${f.slice(1)})` : n < 0 ? `(${n})` : String(n));
  return { f: `=${side(oldF, a ?? 0)}${SIGN[op]}${side(srcF, b ?? 0)}` };
}

/**
 * Gọi sau khi bảng bị bớt hàng / cột. Dán quá mép bảng rồi Hoàn tác thì vùng chọn còn nằm ngoài bảng,
 * làm lỗi mọi chỗ đọc ô đang chọn (Ribbon, thanh trạng thái): đưa vùng chọn về trong bảng.
 */
export function keepSelectionInside(u: FUniver) {
  const wb = u.getActiveWorkbook();
  const ws = wb?.getActiveSheet()?.getSheet();
  if (!wb || !ws) return;
  const inj = injectorOf(u);
  const R = ws.getMaxRows() - 1, Cmax = ws.getMaxColumns() - 1;
  const sel = inj.get<SheetsSelectionsService>(SheetsSelectionsService).getCurrentSelections();
  if (!sel.some(({ range: r }) => r.endRow > R || r.endColumn > Cmax)) return;
  const selections = sel.map(({ range: r }) => {
    const range = { ...r, startRow: Math.min(r.startRow, R), endRow: Math.min(r.endRow, R), startColumn: Math.min(r.startColumn, Cmax), endColumn: Math.min(r.endColumn, Cmax) };
    return { range, primary: getPrimaryForRange(range, ws), style: null };
  });
  inj.get<{ syncExecuteCommand(id: string, params: object): boolean }>(ICommandService).syncExecuteCommand(SetSelectionsOperation.id, { unitId: wb.getId(), subUnitId: ws.getSheetId(), selections });
}

/* ---------------- Ẩn / Bỏ ẩn hàng, cột ---------------- */
export type Axis = 'rows' | 'cols';
type Span = [from: number, to: number];

function selectedSpans(u: FUniver, axis: Axis): { ws: Worksheet; base: { unitId: string; subUnitId: string }; spans: Span[] } | null {
  const wb = u.getActiveWorkbook();
  const fs = wb?.getActiveSheet();
  const ws = fs?.getSheet();
  if (!wb || !fs || !ws) return null;
  const list = fs.getSelection()?.getActiveRangeList() ?? [];
  const spans = (list.length ? list : [fs.getActiveRange()]).flatMap((x): Span[] => {
    if (!x) return [];
    const r = x.getRange();
    return [axis === 'rows' ? [r.startRow, r.endRow] : [r.startColumn, r.endColumn]];
  }).sort((a, b) => a[0] - b[0]);
  const merged: Span[] = [];
  for (const s of spans) {
    const last = merged[merged.length - 1];
    if (last && s[0] <= last[1] + 1) last[1] = Math.max(last[1], s[1]); else merged.push([...s]);
  }
  return merged.length ? { ws, base: { unitId: wb.getId(), subUnitId: fs.getSheetId() }, spans: merged } : null;
}
const toRange = (ws: Worksheet, axis: Axis, [a, b]: Span): IRange => (axis === 'rows'
  ? { startRow: a, endRow: b, startColumn: 0, endColumn: ws.getMaxColumns() - 1, rangeType: 1 }
  : { startRow: 0, endRow: ws.getMaxRows() - 1, startColumn: a, endColumn: b, rangeType: 2 });
const hiddenSpans = (ws: Worksheet, axis: Axis, from: number, to: number): Span[] => (axis === 'rows'
  ? ws.getHiddenRows(from, to).map((r): Span => [r.startRow, r.endRow])
  : ws.getHiddenCols(from, to).map((r): Span => [r.startColumn, r.endColumn]));

/**
 * Hàng / cột đang ẩn mà lệnh Bỏ ẩn sẽ hiện lại: những hàng, cột ẩn nằm trong vùng chọn như Excel;
 * nếu không có thì lấy khối ẩn nằm sát vùng chọn (vừa Ẩn xong, con trỏ đứng ngay cạnh).
 */
export function hiddenNear(u: FUniver, axis: Axis): Span[] {
  const s = selectedSpans(u, axis);
  if (!s) return [];
  const { ws, spans } = s;
  const size = axis === 'rows' ? ws.getMaxRows() : ws.getMaxColumns();
  const inside = spans.flatMap(([a, b]) => hiddenSpans(ws, axis, a, b));
  if (inside.length) return inside;
  const all = hiddenSpans(ws, axis, 0, size - 1);
  return all.filter(([a, b]) => spans.some(([x, y]) => b === x - 1 || a === y + 1));
}

/** Ẩn hoặc bỏ ẩn hàng / cột theo vùng chọn. Trả về '' nếu xong, hoặc câu báo cho người dùng. */
export function setHidden(u: FUniver, axis: Axis, hide: boolean): string {
  const s = selectedSpans(u, axis);
  if (!s) return '';
  const { ws, base, spans } = s;
  if (!hide) {
    const list = hiddenNear(u, axis);
    if (!list.length) return axis === 'rows'
      ? t('No hidden rows here. Select the rows above and below the hidden ones, then choose Unhide.')
      : t('No hidden columns here. Select the columns on both sides of the hidden ones, then choose Unhide.');
    void u.executeCommand(axis === 'rows' ? 'sheet.command.set-specific-rows-visible' : 'sheet.command.set-col-visible-on-cols', { ...base, ranges: list.map((x) => toRange(ws, axis, x)) });
    return '';
  }
  const size = axis === 'rows' ? ws.getMaxRows() : ws.getMaxColumns();
  const hidden = hiddenSpans(ws, axis, 0, size - 1);
  const off = (i: number) => hidden.some(([a, b]) => i >= a && i <= b) || spans.some(([a, b]) => i >= a && i <= b);
  let left = false;
  for (let i = 0; i < size && !left; i++) left = !off(i);
  if (!left) return axis === 'rows' ? t('A sheet must keep at least one visible row.') : t('A sheet must keep at least one visible column.');
  void u.executeCommand(axis === 'rows' ? 'sheet.command.set-rows-hidden' : 'sheet.command.set-col-hidden', { ...base, ranges: spans.map((x) => toRange(ws, axis, x)) });
  return '';
}
