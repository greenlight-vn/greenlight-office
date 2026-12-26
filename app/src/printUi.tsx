// Bảng cài đặt In kiểu Word (dùng chung cho Văn bản, Bảng tính, PDF):
// máy in + trạng thái, phạm vi trang, in hai mặt, xếp bộ, hướng giấy, khổ giấy, lề, số trang mỗi tờ.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { t } from './i18n';
import { IS_LINUX } from './update';
import {
  CAN_NATIVE_PDF, PAPER_SIZES, PRINT_MARGINS, findNetworkPrinters, getChosenPrinter, listPrinters, parseRanges, printerProperties,
  setChosenPrinter, setDefaultPrinter, type MarginKey, type Orient, type PaperKey, type PrintJob, type Printer,
} from './print';

/* ---------- Biểu tượng nhỏ cho từng ô chọn ---------- */
const S = (p: { children: ReactNode }) => <svg width="30" height="34" viewBox="0 0 30 34" fill="none" stroke="#555" strokeWidth="1.2" aria-hidden="true">{p.children}</svg>;
const ICONS: Record<string, ReactNode> = {
  all: <S><path d="M8 4h11l5 5v21H8z" fill="#fff" /><path d="M5 7v26h16" /><path d="M11 12h9M11 16h9M11 20h9M11 24h6" stroke="#3a6fc4" /></S>,
  current: <S><path d="M7 4h12l5 5v21H7z" fill="#fff" /><path d="M10 12h10M10 16h10M10 20h10" stroke="#3a6fc4" /><path d="M7 15l-4 0" stroke="#c0392b" strokeWidth="2" /></S>,
  custom: <S><path d="M7 4h12l5 5v21H7z" fill="#fff" /><path d="M10 13h11M10 17h11" stroke="#3a6fc4" /><path d="M11 23l3 3 6-7" stroke="#2e8b57" strokeWidth="1.8" /></S>,
  one: <S><path d="M7 4h12l5 5v21H7z" fill="#fff" /><path d="M10 12h10M10 16h10M10 20h7" stroke="#3a6fc4" /></S>,
  long: <S><path d="M5 5h10v22H5zM15 7l10 2v22l-10-2z" fill="#fff" /><path d="M7 10h6M7 14h6M17 12h6M17 16h6" stroke="#3a6fc4" /><path d="M20 31c-3 2-8 2-10-1" /></S>,
  short: <S><path d="M5 3h20v13H5zM5 18h20v13H5z" fill="#fff" /><path d="M8 7h14M8 10h14M8 22h14M8 25h14" stroke="#3a6fc4" /><path d="M27 10c2 4 2 10 0 14" /></S>,
  collate: <S><path d="M3 8h9v14H3zM15 8h9v14h-9z" fill="#fff" /><text x="5" y="30" fontSize="7" fill="#555" stroke="none">1,2,3</text></S>,
  uncollate: <S><path d="M3 8h9v14H3zM15 8h9v14h-9z" fill="#fff" /><text x="4" y="30" fontSize="7" fill="#555" stroke="none">1,1,1</text></S>,
  portrait: <S><path d="M8 4h11l5 5v21H8z" fill="#fff" /></S>,
  landscape: <S><path d="M3 9h19l5 5v12H3z" fill="#fff" /></S>,
  auto: <S><path d="M6 4h10l4 4v16H6z" fill="#fff" /><path d="M12 18h15v12H12z" fill="#fff" /></S>,
  paper: <S><path d="M8 4h14v26H8z" fill="#fff" /><path d="M8 4h14v26H8z" strokeDasharray="0" /></S>,
  margins: <S><path d="M6 4h18v26H6z" fill="#fff" /><path d="M10 4v26M20 4v26M6 8h18M6 26h18" stroke="#3a6fc4" strokeDasharray="2 1.5" /><path d="M13 14l2-3 2 3h-4z" fill="#e67e22" stroke="none" /></S>,
  pps: <S><path d="M6 4h18v26H6z" fill="#fff" /><path d="M9 7h12v20H9z" /><path d="M11 10h8M11 13h8M11 16h8M11 19h8M11 22h5" stroke="#3a6fc4" /></S>,
  pps2: <S><path d="M6 4h18v26H6z" fill="#fff" /><path d="M8 6h14v10H8zM8 18h14v10H8z" /></S>,
  pps4: <S><path d="M6 4h18v26H6z" fill="#fff" /><path d="M8 6h6v10H8zM16 6h6v10h-6zM8 18h6v10H8zM16 18h6v10h-6z" /></S>,
  scale: <S><path d="M6 4h18v26H6z" fill="#fff" /><path d="M9 9h12v16H9z" stroke="#3a6fc4" /><path d="M21 9l3-3M9 25l-3 3" /></S>,
};
const printerIcon = (status?: string) => (
  <svg width="34" height="30" viewBox="0 0 34 30" aria-hidden="true">
    <rect x="3" y="9" width="26" height="13" rx="2" fill="#5d6d7e" /><rect x="8" y="3" width="16" height="7" fill="#fff" stroke="#5d6d7e" />
    <rect x="8" y="17" width="16" height="9" fill="#fff" stroke="#5d6d7e" />
    {status && <circle cx="27" cy="23" r="6" fill={status === 'ready' || status === 'busy' ? '#2e8b57' : '#c0392b'} stroke="#fff" strokeWidth="1.5" />}
    {status && (status === 'ready' || status === 'busy' ? <path d="M24.5 23l2 2 3.5-4" stroke="#fff" strokeWidth="1.6" fill="none" /> : <path d="M27 20v3.5M27 25.5v.5" stroke="#fff" strokeWidth="1.8" />)}
  </svg>
);
const STATUS: Record<string, string> = { ready: 'Ready', offline: 'Offline', busy: 'Printing', error: 'Error', paper: 'Out of paper or paper jam' };

