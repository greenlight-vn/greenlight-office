// In / xuất PDF cho GreenLight Văn bản, hoàn toàn trong ứng dụng (không qua máy chủ).
// Các trang được dựng từ chính trang soạn thảo nên bản in giống hệt màn hình.
// - In: hộp thoại in của trình duyệt / WebView2.
// - PDF: trong app máy tính dùng WebView2 PrintToPdf (ra file PDF có chữ chọn được);
//   trên trình duyệt: mở hộp thoại in, người dùng chọn "Lưu dưới dạng PDF".

import { t } from './i18n';
import { slideImagesReady } from './slidePrint';

export interface PrintPages {
  html: string; w: number; h: number; count: number;
  /** Trang đang xem lúc dựng các trang (đánh số từ 1), nếu biết: cho mục "In trang hiện tại" */
  current?: number;
}

type Webview = { postMessage(m: unknown): void; addEventListener(t: 'message', f: (e: { data: unknown }) => void): void; removeEventListener(t: 'message', f: (e: { data: unknown }) => void): void };
const webview = (window as unknown as { chrome?: { webview?: Webview } }).chrome?.webview;
export const CAN_NATIVE_PDF = !!webview && /GreenLightOffice\//.test(navigator.userAgent);

/** Gắn tạm các trang vào trang web, chỉ hiện chúng khi in. */
function mount(p: PrintPages) {
  document.getElementById('gl-print')?.remove();
  document.getElementById('gl-print-style')?.remove();
  const style = document.createElement('style');
  style.id = 'gl-print-style';
  style.textContent = `@page { size: ${p.w}px ${p.h}px; margin: 0; }
    #gl-print { display: none; }
    @media print {
      html, body { background: #fff !important; height: auto !important; overflow: visible !important; }
      body > *:not(#gl-print) { display: none !important; }
      #gl-print { display: block !important; }
      #gl-print > .gl-page { box-shadow: none !important; margin: 0 !important; break-after: page; page-break-after: always; }
      #gl-print > .gl-page:last-child { break-after: auto; page-break-after: auto; }
    }`;
  const root = document.createElement('div');
  root.id = 'gl-print';
  root.innerHTML = p.html;
  document.head.appendChild(style);
  document.body.appendChild(root);
  return () => { root.remove(); style.remove(); };
}
/** Trang chiếu (slidePrint.ts) giữ ảnh trong shadow root: chờ các ảnh đó nạp xong. Loại trang khác: xong ngay. */
const slidesReady = () => slideImagesReady(document.getElementById('gl-print') ?? document.createDocumentFragment());

export function printPages(p: PrintPages) {
  const unmount = mount(p);
  const done = () => { window.removeEventListener('afterprint', done); setTimeout(unmount, 100); };
  window.addEventListener('afterprint', done);
  // Chờ ảnh trong trang được nạp xong rồi mới in
  void slidesReady().then(() => setTimeout(() => window.print(), 150));
}

/** Xuất PDF. Trả về null nếu phải dùng hộp thoại in của trình duyệt. */
export async function pagesToPdf(p: PrintPages): Promise<ArrayBuffer | null> {
  if (!CAN_NATIVE_PDF) { printPages(p); return null; }
  const unmount = mount(p);
  const id = Math.random().toString(36).slice(2);
  try {
    return await new Promise<ArrayBuffer>((resolve, reject) => {
      const h = (e: { data: unknown }) => {
        const d = (typeof e.data === 'string' ? JSON.parse(e.data) : e.data) as { type?: string; id?: string; data?: string; error?: string };
        if (d?.type !== 'pdf-result' || d.id !== id) return;
        webview!.removeEventListener('message', h);
        if (d.error || !d.data) return reject(new Error(d.error || 'PDF failed'));
        const bin = atob(d.data);
        const buf = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
        resolve(buf.buffer);
      };
      webview!.addEventListener('message', h);
      void slidesReady().then(() => setTimeout(() => webview!.postMessage(JSON.stringify({ type: 'print-pdf', id, width: p.w / 96, height: p.h / 96 })), 150));
      setTimeout(() => { webview!.removeEventListener('message', h); reject(new Error('PDF timeout')); }, 120000);
    });
  } finally { unmount(); }
}

