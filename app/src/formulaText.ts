// Đổi công thức gõ kiểu Excel Việt Nam (dấu ; và số thập phân dấu phẩy) về kiểu gốc. Không phụ thuộc Univer để luồng đọc tệp dùng được.
const ONE_ARG = new Set('ABS INT EVEN ODD SIGN SQRT SQRTPI EXP LN LOG10 FACT RADIANS DEGREES SIN COS TAN ASIN ACOS ATAN SINH COSH TANH'.split(' '));
const DIGIT = /[0-9]/, WORD = /[\p{L}\p{N}_.$!:\\]/u;

/**
 * Đổi công thức kiểu Việt Nam về kiểu gốc. Giữ nguyên chữ trong "...", tên trang trong '...', tham chiếu bảng [...] và mảng {...}.
 * - Có dấu ; ngăn đối số: ; thành dấu phẩy, dấu phẩy giữa hai chữ số thành dấu chấm thập phân.
 *   Nếu vừa có ; vừa có dấu phẩy ngăn đối số, và còn dấu phẩy giữa hai chữ số thì không đoán được: để nguyên (ô báo lỗi, không ra số sai).
 * - Không có dấu ; và `loose` (giao diện tiếng Việt): chỉ đổi dấu phẩy ở chỗ không thể là dấu ngăn đối số: ngoài mọi hàm (=A1*1,1)
 *   hoặc trong hàm chỉ nhận một đối số (=INT(8,9)).
 */
export function canonicalFormula(f: string, loose = false): string {
  if (typeof f !== 'string' || f[0] !== '=' || !(f.includes(';') || (loose && f.includes(',')))) return f;
  const semis: number[] = [], decimals: number[] = [], commas: number[] = [], outside: number[] = [];
  const calls: string[] = []; // ngoặc đang mở: tên hàm, '' = ngoặc thường
  for (let i = 1; i < f.length; i++) {
    const c = f[i];
    if (c === '"' || c === "'") {
      const end = f.indexOf(c, i + 1); // "" trong chuỗi: đọc tiếp như một chuỗi mới, kết quả như nhau
      if (end < 0) break;
      i = end;
    } else if (c === '[' || c === '{') {
      const close = c === '[' ? ']' : '}';
      let depth = 1;
      for (i++; i < f.length; i++) {
        if (f[i] === '"' && c === '{') { const end = f.indexOf('"', i + 1); if (end < 0) { i = f.length; break; } i = end; }
        else if (f[i] === c) depth++;
        else if (f[i] === close && --depth === 0) break;
      }
    } else if (c === '(') calls.push(/[\p{L}\p{N}_.]*$/u.exec(f.slice(Math.max(0, i - 64), i))![0].toUpperCase());
    else if (c === ')') calls.pop();
    else if (c === ';') semis.push(i);
    else if (c === ',') {
      if (!isDecimalComma(f, i)) commas.push(i);
      else { decimals.push(i); if (ONE_ARG.has(calls.findLast((x) => x) ?? 'ABS')) outside.push(i); }
    }
  }
  const out = f.split('');
  if (semis.length) {
    if (commas.length && decimals.length) return f;
    for (const i of semis) out[i] = ',';
    for (const i of decimals) out[i] = '.';
  } else if (loose) for (const i of outside) out[i] = '.';
  return out.join('');
}

/** Dấu phẩy ở i nằm giữa hai chữ số của cùng một số (1,5), không phải sau địa chỉ ô (A1,5) hay trước 5:10 */
function isDecimalComma(f: string, i: number) {
  if (!DIGIT.test(f[i + 1] ?? '')) return false;
  let a = i - 1;
  while (a > 0 && DIGIT.test(f[a])) a--;
  if (a === i - 1 || WORD.test(f[a])) return false;
  let b = i + 1;
  while (b < f.length && DIGIT.test(f[b])) b++;
  return !/[:!(.]/.test(f[b] ?? '') && !(f[b] === ',' && DIGIT.test(f[b + 1] ?? ''));
}
