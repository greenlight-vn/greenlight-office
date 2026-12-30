// Kiểm thử: mọi lối In (nút In ở từng màn hình, Ctrl+P, nút In của trình soạn Văn bản, Trình chiếu, lệnh In ở menu chuột phải)
// đều mở trang In của app (Tệp > In), không lối nào gọi hộp thoại in của trình duyệt / hệ thống.
// Hộp thoại hệ thống chỉ còn ở liên kết "In bằng hộp thoại của hệ thống…" trên chính trang In.
// Không cần Windows: giả lập cầu nối chrome.webview của vỏ app và hai tên máy như app thật
// (giao diện và khung ONLYOFFICE khác nguồn, không phải ngữ cảnh an toàn).
//
// Chạy: cd app && npm run build && node test/print-routes.mjs [thư mục lưu ảnh chụp và tệp PDF in thử]
//   ONLY=<chữ trong tên ca>  chỉ chạy các ca có chữ đó
//   GL_REPO=<thư mục mã nguồn khác>  chạy bộ kiểm thử này trên một bản dựng khác (vd. bản cũ, để thấy ca nào bắt được lỗi)
// Các ca Văn bản cần lõi ONLYOFFICE: node onlyoffice/fetch.mjs --platform linux (hoặc win). Thiếu lõi thì các ca đó bị bỏ qua.
// Không gửi gì ra ngoài: mọi yêu cầu tới máy khác đều bị chặn (máy chủ đổi định dạng được giả lập).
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
const { PDFDocument, StandardFonts } = require('pdf-lib');
const PptxGenJS = require('pptxgenjs');
const pdfjs = await import(pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href);
const [, , shots] = process.argv;
if (shots) fs.mkdirSync(shots, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-print-routes-'));
const PRINTER = 'Brother DCP-B7640DW';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0 GreenLightOffice/1.4.45';

/* ---------- Tệp mẫu ---------- */
async function makePdf(pages) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  pages.forEach(([w, h], i) => doc.addPage([w, h]).drawText(`Page ${i + 1}`, { x: 60, y: h - 90, size: 30, font }));
  return Buffer.from(await doc.save());
}
const A4 = [595.28, 841.89];
const threePdf = path.join(tmp, 'three.pdf');
fs.writeFileSync(threePdf, await makePdf([A4, A4, A4]));
const convertedPdf = await makePdf([[960, 540], [960, 540]]);
const sampleDocx = path.join(repo, 'onlyoffice', 'test', 'sample.docx');
// Ảnh PNG 2x2 điểm màu đỏ (ảnh chèn vào trang chiếu, ảnh mở bằng trình xem ảnh)
const RED_PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR4nGP4z8DwH4QZYAwAR8oH+Rq28akAAAAASUVORK5CYII=';
const RED_PNG = 'data:image/png;base64,' + RED_PNG_B64;
const redPng = path.join(tmp, 'do.png');
fs.writeFileSync(redPng, Buffer.from(RED_PNG_B64, 'base64'));
async function makePptx(file, build) {
  const p = new PptxGenJS();
  p.layout = 'LAYOUT_WIDE';
  build(p);
  fs.writeFileSync(file, Buffer.from(await p.write({ outputType: 'nodebuffer' })));
  return file;
}
// Trình chiếu có bảng: app mở ở dạng xem (trình soạn chưa vẽ được bảng của PowerPoint)
const tablePptx = await makePptx(path.join(tmp, 'bang-so-lieu.pptx'), (p) => {
  const s = p.addSlide();
  s.addText('Bang so lieu', { x: 0.6, y: 0.4, w: 12, h: 1, fontSize: 32, bold: true });
  s.addTable([['Muc', 'So luong'], ['Ban phim', '12'], ['Man hinh', '7']], { x: 0.6, y: 1.8, w: 8, fontSize: 18 });
  p.addSlide().addText('Trang hai', { x: 0.6, y: 0.4, w: 12, h: 1, fontSize: 32 });
});
// Trình chiếu không có bảng: app mở thẳng vào trình soạn (chữ có gạch đầu dòng, hình, đường kẻ, ảnh, liên kết, chữ xoay)
const richPptx = await makePptx(path.join(tmp, 'ke-hoach.pptx'), (p) => {
  const a = p.addSlide();
  a.background = { color: 'F1F7F5' };
  a.addText('Kế hoạch quý 1', { x: 0.6, y: 0.4, w: 12, h: 1.1, fontSize: 40, bold: true, color: '104B40' });
  a.addText([
    { text: 'Mục tiêu doanh thu', options: { bullet: true, breakLine: true } },
    { text: 'Mở hai chi nhánh', options: { bullet: true, breakLine: true } },
    { text: 'Tuyển thêm nhân sự', options: { bullet: { type: 'number' } } },
  ], { x: 0.6, y: 1.8, w: 6, h: 3, fontSize: 24 });
  a.addShape(p.ShapeType.roundRect, { x: 7.2, y: 1.8, w: 2.6, h: 1.6, fill: { color: 'E25822' }, line: { color: '8A2F0E', width: 2 } });
  a.addShape(p.ShapeType.rightArrow, { x: 10.2, y: 1.9, w: 2.4, h: 1.4, fill: { color: '1B8976' } });
  a.addShape(p.ShapeType.line, { x: 7.2, y: 4, w: 5.4, h: 0, line: { color: '153C36', width: 3, dashType: 'dash' } });
  a.addImage({ data: 'image/png;base64,' + RED_PNG_B64, x: 7.2, y: 4.4, w: 1.6, h: 1.6 });
  a.addText('Liên kết', { x: 9.2, y: 4.6, w: 3, h: 0.8, fontSize: 20, hyperlink: { url: 'https://example.com' } });
  const b = p.addSlide();
  b.addText('Chữ xoay và căn giữa', { x: 1, y: 2.5, w: 11, h: 2, fontSize: 44, align: 'center', valign: 'middle', rotate: 10, italic: true, color: '1B4F9C' });
  b.addNotes('Ghi chú của người thuyết trình');
});

/* ---------- Máy chủ: bản dựng của app (dist) + lõi ONLYOFFICE ở /onlyoffice/ như vỏ Windows ---------- */
if (!fs.existsSync(path.join(app, 'dist', 'index.html'))) { console.error('Chưa có bản dựng: chạy "npm run build" trong app/ trước'); process.exit(2); }
const ooRoot = path.join(repo, 'onlyoffice', 'dist', process.platform === 'win32' ? 'win' : 'linux');
const HAS_OO = fs.existsSync(path.join(ooRoot, 'version.json'));
// glDir: dùng thẳng onlyoffice/gl trong mã nguồn (không phải bản đã chép vào dist), để thử đúng shim.js đang sửa
const oo = HAS_OO ? (await import(pathToFileURL(path.join(repo, 'onlyoffice', 'server.mjs')).href)).createOnlyoffice({ root: ooRoot, glDir: path.join(repo, 'onlyoffice', 'gl'), cacheDir: path.join(tmp, 'oo') }) : null;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };
const web = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/onlyoffice/')) {
      if (oo && await oo.handle(req, res)) return;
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

