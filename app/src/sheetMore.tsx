// Công cụ bảng tính đợt 2 (đối chiếu ONLYOFFICE): Định dạng thành Bảng, Dò tìm Mục tiêu, Biểu đồ (chèn dạng ảnh).
// Giao diện gọi từ sheetRibbon.tsx; phần lõi dùng lại cho công cụ AI (aiSheetMore.ts).
import { useEffect, useMemo, useState } from 'react';
import type { FUniver } from '@univerjs/presets';
import { t } from './i18n';
import { colName } from './sheetPageSetup';
import { boxA1, type Box } from './sheetTools';
import { CHART_TYPES, chartSvg, svgToPng, type ChartData } from '../slides/chart-svg.js';
import './sheetTools.css';

type FWorkbook = NonNullable<ReturnType<FUniver['getActiveWorkbook']>>;
type FWorksheet = ReturnType<FWorkbook['getActiveSheet']>;
type Cmd = { syncExecuteCommand(id: string, p: object): boolean };
const blank = (v: unknown) => v == null || v === '';

/** "B5" hoặc "$B$5" -> { r, c } (0-based); null nếu không hợp lệ */
export function parseCellRef(ref: string): { r: number; c: number } | null {
  const m = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})$/.exec(ref.trim());
  if (!m) return null;
  let c = 0;
  for (const ch of m[1].toUpperCase()) c = c * 26 + (ch.charCodeAt(0) - 64);
  return { r: +m[2] - 1, c: c - 1 };
}
/** "A1:D20" -> Box; nhận cả một ô đơn */
export function parseBox(ref: string): Box | null {
  const [a, b] = ref.trim().split(':');
  const p = parseCellRef(a ?? ''), q = b == null ? p : parseCellRef(b);
  if (!p || !q) return null;
  return { r0: Math.min(p.r, q.r), c0: Math.min(p.c, q.c), r1: Math.max(p.r, q.r), c1: Math.max(p.c, q.c) };
}

/* ---------------- Định dạng thành Bảng ---------------- */
export const TABLE_STYLES = [
  { k: 'green', label: 'Green', head: '#1b8976', band: '#e3f3ee', line: '#9fd0c2' },
  { k: 'blue', label: 'Blue', head: '#2f6fd0', band: '#e2ecfa', line: '#a9c4ec' },
  { k: 'orange', label: 'Orange', head: '#d9622b', band: '#fbe9df', line: '#f0b99c' },
  { k: 'purple', label: 'Purple', head: '#6d4fc4', band: '#ece7f8', line: '#c0b2e6' },
  { k: 'gold', label: 'Gold', head: '#b8860b', band: '#fbf3d9', line: '#e3cf8a' },
  { k: 'gray', label: 'Gray', head: '#4b5563', band: '#eef0f2', line: '#c3c8ce' },
] as const;
export type TableStyleKey = (typeof TABLE_STYLES)[number]['k'];

/** Tô kiểu bảng cho vùng: hàng tiêu đề đậm nền màu, các hàng xen kẽ màu nhạt, kẻ khung; bật bộ lọc nếu có tiêu đề */
export function formatAsTable(u: FUniver, ws: FWorksheet, box: Box, styleKey: string, opts: { header?: boolean; banded?: boolean; filter?: boolean } = {}): string {
  const st = TABLE_STYLES.find((x) => x.k === styleKey) ?? TABLE_STYLES[0];
  const header = opts.header !== false, banded = opts.banded !== false;
  const h = box.r1 - box.r0 + 1, w = box.c1 - box.c0 + 1;
  if (h * w > 200000) return t('The range is too large to format as a table.');
  const edge = { s: 1, cl: { rgb: st.line } };
  const value = Array.from({ length: h }, (_, i) => Array.from({ length: w }, () => {
    const s: Record<string, unknown> = { bd: { t: edge, b: edge, l: edge, r: edge } };
    if (header && i === 0) Object.assign(s, { bg: { rgb: st.head }, cl: { rgb: '#ffffff' }, bl: 1 });
    else if (banded) s.bg = { rgb: (i - (header ? 1 : 0)) % 2 === 1 ? st.band : '#ffffff' };
    return { s };
  }));
  const wb = u.getActiveWorkbook()!;
  (u as unknown as Cmd).syncExecuteCommand('sheet.command.set-range-values', { unitId: wb.getId(), subUnitId: ws.getSheetId(), range: { startRow: box.r0, endRow: box.r1, startColumn: box.c0, endColumn: box.c1 }, value });
  if (header && opts.filter !== false) {
    try {
      const sheet = ws as unknown as { getFilter(): unknown; getRange(r: number, c: number, h: number, w: number): { createFilter(): unknown } };
      if (!sheet.getFilter()) sheet.getRange(box.r0, box.c0, h, w).createFilter();
    } catch (e) { console.warn('table filter', e); }
  }
  return '';
}

