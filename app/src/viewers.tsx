import { trackPages, type PageState } from './pageIndicator';
import { lang, t } from './i18n';
import { decodeText } from './textfile';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type { Highlight, Rect } from './pdfsign';
import { BASELINE, CSS_FAMILY, LINE, loadEditFonts, setFontBase, type Box, type EditObj, type FontFamily, type TextEdit, type TextStyle } from './pdfEdit';
import type { CellObject, WorkBook } from 'xlsx';
import { readBook } from './sheetParse';
import { safeHref } from './safeHtml';
import { forwardKeys } from './shortcuts';

// ?v=2: bỏ qua bản worker lỗi MIME đã bị trình duyệt lưu đệm trước đây
pdfjs.GlobalWorkerOptions.workerSrc = `${workerUrl}?v=2`;

// Tệp phụ của PDF.js do scripts/pdfjs-assets.mjs chép vào public/pdfjs/. Phải chỉ rõ đường dẫn:
// PDF.js giải mã ảnh CCITT/JBIG2 (trang quét đen trắng) và JPEG 2000 bằng wasm, thiếu wasmUrl thì trang hiện trắng.
const PDFJS_ASSETS = new URL(`${import.meta.env.BASE_URL}pdfjs/`, location.href).href;
setFontBase(`${PDFJS_ASSETS}fonts/`);
let spareWorker: pdfjs.PDFWorker | null = null;
/** Khởi động sẵn luồng đọc PDF (nạp hơn 1 MB mã) để tệp PDF mở sau đó không phải chờ */
export function prewarmPdf() { try { spareWorker ??= new pdfjs.PDFWorker(); } catch { /* mở tệp sẽ tự tạo luồng */ } }

function openPdf(data: ArrayBuffer) {
  const worker = spareWorker && !spareWorker.destroyed ? spareWorker : null;
  spareWorker = null;
  const task = pdfjs.getDocument({
    ...(worker ? { worker } : {}),
    data: data.slice(0),
    wasmUrl: `${PDFJS_ASSETS}wasm/`,
    cMapUrl: `${PDFJS_ASSETS}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${PDFJS_ASSETS}standard_fonts/`,
    iccUrl: `${PDFJS_ASSETS}iccs/`,
  });
  // PDF.js chỉ tự đóng luồng do chính nó tạo: luồng dựng sẵn phải đóng cùng tài liệu để trả bộ nhớ
  if (worker) { const destroy = task.destroy.bind(task); task.destroy = async () => { try { await destroy(); } finally { worker.destroy(); } }; }
  return task;
}

interface ViewProps { onMobileWidth?: (width: number) => void; data: ArrayBuffer; zoom: number; onInfo?: (info: string) => void }

/* ---------------- PDF ---------------- */
export type PdfTool = 'none' | 'highlight' | 'erase' | 'sign' | 'text' | 'edittext' | 'cover';
/** Thay đổi của một đối tượng chỉnh sửa (vị trí, kích thước, nội dung, kiểu chữ) */
export type EditPatch = Partial<Box & TextStyle & { text: string }>;
interface PdfProps extends ViewProps {
  rotation?: number; targetPage?: number;
  /** Độ rộng trang lớn nhất (px ở 100%), để khung xem trước tự thu phóng cho vừa */
  onPageWidth?: (w: number) => void;
  tool?: PdfTool; color?: string; marks?: Highlight[];
  onMark?: (h: Highlight) => void; onErase?: (id: string) => void;
  /** Đã chọn vị trí đặt chữ ký (đơn vị PDF) */
  onPlace?: (page: number, rect: Rect) => void;
  /** Khung chữ ký đã vẽ, đang chờ chọn chứng thư */
  pendingSign?: { page: number; rect: Rect } | null;
  /** Chỉnh sửa: chữ, ảnh, vùng che chưa ghi vào tệp (toạ độ pt, gốc trên-trái trang đang nhìn) */
  edits?: EditObj[]; selected?: string | null; textStyle?: TextStyle;
  onEditAdd?: (o: EditObj) => void; onEditChange?: (id: string, patch: EditPatch) => void;
  onEditRemove?: (id: string) => void; onSelect?: (id: string | null) => void; onHint?: (msg: string) => void;
}
interface PageRec { wrap: HTMLDivElement; marks: HTMLDivElement; edits: HTMLDivElement; textLayer: HTMLDivElement; canvas: HTMLCanvasElement; vp: pdfjs.PageViewport }
/** Một dòng chữ có sẵn trên trang (điểm nhìn, pt) */
interface TextLine { x: number; base: number; w: number; size: number; top: number; bottom: number; str: string; bold: boolean; italic: boolean; family: FontFamily }
const NO_EDITS: EditObj[] = [];
const DEFAULT_STYLE: TextStyle = { family: 'sans', size: 12, color: '#000000', bold: false, italic: false };
const hex2 = (v: number) => Math.round(v).toString(16).padStart(2, '0');

/** Màu nền (màu nhiều nhất) và màu mực (khác nền nhất) của một vùng trên ảnh trang đã vẽ */
function sampleColors(p: PageRec, b: Box, ringOnly: boolean): { bg: string; ink: string } {
  const k = p.canvas.width / (p.vp.width / p.vp.scale);
  const x = Math.max(0, Math.floor(b.x * k)), y = Math.max(0, Math.floor(b.y * k));
  const w = Math.min(p.canvas.width - x, Math.ceil(b.w * k)), h = Math.min(p.canvas.height - y, Math.ceil(b.h * k));
  if (w < 1 || h < 1) return { bg: '#ffffff', ink: '#000000' };
  let d: Uint8ClampedArray;
  try { d = p.canvas.getContext('2d')!.getImageData(x, y, w, h).data; } catch { return { bg: '#ffffff', ink: '#000000' }; }
  const buckets = new Map<number, [number, number, number, number]>();
  let best: [number, number, number, number] | null = null;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (ringOnly && i > 1 && i < w - 2 && j > 1 && j < h - 2) continue;
    const o = (j * w + i) * 4, key = ((d[o] >> 3) << 10) | ((d[o + 1] >> 3) << 5) | (d[o + 2] >> 3);
    let q = buckets.get(key);
    if (!q) { q = [0, 0, 0, 0]; buckets.set(key, q); }
    q[0]++; q[1] += d[o]; q[2] += d[o + 1]; q[3] += d[o + 2];
    if (!best || q[0] > best[0]) best = q;
  }
  const bg = best ? [best[1] / best[0], best[2] / best[0], best[3] / best[0]] : [255, 255, 255];
  let far = 0, ink = [0, 0, 0];
  for (let o = 0; o < d.length; o += 4) {
    const dist = (d[o] - bg[0]) ** 2 + (d[o + 1] - bg[1]) ** 2 + (d[o + 2] - bg[2]) ** 2;
    if (dist > far) { far = dist; ink = [d[o], d[o + 1], d[o + 2]]; }
  }
  return { bg: `#${bg.map(hex2).join('')}`, ink: far < 1600 ? '#000000' : `#${ink.map(hex2).join('')}` };
}

