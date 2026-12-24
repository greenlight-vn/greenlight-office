// Kiểm thử: định dạng đối tượng trong Trình chiếu (độ mờ, bảng màu có xem trước, viền, hiệu ứng, chỉnh ảnh, kéo, xoay, gõ chữ trong hình,
// bộ nhớ tạm) và ghi ra PPTX: bản xuất mới mở lại giữ đủ định dạng; tệp gốc chỉ đổi đúng thuộc tính vừa sửa.
//
// Chạy: cd app && npm run build && node test/slides-format.mjs [thư mục lưu ảnh chụp và tệp .pptx]
//   ONLY=<chữ trong tên ca>  chỉ chạy các ca có chữ đó
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const app = path.resolve(import.meta.dirname, '..'), dist = path.join(app, 'dist');
const pw = (() => { try { return require('playwright'); } catch { return require('/opt/node-tools/node_modules/playwright'); } })();
const JSZip = require('jszip'), PptxGenJS = require('pptxgenjs');
const out = process.argv[2], ONLY = process.env.ONLY || '';
if (out) fs.mkdirSync(out, { recursive: true });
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
const URL0 = `http://localhost:${web.address().port}/slides/index.html?lang=vi`;
const browser = await pw.chromium.launch({ args: ['--no-sandbox'] });

/** Mở trình soạn. data: mở tệp .pptx như app (initSlides), không có thì bài mới một trang trắng */
async function open(data) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 860 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage(), errors = [];
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL0);
  if (data) {
    await page.evaluate(async (b64) => {
      window.confirm = () => { window.__asked = true; return true; };
      const buf = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
      await window.initSlides('mau.pptx', buf, { dirty() {}, save: async () => true, open() {} });
    }, Buffer.from(data).toString('base64'));
  } else await page.evaluate(() => { slidesAi.addSlide({ layout: 'blank' }); slidesAi.deleteSlide(1); });
  const at = async (x, y) => { const f = await page.locator('#frame').boundingBox(); return [f.x + (x * f.width) / 1280, f.y + (y * f.height) / 720]; };
  return {
    page, errors, at,
    click: async (x, y, o) => page.mouse.click(...await at(x, y), o),
    drag: async (from, to, key) => {
      const [a, b] = await at(...from), [c, d] = await at(...to);
      await page.mouse.move(a, b); await page.mouse.down();
      if (key) await page.keyboard.down(key);
      for (let i = 1; i <= 8; i++) await page.mouse.move(a + ((c - a) * i) / 8, b + ((d - b) * i) / 8);
      await page.mouse.up();
      if (key) await page.keyboard.up(key);
    },
    /** Đối tượng thật trong bài (đọc từ bản lưu trên máy) */
    items: (n = 1) => page.evaluate((k) => slidesAi.rawItems(k), n),
    css: (sel, prop) => page.evaluate(([s, p]) => getComputedStyle(document.querySelector(s))[p], [sel, prop]),
    menu: async (id) => { if (await page.locator('.sl-pop').count()) await page.keyboard.press('Escape'); await page.locator(`.sl-mini [data-menu=${id}]`).click(); },
    save: async () => Buffer.from(await page.evaluate(async () => { const { data } = await window.snapshotSlides(); let s = ''; const u = new Uint8Array(data); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); }), 'base64'),
    shot: (name) => out && page.screenshot({ path: path.join(out, name + '.png') }),
    close: () => ctx.close(),
  };
}
const PICTURE = `(() => { const c = document.createElement('canvas'); c.width = 600; c.height = 400; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 600, 400); g.addColorStop(0, '#1e90ff'); g.addColorStop(.5, '#ffd166'); g.addColorStop(1, '#e63946'); x.fillStyle = g; x.fillRect(0, 0, 600, 400); x.fillStyle = '#fff'; x.beginPath(); x.arc(300, 200, 90, 0, 7); x.fill(); return c.toDataURL('image/png'); })()`;
const addShape = (e, o) => e.page.evaluate((x) => slidesAi.addShape({ slide_number: 1, ...x }), o);
const addImage = (e, o) => e.page.evaluate(`slidesAi.insertImage({ slide_number: 1, dataUrl: ${PICTURE}, ...${JSON.stringify(o)} })`);
const slideXml = async (data, n = 1) => (await JSZip.loadAsync(data)).file(`ppt/slides/slide${n}.xml`).async('string');
const near = (a, b, tol = 1.5) => assert.ok(Math.abs(a - b) <= tol, `${a} khác ${b}`);

