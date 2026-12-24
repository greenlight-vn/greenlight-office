// Thu toan man hinh tren app Windows that: Trinh chieu (F5) va nut Toan man hinh cua PDF phai phu kin ca man hinh, ke ca cho thanh tac vu,
// roi tra cua so ve dung nhu truoc. App phai dang mo san (chay-thu.ps1), dang phong to.
//   node kiem-toan-man-hinh.mjs --port 9361 --exe <GreenLightOffice.exe> --app <...\src\app> --pw <thu muc co node_modules\playwright-core> --out <thu muc anh>
// Khong in, khong mo hop thoai nao. Can thay man hinh (khong khoa may); khong dung chuot that.
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const port = arg('--port', '9361'), out = path.resolve(arg('--out', 'anh-toan-man-hinh')), app = path.resolve(arg('--app', '.')), pw = path.resolve(arg('--pw', app)), exe = path.resolve(arg('--exe', ''));
const helper = path.resolve(arg('--helper', path.join(import.meta.dirname, '..', 'tab-windows', 'cua-so.ps1')));
const req = createRequire(path.join(app, 'package.json'));
const { PDFDocument } = req('pdf-lib'), PptxGenJS = req('pptxgenjs');
const { chromium } = createRequire(path.join(pw, 'x.js'))('playwright-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const need = (c, m) => { if (!c) throw new Error(m); };
const ps = (cmd, o = {}) => {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', helper, '-Cmd', cmd, ...Object.entries(o).flatMap(([k, v]) => ['-' + k, String(v)])], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
  if (r.status !== 0) throw new Error(`cua-so.ps1 ${cmd}: ${String(r.stderr || r.stdout).trim().split('\n')[0]}`);
  return JSON.parse(r.stdout.trim().split(/\r?\n/).pop());
};
const pid = Number(spawnSync('powershell.exe', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "Name='GreenLightOffice.exe'" | Where-Object { $_.ExecutablePath -eq '${exe.replace(/'/g, "''")}' } | Sort-Object CreationDate | Select-Object -First 1).ProcessId`], { encoding: 'utf8', windowsHide: true }).stdout.trim());
if (!pid) { console.error('Khong thay app thu dang mo tu', exe); process.exit(2); }
const win = () => { const w = ps('list', { ProcId: pid }).filter((x) => !x.tool && x.w > 300).sort((a, b) => a.z - b.z)[0]; need(w, 'khong thay cua so app'); return w; };
const rect = (w) => [w.x, w.y, w.w, w.h, w.cx, w.cy, w.cw, w.ch, w.max].join(',');

const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
const page = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().includes('greenlight.app/'));
if (!page) { console.error('Khong thay trang cua app'); process.exit(2); }
page.setDefaultTimeout(15000);
let bad = 0;
const step = async (name, fn) => {
  try { const r = await fn(); console.log('PASS', name, r === undefined ? '' : JSON.stringify(r)); }
  catch (e) { bad++; console.log('FAIL', name, '-', String(e.message).split('\n')[0]); }
};
const dir = path.join(out, 'mau'); fs.mkdirSync(dir, { recursive: true });
const deck = new PptxGenJS(); for (const s of ['Trang một', 'Trang hai']) { const p = deck.addSlide(); p.background = { color: 'C2551F' }; p.addText(s, { x: 1, y: 1, w: 6, h: 1 }); }
fs.writeFileSync(path.join(dir, 'chieu.pptx'), Buffer.from(await deck.write({ outputType: 'nodebuffer' })));
const pdf = await PDFDocument.create(); pdf.addPage([595, 842]); fs.writeFileSync(path.join(dir, 'xem.pdf'), Buffer.from(await pdf.save()));
const openFile = async (name) => {
  spawn(exe, [path.join(dir, name)], { stdio: 'ignore', detached: true, env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '' } }).unref();
  await page.locator('.doc-strip .doc-tab.on', { hasText: name }).waitFor({ timeout: 45000 });
};
const cmd = (type) => page.evaluate((t) => window.chrome.webview.postMessage(JSON.stringify({ type: t })), type);
const isFull = () => page.evaluate(() => !!document.fullscreenElement);
const waitFull = async (on) => { for (let i = 0; i < 60 && (await isFull()) !== on; i++) await sleep(100); need((await isFull()) === on, on ? 'trang chua vao toan man hinh' : 'trang chua thoat toan man hinh'); await sleep(700); };
/** Vung trong cua cua so phai bang ca man hinh, va app nam tren cung o cho thanh tac vu */
const covers = async (name) => {
  const w = win(), s = await page.evaluate(() => ({ w: Math.round(screen.width * devicePixelRatio), h: Math.round(screen.height * devicePixelRatio), aw: Math.round(screen.availWidth * devicePixelRatio), ah: Math.round(screen.availHeight * devicePixelRatio), iw: Math.round(innerWidth * devicePixelRatio), ih: Math.round(innerHeight * devicePixelRatio) }));
  ps('shot', { Path: path.join(out, name + '.png'), X: w.cx, Y: w.cy, W: s.w, H: s.h });
  need(Math.abs(w.cw - s.w) <= 1 && Math.abs(w.ch - s.h) <= 1, `cua so ${w.cw}x${w.ch}, man hinh ${s.w}x${s.h}, vung lam viec ${s.aw}x${s.ah}`);
  need(Math.abs(s.iw - s.w) <= 2 && Math.abs(s.ih - s.h) <= 2, `trang ${s.iw}x${s.ih}, man hinh ${s.w}x${s.h}`);
  for (const [x, y] of [[0.5, 1], [0.02, 1], [0.98, 1], [0.5, 0], [0, 0.5], [1, 0.5]]) {
    const px = w.cx + Math.min(s.w - 3, Math.max(2, Math.round(x * s.w))), py = w.cy + Math.min(s.h - 3, Math.max(2, Math.round(y * s.h)));
    const hit = ps('at', { X: px, Y: py });
    need(hit.hwnd === w.hwnd, `diem ${px},${py} thuoc cua so khac (pid ${hit.pid})`);
  }
  return { man_hinh: `${s.w}x${s.h}`, vung_lam_viec: `${s.aw}x${s.ah}`, thanh_tac_vu: s.ah < s.h || s.aw < s.w };
};
const same = (before, what) => { const now = win(); need(rect(now) === rect(before), `${what}: truoc ${rect(before)}, sau ${rect(now)}`); };

