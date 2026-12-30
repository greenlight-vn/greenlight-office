// Kiểm thử: Bảng tính ở giao diện tiếng Việt hiện và đọc số theo kiểu Việt Nam (2,5; 1.234,5), hiện công thức kiểu Excel Việt Nam
// khi sửa (=ROUND(A1;0)), tệp lưu ra vẫn là số và công thức gốc; giao diện tiếng Anh số cũng vậy, công thức giữ dấu phẩy; máy mới cài mở ra là tiếng Việt.
//
// Lỗi cũ (có tới bản 1.4.51): gõ 12.5 thành 125, gõ 1.234,5 thành chữ, ô hiện 2.5, số dài hiện 1.2E+03.
// Chạy: cd app && node --experimental-strip-types test/sheet-vn-number.mjs [thư mục lưu ảnh chụp]
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { generalText, plainVnNumber, vnFormula } from '../src/vnNumber.ts';
import { canonicalFormula } from '../src/formulaText.ts';

let n = 0, failed = 0;
const step = async (name, fn) => { try { await fn(); console.log(`✓ ${++n}. ${name}`); } catch (e) { failed++; console.log(`✗ ${++n}. ${name}\n    ${String(e.message).split('\n').slice(0, 24).join('\n    ')}`); } };

await step('Quy tắc đọc số', () => {
  const to = { '12.5': '12,5', '0.125': '0,125', '1234.567': '1234,567', '1.234,5': '1234,5', '1,234.5': '1234,5', '1,234,567': '1234567', '-12.5': '-12,5', '12.5%': '12,5%', '1.234,5 ₫': '1234,5 ₫' };
  for (const [s, want] of Object.entries(to)) assert.equal(plainVnNumber(s)?.text, want, s);
  for (const s of ['1.500', '1.234.567', '1,234', '2,5', '12.', 'abc', '']) assert.equal(plainVnNumber(s), null, s);
  for (const s of ['1.2.3', '192.168.1.1', '1.234.5', '12.34,5']) assert.equal(plainVnNumber(s), false, s);
});
await step('Công thức hiện kiểu Việt Nam luôn đọc ngược lại đúng', () => {
  const to = { '=ROUND(1234.567,2)': '=ROUND(1234,567;2)', '=A1*1.1': '=A1*1,1', '=IF(A1>1.5,"a,b;1.5",LOG10(2))': '=IF(A1>1,5;"a,b;1.5";LOG10(2))', "=VLOOKUP(A1,'T.1,5'!A:C,2,0)": "=VLOOKUP(A1;'T.1,5'!A:C;2;0)", '=SUM({1,2;3.5,4},T.TEST(A1:A2,B1:B2,1,1))': '=SUM({1,2;3.5,4};T.TEST(A1:A2;B1:B2;1;1))' };
  for (const [f, want] of Object.entries(to)) { assert.equal(vnFormula(f), want); assert.equal(canonicalFormula(want, true), f); }
  for (const f of ['=SUM(1.5)', '=A1:B2', 'a,b', '="1.5,2"']) assert.equal(vnFormula(f), f);
});
await step('Số dài trong cột hẹp được làm tròn', () => {
  const w = (v, k) => generalText(v, (s) => s.length <= k);
  assert.deepEqual([w(1234.56789, 8), w(1 / 3, 20), w(1 / 3, 5), w(12345678.9, 9), w(1234.5, 3), w(5, 1)], ['1234.568', '0.333333333', '0.333', '12345679', null, null]);
});

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');
const need = createRequire(path.join(root, 'package.json'));
const { createServer } = await import(need.resolve('vite'));
const pw = (() => { try { return require('playwright'); } catch { return require('/opt/node-tools/node_modules/playwright'); } })();
const XLSX = need('xlsx');
const shots = process.argv[2];
const vite = await createServer({ root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0, hmr: false } });
await vite.listen();
const url = `http://localhost:${vite.httpServer.address().port}/`;
const browser = await pw.chromium.launch();