export function FormatTableDialog({ api, box, styleKey, onClose, flash }: { api: () => FUniver | null; box: Box; styleKey: string; onClose: () => void; flash?: (m: string) => void }) {
  const u = api();
  const ws = u?.getActiveWorkbook()?.getActiveSheet();
  const [ref, setRef] = useState(boxA1(box));
  const [style, setStyle] = useState(styleKey);
  const [header, setHeader] = useState(true);
  const [banded, setBanded] = useState(true);
  const [filter, setFilter] = useState(true);
  const [err, setErr] = useState('');
  const ok = () => {
    const b = parseBox(ref);
    if (!u || !ws) return;
    if (!b) { setErr(t('Enter a range such as A1:D20.')); return; }
    const e = formatAsTable(u, ws, b, style, { header, banded, filter });
    if (e) { setErr(e); return; }
    onClose();
    flash?.(t('Formatted {ref} as a table', { ref: boxA1(b) }));
  };
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal st-dialog" style={{ width: 420 }} role="dialog" aria-label={t('Format as Table')} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
        <div className="modal-title">{t('Format as Table')}</div>
        <div className="modal-body st-body" style={{ minHeight: 0 }}>
          <label>{t('Where is the data for your table?')}<input type="text" autoFocus value={ref} onChange={(e) => { setRef(e.target.value); setErr(''); }} /></label>
          <div className="tbl-styles">
            {TABLE_STYLES.map((s) => (
              <button key={s.k} className={style === s.k ? 'on' : ''} title={t(s.label)} onClick={() => setStyle(s.k)}>
                <i style={{ background: s.head }} /><i style={{ background: '#fff' }} /><i style={{ background: s.band }} /><i style={{ background: '#fff' }} />
              </button>
            ))}
          </div>
          <label><input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} /> {t('My table has headers')}</label>
          <label><input type="checkbox" checked={banded} onChange={(e) => setBanded(e.target.checked)} /> {t('Banded rows')}</label>
          <label><input type="checkbox" checked={filter && header} disabled={!header} onChange={(e) => setFilter(e.target.checked)} /> {t('Filter buttons')}</label>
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

/* ---------------- Dò tìm Mục tiêu (Goal Seek) ---------------- */
export type GoalResult = { ok: boolean; value: number; result: number; iterations: number; error?: string };

/**
 * Tìm giá trị của ô `changeRef` để công thức ở ô `setRef` bằng `target` (phương pháp dây cung).
 * Các lần thử ghi tạm bằng mutation (không vào lịch sử hoàn tác); kết quả cuối ghi bằng một lệnh nên Ctrl+Z hoàn tác một bước.
 */
