// Kiểm thử: dấu "chưa lưu" của tài liệu Văn bản mở bằng lõi ONLYOFFICE luôn đúng quanh lúc Lưu / In.
//
// Trình soạn gom thay đổi rồi mới "ghi lên máy chủ" (onlyoffice/gl/shim.js đóng vai máy chủ), khoảng 1-3 giây sau lần sửa cuối.
// Khung trình soạn khác nguồn với app, nên lúc bị ẩn (đang mở trang Tệp / trang In, tài liệu ở thẻ khác) trình duyệt chỉ cho hẹn giờ
// của nó chạy mỗi giây một lần. Hai lỗi cũ (có tới bản 1.4.44) sinh ra từ đó:
//   1. Kẹt: app gọi xuất tệp (Lưu, PDF để in) đúng lúc trình soạn vừa xin ghi thay đổi. Trình soạn xin thôi ("unSaveLock"), shim không
//      trả lời, trình soạn chờ mãi: từ đó sửa gì app cũng không biết (không dấu chưa lưu, không tự động lưu, đóng app không hỏi lưu).
//   2. Báo nhầm: lưu xong, lượt ghi thay đổi cũ mới tới, thẻ hiện lại dấu chưa lưu dù tệp đã đủ.
// Không cần Windows: giả lập cầu nối chrome.webview của vỏ app (có ghi tệp) và hai tên máy như app thật. Trình duyệt thử được bật lại
// việc bóp hẹn giờ của khung ẩn (Playwright mặc định tắt), nếu không thì không dựng lại được lỗi.
//
// Chạy: cd app && npm run build && node test/word-unsaved.mjs
//   ONLY=<chữ trong tên ca>  chỉ chạy các ca có chữ đó
//   GL_REPO=<thư mục mã nguồn khác>  chạy bộ kiểm thử này trên một bản dựng khác (vd. bản cũ, để thấy ca nào bắt được lỗi)
// Cần lõi ONLYOFFICE: node onlyoffice/fetch.mjs --platform linux (hoặc win). Thiếu lõi thì cả bộ bị bỏ qua.
// Không gửi gì ra ngoài: mọi yêu cầu tới máy khác đều bị chặn.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const repo = process.env.GL_REPO ? path.resolve(process.env.GL_REPO) : path.resolve(import.meta.dirname, '..', '..');
const app = path.join(repo, 'app');
const pw = (() => { try { return require('playwright'); } catch { return require('/opt/node-tools/node_modules/playwright'); } })();
const JSZip = createRequire(path.join(app, 'package.json'))('jszip');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-word-unsaved-'));
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0 GreenLightOffice/1.4.45';
const sampleDocx = path.join(repo, 'onlyoffice', 'test', 'sample.docx');
const DOC_PATH = 'D:\\Thử\\mẫu.docx';

/* ---------- Máy chủ: bản dựng của app (dist) + lõi ONLYOFFICE ở /onlyoffice/ như vỏ Windows ---------- */
if (!fs.existsSync(path.join(app, 'dist', 'index.html'))) { console.error('Chưa có bản dựng: chạy "npm run build" trong app/ trước'); process.exit(2); }
const ooRoot = path.join(repo, 'onlyoffice', 'dist', process.platform === 'win32' ? 'win' : 'linux');
if (!fs.existsSync(path.join(ooRoot, 'version.json'))) { console.log('Bỏ qua: chưa có lõi ONLYOFFICE (node onlyoffice/fetch.mjs --platform linux)'); process.exit(0); }
// glDir: dùng thẳng onlyoffice/gl trong mã nguồn (không phải bản đã chép vào dist), để thử đúng shim.js đang sửa
const oo = (await import(pathToFileURL(path.join(repo, 'onlyoffice', 'server.mjs')).href)).createOnlyoffice({ root: ooRoot, glDir: path.join(repo, 'onlyoffice', 'gl'), cacheDir: path.join(tmp, 'oo') });
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.woff2': 'font/woff2' };
// Lõi đổi định dạng chậm đi bấy nhiêu mili giây ở mỗi lần xuất tệp: giả lập tài liệu dài (tệp mẫu chỉ có một trang, xuất trong nháy mắt)
let exportDelay = 0;
const web = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/onlyoffice/')) {
      if (exportDelay && /\/downloadas\//.test(url.pathname)) await sleep(exportDelay);
      if (await oo.handle(req, res)) return;
      res.writeHead(404).end(); return;
    }
    let file = path.join(app, 'dist', decodeURIComponent(url.pathname));
    if (!file.startsWith(path.join(app, 'dist'))) { res.writeHead(403).end(); return; }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  } catch (e) { res.writeHead(500).end(String(e)); }
});
await new Promise((r) => web.listen(0, '127.0.0.1', r));
const PORT = web.address().port;
// App thật: http://greenlight.app/ và http://onlyoffice.greenlight.app/onlyoffice/ (khác nguồn, http thường)
const APP = `http://greenlight.test:${PORT}/`;
const OO = `http://onlyoffice.greenlight.test:${PORT}/onlyoffice/`;

