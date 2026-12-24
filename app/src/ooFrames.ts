// Khung trình soạn ONLYOFFICE: dựng trước lúc app rảnh rồi giao cho tài liệu được mở.
//
// Gần hết thời gian mở một tệp Văn bản (2 đến 4 giây) là để nạp khung trình soạn: hơn 200 tệp, trên 20 MB mã.
// Đổi tệp .docx sang dạng của trình soạn chỉ mất khoảng 0,1 giây. Vì vậy:
//   - lúc rảnh, app dựng sẵn MỘT khung chưa có tài liệu, để ẩn; mở tệp thì chuyển khung đó vào thẻ tài liệu và gửi
//     lệnh mở (API chính thức của ONLYOFFICE cho phép: thiếu config.document thì khung chỉ khởi động rồi chờ);
//   - chưa có khung sẵn thì dựng khung ngay, song song với việc đổi định dạng, không đợi đổi xong mới dựng.
// Chuyển khung không phải nạp lại nhờ Element.moveBefore (Chromium 133 trở lên). Máy không có hàm này thì chỉ dùng cách
// dựng song song. Tắt khung dựng sẵn khi cần so sánh hoặc tìm lỗi: localStorage 'gl.oo.spare' = '0'.
import { lang } from './lang';
import { getUserName } from './user';
import { resolveTheme } from './theme';

export interface DocEditor { downloadAs(format?: string): void; destroyEditor(): void }
export interface OoEvent<T = unknown> { data: T }
export type DocsApi = { DocEditor: new (id: string, config: Record<string, unknown>) => DocEditor };
export type FrameEvents = Partial<{
  onAppReady(): void; onDocumentReady(): void;
  onDocumentStateChange(e: OoEvent<boolean>): void;
  onDownloadAs(e: OoEvent<{ url: string; fileType: string }>): void;
  onError(e: OoEvent<{ errorCode: number; errorDescription: string }>): void;
  onWarning(e: OoEvent<{ warningCode: number; warningDescription: string }>): void;
}>;
/** Tài liệu gửi cho khung (phần "document" trong cấu hình của DocsAPI) */
export type OoDocument = { fileType: string; key: string; title: string; url: string; permissions: Record<string, boolean> };
type Mode = 'edit' | 'view';

type Movable = Element & { moveBefore?(node: Node, child: Node | null): void };
const canMove = () => typeof (Element.prototype as Movable).moveBefore === 'function';

let seq = 0;

/** Những thứ khung nhận lúc khởi động và không đổi được về sau: khác đi thì khung dựng sẵn không dùng được nữa */
const uiTheme = () => (resolveTheme() === 'dark' ? 'theme-night' : 'theme-white');
const frameKey = () => `${uiTheme()}|${lang}|${getUserName()}`;

export class OoFrame {
  readonly editor: DocEditor;
  readonly key = frameKey();
  on: FrameEvents = {};
  /** Khung dựng sẵn, được chuyển vào tài liệu này */
  reused = false;
  private readonly born = performance.now();
  private appReady = false;
  private docReady = false;
  private failed = false;
  private doc: OoDocument | null = null;
  private readonly iframe: HTMLIFrameElement;
  private readonly origin: string;

  constructor(api: DocsApi, box: HTMLElement, mode: Mode) {
    const ph = document.createElement('div');
    ph.id = `gl-oo-${Date.now().toString(36)}-${++seq}`;
    box.appendChild(ph);
    this.editor = new api.DocEditor(ph.id, {
      type: 'desktop', width: '100%', height: '100%', documentType: 'word',
      editorConfig: {
        mode, lang: lang === 'vi' ? 'vi' : 'en', region: lang === 'vi' ? 'vi-VN' : 'en-US',
        user: { id: 'gl-user', name: getUserName() },
        coEditing: { mode: 'fast', change: false },
        customization: {
          autosave: true, forcesave: true, compactHeader: true, unit: 'cm', help: false, feedback: false, plugins: false, macros: false, macrosMode: 'disable',
          // Giao diện "Modern" của ONLYOFFICE (có từ bản 9.0): bo góc, phẳng, hợp với khung GreenLight
          uiTheme: uiTheme(),
          features: { spellcheck: { mode: false } },
        },
      },
      events: {
        onAppReady: () => {
          // api.js vừa gửi lệnh "init"; tài liệu đã chờ sẵn thì mở luôn. Khung bị nạp lại giữa chừng cũng vào đây lần nữa.
          this.appReady = true;
          this.on.onAppReady?.();
          if (this.doc && !this.docReady) this.send();
        },
        onDocumentReady: () => { this.docReady = true; this.on.onDocumentReady?.(); },
        onDocumentStateChange: (e: OoEvent<boolean>) => this.on.onDocumentStateChange?.(e),
        onDownloadAs: (e: OoEvent<{ url: string; fileType: string }>) => this.on.onDownloadAs?.(e),
        onError: (e: OoEvent<{ errorCode: number; errorDescription: string }>) => { if (!this.doc) this.failed = true; this.on.onError?.(e); },
        onWarning: (e: OoEvent<{ warningCode: number; warningDescription: string }>) => this.on.onWarning?.(e),
      },
    });
    const f = box.querySelector('iframe');
    if (!f) throw new Error('ONLYOFFICE iframe');
    this.iframe = f;
    this.origin = new URL(f.src, location.href).origin;
  }

