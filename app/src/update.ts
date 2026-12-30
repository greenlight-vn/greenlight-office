// Cập nhật từ xa và phản hồi ẩn danh (phía ứng dụng).
// Trên máy tính, app chạy trong vỏ GreenLightOffice.exe (WebView2): vỏ thêm "GreenLightOffice/x.y.z" vào User-Agent
// và nhận lệnh cập nhật qua chrome.webview.postMessage, báo tiến trình ngược lại.
import { getServer, getUpdateServer } from './converter';
import { lang } from './i18n';
import { MOBILE } from './mobile';

declare const __APP_VERSION__: string;
declare const __BUILD_DATE__: string;
export const WEB_VERSION = __APP_VERSION__;
export const BUILD_DATE = __BUILD_DATE__;
/** Thông tin đơn vị phát hành (hiện ở Tùy chọn > Thông tin ứng dụng) */
export const COMPANY = { name: 'GREENLIGHT SUSTAINABLE., JSC', short: 'GreenLight' };
/** Nơi công bố mã nguồn (AGPL-3.0 yêu cầu người dùng lấy được mã nguồn). Đổi ở đây nếu kho mã chuyển chỗ; nhớ đổi cả app/scripts/notices.mjs và desktop/installer/install.cmd. */
export const SOURCE_URL = 'https://github.com/greenlight-vn/greenlight-office';

const shellMatch = navigator.userAgent.match(/GreenLightOffice\/(\d+\.\d+\.\d+)/);
/** Phiên bản vỏ máy tính (null nếu đang chạy trên trình duyệt/điện thoại). */
export const SHELL_VERSION = shellMatch?.[1] ?? null;
export const IS_DESKTOP = !!SHELL_VERSION;
/** App máy tính chạy trên Linux (linux/main.mjs). Vỏ Windows không đặt biến này. */
export const IS_LINUX = IS_DESKTOP && (window as unknown as { __GL_OS__?: string }).__GL_OS__ === 'linux';
export const HAS_CUSTOM_FRAME = Boolean((window as unknown as { __GL_CUSTOM_FRAME__?: boolean }).__GL_CUSTOM_FRAME__);
export const PLATFORM = IS_LINUX ? 'Linux app' : IS_DESKTOP ? 'Windows app' : MOBILE ? (MOBILE.os === 'ios' ? 'iOS app' : 'Android app') : /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? 'Mobile web' : 'Web';
/** Phiên bản hiển thị cho người dùng */
export const CURRENT_VERSION = SHELL_VERSION && cmpVer(SHELL_VERSION, WEB_VERSION) > 0 ? SHELL_VERSION : WEB_VERSION;

export function cmpVer(a: string, b: string) {
  const pa = a.split('.').map((x) => parseInt(x, 10) || 0), pb = b.split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return Math.sign(d); }
  return 0;
}

/** Kênh cập nhật của máy này: stable = bản ổn định (mặc định), beta = nhận cả bản thử nghiệm. Đổi ở Tùy chọn > Kênh cập nhật. */
export type UpdateChannel = 'stable' | 'beta';
const CHANNEL_KEY = 'gl.update.channel';
export const getChannel = (): UpdateChannel => (localStorage.getItem(CHANNEL_KEY) === 'beta' ? 'beta' : 'stable');
/** Đổi kênh: UpdateCenter bỏ thông báo của kênh cũ và hỏi lại máy chủ ngay */
export function setChannel(c: UpdateChannel) { localStorage.setItem(CHANNEL_KEY, c); askUpdate(); }
const ASK_EVENT = 'gl-update-ask';
/** Mở khung cập nhật ngay nếu có bản mới. back: máy đang chạy bản thử nghiệm cao hơn, muốn cài lại bản ổn định thấp hơn. */
export const askUpdate = (back = false) => { window.dispatchEvent(new CustomEvent(ASK_EVENT, { detail: { back } })); };
export function onAskUpdate(f: (back: boolean) => void) {
  const h = (e: Event) => f(!!(e as CustomEvent<{ back: boolean }>).detail.back);
  window.addEventListener(ASK_EVENT, h);
  return () => window.removeEventListener(ASK_EVENT, h);
}