/* ---------- Giả lập vỏ app Windows: ghi tệp (disk-save), tự động lưu, danh sách máy in ---------- */
function shell(cfg) {
  if (window !== window.top) return;
  localStorage.setItem('gl.lang', 'vi');
  localStorage.setItem('gl.theme', 'light');
  const ls = [];
  window.__saves = [];
  window.__fromShell = (m) => ls.slice().forEach((f) => f({ data: m }));
  const from64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s || ''), (c) => c.charCodeAt(0)));
  window.chrome = window.chrome || {};
  window.chrome.webview = {
    postMessage(m) {
      const d = typeof m === 'string' ? JSON.parse(m) : m;
      const reply = (r, ms) => setTimeout(() => ls.slice().forEach((f) => f({ data: r })), ms);
      const disk = (x, ms = 15) => reply({ type: 'disk-reply', id: d.id, ...x }, ms);
      if (d.type === 'printers-list') reply({ type: 'printers-result', id: d.id, printers: cfg.printers }, 20);
      else if (d.type === 'autosave-list') disk({ files: [] });
      else if (d.type === 'autosave-write') disk({});
      else if (d.type === 'disk-save') {
        // done: vỏ đã ghi xong và đã báo lại cho app (cfg.diskMs: ổ đĩa chậm / ổ mạng)
        const p = from64(d.path64) || 'D:\\Đã lưu\\' + from64(d.name64), rec = { path: p, dialog: d.dialog, data: d.data, done: false };
        window.__saves.push(rec);
        setTimeout(() => { rec.done = true; ls.slice().forEach((f) => f({ data: { type: 'disk-reply', id: d.id, path: p, name: p.slice(p.lastIndexOf('\\') + 1) } })); }, cfg.diskMs);
      }
    },
    addEventListener(t, f) { if (t === 'message') ls.push(f); },
    removeEventListener(t, f) { const i = ls.indexOf(f); if (i >= 0) ls.splice(i, 1); },
  };
  window.__GL_DIRECT_PDF__ = 1;
  window.__GL_DISK__ = 2;
  window.__GL_ONLYOFFICE__ = cfg.oo;
  // Khung trình soạn "không trả lời" lệnh flush: chặn câu trả lời trước khi app nhận (bộ nghe này được gắn trước bộ nghe của app)
  if (cfg.dropFlushed) window.addEventListener('message', (e) => { if (e.data && e.data.glOnlyoffice === 'flushed') e.stopImmediatePropagation(); }, true);
}

// Playwright mặc định tắt việc bóp hẹn giờ của trang / khung ẩn. App thật (WebView2) thì có, và lỗi sinh ra từ đó: bật lại.
const browser = await pw.chromium.launch({
  ignoreDefaultArgs: ['--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'],
  args: ['--no-sandbox', '--host-resolver-rules=MAP greenlight.test 127.0.0.1, MAP onlyoffice.greenlight.test 127.0.0.1'],
});

