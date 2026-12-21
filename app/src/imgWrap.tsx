// Bố trí ảnh như Word (Layout Options): cùng dòng với chữ, bao quanh chữ (vuông / sát / xuyên / trên-dưới),
// sau chữ, trước chữ. Dùng cho ảnh trong thân văn bản (và hộp chữ nổi), ảnh ở đầu/chân trang.
//
// Ảnh nổi trong thân văn bản đặt theo toạ độ như Word: ox = px tính từ mép trái cột (vùng chữ hoặc ô bảng),
// oy = px tính từ đầu đoạn chứa ảnh (đoạn neo). Ảnh nổi luôn đứng ở đầu đoạn neo (xếp theo hàng, trái -> phải),
// hiển thị bằng float của CSS: một khoảng đệm rộng 0 (widget .iw-sp) đẩy hàng ảnh xuống đúng toạ độ dọc, lề ngoài
// (margin) đưa ảnh tới đúng toạ độ ngang, shape-outside để các dòng chữ nằm phía trên ảnh vẫn chạy hết bề ngang.
// Ảnh "trên và dưới chữ" chiếm trọn bề ngang cột (chữ chỉ ở trên/dưới).
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { NodeSelection, Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import { t } from './i18n';

export type Wrap = 'inline' | 'square' | 'tight' | 'through' | 'topBottom' | 'behind' | 'front';
/** Căn ngang ảnh nổi trong cột; 'none' = đặt theo toạ độ ox */
export type Side = 'left' | 'center' | 'right' | 'none';
export type Align = 'left' | 'center' | 'right';
export const WRAPS: Wrap[] = ['inline', 'square', 'tight', 'through', 'topBottom', 'behind', 'front'];
export const WRAP_LABEL: Record<Wrap, string> = {
  inline: 'In Line with Text', square: 'Square', tight: 'Tight', through: 'Through',
  topBottom: 'Top and Bottom', behind: 'Behind Text', front: 'In Front of Text',
};
/** Bao quanh chữ kiểu nổi trái/phải */
export const isFloat = (w?: Wrap) => w === 'square' || w === 'tight' || w === 'through';
/** Đặt tự do (kéo đi đâu cũng được), không chiếm chỗ của chữ */
export const isFree = (w?: Wrap) => w === 'behind' || w === 'front';
/** Ảnh nổi (mọi kiểu trừ cùng dòng với chữ) */
export const isAnchored = (w?: unknown) => !!w && w !== 'inline';

/** Khoảng cách chữ tới ảnh mặc định của Word [trên, phải, dưới, trái] (px) */
export const defaultDist = (w: Wrap) => (isFloat(w) ? [0, 12, 0, 12] : [0, 0, 0, 0]);
/** Khoảng cách chữ tới ảnh: chuỗi "trên phải dưới trái" (px) hoặc mặc định theo kiểu bố trí */
export function distOf(w: Wrap, s?: unknown): number[] {
  const a = String(s ?? '').trim().split(/\s+/).map(Number);
  return a.length === 4 && a.every((v) => Number.isFinite(v)) ? a : defaultDist(w);
}
const px = (v: string | null | undefined) => parseFloat(v ?? '') || 0;
const scaleOf = (el: HTMLElement) => (el.getBoundingClientRect().width / (el.offsetWidth || 1)) || 1;
const r1 = (v: number) => Math.round(v * 10) / 10;

/* ---------------- Biểu tượng (vẽ như Word) ---------------- */
function WrapIco({ w }: { w: Wrap }) {
  const line = (y: number, x1 = 2, x2 = 34) => <line x1={x1} y1={y} x2={x2} y2={y} stroke="#2b7cd3" strokeWidth="1.6" />;
  const arch = (dim = false) => <path d="M12 22v-6a6 6 0 0 1 12 0v6z" fill={dim ? '#b9bcc0' : '#333'} />;
  const lines = (gap: [number, number]) => [4, 10, 16, 22, 28].map((y) => (y > 8 && y < 24 ? <g key={y}>{line(y, 2, gap[0])}{line(y, gap[1], 34)}</g> : <g key={y}>{line(y)}</g>));
  return (
    <svg width="36" height="30" viewBox="0 0 36 30" aria-hidden>
      {w === 'inline' && <>{arch()}{line(22, 26, 34)}{line(28)}</>}
      {w === 'square' && <>{lines([9, 27])}{arch()}</>}
      {w === 'tight' && <>{lines([11, 25])}{arch()}</>}
      {w === 'through' && <>{lines([12, 24])}{line(13, 15, 21)}{arch()}</>}
      {w === 'topBottom' && <>{line(4)}{line(9)}{arch()}{line(26)}</>}
      {w === 'behind' && <>{arch(true)}{[4, 10, 16, 22, 28].map((y) => <g key={y}>{line(y)}</g>)}</>}
      {w === 'front' && <>{[4, 10, 16, 22, 28].map((y) => <g key={y}>{line(y)}</g>)}{arch()}</>}
    </svg>
  );
}
export { WrapIco };

/** Nút Tùy chọn Bố trí nhỏ cạnh ảnh đang chọn + bảng chọn */
export function LayoutOptions({ rect, wrap, side, open, setOpen, onPick, onSide }: {
  rect: DOMRect | null; wrap: Wrap; side: Side; open: boolean; setOpen: (v: boolean) => void;
  onPick: (w: Wrap) => void; onSide?: (s: Align) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    setTimeout(() => window.addEventListener('mousedown', h), 0);
    window.addEventListener('keydown', k);
    return () => { window.removeEventListener('mousedown', h); window.removeEventListener('keydown', k); };
  }, [open, setOpen]);
  if (!rect) return null;
  const x = Math.min(rect.right + 8, window.innerWidth - 40), y = Math.max(4, rect.top);
  const px0 = Math.min(x + 34, window.innerWidth - 236);
  const item = (w: Wrap) => (
    <button key={w} className={`lo-item ${wrap === w ? 'on' : ''}`} title={t(WRAP_LABEL[w])} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(w)}><WrapIco w={w} /></button>
  );
  return createPortal(
    <div ref={box} className="lo-root">
      <button className={`lo-btn ${open ? 'on' : ''}`} style={{ left: x, top: y }} title={t('Layout Options')}
        onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen(!open)}><WrapIco w={wrap === 'inline' ? 'inline' : 'square'} /></button>
      {open && (
        <div className="lo-pop" style={{ left: px0, top: Math.min(y, window.innerHeight - 350) }} onMouseDown={(e) => e.preventDefault()}>
          <div className="lo-head"><span>{t('Layout Options')}</span><button onClick={() => setOpen(false)}>×</button></div>
          <div className="lo-sec">{t('In Line with Text')}</div>
          <div className="lo-grid">{item('inline')}</div>
          <div className="lo-sec">{t('With Text Wrapping')}</div>
          <div className="lo-grid">{WRAPS.slice(1).map(item)}</div>
          {onSide && wrap !== 'inline' && (
            <>
              <div className="lo-sec">{t('Position')}</div>
              <div className="lo-sides">
                {(['left', 'center', 'right'] as Align[]).map((s) => (
                  <button key={s} className={side === s ? 'on' : ''} onClick={() => onSide(s)}>{t(s === 'left' ? 'Left' : s === 'right' ? 'Right' : 'Center')}</button>
                ))}
              </div>
            </>
          )}
          {wrap !== 'inline' && <div className="lo-tip">{t('Drag the picture to place it anywhere on the page.')}</div>}
          <div className="lo-label">{t(WRAP_LABEL[wrap])}</div>
        </div>
      )}
    </div>,
    document.body,
  );
}

