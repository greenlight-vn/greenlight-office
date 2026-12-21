// Tay nắm góc dưới-phải của bảng (như Word): kéo để phóng to / thu nhỏ cả bảng.
import { Extension } from '@tiptap/core';
import type { Editor } from '@tiptap/react';
import { Plugin } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Table, TableView } from '@tiptap/extension-table';
import { TableMap } from '@tiptap/pm/tables';
import type { Transaction } from '@tiptap/pm/state';
import { TextSelection } from '@tiptap/pm/state';
import { scaleTable } from './tableOps';
import { t } from './i18n';

export const TableCornerHandle = Extension.create({
  name: 'tableCornerHandle',
  addProseMirrorPlugins() {
    const editor = this.editor as unknown as Editor;
    return [new Plugin({
      view: (view) => {
        const handle = document.createElement('div');
        handle.className = 'tbl-corner';
        handle.title = t('Drag to resize the table');
        handle.style.display = 'none';
        document.body.appendChild(handle);
        let table: HTMLTableElement | null = null;
        let dragging = false;
        const place = () => {
          if (!table || !table.isConnected || !view.dom.isConnected) { handle.style.display = 'none'; return; }
          const r = table.getBoundingClientRect();
          // Ẩn khi góc bảng bị cuộn ra ngoài vùng soạn thảo
          const cv = view.dom.closest('.writer-canvas')?.getBoundingClientRect();
          if (cv && (r.right > cv.right - 2 || r.bottom > cv.bottom - 2 || r.right < cv.left || r.bottom < cv.top)) { handle.style.display = 'none'; return; }
          handle.style.display = 'block';
          handle.style.left = `${r.right - 3}px`;
          handle.style.top = `${r.bottom - 3}px`;
        };
        const onMove = (e: MouseEvent) => {
          if (dragging || !view.editable) return;
          const t = e.target as HTMLElement;
          if (t === handle) return;
          const tb = view.dom.contains(t) ? (t.closest('table') as HTMLTableElement | null) : null;
          if (tb) { table = tb; place(); return; }
          if (table) {
            const r = table.getBoundingClientRect();
            const near = e.clientX >= r.left - 12 && e.clientX <= r.right + 16 && e.clientY >= r.top - 12 && e.clientY <= r.bottom + 16;
            if (!near) { table = null; handle.style.display = 'none'; }
          }
        };
        const onScroll = () => { if (!dragging) place(); };
        const onDown = (e: MouseEvent) => {
          if (!table || e.button !== 0) return;
          e.preventDefault(); e.stopPropagation();
          const cell = table.querySelector('td, th');
          if (!cell) return;
          // Đặt con trỏ vào ô đầu để các lệnh bảng biết bảng nào
          const pos = view.posAtDOM(cell, 0);
          view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(pos))));
          dragging = true;
          const r0 = table.getBoundingClientRect();
          const x0 = e.clientX, y0 = e.clientY;
          const box = document.createElement('div');
          box.className = 'tbl-resize-box';
          Object.assign(box.style, { left: `${r0.left}px`, top: `${r0.top}px`, width: `${r0.width}px`, height: `${r0.height}px` });
          document.body.appendChild(box);
          const cover = dragCover('nwse-resize');
          let w = r0.width, h = r0.height;
          const mv = (ev: MouseEvent) => {
            w = Math.max(40, r0.width + ev.clientX - x0);
            h = Math.max(16, r0.height + ev.clientY - y0);
            if (ev.shiftKey) h = (r0.height * w) / r0.width;
            box.style.width = `${w}px`; box.style.height = `${h}px`;
            handle.style.left = `${r0.left + w - 3}px`; handle.style.top = `${r0.top + h - 3}px`;
          };
          const up = () => {
            document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up);
            box.remove(); cover.remove(); dragging = false;
            const sx = w / r0.width, sy = h / r0.height;
            if (Math.abs(sx - 1) > 0.005 || Math.abs(sy - 1) > 0.02) scaleTable(editor, sx, Math.abs(sy - 1) > 0.02 ? sy : null);
            requestAnimationFrame(place);
          };
          document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
        };
        handle.addEventListener('mousedown', onDown);
        document.addEventListener('mousemove', onMove);
        window.addEventListener('scroll', onScroll, true);
        window.addEventListener('resize', onScroll);
        return {
          update: () => { if (!dragging) requestAnimationFrame(place); },
          destroy: () => {
            handle.remove();
            document.removeEventListener('mousemove', onMove);
            window.removeEventListener('scroll', onScroll, true);
            window.removeEventListener('resize', onScroll);
          },
        };
      },
    })];
  },
});