/** Mở app, mở tệp Văn bản mẫu bằng lệnh của vỏ (có đường dẫn: Lưu ghi đè thẳng, không hỏi nơi lưu). */
async function open(o = {}) {
  const cfg = { oo: OO, diskMs: o.diskMs ?? 15, dropFlushed: !!o.dropFlushed, printers: [{ name: 'Máy in thử', isDefault: true, network: true, status: 'ready', duplex: true, paper: [210, 297], sizes: [[210, 297]], dpi: 600 }] };
  const ctx = await browser.newContext({ userAgent: UA, viewport: { width: 1400, height: 950 } });
  await ctx.route((u) => !/^https?:\/\/([a-z.]*greenlight\.test|localhost|127\.0\.0\.1)[:/]/.test(u.href) && !/^(blob|data|about):/.test(u.href), (r) => r.abort());
  await ctx.addInitScript(shell, cfg);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const errors = [], wire = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Nhật ký của shim (GL_OO.debug): các tin qua lại giữa trình soạn và "máy chủ" giả
  page.on('console', (m) => { const t = m.text(); if (t.startsWith('[gl-oo]')) wire.push(t.slice(8, 60)); });
  await page.goto(APP);
  await page.locator('.titlebar').waitFor();
  await page.locator('.hd-new-btn').first().waitFor();
  // SPARE=1: chờ khung dựng sẵn có trang trắng rồi mới mở (tài liệu được thay vào trang trắng), để kiểm cả đường mở đó
  if (process.env.SPARE) await (await (await page.waitForSelector('.oo-spare iframe', { state: 'attached' })).contentFrame()).waitForFunction(() => window.DE?.getController?.('Toolbar')?._isDocReady);
  await page.evaluate(([name, p, d]) => window.__fromShell({ type: 'open-file', name, path: p, data: d }), [DOC_PATH.slice(DOC_PATH.lastIndexOf('\\') + 1), DOC_PATH, fs.readFileSync(sampleDocx).toString('base64')]);
  await page.waitForFunction(() => document.querySelector('.doc-slot:not([style*="none"]) .oo-wrap')?.getAttribute('data-ready') === '1', null, { timeout: 120000 });
  const frameEl = page.locator('.doc-slot:not([style*="none"]) .oo-host iframe').first();
  const fr = await (await frameEl.elementHandle()).contentFrame();
  await fr.waitForFunction(() => !!(window.DE && window.Asc && window.Asc.editor), null, { timeout: 60000 });
  await fr.evaluate(() => { if (window.GL_OO) window.GL_OO.debug = true; });
  await sleep(1500);
  const tabName = () => page.locator('.doc-strip .doc-tab.on .tab-name').textContent();
  const k = {
    page, fr, errors, wire,
    /** Thẻ của tài liệu đang có dấu chưa lưu */
    dirty: async () => (await tabName()).startsWith('● '),
    /** Chờ tới khi dấu chưa lưu hiện (want = true) hoặc mất; trả về số mili giây đã chờ, -1 nếu hết giờ */
    async until(want, ms) { const t = Date.now(); while (Date.now() - t < ms) { if ((await k.dirty()) === want) return Date.now() - t; await sleep(40); } return -1; },
    /** Trong suốt ms mili giây dấu chưa lưu phải giữ đúng trạng thái want */
    async stays(want, ms, what) { const t = Date.now(); while (Date.now() - t < ms) { check((await k.dirty()) === want, `${what} (sau ${Date.now() - t} ms)`); await sleep(60); } },
    async type(text) {
      const bx = await frameEl.boundingBox();
      await page.mouse.click(bx.x + bx.width / 2, bx.y + Math.min(420, bx.height * 0.6));
      await page.keyboard.type(text);
    },
    saves: () => page.evaluate(() => window.__saves.map((s) => ({ path: s.path, done: s.done, dialog: s.dialog }))),
    /** Chữ trong tệp .docx mà app đã gửi cho vỏ ghi ở lần lưu thứ i */
    async savedText(i) {
      const b64 = await page.evaluate((n) => window.__saves[n]?.data, i);
      check(!!b64, `chưa có lần ghi tệp thứ ${i + 1}`);
      const xml = await (await JSZip.loadAsync(Buffer.from(b64, 'base64'))).file('word/document.xml').async('string');
      return xml.replace(/<[^>]+>/g, '');
    },
    /** Trình soạn còn báo "đang có thay đổi chưa ghi" không (kẹt thì báo có mãi mãi) */
    modified: () => fr.evaluate(() => window.Asc.editor.isDocumentModified()),
    async untilSent(ms) { const t = Date.now(); while (Date.now() - t < ms) { if (!(await k.modified())) return Date.now() - t; await sleep(100); } return -1; },
    close: () => ctx.close(),
  };
  return k;
}

