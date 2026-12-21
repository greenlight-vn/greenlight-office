// Tên người dùng (như Word: Tệp > Tùy chọn > Tên người dùng): ghi vào bình luận và theo dõi thay đổi.
import { t } from './i18n';
const KEY = 'gl.userName';
export function getUserName(): string { try { return localStorage.getItem(KEY)?.trim() || t('GreenLight User'); } catch { return t('GreenLight User'); } }
export function setUserName(n: string) { localStorage.setItem(KEY, n.trim().slice(0, 60)); window.dispatchEvent(new Event('gl-user')); }
export const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(-2).map((w) => w[0]).join('').toUpperCase() || '?';
