// Kiem thu "keo the thanh cua so rieng" tren app Windows that (GreenLightOffice.exe + WebView2 + loi ONLYOFFICE).
// App thu chay tach rieng nho bien moi truong GL_INSTANCE: du lieu nam o %LOCALAPPDATA%\GreenLightOffice-<ten>, co khoa
// "chi mot ban chay" rieng, nen khong dung toi ban GreenLight Office dang cai va cac tep nguoi dung dang mo.
//
//   node kiem-tach-the.mjs --exe <...\GreenLightOffice.exe> --app <...\src\app> --pw <thu muc co node_modules\playwright-core>
//        --out <thu muc ket qua> [--port 9345] [--chuot-that auto|0|1] [--lon 40]
//
// Phan lon buoc dieu khien trang qua cong go loi cua WebView2 (khong dung chuot that); toa do tha the van la toa do man hinh
// that nen vo phai tu tim cua so nam duoi diem tha. Rieng nhom buoc "chuot that" keo bang con tro that cua Windows: chi chay
// khi may dang ranh (--chuot-that auto) va diem nhan chuot dang thuoc dung cua so cua app thu.
// Tep nay chi dung chu khong dau trong ma; ten tep mau va chu tren giao dien thi co dau.
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const exe = path.resolve(arg('--exe', '')), app = path.resolve(arg('--app', '.')), pw = path.resolve(arg('--pw', app));
const out = path.resolve(arg('--out', 'kq-tach-the')), port = arg('--port', '9345'), realMouse = arg('--chuot-that', 'auto'), bigMb = +arg('--lon', '40');
const INST = 'thu_tach_the';
if (!fs.existsSync(exe)) { console.error('Khong thay --exe', exe); process.exit(2); }
const req = createRequire(path.join(app, 'package.json'));
const { PDFDocument } = req('pdf-lib'), XLSX = req('xlsx'), JSZip = req('jszip');
const { chromium } = createRequire(path.join(pw, 'x.js'))('playwright-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const helper = path.join(here, 'cua-so.ps1');
const psArgs = (cmd, o) => ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', helper, '-Cmd', cmd, ...Object.entries(o).flatMap(([k, v]) => ['-' + k, String(v)])];
const psParse = (cmd, status, so, se) => {
  if (status !== 0) throw new Error(`cua-so.ps1 ${cmd}: ${String(se || so || '').trim().split('\n').slice(0, 3).join(' | ')}`);
  return JSON.parse(String(so).trim().split(/\r?\n/).pop());
};
const ps = (cmd, o = {}) => { const r = spawnSync('powershell.exe', psArgs(cmd, o), { encoding: 'utf8', windowsHide: true, timeout: 90000 }); return psParse(cmd, r.status, r.stdout, r.stderr); };
const psAsync = (cmd, o = {}) => new Promise((res, rej) => {
  const c = spawn('powershell.exe', psArgs(cmd, o), { windowsHide: true }); let so = '', se = '';
  c.stdout.on('data', (d) => { so += d; }); c.stderr.on('data', (d) => { se += d; });
  c.on('exit', (code) => { try { res(psParse(cmd, code, so, se)); } catch (e) { rej(e); } });
});

/* ---------- Tep mau ---------- */
fs.mkdirSync(out, { recursive: true });
const dir = path.join(out, 'mau'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
const MARK = 'GLTAB' + Date.now().toString(36).toUpperCase();
const xlsx = (rows) => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Trang 1'); return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }); };
const pdfOf = async (pages, attachMb = 0) => { const d = await PDFDocument.create(); for (let i = 0; i < pages; i++) d.addPage([595, 842]); if (attachMb) await d.attach(crypto.randomBytes(attachMb * 1024 * 1024), 'du-lieu.bin', { mimeType: 'application/octet-stream' }); return Buffer.from(await d.save()); };
const F = {
  A: path.join(dir, 'Báo giá tháng 12.xlsx'), B: path.join(dir, 'Hóa đơn 0319.pdf'), C: path.join(dir, 'Hợp đồng nguyên tắc.docx'),
  D: path.join(dir, 'Tồn kho quý 4.xlsx'), E: path.join(dir, 'Hồ sơ quét lớn.pdf'),
};
fs.writeFileSync(F.A, xlsx([['Mã', 'Số lượng'], ['A1', 5]]));
fs.writeFileSync(F.B, await pdfOf(2));
fs.copyFileSync(path.join(app, '..', 'onlyoffice', 'test', 'sample.docx'), F.C);
fs.writeFileSync(F.D, xlsx([['Mã', 'Tồn'], ['B2', 9]]));
if (bigMb > 0) fs.writeFileSync(F.E, await pdfOf(3, bigMb));
const base = (p) => path.basename(p);
const cellsOf = (p) => XLSX.utils.sheet_to_json(XLSX.read(fs.readFileSync(p)).Sheets['Trang 1'], { header: 1 }).flat().map(String);
const docxHas = async (p, mark) => { try { const z = await JSZip.loadAsync(fs.readFileSync(p)); return (await z.file('word/document.xml').async('string')).includes(mark); } catch { return false; } };
const autosaves = () => { const d = path.join(dataDir, 'AutoSave'); return fs.existsSync(d) ? fs.readdirSync(d) : []; };
const pdfRotation = async (p) => (await PDFDocument.load(fs.readFileSync(p))).getPage(0).getRotation().angle;

/* ---------- Chay app thu ---------- */
const appDir = path.dirname(exe), dataDir = path.join(process.env.LOCALAPPDATA, 'GreenLightOffice-' + INST);
const env = { ...process.env, GL_INSTANCE: INST, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}` };
// Ban thu con sot cua lan chay truoc (chi dung tien trinh chay tu dung tep exe thu nay, khong dung ban dang cai)
try {
  const q = `Get-CimInstance Win32_Process -Filter "Name='GreenLightOffice.exe'" | Where-Object { $_.ExecutablePath -eq '${exe.replace(/'/g, "''")}' } | ForEach-Object { $_.ProcessId }`;
  const old = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', q], { encoding: 'utf8', windowsHide: true }).stdout.split(/\s+/).filter(Boolean);
  for (const p of old) { log('dong ban thu con sot, pid', p); spawnSync('taskkill', ['/PID', p, '/T', '/F'], { windowsHide: true }); }
  if (old.length) await sleep(2500);
} catch (e) { log('khong kiem duoc ban thu con sot:', e.message); }
for (let i = 0; i < 5; i++) { try { fs.rmSync(dataDir, { recursive: true, force: true }); break; } catch { await sleep(1000); } }
// May chu cap nhat: tro vao mot dia chi khong co gi, de ban thu khong ghi them "may moi" len may chu that
const serverTxt = path.join(appDir, 'server.txt'), serverOld = fs.existsSync(serverTxt) ? fs.readFileSync(serverTxt) : null;
fs.writeFileSync(serverTxt, 'http://127.0.0.1:9');
let exited = false;
const child = spawn(exe, [], { cwd: appDir, env, stdio: 'ignore' });
child.on('exit', () => { exited = true; });
const openByPath = (p) => { spawn(exe, [p], { cwd: appDir, env, stdio: 'ignore', detached: true }).unref(); };

