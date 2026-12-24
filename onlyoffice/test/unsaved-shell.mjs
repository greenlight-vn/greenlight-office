#!/usr/bin/env node
// Kiểm thử trên app Windows thật (GreenLightOffice.exe + WebView2 + lõi ONLYOFFICE): dấu "chưa lưu" của Văn bản quanh lúc Lưu / In.
// Hai lỗi cũ (có tới bản 1.4.44) được tả ở đầu app/test/word-unsaved.mjs, bộ đó dựng lại chúng trên trình duyệt thường. Bộ này chạy
// đúng các thao tác ấy trên app thật, qua cổng gỡ lỗi của WebView2:
//   WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222 rồi mở app, sau đó
//   node unsaved-shell.mjs --exe <GreenLightOffice.exe> --out <thư mục làm việc> [--port 9222] [--doc <tệp .docx>]
// Việc làm: mở tệp như bấm đúp trong Explorer -> để yên 12 giây -> gõ rồi Ctrl+S ngay -> gõ, vào Tệp, bấm Lưu (bốn nhịp khác nhau) -> ép trình soạn
// xin thôi ghi giữa lúc xuất tệp -> Lưu, Ctrl+P, Esc, gõ tiếp -> đóng app thì phải hỏi lưu. Sau mỗi lần lưu: tệp trên đĩa có chữ
// vừa gõ, thẻ không hiện lại dấu chưa lưu, và lần gõ sau đó phải được đánh dấu.
// Cần playwright-core (npm i --no-save playwright-core) và jszip của app. Không in ra máy in, không gọi AI.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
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
const out = path.resolve(arg('--out', 'unsaved-out'));
const port = arg('--port', '9222');
const RUN = 'GL' + Date.now().toString(36).toUpperCase();
fs.mkdirSync(out, { recursive: true });
// Làm việc trên bản sao: Lưu ghi đè thẳng lên tệp được mở
const doc = path.join(out, 'chua-luu-' + path.basename(srcDoc));
fs.copyFileSync(srcDoc, doc);
const docText = async () => { try { const z = await JSZip.loadAsync(fs.readFileSync(doc)); return (await z.file('word/document.xml').async('string')).replace(/<[^>]+>/g, ''); } catch { return ''; } };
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
  page = browser.contexts().flatMap((c) => c.pages()).find((p) => /^https?:\/\/greenlight\.(app|test)[:/]/.test(p.url()));
  if (!page) await sleep(500);
}
if (!page) { console.error('Không thấy trang của app. Các trang:', browser.contexts().flatMap((c) => c.pages()).map((p) => p.url())); process.exit(2); }
// Nhật ký của shim (GL_OO.debug): các tin qua lại giữa trình soạn và "máy chủ" giả trong khung trình soạn
const wire = [];
page.on('console', (m) => { const t = m.text(); if (t.startsWith('[gl-oo]')) wire.push(t.slice(8, 60)); else if (m.type() === 'error') log('[console]', t.slice(0, 300)); });
page.on('pageerror', (e) => log('[pageerror]', e.message));
const shot = async (name) => { try { await page.screenshot({ path: path.join(out, name + '.png') }); } catch (e) { log('không chụp được', name, e.message); } };
const step = async (name, fn) => {
  const t0 = Date.now();
  try { const r = await fn(); log(`PASS ${name} (${Date.now() - t0} ms)`, r === undefined ? '' : JSON.stringify(r)); return true; }
  catch (e) { failed++; log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); await shot('fail-' + name.replace(/\W+/g, '_').slice(0, 60)); return false; }
};
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

await page.waitForSelector('.titlebar', { timeout: 60000 });
let fr = null;
const frameEl = page.locator('.doc-slot:not([style*="none"]) .oo-host iframe').first();
const tabName = () => page.locator('.doc-strip .doc-tab.on .tab-name').textContent();
const dirty = async () => (await tabName()).startsWith('● ');
/** Chờ tới khi dấu chưa lưu hiện (want = true) hoặc mất; trả về số mili giây đã chờ, -1 nếu hết giờ */
const until = async (want, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if ((await dirty()) === want) return Date.now() - t; await sleep(40); } return -1; };
/** Trong suốt ms mili giây dấu chưa lưu phải giữ đúng trạng thái want */
const stays = async (want, ms, what) => { const t = Date.now(); while (Date.now() - t < ms) { check((await dirty()) === want, `${what} (sau ${Date.now() - t} ms)`); await sleep(60); } };
const type = async (text) => {
  const bx = await frameEl.boundingBox();
  await page.mouse.click(bx.x + bx.width / 2, bx.y + Math.min(420, bx.height * 0.6));
  if (!text) return;
  // Gõ ở cuối tài liệu: gõ tại chỗ vừa bấm thì lần sau chèn vào giữa chữ của lần trước
  await page.keyboard.press('Control+End');
  await page.keyboard.type(text);
};
/** Chờ tệp trên đĩa có chữ mark */
const onDisk = async (mark, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if ((await docText()).includes(mark)) return Date.now() - t; await sleep(200); } return -1; };
/** Trình soạn còn báo "đang có thay đổi chưa ghi" không (kẹt thì báo có mãi mãi) */
const modified = () => fr.evaluate(() => window.Asc.editor.isDocumentModified());
const untilSent = async (ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (!(await modified())) return Date.now() - t; await sleep(100); } return -1; };
/** Hẹn giờ 50 ms trong khung trình soạn chạy được mấy lần trong ms mili giây */
const ticks = async (ms) => {
  await fr.evaluate(() => { window.__n = 0; clearInterval(window.__iv); window.__iv = setInterval(() => window.__n++, 50); });
  await sleep(ms);
  return fr.evaluate(() => { clearInterval(window.__iv); return window.__n; });
};
let n = 0;
const mark = () => `${RUN}N${++n}X`;

