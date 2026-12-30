// Kiểm thử: mẫu văn bản hành chính ở trang Mới (Nghị định 30/2020/NĐ-CP).
//   - Trang Mới có đủ 10 mẫu; bấm mẫu nào mở tài liệu mới của mẫu đó, chưa đánh dấu "chưa lưu", lưu ra .docx đúng tên.
//   - Mỗi mẫu: A4, lề 2/2/3/2 cm, chỉ dùng Times New Roman, số trang từ trang 2, vừa số trang dự kiến; đủ Quốc hiệu, Tiêu ngữ, số ký hiệu, Nơi nhận.
//   - Trình soạn GreenLight (bản web): đường kẻ dưới Quốc hiệu hiện ra và còn sau khi lưu.
//   - Khung ONLYOFFICE trong Thông tin ứng dụng: có ở cả bản không kèm lõi, nói rõ bản đó không dùng ONLYOFFICE.
//
// Chạy: cd app && node test/gov-templates.mjs [thư mục lưu ảnh chụp và tệp .docx]   (GL_PHAN=web hoặc GL_PHAN=oo: chỉ chạy một phần)
// Phần ONLYOFFICE cần lõi: node onlyoffice/fetch.mjs --platform linux (hoặc win). Thiếu lõi thì bỏ qua phần đó.
import { createServer as httpServer } from 'node:http';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..'), repo = path.resolve(root, '..');
const pw = (() => { try { return require('playwright'); } catch { return require('/opt/node-tools/node_modules/playwright'); } })();
const { createServer } = await import(require.resolve('vite'));
const JSZip = require('jszip');
const out = process.argv[2];
if (out) fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// nhãn, ký hiệu, tên loại in trong văn bản, số trang
const MAU = [
  ['Công văn', 'Số: …/…-…', 'V/v', 1], ['Quyết định', '/QĐ-', 'QUYẾT ĐỊNH', 1], ['Tờ trình', '/TTr-', 'TỜ TRÌNH', 1], ['Thông báo', '/TB-', 'THÔNG BÁO', 1], ['Báo cáo', '/BC-', 'BÁO CÁO', 1],
  ['Kế hoạch', '/KH-', 'KẾ HOẠCH', 1], ['Biên bản họp', '/BB-', 'BIÊN BẢN', 1], ['Giấy mời', '/GM-', 'GIẤY MỜI', 1], ['Giấy giới thiệu', '/GGT-', 'GIẤY GIỚI THIỆU', 1], ['Giấy nghỉ phép', '/GNP-', 'GIẤY NGHỈ PHÉP', 1],
];
const vite = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false, allowedHosts: ['app.gl.test'] } });
await vite.listen();
const url = `http://app.gl.test:${vite.httpServer.address().port}/`;
const browser = await pw.chromium.launch({ args: ['--no-sandbox', '--host-resolver-rules=MAP *.gl.test 127.0.0.1'] });
let n = 0, failed = 0;
const step = async (name, fn) => { try { await fn(); console.log(`✓ ${++n}. ${name}`); } catch (e) { failed++; console.log(`✗ ${++n}. ${name}\n    ${String(e.message).split('\n').slice(0, 12).join('\n    ')}`); } };
const attr = (xml, tag, a) => xml?.match(new RegExp(`<${tag}\\b[^>]*\\b${a}="([^"]*)"`))?.[1];
const near = (v, want, by, what) => assert.ok(Math.abs(+v - want) <= by, `${what}: ${v}, cần ${want}`);

async function start(oo) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: out ? 2 : 1, acceptDownloads: true });
  await ctx.addInitScript((base) => { localStorage.setItem('gl.theme', 'light'); if (base) window.__GL_ONLYOFFICE__ = base; }, oo ?? '');
  if (!oo) await ctx.route(/\/onlyoffice\//, (r) => r.fulfill({ status: 404 }));
  const p = await ctx.newPage();
  p.setDefaultTimeout(30000);
  p.on('pageerror', (e) => console.log('    lỗi trang:', e.message));
  await p.goto(url);
  const shot = (name) => (out ? p.screenshot({ path: path.join(out, `${name}.png`) }) : null);
  const nav = (label) => p.locator('.bs-item', { hasText: label }).first().click();
  const home = () => p.getByText('Trang chủ', { exact: true }).first().click();
  const saved = async () => { const [d] = await Promise.all([p.waitForEvent('download'), p.keyboard.press('Control+s')]); return [(await p.locator('.doc-tab.on .tab-name').innerText()).replace('● ', ''), fs.readFileSync(await d.path())]; };
  return { ctx, p, shot, nav, home, saved };
}
async function check(buf, [label, sign, name]) {
  const z = await JSZip.loadAsync(buf), doc = await z.file('word/document.xml').async('string');
  const sect = doc.match(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/g).at(-1), text = doc.replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '');
  near(attr(sect, 'w:pgSz', 'w:w'), 11906, 5, 'rộng');
  for (const [k, v] of Object.entries({ top: 1134, bottom: 1134, left: 1701, right: 1134 })) near(attr(sect, 'w:pgMar', `w:${k}`), v, 6, `lề ${k}`);
  assert.match(sect, /<w:titlePg/);
  for (const s of ['CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', 'Độc lập - Tự do - Hạnh phúc', 'Nơi nhận:', 'Lưu: VT', sign, name]) assert.ok(text.includes(s), `${label}: thiếu "${s}"`);
  const fonts = new Set([...doc.matchAll(/w:ascii="([^"]+)"/g)].map((m) => m[1]));
  assert.deepEqual([...fonts].filter((f) => f !== 'Times New Roman'), []);
  assert.ok((doc.match(/<w:pBdr>/g) ?? []).length >= 2, `${label}: mất đường kẻ dưới Quốc hiệu`);
}

