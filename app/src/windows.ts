// Nhiều cửa sổ trong app Windows (từ 1.4.45): kéo một thẻ tài liệu ra khỏi thanh tiêu đề thì thẻ đó thành cửa sổ riêng,
// kéo thẻ sang hàng thẻ của cửa sổ khác thì gộp lại, giống các thẻ của trình duyệt.
//
// Mỗi cửa sổ là một trang riêng (một WebView2) nên tài liệu đang mở không "bay" nguyên trạng sang cửa sổ khác được.
// Cửa sổ nguồn chụp nội dung hiện tại (như lúc tự động lưu), vỏ app chuyển sang cửa sổ đích, cửa sổ đích mở lại đúng
// nội dung đó, giữ đường dẫn tệp gốc, dấu chưa lưu và khóa tự động lưu. Cửa sổ đích báo đã nhận xong thì cửa sổ nguồn
// mới bỏ thẻ, nên trục trặc giữa chừng không làm mất tài liệu. Thứ không đi theo: lịch sử Hoàn tác, vị trí con trỏ.
//
// Tin nhắn với vỏ (desktop/Windows.cs, nhóm tab-* và win-*):
//   nguồn → vỏ   tab-drag   đang kéo thẻ ở ngoài thanh tiêu đề (vỏ vẽ hình thẻ đi theo chuột, báo cửa sổ nằm dưới)
//                           vỏ → nguồn  tab-over { on }  con trỏ có đang nằm trên hàng thẻ của cửa sổ GreenLight khác, hay trên cửa sổ
//                           che lên cửa sổ nguồn không (hai cửa sổ nằm sát hoặc đè nhau thì trang nguồn không tự biết được)
//   nguồn → vỏ   tab-drop   thả ở đâu                   vỏ → nguồn  tab-reply { how: new | merge | moved | none, ref, put }
//   nguồn → vỏ   POST nội dung tới địa chỉ `put`, rồi tab-give (tên, đường dẫn, chế độ, dấu chưa lưu, khóa tự động lưu)
//   vỏ → đích    tab-take-start (hiện thẻ chờ; cửa sổ mới thì nhận qua #gl-take trên địa chỉ trang), rồi tab-take
//   đích → vỏ    tab-taken { ok }                        vỏ → nguồn  tab-done { ok }
// Chữ có dấu, đường dẫn: gửi dạng base64 (vỏ tách trường bằng biểu thức chính quy). Toạ độ: điểm ảnh thật của màn hình,
// tính từ góc trên bên trái vùng trang (CSS px nhân devicePixelRatio), gửi dạng chuỗi vì có thể âm.
type Webview = { postMessage(m: string): void; addEventListener(t: 'message', h: (e: MessageEvent) => void): void; removeEventListener(t: 'message', h: (e: MessageEvent) => void): void };
const webview = (window as unknown as { chrome?: { webview?: Webview } }).chrome?.webview;
/** Vỏ mở được nhiều cửa sổ và chuyển được thẻ giữa các cửa sổ */
export const HAS_WINDOWS = !!webview && Number((window as unknown as { __GL_WINDOWS__?: number }).__GL_WINDOWS__) >= 1;

const b64 = (s: string) => { const u = new TextEncoder().encode(s); let o = ''; for (let i = 0; i < u.length; i++) o += String.fromCharCode(u[i]); return btoa(o); };
const px = (v: number) => String(Math.round(v * (window.devicePixelRatio || 1)));
const send = (msg: Record<string, unknown>) => { try { webview?.postMessage(JSON.stringify(msg)); } catch { /* vỏ đã đóng */ } };

/** Tin từ vỏ gửi tới cửa sổ này */
export type ShellMsg =
  | { type: 'tab-take-start'; ref: string; name: string; index?: number }
  | { type: 'tab-take'; ref: string; name: string; path?: string; mode?: string; direct?: boolean; dirty?: boolean; key?: string; url?: string; empty?: boolean }
  | { type: 'tab-take-fail'; ref: string }
  | { type: 'tab-done'; ref: string; ok?: boolean; error?: string }
  | { type: 'tab-hover'; x?: number; y?: number; off?: boolean }
  | { type: 'tab-over'; on?: boolean }
  | { type: 'win-info'; wins?: number; otherDirty?: number };
const TYPES = new Set(['tab-take-start', 'tab-take', 'tab-take-fail', 'tab-done', 'tab-hover', 'tab-over', 'win-info']);
/** Nghe tin của vỏ về thẻ và cửa sổ. Trả về hàm thôi nghe. */
export function onShell(h: (m: ShellMsg) => void) {
  if (!webview) return () => {};
  const l = (e: MessageEvent) => { const m = e.data as ShellMsg | null; if (m && TYPES.has(m.type)) h(m); };
  webview.addEventListener('message', l);
  return () => webview.removeEventListener('message', l);
}

/** Báo vỏ các tài liệu đang mở ở cửa sổ này: tệp đang mở ở đây mà bấm mở lần nữa (ở cửa sổ khác, trong Explorer) thì
 *  vỏ chuyển tới đúng cửa sổ này; số tệp chưa lưu để cửa sổ khác biết trước khi cài bản cập nhật. */
export function reportDocs(count: number, dirty: number, paths: string[]) {
  if (HAS_WINDOWS) send({ type: 'win-docs', count, dirty, paths64: b64(paths.join('\n')) });
}

