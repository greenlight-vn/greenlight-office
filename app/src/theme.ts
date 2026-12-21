// Giao diện: Sáng, Tối, 4 mùa hoặc tự đổi theo mùa (lịch miền Bắc). Lưu trên máy này.
export type ThemeId = 'light' | 'dark' | 'spring' | 'summer' | 'autumn' | 'winter' | 'auto';
const KEY = 'gl.theme';
export const THEMES: { id: ThemeId; label: string; bar: string; bg: string; card: string }[] = [
  { id: 'light', label: 'Light', bar: 'linear-gradient(90deg,#0b3f86,#0c56ad 45%,#139a5b)', bg: '#f4f7fb', card: '#fff' },
  { id: 'dark', label: 'Dark', bar: 'linear-gradient(90deg,#0f1420,#16233a 55%,#123a2a)', bg: 'linear-gradient(135deg,#0f1420,#151c2c 50%,#101826)', card: '#1f2634' },
  { id: 'spring', label: 'Spring', bar: 'linear-gradient(90deg,#5b2380,#8a37b5 50%,#a2479f)', bg: 'linear-gradient(135deg,#f9d9f0,#e6dcff 45%,#d8e8ff)', card: 'rgba(255,255,255,.75)' },
  { id: 'summer', label: 'Summer', bar: 'linear-gradient(90deg,#065a86,#0b84bd 50%,#11916a)', bg: 'linear-gradient(120deg,#fff3a6,#c9f5d6 35%,#a9e4ff 70%,#ffd0e8)', card: 'rgba(255,255,255,.75)' },
  { id: 'autumn', label: 'Autumn', bar: 'linear-gradient(90deg,#7a360a,#a8500f 50%,#b8661a)', bg: 'linear-gradient(135deg,#ffe2b8,#ffd0a6 45%,#ffe9cf)', card: 'rgba(255,255,255,.75)' },
  { id: 'winter', label: 'Winter', bar: 'linear-gradient(90deg,#1b3a5e,#2b5f94 50%,#3d7ab8)', bg: 'linear-gradient(135deg,#dfe9f5,#eef3f9 50%,#d3e2f2)', card: 'rgba(255,255,255,.75)' },
  { id: 'auto', label: 'By season', bar: 'linear-gradient(90deg,#8a37b5,#0b84bd 33%,#a8500f 66%,#2b5f94)', bg: 'linear-gradient(90deg,#f9d9f0,#c9f5d6 33%,#ffd0a6 66%,#dfe9f5)', card: 'rgba(255,255,255,.75)' },
];
export function seasonOf(d = new Date()): ThemeId {
  const m = d.getMonth() + 1;
  return m <= 3 ? 'spring' : m <= 6 ? 'summer' : m <= 9 ? 'autumn' : 'winter';
}
export function getTheme(): ThemeId { try { return (localStorage.getItem(KEY) as ThemeId) || 'light'; } catch { return 'light'; } }
export function resolveTheme(id: ThemeId = getTheme()): Exclude<ThemeId, 'auto'> {
  if (id === 'auto') {
    const s = seasonOf();
    return s === 'auto' ? 'winter' : s;
  }
  return id;
}
export function applyTheme(id: ThemeId = getTheme()) {
  const real = resolveTheme(id);
  if (real === 'light') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = real;
  if (typeof document !== 'undefined') {
    for (const f of Array.from(document.querySelectorAll('iframe'))) {
      try {
        const doc = f.contentDocument;
        if (doc) {
          if (real === 'light') delete doc.documentElement.dataset.theme;
          else doc.documentElement.dataset.theme = real;
        }
      } catch { /* bỏ qua iframe khác nguồn */ }
      try { f.contentWindow?.postMessage({ type: 'gl-theme', theme: real }, '*'); } catch { /* bỏ qua */ }
    }
  }
}
export function setTheme(id: ThemeId) { try { localStorage.setItem(KEY, id); } catch { /* chế độ riêng tư */ } applyTheme(id); }