/** Khổ A4 (px, 96 dpi) */
const A4 = { w: 21 / 2.54 * 96, h: 29.7 / 2.54 * 96 };
export type PrintFit = 'actual' | 'a4' | 'a4-portrait' | 'a4-landscape';
/** Co / giãn từng trang cho vừa khổ A4 (giữ tỉ lệ, căn giữa), như "Scale to paper size: A4" của Word. */
export function fitPages(p: PrintPages, fit: PrintFit): PrintPages {
  if (fit === 'actual') return p;
  const land = fit === 'a4-landscape' || (fit === 'a4' && p.w > p.h);
  const w = Math.round(land ? A4.h : A4.w), h = Math.round(land ? A4.w : A4.h);
  if (Math.abs(w - p.w) < 2 && Math.abs(h - p.h) < 2) return p;
  const s = Math.min(w / p.w, h / p.h);
  const ox = (w - p.w * s) / 2, oy = (h - p.h * s) / 2;
  const box = document.createElement('div');
  box.innerHTML = p.html;
  const html = [...box.children].map((sec) => {
    const inner = sec.cloneNode(true) as HTMLElement;
    inner.classList.add('gl-fit');
    inner.style.cssText += `;position:absolute;left:${ox}px;top:${oy}px;transform:scale(${s});transform-origin:0 0`;
    return `<section class="gl-page" style="width:${w}px;height:${h}px">${inner.outerHTML}</section>`;
  }).join('');
  return { html, w, h, count: p.count };
}

/* ---------------- Máy in (chỉ trong app Windows) ---------------- */
export type Printer = {
  name: string; isDefault: boolean; network: boolean; status?: string; duplex?: boolean;
  /** Khổ giấy mặc định của máy in [rộng, cao] (mm) */ paper?: [number, number];
  /** Các khổ giấy máy in hỗ trợ [rộng, cao] (mm) */ sizes?: [number, number][];
  /** Độ phân giải mặc định của máy in (dpi), 0 nếu không rõ */ dpi?: number;
};
const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
function hostCall<T>(msg: Record<string, unknown>, reply: string, timeout = 30000): Promise<T> {
  if (!CAN_NATIVE_PDF) return Promise.reject(new Error('Desktop app only'));
  const id = Math.random().toString(36).slice(2);
  return new Promise<T>((resolve, reject) => {
    const h = (e: { data: unknown }) => {
      const d = (typeof e.data === 'string' ? JSON.parse(e.data) : e.data) as { type?: string; id?: string; error?: string };
      if (d?.type !== reply || d.id !== id) return;
      webview!.removeEventListener('message', h);
      if (d.error) reject(new Error(d.error)); else resolve(d as T);
    };
    webview!.addEventListener('message', h);
    webview!.postMessage(JSON.stringify({ ...msg, id }));
    if (timeout) setTimeout(() => { webview!.removeEventListener('message', h); reject(new Error('Timeout')); }, timeout);
  });
}
export const listPrinters = () => hostCall<{ printers: Printer[] }>({ type: 'printers-list' }, 'printers-result', 45000).then((r) => r.printers);
export const setDefaultPrinter = (name: string) => hostCall({ type: 'printer-default', name64: b64(name) }, 'printer-done');
/** Mở trình "Thêm máy in" của Windows (tự tìm máy in trong mạng); trả về khi người dùng đóng nó */
export const findNetworkPrinters = () => hostCall({ type: 'printer-find' }, 'printer-done', 0);
export const getChosenPrinter = () => localStorage.getItem('gl.printer') || '';
export const setChosenPrinter = (n: string) => localStorage.setItem('gl.printer', n);

/** Mở hộp thoại Tuỳ chọn in của trình điều khiển máy in (Windows) */
export const printerProperties = (name: string) => hostCall({ type: 'printer-props', name64: b64(name) }, 'printer-done', 0);