const opened = await step('mở tệp như bấm đúp trong Explorer: vào thẳng trình soạn ONLYOFFICE', async () => {
  if (exe) spawn(exe, [doc], { detached: true, stdio: 'ignore' }).unref();
  const seen = await page.waitForSelector('.oo-host iframe', { timeout: 25000 }).then(() => true, () => false);
  if (!seen) { log('mở bằng tham số không thấy khung, thử ô chọn tệp'); await page.setInputFiles('input[type=file]', doc); }
  await page.waitForFunction((nm) => document.querySelector('.doc-strip .doc-tab.on .tab-name')?.textContent.includes(nm)
    && document.querySelector('.doc-slot:not([style*="none"]) .oo-wrap')?.getAttribute('data-ready') === '1', path.basename(doc), { timeout: 120000 });
  fr = await (await frameEl.elementHandle()).contentFrame();
  await fr.waitForFunction(() => !!(window.DE && window.Asc && window.Asc.editor), null, { timeout: 60000 });
  await fr.evaluate(() => { if (window.GL_OO) window.GL_OO.debug = true; });
  await sleep(2500);
  check(!(await dirty()), 'tài liệu vừa mở đã có dấu chưa lưu');
  check(await fr.evaluate(() => !!window.DE.getController('Main').appOptions.isEdit), 'trình soạn đang ở chế độ chỉ xem');
  return { 'khung trình soạn': fr.url().slice(0, 90) };
});
if (!opened) { log('Không mở được tài liệu: dừng'); await browser.close().catch(() => {}); process.exit(1); }

await step('vừa mở, để yên 12 giây: thẻ không tự hiện dấu chưa lưu', async () => {
  await stays(false, 12000, 'tài liệu vừa mở, chưa sửa gì mà thẻ hiện dấu chưa lưu');
  check(!(await fr.evaluate(() => window.Asc.editor.isDocumentModified())), 'chưa sửa gì mà trình soạn báo có thay đổi chưa ghi');
});

await step('gõ rồi Ctrl+S ngay: tệp trên đĩa có chữ vừa gõ, lưu xong thẻ không hiện lại dấu chưa lưu', async () => {
  const m = mark();
  await type(m + ' ');
  const d = await until(true, 5000);
  check(d >= 0, 'gõ xong 5 giây mà thẻ chưa có dấu chưa lưu');
  await sleep(150);
  await page.keyboard.press('Control+s');
  const w = await onDisk(m, 30000);
  check(w >= 0, 'tệp trên đĩa không có chữ vừa gõ');
  check(await until(false, 8000) >= 0, 'lưu xong mà dấu chưa lưu vẫn còn');
  // Để yên 12 giây: dài hơn một vòng của lớp phòng xa trong shim (báo app khi trình soạn báo "có thay đổi" suốt 6-9 giây)
  await stays(false, 12000, 'lưu xong thẻ lại hiện dấu chưa lưu dù không sửa gì thêm');
  return { 'dấu hiện sau (ms)': d, 'tệp có chữ sau (ms)': w };
});

await step('khung trình soạn bị ẩn sau trang Tệp: hẹn giờ của nó chạy chậm lại (chỉ để biết)', async () => {
  const shown = await ticks(2000);
  await page.keyboard.press('Alt+f');
  await page.locator('.backstage').waitFor({ timeout: 10000 });
  await sleep(300);
  const hidden = await ticks(2000);
  await page.keyboard.press('Escape');
  await page.locator('.backstage').waitFor({ state: 'detached', timeout: 10000 });
  await sleep(300);
  return { 'số lần hẹn giờ 50 ms trong 2 giây, đang hiện': shown, 'bị ẩn': hidden };
});

// Lỗi kẹt của các bản tới 1.4.44 hay gặp nhất ở đây: gõ, vào Tệp ngay, bấm Lưu sau 1-2 giây
for (const wait of [900, 1300, 1700, 2100]) {
  await step(`gõ, vào Tệp, ${wait} ms sau bấm Lưu: lưu đủ, không hiện lại dấu chưa lưu, trình soạn không kẹt`, async () => {
    const m = mark();
    await type(m + ' ');
    const d = await until(true, 5000);
    check(d >= 0, 'KẸT: gõ xong 5 giây mà thẻ chưa có dấu chưa lưu');
    await sleep(100);
    await page.keyboard.press('Alt+f');
    await page.locator('.backstage').waitFor({ timeout: 10000 });
    await sleep(wait);
    await page.locator('.backstage .bs-item', { hasText: /^\s*(Lưu|Save)\s*$/ }).first().click();
    await page.locator('.backstage').waitFor({ state: 'detached', timeout: 60000 });
    check(await onDisk(m, 30000) >= 0, 'tệp trên đĩa không có chữ vừa gõ');
    await stays(false, 4000, 'lưu xong thẻ vẫn / lại hiện dấu chưa lưu dù không sửa gì thêm');
    check(!(await modified()), 'trình soạn kẹt: 4 giây sau khi lưu vẫn báo đang có thay đổi chưa ghi');
    return { 'dấu hiện sau (ms)': d };
  });
}