export function PdfView({ data, onMobileWidth, zoom, rotation = 0, targetPage = 1, onInfo, onPageWidth, tool = 'none', color = '#ffe14d', marks = [], onMark, onErase, onPlace, pendingSign,
  edits = NO_EDITS, selected = null, textStyle = DEFAULT_STYLE, onEditAdd, onEditChange, onEditRemove, onSelect, onHint }: PdfProps) {
  const host = useRef<HTMLDivElement>(null);
  const pages = useRef<PageRec[]>([]);
  const [doc, setDoc] = useState<pdfjs.PDFDocumentProxy | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [rendered, setRendered] = useState(0);
  const cb = useRef({ onMark, onErase, onPlace, tool, color, onEditAdd, onEditChange, onEditRemove, onSelect, onHint, edits, selected, textStyle, doc, rotation });
  cb.current = { onMark, onErase, onPlace, tool, color, onEditAdd, onEditChange, onEditRemove, onSelect, onHint, edits, selected, textStyle, doc, rotation };
  /** Hộp chữ vừa tạo, chờ vẽ xong để vào chế độ gõ */
  const pendingEdit = useRef<{ id: string; all: boolean } | null>(null);
  const lineCache = useRef(new Map<string, Promise<TextLine[]>>());
  const lastLayout = useRef('');
  const lastDoc = useRef<pdfjs.PDFDocumentProxy | null>(null);

  useEffect(() => {
    let alive = true;
    setErr('');
    setLoading(true);
    const task = openPdf(data);
    task.promise.then(async (d) => {
      if (!alive) return;
      setDoc(d); onInfo?.(t('Pages: {n}', { n: d.numPages }));
      if (!d.numPages) setLoading(false);
      if (onPageWidth) {
        let w = 0;
        for (let i = 1; i <= Math.min(d.numPages, 50); i++) w = Math.max(w, (await d.getPage(i)).getViewport({ scale: 1.33 }).width);
        if (alive && w) onPageWidth(w);
      }
    }, (e) => { if (alive) { setErr(String(e)); setLoading(false); } });
    return () => { alive = false; task.destroy(); };
  }, [data]);

  useEffect(() => {
    if (!doc || !host.current) return;
    const el = host.current;
    const reuse = lastDoc.current === doc && pages.current.length === doc.numPages;
    lastDoc.current = doc;
    // Tệp được thay (lưu, hoàn tác, sửa trang) mà thu phóng không đổi: giữ chiều cao để không mất vị trí đang cuộn
    const layout = `${zoom}/${rotation}`;
    if (!reuse && lastLayout.current === layout && el.offsetHeight) el.style.minHeight = `${el.offsetHeight}px`;
    lastLayout.current = layout;
    if (!reuse) {
      el.innerHTML = '';
      pages.current = [];
    }
    lineCache.current = new Map();
    let cancelled = false;
    let renderTask: pdfjs.RenderTask | null = null;
    let io: IntersectionObserver | null = null;
    // Chỉ vẽ các trang đang nhìn thấy và gần đó (như trình xem PDF của Chrome/Edge). Trước đây vẽ hết mọi trang ngay khi mở:
    // tệp 150 trang chiếm hơn 2 GB bộ nhớ ảnh, máy ì và cuộn bị giật. Trang ở xa được trả bộ nhớ, cuộn tới thì vẽ lại.
    const near = new Set<number>();   // trang trong vùng nhìn thấy (cộng thêm một màn hình trên và dưới)
    const done = new Set<number>();   // trang đã vẽ đúng thu phóng hiện tại
    let wake: (() => void) | null = null;
    let anyOk = false;
    const poke = () => { const w = wake; wake = null; w?.(); };
    const specs: ({ page: pdfjs.PDFPageProxy; vp: pdfjs.PageViewport; ratio: number } | undefined)[] = [];
    const baseRatio = Math.min(window.devicePixelRatio || 1, 2);
    /** Lấy thông tin trang i (khổ giấy, chiều xoay) */
    const load = async (i: number) => {
      const page = await doc.getPage(i + 1);
      const vp = page.getViewport({ scale: zoom * 1.33, rotation: (page.rotate + rotation) % 360 });
      return (specs[i] ??= { page, vp, ratio: Math.min(baseRatio, 4096 / Math.max(vp.width, vp.height, 1)) });
    };
    /** Đặt khung trang i theo khổ vp; ảnh cũ (nếu có) kéo giãn tạm theo khung mới -> không bị nháy xám/trắng khi zoom */
    const fit = (i: number, vp: pdfjs.PageViewport) => {
      const rec = pages.current[i], w = `${Math.floor(vp.width)}px`, h = `${Math.floor(vp.height)}px`;
      if (rec.wrap.style.width !== w) { rec.wrap.style.width = w; rec.canvas.style.width = w; }
      if (rec.wrap.style.height !== h) { rec.wrap.style.height = h; rec.canvas.style.height = h; }
      rec.wrap.style.setProperty('--total-scale-factor', String(vp.scale));
      rec.vp = vp;
    };
    const blank = (w: string, h: string) => {
      const c = document.createElement('canvas');
      c.width = 0; c.height = 0; c.style.width = w; c.style.height = h;
      return c;
    };
    /** Trang cần vẽ tiếp: trang chưa vẽ gần giữa khung nhìn nhất */
    const pick = (root: Element | null) => {
      const r = root?.getBoundingClientRect();
      const mid = r ? (r.top + r.bottom) / 2 : window.innerHeight / 2;
      let best = -1, dist = Infinity;
      for (const i of near) {
        if (done.has(i) || !pages.current[i]) continue;
        const b = pages.current[i].wrap.getBoundingClientRect(), d = Math.abs((b.top + b.bottom) / 2 - mid);
        if (d < dist) { dist = d; best = i; }
      }
      return best;
    };
    /** Giữ ảnh của tối đa KEEP trang; trang xa khung nhìn nhất được trả bộ nhớ trước */
    const KEEP = 12;
    const trim = (root: Element | null) => {
      const drawn = pages.current.map((_, i) => i).filter((i) => pages.current[i].canvas.width > 0);
      if (drawn.length <= KEEP) return;
      const r = root?.getBoundingClientRect();
      const mid = r ? (r.top + r.bottom) / 2 : window.innerHeight / 2;
      const far = drawn.filter((i) => !near.has(i)).map((i) => {
        const b = pages.current[i].wrap.getBoundingClientRect();
        return { i, d: Math.abs((b.top + b.bottom) / 2 - mid) };
      }).sort((a, b) => b.d - a.d);
      for (let k = 0; k < far.length && drawn.length - k > KEEP; k++) {
        const rec = pages.current[far[k].i];
        const c = blank(rec.canvas.style.width, rec.canvas.style.height);
        rec.canvas.width = 0; rec.canvas.height = 0;   // trả bộ nhớ ngay, không chờ thu gom
        rec.canvas.replaceWith(c);
        rec.canvas = c;
        done.delete(far[k].i);
      }
    };
    const renderPage = async (i: number) => {
      const { page, vp, ratio } = specs[i] ?? await load(i);
      if (cancelled) return;
      fit(i, vp);
      const w = `${Math.floor(vp.width)}px`, h = `${Math.floor(vp.height)}px`;
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vp.width * ratio);
      canvas.height = Math.floor(vp.height * ratio);
      canvas.style.width = w;
      canvas.style.height = h;
      renderTask = page.render({ canvas, viewport: vp, transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined });
      await renderTask.promise;
      if (cancelled) { canvas.width = 0; canvas.height = 0; return; }
      const rec = pages.current[i];
      if (rec.canvas.width > 0) { rec.canvas.width = 0; rec.canvas.height = 0; }
      rec.canvas.replaceWith(canvas);
      rec.canvas = canvas;
      done.add(i);
      setLoading(false);
      // Lớp chữ trong suốt: chọn/chép chữ và bôi đánh dấu theo dòng chữ
      const tl = document.createElement('div');
      tl.className = 'textLayer';
      await new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: tl, viewport: vp }).render().catch(() => {});
      if (cancelled) return;
      rec.textLayer.replaceWith(tl);
      rec.textLayer = tl;
      setRendered((n) => n + 1);
    };
    (async () => {
      const total = doc.numPages;
      // Tệp nhiều trang: chỉ đọc khổ của vài trang đầu rồi vẽ ngay, các trang sau tạm lấy khổ trang 1 và đọc dần ở dưới.
      // Trước đây phải đọc hết mọi trang mới hiện trang đầu (tệp trên 1000 trang chờ hơn một giây).
      const head = reuse || onMobileWidth ? total : Math.min(total, 6);
      for (let i = 0; i < head && !cancelled; i++) await load(i);
      if (cancelled) return;
      if (!total) { el.style.minHeight = ''; setLoading(false); return; }
      if (reuse) for (let i = 0; i < total; i++) fit(i, specs[i]!.vp);
      else {
        // Dựng sẵn khung cho mọi trang (thanh cuộn, số trang, nhảy trang đúng ngay), ảnh trang vẽ sau
        const all = document.createDocumentFragment();
        for (let i = 0; i < total; i++) {
          const canvas = blank('', '');
          const tl = document.createElement('div');
          tl.className = 'textLayer';
          const wrap = document.createElement('div');
          wrap.className = 'page pdf-page';
          wrap.dataset.page = String(i);
          const mk = document.createElement('div'); mk.className = 'pdf-marks';
          const ed = document.createElement('div'); ed.className = 'pdf-edits';
          wrap.append(canvas, mk, tl, ed);
          all.appendChild(wrap);
          const vp = (specs[i] ?? specs[0]!).vp;
          pages.current.push({ wrap, marks: mk, edits: ed, textLayer: tl, canvas, vp });
          fit(i, vp);
        }
        el.appendChild(all);
      }
      if (onMobileWidth) onMobileWidth(Math.ceil(specs.reduce((w, s) => Math.max(w, s!.vp.width / zoom), 0) - 1e-6));
      el.style.minHeight = '';
      setRendered((n) => n + 1);
      if (head < total) void (async () => {
        for (let i = head; i < total; i += 50) {
          const some = Array.from({ length: Math.min(50, total - i) }, (_, k) => i + k);
          await Promise.all(some.map(load));
          if (cancelled) return;
          for (const k of some) fit(k, specs[k]!.vp);
        }
        setRendered((n) => n + 1); // đặt lại vùng đánh dấu, chữ sửa theo khổ trang thật
      })().catch(() => { /* trang hỏng: báo khi vẽ tới trang đó */ });
      // Khung cuộn chứa trang (vùng soạn, khung xem trước khi in)
      let root: HTMLElement | null = el.parentElement;
      while (root && !(/(auto|scroll)/.test(getComputedStyle(root).overflowY) || /(auto|scroll)/.test(getComputedStyle(root).overflowX))) root = root.parentElement;
      io = new IntersectionObserver((ents) => {
        for (const e of ents) {
          const i = Number((e.target as HTMLElement).dataset.page);
          if (e.isIntersecting) near.add(i); else near.delete(i);
        }
        poke();
      }, { root, rootMargin: '100% 25%' });
      for (const p of pages.current) io.observe(p.wrap);
      while (!cancelled) {
        const i = pick(root);
        if (i < 0) { await new Promise<void>((res) => { wake = res; }); continue; }
        try { await renderPage(i); anyOk = true; }
        catch (e) {
          // Chưa vẽ được trang nào: báo lỗi như trước. Đã có trang vẽ được: một trang hỏng không làm mất cả tài liệu
          if (cancelled || !anyOk) throw e;
          console.warn('pdf page', i + 1, e);
          done.add(i);
        }
        if (!cancelled) trim(root);
      }
    })().catch((e) => {
      el.style.minHeight = '';
      // Tài liệu được thay (hoàn tác, lưu, ký) khi đang vẽ: bỏ qua lỗi "đã huỷ"
      if (cancelled || e?.name === 'RenderingCancelledException' || /destroy|cancel/i.test(String(e))) return;
      setErr(String(e));
      setLoading(false);
    });
    return () => { cancelled = true; renderTask?.cancel(); io?.disconnect(); poke(); };
  }, [doc, zoom, rotation]);

  const lastJump = useRef('');
  useEffect(() => {
    const key = [targetPage, rotation].join('/');
    const wrap = pages.current[targetPage - 1]?.wrap;
    if (wrap && lastJump.current !== key && wrap.getClientRects().length) {
      lastJump.current = key;
      wrap.scrollIntoView({ block: 'start' });
    }
  }, [rendered, targetPage, rotation]);

  // Vẽ các vùng đánh dấu chưa lưu
  useEffect(() => {
    for (const [i, p] of pages.current.entries()) {
      p.marks.innerHTML = '';
      for (const m of marks) {
        if (m.page !== i) continue;
        for (const r of m.rects) {
          const [a, b] = p.vp.convertToViewportPoint(r[0], r[1]), [c, d] = p.vp.convertToViewportPoint(r[2], r[3]);
          const div = document.createElement('div');
          div.className = 'pdf-mark';
          div.dataset.id = m.id;
          div.title = t('Click to remove');
          Object.assign(div.style, { left: `${Math.min(a, c)}px`, top: `${Math.min(b, d)}px`, width: `${Math.abs(c - a)}px`, height: `${Math.abs(d - b)}px`, background: m.color, mixBlendMode: /^#(ffffff|000000)$/i.test(m.color) ? 'normal' : '' });
          p.marks.appendChild(div);
        }
      }
      if (pendingSign?.page === i) {
        const r = pendingSign.rect;
        const [a, b] = p.vp.convertToViewportPoint(r[0], r[1]), [c, d] = p.vp.convertToViewportPoint(r[2], r[3]);
        const div = document.createElement('div');
        div.className = 'pdf-drag sign';
        Object.assign(div.style, { left: `${Math.min(a, c)}px`, top: `${Math.min(b, d)}px`, width: `${Math.abs(c - a)}px`, height: `${Math.abs(d - b)}px` });
        p.marks.appendChild(div);
        if (!div.getBoundingClientRect().height) continue;
        div.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [marks, rendered, pendingSign]);

  /** Vào chế độ gõ chữ cho một hộp chữ */
  const startTyping = (id: string, selectAll: boolean) => {
    const box = host.current?.querySelector<HTMLElement>(`.pdf-edit[data-eid="${id}"]`);
    const tx = box?.querySelector<HTMLElement>('.pe-text');
    if (!box || !tx || tx.isContentEditable) return;
    tx.contentEditable = 'plaintext-only';
    box.classList.add('editing');
    tx.focus();
    const range = document.createRange();
    range.selectNodeContents(tx);
    if (!selectAll) range.collapse(false);
    const sel = window.getSelection(); sel?.removeAllRanges(); sel?.addRange(range);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); tx.blur(); } e.stopPropagation(); };
    const done = () => {
      tx.removeEventListener('blur', done); tx.removeEventListener('keydown', key);
      tx.contentEditable = 'false';
      box.classList.remove('editing');
      const text = tx.innerText.replace(/\r/g, '').replace(/\n$/, '');
      const o = cb.current.edits.find((x) => x.id === id);
      if (!o || o.kind !== 'text') return;
      if (!text.trim() && !o.cover) cb.current.onEditRemove?.(id);
      else if (text !== o.text) cb.current.onEditChange?.(id, { text });
    };
    tx.addEventListener('blur', done);
    tx.addEventListener('keydown', key);
  };

  // Vẽ các đối tượng chỉnh sửa chưa lưu (chữ, ảnh, vùng che) đè lên trang
  useEffect(() => {
    for (const [i, p] of pages.current.entries()) {
      const s = p.vp.scale, keep = new Set<string>();
      const put = (key: string, cls: string) => {
        let el = p.edits.querySelector<HTMLElement>(`[data-key="${key}"]`);
        if (!el) { el = document.createElement('div'); el.dataset.key = key; p.edits.appendChild(el); }
        const editing = el.classList.contains('editing');
        el.className = cls + (editing ? ' editing' : '');
        keep.add(key);
        return el;
      };
      const place = (el: HTMLElement, b: { x: number; y: number; w?: number; h?: number }) => {
        el.style.left = `${b.x * s}px`; el.style.top = `${b.y * s}px`;
        el.style.width = b.w === undefined ? '' : `${b.w * s}px`; el.style.height = b.h === undefined ? '' : `${b.h * s}px`;
      };
      for (const e of edits) {
        if (e.page !== i) continue;
        if (e.kind === 'text' && e.cover) { const c = put(`${e.id}:c`, 'pdf-edit-cover'); place(c, e.cover); c.style.background = e.cover.color; }
        const sel = e.id === selected;
        const el = put(e.id, `pdf-edit ${e.kind}${sel ? ' sel' : ''}`);
        el.dataset.eid = e.id;
        if (e.kind === 'text') {
          place(el, e);
          let tx = el.querySelector<HTMLElement>('.pe-text');
          if (!tx) { tx = document.createElement('div'); tx.className = 'pe-text'; tx.spellcheck = false; el.prepend(tx); }
          Object.assign(tx.style, { fontFamily: `"${CSS_FAMILY[e.family]}", ${e.family === 'serif' ? 'serif' : 'sans-serif'}`, fontSize: `${e.size * s}px`, lineHeight: String(LINE),
            fontWeight: e.bold ? '700' : '400', fontStyle: e.italic ? 'italic' : 'normal', color: e.color });
          if (!tx.isContentEditable && tx.textContent !== e.text) tx.textContent = e.text;
          el.title = sel ? '' : t('Double-click to edit the text');
        } else {
          place(el, e);
          if (e.kind === 'cover') el.style.background = e.color;
          else {
            let img = el.querySelector('img');
            if (!img) { img = document.createElement('img'); img.draggable = false; el.prepend(img); }
            if (img.getAttribute('src') !== e.url) img.src = e.url;
          }
        }
        const ctl = (cls: string, on: boolean, text = '') => {
          const c = el.querySelector(`.${cls}`);
          if (on && !c) { const b = document.createElement('span'); b.className = cls; b.textContent = text; el.appendChild(b); }
          else if (!on && c) c.remove();
        };
        ctl('pe-x', sel, '×');
        ctl('pe-h', sel && e.kind !== 'text');
      }
      for (const c of [...p.edits.children] as HTMLElement[]) if (!keep.has(c.dataset.key ?? '')) c.remove();
    }
    const pe = pendingEdit.current;
    if (pe && edits.some((e) => e.id === pe.id)) { pendingEdit.current = null; startTyping(pe.id, pe.all); }
  }, [edits, selected, rendered]);

  // Phím cho đối tượng đang chọn: Delete xoá, mũi tên dịch 1 pt, Esc bỏ chọn
  useEffect(() => {
    if (!selected) return;
    const h = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
      if (!host.current?.getClientRects().length) return;
      const o = cb.current.edits.find((x) => x.id === selected);
      if (!o) return;
      const step = e.shiftKey ? 10 : 1;
      if (e.key === 'Delete' || e.key === 'Backspace') cb.current.onEditRemove?.(selected);
      else if (e.key === 'Escape') cb.current.onSelect?.(null);
      else if (e.key === 'Enter' && o.kind === 'text') startTyping(selected, false);
      else if (e.key === 'ArrowLeft') cb.current.onEditChange?.(selected, { x: o.x - step });
      else if (e.key === 'ArrowRight') cb.current.onEditChange?.(selected, { x: o.x + step });
      else if (e.key === 'ArrowUp') cb.current.onEditChange?.(selected, { y: o.y - step });
      else if (e.key === 'ArrowDown') cb.current.onEditChange?.(selected, { y: o.y + step });
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [selected]);

  /** Các dòng chữ có sẵn của một trang (gộp những mảnh chữ liền nhau trên cùng một dòng) */
  const pageLines = (i: number): Promise<TextLine[]> => {
    const { doc, rotation } = cb.current;
    if (!doc) return Promise.resolve([]);
    const key = `${i}/${rotation}`;
    let job = lineCache.current.get(key);
    if (!job) {
      job = (async () => {
        const page = await doc.getPage(i + 1);
        const vp1 = page.getViewport({ scale: 1, rotation: (page.rotate + rotation) % 360 });
        const tc = await page.getTextContent();
        const parts: TextLine[] = [];
        for (const it of tc.items) {
          if (!('str' in it) || !it.str.trim()) continue;
          const m = pdfjs.Util.transform(vp1.transform, it.transform);
          if (m[0] <= 0 || Math.abs(m[1]) > 0.02 * Math.abs(m[0])) continue; // chỉ sửa chữ nằm ngang
          const size = Math.hypot(m[2], m[3]);
          if (size < 2) continue;
          const st = tc.styles[it.fontName];
          const asc = st && st.ascent > 0.4 && st.ascent < 1.3 ? st.ascent : 0.9, desc = st && st.descent < 0 && st.descent > -0.6 ? st.descent : -0.25;
          let fb = st?.fontFamily ?? '', bold = false, italic = false;
          try { // phông đã nạp khi vẽ trang: PDF.js cho biết đậm/nghiêng và họ phông thay thế
            const f = page.commonObjs.get(it.fontName) as { bold?: boolean; black?: boolean; italic?: boolean; fallbackName?: string } | null;
            bold = !!(f?.bold || f?.black); italic = !!f?.italic; fb = f?.fallbackName || fb;
          } catch { /* phông chưa nạp xong */ }
          parts.push({ x: m[4], base: m[5], w: it.width, size, top: m[5] - asc * size, bottom: m[5] - desc * size, str: it.str, bold, italic, family: /serif/.test(fb) && !/sans/.test(fb) ? 'serif' : 'sans' });
        }
        parts.sort((a, b) => a.base - b.base || a.x - b.x);
        const lines: TextLine[] = [];
        for (const q of parts) {
          const ln = lines.find((l) => Math.abs(l.base - q.base) < 0.2 * q.size && Math.abs(l.size - q.size) < 0.15 * q.size
            && q.x - (l.x + l.w) > -0.5 * q.size && q.x - (l.x + l.w) < 0.9 * q.size);
          if (!ln) { lines.push({ ...q }); continue; }
          const gap = q.x - (ln.x + ln.w);
          ln.str += (gap > 0.18 * q.size && !/\s$/.test(ln.str) && !/^\s/.test(q.str) ? ' ' : '') + q.str;
          ln.w = q.x + q.w - ln.x; ln.top = Math.min(ln.top, q.top); ln.bottom = Math.max(ln.bottom, q.bottom);
        }
        return lines;
      })();
      lineCache.current.set(key, job);
    }
    return job;
  };
  const lineAt = async (i: number, vx: number, vy: number) => {
    const hit = (await pageLines(i)).filter((l) => vx >= l.x - 2 && vx <= l.x + l.w + 2 && vy >= l.top - 1 && vy <= l.bottom + 1);
    return hit.sort((a, b) => a.w * a.size - b.w * b.size)[0] ?? null;
  };
  const lineBox = (l: TextLine): Box => ({ x: l.x - 1, y: l.top - 1, w: l.w + 2, h: l.bottom - l.top + 2 });
  const tools = useRef({ lineAt, lineBox, startTyping });
  tools.current = { lineAt, lineBox, startTyping };

  // Chuột: bôi theo chữ đã chọn, kéo khung (trang scan / đặt chữ ký), bấm để xoá
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const pageAt = (x: number, y: number) => pages.current.findIndex((p) => {
      const r = p.wrap.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    });
    const toPdf = (i: number, x1: number, y1: number, x2: number, y2: number): Rect => {
      const p = pages.current[i], r = p.wrap.getBoundingClientRect();
      const [ax, ay] = p.vp.convertToPdfPoint(x1 - r.left, y1 - r.top), [bx, by] = p.vp.convertToPdfPoint(x2 - r.left, y2 - r.top);
      return [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)];
    };
    const uid = () => Math.random().toString(36).slice(2, 10);
    let drag: { page: number; x: number; y: number; box: HTMLDivElement } | null = null;
    /** Đang kéo một đối tượng chỉnh sửa: di chuyển hoặc đổi kích thước */
    let edrag: { id: string; size: boolean; sx: number; sy: number; o: EditObj; scale: number; patch: EditPatch | null } | null = null;
    /** Điểm nhìn (pt) của vị trí chuột trên trang i */
    const viewPt = (i: number, x: number, y: number): [number, number] => {
      const p = pages.current[i], r = p.wrap.getBoundingClientRect();
      return [(x - r.left) / p.vp.scale, (y - r.top) / p.vp.scale];
    };
    const addLineEdit = async (i: number, vx: number, vy: number, coverOnly: boolean) => {
      const c = cb.current, line = await tools.current.lineAt(i, vx, vy);
      if (!line) { c.onHint?.(coverOnly ? t('Drag a box over the area to delete.') : t('No editable text here. On scanned pages use Delete Area, then Add Text.')); return; }
      const box = tools.current.lineBox(line), col = sampleColors(pages.current[i], box, false);
      if (coverOnly) { c.onEditAdd?.({ id: uid(), page: i, kind: 'cover', ...box, color: col.bg }); return; }
      await loadEditFonts().catch(() => {});
      const size = Math.round(line.size * 10) / 10;
      const obj: TextEdit = { id: uid(), page: i, kind: 'text', x: line.x, y: line.base - BASELINE[line.family] * size, text: line.str.trim(), family: line.family, size, color: col.ink,
        bold: line.bold, italic: line.italic, cover: { ...box, color: col.bg } };
      pendingEdit.current = { id: obj.id, all: false };
      c.onEditAdd?.(obj);
    };
    const dbl = (e: MouseEvent) => {
      const id = (e.target as HTMLElement).closest<HTMLElement>('.pdf-edit.text')?.dataset.eid;
      if (id) { e.preventDefault(); tools.current.startTyping(id, false); }
    };

    const down = (e: MouseEvent) => {
      const { tool } = cb.current;
      if (e.button !== 0) return;
      const tgt = e.target as HTMLElement;
      const typing = el.querySelector<HTMLElement>('.pe-text[contenteditable="plaintext-only"]');
      if (typing?.contains(tgt)) return;
      typing?.blur();
      const obj = tgt.closest<HTMLElement>('.pdf-edit');
      if (obj) {
        const id = obj.dataset.eid!, o = cb.current.edits.find((x) => x.id === id);
        e.preventDefault();
        if (!o) return;
        if (tgt.closest('.pe-x')) { cb.current.onEditRemove?.(id); return; }
        if (cb.current.selected !== id) cb.current.onSelect?.(id);
        edrag = { id, size: !!tgt.closest('.pe-h'), sx: e.clientX, sy: e.clientY, o, scale: pages.current[o.page].vp.scale, patch: null };
        return;
      }
      if (cb.current.selected) cb.current.onSelect?.(null);
      if (tool === 'text' || tool === 'edittext') {
        const i = pageAt(e.clientX, e.clientY);
        if (i < 0 || typing) return; // bấm ra ngoài khi đang gõ: chỉ kết thúc gõ
        e.preventDefault();
        const [vx, vy] = viewPt(i, e.clientX, e.clientY);
        if (tool === 'edittext') { void addLineEdit(i, vx, vy, false); return; }
        const st = cb.current.textStyle, id = uid();
        void loadEditFonts().catch(() => {}).then(() => {
          pendingEdit.current = { id, all: false };
          cb.current.onEditAdd?.({ id, page: i, kind: 'text', x: vx, y: vy - st.size * LINE / 2, text: '', ...st });
        });
        return;
      }
      if (tool === 'cover') {
        const i = pageAt(e.clientX, e.clientY);
        if (i < 0) return;
        e.preventDefault();
        const box = document.createElement('div');
        box.className = 'pdf-drag cover';
        pages.current[i].wrap.appendChild(box);
        drag = { page: i, x: e.clientX, y: e.clientY, box };
        return;
      }
      if (tool === 'erase') {
        const id = (e.target as HTMLElement).closest<HTMLElement>('.pdf-mark')?.dataset.id;
        if (id) cb.current.onErase?.(id);
        return;
      }
      const onText = (e.target as HTMLElement).closest('.textLayer span');
      if (tool === 'sign' || (tool === 'highlight' && !onText)) {
        const i = pageAt(e.clientX, e.clientY);
        if (i < 0) return;
        e.preventDefault();
        const box = document.createElement('div');
        box.className = tool === 'sign' ? 'pdf-drag sign' : 'pdf-drag';
        if (tool === 'highlight') box.style.background = cb.current.color;
        pages.current[i].wrap.appendChild(box);
        drag = { page: i, x: e.clientX, y: e.clientY, box };
      }
    };
    const move = (e: MouseEvent) => {
      if (edrag) {
        const d = edrag, o = d.o, dx = (e.clientX - d.sx) / d.scale, dy = (e.clientY - d.sy) / d.scale;
        if (!d.patch && Math.abs(dx) + Math.abs(dy) < 2 / d.scale) return;
        const node = el.querySelector<HTMLElement>(`.pdf-edit[data-eid="${d.id}"]`);
        if (d.size && o.kind !== 'text') {
          const w = Math.max(6, o.w + dx), h = o.kind === 'image' ? w * o.h / o.w : Math.max(6, o.h + dy);
          d.patch = { w, h };
          if (node) { node.style.width = `${w * d.scale}px`; node.style.height = `${h * d.scale}px`; }
        } else {
          d.patch = { x: o.x + dx, y: o.y + dy };
          if (node) { node.style.left = `${(o.x + dx) * d.scale}px`; node.style.top = `${(o.y + dy) * d.scale}px`; }
        }
        return;
      }
      if (!drag) return;
      const r = pages.current[drag.page].wrap.getBoundingClientRect();
      const x = Math.max(r.left, Math.min(r.right, e.clientX)), y = Math.max(r.top, Math.min(r.bottom, e.clientY));
      Object.assign(drag.box.style, { left: `${Math.min(x, drag.x) - r.left}px`, top: `${Math.min(y, drag.y) - r.top}px`, width: `${Math.abs(x - drag.x)}px`, height: `${Math.abs(y - drag.y)}px` });
    };
    const up = (e: MouseEvent) => {
      const { tool, color } = cb.current;
      if (edrag) {
        const d = edrag; edrag = null;
        if (d.patch) cb.current.onEditChange?.(d.id, d.patch);
        return;
      }
      if (drag) {
        const d = drag; drag = null; d.box.remove();
        const r = pages.current[d.page].wrap.getBoundingClientRect();
        const x = Math.max(r.left, Math.min(r.right, e.clientX)), y = Math.max(r.top, Math.min(r.bottom, e.clientY));
        const small = Math.abs(x - d.x) < 8 || Math.abs(y - d.y) < 8;
        if (tool === 'cover') {
          const [ax, ay] = viewPt(d.page, d.x, d.y), [bx, by] = viewPt(d.page, x, y);
          if (small) { void addLineEdit(d.page, ax, ay, true); return; }
          const box = { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) };
          cb.current.onEditAdd?.({ id: uid(), page: d.page, kind: 'cover', ...box, color: sampleColors(pages.current[d.page], box, true).bg });
          return;
        }
        if (tool === 'sign') {
          let rect = toPdf(d.page, d.x, d.y, x, y);
          if (small) { // bấm một lần: ô chữ ký mặc định 180 × 60 pt tại chỗ bấm
            const [px, py] = pages.current[d.page].vp.convertToPdfPoint(d.x - r.left, d.y - r.top);
            rect = [px - 90, py - 30, px + 90, py + 30];
          }
          cb.current.onPlace?.(d.page, rect);
        } else if (!small) cb.current.onMark?.({ id: uid(), page: d.page, rects: [toPdf(d.page, d.x, d.y, x, y)], color });
        return;
      }
      if (tool !== 'highlight') return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) return;
      const rects = [...sel.getRangeAt(0).getClientRects()].filter((q) => q.width > 0.5 && q.height > 0.5);
      if (!rects.length) return;
      const hs = rects.map((q) => q.height).sort((a, b) => a - b), med = hs[hs.length >> 1];
      const byPage = new Map<number, DOMRect[]>();
      for (const q of rects) {
        if (q.height > med * 2.5) continue; // bỏ khung bao của cả lớp chữ
        const i = pageAt(q.left + q.width / 2, q.top + q.height / 2);
        if (i < 0) continue;
        const list = byPage.get(i) ?? []; list.push(q); byPage.set(i, list);
      }
      for (const [i, list] of byPage) {
        // Gộp các mảnh trên cùng một dòng
        const lines: { l: number; t: number; r: number; b: number }[] = [];
        for (const q of list.sort((a, b) => a.top - b.top || a.left - b.left)) {
          const hit = lines.find((ln) => Math.abs(ln.t - q.top) < q.height * 0.5 && q.left <= ln.r + q.height && q.right >= ln.l - q.height);
          if (hit) { hit.l = Math.min(hit.l, q.left); hit.r = Math.max(hit.r, q.right); hit.t = Math.min(hit.t, q.top); hit.b = Math.max(hit.b, q.bottom); }
          else lines.push({ l: q.left, t: q.top, r: q.right, b: q.bottom });
        }
        cb.current.onMark?.({ id: uid(), page: i, rects: lines.map((ln) => toPdf(i, ln.l, ln.t, ln.r, ln.b)), color });
      }
      sel.removeAllRanges();
    };
    el.addEventListener('mousedown', down);
    el.addEventListener('dblclick', dbl);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    return () => { el.removeEventListener('mousedown', down); el.removeEventListener('dblclick', dbl); window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
  }, []);

  if (err) return <ErrorBox msg={t('Cannot read PDF: {e}', { e: err })} />;
  return <>
    {loading && <div className="loading">{t('Opening document…')}</div>}
    <div className={`page-stack pdf-stack tool-${tool}`} ref={host} />
  </>;
}