export async function goalSeek(u: FUniver, ws: FWorksheet, setRef: string, target: number, changeRef: string): Promise<GoalResult> {
  const fail = (error: string): GoalResult => ({ ok: false, value: NaN, result: NaN, iterations: 0, error });
  const sc = parseCellRef(setRef), cc = parseCellRef(changeRef);
  if (!sc || !cc) return fail(t('Enter single cells such as B5.'));
  if (!Number.isFinite(target)) return fail(t('The target value must be a number.'));
  const setCell = ws.getRange(sc.r, sc.c), chCell = ws.getRange(cc.r, cc.c);
  if (!setCell.getFormula()) return fail(t('The "Set cell" must contain a formula.'));
  if (chCell.getFormula()) return fail(t('The "By changing cell" must contain a value, not a formula.'));
  const orig = chCell.getValue();
  if (!blank(orig) && typeof orig !== 'number') return fail(t('The "By changing cell" must contain a number.'));
  const wb = u.getActiveWorkbook()!;
  const ids = { unitId: wb.getId(), subUnitId: ws.getSheetId() };
  const formula = (u as unknown as { getFormula(): { onCalculationResultApplied(ms?: number): Promise<void> } }).getFormula();
  const put = (v: unknown) => (u as unknown as Cmd).syncExecuteCommand('sheet.mutation.set-range-values', { ...ids, cellValue: { [cc.r]: { [cc.c]: { v } } } });
  const evalAt = async (x: number) => {
    put(x);
    await new Promise((r) => setTimeout(r, 0));
    try { await formula.onCalculationResultApplied(4000); } catch { /* hết thời gian chờ: đọc giá trị hiện có */ }
    const v = setCell.getValue();
    return typeof v === 'number' ? v - target : NaN;
  };
  const tol = 1e-7 * Math.max(1, Math.abs(target));
  let x0 = typeof orig === 'number' ? orig : 0, f0 = await evalAt(x0);
  let best = { x: x0, f: f0 }, it = 0;
  try {
    if (Number.isNaN(f0)) return fail(t('The "Set cell" does not return a number.'));
    let x1 = x0 !== 0 ? x0 * 1.01 + (Math.abs(x0) < 1e-6 ? 1e-3 : 0) : 1, f1 = await evalAt(x1);
    for (it = 1; it <= 60 && Math.abs(best.f) > tol; it++) {
      if (Number.isNaN(f1)) { x1 = (x0 + x1) / 2; f1 = await evalAt(x1); continue; }
      if (Math.abs(f1) < Math.abs(best.f)) best = { x: x1, f: f1 };
      if (Math.abs(f1) <= tol) break;
      const d = f1 - f0;
      // Hàm phẳng giữa hai điểm thử: nới rộng bước để tìm độ dốc
      const x2 = d === 0 ? x1 + (x1 - x0 || 1) * 2 : x1 - (f1 * (x1 - x0)) / d;
      if (!Number.isFinite(x2)) break;
      x0 = x1; f0 = f1; x1 = x2; f1 = await evalAt(x1);
    }
    if (!Number.isNaN(f1) && Math.abs(f1) < Math.abs(best.f)) best = { x: x1, f: f1 };
  } finally {
    put(blank(orig) ? null : orig);
  }
  const ok = Math.abs(best.f) <= Math.max(tol, 1e-6 * Math.max(1, Math.abs(target)));
  // Làm gọn số (vd 1999.9999999 -> 2000) nếu vẫn đạt mục tiêu
  let x = best.x;
  if (ok) {
    const r = Number(x.toPrecision(10));
    if (r !== x) x = r;
    (u as unknown as Cmd).syncExecuteCommand('sheet.command.set-range-values', { ...ids, range: { startRow: cc.r, endRow: cc.r, startColumn: cc.c, endColumn: cc.c }, value: { v: x } });
    try { await formula.onCalculationResultApplied(4000); } catch { /* bỏ qua */ }
  } else {
    await new Promise((r) => setTimeout(r, 0));
    try { await formula.onCalculationResultApplied(4000); } catch { /* bỏ qua */ }
  }
  const res = setCell.getValue();
  return { ok, value: x, result: typeof res === 'number' ? res : best.f + target, iterations: it };
}

