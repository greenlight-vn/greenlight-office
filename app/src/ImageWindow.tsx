import { IS_MOBILE_APP } from './mobile';
import { fitWidth } from './mobileGesture';
import { usePinchZoom } from './mobileUi';
// Cửa sổ xem và chỉnh sửa ảnh cơ bản (PNG, JPEG, WebP, GIF, BMP, SVG, ICO, AVIF).
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { registerSaver, saveOut } from './disk';
import { createPortal } from 'react-dom';
import { PDFDocument } from 'pdf-lib';
import type { ImageAiApi } from './aiImage';
import { KIND_META, type FormatInfo } from './formats';
import { t } from './i18n';
import { ImageEditor, type EditMode } from './ImageEditor';
import { canvasToArrayBuffer, flip, hasAlpha, imageMimeOf, newCanvas, resize, rotate, toCanvas } from './imageOps';
import { Backstage, Big, fmtSize, Group, Icon, QatButton, RibbonTabs, ShareButton, useCtrlWheel, ZoomBar, type Shared } from './App';

const AiPanel = lazy(() => import('./AiPanel').then((m) => ({ default: m.AiPanel })));

interface DocItem {
  id: string;
  name: string;
  data?: ArrayBuffer;
  fmt: FormatInfo;
}

interface Snap {
  data: ArrayBuffer;
  name: string;
}

function editedTarget(name: string, preferPng: boolean): { mime: string; name: string } {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  const stem = name.replace(/\.[^.]+$/, '');
  if (ext === 'webp') return { mime: 'image/webp', name };
  if ((ext === 'jpg' || ext === 'jpeg') && !preferPng) return { mime: 'image/jpeg', name };
  if (ext === 'png') return { mime: 'image/png', name };
  return { mime: 'image/png', name: `${stem}.png` };
}

