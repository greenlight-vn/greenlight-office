// Khoảng cách giữa hai đoạn theo quy tắc của Word: lấy số LỚN HƠN giữa "khoảng cách sau" của đoạn trên và
// "khoảng cách trước" của đoạn dưới, không cộng cả hai (đo trên bản Word của file mẫu: sau 6pt + trước 8pt = cách 8pt).
// Khoảng cách trước được vẽ bằng padding-top của đoạn, nên phần đã có sẵn nhờ khoảng cách sau của đoạn trên phải trừ
// đi: padding thực = max(0, trước − sau của đoạn trên). Mép trên của khung đoạn nhờ vậy cũng đúng là mốc Word dùng
// để đặt ảnh / hộp chữ neo theo đoạn (xem imgWrap.tsx).
// Phần trừ chỉ là hiển thị (decoration): thuộc tính spaceBefore vẫn giữ nguyên để lưu lại file đúng như bản gốc.
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';

export const paraSpaceKey = new PluginKey<DecorationSet>('paraSpace');

/** Khoảng cách sau mặc định của tiêu đề (pt) - khớp margin của h1..h3 trong App.css */
const HEADING_AFTER: Record<number, number> = { 1: 6, 2: 4, 3: 4 };

function build(doc: PMNode, docAfter: number): DecorationSet {
  const decos: Decoration[] = [];
  // Khoảng cách sau (pt) của đoạn liền trước trong cùng dòng chảy; 0 = đầu tài liệu / đầu ô bảng / sau bảng, ngắt trang
  let prev = 0;
  /** dflt: khoảng cách sau của đoạn không đặt riêng (trong ô bảng và mục danh sách là 0 - xem App.css) */
  const walk = (node: PMNode, start: number, dflt: number) => {
    node.forEach((child, off) => {
      const pos = start + off, name = child.type.name;
      if (child.isTextblock) {
        const before = Number(child.attrs.spaceBefore) || 0;
        if (before > 0 && prev > 0) {
          decos.push(Decoration.node(pos, pos + child.nodeSize, { class: 'sbe', style: `--sbe: ${Math.round(Math.max(0, before - prev) * 100) / 100}pt` }));
        }
        const after = child.attrs.spaceAfter;
        prev = after != null ? Number(after) || 0 : name === 'heading' ? HEADING_AFTER[child.attrs.level as number] ?? dflt : dflt;
      } else if (name === 'tableCell' || name === 'tableHeader' || name === 'textFrame') {
        // Ô bảng / hộp chữ: dòng chảy riêng. Hộp chữ nổi không chen vào khoảng cách của các đoạn quanh nó
        const outer = name === 'textFrame' ? prev : 0;
        prev = 0;
        walk(child, pos + 1, name === 'textFrame' ? docAfter : 0);
        prev = outer;
      } else if (child.isBlock && !child.isAtom && child.childCount) {
        walk(child, pos + 1, name === 'listItem' || name === 'taskItem' ? 0 : dflt);
        if (name === 'table') prev = 0;
      } else if (child.isBlock) prev = 0;
    });
  };
  walk(doc, 0, docAfter);
  return DecorationSet.create(doc, decos);
}

/** docAfter: khoảng cách sau mặc định của tài liệu (pt). Khi giá trị này đổi, gửi một transaction có meta paraSpaceKey. */
export const ParaSpace = Extension.create<{ docAfter: () => number }>({
  name: 'paraSpace',
  addOptions() { return { docAfter: () => 6 }; },
  addProseMirrorPlugins() {
    const docAfter = this.options.docAfter;
    return [new Plugin<DecorationSet>({
      key: paraSpaceKey,
      state: {
        init: (_, s) => build(s.doc, docAfter()),
        apply: (tr, old) => (tr.docChanged || tr.getMeta(paraSpaceKey) ? build(tr.doc, docAfter()) : old),
      },
      props: { decorations: (s) => paraSpaceKey.getState(s) },
    })];
  },
});
