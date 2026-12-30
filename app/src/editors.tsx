import { forwardRef, lazy, Suspense, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
const AiPanel = lazy(() => import('./AiPanel').then((m) => ({ default: m.AiPanel })));
import { wheelZoom } from './zoom';
import * as TL from './tableOps';
import { CellSelection } from '@tiptap/pm/tables';
import { PageGaps, pageGapsKey, posAtLine, type GapSpot } from './pageGaps';
import { BorderMenu, DrawBar, lineCss, type BorderKind, type BorderLine, type DrawMode } from './borderMenu';
import { TableCornerHandle, TableRowResize, dragCover, IndentTable, TableLeftEdge } from './tableHandle';
import { createUniver, ICommandService, IConfigService, IS_ROW_STYLE_PRECEDE_COLUMN_STYLE, LifecycleService, LifecycleStages, LocaleType, mergeLocales, type FUniver, type Injector } from '@univerjs/presets';
import { BEFORE_CELL_EDIT, SheetInterceptorService, UniverSheetsCorePreset } from '@univerjs/preset-sheets-core';
import { patchUniverRTree } from './univerPatch';
import { patchUniverFormulaTrigger } from './univerTriggerPatch';
import { patchUniverFunctions } from './univerFunctionPatch';
import { installDecimalEdit, installFormulaInput, patchUniverFormulaInput } from './formulaInput';
import { installVnFormulaEdit, patchVnSheet } from './vnSheet';
import sheetsViVN from '@univerjs/preset-sheets-core/locales/vi-VN';
import sheetsEnUS from '@univerjs/preset-sheets-core/locales/en-US';
import '@univerjs/preset-sheets-core/lib/index.css';
import { UniverSheetsDrawingPreset } from '@univerjs/preset-sheets-drawing';
import drawingViVN from '@univerjs/preset-sheets-drawing/locales/vi-VN';
import drawingEnUS from '@univerjs/preset-sheets-drawing/locales/en-US';
import '@univerjs/preset-sheets-drawing/lib/index.css';
// Tìm & Thay thế (Ctrl+F / Ctrl+H) và Ghi chú/Bình luận ô cho bảng tính
import { UniverSheetsFindReplacePreset } from '@univerjs/preset-sheets-find-replace';
import findViVN from '@univerjs/preset-sheets-find-replace/locales/vi-VN';
import findEnUS from '@univerjs/preset-sheets-find-replace/locales/en-US';
import '@univerjs/preset-sheets-find-replace/lib/index.css';
import { UniverSheetsThreadCommentPreset } from '@univerjs/preset-sheets-thread-comment';
import commentViVN from '@univerjs/preset-sheets-thread-comment/locales/vi-VN';
import commentEnUS from '@univerjs/preset-sheets-thread-comment/locales/en-US';
import '@univerjs/preset-sheets-thread-comment/lib/index.css';
import { UniverSheetsSortPreset } from '@univerjs/preset-sheets-sort';
import sortViVN from '@univerjs/preset-sheets-sort/locales/vi-VN';
import sortEnUS from '@univerjs/preset-sheets-sort/locales/en-US';
import '@univerjs/preset-sheets-sort/lib/index.css';
import { UniverSheetsFilterPreset } from '@univerjs/preset-sheets-filter';
import filterViVN from '@univerjs/preset-sheets-filter/locales/vi-VN';
import filterEnUS from '@univerjs/preset-sheets-filter/locales/en-US';
import '@univerjs/preset-sheets-filter/lib/index.css';
import { UniverSheetsDataValidationPreset } from '@univerjs/preset-sheets-data-validation';
import dvViVN from '@univerjs/preset-sheets-data-validation/locales/vi-VN';
import dvEnUS from '@univerjs/preset-sheets-data-validation/locales/en-US';
import '@univerjs/preset-sheets-data-validation/lib/index.css';
import { UniverSheetsHyperLinkPreset } from '@univerjs/preset-sheets-hyper-link';
import linkViVN from '@univerjs/preset-sheets-hyper-link/locales/vi-VN';
import linkEnUS from '@univerjs/preset-sheets-hyper-link/locales/en-US';
import '@univerjs/preset-sheets-hyper-link/lib/index.css';
import { UniverSheetsConditionalFormattingPreset } from '@univerjs/preset-sheets-conditional-formatting';
import cfViVN from '@univerjs/preset-sheets-conditional-formatting/locales/vi-VN';
import cfEnUS from '@univerjs/preset-sheets-conditional-formatting/locales/en-US';
import '@univerjs/preset-sheets-conditional-formatting/lib/index.css';
import { greenTheme } from '@univerjs/presets';
import { SheetRibbon, SheetContextMenu, usePicturePicker, applyHeadings } from './sheetRibbon';
import { PasteSpecialDialog, installSheetKeys, runPaste } from './sheetPasteUi';
import { keepSelectionInside, shareCopies } from './sheetPaste';
import { useEditor, EditorContent, Node as TNode, Extension, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { OrderedList } from '@tiptap/extension-list';
import { wrappingInputRule } from '@tiptap/core';
import { TextStyleKit } from '@tiptap/extension-text-style';
import TextAlign from '@tiptap/extension-text-align';
import Highlight from '@tiptap/extension-highlight';
import Image from '@tiptap/extension-image';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import { TableRow, TableCell, TableHeader } from '@tiptap/extension-table';
import { blankWorkbook, installSheetDefaults, NEW_SHEET_PAGE, readWorkbook, writeWorkbook, type CellComment } from './sheetio';
import { forgetParsed, parseSheet, type ParsedSheet } from './sheetParse';
import { OpenProgress, clearOpenStart } from './openProgress';
import { installFilterExtras } from './sheetFilter';
import { autoFitRows } from './sheetLayout';
import { getUserName } from './user';
import { UserManagerService } from '@univerjs/core';
import {
  applyLayout, readLayout, pageNumLabel, hfDist, type HFImg, pageNumFmtLabel, NEW_LAYOUT, PAPERS, MARGIN_PRESETS, PAGE_NUM_FMTS, CM_PX,
  type PageLayout, type PaperSize, type Align, type PageNumPos,
} from './docxLayout';
import { t, lang } from './i18n';
import { wrapAttributes, imageWrapPlugin, syncWrap, LayoutOptions, isFloat, isFree, isAnchored, setImageWrap, setImageSide, WRAPS, WRAP_LABEL, WrapIco, type Wrap, type Side } from './imgWrap';
import { TextFrame } from './textFrame';
import { ParaSpace, paraSpaceKey } from './paraSpace';
import { docxToHtml, type DocDefaults } from './docxRead';
import { ParaMark } from './paraMark';
import { buildDocx as htmlDocToDocx } from './docxWrite';
import { NEW_BODY, NEW_DEFAULTS } from './textfile';
import { Insertion, Deletion, CommentMark, TrackChanges, FindHighlight, commentsOf, trackOf, setReviewT, setFindMarks, addComment } from './review';
import { ReviewRibbon, CommentsPane, type ReviewCtl, type Markup } from './reviewUi';
import { pagesToPdf, type PrintPages } from './print';
import { NodeSelection } from '@tiptap/pm/state';
import type { Node as PMNode } from '@tiptap/pm/model';
import { patchXlsxFormat } from './xlsxStyles';
import { readXlsxExtras, patchXlsx, HF_CODES, type DefinedNameEntry, type PageSetup, type SheetExtras, type SheetPrintOpts } from './xlsxExtras';
import { PageSetupDialog, type PageSetupTab } from './sheetPageSetup';
import { defineName, hidePictureButton, listDefinedNames } from './sheetTools';
import { registerSheetPages } from './sheetPages';
import type { FOverGridImage } from '@univerjs/preset-sheets-drawing';
import { ImageEditor, type EditMode } from './ImageEditor';
import { toCanvas, rotate as rotImg, flip as flipImg, applyAdjust, NO_ADJUST, applyFrame, PICTURE_STYLES, toDataUrl, autoRemoveBackground } from './imageOps';

function viewDom(ed: Editor | null | undefined): HTMLElement | null {
  try { return ed && !ed.isDestroyed ? (ed.view.dom as HTMLElement) : null; } catch { return null; }
}

export interface EditorHandle {
  /** Trả về nội dung file để lưu; name quyết định định dạng (vd .csv). */
  save(name?: string): Promise<ArrayBuffer>;
  /** Xuất PDF. null = đã mở hộp thoại in của trình duyệt (người dùng chọn Lưu thành PDF). */
  pdf?(opts?: SheetPrintOpts): Promise<ArrayBuffer | null>;
  /**
   * Tài liệu có đổi sau lúc xuất bản `data` (kết quả của save) không. Lưu xong mà có thì tài liệu vẫn là "chưa lưu":
   * người dùng gõ tiếp trong lúc app còn đang ghi tệp xuống đĩa. Trình soạn nào không theo dõi được thì bỏ trống.
   */
  changedAfter?(data: ArrayBuffer): boolean;
  /** Các trang để in / xem trước (Writer) */
  pages?(): PrintPages;
  undo?(): void;
  redo?(): void;
  /** Writer: Một Trang / Độ rộng / 2 / 4 trang */
  fit?(m: FitMode): void;
}
export interface WriterStatus { page: number; pages: number; words: number }
type ConvertFn = (name: string, data: ArrayBuffer, to: 'docx' | 'pdf' | 'xlsx') => Promise<ArrayBuffer>;
interface SheetProps { ribbonTab?: string; name: string; data?: ArrayBuffer; active?: boolean; onDirty: () => void; onInfo?: (s: string) => void; convert: ConvertFn; onPrintPreview?: () => void; flash?: (m: string) => void; zoom?: number; setZoom?: (z: number) => void; aiOpen?: boolean; onAiClose?: () => void; onAiSettings?: () => void }

/* ======================= GreenLight Bảng tính (Univer) ======================= */
// Bảng tính định dạng cũ (.xls Excel 97-2003, .xlsb, .ods): SheetJS bản miễn phí chỉ đọc được chữ và số,
// mất màu, kẻ khung, phông, hình ảnh. Chuyển sang .xlsx bằng máy chủ GreenLight (LibreOffice) rồi mở như .xlsx;
// không có máy chủ thì vẫn mở trực tiếp (dạng đơn giản) và báo cho người dùng.
const LEGACY_SHEET = /\.(xls|xlt|xlsb|ods)$/i;
const isZip = (d: ArrayBuffer) => { const b = new Uint8Array(d, 0, Math.min(4, d.byteLength)); return b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4; };
const needsXlsx = (name: string, data?: ArrayBuffer) => !!data && LEGACY_SHEET.test(name) && !(/\.(xls|xlt)$/i.test(name) && isZip(data)); // .xls thật ra là xlsx đổi đuôi -> mở thẳng
const converted = new WeakMap<ArrayBuffer, Promise<ArrayBuffer>>();

export const SheetEditor = forwardRef<EditorHandle, SheetProps>(function SheetEditor(props, ref) {
  const { name, data, convert, flash } = props;
  const [file, setFile] = useState<{ data?: ArrayBuffer } | null>(() => (needsXlsx(name, data) ? null : { data }));
  useEffect(() => {
    if (file || !data) return;
    let live = true;
    let job = converted.get(data);
    if (!job) { job = convert(name, data, 'xlsx'); converted.set(data, job); }
    job.then((x) => { if (live) setFile({ data: x }); }, (e: unknown) => {
      converted.delete(data);
      if (!live) return;
      console.warn('legacy sheet conversion', e);
      flash?.(t('Could not convert {name} on the GreenLight server, so it opened without colors, borders and pictures. Check the server address in Options.', { name }));
      setFile({ data });
    });
    return () => { live = false; };
  }, []);
  // Đọc tệp ở luồng phụ (sheetParse.ts), xong mới dựng bảng tính: cửa sổ không bị đứng khi mở tệp lớn
  const [parsed, setParsed] = useState<{ sheet?: ParsedSheet; err?: string } | null>(null);
  useEffect(() => {
    if (!file?.data) return;
    let live = true;
    const bytes = file.data;
    parseSheet(bytes, name).then((sheet) => { if (live) { forgetParsed(bytes); setParsed({ sheet }); } }, (e: unknown) => {
      if (live) { forgetParsed(bytes); clearOpenStart(name); setParsed({ err: String((e as Error)?.message || e) }); }
    });
    return () => { live = false; };
  }, [file]);
  if (!file) return <div className="loading">{t('Converting {fmt}…', { fmt: name.replace(/^.*\./, '.').toLowerCase() })}</div>;
  if (parsed?.err) return <div className="error-box"><b>{t('Spreadsheet error')}</b><p>{parsed.err}</p></div>;
  if (file.data && !parsed) return <OpenProgress name={name} stage="prepare" />;
  return <SheetEditorCore ref={ref} {...props} data={file.data} parsed={parsed?.sheet} />;
});

// Gỡ chỉ mục phụ thuộc công thức nhanh hơn (xem univerPatch.ts) cho trường hợp tính ngay trên luồng giao diện
patchUniverRTree();
// Không dừng lần tính toàn bộ khi mở tệp mỗi khi có thay đổi mới (xem univerPatch.ts)
patchUniverFormulaTrigger();
// Công thức gõ kiểu Việt Nam: =ROUND(A1;0), =ROUND(1234,567;2) (xem formulaInput.ts)
patchUniverFormulaInput(lang === 'vi');
// Số và công thức hiện, đọc theo kiểu Việt Nam: 2,5; 1.234,5; =ROUND(A1;0) (xem vnSheet.ts)
patchVnSheet(lang === 'vi');
patchUniverFunctions();

const SheetEditorCore = forwardRef<EditorHandle, SheetProps & { parsed?: ParsedSheet }>(function SheetEditorCore({ ribbonTab = 'home', name, data, parsed, active = true, onDirty, onInfo, convert, onPrintPreview, flash, zoom, setZoom, aiOpen, onAiClose, onAiSettings }, ref) {
  const pages = useRef(new Map<string, PageSetup>()); // thiết lập trang theo id trang tính
  const newPage = useRef(data ? undefined : NEW_SHEET_PAGE).current; // sổ mới: A4, lề theo Nghị định 30
  const pageOf = (id: string) => pages.current.get(id) ?? newPage;
  const loading = useRef(true);
  const onInfoRef = useRef(onInfo);
  onInfoRef.current = onInfo;
  const [selPic, setSelPic] = useState<string | null>(null);
  const [hfOpen, setHfOpen] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [psOpen, setPsOpen] = useState<PageSetupTab | null>(null);
  const hostWrap = useRef<HTMLDivElement>(null);
  const cb = useRef({ onPrintPreview, setHfOpen, setPasteOpen, flash });
  cb.current = { onPrintPreview, setHfOpen, setPasteOpen, flash };
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<FUniver | null>(null);
  const computing = useRef(false);
  const firstParsed = useRef(parsed);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!host.current) return;
    const el = document.createElement('div');
    el.style.height = '100%';
    host.current.appendChild(el);
    let disposeAll = () => {};
    let alive = true; // false khi đóng thẻ: dừng nạp ảnh còn dở
    // Tính công thức ở luồng phụ: bảng tính dùng được ngay cả khi tệp có rất nhiều công thức
    let worker: Worker | undefined;
    // gl.sheet.noWorker = '1': tính ngay trên luồng giao diện như bản cũ (để so sánh / phòng khi luồng phụ lỗi)
    try { if (localStorage.getItem('gl.sheet.noWorker') !== '1') worker = new Worker(new URL('./sheetWorker.ts', import.meta.url), { type: 'module' }); } catch (e) { console.warn('formula worker', e); }
    try {
      const loc = lang === 'vi' ? LocaleType.VI_VN : LocaleType.EN_US;
      const { univer, univerAPI } = createUniver({
        locale: loc,
        locales: { [loc]: mergeLocales(lang === 'vi' ? sheetsViVN : sheetsEnUS, lang === 'vi' ? drawingViVN : drawingEnUS, lang === 'vi' ? findViVN : findEnUS, lang === 'vi' ? commentViVN : commentEnUS, lang === 'vi' ? sortViVN : sortEnUS, lang === 'vi' ? filterViVN : filterEnUS, lang === 'vi' ? cfViVN : cfEnUS, lang === 'vi' ? dvViVN : dvEnUS, lang === 'vi' ? linkViVN : linkEnUS) },
        theme: greenTheme,
        presets: [UniverSheetsCorePreset({
          container: el,
          // Dùng Ribbon riêng kiểu Excel 2024 (sheetRibbon.tsx); giữ thanh công thức của Univer
          toolbar: false,
          // Menu chuột phải riêng gọn như Google Trang tính (SheetContextMenu trong sheetRibbon.tsx)
          contextMenu: false,
          // Chỉ giữ một thanh thu phóng: thanh ở thanh trạng thái của ứng dụng (như Word), ẩn thanh của Univer
          footer: { zoomSlider: false },
          // Tính lại toàn bộ công thức khi mở (file từ phần mềm khác có thể không lưu sẵn kết quả)
          formula: { initialFormulaComputing: 0 /* FORCED */ },
          ...(worker ? { workerURL: worker } : {}),
        }), UniverSheetsDrawingPreset(), UniverSheetsFindReplacePreset(), UniverSheetsThreadCommentPreset(),
          UniverSheetsSortPreset(), UniverSheetsFilterPreset(), UniverSheetsConditionalFormattingPreset(),
          UniverSheetsDataValidationPreset(), UniverSheetsHyperLinkPreset()],
      });
      // Kết quả đọc ở luồng phụ chỉ dùng được một lần (Univer sửa thẳng vào nó); dựng lại lần nữa thì đọc lại từ tệp
      const ready = firstParsed.current;
      firstParsed.current = undefined;
      const fileComments: CellComment[] = ready?.comments ?? [];
      const wbData = ready?.wb ?? (data ? readWorkbook(data, name, fileComments) : blankWorkbook(name));
      // Tên người viết bình luận = Tên người dùng trong Tùy chọn
      try {
        // Chỉ đổi tên hiển thị, giữ nguyên mã người dùng mặc định (mã khác sẽ bị coi là không có quyền sửa)
        const inj = (univer as unknown as { __getInjector(): { get(x: unknown): { getCurrentUser(): object; setCurrentUser(u: object): void } } }).__getInjector();
        const um = inj.get(UserManagerService);
        um.setCurrentUser({ ...um.getCurrentUser(), name: getUserName() });
      } catch (e) { console.warn('user', e); }
      const injector = (univer as unknown as { __getInjector(): Injector }).__getInjector();
      // Như Excel: ô trống trong hàng có định dạng riêng lấy kiểu của hàng trước kiểu của cột
      try { injector.get(IConfigService).setConfig(IS_ROW_STYLE_PRECEDE_COLUMN_STYLE, true); } catch (e) { console.warn('row style', e); }
      univerAPI.createWorkbook(wbData);
      const offFormula = installFormulaInput(injector.get(ICommandService), lang === 'vi');
      const offSheetDefaults = installSheetDefaults(injector.get(ICommandService), () => univerAPI.getActiveWorkbook()?.getActiveSheet()?.getSheet().getConfig());
      const offDecimal = installDecimalEdit(injector.get(SheetInterceptorService) as never, BEFORE_CELL_EDIT);
      const offVnFormula = lang === 'vi' ? installVnFormulaEdit(injector.get(SheetInterceptorService) as never, BEFORE_CELL_EDIT) : () => {};
      const wb = univerAPI.getActiveWorkbook();
      // Bảng Lọc kiểu WPS: Sắp xếp theo màu, Đảo chọn, sắp danh sách theo Tên/Số lượng
      const offFilter = installFilterExtras(injector, (m) => cb.current.flash?.(m));
      // Dòng có chữ ngắt dòng mà tệp không lưu chiều cao: tự giãn như Excel, khi bảng tính đã vẽ xong
      // (trước khi bắt đầu theo dõi thay đổi để tệp không thành "đã sửa")
      const fitted = injector.get(LifecycleService).onStage(LifecycleStages.Rendered)
        .then(() => { if (wb) autoFitRows(injector, wb.getId(), wbData); })
        // React StrictMode (dev) gỡ bản dựng đầu tiên trước khi vẽ xong -> bỏ qua lỗi "never be reached"
        .catch((e: unknown) => { if (!/never be reached/.test(String((e as Error)?.message))) console.warn('auto row height', e); });
      // Mở đúng trang tính đang chọn trong tệp gốc
      try {
        const act = wbData.sheetOrder.find((id) => (wbData.sheets[id] as { custom?: { glActive?: number } })?.custom?.glActive);
        if (act && act !== wbData.sheetOrder[0]) wb?.getSheetBySheetId(act)?.activate();
      } catch (e) { console.warn('active sheet', e); }
      // Ghi chú có sẵn trong tệp -> bình luận ô
      (async () => {
        const sheets = wb?.getSheets() ?? [];
        for (const k of fileComments) {
          const id = 'c' + Math.random().toString(36).slice(2, 12);
          try { await sheets[k.sheet]?.getRange(k.r, k.c).addCommentAsync(k.text, { id, threadId: id, authorName: k.author || undefined }); }
          catch (e) { console.warn('comment', e); }
        }
      })();
      // Thanh trạng thái: "Trang tính 2 / 3" (trang tính đang xem / tổng số), đổi khi chuyển, thêm, xóa trang tính
      let lastInfo = '';
      const sheetInfo = () => {
        const all = wb?.getSheets() ?? [];
        const act = wb?.getActiveSheet()?.getSheetId();
        const i = all.findIndex((s) => s.getSheetId() === act);
        const s = all.length ? t('Sheet {n} of {total}', { n: Math.max(1, i + 1), total: all.length }) : '';
        if (s && s !== lastInfo) { lastInfo = s; onInfoRef.current?.(s); }
      };
      const sub = wb?.onCommandExecuted((cmd) => {
        // 2 = thay đổi dữ liệu; bỏ qua kết quả tính công thức ghi vào ô (có sourceFormulaData): tệp vừa mở chưa bị sửa
        if (cmd.type === 2 && !loading.current && !(cmd.params && typeof cmd.params === 'object' && 'sourceFormulaData' in cmd.params)) onDirty();
        if (/^sheet\.mutation\.remove-(rows?|col)/.test(cmd.id)) keepSelectionInside(univerAPI);
        sheetInfo();
      });
      sheetInfo();
      // Ảnh, tiêu đề/chân trang trong file xlsx (SheetJS không đọc được)
      (async () => {
        try {
          if (data && isZip(data)) {
            const extras = await readXlsxExtras(data);
            if (!alive) return;
            const sheets = wb?.getSheets() ?? [];
            // Trang đang mở nạp ảnh trước (tệp báo giá có thể có hàng trăm ảnh ở các trang ẩn)
            const act = wb?.getActiveSheet()?.getSheetId();
            const order = sheets.map((_, i) => i).filter((i) => i < extras.length)
              .sort((a, b) => Number(sheets[b].getSheetId() === act) - Number(sheets[a].getSheetId() === act));
            for (const i of order) {
              const ws = sheets[i];
              if (extras[i].page) pages.current.set(ws.getSheetId(), extras[i].page!);
              for (const p of extras[i].pics) {
                if (!alive) return;
                let w = p.w, h = p.h;
                if (p.to && (!w || !h)) {
                  const span = (a: number, b: number, f: (k: number) => number) => { let t = 0; for (let k = a; k < b; k++) t += f(k); return t; };
                  w = span(p.col, p.to.col, (k) => ws.getColumnWidth(k)) - p.colOff + p.to.colOff;
                  h = span(p.row, p.to.row, (k) => ws.getRowHeight(k)) - p.rowOff + p.to.rowOff;
                }
                // Ảnh rộng/cao chưa tới 1 điểm ảnh: Excel/WPS không hiện, còn Univer sẽ hiện cỡ gốc che cả bảng
                if ((w > 0 && w < 1) || (h > 0 && h < 1)) continue;
                const before = new Set(ws.getImages().map((x) => x.getId()));
                await ws.insertImage(p.src, p.col, p.row, Math.max(0, Math.round(p.colOff)), Math.max(0, Math.round(p.rowOff)));
                const im = ws.getImages().find((x) => !before.has(x.getId()));
                if (im && w > 0 && h > 0) await im.setSizeAsync(Math.round(w), Math.round(h));
                if (im && p.descr) altText.current.set(im.getId(), p.descr);
              }
            }
          }
        } catch (e) { console.warn('xlsx extras', e); }
        await Promise.race([fitted, new Promise((r) => setTimeout(r, 5000))]);
        setTimeout(() => { loading.current = false; }, 300);
      })();
      // Chọn ảnh -> hiện Công cụ Ảnh
      const s3 = univerAPI.addEvent(univerAPI.Event.OverGridImageSelected, (p) => setSelPic(p.selectedImages[0]?.getId() ?? null));
      const s4 = univerAPI.addEvent(univerAPI.Event.OverGridImageRemoved, () => setSelPic(null));
      const offPicButton = hostWrap.current ? hidePictureButton(univerAPI, hostWrap.current) : () => {};
      // Thêm lệnh vào Ribbon của bảng tính: Tiêu đề & Chân trang, Đánh số trang, Chế độ xem
      const menus = [
        { id: 'gl.hf', title: t('Header & Footer'), icon: 'DocSettingIcon', action: () => cb.current.setHfOpen(true), at: 'ribbon.insert.others' },
        { id: 'gl.pagenum', title: t('Page Number'), icon: 'OrderIcon', action: () => cb.current.setHfOpen(true), at: 'ribbon.insert.others' },
        { id: 'gl.view.layout', title: t('Page Layout'), icon: 'PrintIcon', action: () => cb.current.onPrintPreview?.(), at: 'ribbon.view.others' },
      ];
      if (false as boolean) for (const m of menus) { try { univerAPI.createMenu({ id: m.id, title: m.title, tooltip: m.title, icon: m.icon, action: m.action }).appendTo(m.at); } catch (e) { console.warn('menu', m.id, e); } }
      // Theo dõi trạng thái tính công thức để Lưu chờ tính xong
      const f = univerAPI.getFormula();
      const s1 = f.calculationStart(() => { computing.current = true; });
      const s2 = f.calculationEnd(() => { computing.current = false; });
      api.current = univerAPI;
      shareCopies(univerAPI); // dán sang tệp khác giữ đủ định dạng
      const offKeys = installSheetKeys(univerAPI, { openDialog: () => cb.current.setPasteOpen(true), flash: (m) => cb.current.flash?.(m) });
      if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__glUniver = univerAPI;
      // Hủy ngoài chu kỳ render của React để tránh cảnh báo unmount đồng bộ
      disposeAll = () => {
        try { void Promise.resolve(univerAPI.executeCommand('ui.operation.close-find-dialog')).catch(() => {}); } catch { /* ignore */ }
        sub?.dispose(); s1.dispose(); s2.dispose(); s3.dispose(); s4.dispose(); offFormula.dispose(); offSheetDefaults.dispose(); offDecimal(); offVnFormula(); offFilter(); offKeys(); offPicButton();
        setTimeout(() => { univer.dispose(); worker?.terminate(); }, 0);
      };
    } catch (e) { worker?.terminate(); setErr(String(e)); }
    return () => { alive = false; api.current = null; disposeAll(); setTimeout(() => el.remove(), 0); };
  }, []);

  useEffect(() => {
    if (!active) {
      try { void Promise.resolve(api.current?.executeCommand('ui.operation.close-find-dialog')).catch(() => {}); } catch { /* ignore */ }
    }
  }, [active]);

  const build = async (fileName: string, print?: SheetPrintOpts) => {
    const wb = api.current?.getActiveWorkbook();
    if (!wb) throw new Error(t('Workbook is not ready'));
    // Chờ công thức vừa nhập được tính xong (tối đa 5 giây)
    await new Promise((r) => setTimeout(r, 120));
    for (let i = 0; computing.current && i < 50; i++) await new Promise((r) => setTimeout(r, 100));
    // Tệp rất nhiều công thức có thể chưa tính xong (tính ở luồng phụ): ghi giá trị hiện có, Excel/WPS tự tính lại khi mở
    const stillComputing = computing.current;
    const snap = wb.save();
    // Ghi kèm kết quả đã tính của công thức để Excel hiển thị ngay khi mở
    for (const id of snap.sheetOrder) {
      const ws = wb.getSheetBySheetId(id);
      const cells = (snap.sheets[id]?.cellData || {}) as Record<number, Record<number, { f?: string; v?: unknown; t?: number }>>;
      for (const [r, row] of Object.entries(cells)) for (const [c, cell] of Object.entries(row || {})) {
        if (cell?.f && (cell.v == null || cell.v === '')) {
          const v = ws?.getRange(+r, +c).getValue();
          if (v != null) { cell.v = v as never; cell.t = typeof v === 'number' ? 2 : typeof v === 'boolean' ? 3 : 1; }
        }
      }
    }
    // Bình luận ô (kèm các trả lời) -> ghi chú trong tệp
    const notes: { sheetId: string; r: number; c: number; author: string; text: string }[] = [];
    // Bình luận viết trên máy này: tên = Tên người dùng; bình luận từ tệp: giữ tên tác giả gốc
    const nameOf = (d: { personId: string; authorName?: string }) => d.authorName || getUserName();
    for (const ws of wb.getSheets()) {
      for (const cm of (ws as unknown as { getComments?: () => { getRange(): { getRow(): number; getColumn(): number } | null; getRichText(): { toPlainText(): string }; getCommentData(): { personId: string; authorName?: string }; getReplies(): { getRichText(): { toPlainText(): string }; getCommentData(): { personId: string; authorName?: string } }[] | undefined }[] }).getComments?.() ?? []) {
        const rg = cm.getRange();
        if (!rg) continue;
        const lines = [cm, ...(cm.getReplies() ?? [])].map((x) => { const who = nameOf(x.getCommentData()); const tx = x.getRichText().toPlainText().trim(); return who && !tx.startsWith(who + ':') ? `${who}: ${tx}` : tx; });
        notes.push({ sheetId: ws.getSheetId(), r: rg.getRow(), c: rg.getColumn(), author: nameOf(cm.getCommentData()), text: lines.join('\n') });
      }
    }
    let out = writeWorkbook(snap, fileName, notes);
    if (!/\.xlsx$/i.test(fileName)) return out;
    // Ghi định dạng ô (viền, màu, phông, căn lề...), cố định ô, định dạng có điều kiện, xác thực dữ liệu
    try { out = await patchXlsxFormat(out, snap as never); } catch (e) { console.warn('xlsx format', e); }
    // Ghi kèm ảnh và thiết lập trang (tiêu đề/chân trang, số trang, hướng giấy)
    const extras: SheetExtras[] = snap.sheetOrder.map((id) => {
      const ws = wb.getSheetBySheetId(id);
      const pics = (ws?.getImages() ?? []).map((im) => {
        const pl = im.getPlacement() as unknown as { from: { row: number; rowOffset: number; column: number; columnOffset: number }; width: number; height: number };
        return { src: im.toBuilder().getSource(), col: pl.from.column, row: pl.from.row, colOff: pl.from.columnOffset, rowOff: pl.from.rowOffset, w: pl.width, h: pl.height, descr: altText.current.get(im.getId()) };
      });
      let page = pageOf(id);
      // In / PDF: luôn khổ A4, co giãn theo lựa chọn ở trang In
      if (print) {
        page = { ...page };
        if (print.fit !== 'keep') { page.fit = print.fit; page.fitWidth = undefined; page.scale = undefined; page.fitW = undefined; page.fitH = undefined; }
        if (print.orient !== 'keep') page.landscape = print.orient === 'landscape';
      }
      return { pics, page };
    });
    // Tên vùng (Name Manager): phạm vi trang tính ghi theo thứ tự trang trong tệp
    const names: DefinedNameEntry[] = listDefinedNames(api.current).map((n) => {
      const local = n.local ? snap.sheetOrder.indexOf(n.local) : -1;
      return { name: n.name, ref: n.ref, comment: n.comment, local: local >= 0 ? local : undefined };
    });
    return patchXlsx(out, extras, names, { fullCalc: stillComputing });
  };
  const altText = useRef(new Map<string, string>());
  const getApi = useRef(() => api.current).current;
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const picker = usePicturePicker(async (src) => {
    const ws = api.current?.getActiveWorkbook()?.getActiveSheet();
    const rg = ws?.getActiveRange();
    if (ws) { try { await ws.insertImage(src, rg?.getColumn() ?? 0, rg?.getRow() ?? 0); onDirty(); } catch (e) { flash?.(String(e)); } }
  });

  // Thu phóng: Ctrl + cuộn chuột và thanh thu phóng ở thanh trạng thái
  const zoomCb = useRef(setZoom);
  zoomCb.current = setZoom;
  // Bảng tính được mở khi đang ẩn (mở nhiều tệp cùng lúc): vẽ lại khi thẻ được hiện ra
  useEffect(() => {
    const el = hostWrap.current;
    if (!el) return;
    let hidden = el.offsetHeight === 0;
    const ro = new ResizeObserver(() => {
      const now = el.offsetHeight === 0;
      if (hidden && !now) {
        setTimeout(() => {
          const ws = api.current?.getActiveWorkbook()?.getActiveSheet();
          if (!ws) return;
          const z = ws.getZoom();
          ws.zoom(z + 0.01); ws.zoom(z);
        }, 50);
      }
      hidden = now;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const el = hostWrap.current;
    if (!el) return;
    const h = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault(); e.stopPropagation();
      const ws = api.current?.getActiveWorkbook()?.getActiveSheet();
      if (!ws) return;
      const nz = Math.max(0.1, Math.min(4, wheelZoom(ws.getZoom(), e.deltaY, e.deltaMode)));
      ws.zoom(nz);
      zoomCb.current?.(nz);
    };
    el.addEventListener('wheel', h, { passive: false, capture: true });
    return () => el.removeEventListener('wheel', h, { capture: true });
  }, []);
  useEffect(() => {
    const ws = api.current?.getActiveWorkbook()?.getActiveSheet();
    if (ws && zoom && Math.abs(ws.getZoom() - zoom) > 0.001) ws.zoom(Math.max(0.1, Math.min(4, zoom)));
  }, [zoom]);
  // Tên vùng và tùy chọn ẩn đầu đề hàng/cột lưu trong tệp xlsx (SheetJS không đọc)
  useEffect(() => {
    const u = api.current;
    if (!u || !data) return;
    let live = true, poll = 0;
    // Nạp tên làm các công thức dùng tên được tính lại sau khi mở: giữ trạng thái "đang nạp" tới khi tính xong,
    // để tệp vừa mở không bị đánh dấu "đã sửa"
    const hold = () => Object.defineProperty(loading, 'current', { configurable: true, get: () => true, set: () => {} });
    const release = () => { clearInterval(poll); Object.defineProperty(loading, 'current', { configurable: true, writable: true, value: false }); };
    let held = false;
    void readXlsxExtras(data).then((extras) => {
      const wb = u.getActiveWorkbook();
      if (!live || api.current !== u || !wb) return;
      // Tên vùng thường đã nạp sẵn cùng sổ (sheetio.ts NAMES_RES): chỉ thêm tên còn thiếu
      const have = new Set(wb.getDefinedNames().map((d) => d.getName().toLowerCase()));
      const names = (extras.names ?? []).filter((n) => !have.has(n.name.toLowerCase()));
      if (!names.length && !extras.some((x) => x.page?.hideHeadings)) return;
      hold(); held = true;
      const sheets = wb.getSheets();
      for (const n of names) {
        const e = defineName(u, n.name, n.ref, { sheetId: n.local != null ? sheets[n.local]?.getSheetId() : undefined, comment: n.comment });
        if (e) console.warn('defined name', n.name, e);
      }
      extras.forEach((x, i) => { if (x.page?.hideHeadings && sheets[i]) applyHeadings(sheets[i], false); });
      let ticks = 0, quiet = 0;
      poll = window.setInterval(() => {
        ticks++; quiet = computing.current ? 0 : quiet + 1;
        if ((ticks >= 6 && quiet >= 4) || ticks > 60) { held = false; release(); }
      }, 100);
    }).catch((e) => console.warn('xlsx names', e));
    return () => { live = false; if (held) release(); };
  }, []);

  useImperativeHandle(ref, () => ({
    save: (n?: string) => build(n ?? name),
    async pdf(opts?: SheetPrintOpts) { return convert('bang-tinh.xlsx', await build('bang-tinh.xlsx', opts ?? { fit: 'keep', orient: 'keep' }), 'pdf'); },
    undo() { api.current?.undo(); },
    redo() { api.current?.redo(); },
  }), [name]);

  if (err) return <div className="error-box"><b>{t('Spreadsheet error')}</b><p>{err}</p></div>;
  const curSheet = () => api.current?.getActiveWorkbook()?.getActiveSheet();
  const pic = selPic ? curSheet()?.getImageById(selPic) ?? null : null;
  const curPage = pageOf(curSheet()?.getSheetId() ?? '') ?? {};
  const setCurPage = (v: PageSetup) => { const id = curSheet()?.getSheetId(); if (id) { pages.current.set(id, v); onDirty(); bump(); } };
  // Cho công cụ AI (aiSheetMore.ts) đọc / đổi thiết lập trang của từng trang tính
  if (api.current) registerSheetPages(api.current, { get: (id) => pageOf(id) ?? {}, set: (id, v) => { pages.current.set(id, v); onDirty(); bump(); } });
  return (
    <div className="sheet-wrap" ref={hostWrap}>
      {picker.el}
      <div className="ribbon sheet-ribbon">
        <SheetRibbon api={getApi} tab={ribbonTab} flash={flash} onPrintPreview={onPrintPreview} openHF={() => setHfOpen(true)}
          zoom={zoom} setZoom={(z) => { curSheet()?.zoom(z); setZoom?.(z); }} insertPicture={picker.open}
          page={curPage} setPage={setCurPage} openPageSetup={(tab) => setPsOpen(tab ?? 'page')} openPasteSpecial={() => setPasteOpen(true)} />
      </div>
      <div className="sheet-body">
        <div className="univer-host" ref={host} />
        <SheetContextMenu api={getApi} host={host} flash={flash} openPasteSpecial={() => setPasteOpen(true)} />
        {aiOpen && <Suspense fallback={<aside className="ai-panel"><div className="loading">{t('Loading…')}</div></aside>}>
          <AiPanel sheet={getApi} onClose={() => onAiClose?.()} onOpenSettings={() => onAiSettings?.()} />
        </Suspense>}
      </div>
      {pic && <SheetPictureBar key={selPic} pic={pic} update={(d) => curSheet()?.updateImages([d])} alt={altText.current.get(selPic!) ?? ''}
        onAlt={(v) => { altText.current.set(selPic!, v); onDirty(); }} onDirty={onDirty} flash={(m) => flash?.(m)} />}
      {pasteOpen && <PasteSpecialDialog onClose={() => setPasteOpen(false)} onPick={(o) => runPaste(api.current, o, flash)} />}
      {hfOpen && <HeaderFooterDialog sheetName={curSheet()?.getSheetName() ?? ''} fileName={name}
        value={pageOf(curSheet()?.getSheetId() ?? '') ?? {}}
        onCancel={() => setHfOpen(false)}
        onOk={(v, all) => {
          const wb = api.current?.getActiveWorkbook();
          const cur = curSheet()?.getSheetId() ?? '';
          const ids = all ? (wb?.getSheets() ?? []).map((x) => x.getSheetId()) : [cur];
          for (const id of ids) {
            if (id === cur) { pages.current.set(id, v); continue; }
            // Trang tính khác: chỉ áp dụng phần chung, giữ vùng in / tiêu đề in / ngắt trang / lề riêng của trang đó
            const own = pageOf(id) ?? {};
            pages.current.set(id, { ...own, header: v.header, footer: v.footer, differentFirst: v.differentFirst, landscape: v.landscape, fit: v.fit, fitWidth: v.fitWidth, fitW: v.fitW, fitH: v.fitH, scale: v.scale, gridlines: v.gridlines, centerH: v.centerH });
          }
          setHfOpen(false); onDirty(); bump();
        }} />}
      {psOpen && <PageSetupDialog key={psOpen} tab={psOpen} api={getApi} sheetName={curSheet()?.getSheetName() ?? ''} value={curPage}
        onCancel={() => setPsOpen(null)}
        onHeaderFooter={() => { setPsOpen(null); setHfOpen(true); }}
        onOk={(v) => { setCurPage(v); setPsOpen(null); }} />}
    </div>
  );
});

