// Công cụ bảng tính bổ sung (đối chiếu ONLYOFFICE): thư viện hàm theo nhóm, tên vùng, loại bỏ trùng lặp,
// lấy dữ liệu từ tệp văn bản/CSV, ký hiệu. Giao diện gọi từ sheetRibbon.tsx; phần lõi dùng lại cho công cụ AI (aiSheetMore.ts).
import { useMemo, useState } from 'react';
import { DOCS_FORMULA_BAR_EDITOR_UNIT_ID_KEY, DOCS_NORMAL_EDITOR_UNIT_ID_KEY, FOCUSING_COMMON_DRAWINGS, IContextService, LocaleService, type FUniver } from '@univerjs/presets';
import { CellAlertManagerService, DeviceInputEventType, IEditorService, SetCellEditVisibleOperation } from '@univerjs/preset-sheets-core';
import { t } from './i18n';
import { colName } from './sheetPageSetup';
import { isPlainRef } from './xlsxStyles';
import './sheetTools.css';

type FWorkbook = NonNullable<ReturnType<FUniver['getActiveWorkbook']>>;
type FWorksheet = ReturnType<FWorkbook['getActiveSheet']>;
type Injector = { get<T>(token: unknown): T };
const injectorOf = (u: FUniver) => (u as unknown as { _injector: Injector })._injector;

/** Nút nổi cạnh ảnh đang chọn được Univer gắn thẳng vào trang, ngoài khung bảng tính: ẩn bảng tính đi (sang thẻ khác, mở trang Tệp)
 *  thì nút vẫn nằm đè lên. Univer tự gỡ nút khi hết "đang chọn ảnh": tắt cờ đó lúc bảng tính ẩn, hiện lại thì bật lại để phím Delete
 *  vẫn xóa đúng ảnh đang chọn. Dấu cảnh báo cạnh ô (số lưu dạng chữ...) cũng nằm ngoài khung như vậy: gỡ đi, chọn lại ô thì Univer hiện lại. */
export function hidePictureButton(u: FUniver, wrap: HTMLElement) {
  const ctx = injectorOf(u).get<IContextService>(IContextService), alerts = injectorOf(u).get<CellAlertManagerService>(CellAlertManagerService);
  let held = false;
  const sync = () => {
    const hidden = wrap.offsetHeight === 0;
    if (hidden) alerts.clearAlert();
    if (hidden && ctx.getContextValue(FOCUSING_COMMON_DRAWINGS)) { held = true; ctx.setContextValue(FOCUSING_COMMON_DRAWINGS, false); }
    else if (!hidden && held) { held = false; ctx.setContextValue(FOCUSING_COMMON_DRAWINGS, true); }
  };
  const ro = new ResizeObserver(sync);
  ro.observe(wrap);
  // Ảnh sửa xong lúc bảng tính đã ẩn: Univer bật cờ rồi mới tạo nút, nên đợi nó tạo xong
  const sub = ctx.contextChanged$.subscribe((e) => { if (e[FOCUSING_COMMON_DRAWINGS] && wrap.offsetHeight === 0) queueMicrotask(sync); });
  return () => { ro.disconnect(); sub.unsubscribe(); };
}