/* ---------- Ô chọn có danh sách xổ xuống ---------- */
export interface CardOpt<V> { v: V; title: string; sub?: string; icon?: ReactNode }
export function PrintCard<V extends string | number>({ value, opts, onChange, icon, title, sub, disabled }: {
  value: V; opts: CardOpt<V>[]; onChange: (v: V) => void; icon?: ReactNode; title?: string; sub?: string; disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', off); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  const cur = opts.find((o) => o.v === value) ?? opts[0];
  return (
    <div className="pcard-wrap" ref={box}>
      <button type="button" className={`pcard${open ? ' open' : ''}`} disabled={disabled} onClick={() => setOpen(!open)} aria-haspopup="listbox" aria-expanded={open}>
        <span className="pcard-ic">{icon ?? cur?.icon}</span>
        <span className="pcard-txt"><b>{title ?? cur?.title}</b>{(sub ?? cur?.sub) && <small>{sub ?? cur?.sub}</small>}</span>
        <span className="pcard-arrow">⌄</span>
      </button>
      {open && (
        <div className="pcard-menu" role="listbox">
          {opts.map((o) => (
            <button type="button" key={String(o.v)} role="option" aria-selected={o.v === value} className={o.v === value ? 'on' : ''}
              onClick={() => { onChange(o.v); setOpen(false); }}>
              <span className="pcard-ic">{o.icon}</span>
              <span className="pcard-txt"><b>{o.title}</b>{o.sub && <small>{o.sub}</small>}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- Trạng thái cài đặt in (nhớ giữa các lần) ---------- */
export interface PrintSetup {
  range: 'all' | 'current' | 'custom'; pages: string;
  duplex: PrintJob['duplex']; collate: boolean; orient: Orient; paper: PaperKey; margin: MarginKey; perSheet: number;
}
const DEFAULTS: PrintSetup = { range: 'all', pages: '', duplex: 'one', collate: true, orient: 'auto', paper: 'doc', margin: 'none', perSheet: 1 };
export function usePrintSetup() {
  const [s, setS] = useState<PrintSetup>(() => {
    try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('gl.printSetup') || '{}'), range: 'all', pages: '' }; } catch { return DEFAULTS; }
  });
  const set = (o: Partial<PrintSetup>) => setS((p) => {
    const v = { ...p, ...o };
    const { range: _r, pages: _p, ...keep } = v; void _r; void _p;
    localStorage.setItem('gl.printSetup', JSON.stringify(keep));
    return v;
  });
  return [s, set] as const;
}
/** Các trang sẽ in theo phạm vi đã chọn (null = tất cả). 'bad' = cú pháp sai */
export function chosenPages(s: PrintSetup, total: number, current?: number): number[] | null | 'bad' {
  if (s.range === 'current') return current ? [Math.min(current, total)] : null;
  if (s.range === 'custom' || s.pages.trim()) return s.pages.trim() ? parseRanges(s.pages, total) ?? 'bad' : null;
  return null;
}

/* ---------- Máy in ---------- */
export function usePrinters() {
  const [list, setList] = useState<Printer[] | null>(null);
  const [printer, setPrinter] = useState(getChosenPrinter);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const load = async () => {
    try {
      const l = await listPrinters();
      setList(l);
      setPrinter((p) => (l.some((x) => x.name === p) ? p : l.find((x) => x.isDefault)?.name ?? l[0]?.name ?? ''));
    } catch (e) {
      const m = (e as Error).message;
      setErr(m === 'Timeout' ? t(IS_LINUX ? 'The system took too long to list the printers. Press ⟳ to try again, or use the system print dialog.' : 'Windows took too long to list the printers. Press ⟳ to try again, or use the system print dialog.') : m);
      setList([]);
    }
  };
  useEffect(() => { if (CAN_NATIVE_PDF) load(); }, []);
  const choose = (n: string) => { setPrinter(n); setChosenPrinter(n); };
  const act = async (k: string, fn: () => Promise<unknown>) => { setBusy(k); setErr(''); try { await fn(); } catch (e) { setErr((e as Error).message); } finally { setBusy(''); } };
  return { list, printer, choose, busy, err, setErr, act, load, cur: list?.find((x) => x.name === printer) };
}
export type PrintersState = ReturnType<typeof usePrinters>;

/** Khối "Máy in": ô chọn máy in có trạng thái, liên kết Thuộc tính máy in, đặt mặc định, tìm máy in mạng */
export function PrinterSection({ pr, onSystem }: { pr: PrintersState; /** Mở hộp thoại in của hệ thống (Windows) */ onSystem?: () => void }) {
  if (!CAN_NATIVE_PDF) return <p className="muted">{t('Print uses your browser print dialog with the exact page layout.')}</p>;
  const { list, printer, cur, busy, act, load } = pr;
  const stat = (p?: Printer) => (p ? t(STATUS[p.status || 'ready'] ?? 'Ready') + (p.isDefault ? ` · ${t('default')}` : '') + (p.network ? ` · ${t('network')}` : '') : '');
  return (
    <>
      <PrintCard value={printer} onChange={pr.choose} disabled={!list?.length}
        icon={printerIcon(cur?.status || (cur ? 'ready' : undefined))}
        title={list === null ? t('Loading…') : !list.length ? t('No printer installed') : printer} sub={stat(cur)}
        opts={(list ?? []).map((p) => ({ v: p.name, title: p.name, sub: stat(p), icon: printerIcon(p.status || 'ready') }))} />
      <div className="pcard-links">
        <button className="link" disabled={!cur || !!busy} onClick={() => act('props', () => printerProperties(printer))}>{t('Printer Properties')}</button>
      </div>
      <div className="printer-acts">
        <button className="btn" disabled={!!busy || !cur || cur.isDefault} onClick={() => act('def', async () => { await setDefaultPrinter(printer); await load(); })}>{t('Set as Default')}</button>
        <button className="btn" disabled={!!busy} onClick={() => act('find', async () => { await findNetworkPrinters(); await load(); })}>{busy === 'find' ? t('Searching…') : t('Find Network Printers')}</button>
        <button className="btn" disabled={!!busy} title={t('Refresh')} onClick={() => act('load', load)}>⟳</button>
      </div>
      {onSystem && <div className="pcard-links"><button className="link" disabled={!!busy} onClick={onSystem}>{t('Print using system dialog…')}</button></div>}
      {busy === 'find' && <p className="muted">{t(IS_LINUX ? 'Add a printer in the printer settings window, then close it.' : 'Windows is searching your network. Choose a printer in the Add Printer window, then close it.')}</p>}
    </>
  );
}

/** Các ô Cài đặt (phạm vi, hai mặt, xếp bộ, hướng, khổ giấy, lề, số trang mỗi tờ) */
export function SettingsSection({ s, set, total, current, docSize, extra, noOrient, noPaper, pr }: {
  s: PrintSetup; set: (o: Partial<PrintSetup>) => void; total: number; current?: number;
  /** Khổ giấy của tài liệu (cm) */ docSize?: { w: number; h: number };
  /** Ô riêng của từng loại tài liệu (vd. co giãn trang tính) */ extra?: ReactNode;
  noOrient?: boolean; noPaper?: boolean; pr: PrintersState;
}) {
  const sel = chosenPages(s, total, current);
  const cm = (v: number) => v.toFixed(2).replace(/\.?0+$/, '').replace('.', ',');
  const native = CAN_NATIVE_PDF && !!pr.printer;
  const canDuplex = pr.cur?.duplex !== false;
  return (
    <>
      <PrintCard value={s.range} onChange={(range) => set({ range, ...(range !== 'custom' ? { pages: '' } : {}) })} opts={[
        { v: 'all', title: t('Print All Pages'), sub: t('The whole thing'), icon: ICONS.all },
        ...(current ? [{ v: 'current' as const, title: t('Print Current Page'), sub: t('Just this page ({n})', { n: current }), icon: ICONS.current }] : []),
        { v: 'custom', title: t('Custom Print'), sub: t('Type specific pages, sections or ranges'), icon: ICONS.custom },
      ]} />
      <label className="pcard-pages">
        <span>{t('Pages:')}</span>
        <input value={s.pages} placeholder={t('e.g. 1-3, 5')} onChange={(e) => set({ pages: e.target.value, range: e.target.value.trim() ? 'custom' : 'all' })} />
        <span className="pcard-info" title={t('Type page numbers and/or page ranges separated by commas, e.g. 1, 3, 5-12')}>i</span>
      </label>
      {sel === 'bad' && <p className="status bad">{t('Page range is not valid.')}</p>}
      {sel && sel !== 'bad' && <p className="muted">{t('{n} of {total} pages will be printed', { n: sel.length, total })}</p>}
      {native && <>
        <PrintCard value={canDuplex ? s.duplex : 'one'} onChange={(duplex) => set({ duplex })} opts={[
          { v: 'one', title: t('Print One Sided'), sub: t('Only print on one side of the page'), icon: ICONS.one },
          ...(canDuplex ? [
            { v: 'long' as const, title: t('Print on Both Sides'), sub: t('Flip pages on long edge'), icon: ICONS.long },
            { v: 'short' as const, title: t('Print on Both Sides'), sub: t('Flip pages on short edge'), icon: ICONS.short },
          ] : []),
        ]} />
        <PrintCard value={s.collate ? 'c' : 'u'} onChange={(v) => set({ collate: v === 'c' })} opts={[
          { v: 'c', title: t('Collated'), sub: '1,2,3    1,2,3    1,2,3', icon: ICONS.collate },
          { v: 'u', title: t('Uncollated'), sub: '1,1,1    2,2,2    3,3,3', icon: ICONS.uncollate },
        ]} />
      </>}
      {!noOrient && <PrintCard value={s.orient} onChange={(orient) => set({ orient })} opts={[
        { v: 'auto', title: t('As in Document'), sub: t('Keep each page as it is'), icon: ICONS.auto },
        { v: 'portrait', title: t('Portrait Orientation'), icon: ICONS.portrait },
        { v: 'landscape', title: t('Landscape Orientation'), icon: ICONS.landscape },
      ]} />}
      {!noPaper && <PrintCard value={s.paper} onChange={(paper) => set({ paper })} opts={[
        { v: 'doc' as PaperKey, title: t('Document paper size'), sub: docSize ? `${cm(docSize.w)} cm x ${cm(docSize.h)} cm` : undefined, icon: ICONS.paper },
        ...(Object.keys(PAPER_SIZES) as (keyof typeof PAPER_SIZES)[]).map((k) => ({ v: k as PaperKey, title: PAPER_SIZES[k].label, sub: `${cm(PAPER_SIZES[k].w)} cm x ${cm(PAPER_SIZES[k].h)} cm`, icon: ICONS.paper })),
      ]} />}
      <PrintCard value={s.margin} onChange={(margin) => set({ margin })} opts={(Object.keys(PRINT_MARGINS) as MarginKey[]).map((k) => ({
        v: k, icon: ICONS.margins,
        title: t(k === 'none' ? 'Document Margins' : k === 'narrow' ? 'Narrow Margins' : k === 'normal' ? 'Normal Margins' : 'Wide Margins'),
        sub: k === 'none' ? t('No extra margin when printing') : t('Add {v} cm on every side', { v: cm(PRINT_MARGINS[k]) }),
      }))} />
      {extra}
      {native && <PrintCard value={s.perSheet} onChange={(perSheet) => set({ perSheet })} opts={[1, 2, 4, 6, 9, 16].map((n) => ({
        v: n, title: n === 1 ? t('1 Page Per Sheet') : t('{n} Pages Per Sheet', { n }), icon: n === 1 ? ICONS.pps : n === 2 ? ICONS.pps2 : ICONS.pps4,
      }))} />}
    </>
  );
}
export const SCALE_ICON = ICONS.scale;
export const ORIENT_ICONS = { auto: ICONS.auto, portrait: ICONS.portrait, landscape: ICONS.landscape };