/** Tuỳ chọn in như Word: hai mặt, xếp bộ, số trang mỗi tờ */
export interface PrintJob { copies: number; duplex: 'one' | 'long' | 'short'; collate: boolean; perSheet: number }

/** In thẳng ra máy in đã chọn (app Windows). Không có máy in → hộp thoại in của trình duyệt. */
export async function printTo(p: PrintPages, printer: string, job: Partial<PrintJob> = {}) {
  if (!CAN_NATIVE_PDF || !printer) { printPages(p); return; }
  const unmount = mount(p);
  try {
    // Chờ giải mã xong mọi ảnh trang (ảnh 600 dpi lớn, in sớm có thể ra trang trắng)
    await Promise.all([...document.querySelectorAll<HTMLImageElement>('#gl-print img')].map((i) => i.decode().catch(() => {})));
    await slidesReady();
    await new Promise((r) => setTimeout(r, 200));
    await hostCall({
      type: 'print-pages', name64: b64(printer), copies: job.copies ?? 1, width: p.w / 96, height: p.h / 96,
      duplex: job.duplex ?? '', collate: job.collate === false ? 'no' : 'yes', perSheet: job.perSheet ?? 1,
    }, 'printer-done', 300000);
  } finally { unmount(); }
}

/** Độ phân giải để dựng ảnh trang khi in: bằng độ phân giải máy in (300..600 dpi), không rõ thì 600 */
export const printDpi = (p?: Printer) => Math.max(300, Math.min(600, p?.dpi || 600));

/* ---------------- In mặc định, tới bản 1.4.45 gọi là "In nét" (app Windows, desktop/PdfiumPrint.cs) ----------------
   Tệp PDF đi thẳng tới máy in dạng vector qua PDFium (lõi PDF của Chrome/Edge), chạy trong tiến trình riêng của app.
   Cách cũ (printTo + pdfToPrintPages) chụp mỗi trang thành ảnh 600 dpi nên mép chữ nhoè; vẫn giữ để in những gì bộ in mới
   chưa nhận (ô biểu mẫu PDF thiếu hình hiển thị, khổ giấy lẫn lộn, đổi khổ / lề / nhiều trang mỗi tờ, máy in ra tệp...). */
