// Luồng phụ (Web Worker) đọc tệp bảng tính: giải nén và phân tích .xlsx/.xls/.csv mất từ vài trăm mili giây tới vài giây,
// chạy ở đây thì cửa sổ app không bị đứng. Mỗi luồng chỉ đọc một tệp rồi được bỏ đi (sheetParse.ts), nên tệp hỏng
// hay tệp cố ý phá không ảnh hưởng tới app và tới các tệp khác.
import { bookText, readBookSync, readWorkbook, type CellComment } from './sheetio';
import type { ParseJob, ParseReply } from './sheetParse';

const send = (m: ParseReply) => postMessage(m);

addEventListener('message', (e: MessageEvent<ParseJob>) => {
  const { op, data, name } = e.data;
  try {
    if (op === 'workbook') {
      const comments: CellComment[] = [];
      send({ ok: true, result: { wb: readWorkbook(data, name, comments), comments } });
    } else if (op === 'text') {
      send({ ok: true, result: bookText(data) });
    } else {
      send({ ok: true, result: readBookSync(data) });
    }
  } catch (err) { send({ ok: false, error: String((err as Error)?.message || err) }); }
});
send({ ready: true });
