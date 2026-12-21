// Các lệnh Bố trí Bảng (Table Layout) như Word: chọn, kích thước ô, chia đều, tự khớp, tách bảng, tách ô…
import type { Editor } from '@tiptap/react';
import { CellSelection, TableMap, selectedRect, isInTable, mergeCells, splitCell } from '@tiptap/pm/tables';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { EditorState, Transaction } from '@tiptap/pm/state';

export const CM = 96 / 2.54;

type Rect = ReturnType<typeof selectedRect>;
function rect(editor: Editor): Rect | null {
  const s = editor.state;
  if (!isInTable(s)) return null;
  try { return selectedRect(s); } catch { return null; }
}
/** Tỉ lệ thu phóng hiện tại của trang soạn thảo */
function zoomOf(editor: Editor) {
  const pg = editor.view.dom.closest('.writer-page') as HTMLElement | null;
  return parseFloat(pg ? getComputedStyle(pg).getPropertyValue('--z') : '1') || 1;
}
/** Vị trí tuyệt đối của mọi ô (không trùng lặp) trong bảng */
function cellsOf(r: Rect) {
  const seen = new Set<number>();
  const out: { pos: number; node: PMNode; col: number; row: number }[] = [];
  for (let row = 0; row < r.map.height; row++) for (let col = 0; col < r.map.width; col++) {
    const rel = r.map.map[row * r.map.width + col];
    if (seen.has(rel)) continue;
    seen.add(rel);
    out.push({ pos: r.tableStart + rel, node: r.table.nodeAt(rel)!, col, row });
  }
  return out;
}
function run(editor: Editor, fn: (tr: Transaction, st: EditorState) => void) {
  const tr = editor.state.tr;
  fn(tr, editor.state);
  if (tr.docChanged || tr.selectionSet) editor.view.dispatch(tr);
  editor.view.focus();
}

/* ---------- Chọn ---------- */
export function selectPart(editor: Editor, what: 'cell' | 'col' | 'row' | 'table') {
  const r = rect(editor);
  if (!r) return;
  const at = (row: number, col: number) => editor.state.doc.resolve(r.tableStart + r.map.map[row * r.map.width + col]);
  const { top, left, bottom, right } = r;
  let sel: CellSelection;
  if (what === 'cell') sel = new CellSelection(at(top, left));
  else if (what === 'col') sel = CellSelection.colSelection(at(top, left), at(bottom - 1, right - 1));
  else if (what === 'row') sel = CellSelection.rowSelection(at(top, left), at(bottom - 1, right - 1));
  else sel = new CellSelection(at(0, 0), at(r.map.height - 1, r.map.width - 1));
  run(editor, (tr) => tr.setSelection(sel));
}

/* ---------- Đo kích thước hiện tại ---------- */
/** Độ rộng (px, ở 100%) của từng cột */
export function colWidths(editor: Editor): number[] {
  const r = rect(editor);
  if (!r) return [];
  const z = zoomOf(editor);
  const w: number[] = Array(r.map.width).fill(0);
  for (const c of cellsOf(r)) {
    const span = c.node.attrs.colspan ?? 1;
    const cw = c.node.attrs.colwidth as number[] | null;
    const dom = editor.view.nodeDOM(c.pos) as HTMLElement | null;
    const real = dom ? dom.getBoundingClientRect().width / z : 0;
    for (let k = 0; k < span; k++) {
      if (w[c.col + k]) continue;
      if (cw?.[k]) w[c.col + k] = cw[k];
      else if (span === 1 && real) w[c.col + k] = real;
    }
  }
  const known = w.filter(Boolean);
  const avg = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 100;
  return w.map((v) => Math.round(v || avg));
}
/** Chiều cao (px, ở 100%) của từng hàng */
export function rowHeights(editor: Editor): number[] {
  const r = rect(editor);
  if (!r) return [];
  const z = zoomOf(editor);
  const out: number[] = [];
  let p = r.tableStart;
  // Đo khi đã ẩn khoảng trống ngắt trang (không ghi khoảng trống vào chiều cao hàng)
  const pc = editor.view.dom.closest('.pg-content');
  pc?.classList.add('pg-measure');
  try {
    r.table.forEach((row) => {
      const dom = editor.view.nodeDOM(p) as HTMLElement | null;
      out.push(Math.round(dom ? dom.getBoundingClientRect().height / z : row.attrs.rowHeight || 24));
      p += row.nodeSize;
    });
  } finally { pc?.classList.remove('pg-measure'); }
  return out;
}
/** Kích thước của ô đang chọn (cm) để hiện ở ô nhập Chiều cao / Chiều rộng */
export function currentSize(editor: Editor) {
  const r = rect(editor);
  if (!r) return { h: 0, w: 0 };
  const ws = colWidths(editor), hs = rowHeights(editor);
  return { w: ws.slice(r.left, r.right).reduce((a, b) => a + b, 0) / (r.right - r.left) / CM, h: (hs[r.top] ?? 0) / CM };
}

