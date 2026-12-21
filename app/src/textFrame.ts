// Hộp chữ nổi (Text Box của Word): khối chứa các đoạn văn, đặt theo toạ độ như ảnh nổi (imgWrap.tsx).
// Hộp đứng ngay trước đoạn neo của nó; vị trí ox/oy tính từ mép trái cột và mép trên đoạn neo.
import { Node, mergeAttributes } from '@tiptap/core';
import { wrapAttributes } from './imgWrap';

const num = (v: string | null) => (v == null || v === '' ? null : Number.isFinite(+v) ? +v : null);

export const TextFrame = Node.create({
  name: 'textFrame',
  group: 'block',
  content: 'block+',
  defining: true,
  isolating: true,
  addAttributes() {
    return {
      ...wrapAttributes,
      wrap: { default: 'square', parseHTML: (el: HTMLElement) => el.getAttribute('data-wrap') || 'square', renderHTML: (a: Record<string, unknown>) => ({ 'data-wrap': a.wrap }) },
      side: { default: 'none', parseHTML: (el: HTMLElement) => el.getAttribute('data-side') || 'none', renderHTML: (a: Record<string, unknown>) => ({ 'data-side': a.side }) },
      width: { default: 200, parseHTML: (el: HTMLElement) => num(el.getAttribute('data-w')) ?? 200, renderHTML: (a: Record<string, unknown>) => ({ 'data-w': a.width }) },
      height: { default: null, parseHTML: (el: HTMLElement) => num(el.getAttribute('data-h')), renderHTML: (a: Record<string, unknown>) => (a.height ? { 'data-h': a.height } : {}) },
      /** Tự giãn theo chữ (spAutoFit); không thì cắt phần chữ tràn như Word */
      autofit: { default: false, parseHTML: (el: HTMLElement) => el.hasAttribute('data-autofit'), renderHTML: (a: Record<string, unknown>) => (a.autofit ? { 'data-autofit': '' } : {}) },
      /** Lề trong "trên phải dưới trái" (px) */
      inset: { default: '4.8 9.6 4.8 9.6', parseHTML: (el: HTMLElement) => el.getAttribute('data-inset') || '4.8 9.6 4.8 9.6', renderHTML: (a: Record<string, unknown>) => ({ 'data-inset': a.inset }) },
      fill: { default: null, parseHTML: (el: HTMLElement) => el.getAttribute('data-fill'), renderHTML: (a: Record<string, unknown>) => (a.fill ? { 'data-fill': a.fill } : {}) },
      line: { default: null, parseHTML: (el: HTMLElement) => el.getAttribute('data-line'), renderHTML: (a: Record<string, unknown>) => (a.line ? { 'data-line': a.line } : {}) },
      /** Căn dọc chữ trong hộp: t / ctr / b */
      valign: { default: 't', parseHTML: (el: HTMLElement) => el.getAttribute('data-valign') || 't', renderHTML: (a: Record<string, unknown>) => (a.valign && a.valign !== 't' ? { 'data-valign': a.valign } : {}) },
    };
  },
  parseHTML() { return [{ tag: 'div[data-textframe]' }]; },
  renderHTML({ node, HTMLAttributes }) {
    return ['div', mergeAttributes({ 'data-textframe': '', class: 'gl-tframe', style: frameCss(node.attrs) }, HTMLAttributes), 0];
  },
  // Khung hiển thị riêng: vị trí (float, lề) do imgWrap đặt thẳng lên phần tử, không để trình soạn thảo vẽ lại mất
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('div');
      dom.className = 'gl-tframe';
      dom.dataset.textframe = '';
      let cur = node;
      const apply = (a: Record<string, unknown>) => {
        const box = frameBox(a);
        for (const [k, v] of Object.entries(box)) { if (dom.style.getPropertyValue(k) !== v) { if (v) dom.style.setProperty(k, v); else dom.style.removeProperty(k); } }
        for (const k of ['wrap', 'side']) dom.dataset[k] = String(a[k] ?? '');
      };
      apply(cur.attrs);
      return {
        dom, contentDOM: dom,
        update: (n) => { if (n.type !== cur.type) return false; cur = n; apply(n.attrs); return true; },
        ignoreMutation: (m) => m.type === 'attributes' && m.target === dom,
      };
    };
  },
});

/** Kích thước, lề trong, nền, viền của hộp chữ (thuộc tính CSS -> giá trị; trống = bỏ) */
function frameBox(a: Record<string, unknown>): Record<string, string> {
  const ins = String(a.inset ?? '').split(/\s+/).map(Number);
  const h = a.height ? `${+(a.height as number)}px` : '';
  // Word tính lề trong từ mép hình, đường viền không chiếm chỗ của chữ: trừ bề dày viền (1px) khỏi lề trong,
  // để bề rộng dòng chữ bằng đúng bản gốc (không thì chữ vừa khít bị rớt xuống dòng)
  const bw = a.line ? 1 : 0;
  return {
    width: `${+(a.width as number) || 200}px`,
    height: a.autofit ? '' : h, 'min-height': a.autofit ? h : '',
    padding: ins.length === 4 && ins.every(Number.isFinite) ? ins.map((v) => `${Math.max(0, Math.round((v - bw) * 100) / 100)}px`).join(' ') : '',
    background: a.fill ? String(a.fill) : '',
    border: a.line ? `1px solid ${a.line}` : '',
    display: a.valign === 'ctr' || a.valign === 'b' ? 'flex' : '',
    'flex-direction': a.valign === 'ctr' || a.valign === 'b' ? 'column' : '',
    'justify-content': a.valign === 'ctr' ? 'center' : a.valign === 'b' ? 'flex-end' : '',
  };
}
const frameCss = (a: Record<string, unknown>) => Object.entries(frameBox(a)).filter(([, v]) => v).map(([k, v]) => `${k}:${v}`).join(';');