  get win(): Window | null { return this.iframe.contentWindow; }
  /** Khung đã khởi động xong (đang chờ hoặc đang mở tài liệu) */
  get started() { return this.appReady; }
  /** Dựng đã 45 giây mà chưa khởi động xong: coi như khung hỏng giữa chừng, chờ thêm cũng không chạy */
  get stalled() { return !this.appReady && performance.now() - this.born > 45_000; }
  /** Khung dựng sẵn còn dùng được: chưa báo lỗi, giao diện / tên người dùng chưa đổi */
  get usable() { return !this.failed && !this.stalled && !this.doc && this.key === frameKey() && this.iframe.isConnected; }

  /** Chuyển khung (đang chạy) sang vùng tài liệu mà không nạp lại */
  moveTo(host: HTMLElement) { (host as Movable).moveBefore!(this.iframe, null); this.reused = true; }

  /** Mở tài liệu; khung chưa khởi động xong thì mở ngay khi xong */
  open(doc: OoDocument) {
    // isForm: api.js tự thêm khi có sẵn document lúc dựng khung (tệp Văn bản thường: false)
    this.doc = { ...doc, isForm: false } as OoDocument;
    if (this.appReady) this.send();
  }
  private send() { this.win?.postMessage(JSON.stringify({ command: 'openDocument', data: { doc: this.doc } }), this.origin); }

  destroy() { this.on = {}; try { this.editor.destroyEditor(); } catch { /* khung đã bị gỡ */ } }
}

/* ---------- Khung dựng sẵn ---------- */
let spare: { frame: OoFrame; box: HTMLElement } | null = null;
let making: Promise<void> | null = null;

function dropSpare() {
  if (!spare) return;
  spare.frame.destroy(); spare.box.remove(); spare = null;
}

/** Máy ít bộ nhớ (vỏ Windows báo số GB): mỗi khung ẩn tốn khoảng 200 MB nên không dựng sẵn */
function enoughMemory() {
  const gb = (window as unknown as { __GL_RAM_GB__?: number }).__GL_RAM_GB__;
  return typeof gb !== 'number' || gb >= 6;
}
let spareOff = false;
/** Khung dựng sẵn không chịu mở tài liệu: từ giờ tới khi khởi động lại app thì dựng khung theo cách cũ */
export function stopSpareFrames() { spareOff = true; dropSpare(); }
function spareAllowed() {
  if (spareOff) return false;
  try { if (localStorage.getItem('gl.oo.spare') === '0') return false; } catch { /* chế độ riêng tư */ }
  return canMove();
}

/**
 * Dựng sẵn một khung (không làm gì nếu đã có hoặc máy không hợp).
 * now: có tệp Văn bản đang được đọc và sẽ dùng khung này ngay, nên không xét dung lượng bộ nhớ.
 */
export function prepareFrame(loadApi: () => Promise<DocsApi>, now = false): Promise<void> {
  if (!spareAllowed() || (!now && !enoughMemory())) return Promise.resolve();
  if (spare && !spare.frame.usable) dropSpare();
  if (spare) return Promise.resolve();
  making ??= loadApi().then((api) => {
    // Khung nằm trong cửa sổ với kích thước thật (trình duyệt ngừng vẽ khung ở ngoài màn hình) nhưng không hiện,
    // không nhận chuột, không giành con trỏ gõ (inert)
    const box = document.createElement('div');
    box.className = 'oo-spare';
    box.setAttribute('aria-hidden', 'true');
    box.inert = true;
    document.body.appendChild(box);
    try { spare = { frame: new OoFrame(api, box, 'edit'), box }; } catch (e) { box.remove(); throw e; }
  }).catch((e: unknown) => { console.warn('onlyoffice spare', e); }).finally(() => { making = null; });
  return making;
}

/** Lấy khung cho một tài liệu: khung dựng sẵn nếu có, không thì dựng khung mới ngay trong vùng tài liệu */
export async function takeFrame(loadApi: () => Promise<DocsApi>, host: HTMLElement, mode: Mode, alive: () => boolean): Promise<OoFrame | null> {
  const api = await loadApi();
  if (making) await making;
  if (!alive()) return null;
  if (mode === 'edit' && spare) {
    const { frame, box } = spare;
    if (frame.usable && canMove()) {
      try { frame.moveTo(host); spare = null; box.remove(); return frame; } catch (e) { console.warn('onlyoffice move', e); }
    }
    dropSpare();
  }
  return new OoFrame(api, host, mode);
}