/* ---------------- Word (.docx) ---------------- */
export function DocxView({ data, onMobileWidth, zoom, onInfo }: ViewProps) {
  const host = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!host.current) return;
    const el = document.createElement('div');
    host.current.appendChild(el);
    let alive = true;
    setErr('');
    setLoading(true);
    // Dựng ngoài trang, lọc xong mới gắn vào: tệp lạ có thể nhúng HTML (altChunk) hoặc liên kết chạy mã
    const box = document.createElement('div');
    import('docx-preview').then(({ renderAsync }) => renderAsync(data, box, undefined, { inWrapper: true, breakPages: true, ignoreLastRenderedPageBreak: false, experimental: true, renderAltChunks: false }))
      .then(() => {
        if (!alive) return;
        for (const x of box.querySelectorAll('script, iframe, object, embed')) x.remove();
        for (const a of box.querySelectorAll('a')) {
          const href = safeHref(a.getAttribute('href') ?? '');
          if (href) { a.setAttribute('href', href); if (!href.startsWith('#')) { a.target = '_blank'; a.rel = 'noopener noreferrer'; } } else a.removeAttribute('href');
        }
        el.append(...box.childNodes);
        setLoading(false);
        const pages = el.querySelectorAll<HTMLElement>('section.docx');
        if (onMobileWidth && pages.length) onMobileWidth(Array.from(pages).reduce((w, page) => Math.max(w, page.offsetWidth), 0));
        onInfo?.(t('Pages: {n}', { n: pages.length }));
      })
      .catch((e) => { if (!alive) return; setErr(String(e)); setLoading(false); });
    return () => { alive = false; el.remove(); };
  }, [data]);
  if (err) return <ErrorBox msg={t('Cannot read Word document: {e}', { e: err })} />;
  return <>
    {loading && <div className="loading">{t('Opening document…')}</div>}
    <div className="docx-host" style={{ zoom }} ref={host} />
  </>;
}

