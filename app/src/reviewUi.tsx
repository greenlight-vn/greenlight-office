// Thẻ Xem lại (Review) và ngăn Bình luận của trình soạn thảo văn bản
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Editor } from '@tiptap/react';
import { t } from './i18n';
import { RG, RB, DD, MI } from './editors';
import { commentsOf, commentRanges, deleteComment, resolveChanges, gotoChange, changes, type CommentData } from './review';
import { getUserName, initials } from './user';

export type Markup = 'all' | 'final' | 'original';
export interface ReviewCtl {
  tracking: boolean; setTracking: (v: boolean) => void;
  markup: Markup; setMarkup: (m: Markup) => void;
  showComments: boolean; setShowComments: (v: boolean) => void;
  newComment: () => void;
}

/* ---------- Biểu tượng (tự vẽ) ---------- */
const I = ({ s = 32, children }: { s?: number; children: ReactNode }) => <svg width={s} height={s} viewBox="0 0 32 32" strokeWidth="1.2" aria-hidden="true">{children}</svg>;
const bubble = <path d="M4 6h22v14H14l-6 5v-5H4z" fill="#fff6cc" stroke="#c9a227" />;
const IcNewCmt = <I>{bubble}<path d="M21 3v8M17 7h8" stroke="#2f8f3a" strokeWidth="2.2" /></I>;
const IcDelCmt = (s = 32) => <I s={s}>{bubble}<path d="M18 4l8 8M26 4l-8 8" stroke="#c0392b" strokeWidth="2.2" /></I>;
const IcPrevCmt = (s = 16) => <I s={s}>{bubble}<path d="M18 13l-6-4 6-4z" fill="#3a6fc4" /></I>;
const IcNextCmt = (s = 16) => <I s={s}>{bubble}<path d="M12 5l6 4-6 4z" fill="#3a6fc4" /></I>;
const IcShowCmt = (s = 16) => <I s={s}><rect x="4" y="4" width="16" height="24" fill="#fff" stroke="#777" /><path d="M7 9h10M7 13h10M7 17h7" stroke="#bbb" /><rect x="21" y="6" width="8" height="8" fill="#fff6cc" stroke="#c9a227" /></I>;
const IcTrack = <I><path d="M6 3h14l6 6v20H6z" fill="#fff" stroke="#777" /><path d="M9 12h13M9 16h6" stroke="#bbb" /><path d="M9 21h13" stroke="#c0392b" strokeWidth="1.6" /><path d="M9 25h10" stroke="#1f6fd1" strokeWidth="1.6" /><path d="M23 14l5-5 2 2-5 5-3 1z" fill="#f2c14e" stroke="#8a6a2f" /></I>;
const IcAccept = <I><path d="M6 3h14l6 6v20H6z" fill="#fff" stroke="#777" /><path d="M9 12h13M9 16h10" stroke="#bbb" /><path d="M10 22l4 4 9-10" fill="none" stroke="#2f8f3a" strokeWidth="2.6" /></I>;
const IcReject = <I><path d="M6 3h14l6 6v20H6z" fill="#fff" stroke="#777" /><path d="M9 12h13M9 16h10" stroke="#bbb" /><path d="M11 19l9 9M20 19l-9 9" stroke="#c0392b" strokeWidth="2.6" /></I>;
const IcPrev = (s = 16) => <I s={s}><path d="M6 3h14l6 6v20H6z" fill="#fff" stroke="#777" /><path d="M20 22l-8-5 8-5z" fill="#3a6fc4" /></I>;
const IcNext = (s = 16) => <I s={s}><path d="M6 3h14l6 6v20H6z" fill="#fff" stroke="#777" /><path d="M12 12l8 5-8 5z" fill="#3a6fc4" /></I>;
const IcMarkup = (s = 16) => <I s={s}><rect x="4" y="5" width="24" height="22" fill="#fff" stroke="#777" /><path d="M8 11h16" stroke="#c0392b" /><path d="M8 16h16" stroke="#1f6fd1" /><path d="M8 21h10" stroke="#bbb" /></I>;

