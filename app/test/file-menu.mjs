// Kiểm thử: nút Tệp (góc trái trên) và menu của trang Tệp giống nhau ở mọi loại tệp: Văn bản, Bảng tính, Trình chiếu, PDF,
// Ảnh, Tệp nén, tệp chỉ xem. Kèm Lưu, Lưu Như và Xuất PDF từ menu đó (vỏ app Windows giả lập, có ghi tệp).
//
// Chạy: cd app && npm run build && node test/file-menu.mjs [thư mục lưu ảnh chụp]
//   ONLY=<chữ trong tên ca>  chỉ chạy các ca có chữ đó
// Ca Văn bản dùng lõi ONLYOFFICE nếu có (node onlyoffice/fetch.mjs --platform linux), không có thì dùng trình soạn cũ.
// Không gửi gì ra ngoài: mọi yêu cầu tới máy khác đều bị chặn.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const repo = path.resolve(import.meta.dirname, '..', '..'), app = path.join(repo, 'app');
const pw = (() => { try { return require('playwright'); } catch { return require('/opt/node-tools/node_modules/playwright'); } })();
const { PDFDocument } = require('pdf-lib'), JSZip = require('jszip'), XLSX = require('xlsx'), PptxGenJS = require('pptxgenjs');
const shots = process.argv[2], ONLY = process.env.ONLY || '';
if (shots) fs.mkdirSync(shots, { recursive: true });
if (!fs.existsSync(path.join(app, 'dist', 'index.html'))) { console.error('Chưa có bản dựng: chạy "npm run build" trong app/ trước'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-file-menu-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- Tệp mẫu ---------- */
const pdf = await PDFDocument.create(); pdf.addPage([595, 842]); pdf.addPage([595, 842]);
const zip = new JSZip(); zip.file('ghi-chu.txt', 'xin chào');
const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Tên', 'Số'], ['Giấy', 3]]), 'Sheet1');
const deck = new PptxGenJS(); deck.addSlide().addText('Trang một', { x: 1, y: 1, w: 6, h: 1 });
const tableDeck = new PptxGenJS(); tableDeck.addSlide().addTable([['Mục', 'Số'], ['Bàn', '2']], { x: 1, y: 1, w: 6 });
const pdfBytes = Buffer.from(await pdf.save());
const FILES = {
  'van-ban.docx': fs.readFileSync(path.join(repo, 'onlyoffice', 'test', 'sample.docx')),
  'bang-tinh.xlsx': XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }),
  'trinh-chieu.pptx': Buffer.from(await deck.write({ outputType: 'nodebuffer' })),
  'tai-lieu.pdf': pdfBytes,
  'anh.png': Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR4nGP4z8DwH4QZYAwAR8oH+Rq28akAAAAASUVORK5CYII=', 'base64'),
  'nen.zip': await zip.generateAsync({ type: 'nodebuffer' }),
  'chi-xem.pptx': Buffer.from(await tableDeck.write({ outputType: 'nodebuffer' })), // có bảng: app mở dạng chỉ xem
};
const NAMES = Object.keys(FILES);
// Bảng rộng: chỉ dùng cho ca Xuất PDF theo co giãn
const wide = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wide, XLSX.utils.aoa_to_sheet([1, 2, 3].map((r) => Array.from({ length: 30 }, (_, c) => `Hàng ${r} cột ${c + 1}`))), 'Sheet1');
FILES['bang-rong.xlsx'] = XLSX.write(wide, { type: 'buffer', bookType: 'xlsx' });

/* ---------- Máy chủ: bản dựng của app + lõi ONLYOFFICE ---------- */
const ooRoot = path.join(repo, 'onlyoffice', 'dist', process.platform === 'win32' ? 'win' : 'linux');
const oo = fs.existsSync(path.join(ooRoot, 'version.json'))
  ? (await import(pathToFileURL(path.join(repo, 'onlyoffice', 'server.mjs')).href)).createOnlyoffice({ root: ooRoot, glDir: path.join(repo, 'onlyoffice', 'gl'), cacheDir: path.join(tmp, 'oo') }) : null;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.woff2': 'font/woff2' };
const web = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/onlyoffice/')) { if (!(oo && await oo.handle(req, res))) res.writeHead(404).end(); return; }
    let file = path.join(app, 'dist', decodeURIComponent(url.pathname));
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!file.startsWith(path.join(app, 'dist')) || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  } catch (e) { res.writeHead(500).end(String(e)); }
});
await new Promise((r) => web.listen(0, '127.0.0.1', r));
const PORT = web.address().port;

