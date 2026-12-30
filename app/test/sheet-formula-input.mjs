// Kiểm thử: công thức gõ kiểu Excel Việt Nam (=ROUND(A1;0), =ROUND(1234,567;2)), bấm chọn ô giữa lúc gõ, nhóm hàm làm tròn,
// tệp cũ còn dấu ; trong công thức, tệp lưu ra theo kiểu gốc, và sửa ô số thập phân bằng F2.
//
// Lỗi cũ (có tới bản 1.4.51): =ROUND(A1;0) báo #N/A, =SUM(A1;B1) báo #NAME?; ô 2,5 bấm F2 gõ thêm 5 thành 255.
// Chạy: cd app && node --experimental-strip-types test/sheet-formula-input.mjs [thư mục lưu ảnh chụp]
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { canonicalFormula } from '../src/formulaText.ts';

let n = 0, failed = 0;
const step = async (name, fn) => { try { await fn(); console.log(`✓ ${++n}. ${name}`); } catch (e) { failed++; console.log(`✗ ${++n}. ${name}\n    ${String(e.message).split('\n').slice(0, 16).join('\n    ')}`); } };

await step('Đổi công thức về kiểu gốc', () => {
  const same = (f, loose) => assert.equal(canonicalFormula(f, loose), f);
  const to = (f, want, loose = false) => { assert.equal(canonicalFormula(f, loose), want); assert.equal(f.length, want.length); };
  to('=ROUND(A1;0)', '=ROUND(A1,0)');
  to('=ROUND(1234,567;2)', '=ROUND(1234.567,2)');
  to('=SUM(1,5;2,5;3,75)', '=SUM(1.5,2.5,3.75)');
  to('=IF(A1>1;"a;b,1,5";2)', '=IF(A1>1,"a;b,1,5",2)');
  to('="x"&"""y;"&IF(A1;1;2)', '="x"&"""y;"&IF(A1,1,2)');
  to("=VLOOKUP(A1;'a;b 1,5'!A:C;2;0)", "=VLOOKUP(A1,'a;b 1,5'!A:C,2,0)");
  to('=SUM({1;2};3)', '=SUM({1;2},3)');
  to('=SUM(T[a;b];1)', '=SUM(T[a;b],1)');
  to('=LOG10(1,5;2)', '=LOG10(1.5,2)');
  to('=IF(B1;;1)', '=IF(B1,,1)');
  to('=ROUND(A1,5;0)', '=ROUND(A1,5,0)'); // A1,5 không phải số thập phân
  to('=A1*1,1', '=A1*1.1', true);
  to('=(A1+1,5)*2', '=(A1+1.5)*2', true);
  to('=ROUND(INT(8,9),0)', '=ROUND(INT(8.9),0)', true);
  for (const f of ['=ROUND(A1,0)', '=SUM({1;2;3})', '=SUM(1,5,A1;B1)' /* không đoán được */, '=SUM(1,2,3;4)', 'a;b', '=1,5+2']) same(f);
  for (const f of ['=ROUND(1,5)', '=SUM(1,5)', '=A1,B1']) same(f, true);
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
const browser = await pw.chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: shots ? 2 : 1, acceptDownloads: true });
  await ctx.addInitScript(() => { localStorage.setItem('gl.lang', 'vi'); localStorage.setItem('gl.theme', 'light'); });
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  await p.goto(`http://localhost:${vite.httpServer.address().port}/`);
  const ws = XLSX.utils.aoa_to_sheet([[1234.567, 10, 2.5]]);
  ws.C2 = { t: 'n', v: 0, f: 'ROUND(A1;1)' }; // như tệp do bản cũ lưu
  ws['!ref'] = 'A1:C2';
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, ws, 'S');
  await p.locator('input[type=file][multiple]').first().setInputFiles({ name: 'a.xlsx', mimeType: 'application/octet-stream', buffer: XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) });
  await p.waitForFunction(() => window.__glUniver?.getActiveWorkbook() && [...document.querySelectorAll('canvas')].some((c) => c.getBoundingClientRect().height > 200), null, { timeout: 60000 });
  await p.waitForTimeout(2000);

  const [x, y] = (await p.locator('canvas:visible').evaluateAll((l) => l.map((c) => c.getBoundingClientRect()).filter((r) => r.height > 200).map((r) => [r.x, r.y])))[0];
  const at = (a) => [x + 46 + 72 * (a.charCodeAt(0) - 65) + 36, y + 20 * +a.slice(1) + 10];
  const get = (a) => p.evaluate((r) => { const g = window.__glUniver.getActiveWorkbook().getActiveSheet().getRange(r); return [g.getFormula(), g.getValue()]; }, a);
  /** Đọc ô, chờ tới khi đúng (công thức tính ở luồng phụ) */
  const expect = async (a, f, v) => {
    let got;
    for (let i = 0; i < 40; i++) { got = await get(a); if (got[0] === f && got[1] === v) return; await p.waitForTimeout(100); }
    assert.deepEqual(got, [f, v], a);
  };
  const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await p.screenshot({ path: path.join(shots, `${name}.png`) }); } };
  const type = async (a, text) => { await p.mouse.click(...at(a)); await p.keyboard.type(text, { delay: 20 }); await p.waitForTimeout(150); };
  const enter = async () => { await p.keyboard.press('Enter'); await p.waitForTimeout(150); };

  await step('Tệp cũ còn dấu ; trong công thức: mở ra là tính đúng', () => expect('C2', '=ROUND(A1,1)', 1234.6));
  await step('Gõ dấu ; và số thập phân dấu phẩy', async () => {
    const cases = [
      ['=round(A1;0)', '=ROUND(A1,0)', 1235], ['=ROUND(1234,567;2)', '=ROUND(1234.567,2)', 1234.57], ['=SUM(A1;C1)', '=SUM(A1,C1)', 1237.067],
      ['=IF(A1>1;"a;b";2)', '=IF(A1>1,"a;b",2)', 'a;b'], ['=1,5+2', '=1.5+2', 3.5], ['=ROUND(A1,-2)', '=ROUND(A1,-2)', 1200], ['=ROUNDUP(A1;1', '=ROUNDUP(A1,1)', 1234.6],
    ];
    for (const [i, [typed]] of cases.entries()) { await type(`D${i + 3}`, typed); if (!i) await shot('1-dang-go'); await enter(); }
    for (const [i, [, f, v]] of cases.entries()) await expect(`D${i + 3}`, f, v);
  });
  await step('Bấm chọn ô ngay sau dấu ;', async () => {
    await type('F3', '=SUM(1,5;');
    await p.mouse.click(...at('B1'));
    await p.waitForTimeout(300);
    await p.keyboard.type(';2,5)', { delay: 20 });
    await enter();
    await expect('F3', '=SUM(1.5,B1,2.5)', 14);
    assert.deepEqual(await get('B1'), ['', 10]);
  });
  await step('Sửa ô số thập phân bằng F2 không làm sai số', async () => {
    await p.evaluate(() => { const s = window.__glUniver.getActiveWorkbook().getActiveSheet(); for (const [a, v, f] of [['H3', 2.5], ['H4', 0.125, '0.0%'], ['H5', -1234.5, '#,##0.00'], ['H6', 46000.5, 'dd/mm/yyyy hh:mm'], ['H7', 1500], ['H8', 1.5e-7]]) { s.getRange(a).setValue(v); if (f) s.getRange(a).setNumberFormat(f); } });
    const edit = async (a, text) => { await p.mouse.click(...at(a)); await p.keyboard.press('F2'); await p.waitForTimeout(250); for (const k of text) await p.keyboard.press(k); await enter(); };
    await edit('H3', '5'); await expect('H3', '', 2.55);
    for (const [a, v] of [['H4', 0.125], ['H5', -1234.5], ['H6', 46000.5], ['H7', 1500], ['H8', 1.5e-7]]) { await edit(a, [' ', 'Backspace']); await expect(a, '', v); }
  });
  await step('Nhóm hàm làm tròn cho kết quả như Excel', async () => {
    const cases = Object.entries({
      'ROUND(2.5,0)': 3, 'ROUND(-2.5,0)': -3, 'ROUND(1.005,2)': 1.01, 'ROUND(2.675,2)': 2.68, 'ROUND(1234567,-3)': 1235000, 'ROUNDUP(3.2,0)': 4, 'ROUNDUP(-3.14159,1)': -3.2, 'ROUNDUP(31415.92654,-2)': 31500,
      'ROUNDDOWN(76.9,0)': 76, 'ROUNDDOWN(-3.14159,1)': -3.1, 'MROUND(10,3)': 9, 'MROUND(-10,-3)': -9, 'MROUND(5,-2)': '#NUM!', 'INT(-8.9)': -9, 'TRUNC(-8.9)': -8, 'TRUNC(-8)': -8, 'TRUNC(-100,2)': -100, 'TRUNC(-1.15,2)': -1.15, 'TRUNC(-1234567.891,3)': -1234567.891, 'ROUNDUP(123456789012,5)': 123456789012, 'ROUND(1000000,12)': 1000000, 'TRUNC(3.14159,2)': 3.14,
      'CEILING(2.5,1)': 3, 'CEILING(-2.5,-2)': -4, 'CEILING(-2.5,2)': -2, 'CEILING(0.234,0.01)': 0.24, 'FLOOR(3.7,2)': 2, 'FLOOR(-2.5,-2)': -2, 'FLOOR(0.234,0.01)': 0.23, 'CEILING.MATH(24.3,5)': 25, 'CEILING.MATH(-8.1,2)': -8,
      'CEILING.MATH(-5.5,2,-1)': -6, 'FLOOR.MATH(24.3,5)': 20, 'FLOOR.MATH(-8.1,2)': -10, 'FLOOR.MATH(-5.5,2,-1)': -4, 'EVEN(1.5)': 2, 'EVEN(-1)': -2, 'ODD(1.5)': 3, 'ODD(-2)': -3, 'QUOTIENT(-10,3)': -3, 'MOD(-3,2)': 1,
    });
    await p.evaluate((l) => { const s = window.__glUniver.getActiveWorkbook().getActiveSheet(); l.forEach(([f], i) => s.getRange(i + 20, 1).setFormula(`=${f.replaceAll(',', ';').replaceAll('.', (m, k) => (f.includes(',') && /\d/.test(f[k - 1]) ? ',' : m))}`)); }, cases);
    for (const [i, [f, v]] of cases.entries()) await expect(`B${i + 21}`, `=${f}`, v);
  });
  await step('Một hàm gõ thiếu đối số không làm các ô khác ngừng tính', async () => {
    await type('J3', '=SWITCH()'); await enter(); await type('J4', '=ROUND(7,6;0)'); await enter();
    await expect('J3', '=SWITCH()', '#VALUE!');
    await expect('J4', '=ROUND(7.6,0)', 8);
  });
  await step('Mọi hàm trong thư viện trên thanh Công thức đều có thật', async () => {
    const src = fs.readFileSync(path.join(root, 'src/sheetTools.tsx'), 'utf8');
    const names = [...src.slice(src.indexOf('FN_LIBRARY'), src.indexOf('RECENT_KEY')).matchAll(/fns: \[([^\]]+)\]/g)].flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((k) => k[1]));
    assert.ok(names.length > 120, String(names.length));
    assert.deepEqual(names.filter((k, i) => names.indexOf(k) !== i), []);
    // Gọi từng hàm không đối số: hàm không có thật báo #NAME?, hàm có thật báo lỗi khác hoặc ra giá trị
    await p.evaluate((l) => { const s = window.__glUniver.getActiveWorkbook().getActiveSheet(); l.forEach((f, i) => s.getRange(i + 20, 8).setFormula(`=${f}()`)); }, [...names, 'KHONGCO']);
    await expect(`I${names.length + 21}`, '=KHONGCO()', '#NAME?');
    const got = await p.evaluate((k) => window.__glUniver.getActiveWorkbook().getActiveSheet().getRange(20, 8, k, 1).getValues().map((r) => r[0]), names.length);
    assert.deepEqual(names.filter((_, i) => got[i] == null || got[i] === '#NAME?'), []);
  });
  await step('Tệp lưu ra ghi công thức kiểu gốc', async () => {
    await p.mouse.click(...at('F9'));
    const down = p.waitForEvent('download', { timeout: 20000 });
    await p.keyboard.press('Control+S');
    const out = XLSX.readFile(await (await down).path(), { cellFormula: true }).Sheets.S;
    assert.deepEqual([out.C2.f, out.D3.f, out.D4.f, out.D4.v, out.F3.f], ['ROUND(A1,1)', 'ROUND(A1,0)', 'ROUND(1234.567,2)', 1234.57, 'SUM(1.5,B1,2.5)']);
    for (const [a, c] of Object.entries(out)) if (c?.f && !c.f.includes('"')) assert.ok(!c.f.includes(';'), `${a} ${c.f}`);
  });
  await shot('2-ket-qua');
} finally { await browser.close(); await vite.close(); }
console.log(failed ? `${failed}/${n} bước lỗi` : `Đạt ${n}/${n}`);
process.exit(failed ? 1 : 0);