/* ---------- Đặt kích thước ---------- */
function setAllWidths(editor: Editor, widths: number[] | null) {
  const r = rect(editor);
  if (!r) return;
  run(editor, (tr) => {
    for (const c of cellsOf(r)) {
      const span = c.node.attrs.colspan ?? 1;
      tr.setNodeMarkup(c.pos, undefined, { ...c.node.attrs, colwidth: widths ? widths.slice(c.col, c.col + span).map(Math.round) : null });
    }
  });
}
/** Chiều rộng cột (cm) cho các cột đang chọn */
export function setColWidth(editor: Editor, cm: number) {
  const r = rect(editor);
  if (!r || !(cm > 0)) return;
  const w = colWidths(editor);
  for (let c = r.left; c < r.right; c++) w[c] = cm * CM;
  setAllWidths(editor, w);
}
/** Chiều cao hàng (cm, tối thiểu) cho các hàng đang chọn */
export function setRowHeight(editor: Editor, cm: number | null) {
  const r = rect(editor);
  if (!r) return;
  run(editor, (tr) => {
    let p = r.tableStart, i = 0;
    r.table.forEach((row) => {
      if (i >= r.top && i < r.bottom) tr.setNodeMarkup(p, undefined, { ...row.attrs, rowHeight: cm ? Math.round(cm * CM) : null });
      p += row.nodeSize; i++;
    });
  });
}
/** Phân phối Cột: các cột đang chọn (hoặc cả bảng) rộng bằng nhau */
export function distributeCols(editor: Editor) {
  const r = rect(editor);
  if (!r) return;
  const w = colWidths(editor);
  const [a, b] = r.right - r.left > 1 ? [r.left, r.right] : [0, r.map.width];
  const avg = w.slice(a, b).reduce((s, v) => s + v, 0) / (b - a);
  for (let c = a; c < b; c++) w[c] = avg;
  setAllWidths(editor, w);
}
/** Phân phối Hàng: các hàng đang chọn (hoặc cả bảng) cao bằng nhau */
export function distributeRows(editor: Editor) {
  const r = rect(editor);
  if (!r) return;
  const h = rowHeights(editor);
  const [a, b] = r.bottom - r.top > 1 ? [r.top, r.bottom] : [0, r.map.height];
  const avg = Math.round(h.slice(a, b).reduce((s, v) => s + v, 0) / (b - a));
  run(editor, (tr) => {
    let p = r.tableStart, i = 0;
    r.table.forEach((row) => {
      if (i >= a && i < b) tr.setNodeMarkup(p, undefined, { ...row.attrs, rowHeight: avg });
      p += row.nodeSize; i++;
    });
  });
}
/** Tự Khớp: theo nội dung / theo cửa sổ (khổ giấy) / độ rộng cột cố định */
export function autoFit(editor: Editor, mode: 'contents' | 'window' | 'fixed') {
  if (mode === 'contents') return setAllWidths(editor, null);
  const w = colWidths(editor);
  if (mode === 'fixed') return setAllWidths(editor, w);
  const z = zoomOf(editor);
  const avail = editor.view.dom.getBoundingClientRect().width / z;
  const total = w.reduce((a, b) => a + b, 0) || 1;
  setAllWidths(editor, w.map((v) => (v * avail) / total));
}

