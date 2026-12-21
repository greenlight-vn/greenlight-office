// Dữ liệu và hàm thuần cho các nút bổ sung của Trình chiếu (đối chiếu ONLYOFFICE):
// thư viện hình dạng, chủ đề màu, nền chuyển màu, ký hiệu, đổi kiểu chữ hoa/thường.

/** Hình dạng: id trùng tên preset của PowerPoint (dùng khi xuất PPTX); d = đường vẽ trong khung 100×100 */
export const SHAPES = [
  { id: 'rect', label: 'Chữ nhật', d: 'M0 0H100V100H0Z' },
  { id: 'roundRect', label: 'Chữ nhật bo góc', d: 'M14 0H86Q100 0 100 14V86Q100 100 86 100H14Q0 100 0 86V14Q0 0 14 0Z' },
  { id: 'ellipse', label: 'Hình tròn / elip', d: 'M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0Z' },
  { id: 'triangle', label: 'Tam giác', d: 'M50 0L100 100H0Z' },
  { id: 'rtTriangle', label: 'Tam giác vuông', d: 'M0 0V100H100Z' },
  { id: 'diamond', label: 'Hình thoi', d: 'M50 0L100 50L50 100L0 50Z' },
  { id: 'parallelogram', label: 'Hình bình hành', d: 'M25 0H100L75 100H0Z' },
  { id: 'trapezoid', label: 'Hình thang', d: 'M25 0H75L100 100H0Z' },
  { id: 'pentagon', label: 'Ngũ giác', d: 'M50 0L100 38L81 100H19L0 38Z' },
  { id: 'hexagon', label: 'Lục giác', d: 'M25 0H75L100 50L75 100H25L0 50Z' },
  { id: 'octagon', label: 'Bát giác', d: 'M29 0H71L100 29V71L71 100H29L0 71V29Z' },
  { id: 'star5', label: 'Ngôi sao', d: 'M50 0L61.8 38.2H100L69.1 61.8L80.9 100L50 76.4L19.1 100L30.9 61.8L0 38.2H38.2Z' },
  { id: 'rightArrow', label: 'Mũi tên phải', d: 'M0 25H50V0L100 50L50 100V75H0Z' },
  { id: 'leftArrow', label: 'Mũi tên trái', d: 'M100 25H50V0L0 50L50 100V75H100Z' },
  { id: 'upArrow', label: 'Mũi tên lên', d: 'M25 100V50H0L50 0L100 50H75V100Z' },
  { id: 'downArrow', label: 'Mũi tên xuống', d: 'M25 0V50H0L50 100L100 50H75V0Z' },
  { id: 'chevron', label: 'Mũi tên chữ V', d: 'M0 0H50L100 50L50 100H0L50 50Z' },
  { id: 'plus', label: 'Dấu cộng', d: 'M25 0H75V25H100V75H75V100H25V75H0V25H25Z' },
  { id: 'heart', label: 'Trái tim', d: 'M50 100C-15 55 0 0 27 0C40 0 50 12 50 25C50 12 60 0 73 0C100 0 115 55 50 100Z' },
  { id: 'wedgeRectCallout', label: 'Khung chú thích', d: 'M0 0H100V75H40L15 100L22 75H0Z' },
  { id: 'line', label: 'Đường kẻ', d: 'M5 50H95', open: true },
  { id: 'arrow', label: 'Đường mũi tên', d: 'M5 50H95M75 32L95 50L75 68', open: true },
];

/** Chủ đề: mỗi vai trò màu của bố cục mặc định được đổi sang màu tương ứng của chủ đề mới */
export const THEME_KEYS = ['dark', 'title', 'text', 'muted', 'brand', 'accent', 'a1', 'a2', 'fill', 'fill2'];
export const THEMES = [
  { id: 'default', label: 'GreenLight', font: 'Arial', bg: '#ffffff', dark: '#104b40', title: '#103f35', text: '#153c36', muted: '#55716b', brand: '#14745b', accent: '#e25a2b', a1: '#50ba8d', a2: '#c6ed99', fill: '#1b8976', fill2: '#ee8158' },
  { id: 'ocean', label: 'Đại dương', font: 'Segoe UI', bg: '#f5f9ff', dark: '#12356b', title: '#0f2d5c', text: '#1c2f4a', muted: '#5b6f8c', brand: '#1d5fbf', accent: '#f59e0b', a1: '#4c9be8', a2: '#b9dcff', fill: '#2563eb', fill2: '#f6ad3c' },
  { id: 'sunset', label: 'Hoàng hôn', font: 'Georgia', bg: '#fff8f1', dark: '#7a2e12', title: '#6b2710', text: '#43271c', muted: '#8a6a5c', brand: '#b4531f', accent: '#d6336c', a1: '#f08a4b', a2: '#ffd7a8', fill: '#e8590c', fill2: '#e64980' },
  { id: 'violet', label: 'Tím thanh lịch', font: 'Calibri', bg: '#faf7ff', dark: '#3b2a7a', title: '#33246b', text: '#2c2547', muted: '#6d6690', brand: '#6d3fd1', accent: '#ec4899', a1: '#9b7bea', a2: '#dccdfc', fill: '#7c3aed', fill2: '#f472b6' },
  { id: 'mono', label: 'Tối giản', font: 'Tahoma', bg: '#fafafa', dark: '#1f2933', title: '#111827', text: '#27303b', muted: '#6b7280', brand: '#374151', accent: '#dc2626', a1: '#9ca3af', a2: '#e5e7eb', fill: '#4b5563', fill2: '#ef4444' },
  { id: 'night', label: 'Đêm', font: 'Segoe UI', bg: '#0f172a', dark: '#38bdf8', title: '#e0f2fe', text: '#e2e8f0', muted: '#94a3b8', brand: '#7dd3fc', accent: '#fbbf24', a1: '#1e40af', a2: '#0b2559', fill: '#0ea5e9', fill2: '#f59e0b' },
];
export const themeById = (id) => THEMES.find((x) => x.id === id) || THEMES[0];

