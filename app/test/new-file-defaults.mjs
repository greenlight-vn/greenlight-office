// Kiểm thử: tệp mới tạo trong app theo Nghị định 30/2020/NĐ-CP (Phụ lục I), phông Times New Roman.
//   - Văn bản (trình soạn GreenLight và lõi ONLYOFFICE): A4, lề trên 2, dưới 2, trái 3, phải 2 cm, cỡ 13, canh đều, lùi đầu dòng 1,27 cm,
//     cách đoạn 6 pt, giãn 1,2 dòng, số trang cỡ 13 canh giữa trong lề trên, không hiện ở trang đầu. Bảng chèn vào không bị lùi đầu dòng.
//   - Bảng tính: Times New Roman 12, cả trang tính thêm sau. Trình chiếu: Times New Roman; tệp có sẵn giữ phông của tệp.
//
// Chạy: cd app && node test/new-file-defaults.mjs [thư mục lưu ảnh chụp]   (tự bật máy chủ Vite)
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
const JSZip = require('jszip'), PptxGenJS = require('pptxgenjs');
const shots = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const vite = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false, allowedHosts: ['app.gl.test'] } });
await vite.listen();
const url = `http://app.gl.test:${vite.httpServer.address().port}/`;
const browser = await pw.chromium.launch({ args: ['--no-sandbox', '--host-resolver-rules=MAP *.gl.test 127.0.0.1'] });
let n = 0, failed = 0;
const step = async (name, fn) => { try { await fn(); console.log(`✓ ${++n}. ${name}`); } catch (e) { failed++; console.log(`✗ ${++n}. ${name}\n    ${String(e.message).split('\n').slice(0, 24).join('\n    ')}`); } };

async function start(oo) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: shots ? 2 : 1, acceptDownloads: true });
  await ctx.addInitScript((base) => { localStorage.setItem('gl.theme', 'light'); if (base) window.__GL_ONLYOFFICE__ = base; }, oo ?? '');
  if (!oo) await ctx.route(/\/onlyoffice\//, (r) => r.fulfill({ status: 404 })); // Vite phục vụ lõi ONLYOFFICE nếu đã tải về
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  await p.goto(url);
  const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await p.screenshot({ path: path.join(shots, `${name}.png`) }); } };
  const make = (label) => p.locator('.hd-new-btn', { hasText: label }).first().click();
  const saved = async () => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.keyboard.press('Control+s')]); return JSZip.loadAsync(fs.readFileSync(await d.path())); };
  return { ctx, p, shot, make, saved };
}
const attr = (xml, tag, a) => xml.match(new RegExp(`<${tag}\\b[^>]*\\b${a}="([^"]*)"`))?.[1];
const near = (v, want, by, what) => assert.ok(Math.abs(+v - want) <= by, `${what}: ${v}, cần ${want}`);

/** Tệp .docx vừa lưu có đúng thể thức không; `text`: chữ đã gõ ở hai đoạn đầu */
async function checkDocx(z, text) {
  const doc = await z.file('word/document.xml').async('string'), styles = await z.file('word/styles.xml').async('string');
  const sect = doc.match(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/g).at(-1);
  near(attr(sect, 'w:pgSz', 'w:w'), 11906, 5, 'rộng'); near(attr(sect, 'w:pgSz', 'w:h'), 16838, 5, 'cao');
  for (const [k, v] of Object.entries({ top: 1134, bottom: 1134, left: 1701, right: 1134 })) near(attr(sect, 'w:pgMar', `w:${k}`), v, 6, `lề ${k}`);
  assert.match(sect, /<w:titlePg/);
  const paras = doc.match(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g).filter((x) => text.some((t) => x.replace(/<[^>]+>/g, '').includes(t)));
  assert.equal(paras.length, text.length);
  const dflt = styles.match(/<w:docDefaults>[\s\S]*?<\/w:docDefaults>/)[0], normal = styles.match(/<w:style\b[^>]*w:default="1"[^>]*>[\s\S]*?<\/w:style>/g)?.find((s) => /w:type="paragraph"/.test(s)) ?? '';
  const eff = (x, tag, a) => attr(x, tag, a) ?? attr(normal, tag, a) ?? attr(dflt, tag, a);
  for (const x of paras) {
    assert.equal(eff(x, 'w:jc', 'w:val'), 'both');
    near(eff(x, 'w:ind', 'w:firstLine'), 720, 3, 'lùi đầu dòng');
    near(eff(x, 'w:spacing', 'w:after'), 120, 1, 'cách đoạn');
    near(eff(x, 'w:spacing', 'w:line'), 288, 2, 'giãn dòng');
    // Không ghi phông = Times New Roman (mặc định của OOXML; lõi ONLYOFFICE bỏ qua khi trùng mặc định)
    assert.equal(eff(x, 'w:rFonts', 'w:ascii') ?? 'Times New Roman', 'Times New Roman');
    assert.equal(eff(x, 'w:sz', 'w:val'), '26');
  }
  // Số trang: chỉ ở đầu trang thường, trang đầu không có
  const rels = await z.file('word/_rels/document.xml.rels').async('string');
  const part = async (type) => {
    const ref = sect.match(new RegExp(`<w:headerReference\\b[^>]*w:type="${type}"[^>]*>`))[0], id = ref.match(/r:id="([^"]+)"/)[1];
    return z.file('word/' + rels.match(new RegExp(`<Relationship\\b[^>]*Id="${id}"[^>]*>`))[0].match(/Target="([^"]+)"/)[1].replace(/^\/?word\//, '')).async('string');
  };
  const num = await part('default');
  assert.match(num, /PAGE/); assert.equal(attr(num, 'w:jc', 'w:val'), 'center'); assert.equal(attr(num, 'w:sz', 'w:val'), '26');
  assert.doesNotMatch(await part('first'), /PAGE/);
  return doc;
}