/* ---------------- Thuộc tính ảnh trong trình soạn thảo ---------------- */
export const wrapAttributes = {
  wrap: { default: 'inline', parseHTML: (el: HTMLElement) => el.getAttribute('data-wrap') || 'inline', renderHTML: (a: Record<string, unknown>) => (a.wrap && a.wrap !== 'inline' ? { 'data-wrap': a.wrap } : {}) },
  side: { default: 'left', parseHTML: (el: HTMLElement) => el.getAttribute('data-side') || 'left', renderHTML: (a: Record<string, unknown>) => (a.side && a.side !== 'left' ? { 'data-side': a.side } : {}) },
  ox: { default: 0, parseHTML: (el: HTMLElement) => +(el.getAttribute('data-ox') ?? 0) || 0, renderHTML: (a: Record<string, unknown>) => (a.ox ? { 'data-ox': a.ox } : {}) },
  oy: { default: 0, parseHTML: (el: HTMLElement) => +(el.getAttribute('data-oy') ?? 0) || 0, renderHTML: (a: Record<string, unknown>) => (a.oy ? { 'data-oy': a.oy } : {}) },
  /** Khoảng cách chữ tới ảnh "trên phải dưới trái" (px); trống = mặc định của Word */
  dist: { default: null, parseHTML: (el: HTMLElement) => el.getAttribute('data-dist'), renderHTML: (a: Record<string, unknown>) => (a.dist ? { 'data-dist': a.dist } : {}) },
};

/* ---------------- Thứ tự ảnh nổi trong đoạn ---------------- */
interface OKey { y0: number; y1: number; x: number; free: boolean }
/** Thứ tự đặt ảnh nổi ở đầu đoạn: theo hàng (trên -> dưới), trong hàng trái -> phải; ảnh sau/trước chữ để cuối */
export function orderAnchored<T>(list: T[], key: (t: T) => OKey): T[] {
  const ks = list.map((v) => ({ v, k: key(v) }));
  const fl = ks.filter((e) => !e.k.free).sort((a, b) => a.k.y0 - b.k.y0 || a.k.x - b.k.x);
  const rows: (typeof fl)[] = [];
  let bot = -Infinity;
  for (const e of fl) {
    if (rows.length && e.k.y0 < bot) { rows[rows.length - 1].push(e); bot = Math.max(bot, e.k.y1); }
    else { rows.push([e]); bot = e.k.y1; }
  }
  return [...rows.flatMap((r) => r.sort((a, b) => a.k.x - b.k.x)), ...ks.filter((e) => e.k.free)].map((e) => e.v);
}
function keyOfNode(n: PMNode): OKey {
  const w = (n.attrs.wrap || 'inline') as Wrap, d = distOf(w, n.attrs.dist);
  const wd = +n.attrs.width || 100, h = +n.attrs.height || wd, oy = +n.attrs.oy || 0;
  const x = n.attrs.side === 'none' ? +n.attrs.ox || 0 : n.attrs.side === 'right' ? 1e5 - wd : n.attrs.side === 'center' ? 5e4 : -1e5;
  return { y0: oy - d[0], y1: oy + h + d[2], x, free: isFree(w) };
}
const anchoredImg = (n: PMNode) => n.type.name === 'image' && isAnchored(n.attrs.wrap);

