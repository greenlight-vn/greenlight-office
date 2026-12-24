// Giao diện Dán đặc biệt của bảng tính, bày như Microsoft Excel:
// - PasteRow: hàng nút "Tùy chọn dán" ngay trong menu chuột phải
// - PasteGrid: bảng nút chia nhóm Dán / Dán giá trị / Khác (menu con và nút Dán trên Ribbon)
// - PasteSpecialDialog: hộp thoại Dán đặc biệt (Ctrl+Alt+V)
// - installSheetKeys: phím tắt Ctrl+Shift+V, Ctrl+Alt+V, ẩn / bỏ ẩn hàng cột
// - runPaste: dán theo kiểu đã chọn. App Windows không được đọc bảng tạm, nên nội dung chép từ ứng dụng khác
//   (Microsoft Excel, web) phải lấy qua sự kiện dán: chọn kiểu xong, bấm Ctrl+V là dán theo kiểu đó
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CommandType, ICommandService, type FUniver } from '@univerjs/presets';
import { IShortcutService, KeyCode, MetaKeys, whenSheetEditorFocused } from '@univerjs/preset-sheets-core';
import { t } from './i18n';
import { NEED_KEY, canPasteNow, pasteSpecial, setHidden, watchCopies, type PasteData, type PasteOp, type PasteOptions, type PasteWhat } from './sheetPaste';

const G = '#107c41', B = '#2b579a', R = '#c43e1c', K = '#424242';
type PasteKey = 'all' | 'formulas' | 'formulasNum' | 'noBorders' | 'allWidths' | 'transpose' | 'values' | 'valuesNum' | 'valuesSrc' | 'formats' | 'link' | 'widths' | 'validation';