/* ---------------- Thư viện hàm ---------------- */
export const FN_LIBRARY: { k: string; label: string; fns: string[] }[] = [
  { k: 'financial', label: 'Financial', fns: ['PMT', 'IPMT', 'PPMT', 'FV', 'PV', 'NPV', 'XNPV', 'IRR', 'XIRR', 'RATE', 'NPER', 'SLN', 'DB', 'DDB'] },
  { k: 'logical', label: 'Logical', fns: ['IF', 'IFS', 'IFERROR', 'IFNA', 'AND', 'OR', 'NOT', 'XOR', 'SWITCH', 'TRUE', 'FALSE', 'LET'] },
  { k: 'text', label: 'Text', fns: ['CONCAT', 'CONCATENATE', 'TEXTJOIN', 'LEFT', 'RIGHT', 'MID', 'LEN', 'FIND', 'SEARCH', 'SUBSTITUTE', 'REPLACE', 'TRIM', 'UPPER', 'LOWER', 'PROPER', 'TEXT', 'VALUE', 'NUMBERVALUE', 'FIXED', 'REPT', 'EXACT', 'CHAR', 'CODE', 'CLEAN', 'TEXTBEFORE', 'TEXTAFTER', 'TEXTSPLIT'] },
  { k: 'date', label: 'Date & Time', fns: ['TODAY', 'NOW', 'DATE', 'DAY', 'MONTH', 'YEAR', 'HOUR', 'MINUTE', 'SECOND', 'WEEKDAY', 'WEEKNUM', 'EDATE', 'EOMONTH', 'DATEDIF', 'DAYS', 'DAYS360', 'YEARFRAC', 'NETWORKDAYS', 'NETWORKDAYS.INTL', 'WORKDAY', 'WORKDAY.INTL', 'TIME', 'DATEVALUE', 'TIMEVALUE'] },
  { k: 'lookup', label: 'Lookup & Reference', fns: ['VLOOKUP', 'HLOOKUP', 'XLOOKUP', 'LOOKUP', 'INDEX', 'MATCH', 'XMATCH', 'CHOOSE', 'OFFSET', 'INDIRECT', 'ROW', 'COLUMN', 'ROWS', 'COLUMNS', 'ADDRESS', 'FILTER', 'SORT', 'SORTBY', 'UNIQUE', 'TRANSPOSE', 'HYPERLINK'] },
  { k: 'math', label: 'Math & Trig', fns: ['SUM', 'SUMIF', 'SUMIFS', 'SUMPRODUCT', 'PRODUCT', 'SUBTOTAL', 'ROUND', 'ROUNDUP', 'ROUNDDOWN', 'MROUND', 'INT', 'TRUNC', 'CEILING', 'CEILING.MATH', 'FLOOR', 'FLOOR.MATH', 'EVEN', 'ODD', 'MOD', 'QUOTIENT', 'ABS', 'SIGN', 'SQRT', 'POWER', 'EXP', 'LN', 'LOG', 'LOG10', 'SUMSQ', 'AGGREGATE', 'GCD', 'LCM', 'FACT', 'COMBIN', 'RAND', 'RANDBETWEEN', 'PI'] },
  { k: 'statistical', label: 'Statistical', fns: ['AVERAGE', 'AVERAGEIF', 'AVERAGEIFS', 'COUNT', 'COUNTA', 'COUNTBLANK', 'COUNTIF', 'COUNTIFS', 'MAX', 'MAXIFS', 'MIN', 'MINIFS', 'MEDIAN', 'MODE', 'RANK', 'LARGE', 'SMALL', 'STDEV', 'STDEV.S', 'STDEV.P', 'VAR.S', 'QUARTILE.INC', 'PERCENTILE.INC', 'FREQUENCY', 'CORREL', 'FORECAST'] },
];
const RECENT_KEY = 'gl.fx.recent';
export function recentFunctions(): string[] {
  try { const v = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 10) : []; } catch { return []; }
}
function rememberFunction(name: string) {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify([name, ...recentFunctions().filter((x) => x !== name)].slice(0, 10))); } catch { /* bỏ qua */ }
}
/** Mô tả ngắn của hàm theo ngôn ngữ đang dùng (lấy từ bộ từ điển của Univer) */
export function functionAbstract(u: FUniver | null, name: string): string {
  if (!u) return '';
  try {
    const key = `engine-formula.functionList.${name}.abstract`;
    const s = injectorOf(u).get<{ t(k: string): string }>(LocaleService).t(key);
    return s && s !== key ? s : '';
  } catch { return ''; }
}
/** Mở ô đang chọn ở chế độ sửa với nội dung cho trước (vd "=VLOOKUP(") để gõ tiếp đối số */
export async function startCellEdit(u: FUniver, text: string) {
  const wb = u.getActiveWorkbook();
  if (!wb) return false;
  try {
    await u.executeCommand(SetCellEditVisibleOperation.id, { visible: true, unitId: wb.getId(), eventType: DeviceInputEventType.Dblclick });
    const es = injectorOf(u).get<{ getEditor(id: string): { replaceText(text: string, resetCursor?: boolean): void } | undefined }>(IEditorService);
    es.getEditor(DOCS_NORMAL_EDITOR_UNIT_ID_KEY)?.replaceText(text);
    es.getEditor(DOCS_FORMULA_BAR_EDITOR_UNIT_ID_KEY)?.replaceText(text, false);
    return true;
  } catch (e) { console.warn('start edit', e); return false; }
}
export async function insertFunction(u: FUniver, name: string) {
  rememberFunction(name);
  return startCellEdit(u, `=${name}(`);
}