/** Đưa ảnh nổi về đầu đoạn neo theo đúng thứ tự (chuyển ảnh sang nổi, gõ chữ trước ảnh, dán...) */
function normalize(trs: readonly Transaction[], state: EditorState): Transaction | null {
  if (!trs.some((x) => x.docChanged)) return null;
  let tr: Transaction | null = null;
  const sel = state.selection;
  let selMoved: number | null = null;
  state.doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const kids: { n: PMNode; off: number }[] = [];
    let any = false;
    node.forEach((c, off) => { kids.push({ n: c, off }); if (anchoredImg(c)) any = true; });
    if (!any) return false;
    const want = orderAnchored(kids.filter((k) => anchoredImg(k.n)), (k) => keyOfNode(k.n));
    if (want.every((k, i) => kids[i] === k)) return false;
    tr ??= state.tr;
    const start = pos + 1;
    // Xoá từ cuối lên (vị trí phía trước không đổi), rồi chèn lại ở đầu đoạn theo thứ tự
    for (const k of [...kids].reverse()) if (anchoredImg(k.n)) { const p = tr.mapping.map(start + k.off); tr.delete(p, p + k.n.nodeSize); }
    let at = tr.mapping.map(start, -1);
    for (const k of want) {
      if (sel instanceof NodeSelection && sel.from === start + k.off) selMoved = at;
      tr.insert(at, k.n); at += k.n.nodeSize;
    }
    return false;
  });
  if (!tr) return null;
  const t2 = tr as Transaction;
  if (selMoved != null) { try { t2.setSelection(NodeSelection.create(t2.doc, selMoved)); } catch { /* bỏ qua */ } }
  return t2.setMeta('addToHistory', trs.every((x) => x.getMeta('addToHistory') !== false));
}

/* ---------------- Dàn ảnh nổi (float) theo toạ độ ---------------- */
interface Item { box: HTMLElement; wrap: Wrap; side: Side; ox: number; oy: number; d: number[]; w: number; h: number; frame: boolean }
/** Khoảng đệm (float rộng 0) đứng trước hàng ảnh: đẩy hàng ảnh xuống đúng toạ độ dọc. Lề trên lớn của chính ảnh
 *  thì không dùng được: khung lề của float chiếm chỗ từ dòng đầu đoạn, đụng ảnh nổi của đoạn trước nên bị đẩy xuống. */
interface SpJob { sp: HTMLElement; para: HTMLElement; box: HTMLElement; side: 'left' | 'right'; clear: boolean; want: number; base: number }
const OWN = ['float', 'clear', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'shape-outside', 'position', 'left', 'top', 'max-width'];
const SIG = new WeakMap<HTMLElement, string>();
function setStyles(el: HTMLElement, css: Record<string, string>, cls: string[]) {
  const sig = JSON.stringify([css, cls]);
  if (SIG.get(el) === sig) return;
  SIG.set(el, sig);
  for (const k of OWN) { const v = css[k] ?? ''; if (el.style.getPropertyValue(k) !== v) { if (v) el.style.setProperty(k, v); else el.style.removeProperty(k); } }
  for (const c of Array.from(el.classList)) if (c.startsWith('iw-') && !cls.includes(c)) el.classList.remove(c);
  for (const c of cls) if (!el.classList.contains(c)) el.classList.add(c);
}
const resetBox = (el: HTMLElement) => { setStyles(el, {}, []); el.style.removeProperty('--pgs'); };
function setSpacer(sp: HTMLElement, css: string) {
  if (SIG.get(sp) === css) return;
  SIG.set(sp, css);
  sp.style.cssText = css;
}
/** Độ lệch đo được (px ở 100%) giữa mép trên khoảng đệm và đầu phần chữ của đoạn: float không được nằm cao hơn
 *  float đứng trước nó trong văn bản (ảnh của đoạn trên nằm thấp hơn đầu đoạn này) */
const DELTA = new WeakMap<HTMLElement, number>();
/** Khoảng đệm đứng ngay trước khung ảnh (widget của plugin, xem spacerSet) */
function spacerOf(box: HTMLElement, para: HTMLElement): HTMLElement | null {
  let e: HTMLElement = box;
  while (e.parentElement && e.parentElement !== para) e = e.parentElement;
  // ProseMirror chèn <img class="ProseMirror-separator"> giữa widget và nút không sửa được
  let sp = e.previousElementSibling as HTMLElement | null;
  while (sp?.classList.contains('ProseMirror-separator')) sp = sp.previousElementSibling as HTMLElement | null;
  return sp?.classList.contains('iw-sp') ? sp : null;
}

/** Kích thước ảnh theo thuộc tính (rộng, cao): đặt cả tỉ lệ để ảnh bị co theo khung vẫn đúng hình */
function sizeImg(box: HTMLElement, img: HTMLImageElement, w: number, h: number) {
  if (box.dataset.resizeState === 'true') return; // đang kéo đổi cỡ
  const sw = w ? `${w}px` : '';
  if (img.style.width !== sw) img.style.width = sw;
  const ar = w && h ? `${w} / ${h}` : '';
  if (img.style.aspectRatio !== ar) img.style.aspectRatio = ar;
}