/* ---------------- Biểu tượng: bìa kẹp giấy + tờ giấy nhỏ ghi kiểu dán ---------------- */
const glyph = (s: string, color: string, size: number, x = 17, y = 21.5) => (
  <text x={x} y={y} textAnchor="middle" fontSize={size} fontWeight="600" fontFamily="Segoe UI, Arial, sans-serif" fill={color}>{s}</text>
);
const fx = (x = 17, size = 10.5) => <text x={x} y="21.5" textAnchor="middle" fontSize={size} fontStyle="italic" fontWeight="600" fontFamily="Cambria, Georgia, serif" fill={G}>fx</text>;
const pct = <text x="8.4" y="15.5" textAnchor="middle" fontSize="8.5" fontWeight="700" fontFamily="Segoe UI, Arial, sans-serif" fill={R}>%</text>;
const brush = <><path d="M20.8 13.2l1.6 1.5-4.3 4.3-1.6-1.5z" fill="#f7c948" stroke="#9a6a00" strokeWidth=".8" /><path d="M16.3 17.7l1.7 1.6c-.6 1.9-2.3 2.8-5 2.6 1.2-.7 1.2-3.3 3.3-4.2z" fill={B} /></>;
const ART: Record<PasteKey, ReactNode> = {
  all: <path d="M12 14.5h10M12 17.2h10M12 19.9h6.5" stroke={B} strokeWidth="1.2" />,
  formulas: fx(),
  formulasNum: <>{pct}{fx()}</>,
  noBorders: <path d="M12.5 13.5h9v8h-9zM17 13.5v8M12.5 17.5h9" fill="none" stroke="#8a8a8a" strokeDasharray="1.4 1.4" />,
  allWidths: <><path d="M12.7 13v9M21.3 13v9" stroke={K} /><path d="M14.3 17.5h5.4M15.8 15.9l-1.6 1.6 1.6 1.6M18.2 15.9l1.6 1.6-1.6 1.6" fill="none" stroke={B} strokeWidth="1.1" /></>,
  transpose: <><path d="M12 13.2h3.4v3.2H12zM18.6 18.8H22V22h-3.4z" fill="#cfe3f7" stroke={B} strokeWidth=".9" /><path d="M17.2 14h1.6a1.7 1.7 0 0 1 1.7 1.7v1M19 15.7l1.5 1.6 1.5-1.6M16.8 21.2h-1.4a1.7 1.7 0 0 1-1.7-1.7v-1M15.2 19.7l-1.5-1.6-1.5 1.6" fill="none" stroke={G} strokeWidth="1.1" /></>,
  values: glyph('123', B, 8),
  valuesNum: <>{pct}{glyph('123', B, 8)}</>,
  valuesSrc: <>{glyph('12', B, 7.5, 14.6, 17.6)}<g transform="translate(1.4 1.4)">{brush}</g></>,
  formats: brush,
  link: <path d="M16.2 19.1l-1.1 1.1a2 2 0 0 1-2.8-2.8l2-2a2 2 0 0 1 2.8 0M17.8 15.9l1.1-1.1a2 2 0 0 1 2.8 2.8l-2 2a2 2 0 0 1-2.8 0" fill="none" stroke={G} strokeWidth="1.3" strokeLinecap="round" />,
  widths: <><path d="M12.7 13v9M21.3 13v9" stroke={K} /><path d="M14.3 17.5h5.4M15.8 15.9l-1.6 1.6 1.6 1.6M18.2 15.9l1.6 1.6-1.6 1.6" fill="none" stroke={R} strokeWidth="1.1" /></>,
  validation: <path d="M13 17.8l2.6 2.6 5.4-6" fill="none" stroke={G} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />,
};
export const PasteIcon = ({ k, size = 26 }: { k: PasteKey; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 25 25" aria-hidden="true">
    <rect x="2.5" y="3.5" width="14" height="18" rx="1.8" fill="#fff" stroke={K} />
    <rect x="6.5" y="1.8" width="6" height="3.6" rx="1.2" fill="#e8b04a" stroke="#8a5a00" strokeWidth=".8" />
    <rect x="10" y="11.5" width="14" height="12" rx="1.2" fill="#fff" stroke={B} />
    {ART[k]}
  </svg>
);

/* ---------------- Các kiểu dán ---------------- */
interface Choice { k: PasteKey; name: string; keys?: string; opts: PasteOptions }
const plain = (k: Exclude<PasteKey, 'transpose'>, name: string, keys?: string): Choice => ({ k, name, keys, opts: { what: k as PasteWhat } });
const C = {
  all: plain('all', 'Paste', 'Ctrl+V'),
  formulas: plain('formulas', 'Formulas'),
  formulasNum: plain('formulasNum', 'Formulas & Number Formatting'),
  noBorders: plain('noBorders', 'No Borders'),
  allWidths: plain('allWidths', 'Keep Source Column Widths'),
  transpose: { k: 'transpose', name: 'Transpose', opts: { what: 'all', transpose: true } } as Choice,
  values: plain('values', 'Values', 'Ctrl+Shift+V'),
  valuesNum: plain('valuesNum', 'Values & Number Formatting'),
  valuesSrc: plain('valuesSrc', 'Values & Source Formatting'),
  formats: plain('formats', 'Formatting'),
  link: plain('link', 'Paste Link'),
  widths: plain('widths', 'Column widths'),
  validation: plain('validation', 'Data Validation'),
};
const QUICK = [C.all, C.values, C.formulas, C.transpose, C.formats, C.link];
const GROUPS: [string, Choice[]][] = [
  ['Paste', [C.all, C.formulas, C.formulasNum, C.noBorders, C.allWidths, C.transpose]],
  ['Paste Values', [C.values, C.valuesNum, C.valuesSrc]],
  ['Other Paste Options', [C.formats, C.link, C.widths, C.validation]],
];

type Flash = (m: string) => void;
/** Dán theo lựa chọn; lỗi (không có gì để dán, vướng ô gộp...) hiện ở thanh thông báo. */
export function runPaste(u: FUniver | null, opts: PasteOptions, flash?: Flash, data?: PasteData) {
  if (!u) return;
  pasteSpecial(u, opts, data).then((err) => {
    if (err !== NEED_KEY) { if (err) flash?.(err); return; }
    // Dán thường thì Ctrl+V sẵn có đã làm đúng, chỉ cần nhắc
    if (opts.what === 'all' && !opts.transpose && !opts.skipBlanks && (opts.op ?? 'none') === 'none') flash?.(t('Press Ctrl+V to paste.'));
    else waitForKey(u, opts, flash, t('Press Ctrl+V to paste this way (Esc to cancel)'));
  }).catch((e) => { console.warn('paste special', e); flash?.(t('Use Ctrl+V to paste on this connection.')); });
}

let stopWaiting = () => {};
/**
 * Chờ lần dán (Ctrl+V) kế tiếp của người dùng rồi dán theo kiểu đã chọn. Bấm chuột hay phím khác thì thôi chờ,
 * để lần dán về sau không bị dán nhầm kiểu. hint: dòng nhắc hiện suốt lúc chờ; không có thì chỉ chờ trong chốc lát.
 */
function waitForKey(u: FUniver, opts: PasteOptions, flash?: Flash, hint?: string) {
  stopWaiting();
  const off = new AbortController(), on = { capture: true, signal: off.signal };
  const note = hint ? document.body.appendChild(Object.assign(document.createElement('div'), { className: 'toast pa-wait', textContent: hint })) : null;
  note?.setAttribute('role', 'status');
  const timer = hint ? 0 : window.setTimeout(() => stop(), 1000);
  const stop = () => { off.abort(); clearTimeout(timer); note?.remove(); };
  stopWaiting = stop;
  window.addEventListener('paste', (e) => {
    stop();
    e.preventDefault();
    e.stopImmediatePropagation();
    runPaste(u, opts, flash, { html: e.clipboardData?.getData('text/html') ?? '', text: e.clipboardData?.getData('text/plain') ?? '' });
  }, on);
  window.addEventListener('pointerdown', stop, on);
  window.addEventListener('keydown', (e) => {
    const pasting = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.keyCode === 86 || e.shiftKey && e.key === 'Insert';
    if (!pasting && !['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) stop();
  }, on);
}

const label = (c: Choice) => t(c.name) + (c.keys ? ` (${c.keys})` : '');
const Btn = ({ c, onPick, onOver }: { c: Choice; onPick: (o: PasteOptions) => void; onOver?: (c: Choice | null) => void }) => (
  <button className="pa-opt" title={label(c)} aria-label={t(c.name)} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(c.opts)}
    onMouseEnter={() => onOver?.(c)} onMouseLeave={() => onOver?.(null)}><PasteIcon k={c.k} /></button>
);
/** Hàng nút "Tùy chọn dán" trong menu chuột phải, như Excel. */
export const PasteRow = ({ onPick }: { onPick: (o: PasteOptions) => void }) => (
  <div className="pa-opts pa-row" role="group" aria-label={t('Paste Options')}>{QUICK.map((c) => <Btn key={c.k} c={c} onPick={onPick} />)}</div>
);
/** Bảng nút đủ các kiểu dán. Dòng dưới cùng ghi tên nút đang trỏ tới, khỏi phải chờ chú thích hiện ra. */
export function PasteGrid({ onPick, onMore }: { onPick: (o: PasteOptions) => void; onMore: () => void }) {
  const [over, setOver] = useState<Choice | null>(null);
  return (
    <div className="pa-grid">
      {GROUPS.map(([name, list]) => (
        <div key={name} role="group" aria-label={t(name)}>
          <div className="mh">{t(name)}</div>
          <div className="pa-opts">{list.map((c) => <Btn key={c.k} c={c} onPick={onPick} onOver={setOver} />)}</div>
        </div>
      ))}
      <div className={`pa-name ${over ? 'on' : ''}`}>{over ? label(over) : t('Point to a button to see its name')}</div>
      <div className="msep" />
      <button className="mi" onMouseDown={(e) => e.preventDefault()} onClick={onMore}><span className="mi-ico" /><span>{t('Paste Special...')}</span><span className="cm-keys">Ctrl+Alt+V</span></button>
    </div>
  );
}

/* ---------------- Hộp thoại Dán đặc biệt ---------------- */
const WHATS: [PasteWhat, string][] = [
  ['all', 'All'], ['noBorders', 'All except borders'],
  ['formulas', 'Formulas'], ['widths', 'Column widths'],
  ['values', 'Values'], ['formulasNum', 'Formulas and number formats'],
  ['formats', 'Formats'], ['valuesNum', 'Values and number formats'],
  ['validation', 'Data Validation'], ['valuesSrc', 'Values and source formatting'],
];
const OPS: [PasteOp, string][] = [['none', 'None'], ['add', 'Add_op'], ['sub', 'Subtract'], ['mul', 'Multiply'], ['div', 'Divide']];

export function PasteSpecialDialog({ onPick, onClose }: { onPick: (o: PasteOptions) => void; onClose: () => void }) {
  const [what, setWhat] = useState<PasteWhat>('all');
  const [op, setOp] = useState<PasteOp>('none');
  const [skipBlanks, setSkip] = useState(false);
  const [transpose, setTranspose] = useState(false);
  const box = useRef<HTMLFormElement>(null);
  // Đóng hộp thoại thì trả con trỏ về bảng tính để gõ và bấm phím mũi tên tiếp được ngay
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLInputElement>('input[name=pa-what]:checked')?.focus();
    return () => back?.focus?.();
  }, []);
  const noOp = what === 'formats' || what === 'widths' || what === 'validation';
  const noTurn = what === 'widths' || what === 'validation';
  const done = (o: PasteOptions) => { onClose(); onPick(o); };
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="modal st-dialog pa-dialog" role="dialog" aria-label={t('Paste Special')} ref={box}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') onClose(); }}
        onSubmit={(e) => { e.preventDefault(); done({ what, op: noOp ? 'none' : op, skipBlanks, transpose: transpose && !noTurn }); }}>
        <div className="modal-title">{t('Paste Special')}</div>
        <div className="modal-body st-body">
          <fieldset>
            <legend>{t('Paste')}</legend>
            <div className="pa-two">
              {WHATS.map(([k, name]) => <label key={k}><input type="radio" name="pa-what" checked={what === k} onChange={() => setWhat(k)} /> {t(name)}</label>)}
            </div>
          </fieldset>
          <fieldset disabled={noOp}>
            <legend>{t('Operation')}</legend>
            <div className="pa-two pa-ops">
              {OPS.map(([k, name]) => <label key={k}><input type="radio" name="pa-op" checked={op === k} onChange={() => setOp(k)} /> {t(name)}</label>)}
            </div>
          </fieldset>
          <div className="pa-two">
            <label><input type="checkbox" checked={skipBlanks} onChange={(e) => setSkip(e.target.checked)} /> {t('Skip blanks')}</label>
            <label><input type="checkbox" checked={transpose && !noTurn} disabled={noTurn} onChange={(e) => setTranspose(e.target.checked)} /> {t('Transpose')}</label>
          </div>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={() => done({ what: 'link' })}>{t('Paste Link')}</button>
          <span style={{ flex: 1 }} />
          <button type="button" className="btn" onClick={onClose}>{t('Cancel')}</button>
          <button type="submit" className="btn primary">{t('OK')}</button>
        </div>
      </form>
    </div>
  );
}