/* ---------- Tiện ích ---------- */
const results = [];
function check(cond, msg) { if (!cond) throw new Error(msg); }
const cases = [];
const test = (name, fn) => cases.push({ name, fn });
/** Hẹn giờ 50 ms trong khung trình soạn chạy được mấy lần trong ms mili giây */
async function ticks(fr, ms) {
  await fr.evaluate(() => { window.__n = 0; clearInterval(window.__iv); window.__iv = setInterval(() => window.__n++, 50); });
  await sleep(ms);
  return fr.evaluate(() => { clearInterval(window.__iv); return window.__n; });
}
const openFilePage = async (page) => { await page.keyboard.press('Alt+f'); await page.locator('.backstage').waitFor(); };
const clickSave = (page) => page.locator('.backstage .bs-item', { hasText: /^\s*Lưu\s*$/ }).first().click();

/* ---------- Các ca ---------- */
test('gõ thì hiện dấu chưa lưu, Ctrl+S thì mất, tệp ghi ra có chữ vừa gõ', async () => {
  const k = await open();
  try {
    check(!(await k.dirty()), 'tài liệu vừa mở đã có dấu chưa lưu');
    await k.type('MOT ');
    const d = await k.until(true, 5000);
    check(d >= 0, 'gõ xong 5 giây mà thẻ chưa có dấu chưa lưu');
    await sleep(3500);   // quá lượt ghi thay đổi của trình soạn
    await k.page.keyboard.press('Control+s');
    check(await k.until(false, 15000) >= 0, 'Ctrl+S xong 15 giây mà dấu chưa lưu vẫn còn');
    const s = await k.saves();
    check(s.length === 1 && s[0].path === DOC_PATH && s[0].dialog === '0', 'Lưu không ghi đè thẳng lên tệp gốc: ' + JSON.stringify(s));
    check((await k.savedText(0)).includes('MOT'), 'tệp ghi ra không có chữ vừa gõ');
    // Để yên 12 giây: dài hơn một vòng của lớp phòng xa trong shim (báo app khi trình soạn báo "có thay đổi" suốt 6-9 giây)
    await k.stays(false, 12000, 'lưu xong, không sửa gì thêm mà thẻ lại hiện dấu chưa lưu');
    check(!(await k.modified()), 'đã lưu, để yên 12 giây mà trình soạn vẫn báo có thay đổi chưa ghi');
    check(k.errors.length === 0, 'lỗi trang: ' + k.errors.join(' | '));
    return `dấu hiện sau ${d} ms`;
  } finally { await k.close(); }
});

test('gõ rồi Ctrl+S ngay (thay đổi còn chưa ghi): lưu xong không hiện lại dấu chưa lưu, gõ tiếp thì hiện ngay', async () => {
  const k = await open();
  try {
    await k.type('MOT ');
    check(await k.until(true, 5000) >= 0, 'gõ xong mà thẻ chưa có dấu chưa lưu');
    await sleep(150);
    check(await k.modified(), 'không dựng được tình huống: trình soạn đã ghi xong thay đổi trước khi bấm Ctrl+S');
    await k.page.keyboard.press('Control+s');
    check(await k.until(false, 15000) >= 0, 'Ctrl+S xong mà dấu chưa lưu vẫn còn');
    check((await k.savedText(0)).includes('MOT'), 'tệp ghi ra không có chữ vừa gõ');
    // Lượt ghi thay đổi cũ (nếu còn) tới trong vòng 3 giây: không được làm thẻ thành "chưa lưu"
    await k.stays(false, 5000, 'lưu xong thẻ lại hiện dấu chưa lưu dù không sửa gì thêm');
    await k.type('HAI ');
    const d = await k.until(true, 3000);
    check(d >= 0, 'gõ tiếp sau khi lưu mà 3 giây chưa có dấu chưa lưu');
    await k.stays(true, 4000, 'dấu chưa lưu tự mất dù chưa lưu');
    check(await k.page.evaluate(() => window.greenLightCheckClose()) === true, 'đóng app lúc này mà app không hỏi lưu');
    await k.page.locator('.save-ask').waitFor();
    return `gõ tiếp: dấu hiện sau ${d} ms`;
  } finally { await k.close(); }
});

