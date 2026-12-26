// Định dạng của dấu đoạn trong đoạn trống (phông, cỡ, đậm, nghiêng, gạch chân, màu), như Word: ô bảng hay dòng để trống của biểu mẫu
// vẫn nhớ phông, gõ vào là ra đúng phông đó. TipTap chỉ giữ định dạng trên chữ, nên đoạn trống đọc từ .docx phải giữ riêng ở đây;
// không có thì chữ gõ vào thành phông mặc định và bị lưu như vậy.
import { Extension } from '@tiptap/core';
import type { Mark, Schema } from '@tiptap/pm/model';
import { Plugin } from '@tiptap/pm/state';

export interface ParaMarkStyle { font?: string; size?: number; b?: 1; i?: 1; u?: 1; color?: string }

export function parseParaMark(v: unknown): ParaMarkStyle | null {
  if (typeof v !== 'string' || !v) return null;
  try { const o = JSON.parse(v) as ParaMarkStyle; return o && typeof o === 'object' ? o : null; } catch { return null; }
}

function toMarks(s: ParaMarkStyle, schema: Schema): Mark[] {
  const m = schema.marks, out: Mark[] = [];
  if (s.font || s.size || s.color) {
    out.push(m.textStyle.create({ ...(s.font ? { fontFamily: s.font } : {}), ...(s.size ? { fontSize: `${s.size}pt` } : {}), ...(s.color ? { color: s.color } : {}) }));
  }
  if (s.b) out.push(m.bold.create());
  if (s.i) out.push(m.italic.create());
  if (s.u) out.push(m.underline.create());
  return out;
}

export const ParaMark = Extension.create({
  name: 'paraMark',
  addGlobalAttributes() {
    return [{
      types: ['paragraph', 'heading'],
      attributes: {
        paraMark: {
          default: null,
          keepOnSplit: false,
          parseHTML: (el) => el.getAttribute('data-para-mark') || null,
          renderHTML: (a) => (a.paraMark ? { 'data-para-mark': a.paraMark } : {}),
        },
      },
    }];
  },
  addProseMirrorPlugins() {
    return [new Plugin({
      // Con trỏ vừa vào một đoạn trống: chữ sắp gõ lấy định dạng của dấu đoạn. storedMarks khác null: người dùng vừa tự chọn định dạng
      appendTransaction(_trs, old, state) {
        const { selection: sel } = state;
        if (!sel.empty || state.storedMarks || (old.selection.eq(sel) && old.doc.eq(state.doc) && !old.storedMarks)) return null;
        const p = sel.$from.parent;
        if (!p.isTextblock || p.content.size) return null;
        const s = parseParaMark(p.attrs.paraMark), marks = s && toMarks(s, state.schema);
        return marks?.length ? state.tr.setStoredMarks(marks) : null;
      },
    })];
  },
});