/** Thẻ đang được kéo ở ngoài thanh tiêu đề. out: vừa ra ngoài, move: di chuyển, in: quay về hàng thẻ, end: kết thúc.
 *  over: thẻ còn trong hàng, chỉ hỏi vỏ xem con trỏ có đang ở hàng thẻ của cửa sổ khác không (vỏ trả lời bằng tab-over). */
export function dragGhost(state: 'out' | 'move' | 'in' | 'end' | 'over', at?: { x: number; y: number; name?: string; kind?: string }) {
  if (!HAS_WINDOWS) return;
  send({ type: 'tab-drag', state, cx: at ? px(at.x) : '0', cy: at ? px(at.y) : '0', name64: b64(at?.name ?? ''), kind: at?.kind ?? '' });
}

export interface DropPoint {
  /** Điểm thả (toạ độ trong cửa sổ, CSS px) */
  x: number; y: number;
  /** Chỗ con trỏ nằm so với góc trên trái vùng trang nếu thẻ là thẻ đầu của một cửa sổ mới (để cửa sổ mới hiện đúng dưới chuột) */
  tabX: number; tabY: number;
}
export interface DropReply { how: 'new' | 'merge' | 'moved' | 'none'; ref?: string; put?: string }
let seq = 0;
/** Hỏi vỏ: thả thẻ ở đây thì thành cửa sổ mới, gộp vào cửa sổ khác, hay chỉ dời cửa sổ (cửa sổ có một thẻ)? at = null: lệnh "Chuyển sang cửa sổ mới". */
export function dropTab(at: DropPoint | null, name: string, kind: string, single: boolean): Promise<DropReply> {
  return new Promise((resolve) => {
    if (!webview || !HAS_WINDOWS) { resolve({ how: 'none' }); return; }
    const id = 't' + Date.now().toString(36) + (++seq).toString(36);
    const done = (r: DropReply) => { clearTimeout(tm); webview.removeEventListener('message', h); resolve(r); };
    const h = (e: MessageEvent) => {
      const m = e.data as { type?: string; id?: string } & DropReply;
      if (m?.type === 'tab-reply' && m.id === id) done({ how: m.how ?? 'none', ref: m.ref, put: m.put });
    };
    // Vỏ không trả lời (đang bận hộp thoại): coi như không thả
    const tm = setTimeout(() => done({ how: 'none' }), 15000);
    webview.addEventListener('message', h);
    send({ type: 'tab-drop', id, menu: at ? '0' : '1', cx: px(at?.x ?? 0), cy: px(at?.y ?? 0), tx: px(at?.tabX ?? 0), ty: px(at?.tabY ?? 0), name64: b64(name), kind, single: single ? '1' : '0' });
  });
}

/** Gửi nội dung tài liệu cho vỏ giữ hộ (dạng nhị phân, không qua base64) */
export async function putTabData(put: string, data: ArrayBuffer) {
  const res = await fetch(put, { method: 'POST', body: data, cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
}
export interface TabMeta { name: string; path?: string; mode: 'view' | 'edit'; direct?: boolean; dirty?: boolean; key?: string; empty?: boolean }
function toBase64(data: ArrayBuffer) {
  const u = new Uint8Array(data);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
/**
 * Giao thẻ cho cửa sổ đích. Nội dung đã gửi trước bằng putTabData; tài liệu mới chưa có nội dung thì empty.
 * inline: đường dự phòng khi putTabData không gửi được, nội dung đi kèm ngay trong tin này (base64, trường "data" đứng cuối).
 */
export function giveTab(ref: string, m: TabMeta, inline?: ArrayBuffer) {
  send({ type: 'tab-give', ref, name64: b64(m.name), path64: b64(m.path ?? ''), mode: m.mode, direct: m.direct ? '1' : '0', dirty: m.dirty ? '1' : '0', key: m.key ?? '', empty: m.empty ? '1' : '0',
    ...(inline ? { data: toBase64(inline) } : {}) });
}
/** Cửa sổ nguồn không giao được (chụp nội dung lỗi, quá hạn): vỏ bảo cửa sổ đích bỏ thẻ chờ */
export const cancelTab = (ref: string) => send({ type: 'tab-cancel', ref });
/** Cửa sổ đích: đã mở xong thẻ nhận về (hoặc không mở được) */
export const takenTab = (ref: string, ok: boolean, error = '') => send({ type: 'tab-taken', ref, ok: ok ? '1' : '0', error64: b64(error) });
/** Nội dung của thẻ nhận về */
export async function takeData(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.arrayBuffer();
}

/** Cửa sổ này vừa được mở ra để nhận một thẻ kéo từ cửa sổ khác: vỏ ghi mã và tên thẻ vào địa chỉ trang (#gl-take=mã&n=tên),
 *  nhờ vậy thẻ chờ hiện ngay từ khung hình đầu tiên chứ không chớp qua Trang chủ. */
export const BORN_TAKE: { ref: string; name: string } | null = (() => {
  try {
    const m = /^#gl-take=([a-z0-9]{1,40})&n=(.*)$/.exec(location.hash);
    if (!m || !HAS_WINDOWS) return null;
    history.replaceState(null, '', location.pathname + location.search);
    return { ref: m[1], name: decodeURIComponent(m[2]) };
  } catch { return null; }
})();
