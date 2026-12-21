// Chia sẻ nhanh tệp đang mở sang Zalo, Telegram, WhatsApp, Viber, Messenger...
// - App PC: vỏ WebView2 lưu tệp tạm, chép tệp vào clipboard rồi mở ứng dụng chat -> người dùng chỉ cần Ctrl+V.
// - Điện thoại/trình duyệt hỗ trợ Web Share: mở bảng chia sẻ của hệ điều hành (có sẵn Zalo, Telegram...).
// - Còn lại: tải tệp xuống và mở bản web của ứng dụng chat để kéo thả tệp vào.
import { IS_MOBILE_APP } from './mobile';
import { IS_DESKTOP } from './update';

export type ShareApp = 'zalo' | 'telegram' | 'whatsapp' | 'viber' | 'messenger' | 'folder';
export type ShareOutcome = 'system' | 'app' | 'web' | 'folder' | 'download' | 'cancel';

export const SHARE_APPS: { k: Exclude<ShareApp, 'folder'>; label: string; color: string; letter: string; web?: string }[] = [
  { k: 'zalo', label: 'Zalo', color: '#0068ff', letter: 'Z', web: 'https://chat.zalo.me/' },
  { k: 'telegram', label: 'Telegram', color: '#229ed9', letter: 'T', web: 'https://web.telegram.org/' },
  { k: 'whatsapp', label: 'WhatsApp', color: '#25d366', letter: 'W', web: 'https://web.whatsapp.com/' },
  { k: 'viber', label: 'Viber', color: '#7360f2', letter: 'V' },
  { k: 'messenger', label: 'Messenger', color: '#0a7cff', letter: 'M', web: 'https://www.messenger.com/' },
];

type Webview = { postMessage(m: unknown): void; addEventListener(t: 'message', f: (e: { data: unknown }) => void): void; removeEventListener(t: 'message', f: (e: { data: unknown }) => void): void };
const webview = (window as unknown as { chrome?: { webview?: Webview } }).chrome?.webview;

const MIME: Record<string, string> = {
  pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  csv: 'text/csv', txt: 'text/plain', rtf: 'application/rtf',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', ico: 'image/x-icon', avif: 'image/avif',
  zip: 'application/zip', rar: 'application/vnd.rar',
};
const mimeOf = (name: string) => MIME[name.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream';
const safeName = (name: string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 150) || 'GreenLight';

/** Bảng chia sẻ của hệ điều hành dùng được với tệp không (điện thoại, Edge/Chrome trên HTTPS) */
export function canSystemShare(name: string) {
  if (IS_DESKTOP || !navigator.canShare) return false;
  try { return navigator.canShare({ files: [new File([new Uint8Array(1)], safeName(name), { type: mimeOf(name) })] }); } catch { return false; }
}

export async function systemShare(name: string, data: ArrayBuffer): Promise<ShareOutcome> {
  const file = new File([data], safeName(name), { type: mimeOf(name) });
  try { await navigator.share({ files: [file], title: name }); return 'system'; }
  catch (e) { if ((e as Error).name === 'AbortError') return 'cancel'; throw e; }
}

function toBase64(data: ArrayBuffer) {
  const b = new Uint8Array(data); let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

/** App PC: nhờ vỏ lưu tệp, chép vào clipboard và mở ứng dụng chat. null = vỏ cũ không hỗ trợ. */
function shellShare(app: ShareApp, name: string, data: ArrayBuffer): Promise<ShareOutcome | null> {
  if (!webview) return Promise.resolve(null);
  const id = Math.random().toString(36).slice(2, 12);
  return new Promise((resolve, reject) => {
    const done = (v: ShareOutcome | null, err?: string) => {
      clearTimeout(timer); webview.removeEventListener('message', h);
      if (err) reject(new Error(err)); else resolve(v);
    };
    const h = (e: { data: unknown }) => {
      const d = (typeof e.data === 'string' ? JSON.parse(e.data) : e.data) as { type?: string; id?: string; how?: ShareOutcome; error?: string };
      if (d?.type === 'share-result' && d.id === id) done(d.how ?? 'app', d.error);
    };
    const timer = setTimeout(() => done(null), 4000);
    webview.addEventListener('message', h);
    webview.postMessage(JSON.stringify({ type: 'share-file', id, app, name: safeName(name), data: toBase64(data) }));
  });
}

function downloadFile(name: string, data: ArrayBuffer) {
  const url = URL.createObjectURL(new Blob([data], { type: mimeOf(name) }));
  const a = document.createElement('a'); a.href = url; a.download = safeName(name); a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function shareTo(app: ShareApp, name: string, data: ArrayBuffer): Promise<ShareOutcome> {
  // App di động: vỏ Flutter mở bảng chia sẻ của hệ điều hành (WebView không có Web Share)
  if (IS_DESKTOP || IS_MOBILE_APP) {
    const r = await shellShare(app, name, data);
    if (r) return r;
  }
  // Trình duyệt: tải tệp về rồi mở bản web của ứng dụng chat để kéo thả tệp vào
  downloadFile(name, data);
  const web = SHARE_APPS.find((a) => a.k === app)?.web;
  if (web) { window.open(web, '_blank', 'noopener'); return 'web'; }
  return 'download';
}
