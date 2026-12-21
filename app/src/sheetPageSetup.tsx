// Thiết lập Trang cho bảng tính (giống hộp thoại Page Setup của Excel / Thiết lập trang của ONLYOFFICE):
// thẻ Trang (hướng, co giãn, khổ giấy), Lề (cm, căn giữa trang), Trang tính (vùng in, in tiêu đề, đường lưới, tiêu đề hàng/cột).
// Mọi thiết lập được ghi vào tệp .xlsx (xlsxExtras.ts) nên In / xuất PDF / mở bằng Excel đều đúng.
import { useState } from 'react';
import type { FUniver } from '@univerjs/presets';
import { t } from './i18n';
import type { PageMargins, PageSetup } from './xlsxExtras';
import './sheetTools.css';

export const MARGIN_PRESETS: { k: string; label: string; m: PageMargins }[] = [
  { k: 'normal', label: 'Normal_margin', m: { t: 0.75, b: 0.75, l: 0.7, r: 0.7, h: 0.3, f: 0.3 } },
  { k: 'wide', label: 'Wide', m: { t: 1, b: 1, l: 1, r: 1, h: 0.5, f: 0.5 } },
  { k: 'narrow', label: 'Narrow', m: { t: 0.75, b: 0.75, l: 0.25, r: 0.25, h: 0.3, f: 0.3 } },
];
export const DEFAULT_MARGINS = MARGIN_PRESETS[0].m;
/** Khổ giấy: mã paperSize của OOXML, kích thước (cm, chiều dọc) */
export const PAPER_SIZES: { code: number; label: string; w: number; h: number }[] = [
  { code: 9, label: 'A4', w: 21, h: 29.7 },
  { code: 8, label: 'A3', w: 29.7, h: 42 },
  { code: 11, label: 'A5', w: 14.8, h: 21 },
  { code: 12, label: 'B4 (JIS)', w: 25.7, h: 36.4 },
  { code: 13, label: 'B5 (JIS)', w: 18.2, h: 25.7 },
  { code: 1, label: 'Letter', w: 21.59, h: 27.94 },
  { code: 5, label: 'Legal', w: 21.59, h: 35.56 },
  { code: 3, label: 'Tabloid', w: 27.94, h: 43.18 },
  { code: 7, label: 'Executive', w: 18.41, h: 26.67 },
];
export const paperOf = (code?: number) => PAPER_SIZES.find((p) => p.code === (code ?? 9)) ?? PAPER_SIZES[0];
export const cmText = (v: number) => `${(Math.round(v * 100) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })} cm`;
export const marginsOf = (p: PageSetup): PageMargins => p.margins ?? DEFAULT_MARGINS;
export const sameMargins = (a: PageMargins, b: PageMargins) => (['t', 'b', 'l', 'r', 'h', 'f'] as const).every((k) => Math.abs(a[k] - b[k]) < 0.005);

/** Co giãn khi in: số trang ngang × dọc (0 = tự động), hoặc tỉ lệ % khi không co cho vừa trang */
export function scaleOf(p: PageSetup): { w: number; h: number; scale: number } {
  const fit = p.fit ?? (p.fitWidth ? 'cols' : 'none');
  const [w, h] = fit === 'sheet' ? [1, 1] : fit === 'cols' ? [1, 0] : fit === 'rows' ? [0, 1] : fit === 'custom' ? [p.fitW ?? 1, p.fitH ?? 1] : [0, 0];
  return { w, h, scale: p.scale ?? 100 };
}
/** Đặt co giãn: w, h = số trang (0 = tự động); cả hai tự động thì in theo tỉ lệ scale */
export function withScale(p: PageSetup, w: number, h: number, scale?: number): PageSetup {
  const v: PageSetup = { ...p, fitWidth: undefined, fitW: undefined, fitH: undefined };
  if (!w && !h) { v.fit = 'none'; v.scale = scale && scale !== 100 ? scale : undefined; return v; }
  v.scale = undefined;
  v.fit = w === 1 && h === 1 ? 'sheet' : w === 1 && !h ? 'cols' : !w && h === 1 ? 'rows' : 'custom';
  if (v.fit === 'custom') { v.fitW = w; v.fitH = h; }
  return v;
}
/** In theo đúng thiết lập của trang tính: chọn "Như thiết lập của từng trang tính" ở trang In */
export function keepSheetScaling() {
  try {
    const o = JSON.parse(localStorage.getItem('gl.sheetPrint') || '{}');
    localStorage.setItem('gl.sheetPrint', JSON.stringify({ ...o, fit: 'keep' }));
  } catch { /* bỏ qua */ }
}