/* ======================= GreenLight Văn bản (TipTap) ======================= */
const FONTS = ['Calibri', 'Cambria', 'Times New Roman', 'Arial', 'Tahoma', 'Verdana', 'Roboto', 'Courier New'];
const SIZES = [8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72];
const LINE_SPACINGS = ['1.0', '1.15', '1.5', '2.0', '2.5', '3.0'];
const SYMBOLS = '©®™§¶°±×÷≈≠≤≥∞√∑πΩµ€£¥₫¢←→↑↓↔⇒✓✗★☆•…–—“”‘’«»½¼¾²³'.split('');
const HL_COLORS = ['#ffff00', '#00ff00', '#00ffff', '#ff00ff', '#0000ff', '#ff0000', '#000080', '#008080', '#008000', '#800080', '#800000', '#808000', '#808080', '#c0c0c0', '#000000'];
const FONT_COLORS = ['#000000', '#ffffff', '#1f497d', '#4f81bd', '#c0504d', '#9bbb59', '#8064a2', '#4bacc6', '#f79646', '#c00000', '#ff0000', '#ffc000', '#ffff00', '#92d050', '#00b050', '#00b0f0', '#0070c0', '#002060', '#7030a0', '#7f7f7f'];

/** Ngắt trang cứng (Ctrl+Enter), giống Word. */
const PageBreak = TNode.create({
  name: 'pageBreak', group: 'block', atom: true, selectable: true, priority: 1000,
  parseHTML() { return [{ tag: 'div[data-page-break]' }]; },
  renderHTML() { return ['div', { 'data-page-break': 'true', style: 'page-break-after: always; break-after: page' }]; },
  addKeyboardShortcuts() { return { 'Mod-Enter': () => insertPageBreak(this.editor) }; },
});

/** Định dạng đoạn như Word: thụt lề, thụt dòng đầu, khoảng trước/sau, giãn dòng; kiểu danh sách; viền/lề ô bảng. */
const pxOf = (v: string) => (v.endsWith('pt') ? parseFloat(v) * 4 / 3 : parseFloat(v)) || 0;
const ptOf = (v: string) => (v.endsWith('px') ? parseFloat(v) * 0.75 : parseFloat(v));
const ParaFormat = Extension.create({
  name: 'paraFormat',
  addGlobalAttributes() {
    return [{
      types: ['paragraph', 'heading'],
      attributes: {
        // Cấp đề cương 1-9 (0 = văn bản thường): đoạn được đánh dấu làm mục, hiện trong Ngăn Dẫn hướng
        // mà vẫn giữ nguyên định dạng (như Outline Level của Word / đánh dấu H1-H5 của WPS)
        outline: {
          default: 0,
          parseHTML: (el) => Number(el.getAttribute('data-outline')) || 0,
          renderHTML: (a) => (a.outline ? { 'data-outline': a.outline } : {}),
        },
        // Thụt lề trái (px)
        indent: {
          default: 0,
          parseHTML: (el) => Math.round(pxOf(el.style.marginLeft)),
          renderHTML: (a) => (a.indent ? { style: `margin-left: ${a.indent}px` } : {}),
        },
        indentRight: {
          default: 0,
          parseHTML: (el) => Math.round(pxOf(el.style.marginRight)),
          renderHTML: (a) => (a.indentRight ? { style: `margin-right: ${a.indentRight}px` } : {}),
        },
        // Đường kẻ trên / dưới đoạn (CSS border, ví dụ dưới Tiêu ngữ của văn bản hành chính)
        ruleTop: {
          default: null,
          parseHTML: (el) => el.style.borderTop || null,
          renderHTML: (a) => (a.ruleTop ? { style: `border-top: ${a.ruleTop}` } : {}),
        },
        ruleBottom: {
          default: null,
          parseHTML: (el) => el.style.borderBottom || null,
          renderHTML: (a) => (a.ruleBottom ? { style: `border-bottom: ${a.ruleBottom}` } : {}),
        },
        // Thụt dòng đầu (âm = treo)
        textIndent: {
          default: 0,
          parseHTML: (el) => Math.round(pxOf(el.style.textIndent)),
          renderHTML: (a) => (a.textIndent ? { style: `text-indent: ${a.textIndent}px` } : {}),
        },
        // Khoảng cách trước/sau đoạn (pt); null = theo mặc định tài liệu
        spaceBefore: {
          default: null,
          parseHTML: (el) => (el.style.paddingTop ? ptOf(el.style.paddingTop) : null),
          renderHTML: (a) => (a.spaceBefore != null ? { style: `padding-top: ${a.spaceBefore}pt` } : {}),
        },
        spaceAfter: {
          default: null,
          parseHTML: (el) => (el.style.marginBottom ? ptOf(el.style.marginBottom) : null),
          renderHTML: (a) => (a.spaceAfter != null ? { style: `margin-bottom: ${a.spaceAfter}pt` } : {}),
        },
        tabSize: {
          default: null,
          parseHTML: (el) => (el.style.tabSize ? Math.round(pxOf(el.style.tabSize)) : null),
          renderHTML: (a) => (a.tabSize ? { style: `tab-size: ${a.tabSize}px` } : {}),
        },
        lineHeight: {
          default: null,
          parseHTML: (el) => el.style.lineHeight || null,
          renderHTML: (a) => (a.lineHeight ? { style: `line-height: ${a.lineHeight}` } : {}),
        },
      },
    }, {
      // Khoảng cách ký tự (giữ giãn chữ của Word)
      types: ['textStyle'],
      attributes: {
        letterSpacing: {
          default: null,
          parseHTML: (el) => el.style.letterSpacing || null,
          renderHTML: (a) => (a.letterSpacing ? { style: `letter-spacing: ${a.letterSpacing}` } : {}),
        },
      },
    }, {
      // Ký hiệu đầu dòng / kiểu số và thụt lề của danh sách (giữ như file Word gốc, vd gạch "-")
      types: ['bulletList', 'orderedList'],
      attributes: {
        listStyle: {
          default: null,
          parseHTML: (el) => el.getAttribute('data-list-style'),
          renderHTML: (a) => (a.listStyle ? { 'data-list-style': a.listStyle, style: a.listStyle } : {}),
        },
      },
    }, {
      // Căn dọc, màu nền, viền và lề ô bảng (giữ như file Word gốc)
      types: ['tableCell', 'tableHeader'],
      attributes: {
        verticalAlign: {
          default: null,
          parseHTML: (el) => el.style.verticalAlign || null,
          renderHTML: (a) => (a.verticalAlign ? { style: `vertical-align: ${a.verticalAlign}` } : {}),
        },
        backgroundColor: {
          default: null,
          parseHTML: (el) => el.style.backgroundColor || null,
          renderHTML: (a) => (a.backgroundColor ? { style: `background-color: ${a.backgroundColor}` } : {}),
        },
        cellStyle: {
          default: null,
          parseHTML: (el) => el.getAttribute('data-cell-style'),
          renderHTML: (a) => (a.cellStyle ? { 'data-cell-style': a.cellStyle, style: a.cellStyle } : {}),
        },
        noBorder: {
          default: false,
          parseHTML: (el) => el.hasAttribute('data-nb'),
          renderHTML: (a) => (a.noBorder ? { 'data-nb': '1' } : {}),
        },
        // Lề ô đặt từ Bố trí > Lề Ô (ghi đè lề trong cellStyle)
        cellPadding: {
          default: null,
          parseHTML: (el) => el.getAttribute('data-pad'),
          renderHTML: (a) => (a.cellPadding ? { 'data-pad': a.cellPadding, style: `padding: ${a.cellPadding}` } : {}),
        },
        // Hướng Văn bản: tbRl (dọc, trên xuống) / btLr (dọc, dưới lên)
        textDirection: {
          default: null,
          parseHTML: (el) => el.getAttribute('data-dir'),
          renderHTML: (a) => (a.textDirection ? { 'data-dir': a.textDirection } : {}),
        },
      },
    }, {
      // Chiều cao hàng (px, tối thiểu) như Bố trí > Chiều cao
      types: ['tableRow'],
      attributes: {
        rowHeight: {
          default: null,
          parseHTML: (el) => (el.getAttribute('data-h') ? Number(el.getAttribute('data-h')) : null),
          renderHTML: (a) => (a.rowHeight ? { 'data-h': String(a.rowHeight), style: `height: ${a.rowHeight}px` } : {}),
        },
      },
    }];
  },
});

/** Chèn ngắt trang rồi đặt con trỏ vào đoạn mới phía sau (gõ tiếp không xóa mất dấu ngắt). */
function insertPageBreak(editor: Editor) {
  return editor.chain().focus().insertContent([{ type: 'pageBreak' }, { type: 'paragraph' }]).run();
}

/** Đặt thuộc tính cho mọi đoạn văn trong vùng chọn. */
function setParaAttr(editor: Editor, fn:(old: Record<string, unknown>) => Record<string, unknown>) {
  const { state } = editor;
  const tr = state.tr;
  state.doc.nodesBetween(state.selection.from, state.selection.to, (node, pos) => {
    if (node.type.name === 'paragraph' || node.type.name === 'heading') tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...fn(node.attrs) });
  });
  editor.view.dispatch(tr);
  editor.commands.focus();
}

/**
 * Chia trang: đi qua từng khối của tài liệu; tràn chiều cao vùng chữ hoặc gặp ngắt trang -> sang trang mới.
 * Bảng dài được cắt giữa các hàng (như Word). Toạ độ quy về tỉ lệ 100% (bỏ ảnh hưởng của Thu phóng).
 */
/** Ảnh cho đầu/chân trang: thu nhỏ tối đa 800px (giữ file gọn), cỡ hiển thị ban đầu cao ≤ 2 cm */
async function hfImage(f: File, maxW: number): Promise<HFImg> {
  const url = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error); r.readAsDataURL(f); });
  const im = document.createElement('img'); im.src = url; await im.decode();
  const s = Math.min(1, 800 / Math.max(im.naturalWidth, im.naturalHeight));
  let src = url;
  if (s < 1 || !/^data:image\/(png|jpe?g|gif)/.test(url)) {
    const c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * s); c.height = Math.round(im.naturalHeight * s);
    c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height);
    src = c.toDataURL(f.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.9);
  }
  const h0 = Math.min(im.naturalHeight, 2 * CM_PX);
  let w = Math.round(im.naturalWidth * (h0 / im.naturalHeight)), h = Math.round(h0);
  if (w > maxW) { h = Math.round(h * (maxW / w)); w = Math.round(maxW); }
  return { src, w, h, align: 'left' };
}

function paginate(el: HTMLElement, bodyH: number, over = 0): number[] {
  const marks: number[] = [];
  const er = el.getBoundingClientRect();
  const sc = er.height / (el.offsetHeight || 1) || 1;
  const yOf = (r: DOMRect) => (r.top - er.top) / sc;
  let start = 0;
  const root = (el.classList.contains('tiptap') ? el : el.querySelector('.tiptap')) as HTMLElement | null;
  // Bỏ khoảng trống giữa trang (đang ẩn khi đo): phần tử ẩn có toạ độ 0 theo màn hình, tức là phụ thuộc
  // vị trí cuộn -> chia trang mỗi lúc một khác (giật khi cuộn/gõ, chữ lấn lề). Hộp chữ nổi: xét riêng như ảnh nổi.
  const kids = (Array.from(root?.children ?? []) as HTMLElement[]).filter((c) => !c.classList.contains('pg-gap') && !c.classList.contains('iw-fl') && !c.classList.contains('iw-abs') && c.getClientRects().length);
  const kt = kids.map((c) => yOf(c.getBoundingClientRect()));
  // Ảnh / hộp chữ nổi ngoài bảng (vừa một trang): không cắt ngang -> chỗ ngắt rơi vào giữa ảnh thì dời lên trên ảnh,
  // ảnh sang trang sau (như ảnh dài quá lề dưới). Mép dưới ảnh tính vào khối chứa mép trên ảnh.
  const floats = (Array.from(root?.querySelectorAll<HTMLElement>('.iw-fl') ?? [])).filter((f) => !f.closest('table'))
    .map((f) => {
      const r = f.getBoundingClientRect(); const t = yOf(r);
      const an = f.closest('p, h1, h2, h3, h4, h5, h6') ?? f.nextElementSibling;
      return [t, t + r.height / sc, an ? yOf(an.getBoundingClientRect()) : t] as [number, number, number];
    })
    .filter(([t, b]) => b - t > 0 && b - t <= bodyH);
  // Như Word: ảnh nổi của đoạn nằm ở trang này được ở lại trang (lấn xuống lề dưới, tối đa `over` px tới mép giấy)
  // khi không có dòng chữ nào chen giữa chỗ ngắt và mép dưới ảnh -> chỗ ngắt dời xuống dưới ảnh, chữ phía sau sang trang kế
  const textLines = over > 0 && floats.length && root ? lineBoxes(root, yOf, sc, true) : [];
  const hang = (y: number): number | null => {
    if (over <= 0) return null;
    let moved = false;
    for (let i = 0; i < 4; i++) {
      const c = floats.filter(([, b, an]) => an < y - 0.5 && b > y + 1);
      if (!c.length) break;
      const y2 = Math.max(...c.map(([, b]) => b));
      if (y2 - start > bodyH + over || textLines.some(([t]) => t >= y - 1 && t < y2 - 1)) return null;
      y = Math.ceil(y2) + 1; moved = true;
    }
    return moved ? y : null;
  };
  const floatBottom = new Map<number, number>();
  for (const [t, b] of floats) {
    let k = 0;
    while (k + 1 < kids.length && kt[k + 1] <= t) k++;
    floatBottom.set(k, Math.max(floatBottom.get(k) ?? -Infinity, b));
  }
  /** Chỗ ngắt hợp lệ gần nhất từ y trở lên (không cắt dòng chữ / hàng bảng của khối chứa y) */
  const snapUp = (y: number) => {
    let k = -1;
    for (let i = 0; i < kids.length; i++) if (kt[i] <= y + 0.5) k = i; else break;
    if (k < 0) return y;
    const c = kids[k], t = kt[k];
    const rows = Array.from(c.querySelectorAll(':scope table > tbody > tr, :scope > tbody > tr'));
    if (rows.length) {
      const tops = rows.map((tr) => yOf(tr.getBoundingClientRect())).filter((v) => v <= y + 0.5);
      return tops.length ? Math.max(...tops) : t;
    }
    return bestBreak(lineBoxes(c, yOf, sc), t, y + 0.5) ?? t;
  };
  const fix = (y: number) => {
    for (let i = 0; i < 8; i++) {
      const hit = floats.filter(([t, b]) => t < y - 1 && b > y + 1);
      if (!hit.length) break;
      const y2 = snapUp(Math.min(...hit.map(([t]) => t)));
      if (y2 <= start + 0.5 || y2 >= y - 0.5) break;
      y = y2;
    }
    return y;
  };
  const push = (y: number) => { y = hang(y) ?? fix(y); marks.push(y); start = y; };
  const place = (top: number, bottom: number) => {
    // Dung sai 4px: phần tràn rất nhỏ (viền dưới, làm tròn) không đẩy sang trang mới
    if (bottom - start > bodyH + 4 && top > start + 0.5) push(top);
    while (bottom - start > bodyH + 4) { const s0 = start; push(start + bodyH); if (start <= s0) { start = s0 + bodyH; marks[marks.length - 1] = start; } }
  };
  kids.forEach((child, ki) => {
    const r = child.getBoundingClientRect();
    const top = yOf(r), h = r.height / sc;
    // Khoảng cách sau đoạn (margin-bottom) không cần vừa trang: Word chỉ đòi dòng chữ cuối nằm trong vùng chữ,
    // phần khoảng cách sau được phép lọt xuống lề dưới (không thì chú thích / đoạn cuối bị đẩy riêng sang trang sau)
    const bottom = Math.max(top + h, floatBottom.get(ki) ?? -Infinity);
    if (child.dataset.pageBreak) { marks.push(top + h); start = top + h; return; }
    const rows = bottom - start > bodyH + 4 ? Array.from(child.querySelectorAll(':scope table > tbody > tr, :scope > tbody > tr')) : [];
    if (rows.length) {
      for (const tr of rows) {
        const rr = tr.getBoundingClientRect(); const t0 = yOf(rr), t1 = t0 + rr.height / sc;
        // Hàng không vừa phần còn lại của trang: chuyển nguyên hàng sang trang mới.
        // Chỉ hàng cao hơn cả một trang mới bị ngắt giữa hàng tại ranh giới dòng chữ.
        if (t1 - start > bodyH + 4 && t0 > start + 0.5 && t1 - t0 <= bodyH + 4) push(t0);
        if (t1 - start > bodyH + 4) {
          const lines = lineBoxes(tr as HTMLElement, yOf, sc);
          let guard = 0;
          while (t1 - start > bodyH + 4 && guard++ < 500) {
            const y = bestBreak(lines, Math.max(start, t0) + 8, start + bodyH);
            if (y == null) break;
            push(y);
          }
        }
        place(t0, t1);
      }
      place(bottom, bottom);
    } else if (bottom - start > bodyH + 4 && !child.querySelector(':scope > img, :scope img:only-child')) {
      // Đoạn văn / danh sách dài: cắt giữa các dòng, mỗi trang giữ ít nhất 2 dòng (chống dòng mồ côi)
      const lines = lineBoxes(child, yOf, sc).sort((a, b) => a[0] - b[0]);
      let guard = 0;
      while (bottom - start > bodyH + 4 && guard++ < 500) {
        const y = bestBreak(lines, Math.max(start, top) + 8, start + bodyH);
        const above = y == null ? 0 : lines.filter(([, b]) => b <= y && b > Math.max(start, top)).length;
        const below = y == null ? 0 : lines.filter(([t]) => t >= y - 1).length;
        if (y == null || above < 2 || below < 2) {
          if (top > start + 0.5) { push(top); continue; }
          if (y == null) break;
        }
        push(y!);
      }
      place(bottom, bottom);
    } else place(top, bottom);
  });
  return marks;
}

/** Các khoảng [trên, dưới] của từng dòng chữ / ảnh trong một phần tử (toạ độ 100%) */
function lineBoxes(el: HTMLElement, yOf: (r: DOMRect) => number, sc: number, textOnly = false): [number, number][] {
  const out: [number, number][] = [];
  const range = document.createRange();
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (!n.textContent?.trim()) continue;
    range.selectNodeContents(n);
    for (const r of Array.from(range.getClientRects())) if (r.height > 0) { const t = yOf(r); out.push([t, t + r.height / sc]); }
  }
  if (!textOnly) el.querySelectorAll('img, svg, hr').forEach((x) => { const r = x.getBoundingClientRect(); if (r.height > 0) { const t = yOf(r); out.push([t, t + r.height / sc]); } });
  return out;
}
/** Vị trí ngắt thấp nhất trong (lo, hi] không cắt ngang dòng chữ nào */
function bestBreak(lines: [number, number][], lo: number, hi: number): number | null {
  let best: number | null = null;
  for (const [, b] of lines) {
    const y = b + 1;
    if (y <= lo || y > hi || (best != null && y <= best)) continue;
    if (lines.some(([t2, b2]) => t2 < y - 0.5 && b2 > y + 0.5)) continue;
    best = y;
  }
  return best;
}

/** Ảnh / hộp chữ nổi (ngoài bảng) và mép trên của chúng (toạ độ 100%, đo khi chưa chèn khoảng trống sang trang) */
function floatTops(el: HTMLElement) {
  const er = el.getBoundingClientRect(), sc = er.height / (el.offsetHeight || 1) || 1;
  return Array.from(el.querySelectorAll<HTMLElement>('.iw-fl, .iw-abs')).filter((f) => !f.closest('table'))
    .map((f) => ({ f, top: (f.getBoundingClientRect().top - er.top) / sc }));
}
/** Dời ảnh nổi tới đúng trang của nó (biến --pgs cộng vào lề trên ảnh): float bám dòng đầu đoạn neo nên không tự đi
 *  theo khoảng trống sang trang chèn giữa đoạn / giữa các đoạn phía trên ảnh. Trả về true nếu có thay đổi. */
function shiftFloats(el: HTMLElement, tops: { f: HTMLElement; top: number }[], marks: number[], pitch: number) {
  if (!tops.length) return false;
  const er = el.getBoundingClientRect(), sc = er.height / (el.offsetHeight || 1) || 1;
  const plan = tops.filter(({ f }) => f.isConnected).map(({ f, top }) => {
    let p = 0;
    while (p < marks.length && marks[p] <= top + 0.5) p++;
    const cur = parseFloat(f.style.getPropertyValue('--pgs')) || 0;
    if (!p) return { f, cur, v: 0 };
    const want = p * pitch + (top - marks[p - 1]);
    const now = (f.getBoundingClientRect().top - er.top) / sc;
    return { f, cur, v: Math.round((cur + want - now) * 10) / 10 };
  });
  let changed = false;
  for (const { f, cur, v } of plan) {
    if (Math.abs(v - cur) < 0.5) continue;
    changed = true;
    if (Math.abs(v) >= 0.5) f.style.setProperty('--pgs', `${v}px`); else f.style.removeProperty('--pgs');
  }
  return changed;
}

export type FitMode = 'page' | 'width' | 2 | 4;
const MULTI_GAP = 24;
/** Khoảng xám giữa hai trang trong Bố cục In (px ở 100%) */
const PAGE_GAP = 18;
/** Chỗ sang trang trong trình soạn thảo: vị trí (toạ độ đã có khoảng trống), chiều cao khoảng trống, các ô bảng bị cắt */
interface Band { top: number; h: number; segs: { x: number; w: number; solid: boolean }[] }
/** Tách chuỗi HTML các trang in thành từng trang */
function splitPages(p: PrintPages) {
  const box = document.createElement('div');
  box.innerHTML = p.html;
  return [...box.children].map((c) => c.outerHTML);
}
interface WriterProps {
  name: string; data?: ArrayBuffer; onDirty: () => void; convert: ConvertFn; flash: (m: string) => void;
  ribbonTab: string; zoom: number; setZoom: (z: number) => void;
  /** Số trang hiển thị cạnh nhau: 1, 2 hoặc 4 (như Nhiều Trang của Word) */
  multi: number; setMulti: (n: number) => void;
  /** Khung Trợ lý AI bên phải */
  aiOpen?: boolean; onAiClose?: () => void; onAiSettings?: () => void;
  onStatus: (s: WriterStatus) => void; onTableCtx: (inTable: boolean) => void; onImageCtx?: (inImage: boolean) => void;
}

