// Kiểm thử: phông và cỡ chữ trong Trình chiếu còn nguyên sau khi sửa chữ, thêm đối tượng, lưu rồi mở lại.
//
// Lỗi cũ (có tới bản 1.4.47): (1) chữ lấy phông của giao diện (+mn-lt, +mj-lt) hay của khung bố cục / trang cái bị đọc thành Arial, cỡ 18 / 36;
// (2) thêm hay xóa một đối tượng thì tệp được xuất mới, mỗi hộp chữ chỉ còn một phông và một cỡ; (3) sửa một chữ thì cả hộp mất định dạng riêng.
//
// Chạy: cd app && npm run build && node test/slides-fonts.mjs    (GL_REPO=<thư mục mã nguồn khác>: chạy trên một bản dựng khác)
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const app = process.env.GL_REPO ? path.resolve(process.env.GL_REPO, 'app') : path.resolve(import.meta.dirname, '..'), dist = path.join(app, 'dist');
const need = createRequire(path.join(app, 'package.json'));
const pw = (() => { try { return require('playwright'); } catch { return require('/opt/node-tools/node_modules/playwright'); } })();
const JSZip = need('jszip'), PptxGenJS = need('pptxgenjs');
if (!fs.existsSync(path.join(dist, 'slides', 'index.html'))) { console.error('Chưa có bản dựng: chạy "npm run build" trong app/ trước'); process.exit(2); }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const web = createServer((req, res) => {
  let f = path.join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!f.startsWith(dist) || !fs.existsSync(f)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => web.listen(0, '127.0.0.1', r));
const browser = await pw.chromium.launch({ args: ['--no-sandbox'] });

/* ---------- Tệp mẫu: giao diện Georgia / Cambria, tiêu đề và nội dung là khung của bố cục, một hộp chữ nhiều phông ---------- */
async function sample() {
  const p = new PptxGenJS();
  p.layout = 'LAYOUT_WIDE';
  p.addSlide().addText('x', { x: 1, y: 1, w: 4, h: 1 });
  const z = await JSZip.loadAsync(await p.write({ outputType: 'nodebuffer' }));
  const edit = async (f, fn) => z.file(f, fn(await z.file(f).async('string')));
  await edit('ppt/theme/theme1.xml', (x) => x.replace(/(<a:majorFont>\s*<a:latin typeface=")[^"]*/, '$1Georgia').replace(/(<a:minorFont>\s*<a:latin typeface=")[^"]*/, '$1Cambria'));
  const frame = (y, h) => `<p:spPr><a:xfrm><a:off x="600000" y="${y}"/><a:ext cx="10000000" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>`;
  const sp = (id, nv, y, h, body) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Hộp ${id}"/><p:cNvSpPr/><p:nvPr>${nv}</p:nvPr></p:nvSpPr>${frame(y, h)}<p:txBody><a:bodyPr/><a:lstStyle/>${body}</p:txBody></p:sp>`;
  const r = (text, at = '', face = '') => `<a:r><a:rPr lang="vi-VN"${at}>${face ? `<a:latin typeface="${face}"/>` : ''}</a:rPr><a:t>${text}</a:t></a:r>`;
  await edit('ppt/slides/slide1.xml', (x) => x.replace(/<p:sp>[\s\S]*<\/p:sp>/,
    sp(10, '<p:ph type="title"/>', 300000, 900000, `<a:p>${r('Tiêu đề')}</a:p>`)
    + sp(11, '<p:ph type="body" idx="1"/>', 1300000, 1500000, `<a:p>${r('Mục một')}</a:p><a:p>${r('Mục hai', ' sz="2000"', 'Tahoma')}</a:p>`)
    + sp(12, '', 3000000, 2500000, `<a:p>${r('Phông ', ' sz="2400"', 'Times New Roman')}${r('đậm', ' sz="3200" b="1"', 'Verdana')}${r(' cuối', ' sz="2400"', 'Times New Roman')}</a:p><a:p>${r('Dòng hai', ' sz="1400" i="1"', '+mn-lt')}</a:p><a:p><a:pPr algn="r"/>${r('Dòng ba', ' sz="1200"', 'Courier New')}</a:p>`)));
  return z.generateAsync({ type: 'nodebuffer' });
}
async function open(data) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 860 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(`http://localhost:${web.address().port}/slides/index.html?lang=vi`);
  await page.evaluate(async (b64) => {
    window.confirm = () => { window.__asked = true; return true; };
    await window.initSlides('mau.pptx', Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer, { dirty() {}, save: async () => true, open() {} });
  }, Buffer.from(data).toString('base64'));
  return {
    page,
    /** Mọi mẩu chữ: hộp > đoạn > [chữ, phông, cỡ (pt), đậm, nghiêng] */
    look: () => page.evaluate(() => slidesAi.rawItems(1).filter((o) => o.type === 'text').map((o) => (o.paragraphs || o.value.split('\n').map((value) => ({ runs: [{ ...o, value }] })))
      .map((p) => p.runs.map((r) => [r.value, r.font, Math.round((r.size * 3) / 4), r.bold ? 1 : 0, r.italic ? 1 : 0])))),
    save: async () => Buffer.from(await page.evaluate(async () => { const { data } = await window.snapshotSlides(); let s = ''; const u = new Uint8Array(data); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); }), 'base64'),
    /** Bấm đúp vào hộp, đặt con trỏ ở vị trí tính theo chữ hiện trên màn hình, rồi gõ */
    type: async (k, line, keys) => {
      const box = await page.locator('#frame .content').nth(k).boundingBox();
      await page.mouse.dblclick(box.x + 40, box.y + 20);
      await page.waitForFunction(() => document.activeElement?.isContentEditable);
      await page.keyboard.press('Control+Home');
      for (let i = 0; i < line; i++) await page.keyboard.press('ArrowDown');
      await page.keyboard.press('End');
      for (const x of keys) await (x.length > 1 && /^[A-Z][a-z]+$/.test(x) ? page.keyboard.press(x) : page.keyboard.type(x));
      await page.mouse.click(5, 700);
    },
    close: () => ctx.close(),
  };
}
const T = 'Times New Roman';
const BOX = [[['Phông ', T, 24, 0, 0], ['đậm', 'Verdana', 32, 1, 0], [' cuối', T, 24, 0, 0]], [['Dòng hai', 'Cambria', 14, 0, 1]], [['Dòng ba', 'Courier New', 12, 0, 0]]];
const ALL = [[[['Tiêu đề', 'Georgia', 44, 0, 0]]], [[['Mục một', 'Cambria', 32, 0, 0]], [['Mục hai', 'Tahoma', 20, 0, 0]]], BOX];
let n = 0, failed = 0;
const test = async (name, fn) => {
  const e = await open(await sample());
  try { await fn(e); console.log(`✓ ${++n}. ${name}`); } catch (x) { failed++; console.log(`✗ ${++n}. ${name}\n    ${String(x.message).split('\n').slice(0, 30).join('\n    ')}`); }
  await e.close();
};
const again = async (e) => { const f = await open(await e.save()); const x = await f.look(); await f.close(); return x; };