/** App Windows này có bộ in của In mặc định (GLPdfium.dll cài cạnh app) */
export const DIRECT_PDF = CAN_NATIVE_PDF && (window as Window & { __GL_DIRECT_PDF__?: number }).__GL_DIRECT_PDF__ === 1;
const DIRECT_KEY = 'gl.print.directPdf.v1';
/** Người dùng chọn In mặc định hay In tương thích (cách cũ) ở Tùy chọn > Chế độ in */
export function preferDirect() { try { return localStorage.getItem(DIRECT_KEY) !== 'legacy'; } catch { return true; } }
export function setPreferDirect(on: boolean) { try { localStorage.setItem(DIRECT_KEY, on ? 'direct' : 'legacy'); } catch { /* không lưu được: chỉ áp dụng lần này */ } }
/** sent: đã gửi tới máy in. legacy: chưa gửi gì, in tiếp bằng cách cũ (reason: vì sao) */
export type DirectResult = { state: 'sent' } | { state: 'legacy'; reason: string };
let directBusy = false;
const toBase64 = (buf: ArrayBuffer) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).slice(String(r.result).indexOf(',') + 1));
  r.onerror = r.onabort = () => reject(new Error(t('Could not read the PDF data.')));
  r.readAsDataURL(new Blob([buf], { type: 'application/pdf' }));
});
/** In tệp PDF bằng bộ in của In mặc định. Báo lỗi (throw) khi máy in có thể đã nhận một phần lệnh: không tự in lại bằng cách cũ. */
export async function printPdfDirect(pdf: ArrayBuffer, printer: string, pages: number[] | null, job: PrintJob, name: string): Promise<DirectResult> {
  if (!DIRECT_PDF || !printer) return { state: 'legacy', reason: 'unavailable' };
  if (job.perSheet !== 1) return { state: 'legacy', reason: 'layout' };
  if (pdf.byteLength > 32 * 1024 * 1024) return { state: 'legacy', reason: 'large' };
  if (pages && (!pages.length || pages.length > 2000)) return { state: 'legacy', reason: 'range' };
  if (directBusy) throw new Error(t('Another print job is still being sent. Wait a moment, then press Print again.'));
  directBusy = true;
  try {
    const data = await toBase64(pdf);
    let r: { state?: string; reason?: string };
    try {
      r = await hostCall<{ state?: string; reason?: string }>({
        type: 'direct-pdf-v1', name64: b64(printer), copies: job.copies, duplex: job.duplex, collate: job.collate ? 'yes' : 'no',
        pages: pages ? pages.join(',') : 'all', doc64: b64(name), data,
      }, 'direct-pdf-done', 600000);
    } catch (e) {
      // Không có trả lời: không biết máy in đã nhận chưa
      throw new Error(t('No answer from the printer yet ({e}). Check the printer queue before printing again.', { e: (e as Error).message }));
    }
    if (r.state === 'sent') return { state: 'sent' };
    if (r.state === 'legacy') return { state: 'legacy', reason: r.reason || '' };
    if (r.reason === 'busy') throw new Error(t('Another print job is still being sent. Wait a moment, then press Print again.'));
    if (r.reason === 'slow') throw new Error(t('The printer is taking a long time to accept the job. Check the printer queue before printing again.'));
    throw new Error(t('Printing stopped part way ({e}). Check the printer queue before printing again.', { e: r.reason || '?' }));
  } finally { directBusy = false; }
}
/** Lý do in bằng cách cũ, để hiện dưới nút In */
export function directReason(reason: string): string {
  const r = reason.replace(/[:\s].*$/, '');
  const m: Record<string, string> = {
    layout: 'paper size, orientation, margins or pages per sheet were changed', form: 'the PDF has form fields that default printing cannot draw',
    'mixed-size': 'the pages have different paper sizes', 'no-paper': 'the printer has no paper of the document size',
    'virtual-printer': 'this printer saves to a file', restricted: 'the PDF limits printing', copies: 'the printer cannot print several copies itself',
    large: 'the file is larger than 32 MB', open: 'the default printing engine could not read this PDF',
  };
  return t(m[r] ?? 'the default printing engine is not available for this job');
}

/** Đọc "1-3, 5, 8-" thành danh sách số trang (1..n). Sai cú pháp: null */
export function parseRanges(text: string, n: number): number[] | null {
  const out: number[] = [];
  for (const part of text.split(/[,;]/).map((x) => x.trim()).filter(Boolean)) {
    const m = part.match(/^(\d*)\s*(?:-\s*(\d*))?$/);
    if (!m || (!m[1] && !m[2])) return null;
    const a = m[1] ? +m[1] : 1, b = part.includes('-') ? (m[2] ? +m[2] : n) : a;
    if (a < 1 || b < a) return null;
    for (let i = a; i <= Math.min(b, n); i++) out.push(i);
  }
  return out.length ? out : null;
}
/** Chỉ giữ các trang đã chọn (đánh số từ 1) */
export function selectPages(p: PrintPages, pages: number[] | null): PrintPages {
  if (!pages) return p;
  const box = document.createElement('div');
  box.innerHTML = p.html;
  const kids = [...box.children];
  const pick = pages.filter((i) => i >= 1 && i <= kids.length).map((i) => kids[i - 1].outerHTML);
  return { ...p, html: pick.join(''), count: pick.length };
}