export const WriterEditor = forwardRef<EditorHandle, WriterProps>(
  function WriterEditor({ data, onDirty, flash, ribbonTab, zoom, setZoom, multi, setMulti, aiOpen, onAiClose, onAiSettings, onStatus, onTableCtx, onImageCtx }, ref) {
    /** Tài liệu ngay sau khi mở (null: đang mở; true: đã có thay đổi của người dùng) */
    const openedDoc = useRef<PMNode | true | null>(null);
    const [loading, setLoading] = useState(!!data);
    const [layout, setLayoutState] = useState<PageLayout>(structuredClone(NEW_LAYOUT));
    const [pages, setPages] = useState(1);
    const [page, setPage] = useState(1);
    const [breaks, setBreaks] = useState<number[]>([]);
    const [words, setWords] = useState(0);
    const [hfEdit, setHfEdit] = useState<'' | 'header' | 'footer'>('');
    const [showMarkers, setShowMarkers] = useState(true);
    // Chế độ xem như Word: Bố cục In / Chế độ Đọc / Bố cục Web / Bản nháp; Thước; Ngăn Dẫn hướng
    const [view, setView] = useState<WriterView>('print');
    useEffect(() => { const f = (e: Event) => flash(String((e as CustomEvent).detail)); window.addEventListener('gl-flash', f); return () => window.removeEventListener('gl-flash', f); }, [flash]);
    const [showRuler, setShowRulerState] = useState(() => localStorage.getItem('gl.ruler') !== '0');
    const setShowRuler = (v: boolean) => { localStorage.setItem('gl.ruler', v ? '1' : '0'); setShowRulerState(v); };
    const [navPane, setNavPane] = useState(false);
    const [findOpen, setFindOpen] = useState<'' | 'find' | 'replace'>('');
    // Xem lại: hiện ngăn bình luận, kiểu hiển thị đánh dấu, theo dõi thay đổi
    const [showComments, setShowComments] = useState(false);
    const [markup, setMarkup] = useState<Markup>('all');
    const [tracking, setTrackingState] = useState(false);
    const [focusCmt, setFocusCmt] = useState('');
    // Phông/cỡ chữ, giãn dòng mặc định của tài liệu (theo file Word gốc; tài liệu mới: theo Nghị định 30, textfile.ts)
    const [base, setBase] = useState<DocDefaults>({ ...NEW_DEFAULTS });
    const baseRef = useRef(base); baseRef.current = base;
    const contentRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLDivElement>(null);
    const headerRef = useRef<HTMLTextAreaElement>(null);
    const footerRef = useRef<HTMLTextAreaElement>(null);
    const breaksRef = useRef<number[]>([]);
    const [bands, setBands] = useState<Band[]>([]);
    const bandsKey = useRef('[]'), spotsKey = useRef('[]');
    /** Kích thước nội dung (đã ẩn khoảng trống giữa trang) ở lần chia trang gần nhất */
    const measured = useRef('');
    /** Các khoảng trống đang áp dụng (sau khi căn chỉnh) */
    const appliedSpots = useRef<GapSpot[]>([]);
    /** Thời gian (ms) của lần chia trang gần nhất: lâu thì chờ ngừng gõ mới chia lại */
    const calcCost = useRef(0);
    const wordsTimer = useRef(0);
    const viewRef = useRef<string>('print');
    viewRef.current = view;
    const totalRef = useRef(0);

    const setLayout = (fn: (l: PageLayout) => PageLayout) => { setLayoutState((l) => fn(structuredClone(l))); onDirty(); };

    const editor = useEditor({
      extensions: [
        // Tự đánh số khi gõ: chỉ với "1. " (gõ "10. ", "11. "... ở đầu dòng giữ nguyên chữ, không tự thành danh sách)
        StarterKit.configure({ orderedList: false }),
        OrderedList.extend({ addInputRules() { return [wrappingInputRule({ find: /^1\.\s$/, type: this.type, getAttributes: () => ({ start: 1 }) })]; } }),
        TextStyleKit,
        TextAlign.configure({ types: ['heading', 'paragraph'] }),
        Highlight.configure({ multicolor: true }),
        Image.extend({
          addAttributes() { return { ...this.parent?.(), ...wrapAttributes }; },
          addProseMirrorPlugins() { return [imageWrapPlugin(() => zoomRef.current)]; },
        }).configure({ allowBase64: true, inline: true, resize: { enabled: true, alwaysPreserveAspectRatio: true, minWidth: 16, minHeight: 16, directions: ['top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right'] } }),
        Subscript, Superscript,
        IndentTable, TableLeftEdge, TableCornerHandle, TableRowResize, PageGaps, TableRow, TableHeader, TableCell,
        PageBreak, ParaFormat, ParaMark, TextFrame, ParaSpace.configure({ docAfter: () => baseRef.current.after }),
        Insertion, Deletion, CommentMark, TrackChanges, FindHighlight,
      ],
      content: '<p></p>',
      onUpdate: ({ editor }) => {
        // Bỏ qua các thay đổi tự động lúc mở tệp (chuẩn hóa bảng, khoảng cách trang...): mở xong rồi đóng
        // ngay thì không bị hỏi "Lưu thay đổi?". Xem openedDoc bên dưới.
        const base = openedDoc.current;
        if (base === null || (base !== true && editor.state.doc.eq(base))) return;
        openedDoc.current = true;
        onDirty();
        // Tài liệu dài: đếm chữ sau khi ngừng gõ (đếm và vẽ lại sau từng phím làm chậm)
        window.clearTimeout(wordsTimer.current);
        if (editor.state.doc.childCount > 400) wordsTimer.current = window.setTimeout(() => { if (!editor.isDestroyed) countWords(editor); }, 600);
        else countWords(editor);
      },
      onCreate: ({ editor }) => { countWords(editor); if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__glEditor = editor; },
      onSelectionUpdate: ({ editor }) => { onTableCtx(editor.isActive('table')); onImageCtx?.(isImageSel(editor)); updateCaretPage(editor); },
    });

    function countWords(ed: Editor) {
      // Không tính chữ đã xoá (đang theo dõi thay đổi)
      let txt = '';
      ed.state.doc.descendants((n) => { if (n.isText && !n.marks.some((m) => m.type.name === 'deletion')) txt += n.text; else if (n.isBlock) txt += ' '; });
      setWords(txt.trim().split(/\s+/).filter(Boolean).length);
    }
    /** Trang đang chứa con trỏ (cho thanh trạng thái "Trang 2/5"). */
    function updateCaretPage(ed: Editor) {
      const el = contentRef.current;
      if (!el) return;
      try {
        const z = zoomRef.current;
        const y = (ed.view.coordsAtPos(ed.state.selection.from).top - el.getBoundingClientRect().top) / z;
        setPage(viewRef.current === 'print' && bandsKey.current !== '[]'
          ? 1 + Math.max(0, Math.floor((y + layoutRef.current.margin.top * CM_PX) / (phRef.current + PAGE_GAP)))
          : 1 + breaksRef.current.filter((b) => b <= y + 1).length);
      } catch { /* vị trí ngoài tài liệu */ }
    }
    const layoutRef = useRef(layout); layoutRef.current = layout;
    const phRef = useRef(0);
    const zoomRef = useRef(zoom);
    zoomRef.current = zoom;

    // Khoảng cách sau mặc định của tài liệu đổi (mở file, đổi kiểu): tính lại khoảng cách trước thực của các đoạn (paraSpace.ts)
    useEffect(() => {
      if (editor && !editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(paraSpaceKey, true).setMeta('addToHistory', false));
    }, [editor, base.after]);

    // Chỉ nạp nội dung một lần lúc mở; sau khi Lưu, dữ liệu mới không được nạp lại vào trình soạn thảo
    const initial = useRef(data);
    useEffect(() => {
      const data = initial.current;
      if (!editor) return;
      // Tài liệu mới (không có tệp): mọi thay đổi đều tính
      if (!data) {
        editor.chain().setMeta('addToHistory', false).setContent(NEW_BODY, { emitUpdate: false }).run();
        openedDoc.current = true;
        return;
      }
      (async () => {
        const lay = await readLayout(data);
        setLayoutState(lay);
        const paper = PAPERS[lay.paper];
        const contentPx = ((lay.landscape ? paper.h : paper.w) - lay.margin.left - lay.margin.right) * CM_PX;
        let html: string;
        try {
          const r = await docxToHtml(data, contentPx);
          html = r.html;
          setBase(r.defaults);
          // Đầu / chân trang của file (kể cả chỉ có một đoạn trống) cao quá lề: Word đẩy phần thân lùi vào dưới nó.
          // Nới lề theo đúng mức đó để chữ bắt đầu cùng vị trí với bản gốc (lưu lại vẫn ra cùng bố cục)
          const grow = (k: 'header' | 'footer', mk: 'top' | 'bottom') => {
            const need = hfDist(lay, k) + r.hf[k] / CM_PX;
            return r.hf[k] > 0 && need > lay.margin[mk] + 0.005 ? Math.round(need * 1000) / 1000 : lay.margin[mk];
          };
          const top = grow('header', 'top'), bottom = grow('footer', 'bottom');
          if (top !== lay.margin.top || bottom !== lay.margin.bottom) setLayoutState({ ...lay, margin: { ...lay.margin, top, bottom } });
          if (r.comments.length) { commentsOf(editor).set(r.comments.map((c) => ({ ...c, replies: [] }))); setShowComments(true); }
        } catch (e) {
          // Dự phòng: bộ đọc đơn giản (mammoth) cho file docx bất thường
          console.warn('docxToHtml failed', e);
          const mammoth = (await import('mammoth')).default;
          html = (await mammoth.convertToHtml({ arrayBuffer: data.slice(0) }, { ignoreEmptyParagraphs: false })).value;
        }
        // Trình soạn thảo có thể đã bị huỷ (mở lại tài liệu khi đang đọc) thì bỏ qua
        if (editor.isDestroyed) return;
        // Không ghi vào lịch sử Hoàn tác: Ctrl+Z ngay sau khi mở không được xoá trắng tài liệu
        editor.chain().setMeta('addToHistory', false).setContent(html || '<p></p>', { emitUpdate: false, parseOptions: { preserveWhitespace: true } }).run(); countWords(editor);
        // Tài liệu có mục (tiêu đề / đoạn đánh dấu cấp đề cương): mở sẵn Ngăn Dẫn hướng để bấm tới từng mục
        if (outlineOf(editor).length) setNavPane(true);
      })()
        .catch((e) => { if (!editor.isDestroyed) editor.commands.setContent(`<p>${String(e)}</p>`); })
        .finally(() => {
          setLoading(false);
          // Chờ các plugin chỉnh tài liệu xong rồi ghi nhận bản "vừa mở"; từ đó mới tính là có thay đổi
          window.setTimeout(() => { if (!editor.isDestroyed && openedDoc.current === null) openedDoc.current = editor.state.doc; }, 600);
        });
    }, [editor]);

    // Kích thước trang trên màn hình (px)
    const paper = PAPERS[layout.paper];
    const pw = (layout.landscape ? paper.h : paper.w) * CM_PX;
    const ph = (layout.landscape ? paper.w : paper.h) * CM_PX;
    const m = layout.margin;
    const bodyH = ph - (m.top + m.bottom) * CM_PX;
    phRef.current = ph;

    // Ước lượng số trang theo chiều cao nội dung (bản in chính xác: Xem trước khi In)
    useEffect(() => {
      const el = contentRef.current;
      if (!el) return;
      const calc = () => {
        // Đi qua từng khối: tràn chiều cao vùng chữ hoặc gặp ngắt trang -> sang trang mới.
        // Bảng dài được cắt giữa các hàng (như Word). Toạ độ quy về 100% (không phụ thuộc Thu phóng).
        // Đang ẩn (vd mở menu Tệp): giữ kết quả cũ
        if (!el.offsetHeight || !el.getClientRects().length) return;
        const paged = viewRef.current === 'print' && !!editor && !editor.isDestroyed;
        // Đo khi đã ẩn các khoảng trống giữa trang (đồng bộ, không nháy)
        el.classList.add('pg-measure');
        // Ảnh nổi: đo lại khoảng đệm theo bố cục khi chưa có khoảng trống giữa trang
        if (editor && !editor.isDestroyed && el.contains(editor.view.dom)) syncWrap(editor.view, true);
        let marks: number[] = [], spots: GapSpot[] = [], bandsNew: Band[] = [];
        let ftops: { f: HTMLElement; top: number }[] = [];
        try {
          totalRef.current = el.offsetHeight;
          // Ghi lại kích thước khi chưa có khoảng trống: chỉ tính lại khi kích thước này đổi (xem onResize)
          measured.current = `${el.offsetWidth}x${el.offsetHeight}`;
          marks = paginate(el, bodyH, m.bottom * CM_PX);
          if (paged) {
            // Ô bảng căn giữa/căn dưới mà hàng bị cắt qua trang: canh lên trên rồi chia lại
            // (khoảng trống chèn ở ô bên cạnh làm hàng cao lên, chữ ô căn giữa trượt theo và tràn vào lề/khoảng giữa trang)
            for (let pass = 0; pass < 3; pass++) {
              const er = el.getBoundingClientRect(), sc = er.height / (el.offsetHeight || 1) || 1;
              // Đọc hết rồi mới đổi class (đọc xen kẽ ghi làm trình duyệt dàn trang lại cả tài liệu mỗi ô)
              const add: HTMLElement[] = [];
              let mi = 0;
              for (const c of Array.from(el.querySelectorAll('td, th')) as HTMLElement[]) {
                if (c.classList.contains('pg-vtop-m')) continue;
                const r = c.getBoundingClientRect(); const t0 = (r.top - er.top) / sc, t1 = (r.bottom - er.top) / sc;
                while (mi > 0 && marks[mi - 1] > t0 - 1) mi--;
                while (mi < marks.length && marks[mi] <= t0 + 1) mi++;
                if (!(mi < marks.length && marks[mi] < t1 - 1)) continue;
                if (getComputedStyle(c).verticalAlign === 'top') continue;
                add.push(c);
              }
              if (!add.length) break;
              add.forEach((c) => c.classList.add('pg-vtop-m'));
              marks = paginate(el, bodyH, m.bottom * CM_PX);
            }
            ftops = floatTops(el);
            ({ spots, bands: bandsNew } = gapSpots(editor!, el, marks));
            for (const c of Array.from(el.querySelectorAll('.pg-vtop-m')) as HTMLElement[]) {
              try {
                const $p = editor!.state.doc.resolve(editor!.view.posAtDOM(c, 0));
                for (let d = $p.depth; d > 0; d--) {
                  const n = $p.node(d);
                  if (n.type.name === 'tableCell' || n.type.name === 'tableHeader') { spots.push({ pos: $p.before(d), to: $p.after(d), h: 0, block: false, page: 0, vtop: true }); break; }
                }
              } catch { /* bỏ qua */ }
            }
          }
        } finally {
          el.querySelectorAll('.pg-vtop-m').forEach((c) => c.classList.remove('pg-vtop-m'));
          el.classList.remove('pg-measure');
        }
        const key = JSON.stringify(spots);
        breaksRef.current = marks;
        setBreaks(marks);
        setPages(marks.length + 1);
        if (viewDom(editor)) {
          if (key !== spotsKey.current) {
            spotsKey.current = key;
            editor!.view.dispatch(editor!.state.tr.setMeta(pageGapsKey, spots).setMeta('addToHistory', false));
          } else if (appliedSpots.current.length === spots.length) {
            // Cùng chỗ ngắt nhưng bố cục có thể đã đổi (ảnh/phông tải xong): căn chỉnh lại từ chiều cao đang dùng
            spots = appliedSpots.current;
          }
          // Đo lại sau khi chèn (hàng có chiều cao cố định, lề gộp...): chỉnh cho phần đầu trang mới nằm đúng mép vùng chữ
          for (let pass = 0; pass < 6 && spots.length; pass++) {
            shiftFloats(el, ftops, marks, ph + PAGE_GAP);
            const er = el.getBoundingClientRect(), sc = er.height / (el.offsetHeight || 1) || 1;
            let changed = false;
            // Sửa một chỗ sang trang làm mọi trang phía sau dịch theo: trừ phần đã sửa ở các trang trước
            // (không thì sai số dồn dần, trang sau thiếu/thừa một dòng, chữ lấn lề)
            let shift = 0, curPage = -1, pageShift = 0;
            const gis = new Map<string, HTMLElement>();
            el.querySelectorAll<HTMLElement>('[data-gi]').forEach((x) => { if (!gis.has(x.dataset.gi!)) gis.set(x.dataset.gi!, x); });
            const fixed = spots.map((g, gi) => {
              if (g.page !== curPage) { shift += pageShift; pageShift = 0; curPage = g.page; }
              const d = gis.get(String(gi)) ?? null;
              if (!d) return g;
              const a = g.cell ? (d.firstElementChild as HTMLElement | null)?.getBoundingClientRect().top ?? d.getBoundingClientRect().top + g.h
                : g.block ? (d.nextElementSibling as HTMLElement | null)?.getBoundingClientRect().top ?? d.getBoundingClientRect().bottom
                : d.getBoundingClientRect().bottom;
              const target = g.page * (ph + PAGE_GAP) + (g.cell ? g.pad ?? 0 : 0);
              const delta = target - ((a - er.top) / sc + shift);
              if (Math.abs(delta) < 0.5) return g;
              // Một khoảng trống không bao giờ cao quá một trang (chặn trường hợp khoảng trống không đẩy được nội dung)
              const h = Math.min(ph + PAGE_GAP, Math.max(0, g.h + delta));
              // Đã chạm giới hạn (0 hoặc một trang): không đổi được nữa, không tính là thay đổi (khỏi chèn lại vô ích)
              if (Math.abs(h - g.h) < 0.5) return g;
              changed = true;
              if (Math.abs(h - g.h) > Math.abs(pageShift)) pageShift = h - g.h;
              return { ...g, h };
            });
            if (!changed) break;
            spots = fixed;
            if (viewDom(editor)) editor!.view.dispatch(editor!.state.tr.setMeta(pageGapsKey, spots).setMeta('addToHistory', false));
          }
          appliedSpots.current = spots;
          if (paged) { for (let i = 0; i < 3 && shiftFloats(el, ftops, marks, ph + PAGE_GAP); i++) { /* lặp tới khi ổn định */ } }
          else el.querySelectorAll<HTMLElement>('.iw-fl, .iw-abs').forEach((f) => f.style.removeProperty('--pgs'));
          // Dải ngắt trang (che phần khoảng trống) bám theo khoảng trống THẬT trên trang, không theo vị trí tính trước:
          // bố cục lệch đi vài px (phông, ảnh, tỉ lệ màn hình...) thì dải tính trước có thể đè lên dòng cuối trang
          if (bandsNew.length && spots.length) {
            const er = el.getBoundingClientRect(), sc = er.height / (el.offsetHeight || 1) || 1;
            const pitch = ph + PAGE_GAP;
            const topOf = new Map<number, number>();
            el.querySelectorAll<HTMLElement>('[data-gi]').forEach((d) => {
              const g = spots[Number(d.dataset.gi)];
              if (!g || g.vtop) return;
              const y = (d.getBoundingClientRect().top - er.top) / sc;
              topOf.set(g.page, Math.min(topOf.get(g.page) ?? Infinity, y));
            });
            bandsNew = bandsNew.map((b) => {
              const pg = Math.round((b.top + b.h) / pitch), end = pg * pitch, y = topOf.get(pg);
              if (y == null || !isFinite(y) || y > end) return b;
              const top = Math.round(y * 10) / 10;
              return { ...b, top, h: end - top };
            });
            // Ảnh nổi ở lại cuối trang, lấn xuống lề dưới (như Word): tấm che bắt đầu từ dưới ảnh, không che mất ảnh
            const fr = Array.from(el.querySelectorAll<HTMLElement>('.iw-fl')).filter((f) => !f.closest('table'))
              .map((f) => { const r = f.getBoundingClientRect(); return [(r.top - er.top) / sc, (r.bottom - er.top) / sc]; });
            if (fr.length) bandsNew = bandsNew.map((b) => {
              const end = b.top + b.h, gray = Math.round(end / pitch) * pitch - PAGE_GAP - m.top * CM_PX;
              const low = Math.max(b.top, ...fr.filter(([t, bt]) => t < gray && bt > b.top && bt < end).map(([, bt]) => Math.min(bt, gray)));
              return low > b.top + 0.5 ? { ...b, top: Math.round(low * 10) / 10, h: end - low } : b;
            });
          }
        }
        const bk = JSON.stringify(bandsNew);
        if (bk !== bandsKey.current) { bandsKey.current = bk; setBands(bandsNew); }
        if (editor) updateCaretPage(editor);
      };
      // Tài liệu dài (hàng trăm trang): chia trang lại sau khi ngừng gõ một chút, không chạy sau từng phím
      let timer = 0;
      const run = () => { window.clearTimeout(timer); timer = 0; const t0 = performance.now(); calc(); calcCost.current = performance.now() - t0; };
      // Đang kéo chuột (kéo độ rộng cột, chiều cao hàng, ảnh...): chờ nhả chuột rồi mới chia trang lại
      let down = false;
      const cost = () => Math.max(calcCost.current, (editor?.state.doc.childCount ?? 0) > 400 ? 100 : 0);
      const changed = () => {
        el.classList.add('pg-measure');
        const now = `${el.offsetWidth}x${el.offsetHeight}`;
        el.classList.remove('pg-measure');
        return now !== measured.current;
      };
      /** Hẹn chia trang lại; check: chỉ chia lại nếu kích thước nội dung thật đã đổi */
      const later = (check: boolean) => {
        window.clearTimeout(timer);
        timer = window.setTimeout(function tick() {
          if (down) { timer = window.setTimeout(tick, 150); return; }
          timer = 0;
          if (!check) run();
          else if (changed() && !frozen() && loopGuard()) run();
        }, Math.min(1500, 250 + cost()));
      };
      // Chống vòng lặp: chia trang -> bố cục đổi -> lại chia trang... (bảng nhảy qua lại giữa hai trang).
      // Không có thao tác sửa mà kích thước nội dung cứ quay lại cỡ đã gặp (A -> B -> A -> B): dừng, giữ bố cục
      // hiện tại tới lần sửa sau. Ảnh/phông tải dần làm kích thước đổi một chiều, không bị tính là vòng lặp.
      let seen: string[] = [], repeats = 0, frozenW = -1;
      const loopGuard = () => {
        const prev = measured.current;
        if (seen.includes(prev)) repeats++;
        seen.push(prev); if (seen.length > 8) seen.shift();
        if (repeats >= 3) { frozenW = el.offsetWidth; return false; }
        return true;
      };
      const onUpdate = () => {
        seen = []; repeats = 0; frozenW = -1;
        if (cost() < 40 && !down) { run(); return; }
        later(false);
      };
      run();
      // Chèn khoảng trống giữa trang làm khung cao lên: KHÔNG tính lại vì việc đó (vòng lặp gây giật, chữ tràn lề).
      // Chỉ tính lại khi kích thước nội dung thật (đã ẩn khoảng trống) đổi: ảnh/phông tải xong, đổi bề rộng...
      /** Đang dừng vì vòng lặp (đổi bề rộng khung thì chia lại bình thường) */
      const frozen = () => frozenW >= 0 && el.offsetWidth === frozenW;
      const onResize = () => {
        if (!el.offsetHeight || timer || frozen()) return;
        // Tài liệu dài / đang kéo: đo sau (mỗi lần đo phải dàn trang lại cả tài liệu)
        if (cost() >= 40 || down) { later(true); return; }
        if (changed() && loopGuard()) run();
      };
      const onDown = () => { down = true; };
      const onUp = () => { down = false; };
      el.addEventListener('pointerdown', onDown, true);
      window.addEventListener('pointerup', onUp, true);
      window.addEventListener('pointercancel', onUp, true);
      window.addEventListener('blur', onUp);
      const ro = new ResizeObserver(onResize);
      ro.observe(el);
      // Nội dung thay đổi (gõ, Enter, dán...): tính lại
      editor?.on('update', onUpdate);
      return () => {
        ro.disconnect(); window.clearTimeout(timer); editor?.off('update', onUpdate);
        el.removeEventListener('pointerdown', onDown, true); window.removeEventListener('pointerup', onUp, true);
        window.removeEventListener('pointercancel', onUp, true); window.removeEventListener('blur', onUp);
      };
    }, [bodyH, ph, loading, editor, view]);

    /** Tính chỗ chèn khoảng trống cho từng chỗ sang trang (toạ độ 100%, trước khi chèn) */
    function gapSpots(ed: Editor, el: HTMLElement, marks: number[]) {
      const view = ed.view, root = view.dom as HTMLElement;
      const er = el.getBoundingClientRect();
      const sc = er.height / (el.offsetHeight || 1) || 1;
      const yOf = (r: DOMRect) => (r.top - er.top) / sc;
      const kids = (Array.from(root.children) as HTMLElement[]).filter((c) => !c.classList.contains('pg-gap') && !c.classList.contains('iw-fl') && !c.classList.contains('iw-abs') && c.getClientRects().length);
      // Đo vị trí các khối một lần (tài liệu hàng trăm trang: đo lại cho từng chỗ ngắt làm đơ khi gõ)
      const kt = kids.map((k) => { const r = k.getBoundingClientRect(); return [yOf(r), r.height / sc] as const; });
      /** Khối đầu tiên thoả điều kiện, tìm từ khối gần chỗ ngắt (các chỗ ngắt tăng dần) */
      let from = 0;
      const findKid = (ok: (t: number, h: number) => boolean) => { for (let j = from; j < kids.length; j++) if (ok(kt[j][0], kt[j][1])) return j; return -1; };
      // Vị trí trong tài liệu của khối cấp cao nhất / ô bảng ứng với phần tử DOM
      const blockPos = (dom: HTMLElement): number | null => {
        try {
          const $p = ed.state.doc.resolve(view.posAtDOM(dom, 0));
          return $p.depth >= 1 ? $p.before(1) : $p.pos;
        } catch { return null; }
      };
      const cellRange = (dom: HTMLElement): [number, number] | null => {
        try {
          const $p = ed.state.doc.resolve(view.posAtDOM(dom, 0));
          for (let d = $p.depth; d > 0; d--) {
            const n = $p.node(d);
            if (n.type.name === 'tableCell' || n.type.name === 'tableHeader') return [$p.before(d), $p.after(d)];
          }
        } catch { /* bỏ qua */ }
        return null;
      };
      const spots: GapSpot[] = [], bands: Band[] = [];
      let prev = 0, shift = 0;
      marks.forEach((y, i) => {
        const used = y - prev; prev = y;
        const H = Math.max(PAGE_GAP, ph - used + PAGE_GAP);
        const segs: Band['segs'] = [];
        const before = spots.length;
        // Ưu tiên khối bắt đầu đúng tại chỗ ngắt; không có thì khối đang bị cắt ngang
        // Bỏ qua các khối đã nằm hẳn phía trên chỗ ngắt
        while (from < kids.length && kt[from][0] + kt[from][1] < y - 2) from++;
        let ki = findKid((t) => Math.abs(t - y) < 1.5);
        if (ki < 0) ki = findKid((t, h) => t <= y + 1.5 && t + h > y + 1);
        // Chỗ ngắt nằm ở khoảng lề giữa hai khối (vd. ngay sau bảng): lấy khối kế tiếp
        let between = false;
        if (ki < 0) { ki = findKid((t) => t >= y - 1.5); between = ki > 0; }
        const kid = kids[ki];
        if (kid) {
          const kp = (Math.abs(kt[ki][0] - y) < 1.5 || between) && ki > 0 ? blockPos(kid) : null;
          if (kp != null) {
            // Giữa hai khối: bù phần lề (margin) bị gộp
            const mb = parseFloat(getComputedStyle(kids[ki - 1]).marginBottom) || 0, mt = parseFloat(getComputedStyle(kid).marginTop) || 0;
            spots.push({ pos: kp, h: Math.max(0, H - Math.min(mb, mt)), block: true, page: i + 1 });
          } else if (ki > 0 && kid.querySelector('table') && (() => {
            // Bảng có hàng đầu bắt đầu ngay chỗ ngắt (vd. Enter đẩy bảng sang trang sau): đẩy cả bảng xuống
            // bằng khoảng trống trước bảng, không chèn vào trong hàng đầu (viền trên bảng sẽ bị bỏ lại ở trang trước khi in)
            const tr0 = kid.querySelector('tr'); if (!tr0) return false;
            return Math.abs(yOf(tr0.getBoundingClientRect()) - y) < 4;
          })()) {
            const kp2 = blockPos(kid);
            if (kp2 != null) spots.push({ pos: kp2, h: Math.max(0, H + (y - kt[ki][0])), block: true, page: i + 1 });
          } else {
            const cells = Array.from(kid.querySelectorAll('td, th')) as HTMLElement[];
            for (const c of cells) {
              const r = c.getBoundingClientRect(); const t0 = yOf(r), t1 = t0 + r.height / sc;
              const spans = t0 < y - 1 && t1 > y + 1, starts = Math.abs(t0 - y) < 1.5;
              if (!spans && !starts) continue;
              if (starts) {
                // Hàng bắt đầu ở trang mới: đẩy cả ô xuống (thêm khoảng đệm trên), không cắt chữ
                const cr = cellRange(c);
                const pad = parseFloat(getComputedStyle(c).paddingTop) || 0;
                const fc = c.firstElementChild as HTMLElement | null;
                const off = fc ? (fc.getBoundingClientRect().top - r.top) / sc : pad;
                if (cr) spots.push({ pos: cr[0], to: cr[1], h: H + pad, pad: off, block: false, cell: true, page: i + 1 });
              } else {
                const p = posAtLine(view, c, er.top + y * sc);
                if (p != null) spots.push({ pos: p, h: H, block: false, page: i + 1 });
              }
              const cs = getComputedStyle(c);
              if ((parseFloat(cs.borderLeftWidth) || 0) > 0 && cs.borderLeftStyle !== 'none' || (parseFloat(cs.borderBottomWidth) || 0) > 0 && cs.borderBottomStyle !== 'none')
                segs.push({ x: (r.left - er.left) / sc, w: r.width / sc, solid: starts });
            }
            if (!cells.length) {
              const p = posAtLine(view, kid, er.top + y * sc);
              if (p != null) spots.push({ pos: p, h: H, block: false, page: i + 1 });
            }
          }
        }
        if (spots.length === before) return; // không chèn được: giữ vạch đánh dấu
        bands.push({ top: y + shift, h: H, segs });
        shift += H;
      });
      return { spots, bands };
    }

    useEffect(() => { onStatus({ page: Math.min(page, pages), pages, words }); }, [page, pages, words]);

    // Ctrl+F / Ctrl+H như Word (chỉ khi con trỏ đang trong tài liệu này)
    useEffect(() => {
      if (!editor) return;
      const onKey = (e: KeyboardEvent) => {
        if (!(e.ctrlKey || e.metaKey) || !editor.isFocused) return;
        const k = e.key.toLowerCase();
        if (k === 'f') { e.preventDefault(); setFindOpen('find'); }
        if (k === 'h') { e.preventDefault(); setFindOpen('replace'); }
        if (k === 'm' && e.altKey) { e.preventDefault(); reviewCtl.newComment(); }
        if (k === 'e' && e.shiftKey) { e.preventDefault(); reviewCtl.setTracking(!trackOf(editor).enabled); }
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }, [editor]);

    setReviewT(t);
    const reviewCtl: ReviewCtl = {
      tracking, markup, setMarkup, showComments, setShowComments,
      setTracking(v) { if (!editor) return; trackOf(editor).enabled = v; setTrackingState(v); flash(t(v ? 'Track Changes is on' : 'Track Changes is off')); },
      newComment() { setShowComments(true); setFocusCmt(addCommentNow()); },
    };
    function addCommentNow() {
      if (!editor) return '';
      const id = addComment(editor);
      if (!id) { flash(t('Place the cursor in a word or select text to comment on')); return ''; }
      return id;
    }
    const contentPx = pw - (m.left + m.right) * CM_PX;
    const buildDocx = async () => applyLayout(await htmlDocToDocx(editor!.getJSON(), base, contentPx, commentsOf(editor!).list), layout);

    /** Dựng các trang để In / Xem trước / PDF từ chính nội dung đang hiển thị. */
    const buildPages = (): PrintPages => {
      const el = contentRef.current!;
      const src = el.querySelector('.tiptap') as HTMLElement;
      const clone = src.cloneNode(true) as HTMLElement;
      clone.removeAttribute('contenteditable');
      clone.classList.remove('ProseMirror-focused');
      // Đoạn chỉ có ảnh nổi: giữ một dòng (như trên màn hình soạn thảo), không thì đoạn mất chiều cao, phần sau dồn lên
      clone.querySelectorAll('br.ProseMirror-trailingBreak').forEach((b) => {
        const p = b.parentElement;
        if (p && p.querySelector(':scope > .iw-fl, :scope > .iw-abs') && !Array.from(p.childNodes).some((c) => c !== b && (c.nodeType === 3 ? !!c.textContent : !(c as Element).matches('.iw-fl, .iw-abs, .iw-sp, .ProseMirror-separator')))) b.replaceWith('\u200b');
      });
      clone.querySelectorAll('.column-resize-handle, .pg-gap, .ProseMirror-gapcursor, .ProseMirror-separator, .ProseMirror-trailingBreak').forEach((n) => n.remove());
      clone.querySelectorAll('.gl-find').forEach((n) => n.classList.remove('gl-find', 'cur'));
      clone.querySelectorAll('.gl-cmt').forEach((n) => n.classList.remove('gl-cmt'));
      // In theo kiểu hiển thị đang chọn: Bản cuối (bỏ chữ đã xoá) / Bản gốc (bỏ chữ đã chèn)
      if (markup !== 'all') {
        clone.querySelectorAll(markup === 'final' ? 'del.gl-del' : 'ins.gl-ins').forEach((n) => n.remove());
        clone.querySelectorAll(markup === 'final' ? 'ins.gl-ins' : 'del.gl-del').forEach((n) => n.replaceWith(...n.childNodes));
      }
      clone.querySelectorAll('.selectedCell, .ProseMirror-selectednode').forEach((n) => n.classList.remove('selectedCell', 'ProseMirror-selectednode'));
      // Ảnh nổi: bỏ phần dời theo khoảng trống sang trang của màn hình soạn thảo (bản in chia trang lại từ đầu)
      clone.querySelectorAll<HTMLElement>('.iw-fl, .iw-abs').forEach((n) => n.style.removeProperty('--pgs'));
      // Khung ảnh là <div> nằm trong <p>: HTML không hợp lệ, trình duyệt tách đoạn khi đọc lại (ảnh rơi ra ngoài đoạn,
      // mất căn giữa / mất vị trí nổi) -> đổi sang <span>, giữ nguyên thuộc tính (giữ cả nút kéo cỡ đang ẩn: chia trang
      // nhận ra khối "chỉ có một ảnh" bằng img:only-child)
      clone.querySelectorAll<HTMLElement>('div[data-resize-container], [data-resize-container] div').forEach((d) => {
        const sp = document.createElement('span');
        for (const a of Array.from(d.attributes)) sp.setAttribute(a.name, a.value);
        sp.append(...Array.from(d.childNodes));
        d.replaceWith(sp);
      });
      const inner = clone.outerHTML;
      // Đo lại ở tỉ lệ 100% ngoài màn hình để chia trang in chính xác (không phụ thuộc Thu phóng)
      const vars0 = `--doc-font:'${base.font}','Times New Roman',serif;--doc-size:${base.size}pt;--doc-line:${base.line};--doc-after:${base.after}pt`;
      const meas = document.createElement('section');
      meas.className = 'gl-page';
      meas.style.cssText = `position:fixed;left:-100000px;top:0;width:${pw}px;height:auto;overflow:visible;${vars0}`;
      meas.innerHTML = `<div style="width:${contentPx}px">${inner}</div>`;
      document.body.appendChild(meas);
      const mroot = meas.firstElementChild as HTMLElement;
      const mr0 = mroot.getBoundingClientRect();
      const tblTops = (Array.from(mroot.querySelectorAll('table')) as HTMLElement[]).map((tb) => tb.getBoundingClientRect().top - mr0.top);
      // Ngắt trang ngay đầu bảng: cắt phía trên viền trên của bảng (viền nằm nhích lên trên hàng đầu),
      // nếu không viền trên sẽ bị in ở cuối trang trước còn trang sau thì mất viền
      const br = paginate(mroot, bodyH, m.bottom * CM_PX).map((y) => { const t = tblTops.find((t) => t <= y + 0.5 && t >= y - 4); return t != null ? Math.max(0, Math.floor(t) - 1) : y; });
      const total = mroot.offsetHeight || el.offsetHeight || totalRef.current;
      // Hàng bảng bị cắt giữa hai trang: kẻ viền dưới ở trang trước và viền trên ở trang sau (như Word)
      const mr = mroot.getBoundingClientRect();
      const cellsAll = Array.from(mroot.querySelectorAll('td, th')) as HTMLElement[];
      const cutLines = br.map((y) => {
        const segs: { x: number; w: number; bottom: string; top: string }[] = [];
        for (const td of cellsAll) {
          const r = td.getBoundingClientRect();
          const t0 = r.top - mr.top, t1 = r.bottom - mr.top;
          if (!(t0 < y - 1 && t1 > y + 1)) continue;
          const cs = getComputedStyle(td);
          const b = (side: 'Bottom' | 'Top') => {
            const w = parseFloat(cs.getPropertyValue(`border-${side.toLowerCase()}-width`)) || 0;
            const st = cs.getPropertyValue(`border-${side.toLowerCase()}-style`);
            return w > 0 && st !== 'none' && st !== 'hidden' ? `${w}px ${st} ${cs.getPropertyValue(`border-${side.toLowerCase()}-color`)}` : '';
          };
          // Ô không có viền dưới/trên thì lấy viền trái làm mẫu (bảng kẻ đều)
          const side = b('Bottom') || b('Top') || ((parseFloat(cs.borderLeftWidth) || 0) > 0 && cs.borderLeftStyle !== 'none' ? `${cs.borderLeftWidth} ${cs.borderLeftStyle} ${cs.borderLeftColor}` : '');
          if (side) segs.push({ x: r.left - mr.left, w: r.width, bottom: b('Bottom') || side, top: b('Top') || side });
        }
        return segs;
      });
      meas.remove();
      const starts = [0, ...br], ends = [...br, total];
      const n = starts.length;
      const hdTop = hfDist(layout, 'header') * CM_PX, ftBot = hfDist(layout, 'footer') * CM_PX;
      const escT = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
      const hfBlock = (k: 'header' | 'footer', i: number) => {
        const v = layout[k];
        const num = layout.pageNum.pos === k && !(i === 0 && layout.pageNum.skipFirst) ? `<div style="text-align:${layout.pageNum.align};font-size:${layout.pageNum.size ?? 11}pt">${escT(pageNumLabel(layout.pageNum.fmt, i + 1, n))}</div>` : '';
        const img = v.img ? `<div style="text-align:${v.img.align};line-height:0"><img src="${v.img.src}" style="width:${v.img.w}px;height:${v.img.h}px"></div>` : '';
        if (!v.text && !num && !img) return '';
        const pos = k === 'header' ? `top:${hdTop}px` : `bottom:${ftBot}px`;
        return `<div class="gl-hf" style="${pos};left:${m.left * CM_PX}px;right:${m.right * CM_PX}px">${img}${v.text ? `<div style="text-align:${v.align}">${escT(v.text)}</div>` : ''}${num}</div>`;
      };
      const vars = `--doc-font:'${base.font}','Times New Roman',serif;--doc-size:${base.size}pt;--doc-line:${base.line};--doc-after:${base.after}pt`;
      const html = starts.map((s0, i) => `<section class="gl-page" style="width:${pw}px;height:${ph}px;${vars}">${hfBlock('header', i)}`
        // Trang đầu / trang cuối: không cắt phần ảnh, hộp chữ nổi lấn lên lề trên / xuống lề dưới (như Word)
        + `<div class="gl-body" style="left:${m.left * CM_PX}px;top:${m.top * CM_PX}px;width:${contentPx}px;height:${Math.max(0, Math.ceil(ends[i] - s0))}px;clip-path:inset(${i === 0 ? -m.top * CM_PX : 0}px -3000px ${i === n - 1 ? -m.bottom * CM_PX : 0}px -3000px)">`
        + `<div style="margin-top:${-s0}px">${inner}</div>`
        + (i > 0 && layout.splitBorder !== false ? cutLines[i - 1].map((g) => `<div class="gl-cut" style="left:${g.x}px;width:${g.w}px;top:0;border-top:${g.top}"></div>`).join('') : '')
        + (i < n - 1 && layout.splitBorder !== false ? cutLines[i].map((g) => `<div class="gl-cut" style="left:${g.x}px;width:${g.w}px;top:${Math.ceil(ends[i] - s0)}px;transform:translateY(-100%);border-bottom:${g.bottom}"></div>`).join('') : '')
        + `</div>${hfBlock('footer', i)}</section>`).join('');
      return { html, w: pw, h: ph, count: n };
    };

    useImperativeHandle(ref, () => ({
      save: buildDocx,
      pages: buildPages,
      async pdf() { return pagesToPdf(buildPages()); },
      undo() { editor?.chain().focus().undo().run(); },
      redo() { editor?.chain().focus().redo().run(); },
      fit(md: FitMode) { fitRef.current(md); },
    }), [editor, layout, base, pw, ph, bodyH, markup]);

    const openHF = (k: 'header' | 'footer') => {
      setHfEdit(k);
      setTimeout(() => (k === 'header' ? headerRef : footerRef).current?.focus(), 0);
    };

    // Thu phóng kiểu Word: Một Trang / Độ rộng Trang / 2 Trang / 4 Trang
    const fitRef = useRef<(m: FitMode) => void>(() => {});
    const fit = (mode: FitMode) => {
      const c = canvasRef.current;
      if (!c) return;
      const n = typeof mode === 'number' ? mode : 1;
      if (n > 1 && view !== 'print') setView('print');
      if (multi === 1 && n > 1) { zoomBeforeMulti.current = zoom; pageBeforeMulti.current = page; }
      setMulti(n);
      const gap = MULTI_GAP;
      const z = mode === 'width' ? (c.clientWidth - 48) / pw
        : Math.min((c.clientHeight - 2 * gap) / ph, (c.clientWidth - gap * (n + 1) - 16) / (pw * n));
      setZoom(Math.max(0.1, Math.min(4, Math.floor(z * 100) / 100)));
    };

    fitRef.current = fit;
    // Nhiều trang: dựng các trang như bản in rồi xếp cạnh nhau (bấm vào một trang để sửa trang đó)
    const [mpages, setMpages] = useState<PrintPages | null>(null);
    useEffect(() => {
      if (multi <= 1 || loading || !editor) { setMpages(null); return; }
      try { setMpages(buildPages()); } catch (e) { console.warn('multi pages', e); setMulti(1); }
    }, [multi, loading, editor, layout, base]);
    // Bấm một trang ở chế độ nhiều trang: về 1 trang, cuộn tới và đặt con trỏ ở đầu trang đó
    const pendingPage = useRef<number | null>(null);
    const openPage = (i: number) => { pendingPage.current = i; setMulti(1); setZoom(zoomBeforeMulti.current); };
    useLayoutEffect(() => {
      const i = pendingPage.current;
      if (i == null || mpages || multi !== 1) return;
      pendingPage.current = null;
        const c = canvasRef.current, pg = c?.querySelector<HTMLElement>('.writer-page');
        if (!c || !pg || !editor) return;
        const z = zoomRef.current;
        const start = i === 0 ? 0 : breaksRef.current[i - 1] ?? 0;
        c.scrollTop += pg.getBoundingClientRect().top - c.getBoundingClientRect().top + (i === 0 ? 0 : view === 'print' ? i * (ph + PAGE_GAP) : m.top * CM_PX + start) * z - 60;
        // Đặt con trỏ vào khối đầu tiên của trang đó
        try {
          const root = contentRef.current!, top0 = root.getBoundingClientRect().top;
          const blocks = [...editor!.view.dom.children] as HTMLElement[];
          const b = blocks.find((el) => (el.getBoundingClientRect().bottom - top0) / z > start + 2) ?? blocks[0];
          const pos = editor!.view.posAtDOM(b, 0);
          editor!.chain().setTextSelection(pos).run();
          editor!.view.focus();
        } catch { /* bỏ qua */ }
    }, [mpages, multi, zoom]);
    const zoomBeforeMulti = useRef(1);
    const pageBeforeMulti = useRef(1);
    // Vào chế độ nhiều trang: cuộn tới hàng chứa trang đang soạn
    useEffect(() => {
      if (!mpages) return;
      requestAnimationFrame(() => {
        const c = canvasRef.current, el = c?.querySelectorAll<HTMLElement>('.mp-page')[pageBeforeMulti.current - 1];
        if (c && el) c.scrollTop += el.getBoundingClientRect().top - c.getBoundingClientRect().top - MULTI_GAP / 2;
      });
    }, [mpages]);

    // Ctrl + cuộn chuột: phóng to / thu nhỏ như Word (giữ nguyên điểm dưới con trỏ chuột)
    const anchor = useRef<{ x: number; y: number; cx: number; cy: number; r: number } | null>(null);
    useEffect(() => {
      const c = canvasRef.current;
      if (!c) return;
      const onWheel = (e: WheelEvent) => {
        if (!(e.ctrlKey || e.metaKey)) return;
        e.preventDefault();
        const z = zoomRef.current;
        const nz = wheelZoom(z, e.deltaY, e.deltaMode);
        if (nz === z) return;
        const rc = c.getBoundingClientRect();
        const cx = e.clientX - rc.left, cy = e.clientY - rc.top;
        const prev = anchor.current;
        anchor.current = prev ? { ...prev, r: prev.r * nz / z } : { x: c.scrollLeft + cx, y: c.scrollTop + cy, cx, cy, r: nz / z };
        zoomRef.current = nz;
        setZoom(nz);
      };
      c.addEventListener('wheel', onWheel, { passive: false });
      return () => c.removeEventListener('wheel', onWheel);
    }, [editor, loading]);
    useLayoutEffect(() => {
      const a = anchor.current, c = canvasRef.current;
      anchor.current = null;
      if (!a || !c) return;
      c.scrollLeft = a.x * a.r - a.cx;
      c.scrollTop = a.y * a.r - a.cy;
    }, [zoom]);

    // Chế độ Đọc: khóa sửa, phóng to vừa màn hình; Esc để thoát
    const zoomBeforeRead = useRef(1);
    useEffect(() => {
      if (!editor) return;
      editor.setEditable(view !== 'read');
      if (view === 'read') {
        zoomBeforeRead.current = zoom;
        const c = canvasRef.current;
        if (c) setZoom(Math.max(0.6, Math.min(1.6, Math.round(((c.clientWidth - 80) / pw) * 10) / 10)));
        const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setView('print'); };
        window.addEventListener('keydown', k);
        return () => { window.removeEventListener('keydown', k); setZoom(zoomBeforeRead.current); };
      }
    }, [view, editor]);

    // Đầu/chân trang cao hơn chỗ dành cho nó (vd chèn logo): tự nới lề trên/dưới như Word
    useLayoutEffect(() => {
      const page = canvasRef.current?.querySelector('.writer-page');
      if (!page) return;
      const fix: Partial<Record<'top' | 'bottom', number>> = {};
      for (const k of ['header', 'footer'] as const) {
        const el = page.querySelector(`.hf-${k}`) as HTMLElement | null;
        if (!el || el.classList.contains('hf-empty')) continue;
        const need = hfDist(layout, k) + el.offsetHeight / CM_PX + 0.2;
        const mk = k === 'header' ? 'top' : 'bottom';
        if (need > layout.margin[mk] + 0.01) fix[mk] = Math.ceil(need * 10) / 10;
      }
      if (fix.top || fix.bottom) setLayoutState((l) => { const n = structuredClone(l); Object.assign(n.margin, fix); return n; });
    });

    const numLabel = (n: number) => pageNumLabel(layout.pageNum.fmt, n, pages);
    // Bố cục In: các trang tách rời như Word
    const paged = view === 'print';
    const ghost = (k: 'header' | 'footer', p: number) => {
      const v = layout[k];
      const showNum = layout.pageNum.pos === k && !(p === 1 && layout.pageNum.skipFirst);
      if (!v.text && !v.img && !showNum) return null;
      const d = hfDist(layout, k) * CM_PX, pageTop = (p - 1) * (ph + PAGE_GAP);
      return (
        <div key={k + p} className="hf hf-ghost" onDoubleClick={() => openHF(k)}
          style={{ left: m.left * CM_PX, right: m.right * CM_PX, ...(k === 'header' ? { top: pageTop + d } : { top: pageTop + ph - d, transform: 'translateY(-100%)' }) }}>
          {(() => {
            const im = v.img, w = im?.wrap ?? 'inline';
            const imgEl = im && <img src={im.src} alt="" className={isFree(w) ? `hf-img free ${w}` : undefined} style={{ width: im.w, height: im.h, ...(isFree(w) ? { left: im.x ?? 0, top: im.y ?? 0 } : {}) }} />;
            const rest = <>{v.text && <div style={{ textAlign: v.align, whiteSpace: 'pre-wrap' }}>{v.text}</div>}
              {showNum && <div className="hf-num" style={{ textAlign: layout.pageNum.align, fontSize: `${layout.pageNum.size ?? 11}pt` }}>{numLabel(p)}</div>}</>;
            if (im && isFloat(w)) return <div className={`hf-sq ${im.align === 'right' ? 'right' : ''}`}>{imgEl}<div className="hf-sqtext">{rest}</div></div>;
            return <>{im && (isFree(w) ? imgEl : <div className="hf-imgrow" style={{ textAlign: im.align }}>{imgEl}</div>)}{rest}</>;
          })()}
        </div>
      );
    };
    const splitOn = layout.splitBorder !== false;
    const toggleSplit = () => { setLayout((l) => { l.splitBorder = l.splitBorder === false; return l; }); flash(t(splitOn ? 'Borders at page breaks will not be printed' : 'Borders at page breaks will be printed')); };

    // Lớp vẽ theo từng trang (nền trang, thước dọc, đầu/chân trang lặp lại, viền ô bị cắt): tài liệu hàng trăm trang
    // có hàng chục nghìn phần tử -> chỉ dựng lại khi số trang/bố cục đổi, không dựng lại sau từng phím gõ
    const sheetLayer = useMemo(() => <>
      {paged && Array.from({ length: pages }, (_, i) => <div key={'s' + i} className="pg-sheet" style={{ top: i * (ph + PAGE_GAP), height: ph }} />)}
      {showRuler && view === 'print' && Array.from({ length: paged ? pages : 1 }, (_, i) => (
        <VRuler key={'r' + i} top={i * (ph + PAGE_GAP)} ph={ph} m={m} onMargin={(k, v) => setLayout((l) => { l.margin[k] = v; return l; })} />
      ))}
    </>, [paged, pages, ph, layout, showRuler, view]);
    const pageLayer = useMemo(() => <>
      {/* Che phần khoảng trống giữa hai trang trên cột chữ (lề dưới trắng, dải xám, lề trên trắng): từng tấm riêng cho
          mỗi chỗ ngắt. Không dùng một mặt nạ gradient cho cả tài liệu: tài liệu hàng trăm trang cao gần triệu px,
          trình duyệt vẽ gradient lệch vài px và cắt mất nửa dòng cuối trang. */}
      {paged && bands.map((b, i) => {
        const top = m.top * CM_PX + b.top, pg = Math.round((b.top + b.h) / (ph + PAGE_GAP));
        const s0 = Math.max(0, pg * (ph + PAGE_GAP) - PAGE_GAP - top), s1 = Math.max(0, pg * (ph + PAGE_GAP) - top);
        return <div key={'c' + i} className="pg-cover" style={{ left: 0, right: 0, top, height: b.h,
          background: `linear-gradient(#fff 0 ${s0}px, var(--canvas) ${s0}px ${s1}px, #fff ${s1}px)` }} />;
      })}
      {/* Đầu/chân trang lặp lại ở các trang giữa */}
      {paged && Array.from({ length: Math.max(0, pages - 1) }, (_, i) => [ghost('footer', i + 1), ghost('header', i + 2)])}
      {/* Ô bảng bị cắt ở chỗ sang trang: viền nét đứt, bấm để chọn in / không in */}
      {paged && bands.flatMap((b, i) => b.segs.flatMap((g, j) => [
        ...(g.solid ? [] : [<div key={`a${i}-${j}`} className={`pg-cut ${splitOn ? 'on' : ''}`} onClick={toggleSplit}
          title={t(splitOn ? 'Border at page break: printed. Click to hide.' : 'Border at page break: not printed. Click to print.')}
          style={{ left: m.left * CM_PX + g.x, width: g.w, top: m.top * CM_PX + b.top - 1 }} />]),
        <div key={`b${i}-${j}`} className={`pg-cut ${splitOn || g.solid ? 'on' : ''} ${g.solid ? 'solid' : ''}`} onClick={g.solid ? undefined : toggleSplit}
          title={g.solid ? undefined : t(splitOn ? 'Border at page break: printed. Click to hide.' : 'Border at page break: not printed. Click to print.')}
          style={{ left: m.left * CM_PX + g.x, width: g.w, top: m.top * CM_PX + b.top + b.h }} />,
      ]))}
    </>, [paged, pages, ph, layout, bands]);

    if (!editor) return null;
    const hf = (k: 'header' | 'footer') => {
      const v = layout[k];
      const showNum = layout.pageNum.pos === k && !(layout.pageNum.skipFirst && (k === 'header' || pages <= 1));
      const active = hfEdit === k || !!v.text || !!v.img || showNum;
      const dist = hfDist(layout, k) * CM_PX;
      const style = k === 'header'
        ? { top: dist, left: m.left * CM_PX, right: m.right * CM_PX }
        : { bottom: dist, left: m.left * CM_PX, right: m.right * CM_PX };
      const onFiles = (files: FileList | File[] | null | undefined) => {
        const f = Array.from(files ?? []).find((x) => x.type.startsWith('image/'));
        if (!f) return false;
        hfImage(f, contentPx).then((img) => setLayout((l) => { l[k].img = img; return l; }), (e) => flash(String(e)));
        setHfEdit(k);
        return true;
      };
      const img = v.img;
      return (
        <div className={`hf hf-${k} ${hfEdit === k ? 'editing' : ''} ${active ? '' : 'hf-empty'}`} style={style} data-hf={k}
          onDoubleClick={() => openHF(k)}
          onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.stopPropagation(); e.currentTarget.classList.add('hf-drop'); } }}
          onDragLeave={(e) => e.currentTarget.classList.remove('hf-drop')}
          onDrop={(e) => { e.currentTarget.classList.remove('hf-drop'); if (onFiles(e.dataTransfer.files)) { e.preventDefault(); e.stopPropagation(); } }}
          onPaste={(e) => { if (onFiles(e.clipboardData.files)) e.preventDefault(); }}>
          {hfEdit === k && <div className="hf-tag">{t(k === 'header' ? 'Header' : 'Footer')} · {t('Drop a picture here')} · {t('Esc to close')}</div>}
          {(() => {
            const editing = hfEdit === k;
            const w = img?.wrap ?? 'inline';
            const imgEl = img && (
              <span className={`hf-img ${isFree(w) ? `free ${w}` : ''}`} style={{ width: img.w, height: img.h, ...(isFree(w) ? { left: img.x ?? 0, top: img.y ?? 0 } : {}) }}
                onMouseDown={editing && isFree(w) ? (e) => {
                  if ((e.target as HTMLElement).closest('.hf-img-x, .hf-img-rs')) return;
                  e.preventDefault(); e.stopPropagation();
                  const x0 = e.clientX, y0 = e.clientY, ox = img.x ?? 0, oy = img.y ?? 0;
                  const mv = (ev: MouseEvent) => setLayoutState((l) => { const n = structuredClone(l); const im = n[k].img; if (im) { im.x = Math.round(ox + (ev.clientX - x0) / zoom); im.y = Math.round(oy + (ev.clientY - y0) / zoom); } return n; });
                  const up = () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); onDirty(); };
                  window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up);
                } : undefined}>
                <img src={img.src} alt="" draggable={false} style={{ width: img.w, height: img.h }} />
                {editing && <>
                  <button className="hf-img-x" title={t('Remove Picture')} onMouseDown={(e) => e.preventDefault()} onClick={() => setLayout((l) => { delete l[k].img; return l; })}>×</button>
                  <span className="hf-img-rs" title={t('Drag to resize')} onMouseDown={(e) => {
                    e.preventDefault(); e.stopPropagation();
                    const x0 = e.clientX, w0 = img.w, ratio = img.h / img.w;
                    const mv = (ev: MouseEvent) => {
                      const w = Math.max(16, Math.min(contentPx, Math.round(w0 + (ev.clientX - x0) / zoom)));
                      setLayoutState((l) => { const n = structuredClone(l); if (n[k].img) { n[k].img!.w = w; n[k].img!.h = Math.round(w * ratio); } return n; });
                    };
                    const up = () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); onDirty(); };
                    window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up);
                  }} />
                </>}
              </span>
            );
            const textEl = (hfEdit === k || v.text) ? (
              <textarea ref={k === 'header' ? headerRef : footerRef} rows={Math.max(1, v.text.split('\n').length)} value={v.text}
                readOnly={hfEdit !== k} placeholder={t(k === 'header' ? 'Type header…' : 'Type footer…')}
                style={{ textAlign: v.align }}
                onChange={(e) => setLayout((l) => { l[k].text = e.target.value; return l; })}
                onKeyDown={(e) => { if (e.key === 'Escape') { setHfEdit(''); editor.commands.focus(); } }}
                onBlur={(e) => { if (!(e.relatedTarget as HTMLElement | null)?.closest?.(`[data-hf="${k}"]`)) setHfEdit(''); }} />
            ) : !showNum && !img && <div className="hf-hint">{t(k === 'header' ? 'Double-click to add a header' : 'Double-click to add a footer')}</div>;
            const numEl = showNum && <div className="hf-num" style={{ textAlign: layout.pageNum.align, fontSize: `${layout.pageNum.size ?? 11}pt` }}>{numLabel(k === 'header' ? 1 : Math.max(1, pages))}</div>;
            if (img && isFloat(w)) return <div className={`hf-sq ${img.align === 'right' ? 'right' : ''}`}>{imgEl}<div className="hf-sqtext">{textEl}{numEl}</div></div>;
            return <>
              {img && (isFree(w) ? imgEl : <div className="hf-imgrow" style={{ textAlign: img.align }}>{imgEl}</div>)}
              {textEl}{numEl}
            </>;
          })()}
          {hfEdit === k && img && <HfImgLayout k={k} img={img} contentPx={contentPx} setImg={(f) => setLayout((l) => { if (l[k].img) l[k].img = f(l[k].img!); return l; })} />}
          {/* Kéo mép khung để chỉnh độ cao vùng đầu/chân trang (= lề trên/dưới của nội dung) */}
          {active && <span className={`hf-edge hf-edge-${k}`} style={k === 'header' ? { top: m.top * CM_PX - dist } : { bottom: m.bottom * CM_PX - dist }} title={t('Drag to change the header/footer area height')} onMouseDown={(e) => {
            e.preventDefault(); e.stopPropagation();
            const y0 = e.clientY, mk = k === 'header' ? 'top' : 'bottom', v0 = m[mk];
            const cover = dragCover('row-resize');
            const mv = (ev: MouseEvent) => {
              const d = ((ev.clientY - y0) / zoom / CM_PX) * (k === 'header' ? 1 : -1);
              const nv = Math.max(0.5, Math.min(10, Math.round((v0 + d) * 10) / 10));
              setLayoutState((l) => { const n = structuredClone(l); n.margin[mk] = nv; return n; });
            };
            const up = () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); cover.remove(); onDirty(); };
            window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up);
          }} />}
        </div>
      );
    };

    return (
      <div className={`writer view-${view} markup-${markup}`}>
        <WriterRibbon editor={editor} tab={ribbonTab} base={base} layout={layout} setLayout={setLayout} openHF={openHF} flash={flash}
          openFind={setFindOpen} zoom={zoom} setZoom={setZoom} fit={fit} multi={multi} showMarkers={showMarkers} setShowMarkers={setShowMarkers}
          viewCtl={{ view, setView, showRuler, setShowRuler, navPane, setNavPane }} reviewCtl={reviewCtl} />
        {view === 'read' && (
          <div className="read-bar">
            <b>{t('Read Mode')}</b><span className="muted">{t('The document cannot be edited in this view.')}</span>
            <span className="spacer" />
            <button className="btn" onClick={() => setNavPane(!navPane)}>{t('Navigation Pane')}</button>
            <button className="btn" onClick={() => setZoom(Math.max(0.5, Math.round((zoom - 0.1) * 10) / 10))}>A−</button>
            <button className="btn" onClick={() => setZoom(Math.min(3, Math.round((zoom + 0.1) * 10) / 10))}>A+</button>
            <button className="btn primary" onClick={() => setView('print')}>{t('Close Read Mode')} (Esc)</button>
          </div>
        )}
        <div className="writer-main">
        {navPane && <NavPane editor={editor} onClose={() => setNavPane(false)} />}
        {editor && view === 'print' && !loading && <BlockMenu editor={editor} navPane={navPane} setNavPane={setNavPane} />}
        <div className="writer-canvas" ref={canvasRef}>
          {loading && <div className="loading">{t('Opening document…')}</div>}
          {showRuler && view === 'print' && !loading && !mpages && <HRuler editor={editor} pw={pw} zoom={zoom} m={m} onMargin={(k, v) => setLayout((l) => { l.margin[k] = v; return l; })} />}
          {mpages && (
            <div className="multi-pages" style={{ ['--n' as string]: multi, gap: MULTI_GAP, padding: MULTI_GAP / 2 }}>
              {splitPages(mpages).map((html, i) => (
                <div key={i} className="mp-page" title={t('Click to edit page {n}', { n: i + 1 })} onClick={() => openPage(i)}
                  style={{ width: mpages.w * zoom, height: mpages.h * zoom }}>
                  <div style={{ width: mpages.w, height: mpages.h, transform: `scale(${zoom})`, transformOrigin: '0 0' }} dangerouslySetInnerHTML={{ __html: html }} />
                  <span className="mp-num">{i + 1}</span>
                </div>
              ))}
            </div>
          )}
          <div className={`writer-page ${paged ? 'paged' : ''}`} style={{
            display: loading || mpages ? 'none' : undefined, width: pw, minHeight: paged ? pages * ph + (pages - 1) * PAGE_GAP : ph, ['--z' as string]: zoom,
            ['--doc-font' as string]: `'${base.font}', 'Times New Roman', serif`, ['--doc-size' as string]: `${base.size}pt`,
            ['--doc-line' as string]: base.line, ['--doc-after' as string]: `${base.after}pt`,
            padding: `${m.top * CM_PX}px ${m.right * CM_PX}px ${m.bottom * CM_PX}px ${m.left * CM_PX}px`,
          }}>
            {sheetLayer}
            {view !== 'web' && view !== 'draft' && hf('header')}
            <div ref={contentRef} className="pg-content"><EditorContent editor={editor} /></div>
            {pageLayer}
            {/* Vạch ước lượng chỗ sang trang mới */}
            {showMarkers && !paged && breaks.map((y, i) => (
              <div key={i} className="page-marker" style={{ top: m.top * CM_PX + y }}>
                <span>{t('Page {n}', { n: i + 2 })}</span>
              </div>
            ))}
            {view !== 'web' && view !== 'draft' && hf('footer')}
          </div>
        </div>
        {showComments && editor && <CommentsPane editor={editor} focusId={focusCmt} onFocused={() => setFocusCmt('')} onClose={() => setShowComments(false)} />}
        {aiOpen && <Suspense fallback={<aside className="ai-panel"><div className="loading">{t('Loading…')}</div></aside>}>
          <AiPanel editor={editor} page={{ get: () => layoutRef.current, set: (fn) => { const n = fn(structuredClone(layoutRef.current)); layoutRef.current = n; setLayoutState(n); onDirty(); }, contentPx }} onClose={() => onAiClose?.()} onOpenSettings={() => onAiSettings?.()} />
        </Suspense>}
        {findOpen && <FindReplace editor={editor} mode={findOpen} setMode={setFindOpen} />}
        </div>
        {editor && <BodyImageLayout editor={editor} />}
        {editor && <TableContextMenu editor={editor} flash={flash} base={base} />}
      </div>
    );
  });

