// Thẻ tài liệu và nhiều cửa sổ: đổi chỗ thẻ, tách thẻ ra cửa sổ khác, nhận thẻ kéo từ cửa sổ khác tới.
// Phần nói chuyện với vỏ app nằm ở windows.ts; phần kéo thả bằng chuột nằm ở DocTabs.tsx.
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { OpenDoc } from './App';
import { formatOf } from './formats';
import { recentId } from './storage';
import { t } from './i18n';
import { adoptAutosave, autosaveKeep, autosaveKeyOf, closeAppNow, docPath, saverOf, setDocPath } from './disk';
import { clearOpenStart, markOpenStart } from './openProgress';
import { warmUpFor } from './openMode';
import { parseSheet } from './sheetParse';
import { applyTheme } from './theme';
import { stripDropIndex } from './DocTabs';
import { BORN_TAKE, HAS_WINDOWS, cancelTab, dropTab, giveTab, onShell, putTabData, reportDocs, takeData, takenTab, type DropPoint, type ShellMsg, type TabMeta } from './windows';

let docSeq = 0;
/** Số thứ tự tạo của một tài liệu. Vùng tài liệu (.doc-slot) xếp theo số này chứ không theo thứ tự thẻ: đổi chỗ thẻ mà
 *  trình duyệt phải dời khung (iframe) thì khung nạp lại từ đầu, mất nội dung đang sửa. */
export const nextSeq = () => ++docSeq;

const TAKE = 'take:';
/** Thẻ chờ: hiện ngay khi biết sắp có thẻ từ cửa sổ khác tới, nội dung tới sau */
function waitingDoc(ref: string, name: string): OpenDoc | null {
  const fmt = formatOf(name);
  return fmt ? { id: TAKE + ref, name, fmt, mode: 'view', loading: true, seq: nextSeq() } : null;
}
/** Cửa sổ mở ra để nhận một thẻ: thẻ chờ có mặt từ lần vẽ đầu tiên */
export const FIRST_DOCS: OpenDoc[] = (() => {
  const d = BORN_TAKE && waitingDoc(BORN_TAKE.ref, BORN_TAKE.name);
  if (!d) return [];
  markOpenStart(d.name);
  return [d];
})();

/** Chờ cửa sổ kia trả lời tối đa chừng này; quá thì trả thẻ về chỗ cũ */
const GIVE_TIMEOUT = 90_000, TAKE_TIMEOUT = 100_000;

/** Nội dung và thông tin của một thẻ để giao cho cửa sổ khác */
async function payloadOf(doc: OpenDoc): Promise<{ meta: TabMeta; data?: ArrayBuffer }> {
  const saver = saverOf(doc.id);
  let name = doc.name, data = doc.data;
  // Có thay đổi chưa lưu: lấy nội dung hiện tại từ trình soạn (đúng cái sẽ ghi khi bấm Lưu), tên theo định dạng sẽ lưu.
  // PDF: nội dung mới nhất luôn nằm trong cửa sổ tài liệu (sau khi Lưu, doc.data vẫn là bản lúc mở).
  if (saver && (doc.dirty || doc.fmt.engine === 'pdf')) ({ data, name } = await saver.snapshot());
  else if (doc.dirty) throw new Error(t('Save the file first.'));
  let key = autosaveKeyOf(doc.id);
  if (doc.dirty && data) { try { key = await autosaveKeep(doc.id, data, name); } catch { /* không ghi được bản dự phòng: vẫn chuyển */ } }
  return { data, meta: { name, path: docPath(doc.id), mode: doc.mode, direct: doc.direct, dirty: doc.dirty, key, empty: !data } };
}

interface Host {
  docs: OpenDoc[];
  docsRef: { current: OpenDoc[] };
  setDocs: Dispatch<SetStateAction<OpenDoc[]>>;
  setActive: Dispatch<SetStateAction<string>>;
  /** Bỏ thẻ khỏi cửa sổ này. handOver: tài liệu đã sang cửa sổ khác nên giữ lại bản tự động lưu. */
  removeDoc(id: string, handOver?: boolean): void;
  flash(m: string): void;
}

