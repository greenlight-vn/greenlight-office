import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { FileBadge, Icon, type OpenDoc } from './App';
import { t } from './i18n';
import { dragGhost, onShell, type DropPoint } from './windows';

/** Chừa một khoảng ở mép khi cuộn tới một thẻ, để thấy còn thẻ kế bên */
const PEEK = 28;
/** Nút × nằm gần mũi tên trái / phải hơn chừng này (px) thì tạm ẩn, để bấm hụt mũi tên không đóng nhầm thẻ */
const GUARD_LEFT = 48, GUARD_RIGHT = 24;
/** Chuột đi quá chừng này (px) kể từ lúc bấm thì mới tính là kéo thẻ, chưa tới thì vẫn là bấm chọn */
const DRAG_START = 5;
/** Kéo thẻ ra xa thanh tiêu đề quá chừng này (px) thì thẻ rời hàng; quay lại gần hơn BACK thì về hàng */
const OUT = 26, BACK = 8;
/** Kéo thẻ sát mép hàng thẻ (px) khi hàng đang cuộn được: tự cuộn */
const EDGE = 26;

/**
 * Một thẻ của cửa sổ khác thả tại điểm này (toạ độ trong cửa sổ) sẽ chèn vào vị trí nào trong hàng thẻ.
 * -1: điểm nằm ngoài thanh tiêu đề, hoặc cửa sổ đang hiện hộp hỏi nên không nhận thẻ.
 */
export function stripDropIndex(x: number, y: number): number {
  const bar = document.querySelector('.titlebar'), strip = document.querySelector('.doc-strip');
  if (!bar || !strip || document.querySelector('.modal-back')) return -1;
  const r = bar.getBoundingClientRect();
  if (y < r.top - 4 || y > r.bottom + 10 || x < r.left || x > r.right) return -1;
  let i = 0;
  for (const c of strip.children) { const b = c.getBoundingClientRect(); if (x > b.left + b.width / 2) i++; }
  return i;
}

interface Drag {
  id: string; pointer: number;
  /** Điểm bấm, và điểm bấm tính từ góc trên bên trái của thẻ */
  x0: number; y0: number; grabX: number; grabY: number;
  /** Mép trên của thẻ trong cửa sổ, vị trí của thẻ lúc bắt đầu (Esc thì trả về đó) */
  top: number; from: number;
  /** Đã vượt ngưỡng: đang kéo thật. out: thẻ đã rời thanh tiêu đề. */
  on: boolean; out: boolean;
  /** Con trỏ đang nằm trên hàng thẻ của một cửa sổ GreenLight khác, hoặc trên cửa sổ che lên thanh tiêu đề này (vỏ báo):
   *  thẻ rời hàng ngay, không đợi đi xa quá OUT */
  covered: boolean;
  /** Vị trí chuột mới nhất */
  x: number; y: number;
}

/**
 * Hàng thẻ tài liệu trên thanh tiêu đề. Nút Trang chủ đứng yên bên trái; các thẻ tài liệu nằm trong khung cuộn ngang.
 * Khi các thẻ dài hơn khung: hiện hai nút mũi tên, lăn chuột trên hàng thẻ cũng cuộn được, và thẻ đang mở luôn được đưa vào tầm nhìn.
 * Kéo thẻ sang ngang để đổi chỗ. Kéo thẻ ra khỏi thanh tiêu đề rồi thả: thẻ thành cửa sổ riêng, thả lên hàng thẻ của
 * cửa sổ khác thì gộp vào cửa sổ đó (app Windows, xem windows.ts). Bấm chuột phải vào thẻ: bảng lệnh của thẻ. Bấm nút giữa: đóng thẻ.
 */