/* ---------- Biểu tượng Ribbon (tự vẽ theo phong cách Office 2010) ---------- */
const IC: Record<string, ReactNode> = {
  paste: <><rect x="6" y="5" width="16" height="22" rx="1.5" fill="#c8a15a" stroke="#8a6a2f" /><rect x="10" y="3" width="8" height="5" rx="1" fill="#e9e9e9" stroke="#777" /><rect x="13" y="12" width="15" height="17" fill="#fff" stroke="#6d87b0" /><path d="M16 17h9M16 20h9M16 23h6" stroke="#6d87b0" /></>,
  table: <><rect x="4" y="6" width="24" height="20" fill="#fff" stroke="#5b7fb5" /><rect x="4" y="6" width="24" height="5" fill="#9cb7e0" stroke="#5b7fb5" /><path d="M12 6v20M20 6v20M4 16h24M4 21h24" stroke="#5b7fb5" /></>,
  picture: <><rect x="4" y="6" width="24" height="20" fill="#e8f1fb" stroke="#5b7fb5" /><circle cx="11" cy="12" r="2.5" fill="#f2c14e" /><path d="M5 25l8-8 5 5 4-4 6 7z" fill="#5aa05a" /></>,
  pagebreak: <><path d="M7 3h18v10H7z" fill="#fff" stroke="#777" /><path d="M7 19h18v10H7z" fill="#fff" stroke="#777" /><path d="M3 16h26" stroke="#3a6fc4" strokeDasharray="3 2" /></>,
  blankpage: <><path d="M8 3h12l5 5v21H8z" fill="#fff" stroke="#777" /><path d="M20 3v5h5" fill="none" stroke="#777" /></>,
  header: <><path d="M7 3h18v26H7z" fill="#fff" stroke="#777" /><rect x="9" y="5" width="14" height="5" fill="#9cb7e0" /><path d="M10 14h12M10 17h12M10 20h9" stroke="#bbb" /></>,
  footer: <><path d="M7 3h18v26H7z" fill="#fff" stroke="#777" /><rect x="9" y="22" width="14" height="5" fill="#9cb7e0" /><path d="M10 7h12M10 10h12M10 13h9" stroke="#bbb" /></>,
  pagenum: <><path d="M7 3h18v26H7z" fill="#fff" stroke="#777" /><text x="16" y="24" textAnchor="middle" fontSize="9" fontWeight="700" fill="#3a6fc4">#</text><path d="M10 8h12M10 11h12" stroke="#bbb" /></>,
  margins: <><path d="M7 3h18v26H7z" fill="#fff" stroke="#777" /><path d="M7 7h18M7 25h18M11 3v26M21 3v26" stroke="#3a6fc4" strokeDasharray="2 1.5" /></>,
  portrait: <><path d="M9 3h14v26H9z" fill="#fff" stroke="#777" /><path d="M12 8h8M12 11h8M12 14h6" stroke="#bbb" /></>,
  landscape: <><path d="M3 9h26v14H3z" fill="#fff" stroke="#777" /><path d="M6 13h14M6 16h14M6 19h10" stroke="#bbb" /></>,
  orientation: <><path d="M5 3h12v18H5z" fill="#fff" stroke="#777" /><path d="M11 15h18v12H11z" fill="#fff" stroke="#3a6fc4" /></>,
  size: <><path d="M8 3h16v26H8z" fill="#fff" stroke="#777" /><path d="M4 5v22M2 7l2-2 2 2M2 25l2 2 2-2" stroke="#3a6fc4" fill="none" /></>,
  breaks: <><path d="M7 3h18v11H7zM7 18h18v11H7z" fill="#fff" stroke="#777" /><path d="M4 16h24" stroke="#c0504d" strokeDasharray="2 2" /></>,
  symbol: <text x="16" y="24" textAnchor="middle" fontSize="22" fill="#3a6fc4">Ω</text>,
  line: <path d="M3 16h26" stroke="#555" strokeWidth="2" />,
  printlayout: <><path d="M7 3h18v26H7z" fill="#fff" stroke="#777" /><path d="M10 7h12M10 10h12M10 13h12M10 16h8" stroke="#3a6fc4" /></>,
  zoom: <><circle cx="14" cy="14" r="8" fill="#e8f1fb" stroke="#3a6fc4" strokeWidth="2" /><path d="M20 20l7 7" stroke="#3a6fc4" strokeWidth="3" /></>,
  onepage: <><path d="M10 4h12v24H10z" fill="#fff" stroke="#777" /><path d="M12 8h8M12 11h8" stroke="#bbb" /></>,
  pagewidth: <><path d="M4 6h24v22H4z" fill="#fff" stroke="#777" /><path d="M1 16h6M25 16h6M3 14l-2 2 2 2M29 14l2 2-2 2" stroke="#3a6fc4" fill="none" /></>,
  twopages: <><path d="M3 6h12v20H3zM17 6h12v20H17z" fill="#fff" stroke="#777" /><path d="M5 10h8M5 13h8M19 10h8M19 13h8" stroke="#3a6fc4" /></>,
  fourpages: <><path d="M2 8h6v16H2zM9.3 8h6v16h-6zM16.6 8h6v16h-6zM24 8h6v16h-6z" fill="#fff" stroke="#777" /><path d="M3 11h4M10.3 11h4M17.6 11h4M25 11h4" stroke="#3a6fc4" /></>,
  hundred: <text x="16" y="21" textAnchor="middle" fontSize="11" fontWeight="700" fill="#3a6fc4">100</text>,
  find: <><circle cx="13" cy="13" r="6" fill="none" stroke="#3a6fc4" strokeWidth="2" /><path d="M17.5 17.5l6 6" stroke="#3a6fc4" strokeWidth="2.5" /></>,
  replace: <><path d="M6 10h14l-3-3M26 22H12l3 3" stroke="#3a6fc4" strokeWidth="2" fill="none" /><circle cx="7" cy="23" r="3" fill="none" stroke="#c0504d" strokeWidth="1.6" /><circle cx="25" cy="9" r="3" fill="none" stroke="#555" strokeWidth="1.6" /></>,
  select: <path d="M9 4v22l6-6 4 8 3-1.5-4-8h8z" fill="#fff" stroke="#333" />,
  cut: <><circle cx="10" cy="24" r="3.5" fill="none" stroke="#555" strokeWidth="1.6" /><circle cx="22" cy="24" r="3.5" fill="none" stroke="#555" strokeWidth="1.6" /><path d="M12 21L22 5M20 21L10 5" stroke="#555" strokeWidth="1.6" /></>,
  copy: <><rect x="5" y="4" width="14" height="18" fill="#fff" stroke="#6d87b0" /><rect x="12" y="10" width="14" height="18" fill="#fff" stroke="#6d87b0" /></>,
  painter: <><rect x="6" y="4" width="18" height="8" rx="1" fill="#f2c14e" stroke="#9a7a20" /><path d="M24 8h3v7H15v4" stroke="#555" fill="none" /><rect x="13" y="19" width="4" height="10" fill="#8a6a2f" /></>,
  bullets: <><circle cx="7" cy="9" r="2" fill="#333" /><circle cx="7" cy="16" r="2" fill="#333" /><circle cx="7" cy="23" r="2" fill="#333" /><path d="M12 9h16M12 16h16M12 23h16" stroke="#333" strokeWidth="1.6" /></>,
  numbering: <><text x="3" y="12" fontSize="8" fill="#333">1</text><text x="3" y="19" fontSize="8" fill="#333">2</text><text x="3" y="26" fontSize="8" fill="#333">3</text><path d="M12 9h16M12 16h16M12 23h16" stroke="#333" strokeWidth="1.6" /></>,
  outdent: <><path d="M14 8h14M14 13h14M14 18h14M4 24h24" stroke="#333" strokeWidth="1.6" /><path d="M10 10l-5 3 5 3z" fill="#3a6fc4" /></>,
  indent: <><path d="M14 8h14M14 13h14M14 18h14M4 24h24" stroke="#333" strokeWidth="1.6" /><path d="M4 10l5 3-5 3z" fill="#3a6fc4" /></>,
  spacing: <><path d="M14 8h14M14 14h14M14 20h14M14 26h14" stroke="#333" strokeWidth="1.6" /><path d="M7 5v22M4 8l3-3 3 3M4 24l3 3 3-3" stroke="#3a6fc4" fill="none" strokeWidth="1.5" /></>,
  quote: <text x="16" y="26" textAnchor="middle" fontSize="26" fill="#555">❝</text>,
  clear: <><text x="4" y="22" fontSize="17" fontFamily="serif" fill="#333">A</text><path d="M17 24l7-8 5 4-6 7h-5z" fill="#f4b6c2" stroke="#c0504d" /></>,
  grow: <><text x="2" y="24" fontSize="19" fontFamily="serif" fill="#333">A</text><path d="M21 12l4-5 4 5z" fill="#3a6fc4" /></>,
  shrink: <><text x="4" y="24" fontSize="15" fontFamily="serif" fill="#333">A</text><path d="M20 7l4 5 4-5z" fill="#3a6fc4" /></>,
  insAbove: <><rect x="4" y="14" width="24" height="14" fill="#fff" stroke="#5b7fb5" /><path d="M4 21h24M12 14v14M20 14v14" stroke="#5b7fb5" /><rect x="4" y="4" width="24" height="7" fill="#9cb7e0" stroke="#5b7fb5" /></>,
  insBelow: <><rect x="4" y="4" width="24" height="14" fill="#fff" stroke="#5b7fb5" /><path d="M4 11h24M12 4v14M20 4v14" stroke="#5b7fb5" /><rect x="4" y="21" width="24" height="7" fill="#9cb7e0" stroke="#5b7fb5" /></>,
  insLeft: <><rect x="14" y="4" width="14" height="24" fill="#fff" stroke="#5b7fb5" /><path d="M21 4v24M14 12h14M14 20h14" stroke="#5b7fb5" /><rect x="4" y="4" width="7" height="24" fill="#9cb7e0" stroke="#5b7fb5" /></>,
  insRight: <><rect x="4" y="4" width="14" height="24" fill="#fff" stroke="#5b7fb5" /><path d="M11 4v24M4 12h14M4 20h14" stroke="#5b7fb5" /><rect x="21" y="4" width="7" height="24" fill="#9cb7e0" stroke="#5b7fb5" /></>,
  delete: <><rect x="4" y="6" width="20" height="20" fill="#fff" stroke="#5b7fb5" /><path d="M4 13h20M4 19h20M11 6v20M17 6v20" stroke="#5b7fb5" /><path d="M20 18l9 9M29 18l-9 9" stroke="#c0504d" strokeWidth="2.5" /></>,
  merge: <><rect x="4" y="8" width="24" height="16" fill="#fff" stroke="#5b7fb5" /><path d="M8 16h16M11 13l-3 3 3 3M21 13l3 3-3 3" stroke="#3a6fc4" fill="none" /></>,
  split: <><rect x="4" y="8" width="24" height="16" fill="#fff" stroke="#5b7fb5" /><path d="M16 8v16" stroke="#5b7fb5" /><path d="M14 16H7M18 16h7M10 13l-3 3 3 3M22 13l3 3-3 3" stroke="#3a6fc4" fill="none" /></>,
};
Object.assign(IC, {
  crop: <><path d="M9 3v20h20" fill="none" stroke="#333" strokeWidth="2" /><path d="M3 9h20v20" fill="none" stroke="#3a6fc4" strokeWidth="2" /></>,
  rotate: <><path d="M8 17a9 9 0 1 0 3-7" fill="none" stroke="#3a6fc4" strokeWidth="2" /><path d="M9 4v7h7" fill="none" stroke="#3a6fc4" strokeWidth="2" /></>,
  removebg: <><rect x="4" y="5" width="24" height="22" fill="#fff" stroke="#999" strokeDasharray="2 2" /><path d="M10 27c0-6 3-9 6-9s6 3 6 9z" fill="#5b7fb5" /><circle cx="16" cy="12" r="4.5" fill="#f2c14e" /></>,
  annotate: <><rect x="3" y="6" width="22" height="18" fill="#e8f1fb" stroke="#5b7fb5" /><path d="M14 26l3-8 11-11 3 3-11 11z" fill="#f2c14e" stroke="#8a6a2f" /><path d="M6 20l5-5" stroke="#c0504d" strokeWidth="2" /></>,
  corrections: <><circle cx="16" cy="16" r="6" fill="#f2c14e" stroke="#c89a20" /><path d="M16 3v4M16 25v4M3 16h4M25 16h4M7 7l3 3M22 22l3 3M7 25l3-3M22 10l3-3" stroke="#c89a20" strokeWidth="1.6" /></>,
  piccolor: <><circle cx="11" cy="12" r="7" fill="#e57373" opacity=".85" /><circle cx="21" cy="12" r="7" fill="#64b5f6" opacity=".85" /><circle cx="16" cy="21" r="7" fill="#81c784" opacity=".85" /></>,
  picstyle: <><rect x="5" y="5" width="22" height="22" rx="4" fill="#fff" stroke="#5b7fb5" strokeWidth="2.5" /><rect x="9" y="9" width="14" height="14" fill="#9cb7e0" /><path d="M27 9v18H9" stroke="#999" strokeWidth="2.5" fill="none" /></>,
  editpic: <><rect x="3" y="6" width="22" height="18" fill="#e8f1fb" stroke="#5b7fb5" /><circle cx="9" cy="11" r="2" fill="#f2c14e" /><path d="M4 23l6-6 4 4 4-4 6 6z" fill="#5aa05a" /><path d="M18 28l2-6 8-8 3 3-8 8z" fill="#fff" stroke="#333" /></>,
  reset: <><rect x="4" y="6" width="20" height="16" fill="#e8f1fb" stroke="#5b7fb5" /><path d="M22 26a7 7 0 1 0-5-11" fill="none" stroke="#c0504d" strokeWidth="2" /><path d="M16 11v5h5" fill="none" stroke="#c0504d" strokeWidth="2" /></>,
  replace2: <><rect x="3" y="4" width="16" height="13" fill="#e8f1fb" stroke="#5b7fb5" /><rect x="13" y="15" width="16" height="13" fill="#fff3d6" stroke="#c89a20" /><path d="M22 8h4v4M10 24H6v-4" stroke="#333" fill="none" /></>,
  alttext: <><rect x="3" y="7" width="26" height="18" rx="2" fill="#fff" stroke="#5b7fb5" /><text x="16" y="20" textAnchor="middle" fontSize="9" fontWeight="700" fill="#3a6fc4">ALT</text></>,
  savepic: <><rect x="4" y="4" width="24" height="24" rx="1.5" fill="#5b7fb5" /><rect x="9" y="4" width="14" height="9" fill="#fff" /><rect x="8" y="17" width="16" height="11" fill="#e8f1fb" /></>,
  alignleft: <><path d="M4 7h24M4 12h14M4 17h24M4 22h14" stroke="#333" strokeWidth="1.6" /></>,
  aligncenter: <><path d="M4 7h24M9 12h14M4 17h24M9 22h14" stroke="#333" strokeWidth="1.6" /></>,
  alignright: <><path d="M4 7h24M14 12h14M4 17h24M14 22h14" stroke="#333" strokeWidth="1.6" /></>,
  readmode: <><path d="M3 7c4-2 9-2 13 1v19c-4-3-9-3-13-1z" fill="#fff" stroke="#3a6fc4" /><path d="M29 7c-4-2-9-2-13 1v19c4-3 9-3 13-1z" fill="#e8f1fb" stroke="#3a6fc4" /><path d="M6 12h7M6 15h7M6 18h7M19 12h7M19 15h7M19 18h7" stroke="#9cb7e0" /></>,
  weblayout: <><rect x="3" y="5" width="26" height="22" rx="1" fill="#fff" stroke="#777" /><rect x="3" y="5" width="26" height="4" fill="#9cb7e0" /><circle cx="16" cy="18" r="6" fill="none" stroke="#3a6fc4" /><path d="M10 18h12M16 12c-3 3-3 9 0 12M16 12c3 3 3 9 0 12" stroke="#3a6fc4" fill="none" /></>,
  draft: <><rect x="4" y="4" width="24" height="24" fill="#fff" stroke="#777" /><path d="M7 9h18M7 12h18M7 15h12M7 20h18M7 23h14" stroke="#555" /><path d="M4 17.5h24" stroke="#3a6fc4" strokeDasharray="2 1.5" /></>,
  tselect: <><path d="M8 4v20l5-5 4 9 3-1.5-4-8.5h7z" fill="#fff" stroke="#333" /></>,
  gridlines: <><rect x="4" y="6" width="24" height="20" fill="#fff" stroke="#5b7fb5" strokeDasharray="2 1.5" /><path d="M12 6v20M20 6v20M4 13h24M4 19h24" stroke="#5b7fb5" strokeDasharray="2 1.5" /></>,
  tprops: <><rect x="4" y="6" width="24" height="20" fill="#fff" stroke="#5b7fb5" /><rect x="4" y="6" width="24" height="5" fill="#9cb7e0" /><path d="M12 6v20M4 16h24M4 21h24" stroke="#5b7fb5" /><circle cx="24" cy="23" r="4" fill="#f2c14e" stroke="#8a6a2f" /></>,
  insBelowB: <><rect x="4" y="4" width="24" height="14" fill="#fff" stroke="#5b7fb5" /><path d="M4 11h24M12 4v14M20 4v14" stroke="#5b7fb5" /><rect x="4" y="21" width="24" height="7" fill="#9cb7e0" stroke="#5b7fb5" /></>,
  insLeftB: <><rect x="14" y="4" width="14" height="24" fill="#fff" stroke="#5b7fb5" /><path d="M21 4v24M14 12h14M14 20h14" stroke="#5b7fb5" /><rect x="4" y="4" width="7" height="24" fill="#9cb7e0" stroke="#5b7fb5" /></>,
  insRightB: <><rect x="4" y="4" width="14" height="24" fill="#fff" stroke="#5b7fb5" /><path d="M11 4v24M4 12h14M4 20h14" stroke="#5b7fb5" /><rect x="21" y="4" width="7" height="24" fill="#9cb7e0" stroke="#5b7fb5" /></>,
  splittable: <><rect x="4" y="4" width="24" height="10" fill="#fff" stroke="#5b7fb5" /><rect x="4" y="18" width="24" height="10" fill="#fff" stroke="#5b7fb5" /><path d="M12 4v10M20 4v10M12 18v10M20 18v10" stroke="#5b7fb5" /><path d="M2 16h28" stroke="#c0504d" strokeDasharray="2 2" /></>,
  autofit: <><rect x="4" y="8" width="24" height="16" fill="#fff" stroke="#5b7fb5" /><path d="M16 8v16" stroke="#5b7fb5" /><path d="M2 4h28M5 2l-3 2 3 2M27 2l3 2-3 2" stroke="#3a6fc4" fill="none" /></>,
  distRows: <><rect x="6" y="4" width="20" height="24" fill="#fff" stroke="#5b7fb5" /><path d="M6 12h20M6 20h20" stroke="#5b7fb5" /><path d="M29 6v20M27 8l2-2 2 2M27 24l2 2 2-2" stroke="#3a6fc4" fill="none" /></>,
  distCols: <><rect x="4" y="6" width="24" height="20" fill="#fff" stroke="#5b7fb5" /><path d="M12 6v20M20 6v20" stroke="#5b7fb5" /><path d="M6 29h20M8 27l-2 2 2 2M24 27l2 2-2 2" stroke="#3a6fc4" fill="none" /></>,
  textdir: <><path d="M6 6h10M11 6v12" stroke="#3a6fc4" strokeWidth="2" /><path d="M22 4v22M19 23l3 4 3-4" stroke="#333" fill="none" /><text x="5" y="28" fontSize="9" fill="#333">A</text></>,
  cellmar: <><rect x="4" y="4" width="24" height="24" fill="#fff" stroke="#5b7fb5" /><rect x="9" y="9" width="14" height="14" fill="#e8f1fb" stroke="#3a6fc4" strokeDasharray="2 1.5" /></>,
  front: <><rect x="4" y="4" width="14" height="14" fill="#cfd8e3" stroke="#777" /><rect x="11" y="11" width="16" height="16" fill="#4a7ebb" stroke="#2c5a8f" /></>,
  back: <><rect x="11" y="11" width="16" height="16" fill="#cfd8e3" stroke="#777" /><rect x="4" y="4" width="14" height="14" fill="#4a7ebb" stroke="#2c5a8f" /></>,
  trash: <><path d="M8 9h16l-1.5 19h-13z" fill="#fff" stroke="#c0504d" /><path d="M6 9h20M13 5h6v4M13 13v11M19 13v11" stroke="#c0504d" fill="none" /></>,
});
function Ico({ n, s = 32 }: { n: string; s?: number }) {
  return <svg width={s} height={s} viewBox="0 0 32 32" strokeWidth="1.2" aria-hidden="true">{IC[n]}</svg>;
}

