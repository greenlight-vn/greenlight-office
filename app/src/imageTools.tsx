// Bộ công cụ sửa ảnh ngay trên trang, dùng chung cho cửa sổ Ảnh (ImageWindow.tsx) và ảnh trong Bảng tính, Văn bản (ImageEditor.tsx):
// cột công cụ bên trái (ImageToolStrip), thanh tùy chọn nằm ngang của công cụ đang chọn (ImageToolBar), vùng ảnh (ImageToolStage).
import { useEffect, useReducer, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { t } from './i18n';
import {
  applyAdjust, applyFrame, adjustFilter, autoRemoveBackground, clone, crop, framedSize, frameUnit, keepInk, NO_ADJUST, PICTURE_STYLES, removeColor, resize, rotate,
  type Adjust, type FrameStyle,
} from './imageOps';

export type DrawTool = 'arrow' | 'line' | 'rect' | 'ellipse' | 'pen' | 'marker' | 'text';
export type ImageTool = 'crop' | 'rotate' | 'resize' | 'adjust' | 'background' | 'style' | DrawTool;
type Pt = { x: number; y: number };
type Rect = Pt & { w: number; h: number };

const DRAW: DrawTool[] = ['arrow', 'line', 'rect', 'ellipse', 'pen', 'marker', 'text'];
const isDraw = (k: ImageTool | null): k is DrawTool => DRAW.includes(k as DrawTool);
const COLORS = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa', '#000000', '#ffffff'];
const ASPECTS: [string, number][] = [['Free', 0], ['1:1', 1], ['4:3', 4 / 3], ['3:4', 3 / 4], ['16:9', 16 / 9], ['3:2', 3 / 2]];
const NO_FRAME: FrameStyle = { border: 0, color: '#ffffff', radius: 0, shadow: 0 };
const ADJUST_PRESETS: [string, Adjust][] = [
  ['Normal', NO_ADJUST], ['Black & White', { ...NO_ADJUST, grayscale: 100, contrast: 115 }], ['Sepia', { ...NO_ADJUST, sepia: 80 }],
  ['Brighter', { ...NO_ADJUST, brightness: 125 }], ['Vivid', { ...NO_ADJUST, saturate: 160, contrast: 110 }],
  ['Washout', { ...NO_ADJUST, brightness: 150, contrast: 50 }], ['Sharper text (scan)', { ...NO_ADJUST, contrast: 170, brightness: 110, grayscale: 100 }],
];
const MAX_SIDE = 10000;

const VIEW_ICON = 'M5 3l14 8-6 2-2 6z';
const TOOLS: { k: ImageTool; label: string; icon: string }[] = [
  { k: 'crop', label: 'Crop', icon: 'M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14' },
  { k: 'rotate', label: 'Rotate', icon: 'M20 10a8 8 0 1 0 0 5M20 3v7h-7' },
  { k: 'resize', label: 'Resize', icon: 'M4 14v6h6M20 10V4h-6M14 10l6-6M10 14l-6 6' },
  { k: 'adjust', label: 'Corrections', icon: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4' },
  { k: 'background', label: 'Remove Background', icon: 'M4 4h16v16H4zM4 12h8v8H4zM12 4h8v8h-8z' },
  { k: 'style', label: 'Picture Styles', icon: 'M3 5h18v14H3zM7 9h10v6H7z' },
  { k: 'arrow', label: 'Arrow', icon: 'M5 19L19 5M10 5h9v9' },
  { k: 'line', label: 'Line', icon: 'M5 19L19 5' },
  { k: 'rect', label: 'Rectangle', icon: 'M4 6h16v12H4z' },
  { k: 'ellipse', label: 'Oval', icon: 'M12 6c5 0 9 2.7 9 6s-4 6-9 6-9-2.7-9-6 4-6 9-6z' },
  { k: 'pen', label: 'Pen', icon: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4' },
  { k: 'marker', label: 'Highlighter', icon: 'M14 4l6 6-8 8H6v-6zM11 7l6 6M3 21h8' },
  { k: 'text', label: 'Text', icon: 'M5 7V5h14v2M12 5v14M9 19h6' },
];
const Svg = ({ d }: { d: string }) => (
  <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
);

/** Thao tác đang làm dở của công cụ hiện tại, chưa ghi vào ảnh */
interface Draft {
  base: HTMLCanvasElement | null; tool: ImageTool | null;
  crop: Rect; angle: number; size: { w: number; h: number }; adj: Adjust; frame: FrameStyle;
  text: (Pt & { v: string }) | null;
  /** Nét đang vẽ; drawn: đã nhả chuột, chờ ghi vào ảnh ngay sau khi khung hình hiện xong */
  pts: Pt[] | null; drawn: boolean;
}
const freshDraft = (base: HTMLCanvasElement | null, tool: ImageTool | null): Draft => {
  const w = base?.width ?? 0, h = base?.height ?? 0;
  return { base, tool, crop: { x: 0, y: 0, w, h }, angle: 0, size: { w, h }, adj: NO_ADJUST, frame: NO_FRAME, text: null, pts: null, drawn: false };
};
const same = (a: object, b: object) => JSON.stringify(a) === JSON.stringify(b);
const hasFrame = (f: FrameStyle) => !!(f.border || f.radius || f.shadow);
/** Nét vẽ và cỡ chữ tính theo cạnh ngắn của ảnh, nên không đổi theo mức thu phóng */
const unit = (c: { width: number; height: number }) => Math.max(1, Math.min(c.width, c.height) / 500);

export interface ImageToolsOptions {
  /** Ảnh hiện tại. Ảnh mới (sau mỗi lần ghi, hoàn tác) thì thao tác dở được bỏ */
  base: HTMLCanvasElement | null;
  /** false: ảnh đang hiện chưa phải ảnh mới nhất (đang giải mã sau hoàn tác), tạm không nhận thao tác */
  ready?: boolean;
  tool: ImageTool | null;
  setTool: (k: ImageTool | null) => void;
  /** opaque: chắc chắn không sinh ra vùng trong suốt mới (vẽ, gõ chữ), khỏi phải dò lại cả ảnh */
  commit: (out: HTMLCanvasElement, opaque?: boolean) => void;
  /** Bắt đầu có thao tác dở: đánh dấu tệp chưa lưu */
  onPending?: () => void;
}

export function useImageTools({ base, ready = true, tool, setTool, commit, onPending }: ImageToolsOptions) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const ref = useRef<Draft>(null as unknown as Draft);
  if (!ref.current || ref.current.base !== base || ref.current.tool !== tool) ref.current = freshDraft(base, tool);
  const d = ref.current;

  // Lựa chọn được giữ lại khi đổi công cụ
  const [aspect, setAspectState] = useState(0);
  const [keepRatio, setKeepRatio] = useState(true);
  const [tolerance, setTolerance] = useState(18);
  const [everywhere, setEverywhere] = useState(false);
  const [ink, setInk] = useState(70);
  const [color, setColor] = useState(COLORS[0]);
  const [width, setWidth] = useState(4);
  const [fontSize, setFontSize] = useState(28);

  const pendingOf = (x: Draft) => {
    if (!x.base) return false;
    const { width: W, height: H } = x.base;
    switch (x.tool) {
      case 'crop': return x.crop.w < W - 1 || x.crop.h < H - 1;
      case 'rotate': return !!x.angle;
      case 'resize': return x.size.w !== W || x.size.h !== H;
      case 'adjust': return !same(x.adj, NO_ADJUST);
      case 'style': return hasFrame(x.frame);
      case 'text': return !!x.text?.v.trim();
      default: return !!x.pts && x.drawn;
    }
  };
  const set = (p: Partial<Draft>) => {
    const was = pendingOf(ref.current);
    ref.current = { ...ref.current, ...p };
    if (!was && pendingOf(ref.current)) onPending?.();
    redraw();
  };

  const result = (x: Draft): HTMLCanvasElement | null => {
    if (!x.base || !pendingOf(x)) return null;
    switch (x.tool) {
      case 'crop': return crop(x.base, x.crop.x, x.crop.y, x.crop.w, x.crop.h);
      case 'rotate': return rotate(x.base, x.angle);
      case 'resize': return resize(x.base, x.size.w, x.size.h);
      case 'adjust': return applyAdjust(x.base, x.adj);
      case 'style': return applyFrame(x.base, x.frame);
      case 'text': return drawText(x.base, x.text!, color, fontSize);
      default: {
        if (!isDraw(x.tool)) return null;
        const out = clone(x.base);
        const stroke: Stroke = { tool: x.tool, pts: x.pts!, color, width };
        drawStroke(out.getContext('2d')!, stroke, out);
        strokeOf.set(out, { from: x.base, stroke });
        return out;
      }
    }
  };
  /** Ghi thao tác đang dở vào ảnh (nút Áp dụng, đổi công cụ, Lưu, In...) */
  const flush = () => {
    const x = ref.current, out = result(x);
    ref.current = freshDraft(x.base, x.tool);
    if (out) commit(out, isDraw(x.tool));
    redraw();
  };
  // Nhả chuột: nét vẽ vẫn hiện như cũ, việc chép ảnh lớn dời sang sau khung hình đó nên không thấy khựng
  const flushRef = useRef(flush);
  useEffect(() => { flushRef.current = flush; });
  useEffect(() => {
    if (!d.drawn) return;
    let timer = 0;
    const frame = requestAnimationFrame(() => { timer = window.setTimeout(() => { if (ref.current.drawn) flushRef.current(); }); });
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [d.drawn]);
  const cancel = () => { ref.current = freshDraft(ref.current.base, ref.current.tool); redraw(); };
  const pick = (k: ImageTool | null) => { flush(); setTool(k); };
  /** Thao tác làm ngay, không có bước xem trước */
  const run = (fn: (c: HTMLCanvasElement) => HTMLCanvasElement) => {
    const b = ref.current.base;
    if (b && ready) { ref.current = freshDraft(b, ref.current.tool); commit(fn(b)); }
  };

  const setAspect = (a: number) => {
    setAspectState(a);
    if (!base || !a) return;
    let w = base.width, h = w / a;
    if (h > base.height) { h = base.height; w = h * a; }
    set({ crop: { x: (base.width - w) / 2, y: (base.height - h) / 2, w, h } });
  };
  const clampSide = (n: number) => Math.max(1, Math.min(MAX_SIDE, Math.round(n) || 1));
  const setSide = (side: 'w' | 'h', v: number) => {
    if (!base) return;
    const s = { ...d.size, [side]: clampSide(v) };
    if (keepRatio) {
      if (side === 'w') s.h = clampSide((s.w * base.height) / base.width); else s.w = clampSide((s.h * base.width) / base.height);
    }
    set({ size: s });
  };

  // Kích thước phần đang hiện (xoay lệch, thêm khung thì ảnh to ra)
  let view = { w: base?.width ?? 0, h: base?.height ?? 0 };
  if (d.tool === 'rotate' && d.angle) {
    const r = (d.angle * Math.PI) / 180, s = Math.abs(Math.sin(r)), c = Math.cos(r);
    view = { w: view.w * c + view.h * s, h: view.w * s + view.h * c };
  } else if (d.tool === 'resize') view = d.size;
  else if (base && d.tool === 'style' && hasFrame(d.frame)) view = framedSize(base, d.frame);

  return {
    base, ready, tool, draft: d, view, pending: pendingOf(d), set, flush, cancel, pick, run,
    aspect, setAspect, keepRatio, setKeepRatio, setSide, tolerance, setTolerance, everywhere, setEverywhere, ink, setInk,
    color, setColor, width, setWidth, fontSize, setFontSize, commit,
    current: () => ref.current,
  };
}
export type ImageTools = ReturnType<typeof useImageTools>;

/* ================= Phím tắt khi đang chọn công cụ ================= */
/** Ô đang gõ chữ hoặc số (thanh trượt, ô màu, ô đánh dấu không tính) */
export const isTyping = (el: EventTarget | null) => el instanceof HTMLElement
  && (el.isContentEditable || el.tagName === 'TEXTAREA' || (el instanceof HTMLInputElement && !['range', 'color', 'checkbox', 'button'].includes(el.type)));

/** Enter: áp dụng; Esc: bỏ thao tác dở. Trả về true nếu đã xử lý. */
export function imageToolKey(tools: ImageTools, e: KeyboardEvent): boolean {
  if (!tools.tool || !tools.pending || e.ctrlKey || e.metaKey || e.altKey) return false;
  if (e.target instanceof HTMLTextAreaElement) return false;
  if (e.key === 'Escape') { tools.cancel(); return true; }
  if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) { tools.flush(); return true; }
  return false;
}

/* ================= Cột công cụ bên trái ================= */
export function ImageToolStrip({ tools, disabled, viewTool }: { tools: ImageTools; disabled?: boolean; viewTool?: boolean }) {
  const btn = (k: ImageTool | null, label: string, icon: string) => (
    <button key={label} className={`it-tool ${tools.tool === k ? 'on' : ''}`} aria-pressed={tools.tool === k} title={t(label)} disabled={disabled} data-tool={k ?? 'view'}
      onMouseDown={(e) => e.preventDefault()} onClick={() => tools.pick(k)}><Svg d={icon} /><span>{t(label)}</span></button>
  );
  return (
    <div className="it-strip" role="toolbar" aria-orientation="vertical" aria-label={t('Picture Tools')}>
      {viewTool && <>{btn(null, 'View picture', VIEW_ICON)}<div className="it-line" /></>}
      {TOOLS.filter((x) => !isDraw(x.k)).map((x) => btn(x.k, x.label, x.icon))}
      <div className="it-line" />
      {TOOLS.filter((x) => isDraw(x.k)).map((x) => btn(x.k, x.label, x.icon))}
    </div>
  );
}

/* ================= Thanh tùy chọn nằm ngang ================= */
function Slider({ label, v, set, min, max, unit: u = '%' }: { label: string; v: number; set: (n: number) => void; min: number; max: number; unit?: string }) {
  return (
    <label className="it-slider"><span>{t(label)}</span>
      <input type="range" min={min} max={max} value={v} onChange={(e) => set(+e.target.value)} /><b>{v}{u}</b></label>
  );
}

export function ImageToolBar({ tools, end }: { tools: ImageTools; end?: ReactNode }) {
  const { draft: d, base } = tools;
  const info = TOOLS.find((x) => x.k === tools.tool);
  // Bấm nút trên thanh không làm ô chữ đang gõ trên ảnh mất con trỏ
  const keep = { onMouseDown: (e: React.MouseEvent) => e.preventDefault() };
  const chip = (label: string, on: boolean, fn: () => void) => <button key={label} className={`it-chip ${on ? 'on' : ''}`} {...keep} onClick={fn}>{label}</button>;
  let body: ReactNode = <span className="muted">{t('Choose a tool on the left to edit this picture.')}</span>;
  let apply = false;
  if (base) switch (tools.tool) {
    case 'crop': apply = true; body = <>
      {ASPECTS.map(([l, a]) => chip(l === 'Free' ? t('Free') : l, tools.aspect === a, () => tools.setAspect(a)))}
      <b className="it-num">{Math.round(d.crop.w)} × {Math.round(d.crop.h)} px</b>
      <span className="muted">{t('Drag the handles or draw a new area on the picture.')}</span>
    </>; break;
    case 'rotate': apply = true; body = <Slider label="Straighten" v={d.angle} set={(angle) => tools.set({ angle })} min={-45} max={45} unit="°" />; break;
    case 'resize': apply = true; body = <>
      <label className="it-field">{t('Width (px)')}<input type="number" min={1} max={MAX_SIDE} value={d.size.w} onChange={(e) => tools.setSide('w', +e.target.value)} /></label>
      <label className="it-field">{t('Height (px)')}<input type="number" min={1} max={MAX_SIDE} value={d.size.h} onChange={(e) => tools.setSide('h', +e.target.value)} /></label>
      <label className="it-check"><input type="checkbox" checked={tools.keepRatio} onChange={(e) => tools.setKeepRatio(e.target.checked)} />{t('Keep aspect ratio')}</label>
      {[0.25, 0.5, 0.75, 1.5, 2].map((f) => {
        const s = { w: Math.min(MAX_SIDE, Math.max(1, Math.round(base.width * f))), h: Math.min(MAX_SIDE, Math.max(1, Math.round(base.height * f))) };
        return chip(`${f * 100}%`, same(s, d.size), () => tools.set({ size: s }));
      })}
    </>; break;
    case 'adjust': apply = true; body = <>
      <div className="it-row">{ADJUST_PRESETS.map(([l, a]) => chip(t(l), same(a, d.adj), () => tools.set({ adj: a })))}</div>
      <div className="it-row">
        {([['Brightness', 'brightness', 20, 200], ['Contrast', 'contrast', 20, 200], ['Saturation', 'saturate', 0, 250], ['Grayscale', 'grayscale', 0, 100], ['Sepia', 'sepia', 0, 100], ['Blur', 'blur', 0, 10]] as [string, keyof Adjust, number, number][])
          .map(([l, k, min, max]) => <Slider key={k} label={l} v={d.adj[k]} set={(v) => tools.set({ adj: { ...d.adj, [k]: v } })} min={min} max={max} unit={k === 'blur' ? 'px' : '%'} />)}
        <Slider label="Transparency" v={100 - d.adj.opacity} set={(v) => tools.set({ adj: { ...d.adj, opacity: 100 - v } })} min={0} max={90} />
      </div>
    </>; break;
    case 'background': body = <>
      <button className="btn primary" {...keep} onClick={() => tools.run((c) => autoRemoveBackground(c, tools.tolerance))}>{t('Remove Background Automatically')}</button>
      <Slider label="Tolerance" v={tools.tolerance} set={tools.setTolerance} min={1} max={60} />
      <label className="it-check"><input type="checkbox" checked={tools.everywhere} onChange={(e) => tools.setEverywhere(e.target.checked)} />{t('Remove that color everywhere (not only the touching area)')}</label>
      <span className="muted">{t('Click on the picture to remove that color')}</span>
      <i className="it-vline" />
      <span title={t('Keeps only the ink and makes the paper transparent.')}>{t('Signature / stamp scan')}:</span>
      <Slider label="Paper brightness" v={tools.ink} set={tools.setInk} min={30} max={95} />
      <button className="btn" {...keep} title={t('Keeps only the ink and makes the paper transparent.')} onClick={() => tools.run((c) => keepInk(c, tools.ink))}>{t('Keep ink only')}</button>
    </>; break;
    case 'style': apply = true; body = <>
      {PICTURE_STYLES.map((s) => chip(t(s.label), same(s.s, d.frame), () => tools.set({ frame: s.s })))}
      {chip(t('None'), !hasFrame(d.frame), () => tools.set({ frame: NO_FRAME }))}
      <Slider label="Border" v={d.frame.border} set={(border) => tools.set({ frame: { ...d.frame, border } })} min={0} max={30} unit="px" />
      <label className="it-field">{t('Border color')}<input type="color" value={d.frame.color} onChange={(e) => tools.set({ frame: { ...d.frame, color: e.target.value } })} /></label>
      <Slider label="Rounded corners" v={d.frame.radius} set={(radius) => tools.set({ frame: { ...d.frame, radius } })} min={0} max={50} />
      <Slider label="Shadow" v={d.frame.shadow} set={(shadow) => tools.set({ frame: { ...d.frame, shadow } })} min={0} max={30} unit="px" />
    </>; break;
    case null: break;
    default: apply = tools.tool === 'text'; body = <>
      <span className="it-colors">
        {COLORS.map((c) => <button key={c} className={`it-swatch ${c === tools.color ? 'on' : ''}`} style={{ background: c }} title={c} {...keep} onClick={() => tools.setColor(c)} />)}
        <input type="color" value={tools.color} onChange={(e) => tools.setColor(e.target.value)} title={t('More Colors…')} />
      </span>
      {tools.tool === 'text'
        ? <Slider label="Font size" v={tools.fontSize} set={tools.setFontSize} min={10} max={96} unit="px" />
        : <Slider label="Line width" v={tools.width} set={tools.setWidth} min={1} max={24} unit="px" />}
      <span className="muted">{tools.tool === 'text' ? t('Click on the picture where the text should go.') : t('Drag on the picture to draw.')}</span>
    </>;
  }
  return (
    <div className="it-bar" role="toolbar" aria-label={info ? t(info.label) : t('Picture Tools')}>
      {info && <b className="it-name">{t(info.label)}</b>}
      <div className={`it-opts ${tools.tool ? `for-${tools.tool}` : ''}`}>{body}</div>
      {apply && <span className="it-act">
        <button className="btn" {...keep} disabled={!tools.pending} title="Esc" onClick={tools.cancel}>{t('Cancel')}</button>
        <button className="btn primary" {...keep} disabled={!tools.pending} title="Enter" onClick={tools.flush}>{t('Apply')}</button>
      </span>}
      {end}
    </div>
  );
}

/* ================= Vùng ảnh ================= */
export function ImageToolStage({ tools, zoom }: { tools: ImageTools; zoom: number }) {
  const { base, draft: d, view, color, width } = tools;
  const stage = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), ink = useRef<HTMLCanvasElement>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const cssW = Math.max(1, Math.round(view.w * zoom)), cssH = Math.max(1, Math.round(view.h * zoom));

  // Ảnh chụp vài chục megapixel vẫn phải theo kịp chuột, nên:
  // - chỉ vẽ ở độ phân giải đang hiện (không quá cỡ thật), từ một bản thu nhỏ được giữ lại;
  // - canvas chỉ to bằng phần ảnh nhìn thấy (thêm một dải quanh mép để cuộn không hở). Một canvas to bằng cả ảnh làm mọi khung hình
  //   chậm hẳn trên máy không có card đồ họa, kể cả khi canvas đó đứng yên;
  // - nét đang kéo nằm ở canvas riêng (ink), canvas ảnh bên dưới không phải vẽ lại.
  /** Phần ảnh nhìn thấy, tính theo điểm ảnh của canvas (s điểm trên một px màn hình) */
  const visible = (s: number, W: number, H: number, margin: number) => {
    const r = stage.current!.getBoundingClientRect(), a = (stage.current!.closest('.doc-area, .ie-area') ?? document.body).getBoundingClientRect();
    const lo = (v: number, max: number) => Math.max(0, Math.min(max - 1, Math.floor((v - margin) * s)));
    const hi = (v: number, max: number) => Math.max(1, Math.min(max, Math.ceil((v + margin) * s)));
    const x = lo(a.left - r.left, W), y = lo(a.top - r.top, H);
    return { x, y, w: Math.max(1, hi(a.right - r.left, W) - x), h: Math.max(1, hi(a.bottom - r.top, H) - y) };
  };
  const place = (c: HTMLCanvasElement, v: Rect, s: number) => {
    if (c.width !== v.w || c.height !== v.h) { c.width = v.w; c.height = v.h; }
    Object.assign(c.style, { left: `${v.x / s}px`, top: `${v.y / s}px`, width: `${v.w / s}px`, height: `${v.h / s}px` });
  };
  useEffect(() => {
    const a = stage.current?.closest('.doc-area, .ie-area');
    if (!a) return;
    a.addEventListener('scroll', redraw, { passive: true });
    return () => a.removeEventListener('scroll', redraw);
  }, []);
  const small = useRef<{ of: HTMLCanvasElement; k: number; canvas: HTMLCanvasElement } | null>(null);
  const painted = useRef('');
  const paintedBase = useRef<HTMLCanvasElement | null>(null);
  /** Ảnh ở tỉ lệ k. exact = false: dùng lại được bản lớn hơn một chút, cho lúc mức thu phóng đổi liên tục theo thanh trượt */
  const scaled = (img: HTMLCanvasElement, k: number, exact: boolean) => {
    if (k >= 1) return img;
    const s = small.current, drawn = strokeOf.get(img);
    if (s && s.of !== img && drawn?.from === s.of && s.k === k) { // vừa vẽ thêm một nét: thêm nét đó vào bản thu nhỏ, khỏi thu nhỏ lại cả ảnh
      const g = s.canvas.getContext('2d')!;
      g.setTransform(s.canvas.width / img.width, 0, 0, s.canvas.height / img.height, 0, 0);
      drawStroke(g, drawn.stroke, img);
      s.of = img;
    }
    if (s?.of === img && (s.k === k || (!exact && s.k > k && s.k < k * 1.7))) return s.canvas;
    const kk = exact ? k : Math.min(1, k * 1.2);
    small.current = { of: img, k: kk, canvas: resize(img, img.width * kk, img.height * kk) };
    return small.current.canvas;
  };
  useEffect(() => {
    const c = canvas.current;
    if (!c || !base) return;
    const k = Math.min(1, zoom * (window.devicePixelRatio || 1), d.tool === 'resize' ? base.width / view.w : 1);
    const w = Math.max(1, Math.round(view.w * k)), h = Math.max(1, Math.round(view.h * k));
    const angle = d.tool === 'rotate' ? d.angle : 0, frame = d.tool === 'style' && hasFrame(d.frame) ? d.frame : null;
    const px = w / cssW, v = visible(px, w, h, 200);
    const key = JSON.stringify([w, h, px, v, angle, frame]);
    if (paintedBase.current === base && painted.current === key) return;
    painted.current = key; paintedBase.current = base;
    place(c, v, px);
    const g = c.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, v.w, v.h);
    g.translate(-v.x, -v.y);
    g.imageSmoothingQuality = 'high';
    if (angle) {
      g.translate(w / 2, h / 2); g.rotate((angle * Math.PI) / 180);
      g.drawImage(scaled(base, k, false), (-base.width * k) / 2, (-base.height * k) / 2, base.width * k, base.height * k);
    } else if (frame) {
      const s = scaled(base, k, false);
      g.drawImage(applyFrame(s, frame, (frameUnit(base) * s.width) / base.width), 0, 0, w, h);
    } else g.drawImage(d.tool === 'resize' ? base : scaled(base, k, true), 0, 0, w, h);
  });
  // Nét đang vẽ
  useEffect(() => {
    const c = ink.current;
    if (!c || !base) return;
    if (!d.pts || !isDraw(d.tool)) { if (c.width > 1) c.width = c.height = 1; return; }
    const dpr = window.devicePixelRatio || 1, v = visible(dpr, Math.ceil(cssW * dpr), Math.ceil(cssH * dpr), 0);
    place(c, v, dpr);
    const g = c.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, v.w, v.h);
    g.setTransform(zoom * dpr, 0, 0, zoom * dpr, -v.x, -v.y);
    drawStroke(g, { tool: d.tool, pts: d.pts, color, width }, base);
  });

  /* ----- Chuột, bút, ngón tay trên ảnh ----- */
  const toImg = (e: { clientX: number; clientY: number }): Pt => {
    const r = stage.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * view.w) / r.width, y: ((e.clientY - r.top) * view.h) / r.height };
  };
  const drag = useRef<{ kind: string; id: number; from: Pt; r0: Rect } | null>(null);
  const down = (e: React.PointerEvent<HTMLElement>, kind: string) => {
    if (!base || !tools.ready || !tools.tool || e.button !== 0 || drag.current) return;
    if (e.target instanceof HTMLTextAreaElement) return;
    e.stopPropagation();
    if (tools.current().drawn) flushSync(() => tools.flush()); // vẽ liền tay: ghi nét trước xong rồi mới bắt đầu nét này
    const p = toImg(e);
    if (tools.tool === 'background') { tools.run((c) => removeColor(c, { seeds: [[p.x, p.y]], tolerance: tools.tolerance, contiguous: !tools.everywhere })); return; }
    if (tools.tool === 'text') {
      if (tools.pending) tools.flush(); else tools.set({ text: { ...p, v: '' } });
      return;
    }
    if (tools.tool !== 'crop' && !isDraw(tools.tool)) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { kind, id: e.pointerId, from: p, r0: d.crop };
    if (tools.tool !== 'crop') tools.set({ pts: [p] });
  };
  const move = (e: React.PointerEvent) => {
    const g = drag.current;
    if (!g || g.id !== e.pointerId || !base) return;
    const p = toImg(e);
    if (g.kind === 'new' && Math.hypot(p.x - g.from.x, p.y - g.from.y) * zoom < 4 && same(d.crop, g.r0) && tools.tool === 'crop') return; // bấm nhầm, chưa kéo
    if (tools.tool === 'crop') tools.set({ crop: dragCrop(g.kind, g.r0, g.from, p, base.width, base.height, tools.aspect) });
    else {
      // Bút: lấy cả các điểm trình duyệt gộp lại giữa hai khung hình để nét tay không bị gãy
      const more = tools.tool === 'pen' || tools.tool === 'marker' ? e.nativeEvent.getCoalescedEvents?.() ?? [] : [];
      tools.set({ pts: [...(tools.current().pts ?? []), ...(more.length ? more.map(toImg) : [p])] });
    }
  };
  const up = (e: React.PointerEvent) => {
    const g = drag.current;
    if (!g || g.id !== e.pointerId) return;
    drag.current = null;
    const { pts, tool } = tools.current();
    if (e.type === 'pointercancel') { if (pts) tools.set({ pts: null }); return; }
    if (!pts || !isDraw(tool)) return;
    // Bấm mà không kéo thì không để lại hình nào (riêng bút thì chấm một điểm)
    const far = pts.some((q) => Math.hypot(q.x - pts[0].x, q.y - pts[0].y) * zoom > 3);
    if (!far && tool !== 'pen') { tools.set({ pts: null }); return; }
    tools.set({ drawn: true });
  };
  const on = { onPointerMove: move, onPointerUp: up, onPointerCancel: up };

  const k = (n: number) => n * zoom;
  const r = d.crop;
  const cursor: CSSProperties['cursor'] = !tools.tool ? undefined : tools.tool === 'background' ? 'cell' : tools.tool === 'text' ? 'text' : tools.tool === 'crop' || isDraw(tools.tool) ? 'crosshair' : undefined;
  return (
    <div className="it-stage" ref={stage} style={{ width: cssW, height: cssH, touchAction: tools.tool === 'crop' || isDraw(tools.tool) ? 'none' : undefined }}
      onMouseDown={(e) => { if (tools.tool && !(e.target instanceof HTMLTextAreaElement)) e.preventDefault(); /* không cướp con trỏ của ô chữ */ }}>
      {/* Khi cắt, nhấn ngay ngoài mép ảnh vẫn bắt đầu vẽ vùng mới */}
      {tools.tool === 'crop' && <div className="it-around" onPointerDown={(e) => down(e, 'new')} {...on} />}
      <canvas ref={canvas} className="it-canvas" style={{ filter: d.tool === 'adjust' ? adjustFilter({ ...d.adj, blur: d.adj.blur * zoom }) : undefined }} />
      <canvas ref={ink} className="it-ink" width={1} height={1} />
      <div className="it-hit" style={{ cursor }} onPointerDown={(e) => down(e, 'new')} {...on} />
      {tools.tool === 'crop' && base && <>
        <div className="it-shade"><div style={{ left: k(r.x), top: k(r.y), width: k(r.w), height: k(r.h) }} /></div>
        <div className="it-crop" style={{ left: k(r.x), top: k(r.y), width: k(r.w), height: k(r.h) }}
          onPointerDown={(e) => down(e, r.w >= base.width - 1 && r.h >= base.height - 1 ? 'new' : 'move')} {...on}>
          {['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se'].map((h) => <i key={h} className={`h-${h}`} onPointerDown={(e) => down(e, h)} />)}
        </div>
      </>}
      {d.text && base && (
        <textarea autoFocus className="it-text" value={d.text.v} placeholder={t('Type, then press Enter')} rows={Math.max(1, d.text.v.split('\n').length)}
          style={{ left: k(d.text.x), top: k(d.text.y), color, fontSize: k(tools.fontSize * unit(base)) }}
          onChange={(e) => tools.set({ text: { ...tools.current().text!, v: e.target.value } })}
          onBlur={(e) => { if (!(e.relatedTarget as HTMLElement | null)?.closest?.('.it-bar')) tools.flush(); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); tools.flush(); }
            if (e.key === 'Escape') { e.stopPropagation(); tools.cancel(); }
          }} />
      )}
    </div>
  );
}

