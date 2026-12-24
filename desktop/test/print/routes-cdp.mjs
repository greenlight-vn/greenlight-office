// Thu cac loi In tren app Windows that (WebView2), qua cong go loi: moi nut In, Ctrl+P, nut In cua trinh soan Van ban va
// Trinh chieu deu phai mo trang In cua app (Tep > In), khong loi nao goi hop thoai in cua trinh duyet / he thong.
// Ban chay khong can Windows (gia lap vo app, day du hon): app/test/print-routes.mjs
//
// 1. Mo app co cong go loi (dong app dang chay truoc):
//      set WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333
//      GreenLightOffice.exe
// 2. node routes-cdp.mjs --port 9333 --app <...\src\app> --pw <thu muc co node_modules\playwright-core> --out <thu muc anh>
//
// Khong in ra giay va khong mo hop thoai nao: script chi bam cac nut In roi xem app co mo trang In cua minh khong.
// Neu mot loi In van goi hop thoai in cua he thong, script chan lai (go khung in an truoc khi no kip goi print()) va bao FAIL.
// Script tu mo 2 tep mau va 1 bai trinh chieu moi, xong thi dong lai (the nao bi danh dau chua luu thi de nguyen).
// Khong tu dong duoc: muc "In" o menu chuot phai cua WebView2 va viec in that ra may in. Xem README.md cung thu muc.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const port = arg('--port', '9333'), out = path.resolve(arg('--out', 'anh-in')), app = path.resolve(arg('--app', '.')), pw = path.resolve(arg('--pw', app)), match = arg('--match', 'greenlight.app/');
const { PDFDocument, StandardFonts } = createRequire(path.join(app, 'package.json'))('pdf-lib');
const { chromium } = createRequire(path.join(pw, 'x.js'))('playwright-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(out, { recursive: true });
const dir = path.join(out, 'mau'); fs.mkdirSync(dir, { recursive: true });
const pdf = await PDFDocument.create(); const font = await pdf.embedFont(StandardFonts.Helvetica);
for (let i = 1; i <= 3; i++) pdf.addPage([595.28, 841.89]).drawText('Trang in thu ' + i, { x: 72, y: 720, size: 28, font });
const pdfFile = path.join(dir, 'In thử 3 trang.pdf'); fs.writeFileSync(pdfFile, await pdf.save());
const docxFile = path.join(dir, 'In thử văn bản.docx'); fs.copyFileSync(path.join(app, '..', 'onlyoffice', 'test', 'sample.docx'), docxFile);

const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
const page = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().includes(match));
if (!page) { console.error('Khong thay trang cua app'); process.exit(2); }
page.setDefaultTimeout(15000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
let bad = 0, skipped = 0;
const shot = (name) => page.screenshot({ path: path.join(out, name + '.png') }).catch(() => {});
const need = (c, m) => { if (!c) throw new Error(m); };
class Skip extends Error {}
const step = async (name, fn) => {
  try { const r = await fn(); console.log('PASS', name, r === undefined ? '' : JSON.stringify(r)); }
  catch (e) {
    if (e instanceof Skip) { skipped++; console.log('BO QUA', name, '-', e.message); return; }
    bad++; console.log('FAIL', name, '-', String(e.message).split('\n')[0]); await shot('LOI-' + name.replace(/[^\w]+/g, '-').slice(0, 60));
  }
  // Buoc hong co the de trang Tep dang mo: dong lai de buoc sau chay tiep
  if (await page.locator('.backstage').count()) { await page.keyboard.press('Escape').catch(() => {}); await sleep(400); if (await page.locator('.backstage').count()) await page.locator('.bs-back').click().catch(() => {}); }
};

/* Chan va dem moi loi goi hop thoai in cua trinh duyet o trang chinh:
   - printPdf() cua app: khung an <iframe src="blob:..."> gan vao body roi goi print() khi nap xong -> go khung truoc khi nap
   - window.print() goi thang */
await page.evaluate(() => {
  if (window.__glRoute) return;
  const st = window.__glRoute = { sys: 0, printed: 0, keys: [], print: window.print };
  window.print = () => { st.printed++; };
  st.mo = new MutationObserver((ms) => {
    for (const m of ms) for (const n of m.addedNodes) if (n.nodeName === 'IFRAME' && n.parentNode === document.body && String(n.getAttribute('src') || '').startsWith('blob:')) { st.sys++; n.remove(); }
  });
  st.mo.observe(document.body, { childList: true });
  // Ctrl+P / Ctrl+Shift+P: sau khi app xu ly xong, app co chan hanh vi mac dinh (mo hop thoai in) cua trinh duyet khong
  st.key = (e) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'p') setTimeout(() => st.keys.push({ shift: e.shiftKey, prevented: e.defaultPrevented }), 0); };
  window.addEventListener('keydown', st.key, true);
});
const state = () => page.evaluate(() => ({ sys: window.__glRoute.sys, printed: window.__glRoute.printed }));
const keys = async () => { await sleep(200); return page.evaluate(() => window.__glRoute.keys.splice(0)); };
let seen = await state();
/** Tu lan kiem truoc toi gio khong co loi goi hop thoai in nao cua trinh duyet */
const noSystem = async (what) => {
  await sleep(300);
  const now = await state(), d = { khungInPdf: now.sys - seen.sys, print: now.printed - seen.printed };
  seen = now;
  need(d.khungInPdf === 0 && d.print === 0, `${what}: app van goi hop thoai in cua trinh duyet ${JSON.stringify(d)}`);
};
const printPage = page.locator('.backstage .print-page');
const expectPrint = async (what) => {
  await printPage.waitFor({ timeout: 45000 }).catch(() => { throw new Error(`${what}: trang In cua app khong hien`); });
  need(await page.locator('.bs-item.on:has(svg[data-command="print"])').count() === 1, `${what}: muc In o trang Tep chua duoc chon`);
};
const back = async () => { await page.locator('.bs-back').click(); await page.locator('.backstage').waitFor({ state: 'detached' }); };
const openFile = (f) => page.locator('input[type=file][multiple]').first().setInputFiles(f);
const qatPrint = page.locator('.qat-btn:has(svg[data-command="print"]):visible').first();
/** Lenh "print-request": vo app gui khi chon muc In o menu chuot phai. O day chi thu phan giao dien (tu phat su kien) */
const printRequest = () => page.evaluate(() => {
  const wv = window.chrome && window.chrome.webview;
  if (!wv || typeof wv.dispatchEvent !== 'function') return false;
  wv.dispatchEvent(new MessageEvent('message', { data: { type: 'print-request' } }));
  return true;
});

