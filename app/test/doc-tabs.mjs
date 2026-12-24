// Kiểm thử hàng thẻ tài liệu khi mở nhiều tệp: mũi tên cuộn, lăn chuột, tự đưa thẻ đang mở vào tầm nhìn. Không cần Windows.
// Chạy: cd app && npm run build && node test/doc-tabs.mjs [thư mục lưu ảnh chụp] [giao diện: light, dark, summer...]
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const require = createRequire(import.meta.url);
const pw = (() => { try { return require('playwright'); } catch { return require('/opt/node-tools/node_modules/playwright'); } })();
const { PDFDocument } = require('pdf-lib');
const JSZip = require('jszip'), XLSX = require('xlsx');
const dist = path.resolve(import.meta.dirname, '../dist'), [, , shots, theme = 'light'] = process.argv;

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const web = http.createServer((req, res) => {
  const p = new URL(req.url, 'http://localhost').pathname;
  const f = path.join(dist, p === '/' ? 'index.html' : decodeURIComponent(p));
  if (!f.startsWith(dist) || !fs.existsSync(f)) return void res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => web.listen(0, r));
const BASE = `http://localhost:${web.address().port}`;

const docx = async (text) => {
  const z = new JSZip();
  z.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  z.file('_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  z.file('word/document.xml', `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`);
  return z.generateAsync({ type: 'nodebuffer' });
};
const pdf = async () => { const d = await PDFDocument.create(); d.addPage([595, 842]); return Buffer.from(await d.save()); };
const xlsx = () => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Mã', 'Số lượng'], ['A1', 5]]), 'Trang 1'); return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }); };
const NAMES = ['Báo giá thiết bị tháng 12.xlsx', 'Hợp đồng nguyên tắc 2026.docx', 'Hóa đơn 0319457640.pdf', 'Danh mục hàng tồn kho.xlsx', 'Văn bản công bố loại B.docx',
  'Biên bản bàn giao.docx', 'Phiếu nhập kho 118.pdf', 'Kế hoạch quý 1.xlsx', 'Công văn gửi Sở Y tế.docx', 'Bảng kê chi phí.xlsx', 'Giấy ủy quyền.docx', 'Hóa đơn 0319457655.pdf'];
const files = await Promise.all(NAMES.map(async (name) => ({ name, mimeType: 'application/octet-stream', buffer: name.endsWith('.pdf') ? await pdf() : name.endsWith('.docx') ? await docx(name) : xlsx() })));

let n = 0;
const ok = (name) => console.log(`✓ ${++n}. ${name}`);
const browser = await pw.chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 }, deviceScaleFactor: shots ? 2 : 1,
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 GreenLightOffice/1.4.44' });
  await ctx.route((u) => u.hostname !== 'localhost', (r) => r.abort());
  await ctx.addInitScript((th) => {
    localStorage.setItem('gl.lang', 'vi'); localStorage.setItem('gl.theme', th); window.__cmds = []; window.__GL_CUSTOM_FRAME__ = true;
    window.chrome = Object.assign(window.chrome || {}, { webview: { postMessage: (m) => window.__cmds.push(String(m)), addEventListener() {}, removeEventListener() {} } });
  }, theme);
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE);
  const input = page.locator('input[type=file][multiple]').first(), arrows = page.locator('.tabs-arrow'), strip = page.locator('.doc-strip');
  const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.mouse.move(640, 500); await page.waitForTimeout(300); await page.screenshot({ path: path.join(shots, `${name}.png`), clip: { x: 0, y: 0, width: page.viewportSize().width, height: 150 } }); } };
  /** Chờ cuộn xong rồi trả về vị trí cuộn */
  const settled = async () => { let a = -1, b = await strip.evaluate((e) => e.scrollLeft); while (a !== b) { a = b; await page.waitForTimeout(150); b = await strip.evaluate((e) => e.scrollLeft); } return b; };
  /** Thẻ nằm trọn trong khung cuộn? */
  const visible = (sel) => page.evaluate((s) => { const el = document.querySelector('.doc-strip'), r = el.getBoundingClientRect(), c = el.querySelector(s).getBoundingClientRect(); return c.left >= r.left - 1 && c.right <= r.right + 1; }, sel);

  await input.setInputFiles(files.slice(0, 2));
  await page.locator('.doc-strip .doc-tab').nth(1).waitFor();
  await settled();
  assert.equal(await arrows.count(), 0);
  ok('Ít thẻ: không có mũi tên cuộn');

  for (const f of files.slice(2)) { await input.setInputFiles(f); await page.waitForTimeout(60); }
  await page.waitForFunction((k) => document.querySelectorAll('.doc-strip .doc-tab').length === k, NAMES.length);
  const end = await settled();
  assert.equal(await arrows.count(), 2);
  assert.ok(end > 0 && await visible('.doc-tab.on') && await visible('.doc-tab:last-child'));
  assert.equal(await arrows.nth(1).getAttribute('aria-disabled'), 'true');
  const [bar, ctl] = await Promise.all([page.locator('.doc-tabs').boundingBox(), page.locator('.win-ctrls').boundingBox()]);
  assert.ok(bar.x + bar.width <= ctl.x && ctl.x + ctl.width <= 1281);
  ok('Mở 12 tệp: hiện hai mũi tên, tự cuộn tới tệp vừa mở, không đè nút cửa sổ');
  await shot('1-cuoi-hang');

  await arrows.nth(0).click();
  const back = await settled();
  assert.ok(back < end - 100);
  await shot('2-giua-hang');
  // Quét mọi vị trí cuộn: nút × còn bấm được luôn cách mũi tên đang bật một khoảng an toàn, và thẻ đang ẩn × thì bấm vào không mất thẻ
  const near = await strip.evaluate(async (e) => {
    const bad = [], frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    let hidden = 0;
    for (let x = 0; x <= e.scrollWidth - e.clientWidth; x += 9) {
      e.scrollLeft = x; await frame();
      const r = e.getBoundingClientRect(), [l, g] = [...document.querySelectorAll('.tabs-arrow')].map((a) => a.getAttribute('aria-disabled') === 'false');
      for (const b of e.querySelectorAll('.x')) {
        const c = b.getBoundingClientRect(), off = getComputedStyle(b).pointerEvents === 'none';
        if (c.right <= r.left || c.left >= r.right) continue;
        if (off) hidden++;
        else if ((l && c.left - r.left < 40) || (g && r.right - c.right < 20)) bad.push([x, Math.round(c.left - r.left), Math.round(r.right - c.right)]);
      }
    }
    return { bad, hidden };
  });
  assert.deepEqual(near.bad, []);
  assert.ok(near.hidden > 0);
  // Cuộn cho nút × của thẻ thứ hai nằm sát mũi tên trái rồi bấm đúng chỗ đó: thẻ được chọn, không bị đóng
  await strip.evaluate((e) => { const c = e.children[1]; e.scrollLeft = c.offsetLeft - e.offsetLeft + c.offsetWidth - 34; });
  await settled();
  const xb = await page.locator('.doc-strip .doc-tab').nth(1).locator('.x').boundingBox();
  await page.mouse.click(xb.x + xb.width / 2, xb.y + xb.height / 2);
  await settled();
  assert.equal(await page.locator('.doc-strip .doc-tab').count(), NAMES.length);
  assert.ok(await visible('.doc-tab.on') && await page.locator('.doc-strip .doc-tab').nth(1).evaluate((e) => e.classList.contains('on')));
  ok('Nút × sát mũi tên tạm ẩn: bấm hụt mũi tên chỉ chọn thẻ, không đóng thẻ');

  await strip.evaluate((e) => { e.scrollLeft = e.scrollWidth; });
  await settled();
  await arrows.nth(0).click(); await arrows.nth(0).click(); await arrows.nth(0).click(); await arrows.nth(0).click();
  assert.equal(await settled(), 0);
  assert.equal(await arrows.nth(0).getAttribute('aria-disabled'), 'true');
  assert.ok(await visible('.doc-tab:first-child'));
  ok('Mũi tên trái đưa về đầu hàng, bấm liên tiếp được cộng dồn');
  await shot('3-dau-hang');

  await page.evaluate(() => { window.__cmds.length = 0; });
  await arrows.nth(0).dblclick({ force: true });
  assert.deepEqual(await page.evaluate(() => window.__cmds.filter((c) => /win-(drag|maximize)/.test(c))), []);
  ok('Bấm đúp mũi tên đã mờ không kéo hay phóng to cửa sổ');

  await strip.hover();
  await page.mouse.wheel(0, 300);
  assert.ok(await settled() >= 200);
  await page.mouse.wheel(0, -600);
  assert.equal(await settled(), 0);
  ok('Lăn chuột trên hàng thẻ cuộn ngang');

  await page.locator('.doc-strip .doc-tab').first().click();
  await page.locator('.doc-tab.home').click();
  await page.keyboard.press('Control+Shift+Tab');
  await settled();
  assert.ok(await visible('.doc-tab.on') && await page.locator('.doc-strip .doc-tab').last().evaluate((e) => e.classList.contains('on')));
  await page.keyboard.press('Control+Tab'); await page.keyboard.press('Control+Tab');
  await settled();
  assert.ok(await visible('.doc-tab.on') && await page.locator('.doc-strip .doc-tab').first().evaluate((e) => e.classList.contains('on')));
  ok('Ctrl+Tab / Ctrl+Shift+Tab: thẻ đang mở luôn được đưa vào tầm nhìn');

  await page.locator('.doc-strip .doc-tab').nth(4).click();
  await page.setViewportSize({ width: 900, height: 760 });
  await settled();
  assert.ok(await visible('.doc-tab.on'));
  ok('Thu hẹp cửa sổ: thẻ đang mở vẫn thấy');
  await page.setViewportSize({ width: 1280, height: 760 });

  while (await page.locator('.doc-strip .doc-tab').count() > 3) await page.locator('.doc-strip .doc-tab .x').last().click();
  await settled();
  assert.equal(await arrows.count(), 0);
  assert.ok(await visible('.doc-tab:first-child') && await visible('.doc-tab:last-child'));
  ok('Đóng bớt thẻ: mũi tên tự ẩn');
  assert.deepEqual(errors, []);
  ok('Không có lỗi trên trang');
} finally { await browser.close(); web.close(); }
