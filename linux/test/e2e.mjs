// Thử vỏ Linux trên app thật, qua cổng gỡ lỗi. Cần X11 (Xvfb + openbox cũng được), xdotool, CUPS có ít nhất một máy in, openssl.
//   GL_INSTANCE=thu greenlight-office --remote-debugging-port=9333 &
//   node linux/test/e2e.mjs --port 9333 --dir <thư mục app ghi được> --pw <thư mục có node_modules/playwright-core> [--printer tên] [--exe lệnh mở app]
// Phần soạn thảo (Văn bản, Bảng tính, Trình chiếu) thử bằng desktop/test/phong-chu/kiem-1448.mjs, chạy được trên cả hai hệ điều hành.
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const dir = path.resolve(arg('--dir', '.')), exe = arg('--exe', 'greenlight-office'), port = arg('--port', '9333');
const { chromium } = createRequire(path.join(path.resolve(arg('--pw', 'app')), 'x.js'))('playwright-core');
const req = createRequire(new URL('../../app/package.json', import.meta.url));
const { PDFDocument, StandardFonts } = req('pdf-lib'), XLSX = req('xlsx');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, what, ms = 15000) => { const end = Date.now() + ms; for (;;) { let v; try { v = await fn(); } catch { v = false; } if (v) return v; if (Date.now() > end) throw new Error('Chờ quá lâu: ' + what); await sleep(80); } };
const x = (...a) => execFileSync('xdotool', a, { encoding: 'utf8' }).trim();

/* ---------- Tệp mẫu ---------- */
const sheet = (rows) => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Trang 1'); return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }); };
const pdf = await PDFDocument.create(), font = await pdf.embedFont(StandardFonts.Helvetica);
for (let i = 1; i <= 3; i++) pdf.addPage([595.28, 841.89]).drawText(`Trang so ${i}`, { x: 60, y: 760, size: 30, font });
const F = { a: 'Báo giá tháng 12.xlsx', b: 'Tồn kho.xlsx', p: 'Hồ sơ in.pdf' };
const put = (n, b) => fs.writeFileSync(path.join(dir, n), b, { mode: 0o666 });
put(F.a, sheet([['Mã', 'Số lượng'], ['A1', 5]])); put(F.b, sheet([['Mã', 'Tồn'], ['B2', 9]])); put(F.p, await pdf.save({ useObjectStreams: false }));

const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
const ctx = browser.contexts()[0];
const pages = () => ctx.pages().filter((p) => p.url().startsWith('http://greenlight.app/'));
const w1 = pages()[0];
const errs = []; const watch = (p) => p.on('pageerror', (e) => errs.push(e.message)); watch(w1); ctx.on('page', watch);
const call = (p, type, reply, extra = {}) => p.evaluate(([t, r, e]) => new Promise((ok, no) => {
  const id = 'x' + Math.random().toString(36).slice(2, 9), h = (ev) => { if (ev.data.type === r && ev.data.id === id) { chrome.webview.removeEventListener('message', h); ok(ev.data); } };
  chrome.webview.addEventListener('message', h); chrome.webview.postMessage(JSON.stringify({ type: t, id, ...e })); setTimeout(() => no(new Error(t + ': không trả lời')), 20000);
}), [type, reply, extra]);
const b64 = (s) => Buffer.from(s).toString('base64');
const tabs = (p) => p.locator('.doc-strip .doc-tab .tab-name').allTextContents();
const open = async (n) => { spawn(exe, [path.join(dir, n)], { stdio: 'ignore' }); };
const grid = (p) => p.locator('.doc-slot:not([style*="none"]) canvas').evaluateAll((l) => l.map((c) => c.getBoundingClientRect()).filter((r) => r.height > 200).map((r) => [r.x, r.y])[0]);
let bad = 0, n = 0;
const step = async (name, fn) => {
  try { const r = await fn(); console.log(`✓ ${++n}. ${name}`, r === undefined ? '' : JSON.stringify(r)); }
  catch (e) { bad++; console.log(`✗ ${++n}. ${name}:`, String(e.message).split('\n').slice(0, 4).join(' ')); await w1.screenshot({ path: path.join(dir, `loi-${n}.png`) }).catch(() => {}); }
};
const only = arg('--only', '');
const T = async (name, fn) => { if (!only || name.includes(only)) await step(name, fn); };