export function useTabWindows({ docs, docsRef, setDocs, setActive, removeDoc, flash }: Host) {
  /** Thẻ của cửa sổ khác đang được kéo ngang qua hàng thẻ này: vị trí sẽ chèn */
  const [dropAt, setDropAt] = useState<number | null>(null);
  const others = useRef({ wins: 1, dirty: 0 });
  // Thẻ đang giao đi: chờ cửa sổ đích báo đã nhận
  const given = useRef(new Map<string, (r: { ok: boolean; error?: string }) => void>());
  const takeTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  /** Đổi chỗ thẻ trong hàng (index tính trên các thẻ đang hiện) */
  const moveTab = useCallback((id: string, index: number) => setDocs((d) => {
    const shown = d.filter((x) => !x.moving);
    const from = shown.findIndex((x) => x.id === id);
    const to = Math.max(0, Math.min(index, shown.length - 1));
    if (from < 0 || to === from) return d;
    const [item] = shown.splice(from, 1);
    shown.splice(to, 0, item);
    // Thẻ đang giao đi (đang ẩn) giữ nguyên chỗ, để lỡ phải trả về thì về đúng chỗ cũ
    let k = 0;
    return d.map((x) => (x.moving ? x : shown[k++]));
  }), [setDocs]);

  const setMoving = useCallback((id: string, moving: boolean) => setDocs((d) => d.map((x) => (x.id === id ? { ...x, moving } : x))), [setDocs]);

  /** Tách thẻ khỏi cửa sổ này. at: điểm thả chuột; null: lệnh "Chuyển sang cửa sổ mới". */
  const detachTab = useCallback(async (id: string, at: DropPoint | null) => {
    const doc = docsRef.current.find((d) => d.id === id);
    if (!HAS_WINDOWS || !doc || doc.loading || doc.moving) return;
    const shown = docsRef.current.filter((d) => !d.moving);
    const reply = await dropTab(at, doc.name, doc.fmt.kind, shown.length === 1);
    // moved: cửa sổ chỉ có một thẻ nên vỏ dời cả cửa sổ tới chỗ thả; none: không làm gì
    if ((reply.how !== 'new' && reply.how !== 'merge') || !reply.ref) return;
    const ref = reply.ref;
    // Ẩn thẻ ngay như trình duyệt. Vùng tài liệu vẫn còn nguyên: để chụp nội dung, và để trả thẻ về nếu cửa sổ kia không nhận được.
    const i = shown.findIndex((d) => d.id === id);
    const next = shown[i + 1] ?? shown[i - 1];
    setMoving(id, true);
    setActive((cur) => (cur === id ? next?.id ?? 'home' : cur));
    let ok = false, error = '';
    try {
      const cur = docsRef.current.find((d) => d.id === id) ?? doc;
      const { meta, data } = await payloadOf(cur);
      // Nội dung đi đường nhị phân; không gửi được thì đi kèm trong tin giao thẻ
      let inline: ArrayBuffer | undefined;
      if (data) {
        try { if (!reply.put) throw new Error('no upload address'); await putTabData(reply.put, data); }
        catch { inline = data; }
      }
      const answer = new Promise<{ ok: boolean; error?: string }>((resolve) => {
        given.current.set(ref, resolve);
        setTimeout(() => resolve({ ok: false, error: t('The other window did not respond.') }), GIVE_TIMEOUT);
      });
      giveTab(ref, meta, inline);
      const r = await answer;
      ok = r.ok; error = r.error ?? '';
    } catch (e) { error = String((e as Error).message || e); }
    given.current.delete(ref);
    if (!ok) {
      cancelTab(ref);
      setMoving(id, false);
      setActive(id);
      flash(t('Could not move "{name}" to another window: {e}', { name: doc.name, e: error || '?' }));
      return;
    }
    removeDoc(id, true);
    // Gộp thẻ cuối cùng sang cửa sổ khác: cửa sổ này không còn gì thì đóng (như trình duyệt)
    if (reply.how === 'merge' && docsRef.current.length === 0) closeAppNow();
  }, [docsRef, flash, removeDoc, setActive, setMoving]);

  /* ----- Nhận thẻ từ cửa sổ khác ----- */
  const dropWaiting = useCallback((ref: string, why?: string) => {
    clearTimeout(takeTimers.current.get(ref));
    takeTimers.current.delete(ref);
    const doc = docsRef.current.find((d) => d.id === TAKE + ref);
    if (!doc) return;
    clearOpenStart(doc.name);
    removeDoc(doc.id);
    if (why) flash(why);
    // Cửa sổ mở ra chỉ để nhận thẻ này mà không nhận được: đóng luôn, khỏi để lại một cửa sổ trống
    if (BORN_TAKE?.ref === ref && docsRef.current.length === 0) closeAppNow();
  }, [docsRef, flash, removeDoc]);

  const armTake = useCallback((ref: string) => {
    clearTimeout(takeTimers.current.get(ref));
    takeTimers.current.set(ref, setTimeout(() => dropWaiting(ref, t('The tab did not arrive from the other window.')), TAKE_TIMEOUT));
  }, [dropWaiting]);

  const take = useCallback(async (m: Extract<ShellMsg, { type: 'tab-take' }>) => {
    const tempId = TAKE + m.ref;
    // Thẻ chờ không còn (đã bấm đóng, quá hạn): từ chối để cửa sổ nguồn giữ lại tài liệu
    const here = () => docsRef.current.some((d) => d.id === tempId);
    if (!here()) { takenTab(m.ref, false, 'closed'); return; }
    try {
      const fmt = formatOf(m.name);
      if (!fmt) throw new Error(t('Unsupported file type: "{name}"', { name: m.name }));
      const data = m.empty || !m.url ? undefined : await takeData(m.url);
      if (!here()) { takenTab(m.ref, false, 'closed'); return; }
      clearTimeout(takeTimers.current.get(m.ref));
      takeTimers.current.delete(m.ref);
      let id = data ? recentId(m.name, data.byteLength, m.path || undefined) : `new:${m.name}:${Date.now()}`;
      if (docsRef.current.some((d) => d.id === id)) id += `#${Date.now().toString(36)}`;
      // Giữ đường dẫn tệp gốc (Lưu vẫn ghi đè đúng tệp đó) và bản tự động lưu đang có
      setDocPath(id, m.path || undefined);
      adoptAutosave(id, m.key ?? '', !!m.dirty);
      const mode = m.mode === 'edit' ? 'edit' as const : 'view' as const;
      if (data && mode === 'edit' && fmt.engine === 'sheet' && !/\.(xls|xlt|xlsb|ods)$/i.test(m.name)) void parseSheet(data, m.name).catch(() => {});
      setDocs((d) => d.map((x) => (x.id === tempId
        ? { ...x, id, name: m.name, fmt, data, loading: false, mode, direct: !!m.direct, dirty: !!m.dirty, carryDirty: !!m.dirty } : x)));
      setActive((cur) => (cur === tempId ? id : cur));
      takenTab(m.ref, true);
    } catch (e) {
      const msg = String((e as Error).message || e);
      takenTab(m.ref, false, msg);
      dropWaiting(m.ref, t('Could not move "{name}" to another window: {e}', { name: m.name, e: msg }));
    }
  }, [docsRef, dropWaiting, setActive, setDocs]);

  useEffect(() => {
    if (!HAS_WINDOWS) return;
    const dpr = () => window.devicePixelRatio || 1;
    const off = onShell((m) => {
      if (m.type === 'tab-done') given.current.get(m.ref)?.({ ok: !!m.ok, error: m.error });
      else if (m.type === 'win-info') others.current = { wins: m.wins ?? 1, dirty: m.otherDirty ?? 0 };
      else if (m.type === 'tab-hover') {
        const i = m.off ? -1 : stripDropIndex((m.x ?? 0) / dpr(), (m.y ?? 0) / dpr());
        setDropAt(i < 0 ? null : i);
      }
      else if (m.type === 'tab-take-start') {
        setDropAt(null);
        const d = waitingDoc(m.ref, m.name);
        if (!d || docsRef.current.some((x) => x.id === d.id)) return;
        markOpenStart(d.name);
        warmUpFor(d.fmt);
        setDocs((list) => {
          const shown = list.filter((x) => !x.moving);
          const at = m.index == null || m.index < 0 || m.index >= shown.length ? list.length : list.indexOf(shown[m.index]);
          const n = [...list];
          n.splice(at, 0, d);
          return n;
        });
        setActive(d.id);
        armTake(m.ref);
      }
      else if (m.type === 'tab-take') void take(m);
      else if (m.type === 'tab-take-fail') dropWaiting(m.ref);
    });
    // Vỏ hỏi (lúc thả thẻ của cửa sổ khác lên cửa sổ này): điểm này có thuộc hàng thẻ không, chèn vào vị trí nào
    const w = window as Window & { greenLightTabProbe?: (x: number, y: number) => number };
    w.greenLightTabProbe = (x, y) => stripDropIndex(x / dpr(), y / dpr());
    // Đổi giao diện (Sáng, Tối, 4 mùa) ở một cửa sổ thì các cửa sổ khác đổi theo
    const onStore = (e: StorageEvent) => { if (e.key === 'gl.theme') applyTheme(); };
    window.addEventListener('storage', onStore);
    return () => { off(); delete w.greenLightTabProbe; window.removeEventListener('storage', onStore); };
  }, [armTake, docsRef, dropWaiting, setActive, setDocs, take]);

  // Cửa sổ mở ra để nhận một thẻ: chuẩn bị trình soạn trong lúc chờ nội dung
  useEffect(() => {
    const d = FIRST_DOCS[0];
    if (!d || !BORN_TAKE) return;
    warmUpFor(d.fmt);
    armTake(BORN_TAKE.ref);
  }, [armTake]);

  // Báo vỏ các tài liệu đang mở ở cửa sổ này (đường dẫn, số tệp chưa lưu)
  useEffect(() => {
    if (!HAS_WINDOWS) return;
    const tm = setTimeout(() => {
      const shown = docs.filter((d) => !d.moving && !d.id.startsWith(TAKE));
      reportDocs(shown.length, shown.filter((d) => d.dirty).length, shown.map((d) => docPath(d.id) ?? '').filter(Boolean));
    }, 120);
    return () => clearTimeout(tm);
  }, [docs]);

  return {
    dropAt, moveTab,
    /** undefined: vỏ không mở được nhiều cửa sổ (trình duyệt, vỏ đời cũ) nên thẻ chỉ đổi chỗ, không tách ra được */
    detachTab: HAS_WINDOWS ? detachTab : undefined,
    /** Đang có thẻ chuyển giữa hai cửa sổ */
    busy: () => docsRef.current.some((d) => d.moving),
    /** Cửa sổ khác của app còn tệp chưa lưu */
    othersDirty: () => others.current.dirty > 0,
    /** Số cửa sổ app đang mở */
    windows: () => others.current.wins,
  };
}
