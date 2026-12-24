#!/usr/bin/env node
// Kiểm thử đầu-cuối app Windows thật (GreenLightOffice.exe + WebView2 + lõi ONLYOFFICE) qua cổng gỡ lỗi của WebView2.
// CI chạy sau khi cài bộ cài, với biến môi trường WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222:
//   node e2e-shell.mjs --exe <GreenLightOffice.exe> --doc <tệp .docx> --out <thư mục ảnh> [--port 9222]
// Việc làm: mở tệp như khi bấm đúp trong Explorer -> ONLYOFFICE mở thẳng ở chế độ soạn thảo (đo thời gian) -> mở thêm hai tệp để đo lần sau -> gõ chữ
// -> Ctrl+S -> kiểm tra tệp .docx gốc được ghi đè có chữ vừa gõ -> Ctrl+P mở trang In, in ra máy in thử còn chữ vector -> tự động lưu sau 2 phút -> bấm X, hộp hỏi lưu, Lưu rồi app đóng. Cần playwright-core (npm i --no-save playwright-core) và jszip của app.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const JSZip = createRequire(path.join(here, '..', '..', 'app', 'package.json'))('jszip');
const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const exe = arg('--exe');
const srcDoc = path.resolve(arg('--doc', path.join(here, 'sample.docx')));
const out = path.resolve(arg('--out', 'e2e-out'));
const port = arg('--port', '9222');
const MARK = 'GLTEST' + Date.now().toString(36).toUpperCase();
fs.mkdirSync(out, { recursive: true });
// Làm việc trên bản sao: Ctrl+S ghi đè thẳng lên tệp được mở
const doc = path.join(out, 'lam-viec-' + path.basename(srcDoc));
fs.copyFileSync(srcDoc, doc);
const MARK2 = MARK + 'B';
const hasMark = async (file, mark) => { try { const z = await JSZip.loadAsync(fs.readFileSync(file)); return (await z.file('word/document.xml').async('string')).includes(mark); } catch { return false; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
let failed = 0;

let browser;
for (let i = 0; i < 60 && !browser; i++) {
  try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`); } catch { await sleep(1000); }
}
if (!browser) { console.error('Không nối được cổng gỡ lỗi của WebView2'); process.exit(2); }
let page;
for (let i = 0; i < 60 && !page; i++) {
  page = browser.contexts().flatMap((c) => c.pages()).find((p) => /^https?:\/\/greenlight\.app\//.test(p.url()));
  if (!page) await sleep(500);
}
if (!page) { console.error('Không thấy trang của app. Các trang:', browser.contexts().flatMap((c) => c.pages()).map((p) => p.url())); process.exit(2); }
page.on('console', (m) => { if (m.type() === 'error') log('[console]', m.text().slice(0, 300)); });
page.on('pageerror', (e) => log('[pageerror]', e.message));
const shot = async (name) => { try { await page.screenshot({ path: path.join(out, name + '.png') }); } catch (e) { log('không chụp được', name, e.message); } };
const step = async (name, fn) => {
  const t0 = Date.now();
  try { const r = await fn(); log(`PASS ${name} (${Date.now() - t0} ms)`, r === undefined ? '' : JSON.stringify(r)); return true; }
  catch (e) { failed++; log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); await shot('fail-' + name.replace(/\W+/g, '_')); return false; }
};
// Khung của các tài liệu đang mở, theo thứ tự thẻ (không kể khung dựng sẵn đang ẩn trong .oo-spare)
const ooFrames = async () => (await Promise.all((await page.$$('.oo-host iframe')).map((h) => h.contentFrame()))).filter(Boolean);
// nth: khung trình soạn thứ mấy (mỗi tài liệu đang mở một khung)
const waitDoc = async (timeout = 90000, nth = 0, poll = 300) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const f = (await ooFrames())[nth];
    // data-ready: ONLYOFFICE đã báo dựng xong tài liệu (khung dựng sẵn có thể đã có canvas trước khi nhận tài liệu)
    const ready = await page.locator('.oo-wrap').nth(nth).getAttribute('data-ready', { timeout: 500 }).catch(() => null);
    if (f && ready === '1' && await f.evaluate(() => !!(window.Asc && window.Asc.editor && document.querySelector('#editor_sdk canvas') && !document.querySelector('.loadmask, #loading-mask'))).catch(() => false)) return f;
    await sleep(poll);
  }
  throw new Error('trình soạn ONLYOFFICE chưa sẵn sàng');
};
// Số tệp tĩnh của trình soạn mà lõi đã phải trả: lần mở sau ít hơn hẳn nghĩa là WebView dùng lại bản đã lưu đệm
const served = () => page.evaluate(async () => (await (await fetch(window.__GL_ONLYOFFICE__ + 'gl/info', { cache: 'no-store' })).json()).served ?? null);

await page.waitForSelector('.titlebar', { timeout: 60000 });
await step('lõi có mặt', async () => {
  const info = await page.evaluate(async () => {
    const base = window.__GL_ONLYOFFICE__;
    if (!base) return { base: null };
    const r = await fetch(base + 'gl/info', { cache: 'no-store' });
    return { base, status: r.status, info: await r.json() };
  });
  if (!info.base || !info.info?.ok) throw new Error('không có lõi: ' + JSON.stringify(info));
  return info;
});
await step('đổi định dạng cũ ngay trên máy (x2t): .xls -> .xlsx, .xls -> .pdf, .odp -> .pdf', async () => {
  const res = {};
  for (const [file, to, magic] of [['sample.xls', 'xlsx', 'PK'], ['sample.xls', 'pdf', '%PDF'], ['sample.odp', 'pdf', '%PDF']]) {
    const b64 = fs.readFileSync(path.join(here, file)).toString('base64');
    const r = await page.evaluate(async ({ b64, file, to }) => {
      const body = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
      const resp = await fetch(window.__GL_ONLYOFFICE__ + 'gl/convert?' + new URLSearchParams({ to, name: file }), { method: 'POST', body });
      const buf = new Uint8Array(await resp.arrayBuffer());
      return { status: resp.status, size: buf.length, head: String.fromCharCode(...buf.slice(0, 4)), text: resp.ok ? '' : new TextDecoder().decode(buf).slice(0, 200) };
    }, { b64, file, to });
    if (r.status !== 200 || !r.head.startsWith(magic)) throw new Error(`${file} -> ${to}: ${JSON.stringify(r)}`);
    res[`${file}->${to}`] = r.size;
  }
  return res;
});
await step('mở tệp như bấm đúp trong Explorer: vào thẳng trình soạn, không còn nút Cho phép Soạn thảo', async () => {
  const t0 = Date.now();
  if (exe) spawn(exe, [doc], { detached: true, stdio: 'ignore' }).unref();
  const seen = await page.waitForSelector('.oo-host iframe', { timeout: 25000 }).then(() => true, () => false);
  if (!seen) { log('mở bằng tham số không thấy khung, thử ô chọn tệp'); await page.setInputFiles('input[type=file]', doc); }
  const f = await waitDoc(90000, 0, 50);
  const ms = Date.now() - t0;
  await sleep(2500);
  await shot('1-soan');
  if (await page.locator('.msgbar').count()) throw new Error('vẫn còn thanh Dạng xem được Bảo vệ');
  if (!await page.locator('.docwin.oo-doc').count()) throw new Error('tài liệu không mở bằng trình soạn');
  const canEdit = await f.evaluate(() => !!(window.DE && window.DE.getController('Main').appOptions.isEdit));
  if (!canEdit) throw new Error('trình soạn đang ở chế độ chỉ xem');
  return { 'thời gian tới lúc sửa được (ms)': ms, 'tệp tĩnh lõi đã trả': await served(), url: f.url().slice(0, 90), secure: await f.evaluate(() => isSecureContext), pages: await f.evaluate(() => window.Asc.editor.getCountPages && window.Asc.editor.getCountPages()) };
});
await step('mở tệp thứ hai: đo thời gian và xem WebView có dùng lại mã trình soạn đã lưu đệm không', async () => {
  const res = [];
  for (const n of [2, 3]) {
    const copy = path.join(out, `lan-${n}-` + path.basename(srcDoc));
    fs.copyFileSync(srcDoc, copy);
    const before = await served();
    const t0 = Date.now();
    await page.setInputFiles('input[type=file]', copy);
    await waitDoc(90000, 1, 50);
    const ms = Date.now() - t0;
    res.push({ 'lần': n, 'thời gian (ms)': ms, 'tệp tĩnh lõi phải trả thêm': (await served()) - before });
    await sleep(1500);
    await page.locator('.doc-tab.on button.x').click();
    await page.waitForFunction(() => document.querySelectorAll('.oo-host iframe').length === 1, null, { timeout: 15000 });
    await sleep(500);
  }
  if (!/lam-viec/.test(await page.locator('.doc-tab.on .tab-name').innerText())) throw new Error('đóng tệp thứ hai xong không về tệp đầu');
  return res;
});
await step('về Trang chủ rồi mở tệp: dùng khung dựng sẵn, không nạp lại khung khi chuyển vào tài liệu', async () => {
  if (!await page.evaluate(() => typeof Element.prototype.moveBefore === 'function')) return 'bỏ qua: WebView2 chưa có moveBefore';
  await page.locator('.doc-tab.home').click();
  const spare = await page.waitForSelector('.oo-spare iframe', { state: 'attached', timeout: 20000 });
  const sf = await spare.contentFrame();
  await sf.waitForFunction(() => !!(window.DE && window.DE.getController && window.Asc && window.Asc.editor), null, { timeout: 60000 });
  await sf.evaluate(() => { window.__glKeep = 1; });
  await sleep(1500);
  await shot('1b-khung-cho');
  const copy = path.join(out, 'khung-san-' + path.basename(srcDoc));
  fs.copyFileSync(srcDoc, copy);
  const t0 = Date.now();
  await page.setInputFiles('input[type=file]', copy);
  const f = await waitDoc(90000, 1, 50);
  const ms = Date.now() - t0;
  const kept = await f.evaluate(() => window.__glKeep === 1);
  await shot('1c-khung-san-da-mo');
  await page.locator('.doc-tab.on button.x').click();
  await page.waitForFunction(() => document.querySelectorAll('.oo-host iframe').length === 1, null, { timeout: 15000 });
  await page.locator('.doc-tab', { hasText: 'lam-viec' }).click();
  await sleep(500);
  if (!kept) throw new Error('khung bị nạp lại hoặc không phải khung dựng sẵn');
  return { 'thời gian (ms)': ms };
});
await step('ẩn nút Giới thiệu (chữ i), danh sách ngôn ngữ chỉ còn tiếng Việt và tiếng Anh', async () => {
  const f = await waitDoc();
  const r = await f.evaluate(() => {
    const about = document.querySelector('#left-btn-about');
    const langs = Object.values(window.Common.util.LanguageInfo.getLanguages()).map((x) => x[0]).sort();
    return { aboutExists: !!about, aboutShown: !!about && getComputedStyle(about).display !== 'none', langs };
  });
  if (r.aboutShown) throw new Error('nút Giới thiệu của ONLYOFFICE vẫn hiện');
  if (r.langs.join() !== 'en-GB,en-US,vi-VN') throw new Error('danh sách ngôn ngữ: ' + r.langs.join());
  return r;
});

await step('gõ chữ', async () => {
  const box = await page.locator('.oo-host iframe').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + Math.min(420, box.height * 0.6));
  await page.keyboard.type(MARK + ' ');
  await sleep(2000);
  await shot('3-da-go');
  return { tab: await page.locator('.doc-tab.on .tab-name').innerText().catch(() => '?') };
});
await step('Trợ lý AI: bôi vàng chữ vừa gõ bằng lệnh formatText (callCommand + Api.GetDocument().Search)', async () => {
  // Cùng đường với AiPanel: app gửi { glHost: 'ai', op, args } vào khung trình soạn, shim trả lời bằng postMessage
  const r = await page.evaluate((mark) => new Promise((res) => {
    const fr = document.querySelector('.oo-host iframe'), id = 'e2e' + Date.now();
    const h = (e) => { if (e.data && e.data.id === id) { window.removeEventListener('message', h); res(e.data); } };
    window.addEventListener('message', h);
    fr.contentWindow.postMessage({ glHost: 'ai', id, op: 'formatText', args: { find: mark, matchCase: true, highlight: 'yellow', bold: true } }, '*');
    setTimeout(() => res({ error: 'không thấy trả lời sau 20 giây' }), 20000);
  }), MARK);
  if (r.error) throw new Error(r.error);
  if (!r.result || r.result.count < 1) throw new Error('không tìm thấy chữ vừa gõ: ' + JSON.stringify(r.result));
  await sleep(800);
  await shot('3b-boi-vang');
  return r.result;
});
await step('Ctrl+S lưu .docx và kiểm tra nội dung', async () => {
  const name = path.basename(doc).replace(/\.[^.]+$/, '.docx');
  const downloads = path.join(os.homedir(), 'Downloads');
  const before = new Set(fs.existsSync(downloads) ? fs.readdirSync(downloads) : []);
  let viaEvent = null;
  page.once('download', async (d) => { try { const p = path.join(out, 'saved-' + name); await d.saveAs(p); viaEvent = p; } catch (e) { log('download event:', e.message); } });
  await page.keyboard.press('Control+s');
  let file = null;
  for (let i = 0; i < 80 && !file; i++) {
    await sleep(500);
    // Tệp mở bằng đường dẫn: Lưu ghi đè chính tệp đó. Mở qua ô chọn tệp (không có đường dẫn) thì vẫn là tải về.
    if (/\.docx$/i.test(doc) && await hasMark(doc, MARK)) file = doc;
    else if (viaEvent) file = viaEvent;
    else if (fs.existsSync(downloads)) {
      const fresh = fs.readdirSync(downloads).filter((f) => !before.has(f) && /\.docx$/i.test(f));
      if (fresh.length) file = path.join(downloads, fresh[0]);
    }
  }
  if (!file) throw new Error('không thấy tệp đã lưu');
  await sleep(1000);
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  const xml = await zip.file('word/document.xml').async('string');
  if (!xml.includes(MARK)) throw new Error('tệp lưu không có chữ vừa gõ');
  if (!/<w:highlight w:val="yellow"/.test(xml)) throw new Error('tệp lưu không có màu bôi vàng do lệnh formatText đặt');
  fs.copyFileSync(file, path.join(out, 'ket-qua.docx'));
  await shot('4-da-luu');
  return { file, overwroteOriginal: file === doc, size: fs.statSync(file).size };
});
// Ctrl+P bấm trong khung ONLYOFFICE: shim chuyển phím ra app, app mở trang In. In ra máy in thử (GL_TEST_PRINTER, cổng là
// tệp GL_TEST_PRINT_OUT, trình điều khiển Microsoft Print To PDF) phải ra ảnh trang đủ độ phân giải (rộng >= 4000 điểm ảnh, ~600 dpi).
const testPrinter = process.env.GL_TEST_PRINTER, printOut = process.env.GL_TEST_PRINT_OUT;
await step('Ctrl+P trong trình soạn mở trang In', async () => {
  if (testPrinter) await page.evaluate((n) => localStorage.setItem('gl.printer', n), testPrinter);
  const box = await page.locator('.oo-host iframe').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + Math.min(420, box.height * 0.6));
  await sleep(300);
  await page.keyboard.press('Control+p');
  await page.waitForSelector('.print-page .print-big', { timeout: 15000 });
  await shot('4b-trang-in');
});
await step('In ra máy in với ảnh trang ~600 dpi (chữ không mờ)', async () => {
  if (!testPrinter || !printOut) return 'bỏ qua: không có máy in thử';
  if (!await page.locator('.print-page').count()) throw new Error('trang In chưa mở');
  if (fs.existsSync(printOut)) fs.rmSync(printOut);
  const btn = page.locator('.print-page .print-big');
  for (let i = 0; i < 60 && await btn.isDisabled(); i++) await sleep(500);
  await btn.click();
  let size = -1;
  for (let i = 0; i < 120; i++) {
    await sleep(1000);
    const err = await page.locator('.print-page .status.bad').allInnerTexts();
    if (err.length) throw new Error('lỗi in: ' + err.join(' '));
    const n = fs.existsSync(printOut) ? fs.statSync(printOut).size : -1;
    if (n > 0 && n === size && !(await page.locator('.print-page .print-big').isDisabled())) break;
    size = n;
  }
  if (size <= 0) throw new Error('máy in thử không ra tệp ' + printOut);
  const pdf = fs.readFileSync(printOut).toString('latin1');
  fs.copyFileSync(printOut, path.join(out, 'ban-in.pdf'));
  const widths = [...pdf.matchAll(/\/Width\s+(\d+)/g)].map((m) => +m[1]);
  const fonts = (pdf.match(/\/FontFile2?|\/Type\s*\/Font\b/g) || []).length;
  if (!fonts && !widths.some((w) => w >= 4000)) throw new Error('bản in không có chữ và ảnh trang quá nhỏ (mờ): ' + JSON.stringify(widths.slice(0, 5)));
  await page.keyboard.press('Escape');
  await sleep(500);
  return { size, fonts, maxImageWidth: Math.max(0, ...widths) };
});
await page.keyboard.press('Escape').catch(() => {});
await sleep(300);
// Bản thử chạy tách riêng bằng GL_INSTANCE (từ 1.4.45) có thư mục dữ liệu riêng: GreenLightOffice-<tên>
const inst = /^[A-Za-z0-9_]{1,32}$/.test(process.env.GL_INSTANCE || '') ? '-' + process.env.GL_INSTANCE : '';
const autoDir = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'GreenLightOffice' + inst, 'AutoSave');
const autoFiles = () => (fs.existsSync(autoDir) ? fs.readdirSync(autoDir).filter((f) => f.includes('~') && !f.includes('.~gl')) : []);
await step('tự động lưu sau 2 phút vào thư mục AutoSave', async () => {
  const box = await page.locator('.oo-host iframe').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + Math.min(420, box.height * 0.6));
  await page.keyboard.type(MARK2 + ' ');
  let hit = null;
  for (let i = 0; i < 170 && !hit; i++) {
    await sleep(1000);
    for (const f of autoFiles()) if (await hasMark(path.join(autoDir, f), MARK2)) hit = f;
  }
  if (!hit) throw new Error('không thấy bản tự động lưu trong ' + autoDir + ': ' + JSON.stringify(autoFiles()));
  if (await hasMark(doc, MARK2)) throw new Error('tự động lưu đã ghi vào tệp gốc');
  await shot('5-tu-dong-luu');
  return { file: hit };
});
await step('bấm X: hộp hỏi lưu, Hủy thì app vẫn mở', async () => {
  const asked = await page.evaluate(() => window.greenLightCheckClose && window.greenLightCheckClose());
  if (asked !== true) throw new Error('app không báo còn tệp chưa lưu');
  await page.waitForSelector('.save-ask', { timeout: 5000 });
  await shot('6-hoi-luu');
  const text = await page.locator('.save-ask').innerText();
  await page.locator('.save-ask .modal-foot .btn').nth(2).click();
  await sleep(500);
  if (await page.locator('.save-ask').count()) throw new Error('bấm Hủy mà hộp hỏi chưa đóng');
  return { text: text.replace(/\s+/g, ' ').slice(0, 160) };
});
await step('bấm X rồi Lưu: ghi đè tệp gốc, xoá bản tự động lưu, app đóng', async () => {
  await page.evaluate(() => window.greenLightCheckClose());
  await page.waitForSelector('.save-ask', { timeout: 5000 });
  await page.locator('.save-ask .modal-foot .btn.primary').click().catch(() => {});
  let saved = false, closed = false;
  for (let i = 0; i < 80 && !(saved && closed); i++) {
    await sleep(500);
    saved = saved || await hasMark(doc, MARK2);
    closed = closed || !browser.isConnected();
  }
  if (!saved) throw new Error('tệp gốc không có chữ gõ lần hai');
  if (!closed) throw new Error('app chưa đóng sau khi lưu');
  if (autoFiles().length) throw new Error('còn bản tự động lưu: ' + JSON.stringify(autoFiles()));
  return { saved, closed };
});
log(failed ? `${failed} bước KHÔNG ĐẠT` : 'TẤT CẢ ĐẠT');
await browser.close().catch(() => {});
process.exit(failed ? 1 : 0);
