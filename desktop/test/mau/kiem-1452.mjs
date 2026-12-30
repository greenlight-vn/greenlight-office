// Thu phan moi cua 1.4.52 tren app that (Windows: WebView2; Linux: Electron), qua cong go loi. App phai dang mo san voi ho so MOI (chay-thu.ps1 -Xoa 1).
//   node kiem-1452.mjs --port 9371 --exe <app> --app <...\src\app> --pw <thu muc co node_modules\playwright-core> --out <thu muc anh va tep>
// Gom: may moi mo ra tieng Viet; 10 mau van ban hanh chinh o trang Moi; Van ban moi theo Nghi dinh 30; cong thuc =ROUND(A1;0), so kieu Viet Nam, Xuat PDF bang tinh;
// khung ONLYOFFICE trong Thong tin ung dung. Khong mo hop thoai cua he thong, khong in.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const port = arg('--port', '9371'), out = path.resolve(arg('--out', 'kq-1452')), app = path.resolve(arg('--app', '.')), pw = path.resolve(arg('--pw', app)), exe = arg('--exe', ''), match = arg('--match', 'greenlight.app/');
if (!exe) { console.error('Can --exe'); process.exit(2); }
const req = createRequire(path.join(app, 'package.json')), XLSX = req('xlsx');
const { chromium } = createRequire(path.join(pw, 'x.js'))('playwright-core');
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, what, ms = 60000) => { for (const end = Date.now() + ms; ;) { let v; try { v = await fn(); } catch { v = false; } if (v) return v; if (Date.now() > end) throw new Error('cho qua lau: ' + what); await sleep(150); } };
const need = (ok, what) => { if (!ok) throw new Error(what); };
const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
const page = browser.contexts().flatMap((c) => c.pages()).find((x) => x.url().includes(match));
if (!page) { console.error('Khong thay trang cua app'); process.exit(2); }
page.setDefaultTimeout(30000); await page.locator('.titlebar').waitFor({ timeout: 60000 });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
let bad = 0, shots = 0;
const step = async (name, fn) => {
  try { const v = await fn(); console.log('PASS', name, v == null ? '' : JSON.stringify(v)); }
  catch (e) { bad++; console.log('FAIL', name, '-', String(e.message).split('\n')[0]); await page.screenshot({ path: path.join(out, `LOI-${bad}.png`) }).catch(() => {}); }
};
const shot = (n) => page.screenshot({ path: path.join(out, `${++shots}-${n}.png`) });
const home = async () => { await page.locator('.doc-tab.home').click(); await sleep(200); };
const nav = (label) => page.locator('.bs-item:visible', { hasText: label }).first().click();
const wordReady = () => page.evaluate(() => [...document.querySelectorAll('.oo-wrap')].some((e) => e.getAttribute('data-ready') === '1' && e.getClientRects().length > 0));
const frame = async () => (await page.locator('.oo-host iframe:visible').first().elementHandle()).contentFrame();