/** Vỏ app Windows giả lập. Hộp thoại Lưu (dialog = 1) luôn "chọn" thư mục D:\Mới và giữ tên app đề nghị. */
function shell(cfg) {
  if (window !== window.top) return;
  localStorage.setItem('gl.lang', cfg.lang); localStorage.setItem('gl.theme', cfg.theme);
  const ls = [], from64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s || ''), (c) => c.charCodeAt(0)));
  window.__saves = [];
  window.__fromShell = (m) => ls.slice().forEach((f) => f({ data: m }));
  window.chrome = window.chrome || {};
  window.chrome.webview = {
    postMessage(m) {
      const d = typeof m === 'string' ? JSON.parse(m) : m, reply = (r) => setTimeout(() => window.__fromShell({ id: d.id, ...r }), 20);
      if (d.type === 'printers-list') reply({ type: 'printers-result', printers: [] });
      else if (d.type === 'print-pdf') setTimeout(() => reply({ type: 'pdf-result', data: cfg.pdf64 }), window.__pdfDelay || 0);
      else if (d.type === 'autosave-list') reply({ type: 'disk-reply', files: [] });
      else if (d.type === 'autosave-write') reply({ type: 'disk-reply' });
      else if (d.type === 'disk-save' && window.__cancelSave) reply({ type: 'disk-reply', canceled: true });
      else if (d.type === 'disk-save') {
        const p = d.dialog === '1' ? 'D:\\Mới\\' + from64(d.name64) : from64(d.path64);
        window.__saves.push({ path: p, dialog: d.dialog, data: d.data });
        reply({ type: 'disk-reply', path: p, name: p.slice(p.lastIndexOf('\\') + 1) });
      }
    },
    addEventListener(t, f) { if (t === 'message') ls.push(f); },
    removeEventListener(t, f) { const i = ls.indexOf(f); if (i >= 0) ls.splice(i, 1); },
  };
  window.__GL_DISK__ = 2; window.__GL_DIRECT_PDF__ = 1;
  if (cfg.oo) window.__GL_ONLYOFFICE__ = cfg.oo;
}
const browser = await pw.chromium.launch({ args: ['--no-sandbox', '--host-resolver-rules=MAP greenlight.test 127.0.0.1, MAP onlyoffice.greenlight.test 127.0.0.1'] });