const CASES = [];
const test = (name, fn) => CASES.push([name, fn]);

test('Rê chuột trên bảng màu: hình đổi màu ngay, rời chuột thì trả lại, bấm thì áp dụng', async (e) => {
  await addShape(e, { shape: 'rect', x: 200, y: 200, w: 300, h: 200, color: '#1b8976' });
  await e.menu('fill');
  const c = '#frame .chosen .content';
  await e.page.locator('.sl-c[data-color="#ff0000"]').hover();
  assert.equal(await e.css(c, 'backgroundColor'), 'rgb(255, 0, 0)');
  assert.equal((await e.items())[0].color, '#1b8976');
  await e.shot('1-re-chuot-bang-mau');
  await e.page.mouse.move(4, 600);
  assert.equal(await e.css(c, 'backgroundColor'), 'rgb(27, 137, 118)');
  await e.page.locator('.sl-c[data-color="#0070c0"]').click();
  assert.equal((await e.items())[0].color, '#0070c0');
  assert.equal(await e.page.locator('.sl-pop').count(), 0);
  await e.page.keyboard.press('Control+Z');
  assert.equal((await e.items())[0].color, '#1b8976');
});

test('Kéo trong ô pha màu: hình đổi liên tục, cả lần kéo là một bước Hoàn tác', async (e) => {
  await addShape(e, { shape: 'star5', x: 200, y: 200, w: 300, h: 300, color: '#1b8976' });
  await e.menu('fill');
  const b = await e.page.locator('.sl-mix-sv').boundingBox(), seen = new Set();
  await e.page.mouse.move(b.x + 10, b.y + 10); await e.page.mouse.down();
  for (let i = 1; i < 6; i++) { await e.page.mouse.move(b.x + i * 40, b.y + 10 + i * 8); seen.add(await e.page.evaluate(() => document.querySelector('#frame .chosen path').getAttribute('fill'))); }
  await e.page.mouse.up();
  assert.equal(seen.size, 5);
  assert.equal((await e.items())[0].color, [...seen].pop());
  assert.equal(await e.page.locator('.sl-pop').count(), 1);
  await e.page.keyboard.press('Escape');
  await e.page.keyboard.press('Control+Z');
  assert.equal((await e.items())[0].color, '#1b8976');
});

test('Làm mờ hình và ảnh bằng thanh trượt, giữ viền rõ', async (e) => {
  await addImage(e, { x: 700, y: 200, w: 300, h: 200 });
  await addShape(e, { shape: 'rect', x: 200, y: 200, w: 300, h: 200, color: '#1b8976' });
  await e.menu('fade');
  await e.page.locator('.sl-fmt .sl-pop-btn', { hasText: '50%' }).click();
  assert.equal((await e.items())[1].opacity, 0.5);
  assert.equal(await e.css('#frame .chosen .content', 'opacity'), '0.5');
  await e.menu('line');
  await e.page.locator('.sl-c[data-color="#c00000"]').click();
  await e.menu('fade');
  await e.page.locator('.sl-fmt .sl-check input').check();
  const s = (await e.items())[1];
  assert.equal(s.strokeOpacity, 1);
  assert.equal(await e.css('#frame .chosen .content', 'opacity'), '1');
  assert.match(await e.css('#frame .chosen .content', 'backgroundColor'), /rgba\(27, 137, 118, 0\.50?\d*\)/);
  await e.page.keyboard.press('Escape');
  await e.click(850, 300);
  await e.menu('fade');
  const r = e.page.locator('.sl-fmt input[type=range]');
  await r.fill('70');
  near((await e.items())[0].opacity, 0.3, 0.001);
  await e.shot('2-lam-mo');
});

