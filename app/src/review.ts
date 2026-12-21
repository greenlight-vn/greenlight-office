// Xem lại (Review) như Word: Bình luận, Theo dõi Thay đổi (Track Changes), tô sáng kết quả Tìm kiếm.
import { Mark, Extension, mergeAttributes, type Editor } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { ReplaceStep, Mapping } from '@tiptap/pm/transform';
import { Fragment, Slice, type Node as PMNode, type Mark as PMMark } from '@tiptap/pm/model';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { getUserName } from './user';

export const SKIP = 'glTrackSkip';
const minute = () => new Date().toISOString().slice(0, 16) + ':00Z';

/* ---------------- Dấu chèn / xoá ---------------- */
const revAttrs = {
  author: { default: '', parseHTML: (e: HTMLElement) => e.getAttribute('data-author') ?? '', renderHTML: (a: { author: string }) => ({ 'data-author': a.author }) },
  date: { default: '', parseHTML: (e: HTMLElement) => e.getAttribute('data-date') ?? '', renderHTML: (a: { date: string }) => ({ 'data-date': a.date }) },
};
export const Insertion = Mark.create({
  name: 'insertion', inclusive: false, excludes: 'deletion insertion', priority: 1100,
  addAttributes: () => revAttrs,
  parseHTML: () => [{ tag: 'ins.gl-ins', priority: 100 }],
  renderHTML: ({ HTMLAttributes }) => ['ins', mergeAttributes(HTMLAttributes, { class: 'gl-ins', title: tip(HTMLAttributes, 'Inserted') }), 0],
});
export const Deletion = Mark.create({
  name: 'deletion', inclusive: false, excludes: 'deletion insertion', priority: 1100,
  addAttributes: () => revAttrs,
  parseHTML: () => [{ tag: 'del.gl-del', priority: 100 }],
  renderHTML: ({ HTMLAttributes }) => ['del', mergeAttributes(HTMLAttributes, { class: 'gl-del', title: tip(HTMLAttributes, 'Deleted') }), 0],
});
let tr_ = (s: string) => s;
export const setReviewT = (f: (s: string) => string) => { tr_ = f; };
function tip(a: Record<string, string>, what: string) {
  const d = a['data-date'] ? new Date(a['data-date']).toLocaleString() : '';
  return `${tr_(what)}: ${a['data-author'] || '?'}${d ? ' · ' + d : ''}`;
}

/* ---------------- Bình luận ---------------- */
export interface CReply { author: string; date: string; text: string }
export interface CommentData { id: string; author: string; date: string; text: string; done?: boolean; replies: CReply[] }

export const CommentMark = Mark.create({
  name: 'comment', inclusive: false, excludes: '', priority: 1050,
  addAttributes: () => ({ id: { default: '', parseHTML: (e: HTMLElement) => e.getAttribute('data-cid') ?? '', renderHTML: (a: { id: string }) => ({ 'data-cid': a.id }) } }),
  parseHTML: () => [{ tag: 'span[data-cid]', priority: 100 }],
  renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { class: 'gl-cmt' }), 0],
});

/** Kho bình luận của một tài liệu (nội dung nằm ngoài văn bản, văn bản chỉ giữ mã). */
export class CommentStore {
  list: CommentData[] = [];
  private subs = new Set<() => void>();
  on(f: () => void) { this.subs.add(f); return () => { this.subs.delete(f); }; }
  emit() { for (const f of this.subs) f(); }
  get(id: string) { return this.list.find((c) => c.id === id); }
  set(list: CommentData[]) { this.list = list; this.emit(); }
}
const stores = new WeakMap<Editor, CommentStore>();
export const commentsOf = (ed: Editor) => { let s = stores.get(ed); if (!s) stores.set(ed, (s = new CommentStore())); return s; };
export const newId = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/** Các bình luận còn gắn trong văn bản, theo thứ tự xuất hiện. */
export function commentRanges(doc: PMNode) {
  const map = new Map<string, { from: number; to: number }>();
  doc.descendants((n, pos) => {
    for (const m of n.marks) if (m.type.name === 'comment') {
      const r = map.get(m.attrs.id);
      if (r) r.to = pos + n.nodeSize; else map.set(m.attrs.id, { from: pos, to: pos + n.nodeSize });
    }
  });
  return map;
}