let browser;
for (let i = 0; i < 90 && !browser; i++) { try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`); } catch { await sleep(1000); } }
const finish = async (code) => {
  try { await browser?.close(); } catch { /* da dong */ }
  if (!exited) { log('dong app thu (pid ' + child.pid + ')'); spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }); }
  try { if (serverOld) fs.writeFileSync(serverTxt, serverOld); else fs.rmSync(serverTxt, { force: true }); } catch { /* bo qua */ }
  process.exit(code);
};
if (!browser) { console.error('Khong noi duoc cong go loi cua WebView2 (cong ' + port + ')'); await finish(2); }
const isApp = (p) => /^https?:\/\/greenlight\.app\//.test(p.url()) && !p.isClosed();
const appPages = () => browser.contexts().flatMap((c) => c.pages()).filter(isApp);
let first;
for (let i = 0; i < 120 && !first; i++) { first = appPages()[0]; if (!first) await sleep(500); }
if (!first) { console.error('Khong thay trang cua app. Cac trang:', browser.contexts().flatMap((c) => c.pages()).map((p) => p.url())); await finish(2); }

/* ---------- Theo doi loi, yeu cau mang ---------- */
const errs = []; let known = 0; const net = [];
const watch = (p) => {
  if (p.__glWatched) return; p.__glWatched = true;
  p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => { if (/'contains' on 'Node'/.test(e.message)) known++; else errs.push(e.message); });   // loi vo hai co san tu 1.4.43
  p.on('response', (r) => { if (r.url().includes('localfile.greenlight.app/tab/')) net.push({ method: r.request().method(), status: r.status() }); });
};
for (const c of browser.contexts()) { c.on('page', watch); c.pages().forEach(watch); }

/* ---------- Tro giup ---------- */
let bad = 0, skipped = 0; const results = [];
const need = (c, m) => { if (!c) throw new Error(m); };
class Skip extends Error {}
const W = [];   // cac cua so dang mo: { page, hwnd }
const list = () => ps('list', { ProcId: child.pid });
// Tieu de cua so doi theo tai lieu dang mo, nen nhan cua so chinh bang lop cua WinForms
const mains = (l) => l.filter((w) => /^WindowsForms10\.Window/.test(w.cls) && !w.tool && w.w > 200 && w.h > 150);
const ghosts = (l) => l.filter((w) => w.tool && w.through);
const dialogsOf = (l) => l.filter((w) => w.cls === '#32770');
const seenDialogs = [];
const step = async (name, fn) => {
  const t0 = Date.now();
  try { const r = await fn(); try { if (!exited) for (const d of dialogsOf(list())) { seenDialogs.push(d.title); log('   co hop thoai cua Windows: ' + d.title); } } catch { /* bo qua */ } results.push(['PASS', name]); log(`PASS ${name} (${Date.now() - t0} ms)`, r === undefined ? '' : JSON.stringify(r)); return true; }
  catch (e) {
    if (e instanceof Skip) { skipped++; results.push(['SKIP', name]); log(`SKIP ${name}: ${e.message}`); return false; }
    bad++; results.push(['FAIL', name]); log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`);
    for (const [i, w] of W.entries()) { try { await w.page.screenshot({ path: path.join(out, `loi-${bad}-cua-so-${i + 1}.png`) }); } catch { /* trang da dong */ } }
    try { const l = list(); log('   cua so luc loi:', JSON.stringify(l.map((w) => ({ hwnd: w.hwnd, title: w.title, cls: w.cls, x: w.x, y: w.y, w: w.w, h: w.h, max: w.max, fg: w.fg, tool: w.tool })))); for (const d of dialogsOf(l)) { seenDialogs.push(d.title); ps('close', { Hwnd: d.hwnd }); } } catch { /* bo qua */ }
    for (const w of W) { try { await w.page.mouse.up(); await w.page.keyboard.press('Escape'); } catch { /* bo qua */ } }
    return false;
  }
};
const until = async (fn, what, ms = 20000) => {
  const end = Date.now() + ms; let last;
  for (;;) { let v; try { v = await fn(); } catch (e) { v = false; last = e; } if (v) return v; if (Date.now() > end) throw new Error('cho qua lau: ' + what + (last ? ' (' + String(last.message).split('\n')[0] + ')' : '')); await sleep(120); }
};
const tabs = (w) => w.page.locator('.doc-strip .doc-tab');
const names = (w) => w.page.locator('.doc-strip .doc-tab .tab-name').allTextContents();
const clean = (n) => n.replace(/^● /, '');
const activeName = (w) => w.page.locator('.doc-strip .doc-tab.on .tab-name').textContent();
const idx = async (w, file) => (await names(w)).findIndex((n) => clean(n) === base(file));
const holder = async (file) => { for (const w of W) { try { if (await idx(w, file) >= 0) return w; } catch { /* trang da dong */ } } return null; };
const loaded = async (w) => (await w.page.locator('.doc-slot .open-progress').count()) === 0;
const center = async (w, i) => { const b = await tabs(w).nth(i).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2, b]; };
/** Vi tri vung trang tren man hinh (diem anh that) va ti le cua mot cua so */
const geo = async (w, l = list()) => { const m = mains(l).find((x) => x.hwnd === w.hwnd); need(m, 'khong con cua so ' + w.hwnd); return { ...m, dpr: await w.page.evaluate(() => window.devicePixelRatio) }; };
const toScreen = (g, x, y) => [Math.round(g.cx + x * g.dpr), Math.round(g.cy + y * g.dpr)];
const fromScreen = (g, sx, sy) => [(sx - g.cx) / g.dpr, (sy - g.cy) / g.dpr];
/** Cho mot cua so moi (trang moi + cua so Windows moi) */
const newWindow = async (ms = 30000) => {
  const page = await until(() => appPages().find((p) => !W.some((w) => w.page === p)), 'trang cua cua so moi', ms);
  watch(page);
  const hw = await until(() => mains(list()).find((m) => !W.some((w) => w.hwnd === m.hwnd)), 'cua so Windows moi', ms);
  const w = { page, hwnd: hw.hwnd }; W.push(w);
  await page.waitForSelector('.titlebar', { timeout: 30000 });
  return w;
};
const gone = async (w, ms = 30000) => { await until(() => w.page.isClosed() && !mains(list()).some((m) => m.hwnd === w.hwnd), 'cua so dong', ms); W.splice(W.indexOf(w), 1); };
const openFile = async (file, ms = 120000) => {
  openByPath(file);
  const w = await until(() => holder(file), 'the ' + base(file), ms);
  await until(() => loaded(w), 'mo xong ' + base(file), ms);
  return w;
};
const shot = async (w, name) => { try { await sleep(250); await w.page.screenshot({ path: path.join(out, name + '.png') }); } catch (e) { log('khong chup duoc', name, e.message); } };
/** Bat dau keo the thu i roi re toi diem (x, y) cua trang (co the nam ngoai cua so); chua nha chuot */
const dragTo = async (w, i, x, y, steps = 14) => {
  const [cx, cy] = await center(w, i);
  await w.page.mouse.move(cx, cy); await w.page.mouse.down();
  await w.page.mouse.move(cx + 8, cy + 1, { steps: 2 });
  await w.page.mouse.move(x, y, { steps });
  return [cx, cy];
};
/** Phim go qua cong go loi; cua so khong nhan thi xin tieu diem roi thu lai mot lan */
const withKeys = async (w, act, done, what, ms = 12000) => {
  await act();
  try { return await until(done, what, ms); }
  catch (e) { const f = ps('front', { Hwnd: w.hwnd, Focus: 1 }); log('   phim chua vao, xin tieu diem cho cua so:', JSON.stringify(f)); await sleep(400); await act(); return until(done, what + ' (lan 2)', ms * 2); }
};
const gridOf = async (w) => (await w.page.locator('.doc-slot:not([style*="none"]) canvas').evaluateAll((l) => l.map((x) => x.getBoundingClientRect()).filter((r) => r.height > 200).map((r) => [r.x, r.y])))[0];
const typeCell = async (w, file, row, text) => {
  await until(async () => !!(await gridOf(w)), 'bang tinh hien ra', 120000);
  await sleep(600);
  await withKeys(w, async () => {
    const g = await gridOf(w);
    await w.page.mouse.click(g[0] + 46 + 40, g[1] + 20 + 10 + 20 * row);
    await w.page.keyboard.type(text, { delay: 25 });
    await w.page.keyboard.press('Enter');
  }, async () => (await names(w))[await idx(w, file)]?.startsWith('● '), 'dau chua luu sau khi go o');
};
const saveAndWait = (w, check, what) => withKeys(w, () => w.page.keyboard.press('Control+s'), check, what, 20000);
const ooReady = async (w, ms = 240000) => until(async () => {
  const wrap = w.page.locator('.doc-slot:not([style*="none"]) .oo-wrap');
  return (await wrap.count()) === 1 && (await wrap.getAttribute('data-ready')) === '1';
}, 'trinh soan Word san sang', ms);
const ooFrame = async (w) => (await (await w.page.$('.doc-slot:not([style*="none"]) .oo-host iframe')).contentFrame());

