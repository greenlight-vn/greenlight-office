import { t } from './i18n';
import { OO_BASE, ooInfo } from './onlyoffice';
// Chuyển file định dạng cũ (.doc, .xls, .ppt, .rtf, .odt...) sang định dạng mới hoặc PDF.
// Ngoại tuyến (mặc định): bộ chuyển x2t của lõi ONLYOFFICE cài kèm app Windows đổi ngay trên máy, tệp không rời máy.
// Trực tuyến: gửi tệp lên máy chủ GreenLight (LibreOffice). Máy không có lõi (trình duyệt, điện thoại) luôn dùng máy chủ.
// Địa chỉ máy chủ lưu trong localStorage, đổi được ở màn hình "Tùy chọn".
const KEY = 'gl.server';
export const PUBLIC_SERVER = 'https://office.greenlight.com.vn';
// Khi mở từ máy chủ GreenLight (http/https) thì dùng luôn địa chỉ đó; bản cài trên máy/điện thoại cần nhập trong Tùy chọn.
// App máy tính (giao diện cài sẵn) nhận địa chỉ máy chủ từ server.txt qua window.__GL_SERVER__
const SHELL_SERVER = (window as unknown as { __GL_SERVER__?: string }).__GL_SERVER__;
export const DEFAULT_SERVER = SHELL_SERVER ? SHELL_SERVER : /^https?:$/.test(location.protocol) && location.port !== '5180'
  ? location.origin
  : PUBLIC_SERVER;

// Địa chỉ LAN cũ (http, không SSL) tự chuyển sang tên miền có SSL, dùng được cả ngoài mạng công ty
const OLD_LAN = /^http:\/\/192\.168\.70\.239(:8080)?\/?$/;
export function getServer() {
  const s = localStorage.getItem(KEY);
  if (s && OLD_LAN.test(s)) { localStorage.setItem(KEY, PUBLIC_SERVER); return PUBLIC_SERVER; }
  return s || (OLD_LAN.test(DEFAULT_SERVER) ? PUBLIC_SERVER : DEFAULT_SERVER);
}
/** Máy chủ cập nhật. App Windows chỉ cài gói từ địa chỉ mà vỏ app biết (server.txt hoặc máy chủ chính thức), nên không theo ô Máy chủ GreenLight
 * trong Tùy chọn: ô đó khác server.txt thì trước đây luôn báo "Invalid update address". */
export const getUpdateServer = () => (SHELL_SERVER ? (OLD_LAN.test(SHELL_SERVER) ? PUBLIC_SERVER : SHELL_SERVER) : getServer());
export function setServer(url: string) { localStorage.setItem(KEY, url.replace(/\/+$/, '')); }

/* ---------- Tùy chọn > Chuyển đổi định dạng: ngoại tuyến (mặc định) hay trực tuyến ---------- */
const MODE_KEY = 'gl.convertMode';
export type ConvertMode = 'offline' | 'online';
export function getConvertMode(): ConvertMode { try { return localStorage.getItem(MODE_KEY) === 'online' ? 'online' : 'offline'; } catch { return 'offline'; } }
export function setConvertMode(m: ConvertMode) { try { localStorage.setItem(MODE_KEY, m); } catch { /* chế độ riêng tư */ } }
/** Máy này có bộ chuyển ngoại tuyến không (app Windows cài kèm lõi ONLYOFFICE) */
export const canConvertOffline = async () => !!(await ooInfo());

async function convertLocal(name: string, data: ArrayBuffer, to: string): Promise<ArrayBuffer> {
  let res: Response;
  // Gửi ArrayBuffer (không phải Blob): WebView2 không chuyển thân yêu cầu dạng Blob cho app
  try { res = await fetch(`${OO_BASE}gl/convert?${new URLSearchParams({ to, name })}`, { method: 'POST', body: data }); }
  catch (e) { throw new Error(t('Offline conversion failed: {e}. You can switch to Online in Options > Format conversion.', { e: (e as Error).message })); }
  if (!res.ok) throw new Error(t('Offline conversion failed: {e}. You can switch to Online in Options > Format conversion.', { e: (await res.text().catch(() => '')).slice(0, 200) || `HTTP ${res.status}` }));
  return res.arrayBuffer();
}

export async function convert(name: string, data: ArrayBuffer, to: 'pdf' | 'docx' | 'xlsx' | 'pptx' = 'pdf'): Promise<ArrayBuffer> {
  // Ngoại tuyến: không bao giờ tự gửi tệp lên máy chủ khi đổi trên máy bị lỗi; người dùng tự chọn Trực tuyến nếu muốn
  if (getConvertMode() === 'offline' && await canConvertOffline()) return convertLocal(name, data, to);
  let res: Response;
  try {
    const q = new URLSearchParams({ to, name });
    res = await fetch(`${getServer()}/api/convert?${q}`, { method: 'POST', body: new Blob([data]), headers: { 'Content-Type': 'application/octet-stream' } });
  } catch {
    throw new Error(t('Cannot reach the conversion server ({url}). Legacy formats need the GreenLight server.', { url: getServer() }));
  }
  if (!res.ok) throw new Error(t('Server error: {e}', { e: await res.text() }));
  return res.arrayBuffer();
}

export async function serverHealth(): Promise<boolean> {
  try { return (await fetch(`${getServer()}/api/health`)).ok; } catch { return false; }
}