/** Cột chứa đoạn (ô bảng hoặc vùng chữ) và khoảng cách từ mép trái/phải cột tới phần chữ của phần tử */
function columnOf(root: HTMLElement, el: HTMLElement, self: boolean) {
  const col = (el.parentElement?.closest('td, th, [data-textframe]') as HTMLElement | null) ?? root;
  const cs = getComputedStyle(col);
  const colW = col.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight);
  let indL = 0, indR = 0;
  for (let e: HTMLElement | null = self ? el : el.parentElement; e && e !== col && e !== root; e = e.parentElement) {
    const s = getComputedStyle(e);
    indL += px(s.marginLeft) + px(s.borderLeftWidth) + px(s.paddingLeft);
    indR += px(s.marginRight) + px(s.borderRightWidth) + px(s.paddingRight);
  }
  return { col, colW, indL, indR };
}
/** Bề ngang tối thiểu (px, 1 inch) để chữ chạy bên cạnh ảnh bao quanh chữ, như Word */
const MIN_WRAP = 96;
const xOf = (f: Item, colW: number) => (f.side === 'left' ? 0 : f.side === 'right' ? colW - f.w : f.side === 'center' ? (colW - f.w) / 2 : f.ox);

/** Tính lề/float cho các ảnh nổi của một đoạn (theo thứ tự trong DOM); khoảng đệm cần đặt thì ghi vào jobs */
function layoutGroup(root: HTMLElement, anchor: HTMLElement, items: Item[], frames: boolean, jobs: SpJob[]) {
  // Ảnh nằm trong đoạn: mốc dọc là đầu phần chữ của đoạn; hộp chữ đứng trước đoạn: mốc là mép trên đoạn
  const { colW, indL, indR } = columnOf(root, frames ? items[0].box : anchor, !frames);
  const ps = getComputedStyle(anchor);
  const padTop = frames ? 0 : px(ps.borderTopWidth) + px(ps.paddingTop);
  const pw = Math.max(1, colW - indL - indR);
  for (const f of items.filter((x) => isFree(x.wrap))) {
    if (frames) {
      // Hộp chữ sau/trước chữ: float có khung lề bằng 0 (không chiếm chỗ của chữ)
      const ml = xOf(f, colW) - indL;
      setStyles(f.box, {
        float: 'left', position: 'relative', 'margin-left': `${r1(ml)}px`, 'margin-right': `${r1(-(ml + f.w))}px`,
        'margin-top': `calc(${r1(f.oy)}px + var(--pgs, 0px))`, 'margin-bottom': `calc(${r1(-(f.oy + f.h))}px - var(--pgs, 0px))`, 'max-width': 'none',
      }, ['iw-abs', `iw-${f.wrap}`]);
      continue;
    }
    const left = xOf(f, colW) - indL + px(ps.paddingLeft);
    const top = f.oy - px(ps.borderTopWidth);
    setStyles(f.box, { position: 'absolute', left: `${r1(left)}px`, top: `calc(${r1(top)}px + var(--pgs, 0px))`, 'margin-top': '0px', 'margin-right': '0px', 'margin-bottom': '0px', 'margin-left': '0px', 'max-width': 'none' }, ['iw-abs', `iw-${f.wrap}`]);
  }
  const fl = items.filter((x) => !isFree(x.wrap));
  // Hàng: các ảnh chồng nhau theo chiều dọc
  const rows: Item[][] = [];
  let bot = -Infinity;
  for (const f of fl) {
    const y = f.oy - padTop;
    if (rows.length && y - f.d[0] < bot) { rows[rows.length - 1].push(f); bot = Math.max(bot, y + f.h + f.d[2]); }
    else { rows.push([f]); bot = y + f.h + f.d[2]; }
  }
  let B = 0; // mép dưới (kể cả khoảng cách) của các hàng phía trên, tính từ đầu phần chữ
  rows.forEach((row, ri) => {
    const band = row.some((f) => f.wrap === 'topBottom');
    const n = row.length;
    const ys = row.map((f) => f.oy - padTop);
    const rx = row.map((f) => xOf(f, colW) - indL);
    const rowTop = Math.min(...row.map((f, i) => ys[i] - f.d[0]));
    const rowBot = Math.max(...row.map((f, i) => ys[i] + f.h + f.d[2]));
    // Có khoảng đệm: mép trên khung lề của cả hàng nằm ở rowTop (hàng sau: ngay dưới hàng trên)
    const sp = !frames && (ri > 0 || rowTop > 0.5);
    const top = sp ? Math.max(rowTop, B) : ri === 0 ? 0 : B;
    let edge = 0;
    row.forEach((f, i) => {
      const y = ys[i];
      const mt = y - top;
      const right = n === 1 ? !band && xOf(f, colW) + f.w / 2 > colW / 2 : i === n - 1;
      let ml: number, mr: number;
      if (!right) {
        ml = rx[i] - edge;
        // Trên-dưới: lấp kín khoảng trống tới ảnh kế tiếp / mép phải để chữ không chen vào hàng ảnh.
        // Bao quanh chữ mà chỗ còn lại bên phải hẹp hơn MIN_WRAP: cũng lấp kín (Word không cho chữ chạy vào khe hẹp)
        const gap = n === 1 ? pw - (rx[i] + f.w) : i === n - 2 ? rx[n - 1] - (rx[i] + f.w) : 0;
        mr = band || (n === 1 && gap - f.d[1] < MIN_WRAP) ? (n === 1 || i === n - 2 ? gap - 0.5 : 0) : f.d[1];
        edge = rx[i] + f.w + mr;
      } else {
        mr = pw - (rx[i] + f.w);
        ml = band ? 0 : rx[i] - f.d[3] - edge < MIN_WRAP ? Math.max(0, rx[i] - edge - 0.5) : Math.min(f.d[3], rx[i] - edge);
      }
      // Trên-dưới: cả hàng chặn chữ từ mép trên tới mép dưới chung của hàng (ảnh thấp hơn vẫn không cho chữ chen vào)
      const mb = band ? rowBot - (y + f.h) : f.d[2];
      const inset = band ? 'max(0px, var(--pgs, 0px))' : `max(0px, calc(${r1(mt - f.d[0])}px + var(--pgs, 0px)))`;
      setStyles(f.box, {
        float: right ? 'right' : 'left', clear: sp ? (i === 0 ? (right ? 'right' : 'left') : '') : ri > 0 ? 'both' : '',
        'margin-top': `calc(${r1(mt)}px + var(--pgs, 0px))`, 'margin-right': `${r1(mr)}px`, 'margin-bottom': `${r1(mb)}px`, 'margin-left': `${r1(ml)}px`,
        'shape-outside': `inset(${inset} 0px 0px 0px)`, 'max-width': 'none',
      }, ['iw-fl', `iw-${f.wrap}`]);
      if (sp && i === 0) {
        const el = spacerOf(f.box, anchor);
        if (el) jobs.push({ sp: el, para: anchor, box: f.box, side: right ? 'right' : 'left', clear: ri > 0, want: top, base: ri === 0 ? 0 : B });
      }
    });
    B = Math.max(B, rowBot);
  });
}