/* ---------- Giả lập vỏ app Windows (chạy trong mọi khung, trước mã của trang) ---------- */
function shell(cfg) {
  // Đếm lần gọi hộp thoại in của trình duyệt ở từng khung (không lối In nào của app được gọi tới đây)
  window.__printed = 0;
  window.print = () => { window.__printed++; };
  // Ctrl+P / Ctrl+Shift+P: sau khi app xử lý xong, ghi lại app có chặn hành vi mặc định (mở hộp thoại in) của trình duyệt không
  window.__keys = [];
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'p') setTimeout(() => window.__keys.push({ shift: e.shiftKey, prevented: e.defaultPrevented }), 0);
  }, true);
  // Đo kiểu và vị trí mọi phần tử của một trang chiếu (để so bản in với trình soạn)
  window.__measure = (page) => {
    const base = page.getBoundingClientRect();
    return [page, ...page.querySelectorAll('*')].map((e) => {
      const cs = getComputedStyle(e), st = {};
      for (const k of cs) st[k] = cs.getPropertyValue(k);
      const r = e.getBoundingClientRect();
      return { tag: e.tagName, cls: String(e.className?.baseVal ?? e.className).slice(0, 40), st, r: [r.x - base.x, r.y - base.y, r.width, r.height] };
    });
  };
  if (window !== window.top) return;
  localStorage.setItem('gl.lang', cfg.lang);
  localStorage.setItem('gl.theme', cfg.theme);
  // App di động (vỏ Flutter): không in, không có trang Tệp (app/src/mobile.ts, mobile.css)
  if (cfg.mobile) window.__GL_MOBILE__ = { os: 'android', device: 'tablet', version: '1.4.45', features: ['view', 'share', 'edit', 'create', 'pdfEdit', 'ai', 'scan', 'qr'] };
  if (!cfg.desktop && !cfg.mobile) return;
  const ls = [];
  window.__sent = [];
  window.__mounted = [];
  // Lệnh in / xuất PDF đang được giữ lại (cfg.hold): bản kiểm thử in thử trang đang gắn rồi mới cho vỏ app "trả lời"
  window.__held = [];
  window.__fromShell = (m) => ls.slice().forEach((f) => f({ data: m }));
  window.chrome = window.chrome || {};
  window.chrome.webview = {
    postMessage(m) {
      const d = typeof m === 'string' ? JSON.parse(m) : m;
      window.__sent.push(d);
      const reply = (r, ms) => setTimeout(() => ls.slice().forEach((f) => f({ data: r })), ms);
      const answer = (r) => { if (cfg.hold) window.__held.push({ type: d.type, go: () => reply(r, 0) }); else reply(r, 20); };
      // Ghi lại thứ đang nằm trong vùng in lúc lệnh in / xuất PDF tới vỏ app
      const snap = () => {
        const root = document.getElementById('gl-print');
        const slides = [...(root?.querySelectorAll('gl-slide-page') ?? [])];
        window.__mounted.push({
          type: d.type, pages: root?.children.length ?? -1, slides: slides.length,
          filled: slides.filter((s) => s.shadowRoot?.querySelector('.page')).length,
          imgs: slides.flatMap((s) => [...(s.shadowRoot?.querySelectorAll('img') ?? [])]).map((i) => i.complete && i.naturalWidth > 0),
          text: slides.map((s) => s.shadowRoot?.textContent ?? '').join('|'),
        });
      };
      if (d.type === 'printers-list') reply({ type: 'printers-result', id: d.id, printers: cfg.printers }, 20);
      else if (d.type === 'print-pages') { snap(); answer({ type: 'printer-done', id: d.id }); }
      else if (d.type === 'print-pdf') { snap(); answer({ type: 'pdf-result', id: d.id, data: cfg.pdf64 }); }
      else if (d.type === 'direct-pdf-v1') reply({ type: 'direct-pdf-done', id: d.id, state: 'sent' }, 40);
    },
    addEventListener(t, f) { if (t === 'message') ls.push(f); },
    removeEventListener(t, f) { const i = ls.indexOf(f); if (i >= 0) ls.splice(i, 1); },
  };
  if (!cfg.desktop) return;
  window.__GL_DIRECT_PDF__ = 1;
  if (cfg.oo) window.__GL_ONLYOFFICE__ = cfg.oo;
}

const browser = await pw.chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' }, /* máy không đặt UTF-8: tên tệp tiếng Việt tải về thành "download" */ args: ['--no-sandbox', '--host-resolver-rules=MAP greenlight.test 127.0.0.1, MAP onlyoffice.greenlight.test 127.0.0.1'] });
async function launch(o = {}) {
  const cfg = {
    desktop: o.desktop !== false && !o.mobile, mobile: !!o.mobile, lang: o.lang || 'vi', theme: o.theme || 'light', hold: !!o.hold, oo: o.oo === false ? '' : OO, pdf64: convertedPdf.toString('base64'),
    printers: [{ name: PRINTER, isDefault: true, network: true, status: 'ready', duplex: true, paper: [210, 297], sizes: [[210, 297], [216, 279], [148, 210]], dpi: 600 }],
  };
  const ctx = await browser.newContext({ userAgent: cfg.desktop ? UA : undefined, viewport: { width: 1400, height: 950 }, deviceScaleFactor: shots ? 2 : 1, acceptDownloads: true });
  await ctx.route((u) => !/^https?:\/\/([a-z.]*greenlight\.test|localhost|127\.0\.0\.1)[:/]/.test(u.href) && !/^(blob|data|about):/.test(u.href), (r) => r.abort());
  // Máy chủ đổi định dạng (máy không có lõi: đổi tệp sang PDF để in): trả về PDF mẫu
  await ctx.route(/\/api\/convert\?/, (r) => r.fulfill({ status: 200, contentType: 'application/pdf', body: convertedPdf }));
  await ctx.addInitScript(shell, cfg);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.goto(APP);
  // App di động không có thanh tiêu đề và Trang chủ kiểu máy tính: chỉ chờ app nghe lệnh của vỏ
  if (cfg.mobile) { await page.waitForFunction(() => document.documentElement.classList.contains('gl-mobile') && !!document.querySelector('#root')?.firstElementChild); await page.waitForTimeout(500); return page; }
  await page.locator('.titlebar').waitFor();
  await page.locator('.hd-new-btn').first().waitFor();
  return page;
}

/* ---------- Tiện ích ---------- */
const results = [];
function check(cond, msg) { if (!cond) throw new Error(msg); }
const sent = (page, type) => page.evaluate((t) => window.__sent.filter((d) => d.type === t), type);
const mounted = (page, type) => page.evaluate((t) => window.__mounted.filter((d) => d.type === t), type);
/** Tổng số lần gọi window.print() ở mọi khung của trang */
async function printed(page) {
  let n = 0;
  for (const f of page.frames()) n += await f.evaluate(() => window.__printed || 0).catch(() => 0);
  return n;
}
/** Khung ẩn để in tệp PDF bằng hộp thoại của trình duyệt (cách cũ của nút In ở cửa sổ xem) */
const pdfFrames = (page) => page.locator('body > iframe[src^="blob:"]').count();
/** Không có hộp thoại in nào của trình duyệt / hệ thống được gọi */
async function noSystemDialog(page, what) {
  const [n, f] = [await printed(page), await pdfFrames(page)];
  check(n === 0 && f === 0, `${what}: đã gọi hộp thoại in của trình duyệt (print() ${n} lần, khung in PDF ${f})`);
}
const shot = async (page, name) => { if (shots) await page.screenshot({ path: path.join(shots, name + '.png') }); };
const openFile = (page, file) => page.locator('input[type=file][multiple]').first().setInputFiles(file);
const printPage = (page) => page.locator('.backstage .print-page');
/** Trang In của app đang hiện (mục In ở trang Tệp được chọn) */
async function expectPrintPage(page, what) {
  await printPage(page).waitFor({ timeout: 45000 }).catch(() => { throw new Error(`${what}: trang In của app không hiện`); });
  check(await page.locator('.bs-item.on', { hasText: /^\s*In\s*$/ }).count() === 1, `${what}: mục In ở trang Tệp chưa được chọn`);
}
const back = async (page) => { await page.locator('.bs-back').click(); await page.locator('.backstage').waitFor({ state: 'detached' }); };
const waitPrinter = (page) => page.waitForFunction((n) => document.querySelector('.print-left .pcard-txt b')?.textContent === n, PRINTER);
async function pressPrint(page) {
  await page.locator('.print-big:not([disabled])').click();
  await page.waitForTimeout(150);
  await page.locator('.print-big:not([disabled])').waitFor({ timeout: 60000 });
}
async function pick(page, current, option) {
  await page.locator('.print-left .pcard', { hasText: current }).first().click();
  await page.locator('.pcard-menu [role=option]', { hasText: option }).first().click();
}
const frameIn = async (page, sel) => (await page.locator(sel).first().elementHandle({ timeout: 30000 })).contentFrame();
/** Các lần bấm Ctrl+P / Ctrl+Shift+P đã ghi ở một khung (lấy xong thì xoá) */
const keysOf = async (f) => { await new Promise((r) => setTimeout(r, 150)); return f.evaluate(() => window.__keys.splice(0)); };
const allPrevented = (k, n, what) => check(k.length === n && k.every((x) => x.prevented), `${what}: phím in chưa bị chặn, trình duyệt sẽ mở hộp thoại in ${JSON.stringify(k)}`);

