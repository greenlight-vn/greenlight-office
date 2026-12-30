// Thu cac phan moi cua 1.4.49 tren app Windows that (WebView2), qua cong go loi. App phai dang mo san (chay-thu.ps1).
//   node kiem-1449.mjs --port 9365 --exe <GreenLightOffice.exe> --app <...\src\app> --pw <thu muc co node_modules\playwright-core> --out <thu muc anh va tep>
// Gom: sua anh ngay tren trang (menu ngang, cot cong cu ben trai, khong hop thoai), ve, cat, phong to, hoan tac, Ctrl+S ghi de tep goc;
// anh trong Bang tinh; muc Xuat PDF cua Van ban, Bang tinh, Trinh chieu, Anh. Doc lai chinh tep tren dia.
// Khong in, khong hop thoai Windows: lenh luu co hop thoai cua Xuat PDF duoc doi thanh ghi thang vao tep mau "cho xuat.pdf" da mo san
// (vo app chi cho ghi vao tep nguoi dung da mo). Vi vay hop thoai chon noi luu KHONG duoc thu o day. Tep mau nam trong --out\mau.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const port = arg('--port', '9365'), out = path.resolve(arg('--out', 'kq-1449')), app = path.resolve(arg('--app', '.')), pw = path.resolve(arg('--pw', app)), exe = arg('--exe', ''), match = arg('--match', 'greenlight.app/');
if (!exe) { console.error('Can --exe'); process.exit(2); }
const req = createRequire(path.join(app, 'package.json'));
const JSZip = req('jszip'), XLSX = req('xlsx'), PptxGenJS = req('pptxgenjs'), { PDFDocument } = req('pdf-lib');
const { chromium } = createRequire(path.join(pw, 'x.js'))('playwright-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const need = (c, m) => { if (!c) throw new Error(m); };
const dir = path.join(out, 'mau'); fs.mkdirSync(dir, { recursive: true });

const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
const page = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().includes(match));
if (!page) { console.error('Khong thay trang cua app'); process.exit(2); }
page.setDefaultTimeout(30000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.bringToFront().catch(() => {});
await page.locator('.titlebar').waitFor({ timeout: 60000 });
console.log('UA', await page.evaluate(() => navigator.userAgent));

/* ---------- Tep mau ---------- */
const N = { jpg: 'ảnh chụp 12MP.jpg', x: 'báo giá có ảnh.xlsx', w: 'văn bản.docx', p: 'trình chiếu.pptx', out: 'chỗ xuất.pdf' };
const f = (n) => path.join(dir, n);
// Bon goc bon mau de biet anh bi cat hay luu ra sao; nen co hat nhu anh chup
const draw = (w, h, type) => page.evaluate(([w, h, type]) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  const n = document.createElement('canvas'); n.width = n.height = 256; const nx = n.getContext('2d'), d = nx.createImageData(256, 256);
  for (let i = 0; i < d.data.length; i += 4) { d.data[i] = 80 + Math.random() * 60; d.data[i + 1] = 110 + Math.random() * 60; d.data[i + 2] = 140 + Math.random() * 60; d.data[i + 3] = 255; }
  nx.putImageData(d, 0, 0); g.fillStyle = g.createPattern(n, 'repeat'); g.fillRect(0, 0, w, h);
  const s = Math.round(w / 20); [['#ff0000', 0, 0], ['#00ff00', 1, 0], ['#0000ff', 0, 1], ['#ff00ff', 1, 1]].forEach(([k, x, y]) => { g.fillStyle = k; g.fillRect(x * (w - s), y * (h - s), s, s); });
  return c.toDataURL(type, 0.9).split(',')[1];
}, [w, h, type]);
fs.writeFileSync(f(N.jpg), Buffer.from(await draw(4000, 3000, 'image/jpeg'), 'base64'));
{
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Ảnh sản phẩm']]), 'Báo giá');
  const z = await JSZip.loadAsync(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PKG = 'http://schemas.openxmlformats.org/package/2006/relationships';
  z.file('xl/media/image1.png', await draw(1600, 1000, 'image/png'), { base64: true });
  z.file('xl/drawings/drawing1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><xdr:oneCellAnchor><xdr:from><xdr:col>1</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>2</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="3048000" cy="1905000"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Anh"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip xmlns:r="${REL}" r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="3048000" cy="1905000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`);
  z.file('xl/drawings/_rels/drawing1.xml.rels', `<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}/image" Target="../media/image1.png"/></Relationships>`);
  z.file('xl/worksheets/_rels/sheet1.xml.rels', `<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}/drawing" Target="../drawings/drawing1.xml"/></Relationships>`);
  z.file('xl/worksheets/sheet1.xml', (await z.file('xl/worksheets/sheet1.xml').async('string')).replace('</worksheet>', `<drawing xmlns:r="${REL}" r:id="rId1"/></worksheet>`));
  z.file('[Content_Types].xml', (await z.file('[Content_Types].xml').async('string')).replace('</Types>', '<Default Extension="png" ContentType="image/png"/><Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>'));
  fs.writeFileSync(f(N.x), await z.generateAsync({ type: 'nodebuffer' }));
  fs.copyFileSync(path.join(app, '..', 'onlyoffice', 'test', 'sample.docx'), f(N.w));
  const deck = new PptxGenJS(); for (const t of ['Trang một', 'Trang hai']) deck.addSlide().addText(t, { x: 1, y: 1, w: 6, h: 1 });
  fs.writeFileSync(f(N.p), Buffer.from(await deck.write({ outputType: 'nodebuffer' })));
  const pdf = await PDFDocument.create(); pdf.addPage([300, 300]); fs.writeFileSync(f(N.out), Buffer.from(await pdf.save()));
}

/* ---------- Cong cu ---------- */
let bad = 0;
const shot = (n) => page.screenshot({ path: path.join(out, n + '.png') }).catch(() => {});
const step = async (name, fn) => {
  try { const r = await fn(); console.log('PASS', name, r === undefined ? '' : JSON.stringify(r)); }
  catch (e) { bad++; console.log('FAIL', name, '-', String(e.message).split('\n')[0]); await shot('LOI-' + name.replace(/[^\w]+/g, '-').slice(0, 60)); }
};
const open = async (name) => {
  spawn(exe, [f(name)], { stdio: 'ignore', detached: true, env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '' } }).unref();
  await page.locator('.doc-strip .doc-tab.on', { hasText: name }).waitFor({ timeout: 60000 });
};
const win = () => page.locator('.docwin:visible');
/** Cho tep tren dia doi roi doc lai */
const changed = async (name, act, ms = 60000) => {
  const m = fs.statSync(f(name)).mtimeMs; await act();
  for (const end = Date.now() + ms; Date.now() < end && fs.statSync(f(name)).mtimeMs === m;) await sleep(100);
  need(fs.statSync(f(name)).mtimeMs !== m, 'tep tren dia khong doi: ' + name); await sleep(500);
  return fs.readFileSync(f(name));
};
const read = (buf, pts) => page.evaluate(async ([d, pts]) => { const im = new Image(); im.src = 'data:image/*;base64,' + d; await im.decode(); const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return { size: [c.width, c.height], px: pts.map(([x, y]) => [...g.getImageData(Math.min(c.width - 1, Math.floor(x * c.width)), Math.min(c.height - 1, Math.floor(y * c.height)), 1, 1).data].slice(0, 3)) }; }, [buf.toString('base64'), pts]);
const near = (a, b, t = 45) => a.every((v, i) => Math.abs(v - b[i]) <= t);
const size = async () => { await sleep(200); return (await win().locator('.statusbar').textContent()).match(/(\d+) × (\d+) px/).slice(1).map(Number); };
const big = (re) => win().locator('.ribbon-body .big', { hasText: re });
const tool = async (id) => { await win().locator(`.it-tool[data-tool="${id}"]`).click(); await win().locator('.it-canvas').waitFor(); await sleep(250); };
const noPopup = async () => need(await page.locator('.modal-back').count() === 0, 'co hop thoai hien len');
const drag = async (x0, y0, x1, y1) => {
  const b = await page.locator('.it-canvas:visible').boundingBox(), at = (x, y) => [b.x + b.width * x, b.y + b.height * y];
  await page.mouse.move(...at(x0, y0)); await page.mouse.down(); await page.mouse.move(...at((x0 + x1) / 2, (y0 + y1) / 2), { steps: 5 }); await page.mouse.move(...at(x1, y1), { steps: 5 }); await page.mouse.up(); await sleep(200);
};

/* ================= Sua anh tren trang ================= */
await step('Anh: mo tep la thay menu ngang day du va cot cong cu ben trai, khong hop thoai', async () => {
  await open(N.jpg);
  await page.waitForFunction(() => [...document.querySelectorAll('.statusbar')].some((e) => e.getClientRects().length && /4000 × 3000 px/.test(e.textContent)), null, { timeout: 45000 });
  await sleep(500); await noPopup();
  const vw = await page.evaluate(() => innerWidth), last = await win().locator('.ribbon-body .big').last().boundingBox(), strip = await win().locator('.it-strip').boundingBox(), area = await win().locator('.engine-image').boundingBox();
  need(last.x + last.width <= vw, 'menu ngang khong hien het');
  need(strip.x <= 1 && strip.x + strip.width <= area.x + 1, 'cot cong cu khong nam ben trai anh');
  const ids = await win().locator('.it-tool').evaluateAll((l) => l.map((e) => e.dataset.tool)); need(ids.length === 14, 'thieu cong cu: ' + ids);
  await shot('anh-1-mo');
  return { cuaSo: vw, congCu: ids.length };
});
await step('Anh: ve lien tay 5 hinh, luu ngay bang Ctrl+S: tep .jpg goc co du net, dung cho', async () => {
  for (const [i, id] of ['arrow', 'rect', 'ellipse', 'pen'].entries()) { await tool(id); await win().locator('.it-swatch').nth(0).click(); await drag(0.15 + i * 0.18, 0.3, 0.27 + i * 0.18, 0.45); await noPopup(); }
  await tool('line'); await win().locator('.it-swatch').nth(0).click();
  await win().locator('.it-slider input').first().fill('10');
  await drag(0.2, 0.75, 0.8, 0.75); await shot('anh-2-ve');
  const buf = await changed(N.jpg, () => page.keyboard.press('Control+s'));
  need(buf[0] === 0xff && buf[1] === 0xd8, 'khong con la JPG');
  const r = await read(buf, [[0.01, 0.01], [0.99, 0.99], [0.5, 0.75], [0.4, 0.75]]); fs.writeFileSync(path.join(out, 'anh-da-luu.jpg'), buf);
  need(r.size.join() === '4000,3000', 'sai co: ' + r.size);
  need(near(r.px[0], [255, 0, 0]) && near(r.px[1], [255, 0, 255]), 'goc anh sai mau: ' + r.px);
  need(near(r.px[2], [229, 57, 53], 60) && near(r.px[3], [229, 57, 53], 60), 'thieu duong thang vua ve: ' + r.px);
  return { byte: buf.length };
});
await step('Anh: hoan tac dung 5 buoc', async () => {
  let n = 0; while (!(await big(/Hoàn tác|Undo/).isDisabled()) && n < 12) { await page.keyboard.press('Control+z'); await sleep(200); n++; }
  need(n === 5, 'so buoc: ' + n);
});
await step('Anh: cat, roi hoan tac', async () => {
  await tool('crop'); await drag(0.25, 0.25, 0.75, 0.75); await shot('anh-3-cat'); await win().locator('.it-act .btn.primary').click();
  const s = await size(); need(Math.abs(s[0] - 2000) <= 12 && Math.abs(s[1] - 1500) <= 12, 'co sau khi cat: ' + s);
  await page.keyboard.press('Control+z'); need((await size()).join() === '4000,3000', 'hoan tac: ' + await size());
  await noPopup(); return s;
});
await step('Anh: phong to 100%, cuon toi ca bon goc, ve dung cho', async () => {
  await big('100%').click(); await tool('pen'); await sleep(300);
  for (const [x, y, k] of [[0, 0, [255, 0, 0]], [1, 0, [0, 255, 0]], [0, 1, [0, 0, 255]], [1, 1, [255, 0, 255]]]) {
    const c = await page.evaluate(async ([x, y]) => { const v = (s) => [...document.querySelectorAll(s)].find((e) => e.getClientRects().length); const a = v('.engine-image'); a.scrollTo(x * 1e5, y * 1e5); await new Promise((r) => setTimeout(r, 300));
      const s = v('.it-stage').getBoundingClientRect(), b = a.getBoundingClientRect(), c = v('.it-canvas'), q = c.getBoundingClientRect(), px = x ? s.right - 20 : s.left + 20, py = y ? s.bottom - 20 : s.top + 20;
      if (!(px > b.left && px < b.right && py > b.top && py < b.bottom)) return null; return [...c.getContext('2d').getImageData((px - q.x) * c.width / q.width, (py - q.y) * c.height / q.height, 1, 1).data].slice(0, 3); }, [x, y]);
    need(c && near(c, k), `goc ${x},${y}: ${c}`);
  }
  await shot('anh-4-phong-to');
  await win().locator('.it-tool[data-tool="view"]').click();
});

/* ================= Anh trong Bang tinh ================= */
await step('Bang tinh: cat anh ngay tren trang dang mo, Xong, Ctrl+S: anh trong tep da duoc cat', async () => {
  await open(N.x);
  await page.waitForFunction(() => [...document.querySelectorAll('.docwin canvas')].some((c) => c.getBoundingClientRect().height > 200), null, { timeout: 90000 }); await sleep(2500);
  const c = await page.evaluate(() => { const r = [...document.querySelectorAll('.docwin canvas')].map((e) => e.getBoundingClientRect()).filter((r) => r.height > 200).sort((a, b) => b.width * b.height - a.width * a.height)[0]; return { x: r.x, y: r.y }; });
  for (const [x, y] of [[250, 150], [220, 200], [300, 180]]) { await page.mouse.click(c.x + x, c.y + y); await sleep(600); if (await page.locator('.sheet-picbar').count()) break; }
  need(await page.locator('.sheet-picbar').count(), 'khong chon duoc anh');
  await page.locator('.sheet-picbar .spb-btn', { hasText: /Cắt|Crop/ }).click(); await page.locator('.ie-page .it-canvas').waitFor(); await sleep(400); await noPopup();
  need((await page.locator('.ie-page .it-strip').boundingBox()).x <= 1, 'cot cong cu khong o ben trai');
  await drag(0.25, 0.25, 0.75, 0.75); await shot('bang-tinh-1-cat');
  await page.locator('.ie-head .btn.primary').click(); await page.locator('.ie-page').waitFor({ state: 'detached' }); await sleep(1200); await shot('bang-tinh-2-xong');
  const z = await JSZip.loadAsync(await changed(N.x, () => page.keyboard.press('Control+s'))), m = Object.keys(z.files).filter((k) => /xl\/media\/.+/.test(k));
  need(m.length === 1, 'so anh trong tep: ' + m); const r = await read(await z.file(m[0]).async('nodebuffer'), []);
  need(Math.abs(r.size[0] - 800) < 9 && Math.abs(r.size[1] - 500) < 9, 'anh trong tep chua duoc cat: ' + r.size); return r.size;
});

/* ================= Xuat PDF ================= */
await step('chuan bi: mo tep PDF lam cho ghi', async () => {
  await open(N.out); await page.locator('.pdf-page canvas').first().waitFor({ timeout: 45000 });
  need(await page.evaluate((to) => {
    const wv = window.chrome.webview, real = wv.postMessage.bind(wv); window.__xuat = [];
    const u = new TextEncoder().encode(to), p64 = btoa(String.fromCharCode(...u));
    const hook = (m) => { let s = String(m); if (/"type":"disk-save"/.test(s.slice(0, 80))) { const d = JSON.parse(s); if (d.dialog === '1') { window.__xuat.push(new TextDecoder().decode(Uint8Array.from(atob(d.name64), (c) => c.charCodeAt(0)))); d.path64 = p64; d.dialog = '0'; s = JSON.stringify(d); } } real(s); };
    wv.postMessage = hook; return wv.postMessage === hook;
  }, f(N.out)), 'WebView2 khong cho thay postMessage: khong thu duoc Xuat PDF ma khong mo hop thoai');
});
const exportPdf = async (name, fileTab, pages) => {
  const orig = fs.readFileSync(f(name)), n = await page.evaluate(() => window.__xuat.length);
  await fileTab.click(); await page.locator('.backstage .bs-item').first().waitFor();
  await shot('xuat-pdf-' + name.split('.').pop());
  const t0 = Date.now(), buf = await changed(N.out, () => page.locator('.backstage .bs-item', { hasText: /Xuất PDF|Export to PDF/ }).click(), 120000), ms = Date.now() - t0;
  await page.locator('.backstage').waitFor({ state: 'detached' });
  const asked = await page.evaluate((n) => window.__xuat.slice(n), n), want = name.replace(/\.[^.]+$/, '.pdf');
  need(asked.length === 1 && asked[0] === want, 'ten de nghi: ' + asked);
  need(buf.subarray(0, 4).toString() === '%PDF', 'khong phai PDF'); fs.writeFileSync(path.join(out, 'xuat-' + name.split('.').pop() + '.pdf'), buf);
  const got = (await PDFDocument.load(buf)).getPageCount(); need(pages ? got === pages : got > 0, 'so trang: ' + got);
  need(fs.readFileSync(f(name)).equals(orig), 'tep goc bi doi');
  need((await page.locator('.doc-strip .doc-tab.on .tab-name').textContent()).includes(name), 'the bi doi ten');
  return { trang: got, byte: buf.length, ms };
};
const toTab = async (name) => { await page.locator('.doc-strip .doc-tab', { hasText: name }).click(); await sleep(600); return win().locator('.file-tab').first(); };
await step('Xuat PDF: Anh', async () => exportPdf(N.jpg, await toTab(N.jpg), 1));
await step('Xuat PDF: Bang tinh', async () => exportPdf(N.x, await toTab(N.x), 1));
await step('Xuat PDF: Van ban', async () => {
  await open(N.w); await page.waitForFunction(() => [...document.querySelectorAll('.oo-wrap')].some((w) => w.getAttribute('data-ready') === '1' && w.getClientRects().length > 0), null, { timeout: 120000 }); await sleep(1500);
  return exportPdf(N.w, win().locator('.file-tab').first());
});
await step('Xuat PDF: Trinh chieu', async () => {
  await open(N.p);
  const sl = await (await page.locator('.slides-main:visible iframe').first().elementHandle({ timeout: 45000 })).contentFrame();
  await sl.waitForFunction(() => !!window.slidesAi && !document.body.inert && document.querySelector('#frame').style.visibility === 'visible' && document.querySelectorAll('#frame .obj').length > 0, null, { timeout: 45000, polling: 100 }); await sleep(800);
  return exportPdf(N.p, sl.locator('#tabs button').first(), 2);
});
await step('Xuat PDF: muc bi mo o tep PDF', async () => {
  await (await toTab(N.out)).click(); await page.locator('.backstage .bs-item').first().waitFor();
  need(await page.locator('.backstage .bs-item', { hasText: /Xuất PDF|Export to PDF/ }).isDisabled(), 'muc van bam duoc'); await page.locator('.bs-back').click();
});
await step('khong co loi ma tren trang', async () => need(!errs.length, errs.slice(0, 3).join(' | ')));
console.log(bad ? `CO ${bad} LOI` : 'DAT HET');
await browser.close().catch(() => {});
process.exit(bad ? 1 : 0);