/** Đồng bộ vị trí/kích thước mọi ảnh (và hộp chữ nổi) theo thuộc tính trong tài liệu.
 *  measure: đang đo để chia trang (đã ẩn khoảng trống giữa trang) -> đo lại độ lệch của các khoảng đệm. */
export function syncWrap(view: EditorView, measure = false) {
  const root = view.dom as HTMLElement;
  if (!root.isConnected) return;
  const groups = new Map<HTMLElement, Item[]>();
  const frameList: Item[] = [];
  const pending: { box: HTMLElement; img: HTMLImageElement; n: PMNode }[] = [];
  view.state.doc.descendants((n, pos) => {
    const isImg = n.type.name === 'image', isFrame = n.type.name === 'textFrame';
    if (!isImg && !isFrame) return true;
    const box = view.nodeDOM(pos) as HTMLElement | null;
    if (!box || !(box instanceof HTMLElement)) return false;
    if (isImg) {
      const img = box.querySelector('img');
      if (!img || !box.matches('[data-resize-container]')) return false;
      sizeImg(box, img, +n.attrs.width || 0, +n.attrs.height || 0);
      pending.push({ box, img, n });
      return false;
    }
    const wrap = (n.attrs.wrap || 'square') as Wrap;
    frameList.push({ box, wrap, side: (n.attrs.side || 'none') as Side, ox: +n.attrs.ox || 0, oy: +n.attrs.oy || 0, d: distOf(wrap, n.attrs.dist), w: 0, h: 0, frame: true });
    return true; // hộp chữ có thể chứa ảnh
  });
  // Đọc kích thước sau khi đã đặt cỡ (một lần dàn trang cho cả tài liệu)
  for (const { box, img, n } of pending) {
    const wrap = (n.attrs.wrap || 'inline') as Wrap;
    if (wrap === 'inline') { resetBox(box); continue; }
    const p = box.parentElement?.closest('p, h1, h2, h3, h4, h5, h6') as HTMLElement | null;
    if (!p || !root.contains(p)) { resetBox(box); continue; }
    const it: Item = { box, wrap, side: (n.attrs.side || 'left') as Side, ox: +n.attrs.ox || 0, oy: +n.attrs.oy || 0, d: distOf(wrap, n.attrs.dist), w: img.offsetWidth, h: img.offsetHeight, frame: false };
    const g = groups.get(p);
    if (g) g.push(it); else groups.set(p, [it]);
  }
  for (const f of frameList) { f.w = f.box.offsetWidth; f.h = f.box.offsetHeight; }
  const jobs: SpJob[] = [];
  for (const [p, items] of groups) layoutGroup(root, p, items, false, jobs);
  for (const f of frameList) {
    const anchor = (f.box.nextElementSibling as HTMLElement | null) ?? f.box;
    layoutGroup(root, anchor, [f], true, jobs);
  }
  // Khoảng đệm: cao = toạ độ dọc của hàng ảnh - độ lệch đo được (đo theo thứ tự văn bản: đoạn trên ảnh hưởng đoạn dưới)
  const css = (j: SpJob, h: number) => `display:block;float:${j.side};clear:${j.clear ? 'both' : 'none'};width:0;height:${r1(Math.max(0, h))}px;margin:0;padding:0`;
  const used = new Set<HTMLElement>();
  for (const j of jobs) { used.add(j.sp); setSpacer(j.sp, css(j, j.want - (DELTA.get(j.box) ?? j.base))); }
  root.querySelectorAll<HTMLElement>('.iw-sp').forEach((sp) => { if (!used.has(sp)) setSpacer(sp, 'display:none'); });
  // Khi có khoảng trống giữa trang thì độ lệch khác lúc đo: giữ số đo cũ (bộ chia trang đo lại ở chế độ đo)
  if (!measure && root.querySelector('.pg-gap')) return;
  const sc = scaleOf(root);
  for (const j of jobs) {
    const s = getComputedStyle(j.para);
    const T = j.para.getBoundingClientRect().top + (px(s.borderTopWidth) + px(s.paddingTop)) * sc;
    const d = Math.round(((j.sp.getBoundingClientRect().top - T) / sc) * 10) / 10;
    DELTA.set(j.box, d);
    setSpacer(j.sp, css(j, j.want - d));
  }
}