/** Chữ và kích thước từng trang của một tệp PDF */
async function pdfPages(buf) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), verbosity: 0 }).promise;
  const out = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const pg = await doc.getPage(i);
    const [x0, y0, x1, y1] = pg.view;
    const tc = await pg.getTextContent();
    out.push({ w: x1 - x0, h: y1 - y0, text: tc.items.map((x) => x.str).join(' ').normalize('NFC').replace(/\s+/g, ' ') });
  }
  return out;
}
const squash = (s) => s.normalize('NFC').replace(/\s+/g, '');

/** Mở tệp Văn bản mẫu bằng trình soạn ONLYOFFICE, trả về khung của trình soạn */
async function openWord(page) {
  await openFile(page, sampleDocx);
  await page.waitForFunction(() => document.querySelector('.oo-wrap')?.getAttribute('data-ready'), null, { timeout: 120000 });
  check(await page.locator('.docwin.oo-doc').count() === 1, 'tệp Văn bản không mở bằng trình soạn ONLYOFFICE');
  const fr = await frameIn(page, '.oo-host iframe');
  await fr.waitForFunction(() => !!(window.DE && window.Asc && window.Asc.editor), null, { timeout: 60000 });
  await fr.locator('#id-toolbar-btn-print').waitFor({ timeout: 30000 });
  await page.waitForTimeout(1000); // thanh công cụ vừa hiện, lõi còn dựng nốt trang đầu
  return fr;
}
/** Tạo bản trình bày mới, trả về khung của trình soạn Trình chiếu */
async function newSlides(page) {
  await page.locator('.hd-new-btn').nth(2).click();
  return slidesFrame(page);
}
async function slidesFrame(page) {
  const fr = await frameIn(page, '.slides-main iframe');
  await fr.waitForFunction(() => !!window.slidesAi && document.querySelectorAll('#frame .obj').length > 0, null, { timeout: 30000 });
  await page.waitForTimeout(300);
  return fr;
}
/** Nội dung (chữ) từng trang chiếu đang xem trước ở trang In; null = trang chưa có nội dung */
const slidePreview = (page) => page.evaluate(() => [...document.querySelectorAll('.print-page gl-slide-page')].map((e) => (e.shadowRoot?.querySelector('.page') ? e.shadowRoot.textContent : null)));
/** Thêm nội dung cho bản trình bày: trang 2 có bảng và ảnh, trang 3 có biểu đồ, hình, chữ xoay, nền chuyển màu; chân trang mọi trang */
const buildDeck = (fr) => fr.evaluate(async (png) => {
  const ai = window.slidesAi;
  ai.addSlide({ layout: 'content', title: 'Doanh thu quý 4', body: 'Tăng 12% so với quý 3\nMở thêm 2 chi nhánh\nDòng thứ ba dài hơn một chút để xuống dòng tự nhiên trong khung chữ của trang chiếu này' });
  ai.addTable({ slide_number: 2, rows: [['Mục', 'Số lượng'], ['Bàn phím', '12'], ['Màn hình', '7']], x: 80, y: 470, w: 520, h: 200 });
  await ai.insertImage({ slide_number: 2, dataUrl: png, x: 950, y: 440, w: 200, h: 200 });
  ai.addSlide({ layout: 'blank', title: 'Biểu đồ và hình' });
  ai.addChart({ slide_number: 3, type: 'column', title: 'Doanh số', categories: ['Q1', 'Q2', 'Q3'], series: [{ name: 'A', values: [3, 5, 4] }, { name: 'B', values: [2, 6, 1] }], x: 60, y: 200, w: 560, h: 420 });
  ai.addChart({ slide_number: 3, type: 'pie', title: 'Tỷ lệ', categories: ['X', 'Y', 'Z'], series: [{ name: 'A', values: [3, 5, 4] }], x: 660, y: 200, w: 280, h: 240 });
  ai.addShape({ slide_number: 3, shape: 'ellipse', x: 1000, y: 230, w: 200, h: 140, color: '#e25822' });
  const tx = ai.addText({ slide_number: 3, text: 'Chữ nghiêng xoay', x: 700, y: 520, w: 420, h: 90, size: 30, color: '#1b4f9c', italic: true, align: 'center' });
  ai.updateItem({ slide_number: 3, item_index: tx, rotation: -8, underline: true });
  ai.setSlideBackground(3, '#f4f9f7', { gradient_to: '#cfe8df', angle: 120 });
  ai.setFooter({ all_slides: true, show_number: true, show_date: false, text: 'GreenLight Office' });
}, RED_PNG);

/**
 * So các trang chiếu ở trang In với chính các trang đó vẽ trong trình soạn (cách lệnh In cũ của trình soạn dựng trang):
 * từng phần tử phải cùng vị trí, kích thước và cùng mọi thuộc tính CSS, trừ những thứ trang in cố ý đổi.
 */
async function compareWithEditor(page, fr) {
  const ref = await fr.evaluate(() => {
    const sp = window.slidePrintPages();
    const stage = document.body.appendChild(document.createElement('div'));
    stage.style.cssText = 'position:fixed;left:0;top:0;width:1280px;height:720px;overflow:hidden;visibility:hidden';
    const out = sp.pages.map((p) => {
      const box = stage.appendChild(document.createElement('div'));
      box.style.cssText = 'position:absolute;left:0;top:0;width:1280px;height:720px';
      box.append(p);
      return window.__measure(p);
    });
    stage.remove();
    return out;
  });
  const got = await page.evaluate(() => {
    const hosts = [...document.querySelectorAll('.print-page gl-slide-page')];
    const stage = document.body.appendChild(document.createElement('div'));
    stage.style.cssText = 'position:fixed;left:0;top:0;width:1280px;height:720px;overflow:hidden;visibility:hidden';
    const out = hosts.map((h) => {
      const box = stage.appendChild(document.createElement('div'));
      box.style.cssText = 'position:absolute;left:0;top:0;width:1280px;height:720px';
      const copy = document.createElement('gl-slide-page');
      copy.setAttribute('job', h.getAttribute('job'));
      copy.setAttribute('n', h.getAttribute('n'));
      box.append(copy);
      const p = copy.shadowRoot?.querySelector('.page');
      return p ? window.__measure(p) : [];
    });
    stage.remove();
    return out;
  });
  // Cố ý khác: nền luôn được in; trang in không nhận chuột; không theo giao diện tối của app; ẩn/hiện là của khung đo
  const ALLOWED = new Set(['print-color-adjust', '-webkit-print-color-adjust', 'cursor', 'pointer-events', 'color-scheme', 'visibility']);
  const bad = [];
  let count = 0;
  check(ref.length === got.length && ref.length > 0, `số trang chiếu: trình soạn ${ref.length}, trang In ${got.length}`);
  ref.forEach((pg, pi) => {
    const c = got[pi];
    if (c.length !== pg.length) { bad.push(`trang ${pi + 1}: ${pg.length} phần tử trong trình soạn, ${c.length} ở trang In`); return; }
    pg.forEach((e, ei) => {
      count++;
      const d = c[ei];
      if (e.tag !== d.tag) bad.push(`trang ${pi + 1} #${ei}: thẻ ${e.tag} thành ${d.tag}`);
      if (e.r.some((v, k) => Math.abs(v - d.r[k]) > 0.25)) bad.push(`trang ${pi + 1} #${ei} ${e.tag}.${e.cls}: vị trí ${e.r.map((v) => v.toFixed(1))} thành ${d.r.map((v) => v.toFixed(1))}`);
      for (const k of Object.keys(e.st)) if (e.st[k] !== d.st[k] && !ALLOWED.has(k) && !k.startsWith('--')) bad.push(`trang ${pi + 1} #${ei} ${e.tag}.${e.cls}: ${k} "${String(e.st[k]).slice(0, 50)}" thành "${String(d.st[k]).slice(0, 50)}"`);
    });
  });
  check(!bad.length, `${bad.length} chỗ khác trình soạn: ${bad.slice(0, 6).join(' ; ')}`);
  return { pages: ref.length, elements: count };
}

