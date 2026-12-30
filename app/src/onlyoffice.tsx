// Trình soạn Văn bản dùng lõi ONLYOFFICE chạy ngay trên máy (xem onlyoffice/README.md ở gốc dự án).
//
// App nói chuyện với trình soạn bằng API chính thức của ONLYOFFICE (DocsAPI, qua postMessage), nên khung trình soạn
// có thể nằm ở nguồn (origin) khác app: trong app Windows là http://onlyoffice.greenlight.app/onlyoffice/ (vỏ đặt
// window.__GL_ONLYOFFICE__), khi phát triển là /onlyoffice/ do Vite phục vụ. Web và điện thoại không có lõi này:
// app tự quay về trình xem / trình soạn cũ.
import { OpenProgress, OpenProgressStrip, clearOpenStart } from './openProgress';
import { forwardRef, lazy, Suspense, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { focusMoved, lastClip, setClip } from './appClip';
import { APP_KEYS, combo } from './shortcuts';
import { t } from './i18n';
import { prepareFrame, stopSpareFrames, takeFrame, OoFrame, type DocsApi, type OoDocument } from './ooFrames';
import type { EditorHandle } from './editors';
import type { FormatInfo } from './formats';
import { CURRENT_VERSION } from './update';
import type { OoAiApi } from './AiPanel';

const AiPanel = lazy(() => import('./AiPanel').then((m) => ({ default: m.AiPanel })));

const SHELL_BASE = (window as unknown as { __GL_ONLYOFFICE__?: string }).__GL_ONLYOFFICE__;
export const OO_BASE = (SHELL_BASE || '/onlyoffice/').replace(/\/*$/, '/');
const OO_ABS = new URL(OO_BASE, location.href).href;
const OO_ORIGIN = new URL(OO_ABS).origin;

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

/** Tệp có ảnh chỉ là liên kết tới trang web (không nằm trong tệp) không */
async function hasWebImages(data: ArrayBuffer): Promise<boolean> {
  try {
    const b = new Uint8Array(data);
    if (b[0] === 0x50 && b[1] === 0x4b) {
      const { default: JSZip } = await import('jszip');
      const zip = await JSZip.loadAsync(data);
      for (const f of Object.values(zip.files)) {
        if (/\.rels$/i.test(f.name)) {
          for (const [tag] of (await f.async('string')).matchAll(/<Relationship\b[^>]*>/g)) {
            if (/\bTargetMode\s*=\s*["']External/i.test(tag) && /\/image["']/.test(tag) && /\bTarget\s*=\s*["']\s*(https?|ftp):/i.test(tag)) return true;
          }
        } else if (/^(content|styles)\.xml$/.test(f.name) && /<draw:image\b[^>]*xlink:href\s*=\s*["']\s*https?:/i.test(await f.async('string'))) return true;
      }
      return false;
    }
    // .rtf và trang web lưu thành .doc
    const head = new TextDecoder('latin1').decode(b.subarray(0, 4 << 20));
    return /INCLUDEPICTURE[^{}]{0,60}https?:|<img\b[^>]{0,600}\bsrc\s*=\s*["']?https?:/i.test(head);
  } catch { return false; }
}

/* ---------- DocsAPI ---------- */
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

/**
 * Dựng sẵn một khung trình soạn để tệp Văn bản mở sau đó hiện ngay (xem ooFrames.ts). Chỉ khi máy có lõi.
 * now: đang mở một tệp Văn bản, nội dung chưa đọc xong.
 */
export async function prepareWriter(now = false): Promise<void> {
  if (fallbackClassic || !(await ooInfo())) return;
  await prepareFrame(loadApi, now, blankDocument);
}

let waitingAway = 0;
/**
 * Đang soạn thảo mà dựng thêm một khung thì máy khựng gần một giây: đợi lúc người dùng rời cửa sổ app
 * (sang Explorer, mở hộp thoại chọn tệp...) rồi mới dựng khung cho tệp kế tiếp. Về Trang chủ thì App tự gọi prepareWriter.
 */
function prepareWhenAway() {
  if (waitingAway) return;
  waitingAway = window.setInterval(() => {
    if (document.hasFocus()) return;
    clearInterval(waitingAway); waitingAway = 0;
    void prepareWriter();
  }, 700);
}

async function post(path: string, body?: BodyInit): Promise<Response> {
  // Yêu cầu "đơn giản" (không tiêu đề riêng) để không cần bước kiểm tra CORS trước khi gửi
  const r = await fetch(OO_BASE + path, { method: 'POST', body });
  if (!r.ok) throw new Error((await r.text().catch(() => '')) || `HTTP ${r.status}`);
  return r;
}

/** Tài liệu gửi cho khung trình soạn */
function ooDocument(id: string, title: string, fileType: string, edit: boolean): OoDocument {
  return {
    fileType, key: id, title, url: `${OO_ABS}gl/doc/${id}/Editor.bin`,
    permissions: { edit, download: true, print: true, review: edit, comment: edit, fillForms: edit, modifyContentControl: edit, modifyFilter: edit, chat: false },
  };
}
OoFrame.release = (id) => { void post('gl/close/' + id).catch(() => {}); };
/**
 * Trang trắng cho khung dựng sẵn. Cố ý không ghi kiểu chữ, khoảng tab hay thiết lập nào: trình soạn giữ vài thiết lập (khoảng tab mặc định...)
 * từ tài liệu mở trước cho tài liệu mở sau nếu tệp sau không ghi rõ, nên trang trắng không được mang theo thiết lập riêng.
 */
async function blankDocument(): Promise<OoDocument> {
  const { default: JSZip } = await import('jszip');
  const z = new JSZip(), xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', oox = 'http://schemas.openxmlformats.org/';
  z.file('[Content_Types].xml', `${xml}<Types xmlns="${oox}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  z.file('_rels/.rels', `${xml}<Relationships xmlns="${oox}package/2006/relationships"><Relationship Id="rId1" Type="${oox}officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  z.file('word/document.xml', `${xml}<w:document xmlns:w="${oox}wordprocessingml/2006/main"><w:body><w:p/></w:body></w:document>`);
  const r = await post('gl/open?name=blank.docx', await z.generateAsync({ type: 'arraybuffer' }));
  return ooDocument(((await r.json()) as { id: string }).id, 'blank.docx', 'docx', true);
}

/** Địa chỉ tệp PDF mà khung trình soạn báo khi bấm In: chỉ nhận tệp kết quả của lõi trên máy này (gl/dl/...). */
function printUrl(raw: string): string | null {
  try {
    const u = new URL(raw, OO_ABS);
    return u.origin === OO_ORIGIN && u.pathname.startsWith(new URL(OO_ABS).pathname + 'gl/dl/') ? u.href : null;
  } catch { return null; }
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
  /**
   * Người dùng bấm nút In của ONLYOFFICE (thanh công cụ) hoặc "In vùng chọn": app mở trang In của mình.
   * pdf: tệp trình soạn vừa dựng để in (cả tài liệu, hoặc chỉ vùng chọn); không có thì app tự xuất PDF.
   */
  onPrint?: (pdf?: Promise<ArrayBuffer>) => void;
  flash?: (m: string) => void;
  /** Trợ lý AI (khung bên phải trình soạn) */
  aiOpen?: boolean; onAiClose?: () => void; onAiSettings?: () => void;
}

/** Khung ONLYOFFICE cho một tài liệu Văn bản. ref: lưu (.docx...), xuất PDF, hoàn tác / làm lại. */
export const OnlyofficeDoc = forwardRef<EditorHandle, OnlyofficeProps>(function OnlyofficeDoc({ name, data, mode, onDirty, onSave, onPrint, flash, aiOpen, onAiClose, onAiSettings }, ref) {
  const host = useRef<HTMLDivElement>(null);
  // loading: đang nạp khung trình soạn; app: khung đã hiện (ONLYOFFICE tự báo tiến trình mở tài liệu); error: không mở được
  const [phase, setPhase] = useState<'loading' | 'app' | 'error'>('loading');
  // Bước đang chạy khi mở (thanh tiến trình): chuẩn bị tài liệu (x2t) → nạp trình soạn → dựng tài liệu (thanh mỏng ở trên)
  const [stage, setStage] = useState<'prepare' | 'editor'>('prepare');
  const [docReady, setDocReady] = useState(false);
  // Lõi đang lập danh sách phông chữ của máy (lần đầu chạy, hoặc vừa cài thêm phông): báo để người dùng biết vì sao lâu
  const [fontsBusy, setFontsBusy] = useState(false);
  const [err, setErr] = useState('');
  // Tệp có ảnh liên kết tới trang web: đang chờ người dùng chọn tải hay không
  const [askImages, setAskImages] = useState<((load: boolean) => void) | null>(null);
  const cb = useRef({ onDirty, onSave, onPrint, flash });
  cb.current = { onDirty, onSave, onPrint, flash };
  type Pending = { resolve: (b: ArrayBuffer) => void; reject: (e: Error) => void; timer: number };
  // Lệnh của Trợ lý AI gửi vào khung trình soạn (gl/shim.js) đang chờ trả lời
  const aiCalls = useRef(new Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: number }>());
  // changes: số tin "tài liệu vừa thay đổi" đã nhận từ trình soạn; noFlush: khung trình soạn không trả lời lệnh flush (xem useImperativeHandle)
  const st = useRef<{ frame?: OoFrame; id?: string; ready: boolean; pending?: Pending; changes: number; noFlush?: boolean }>({ ready: false, changes: 0 });
  // Lệnh flush đang chờ khung trình soạn trả lời
  const flushes = useRef(new Map<string, () => void>());
  // Tệp vừa xuất -> số tin thay đổi đã nhận lúc bắt đầu xuất (để biết sau đó tài liệu có đổi nữa không)
  const marks = useRef(new WeakMap<ArrayBuffer, number>());
  // Chỉ mở một lần: sau khi Lưu, app cập nhật doc.data nhưng trình soạn đang giữ bản mới nhất
  const first = useRef({ name, data, mode });

  useEffect(() => {
    const s = st.current;
    const box = host.current!;
    let dead = false;
    const frameWin = () => s.frame?.win ?? null;

    const settle = (fn: (p: Pending) => void) => {
      const p = s.pending;
      if (!p) return;
      s.pending = undefined;
      clearTimeout(p.timer);
      fn(p);
    };
    const fail = (msg: string) => { if (!dead) { setErr(msg); setPhase('error'); } };
    let received = false, watch = 0;

    void (async () => {
      const { name: n0, data: d0, mode: m0 } = first.current;
      const bytes = d0 ?? await (await import('./textfile')).textToDocx('');
      const fileName = sniffName(n0, bytes);
      // Đổi định dạng (x2t) và dựng khung trình soạn chạy song song; khung dựng sẵn từ trước thì chỉ còn chờ đổi định dạng
      const opening = post('gl/open?name=' + encodeURIComponent(fileName), bytes).then((r) => r.json() as Promise<{ id: string }>);
      const linked = hasWebImages(bytes);
      const wire = (f: OoFrame) => {
        s.frame = f;
        f.on = {
          onAppReady: () => { if (!dead && s.id) setPhase('app'); },
          onDocumentReady: () => {
            s.ready = true;
            if (dead) return;
            setPhase('app'); setDocReady(true); clearOpenStart(n0);
            prepareWhenAway();
          },
          onDocumentStateChange: (e) => { if (e.data && s.ready) { s.changes++; cb.current.onDirty?.(); } },
          onDownloadAs: (e) => settle((p) => {
            fetch(e.data.url).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); }).then(p.resolve, p.reject);
          }),
          onError: (e) => {
            const msg = e.data?.errorDescription || t('The document engine reported an error.');
            if (s.pending) settle((p) => p.reject(new Error(msg)));
            else if (!s.ready) { setDocReady(true); fail(msg); }
            else cb.current.flash?.(msg);
          },
          onWarning: (e) => {
            settle((p) => p.reject(new Error(e.data?.warningDescription || t('The document engine reported an error.'))));
          },
        };
        return f;
      };
      const getFrame = async () => {
        const f = await takeFrame(loadApi, box, m0, () => !dead);
        if (!f) return null;
        if (dead) { f.destroy(); return null; }
        return wire(f);
      };
      const framing = getFrame();
      framing.catch(() => {}); // lỗi được báo khi chờ (await) bên dưới
      let opened = await opening;
      if (dead) { void post('gl/close/' + opened.id).catch(() => {}); return; }
      // Ảnh trong tệp chỉ là liên kết tới trang web: lõi không tự tải (người gửi tệp sẽ biết máy nào mở, lúc nào). Không tải mà lưu
      // thì ảnh đó mất, nên hỏi người dùng rồi mới mở.
      if (await linked && !dead) {
        const load = await new Promise<boolean>((answer) => setAskImages(() => answer));
        setAskImages(null);
        if (load && !dead) {
          const again = await post('gl/open?net=1&name=' + encodeURIComponent(fileName), bytes).then((r) => r.json() as Promise<{ id: string }>);
          void post('gl/close/' + opened.id).catch(() => {});
          opened = again;
        }
        if (dead) { void post('gl/close/' + opened.id).catch(() => {}); return; }
      }
      setStage('editor');
      s.id = opened.id;
      const frame = await framing;
      if (dead || !frame) return;
      const doc = ooDocument(opened.id, n0, fileName.split('.').pop()!.toLowerCase(), m0 === 'edit');
      frame.open(doc);
      if (frame.started) setPhase('app');
      // Khung dựng sẵn đã chạy mà 8 giây không nhận tài liệu (shim báo 'opening'): bỏ nó, dựng khung mới như trước đây
      if (frame.reused) {
        let ticks = 0;
        watch = window.setInterval(() => {
          if (dead || received || s.ready) { clearInterval(watch); return; }
          // Chưa khởi động xong thì chờ lâu hơn (tính từ lúc dựng khung): máy chậm, hoặc lần đầu phải lập danh sách phông
          if (!frame.broken && (frame.accepting ? ++ticks < 8 : !frame.stalled)) return;
          clearInterval(watch);
          console.warn('onlyoffice: spare frame did not open the document, using a new one');
          stopSpareFrames();
          frame.destroy(); box.replaceChildren(); setPhase('loading');
          void getFrame().then((f) => f?.open(doc)).catch((e: unknown) => fail(String((e as Error)?.message || e)));
        }, 1000);
      }
    })().catch((e: unknown) => fail(String((e as Error)?.message || e)));

    // Tin từ khung trình soạn (onlyoffice/gl/shim.js): đã có thay đổi, bấm nút Lưu, phím tắt của app
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { glOnlyoffice?: string; key?: string; code?: string; ctrl?: boolean; shift?: boolean; alt?: boolean; id?: string; result?: unknown; error?: string; url?: unknown; clip?: { html?: unknown; text?: unknown } } | null;
      if (!d || typeof d !== 'object' || !d.glOnlyoffice || e.source !== frameWin()) return;
      if (d.glOnlyoffice === 'opening') { if (d.id === s.id) received = true; }
      else if (d.glOnlyoffice === 'changes') { if (s.ready) { s.changes++; cb.current.onDirty?.(); } }
      else if (d.glOnlyoffice === 'flushed' && typeof d.id === 'string') flushes.current.get(d.id)?.();
      else if (d.glOnlyoffice === 'save') cb.current.onSave?.();
      // Chép trong Văn bản: giữ lại để nút Dán ở tài liệu khác và ở Bảng tính dùng được ngay
      else if (d.glOnlyoffice === 'copied' && typeof d.clip?.html === 'string' && typeof d.clip.text === 'string') setClip({ html: d.clip.html, text: d.clip.text });
      else if (d.glOnlyoffice === 'blur') focusMoved();
      else if (d.glOnlyoffice === 'paste') {
        const clip = lastClip();
        if (clip) frameWin()?.postMessage({ glHost: 'paste', clip }, OO_ORIGIN);
        else cb.current.flash?.(t('Press Ctrl+V to paste.'));
      }
      else if (d.glOnlyoffice === 'print') {
        // Nút In của trình soạn: không còn hộp thoại in của trình duyệt (shim.js chặn), app mở trang In với tệp PDF vừa dựng.
        // Chỉ nhận địa chỉ tệp do chính lõi trên máy này phục vụ.
        const url = typeof d.url === 'string' ? printUrl(d.url) : null;
        cb.current.onPrint?.(url ? fetch(url).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); }) : undefined);
      }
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
      clearInterval(watch);
      window.removeEventListener('message', onMsg);
      settle((p) => p.reject(new Error('closed')));
      for (const c of aiCalls.current.values()) { clearTimeout(c.timer); c.reject(new Error('closed')); }
      aiCalls.current.clear();
      for (const done of [...flushes.current.values()]) done();
      s.frame?.destroy();
      s.frame = undefined; s.ready = false;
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
    // Trước khi xuất tệp: bảo trình soạn ghi hết thay đổi đang chờ (onlyoffice/gl/shim.js, lệnh flush). Nhờ vậy mọi tin báo thay đổi
    // tới sau lúc xuất đều là thay đổi thật sau bản xuất, không phải thay đổi cũ ghi muộn (làm thẻ hiện lại dấu chưa lưu ngay sau khi
    // Lưu). Luôn xong, không báo lỗi: khung không trả lời trong 2 giây thì xuất như cũ và từ đó thôi hỏi khung này.
    const flush = () => new Promise<void>((resolve) => {
      const s = st.current, win = s.frame?.win;
      if (!win || !s.ready || s.noFlush) { resolve(); return; }
      const id = `f${Date.now().toString(36)}${++seq}`;
      const done = () => { if (flushes.current.delete(id)) { clearTimeout(timer); resolve(); } };
      const timer = window.setTimeout(() => { s.noFlush = true; done(); }, 2000);
      flushes.current.set(id, done);
      win.postMessage({ glHost: 'flush', id }, OO_ORIGIN);
    });
    const once = (fmt: string) => flush().then(() => new Promise<ArrayBuffer>((resolve, reject) => {
      const s = st.current;
      if (!s.frame || !s.ready) { reject(new Error(t('The document is still loading.'))); return; }
      const timer = window.setTimeout(() => { s.pending = undefined; reject(new Error(t('The document engine did not respond.'))); }, 120_000);
      const mark = s.changes;
      s.pending = { resolve: (b) => { marks.current.set(b, mark); resolve(b); }, reject, timer };
      try { s.frame.editor.downloadAs(fmt); } catch (e) { s.pending = undefined; clearTimeout(timer); reject(e as Error); }
    }));
    // Trình soạn chỉ xuất được một tệp mỗi lúc: các yêu cầu (Lưu, PDF để in, Chia sẻ...) xếp hàng lần lượt
    let queue: Promise<unknown> = Promise.resolve();
    const download = (fmt: string) => {
      const run = queue.then(() => once(fmt));
      queue = run.catch(() => {});
      return run;
    };
    const cmd = (c: string) => st.current.frame?.win?.postMessage({ glHost: c }, OO_ORIGIN);
    return {
      save: (n?: string) => {
        const ext = (n ?? first.current.name).split('.').pop()!.toLowerCase();
        return download(SAVE_FORMATS.has(ext) ? ext : 'docx');
      },
      pdf: () => download('pdf'),
      changedAfter: (data: ArrayBuffer) => { const m = marks.current.get(data); return m !== undefined && st.current.changes !== m; },
      undo: () => cmd('undo'),
      redo: () => cmd('redo'),
    };
  }, []);

  const ooAi = useCallback<OoAiApi>((op, args) => new Promise((resolve, reject) => {
    const win = st.current.frame?.win;
    if (!win || !st.current.ready) { reject(new Error(t('The document is still loading.'))); return; }
    const id = `ai${Date.now().toString(36)}${++seq}`;
    const timer = window.setTimeout(() => { aiCalls.current.delete(id); reject(new Error(t('The document engine did not respond.'))); }, 60_000);
    aiCalls.current.set(id, { resolve, reject, timer });
    win.postMessage({ glHost: 'ai', id, op, args }, OO_ORIGIN);
  }), []);

  return (
    <div className={`oo-wrap${aiOpen && mode === 'edit' ? ' with-ai' : ''}`} data-ready={docReady ? '1' : undefined}>
      <div className="oo-host" ref={host} style={{ visibility: phase === 'error' ? 'hidden' : undefined }} />
      {aiOpen && mode === 'edit' && phase !== 'error' && (
        <Suspense fallback={<aside className="ai-panel"><div className="loading">{t('Loading…')}</div></aside>}>
          <AiPanel oo={ooAi} onClose={() => onAiClose?.()} onOpenSettings={() => onAiSettings?.()} />
        </Suspense>
      )}
      {askImages && (
        <div className="oo-cover">
          <div className="status">{t('This document has pictures that are only links to a website. Load them now? If you do not, they stay blank and are lost when you save the file.')}</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn primary" onClick={() => askImages(true)}>{t('Load pictures')}</button>
            <button className="btn" onClick={() => askImages(false)}>{t('Open without them')}</button>
          </div>
        </div>
      )}
      {phase === 'loading' && !askImages && (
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