/* ---------- Công cụ Bảng > Bố trí (như Table Layout của Word) ---------- */
const ALIGN9: { h: 'left' | 'center' | 'right'; v: 'top' | 'middle' | 'bottom'; label: string }[] = (['top', 'middle', 'bottom'] as const).flatMap((v) =>
  (['left', 'center', 'right'] as const).map((h) => ({ h, v, label: `Align ${v === 'middle' ? 'Center' : v === 'top' ? 'Top' : 'Bottom'} ${h === 'left' ? 'Left' : h === 'center' ? 'Center' : 'Right'}` })));
function CellAlignIcon({ h, v }: { h: string; v: string }) {
  const y0 = v === 'top' ? 3 : v === 'middle' ? 6 : 9;
  const line = (y: number, w: number) => { const x = h === 'left' ? 2 : h === 'center' ? (16 - w) / 2 : 14 - w; return <path key={y} d={`M${x} ${y}h${w}`} stroke="#333" />; };
  return <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="0.5" y="0.5" width="15" height="15" fill="#fff" stroke="#9aaecb" />{line(y0, 10)}{line(y0 + 2, 7)}{line(y0 + 4, 10)}</svg>;
}
function SizeBox({ label, icon, value, onApply }: { label: string; icon: ReactNode; value: number; onApply: (cm: number) => void }) {
  const [v, setV] = useState('');
  const [focus, setFocus] = useState(false);
  const cancel = useRef(false);
  const shown = focus ? v : value ? `${(Math.round(value * 100) / 100).toLocaleString('vi-VN')} cm` : '';
  const apply = (x: string) => { const n = parseFloat(x.replace(',', '.')); if (n > 0) onApply(n); };
  const step = (d: number) => onApply(Math.max(0.1, Math.round((value + d) * 10) / 10));
  return (
    <label className="tl-size" title={label}>
      <span className="tl-size-ico">{icon}</span><span className="tl-size-lbl">{label}:</span>
      <input value={shown} onFocus={() => { setFocus(true); setV(value ? String(Math.round(value * 100) / 100) : ''); }}
        onChange={(e) => setV(e.target.value)} onBlur={() => { setFocus(false); if (!cancel.current) apply(v); cancel.current = false; }}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); if (e.key === 'Escape') cancel.current = true; (e.target as HTMLInputElement).blur(); } if (e.key === 'ArrowUp') { e.preventDefault(); step(0.1); } if (e.key === 'ArrowDown') { e.preventDefault(); step(-0.1); } }} />
      <span className="tl-spin"><button onMouseDown={(e) => e.preventDefault()} onClick={() => step(0.1)}>▴</button><button onMouseDown={(e) => e.preventDefault()} onClick={() => step(-0.1)}>▾</button></span>
    </label>
  );
}
/** Nút Viền cho bảng Word (dùng ở Trang đầu và Bố trí Bảng) */
function WordBorders({ editor, big }: { editor: Editor; big?: boolean }) {
  const [mode, setMode] = useState<DrawMode>('');
  const [line, setLine] = useState<BorderLine>({ color: '#000000', style: 'thin' });
  const css = lineCss(line.style, line.color);
  useEffect(() => {
    if (!mode || editor.isDestroyed) return;
    let raf = 0;
    let clean = () => {};
    const bind = () => {
      const dom = viewDom(editor);
      if (!dom) { raf = requestAnimationFrame(bind); return; }
      dom.classList.add(`bd-${mode}`);
      let down: { x: number; y: number; td: HTMLElement } | null = null;
      const md = (e: MouseEvent) => { const td = (e.target as HTMLElement).closest('td, th') as HTMLElement | null; down = td ? { x: e.clientX, y: e.clientY, td } : null; };
      const mu = (e: MouseEvent) => {
        if (!down) return;
        const d = down; down = null;
        setTimeout(() => {
          if (editor.isDestroyed) return;
          // Kéo qua nhiều ô: kẻ viền ngoài / lưới / xóa cho cả vùng; bấm một chỗ: vẽ cạnh gần nhất
          if (editor.state.selection instanceof CellSelection) {
            TL.applyBorders(editor, mode === 'erase' ? 'none' : mode === 'grid' ? 'all' : 'outside', css, line.color);
          } else if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) < 6) {
            TL.drawBorderAt(editor, d.td, d.x, d.y, mode, css);
          }
        }, 0);
      };
      const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setMode(''); };
      dom.addEventListener('mousedown', md); window.addEventListener('mouseup', mu); window.addEventListener('keydown', key);
      clean = () => { dom.classList.remove('bd-draw', 'bd-grid', 'bd-erase'); dom.removeEventListener('mousedown', md); window.removeEventListener('mouseup', mu); window.removeEventListener('keydown', key); };
    };
    bind();
    return () => { cancelAnimationFrame(raf); clean(); };
  }, [mode, css, editor]);
  const pick = (k: BorderKind) => {
    if (!TL.applyBorders(editor, k, css, line.color)) flashMsg(t('Place the cursor in a table or select cells first.'));
  };
  return <><BorderMenu onPick={pick} mode={mode} setMode={setMode} line={line} setLine={setLine} big={big} /><DrawBar mode={mode} onExit={() => setMode('')} /></>;
}
function flashMsg(m: string) { window.dispatchEvent(new CustomEvent('gl-flash', { detail: m })); }

/** Chuột phải trong bảng (như Word): thanh công cụ nhỏ (phông, cỡ, đậm, nghiêng, căn giữa, tô sáng, màu chữ,
 *  tô bóng, viền, chèn, xóa) phía trên + menu ngữ cảnh (cắt/chép/dán, chèn, xóa, chọn, phối/tách ô, chia đều, căn ô, thuộc tính). */
function TableContextMenu({ editor, flash, base }: { editor: Editor; flash: (m: string) => void; base: DocDefaults }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [dlg, setDlg] = useState<'' | 'props' | 'split'>('');
  const [, force] = useState(0);
  const [hlColor, setHlColor] = useState('#ffff00');
  const [fontColor, setFontColor] = useState('#c00000');
  const [shade, setShade] = useState('#d9d9d9');
  const box = useRef<HTMLDivElement>(null);
  const [fix, setFix] = useState({ dx: 0, dy: 0 });
  useEffect(() => {
    const onCtx = (e: MouseEvent) => {
      // Lắng nghe ở document: editor.view chỉ có sau khi trình soạn thảo đã gắn vào trang
      let dom: HTMLElement | null = null;
      try { dom = editor.isDestroyed ? null : editor.view.dom as HTMLElement; } catch { dom = null; }
      if (!dom || !dom.contains(e.target as Node)) return;
      const cell = (e.target as HTMLElement).closest('td, th');
      if (!cell || !editor.isEditable) return;
      e.preventDefault();
      // Bấm ra ngoài vùng đang chọn: đặt con trỏ tại chỗ bấm (giữ nguyên khi bấm trong hàng/cột đang bôi đen)
      const sel = editor.state.selection;
      const p = editor.view.posAtCoords({ left: e.clientX, top: e.clientY });
      let inside = false;
      if (sel instanceof CellSelection) sel.forEachCell((_n, pos) => { const d = editor.view.nodeDOM(pos); if (d && d.contains(cell)) inside = true; });
      else if (p && !sel.empty && p.pos >= sel.from && p.pos <= sel.to) inside = true;
      if (!inside && p) editor.chain().focus().setTextSelection(p.pos).run();
      placed.current = false;
      setFix({ dx: 0, dy: 0 });
      setAt({ x: e.clientX, y: e.clientY });
    };
    document.addEventListener('contextmenu', onCtx);
    return () => document.removeEventListener('contextmenu', onCtx);
  }, [editor]);
  useEffect(() => {
    if (!at) return;
    const f = () => force((x) => x + 1);
    const down = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest('.dd-menu')) setAt(null); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setAt(null); };
    const close = () => setAt(null);
    editor.on('transaction', f);
    document.addEventListener('mousedown', down, true); document.addEventListener('keydown', key);
    window.addEventListener('resize', close); window.addEventListener('blur', close);
    return () => { editor.off('transaction', f); document.removeEventListener('mousedown', down, true); document.removeEventListener('keydown', key); window.removeEventListener('resize', close); window.removeEventListener('blur', close); };
  }, [at, editor]);
  // Giữ menu trong màn hình
  const placed = useRef(false);
  useLayoutEffect(() => {
    if (!at || !box.current) { placed.current = false; return; }
    // Như Word: thanh công cụ nhỏ nằm trên con trỏ, menu ngay dưới con trỏ
    if (!placed.current) {
      placed.current = true;
      const mini = box.current.firstElementChild as HTMLElement | null;
      setFix({ dx: 0, dy: -((mini?.offsetHeight ?? 0) + 6) });
      return;
    }
    const r = box.current.getBoundingClientRect();
    const dx = Math.min(0, window.innerWidth - 6 - r.right) + Math.max(0, 6 - r.left);
    const dy = Math.min(0, window.innerHeight - 6 - r.bottom) + Math.max(0, 6 - r.top);
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) setFix((f) => ({ dx: f.dx + dx, dy: f.dy + dy }));
  }, [at, fix]);
  if (!at && !dlg) return null;
  const c = () => editor.chain().focus();
  const done = (fn: () => void) => () => { setAt(null); fn(); };
  const ts = editor.getAttributes('textStyle');
  const curSize = ts.fontSize ? parseFloat(ts.fontSize) : base.size;
  const curFont = ts.fontFamily?.replace(/['"]/g, '').split(',')[0].trim() || base.font;
  const on = (n: string, a?: object) => (editor.isActive(n, a) ? 'on' : '');
  const stepSize = (dir: 1 | -1) => {
    const i = SIZES.findIndex((v) => v >= curSize);
    const next = dir > 0 ? SIZES[Math.min(SIZES.length - 1, (SIZES[i] === curSize ? i : i - 1) + 1)] : SIZES[Math.max(0, (i < 0 ? SIZES.length : i) - 1)];
    c().setFontSize(`${next}pt`).run();
  };
  const painter = () => {
    const dom = viewDom(editor);
    if (!dom) return;
    const marks = editor.state.selection.$from.marks();
    flash(t('Format Painter: select the text to format.'));
    const apply = () => setTimeout(() => {
      if (editor.state.selection.empty) return;
      let ch = editor.chain().focus().unsetAllMarks();
      for (const mk of marks) ch = ch.setMark(mk.type.name, mk.attrs);
      ch.run();
      dom.removeEventListener('mouseup', apply); dom.classList.remove('painter');
    }, 0);
    dom.classList.add('painter'); dom.addEventListener('mouseup', apply);
  };
  const clip = (cmd: 'cut' | 'copy') => { editor.commands.focus(); document.execCommand(cmd); };
  const paste = async () => {
    try { const text = await navigator.clipboard.readText(); c().insertContent(text).run(); } catch { flash(t('Use Ctrl+V to paste on this connection.')); }
  };
  const al = TL.cellAlignState(editor);
  const canMerge = editor.can().mergeCells();
  const insertItems = (close: () => void) => <>
    <MI icon={<Ico n="insAbove" s={16} />} onClick={() => { close(); setAt(null); c().addRowBefore().run(); }}>{t('Insert Row Above')}</MI>
    <MI icon={<Ico n="insBelowB" s={16} />} onClick={() => { close(); setAt(null); c().addRowAfter().run(); }}>{t('Insert Row Below')}</MI>
    <MI icon={<Ico n="insLeftB" s={16} />} onClick={() => { close(); setAt(null); c().addColumnBefore().run(); }}>{t('Insert Column Left')}</MI>
    <MI icon={<Ico n="insRightB" s={16} />} onClick={() => { close(); setAt(null); c().addColumnAfter().run(); }}>{t('Insert Column Right')}</MI>
  </>;
  const deleteItems = (close: () => void) => <>
    <MI onClick={() => { close(); setAt(null); c().deleteColumn().run(); }}>{t('Delete Columns')}</MI>
    <MI onClick={() => { close(); setAt(null); c().deleteRow().run(); }}>{t('Delete Rows')}</MI>
    <MI onClick={() => { close(); setAt(null); c().deleteTable().run(); }}>{t('Delete Table')}</MI>
  </>;
  const Sub = ({ label, icon, children }: { label: string; icon?: ReactNode; children: ReactNode }) => (
    <div className="cm-sub"><button className="mi"><span className="mi-ico">{icon}</span><span>{label}</span><span className="cm-arrow">›</span></button><div className="cm-subm">{children}</div></div>
  );
  const ui = at && (
    <div ref={box} className="tcm" style={{ left: at.x + fix.dx, top: at.y + fix.dy }} onMouseDown={(e) => { if (!(e.target as HTMLElement).closest('select')) e.preventDefault(); }} onContextMenu={(e) => e.preventDefault()}>
      <div className="tcm-mini ribbon-body">
        <div className="rcol">
          <div className="rrow">
            <select className="font-sel" title={t('Font')} value={curFont} onChange={(e) => c().setFontFamily(e.target.value).run()}>
              {[...new Set([...FONTS, curFont])].map((f) => <option key={f} style={{ fontFamily: f }}>{f}</option>)}
            </select>
            <select className="size-sel" title={t('Font Size')} value={curSize} onChange={(e) => c().setFontSize(`${e.target.value}pt`).run()}>
              {[...new Set([...SIZES, curSize])].sort((a, b) => a - b).map((v) => <option key={v}>{v}</option>)}
            </select>
            <RB title={t('Grow Font')} onClick={() => stepSize(1)}><Ico n="grow" s={18} /></RB>
            <RB title={t('Shrink Font')} onClick={() => stepSize(-1)}><Ico n="shrink" s={18} /></RB>
            <RB title={t('Format Painter')} onClick={done(painter)}><Ico n="painter" s={16} /></RB>
          </div>
          <div className="rrow">
            <RB title={t('Bold (Ctrl+B)')} cls={on('bold')} onClick={() => c().toggleBold().run()}><b className="glyph">B</b></RB>
            <RB title={t('Italic (Ctrl+I)')} cls={on('italic')} onClick={() => c().toggleItalic().run()}><i className="glyph serif">I</i></RB>
            <RB title={t('Center')} cls={editor.isActive({ textAlign: 'center' }) ? 'on' : ''} onClick={() => c().setTextAlign(editor.isActive({ textAlign: 'center' }) ? 'left' : 'center').run()}><AlignIcon a="center" /></RB>
            <ColorSplit title={t('Text Highlight Color')} icon={<span className="glyph sm hl">ab</span>} color={hlColor} colors={HL_COLORS}
              noneLabel={t('No Color')} onNone={() => c().unsetHighlight().run()}
              onPick={(col) => { setHlColor(col); c().setHighlight({ color: col }).run(); }} />
            <ColorSplit title={t('Font Color')} icon={<span className="glyph">A</span>} color={fontColor} colors={FONT_COLORS}
              noneLabel={t('Automatic')} onNone={() => c().unsetColor().run()}
              onPick={(col) => { setFontColor(col); c().setColor(col).run(); }} />
            <ColorSplit title={t('Shading')} icon={<ShadeIco />} color={shade} colors={FONT_COLORS}
              noneLabel={t('No Color')} onNone={() => TL.shadeCells(editor, null)}
              onPick={(col) => { setShade(col); TL.shadeCells(editor, col); }} />
            <WordBorders editor={editor} />
          </div>
        </div>
        <span className="rsep tall" />
        <DD big title={t('Insert')} icon={<Ico n="insBelowB" />}>{insertItems}</DD>
        <DD big title={t('Delete')} icon={<Ico n="delete" />}>{deleteItems}</DD>
      </div>
      <div className="tcm-menu">
        <MI icon={<Ico n="cut" s={16} />} onClick={done(() => clip('cut'))}>{t('Cut')}</MI>
        <MI icon={<Ico n="copy" s={16} />} onClick={done(() => clip('copy'))}>{t('Copy')}</MI>
        <MI icon={<Ico n="paste" s={16} />} onClick={done(paste)}>{t('Paste')}</MI>
        <div className="msep" />
        <Sub label={t('Insert')} icon={<Ico n="insBelowB" s={16} />}>{insertItems(() => {})}</Sub>
        <Sub label={t('Delete')} icon={<Ico n="delete" s={16} />}>{deleteItems(() => {})}</Sub>
        <Sub label={t('Select')} icon={<Ico n="tselect" s={16} />}>
          <MI onClick={done(() => TL.selectPart(editor, 'cell'))}>{t('Select Cell')}</MI>
          <MI onClick={done(() => TL.selectPart(editor, 'col'))}>{t('Select Column')}</MI>
          <MI onClick={done(() => TL.selectPart(editor, 'row'))}>{t('Select Row')}</MI>
          <MI onClick={done(() => TL.selectPart(editor, 'table'))}>{t('Select Table')}</MI>
        </Sub>
        <div className="msep" />
        {canMerge && <MI icon={<Ico n="merge" s={16} />} onClick={done(() => c().mergeCells().run())}>{t('Merge Cells')}</MI>}
        <MI icon={<Ico n="split" s={16} />} onClick={done(() => setDlg('split'))}>{t('Split Cells...')}</MI>
        <MI icon={<Ico n="distRows" s={16} />} onClick={done(() => TL.distributeRows(editor))}>{t('Distribute Rows Evenly')}</MI>
        <MI icon={<Ico n="distCols" s={16} />} onClick={done(() => TL.distributeCols(editor))}>{t('Distribute Columns Evenly')}</MI>
        <div className="msep" />
        <Sub label={t('Cell Alignment')} icon={<CellAlignIcon h={al.h} v={al.v} />}>
          <div className="tl-align9 tcm-align9">
            {ALIGN9.map((a) => (
              <button key={a.label} className={`rb ${al.h === a.h && al.v === a.v ? 'on' : ''}`} title={t(a.label)}
                onClick={done(() => TL.alignCell(editor, a.h, a.v))}><CellAlignIcon h={a.h} v={a.v} /></button>
            ))}
          </div>
        </Sub>
        <MI icon={<Ico n="textdir" s={16} />} onClick={done(() => TL.cycleTextDirection(editor))}>{t('Text Direction')}</MI>
        <MI icon={<Ico n="tprops" s={16} />} onClick={done(() => setDlg('props'))}>{t('Table Properties...')}</MI>
      </div>
    </div>
  );
  return <>
    {ui}
    {dlg === 'split' && <SplitCellsDialog editor={editor} onClose={() => setDlg('')} />}
    {dlg === 'props' && <TablePropsDialog editor={editor} onClose={() => setDlg('')} />}
  </>;
}
const ShadeIco = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M3 9l5-6 5 5-5 6z" fill="#fff" stroke="#333" /><path d="M13 9.5c0 1.2.8 2 .8 2.8a.8.8 0 0 1-1.6 0c0-.8.8-1.6.8-2.8z" fill="#333" />
  </svg>
);

