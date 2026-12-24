// Tệp vừa mở vào thẳng trình soạn hay hiện ở dạng xem trước.
//
// App máy tính: mở là sửa được ngay, không còn bước "Cho phép Soạn thảo" (trước đây Văn bản phải nạp lõi hai lần:
// một lần để xem, một lần nữa khi bấm nút). Chỉ còn xem trước khi trình soạn chưa giữ được đúng bản gốc:
//   - Văn bản khi máy không có lõi ONLYOFFICE (bản web): trình soạn cũ có thể làm gọn bố cục phức tạp;
//   - Trình chiếu có bảng, biểu đồ, SmartArt hoặc đối tượng nhúng: trình soạn chưa vẽ được các đối tượng này;
//   - tệp .txt/.log/.md và định dạng cũ .ppt/.odp (phải đổi sang định dạng khác mới sửa được).
// App di động (mobile/, vỏ đặt window.__GL_MOBILE__): luôn xem trước, bấm Chỉnh sửa mới vào trình soạn.
import type { FormatInfo } from './formats';
import { formatOf } from './formats';
import { isOoWriter, ooInfo, preloadOnlyoffice, prepareWriter, usingClassicWriter } from './onlyoffice';
import { prewarmSheetParser } from './sheetParse';
import { prewarmPdf } from './viewers';

const IS_MOBILE = !!(window as unknown as { __GL_MOBILE__?: unknown }).__GL_MOBILE__;

/** Trang chiếu có khung đồ hoạ (bảng, biểu đồ, SmartArt, đối tượng nhúng): chỉ bộ xem vẽ được, trình soạn sẽ bỏ qua. */
async function pptxHasFrames(data: ArrayBuffer): Promise<boolean> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(data);
  const slides = Object.keys(zip.files).filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p));
  const found = await Promise.all(slides.map(async (p) => (await zip.file(p)!.async('string')).includes('<p:graphicFrame')));
  return found.includes(true);
}

/** true: mở thẳng vào trình soạn. Bảng tính luôn mở bằng trình soạn nên không qua đây. */
export async function opensForEditing(fmt: FormatInfo, data: ArrayBuffer): Promise<boolean> {
  if (IS_MOBILE) return false;
  try {
    if (isOoWriter(fmt)) return !usingClassicWriter() && !!(await ooInfo());
    if (fmt.engine === 'pptx') return !(await pptxHasFrames(data));
  } catch { /* không đọc được: để dạng xem trước lo phần báo lỗi */ }
  return false;
}

/** Vừa bấm mở một tệp, nội dung còn đang được đọc: khởi động ngay phần trình soạn tệp đó cần. */
export function warmUpFor(fmt: FormatInfo) {
  if (IS_MOBILE) return;
  if (isOoWriter(fmt)) void prepareWriter(true);
  else if (fmt.engine === 'sheet') prewarmSheetParser();
  else if (fmt.engine === 'pdf') prewarmPdf();
}

/**
 * Nạp sẵn những phần nặng của trình soạn để lần mở tệp đầu tiên không phải chờ tải mã.
 * - Ngay khi app hiện: dò lõi ONLYOFFICE và nạp api.js của lõi (nhẹ, tệp Văn bản nào cũng cần).
 * - Ngay sau đó, lúc app rảnh, lần lượt từng việc để không làm khựng màn hình: mã trình soạn Bảng tính, luồng đọc
 *   bảng tính, luồng đọc PDF, rồi khung trình soạn Văn bản (phần tốn thời gian nhất khi mở .docx, xem ooFrames.ts).
 *   Bỏ qua nếu người dùng đã mở tệp (bấm đúp trong Explorer): lúc đó máy đang bận dựng tài liệu, nạp thêm chỉ làm
 *   tệp ấy hiện chậm hơn.
 * recent: tên các tệp mở gần đây. Người dùng chỉ làm việc với Excel, PDF thì không dựng khung Văn bản cho đỡ tốn bộ nhớ.
 */
export function warmUpEditors(loadEditors: () => Promise<unknown>, busy: () => boolean, recent: () => string[]) {
  if (IS_MOBILE) return;
  void ooInfo().then((i) => { if (i) preloadOnlyoffice(); });
  const idle = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback
    ?? ((f: () => void) => setTimeout(f, 200));
  const names = recent();
  const usesWriter = !names.length || names.some((n) => { const f = formatOf(n); return !!f && isOoWriter(f); });
  const jobs: (() => unknown)[] = [loadEditors, prewarmSheetParser, prewarmPdf, ...(usesWriter ? [() => prepareWriter()] : [])];
  const next = () => {
    const job = jobs.shift();
    if (!job) return;
    idle(() => {
      if (busy()) return;
      void Promise.resolve().then(job).catch(() => {}).then(() => setTimeout(next, 150));
    }, { timeout: 1500 });
  };
  setTimeout(next, 400);
}