console.log('UA', await page.evaluate(() => navigator.userAgent));
await page.bringToFront().catch(() => {});
const tabs = page.locator('.doc-strip .doc-tab');
const had = await tabs.count();

/* ================= PDF ================= */
await step('PDF: mo tep mau', async () => {
  await openFile(pdfFile);
  await page.locator('.pdf-page canvas').first().waitFor({ timeout: 30000 });
  await sleep(500);
});
let printer = null;
await step('PDF: nut In tren thanh Truy nhap Nhanh', async () => {
  await qatPrint.click();
  await expectPrint('nut In (QAT)');
  await page.locator('.print-preview .pdf-page').first().waitFor({ timeout: 30000 });
  await noSystem('nut In (QAT)');
  // Ten may in dang chon (may khong co may in nao thi bo trong)
  await page.waitForFunction(() => !!document.querySelector('.print-left .pcard-txt b')?.textContent, null, { timeout: 15000 }).catch(() => {});
  printer = await page.evaluate(() => document.querySelector('.print-left .pcard-txt b')?.textContent ?? null);
  await shot('in-1-pdf-trang-in');
  await back();
  return { mayIn: printer };
});
await step('PDF: nut In o the Trang dau', async () => {
  await page.locator('.ribbon .big:has(svg[data-command="print"]):visible').first().click();
  await expectPrint('nut In (Trang dau)');
  await noSystem('nut In (Trang dau)');
  await back();
});
await step('PDF: Ctrl+P va Ctrl+F2', async () => {
  for (const k of ['Control+p', 'Control+F2']) {
    await page.locator('.pdf-page').first().click({ position: { x: 20, y: 20 } });
    await page.keyboard.press(k);
    await expectPrint(k);
    await noSystem(k);
    await back();
  }
  const ks = await keys();
  need(ks.length === 1 && ks[0].prevented, 'Ctrl+P chua bi chan, WebView2 se mo hop thoai in: ' + JSON.stringify(ks));
});
await step('PDF: Ctrl+Shift+P (hop thoai in cua he thong) bi chan, khong mo gi', async () => {
  await page.locator('.pdf-page').first().click({ position: { x: 20, y: 20 } });
  await page.keyboard.press('Control+Shift+p');
  const ks = await keys();
  need(ks.length === 1 && ks[0].shift && ks[0].prevented, 'Ctrl+Shift+P chua bi chan: ' + JSON.stringify(ks));
  need(await page.locator('.backstage').count() === 0, 'Ctrl+Shift+P khong duoc mo trang Tep');
  await noSystem('Ctrl+Shift+P');
});
await step('PDF: lenh "print-request" cua vo app (muc In o menu chuot phai) mo trang In', async () => {
  if (!await printRequest()) throw new Skip('chrome.webview khong cho tu phat su kien: thu bang tay (chuot phai > In)');
  await expectPrint('print-request');
  await noSystem('print-request');
  await back();
});
await step('PDF: lien ket "In bang hop thoai cua he thong" van con tren trang In', async () => {
  await qatPrint.click();
  await expectPrint('nut In (QAT)');
  const n = await page.locator('.print-left .printer-acts + .pcard-links button.link').count();
  await back();
  need(n === 1, 'khong thay lien ket In bang hop thoai cua he thong (' + n + ')');
});