await step('may moi mo ra giao dien tieng Viet', async () => {
  need(await page.evaluate(() => localStorage.getItem('gl.lang')) == null, 'ho so cua ban thu khong moi: da co gl.lang');
  await page.locator('.bs-item', { hasText: 'Tổng quan' }).first().waitFor({ timeout: 10000 });
});
const MAU = [['Công văn', 'V/v'], ['Quyết định', '/QĐ-'], ['Tờ trình', '/TTr-'], ['Thông báo', '/TB-'], ['Báo cáo', '/BC-'], ['Kế hoạch', '/KH-'], ['Biên bản họp', '/BB-'], ['Giấy mời', '/GM-'], ['Giấy giới thiệu', '/GGT-'], ['Giấy nghỉ phép', '/GNP-']];
await step('trang Moi co du 10 mau van ban hanh chinh', async () => {
  await home(); await nav('Mới');
  const got = await page.locator('.new-tiles').nth(1).locator('.tile-label').allTextContents();
  need(JSON.stringify(got) === JSON.stringify(MAU.map((m) => m[0])), 'danh sach: ' + got.join(', '));
  await shot('trang-moi');
});
for (const [name, sign] of MAU) await step('mau ' + name, async () => {
  await home(); await nav('Mới');
  await page.locator('.new-tiles').nth(1).locator('.tile', { hasText: name }).click();
  await page.locator('.doc-strip .doc-tab.on', { hasText: name }).waitFor();
  await until(wordReady, 'van ban ' + name, 120000); await sleep(900);
  const r = await (await frame()).evaluate(() => {
    const a = window.Asc?.editor ?? window.editor; a.asc_EditSelectAll(); const text = a.asc_GetSelectedText(false) ?? ''; a.asc_RemoveSelection?.();
    return { trang: a.getCountPages(), text };
  }).catch((e) => ({ trang: 0, text: '', loi: String(e.message).split('\n')[0] }));
  need(r.trang === 1, 'so trang ' + JSON.stringify(r).slice(0, 200));
  for (const s of ['CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', 'Độc lập - Tự do - Hạnh phúc', 'Nơi nhận:', sign]) need(r.text.includes(s), 'thieu ' + s);
  need(!(await page.locator('.doc-strip .doc-tab.on .tab-name').innerText()).includes('●'), 'vua mo da bao chua luu');
  await shot('mau-' + name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/\W+/g, '-').toLowerCase());
  await page.locator('.doc-strip .doc-tab.on .x').click(); await until(async () => !(await page.locator('.doc-strip .doc-tab', { hasText: name }).count()), 'dong the');
});
await step('go vao mau thi bao chua luu, dong thi hoi luu', async () => {
  await home(); await nav('Mới'); await page.locator('.new-tiles').nth(1).locator('.tile', { hasText: 'Công văn' }).click();
  await until(wordReady, 'van ban', 120000); await sleep(1200);
  const h = await page.locator('.oo-host iframe:visible').first().elementHandle(), b = await h.boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.55); await page.keyboard.type('Kính đề nghị', { delay: 25 });
  await until(async () => (await page.locator('.doc-strip .doc-tab.on .tab-name').innerText()).includes('●'), 'dau chua luu', 15000);
  await page.locator('.doc-strip .doc-tab.on .x').click(); await page.locator('.modal .btn', { hasText: 'Không lưu' }).click();
});
await step('Van ban moi: A4, le 2 2 3 2 cm, Times New Roman 13', async () => {
  await home(); await nav('Mới'); await page.locator('.new-tiles').first().locator('.tile').first().click();
  await until(wordReady, 'van ban', 120000); await sleep(1500);
  const f = await frame(), tb = f.locator('#slot-field-fontname input, .combobox.fonts input').first();
  need(await tb.inputValue() === 'Times New Roman', 'phong ' + await tb.inputValue());
  const mm = await f.evaluate(() => { const s = (window.Asc?.editor ?? window.editor).asc_GetSectionProps(); return [s.get_W(), s.get_H(), s.get_TopMargin(), s.get_BottomMargin(), s.get_LeftMargin(), s.get_RightMargin()].map((x) => Math.round(x)); });
  need(JSON.stringify(mm) === '[210,297,20,20,30,20]', 'khổ, lề ' + mm); await shot('van-ban-moi');
  await page.locator('.doc-strip .doc-tab.on .x').click(); return mm;
});
/* Bang tinh: tep mau mo bang app, cong thuc go tay, Xuat PDF */
const file = path.join(out, 'so viet nam.xlsx'), pdf = path.join(out, 'so viet nam.pdf'); fs.rmSync(pdf, { force: true });
{ const ws = XLSX.utils.aoa_to_sheet([[1234.567, 2.5]]); ws.A1.z = '#,##0.00'; ws['!cols'] = [{ wch: 16 }, { wch: 16 }, { wch: 16 }]; const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Trang 1'); fs.writeFileSync(file, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })); }
await step('Bang tinh: go =ROUND(A1;0), =ROUND(1234,567;2), 12,5; Ctrl+S ghi dung', async () => {
  spawn(exe, [file], { stdio: 'ignore', detached: true, env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '' } }).unref();
  await page.locator('.doc-strip .doc-tab.on', { hasText: 'so viet nam.xlsx' }).waitFor({ timeout: 60000 });
  const c = await until(() => page.evaluate(() => { const c = [...document.querySelectorAll('.sheet-wrap canvas')].map((e) => e.getBoundingClientRect()).find((r) => r.height > 200); return c && window.__glUniver?.getActiveWorkbook?.() ? { x: c.x, y: c.y } : c ? { x: c.x, y: c.y } : null; }), 'bang tinh', 60000);
  await sleep(2500);
  await page.mouse.click(c.x + 86, c.y + 28); await sleep(400); await page.keyboard.press('ArrowDown'); await sleep(300); // A1 roi A2
  for (const v of ['=ROUND(A1;0)', '=ROUND(1234,567;2)', '12,5']) { await page.keyboard.type(v, { delay: 30 }); await page.keyboard.press('Enter'); await sleep(500); }
  await sleep(800); await shot('bang-tinh');
  const t0 = fs.statSync(file).mtimeMs; await page.keyboard.press('Control+s');
  await until(() => fs.statSync(file).mtimeMs > t0, 'ghi de tep', 30000); await sleep(800);
  const ws = XLSX.read(fs.readFileSync(file), { cellFormula: true }).Sheets['Trang 1'], cells = Object.fromEntries(Object.entries(ws).filter(([k]) => /^[A-C]\d+$/.test(k)).map(([k, x]) => [k, x.f ? `=${x.f} -> ${x.v}` : x.v]));
  const all = JSON.stringify(cells);
  need(/=ROUND\(A1,0\) -> 1235/.test(all), 'ROUND(A1;0): ' + all); need(/=ROUND\(1234\.567,2\) -> 1234\.57/.test(all), 'so thap phan: ' + all); need(/:12\.5[,}]/.test(all), '12,5: ' + all);
  return cells;
});
await step('Xuat PDF bang tinh qua loi: so kieu Viet Nam 1.234,57', async () => {
  // Goi thang bo chuyen doi cua vo app (cung duong voi In va Xuat PDF), khong mo hop thoai chon noi luu
  const data = [...fs.readFileSync(file)];
  const b64 = await page.evaluate(async (d) => { const base = window.__GL_ONLYOFFICE__.replace(/\/*$/, '/'); const r = await fetch(base + 'gl/convert?to=pdf&name=' + encodeURIComponent('so.xlsx'), { method: 'POST', body: new Uint8Array(d) }); if (!r.ok) throw new Error('HTTP ' + r.status); const u = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); }, data);
  fs.writeFileSync(pdf, Buffer.from(b64, 'base64'));
  const { getDocument } = await import('file://' + path.join(app, 'node_modules/pdfjs-dist/legacy/build/pdf.mjs').replace(/\\/g, '/'));
  const doc = await getDocument({ data: new Uint8Array(fs.readFileSync(pdf)), verbosity: 0 }).promise, text = (await (await doc.getPage(1)).getTextContent()).items.map((i) => i.str).join('');
  need(text.includes('1.234,57') && text.includes('2,5'), 'chu trong PDF: ' + text.slice(0, 200)); return text.slice(0, 80);
});
await step('Tuy chon: phien ban 1.4.52, khung ONLYOFFICE', async () => {
  await home(); await nav('Tùy chọn'); const t = await page.locator('.about-box').innerText(); await shot('tuy-chon');
  need(/1\.4\.52/.test(t), 'phien ban'); need(/ONLYOFFICE Docs 10\./.test(t), 'loi soan thao'); need(t.includes('ONLYOFFICE is a trademark of Ascensio System SIA.'), 'nhan hieu'); need(!t.includes('Bản này không có ONLYOFFICE'), 'cau cua ban web');
});
// chay-thu.ps1 ghi server.txt la mot dia chi khac may chu that, giong may con giu dia chi cu cua ban 1.4.0. Goi thu la mot tep .json nho kem ma sai: vo tai ve, bao sai ma, khong chay gi
if (process.platform === 'win32') await step('tu cap nhat: server.txt cu van nhan goi tu may chu chinh thuc, goi tu noi khac bi tu choi', async () => {
  const ask = (url) => page.evaluate((u) => new Promise((ok) => {
    const w = window.chrome.webview, on = (e) => { const m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; if (m?.type === 'update-error') { w.removeEventListener('message', on); ok(m.message); } };
    w.addEventListener('message', on); setTimeout(() => ok('khong tra loi'), 40000);
    w.postMessage(JSON.stringify({ type: 'install-update', version: '1.4.99', sha256: 'a'.repeat(64), url: u }));
  }), url);
  const la = await ask('https://vi-du.invalid/api/update/download'), that = await ask('https://office.greenlight.com.vn/site/linux.json');
  need(la === 'Invalid update address', 'goi tu noi khac: ' + la); need(that === 'Package checksum does not match', 'goi tu may chu chinh thuc: ' + that); return { la, that };
});
await step('khong co loi ma tren trang', async () => need(!errs.length, errs.join(' | ')));
console.log(bad ? `CO ${bad} LOI` : 'DAT HET');
await browser.close().catch(() => {});
process.exit(bad ? 1 : 0);