/** Co giãn cả bảng (kéo góc như Word): sx theo chiều ngang, sy theo chiều dọc (null = giữ nguyên) */
export function scaleTable(editor: Editor, sx: number, sy: number | null) {
  const r = rect(editor);
  if (!r) return;
  const w = colWidths(editor).map((v) => Math.max(12, v * sx));
  const h = sy ? rowHeights(editor).map((v) => Math.max(8, Math.round(v * sy))) : null;
  run(editor, (tr) => {
    for (const c of cellsOf(r)) {
      const span = c.node.attrs.colspan ?? 1;
      tr.setNodeMarkup(c.pos, undefined, { ...c.node.attrs, colwidth: w.slice(c.col, c.col + span).map(Math.round) });
    }
    if (h) {
      let p = r.tableStart, i = 0;
      r.table.forEach((row) => { tr.setNodeMarkup(p, undefined, { ...row.attrs, rowHeight: h[i] }); p += row.nodeSize; i++; });
    }
  });
}

/* ---------- Thuộc tính ô ---------- */
function setCells(editor: Editor, attrs: (a: Record<string, unknown>) => Record<string, unknown>, all = false) {
  const r = rect(editor);
  if (!r) return;
  run(editor, (tr) => {
    for (const c of cellsOf(r)) {
      const span = c.node.attrs.colspan ?? 1, rs = c.node.attrs.rowspan ?? 1;
      const inSel = c.col < r.right && c.col + span > r.left && c.row < r.bottom && c.row + rs > r.top;
      if (all || inSel) tr.setNodeMarkup(c.pos, undefined, { ...c.node.attrs, ...attrs(c.node.attrs) });
    }
  });
}
/** Căn chữ trong ô: ngang (trái/giữa/phải) + dọc (trên/giữa/dưới) */
export function alignCell(editor: Editor, h: 'left' | 'center' | 'right', v: 'top' | 'middle' | 'bottom') {
  setCells(editor, () => ({ verticalAlign: v === 'top' ? null : v }));
  editor.chain().focus().setTextAlign(h).run();
}
export function cellAlignState(editor: Editor) {
  const n = editor.state.selection.$from;
  let va = 'top';
  for (let d = n.depth; d > 0; d--) {
    const node = n.node(d);
    if (node.type.name === 'tableCell' || node.type.name === 'tableHeader') { va = node.attrs.verticalAlign || 'top'; break; }
  }
  const ha = (['center', 'right', 'justify'] as const).find((a) => editor.isActive({ textAlign: a })) ?? 'left';
  return { h: ha === 'justify' ? 'left' : ha, v: va };
}
/** Hướng Văn bản: ngang → dọc từ trên xuống → dọc từ dưới lên */
export function cycleTextDirection(editor: Editor) {
  setCells(editor, (a) => ({ textDirection: !a.textDirection ? 'tbRl' : a.textDirection === 'tbRl' ? 'btLr' : null }));
}
/** Lề Ô (cm) cho cả bảng: trên, phải, dưới, trái */
export function setCellMargins(editor: Editor, m: [number, number, number, number], all = true) {
  const css = m.map((v) => `${Math.round(v * CM)}px`).join(' ');
  setCells(editor, () => ({ cellPadding: css }), all);
}
export function cellMarginsOf(editor: Editor): [number, number, number, number] {
  const $f = editor.state.selection.$from;
  for (let d = $f.depth; d > 0; d--) {
    const node = $f.node(d);
    if (node.type.name !== 'tableCell' && node.type.name !== 'tableHeader') continue;
    const s = (node.attrs.cellPadding as string) || /padding:\s*([^;]+)/.exec(node.attrs.cellStyle || '')?.[1] || '0px 7px 0px 7px';
    const p = s.trim().split(/\s+/).map((x) => (parseFloat(x) || 0) / CM);
    return [p[0], p[1] ?? p[0], p[2] ?? p[0], p[3] ?? p[1] ?? p[0]].map((v) => Math.round(v * 100) / 100) as [number, number, number, number];
  }
  return [0, 0.19, 0, 0.19];
}