/** Vùng cắt mới khi kéo: vẽ vùng mới, di chuyển, hoặc kéo một trong 8 nút. Luôn nằm trong ảnh; có tỉ lệ thì giữ đúng tỉ lệ. */
function dragCrop(kind: string, r0: Rect, from: Pt, to: Pt, W: number, H: number, aspect: number): Rect {
  const lim = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  if (kind === 'move') return { ...r0, x: lim(r0.x + to.x - from.x, 0, W - r0.w), y: lim(r0.y + to.y - from.y, 0, H - r0.h) };
  const min = Math.min(10, W, H);
  let ax: number, ay: number, w: number, h: number, sx: number, sy: number; // (ax, ay): góc đứng yên; sx, sy: hướng kéo
  if (kind === 'new') {
    ax = lim(from.x, 0, W); ay = lim(from.y, 0, H);
    sx = to.x < ax ? -1 : 1; sy = to.y < ay ? -1 : 1;
    w = Math.abs(lim(to.x, 0, W) - ax); h = Math.abs(lim(to.y, 0, H) - ay);
  } else {
    sx = kind.includes('w') ? -1 : 1; sy = kind.includes('n') ? -1 : 1;
    ax = sx < 0 ? r0.x + r0.w : r0.x; ay = sy < 0 ? r0.y + r0.h : r0.y;
    w = /[we]/.test(kind) ? r0.w + sx * (to.x - from.x) : r0.w;
    h = /[ns]/.test(kind) ? r0.h + sy * (to.y - from.y) : r0.h;
  }
  const maxW = sx < 0 ? ax : W - ax, maxH = sy < 0 ? ay : H - ay;
  w = lim(w, Math.min(min, maxW), maxW); h = lim(h, Math.min(min, maxH), maxH);
  if (aspect) {
    if (kind === 'n' || kind === 's') w = h * aspect; else h = w / aspect;
    if (w > maxW) { w = maxW; h = w / aspect; }
    if (h > maxH) { h = maxH; w = h * aspect; }
  }
  return { x: sx < 0 ? ax - w : ax, y: sy < 0 ? ay - h : ay, w, h };
}

