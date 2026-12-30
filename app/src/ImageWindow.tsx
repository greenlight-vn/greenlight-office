import { IS_MOBILE_APP } from './mobile';
import { fitWidth } from './mobileGesture';
import { usePinchZoom } from './mobileUi';
// Cửa sổ xem và chỉnh sửa ảnh cơ bản (PNG, JPEG, WebP, GIF, BMP, SVG, ICO, AVIF).
// Sửa thẳng trên trang: menu ở thanh ngang phía trên, công cụ ở cột bên trái, tùy chọn của công cụ ở thanh ngang dưới menu (imageTools.tsx).
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { registerSaver, saveOut } from './disk';
import { createPortal } from 'react-dom';
import { PDFDocument } from 'pdf-lib';
import type { ImageAiApi } from './aiImage';
import { KIND_META, type FormatInfo } from './formats';
import { t } from './i18n';
import { imageToolKey, ImageToolBar, ImageToolStage, ImageToolStrip, isTyping, useImageTools, type ImageTool } from './imageTools';
import { canvasToArrayBuffer, flip, hasAlpha, imageMimeOf, newCanvas, resize, rotate, toCanvas } from './imageOps';
import { Backstage, Big, fmtSize, Group, QatButton, RibbonTabs, ShareButton, useCtrlWheel, ZoomBar, type Shared } from './App';

const AiPanel = lazy(() => import('./AiPanel').then((m) => ({ default: m.AiPanel })));

interface DocItem {
  id: string;
  name: string;
  data?: ArrayBuffer;
  fmt: FormatInfo;
}