/** Mở app với một tệp, ghi lại chữ mà bảng tính vẽ lên màn hình */
async function open(lang) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: shots ? 2 : 1, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript((l) => {
    if (l) localStorage.setItem('gl.lang', l);
    localStorage.setItem('gl.theme', 'light');
    window.__drawn = new Set();
    const fill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (s, ...a) { window.__drawn.add(String(s)); return fill.call(this, s, ...a); };
  }, lang);
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  await p.goto(url);
  const ws = XLSX.utils.aoa_to_sheet([[2.5, 1234.567, 7, 0.1], [1234.5, 1500], [0.333333333333333]]);
  ws.A2.z = '#,##0.00';
  ws.C2 = { t: 'n', v: 1234.57, f: 'ROUND(B1,2)' };
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, ws, 'S');
  await p.locator('input[type=file][multiple]').first().setInputFiles({ name: 'a.xlsx', mimeType: 'application/octet-stream', buffer: XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) });
  await p.waitForFunction(() => window.__glUniver?.getActiveWorkbook() && [...document.querySelectorAll('canvas')].some((c) => c.getBoundingClientRect().height > 200), null, { timeout: 60000 });
  await p.waitForTimeout(2000);
  const [x, y] = (await p.locator('canvas:visible').evaluateAll((l) => l.map((c) => c.getBoundingClientRect()).filter((r) => r.height > 200).map((r) => [r.x, r.y])))[0];
  const at = (a) => [x + 46 + 72 * (a.charCodeAt(0) - 65) + 36, y + 20 * +a.slice(1) + 10];
  const get = (a) => p.evaluate((r) => { const g = window.__glUniver.getActiveWorkbook().getActiveSheet().getRange(r); return [g.getFormula(), g.getValue()]; }, a);
  const expect = async (a, f, v) => {
    let got;
    for (let i = 0; i < 40; i++) { got = await get(a); if (got[0] === f && got[1] === v) return; await p.waitForTimeout(100); }
    assert.deepEqual(got, [f, v], a);
  };
  const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await p.screenshot({ path: path.join(shots, `${name}.png`) }); } };
  const type = async (a, text) => { await p.mouse.click(...at(a)); await p.keyboard.type(text, { delay: 15 }); await p.waitForTimeout(120); await p.keyboard.press('Enter'); await p.waitForTimeout(150); };
  const drawn = async () => { await p.waitForTimeout(400); return p.evaluate(() => [...window.__drawn]); };
  return { ctx, p, at, get, expect, shot, type, drawn };
}