/** Giữ lệnh in / xuất PDF vừa tới vỏ app (launch({ hold: true })), in thử trang đang gắn ra PDF như WebView2 sẽ in, rồi cho vỏ app trả lời */
async function captureJob(page, type) {
  await page.waitForFunction((t) => window.__held.some((h) => h.type === t), type, { timeout: 60000 });
  const msg = (await sent(page, type)).at(-1);
  const pdf = await page.pdf({ width: `${msg.width}in`, height: `${msg.height}in`, printBackground: true, preferCSSPageSize: true });
  await page.evaluate((t) => { const i = window.__held.findIndex((h) => h.type === t); window.__held.splice(i, 1)[0].go(); }, type);
  return { msg, pdf, pages: await pdfPages(pdf) };
}

const ONLY = process.env.ONLY || '';
async function test(name, fn, need = true) {
  if (ONLY && !name.includes(ONLY)) return;
  if (!need) { console.log(`- ${name}: bỏ qua (chưa có lõi ONLYOFFICE, chạy node onlyoffice/fetch.mjs --platform ${process.platform === 'win32' ? 'win' : 'linux'})`); return; }
  const t0 = Date.now();
  let page;
  const use = (p) => { page = p; return p; };
  try {
    await fn(use);
    check(!page || page.errors.length === 0, 'lỗi JavaScript trong trang: ' + page.errors.join('; '));
    results.push([true, name]); console.log(`✓ ${name} (${Date.now() - t0} ms)`);
  } catch (e) {
    results.push([false, name]); console.log(`✗ ${name}: ${e.message.split('\n')[0]}`);
    if (page && shots) await page.screenshot({ path: path.join(shots, 'LOI-' + name.replace(/[^\w]+/g, '-').slice(0, 60) + '.png') }).catch(() => {});
  }
  await page?.context().close().catch(() => {});
}

/* ================= PDF và các tệp chỉ xem ================= */
await test('PDF: nút In (thanh Truy nhập Nhanh, thẻ Trang đầu), Ctrl+P, Ctrl+F2 đều mở trang In của app', async (use) => {
  const page = use(await launch());
  await openFile(page, threePdf);
  await page.locator('.pdf-page').first().waitFor();
  const routes = [
    ['nút In trên thanh Truy nhập Nhanh', () => page.locator('.qat-btn[title="In"]').click()],
    ['nút In ở thẻ Trang đầu', () => page.locator('.ribbon-body .big', { hasText: /^In$/ }).click()],
    ['Ctrl+P', () => page.keyboard.press('Control+p')],
    ['Ctrl+F2', () => page.keyboard.press('Control+F2')],
  ];
  for (const [what, go] of routes) {
    await go();
    await expectPrintPage(page, what);
    await page.locator('.print-preview .pdf-page').first().waitFor();
    await noSystemDialog(page, what);
    if (what === routes[0][0]) await shot(page, 'pdf-trang-in');
    await back(page);
  }
  // In từ trang In: tệp đi thẳng tới máy in đã chọn (In mặc định), vẫn không có hộp thoại nào
  await page.keyboard.press('Control+p');
  await expectPrintPage(page, 'Ctrl+P lần hai');
  await waitPrinter(page);
  await pressPrint(page);
  const d = await sent(page, 'direct-pdf-v1');
  check(d.length === 1 && Buffer.from(d[0].data, 'base64').equals(fs.readFileSync(threePdf)), `in từ trang In: direct-pdf-v1 x${d.length}`);
  await noSystemDialog(page, 'in từ trang In');
});

await test('PDF: liên kết "In bằng hộp thoại của hệ thống…" trên trang In vẫn còn và là lối duy nhất mở hộp thoại hệ thống', async (use) => {
  const page = use(await launch());
  await openFile(page, threePdf);
  await page.locator('.pdf-page').first().waitFor();
  await page.locator('.qat-btn[title="In"]').click();
  await expectPrintPage(page, 'nút In');
  await page.locator('.print-preview .pdf-page').first().waitFor();
  await noSystemDialog(page, 'mở trang In');
  await page.getByRole('button', { name: 'In bằng hộp thoại của hệ thống…' }).click();
  await page.waitForFunction(() => document.querySelectorAll('body > iframe[src^="blob:"]').length === 1, null, { timeout: 10000 })
    .catch(() => { throw new Error('bấm liên kết mà không mở hộp thoại in của hệ thống'); });
});

await test('Lệnh In ở menu chuột phải (vỏ app gửi "print-request") mở trang In của tài liệu đang xem; ở Trang chủ thì không làm gì', async (use) => {
  const page = use(await launch());
  await page.evaluate(() => window.__fromShell({ type: 'print-request' }));
  await page.waitForTimeout(400);
  check(await page.locator('.backstage .print-page').count() === 0, 'Trang chủ: không có tài liệu mà vẫn mở trang In');
  await noSystemDialog(page, 'Trang chủ');
  await openFile(page, threePdf);
  await page.locator('.pdf-page').first().waitFor();
  await page.evaluate(() => window.__fromShell({ type: 'print-request' }));
  await expectPrintPage(page, 'lệnh In ở menu chuột phải');
  await noSystemDialog(page, 'lệnh In ở menu chuột phải');
});

await test('Ctrl+P và Ctrl+Shift+P không tới trình duyệt: Trang chủ, cửa sổ xem, trang Tệp, ô nhập', async (use) => {
  const page = use(await launch());
  await page.keyboard.press('Control+p');
  await page.keyboard.press('Control+Shift+p');
  allPrevented(await keysOf(page), 2, 'Trang chủ');
  check(await page.locator('.backstage .print-page').count() === 0, 'Trang chủ: Ctrl+P mở trang In dù không có tài liệu');
  await openFile(page, threePdf);
  await page.locator('.pdf-page').first().waitFor();
  await page.keyboard.press('Control+Shift+p');
  allPrevented(await keysOf(page), 1, 'cửa sổ xem PDF, Ctrl+Shift+P');
  await page.keyboard.press('Control+p');
  allPrevented(await keysOf(page), 1, 'cửa sổ xem PDF, Ctrl+P');
  await expectPrintPage(page, 'Ctrl+P');
  // Đang ở trang In, con trỏ trong ô "Trang:"
  await page.locator('.pcard-pages input').click();
  await page.keyboard.press('Control+p');
  await page.keyboard.press('Control+Shift+p');
  allPrevented(await keysOf(page), 2, 'ô nhập ở trang In');
  await expectPrintPage(page, 'Ctrl+P ở trang In');
  await page.locator('.bs-item', { hasText: 'Tùy chọn' }).click();
  await page.keyboard.press('Control+Shift+p');
  allPrevented(await keysOf(page), 1, 'trang Tùy chọn');
  await noSystemDialog(page, 'các phím in');
});

await test('Ảnh: nút In và Ctrl+P mở trang In của app', async (use) => {
  const page = use(await launch());
  await openFile(page, redPng);
  await page.locator('.qat-btn[title="In"]').waitFor();
  await page.waitForTimeout(500);
  await page.locator('.qat-btn[title="In"]').click();
  await expectPrintPage(page, 'nút In trên thanh Truy nhập Nhanh');
  await noSystemDialog(page, 'nút In');
  await back(page);
  await page.keyboard.press('Control+p');
  await expectPrintPage(page, 'Ctrl+P');
  await noSystemDialog(page, 'Ctrl+P');
});