await openFile('chieu.pptx');
const sl = await (await page.locator('.slides-main:visible iframe').first().elementHandle({ timeout: 45000 })).contentFrame();
await sl.waitForFunction(() => !!window.slidesAi && document.querySelectorAll('#frame .obj').length > 0, null, { timeout: 45000 });
ps('front', { Hwnd: win().hwnd, Focus: 1 });
const F5 = async () => { await sl.locator('#desk').click({ position: { x: 5, y: 5 } }); await page.keyboard.press('F5'); await sl.locator('#show').waitFor(); await waitFull(true); };
const out1 = async () => { await sl.locator('#exit').click(); await waitFull(false); need(await sl.locator('#show').isHidden(), 'man hinh chieu con hien'); };

await step('chu tren the Trinh chieu theo ngon ngu cua app', async () => {
  const lang = await page.evaluate(() => localStorage.getItem('gl.lang') || 'en'), t = (await sl.locator('#tabs button').allTextContents()).map((x) => x.trim());
  need(t.join('|').startsWith(lang === 'vi' ? 'Tệp|Trang đầu|Chèn' : 'File|Home|Insert'), lang + ': ' + t.join('|'));
  return lang;
});
if (!win().max) { await cmd('win-maximize'); await sleep(900); }
let small;
await step('cua so phong to: F5 phu kin man hinh, thoat thi ve dung cho cu', async () => {
  await cmd('win-maximize'); await sleep(900); small = win(); need(!small.max, 'khong thu ve duoc');
  await cmd('win-maximize'); await sleep(900);
  const big = win(); need(big.max, 'khong phong to duoc');
  await F5(); const r = await covers('1-phong-to-f5'); await out1(); same(big, 'cua so phong to');
  return { ...r, truoc: `${big.cw}x${big.ch}` };
});
await step('chieu lan hai lien tiep, che do dien gia, roi thoat', async () => {
  const big = win(); await F5(); await out1(); same(big, 'lan hai');
  await sl.locator('#tabs button').nth(6).click(); await sl.locator('#tools button').nth(2).click(); await waitFull(true);
  await covers('2-dien-gia'); await out1(); same(big, 'dien gia');
});
await step('thu ve sau khi chieu: cua so giu co thuong nhu truoc', async () => {
  await cmd('win-maximize'); await sleep(900); same(small, 'co thuong');
});
await step('phong to roi thu ve 3 lan: cua so khong lon len', async () => {
  for (let i = 1; i <= 3; i++) { await cmd('win-maximize'); await sleep(700); need(win().max, 'chua phong to'); await cmd('win-maximize'); await sleep(700); same(small, 'lan ' + i); }
});
await step('thu nho roi mo lai: cua so giu nguyen cho va co, ca luc thuong lan luc phong to', async () => {
  const h = small.hwnd, again = async (before, what) => { await cmd('win-minimize'); await sleep(900); ps('front', { Hwnd: h, Focus: 1 }); await sleep(900); same(before, what); };
  await again(small, 'co thuong');
  await cmd('win-maximize'); await sleep(900); const big = win(); await again(big, 'phong to');
  await cmd('win-maximize'); await sleep(900); same(small, 'thu ve sau cung');
});
await step('lan dau thu ve: ca cua so nam trong vung lam viec, o giua', async () => {
  const s = await page.evaluate(() => ({ l: screen.availLeft, t: screen.availTop, w: screen.availWidth * devicePixelRatio, h: screen.availHeight * devicePixelRatio }));
  need(small.x >= s.l && small.y >= s.t && small.x + small.w <= s.l + s.w && small.y + small.h <= s.t + s.h, `cua so ${rect(small)}, vung lam viec ${JSON.stringify(s)}`);
  return rect(small);
});
await step('cua so thuong: F5 phu kin man hinh, thoat thi ve dung cho cu', async () => {
  ps('place', { Hwnd: win().hwnd, X: small.x + 40, Y: small.y + 30, W: Math.min(1100, small.w), H: Math.min(700, small.h) }); await sleep(700);
  const before = win(); await F5(); const r = await covers('3-cua-so-thuong-f5'); await out1(); same(before, 'cua so thuong'); return r;
});
await step('PDF: nut Toan man hinh phu kin man hinh khi cua so phong to', async () => {
  await cmd('win-maximize'); await sleep(900); const big = win(); need(big.max, 'khong phong to duoc');
  await openFile('xem.pdf'); await page.locator('.pdf-page canvas').first().waitFor({ timeout: 45000 });
  const full = page.locator('button', { hasText: /^\s*(Toàn màn hình|Full Screen)\s*$/i });
  if (!await full.first().isVisible().catch(() => false)) await page.locator('.ribbon-tabs:visible button', { hasText: /^\s*(Xem|View)\s*$/ }).first().click();
  await full.first().click(); await waitFull(true); const r = await covers('4-pdf');
  await page.evaluate(() => document.exitFullscreen()); await waitFull(false); same(big, 'pdf'); return r;
});
const w = win(); ps('shot', { Path: path.join(out, '5-sau-cung.png'), X: Math.max(0, w.cx), Y: Math.max(0, w.cy), W: w.cw, H: w.ch });
console.log(bad ? `${bad} muc HONG` : 'TAT CA DAT');
process.exit(bad ? 1 : 0);