/** Kéo đường kẻ ngang giữa hai hàng để đổi chiều cao hàng (như Word). */
export const TableRowResize = Extension.create({
  name: 'tableRowResize',
  addProseMirrorPlugins() {
    return [new Plugin({
      view: (view) => {
        const ZONE = 4; // px quanh đường kẻ dưới của hàng
        let armed: HTMLTableRowElement | null = null;
        let dragging = false;
        // Dải bắt chuột (nằm ngoài vùng soạn thảo) đặt đè lên đường kẻ dưới của hàng, mang con trỏ kéo.
        // Không đổi class/cursor trên trang soạn thảo: cursor là thuộc tính kế thừa, đổi ở thẻ gốc bắt trình duyệt
        // tính lại kiểu cả tài liệu (đơ cả giây với file vài trăm trang); gắn class lên hàng thì ProseMirror tự xoá.
        const zone = document.createElement('div');
        zone.className = 'row-resize-zone';
        document.body.appendChild(zone);
        const setArmed = (tr: HTMLTableRowElement | null) => {
          armed = tr;
          if (!tr) { zone.style.display = 'none'; return; }
          const r = tr.getBoundingClientRect(), tb = tr.closest('table')!.getBoundingClientRect();
          Object.assign(zone.style, { display: 'block', left: `${tb.left}px`, width: `${tb.width}px`, top: `${r.bottom - ZONE}px`, height: `${ZONE * 2}px` });
        };
        /** Hàng có đường kẻ dưới nằm sát con trỏ. */
        const rowAt = (e: MouseEvent): HTMLTableRowElement | null => {
          const el = e.target as HTMLElement;
          if (!view.dom.contains(el) || view.dom.classList.contains('resize-cursor')) return null;
          const cell = el.closest('td, th') as HTMLElement | null;
          if (!cell) return null;
          const tr = cell.parentElement as HTMLTableRowElement;
          const r = cell.getBoundingClientRect();
          if (Math.abs(e.clientY - r.bottom) <= ZONE) return tr;
          // Sát đường kẻ trên = đường kẻ dưới của hàng phía trên
          if (Math.abs(e.clientY - r.top) <= ZONE && tr.previousElementSibling) return tr.previousElementSibling as HTMLTableRowElement;
          return null;
        };
        const onMove = (e: MouseEvent) => {
          if (dragging || !view.editable) return;
          const tr = rowAt(e);
          if (tr !== armed) setArmed(tr);
        };
        const onDown = (e: MouseEvent) => {
          if (!armed || e.button !== 0 || !view.editable) return;
          const tr = armed;
          const cell = tr.querySelector('td, th');
          if (!cell) return;
          e.preventDefault(); e.stopPropagation();
          dragging = true;
          const rect = tr.getBoundingClientRect();
          const z = tr.offsetHeight ? rect.height / tr.offsetHeight : 1; // trang đang phóng to/thu nhỏ
          const tb = tr.closest('table')!.getBoundingClientRect();
          const line = document.createElement('div');
          line.className = 'row-resize-line';
          Object.assign(line.style, { left: `${tb.left}px`, width: `${tb.width}px`, top: `${rect.bottom}px` });
          document.body.appendChild(line);
          const cover = dragCover('row-resize');
          const y0 = e.clientY;
          let h = rect.height;
          const mv = (ev: MouseEvent) => {
            h = Math.max(8 * z, rect.height + ev.clientY - y0);
            line.style.transform = `translateY(${rect.top + h - rect.bottom}px)`; // lớp riêng: không vẽ lại cả tài liệu
          };
          const up = () => {
            document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up);
            line.remove(); cover.remove();
            dragging = false; setArmed(null);
            if (Math.abs(h - rect.height) < 1) return;
            // Tìm nút hàng trong tài liệu rồi ghi chiều cao mới (px ở tỉ lệ 100%)
            const $p = view.state.doc.resolve(view.posAtDOM(cell, 0));
            for (let d = $p.depth; d > 0; d--) {
              const n = $p.node(d);
              if (n.type.name !== 'tableRow') continue;
              // Bỏ phần khoảng trống ngắt trang đang nằm trong hàng (nếu có)
              // Chỉ đo khoảng trống trong chính hàng này (ô có khoảng trống cao nhất). Không bật đo cho cả tài liệu:
              // tài liệu hàng trăm trang phải dàn lại toàn bộ, nhả chuột đơ cả giây.
              const trEl = cell.closest('tr') as HTMLElement | null;
              let extra = 0;
              if (trEl) for (const c of Array.from(trEl.children)) {
                let g = 0;
                c.querySelectorAll<HTMLElement>('[data-gi]').forEach((x) => { g += x.getBoundingClientRect().height; });
                extra = Math.max(extra, g);
              }
              view.dispatch(view.state.tr.setNodeMarkup($p.before(d), undefined, { ...n.attrs, rowHeight: Math.max(8, Math.round((h - Math.max(0, extra)) / z)) }));
              break;
            }
            view.focus();
          };
          document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
        };
        view.dom.addEventListener('mousemove', onMove);
        zone.addEventListener('mousedown', onDown);
        zone.addEventListener('mouseleave', (e) => { if (!dragging && e.relatedTarget !== zone) setArmed(null); });
        const onScroll = () => { if (!dragging && armed) setArmed(null); };
        window.addEventListener('scroll', onScroll, true);
        // Kéo độ rộng cột (của prosemirror-tables) kiểu Word: lúc kéo chỉ hiện đường kẻ chỉ dẫn, nhả chuột mới đổi độ
        // rộng (thư viện tự tính từ vị trí nhả chuột). Đổi độ rộng theo từng bước kéo làm cả tài liệu phía sau dàn
        // và vẽ lại mỗi lần, file vài trăm trang giật thấy rõ.
        const onColDown = (e: MouseEvent) => {
          if (e.button !== 0 || !view.dom.classList.contains('resize-cursor')) return;
          // Tìm bảng theo vị trí chuột (ProseMirror có thể đã vẽ lại ô, e.target không còn trong trang)
          const tb = ((e.target as HTMLElement).isConnected ? (e.target as HTMLElement) : document.elementFromPoint(e.clientX, e.clientY))
            ?.closest('table')?.getBoundingClientRect();
          const cover = dragCover('col-resize');
          const line = document.createElement('div');
          line.className = 'col-resize-line';
          const cvEl = view.dom.closest('.writer-canvas'), cv = cvEl?.getBoundingClientRect();
          const ruler = cvEl?.querySelector('.ruler-h-wrap')?.getBoundingClientRect();
          const top = Math.max(cv?.top ?? 0, ruler?.bottom ?? 0, tb?.top ?? e.clientY - 100), bot = Math.min(cv?.bottom ?? window.innerHeight, tb?.bottom ?? e.clientY + 100);
          Object.assign(line.style, { top: `${top}px`, height: `${bot - top}px`, left: `${e.clientX}px` });
          document.body.appendChild(line);
          const mv = (ev: MouseEvent) => {
            if (!ev.buttons) return; // đã nhả chuột ngoài cửa sổ: để thư viện tự kết thúc
            ev.stopImmediatePropagation();
            line.style.transform = `translateX(${ev.clientX - e.clientX}px)`; // lớp riêng: không vẽ lại cả tài liệu
          };
          const fin = () => {
            cover.remove(); line.remove();
            window.removeEventListener('mousemove', mv, true); window.removeEventListener('mouseup', fin, true);
          };
          window.addEventListener('mousemove', mv, true);
          window.addEventListener('mouseup', fin, true);
        };
        view.dom.addEventListener('mousedown', onColDown);
        const leave = (e: MouseEvent) => { if (!dragging && e.relatedTarget !== zone) setArmed(null); };
        view.dom.addEventListener('mouseleave', leave);
        return {
          destroy: () => {
            view.dom.removeEventListener('mousemove', onMove);
            zone.remove(); window.removeEventListener('scroll', onScroll, true);
            view.dom.removeEventListener('mousedown', onColDown);
            view.dom.removeEventListener('mouseleave', leave);
          },
        };
      },
    })];
  },
});