function TableLayoutRibbon({ editor }: { editor: Editor }) {
  const c = () => editor.chain().focus();
  const [grid, setGridState] = useState(() => localStorage.getItem('gl.tgrid') !== '0');
  const setGrid = (v: boolean) => { localStorage.setItem('gl.tgrid', v ? '1' : '0'); setGridState(v); };
  useEffect(() => {
    let raf = 0;
    const sync = () => {
      const dom = viewDom(editor);
      if (!dom) { raf = requestAnimationFrame(sync); return; }
      dom.classList.toggle('no-gridlines', !grid);
    };
    sync();
    return () => cancelAnimationFrame(raf);
  }, [grid, editor]);
  const [dlg, setDlg] = useState<'' | 'props' | 'margins' | 'split'>('');
  const size = TL.currentSize(editor);
  const al = TL.cellAlignState(editor);
  return (
    <div className="ribbon-body">
      <RG label={t('Table')}>
        <DD big title={t('Select')} icon={<Ico n="tselect" />}>
          {(close) => <>
            <MI onClick={() => { close(); TL.selectPart(editor, 'cell'); }}>{t('Select Cell')}</MI>
            <MI onClick={() => { close(); TL.selectPart(editor, 'col'); }}>{t('Select Column')}</MI>
            <MI onClick={() => { close(); TL.selectPart(editor, 'row'); }}>{t('Select Row')}</MI>
            <MI onClick={() => { close(); TL.selectPart(editor, 'table'); }}>{t('Select Table')}</MI>
          </>}
        </DD>
        <RB big title={t('View Gridlines')} cls={grid ? 'on' : ''} onClick={() => setGrid(!grid)}><Ico n="gridlines" /></RB>
        <RB big title={t('Properties')} onClick={() => setDlg('props')}><Ico n="tprops" /></RB>
        <WordBorders editor={editor} big />
      </RG>
      <RG label={t('Rows & Columns')} launcher={() => setDlg('props')}>
        <DD big title={t('Delete')} icon={<Ico n="delete" />}>
          {(close) => <>
            <MI onClick={() => { close(); c().deleteColumn().run(); }}>{t('Delete Columns')}</MI>
            <MI onClick={() => { close(); c().deleteRow().run(); }}>{t('Delete Rows')}</MI>
            <MI onClick={() => { close(); c().deleteTable().run(); }}>{t('Delete Table')}</MI>
          </>}
        </DD>
        <RB big title={t('Insert Row Above')} onClick={() => c().addRowBefore().run()}><Ico n="insAbove" /></RB>
        <RB big title={t('Insert Row Below')} onClick={() => c().addRowAfter().run()}><Ico n="insBelowB" /></RB>
        <RB big title={t('Insert Column Left')} onClick={() => c().addColumnBefore().run()}><Ico n="insLeftB" /></RB>
        <RB big title={t('Insert Column Right')} onClick={() => c().addColumnAfter().run()}><Ico n="insRightB" /></RB>
      </RG>
      <RG label={t('Merge')}>
        <RB big title={t('Merge Cells')} disabled={!editor.can().mergeCells()} onClick={() => c().mergeCells().run()}><Ico n="merge" /></RB>
        <RB big title={t('Split Cells')} onClick={() => setDlg('split')}><Ico n="split" /></RB>
        <RB big title={t('Split Table')} onClick={() => TL.splitTable(editor)}><Ico n="splittable" /></RB>
      </RG>
      <RG label={t('Cell Size')} launcher={() => setDlg('props')}>
        <DD big title={t('AutoFit')} icon={<Ico n="autofit" />} width={220}>
          {(close) => <>
            <MI onClick={() => { close(); TL.autoFit(editor, 'contents'); }}>{t('AutoFit Contents')}</MI>
            <MI onClick={() => { close(); TL.autoFit(editor, 'window'); }}>{t('AutoFit Window')}</MI>
            <MI onClick={() => { close(); TL.autoFit(editor, 'fixed'); }}>{t('Fixed Column Width')}</MI>
          </>}
        </DD>
        <div className="rcol tl-sizes">
          <SizeBox label={t('Height')} icon={<span>↕</span>} value={size.h} onApply={(v) => TL.setRowHeight(editor, v)} />
          <SizeBox label={t('Width')} icon={<span>↔</span>} value={size.w} onApply={(v) => TL.setColWidth(editor, v)} />
        </div>
        <div className="rcol">
          <RB title={t('Distribute Rows')} label={t('Distribute Rows')} onClick={() => TL.distributeRows(editor)}><Ico n="distRows" s={16} /></RB>
          <RB title={t('Distribute Columns')} label={t('Distribute Columns')} onClick={() => TL.distributeCols(editor)}><Ico n="distCols" s={16} /></RB>
        </div>
      </RG>
      <RG label={t('Alignment')}>
        <div className="tl-align9">
          {ALIGN9.map((a) => (
            <button key={a.label} className={`rb ${al.h === a.h && al.v === a.v ? 'on' : ''}`} title={t(a.label)}
              onMouseDown={(e) => e.preventDefault()} onClick={() => TL.alignCell(editor, a.h, a.v)}><CellAlignIcon h={a.h} v={a.v} /></button>
          ))}
        </div>
        <RB big title={t('Text Direction')} onClick={() => TL.cycleTextDirection(editor)}><Ico n="textdir" /></RB>
        <RB big title={t('Cell Margins')} onClick={() => setDlg('margins')}><Ico n="cellmar" /></RB>
      </RG>
      {dlg === 'margins' && <CellMarginsDialog editor={editor} onClose={() => setDlg('')} />}
      {dlg === 'split' && <SplitCellsDialog editor={editor} onClose={() => setDlg('')} />}
      {dlg === 'props' && <TablePropsDialog editor={editor} onClose={() => setDlg('')} />}
    </div>
  );
}
function Modal({ title, children, onOk, onClose }: { title: string; children: ReactNode; onOk: () => void; onClose: () => void }) {
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onKeyDown={(e) => { if (e.key === 'Escape') onClose(); if (e.key === 'Enter') onOk(); }}>
      <div className="modal tl-dialog" role="dialog" aria-label={title}>
        <div className="modal-title">{title}</div>
        <div className="modal-body">{children}</div>
        <div className="modal-foot"><button className="btn primary" onClick={onOk}>{t('OK')}</button><button className="btn" onClick={onClose}>{t('Cancel')}</button></div>
      </div>
    </div>
  );
}
const numIn = (v: string, set: (s: string) => void, step = 0.1, autoFocus = false) => (
  <input type="number" step={step} min={0} value={v} autoFocus={autoFocus} onChange={(e) => set(e.target.value)} />
);
function CellMarginsDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const m0 = TL.cellMarginsOf(editor);
  const [m, setM] = useState(m0.map(String));
  const set = (i: number) => (v: string) => setM((x) => x.map((y, k) => (k === i ? v : y)));
  const ok = () => { TL.setCellMargins(editor, m.map((x) => parseFloat(x) || 0) as [number, number, number, number]); onClose(); };
  return (
    <Modal title={t('Table Options')} onOk={ok} onClose={onClose}>
      <div className="tl-sec">{t('Default cell margins')} (cm)</div>
      <div className="tl-grid2">
        <label>{t('Top')}{numIn(m[0], set(0), 0.05, true)}</label><label>{t('Left')}{numIn(m[3], set(3), 0.05)}</label>
        <label>{t('Bottom')}{numIn(m[2], set(2), 0.05)}</label><label>{t('Right')}{numIn(m[1], set(1), 0.05)}</label>
      </div>
    </Modal>
  );
}
function SplitCellsDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [cols, setCols] = useState('2'), [rows, setRows] = useState('1');
  const ok = () => { TL.splitCells(editor, Math.max(1, Math.min(20, parseInt(cols) || 1)), Math.max(1, Math.min(50, parseInt(rows) || 1))); onClose(); };
  return (
    <Modal title={t('Split Cells')} onOk={ok} onClose={onClose}>
      <div className="tl-grid2">
        <label>{t('Number of columns:')}{numIn(cols, setCols, 1, true)}</label>
        <label>{t('Number of rows:')}{numIn(rows, setRows, 1)}</label>
      </div>
    </Modal>
  );
}
function TablePropsDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const sz = TL.currentSize(editor);
  const al = TL.cellAlignState(editor);
  const r2 = (x: number) => String(Math.round(x * 100) / 100);
  const [h, setH] = useState(r2(sz.h)), [useH, setUseH] = useState(false);
  const [w, setW] = useState(r2(sz.w));
  const [va, setVa] = useState(al.v);
  const ok = () => {
    if (useH) TL.setRowHeight(editor, parseFloat(h) || null);
    if (parseFloat(w) > 0 && Math.abs(parseFloat(w) - sz.w) > 0.01) TL.setColWidth(editor, parseFloat(w));
    if (va !== al.v) TL.alignCell(editor, al.h as 'left', va as 'top');
    onClose();
  };
  return (
    <Modal title={t('Table Properties')} onOk={ok} onClose={onClose}>
      <div className="tl-sec">{t('Row')}</div>
      <label className="chk"><input type="checkbox" checked={useH} onChange={(e) => setUseH(e.target.checked)} /> {t('Specify height (at least, cm)')}</label>
      {numIn(h, (v) => { setH(v); setUseH(true); })}
      <div className="tl-sec">{t('Column')}</div>
      <label>{t('Preferred width (cm)')}{numIn(w, setW)}</label>
      <div className="tl-sec">{t('Cell')} — {t('Vertical alignment')}</div>
      <div className="tl-va">
        {(['top', 'middle', 'bottom'] as const).map((v) => (
          <label key={v} className="chk"><input type="radio" checked={va === v} onChange={() => setVa(v)} /> {t(v === 'top' ? 'Top' : v === 'middle' ? 'Center' : 'Bottom')}</label>
        ))}
      </div>
    </Modal>
  );
}

/* ---------- Thành phần Ribbon ---------- */
export function RG({ label, children, launcher }: { label: string; children: ReactNode; launcher?: () => void }) {
  return (
    <div className="rgroup">
      <div className="rgroup-items">{children}</div>
      <div className="rgroup-label">{label}{launcher && <button className="launcher" title={label} onMouseDown={(e) => e.preventDefault()} onClick={launcher}>↘</button>}</div>
    </div>
  );
}
/** Nút Ribbon: big = nút lớn có nhãn bên dưới; label = nhãn nhỏ bên cạnh (kiểu "Cắt", "Sao chép"). */
export function RB({ title, onClick, children, cls = '', big, label, disabled }: {
  title: string; onClick: () => void; children: ReactNode; cls?: string; big?: boolean; label?: string; disabled?: boolean;
}) {
  return (
    <button className={`rb ${big ? 'rb-big' : ''} ${label ? 'rb-wide' : ''} ${cls}`} title={title} disabled={disabled}
      onMouseDown={(e) => e.preventDefault()} onClick={onClick}>
      <span className="rb-ico">{children}</span>
      {big && <span className="rb-lbl">{title}</span>}
      {label && <span className="rb-txt">{label}</span>}
    </button>
  );
}
/** Nút có menu thả xuống (▾), như Lề, Hướng, Bảng, Số Trang trong Word 2010. */
export function DD({ title, icon, big, label, cls = '', children, width }: {
  title: string; icon: ReactNode; big?: boolean; label?: string; cls?: string; width?: number;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const wrap = useRef<HTMLDivElement>(null);
  // Menu dùng vị trí cố định theo nút để không bị Ribbon (có thanh cuộn) cắt mất
  const toggle = () => {
    const r = wrap.current!.getBoundingClientRect();
    // Ribbon được phóng to bằng CSS zoom: quy vị trí màn hình về toạ độ bên trong Ribbon
    const z = parseFloat(getComputedStyle(wrap.current!.closest('.ribbon') ?? document.body).zoom) || 1;
    setPos({ top: (r.bottom + 1) / z, left: Math.max(4, Math.min(r.left, window.innerWidth - (width ?? 180) * z - 8)) / z });
    setOpen((x) => !x);
  };
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', h); document.addEventListener('keydown', k);
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k); };
  }, [open]);
  return (
    <div className="dd" ref={wrap}>
      <button className={`rb ${big ? 'rb-big' : ''} ${label ? 'rb-wide' : ''} dd-btn ${open ? 'open' : ''} ${cls}`} title={title}
        onMouseDown={(e) => e.preventDefault()} onClick={toggle}>
        <span className="rb-ico">{icon}</span>
        {big && <span className="rb-lbl">{title} <span className="caret">▾</span></span>}
        {label && <span className="rb-txt">{label}</span>}
        {!big && <span className="caret">▾</span>}
      </button>
      {open && <div className="dd-menu" style={{ ...pos, ...(width ? { width } : {}) }} onMouseDown={(e) => { if (!(e.target as HTMLElement).closest('input,select')) e.preventDefault(); }}>{children(() => setOpen(false))}</div>}
    </div>
  );
}
export function MI({ onClick, children, on, icon }: { onClick: () => void; children: ReactNode; on?: boolean; icon?: ReactNode }) {
  return <button className={`mi ${on ? 'on' : ''}`} onClick={onClick}><span className="mi-ico">{icon ?? (on ? '✓' : '')}</span><span>{children}</span></button>;
}
const MH = ({ children }: { children: ReactNode }) => <div className="mh">{children}</div>;
/** Nút chia đôi: phần chính áp dụng màu đang chọn, mũi tên mở bảng màu (Tô sáng, Màu Phông). */
function ColorSplit({ title, icon, color, colors, onPick, onNone, noneLabel }: {
  title: string; icon: ReactNode; color: string; colors: string[]; onPick: (c: string) => void; onNone: () => void; noneLabel: string;
}) {
  return (
    <div className="split">
      <RB title={title} onClick={() => onPick(color)}><span className="color-ico">{icon}<i style={{ background: color }} /></span></RB>
      <DD title={title} icon={null} cls="split-arrow">
        {(close) => (
          <div className="palette">
            {colors.map((c) => <button key={c} style={{ background: c }} title={c} onClick={() => { onPick(c); close(); }} />)}
            <button className="none" onClick={() => { onNone(); close(); }}>{noneLabel}</button>
          </div>
        )}
      </DD>
    </div>
  );
}

type WriterView = 'print' | 'read' | 'web' | 'draft';
type ViewCtl = { view: WriterView; setView: (v: WriterView) => void; showRuler: boolean; setShowRuler: (v: boolean) => void; navPane: boolean; setNavPane: (v: boolean) => void };
function WriterRibbon({ editor, tab, base, layout, setLayout, openHF, flash, openFind, zoom, setZoom, fit, multi, showMarkers, setShowMarkers, viewCtl, reviewCtl }: {
  editor: Editor; tab: string; base: DocDefaults; layout: PageLayout; setLayout: (fn: (l: PageLayout) => PageLayout) => void;
  openHF: (k: 'header' | 'footer') => void; flash: (m: string) => void; openFind: (m: 'find' | 'replace') => void;
  zoom: number; setZoom: (z: number) => void; fit: (m: FitMode) => void; multi: number; showMarkers: boolean; setShowMarkers: (v: boolean) => void;
  viewCtl: ViewCtl; reviewCtl: ReviewCtl;
}) {
  const [, force] = useState(0);
  const [hlColor, setHlColor] = useState('#ffff00');
  const [fontColor, setFontColor] = useState('#c00000');
  const [painter, setPainter] = useState(false);
  useEffect(() => {
    const f = () => force((x) => x + 1);
    editor.on('selectionUpdate', f); editor.on('transaction', f);
    return () => { editor.off('selectionUpdate', f); editor.off('transaction', f); };
  }, [editor]);
  const imgInput = useRef<HTMLInputElement>(null);
  const c = () => editor.chain().focus();
  const ts = editor.getAttributes('textStyle');
  const on = (n: string, a?: object) => (editor.isActive(n, a) ? 'on' : '');
  const style = editor.isActive('heading', { level: 1 }) ? 'h1' : editor.isActive('heading', { level: 2 }) ? 'h2' : editor.isActive('heading', { level: 3 }) ? 'h3' : 'p';
  const curSize = ts.fontSize ? parseFloat(ts.fontSize) : base.size;
  const curFont = ts.fontFamily?.replace(/['"]/g, '').split(',')[0].trim() || base.font;
  const para = editor.getAttributes(editor.isActive('heading') ? 'heading' : 'paragraph');

  const insertImage = (f: File) => {
    const r = new FileReader();
    r.onload = () => c().setImage({ src: String(r.result) }).run();
    r.readAsDataURL(f);
  };
  const stepSize = (dir: 1 | -1) => {
    const i = SIZES.findIndex((s) => s >= curSize);
    const next = dir > 0 ? SIZES[Math.min(SIZES.length - 1, (SIZES[i] === curSize ? i : i - 1) + 1)] : SIZES[Math.max(0, (i < 0 ? SIZES.length : i) - 1)];
    c().setFontSize(`${next}pt`).run();
  };
  const indent = (d: 1 | -1) => {
    if (editor.isActive('listItem')) { (d > 0 ? c().sinkListItem('listItem') : c().liftListItem('listItem')).run(); return; }
    setParaAttr(editor, (a) => ({ indent: Math.max(0, Math.min(480, Math.round((((a.indent as number) || 0) + d * 48) / 48) * 48)) }));
  };
  const clip = (cmd: 'cut' | 'copy') => { editor.commands.focus(); document.execCommand(cmd); };
  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      c().insertContent(text).run();
    } catch { flash(t('Use Ctrl+V to paste on this connection.')); }
  };
  // Sao Định dạng: chép kiểu chữ tại con trỏ, áp cho đoạn được chọn tiếp theo
  const startPainter = () => {
    const dom = viewDom(editor);
    if (!dom) return;
    const marks = editor.state.selection.$from.marks();
    setPainter(true);
    flash(t('Format Painter: select the text to format.'));
    const apply = () => {
      setTimeout(() => {
        if (editor.state.selection.empty) return;
        let ch = editor.chain().focus().unsetAllMarks();
        for (const mk of marks) ch = ch.setMark(mk.type.name, mk.attrs);
        ch.run();
        dom.removeEventListener('mouseup', apply);
        dom.classList.remove('painter');
        setPainter(false);
      }, 0);
    };
    dom.classList.add('painter');
    dom.addEventListener('mouseup', apply);
  };
  const imgPicker = <input ref={imgInput} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) insertImage(f); e.target.value = ''; }} />;

  // Chọn ảnh cho đầu/chân trang
  const hfFile = useRef<HTMLInputElement>(null);
  const hfPick = useRef<'header' | 'footer'>('header');
  const hfPicker = <input ref={hfFile} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    const k = hfPick.current;
    const cw = (layout.landscape ? PAPERS[layout.paper].h : PAPERS[layout.paper].w) - layout.margin.left - layout.margin.right;
    hfImage(f, cw * CM_PX).then((img) => { setLayout((l) => { l[k].img = img; return l; }); openHF(k); }, (er) => flash(String(er)));
  }} />;
  const headerFooterDD = (k: 'header' | 'footer') => (
    <DD big title={t(k === 'header' ? 'Header' : 'Footer')} icon={<Ico n={k} />}>
      {(close) => <>
        <MI onClick={() => { close(); openHF(k); }}>{t(k === 'header' ? 'Edit Header' : 'Edit Footer')}</MI>
        <MH>{t('Alignment')}</MH>
        {(['left', 'center', 'right'] as Align[]).map((a) => (
          <MI key={a} on={layout[k].align === a} onClick={() => setLayout((l) => { l[k].align = a; return l; })}>{t(a === 'left' ? 'Left' : a === 'center' ? 'Center' : 'Right')}</MI>
        ))}
        <div className="msep" />
        <MI onClick={() => { close(); hfPick.current = k; hfFile.current?.click(); }}>{t('Insert Picture…')}</MI>
        {layout[k].img && <>
          <MH>{t('Picture position')}</MH>
          {(['left', 'center', 'right'] as Align[]).map((a) => (
            <MI key={'i' + a} on={layout[k].img?.align === a} onClick={() => setLayout((l) => { if (l[k].img) l[k].img!.align = a; return l; })}>{t(a === 'left' ? 'Left' : a === 'center' ? 'Center' : 'Right')}</MI>
          ))}
          <MI onClick={() => { close(); setLayout((l) => { delete l[k].img; return l; }); }}>{t('Remove Picture')}</MI>
        </>}
        <div className="msep" />
        <label className="mi-num">{t(k === 'header' ? 'Header from Top (cm)' : 'Footer from Bottom (cm)')}
          <input type="number" min={0} max={5} step={0.1} value={Math.round(hfDist(layout, k) * 100) / 100}
            onChange={(e) => { const v = Number(e.target.value); if (v >= 0 && v <= 5) setLayout((l) => { l[k].dist = v; return l; }); }} />
        </label>
        <label className="mi-num">{t(k === 'header' ? 'Top Margin (cm)' : 'Bottom Margin (cm)')}
          <input type="number" min={0.5} max={10} step={0.1} value={layout.margin[k === 'header' ? 'top' : 'bottom']}
            onChange={(e) => { const v = Number(e.target.value); if (v >= 0.5 && v <= 10) setLayout((l) => { l.margin[k === 'header' ? 'top' : 'bottom'] = v; return l; }); }} />
        </label>
        <div className="msep" />
        <MI onClick={() => { close(); setLayout((l) => { l[k].text = ''; delete l[k].img; if (l.pageNum.pos === k) l.pageNum.pos = 'none'; return l; }); }}>
          {t(k === 'header' ? 'Remove Header' : 'Remove Footer')}
        </MI>
      </>}
    </DD>
  );

  const pageNumDD = (
    <DD big title={t('Page Number')} icon={<Ico n="pagenum" />} cls={layout.pageNum.pos !== 'none' ? 'on' : ''} width={220}>
      {(close) => {
        const pn = layout.pageNum;
        const set = (p: Partial<PageLayout['pageNum']>) => setLayout((l) => { l.pageNum = { ...l.pageNum, ...p }; return l; });
        return <>
          {([['header', 'Top of Page'], ['footer', 'Bottom of Page']] as [PageNumPos, string][]).map(([k, l]) => (
            <MI key={k} on={pn.pos === k} onClick={() => set({ pos: k })}>{t(l)}</MI>
          ))}
          {pn.pos !== 'none' && <>
            <MH>{t('Alignment')}</MH>
            <div className="mrow">
              {(['left', 'center', 'right'] as Align[]).map((a) => (
                <button key={a} className={`chip ${pn.align === a ? 'on' : ''}`} onClick={() => set({ align: a })}>{t(a === 'left' ? 'Left' : a === 'center' ? 'Center' : 'Right')}</button>
              ))}
            </div>
            <MH>{t('Format')}</MH>
            {PAGE_NUM_FMTS.map((k) => <MI key={k} on={pn.fmt === k} onClick={() => set({ fmt: k })}>{pageNumFmtLabel(k)}</MI>)}
            <div className="msep" />
            <MI on={!!pn.skipFirst} onClick={() => set({ skipFirst: !pn.skipFirst })}>{t('Hide Number on First Page')}</MI>
          </>}
          <div className="msep" />
          <MI onClick={() => { set({ pos: 'none' }); close(); }}>{t('Remove Page Numbers')}</MI>
        </>;
      }}
    </DD>
  );

  /* ----- Công cụ Ảnh > Định dạng (thẻ ngữ cảnh khi chọn ảnh) ----- */
  if (tab === 'picture' && isImageSel(editor)) return <PictureRibbon editor={editor} flash={flash} />;

  /* ----- Thẻ Chèn (Insert) ----- */
  if (tab === 'insert') return (
    <div className="ribbon-body">
      {imgPicker}{hfPicker}
      <RG label={t('Pages_group')}>
        <RB big title={t('Blank Page')} onClick={() => { insertPageBreak(editor); }}><Ico n="blankpage" /></RB>
        <RB big title={t('Page Break')} onClick={() => insertPageBreak(editor)}><Ico n="pagebreak" /></RB>
      </RG>
      <RG label={t('Tables')}>
        <DD big title={t('Table')} icon={<Ico n="table" />} width={232}>
          {(close) => <TableGrid onPick={(r, cc) => { close(); c().insertTable({ rows: r, cols: cc, withHeaderRow: false }).run(); setTimeout(() => editor.commands.focus(), 0); }} />}
        </DD>
      </RG>
      <RG label={t('Illustrations')}>
        <RB big title={t('Picture')} onClick={() => imgInput.current?.click()}><Ico n="picture" /></RB>
      </RG>
      <RG label={t('Header & Footer')}>
        {headerFooterDD('header')}
        {headerFooterDD('footer')}
        {pageNumDD}
      </RG>
      <RG label={t('Symbols')}>
        <DD big title={t('Symbol')} icon={<Ico n="symbol" />} width={244}>
          {(close) => <div className="sym-grid">{SYMBOLS.map((s) => <button key={s} onClick={() => { close(); c().insertContent(s).run(); }}>{s}</button>)}</div>}
        </DD>
        <RB big title={t('Horizontal Line')} onClick={() => c().setHorizontalRule().run()}><Ico n="line" /></RB>
      </RG>
    </div>
  );

  /* ----- Thẻ Bố trí Trang (Page Layout) ----- */
  if (tab === 'layout') return <LayoutRibbon layout={layout} setLayout={setLayout} onBreak={() => insertPageBreak(editor)} editor={editor} para={para} indent={indent} />;

  /* ----- Thẻ Xem lại (Review) ----- */
  if (tab === 'review') return <ReviewRibbon editor={editor} ctl={reviewCtl} flash={flash} />;

  /* ----- Thẻ Xem (View) ----- */
  if (tab === 'view') return (
    <div className="ribbon-body">
      <RG label={t('Document Views')}>
        <RB big title={t('Print Layout')} cls={viewCtl.view === 'print' ? 'on' : ''} onClick={() => viewCtl.setView('print')}><Ico n="printlayout" /></RB>
        <RB big title={t('Read Mode')} cls={viewCtl.view === 'read' ? 'on' : ''} onClick={() => viewCtl.setView('read')}><Ico n="readmode" /></RB>
        <RB big title={t('Web Layout')} cls={viewCtl.view === 'web' ? 'on' : ''} onClick={() => viewCtl.setView('web')}><Ico n="weblayout" /></RB>
        <RB big title={t('Draft')} cls={viewCtl.view === 'draft' ? 'on' : ''} onClick={() => viewCtl.setView('draft')}><Ico n="draft" /></RB>
      </RG>
      <RG label={t('Show')}>
        <div className="rcol">
          <label className="chk"><input type="checkbox" checked={viewCtl.showRuler} onChange={(e) => viewCtl.setShowRuler(e.target.checked)} /> {t('Ruler')}</label>
          <label className="chk"><input type="checkbox" checked={viewCtl.navPane} onChange={(e) => viewCtl.setNavPane(e.target.checked)} /> {t('Navigation Pane')}</label>
          <label className="chk"><input type="checkbox" checked={showMarkers} onChange={(e) => setShowMarkers(e.target.checked)} /> {t('Page Markers')}</label>
        </div>
      </RG>
      <RG label={t('Zoom')}>
        <DD big title={t('Zoom')} icon={<Ico n="zoom" />}>
          {(close) => <>{[0.5, 0.75, 1, 1.25, 1.5, 2].map((z) => <MI key={z} on={Math.abs(zoom - z) < 0.01} onClick={() => { setZoom(z); close(); }}>{z * 100}%</MI>)}</>}
        </DD>
        <RB big title="100%" onClick={() => setZoom(1)}><Ico n="hundred" /></RB>
        <div className="rcol">
          <RB title={t('One Page')} label={t('One Page')} onClick={() => fit('page')}><Ico n="onepage" s={16} /></RB>
          <RB title={t('Two Pages')} label={t('Two Pages')} cls={multi === 2 ? 'on' : ''} onClick={() => fit(2)}><Ico n="twopages" s={16} /></RB>
          <RB title={t('Four Pages')} label={t('Four Pages')} cls={multi === 4 ? 'on' : ''} onClick={() => fit(4)}><Ico n="fourpages" s={16} /></RB>
        </div>
        <RB big title={t('Page Width')} onClick={() => fit('width')}><Ico n="pagewidth" /></RB>
      </RG>
    </div>
  );

  /* ----- Công cụ Bảng > Bố trí (thẻ ngữ cảnh khi con trỏ trong bảng) ----- */
  if (tab === 'table') return <TableLayoutRibbon editor={editor} />;

  /* ----- Thẻ Trang chủ (Home): Bảng tạm | Phông | Đoạn văn | Kiểu | Soạn thảo ----- */
  return (
    <div className="ribbon-body">
      <RG label={t('Clipboard')}>
        <RB big title={t('Paste')} onClick={paste}><Ico n="paste" /></RB>
        <div className="rcol">
          <RB title={t('Cut')} label={t('Cut')} onClick={() => clip('cut')}><Ico n="cut" s={16} /></RB>
          <RB title={t('Copy')} label={t('Copy')} onClick={() => clip('copy')}><Ico n="copy" s={16} /></RB>
          <RB title={t('Format Painter')} label={t('Format Painter')} cls={painter ? 'on' : ''} onClick={startPainter}><Ico n="painter" s={16} /></RB>
        </div>
      </RG>
      <RG label={t('Font')}>
        <div className="rcol">
          <div className="rrow">
            <select className="font-sel" title={t('Font')} value={curFont} onChange={(e) => c().setFontFamily(e.target.value).run()}>
              {[...new Set([...FONTS, curFont])].map((f) => <option key={f} style={{ fontFamily: f }}>{f}</option>)}
            </select>
            <select className="size-sel" value={curSize} onChange={(e) => c().setFontSize(`${e.target.value}pt`).run()}>
              {[...new Set([...SIZES, curSize])].sort((a, b) => a - b).map((s) => <option key={s}>{s}</option>)}
            </select>
            <RB title={t('Grow Font')} onClick={() => stepSize(1)}><Ico n="grow" s={18} /></RB>
            <RB title={t('Shrink Font')} onClick={() => stepSize(-1)}><Ico n="shrink" s={18} /></RB>
            <RB title={t('Clear Formatting')} onClick={() => c().unsetAllMarks().run()}><Ico n="clear" s={18} /></RB>
          </div>
          <div className="rrow">
            <RB title={t('Bold (Ctrl+B)')} cls={on('bold')} onClick={() => c().toggleBold().run()}><b className="glyph">B</b></RB>
            <RB title={t('Italic (Ctrl+I)')} cls={on('italic')} onClick={() => c().toggleItalic().run()}><i className="glyph serif">I</i></RB>
            <RB title={t('Underline (Ctrl+U)')} cls={on('underline')} onClick={() => c().toggleUnderline().run()}><u className="glyph">U</u></RB>
            <RB title={t('Strikethrough')} cls={on('strike')} onClick={() => c().toggleStrike().run()}><s className="glyph sm">abc</s></RB>
            <RB title={t('Subscript')} cls={on('subscript')} onClick={() => c().toggleSubscript().run()}><span className="glyph sm">x<sub>2</sub></span></RB>
            <RB title={t('Superscript')} cls={on('superscript')} onClick={() => c().toggleSuperscript().run()}><span className="glyph sm">x<sup>2</sup></span></RB>
            <span className="rsep" />
            <ColorSplit title={t('Text Highlight Color')} icon={<span className="glyph sm hl">ab</span>} color={hlColor} colors={HL_COLORS}
              noneLabel={t('Clear Formatting')} onNone={() => c().unsetHighlight().run()}
              onPick={(col) => { setHlColor(col); c().setHighlight({ color: col }).run(); }} />
            <ColorSplit title={t('Font Color')} icon={<span className="glyph">A</span>} color={fontColor} colors={FONT_COLORS}
              noneLabel={t('Clear Formatting')} onNone={() => c().unsetColor().run()}
              onPick={(col) => { setFontColor(col); c().setColor(col).run(); }} />
          </div>
        </div>
      </RG>
      <RG label={t('Paragraph')}>
        <div className="rcol">
          <div className="rrow">
            <RB title={t('Bullets')} cls={on('bulletList')} onClick={() => c().toggleBulletList().run()}><Ico n="bullets" s={18} /></RB>
            <RB title={t('Numbering')} cls={on('orderedList')} onClick={() => c().toggleOrderedList().run()}><Ico n="numbering" s={18} /></RB>
            <span className="rsep" />
            <RB title={t('Decrease Indent')} onClick={() => indent(-1)}><Ico n="outdent" s={18} /></RB>
            <RB title={t('Increase Indent')} onClick={() => indent(1)}><Ico n="indent" s={18} /></RB>
            <span className="rsep" />
            <RB title={t('Quote')} cls={on('blockquote')} onClick={() => c().toggleBlockquote().run()}><Ico n="quote" s={18} /></RB>
          </div>
          <div className="rrow">
            {(['left', 'center', 'right', 'justify'] as const).map((a) => (
              <RB key={a} title={t({ left: 'Align Text Left', center: 'Center', right: 'Align Text Right', justify: 'Justify' }[a])}
                cls={editor.isActive({ textAlign: a }) ? 'on' : ''} onClick={() => c().setTextAlign(a).run()}>
                <AlignIcon a={a} />
              </RB>
            ))}
            <span className="rsep" />
            <DD title={t('Line and Paragraph Spacing')} icon={<Ico n="spacing" s={18} />}>
              {(close) => <>{LINE_SPACINGS.map((v) => (
                <MI key={v} on={String(para.lineHeight ?? '') === v} onClick={() => { close(); setParaAttr(editor, () => ({ lineHeight: v })); }}>{v}</MI>
              ))}</>}
            </DD>
            <WordBorders editor={editor} />
          </div>
        </div>
      </RG>
      <RG label={t('Styles')}>
        <div className="styles">
          {[['p', 'Normal'], ['h1', 'Heading 1'], ['h2', 'Heading 2'], ['h3', 'Heading 3']].map(([k, l]) => (
            <button key={k} className={`style-box s-${k} ${style === k ? 'on' : ''}`} onMouseDown={(e) => e.preventDefault()}
              onClick={() => (k === 'p' ? c().setParagraph().run() : c().setHeading({ level: +k[1] as 1 | 2 | 3 }).run())}>
              <span>AaBbCc</span><small>{t(l)}</small>
            </button>
          ))}
        </div>
      </RG>
      <RG label={t('Editing')}>
        <div className="rcol">
          <RB title={`${t('Find')} (Ctrl+F)`} label={t('Find')} onClick={() => openFind('find')}><Ico n="find" s={16} /></RB>
          <RB title={`${t('Replace')} (Ctrl+H)`} label={t('Replace')} onClick={() => openFind('replace')}><Ico n="replace" s={16} /></RB>
          <RB title={`${t('Select All')} (Ctrl+A)`} label={t('Select All')} onClick={() => c().selectAll().run()}><Ico n="select" s={16} /></RB>
        </div>
      </RG>
    </div>
  );
}

