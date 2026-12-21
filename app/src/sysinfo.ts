// Phần cứng của chính máy đang dùng app, cho khung Hệ thống ở Trang chủ.
// App Windows: vỏ GreenLightOffice.exe đọc (desktop/SysInfo.cs) và trả qua chrome.webview. Không gửi đi đâu.
// Trình duyệt / vỏ đời cũ: chỉ có số luồng CPU, RAM ước lượng và dung lượng lưu trữ của trình duyệt.
export interface SysDisk { name: string; label: string; total: number; free: number }
export interface SysInfo {
  source: 'shell' | 'browser';
  cpuName?: string; cores?: number; cpu?: number | null;
  memTotal?: number; memUsed?: number;
  disks?: SysDisk[];
  net?: { name: string; speed: number; rx: number | null; tx: number | null; online: boolean };
  os?: string; arch?: string; uptime?: number;
}

type Webview = { postMessage(m: string): void; addEventListener(t: 'message', h: (e: MessageEvent) => void): void; removeEventListener(t: 'message', h: (e: MessageEvent) => void): void };
const webview = (window as unknown as { chrome?: { webview?: Webview } }).chrome?.webview;
let shellOk: boolean | null = webview ? null : false;
let seq = 0;

function fromShell(): Promise<SysInfo | null> {
  return new Promise((resolve) => {
    if (!webview) { resolve(null); return; }
    const id = 's' + (++seq);
    const done = (v: SysInfo | null) => { clearTimeout(timer); webview.removeEventListener('message', h); resolve(v); };
    const h = (e: MessageEvent) => {
      const m = (typeof e.data === 'string' ? JSON.parse(e.data) : e.data) as { type?: string; id?: string; data?: SysInfo & { error?: string } };
      if (m?.type !== 'sys-info' || m.id !== id) return;
      shellOk = true;
      done(m.data && !m.data.error ? { ...m.data, source: 'shell' } : null);
    };
    // Vỏ đời cũ không trả lời: sau 2 giây coi như không hỗ trợ
    const timer = setTimeout(() => { if (shellOk === null) shellOk = false; done(null); }, 2000);
    webview.addEventListener('message', h);
    webview.postMessage(JSON.stringify({ type: 'sys-info', id }));
  });
}

async function fromBrowser(): Promise<SysInfo> {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { downlink?: number; effectiveType?: string } };
  const info: SysInfo = { source: 'browser', cores: nav.hardwareConcurrency || undefined, cpu: null };
  if (nav.deviceMemory) info.memTotal = nav.deviceMemory * 2 ** 30;
  try {
    const e = await navigator.storage?.estimate?.();
    if (e?.quota) info.disks = [{ name: 'Browser storage', label: '', total: e.quota, free: e.quota - (e.usage || 0) }];
  } catch { /* không có */ }
  info.net = { name: nav.connection?.effectiveType?.toUpperCase() || '', speed: (nav.connection?.downlink || 0) * 1e6, rx: null, tx: null, online: navigator.onLine };
  return info;
}

export async function readSysInfo(): Promise<SysInfo> {
  if (shellOk !== false) { const s = await fromShell(); if (s) return s; }
  return fromBrowser();
}