export const colName = (c: number) => { let s = ''; for (c++; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + ((c - 1) % 26)) + s; return s; };
/** Vùng đang chọn dưới dạng A1, hàng "2:5", cột "B:D" */
export function selectionRefs(u: FUniver | null) {
  const rg = u?.getActiveWorkbook()?.getActiveSheet()?.getActiveRange();
  if (!rg) return { area: '', rows: '', cols: '', row: 0, col: 0 };
  const r0 = rg.getRow(), c0 = rg.getColumn(), r1 = r0 + rg.getHeight() - 1, c1 = c0 + rg.getWidth() - 1;
  const area = r0 === r1 && c0 === c1 ? `${colName(c0)}${r0 + 1}` : `${colName(c0)}${r0 + 1}:${colName(c1)}${r1 + 1}`;
  return { area, rows: `${r0 + 1}:${r1 + 1}`, cols: `${colName(c0)}:${colName(c1)}`, row: r0, col: c0 };
}

/** Chuẩn hoá ô nhập (bỏ $, khoảng trắng, chữ hoa); trả về null nếu sai */
export function normArea(s: string): string | null {
  const parts = s.replace(/[$\s]/g, '').toUpperCase().split(/[,;]/).filter(Boolean);
  const ok = /^([A-Z]{1,3}[1-9]\d*(:[A-Z]{1,3}[1-9]\d*)?|[A-Z]{1,3}:[A-Z]{1,3}|[1-9]\d*:[1-9]\d*)$/;
  return parts.length && parts.every((p) => ok.test(p)) ? parts.join(',') : null;
}
export function normRows(s: string): string | null {
  const v = s.replace(/[$\s]/g, '');
  if (!v) return '';
  const m = /^(\d+)(?::(\d+))?$/.exec(v);
  if (!m || +m[1] < 1 || (m[2] && +m[2] < +m[1])) return null;
  return `${m[1]}:${m[2] ?? m[1]}`;
}
export function normCols(s: string): string | null {
  const v = s.replace(/[$\s]/g, '').toUpperCase();
  if (!v) return '';
  const m = /^([A-Z]{1,3})(?::([A-Z]{1,3}))?$/.exec(v);
  return m ? `${m[1]}:${m[2] ?? m[1]}` : null;
}

export type PageSetupTab = 'page' | 'margins' | 'sheet';

