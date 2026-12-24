// Kiểm thử: ngôn ngữ của trình soạn Trình chiếu. Giao diện tiếng Anh không còn chữ tiếng Việt nào ở các thẻ, menu, bảng chọn, hộp nhập và
// màn hình chiếu; giao diện tiếng Việt giữ nguyên; nút ở hai ngôn ngữ có cùng số lượng và biểu tượng.
//
// Chạy: cd app && npm run build && node test/slides-lang.mjs [thư mục lưu ảnh chụp]
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const app = path.resolve(import.meta.dirname, '..'), dist = path.join(app, 'dist'), src = path.join(app, 'slides');
const pw = (() => { try { return require('playwright'); } catch { return require('/opt/node-tools/node_modules/playwright'); } })();
const out = process.argv[2];
if (out) fs.mkdirSync(out, { recursive: true });
const VN = /[ăâđêôơưáàảãạắằẳẵặấầẩẫậéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]|(?<![\p{L}])(Trang|Xoay|Xem|Cao|Cam|Thanh|Hai|Khi|Bay)(?![\p{L}])/iu; // cả vài từ không dấu hay dùng
let bad = 0;
const test = async (name, fn) => { try { const r = await fn(); console.log('ĐẠT  ', name, r ?? ''); } catch (e) { bad++; console.log('HỎNG ', name, '-', e.message); } };

// 1. Mã nguồn: câu nào đưa cho say() hoặc làm nhãn nút cũng có bản dịch, cùng các chỗ {x}
const { EN } = await import(path.join(src, 'en.js'));
await test('mọi câu trong mã có bản tiếng Anh', () => {
  const missing = new Set(), seen = new Set();
  for (const f of fs.readdirSync(src).filter((x) => x.endsWith('.js') && x !== 'en.js' && x !== 'lang.js')) {
    const code = fs.readFileSync(path.join(src, f), 'utf8');
    for (const [, s] of code.matchAll(/\bsay\('((?:[^'\\]|\\.)*)'/g)) seen.add(s.replace(/\\n/g, '\n').replace(/\\'/g, "'"));
    for (const [, s] of code.matchAll(/\b(?:btn|button|iconButton)\('((?:[^'\\]|\\.)*)'/g)) if (VN.test(s)) seen.add(s.replace(/^(＋ |▷ |▭ |◯ |T |▲ |▼ )/, ''));
  }
  for (const s of seen) if (!Object.hasOwn(EN, s)) missing.add(s);
  assert.deepEqual([...missing], []);
  return `${seen.size} câu`;
});
await test('bản dịch không sót tiếng Việt, giữ đủ chỗ {x}', () => {
  const marks = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  for (const [k, v] of Object.entries(EN)) { assert.ok(!VN.test(v), v); assert.equal(marks(v), marks(k), k); }
});