/* ---------------- Vị trí, kéo thả ---------------- */
/** Toạ độ (px ở 100%) của điểm màn hình so với mép trái cột và đầu đoạn; bỏ phần khoảng trống sang trang phía trên */
function placeIn(view: EditorView, para: HTMLElement, left: number, top: number) {
  const root = view.dom as HTMLElement;
  const { col, colW } = columnOf(root, para, true);
  const sc = scaleOf(root);
  const cr = col.getBoundingClientRect(), cs = getComputedStyle(col);
  const colLeft = cr.left + (px(cs.borderLeftWidth) + px(cs.paddingLeft)) * sc;
  const pr = para.getBoundingClientRect();
  let gaps = 0;
  root.querySelectorAll<HTMLElement>('.pg-gap').forEach((g) => { const r = g.getBoundingClientRect(); if (r.top >= pr.top - 1 && r.bottom <= top + 1) gaps += r.height; });
  return { x: Math.round((left - colLeft) / sc), y: Math.round((top - pr.top - gaps) / sc), colW };
}
function imagePos(view: EditorView, box: HTMLElement): number | null {
  let found: number | null = null;
  view.state.doc.descendants((n, pos) => { if (found != null) return false; if (n.type.name === 'image' && view.nodeDOM(pos) === box) { found = pos; return false; } return true; });
  return found;
}
/** Đoạn chứa vị trí pos (trả về vị trí đầu đoạn và phần tử DOM) */
function paraAt(view: EditorView, pos: number): { start: number; dom: HTMLElement } | null {
  const $p = view.state.doc.resolve(pos);
  for (let d = $p.depth; d > 0; d--) {
    if ($p.node(d).isTextblock) { const dom = view.nodeDOM($p.before(d)) as HTMLElement | null; return dom ? { start: $p.before(d), dom } : null; }
  }
  return null;
}

/** Đổi kiểu bố trí ảnh; ảnh đang cùng dòng chuyển sang nổi thì giữ nguyên chỗ đang hiển thị */
export function setImageWrap(view: EditorView, pos: number, wrap: Wrap) {
  const node = view.state.doc.nodeAt(pos);
  if (!node || node.type.name !== 'image') return;
  const old = (node.attrs.wrap || 'inline') as Wrap;
  const a: Record<string, unknown> = { ...node.attrs, wrap };
  const box = view.nodeDOM(pos) as HTMLElement | null;
  const img = box?.querySelector?.('img') ?? null;
  if (wrap === 'inline') Object.assign(a, { side: 'left', ox: 0, oy: 0, dist: null });
  else {
    const para = paraAt(view, pos);
    if (img && para && (!isAnchored(old) || isFree(old) !== isFree(wrap))) {
      const r = img.getBoundingClientRect(), g = placeIn(view, para.dom, r.left, r.top);
      if (!isAnchored(old) || a.side === 'none') { a.side = 'none'; a.ox = g.x; }
      a.oy = g.y;
    }
    if (isFloat(old) !== isFloat(wrap)) a.dist = null;
    if (img && !a.height) { a.width = Math.round(Number(a.width) || img.offsetWidth); a.height = Math.round(img.offsetHeight); }
  }
  const tr = view.state.tr.setNodeMarkup(pos, undefined, a);
  tr.setSelection(NodeSelection.create(tr.doc, pos));
  view.dispatch(tr);
}
/** Căn ảnh nổi theo cột: trái / giữa / phải */
export function setImageSide(view: EditorView, pos: number, side: Align) {
  const node = view.state.doc.nodeAt(pos);
  if (!node || node.type.name !== 'image') return;
  const tr = view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, side });
  tr.setSelection(NodeSelection.create(tr.doc, pos));
  view.dispatch(tr);
}
/** Đặt ảnh nổi tại điểm màn hình (góc trên-trái ảnh): neo vào đoạn nằm ở chỗ đó, tính lại ox/oy */
function dropImage(view: EditorView, pos: number, box: HTMLElement, left: number, top: number) {
  const node = view.state.doc.nodeAt(pos);
  if (!node) return;
  const root = view.dom as HTMLElement, rr = root.getBoundingClientRect();
  const w = box.getBoundingClientRect().width;
  box.style.pointerEvents = 'none';
  let hit: { pos: number } | null = null;
  try { hit = view.posAtCoords({ left: Math.min(Math.max(left + w / 2, rr.left + 2), rr.right - 2), top: Math.min(Math.max(top + 1, rr.top + 1), rr.bottom - 1) }); } finally { box.style.pointerEvents = ''; }
  const src = paraAt(view, pos);
  let dst = hit ? paraAt(view, hit.pos) : null;
  if (!dst || !src) dst = src;
  if (!dst) return;
  const g = placeIn(view, dst.dom, left, top);
  const attrs = { ...node.attrs, side: 'none', ox: g.x, oy: g.y };
  const tr = view.state.tr;
  let at = pos;
  if (src && dst.start !== src.start) {
    tr.delete(pos, pos + node.nodeSize);
    at = tr.mapping.map(dst.start + 1);
    tr.insert(at, node.type.create(attrs, null, node.marks));
  } else tr.setNodeMarkup(pos, undefined, attrs);
  tr.setSelection(NodeSelection.create(tr.doc, at));
  view.dispatch(tr);
}