/** Chuyển tới bình luận trước / sau con trỏ */
function gotoComment(ed: Editor, dir: 1 | -1) {
  const list = [...commentRanges(ed.state.doc).entries()].sort((a, b) => a[1].from - b[1].from);
  if (!list.length) return false;
  const { from, to } = ed.state.selection;
  const hit = dir > 0 ? list.find(([, r]) => r.from > from) ?? list[0] : [...list].reverse().find(([, r]) => r.to < to) ?? list[list.length - 1];
  ed.chain().focus().setTextSelection({ from: hit[1].from, to: hit[1].to }).scrollIntoView().run();
  return true;
}
/** Bình luận tại con trỏ */
function commentAt(ed: Editor) {
  const pos = ed.state.selection.from;
  for (const [id, r] of commentRanges(ed.state.doc)) if (pos >= r.from && pos <= r.to) return id;
  return '';
}

export function ReviewRibbon({ editor, ctl, flash }: { editor: Editor; ctl: ReviewCtl; flash: (m: string) => void }) {
  const n = changes(editor.state.doc).length;
  const hasCmt = commentRanges(editor.state.doc).size > 0;
  const resolve = (accept: boolean, all: boolean) => {
    const k = resolveChanges(editor, accept, all);
    if (!k) flash(t('There are no tracked changes here'));
    else if (!all) gotoChange(editor, 1);
  };
  return (
    <div className="ribbon-body">
      <RG label={t('Comments')}>
        <RB big title={t('New Comment')} onClick={ctl.newComment}>{IcNewCmt}</RB>
        <DD big title={t('Delete')} icon={IcDelCmt()}>
          {(close) => <>
            <MI icon={IcDelCmt(16)} onClick={() => { const id = commentAt(editor); if (id) deleteComment(editor, id); else flash(t('Place the cursor in a comment first')); close(); }}>{t('Delete')}</MI>
            <MI onClick={() => { for (const id of commentRanges(editor.state.doc).keys()) deleteComment(editor, id); close(); }}>{t('Delete All Comments in Document')}</MI>
          </>}
        </DD>
        <div className="rcol">
          <RB title={t('Previous Comment')} label={t('Previous')} disabled={!hasCmt} onClick={() => gotoComment(editor, -1)}>{IcPrevCmt()}</RB>
          <RB title={t('Next Comment')} label={t('Next')} disabled={!hasCmt} onClick={() => gotoComment(editor, 1)}>{IcNextCmt()}</RB>
          <RB title={t('Show Comments')} label={t('Show Comments')} cls={ctl.showComments ? 'on' : ''} onClick={() => ctl.setShowComments(!ctl.showComments)}>{IcShowCmt()}</RB>
        </div>
      </RG>
      <RG label={t('Tracking')}>
        <RB big title={t('Track Changes')} cls={ctl.tracking ? 'on' : ''} onClick={() => ctl.setTracking(!ctl.tracking)}>{IcTrack}</RB>
        <div className="rcol">
          <DD title={t('Display for Review')} label={ctl.markup === 'all' ? t('All Markup') : ctl.markup === 'final' ? t('No Markup') : t('Original')} icon={IcMarkup()} width={200}>
            {(close) => <>
              <MI on={ctl.markup === 'all'} onClick={() => { ctl.setMarkup('all'); close(); }}>{t('All Markup')}</MI>
              <MI on={ctl.markup === 'final'} onClick={() => { ctl.setMarkup('final'); close(); }}>{t('No Markup')}</MI>
              <MI on={ctl.markup === 'original'} onClick={() => { ctl.setMarkup('original'); close(); }}>{t('Original')}</MI>
            </>}
          </DD>
          <span className="rv-user" title={t('Change it in File > Options')}>{t('User')}: <b>{getUserName()}</b></span>
          <span className="rv-count">{n ? t('{n} change(s)', { n }) : t('No changes')}</span>
        </div>
      </RG>
      <RG label={t('Changes')}>
        <DD big title={t('Accept')} icon={IcAccept} width={260}>
          {(close) => <>
            <MI onClick={() => { resolve(true, false); close(); }}>{t('Accept and Move to Next')}</MI>
            <MI onClick={() => { resolve(true, true); close(); }}>{t('Accept All Changes in Document')}</MI>
            <MI onClick={() => { resolve(true, true); ctl.setTracking(false); close(); }}>{t('Accept All Changes and Stop Tracking')}</MI>
          </>}
        </DD>
        <DD big title={t('Reject')} icon={IcReject} width={260}>
          {(close) => <>
            <MI onClick={() => { resolve(false, false); close(); }}>{t('Reject and Move to Next')}</MI>
            <MI onClick={() => { resolve(false, true); close(); }}>{t('Reject All Changes in Document')}</MI>
            <MI onClick={() => { resolve(false, true); ctl.setTracking(false); close(); }}>{t('Reject All Changes and Stop Tracking')}</MI>
          </>}
        </DD>
        <div className="rcol">
          <RB title={t('Previous Change')} label={t('Previous')} disabled={!n} onClick={() => gotoChange(editor, -1)}>{IcPrev()}</RB>
          <RB title={t('Next Change')} label={t('Next')} disabled={!n} onClick={() => gotoChange(editor, 1)}>{IcNext()}</RB>
        </div>
      </RG>
    </div>
  );
}

