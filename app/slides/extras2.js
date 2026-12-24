// Chữ nghệ thuật (WordArt) và tiện ích màu cho bảng của Trình chiếu.
import { say } from './lang.js';

const hex = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : '#153c36');
const mix = (c, to, k) => {
  const a = hex(c), n = (i) => parseInt(a.slice(i, i + 2), 16);
  const ch = (i) => Math.round(n(i) + (to - n(i)) * k).toString(16).padStart(2, '0');
  return '#' + ch(1) + ch(3) + ch(5);
};
/** Pha màu với trắng: k = phần màu gốc còn lại (0.14 = rất nhạt) */
export const tint = (c, k) => mix(c, 255, 1 - k);
const shade = (c, k) => mix(c, 0, k);

export const ARTS = [
  { id: 'outline', label: say('Chữ viền') },
  { id: 'shadow', label: say('Đổ bóng') },
  { id: 'gradient', label: say('Chuyển màu') },
  { id: 'neon', label: say('Phát sáng') },
  { id: 'block', label: say('Nổi khối') },
];

/** Áp kiểu chữ nghệ thuật `o.art` lên phần tử chứa chữ (xóa kiểu cũ trước) */
export function applyArt(node, o) {
  const st = node.style, c = hex(o.color), px = Math.max(1, (o.size || 40) / 40);
  st.textShadow = '';
  st.webkitTextStroke = '';
  st.webkitTextFillColor = '';
  st.backgroundImage = '';
  st.webkitBackgroundClip = '';
  st.backgroundClip = '';
  if (!o.art) return;
  if (node.tagName === 'SPAN') { st.color = c; st.fontWeight = 'bold'; st.fontSize = (o.size || 24) + 'px'; st.lineHeight = '1.1'; }
  if (o.art === 'outline') {
    st.webkitTextStroke = `${Math.max(1, px * 1.2).toFixed(1)}px ${c}`;
    st.webkitTextFillColor = 'transparent';
  } else if (o.art === 'shadow') {
    st.textShadow = `${(px * 2).toFixed(1)}px ${(px * 2.5).toFixed(1)}px ${(px * 3).toFixed(1)}px rgba(0,0,0,.4)`;
  } else if (o.art === 'gradient') {
    st.backgroundImage = `linear-gradient(180deg, ${tint(c, 0.55)}, ${c} 55%, ${shade(c, 0.35)})`;
    st.webkitBackgroundClip = 'text';
    st.backgroundClip = 'text';
    st.webkitTextFillColor = 'transparent';
  } else if (o.art === 'neon') {
    st.textShadow = `0 0 ${(px * 4).toFixed(1)}px ${c}, 0 0 ${(px * 10).toFixed(1)}px ${c}`;
    st.webkitTextFillColor = tint(c, 0.25);
  } else if (o.art === 'block') {
    const d = shade(c, 0.45), s = [];
    for (let i = 1; i <= 4; i++) s.push(`${(px * i * 0.8).toFixed(1)}px ${(px * i * 0.8).toFixed(1)}px 0 ${d}`);
    st.textShadow = s.join(', ') + `, ${(px * 5).toFixed(1)}px ${(px * 6).toFixed(1)}px ${(px * 6).toFixed(1)}px rgba(0,0,0,.3)`;
  }
}

/** Thuộc tính gần đúng của PptxGenJS cho chữ nghệ thuật (PowerPoint không có đủ mọi kiểu) */
export function artPptx(o) {
  const c = hex(o.color).slice(1);
  if (o.art === 'outline') return { outline: { color: c, size: 1.5 } };
  if (o.art === 'shadow') return { shadow: { type: 'outer', color: '000000', opacity: 0.4, blur: 4, offset: 3, angle: 50 } };
  if (o.art === 'neon') return { glow: { size: 8, opacity: 0.6, color: c } };
  if (o.art === 'block') return { shadow: { type: 'outer', color: shade(hex(o.color), 0.45).slice(1), opacity: 1, blur: 0, offset: 4, angle: 45 } };
  return {};
}