export function ImageWindow({ doc, active, qatEl, flash, shared, onClose, onDirty, onSaved }: {
  doc: DocItem;
  active: boolean;
  qatEl: HTMLDivElement | null;
  flash: (m: string) => void;
  shared: Shared;
  onClose: () => void;
  onDirty: () => void;
  onSaved: (data: ArrayBuffer, name: string) => Promise<void>;
}) {
  const [hist, setHist] = useState<{ list: Snap[]; i: number }>(() => ({
    list: [{ data: doc.data!, name: doc.name }],
    i: 0,
  }));
  const cur = hist.list[hist.i];
  const [url, setUrl] = useState('');
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [tab, setTab] = useState('home');
  const [backstage, setBackstage] = useState(false);
  const [bsInitial, setBsInitial] = useState<'info' | 'print' | 'saveas' | 'options'>('info');
  const [aiOpen, setAiOpen] = useState(false);
  const [fitMode, setFitMode] = useState(true);
  const [manualZoom, setManualZoom] = useState(1);
  const [boxSize, setBoxSize] = useState({ w: 0, h: 0 });
  const [editMode, setEditMode] = useState<EditMode | null>(null);
  const [resizeOpen, setResizeOpen] = useState(false);
  const [rw, setRw] = useState(0);
  const [rh, setRh] = useState(0);
  const [keepRatio, setKeepRatio] = useState(true);
  const [busy, setBusy] = useState(false);
  const areaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const u = URL.createObjectURL(new Blob([cur.data], { type: imageMimeOf(cur.name) }));
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [cur.data, cur.name]);

  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBoxSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [backstage]);

  const fitZoom = size.w && size.h && boxSize.w && boxSize.h
    ? Math.max(0.05, Math.min(1, (boxSize.w - 40) / size.w, (boxSize.h - 40) / size.h))
    : 1;
  const minimum = size.w && boxSize.w ? fitWidth(boxSize.w, size.w) : 1;
  const zoom = IS_MOBILE_APP ? (fitMode ? minimum : Math.max(minimum, manualZoom)) : fitMode ? fitZoom : manualZoom;
  const setZoom = useCallback((z: number) => {
    setFitMode(false);
    setManualZoom(IS_MOBILE_APP ? z : Math.min(5, Math.max(0.1, Math.round(z * 100) / 100)));
  }, []);

  usePinchZoom(areaRef, zoom, setZoom, IS_MOBILE_APP && active && !backstage && !editMode && !resizeOpen, minimum);
  useCtrlWheel(areaRef, zoom, setZoom, !IS_MOBILE_APP && active && !backstage && !editMode && !resizeOpen);

  const pushSnap = useCallback((snap: Snap) => {
    setHist((h) => {
      const list = [...h.list.slice(0, h.i + 1), snap].slice(-25);
      return { list, i: list.length - 1 };
    });
    onDirty();
  }, [onDirty]);

  const undo = useCallback(() => {
    setHist((h) => (h.i > 0 ? { ...h, i: h.i - 1 } : h));
  }, []);
  const redo = useCallback(() => {
    setHist((h) => (h.i < h.list.length - 1 ? { ...h, i: h.i + 1 } : h));
  }, []);
  const resetOriginal = useCallback(() => {
    setHist((h) => (h.i > 0 ? { list: [h.list[0]], i: 0 } : h));
  }, []);

  const stateRef = useRef({ url, name: cur.name, size, pushSnap, resetOriginal });
  stateRef.current = { url, name: cur.name, size, pushSnap, resetOriginal };

  const imageAiApi = useMemo<ImageAiApi>(() => ({
    getName: () => stateRef.current.name,
    getSize: () => stateRef.current.size,
    async getPreviewBase64() {
      const u = stateRef.current.url;
      if (!u) throw new Error('Image is not ready');
      const src = await toCanvas(u);
      const s = Math.min(1, 1568 / Math.max(src.width, src.height));
      const c = s < 1 ? resize(src, Math.round(src.width * s), Math.round(src.height * s)) : src;
      const png = hasAlpha(c);
      const media = png ? 'image/png' : 'image/jpeg';
      return { data: c.toDataURL(media, 0.9).split(',')[1], media };
    },
    async applyCanvas(fn) {
      const st = stateRef.current;
      if (!st.url) throw new Error('Image is not ready');
      const c = await toCanvas(st.url);
      const out = fn(c);
      const target = editedTarget(st.name, hasAlpha(out));
      const buf = await canvasToArrayBuffer(out, target.mime);
      st.pushSnap({ data: buf, name: target.name });
      return { w: out.width, h: out.height };
    },
    reset: () => stateRef.current.resetOriginal(),
  }), []);

  const transform = useCallback(async (fn: (c: HTMLCanvasElement) => HTMLCanvasElement) => {
    if (!url || busy) return;
    setBusy(true);
    try {
      const c = await toCanvas(url);
      const out = fn(c);
      const target = editedTarget(cur.name, hasAlpha(out));
      const buf = await canvasToArrayBuffer(out, target.mime);
      pushSnap({ data: buf, name: target.name });
    } catch (e) {
      flash(String((e as Error).message || e));
    } finally {
      setBusy(false);
    }
  }, [url, busy, cur.name, pushSnap, flash]);

  const openResize = () => {
    if (!size.w || !size.h) return;
    setRw(size.w);
    setRh(size.h);
    setKeepRatio(true);
    setResizeOpen(true);
  };

  const applyResize = async () => {
    const w = Math.max(1, Math.min(10000, Math.round(rw)));
    const h = Math.max(1, Math.min(10000, Math.round(rh)));
    if (!w || !h) return;
    setResizeOpen(false);
    await transform((c) => resize(c, w, h));
  };

  const save = useCallback(async (): Promise<boolean> => {
    try {
      const r = await saveOut(doc.id, cur.data, cur.name, { mime: imageMimeOf(cur.name) });
      if (!r) return false;
      await onSaved(cur.data, r.name);
      flash(t('Saved "{name}"', { name: r.path ?? r.name }));
      return true;
    } catch (e) { flash(t("Couldn't save: {e}", { e: (e as Error).message })); return false; }
  }, [doc.id, cur.data, cur.name, onSaved, flash]);
  // Tự động lưu và hộp hỏi lưu khi đóng
  useLayoutEffect(() => registerSaver(doc.id, { snapshot: async () => ({ data: cur.data, name: cur.name }), save }));

  const saveAs = useCallback(async (outName: string, type: string, to?: string): Promise<boolean> => {
    if (!url) return false;
    const mime = type === 'jpg' ? 'image/jpeg' : type === 'webp' ? 'image/webp' : 'image/png';
    const src = await toCanvas(url);
    let out = src;
    if (mime === 'image/jpeg') {
      out = newCanvas(src.width, src.height);
      const g = out.getContext('2d')!;
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, out.width, out.height);
      g.drawImage(src, 0, 0);
    }
    const buf = await canvasToArrayBuffer(out, mime);
    let r;
    try { r = await saveOut(doc.id, buf, outName, { mime, as: true, to }); }
    catch (e) { flash(t("Couldn't save: {e}", { e: (e as Error).message })); return false; }
    if (!r) return false;
    // Từ đây tệp đang mở là tệp mới: đổi tên trong lịch sử, nếu không lần Lưu sau vẫn dùng tên cũ và hỏi lại nơi lưu
    const stem = (n: string) => n.replace(/\.[^.]+$/, '');
    setHist((h) => ({ ...h, list: h.list.map((s, i) => (i === h.i ? { ...s, data: buf, name: r.name } : { ...s, name: stem(r.name) + s.name.slice(stem(s.name).length) })) }));
    await onSaved(buf, r.name);
    flash(t('Saved "{name}"', { name: r.path ?? r.name }));
    return true;
  }, [doc.id, url, onSaved, flash]);

  const makePdf = useCallback(async (): Promise<ArrayBuffer> => {
    const src = await toCanvas(url);
    const png = hasAlpha(src);
    const bytes = await canvasToArrayBuffer(src, png ? 'image/png' : 'image/jpeg', 0.95);
    const pdf = await PDFDocument.create();
    const img = png ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
    const landscape = img.width > img.height;
    const pw = landscape ? 841.89 : 595.28;
    const ph = landscape ? 595.28 : 841.89;
    const margin = 36;
    const k = Math.min((pw - margin * 2) / img.width, (ph - margin * 2) / img.height);
    const w = img.width * k, h = img.height * k;
    const page = pdf.addPage([pw, ph]);
    page.drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
    return (await pdf.save()).buffer as ArrayBuffer;
  }, [url]);

  useEffect(() => {
    if (!active || backstage || editMode || resizeOpen) return;
    const onKey = (e: KeyboardEvent) => {
      // F12 / Ctrl+Shift+S: Lưu Như; Alt+F: thẻ Tệp (như Office)
      const shiftS = (e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 's';
      if ((e.key === 'F12' && !e.ctrlKey && !e.altKey) || shiftS) { e.preventDefault(); setBsInitial('saveas'); setBackstage(true); return; }
      if (e.altKey && !e.ctrlKey && e.key.toLowerCase() === 'f') { e.preventDefault(); setBsInitial('info'); setBackstage(true); return; }
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.target instanceof Element && e.target.closest('input, textarea, [contenteditable]')) return;
      const k = e.key.toLowerCase();
      if (k === 's') { e.preventDefault(); void save(); }
      else if (k === 'p' || e.key === 'F2') { e.preventDefault(); setBsInitial('print'); setBackstage(true); }
      else if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, backstage, editMode, resizeOpen, save, undo, redo]);

  const meta = KIND_META[doc.fmt.kind];
  const ext = cur.name.slice(cur.name.lastIndexOf('.') + 1).toLowerCase();
  const isLossless = ext === 'png' || ext === 'gif' || ext === 'bmp' || ext === 'svg' || ext === 'ico';

  const qat = active && qatEl && createPortal(
    <>
      <QatButton icon="save" title={t('Save (Ctrl+S)')} onClick={() => void save()} />
      <QatButton icon="undo" title={t('Undo (Ctrl+Z)')} onClick={undo} disabled={hist.i === 0} />
      <QatButton icon="redo" title={t('Redo (Ctrl+Y)')} onClick={redo} disabled={hist.i >= hist.list.length - 1} />
      <QatButton icon="open" title={t('Open')} onClick={shared.onOpen} />
      <QatButton icon="print" title={t('Print')} onClick={() => { setBsInitial('print'); setBackstage(true); }} />
    </>, qatEl);

  if (backstage) {
    return (
      <>
        {qat}
        <Backstage mode="doc" accent={meta.color} initial={bsInitial} {...shared}
          doc={{
            name: cur.name,
            fmt: doc.fmt,
            size: cur.data.byteLength,
            id: doc.id,
            onSave: save,
            onSaveAs: saveAs,
            saveTypes: [
              { ext: 'png', label: t('PNG Image') },
              { ext: 'jpg', label: t('JPEG Image') },
              { ext: 'webp', label: t('WebP Image') },
            ],
            onClose,
            onBack: () => setBackstage(false),
            makePdf,
          }} />
      </>
    );
  }

  return (
    <div className="docwin kind-image" style={{ ['--accent' as string]: meta.color }}>
      {qat}
      <div className="ribbon">
        <RibbonTabs fileColor={meta.color} onFile={() => { setBsInitial('info'); setBackstage(true); }} tab={tab} setTab={setTab}
          tabs={[{ k: 'home', label: t('Home') }, { k: 'view', label: t('View') }]}
          right={<><span className="app-name">{hist.i > 0 ? t('Edited') : t('Picture')}</span>
            <button className={`ai-btn ${aiOpen ? 'on' : ''}`} title={t('AI Assistant')} onClick={() => setAiOpen((v) => !v)}>✦ {t('AI')}</button>
            <ShareButton flash={flash} getFile={async () => ({ name: cur.name, data: cur.data })} /></>} />
        <div className="ribbon-body">
          {tab === 'home' ? (
            <>
              <Group label={t('File')}>
                <Big icon="open" label={t('Open')} onClick={shared.onOpen} />
                <Big icon="save" label={t('Save')} onClick={() => void save()} />
                <Big icon="print" label={t('Print')} onClick={() => { setBsInitial('print'); setBackstage(true); }} />
              </Group>
              <Group label={t('Undo')}>
                <Big icon="undo" label={t('Undo')} disabled={hist.i === 0} onClick={undo} title={t('Undo (Ctrl+Z)')} />
                <Big icon="redo" label={t('Redo')} disabled={hist.i >= hist.list.length - 1} onClick={redo} title={t('Redo (Ctrl+Y)')} />
                <Big icon="reset" label={t('Reset')} disabled={hist.i === 0} onClick={resetOriginal} title={t('Reset Picture')} />
              </Group>
              <Group label={t('Arrange')}>
                <Big icon="rotateLeft" label={t('Rotate Left 90°')} disabled={busy || !url} onClick={() => void transform((c) => rotate(c, -90))} />
                <Big icon="rotateRight" label={t('Rotate Right 90°')} disabled={busy || !url} onClick={() => void transform((c) => rotate(c, 90))} />
                <Big icon="flipH" label={t('Flip Horizontal')} disabled={busy || !url} onClick={() => void transform((c) => flip(c, true))} />
                <Big icon="flipV" label={t('Flip Vertical')} disabled={busy || !url} onClick={() => void transform((c) => flip(c, false))} />
              </Group>
              <Group label={t('Edit Picture')}>
                <Big icon="crop" label={t('Crop')} disabled={!url} onClick={() => setEditMode('crop')} />
                <Big icon="resize" label={t('Resize')} disabled={!size.w || busy} onClick={openResize} />
                <Big icon="adjust" label={t('Corrections')} disabled={!url} onClick={() => setEditMode('adjust')} />
                <Big icon="edit" label={t('Annotate')} disabled={!url} onClick={() => setEditMode('draw')} />
                <Big icon="bgRemove" label={t('Remove Background')} disabled={!url} onClick={() => setEditMode('background')} />
                <Big icon="frame" label={t('Picture Styles')} disabled={!url} onClick={() => setEditMode('style')} />
              </Group>
            </>
          ) : (
            <>
              <Group label={t('Zoom')}>
                <Big icon="fit" label={t('Fit to Window')} active={fitMode} onClick={() => setFitMode(true)} />
                <Big icon="zoomIn" label={t('Zoom In')} onClick={() => setZoom(zoom + 0.15)} />
                <Big icon="zoomOut" label={t('Zoom Out')} onClick={() => setZoom(zoom - 0.15)} />
                <Big icon="fit" label="100%" active={!fitMode && Math.abs(zoom - 1) < 0.01} onClick={() => setZoom(1)} />
              </Group>
              <Group label={t('Window')}>
                <Big icon="full" label={t('Full Screen')} onClick={() => document.documentElement.requestFullscreen?.()} />
              </Group>
            </>
          )}
        </div>
      </div>

      <div className="img-main">
        <div className="doc-area engine-image" ref={areaRef}>
          <div className="img-stage">
            {url && (
              <div className="img-frame" onDoubleClick={IS_MOBILE_APP ? undefined : () => { if (fitMode) setZoom(1); else setFitMode(true); }}>
                <img
                  className="img-canvas"
                  src={url}
                  alt={cur.name}
                  draggable={false}
                  style={size.w && size.h ? { width: Math.max(1, Math.round(size.w * zoom)), height: Math.max(1, Math.round(size.h * zoom)) } : undefined}
                  onLoad={(e) => {
                    const im = e.currentTarget;
                    if (im.naturalWidth && im.naturalHeight) setSize({ w: im.naturalWidth, h: im.naturalHeight });
                  }}
                />
              </div>
            )}
          </div>
        </div>
        {aiOpen && (
          <Suspense fallback={null}>
            <AiPanel image={imageAiApi} onClose={() => setAiOpen(false)} onOpenSettings={() => { setBsInitial('options'); setBackstage(true); }} />
          </Suspense>
        )}
      </div>

      {editMode && url && (
        <ImageEditor
          src={url}
          initial={editMode}
          preferPng={isLossless}
          onCancel={() => setEditMode(null)}
          onDone={async (dataUrl) => {
            try {
              const buf = await (await fetch(dataUrl)).arrayBuffer();
              const target = editedTarget(cur.name, /^data:image\/png/i.test(dataUrl));
              pushSnap({ data: buf, name: target.name });
              setEditMode(null);
            } catch (e) {
              flash(String((e as Error).message || e));
            }
          }}
        />
      )}

      {resizeOpen && (
        <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && setResizeOpen(false)}>
          <div className="modal img-resize-dlg" role="dialog" aria-label={t('Resize')}>
            <div className="modal-title">
              <Icon n="resize" s={16} /> {t('Resize')}
              <span className="spacer" />
              <button className="x" onClick={() => setResizeOpen(false)} aria-label={t('Close')}><Icon n="close" s={14} /></button>
            </div>
            <div className="img-resize-body">
              <div className="img-resize-grid">
                <label>{t('Width (px)')}
                  <input type="number" min={1} max={10000} value={rw} onChange={(e) => {
                    const v = Math.max(1, Number(e.target.value) || 0);
                    setRw(v);
                    if (keepRatio && size.w) setRh(Math.max(1, Math.round((v * size.h) / size.w)));
                  }} />
                </label>
                <label>{t('Height (px)')}
                  <input type="number" min={1} max={10000} value={rh} onChange={(e) => {
                    const v = Math.max(1, Number(e.target.value) || 0);
                    setRh(v);
                    if (keepRatio && size.h) setRw(Math.max(1, Math.round((v * size.w) / size.h)));
                  }} />
                </label>
              </div>
              <label className="chk">
                <input type="checkbox" checked={keepRatio} onChange={(e) => setKeepRatio(e.target.checked)} />
                {t('Keep aspect ratio')}
              </label>
              <div className="img-resize-chips">
                {[0.25, 0.5, 0.75, 1, 1.5, 2].map((f) => (
                  <button key={f} className="btn" onClick={() => {
                    setRw(Math.max(1, Math.round(size.w * f)));
                    setRh(Math.max(1, Math.round(size.h * f)));
                  }}>{Math.round(f * 100)}%</button>
                ))}
              </div>
            </div>
            <div className="modal-foot">
              <span className="muted ie-size">{size.w} × {size.h} px</span>
              <button className="btn" onClick={() => setResizeOpen(false)}>{t('Cancel')}</button>
              <button className="btn primary" onClick={() => void applyResize()}>{t('Apply')}</button>
            </div>
          </div>
        </div>
      )}

      <footer className="statusbar">
        <span>{size.w ? `${size.w} × ${size.h} px` : t(doc.fmt.label)}</span>
        <span className="sb-sep">·</span>
        <span>{fmtSize(cur.data.byteLength)}</span>
        <span className="spacer" />
        <button className={`sb-fit ${fitMode ? 'on' : ''}`} onClick={() => setFitMode(!fitMode)}>{t('Fit to Window')}</button>
        <ZoomBar zoom={zoom} setZoom={setZoom} />
      </footer>
    </div>
  );
}
