// Vá hiệu năng cho chỉ mục phụ thuộc công thức của Univer (RTree trong @univerjs/core 1.6.x).
//
// Khi sửa một ô, Univer gỡ rồi thêm lại vị trí tham chiếu của từng công thức bị ảnh hưởng. Bản gốc gỡ từng mục
// bằng cách tìm mọi mục giao với vùng tham chiếu rồi so mã: tệp có hàng chục nghìn công thức cùng tham chiếu một cột
// (SUMIFS(SL_Data, ...), INDEX/MATCH theo tên vùng) thành O(n²) — tệp "Quản lý vật tư" mất hơn 3 phút để tính lại
// sau một lần sửa ô. Bản vá:
// - giữ bảng tra mã công thức -> các mục trong cây, gỡ mục bằng cách đánh dấu "đã xóa" (bỏ qua khi tìm),
//   dọn cây khi số mục đã xóa nhiều;
// - giữ bảng tra mã -> các ô đơn trong bộ đệm ô, để gỡ theo vùng không phải duyệt từng ô của vùng.
// Chỉ vá khi RTree có đúng các hàm đã biết; bản Univer khác thì để nguyên.
import { RTree } from '@univerjs/presets';

type Item = { minX: number; minY: number; maxX: number; maxY: number; id: string | number };
type Tree = {
  insert(item: Item): Tree; load(items: Item[]): Tree; clear(): Tree; remove(item: Item, eq?: unknown): Tree;
  search(b: Omit<Item, 'id'>): Item[]; all(): Item[]; collides(b: Omit<Item, 'id'>): boolean; toJSON(): unknown;
};
type Range = { startRow: number; endRow: number; startColumn: number; endColumn: number };
type Search = { unitId: string; sheetId: string; range: Range; id: string | number };
type Internals = {
  _tree: Map<string, Map<string, Tree>>;
  _oneCellCache: Map<string, Map<string, Map<number, Map<number, Set<string | number>>>>>;
  getTree(u: string, s: string): Tree;
  toJSON(): unknown;
  fromJSON(d: unknown): void;
  clear(): void;
  removeById(u: string, s?: string): void;
  _insertOneCellCache(u: string, s: string, r: number, c: number, id: string | number): void;
  _removeOneCellCache(u: string, s: string, r: number, c: number, id: string | number): void;
  _removeCellCacheByRange(search: Search): void;
  _removeRTreeItem(search: Search): void;
  remove(search: Search): void;
  bulkRemove(list: Search[]): void;
};

const IDX = Symbol('glIdx');
type Index = { byId: Map<string | number, Set<Item>>; dead: Set<Item>; n: number };
type Wrapped = Tree & { [IDX]?: Index };

function wrapTree(tree: Wrapped): Wrapped {
  if (tree[IDX]) return tree;
  const ix: Index = { byId: new Map(), dead: new Set(), n: 0 };
  const add = (it: Item) => { let s = ix.byId.get(it.id); if (!s) ix.byId.set(it.id, (s = new Set())); if (!s.has(it)) { s.add(it); ix.n++; } };
  const drop = (it: Item) => { const s = ix.byId.get(it.id); if (s?.delete(it)) { ix.n--; if (!s.size) ix.byId.delete(it.id); } };
  const o = { insert: tree.insert, load: tree.load, clear: tree.clear, remove: tree.remove, search: tree.search, all: tree.all, collides: tree.collides };
  for (const it of o.all.call(tree)) add(it);
  const compact = () => {
    if (!ix.dead.size) return;
    const live = o.all.call(tree).filter((x) => !ix.dead.has(x));
    ix.dead.clear();
    o.clear.call(tree);
    o.load.call(tree, live);
  };
  const live = (xs: Item[]) => (ix.dead.size ? xs.filter((x) => !ix.dead.has(x)) : xs);
  tree.insert = function (it) { o.insert.call(this, it); if (it) add(it); return this; };
  tree.load = function (items) { o.load.call(this, items); for (const it of items) add(it); return this; };
  tree.clear = function () { o.clear.call(this); ix.byId.clear(); ix.dead.clear(); ix.n = 0; return this; };
  tree.remove = function (it, eq) { if (it) ix.dead.delete(it); o.remove.call(this, it, eq); if (it) drop(it); return this; };
  tree.search = function (b) { return live(o.search.call(this, b)); };
  tree.all = function () { return live(o.all.call(this)); };
  tree.collides = function (b) { return ix.dead.size ? live(o.search.call(this, b)).length > 0 : o.collides.call(this, b); };
  tree[IDX] = ix;
  // Trước khi xuất cây (RTree.toJSON): bỏ hẳn các mục đã đánh dấu xóa
  (tree as unknown as { glCompact(): void }).glCompact = compact;
  // Gỡ nhanh theo mã: đánh dấu đã xóa, dọn cây khi mục đã xóa chiếm quá nửa
  (tree as unknown as { glKill(id: string | number, r: Range): void }).glKill = (id, r) => {
    const s = ix.byId.get(id);
    if (!s) return;
    for (const it of [...s]) {
      if (it.minX <= r.endColumn && it.maxX >= r.startColumn && it.minY <= r.endRow && it.maxY >= r.startRow) { ix.dead.add(it); drop(it); }
    }
    if (ix.dead.size > 2048 && ix.dead.size > ix.n) compact(); // ix.n = số mục còn sống
  };
  return tree;
}