export interface Release {
  id: string; version: string; notes: string; publishedAt: string;
  /** Bản này đang là ổn định hay thử nghiệm (máy chủ cũ không gửi: coi như ổn định) */
  channel?: UpdateChannel;
  package: { size: number; sha256: string; url: string; version?: string } | null;
}
export async function fetchLatest(timeoutMs = 8000): Promise<Release | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    // Bộ cài trong danh sách phát hành của máy chủ là của Windows. Bản Linux có tệp riêng trên trang web (app/scripts/site.mjs sinh ra),
    // không có kênh thử nghiệm.
    const url = IS_LINUX ? '/site/linux.json' : `/api/update/latest${getChannel() === 'beta' ? '?channel=beta' : ''}`;
    const r = await fetch(getUpdateServer() + url, { cache: 'no-store', signal: ctl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    return j?.version ? j : null;
  } finally { clearTimeout(timer); }
}

/**
 * App Windows có gói cài đặt mới hơn bản đang chạy. Nơi khác luôn là false: bản web chạy đúng bản đặt trên máy chủ
 * (tải lại trang cũng không lên bản khác), app di động cập nhật qua CH Play / App Store.
 */
export const hasUpdate = (rel: Release | null) => IS_DESKTOP && !!rel?.package && cmpVer(rel.package.version ?? rel.version, SHELL_VERSION!) > 0;

/** App Windows đang chạy bản cao hơn bản ổn định có bộ cài (vừa rời kênh thử nghiệm, hoặc bản thử nghiệm bị ngừng phát): có thể cài lại bản ổn định. */
export const canGoBack = (rel: Release | null) => IS_DESKTOP && !!rel?.package && rel.channel !== 'beta' && cmpVer(rel.package.version ?? rel.version, SHELL_VERSION!) < 0 && !IS_LINUX;

/* ---------- Cầu nối với vỏ máy tính ---------- */
type Webview = { postMessage(m: unknown): void; addEventListener(t: 'message', f: (e: { data: unknown }) => void): void; removeEventListener(t: 'message', f: (e: { data: unknown }) => void): void };
const webview = (window as unknown as { chrome?: { webview?: Webview } }).chrome?.webview;

export type ShellEvent =
  | { type: 'update-progress'; received: number; total: number }
  | { type: 'update-stage'; stage: 'verifying' | 'installing' | 'restarting' }
  | { type: 'update-error'; message: string };

/** Yêu cầu vỏ máy tính tải gói, kiểm tra SHA-256, cài đặt rồi tự khởi động lại. */
export function installViaShell(rel: Release, onEvent: (e: ShellEvent) => void): () => void {
  if (!webview || !rel.package) { onEvent({ type: 'update-error', message: 'Desktop updater is not available' }); return () => {}; }
  const h = (e: { data: unknown }) => {
    const d = (typeof e.data === 'string' ? safeParse(e.data) : e.data) as ShellEvent | null;
    if (d && typeof d === 'object' && 'type' in d && String(d.type).startsWith('update-')) onEvent(d);
  };
  webview.addEventListener('message', h);
  webview.postMessage(JSON.stringify({
    type: 'install-update', version: rel.version, sha256: rel.package.sha256,
    url: new URL(rel.package.url, getUpdateServer() + '/').href,
  }));
  return () => webview.removeEventListener('message', h);
}
function safeParse(s: string) { try { return JSON.parse(s); } catch { return null; } }

/* ---------- Phản hồi ẩn danh ---------- */
export async function sendFeedback(f: { category: 'bug' | 'idea' | 'other'; rating: number | null; message: string; device?: string }) {
  const r = await fetch(`${getServer()}/api/feedback`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...f, app: CURRENT_VERSION, platform: PLATFORM, lang }),
  });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `HTTP ${r.status}`);
}