const only = process.env.GL_PHAN;
/* ---------- Trình soạn GreenLight (bản web, máy tính bảng) ---------- */
if (only !== 'oo') {
const web = await start();
await step('Trang Mới có đủ 10 mẫu', async () => {
  await web.nav('Mới');
  assert.deepEqual(await web.p.locator('.new-tiles').nth(1).locator('.tile-label').allTextContents(), MAU.map((m) => m[0]));
  await web.shot('trang-moi');
});
for (const [i, m] of MAU.entries()) await step(`Trình soạn GreenLight: ${m[0]}`, async () => {
  if (i) { await web.home(); await web.nav('Mới'); }
  await web.p.locator('.tile', { hasText: m[0] }).last().click();
  const ed = web.p.locator('.ProseMirror:visible').first();
  await ed.getByText('Độc lập - Tự do - Hạnh phúc').waitFor();
  await sleep(600);
  assert.ok(await ed.evaluate((e) => [...e.querySelectorAll('p')].filter((x) => getComputedStyle(x).borderTopStyle === 'solid').length) >= 2, 'không thấy đường kẻ');
  await web.shot(`gl-${i + 1}`);
  const [name, buf] = await web.saved();
  assert.match(name, new RegExp(`^${m[0]} \\d+\\.docx`));
  await check(buf, m);
});
await step('Thông tin ứng dụng: bản web ghi nhận ONLYOFFICE và nói rõ không dùng lõi này', async () => {
  await web.home(); await web.nav('Tùy chọn');
  const box = web.p.locator('.about-oo'), text = await box.innerText();
  for (const s of ['ONLYOFFICE', 'Ascensio System SIA', 'Bản này không có ONLYOFFICE', 'ONLYOFFICE is a trademark of Ascensio System SIA.']) assert.ok(text.includes(s), `thiếu "${s}"`);
  assert.match(await web.p.locator('.about-table').innerText(), /Lõi soạn thảo\s+Trình soạn GreenLight/);
  await web.shot('tuy-chon-web');
});
await web.ctx.close();
}

/* ---------- Lõi ONLYOFFICE (app Windows, Linux) ---------- */
const ooRoot = path.join(repo, 'onlyoffice', 'dist', process.platform === 'win32' ? 'win' : 'linux');
if (only === 'web') { /* bỏ phần này */ } else if (!fs.existsSync(path.join(ooRoot, 'version.json'))) console.log('Bỏ qua phần ONLYOFFICE: chưa có lõi');
else {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-mau-'));
  const oo = (await import(pathToFileURL(path.join(repo, 'onlyoffice', 'server.mjs')).href)).createOnlyoffice({ root: ooRoot, glDir: path.join(repo, 'onlyoffice', 'gl'), cacheDir: path.join(tmp, 'oo') });
  const srv = httpServer(async (req, res) => { try { if (!(await oo.handle(req, res))) res.writeHead(404).end(); } catch (e) { if (!res.headersSent) res.writeHead(500); res.end(String(e)); } });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const a = await start(`http://oo.gl.test:${srv.address().port}/onlyoffice/`);
  for (const [i, m] of MAU.entries()) await step(`Lõi ONLYOFFICE: ${m[0]}`, async () => {
    if (i) await a.home();
    await a.nav('Mới');
    await a.p.locator('.tile', { hasText: m[0] }).last().click();
    await a.p.waitForFunction(() => [...document.querySelectorAll('.oo-wrap')].some((e) => e.offsetHeight > 0 && e.getAttribute('data-ready')), null, { timeout: 90000 });
    const f = await (await a.p.locator('.oo-host iframe:visible').first().elementHandle()).contentFrame();
    await sleep(1200);
    assert.equal(await f.evaluate(() => (window.Asc?.editor ?? window.editor).getCountPages()), m[3], 'số trang');
    await a.shot(`oo-${i + 1}`);
    const [name, buf] = await a.saved();
    assert.match(name, new RegExp(`^${m[0]} \\d+\\.docx`));
    if (out) fs.writeFileSync(path.join(out, `mau-${i + 1}.docx`), buf);
    await check(buf, m);
  });
  await step('Thông tin ứng dụng: app có lõi hiện phiên bản ONLYOFFICE', async () => {
    await a.home(); await a.nav('Tùy chọn');
    assert.match(await a.p.locator('.about-table').innerText(), /Lõi soạn thảo\s+ONLYOFFICE Docs 10\./);
    assert.ok(!(await a.p.locator('.about-oo').innerText()).includes('Bản này không có ONLYOFFICE'));
    await a.shot('tuy-chon-app');
  });
  await a.ctx.close();
  srv.close(); fs.rmSync(tmp, { recursive: true, force: true });
}
await browser.close(); await vite.close();
console.log(failed ? `${failed} bước lỗi` : 'Đạt tất cả');
process.exit(failed ? 1 : 0);
