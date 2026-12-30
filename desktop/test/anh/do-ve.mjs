// Do toc do ve hinh, chu thich tren anh lon, trong app Windows that. Chay duoc ca voi ban cu (1.4.48: hop thoai Ghi chu) de so.
//   node do-ve.mjs --port 9366 --exe <GreenLightOffice.exe> --pw <thu muc co node_modules\playwright-core> --out <thu muc>
// Chi de biet so lieu, khong tinh dat hay hong. Cua so app phai dang hien (khong thu nho, khong bi che).
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const port = arg('--port', '9366'), out = path.resolve(arg('--out', 'kq-do-ve')), pw = path.resolve(arg('--pw', '.')), exe = arg('--exe', ''), match = arg('--match', 'greenlight.app/');
const { chromium } = createRequire(path.join(pw, 'x.js'))('playwright-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); fs.mkdirSync(out, { recursive: true });
const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
const page = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().includes(match)); page.setDefaultTimeout(60000);
await page.bringToFront().catch(() => {}); await page.locator('.titlebar').waitFor(); await sleep(1500);
await page.locator('.titlebar button', { hasText: /^VI$/ }).first().click(); await sleep(500); // ban thu moi tinh co the mo bang tieng Anh, ma ten nut o duoi la tieng Viet
for (const [name, w, h] of [['12MP.jpg', 4000, 3000], ['24MP.jpg', 6000, 4000]]) {
  const d = await page.evaluate(([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), n = document.createElement('canvas'); n.width = n.height = 256; const x = n.getContext('2d'), i = x.createImageData(256, 256); for (let k = 0; k < i.data.length; k += 4) { i.data[k] = 80 + Math.random() * 60; i.data[k + 1] = 110 + Math.random() * 60; i.data[k + 2] = 140 + Math.random() * 60; i.data[k + 3] = 255; } x.putImageData(i, 0, 0); g.fillStyle = g.createPattern(n, 'repeat'); g.fillRect(0, 0, w, h); return c.toDataURL('image/jpeg', 0.9).split(',')[1]; }, [w, h]);
  const file = path.join(out, name); fs.writeFileSync(file, Buffer.from(d, 'base64'));
  spawn(exe, [file], { stdio: 'ignore', detached: true, env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '' } }).unref();
  await page.waitForFunction((s) => [...document.querySelectorAll('.statusbar')].some((e) => e.getClientRects().length && e.textContent.includes(s)), `${w} × ${h} px`); await sleep(1000);
  const moi = await page.locator('.it-strip:visible').count() > 0, cv = moi ? '.it-canvas:visible' : '.ie-canvas';
  if (moi) await page.locator('.it-tool[data-tool=arrow]:visible').click(); else await page.locator('.docwin:visible .big', { hasText: 'Ghi chú' }).first().click();
  await page.locator(cv).waitFor(); await sleep(1500);
  for (const [cu, id] of [['Mũi tên', 'arrow'], ['Hình chữ', 'rect'], ['Bút vẽ', 'pen'], ['Bút dạ', 'marker']]) {
    if (moi) await page.locator(`.it-tool[data-tool=${id}]:visible`).click(); else await page.locator('.ie-tool', { hasText: cu }).click();
    await sleep(400); const r = await page.locator(cv).boundingBox();
    await page.mouse.move(r.x + 60, r.y + 60); await page.mouse.down();
    await page.evaluate(() => { window.__f = []; window.__go = true; let l = 0; const s = (n) => { if (l) window.__f.push(n - l); l = n; if (window.__go) requestAnimationFrame(s); }; requestAnimationFrame(s); });
    const K = 60, t0 = Date.now(); for (let i = 1; i <= K; i++) await page.mouse.move(r.x + 60 + i * 5, r.y + 60 + Math.sin(i / 5) * 40 + i * 2);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); const ms = (Date.now() - t0) / K;
    const fr = await page.evaluate(() => { window.__go = false; return window.__f; });
    const t1 = Date.now(); await page.mouse.up(); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); const up = Date.now() - t1;
    console.log(`${moi ? 'MOI' : 'CU'} ${name} ${id}: moi buoc keo ${ms.toFixed(1)} ms, khung hinh tb ${(fr.reduce((a, b) => a + b, 0) / fr.length).toFixed(1)} ms, cham nhat ${Math.max(...fr).toFixed(0)} ms, nha chuot ${up} ms`);
    await sleep(2000);
  }
  await page.screenshot({ path: path.join(out, `do-${name}.png`) });
  if (!moi) { await page.keyboard.press('Escape'); await sleep(300); const c = page.locator('.modal-back .btn', { hasText: /Hủy|Đóng/ }).first(); if (await c.count()) await c.click().catch(() => {}); await sleep(500); }
}
await browser.close().catch(() => {}); process.exit(0);
