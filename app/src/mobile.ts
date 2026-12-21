// App di động (Android / iOS): lõi web chạy trong WebView của vỏ Flutter (thư mục mobile/).
// Vỏ đặt window.__GL_MOBILE__ trước khi trang nạp (mobile/lib/web/shell_script.dart): loại thiết bị và
// danh sách tính năng được bật. Điện thoại chỉ có tính năng cơ bản (xem, chia sẻ); máy tính bảng có đủ.
// Chạy trên trình duyệt hoặc app Windows thì MOBILE = null và mọi tính năng đều bật.

/** Tên tính năng, khớp với enum Feature ở mobile/lib/device/feature_set.dart */
export type MobileFeature = 'view' | 'share' | 'edit' | 'create' | 'pdfEdit' | 'ai' | 'scan' | 'qr';
export interface MobileInfo { os: 'android' | 'ios' | 'macos'; device: 'phone' | 'tablet'; version: string; features: MobileFeature[] }

export const MOBILE = (window as unknown as { __GL_MOBILE__?: MobileInfo }).__GL_MOBILE__ ?? null;
export const IS_MOBILE_APP = !!MOBILE;
/** Tính năng này có được dùng không. Ngoài app di động: luôn có. */
export const mobileHas = (f: MobileFeature) => !MOBILE || MOBILE.features.includes(f);
/** Được soạn thảo (false trên điện thoại: chỉ xem) */
export const CAN_EDIT = mobileHas('edit');

type Webview = { postMessage(m: string): void };
/** Gửi một lệnh cho vỏ Flutter (bảng lệnh: mobile/lib/web/shell_bridge.dart). Ngoài app di động: bỏ qua. */
export function mobilePost(msg: Record<string, unknown>) {
  if (!MOBILE) return;
  try { (window as unknown as { chrome?: { webview?: Webview } }).chrome?.webview?.postMessage(JSON.stringify(msg)); } catch { /* vỏ đã đóng */ }
}

/** App di động: mức thu phóng để một trang giấy (800 px) hoặc trang chiếu (960 px) vừa bề ngang màn hình. Ngoài app di động: 100%. */
export const fitPageZoom = (baseWidth = 800) => (MOBILE ? Math.max(0.25, Math.min(1, Math.round(((window.innerWidth - 24) / baseWidth) * 100) / 100)) : 1);

/** Xoay màn hình (dọc <-> ngang) qua vỏ Flutter. Về màn hình chính thì app tự xoay theo máy trở lại. */
export const rotateScreen = () => mobilePost({ type: 'mobile-rotate' });

// Đánh dấu trang để mobile.css đổi giao diện (ẩn thanh tiêu đề kiểu máy tính, ẩn nút In...)
if (MOBILE) document.documentElement.classList.add('gl-mobile', `gl-${MOBILE.device}`, `gl-${MOBILE.os}`);