/* ---------------- Phím tắt giống Excel ---------------- */
type Off = { dispose(): void };
export function installSheetKeys(u: FUniver, cb: { openDialog: () => void; flash: Flash }) {
  const inj = (u as unknown as { _injector: { get<T>(token: unknown): T } })._injector;
  const cmds = inj.get<{ registerCommand(c: object): Off }>(ICommandService);
  const keys = inj.get<{ registerShortcut(s: object): Off }>(IShortcutService);
  const say = (m: string) => { if (m) cb.flash(m); return true; };
  const CTRL = MetaKeys.CTRL_COMMAND, SHIFT = MetaKeys.SHIFT, ALT = MetaKeys.ALT;
  // Không đọc được bảng tạm thì không chặn phím Ctrl+Shift+V: để trình duyệt phát sự kiện dán rồi lấy nội dung từ đó
  const valuesKey: typeof whenSheetEditorFocused = (ctx) => {
    if (!whenSheetEditorFocused(ctx)) return false;
    if (canPasteNow(u)) return true;
    waitForKey(u, { what: 'values' }, cb.flash);
    return false;
  };
  const list: [string, number, () => boolean, typeof whenSheetEditorFocused?][] = [
    ['gl.sheet.paste-values', KeyCode.V | CTRL | SHIFT, () => { runPaste(u, { what: 'values' }, cb.flash); return true; }, valuesKey],
    ['gl.sheet.paste-special', KeyCode.V | CTRL | ALT, () => { cb.openDialog(); return true; }],
    ['gl.sheet.hide-rows', KeyCode.Digit9 | CTRL, () => say(setHidden(u, 'rows', true))],
    ['gl.sheet.unhide-rows', KeyCode.Digit9 | CTRL | SHIFT, () => say(setHidden(u, 'rows', false))],
    ['gl.sheet.hide-cols', KeyCode.Digit0 | CTRL, () => say(setHidden(u, 'cols', true))],
    ['gl.sheet.unhide-cols', KeyCode.Digit0 | CTRL | SHIFT, () => say(setHidden(u, 'cols', false))],
  ];
  // Ưu tiên cao hơn phím sẵn có của Univer (Ctrl+0 của Univer là cỡ 100%, của Excel là Ẩn cột)
  const offs = list.flatMap(([id, binding, handler, when = whenSheetEditorFocused]) => [
    cmds.registerCommand({ id, type: CommandType.COMMAND, handler }),
    keys.registerShortcut({ id, binding, priority: 100, preconditions: when }),
  ]);
  const offCopies = watchCopies(u);
  return () => { offs.forEach((x) => x.dispose()); offCopies(); stopWaiting(); };
}