/* ---------------- Ký hiệu ---------------- */
export const SYMBOLS = [
  '©', '®', '™', '°', '±', '×', '÷', '≠', '≈', '≤', '≥', '∞', '√', '∑', '∏', 'π', 'Ω', 'µ', 'α', 'β',
  'γ', 'δ', 'Δ', 'λ', 'θ', 'φ', '‰', '½', '¼', '¾', '²', '³', '₫', '€', '£', '¥', '$', '¢', '§', '¶',
  '•', '…', '–', '—', '«', '»', '“', '”', '‘', '’', '←', '↑', '→', '↓', '↔', '⇒', '⇔', '✓', '✗', '☑',
  '☐', '★', '☆', '♥', '♦', '♣', '♠', '●', '○', '■', '□', '▲', '△', '▼', '▽', '◆', '◇', '☎', '✉', '✂',
];
/** Chèn ký hiệu vào cuối nội dung ô đang chọn và mở ô để gõ tiếp */
export async function insertSymbol(u: FUniver, sym: string) {
  const rg = u.getActiveWorkbook()?.getActiveSheet()?.getActiveRange();
  if (!rg) return false;
  const cell = u.getActiveWorkbook()!.getActiveSheet().getRange(rg.getRow(), rg.getColumn());
  const f = cell.getFormula();
  const cur = f || (cell.getValue() == null ? '' : String(cell.getValue()));
  return startCellEdit(u, cur + sym);
}

/* ---------------- Vùng dữ liệu hiện tại ---------------- */
export type Box = { r0: number; c0: number; r1: number; c1: number };
const blank = (v: unknown) => v == null || v === '';
/** Mở rộng một ô thành cả khối dữ liệu liền kề (như Ctrl+A / Current Region của Excel) */
export function currentRegion(ws: FWorksheet, row: number, col: number): Box {
  const maxR = ws.getMaxRows() - 1, maxC = ws.getMaxColumns() - 1;
  const b: Box = { r0: row, c0: col, r1: row, c1: col };
  const any = (r0: number, c0: number, r1: number, c1: number) => {
    if (r0 < 0 || c0 < 0 || r1 > maxR || c1 > maxC) return false;
    return ws.getRange(r0, c0, r1 - r0 + 1, c1 - c0 + 1).getValues().some((line) => line.some((v) => !blank(v)));
  };
  for (let grew = true, guard = 0; grew && guard < 20000; guard++) {
    grew = false;
    const c0 = Math.max(0, b.c0 - 1), c1 = Math.min(maxC, b.c1 + 1), r0 = Math.max(0, b.r0 - 1), r1 = Math.min(maxR, b.r1 + 1);
    if (b.r0 > 0 && any(b.r0 - 1, c0, b.r0 - 1, c1)) { b.r0--; grew = true; }
    if (b.r1 < maxR && any(b.r1 + 1, c0, b.r1 + 1, c1)) { b.r1++; grew = true; }
    if (b.c0 > 0 && any(r0, b.c0 - 1, r1, b.c0 - 1)) { b.c0--; grew = true; }
    if (b.c1 < maxC && any(r0, b.c1 + 1, r1, b.c1 + 1)) { b.c1++; grew = true; }
  }
  return b;
}
/** Vùng đang chọn; nếu chỉ chọn một ô thì lấy cả khối dữ liệu quanh ô đó */
export function selectionOrRegion(ws: FWorksheet): Box | null {
  const rg = ws.getActiveRange();
  if (!rg) return null;
  const r0 = rg.getRow(), c0 = rg.getColumn(), h = rg.getHeight(), w = rg.getWidth();
  if (h === 1 && w === 1) return currentRegion(ws, r0, c0);
  // Chọn cả cột/hàng: thu về phần có dữ liệu
  const used = ws.getDataRange();
  const ur1 = used.getRow() + used.getHeight() - 1, uc1 = used.getColumn() + used.getWidth() - 1;
  return { r0, c0, r1: Math.max(r0, Math.min(r0 + h - 1, ur1)), c1: Math.max(c0, Math.min(c0 + w - 1, uc1)) };
}
export const boxA1 = (b: Box) => `${colName(b.c0)}${b.r0 + 1}:${colName(b.c1)}${b.r1 + 1}`;