/** Mở app rồi mở một tệp như bấm đúp trong Explorer (có đường dẫn gốc D:\Gốc\...) */
async function open(name, o = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0 GreenLightOffice/1.4.45' });
  await ctx.route((u) => !/^https?:\/\/([a-z.]*greenlight\.test)[:/]/.test(u.href) && !/^(blob|data|about):/.test(u.href), (r) => r.abort());
  await ctx.route(/\/api\/convert\?/, (r) => r.fulfill({ status: 200, contentType: 'application/pdf', body: pdfBytes }));
  await ctx.addInitScript(shell, { lang: o.lang || 'vi', theme: o.theme || 'light', pdf64: pdfBytes.toString('base64'), oo: oo ? `http://onlyoffice.greenlight.test:${PORT}/onlyoffice/` : '' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://greenlight.test:${PORT}/`);
  await page.locator('.hd-new-btn').first().waitFor();
  await page.evaluate(([n, d]) => window.__fromShell({ type: 'open-file', name: n, path: 'D:\\Gốc\\' + n, data: d }), [name, FILES[name].toString('base64')]);
  await page.locator('.doc-strip .doc-tab.on', { hasText: name }).waitFor();
  const slides = name === 'trinh-chieu.pptx';
  let root = page, tab = page.locator('.docwin:visible .file-tab').first();
  if (slides) {
    root = await (await page.locator('.slides-main iframe').elementHandle()).contentFrame();
    await root.waitForFunction(() => !!window.slidesAi && document.querySelectorAll('#frame .obj').length > 0);
    tab = root.locator('#tabs button').first();
  } else if (name === 'van-ban.docx' && oo) await page.waitForFunction(() => document.querySelector('.oo-wrap')?.getAttribute('data-ready') === '1', null, { timeout: 90000 });
  else if (name.endsWith('.xlsx')) await page.locator('.docwin canvas').first().waitFor();
  else if (name === 'tai-lieu.pdf') await page.locator('.pdf-page canvas').first().waitFor();
  await tab.waitFor();
  await sleep(400);
  return { page, tab, errors, root, saves: () => page.evaluate(() => window.__saves), close: () => ctx.close() };
}
const nav = (page) => page.locator('.backstage .bs-item');
const item = (page, label) => page.locator('.backstage .bs-item', { hasText: new RegExp(`^\\s*${label}\\s*$`) });
const tabName = async (page) => (await page.locator('.doc-strip .doc-tab.on .tab-name').textContent()).trim();

function check(cond, msg) { if (!cond) throw new Error(msg); }
const cases = [];
const test = (name, fn) => cases.push({ name, fn });

/** Chạy fn cho từng phần tử, 2 cái một lúc: mở nhiều hơn thì máy yếu quá tải, khung trình soạn nạp quá giờ */
async function inTurn(list, fn) {
  const out = [], left = list.entries();
  await Promise.all([1, 2].map(async () => { for (const [i, x] of left) out[i] = await fn(x); }));
  return out;
}

/* ---------- Nút Tệp và danh sách mục ---------- */
for (const [theme, lang] of [['light', 'vi'], ['dark', 'vi'], ['summer', 'en']]) test(`nút Tệp và menu giống nhau ở mọi loại tệp (giao diện ${theme}, ${lang})`, async () => {
  const seen = await inTurn(NAMES, async (name) => {
    const k = await open(name, { theme, lang });
    try {
      const frame = name === 'trinh-chieu.pptx' ? await k.page.locator('.slides-main iframe').boundingBox() : { x: 0, y: 0 };
      const look = await k.tab.evaluate((e) => {
        const r = e.getBoundingClientRect(), c = getComputedStyle(e), b = getComputedStyle(e, '::before');
        return { x: r.x, y: r.y, w: r.width, h: r.height, text: e.textContent.trim(), svg: e.querySelectorAll('svg').length, font: c.fontSize + ' ' + c.fontWeight, family: c.fontFamily.split(',')[0], color: c.color, radius: c.borderRadius, border: c.borderTopWidth, icon: b.width + 'x' + b.height, bg: c.backgroundColor };
      });
      look.x = Math.round(look.x + frame.x); look.y = Math.round(look.y + frame.y); look.w = Math.round(look.w); look.h = Math.round(look.h);
      const bg = look.bg; delete look.bg;
      if (shots) await k.page.screenshot({ path: path.join(shots, `${theme}-${name}-1.png`), clip: { x: 0, y: 0, width: 900, height: 190 } });
      await k.tab.click();
      await nav(k.page).first().waitFor();
      const items = (await nav(k.page).allTextContents()).map((s) => s.trim());
      const on = (await k.page.locator('.bs-item.on').textContent()).trim();
      const off = (await k.page.locator('.bs-item:disabled').allTextContents()).map((s) => s.trim());
      const accent = await k.page.locator('.bs-back').evaluate((e) => getComputedStyle(e.closest('.backstage')).getPropertyValue('--accent').trim());
      if (shots) await k.page.screenshot({ path: path.join(shots, `${theme}-${name}-2.png`), clip: { x: 0, y: 0, width: 900, height: 640 } });
      await k.page.locator('.bs-back').click();
      await k.page.locator('.backstage').waitFor({ state: 'detached' });
      check(await k.tab.isVisible(), `${name}: bấm Quay lại tài liệu mà tài liệu chưa hiện`);
      check(k.errors.length === 0, `${name}: lỗi trang ${k.errors.join(' | ')}`);
      return { name, look: JSON.stringify(look), items: items.join(' / '), on, off: off.join(), bg, accent };
    } finally { await k.close(); }
  });
  const a = seen[0], hex = (s) => 'rgb(' + [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)).join(', ') + ')';
  for (const s of seen) {
    check(s.look === a.look, `nút Tệp của ${s.name} khác ${a.name}:\n    ${s.look}\n    ${a.look}`);
    check(s.items === a.items, `menu của ${s.name} khác ${a.name}: ${s.items} <> ${a.items}`);
    check(s.on === a.on, `${s.name} mở ở mục ${s.on}, ${a.name} ở mục ${a.on}`);
    check(s.bg === hex(s.accent), `${s.name}: màu nút Tệp ${s.bg} khác màu trang Tệp ${s.accent}`);
    const pdfItem = lang === 'vi' ? 'Xuất PDF' : 'Export to PDF';
    check(s.off === ({ 'nen.zip': pdfItem + (lang === 'vi' ? ',In' : ',Print'), 'tai-lieu.pdf': pdfItem }[s.name] ?? ''), `${s.name}: mục bị mờ là "${s.off}"`);
  }
  return a.items;
});

/* ---------- Lưu Như, rồi Lưu ---------- */
for (const [name, key] of [['trinh-chieu.pptx', 'F12'], ['tai-lieu.pdf', 'F12'], ['anh.png', 'F12'], ['nen.zip', 'F12'], ['bang-tinh.xlsx', 'F12'], ['van-ban.docx', 'menu'], ['trinh-chieu.pptx', 'menu'], ['tai-lieu.pdf', 'menu'], ['nen.zip', 'menu']])
  test(`${name}: Lưu Như bằng ${key} đổi sang tệp mới, Ctrl+S sau đó ghi đè tệp mới`, async () => {
    const k = await open(name), { page } = k, ext = name.split('.').pop();
    try {
      if (key === 'menu') { await k.tab.click(); await item(page, 'Lưu Như').click(); }
      else { if (k.root !== page) await k.root.locator('#desk').click({ position: { x: 6, y: 6 } }); await page.keyboard.press(key); }
      await page.locator('.saveas').waitFor();
      check((await page.locator('.saveas-where input').inputValue()) === 'D:\\Gốc', 'trang Lưu Như không hiện thư mục của tệp đang mở');
      await page.locator('.saveas input').first().fill('tệp mới');
      await page.locator('.saveas .btn.primary').click();
      await page.locator('.backstage').waitFor({ state: 'detached' });
      let s = await k.saves();
      check(s.length === 1 && s[0].dialog === '1' && s[0].path === `D:\\Mới\\tệp mới.${ext}`, 'Lưu Như gửi sai: ' + JSON.stringify(s.map((x) => ({ ...x, data: '' }))));
      const head = Buffer.from(s[0].data, 'base64').subarray(0, 4).toString('latin1');
      check(head.startsWith({ pdf: '%PDF', png: '\x89PNG' }[ext] ?? 'PK'), 'nội dung tệp không đúng kiểu: ' + JSON.stringify(head));
      check((await tabName(page)) === `tệp mới.${ext}`, 'thẻ chưa đổi tên: ' + await tabName(page));
      await sleep(500);
      await page.locator('.qat-btn').first().click();
      await page.waitForFunction(() => window.__saves.length === 2);
      s = await k.saves();
      check(s[1].dialog === '0' && s[1].path === `D:\\Mới\\tệp mới.${ext}`, `lần Lưu sau không ghi đè tệp mới: hộp thoại ${s[1].dialog}, ${s[1].path}`);
      check(k.errors.length === 0, 'lỗi trang: ' + k.errors.join(' | '));
    } finally { await k.close(); }
  });

for (const name of ['trinh-chieu.pptx', 'chi-xem.pptx']) test(`${name}: Lưu Như kiểu PDF xuất tệp PDF, tài liệu đang mở giữ nguyên tên`, async () => {
  const k = await open(name), { page } = k;
  try {
    await k.tab.click();
    // Tệp chỉ xem: mục Lưu dẫn tới Lưu Như (không có gì để ghi đè)
    await item(page, name === 'chi-xem.pptx' ? 'Lưu' : 'Lưu Như').click();
    await page.locator('.saveas select').selectOption('pdf');
    await page.locator('.saveas .btn.primary').click();
    await page.locator('.backstage').waitFor({ state: 'detached' });
    const s = await k.saves();
    check(s.length === 1 && s[0].path === `D:\\Mới\\${name.replace('.pptx', '.pdf')}` && Buffer.from(s[0].data, 'base64').subarray(0, 4).toString() === '%PDF', 'sai tệp PDF: ' + s[0]?.path);
    check((await tabName(page)) === name, 'thẻ bị đổi tên: ' + await tabName(page));
    check(k.errors.length === 0, 'lỗi trang: ' + k.errors.join(' | '));
  } finally { await k.close(); }
});

for (const name of ['tai-lieu.pdf', 'anh.png', 'nen.zip', 'bang-tinh.xlsx']) test(`${name}: mục Lưu ghi đè tệp gốc rồi quay lại tài liệu`, async () => {
  const k = await open(name), { page } = k;
  try {
    await k.tab.click();
    await item(page, 'Lưu').click();
    await page.locator('.backstage').waitFor({ state: 'detached' });
    const s = await k.saves();
    check(s.length === 1 && s[0].dialog === '0' && s[0].path === 'D:\\Gốc\\' + name, 'Lưu không ghi đè tệp gốc: ' + JSON.stringify(s.map((x) => x.path)));
  } finally { await k.close(); }
});

/* ---------- Xuất PDF ---------- */
for (const name of ['van-ban.docx', 'bang-tinh.xlsx', 'trinh-chieu.pptx', 'anh.png', 'chi-xem.pptx']) test(`${name}: mục Xuất PDF hỏi nơi lưu, ghi tệp .pdf, tài liệu đang mở giữ nguyên`, async () => {
  const k = await open(name), { page } = k, out = name.replace(/\.[^.]+$/, '.pdf');
  try {
    await k.tab.click();
    await item(page, 'Xuất PDF').click();
    await page.locator('.backstage').waitFor({ state: 'detached' });
    const s = await k.saves();
    check(s.length === 1 && s[0].dialog === '1' && s[0].path === 'D:\\Mới\\' + out, 'Xuất PDF gửi sai: ' + JSON.stringify(s.map((x) => ({ ...x, data: '' }))));
    const made = await PDFDocument.load(Buffer.from(s[0].data, 'base64'));
    check(made.getPageCount() > 0, 'tệp PDF không có trang nào');
    if (shots) fs.writeFileSync(path.join(shots, name + '.pdf'), Buffer.from(s[0].data, 'base64'));
    check((await tabName(page)) === name, 'thẻ bị đổi tên: ' + await tabName(page));
    check(await k.tab.isVisible(), 'chưa quay lại tài liệu');
    // Lưu sau đó vẫn ghi vào tệp gốc, không ghi đè lên tệp PDF
    if (name === 'anh.png' || name === 'bang-tinh.xlsx') {
      await page.locator('.qat-btn').first().click();
      await page.waitForFunction(() => window.__saves.length === 2);
      check((await k.saves())[1].path === 'D:\\Gốc\\' + name, 'Lưu sau khi xuất PDF ghi sai chỗ');
    }
    check(k.errors.length === 0, 'lỗi trang: ' + k.errors.join(' | '));
    return `${made.getPageCount()} trang`;
  } finally { await k.close(); }
});

test('bang-tinh.xlsx: Xuất PDF theo lựa chọn co giãn ở trang In (mặc định vừa mọi cột trên một trang)', async () => {
  if (!oo) return 'bỏ qua: chưa có lõi ONLYOFFICE để đổi sang PDF';
  const count = async (print) => {
    const k = await open('bang-rong.xlsx'), { page } = k;
    try {
      if (print) await page.evaluate((v) => localStorage.setItem('gl.sheetPrint', JSON.stringify(v)), print);
      await k.tab.click();
      await item(page, 'Xuất PDF').click();
      await page.locator('.backstage').waitFor({ state: 'detached' });
      return (await PDFDocument.load(Buffer.from((await k.saves())[0].data, 'base64'))).getPageCount();
    } finally { await k.close(); }
  };
  const fit = await count(), none = await count({ fit: 'none', orient: 'keep' });
  check(fit === 1, `mặc định ra ${fit} trang, đúng ra bảng 30 cột phải vừa 1 trang`);
  check(none > 1, `chọn không co giãn mà vẫn ra ${none} trang`);
  return `mặc định ${fit} trang, không co giãn ${none} trang`;
});

test('Xuất PDF: bấm Hủy ở hộp thoại lưu thì vẫn ở trang Tệp; đang xuất thì mục bị khóa', async () => {
  const k = await open('trinh-chieu.pptx'), { page } = k;
  try {
    await page.evaluate(() => { window.__cancelSave = true; window.__pdfDelay = 800; });
    await k.tab.click();
    await item(page, 'Xuất PDF').click();
    await page.locator('.bs-item:disabled', { hasText: 'Đang xuất PDF…' }).waitFor();
    await item(page, 'Xuất PDF').waitFor();
    check(await page.locator('.backstage').isVisible() && await item(page, 'Xuất PDF').isEnabled(), 'bấm Hủy mà không ở lại trang Tệp');
    check((await k.saves()).length === 0, 'bấm Hủy mà vẫn ghi tệp');
  } finally { await k.close(); }
});

/* ---------- Chạy: 3 ca một lúc ---------- */
const queue = cases.filter((c) => c.name.includes(ONLY)), total = queue.length;
let failed = 0;
await Promise.all([1, 2, 3].map(async () => {
  for (let c; (c = queue.shift());) {
    const t = Date.now();
    try { const note = await c.fn(); console.log(`✓ ${c.name} (${Date.now() - t} ms)${note ? '\n    ' + note : ''}`); }
    catch (e) { failed++; console.log(`✗ ${c.name}: ${e.message.split('\nCall log')[0]}`); }
  }
}));
await browser.close(); web.close();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${total - failed}/${total} ca đạt`);
process.exit(failed ? 1 : 0);