test('Chỉnh ảnh: đổi màu, sáng, cắt, cắt theo hình, đặt lại', async (e) => {
  await addImage(e, { x: 300, y: 160, w: 600, h: 400 });
  await e.menu('recolor');
  await e.page.locator('[aria-label="Nâu cổ điển"]').hover();
  assert.match(await e.css('#frame .chosen img', 'filter'), /url/);
  assert.equal((await e.items())[0].recolor, undefined);
  await e.shot('3-mau-anh');
  await e.page.locator('[aria-label="Thang xám"]').click();
  await e.menu('adjust');
  await e.page.locator('.sl-fmt input[type=range]').first().fill('20');
  await e.menu('crop');
  await e.page.locator('.sl-fmt .sl-pop-btn', { hasText: /^1:1$/ }).click();
  let o = (await e.items())[0];
  assert.deepEqual([o.recolor, o.bright], ['gray', 20]);
  near(o.w, 400); near(o.x, 400); near(o.crop.l, 1 / 6, 0.001);
  await e.page.locator('.sl-fmt .sl-pop-btn', { hasText: 'Cắt theo hình' }).click();
  await e.page.locator('[aria-label="Hình thoi"]').click();
  assert.equal((await e.items())[0].geom, 'diamond');
  await e.page.locator('#tabs button', { hasText: 'Định dạng' }).click();
  await e.shot('4-the-dinh-dang-anh');
  await e.page.locator('#tools button', { hasText: 'Đặt lại ảnh' }).click();
  o = (await e.items())[0];
  near(o.w, 600); near(o.x, 300);
  for (const k of ['crop', 'geom', 'clip', 'recolor', 'bright']) assert.equal(o[k], undefined, k);
});

test('Kéo 8 điểm, xoay, đường gióng', async (e) => {
  await addShape(e, { shape: 'rect', x: 200, y: 200, w: 300, h: 200 });
  await e.drag([200, 300], [100, 300]);
  let o = (await e.items())[0];
  near(o.x, 100); near(o.w, 400); near(o.h, 200);
  await e.drag([300, 200], [300, 120]);
  o = (await e.items())[0];
  near(o.y, 120); near(o.h, 280);
  const h = await e.page.locator('.turn').boundingBox(), m = await e.at(o.x + o.w / 2, o.y + o.h / 2), R = m[1] - (h.y + h.height / 2);
  await e.page.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await e.page.mouse.down();
  for (let i = 1; i <= 6; i++) await e.page.mouse.move(m[0] + R * Math.sin((i * Math.PI) / 12), m[1] - R * Math.cos((i * Math.PI) / 12));
  await e.page.mouse.up();
  assert.equal((await e.items())[0].rot, 90);
  // Hình đã xoay: kéo một cạnh thì cạnh đối diện đứng yên
  await e.page.evaluate(() => slidesAi.updateItem({ slide_number: 1, item_index: 0, x: 400, y: 260, w: 400, h: 200, rotation: 90 }));
  await e.drag([600, 560], [600, 660]); // cạnh phải của hình nằm phía dưới sau khi xoay 90°
  o = (await e.items())[0];
  near(o.w, 500, 2); near(o.h, 200); near(o.y + o.h / 2 - o.w / 2, 160, 2);
  await e.page.evaluate(() => slidesAi.updateItem({ slide_number: 1, item_index: 0, x: 100, y: 100, w: 200, h: 100, rotation: 0 }));
  const [a, b] = await e.at(200, 150), [c, d] = await e.at(643, 358);
  await e.page.mouse.move(a, b); await e.page.mouse.down(); await e.page.mouse.move(c - 20, d - 20); await e.page.mouse.move(c, d);
  assert.equal(await e.page.locator('.guide').count(), 2);
  await e.page.mouse.up();
  o = (await e.items())[0];
  near(o.x + o.w / 2, 640, 0.01); near(o.y + o.h / 2, 360, 0.01);
  assert.equal(await e.page.locator('.guide').count(), 0);
});