// Dựng thẳng tình huống, không phụ thuộc may rủi về thời gian: trình soạn xin ghi thay đổi, ngay trong lượt đó bắt đầu xuất tệp.
// Câu trả lời "được ghi" tới lúc đang xuất, trình soạn xin thôi ("unSaveLock"): shim phải trả lời, không thì trình soạn kẹt.
await step('trình soạn xin thôi ghi (unSaveLock) giữa lúc đang xuất tệp: được trả lời, không kẹt', async () => {
  const m = mark();
  await type(m + ' ');
  check(await until(true, 5000) >= 0, 'KẸT: gõ xong 5 giây mà thẻ chưa có dấu chưa lưu');
  wire.length = 0;
  const started = await fr.evaluate(() => {
    const a = window.Asc.editor;
    const ok = a.asc_Save(true);
    a.asc_DownloadAs(new window.Asc.asc_CDownloadOptions(window.Asc.c_oAscFileType.DOCX, true));
    return ok;
  });
  check(started === true, 'không dựng được tình huống: trình soạn không bắt đầu lượt ghi');
  await sleep(3000);
  check(wire.some((l) => l.startsWith('=> unSaveLock')), 'không dựng được tình huống: trình soạn không xin thôi ghi. Tin đã qua lại: ' + wire.filter((l) => /Save|Lock/.test(l)).join(', '));
  check(wire.some((l) => l.startsWith('<= unSaveLock')), 'shim không trả lời lệnh unSaveLock của trình soạn');
  const sent = await untilSent(10000);
  check(sent >= 0, 'KẸT: 10 giây sau trình soạn vẫn chưa ghi được thay đổi');
  return { 'trình soạn ghi lại được sau (ms)': sent };
});

await step('Lưu, mở trang In bằng Ctrl+P, Esc rồi gõ tiếp: trước khi gõ không có dấu chưa lưu, gõ xong thì có', async () => {
  await type('');
  await page.keyboard.press('Control+s');
  check(await until(false, 30000) >= 0, 'Ctrl+S xong mà dấu chưa lưu vẫn còn');
  await sleep(1000);
  await type('');
  await sleep(300);
  await page.keyboard.press('Control+p');
  await page.waitForSelector('.print-page .print-big', { timeout: 15000 });
  await sleep(300);
  await page.keyboard.press('Escape');
  await page.locator('.backstage').waitFor({ state: 'detached', timeout: 10000 });
  await sleep(300);
  await stays(false, 3000, 'chỉ mở rồi đóng trang In mà thẻ hiện dấu chưa lưu');
  const m = mark();
  await type(m + ' ');
  const d = await until(true, 5000);
  check(d >= 0, 'KẸT: gõ tiếp sau khi đóng trang In mà 5 giây chưa có dấu chưa lưu');
  check(await untilSent(10000) >= 0, 'trình soạn kẹt: không ghi được thay đổi mới');
  await stays(true, 3000, 'dấu chưa lưu tự mất dù chưa lưu');
  return { 'dấu hiện sau (ms)': d };
});

await step('còn chữ chưa lưu: bấm X thì app hỏi lưu; Hủy, rồi Ctrl+S thì tệp đủ chữ và hết dấu chưa lưu', async () => {
  const asked = await page.evaluate(() => window.greenLightCheckClose && window.greenLightCheckClose());
  check(asked === true, 'app không báo còn tệp chưa lưu');
  await page.waitForSelector('.save-ask', { timeout: 5000 });
  await page.locator('.save-ask .modal-foot .btn').nth(2).click();
  await sleep(500);
  check(!(await page.locator('.save-ask').count()), 'bấm Hủy mà hộp hỏi chưa đóng');
  await type('');
  await page.keyboard.press('Control+s');
  check(await until(false, 30000) >= 0, 'Ctrl+S xong mà dấu chưa lưu vẫn còn');
  const text = await docText();
  const missing = Array.from({ length: n }, (_, i) => `${RUN}N${i + 1}X`).filter((m) => !text.includes(m));
  check(missing.length === 0, 'tệp trên đĩa thiếu chữ đã gõ: ' + missing.join(', '));
  await stays(false, 4000, 'lưu xong thẻ lại hiện dấu chưa lưu');
  return { 'số lần gõ có trong tệp': n };
});

await shot('cuoi');
log(failed ? `${failed} bước KHÔNG ĐẠT` : 'TẤT CẢ ĐẠT');
await browser.close().catch(() => {});
process.exit(failed ? 1 : 0);
