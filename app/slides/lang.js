// Ngôn ngữ giao diện của trình soạn Trình chiếu. Khóa là câu tiếng Việt viết ngay trong mã; bảng EN (en.js) chứa bản dịch tiếng Anh.
// Thêm chữ mới lên giao diện: viết say('Câu tiếng Việt') rồi thêm câu đó vào en.js (app/test/slides-lang.mjs báo câu còn thiếu).
// Nhãn đưa cho button() và iconButton() thì để nguyên tiếng Việt, vì nhãn còn dùng để tìm biểu tượng; hai hàm đó tự dịch.
import { lang as appLang } from '../src/lang.ts';
import { EN } from './en.js';

// App nói rõ ngôn ngữ trên địa chỉ khung (?lang=); không có thì theo lựa chọn đã lưu của app
const asked = typeof location === 'undefined' ? '' : new URLSearchParams(location.search).get('lang');
export const lang = asked === 'vi' || asked === 'en' ? asked : appLang;

/** Dịch; {x} trong câu được thay bằng vars.x */
export function say(vi, vars) {
  const s = lang === 'vi' ? vi : EN[vi] ?? vi;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (Object.hasOwn(vars, k) ? String(vars[k]) : m)) : s;
}

/** Dịch phần chữ viết sẵn trong index.html, gọi một lần lúc mở */
export function sayStatic(root) {
  document.documentElement.lang = lang;
  if (lang === 'vi') return;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode()); ) {
    const s = n.data.trim();
    if (s && Object.hasOwn(EN, s)) n.data = n.data.replace(s, () => EN[s]);
  }
  for (const n of root.querySelectorAll('[title],[placeholder],[aria-label]')) {
    for (const a of ['title', 'placeholder', 'aria-label']) if (n.hasAttribute(a)) n.setAttribute(a, say(n.getAttribute(a)));
  }
}
