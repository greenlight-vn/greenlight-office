// Kiểm thử kéo thẻ: đổi chỗ trong hàng, kéo ra thành cửa sổ riêng, kéo sang cửa sổ khác để gộp, giữ nội dung chưa lưu và
// đường dẫn tệp gốc. Không cần Windows: vỏ app được giả lập ở đây (mỗi "cửa sổ" là một trang), theo đúng các tin nhắn
// của desktop/Windows.cs. Bản chạy trên app Windows thật: xem thư mục công cụ của bản phát hành (kiem-tach-the.mjs).
// Chạy: cd app && npm run build && node test/tab-windows.mjs [thư mục lưu ảnh chụp]
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';

const require = createRequire(import.meta.url);
const pw = (() => { try { return require('playwright'); } catch { return require('/opt/node-tools/node_modules/playwright'); } })();
const { PDFDocument, degrees } = require('pdf-lib');
const JSZip = require('jszip'), XLSX = require('xlsx');
const dist = path.resolve(import.meta.dirname, '../dist'), [, , shots] = process.argv;

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.wasm': 'application/wasm' };
const web = http.createServer((req, res) => {
  const p = new URL(req.url, 'http://localhost').pathname;
  const f = path.join(dist, p === '/' ? 'index.html' : decodeURIComponent(p));
  if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return void res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => web.listen(0, r));
const BASE = `http://localhost:${web.address().port}`;

/* ---------- Tệp mẫu ---------- */
const docx = async (text) => {
  const z = new JSZip();
  z.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  z.file('_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  z.file('word/document.xml', `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`);
  return z.generateAsync({ type: 'nodebuffer' });
};
const pdf = async (pages = 1) => { const d = await PDFDocument.create(); for (let i = 0; i < pages; i++) d.addPage([595, 842]); return Buffer.from(await d.save()); };
const xlsx = (rows) => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Trang 1'); return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }); };
const FILES = {
  'D:\\Hồ sơ\\Báo giá tháng 12.xlsx': xlsx([['Mã', 'Số lượng'], ['A1', 5]]),
  'D:\\Hồ sơ\\Hóa đơn 0319.pdf': await pdf(2),
  'D:\\Hồ sơ\\Hợp đồng nguyên tắc.docx': await docx('Hợp đồng nguyên tắc'),
  'D:\\Hồ sơ\\Tồn kho.xlsx': xlsx([['Mã', 'Tồn'], ['B2', 9]]),
  'D:\\Khác\\Phiếu nhập 118.pdf': await pdf(1),
};
const nameOf = (p) => p.slice(p.lastIndexOf('\\') + 1);
const from64 = (s) => Buffer.from(s || '', 'base64').toString('utf8');
const field = (m, k) => (typeof m[k] === 'string' ? m[k] : '');

/* ---------- Vỏ app giả: mỗi cửa sổ là một trang; toạ độ màn hình = vị trí cửa sổ + toạ độ trong trang (tỉ lệ 1) ---------- */
let n = 0;
const ok = (name) => console.log(`✓ ${++n}. ${name}`);
const browser = await pw.chromium.launch();
const errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 },
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 GreenLightOffice/1.4.45' });
  const wins = [];            // theo thứ tự trên dưới: cửa sổ cuối là cửa sổ nằm trên cùng
  const byPage = new Map();
  const transfers = new Map();
  const shell = { saves: [], autosaves: [], cleared: [], drags: [], failNextTake: false, dropNextPut: false, muteOver: false };
  const post = (w, m) => w.page.evaluate((x) => window.__glDeliver(x), m).catch(() => {});
  const top = (w) => { wins.splice(wins.indexOf(w), 1); wins.push(w); };
  const at = (x, y) => [...wins].reverse().find((w) => !w.closed && x >= w.x && x < w.x + w.w && y >= w.y && y < w.y + w.h);
  const info = () => { for (const w of wins) if (w.ready) void post(w, { type: 'win-info', wins: wins.length, otherDirty: wins.reduce((s, o) => s + (o === w ? 0 : o.dirty), 0) }); };

  await ctx.route((u) => u.hostname !== 'localhost' && u.hostname !== 'localfile.greenlight.app', (r) => r.abort());
  await ctx.route('http://localfile.greenlight.app/**', async (route) => {
    const req = route.request(), ref = new URL(req.url()).pathname.replace(/^\/tab\//, '');
    const tr = transfers.get(ref), headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
    if (!tr) return route.fulfill({ status: 404, headers });
    if (req.method() === 'POST') {
      if (shell.dropNextPut) { shell.dropNextPut = false; return route.fulfill({ status: 400, headers }); }
      tr.data = req.postDataBuffer();
      return route.fulfill({ status: tr.data?.length ? 200 : 400, headers });
    }
    if (shell.failNextTake) { shell.failNextTake = false; return route.fulfill({ status: 500, headers }); }
    return tr.data ? route.fulfill({ status: 200, headers: { ...headers, 'Content-Type': 'application/octet-stream' }, body: tr.data }) : route.fulfill({ status: 403, headers });
  });
  const sendTake = (tr) => {
    if (!tr.target.ready || tr.sent || !tr.given) return;
    tr.sent = true;
    void post(tr.target, { type: 'tab-take', ref: tr.ref, name: tr.name, path: tr.path, mode: tr.mode, direct: tr.direct, dirty: tr.dirty, key: tr.key,
      ...(tr.empty ? { empty: true } : { url: `http://localfile.greenlight.app/tab/${tr.ref}` }) });
  };
  const closeWin = async (w) => {
    if (w.closed) return;
    w.closed = true;
    wins.splice(wins.indexOf(w), 1);
    for (const tr of [...transfers.values()]) if (tr.target === w) { transfers.delete(tr.ref); void post(tr.source, { type: 'tab-done', ref: tr.ref, ok: false, error: 'closed' }); }
    await w.page.close().catch(() => {});
    info();
  };
  async function openWin(bounds, hash = '') {
    const page = await ctx.newPage();
    const w = { page, ready: false, closed: false, dirty: 0, paths: [], max: !bounds, x: bounds?.x ?? 0, y: bounds?.y ?? 0, w: bounds?.w ?? 1280, h: bounds?.h ?? 760, msgs: [] };
    await page.setViewportSize({ width: w.w, height: w.h });
    page.setDefaultTimeout(15000);
    page.on('pageerror', (e) => errors.push(e.message));
    byPage.set(page, w);
    wins.push(w);
    await page.addInitScript((max) => { window.__GL_MAXIMIZED__ = max; }, w.max);
    void page.goto(BASE + '/' + hash);
    return w;
  }
  await ctx.exposeBinding('glShell', async ({ page }, raw) => {
    const w = byPage.get(page);
    if (!w || w.closed) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    w.msgs.push(m);
    const reply = (x) => post(w, { type: 'disk-reply', id: m.id, ...x });
    if (m.type === 'app-ready') {
      w.ready = true;
      void post(w, { type: 'win-state', maximized: w.max });
      for (const tr of transfers.values()) if (tr.target === w) sendTake(tr);
      info();
    }
    else if (m.type === 'win-docs') { w.dirty = m.dirty; w.paths = from64(m.paths64).split('\n').filter(Boolean); info(); }
    else if (m.type === 'win-close-now') await closeWin(w);
    else if (m.type === 'win-close') { if (!(await page.evaluate(() => window.greenLightCheckClose?.() === true))) await closeWin(w); }
    else if (m.type === 'autosave-list') void reply({ files: [] });
    else if (m.type === 'autosave-write') { shell.autosaves.push({ key: m.key, name: from64(m.name64), bytes: Buffer.from(m.data, 'base64') }); void reply({}); }
    else if (m.type === 'autosave-clear') shell.cleared.push(m.key);
    else if (m.type === 'disk-save') {
      const p = m.dialog === '1' || !from64(m.path64) ? 'D:\\Đã lưu\\' + from64(m.name64) : from64(m.path64);
      shell.saves.push({ win: w, path: p, name: from64(m.name64), dialog: m.dialog, bytes: Buffer.from(m.data, 'base64') });
      void reply({ path: p, name: nameOf(p) });
    }
    else if (m.type === 'tab-drag') {
      shell.drags.push(m.state);
      const px = w.x + Number(m.cx), py = w.y + Number(m.cy);
      const live = m.state === 'out' || m.state === 'move' || m.state === 'over';
      let over = live ? at(px, py) : null;
      if (over === w || (over && !over.ready)) over = null;
      // Như vỏ thật (CoversStrip trong desktop/Windows.cs): cửa sổ kia che đúng chỗ con trỏ của cửa sổ nguồn, hoặc con trỏ nằm trên hàng thẻ của nó
      if (live && !shell.muteOver) void post(w, { type: 'tab-over', on: !!over && ((px >= w.x && px < w.x + w.w && py >= w.y && py < w.y + w.h) || (py - over.y >= -4 && py - over.y <= 46)) });
      if (m.state === 'over') return;
      const hover = wins.find((o) => o.hover);
      if (hover && hover !== over) { hover.hover = false; void post(hover, { type: 'tab-hover', off: true }); }
      if (over) { over.hover = true; void post(over, { type: 'tab-hover', x: px - over.x, y: py - over.y }); }
    }
    else if (m.type === 'tab-drop') {
      for (const o of wins) if (o.hover) { o.hover = false; void post(o, { type: 'tab-hover', off: true }); }
      const menu = m.menu === '1', single = m.single === '1', name = from64(m.name64);
      const px = w.x + Number(m.cx), py = w.y + Number(m.cy);
      const target = menu ? null : at(px, py);
      const index = target ? await target.page.evaluate(([x, y]) => (window.greenLightTabProbe ? window.greenLightTabProbe(x, y) : -1), [px - target.x, py - target.y]) : -1;
      let how = 'none', tr = null;
      if (target === w && index >= 0) {
        // Nhả chuột ngay trên hàng thẻ của chính cửa sổ nguồn (trang chưa kịp biết là đã hết bị che): thẻ ở lại
      } else if (index >= 0) {
        tr = { ref: crypto.randomUUID().replace(/-/g, ''), source: w, target, name };
        transfers.set(tr.ref, tr);
        void post(target, { type: 'tab-take-start', ref: tr.ref, name, index });
        top(target);
        how = 'merge';
      } else if (single) {
        if (!menu) { w.max = false; w.w = 1000; w.h = 640; w.x = px - Number(m.tx); w.y = Math.max(0, py - Number(m.ty)); await page.setViewportSize({ width: w.w, height: w.h }); void post(w, { type: 'win-state', maximized: false }); how = 'moved'; }
      } else {
        tr = { ref: crypto.randomUUID().replace(/-/g, ''), source: w, name };
        transfers.set(tr.ref, tr);
        tr.target = await openWin(menu ? { x: w.x + 36, y: w.y + 36, w: 1000, h: 640 } : { x: px - Number(m.tx), y: Math.max(0, py - Number(m.ty)), w: 1000, h: 640 }, `#gl-take=${tr.ref}&n=${encodeURIComponent(name)}`);
        how = 'new';
      }
      void post(w, { type: 'tab-reply', id: m.id, how, ...(tr ? { ref: tr.ref, put: `http://localfile.greenlight.app/tab/${tr.ref}` } : {}) });
    }
    else if (m.type === 'tab-give') {
      const tr = transfers.get(m.ref);
      if (!tr || tr.source !== w || tr.given) return;
      Object.assign(tr, { name: from64(m.name64), path: from64(m.path64), mode: m.mode, direct: m.direct === '1', dirty: m.dirty === '1', empty: m.empty === '1', key: field(m, 'key') });
      if (!tr.empty && !tr.data && m.data) { tr.data = Buffer.from(m.data, 'base64'); tr.inline = true; }
      if ((!tr.empty && !tr.data) || tr.target.closed) { transfers.delete(tr.ref); void post(w, { type: 'tab-done', ref: tr.ref, ok: false, error: 'no data' }); return; }
      tr.given = true;
      shell.lastGive = tr;
      sendTake(tr);
    }
    else if (m.type === 'tab-taken') {
      const tr = transfers.get(m.ref);
      if (!tr || tr.target !== w) return;
      transfers.delete(tr.ref);
      void post(tr.source, { type: 'tab-done', ref: tr.ref, ok: m.ok === '1', error: from64(m.error64) });
    }
    else if (m.type === 'tab-cancel') {
      const tr = transfers.get(m.ref);
      if (!tr || tr.source !== w) return;
      transfers.delete(tr.ref);
      if (tr.target && !tr.target.closed) void post(tr.target, { type: 'tab-take-fail', ref: tr.ref });
    }
  });
  await ctx.addInitScript(() => {
    localStorage.setItem('gl.lang', 'vi'); localStorage.setItem('gl.theme', 'light');
    window.__GL_CUSTOM_FRAME__ = true; window.__GL_DISK__ = 2; window.__GL_WINDOWS__ = 1;
    const hs = new Set();
    window.chrome = Object.assign(window.chrome || {}, { webview: { postMessage: (m) => { void window.glShell(String(m)); }, addEventListener: (_t, h) => hs.add(h), removeEventListener: (_t, h) => hs.delete(h) } });
    window.__glDeliver = (m) => { for (const h of [...hs]) h({ data: m }); };
  });

  /* ---------- Trợ giúp ---------- */
  const tabs = (w) => w.page.locator('.doc-strip .doc-tab');
  const names = (w) => w.page.locator('.doc-strip .doc-tab .tab-name').allTextContents();
  const activeName = (w) => w.page.locator('.doc-strip .doc-tab.on .tab-name').textContent();
  const until = async (fn, what, ms = 15000) => {
    const end = Date.now() + ms;
    for (;;) { let v; try { v = await fn(); } catch { v = false; } if (v) return v; if (Date.now() > end) throw new Error('Chờ quá lâu: ' + what); await new Promise((r) => setTimeout(r, 60)); }
  };
  const openFile = async (w, p) => {
    await until(() => w.ready, 'cửa sổ sẵn sàng');
    await post(w, { type: 'open-file', name: nameOf(p), path: p, data: FILES[p].toString('base64') });
    await until(async () => (await names(w)).some((x) => x.replace('● ', '') === nameOf(p)) && (await w.page.locator('.doc-slot .open-progress').count()) === 0, 'mở ' + nameOf(p), 60000);
  };
  const center = async (w, i) => { const b = await tabs(w).nth(i).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2, b]; };
  const shot = async (w, name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await w.page.waitForTimeout(250); await w.page.screenshot({ path: path.join(shots, `${name}.png`) }); } };
  /** Kéo thẻ thứ i tới điểm (x, y) của cửa sổ; trả về trước khi nhả chuột nếu hold */
  /** x có thể là hàm: tính sau khi thẻ cần nắm đã hiện hẳn (hàng thẻ có thể vừa cuộn) */
  const dragTab = async (w, i, x, y, { hold = false, steps = 12 } = {}) => {
    // Thẻ đang khuất một phần sau mũi tên cuộn thì cuộn cho hiện hẳn rồi mới nắm: bấm vào chỗ khuất là bấm trúng mũi tên chứ không trúng thẻ.
    // (Kéo thẻ sát mép hàng thì hàng tự cuộn, cuộn được bao nhiêu là tùy máy nhanh chậm, nên lượt kéo trước có thể để thẻ này khuất.)
    await tabs(w).nth(i).evaluate((e) => new Promise((r) => { e.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'instant' }); requestAnimationFrame(() => requestAnimationFrame(r)); }));
    const [cx, cy] = await center(w, i);
    const tx = typeof x === 'function' ? await x() : x;
    await w.page.mouse.move(cx, cy);
    await w.page.mouse.down();
    await w.page.mouse.move(cx + 8, cy + 1, { steps: 2 });
    await w.page.mouse.move(tx, y, { steps });
    if (!hold) await w.page.mouse.up();
  };
  const gridOf = async (w) => (await w.page.locator('.doc-slot:not([style*="none"]) canvas').evaluateAll((l) => l.map((x) => x.getBoundingClientRect()).filter((r) => r.height > 200).map((r) => [r.x, r.y])))[0];
  const typeCell = async (w, row, text) => {
    await until(async () => !!(await gridOf(w)), 'bảng tính hiện ra', 90000);
    const g = await gridOf(w);
    await w.page.mouse.click(g[0] + 46 + 40, g[1] + 20 + 10 + 20 * row);
    await w.page.keyboard.type(text, { delay: 20 });
    await w.page.keyboard.press('Enter');
  };
  const P = Object.keys(FILES);

  /* ---------- 1. Đổi chỗ thẻ trong một cửa sổ ---------- */
  const w1 = await openWin(null);
  for (const p of P.slice(0, 4)) await openFile(w1, p);
  assert.deepEqual(await names(w1), P.slice(0, 4).map(nameOf));
  // Đánh dấu từng vùng tài liệu để biết sau khi đổi chỗ thẻ chúng có bị dựng lại hay dời đi không
  await w1.page.evaluate(() => document.querySelectorAll('.doc-slot').forEach((e, i) => { e.dataset.mark = String(i); }));
  w1.msgs.length = 0;
  {
    const [x1, y1] = await center(w1, 0), [x2] = await center(w1, 2);
    await w1.page.mouse.move(x1, y1); await w1.page.mouse.down();
    await w1.page.mouse.move(x1 + 10, y1, { steps: 2 });
    assert.equal(await w1.page.locator('.doc-strip .doc-tab.drag').count(), 1);
    await w1.page.mouse.move(x2 + 40, y1 + 3, { steps: 14 });
    await shot(w1, '1-dang-keo-doi-cho');
    await w1.page.mouse.up();
  }
  assert.deepEqual(await names(w1), [P[1], P[2], P[0], P[3]].map(nameOf));
  assert.equal(await activeName(w1), nameOf(P[0]));
  assert.deepEqual(await w1.page.evaluate(() => [...document.querySelectorAll('.doc-slot')].map((e) => e.dataset.mark)), ['0', '1', '2', '3']);
  assert.equal(await w1.page.locator('.doc-strip .doc-tab.drag').count(), 0);
  assert.deepEqual(w1.msgs.filter((m) => /^win-(drag|maximize)|^tab-/.test(m.type)), []);
  ok('Kéo thẻ sang ngang: thẻ đổi chỗ, được chọn, vùng tài liệu không bị dựng lại, cửa sổ không bị kéo theo');

  await dragTab(w1, 2, async () => (await center(w1, 0))[0] - 30, 20);
  assert.deepEqual(await names(w1), P.slice(0, 4).map(nameOf));
  ok('Kéo ngược về đầu hàng: về đúng thứ tự cũ');

  // Thẻ đầu hàng có thể đang khuất một phần: chuột dừng sát mép trái thì hàng thẻ tự cuộn dần và thẻ đang kéo đi tiếp về đầu hàng
  await dragTab(w1, 3, async () => (await center(w1, 0))[0], 22, { hold: true });
  await until(async () => (await names(w1))[0] === nameOf(P[3]), 'thẻ cuối được kéo về đầu hàng');
  await w1.page.keyboard.press('Escape');
  await w1.page.mouse.up();
  await until(async () => (await names(w1)).join() === P.slice(0, 4).map(nameOf).join(), 'Esc đưa thẻ về chỗ cũ');
  ok('Bấm Esc lúc đang kéo: thẻ về chỗ cũ');

  await tabs(w1).nth(1).click();
  assert.equal(await activeName(w1), nameOf(P[1]));
  await w1.page.keyboard.press('Control+Tab');
  assert.equal(await activeName(w1), nameOf(P[2]));
  ok('Bấm chọn thẻ và Ctrl+Tab vẫn như cũ');

  await tabs(w1).nth(3).click({ button: 'middle' });
  await until(async () => (await tabs(w1).count()) === 3, 'đóng thẻ bằng nút giữa');
  assert.deepEqual(await names(w1), P.slice(0, 3).map(nameOf));
  ok('Bấm nút giữa chuột vào thẻ: đóng thẻ');

  await tabs(w1).nth(2).click({ button: 'right' });
  assert.deepEqual(await w1.page.locator('.tab-menu button').allTextContents(), ['Chuyển sang cửa sổ mới', 'ĐóngCtrl+W']);
  await shot(w1, '2-bang-lenh-chuot-phai');
  await w1.page.keyboard.press('Escape');
  assert.equal(await w1.page.locator('.tab-menu').count(), 0);
  ok('Bấm chuột phải vào thẻ: bảng lệnh có "Chuyển sang cửa sổ mới" và "Đóng"');

  /* ---------- 2. Kéo thẻ ra ngoài: thành cửa sổ riêng, giữ thay đổi chưa lưu và đường dẫn ---------- */
  await tabs(w1).nth(0).click();
  await typeCell(w1, 3, 'Sửa trước khi tách');
  await until(async () => (await names(w1))[0].startsWith('● '), 'dấu chưa lưu');
  await dragTab(w1, 0, 520, 330, { hold: true });
  assert.equal(await w1.page.locator('.doc-strip .doc-tab.drag-out').count(), 1);
  assert.ok(shell.drags.includes('out') && shell.drags.includes('move'));
  await shot(w1, '3-the-da-roi-thanh-tieu-de');
  await w1.page.mouse.up();
  const w2 = await until(() => wins.find((w) => w !== w1), 'cửa sổ mới');
  await until(async () => (await tabs(w1).count()) === 2 && (await tabs(w2).count()) === 1 && (await w2.page.locator('.doc-slot .open-progress').count()) === 0, 'thẻ sang cửa sổ mới', 60000);
  assert.deepEqual(await names(w1), [P[1], P[2]].map(nameOf));
  assert.deepEqual(await names(w2), ['● ' + nameOf(P[0])]);
  assert.equal(await activeName(w1), nameOf(P[1]));
  assert.equal(shell.lastGive.inline, undefined);
  assert.ok(shell.drags.at(-1) === 'end');
  // Cửa sổ mới hiện sao cho thẻ nằm dưới chuột
  const b2 = await tabs(w2).nth(0).boundingBox();
  assert.ok(Math.abs(w2.x + b2.x + b2.width / 2 - 520) < 90 && Math.abs(w2.y + b2.y + b2.height / 2 - 330) < 24, JSON.stringify([w2.x, w2.y, b2]));
  ok('Kéo thẻ ra khỏi thanh tiêu đề rồi thả: thẻ thành cửa sổ riêng, cửa sổ cũ chuyển sang thẻ kế bên');
  await shot(w2, '4-cua-so-moi');

  await until(async () => !!(await gridOf(w2)), 'bảng tính ở cửa sổ mới', 90000);
  await until(() => w2.paths.includes(P[0]) && !w1.paths.includes(P[0]), 'báo đường dẫn cho vỏ');
  const kept = shell.autosaves.at(-1);
  assert.ok(kept && kept.name === nameOf(P[0]));
  await w2.page.keyboard.press('Control+S');
  const save = await until(() => shell.saves.find((s) => s.win === w2), 'lưu ở cửa sổ mới', 30000);
  assert.equal(save.path, P[0]);
  assert.equal(save.dialog, '0');
  const cells = XLSX.utils.sheet_to_json(XLSX.read(save.bytes).Sheets['Trang 1'], { header: 1 });
  assert.deepEqual(cells.slice(0, 2), [['Mã', 'Số lượng'], ['A1', 5]]);
  assert.ok(cells.flat().includes('Sửa trước khi tách'), JSON.stringify(cells));
  await until(async () => (await names(w2))[0] === nameOf(P[0]), 'hết dấu chưa lưu');
  assert.ok(shell.cleared.includes(kept.key));
  ok('Thay đổi chưa lưu đi theo thẻ; Lưu ở cửa sổ mới ghi đè đúng tệp gốc, không hỏi lại nơi lưu; bản tự động lưu được dọn');

  /* ---------- 3. Kéo thẻ sang hàng thẻ của cửa sổ khác: gộp ---------- */
  await typeCell(w2, 5, 'Sửa ở cửa sổ hai');
  await until(async () => (await names(w2))[0].startsWith('● '), 'dấu chưa lưu ở cửa sổ hai');
  // Thả vào giữa thẻ thứ nhất và thẻ thứ hai của cửa sổ một
  const [, , first] = await center(w1, 0);
  const gx = first.x + first.width + 2, gy = 18;
  await dragTab(w2, 0, gx - w2.x, gy - w2.y, { hold: true, steps: 16 });
  await until(async () => (await w1.page.locator('.tab-drop-mark').count()) === 1, 'vạch báo chỗ chèn');
  await shot(w1, '5-vach-chen-o-cua-so-dich');
  await w2.page.mouse.up();
  await until(async () => w2.closed && (await tabs(w1).count()) === 3 && (await w1.page.locator('.doc-slot .open-progress').count()) === 0, 'gộp thẻ về cửa sổ một', 60000);
  assert.deepEqual(await names(w1), [nameOf(P[1]), '● ' + nameOf(P[0]), nameOf(P[2])]);
  assert.equal(await activeName(w1), '● ' + nameOf(P[0]));
  assert.equal(await w1.page.locator('.tab-drop-mark').count(), 0);
  assert.equal(wins.length, 1);
  ok('Kéo thẻ lên hàng thẻ của cửa sổ khác: gộp vào đúng chỗ thả, cửa sổ nguồn hết thẻ thì tự đóng');
  shell.saves.length = 0;
  await until(async () => !!(await gridOf(w1)), 'bảng tính sau khi gộp', 90000);
  await w1.page.keyboard.press('Control+S');
  const save2 = await until(() => shell.saves[0], 'lưu sau khi gộp', 30000);
  const cells2 = XLSX.utils.sheet_to_json(XLSX.read(save2.bytes).Sheets['Trang 1'], { header: 1 }).flat();
  assert.ok(save2.path === P[0] && cells2.includes('Sửa trước khi tách') && cells2.includes('Sửa ở cửa sổ hai'), JSON.stringify(cells2));
  ok('Gộp xong vẫn giữ đủ nội dung và lưu đúng tệp gốc');

  /* ---------- 4. PDF đã xoay, chưa lưu: "Chuyển sang cửa sổ mới" ---------- */
  await tabs(w1).nth(0).click();
  await w1.page.locator('.doc-slot:not([style*="none"])').getByText('Xoay Phải 90°').click();
  await until(async () => (await names(w1))[0].startsWith('● '), 'PDF có dấu chưa lưu');
  await tabs(w1).nth(0).click({ button: 'right' });
  await w1.page.locator('.tab-menu button', { hasText: 'Chuyển sang cửa sổ mới' }).click();
  const w3 = await until(() => wins.find((w) => w !== w1), 'cửa sổ mới cho PDF');
  await until(async () => (await tabs(w1).count()) === 2 && (await names(w3))[0] === '● ' + nameOf(P[1]) && (await w3.page.locator('.pdf-page').count()) === 2, 'PDF sang cửa sổ mới', 60000);
  shell.saves.length = 0;
  await w3.page.keyboard.press('Control+S');
  const save3 = await until(() => shell.saves[0], 'lưu PDF ở cửa sổ mới', 30000);
  assert.equal(save3.path, P[1]);
  assert.equal((await PDFDocument.load(save3.bytes)).getPage(0).getRotation().angle, 90);
  await until(async () => (await names(w3))[0] === nameOf(P[1]), 'PDF hết dấu chưa lưu');
  ok('PDF đã xoay nhưng chưa lưu: sang cửa sổ mới vẫn là bản đã xoay, còn dấu chưa lưu, Lưu ghi đè tệp gốc');

  /* ---------- 5. Cửa sổ chỉ có một thẻ: dời cả cửa sổ, không mở thêm cửa sổ ---------- */
  const before = [w3.x, w3.y];
  await dragTab(w3, 0, 420, 300);
  await until(() => w3.x !== before[0] || w3.y !== before[1], 'cửa sổ một thẻ được dời đi');
  assert.equal(wins.length, 2);
  assert.deepEqual(await names(w3), [nameOf(P[1])]);
  await until(async () => (await w3.page.locator('.doc-strip .doc-tab.drag-out').count()) === 0, 'thẻ hiện lại bình thường sau khi cửa sổ được dời');
  await tabs(w3).nth(0).click({ button: 'right' });
  assert.equal(await w3.page.locator('.tab-menu button').first().isDisabled(), true);
  await w3.page.keyboard.press('Escape');
  ok('Cửa sổ chỉ có một thẻ: kéo thẻ ra thì dời cả cửa sổ; lệnh "Chuyển sang cửa sổ mới" mờ đi');

  /* ---------- 5b. Cửa sổ kia nằm đè lên thanh tiêu đề của cửa sổ nguồn ---------- */
  // Chuột còn ở ngay trên thanh tiêu đề của cửa sổ nguồn nên trang không tự biết là đã sang cửa sổ khác: vỏ báo bằng tab-over
  {
    const was = { x: w3.x, y: w3.y }, hadTabs = await names(w1);
    w3.x = 700; w3.y = 0; top(w3);
    const outs = () => w1.page.locator('.doc-strip .doc-tab.drag-out').count(), marks = () => w3.page.locator('.tab-drop-mark').count();
    await dragTab(w1, 0, 820, 18, { hold: true, steps: 16 });
    await until(async () => (await outs()) === 1 && (await marks()) === 1, 'thẻ rời hàng và cửa sổ đè lên hiện vạch chèn');
    assert.ok(shell.drags.includes('over'));
    await w1.page.mouse.move(300, 18, { steps: 12 });
    await until(async () => (await outs()) === 0 && (await marks()) === 0, 'về chỗ không bị che: thẻ về hàng, vạch chèn mất');
    await w1.page.mouse.move(820, 18, { steps: 12 });
    await until(async () => (await outs()) === 1 && (await marks()) === 1, 'sang lại chỗ bị che: thẻ rời hàng lần nữa');
    await w1.page.keyboard.press('Escape');
    await until(async () => (await outs()) === 0 && (await marks()) === 0 && (await w1.page.locator('.doc-strip.dragging').count()) === 0, 'Esc hủy lượt kéo');
    await w1.page.mouse.up();
    assert.deepEqual(await names(w1), hadTabs);
    assert.equal(wins.length, 2);
    ok('Cửa sổ khác đè lên thanh tiêu đề của cửa sổ nguồn: kéo thẻ sang đó là thẻ rời hàng ngay và cửa sổ kia hiện vạch chèn; kéo về thì thẻ về hàng; Esc hủy');

    // Vừa kéo về hàng thẻ của mình thì nhả chuột ngay, trang chưa kịp nhận tin "hết bị che": thẻ phải ở lại, không mở cửa sổ mới
    await dragTab(w1, 0, 820, 18, { hold: true, steps: 16 });
    await until(async () => (await outs()) === 1, 'thẻ rời hàng');
    shell.muteOver = true;
    await w1.page.mouse.move(300, 18, { steps: 6 });
    assert.equal(await outs(), 1);
    await w1.page.mouse.up();
    await until(async () => (await outs()) === 0 && (await marks()) === 0, 'thẻ hiện lại ở hàng');
    shell.muteOver = false;
    await w1.page.waitForTimeout(400);
    assert.deepEqual((await names(w1)).slice().sort(), hadTabs.slice().sort());
    assert.equal(wins.length, 2);
    assert.deepEqual(await names(w3), [nameOf(P[1])]);
    ok('Nhả chuột ngay trên hàng thẻ của chính mình khi trang chưa kịp biết: thẻ ở lại, không tách ra');

    // Thả ở chỗ bị che: gộp sang cửa sổ đè lên. Rồi kéo trả về để các ca sau như cũ.
    // (thẻ có thể đã đổi chỗ với thẻ bên cạnh trong lúc bị kéo ngang hàng thẻ ở trên, nên tìm theo tên)
    const moved = hadTabs[0];
    await dragTab(w1, (await names(w1)).indexOf(moved), 820, 18, { hold: true, steps: 16 });
    await until(async () => (await outs()) === 1 && (await marks()) === 1, 'vạch chèn trước khi thả');
    await w1.page.mouse.up();
    await until(async () => (await tabs(w1).count()) === hadTabs.length - 1 && (await tabs(w3).count()) === 2 && (await w3.page.locator('.doc-slot .open-progress').count()) === 0, 'gộp sang cửa sổ đè lên', 60000);
    assert.ok((await names(w3)).includes(moved));
    assert.equal(wins.length, 2);
    ok('Thả thẻ lên hàng thẻ của cửa sổ đang đè lên thanh tiêu đề: gộp sang cửa sổ đó');
    const [, , head] = await center(w1, 0);
    await dragTab(w3, (await names(w3)).indexOf(moved), head.x + 4 - w3.x, 18 - w3.y, { hold: true, steps: 16 });
    await until(async () => (await w1.page.locator('.tab-drop-mark').count()) === 1, 'vạch chèn ở cửa sổ một');
    await w3.page.mouse.up();
    await until(async () => (await tabs(w1).count()) === hadTabs.length && (await tabs(w3).count()) === 1 && (await w1.page.locator('.doc-slot .open-progress').count()) === 0, 'trả thẻ về cửa sổ một', 60000);
    assert.deepEqual(await names(w1), hadTabs);
    w3.x = was.x; w3.y = was.y; top(w3);
  }

  /* ---------- 6. Cửa sổ kia không nhận được: thẻ quay về, không mất gì ---------- */
  shell.failNextTake = true;
  await tabs(w1).nth(0).click();
  const had = await names(w1);
  await dragTab(w1, 0, 600, 400);
  await until(async () => /Không chuyển được/.test(await w1.page.locator('.toast').textContent().catch(() => '')), 'báo không chuyển được', 30000);
  await until(() => wins.length === 2, 'cửa sổ hỏng tự đóng');
  assert.deepEqual(await names(w1), had);
  assert.equal(await activeName(w1), had[0]);
  ok('Cửa sổ mới không mở được nội dung: thẻ hiện lại ở cửa sổ cũ, cửa sổ hỏng tự đóng');

  /* ---------- 7. Đường nhị phân hỏng: nội dung đi kèm trong tin nhắn ---------- */
  shell.dropNextPut = true;
  await dragTab(w1, 1, 640, 420);
  const w4 = await until(() => wins.find((w) => w !== w1 && w !== w3), 'cửa sổ mới (đường dự phòng)');
  await until(async () => (await tabs(w1).count()) === 1 && (await tabs(w4).count()) === 1 && (await w4.page.locator('.doc-slot .open-progress').count()) === 0, 'thẻ sang cửa sổ mới bằng đường dự phòng', 60000);
  assert.equal(shell.lastGive.inline, true);
  assert.deepEqual(await names(w4), [nameOf(P[2])]);
  ok('Không gửi được nội dung theo đường nhị phân: tự gửi kèm trong tin nhắn, thẻ vẫn sang được');

  /* ---------- 8. Tài liệu mới chưa có nội dung ---------- */
  await w1.page.keyboard.press('Control+N');
  await until(async () => (await tabs(w1).count()) === 2, 'tài liệu mới');
  const fresh = (await names(w1))[1];
  await tabs(w1).nth(1).click({ button: 'right' });
  await w1.page.locator('.tab-menu button', { hasText: 'Chuyển sang cửa sổ mới' }).click();
  const w5 = await until(() => wins.find((w) => ![w1, w3, w4].includes(w)), 'cửa sổ mới cho tài liệu mới');
  await until(async () => (await tabs(w1).count()) === 1 && (await names(w5))[0] === fresh, 'tài liệu mới sang cửa sổ mới', 60000);
  assert.equal(shell.lastGive.empty, true);
  ok('Tài liệu mới chưa có nội dung cũng tách ra được');

  /* ---------- 9. Các cửa sổ biết nhau còn tệp chưa lưu ---------- */
  await typeCell(w1, 7, 'x');
  await until(() => w1.dirty === 1, 'cửa sổ một báo còn tệp chưa lưu');
  await until(() => w3.msgs.some((m) => m.type === 'win-docs'), 'cửa sổ ba đã báo');
  assert.equal(await w1.page.evaluate(() => window.greenLightCheckClose()), true);
  await w1.page.locator('.modal .btn', { hasText: 'Hủy' }).click();
  ok('Đóng cửa sổ còn tệp chưa lưu vẫn hỏi Lưu như trước');

  assert.deepEqual(errors, []);
  ok('Không có lỗi trên trang');
} finally { await browser.close(); web.close(); }