/* ---------------- Loại bỏ trùng lặp ---------------- */
type Cell = { v?: unknown; f?: string | null; si?: string | null; s?: unknown; t?: unknown; p?: unknown; custom?: unknown } | null | undefined;
/** Dịch tham chiếu hàng tương đối trong công thức khi ô bị dời lên d hàng (vd =A5*B5 -> =A4*B4) */
function shiftFormulaRows(f: string, d: number) {
  if (!d) return f;
  let out = '', i = 0;
  while (i < f.length) {
    if (f[i] === '"') { const j = f.indexOf('"', i + 1); const end = j < 0 ? f.length : j + 1; out += f.slice(i, end); i = end; continue; }
    const m = /^(\$?[A-Za-z]{1,3})(\$?)(\d+)(?![\w(])/.exec(f.slice(i));
    if (m && !/[\w.]/.test(f[i - 1] ?? '')) {
      const row = m[2] ? +m[3] : Math.max(1, +m[3] - d);
      out += `${m[1]}${m[2]}${row}`; i += m[0].length; continue;
    }
    out += f[i++];
  }
  return out;
}
/**
 * Loại bỏ các hàng trùng lặp trong vùng (so theo các cột chọn). Hàng giữ lại được dồn lên trên, các ô ngoài vùng không đổi.
 * cols: chỉ số cột tuyệt đối dùng để so sánh; header: hàng đầu là tiêu đề (không xét).
 */
export function removeDuplicates(u: FUniver, ws: FWorksheet, box: Box, cols: number[], header: boolean): { removed: number; remain: number } {
  const top = header ? box.r0 + 1 : box.r0;
  const n = box.r1 - top + 1, w = box.c1 - box.c0 + 1;
  if (n <= 1 || !cols.length) return { removed: 0, remain: Math.max(0, n) };
  const range = ws.getRange(top, box.c0, n, w);
  const cells = range.getCellDatas() as Cell[][];
  const vals = range.getValues();
  const keyOf = (v: unknown) => (typeof v === 'string' ? `s:${v.trim().toLowerCase()}` : v == null || v === '' ? 'n:' : `${typeof v}:${String(v)}`);
  const seen = new Set<string>();
  const keep: number[] = [];
  for (let i = 0; i < n; i++) {
    const key = cols.map((c) => keyOf(vals[i][c - box.c0])).join('\u0001');
    if (!seen.has(key)) { seen.add(key); keep.push(i); }
  }
  const removed = n - keep.length;
  if (!removed) return { removed: 0, remain: n };
  const wb = u.getActiveWorkbook()!;
  const target = { unitId: wb.getId(), subUnitId: ws.getSheetId(), range: { startRow: top, endRow: box.r1, startColumn: box.c0, endColumn: box.c1 } };
  // 1) Xoá sạch vùng (giá trị + kiểu), 2) ghi lại các hàng giữ lại, nguyên kiểu ô của từng hàng
  const empty = Array.from({ length: n }, () => Array.from({ length: w }, () => null));
  const next = Array.from({ length: n }, (_, i) => Array.from({ length: w }, (_, c): Cell => {
    if (i >= keep.length) return null;
    const src = cells[keep[i]][c];
    if (!src) return null;
    const d = keep[i] - i;
    const out: Cell = { ...src };
    if (typeof src.f === 'string' && src.f && d) { out.f = shiftFormulaRows(src.f, d); delete out.si; }
    return out;
  }));
  const run = (value: unknown) => (u as unknown as { syncExecuteCommand(id: string, p: object): boolean }).syncExecuteCommand('sheet.command.set-range-values', { ...target, value });
  run(empty);
  run(next);
  return { removed, remain: keep.length };
}

export function RemoveDuplicatesDialog({ api, box, onClose, flash }: { api: () => FUniver | null; box: Box; onClose: () => void; flash?: (m: string) => void }) {
  const u = api();
  const ws = u?.getActiveWorkbook()?.getActiveSheet();
  const first = useMemo(() => (ws ? ws.getRange(box.r0, box.c0, 1, box.c1 - box.c0 + 1).getValues()[0] : []), []);
  // Đoán có hàng tiêu đề: hàng đầu toàn chữ và hàng sau có số, hoặc mọi ô hàng đầu đều là chữ không trống
  const [header, setHeader] = useState(() => {
    const isBlank = (v: unknown) => v == null || String(v).trim() === '';
    const filled = first.filter((v) => !isBlank(v));
    if (!filled.length || !filled.every((v) => typeof v === 'string' && !/^-?\d+([.,]\d+)?$/.test(v.trim()))) return false;
    if (filled.length === first.length) return true;
    // Có ô tiêu đề trống: vẫn coi là tiêu đề nếu hàng kế tiếp có số
    if (!ws || box.r1 <= box.r0) return false;
    const second = ws.getRange(box.r0 + 1, box.c0, 1, box.c1 - box.c0 + 1).getValues()[0];
    return second.some((v) => typeof v === 'number');
  });
  const all = Array.from({ length: box.c1 - box.c0 + 1 }, (_, i) => box.c0 + i);
  const [cols, setCols] = useState<number[]>(all);
  const label = (c: number) => (header && !blank(first[c - box.c0]) ? String(first[c - box.c0]) : t('Column {c}', { c: colName(c) }));
  const ok = () => {
    if (!u || !ws) return;
    if (!cols.length) return;
    const r = removeDuplicates(u, ws, box, cols, header);
    onClose();
    flash?.(r.removed ? t('{n} duplicate row(s) removed; {m} unique row(s) remain.', { n: r.removed, m: r.remain }) : t('No duplicate values found.'));
  };
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal st-dialog" role="dialog" aria-label={t('Remove Duplicates')}>
        <div className="modal-title">{t('Remove Duplicates')} — {boxA1(box)}</div>
        <div className="modal-body st-body">
          <div>{t('Rows that repeat in all of the checked columns are deleted; the first one is kept.')}</div>
          <div className="st-row">
            <button className="btn" onClick={() => setCols(all)}>{t('Select All')}</button>
            <button className="btn" onClick={() => setCols([])}>{t('Unselect All')}</button>
            <span className="spacer" style={{ flex: 1 }} />
            <label><input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} /> {t('My data has headers')}</label>
          </div>
          <div className="st-cols">
            {all.map((c) => (
              <label key={c}><input type="checkbox" checked={cols.includes(c)} onChange={(e) => setCols(e.target.checked ? [...cols, c].sort((a, b) => a - b) : cols.filter((x) => x !== c))} /> {label(c)}</label>
            ))}
          </div>
        </div>
        <div className="modal-foot">
          <button className="btn" onClick={onClose}>{t('Cancel')}</button>
          <button className="btn primary" disabled={!cols.length} onClick={ok}>{t('OK')}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Lấy dữ liệu từ tệp văn bản / CSV ---------------- */
export type TextEncoding = 'auto' | 'utf-8' | 'utf-16le' | 'windows-1258' | 'windows-1252';
export function decodeText(bytes: Uint8Array, enc: TextEncoding): string {
  const dec = (e: string, fatal = false) => new TextDecoder(e, { fatal }).decode(bytes);
  if (enc !== 'auto') { try { return dec(enc); } catch { return dec('utf-8'); } }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return dec('utf-16le');
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return dec('utf-16be');
  try { return dec('utf-8', true); } catch { /* không phải UTF-8 */ }
  try { return dec('windows-1258'); } catch { return dec('windows-1252'); }
}
export function detectDelimiter(text: string): string {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 20);
  let best = ',', score = 0;
  for (const d of ['\t', ';', ',', '|']) {
    const counts = lines.map((l) => l.split(d).length - 1);
    const min = Math.min(...counts);
    const s = min > 0 ? min * 100 + (counts.every((c) => c === counts[0]) ? 50 : 0) : 0;
    if (s > score) { score = s; best = d; }
  }
  return best;
}
/** Tách văn bản phân cách (hỗ trợ ô trong dấu nháy kép, xuống dòng trong ô) */
export function parseDelimited(text: string, delim: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cur = '', q = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch;
    } else if (ch === '"' && cur === '') q = true;
    else if (ch === delim) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cur); cur = ''; rows.push(row); row = [];
    } else cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  while (rows.length && rows[rows.length - 1].every((x) => x === '')) rows.pop();
  return rows;
}
/** Chuỗi số thuần -> số (giữ nguyên chuỗi có số 0 đứng đầu như số điện thoại, mã hàng) */
export function smartValue(s: string): string | number {
  const v = s.trim();
  if (/^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(v)) return Number(v);
  return s;
}
/** Ghi bảng dữ liệu vào trang tính tại ô (row, col); tự thêm hàng/cột nếu thiếu */
export function writeTable(ws: FWorksheet, row: number, col: number, data: (string | number)[][]) {
  const h = data.length, w = Math.max(1, ...data.map((r) => r.length));
  if (!h) return;
  const sheet = ws as unknown as { setRowCount(n: number): unknown; setColumnCount(n: number): unknown };
  if (row + h > ws.getMaxRows()) sheet.setRowCount(row + h + 20);
  if (col + w > ws.getMaxColumns()) sheet.setColumnCount(col + w + 2);
  // Chuỗi trông giống số (mã có số 0 đứng đầu, số điện thoại…) phải ghi kèm kiểu chuỗi, nếu không Univer đổi thành số
  const cell = (v: string | number | undefined) => (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v)) ? { v, t: 1 } : { v: v ?? '' });
  ws.getRange(row, col, h, w).setValues(data.map((r) => Array.from({ length: w }, (_, i) => cell(r[i]))) as never);
}