/* ---------- Trình soạn GreenLight (bản web, máy tính bảng) ---------- */
{
  const { ctx, p, shot, make, saved } = await start();
  await step('Văn bản mới (trình soạn GreenLight): thể thức Nghị định 30', async () => {
    await make('Tài liệu trống');
    await p.locator('.ProseMirror').first().click();
    await p.keyboard.type('Đoạn thứ nhất'); await p.keyboard.press('Enter'); await p.keyboard.type('Đoạn thứ hai');
    const css = await p.locator('.ProseMirror p').first().evaluate((e) => { const c = getComputedStyle(e); return [c.fontFamily.split(',')[0].replace(/["']/g, ''), c.fontSize, c.textAlign, c.textIndent]; });
    assert.deepEqual(css, ['Times New Roman', '17.3333px', 'justify', '48px']);
    await shot('word-greenlight');
    await checkDocx(await saved(), ['Đoạn thứ nhất', 'Đoạn thứ hai']);
  });
  await step('Số trang: trang 1 không hiện, trang 2 hiện', async () => {
    for (let i = 0; i < 45; i++) await p.keyboard.press('Enter');
    await sleep(1500);
    assert.deepEqual(await p.locator('.hf-num').allTextContents(), ['2']);
  });
  await ctx.close();
}

/* ---------- Bảng tính ---------- */
{
  const { ctx, p, shot, make, saved } = await start();
  await step('Bảng tính mới: Times New Roman 12, cả trang tính thêm sau', async () => {
    await make('Sổ làm việc trống');
    await p.waitForFunction(() => window.__glUniver?.getActiveWorkbook() && [...document.querySelectorAll('canvas')].some((c) => c.getBoundingClientRect().height > 200), null, { timeout: 60000 });
    await sleep(1500);
    const style = () => p.evaluate(() => { const ws = window.__glUniver.getActiveWorkbook().getActiveSheet(), sh = ws.getSheet(), s = sh.getComposedCellStyleByCellData(0, 0, {}) ?? {}; return [s.ff, s.fs, sh.getColumnWidth(0), sh.getRowHeight(0)]; });
    const want = ['Times New Roman', 12, 72, 21];
    assert.deepEqual(await style(), want);
    await p.evaluate(async () => { const wb = window.__glUniver.getActiveWorkbook(); wb.getActiveSheet().getRange('A1').setValue('Họ và tên'); await window.__glUniver.executeCommand('sheet.command.insert-sheet'); });
    await sleep(800);
    assert.equal(await p.evaluate(() => window.__glUniver.getActiveWorkbook().getSheets().length), 2);
    assert.deepEqual(await style(), want);
    await p.evaluate(() => window.__glUniver.getActiveWorkbook().getActiveSheet().getRange('B2').setValue(2.5));
    await sleep(300);
    await shot('excel');
    const z = await saved(), st = await z.file('xl/styles.xml').async('string');
    const font = st.match(/<fonts\b[^>]*>\s*<font>([\s\S]*?)<\/font>/)[1];
    assert.equal(attr(font, 'name', 'val'), 'Times New Roman'); assert.equal(attr(font, 'sz', 'val'), '12');
    const s1 = await z.file('xl/worksheets/sheet1.xml').async('string');
    assert.equal(attr(s1, 'pageSetup', 'paperSize'), '9');
    near(attr(s1, 'pageMargins', 'left'), 1.18, 0.01, 'lề trái'); near(attr(s1, 'pageMargins', 'right'), 0.79, 0.01, 'lề phải');
  });
  await ctx.close();
}

/* ---------- Trình chiếu ---------- */
{
  const { ctx, p, shot, make } = await start();
  const slides = async () => { for (let i = 0; i < 100; i++) { const f = p.frames().find((x) => /slides\//.test(x.url())); if (f && await f.evaluate(() => !!window.snapshotSlides && !document.body.inert).catch(() => false)) return f; await sleep(150); } throw Error('Trình chiếu không mở'); };
  const faces = async (z) => { const x = (await Promise.all(Object.keys(z.files).filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k)).map((k) => z.file(k).async('string')))).join(''); return [...new Set([...x.matchAll(/<a:latin typeface="([^"]+)"/g)].map((m) => m[1]))]; };
  const addBox = (f) => f.evaluate(() => { [...document.querySelectorAll('button')].find((e) => e.textContent.includes('Hộp chữ')).click(); });
  const packed = async (f) => JSZip.loadAsync(Uint8Array.from(await f.evaluate(async () => [...new Uint8Array((await window.snapshotSlides()).data)])));
  await step('Trình chiếu mới: Times New Roman', async () => {
    await make('Bản trình bày trống');
    const f = await slides();
    await sleep(800);
    await addBox(f);
    await sleep(500);
    await shot('slides');
    assert.deepEqual(await faces(await packed(f)), ['Times New Roman']);
  });
  await step('Tệp .pptx có sẵn: chữ thêm vào theo phông của tệp', async () => {
    const x = new PptxGenJS(); x.layout = 'LAYOUT_WIDE';
    x.addSlide().addText('Tệp có sẵn dùng phông Verdana', { x: 1, y: 1, w: 8, h: 1, fontFace: 'Verdana', fontSize: 24 });
    const p2 = await ctx.newPage();
    await p2.goto(url);
    await p2.locator('input[type=file][multiple]').first().setInputFiles({ name: 'cu.pptx', mimeType: 'application/octet-stream', buffer: await x.write({ outputType: 'nodebuffer' }) });
    let f; for (let i = 0; i < 100 && !(f = p2.frames().find((q) => /slides\//.test(q.url()))); i++) await sleep(150);
    await f.getByText('Tệp có sẵn dùng phông Verdana').first().waitFor();
    await sleep(500);
    await addBox(f);
    await sleep(500);
    const z = await packed(f);
    assert.match(await z.file('ppt/slides/slide1.xml').async('string'), /Nhập văn bản/);
    assert.deepEqual(await faces(z), ['Verdana']);
  });
  await ctx.close();
}

/* ---------- Văn bản bằng lõi ONLYOFFICE (app Windows, Linux) ---------- */
const ooRoot = path.join(repo, 'onlyoffice', 'dist', process.platform === 'win32' ? 'win' : 'linux');
if (!fs.existsSync(path.join(ooRoot, 'version.json'))) console.log('Bỏ qua phần ONLYOFFICE: chưa có lõi (node onlyoffice/fetch.mjs --platform linux)');
else {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-new-'));
  const oo = (await import(pathToFileURL(path.join(repo, 'onlyoffice', 'server.mjs')).href)).createOnlyoffice({ root: ooRoot, glDir: path.join(repo, 'onlyoffice', 'gl'), cacheDir: path.join(tmp, 'oo') });
  const web = httpServer(async (req, res) => { try { if (!(await oo.handle(req, res))) res.writeHead(404).end(); } catch (e) { if (!res.headersSent) res.writeHead(500); res.end(String(e)); } });
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  const { ctx, p, shot, make, saved } = await start(`http://oo.gl.test:${web.address().port}/onlyoffice/`);
  await step('Văn bản mới (lõi ONLYOFFICE): thể thức Nghị định 30, bảng chèn vào', async () => {
    await make('Tài liệu trống');
    await p.waitForFunction(() => [...document.querySelectorAll('.oo-wrap')].some((e) => e.offsetHeight > 0 && e.getAttribute('data-ready')), null, { timeout: 90000 }).catch(() => sleep(8000));
    const h = await p.locator('.oo-host iframe:visible').first().elementHandle(), box = await h.boundingBox(), f = await h.contentFrame();
    await p.mouse.click(box.x + box.width / 2, box.y + 480);
    await p.keyboard.type('Đoạn thứ nhất', { delay: 20 }); await p.keyboard.press('Enter'); await p.keyboard.type('Đoạn thứ hai', { delay: 20 }); await p.keyboard.press('Enter');
    await sleep(500);
    await shot('word-onlyoffice');
    await f.evaluate(() => { const a = window.Asc?.editor ?? window.editor; a.put_Table(2, 2); });
    await sleep(800);
    await shot('word-onlyoffice-bang');
    const z = await saved();
    if (shots) fs.writeFileSync(path.join(shots, 'word-onlyoffice.docx'), await z.generateAsync({ type: 'nodebuffer' }));
    const doc = await checkDocx(z, ['Đoạn thứ nhất', 'Đoạn thứ hai']);
    const tbl = doc.match(/<w:tbl>[\s\S]*<\/w:tbl>/)?.[0] ?? '';
    assert.ok(tbl, 'có bảng');
    assert.ok(!/w:firstLine="(?!0")/.test(tbl), 'ô bảng không lùi đầu dòng: ' + tbl.match(/<w:ind[^>]*>/)?.[0]);
  });
  await ctx.close();
  web.close(); fs.rmSync(tmp, { recursive: true, force: true });
}
await browser.close(); await vite.close();
console.log(failed ? `${failed} bước lỗi` : 'Đạt tất cả');
process.exit(failed ? 1 : 0);
