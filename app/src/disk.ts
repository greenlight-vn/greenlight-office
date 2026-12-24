// Lưu tệp xuống máy (ghi đè tệp gốc), tự động lưu và hỏi lưu khi đóng.
// App Windows: vỏ GreenLightOffice.exe ghi tệp qua chrome.webview (desktop/Program.cs, nhóm disk-* và autosave-*).
// Trình duyệt / vỏ đời cũ: Lưu vẫn là tải tệp về như trước, không có tự động lưu.
type Webview = { postMessage(m: string): void; addEventListener(t: 'message', h: (e: MessageEvent) => void): void; removeEventListener(t: 'message', h: (e: MessageEvent) => void): void };
const webview = (window as unknown as { chrome?: { webview?: Webview } }).chrome?.webview;
/** Vỏ máy tính có hỗ trợ ghi tệp (từ 1.4.26) */
const DISK_LEVEL = webview ? Number((window as unknown as { __GL_DISK__?: number }).__GL_DISK__) || 0 : 0;
export const HAS_DISK = DISK_LEVEL >= 1;
/** Vỏ có hộp "chọn nơi lưu" riêng cho trang Lưu Như (từ 1.4.27) */
export const HAS_PICK = DISK_LEVEL >= 2;
/** Chu kỳ tự động lưu */
export const AUTOSAVE_MS = 2 * 60 * 1000;

const b64 = (s: string) => { const u = new TextEncoder().encode(s); let o = ''; for (let i = 0; i < u.length; i++) o += String.fromCharCode(u[i]); return btoa(o); };
function toBase64(data: ArrayBuffer) {
  const u = new Uint8Array(data);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
async function fromBase64(s: string) { return (await fetch('data:application/octet-stream;base64,' + s)).arrayBuffer(); }

interface Reply { id?: string; type?: string; path?: string; name?: string; canceled?: boolean; error?: string; ok?: boolean; data?: string; files?: AutosaveFile[] }
let seq = 0;
function call(msg: Record<string, unknown>): Promise<Reply> {
  return new Promise((resolve, reject) => {
    if (!webview) { reject(new Error('no shell')); return; }
    const id = 'd' + Date.now().toString(36) + (++seq).toString(36);
    const h = (e: MessageEvent) => {
      const m = e.data as Reply;
      if (m?.type !== 'disk-reply' || m.id !== id) return;
      webview.removeEventListener('message', h);
      if (m.error) reject(new Error(m.error)); else resolve(m);
    };
    webview.addEventListener('message', h);
    // "type" và "id" đứng trước, "data" đứng cuối: vỏ tìm trường bằng biểu thức chính quy
    webview.postMessage(JSON.stringify({ type: msg.type, id, ...msg }));
  });
}
const send = (msg: Record<string, unknown>) => { try { webview?.postMessage(JSON.stringify(msg)); } catch { /* vỏ đã đóng */ } };

const download = (data: ArrayBuffer, name: string, type = 'application/octet-stream') => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};

