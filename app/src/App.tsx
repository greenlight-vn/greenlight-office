import InkPage from './InkPage';
import { fitWidth } from './mobileGesture';
import { PdfTools, pdfLabels, rotatedPdf } from './PdfTools';
import { setUserName } from './user';
import { ping, deviceId, deviceCode } from './device';
import { GOV_TEMPLATES, type GovTemplate } from './govList';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, lazy, Suspense, Component, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ACCEPT, KIND_META, formatOf, type FormatInfo } from './formats';
import { addRecent, listRecent, loadRecent, recentId, removeRecent, touchRecent, type RecentItem } from './storage';
import { convert, getServer, PUBLIC_SERVER, serverHealth, setServer, getConvertMode, setConvertMode, canConvertOffline, type ConvertMode } from './converter';
import { DocxView, ErrorBox, PdfView, PptxView, SheetView, TextView, pdfToPrintPages, pdfInfo, pdfPageJpeg, type PdfTool, type EditPatch } from './viewers';
import { decodeText, textToDocx } from './textfile';
import { applyEdits, deletePage, movePage, insertBlankPage, flattenPage, hasContent, loadEditFonts, FONT_LABEL, type EditObj, type TextStyle, type FontFamily } from './pdfEdit';
import { saveHighlights, signPdf, listSignatures, drawSignatureStamp, canTokenSign, canVerifySign, listCertificates, tokenSign, verifySignature, type Highlight, type SigInfo, type VerifyResult, type CertInfo, type Rect } from './pdfsign';
import type { EditorHandle, WriterStatus } from './editors';
import type { SlidesAiApi } from './aiSlides';
import { t, lang, setLang, dateLocale, type Lang } from './i18n';
import { OpenProgress, clearOpenStart, markOpenStart } from './openProgress';
import { UpdateCenter } from './UpdateCenter';
import { DocTabs } from './DocTabs';
import { FIRST_DOCS, nextSeq, useTabWindows } from './tabWindows';
import { combo, forwardKeys, PRINT_KEYS, RELOAD_KEYS, shortcutGroups } from './shortcuts';
/** Đang chạy trong app Windows (WebView2): F5 / Ctrl+R sẽ tải lại cả app nên bị chặn */
const IN_SHELL = /GreenLightOffice\//.test(navigator.userAgent);
const AiPanel = lazy(() => import('./AiPanel').then((m) => ({ default: m.AiPanel })));
const AiSettings = lazy(() => import('./AiPanel').then((m) => ({ default: m.AiSettings })));
import { SHARE_APPS, canSystemShare, systemShare, shareTo, type ShareApp } from './share';
import type { SheetPrintOpts } from './xlsxExtras';
import { wheelZoom } from './zoom';
import { usePageTracker, scrollToPage, PageIndicator, type PageState } from './pageIndicator';
import { pagesToPdf, printPages, type PrintPages, CAN_NATIVE_PDF, printTo, layoutPages, selectPages, fitToPrinter, printerPaperFor, printDpi, type Printer, DIRECT_PDF, preferDirect, setPreferDirect, printPdfDirect, directReason } from './print';
import { PrintCard, PrinterSection, SettingsSection, usePrintSetup, usePrinters, chosenPages, SCALE_ICON, ORIENT_ICONS } from './printUi';
import { slidePages, dropSlidePages, type SlidePrint } from './slidePrint';
import { CAN_EDIT, IS_MOBILE_APP, fitPageZoom, mobileHas, mobilePost, rotateScreen } from './mobile';
import { MobileBottomBar, MobileIcon, MobileTopBar, usePinchZoom } from './mobileUi';
import { CURRENT_VERSION, HAS_CUSTOM_FRAME, IS_DESKTOP, IS_LINUX, PLATFORM, SHELL_VERSION, WEB_VERSION, BUILD_DATE, COMPANY, SOURCE_URL, fetchLatest, hasUpdate, cmpVer, sendFeedback, getChannel, setChannel, askUpdate, canGoBack, type Release } from './update';
import './App.css';
import { THEMES, getTheme, setTheme, type ThemeId } from './theme';
import { HAS_DISK, HAS_PICK, pickSavePath, dirName, AUTOSAVE_MS, saveOut, setDocPath, docPath, registerSaver, saverOf, markChanged, autosaveRun, forgetDoc, handOverDoc, openDialogNative, openPathNative, closeAppNow, autosaveLeftovers, autosaveRead, autosaveDelete, autosaveOpenFolder, getAutosave, setAutosave, AUTOSAVE_DIR, type AutosaveFile } from './disk';
import { HomeDashboard } from './HomeDashboard';
import { OnlyofficeDoc, useOnlyoffice, isOoWriter, ooInfo, prepareWriter, OO_BASE } from './onlyoffice';
import { opensForEditing, warmUpEditors, warmUpFor } from './openMode';
import { parseSheet } from './sheetParse';

// Trình soạn thảo khá nặng: chỉ tải khi người dùng thật sự sửa/tạo tài liệu
const SheetEditor = lazy(() => import('./editors').then((m) => ({ default: m.SheetEditor })));
const WriterEditor = lazy(() => import('./editors').then((m) => ({ default: m.WriterEditor })));
const ImageWindow = lazy(() => import('./ImageWindow').then((m) => ({ default: m.ImageWindow })));
const ArchiveWindow = lazy(() => import('./ArchiveWindow').then((m) => ({ default: m.ArchiveWindow })));

export interface OpenDoc {
  id: string; name: string; data?: ArrayBuffer; fmt: FormatInfo;
  mode: 'view' | 'edit'; dirty?: boolean; loading?: boolean; openAi?: boolean;
  /** Mở thẳng vào trình soạn (không qua dạng xem trước): trình soạn không mở được thì lặng lẽ quay về dạng xem */
  direct?: boolean;
  /** Số thứ tự tạo (nextSeq): vùng tài liệu xếp theo số này, không theo thứ tự thẻ, để đổi chỗ thẻ không làm khung soạn thảo nạp lại */
  seq: number;
  /** Đang được chuyển sang cửa sổ khác: thẻ tạm ẩn, cửa sổ kia nhận xong mới bỏ hẳn (tabWindows.ts) */
  moving?: boolean;
  /** Nhận từ cửa sổ khác lúc còn thay đổi chưa lưu: nội dung này chưa có trên đĩa */
  carryDirty?: boolean;
}
let newCounter = 1;