try {
  const { ctx, p, at, get, expect, shot, type, drawn } = await open(null);
  await step('Máy mới, chưa chọn ngôn ngữ: giao diện tiếng Việt', async () => {
    assert.equal(await p.evaluate(() => document.documentElement.lang), 'vi');
    assert.ok(await p.getByText('Công thức', { exact: true }).first().isVisible());
  });
  await step('Ô hiện số lẻ bằng dấu phẩy, số dài làm tròn theo cột', async () => {
    const got = await drawn();
    for (const s of ['2,5', '0,1', '1.234,50', '1500']) assert.ok(got.includes(s), `${s} trong ${got.join(' ')}`);
    assert.ok(got.some((s) => /^1234,5\d*$/.test(s)), got.join(' '));
    assert.ok(got.some((s) => /^0,3+$/.test(s)), got.join(' '));
    assert.deepEqual(got.filter((s) => /^\d+\.\d{1,2}$|E\+/.test(s)), []);
  });
  await step('Gõ số', async () => {
    const cases = [['12.5', 12.5], ['1.234,5', 1234.5], ['1.500', 1500], ['2,75', 2.75], ['0.125', 0.125], ['1234.567', 1234.567], ['-7.25', -7.25], ['12.5%', 0.125], ['1.234.567', 1234567], ['1.2.3', '1.2.3'], ['25/3/2026', 46106]];
    for (const [i, [s]] of cases.entries()) await type(`E${i + 1}`, s);
    for (const [i, [, v]] of cases.entries()) await expect(`E${i + 1}`, '', v);
    const got = await drawn();
    for (const s of ['12,5', '1.234,50', '2,75', '-7,25']) assert.ok(got.includes(s), `${s} trong ${got.join(' ')}`);
  });
  await step('Dán chữ từ ứng dụng khác', async () => {
    await p.evaluate(() => navigator.clipboard.writeText('12.5\t1.234,5\n3,25\t1.500'));
    await p.mouse.click(...at('G1'));
    await p.keyboard.press('Control+V');
    await p.waitForTimeout(500);
    for (const [a, v] of [['G1', 12.5], ['H1', 1234.5], ['G2', 3.25], ['H2', 1500]]) await expect(a, '', v);
  });
  await step('Sao chép sang ứng dụng khác: chữ như trên màn hình', async () => {
    await p.mouse.click(...at('A1')); await p.keyboard.down('Shift'); await p.mouse.click(...at('B2')); await p.keyboard.up('Shift');
    await p.keyboard.press('Control+C');
    await p.waitForTimeout(500);
    assert.equal((await p.evaluate(() => navigator.clipboard.readText())).replace(/\r/g, '').trim(), '2,5\t1234,567\n1.234,50\t1500');
    await p.keyboard.press('Escape');
  });
  await step('Sửa công thức: hiện kiểu Việt Nam, Enter không đổi gì thì tệp không bị sửa', async () => {
    const undo = () => p.evaluate(() => { let k = 0; const o = window.__glUniver.getActiveWorkbook().onCommandExecuted((c) => { if (c.id === 'sheet.mutation.set-range-values' && !('sourceFormulaData' in c.params)) k++; }); window.__stop = () => { o?.dispose?.(); return k; }; });
    await p.mouse.click(...at('C2'));
    await p.waitForTimeout(300);
    assert.match(await p.evaluate(() => { window.__drawn.clear(); return ''; }), /^$/);
    await undo();
    await p.keyboard.press('F2');
    await p.waitForTimeout(500);
    await shot('1-sua-cong-thuc');
    assert.ok((await drawn()).join('').includes(';'), (await drawn()).join(''));
    await p.keyboard.press('Enter');
    await p.waitForTimeout(300);
    assert.equal(await p.evaluate(() => window.__stop()), 0);
    await expect('C2', '=ROUND(B1,2)', 1234.57);
    // sửa thật: đổi số chữ số lẻ
    await p.mouse.click(...at('C2')); await p.keyboard.press('F2'); await p.waitForTimeout(250);
    await p.keyboard.press('Backspace'); await p.keyboard.press('Backspace'); await p.keyboard.type('1)+0,5'); await p.keyboard.press('Enter');
    await expect('C2', '=ROUND(B1,1)+0.5', 1235.1);
  });
  await step('Ô xoay chữ cũng hiện dấu phẩy', async () => {
    await p.evaluate(() => { window.__drawn.clear(); const g = window.__glUniver.getActiveWorkbook().getActiveSheet().getRange('B5'); g.setValue(9.5); g.setTextRotation(45); });
    const got = (await drawn()).join('');
    assert.ok(got.includes(','), got);
  });
  await step('Thanh trạng thái viết số kiểu Việt Nam', async () => {
    await p.mouse.click(...at('A1')); await p.keyboard.down('Shift'); await p.mouse.click(...at('A2')); await p.keyboard.up('Shift');
    await p.waitForTimeout(600);
    await shot('2-bang-tinh');
    const text = await p.evaluate(() => document.body.innerText);
    assert.ok(/1\.237/.test(text) && !/1,237/.test(text), text.match(/.{0,20}237.{0,10}/)?.[0]);
  });
  await step('Tệp lưu ra: số và công thức gốc', async () => {
    const down = p.waitForEvent('download', { timeout: 20000 });
    await p.keyboard.press('Control+S');
    const out = XLSX.readFile(await (await down).path(), { cellFormula: true, cellNF: true }).Sheets.S;
    assert.deepEqual([out.A1.t, out.A1.v, out.B1.v, out.E1.v, out.E2.v, out.C2.f, out.E10.v], ['n', 2.5, 1234.567, 12.5, 1234.5, 'ROUND(B1,1)+0.5', '1.2.3']);
  });
  await ctx.close();

  const en = await open('en');
  await step('Giao diện tiếng Anh: số như trên, công thức giữ dấu phẩy', async () => {
    assert.ok((await en.drawn()).includes('2,5'));
    await en.type('E1', '12.5'); await en.type('E2', '1,234.5'); await en.type('E3', '=ROUND(B1,1)');
    await en.p.evaluate(() => window.__drawn.clear()); await en.p.mouse.click(...en.at('C2')); await en.p.keyboard.press('F2'); assert.ok(!(await en.drawn()).join('').includes(';')); await en.p.keyboard.press('Escape');
    await en.expect('E1', '', 12.5); await en.expect('E2', '', 1234.5); await en.expect('E3', '=ROUND(B1,1)', 1234.6);
  });
} finally { await browser.close(); await vite.close(); }
console.log(failed ? `${failed}/${n} bước lỗi` : `Đạt ${n}/${n}`);
process.exit(failed ? 1 : 0);