let done = false;
export function patchUniverRTree() {
  if (done) return;
  done = true;
  const P = (RTree as unknown as { prototype: Internals }).prototype;
  const need: (keyof Internals)[] = ['getTree', 'toJSON', 'fromJSON', 'clear', 'removeById', '_insertOneCellCache', '_removeOneCellCache', '_removeCellCacheByRange', '_removeRTreeItem', 'remove', 'bulkRemove'];
  if (!P || need.some((k) => typeof P[k] !== 'function')) { console.warn('univer RTree patch skipped'); return; }
  const o = { getTree: P.getTree, toJSON: P.toJSON, fromJSON: P.fromJSON, clear: P.clear, removeById: P.removeById, ins: P._insertOneCellCache, rem: P._removeOneCellCache };

  // Cây phụ thuộc: tạo qua getTree / fromJSON -> gắn bảng tra
  P.getTree = function (u, s) { return wrapTree(o.getTree.call(this, u, s)); };
  P.toJSON = function () { for (const m of this._tree.values()) for (const t of m.values()) (wrapTree(t) as unknown as { glCompact(): void }).glCompact(); return o.toJSON.call(this); };
  P.fromJSON = function (d) { o.fromJSON.call(this, d); for (const m of this._tree.values()) for (const t of m.values()) wrapTree(t); };
  // Gỡ hàng loạt: bản gốc dựng lại cả cây cho mỗi công thức có nhiều vùng tham chiếu; nay gỡ từng vùng theo mã
  P.bulkRemove = function (list) { for (const x of list) this.remove(x); };
  P._removeRTreeItem = function ({ unitId, sheetId, range, id }) {
    const tree = this._tree.get(unitId)?.get(sheetId) as Wrapped | undefined;
    if (!tree) return;
    (wrapTree(tree) as unknown as { glKill(id: string | number, r: Range): void }).glKill(id, range);
  };

  // Bộ đệm ô đơn: mã -> các ô (theo trang tính)
  const cellsOf = new WeakMap<Internals, Map<string, Map<string | number, Set<number>>>>();
  const KEY = 1 << 20; // ô = hàng * KEY + cột (cột < 16384)
  const bucket = (self: Internals, u: string, s: string) => {
    let m = cellsOf.get(self);
    if (!m) cellsOf.set(self, (m = new Map()));
    const k = u + '\u0000' + s;
    let b = m.get(k);
    if (!b) m.set(k, (b = new Map()));
    return b;
  };
  P._insertOneCellCache = function (u, s, r, c, id) {
    o.ins.call(this, u, s, r, c, id);
    const b = bucket(this, u, s);
    let set = b.get(id);
    if (!set) b.set(id, (set = new Set()));
    set.add(r * KEY + c);
  };
  P._removeOneCellCache = function (u, s, r, c, id) {
    o.rem.call(this, u, s, r, c, id);
    cellsOf.get(this)?.get(u + '\u0000' + s)?.get(id)?.delete(r * KEY + c);
  };
  P._removeCellCacheByRange = function ({ unitId, sheetId, range, id }) {
    const set = cellsOf.get(this)?.get(unitId + '\u0000' + sheetId)?.get(id);
    if (!set?.size) return;
    const rows = this._oneCellCache.get(unitId)?.get(sheetId);
    for (const k of [...set]) {
      const r = Math.floor(k / KEY), c = k % KEY;
      if (r < range.startRow || r > range.endRow || c < range.startColumn || c > range.endColumn) continue;
      rows?.get(r)?.get(c)?.delete(id);
      set.delete(k);
    }
  };
  P.clear = function () { o.clear.call(this); cellsOf.delete(this); };
  P.removeById = function (u, s) {
    o.removeById.call(this, u, s);
    const m = cellsOf.get(this);
    if (m) for (const k of [...m.keys()]) if (s ? k === u + '\u0000' + s : k.startsWith(u + '\u0000')) m.delete(k);
  };
}