export function addComment(ed: Editor, text = '') {
  const { from, to, empty } = ed.state.selection;
  let a = from, b = to;
  if (empty) {
    // Không chọn gì: bình luận cho cả từ tại con trỏ (như Word)
    const $p = ed.state.selection.$from, s = $p.parent.textContent, off = $p.parentOffset;
    let i = off, j = off;
    while (i > 0 && /[\p{L}\p{N}_]/u.test(s[i - 1])) i--;
    while (j < s.length && /[\p{L}\p{N}_]/u.test(s[j])) j++;
    if (i === j) return null;
    a = $p.start() + i; b = $p.start() + j;
  }
  const id = newId();
  const st = commentsOf(ed);
  st.list.push({ id, author: getUserName(), date: new Date().toISOString(), text, replies: [] });
  ed.chain().setTextSelection({ from: a, to: b }).setMeta(SKIP, true).setMark('comment', { id }).setTextSelection(b).run();
  st.emit();
  return id;
}
export function deleteComment(ed: Editor, id: string) {
  const r = commentRanges(ed.state.doc).get(id);
  const st = commentsOf(ed);
  st.list = st.list.filter((c) => c.id !== id);
  if (r) {
    const tr = ed.state.tr.setMeta(SKIP, true);
    ed.state.doc.nodesBetween(r.from, r.to, (n, pos) => {
      for (const m of n.marks) if (m.type.name === 'comment' && m.attrs.id === id) tr.removeMark(pos, pos + n.nodeSize, m);
    });
    ed.view.dispatch(tr);
  }
  st.emit();
}

/* ---------------- Theo dõi thay đổi ---------------- */
export interface TrackState { enabled: boolean }
const trackKey = new PluginKey('glTrack');
const trackStates = new WeakMap<Editor, TrackState>();
export const trackOf = (ed: Editor) => { let s = trackStates.get(ed); if (!s) trackStates.set(ed, (s = { enabled: false })); return s; };

function markFragment(frag: Fragment, fn: (n: PMNode) => PMNode | null): Fragment {
  const out: PMNode[] = [];
  frag.forEach((n) => {
    if (n.isInline) { const r = fn(n); if (r) out.push(r); }
    else out.push(n.copy(markFragment(n.content, fn)));
  });
  return Fragment.from(out);
}
function hasInline(frag: Fragment): boolean {
  let found = false;
  frag.descendants((n) => { if (n.isInline && (!n.isText || n.text)) found = true; return !found; });
  return found;
}

export const TrackChanges = Extension.create({
  name: 'trackChanges',
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [new Plugin({
      key: trackKey,
      appendTransaction(trs: readonly Transaction[], oldState: EditorState, state: EditorState) {
        if (!trackOf(editor).enabled) return null;
        const user = (t: Transaction) => t.docChanged && !t.getMeta(SKIP) && !t.getMeta('history$') && !t.getMeta('appendedTransaction');
        if (!trs.some(user)) return null;
        const insT = state.schema.marks.insertion, delT = state.schema.marks.deletion;
        const author = getUserName(), date = minute();
        const tr = state.tr.setMeta(SKIP, true);
        let cursor: number | null = null;
        trs.forEach((t, k) => {
          if (!user(t)) return;
          t.steps.forEach((step, i) => {
            if (!(step instanceof ReplaceStep)) return;
            const s = step as unknown as { from: number; to: number; slice: Slice };
            const rest = new Mapping([...t.mapping.maps.slice(i + 1), ...trs.slice(k + 1).flatMap((x) => x.mapping.maps)]);
            const M = (p: number, assoc: number) => tr.mapping.map(rest.map(p, assoc), assoc);
            // Phần chèn mới -> đánh dấu "đã chèn"
            if (s.slice.size) {
              const a = M(s.from, 1), b = M(s.from + s.slice.size, -1);
              if (b > a) { tr.removeMark(a, b, delT); tr.addMark(a, b, insT.create({ author, date })); }
            }
            // Phần bị xoá -> chèn lại, gạch ngang (trừ chữ do chính mình vừa chèn: xoá thật)
            if (s.to > s.from) {
              const del = t.docs[i].slice(s.from, s.to);
              const frag = markFragment(del.content, (n) => {
                const ins = n.marks.find((m: PMMark) => m.type === insT);
                if (ins && ins.attrs.author === author) return null;
                if (n.marks.some((m: PMMark) => m.type === delT)) return n;
                return n.mark(delT.create({ author, date }).addToSet(n.marks.filter((m: PMMark) => m.type !== insT)));
              });
              if (hasInline(frag)) {
                const p = M(s.from, -1);
                const before = tr.doc.content.size;
                tr.replace(p, p, new Slice(frag, del.openStart, del.openEnd));
                const size = tr.doc.content.size - before;
                const os = oldState.selection;
                // Backspace: con trỏ đứng trước phần gạch; Delete / gõ đè: đứng sau
                if (os.empty && os.from === s.to && !s.slice.size) cursor = p;
                else if (!s.slice.size) cursor = p + size;
              }
            }
          });
        });
        if (!tr.docChanged) return null;
        if (cursor != null) tr.setSelection(TextSelection.create(tr.doc, Math.max(0, Math.min(cursor, tr.doc.content.size))));
        return tr;
      },
    })];
  },
});