// 2. Chạy thật
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const web = createServer((req, res) => {
  const f = path.join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => web.listen(0, '127.0.0.1', r));
const base = `http://localhost:${web.address().port}/slides/index.html`;
const browser = await pw.chromium.launch({ args: ['--no-sandbox'] });
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR4nGP4z8DwH4QZYAwAR8oH+Rq28akAAAAASUVORK5CYII=';

/** Đi qua mọi thẻ, menu, bảng chọn. Trả về chữ nhìn thấy, chữ gợi ý và số biểu tượng của từng nơi */
async function crawl(query, saved) {
  const ctx = await browser.newContext({ viewport: { width: 1700, height: 900 } });
  if (saved) await ctx.addInitScript((v) => localStorage.setItem('gl.lang', v), saved);
  const page = await ctx.newPage(), errors = [], places = {};
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => { (places['hộp thoại'] ??= { texts: [], icons: 0 }).texts.push(d.message()); void d.dismiss(); });
  await page.goto(base + query);
  const note = async (name) => {
    places[name] = await page.evaluate(() => {
      const texts = [], root = document.body, walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n; (n = walk.nextNode()); ) if (n.data.trim() && !n.parentElement.closest('script,style')) texts.push(n.data.trim());
      for (const n of root.querySelectorAll('*')) for (const a of ['title', 'placeholder', 'aria-label']) if (n.getAttribute(a)) texts.push(n.getAttribute(a));
      for (const n of root.querySelectorAll('input:not([type=file]),textarea')) if (n.value) texts.push(n.value);
      return { texts, icons: root.querySelectorAll('#tools svg, #top-actions svg, .sl-mini svg').length };
    });
    if (out) await page.screenshot({ path: path.join(out, `${query.includes('vi') ? 'vi' : 'en'}-${name.replace(/[^\p{L}\d]+/gu, '-')}.png`) });
  };
  const tab = async (i) => { await page.locator('#tabs button').nth(i).click(); };
  const esc = async () => { await page.mouse.click(5, 895); await page.evaluate(() => document.querySelectorAll('.sl-pop,.sl-ctx').forEach((n) => n.remove())); };
  /** Mở lần lượt mọi nút có bảng chọn trên thanh công cụ */
  const popovers = async (name) => {
    const n = await page.locator('#tools button').count();
    for (let i = 0; i < n; i++) {
      const b = page.locator('#tools button').nth(i);
      if (!await b.isVisible().catch(() => false) || await b.isDisabled()) continue;
      if (!await b.evaluate((x) => /▾$/.test(x.textContent.trim()) || x.dataset.menu || ['Biểu đồ', 'Bảng', 'Chữ nghệ thuật', 'Ký hiệu', 'Liên kết', 'Chân trang', 'Chủ đề', 'Nền chuyển màu', 'Hình dạng', 'Chart', 'Table', 'WordArt', 'Symbol', 'Link', 'Footer', 'Themes', 'Gradient Background', 'Shapes'].includes(x.textContent.trim()))) continue;
      await b.click();
      if (await page.locator('.sl-pop').count()) await note(`${name} > nút ${i}`);
      await esc();
    }
  };
  await note('mở lên');
  for (let i = 0; i < 9; i++) { await tab(i); await note('thẻ ' + i); }
  for (const i of [2, 3, 8]) { await tab(i); await popovers('thẻ ' + i); }
  // Tạo bài mới có hỏi lại
  await tab(0); await page.locator('#tools button').first().click();
  // Từng loại đối tượng: thẻ Trang đầu, Định dạng, bảng chọn, menu chuột phải
  await page.evaluate((png) => {
    slidesAi.addSlide({ layout: 'blank' });
    const n = slidesAi.rawItems(2) ? 2 : 1;
    slidesAi.addShape({ slide_number: n, shape: 'rect', x: 100, y: 100, w: 200, h: 120, text: 'abc' });
    slidesAi.insertImage({ slide_number: n, dataUrl: png, x: 400, y: 100, w: 200, h: 150 });
    slidesAi.addShape({ slide_number: n, shape: 'arrow', x: 700, y: 100, w: 200, h: 60 });
  }, PNG);
  const at = async (x, y) => { const f = await page.locator('#frame').boundingBox(); return [f.x + (x * f.width) / 1280, f.y + (y * f.height) / 720]; };
  await tab(2);
  for (const [kind, x, y] of [['hình', 200, 160], ['ảnh', 500, 175], ['mũi tên', 800, 110]]) {
    await page.mouse.click(...await at(x, y));
    await note(kind + ' > thanh nút nhanh');
    await tab(1); await note(kind + ' > Trang đầu'); await popovers(kind + ' > Trang đầu');
    await tab(5); await note(kind + ' > Hoạt ảnh');
    await page.locator('#tools button').nth(3).click(); await note(kind + ' > có hoạt ảnh');
    await tab(9); await note(kind + ' > Định dạng'); await popovers(kind + ' > Định dạng');
    await page.mouse.click(...await at(x, y), { button: 'right' }); await note(kind + ' > chuột phải'); await esc();
  }
  await page.mouse.click(...await at(1100, 600), { button: 'right' }); await note('trang > chuột phải'); await esc();
  await page.locator('#list .thumb, #list > *').last().click({ button: 'right' }); await note('danh sách trang > chuột phải'); await esc();
  // Biểu đồ và bảng vừa chèn (chữ mẫu cũng theo ngôn ngữ)
  await tab(2);
  await page.evaluate(() => { const b = [...document.querySelectorAll('#tools button')].find((x) => ['Biểu đồ', 'Chart'].includes(x.textContent.trim())); b.click(); });
  await page.locator('.sl-pop .sl-pop-btn.on, .sl-pop button').last().click(); await note('biểu đồ đã chèn');
  await tab(1); await note('biểu đồ > Trang đầu');
  // Trình chiếu
  await tab(6);
  await page.evaluate(() => { Element.prototype.requestFullscreen = async () => {}; });
  await page.locator('#tools button').first().click(); await note('đang chiếu');
  await page.keyboard.press('Control+l'); await note('laser');
  await page.mouse.click(600, 300, { button: 'right' }); await note('chiếu > chuột phải');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  if (await page.locator('#show').isVisible()) await page.locator('#exit').click();
  await page.locator('#tools button').nth(2).click(); await note('diễn giả');
  await page.locator('#exit').click();
  const lang = await page.evaluate(() => document.documentElement.lang);
  await ctx.close();
  return { places, errors, lang };
}
let en, vi;
[en, vi] = await Promise.all([crawl('?lang=en'), crawl('?lang=vi')]);
await test('giao diện tiếng Anh không còn chữ tiếng Việt', () => {
  assert.deepEqual(en.errors, []); assert.equal(en.lang, 'en');
  const left = {};
  for (const [name, p] of Object.entries(en.places)) for (const s of p.texts) if (VN.test(s)) (left[s] ??= []).push(name);
  assert.deepEqual(left, {});
  return `${Object.keys(en.places).length} nơi, ${Object.values(en.places).reduce((n, p) => n + p.texts.length, 0)} dòng chữ`;
});
await test('tiếng Việt vẫn là tiếng Việt, cùng số nút, bảng chọn và biểu tượng', () => {
  assert.deepEqual(vi.errors, []); assert.equal(vi.lang, 'vi');
  assert.deepEqual(Object.keys(vi.places), Object.keys(en.places));
  for (const k of Object.keys(vi.places)) assert.equal(vi.places[k].icons, en.places[k].icons, 'số biểu tượng ở ' + k);
  const tabs = vi.places['mở lên'].texts;
  for (const s of ['Tệp', 'Trang đầu', 'Chèn', 'Thiết kế', 'Trình chiếu', 'Hoàn tác']) assert.ok(tabs.includes(s), s);
  for (const s of ['File', 'Home', 'Insert', 'Design', 'Slide Show', 'Undo']) assert.ok(en.places['mở lên'].texts.includes(s), s);
});
await test('không có ?lang= thì theo lựa chọn đã lưu của app', async () => {
  for (const [saved, first] of [['vi', 'Tệp'], ['en', 'File']]) {
    const ctx = await browser.newContext(), page = await ctx.newPage();
    await ctx.addInitScript((v) => localStorage.setItem('gl.lang', v), saved);
    await page.goto(base);
    assert.equal(await page.locator('#tabs button').first().textContent(), first);
    await ctx.close();
  }
});
await browser.close(); web.close();
console.log(bad ? `${bad} mục hỏng` : 'Tất cả đều đạt');
process.exit(bad ? 1 : 0);