function drawText(base: HTMLCanvasElement, text: Pt & { v: string }, color: string, fontSize: number) {
  const c = clone(base), g = c.getContext('2d')!;
  const fs = Math.max(1, Math.round(fontSize * unit(base)));
  g.font = `600 ${fs}px "Segoe UI", Arial, sans-serif`; g.textBaseline = 'top'; g.fillStyle = color;
  g.lineWidth = Math.max(2, fs / 8); g.strokeStyle = color === '#ffffff' ? '#000' : '#fff'; g.lineJoin = 'round';
  text.v.split('\n').forEach((ln, i) => { const y = text.y + i * fs * 1.2; g.strokeText(ln, text.x, y); g.fillText(ln, text.x, y); });
  return c;
}

interface Stroke { tool: DrawTool; pts: Pt[]; color: string; width: number }
/** Ảnh này là ảnh trước đó thêm đúng một nét (để cập nhật bản thu nhỏ mà không phải thu nhỏ lại cả ảnh) */
const strokeOf = new WeakMap<HTMLCanvasElement, { from: HTMLCanvasElement; stroke: Stroke }>();
const drawStroke = (g: CanvasRenderingContext2D, s: Stroke, img: HTMLCanvasElement) => drawShape(g, s.tool, s.pts, s.color, s.width * unit(img), unit(img));