export function GoalSeekDialog({ api, onClose, flash }: { api: () => FUniver | null; onClose: () => void; flash?: (m: string) => void }) {
  const u = api();
  const ws = u?.getActiveWorkbook()?.getActiveSheet();
  const a1 = (which: 'f' | 'v') => {
    const rg = ws?.getActiveRange();
    if (!rg) return '';
    const isF = !!rg.getFormula();
    return (which === 'f') === isF ? `${colName(rg.getColumn())}${rg.getRow() + 1}` : '';
  };
  const [setRef, setSetRef] = useState(() => a1('f'));
  const [target, setTarget] = useState('');
  const [chRef, setChRef] = useState(() => a1('v'));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const ok = async () => {
    if (!u || !ws || busy) return;
    const tv = Number(target.replace(/\s/g, '').replace(',', '.'));
    if (target.trim() === '' || !Number.isFinite(tv)) { setMsg({ ok: false, text: t('The target value must be a number.') }); return; }
    setBusy(true);
    setMsg(null);
    const r = await goalSeek(u, ws, setRef, tv, chRef);
    setBusy(false);
    if (r.error) { setMsg({ ok: false, text: r.error }); return; }
    if (r.ok) {
      const text = t('Found a solution: {cell} = {value} gives {result}.', { cell: chRef.toUpperCase(), value: String(r.value), result: String(r.result) });
      flash?.(text);
      onClose();
    } else setMsg({ ok: false, text: t('No solution found. The closest try was {value}; the cell was left unchanged.', { value: String(Number(r.value.toPrecision(8))) }) });
  };
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="modal st-dialog" style={{ width: 400 }} role="dialog" aria-label={t('Goal Seek')} onKeyDown={(e) => { if (e.key === 'Enter') void ok(); if (e.key === 'Escape' && !busy) onClose(); }}>
        <div className="modal-title">{t('Goal Seek')}</div>
        <div className="modal-body st-body" style={{ minHeight: 0 }}>
          <div>{t('Finds the input value that makes a formula return the result you want.')}</div>
          <label>{t('Set cell (formula):')}<input type="text" autoFocus placeholder="B5" value={setRef} onChange={(e) => setSetRef(e.target.value)} /></label>
          <label>{t('To value:')}<input type="text" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} /></label>
          <label>{t('By changing cell:')}<input type="text" placeholder="B2" value={chRef} onChange={(e) => setChRef(e.target.value)} /></label>
          {msg && <div className={msg.ok ? '' : 'st-err'}>{msg.text}</div>}
        </div>
        <div className="modal-foot">
          <button className="btn" disabled={busy} onClick={onClose}>{t('Cancel')}</button>
          <button className="btn primary" disabled={busy} onClick={() => void ok()}>{busy ? t('Calculating…') : t('OK')}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Biểu đồ (chèn dạng ảnh) ---------------- */
export type ChartKind = 'column' | 'bar' | 'line' | 'pie';
const isNumLike = (v: unknown) => typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)));

/** Đọc vùng dữ liệu thành dữ liệu biểu đồ: hàng đầu là tên chuỗi nếu toàn chữ, cột đầu là tên mục nếu là chữ */
export function chartDataFromRange(ws: FWorksheet, box: Box): ChartData {
  const vals = ws.getRange(box.r0, box.c0, box.r1 - box.r0 + 1, box.c1 - box.c0 + 1).getValues() as unknown[][];
  const w = vals[0]?.length ?? 0;
  if (!w) return { categories: [], series: [] };
  const hasCat = w > 1 && vals.slice(1).some((r) => !blank(r[0]) && !isNumLike(r[0]));
  const first = vals[0].slice(hasCat ? 1 : 0);
  const hasHead = vals.length > 1 && first.some((v) => !blank(v)) && first.every((v) => blank(v) || !isNumLike(v));
  const body = hasHead ? vals.slice(1) : vals;
  const c0 = hasCat ? 1 : 0;
  return {
    categories: body.map((r, i) => (hasCat ? String(r[0] ?? '') : String(i + 1))),
    series: Array.from({ length: w - c0 }, (_, k) => ({
      name: hasHead && !blank(vals[0][c0 + k]) ? String(vals[0][c0 + k]) : `${t('Series')} ${k + 1}`,
      values: body.map((r) => (isNumLike(r[c0 + k]) ? Number(r[c0 + k]) : 0)),
    })),
  };
}