/** Khoảng đệm (span rỗng, ẩn khi không dùng) đứng trước mỗi ảnh nổi bao quanh chữ */
function spacerDom() {
  const s = document.createElement('span');
  s.className = 'iw-sp';
  s.setAttribute('contenteditable', 'false');
  s.setAttribute('aria-hidden', 'true');
  s.style.display = 'none';
  return s;
}
function spacerSet(doc: PMNode) {
  const ds: Decoration[] = [];
  doc.descendants((n, pos) => {
    if (n.type.name !== 'image') return true;
    if (isAnchored(n.attrs.wrap) && !isFree(n.attrs.wrap as Wrap)) ds.push(Decoration.widget(pos, spacerDom, { side: -1, key: 'iw-sp', ignoreSelection: true }));
    return false;
  });
  return DecorationSet.create(doc, ds);
}

export const imageWrapKey = new PluginKey<DecorationSet>('imageWrap');
/** Đồng bộ vị trí ảnh nổi, giữ ảnh nổi ở đầu đoạn neo; kéo để di chuyển, phím mũi tên để nhích ảnh nổi */
export function imageWrapPlugin(zoomOf: () => number) {
  return new Plugin<DecorationSet>({
    key: imageWrapKey,
    state: {
      init: (_, s) => spacerSet(s.doc),
      apply: (tr, old) => (tr.docChanged ? spacerSet(tr.doc) : old),
    },
    view: (v) => {
      let raf = requestAnimationFrame(() => syncWrap(v));
      // Ảnh tải xong (biết kích thước thật) thì dàn lại
      const onLoad = (e: Event) => { if ((e.target as HTMLElement)?.tagName === 'IMG') { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => syncWrap(v)); } };
      v.dom.addEventListener('load', onLoad, true);
      return { update: (view) => syncWrap(view), destroy: () => { cancelAnimationFrame(raf); v.dom.removeEventListener('load', onLoad, true); } };
    },
    appendTransaction: (trs, _old, state) => normalize(trs, state),
    props: {
      decorations: (s) => imageWrapKey.getState(s),
      handleKeyDown: (view, e) => {
        const sel = view.state.selection;
        if (!(sel instanceof NodeSelection) || !anchoredImg(sel.node) || !/^Arrow(Left|Right|Up|Down)$/.test(e.key) || e.shiftKey || e.altKey) return false;
        const step = e.ctrlKey || e.metaKey ? 1 : 8;
        const box = view.nodeDOM(sel.from) as HTMLElement | null, img = box?.querySelector?.('img'), para = paraAt(view, sel.from);
        if (!img || !para) return false;
        const r = img.getBoundingClientRect(), g = placeIn(view, para.dom, r.left, r.top);
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        const a = sel.node.attrs;
        const tr = view.state.tr.setNodeMarkup(sel.from, undefined, { ...a, side: dx ? 'none' : a.side, ox: dx ? g.x + dx : a.ox, oy: (+a.oy || 0) + dy });
        tr.setSelection(NodeSelection.create(tr.doc, sel.from));
        view.dispatch(tr);
        return true;
      },
      handleDOMEvents: {
        mousedown: (view, e) => {
          const tg = e.target as HTMLElement;
          if (e.button !== 0 || tg.closest?.('[data-resize-handle]')) return false;
          const img = tg.closest?.('img');
          const box = img?.closest<HTMLElement>('[data-resize-container]');
          if (!img || !box || !view.dom.contains(box)) return false;
          const pos = imagePos(view, box);
          const node = pos == null ? null : view.state.doc.nodeAt(pos);
          if (pos == null || !node || !anchoredImg(node)) return false;
          e.preventDefault();
          view.focus();
          view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)));
          const z = scaleOf(view.dom as HTMLElement) || zoomOf() || 1;
          const x0 = e.clientX, y0 = e.clientY, r0 = img.getBoundingClientRect();
          let dx = 0, dy = 0, moved = false;
          const mv = (ev: MouseEvent) => {
            dx = ev.clientX - x0; dy = ev.clientY - y0;
            if (!moved && Math.abs(dx) + Math.abs(dy) > 3) { moved = true; box.classList.add('iw-dragging'); }
            if (moved) box.style.transform = `translate(${dx / z}px, ${dy / z}px)`;
          };
          const up = () => {
            window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up);
            box.style.transform = ''; box.classList.remove('iw-dragging');
            if (moved) dropImage(view, pos, box, r0.left + dx, r0.top + dy);
          };
          window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up);
          return true;
        },
      },
    },
  });
}

