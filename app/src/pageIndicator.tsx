import { useEffect, useState, type RefObject } from 'react';
import { t } from './i18n';

export type PageState = { page: number; total: number };

/** Theo dõi trang đang xem (trang chiếm nhiều chỗ nhất trong khung cuộn) và tổng số trang trong một phần tử.
 * Dùng được cả cho phần tử trong khung iframe (trình xem trang chiếu). Trả về hàm hủy theo dõi. */
export function trackPages(el: HTMLElement, selector: string, report: (s: PageState) => void) {
  const win = el.ownerDocument.defaultView ?? window;
  let frame = 0, last = '';
  const measure = () => {
    frame = 0;
    const nodes = el.querySelectorAll<HTMLElement>(selector);
    const rect = el.getBoundingClientRect();
    // Khung cuộn là body/html (iframe): vùng nhìn thấy là cửa sổ
    const top = Math.max(rect.top, 0), bottom = Math.min(rect.bottom, win.innerHeight);
    let best = -Infinity, page = nodes.length ? 1 : 0;
    nodes.forEach((node, i) => {
      const b = node.getBoundingClientRect();
      const visible = Math.min(b.bottom, bottom) - Math.max(b.top, top);
      if (visible > best + 0.5) { best = visible; page = i + 1; }
    });
    const key = `${page}/${nodes.length}`;
    if (key !== last) { last = key; report({ page, total: nodes.length }); }
  };
  const later = () => { if (!frame) frame = win.requestAnimationFrame(measure); };
  measure();
  // Bắt cả sự kiện cuộn của khung con (xem trước khi in cuộn ở phần tử con) và của cả trang trong iframe
  el.ownerDocument.addEventListener('scroll', later, true);
  win.addEventListener('resize', later);
  const ro = new (win as typeof window).ResizeObserver(later);
  ro.observe(el);
  const mo = new (win as typeof window).MutationObserver(later);
  mo.observe(el, { childList: true, subtree: true });
  return () => { el.ownerDocument.removeEventListener('scroll', later, true); win.removeEventListener('resize', later); ro.disconnect(); mo.disconnect(); if (frame) win.cancelAnimationFrame(frame); };
}

/** Trang đang xem và tổng số trang trong khung `box` */
export function usePageTracker(box: RefObject<HTMLElement | null>, selector: string, deps: unknown[] = []) {
  const [state, setState] = useState<PageState>({ page: 0, total: 0 });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    return trackPages(el, selector, setState);
  }, [box, selector, ...deps]);
  return state;
}

/** Cuộn tới trang thứ n (đếm từ 1) trong khung */
export function scrollToPage(box: HTMLElement | null, selector: string, n: number) {
  const node = box?.querySelectorAll<HTMLElement>(selector)[n - 1];
  node?.scrollIntoView({ block: 'start' });
}

/** "Trang 3 / 10" với ô gõ số trang và nút trang trước/sau */
export function PageIndicator({ page, total, onGo, buttons }: { page: number; total: number; onGo: (n: number) => void; buttons?: boolean }) {
  const [text, setText] = useState(String(page || ''));
  useEffect(() => setText(String(page || '')), [page]);
  if (!total) return null;
  const go = (n: number) => { const v = Math.max(1, Math.min(total, Math.round(n) || 1)); setText(String(v)); onGo(v); };
  return (
    <span className="page-indicator" title={t('Page {n} of {total}', { n: page, total })}>
      {buttons && <button type="button" className="pi-btn" disabled={page <= 1} aria-label={t('Previous Page')} onClick={() => go(page - 1)}>‹</button>}
      <span>{t('Page')}</span>
      <input aria-label={t('Page')} value={text} size={Math.max(1, String(total).length)}
        onChange={(e) => setText(e.target.value.replace(/\D/g, ''))}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); go(Number(text)); } else if (e.key === 'Escape') setText(String(page)); }}
        onBlur={() => setText(String(page))} onFocus={(e) => e.currentTarget.select()} />
      <span>/ {total}</span>
      {buttons && <button type="button" className="pi-btn" disabled={page >= total} aria-label={t('Next Page')} onClick={() => go(page + 1)}>›</button>}
    </span>
  );
}