/* ---------------- PowerPoint (.pptx) ---------------- */
// Xem bằng chính bộ đọc và bộ vẽ của GreenLight Presentation (app/slides), chạy trong khung riêng ở chế độ chỉ xem.
type SlideViewFrame = Window & { viewSlides?: (data: ArrayBuffer, zoom: number) => Promise<number>; setViewZoom?: (zoom: number) => void };

export function PptxView({ data, zoom, onInfo, onFail, onPage }: ViewProps & { onFail?: () => void; onPage?: (s: PageState) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const untrack = useRef<() => void>(undefined);
  const unforward = useRef<() => void>(undefined);
  useEffect(() => () => { untrack.current?.(); unforward.current?.(); }, []);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const load = async () => {
    const win = frame.current?.contentWindow as SlideViewFrame | null;
    if (!win?.viewSlides) return;
    setErr('');
    setLoading(true);
    try {
      const initialZoom = zoomRef.current;
      const n = await win.viewSlides(data.slice(0), initialZoom);
      if (zoomRef.current !== initialZoom) win.setViewZoom?.(zoomRef.current);
      setLoading(false);
      // Không đọc được trang nào -> chuyển sang bộ chuyển đổi (PDF) để hiển thị.
      if (!n) { if (onFail) onFail(); else setErr(t('No slides found')); return; }
      onInfo?.(t('Slides: {n}', { n }));
      // Trang chiếu đang xem / tổng số cho thanh trạng thái
      const viewer = win.document.getElementById('viewer');
      untrack.current?.();
      if (viewer && onPage) untrack.current = trackPages(viewer, '.view-slide', onPage);
    } catch (e) {
      setLoading(false);
      if (onFail) onFail(); else setErr(String(e));
    }
  };
  const ready = useRef(false);
  useEffect(() => { if (ready.current) void load(); }, [data]);
  useEffect(() => { (frame.current?.contentWindow as SlideViewFrame | null)?.setViewZoom?.(zoom); }, [zoom]);
  if (err) return <ErrorBox msg={t('Cannot read presentation: {e}', { e: err })} />;
  return <>
    {loading && <div className="loading">{t('Opening presentation…')}</div>}
    <iframe ref={frame} className="pptx-host" title={t('GreenLight Presentation')} src={'/slides/index.html?view=1&lang=' + lang}
      onLoad={() => {
        ready.current = true;
        // Phím tắt của app bấm trong khung xem (Ctrl+P, Ctrl+O, Ctrl+W...) được chuyển ra app. Không chuyển thì chúng rơi vào
        // trình soạn nằm ẩn trong khung này: Ctrl+P mở khung xem trước của nó rồi gọi hộp thoại in của trình duyệt.
        const win = frame.current?.contentWindow;
        unforward.current?.();
        if (win) unforward.current = forwardKeys(win.document);
        void load();
      }} />
  </>;
}

/* ---------------- Excel (.xlsx, .xls, .ods, .csv...) ---------------- */
/** Số cột -> tên cột của Excel (0 -> A, 27 -> AB) */
const colName = (c: number) => { let s = ''; for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
function usedRange(ws: Record<string, unknown>) {
  let r = 0, c = 0;
  for (const k of Object.keys(ws)) {
    const m = /^([A-Z]+)(\d+)$/.exec(k);
    if (!m) continue;
    r = Math.max(r, +m[2] - 1);
    let n = 0; for (const ch of m[1]) n = n * 26 + ch.charCodeAt(0) - 64;
    c = Math.max(c, n - 1);
  }
  return { e: { r, c } };
}
const MAX_ROWS = 5000;
const MAX_COLS = 200;

export function SheetView({ data, zoom, onInfo, onMobileWidth }: ViewProps) {
  const tableRef = useRef<HTMLTableElement>(null);
  // Đọc ở luồng phụ (sheetParse.ts): tệp lớn hoặc hỏng không làm đứng app
  const [wb, setWb] = useState<WorkBook | Error | null>(null);
  useEffect(() => {
    let live = true;
    setWb(null);
    readBook(data).then((x) => { if (live) setWb(x); }, (e: unknown) => { if (live) setWb(e instanceof Error ? e : new Error(String(e))); });
    return () => { live = false; };
  }, [data]);
  const [active, setActive] = useState(0);
  const [sel, setSel] = useState<{ r: number; c: number }>({ r: 0, c: 0 });

  useEffect(() => {
    if (!wb || wb instanceof Error) return;
    const table = tableRef.current;
    if (table && onMobileWidth) {
      // Measure at 100% once per sheet. CSS border rounding varies with zoom.
      const old = table.style.zoom;
      table.style.zoom = '1';
      onMobileWidth(table.offsetWidth);
      table.style.zoom = old;
    }
    const ref = wb.Sheets[wb.SheetNames[active]]['!ref'];
    onInfo?.(`${t('Sheet {n} of {total}', { n: active + 1, total: wb.SheetNames.length })} · ${t('Used range: {r}', { r: ref || t('empty') })}`);
  }, [wb, active]);

  if (!wb) return <div className="loading">{t('Opening document…')}</div>;
  if (wb instanceof Error) return <ErrorBox msg={t('Cannot read workbook: {e}', { e: wb.message })} />;

  const name = wb.SheetNames[active];
  const ws = wb.Sheets[name];
  // Vùng có dữ liệu thật, không theo vùng tệp tự khai (có tệp khai tới XFD1048576)
  const range = usedRange(ws);
  const rows = Math.min(Math.max(range.e.r + 1, 50), MAX_ROWS);
  const cols = Math.min(Math.max(range.e.c + 1, 20), MAX_COLS);
  const colW = (ws['!cols'] || []).map((c) => (c?.wpx ? c.wpx : c?.wch ? c.wch * 7 + 5 : undefined));

  // Ô gộp: ô đầu nhận rowSpan/colSpan, các ô còn lại bị ẩn.
  const span = new Map<string, { rs: number; cs: number }>();
  const hidden = new Set<string>();
  for (const m of ws['!merges'] || []) {
    const er = Math.min(m.e.r, rows - 1), ec = Math.min(m.e.c, cols - 1);
    if (m.s.r > er || m.s.c > ec) continue;
    span.set(`${m.s.r},${m.s.c}`, { rs: er - m.s.r + 1, cs: ec - m.s.c + 1 });
    for (let r = m.s.r; r <= er; r++) for (let c = m.s.c; c <= ec; c++) if (r !== m.s.r || c !== m.s.c) hidden.add(`${r},${c}`);
  }

  const selCell = ws[colName(sel.c) + (sel.r + 1)] as CellObject | undefined;
  const formula = selCell?.f ? `=${selCell.f}` : selCell ? String(selCell.w ?? selCell.v ?? '') : '';

  return (
    <div className="sheet">
      <div className="formula-bar">
        <div className="name-box">{colName(sel.c) + (sel.r + 1)}</div>
        <div className="fx">fx</div>
        <input readOnly value={formula} />
      </div>
      <div className="grid-wrap">
        <table ref={tableRef} className="grid" style={{ zoom }}>
          <thead>
            <tr>
              <th className="corner" />
              {Array.from({ length: cols }, (_, c) => (
                <th key={c} className={c === sel.c ? 'hl' : ''} style={{ minWidth: colW[c] ?? 72, maxWidth: colW[c] ?? 72 }}>{colName(c)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rows }, (_, r) => (
              <tr key={r}>
                <th className={r === sel.r ? 'hl' : ''}>{r + 1}</th>
                {Array.from({ length: cols }, (_, c) => {
                  const k = `${r},${c}`;
                  if (hidden.has(k)) return null;
                  const cell = ws[colName(c) + (r + 1)] as CellObject | undefined;
                  const sp = span.get(k);
                  const isNum = cell?.t === 'n';
                  return (
                    <td key={c} rowSpan={sp?.rs} colSpan={sp?.cs}
                      className={(sel.r === r && sel.c === c ? 'sel ' : '') + (isNum ? 'num' : '')}
                      onClick={() => setSel({ r, c })}>
                      {cell ? String(cell.w ?? cell.v ?? '') : ''}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {range.e.r + 1 > MAX_ROWS && <div className="note">{t('Showing the first {n} of {total} rows.', { n: MAX_ROWS, total: range.e.r + 1 })}</div>}
      </div>
      <div className="sheet-tabs">
        {wb.SheetNames.map((n, i) => (
          <button key={n} className={i === active ? 'on' : ''} onClick={() => { setActive(i); setSel({ r: 0, c: 0 }); }}>{n}</button>
        ))}
      </div>
    </div>
  );
}

/* ---------------- Văn bản thuần (.txt) ---------------- */
export function TextView({ data, zoom, onInfo }: ViewProps) {
  const text = useMemo(() => decodeText(data), [data]);
  useEffect(() => { onInfo?.(t('Lines: {n}', { n: text.split(/\r\n|\r|\n/).length.toLocaleString() })); }, [text]);
  return <div className="text-view"><pre style={{ fontSize: `${13 * zoom}px` }}>{text}</pre></div>;
}

export function ErrorBox({ msg }: { msg: string }) {
  return <div className="error-box"><b>{t("Can't open the file")}</b><p>{msg}</p></div>;
}

/** Dựng các trang in từ một PDF (ảnh 200 dpi) để in thẳng ra máy in đã chọn */
/** Chụp một trang PDF thành ảnh JPEG (đúng chiều đang hiển thị), dùng để "làm phẳng" trang */
export async function pdfPageJpeg(data: ArrayBuffer, index: number, dpi = 200): Promise<{ jpeg: Uint8Array; w: number; h: number }> {
  const task = openPdf(data);
  try {
    const page = await (await task.promise).getPage(index + 1);
    const vp1 = page.getViewport({ scale: 1 });
    const scale = Math.min(dpi / 72, Math.sqrt(40e6 / (vp1.width * vp1.height)));
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, viewport: vp }).promise;
    const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('JPEG'))), 'image/jpeg', 0.9));
    return { jpeg: new Uint8Array(await blob.arrayBuffer()), w: vp1.width, h: vp1.height };
  } finally { void task.destroy(); }
}
/** Số trang và khổ trang đầu (pt) của tệp PDF */
export async function pdfInfo(data: ArrayBuffer): Promise<{ n: number; w: number; h: number }> {
  const task = openPdf(data);
  const d = await task.promise;
  try { const v = (await d.getPage(1)).getViewport({ scale: 1 }); return { n: d.numPages, w: v.width, h: v.height }; } finally { task.destroy(); }
}
/** dpi: độ phân giải ảnh trang, nên bằng độ phân giải của máy in (600 dpi với máy laser). Trước 1.4.39 cố định 200 dpi,
 *  máy in 600 dpi phải phóng ảnh lên nên chữ in ra bị mờ. */
export async function pdfToPrintPages(data: ArrayBuffer, dpi = 200, only: number[] | null = null): Promise<import('./print').PrintPages> {
  const task = openPdf(data);
  const d = await task.promise;
  try {
    let html = '', count = 0;
    const v0 = (await d.getPage(1)).getViewport({ scale: 96 / 72 });
    const w = v0.width, h = v0.height;
    // only: chỉ dựng các trang đã chọn (đánh số từ 1), không phí công dựng cả tài liệu ở 600 dpi
    for (const i of only ? only.filter((x) => x >= 1 && x <= d.numPages) : Array.from({ length: d.numPages }, (_, k) => k + 1)) {
      const page = await d.getPage(i);
      const vp1 = page.getViewport({ scale: 96 / 72 });
      // Giới hạn khoảng 40 triệu điểm ảnh mỗi trang (A4 ở 600 dpi khoảng 35 triệu) để không hết bộ nhớ với khổ lớn
      const vp = page.getViewport({ scale: Math.min(dpi / 72, Math.sqrt(40e6 / (vp1.width * vp1.height)) * 96 / 72) });
      let c = document.createElement('canvas');
      c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
      await page.render({ canvas: c, viewport: vp }).promise;
      // Mọi trang in trên cùng một khổ giấy (khổ của trang 1). Trang ngang giữa văn bản dọc (bảng rộng)
      // được xoay 90° như máy in vẫn làm, trang khác khổ thì co vừa giữ tỉ lệ; trước đây ảnh bị kéo méo.
      if ((vp1.width > vp1.height) !== (w > h) && Math.abs(vp1.width - vp1.height) > 2) {
        const r = document.createElement('canvas');
        r.width = c.height; r.height = c.width;
        const g = r.getContext('2d')!;
        g.translate(0, r.height); g.rotate(-Math.PI / 2); g.drawImage(c, 0, 0);
        c = r;
      }
      const url = await new Promise<string>((ok) => c.toBlob((b) => ok(URL.createObjectURL(b!)), 'image/png'));
      html += `<section class="gl-page" style="width:${w}px;height:${h}px;background:#fff"><img src="${url}" style="width:100%;height:100%;display:block;object-fit:contain"></section>`;
      count++;
      c.width = c.height = 0; // trả bộ nhớ của canvas lớn ngay
    }
    return { html, w, h, count };
  } finally { task.destroy(); }
}
