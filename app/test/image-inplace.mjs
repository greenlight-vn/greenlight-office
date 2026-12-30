// Kiểm thử: sửa ảnh ngay trên trang (cửa sổ Ảnh và ảnh trong Bảng tính): không có hộp thoại, menu ở thanh ngang, công cụ ở cột trái;
// cắt, xoay, đổi kích thước, chỉnh màu, tách nền, khung, vẽ, chữ; hoàn tác, đặt lại; lưu khi còn thao tác dở.
//
// Chạy: cd app && npm run build && node test/image-inplace.mjs [thư mục lưu ảnh chụp]
//   ONLY=<chữ trong tên ca>  chỉ chạy các ca có chữ đó
// Không gửi gì ra ngoài: mọi yêu cầu tới máy khác đều bị chặn.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const dist = path.resolve(import.meta.dirname, '..', 'dist');
const pw = (() => { try { return require('playwright'); } catch { return require('/opt/node-tools/node_modules/playwright'); } })();
const JSZip = require('jszip'), XLSX = require('xlsx');
const shots = process.argv[2], ONLY = process.env.ONLY || '';
if (shots) fs.mkdirSync(shots, { recursive: true });
if (!fs.existsSync(path.join(dist, 'index.html'))) { console.error('Chưa có bản dựng: chạy "npm run build" trong app/ trước'); process.exit(2); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function check(cond, msg) { if (!cond) throw new Error(msg); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.woff2': 'font/woff2' };
const web = createServer((req, res) => {
  let file = path.join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!file.startsWith(dist) || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => web.listen(0, '127.0.0.1', r));
const PORT = web.address().port;
const browser = await pw.chromium.launch({ args: ['--no-sandbox', '--host-resolver-rules=MAP greenlight.test 127.0.0.1'] });

/* ---------- Tệp mẫu ---------- */
const drawn = await (async () => {
  const p = await browser.newPage();
  const out = await p.evaluate(() => {
    const make = (w, h, fn, type) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return c.toDataURL(type, 0.95).split(',')[1]; };
    // Phong cảnh: bốn góc bốn màu để biết ảnh bị cắt, xoay, lật ra sao
    const scene = (g, w, h) => {
      const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#4a90d9'); sky.addColorStop(0.6, '#cfe6f7'); sky.addColorStop(0.61, '#5d9b4c'); sky.addColorStop(1, '#2f6b2b');
      g.fillStyle = sky; g.fillRect(0, 0, w, h);
      g.fillStyle = '#7b8794'; g.beginPath(); g.moveTo(w * 0.1, h * 0.61); g.lineTo(w * 0.35, h * 0.2); g.lineTo(w * 0.55, h * 0.61); g.fill();
      g.fillStyle = '#ffd54a'; g.beginPath(); g.arc(w * 0.78, h * 0.22, h * 0.08, 0, 7); g.fill();
      [['#ff0000', 0, 0], ['#00ff00', 1, 0], ['#0000ff', 0, 1], ['#ff00ff', 1, 1]].forEach(([c, x, y]) => { g.fillStyle = c; g.fillRect(x * (w - 60), y * (h - 60), 60, 60); });
    };
    const sign = (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.strokeStyle = '#1a237e'; g.lineWidth = 9; g.beginPath(); g.moveTo(60, 200); g.bezierCurveTo(180, 20, 200, 300, 320, 140); g.bezierCurveTo(400, 60, 420, 260, 540, 120); g.stroke(); };
    return { jpg: make(1600, 1000, scene, 'image/jpeg'), png: make(1600, 1000, scene, 'image/png'), sign: make(600, 300, sign, 'image/png') };
  });
  await p.close();
  return out;
})();
const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Ảnh sản phẩm']]), 'Báo giá');
const xlsx = await JSZip.loadAsync(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PKG = 'http://schemas.openxmlformats.org/package/2006/relationships';
xlsx.file('xl/media/image1.png', drawn.png, { base64: true });
xlsx.file('xl/drawings/drawing1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><xdr:oneCellAnchor><xdr:from><xdr:col>1</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>2</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="3048000" cy="1905000"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Anh"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip xmlns:r="${REL}" r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="3048000" cy="1905000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`);
xlsx.file('xl/drawings/_rels/drawing1.xml.rels', `<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}/image" Target="../media/image1.png"/></Relationships>`);
xlsx.file('xl/worksheets/_rels/sheet1.xml.rels', `<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}/drawing" Target="../drawings/drawing1.xml"/></Relationships>`);
xlsx.file('xl/worksheets/sheet1.xml', (await xlsx.file('xl/worksheets/sheet1.xml').async('string')).replace('</worksheet>', `<drawing xmlns:r="${REL}" r:id="rId1"/></worksheet>`));
xlsx.file('[Content_Types].xml', (await xlsx.file('[Content_Types].xml').async('string')).replace('</Types>', '<Default Extension="png" ContentType="image/png"/><Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>'));
const FILES = { 'phong-canh.jpg': drawn.jpg, 'phong-canh.png': drawn.png, 'chu-ky.png': drawn.sign, 'bao-gia.xlsx': await xlsx.generateAsync({ type: 'base64' }) };

/** Vỏ app Windows giả lập: chỉ cần lưu tệp */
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
      else if (d.type === 'autosave-list') reply({ type: 'disk-reply', files: [] });
      else if (d.type === 'autosave-write') reply({ type: 'disk-reply' });
      else if (d.type === 'disk-save') {
        const p = d.dialog === '1' ? 'D:\\Mới\\' + from64(d.name64) : from64(d.path64);
        window.__saves.push({ path: p, dialog: d.dialog, data: d.data });
        reply({ type: 'disk-reply', path: p, name: p.slice(p.lastIndexOf('\\') + 1) });
      }
    },
    addEventListener(t, f) { if (t === 'message') ls.push(f); },
    removeEventListener(t, f) { const i = ls.indexOf(f); if (i >= 0) ls.splice(i, 1); },
  };
  window.__GL_DISK__ = 2;
}

async function open(name, o = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768, ...o.viewport }, deviceScaleFactor: o.dpr ?? 1, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0 GreenLightOffice/1.4.48' });
  await ctx.route((u) => !/^https?:\/\/greenlight\.test[:/]/.test(u.href) && !/^(blob|data|about):/.test(u.href), (r) => r.abort());
  await ctx.addInitScript(shell, { lang: o.lang || 'vi', theme: o.theme || 'light' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://greenlight.test:${PORT}/`);
  await page.locator('.hd-new-btn').first().waitFor();
  await page.evaluate(([n, d]) => window.__fromShell({ type: 'open-file', name: n, path: 'D:\\Gốc\\' + n, data: d }), [name, FILES[name]]);
  if (name.endsWith('.xlsx')) await page.locator('.docwin canvas').first().waitFor();
  else await page.waitForFunction(() => /\d+ × \d+ px/.test(document.querySelector('.statusbar')?.textContent ?? ''));
  await sleep(300);
  const k = {
    page, errors,
    tool: async (id) => { await page.locator(`.it-tool[data-tool="${id}"]`).click(); if (id !== 'view') await page.locator('.it-canvas').waitFor(); await sleep(150); },
    /** Cỡ ảnh ghi ở thanh trạng thái */
    size: async () => { await sleep(120); const m = (await page.locator('.statusbar').textContent()).match(/(\d+) × (\d+) px/); return `${m[1]}x${m[2]}`; },
    /** Kéo chuột trên ảnh, toạ độ theo phần của ảnh (0..1) */
    drag: async (x0, y0, x1, y1) => {
      const b = await page.locator('.it-canvas').boundingBox(), at = (x, y) => [b.x + b.width * x, b.y + b.height * y];
      await page.mouse.move(...at(x0, y0)); await page.mouse.down(); await page.mouse.move(...at((x0 + x1) / 2, (y0 + y1) / 2), { steps: 4 }); await page.mouse.move(...at(x1, y1), { steps: 4 }); await page.mouse.up(); await sleep(150);
    },
    /** Màu đang hiện tại một điểm của ảnh (0..1) */
    px: (x, y) => page.evaluate(([u, v]) => { const c = document.querySelector('.it-canvas'); return [...c.getContext('2d').getImageData(Math.floor(c.width * u), Math.floor(c.height * v), 1, 1).data]; }, [x, y]),
    apply: () => page.locator('.it-act .btn.primary').click(),
    slide: async (label, v) => { await page.locator('.it-slider', { hasText: label }).first().locator('input').fill(String(v)); await sleep(100); },
    /** Lưu bằng Ctrl+S rồi đọc lại tệp vừa ghi */
    save: async () => {
      const n = await page.evaluate(() => window.__saves.length);
      await page.keyboard.press('Control+s');
      await page.waitForFunction((n) => window.__saves.length > n, n);
      return page.evaluate(async () => {
        const s = window.__saves.at(-1), im = new Image(); im.src = 'data:;base64,' + s.data; await im.decode();
        const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
        const at = (x, y) => [...g.getImageData(Math.min(c.width - 1, Math.floor(c.width * x)), Math.min(c.height - 1, Math.floor(c.height * y)), 1, 1).data];
        return { path: s.path, dialog: s.dialog, head: atob(s.data.slice(0, 8)).slice(0, 4), size: `${c.width}x${c.height}`, nw: at(0.01, 0.01), ne: at(0.99, 0.01), mid: at(0.5, 0.5) };
      });
    },
    shot: async (n) => { if (shots) await page.screenshot({ path: path.join(shots, n + '.png') }); },
    end: async () => { const popups = await page.locator('.modal-back').count(); await ctx.close(); check(!popups, 'có hộp thoại hiện lên'); check(!errors.length, 'lỗi trang: ' + errors.join(' | ')); },
  };
  return k;
}
const near = (a, b, tol = 40) => a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= tol);
const RED = [255, 0, 0], GREEN = [0, 255, 0], BLUE = [0, 0, 255];
const cases = [];
const test = (name, fn) => cases.push({ name, fn });

for (const [theme, lang, vp] of [['light', 'vi', { width: 1366, height: 768 }], ['dark', 'en', { width: 1100, height: 700 }]]) test(`bố cục: menu ngang, công cụ bên trái, không hộp thoại (${theme}, ${lang}, ${vp.width}px)`, async () => {
  const k = await open('phong-canh.jpg', { theme, lang, viewport: vp }), { page } = k;
  const last = await page.locator('.ribbon-body .big').last().boundingBox();
  check(last.x + last.width <= vp.width, 'menu ngang không hiện hết: nút cuối tới ' + Math.round(last.x + last.width));
  check(await page.locator('.rtab').count() === 1, 'còn thẻ menu bị giấu');
  const ids = await page.locator('.it-tool').evaluateAll((l) => l.map((e) => e.dataset.tool));
  check(ids.length === 14, 'thiếu công cụ: ' + ids);
  const strip = await page.locator('.it-strip').boundingBox(), area = await page.locator('.engine-image').boundingBox();
  check(strip.x === 0 && strip.x + strip.width <= area.x + 1, 'cột công cụ không nằm bên trái ảnh');
  for (const id of ids) {
    await k.tool(id);
    check(await page.locator('.modal-back').count() === 0, id + ' mở hộp thoại');
    const over = await page.evaluate(() => { const b = document.querySelector('.it-bar').getBoundingClientRect(); return [...document.querySelectorAll('.it-bar *')].some((e) => { const r = e.getBoundingClientRect(); return r.right > b.right + 1 || r.bottom > b.bottom + 1; }); });
    check(!over, id + ': tùy chọn tràn khỏi thanh ngang');
    if (['view', 'crop', 'adjust', 'background', 'style', 'text'].includes(id)) await k.shot(`${theme}-${id}`);
  }
  await k.end();
});

test('cắt: kéo vùng, áp dụng, hoàn tác, làm lại, đặt lại', async () => {
  const k = await open('phong-canh.jpg'), { page } = k;
  await k.tool('crop');
  const b = await page.locator('.it-canvas').boundingBox();
  await page.mouse.click(b.x + 200, b.y + 100); await sleep(100);
  check(await page.locator('.it-act .btn.primary').isDisabled(), 'bấm nhầm một cái mà vùng cắt đã đổi');
  await k.drag(0.25, 0.25, 0.75, 0.75);
  await k.apply();
  const s = await k.size(), [w, h] = s.split('x').map(Number);
  check(Math.abs(w - 800) <= 3 && Math.abs(h - 500) <= 3, 'cỡ sau khi cắt: ' + s);
  await page.keyboard.press('Control+z'); check(await k.size() === '1600x1000', 'hoàn tác: ' + await k.size());
  await page.keyboard.press('Control+y'); check(await k.size() === s, 'làm lại: ' + await k.size());
  await page.locator('.it-chip', { hasText: '1:1' }).click(); await page.keyboard.press('Enter');
  check(await k.size() === `${h}x${h}`, 'cắt 1:1: ' + await k.size());
  await page.locator('.ribbon-body .big', { hasText: 'Đặt lại' }).click();
  check(await k.size() === '1600x1000', 'đặt lại: ' + await k.size());
  await page.keyboard.press('Control+z'); check(await k.size() === `${h}x${h}`, 'hoàn tác cả lần đặt lại: ' + await k.size());
  await k.end();
});

test('cắt: 8 nút kéo, giữ tỉ lệ, không ra ngoài ảnh', async () => {
  const k = await open('phong-canh.png'), { page } = k;
  await k.tool('crop');
  await page.locator('.it-chip', { hasText: '4:3' }).click();
  for (const h of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']) {
    const i = await page.locator('.it-crop .h-' + h).boundingBox();
    await page.mouse.move(i.x + 6, i.y + 6); await page.mouse.down(); await page.mouse.move(i.x + (h.includes('w') ? 46 : h.includes('e') ? -34 : 6), i.y + (h.includes('n') ? 46 : h.includes('s') ? -34 : 6), { steps: 5 }); await page.mouse.up();
    const [w, hh] = (await page.locator('.it-num').textContent()).match(/\d+/g).map(Number);
    check(Math.abs(w / hh - 4 / 3) < 0.02, `kéo nút ${h} làm sai tỉ lệ: ${w}x${hh}`);
  }
  const box = await page.locator('.it-crop').boundingBox(), c = await page.locator('.it-canvas').boundingBox();
  await page.mouse.move(box.x + box.width / 2 + 20, box.y + box.height / 2 + 20); await page.mouse.down(); await page.mouse.move(c.x + c.width + 400, c.y + c.height + 400, { steps: 6 }); await page.mouse.up();
  const m = await page.locator('.it-crop').boundingBox();
  check(m.x + m.width <= c.x + c.width + 1 && m.y + m.height <= c.y + c.height + 1, 'vùng cắt ra ngoài ảnh');
  await page.keyboard.press('Escape');
  check(await page.locator('.it-act .btn.primary').isDisabled(), 'Esc không bỏ vùng cắt');
  await k.end();
});

test('xoay và lật ở thanh ngang, chỉnh thẳng ở cột trái', async () => {
  const k = await open('phong-canh.png'), { page } = k;
  await page.locator('.ribbon-body .big', { hasText: 'Lật ngang' }).click(); await page.locator('.it-canvas').waitFor(); await sleep(200);
  check(near(await k.px(0.01, 0.01), GREEN), 'lật ngang sai');
  await page.locator('.ribbon-body .big', { hasText: 'phải 90' }).click(); await sleep(400);
  check(await k.size() === '1000x1600', 'xoay phải: ' + await k.size());
  await k.tool('rotate'); await k.slide('Chỉnh thẳng', 10);
  const b = await page.locator('.it-canvas').boundingBox(), a = await page.locator('.engine-image').boundingBox();
  check(b.y >= a.y && b.y + b.height <= a.y + a.height + 1, 'xem trước khi xoay bị che mất góc ảnh');
  await k.apply();
  check(await k.size() === '1263x1749', 'xoay 10 độ: ' + await k.size());
  await k.end();
});

test('đổi kích thước ngay trên thanh ngang', async () => {
  const k = await open('phong-canh.jpg'), { page } = k;
  await k.tool('resize');
  await page.locator('.it-field input').first().fill('800');
  check(await page.locator('.it-field input').nth(1).inputValue() === '500', 'không giữ tỉ lệ');
  await page.keyboard.press('Enter');
  const s = await k.save();
  check(s.size === '800x500' && s.path === 'D:\\Gốc\\phong-canh.jpg' && s.dialog === '0', 'lưu sai: ' + JSON.stringify(s));
  await k.end();
});

test('Ctrl+S, đổi công cụ và mở trang Tệp tự áp dụng thao tác đang dở; Ctrl+Z bỏ thao tác dở', async () => {
  const k = await open('phong-canh.png'), { page } = k;
  await k.tool('adjust'); await k.slide('Thang xám', 100);
  check(await page.locator('.doc-strip .doc-tab.on.dirty, .doc-strip .doc-tab.on [class*=dirty], .doc-strip .doc-tab.on [class*=dot]').count() > 0 || /[●•*]/.test(await page.locator('.doc-strip .doc-tab.on').textContent()), 'đang chỉnh dở mà tệp chưa được đánh dấu chưa lưu');
  let s = await k.save();
  check(Math.abs(s.nw[0] - s.nw[1]) < 3 && s.size === '1600x1000', 'lưu mà mất phần đang chỉnh: ' + s.nw);
  await k.slide('Độ sáng', 40); await page.keyboard.press('Control+z'); await sleep(150);
  check(await page.locator('.it-act .btn.primary').isDisabled(), 'Ctrl+Z không bỏ thao tác dở');
  check(Math.abs((await k.px(0.01, 0.01))[0] - s.nw[0]) < 3, 'Ctrl+Z bỏ nhầm bước đã áp dụng');
  await k.tool('resize'); await page.locator('.it-chip', { hasText: /^50%$/ }).click(); await k.tool('view');
  check(await k.size() === '800x500', 'đổi công cụ không áp dụng: ' + await k.size());
  await k.tool('crop'); await k.drag(0, 0, 0.5, 0.5); await page.locator('.file-tab').click(); await page.locator('.backstage').waitFor(); await page.locator('.bs-back').click();
  check(/^40\dx25\d$/.test(await k.size()), 'mở trang Tệp không áp dụng vùng cắt: ' + await k.size());
  await k.end();
});

test('vẽ và gõ chữ thẳng lên ảnh', async () => {
  const k = await open('phong-canh.png'), { page } = k;
  for (const [i, id] of ['arrow', 'line', 'rect', 'ellipse', 'pen', 'marker'].entries()) { await k.tool(id); await page.locator('.it-swatch').nth(i).click(); await k.drag(0.1 + i * 0.12, 0.35, 0.18 + i * 0.12, 0.55); }
  const before = await k.px(0.5, 0.75);
  await page.mouse.click(700, 400); await sleep(100); // bấm mà không kéo: không vẽ gì
  await k.tool('text'); await page.locator('.it-swatch').nth(6).click();
  const b = await page.locator('.it-canvas').boundingBox();
  await page.mouse.click(b.x + b.width * 0.3, b.y + b.height * 0.7);
  await page.keyboard.type('Núi và mặt trời');
  await k.slide('Cỡ chữ', 60);
  check(await page.locator('.it-text').inputValue() === 'Núi và mặt trời', 'đổi cỡ chữ làm mất ô chữ');
  await k.shot('go-chu');
  await page.locator('.it-text').press('Enter'); await sleep(200);
  check(await page.locator('.it-text').count() === 0, 'Enter không đặt chữ');
  await k.shot('ve-va-chu');
  let undo = 0;
  while (!(await page.locator('.ribbon-body .big', { hasText: 'Hoàn tác' }).isDisabled()) && undo < 20) { await page.keyboard.press('Control+z'); await sleep(150); undo++; }
  check(undo === 7, `có ${undo} bước, phải là 7 (6 hình, 1 chữ)`);
  check(near(await k.px(0.5, 0.75), before, 90), 'hoàn tác hết mà ảnh vẫn khác');
  await k.end();
});

test('tách nền, giữ nét mực, khung ảnh', async () => {
  const k = await open('chu-ky.png'), { page } = k;
  await k.tool('background');
  await page.locator('.it-bar .btn.primary').click(); await sleep(200);
  check((await k.px(0.02, 0.02))[3] === 0, 'nền chưa trong suốt');
  await page.keyboard.press('Control+z'); await sleep(300);
  await page.locator('.it-bar .btn', { hasText: 'nét mực' }).click(); await sleep(200);
  check((await k.px(0.02, 0.02))[3] === 0, 'giữ nét mực: giấy chưa trong suốt');
  await page.keyboard.press('Control+z'); await sleep(300);
  await k.drag(0.02, 0.02, 0.02, 0.02);
  check((await k.px(0.02, 0.02))[3] === 0, 'bấm lên ảnh không xóa màu');
  await k.tool('style'); await page.locator('.it-chip', { hasText: 'Viền Dày' }).click(); await k.apply();
  check(await k.size() === '620x320', 'khung ảnh: ' + await k.size());
  await k.end();
});

test('thu phóng: vẽ đúng chỗ khi ảnh đang phóng to', async () => {
  const k = await open('phong-canh.png'), { page } = k;
  await page.locator('.ribbon-body .big', { hasText: '100%' }).click(); await k.tool('rect'); await page.locator('.it-swatch').nth(6).click(); await k.slide('Độ dày', 10);
  const a = await page.locator('.engine-image').boundingBox();
  await page.mouse.move(a.x + 200, a.y + 100); await page.mouse.down(); await page.mouse.move(a.x + 400, a.y + 250, { steps: 5 });
  const live = await page.evaluate(([x, y]) => { const c = document.querySelector('.it-ink'), r = c.getBoundingClientRect(); return [...c.getContext('2d').getImageData((x - r.x) * c.width / r.width, (y - r.y) * c.height / r.height, 1, 1).data]; }, [a.x + 300, a.y + 100]);
  await page.mouse.up();
  check(live[3] > 200 && near(live, [0, 0, 0]), 'nét đang kéo lệch chỗ bấm: ' + live);
  await sleep(200);
  const done = await page.evaluate(([x, y]) => { const c = document.querySelector('.it-canvas'), r = c.getBoundingClientRect(); return [[...c.getContext('2d').getImageData((x - r.x) * c.width / r.width, (y - r.y) * c.height / r.height, 1, 1).data], document.querySelector('.it-ink').width]; }, [a.x + 300, a.y + 100]);
  check(near(done[0], [0, 0, 0]) && done[1] === 1, 'nét đã vẽ không nằm đúng chỗ vừa kéo: ' + done);
  await k.end();
});

test('phóng to: cuộn tới được cả bốn góc, giữ chỗ đang nhìn, canvas không to hơn phần nhìn thấy', async () => {
  const k = await open('phong-canh.png'), { page } = k;
  await page.locator('.ribbon-body .big', { hasText: '100%' }).click(); await k.tool('pen'); await sleep(200);
  const mid = await page.evaluate(() => { const a = document.querySelector('.engine-image').getBoundingClientRect(), s = document.querySelector('.it-stage').getBoundingClientRect(); return [(a.x + a.width / 2 - s.x) / s.width, (a.y + a.height / 2 - s.y) / s.height]; });
  check(mid.every((v) => Math.abs(v - 0.5) < 0.03), 'phóng to bị nhảy khỏi giữa ảnh: ' + mid);
  for (const [name, x, y, color] of [['trên trái', 0, 0, RED], ['trên phải', 1, 0, GREEN], ['dưới trái', 0, 1, BLUE], ['dưới phải', 1, 1, [255, 0, 255]]]) {
    const got = await page.evaluate(async ([x, y]) => { const a = document.querySelector('.engine-image'); a.scrollTo(x * 1e5, y * 1e5); await new Promise((r) => setTimeout(r, 150));
      const s = document.querySelector('.it-stage').getBoundingClientRect(), b = a.getBoundingClientRect(), c = document.querySelector('.it-canvas'), q = c.getBoundingClientRect();
      const px = x ? s.right - 20 : s.left + 20, py = y ? s.bottom - 20 : s.top + 20;
      return { seen: px > b.left && px < b.right && py > b.top && py < b.bottom, c: [...c.getContext('2d').getImageData((px - q.x) * c.width / q.width, (py - q.y) * c.height / q.height, 1, 1).data], w: c.width, h: c.height }; }, [x, y]);
    check(got.seen, `không cuộn tới được góc ${name}`); check(near(got.c, color), `góc ${name} hiện sai màu ${got.c}`);
    check(got.w < 1500 || got.h < 1000, `canvas to bằng cả ảnh: ${got.w}x${got.h}`);
  }
  await k.end();
});

test('vẽ liền tay nhiều nét: đủ nét, đúng thứ tự, lưu ngay không mất nét cuối; hoàn tác quá các bước giữ sẵn', async () => {
  const k = await open('phong-canh.jpg'), { page } = k;
  await k.tool('line');
  const b = await page.locator('.it-canvas').boundingBox();
  for (let i = 0; i < 12; i++) { const y = b.y + 60 + i * 30; await page.mouse.move(b.x + 100, y); await page.mouse.down(); await page.mouse.move(b.x + 500, y, { steps: 2 }); await page.mouse.up(); }
  await page.keyboard.press('Control+s'); await page.waitForFunction(() => window.__saves.length > 0);
  const saved = await page.evaluate(async ([ys, h]) => { const im = new Image(); im.src = 'data:;base64,' + window.__saves.at(-1).data; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return ys.map((y) => [...g.getImageData(600, Math.round(y / h * im.height), 1, 1).data]); }, [Array.from({ length: 12 }, (_, i) => 60 + i * 30), b.height]);
  saved.forEach((c, i) => check(near(c, [229, 57, 53]), `tệp lưu thiếu nét ${i + 1}: ${c}`));
  await sleep(1200);
  let n = 0; while (!(await page.locator('.ribbon-body .big', { hasText: 'Hoàn tác' }).isDisabled()) && n < 20) { await page.keyboard.press('Control+z'); await sleep(120); n++; }
  check(n === 12, `có ${n} bước, phải là 12`);
  for (let i = 0; i < 12; i++) await page.keyboard.press('Control+y');
  await sleep(500);
  check(near(await k.px(0.4, (60 + 11 * 30) / b.height), [229, 57, 53]), 'làm lại hết mà thiếu nét cuối');
  await k.end();
});

test('JPG: sửa nhiều bước chỉ nén một lần từ ảnh đang sửa, lưu vẫn là JPG', async () => {
  const k = await open('phong-canh.jpg'), { page } = k;
  for (let i = 0; i < 4; i++) { await page.locator('.ribbon-body .big', { hasText: 'phải 90' }).click(); await sleep(350); }
  const s = await k.save();
  check(s.head.startsWith('\xff\xd8') && s.size === '1600x1000' && near(s.nw, RED), JSON.stringify(s));
  await k.end();
});

test('ảnh trong Bảng tính: sửa phủ lên trang đang mở, Xong thì trở lại trang tính', async () => {
  const k = await open('bao-gia.xlsx'), { page } = k;
  await sleep(1500);
  const c = await page.locator('.docwin canvas').first().boundingBox();
  for (const [x, y] of [[250, 150], [220, 200], [300, 180]]) { await page.mouse.click(c.x + x, c.y + y); await sleep(400); if (await page.locator('.sheet-picbar').count()) break; }
  check(await page.locator('.sheet-picbar').count(), 'không chọn được ảnh trên trang tính');
  // Góc ảnh trên trang tính: trước khi cắt là ô đỏ, cắt xong là nền trời; Ctrl+Z trả lại ô đỏ, Ctrl+Y cắt lại
  const corner = async () => {
    const shot = (await page.screenshot()).toString('base64');
    return page.evaluate(async ([d, x, y]) => { const im = new Image(); im.src = 'data:image/png;base64,' + d; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return [...g.getImageData(x, y, 1, 1).data]; }, [shot, 122, 248]);
  };
  check(near(await corner(), RED), 'không thấy ô đỏ ở góc ảnh trước khi sửa');
  await page.locator('.sheet-picbar .spb-btn', { hasText: 'Cắt' }).click();
  await page.locator('.ie-page .it-canvas').waitFor(); await sleep(200);
  await k.shot('bang-tinh');
  const strip = await page.locator('.ie-page .it-strip').boundingBox(); check(strip.x === 0, 'cột công cụ không ở bên trái');
  await k.drag(0.25, 0.25, 0.75, 0.75);
  await page.locator('.ie-head .btn.primary').click();
  await page.locator('.ie-page').waitFor({ state: 'detached' }); await sleep(1000);
  check(!near(await corner(), RED), 'cắt xong mà trên trang vẫn hiện hình cũ');
  await page.mouse.click(c.x + 900, c.y + 300); await sleep(200);
  await page.keyboard.press('Control+z'); await sleep(800); check(near(await corner(), RED), 'Ctrl+Z không trả lại ảnh cũ: ' + await corner());
  await page.keyboard.press('Control+y'); await sleep(800); check(!near(await corner(), RED), 'Ctrl+Y không cắt lại');
  await page.keyboard.press('Control+s');
  await page.waitForFunction(() => window.__saves.length > 0);
  const out = await JSZip.loadAsync(Buffer.from(await page.evaluate(() => window.__saves.at(-1).data), 'base64'));
  const media = Object.keys(out.files).filter((f) => /xl\/media\/.+/.test(f));
  const png = await out.file(media[0]).async('nodebuffer'), size = [png.readUInt32BE(16), png.readUInt32BE(20)];
  check(media.length === 1 && Math.abs(size[0] - 800) < 4 && Math.abs(size[1] - 500) < 4, `ảnh trong tệp lưu ra chưa được cắt: ${media} ${size}`);
  await k.shot('bang-tinh-xong');
  await k.end();
});

test('ảnh trong Bảng tính: nút nổi cạnh ảnh không đè lên trang Tệp và thẻ khác', async () => {
  const k = await open('bao-gia.xlsx'), { page } = k;
  await sleep(1500);
  const c = await page.locator('.docwin canvas').first().boundingBox();
  const pick = async () => { for (const [x, y] of [[250, 150], [220, 200], [300, 180]]) { await page.mouse.click(c.x + x, c.y + y); await sleep(400); if (await page.locator('.sheet-picbar').count()) return; } throw new Error('không chọn được ảnh trên trang tính'); };
  /** Số nút nổi của Univer đang hiện (Univer gắn thẳng vào body) */
  const floats = () => page.evaluate(() => [...document.querySelectorAll('.univer-fixed')].filter((e) => e.querySelector('svg') && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().x >= 0).length);
  /** Sửa nhanh, không phải mở trang sửa ảnh */
  const gray = async () => { await page.locator('.sheet-picbar .spb-btn', { hasText: 'Màu' }).click(); await page.locator('.spb-menu').getByText('Thang xám').click(); };
  const file = async () => { await page.locator('.file-btn, .file-tab, button:has-text("Tệp")').first().click(); await page.locator('.bs-back-ico').waitFor(); await sleep(400); };
  const back = async () => { await page.locator('.bs-back-ico').click(); await page.locator('.docwin canvas').first().waitFor(); await sleep(500); };
  // Lần chọn đầu Univer chưa để nút; từ lần sửa hoặc lần chọn thứ hai trở đi mới có
  await pick(); await gray(); await sleep(1000);
  await page.mouse.click(c.x + 700, c.y + 250); await sleep(300); await pick();
  for (let i = 0; i < 20 && await floats() === 0; i++) await sleep(150);
  check(await floats() === 1, 'không thấy nút nổi của Univer: bài thử này không còn kiểm được gì');
  await file(); await k.shot('nut-noi-trang-tep'); check(await floats() === 0, 'nút nổi đè lên trang Tệp');
  await back(); check(await page.locator('.sheet-picbar').count(), 'trở lại trang tính thì ảnh không còn được chọn');
  // Sang thẻ khác rồi trở lại
  await page.evaluate(([n, d]) => window.__fromShell({ type: 'open-file', name: n, path: 'D:\\Gốc\\' + n, data: d }), ['chu-ky.png', FILES['chu-ky.png']]);
  await page.waitForFunction(() => [...document.querySelectorAll('.statusbar')].some((e) => /600 × 300 px/.test(e.textContent))); await sleep(500);
  await k.shot('nut-noi-the-khac'); check(await floats() === 0, 'nút nổi đè lên thẻ khác');
  await page.locator('.doc-strip .doc-tab', { hasText: 'bao-gia' }).click(); await sleep(600);
  // Mở trang Tệp ngay khi ảnh còn đang được thay
  await pick(); await gray();
  await file(); await sleep(1200); check(await floats() === 0, 'mở trang Tệp ngay sau khi sửa ảnh: nút nổi đè lên');
  await back();
  // Phím Delete vẫn xóa ảnh đang chọn, và ô vẫn gõ được
  await page.keyboard.press('Delete'); await sleep(600);
  check(!(await page.locator('.sheet-picbar').count()), 'trở lại từ trang Tệp, phím Delete không xóa ảnh đang chọn');
  await page.mouse.click(c.x + 700, c.y + 200); await sleep(200); await page.keyboard.type('123'); await page.keyboard.press('Enter'); await sleep(300);
  await page.keyboard.press('Control+s');
  await page.waitForFunction(() => window.__saves.length > 0);
  const out = await JSZip.loadAsync(Buffer.from(await page.evaluate(() => window.__saves.at(-1).data), 'base64'));
  check(!Object.keys(out.files).some((f) => /xl\/media\/.+/.test(f)), 'ảnh đã xóa vẫn còn trong tệp lưu ra');
  check(/<v>123<\/v>/.test(await out.file('xl/worksheets/sheet1.xml').async('string')), 'không gõ được vào ô sau khi xóa ảnh');
  await k.end();
});

const queue = cases.filter((c) => c.name.includes(ONLY)), total = queue.length;
let failed = 0;
await Promise.all([1, 2].map(async () => {
  for (let c; (c = queue.shift());) {
    const t = Date.now();
    try { await c.fn(); console.log(`✓ ${c.name} (${Date.now() - t} ms)`); }
    catch (e) { failed++; console.log(`✗ ${c.name}: ${e.message.split('\nCall log')[0]}`); }
  }
}));
await browser.close(); web.close();
console.log(`\n${total - failed}/${total} ca đạt`);
process.exit(failed ? 1 : 0);