/** Đổi màu và phông của một trang từ chủ đề `from` sang `to` (bỏ qua đối tượng nhập từ tệp PPTX) */
export function retheme(s, from, to) {
  if (from === to) return s;
  const map = new Map(THEME_KEYS.map((k) => [from[k], to[k]]));
  const swap = (obj) => {
    for (const p of ['color', 'fillColor', 'strokeColor']) {
      const v = typeof obj[p] === 'string' && map.get(obj[p].toLowerCase());
      if (v) obj[p] = v;
    }
  };
  if (!s.bgImage && !s.bgGrad && (s.bg || '#ffffff').toLowerCase() === from.bg) s.bg = to.bg;
  for (const o of s.items) {
    if (o.type === 'image' || o.imported) continue;
    swap(o);
    if (o.type === 'text' && (o.font || 'Arial') === from.font) o.font = to.font;
  }
  return s;
}

export const GRADS = [
  ['#104b40', '#50ba8d'], ['#1d4ed8', '#7dd3fc'], ['#6d28d9', '#f472b6'], ['#c2410c', '#fde68a'],
  ['#0f172a', '#475569'], ['#ffffff', '#dbeafe'], ['#fff7ed', '#fed7aa'], ['#ecfdf5', '#a7f3d0'],
];
export const gradCss = (from, to, angle = 135) => `linear-gradient(${Math.round(angle)}deg, ${from}, ${to})`;

/** Vẽ nền chuyển màu CSS thành ảnh PNG (PptxGenJS không ghi được nền chuyển màu); null nếu không đọc được */
export function gradToPng(css) {
  try {
    const m = /^linear-gradient\((.*)\)$/is.exec(String(css).trim());
    if (!m) return null;
    const parts = m[1].split(/,(?![^(]*\))/).map((x) => x.trim());
    let ang = 180;
    if (/deg$/i.test(parts[0])) ang = parseFloat(parts.shift());
    else if (/^to /i.test(parts[0])) {
      const d = parts.shift().toLowerCase();
      ang = { 'to top': 0, 'to right': 90, 'to bottom': 180, 'to left': 270, 'to top right': 45, 'to bottom right': 135, 'to bottom left': 225, 'to top left': 315 }[d] ?? 180;
    }
    if (parts.length < 2) return null;
    const W = 640, H = 360, cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext('2d');
    const r = (ang * Math.PI) / 180, dx = Math.sin(r), dy = -Math.cos(r);
    const len = Math.abs(W * dx) + Math.abs(H * dy);
    const g = ctx.createLinearGradient(W / 2 - (dx * len) / 2, H / 2 - (dy * len) / 2, W / 2 + (dx * len) / 2, H / 2 + (dy * len) / 2);
    parts.forEach((p, i) => {
      const mm = /^(.*?)(?:\s+([\d.]+)%)?$/.exec(p);
      g.addColorStop(mm[2] != null ? Math.max(0, Math.min(1, mm[2] / 100)) : i / (parts.length - 1), mm[1].trim());
    });
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    return cv.toDataURL('image/png');
  } catch {
    return null;
  }
}

export const SYMBOLS = [...'✓✗★☆●○■□▲▼◆→←↑↓↔⇒•…–—©®™°±×÷≠≤≥≈∞√∑πΩµαβγδ€£¥₫$%‰§¶№☎✉♥☺½¼¾²³'];

const up = (s) => s.toLocaleUpperCase('vi'), low = (s) => s.toLocaleLowerCase('vi');
export const CASES = {
  upper: up,
  lower: low,
  title: (s) => low(s).replace(/(^|[\s\-–—(\["'“‘/])(\p{L})/gu, (_, a, b) => a + up(b)),
  sentence: (s) => low(s).replace(/(^|[.!?…]\s+|\n\s*(?:[•\-–]\s+|\d+[.)]\s+)?)(\p{L})/gu, (_, a, b) => a + up(b)),
};

/** Chỉ nhận liên kết http, https, mailto, tel; tự thêm https:// khi thiếu. Trả '' nếu không hợp lệ */
export function normalizeLink(raw) {
  let v = String(raw || '').trim();
  if (!v) return '';
  if (/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(v)) v = 'mailto:' + v;
  else if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = 'https://' + v;
  return /^(https?:\/\/|mailto:|tel:)/i.test(v) ? v : '';
}