/* ================= Van ban (trinh soan ONLYOFFICE) ================= */
let oo = null;
await step('Van ban: mo tep mau bang trinh soan', async () => {
  await openFile(docxFile);
  await page.waitForFunction(() => [...document.querySelectorAll('.oo-wrap')].some((w) => w.getAttribute('data-ready') && w.getBoundingClientRect().width > 0) || !!document.querySelector('.docwin:not(.oo-doc) .ProseMirror'), null, { timeout: 120000 });
  if (!await page.locator('.docwin.oo-doc:visible').count()) throw new Skip('tep Van ban khong mo bang loi ONLYOFFICE (may nay khong co loi?)');
  oo = await (await page.locator('.docwin.oo-doc:visible .oo-host iframe').first().elementHandle({ timeout: 30000 })).contentFrame();
  await oo.waitForFunction(() => !!(window.DE && window.Asc && window.Asc.editor), null, { timeout: 60000 });
  await oo.locator('#id-toolbar-btn-print').waitFor({ timeout: 30000 });
  await sleep(1500);
});
let hooked = false;
await step('Van ban: shim.js moi da duoc nap (lenh In cua trinh soan duoc chuyen ra app)', async () => {
  if (!oo) throw new Skip('khong co trinh soan');
  const h = await oo.evaluate(() => {
    const d = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'src');
    return { khungIn: /id-print-frame/.test(String(d && d.set)), print: /notifyHost/.test(String(window.print)) };
  });
  hooked = h.khungIn && h.print;
  need(hooked, 'WebView2 dang dung shim.js cu (chua nang glRev hoac chua chay fetch.mjs --platform win): ' + JSON.stringify(h));
  return h;
});
await step('Van ban: nut In tren thanh cong cu cua trinh soan', async () => {
  if (!oo) throw new Skip('khong co trinh soan');
  // shim cu thi nut nay mo hop thoai in that cua he thong va treo script: khong bam
  if (!hooked) throw new Skip('shim.js cu, khong bam de tranh mo hop thoai in that');
  await oo.locator('#id-toolbar-btn-print').click();
  await expectPrint('nut In cua trinh soan');
  await page.locator('.print-preview .pdf-page').first().waitFor({ timeout: 60000 });
  await noSystem('nut In cua trinh soan');
  need(await oo.evaluate(() => document.getElementById('id-print-frame')?.getAttribute('src') ?? null) === null, 'trinh soan van nap tep in vao khung an de goi hop thoai in');
  await shot('in-2-van-ban-trang-in');
  await back();
  need(await page.locator('.docwin.oo-doc:visible').count() === 1, 'quay lai ma trinh soan chua hien');
});
// Khong bam Ctrl+Shift+P trong khung soan: voi ONLYOFFICE do la phim chen so trang, tep mau se bi sua
await step('Van ban: Ctrl+P trong khung soan', async () => {
  if (!oo) throw new Skip('khong co trinh soan');
  await oo.evaluate(() => { window.__glKeys = []; window.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'p') setTimeout(() => window.__glKeys.push({ shift: e.shiftKey, prevented: e.defaultPrevented }), 0); }, true); });
  const box = await page.locator('.docwin.oo-doc:visible .oo-host iframe').first().boundingBox();
  await page.mouse.click(box.x + Math.min(560, box.width / 2), box.y + Math.min(420, box.height / 2));
  await page.keyboard.press('Control+p');
  await expectPrint('Ctrl+P trong khung soan');
  await page.locator('.print-preview .pdf-page').first().waitFor({ timeout: 60000 });
  await noSystem('Ctrl+P trong khung soan');
  const ks = await oo.evaluate(() => window.__glKeys.splice(0));
  need(ks.length === 1 && ks[0].prevented, 'Ctrl+P trong khung soan chua bi chan: ' + JSON.stringify(ks));
  await back();
});

