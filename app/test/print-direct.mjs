// Kiểm thử trang In với "In nét" (PDFium, desktop/PdfiumPrint.cs) và "In tương thích" (cách cũ), không cần Windows:
// giả lập cầu nối chrome.webview của app Windows, ghi lại mọi lệnh giao diện gửi xuống, trả lời như vỏ app thật.
// Chạy: cd app && npm run build && node test/print-direct.mjs
// Không gửi gì ra ngoài: mọi yêu cầu tới máy khác localhost đều bị chặn (máy chủ đổi định dạng của Excel được giả lập).
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const app = path.resolve(import.meta.dirname, '..');
const pw = (() => { try { return require('playwright'); } catch { return require('/opt/node-tools/node_modules/playwright'); } })();
const { PDFDocument, StandardFonts, degrees } = require('pdf-lib');
const XLSX = require('xlsx');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-print-'));
const PORT = 4300 + Math.floor(Math.random() * 500);
const BASE = `http://localhost:${PORT}/`;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0 GreenLightOffice/1.4.43';
const PRINTER = 'Brother DCP-B7640DW';

/* ---------- Tệp mẫu ---------- */
async function makePdf(file, pages) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  pages.forEach(([w, h, rot], i) => {
    const p = doc.addPage([w, h]);
    p.drawText(`Page ${i + 1}`, { x: 60, y: h - 90, size: 30, font });
    if (rot) p.setRotation(degrees(rot));
  });
  const bytes = await doc.save();
  fs.writeFileSync(file, bytes);
  return Buffer.from(bytes);
}
const A4 = [595.28, 841.89];
const fourPdf = path.join(tmp, 'four.pdf');
const fourBytes = await makePdf(fourPdf, [A4, A4, A4, A4]);
const sheetPdf = await makePdf(path.join(tmp, 'sheet.pdf'), [A4, [841.89, 595.28]]);
const xlsxFile = path.join(tmp, 'bang.xlsx');
{
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Tên', 'Số lượng'], ['Giấy A4', 10], ['Mực in', 2]]), 'Sheet1');
  fs.writeFileSync(xlsxFile, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
}

/* ---------- Máy chủ xem thử (dist) ---------- */
if (!fs.existsSync(path.join(app, 'dist', 'index.html'))) { console.error('Run "npm run build" first'); process.exit(2); }
const server = spawn(process.execPath, [path.join(app, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--port', String(PORT), '--strictPort'], { cwd: app, stdio: 'ignore' });
for (let i = 0; ; i++) {
  try { if ((await fetch(BASE)).ok) break; } catch { /* chưa lên */ }
  if (i > 100) throw new Error('vite preview did not start');
  await new Promise((r) => setTimeout(r, 100));
}

/* ---------- Giả lập vỏ app Windows ---------- */
function shell(cfg) {
  localStorage.setItem('gl.lang', cfg.lang);
  if (!cfg.desktop) {
    window.__printed = 0;
    window.print = () => { window.__printed++; };
    return;
  }
  const ls = [];
  window.__sent = [];
  window.__replies = cfg.replies.slice();
  window.chrome = window.chrome || {};
  window.chrome.webview = {
    postMessage(m) {
      const d = typeof m === 'string' ? JSON.parse(m) : m;
      window.__sent.push(d);
      const reply = (r, ms) => setTimeout(() => ls.slice().forEach((f) => f({ data: r })), ms);
      if (d.type === 'printers-list') reply({ type: 'printers-result', id: d.id, printers: cfg.printers }, 20);
      else if (d.type === 'print-pages') reply({ type: 'printer-done', id: d.id }, 20);
      else if (d.type === 'direct-pdf-v1') {
        const r = window.__replies.length > 1 ? window.__replies.shift() : window.__replies[0];
        if (r) reply({ type: 'direct-pdf-done', id: d.id, ...r }, cfg.directDelay);
      }
    },
    addEventListener(t, f) { if (t === 'message') ls.push(f); },
    removeEventListener(t, f) { const i = ls.indexOf(f); if (i >= 0) ls.splice(i, 1); },
  };
  if (cfg.direct !== null) window.__GL_DIRECT_PDF__ = cfg.direct;
}

const browser = await pw.chromium.launch();
async function launch(o = {}) {
  const cfg = {
    desktop: o.desktop !== false, direct: o.direct === undefined ? 1 : o.direct, lang: o.lang || 'en', directDelay: o.directDelay ?? 60,
    replies: o.replies || [{ state: 'sent' }],
    printers: o.printers || [{ name: PRINTER, isDefault: true, network: true, status: 'ready', duplex: true, paper: [210, 297], sizes: [[210, 297], [216, 279], [148, 210]], dpi: 300 }],
  };
  const ctx = await browser.newContext({ userAgent: o.desktop === false ? undefined : UA, viewport: { width: 1400, height: 950 }, acceptDownloads: true });
  // Không để trang thử gọi ra ngoài (máy chủ GreenLight, AI...): chỉ localhost; máy chủ đổi định dạng trả về PDF mẫu
  await ctx.route((u) => !/^https?:\/\/localhost[:/]/.test(u.href) && !/^(blob|data):/.test(u.href), (r) => r.abort());
  await ctx.route(/\/api\/convert\?/, (r) => r.fulfill({ status: 200, contentType: 'application/pdf', body: sheetPdf }));
  await ctx.addInitScript(shell, cfg);
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  return page;
}
const sent = (page) => page.evaluate(() => window.__sent.map((d) => ({ ...d, data: d.data ? `<${d.data.length}>` : undefined })));
const sentFull = (page) => page.evaluate(() => window.__sent);
const of = (list, type) => list.filter((d) => d.type === type);
const unb64 = (s) => Buffer.from(s, 'base64').toString('utf8');

async function openPrint(page, file = fourPdf) {
  await page.goto(BASE);
  await page.locator('input[type=file]').first().setInputFiles(file);
  if (file.endsWith('.pdf')) await page.locator('.pdf-page').first().waitFor({ timeout: 20000 });
  else await page.waitForTimeout(2500);
  await page.keyboard.press('Control+p');
  await page.locator('.print-page').waitFor({ timeout: 20000 });
  await page.locator('.print-preview .pdf-page canvas').first().waitFor({ timeout: 30000 });
  await page.locator('.print-big:not([disabled])').waitFor({ timeout: 20000 });
  if (await page.evaluate(() => !!window.__sent)) await page.waitForFunction((n) => document.querySelector('.print-left .pcard-txt b')?.textContent === n, PRINTER, { timeout: 20000 });
}
async function pick(page, current, option) {
  await page.locator('.print-left .pcard', { hasText: current }).first().click();
  await page.locator('.pcard-menu [role=option]', { hasText: option }).first().click();
}
async function print(page) {
  await page.locator('.print-big').click();
  await page.locator('.print-big:not([disabled])').waitFor({ timeout: 60000 });
  await page.waitForTimeout(150);
}
const noteText = (page) => page.locator('.print-sent').textContent({ timeout: 2000 }).catch(() => '');
const errText = (page) => page.locator('.print-left .status.bad').textContent({ timeout: 2000 }).catch(() => '');

/* ---------- Các ca kiểm thử ---------- */
const results = [];
function check(cond, msg) { if (!cond) throw new Error(msg); }
const ONLY = process.env.ONLY || '';
async function test(name, fn) {
  if (ONLY && !name.includes(ONLY)) return;
  const t0 = Date.now();
  try { await fn(); results.push([true, name]); console.log(`✓ ${name} (${Date.now() - t0} ms)`); }
  catch (e) { results.push([false, name]); console.log(`✗ ${name}: ${e.message}`); }
}

await test('In nét: gửi đúng tệp PDF, máy in, tên tài liệu; không in thêm bằng cách cũ', async () => {
  const page = await launch();
  await openPrint(page);
  check(await page.locator('.print-sharp .gl-switch[aria-checked=true]').count() === 1, 'switch should be on by default');
  await print(page);
  const all = await sentFull(page);
  const d = of(all, 'direct-pdf-v1');
  check(d.length === 1, `direct-pdf-v1 x${d.length}`);
  check(of(all, 'print-pages').length === 0, 'legacy print-pages must not be sent');
  const m = d[0];
  check(unb64(m.name64) === PRINTER, 'printer ' + unb64(m.name64));
  check(unb64(m.doc64) === 'four.pdf', 'doc name ' + unb64(m.doc64));
  check(m.copies === 1 && m.duplex === 'one' && m.collate === 'yes' && m.pages === 'all', `job ${JSON.stringify({ ...m, data: '' })}`);
  check(Buffer.from(m.data, 'base64').equals(fourBytes), 'PDF bytes differ from the opened file');
  check(/^[a-z0-9]{1,20}$/.test(m.id), 'id ' + m.id);
  check((await noteText(page)) === 'Sent to the printer with sharp printing.', 'note: ' + await noteText(page));
  check(!(await errText(page)), 'error shown: ' + await errText(page));
  check(page.errors.length === 0, page.errors.join('; '));
  await page.context().close();
});

await test('In nét: số bản, hai mặt cạnh dài, không xếp bộ, trang 3,1,3', async () => {
  const page = await launch();
  await openPrint(page);
  await page.locator('.print-copies input').fill('3');
  await pick(page, 'Print One Sided', 'Flip pages on long edge');
  await pick(page, 'Collated', 'Uncollated');
  await page.locator('.pcard-pages input').fill('3,1,3');
  await print(page);
  const d = of(await sentFull(page), 'direct-pdf-v1');
  check(d.length === 1, `direct-pdf-v1 x${d.length}`);
  check(d[0].copies === 3 && d[0].duplex === 'long' && d[0].collate === 'no' && d[0].pages === '3,1,3', `job ${JSON.stringify({ ...d[0], data: '' })}`);
  await page.context().close();
});

await test('In nét: hai mặt cạnh ngắn, phạm vi 2-4', async () => {
  const page = await launch();
  await openPrint(page);
  await pick(page, 'Print One Sided', 'Flip pages on short edge');
  await page.locator('.pcard-pages input').fill('2-4');
  await print(page);
  const d = of(await sentFull(page), 'direct-pdf-v1');
  check(d.length === 1 && d[0].duplex === 'short' && d[0].pages === '2,3,4', `job ${JSON.stringify(d.map((x) => ({ ...x, data: '' })))}`);
  await page.context().close();
});

await test('Bộ in nét trả "legacy" (ô biểu mẫu không vẽ được): tự in bằng cách cũ, báo lý do', async () => {
  const page = await launch({ replies: [{ state: 'legacy', reason: 'form' }] });
  await openPrint(page);
  await print(page);
  const all = await sent(page);
  const i = all.findIndex((d) => d.type === 'direct-pdf-v1'), j = all.findIndex((d) => d.type === 'print-pages');
  check(i >= 0 && j > i, `order direct=${i} legacy=${j}`);
  check(of(all, 'print-pages').length === 1, 'print-pages x' + of(all, 'print-pages').length);
  const pp = of(all, 'print-pages')[0];
  check(Math.abs(pp.width - 8.2678) < 0.02 && Math.abs(pp.height - 11.6929) < 0.02, `paper ${pp.width} x ${pp.height}`);
  check(unb64(pp.name64) === PRINTER, 'legacy printer');
  check((await noteText(page)) === 'Sent with compatible printing because the PDF has form fields that sharp printing cannot draw.', 'note: ' + await noteText(page));
  await page.context().close();
});

for (const [reason, text] of [['no-paper', 'the printer has no paper of the document size'], ['engine: load 126', 'the sharp printing engine is not available for this job'], ['virtual-printer', 'this printer saves to a file'], ['mixed-size', 'the pages have different paper sizes'], ['open 3', 'the sharp printing engine could not read this PDF']]) {
  await test(`Lý do "${reason}" → in cách cũ, ghi chú đúng`, async () => {
    const page = await launch({ replies: [{ state: 'legacy', reason }] });
    await openPrint(page);
    await print(page);
    const all = await sent(page);
    check(of(all, 'print-pages').length === 1, 'print-pages x' + of(all, 'print-pages').length);
    check((await noteText(page)) === `Sent with compatible printing because ${text}.`, 'note: ' + await noteText(page));
    await page.context().close();
  });
}

await test('Bộ in nét báo lỗi giữa chừng: không tự in lại, báo xem hàng đợi', async () => {
  const page = await launch({ replies: [{ state: 'error', reason: 'page 2: render' }] });
  await openPrint(page);
  await print(page);
  const all = await sent(page);
  check(of(all, 'direct-pdf-v1').length === 1, 'direct x' + of(all, 'direct-pdf-v1').length);
  check(of(all, 'print-pages').length === 0, 'must not fall back after a partial job');
  const e = await errText(page);
  check(e === 'Printing stopped part way (page 2: render). Check the printer queue before printing again.', 'error: ' + e);
  check(!(await noteText(page)), 'no success note expected');
  await page.context().close();
});

await test('Bộ in nét đang bận / quá lâu: báo lỗi, không in cách cũ', async () => {
  for (const [reason, msg] of [['busy', 'Another print job is still being sent. Wait a moment, then press Print again.'], ['slow', 'The printer is taking a long time to accept the job. Check the printer queue before printing again.']]) {
    const page = await launch({ replies: [{ state: 'error', reason }] });
    await openPrint(page);
    await print(page);
    const all = await sent(page);
    check(of(all, 'print-pages').length === 0, reason + ': no legacy');
    check((await errText(page)) === msg, reason + ': ' + await errText(page));
    await page.context().close();
  }
});

await test('Nút In bị khoá khi đang gửi: bấm liên tiếp chỉ gửi một lệnh', async () => {
  const page = await launch({ directDelay: 1500 });
  await openPrint(page);
  await page.locator('.print-big').click();
  check(await page.locator('.print-big[disabled]').count() === 1, 'Print button should be disabled while sending');
  await page.locator('.print-big').click({ force: true, timeout: 1000 }).catch(() => {});
  await page.locator('.print-big').click({ force: true, timeout: 1000 }).catch(() => {});
  await page.locator('.print-big:not([disabled])').waitFor({ timeout: 10000 });
  check(of(await sent(page), 'direct-pdf-v1').length === 1, 'direct x' + of(await sent(page), 'direct-pdf-v1').length);
  await page.context().close();
});

for (const [label, current, option] of [['lề', 'Document Margins', 'Normal Margins'], ['số trang mỗi tờ', '1 Page Per Sheet', '2 Pages Per Sheet'], ['khổ giấy', 'Document paper size', 'A5'], ['hướng giấy', 'As in Document', 'Landscape Orientation']]) {
  await test(`Đổi ${label}: không gửi In nét, in cách cũ và nói rõ vì sao`, async () => {
    const page = await launch();
    await openPrint(page);
    await pick(page, current, option);
    await print(page);
    const all = await sent(page);
    check(of(all, 'direct-pdf-v1').length === 0, 'direct must not be sent');
    check(of(all, 'print-pages').length === 1, 'print-pages x' + of(all, 'print-pages').length);
    check((await noteText(page)) === 'Sent with compatible printing because paper size, orientation, margins or pages per sheet were changed.', 'note: ' + await noteText(page));
    await page.context().close();
  });
}

await test('Tắt In nét ở trang In: in cách cũ, nhớ lựa chọn sau khi mở lại', async () => {
  const page = await launch();
  await openPrint(page);
  await page.locator('.print-sharp .gl-switch').click();
  check(await page.locator('.print-sharp .gl-switch[aria-checked=false]').count() === 1, 'switch should be off');
  check((await page.locator('.print-sharp b').textContent()) === 'Compatible printing (classic)', 'label');
  check(await page.evaluate(() => localStorage.getItem('gl.print.directPdf.v1')) === 'legacy', 'stored value');
  await print(page);
  let all = await sent(page);
  check(of(all, 'direct-pdf-v1').length === 0 && of(all, 'print-pages').length === 1, 'legacy only');
  check(!(await noteText(page)), 'no note when the user chose compatible printing');
  await openPrint(page);
  check(await page.locator('.print-sharp .gl-switch[aria-checked=false]').count() === 1, 'switch should stay off after reload');
  await page.locator('.print-sharp .gl-switch').click();
  check(await page.evaluate(() => localStorage.getItem('gl.print.directPdf.v1')) === 'direct', 'stored value on');
  await print(page);
  all = await sent(page);
  check(of(all, 'direct-pdf-v1').length === 1 && of(all, 'print-pages').length === 0, 'direct again');
  await page.context().close();
});

await test('Tùy chọn > Chế độ in: cùng một lựa chọn với trang In', async () => {
  const page = await launch();
  await page.goto(BASE);
  await page.locator('text=File').first().click();
  await page.locator('.backstage >> text=Options').first().click().catch(async () => { await page.getByText('Options', { exact: true }).first().click(); });
  const sec = page.locator('section.opt', { hasText: 'Print mode' });
  await sec.waitFor({ timeout: 10000 });
  check(await sec.locator('.gl-switch[aria-checked=true]').count() === 1, 'on by default');
  await sec.locator('.gl-switch').click();
  check(await page.evaluate(() => localStorage.getItem('gl.print.directPdf.v1')) === 'legacy', 'stored legacy');
  check((await sec.locator('.print-sharp b').textContent()) === 'Compatible printing (classic)', 'label off');
  await openPrint(page);
  check(await page.locator('.print-sharp .gl-switch[aria-checked=false]').count() === 1, 'print page follows Options');
  await page.context().close();
});

await test('Máy không có bộ in nét (__GL_DIRECT_PDF__=0): không có nút gạt, in cách cũ, không ghi chú', async () => {
  const page = await launch({ direct: 0 });
  await openPrint(page);
  check(await page.locator('.print-sharp').count() === 0, 'switch must be hidden');
  await print(page);
  const all = await sent(page);
  check(of(all, 'direct-pdf-v1').length === 0 && of(all, 'print-pages').length === 1, 'legacy only');
  check(!(await noteText(page)), 'no note');
  await page.getByText('Options', { exact: true }).first().click();
  const sec = page.locator('section.opt', { hasText: 'Print mode' });
  await sec.waitFor({ timeout: 10000 });
  check((await sec.textContent()).includes('Sharp printing is not available on this computer'), 'Options note');
  check(await sec.locator('.gl-switch').count() === 0, 'no switch in Options');
  await page.context().close();
});

await test('Vỏ app cũ (không khai báo __GL_DIRECT_PDF__): như máy không có bộ in nét', async () => {
  const page = await launch({ direct: null });
  await openPrint(page);
  check(await page.locator('.print-sharp').count() === 0, 'switch must be hidden');
  await print(page);
  const all = await sent(page);
  check(of(all, 'direct-pdf-v1').length === 0 && of(all, 'print-pages').length === 1, 'legacy only');
  await page.context().close();
});

await test('"In bằng hộp thoại của hệ thống…" không đổi: mở PDF trong khung in, không gửi lệnh in nào', async () => {
  const page = await launch();
  await openPrint(page);
  await page.getByText('Print using system dialog…').click();
  await page.waitForSelector('iframe[src^="blob:"]', { state: 'attached', timeout: 5000 });
  const all = await sent(page);
  check(of(all, 'direct-pdf-v1').length === 0 && of(all, 'print-pages').length === 0, 'no print commands');
  await page.context().close();
});

await test('Xuất PDF ở trang In không đổi: tải đúng tệp', async () => {
  const page = await launch();
  await openPrint(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.print-left button', { hasText: 'Export to PDF' }).click()]);
  const f = path.join(tmp, 'export.pdf');
  await dl.saveAs(f);
  check(dl.suggestedFilename() === 'four.pdf', 'name ' + dl.suggestedFilename());
  check(fs.readFileSync(f).equals(fourBytes), 'exported bytes differ');
  check(of(await sent(page), 'direct-pdf-v1').length === 0, 'export must not print');
  await page.context().close();
});

await test('Excel: PDF của bảng tính đi In nét; đổi lề thì in cách cũ', async () => {
  const page = await launch();
  await openPrint(page, xlsxFile);
  check(await page.locator('.print-sharp').count() === 1, 'switch shown for sheets');
  await print(page);
  let d = of(await sentFull(page), 'direct-pdf-v1');
  check(d.length === 1, 'direct x' + d.length);
  check(Buffer.from(d[0].data, 'base64').equals(sheetPdf), 'sheet PDF bytes');
  check(unb64(d[0].doc64) === 'bang.xlsx', 'doc name ' + unb64(d[0].doc64));
  await pick(page, 'Document Margins', 'Narrow Margins');
  await print(page);
  const all = await sent(page);
  check(of(all, 'direct-pdf-v1').length === 1 && of(all, 'print-pages').length === 1, 'second print legacy');
  check(page.errors.length === 0, page.errors.join('; '));
  await page.context().close();
});

const sampleDocx = path.resolve(app, '..', 'onlyoffice', 'test', 'sample.docx');
await test('Word ở chế độ xem bảo vệ: PDF đổi từ tệp Word đi In nét', async () => {
  const page = await launch();
  await page.goto(BASE);
  await page.locator('input[type=file]').first().setInputFiles(sampleDocx);
  await page.getByRole('button', { name: 'Enable Editing' }).first().waitFor({ timeout: 20000 });
  await page.keyboard.press('Control+p');
  await page.locator('.print-preview .pdf-page canvas').first().waitFor({ timeout: 30000 });
  await page.waitForFunction((n) => document.querySelector('.print-left .pcard-txt b')?.textContent === n, PRINTER, { timeout: 20000 });
  check(await page.locator('.print-sharp').count() === 1, 'switch shown');
  await print(page);
  const d = of(await sentFull(page), 'direct-pdf-v1');
  check(d.length === 1 && unb64(d[0].doc64) === 'sample.docx', 'direct ' + d.length);
  check(Buffer.from(d[0].data, 'base64').equals(sheetPdf), 'converted PDF bytes');
  check(of(await sent(page), 'print-pages').length === 0, 'no legacy');
  check(page.errors.length === 0, page.errors.join('; '));
  await page.context().close();
});

await test('Word trình soạn cũ (trang dựng sẵn, vốn đã in nét): không đổi, vẫn in như trước', async () => {
  const page = await launch();
  await page.goto(BASE);
  await page.locator('input[type=file]').first().setInputFiles(sampleDocx);
  await page.getByRole('button', { name: 'Enable Editing' }).first().click({ timeout: 20000 });
  await page.waitForTimeout(3000);
  await page.keyboard.press('Control+p');
  await page.locator('.print-page .pages-view').waitFor({ timeout: 20000 });
  await page.waitForFunction((n) => document.querySelector('.print-left .pcard-txt b')?.textContent === n, PRINTER, { timeout: 20000 });
  check(await page.locator('.print-sharp').count() === 0, 'no switch on the classic Word print page');
  await print(page);
  const all = await sent(page);
  check(of(all, 'direct-pdf-v1').length === 0 && of(all, 'print-pages').length === 1, 'legacy print-pages only');
  check(page.errors.length === 0, page.errors.join('; '));
  await page.context().close();
});

await test('Giao diện tiếng Việt: nhãn và ghi chú', async () => {
  const page = await launch({ lang: 'vi', replies: [{ state: 'sent' }, { state: 'legacy', reason: 'no-paper' }] });
  await openPrint(page);
  check((await page.locator('.print-sharp b').textContent()) === 'In nét (mới)', 'label vi');
  await print(page);
  check((await noteText(page)) === 'Đã gửi tới máy in bằng In nét.', 'note vi: ' + await noteText(page));
  await print(page);
  check((await noteText(page)) === 'Đã in bằng In tương thích vì máy in không có khổ giấy của tài liệu.', 'note vi 2: ' + await noteText(page));
  await page.locator('.print-sharp .gl-switch').click();
  check((await page.locator('.print-sharp b').textContent()) === 'In tương thích (cách cũ)', 'label vi off');
  await page.context().close();
});

await test('Trình duyệt (không phải app Windows): không có nút gạt, in bằng hộp thoại trình duyệt', async () => {
  const page = await launch({ desktop: false });
  await openPrint(page);
  check(await page.locator('.print-sharp').count() === 0, 'switch must be hidden');
  await page.locator('.print-big').click();
  await page.waitForSelector('iframe[src^="blob:"]', { state: 'attached', timeout: 5000 });
  await page.getByText('Options', { exact: true }).first().click();
  await page.locator('section.opt', { hasText: 'AutoSave' }).or(page.locator('section.opt', { hasText: 'Format conversion' })).first().waitFor({ timeout: 10000 });
  check(await page.locator('section.opt', { hasText: 'Print mode' }).count() === 0, 'no Print mode section in the browser');
  await page.context().close();
});

await browser.close();
server.kill();
fs.rmSync(tmp, { recursive: true, force: true });
const failed = results.filter(([ok]) => !ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