const CHART_W = 560, CHART_H = 340;
/** Vẽ biểu đồ từ vùng dữ liệu và chèn vào trang tính dưới dạng ảnh, bên phải vùng dữ liệu */
export async function insertChart(ws: FWorksheet, box: Box, kind: ChartKind, title: string): Promise<string> {
  const data = chartDataFromRange(ws, box);
  if (!data.series?.length || !data.categories?.length || !data.series.some((s) => s.values.some((v) => v !== 0))) return t('Select a range that contains numbers to chart.');
  const png = await svgToPng(chartSvg({ ...data, type: kind, title }, { w: CHART_W, h: CHART_H, bg: '#ffffff' }), CHART_W, CHART_H, 2);
  type Img = { getId(): string; setSizeAsync(w: number, h: number): Promise<unknown> };
  const sheet = ws as unknown as { getImages(): Img[]; insertImage(src: string, col: number, row: number): Promise<unknown> };
  const before = new Set(sheet.getImages().map((x) => x.getId()));
  // Đặt bên phải toàn bộ vùng có dữ liệu để không che số liệu; biểu đồ sau xếp bên dưới biểu đồ trước
  const used = ws.getDataRange();
  const col = Math.max(box.c1, used.getColumn() + used.getWidth() - 1) + 2;
  const row = box.r0 + before.size * 18;
  await sheet.insertImage(png, Math.min(ws.getMaxColumns() - 1, col), Math.min(ws.getMaxRows() - 1, row));
  const im = sheet.getImages().find((x) => !before.has(x.getId()));
  if (im) await im.setSizeAsync(CHART_W, CHART_H);
  return '';
}

export function ChartDialog({ api, box, kind: initial, onClose, flash, onDone }: { api: () => FUniver | null; box: Box; kind: ChartKind; onClose: () => void; flash?: (m: string) => void; onDone?: () => void }) {
  const u = api();
  const ws = u?.getActiveWorkbook()?.getActiveSheet();
  const [ref, setRef] = useState(boxA1(box));
  const [kind, setKind] = useState<ChartKind>(initial);
  const [title, setTitle] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const b = parseBox(ref);
  const svg = useMemo(() => (ws && b ? chartSvg({ ...chartDataFromRange(ws, b), type: kind, title }, { w: 440, h: 260, bg: '#ffffff' }) : ''), [ref, kind, title]);
  useEffect(() => setErr(''), [ref, kind]);
  const ok = async () => {
    if (!ws || busy) return;
    if (!b) { setErr(t('Enter a range such as A1:D20.')); return; }
    setBusy(true);
    try {
      const e = await insertChart(ws, b, kind, title.trim());
      if (e) { setErr(e); return; }
      onDone?.();
      onClose();
      flash?.(t('Chart inserted as a picture. Insert it again after the data changes.'));
    } catch (e) { setErr(String(e)); } finally { setBusy(false); }
  };
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal st-dialog" style={{ width: 500 }} role="dialog" aria-label={t('Insert Chart')} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
        <div className="modal-title">{t('Insert Chart')}</div>
        <div className="modal-body st-body" style={{ minHeight: 0 }}>
          <div className="st-row">
            {CHART_TYPES.map((c) => <button key={c.id} className={'btn' + (kind === c.id ? ' primary' : '')} onClick={() => setKind(c.id)}>{t(CHART_LABEL[c.id])}</button>)}
          </div>
          <label>{t('Data range:')}<input type="text" value={ref} onChange={(e) => setRef(e.target.value)} /></label>
          <label>{t('Chart title:')}<input type="text" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
          <div className="chart-preview" dangerouslySetInnerHTML={{ __html: svg }} />
          <div className="mi-note">{t('The chart is placed on the sheet as a picture: it is saved in the .xlsx and printed, but it does not update when the data changes.')}</div>
          {err && <div className="st-err">{err}</div>}
        </div>
        <div className="modal-foot">
          <button className="btn" onClick={onClose}>{t('Cancel')}</button>
          <button className="btn primary" disabled={busy} onClick={() => void ok()}>{t('Insert')}</button>
        </div>
      </div>
    </div>
  );
}
export const CHART_LABEL: Record<ChartKind, string> = { column: 'Column chart', bar: 'Bar chart', line: 'Line chart', pie: 'Pie chart' };
