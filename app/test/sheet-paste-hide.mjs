// Kiểm thử Dán đặc biệt và Ẩn / Bỏ ẩn hàng cột của bảng tính (menu chuột phải, hộp thoại, phím tắt, lưu và mở lại). Không cần Windows.
// Chạy: cd app && node test/sheet-paste-hide.mjs [thư mục lưu ảnh chụp]   (tự bật máy chủ Vite, vì cần đọc ô qua window.__glUniver của bản dev)
// Lần đầu sau khi cài gói, Vite còn gom thư viện nên bài có thể báo lỗi (setConfig, ô công thức trống): chạy lại lần nữa.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const pw = (() => { try { return require('playwright'); } catch { return require('/opt/node-tools/node_modules/playwright'); } })();
const XLSX = require('xlsx');
const [, , shots] = process.argv;
const vite = await createServer({ root: path.resolve(import.meta.dirname, '..'), logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false, allowedHosts: ['gl.test'] } });
await vite.listen();
const BASE = `http://localhost:${vite.httpServer.address().port}/`;
// Trang http không phải localhost thì không có navigator.clipboard, giống app Windows thật (http://greenlight.app)
const BASE_APP = BASE.replace('localhost', 'gl.test');

let n = 0;
const ok = (name) => console.log(`✓ ${++n}. ${name}`);
const browser = await pw.chromium.launch({ args: ['--host-resolver-rules=MAP gl.test 127.0.0.1'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: shots ? 2 : 1, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true });
  await ctx.route((u) => !['localhost', 'gl.test'].includes(u.hostname), (r) => r.abort());
  const errors = [];
  /** Mở một tệp trong cửa sổ mới */
  const open = async (buffer, base = BASE) => {
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => { localStorage.setItem('gl.lang', 'vi'); localStorage.setItem('gl.theme', 'light'); });
    await page.goto(base);
    await page.locator('input[type=file][multiple]').first().setInputFiles({ name: 'Thu.xlsx', mimeType: 'application/octet-stream', buffer });
    await page.waitForFunction(() => window.__glUniver?.getActiveWorkbook?.() && [...document.querySelectorAll('canvas')].some((c) => c.getBoundingClientRect().height > 200), null, { timeout: 90000 });
    await page.waitForTimeout(2000);
    return page;
  };
  const book = (rows) => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Bảng 1'); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['x']]), 'Trang 2'); return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }); };
  const page = await open(book([['0123', 5, { t: 'n', f: 'B1*2', v: 10 }, 46000], ['Bút', 7, { t: 'n', f: '$B$1+B2', v: 12 }, 0.25], ['', 3, 'x', 1]]));

  const ev = (fn, arg) => page.evaluate(fn, arg);
  const select = (a1, sheet) => ev(async ([a, s]) => { const wb = window.__glUniver.getActiveWorkbook(); if (s) wb.getSheetByName(s).activate(); wb.getActiveSheet().getRange(a).activate(); }, [a1, sheet]);
  const copy = async (a1, sheet) => { await select(a1, sheet); await ev(() => window.__glUniver.executeCommand('univer.command.copy')); };
  const paste = async (a1, opts, sheet) => {
    await select(a1, sheet);
    const err = await ev(async (o) => (await import('/src/sheetPaste.ts')).pasteSpecial(window.__glUniver, o), opts);
    await page.waitForTimeout(350); // chờ tính công thức
    return err;
  };
  const undo = () => ev(() => window.__glUniver.undo());
  /** Đọc vùng: giá trị, công thức, kiểu */
  const read = (a1) => ev((a) => {
    const ws = window.__glUniver.getActiveWorkbook().getActiveSheet(), r = ws.getRange(a), raw = ws.getSheet(), out = [];
    for (let i = r.getRow(); i <= r.getLastRow(); i++) for (let j = r.getColumn(); j <= r.getLastColumn(); j++) {
      const c = raw.getCellRaw(i, j) ?? {}, s = raw.getComposedCellStyleByCellData(i, j, c) ?? {};
      out.push({ v: c.v ?? null, t: c.t ?? null, f: ws.getRange(i, j).getFormula() || null, bold: s.bl === 1, bg: s.bg?.rgb ?? null, n: s.n?.pattern ?? null, bd: Object.entries(s.bd ?? {}).filter(([, x]) => x).map(([k]) => k).sort().join('') });
    }
    return out;
  }, a1);
  const vals = async (a1) => (await read(a1)).map((c) => c.v);
  const fs_ = async (a1) => (await read(a1)).map((c) => c.f);
  const clear = (a1) => ev((a) => { const r = window.__glUniver.getActiveWorkbook().getActiveSheet().getRange(a); r.clear(); r.breakApart(); }, a1);

  // Định dạng vùng nguồn A1:D3
  await ev(() => {
    const ws = window.__glUniver.getActiveWorkbook().getActiveSheet(), u = window.__glUniver;
    ws.getRange('A1:B1').setFontWeight('bold').setBackground('#ffff00');
    ws.getRange('A1').setBorder(u.Enum.BorderType.ALL, u.Enum.BorderStyleTypes.THIN, '#ff0000');
    ws.getRange('B1:B3').setNumberFormat('#,##0.00');
    ws.getRange('D1').setNumberFormat('dd/mm/yyyy');
    ws.getRange('D2').setNumberFormat('0%');
    ws.setColumnWidth(0, 150);
  });
  await page.waitForTimeout(300);

  /* ---------- Từng kiểu dán ---------- */
  await copy('A1:D2');
  assert.equal(await paste('F1', { what: 'values' }), '');
  assert.deepEqual(await vals('F1:I2'), ['0123', 5, 10, 46000, 'Bút', 7, 12, 0.25]);
  assert.deepEqual(await fs_('F1:I2'), Array(8).fill(null));
  assert.ok((await read('F1:I2')).every((c) => !c.bold && !c.bg && !c.n && !c.bd));
  ok('Giá trị: kết quả công thức thành số, mã "0123" giữ số 0 đầu, không kéo theo định dạng');
  await undo();
  assert.deepEqual(await vals('F1:I2'), Array(8).fill(null));
  ok('Một lần Hoàn tác là bỏ hết phần vừa dán');

  assert.equal(await paste('F1', { what: 'formulas' }), '');
  assert.deepEqual(await fs_('F1:I2'), [null, null, '=G1*2', null, null, null, '=$B$1+G2', null]);
  assert.deepEqual(await vals('F1:I2'), ['0123', 5, 10, 46000, 'Bút', 7, 12, 0.25]);
  assert.ok((await read('F1:I2')).every((c) => !c.bold && !c.n));
  await clear('F1:I2');
  assert.equal(await paste('F1', { what: 'formulasNum' }), '');
  assert.deepEqual((await read('F1:I2')).map((c) => c.n), [null, '#,##0.00', null, 'dd/mm/yyyy', null, '#,##0.00', null, '0%']);
  assert.equal((await fs_('H1'))[0], '=G1*2');
  ok('Công thức: dời tham chiếu, giữ $; kèm định dạng số khi chọn "và định dạng số"');
  await clear('F1:I2');

  assert.equal(await paste('F1', { what: 'valuesNum' }), '');
  assert.deepEqual((await read('F1:I1')).map((c) => [c.v, c.f, c.n, c.bold]), [['0123', null, null, false], [5, null, '#,##0.00', false], [10, null, null, false], [46000, null, 'dd/mm/yyyy', false]]);
  await clear('F1:I2');
  assert.equal(await paste('F1', { what: 'valuesSrc' }), '');
  assert.deepEqual((await read('F1:H1')).map((c) => [c.v, c.f, c.n, c.bold, c.bg]), [['0123', null, null, true, '#ffff00'], [5, null, '#,##0.00', true, '#ffff00'], [10, null, null, false, null]]);
  await undo();
  assert.ok((await read('F1:I2')).every((c) => c.v === null && !c.bold));
  ok('Giá trị và định dạng số / định dạng gốc; Hoàn tác một lần');

  await ev(() => window.__glUniver.getActiveWorkbook().getActiveSheet().getRange('F1:F2').setValues([['a'], ['b']]));
  assert.equal(await paste('F1', { what: 'formats' }), '');
  assert.deepEqual((await read('F1:G1')).map((c) => [c.v, c.bold, c.bg, c.n, c.bd]), [['a', true, '#ffff00', null, 'blrt'], [null, true, '#ffff00', '#,##0.00', '']]);
  ok('Định dạng: chỉ đổi kiểu ô, giữ nội dung');
  await clear('F1:I2');

  await ev(() => { const u = window.__glUniver; u.getActiveWorkbook().getActiveSheet().getRange('G2').setBorder(u.Enum.BorderType.BOTTOM, u.Enum.BorderStyleTypes.THIN, '#0000ff'); });
  assert.equal(await paste('F1', { what: 'noBorders' }), '');
  const nb = await read('F1:I2');
  assert.deepEqual([nb[0].v, nb[0].bold, nb[0].bd, nb[2].f, nb[1].n, nb[5].bd], ['0123', true, '', '=G1*2', '#,##0.00', 'b']);
  ok('Tất cả trừ đường viền: không mang viền gốc, giữ viền sẵn có ở nơi dán');
  await clear('F1:I2');

  const width = (c) => ev((x) => window.__glUniver.getActiveWorkbook().getActiveSheet().getColumnWidth(x), c);
  const w0 = await width(5);
  assert.equal(await paste('F1', { what: 'widths' }), '');
  assert.equal(await width(5), 150);
  assert.deepEqual(await vals('F1:I1'), Array(4).fill(null));
  await undo();
  assert.equal(await width(5), w0);
  assert.equal(await paste('F1', { what: 'allWidths' }), '');
  assert.deepEqual([await width(5), (await vals('F1'))[0]], [150, '0123']);
  await undo();
  assert.deepEqual([await width(5), (await vals('F1'))[0]], [w0, null]);
  ok('Độ rộng cột, và dán kèm độ rộng cột gốc');

  assert.equal(await paste('F1', { what: 'all', transpose: true }), '');
  assert.deepEqual(await vals('F1:G4'), ['0123', 'Bút', 5, 7, 10, 12, 46000, 0.25]);
  assert.deepEqual(await fs_('F3:G3'), ['=F2*2', '=$B$1+G2']);
  assert.deepEqual((await read('F1:G1')).map((c) => c.bold), [true, false]);
  ok('Chuyển hàng thành cột: giá trị, công thức và định dạng đều xoay đúng');
  await clear('F1:I4');

  assert.equal(await paste('F1', { what: 'link' }), '');
  assert.deepEqual(await fs_('F1:G2'), ['=A1', '=B1', '=A2', '=B2']);
  assert.equal((await read('I1'))[0].n, 'dd/mm/yyyy');
  await clear('F1:I2');
  await copy('B1');
  assert.equal(await paste('A3:A4', { what: 'link' }, 'Trang 2'), '');
  assert.deepEqual(await fs_('A3:A4'), ["='Bảng 1'!$B$1", "='Bảng 1'!$B$1"]);
  assert.deepEqual(await vals('A3:A4'), [5, 5]);
  await select('A1', 'Bảng 1');
  ok('Dán liên kết: trong trang và sang trang tính khác');

  /* ---------- Phép tính, ô trống ---------- */
  const put = (a1, rows) => ev(([a, v]) => { const r = window.__glUniver.getActiveWorkbook().getActiveSheet().getRange(a); r.clear(); r.setValues(v); }, [a1, rows]);
  await put('K1:K6', [[10], ['chữ'], [''], [{ f: '=B2+1' }], [0.1], [8]]);
  await put('M1', [[2]]);
  await copy('M1');
  assert.equal(await paste('K1:K6', { what: 'values', op: 'mul' }), '');
  assert.deepEqual(await vals('K1:K6'), [20, 'chữ', 0, 16, 0.2, 16]);
  assert.equal((await fs_('K4'))[0], '=(B2+1)*2');
  await undo();
  assert.equal(await paste('K1:K6', { what: 'values', op: 'add' }), '');
  assert.deepEqual(await vals('K5:K6'), [2.1, 10]);
  await undo();
  assert.equal(await paste('K1', { what: 'values', op: 'sub' }), '');
  assert.deepEqual(await vals('K1'), [8]);
  await put('M1', [[0]]);
  await copy('M1');
  assert.equal(await paste('K1', { what: 'values', op: 'div' }), '');
  assert.deepEqual(await vals('K1'), ['#DIV/0!']);
  ok('Cộng, Trừ, Nhân, Chia với ô có sẵn; chữ giữ nguyên, công thức được bọc ngoặc');
  await ev(() => { const r = window.__glUniver.getActiveWorkbook().getActiveSheet().getRange('L1:L2'); r.setNumberFormat('@'); r.setValues([['12'], ['0034']]); });
  await put('M1', [[1]]);
  await copy('M1');
  assert.equal(await paste('L1:L2', { what: 'values', op: 'mul' }), '');
  assert.deepEqual((await read('L1:L2')).map((c) => [c.v, c.t, c.n]), [[12, 2, null], [34, 2, null]]);
  ok('Nhân với 1 đổi số lưu dạng chữ thành số');

  await put('M1:M3', [[1], [''], [3]]);
  await put('N1:N3', [['a'], ['b'], ['c']]);
  await copy('M1:M3');
  assert.equal(await paste('N1', { what: 'all', skipBlanks: true }), '');
  assert.deepEqual(await vals('N1:N3'), [1, 'b', 3]);
  ok('Bỏ qua ô trống: ô có sẵn không bị xóa');

  /* ---------- Ô gộp, kiểm tra dữ liệu, dán ra ngoài mép ---------- */
  await ev(() => { const ws = window.__glUniver.getActiveWorkbook().getActiveSheet(); ws.getRange('A10:B10').merge(); ws.getRange('A10').setValue('gộp'); ws.getRange('A11:B11').setValues([[1, 2]]); });
  const merged = () => ev(() => window.__glUniver.getActiveWorkbook().getActiveSheet().getMergeData().map((r) => r.getA1Notation()).sort());
  await copy('A10:B11');
  assert.equal(await paste('F10', { what: 'all', transpose: true }), '');
  assert.deepEqual([await merged(), await vals('F10:G11')], [['A10:B10', 'F10:F11'], ['gộp', 1, null, 2]]);
  await undo();
  assert.deepEqual(await merged(), ['A10:B10']);
  await copy('A11:B11');
  assert.ok(await paste('B10', { what: 'values' }) !== '');
  assert.deepEqual(await vals('A10'), ['gộp']);
  ok('Ô gộp: xoay theo khi chuyển hàng thành cột, báo lỗi khi dán đè một phần ô gộp');

  await ev(() => { const u = window.__glUniver; u.getActiveWorkbook().getActiveSheet().getRange('B1').setDataValidation(u.newDataValidation().requireValueInList(['5', '6']).build()); });
  await copy('B1');
  assert.equal(await paste('F1', { what: 'validation' }), '');
  assert.deepEqual(await ev(() => { const r = window.__glUniver.getActiveWorkbook().getActiveSheet().getRange('F1'); return [r.getDataValidation()?.getCriteriaValues()[1] ?? null, r.getValue()]; }), ['["5","6"]', null]);
  ok('Xác thực Dữ liệu: chép riêng danh sách chọn');

  const last = await ev(() => window.__glUniver.getActiveWorkbook().getActiveSheet().getMaxRows());
  await copy('B1:B3');
  assert.equal(await paste(`E${last}`, { what: 'values' }), '');
  assert.deepEqual([await ev(() => window.__glUniver.getActiveWorkbook().getActiveSheet().getMaxRows()), await vals(`E${last}:E${last + 2}`)], [last + 2, [5, 7, 3]]);
  await undo();
  assert.equal(await ev(() => window.__glUniver.getActiveWorkbook().getActiveSheet().getMaxRows()), last);
  await select(`E${last}`);
  await ev(() => window.__glUniver.executeCommand('univer.command.paste'));
  await undo();
  await page.waitForTimeout(400);
  assert.deepEqual(await vals('B1:B3'), [5, 7, 3]);
  ok('Dán quá hàng cuối: bảng tự thêm hàng, Hoàn tác trả lại như cũ (cả với Ctrl+V)');

  /* ---------- Chép từ ứng dụng khác, vùng Cắt ---------- */
  await ev(() => navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob(['<table><tr><td style="font-weight:bold">0987</td><td>1500</td></tr><tr><td>b</td><td>25%</td></tr></table>'], { type: 'text/html' }), 'text/plain': new Blob(['0987\t1500\nb\t25%'], { type: 'text/plain' }) })]));
  await clear('F1:I4');
  assert.equal(await paste('F1', { what: 'values' }), '');
  assert.deepEqual((await read('F1:G2')).map((c) => [c.v, c.bold, c.n]), [['0987', false, null], [1500, false, null], ['b', false, null], [0.25, false, '0%']]);
  await clear('F1:I4');
  assert.equal(await paste('F1', { what: 'all', transpose: true }), '');
  assert.deepEqual(await vals('F1:G2'), ['0987', 'b', 1500, 0.25]);
  assert.ok((await read('F1'))[0].bold);
  await clear('F1:I4');
  await ev(() => navigator.clipboard.writeText('x\t1\ny\t2'));
  assert.equal(await paste('F1', { what: 'values' }), '');
  assert.deepEqual(await vals('F1:G2'), ['x', 1, 'y', 2]);
  assert.ok(await paste('F1', { what: 'link' }) !== '');
  ok('Dán bảng chép từ web, Excel hoặc văn bản: giá trị, chuyển hàng thành cột');
  await clear('F1:I4');
  await select('A1:B1');
  await ev(() => window.__glUniver.executeCommand('univer.command.cut'));
  assert.match(await paste('F1', { what: 'values' }), /Cắt/);
  assert.equal(await paste('F1', { what: 'all' }), '');
  assert.deepEqual([await vals('A1:B1'), await vals('F1:G1')], [[null, null], ['0123', 5]]);
  await undo();
  assert.deepEqual(await vals('A1:B1'), ['0123', 5]);
  ok('Vùng đã Cắt: báo rõ, vẫn dán chuyển chỗ được');

  /* ---------- Thao tác bằng chuột và bàn phím ---------- */
  const grid = (await page.locator('canvas').evaluateAll((l) => l.map((x) => x.getBoundingClientRect()).filter((r) => r.height > 200).map((r) => [r.x, r.y])))[0];
  const rowAt = (r) => ev((i) => { const ws = window.__glUniver.getActiveWorkbook().getActiveSheet(), s = ws.getSheet(); let y = 0; for (let k = 0; k < i; k++) if (s.getRowVisible(k)) y += s.getRowHeight(k); return y + s.getRowHeight(i) / 2; }, r);
  const right = async (x, y) => { await page.mouse.move(x, y); await page.mouse.down({ button: 'right' }); await page.waitForTimeout(80); await page.mouse.up({ button: 'right' }); await page.locator('.gcm').waitFor(); await page.waitForTimeout(150); };
  const head = async (r) => right(grid[0] + 18, grid[1] + 20 + await rowAt(r));
  const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.waitForTimeout(250); await page.screenshot({ path: path.join(shots, `${name}.png`) }); } };
  const hiddenRows = () => ev(() => window.__glUniver.getActiveWorkbook().getActiveSheet().getSheet().getHiddenRows().map((r) => [r.startRow + 1, r.endRow + 1]));
  const hiddenCols = () => ev(() => window.__glUniver.getActiveWorkbook().getActiveSheet().getSheet().getHiddenCols().map((r) => [r.startColumn, r.endColumn]));
  const menu = (name) => page.locator('.gcm .mi', { hasText: new RegExp(`^${name}(Ctrl.*)?$`) }).first();

  await clear('F1:I4');
  await copy('A1:B2');
  await select('F1');
  await right(grid[0] + 46 + 150 + 72 * 4 + 20, grid[1] + 20 + await rowAt(1));
  await shot('1-menu-chuot-phai');
  await page.locator('.gcm .cm-sub').first().hover();
  await page.locator('.gcm .pa-grid .pa-opt').nth(7).hover();
  assert.equal(await page.locator('.gcm .pa-name').textContent(), 'Giá trị và định dạng số');
  await shot('2-dan-dac-biet');
  await page.locator('.gcm .pa-row .pa-opt').nth(1).click();
  await page.waitForTimeout(400);
  assert.deepEqual(await vals('F2:G3'), ['0123', 5, 'Bút', 7]);
  ok('Menu chuột phải: bấm nút Giá trị dán đúng ô đang trỏ, bảng nút ghi tên kiểu dán');

  await select('F2');
  await page.mouse.click(grid[0] + 46 + 150 + 72 * 4 + 20, grid[1] + 20 + await rowAt(5));
  await page.keyboard.press('Control+Alt+V');
  await page.locator('.pa-dialog').waitFor();
  await shot('3-hop-thoai');
  await page.locator('.pa-dialog label', { hasText: 'Công thức' }).first().click();
  await page.locator('.pa-dialog label', { hasText: 'Chuyển hàng thành cột' }).click();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  assert.equal(await page.locator('.pa-dialog').count(), 0);
  assert.deepEqual(await vals('F6:G7'), ['0123', 'Bút', 5, 7]);
  ok('Ctrl+Alt+V mở hộp thoại, chọn và bấm Enter là dán');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Control+Shift+V');
  await page.waitForTimeout(400);
  assert.deepEqual((await read('F8')).map((c) => [c.v, c.bold]), [['0123', false]]);
  ok('Đóng hộp thoại xong dùng tiếp được bàn phím; Ctrl+Shift+V dán giá trị');

  /* ---------- Ẩn / Bỏ ẩn ---------- */
  await clear('F1:I9');
  await select('A1');
  await page.mouse.move(grid[0] + 18, grid[1] + 20 + await rowAt(1));
  await page.mouse.down(); await page.mouse.move(grid[0] + 18, grid[1] + 20 + await rowAt(4), { steps: 6 }); await page.mouse.up();
  await head(3);
  assert.deepEqual([await menu('Ẩn').count(), await menu('Xóa hàng 2 - 5').count(), await page.locator('.gcm .mi', { hasText: 'Xóa cột' }).count(), await menu('Bỏ ẩn').isDisabled()], [1, 1, 0, true]);
  await shot('4-an-hang');
  await menu('Ẩn').click();
  await page.waitForTimeout(300);
  assert.deepEqual(await hiddenRows(), [[2, 5]]);
  await shot('5-da-an');
  await head(0);
  await menu('Bỏ ẩn').click();
  await page.waitForTimeout(300);
  assert.deepEqual(await hiddenRows(), []);
  ok('Chọn hàng 2 đến 5, chuột phải Ẩn; chuột phải hàng bên cạnh, Bỏ ẩn');
  await undo();
  assert.deepEqual(await hiddenRows(), [[2, 5]]);
  await undo();
  assert.deepEqual(await hiddenRows(), []);
  ok('Hoàn tác được Ẩn và Bỏ ẩn');

  const colX = (c) => grid[0] + 46 + (c ? 150 + 72 * (c - 1) : 0) + 30;
  await page.mouse.click(colX(2), grid[1] + 10);
  await right(colX(2), grid[1] + 10);
  assert.equal(await menu('Chèn 1 cột bên trái').count(), 1);
  await menu('Ẩn').click();
  await page.waitForTimeout(300);
  assert.deepEqual(await hiddenCols(), [[2, 2]]);
  await right(colX(1), grid[1] + 10);
  await menu('Bỏ ẩn').click();
  await page.waitForTimeout(300);
  assert.deepEqual(await hiddenCols(), []);
  ok('Ẩn và Bỏ ẩn cột bằng chuột phải ở tiêu đề cột');

  await page.mouse.click(colX(1), grid[1] + 20 + await rowAt(1));
  await right(colX(1), grid[1] + 20 + await rowAt(1));
  await page.locator('.gcm .cm-sub', { hasText: 'Ẩn / Bỏ ẩn' }).hover();
  await shot('6-an-bo-an-tu-o');
  await page.locator('.gcm .cm-sub .mi', { hasText: 'Ẩn Hàng' }).first().click();
  await page.waitForTimeout(300);
  assert.deepEqual(await hiddenRows(), [[2, 2]]);
  await page.keyboard.press('Control+Shift+9');
  await page.waitForTimeout(300);
  assert.deepEqual(await hiddenRows(), []);
  await page.keyboard.press('Control+9');
  await page.waitForTimeout(300);
  assert.deepEqual(await hiddenRows(), [[2, 2]]);
  await page.mouse.click(colX(3), grid[1] + 20 + await rowAt(3));
  await page.keyboard.press('Control+0');
  await page.waitForTimeout(300);
  assert.deepEqual(await hiddenCols(), [[3, 3]]);
  ok('Từ một ô: menu Ẩn / Bỏ ẩn; phím Ctrl+9, Ctrl+Shift+9, Ctrl+0');
  await page.mouse.click(grid[0] + 12, grid[1] + 8);
  await page.keyboard.press('Control+Shift+9'); await page.keyboard.press('Control+Shift+0');
  await page.waitForTimeout(400);
  assert.deepEqual([await hiddenRows(), await hiddenCols()], [[], []]);
  await undo(); await undo();
  assert.deepEqual([await hiddenRows(), await hiddenCols()], [[[2, 2]], [[3, 3]]]);
  await page.mouse.click(grid[0] + 12, grid[1] + 8);
  await page.keyboard.press('Control+9');
  await page.waitForTimeout(300);
  assert.deepEqual(await hiddenRows(), [[2, 2]]);
  ok('Chọn cả trang tính: Bỏ ẩn hiện lại tất cả; không cho ẩn hết mọi hàng');

  /* ---------- Công cụ AI copy_range ---------- */
  const ai = (input) => ev(async (i) => { try { return await (await import('/src/aiSheetEdit.ts')).runSheetEditTool(window.__glUniver, 'copy_range', i); } catch (e) { return 'LỖI ' + e.message; } }, input);
  assert.match(await ai({ from: 'A1:C3', to: 'A5', to_sheet: 'Trang 2', transpose: true }), /^Copied A1:C3 to Trang 2!A5 \(all, transposed\)/);
  await page.waitForTimeout(400);
  assert.deepEqual(await ev(() => window.__glUniver.getActiveWorkbook().getSheetByName('Trang 2').getRange('A5:C7').getValues()), [['0123', 'Bút', ''], [5, 7, 3], [10, 7, 'x']]); // $B$1 ở trang mới đang trống, như Excel
  assert.match(await ai({ from: 'C1:C2', to: 'C1:C2', paste: 'values' }), /^Copied/);
  assert.match(await ai({ from: 'B3', to: 'B1:B2', paste: 'values', operation: 'multiply' }), /^Copied/);
  assert.deepEqual([await vals('B1:C2'), await fs_('C1:C2')], [[15, 10, 21, 12], [null, null]]);
  assert.match(await ai({ from: 'A1', to: 'A2', paste: 'xyz' }), /LỖI "paste" must be one of/);
  for (let i = 0; i < 3; i++) await undo();
  await select('A1', 'Bảng 1');
  assert.deepEqual([await vals('B1:C2'), await fs_('C1:C2')], [[5, 10, 7, 12], ['=B1*2', '=$B$1+B2']]);
  ok('Công cụ AI copy_range: sang trang khác, đổi công thức thành số, nhân cả vùng, hoàn tác');

  /* ---------- Lưu rồi mở lại ---------- */
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.keyboard.press('Control+S')]);
  const saved = fs.readFileSync(await dl.path());
  const back = XLSX.read(saved, { cellStyles: true }).Sheets['Bảng 1'];
  assert.deepEqual([!!back['!rows']?.[1]?.hidden, !!back['!rows']?.[2]?.hidden, !!back['!cols']?.[3]?.hidden], [true, false, true]);
  const page2 = await open(saved);
  assert.deepEqual(await page2.evaluate(() => { const s = window.__glUniver.getActiveWorkbook().getActiveSheet().getSheet(); return [s.getHiddenRows().map((r) => [r.startRow + 1, r.endRow + 1]), s.getHiddenCols().map((r) => [r.startColumn, r.endColumn])]; }), [[[2, 2]], [[3, 3]]]);
  ok('Lưu ra .xlsx rồi mở lại: hàng, cột vẫn đang ẩn');

  /* ---------- Như trong app Windows: trang không được đọc bảng tạm ---------- */
  // Một trang khác đóng vai Microsoft Excel: ghi vào bảng tạm đúng dạng HTML mà Excel ghi
  const excel = await ctx.newPage();
  await excel.goto(BASE);
  const fromExcel = async () => {
    await excel.bringToFront();
    assert.ok(await excel.evaluate(() => {
      const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40"><head><meta http-equiv=Content-Type content="text/html; charset=utf-8"><meta name=ProgId content=Excel.Sheet><meta name=Generator content="Microsoft Excel 15"><style><!--table {mso-displayed-decimal-separator:"\\.";} td {color:black; font-size:11.0pt; font-weight:400; font-family:Calibri, sans-serif;} .xl65 {font-weight:700; background:yellow; mso-number-format:"\\#\\,\\#\\#0";} .xl67 {mso-number-format:0%;}--></style></head><body link=blue vlink=purple><table border=0 cellpadding=0 cellspacing=0 width=128 style='border-collapse:collapse;width:96pt'><!--StartFragment--><col width=64 span=2 style='width:48pt'><tr height=20><td height=20 class=xl65 align=right width=64>1500</td><td class=xl65 width=64>Bút</td></tr><tr height=20><td height=20>0987</td><td class=xl67 align=right>25%</td></tr><!--EndFragment--></table></body></html>`;
      document.addEventListener('copy', (e) => { e.preventDefault(); e.clipboardData.setData('text/html', html); e.clipboardData.setData('text/plain', '1500\tBút\r\n0987\t25%\r\n'); }, { once: true });
      return document.execCommand('copy');
    }));
    await app.bringToFront();
    await app.evaluate(() => { document.hasFocus = () => false; window.dispatchEvent(new Event('blur')); setTimeout(() => delete document.hasFocus, 20); }); // trình duyệt ẩn không tự báo rời cửa sổ
  };
  const app = await open(book([[5, { t: 'n', f: 'A1*2', v: 10 }], [7, 'x']]), BASE_APP);
  assert.equal(await app.evaluate(() => navigator.clipboard), undefined);
  const cells = (a1) => app.evaluate((a) => { const ws = window.__glUniver.getActiveWorkbook().getActiveSheet(), r = ws.getRange(a), out = []; for (let i = r.getRow(); i <= r.getLastRow(); i++) for (let j = r.getColumn(); j <= r.getLastColumn(); j++) { const c = ws.getRange(i, j); out.push([c.getValue(), c.getFormula() || null, c.getCellStyle()?.bold ?? false]); } return out; }, a1);
  const v = async (a1) => (await cells(a1)).map((c) => c[0]);
  const box = (await app.locator('canvas').evaluateAll((l) => l.map((x) => x.getBoundingClientRect()).filter((r) => r.height > 200).map((r) => [r.x, r.y])))[0];
  const cell = async (r, c, button = 'left') => {
    const [x, y] = await app.evaluate(([i, j]) => { const s = window.__glUniver.getActiveWorkbook().getActiveSheet().getSheet(); let a = 0, b = 0; for (let k = 0; k < j; k++) a += s.getColumnWidth(k); for (let k = 0; k < i; k++) b += s.getRowHeight(k); return [a + s.getColumnWidth(j) / 2, b + s.getRowHeight(i) / 2]; }, [r, c]);
    await app.mouse.click(box[0] + 46 + x, box[1] + 20 + y, { button, delay: 60 });
    await app.waitForTimeout(250);
  };
  const key = async (k) => { await app.keyboard.press(k); await app.waitForTimeout(450); };
  const quick = async (r, c, i) => { await cell(r, c); await cell(r, c, 'right'); await app.locator('.gcm .pa-row .pa-opt').nth(i).click(); await app.waitForTimeout(450); };
  const hint = app.locator('.pa-wait');
  const PLAIN = [[1500, null, false], ['Bút', null, false], ['0987', null, false], [0.25, null, false]];

  await fromExcel();
  await cell(4, 0);
  await key('Control+Shift+V');
  assert.deepEqual(await cells('A5:B6'), PLAIN);
  await key('Control+Z');
  assert.ok((await v('A5:B6')).every((x) => (x ?? '') === ''));
  ok('App Windows: chép từ Excel, Ctrl+Shift+V dán giá trị, Hoàn tác một lần');

  await quick(4, 0, 1);
  assert.equal(await hint.textContent(), 'Bấm Ctrl+V để dán theo kiểu này (Esc để bỏ)');
  if (shots) await app.screenshot({ path: path.join(shots, '7-cho-ctrl-v.png') });
  await key('Control+V');
  assert.deepEqual([await cells('A5:B6'), await hint.count()], [PLAIN, 0]);
  await cell(7, 0);
  await key('Control+V');
  assert.deepEqual((await cells('A8:B8')).map((c) => [c[0], c[2]]), [[1500, true], ['Bút', true]]);
  ok('App Windows: bấm nút Giá trị rồi Ctrl+V; lần Ctrl+V sau đó dán bình thường');

  await cell(10, 0);
  await key('Control+Alt+V');
  await app.locator('.pa-dialog label', { hasText: 'Chuyển hàng thành cột' }).click();
  await key('Enter');
  assert.equal(await hint.count(), 1);
  await key('Control+V');
  assert.deepEqual((await cells('A11:B12')).map((c) => [c[0], c[2]]), [[1500, true], ['0987', false], ['Bút', true], [0.25, false]]);
  await cell(0, 3);
  await app.keyboard.press('Control+Alt+V');
  await app.locator('.pa-dialog label', { hasText: 'Giá trị' }).first().click();
  await app.locator('.pa-dialog label', { hasText: 'Cộng' }).click();
  await app.locator('.pa-dialog .btn.primary').click();
  await app.waitForTimeout(300);
  await key('Control+V');
  assert.equal((await v('D1'))[0], 1500);
  ok('App Windows: hộp thoại Dán đặc biệt rồi Ctrl+V (chuyển hàng thành cột, cộng)');

  for (const drop of [() => key('Escape'), () => cell(14, 0), () => key('ArrowDown')]) {
    await quick(13, 0, 1);
    assert.equal(await hint.count(), 1);
    await drop();
    assert.equal(await hint.count(), 0);
  }
  await cell(14, 0);
  await key('Control+V');
  assert.deepEqual((await cells('A15'))[0], [1500, null, true]);
  await quick(16, 0, 0);
  assert.deepEqual([await hint.count(), await app.locator('.toast').textContent()], [0, 'Bấm Ctrl+V để dán.']);
  await quick(16, 0, 5);
  assert.match(await app.locator('.toast').textContent(), /trong cùng tệp/);
  ok('App Windows: Esc, bấm chuột hay phím khác thì thôi chờ; Dán liên kết báo rõ khi chưa chép ô nào trong tệp');

  await cell(0, 1);
  await key('Control+C');
  await quick(18, 1, 2);
  assert.deepEqual([(await cells('B19'))[0][1], await hint.count()], ['=A19*2', 0]);
  await cell(19, 1);
  await key('Control+Shift+V');
  assert.deepEqual((await cells('B20'))[0], [10, null, false]);
  await app.evaluate(() => { document.hasFocus = () => false; window.dispatchEvent(new Event('blur')); setTimeout(() => delete document.hasFocus, 20); });
  await quick(20, 1, 5);
  assert.equal(await hint.count(), 1);
  await key('Control+V');
  assert.equal((await cells('B21'))[0][1], '=$B$1');
  await quick(21, 1, 2);
  assert.deepEqual([(await cells('B22'))[0][1], await hint.count()], ['=A22*2', 0]);
  await fromExcel();
  await quick(20, 3, 1);
  assert.equal(await hint.count(), 1);
  await key('Control+V');
  assert.deepEqual(await cells('D21:E22'), PLAIN);
  ok('App Windows: ô chép trong app dán ngay; chép tiếp bên Excel thì không dán nhầm bản cũ');

  assert.deepEqual(errors, []);
  ok('Không có lỗi trên trang');
} finally { await browser.close(); await vite.close(); }