test('Gõ chữ vào hình: chữ và hình đi cùng nhau', async (e) => {
  await addShape(e, { shape: 'hexagon', x: 200, y: 200, w: 300, h: 200, color: '#1d4ed8' });
  await e.page.mouse.dblclick(...await e.at(350, 300));
  await e.page.keyboard.type('Xin chào');
  await e.click(900, 600);
  let [s, t] = await e.items();
  assert.deepEqual([t.type, t.value, t.color], ['text', 'Xin chào', '#ffffff']);
  await e.drag([350, 300], [450, 400], 'Alt');
  [s, t] = await e.items();
  near(s.x, 300); near(t.x, s.x, 0.01); near(t.y, s.y, 0.01);
  await e.menu('fill');
  await e.page.locator('.sl-c[data-color="#ffc000"]').click();
  assert.equal((await e.items())[0].color, '#ffc000');
  await e.page.keyboard.press('Control+C'); await e.page.keyboard.press('Control+V');
  let all = await e.items();
  assert.equal(all.length, 4);
  assert.equal(all[2].pairId, all[3].pairId);
  assert.notEqual(all[2].pairId, all[0].pairId);
  await e.page.keyboard.press('Delete');
  assert.equal((await e.items()).length, 2);
  await e.page.evaluate(() => { slidesAi.addShape({ slide_number: 1, shape: 'ellipse', x: 20, y: 20, w: 90, h: 90 }); });
  await e.click(450, 400);
  await e.click(450, 400, { button: 'right' });
  await e.shot('5-menu-chuot-phai');
  await e.page.locator('.sl-ctx-item', { hasText: 'Đưa lên trên cùng' }).click();
  assert.deepEqual((await e.items()).map((x) => x.type), ['ellipse', 'rect', 'text']);
  // Lưu: PowerPoint nhận một hình có chữ bên trong
  const data = await e.save(), xml = await slideXml(data);
  assert.equal((xml.match(/<p:sp>/g) || []).length, 2);
  assert.match(xml, /prst="hexagon"[\s\S]*Xin chào/);
  const again = await open(data), back = await again.items();
  assert.deepEqual(back.map((x) => x.type), ['ellipse', 'rect', 'text']);
  assert.equal(back[1].geom, 'hexagon');
  await again.close();
});

test('Dán ảnh và chữ từ ứng dụng khác', async (e) => {
  const paste = (kind) => e.page.evaluate(async ([k, pic]) => {
    const d = new DataTransfer();
    if (k === 'image') d.items.add(new File([await (await fetch(eval(pic))).blob()], 'a.png', { type: 'image/png' })); else d.setData('text/plain', 'Dòng một\nDòng hai');
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }));
  }, [kind, PICTURE]);
  await paste('text');
  await paste('image');
  await e.page.waitForFunction(() => slidesAi.rawItems(1).length === 2);
  const [t, i] = await e.items();
  assert.equal(t.value, 'Dòng một\nDòng hai');
  assert.equal(i.type, 'image');
});

test('Nền trang: xem trước rồi áp dụng', async (e) => {
  await e.page.locator('#tabs button', { hasText: 'Thiết kế' }).click();
  await e.page.locator('#tools button', { hasText: 'Nền trang' }).click();
  await e.page.locator('.sl-c[data-color="#002060"]').hover();
  assert.equal(await e.css('#frame .page', 'backgroundColor'), 'rgb(0, 32, 96)');
  await e.page.keyboard.press('Escape');
  assert.equal(await e.css('#frame .page', 'backgroundColor'), 'rgb(255, 255, 255)');
  await e.page.locator('#tools button', { hasText: 'Nền trang' }).click();
  await e.page.locator('.sl-c[data-color="#002060"]').click();
  assert.equal(await e.page.evaluate(() => slidesAi.getSummary().slides[0].bg), '#002060');
});

