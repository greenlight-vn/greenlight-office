// Menu Viền (Borders) như Excel/Word 2024: viền nhanh, Vẽ Viền / Vẽ Lưới Viền / Xóa Viền, Màu Đường và Kiểu Đường.
// Dùng chung cho Bảng tính (Univer) và Văn bản (bảng TipTap).
import { useState, type ReactNode } from 'react';
import { DD, MI } from './editors';
import { t } from './i18n';

export type BorderKind = 'bottom' | 'top' | 'left' | 'right' | 'none' | 'all' | 'outside' | 'thickOutside'
  | 'doubleBottom' | 'thickBottom' | 'topBottom' | 'topThickBottom' | 'topDoubleBottom' | 'inside' | 'insideH' | 'insideV';
export type LineStyle = 'thin' | 'hair' | 'dotted' | 'dashed' | 'dashDot' | 'medium' | 'mediumDashed' | 'thick' | 'double';
export type DrawMode = '' | 'draw' | 'grid' | 'erase';
export interface BorderLine { color: string; style: LineStyle }

export const LINE_STYLES: LineStyle[] = ['thin', 'hair', 'dotted', 'dashed', 'dashDot', 'medium', 'mediumDashed', 'thick', 'double'];
/** CSS cho một kiểu đường (dùng cho bảng Word và hình minh hoạ) */
export function lineCss(s: LineStyle, color: string) {
  const m: Record<LineStyle, string> = {
    thin: '1px solid', hair: '0.5px solid', dotted: '1px dotted', dashed: '1px dashed', dashDot: '1px dashed',
    medium: '2px solid', mediumDashed: '2px dashed', thick: '3px solid', double: '3px double',
  };
  return `${m[s]} ${color}`;
}
const BORDER_COLORS = ['#000000', '#7f7f7f', '#c00000', '#ff0000', '#ffc000', '#00b050', '#0070c0', '#002060', '#7030a0', '#ffffff'];

/* Biểu tượng: lưới chấm mờ + cạnh đậm */
const K = '#333', GR = '#a8a8a8';
function BIco({ sides = '', thick = '', dbl = '', grid, size = 16 }: { sides?: string; thick?: string; dbl?: string; grid?: boolean; size?: number }) {
  const e: Record<string, string> = { t: 'M2.5 2.5h11', b: 'M2.5 13.5h11', l: 'M2.5 2.5v11', r: 'M13.5 2.5v11', h: 'M2.5 8h11', v: 'M8 2.5v11' };
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <rect x="2.5" y="2.5" width="11" height="11" fill="none" stroke={GR} strokeDasharray="1 1.5" />
      <path d="M2.5 8h11M8 2.5v11" stroke={GR} strokeDasharray="1 1.5" />
      {grid && <path d="M2.5 2.5h11v11h-11zM2.5 8h11M8 2.5v11" fill="none" stroke={K} />}
      {[...sides].map((s) => <path key={s} d={e[s]} stroke={K} strokeWidth="1.2" />)}
      {[...thick].map((s) => <path key={'k' + s} d={e[s]} stroke={K} strokeWidth="2.4" />)}
      {[...dbl].map((s) => <g key={'d' + s}><path d={e[s]} stroke={K} /><path d={e[s]} stroke={K} transform="translate(0 -2)" /></g>)}
    </svg>
  );
}
const PenIco = ({ grid }: { grid?: boolean }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    {grid ? <path d="M1.5 1.5h9v9h-9zM1.5 6h9M6 1.5v9" fill="none" stroke={K} /> : <rect x="1.5" y="1.5" width="9" height="9" fill="none" stroke={K} />}
    <path d="M8 14l1-3 5-5 2 2-5 5z" fill="#fff" stroke="#2b78d6" />
  </svg>
);
const EraserIco = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M6 14 2 10l7-7 5 5-6 6z" fill="#e9b5ea" stroke="#b4009e" /><path d="M6 14h8" stroke={K} />
  </svg>
);
export const BorderBtnIco = () => <BIco sides="b" />;

const QUICK: [BorderKind, string, () => ReactNode][] = [
  ['bottom', 'Bottom Border', () => <BIco sides="b" />],
  ['top', 'Top Border', () => <BIco sides="t" />],
  ['left', 'Left Border', () => <BIco sides="l" />],
  ['right', 'Right Border', () => <BIco sides="r" />],
];
const QUICK2: [BorderKind, string, () => ReactNode][] = [
  ['none', 'No Border', () => <BIco />],
  ['all', 'All Borders', () => <BIco grid />],
  ['outside', 'Outside Borders', () => <BIco sides="tblr" />],
  ['thickOutside', 'Thick Outside Borders', () => <BIco thick="tblr" />],
];
const QUICK3: [BorderKind, string, () => ReactNode][] = [
  ['doubleBottom', 'Bottom Double Border', () => <BIco dbl="b" />],
  ['thickBottom', 'Thick Bottom Border', () => <BIco thick="b" />],
  ['topBottom', 'Top and Bottom Border', () => <BIco sides="tb" />],
  ['topThickBottom', 'Top and Thick Bottom Border', () => <BIco sides="t" thick="b" />],
  ['topDoubleBottom', 'Top and Double Bottom Border', () => <BIco sides="t" dbl="b" />],
];
const INNER: [BorderKind, string, () => ReactNode][] = [
  ['inside', 'Inside Borders', () => <BIco sides="hv" />],
  ['insideH', 'Inside Horizontal Border', () => <BIco sides="h" />],
  ['insideV', 'Inside Vertical Border', () => <BIco sides="v" />],
];