/* ---------------- Ghi .docx: ảnh nổi (wp:anchor) ---------------- */
const EMU = 9525;
/** Khung <wp:anchor> thay cho <wp:inline>; `graphic` là phần <a:graphic>…</a:graphic>. x, y, dist tính bằng px */
export function anchorXml(o: { cx: number; cy: number; id: number; name: string; descr?: string; wrap: Wrap; side?: Side; x?: number; y?: number; dist?: number[]; graphic: string }) {
  const behind = o.wrap === 'behind';
  const side = o.side && o.side !== 'none' ? o.side : null;
  const posH = side ? `<wp:align>${side}</wp:align>` : `<wp:posOffset>${Math.round((o.x ?? 0) * EMU)}</wp:posOffset>`;
  const posV = `<wp:posOffset>${Math.round((o.y ?? 0) * EMU)}</wp:posOffset>`;
  const d = (o.dist ?? defaultDist(o.wrap)).map((v) => Math.max(0, Math.round(v * EMU)));
  const poly = '<wp:wrapPolygon edited="0"><wp:start x="0" y="0"/><wp:lineTo x="0" y="21600"/><wp:lineTo x="21600" y="21600"/><wp:lineTo x="21600" y="0"/><wp:lineTo x="0" y="0"/></wp:wrapPolygon>';
  const wrapEl = o.wrap === 'square' ? '<wp:wrapSquare wrapText="bothSides"/>'
    : o.wrap === 'tight' ? `<wp:wrapTight wrapText="bothSides">${poly}</wp:wrapTight>`
    : o.wrap === 'through' ? `<wp:wrapThrough wrapText="bothSides">${poly}</wp:wrapThrough>`
    : o.wrap === 'topBottom' ? '<wp:wrapTopAndBottom/>' : '<wp:wrapNone/>';
  return `<wp:anchor distT="${d[0]}" distB="${d[2]}" distL="${d[3]}" distR="${d[1]}" simplePos="0" relativeHeight="${behind ? 251658240 : 251659264}" behindDoc="${behind ? 1 : 0}" locked="0" layoutInCell="1" allowOverlap="1">`
    + `<wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column">${posH}</wp:positionH><wp:positionV relativeFrom="paragraph">${posV}</wp:positionV>`
    + `<wp:extent cx="${o.cx}" cy="${o.cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>${wrapEl}`
    + `<wp:docPr id="${o.id}" name="${o.name}"${o.descr ? ` descr="${o.descr}"` : ''}/><wp:cNvGraphicFramePr/>${o.graphic}</wp:anchor>`;
}

/** Đọc kiểu bố trí từ một <wp:anchor> (chuỗi XML). x, y, dist tính bằng px; relH/relV: mốc toạ độ của Word */
export function readAnchor(xml: string): { wrap: Wrap; side: Side; x: number; y: number; dist: number[]; relH: string; relV: string; alignV: string | null } | null {
  if (!/<wp:anchor[\s>]/.test(xml)) return null;
  const head = xml.match(/<wp:anchor[^>]*>/)?.[0] ?? '';
  const behind = /behindDoc="(1|true)"/.test(head);
  const wrap: Wrap = /<wp:wrapSquare/.test(xml) ? 'square' : /<wp:wrapTight/.test(xml) ? 'tight' : /<wp:wrapThrough/.test(xml) ? 'through'
    : /<wp:wrapTopAndBottom/.test(xml) ? 'topBottom' : behind ? 'behind' : 'front';
  const hm = xml.match(/<wp:positionH([^>]*)>([\s\S]*?)<\/wp:positionH>/), vm = xml.match(/<wp:positionV([^>]*)>([\s\S]*?)<\/wp:positionV>/);
  const h = hm?.[2] ?? '', v = vm?.[2] ?? '';
  const al = h.match(/<wp:align>(\w+)</)?.[1];
  const side: Side = !al ? 'none' : al === 'right' || al === 'outside' ? 'right' : al === 'center' ? 'center' : 'left';
  const x = Math.round(+(h.match(/<wp:posOffset>(-?\d+)</)?.[1] ?? 0) / EMU);
  const y = Math.round(+(v.match(/<wp:posOffset>(-?\d+)</)?.[1] ?? 0) / EMU);
  const da = (k: string) => Math.round(+(head.match(new RegExp(`\\b${k}="(\\d+)"`))?.[1] ?? 0) / EMU * 10) / 10;
  return {
    wrap, side, x: al ? 0 : x, y, dist: [da('distT'), da('distR'), da('distB'), da('distL')],
    relH: hm?.[1].match(/relativeFrom="(\w+)"/)?.[1] ?? 'column', relV: vm?.[1].match(/relativeFrom="(\w+)"/)?.[1] ?? 'paragraph',
    alignV: v.match(/<wp:align>(\w+)</)?.[1] ?? null,
  };
}