/* ================= Trình chiếu ================= */
await test('Trình chiếu: nút In (thanh Truy nhập Nhanh), Ctrl+P, Ctrl+F2, mục In của trang Tệp, lệnh In ở menu chuột phải đều mở trang In của app', async (use) => {
  const page = use(await launch());
  const fr = await newSlides(page);
  const inFrame = async (key) => { await fr.locator('#desk').click({ position: { x: 6, y: 6 } }); await page.keyboard.press(key); };
  const routes = [
    ['nút In trên thanh Truy nhập Nhanh', () => page.locator('.qat-btn[title="In"]').click()],
    ['Ctrl+P trong trình soạn', () => inFrame('Control+p')],
    ['Ctrl+F2 trong trình soạn', () => inFrame('Control+F2')],
    ['mục In của trang Tệp', async () => { await fr.locator('#tabs button', { hasText: 'Tệp' }).click(); await page.locator('.bs-item', { hasText: /^\s*In\s*$/ }).click(); }],
    ['lệnh In ở menu chuột phải', () => page.evaluate(() => window.__fromShell({ type: 'print-request' }))],
  ];
  for (const [what, go] of routes) {
    await go();
    await expectPrintPage(page, what);
    await page.locator('.print-page gl-slide-page').first().waitFor();
    const pv = await slidePreview(page);
    check(pv.length === 1 && pv[0]?.includes('Tiêu đề bài'), `${what}: xem trước thiếu trang chiếu ${JSON.stringify(pv).slice(0, 120)}`);
    // Trang chiếu rộng 1280px: trang Tệp không được bị nội dung đẩy rộng hơn cửa sổ, bản xem trước phải co vừa khung ngay
    const wide = await page.evaluate(() => [Math.round(document.querySelector('.backstage').getBoundingClientRect().right), innerWidth]);
    check(wide[0] <= wide[1], `${what}: trang Tệp rộng ${wide[0]}px, tràn khỏi cửa sổ ${wide[1]}px`);
    await page.waitForFunction(() => {
      const box = document.querySelector('.print-preview').getBoundingClientRect(), sl = document.querySelector('.print-page gl-slide-page').getBoundingClientRect();
      return sl.left >= box.left && sl.right <= box.right && sl.width > 300;
    }, null, { timeout: 3000 }).catch(() => { throw new Error(`${what}: bản xem trước trang chiếu không nằm gọn trong khung`); });
    check(await fr.locator('.sl-pp, #sl-print').count() === 0, `${what}: trình soạn vẫn mở cửa sổ xem trước in riêng của nó`);
    await noSystemDialog(page, what);
    if (what === routes[0][0]) await shot(page, 'trinh-chieu-trang-in');
    await back(page);
    check(await page.locator('.slides-main.behind').count() === 0 && await page.locator('.slides-main iframe').isVisible(), `${what}: quay lại mà trình soạn chưa hiện`);
  }
  allPrevented((await keysOf(fr)).filter((k) => !k.shift), 1, 'Ctrl+P trong trình soạn');
  await inFrame('Control+Shift+p');
  allPrevented(await keysOf(fr), 1, 'Ctrl+Shift+P trong trình soạn');
  await noSystemDialog(page, 'Ctrl+Shift+P');
});

await test('Trình chiếu: đang gõ chữ bấm Ctrl+P, chữ vừa gõ có trong bản xem trước; quay lại vẫn sửa tiếp được', async (use) => {
  const page = use(await launch());
  const fr = await newSlides(page);
  const title = fr.locator('#frame .obj', { hasText: 'Tiêu đề bài' }).first();
  await title.dblclick();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('Bao cao thang 12');
  await page.keyboard.press('Control+p');
  await expectPrintPage(page, 'Ctrl+P khi đang gõ');
  await page.locator('.print-page gl-slide-page').first().waitFor();
  const pv = await slidePreview(page);
  check(pv[0]?.includes('Bao cao thang 12'), `xem trước chưa có chữ vừa gõ: ${String(pv[0]).slice(0, 120)}`);
  await noSystemDialog(page, 'Ctrl+P khi đang gõ');
  // Esc quay lại tài liệu (bàn phím không còn kẹt trong khung trình soạn đang bị che)
  await page.keyboard.press('Escape');
  await page.locator('.backstage').waitFor({ state: 'detached' });
  check((await fr.evaluate(() => window.slidesAi.getSummary().slides[0].items.filter((i) => i.type === 'text').map((i) => i.value).join('|'))).includes('Bao cao thang 12'), 'quay lại thì mất chữ vừa gõ');
  await fr.evaluate(() => window.slidesAi.addText({ slide_number: 1, text: 'Them sau khi in', x: 80, y: 600, w: 600, h: 60 }));
  check(await fr.locator('#frame .obj', { hasText: 'Them sau khi in' }).count() === 1, 'quay lại thì trình soạn không vẽ tiếp được');
});

