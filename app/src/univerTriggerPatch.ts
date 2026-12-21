// Chỉ dùng ở luồng giao diện (bộ điều phối lệnh tính công thức chạy ở đây, kể cả khi tính ở luồng phụ)
import { FormulaCalculationTriggerService, mergeDirtyData } from '@univerjs/preset-sheets-core';

// Lần tính lại toàn bộ khi mở tệp (forceCalculation) bị ngắt mỗi khi có thay đổi mới (định dạng có điều kiện, xác thực
// dữ liệu vừa đăng ký, người dùng sửa ô...) rồi chạy lại từ đầu: tệp lớn mất gấp đôi, gấp ba thời gian. Lần tính toàn bộ
// đã tính mọi công thức nên không cần dừng: giữ thay đổi mới lại và tính phần đó ngay sau khi xong.
type Trigger = {
  _flush(): void; _executionInProgress: boolean; _runningDirtyData?: { forceCalculation?: boolean };
  _waitingCommandQueue: unknown[]; _timer?: unknown; _pendingDirtyData: unknown; _hasPendingCalculation: boolean;
  _generateDirty(c: unknown[]): unknown;
};
let doneTrigger = false;
export function patchUniverFormulaTrigger() {
  if (doneTrigger) return;
  doneTrigger = true;
  const T = (FormulaCalculationTriggerService as unknown as { prototype: Trigger }).prototype;
  if (typeof T?._flush !== 'function' || typeof T._generateDirty !== 'function' || typeof mergeDirtyData !== 'function') { console.warn('univer trigger patch skipped'); return; }
  const flush = T._flush;
  T._flush = function () {
    if (!this._executionInProgress || !this._runningDirtyData?.forceCalculation || !Array.isArray(this._waitingCommandQueue)) return flush.call(this);
    const commands = this._waitingCommandQueue;
    this._waitingCommandQueue = [];
    this._timer = undefined;
    if (!commands.length) return;
    this._pendingDirtyData = mergeDirtyData(this._pendingDirtyData as never, this._generateDirty(commands) as never);
    this._hasPendingCalculation = true;
  };
}