export function TextImportDialog({ api, file, onClose, flash }: { api: () => FUniver | null; file: { name: string; bytes: Uint8Array }; onClose: () => void; flash?: (m: string) => void }) {
  const [enc, setEnc] = useState<TextEncoding>('auto');
  const [delim, setDelim] = useState<'auto' | ',' | ';' | '\t' | ' ' | '|' | 'other'>('auto');
  const [other, setOther] = useState('');
  const [dest, setDest] = useState<'new' | 'cell'>('new');
  const [smart, setSmart] = useState(true);
  const text = useMemo(() => decodeText(file.bytes, enc), [enc, file]);
  const d = delim === 'auto' ? detectDelimiter(text) : delim === 'other' ? (other || ',') : delim;
  const rows = useMemo(() => parseDelimited(text, d), [text, d]);
  const cols = Math.max(0, ...rows.slice(0, 200).map((r) => r.length));
  const ok = () => {
    const u = api();
    const wb = u?.getActiveWorkbook();
    if (!u || !wb || !rows.length) return;
    const data = rows.map((r) => r.map((x) => (smart ? smartValue(x) : x)));
    try {
      if (dest === 'new') {
        const base = file.name.replace(/\.[^.]+$/, '').replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 28) || 'Data';
        const used = new Set(wb.getSheets().map((s) => s.getSheetName().toLowerCase()));
        let name = base; for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} (${i})`;
        const ws = wb.insertSheet(name);
        writeTable(ws, 0, 0, data);
      } else {
        const ws = wb.getActiveSheet();
        const rg = ws.getActiveRange();
        writeTable(ws, rg?.getRow() ?? 0, rg?.getColumn() ?? 0, data);
      }
      flash?.(t('Imported {r} row(s) × {c} column(s) from {name}', { r: rows.length, c: Math.max(...rows.map((r) => r.length)), name: file.name }));
      onClose();
    } catch (e) { flash?.(String(e)); }
  };
  const DL: [typeof delim, string][] = [['auto', 'Automatic'], [',', 'Comma (,)'], [';', 'Semicolon (;)'], ['\t', 'Tab'], [' ', 'Space'], ['|', 'Pipe (|)'], ['other', 'Other']];
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal st-dialog" style={{ width: 640 }} role="dialog" aria-label={t('Get Data from Text/CSV')}>
        <div className="modal-title">{t('Get Data from Text/CSV')} — {file.name}</div>
        <div className="modal-body st-body">
          <div className="st-row">
            <label>{t('Encoding')}
              <select value={enc} onChange={(e) => setEnc(e.target.value as TextEncoding)}>
                <option value="auto">{t('Automatic')}</option>
                <option value="utf-8">Unicode (UTF-8)</option>
                <option value="utf-16le">Unicode (UTF-16)</option>
                <option value="windows-1258">{t('Vietnamese (Windows-1258)')}</option>
                <option value="windows-1252">{t('Western (Windows-1252)')}</option>
              </select>
            </label>
            <label>{t('Delimiter')}
              <select value={delim} onChange={(e) => setDelim(e.target.value as typeof delim)}>
                {DL.map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}
              </select>
              {delim === 'other' && <input type="text" style={{ flex: '0 0 40px', minWidth: 40 }} maxLength={1} value={other} onChange={(e) => setOther(e.target.value)} />}
            </label>
          </div>
          <div className="st-row">
            <label><input type="radio" checked={dest === 'new'} onChange={() => setDest('new')} /> {t('Put the data in a new sheet')}</label>
            <label><input type="radio" checked={dest === 'cell'} onChange={() => setDest('cell')} /> {t('Put the data at the selected cell')}</label>
          </div>
          <label><input type="checkbox" checked={smart} onChange={(e) => setSmart(e.target.checked)} /> {t('Turn plain numbers into numbers (codes starting with 0 stay as text)')}</label>
          <div className="muted small">{t('Preview')}: {t('{r} row(s) × {c} column(s)', { r: rows.length, c: cols })}</div>
          <div className="st-preview">
            <table><tbody>
              {rows.slice(0, 12).map((r, i) => <tr key={i}>{Array.from({ length: Math.min(cols, 30) }, (_, c) => <td key={c}>{r[c] ?? ''}</td>)}</tr>)}
            </tbody></table>
          </div>
        </div>
        <div className="modal-foot">
          <button className="btn" onClick={onClose}>{t('Cancel')}</button>
          <button className="btn primary" disabled={!rows.length} onClick={ok}>{t('OK')}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Tên vùng (Defined Names) ---------------- */
export type NameInfo = { name: string; ref: string; local?: string; comment?: string };
const WORKBOOK_SCOPE = 'AllDefaultWorkbook';
export function listDefinedNames(u: FUniver | null): NameInfo[] {
  const wb = u?.getActiveWorkbook();
  if (!wb) return [];
  try {
    return wb.getDefinedNames().map((d) => {
      const local = d.getLocalSheetId();
      return { name: d.getName(), ref: d.getFormulaOrRefString(), local: local && local !== WORKBOOK_SCOPE ? local : undefined, comment: d.getComment() || undefined };
    });
  } catch { return []; }
}
/** Kiểm tra tên hợp lệ như Excel: bắt đầu bằng chữ hoặc _, không khoảng trắng, không trùng địa chỉ ô */
export function nameError(name: string): string {
  const n = name.trim();
  if (!n) return t('Enter a name.');
  if (!/^[\p{L}_\\][\p{L}\p{N}_.\\]*$/u.test(n)) return t('A name must start with a letter or underscore and contain no spaces or punctuation.');
  if (/^[A-Za-z]{1,3}\d+$/.test(n) || /^[Rr]\d*[Cc]\d*$/.test(n)) return t('A name cannot look like a cell reference.');
  if (n.length > 255) return t('The name is too long.');
  return '';
}
/** Thêm hoặc thay tên vùng. ref: "Sheet1!$A$1:$B$5" hoặc công thức "=SUM(...)"; sheetId: phạm vi trang tính (bỏ trống = cả sổ) */
export function defineName(u: FUniver, name: string, ref: string, opts: { sheetId?: string; comment?: string } = {}): string {
  const wb = u.getActiveWorkbook();
  if (!wb) return t('Workbook is not ready');
  const err = nameError(name);
  if (err) return err;
  const r = ref.trim();
  if (!r || r === '=') return t('Enter the cells or formula the name refers to.');
  try {
    const old = wb.getDefinedNames().find((d) => d.getName().toLowerCase() === name.trim().toLowerCase());
    if (old) old.delete();
    let b = wb.newDefinedNameBuilder().setName(name.trim());
    const body = r.replace(/^=/, '');
    b = isPlainRef(body) ? b.setRef(body) : b.setFormula(body);
    const ws = opts.sheetId ? wb.getSheetBySheetId(opts.sheetId) : null;
    b = ws ? b.setScopeToWorksheet(ws) : b.setScopeToWorkbook();
    if (opts.comment) b = b.setComment(opts.comment);
    wb.insertDefinedNameBuilder(b.build());
    return '';
  } catch (e) { return String((e as Error)?.message ?? e); }
}
const quote = (n: string) => (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(n) ? n : `'${n.replace(/'/g, "''")}'`);
/** Tham chiếu tuyệt đối của vùng đang chọn, vd 'Trang 1'!$A$1:$C$10 */
export function selectionAbsRef(u: FUniver | null): string {
  const ws = u?.getActiveWorkbook()?.getActiveSheet();
  const rg = ws?.getActiveRange();
  if (!ws || !rg) return '';
  const a = `$${colName(rg.getColumn())}$${rg.getRow() + 1}`, b = `$${colName(rg.getColumn() + rg.getWidth() - 1)}$${rg.getRow() + rg.getHeight()}`;
  return `${quote(ws.getSheetName())}!${a === b ? a : `${a}:${b}`}`;
}

