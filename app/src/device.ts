// Mã máy ngẫu nhiên (không chứa thông tin cá nhân) và thống kê sử dụng ẩn danh gửi về máy chủ GreenLight.
import { getServer } from './converter';
import { CURRENT_VERSION, PLATFORM } from './update';

export function deviceId() {
  let id = localStorage.getItem('gl.deviceId');
  if (!id || !/^gld_[a-f0-9]{32}$/.test(id)) {
    const b = crypto.getRandomValues(new Uint8Array(16));
    id = 'gld_' + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    localStorage.setItem('gl.deviceId', id);
  }
  return id;
}

/** Mã thiết bị hiển thị cho người dùng (GL-XXXX-XXXX): 8 ký tự đầu của mã máy ngẫu nhiên.
 *  Người dùng đọc mã này cho bộ phận hỗ trợ; trang quản trị tìm thiết bị theo đúng mã này. */
export const codeOf = (id: string) => `GL-${id.slice(4, 8)}-${id.slice(8, 12)}`.toUpperCase();
export const deviceCode = () => codeOf(deviceId());

/* ---------- Thống kê trên chính máy này (hiện ở Trang chủ) ---------- */
export interface LocalUsage { first: number; launches: number; opens: number }
const USAGE_KEY = 'gl.usage';
export function localUsage(): LocalUsage {
  let u: Partial<LocalUsage> = {};
  try { u = JSON.parse(localStorage.getItem(USAGE_KEY) || '{}'); } catch { /* hỏng thì làm lại */ }
  if (!u.first) {
    // Máy đã dùng từ trước khi có bộ đếm: lấy ngày của tệp gần đây cũ nhất làm ngày bắt đầu
    let first = Date.now();
    try { for (const r of JSON.parse(localStorage.getItem('gl.recent') || '[]')) if (r?.openedAt && r.openedAt < first) first = r.openedAt; } catch { /* bỏ qua */ }
    u.first = first;
  }
  return { first: u.first, launches: u.launches || 0, opens: u.opens || 0 };
}
function bump(k: 'launches' | 'opens') {
  try { const u = localUsage(); u[k]++; localStorage.setItem(USAGE_KEY, JSON.stringify(u)); } catch { /* bộ nhớ đầy */ }
}
/** Gộp số liệu máy chủ đã ghi cho mã máy này (máy cài từ bản cũ có ngày bắt đầu và số lần mở sớm hơn bộ đếm trên máy). */
export async function mergeServerUsage(): Promise<LocalUsage> {
  const u = localUsage();
  try {
    const r = await fetch(`${getServer()}/api/device?id=${deviceId()}`, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
    if (r.ok) {
      const s = await r.json() as { first?: string; launches?: number; opens?: number };
      const f = s.first ? Date.parse(s.first) : NaN;
      if (f && f < u.first) u.first = f;
      u.launches = Math.max(u.launches, s.launches || 0);
      u.opens = Math.max(u.opens, s.opens || 0);
      localStorage.setItem(USAGE_KEY, JSON.stringify(u));
    }
  } catch { /* ngoại tuyến: dùng số trên máy */ }
  return u;
}

/** Gửi sự kiện ẩn danh: khởi động app hoặc mở một loại tệp (chỉ phần mở rộng, không gửi tên tệp). Lỗi mạng bị bỏ qua. */
export function ping(ev: 'start' | 'open' = 'start', kind?: string) {
  bump(ev === 'open' ? 'opens' : 'launches');
  try {
    fetch(`${getServer()}/api/ping`, {
      method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: deviceId(), v: CURRENT_VERSION, p: PLATFORM, ev, kind }),
    }).catch(() => {});
  } catch { /* bỏ qua */ }
}
