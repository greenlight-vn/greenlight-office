#!/usr/bin/env node
// Đo thời gian mở tệp trên app Windows thật (GreenLightOffice.exe + WebView2). Chạy được với cả bản cũ lẫn bản mới để so sánh:
//   npm install --no-save playwright-core
//   node bench-open.mjs --exe <đường dẫn GreenLightOffice.exe> --dir <thư mục tệp mẫu> [--rounds 3] [--port 9333]
// App phải đang tắt. Script tự mở app với cổng gỡ lỗi chỉ nghe trong máy, mở lần lượt từng tệp (bản sao), ghi thời gian tới lúc
// thấy nội dung và hết thanh tiến trình, rồi đóng thẻ. Lượt 1 là lần mở đầu tiên sau khi khởi động app. Không sửa, không lưu
// tệp nào; các bản sao để lại trong thư mục tạm, đường dẫn in ra ở cuối.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const exe = arg('--exe'), dir = arg('--dir', '.'), rounds = +arg('--rounds', '3'), port = arg('--port', '9333'), idle = +arg('--idle', '5000');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const files = fs.readdirSync(dir).filter((f) => /\.(docx?|xlsx?|pptx?|pdf|odt|rtf|csv)$/i.test(f));
if (!exe || !files.length) { console.error('Cần --exe và một thư mục có tệp mẫu'); process.exit(2); }
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-do-toc-do-'));

const child = spawn(exe, [], { detached: true, stdio: 'ignore', env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}` } });
child.unref();
let browser, page;
for (let i = 0; i < 60 && !page; i++) {
  try {
    browser ??= await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    page = browser.contexts().flatMap((c) => c.pages()).find((p) => /greenlight\.app\//.test(p.url()));
  } catch { /* app đang khởi động */ }
  if (!page) await sleep(500);
}
if (!page) { console.error('Không nối được với app. Tắt hẳn app rồi chạy lại.'); process.exit(2); }
await page.waitForSelector('.titlebar', { timeout: 60000 });
await sleep(idle);

/** Tài liệu của thẻ đang chọn đã hiện: hết thanh tiến trình và có nội dung */
const shown = () => page.evaluate(() => {
  const seen = (e) => !!e && e.getClientRects().length > 0;
  if ([...document.querySelectorAll('.open-progress, .open-strip, .oo-cover, .doc-area .loading')].some(seen)) return false;
  const win = [...document.querySelectorAll('.docwin')].find(seen);
  if (!win) return false;
  if ([...win.querySelectorAll('.oo-host iframe')].some(seen)) return true;
  return [...win.querySelectorAll('canvas')].some((c) => c.width > 0 && seen(c)) || !!win.querySelector('.gl-page, .slide, svg image');
});
async function open(file) {
  const t0 = Date.now(), base = path.basename(file);
  await page.setInputFiles('input[type=file]', file);
  await page.waitForFunction((n) => document.querySelector('.doc-tab.on')?.title === n, base, { timeout: 60000, polling: 30 });
  while (Date.now() - t0 < 120000) {
    if (await shown()) { const ms = Date.now() - t0; await sleep(60); if (await shown()) return ms; }
    await sleep(20);
  }
  return NaN;
}
const rows = {};
for (let r = 1; r <= rounds; r++) {
  for (const f of files) {
    const copy = path.join(work, `l${r}-${f}`);
    fs.copyFileSync(path.join(dir, f), copy);
    const ms = await open(copy).catch((e) => String(e.message).split('\n')[0]);
    (rows[f] ??= {})[`lượt ${r} (ms)`] = ms;
    await sleep(800);
    await page.locator('.doc-tab.on button.x').click().catch(() => {});
    await page.locator('.doc-tab.home').click().catch(() => {});
    await sleep(idle);
  }
}
console.log('Phiên bản:', await page.evaluate(() => window.__GL_DESKTOP__));
console.table(rows);
await browser.close().catch(() => {});
console.log('Xong. Bạn có thể đóng app. Bản sao của các tệp mẫu nằm ở', work);
process.exit(0);
