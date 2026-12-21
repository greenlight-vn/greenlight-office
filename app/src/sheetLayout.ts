// Bố cục trang tính sau khi mở tệp
import { ICommandService, type Injector, type IWorkbookData } from '@univerjs/presets';
import { SheetInterceptorService } from '@univerjs/preset-sheets-core';

/**
 * Tự giãn chiều cao các dòng có chữ ngắt dòng mà tệp không lưu chiều cao (Excel làm vậy khi mở tệp),
 * để chữ nhiều dòng không bị chồng lên dòng dưới. Danh sách dòng do readWorkbook ghi vào custom.glAutoRows.
 * Chạy thẳng các mutation nên không vào lịch sử Hoàn tác và không làm tệp thành "đã sửa".
 */
export function autoFitRows(injector: Injector, unitId: string, data: IWorkbookData) {
  const sis = injector.get(SheetInterceptorService);
  const cmd = injector.get(ICommandService);
  for (const id of data.sheetOrder) {
    const sh = data.sheets[id] as { columnCount?: number; custom?: { glAutoRows?: [number, number][] } } | undefined;
    const runs = sh?.custom?.glAutoRows;
    if (!runs?.length) continue;
    const endColumn = Math.max(0, (sh?.columnCount ?? 26) - 1);
    const ranges = runs.map(([startRow, endRow]) => ({ startRow, endRow, startColumn: 0, endColumn }));
    try {
      const { redos } = sis.generateMutationsOfAutoHeight({ unitId, subUnitId: id, ranges, autoHeightRanges: ranges });
      for (const m of redos) cmd.syncExecuteCommand(m.id, m.params);
    } catch (e) { console.warn('auto row height', e); }
  }
}