/** Các đoạn thay đổi liền mạch (cùng loại, cùng tác giả) theo thứ tự trong văn bản. */
export function changes(doc: PMNode) {
  const out: { type: 'insertion' | 'deletion'; from: number; to: number; author: string; date: string }[] = [];
  doc.descendants((n, pos) => {
    if (!n.isInline) return;
    const m = n.marks.find((x) => x.type.name === 'insertion' || x.type.name === 'deletion');
    if (!m) return;
    const last = out[out.length - 1];
    if (last && last.type === m.type.name && last.to === pos && last.author === m.attrs.author) last.to = pos + n.nodeSize;
    else out.push({ type: m.type.name as 'insertion' | 'deletion', from: pos, to: pos + n.nodeSize, author: m.attrs.author, date: m.attrs.date });
  });
  return out;
}

/** Chấp nhận / từ chối thay đổi: tại con trỏ (hoặc vùng chọn), hoặc tất cả. */
export function resolveChanges(ed: Editor, accept: boolean, all = false) {
  const { state } = ed;
  const { from, to } = state.selection;
  const list = changes(state.doc).filter((c) => all || (c.from <= to && c.to >= from) || (from === to && c.from <= from && c.to >= from));
  if (!list.length) return 0;
  const tr = state.tr.setMeta(SKIP, true);
  for (const c of [...list].reverse()) {
    const type = state.schema.marks[c.type];
    const remove = (c.type === 'insertion') !== accept;   // chấp nhận xoá / từ chối chèn -> bỏ chữ
    if (remove) tr.delete(c.from, c.to); else tr.removeMark(c.from, c.to, type);
  }
  ed.view.dispatch(tr.scrollIntoView());
  return list.length;
}
export function gotoChange(ed: Editor, dir: 1 | -1) {
  const list = changes(ed.state.doc);
  const { from, to } = ed.state.selection;
  const hit = dir > 0 ? list.find((c) => c.from >= to) ?? list[0] : [...list].reverse().find((c) => c.to <= from) ?? list[list.length - 1];
  if (hit) ed.chain().focus().setTextSelection({ from: hit.from, to: hit.to }).scrollIntoView().run();
  return !!hit;
}

/* ---------------- Tô sáng kết quả Tìm kiếm ---------------- */
const findKey = new PluginKey<DecorationSet>('glFind');
export const FindHighlight = Extension.create({
  name: 'findHighlight',
  addProseMirrorPlugins() {
    return [new Plugin<DecorationSet>({
      key: findKey,
      state: {
        init: () => DecorationSet.empty,
        apply(tr, set) {
          const m = tr.getMeta(findKey) as { from: number; to: number; cur?: boolean }[] | undefined;
          if (m) return DecorationSet.create(tr.doc, m.map((x) => Decoration.inline(x.from, x.to, { class: x.cur ? 'gl-find cur' : 'gl-find' })));
          return set.map(tr.mapping, tr.doc);
        },
      },
      props: { decorations: (s) => findKey.getState(s) },
    })];
  },
});
export function setFindMarks(ed: Editor, list: { from: number; to: number; cur?: boolean }[]) {
  ed.view.dispatch(ed.state.tr.setMeta(findKey, list).setMeta(SKIP, true).setMeta('addToHistory', false));
}