/* ---------- Tách ---------- */
/** Tách Bảng: hàng chứa con trỏ trở xuống thành bảng mới, có đoạn trống ở giữa */
export function splitTable(editor: Editor) {
  const r = rect(editor);
  if (!r || r.top === 0) return false;
  run(editor, (tr, st) => {
    const rows: PMNode[] = [];
    r.table.forEach((row) => rows.push(row));
    const t1 = r.table.type.create(r.table.attrs, rows.slice(0, r.top));
    const t2 = r.table.type.create(r.table.attrs, rows.slice(r.top));
    const para = st.schema.nodes.paragraph.create();
    tr.replaceWith(r.tableStart - 1, r.tableStart - 1 + r.table.nodeSize, [t1, para, t2]);
  });
  return true;
}
/** Tách Ô: ô đang chọn thành `cols` cột × `rows` hàng (chỉ ô đó; các ô khác cùng hàng/cột được gộp lại như Word) */
export function splitCells(editor: Editor, cols: number, rows: number) {
  // Ô đã gộp: tách lại như cũ
  const cur = rect(editor);
  if (!cur) return;
  const cell = cur.table.nodeAt(cur.map.map[cur.top * cur.map.width + cur.left]);
  if (cell && ((cell.attrs.colspan ?? 1) > 1 || (cell.attrs.rowspan ?? 1) > 1) && cols <= 1 && rows <= 1) { splitCell(editor.state, editor.view.dispatch); return; }
  const { top, left } = cur;
  // Thêm cột
  for (let i = 1; i < cols; i++) editor.chain().addColumnAfter().run();
  if (cols > 1) mergeOthers(editor, top, left, cols, 'row', 1);
  for (let i = 1; i < rows; i++) editor.chain().addRowAfter().run();
  if (rows > 1) mergeOthers(editor, top, left, rows, 'col', cols);
  editor.view.focus();
}
/** Sau khi chèn thêm cột/hàng: gộp lại ở các hàng/cột khác để chỉ ô gốc bị chia */
function mergeOthers(editor: Editor, top: number, left: number, n: number, kind: 'row' | 'col', skip: number) {
  for (let guard = 0; guard < 500; guard++) {
    const r = rect(editor);
    if (!r) return;
    const { map } = r;
    let done = true;
    const lines = kind === 'row' ? map.height : map.width;
    for (let i = 0; i < lines; i++) {
      const base = kind === 'row' ? top : left;
      if (i >= base && i < base + skip) continue;
      const a = kind === 'row' ? map.map[i * map.width + left] : map.map[top * map.width + i];
      const b = kind === 'row' ? map.map[i * map.width + left + n - 1] : map.map[(top + n - 1) * map.width + i];
      if (a === b) continue;
      const doc = editor.state.doc;
      const sel = new CellSelection(doc.resolve(r.tableStart + a), doc.resolve(r.tableStart + b));
      editor.view.dispatch(editor.state.tr.setSelection(sel));
      mergeCells(editor.state, editor.view.dispatch);
      done = false;
      break;
    }
    if (done) break;
  }
  // Trả con trỏ về ô gốc
  const r = rect(editor);
  if (r) {
    const pos = r.tableStart + r.map.map[top * r.map.width + left];
    editor.view.dispatch(editor.state.tr.setSelection(new CellSelection(editor.state.doc.resolve(pos))));
  }
}
export { TableMap };

