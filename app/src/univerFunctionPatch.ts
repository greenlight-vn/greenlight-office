// Vá các hàm tính của Univer 1.6.x (chạy ở nơi tính công thức: luồng phụ, hoặc luồng giao diện khi tắt luồng phụ):
// - Một hàm gõ thiếu đối số có thể ném lỗi (vd =SWITCH()), và cả bảng tính ngừng tính từ đó. Nay ô đó báo #VALUE!, các ô khác tính bình thường.
// - TRUNC sai với số âm: TRUNC(-8) ra -7, TRUNC(-100;2) ra -99.99. ROUNDDOWN cắt bỏ đúng như TRUNC của Excel nên dùng chung.
// - ROUND/ROUNDUP/ROUNDDOWN với số lớn và nhiều chữ số lẻ dư sai số: ROUNDUP(123456789012;5) ra 123456789011.99998. Giữ 15 chữ số như Excel.
import { ErrorType, ErrorValueObject, FunctionService, NumberValueObject } from '@univerjs/engine-formula'; // không lấy từ preset-sheets-core: luồng phụ sẽ kéo theo cả giao diện

type Value = { isNumber?(): boolean; isArray?(): boolean; isError?(): boolean; getValue(): unknown; getPattern?(): string; setPattern?(p: string): void };
type Executor = { name: string; calculate(...a: unknown[]): Value; calculateAst?(...a: unknown[]): Value };
type Service = { registerExecutors(...f: Executor[]): void; getExecutor(name: string): Executor | undefined };

const ROUNDING = new Set(['ROUND', 'ROUNDUP', 'ROUNDDOWN']);
const done = new WeakSet<Executor>();

function digits15(out: Value): Value {
  if (!out?.isNumber?.()) return out;
  const v = Number(out.getValue()), w = Number(v.toPrecision(15));
  if (!Number.isFinite(v) || w === v) return out;
  const fixed = NumberValueObject.create(w) as unknown as Value, pattern = out.getPattern?.();
  if (pattern) fixed.setPattern?.(pattern);
  return fixed;
}

let patched = false;
export function patchUniverFunctions() {
  if (patched) return;
  patched = true;
  const S = (FunctionService as unknown as { prototype: Service }).prototype;
  if (typeof S?.registerExecutors !== 'function') { console.warn('univer function patch skipped'); return; }
  const register = S.registerExecutors;
  S.registerExecutors = function (...list) {
    for (const f of list) {
      if (done.has(f)) continue;
      done.add(f);
      const safe = (run: (...a: unknown[]) => Value) => (...a: unknown[]) => {
        try { return run.apply(f, a); } catch (e) { console.warn('formula', f.name, e); return ErrorValueObject.create(ErrorType.VALUE) as unknown as Value; }
      };
      const calc = f.calculate;
      if (f.name === 'TRUNC') {
        const roundDown = () => this.getExecutor('ROUNDDOWN');
        f.calculate = safe((n, d) => (roundDown()?.calculate(n, d ?? NumberValueObject.create(0)) ?? calc.call(f, n, d)));
      } else if (ROUNDING.has(f.name)) f.calculate = safe((...a) => digits15(calc.apply(f, a)));
      else if (typeof calc === 'function') f.calculate = safe(calc);
      if (typeof f.calculateAst === 'function') f.calculateAst = safe(f.calculateAst);
    }
    return register.apply(this, list);
  };
}
