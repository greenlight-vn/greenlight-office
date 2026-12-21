import { bindDocumentTouch, fitWidth } from './mobileGesture';
// Giao diện riêng của app di động (vỏ Flutter, thư mục mobile/): thanh trên, thanh nút lớn ở dưới,
// phóng to / thu nhỏ bằng hai ngón tay. Kiểu dáng nằm trong mobile.css.
// Chỉ dùng khi IS_MOBILE_APP (app/src/mobile.ts); bản Windows và bản web không đụng tới.
import { useEffect, useRef, type ReactNode } from 'react';
import { Icon, type IconName } from './App';
import { t } from './i18n';

/** Thanh trên cùng: nút quay lại, tên tệp, dòng phụ (số trang...) và các nút nhỏ bên phải. */
export function MobileTopBar({ name, sub, onBack, children }: { name: string; sub?: string; onBack: () => void; children?: ReactNode }) {
  return (
    <header className="m-top">
      <button className="m-icon" onClick={onBack} aria-label={t('Back')}>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
      </button>
      <div className="m-title">
        <b>{name}</b>
        {sub && <span>{sub}</span>}
      </div>
      {children}
    </header>
  );
}

/** Nút nhỏ có biểu tượng, dùng trên thanh trên. */
export function MobileIcon({ icon, label, onClick, disabled }: { icon: IconName; label: string; onClick: () => void; disabled?: boolean }) {
  return <button className="m-icon" onClick={onClick} disabled={disabled} aria-label={label} title={label}><Icon n={icon} s={22} /></button>;
}

export interface MobileAction { icon: IconName; label: string; onClick: () => void; primary?: boolean; disabled?: boolean }

/** Thanh nút lớn ở dưới cùng (biểu tượng + chữ). Nút `primary` (Chia sẻ) được làm nổi bật. */
export function MobileBottomBar({ actions }: { actions: MobileAction[] }) {
  return (
    <nav className="m-bottom">
      {actions.map((a) => (
        <button key={a.label} className={a.primary ? 'primary' : ''} onClick={a.onClick} disabled={a.disabled}>
          <Icon n={a.icon} s={18} /><span>{a.label}</span>
        </button>
      ))}
    </nav>
  );
}

/** Native single-finger scrolling and a shared pinch recognizer for document viewers. */
export function usePinchZoom(ref: { current: HTMLElement | null }, zoom: number, setZoom: (z: number) => void, on = true, minZoom = 1) {
  const live = useRef({ zoom, setZoom, minZoom });
  live.current = { zoom, setZoom, minZoom };
  useEffect(() => {
    const area = ref.current;
    if (!area || !on) return;
    return bindDocumentTouch(area, () => {
      const scroller = area.querySelector<HTMLElement>('.writer-canvas, .grid-wrap') ?? area;
      const content = scroller.querySelector<HTMLElement>('.writer-page:not([style*="display: none"]), .multi-pages, .pdf-stack, .docx-host, table.grid, .img-frame, .text-view');
      if (!content) return null;
      let min = live.current.minZoom;
      if (content.matches('.writer-page')) min = fitWidth(scroller.clientWidth, content.offsetWidth);
      return { scroller, content, min, zoom: live.current.zoom };
    }, next => live.current.setZoom(next));
  }, [on, ref]);
}