await T('Nhận đúng là app Linux, không mời cài bộ cài Windows', async () => {
  const urls = []; w1.on('request', (r) => { if (r.url().includes('/api/update') || r.url().includes('linux.json')) urls.push(new URL(r.url()).pathname); });
  await w1.evaluate(() => window.dispatchEvent(new CustomEvent('gl-update-ask', { detail: { back: false } })));
  await until(() => urls.length, 'hỏi bản mới');
  assert.deepEqual(urls, ['/site/linux.json']);
  const ua = await w1.evaluate(() => navigator.userAgent);
  assert.match(ua, /Linux x86_64.* GreenLightOffice\/\d+\.\d+\.\d+$/); assert.equal(ua.match(/GreenLightOffice/g).length, 1); assert.doesNotMatch(ua, /Electron/);
});
await T('Trang không chạm được vào Node.js, địa chỉ ngoài app không có cầu nối', async () => {
  assert.deepEqual(await w1.evaluate(() => [typeof require, typeof process, typeof module]), ['undefined', 'undefined', 'undefined']);
  assert.equal(await w1.evaluate(() => fetch('http://greenlight.app/..%2f..%2fpackage.json').then((r) => r.status)), 404);
  assert.equal(await w1.evaluate(() => fetch('http://localfile.greenlight.app/khong-co').then((r) => r.status)), 404);
  const f = await call(w1, 'disk-open-path', 'disk-reply', { path64: b64('/etc/passwd') }); assert.equal(f.ok, false);
});
await T('Thông tin phần cứng, danh sách máy in', async () => {
  await call(w1, 'sys-info', 'sys-info'); await sleep(400);
  const s = (await call(w1, 'sys-info', 'sys-info')).data; assert.ok(s.cores > 0 && s.memTotal > s.memUsed && s.memUsed > 0 && s.disks.length && s.cpu !== null, JSON.stringify(s));
  const l = (await call(w1, 'printers-list', 'printers-result')).printers; assert.ok(l.length);
  return l.map((p) => [p.name, p.duplex, p.paper, p.sizes?.length]);
});
await T('Mở tệp từ lần chạy thứ hai của app: thành thẻ mới, tên có dấu', async () => {
  await open(F.a); await until(async () => (await tabs(w1)).includes(F.a), 'mở ' + F.a, 30000);
  await open(F.b); await until(async () => (await tabs(w1)).includes(F.b), 'mở ' + F.b, 30000);
  assert.equal(pages().length, 1);
});
await T('Tách thẻ thành cửa sổ riêng, giữ thay đổi chưa lưu, Lưu ghi đúng tệp gốc', async () => {
  await w1.locator('.doc-strip .doc-tab', { hasText: F.b }).click();
  const g = await until(() => grid(w1), 'bảng tính', 60000); await sleep(1500);
  await w1.mouse.click(g[0] + 86, g[1] + 90); await w1.keyboard.type('Sửa trước khi tách', { delay: 20 }); await w1.keyboard.press('Enter');
  await until(async () => (await tabs(w1)).includes('● ' + F.b), 'dấu chưa lưu');
  // Kéo bằng chuột thật của màn hình (xdotool), như người dùng
  const b = await w1.locator('.doc-strip .doc-tab', { hasText: F.b }).boundingBox(), o = await w1.evaluate(() => [screenX, screenY]);
  const X = Math.round(o[0] + b.x + b.width / 2), Y = Math.round(o[1] + b.y + b.height / 2);
  x('mousemove', X, Y, 'mousedown', 1); await sleep(150);
  for (let i = 1; i <= 15; i++) { x('mousemove', X - i * 6, Y + i * 22); await sleep(30); }
  await sleep(500);
  const ghost = ctx.pages().find((p) => p.url().endsWith('ghost.html')); assert.equal(await ghost?.locator('span').textContent(), F.b);
  if (arg('--shots', '')) execFileSync('import', ['-window', 'root', path.join(arg('--shots', ''), 'keo-the.png')]);
  x('mouseup', 1);
  const w2 = await until(() => pages().find((p) => p !== w1), 'cửa sổ mới');
  await until(async () => (await tabs(w2)).join() === '● ' + F.b && (await tabs(w1)).join() === F.a, 'thẻ sang cửa sổ mới', 30000);
  await until(() => grid(w2), 'bảng tính ở cửa sổ mới', 60000); await sleep(800);
  const before = fs.statSync(path.join(dir, F.b)).mtimeMs;
  await w2.bringToFront(); await w2.keyboard.press('Control+s');
  await until(() => fs.statSync(path.join(dir, F.b)).mtimeMs !== before, 'ghi tệp gốc'); await sleep(500);
  const cells = XLSX.utils.sheet_to_json(XLSX.readFile(path.join(dir, F.b)).Sheets['Trang 1'], { header: 1 }).flat();
  assert.ok(cells.includes('Sửa trước khi tách') && cells.includes('B2'), JSON.stringify(cells));
});
await T('Gộp thẻ trở lại cửa sổ đầu: cửa sổ trống đóng lại', async () => {
  const w2 = pages().find((p) => p !== w1);
  const at = async (p, sel, dx = 0) => { const b = await p.locator(sel).first().boundingBox(), o = await p.evaluate(() => [screenX, screenY]); return [Math.round(o[0] + b.x + b.width / 2 + dx), Math.round(o[1] + b.y + b.height / 2)]; };
  const [X, Y] = await at(w2, '.doc-strip .doc-tab'), [X1, Y1] = await at(w1, '.doc-strip .doc-tab', 60);
  x('mousemove', X, Y, 'mousedown', 1); await sleep(150);
  for (let i = 1; i <= 20; i++) { x('mousemove', Math.round(X + (X1 - X) * i / 20), Math.round(Y + (Y1 - Y) * i / 20)); await sleep(30); }
  await sleep(300); x('mouseup', 1);
  await until(async () => (await tabs(w1)).length === 2 && pages().length === 1, 'gộp thẻ', 30000);
});
await T('Kéo thanh tiêu đề dời cửa sổ, nút phóng to / thu về', async () => {
  const pos = () => w1.evaluate(() => [screenX, screenY, outerWidth]);
  await w1.locator('.win-ctrls .win-btn').nth(1).click(); await sleep(600);
  const a = await pos(), t = await w1.locator('.doc-strip').boundingBox();
  const X = Math.round(a[0] + t.x + t.width + 40), Y = a[1] + 18;   // chỗ trống bên phải hàng thẻ
  x('mousemove', X, Y, 'mousedown', 1); await sleep(100);
  for (let i = 1; i <= 8; i++) { x('mousemove', X - i * 5, Y + i * 8); await sleep(40); }
  x('mouseup', 1); await sleep(500);
  const b = await pos(); assert.ok(b[1] - a[1] > 30 && a[0] - b[0] > 15, JSON.stringify([a, b]));
  await w1.locator('.win-ctrls .win-btn').nth(1).click(); await sleep(600);
  assert.ok((await pos())[2] > b[2], 'phóng to lại');
});
await T('In PDF thẳng ra máy in: đúng máy, số bản, trang, hai mặt, khổ giấy', async () => {
  const printer = arg('--printer', (await call(w1, 'printers-list', 'printers-result')).printers[0].name);
  const r = await call(w1, 'direct-pdf-v1', 'direct-pdf-done', { name64: b64(printer), doc64: b64('Hồ sơ in'), copies: 2, duplex: 'long', collate: 'yes', pages: '1,3', data: fs.readFileSync(path.join(dir, F.p)).toString('base64') });
  assert.deepEqual([r.state, r.reason], ['sent', undefined]);
  const no = await call(w1, 'direct-pdf-v1', 'direct-pdf-done', { name64: b64('Khong co may nay'), doc64: '', copies: 1, duplex: '', collate: 'yes', pages: 'all', data: 'JVBERi0=' });
  assert.match(no.reason, /Printer not found/);
});
await T('Xuất PDF từ trang đang mở đúng khổ giấy', async () => {
  const r = await call(w1, 'print-pdf', 'pdf-result', { width: 8.27, height: 11.69 });
  const d = await PDFDocument.load(Buffer.from(r.data, 'base64')), s = d.getPage(0).getSize(); assert.ok(Math.abs(s.width - 595) < 2 && Math.abs(s.height - 842) < 2, JSON.stringify(s));
});
await T('Hộp nhập tên (window.prompt) trả đúng chữ đã gõ, Hủy trả null', async () => {
  const ask = () => w1.evaluate(() => window.prompt('Đổi tên trang tính', 'Trang 1'));
  const dlg = () => until(() => ctx.pages().find((p) => p.url().endsWith('prompt.html')), 'hộp nhập');
  let r = ask(), d = await dlg(); await d.fill('#v', 'Tồn kho quý 4'); await d.locator('#o').click().catch(() => {}); assert.equal(await r, 'Tồn kho quý 4');
  await sleep(300); r = ask(); d = await dlg(); await d.locator('#c').click().catch(() => {}); assert.equal(await r, null);
});
await T('Kiểm tra chữ ký số: chữ ký đúng, và nội dung bị sửa', async () => {
  const t = fs.mkdtempSync('/tmp/gl-ky-'), f = (s) => path.join(t, s), sh = (...a) => execFileSync('openssl', a, { stdio: 'pipe' });
  sh('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', f('k'), '-out', f('c'), '-days', '30', '-subj', '/CN=CONG TY THU NGHIEM/O=Thu', '-utf8'); fs.writeFileSync(f('d'), 'noi dung');
  sh('cms', '-sign', '-binary', '-in', f('d'), '-signer', f('c'), '-inkey', f('k'), '-outform', 'DER', '-out', f('s'));
  const v = (data) => call(w1, 'sign-verify', 'sign-verified', { data: b64(data), cms: fs.readFileSync(f('s')).toString('base64') });
  const ok = await v('noi dung'); assert.deepEqual([ok.valid, ok.trusted, ok.signer], [true, false, 'CONG TY THU NGHIEM']); assert.ok(Math.abs(Date.parse(ok.time) - Date.now()) < 120000, ok.time);
  assert.equal((await v('noi dung khac')).valid, false);
  fs.rmSync(t, { recursive: true });
});
await T('Lưu Như: hộp thoại Lưu của hệ thống, ghi đúng chỗ đã chọn', async () => {
  const to = path.join(dir, 'Bản sao mới.xlsx'); fs.rmSync(to, { force: true });
  const r = call(w1, 'disk-save', 'disk-reply', { path64: b64(path.join(dir, F.a)), name64: b64('Bản sao mới.xlsx'), dialog: '1', data: b64('thu') });
  await until(() => { try { return x('search', '--onlyvisible', '--name', '^(Lưu|Save)$'); } catch { return ''; } }, 'hộp thoại Lưu'); await sleep(700); x('key', 'alt+s');   // hộp thoại GTK của Electron không nhận Enter làm nút mặc định
  const s = await r; assert.equal(s.path, to); assert.equal(fs.readFileSync(to, 'utf8'), 'thu');
});
await T('Bản tự động lưu: ghi, liệt kê, đọc, xoá', async () => {
  await call(w1, 'autosave-write', 'disk-reply', { key: 'thu1', name64: b64('Nháp.docx'), data: b64('noi dung nhap') });
  assert.equal((await call(w1, 'autosave-list', 'disk-reply')).files.filter((f) => f.file.startsWith('thu1~')).length, 0, 'bản đang dùng thì không hỏi khôi phục');
  assert.equal(Buffer.from((await call(w1, 'autosave-read', 'disk-reply', { name64: b64('thu1~Nháp.docx') })).data, 'base64').toString(), 'noi dung nhap');
  assert.ok((await call(w1, 'autosave-read', 'disk-reply', { name64: b64('../engine.log') }).catch((e) => ({ error: e.message }))).error);
  await w1.evaluate(() => chrome.webview.postMessage('{"type":"autosave-clear","key":"thu1"}')); await sleep(200);
  assert.ok((await call(w1, 'autosave-read', 'disk-reply', { name64: b64('thu1~Nháp.docx') })).error);
});
await T('Đóng cửa sổ khi còn thay đổi chưa lưu: app hỏi trước', async () => {
  await w1.locator('.doc-strip .doc-tab', { hasText: F.a }).click(); const g = await until(() => grid(w1), 'bảng tính', 60000); await sleep(1200);
  await w1.mouse.click(g[0] + 86, g[1] + 130); await w1.keyboard.type('chưa lưu', { delay: 20 }); await w1.keyboard.press('Enter');
  await until(async () => (await tabs(w1)).includes('● ' + F.a), 'dấu chưa lưu');
  const had = pages().length;
  await w1.locator('.win-ctrls .close').click(); await until(() => w1.locator('.modal-back:visible').count(), 'hộp hỏi lưu');
  await sleep(500); assert.equal(pages().length, had);
  await w1.keyboard.press('Escape'); await until(async () => !(await w1.locator('.modal-back:visible').count()), 'Esc đóng hộp hỏi'); assert.equal(pages().length, had);
});
await T('Không có lỗi mã trên trang', async () => assert.deepEqual(errs, []));
console.log(bad ? `CÓ ${bad} LỖI` : 'ĐẠT HẾT');
process.exit(bad ? 1 : 0);
