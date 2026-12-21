// Trình soạn Văn bản dùng lõi ONLYOFFICE chạy ngay trên máy (xem onlyoffice/README.md ở gốc dự án).
//
// App nói chuyện với trình soạn bằng API chính thức của ONLYOFFICE (DocsAPI, qua postMessage), nên khung trình soạn
// có thể nằm ở nguồn (origin) khác app: trong app Windows là http://onlyoffice.greenlight.app/onlyoffice/ (vỏ đặt
// window.__GL_ONLYOFFICE__), khi phát triển là /onlyoffice/ do Vite phục vụ. Web và điện thoại không có lõi này:
// app tự quay về trình xem / trình soạn cũ.
import { OpenProgress, OpenProgressStrip, clearOpenStart } from './openProgress';
import { forwardRef, lazy, Suspense, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { APP_KEYS, combo } from './shortcuts';
import { lang, t } from './i18n';
import { getUserName } from './user';
import { resolveTheme } from './theme';
import type { EditorHandle } from './editors';
import type { FormatInfo } from './formats';
import { CURRENT_VERSION } from './update';
import type { OoAiApi } from './AiPanel';

const AiPanel = lazy(() => import('./AiPanel').then((m) => ({ default: m.AiPanel })));

const SHELL_BASE = (window as unknown as { __GL_ONLYOFFICE__?: string }).__GL_ONLYOFFICE__;
export const OO_BASE = (SHELL_BASE || '/onlyoffice/').replace(/\/*$/, '/');
const OO_ABS = new URL(OO_BASE, location.href).href;

/* ---------- Trình soạn Văn bản ---------- */
// ONLYOFFICE là trình soạn Văn bản mặc định (không còn mục chọn trong Tùy chọn). Trình soạn cũ chỉ còn là đường lui:
// máy không có lõi (bản web, điện thoại) hoặc lõi báo lỗi khi mở một tài liệu, và chỉ trong lần chạy này.
let fallbackClassic = false;
try { localStorage.removeItem('gl.wordEngine'); } catch { /* chế độ riêng tư */ }
export function fallBackToClassic() { fallbackClassic = true; window.dispatchEvent(new Event('gl-word-engine')); }
/** Lõi vừa báo lỗi trong lần chạy này nên Văn bản đang dùng trình soạn cũ. */
export const usingClassicWriter = () => fallbackClassic;

export interface OoInfo { version: string | null; build: number | null }
let probe: Promise<OoInfo | null> | null = null;
// Kết quả dò đã có: cửa sổ tài liệu mở sau đó biết ngay, không phải vẽ một lượt "đang dò" rồi mới dựng trình soạn
let probed: OoInfo | null | undefined;
/** Có lõi ONLYOFFICE trên máy này không (chỉ dò một lần). */
export function ooInfo(): Promise<OoInfo | null> {
  probe ??= (async () => {
    // Chỉ app Windows (vỏ khai báo địa chỉ) và môi trường phát triển mới có lõi; bản web không cần dò
    if (!SHELL_BASE && !import.meta.env.DEV) return null;
    try {
      const r = await fetch(OO_BASE + 'gl/info', { cache: 'no-store' });
      if (!r.ok) return null;
      const j = await r.json() as { ok?: boolean; version?: string; build?: number };
      return j?.ok === true ? { version: j.version ?? null, build: j.build ?? null } : null;
    } catch { return null; }
  })();
  void probe.then((i) => { probed = i; });
  return probe;
}

/** true: dùng ONLYOFFICE cho Văn bản; false: dùng trình soạn cũ; null: đang dò. */
export function useOnlyoffice(): boolean | null {
  const [info, setInfo] = useState<OoInfo | null | undefined>(probed);
  const [classic, setClassic] = useState(fallbackClassic);
  useEffect(() => {
    let alive = true;
    void ooInfo().then((i) => { if (alive) setInfo(i); });
    const f = () => setClassic(fallbackClassic);
    window.addEventListener('gl-word-engine', f);
    return () => { alive = false; window.removeEventListener('gl-word-engine', f); };
  }, []);
  if (classic) return false;
  return info === undefined ? null : !!info;
}

/** Tệp Văn bản mà ONLYOFFICE tự mở được (kể cả .doc, .rtf, .odt: x2t đổi ngay trên máy, không cần máy chủ). */
export const isOoWriter = (fmt: FormatInfo) => fmt.kind === 'writer' && (fmt.engine === 'docx' || fmt.engine === 'convert');

/** Đoán định dạng thật theo nội dung: tệp đã được đổi tên thẻ sang .docx vẫn có thể là .doc/.rtf/.odt gốc. */
function sniffName(name: string, data: ArrayBuffer): string {
  const b = new Uint8Array(data, 0, Math.min(data.byteLength, 4096));
  const base = name.replace(/\.[^.]+$/, '');
  const ext = (name.split('.').pop() || 'docx').toLowerCase();
  if (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) return `${base}.${ext === 'dot' ? 'dot' : 'doc'}`;
  if (b[0] === 0x7b && b[1] === 0x5c && b[2] === 0x72 && b[3] === 0x74) return `${base}.rtf`;
  if (b[0] === 0x50 && b[1] === 0x4b) {
    const head = new TextDecoder('latin1').decode(b);
    if (head.includes('mimetypeapplication/vnd.oasis.opendocument.text')) return `${base}.${ext === 'ott' ? 'ott' : 'odt'}`;
    return /^(docx|docm|dotx|dotm)$/.test(ext) ? name : `${base}.docx`;
  }
  return name;
}

/* ---------- DocsAPI ---------- */
interface DocEditor { downloadAs(format?: string): void; destroyEditor(): void }
interface OoEvent<T = unknown> { data: T }
type DocsApi = { DocEditor: new (id: string, config: Record<string, unknown>) => DocEditor };
let apiPromise: Promise<DocsApi> | null = null;
function loadApi(): Promise<DocsApi> {
  apiPromise ??= new Promise<DocsApi>((resolve, reject) => {
    const s = document.createElement('script');
    // ?v=: mỗi bản app nạp lại api.js (tệp này chứa đường dẫn có số bản dựng của các tệp còn lại)
    s.src = OO_BASE + 'web-apps/apps/api/documents/api.js?v=' + encodeURIComponent(CURRENT_VERSION);
    s.onload = () => {
      const api = (window as unknown as { DocsAPI?: DocsApi }).DocsAPI;
      if (api) resolve(api); else reject(new Error('DocsAPI'));
    };
    s.onerror = () => { apiPromise = null; s.remove(); reject(new Error(t('The document engine could not be loaded.'))); };
    document.head.appendChild(s);
  });
  return apiPromise;
}

/** Nạp sẵn api.js của lõi lúc app rảnh (không báo lỗi: khi mở tài liệu sẽ nạp lại nếu hỏng). */
export function preloadOnlyoffice() { void loadApi().catch(() => {}); }

async function post(path: string, body?: BodyInit): Promise<Response> {
  // Yêu cầu "đơn giản" (không tiêu đề riêng) để không cần bước kiểm tra CORS trước khi gửi
  const r = await fetch(OO_BASE + path, { method: 'POST', body });
  if (!r.ok) throw new Error((await r.text().catch(() => '')) || `HTTP ${r.status}`);
  return r;
}

let seq = 0;
const SAVE_FORMATS = new Set(['docx', 'docm', 'dotx', 'odt', 'ott', 'rtf', 'txt', 'html', 'epub', 'fb2', 'pdf']);

export interface OnlyofficeProps {
  name: string;
  /** Nội dung tệp; bỏ trống = tài liệu mới */
  data?: ArrayBuffer;
  mode: 'edit' | 'view';
  onDirty?: () => void;
  /** Người dùng bấm nút Lưu của ONLYOFFICE */
  onSave?: () => void;
  flash?: (m: string) => void;
  /** Trợ lý AI (khung bên phải trình soạn) */
  aiOpen?: boolean; onAiClose?: () => void; onAiSettings?: () => void;
}

/** Khung ONLYOFFICE cho một tài liệu Văn bản. ref: lưu (.docx...), xuất PDF, hoàn tác / làm lại. */
export const OnlyofficeDoc = forwardRef<EditorHandle, OnlyofficeProps>(function OnlyofficeDoc({ name, data, mode, onDirty, onSave, flash, aiOpen, onAiClose, onAiSettings }, ref) {
  const host = useRef<HTMLDivElement>(null);
  // loading: đang nạp khung trình soạn; app: khung đã hiện (ONLYOFFICE tự báo tiến trình mở tài liệu); error: không mở được
  const [phase, setPhase] = useState<'loading' | 'app' | 'error'>('loading');
  // Bước đang chạy khi mở (thanh tiến trình): chuẩn bị tài liệu (x2t) → nạp trình soạn → dựng tài liệu (thanh mỏng ở trên)
  const [stage, setStage] = useState<'prepare' | 'editor'>('prepare');
  const [docReady, setDocReady] = useState(false);
  // Lõi đang lập danh sách phông chữ của máy (lần đầu chạy, hoặc vừa cài thêm phông): báo để người dùng biết vì sao lâu
  const [fontsBusy, setFontsBusy] = useState(false);
  const [err, setErr] = useState('');
  const cb = useRef({ onDirty, onSave, flash });
  cb.current = { onDirty, onSave, flash };
  type Pending = { resolve: (b: ArrayBuffer) => void; reject: (e: Error) => void; timer: number };
  // Lệnh của Trợ lý AI gửi vào khung trình soạn (gl/shim.js) đang chờ trả lời
  const aiCalls = useRef(new Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: number }>());
  const st = useRef<{ editor?: DocEditor; id?: string; ready: boolean; pending?: Pending }>({ ready: false });
  // Chỉ mở một lần: sau khi Lưu, app cập nhật doc.data nhưng trình soạn đang giữ bản mới nhất
  const first = useRef({ name, data, mode });

  useEffect(() => {
    const s = st.current;
    const box = host.current!;
    let dead = false;
    const ph = document.createElement('div');
    ph.id = `gl-oo-${Date.now().toString(36)}-${++seq}`;
    box.appendChild(ph);
    const frameWin = () => box.querySelector('iframe')?.contentWindow ?? null;

    const settle = (fn: (p: Pending) => void) => {
      const p = s.pending;
      if (!p) return;
      s.pending = undefined;
      clearTimeout(p.timer);
      fn(p);
    };
    const fail = (msg: string) => { if (!dead) { setErr(msg); setPhase('error'); } };

    void (async () => {
      const { name: n0, data: d0, mode: m0 } = first.current;
      const bytes = d0 ?? await (await import('./textfile')).textToDocx('');
      const fileName = sniffName(n0, bytes);
      const [api, opened] = await Promise.all([loadApi(), post('gl/open?name=' + encodeURIComponent(fileName), bytes).then((r) => r.json() as Promise<{ id: string }>)]);
      if (dead) { void post('gl/close/' + opened.id).catch(() => {}); return; }
      setStage('editor');
      s.id = opened.id;
      const edit = m0 === 'edit';
      s.editor = new api.DocEditor(ph.id, {
        type: 'desktop', width: '100%', height: '100%', documentType: 'word',
        document: {
          fileType: fileName.split('.').pop()!.toLowerCase(), key: opened.id, title: n0,
          url: `${OO_ABS}gl/doc/${opened.id}/Editor.bin`,
          permissions: { edit, download: true, print: true, review: edit, comment: edit, fillForms: edit, modifyContentControl: edit, modifyFilter: edit, chat: false },
        },
        editorConfig: {
          mode: m0, lang: lang === 'vi' ? 'vi' : 'en', region: lang === 'vi' ? 'vi-VN' : 'en-US',
          user: { id: 'gl-user', name: getUserName() },
          coEditing: { mode: 'fast', change: false },
          customization: {
            autosave: true, forcesave: true, compactHeader: true, unit: 'cm', help: false, feedback: false, plugins: false, macros: false, macrosMode: 'disable',
            // Giao diện "Modern" của ONLYOFFICE (có từ bản 9.0): bo góc, phẳng, hợp với khung GreenLight
            uiTheme: resolveTheme() === 'dark' ? 'theme-night' : 'theme-white',
            features: { spellcheck: { mode: false } },
          },
        },
        events: {
          onAppReady: () => { if (!dead) setPhase('app'); },
          onDocumentReady: () => { s.ready = true; if (!dead) { setPhase('app'); setDocReady(true); clearOpenStart(n0); } },
          onDocumentStateChange: (e: OoEvent<boolean>) => { if (e.data && s.ready) cb.current.onDirty?.(); },
          onDownloadAs: (e: OoEvent<{ url: string; fileType: string }>) => settle((p) => {
            fetch(e.data.url).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); }).then(p.resolve, p.reject);
          }),
          onError: (e: OoEvent<{ errorCode: number; errorDescription: string }>) => {
            const msg = e.data?.errorDescription || t('The document engine reported an error.');
            if (s.pending) settle((p) => p.reject(new Error(msg)));
            else if (!s.ready) { setDocReady(true); fail(msg); }
            else cb.current.flash?.(msg);
          },
          onWarning: (e: OoEvent<{ warningCode: number; warningDescription: string }>) => {
            settle((p) => p.reject(new Error(e.data?.warningDescription || t('The document engine reported an error.'))));
          },
        },
      });
    })().catch((e: unknown) => fail(String((e as Error)?.message || e)));

    // Tin từ khung trình soạn (onlyoffice/gl/shim.js): đã có thay đổi, bấm nút Lưu, phím tắt của app
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { glOnlyoffice?: string; key?: string; code?: string; ctrl?: boolean; shift?: boolean; alt?: boolean; id?: string; result?: unknown; error?: string } | null;
      if (!d || typeof d !== 'object' || !d.glOnlyoffice || e.source !== frameWin()) return;
      if (d.glOnlyoffice === 'changes') { if (s.ready) cb.current.onDirty?.(); }
      else if (d.glOnlyoffice === 'save') cb.current.onSave?.();
      else if (d.glOnlyoffice === 'ai' && typeof d.id === 'string') {
        const c = aiCalls.current.get(d.id);
        if (c) { aiCalls.current.delete(d.id); clearTimeout(c.timer); if (d.error) c.reject(new Error(d.error)); else c.resolve(d.result); }
      }
      else if (d.glOnlyoffice === 'key' && typeof d.key === 'string' && d.key.length <= 12) {
        // Ctrl+S, Ctrl+P, Ctrl+O, F12, Ctrl+Tab...: chuyển cho các phím tắt của app (chỉ các phím trong APP_KEYS)
        const ctrlKey = d.ctrl ?? true, shiftKey = !!d.shift, altKey = !!d.alt;
        const ev = new KeyboardEvent('keydown', { key: d.key, code: typeof d.code === 'string' ? d.code : '', ctrlKey, shiftKey, altKey, bubbles: true, cancelable: true });
        if (APP_KEYS.has(combo(ev))) window.dispatchEvent(ev);
      }
    };
    window.addEventListener('message', onMsg);
    return () => {
      dead = true;
      window.removeEventListener('message', onMsg);
      settle((p) => p.reject(new Error('closed')));
      for (const c of aiCalls.current.values()) { clearTimeout(c.timer); c.reject(new Error('closed')); }
      aiCalls.current.clear();
      try { s.editor?.destroyEditor(); } catch { /* khung đã bị gỡ */ }
      s.editor = undefined; s.ready = false;
      if (s.id) void post('gl/close/' + s.id).catch(() => {});
      box.replaceChildren();
    };
  }, []);

  // Đang chuẩn bị tài liệu quá 1,5 giây: hỏi lõi xem có đang lập danh sách phông không
  useEffect(() => {
    if (stage !== 'prepare' || phase !== 'loading') return;
    let alive = true;
    const check = () => fetch(OO_BASE + 'gl/info', { cache: 'no-store' }).then((r) => r.json() as Promise<{ fontsBuilding?: boolean }>)
      .then((j) => { if (alive) setFontsBusy(!!j.fontsBuilding); }, () => {});
    const id = window.setInterval(check, 1500);
    return () => { alive = false; clearInterval(id); };
  }, [stage, phase]);

  useImperativeHandle(ref, () => {
    const once = (fmt: string) => new Promise<ArrayBuffer>((resolve, reject) => {
      const s = st.current;
      if (!s.editor || !s.ready) { reject(new Error(t('The document is still loading.'))); return; }
      const timer = window.setTimeout(() => { s.pending = undefined; reject(new Error(t('The document engine did not respond.'))); }, 120_000);
      s.pending = { resolve, reject, timer };
      try { s.editor.downloadAs(fmt); } catch (e) { s.pending = undefined; clearTimeout(timer); reject(e as Error); }
    });
    // Trình soạn chỉ xuất được một tệp mỗi lúc: các yêu cầu (Lưu, PDF để in, Chia sẻ...) xếp hàng lần lượt
    let queue: Promise<unknown> = Promise.resolve();
    const download = (fmt: string) => {
      const run = queue.then(() => once(fmt));
      queue = run.catch(() => {});
      return run;
    };
    const cmd = (c: string) => host.current?.querySelector('iframe')?.contentWindow?.postMessage({ glHost: c }, '*');
    return {
      save: (n?: string) => {
        const ext = (n ?? first.current.name).split('.').pop()!.toLowerCase();
        return download(SAVE_FORMATS.has(ext) ? ext : 'docx');
      },
      pdf: () => download('pdf'),
      undo: () => cmd('undo'),
      redo: () => cmd('redo'),
    };
  }, []);

  const ooAi = useCallback<OoAiApi>((op, args) => new Promise((resolve, reject) => {
    const win = host.current?.querySelector('iframe')?.contentWindow;
    if (!win || !st.current.ready) { reject(new Error(t('The document is still loading.'))); return; }
    const id = `ai${Date.now().toString(36)}${++seq}`;
    const timer = window.setTimeout(() => { aiCalls.current.delete(id); reject(new Error(t('The document engine did not respond.'))); }, 60_000);
    aiCalls.current.set(id, { resolve, reject, timer });
    win.postMessage({ glHost: 'ai', id, op, args }, '*');
  }), []);

  return (
    <div className={`oo-wrap${aiOpen && mode === 'edit' ? ' with-ai' : ''}`}>
      <div className="oo-host" ref={host} style={{ visibility: phase === 'error' ? 'hidden' : undefined }} />
      {aiOpen && mode === 'edit' && phase !== 'error' && (
        <Suspense fallback={<aside className="ai-panel"><div className="loading">{t('Loading…')}</div></aside>}>
          <AiPanel oo={ooAi} onClose={() => onAiClose?.()} onOpenSettings={() => onAiSettings?.()} />
        </Suspense>
      )}
      {phase === 'loading' && (
        <div className="oo-cover">
          <OpenProgress name={name} stage={stage} hint={fontsBusy ? t('Building the font list of this computer (only after new fonts are installed or the app is updated)…') : undefined} />
        </div>
      )}
      {phase === 'app' && !docReady && <OpenProgressStrip />}
      {phase === 'error' && (
        <div className="oo-cover">
          <div className="status bad">{t('Could not open this document with the new editor: {e}', { e: err })}</div>
          <button className="btn" onClick={fallBackToClassic}>{t('Use the classic editor')}</button>
        </div>
      )}
    </div>
  );
});