await test('Mở tệp: phông của giao diện, phông và cỡ của khung bố cục được đọc đúng', async (e) => assert.deepEqual(await e.look(), ALL));
await test('Lưu không sửa gì: giữ nguyên', async (e) => assert.deepEqual(await again(e), ALL));
await test('Thêm một hình (tệp được xuất mới): từng mẩu chữ giữ phông, cỡ, đậm, nghiêng', async (e) => {
  await e.page.evaluate(() => slidesAi.addShape({ slide_number: 1, shape: 'rect', x: 900, y: 600, w: 100, h: 60, color: '#1b8976' }));
  assert.deepEqual(await again(e), ALL);
});
await test('Gõ thêm chữ vào cuối dòng hai: chữ mới theo phông dòng đó, các dòng khác giữ nguyên, trên màn hình và trong tệp', async (e) => {
  await e.type(2, 1, [' thêm']);
  const want = structuredClone(ALL); want[2][1][0][0] = 'Dòng hai thêm';
  assert.deepEqual(await e.look(), want);
  assert.deepEqual(await again(e), want);
});
await test('Xuống dòng rồi gõ ở giữa hộp: dòng mới theo dòng trước, dòng sau không bị lệch định dạng', async (e) => {
  await e.type(2, 0, ['Enter', 'mới']);
  const want = structuredClone(ALL); want[2].splice(1, 0, [['mới', T, 24, 0, 0]]);
  assert.deepEqual(await e.look(), want);
  assert.deepEqual(await again(e), want);
});
await test('Sửa chữ rồi thêm hình, lưu: vẫn đủ định dạng', async (e) => {
  await e.type(2, 2, ['!']);
  await e.page.evaluate(() => slidesAi.addShape({ slide_number: 1, shape: 'rect', x: 900, y: 600, w: 100, h: 60, color: '#1b8976' }));
  const want = structuredClone(ALL); want[2][2][0][0] = 'Dòng ba!';
  assert.deepEqual(await again(e), want);
});
await test('Trợ lý AI đổi chữ, và đổi phông cả hộp: ghi đúng vào tệp', async (e) => {
  const at = await e.page.evaluate(() => slidesAi.rawItems(1).findIndex((o) => o.value.startsWith('Phông')));
  await e.page.evaluate(([i]) => { slidesAi.updateItem({ slide_number: 1, item_index: i, text: 'Phông đậm nhất cuối\nDòng hai\nDòng ba' }); }, [at]);
  const want = structuredClone(ALL); want[2][0][2][0] = ' nhất cuối';
  assert.deepEqual(await again(e), want);
  await e.page.evaluate(([i]) => { slidesAi.updateItem({ slide_number: 1, item_index: i, font: 'Tahoma' }); }, [at]);
  for (const p of want[2]) for (const r of p) r[1] = 'Tahoma';
  assert.deepEqual(await again(e), want);
});
await browser.close(); web.close();
console.log(failed ? `\n${failed}/${n} ca hỏng` : `\nĐạt cả ${n} ca`);
process.exit(failed ? 1 : 0);