/** Lớp phủ trong suốt toàn màn hình giữ dạng con trỏ khi kéo (thay cho `body.x *`: đổi class ở body
 *  làm trình duyệt tính lại kiểu cho mọi phần tử của tài liệu). */
export function dragCover(cursor: string): HTMLDivElement {
  const d = document.createElement('div');
  d.className = 'drag-cover';
  d.style.cursor = cursor;
  document.body.appendChild(d);
  return d;
}

/** Bảng có thụt lề (như Word: kéo mép trái bảng, giá trị âm = lấn ra lề trái). */
class IndentTableView extends TableView {
  constructor(node: PMNode, cellMinWidth: number, view: EditorView, attrs?: Record<string, unknown>) {
    super(node, cellMinWidth, view, attrs);
    this.applyIndent(node);
  }
  applyIndent(node: PMNode) {
    const ind = Number(node.attrs.indent) || 0;
    this.dom.style.marginLeft = ind ? `${ind}px` : '';
  }
  update(node: PMNode) {
    if (!super.update(node)) return false;
    this.applyIndent(node);
    return true;
  }
}

export const IndentTable = Table.extend({
  // HTML (in, xuất, chép): thêm margin-left vào bảng; bảng không cố định độ rộng thì giãn theo phần thụt lề
  renderHTML(props) {
    const out = this.parent!(props) as unknown as unknown[];
    const ind = Number(props.node.attrs.indent) || 0;
    if (!ind) return out as never;
    const tbl = (out[0] === 'div' ? out[2] : out) as unknown[];
    const a = { ...(tbl[1] as Record<string, string>) };
    const st = a.style || '';
    a.style = `${/^\s*width:/.test(st) ? st : `${st}; width: calc(100% - ${ind}px)`}; margin-left: ${ind}px`;
    tbl[1] = a;
    return out as never;
  },
  addAttributes() {
    return {
      ...this.parent?.(),
      indent: {
        default: 0,
        parseHTML: (el: HTMLElement) => Number(el.getAttribute('data-indent')) || 0,
        renderHTML: (a: Record<string, unknown>) => (a.indent ? { 'data-indent': a.indent } : {}),
      },
    };
  },
}).configure({ resizable: true, handleWidth: 6, View: IndentTableView as unknown as typeof TableView });