/** Khổ giấy (cm) */
export const PAPER_SIZES = {
  a4: { w: 21, h: 29.7, label: 'A4' }, letter: { w: 21.59, h: 27.94, label: 'Letter' }, legal: { w: 21.59, h: 35.56, label: 'Legal' },
  a3: { w: 29.7, h: 42, label: 'A3' }, a5: { w: 14.8, h: 21, label: 'A5' }, b5: { w: 17.6, h: 25, label: 'B5' },
} as const;
export type PaperKey = keyof typeof PAPER_SIZES | 'doc';
export type Orient = 'auto' | 'portrait' | 'landscape';
/** Lề thêm khi in (cm), co nội dung vào trong */
export const PRINT_MARGINS = { none: 0, narrow: 0.64, normal: 1.27, wide: 2.54 } as const;
export type MarginKey = keyof typeof PRINT_MARGINS;

/** Đặt từng trang lên khổ giấy / hướng giấy đã chọn: co giãn giữ tỉ lệ, căn giữa, chừa thêm lề nếu có */
export function layoutPages(p: PrintPages, paper: PaperKey, orient: Orient, margin: MarginKey): PrintPages {
  const cm = 96 / 2.54;
  let w = paper === 'doc' ? p.w : PAPER_SIZES[paper].w * cm, h = paper === 'doc' ? p.h : PAPER_SIZES[paper].h * cm;
  const land = orient === 'landscape' || (orient === 'auto' && p.w > p.h);
  if (land !== w > h) [w, h] = [h, w];
  w = Math.round(w); h = Math.round(h);
  const mg = PRINT_MARGINS[margin] * cm;
  if (Math.abs(w - p.w) < 2 && Math.abs(h - p.h) < 2 && !mg) return p;
  return placeOn(p, w, h, mg);
}

/** Đặt từng trang lên tờ giấy w×h (px): co giãn giữ tỉ lệ, căn giữa, chừa lề mg */
function placeOn(p: PrintPages, w: number, h: number, mg: number): PrintPages {
  const s = Math.min((w - 2 * mg) / p.w, (h - 2 * mg) / p.h);
  const ox = (w - p.w * s) / 2, oy = (h - p.h * s) / 2;
  const box = document.createElement('div');
  box.innerHTML = p.html;
  const html = [...box.children].map((sec) => {
    const inner = sec.cloneNode(true) as HTMLElement;
    inner.classList.add('gl-fit');
    inner.style.cssText += `;position:absolute;left:${ox}px;top:${oy}px;transform:scale(${s});transform-origin:0 0`;
    return `<section class="gl-page" style="width:${w}px;height:${h}px">${inner.outerHTML}</section>`;
  }).join('');
  return { html, w, h, count: p.count };
}

const MM = 96 / 25.4;
const sameSize = (a: [number, number], wMm: number, hMm: number) =>
  (Math.abs(a[0] - wMm) <= 2 && Math.abs(a[1] - hMm) <= 2) || (Math.abs(a[0] - hMm) <= 2 && Math.abs(a[1] - wMm) <= 2);
/** Khổ giấy mà máy in sẽ dùng thay cho khổ của tài liệu, khi máy in không có khổ đó (vd. văn bản Letter, máy in chỉ có A4).
 *  null: máy in có đúng khổ của tài liệu (hoặc không rõ). */
export function printerPaperFor(p: { w: number; h: number }, printer?: Printer): [number, number] | null {
  if (!printer?.paper || !printer.sizes?.length) return null;
  const wMm = p.w / MM, hMm = p.h / MM;
  if (printer.sizes.some((s) => sameSize(s, wMm, hMm))) return null;
  return printer.paper;
}
/** Văn bản khổ Letter in ra máy in chỉ có A4 thì bị hụt mép phải. Như "Scale content for A4 or 8.5 x 11" của Word:
 *  co vừa khổ giấy mặc định của máy in (giữ hướng giấy của tài liệu). */
export function fitToPrinter(p: PrintPages, printer?: Printer): PrintPages {
  const paper = printerPaperFor(p, printer);
  if (!paper) return p;
  let w = paper[0] * MM, h = paper[1] * MM;
  if ((p.w > p.h) !== (w > h)) [w, h] = [h, w];
  return placeOn(p, Math.round(w), Math.round(h), 0);
}