test('khung trình soạn bị ẩn sau trang Tệp thì hẹn giờ của nó bị bóp (điều kiện để dựng lại lỗi kẹt)', async () => {
  const k = await open();
  try {
    const shown = await ticks(k.fr, 2000);
    await openFilePage(k.page);
    await sleep(300);
    const hidden = await ticks(k.fr, 2000);
    check(shown >= 30, `khung đang hiện mà hẹn giờ 50 ms chỉ chạy ${shown} lần trong 2 giây`);
    check(hidden <= 4, `trình duyệt thử không bóp hẹn giờ của khung ẩn (${hidden} lần trong 2 giây): ca "kẹt" bên dưới sẽ không bắt được lỗi`);
    return `đang hiện ${shown} lần, bị ẩn ${hidden} lần trong 2 giây`;
  } finally { await k.close(); }
});

// Lỗi kẹt của các bản tới 1.4.44: gõ, vào Tệp ngay, bấm Lưu sau 1-2 giây, tài liệu xuất mất hơn 1 giây.
for (const wait of [900, 1300, 1700, 2100]) {
  test(`gõ, vào Tệp, ${wait} ms sau bấm Lưu (trình soạn bị ẩn, xuất tệp chậm): không kẹt, sửa tiếp vẫn được báo`, async () => {
    const k = await open();
    exportDelay = 1500;
    try {
      await k.type('MOT ');
      await sleep(100);
      await openFilePage(k.page);
      await sleep(wait);
      await clickSave(k.page);
      await k.page.locator('.backstage').waitFor({ state: 'detached', timeout: 30000 });
      check((await k.savedText(0)).includes('MOT'), 'tệp ghi ra không có chữ vừa gõ');
      await k.stays(false, 4000, 'lưu xong thẻ vẫn / lại hiện dấu chưa lưu dù không sửa gì thêm');
      check(!(await k.modified()), 'trình soạn kẹt: 4 giây sau khi lưu vẫn báo đang có thay đổi chưa ghi');
      await k.type('HAI ');
      const d = await k.until(true, 5000);
      check(d >= 0, 'KẸT: sửa tiếp sau khi lưu mà 5 giây không có dấu chưa lưu');
      check(await k.untilSent(8000) >= 0, 'trình soạn kẹt: không ghi được thay đổi mới');
      check(await k.page.evaluate(() => window.greenLightCheckClose()) === true, 'đóng app lúc này mà app không hỏi lưu');
      check(k.errors.length === 0, 'lỗi trang: ' + k.errors.join(' | '));
      return `sửa tiếp: dấu hiện sau ${d} ms`;
    } finally { exportDelay = 0; await k.close(); }
  });
}