/** Hộp thoại Thiết lập Trang (một trang tính) */
export function PageSetupDialog({ value, tab: tab0 = 'page', sheetName, api, onOk, onCancel, onHeaderFooter }: {
  value: PageSetup; tab?: PageSetupTab; sheetName: string; api: () => FUniver | null;
  onOk: (v: PageSetup) => void; onCancel: () => void; onHeaderFooter?: () => void;
}) {
  const [v, setV] = useState<PageSetup>(() => JSON.parse(JSON.stringify(value)));
  const [tab, setTab] = useState<PageSetupTab>(tab0);
  const sc0 = scaleOf(value);
  const [fitMode, setFitMode] = useState(sc0.w > 0 || sc0.h > 0);
  const [fw, setFw] = useState(String(sc0.w || 1)), [fh, setFh] = useState(String(sc0.h || ''));
  const [pct, setPct] = useState(String(sc0.scale));
  const m0 = marginsOf(value);
  const [mg, setMg] = useState<Record<keyof PageMargins, string>>(() => Object.fromEntries((Object.keys(m0) as (keyof PageMargins)[]).map((k) => [k, String(Math.round(m0[k] * 254) / 100)])) as Record<keyof PageMargins, string>);
  const [area, setArea] = useState(value.printArea ?? '');
  const [rows, setRows] = useState(value.titleRows ?? '');
  const [cols, setCols] = useState(value.titleCols ?? '');
  const [err, setErr] = useState('');
  const paper = paperOf(v.paper);

  const ok = () => {
    let out: PageSetup = { ...v };
    // Co giãn
    if (fitMode) {
      const w = Math.max(0, Math.min(99, Math.round(+fw || 0))), h = Math.max(0, Math.min(99, Math.round(+fh || 0)));
      out = withScale(out, w || (h ? 0 : 1), h);
    } else {
      const p = Math.round(+pct);
      if (!(p >= 10 && p <= 400)) { setTab('page'); setErr(t('Scale must be between 10% and 400%.')); return; }
      out = withScale(out, 0, 0, p);
    }
    // Lề (cm -> inch)
    const m = {} as PageMargins;
    for (const k of Object.keys(mg) as (keyof PageMargins)[]) {
      const cm = parseFloat(mg[k].replace(',', '.'));
      if (!(cm >= 0 && cm <= 25)) { setTab('margins'); setErr(t('Margins must be between 0 and 25 cm.')); return; }
      m[k] = Math.round((cm / 2.54) * 1000) / 1000;
    }
    out.margins = sameMargins(m, DEFAULT_MARGINS) ? undefined : m;
    // Vùng in, in tiêu đề
    const a = area.trim() ? normArea(area) : '';
    if (a == null) { setTab('sheet'); setErr(t('Print area must be a cell range such as A1:F40.')); return; }
    const r = normRows(rows), c = normCols(cols);
    if (r == null) { setTab('sheet'); setErr(t('Rows to repeat must look like 1:2.')); return; }
    if (c == null) { setTab('sheet'); setErr(t('Columns to repeat must look like A:B.')); return; }
    out.printArea = a || undefined; out.titleRows = r || undefined; out.titleCols = c || undefined;
    onOk(out);
  };
  const sel = () => selectionRefs(api());
  const tabBtn = (k: PageSetupTab, label: string) => <button className={tab === k ? 'on' : ''} onClick={() => { setTab(k); setErr(''); }}>{label}</button>;
  // Hình xem trước trang với lề
  const pw = v.landscape ? paper.h : paper.w, ph = v.landscape ? paper.w : paper.h;
  const k = 120 / Math.max(pw, ph);
  const cmOf = (key: keyof PageMargins) => Math.max(0, parseFloat(mg[key].replace(',', '.')) || 0);
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="modal ps-dialog" role="dialog" aria-label={t('Page Setup')} onKeyDown={(e) => { if (e.key === 'Escape') onCancel(); if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') ok(); }}>
        <div className="modal-title">{t('Page Setup')} — {sheetName}</div>
        <div className="dlg-tabs ps-tabs">
          {tabBtn('page', t('Page'))}
          {tabBtn('margins', t('Margins'))}
          {tabBtn('sheet', t('Sheet'))}
        </div>
        <div className="modal-body ps-body">
          {tab === 'page' && <>
            <fieldset><legend>{t('Orientation')}</legend>
              <label><input type="radio" checked={!v.landscape} onChange={() => setV({ ...v, landscape: false })} /> {t('Portrait')}</label>
              <label><input type="radio" checked={!!v.landscape} onChange={() => setV({ ...v, landscape: true })} /> {t('Landscape')}</label>
            </fieldset>
            <fieldset><legend>{t('Scaling')}</legend>
              <label><input type="radio" checked={!fitMode} onChange={() => setFitMode(false)} /> {t('Adjust to')}
                <input className="ps-num" type="number" min={10} max={400} value={pct} disabled={fitMode} onChange={(e) => setPct(e.target.value)} /> {t('% normal size')}</label>
              <label><input type="radio" checked={fitMode} onChange={() => setFitMode(true)} /> {t('Fit to')}
                <input className="ps-num" type="number" min={0} max={99} value={fw} disabled={!fitMode} onChange={(e) => setFw(e.target.value)} /> {t('page(s) wide by')}
                <input className="ps-num" type="number" min={0} max={99} value={fh} placeholder={t('Auto')} disabled={!fitMode} onChange={(e) => setFh(e.target.value)} /> {t('tall')}</label>
              <div className="muted small">{t('Leave a box empty (or 0) to let the pages run as long as needed in that direction.')}</div>
            </fieldset>
            <fieldset><legend>{t('Paper size')}</legend>
              <select value={paper.code} onChange={(e) => setV({ ...v, paper: +e.target.value === 9 ? undefined : +e.target.value })}>
                {PAPER_SIZES.map((p) => <option key={p.code} value={p.code}>{p.label} ({cmText(p.w)} × {cmText(p.h)})</option>)}
              </select>
            </fieldset>
          </>}
          {tab === 'margins' && <div className="ps-margins">
            <div className="ps-mgrid">
              {([['t', 'Top'], ['h', 'Header'], ['l', 'Left'], ['r', 'Right'], ['b', 'Bottom'], ['f', 'Footer']] as const).map(([key, label]) => (
                <label key={key}>{t(label)} (cm)<input type="number" step={0.1} min={0} max={25} value={mg[key]} onChange={(e) => setMg({ ...mg, [key]: e.target.value })} /></label>
              ))}
              <div className="ps-presets">
                {MARGIN_PRESETS.map((p) => <button key={p.k} className="btn" onClick={() => setMg(Object.fromEntries((Object.keys(p.m) as (keyof PageMargins)[]).map((kk) => [kk, String(Math.round(p.m[kk] * 254) / 100)])) as Record<keyof PageMargins, string>)}>{t(p.label)}</button>)}
              </div>
            </div>
            <div className="ps-preview" style={{ width: pw * k, height: ph * k }}>
              <div className="ps-area" style={{ left: cmOf('l') * k, right: cmOf('r') * k, top: cmOf('t') * k, bottom: cmOf('b') * k }} />
            </div>
            <fieldset className="ps-center"><legend>{t('Center on page')}</legend>
              <label><input type="checkbox" checked={!!v.centerH} onChange={(e) => setV({ ...v, centerH: e.target.checked || undefined })} /> {t('Horizontally')}</label>
              <label><input type="checkbox" checked={!!v.centerV} onChange={(e) => setV({ ...v, centerV: e.target.checked || undefined })} /> {t('Vertically')}</label>
            </fieldset>
          </div>}
          {tab === 'sheet' && <>
            <label className="ps-ref">{t('Print area:')}
              <input value={area} placeholder={t('Whole sheet')} onChange={(e) => setArea(e.target.value)} />
              <button className="btn" title={t('Use the selected cells')} onClick={() => setArea(sel().area)}>{t('Selection')}</button>
            </label>
            <fieldset><legend>{t('Print titles')}</legend>
              <label className="ps-ref">{t('Rows to repeat at top:')}
                <input value={rows} placeholder="1:1" onChange={(e) => setRows(e.target.value)} />
                <button className="btn" title={t('Use the selected rows')} onClick={() => setRows(sel().rows)}>{t('Selection')}</button>
              </label>
              <label className="ps-ref">{t('Columns to repeat at left:')}
                <input value={cols} placeholder="A:A" onChange={(e) => setCols(e.target.value)} />
                <button className="btn" title={t('Use the selected columns')} onClick={() => setCols(sel().cols)}>{t('Selection')}</button>
              </label>
            </fieldset>
            <fieldset><legend>{t('Print')}</legend>
              <label><input type="checkbox" checked={!!v.gridlines} onChange={(e) => setV({ ...v, gridlines: e.target.checked || undefined })} /> {t('Gridlines')}</label>
              <label><input type="checkbox" checked={!!v.headings} onChange={(e) => setV({ ...v, headings: e.target.checked || undefined })} /> {t('Row and column headings')}</label>
            </fieldset>
          </>}
          {err && <div className="ps-err">{err}</div>}
        </div>
        <div className="modal-foot">
          {onHeaderFooter && <button className="btn" onClick={onHeaderFooter}>{t('Header & Footer')}…</button>}
          <span className="spacer" />
          <button className="btn" onClick={onCancel}>{t('Cancel')}</button>
          <button className="btn primary" onClick={ok}>{t('OK')}</button>
        </div>
      </div>
    </div>
  );
}