export function DefineNameDialog({ api, onClose, flash }: { api: () => FUniver | null; onClose: () => void; flash?: (m: string) => void }) {
  const u = api();
  const ws = u?.getActiveWorkbook()?.getActiveSheet();
  const [name, setName] = useState(() => {
    // Gợi ý tên từ ô đang chọn nếu là chữ (như Excel)
    const v = ws?.getActiveRange()?.getValue();
    const s = typeof v === 'string' ? v.trim().replace(/[^\p{L}\p{N}_.]+/gu, '_').replace(/^(\d)/, '_$1') : '';
    return s && !nameError(s) ? s.slice(0, 60) : '';
  });
  const [ref, setRef] = useState(() => selectionAbsRef(u));
  const [scope, setScope] = useState('');
  const [comment, setComment] = useState('');
  const [err, setErr] = useState('');
  const ok = () => {
    if (!u) return;
    const e = defineName(u, name, ref, { sheetId: scope || undefined, comment: comment.trim() || undefined });
    if (e) { setErr(e); return; }
    onClose();
    flash?.(t('Name "{name}" now refers to {ref}', { name: name.trim(), ref: ref.trim() }));
  };
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal st-dialog" style={{ width: 440 }} role="dialog" aria-label={t('New Name')} onKeyDown={(e) => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') ok(); if (e.key === 'Escape') onClose(); }}>
        <div className="modal-title">{t('New Name')}</div>
        <div className="modal-body st-body" style={{ minHeight: 0 }}>
          <label>{t('Name:')}<input type="text" autoFocus value={name} onChange={(e) => { setName(e.target.value); setErr(''); }} /></label>
          <label>{t('Scope:')}
            <select value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="">{t('Workbook')}</option>
              {(u?.getActiveWorkbook()?.getSheets() ?? []).map((s) => <option key={s.getSheetId()} value={s.getSheetId()}>{s.getSheetName()}</option>)}
            </select>
          </label>
          <label>{t('Refers to:')}<input type="text" value={ref} onChange={(e) => { setRef(e.target.value); setErr(''); }} />
            <button className="btn" style={{ padding: '2px 8px' }} title={t('Use the selected cells')} onClick={() => setRef(selectionAbsRef(api()))}>{t('Selection')}</button></label>
          <label style={{ alignItems: 'flex-start' }}>{t('Comment:')}<textarea style={{ flex: 1 }} value={comment} onChange={(e) => setComment(e.target.value)} /></label>
          {err && <div className="st-err">{err}</div>}
        </div>
        <div className="modal-foot">
          <button className="btn" onClick={onClose}>{t('Cancel')}</button>
          <button className="btn primary" onClick={ok}>{t('OK')}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Bình luận: tới bình luận trước / sau ---------------- */
export function gotoComment(u: FUniver, dir: 1 | -1): boolean {
  const ws = u.getActiveWorkbook()?.getActiveSheet();
  if (!ws) return false;
  const list = ((ws as unknown as { getComments?: () => { getRange(): { getRow(): number; getColumn(): number } | null }[] }).getComments?.() ?? [])
    .map((c) => c.getRange()).filter((r): r is NonNullable<typeof r> => !!r)
    .map((r) => ({ r: r.getRow(), c: r.getColumn() }))
    .sort((a, b) => a.r - b.r || a.c - b.c);
  if (!list.length) return false;
  const cur = ws.getActiveRange();
  const cr = cur?.getRow() ?? 0, cc = cur?.getColumn() ?? 0;
  const after = (p: { r: number; c: number }) => p.r > cr || (p.r === cr && p.c > cc);
  const before = (p: { r: number; c: number }) => p.r < cr || (p.r === cr && p.c < cc);
  const hit = dir > 0 ? (list.find(after) ?? list[0]) : ([...list].reverse().find(before) ?? list[list.length - 1]);
  ws.getRange(hit.r, hit.c).activate();
  try { (ws as unknown as { scrollToCell?: (r: number, c: number) => void }).scrollToCell?.(hit.r, hit.c); } catch { /* bỏ qua */ }
  return true;
}