function AlignIcon({ a }: { a: string }) {
  const lines = { left: [14, 10, 14, 8], center: [14, 10, 14, 10], right: [14, 10, 14, 8], justify: [14, 14, 14, 14] }[a]!;
  return (
    <svg width="16" height="14" viewBox="0 0 16 14">
      {lines.map((w, i) => {
        const x = a === 'center' ? (16 - w) / 2 : a === 'right' ? 16 - w : 1;
        return <rect key={i} x={x} y={1 + i * 3.4} width={w} height="1.6" fill="currentColor" />;
      })}
    </svg>
  );
}

/** Lưới chọn số hàng × cột khi chèn bảng (như Word). */
function TableGrid({ onPick }: { onPick: (rows: number, cols: number) => void }) {
  const [h, setH] = useState<[number, number]>([0, 0]);
  return (
    <div className="tgrid-wrap">
      <MH>{h[0] ? t('{c}x{r} Table', { c: h[1], r: h[0] }) : t('Insert Table')}</MH>
      <div className="tgrid" onMouseLeave={() => setH([0, 0])}>
        {Array.from({ length: 8 }, (_, r) => Array.from({ length: 10 }, (_, cc) => (
          <span key={`${r}-${cc}`} className={r < h[0] && cc < h[1] ? 'on' : ''}
            onMouseEnter={() => setH([r + 1, cc + 1])} onClick={() => onPick(r + 1, cc + 1)} />
        )))}
      </div>
    </div>
  );
}

/* ---------- Thẻ Bố trí Trang ---------- */
function LayoutRibbon({ layout, setLayout, onBreak, editor, para, indent }: {
  layout: PageLayout; setLayout: (fn: (l: PageLayout) => PageLayout) => void; onBreak: () => void;
  editor: Editor; para: Record<string, unknown>; indent: (d: 1 | -1) => void;
}) {
  const [custom, setCustom] = useState(false);
  const m = layout.margin;
  const preset = MARGIN_PRESETS.find((p) => (['top', 'bottom', 'left', 'right'] as const).every((k) => Math.abs(p.m[k] - m[k]) < 0.01));
  const fmt = (v: number) => `${v.toFixed(2).replace(/\.?0+$/, '')} cm`;
  return (
    <div className="ribbon-body">
      <RG label={t('Page Setup')}>
        <DD big title={t('Margins')} icon={<Ico n="margins" />} width={260}>
          {(close) => <>
            {MARGIN_PRESETS.map((p) => (
              <MI key={p.key} on={preset?.key === p.key} icon={<Ico n="margins" s={26} />}
                onClick={() => { close(); setLayout((l) => { l.margin = { ...p.m }; return l; }); }}>
                <b>{t(p.label)}</b><br />
                <small>{t('Top')}: {fmt(p.m.top)} · {t('Bottom')}: {fmt(p.m.bottom)}<br />{t('Left')}: {fmt(p.m.left)} · {t('Right')}: {fmt(p.m.right)}</small>
              </MI>
            ))}
            <div className="msep" />
            <MI onClick={() => { close(); setCustom(true); }}>{t('Custom Margins…')}</MI>
          </>}
        </DD>
        <DD big title={t('Orientation')} icon={<Ico n="orientation" />}>
          {(close) => <>
            <MI on={!layout.landscape} icon={<Ico n="portrait" s={26} />} onClick={() => { close(); setLayout((l) => { l.landscape = false; return l; }); }}>{t('Portrait')}</MI>
            <MI on={layout.landscape} icon={<Ico n="landscape" s={26} />} onClick={() => { close(); setLayout((l) => { l.landscape = true; return l; }); }}>{t('Landscape')}</MI>
          </>}
        </DD>
        <DD big title={t('Size')} icon={<Ico n="size" />} width={220}>
          {(close) => <>{(Object.keys(PAPERS) as PaperSize[]).map((k) => (
            <MI key={k} on={layout.paper === k} onClick={() => { close(); setLayout((l) => { l.paper = k; return l; }); }}>{PAPERS[k].label}</MI>
          ))}</>}
        </DD>
        <DD big title={t('Breaks')} icon={<Ico n="breaks" />}>
          {(close) => <MI icon={<Ico n="pagebreak" s={22} />} onClick={() => { close(); onBreak(); }}>{t('Page Break')} <small>(Ctrl+Enter)</small></MI>}
        </DD>
        {custom && (
          <div className="margin-pop" onMouseDown={(e) => e.stopPropagation()}>
            <div className="mh">{t('Margins')} (cm)</div>
            <div className="margin-grid">
              {(['top', 'bottom', 'left', 'right'] as const).map((k) => (
                <label key={k}>{t({ top: 'Top', bottom: 'Bottom', left: 'Left', right: 'Right' }[k])}
                  <input type="number" step={0.1} min={0} max={10} value={m[k]}
                    onChange={(e) => { const v = Math.max(0, Math.min(10, +e.target.value || 0)); setLayout((l) => { l.margin[k] = v; return l; }); }} />
                </label>
              ))}
            </div>
            <button className="btn primary" onClick={() => setCustom(false)}>{t('OK')}</button>
          </div>
        )}
      </RG>
      <RG label={t('Paragraph')}>
        <div className="rcol">
          <div className="rrow">
            <RB title={t('Decrease Indent')} label={t('Decrease Indent')} onClick={() => indent(-1)}><Ico n="outdent" s={16} /></RB>
          </div>
          <div className="rrow">
            <RB title={t('Increase Indent')} label={t('Increase Indent')} onClick={() => indent(1)}><Ico n="indent" s={16} /></RB>
          </div>
        </div>
        <div className="rcol">
          <label className="spin">{t('Line and Paragraph Spacing')}
            <select value={String(para.lineHeight ?? '')} onChange={(e) => setParaAttr(editor, () => ({ lineHeight: e.target.value || null }))}>
              <option value="">—</option>
              {LINE_SPACINGS.map((v) => <option key={v}>{v}</option>)}
            </select>
          </label>
        </div>
      </RG>
    </div>
  );
}

/* ---------- Hộp thoại Tìm và Thay thế ---------- */
function FindReplace({ editor, mode, setMode }: { editor: Editor; mode: 'find' | 'replace'; setMode: (m: '' | 'find' | 'replace') => void }) {
  const [q, setQ] = useState(() => editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to) || '');
  const [r, setR] = useState('');
  const [mc, setMc] = useState(false);
  const [ww, setWw] = useState(false);
  const [msg, setMsg] = useState('');
  const [cur, setCur] = useState(-1);
  const [, force] = useState(0);
  const dlg = useRef<HTMLDivElement>(null);

  /** Tất cả vị trí khớp. Ghép chữ trong cùng một đoạn (kể cả qua nhiều định dạng khác nhau). */
  const matches = () => {
    const out: { from: number; to: number }[] = [];
    if (!q) return out;
    const esc = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(ww ? `(?<![\\p{L}\\p{N}_])${esc}(?![\\p{L}\\p{N}_])` : esc, mc ? 'gu' : 'giu');
    editor.state.doc.descendants((node, pos) => {
      if (!node.isTextblock) return true;
      // Bảng vị trí: ký tự thứ k của đoạn -> vị trí trong tài liệu (bỏ qua chữ đã xoá khi theo dõi)
      let text = ''; const at: number[] = [];
      node.forEach((ch, off) => {
        if (ch.isText && !ch.marks.some((m) => m.type.name === 'deletion')) for (let k = 0; k < ch.text!.length; k++) { text += ch.text![k]; at.push(pos + 1 + off + k); }
        else { text += '\uFFFC'; at.push(pos + 1 + off); }
      });
      for (const m of text.matchAll(re)) if (m[0].length) out.push({ from: at[m.index!], to: at[m.index! + m[0].length - 1] + 1 });
      return false;
    });
    return out;
  };
  // Tô sáng tất cả kết quả, cập nhật khi đổi từ khoá / tuỳ chọn / nội dung
  useEffect(() => {
    const paint = () => {
      const all = matches();
      const { from, to } = editor.state.selection;
      const k = all.findIndex((x) => x.from === from && x.to === to);
      setCur(k);
      setFindMarks(editor, all.map((x, i) => ({ ...x, cur: i === k })));
      force((n) => n + 1);
    };
    paint();
    const h = (p: { transaction: { docChanged: boolean; selectionSet: boolean } }) => { if (p.transaction.docChanged || p.transaction.selectionSet) paint(); };
    editor.on('transaction', h);
    return () => { editor.off('transaction', h); };
  }, [q, mc, ww]);
  useEffect(() => () => setFindMarks(editor, []), []);
  const total = q ? matches().length : 0;

  const go = (dir: 1 | -1) => {
    const all = matches();
    if (!all.length) { setMsg(t('Not found')); return false; }
    const { from, to } = editor.state.selection;
    const hit = dir > 0 ? all.find((x) => x.from >= to) ?? all[0] : [...all].reverse().find((x) => x.to <= from) ?? all[all.length - 1];
    editor.chain().setTextSelection(hit).scrollIntoView().run();
    setMsg('');
    return true;
  };
  const same = (a: string) => (mc ? a === q : a.toLowerCase() === q.toLowerCase());
  const replaceOne = () => {
    const { from, to } = editor.state.selection;
    if (from !== to && same(editor.state.doc.textBetween(from, to))) editor.chain().insertContentAt({ from, to }, r).run();
    go(1);
  };
  const replaceAll = () => {
    const all = matches();
    if (!all.length) { setMsg(t('Not found')); return; }
    // Từng thay thế là một giao dịch con trong cùng một chuỗi: Hoàn tác một lần là về như cũ
    let ch = editor.chain();
    for (const x of [...all].reverse()) ch = ch.insertContentAt({ from: x.from, to: x.to }, r);
    ch.run();
    setMsg(t('Replaced {n} item(s)', { n: all.length }));
  };
  const close = () => { setFindMarks(editor, []); setMode(''); editor.commands.focus(); };
  return (
    <div ref={dlg} className="dialog find-dlg" onKeyDown={(e) => { if (e.key === 'Escape') close(); if (e.key === 'Enter') { e.preventDefault(); go(e.shiftKey ? -1 : 1); } }}>
      <div className="dlg-title">{t('Find and Replace')}<button className="x" onClick={close}>✕</button></div>
      <div className="dlg-tabs">
        <button className={mode === 'find' ? 'on' : ''} onClick={() => setMode('find')}>{t('Find')}</button>
        <button className={mode === 'replace' ? 'on' : ''} onClick={() => setMode('replace')}>{t('Replace')}</button>
      </div>
      <label>{t('Find what:')}<span className="find-row"><input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setMsg(''); }} />
        <span className={`find-count ${q && !total ? 'none' : ''}`}>{q ? (total ? `${cur >= 0 ? cur + 1 : '–'}/${total}` : t('No results')) : ''}</span></span></label>
      {mode === 'replace' && <label>{t('Replace with:')}<input value={r} onChange={(e) => setR(e.target.value)} /></label>}
      <div className="find-opts">
        <label className="chk"><input type="checkbox" checked={mc} onChange={(e) => setMc(e.target.checked)} /> {t('Match case')}</label>
        <label className="chk"><input type="checkbox" checked={ww} onChange={(e) => setWw(e.target.checked)} /> {t('Find whole words only')}</label>
      </div>
      <div className="dlg-btns">
        <span className="dlg-msg">{msg}</span>
        {mode === 'replace' && <button className="btn" onClick={replaceOne}>{t('Replace')}</button>}
        {mode === 'replace' && <button className="btn" onClick={replaceAll}>{t('Replace All')}</button>}
        <button className="btn" title={t('Find Previous (Shift+Enter)')} onClick={() => go(-1)}>◀</button>
        <button className="btn primary" onClick={() => go(1)}>{t('Find Next')}</button>
        <button className="btn" onClick={close}>{t('Cancel')}</button>
      </div>
    </div>
  );
}


/* ================= Công cụ Ảnh (Word) ================= */
/** Nút Tùy chọn Bố trí cho ảnh (logo) ở đầu/chân trang đang sửa */
function HfImgLayout({ k, img, contentPx, setImg }: { k: 'header' | 'footer'; img: HFImg; contentPx: number; setImg: (f: (i: HFImg) => HFImg) => void }) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let raf = 0;
    const upd = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setRect(document.querySelector(`.hf[data-hf="${k}"] .hf-img`)?.getBoundingClientRect() ?? null)); };
    upd();
    window.addEventListener('scroll', upd, true); window.addEventListener('resize', upd);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('scroll', upd, true); window.removeEventListener('resize', upd); };
  }, [k, img.w, img.h, img.x, img.y, img.wrap, img.align]);
  const wrap = (img.wrap ?? 'inline') as Wrap;
  return <LayoutOptions rect={rect} wrap={wrap} side={img.align} open={open} setOpen={setOpen}
    onPick={(w) => setImg((i) => {
      const n: HFImg = { ...i, wrap: w };
      if (isFree(w) && !isFree(wrap)) { n.x = i.align === 'right' ? contentPx - i.w : i.align === 'center' ? Math.round((contentPx - i.w) / 2) : 0; n.y = 0; }
      if (isFloat(w) && i.align === 'center') n.align = 'left';
      return n;
    })}
    onSide={isFree(wrap) ? undefined : (s) => setImg((i) => ({ ...i, align: s }))} />;
}

/** Nút Tùy chọn Bố trí cạnh ảnh đang chọn trong thân văn bản */
function BodyImageLayout({ editor }: { editor: Editor }) {
  const [st, setSt] = useState<{ rect: DOMRect; pos: number; wrap: Wrap; side: Side } | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let raf = 0;
    const upd = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (editor.isDestroyed) return;
        const sel = editor.state.selection;
        if (!(sel instanceof NodeSelection) || sel.node.type.name !== 'image') { setSt(null); setOpen(false); return; }
        const dom = editor.view.nodeDOM(sel.from) as HTMLElement | null;
        const el = dom?.querySelector?.('img') ?? dom;
        if (!el?.getBoundingClientRect) { setSt(null); return; }
        const r = el.getBoundingClientRect();
        setSt({ rect: r, pos: sel.from, wrap: (sel.node.attrs.wrap || 'inline') as Wrap, side: (sel.node.attrs.side || 'left') as Side });
      });
    };
    editor.on('transaction', upd);
    window.addEventListener('scroll', upd, true); window.addEventListener('resize', upd);
    upd();
    return () => { cancelAnimationFrame(raf); editor.off('transaction', upd); window.removeEventListener('scroll', upd, true); window.removeEventListener('resize', upd); };
  }, [editor]);
  if (!st) return null;
  // Đổi kiểu bố trí giữ nguyên chỗ ảnh đang hiển thị; Vị trí: căn trái/giữa/phải theo cột (xem imgWrap.tsx)
  return <LayoutOptions rect={st.rect} wrap={st.wrap} side={st.side} open={open} setOpen={setOpen}
    onPick={(w) => setImageWrap(editor.view, st.pos, w)}
    onSide={(s) => setImageSide(editor.view, st.pos, s)} />;
}

function isImageSel(editor: Editor) {
  const sel = editor.state.selection;
  return sel instanceof NodeSelection && sel.node.type.name === 'image';
}
/** Ảnh gốc trước khi chỉnh (để "Đặt lại Ảnh") */
const ORIGINAL = new Map<string, string>();
const PX_CM = 96 / 2.54;

function PictureRibbon({ editor, flash }: { editor: Editor; flash: (m: string) => void }) {
  const sel = editor.state.selection as NodeSelection;
  const node = sel.node;
  const pos = sel.from;
  const attrs = node.attrs as { src: string; alt?: string; width?: number | string | null; height?: number | string | null };
  const [editing, setEditing] = useState<EditMode | null>(null);
  const [lock, setLock] = useState(true);
  const replaceInput = useRef<HTMLInputElement>(null);

  const imgEl = () => {
    const d = editor.view.nodeDOM(pos) as HTMLElement | null;
    return (d?.tagName === 'IMG' ? d : d?.querySelector('img')) as HTMLImageElement | null;
  };
  const curSize = () => {
    const im = imgEl();
    const w = parseFloat(String(attrs.width ?? '')) || im?.offsetWidth || im?.naturalWidth || 100;
    const h = parseFloat(String(attrs.height ?? '')) || im?.offsetHeight || (im?.naturalHeight ? (w * im.naturalHeight) / im.naturalWidth : w);
    return { w, h };
  };
  const sel2 = () => { try { editor.commands.setNodeSelection(pos); } catch { /* đã đổi vị trí */ } };
  const setAttrs = (a: Record<string, unknown>) => { editor.chain().setNodeSelection(pos).updateAttributes('image', a).run(); sel2(); };

  /** Thay ảnh bằng bản đã chỉnh; giữ kích thước hiển thị phù hợp */
  const setPicture = (dataUrl: string, nat: { w: number; h: number }, how: 'keepWidth' | 'swap' | 'fit' = 'keepWidth') => {
    if (!ORIGINAL.has(dataUrl)) ORIGINAL.set(dataUrl, ORIGINAL.get(attrs.src) ?? attrs.src);
    // Giữ nguyên tỉ lệ thu phóng đang hiển thị (ảnh cắt nhỏ lại thì khung nhỏ lại, xoay 90° thì đổi chiều)
    const { w } = curSize();
    const natW = imgEl()?.naturalWidth || nat.w;
    const nw = how === 'keepWidth' && Math.abs(nat.w - natW) < 2 ? w : (w * nat.w) / natW;
    setAttrs({ src: dataUrl, width: Math.round(Math.min(Math.max(nw, 16), 700)), height: null });
  };
  const quick = async (fn: (c: HTMLCanvasElement) => HTMLCanvasElement, how: 'keepWidth' | 'swap' | 'fit' = 'keepWidth') => {
    try {
      const out = fn(await toCanvas(attrs.src));
      setPicture(toDataUrl(out, /^data:image\/png/i.test(attrs.src)), { w: out.width, h: out.height }, how);
    } catch (e) { flash((e as Error).message); }
  };
  const resetPic = () => {
    const orig = ORIGINAL.get(attrs.src);
    if (!orig) { flash(t('This picture has not been changed.')); return; }
    setAttrs({ src: orig, width: null, height: null });
  };
  const replace = (f: File) => {
    const r = new FileReader();
    r.onload = () => { const { w } = curSize(); setAttrs({ src: String(r.result), width: Math.round(w), height: null }); };
    r.readAsDataURL(f);
  };
  const savePic = () => {
    const m = /^data:image\/(\w+)/.exec(attrs.src);
    const a = document.createElement('a');
    a.href = attrs.src; a.download = `${t('Picture')}.${m?.[1] === 'jpeg' ? 'jpg' : m?.[1] ?? 'png'}`; a.click();
  };
  const wrap = ((node.attrs as { wrap?: Wrap }).wrap || 'inline') as Wrap;
  // Ảnh nổi: căn theo cột (Vị trí); ảnh cùng dòng với chữ: căn đoạn chứa ảnh
  const align = (a: 'left' | 'center' | 'right') => {
    if (isAnchored(wrap)) { setImageSide(editor.view, pos, a); return; }
    editor.chain().setNodeSelection(pos).setTextAlign(a).run(); sel2();
  };
  const { w, h } = curSize();
  const setW = (cm: number) => { if (cm > 0) setAttrs({ width: Math.round(cm * PX_CM), height: lock ? null : Math.round(h) }); };
  const setH = (cm: number) => { if (cm > 0) setAttrs(lock ? { width: Math.round((cm * PX_CM * w) / h), height: null } : { height: Math.round(cm * PX_CM), width: Math.round(w) }); };

  return (
    <div className="ribbon-body">
      <input ref={replaceInput} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) replace(f); e.target.value = ''; }} />
      <RG label={t('Adjust')}>
        <RB big title={t('Remove Background')} onClick={() => setEditing('background')}><Ico n="removebg" /></RB>
        <DD big title={t('Corrections')} icon={<Ico n="corrections" />} width={200}>
          {(close) => <>
            <MH>{t('Brightness')} / {t('Contrast')}</MH>
            {([['Brightness +20%', { brightness: 120 }], ['Brightness −20%', { brightness: 80 }], ['Contrast +20%', { contrast: 120 }], ['Contrast −20%', { contrast: 80 }], ['Sharper text (scan)', { contrast: 170, brightness: 110, grayscale: 100 }]] as [string, object][])
              .map(([l, a]) => <MI key={l} onClick={() => { close(); quick((c) => applyAdjust(c, { ...NO_ADJUST, ...a })); }}>{t(l)}</MI>)}
            <div className="msep" />
            <MI onClick={() => { close(); setEditing('adjust'); }}>{t('Picture Corrections Options…')}</MI>
          </>}
        </DD>
        <DD big title={t('Color')} icon={<Ico n="piccolor" />} width={190}>
          {(close) => <>
            {([['Grayscale', { grayscale: 100 }], ['Sepia', { sepia: 85 }], ['Washout', { brightness: 150, contrast: 50 }], ['Black & White', { grayscale: 100, contrast: 250 }], ['Vivid', { saturate: 170 }]] as [string, object][])
              .map(([l, a]) => <MI key={l} onClick={() => { close(); quick((c) => applyAdjust(c, { ...NO_ADJUST, ...a })); }}>{t(l)}</MI>)}
            <div className="msep" />
            <MI onClick={() => { close(); quick((c) => autoRemoveBackground(c, 15)); }}>{t('Set Transparent Background')}</MI>
          </>}
        </DD>
        <div className="rcol">
          <RB title={t('Edit Picture')} label={t('Edit Picture')} onClick={() => setEditing('crop')}><Ico n="editpic" s={16} /></RB>
          <RB title={t('Change Picture')} label={t('Change Picture')} onClick={() => replaceInput.current?.click()}><Ico n="replace2" s={16} /></RB>
          <RB title={t('Reset Picture')} label={t('Reset Picture')} onClick={resetPic}><Ico n="reset" s={16} /></RB>
        </div>
      </RG>
      <RG label={t('Picture Styles')}>
        <div className="pic-styles">
          {PICTURE_STYLES.map((st) => <button key={st.key} className={`pic-style ps-${st.key}`} title={t(st.label)} onMouseDown={(e) => e.preventDefault()}
            onClick={() => quick((c) => applyFrame(c, st.s), 'keepWidth')}><span /></button>)}
        </div>
        <RB big title={t('Annotate')} onClick={() => setEditing('draw')}><Ico n="annotate" /></RB>
      </RG>
      <RG label={t('Arrange')}>
        <DD big title={t('WrapPic')} icon={<span className="wrap-ico"><WrapIco w={wrap === 'inline' ? 'square' : wrap} /></span>} width={210}>
          {(close) => WRAPS.map((w) => (
            <MI key={w} on={wrap === w} icon={<span className="wrap-ico sm"><WrapIco w={w} /></span>} onClick={() => { close(); setImageWrap(editor.view, pos, w); }}>{t(WRAP_LABEL[w])}</MI>
          ))}
        </DD>
        <div className="rcol">
          <RB title={t('Align Left')} label={t('Align Left')} onClick={() => align('left')}><Ico n="alignleft" s={16} /></RB>
          <RB title={t('Center')} label={t('Center')} onClick={() => align('center')}><Ico n="aligncenter" s={16} /></RB>
          <RB title={t('Align Right')} label={t('Align Right')} onClick={() => align('right')}><Ico n="alignright" s={16} /></RB>
        </div>
        <DD big title={t('Rotate')} icon={<Ico n="rotate" />} width={200}>
          {(close) => <>
            <MI icon="⟳" onClick={() => { close(); quick((c) => rotImg(c, 90), 'swap'); }}>{t('Rotate Right 90°')}</MI>
            <MI icon="⟲" onClick={() => { close(); quick((c) => rotImg(c, -90), 'swap'); }}>{t('Rotate Left 90°')}</MI>
            <MI icon="⇅" onClick={() => { close(); quick((c) => flipImg(c, false)); }}>{t('Flip Vertical')}</MI>
            <MI icon="⇋" onClick={() => { close(); quick((c) => flipImg(c, true)); }}>{t('Flip Horizontal')}</MI>
            <div className="msep" />
            <MI onClick={() => { close(); setEditing('rotate'); }}>{t('More Rotation Options…')}</MI>
          </>}
        </DD>
      </RG>
      <RG label={t('Size')}>
        <RB big title={t('Crop')} onClick={() => setEditing('crop')}><Ico n="crop" /></RB>
        <div className="rcol pic-size">
          <label title={t('Height')}>↕ <input type="number" step={0.1} min={0.1} value={(h / PX_CM).toFixed(2)} onChange={(e) => setH(+e.target.value)} /> cm</label>
          <label title={t('Width')}>↔ <input type="number" step={0.1} min={0.1} value={(w / PX_CM).toFixed(2)} onChange={(e) => setW(+e.target.value)} /> cm</label>
          <label className="chk"><input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} /> {t('Lock aspect ratio')}</label>
        </div>
      </RG>
      <RG label={t('Picture')}>
        <div className="rcol">
          <RB title={t('Alt Text')} label={t('Alt Text')} onClick={() => { const v = prompt(t('Describe this picture (for screen readers):'), attrs.alt ?? ''); if (v !== null) setAttrs({ alt: v }); }}><Ico n="alttext" s={16} /></RB>
          <RB title={t('Save as Picture…')} label={t('Save as Picture…')} onClick={savePic}><Ico n="savepic" s={16} /></RB>
          <RB title={t('Delete')} label={t('Delete')} onClick={() => editor.chain().focus().setNodeSelection(pos).deleteSelection().run()}><Ico n="trash" s={16} /></RB>
        </div>
      </RG>
      {editing && <ImageEditor src={attrs.src} initial={editing} onCancel={() => setEditing(null)}
        onDone={(url, nat) => { setEditing(null); setPicture(url, nat, 'fit'); }} />}
    </div>
  );
}