export function DocTabs({ docs, active, onSelect, onClose, onMove, onDetach, manyWindows, dropAt }: {
  docs: OpenDoc[]; active: string; onSelect: (id: string) => void; onClose: (id: string) => void;
  /** Kéo thẻ tới vị trí khác trong hàng. Không truyền: thẻ không kéo được. */
  onMove?: (id: string, index: number) => void;
  /** Thả thẻ ở ngoài thanh tiêu đề (drop = null: lệnh "Chuyển sang cửa sổ mới"). Không truyền: thẻ không tách ra được. */
  onDetach?: (id: string, drop: DropPoint | null) => void | Promise<void>;
  /** App đang mở từ hai cửa sổ trở lên: lúc kéo thẻ phải để ý cửa sổ khác nằm đè lên hay nằm sát thanh tiêu đề này */
  manyWindows?: () => boolean;
  /** Thẻ của cửa sổ khác đang được kéo ngang qua hàng thẻ này: vị trí sẽ chèn */
  dropAt?: number | null;
}) {
  const nav = useRef<HTMLElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ over: false, left: false, right: false, guard: '' });
  // Đích của lần cuộn mượt đang chạy: bấm mũi tên liên tiếp thì cộng dồn từ đích, không từ vị trí dở dang
  const goal = useRef<number | null>(null);

  const measure = useCallback(() => {
    const el = strip.current, bar = nav.current;
    if (!el || !bar) return;
    // So với chỗ trống khi KHÔNG có mũi tên, để đóng bớt thẻ là mũi tên mất ngay chứ không tự giữ mình lại
    const over = el.scrollWidth > bar.clientWidth - (bar.firstElementChild as HTMLElement).offsetWidth - 3;
    const left = over && el.scrollLeft > 1, right = over && el.scrollLeft < el.scrollWidth - el.clientWidth - 1;
    // Nút × rộng 18px, cách mép phải của thẻ 6px
    const guard = [...el.children].flatMap((c, i) => {
      const x = (c as HTMLElement).offsetLeft - el.offsetLeft + (c as HTMLElement).offsetWidth - 6 - el.scrollLeft;
      return (left && x > 0 && x - 18 < GUARD_LEFT) || (right && x > el.clientWidth - GUARD_RIGHT && x - 18 < el.clientWidth) ? [i] : [];
    }).join();
    setMore((m) => (m.over === over && m.left === left && m.right === right && m.guard === guard ? m : { over, left, right, guard }));
  }, []);

  const scrollTo = useCallback((x: number, smooth = true) => {
    const el = strip.current;
    if (!el) return;
    const to = Math.max(0, Math.min(x, el.scrollWidth - el.clientWidth));
    const animate = smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    goal.current = animate && Math.abs(to - el.scrollLeft) > 1 ? to : null;
    el.scrollTo({ left: to, behavior: animate ? 'smooth' : 'auto' });
  }, []);

  /* ----- Kéo thẻ: đổi chỗ trong hàng, hoặc kéo ra ngoài thành cửa sổ riêng ----- */
  const els = useRef(new Map<string, HTMLDivElement>());
  const drag = useRef<Drag | null>(null);
  // Thẻ đang kéo (để tô nổi), và thẻ đang ở ngoài thanh tiêu đề (trong hàng chỉ còn cái bóng mờ giữ chỗ)
  const [dragId, setDragId] = useState<string | null>(null);
  const [outId, setOutId] = useState<string | null>(null);
  // Vị trí các thẻ trước lần đổi chỗ vừa rồi, để các thẻ bên cạnh trượt sang chỗ mới chứ không nhảy
  const before = useRef<Map<string, number> | null>(null);
  const edgeTimer = useRef(0);

  const showActive = useCallback((smooth: boolean) => {
    // Đang kéo thẻ thì người dùng tự quyết định hàng thẻ cuộn tới đâu
    if (drag.current?.on) return;
    const el = strip.current, tab = el?.querySelector<HTMLElement>('.doc-tab.on');
    if (!el || !tab) return;
    const from = goal.current ?? el.scrollLeft;
    const a = tab.offsetLeft - el.offsetLeft, b = a + tab.offsetWidth;
    if (a < from) scrollTo(a - PEEK, smooth);
    else if (b > from + el.clientWidth) scrollTo(b - el.clientWidth + PEEK, smooth);
  }, [scrollTo]);

  /** Đặt thẻ đang kéo theo chuột, đổi chỗ với thẻ bên cạnh khi mép thẻ đi quá nửa thẻ đó, và nhận ra lúc thẻ rời / về thanh tiêu đề */
  const track = () => {
    const g = drag.current, s = strip.current, bar = nav.current;
    const el = g && els.current.get(g.id);
    if (!g || !g.on || !s || !bar || !el) return;
    const doc = docs.find((d) => d.id === g.id);
    if (!doc) return;
    if (onDetach && !doc.loading) {
      const r = (bar.closest('.titlebar') ?? bar).getBoundingClientRect();
      const far = (m: number) => g.y < r.top - m || g.y > r.bottom + m || g.x < r.left - m || g.x > r.right + m;
      if (!g.out && (g.covered || far(OUT))) {
        g.out = true;
        el.style.transform = '';
        setOutId(g.id);
        dragGhost('out', { x: g.x, y: g.y, name: doc.name, kind: doc.fmt.kind });
      } else if (g.out && !g.covered && !far(BACK)) {
        g.out = false;
        setOutId(null);
        dragGhost('in');
      }
    }
    if (g.out) { dragGhost('move', { x: g.x, y: g.y }); return; }
    const left = (o: HTMLElement) => o.offsetLeft - s.offsetLeft;
    const w = el.offsetWidth, last = s.lastElementChild as HTMLElement;
    // Bề dài hàng thẻ tính theo bố cục (scrollWidth tính cả thẻ đang bị dời nên không dùng được)
    const want = Math.max(0, Math.min(g.x - s.getBoundingClientRect().left + s.scrollLeft - g.grabX, left(last) + last.offsetWidth - w));
    el.style.transform = `translateX(${Math.round(want - left(el))}px)`;
    const i = docs.indexOf(doc);
    const next = docs[i + 1] && els.current.get(docs[i + 1].id), prev = docs[i - 1] && els.current.get(docs[i - 1].id);
    const to = next && want + w > left(next) + next.offsetWidth / 2 ? i + 1 : prev && want < left(prev) + prev.offsetWidth / 2 ? i - 1 : i;
    if (to !== i && onMove) {
      const was = new Map<string, number>();
      for (const d of docs) { const o = els.current.get(d.id); if (o) was.set(d.id, left(o)); }
      before.current = was;
      onMove(g.id, to);
    }
  };
  const trackRef = useRef(track);
  trackRef.current = track;

  // Sau mỗi lần vẽ lại lúc đang kéo: thẻ đang kéo đã đổi chỗ trong hàng nên tính lại độ dời cho nó vẫn nằm dưới chuột,
  // còn các thẻ vừa nhường chỗ thì trượt từ chỗ cũ sang chỗ mới
  useLayoutEffect(() => {
    const g = drag.current, s = strip.current, old = before.current;
    before.current = null;
    if (!g?.on || !s) return;
    trackRef.current();
    if (!old || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const [id, o] of els.current) {
      const was = old.get(id), now = o.offsetLeft - s.offsetLeft;
      if (id !== g.id && was !== undefined && was !== now) o.animate([{ transform: `translateX(${was - now}px)` }, { transform: 'none' }], { duration: 160, easing: 'cubic-bezier(.2,0,0,1)' });
    }
  });

  /** Thả hoặc hủy: gỡ mọi dấu vết của lần kéo. back: đưa thẻ về vị trí lúc bắt đầu (bấm Esc). */
  const endDrag = (back: boolean) => {
    const g = drag.current;
    if (!g) return null;
    drag.current = null;
    cancelAnimationFrame(edgeTimer.current);
    try { strip.current?.releasePointerCapture(g.pointer); } catch { /* đã nhả */ }
    if (!g.on) return g;
    const el = els.current.get(g.id);
    if (el) {
      // Thẻ trượt từ chỗ đang thả về đúng ô của nó
      const tx = el.style.transform;
      el.style.transform = '';
      if (tx && !g.out && !matchMedia('(prefers-reduced-motion: reduce)').matches) el.animate([{ transform: tx }, { transform: 'none' }], { duration: 140, easing: 'cubic-bezier(.2,0,0,1)' });
    }
    if (g.out) dragGhost('end');
    setDragId(null);
    if (back) {
      setOutId(null);
      if (onMove && docs.findIndex((d) => d.id === g.id) !== g.from) onMove(g.id, g.from);
    }
    return g;
  };
  const endRef = useRef(endDrag);
  endRef.current = endDrag;

  const onDown = (e: ReactPointerEvent<HTMLDivElement>, d: OpenDoc) => {
    if (!onMove || e.button !== 0 || e.pointerType === 'touch' || drag.current || (e.target as Element).closest('.x')) return;
    const r = e.currentTarget.getBoundingClientRect();
    drag.current = { id: d.id, pointer: e.pointerId, x0: e.clientX, y0: e.clientY, grabX: e.clientX - r.left, grabY: e.clientY - r.top, top: r.top, from: docs.indexOf(d), on: false, out: false, covered: false, x: e.clientX, y: e.clientY };
    // Giữ chuột ở khung hàng thẻ (không phải ở thẻ): đổi chỗ thẻ là trình duyệt gỡ thẻ ra rồi gắn lại, thẻ mà giữ chuột thì mất
    try { strip.current?.setPointerCapture(e.pointerId); } catch { /* chuột đã nhả */ }
  };
  const onDragMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    if (!g || e.pointerId !== g.pointer) return;
    g.x = e.clientX; g.y = e.clientY;
    if (!g.on) {
      if (Math.abs(g.x - g.x0) < DRAG_START && Math.abs(g.y - g.y0) < DRAG_START) return;
      g.on = true;
      goal.current = null;
      setDragId(g.id);
      if (g.id !== active) onSelect(g.id);
    }
    track();
    if (!g.out && onDetach && manyWindows?.()) dragGhost('over', { x: g.x, y: g.y });
    // Sát mép hàng thẻ đang cuộn được: cuộn dần để kéo tới được các thẻ đang khuất
    cancelAnimationFrame(edgeTimer.current);
    const tick = () => {
      const s = strip.current, cur = drag.current;
      if (!s || !cur?.on || cur.out) return;
      const r = s.getBoundingClientRect();
      const step = cur.x < r.left + EDGE ? -9 : cur.x > r.right - EDGE ? 9 : 0;
      const to = Math.max(0, Math.min(s.scrollLeft + step, s.scrollWidth - s.clientWidth));
      if (!step || to === s.scrollLeft) return;
      s.scrollLeft = to;
      trackRef.current();
      edgeTimer.current = requestAnimationFrame(tick);
    };
    edgeTimer.current = requestAnimationFrame(tick);
  };
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const cur = drag.current;
    if (!cur || e.pointerId !== cur.pointer) return;
    cur.x = e.clientX; cur.y = e.clientY;
    const g = endDrag(false);
    if (!g) return;
    // Bấm rồi nhả tại chỗ: chọn thẻ
    if (!g.on) { if (g.id === active) showActive(true); else onSelect(g.id); return; }
    if (!g.out || !onDetach) { setOutId(null); return; }
    // Thả ở ngoài thanh tiêu đề. Thẻ đầu tiên của một cửa sổ mới nằm ngay sau nút Trang chủ: gửi kèm chỗ đó để cửa sổ mới hiện đúng dưới chuột.
    const home = nav.current?.firstElementChild?.getBoundingClientRect();
    const drop: DropPoint = { x: g.x, y: g.y, tabX: (home ? home.right + 3 : 0) + g.grabX, tabY: g.top + g.grabY };
    // Cái bóng giữ chỗ còn đó tới khi vỏ trả lời (thành cửa sổ mới thì thẻ biến mất, không thì hiện lại)
    void Promise.resolve(onDetach(g.id, drop)).catch(() => {}).finally(() => setOutId((id) => (id === g.id ? null : id)));
  };
  // Vỏ báo con trỏ vừa sang hàng thẻ của cửa sổ khác, hay đã hết: thẻ rời hàng, hay về lại hàng
  useEffect(() => {
    if (!dragId) return;
    return onShell((m) => {
      const g = drag.current;
      if (m.type !== 'tab-over' || !g?.on || g.covered === !!m.on) return;
      g.covered = !!m.on;
      trackRef.current();
    });
  }, [dragId]);
  // Esc lúc đang kéo: hủy, thẻ về chỗ cũ
  useEffect(() => {
    if (!dragId) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); endRef.current(true); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [dragId]);
  useEffect(() => () => { cancelAnimationFrame(edgeTimer.current); if (drag.current?.out) dragGhost('end'); }, []);

  /* ----- Bảng lệnh khi bấm chuột phải vào thẻ ----- */
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onDownAny = (e: Event) => { if (!(e.target as Element).closest?.('.tab-menu')) close(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
    document.addEventListener('pointerdown', onDownAny, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', onDownAny, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
    };
  }, [menu]);
  const menuDoc = menu && docs.find((d) => d.id === menu.id);

  // Mở tệp mới hoặc chuyển thẻ (bấm, Ctrl+Tab, mở lại tệp đang mở): đưa thẻ đó vào tầm nhìn
  useLayoutEffect(() => { showActive(true); }, [active, docs.length, showActive]);
  // Tên thẻ đổi (dấu ● chưa lưu, Lưu Như) làm hàng thẻ dài ngắn khác đi
  useLayoutEffect(measure);
  // Đổi cỡ cửa sổ, hoặc thanh Truy nhập Nhanh hiện ra làm khung thẻ hẹp lại
  useEffect(() => {
    const el = strip.current!;
    const ro = new ResizeObserver(() => { showActive(false); measure(); });
    ro.observe(el);
    ro.observe(nav.current!);
    return () => ro.disconnect();
  }, [measure, showActive]);
  // Lăn chuột trên hàng thẻ = cuộn ngang (React gắn onWheel dạng passive nên phải tự gắn mới chặn được cuộn mặc định)
  useEffect(() => {
    const el = nav.current!;
    const onWheel = (e: WheelEvent) => {
      const s = strip.current;
      if (!s || e.ctrlKey || s.scrollWidth <= s.clientWidth || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      goal.current = null;
      // Nhân 1,5 để một nấc lăn đi được khoảng hai phần ba thẻ
      s.scrollLeft += (e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY) * 1.5;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Vạch báo chỗ chèn khi thẻ của cửa sổ khác đang được kéo ngang qua hàng thẻ này
  const [markX, setMarkX] = useState<number | null>(null);
  useLayoutEffect(() => {
    const s = strip.current, bar = nav.current;
    if (dropAt == null || !s || !bar) { setMarkX(null); return; }
    const kids = [...s.children] as HTMLElement[], base = bar.getBoundingClientRect().left;
    const at = Math.min(dropAt, kids.length);
    const r = kids.length ? (at < kids.length ? kids[at].getBoundingClientRect().left - 2 : kids[kids.length - 1].getBoundingClientRect().right + 1) : s.getBoundingClientRect().left;
    const sr = s.getBoundingClientRect();
    setMarkX(Math.round(Math.max(sr.left, Math.min(r, sr.right)) - base));
  }, [dropAt, docs]);

  const step = (dir: 1 | -1) => {
    const el = strip.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth, x = (goal.current ?? el.scrollLeft) + dir * Math.max(120, el.clientWidth * 0.7);
    // Còn thừa một mẩu ngắn thì đi luôn tới đầu / cuối hàng
    scrollTo(x < 60 ? 0 : x > max - 60 ? max : x);
  };
  const guarded = new Set(more.guard ? more.guard.split(',').map(Number) : []);
  // aria-disabled thay cho disabled: nút đã hết đường cuộn vẫn nhận chuột, bấm vào không thành kéo cửa sổ
  const arrow = (dir: 1 | -1, on: boolean, label: string) => (
    <button type="button" className="tabs-arrow" aria-disabled={!on} title={label} aria-label={label} onClick={() => { if (on) step(dir); }}>
      <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={dir < 0 ? 'M7.5 2.5 4 6l3.5 3.5' : 'M4.5 2.5 8 6 4.5 9.5'} /></svg>
    </button>
  );

  return (
    <nav className="doc-tabs" ref={nav}>
      <button className={`doc-tab home ${active === 'home' ? 'on' : ''}`} onClick={() => onSelect('home')} title={t('Home')}><Icon n="home" s={15} /> {t('Home')}</button>
      {more.over && arrow(-1, more.left, t('Scroll tabs left'))}
      <div className={`doc-strip${more.left ? ' more-left' : ''}${more.right ? ' more-right' : ''}${dragId ? ' dragging' : ''}`} ref={strip} onScroll={measure} onScrollEnd={() => { goal.current = null; }}
        onPointerMove={onDragMove} onPointerUp={onUp} onPointerCancel={() => endDrag(true)} onLostPointerCapture={() => endDrag(true)}>
        {docs.map((d, i) => (
          <div key={d.id} ref={(n) => { if (n) els.current.set(d.id, n); else els.current.delete(d.id); }}
            className={`doc-tab ${active === d.id ? 'on' : ''}${dragId === d.id ? ' drag' : ''}${outId === d.id ? ' drag-out' : ''}`} title={dragId ? undefined : d.name}
            // Bấm chọn thẻ xử lý ở onUp (lúc đó khung hàng thẻ đang giữ chuột nên trình duyệt có thể không gửi click tới thẻ); onClick còn lại cho lệnh bấm không qua chuột
            onPointerDown={(e) => onDown(e, d)} onClick={() => (d.id === active ? showActive(true) : onSelect(d.id))}
            onDragStart={(e) => e.preventDefault()}
            // Nút giữa: đóng thẻ (chặn luôn kiểu cuộn tự do của nút giữa)
            onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }}
            onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); onClose(d.id); } }}
            onContextMenu={(e) => { e.preventDefault(); if (!drag.current?.on) setMenu({ id: d.id, x: e.clientX, y: e.clientY }); }}>
            <FileBadge fmt={d.fmt} size={15} />
            <span className="tab-name">{d.dirty ? '● ' : ''}{d.name}</span>
            <button className={`x${guarded.has(i) ? ' guard' : ''}`} onClick={(e) => { e.stopPropagation(); onClose(d.id); }} aria-label={t('Close')}><Icon n="close" s={11} /></button>
          </div>
        ))}
      </div>
      {more.over && arrow(1, more.right, t('Scroll tabs right'))}
      {markX != null && <i className="tab-drop-mark" style={{ left: markX }} aria-hidden="true" />}
      {menu && menuDoc && createPortal(
        <div className="tab-menu" role="menu" style={{ left: Math.max(4, Math.min(menu.x, window.innerWidth - 250)), top: menu.y + 4 }} onContextMenu={(e) => e.preventDefault()}>
          {onDetach && (
            <button type="button" role="menuitem" disabled={docs.length < 2 || !!menuDoc.loading} title={docs.length < 2 ? t('This window has only one tab.') : undefined}
              onClick={() => { setMenu(null); void onDetach(menuDoc.id, null); }}>{t('Move to new window')}</button>
          )}
          <button type="button" role="menuitem" onClick={() => { setMenu(null); onClose(menuDoc.id); }}>{t('Close')}<kbd>Ctrl+W</kbd></button>
        </div>, document.body)}
    </nav>
  );
}