/* ---------- Đường dẫn tệp gốc của từng tài liệu đang mở ---------- */
const paths = new Map<string, string>();
export const setDocPath = (id: string, path?: string) => { if (path) paths.set(id, path); else paths.delete(id); };
export const docPath = (id: string) => paths.get(id);
const baseName = (p: string) => p.slice(Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/')) + 1);

export interface SaveResult { name: string; path?: string }
/**
 * Lưu một tài liệu đang mở. Tên trùng tệp gốc: ghi đè thẳng lên tệp gốc. Tệp mới, đổi tên / đổi định dạng (.xls -> .xlsx)
 * hoặc `as`: mở hộp thoại Lưu của Windows, từ đó tài liệu gắn với tệp vừa chọn. `copy`: xuất bản sao (PDF...), không đổi tệp gốc.
 * Trả về null khi người dùng bấm Hủy trong hộp thoại.
 */
export async function saveOut(id: string, data: ArrayBuffer, name: string, opts: { mime?: string; as?: boolean; copy?: boolean; to?: string } = {}): Promise<SaveResult | null> {
  if (!HAS_DISK) { download(data, name, opts.mime); return { name }; }
  const cur = paths.get(id);
  // `to`: nơi lưu đã chọn sẵn ở trang Lưu Như (pickSavePath) thì ghi thẳng, không hỏi lại
  const direct = !!opts.to || (!opts.as && !opts.copy && !!cur && baseName(cur).toLowerCase() === name.toLowerCase());
  const r = await call({ type: 'disk-save', path64: b64(opts.to ?? cur ?? ''), name64: b64(name), dialog: direct ? '0' : '1', data: toBase64(data) });
  if (r.canceled || !r.path) return null;
  if (!opts.copy) { paths.set(id, r.path); void autosaveClear(id); }
  return { name: r.name || baseName(r.path), path: r.path };
}

/** Trang Lưu Như: mở hộp thoại Lưu của Windows để chọn thư mục và tên tệp (chưa ghi gì). null: người dùng bấm Hủy. */
export async function pickSavePath(id: string, name: string): Promise<SaveResult | null> {
  if (!HAS_PICK) return null;
  const r = await call({ type: 'disk-pick', path64: b64(paths.get(id) ?? ''), name64: b64(name) });
  return r.canceled || !r.path ? null : { name: r.name || baseName(r.path), path: r.path };
}
/** Thư mục chứa một đường dẫn tệp (để hiển thị) */
export const dirName = (p: string) => p.slice(0, Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/')));

/** Hộp thoại Mở của Windows (tệp mở ra có đường dẫn để Lưu ghi đè). false: không có vỏ, dùng ô chọn tệp của trình duyệt. */
export function openDialogNative() { if (!HAS_DISK) return false; send({ type: 'disk-open-dialog' }); return true; }
/** Mở lại tệp theo đường dẫn (đọc bản mới nhất trên đĩa). false: tệp không còn ở đó. */
export async function openPathNative(path: string) {
  if (!HAS_DISK) return false;
  try { return !!(await call({ type: 'disk-open-path', path64: b64(path) })).ok; } catch { return false; }
}
/** Người dùng đã trả lời xong các hộp hỏi lưu: đóng hẳn cửa sổ app. */
export const closeAppNow = () => send({ type: 'win-close-now' });

/* ---------- Mỗi cửa sổ tài liệu đăng ký cách lấy nội dung hiện tại và cách Lưu ---------- */
export interface DocSaver {
  /** Nội dung hiện tại (không tải tệp, không đổi trạng thái): dùng cho tự động lưu */
  snapshot(): Promise<{ data: ArrayBuffer; name: string }>;
  /** Lưu như bấm nút Lưu; false = chưa lưu được hoặc người dùng hủy */
  save(): Promise<boolean>;
}
const savers = new Map<string, DocSaver>();
export function registerSaver(id: string, s: DocSaver) { savers.set(id, s); return () => { if (savers.get(id) === s) savers.delete(id); }; }
export const saverOf = (id: string) => savers.get(id);

/* ---------- Tự động lưu ---------- */
// Tùy chọn > Tự động lưu: bật (mặc định) / tắt
const AUTOSAVE_KEY = 'gl.autosave';
export const AUTOSAVE_DIR = '%LOCALAPPDATA%\\GreenLightOffice\\AutoSave';
export function getAutosave() { try { return localStorage.getItem(AUTOSAVE_KEY) !== 'off'; } catch { return true; } }
export function setAutosave(on: boolean) { try { localStorage.setItem(AUTOSAVE_KEY, on ? 'on' : 'off'); } catch { /* chế độ riêng tư */ } }
// Tài liệu có thay đổi kể từ lần tự động lưu gần nhất
const changed = new Set<string>();
const keys = new Map<string, string>();
const keyOf = (id: string) => { let k = keys.get(id); if (!k) { k = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); keys.set(id, k); } return k; };
export const markChanged = (id: string) => { changed.add(id); };
/** Ghi bản tự động lưu của các tài liệu vừa thay đổi vào thư mục AutoSave. Trả về số bản đã ghi. */
export async function autosaveRun(ids: string[]) {
  if (!HAS_DISK || !getAutosave()) return 0;
  let n = 0;
  for (const id of ids) {
    const s = savers.get(id);
    if (!s || !changed.has(id)) continue;
    changed.delete(id);
    try {
      const { data, name } = await s.snapshot();
      await call({ type: 'autosave-write', key: keyOf(id), name64: b64(name), data: toBase64(data) });
      n++;
    } catch { changed.add(id); /* đang bận lưu / chưa nạp xong: thử lại ở chu kỳ sau */ }
  }
  return n;
}
/** Tài liệu đã lưu hoặc đã đóng: bỏ bản tự động lưu */
export function autosaveClear(id: string) {
  changed.delete(id);
  const k = keys.get(id);
  if (k && HAS_DISK) send({ type: 'autosave-clear', key: k });
}
export function forgetDoc(id: string) { autosaveClear(id); keys.delete(id); paths.delete(id); }

/* ---------- Tài liệu chuyển sang cửa sổ khác (tabWindows.ts) ---------- */
/** Khóa bản tự động lưu đang có của tài liệu; chưa tự động lưu lần nào thì rỗng */
export const autosaveKeyOf = (id: string) => keys.get(id) ?? '';
/** Tài liệu vừa nhận từ cửa sổ khác: dùng tiếp khóa tự động lưu cũ. Còn thay đổi chưa lưu thì chu kỳ tới ghi lại bản mới. */
export function adoptAutosave(id: string, key: string, dirty: boolean) {
  if (/^[a-z0-9]{1,40}$/.test(key)) keys.set(id, key);
  if (dirty) changed.add(id);
}
/** Trước khi giao một tài liệu còn thay đổi chưa lưu cho cửa sổ khác: ghi ngay một bản tự động lưu, để lỡ cửa sổ kia
 *  không mở lại được thì lần chạy sau vẫn khôi phục được. Trả về khóa của bản đó (rỗng: không ghi vì đã tắt tự động lưu). */
export async function autosaveKeep(id: string, data: ArrayBuffer, name: string): Promise<string> {
  if (!HAS_DISK || !getAutosave()) return keys.get(id) ?? '';
  const key = keyOf(id);
  await call({ type: 'autosave-write', key, name64: b64(name), data: toBase64(data) });
  changed.delete(id);
  return key;
}
/** Tài liệu đã sang cửa sổ khác: cửa sổ này quên nó, nhưng không xóa bản tự động lưu vì cửa sổ kia đang dùng tiếp */
export function handOverDoc(id: string) { changed.delete(id); keys.delete(id); paths.delete(id); }

export interface AutosaveFile { file: string; name: string; size: number; time: number }
/** Các bản tự động lưu còn lại từ lần chạy trước (app tắt đột ngột) */
export async function autosaveLeftovers(): Promise<AutosaveFile[]> {
  if (!HAS_DISK) return [];
  try { return (await call({ type: 'autosave-list' })).files ?? []; } catch { return []; }
}
export async function autosaveRead(file: string) { return fromBase64((await call({ type: 'autosave-read', name64: b64(file) })).data ?? ''); }
export const autosaveDelete = (file: string) => { const k = file.split('~')[0]; if (/^[a-z0-9]{1,40}$/.test(k)) send({ type: 'autosave-clear', key: k }); };
export const autosaveOpenFolder = () => send({ type: 'autosave-folder' });
