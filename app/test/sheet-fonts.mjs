// Kiểm thử: phông, cỡ chữ, căn lề của ô nhập thêm vào cột / hàng đã định dạng sẵn còn nguyên sau khi lưu rồi mở lại.
//
// Lỗi cũ (có tới bản 1.4.47): định dạng của cả cột nằm ở <col style>, ô trống không có kiểu riêng. Gõ ngày vào ô như vậy thì Univer
// gắn cho ô một kiểu chỉ có định dạng số; trên màn hình ô vẫn lấy phông của cột, nhưng khi lưu, ô bị ghi là "phông mặc định + định dạng số".
// Mở lại tệp thì ô thành Calibri 11, căn phải. Ô chữ ở cột bên cạnh không bị vì không có kiểu riêng.
//
// Chạy: cd app && node test/sheet-fonts.mjs   (tự bật máy chủ Vite; lần đầu sau khi cài gói có thể phải chạy lại, xem sheet-paste-hide.mjs)
//   GL_REPO=<thư mục mã nguồn khác>  chạy trên một bản khác (vd. bản cũ, để thấy ca nào bắt được lỗi)
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const app = process.env.GL_REPO ? path.resolve(process.env.GL_REPO, 'app') : path.resolve(import.meta.dirname, '..');
const need = createRequire(path.join(app, 'package.json'));
const { createServer } = await import(need.resolve('vite'));
const pw = (() => { try { return require('playwright'); } catch { return require('/opt/node-tools/node_modules/playwright'); } })();
const JSZip = need('jszip');
const vite = await createServer({ root: app, logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false } });
await vite.listen();
const BASE = `http://localhost:${vite.httpServer.address().port}/`;

