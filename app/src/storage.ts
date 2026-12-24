// Lưu danh sách "Gần đây" và nội dung file trong IndexedDB để mở lại nhanh.
/** path: đường dẫn tệp gốc trên máy (app Windows) để mở lại đúng tệp và Lưu ghi đè */
export interface RecentItem { id: string; name: string; size: number; openedAt: number; path?: string }

const DB = 'greenlight-office';
const STORE = 'files';
const KEY = 'gl.recent';
const MAX_RECENT = 30;

let dbPromise: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => {
      const d = r.result;
      d.onclose = () => { dbPromise = null; };
      res(d);
    };
    r.onerror = () => { dbPromise = null; rej(r.error); };
  });
  return dbPromise;
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((res, rej) => {
    const req = fn(d.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}

/** Mã của tệp: tên và cỡ, thêm đường dẫn nếu có (hai tệp trùng tên, trùng cỡ ở hai thư mục là hai tệp khác nhau) */
export const recentId = (name: string, size: number, path?: string) => `${name}:${size}${path ? `:${path.toLowerCase()}` : ''}`;

export function listRecent(): RecentItem[] {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
}

export function touchRecent(id: string): RecentItem[] {
  const cur = listRecent();
  const hit = cur.find((r) => r.id === id);
  if (!hit) return cur;
  const list = [{ ...hit, openedAt: Date.now() }, ...cur.filter((r) => r.id !== id)];
  localStorage.setItem(KEY, JSON.stringify(list));
  return list;
}

/** later: vừa mở tệp, để trình soạn hiện xong đã rồi mới chép nội dung vào bộ nhớ đệm */
export async function addRecent(name: string, data: ArrayBuffer, path?: string, later = false): Promise<RecentItem> {
  const id = recentId(name, data.byteLength, path);
  const item: RecentItem = { id, name, size: data.byteLength, openedAt: Date.now(), ...(path ? { path } : {}) };
  // Cùng một tệp trên máy (vừa sửa nên cỡ đã khác, hoặc mục do bản cũ ghi) thì thay mục cũ, không thêm dòng trùng
  const same = (r: RecentItem) => r.id === id || (!!path && r.path?.toLowerCase() === path.toLowerCase());
  const cur = listRecent();
  const list = [item, ...cur.filter((r) => !same(r))];
  const gone = [...cur.filter((r) => same(r) && r.id !== id), ...list.splice(MAX_RECENT)];
  localStorage.setItem(KEY, JSON.stringify(list));
  // Tệp có đường dẫn thì mở lại từ đĩa nên ghi bộ nhớ đệm sau cũng được; không có đường dẫn (trình duyệt, di động) phải ghi ngay
  if (later && path) {
    await new Promise((r) => setTimeout(r, 2500));
    if (!listRecent().some((r) => r.id === id)) return item; // đã bị xoá khỏi danh sách trong lúc chờ
  }
  for (const old of gone) await tx('readwrite', (s) => s.delete(old.id)).catch(() => {});
  await tx('readwrite', (s) => s.put(data, id)).catch(() => {});
  return item;
}

export async function loadRecent(id: string): Promise<ArrayBuffer | undefined> {
  return tx<ArrayBuffer | undefined>('readonly', (s) => s.get(id) as IDBRequest<ArrayBuffer | undefined>);
}

export async function removeRecent(id: string) {
  localStorage.setItem(KEY, JSON.stringify(listRecent().filter((r) => r.id !== id)));
  await tx('readwrite', (s) => s.delete(id)).catch(() => {});
}
