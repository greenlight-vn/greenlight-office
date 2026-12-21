// Hiển thị các trang tách rời như Word (Bố cục In): chèn khoảng trống ảo (decoration, không nằm trong tài liệu)
// tại mỗi chỗ sang trang. Phần nền xám, đầu/chân trang lặp lại và viền nét đứt vẽ phủ lên trong editors.tsx.
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { EditorView } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';

/** Một chỗ chèn khoảng trống: vị trí trong tài liệu, chiều cao (px ở 100%), khối hay nằm trong dòng */
export interface GapSpot { pos: number; h: number; block: boolean; page: number; cell?: boolean; to?: number; pad?: number; vtop?: boolean }

export const pageGapsKey = new PluginKey<DecorationSet>('pageGaps');

/** Hàng có chiều cao cố định: khoảng đệm nằm trong ô sẽ "ăn" mất chiều cao hàng (hàng sang trang mới
 *  chỉ còn một dòng, kéo lại thì nhảy trang). Cộng khoảng đệm vào chiều cao hàng (tính lại mỗi khi tài liệu đổi). */
function withRowGaps(doc: PMNode, set: DecorationSet): DecorationSet {
  const rows = new Map<number, { end: number; h: number; gap: number }>();
  for (const d of set.find(undefined, undefined, (sp) => sp.gapH != null)) {
    try {
      const $p = doc.resolve(d.from), row = $p.parent;
      const rh = Number(row.attrs?.rowHeight) || 0;
      if (row.type.name !== 'tableRow' || !rh) continue;
      const start = $p.before(), cur = rows.get(start);
      rows.set(start, { end: start + row.nodeSize, h: rh, gap: Math.max(cur?.gap ?? 0, Number((d.spec as { gapH: number }).gapH) || 0) });
    } catch { /* vị trí không còn hợp lệ */ }
  }
  if (!rows.size) return set;
  return set.add(doc, Array.from(rows, ([s, r]) => Decoration.node(s, r.end, { class: 'pg-rowgap', style: `--pgrh:${r.h + r.gap}px` }, { rowGap: true })));
}

export const PageGaps = Extension.create({
  name: 'pageGaps',
  addProseMirrorPlugins() {
    return [new Plugin<DecorationSet>({
      key: pageGapsKey,
      state: {
        init: () => DecorationSet.empty,
        apply(tr, set) {
          const spots = tr.getMeta(pageGapsKey) as GapSpot[] | undefined;
          let base: DecorationSet;
          if (spots) {
            base = DecorationSet.create(tr.doc, spots.map((g, i) => g.vtop && g.to != null
              // Ô của hàng bị cắt qua trang: canh chữ lên trên (căn giữa/dưới làm chữ trượt vào lề khi chèn khoảng trống)
              ? Decoration.node(g.pos, g.to, { class: 'pg-vtop' })
              : g.cell && g.to != null
              // Ô bảng bắt đầu ở trang mới: thêm khoảng đệm trên cho cả ô
              ? Decoration.node(g.pos, g.to, { class: 'pg-cellgap', style: `--pgh:${g.h}px`, 'data-gi': String(i) }, { gapH: g.h })
              : Decoration.widget(g.pos, () => {
              const el = document.createElement(g.block ? 'div' : 'span');
              el.className = 'pg-gap';
              el.contentEditable = 'false';
              el.style.height = `${g.h}px`;
              el.dataset.page = String(g.page);
              el.dataset.gi = String(i);
              return el;
            }, { side: -1, ignoreSelection: true, key: `gap-${i}-${g.pos}-${Math.round(g.h)}-${g.block ? 1 : 0}` })));
          } else if (tr.docChanged) {
            base = set.map(tr.mapping, tr.doc);
            base = base.remove(base.find(undefined, undefined, (sp) => !!sp.rowGap));
          } else return set;
          return withRowGaps(tr.doc, base);
        },
      },
      props: { decorations: (state) => pageGapsKey.getState(state) },
    })];
  },
});

/** Vị trí đầu dòng đầu tiên (chữ hoặc ảnh cùng dòng với chữ, theo thứ tự trong tài liệu) nằm từ toạ độ màn hình yScreen
 *  trở xuống. Bỏ qua ảnh / hộp chữ nổi (chúng được dời riêng theo trang, xem shiftFloats trong editors.tsx). */
export function posAtLine(view: EditorView, el: HTMLElement, yScreen: number): number | null {
  const range = document.createRange();
  const topOf = (n: Text, i: number) => {
    range.setStart(n, i); range.setEnd(n, Math.min(i + 1, n.length));
    const rs = range.getClientRects();
    return rs.length ? rs[rs.length - 1].top : -Infinity;
  };
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: (n) => {
      if (n.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
      const e = n as HTMLElement;
      if (e.classList.contains('pg-gap') || e.classList.contains('gl-tframe') || e.classList.contains('iw-sp')) return NodeFilter.FILTER_REJECT;
      if (e.matches('[data-resize-container]')) return e.classList.contains('iw-fl') || e.classList.contains('iw-abs') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      return NodeFilter.FILTER_SKIP;
    },
  });
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === Node.ELEMENT_NODE) {
      // Ảnh cùng dòng: đặt trước cả khung ảnh (node view), không lọt vào trong khung có chiều cao cố định
      // (khoảng trống nằm trong khung thì không đẩy được ảnh xuống, các trang sau lệch theo)
      const box = n as HTMLElement;
      if (box.getBoundingClientRect().top < yScreen - 1) continue;
      try {
        const par = box.parentNode;
        return par ? view.posAtDOM(par, Array.prototype.indexOf.call(par.childNodes, box)) : view.posAtDOM(box, 0);
      } catch { return null; }
    }
    const t = n as Text;
    if (!t.length || topOf(t, t.length - 1) < yScreen - 1) continue;
    // Tìm nhị phân ký tự đầu tiên của dòng ở dưới yScreen
    let lo = 0, hi = t.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (topOf(t, mid) >= yScreen - 1) hi = mid; else lo = mid + 1; }
    try { return view.posAtDOM(t, lo); } catch { return null; }
  }
  return null;
}