/* ---------- Tệp mẫu như Excel ghi: cột A (ngày) và B (chữ) định dạng cả cột, hàng 8 định dạng cả hàng ---------- */
const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
async function sample() {
  const z = new JSZip(), T = 'application/vnd.openxmlformats-officedocument.spreadsheetml.', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  z.file('[Content_Types].xml', `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${T}worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${T}styles+xml"/></Types>`);
  z.file('_rels/.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  z.file('xl/_rels/workbook.xml.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>`);
  z.file('xl/workbook.xml', `${HEAD}<workbook ${NS} xmlns:r="${R}"><sheets><sheet name="Chi" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  const tnr = (sz, x = '') => `<font>${x}<sz val="${sz}"/><color theme="1"/><name val="Times New Roman"/></font>`;
  z.file('xl/styles.xml', `${HEAD}<styleSheet ${NS}><fonts count="3"><font><sz val="11"/><color theme="1"/><name val="Calibri"/></font>${tnr(13)}${tnr(14, '<b/>')}</fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`);
  z.file('xl/worksheets/sheet1.xml', `${HEAD}<worksheet ${NS}><cols><col min="1" max="1" width="16" style="1" customWidth="1"/><col min="2" max="2" width="40" style="2" customWidth="1"/></cols><sheetData><row r="1"><c r="A1" s="1"><v>1</v></c><c r="B1" s="2" t="inlineStr"><is><t>Thanh toán</t></is></c><c r="C1"><v>5</v></c></row><row r="8" s="3" customFormat="1"/></sheetData></worksheet>`);
  return z.generateAsync({ type: 'nodebuffer' });
}

let n = 0, failed = 0;
const step = async (name, fn) => { try { await fn(); console.log(`✓ ${++n}. ${name}`); } catch (e) { failed++; console.log(`✗ ${++n}. ${name}\n    ${String(e.message).split('\n').slice(0, 12).join('\n    ')}`); } };
const browser = await pw.chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  await ctx.route((u) => u.hostname !== 'localhost', (r) => r.abort());
  const open = async (buffer) => {
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    await page.addInitScript(() => { localStorage.setItem('gl.lang', 'vi'); localStorage.setItem('gl.theme', 'light'); });
    await page.goto(BASE);
    await page.locator('input[type=file][multiple]').first().setInputFiles({ name: 'Chi.xlsx', mimeType: 'application/octet-stream', buffer });
    await page.waitForFunction(() => window.__glUniver?.getActiveWorkbook?.() && [...document.querySelectorAll('canvas')].some((c) => c.getBoundingClientRect().height > 200), null, { timeout: 90000 });
    await page.waitForTimeout(2000);
    return page;
  };
  /** Kiểu nhìn thấy của ô (đã ghép cột, hàng, ô) */
  const look = (page, a1) => page.evaluate((a) => {
    const ws = window.__glUniver.getActiveWorkbook().getActiveSheet(), r = ws.getRange(a), raw = ws.getSheet(), i = r.getRow(), j = r.getColumn();
    const c = raw.getCellRaw(i, j) ?? {}, s = raw.getComposedCellStyleByCellData(i, j, c) ?? {};
    return { v: c.v ?? c.p?.body?.dataStream?.replace(/\r?\n$/, '') ?? null, ff: s.ff ?? null, fs: s.fs ?? null, b: s.bl ? 1 : 0, ht: s.ht || 0, vt: s.vt || 0, n: s.n?.pattern ?? null, bg: s.bg?.rgb?.toLowerCase() ?? null };
  }, a1);
  const save = async (page) => {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.keyboard.press('Control+S')]);
    return fs.readFileSync(await dl.path());
  };
  const type = async (page, a1, text) => {
    await page.evaluate((a) => window.__glUniver.getActiveWorkbook().getActiveSheet().getRange(a).activate(), a1);
    await page.waitForTimeout(150);
    await page.keyboard.type(text, { delay: 15 });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(250);
  };

  const page = await open(await sample());
  await type(page, 'A2', '08/12/2026'); await type(page, 'B2', 'Thanh toán tiền hoa');
  await type(page, 'A3', '15%');
  await type(page, 'A8', '11/12/2026'); await type(page, 'C2', '16/12/2026');
  await page.evaluate(() => {
    const u = window.__glUniver, ws = u.getActiveWorkbook().getActiveSheet();
    ws.getRange('A4:B4').setBackground('#ffff00');                                                  // tô màu ô trống
    ws.getRange('A5').setNumberFormat('#,##0'); ws.getRange('A5').setValue(1200);
    ws.getRange('B6').setBorder(u.Enum.BorderType.ALL, u.Enum.BorderStyleTypes.THIN, '#ff0000');     // kẻ viền ô trống
    ws.getRange('A9:Z9').setFontWeight('bold');                                                      // in đậm một dải
  });
  await page.waitForTimeout(400);
  const cells = ['A1', 'B1', 'C1', 'A2', 'B2', 'C2', 'A3', 'A4', 'B4', 'A5', 'B6', 'A8', 'B8', 'C8', 'A9', 'B9', 'C9', 'A20', 'B20', 'C20'];
  const before = {}; for (const a of cells) before[a] = await look(page, a);
  if (process.env.DEBUG) console.log(before);
  const saved = await save(page);
  if (process.env.OUT) fs.writeFileSync(process.env.OUT, saved);
  const page2 = await open(saved);
  const after = {}; for (const a of cells) after[a] = await look(page2, a);
  await step('Trước khi lưu: gõ ngày vào cột Times New Roman 13 căn giữa vẫn hiện đúng phông', () => {
    assert.deepEqual([before.A2.ff, before.A2.fs, before.A2.ht], ['Times New Roman', 13, 2]);
    assert.match(before.A2.n ?? '', /d/);
  });
  for (const [a, what] of Object.entries({ A2: 'gõ ngày vào cột có định dạng', B2: 'gõ chữ vào cột có định dạng', A3: 'gõ phần trăm', A4: 'tô màu ô trống', B4: 'tô màu ô trống', A5: 'đặt định dạng số', B6: 'kẻ viền ô trống', A8: 'gõ ngày vào hàng có định dạng', B8: 'ô trống nơi hàng và cột giao nhau', A9: 'in đậm', B9: 'in đậm', C2: 'gõ ngày vào cột không định dạng', C1: 'ô mặc định', C9: 'in đậm ở cột không định dạng', A20: 'ô trống trong cột', C20: 'ô trống mặc định' }))
    await step(`Lưu rồi mở lại giống như trước khi lưu: ${a} (${what})`, () => assert.deepEqual(after[a], before[a]));
  await step('Lưu lần hai không đổi gì thêm', async () => {
    const page3 = await open(await save(page2));
    for (const a of cells) assert.deepEqual(await look(page3, a), after[a], a);
  });

  /* ---------- Chọn cả cột / cả hàng rồi đổi phông ngay trong app, sau đó nhập tiếp ---------- */
  const p4 = await open(await sample());
  await p4.evaluate(async () => {
    const u = window.__glUniver, ws = u.getActiveWorkbook().getActiveSheet(), sid = ws.getSheetId(), unitId = u.getActiveWorkbook().getId();
    const set = (range, type, value) => u.executeCommand('sheet.command.set-style', { unitId, subUnitId: sid, range, style: { type, value } });
    const col = { startRow: 0, endRow: ws.getMaxRows() - 1, startColumn: 3, endColumn: 3, rangeType: 2 }, row = { startRow: 11, endRow: 11, startColumn: 0, endColumn: ws.getMaxColumns() - 1, rangeType: 1 };
    await set(col, 'ff', 'Times New Roman'); await set(col, 'fs', 15); await set(col, 'ht', 3); await set(row, 'bl', 1);
  });
  await type(p4, 'D2', '08/12/2026'); await type(p4, 'D12', '09/12/2026'); await type(p4, 'D3', 'Chữ thường'); await type(p4, 'A12', '10/12/2026');
  const cs = ['D1', 'D2', 'D3', 'D12', 'A12', 'B12', 'C12', 'D30', 'E12'], b4 = {};
  for (const a of cs) b4[a] = await look(p4, a);
  if (process.env.DEBUG) console.log(b4);
  const p5 = await open(await save(p4));
  await step('Đổi phông cả cột trong app: ô nhập sau đó hiện đúng phông', () => assert.deepEqual([b4.D2.ff, b4.D2.fs, b4.D12.ff, b4.D12.b, b4.A12.ff], ['Times New Roman', 15, 'Times New Roman', 1, 'Times New Roman']));
  for (const a of cs) await step(`Đổi phông cả cột, in đậm cả hàng trong app, lưu rồi mở lại: ${a}`, async () => assert.deepEqual(await look(p5, a), b4[a]));
} finally { await browser.close(); await vite.close(); }
console.log(failed ? `\n${failed}/${n} ca hỏng` : `\nĐạt cả ${n} ca`);
process.exit(failed ? 1 : 0);