// Dựng thẳng tình huống trong khung trình soạn, không phụ thuộc may rủi về thời gian: trình soạn xin ghi thay đổi (isSaveLock), ngay
// trong lượt đó bắt đầu xuất tệp. Câu trả lời "được ghi" tới lúc đang xuất, trình soạn xin thôi ("unSaveLock"): phải được trả lời.
test('trình soạn xin thôi ghi (unSaveLock) giữa lúc đang xuất tệp: được trả lời, không kẹt', async () => {
  const k = await open();
  exportDelay = 800;
  try {
    await k.type('MOT ');
    check(await k.until(true, 5000) >= 0, 'gõ xong mà thẻ chưa có dấu chưa lưu');
    const started = await k.fr.evaluate(() => {
      const a = window.Asc.editor;
      const ok = a.asc_Save(true);
      a.asc_DownloadAs(new window.Asc.asc_CDownloadOptions(window.Asc.c_oAscFileType.DOCX, true));
      return ok;
    });
    check(started === true, 'không dựng được tình huống: trình soạn không bắt đầu lượt ghi (đã ghi xong từ trước?)');
    await sleep(2500);
    check(k.wire.some((l) => l.startsWith('=> unSaveLock')), 'không dựng được tình huống: trình soạn không xin thôi ghi. Tin đã qua lại: ' + k.wire.filter((l) => /Save|Lock/.test(l)).join(', '));
    check(k.wire.some((l) => l.startsWith('<= unSaveLock')), 'shim không trả lời lệnh unSaveLock của trình soạn');
    const sent = await k.untilSent(8000);
    check(sent >= 0, 'KẸT: 8 giây sau trình soạn vẫn chưa ghi được thay đổi');
    await k.type('HAI ');
    check(await k.untilSent(8000) >= 0, 'KẸT: trình soạn không ghi được thay đổi mới');
    return `trình soạn ghi lại được sau ${sent} ms`;
  } finally { exportDelay = 0; await k.close(); }
});

test('sửa tiếp trong lúc tệp đang được ghi xuống đĩa (ổ chậm): lưu xong tài liệu vẫn là chưa lưu', async () => {
  const k = await open({ diskMs: 4000 });
  try {
    await k.type('MOT ');
    check(await k.until(true, 5000) >= 0, 'gõ xong mà thẻ chưa có dấu chưa lưu');
    await k.page.keyboard.press('Control+s');
    // Trình soạn đã xuất xong tệp, vỏ đang ghi (4 giây): người dùng gõ tiếp
    await k.page.waitForFunction(() => window.__saves.length === 1, null, { timeout: 15000 });
    await k.type('HAI ');
    await k.page.waitForFunction(() => window.__saves[0].done, null, { timeout: 15000 });
    await sleep(700);
    const text = await k.savedText(0);
    check(text.includes('MOT') && !text.includes('HAI'), 'không dựng được tình huống: chữ gõ sau đã nằm trong tệp, hoặc tệp thiếu chữ gõ trước');
    check(await k.dirty(), 'tệp ghi ra thiếu chữ gõ sau mà thẻ không còn dấu chưa lưu');
    await k.stays(true, 3000, 'dấu chưa lưu tự mất dù chữ gõ sau chưa được lưu');
    await k.page.keyboard.press('Control+s');
    await k.page.waitForFunction(() => window.__saves.length === 2 && window.__saves[1].done, null, { timeout: 20000 });
    check(await k.until(false, 5000) >= 0, 'lưu lần hai xong mà dấu chưa lưu vẫn còn');
    check((await k.savedText(1)).includes('HAI'), 'lần lưu thứ hai không có chữ gõ sau');
    await k.stays(false, 3000, 'lưu lần hai xong thẻ lại hiện dấu chưa lưu');
  } finally { await k.close(); }
});

test('Lưu, mở trang In bằng Ctrl+P, Esc rồi gõ tiếp: trước khi gõ không có dấu chưa lưu, gõ xong thì có', async () => {
  const k = await open();
  try {
    await k.type('MOT ');
    await sleep(900);
    await k.page.keyboard.press('Control+s');
    check(await k.until(false, 15000) >= 0, 'Ctrl+S xong mà dấu chưa lưu vẫn còn');
    await sleep(1000);
    await k.type('');
    await sleep(300);
    await k.page.keyboard.press('Control+p');
    await k.page.locator('.print-page .print-big').waitFor({ timeout: 15000 });
    await sleep(300);
    await k.page.keyboard.press('Escape');
    await k.page.locator('.backstage').waitFor({ state: 'detached' });
    await sleep(300);
    await k.stays(false, 3000, 'chỉ mở rồi đóng trang In mà thẻ hiện dấu chưa lưu');
    await k.type('HAI ');
    const d = await k.until(true, 3000);
    check(d >= 0, 'gõ tiếp sau khi đóng trang In mà 3 giây chưa có dấu chưa lưu');
    check(await k.untilSent(8000) >= 0, 'trình soạn kẹt: không ghi được thay đổi mới');
    check(k.errors.length === 0, 'lỗi trang: ' + k.errors.join(' | '));
    return `dấu hiện sau ${d} ms`;
  } finally { await k.close(); }
});