const FX = [
  { shape: 'rect', x: 40, y: 40, w: 200, h: 120, color: '#1b8976', set: { transparency: 40, stroke_color: '#c00000', stroke_width: 5, stroke_dash: 'dashed' } },
  { shape: 'star5', x: 280, y: 40, w: 160, h: 160, color: '#2563eb', set: { gradient_to: '#7dd3fc', gradient_angle: 90, transparency: 25, shadow: 'right' } },
  { shape: 'roundRect', x: 480, y: 40, w: 200, h: 120, color: '#7c3aed', set: { glow: '#38bdf8', reflection: true } },
  { shape: 'ellipse', x: 720, y: 40, w: 160, h: 160, color: '#ea580c', set: { soft_edge: 16 } },
  { shape: 'arrow', x: 920, y: 100, w: 260, color: '#111827', set: { transparency: 50, stroke_width: 8 } },
];
const IMG = [
  { x: 40, y: 260, set: { transparency: 60, stroke_color: '#111827', stroke_width: 6 } },
  { x: 340, y: 260, set: { recolor: 'sepia', brightness: 20, contrast: -10 } },
  { x: 640, y: 260, set: { recolor: 'grayscale', shape: 'hexagon' } },
  { x: 940, y: 260, set: { recolor: '#2563eb', shape: 'ellipse', shadow: 'soft' } },
];
async function gallery(e) {
  for (const { set, ...s } of FX) { await addShape(e, s); await e.page.evaluate((x) => slidesAi.updateItem({ slide_number: 1, item_index: slidesAi.rawItems(1).length - 1, ...x }), set); }
  for (const { set, ...s } of IMG) { await addImage(e, { ...s, w: 240, h: 160 }); await e.page.evaluate((x) => slidesAi.updateItem({ slide_number: 1, item_index: slidesAi.rawItems(1).length - 1, ...x }), set); }
  await e.page.evaluate(() => { slidesAi.addText({ slide_number: 1, text: 'Chữ mờ 50%', x: 40, y: 480, w: 500, h: 80, size: 40 }); slidesAi.updateItem({ slide_number: 1, item_index: slidesAi.rawItems(1).length - 1, transparency: 50 }); });
}
const LOOK = ['type', 'color', 'grad', 'opacity', 'strokeOpacity', 'strokeColor', 'strokeDash', 'shadow', 'glow', 'soft', 'reflect', 'recolor', 'bright', 'contrast', 'geom', 'radius', 'tailEnd'];
const look = (o) => Object.fromEntries(LOOK.filter((k) => o[k] !== undefined && !(k === 'strokeDash' && o[k] === 'solid') && !(k === 'radius' && o.type === 'ellipse') && !(k === 'color' && ['image', 'line'].includes(o.type))).map((k) => [k, typeof o[k] === 'number' ? Math.round(o[k] * 100) / 100 : o[k]]));

test('Xuất bản mới rồi mở lại: đủ mọi định dạng', async (e) => {
  await gallery(e);
  await e.shot('6-truoc-khi-luu');
  const data = await e.save();
  if (out) fs.writeFileSync(path.join(out, 'dinh-dang.pptx'), data);
  const back = await open(data);
  await back.shot('7-mo-lai');
  assert.deepEqual((await back.items()).map(look), (await e.items()).map(look));
  assert.deepEqual(back.errors, []);
  await back.close();
});