/** Kéo mép trái bảng (như Word): mép phải giữ nguyên, bảng lấn sang trái / thu vào, cột đầu rộng/hẹp theo. */
export const TableLeftEdge = Extension.create({
  name: 'tableLeftEdge',
  addProseMirrorPlugins() {
    return [new Plugin({
      view: (view) => {
        const ZONE = 4;
        const zone = document.createElement('div');
        zone.className = 'tbl-left-zone';
        zone.title = t('Drag to move the table\'s left edge');
        document.body.appendChild(zone);
        // Tay nắm di chuyển (góc trên-trái, như Word): kéo cả bảng sang trái/phải tuỳ ý, kể cả ra ngoài lề
        const mover = document.createElement('div');
        mover.className = 'tbl-move';
        mover.title = t('Drag to move the table left or right');
        mover.innerHTML = '<svg viewBox="0 0 12 12" width="11" height="11"><path d="M6 1v10M1 6h10M6 1 4.5 2.5M6 1l1.5 1.5M6 11l-1.5-1.5M6 11l1.5-1.5M1 6l1.5-1.5M1 6l1.5 1.5M11 6 9.5 4.5M11 6 9.5 7.5" stroke="#333" stroke-width="1" fill="none"/></svg>';
        document.body.appendChild(mover);
        let moverTable: HTMLTableElement | null = null;
        let dragging = false;
        const placeMover = () => {
          if (!moverTable || !moverTable.isConnected) { mover.style.display = 'none'; return; }
          const r = moverTable.getBoundingClientRect();
          const cv = view.dom.closest('.writer-canvas')?.getBoundingClientRect();
          if (cv && (r.top - 14 < cv.top || r.top > cv.bottom)) { mover.style.display = 'none'; return; }
          Object.assign(mover.style, { display: 'flex', left: `${r.left - 15}px`, top: `${r.top - 15}px` });
        };
        const onDocMove = (e: MouseEvent) => {
          if (dragging || !view.editable || e.target === mover) return;
          const el = e.target as HTMLElement;
          const tb = view.dom.contains(el) ? (el.closest('table') as HTMLTableElement | null) : null;
          if (tb) { moverTable = tb; placeMover(); return; }
          if (moverTable) {
            const r = moverTable.getBoundingClientRect();
            if (!(e.clientX >= r.left - 20 && e.clientX <= r.right && e.clientY >= r.top - 20 && e.clientY <= r.bottom)) { moverTable = null; mover.style.display = 'none'; }
          }
        };
        document.addEventListener('mousemove', onDocMove);
        mover.addEventListener('mousedown', (e) => {
          const tb = moverTable;
          if (!tb || e.button !== 0) return;
          e.preventDefault(); e.stopPropagation();
          const r = tb.getBoundingClientRect(), z = tb.offsetWidth ? r.width / tb.offsetWidth : 1;
          const page = view.dom.closest('.writer-page')?.getBoundingClientRect();
          dragging = true;
          const cover = dragCover('move');
          const box = document.createElement('div');
          box.className = 'tbl-resize-box tbl-move-box';
          Object.assign(box.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
          document.body.appendChild(box);
          // Chỉ giới hạn trong mép tờ giấy (không theo lề/thước)
          const lo = page ? page.left + 2 - r.left : -Infinity, hi = page ? page.right - 2 - r.right : Infinity;
          const x0 = e.clientX;
          let dxs = 0;
          const mv = (ev: MouseEvent) => {
            dxs = Math.max(lo, Math.min(hi, ev.clientX - x0));
            box.style.transform = `translateX(${dxs}px)`;
            mover.style.transform = `translateX(${dxs}px)`;
          };
          const up = () => {
            document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up);
            box.remove(); cover.remove(); dragging = false; mover.style.transform = '';
            const dx = Math.round(dxs / z);
            if (!dx) { placeMover(); return; }
            const cell = tb.querySelector('td, th') as HTMLElement | null;
            if (!cell) return;
            const $p = view.state.doc.resolve(view.posAtDOM(cell, 0));
            for (let d = $p.depth; d > 0; d--) {
              const n = $p.node(d);
              if (n.type.name !== 'table') continue;
              const tpos = $p.before(d);
              const trx = view.state.tr;
              // Bảng đang co giãn theo bề rộng trang: chốt độ rộng cột hiện tại để di chuyển không làm bảng co/giãn
              fixColumnWidths(trx, n, tpos, tb, z);
              const cur = trx.doc.nodeAt(tpos)!;
              trx.setNodeMarkup(tpos, undefined, { ...cur.attrs, indent: (Number(cur.attrs.indent) || 0) + dx });
              view.dispatch(trx);
              break;
            }
            requestAnimationFrame(placeMover);
          };
          document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
        });
        let table: HTMLTableElement | null = null;
        const hide = () => { table = null; zone.style.display = 'none'; };
        const onMove = (e: MouseEvent) => {
          if (dragging || !view.editable) return;
          const el = e.target as HTMLElement;
          const tb = view.dom.contains(el) ? (el.closest('table') as HTMLTableElement | null) : null;
          if (!tb) { if (e.target !== zone) hide(); return; }
          const r = tb.getBoundingClientRect();
          if (Math.abs(e.clientX - r.left) > ZONE) { hide(); return; }
          table = tb;
          Object.assign(zone.style, { display: 'block', left: `${r.left - ZONE}px`, top: `${r.top}px`, width: `${ZONE * 2}px`, height: `${r.height}px` });
        };
        const onDown = (e: MouseEvent) => {
          if (!table || e.button !== 0) return;
          e.preventDefault(); e.stopPropagation();
          const tb = table, r = tb.getBoundingClientRect();
          const z = tb.offsetWidth ? r.width / tb.offsetWidth : 1;
          const page = view.dom.closest('.writer-page')?.getBoundingClientRect();
          dragging = true;
          const cover = dragCover('col-resize');
          const line = document.createElement('div');
          line.className = 'col-resize-line';
          Object.assign(line.style, { top: `${r.top}px`, height: `${r.height}px`, left: `${r.left}px` });
          document.body.appendChild(line);
          // Mép trái mới: không ra khỏi mép giấy, chừa cột đầu tối thiểu 20px
          const firstCell = tb.querySelector('tr > td, tr > th') as HTMLElement | null;
          const firstW = firstCell?.getBoundingClientRect().width ?? r.width;
          const lo = (page?.left ?? -Infinity) + 2, hi = r.left + Math.max(0, firstW - 20 * z);
          let x = r.left;
          const mv = (ev: MouseEvent) => { x = Math.max(lo, Math.min(hi, ev.clientX)); line.style.transform = `translateX(${x - r.left}px)`; };
          const up = () => {
            document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up);
            line.remove(); cover.remove(); dragging = false; hide();
            const dx = Math.round((x - r.left) / z); // px ở tỉ lệ 100%, âm = sang trái
            if (!dx || !firstCell) return;
            const $p = view.state.doc.resolve(view.posAtDOM(firstCell, 0));
            for (let d = $p.depth; d > 0; d--) {
              const n = $p.node(d);
              if (n.type.name !== 'table') continue;
              const tpos = $p.before(d);
              const tr = view.state.tr.setNodeMarkup(tpos, undefined, { ...n.attrs, indent: (Number(n.attrs.indent) || 0) + dx });
              // Bảng có độ rộng cột cố định: cột đầu đổi theo để mép phải đứng yên
              // (bảng 100% bề rộng thì tự giãn theo phần thụt lề)
              const fixed = n.firstChild?.content.content.every((c) => (c.attrs.colwidth as number[] | null)?.every(Boolean)) ?? false;
              if (fixed) {
                n.forEach((row, rOff) => {
                  const cell = row.firstChild;
                  const cw = cell?.attrs.colwidth as number[] | null;
                  if (!cell || !cw?.[0]) return;
                  const pos = tpos + 1 + rOff + 1;
                  tr.setNodeMarkup(pos, undefined, { ...cell.attrs, colwidth: [Math.max(20, cw[0] - dx), ...cw.slice(1)] });
                });
              }
              view.dispatch(tr);
              break;
            }
            view.focus();
          };
          document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
        };
        zone.addEventListener('mousedown', onDown);
        zone.addEventListener('mouseleave', () => { if (!dragging) hide(); });
        view.dom.addEventListener('mousemove', onMove);
        const onScroll = () => { if (!dragging) { hide(); placeMover(); } };
        window.addEventListener('scroll', onScroll, true);
        return {
          destroy: () => {
            zone.remove(); mover.remove(); document.removeEventListener('mousemove', onDocMove);
            view.dom.removeEventListener('mousemove', onMove);
            window.removeEventListener('scroll', onScroll, true);
          },
        };
      },
    })];
  },
});