/** Vẽ một nét/hình ghi chú. lw: độ dày nét, k: đơn vị theo cỡ ảnh (đầu mũi tên) */
function drawShape(g: CanvasRenderingContext2D, tool: DrawTool, pts: Pt[], color: string, lw: number, k: number) {
  g.save();
  g.strokeStyle = color; g.fillStyle = color; g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round';
  const a = pts[0], b = pts[pts.length - 1];
  g.beginPath();
  switch (tool) {
    case 'pen': case 'marker':
      if (tool === 'marker') { g.globalAlpha = 0.4; g.lineWidth = lw * 4; g.lineCap = 'butt'; }
      g.moveTo(a.x, a.y);
      if (pts.length === 1) g.lineTo(a.x, a.y);
      pts.slice(1).forEach((p) => g.lineTo(p.x, p.y));
      g.stroke(); break;
    case 'line': g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); break;
    case 'arrow': {
      const ang = Math.atan2(b.y - a.y, b.x - a.x), head = Math.max(10 * k, lw * 4);
      g.moveTo(a.x, a.y); g.lineTo(b.x - Math.cos(ang) * head * 0.6, b.y - Math.sin(ang) * head * 0.6); g.stroke();
      g.beginPath(); g.moveTo(b.x, b.y);
      g.lineTo(b.x - head * Math.cos(ang - 0.45), b.y - head * Math.sin(ang - 0.45));
      g.lineTo(b.x - head * Math.cos(ang + 0.45), b.y - head * Math.sin(ang + 0.45));
      g.closePath(); g.fill(); break;
    }
    case 'rect': g.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y)); break;
    case 'ellipse': g.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2 || 1, Math.abs(b.y - a.y) / 2 || 1, 0, 0, Math.PI * 2); g.stroke(); break;
  }
  g.restore();
}