await test('Trình chiếu: trang In bỏ trang ẩn, in đủ trang ra giấy A4 ngang, bản in là chữ thật và có ảnh; Xuất PDF giữ khổ 16:9', async (use) => {
  const page = use(await launch({ hold: true }));
  const fr = await newSlides(page);
  await buildDeck(fr);
  // Thêm trang thứ tư rồi ẩn đi: không được in
  await fr.evaluate(() => { window.slidesAi.addSlide({ layout: 'blank', title: 'Trang ẩn không in', after_slide: 3 }); window.slidesAi.goToSlide(4); });
  await fr.locator('#tabs button', { hasText: 'Trình chiếu' }).click();
  await fr.locator('#tools button', { hasText: 'Ẩn trang' }).click();
  check(await fr.evaluate(() => window.slidesAi.getSummary().slides.map((s) => s.hidden).join()) === 'false,false,false,true', 'chưa ẩn được trang 4');
  await page.locator('.qat-btn[title="In"]').click();
  await expectPrintPage(page, 'nút In');
  await page.locator('.print-page gl-slide-page').first().waitFor();
  const pv = await slidePreview(page);
  check(pv.length === 3 && pv.every(Boolean), `xem trước phải có 3 trang, đang có ${pv.length}`);
  check(pv[1].includes('Doanh thu quý 4') && pv[1].includes('Bàn phím') && pv[2].includes('Chữ nghiêng xoay') && !pv.join().includes('Trang ẩn'), 'nội dung xem trước sai');
  check(await page.locator('.print-left', { hasText: '3 trang' }).count() === 1, 'trang In không ghi "3 trang"');
  // Trang đang mở trong trình soạn là trang ẩn: không có mục "In Trang Hiện tại"
  await page.locator('.print-left .pcard', { hasText: 'In Tất cả Trang' }).first().click();
  check(await page.locator('.pcard-menu [role=option]', { hasText: 'In Trang Hiện tại' }).count() === 0, 'trang đang mở là trang ẩn mà vẫn có mục In Trang Hiện tại');
  await page.locator('.pcard-menu [role=option]', { hasText: 'In Tất cả Trang' }).first().click();
  await waitPrinter(page);
  await shot(page, 'trinh-chieu-trang-in-3-trang');
  // In: máy in không có khổ 16:9 nên trang được đặt vừa giấy A4 ngang
  await page.locator('.print-big:not([disabled])').click();
  const job = await captureJob(page, 'print-pages');
  await page.locator('.print-big:not([disabled])').waitFor({ timeout: 60000 });
  check((await sent(page, 'print-pages')).length === 1, 'lệnh in phải gửi đúng một lần');
  check(Math.abs(job.msg.width - 11.69) < 0.03 && Math.abs(job.msg.height - 8.27) < 0.03, `khổ giấy gửi máy in ${job.msg.width} x ${job.msg.height} inch, phải là A4 ngang`);
  check(Buffer.from(job.msg.name64, 'base64').toString() === PRINTER && job.msg.copies === 1, 'sai máy in hoặc số bản');
  const m = (await mounted(page, 'print-pages'))[0];
  check(m.pages === 3 && m.slides === 3 && m.filled === 3, `lúc in: ${m.pages} trang, ${m.filled}/${m.slides} trang chiếu có nội dung`);
  check(m.imgs.length >= 1 && m.imgs.every(Boolean), `lúc in còn ảnh chưa nạp xong: ${JSON.stringify(m.imgs)}`);
  if (shots) fs.writeFileSync(path.join(shots, 'trinh-chieu-ban-in-A4.pdf'), job.pdf);
  check(job.pages.length === 3, `bản in có ${job.pages.length} trang, phải là 3`);
  check(job.pages.every((p) => Math.abs(p.w - 841.9) < 1.5 && Math.abs(p.h - 595.3) < 1.5), `trang in không phải A4 ngang: ${job.pages.map((p) => `${p.w.toFixed(0)}x${p.h.toFixed(0)}`)}`);
  check(squash(job.pages[1].text).includes(squash('Doanh thu quý 4')) && job.pages[1].text.includes('12') && squash(job.pages[2].text).includes('Q1'), `bản in thiếu chữ (chữ phải là chữ thật, không phải ảnh chụp): ${JSON.stringify(job.pages.map((p) => p.text.slice(0, 60)))}`);
  check(job.pages.every((p) => squash(p.text).includes('GreenLightOffice')), 'bản in thiếu chân trang');
  check(!job.pages.map((p) => p.text).join().includes('Trang ẩn'), 'trang ẩn bị in ra');
  await noSystemDialog(page, 'in từ trang In');
  // Xuất PDF: giữ khổ trang chiếu 16:9 (33,87 x 19,05 cm)
  const dl = page.waitForEvent('download', { timeout: 60000 });
  await page.locator('.print-left button', { hasText: 'Xuất PDF' }).click();
  const exp = await captureJob(page, 'print-pdf');
  await dl;
  check(Math.abs(exp.msg.width - 13.333) < 0.01 && Math.abs(exp.msg.height - 7.5) < 0.01, `khổ xuất PDF ${exp.msg.width} x ${exp.msg.height} inch`);
  if (shots) fs.writeFileSync(path.join(shots, 'trinh-chieu-xuat-pdf.pdf'), exp.pdf);
  check(exp.pages.length === 3 && exp.pages.every((p) => Math.abs(p.w - 960) < 1.5 && Math.abs(p.h - 540) < 1.5), `xuất PDF: ${exp.pages.length} trang ${exp.pages.map((p) => `${p.w.toFixed(0)}x${p.h.toFixed(0)}`)}`);
  check(await page.locator('#gl-print').count() === 0, 'in xong mà vùng in chưa được gỡ');
  await noSystemDialog(page, 'xuất PDF');
  // Mục Xuất PDF của menu Tệp: cũng 3 trang 16:9 có chữ thật, xong thì quay lại bài đang sửa
  const dl2 = page.waitForEvent('download', { timeout: 60000 });
  await page.locator('.bs-item', { hasText: 'Xuất PDF' }).click();
  const menu = await captureJob(page, 'print-pdf');
  check((await dl2).suggestedFilename().endsWith('.pdf'), 'menu Tệp > Xuất PDF không ra tệp .pdf');
  check(menu.pages.length === 3 && menu.pages.every((p, i) => p.text === exp.pages[i].text && Math.abs(p.w - 960) < 1.5), 'Xuất PDF từ menu Tệp khác Xuất PDF ở trang In');
  await page.locator('.backstage').waitFor({ state: 'detached' });
  await noSystemDialog(page, 'xuất PDF từ menu Tệp');
});

await test('Trình chiếu: "In Trang Hiện tại" và "Trang: 1,3" in đúng trang', async (use) => {
  const page = use(await launch());
  const fr = await newSlides(page);
  await buildDeck(fr);
  await fr.evaluate(() => window.slidesAi.goToSlide(2));
  await page.locator('.qat-btn[title="In"]').click();
  await expectPrintPage(page, 'nút In');
  await page.locator('.print-page gl-slide-page').first().waitFor();
  await waitPrinter(page);
  await pick(page, 'In Tất cả Trang', 'In Trang Hiện tại');
  await page.waitForFunction(() => document.querySelectorAll('.print-page gl-slide-page').length === 1);
  let pv = await slidePreview(page);
  check(pv.length === 1 && pv[0].includes('Doanh thu quý 4'), `In Trang Hiện tại phải là trang 2: ${String(pv[0]).slice(0, 80)}`);
  await pressPrint(page);
  let m = (await mounted(page, 'print-pages')).at(-1);
  check(m.slides === 1 && m.filled === 1 && m.text.includes('Doanh thu quý 4'), `in trang hiện tại: ${m.filled}/${m.slides} trang`);
  await page.locator('.pcard-pages input').fill('1,3');
  await page.waitForFunction(() => document.querySelectorAll('.print-page gl-slide-page').length === 2);
  pv = await slidePreview(page);
  check(pv[0].includes('Tiêu đề bài') && pv[1].includes('Biểu đồ và hình'), 'Trang 1,3: xem trước sai trang');
  await pressPrint(page);
  m = (await mounted(page, 'print-pages')).at(-1);
  check(m.slides === 2 && m.filled === 2 && !m.text.includes('Doanh thu quý 4'), `in trang 1,3: ${m.filled}/${m.slides} trang`);
  await noSystemDialog(page, 'in theo trang');
});

await test('Trình chiếu: trang in trùng khớp trình soạn từng đối tượng (bảng, biểu đồ, ảnh, hình, chữ xoay), giao diện sáng', async (use) => {
  const page = use(await launch());
  const fr = await newSlides(page);
  await buildDeck(fr);
  await page.locator('.qat-btn[title="In"]').click();
  await expectPrintPage(page, 'nút In');
  await page.locator('.print-page gl-slide-page').first().waitFor();
  const r = await compareWithEditor(page, fr);
  check(r.pages === 3 && r.elements > 60, `so được ${r.elements} phần tử trên ${r.pages} trang`);
});

await test('Trình chiếu: tệp .pptx mở vào trình soạn, trang in trùng khớp trình soạn, giao diện tối của app không lọt vào trang in', async (use) => {
  const page = use(await launch({ theme: 'dark' }));
  await openFile(page, richPptx);
  const fr = await slidesFrame(page);
  await page.locator('.qat-btn[title="In"]').click();
  await expectPrintPage(page, 'nút In');
  await page.locator('.print-page gl-slide-page').first().waitFor();
  const pv = await slidePreview(page);
  check(pv.length === 2 && pv[0].includes('Kế hoạch quý 1') && pv[1].includes('Chữ xoay và căn giữa'), `xem trước: ${JSON.stringify(pv).slice(0, 160)}`);
  const r = await compareWithEditor(page, fr);
  check(r.pages === 2 && r.elements > 15, `so được ${r.elements} phần tử trên ${r.pages} trang`);
  await shot(page, 'trinh-chieu-trang-in-giao-dien-toi');
});

await test('Trình chiếu: mở trang In, sang trang khác của Tệp rồi quay lại vẫn giữ nguyên bài đang sửa (khung trình soạn không bị nạp lại)', async (use) => {
  const page = use(await launch());
  const fr = await newSlides(page);
  await buildDeck(fr);
  await fr.evaluate(() => { window.__mark = 'con-nguyen'; });
  const before = await fr.evaluate(() => JSON.stringify(window.slidesAi.getSummary()));
  await page.locator('.qat-btn[title="In"]').click();
  await expectPrintPage(page, 'nút In');
  // F5 lúc đang ở trang Tệp không được bắt đầu trình chiếu phía sau
  await page.keyboard.press('F5');
  await page.waitForTimeout(300);
  check(await fr.evaluate(() => document.getElementById('show').hidden), 'F5 ở trang Tệp vẫn bắt đầu trình chiếu');
  for (const name of ['Thông tin', 'Tùy chọn', 'In']) { await page.locator('.bs-item', { hasText: new RegExp(`^\\s*${name}\\s*$`) }).click(); await page.waitForTimeout(200); }
  await page.locator('.print-page gl-slide-page').first().waitFor();
  check((await slidePreview(page)).filter(Boolean).length === 3, 'mở lại mục In ở trang Tệp thì xem trước trống');
  await back(page);
  const frames = page.frames().filter((f) => f.url().includes('/slides/'));
  check(frames.length === 1 && await frames[0].evaluate(() => window.__mark) === 'con-nguyen', 'khung trình soạn đã bị nạp lại');
  check(await fr.evaluate(() => JSON.stringify(window.slidesAi.getSummary())) === before, 'bài trình chiếu đã đổi sau khi mở trang In');
  // Trình soạn vẫn đúng kích thước sau khi hiện lại
  const box = await fr.locator('#frame').boundingBox();
  check(box && box.width > 400 && box.height > 200, `trình soạn hiện lại sai kích thước ${JSON.stringify(box)}`);
  await noSystemDialog(page, 'mở và đóng trang Tệp');
});