test('Tệp gốc: đổi màu, độ mờ, vị trí không làm mất phần app không hiểu', async (e0) => {
  await gallery(e0);
  // Tệp "gốc" có phần mà trình xuất của app không ghi được: hoạt ảnh, thuộc tính riêng, nhóm hình
  const zip = await JSZip.loadAsync(await e0.save()), p = 'ppt/slides/slide1.xml';
  let xml = await zip.file(p).async('string');
  const group = `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="900" name="Nhóm"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="952500" y="5715000"/><a:ext cx="1905000" cy="952500"/><a:chOff x="0" y="0"/><a:chExt cx="3810000" cy="1905000"/></a:xfrm></p:grpSpPr><p:sp><p:nvSpPr><p:cNvPr id="901" name="Trong nhóm"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1905000" cy="1905000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="22C55E"/></a:solidFill></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="vi-VN" sz="1200" b="1"/><a:t>Một </a:t></a:r><a:r><a:rPr lang="vi-VN" sz="2000"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:rPr><a:t>hai</a:t></a:r></a:p></p:txBody></p:sp></p:grpSp>`;
  xml = xml.replace('</p:spTree>', group + '</p:spTree>').replace('</p:cSld>', '</p:cSld><!--phần riêng của PowerPoint-->');
  zip.file(p, xml);
  const data = await zip.generateAsync({ type: 'nodebuffer' });
  const e = await open(data);
  const items = await e.items(), g = items.findIndex((o) => o.spid === '901' && o.type === 'rect');
  near(items[g].x, 100); near(items[g].w, 100); near(items[g].y, 600);
  assert.deepEqual((await slideXml(await e.save())), xml, 'không sửa gì thì tệp giữ nguyên từng chữ');
  await e.page.evaluate((k) => {
    const up = (item_index, x) => slidesAi.updateItem({ slide_number: 1, item_index, ...x });
    up(0, { color: '#ff0000', transparency: 80 });
    up(1, { gradient_to: '#ffffff' });
    up(6, { transparency: 30 });
    up(k, { x: 200, y: 580, w: 200, h: 100, transparency: 50 });
    up(k + 1, { bold: true });
    slidesAi.setSlideBackground(1, '#fef3c7');
  }, g);
  const now = (await e.items()).map(look), saved = await e.save(), after = await slideXml(saved);
  assert.match(after, /phần riêng của PowerPoint/);
  assert.match(after, /name="Nhóm"/);
  assert.equal(await e.page.evaluate(() => !!window.__asked), false);
  const back = await open(saved), b = await back.items();
  assert.deepEqual(b.map(look), now);
  near(b[g].x, 200); near(b[g].y, 580); near(b[g].w, 200); near(b[g].h, 100);
  near(b[g + 1].x, 200);
  assert.deepEqual(b[g + 1].paragraphs[0].runs.map((r) => [r.bold, r.color]), [[true, items[g + 1].paragraphs[0].runs[0].color], [true, '#ff0000']]);
  assert.equal(await back.page.evaluate(() => slidesAi.getSummary().slides[0].bg), '#fef3c7');
  if (out) fs.writeFileSync(path.join(out, 'tep-goc-da-sua.pptx'), saved);
  await back.close();
  await e.close();
});

test('Trình chiếu, ảnh thu nhỏ và trang in cũng hiện độ mờ', async (e) => {
  await addShape(e, { shape: 'rect', x: 200, y: 200, w: 300, h: 200, color: '#1b8976' });
  await e.page.evaluate(() => slidesAi.updateItem({ slide_number: 1, item_index: 0, transparency: 60 }));
  assert.equal(await e.css('#list .content', 'opacity'), '0.4');
  assert.equal(await e.page.evaluate(() => window.slidePrintPages().pages[0].querySelector('.content').style.opacity), '0.4');
  assert.equal(await e.page.locator('.sl-mini').count(), 1);
  await e.page.evaluate(() => window.startSlideShow(false));
  assert.equal(await e.css('#screen .content', 'opacity'), '0.4');
  assert.equal(await e.page.locator('.sl-mini').count(), 0);
});