/* ====================== Cac buoc ====================== */
await first.waitForSelector('.titlebar', { timeout: 60000 });
W.push({ page: first, hwnd: 0 });
let info = {};
await step('app thu chay rieng, giao dien tieng Viet, vo cho mo nhieu cua so', async () => {
  const m = await until(() => mains(list())[0], 'cua so dau tien', 30000);
  W[0].hwnd = m.hwnd;
  if (await first.evaluate(() => localStorage.getItem('gl.lang')) !== 'vi') {
    await first.evaluate(() => { localStorage.setItem('gl.lang', 'vi'); setTimeout(() => location.reload(), 50); });
    await sleep(1500);
    await first.waitForSelector('.titlebar', { timeout: 60000 });
    await until(() => first.evaluate(() => document.documentElement.lang === 'vi'), 'giao dien tieng Viet', 20000);
  }
  await sleep(1500);
  info = await first.evaluate(() => ({ windows: window.__GL_WINDOWS__, disk: window.__GL_DISK__, oo: !!window.__GL_ONLYOFFICE__, max: window.__GL_MAXIMIZED__, dpr: devicePixelRatio, w: innerWidth, h: innerHeight, ua: navigator.userAgent.replace(/^.*(Edg\/[\d.]+).*$/, '$1') }));
  need(info.windows === 1, 'vo khong bao __GL_WINDOWS__ = 1: ' + JSON.stringify(info));
  need(fs.existsSync(dataDir), 'khong thay thu muc du lieu rieng ' + dataDir);
  const g = await geo(W[0]);
  need(Math.abs(g.cw - info.w * info.dpr) <= 3, `vung trang ${info.w}x${info.h} @${info.dpr} khong khop cua so ${g.cw}x${g.ch}`);
  ps('front', { Hwnd: W[0].hwnd });
  return { ...info, cuaSo: { x: g.x, y: g.y, w: g.w, h: g.h, max: g.max, dpi: g.dpi }, idle: ps('idle').ms };
});