/* ---------- Viền ô (Borders) ---------- */
type Side = 'top' | 'bottom' | 'left' | 'right';
const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];
function parseStyle(s: string | null | undefined) {
  const m = new Map<string, string>();
  for (const d of (s || '').split(';')) { const i = d.indexOf(':'); if (i > 0) m.set(d.slice(0, i).trim().toLowerCase(), d.slice(i + 1).trim()); }
  return m;
}
const styleStr = (m: Map<string, string>) => [...m].map(([k, v]) => `${k}: ${v}`).join('; ');
/** Viền hiện tại của một cạnh (mặc định của bảng: 1px liền) */
function sideOf(node: PMNode, side: Side) {
  if (node.attrs.noBorder) return 'none';
  return parseStyle(node.attrs.cellStyle as string).get(`border-${side}`) ?? '1px solid #555';
}
/** Đặt viền cho các cạnh ô; giữ đồng bộ cạnh dùng chung với ô kề bên (bảng gộp viền) */
function setSides(tr: Transaction, tableStart: number, map: TableMap, edits: Map<number, Partial<Record<Side, string>>>) {
  const all = new Map(edits);
  const table = tr.doc.nodeAt(tableStart - 1)!;
  // Cạnh chung: ô kề bên cũng đổi cạnh đối diện
  for (const [rel, e] of edits) {
    const r = map.findCell(rel);
    const opp: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
    for (const side of Object.keys(e) as Side[]) {
      const cells: number[] = [];
      if (side === 'top' && r.top > 0) for (let c = r.left; c < r.right; c++) cells.push(map.map[(r.top - 1) * map.width + c]);
      if (side === 'bottom' && r.bottom < map.height) for (let c = r.left; c < r.right; c++) cells.push(map.map[r.bottom * map.width + c]);
      if (side === 'left' && r.left > 0) for (let w = r.top; w < r.bottom; w++) cells.push(map.map[w * map.width + r.left - 1]);
      if (side === 'right' && r.right < map.width) for (let w = r.top; w < r.bottom; w++) cells.push(map.map[w * map.width + r.right]);
      for (const n of new Set(cells)) if (!edits.has(n)) all.set(n, { ...(all.get(n) ?? {}), [opp[side]]: e[side] });
    }
  }
  for (const [rel, e] of all) {
    const node = table.nodeAt(rel);
    if (!node) continue;
    const css = parseStyle(node.attrs.cellStyle as string);
    if (node.attrs.noBorder) for (const s of SIDES) if (!css.has(`border-${s}`)) css.set(`border-${s}`, 'none');
    for (const s of Object.keys(e) as Side[]) css.set(`border-${s}`, e[s]!);
    const none = SIDES.every((s) => (css.get(`border-${s}`) ?? '') === 'none');
    tr.setNodeMarkup(tableStart + rel, undefined, { ...node.attrs, cellStyle: styleStr(css), noBorder: none });
  }
}

export type WBorder = 'bottom' | 'top' | 'left' | 'right' | 'none' | 'all' | 'outside' | 'thickOutside' | 'doubleBottom' | 'thickBottom'
  | 'topBottom' | 'topThickBottom' | 'topDoubleBottom' | 'inside' | 'insideH' | 'insideV';