test('Con trỏ laser khi trình chiếu: Ctrl+L, nút, chuột phải, giữ Ctrl, bật sẵn, màu', async (e) => {
  const { page } = e, info = () => page.locator('#show-info').textContent(), shown = () => page.evaluate(() => getComputedStyle(document.querySelector('#laser')).display !== 'none');
  await page.evaluate(() => { slidesAi.addSlide({ layout: 'blank' }); slidesAi.addSlide({ layout: 'blank' }); window.startSlideShow(false); });
  await page.mouse.move(700, 300);
  assert.equal(await shown(), false);
  await page.keyboard.press('Control+l');
  assert.equal(await e.css('#laser', 'transform'), 'matrix(1, 0, 0, 1, 700, 300)');
  assert.equal(await e.css('#screen', 'cursor'), 'none');
  await page.mouse.move(760, 340);
  assert.equal(await e.css('#laser', 'transform'), 'matrix(1, 0, 0, 1, 760, 340)');
  await e.shot('8-laser');
  // Bấm vẫn sang trang, kéo để chỉ thì không
  const first = await info();
  await page.mouse.down(); await page.mouse.move(900, 400, { steps: 4 }); await page.mouse.up();
  assert.equal(await info(), first);
  await page.mouse.click(900, 400);
  const second = await info();
  assert.notEqual(second, first);
  // Trên thanh nút thì chấm nhường chỗ cho chuột thường
  await page.locator('#show-laser').hover();
  assert.equal(await shown(), false);
  await page.locator('#show-laser-colors button').nth(1).click();
  assert.equal(await page.evaluate(() => document.querySelector('#laser').style.getPropertyValue('--laser')), '#16e05a');
  await page.locator('#show-laser').click();
  await page.mouse.move(700, 300);
  assert.equal(await shown(), false);
  // Giữ Ctrl và nhấn chuột trái: chỉ tạm, thả ra là hết, không sang trang
  await page.keyboard.down('Control'); await page.mouse.down();
  assert.equal(await shown(), true);
  await page.mouse.move(720, 320); await page.mouse.up(); await page.keyboard.up('Control');
  assert.equal(await shown(), false);
  assert.equal(await info(), second);
  // Menu chuột phải nằm trong màn hình chiếu, Esc và bấm ra ngoài chỉ đóng menu
  await page.mouse.click(700, 300, { button: 'right' });
  assert.equal(await page.locator('#show > #show-menu').count(), 1);
  await e.shot('9-laser-menu');
  await page.mouse.click(300, 200);
  assert.equal(await page.locator('#show-menu').count(), 0);
  assert.equal(await info(), second);
  await page.mouse.click(700, 300, { button: 'right' });
  await page.locator('#show-menu button', { hasText: 'Con trỏ laser' }).click();
  assert.equal(await page.locator('#show-laser').getAttribute('aria-pressed'), 'true');
  await page.keyboard.press('Escape');
  const closed = async () => { await page.waitForFunction(() => document.querySelector('#show').hidden && !document.fullscreenElement); await page.waitForTimeout(200); };
  await closed();
  // Tắt sẵn là mặc định; bật ở thẻ Trình chiếu thì lần chiếu nào cũng có, giữ cả màu
  await page.evaluate(() => window.startSlideShow(false));
  assert.equal(await page.locator('#show-laser').getAttribute('aria-pressed'), 'false');
  await page.locator('#exit').click();
  await closed();
  await page.locator('#tabs button', { hasText: 'Trình chiếu' }).click();
  await page.locator('#tools button', { hasText: 'Con trỏ laser' }).click();
  await e.shot('10-laser-the');
  await page.evaluate(() => window.startSlideShow(false));
  await page.mouse.move(500, 300);
  assert.equal(await shown(), true);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('gl.slides.laser.v1'))), { auto: true, color: 'green' });
});

let bad = 0;
for (const [name, fn] of CASES) {
  if (ONLY && !name.toLowerCase().includes(ONLY.toLowerCase())) continue;
  const e = await open();
  try {
    await fn(e);
    assert.deepEqual(e.errors, []);
    console.log('✓', name);
  } catch (err) {
    bad++;
    console.log('✗', name, '\n   ', String(err.message).split('\n').slice(0, 30).join('\n    '), err.stack?.match(/slides-format\.mjs:\d+/g)?.join(' '), e.errors.join(' | '));
    await e.shot('loi-' + CASES.findIndex((c) => c[0] === name));
  }
  await e.close();
}
await browser.close();
web.close();
console.log(bad ? `${bad} ca hỏng` : 'Đạt tất cả');
process.exit(bad ? 1 : 0);
