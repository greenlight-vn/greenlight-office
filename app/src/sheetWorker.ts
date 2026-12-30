// Luồng phụ (Web Worker) tính công thức cho trình soạn Bảng tính.
// Tệp có hàng chục nghìn công thức (SUMIFS, INDEX/MATCH theo tên vùng...) mất hàng chục giây để Univer
// dựng cây phụ thuộc và tính lại: chạy ở đây để bảng tính hiện ra và dùng được ngay với giá trị đã lưu trong tệp,
// kết quả mới được gửi về khi tính xong.
import { createUniver } from '@univerjs/presets';
import { UniverSheetsCoreWorkerPreset } from '@univerjs/preset-sheets-core/worker';
import { UniverSheetsFilterWorkerPreset } from '@univerjs/preset-sheets-filter/worker';
import { patchUniverFormulaInput } from './formulaInput';
import { patchUniverFunctions } from './univerFunctionPatch';
import { patchUniverRTree } from './univerPatch';

patchUniverRTree();
patchUniverFormulaInput();
patchUniverFunctions();

createUniver({ presets: [UniverSheetsCoreWorkerPreset(), UniverSheetsFilterWorkerPreset()] });