// Bản 1.4.44: trang Tùy chọn thay hẳn chỗ khung trình soạn, quay lại thì khung nạp lại tệp gốc và mất phần đang sửa chưa lưu
await test('Trình chiếu: mở Tùy chọn từ khung Trợ lý AI rồi quay lại, phần đang sửa chưa lưu còn nguyên', async (use) => {
  const page = use(await launch());
  const fr = await newSlides(page);
  await fr.locator('#frame .obj', { hasText: 'Tiêu đề bài' }).first().dblclick();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('Bai dang sua do');
  await fr.locator('#desk').click({ position: { x: 6, y: 6 } });
  await fr.evaluate(() => { window.__same = true; });
  await fr.locator('#aiBtn').click();
  await page.locator('.ai-head button', { hasText: '⚙' }).first().click();
  await page.locator('.backstage').waitFor();
  check(await page.locator('.backstage .print-page').count() === 0 && await page.locator('.bs-item.on').count() === 1, 'nút cài đặt của khung AI không mở trang Tùy chọn');
  await back(page);
  const now = await slidesFrame(page);
  check(await now.evaluate(() => window.__same === true), 'khung trình soạn bị nạp lại khi quay lại từ trang Tùy chọn');
  const texts = await now.evaluate(() => window.slidesAi.getSummary().slides[0].items.filter((i) => i.type === 'text').map((i) => i.value).join('|'));
  check(texts.includes('Bai dang sua do'), `mất phần đang sửa chưa lưu: ${texts.slice(0, 120)}`);
  check(await page.locator('.ai-head').count() === 1, 'khung Trợ lý AI không còn mở sau khi quay lại');
});

await test('App di động (máy tính bảng): Trình chiếu giữ nguyên cách cũ, không mở trang Tệp của bản máy tính', async (use) => {
  const page = use(await launch({ mobile: true }));
  await page.evaluate(() => window.__fromShell({ type: 'mobile-new', kind: 'slides' }));
  const fr = await slidesFrame(page);
  // Lệnh In của trình soạn (nút In ở thẻ Tệp gọi đúng hàm này) và Ctrl+P từ bàn phím rời
  for (const [what, go] of [
    ['lệnh In của trình soạn', () => fr.evaluate(() => window.printSlides())],
    ['Ctrl+P trong trình soạn', async () => { await fr.locator('#desk').click({ position: { x: 6, y: 6 } }); await page.keyboard.press('Control+p'); }],
  ]) {
    await go();
    await fr.locator('.sl-pp').waitFor({ timeout: 5000 }).catch(() => { throw new Error(`${what}: trình soạn không mở khung xem trước in của nó như bản 1.4.44`); });
    check(await page.locator('.backstage').count() === 0, `${what}: app di động lại mở trang Tệp của bản máy tính`);
    await fr.locator('.sl-pp-bar button', { hasText: 'Đóng' }).click();
    await fr.locator('.sl-pp').waitFor({ state: 'detached' });
  }
});

await test('Xem .pptx có bảng (chỉ xem): nút In, Ctrl+P trong khung xem mở trang In của app', async (use) => {
  const page = use(await launch({ oo: false }));
  await openFile(page, tablePptx);
  await page.locator('.pptx-host').waitFor();
  const fr = await frameIn(page, '.pptx-host');
  await fr.locator('.view-slide').first().waitFor();
  const routes = [
    ['nút In trên thanh Truy nhập Nhanh', () => page.locator('.qat-btn[title="In"]').click()],
    ['nút In ở thẻ Trang đầu', () => page.locator('.ribbon-body .big', { hasText: /^In$/ }).click()],
    ['Ctrl+P trong khung xem', async () => { const f = await frameIn(page, '.pptx-host'); await f.locator('.view-slide').first().click(); await page.keyboard.press('Control+p'); }],
  ];
  for (const [what, go] of routes) {
    await go();
    await expectPrintPage(page, what);
    await page.locator('.print-preview .pdf-page').first().waitFor();
    await noSystemDialog(page, what);
    await back(page);
    const again = await frameIn(page, '.pptx-host');
    await again.locator('.view-slide').first().waitFor();
    check(await again.locator('.sl-pp, #sl-print').count() === 0, `${what}: khung xem mở cửa sổ xem trước in của trình soạn`);
  }
});

/* ================= Bảng tính ================= */
await test('Bảng tính: nút In và Ctrl+P mở trang In của app', async (use) => {
  const page = use(await launch());
  await page.locator('.hd-new-btn').nth(1).click();
  await page.locator('.docwin.kind-sheets').waitFor();
  await page.locator('.qat-btn[title="In"]').waitFor();
  await page.waitForTimeout(2500);
  await page.locator('.qat-btn[title="In"]').click();
  await expectPrintPage(page, 'nút In trên thanh Truy nhập Nhanh');
  await noSystemDialog(page, 'nút In');
  await back(page);
  await page.keyboard.press('Control+p');
  await expectPrintPage(page, 'Ctrl+P');
  await noSystemDialog(page, 'Ctrl+P');
});

/* ================= Văn bản, trình soạn cũ (máy không có lõi ONLYOFFICE) ================= */
await test('Văn bản (trình soạn cũ): nút In ở cửa sổ Xem trước khi in (Ctrl+F2) mở trang In của app, không in thẳng', async (use) => {
  const page = use(await launch({ oo: false }));
  await page.locator('.hd-new-btn').first().click();
  await page.locator('.docwin.kind-writer').waitFor();
  await page.waitForTimeout(1500);
  await page.keyboard.press('Control+F2');
  await page.locator('.preview-overlay').waitFor();
  await page.locator('.preview-bar button', { hasText: /^In$/ }).click();
  await expectPrintPage(page, 'nút In ở cửa sổ Xem trước khi in');
  check(await page.locator('.preview-overlay').count() === 0, 'cửa sổ xem trước chưa đóng');
  check((await sent(page, 'print-pages')).length === 0, 'bấm In ở cửa sổ xem trước đã in thẳng ra máy in, chưa qua trang In');
  await noSystemDialog(page, 'nút In ở cửa sổ Xem trước khi in');
  await back(page);
  await page.locator('.qat-btn[title="In"]').click();
  await expectPrintPage(page, 'nút In trên thanh Truy nhập Nhanh');
});

await test('Văn bản (trình soạn cũ): Tệp > Xuất PDF ra đủ trang, đủ chữ dù trang soạn đang bị che', async (use) => {
  const page = use(await launch({ oo: false, hold: true }));
  await page.locator('.hd-new-btn').first().click();
  await page.locator('.docwin.kind-writer .tiptap').click();
  await page.keyboard.insertText('Dòng đầu của văn bản');
  for (let i = 0; i < 60; i++) await page.keyboard.press('Enter');
  await page.keyboard.insertText('Dòng cuối ở trang sau');
  await page.locator('.docwin .file-tab').click();
  const dl = page.waitForEvent('download', { timeout: 60000 });
  await page.locator('.bs-item', { hasText: 'Xuất PDF' }).click();
  const job = await captureJob(page, 'print-pdf');
  check((await dl).suggestedFilename().endsWith('.pdf'), 'không ra tệp .pdf');
  check(job.pages.length >= 2 && squash(job.pages[0].text).includes(squash('Dòng đầu')) && squash(job.pages.at(-1).text).includes(squash('Dòng cuối')), `PDF sai: ${JSON.stringify(job.pages.map((p) => p.text.slice(0, 40)))}`);
  await page.locator('.backstage').waitFor({ state: 'detached' });
  await noSystemDialog(page, 'xuất PDF');
});