// Phòng xa cho những kiểu kẹt chưa biết: trình soạn cứ báo "đang có thay đổi chưa ghi" mà không ghi thì shim tự báo app.
test('trình soạn báo có thay đổi chưa ghi suốt 10 giây liền mà không ghi: thẻ vẫn được đánh dấu chưa lưu', async () => {
  const k = await open();
  try {
    // Tài liệu vừa mở, để yên 12 giây (dài hơn một vòng của lớp phòng xa): không được tự hiện dấu chưa lưu
    await k.stays(false, 12000, 'tài liệu vừa mở, chưa sửa gì mà đã có dấu chưa lưu');
    // Giả lập trình soạn bị kẹt: luôn trả lời "đang có thay đổi", không gửi tin báo nào
    await k.fr.evaluate(() => { window.Asc.editor.isDocumentModified = () => true; });
    const d = await k.until(true, 14000);
    check(d >= 0, 'trình soạn báo có thay đổi suốt 14 giây mà thẻ không có dấu chưa lưu');
    check(d >= 3000, `dấu chưa lưu hiện quá sớm (${d} ms): lượt ghi thay đổi bình thường cũng sẽ bị coi là kẹt`);
    return `dấu hiện sau ${d} ms`;
  } finally { await k.close(); }
});

// Phòng khi khung trình soạn không hiểu lệnh flush (WebView2 còn giữ shim.js đời cũ): Lưu vẫn phải chạy, chỉ chậm 2 giây một lần.
test('khung trình soạn không trả lời lệnh flush: Lưu vẫn chạy, lần sau không còn chờ', async () => {
  const k = await open({ dropFlushed: true });
  try {
    await k.type('MOT ');
    check(await k.until(true, 5000) >= 0, 'gõ xong mà thẻ chưa có dấu chưa lưu');
    let t = Date.now();
    await k.page.keyboard.press('Control+s');
    await k.page.waitForFunction(() => window.__saves.length === 1 && window.__saves[0].done, null, { timeout: 20000 });
    const first = Date.now() - t;
    check((await k.savedText(0)).includes('MOT'), 'tệp ghi ra không có chữ vừa gõ');
    check(first >= 1800, `không dựng được tình huống: lần lưu đầu chỉ mất ${first} ms, lệnh flush vẫn được trả lời`);
    await sleep(3500);
    await k.type('HAI ');
    check(await k.until(true, 5000) >= 0, 'gõ tiếp mà thẻ chưa có dấu chưa lưu');
    await sleep(3500);
    t = Date.now();
    await k.page.keyboard.press('Control+s');
    await k.page.waitForFunction(() => window.__saves.length === 2 && window.__saves[1].done, null, { timeout: 20000 });
    const second = Date.now() - t;
    check(second < 1800, `lần lưu thứ hai vẫn chờ lệnh flush (${second} ms)`);
    check((await k.savedText(1)).includes('HAI'), 'lần lưu thứ hai không có chữ gõ sau');
    check(await k.until(false, 5000) >= 0, 'lưu xong mà dấu chưa lưu vẫn còn');
    return `lần đầu ${first} ms, lần hai ${second} ms`;
  } finally { await k.close(); }
});

/* ---------- Chạy ---------- */
const only = process.env.ONLY || '';
let failed = 0;
for (const c of cases) {
  if (only && !c.name.includes(only)) continue;
  const t = Date.now();
  try {
    const note = await c.fn();
    results.push({ name: c.name, ok: true });
    console.log(`✓ ${c.name}${note ? ' (' + note + ')' : ''}  [${((Date.now() - t) / 1000).toFixed(1)} giây]`);
  } catch (e) {
    failed++;
    results.push({ name: c.name, ok: false });
    console.log(`✗ ${c.name}\n    ${String(e.message || e).split('\n')[0]}`);
  }
}
await browser.close();
web.close();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${results.length - failed}/${results.length} ca đạt`);
process.exit(failed ? 1 : 0);