export function BorderMenu({ onPick, mode, setMode, line, setLine, inner = true, big }: {
  onPick: (k: BorderKind) => void;
  mode: DrawMode; setMode: (m: DrawMode) => void;
  line: BorderLine; setLine: (l: BorderLine) => void;
  inner?: boolean;
  /** Nút lớn có nhãn (Ribbon Bố trí Bảng), cùng cỡ với Chọn / Xem Đường lưới / Thuộc tính */
  big?: boolean;
}) {
  const [sub, setSub] = useState<'' | 'color' | 'style'>('');
  const item = (close: () => void) => ([k, l, ic]: [BorderKind, string, () => ReactNode]) => (
    <MI key={k} icon={ic()} onClick={() => { close(); setMode(''); onPick(k); }}>{t(l)}</MI>
  );
  return (
    <DD title={t('Borders')} big={big} icon={<span className={`bd-ico ${mode ? 'on' : ''}`}><BIco sides={big ? 'tblr' : 'b'} grid={big} size={big ? 32 : 16} /></span>} width={250}>
      {(close) => (
        <div className="bd-menu">
          <div className="bd-head">{t('Borders')}</div>
          {QUICK.map(item(close))}
          <div className="msep" />
          {QUICK2.map(item(close))}
          <div className="msep" />
          {QUICK3.map(item(close))}
          {inner && <><div className="msep" />{INNER.map(item(close))}</>}
          <div className="bd-head">{t('Draw Borders')}</div>
          <MI on={mode === 'draw'} icon={<PenIco />} onClick={() => { close(); setMode(mode === 'draw' ? '' : 'draw'); }}>{t('Draw Border')}</MI>
          <MI on={mode === 'grid'} icon={<PenIco grid />} onClick={() => { close(); setMode(mode === 'grid' ? '' : 'grid'); }}>{t('Draw Border Grid')}</MI>
          <MI on={mode === 'erase'} icon={<EraserIco />} onClick={() => { close(); setMode(mode === 'erase' ? '' : 'erase'); }}>{t('Erase Border')}</MI>
          <MI icon={<span className="bd-color" style={{ background: line.color }} />} onClick={() => setSub(sub === 'color' ? '' : 'color')}>{t('Line Color')} <span className="bd-more">{sub === 'color' ? '▾' : '›'}</span></MI>
          {sub === 'color' && (
            <div className="palette bd-palette">
              {BORDER_COLORS.map((c) => <button key={c} style={{ background: c }} title={c}
                onClick={() => { setLine({ ...line, color: c }); setSub(''); if (!mode) setMode('draw'); close(); }} />)}
              <label className="bd-custom">{t('More Colors...')}<input type="color" value={line.color}
                onChange={(e) => { setLine({ ...line, color: e.target.value }); if (!mode) setMode('draw'); }} /></label>
            </div>
          )}
          <MI icon={<span />} onClick={() => setSub(sub === 'style' ? '' : 'style')}>{t('Line Style')} <span className="bd-more">{sub === 'style' ? '▾' : '›'}</span></MI>
          {sub === 'style' && (
            <div className="bd-styles">
              {LINE_STYLES.map((s) => (
                <button key={s} className={line.style === s ? 'on' : ''} title={t(s)}
                  onClick={() => { setLine({ ...line, style: s }); setSub(''); if (!mode) setMode('draw'); close(); }}>
                  <i style={{ borderTop: lineCss(s, '#000') }} />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </DD>
  );
}

/** Thanh báo đang ở chế độ vẽ viền (bấm để thoát, hoặc Esc) */
export function DrawBar({ mode, onExit }: { mode: DrawMode; onExit: () => void }) {
  if (!mode) return null;
  return (
    <div className="bd-drawbar" onClick={onExit}>
      {t(mode === 'erase' ? 'Erase Border: click a border to remove it.' : mode === 'grid' ? 'Draw Border Grid: drag over cells.' : 'Draw Border: click a cell border or drag over cells.')}
      <b>{t('Esc to finish')}</b>
    </div>
  );
}