/* ---------- Ngăn Bình luận (bên phải trang, như Word) ---------- */
const hue = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const Avatar = ({ name }: { name: string }) => <span className="cm-av" style={{ background: `hsl(${hue(name)} 55% 42%)` }}>{initials(name)}</span>;
function when(iso: string) {
  const d = new Date(iso);
  if (isNaN(+d)) return '';
  const s = (Date.now() - +d) / 1000;
  if (s < 60) return t('just now');
  if (s < 3600) return t('{n} min ago', { n: Math.floor(s / 60) });
  if (s < 86400 && new Date().getDate() === d.getDate()) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function CommentsPane({ editor, focusId, onFocused, onClose }: { editor: Editor; focusId: string; onFocused: () => void; onClose: () => void }) {
  const store = commentsOf(editor);
  const [, force] = useState(0);
  const [active, setActive] = useState('');
  useEffect(() => {
    const f = () => force((x) => x + 1);
    const sel = () => { setActive(commentAt(editor)); f(); };
    const off = store.on(f);
    editor.on('update', f); editor.on('selectionUpdate', sel);
    return () => { off(); editor.off('update', f); editor.off('selectionUpdate', sel); };
  }, [editor]);
  const ranges = commentRanges(editor.state.doc);
  const list = store.list.filter((c) => ranges.has(c.id)).sort((a, b) => ranges.get(a.id)!.from - ranges.get(b.id)!.from);
  const select = (c: CommentData) => {
    const r = ranges.get(c.id);
    if (r) editor.chain().setTextSelection({ from: r.from, to: r.to }).scrollIntoView().run();
    setActive(c.id);
  };
  return (
    <aside className="cm-pane">
      {active && <style>{`.writer .gl-cmt[data-cid="${active}"]{background:rgba(255,190,40,.6);border-bottom-color:#c98a00}`}</style>}
      <div className="cm-head">
        <b>{t('Comments')}</b><span className="muted">{list.length}</span>
        <span className="spacer" />
        <button className="x" title={t('Close')} onClick={onClose}>✕</button>
      </div>
      <div className="cm-list">
        {!list.length && <div className="cm-empty">{t('No comments yet. Select text and click New Comment (Ctrl+Alt+M).')}</div>}
        {list.map((c) => (
          <CommentCard key={c.id} c={c} active={active === c.id} autoEdit={focusId === c.id}
            onFocused={onFocused} onSelect={() => select(c)}
            onChange={() => store.emit()} onDelete={() => deleteComment(editor, c.id)} />
        ))}
      </div>
    </aside>
  );
}

function CommentCard({ c, active, autoEdit, onFocused, onSelect, onChange, onDelete }: {
  c: CommentData; active: boolean; autoEdit: boolean; onFocused: () => void; onSelect: () => void; onChange: () => void; onDelete: () => void;
}) {
  const [editing, setEditing] = useState(autoEdit || !c.text);
  const [draft, setDraft] = useState(c.text);
  const [reply, setReply] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (autoEdit) { setEditing(true); setTimeout(() => box.current?.focus(), 30); onFocused(); } }, [autoEdit]);
  const post = () => {
    const v = draft.trim();
    if (!v) { if (!c.text) onDelete(); else setEditing(false); return; }
    c.text = v; c.date = new Date().toISOString(); setEditing(false); onChange();
  };
  const postReply = () => {
    const v = (reply ?? '').trim();
    if (v) { c.replies.push({ author: getUserName(), date: new Date().toISOString(), text: v }); onChange(); }
    setReply(null);
  };
  const keys = (fn: () => void, cancel: () => void) => (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); fn(); }
    if (e.key === 'Escape') { e.preventDefault(); cancel(); }
  };
  return (
    <div className={`cm-card ${active ? 'on' : ''} ${c.done ? 'done' : ''}`} onClick={(e) => { if (!(e.target as HTMLElement).closest('button,textarea')) onSelect(); }}>
      <div className="cm-top">
        <Avatar name={c.author || '?'} />
        <div className="cm-who"><b>{c.author || t('Unknown')}</b><small>{when(c.date)}{c.done ? ' · ' + t('Resolved') : ''}</small></div>
      </div>
      {editing ? (
        <div className="cm-edit">
          <textarea ref={box} autoFocus={autoEdit} rows={3} value={draft} placeholder={t('Type your comment…')} onChange={(e) => setDraft(e.target.value)}
            onKeyDown={keys(post, () => { if (!c.text) onDelete(); else { setDraft(c.text); setEditing(false); } })} />
          <div className="cm-btns">
            <button className="btn primary" onClick={post}>{t('Post')}</button>
            <button className="btn" onClick={() => { if (!c.text) onDelete(); else { setDraft(c.text); setEditing(false); } }}>{t('Cancel')}</button>
          </div>
        </div>
      ) : <div className="cm-text">{c.text}</div>}
      {c.replies.map((r, i) => (
        <div key={i} className="cm-reply">
          <div className="cm-top"><Avatar name={r.author || '?'} /><div className="cm-who"><b>{r.author}</b><small>{when(r.date)}</small></div></div>
          <div className="cm-text">{r.text}</div>
        </div>
      ))}
      {reply != null && (
        <div className="cm-edit">
          <textarea autoFocus rows={2} value={reply} placeholder={t('Reply…')} onChange={(e) => setReply(e.target.value)} onKeyDown={keys(postReply, () => setReply(null))} />
          <div className="cm-btns"><button className="btn primary" onClick={postReply}>{t('Reply')}</button><button className="btn" onClick={() => setReply(null)}>{t('Cancel')}</button></div>
        </div>
      )}
      {!editing && reply == null && (
        <div className="cm-acts">
          <button onClick={() => setReply('')}>{t('Reply')}</button>
          <button onClick={() => { c.done = !c.done; onChange(); }}>{c.done ? t('Reopen') : t('Resolve')}</button>
          <button onClick={() => { setDraft(c.text); setEditing(true); }}>{t('Edit')}</button>
          <button className="danger" onClick={onDelete}>{t('Delete')}</button>
        </div>
      )}
    </div>
  );
}
