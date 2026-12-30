// Công thức gõ theo kiểu Excel trên máy Windows đặt vùng Việt Nam: đối số cách nhau bằng dấu ; và số thập phân
// dùng dấu phẩy, vd =ROUND(A1;0) hoặc =ROUND(1234,567;2). Univer chỉ hiểu kiểu gốc (=ROUND(1234.567,2)) nên trước đây
// báo #N/A, #NAME?. Ở đây:
// - lexer của Univer đọc được dấu ; (gợi ý đối số, tô màu vùng, tính toán);
// - công thức luôn được LƯU theo kiểu gốc, nên tệp .xlsx mở bằng Excel, WPS ở máy nào cũng đúng.
// Mọi phép đổi đều thay một ký tự bằng một ký tự: vị trí con trỏ và vị trí tham chiếu không lệch.
import { LexerTreeBuilder } from '@univerjs/engine-formula'; // không lấy từ preset-sheets-core: luồng phụ sẽ kéo theo cả giao diện
import { canonicalFormula } from './formulaText';

type Node = string | { token: string };
type Lexer = { _nodeMaker(f: string, ...rest: unknown[]): unknown; sequenceNodesBuilder(f: string): Node[] | undefined };
let patched = false;
/** Cho lexer của Univer đọc dấu ; (gọi ở cả luồng giao diện lẫn luồng tính công thức) */
export function patchUniverFormulaInput(loose = false) {
  if (patched) return;
  patched = true;
  const L = (LexerTreeBuilder as unknown as { prototype: Lexer }).prototype;
  if (typeof L?._nodeMaker !== 'function' || typeof L.sequenceNodesBuilder !== 'function') { console.warn('univer formula input patch skipped'); return; }
  const make = L._nodeMaker, seq = L.sequenceNodesBuilder;
  L._nodeMaker = function (f, ...rest) { return make.call(this, canonicalFormula(f, loose), ...rest); };
  // Khi bấm chọn ô lúc đang gõ, Univer ghép lại công thức từ các mảnh này: trả đúng dấu ; người dùng đã gõ,
  // để số thập phân dấu phẩy gõ tiếp sau đó vẫn được hiểu đúng
  L.sequenceNodesBuilder = function (f) {
    const nodes = seq.call(this, f);
    if (!nodes || typeof f !== 'string' || !f.includes(';')) return nodes;
    let at = f[0] === '=' ? 1 : 0;
    return nodes.map((n) => {
      const from = at;
      at += typeof n === 'string' ? n.length : n.token.length;
      return n === ',' && f[from] === ';' ? ';' : n;
    });
  };
}

type CellMatrix = Record<string, Record<string, { f?: string | null } | null | undefined> | null | undefined>;
type Rule = { formula1?: string; formula2?: string };
type Commands = { beforeCommandExecuted(fn: (c: { id: string; params?: unknown }) => void): { dispose(): void } };
/** Đổi công thức về kiểu gốc ngay trước khi ghi vào sổ, dù nhập bằng cách nào: gõ, dán, AI ghi, xác thực dữ liệu, tên vùng */
export function installFormulaInput(commands: Commands, loose = false) {
  const fix = (o: object | null | undefined, k: string) => {
    const r = o as Record<string, unknown> | null | undefined;
    if (typeof r?.[k] === 'string') { const v = canonicalFormula(r[k] as string, loose); if (v !== r[k]) r[k] = v; }
  };
  return commands.beforeCommandExecuted(({ id, params }) => {
    if (!params || typeof params !== 'object') return;
    if (id === 'sheet.mutation.set-range-values') {
      if ('sourceFormulaData' in params) return; // kết quả tính, không phải nội dung nhập
      for (const row of Object.values((params as { cellValue?: CellMatrix }).cellValue ?? {})) for (const cell of Object.values(row ?? {})) if (cell?.f) fix(cell, 'f');
    } else if (id === 'formula.mutation.set-defined-name') fix(params, 'formulaOrRefString');
    else if (id === 'data-validation.mutation.addRule' || id === 'data-validation.mutation.updateRule') {
      const p = params as { rule?: Rule | Rule[]; payload?: { payload?: Rule } };
      for (const r of [p.rule, p.payload?.payload].flat()) { fix(r, 'formula1'); fix(r, 'formula2'); }
    } else if (id === 'sheet.mutation.add-conditional-rule' || id === 'sheet.mutation.set-conditional-rule') {
      const r = (params as { rule?: { rule?: { value?: unknown } } }).rule?.rule;
      fix(r, 'value'); fix(r?.value as object, 'value');
    }
  });
}

type EditCell = { v?: unknown; t?: number; f?: string | null } | null | undefined;
type EditContext = { row: number; col: number; worksheet: { getCellRaw(r: number, c: number): EditCell } };
type EditHandler = (v: EditCell, ctx: EditContext, next: (v: EditCell) => EditCell) => EditCell;
/**
 * Bảng tính đọc số nhập vào ô theo kiểu Việt Nam (dấu phẩy là thập phân, dấu chấm là hàng nghìn), nhưng khi mở ô để sửa
 * Univer lại đưa ra "2.5": sửa thành "2.55" rồi Enter thì thành 255. Đưa ra "2,5" cho khớp với cách đọc.
 */
export function installDecimalEdit(interceptors: { writeCellInterceptor: { intercept(point: unknown, o: { priority: number; handler: EditHandler }): () => void } }, point: unknown) {
  return interceptors.writeCellInterceptor.intercept(point, {
    priority: -0.5, // sau phần định dạng số (0: đổi 0.125 thành "12.5%"), trước bộ mặc định kết thúc chuỗi (-1)
    handler: (value, ctx, next) => {
      const raw = ctx.worksheet.getCellRaw(ctx.row, ctx.col);
      if (!value || value.f || raw?.f || typeof raw?.v !== 'number' || !/^-?\d+\.\d+(e[-+]?\d+)?%?$/i.test(String(value.v))) return next(value);
      return next({ ...value, v: String(value.v).replace('.', ',') });
    },
  });
}
