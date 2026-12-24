// Trang In của Trình chiếu (Tệp > In).
//
// Trình soạn Trình chiếu (app/slides, khung riêng cùng nguồn) vẽ sẵn từng trang chiếu (window.slidePrintPages).
// App đặt mỗi trang vào một phần tử <gl-slide-page> có shadow root riêng, kèm nguyên CSS của trình soạn. Nhờ vậy:
// - trang chiếu hiện y như trong trình soạn: CSS của app (vd. ".page") không lọt vào trang chiếu và ngược lại;
// - bản in vẫn là chữ và hình vector (không chụp thành ảnh);
// - các hàm xử lý trang in trong print.ts (chọn trang, đặt lên khổ giấy, xem trước, in, xuất PDF) dùng lại nguyên vẹn,
//   vì với chúng mỗi trang chỉ là một thẻ rỗng; nội dung được gắn vào lúc thẻ nằm trong trang web.
import type { PrintPages } from './print';

/** Thứ trình soạn Trình chiếu trả về (window.slidePrintPages trong app/slides/editor.js) */
export interface SlidePrint {
  /** Kích thước một trang chiếu (px) */
  w: number; h: number;
  /** CSS của trình soạn */
  css: string;
  /** Các trang chiếu đã vẽ (không tính trang ẩn) */
  pages: HTMLElement[];
  /** Trang đang mở trong trình soạn (đánh số từ 1 trong các trang sẽ in; 0 = trang đang mở là trang ẩn) */
  current: number;
}

const TAG = 'gl-slide-page';
/** sheet: CSS dùng chung cho mọi trang của một lần dựng; trình duyệt cũ không có thì mỗi trang nhận một thẻ <style> từ css */
interface Job { css: string; sheet?: CSSStyleSheet; pages: Node[] }
/** Các trang đang chờ in / xem trước, theo mã lần dựng (thuộc tính "job" của thẻ) */
const jobs = new Map<string, Job>();
/** Các lần dựng còn giữ của từng tài liệu, cũ trước mới sau */
const kept = new Map<string, string[]>();
/** Số lần dựng giữ lại cho một tài liệu: lần đang hiện trên trang In và một lần liền trước (trang In đang đổi sang lần mới) */
const KEEP = 2;
let seq = 0;

class SlidePage extends HTMLElement {
  connectedCallback() {
    if (this.shadowRoot) return;
    const root = this.attachShadow({ mode: 'open' });
    const job = jobs.get(this.getAttribute('job') ?? '');
    const page = job?.pages[Number(this.getAttribute('n'))];
    if (!job || !page) return;
    if (job.sheet) root.adoptedStyleSheets = [job.sheet];
    else root.appendChild(document.createElement('style')).textContent = job.css;
    root.appendChild(page.cloneNode(true));
  }
}
if (!customElements.get(TAG)) customElements.define(TAG, SlidePage);

/** Ghép các trang chiếu đã vẽ thành bộ trang in. owner: mã tài liệu (mỗi tài liệu chỉ giữ vài lần dựng gần nhất, xem KEEP). */
export function slidePages(owner: string, sp: SlidePrint): PrintPages {
  const id = `s${++seq}`;
  // Thẻ chứa: không thừa hưởng gì từ app; nền và màu luôn được in. Trang in không nhận chuột (không kéo, không mở liên kết).
  const css = `${sp.css}
:host { all: initial; display: block; position: relative; width: ${sp.w}px; height: ${sp.h}px; overflow: hidden; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.obj, .obj * { cursor: default !important; pointer-events: none !important; }`;
  let sheet: CSSStyleSheet | undefined;
  try { sheet = new CSSStyleSheet(); sheet.replaceSync(css); } catch { sheet = undefined; }
  jobs.set(id, { css, sheet, pages: sp.pages.map((p) => document.importNode(p, true)) });
  const ids = [...(kept.get(owner) ?? []), id];
  while (ids.length > KEEP) jobs.delete(ids.shift()!);
  kept.set(owner, ids);
  const html = sp.pages.map((_, i) => `<section class="gl-page" style="width:${sp.w}px;height:${sp.h}px"><${TAG} job="${id}" n="${i}"></${TAG}></section>`).join('');
  return { html, w: sp.w, h: sp.h, count: sp.pages.length, current: sp.current || undefined };
}

/** Bỏ các trang in đang giữ cho một tài liệu (khi đóng tài liệu) */
export function dropSlidePages(owner: string) {
  for (const id of kept.get(owner) ?? []) jobs.delete(id);
  kept.delete(owner);
}

/** Chờ ảnh (kể cả ảnh nền) của các trang chiếu trong vùng root nạp xong: in sớm quá thì ảnh ra trắng.
 *  Ảnh nào quá 4 giây chưa xong (vd. ảnh liên kết ngoài mạng) thì không chờ nữa, như lệnh In cũ của trình soạn. */
export async function slideImagesReady(root: ParentNode): Promise<void> {
  const waits: Promise<unknown>[] = [];
  for (const host of root.querySelectorAll(TAG)) {
    const sr = host.shadowRoot;
    if (!sr) continue;
    for (const im of sr.querySelectorAll('img')) waits.push(im.decode().catch(() => {}));
    // Ảnh nền của trang chiếu (CSS, có thể nhiều lớp): nạp trước bằng ảnh tạm cùng địa chỉ
    for (const el of sr.querySelectorAll<HTMLElement>('[style*="url("]')) {
      for (const m of el.style.backgroundImage.matchAll(/url\("((?:[^"\\]|\\.)*)"\)/g)) {
        const im = new Image();
        im.src = m[1].replace(/\\(.)/g, '$1');
        waits.push(im.decode().catch(() => {}));
      }
    }
  }
  if (waits.length) await Promise.race([Promise.all(waits), new Promise((r) => setTimeout(r, 4000))]);
}
