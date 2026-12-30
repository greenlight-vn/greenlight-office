// Sửa ảnh nằm trong Bảng tính hoặc Văn bản: phần sửa ảnh phủ lên đúng trang đang mở (không mở hộp thoại), bấm Xong thì trở lại trang.
// Công cụ dùng chung với cửa sổ Ảnh, xem imageTools.tsx.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { t } from './i18n';
import { toCanvas, toDataUrl } from './imageOps';
import { imageToolKey, ImageToolBar, ImageToolStage, ImageToolStrip, isTyping, useImageTools, type ImageTool } from './imageTools';

export type EditMode = 'crop' | 'rotate' | 'background' | 'draw' | 'adjust' | 'style';

export function ImageEditor({ src, initial = 'crop', preferPng, onDone, onCancel }: {
  src: string; initial?: EditMode; preferPng?: boolean; onDone: (dataUrl: string, size: { w: number; h: number }) => void; onCancel: () => void;
}) {
  const [h, setH] = useState<{ list: HTMLCanvasElement[]; i: number }>({ list: [], i: 0 });
  const latest = useRef(h);
  const put = (n: typeof h) => { latest.current = n; setH(n); };
  const [tool, setTool] = useState<ImageTool | null>(initial === 'draw' ? 'arrow' : initial);
  const [err, setErr] = useState('');
  const cur = h.list[h.i] ?? null;
  const push = (c: HTMLCanvasElement) => {
    const { list, i } = latest.current, n = [...list.slice(0, i + 1), c].slice(-30);
    // Ảnh lớn thì giữ ít bước hơn (khoảng 600 MB), luôn hoàn tác được ít nhất một bước
    while (n.length > 2 && n.reduce((a, x) => a + x.width * x.height, 0) > 150e6) n.shift();
    put({ list: n, i: n.length - 1 });
  };
  const tools = useImageTools({ base: cur, tool, setTool, commit: push });
  const undo = () => { if (tools.pending) tools.cancel(); else put({ ...latest.current, i: Math.max(0, latest.current.i - 1) }); };
  const redo = () => { const { list, i } = latest.current; put({ list, i: Math.min(list.length - 1, i + 1) }); };
  // Ảnh gốc giữ riêng: lịch sử có giới hạn nên bước đầu có thể đã bị bỏ
  const original = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    let off = false;
    toCanvas(src).then((c) => { if (!off) { original.current = c; put({ list: [c], i: 0 }); } }, () => { if (!off) setErr(t('Cannot open this picture.')); });
    return () => { off = true; };
  }, [src]);

  const done = () => {
    tools.flush();
    const { list, i } = latest.current, out = list[i];
    if (!out) return;
    if (out === original.current) { onCancel(); return; }
    onDone(toDataUrl(out, preferPng ?? /^data:image\/png/i.test(src)), { w: out.width, h: out.height });
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && !isTyping(e.target) && (k === 'z' || k === 'y')) { if (k === 'y' || e.shiftKey) redo(); else undo(); }
      else if (e.target instanceof HTMLTextAreaElement) return;
      else if (imageToolKey(tools, e)) { /* đã xử lý */ }
      else if (e.key === 'Escape') onCancel();
      else return;
      e.preventDefault(); e.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  /* ----- Chỗ đặt: phủ lên cửa sổ tài liệu đang mở ----- */
  const anchor = useRef<HTMLSpanElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => { setHost(anchor.current?.closest<HTMLElement>('.sheet-full, .docwin') ?? document.body); }, []);
  const [area, setArea] = useState<HTMLDivElement | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!area) return;
    const ro = new ResizeObserver(() => setBox({ w: area.clientWidth, h: area.clientHeight }));
    ro.observe(area);
    return () => ro.disconnect();
  }, [area]);
  const { view } = tools;
  const zoom = view.w && box.w ? Math.max(0.02, Math.min(2, (box.w - 48) / view.w, (box.h - 48) / view.h)) : 1;

  return <>
    <span ref={anchor} hidden />
    {host && createPortal(
      <div className="ie-page" role="region" aria-label={t('Edit Picture')} onMouseDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
        <div className="ie-head">
          <b>{t('Edit Picture')}</b>
          <button className="btn" onClick={undo} disabled={!tools.pending && h.i === 0} title={t('Undo (Ctrl+Z)')}>↶ {t('Undo')}</button>
          <button className="btn" onClick={redo} disabled={h.i >= h.list.length - 1} title={t('Redo (Ctrl+Y)')}>↷ {t('Redo')}</button>
          <button className="btn" onClick={() => { tools.cancel(); push(original.current!); }} disabled={!cur || cur === original.current}>{t('Reset Picture')}</button>
          {cur && <span className="muted">{cur.width} × {cur.height} px</span>}
          <span className="spacer" />
          <button className="btn" onClick={onCancel}>{t('Cancel')}</button>
          <button className="btn primary" onClick={done} disabled={!cur}>{t('Done')}</button>
        </div>
        <ImageToolBar tools={tools} />
        <div className="ie-body">
          <ImageToolStrip tools={tools} disabled={!cur} />
          <div className="ie-area" ref={setArea}>
            {err ? <div className="status bad">{err}</div> : !cur ? <div className="loading">{t('Loading…')}</div>
              : <div className="img-frame"><ImageToolStage tools={tools} zoom={zoom} /></div>}
          </div>
        </div>
      </div>, host)}
  </>;
}
