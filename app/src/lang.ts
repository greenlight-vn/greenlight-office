// Ngôn ngữ giao diện đang dùng. Tách khỏi i18n.ts để mã chạy ở luồng phụ (Web Worker, không có localStorage
// và document) cũng dùng được: luồng phụ nhận ngôn ngữ qua tên của nó (new Worker(url, { name: lang })).
export type Lang = 'en' | 'vi';
export const LANG_KEY = 'gl.lang';

function detect(): Lang {
  if (typeof localStorage === 'undefined') return (globalThis as { name?: string }).name === 'vi' ? 'vi' : 'en';
  const saved = localStorage.getItem(LANG_KEY);
  if (saved) return saved === 'vi' ? 'vi' : 'en';
  // App di động (không có nút đổi ngôn ngữ trên màn hình): theo ngôn ngữ của máy khi chưa chọn
  const isMobileApp = !!(globalThis as { __GL_MOBILE__?: unknown }).__GL_MOBILE__;
  if (isMobileApp) return /^vi\b/i.test(navigator.language) ? 'vi' : 'en';
  return 'vi'; // máy mới cài: tiếng Việt. Trang con và bản Linux (linux/main.mjs) theo cùng mặc định này
}
export const lang: Lang = detect();
