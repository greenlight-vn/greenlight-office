// Đọc tệp bảng tính ở luồng phụ (sheetParseWorker.ts). Luồng được dựng sẵn lúc app rảnh, dùng một lần rồi bỏ.
import type { WorkBook } from 'xlsx';
import type { IWorkbookData } from '@univerjs/presets';
import type { CellComment } from './sheetio';
import { lang, t } from './i18n';

export type ParsedSheet = { wb: IWorkbookData; comments: CellComment[] };
type Results = { workbook: ParsedSheet; text: string; book: WorkBook };
type Op = keyof Results;
export type ParseJob = { op: Op; data: ArrayBuffer; name: string };
export type ParseReply = { ready: true } | { ok: true; result: Results[Op] } | { ok: false; error: string };

/** Quá thời gian này coi như tệp hỏng hoặc quá phức tạp: dừng đọc, báo lỗi (app vẫn dùng bình thường) */
const LIMIT_MS = 180_000;
/** Luồng phụ không chạy được trên máy này (khác với đọc tệp bị lỗi) */
class NoWorker extends Error {}

type Slot = { worker: Worker; ready: Promise<void> };
let spare: Slot | null = null;

function start(): Slot {
  // name: luồng phụ không có localStorage, nhận ngôn ngữ giao diện qua tên (lang.ts)
  const worker = new Worker(new URL('./sheetParseWorker.ts', import.meta.url), { type: 'module', name: lang });
  const ready = new Promise<void>((resolve, reject) => {
    const tm = setTimeout(() => reject(new NoWorker('timeout')), 20_000);
    worker.addEventListener('message', () => { clearTimeout(tm); resolve(); }, { once: true });
    worker.addEventListener('error', (e) => { clearTimeout(tm); reject(new NoWorker(e.message)); }, { once: true });
  });
  ready.catch(() => {});
  return { worker, ready };
}
/** Dựng sẵn luồng đọc cho tệp kế tiếp */
export function prewarmSheetParser() { try { spare ??= start(); } catch { /* máy không cho tạo luồng phụ */ } }

/** Luồng dựng sẵn có thể đã hỏng từ trước (máy bận lúc khởi động): thử lại một lần với luồng mới */
async function run<K extends Op>(op: K, data: ArrayBuffer, name: string): Promise<Results[K]> {
  const hadSpare = !!spare;
  try { return await runOnce(op, data, name); } catch (e) {
    if (!(e instanceof NoWorker) || !hadSpare) throw e;
    return runOnce(op, data, name);
  }
}
async function runOnce<K extends Op>(op: K, data: ArrayBuffer, name: string): Promise<Results[K]> {
  let slot: Slot;
  try { slot = spare ?? start(); } catch (e) { throw new NoWorker(String(e)); }
  spare = null;
  const { worker, ready } = slot;
  try {
    await ready;
    return await new Promise<Results[K]>((resolve, reject) => {
      const tooHard = () => reject(new Error(t('This spreadsheet is damaged or too complex to open.')));
      const tm = setTimeout(tooHard, LIMIT_MS);
      worker.onmessage = (e: MessageEvent<ParseReply>) => {
        const m = e.data;
        if (!('ok' in m)) return;
        clearTimeout(tm);
        if (m.ok) resolve(m.result as Results[K]); else reject(new Error(m.error));
      };
      // Luồng chết giữa chừng (vd. hết bộ nhớ): không đọc lại trên luồng giao diện vì sẽ làm treo cả app
      worker.onerror = () => { clearTimeout(tm); tooHard(); };
      worker.postMessage({ op, data, name } satisfies ParseJob);
    });
  } finally {
    worker.terminate();
    setTimeout(prewarmSheetParser, 1500);
  }
}

const early = new WeakMap<ArrayBuffer, Promise<ParsedSheet>>();
/** Đọc sổ để đưa vào trình soạn. Gọi sớm (ngay khi có nội dung tệp) thì trình soạn dùng lại đúng lần đọc đó. */
export function parseSheet(data: ArrayBuffer, name: string): Promise<ParsedSheet> {
  let job = early.get(data);
  if (!job) {
    job = run('workbook', data, name).catch(async (e: unknown) => {
      if (!(e instanceof NoWorker)) throw e;
      console.warn('sheet parser worker', e);
      const { readWorkbook } = await import('./sheetio');
      const comments: CellComment[] = [];
      return { wb: readWorkbook(data, name, comments), comments };
    });
    early.set(data, job);
    job.catch(() => {});
  }
  return job;
}
/** Bỏ kết quả đã dùng: Univer sửa thẳng vào dữ liệu sổ nên không dùng lại được cho lần mở sau */
export function forgetParsed(data: ArrayBuffer) { early.delete(data); }

/** Nội dung mọi trang tính dạng CSV (tệp đính kèm gửi Trợ lý AI) */
export const sheetText = (data: ArrayBuffer, name: string) => run('text', data, name).catch(async (e: unknown) => {
  if (!(e instanceof NoWorker)) throw e;
  return (await import('./sheetio')).bookText(data);
});
/** Sổ của SheetJS cho trình xem đơn giản */
export const readBook = (data: ArrayBuffer) => run('book', data, '').catch(async (e: unknown) => {
  if (!(e instanceof NoWorker)) throw e;
  return (await import('./sheetio')).readBookSync(data);
});
