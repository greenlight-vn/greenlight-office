// Hộp chỉnh sửa ảnh (dùng chung cho Word và Excel): cắt, xoay/lật, tách nền, ghi chú (vẽ, mũi tên, khung, chữ),
// chỉnh màu và khung ảnh. Mọi thao tác có Hoàn tác/Làm lại trong hộp.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { t } from './i18n';
import {
  toCanvas, clone, rotate, flip, crop, applyAdjust, adjustFilter, NO_ADJUST, type Adjust,
  removeColor, autoRemoveBackground, keepInk, applyFrame, PICTURE_STYLES, type FrameStyle, toDataUrl,
} from './imageOps';

export type EditMode = 'crop' | 'rotate' | 'background' | 'draw' | 'adjust' | 'style';
type DrawTool = 'pen' | 'marker' | 'line' | 'arrow' | 'rect' | 'ellipse' | 'text';
const COLORS = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa', '#000000', '#ffffff'];
const ASPECTS: [string, number][] = [['Free', 0], ['1:1', 1], ['4:3', 4 / 3], ['3:4', 3 / 4], ['16:9', 16 / 9], ['3:2', 3 / 2]];

export function ImageEditor({ src, initial = 'crop', preferPng, onDone, onCancel }: {
  src: string; initial?: EditMode; preferPng?: boolean; onDone: (dataUrl: string, size: { w: number; h: number }) => void; onCancel: () => void;
}) {
  // Lịch sử chỉnh sửa trong hộp (một state duy nhất để Hoàn tác/Làm lại luôn khớp)
  const [h, setH] = useState<{ list: HTMLCanvasElement[]; i: number }>({ list: [], i: 0 });
  const hist = h.list, idx = h.i;
  const [mode, setMode] = useState<EditMode>(initial);
  const [err, setErr] = useState('');
  const cur = hist[idx];
  const isPng = preferPng ?? /^data:image\/png/i.test(src);
  const push = (c: HTMLCanvasElement) => setH((s) => { const list = [...s.list.slice(0, s.i + 1), c].slice(-30); return { list, i: list.length - 1 }; });
  const undo = () => setH((s) => ({ ...s, i: Math.max(0, s.i - 1) }));
  const redo = () => setH((s) => ({ ...s, i: Math.min(s.list.length - 1, s.i + 1) }));

  useEffect(() => { toCanvas(src).then((c) => setH({ list: [c], i: 0 }), () => setErr(t('Cannot open this picture.'))); }, [src]);

  // Kích thước khung xem
  const box = useMemo(() => ({ w: Math.min(860, window.innerWidth - 300), h: Math.min(560, window.innerHeight - 220) }), []);
  const scale = cur ? Math.min(box.w / cur.width, box.h / cur.height, 2) : 1;
  const vw = cur ? Math.round(cur.width * scale) : 0, vh = cur ? Math.round(cur.height * scale) : 0;

  /* ----- Trạng thái từng công cụ ----- */
  const [cropR, setCropR] = useState({ x: 0, y: 0, w: 0, h: 0 });
  const [aspect, setAspect] = useState(0);
  const [angle, setAngle] = useState(0);
  const [tol, setTol] = useState(18);
  const [contiguous, setContiguous] = useState(true);
  const [ink, setInk] = useState(70);
  const [pickColor, setPickColor] = useState(true);
  const [adj, setAdj] = useState<Adjust>(NO_ADJUST);
  const [frame, setFrame] = useState<FrameStyle>({ border: 0, color: '#ffffff', radius: 0, shadow: 0 });
  const [tool, setTool] = useState<DrawTool>('arrow');
  const [color, setColor] = useState(COLORS[0]);
  const [width, setWidth] = useState(4);
  const [fontSize, setFontSize] = useState(28);
  const [textAt, setTextAt] = useState<{ x: number; y: number; v: string } | null>(null);
  const [preview, setPreview] = useState<HTMLCanvasElement | null>(null);
  const previewRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => { if (cur) setCropR({ x: 0, y: 0, w: cur.width, h: cur.height }); setPreview(null); setTextAt(null); }, [cur, mode]);
  useEffect(() => { setAngle(0); setAdj(NO_ADJUST); }, [mode]);

  // Xem trước khung ảnh
  const shown = useMemo(() => {
    if (!cur) return null;
    if (preview) return preview;
    if (mode === 'style' && (frame.border || frame.radius || frame.shadow)) return applyFrame(cur, frame);
    return cur;
  }, [cur, preview, mode, frame]);

  const view = useRef<HTMLCanvasElement>(null);
  const sScale = shown ? Math.min(box.w / shown.width, box.h / shown.height, 2) : 1;
  useEffect(() => {
    const v = view.current;
    if (!v || !shown) return;
    v.width = Math.round(shown.width * sScale); v.height = Math.round(shown.height * sScale);
    const g = v.getContext('2d')!;
    g.clearRect(0, 0, v.width, v.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(shown, 0, 0, v.width, v.height);
  }, [shown, sScale]);

  /* ----- Chuột trên ảnh ----- */
  const toImg = (e: { clientX: number; clientY: number }) => {
    const r = view.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  };
  const drag = useRef<{ kind: string; x0: number; y0: number; r0: typeof cropR; base?: HTMLCanvasElement; pts?: { x: number; y: number }[] } | null>(null);

  const onDown = (e: React.MouseEvent, kind = 'canvas') => {
    if (!cur || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const p = toImg(e);
    if (mode === 'background') {
      if (!pickColor) return;
      push(removeColor(cur, { seeds: [[p.x, p.y]], tolerance: tol, contiguous }));
      return;
    }
    if (mode === 'draw') {
      if (tool === 'text') { setTextAt({ x: p.x, y: p.y, v: '' }); return; }
      drag.current = { kind: 'draw', x0: p.x, y0: p.y, r0: cropR, base: cur, pts: [p] };
      return;
    }
    if (mode === 'crop') drag.current = { kind, x0: p.x, y0: p.y, r0: { ...cropR } };
  };
  useEffect(() => {
    const move = (e: MouseEvent) => {
      const d = drag.current;
      if (!d || !cur) return;
      const p = toImg(e);
      if (d.kind === 'draw') {
        d.pts!.push(p);
        previewRef.current = drawShape(d.base!, tool, d.pts!, color, width);
        setPreview(previewRef.current);
        return;
      }
      const dx = p.x - d.x0, dy = p.y - d.y0, r = { ...d.r0 }, W = cur.width, H = cur.height;
      if (d.kind === 'move') { r.x = Math.max(0, Math.min(W - r.w, r.x + dx)); r.y = Math.max(0, Math.min(H - r.h, r.y + dy)); }
      else if (d.kind === 'canvas') {
        r.x = Math.max(0, Math.min(d.x0, p.x)); r.y = Math.max(0, Math.min(d.y0, p.y));
        r.w = Math.min(W, Math.max(d.x0, p.x)) - r.x; r.h = Math.min(H, Math.max(d.y0, p.y)) - r.y;
        if (aspect) { r.h = Math.min(r.w / aspect, H - r.y); r.w = r.h * aspect; }
      } else {
        if (d.kind.includes('w')) { const nx = Math.max(0, Math.min(r.x + r.w - 10, r.x + dx)); r.w += r.x - nx; r.x = nx; }
        if (d.kind.includes('e')) r.w = Math.max(10, Math.min(W - r.x, r.w + dx));
        if (d.kind.includes('n')) { const ny = Math.max(0, Math.min(r.y + r.h - 10, r.y + dy)); r.h += r.y - ny; r.y = ny; }
        if (d.kind.includes('s')) r.h = Math.max(10, Math.min(H - r.y, r.h + dy));
        if (aspect) { if (/^[ns]$/.test(d.kind)) r.w = Math.min(W - r.x, r.h * aspect); else r.h = Math.min(H - r.y, r.w / aspect); }
      }
      setCropR(r);
    };
    const up = () => {
      const d = drag.current; drag.current = null;
      if (d?.kind === 'draw' && previewRef.current) { push(previewRef.current); previewRef.current = null; setPreview(null); }
    };
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
    return () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
  });

  const setAspectR = (a: number) => {
    setAspect(a);
    if (!cur || !a) return;
    let w = cur.width, h = w / a;
    if (h > cur.height) { h = cur.height; w = h * a; }
    setCropR({ x: (cur.width - w) / 2, y: (cur.height - h) / 2, w, h });
  };

  const commitText = () => {
    if (!textAt || !cur) return;
    if (textAt.v.trim()) {
      const c = clone(cur), g = c.getContext('2d')!;
      const fs = Math.round(fontSize / scale);
      g.font = `600 ${fs}px "Segoe UI", Arial, sans-serif`; g.textBaseline = 'top'; g.fillStyle = color;
      g.lineWidth = Math.max(2, fs / 8); g.strokeStyle = color === '#ffffff' ? '#000' : '#fff'; g.lineJoin = 'round';
      textAt.v.split('\n').forEach((ln, i) => { g.strokeText(ln, textAt.x, textAt.y + i * fs * 1.2); g.fillText(ln, textAt.x, textAt.y + i * fs * 1.2); });
      push(c);
    }
    setTextAt(null);
  };

  const done = () => {
    if (!cur) return;
    let out = cur;
    if (mode === 'adjust' && JSON.stringify(adj) !== JSON.stringify(NO_ADJUST)) out = applyAdjust(cur, adj);
    if (mode === 'style' && (frame.border || frame.radius || frame.shadow)) out = applyFrame(cur, frame);
    if (mode === 'crop' && (cropR.w < cur.width - 1 || cropR.h < cur.height - 1)) out = crop(cur, cropR.x, cropR.y, cropR.w, cropR.h);
    if (mode === 'rotate' && angle) out = rotate(cur, angle);
    onDone(toDataUrl(out, isPng), { w: out.width, h: out.height });
  };

  // Phím tắt trong hộp: Ctrl+Z / Ctrl+Y, Esc, Enter
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'TEXTAREA' || (e.target as HTMLElement)?.tagName === 'INPUT') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.stopPropagation(); undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); e.stopPropagation(); redo(); }
      else if (e.key === 'Escape') { e.stopPropagation(); onCancel(); }
    };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  });

  const tabs: [EditMode, string, string][] = [
    ['crop', t('Crop'), '✂'], ['rotate', t('Rotate'), '⟳'], ['background', t('Remove Background'), '◐'],
    ['draw', t('Annotate'), '✎'], ['adjust', t('Corrections'), '☀'], ['style', t('Picture Styles'), '▣'],
  ];
  const slider = (label: string, v: number, set: (n: number) => void, min: number, max: number, unit = '%') => (
    <label className="ie-slider"><span>{label}<b>{v}{unit}</b></span>
      <input type="range" min={min} max={max} value={v} onChange={(e) => set(+e.target.value)} /></label>
  );
  const applyBtn = (label: string, fn: () => void, disabled = false) => <button className="btn primary" onClick={fn} disabled={disabled}>{label}</button>;

  let panel: ReactNode = null;
  if (cur) switch (mode) {
    case 'crop': panel = <>
      <p className="muted">{t('Drag the handles or draw a new area on the picture.')}</p>
      <div className="ie-chips">{ASPECTS.map(([l, a]) => <button key={l} className={`chip ${aspect === a ? 'on' : ''}`} onClick={() => setAspectR(a)}>{l === 'Free' ? t('Free') : l}</button>)}</div>
      <div className="muted">{Math.round(cropR.w)} × {Math.round(cropR.h)} px</div>
      {applyBtn(t('Apply Crop'), () => push(crop(cur, cropR.x, cropR.y, cropR.w, cropR.h)), cropR.w >= cur.width - 1 && cropR.h >= cur.height - 1)}
    </>; break;
    case 'rotate': panel = <>
      <div className="ie-grid2">
        <button className="btn" onClick={() => push(rotate(cur, -90))}>⟲ {t('Rotate Left 90°')}</button>
        <button className="btn" onClick={() => push(rotate(cur, 90))}>⟳ {t('Rotate Right 90°')}</button>
        <button className="btn" onClick={() => push(flip(cur, true))}>⇋ {t('Flip Horizontal')}</button>
        <button className="btn" onClick={() => push(flip(cur, false))}>⇅ {t('Flip Vertical')}</button>
      </div>
      {slider(t('Straighten'), angle, setAngle, -45, 45, '°')}
      {applyBtn(t('Apply'), () => { push(rotate(cur, angle)); setAngle(0); }, !angle)}
    </>; break;
    case 'background': panel = <>
      <button className="btn primary" onClick={() => push(autoRemoveBackground(cur, tol))}>✨ {t('Remove Background Automatically')}</button>
      <p className="muted">{t('Works best when the background is a plain color. Then click any remaining background area to remove it.')}</p>
      <label className="chk"><input type="checkbox" checked={pickColor} onChange={(e) => setPickColor(e.target.checked)} /> {t('Click on the picture to remove that color')}</label>
      <label className="chk"><input type="checkbox" checked={!contiguous} onChange={(e) => setContiguous(!e.target.checked)} /> {t('Remove that color everywhere (not only the touching area)')}</label>
      {slider(t('Tolerance'), tol, setTol, 1, 60)}
      <div className="ie-sep" />
      <b>{t('Signature / stamp scan')}</b>
      <p className="muted">{t('Keeps only the ink and makes the paper transparent.')}</p>
      {slider(t('Paper brightness'), ink, setInk, 30, 95)}
      {applyBtn(t('Keep ink only'), () => push(keepInk(cur, ink)))}
    </>; break;
    case 'draw': panel = <>
      <div className="ie-tools">
        {([['arrow', '➜', 'Arrow'], ['line', '╱', 'Line'], ['rect', '▭', 'Rectangle'], ['ellipse', '◯', 'Oval'], ['pen', '✎', 'Pen'], ['marker', '▬', 'Highlighter'], ['text', 'T', 'Text']] as [DrawTool, string, string][])
          .map(([k, ic, l]) => <button key={k} className={`ie-tool ${tool === k ? 'on' : ''}`} title={t(l)} onClick={() => setTool(k)}><span>{ic}</span>{t(l)}</button>)}
      </div>
      <div className="ie-colors">{COLORS.map((c) => <button key={c} className={`hl-swatch ${c === color ? 'on' : ''}`} style={{ background: c }} onClick={() => setColor(c)} />)}
        <input type="color" value={color} onChange={(e) => setColor(e.target.value)} title={t('More Colors…')} /></div>
      {tool === 'text' ? slider(t('Font size'), fontSize, setFontSize, 10, 96, 'px') : slider(t('Line width'), width, setWidth, 1, 24, 'px')}
      <p className="muted">{tool === 'text' ? t('Click on the picture where the text should go.') : t('Drag on the picture to draw.')}</p>
    </>; break;
    case 'adjust': panel = <>
      <div className="ie-chips">
        {([['Normal', NO_ADJUST], ['Black & White', { ...NO_ADJUST, grayscale: 100, contrast: 115 }], ['Sepia', { ...NO_ADJUST, sepia: 80 }],
          ['Brighter', { ...NO_ADJUST, brightness: 125 }], ['Vivid', { ...NO_ADJUST, saturate: 160, contrast: 110 }], ['Washout', { ...NO_ADJUST, brightness: 150, contrast: 50 }],
          ['Sharper text (scan)', { ...NO_ADJUST, contrast: 170, brightness: 110, grayscale: 100 }]] as [string, Adjust][])
          .map(([l, a]) => <button key={l} className={`chip ${JSON.stringify(a) === JSON.stringify(adj) ? 'on' : ''}`} onClick={() => setAdj(a)}>{t(l)}</button>)}
      </div>
      {slider(t('Brightness'), adj.brightness, (v) => setAdj({ ...adj, brightness: v }), 20, 200)}
      {slider(t('Contrast'), adj.contrast, (v) => setAdj({ ...adj, contrast: v }), 20, 200)}
      {slider(t('Saturation'), adj.saturate, (v) => setAdj({ ...adj, saturate: v }), 0, 250)}
      {slider(t('Grayscale'), adj.grayscale, (v) => setAdj({ ...adj, grayscale: v }), 0, 100)}
      {slider(t('Sepia'), adj.sepia, (v) => setAdj({ ...adj, sepia: v }), 0, 100)}
      {slider(t('Blur'), adj.blur, (v) => setAdj({ ...adj, blur: v }), 0, 10, 'px')}
      {slider(t('Transparency'), 100 - adj.opacity, (v) => setAdj({ ...adj, opacity: 100 - v }), 0, 90)}
      {applyBtn(t('Apply'), () => { push(applyAdjust(cur, adj)); setAdj(NO_ADJUST); }, JSON.stringify(adj) === JSON.stringify(NO_ADJUST))}
    </>; break;
    case 'style': panel = <>
      <div className="ie-styles">
        {PICTURE_STYLES.map((s) => <button key={s.key} className="chip" onClick={() => setFrame(s.s)}>{t(s.label)}</button>)}
        <button className="chip" onClick={() => setFrame({ border: 0, color: '#ffffff', radius: 0, shadow: 0 })}>{t('None')}</button>
      </div>
      {slider(t('Border'), frame.border, (v) => setFrame({ ...frame, border: v }), 0, 30, 'px')}
      <label className="ie-slider"><span>{t('Border color')}</span><input type="color" value={frame.color} onChange={(e) => setFrame({ ...frame, color: e.target.value })} /></label>
      {slider(t('Rounded corners'), frame.radius, (v) => setFrame({ ...frame, radius: v }), 0, 50)}
      {slider(t('Shadow'), frame.shadow, (v) => setFrame({ ...frame, shadow: v }), 0, 30, 'px')}
      {applyBtn(t('Apply'), () => { push(applyFrame(cur, frame)); setFrame({ border: 0, color: '#ffffff', radius: 0, shadow: 0 }); }, !(frame.border || frame.radius || frame.shadow))}
    </>; break;
  }

  const k = (n: number) => n * scale;
  return (
    <div className="modal-back ie-back" onMouseDown={(e) => e.stopPropagation()}>
      <div className="modal ie" role="dialog" aria-label={t('Edit Picture')}>
        <div className="modal-title">🖼 {t('Edit Picture')}<span className="spacer" />
          <button className="btn" onClick={undo} disabled={idx === 0} title={t('Undo (Ctrl+Z)')}>↶</button>
          <button className="btn" onClick={redo} disabled={idx >= hist.length - 1} title={t('Redo (Ctrl+Y)')}>↷</button>
          <button className="btn" onClick={() => push(clone(hist[0]))} disabled={idx === 0}>{t('Reset Picture')}</button>
        </div>
        <div className="ie-main">
          <div className="ie-tabs">{tabs.map(([m, l, ic]) => <button key={m} className={`ie-tab ${mode === m ? 'on' : ''}`} onClick={() => setMode(m)}><span>{ic}</span>{l}</button>)}</div>
          <div className="ie-stage" style={{ width: box.w, height: box.h }}>
            {err ? <div className="status bad">{err}</div> : !cur ? <div className="loading">{t('Loading…')}</div> : (
              <div className="ie-wrap" style={{ width: shown === cur ? vw : undefined }}>
                <canvas ref={view} className={`ie-canvas mode-${mode}${mode === 'background' && pickColor ? ' pick' : ''}`}
                  style={{ filter: mode === 'adjust' ? adjustFilter(adj) : undefined, transform: mode === 'rotate' && angle ? `rotate(${angle}deg)` : undefined }}
                  onMouseDown={(e) => onDown(e)} />
                {mode === 'crop' && (
                  <div className="ie-crop" style={{ left: k(cropR.x), top: k(cropR.y), width: k(cropR.w), height: k(cropR.h), ['--vw' as string]: `${vw}px`, ['--vh' as string]: `${vh}px` }}
                    onMouseDown={(e) => onDown(e, 'move')}>
                    {['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((h) => <i key={h} className={`h-${h}`} onMouseDown={(e) => onDown(e, h)} />)}
                  </div>
                )}
                {textAt && (
                  <textarea autoFocus className="ie-text" value={textAt.v} placeholder={t('Type, then press Enter')}
                    style={{ left: k(textAt.x), top: k(textAt.y), color, fontSize }}
                    onChange={(e) => setTextAt({ ...textAt, v: e.target.value })} onBlur={commitText}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitText(); } if (e.key === 'Escape') setTextAt(null); }} />
                )}
              </div>
            )}
          </div>
          <div className="ie-panel">{panel}</div>
        </div>
        <div className="modal-foot">
          {cur && <span className="muted ie-size">{cur.width} × {cur.height} px</span>}
          <button className="btn" onClick={onCancel}>{t('Cancel')}</button>
          <button className="btn primary" onClick={done} disabled={!cur}>{t('Done')}</button>
        </div>
      </div>
    </div>
  );
}

/** Vẽ một nét/hình ghi chú lên bản sao của ảnh */
function drawShape(base: HTMLCanvasElement, tool: DrawTool, pts: { x: number; y: number }[], color: string, width: number) {
  const c = clone(base), g = c.getContext('2d')!;
  const k = Math.max(1, Math.min(base.width, base.height) / 500);
  const lw = width * k;
  g.strokeStyle = color; g.fillStyle = color; g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round';
  const a = pts[0], b = pts[pts.length - 1];
  g.beginPath();
  switch (tool) {
    case 'pen': case 'marker':
      if (tool === 'marker') { g.globalAlpha = 0.4; g.lineWidth = lw * 4; g.lineCap = 'butt'; }
      pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke(); break;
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
  return c;
}