/* ================= Trinh chieu ================= */
let sl = null;
await step('Trinh chieu: tao bai moi', async () => {
  await page.locator('.doc-tab.home').click();
  await page.locator('.hd-new-btn').nth(2).click();
  sl = await (await page.locator('.slides-main:visible iframe').first().elementHandle({ timeout: 30000 })).contentFrame();
  // Lay khung truoc khi no nap xong dia chi thi waitForFunction doi khi cho mai du trinh soan da hien (5/40 lan do tren Windows)
  await sl.waitForURL(/\/slides\/index\.html/, { timeout: 30000 });
  await sl.waitForFunction(() => !!window.slidesAi && document.querySelectorAll('#frame .obj').length > 0, null, { timeout: 30000 });
  await sl.evaluate(() => { window.__glPrinted = 0; window.print = () => { window.__glPrinted++; }; });
  await sleep(500);
});
const slideChecks = async (what) => {
  await expectPrint(what);
  await page.locator('.print-page gl-slide-page').first().waitFor({ timeout: 15000 }).catch(() => { throw new Error(`${what}: trang In khong co trang chieu nao`); });
  const pv = await page.evaluate(() => [...document.querySelectorAll('.print-page gl-slide-page')].map((e) => !!e.shadowRoot?.querySelector('.page')));
  need(pv.length >= 1 && pv.every(Boolean), `${what}: ban xem truoc thieu noi dung trang chieu ${JSON.stringify(pv)}`);
  await page.waitForFunction(() => {
    const box = document.querySelector('.print-preview').getBoundingClientRect(), s = document.querySelector('.print-page gl-slide-page').getBoundingClientRect();
    return s.left >= box.left && s.right <= box.right && s.width > 200;
  }, null, { timeout: 3000 }).catch(() => { throw new Error(`${what}: ban xem truoc trang chieu khong nam gon trong khung`); });
  need(await sl.locator('.sl-pp').count() === 0 && await sl.evaluate(() => window.__glPrinted) === 0, `${what}: trinh soan van dung khung xem truoc / hop thoai in rieng cua no`);
  await noSystem(what);
};
await step('Trinh chieu: nut In tren thanh Truy nhap Nhanh', async () => {
  if (!sl) throw new Skip('khong co trinh soan Trinh chieu');
  await qatPrint.click();
  await slideChecks('nut In (QAT)');
  await shot('in-3-trinh-chieu-trang-in');
  await back();
  need(await page.locator('.slides-main:visible iframe').count() === 1 && await page.locator('.slides-main.behind').count() === 0, 'quay lai ma trinh soan chua hien');
});
await step('Trinh chieu: Ctrl+P trong trinh soan', async () => {
  if (!sl) throw new Skip('khong co trinh soan Trinh chieu');
  await sl.locator('#desk').click({ position: { x: 6, y: 6 } });
  await page.keyboard.press('Control+p');
  await slideChecks('Ctrl+P');
  await back();
});
// Tu 1.4.46 nut Tep cua trinh soan mo trang Tep chung cua app, khong con the Tep rieng voi nut In
await step('Trinh chieu: nut Tep cua trinh soan, muc In cua trang Tep', async () => {
  if (!sl) throw new Skip('khong co trinh soan Trinh chieu');
  const tab = sl.locator('#tabs button', { hasText: /^\s*(Tệp|File)\s*$/ });
  need(await tab.count() === 1, 'khong thay nut Tep cua trinh soan');
  await tab.click();
  await page.locator('.backstage .bs-item:has(svg[data-command="print"])').click();
  await slideChecks('muc In (trang Tep)');
  await back();
});
await step('Trinh chieu: bai dang sua con nguyen sau khi mo trang In (khung trinh soan khong bi nap lai)', async () => {
  if (!sl) throw new Skip('khong co trinh soan Trinh chieu');
  need(await sl.evaluate(() => window.__glPrinted === 0 && !!window.slidesAi).catch(() => false), 'khung trinh soan da bi nap lai');
});

// Dong cac the script da mo (khong dong the co dau chua luu, de khong hien hop hoi luu)
let left = 0;
for (let n = await tabs.count(); n > had; n = await tabs.count()) {
  const last = tabs.last();
  if ((await last.locator('.tab-name').textContent().catch(() => '● ')).startsWith('●')) { left = n - had; break; }
  await last.locator('button.x').click({ force: true }).catch(() => {});
  await sleep(400);
  if (await tabs.count() === n) { left = n - had; break; }
}
if (left) console.log(`Con ${left} the script mo chua dong duoc: dong tay, khong can luu`);
await page.evaluate(() => { const st = window.__glRoute; if (!st) return; window.print = st.print; st.mo.disconnect(); window.removeEventListener('keydown', st.key, true); delete window.__glRoute; }).catch(() => {});
console.log('Loi trang:', errs.length ? errs : 'khong');
console.log(bad ? `KET QUA: ${bad} buoc hong` : `KET QUA: tat ca dat${skipped ? ` (${skipped} buoc bo qua)` : ''}`, '| may in:', printer ?? 'khong co', '| anh:', out);
await browser.close();
process.exit(bad ? 1 : 0);