/** Viền cho vùng ô đang chọn (như nút Viền của Word/Excel) */
export function applyBorders(editor: Editor, kind: WBorder, line: string, color: string) {
  const r = rect(editor);
  if (!r) return false;
  const thick = `3px solid ${color}`, dbl = `3px double ${color}`;
  const edits = new Map<number, Partial<Record<Side, string>>>();
  for (const c of cellsOf(r)) {
    const cr = r.map.findCell(c.pos - r.tableStart);
    if (cr.left >= r.right || cr.right <= r.left || cr.top >= r.bottom || cr.bottom <= r.top) continue;
    const o = { top: cr.top === r.top, bottom: cr.bottom === r.bottom, left: cr.left === r.left, right: cr.right === r.right };
    const e: Partial<Record<Side, string>> = {};
    const set = (s: Side, v: string) => { e[s] = v; };
    switch (kind) {
      case 'none': SIDES.forEach((s) => set(s, 'none')); break;
      case 'all': SIDES.forEach((s) => set(s, line)); break;
      case 'outside': case 'thickOutside': SIDES.forEach((s) => { if (o[s]) set(s, kind === 'outside' ? line : thick); }); break;
      case 'inside': SIDES.forEach((s) => { if (!o[s]) set(s, line); }); break;
      case 'insideH': if (!o.top) set('top', line); if (!o.bottom) set('bottom', line); break;
      case 'insideV': if (!o.left) set('left', line); if (!o.right) set('right', line); break;
      case 'top': case 'bottom': case 'left': case 'right': if (o[kind]) set(kind, line); break;
      case 'doubleBottom': if (o.bottom) set('bottom', dbl); break;
      case 'thickBottom': if (o.bottom) set('bottom', thick); break;
      case 'topBottom': if (o.top) set('top', line); if (o.bottom) set('bottom', line); break;
      case 'topThickBottom': if (o.top) set('top', line); if (o.bottom) set('bottom', thick); break;
      case 'topDoubleBottom': if (o.top) set('top', line); if (o.bottom) set('bottom', dbl); break;
    }
    if (Object.keys(e).length) edits.set(c.pos - r.tableStart, e);
  }
  run(editor, (tr) => setSides(tr, r.tableStart, r.map, edits));
  return true;
}

/** Bút vẽ viền: bấm gần một cạnh ô -> vẽ/xóa cạnh đó; bấm giữa ô (lưới) -> cả 4 cạnh */
export function drawBorderAt(editor: Editor, td: HTMLElement, x: number, y: number, mode: 'draw' | 'grid' | 'erase', line: string) {
  const view = editor.view;
  let pos: number;
  try { pos = view.posAtDOM(td, 0); } catch { return; }
  const $p = editor.state.doc.resolve(pos);
  let d = $p.depth;
  while (d > 0 && !['tableCell', 'tableHeader'].includes($p.node(d).type.name)) d--;
  if (d < 2) return;
  const cellPos = $p.before(d), tableStart = $p.start(d - 2), table = $p.node(d - 2);
  const map = TableMap.get(table);
  const b = td.getBoundingClientRect();
  const dist: Record<Side, number> = { top: y - b.top, bottom: b.bottom - y, left: x - b.left, right: b.right - x };
  const near = (Object.keys(dist) as Side[]).sort((a, c) => dist[a] - dist[c])[0];
  const v = mode === 'erase' ? 'none' : line;
  const e: Partial<Record<Side, string>> = {};
  if (mode === 'grid' || (mode === 'erase' && dist[near] > 8)) SIDES.forEach((s) => { e[s] = v; });
  else e[near] = v;
  const tr = editor.state.tr;
  setSides(tr, tableStart, map, new Map([[cellPos - tableStart, e]]));
  view.dispatch(tr);
}
export { sideOf };

/** Tô Bóng ô (Shading): màu nền cho các ô đang chọn; null = Không Màu. Bỏ cả màu nền cũ nằm trong kiểu ô từ file Word. */
export function shadeCells(editor: Editor, color: string | null) {
  setCells(editor, (a) => ({
    backgroundColor: color,
    cellStyle: typeof a.cellStyle === 'string' ? a.cellStyle.replace(/(^|;)\s*background(-color)?\s*:[^;]*/gi, '$1').replace(/^;+|;;+/g, '') || null : a.cellStyle,
  }));
}
