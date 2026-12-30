// Quy tắc đọc và viết số theo kiểu Việt Nam: dấu phẩy là thập phân, dấu chấm ngăn hàng nghìn. Không phụ thuộc Univer.
import { canonicalFormula } from './formulaText.ts';

export type Parsed = { v?: unknown; z?: string } | null;
const GROUPED = (sep: string) => new RegExp(`^[1-9]\\d{0,2}(?:\\${sep}\\d{3})+$`);
const DOTS = GROUPED('.'), COMMAS = GROUPED(',');

/**
 * Chữ số người dùng gõ hoặc dán -> cùng số đó viết không có dấu ngăn hàng nghìn, thập phân là dấu phẩy.
 * null: không phải trường hợp cần sửa (để Univer đọc như cũ). false: có dấu chấm đặt sai chỗ, không phải số (1.2.3, 192.168.1.1).
 * - "1.500" là một nghìn rưỡi; "12.5", "0.125", "1234.567" không thể là hàng nghìn nên dấu chấm là thập phân.
 * - "1.234,5" và "1,234.5": dấu đứng sau cùng là thập phân.
 */
export function plainVnNumber(s: string): { text: string; grouped: boolean } | false | null {
  const m = /^([^\d.,]*)(\d[\d.,]*)([^.,]*)$/.exec(s);
  if (!m || !m[2].includes('.')) return m && COMMAS.test(m[2]) && m[2].split(',').length > 2 ? { text: m[1] + m[2].replaceAll(',', '') + m[3], grouped: true } : null;
  const [, head, body, tail] = m, dot = body.lastIndexOf('.'), comma = body.lastIndexOf(',');
  const out = (int: string, dec: string, grouped: boolean) => ({ text: `${head}${int}${dec && `,${dec}`}${tail}`, grouped });
  if (comma < 0) {
    if (DOTS.test(body)) return null;
    if (body.indexOf('.') !== dot) return false;
    return dot === body.length - 1 ? null : out(body.slice(0, dot), body.slice(dot + 1), false);
  }
  const at = Math.max(dot, comma), int = body.slice(0, at), dec = body.slice(at + 1);
  if (!/^\d+$/.test(dec) || !(comma > dot ? DOTS : COMMAS).test(int)) return false;
  return out(int.replace(/[.,]/g, ''), dec, true);
}

/** Bọc bộ đọc số của Univer (xem gl-univer-vietnam trong vite.config.ts) */
export function parseVnNumber<O>(s: string, options: O, parse: (s: string, o: O) => Parsed): Parsed {
  const n = typeof s === 'string' ? plainVnNumber(s.trim()) : null;
  if (n === null) return parse(s, options);
  if (n === false) { const r = parse(s, options); return r?.z && /[dmyhs]/i.test(r.z.replace(/"[^"]*"|\[[^\]]*\]/g, '')) ? r : null; } // 25.3.2026 vẫn là ngày
  const r = parse(n.text, options);
  if (!r || !n.grouped || r.z) return r;
  return { ...r, z: n.text.includes(',') ? '#,##0.00' : '#,##0' };
}

/** Số trong ô định dạng Chung -> chữ kiểu Việt Nam: 2.5 -> "2,5" */
export const vnText = (v: number | string) => String(v).replace('.', ',');

/**
 * Số định dạng Chung hiện như Excel: tối đa 10 chữ số, cột hẹp thì làm tròn bớt số lẻ (1234,567 -> 1234,57) thay vì 1.2E+03.
 * `fits` cho biết chữ có vừa cột không. null: để Univer tự hiện (số nguyên, số quá lớn hoặc quá nhỏ).
 */
export function generalText(v: number, fits: (s: string) => boolean): string | null {
  const a = Math.abs(v);
  if (!Number.isFinite(v) || Number.isInteger(v) || a >= 1e10 || a < 1e-4) return null;
  for (let d = Math.max(0, 10 - Math.trunc(a).toString().length); d >= 0; d--) {
    const s = String(Number(v.toFixed(d)));
    if (s === '0' && d < 9) return null; // cột quá hẹp để thấy số khác 0
    if (fits(s)) return s;
  }
  return null;
}

/**
 * Công thức gốc -> cách viết của Excel Việt Nam, để hiện khi sửa: =ROUND(1234.567,2) -> =ROUND(1234,567;2).
 * Chỉ đổi khi chắc chắn đọc ngược lại ra đúng công thức gốc; không thì giữ nguyên.
 */
export function vnFormula(f: string): string {
  if (typeof f !== 'string' || f[0] !== '=' || !/[,.]/.test(f)) return f;
  // "chuỗi", 'tên trang', [bảng], {mảng}, tên hoặc địa chỉ, số, dấu phẩy
  const out = f.replace(/"[^"]*"|'[^']*'|\[(?:[^[\]]|\[[^\]]*\])*\]|\{[^}]*\}|[\p{L}_$\\][\p{L}\p{N}_.$\\]*|\d+(?:\.\d+)?|,/gu,
    (s) => (s === ',' ? ';' : /^\d/.test(s) ? s.replace('.', ',') : s));
  return out !== f && canonicalFormula(out, true) === f ? out : f;
}