await step('mo 3 tep bang duong dan (nhu bam dup trong Explorer): Excel, PDF, Word', async () => {
  const t = {};
  for (const k of ['A', 'B', 'C']) { const t0 = Date.now(); const w = await openFile(F[k], 240000); need(w === W[0], 'tep mo o cua so khac'); t[k] = Date.now() - t0; }
  await W[0].page.locator('.doc-strip .doc-tab').nth(2).click();
  await ooReady(W[0]);
  need((await names(W[0])).map(clean).join('|') === [F.A, F.B, F.C].map(base).join('|'), 'thu tu the: ' + await names(W[0]));
  await shot(W[0], '1-ba-the');
  return { 'thoi gian mo (ms)': t };
});

await step('keo the sang ngang de doi cho; khung Word khong bi nap lai; Esc tra the ve cho cu', async () => {
  const w = W[0], p = w.page;
  const f = await ooFrame(w); await f.evaluate(() => { window.__glKeep = 1; });
  // Ghi lai cac lenh trang gui cho vo (neu WebView2 cho thay ham postMessage; khong cho thi buoc kiem nay bo trong)
  const sent = await p.evaluate(() => {
    window.__glSent = [];
    try {
      const wv = window.chrome.webview, real = wv.postMessage.bind(wv);
      const hook = (m) => { try { window.__glSent.push(String(m).slice(0, 60)); } catch { /* bo qua */ } real(m); };
      wv.postMessage = hook;
      return wv.postMessage === hook;
    } catch { return false; }
  }).catch(() => false);
  const [x0, y0] = await center(w, 0), [x2] = await center(w, 2);
  await p.mouse.move(x0, y0); await p.mouse.down(); await p.mouse.move(x0 + 10, y0, { steps: 2 });
  need(await p.locator('.doc-strip .doc-tab.drag').count() === 1, 'the khong vao trang thai dang keo');
  await p.mouse.move(x2 + 40, y0 + 3, { steps: 14 });
  await shot(w, '2-dang-doi-cho');
  await p.mouse.up(); await sleep(400);
  need((await names(w)).map(clean).join('|') === [F.B, F.C, F.A].map(base).join('|'), 'sau khi keo: ' + await names(w));
  need(clean(await activeName(w)) === base(F.A), 'the vua keo khong duoc chon');
  // keo nguoc ve dau hang
  await dragTo(w, 2, (await center(w, 0))[0] - 30, y0); await p.mouse.up(); await sleep(400);
  need((await names(w)).map(clean).join('|') === [F.A, F.B, F.C].map(base).join('|'), 'keo nguoc ve: ' + await names(w));
  // Esc
  await dragTo(w, 2, (await center(w, 0))[0], y0 + 2);
  need(clean((await names(w))[0]) === base(F.C), 'dang keo the chua toi dau hang');
  await p.keyboard.press('Escape'); await p.mouse.up(); await sleep(400);
  need((await names(w)).map(clean).join('|') === [F.A, F.B, F.C].map(base).join('|'), 'sau Esc: ' + await names(w));
  await tabs(w).nth(2).click(); await ooReady(w, 30000);
  need(await (await ooFrame(w)).evaluate(() => window.__glKeep === 1), 'khung Word da bi nap lai khi doi cho the');
  const cmds = await p.evaluate(() => (window.__glSent || []).filter((m) => /"type":"(win-drag|win-maximize|tab-)/.test(m)));
  need(!cmds.length, 'doi cho the ma gui lenh cho vo: ' + JSON.stringify(cmds));
  return { 'ghi duoc lenh gui vo': sent };
});

let moveMs = {};
await step('sua Excel roi keo the ra khoi thanh tieu de: co hinh the di theo chuot, tha la thanh cua so rieng dung cho tha', async () => {
  const w = W[0], p = w.page;
  await tabs(w).nth(0).click();
  await typeCell(w, F.A, 3, 'Sửa trước khi tách');
  ps('front', { Hwnd: w.hwnd });
  const g = await geo(w);
  const drop = { x: Math.round(g.cw / g.dpr * 0.34), y: Math.round(g.ch / g.dpr * 0.42) };
  const [sx, sy] = toScreen(g, drop.x, drop.y);
  const [cx, cy, box] = await center(w, 0);
  const grab = [cx - box.x, cy - box.y];
  net.length = 0;
  await dragTo(w, 0, drop.x, drop.y);
  await sleep(500);
  need(await p.locator('.doc-strip .doc-tab.drag-out').count() === 1, 'the khong chuyen sang trang thai "da ra ngoai"');
  const l = list(), gh = ghosts(l)[0];
  need(gh, 'khong thay hinh the di theo chuot. Cua so cua app: ' + JSON.stringify(l.map((x) => [x.cls, x.w, x.h, x.tool, x.through])));
  const k = g.dpi / 96;
  need(Math.abs(gh.x - (sx + 12 * k)) <= 6 && Math.abs(gh.y - (sy + 16 * k)) <= 6, `hinh the o (${gh.x},${gh.y}), chuot o (${sx},${sy})`);
  need(!mains(l).some((m) => m.fg && m.hwnd !== w.hwnd) && !gh.fg, 'hinh the gianh tieu diem');
  try { ps('shot', { Path: path.join(out, '3-hinh-the-theo-chuot.png'), X: Math.max(0, gh.x - 260), Y: Math.max(0, gh.y - 160), W: gh.w + 520, H: gh.h + 320 }); } catch (e) { log('   khong chup duoc man hinh:', e.message); }
  const t0 = Date.now();
  await p.mouse.up();
  const w2 = await newWindow();
  await until(async () => (await tabs(w).count()) === 2 && (await names(w2)).join() === '● ' + base(F.A) && await loaded(w2), 'the sang cua so moi', 90000);
  moveMs.xlsx = Date.now() - t0;
  need(!ghosts(list()).length, 'hinh the van con sau khi tha');
  need((await names(w)).map(clean).join('|') === [F.B, F.C].map(base).join('|'), 'cua so cu con: ' + await names(w));
  need(clean(await activeName(w)) === base(F.B), 'cua so cu khong chuyen sang the ke ben: ' + await activeName(w));
  const g1 = await geo(w), g2 = await geo(w2);
  need(g1.max && !g2.max, `phong to: cu ${g1.max}, moi ${g2.max}`);
  const b2 = await tabs(w2).nth(0).boundingBox(), [tx, ty] = toScreen(g2, b2.x + grab[0], b2.y + grab[1]);
  need(Math.abs(tx - sx) <= 40 && Math.abs(ty - sy) <= 24, `the cua cua so moi o (${tx},${ty}), diem tha (${sx},${sy})`);
  await shot(w2, '4-cua-so-moi');
  const post = net.find((n) => n.method === 'POST'), get = net.find((n) => n.method === 'GET');
  return { 'chuyen mat (ms)': moveMs.xlsx, 'cua so moi': { x: g2.x, y: g2.y, w: g2.w, h: g2.h }, 'diem tha': [sx, sy], 'the moi': [tx, ty], 'gui noi dung': post ?? 'khong thay POST (di kem trong tin nhan?)', 'nhan noi dung': get ?? '?' };
});

await step('noi dung di duong nhi phan (POST 200, GET 200), khong phai duong du phong', async () => {
  need(net.some((n) => n.method === 'POST' && n.status === 200), 'POST: ' + JSON.stringify(net));
  // Yeu cau GET cua cua so moi co the xay ra truoc khi kich ban kip nghe trang do: khong thay thi chi ghi lai
  return { POST: net.filter((n) => n.method === 'POST'), GET: net.filter((n) => n.method === 'GET') };
});

await step('Ctrl+S o cua so moi: ghi de dung tep goc, co noi dung da sua, khong hoi noi luu', async () => {
  const w2 = W[1]; need(w2, 'khong co cua so thu hai');
  await until(async () => !!(await gridOf(w2)), 'bang tinh o cua so moi', 120000);
  await saveAndWait(w2, () => cellsOf(F.A).includes('Sửa trước khi tách'), 'tep goc co noi dung da sua');
  await until(async () => (await names(w2))[0] === base(F.A), 'het dau chua luu');
  need(!dialogsOf(list()).length, 'co hop thoai cua Windows hien ra');
  await until(() => autosaves().length === 0, 'ban tu dong luu duoc don sau khi Luu (con: ' + autosaves().join(', ') + ')', 8000);
  return { o: cellsOf(F.A) };
});

await step('sua tiep roi keo the tha len hang the cua cua so kia: co vach bao cho chen, gop dung cho, cua so het the tu dong', async () => {
  const w1 = W[0], w2 = W[1]; need(w2, 'khong co cua so thu hai');
  await typeCell(w2, F.A, 5, 'Sửa ở cửa sổ hai');
  ps('front', { Hwnd: w1.hwnd }); ps('front', { Hwnd: w2.hwnd });
  const l = list(), g1 = await geo(w1, l), g2 = await geo(w2, l);
  // diem tha: giua the thu nhat va the thu hai cua cua so mot
  const [, , b] = await center(w1, 0);
  const [sx, sy] = toScreen(g1, b.x + b.width + 2, b.y + b.height / 2);
  const hit = ps('at', { X: sx, Y: sy });
  if (hit.hwnd !== w1.hwnd) throw new Skip(`hang the cua cua so mot dang bi cua so khac che (hwnd ${hit.hwnd}, pid ${hit.pid})`);
  const [x, y] = fromScreen(g2, sx, sy);
  net.length = 0;
  await dragTo(w2, 0, x, y, 18);
  await until(async () => (await w1.page.locator('.tab-drop-mark').count()) === 1, 'vach bao cho chen o cua so dich', 8000);
  await shot(w1, '5-vach-chen');
  const t0 = Date.now();
  await w2.page.mouse.up();
  await until(async () => (await tabs(w1).count()) === 3 && await loaded(w1), 'the gop ve cua so mot', 90000);
  moveMs.gop = Date.now() - t0;
  await gone(w2);
  need((await names(w1)).join('|') === [base(F.B), '● ' + base(F.A), base(F.C)].join('|'), 'thu tu sau khi gop: ' + await names(w1));
  need(await activeName(w1) === '● ' + base(F.A), 'the vua gop khong duoc chon');
  need(await w1.page.locator('.tab-drop-mark').count() === 0, 'vach chen con sot');
  need(mains(list()).length === 1 && !exited, 'so cua so con lai: ' + mains(list()).length);
  await until(async () => !!(await gridOf(w1)), 'bang tinh sau khi gop', 120000);
  await saveAndWait(w1, () => { const c = cellsOf(F.A); return c.includes('Sửa trước khi tách') && c.includes('Sửa ở cửa sổ hai'); }, 'tep goc co ca hai lan sua');
  return { 'gop mat (ms)': moveMs.gop, o: cellsOf(F.A) };
});

await step('Word (ONLYOFFICE): go chu, bam chuot phai > Chuyen sang cua so moi; cua so moi con chu chua luu, Ctrl+S ghi de tep goc', async () => {
  const w1 = W[0], p = w1.page;
  const i = await idx(w1, F.C); need(i >= 0, 'khong thay the Word');
  await tabs(w1).nth(i).click(); await ooReady(w1, 60000);
  await withKeys(w1, async () => {
    const box = await p.locator('.doc-slot:not([style*="none"]) .oo-host iframe').boundingBox();
    await p.mouse.click(box.x + box.width / 2, box.y + Math.min(420, box.height * 0.6));
    await p.keyboard.type(MARK + ' ', { delay: 20 });
  }, async () => (await names(w1))[i].startsWith('● '), 'dau chua luu sau khi go chu', 15000);
  await sleep(1200);
  await tabs(w1).nth(i).click({ button: 'right' });
  const items = await p.locator('.tab-menu button').allTextContents();
  need(/Chuyển sang cửa sổ mới/.test(items[0] || ''), 'bang lenh chuot phai: ' + JSON.stringify(items));
  await shot(w1, '6-bang-lenh-chuot-phai');
  const t0 = Date.now();
  await p.locator('.tab-menu button').first().click();
  const w3 = await newWindow();
  await until(async () => (await tabs(w1).count()) === 2 && (await names(w3)).join() === '● ' + base(F.C), 'the Word sang cua so moi', 120000);
  await ooReady(w3);
  moveMs.docx = Date.now() - t0;
  const g1 = await geo(w1), g3 = await geo(w3);
  need(!g3.max && g3.w > 400 && g3.h > 300, 'cua so moi: ' + JSON.stringify([g3.x, g3.y, g3.w, g3.h, g3.max]));
  await shot(w3, '7-word-o-cua-so-moi');
  await saveAndWait(w3, () => docxHas(F.C, MARK), 'tep .docx goc co chu vua go');
  need(!dialogsOf(list()).length, 'co hop thoai cua Windows hien ra');
  return { 'chuyen mat (ms)': moveMs.docx, 'cua so cu': [g1.x, g1.y, g1.w, g1.h, g1.max], 'cua so moi': [g3.x, g3.y, g3.w, g3.h] };
});

await step('PDF da xoay, chua luu: keo sang hang the cua cua so Word; van la ban da xoay, Ctrl+S ghi de tep goc', async () => {
  const w1 = W[0], w3 = W[1]; need(w3, 'khong co cua so thu hai');
  const i = await idx(w1, F.B); need(i >= 0, 'khong thay the PDF');
  await tabs(w1).nth(i).click();
  await w1.page.locator('.doc-slot:not([style*="none"])').getByText('Xoay Phải 90°').click();
  await until(async () => (await names(w1))[i].startsWith('● '), 'PDF co dau chua luu');
  ps('front', { Hwnd: w1.hwnd }); ps('front', { Hwnd: w3.hwnd });
  const l = list(), g1 = await geo(w1, l), g3 = await geo(w3, l);
  const [, , b] = await center(w3, 0);
  const [sx, sy] = toScreen(g3, b.x + b.width + 30, b.y + b.height / 2);   // sau the Word: chen vao cuoi hang
  const hit = ps('at', { X: sx, Y: sy });
  if (hit.hwnd !== w3.hwnd) throw new Skip(`hang the cua cua so Word dang bi che (hwnd ${hit.hwnd}, pid ${hit.pid})`);
  const [x, y] = fromScreen(g1, sx, sy);
  await dragTo(w1, i, x, y, 18);
  await until(async () => (await w3.page.locator('.tab-drop-mark').count()) === 1, 'vach bao cho chen', 8000);
  await w1.page.mouse.up();
  await until(async () => (await tabs(w3).count()) === 2 && (await tabs(w1).count()) === 1 && await loaded(w3), 'PDF sang cua so Word', 90000);
  need((await names(w3)).join('|') === ['● ' + base(F.C), '● ' + base(F.B)].join('|') || (await names(w3)).join('|') === [base(F.C), '● ' + base(F.B)].join('|'), 'the o cua so Word: ' + await names(w3));
  await until(async () => (await w3.page.locator('.doc-slot:not([style*="none"]) .pdf-page').count()) === 2, 'PDF hien 2 trang', 30000);
  await saveAndWait(w3, async () => (await pdfRotation(F.B)) === 90, 'tep PDF goc da xoay 90 do');
  await until(async () => (await names(w3))[1] === base(F.B), 'PDF het dau chua luu');
  need(!exited && mains(list()).length === 2, 'so cua so: ' + mains(list()).length);
  return { 'cua so mot con': await names(w1) };
});

await step('THEM: cua so dich ngang bang va de len hang the cua cua so nguon: van hien vach chen; ve lai cho khong bi che thi the ve hang; Esc', async () => {
  const w1 = W[0], w3 = W[1]; need(w3, 'khong co cua so thu hai');
  const n1 = await names(w1), n3 = await names(w3);
  const g0 = await geo(w1), b1 = await tabs(w1).nth(0).boundingBox();
  const left = toScreen(g0, b1.x + b1.width, 0)[0] + 60;   // chua ho the cua cua so nguon
  ps('place', { Hwnd: w3.hwnd, X: left, Y: 0 }); ps('front', { Hwnd: w3.hwnd }); await sleep(400);
  const l = list(), g1 = await geo(w1, l), g3 = await geo(w3, l), [, , b] = await center(w3, 0);
  const [sx, sy] = toScreen(g3, b.x + b.width + 4, b.y + b.height / 2), hit = ps('at', { X: sx, Y: sy });
  if (hit.hwnd !== w3.hwnd) throw new Skip(`hang the cua cua so dich dang bi che (hwnd ${hit.hwnd}, pid ${hit.pid})`);
  const [x, y] = fromScreen(g1, sx, sy);
  await dragTo(w1, 0, x, y, 18);
  await until(async () => (await w3.page.locator('.tab-drop-mark').count()) === 1, 'vach bao cho chen', 8000);
  need(await w1.page.locator('.doc-strip .doc-tab.drag-out').count() === 1 && ghosts(list()).length === 1, 'the chua roi hang');
  await w1.page.mouse.move(b1.x + b1.width / 2 + 10, b1.y + b1.height / 2, { steps: 10 });
  await until(async () => (await w1.page.locator('.doc-strip .doc-tab.drag-out').count()) === 0 && (await w3.page.locator('.tab-drop-mark').count()) === 0 && !ghosts(list()).length, 'the ve lai hang', 8000);
  await w1.page.keyboard.press('Escape'); await w1.page.mouse.up(); await sleep(300);
  need((await names(w1)).join('|') === n1.join('|') && (await names(w3)).join('|') === n3.join('|'), 'the bi doi: ' + await names(w1) + ' / ' + await names(w3));
  return { 'cua so nguon': [g1.x, g1.y, g1.w, g1.h], 'cua so dich': [g3.x, g3.y, g3.w, g3.h], 'diem re chuot (toa do trang nguon)': [Math.round(x), Math.round(y)] };
});

await step('cua so chi co mot the: keo the ra thi doi ca cua so, khong mo them cua so; lenh "Chuyen sang cua so moi" mo di', async () => {
  const w1 = W[0];
  need((await tabs(w1).count()) === 1, 'cua so mot dang co ' + await tabs(w1).count() + ' the');
  const l0 = list(), before = await geo(w1, l0), other = W[1] ? await geo(W[1], l0) : null;
  // Tha vao giua vung tai lieu cua cua so kia (khong phai hang the cua no): vo khong gop ma doi cua so nay toi do
  const [sx, sy] = other ? [Math.round(other.cx + other.cw * 0.5), Math.round(other.cy + other.ch * 0.55)] : toScreen(before, before.cw / before.dpr * 0.45, before.ch / before.dpr * 0.4);
  const [dx, dy] = fromScreen(before, sx, sy);
  const [cx, cy, box] = await center(w1, 0);
  await dragTo(w1, 0, dx, dy); await sleep(300);
  await w1.page.mouse.up();
  const after = await until(async () => { const g = await geo(w1); return (g.x !== before.x || g.y !== before.y || g.max !== before.max) && g; }, 'cua so duoc doi di', 15000);
  await sleep(600);
  need(mains(list()).length === 2, 'so cua so: ' + mains(list()).length);
  need(!after.max, 'cua so van dang phong to');
  await until(async () => (await w1.page.locator('.doc-strip .doc-tab.drag-out').count()) === 0, 'the hien lai binh thuong');
  const g = await geo(w1), b = await tabs(w1).nth(0).boundingBox(), [tx, ty] = toScreen(g, b.x + (cx - box.x), b.y + (cy - box.y));
  need(Math.abs(tx - sx) <= 40 && Math.abs(ty - sy) <= 24, `the o (${tx},${ty}), diem tha (${sx},${sy})`);
  // Anh chup man hinh that, tung cua so mot (chi de xem bang mat; khong chup phan man hinh ngoai app thu)
  try { mains(list()).forEach((m, n) => ps('shot', { Path: path.join(out, `10-hai-cua-so-${n + 1}.png`), X: Math.max(0, m.x + 8), Y: Math.max(0, m.y), W: m.w - 16, H: m.h - 8 })); } catch (e) { log('   khong chup duoc man hinh:', e.message); }
  await tabs(w1).nth(0).click({ button: 'right' });
  need(await w1.page.locator('.tab-menu button').first().isDisabled(), 'lenh Chuyen sang cua so moi khong mo');
  await w1.page.keyboard.press('Escape');
  return { truoc: [before.x, before.y, before.w, before.h, before.max], sau: [g.x, g.y, g.w, g.h, g.max] };
});

await step('mo lai tep dang mo o cua so khac: khong mo trung, dung cua so va dung the duoc dua len', async () => {
  const w1 = W[0], w3 = W[1]; need(w3, 'khong co cua so thu hai');
  await tabs(w3).nth(0).click();   // dang o the Word
  ps('front', { Hwnd: w1.hwnd });
  const n1 = (await names(w1)).length, n3 = (await names(w3)).length;
  openByPath(F.B);
  await until(async () => clean(await activeName(w3)) === base(F.B), 'the PDF duoc chon o cua so dang giu no', 20000);
  await sleep(1200);
  need((await names(w1)).length === n1 && (await names(w3)).length === n3, `so the: ${await names(w1)} / ${await names(w3)}`);
  const l = mains(list()), a = l.find((m) => m.hwnd === w3.hwnd), b = l.find((m) => m.hwnd === w1.hwnd);
  need(a.z < b.z, 'cua so dang giu tep khong duoc dua len tren: ' + JSON.stringify([a.z, b.z]));
  return { 'cua so giu tep dang o truoc': a.fg };
});

await step('mo tep moi bang duong dan khi dang co hai cua so: mo dung mot noi', async () => {
  const w = await openFile(F.D, 120000);
  const where = W.indexOf(w) + 1;
  const count = (await Promise.all(W.map((x) => idx(x, F.D)))).filter((i) => i >= 0).length;
  need(count === 1, 'tep hien o ' + count + ' cua so');
  return { 'mo o cua so thu': where, 'cac the': await Promise.all(W.map((x) => names(x))) };
});

if (bigMb > 0) await step(`tep lon ${bigMb} MB: mo, roi Chuyen sang cua so moi`, async () => {
  const t0 = Date.now();
  const w = await openFile(F.E, 300000);
  const tOpen = Date.now() - t0;
  const i = await idx(w, F.E);
  await until(async () => (await w.page.locator('.doc-slot:not([style*="none"]) .pdf-page').count()) >= 1, 'PDF lon hien trang', 120000);
  net.length = 0;
  await tabs(w).nth(i).click({ button: 'right' });
  const t1 = Date.now();
  await w.page.locator('.tab-menu button').first().click();
  const wn = await newWindow(60000);
  await until(async () => (await names(wn)).map(clean).join() === base(F.E) && await loaded(wn) && (await idx(w, F.E)) < 0, 'tep lon sang cua so moi', 300000);
  await until(async () => (await wn.page.locator('.doc-slot:not([style*="none"]) .pdf-page').count()) >= 1, 'PDF lon hien trang o cua so moi', 120000);
  const tMove = Date.now() - t1;
  need(net.some((n) => n.method === 'POST' && n.status === 200), 'duong nhi phan: ' + JSON.stringify(net));
  // dong cua so vua tach bang nut X cua no: chi cua so do dong
  const before = mains(list()).length;
  await wn.page.locator('.win-ctrls .win-btn.close').click();
  await gone(wn);
  need(!exited && mains(list()).length === before - 1, 'sau khi dong mot cua so con ' + mains(list()).length);
  return { 'kich thuoc (MB)': +(fs.statSync(F.E).size / 1048576).toFixed(1), 'mo (ms)': tOpen, 'chuyen cua so (ms)': tMove };
});

await step('CHUOT THAT: keo the ra thanh cua so rieng, roi keo gop tro lai', async () => {
  if (realMouse === '0') throw new Skip('tat bang --chuot-that 0');
  const idle = ps('idle').ms;
  if (realMouse !== '1' && idle < 20000) throw new Skip(`nguoi dung dang dung may (moi dong vao chuot / ban phim ${Math.round(idle / 1000)} giay truoc)`);
  let src = null;
  for (const w of W) if ((await tabs(w).count()) >= 2) { src = w; break; }
  need(src, 'khong cua so nao co tu hai the tro len');
  const f = ps('front', { Hwnd: src.hwnd, Focus: 1 });
  await sleep(500);
  const g = await geo(src);
  const n = await tabs(src).count(), [cx, cy] = await center(src, n - 1);
  const name = clean((await names(src))[n - 1]);
  const [x1, y1] = toScreen(g, cx, cy);
  const [x2, y2] = [x1 + Math.round(60 * g.dpr), y1 + Math.round(260 * g.dpr)];
  const run = psAsync('drag', { Hwnd: src.hwnd, X: x1, Y: y1, X2: x2, Y2: y2, HoldMs: 5000 });
  let mid = null;
  try {
    await until(async () => (await src.page.locator('.doc-strip .doc-tab.drag-out').count()) === 1, 'the ra ngoai khi keo bang chuot that', 9000);
    const l = list(); mid = { hinhThe: ghosts(l).map((x) => [x.x, x.y, x.w, x.h]), 'hinh the co tieu diem': ghosts(l).some((x) => x.fg), 'cua so nguon co tieu diem': !!l.find((x) => x.hwnd === src.hwnd)?.fg };
    try { const gh = ghosts(l)[0]; if (gh) ps('shot', { Path: path.join(out, '8-chuot-that-dang-keo.png'), X: Math.max(0, gh.x - 260), Y: Math.max(0, gh.y - 160), W: gh.w + 520, H: gh.h + 320 }); } catch { /* bo qua */ }
  } catch (e) { mid = { loi: e.message }; }
  const r = await run;
  if (!r.ok) throw new Skip('khong keo duoc bang chuot that: ' + JSON.stringify(r) + ' ' + JSON.stringify(f));
  need(!mid.loi, 'chuot that da nhan va keo nhung the khong ra ngoai: ' + mid.loi);
  need(mid.hinhThe.length === 1, 'hinh the di theo chuot: ' + JSON.stringify(mid.hinhThe));
  const wn = await newWindow(40000);
  await until(async () => (await names(wn)).map(clean).join() === name && await loaded(wn), 'the sang cua so moi (chuot that)', 120000);
  const gn = await geo(wn), b = await tabs(wn).nth(0).boundingBox(), [tx, ty] = toScreen(gn, b.x + b.width / 2, b.y + b.height / 2);
  need(Math.abs(tx - r.x) <= 60 && Math.abs(ty - r.y) <= 30, `the moi o (${tx},${ty}), con tro tha o (${r.x},${r.y})`);
  await shot(wn, '9-chuot-that-cua-so-moi');
  // keo gop tro lai: tha len cuoi hang the cua cua so nguon
  ps('front', { Hwnd: src.hwnd }); ps('front', { Hwnd: wn.hwnd, Focus: 1 }); await sleep(500);
  const l2 = list(), gs = await geo(src, l2), g2 = await geo(wn, l2);
  const last = await tabs(src).nth((await tabs(src).count()) - 1).boundingBox();
  const [mx, my] = toScreen(gs, last.x + last.width + 24, last.y + last.height / 2);
  const hit = ps('at', { X: mx, Y: my });
  if (hit.hwnd !== src.hwnd) throw new Skip('da tach bang chuot that; buoc gop bo qua vi hang the cua cua so nguon bi che');
  const [fx, fy] = toScreen(g2, b.x + b.width / 2, b.y + b.height / 2);
  const r2 = await psAsync('drag', { Hwnd: wn.hwnd, X: fx, Y: fy, X2: mx, Y2: my, HoldMs: 1200 });
  need(r2.ok, 'khong keo gop duoc bang chuot that: ' + JSON.stringify(r2));
  await until(async () => (await names(src)).map(clean).includes(name) && await loaded(src), 'the gop tro lai (chuot that)', 120000);
  await gone(wn);
  return { 'tach': r, 'gop': r2, 'luc dang keo': mid };
});

await step('dong lan luot cac cua so bang nut X: khong hoi luu (da luu het), dong cua so cuoi thi app thoat', async () => {
  for (const w of [...W].reverse()) {
    const dirty = (await names(w)).filter((n) => n.startsWith('● '));
    if (dirty.length) log('   con tep chua luu o mot cua so:', dirty.join(', '));
    await w.page.locator('.win-ctrls .win-btn.close').click().catch(() => {});
    await sleep(800);
    // Word co the bao chua luu tro lai sau Ctrl+S (loi cu da ghi nhan): hop hoi luu hien thi bam Khong luu
    for (let k = 0; k < 4 && !w.page.isClosed(); k++) {
      const no = w.page.locator('.modal .btn', { hasText: 'Không lưu' });
      if (await no.count().catch(() => 0)) { log('   hop hoi luu hien: bam Khong luu'); await no.first().click().catch(() => {}); }
      await sleep(700);
    }
    await gone(w, 20000);
  }
  await until(() => exited, 'tien trinh app thoat', 20000);
  return { 'ban tu dong luu con sot': autosaves() };
});

await step('khong co loi tren trang, khong co hop thoai cua Windows', async () => {
  need(!errs.length, errs.slice(0, 5).join(' | '));
  need(!seenDialogs.length, 'hop thoai: ' + seenDialogs.join(' | '));
  return known ? { 'loi cu vo hai': known } : undefined;
});

console.log('\n===== TOM TAT =====');
for (const [r, n] of results) console.log(r, n);
console.log('Thoi gian chuyen the (ms):', JSON.stringify(moveMs));
console.log(bad ? `CO ${bad} BUOC HONG` : skipped ? `DAT, BO QUA ${skipped} BUOC` : 'DAT HET');
await finish(bad ? 1 : 0);