/* ---------- Icon (tự vẽ, không dùng icon của Microsoft) ---------- */
const P: Record<string, string> = {
  rotateLeftPdf: 'M4 10a8 8 0 1 1 0 5M4 3v7h7M9 9h6v7H9z',
  rotatePdf: 'M20 10a8 8 0 1 0 0 5M20 3v7h-7M9 9h6v7H9z',
  mergePdf: 'M3 2h7v8H3zM14 2h7v8h-7zM6 11v3h12v-3M12 14v3M8 17h8v5H8z',
  pdfText: 'M5 6V4h14v2M12 4v16M9 20h6',
  pdfEditText: 'M4 6V4h10v2M9 4v12M7 16h4M14 20l1-4 5-5 3 3-5 5z',
  pdfImage: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 9.5a1 1 0 1 0 .01 0',
  pdfCover: 'M3 6h4M10 6h4M17 6h4M3 18h4M10 18h4M17 18h4M5 10h14v4H5z',
  pdfPageDel: 'M6 3h8l4 4v14H6zM14 3v4h4M9.5 11.5l5 5M14.5 11.5l-5 5',
  pdfPageAdd: 'M6 3h8l4 4v14H6zM14 3v4h4M12 11v6M9 14h6',
  pdfPageUp: 'M6 3h8l4 4v14H6zM14 3v4h4M12 18v-7M9 13.5l3-3 3 3',
  pdfPageDown: 'M6 3h8l4 4v14H6zM14 3v4h4M12 11v7M9 15.5l3 3 3-3',
  pdfFlatten: 'M4 4h16v16H4zM4 15l4-4 4 4 3-3 5 5M8 8h.01',
  open: 'M3 7h6l2 2h10v10H3z',
  save: 'M5 3h11l3 3v15H5zM8 3v6h8V3M8 21v-7h8v7',
  saveas: 'M5 3h11l3 3v7M5 3v18h7M8 3v6h8V3M15 21l6-6-2-2-6 6v2z',
  print: 'M7 9V3h10v6M5 9h14v8H5zM7 14h10v7H7z',
  zoomIn: 'M10 4a6 6 0 1 1 0 12 6 6 0 0 1 0-12zM20 20l-5.5-5.5M10 7v6M7 10h6',
  zoomOut: 'M10 4a6 6 0 1 1 0 12 6 6 0 0 1 0-12zM20 20l-5.5-5.5M7 10h6',
  fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  full: 'M3 5h18v12H3zM8 21h8M12 17v4',
  close: 'M6 6l12 12M18 6L6 18',
  home: 'M3 11l9-7 9 7M5 10v10h14V10',
  new: 'M6 3h8l4 4v14H6zM14 3v4h4M12 11v6M9 14h6',
  gear: 'M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2',
  info: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 11v6M12 7v1',
  undo: 'M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10h-3',
  redo: 'M15 7l5 5-5 5M20 12H9a5 5 0 0 0 0 10h3',
  recent: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 7v5l3 3',
  help: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17v.5',
  exit: 'M14 4h6v16h-6M10 8l-4 4 4 4M6 12h10',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  feedback: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5',
  share: 'M15 5a2 2 0 1 0 4 0a2 2 0 1 0-4 0M5 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0M15 19a2 2 0 1 0 4 0a2 2 0 1 0-4 0M8.7 11l6.6-4.2M8.7 13l6.6 4.2',
  pdf: 'M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h4',
  highlight: 'M14 4l6 6-8 8H6v-6zM6 18l-2 2M11 7l6 6M3 21h8',
  eraser: 'M8 20l-4-4L14 6l6 6-8 8zM20 20h-9M9 11l6 6',
  sign: 'M3 17c3-1 4-5 6-5s1 5 3 5 3-3 4-3 1 2 3 2M3 21h18M15 3l3 3-7 7H8v-3z',
  usbkey: 'M9 3h6v5H9zM7 8h10v7a5 5 0 0 1-10 0zM12 13v3M10.5 5h0M13.5 5h0',
  rotateLeft: 'M4 10a8 8 0 1 1 0 5M4 3v7h7',
  rotateRight: 'M20 10a8 8 0 1 0 0 5M20 3v7h-7',
  flipH: 'M12 3v18M8 7l-5 5 5 5zM16 7l5 5-5 5z',
  flipV: 'M3 12h18M7 8l5-5 5 5zM7 16l5 5 5-5z',
  crop: 'M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14',
  resize: 'M4 14v6h6M20 10V4h-6M14 10l6-6M10 14l-6 6',
  adjust: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  bgRemove: 'M4 4h16v16H4zM4 12h8v8H4zM12 4h8v8h-8z',
  frame: 'M3 5h18v14H3zM7 9h10v6H7z',
  reset: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
  extract: 'M12 3v12M8 11l4 4 4-4M4 17v3h16v-3',
  extractAll: 'M4 7h16v12H4zM9 7V4h6v3M12 10v6M9.5 13.5 12 16l2.5-2.5',
  addFile: 'M6 3h8l4 4v14H6zM14 3v4h4M12 11v6M9 14h6',
  folderAdd: 'M3 6h6l2 2h10v11H3zM12 11v5M9.5 13.5h5',
  trash: 'M4 6h16M7 6l1 14h8l1-14M9 6V3h6v3M10 10v7M14 10v7',
  archive: 'M4 4h16v16H4zM10 4v16M9 8h2M9 12h2M9 16h2',
};
export type IconName = keyof typeof P;
export function Icon({ n, s = 20 }: { n: IconName; s?: number }) {
  return <svg data-command={n} width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round"><path d={P[n]} /></svg>;
}
export function FileBadge({ fmt, size = 28 }: { fmt: FormatInfo; size?: number }) {
  const m = KIND_META[fmt.kind];
  return <span className="badge" style={{ background: m.color, width: size, height: size, fontSize: m.letter.length > 1 ? size * 0.3 : size * 0.5 }}>{m.letter}</span>;
}
export const download = (data: ArrayBuffer, name: string, type = 'application/octet-stream') => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
/** In một file PDF bằng hộp thoại in của trình duyệt (giữ nguyên bố cục trang). */
function printPdf(pdf: ArrayBuffer) {
  const url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0';
  f.src = url;
  f.onload = () => { try { f.contentWindow?.focus(); f.contentWindow?.print(); } catch { window.open(url); } setTimeout(() => { f.remove(); URL.revokeObjectURL(url); }, 60000); };
  document.body.appendChild(f);
}
export const fmtSize = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1048576).toFixed(1)} MB`);

/* ======================================================================= */
export default function App() {
  // Cửa sổ mở ra để nhận một thẻ kéo từ cửa sổ khác thì có sẵn thẻ chờ ngay từ đầu (FIRST_DOCS)
  const [docs, setDocs] = useState<OpenDoc[]>(FIRST_DOCS);
  const [active, setActive] = useState<string>(FIRST_DOCS[0]?.id ?? 'home');
  const [recent, setRecent] = useState<RecentItem[]>(listRecent());
  const [toast, setToast] = useState('');
  const [dragging, setDragging] = useState(false);
  const [qatEl, setQatEl] = useState<HTMLDivElement | null>(null);
  // Vỏ báo sẵn cửa sổ đang phóng to hay không (cửa sổ tách ra từ một thẻ thì không phóng to)
  const [winMax, setWinMax] = useState(() => (window as unknown as { __GL_MAXIMIZED__?: boolean }).__GL_MAXIMIZED__ !== false);
  const showWinCtrls = HAS_CUSTOM_FRAME || (import.meta.env.DEV && new URLSearchParams(location.search).has('frame'));
  const winCmd = (type: string) => {
    const wv = (window as unknown as { chrome?: { webview?: { postMessage(m: string): void } } }).chrome?.webview;
    wv?.postMessage(JSON.stringify({ type }));
  };
  const input = useRef<HTMLInputElement>(null);
  const docsRef = useRef(docs);
  docsRef.current = docs;

  const flash = useCallback((m: string) => { setToast(m); setTimeout(() => setToast(''), 3500); }, []);

  // Tệp đang mở / đang nạp: mở lại đúng tệp đó chỉ chuyển sang thẻ đã có (tránh mở trùng khi ấn liên tiếp).
  // Có đường dẫn thì so đường dẫn: hai tệp trùng tên ở hai thư mục là hai tệp, phải mở được cả hai.
  const opening = useRef(new Set<string>());
  const openPending = useCallback(async (
    name: string,
    load: () => Promise<ArrayBuffer | undefined>,
    opts?: { fromRecent?: boolean; recentId?: string; path?: string },
  ) => {
    const fmt = formatOf(name);
    if (!fmt) { flash(t('Unsupported file type: "{name}"', { name })); return; }
    const key = (opts?.path ?? name).toLowerCase();
    const open = docsRef.current.find((d) => {
      const p = docPath(d.id);
      return p && opts?.path ? p.toLowerCase() === key : d.name.toLowerCase() === name.toLowerCase() && !d.loading;
    });
    if (open || opening.current.has(key)) {
      // Thẻ đang trên đường sang cửa sổ khác (đang ẩn) thì không bật lên
      if (open && !open.moving) setActive(open.id);
      flash(t('"{name}" is already open', { name }));
      return;
    }
    opening.current.add(key);
    markOpenStart(name);
    const tempId = `load:${key}:${Date.now()}`;
    // App di động: mọi tệp mở ở chế độ xem trước, bấm Chỉnh sửa mới vào trình soạn (kể cả bảng tính)
    const mode = fmt.engine === 'sheet' && !IS_MOBILE_APP ? 'edit' : 'view';
    setDocs((d) => [...d, { id: tempId, name, fmt, mode, loading: true, seq: nextSeq() }]);
    setActive(tempId);
    ping('open', (name.split('.').pop() || 'other').toLowerCase());
    // Chuẩn bị trình soạn trong lúc nội dung tệp còn đang được đọc
    if (!IS_MOBILE_APP) warmUpFor(fmt);
    try {
      const data = await load();
      if (!data) {
        setDocs((d) => d.filter((x) => x.id !== tempId));
        setActive((cur) => (cur === tempId ? 'home' : cur));
        if (opts?.fromRecent && opts.recentId) {
          flash(t('The file is no longer cached. Please open it again from your computer.'));
          await removeRecent(opts.recentId);
          setRecent(listRecent());
        }
        return;
      }
      let id = recentId(name, data.byteLength, opts?.path);
      // Mở lại tệp gốc sau khi đã Lưu Như sang chỗ khác: thẻ cũ còn giữ mã này. Trùng mã thì Lưu sẽ ghi nhầm tệp và đóng một thẻ mất cả hai.
      if (docsRef.current.some((d) => d.id === id)) id += `#${Date.now().toString(36)}`;
      // Bảng tính: đọc tệp ở luồng phụ ngay, song song với việc dựng cửa sổ tài liệu
      if (mode === 'edit' && !/\.(xls|xlt|xlsb|ods)$/i.test(name)) void parseSheet(data, name).catch(() => {});
      // Tệp mở từ máy (bấm đúp, hộp thoại Mở): nhớ đường dẫn để Lưu ghi đè đúng tệp gốc
      setDocPath(id, opts?.path);
      // App máy tính: mở là sửa được ngay, không qua bước "Cho phép Soạn thảo" (xem openMode.ts)
      const direct = mode === 'view' && await opensForEditing(fmt, data);
      setDocs((d) => d.map((x) => (x.id === tempId ? { ...x, id, data, loading: false, ...(direct ? { mode: 'edit' as const, direct: true } : {}) } : x)));
      setActive((cur) => (cur === tempId ? id : cur));
      if (opts?.fromRecent) {
        setRecent(touchRecent(opts.recentId ?? id));
      } else {
        void addRecent(name, data, opts?.path, true).catch(() => {});
        setRecent(listRecent());
      }
    } catch (e) {
      setDocs((d) => d.filter((x) => x.id !== tempId));
      setActive((cur) => (cur === tempId ? 'home' : cur));
      clearOpenStart(name);
      flash(String((e as Error).message || e));
    } finally {
      opening.current.delete(key);
    }
  }, [flash]);

  const openData = useCallback(async (name: string, data: ArrayBuffer) => {
    await openPending(name, async () => data);
  }, [openPending]);

  const openFiles = useCallback(async (files: FileList | File[]) => {
    await Promise.all(Array.from(files).map((f) => openPending(f.name, () => f.arrayBuffer())));
  }, [openPending]);
  const openDialog = useCallback(() => { if (!openDialogNative()) input.current?.click(); }, []);
  // App máy tính: mở tệp được bấm đúp trong Explorer / "Mở bằng GreenLight Office"
  useEffect(() => {
    const wv = (window as unknown as { chrome?: { webview?: { postMessage(m: unknown): void; addEventListener(t: string, h: (e: MessageEvent) => void): void; removeEventListener(t: string, h: (e: MessageEvent) => void): void } } }).chrome?.webview;
    if (!wv) return;
    // Tệp vỏ app đang đọc (gửi "open-file-start" trước khi đọc xong): thẻ tài liệu và thanh tiến trình hiện ngay,
    // nội dung tới sau trong "open-file" cùng mã "ref"
    const waiting = new Map<string, { resolve: (b: ArrayBuffer | undefined) => void; reject: (e: Error) => void }>();
    const h = (e: MessageEvent) => {
      const m = e.data as { type?: string; name?: string; data?: string; token?: string; url?: string; path?: string; maximized?: boolean; ref?: string; error?: string };
      if (m?.type === 'win-state') { setWinMax(!!m.maximized); return; }
      // Mục "In" ở menu chuột phải của WebView2 (vỏ Windows đổi nó thành lệnh này): mở trang In của tài liệu đang xem, như Ctrl+P
      if (m?.type === 'print-request') { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', code: 'KeyP', ctrlKey: true, bubbles: true, cancelable: true })); return; }
      // App di động: bấm "Tạo mới" ở màn hình chính Flutter
      // App di động: nút Back của Android khi đang xem tài liệu = đóng tài liệu (hỏi lưu nếu có thay đổi)
      if (m?.type === 'mobile-back') { if (activeRef.current !== 'home') closeRef.current(activeRef.current); return; }
      if (m?.type === 'mobile-new') { const k = (m as { kind?: string }).kind; if (k === 'writer' || k === 'sheets' || k === 'slides') newDocRef.current(k); return; }
      if (m?.type === 'open-file-fail' && typeof m.ref === 'string') {
        waiting.get(m.ref)?.reject(new Error(m.error || t("Can't open the file")));
        waiting.delete(m.ref);
        return;
      }
      if (!m?.name) return;
      if (m.type === 'open-file-start' && typeof m.ref === 'string') {
        const ref = m.ref;
        void openPending(m.name, () => new Promise<ArrayBuffer | undefined>((resolve, reject) => {
          waiting.set(ref, { resolve, reject });
          // Vỏ app không gửi nội dung tới (lỗi đọc tệp đã báo bằng hộp thoại riêng): đóng thẻ chờ sau 2 phút
          setTimeout(() => { if (waiting.delete(ref)) resolve(undefined); }, 120_000);
        }), { path: m.path });
        return;
      }
      if (m.type === 'open-file' && typeof m.data === 'string' && typeof m.ref === 'string') {
        // Không còn chờ: tệp này đang mở sẵn (đã báo khi nhận "open-file-start") hoặc đã quá hạn
        const w = waiting.get(m.ref);
        if (!w) return;
        waiting.delete(m.ref);
        void fetch('data:application/octet-stream;base64,' + m.data).then((r) => r.arrayBuffer()).then(w.resolve, w.reject);
        return;
      }
      if (m.type === 'open-file-ref' && (typeof m.url === 'string' || typeof m.token === 'string')) {
        void openPending(m.name, async () => {
          const res = await fetch(m.url || `/__local_file__/${encodeURIComponent(m.token!)}`, { cache: 'no-store' });
          if (!res.ok) throw new Error(t("Can't open the file"));
          return res.arrayBuffer();
        }, { path: m.path });
      } else if (m.type === 'open-file' && typeof m.data === 'string') {
        void openPending(m.name, async () => {
          const res = await fetch('data:application/octet-stream;base64,' + m.data);
          return res.arrayBuffer();
        }, { path: m.path });
      }
    };
    wv.addEventListener('message', h);
    wv.postMessage('{"type":"app-ready"}');
    return () => wv.removeEventListener('message', h);
  }, [openPending]);

  // Tệp gần đây có đường dẫn: mở lại bản mới nhất trên đĩa (để Lưu ghi đè đúng tệp); tệp không còn thì mở bản đã lưu đệm
  const openRecent = async (r: RecentItem) => {
    if (r.path) {
      const open = docsRef.current.find((d) => docPath(d.id)?.toLowerCase() === r.path!.toLowerCase());
      if (open) { setActive(open.id); return; }
      if (await openPathNative(r.path)) return;
    }
    await openPending(r.name, () => loadRecent(r.id), { fromRecent: true, recentId: r.id });
  };

  const newDoc = useCallback((kind: 'writer' | 'sheets' | 'slides' | 'archive') => {
    if (!mobileHas('create')) return;
    const name = kind === 'writer' ? t('Document{n}.docx', { n: newCounter++ })
      : kind === 'slides' ? t('Presentation{n}.pptx', { n: newCounter++ })
      : kind === 'archive' ? t('Archive{n}.zip', { n: newCounter++ })
      : t('Book{n}.xlsx', { n: newCounter++ });
    const id = `new:${name}:${Date.now()}`;
    setDocs((d) => [...d, { id, name, fmt: formatOf(name)!, mode: 'edit', seq: nextSeq() }]);
    setActive(id);
    ping('open', kind === 'writer' ? 'new-doc' : kind === 'slides' ? 'new-presentation' : kind === 'archive' ? 'new-archive' : 'new-sheet');
  }, []);

  /** Mẫu văn bản hành chính: mở thành tài liệu mới chưa lưu (bấm Lưu mới hỏi nơi lưu) */
  const newFromTemplate = useCallback(async (tpl: GovTemplate) => {
    if (!mobileHas('create')) return;
    try {
      const data = await (await import('./govTemplates')).buildGovTemplate(tpl.id);
      const name = `${t(tpl.label)} ${newCounter++}.docx`, id = `new:${name}:${Date.now()}`;
      setDocs((d) => [...d, { id, name, fmt: formatOf(name)!, data, mode: 'edit', seq: nextSeq() }]);
      setActive(id);
      ping('open', 'new-doc');
    } catch (e) { flash(String((e as Error).message || e)); }
  }, [flash]);

  const activeRef = useRef(active);
  activeRef.current = active;
  const closeRef = useRef<(id: string) => void>(() => {});
  const newDocRef = useRef(newDoc);
  newDocRef.current = newDoc;
  // App di động: báo cho vỏ Flutter biết đang ở trang chủ hay đang xem tài liệu (vỏ có màn hình chính riêng)
  useEffect(() => { if (IS_MOBILE_APP) mobilePost({ type: 'mobile-view', view: active === 'home' ? 'home' : 'doc', open: docs.length }); }, [active, docs.length]);

  // Không có gì thay đổi (ví dụ báo "đã sửa" khi tệp đã đánh dấu chưa lưu): giữ nguyên danh sách để React không vẽ lại cả app
  const patchDoc = useCallback((id: string, p: Partial<OpenDoc>) => setDocs((d) => {
    const cur = d.find((x) => x.id === id);
    if (!cur || (Object.keys(p) as (keyof OpenDoc)[]).every((k) => Object.is(cur[k], p[k]))) return d;
    return d.map((x) => (x === cur ? { ...x, ...p } : x));
  }), []);

  /* ----- Đóng tài liệu / đóng app: hỏi Lưu - Không lưu - Hủy cho từng tệp chưa lưu (như Microsoft Office) ----- */
  const [pendingClose, setPendingClose] = useState<OpenDoc | null>(null);
  const [closeBusy, setCloseBusy] = useState(false);
  // Đang đóng cả app (bấm X): trả lời xong tệp này thì hỏi tiếp tệp chưa lưu kế tiếp, hết thì đóng app
  const quitting = useRef(false);
  // handOver: tài liệu đã chuyển sang cửa sổ khác, bản tự động lưu của nó do cửa sổ kia dùng tiếp nên không xóa
  const removeDoc = useCallback((id: string, handOver = false) => {
    if (handOver) handOverDoc(id); else forgetDoc(id);
    const rest = docsRef.current.filter((x) => x.id !== id);
    docsRef.current = rest;
    setDocs((d) => d.filter((x) => x.id !== id));
    const shown = rest.filter((x) => !x.moving);
    // App di động: đóng tài liệu là về màn hình chính (không nhảy sang tài liệu khác đang mở)
    setActive((cur) => (cur === id ? (shown.length && !IS_MOBILE_APP ? shown[shown.length - 1].id : 'home') : cur));
  }, []);
  // Đổi chỗ thẻ, kéo thẻ ra thành cửa sổ riêng, nhận thẻ từ cửa sổ khác (app Windows)
  const tabWin = useTabWindows({ docs, docsRef, setDocs, setActive, removeDoc, flash });
  const shownDocs = useMemo(() => docs.filter((d) => !d.moving), [docs]);
  // Vùng tài liệu luôn theo thứ tự tạo: đổi chỗ thẻ không làm trình duyệt dời khung soạn thảo (dời là khung nạp lại, mất nội dung)
  const slots = useMemo(() => [...docs].sort((a, b) => a.seq - b.seq), [docs]);
  useEffect(() => {
    const shell = window as Window & { greenLightCheckClose?: () => boolean };
    // Vỏ Windows gọi khi người dùng bấm X: true = còn tệp chưa lưu, app tự hỏi rồi gọi closeAppNow()
    shell.greenLightCheckClose = () => {
      // Còn thẻ đang chuyển sang cửa sổ khác: chờ xong đã, đóng lúc này thì cửa sổ kia chưa kịp nhận
      if (docsRef.current.some((d) => d.moving)) { flash(t('A tab is being moved to another window. Please try again in a moment.')); return true; }
      const pending = docsRef.current.find((d) => d.dirty && saverOf(d.id));
      if (!pending) return false;
      if (!document.querySelector('dialog[open]')) {
        quitting.current = true;
        setActive(pending.id);
        setPendingClose(pending);
      }
      return true;
    };
    return () => { delete shell.greenLightCheckClose; };
  }, []);
  const closeDoc = (id: string, discard = false) => {
    const doc = docsRef.current.find((x) => x.id === id);
    if (!discard && doc?.dirty) {
      if (saverOf(id)) { quitting.current = false; setActive(id); setPendingClose(doc); return; }
      if (!confirm(t('"{name}" has unsaved changes. Close anyway?', { name: doc.name }))) return;
    }
    removeDoc(id);
  };
  closeRef.current = (id: string) => closeDoc(id);
  const answerClose = async (how: 'save' | 'discard' | 'cancel') => {
    const doc = pendingClose;
    if (!doc || closeBusy) return;
    if (how === 'cancel') { quitting.current = false; setPendingClose(null); return; }
    if (how === 'save') {
      setCloseBusy(true);
      let ok = false;
      try { ok = !!(await saverOf(doc.id)?.save()); } catch { ok = false; }
      setCloseBusy(false);
      // Chưa lưu được hoặc hủy hộp thoại Lưu: giữ nguyên hộp hỏi để chọn lại
      if (!ok) return;
    }
    removeDoc(doc.id);
    if (!quitting.current) { setPendingClose(null); return; }
    const next = docsRef.current.find((d) => d.dirty && saverOf(d.id));
    if (next) { setActive(next.id); setPendingClose(next); }
    else { setPendingClose(null); closeAppNow(); }
  };

  // Tự động lưu: cứ 2 phút ghi bản hiện tại của các tài liệu có thay đổi vào thư mục AutoSave (không đụng tệp gốc)
  useEffect(() => {
    if (!HAS_DISK) return;
    const tm = setInterval(() => { void autosaveRun(docsRef.current.filter((d) => d.dirty && !d.loading).map((d) => d.id)); }, AUTOSAVE_MS);
    return () => clearInterval(tm);
  }, []);
  // Lần chạy trước tắt đột ngột: còn bản tự động lưu thì hỏi khôi phục
  const [leftovers, setLeftovers] = useState<AutosaveFile[]>([]);
  useEffect(() => { void autosaveLeftovers().then(setLeftovers); }, []);
  // Nạp sẵn mã trình soạn lúc app rảnh để lần mở tệp đầu tiên nhanh như các lần sau
  useEffect(() => { warmUpEditors(() => import('./editors'), () => docsRef.current.length > 0, () => listRecent().map((r) => r.name)); }, []);
  // Về Trang chủ (thường là để chọn tệp khác): chuẩn bị sẵn khung cho tệp Văn bản kế tiếp. Tính cả khi tệp Văn bản cuối cùng vừa đóng.
  const usedWriter = useRef(false);
  if (docs.some((d) => d.fmt.kind === 'writer')) usedWriter.current = true;
  useEffect(() => {
    if (active !== 'home' || IS_MOBILE_APP || !usedWriter.current) return;
    // Mỗi khung dựng sẵn tốn khoảng 200 MB: đang mở nhiều cửa sổ thì không dựng sẵn ở từng cửa sổ
    const tm = setTimeout(() => { if (tabWin.windows() < 2) void prepareWriter(); }, 600);
    return () => clearTimeout(tm);
  }, [active]);
  const recover = async (f: AutosaveFile) => {
    try {
      const data = await autosaveRead(f.file);
      const dot = f.name.lastIndexOf('.');
      const name = (dot > 0 ? f.name.slice(0, dot) : f.name) + ` (${t('Recovered')})` + (dot > 0 ? f.name.slice(dot) : '');
      await openPending(name, async () => data);
      autosaveDelete(f.file);
      setLeftovers((l) => l.filter((x) => x.file !== f.file));
    } catch (e) { flash(String((e as Error).message || e)); }
  };

  const changeLang = (l: Lang) => {
    if (l === lang) return;
    if (docs.some((d) => d.dirty) && !confirm(t('Open documents have unsaved changes. Change language anyway?'))) return;
    setLang(l);
  };

  // Phím tắt chung giống Office (danh sách đầy đủ: shortcuts.ts, Tệp > Trợ giúp)
  const [homePage, setHomePage] = useState<{ page: BsPage; n: number }>({ page: 'home', n: 0 });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const c = combo(e);
      // F5 / Ctrl+R tải lại cả app (mất tài liệu đang mở): chặn trong app Windows
      if (IN_SHELL && RELOAD_KEYS.has(c)) { e.preventDefault(); return; }
      const list = docsRef.current;
      const ids = ['home', ...list.filter((d) => !d.moving).map((d) => d.id)];
      if (c === 'Ctrl+O' || c === 'Ctrl+F12') { e.preventDefault(); openDialog(); }
      else if ((c === 'Ctrl+W' || c === 'Ctrl+F4') && active !== 'home') { e.preventDefault(); closeDoc(active); }
      else if (c === 'Ctrl+N') {
        // Như Office: Ctrl+N tạo tệp mới cùng loại với tệp đang mở (Word → văn bản, Excel → bảng tính...)
        e.preventDefault();
        const k = list.find((d) => d.id === active)?.fmt.kind;
        newDoc(k === 'sheets' || k === 'slides' ? k : 'writer');
      }
      else if (c === 'Ctrl+Tab' || c === 'Ctrl+Shift+Tab') {
        e.preventDefault();
        const i = Math.max(0, ids.indexOf(active));
        setActive(ids[(i + (e.shiftKey ? ids.length - 1 : 1)) % ids.length]);
      }
      else if (c === 'F1') { e.preventDefault(); helpToKeys = true; setActive('home'); setHomePage((h) => ({ page: 'help', n: h.n + 1 })); }
      else if (c === 'Alt+F' && active === 'home') { e.preventDefault(); setHomePage((h) => ({ page: 'home', n: h.n + 1 })); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, docs]);

  // Ctrl+P / Ctrl+Shift+P: không bao giờ để WebView2 tự mở hộp thoại in của trình duyệt / hệ thống (nó in chính giao diện app).
  // Màn hình nào có thứ để in thì tự mở trang In của app (Tệp > In) bằng trình xử lý phím riêng của nó.
  useEffect(() => {
    const noBrowserPrint = (e: KeyboardEvent) => { if (PRINT_KEYS.has(combo(e))) e.preventDefault(); };
    window.addEventListener('keydown', noBrowserPrint, true);
    return () => window.removeEventListener('keydown', noBrowserPrint, true);
  }, []);

  // Ribbon hẹp hơn cửa sổ: lăn chuột để cuộn ngang (thanh cuộn được ẩn cho gọn như Office)
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      const rb = (e.target as Element).closest?.('.ribbon-body');
      if (rb && rb.scrollWidth > rb.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { rb.scrollLeft += e.deltaY; e.preventDefault(); }
    };
    document.addEventListener('wheel', onWheel, { passive: false });
    return () => document.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (docs.some((d) => d.dirty)) e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [docs]);

  const cur = docs.find((d) => d.id === active);
  const title = cur ? `${cur.name} - ${t(KIND_META[cur.fmt.kind].name)}` : 'GreenLight Office';
  useEffect(() => { document.title = title; }, [title]);

  const shared = { recent, onRecent: openRecent, onNew: newDoc, onTemplate: newFromTemplate, onOpen: openDialog, onLang: changeLang,
    onRemoveRecent: async (r: RecentItem) => { await removeRecent(r.id); setRecent(listRecent()); } };

  return (
    <div className="app"
      // Chỉ hiện "Thả tệp vào đây" khi kéo TỆP từ ngoài vào; kéo chữ/ảnh trong tài liệu thì để trình soạn thảo xử lý.
      // Rời cửa sổ (relatedTarget null) hoặc thả/kết thúc kéo ở bất kỳ đâu thì tắt, tránh lớp phủ kẹt lại giữa trang.
      onDragOver={(e) => { if (!Array.from(e.dataTransfer.types).includes('Files')) return; e.preventDefault(); if (!dragging) setDragging(true); }}
      onDragLeave={(e) => { if (!e.relatedTarget || !(e.currentTarget as Node).contains(e.relatedTarget as Node)) setDragging(false); }}
      onDragEnd={() => setDragging(false)}
      onDrop={(e) => { setDragging(false); if (!e.dataTransfer.files.length) return; e.preventDefault(); openFiles(e.dataTransfer.files); }}>
      <input ref={input} type="file" accept={ACCEPT} multiple hidden onChange={(e) => { if (e.target.files) openFiles(e.target.files); e.target.value = ''; }} />

      {/* Thanh trên cùng (một hàng): biểu tượng + Truy nhập Nhanh + các thẻ tài liệu | cập nhật, ngôn ngữ, nút cửa sổ */}
      <header className="titlebar" onMouseDown={(e) => {
        if (!HAS_CUSTOM_FRAME || e.button !== 0) return;
        if ((e.target as Element).closest('button, a, input, select, .doc-tab, .lang-switch, .upd-bell, .theme-menu, .win-ctrls')) return;
        e.preventDefault();
        if (!winMax && e.clientY <= 4) winCmd('win-resize-top');
        else if (e.detail >= 2) winCmd('win-maximize');
        else winCmd('win-drag');
      }}>
        <img className="logo" src="logo-mark.png" alt="GreenLight Office" />
        <div className="qat" ref={setQatEl} title={t('Customize Quick Access Toolbar')} />
        <DocTabs docs={shownDocs} active={active} onSelect={setActive} onClose={closeDoc}
          onMove={IS_MOBILE_APP ? undefined : tabWin.moveTab} onDetach={tabWin.detachTab} manyWindows={() => tabWin.windows() > 1} dropAt={tabWin.dropAt} />
        {/* Cài bản mới sẽ đóng mọi cửa sổ của app: tính cả tệp chưa lưu ở cửa sổ khác */}
        {IS_DESKTOP && <UpdateCenter hasUnsaved={() => docsRef.current.some((d) => d.dirty) || tabWin.othersDirty()} />}
        <ThemeMenu />
        <div className="lang-switch" title={t('Language')}>
          {(['en', 'vi'] as Lang[]).map((l) => (
            <button key={l} className={lang === l ? 'on' : ''} onClick={() => changeLang(l)}>{l.toUpperCase()}</button>
          ))}
        </div>
        {showWinCtrls && (
          <div className="win-ctrls">
            <button type="button" className="win-btn" title={t('Minimize')} aria-label={t('Minimize')} onClick={() => winCmd('win-minimize')}>
              <svg width="11" height="11" viewBox="0 0 11 11" fill="none" stroke="currentColor" strokeWidth="1.1"><path d="M1 5.5h9" /></svg>
            </button>
            <button type="button" className="win-btn" title={winMax ? t('Restore') : t('Maximize')} aria-label={winMax ? t('Restore') : t('Maximize')} onClick={() => winCmd('win-maximize')}>
              {winMax
                ? <svg width="11" height="11" viewBox="0 0 11 11" fill="none" stroke="currentColor" strokeWidth="1.1"><rect x="1.5" y="3" width="6.5" height="6.5" /><path d="M3.5 3V1.5h6v6.5H8" /></svg>
                : <svg width="11" height="11" viewBox="0 0 11 11" fill="none" stroke="currentColor" strokeWidth="1.1"><rect x="1.5" y="1.5" width="8" height="8" /></svg>}
            </button>
            <button type="button" className="win-btn close" title={t('Close')} aria-label={t('Close')} onClick={() => winCmd('win-close')}>
              <svg width="11" height="11" viewBox="0 0 11 11" fill="none" stroke="currentColor" strokeWidth="1.1"><path d="M2 2l7 7M9 2L2 9" /></svg>
            </button>
          </div>
        )}
      </header>

      {active === 'home' && (
        <Backstage key={homePage.n} mode="app" accent="#1f7a3f" {...shared} initial={homePage.page} />
      )}
      {/* Giữ mọi tài liệu đang mở trong bộ nhớ (ẩn tab không hoạt động) để không mất nội dung đang sửa */}
      {/* onDirty: luôn gọi patchDoc (tự bỏ qua khi không có gì đổi). Trình soạn giữ hàm onDirty của lần vẽ đầu, nên xét d.dirty ở đây
          là xét giá trị cũ: thẻ nhận từ cửa sổ khác lúc còn dấu chưa lưu sẽ không bao giờ được đánh dấu lại sau khi Lưu. */}
      {slots.map((d) => (
        <div key={d.id} className="doc-slot" style={{ display: d.id === active ? 'flex' : 'none' }}>
          <DocBoundary>
            {d.loading
              ? <div className="docwin" style={{ ['--accent' as string]: KIND_META[d.fmt.kind].color }}><div className="doc-area"><OpenProgress name={d.name} stage="read" /></div></div>
              : d.fmt.kind === 'image'
              ? <Suspense fallback={<OpenProgress name={d.name} stage="editor" />}>
                  <ImageWindow doc={d} active={d.id === active} qatEl={qatEl} flash={flash} shared={shared}
                    onClose={() => closeDoc(d.id)}
                    onDirty={() => { markChanged(d.id); patchDoc(d.id, { dirty: true }); }}
                    onSaved={async (data, name) => { patchDoc(d.id, { dirty: false, data, name, fmt: formatOf(name) ?? d.fmt }); await addRecent(name, data, docPath(d.id)); setRecent(listRecent()); }} />
                </Suspense>
              : d.fmt.kind === 'archive'
              ? <Suspense fallback={<OpenProgress name={d.name} stage="editor" />}>
                  <ArchiveWindow doc={d} active={d.id === active} qatEl={qatEl} flash={flash} shared={shared}
                    onClose={() => closeDoc(d.id)}
                    onDirty={() => { markChanged(d.id); patchDoc(d.id, { dirty: true }); }}
                    onOpenNested={(name, bytes) => openData(name, bytes)}
                    onSaved={async (data, name) => { patchDoc(d.id, { dirty: false, data, name, fmt: formatOf(name) ?? d.fmt }); await addRecent(name, data, docPath(d.id)); setRecent(listRecent()); }} />
                </Suspense>
              : d.mode === 'edit' && d.fmt.kind === 'slides'
              ? <PresentationWindow doc={d} active={active === d.id} qatEl={qatEl} shared={shared} flash={flash} onOpen={openDialog} onClose={() => closeDoc(d.id)}
                  onDirty={() => { markChanged(d.id); patchDoc(d.id, { dirty: true }); }}
                  onFail={() => { if (!d.direct) flash(t('Could not open presentation for editing')); patchDoc(d.id, { mode: 'view', direct: false }); }}
                  onSave={async (data, name, dirty, as) => {
                    let r;
                    try { r = await saveOut(d.id, data, name, as ? { as: true, to: as.to } : {}); }
                    catch (e) { flash(t("Couldn't save: {e}", { e: (e as Error).message })); return false; }
                    if (!r) return false;
                    if (dirty) markChanged(d.id);
                    patchDoc(d.id, { dirty, name: r.name, data, fmt: formatOf(r.name) ?? d.fmt });
                    if (HAS_DISK) flash(t('Saved "{name}"', { name: r.path ?? r.name }));
                    await addRecent(r.name, data, r.path);
                    setRecent(listRecent());
                    return r.name;
                  }} />
              : d.mode === 'edit'
              ? <EditWindow doc={d} active={d.id === active} qatEl={qatEl} flash={flash} shared={shared}
                  onClose={() => closeDoc(d.id)}
                  onDirty={() => { markChanged(d.id); patchDoc(d.id, { dirty: true }); }}
                  onSaved={async (data, name) => { patchDoc(d.id, { dirty: false, data, name, fmt: formatOf(name) ?? d.fmt }); await addRecent(name, data, docPath(d.id)); setRecent(listRecent()); }} />
              : <DocWindow patchDoc={patchDoc}
                  onSavedAs={async (data, name) => { patchDoc(d.id, { name, fmt: formatOf(name) ?? d.fmt }); await addRecent(name, data, docPath(d.id)); setRecent(listRecent()); }}
                  onPdfCopy={async (name, bytes) => {
                  let file = name, n = 2;
                  while (docsRef.current.some(x => x.name.toLowerCase() === file.toLowerCase()) || opening.current.has(file.toLowerCase())) {
                    file = name.slice(0, -4) + ' (' + n++ + ').pdf';
                  }
                  await openData(file, bytes);
                }} doc={d} active={d.id === active} qatEl={qatEl} flash={flash} shared={shared}
                  onClose={() => closeDoc(d.id)}
                  onEdit={(data, openAi) => patchDoc(d.id, d.fmt.engine === 'pptx' || d.fmt.engine === 'sheet' ? { mode: 'edit', data, openAi } : { mode: 'edit', data, name: d.name.replace(/\.(doc|dot|rtf|odt|txt|log|md|docm|dotx)$/i, '.docx'), fmt: formatOf('x.docx')! })} />}
          </DocBoundary>
        </div>
      ))}

      {pendingClose && <div className="modal-back" onKeyDown={(e) => { if (e.key === 'Escape') void answerClose('cancel'); }}>
        <div className="modal save-ask" role="dialog" aria-modal="true">
          <div className="modal-title">GreenLight Office</div>
          <div className="save-ask-body">
            <b>{t('Do you want to save changes to "{name}"?', { name: pendingClose.name })}</b>
            <span className="muted">{docPath(pendingClose.id) ?? t('This file has not been saved to this computer yet.')}</span>
          </div>
          <div className="modal-foot">
            <button className="btn primary" autoFocus disabled={closeBusy} onClick={() => void answerClose('save')}>{closeBusy ? t('Saving…') : t('Save')}</button>
            <button className="btn" disabled={closeBusy} onClick={() => void answerClose('discard')}>{t("Don't Save")}</button>
            <button className="btn" disabled={closeBusy} onClick={() => void answerClose('cancel')}>{t('Cancel')}</button>
          </div>
        </div></div>}
      {leftovers.length > 0 && !pendingClose && <div className="modal-back">
        <div className="modal save-ask" role="dialog" aria-modal="true">
          <div className="modal-title">{t('Document Recovery')}</div>
          <div className="save-ask-body">
            <span>{t('GreenLight Office closed unexpectedly last time. These automatically saved copies are available:')}</span>
            <ul className="recover-list">
              {leftovers.map((f) => (
                <li key={f.file}>
                  <span className="rc-name" title={f.name}>{f.name}</span>
                  <span className="muted">{new Date(f.time).toLocaleString(dateLocale)} · {fmtSize(f.size)}</span>
                  <button className="btn" onClick={() => void recover(f)}>{t('Open')}</button>
                </li>
              ))}
            </ul>
          </div>
          <div className="modal-foot">
            <button className="btn" onClick={autosaveOpenFolder}>{t('Open folder')}</button>
            <button className="btn" onClick={() => { leftovers.forEach((f) => autosaveDelete(f.file)); setLeftovers([]); }}>{t('Delete all')}</button>
            <button className="btn primary" onClick={() => setLeftovers([])}>{t('Later')}</button>
          </div>
        </div></div>}
      {dragging && <div className="drop-overlay">{t('Drop files here to open')}</div>}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

export type Shared = {
  recent: RecentItem[]; onRecent: (r: RecentItem) => void; onNew: (k: 'writer' | 'sheets' | 'slides' | 'archive') => void; onTemplate: (tpl: GovTemplate) => void;
  onOpen: () => void; onLang: (l: Lang) => void; onRemoveRecent: (r: RecentItem) => void;
};

/* ================= Backstage (thẻ File) kiểu Office 2010 ================= */
type BsPage = 'home' | 'info' | 'recent' | 'new' | 'print' | 'saveas' | 'options' | 'help' | 'feedback';
interface DocCtx {
  name: string; fmt: FormatInfo; size?: number; status?: WriterStatus;
  /** Mã tài liệu đang mở (để biết tệp gốc nằm ở đâu) */
  id?: string;
  /** Lưu; trả về true khi đã lưu (trang Tệp tự quay lại tài liệu). Không có (tệp chỉ xem): mục Lưu mở trang Lưu Như. */
  onSave?: () => Promise<boolean>;
  onSaveAs: (name: string, type: string, to?: string) => Promise<boolean>; saveTypes: { ext: string; label: string }[];
  onClose: () => void; onBack: () => void; makePdf?: (opts?: SheetPrintOpts) => Promise<ArrayBuffer | null>; makePages?: () => PrintPages;
  /** Bảng tính: hiện tùy chọn co giãn vừa khổ A4 ở trang In */
  sheetPrint?: boolean;
}
export function Backstage({ mode, accent, initial, doc, ...sh }: Shared & { mode: 'app' | 'doc'; accent: string; initial: BsPage; doc?: DocCtx }) {
  const [page, setPage] = useState<BsPage>(initial);
  // Xuất PDF: cùng lối với Lưu Như kiểu PDF (tên tệp gốc đổi đuôi, hỏi nơi lưu, tài liệu đang mở giữ nguyên) nhưng chỉ cần một lần bấm
  const [exporting, setExporting] = useState(false);
  const noPdf = !doc || doc.saveTypes.some((x) => x.ext === 'pdf') && doc.fmt.kind !== 'pdf' ? undefined
    : t(doc.fmt.kind === 'pdf' ? 'This file is already a PDF. Use Save As to save another copy.' : 'This type of file cannot be exported to PDF');
  const exportPdf = async () => {
    if (!doc || exporting) return;
    setExporting(true);
    try { if (await doc.onSaveAs(doc.name.replace(/\.[^.]+$/, '') + '.pdf', 'pdf')) doc.onBack(); }
    finally { setExporting(false); }
  };
  type Item = { k: string; label: string; icon: IconName; page?: BsPage; act?: () => void; off?: string } | null;
  // Menu của tài liệu giống hệt nhau ở mọi loại tệp (cùng mục, cùng thứ tự). Mục nào loại tệp đó không dùng được thì mờ đi, không bỏ.
  const items: Item[] = mode === 'doc' && doc ? [
    { k: 'save', label: t('Save'), icon: 'save', act: () => { if (doc.onSave) void doc.onSave().then((ok) => { if (ok) doc.onBack(); }); else setPage('saveas'); } },
    { k: 'saveas', label: t('Save As'), icon: 'saveas', page: 'saveas' },
    { k: 'pdf', label: exporting ? t('Exporting PDF…') : t('Export to PDF'), icon: 'pdf', act: () => void exportPdf(), off: exporting ? t('Exporting PDF…') : noPdf },
    { k: 'open', label: t('Open'), icon: 'open', act: sh.onOpen },
    { k: 'close', label: t('Close'), icon: 'close', act: doc.onClose },
    null,
    { k: 'info', label: t('Info'), icon: 'info', page: 'info' },
    { k: 'recent', label: t('Recent'), icon: 'recent', page: 'recent' },
    { k: 'new', label: t('New'), icon: 'new', page: 'new' },
    { k: 'print', label: t('Print'), icon: 'print', page: 'print', off: doc.makePdf || doc.makePages ? undefined : t('This type of file cannot be printed') },
    null,
    { k: 'help', label: t('Help'), icon: 'help', page: 'help' },
    { k: 'options', label: t('Options'), icon: 'gear', page: 'options' },
    { k: 'feedback', label: t('Send Feedback'), icon: 'feedback', page: 'feedback' },
  ] : [
    { k: 'home', label: t('Overview'), icon: 'home', page: 'home' },
    { k: 'recent', label: t('Recent'), icon: 'recent', page: 'recent' },
    { k: 'new', label: t('New'), icon: 'new', page: 'new' },
    { k: 'open', label: t('Open'), icon: 'open', act: sh.onOpen },
    null,
    { k: 'help', label: t('Help'), icon: 'help', page: 'help' },
    { k: 'options', label: t('Options'), icon: 'gear', page: 'options' },
    { k: 'feedback', label: t('Send Feedback'), icon: 'feedback', page: 'feedback' },
  ];
  // Esc = quay lại tài liệu (như Office)
  useEffect(() => {
    if (mode !== 'doc' || !doc) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.modal, .upd-backdrop')) doc.onBack(); };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [mode, doc?.onBack]);
  // Ctrl+P, Alt+F bấm lúc đang gõ trong khung Word: bàn phím vẫn thuộc khung đang bị che nên Esc không tới được trang này
  useEffect(() => {
    const el = document.activeElement;
    if (mode === 'doc' && el instanceof HTMLIFrameElement) el.blur();
  }, [mode]);
  return (
    <div className="backstage" style={{ ['--accent' as string]: accent }}>
      <aside className="bs-nav">
        {mode === 'doc' && doc && (
          <button className="bs-back" onClick={doc.onBack} title={t('Back to document (Esc)')}>
            <span className="bs-back-ico"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M11 4 6 9l5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
            {t('Back to document')}
          </button>
        )}
        {mode === 'app' && <img className="bs-logo" src="/logo-full.png" alt="GreenLight" />}
        {items.map((it, i) => it === null ? <div key={i} className="bs-sep" /> : (
          <button key={it.k} className={`bs-item ${it.page && page === it.page ? 'on' : ''}`} disabled={!!it.off} title={it.off}
            onClick={() => (it.page ? setPage(it.page) : it.act?.())}>
            <Icon n={it.icon} s={18} /> {it.label}
          </button>
        ))}
      </aside>
      <main className={`bs-main${page === 'home' ? ' bs-home' : ''}`}>
        {page === 'home' && <HomeDashboard {...sh} onAll={() => setPage('recent')} />}
        {page === 'recent' && <RecentPage {...sh} />}
        {page === 'new' && <NewPage {...sh} />}
        {page === 'options' && <OptionsPage onLang={sh.onLang} />}
        {page === 'help' && <HelpPage />}
        {page === 'feedback' && <><h1>{t('Send Feedback')}</h1><FeedbackForm /></>}
        {page === 'info' && doc && <InfoPage doc={doc} />}
        {page === 'print' && doc?.makePages && <PagesPrintPage doc={doc} />}
        {page === 'print' && doc?.makePdf && !doc.makePages && <PrintPage doc={doc} />}
        {page === 'saveas' && doc && <SaveAsPage doc={doc} />}
      </main>
    </div>
  );
}

function RecentPage({ recent, onRecent, onRemoveRecent }: Shared) {
  const h = new Date().getHours();
  return (
    <>
      <h1>{t(h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening')}</h1>
      <h2 className="bs-h2">{t('Recent Documents')}</h2>
      {recent.length === 0
        ? <div className="bs-empty">{t('No recent files. Click Open (Ctrl+O) or drag Word, Excel, PowerPoint or PDF files into this window.')}</div>
        : (
          <table className="recent">
            <thead><tr><th /><th>{t('Name')}</th><th>{t('Type')}</th><th>{t('Size')}</th><th>{t('Last opened')}</th><th /></tr></thead>
            <tbody>
              {recent.map((r) => {
                const fmt = formatOf(r.name);
                return (
                  <tr key={r.id} onClick={() => onRecent(r)}>
                    <td>{fmt && <FileBadge fmt={fmt} size={20} />}</td>
                    <td className="rname">{r.name}</td>
                    <td>{fmt && t(fmt.label)}</td>
                    <td>{fmtSize(r.size)}</td>
                    <td>{new Date(r.openedAt).toLocaleString(dateLocale)}</td>
                    <td><button className="x" title={t('Remove from list')} onClick={(e) => { e.stopPropagation(); onRemoveRecent(r); }}><Icon n="close" s={12} /></button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
    </>
  );
}

function NewPage({ onNew, onTemplate, onOpen }: Shared) {
  return (
    <>
      <h1>{t('New')}</h1>
      <h2 className="bs-h2">{t('Available Templates')}</h2>
      <div className="new-tiles">
        {(['writer', 'sheets', 'slides', 'archive'] as const).map((k) => (
          <div key={k} className="tile" onClick={() => onNew(k)}>
            <div className="tile-paper" style={{ borderTopColor: KIND_META[k].color }}><span style={{ color: KIND_META[k].color }}>{KIND_META[k].letter}</span></div>
            <div className="tile-label">{t(k === 'writer' ? 'Blank document' : k === 'sheets' ? 'Blank workbook' : k === 'slides' ? 'Blank presentation' : 'Blank archive (.zip)')}</div>

          </div>
        ))}
        <div className="tile" onClick={onOpen}>
          <div className="tile-paper open"><Icon n="open" s={36} /></div>
          <div className="tile-label">{t('Open a file…')}</div>
        </div>
      </div>
      <h2 className="bs-h2 new-h2">{t('Administrative Documents')} <small>{t('Layout under Decree 30/2020/NĐ-CP')}</small></h2>
      <div className="new-tiles">
        {GOV_TEMPLATES.map((g) => (
          <div key={g.id} className="tile" title={t(g.hint)} onClick={() => onTemplate(g)}>
            <div className="tile-paper doc" style={{ borderTopColor: KIND_META.writer.color }} aria-hidden="true">
              <div className="tp-head"><i /><i /></div>
              <b>{g.title}</b>
              <div className="tp-text"><i /><i /><i /><i /><i /></div>
              <div className="tp-sign"><i /></div>
            </div>
            <div className="tile-label">{t(g.label)}</div>
          </div>
        ))}
      </div>
    </>
  );
}

/** Điều khoản sử dụng và quyền riêng tư: bản tóm tắt dễ đọc; văn bản có giá trị pháp lý là giấy phép AGPL v3 (LICENSE.txt) */
function TermsOfUse() {
  const items: [string, string][] = [
    [t('Free of charge'), t('Anyone may install and use GreenLight Office for any purpose, at home or at work, on any number of computers. No license key, account or registration is needed.')],
    [t('Open source'), t('The source code is public. You may copy, modify and redistribute the software, on condition that you keep the copyright and license notices and release your version under the same GNU AGPL v3 license together with its source code.')],
    [t('No warranty'), t('The software is provided "as is". The authors give no warranty and are not liable for lost data or other damage, to the extent permitted by law. Keep backups of important files.')],
    [t('Your files'), t('Files are opened, edited and saved on your computer. They are not uploaded, except when you choose Online conversion, send a file to the AI Assistant, or attach it to feedback.')],
    [t('What is sent to the GreenLight server'), t('Update checks; an anonymous usage ping (a random device code, the app version, and the file type that was opened, never file names or contents); feedback you choose to send, with the device code; and AI Assistant requests when you use the tokens granted by GreenLight. The Home weather comes from Open-Meteo for the city you choose; the System panel reads the hardware of this computer only to show it and sends nothing.')],
    [t('AI Assistant'), t('What you type and attach is sent to the AI provider you choose (Google for Gemini, Anthropic for Claude, OpenAI for GPT) to get an answer, through the GreenLight server or directly with your own API key. The AI Assistant is optional; the app works without it.')],
    [t('Online services'), t('Updates, online conversion and granted AI tokens are optional services run by GreenLight. They are not part of the license and may change or stop; the installed app keeps working offline.')],
    [t('Third-party components'), t('The app includes open-source components (ONLYOFFICE Docs, Univer, SheetJS, TipTap, PDF.js, libarchive and others). Each is used under its own license; see Open-source licenses.')],
    [t('Trademarks'), t('The GreenLight name and logo belong to {c}. If you distribute a modified version, give it a different name and logo.', { c: COMPANY.name })],
  ];
  return (
    <div className="about-terms">
      <ol>{items.map(([k, v]) => <li key={k}><b>{k}.</b> {v}</li>)}</ol>
      <p className="muted">{t('This is a summary. The binding text is the GNU AGPL v3 license shown under License.')}</p>
    </div>
  );
}

/** Thông tin ứng dụng: tên, phiên bản, đơn vị phát hành, giấy phép mã nguồn mở, kiểm tra cập nhật */
function AboutBox() {
  const [upd, setUpd] = useState<string>('');
  const [checking, setChecking] = useState(false);
  // Văn bản pháp lý đang mở: điều khoản sử dụng, giấy phép AGPL của GreenLight, hoặc giấy phép các thư viện bên thứ ba
  const [legal, setLegal] = useState<{ kind: 'terms' | 'license' | 'notices'; text?: string } | null>(null);
  const showFile = async (kind: 'license' | 'notices', file: string) => {
    if (legal?.kind === kind) { setLegal(null); return; }
    setLegal({ kind, text: '…' });
    try { const r = await fetch(file); setLegal({ kind, text: r.ok ? await r.text() : '—' }); } catch { setLegal({ kind, text: '—' }); }
  };
  // Phiên bản lõi ONLYOFFICE; '' = bản này không có lõi (trình duyệt, điện thoại); null = đang dò
  const [oo, setOo] = useState<string | null>(null);
  useEffect(() => { void ooInfo().then((i) => setOo(i ? [i.version, i.build].filter(Boolean).join('.') : '')); }, []);
  const check = async () => {
    setChecking(true); setUpd('');
    try {
      const r = await fetchLatest();
      setUpd(r && hasUpdate(r) ? t('New version {v} is available. Click the bell at the top right to update.', { v: r.version })
        : t('You are using the latest version.'));
    } catch { setUpd(t('Cannot connect to the GreenLight server to check for updates.')); }
    finally { setChecking(false); }
  };
  const built = new Date(BUILD_DATE);
  const rows: [string, ReactNode][] = [
    [t('Product'), 'GreenLight Office'],
    [t('Version'), <b key="v">{CURRENT_VERSION}</b>],
    [t('Edition'), t(PLATFORM)],
    ...(SHELL_VERSION ? [[t(PLATFORM), SHELL_VERSION] as [string, ReactNode]] : []),
    [t('Interface'), `${WEB_VERSION}${SHELL_VERSION && cmpVer(SHELL_VERSION, WEB_VERSION) !== 0 ? ` (${t('server')})` : ''}`],
    [t('Build date'), isNaN(+built) ? '—' : built.toLocaleDateString(dateLocale)],
    [t('Developer'), COMPANY.name],
    [t('License'), t('GNU AGPL v3 (free and open-source software)')],
    [t('Source code'), <a key="src" href={SOURCE_URL} target="_blank" rel="noreferrer">{SOURCE_URL}</a>],
    [t('Server'), getServer()],
    ...(oo != null ? [[t('Document engine'), oo ? `ONLYOFFICE Docs ${oo}` : t('GreenLight editor (TipTap, Univer)')] as [string, ReactNode]] : []),
  ];
  return (
    <section className="opt about-box">
      <h2 className="bs-h2">{t('About GreenLight Office')}</h2>
      {/* Hai cột cho gọn: bên trái logo + câu giấy phép/nhãn hiệu + liên kết, bên phải bảng thông tin + ONLYOFFICE */}
      <div className="about">
        <div className="about-side">
          <img src="logo-full.png" alt={COMPANY.short} className="about-logo" />
          <p className="about-copy"><b>{t('GreenLight Office is free for everyone, for personal and business use. No license key or registration is needed.')}</b></p>
          <p className="muted about-copy">© {built.getFullYear() || new Date().getFullYear()} {COMPANY.name}. {t('Free and open-source software released under the GNU Affero General Public License version 3: you may use, copy, study, modify and share it under that license.')}</p>
          <p className="muted about-copy">{t('The software is provided "as is", without warranty of any kind.')}</p>
          <p className="muted about-copy">{t('Microsoft, Word, Excel, PowerPoint and Office are trademarks of Microsoft Corporation. GreenLight Office is an independent product, not affiliated with or endorsed by Microsoft.')}</p>
          <p className="about-copy about-links about-links-side">
            <a href="#" onClick={(e) => { e.preventDefault(); setLegal(legal?.kind === 'terms' ? null : { kind: 'terms' }); }}>{t('Terms of use and privacy')}</a>
            <a href="#" onClick={(e) => { e.preventDefault(); void showFile('license', 'LICENSE.txt'); }}>{t('License (GNU AGPL v3)')}</a>
            <a href="#" onClick={(e) => { e.preventDefault(); void showFile('notices', 'THIRD-PARTY-NOTICES.txt'); }}>{t('Open-source licenses')}</a>
            <a href={SOURCE_URL} target="_blank" rel="noreferrer">{t('Source code')}</a>
          </p>
        </div>
        <div className="about-info">
          <table className="about-table"><tbody>
            {rows.map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}
          </tbody></table>
          <div className="opt-row">
            {IS_DESKTOP && <button className="btn" onClick={check} disabled={checking}>⟳ {checking ? t('Checking…') : t('Check for updates')}</button>}
            {upd && <span className="muted">{upd}</span>}
          </div>
          {oo != null && (
            // Nội dung trang Giới thiệu (chữ i) của trình soạn ONLYOFFICE, nay hiện ở đây: logo gốc lấy từ chính lõi cài kèm
            // phiên bản, nhà phát triển gốc, câu ghi nhận nhãn hiệu. Từ glRev 9 trên thanh thẻ không còn logo nên đây là chỗ duy nhất ghi nhận
            // ONLYOFFICE trong giao diện: đừng bỏ. Bản không có lõi cũng hiện khung này, với câu nói rõ ONLYOFFICE nằm ở app Windows và Linux. Giấy phép của ONLYOFFICE 10.0 (Additional Terms, mục 1 đến 3) đòi nêu nguồn gốc, bản đã sửa, giấy phép.
            <div className="about-oo">
              {oo ? <img src={`${OO_BASE}web-apps/apps/common/main/resources/img/about/logo_s.svg`} alt="ONLYOFFICE" className="about-oo-logo"
                onError={(e) => { e.currentTarget.replaceWith(Object.assign(document.createElement('b'), { textContent: 'ONLYOFFICE', className: 'about-oo-name' })); }} /> : <b className="about-oo-name">ONLYOFFICE</b>}
              <div className="about-oo-info">
                <div><b>ONLYOFFICE Docs · Document Editor</b> · {oo ? `${t('Version')} ${oo}` : t('in the Windows and Linux apps')}</div>
                <div><b>Ascensio System SIA</b></div>
                <div className="muted">20A-12 Ernesta Birznieka-Upisha street, Riga, Latvia, EU, LV-1050</div>
                <div className="muted">support@onlyoffice.com · +371 633-99867 · <a href="https://www.onlyoffice.com" target="_blank" rel="noreferrer">www.onlyoffice.com</a></div>
                <p className="muted about-copy">{oo ? '' : `${t('This version does not include ONLYOFFICE; it uses the GreenLight editor. In the Windows and Linux apps:')} `}{t('The document editor and the file converter are based on ONLYOFFICE Docs, originally developed by Ascensio System SIA, modified by GreenLight in 2026 and used under the GNU AGPL v3 license.')} <b>ONLYOFFICE is a trademark of Ascensio System SIA.</b> {t('GreenLight Office is not the original ONLYOFFICE software and is not affiliated with or endorsed by Ascensio System SIA.')}</p>
              </div>
            </div>
          )}
        </div>
      </div>
      {legal?.kind === 'terms' && <TermsOfUse />}
      {legal && legal.kind !== 'terms' && <pre className="about-notices">{legal.text}</pre>}
    </section>
  );
}

/** Tùy chọn: đổi định dạng cũ ngay trên máy (Ngoại tuyến, mặc định) hay gửi lên máy chủ GreenLight (Trực tuyến) */
function ConvertModeSection() {
  const [has, setHas] = useState<boolean | null>(null);
  const [mode, setMode] = useState<ConvertMode>(getConvertMode);
  useEffect(() => { void canConvertOffline().then(setHas); }, []);
  const offline = mode === 'offline';
  const flip = () => { const m: ConvertMode = offline ? 'online' : 'offline'; setConvertMode(m); setMode(m); };
  return (
    <section className="opt">
      <h2 className="bs-h2">{t('Format conversion')}</h2>
      <div className="opt-row">
        <button type="button" role="switch" aria-checked={offline} className={`gl-switch ${offline ? 'on' : ''}`} onClick={flip} disabled={has === false}><i /></button>
        <b>{offline ? t('Offline: convert on this computer') : t('Online: convert on the GreenLight server')}</b>
      </div>
      <p className="muted">{t('Old formats (.doc, .xls, .ppt, .rtf, .odt, .ods, .odp) must be converted before they can be opened, printed or exported to PDF.')}</p>
      <ul className="muted opt-notes">
        <li><b>{t('Offline mode')}</b>: {t('the converter built into the app does the work on this computer. The file never leaves the computer and no network is needed.')}</li>
        <li><b>{t('Online mode')}</b>: {t('the file is sent to the GreenLight server, converted there and sent back. Needs a network connection. Try this if a file looks wrong after offline conversion.')}</li>
      </ul>
      {has === false && <p className="muted">{t('This device has no built-in converter (browser, phone or the light installer), so conversion always uses the GreenLight server.')}</p>}
      <p className="muted">{t('Applies to files you open from now on.')}</p>
    </section>
  );
}

/** Tùy chọn: bật/tắt tự động lưu mỗi 2 phút và chỉ nơi cất bản tự động lưu */
function AutosaveSection() {
  const [on, setOn] = useState(getAutosave);
  if (!HAS_DISK) return null;
  return (
    <section className="opt">
      <h2 className="bs-h2">{t('AutoSave')}</h2>
      <div className="opt-row">
        <button type="button" role="switch" aria-checked={on} className={`gl-switch ${on ? 'on' : ''}`} onClick={() => { setAutosave(!on); setOn(!on); }}><i /></button>
        <b>{on ? t('AutoSave is on: every 2 minutes') : t('AutoSave is off')}</b>
      </div>
      <p className="muted">{t('Every 2 minutes, each open file with unsaved changes is copied to the AutoSave folder below. Your original file is not touched until you press Save.')}</p>
      <div className="opt-row">
        <code className="opt-path">{AUTOSAVE_DIR}</code>
        <button className="btn" onClick={autosaveOpenFolder}>{t('Open folder')}</button>
      </div>
      <ul className="muted opt-notes">
        <li>{t('Each copy is named with a short code, "~" and the file name. It is deleted when you save or close the file.')}</li>
        <li>{t('If the app closes unexpectedly, the copies stay there and the Document Recovery box offers them the next time you start the app. You can also open them straight from the folder.')}</li>
        <li>{t('Copies left for more than 30 days are removed.')}</li>
      </ul>
    </section>
  );
}

/** Tùy chọn: nhận bản ổn định (mặc định) hay bản thử nghiệm. Chỉ app Windows tự cài bản mới từ máy chủ nên nơi khác không hiện. */
function UpdateChannelSection() {
  const [beta, setBeta] = useState(() => getChannel() === 'beta');
  // undefined: đang hỏi máy chủ; 'offline': không kết nối được
  const [rel, setRel] = useState<Release | null | undefined | 'offline'>(undefined);
  useEffect(() => {
    if (!IS_DESKTOP || IS_LINUX) return;
    let alive = true;
    setRel(undefined);
    fetchLatest().then((r) => { if (alive) setRel(r); }, () => { if (alive) setRel('offline'); });
    return () => { alive = false; };
  }, [beta]);
  if (!IS_DESKTOP || IS_LINUX) return null;
  const flip = () => { setChannel(beta ? 'stable' : 'beta'); setBeta(!beta); };
  const known = rel && rel !== 'offline' ? rel : null;
  return (
    <section className="opt" id="opt-channel">
      <h2 className="bs-h2">{t('Update channel')}</h2>
      <div className="opt-row">
        <button type="button" role="switch" aria-checked={beta} aria-label={t('Receive beta versions')} className={`gl-switch ${beta ? 'on' : ''}`} onClick={flip}><i /></button>
        <b>{beta ? t('Beta versions') : t('Stable versions (default)')}</b>
      </div>
      <ul className="muted opt-notes">
        <li><b>{t('Stable')}</b>: {t('versions that have been tested and are sent to everyone.')}</li>
        <li><b>{t('Beta')}</b>: {t('new features earlier, but they may still have bugs. Turn this on only if you want to help test.')}</li>
      </ul>
      <div className="opt-row">
        {rel === undefined ? <span className="muted">{t('Checking…')}</span>
          : rel === 'offline' ? <span className="muted">{t('Cannot connect to the GreenLight server to check for updates.')}</span>
          : hasUpdate(known) ? <>
            <span>{known!.channel === 'beta' ? t('Beta version {v} is available.', { v: known!.version }) : t('Version {v} is available.', { v: known!.version })}</span>
            <button className="btn primary" onClick={() => askUpdate()}>{t('Update now')}</button>
          </> : canGoBack(known) ? <>
            <span className="muted">{t('This computer runs {c}, newer than the stable version {v}. It stays on {c} until a newer stable version is released.', { c: CURRENT_VERSION, v: known!.version })}</span>
            <button className="btn" onClick={() => askUpdate(true)}>{t('Return to {v}', { v: known!.version })}</button>
          </> : <span className="muted">{t('You are using the latest version.')} ({CURRENT_VERSION})</span>}
      </div>
    </section>
  );
}

/** Tùy chọn: In mặc định (PDFium, chữ và đường kẻ dạng nét vẽ) hay In tương thích (ảnh trang 600 dpi như các bản trước) cho Word, Excel và PDF */
function PrintModeSection() {
  const [on, setOn] = useState(preferDirect);
  if (!CAN_NATIVE_PDF) return null;
  return (
    <section className="opt">
      <h2 className="bs-h2">{t('Print mode')}</h2>
      {DIRECT_PDF
        ? <PrintModeSwitch on={on} set={setOn} />
        : <p className="muted">{t('Default printing is not available on this computer, so documents use compatible printing.')}</p>}
      <p className="muted">{t('For Word, Excel and PDF files printed from the Print page.')}</p>
      <ul className="muted opt-notes">
        <li><b>{t('Default printing')}</b>: {t('text and lines go to the printer as they are, like printing from Word or Edge, at 100% size.')}</li>
        <li><b>{t('Compatible printing')}</b>: {t('each page is first turned into a 600 dpi picture, as in earlier versions. Use it if a printout looks wrong with default printing.')}</li>
      </ul>
      <p className="muted">{t('Compatible printing is used by itself when you change the paper size, orientation, margins or pages per sheet, when default printing cannot draw a PDF form field, or when the printer saves to a file.')}</p>
    </section>
  );
}

/** Xếp các thẻ trang Tùy chọn kiểu "gạch xây" (masonry): mỗi thẻ đặt vào cột đang thấp nhất, nên các cột cao gần bằng nhau,
 *  không còn khoảng trống lớn như khi dùng CSS columns (thẻ cao không cắt đôi được làm lệch cột). Tự xếp lại khi
 *  cửa sổ đổi cỡ hoặc một thẻ cao lên/thấp đi (mở điều khoản, đổi nhà cung cấp AI...). Hẹp hơn 2 cột thì để chảy bình thường. */
function useMasonry(ref: { current: HTMLElement | null }, minCol = 440, gap = 14) {
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    let raf = 0;
    const layout = () => {
      raf = 0;
      const items = [...box.children] as HTMLElement[];
      const W = box.clientWidth;
      const n = Math.max(1, Math.floor((W + gap) / (minCol + gap)));
      if (n < 2) {
        box.style.height = ''; box.classList.remove('masonry');
        items.forEach((el) => { el.style.position = ''; el.style.left = ''; el.style.top = ''; el.style.width = ''; });
        return;
      }
      box.classList.add('masonry');
      const w = (W - gap * (n - 1)) / n;
      const hs = new Array(n).fill(0);
      items.forEach((el) => {
        el.style.position = 'absolute'; el.style.width = `${w}px`;
        const c = hs.indexOf(Math.min(...hs));
        el.style.left = `${c * (w + gap)}px`; el.style.top = `${hs[c]}px`;
        hs[c] += el.offsetHeight + gap;
      });
      box.style.height = `${Math.max(0, Math.max(...hs) - gap)}px`;
    };
    const queue = () => { if (!raf) raf = requestAnimationFrame(layout); };
    const ro = new ResizeObserver(queue);
    ro.observe(box);
    const watch = () => { ro.disconnect(); ro.observe(box); [...box.children].forEach((el) => ro.observe(el)); queue(); };
    const mo = new MutationObserver(watch);
    mo.observe(box, { childList: true });
    watch();
    layout();
    return () => { ro.disconnect(); mo.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, [ref, minCol, gap]);
}

function OptionsPage({ onLang }: { onLang: (l: Lang) => void }) {
  const [url, setUrl] = useState(getServer());
  const [ok, setOk] = useState<boolean | null>(null);
  const check = async () => { setServer(url); setOk(null); setOk(await serverHealth()); };
  useEffect(() => { check(); }, []);
  const gridRef = useRef<HTMLDivElement>(null);
  useMasonry(gridRef);
  return (
    <>
      <h1>{t('Options')}</h1>
      {/* Các khung tự xếp thành nhiều cột (cột nào thấp thì nhận thẻ tiếp theo) để ít phải cuộn và không để trống */}
      <div className="opt-grid" ref={gridRef}>
      <AboutBox />
      <section className="opt">
        <h2 className="bs-h2">{t('Display language')}</h2>
        <div className="opt-row">
          <label className="radio"><input type="radio" checked={lang === 'en'} onChange={() => onLang('en')} /> English</label>
          <label className="radio"><input type="radio" checked={lang === 'vi'} onChange={() => onLang('vi')} /> Tiếng Việt</label>
        </div>
        <p className="muted">{t('Changing the language reloads the application.')}</p>
      </section>
      <section className="opt">
        <h2 className="bs-h2">{t('Appearance')}</h2>
        <ThemePicker />
      </section>
      <section className="opt">
        <h2 className="bs-h2">{t('Personalize your copy of GreenLight Office')}</h2>
        <UserNameField />
        <p className="muted">{t('Shown as the author of your comments and tracked changes.')}</p>
      </section>
      <UpdateChannelSection />
      <AutosaveSection />
      <PrintModeSection />
      <ConvertModeSection />
      <section className="opt">
        <h2 className="bs-h2">{t('GreenLight Server')}</h2>
        <p className="muted">{t('Used for the AI Assistant quota, feedback, and format conversion when it is set to Online or the device has no built-in converter.')} {t('Default')}: {PUBLIC_SERVER}</p>
        <div className="opt-row">
          <input value={url} onChange={(e) => setUrl(e.target.value)} />
          <button className="btn primary" onClick={check}>{t('Save & test')}</button>
          {url !== PUBLIC_SERVER && <button className="btn" onClick={() => { setUrl(PUBLIC_SERVER); setServer(PUBLIC_SERVER); setOk(null); serverHealth().then(setOk); }}>{t('Use default')}</button>}
          <span className={`status ${ok ? 'ok' : ok === false ? 'bad' : ''}`}>{ok === null ? t('Checking…') : ok ? t('Connected') : t('Cannot connect')}</span>
        </div>
      </section>
      <section className="opt" id="opt-ai">
        <h2 className="bs-h2">✦ {t('AI Assistant')}</h2>
        <Suspense fallback={<p className="muted">{t('Loading…')}</p>}><AiSettings /></Suspense>
      </section>
      <section className="opt">
        <h2 className="bs-h2">{t('Send Feedback')}</h2>
        <FeedbackForm />
      </section>
      <section className="opt">
        <h2 className="bs-h2">{t('Supported formats')}</h2>
        <ul className="fmt-list">
          <li><b>Word:</b> .docx .docm .dotx ({t('direct')}) · .doc .dot .rtf .odt ({t('converted in the app or via server')})</li>
          <li><b>Excel:</b> .xlsx .xlsm .xltx .csv ({t('direct')}) · .xls .xlt .xlsb .ods ({t('converted in the app or via server')})</li>
          <li><b>PowerPoint:</b> .pptx .ppsx .potx ({t('direct')}) · .ppt .pps .odp ({t('converted in the app or via server')})</li>
          <li><b>PDF:</b> .pdf ({t('direct')})</li>
          <li><b>{t('Picture')}:</b> .png .jpg .jpeg .webp .gif .bmp .svg .ico .avif ({t('direct')})</li>
          <li><b>{t('Archive')}:</b> .zip .rar ({t('direct')})</li>
        </ul>
      </section>
      </div>
    </>
  );
}

/** F1: mở Trợ giúp và cuộn tới bảng phím tắt */
let helpToKeys = false;
function HelpPage() {
  useEffect(() => {
    if (!helpToKeys) return;
    helpToKeys = false;
    document.getElementById('gl-shortcuts')?.scrollIntoView({ block: 'start' });
  }, []);
  return (
    <>
      <h1>{t('Help')}</h1>
      <h2 className="bs-h2">{IS_LINUX ? t('Desktop app for Linux') : t('Desktop app for Windows')}</h2>
      <p>{IS_LINUX ? t('The full GreenLight Office (Document, Spreadsheet, Presentation, PDF) as a Linux application.') : t('The full GreenLight Office (Document, Spreadsheet, Presentation, PDF) as a Windows application.')}</p>
      <p><b>{t('Free and open-source software (GNU AGPL v3), free for everyone.')}</b> <a href={SOURCE_URL} target="_blank" rel="noreferrer">{t('Source code')}</a></p>
      <ul className="dl-feats">
        <li>{t('Works offline: Word, Excel and PDF files are opened and saved on your computer.')}</li>
        {IS_LINUX ? <li>{t('Opens files directly from the file manager (double-click, Open with).')}</li> : <>
          <li>{t('Opens files directly from File Explorer (double-click, Open with).')}</li>
          <li>{t('Signs PDF files with a USB token (digital certificate).')}</li>
          <li>{t('Updates automatically when a new version is released.')}</li>
          <li>{t('Installs for the current user only, no administrator rights needed.')}</li>
        </>}
      </ul>
      <h2 className="bs-h2" id="gl-shortcuts">{t('Keyboard shortcuts')}</h2>
      <p className="muted">{t('Same shortcuts as Microsoft Office. Press F1 anywhere to open this list.')}</p>
      {shortcutGroups().map((g) => (
        <div key={g.title} className="keys-group">
          <h3>{g.title}</h3>
          <table className="keys"><tbody>{g.keys.map(([k, v]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{v}</td></tr>)}</tbody></table>
        </div>
      ))}
      <p className="muted">GreenLight Office {CURRENT_VERSION} · {PLATFORM} · {new Date().getFullYear()}</p>
    </>
  );
}

/** Phản hồi ẩn danh: không gửi tên, email hay thông tin máy; chỉ nội dung, phân loại, phiên bản app. */
function FeedbackForm() {
  const [category, setCategory] = useState<'bug' | 'idea' | 'other'>('idea');
  const [rating, setRating] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [state, setState] = useState<'' | 'sending' | 'sent' | 'error'>('');
  const [err, setErr] = useState('');
  const submit = async () => {
    setState('sending'); setErr('');
    try { await sendFeedback({ category, rating, message: message.trim(), device: deviceId() }); setState('sent'); setMessage(''); setRating(null); }
    catch (e) { setErr((e as Error).message); setState('error'); }
  };
  return (
    <div className="fb-form">
      <p className="muted">{t('Feedback includes your device code ({c}) so we can reply about this computer. Your name, email and computer details are not sent.', { c: deviceCode() })}</p>
      <div className="fb-row">
        {(['bug', 'idea', 'other'] as const).map((c) => (
          <label key={c} className="radio"><input type="radio" checked={category === c} onChange={() => setCategory(c)} />
            {t(c === 'bug' ? 'Report a problem' : c === 'idea' ? 'Suggestion' : 'Other')}</label>
        ))}
      </div>
      <div className="fb-row fb-stars" title={t('How satisfied are you?')}>
        <span className="muted">{t('How satisfied are you?')}</span>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} className={rating != null && n <= rating ? 'on' : ''} onClick={() => setRating(rating === n ? null : n)} aria-label={`${n}/5`}>★</button>
        ))}
      </div>
      <textarea rows={5} maxLength={4000} value={message} placeholder={t('Describe the problem or your idea…')}
        onChange={(e) => { setMessage(e.target.value); if (state === 'sent') setState(''); }} />
      <div className="fb-row">
        <button className="btn primary" disabled={message.trim().length < 3 || state === 'sending'} onClick={submit}>
          {state === 'sending' ? t('Sending…') : t('Send')}
        </button>
        {state === 'sent' && <span className="status ok">{t('Thank you! Your feedback has been sent.')}</span>}
        {state === 'error' && <span className="status bad">{t("Couldn't send: {e}", { e: err })}</span>}
      </div>
    </div>
  );
}

function InfoPage({ doc }: { doc: DocCtx }) {
  return (
    <>
      <h1>{t('Information about {name}', { name: doc.name })}</h1>
      <div className="info-grid">
        <div>
          {/\.(docx|xlsx|pptx)$/i.test(doc.name) ? <>
            <h2 className="bs-h2">{t('Compatibility')}</h2>
            <p className="muted">{t('Saved as Office Open XML (.docx/.xlsx/.pptx), readable by Microsoft Office 2007 and later.')}</p>
          </> : <h2 className="bs-h2">{t('Save')}</h2>}
          <p className="muted">{!HAS_DISK ? t('Saving downloads the file to this computer.')
            : !doc.onSave ? t('This file is open for viewing only. Use Save As to save a copy or a PDF.')
            : doc.fmt.kind === 'slides' ? t('Save asks for a name the first time so that the original file is kept, then writes straight to the new file.')
            : doc.id && docPath(doc.id) ? t('Save writes straight to the file that is open. Use Save As to choose another folder or name.')
            : t('This document has no file on this computer yet: Save asks where to put it.')}</p>
        </div>
        <div className="props">
          <h2 className="bs-h2">{t('Properties')}</h2>
          <table><tbody>
            <tr><td>{t('Type')}</td><td>{t(doc.fmt.label)}</td></tr>
            {doc.id && docPath(doc.id) && <tr><td>{t('Location')}</td><td className="path-cell">{docPath(doc.id)}</td></tr>}
            {doc.size != null && <tr><td>{t('Size')}</td><td>{fmtSize(doc.size)}</td></tr>}
            {doc.status && <tr><td>{t('Pages')}</td><td>{doc.status.pages}</td></tr>}
            {doc.status && <tr><td>{t('Words')}</td><td>{doc.status.words}</td></tr>}
          </tbody></table>
        </div>
      </div>
    </>
  );
}

/** Xem trước các trang dựng từ trang soạn thảo (Writer). Thu nhỏ bằng transform để không làm đổi bố cục chữ. */
function PagesView({ pages, fit }: { pages: PrintPages; fit?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [z, setZ] = useState(1);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setZ(Math.max(0.2, Math.min(1, (el.clientWidth - 48) / pages.w))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [pages.w, fit]);
  const gap = 16;
  const fullH = pages.count * (pages.h + gap) + gap;
  return (
    <div ref={box} className="pages-wrap">
      <div style={{ width: (pages.w + 2 * gap) * z, height: fullH * z, margin: '0 auto', overflow: 'hidden' }}>
        <div className="pages-view" style={{ width: pages.w + 2 * gap, transform: `scale(${z})`, transformOrigin: '0 0' }}
          dangerouslySetInnerHTML={{ __html: pages.html }} />
      </div>
    </div>
  );
}

/** Phần đầu trang In: nút In lớn + số bản (như Word) */
function PrintHead({ disabled, printing, onPrint, copies, setCopies }: { disabled?: boolean; printing: boolean; onPrint: () => void; copies: number; setCopies: (n: number) => void }) {
  return (
    <div className="print-head">
      <button className="print-big" disabled={disabled || printing} onClick={onPrint}><Icon n="print" s={34} /><span>{printing ? t('Printing…') : t('Print')}</span></button>
      <label className="print-copies">{t('Copies:')}
        <input type="number" min={1} max={99} value={copies} onChange={(e) => setCopies(Math.max(1, Math.min(99, Number(e.target.value) || 1)))} />
      </label>
    </div>
  );
}

/** Nút gạt In mặc định / In tương thích (cách cũ), chỉ có ở Tùy chọn > Chế độ in. Lưu ngay cho các lần in sau. */
function PrintModeSwitch({ on, set }: { on: boolean; set: (v: boolean) => void }) {
  return (
    <div className="opt-row print-mode">
      <button type="button" role="switch" aria-checked={on} aria-label={t('Default printing')} className={`gl-switch ${on ? 'on' : ''}`}
        onClick={() => { setPreferDirect(!on); set(!on); }}><i /></button>
      <b>{on ? t('Default printing') : t('Compatible printing (classic)')}</b>
    </div>
  );
}

/** Báo khi máy in không có khổ giấy của tài liệu và bản in sẽ được co vừa khổ giấy của máy in */
function PaperNote({ page, printer }: { page: { w: number; h: number }; printer?: Printer }) {
  const paper = CAN_NATIVE_PDF ? printerPaperFor(page, printer) : null;
  if (!paper) return null;
  const cm = (mm: number) => (mm / 10).toFixed(2).replace(/\.?0+$/, '').replace('.', ',');
  return <p className="muted">{t('This printer has no paper of the document size. Pages will be shrunk to fit its {w} cm x {h} cm paper so nothing is cut off.', { w: cm(paper[0]), h: cm(paper[1]) })}</p>;
}

/** In văn bản (trang dựng từ trình soạn thảo) */
function PagesPrintPage({ doc }: { doc: DocCtx }) {
  const [raw] = useState(() => doc.makePages!());
  const [ps, setPs] = usePrintSetup();
  const pr = usePrinters();
  const [copies, setCopies] = useState(1);
  // Trang đang xem: Văn bản báo qua thanh trạng thái, Trình chiếu báo kèm bộ trang
  const current = doc.status?.page ?? raw.current;
  const sel = chosenPages(ps, raw.count, current);
  const pages = useMemo(() => layoutPages(selectPages(raw, sel === 'bad' ? null : sel), ps.paper, ps.orient, ps.margin), [raw, sel && sel !== 'bad' ? sel.join() : '', ps.paper, ps.orient, ps.margin]);
  const [msg, setMsg] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const prevPage = usePageTracker(box, '.pages-view > *', [pages]);
  const doPrint = () => {
    if (sel === 'bad') return;
    const out = ps.paper === 'doc' && CAN_NATIVE_PDF ? fitToPrinter(pages, pr.cur) : pages;
    pr.act('print', () => printTo(out, CAN_NATIVE_PDF ? pr.printer : '', { copies, duplex: ps.duplex, collate: ps.collate, perSheet: ps.perSheet }));
  };
  const exportPdf = async () => {
    setMsg('');
    try {
      const pdf = await pagesToPdf(pages);
      if (pdf) download(pdf, doc.name.replace(/\.[^.]+$/, '.pdf'), 'application/pdf');
      else setMsg(t('In the print dialog, choose "Save as PDF" as the printer.'));
    } catch (e) { setMsg((e as Error).message); }
  };
  return (
    <div className="print-page">
      <div className="print-left">
        <h1>{t('Print')}</h1>
        <PrintHead printing={pr.busy === 'print'} disabled={sel === 'bad' || !raw.count} onPrint={doPrint} copies={copies} setCopies={setCopies} />
        <h2 className="bs-h2">{t('Printer')}</h2>
        <PrinterSection pr={pr} onSystem={CAN_NATIVE_PDF ? () => printPages(pages) : undefined} />
        {pr.err && <p className="status bad">{pr.err}</p>}
        <h2 className="bs-h2">{t('Settings')}</h2>
        <SettingsSection s={ps} set={setPs} total={raw.count} current={current} pr={pr}
          docSize={{ w: raw.w / 96 * 2.54, h: raw.h / 96 * 2.54 }} />
        <p className="muted">{t('{n} pages', { n: pages.count })}</p>
        {ps.paper === 'doc' && <PaperNote page={raw} printer={pr.cur} />}
        <button className="btn" onClick={exportPdf}><Icon n="pdf" s={16} /> {t('Export to PDF')}</button>
        {msg && <p className="muted">{msg}</p>}
      </div>
      <div className="print-right">
        <div className="print-preview" ref={box}><PagesView pages={pages} fit /></div>
        <div className="print-pagebar"><PageIndicator buttons page={prevPage.page} total={prevPage.total} onGo={(n) => scrollToPage(box.current, '.pages-view > *', n)} /></div>
      </div>
    </div>
  );
}

/** Co giãn và hướng giấy của Bảng tính đã chọn ở trang In (nhớ cho các lần sau). Xuất PDF từ menu Tệp và Lưu Như dùng chung để ra cùng một tệp. */
function sheetPrintOpts(): SheetPrintOpts {
  const def: SheetPrintOpts = { fit: 'cols', orient: 'keep' };
  try { return { ...def, ...JSON.parse(localStorage.getItem('gl.sheetPrint') || '{}') }; } catch { return def; }
}

/** In bảng tính / PDF (từ tệp PDF) */
function PrintPage({ doc }: { doc: DocCtx }) {
  const [pdf, setPdf] = useState<ArrayBuffer | null>(null);
  const [err, setErr] = useState('');
  const [fitZoom, setFitZoom] = useState(0.75);
  // Trang rộng nhất (trang ngang ~1123px) để thu nhỏ cho vừa khung xem trước, không bị mất cột
  const [pageW, setPageW] = useState(792);
  const [info, setInfo] = useState<{ n: number; w: number; h: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const prevPage = usePageTracker(box, '.pdf-page');
  const [opts, setOpts] = useState<SheetPrintOpts>(sheetPrintOpts);
  const [ps, setPs] = usePrintSetup();
  const pr = usePrinters();
  const [copies, setCopies] = useState(1);
  const total = info?.n ?? 1;
  const sel = chosenPages(ps, total);
  // Dòng báo dưới nút In: đã in bằng In mặc định hay In tương thích (và vì sao)
  const [sent, setSent] = useState('');
  const doPrint = () => {
    if (!pdf || sel === 'bad') return;
    // Bảng tính: hướng giấy đã áp dụng khi dựng PDF
    const orient = doc.sheetPrint ? 'auto' : ps.orient;
    const plain = !sel && ps.paper === 'doc' && orient === 'auto' && ps.margin === 'none';
    if ((!CAN_NATIVE_PDF || !pr.printer) && plain) { printPdf(pdf); return; }
    setSent('');
    const direct = DIRECT_PDF && preferDirect(); // lựa chọn ở Tùy chọn > Chế độ in
    pr.act('print', async () => {
      const job = { copies, duplex: ps.duplex, collate: ps.collate, perSheet: ps.perSheet };
      let why = '';
      // In mặc định: tệp PDF tới máy in dạng vector, đúng 100% như Word. Chỉ khi giữ nguyên trang (khổ, hướng, lề của tài liệu, 1 trang mỗi tờ).
      if (direct) {
        const fits = ps.paper === 'doc' && orient === 'auto' && ps.margin === 'none' && ps.perSheet === 1;
        const r = fits ? await printPdfDirect(pdf, pr.printer, sel || null, job, doc.name) : { state: 'legacy' as const, reason: 'layout' };
        if (r.state === 'sent') { setSent(t('Sent to the printer with default printing.')); return; }
        why = r.reason;
      }
      // In tương thích (cách cũ): ảnh trang dựng đúng độ phân giải của máy in (600 dpi)
      const laid = layoutPages(await pdfToPrintPages(pdf, printDpi(pr.cur), sel || null), ps.paper, orient, ps.margin);
      const pp = ps.paper === 'doc' && CAN_NATIVE_PDF ? fitToPrinter(laid, pr.cur) : laid;
      await printTo(pp, CAN_NATIVE_PDF ? pr.printer : '', job);
      if (direct) setSent(t('Sent with compatible printing because {why}.', { why: directReason(why) }));
    });
  };
  const setOpt = (o: Partial<SheetPrintOpts>) => { const v = { ...opts, ...o }; localStorage.setItem('gl.sheetPrint', JSON.stringify(v)); setOpts(v); };
  useEffect(() => {
    let live = true;
    setPdf(null); setErr('');
    doc.makePdf!(doc.sheetPrint ? opts : undefined).then((p) => live && setPdf(p), (e) => live && setErr((e as Error).message));
    return () => { live = false; };
  }, [opts.fit, opts.orient]);
  // Số trang và khổ giấy của PDF (cho phạm vi trang và ô Khổ giấy)
  useEffect(() => {
    if (!pdf) return;
    let live = true;
    pdfInfo(pdf).then((i) => live && setInfo(i), () => {});
    return () => { live = false; };
  }, [pdf]);
  // Trang A4 dọc ở 100% rộng khoảng 792px: thu nhỏ cho vừa khung xem trước
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setFitZoom(Math.max(0.2, Math.min(1, (el.clientWidth - 48) / pageW))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [pageW]);
  const sheetCards = doc.sheetPrint && <>
    <PrintCard value={opts.orient} onChange={(orient) => setOpt({ orient })} opts={[
      { v: 'keep', title: t('As set for each sheet'), icon: ORIENT_ICONS.auto },
      { v: 'portrait', title: t('Portrait Orientation'), icon: ORIENT_ICONS.portrait },
      { v: 'landscape', title: t('Landscape Orientation'), icon: ORIENT_ICONS.landscape },
    ]} />
    <PrintCard value={opts.fit} onChange={(fit) => setOpt({ fit })} opts={[
      { v: 'cols', title: t('Fit All Columns on One Page'), sub: t('Shrink the printout so that it is one page wide'), icon: SCALE_ICON },
      { v: 'sheet', title: t('Fit Sheet on One Page'), sub: t('Shrink the printout so that it fits on one page'), icon: SCALE_ICON },
      { v: 'rows', title: t('Fit All Rows on One Page'), sub: t('Shrink the printout so that it is one page high'), icon: SCALE_ICON },
      { v: 'none', title: t('No Scaling'), sub: t('Print sheets at their actual size'), icon: SCALE_ICON },
      { v: 'keep', title: t('As set for each sheet'), icon: SCALE_ICON },
    ]} />
  </>;
  return (
    <div className="print-page">
      <div className="print-left">
        <h1>{t('Print')}</h1>
        <PrintHead printing={pr.busy === 'print'} disabled={!pdf || sel === 'bad'} onPrint={doPrint} copies={copies} setCopies={setCopies} />
        <h2 className="bs-h2">{t('Printer')}</h2>
        {sent && <p className="muted print-sent">{sent}</p>}
        <PrinterSection pr={pr} onSystem={CAN_NATIVE_PDF && pdf ? () => printPdf(pdf) : undefined} />
        {pr.err && <p className="status bad">{pr.err}</p>}
        <h2 className="bs-h2">{t('Settings')}</h2>
        <SettingsSection s={ps} set={setPs} total={total} pr={pr} noOrient={!!doc.sheetPrint} extra={sheetCards}
          docSize={info ? { w: info.w / 72 * 2.54, h: info.h / 72 * 2.54 } : undefined} />
        {info && ps.paper === 'doc' && <PaperNote page={{ w: info.w / 72 * 96, h: info.h / 72 * 96 }} printer={pr.cur} />}
        <button className="btn" disabled={!pdf} onClick={() => pdf && download(pdf, doc.name.replace(/\.[^.]+$/, '.pdf'), 'application/pdf')}>
          <Icon n="pdf" s={16} /> {t('Export to PDF')}
        </button>
      </div>
      <div className="print-right">
        <div className="print-preview" ref={box}>
          {err ? <ErrorBox msg={err} /> : pdf ? <PdfView data={pdf} zoom={fitZoom} onPageWidth={setPageW} /> : <div className="loading">{t('Generating preview…')}</div>}
        </div>
        <div className="print-pagebar"><PageIndicator buttons page={prevPage.page} total={prevPage.total} onGo={(n) => scrollToPage(box.current, '.pdf-page', n)} /></div>
      </div>
    </div>
  );
}

function SaveAsPage({ doc }: { doc: DocCtx }) {
  const types = doc.saveTypes;
  const [type, setType] = useState(types[0].ext);
  const [name, setName] = useState(doc.name.replace(/\.[^.]+$/, ''));
  // Nơi lưu đã chọn bằng hộp thoại của Windows (đường dẫn đầy đủ). Chưa chọn: hiện thư mục của tệp đang mở.
  const [picked, setPicked] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const cur = doc.id ? docPath(doc.id) : undefined;
  const full = `${name.trim()}.${type}`;
  // Đổi tên / kiểu tệp sau khi đã chọn nơi lưu thì đường dẫn đã chọn không còn đúng: phải chọn lại
  const pickedOk = !!picked && picked.slice(dirName(picked).length + 1).toLowerCase() === full.toLowerCase();
  const browse = async () => {
    setErr('');
    try {
      const r = await pickSavePath(doc.id ?? '', full);
      if (!r?.path) return;
      const n = r.name;
      const ext = (n.split('.').pop() || '').toLowerCase();
      if (types.some((x) => x.ext === ext)) { setType(ext); setName(n.replace(/\.[^.]+$/, '')); setPicked(r.path); }
      else { setPicked(null); setErr(t('Choose one of the file types in the list.')); }
    } catch (e) { setErr((e as Error).message); }
  };
  return (
    <>
      <h1>{t('Save As')}</h1>
      <div className="saveas">
        <label>{t('File name')}<input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
        <label>{t('Save as type')}
          <select value={type} onChange={(e) => setType(e.target.value)}>
            {types.map((x) => <option key={x.ext} value={x.ext}>{x.label} (*.{x.ext})</option>)}
          </select>
        </label>
        {HAS_PICK && (
          <label>{t('Save in')}
            <span className="saveas-where">
              <input readOnly value={pickedOk ? dirName(picked!) : cur ? dirName(cur) : ''} placeholder={t('No folder chosen yet')} title={pickedOk ? picked! : cur ?? ''} />
              <button className="btn" onClick={browse}><Icon n="open" s={16} /> {t('Choose folder…')}</button>
            </span>
          </label>
        )}
        <div><button className="btn primary" disabled={!name.trim()} onClick={() => void doc.onSaveAs(full, type, pickedOk ? picked! : undefined).then((ok) => { if (ok) doc.onBack(); })}>{t('Save')}</button></div>
        {err && <p className="status bad">{err}</p>}
        <p className="muted">{!HAS_DISK ? t('Saving downloads the file to this computer.')
          : pickedOk ? t('The file will be saved as: {p}', { p: picked! })
          : HAS_PICK ? t('Press "Choose folder…" to pick where to save, or press Save and choose in the next step.')
          : t('Choose where to save the file in the next step.')}</p>
      </div>
    </>
  );
}

/* ================= Phần chung của cửa sổ tài liệu ================= */
export function RibbonTabs({ tabs, tab, setTab, onFile, fileColor, right }: {
  tabs: { k: string; label: string; ctx?: string }[]; tab: string; setTab: (k: string) => void;
  onFile: () => void; fileColor: string; right?: ReactNode;
}) {
  return (
    // Giữ con trỏ trong tài liệu khi bấm các thẻ Ribbon, như Office
    <div className="ribbon-tabs" onMouseDown={(e) => { if ((e.target as HTMLElement).closest('button')) e.preventDefault(); }}>
      <button className="file-tab" style={{ background: fileColor }} onClick={onFile}>{t('File')}</button>
      {tabs.map((x) => (
        <button key={x.k} className={`rtab ${tab === x.k ? 'on' : ''} ${x.ctx ? 'ctx' : ''}`} data-ctx={x.ctx} onClick={() => setTab(x.k)}>{x.label}</button>
      ))}
      <span className="rtab-right">{right}</span>
    </div>
  );
}
/* ================= Nút Chia sẻ (Zalo, Telegram, WhatsApp, Viber, Messenger) ================= */
export function ShareButton({ getFile, flash }: { getFile: () => Promise<{ name: string; data: ArrayBuffer }>; flash: (m: string) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  const run = async (fn: (f: { name: string; data: ArrayBuffer }) => Promise<string | void>) => {
    setOpen(false); setBusy(true);
    try { const msg = await fn(await getFile()); if (msg) flash(msg); }
    catch (e) { flash(t("Couldn't share: {e}", { e: (e as Error).message })); }
    finally { setBusy(false); }
  };
  const to = (app: ShareApp, label: string) => run(async (f) => {
    const how = await shareTo(app, f.name, f.data);
    if (how === 'app') return t('"{name}" is copied. In {app}, open a chat and press Ctrl+V to send.', { name: f.name, app: label });
    if (how === 'folder') return t('"{name}" is copied. Paste it (Ctrl+V) into any chat or email.', { name: f.name });
    if (how === 'web') return t('"{name}" was downloaded. Drag it into the {app} chat to send.', { name: f.name, app: label });
    return t('"{name}" was downloaded. Attach it in {app} to send.', { name: f.name, app: label });
  });

  return (
    <div className="share-box" ref={box}>
      <button className={`share-btn ${open ? 'on' : ''}`} disabled={busy} onClick={() => setOpen(!open)} title={t('Share this file')}>
        <Icon n="share" s={14} /> {busy ? t('Preparing…') : t('Share')}
      </button>
      {open && (
        <div className="share-menu" role="menu">
          <div className="share-head">{t('Send a copy to')}</div>
          {(IS_MOBILE_APP || (!IS_DESKTOP && canSystemShare('x.pdf'))) && (
            <button role="menuitem" onClick={() => run(async (f) => { await (IS_MOBILE_APP ? shareTo('folder', f.name, f.data) : systemShare(f.name, f.data)); })}>
              <span className="share-ic" style={{ background: '#1f7a3f' }}><Icon n="share" s={13} /></span>{t('Share via device…')}
            </button>
          )}
          {!IS_MOBILE_APP && SHARE_APPS.map((a) => (
            <button key={a.k} role="menuitem" onClick={() => to(a.k, a.label)}>
              <span className="share-ic" style={{ background: a.color }}>{a.letter}</span>{a.label}
            </button>
          ))}
          {IS_DESKTOP && (
            <button role="menuitem" onClick={() => to('folder', '')}>
              <span className="share-ic" style={{ background: '#6b7785' }}><Icon n="open" s={13} /></span>{t('Copy file (other apps, email)')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
export function QatButton({ icon, title, onClick, disabled }: { icon: IconName; title: string; onClick: () => void; disabled?: boolean }) {
  return <button className="qat-btn" title={title} onClick={onClick} disabled={disabled}><Icon n={icon} s={15} /></button>;
}
export function Group({ label, children }: { label: string; children: ReactNode }) {
  return <div className="rgroup"><div className="rgroup-items">{children}</div><div className="rgroup-label">{label}</div></div>;
}
export function Big({ icon, label, onClick, active, disabled, title }: { icon: IconName; label: string; onClick: () => void; active?: boolean; disabled?: boolean; title?: string }) {
  return <button className={`big${active ? ' on' : ''}`} onClick={onClick} disabled={disabled} title={title}><Icon n={icon} s={26} /><span>{label}</span></button>;
}
/** Ctrl + cuộn chuột trên vùng tài liệu: phóng to / thu nhỏ như Office */
export function useCtrlWheel(ref: { current: HTMLElement | null }, zoom: number, setZoom: (z: number) => void, on = true) {
  const zr = useRef(zoom);
  zr.current = zoom;
  useEffect(() => {
    const el = ref.current;
    if (!el || !on) return;
    const h = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      zr.current = wheelZoom(zr.current, e.deltaY, e.deltaMode);
      setZoom(zr.current);
    };
    el.addEventListener('wheel', h, { passive: false });
    return () => el.removeEventListener('wheel', h);
  }, [on]);
}
/** Nút chế độ xem ở thanh trạng thái (như Word): 1 trang, 2 trang, 4 trang */
function PageViewBtns({ multi, onPick }: { multi: number; onPick: (n: 1 | 2 | 4) => void }) {
  const ic = (n: number) => (
    <svg width="16" height="14" viewBox="0 0 16 14">{Array.from({ length: n }, (_, i) => {
      const w = n === 1 ? 8 : n === 2 ? 6 : 3, gap = 1, x0 = (16 - (n * w + (n - 1) * gap)) / 2;
      return <rect key={i} x={x0 + i * (w + gap)} y="1.5" width={w} height="11" fill="#fff" stroke="currentColor" />;
    })}</svg>
  );
  return (
    <div className="pv-btns">
      {([1, 2, 4] as const).map((n) => (
        <button key={n} className={multi === n ? 'on' : ''} onClick={() => onPick(n)}
          title={n === 1 ? t('One Page') : n === 2 ? t('Two Pages') : t('Four Pages')}>{ic(n)}</button>
      ))}
    </div>
  );
}
export function ZoomBar({ zoom, setZoom }: { zoom: number; setZoom: (z: number) => void }) {
  const z = (v: number) => setZoom(Math.min(5, Math.max(0.1, Math.round(v * 100) / 100)));
  return (
    <div className="zoombar" title={t('Ctrl + mouse wheel to zoom')}>
      <span className="zoom-val">{Math.round(zoom * 100)}%</span>
      <button onClick={() => z(zoom - 0.1)}>−</button>
      <input type="range" min={10} max={500} value={Math.round(zoom * 100)} onChange={(e) => z(+e.target.value / 100)} />
      <button onClick={() => z(zoom + 0.1)}>+</button>
    </div>
  );
}

/* ================= Hộp ký số: chọn chứng thư trong USB token, nhập mã PIN ================= */
function SignDialog({ onCancel, onSign, errText }: {
  onCancel: () => void; onSign: (c: CertInfo, pin: string) => Promise<void>; errText: (e: unknown) => string;
}) {
  const [certs, setCerts] = useState<CertInfo[] | null>(null);
  const [sel, setSel] = useState('');
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const pinRef = useRef<HTMLInputElement>(null);
  const load = useCallback(() => {
    setCerts(null); setErr('');
    listCertificates().then((l) => { setCerts(l); setSel((s) => (l.some((c) => c.thumb === s) ? s : l[0]?.thumb ?? '')); setTimeout(() => pinRef.current?.focus(), 50); },
      (e) => { setCerts([]); setErr(errText(e)); });
  }, [errText]);
  useEffect(load, []);
  const cert = certs?.find((c) => c.thumb === sel);
  const expired = (c: CertInfo) => c.validTo < new Date().toISOString().slice(0, 10);
  const fmtD = (d: string) => d.split('-').reverse().join('/');
  const sign = async () => {
    if (!cert || busy) return;
    setBusy(true); setErr('');
    try { await onSign(cert, pin); }
    catch (e) {
      const m = errText(e);
      setErr(m === 'WRONG_PIN' ? t('Wrong PIN. Please try again.') : m === 'PIN_BLOCKED' ? t('The USB token is locked because of too many wrong PINs. Contact your certificate provider.')
        : m === 'NO_TOKEN' ? t('Cannot read the USB token. Plug it in and make sure its software is running.')
        : m === 'cancelled' ? t('Signing was cancelled.') : t('Could not sign: {e}', { e: m }));
      if (m === 'WRONG_PIN') { setPin(''); pinRef.current?.focus(); }
    } finally { setBusy(false); }
  };
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <div className="modal sign-dlg" role="dialog" aria-label={t('Sign with digital certificate')}>
        <div className="modal-title"><Icon n="usbkey" s={18} /> {t('Sign with digital certificate')}<span className="spacer" />
          <button className="x" onClick={onCancel} disabled={busy} aria-label={t('Close')}><Icon n="close" s={14} /></button></div>
        <div className="sign-body">
          <div className="sign-head"><b>{t('Step 2/2')}</b> · {t('Choose the certificate read from your USB token')}
            <button className="link" onClick={load} disabled={busy}>⟳ {t('Refresh')}</button></div>
          <div className="cert-list">
            {certs === null ? <div className="cert-empty">{t('Reading certificates…')}</div>
              : certs.length === 0 ? <div className="cert-empty">{t('No digital certificate found. Plug in your USB token, make sure its software (VNPT-CA, Viettel-CA, BKAV-CA, FPT-CA…) is running, then click Refresh.')}</div>
              : certs.map((c) => (
                <label key={c.thumb} className={`cert-row${c.thumb === sel ? ' on' : ''}`}>
                  <input type="radio" name="cert" checked={c.thumb === sel} onChange={() => setSel(c.thumb)} disabled={busy} />
                  <span className="cert-main">
                    <b>{c.name}</b>{c.org && c.org !== c.name && <span> · {c.org}</span>}
                    <small>{t('Issued by')}: {c.issuer} · {t('Valid')}: {fmtD(c.validFrom)} – {fmtD(c.validTo)}{expired(c) && ` (${t('expired')})`}</small>
                    <small className="cert-prov">{c.provider || '—'}</small>
                  </span>
                  <span className={`cert-tag${c.token ? ' token' : ''}`}>{c.token ? 'USB token' : t('On this PC')}</span>
                </label>
              ))}
          </div>
          <label className="pin-row">{t('PIN of the USB token')}
            <input ref={pinRef} type="password" value={pin} autoComplete="off" disabled={busy || !cert}
              onChange={(e) => setPin(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && sign()} placeholder={t('Leave empty if the token software asks for it')} />
          </label>
          {err && <div className="status bad">{err}</div>}
        </div>
        <div className="modal-foot">
          <button className="btn" onClick={onCancel} disabled={busy}>{t('Cancel')}</button>
          <button className="btn primary" onClick={sign} disabled={!cert || busy}>{busy ? t('Signing…') : t('Sign')}</button>
        </div>
      </div>
    </div>
  );
}

/* ================= Cửa sổ xem (Dạng xem được Bảo vệ) ================= */
const HL_COLORS = ['#ffe14d', '#8ef08a', '#8fd3ff', '#ffa3d7', '#ffbe6b', '#ff8a80', '#ffffff', '#000000'];
function DocWindow({ patchDoc, onSavedAs, onPdfCopy, doc, active, qatEl, onEdit, onClose, flash, shared }: {
  patchDoc: (id:string, changes:Partial<OpenDoc>)=>void;
  /** Vừa lưu sang tên khác: đổi tên thẻ, ghi vào Gần đây */
  onSavedAs: (data: ArrayBuffer, name: string) => void;
  onPdfCopy: (name: string, bytes: ArrayBuffer) => Promise<void>;
  doc: OpenDoc; active: boolean; qatEl: HTMLDivElement | null; onEdit: (data: ArrayBuffer, openAi?: boolean) => void;
  onClose: () => void; flash: (m: string) => void; shared: Shared;
}) {
  const [data, setData] = useState<ArrayBuffer>(doc.data!);
  const [enabling, setEnabling] = useState(false);
  // PDF: đánh dấu và ký số
  const [operation, setOperation] = useState<keyof typeof pdfLabels | null>(null);
  const [tool, setTool] = useState<PdfTool>('none');
  const [hlColor, setHlColor] = useState(HL_COLORS[0]);
  const [marks, setMarks] = useState<Highlight[]>([]);
  const [signAt, setSignAt] = useState<{ page: number; rect: Rect } | null>(null);
  // PDF: chỉnh sửa (chữ, ảnh, vùng che chưa ghi vào tệp)
  const [edits, setEdits] = useState<EditObj[]>([]);
  const [selId, setSelId] = useState<string | null>(null);
  const [textStyle, setTextStyle] = useState<TextStyle>({ family: 'sans', size: 12, color: '#000000', bold: false, italic: false });
  const [working, setWorking] = useState(false);
  const imgPick = useRef<HTMLInputElement>(null);
  const busy = '';
  // Hoàn tác / Làm lại (đánh dấu, lưu, ký)
  const [rotation,setRotation]=useState(0);
  const [targetPage,setTargetPage]=useState(1);
  // Thẻ nhận từ cửa sổ khác lúc còn thay đổi chưa lưu (carryDirty): chưa có bản nào trên đĩa khớp với nội dung này
  const [saved,setSaved]=useState<{data:ArrayBuffer|null;rotation:number}>({data:doc.carryDirty?null:data,rotation:0});
  type Snap = { rotation:number; data: ArrayBuffer; marks: Highlight[]; edits: EditObj[] };
  const [undoStack, setUndoStack] = useState<Snap[]>([]);
  const [redoStack, setRedoStack] = useState<Snap[]>([]);
  const [sigs, setSigs] = useState<SigInfo[]>([]);
  const [ver, setVer] = useState<(VerifyResult | null | undefined)[]>([]);
  const fitW = doc.fmt.kind === 'slides' ? 960 : 800;
  const [zoom, setZoom] = useState(() => (doc.fmt.kind === 'writer' || doc.fmt.kind === 'pdf' || doc.fmt.kind === 'slides' ? fitPageZoom(fitW) : 1));
  const [info, setInfo] = useState('');
  const [tab, setTab] = useState('home');
  const [backstage, setBackstage] = useState(false);
  const [pdf, setPdf] = useState<ArrayBuffer | null>(null);
  const [convErr, setConvErr] = useState('');
  const [viaServer, setViaServer] = useState(doc.fmt.engine === 'convert');
  const meta = KIND_META[doc.fmt.kind];
  // Bảng tính chỉ tới đây ở app di động (nơi khác mở thẳng trình soạn)
  const canEdit = CAN_EDIT && (doc.fmt.kind === 'writer' || doc.fmt.engine === 'pptx' || doc.fmt.engine === 'sheet');
  // Văn bản: có lõi ONLYOFFICE thì xem bằng chính lõi đó (bố cục như khi soạn), kể cả .doc/.rtf/.odt mà không cần máy chủ
  const oo = useOnlyoffice();
  const ooKind = isOoWriter(doc.fmt);
  const ooView = oo === true && ooKind;
  const ooRef = useRef<EditorHandle>(null);

  const enableEditing = async (openAi = false) => {
    setEnabling(true);
    try { onEdit(doc.fmt.engine === 'docx' || doc.fmt.engine === 'pptx' || doc.fmt.engine === 'sheet' || ooView ? data : doc.fmt.engine === 'text' ? await textToDocx(decodeText(data)) : await convert(doc.name, data, 'docx'), openAi); }
    catch (e) { flash((e as Error).message); }
    finally { setEnabling(false); }
  };

  useEffect(() => {
    if (!viaServer || (ooKind && oo !== false)) return;
    setPdf(null); setConvErr('');
    convert(doc.name, data, 'pdf').then(setPdf, (e) => setConvErr(e.message));
  }, [doc, viaServer, oo]);

  const ext = (/\.([^.]+)$/.exec(doc.name)?.[1] ?? 'txt').toLowerCase();
  /** Lưu Như ở cửa sổ xem: PDF kèm các chỉnh sửa; tệp chỉ xem thì chép nguyên tệp gốc, hoặc xuất PDF */
  const saveViewAs = async (name: string, type: string, to?: string): Promise<boolean> => {
    if (isPdf) return savePdf({ name, to });
    try {
      const out = type === 'pdf' ? await makePdf() : data;
      const r = await saveOut(doc.id, out, name, type === 'pdf' ? { mime: 'application/pdf', copy: true, to } : { as: true, to });
      if (!r) return false;
      if (type !== 'pdf') onSavedAs(out, r.name);
      flash(t('Saved "{name}"', { name: r.path ?? r.name }));
      return true;
    } catch (e) { flash(t("Couldn't save: {e}", { e: (e as Error).message })); return false; }
  };
  // Đang ở trang Tệp thì khung ONLYOFFICE đã gỡ (ooRef rỗng): dựng PDF bằng bộ chuyển đổi
  const makePdf = async () => (ooView && ooRef.current ? (await ooRef.current.pdf!())! : doc.fmt.engine === 'pdf' ? await current() : pdf ?? convert(doc.name, data, 'pdf'));
  // Ctrl+P / Ctrl+F2: trang In; Alt+F: thẻ Tệp (như Office). Khung ONLYOFFICE chuyển các phím này ra app.
  const [bsInitial, setBsInitial] = useState<BsPage>('info');
  const [bsN, setBsN] = useState(0);
  // Tệp PDF đã dựng sẵn cho trang In (xem bằng lõi ONLYOFFICE). Mở trang Tệp bằng lối khác thì bỏ.
  const printReady = useRef<ArrayBuffer | null>(null);
  const openBackstage = (page: BsPage, ready: ArrayBuffer | null = null) => { printReady.current = ready; setBsInitial(page); setBsN((n) => n + 1); setBackstage(true); };
  /**
   * Mọi nút In, Ctrl+P và lệnh In của khung ONLYOFFICE đều mở trang In của app (Tệp > In), không gọi hộp thoại in của hệ thống.
   * src: tệp PDF khung ONLYOFFICE vừa dựng để in. Xem bằng lõi ONLYOFFICE thì phải có tệp PDF trước khi mở trang In,
   * vì trang Tệp thay chỗ khung xem (khung bị gỡ nên không xuất PDF được nữa).
   */
  const openPrint = (src?: Promise<ArrayBuffer | null>) => {
    const wait = src ?? (ooView ? ooRef.current?.pdf?.() : undefined);
    if (wait) wait.then((ready) => openBackstage('print', ready), (e) => flash((e as Error).message));
    else openBackstage('print');
  };
  const nav = useRef({ openBackstage, openPrint });
  nav.current = { openBackstage, openPrint };
  useEffect(() => {
    if (!active) return;
    const h = (e: KeyboardEvent) => {
      const c = combo(e);
      if (c === 'Ctrl+P' || c === 'Ctrl+F2') { e.preventDefault(); nav.current.openPrint(); }
      else if (c === 'Alt+F') { e.preventDefault(); nav.current.openBackstage('info'); }
      else if (c === 'F12' || c === 'Ctrl+Shift+S') { e.preventDefault(); nav.current.openBackstage('saveas'); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [active]);
  const areaRef = useRef<HTMLDivElement>(null);
  // Trang PDF đang xem / tổng số trang (thanh trạng thái)
  const pdfPages = usePageTracker(areaRef, '.pdf-page');
  // Trang chiếu đang xem / tổng số (xem .pptx)
  const [slidePages, setSlidePages] = useState<PageState>({ page: 0, total: 0 });
  const viewPages = pdfPages.total ? pdfPages : slidePages;
  const goPage = (n: number) => {
    if (pdfPages.total) { scrollToPage(areaRef.current, '.pdf-page', n); return; }
    const host = areaRef.current?.querySelector<HTMLIFrameElement>('.pptx-host')?.contentDocument?.body ?? null;
    scrollToPage(host, '.view-slide', n);
  };
  useCtrlWheel(areaRef, zoom, setZoom, !IS_MOBILE_APP);

  const [pageWidth, setPageWidth] = useState(0);
  const measureWidth = IS_MOBILE_APP ? setPageWidth : undefined;
  const minZoom = doc.fmt.engine === 'text' && !viaServer ? 1 : fitWidth(window.innerWidth, pageWidth || fitW);
  usePinchZoom(areaRef, zoom, setZoom, IS_MOBILE_APP && active && !backstage, minZoom);
  const fitMobile = useCallback(() => {
    const area = areaRef.current;
    if (!IS_MOBILE_APP || !area?.clientWidth) return;
    const table = area.querySelector<HTMLTableElement>('.grid');
    const width = pageWidth || table?.offsetWidth || fitW;
    const next = doc.fmt.engine === 'text' && !viaServer ? 1 : fitWidth(area.clientWidth, width);
    setZoom(next);
    area.scrollLeft = 0;
    const grid = area.querySelector<HTMLElement>('.grid-wrap');
    if (grid) grid.scrollLeft = 0;
    // Pinch zoom lives inside the iframe, even when React's zoom is unchanged.
    const slides = area.querySelector<HTMLIFrameElement>('.pptx-host')?.contentWindow as (Window & { setViewZoom?: (value: number) => void }) | null;
    slides?.setViewZoom?.(next);
  }, [fitW, pageWidth, doc.fmt.engine, viaServer]);
  useEffect(() => {
    if (!IS_MOBILE_APP || !active || (!['pdf', 'docx', 'pptx', 'convert'].includes(doc.fmt.engine) && !viaServer)) return;
    let width = window.innerWidth;
    const resize = () => {
      if (width === window.innerWidth) return;
      width = window.innerWidth;
      fitMobile();
    };
    fitMobile();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [active, doc.fmt.engine, fitMobile, viaServer]);

  const isPdf = doc.fmt.engine === 'pdf' && !viaServer;
  const pdfErr = (e: unknown) => {
    const m = (e as Error).message;
    return m === 'PDF_ENCRYPTED' ? t('This PDF is password-protected and cannot be changed.')
      : m === 'NO_SHELL' ? t('Digital signing with a USB token is available in the GreenLight Office Windows app.')
      : m === 'OLD_SHELL' ? t('Please update GreenLight Office to use this feature.') : m;
  };
  const snapshot = (d = data, m = marks, ed = edits) => { setUndoStack((u) => [...u.slice(-49), { data: d, marks: m, rotation, edits: ed }]); setRedoStack([]); };
  const undo = () => {
    const prev = undoStack[undoStack.length - 1];
    if (!prev) return;
    setUndoStack((u) => u.slice(0, -1)); setRedoStack((r) => [...r, { data, marks, rotation, edits }]);
    if (prev.data !== data) setData(prev.data);
    setMarks(prev.marks); setRotation(prev.rotation); setEdits(prev.edits); setSelId(null);
  };
  const redo = () => {
    const next = redoStack[redoStack.length - 1];
    if (!next) return;
    setRedoStack((r) => r.slice(0, -1)); setUndoStack((u) => [...u, { data, marks, rotation, edits }]);
    if (next.data !== data) setData(next.data);
    setMarks(next.marks); setRotation(next.rotation); setEdits(next.edits); setSelId(null);
  };
  const keys = useRef({ undo, redo });
  keys.current = { undo, redo };
  useEffect(() => {
    if (!active || !isPdf || operation) return;
    const h = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || (e.target instanceof Element && e.target.closest('input, textarea, [contenteditable]'))) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); keys.current.undo(); }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); keys.current.redo(); }
      else if (k === 's') { e.preventDefault(); void savePdf(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [active, isPdf, operation, data, marks, rotation, edits]);

  const liveEdits = edits.some(hasContent);
  /** Tệp hiện tại kèm các vùng đánh dấu và các chỉnh sửa chưa lưu */
  const current = async (record = true): Promise<ArrayBuffer> => {
    if(!isPdf)return data;
    let base=marks.length?(await saveHighlights(data,marks,'GreenLight Office')).buffer as ArrayBuffer:data;
    if(liveEdits)base=await applyEdits(base,edits,rotation);
    if(!record && (marks.length||liveEdits)){setData(base);setMarks([]);setEdits([]);setSelId(null)}
    return rotatedPdf(base,rotation,doc.name);
  };
  /** as: Lưu Như (tên mới, nơi lưu mới); không có thì ghi đè tệp đang mở */
  const savePdf=async(as?:{name:string;to?:string})=>{
    try{
      const out=await current();
      const r=await saveOut(doc.id,out,as?.name??doc.name,{mime:'application/pdf',as:!!as,to:as?.to});
      if(!r)return false;
      if(r.name!==doc.name||as)onSavedAs(out,r.name);
      if(HAS_DISK)flash(t('Saved "{name}"',{name:docPath(doc.id)??doc.name}));
      if(marks.length||liveEdits){snapshot();setData(out);setMarks([]);setEdits([]);setSelId(null);setRotation(0);setSaved({data:out,rotation:0})}
      else setSaved({data,rotation});
      return true;
    }catch(e){flash(pdfErr(e));return false}
  };
  const saveMarks=async()=>{if(await savePdf()){setTool('none');flash(t('Highlights saved to the PDF file.'))}};
  const dirtyPdf = data!==saved.data || rotation!==saved.rotation || marks.length>0 || liveEdits;
  useLayoutEffect(()=>{
    if(isPdf && !!doc.dirty!==dirtyPdf)patchDoc(doc.id,{dirty:dirtyPdf});
  },[doc.id,doc.dirty,isPdf,dirtyPdf,patchDoc]);
  useLayoutEffect(()=>{
    if(!isPdf)return;
    return registerSaver(doc.id,{snapshot:async()=>({data:await current(),name:doc.name}),save:()=>savePdf()});
  });
  // Mỗi lần đánh dấu / xoay trang: ghi nhận để tự động lưu
  useEffect(()=>{ if(isPdf && dirtyPdf) markChanged(doc.id); },[isPdf,dirtyPdf,data,marks,rotation,doc.id,edits]);
  const vn = (vi: string, en: string) => (lang === 'vi' ? vi : en);
  /** Ghi các chỉnh sửa đang chờ vào tệp (trước khi xoay hoặc gộp), trả về tệp sau khi ghi */
  async function bakeEdits(): Promise<ArrayBuffer | null> {
    if (!liveEdits) return data;
    try {
      const out = await applyEdits(data, edits, rotation);
      snapshot(); setData(out); setEdits([]); setSelId(null);
      return out;
    } catch (e) { flash(pdfErr(e)); return null; }
  }
  async function turn(delta:number){
    const page = visiblePage();
    if (liveEdits) { if (!await bakeEdits()) return; }
    else snapshot();
    setTargetPage(page);setRotation(x=>(x+delta+360)%360);
    if(sigs.length)flash(lang==='vi'?'Lưu bản xoay sẽ làm mất hiệu lực chữ ký số. Hãy giữ bản gốc.':'Saving a rotated copy invalidates signatures. Keep the original.');
  }
  const sigWarn = () => { if (sigs.length) flash(vn('Tệp này có chữ ký số. Lưu bản đã chỉnh sửa sẽ làm chữ ký mất hiệu lực, hãy giữ bản gốc.', 'This file is digitally signed. Saving an edited copy invalidates the signature. Keep the original.')); };
  const pickTool = (tl: PdfTool) => {
    if (tool === tl) { setTool('none'); return; }
    setTool(tl); setSelId(null);
    if (tl === 'text' || tl === 'edittext') void loadEditFonts().catch((e) => flash((e as Error).message));
  };
  const selObj = edits.find((e) => e.id === selId) ?? null;
  const selText = selObj?.kind === 'text' ? selObj : null;
  const shownStyle: TextStyle = selText ?? textStyle;
  const addEdit = (o: EditObj) => {
    if (!edits.length) sigWarn();
    snapshot(); setEdits((l) => [...l, o]); setSelId(o.id);
  };
  const changeEdit = (id: string, patch: EditPatch) => {
    const old = edits.find((e) => e.id === id);
    if (!old) return;
    // Lần gõ đầu tiên vào hộp chữ mới: gộp với bước "thêm hộp chữ" để hoàn tác không để lại hộp rỗng
    if (!(old.kind === 'text' && !old.text && !old.cover)) snapshot();
    setEdits((l) => l.map((e) => (e.id === id ? ({ ...e, ...patch } as EditObj) : e)));
  };
  const removeEdit = (id: string) => {
    const old = edits.find((e) => e.id === id);
    if (!old) return;
    if (hasContent(old)) snapshot();
    setEdits((l) => l.filter((e) => e.id !== id)); if (selId === id) setSelId(null);
  };
  /** Đổi kiểu chữ: áp cho hộp chữ đang chọn và dùng cho các hộp chữ thêm sau */
  const setStyle = (patch: Partial<TextStyle>) => {
    setTextStyle((st) => ({ ...st, ...patch }));
    if (selText) changeEdit(selText.id, patch);
  };
  const addImage = async (file: File) => {
    try {
      const bmp = await createImageBitmap(file);
      let bytes = new Uint8Array(await file.arrayBuffer());
      let mime: 'image/png' | 'image/jpeg' = 'image/jpeg';
      const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
      if (!isJpeg) { // PNG, WebP, BMP, GIF...: chuyển về PNG (giữ nền trong suốt)
        const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
        c.getContext('2d')!.drawImage(bmp, 0, 0);
        const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('PNG'))), 'image/png'));
        bytes = new Uint8Array(await blob.arrayBuffer()); mime = 'image/png';
      }
      const page = visiblePage() - 1;
      const node = areaRef.current?.querySelector<HTMLElement>(`.pdf-page[data-page="${page}"]`);
      const k = zoom * 1.33;
      let pw = 595, top = 40;
      if (node && areaRef.current) {
        const r = node.getBoundingClientRect(), a = areaRef.current.getBoundingClientRect();
        pw = r.width / k; top = Math.max(0, (a.top - r.top) / k) + 40;
      }
      const w = Math.min(bmp.width * 0.75, pw * 0.4), h = w * bmp.height / bmp.width;
      addEdit({ id: Math.random().toString(36).slice(2, 10), page, kind: 'image', x: (pw - w) / 2, y: top, w, h, bytes, mime, url: URL.createObjectURL(new Blob([bytes], { type: mime })) });
      setTool('none');
    } catch { flash(vn('Không đọc được tệp ảnh này.', 'Cannot read this image file.')); }
  };
  /** Thao tác trang: ghi mọi thay đổi đang chờ vào tệp rồi sửa cấu trúc trang */
  const pageOp = async (run: (base: ArrayBuffer, index: number) => Promise<ArrayBuffer>, goto: (index: number) => number) => {
    if (working) return;
    setWorking(true);
    try {
      const index = visiblePage() - 1;
      const out = await run(await current(), index);
      sigWarn();
      snapshot(); setData(out); setMarks([]); setEdits([]); setSelId(null); setRotation(0); setTargetPage(goto(index) + 1);
    } catch (e) {
      const m = (e as Error).message;
      flash(m === 'PDF_LAST_PAGE' ? vn('Không thể xóa trang duy nhất của tệp.', 'Cannot delete the only page of the file.') : pdfErr(e));
    } finally { setWorking(false); }
  };
  const flattenCurrent = () => pageOp(async (base, i) => {
    const shot = await pdfPageJpeg(base, i);
    return flattenPage(base, i, shot.jpeg, shot.w, shot.h);
  }, (i) => i);
  /** Bước 1: vẽ khung vị trí chữ ký */
  const [ink, setInk] = useState<{base:ArrayBuffer; index:number} | null>(null);
  const startSign = () => {
    if (IS_MOBILE_APP) {
      const index = visiblePage() - 1;
      current().then(base => setInk({base,index})).catch(e => flash(pdfErr(e)));
      return;
    }
    if (!canTokenSign()) { flash(t('Digital signing with a USB token is available in the GreenLight Office Windows app.')); return; }
    setSignAt(null); setTool('sign');
  };
  /** Bước 2: đã có khung → mở hộp chọn chứng thư số và nhập mã PIN */
  const placeSignature = (page: number, rect: Rect) => { setTool('none'); setSignAt({ page, rect }); };
  /** Bước 3: ký và chèn chữ ký vào PDF */
  const doSign = async (cert: CertInfo, pin: string) => {
    if (!signAt) return;
    const { page, rect } = signAt;
    const before = { data, marks, edits };
    const base = await current(false);
    const now = new Date();
    const png = await drawSignatureStamp(rect[2] - rect[0], rect[3] - rect[1], {
      title: t('Digitally signed'),
      rows: [`${t('Signed by')}: ${cert.name}`, ...(cert.org && cert.org !== cert.name ? [`${t('Organization')}: ${cert.org}`] : []),
        `${t('Date')}: ${now.toLocaleString(dateLocale, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })}`],
    });
    let out: Uint8Array;
    try { out = await signPdf(base, { page, rect, appearance: png, name: cert.name, sign: (d) => tokenSign(cert.thumb, d, pin) }); }
    catch (e) { if (base !== before.data) { setData(before.data); setMarks(before.marks); setEdits(before.edits); } throw e; }
    const buf = out.buffer as ArrayBuffer;
    snapshot(before.data, before.marks, before.edits);
    setData(buf); setRotation(0); setSaved({data:buf,rotation:0}); setSignAt(null);
    download(buf, doc.name.replace(/(\.pdf)?$/i, '') + `_${t('signed')}.pdf`, 'application/pdf');
    flash(t('Signed successfully. The signed file has been saved.'));
  };
  // Chữ ký số có trong tệp (và kiểm tra tính hợp lệ trên ứng dụng máy tính)
  useEffect(() => {
    if (!isPdf) return;
    let alive = true;
    setSigs([]); setVer([]);
    listSignatures(data).then(async (list) => {
      if (!alive) return;
      setSigs(list);
      if (!list.length || !canVerifySign()) return;
      for (let i = 0; i < list.length; i++) {
        const r = await verifySignature(list[i]).catch(() => null);
        if (!alive) return;
        setVer((v) => { const n = [...v]; n[i] = r; return n; });
      }
    }, () => {});
    return () => { alive = false; };
  }, [data, isPdf]);

  function visiblePage() {
    const area = areaRef.current;
    if (!area) return 1;
    const rect = area.getBoundingClientRect();
    let best = 0, page = 1;
    for (const node of area.querySelectorAll<HTMLElement>('.pdf-page')) {
      const box = node.getBoundingClientRect();
      const visible = Math.min(box.bottom, rect.bottom) - Math.max(box.top, rect.top);
      if (visible > best) { best = visible; page = Number(node.dataset.page) + 1; }
    }
    return page;
  }
  let body;
  if (ooView) body = <OnlyofficeDoc ref={ooRef} mode="view" name={doc.name} data={data} flash={flash} onPrint={openPrint} />;
  else if (ooKind && oo === null) body = <OpenProgress name={doc.name} stage="prepare" />;
  else switch (viaServer ? 'convert' : doc.fmt.engine) {
    case 'pdf': body = <PdfView onMobileWidth={measureWidth} rotation={rotation} targetPage={targetPage} data={data} zoom={zoom} onInfo={setInfo} tool={tool} color={hlColor} marks={marks}
      onMark={(h) => { snapshot(); setMarks((m) => [...m, h]); }} onErase={(id) => { snapshot(); setMarks((m) => m.filter((x) => x.id !== id)); }}
      onPlace={placeSignature} pendingSign={signAt}
      edits={edits} selected={selId} textStyle={textStyle} onEditAdd={addEdit} onEditChange={changeEdit} onEditRemove={removeEdit} onSelect={setSelId} onHint={flash} />; break;
    case 'docx': body = <DocxView onMobileWidth={measureWidth} data={data} zoom={zoom} onInfo={setInfo} />; break;
    case 'text': body = <TextView data={data} zoom={zoom} onInfo={setInfo} />; break;
    case 'pptx': body = <PptxView onPage={setSlidePages} data={data} zoom={zoom} onInfo={setInfo} onFail={() => setViaServer(true)} />; break;
    case 'sheet': body = <SheetView onMobileWidth={measureWidth} data={data} zoom={zoom} onInfo={setInfo} />; break;
    case 'convert':
      body = convErr ? <ErrorBox msg={convErr} />
        : pdf ? <PdfView onMobileWidth={measureWidth} data={pdf} zoom={zoom} onInfo={(i) => setInfo(`${i} · ${t('converted from {fmt}', { fmt: t(doc.fmt.label) })}`)} />
        : <div className="loading">{t('Converting {fmt}…', { fmt: t(doc.fmt.label) })}</div>;
  }

  const qat = active && qatEl && createPortal(
    <>
      <QatButton icon="save" title={isPdf ? t('Save (Ctrl+S)') : t('Save a Copy')} onClick={async () => { if(isPdf) await savePdf(); else download(await current(),doc.name); }} />
      <QatButton icon="undo" title={t('Undo (Ctrl+Z)')} onClick={undo} disabled={!isPdf || !undoStack.length} />
      <QatButton icon="redo" title={t('Redo (Ctrl+Y)')} onClick={redo} disabled={!isPdf || !redoStack.length} />
      <QatButton icon="open" title={t('Open')} onClick={shared.onOpen} />
      <QatButton icon="print" title={t('Print')} onClick={() => openPrint()} />
    </>, qatEl);

  if (backstage) return (
    <>{qat}
      <Backstage key={bsN} mode="doc" accent={meta.color} initial={bsInitial} {...shared}
        doc={{ id: doc.id, name: doc.name, fmt: doc.fmt, size: data.byteLength, onSave: isPdf ? () => savePdf() : undefined, onSaveAs: saveViewAs,
          saveTypes: isPdf ? [{ ext: 'pdf', label: 'PDF' }] : [{ ext, label: t(doc.fmt.label) }, { ext: 'pdf', label: 'PDF' }],
          onClose, onBack: () => setBackstage(false), makePdf: async () => printReady.current ?? makePdf() }} />
    </>
  );

  // App di động: màn hình xem đơn giản (thanh trên + tài liệu + thanh nút lớn), không có Ribbon
  if (IS_MOBILE_APP) return (
    <div className="docwin m-view" style={{ ['--accent' as string]: meta.color }}>
      <MobileTopBar name={doc.name} sub={enabling ? t('Preparing…') : info} onBack={onClose} />
      <div className={`doc-area engine-${doc.fmt.engine}${ooView ? ' oo-area' : ''}`} ref={areaRef}>{body}</div>
      <MobileBottomBar actions={[
        { icon: 'fit', label: t('Fit to screen'), onClick: fitMobile },
        // PDF: xoay trang; tệp khác: xoay màn hình ngang / dọc
        { icon: 'rotateRight', label: t('Rotate'), onClick: () => (isPdf ? turn(90) : rotateScreen()) },
        ...(canEdit ? [{ icon: 'edit' as const, label: t('Edit'), onClick: () => void enableEditing(false), disabled: enabling }] : []),
        { icon: 'share', label: t('Share'), primary: true, onClick: () => { void current().then((d) => shareTo('folder', doc.name, d)).catch((e) => flash(t("Couldn't share: {e}", { e: (e as Error).message }))); } },
      ]} />
    </div>
  );

  return (
    <div className="docwin" style={{ ['--accent' as string]: meta.color }}>
      {qat}
      {operation && active && <PdfTools action={operation} name={doc.name} data={data} marks={marks}
        rotation={rotation} open={onPdfCopy} close={() => setOperation(null)} />}
      <div className="ribbon">
        <RibbonTabs fileColor={meta.color} onFile={() => openBackstage('info')} tab={tab} setTab={setTab}
          tabs={[{ k: 'home', label: t('Home') }, ...(isPdf && mobileHas('pdfEdit') ? [{ k: 'edit', label: t('Edit') }, { k: 'sign', label: t('Sign & Mark') }] : []), ...(ooView ? [] : [{ k: 'view', label: t('View') }])]}
          right={<><span className="app-name">{isPdf ? 'PDF' : t('Read-Only')}</span>
            {doc.fmt.engine === 'pptx' && canEdit && mobileHas('ai') && <button className="ai-btn" title={t('AI Assistant')} onClick={() => void enableEditing(true)}>✦ {t('AI')}</button>}
            <ShareButton flash={flash} getFile={async () => ({ name: doc.name, data: await current() })} /></>} />
        <div className="ribbon-body">
          {tab === 'home' ? (
            <>
              <Group label={t('File')}>
                <Big icon="open" label={t('Open')} onClick={shared.onOpen} />
                <Big icon="save" label={isPdf ? t('Save') : t('Save a Copy')} onClick={async () => { if(isPdf) await savePdf(); else download(await current(),doc.name); }} />
                {pdf && <Big icon="pdf" label={t('Save as PDF')} onClick={() => download(pdf, doc.name.replace(/\.[^.]+$/, '.pdf'), 'application/pdf')} />}
                {ooView && <Big icon="pdf" label={t('Save as PDF')} onClick={() => makePdf().then((b) => download(b, doc.name.replace(/\.[^.]+$/, '.pdf'), 'application/pdf'), (x) => flash((x as Error).message))} />}
                <Big icon="print" label={t('Print')} onClick={() => openPrint()} />
              </Group>
              {isPdf && <Group label="PDF">
                <Big icon="rotatePdf" label={t('Rotate Right 90°')} onClick={()=>turn(90)} />
                <Big icon="rotateLeftPdf" label={t('Rotate Left 90°')} onClick={()=>turn(-90)} />
                <input type="number" style={{width:68,height:29,alignSelf:"center",border:"1px solid var(--line)",borderRadius:5,padding:"0 6px",color:"var(--text)",background:"var(--surface)"}} min="1" placeholder={lang==='vi'?'Trang':'Page'} aria-label={lang==='vi'?'Đến trang':'Go to page'}
                  onKeyDown={e=>{if(e.key==='Enter'){const num=Number(e.currentTarget.value);if(num>0&&Number.isInteger(num)){
                    const dest=areaRef.current?.querySelector<HTMLElement>('.pdf-page[data-page="'+(num-1)+'"]');
                    if(dest)dest.scrollIntoView({block:'start'});else setTargetPage(num);
                  }}}}/>
                
                <Big icon="mergePdf" label={pdfLabels.merge} onClick={async () => { if (await bakeEdits()) setOperation('merge'); }} />
              </Group>}
              {isPdf && <Group label={t('Edit')}>
                <Big icon="pdfText" label={vn('Thêm chữ', 'Add Text')} active={tool === 'text'} onClick={() => { pickTool('text'); setTab('edit'); }} />
                <Big icon="pdfEditText" label={vn('Sửa chữ', 'Edit Text')} active={tool === 'edittext'} onClick={() => { pickTool('edittext'); setTab('edit'); }} />
              </Group>}
              {canEdit && (
                <Group label={t('Editing')}>
                  <Big icon="edit" label={t('Enable Editing')} onClick={() => void enableEditing(false)} />
                </Group>
              )}
              {isPdf && (
                <Group label={t('Sign & Mark')}>
                  <Big icon="highlight" label={t('Highlight')} active={tool === 'highlight'} onClick={() => { setTool(tool === 'highlight' ? 'none' : 'highlight'); setTab('sign'); }} />
                  <Big icon="usbkey" label={IS_MOBILE_APP ? vn('Ký tay','Draw signature') : t('Sign (USB token)')} onClick={startSign} />
                </Group>
              )}
            </>
          ) : tab === 'edit' ? (
            <>
              <Group label={t('Undo')}>
                <Big icon="undo" label={t('Undo')} disabled={!undoStack.length} onClick={undo} title={t('Undo (Ctrl+Z)')} />
                <Big icon="redo" label={t('Redo')} disabled={!redoStack.length} onClick={redo} title={t('Redo (Ctrl+Y)')} />
              </Group>
              <Group label={vn('Nội dung', 'Content')}>
                <Big icon="pdfText" label={vn('Thêm chữ', 'Add Text')} active={tool === 'text'} onClick={() => pickTool('text')}
                  title={vn('Bấm vào chỗ muốn thêm chữ trên trang rồi gõ. Gõ được tiếng Việt có dấu.', 'Click where the text should go, then type.')} />
                <Big icon="pdfEditText" label={vn('Sửa chữ', 'Edit Text')} active={tool === 'edittext'} onClick={() => pickTool('edittext')}
                  title={vn('Bấm vào một dòng chữ có sẵn để sửa. Dòng cũ được che đi và thay bằng chữ mới cùng vị trí, cùng cỡ.', 'Click an existing line of text to change it. The old line is covered and replaced by new text in the same place and size.')} />
                <Big icon="pdfImage" label={vn('Thêm ảnh', 'Add Image')} onClick={() => imgPick.current?.click()}
                  title={vn('Chèn ảnh, con dấu hoặc chữ ký tay (PNG, JPG...) vào trang đang xem.', 'Insert a picture, stamp or handwritten signature (PNG, JPG...) on the current page.')} />
                <Big icon="pdfCover" label={vn('Xóa vùng', 'Delete Area')} active={tool === 'cover'} onClick={() => pickTool('cover')}
                  title={vn('Kéo khung quanh nội dung cần xóa, hoặc bấm vào một dòng chữ. Vùng đó được che bằng màu nền của trang.', 'Drag a box around the content to delete, or click a line of text. The area is covered with the page background colour.')} />
                <Big icon="trash" label={vn('Bỏ đối tượng', 'Remove')} disabled={!selObj} onClick={() => selObj && removeEdit(selObj.id)}
                  title={vn('Bỏ chữ, ảnh hoặc vùng che đang chọn (phím Delete).', 'Remove the selected text, image or cover (Delete key).')} />
                <input ref={imgPick} type="file" hidden accept="image/png,image/jpeg,image/webp,image/bmp,image/gif"
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void addImage(f); }} />
              </Group>
              <Group label={vn('Kiểu chữ', 'Text Style')}>
                <div className="pdf-font">
                  <div className="pdf-font-row">
                    <select aria-label={vn('Phông chữ', 'Font')} value={shownStyle.family} onChange={(e) => setStyle({ family: e.target.value as FontFamily })}>
                      {(Object.keys(FONT_LABEL) as FontFamily[]).map((f) => <option key={f} value={f}>{FONT_LABEL[f]}</option>)}
                    </select>
                    <input type="number" aria-label={vn('Cỡ chữ', 'Font size')} min={4} max={200} step={0.5} value={shownStyle.size}
                      onChange={(e) => { const v = Number(e.target.value); if (v >= 4 && v <= 200) setStyle({ size: v }); }} />
                  </div>
                  <div className="pdf-font-row">
                    <button className={`pdf-font-btn${shownStyle.bold ? ' on' : ''}`} aria-pressed={shownStyle.bold} title={vn('Đậm', 'Bold')} onClick={() => setStyle({ bold: !shownStyle.bold })}><b>B</b></button>
                    <button className={`pdf-font-btn${shownStyle.italic ? ' on' : ''}`} aria-pressed={shownStyle.italic} title={vn('Nghiêng', 'Italic')} onClick={() => setStyle({ italic: !shownStyle.italic })}><i>I</i></button>
                    <label className="pdf-font-color" title={vn('Màu chữ', 'Text colour')}>
                      <span style={{ borderBottomColor: shownStyle.color }}>A</span>
                      <input type="color" value={shownStyle.color} onChange={(e) => setStyle({ color: e.target.value })} />
                    </label>
                  </div>
                </div>
              </Group>
              <Group label={vn('Trang', 'Pages')}>
                <Big icon="pdfPageDel" label={vn('Xóa trang', 'Delete Page')} disabled={working} onClick={() => void pageOp(deletePage, (i) => Math.max(0, i - 1))}
                  title={vn('Xóa trang đang xem. Hoàn tác được bằng Ctrl+Z.', 'Delete the page in view. Undo with Ctrl+Z.')} />
                <Big icon="pdfPageAdd" label={vn('Chèn trang trắng', 'Blank Page')} disabled={working} onClick={() => void pageOp(insertBlankPage, (i) => i + 1)}
                  title={vn('Chèn một trang trắng cùng khổ ngay sau trang đang xem.', 'Insert a blank page of the same size after the page in view.')} />
                <Big icon="pdfPageUp" label={vn('Lên trước', 'Move Up')} disabled={working} onClick={() => void pageOp((b, i) => movePage(b, i, i - 1), (i) => Math.max(0, i - 1))} />
                <Big icon="pdfPageDown" label={vn('Xuống sau', 'Move Down')} disabled={working} onClick={() => void pageOp((b, i) => movePage(b, i, i + 1), (i) => i + 1)} />
                <Big icon="pdfFlatten" label={vn('Trang thành ảnh', 'Flatten Page')} disabled={working} onClick={() => void flattenCurrent()}
                  title={vn('Đổi trang đang xem thành một ảnh. Dùng sau khi Xóa vùng để nội dung bị che mất hẳn khỏi tệp (không còn chọn, chép hay khôi phục được). Chữ trên trang này sẽ không chọn được nữa.', 'Turn the page in view into a picture. Use it after Delete Area so the covered content is gone from the file for good. Text on this page can no longer be selected.')} />
              </Group>
              <Group label={t('File')}>
                <Big icon="save" label={t('Save')} disabled={!dirtyPdf} onClick={() => void savePdf()} title="Ctrl+S" />
              </Group>
            </>
          ) : tab === 'sign' ? (
            <>
              <Group label={t('Undo')}>
                <Big icon="undo" label={t('Undo')} disabled={!undoStack.length} onClick={undo} title={t('Undo (Ctrl+Z)')} />
                <Big icon="redo" label={t('Redo')} disabled={!redoStack.length} onClick={redo} title={t('Redo (Ctrl+Y)')} />
              </Group>
              <Group label={t('Highlight')}>
                <Big icon="highlight" label={t('Highlight')} active={tool === 'highlight'} onClick={() => setTool(tool === 'highlight' ? 'none' : 'highlight')} />
                <div className="hl-colors">
                  {HL_COLORS.map((c) => <button key={c} className={`hl-swatch${c === hlColor ? ' on' : ''}`} style={{ background: c }}
                    title={c === '#ffffff' ? t('White (cover)') : c === '#000000' ? t('Black (cover)') : c}
                    onClick={() => { setHlColor(c); setTool('highlight'); }} />)}
                  <label className={`hl-swatch hl-custom${HL_COLORS.includes(hlColor) ? '' : ' on'}`} title={t('Custom color…')}
                    style={HL_COLORS.includes(hlColor) ? undefined : { background: hlColor }}>
                    <input type="color" value={hlColor} onChange={(e) => { setHlColor(e.target.value); setTool('highlight'); }} />
                  </label>
                </div>
                <Big icon="eraser" label={t('Erase')} active={tool === 'erase'} disabled={!marks.length} onClick={() => setTool(tool === 'erase' ? 'none' : 'erase')} />
                <Big icon="save" label={t('Save Highlights')} disabled={!marks.length} onClick={saveMarks} />
              </Group>
              <Group label={t('Digital Signature')}>
                <Big icon="usbkey" label={IS_MOBILE_APP ? vn('Ký tay','Draw signature') : t('Sign (USB token)')} active={tool === 'sign'} onClick={startSign}
                  title={IS_MOBILE_APP ? vn('Ký tay','Draw signature') : t('Sign this PDF with the digital certificate in your USB token (VNPT-CA, Viettel-CA, BKAV-CA, FPT-CA, …)')} />
              </Group>
            </>
          ) : (
            <>
              <Group label={t('Zoom')}>
                <Big icon="zoomIn" label={t('Zoom In')} onClick={() => setZoom(Math.min(4, zoom + 0.1))} />
                <Big icon="zoomOut" label={t('Zoom Out')} onClick={() => setZoom(Math.max(0.25, zoom - 0.1))} />
                <Big icon="fit" label="100%" onClick={() => setZoom(1)} />
              </Group>
              <Group label={t('Window')}>
                <Big icon="full" label={t('Full Screen')} onClick={() => document.documentElement.requestFullscreen?.()} />
              </Group>
            </>
          )}
        </div>
      </div>
      {canEdit && (
        <div className="msgbar">
          <span className="msg-ico">🛡</span><b>{t('Protected View')}</b> {ooView ? t('This document is shown exactly as the original. To change it, click Enable Editing.') : t('This document is shown exactly as the original. To change it, click Enable Editing (complex layouts may be simplified).')}
          <button onClick={() => void enableEditing(false)} disabled={enabling}>{enabling ? t('Preparing…') : t('Enable Editing')}</button>
        </div>
      )}
      {isPdf && (busy || tool !== 'none') && (
        <div className="msgbar tool">
          <span className="msg-ico">{tool === 'sign' || busy ? '🔏' : tool === 'highlight' || tool === 'erase' ? '🖍' : '✏️'}</span>
          {busy ? <b>{busy}</b>
            : tool === 'text' ? <span>{vn('Bấm vào chỗ muốn thêm chữ rồi gõ. Bấm ra ngoài để xong; kéo để di chuyển, bấm đúp để sửa lại.', 'Click where the text should go, then type. Click outside to finish; drag to move, double-click to edit again.')}</span>
            : tool === 'edittext' ? <span>{vn('Bấm vào một dòng chữ có sẵn để sửa. Chữ mới dùng phông Arimo/Tinos nên nét chữ có thể hơi khác bản gốc.', 'Click an existing line of text to change it. The new text uses the Arimo/Tinos fonts, so it may look slightly different from the original.')}</span>
            : tool === 'cover' ? <span>{vn('Kéo khung quanh nội dung cần xóa, hoặc bấm vào một dòng chữ. Muốn xóa hẳn khỏi tệp, bấm thêm "Trang thành ảnh".', 'Drag a box around the content to delete, or click a line of text. To remove it from the file for good, also use "Flatten Page".')}</span>
            : tool === 'highlight' ? <span>{t('Select text to highlight it. On scanned pages, drag a box over the area.')}</span>
            : tool === 'erase' ? <span>{t('Click a highlight to remove it.')}</span>
            : <span><b>{t('Step 1/2')}</b> · {t('Drag a box where the signature should appear, or click to place it.')}</span>}
          {!busy && <button onClick={() => setTool('none')}>{tool === 'sign' ? t('Cancel') : t('Done')}</button>}
        </div>
      )}
      {isPdf && sigs.length > 0 && (
        <div className="msgbar sig">
          <span className="msg-ico">🔏</span>
          <b>{t('Signatures: {n}', { n: sigs.length })}</b>
          <span className="sig-list">
            {sigs.map((sg, i) => {
              const v = ver[i];
              const who = v?.signer || sg.name || t('Unknown signer');
              const when = (v?.time ? new Date(v.time) : sg.date)?.toLocaleString(dateLocale);
              const st = v === undefined ? (canVerifySign() ? ['', t('checking…')] : ['', ''])
                : v === null ? ['sig-warn', t('cannot verify')]
                : !v.valid ? ['sig-bad', t('INVALID – the file was changed')]
                : v.trusted ? ['sig-ok', t('valid')] : ['sig-warn', t('valid, certificate not trusted on this PC')];
              return <span key={i} className="sig-item" title={[v?.issuer && `${t('Issued by')}: ${v.issuer}`, sg.reason, v?.chainError].filter(Boolean).join('\n')}>
                {who}{when ? ` · ${when}` : ''}{st[1] && <span className={st[0]}>({st[1]})</span>}
                {i === sigs.length - 1 && !sg.wholeFile && <span className="sig-warn">({t('changed after signing')})</span>}
              </span>;
            })}
          </span>
        </div>
      )}
      <div className={`doc-area engine-${doc.fmt.engine}${ooView ? ' oo-area' : ''}`} ref={areaRef}>{body}</div>
      {ink && <InkPage {...ink} vi={lang==='vi'} close={()=>setInk(null)} save={out=>{
        sigWarn(); snapshot(); setData(out); setMarks([]); setEdits([]); setSelId(null);
        setRotation(0); setTargetPage(ink.index+1); setInk(null);
      }} />}
      {signAt && <SignDialog onCancel={() => setSignAt(null)} onSign={doSign} errText={pdfErr} />}
      {!ooView && <footer className="statusbar">
        {/* Đã có "Trang X / Y" bên phải thì bỏ "Trang: Y" ở bên trái cho khỏi trùng */}
        <span>{(viewPages.total > 0 ? info.replace(t('Pages: {n}', { n: viewPages.total }), t(doc.fmt.label)).replace(t('Slides: {n}', { n: viewPages.total }), t(doc.fmt.label)) : info) || t(doc.fmt.label)}</span>
        <span className="spacer" />
        {viewPages.total > 0 && <PageIndicator page={viewPages.page} total={viewPages.total} onGo={goPage} />}
        <ZoomBar zoom={zoom} setZoom={setZoom} />
      </footer>}
    </div>
  );
}

/* ================= Cửa sổ soạn thảo ================= */
function EditWindow({ doc, active, qatEl, onDirty, onSaved, onClose, flash, shared }: {
  doc: OpenDoc; active: boolean; qatEl: HTMLDivElement | null; onDirty: () => void;
  onSaved: (data: ArrayBuffer, name: string) => void; onClose: () => void; flash: (m: string) => void; shared: Shared;
}) {
  const ed = useRef<EditorHandle>(null);
  const isWriter = doc.fmt.kind === 'writer';
  // Văn bản: dùng lõi ONLYOFFICE khi có (app Windows); không có thì dùng trình soạn cũ. Ribbon, thanh trạng thái do ONLYOFFICE tự hiện.
  const oo = useOnlyoffice();
  const ooWriter = isWriter && oo === true;
  const [tab, setTab] = useState('home');
  const [backstage, setBackstage] = useState(false);
  const [bsInitial, setBsInitial] = useState<BsPage>('info');
  const [bsN, setBsN] = useState(0);
  // Tệp PDF trình soạn ONLYOFFICE vừa dựng khi bấm nút In của nó (cả tài liệu hoặc chỉ vùng chọn): trang In dùng đúng tệp này
  const printSrc = useRef<Promise<ArrayBuffer> | null>(null);
  useEffect(() => { if (!backstage) { setBsInitial('info'); printSrc.current = null; } }, [backstage]);
  /** Mọi nút In và Ctrl+P đều mở trang In của app (Tệp > In), không gọi hộp thoại in của hệ thống */
  const openPrint = (src?: Promise<ArrayBuffer>) => { printSrc.current = src ?? null; setBsInitial('print'); setBsN((n) => n + 1); setBackstage(true); };
  const [preview, setPreview] = useState<PrintPages | null>(null);
  const [info, setInfo] = useState('');
  const [status, setStatus] = useState<WriterStatus>({ page: 1, pages: 1, words: 0 });
  const [inTable, setInTable] = useState(false);
  const [inImage, setInImage] = useState(false);
  const [zoom, setZoom] = useState(() => (isWriter ? fitPageZoom() : 1));
  const [multi, setMulti] = useState(1);
  const editAreaRef = useRef<HTMLDivElement>(null);
  usePinchZoom(editAreaRef, zoom, setZoom, IS_MOBILE_APP && isWriter && !ooWriter && active && !backstage);
  useEffect(() => {
    const area = editAreaRef.current;
    if (!IS_MOBILE_APP || !area || !isWriter || ooWriter || !active || backstage) return;
    let last = '';
    const fit = () => {
      const canvas = area.querySelector<HTMLElement>('.writer-canvas');
      const page = canvas?.querySelector<HTMLElement>('.writer-page');
      if (!canvas?.clientWidth || !page?.offsetWidth) return;
      const size = canvas.clientWidth + '/' + page.offsetWidth;
      if (last === size) return;
      last = size;
      setZoom(fitWidth(canvas.clientWidth, page.offsetWidth));
    };
    const observer = new MutationObserver(fit);
    observer.observe(area, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
    window.addEventListener('resize', fit);
    fit();
    return () => { observer.disconnect(); window.removeEventListener('resize', fit); };
  }, [active, backstage, isWriter, ooWriter]);
  const [aiOpen, setAiOpen] = useState(() => localStorage.getItem('gl.aiOpen') === '1');
  const toggleAi = (v: boolean) => { localStorage.setItem('gl.aiOpen', v ? '1' : '0'); setAiOpen(v); };
  const [busy, setBusy] = useState('');
  const meta = KIND_META[doc.fmt.kind];
  // Định dạng cũ (.xls, .ods, .xlsb...) được lưu thành .xlsx, giống Excel khi thoát "Chế độ tương thích"
  // Văn bản bằng lõi ONLYOFFICE: .doc / .dot (Word 97-2003) không ghi lại được đúng định dạng cũ nên lưu thành .docx (hỏi nơi lưu một lần)
  const saveName = isWriter
    ? (ooWriter && /\.(doc|dot|wps|wpt)$/i.test(doc.name) ? doc.name.replace(/\.[^.]+$/, '.docx') : doc.name)
    : /\.(xlsx|csv)$/i.test(doc.name) ? doc.name : doc.name.replace(/\.[^.]+$/, '.xlsx');

  /** as: Lưu Như (luôn hỏi nơi lưu). Lưu thường ghi đè tệp gốc. Trả về true khi đã lưu. */
  const saveAs = async (name: string, type?: string, as = false, to?: string): Promise<boolean> => {
    if (!ed.current || busy) return false;
    setBusy(t('Saving…'));
    try {
      let shown = name;
      if (type === 'pdf') {
        const pdf = await ed.current.pdf!(isWriter ? undefined : sheetPrintOpts());
        if (!pdf) { flash(t('In the print dialog, choose "Save as PDF" as the printer.')); setBackstage(false); return false; }
        const r = await saveOut(doc.id, pdf, name, { mime: 'application/pdf', copy: true, to });
        if (!r) return false;
        shown = r.path ?? r.name;
      } else {
        const data = await ed.current.save(name);
        const r = await saveOut(doc.id, data, name, { as, to });
        if (!r) return false;
        shown = r.path ?? r.name;
        onSaved(data, r.name);
        // Người dùng sửa tiếp trong lúc tệp đang được ghi xuống đĩa: phần sửa đó chưa nằm trong tệp, tài liệu vẫn là chưa lưu
        if (ed.current?.changedAfter?.(data)) onDirty();
      }
      flash(t('Saved "{name}"', { name: shown }));
      setBackstage(false);
      return true;
    } catch (e) { flash(t("Couldn't save: {e}", { e: (e as Error).message })); return false; }
    finally { setBusy(''); }
  };
  const save = () => saveAs(saveName);
  // Tự động lưu và hộp hỏi lưu khi đóng lấy nội dung / gọi Lưu qua đây
  useLayoutEffect(() => registerSaver(doc.id, {
    snapshot: async () => {
      if (!ed.current) throw new Error('not ready');
      return { data: await ed.current.save(saveName), name: saveName };
    },
    save,
  }));

  const showPreview = async () => {
    if (!ed.current?.pages) return;
    try { setPreview(ed.current.pages()); } catch (e) { flash((e as Error).message); }
  };

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const c = combo(e);
      const page = (p: BsPage) => { e.preventDefault(); printSrc.current = null; setBsInitial(p); setBsN((n) => n + 1); setBackstage(true); };
      if (c === 'Ctrl+S') { e.preventDefault(); save(); }
      // Ctrl+F2: Xem trước khi in (trình soạn cũ có cửa sổ xem trước riêng; còn lại mở trang In như Word / Excel)
      else if (c === 'Ctrl+F2' && isWriter && !ooWriter) { e.preventDefault(); showPreview(); }
      else if (c === 'Ctrl+P' || c === 'Ctrl+F2') page('print');
      else if (c === 'F12' || c === 'Ctrl+Shift+S') page('saveas');
      else if (c === 'Alt+F') page('info');
      if (e.key === 'Escape' && preview) setPreview(null);
      if (e.key === 'Escape' && backstage) setBackstage(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [active, busy, doc.name, saveName, preview, backstage, ooWriter]);

  useEffect(() => { if (!inTable && tab === 'table') setTab('home'); }, [inTable]);
  // Bấm vào ảnh: mở thẻ Công cụ Ảnh > Định dạng (như Word); bỏ chọn ảnh thì về thẻ trước
  const tabBeforeImage = useRef('home');
  useEffect(() => {
    if (inImage) { if (tab !== 'picture') tabBeforeImage.current = tab; setTab('picture'); }
    else if (tab === 'picture') setTab(tabBeforeImage.current === 'picture' ? 'home' : tabBeforeImage.current);
  }, [inImage]);

  const qat = active && qatEl && createPortal(
    <>
      <QatButton icon="save" title={t('Save (Ctrl+S)')} onClick={save} />
      <QatButton icon="undo" title={t('Undo (Ctrl+Z)')} onClick={() => ed.current?.undo?.()} />
      <QatButton icon="redo" title={t('Redo (Ctrl+Y)')} onClick={() => ed.current?.redo?.()} />
      <QatButton icon="open" title={t('Open')} onClick={shared.onOpen} />
      <QatButton icon="print" title={t('Print')} onClick={() => openPrint()} />
    </>, qatEl);

  // App di động: menu chỉnh sửa gọn. Điện thoại chỉ thẻ Trang đầu; máy tính bảng thêm Chèn. Thẻ ngữ cảnh (Bảng, Ảnh) vẫn hiện.
  const mobileTabs = (ks: string[]) => (x: { k: string }) => ks.includes(x.k) || x.k === 'table' || x.k === 'picture';
  const fullTabs = ooWriter ? [] : isWriter
    ? [{ k: 'home', label: t('Home') }, { k: 'insert', label: t('Insert') }, { k: 'layout', label: t('Page Layout') }, { k: 'review', label: t('Review') }, { k: 'view', label: t('View') },
      ...(inTable ? [{ k: 'table', label: t('Layout'), ctx: t('Table Tools') }] : []),
      ...(inImage ? [{ k: 'picture', label: t('Format'), ctx: t('Picture Tools') }] : [])]
    : [{ k: 'home', label: t('Home') }, { k: 'insert', label: t('Insert') }, { k: 'layout', label: t('Page Layout') }, { k: 'formulas', label: t('Formulas') },
      { k: 'data', label: t('Data') }, { k: 'review', label: t('Review') }, { k: 'view', label: t('View') }];
  const tabs = IS_MOBILE_APP ? fullTabs.filter(mobileTabs(mobileHas('create') ? ['home', 'insert'] : ['home'])) : fullTabs;
  const shareNow = async () => {
    try { await shareTo('folder', saveName, await ed.current!.save(saveName)); }
    catch (e) { flash(t("Couldn't share: {e}", { e: (e as Error).message })); }
  };
  const saveTypes = isWriter
    ? [{ ext: 'docx', label: t('Word Document') }, { ext: 'pdf', label: 'PDF' }]
    : [{ ext: 'xlsx', label: t('Excel Workbook') }, { ext: 'csv', label: t('CSV (Comma delimited)') }, { ext: 'pdf', label: 'PDF' }];

  return (
    <>
      {qat}
      {backstage && (
        <Backstage key={bsN} mode="doc" accent={meta.color} initial={bsInitial} {...shared}
          doc={{ id: doc.id, name: saveName, fmt: doc.fmt, size: doc.data?.byteLength, status: isWriter && !ooWriter ? status : undefined, 
            onSave: save, onSaveAs: (n: string, ty: string, to?: string) => saveAs(n, ty, true, to), saveTypes, onClose, onBack: () => setBackstage(false), makePdf: (o?: SheetPrintOpts) => printSrc.current ?? ed.current!.pdf!(o), sheetPrint: !isWriter,
            makePages: isWriter && !ooWriter ? () => ed.current!.pages!() : undefined }} />
      )}
      <div className={`docwin kind-${doc.fmt.kind}${ooWriter ? ' oo-doc' : ''}${IS_MOBILE_APP ? ' m-edit' : ''}`} style={{ ['--accent' as string]: meta.color, display: backstage ? 'none' : undefined }}>
        {IS_MOBILE_APP && (
          <MobileTopBar name={saveName} sub={busy || (doc.dirty ? t('Unsaved') : undefined)} onBack={onClose}>
            <MobileIcon icon="undo" label={t('Undo')} onClick={() => ed.current?.undo?.()} />
            <MobileIcon icon="redo" label={t('Redo')} onClick={() => ed.current?.redo?.()} />
            <MobileIcon icon="save" label={t('Save')} onClick={() => void save()} disabled={!!busy} />
            <MobileIcon icon="share" label={t('Share')} onClick={() => void shareNow()} />
          </MobileTopBar>
        )}
        <div className="ribbon">
          <RibbonTabs fileColor={meta.color} onFile={() => setBackstage(true)} tab={tab} setTab={setTab} tabs={tabs}
            right={IS_MOBILE_APP ? (mobileHas('ai') && (isWriter || doc.fmt.kind === 'sheets') ? <button className={`ai-btn ${aiOpen ? 'on' : ''}`} title={t('AI Assistant')} onClick={() => toggleAi(!aiOpen)}>✦ {t('AI')}</button> : null) : <><span className="app-name">{busy || (doc.dirty ? t('Unsaved') : '')}</span>
              {(isWriter || doc.fmt.kind === 'sheets') && <button className={`ai-btn ${aiOpen ? 'on' : ''}`} title={t('AI Assistant')} onClick={() => toggleAi(!aiOpen)}>✦ {t('AI')}</button>}
              <ShareButton flash={flash} getFile={async () => ({ name: saveName, data: await ed.current!.save(saveName) })} /></>} />
        </div>
        <div className="doc-area edit-area" ref={editAreaRef}>
          <Suspense fallback={<OpenProgress name={doc.name} stage="editor" />}>
            {isWriter && oo === null
              ? <OpenProgress name={doc.name} stage="prepare" />
              : ooWriter
              ? <OnlyofficeDoc ref={ed} mode="edit" name={doc.name} data={doc.data} onDirty={onDirty} onSave={save} onPrint={openPrint} flash={flash}
                  aiOpen={aiOpen} onAiClose={() => toggleAi(false)} onAiSettings={() => { setBsInitial('options'); setBackstage(true); }} />
              : isWriter
              ? <WriterEditor ref={ed} name={doc.name} data={doc.data} onDirty={onDirty} convert={convert} flash={flash}
                  ribbonTab={tab} zoom={zoom} setZoom={setZoom} multi={multi} setMulti={setMulti}
                  aiOpen={aiOpen} onAiClose={() => toggleAi(false)} onAiSettings={() => { setBsInitial('options'); setBackstage(true); }} onStatus={setStatus} onTableCtx={setInTable} onImageCtx={setInImage} />
              : <SheetEditor ref={ed} ribbonTab={tab} name={doc.name} data={doc.data} active={active} onDirty={onDirty} onInfo={setInfo} convert={convert} flash={flash} zoom={zoom} setZoom={setZoom}
                  aiOpen={aiOpen} onAiClose={() => toggleAi(false)} onAiSettings={() => { setBsInitial('options'); setBackstage(true); }}
                  onPrintPreview={() => { setBsInitial('print'); setBackstage(true); }} />}
          </Suspense>
        </div>
        {preview && (
          <div className="preview-overlay">
            <div className="preview-bar">
              <b>{t('Print Preview')}</b> — {t('Exactly as printed or opened in Word')}
              <span className="spacer" />
              <button onClick={() => { setPreview(null); openPrint(); }}>{t('Print')}</button>
              <button onClick={() => saveAs(saveName.replace(/\.[^.]+$/, '.pdf'), 'pdf')}>{t('Save as PDF')}</button>
              <button className="primary" onClick={() => setPreview(null)}>{t('Close')}</button>
            </div>
            <div className="preview-body"><PagesView pages={preview} /></div>
          </div>
        )}
        {!ooWriter && <footer className="statusbar">
          {isWriter ? (
            <>
              <span className="sb-cell">{t('Page {p} of {n}', { p: status.page, n: status.pages })}</span>
              <span className="sb-cell">{t('Words: {n}', { n: status.words })}</span>
              <span className="sb-cell">{lang === 'vi' ? t('Vietnamese') : t('English (US)')}</span>
              <span className="spacer" />
              <PageViewBtns multi={multi} onPick={(n) => ed.current?.fit?.(n === 1 ? 'page' : n)} />
              <ZoomBar zoom={zoom} setZoom={setZoom} />
            </>
          ) : (
            <><span className="sb-cell">{info}</span><span className="spacer" /><span className="sb-cell">{t(doc.fmt.label)}</span><ZoomBar zoom={zoom} setZoom={setZoom} /></>
          )}
        </footer>}
      </div>
    </>
  );
}

/** Lỗi trong một tài liệu chỉ ảnh hưởng tab đó, không làm trắng cả ứng dụng. */
class DocBoundary extends Component<{ children: ReactNode }, { err: string }> {
  state = { err: '' };
  static getDerivedStateFromError(e: Error) { return { err: e.message || String(e) }; }
  render() {
    if (!this.state.err) return this.props.children;
    return <ErrorBox msg={t('The document failed to display: {e}. Close the tab and open it again.', { e: this.state.err })} />;
  }
}

/** Nút Giao diện trên thanh tiêu đề (cạnh nút ngôn ngữ): mở nhanh bảng chọn giao diện */
function ThemeMenu() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  return (
    <div className="theme-menu" ref={box}>
      <button type="button" className={`qat-btn theme-btn ${open ? 'on' : ''}`} title={t('Appearance')} aria-label={t('Appearance')}
        aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.8 1.8-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.8-1.7 1.7-1.7H16.5A4.5 4.5 0 0 0 21 10.7C21 6.4 17 3 12 3z" />
          <circle cx="7.5" cy="11.5" r="1.2" fill="currentColor" stroke="none" /><circle cx="10" cy="7.3" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="14.6" cy="7.3" r="1.2" fill="currentColor" stroke="none" /><circle cx="17.3" cy="11" r="1.2" fill="currentColor" stroke="none" />
        </svg>
      </button>
      {open && (
        <div className="theme-pop" role="dialog" aria-label={t('Appearance')}>
          <div className="theme-pop-h">{t('Appearance')}</div>
          <ThemePicker />
        </div>
      )}
    </div>
  );
}

/** Chọn giao diện: Sáng, Tối, 4 mùa, tự đổi theo mùa */
function ThemePicker() {
  const [cur, setCur] = useState<ThemeId>(getTheme);
  return (
    <>
      <div className="theme-pick" role="radiogroup" aria-label={t('Appearance')}>
        {THEMES.map((x) => (
          <button key={x.id} role="radio" aria-checked={cur === x.id} className={`theme-sw ${cur === x.id ? 'on' : ''}`}
            onClick={() => { setTheme(x.id); setCur(x.id); }}>
            <i style={{ background: x.bg, ['--sw-bar' as string]: x.bar, ['--sw-card' as string]: x.card }} />
            {t(x.label)}
          </button>
        ))}
      </div>
      <p className="muted">{t('Documents always keep a white page and black text. "By season" changes automatically: spring (Jan–Mar), summer (Apr–Jun), autumn (Jul–Sep), winter (Oct–Dec).')}</p>
    </>
  );
}

function UserNameField() {
  const [v, setV] = useState(() => localStorage.getItem('gl.userName') ?? '');
  const [saved, setSaved] = useState(false);
  return (
    <div className="opt-row">
      <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{t('User name:')}
        <input value={v} maxLength={60} placeholder={t('GreenLight User')} onChange={(e) => { setV(e.target.value); setSaved(false); }} /></label>
      <button className="btn primary" onClick={() => { setUserName(v); setSaved(true); }}>{t('Save')}</button>
      {saved && <span className="muted">✓ {t('Saved')}</span>}
    </div>
  );
}

// The editor owns a separate DOM for its fixed-size slide canvas and keyboard shortcuts.
type SlideFrame = Window & {
  initSlides: (name: string, data: ArrayBuffer | undefined, callbacks: {
    dirty: () => void; open: () => void; toggleAi?: () => void;
    /** Lệnh In trong trình soạn (Ctrl+P...): app mở trang In của mình thay cho hộp thoại in của trình duyệt */
    print?: () => void;
    /** Nút Tệp của trình soạn mở trang Tệp của app */
    fileTab?: { label: string; open: () => void };
    save: (data: ArrayBuffer, name: string, dirty: boolean, as?: { to?: string }) => Promise<string | false>;
  }) => Promise<void>;
  saveSlides: () => Promise<boolean>;
  snapshotSlides?: () => Promise<{ data: ArrayBuffer; name: string }>;
  setSlidesAiActive?: (on: boolean) => void;
  /** Lệnh In: trong app là mở trang In (gọi lại print ở trên) */
  printSlides?: () => void;
  /** Các trang chiếu đã vẽ sẵn cho trang In của app (xem slidePrint.ts) */
  slidePrintPages?: () => SlidePrint;
  undoSlides?: () => void;
  redoSlides?: () => void;
  startSlideShow?: (fromCurrent: boolean) => void;
  /** Lưu Như: xuất .pptx với tên mới, to: nơi lưu đã chọn sẵn */
  saveSlidesAs?: (name: string, to?: string) => Promise<boolean>;
  slidesAi?: SlidesAiApi;
};
function PresentationWindow({ doc, active, qatEl, shared, flash, onDirty, onSave, onFail, onOpen, onClose }: {
  doc: OpenDoc; active: boolean; qatEl: HTMLDivElement | null; shared: Shared; flash: (m: string) => void; onDirty: () => void; onFail: () => void; onOpen: () => void; onClose: () => void;
  /** Trả về tên tệp đã lưu, false khi người dùng bấm Hủy hoặc lỗi. as: Lưu Như (to: nơi lưu đã chọn sẵn) */
  onSave: (data: ArrayBuffer, name: string, dirty: boolean, as?: { to?: string }) => Promise<string | false>;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  // Phím tắt của app bấm trong khung Trình chiếu (Ctrl+N, Ctrl+W, Ctrl+Tab, F1...) được chuyển ra app
  const unforward = useRef<() => void>(undefined);
  useEffect(() => () => unforward.current?.(), []);
  useLayoutEffect(() => registerSaver(doc.id, {
    snapshot: async () => {
      const win = frame.current?.contentWindow as SlideFrame | null;
      if (!win?.snapshotSlides) throw new Error('not ready');
      return win.snapshotSlides();
    },
    save: async () => !!(await (frame.current?.contentWindow as SlideFrame | null)?.saveSlides?.()),
  }));
  const [aiOpen, setAiOpen] = useState(!!doc.openAi);
  // Trang Tệp của app (In, Tùy chọn...). Khung trình soạn vẫn được giữ bên dưới, chỉ ẩn đi: gỡ khung là mất nội dung đang sửa,
  // và trang In cần khung còn bố cục để dựng các trang chiếu.
  const [bs, setBs] = useState<{ page: BsPage; n: number } | null>(null);
  const openBs = (page: BsPage) => setBs((b) => ({ page, n: (b?.n ?? 0) + 1 }));
  const bsOpen = useRef(false);
  bsOpen.current = !!bs;
  useEffect(() => () => dropSlidePages(doc.id), [doc.id]);
  useEffect(() => {
    (frame.current?.contentWindow as SlideFrame | null)?.setSlidesAiActive?.(aiOpen);
  }, [aiOpen]);
  useEffect(() => {
    if (!active) return;
    const key = (e: KeyboardEvent) => {
      const win = frame.current?.contentWindow as SlideFrame | null;
      const c = combo(e);
      if (c === 'Ctrl+S') { e.preventDefault(); win?.saveSlides?.(); }
      // Trang In của app (Tệp > In): trình soạn gọi lại print() đã trao lúc khởi tạo
      else if (c === 'Ctrl+P' || c === 'Ctrl+F2') { e.preventDefault(); win?.printSlides?.(); }
      // Đang ở trang Tệp (trình soạn bị che): không bắt đầu trình chiếu hay mở thẻ Tệp của trình soạn
      else if (bsOpen.current || IS_MOBILE_APP && !c.includes('F5')) return;
      else if (c === 'F5' || c === 'Shift+F5') { e.preventDefault(); win?.startSlideShow?.(e.shiftKey); }
      else if (c === 'Alt+F') { e.preventDefault(); openBs('info'); }
      else if (c === 'F12' || c === 'Ctrl+Shift+S') { e.preventDefault(); openBs('saveas'); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [active]);
  // Thanh Truy nhập Nhanh (góc trái): Lưu, Hoàn tác, Làm lại, Mở, In (giống Word / Excel / PDF)
  const slideWin = () => frame.current?.contentWindow as SlideFrame | null;
  const qat = active && qatEl && createPortal(
    <>
      <QatButton icon="save" title={t('Save (Ctrl+S)')} onClick={() => { void slideWin()?.saveSlides?.(); }} />
      <QatButton icon="undo" title={t('Undo (Ctrl+Z)')} onClick={() => slideWin()?.undoSlides?.()} />
      <QatButton icon="redo" title={t('Redo (Ctrl+Y)')} onClick={() => slideWin()?.redoSlides?.()} />
      <QatButton icon="open" title={t('Open')} onClick={onOpen} />
      <QatButton icon="print" title={t('Print')} onClick={() => slideWin()?.printSlides?.()} />
    </>, qatEl);
  // Các trang chiếu (không tính trang ẩn) cho trang In: trình soạn vẽ sẵn, app xem trước và in
  const printPages = (): PrintPages => {
    const sp = slideWin()?.slidePrintPages?.();
    return sp ? slidePages(doc.id, sp) : { html: '', w: 1280, h: 720, count: 0 };
  };
  const saveSlidesAs = async (name: string, type: string, to?: string): Promise<boolean> => {
    if (type !== 'pdf') return !!(await slideWin()?.saveSlidesAs?.(name, to));
    try {
      const pdf = await pagesToPdf(printPages());
      if (!pdf) { flash(t('In the print dialog, choose "Save as PDF" as the printer.')); return false; }
      const r = await saveOut(doc.id, pdf, name, { mime: 'application/pdf', copy: true, to });
      if (!r) return false;
      flash(t('Saved "{name}"', { name: r.path ?? r.name }));
      return true;
    } catch (e) { flash(t("Couldn't save: {e}", { e: (e as Error).message })); return false; }
  };
  return (
    <div className="slides-win">
      {qat}
      {bs && (
        <Backstage key={bs.n} mode="doc" accent={KIND_META.slides.color} initial={bs.page} {...shared}
          doc={{ id: doc.id, name: doc.name, fmt: doc.fmt, size: doc.data?.byteLength,
            onSave: async () => !!(await slideWin()?.saveSlides?.()), onSaveAs: saveSlidesAs,
            saveTypes: [{ ext: 'pptx', label: t('PowerPoint Presentation') }, { ext: 'pdf', label: 'PDF' }],
            onClose, onBack: () => setBs(null), makePages: printPages }} />
      )}
      <div className={`slides-main${bs ? ' behind' : ''}`}>
        <iframe ref={frame} title={t('GreenLight Presentation')} allowFullScreen
          src={'/slides/index.html?lang=' + lang} style={{ flex: 1, border: 0, width: '100%', minWidth: 0, minHeight: 0 }}
          onLoad={async () => {
            const win = frame.current?.contentWindow as SlideFrame | null;
            if (!win) return;
            unforward.current?.();
            unforward.current = forwardKeys(win.document, ['Ctrl+S', 'Ctrl+O', 'Ctrl+P']);
            try {
              // App di động không in và không có trang Tệp (xem mobile.css): không trao print, trình soạn giữ cách cũ của nó
              await win.initSlides(doc.name, doc.data, { dirty: onDirty, save: onSave, open: onOpen, toggleAi: () => setAiOpen((v) => !v),
                print: IS_MOBILE_APP ? undefined : () => openBs('print'),
                fileTab: IS_MOBILE_APP ? undefined : { label: t('File'), open: () => openBs('info') } });
              win.setSlidesAiActive?.(aiOpen);
            }
            catch { onFail(); }
          }} />
        {aiOpen && (
          <Suspense fallback={null}>
            <AiPanel slides={() => (frame.current?.contentWindow as SlideFrame | null)?.slidesAi ?? null}
              onClose={() => setAiOpen(false)} onOpenSettings={() => openBs('options')} />
          </Suspense>
        )}
      </div>
    </div>
  );
}