/* ================= Công cụ Ảnh (Excel) ================= */
function B({ ico, label, onClick, on }: { ico: string; label: string; onClick: () => void; on?: boolean }) {
  return <button className={`spb-btn ${on ? 'on' : ''}`} title={label} onMouseDown={(e) => e.preventDefault()} onClick={onClick}><Ico n={ico} s={20} /><span>{label}</span></button>;
}
function SheetPictureBar({ pic, update, alt, onAlt, onDirty, flash }: { pic: FOverGridImage; update: (d: Awaited<ReturnType<ReturnType<FOverGridImage['toBuilder']>['buildAsync']>>) => void; alt: string; onAlt: (v: string) => void; onDirty: () => void; flash: (m: string) => void }) {
  const [editing, setEditing] = useState<EditMode | null>(null);
  const [menu, setMenu] = useState<'' | 'rotate' | 'color' | 'style'>('');
  const src = () => pic.toBuilder().getSource();
  const size = () => { const p = pic.getPlacement() as unknown as { width: number; height: number }; return { w: p.width, h: p.height }; };
  // Đổi ảnh và cỡ trong một lệnh. Không dùng pic.setSource: nó sửa thẳng dữ liệu đang lưu nên Univer thấy "không có gì đổi",
  // ảnh giữ nguyên cỡ (chỉnh màu, cắt đúng tỉ lệ cũ) thì trên trang vẫn hiện hình cũ và Ctrl+Z không trả lại được.
  const replace = async (url: string, w: number, h: number) => {
    update(await pic.toBuilder().setSource(url).setWidth(w).setHeight(h).buildAsync());
    onDirty();
  };
  const apply = async (url: string, nat: { w: number; h: number }, oldNat?: { w: number; h: number }) => {
    const { w, h } = size();
    const scale = oldNat ? w / oldNat.w : Math.sqrt((w * h) / (nat.w * nat.h));
    if (!ORIGINAL.has(url)) ORIGINAL.set(url, ORIGINAL.get(src()) ?? src());
    await replace(url, Math.max(8, Math.round(nat.w * scale)), Math.max(8, Math.round(nat.h * scale)));
  };
  const quick = async (fn: (c: HTMLCanvasElement) => HTMLCanvasElement) => {
    setMenu('');
    try {
      const s = src(); const c = await toCanvas(s); const old = { w: c.width, h: c.height };
      const out = fn(c);
      await apply(toDataUrl(out, /^data:image\/png/i.test(s)), { w: out.width, h: out.height }, old);
    } catch (e) { flash((e as Error).message); }
  };
  const reset = async () => {
    const o = ORIGINAL.get(src());
    if (!o) { flash(t('This picture has not been changed.')); return; }
    const c = await toCanvas(o); const { w } = size();
    await replace(o, Math.round(w), Math.round((w * c.height) / c.width));
  };
  const adj = (a: object) => quick((c) => applyAdjust(c, { ...NO_ADJUST, ...a }));
  return (
    <div className="sheet-picbar" onMouseDown={(e) => e.stopPropagation()}>
      <span className="spb-title">{t('Picture Tools')}</span>
      <B ico="crop" label={t('Crop')} onClick={() => setEditing('crop')} />
      <div className="spb-dd">
        <B ico="rotate" label={t('Rotate')} on={menu === 'rotate'} onClick={() => setMenu(menu === 'rotate' ? '' : 'rotate')} />
        {menu === 'rotate' && <div className="dd-menu spb-menu">
          <MI icon="⟳" onClick={() => quick((c) => rotImg(c, 90))}>{t('Rotate Right 90°')}</MI>
          <MI icon="⟲" onClick={() => quick((c) => rotImg(c, -90))}>{t('Rotate Left 90°')}</MI>
          <MI icon="⇅" onClick={() => quick((c) => flipImg(c, false))}>{t('Flip Vertical')}</MI>
          <MI icon="⇋" onClick={() => quick((c) => flipImg(c, true))}>{t('Flip Horizontal')}</MI>
          <div className="msep" />
          <MI onClick={() => { setMenu(''); setEditing('rotate'); }}>{t('More Rotation Options…')}</MI>
        </div>}
      </div>
      <B ico="removebg" label={t('Remove Background')} onClick={() => setEditing('background')} />
      <B ico="annotate" label={t('Annotate')} onClick={() => setEditing('draw')} />
      <div className="spb-dd">
        <B ico="piccolor" label={t('Color')} on={menu === 'color'} onClick={() => setMenu(menu === 'color' ? '' : 'color')} />
        {menu === 'color' && <div className="dd-menu spb-menu">
          {([['Brightness +20%', { brightness: 120 }], ['Brightness −20%', { brightness: 80 }], ['Contrast +20%', { contrast: 120 }], ['Grayscale', { grayscale: 100 }], ['Sepia', { sepia: 85 }], ['Washout', { brightness: 150, contrast: 50 }], ['Black & White', { grayscale: 100, contrast: 250 }]] as [string, object][])
            .map(([l, a]) => <MI key={l} onClick={() => adj(a)}>{t(l)}</MI>)}
          <div className="msep" />
          <MI onClick={() => quick((c) => autoRemoveBackground(c, 15))}>{t('Set Transparent Background')}</MI>
          <MI onClick={() => { setMenu(''); setEditing('adjust'); }}>{t('Picture Corrections Options…')}</MI>
        </div>}
      </div>
      <div className="spb-dd">
        <B ico="picstyle" label={t('Picture Styles')} on={menu === 'style'} onClick={() => setMenu(menu === 'style' ? '' : 'style')} />
        {menu === 'style' && <div className="dd-menu spb-menu"><div className="pic-styles">
          {PICTURE_STYLES.map((st) => <button key={st.key} className={`pic-style ps-${st.key}`} title={t(st.label)} onClick={() => quick((c) => applyFrame(c, st.s))}><span /></button>)}
        </div></div>}
      </div>
      <B ico="editpic" label={t('Edit Picture')} onClick={() => setEditing('crop')} />
      <B ico="reset" label={t('Reset Picture')} onClick={reset} />
      <B ico="alttext" label={t('Alt Text')} onClick={() => { const v = prompt(t('Describe this picture (for screen readers):'), alt); if (v !== null) onAlt(v); }} />
      <B ico="front" label={t('Bring to Front')} onClick={() => { pic.setFront(); onDirty(); }} />
      <B ico="back" label={t('Send to Back')} onClick={() => { pic.setBack(); onDirty(); }} />
      <B ico="trash" label={t('Delete')} onClick={() => { pic.remove(); onDirty(); }} />
      {editing && <ImageEditor src={src()} initial={editing} onCancel={() => setEditing(null)}
        onDone={(url, nat) => { setEditing(null); apply(url, nat); }} />}
    </div>
  );
}

/* ================= Tiêu đề & Chân trang (Excel) ================= */
function HeaderFooterDialog({ value, onOk, onCancel, sheetName, fileName }: {
  value: PageSetup; onOk: (v: PageSetup, allSheets: boolean) => void; onCancel: () => void; sheetName: string; fileName: string;
}) {
  const [v, setV] = useState<PageSetup>(() => JSON.parse(JSON.stringify(value)));
  const [all, setAll] = useState(true);
  const [focus, setFocus] = useState<{ part: 'header' | 'footer'; pos: 'l' | 'c' | 'r' }>({ part: 'footer', pos: 'c' });
  const refs = useRef<Record<string, HTMLInputElement | null>>({});
  const set = (part: 'header' | 'footer', pos: 'l' | 'c' | 'r', text: string) => setV((x) => ({ ...x, [part]: { ...(x[part] ?? {}), [pos]: text } }));
  const insert = (code: string) => {
    const key = `${focus.part}.${focus.pos}`;
    const el = refs.current[key];
    const cur = v[focus.part]?.[focus.pos] ?? '';
    const a = el?.selectionStart ?? cur.length, b = el?.selectionEnd ?? cur.length;
    set(focus.part, focus.pos, cur.slice(0, a) + code + cur.slice(b));
    setTimeout(() => { el?.focus(); el?.setSelectionRange(a + code.length, a + code.length); }, 0);
  };
  const preset = (part: 'header' | 'footer', text: { l?: string; c?: string; r?: string }) => setV((x) => ({ ...x, [part]: text }));
  const show = (s = '') => s.replace(/&P/g, '1').replace(/&N/g, '3').replace(/&D/g, new Date().toLocaleDateString()).replace(/&T/g, new Date().toLocaleTimeString().slice(0, 5))
    .replace(/&F/g, fileName).replace(/&A/g, sheetName).replace(/&&/g, '&');
  const PRESETS: { label: string; v: { l?: string; c?: string; r?: string } }[] = [
    { label: t('(none)'), v: {} },
    { label: t('Page 1'), v: { c: t('Page') + ' &P' } },
    { label: t('Page 1 of ?'), v: { c: t('Page') + ' &P / &N' } },
    { label: t('Sheet name'), v: { c: '&A' } },
    { label: t('File name'), v: { c: '&F' } },
    { label: t('File name, Page 1, Date'), v: { l: '&F', c: t('Page') + ' &P', r: '&D' } },
  ];
  const Row = ({ part }: { part: 'header' | 'footer' }) => (
    <div className="hf-sec">
      <div className="hf-head">
        <b>{part === 'header' ? t('Header') : t('Footer')}</b>
        <select value="" onChange={(e) => { const p = PRESETS[+e.target.value]; if (p) preset(part, p.v); }}>
          <option value="">{t('Built-in…')}</option>
          {PRESETS.map((p, i) => <option key={i} value={i}>{p.label}</option>)}
        </select>
      </div>
      <div className="hf-fields">
        {(['l', 'c', 'r'] as const).map((pos) => (
          <label key={pos}><span>{pos === 'l' ? t('Left section') : pos === 'c' ? t('Center section') : t('Right section')}</span>
            <input ref={(el) => { refs.current[`${part}.${pos}`] = el; }} value={v[part]?.[pos] ?? ''} onFocus={() => setFocus({ part, pos })}
              onChange={(e) => set(part, pos, e.target.value)} /></label>
        ))}
      </div>
      <div className={`hf-preview ${part}`}>
        <span>{show(v[part]?.l)}</span><span>{show(v[part]?.c)}</span><span>{show(v[part]?.r)}</span>
      </div>
    </div>
  );
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="modal hf-dialog" role="dialog" aria-label={t('Header & Footer')}>
        <div className="modal-title">{t('Header & Footer')} — {t('Page Setup')}</div>
        <div className="modal-body">
          <div className="hf-codes">
            <span>{t('Insert into the selected box:')}</span>
            {HF_CODES.map((c) => <button key={c.code} className="btn" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(c.code)}>{t(c.label)}</button>)}
          </div>
          {Row({ part: 'header' })}
          {Row({ part: 'footer' })}
          <div className="hf-opts">
            <label><input type="checkbox" checked={!!v.differentFirst} onChange={(e) => setV({ ...v, differentFirst: e.target.checked })} /> {t('Different first page')}</label>
            <label><input type="radio" checked={!v.landscape} onChange={() => setV({ ...v, landscape: false })} /> {t('Portrait')}</label>
            <label><input type="radio" checked={!!v.landscape} onChange={() => setV({ ...v, landscape: true })} /> {t('Landscape')}</label>
            <label><input type="checkbox" checked={v.fit ? v.fit === 'cols' : !!v.fitWidth} onChange={(e) => setV({ ...v, fitWidth: e.target.checked, fit: e.target.checked ? 'cols' : 'none', fitW: undefined, fitH: undefined })} /> {t('Fit all columns on one page')}</label>
            <label><input type="checkbox" checked={!!v.gridlines} onChange={(e) => setV({ ...v, gridlines: e.target.checked })} /> {t('Print gridlines')}</label>
            <label><input type="checkbox" checked={!!v.centerH} onChange={(e) => setV({ ...v, centerH: e.target.checked })} /> {t('Center horizontally')}</label>
          </div>
          <div className="muted small">{t('Header, footer and page numbers appear when you print, export to PDF or open the file in Excel.')}</div>
        </div>
        <div className="modal-foot">
          <label className="hf-all"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> {t('Apply to all sheets')}</label>
          <span className="spacer" />
          <button className="btn" onClick={onCancel}>{t('Cancel')}</button>
          <button className="btn primary" onClick={() => onOk(v, all)}>{t('OK')}</button>
        </div>
      </div>
    </div>
  );
}


/* ================= Thước kẻ (như Word) ================= */
const RULER_H = 22;
/** Kéo trên thước: trả về vị trí theo px trang (đã bỏ thu phóng) */
function makeDrag(onMove: (dxPage: number) => void, zoom: number) {
  return (e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation();
    const x0 = e.clientX, y0 = e.clientY;
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    const vertical = target.dataset.axis === 'y';
    // Nghe trên window: phần tử thước có thể bị vẽ lại/thay thế khi đang kéo (nội dung đổi, chia lại trang)
    // thì không nhận được pointerup -> con trỏ ⇔ bị treo mãi. Nhả chuột ở đâu, mất capture, hay rời cửa sổ đều kết thúc kéo.
    const mv = (ev: PointerEvent) => {
      if (!ev.buttons) { up(); return; }
      onMove(((vertical ? ev.clientY - y0 : ev.clientX - x0)) / zoom);
    };
    const up = () => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up); window.removeEventListener('blur', up);
      target.removeEventListener('lostpointercapture', up);
      document.body.classList.remove('ruler-dragging');
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up); window.addEventListener('blur', up);
    target.addEventListener('lostpointercapture', up);
    document.body.classList.add('ruler-dragging');
  };
}
const snapCm = (cm: number) => Math.round(cm * 4) / 4; // bước 0,25 cm như Word

function RulerTicks({ total, origin, axis }: { total: number; origin: number; axis: 'x' | 'y' }) {
  // total, origin theo px trang; số đếm từ mép lề (origin), tăng về hai phía như Word
  const out: ReactNode[] = [];
  const step = CM_PX / 4;
  const n0 = Math.floor(-origin / step), n1 = Math.ceil((total - origin) / step);
  for (let i = n0; i <= n1; i++) {
    const pos = origin + i * step;
    if (pos < 0 || pos > total) continue;
    const st = axis === 'x' ? { left: pos } : { top: pos };
    if (i % 4 === 0) { if (i !== 0) out.push(<span key={i} className="rt-num" style={st}>{Math.abs(i / 4)}</span>); }
    else out.push(<i key={i} className={i % 2 === 0 ? 'rt-mid' : 'rt-small'} style={st} />);
  }
  return <>{out}</>;
}

function HRuler({ editor, pw, zoom, m, onMargin }: { editor: Editor; pw: number; zoom: number; m: PageLayout['margin']; onMargin: (k: 'left' | 'right', cm: number) => void }) {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((x) => x + 1);
    editor.on('selectionUpdate', f); editor.on('transaction', f);
    return () => { editor.off('selectionUpdate', f); editor.off('transaction', f); };
  }, [editor]);
  const [drag, setDrag] = useState<{ k: string; v: number } | null>(null);
  const L = m.left * CM_PX, R = pw - m.right * CM_PX, W = R - L;
  const type = editor.isActive('heading') ? 'heading' : 'paragraph';
  const a = editor.getAttributes(type) as { indent?: number; indentRight?: number; textIndent?: number };
  const ind = a.indent ?? 0, indR = a.indentRight ?? 0, ti = a.textIndent ?? 0;
  const setPara = (v: { indent?: number; indentRight?: number; textIndent?: number }) =>
    editor.chain().updateAttributes('paragraph', v).updateAttributes('heading', v).run();
  const clampPos = (x: number) => Math.max(0, Math.min(W, Math.round(x / (CM_PX / 8)) * (CM_PX / 8)));

  // Lề trái/phải
  const dragMargin = (k: 'left' | 'right') => {
    const start = m[k];
    return makeDrag((dx) => {
      const cm = snapCm(Math.max(0, Math.min((pw / CM_PX) - 2 - (k === 'left' ? m.right : m.left), start + (k === 'left' ? dx : -dx) / CM_PX)));
      setDrag({ k, v: cm });
      onMargin(k, cm);
    }, zoom);
  };
  // Mốc thụt lề
  const dragFirst = makeDrag((dx) => { const p = clampPos(ind + ti + dx); setPara({ textIndent: Math.round(p - ind) }); setDrag({ k: 'first', v: p / CM_PX }); }, zoom);
  const dragHang = makeDrag((dx) => { const p = clampPos(ind + dx); setPara({ indent: Math.round(p), textIndent: Math.round(ind + ti - p) }); setDrag({ k: 'hang', v: p / CM_PX }); }, zoom);
  const dragLeft = makeDrag((dx) => { const p = clampPos(ind + dx); setPara({ indent: Math.round(p) }); setDrag({ k: 'left-ind', v: p / CM_PX }); }, zoom);
  const dragRight = makeDrag((dx) => { const p = clampPos(W - indR + dx); setPara({ indentRight: Math.round(W - p) }); setDrag({ k: 'right-ind', v: (W - p) / CM_PX }); }, zoom);
  const end = () => setTimeout(() => setDrag(null), 0);
  const tip = (k: string, label: string) => drag?.k === k ? `${label}: ${drag.v.toFixed(2)} cm` : label;

  return (
    <div className="ruler-h-wrap" style={{ ['--z' as string]: zoom }}>
      <div className="ruler-h" style={{ width: pw, height: RULER_H }} onPointerUp={end}>
        <div className="r-margin" style={{ left: 0, width: L }} />
        <div className="r-margin" style={{ left: R, width: pw - R }} />
        <RulerTicks total={pw} origin={L} axis="x" />
        <div className="r-mgrip" style={{ left: L - 3 }} title={tip('left', t('Left Margin'))} onPointerDown={dragMargin('left')} />
        <div className="r-mgrip" style={{ left: R - 3 }} title={tip('right', t('Right Margin'))} onPointerDown={dragMargin('right')} />
        <div className="r-ind first" style={{ left: L + ind + ti }} title={tip('first', t('First Line Indent'))} onPointerDown={dragFirst} />
        <div className="r-ind hang" style={{ left: L + ind }} title={tip('hang', t('Hanging Indent'))} onPointerDown={dragHang} />
        <div className="r-ind lbox" style={{ left: L + ind }} title={tip('left-ind', t('Left Indent'))} onPointerDown={dragLeft} />
        <div className="r-ind right" style={{ left: R - indR }} title={tip('right-ind', t('Right Indent'))} onPointerDown={dragRight} />
        {drag && <div className="r-tip" style={{ left: drag.k === 'right' ? R : drag.k === 'right-ind' ? R - indR : drag.k === 'left' ? L : L + (drag.k === 'first' ? ind + ti : ind) }}>{drag.v.toFixed(2)} cm</div>}
      </div>
    </div>
  );
}

function VRuler({ ph, m, onMargin, top = 0 }: { top?: number; ph: number; m: PageLayout['margin']; onMargin: (k: 'top' | 'bottom', cm: number) => void }) {
  const T = m.top * CM_PX, B = ph - m.bottom * CM_PX;
  const zoomOf = (el: HTMLElement | null) => parseFloat(getComputedStyle(el?.closest('.writer-page') ?? document.body).getPropertyValue('--z')) || 1;
  const ref = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ k: 'top' | 'bottom'; v: number } | null>(null);
  const drag = (k: 'top' | 'bottom') => (e: React.PointerEvent) => {
    const start = m[k], z = zoomOf(ref.current);
    return makeDrag((dy) => {
      const cm = snapCm(Math.max(0, Math.min(ph / CM_PX - 3, start + (k === 'top' ? dy : -dy) / CM_PX)));
      setTip({ k, v: cm }); onMargin(k, cm);
    }, z)(e);
  };
  return (
    <div className="ruler-v" ref={ref} style={{ height: ph, top }} onPointerUp={() => setTimeout(() => setTip(null), 0)}>
      <div className="r-margin" style={{ top: 0, height: T }} />
      <div className="r-margin" style={{ top: B, height: ph - B }} />
      <RulerTicks total={ph} origin={T} axis="y" />
      <div className="r-mgrip-y" data-axis="y" style={{ top: T - 3 }} title={t('Top Margin')} onPointerDown={drag('top')} />
      <div className="r-mgrip-y" data-axis="y" style={{ top: B - 3 }} title={t('Bottom Margin')} onPointerDown={drag('bottom')} />
      {tip && <div className="r-tip v" style={{ top: tip.k === 'top' ? T : B }}>{tip.v.toFixed(2)} cm</div>}
    </div>
  );
}

/* ================= Ngăn Dẫn hướng (đề mục) ================= */
/** Các mục của Ngăn Dẫn hướng: tiêu đề (Heading) và đoạn được đánh dấu cấp đề cương */
function outlineOf(editor: Editor) {
  const heads: { pos: number; level: number; text: string }[] = [];
  editor.state.doc.descendants((n, pos) => {
    const text = n.textContent.trim();
    if (text) {
      if (n.type.name === 'heading') heads.push({ pos, level: n.attrs.level as number, text });
      else if (n.type.name === 'paragraph' && n.attrs.outline) heads.push({ pos, level: Math.min(6, n.attrs.outline as number), text });
    }
    return n.type.name !== 'table' && n.type.name !== 'paragraph' && n.type.name !== 'heading';
  });
  return heads;
}

/** Nút ⋮⋮ cạnh đoạn đang trỏ chuột (như WPS): đánh dấu đoạn làm mục H1-H5 (hiện trong Ngăn Dẫn hướng,
 *  giữ nguyên định dạng), bỏ đánh dấu (T), căn lề, mở Ngăn Dẫn hướng. */
function BlockMenu({ editor, navPane, setNavPane }: { editor: Editor; navPane: boolean; setNavPane: (v: boolean) => void }) {
  const [at, setAt] = useState<{ pos: number; x: number; y: number } | null>(null);
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const openRef = useRef(false); openRef.current = open;
  useEffect(() => {
    let raf = 0;
    let clean = () => {};
    const bind = () => {
      const dom = viewDom(editor);
      if (!dom) { raf = requestAnimationFrame(bind); return; }
      const onMove = (e: MouseEvent) => {
        if (openRef.current || e.buttons || editor.isDestroyed) return;
        const el = (e.target as HTMLElement).closest?.('p, h1, h2, h3, h4, h5, h6') as HTMLElement | null;
        if (!el || !dom.contains(el) || el.closest('td, th, li')) return;
        let pos: number;
        try { pos = editor.view.posAtDOM(el, 0) - 1; } catch { return; }
        const node = editor.state.doc.nodeAt(pos);
        if (!node || (node.type.name !== 'paragraph' && node.type.name !== 'heading')) return;
        const r = el.getBoundingClientRect(), cr = dom.getBoundingClientRect();
        const lh = parseFloat(getComputedStyle(el).lineHeight) || 20;
        const pt = parseFloat(getComputedStyle(el).paddingTop) || 0;
        setAt({ pos, x: cr.left - 26, y: r.top + pt + Math.min(lh, r.height) / 2 - 10 });
      };
      const hide = () => { if (!openRef.current) setAt(null); };
      const onKey = () => { if (!openRef.current) setAt(null); };
      dom.addEventListener('mousemove', onMove);
      dom.addEventListener('keydown', onKey);
      window.addEventListener('scroll', hide, true);
      clean = () => { dom.removeEventListener('mousemove', onMove); dom.removeEventListener('keydown', onKey); window.removeEventListener('scroll', hide, true); };
    };
    bind();
    return () => { cancelAnimationFrame(raf); clean(); };
  }, [editor]);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) { setOpen(false); setAt(null); } };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); setAt(null); } };
    setTimeout(() => document.addEventListener('mousedown', off));
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  if (!at) return null;
  const node = editor.state.doc.nodeAt(at.pos);
  if (!node) return null;
  const cur = node.type.name === 'heading' ? -1 : Number(node.attrs.outline) || 0;
  const align = (node.attrs.textAlign as string) || 'left';
  const apply = (f: (tr: import('@tiptap/pm/state').Transaction) => void) => {
    const tr = editor.state.tr; f(tr); editor.view.dispatch(tr); editor.view.focus();
  };
  const setLevel = (lv: number) => apply((tr) => {
    const n = tr.doc.nodeAt(at.pos)!;
    if (n.type.name === 'heading') {
      // Tiêu đề kiểu Heading: T = về đoạn thường; Hn = đổi cấp
      if (lv) tr.setNodeMarkup(at.pos, undefined, { ...n.attrs, level: lv });
      else tr.setNodeMarkup(at.pos, editor.schema.nodes.paragraph, { ...n.attrs, level: undefined, outline: 0 });
    } else tr.setNodeMarkup(at.pos, undefined, { ...n.attrs, outline: lv });
  });
  const setAlign = (a: string) => apply((tr) => { const n = tr.doc.nodeAt(at.pos)!; tr.setNodeMarkup(at.pos, undefined, { ...n.attrs, textAlign: a === 'left' ? null : a }); });
  const lvOn = (lv: number) => (node.type.name === 'heading' ? node.attrs.level === lv : cur === lv);
  return (
    <>
      <button className={`blk-handle ${open ? 'on' : ''}`} style={{ left: at.x, top: at.y }} title={t('Mark as heading / paragraph options')}
        onMouseDown={(e) => { e.preventDefault(); setOpen(!open); }}>⋮⋮</button>
      {open && (
        <div ref={menuRef} className="blk-menu" style={{ left: at.x, top: at.y + 24 }}>
          <div className="blk-row">
            <button className={!lvOn(1) && !lvOn(2) && !lvOn(3) && !lvOn(4) && !lvOn(5) && cur <= 0 && node.type.name !== 'heading' ? 'on' : ''} title={t('Body text (not in Navigation Pane)')} onClick={() => setLevel(0)}>T</button>
            {[1, 2, 3, 4, 5].map((lv) => (
              <button key={lv} className={lvOn(lv) ? 'on' : ''} title={t('Heading level {n} (shown in Navigation Pane)', { n: lv })} onClick={() => setLevel(lv)}>H<sub>{lv}</sub></button>
            ))}
          </div>
          <div className="blk-row">
            {(['left', 'center', 'right', 'justify'] as const).map((a) => (
              <button key={a} className={align === a ? 'on' : ''} title={t({ left: 'Align Text Left', center: 'Center', right: 'Align Text Right', justify: 'Justify' }[a])} onClick={() => setAlign(a)}>
                <svg viewBox="0 0 16 16" width="15" height="15"><path d={a === 'left' ? 'M2 3h12M2 6.5h8M2 10h12M2 13.5h8' : a === 'center' ? 'M2 3h12M4 6.5h8M2 10h12M4 13.5h8' : a === 'right' ? 'M2 3h12M6 6.5h8M2 10h12M6 13.5h8' : 'M2 3h12M2 6.5h12M2 10h12M2 13.5h12'} stroke="#333" strokeWidth="1.4" /></svg>
              </button>
            ))}
          </div>
          <div className="blk-sep" />
          <button className="blk-item" onClick={() => { setNavPane(!navPane); setOpen(false); setAt(null); }}>
            <svg viewBox="0 0 16 16" width="15" height="15"><path d="M2 3h4M2 7h4M2 11h4M8 3h6M8 7h6M8 11h6" stroke="#333" strokeWidth="1.4" /></svg>
            {t(navPane ? 'Hide Navigation Pane' : 'Show Navigation Pane')}
          </button>
        </div>
      )}
    </>
  );
}

function NavPane({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [, force] = useState(0);
  const [q, setQ] = useState('');
  useEffect(() => {
    const f = () => force((x) => x + 1);
    editor.on('update', f); editor.on('selectionUpdate', f);
    return () => { editor.off('update', f); editor.off('selectionUpdate', f); };
  }, [editor]);
  const heads = outlineOf(editor);
  const sel = editor.state.selection.from;
  let cur = -1; heads.forEach((h, i) => { if (h.pos <= sel) cur = i; });
  const go = (pos: number) => {
    editor.chain().focus().setTextSelection(pos + 1).run();
    const dom = editor.view.nodeDOM(pos) as HTMLElement | null;
    // Cuộn cho mục nằm ngay dưới thước kẻ (thước dính trên cùng, scrollIntoView sẽ để mục bị che)
    const cv = dom?.closest('.writer-canvas') as HTMLElement | null;
    if (dom && cv) {
      const ruler = cv.querySelector('.ruler-h-wrap') as HTMLElement | null;
      const off = (ruler?.offsetHeight ?? 0) + 16;
      cv.scrollTo({ top: cv.scrollTop + dom.getBoundingClientRect().top - cv.getBoundingClientRect().top - off, behavior: 'smooth' });
    } else dom?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  const ql = q.trim().toLowerCase();
  return (
    <aside className="nav-pane">
      <div className="nav-head"><b>{t('Navigation')}</b><button className="x" title={t('Close')} onClick={onClose}>✕</button></div>
      <input className="nav-search" placeholder={t('Search document')} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="nav-list">
        {heads.length === 0 && <div className="muted nav-empty">{t('Use Heading styles (Heading 1, 2, 3) to see an outline of your document here.')}</div>}
        {heads.filter((h) => !ql || h.text.toLowerCase().includes(ql)).map((h) => (
          <button key={h.pos} className={`nav-item lv${h.level} ${heads[cur]?.pos === h.pos ? 'on' : ''}`} title={h.text} onClick={() => go(h.pos)}>{h.text}</button>
        ))}
      </div>
    </aside>
  );
}