/* ================= Văn bản, trình soạn ONLYOFFICE ================= */
await test('Văn bản: nút In trên thanh công cụ của trình soạn mở trang In của app, in đúng nội dung', async (use) => {
  const page = use(await launch());
  const fr = await openWord(page);
  await fr.locator('#id-toolbar-btn-print').click();
  await expectPrintPage(page, 'nút In của trình soạn');
  await page.locator('.print-preview .pdf-page').first().waitFor({ timeout: 60000 });
  await noSystemDialog(page, 'nút In của trình soạn');
  check(await fr.evaluate(() => document.getElementById('id-print-frame')?.getAttribute('src') ?? null) === null, 'trình soạn vẫn nạp tệp in vào khung ẩn để gọi hộp thoại in');
  await shot(page, 'van-ban-trang-in');
  await waitPrinter(page);
  await pressPrint(page);
  const d = await sent(page, 'direct-pdf-v1');
  check(d.length === 1 && Buffer.from(d[0].doc64, 'base64').toString() === 'sample.docx', `in từ trang In: direct-pdf-v1 x${d.length}`);
  const pages = await pdfPages(Buffer.from(d[0].data, 'base64'));
  check(pages.length === 1 && squash(pages[0].text).includes('GreenLightOffice') && squash(pages[0].text).includes(squash('Bàn phím')), `tệp gửi máy in sai nội dung: ${pages.map((p) => p.text.slice(0, 80))}`);
  await back(page);
  check(await page.locator('.docwin.oo-doc').isVisible(), 'quay lại mà trình soạn chưa hiện');
  // Lần hai vẫn chạy (mỗi lần trình soạn dựng một tệp PDF mới)
  await fr.locator('#id-toolbar-btn-print').click();
  await expectPrintPage(page, 'nút In của trình soạn, lần hai');
  await page.locator('.print-preview .pdf-page').first().waitFor({ timeout: 60000 });
  await noSystemDialog(page, 'nút In của trình soạn, lần hai');
}, HAS_OO);

await test('Văn bản: thanh thẻ không có logo ONLYOFFICE, phần ghi nhận ONLYOFFICE vẫn có trong Thông tin ứng dụng', async (use) => {
  const page = use(await launch());
  const fr = await openWord(page);
  await shot(page, 'van-ban-khong-logo');
  const seen = await fr.evaluate(() => [...document.querySelectorAll('#header-logo, .logo')].filter((e) => e.getClientRects().length).map((e) => e.outerHTML.slice(0, 80)));
  check(await fr.locator('#header-logo').count() > 0, 'trình soạn không còn phần tử #header-logo: xem lại cách ẩn logo trong gl/shim.js');
  check(seen.length === 0, 'logo vẫn hiện: ' + seen.join(' | '));
  // Giấy phép của ONLYOFFICE đòi giao diện nêu nguồn gốc, bản đã sửa đổi và chỗ xem giấy phép
  await page.keyboard.press('Alt+f');
  await page.locator('.backstage').getByText('Tùy chọn', { exact: true }).first().click();
  const box = page.locator('.about-oo');
  await box.waitFor({ timeout: 10000 });
  await box.scrollIntoViewIfNeeded();
  const text = await box.textContent();
  for (const s of ['Ascensio System SIA', 'ONLYOFFICE is a trademark of Ascensio System SIA.', 'GNU AGPL v3']) check(text.includes(s), `khung ghi nhận ONLYOFFICE thiếu "${s}"`);
  check(await page.locator('.about-links a', { hasText: 'Giấy phép mã nguồn mở' }).count() === 1, 'thiếu liên kết xem giấy phép');
  await shot(page, 'thong-tin-onlyoffice');
}, HAS_OO);

await test('Văn bản: "In phần được chọn" ở menu chuột phải mở trang In của app, chỉ có phần đã chọn', async (use) => {
  const page = use(await launch());
  const fr = await openWord(page);
  const box = await page.locator('.oo-host iframe').boundingBox();
  // Bấm ba lần vào dòng tiêu đề để chọn cả đoạn, rồi chuột phải lên vùng chọn
  const at = [box.x + 560, box.y + 265];
  await page.mouse.click(...at, { clickCount: 3 });
  await page.waitForTimeout(300);
  await page.mouse.click(...at, { button: 'right' });
  const item = fr.locator('.dropdown-menu li a', { hasText: /^\s*(In phần được chọn|Print Selection)\s*$/ }).first();
  await item.waitFor({ timeout: 10000 });
  await item.click();
  await expectPrintPage(page, 'In phần được chọn');
  await page.locator('.print-preview .pdf-page').first().waitFor({ timeout: 60000 });
  await noSystemDialog(page, 'In phần được chọn');
  await waitPrinter(page);
  await pressPrint(page);
  const d = await sent(page, 'direct-pdf-v1');
  check(d.length === 1, `direct-pdf-v1 x${d.length}`);
  const text = squash((await pdfPages(Buffer.from(d[0].data, 'base64'))).map((p) => p.text).join(' '));
  check(text.includes(squash('tài liệu thử')) && !text.includes(squash('Bàn phím')), `tệp in phải chỉ có dòng tiêu đề đã chọn: ${text.slice(0, 120)}`);
  // Sau đó in cả tài liệu bằng nút In của app: không được dùng lại tệp "phần được chọn"
  await back(page);
  await page.locator('.qat-btn[title="In"]').click();
  await expectPrintPage(page, 'nút In trên thanh Truy nhập Nhanh');
  await page.locator('.print-preview .pdf-page').first().waitFor({ timeout: 60000 });
  await waitPrinter(page);
  await pressPrint(page);
  const all = await sent(page, 'direct-pdf-v1');
  const full = squash((await pdfPages(Buffer.from(all.at(-1).data, 'base64'))).map((p) => p.text).join(' '));
  check(all.length === 2 && full.includes(squash('Bàn phím')), 'in cả tài liệu sau khi in phần được chọn: thiếu nội dung');
}, HAS_OO);

await test('Văn bản: Ctrl+P trong khung soạn mở trang In của app; Ctrl+P, Ctrl+Shift+P không tới trình duyệt; lệnh In ở menu chuột phải', async (use) => {
  const page = use(await launch());
  const fr = await openWord(page);
  const box = await page.locator('.oo-host iframe').boundingBox();
  await page.mouse.click(box.x + 560, box.y + 420);
  await page.keyboard.press('Control+Shift+p');
  allPrevented(await keysOf(fr), 1, 'Ctrl+Shift+P trong khung soạn');
  check(await page.locator('.backstage').count() === 0, 'Ctrl+Shift+P không được mở trang Tệp');
  await page.keyboard.press('Control+p');
  await expectPrintPage(page, 'Ctrl+P trong khung soạn');
  allPrevented(await keysOf(fr), 1, 'Ctrl+P trong khung soạn');
  await page.locator('.print-preview .pdf-page').first().waitFor({ timeout: 60000 });
  await noSystemDialog(page, 'Ctrl+P trong khung soạn');
  await page.keyboard.press('Escape');
  await page.locator('.backstage').waitFor({ state: 'detached' });
  await page.evaluate(() => window.__fromShell({ type: 'print-request' }));
  await expectPrintPage(page, 'lệnh In ở menu chuột phải');
  await page.locator('.print-preview .pdf-page').first().waitFor({ timeout: 60000 });
  await noSystemDialog(page, 'lệnh In ở menu chuột phải');
}, HAS_OO);

await browser.close();
web.close();
fs.rmSync(tmp, { recursive: true, force: true });
const failed = results.filter(([ok]) => !ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