/** Đặt độ rộng cố định cho mọi cột theo độ rộng đang hiển thị (px ở tỉ lệ 100%), nếu bảng chưa cố định. */
function fixColumnWidths(tr: Transaction, table: PMNode, tpos: number, dom: HTMLTableElement, z: number) {
  const map = TableMap.get(table);
  const fixed = table.firstChild?.content.content.every((c) => (c.attrs.colwidth as number[] | null)?.every(Boolean)) ?? false;
  if (fixed) return;
  // Độ rộng từng cột: lấy từ ô chỉ chiếm 1 cột; không có thì chia đều
  const grid: number[] = Array(map.width).fill(0);
  const tds = Array.from(dom.querySelectorAll(':scope > tbody > tr > td, :scope > tbody > tr > th')) as HTMLElement[];
  // Đo theo DOM: duyệt ô theo thứ tự tài liệu (trùng thứ tự DOM)
  let di = 0;
  const cells: number[] = [];
  table.descendants((n, pos) => { if (n.type.spec.tableRole === 'cell' || n.type.spec.tableRole === 'header_cell') { cells.push(pos); } return n.type.spec.tableRole !== 'cell' && n.type.spec.tableRole !== 'header_cell'; });
  cells.forEach((pos) => {
    const el = tds[di++];
    const rect = map.findCell(pos);
    if (el && rect.right - rect.left === 1 && !grid[rect.left]) grid[rect.left] = el.getBoundingClientRect().width / z;
  });
  const total = dom.getBoundingClientRect().width / z, known = grid.reduce((a, b) => a + b, 0), miss = grid.filter((g) => !g).length;
  const fill = miss ? Math.max(20, (total - known) / miss) : 0;
  const g = grid.map((w) => Math.round(w || fill));
  cells.forEach((pos) => {
    const rect = map.findCell(pos), node = table.nodeAt(pos)!;
    tr.setNodeMarkup(tpos + 1 + pos, undefined, { ...node.attrs, colwidth: g.slice(rect.left, rect.right) });
  });
}
