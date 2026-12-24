// Con trỏ laser khi trình chiếu: một chấm sáng đi theo chuột hoặc ngón tay, không vẽ gì lên trang.
// Bật bằng nút trên thanh góc trái, menu chuột phải, Ctrl+L, hoặc giữ Ctrl và nhấn chuột trái để dùng tạm.
import { say } from './lang.js';

export const LASERS = { red: ['#ff1e1e', say('Đỏ')], green: ['#16e05a', say('Xanh lá')], blue: ['#2f8bff', say('Xanh dương')] };
const KEY = 'gl.slides.laser.v1', DRAG = 8;

/** root: màn hình trình chiếu. skip: vùng vẫn dùng chuột thường (thanh nút, bảng diễn giả, menu). onChange: vẽ lại các nút */
export function createLaser(root, { skip, onChange = () => {} }) {
  // auto: vào trình chiếu là bật sẵn. Nút trong lúc chiếu chỉ có tác dụng cho lần chiếu đó
  let saved = { auto: false, color: 'red' };
  try { saved = { ...saved, ...JSON.parse(localStorage.getItem(KEY)) }; } catch {}
  if (!Object.hasOwn(LASERS, saved.color)) saved.color = 'red';
  let on = false, held = false, down = null, dragged = false, at = null;

  const dot = document.createElement('div');
  dot.id = 'laser';
  dot.hidden = true;
  root.append(dot);

  const active = () => on || held;
  const free = (t) => !t?.closest?.(skip);
  function draw() {
    root.classList.toggle('laser', active());
    dot.style.setProperty('--laser', LASERS[saved.color][0]);
    dot.hidden = !active() || !at;
    if (at) dot.style.transform = `translate(${at[0]}px, ${at[1]}px)`;
  }
  const keep = (next) => {
    saved = { ...saved, ...next };
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch {}
    draw();
    onChange();
  };
  const place = (e) => { at = free(e.target) ? [e.clientX, e.clientY] : null; };

  root.addEventListener('pointermove', (e) => {
    if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > DRAG) dragged = true;
    place(e);
    if (active()) draw();
  });
  root.addEventListener('pointerdown', (e) => {
    down = [e.clientX, e.clientY];
    dragged = false;
    held = e.button === 0 && e.ctrlKey && free(e.target);
    place(e);
    draw();
  });
  const release = (e) => {
    down = null;
    // Nhấc ngón tay thì chấm biến mất; chuột thì chấm ở lại chỗ con trỏ
    if (e.pointerType !== 'mouse') at = null;
    if (held) { held = false; dragged = true; }
    draw();
  };
  root.addEventListener('pointerup', release);
  root.addEventListener('pointercancel', release);
  root.addEventListener('pointerleave', () => { at = null; draw(); });
  // Kéo để chỉ, hoặc giữ Ctrl để chỉ tạm, không phải là bấm sang trang
  root.addEventListener('click', (e) => {
    const point = dragged && (on || e.ctrlKey);
    dragged = false;
    if (point && free(e.target)) { e.stopPropagation(); e.preventDefault(); }
  }, true);

  return {
    get on() { return on; },
    get auto() { return saved.auto; },
    get color() { return saved.color; },
    set(v) { on = !!v; draw(); onChange(); },
    setAuto(v) { keep({ auto: !!v }); },
    setColor(c) { keep({ color: c }); },
    begin() { on = saved.auto; held = false; at = null; draw(); onChange(); },
    end() { on = held = false; at = null; draw(); onChange(); },
  };
}