/** Một bước trong lịch sử. Bước vừa sửa có ngay canvas để sửa tiếp (không nén lại JPEG nhiều lần); tệp được nén ở nền. */
interface Snap {
  name: string;
  data: ArrayBuffer | null;
  /** Nội dung tệp. Đọc tới là nén ngay nếu chưa nén */
  readonly bytes: Promise<ArrayBuffer>;
  canvas: HTMLCanvasElement | null;
  size: { w: number; h: number };
}
const snapOf = (data: ArrayBuffer, name: string): Snap => ({ name, data, bytes: Promise.resolve(data), canvas: null, size: { w: 0, h: 0 } });
function snapOfCanvas(out: HTMLCanvasElement, mime: string, name: string): Snap {
  let work: Promise<ArrayBuffer> | null = null, from: HTMLCanvasElement | null = out;
  const snap: Snap = {
    name, data: null, canvas: out, size: { w: out.width, h: out.height },
    get bytes() {
      work ??= canvasToArrayBuffer(from!, mime).then((b) => { snap.data = b; return b; });
      from = null;
      return work;
    },
  };
  return snap;
}
/** Số điểm ảnh tối đa giữ sẵn dạng canvas để Hoàn tác hiện ngay (4 byte một điểm, khoảng 256 MB) */
const KEEP_PIXELS = 64e6;
async function decode(s: Snap): Promise<HTMLCanvasElement> {
  if (s.canvas) return s.canvas;
  const u = URL.createObjectURL(new Blob([await s.bytes], { type: imageMimeOf(s.name) }));
  try {
    s.canvas = await toCanvas(u);
    s.size = { w: s.canvas.width, h: s.canvas.height };
    return s.canvas;
  } finally { URL.revokeObjectURL(u); }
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
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [hist, setHist] = useState<{ list: Snap[]; i: number }>(() => ({ list: [snapOf(doc.data!, doc.name)], i: 0 }));
  // Bản mới nhất, đọc được ngay sau khi vừa ghi một bước (Lưu, In ngay sau khi áp dụng)
  const latest = useRef(hist);
  const putHist = useCallback((h: { list: Snap[]; i: number }) => { latest.current = h; setHist(h); }, []);
  const [original, setOriginal] = useState(hist.list[0]);
  const cur = hist.list[hist.i];
  const [url, setUrl] = useState('');
  const [tool, setTool] = useState<ImageTool | null>(null);
  const [backstage, setBackstage] = useState(false);
  const [bsInitial, setBsInitial] = useState<'info' | 'print' | 'saveas' | 'options'>('info');
  const [aiOpen, setAiOpen] = useState(false);
  const [fitMode, setFitMode] = useState(true);
  const [manualZoom, setManualZoom] = useState(1);
  const [boxSize, setBoxSize] = useState({ w: 0, h: 0 });
  const [busy, setBusy] = useState(false);
  const areaRef = useRef<HTMLDivElement>(null);

  // Ảnh chưa sửa hiện bằng <img> (giữ ảnh động, ảnh vector); đã sửa hoặc đang chọn công cụ thì hiện canvas
  const pristine = cur === original && !tool;
  useEffect(() => {
    const u = URL.createObjectURL(new Blob([original.data!], { type: imageMimeOf(original.name) }));
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [original]);
  const base = cur.canvas;
  useEffect(() => {
    if (pristine || base) return;
    let off = false;
    decode(cur).then(() => { if (!off) redraw(); },
      () => { if (!off) { setTool(null); flash(t('Cannot open this picture.')); } });
    return () => { off = true; };
  }, [pristine, base, cur, flash]);
  // Trong lúc giải mã bước vừa hoàn tác, giữ hình đang hiện để khỏi nháy
  const lastBase = useRef<HTMLCanvasElement | null>(null);
  if (base) lastBase.current = base;
  const shownBase = pristine ? null : base ?? lastBase.current;

  /** Ghi một bước sửa mới: hiện ngay, nén thành tệp ở nền */
  const commit = useCallback((out: HTMLCanvasElement, opaque = false) => {
    const { list, i } = latest.current;
    const target = editedTarget(list[i].name, /\.jpe?g$/i.test(list[i].name) && !opaque && hasAlpha(out)); // chỉ tệp JPG mới cần biết có vùng trong suốt không
    const next = [...list.slice(0, i + 1), snapOfCanvas(out, target.mime, target.name)].slice(-25);
    putHist({ list: next, i: next.length - 1 });
    onDirty();
  }, [onDirty, putHist]);
  const tools = useImageTools({ base: shownBase, ready: !!base, tool, setTool, commit, onPending: onDirty });
  // Nén thành tệp lúc rảnh tay, để vẽ liền nhiều nét không bị khựng. Vẽ mãi không nghỉ thì nén dần các bước cũ.
  useEffect(() => {
    const fail = (e: unknown) => flash(String((e as Error).message || e));
    const wait = hist.list.filter((s) => !s.data);
    if (!wait.length) return;
    for (const s of wait.slice(0, -4)) s.bytes.then(redraw, fail);
    const timer = setTimeout(() => { void (async () => { for (const s of wait) await s.bytes; redraw(); })().catch(fail); }, 400);
    return () => clearTimeout(timer);
  }, [hist, flash]);
  // Giữ canvas của các bước gần bước đang hiện để Hoàn tác, Làm lại hiện ngay; các bước xa hơn (đã nén xong) thì bỏ cho nhẹ bộ nhớ
  useEffect(() => {
    let sum = 0;
    const near = hist.list.map((s, i) => ({ s, d: Math.abs(i - hist.i) })).sort((a, b) => a.d - b.d);
    for (const { s } of near) if (s.canvas) { sum += s.size.w * s.size.h; if (sum > KEEP_PIXELS && s !== cur && s.data) s.canvas = null; }
  });
  const fileSize = useRef(doc.data!.byteLength);
  if (cur.data) fileSize.current = cur.data.byteLength;
  const toolsRef = useRef(tools);
  toolsRef.current = tools;
  /** Áp dụng thao tác đang dở (nếu có) rồi trả về bước mới nhất */
  const settle = useCallback(() => {
    if (toolsRef.current.pending) toolsRef.current.flush();
    return latest.current.list[latest.current.i];
  }, []);
  const size = pristine ? cur.size : shownBase ? tools.view : cur.size;
  const openPage = (p: 'info' | 'print' | 'saveas' | 'options') => { settle(); setBsInitial(p); setBackstage(true); };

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
  // Thu phóng thì giữ nguyên chỗ đang nhìn ở giữa màn hình (app di động đã tự giữ theo hai ngón tay)
  const center = useRef({ x: 0.5, y: 0.5 });
  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el || IS_MOBILE_APP) return;
    const { x, y } = center.current;
    el.scrollLeft = x * el.scrollWidth - el.clientWidth / 2;
    el.scrollTop = y * el.scrollHeight - el.clientHeight / 2;
  }, [zoom]);
  const onScroll = () => {
    const el = areaRef.current!;
    center.current = { x: el.scrollWidth > el.clientWidth ? (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth : 0.5, y: el.scrollHeight > el.clientHeight ? (el.scrollTop + el.clientHeight / 2) / el.scrollHeight : 0.5 };
  };
  const setZoom = useCallback((z: number) => {
    setFitMode(false);
    setManualZoom(IS_MOBILE_APP ? z : Math.min(5, Math.max(0.1, Math.round(z * 100) / 100)));
  }, []);

  usePinchZoom(areaRef, zoom, setZoom, IS_MOBILE_APP && active && !backstage && !tool, minimum);
  useCtrlWheel(areaRef, zoom, setZoom, !IS_MOBILE_APP && active && !backstage);

  const step = useCallback((d: number) => {
    const { list, i } = latest.current, n = Math.max(0, Math.min(list.length - 1, i + d));
    if (n === i) return;
    putHist({ list, i: n });
    onDirty();
  }, [putHist, onDirty]);
  // Đang có thao tác dở thì Hoàn tác bỏ thao tác đó trước
  const undo = useCallback(() => { if (toolsRef.current.pending) toolsRef.current.cancel(); else step(-1); }, [step]);
  const redo = useCallback(() => step(1), [step]);
  const resetOriginal = useCallback(() => {
    toolsRef.current.cancel();
    const { list, i } = latest.current;
    if (list[i] === original) return;
    const next = [...list.slice(0, i + 1), original].slice(-25);
    putHist({ list: next, i: next.length - 1 });
    onDirty();
  }, [original, putHist, onDirty]);

  const stateRef = useRef({ size, resetOriginal });
  stateRef.current = { size, resetOriginal };

  const imageAiApi = useMemo<ImageAiApi>(() => ({
    getName: () => latest.current.list[latest.current.i].name,
    getSize: () => stateRef.current.size,
    async getPreviewBase64() {
      const src = await decode(settle());
      const s = Math.min(1, 1568 / Math.max(src.width, src.height));
      const c = s < 1 ? resize(src, Math.round(src.width * s), Math.round(src.height * s)) : src;
      const png = hasAlpha(c);
      const media = png ? 'image/png' : 'image/jpeg';
      return { data: c.toDataURL(media, 0.9).split(',')[1], media };
    },
    async applyCanvas(fn) {
      const out = fn(await decode(settle()));
      commit(out);
      return { w: out.width, h: out.height };
    },
    reset: () => stateRef.current.resetOriginal(),
  }), [commit, settle]);

  const transform = useCallback(async (fn: (c: HTMLCanvasElement) => HTMLCanvasElement) => {
    if (busy) return;
    setBusy(true);
    try {
      commit(fn(await decode(settle())));
    } catch (e) {
      flash(String((e as Error).message || e));
    } finally {
      setBusy(false);
    }
  }, [busy, commit, settle, flash]);

  const save = useCallback(async (): Promise<boolean> => {
    try {
      const snap = settle(), data = await snap.bytes;
      const r = await saveOut(doc.id, data, snap.name, { mime: imageMimeOf(snap.name) });
      if (!r) return false;
      await onSaved(data, r.name);
      flash(t('Saved "{name}"', { name: r.path ?? r.name }));
      return true;
    } catch (e) { flash(t("Couldn't save: {e}", { e: (e as Error).message })); return false; }
  }, [doc.id, settle, onSaved, flash]);
  // Tự động lưu và hộp hỏi lưu khi đóng
  useLayoutEffect(() => registerSaver(doc.id, { snapshot: async () => ({ data: await cur.bytes, name: cur.name }), save }));

  const makePdf = useCallback(async (): Promise<ArrayBuffer> => {
    const src = await decode(settle());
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
  }, [settle]);

  const saveAs = useCallback(async (outName: string, type: string, to?: string): Promise<boolean> => {
    // PDF là bản sao để gửi hoặc in: ảnh đang mở giữ nguyên tên và lịch sử sửa
    if (type === 'pdf') {
      try {
        const r = await saveOut(doc.id, await makePdf(), outName, { mime: 'application/pdf', copy: true, to });
        if (r) flash(t('Saved "{name}"', { name: r.path ?? r.name }));
        return !!r;
      } catch (e) { flash(t("Couldn't save: {e}", { e: (e as Error).message })); return false; }
    }
    const mime = type === 'jpg' ? 'image/jpeg' : type === 'webp' ? 'image/webp' : 'image/png';
    const at = settle();
    let buf: ArrayBuffer, r;
    try {
      let out = await decode(at);
      if (mime === 'image/jpeg') {
        const src = out;
        out = newCanvas(src.width, src.height);
        const g = out.getContext('2d')!;
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, out.width, out.height);
        g.drawImage(src, 0, 0);
      }
      buf = await canvasToArrayBuffer(out, mime);
      r = await saveOut(doc.id, buf, outName, { mime, as: true, to });
    } catch (e) { flash(t("Couldn't save: {e}", { e: (e as Error).message })); return false; }
    if (!r) return false;
    // Từ đây tệp đang mở là tệp mới: đổi tên trong lịch sử, nếu không lần Lưu sau vẫn dùng tên cũ và hỏi lại nơi lưu
    const stem = (n: string) => n.replace(/\.[^.]+$/, '');
    await Promise.all(latest.current.list.map((s) => s.bytes)); // các bước còn chờ nén thì nén xong rồi mới đổi tên
    const renamed = new Map<Snap, Snap>();
    for (const s of new Set([original, ...latest.current.list])) {
      renamed.set(s, s === at ? { ...snapOf(buf, r.name), size: s.size } : { ...s, name: stem(r.name) + s.name.slice(stem(s.name).length) });
    }
    putHist({ list: latest.current.list.map((s) => renamed.get(s)!), i: latest.current.i });
    setOriginal(renamed.get(original)!);
    await onSaved(buf, r.name);
    flash(t('Saved "{name}"', { name: r.path ?? r.name }));
    return true;
  }, [doc.id, original, settle, makePdf, putHist, onSaved, flash]);

  useEffect(() => {
    if (!active || backstage) return;
    const onKey = (e: KeyboardEvent) => {
      // F12 / Ctrl+Shift+S: Lưu Như; Alt+F: thẻ Tệp (như Office)
      const shiftS = (e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 's';
      if ((e.key === 'F12' && !e.ctrlKey && !e.altKey) || shiftS) { e.preventDefault(); openPage('saveas'); return; }
      if (e.altKey && !e.ctrlKey && e.key.toLowerCase() === 'f') { e.preventDefault(); openPage('info'); return; }
      if (e.target instanceof Element && e.target.closest('.ai-panel')) return;
      if (!(e.ctrlKey || e.metaKey)) {
        if (imageToolKey(tools, e)) e.preventDefault();
        else if (e.key === 'Escape' && tool && !isTyping(e.target)) { e.preventDefault(); tools.pick(null); }
        return;
      }
      const k = e.key.toLowerCase();
      if (k === 's') { e.preventDefault(); void save(); }
      else if (k === 'p' || e.key === 'F2') { e.preventDefault(); openPage('print'); }
      else if (isTyping(e.target)) return;
      else if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const meta = KIND_META[doc.fmt.kind];
  const canUndo = hist.i > 0 || tools.pending, canReset = cur !== original;

  const qat = active && qatEl && createPortal(
    <>
      <QatButton icon="save" title={t('Save (Ctrl+S)')} onClick={() => void save()} />
      <QatButton icon="undo" title={t('Undo (Ctrl+Z)')} onClick={undo} disabled={!canUndo} />
      <QatButton icon="redo" title={t('Redo (Ctrl+Y)')} onClick={redo} disabled={hist.i >= hist.list.length - 1} />
      <QatButton icon="open" title={t('Open')} onClick={shared.onOpen} />
      <QatButton icon="print" title={t('Print')} onClick={() => openPage('print')} />
    </>, qatEl);

  if (backstage) {
    return (
      <>
        {qat}
        <Backstage mode="doc" accent={meta.color} initial={bsInitial} {...shared}
          doc={{
            name: cur.name,
            fmt: doc.fmt,
            size: fileSize.current,
            id: doc.id,
            onSave: save,
            onSaveAs: saveAs,
            saveTypes: [
              { ext: 'png', label: t('PNG Image') },
              { ext: 'jpg', label: t('JPEG Image') },
              { ext: 'webp', label: t('WebP Image') },
              { ext: 'pdf', label: 'PDF' },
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
        <RibbonTabs fileColor={meta.color} onFile={() => openPage('info')} tab="home" setTab={() => {}} tabs={[{ k: 'home', label: t('Home') }]}
          right={<><span className="app-name">{canReset ? t('Edited') : t('Picture')}</span>
            <button className={`ai-btn ${aiOpen ? 'on' : ''}`} title={t('AI Assistant')} onClick={() => setAiOpen((v) => !v)}>✦ {t('AI')}</button>
            <ShareButton flash={flash} getFile={async () => { const s = settle(); return { name: s.name, data: await s.bytes }; }} /></>} />
        <div className="ribbon-body">
          <Group label={t('File')}>
            <Big icon="open" label={t('Open')} onClick={shared.onOpen} />
            <Big icon="save" label={t('Save')} onClick={() => void save()} />
            <Big icon="print" label={t('Print')} onClick={() => openPage('print')} />
          </Group>
          <Group label={t('Undo')}>
            <Big icon="undo" label={t('Undo')} disabled={!canUndo} onClick={undo} title={t('Undo (Ctrl+Z)')} />
            <Big icon="redo" label={t('Redo')} disabled={hist.i >= hist.list.length - 1} onClick={redo} title={t('Redo (Ctrl+Y)')} />
            <Big icon="reset" label={t('Reset')} disabled={!canReset} onClick={resetOriginal} title={t('Reset Picture')} />
          </Group>
          <Group label={t('Arrange')}>
            <Big icon="rotateLeft" label={t('Rotate Left 90°')} disabled={busy} onClick={() => void transform((c) => rotate(c, -90))} />
            <Big icon="rotateRight" label={t('Rotate Right 90°')} disabled={busy} onClick={() => void transform((c) => rotate(c, 90))} />
            <Big icon="flipH" label={t('Flip Horizontal')} disabled={busy} onClick={() => void transform((c) => flip(c, true))} />
            <Big icon="flipV" label={t('Flip Vertical')} disabled={busy} onClick={() => void transform((c) => flip(c, false))} />
          </Group>
          <Group label={t('Zoom')}>
            <Big icon="fit" label={t('Fit to Window')} active={fitMode} onClick={() => setFitMode(true)} />
            <Big icon="zoomIn" label={t('Zoom In')} onClick={() => setZoom(zoom + 0.15)} />
            <Big icon="zoomOut" label={t('Zoom Out')} onClick={() => setZoom(zoom - 0.15)} />
            <Big icon="fit" label="100%" active={!fitMode && Math.abs(zoom - 1) < 0.01} onClick={() => setZoom(1)} />
          </Group>
          <Group label={t('Window')}>
            <Big icon="full" label={t('Full Screen')} onClick={() => document.documentElement.requestFullscreen?.()} />
          </Group>
        </div>
      </div>

      <ImageToolBar tools={tools} />
      <div className="img-main">
        <ImageToolStrip tools={tools} disabled={busy} viewTool />
        <div className="doc-area engine-image" ref={areaRef} onScroll={onScroll}>
          <div className="img-stage">
            {shownBase ? <div className="img-frame"><ImageToolStage tools={tools} zoom={zoom} /></div> : url && (
              <div className="img-frame" onDoubleClick={IS_MOBILE_APP ? undefined : () => { if (fitMode) setZoom(1); else setFitMode(true); }}>
                <img
                  className="img-canvas"
                  src={url}
                  alt={cur.name}
                  draggable={false}
                  style={size.w && size.h ? { width: Math.max(1, Math.round(size.w * zoom)), height: Math.max(1, Math.round(size.h * zoom)) } : undefined}
                  onLoad={(e) => {
                    const im = e.currentTarget;
                    if (im.naturalWidth && im.naturalHeight) { original.size = { w: im.naturalWidth, h: im.naturalHeight }; redraw(); }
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

      <footer className="statusbar">
        <span>{size.w ? `${Math.round(size.w)} × ${Math.round(size.h)} px` : t(doc.fmt.label)}</span>
        <span className="sb-sep">·</span>
        <span>{fmtSize(fileSize.current)}</span>
        <span className="spacer" />
        <button className={`sb-fit ${fitMode ? 'on' : ''}`} onClick={() => setFitMode(!fitMode)}>{t('Fit to Window')}</button>
        <ZoomBar zoom={zoom} setZoom={setZoom} />
      </footer>
    </div>
  );
}
