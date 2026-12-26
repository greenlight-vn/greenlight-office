// Kiểm thử: phông và cỡ chữ của Văn bản còn nguyên sau khi gõ thêm (cả vào dòng trống, ô bảng trống), lưu .docx rồi mở lại.
// Chạy hai lượt: trình soạn ONLYOFFICE (app Windows) và trình soạn gọn (bản web, app máy tính bảng).
//
// Lỗi cũ của trình soạn gọn (có tới bản 1.4.47): dòng trống và ô trống của biểu mẫu quên phông của dấu đoạn, chữ gõ vào thành phông mặc định
// và bị lưu như vậy. Trình soạn ONLYOFFICE không có lỗi này; lượt của nó để giữ cho đúng về sau.
//
// Chạy: cd app && npm run build && node test/word-fonts.mjs    (GL_REPO=<thư mục mã nguồn khác>: chạy trên một bản dựng khác)
// Lượt ONLYOFFICE cần lõi: node onlyoffice/fetch.mjs --platform linux. Thiếu lõi thì bỏ qua lượt đó.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const repo = process.env.GL_REPO ? path.resolve(process.env.GL_REPO) : path.resolve(import.meta.dirname, '..', '..');
const app = path.join(repo, 'app'), dist = path.join(app, 'dist');
const pw = (() => { try { return require('playwright'); } catch { return require('/opt/node-tools/node_modules/playwright'); } })();
const JSZip = createRequire(path.join(app, 'package.json'))('jszip');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!fs.existsSync(path.join(dist, 'index.html'))) { console.error('Chưa có bản dựng: chạy "npm run build" trong app/ trước'); process.exit(2); }
const ooRoot = path.join(repo, 'onlyoffice', 'dist', process.platform === 'win32' ? 'win' : 'linux');
const oo = fs.existsSync(path.join(ooRoot, 'version.json'))
  ? (await import(pathToFileURL(path.join(repo, 'onlyoffice', 'server.mjs')).href)).createOnlyoffice({ root: ooRoot, glDir: path.join(repo, 'onlyoffice', 'gl'), cacheDir: fs.mkdtempSync(path.join(os.tmpdir(), 'gl-word-fonts-')) }) : null;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.woff2': 'font/woff2' };
let engine = false; // lượt đang chạy có lõi ONLYOFFICE hay không
const web = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/onlyoffice/')) { if (!engine || !(await oo.handle(req, res))) res.writeHead(404).end(); return; }
    let f = path.join(dist, decodeURIComponent(url.pathname));
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!f.startsWith(dist) || !fs.existsSync(f)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  } catch (e) { if (!res.headersSent) res.writeHead(500); res.end(String(e)); }
});
await new Promise((r) => web.listen(0, '127.0.0.1', r));
const BASE = `http://localhost:${web.address().port}/`;

/* ---------- Tệp mẫu: mỗi đoạn một phông, có dòng trống và ô trống; phông mặc định của tệp là Calibri 11 ---------- */
const T = 'Times New Roman';
async function sample() {
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const M = 'application/vnd.openxmlformats-officedocument.wordprocessingml.', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006/';
  const rPr = (f, s, x = '') => `<w:rPr><w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}"/>${x}<w:sz w:val="${s * 2}"/><w:szCs w:val="${s * 2}"/></w:rPr>`;
  const p = (t, ...a) => `<w:p><w:pPr>${rPr(...a)}</w:pPr>${t ? `<w:r>${rPr(...a)}<w:t>${t}</w:t></w:r>` : ''}</w:p>`;
  const cell = (x) => `<w:tc><w:tcPr><w:tcW w:w="4500" w:type="dxa"/></w:tcPr>${x}</w:tc>`;
  const z = new JSZip();
  z.file('[Content_Types].xml', `${HEAD}<Types xmlns="${P}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${M}document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${M}styles+xml"/></Types>`);
  z.file('_rels/.rels', `${HEAD}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`);
  z.file('word/_rels/document.xml.rels', `${HEAD}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${R}/styles" Target="styles.xml"/></Relationships>`);
  z.file('word/styles.xml', `${HEAD}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`);
  z.file('word/document.xml', `${HEAD}<w:document ${W}><w:body>${p('Mot', T, 13)}${p('Hai', 'UTM Khong Co', 15)}${p('', T, 16, '<w:b/>')}${p('Bon', '.VnTime', 14)}<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="4500"/><w:gridCol w:w="4500"/></w:tblGrid><w:tr>${cell(p('O mot', T, 12))}${cell(p('', T, 12))}</w:tr></w:tbl>${p('Cuoi', 'Tahoma', 10)}${p('', 'Verdana', 18)}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>`);
  return z.generateAsync({ type: 'nodebuffer' });
}
/** [chữ, phông, cỡ, đậm] của từng đoạn; đoạn trống: theo dấu đoạn */
async function read(buf) {
  const x = await (await JSZip.loadAsync(buf)).file('word/document.xml').async('string');
  return (x.match(/<w:p[ >].*?<\/w:p>/gs) || []).map((p) => {
    const runs = (p.match(/<w:r[ >].*?<\/w:r>/gs) || []).filter((r) => /<w:t[ >]/.test(r)), text = runs.map((r) => r.replace(/<[^>]+>/g, '')).join('');
    const look = (r) => [/w:ascii="([^"]*)"/.exec(r)?.[1] ?? null, Number(/<w:sz w:val="(\d+)"/.exec(r)?.[1]) / 2, /<w:b ?\/>|<w:b w:val="(1|true)"/.test(r) ? 1 : 0];
    const all = [...new Set((runs.length ? runs : [p]).map((r) => JSON.stringify(look(r))))];
    return [text, ...(all.length === 1 ? JSON.parse(all[0]) : ['nhiều kiểu: ' + all.join(' ')])];
  });
}

const browser = await pw.chromium.launch({ args: ['--no-sandbox'] });
async function open(buffer) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 950 }, acceptDownloads: true });
  await ctx.route((u) => u.hostname !== 'localhost' && /^https?:/.test(u.protocol), (r) => r.abort());
  await ctx.addInitScript((oo) => { localStorage.setItem('gl.lang', 'vi'); if (oo) window.__GL_ONLYOFFICE__ = oo; }, engine ? BASE + 'onlyoffice/' : '');
  const page = await ctx.newPage();
  page.setDefaultTimeout(60000);
  await page.goto(BASE);
  await page.locator('input[type=file][multiple]').first().setInputFiles({ name: 'mau.docx', mimeType: 'application/octet-stream', buffer });
  if (engine) {
    await page.waitForFunction(() => document.querySelector('.oo-wrap')?.getAttribute('data-ready') === '1', null, { timeout: 120000 });
    await sleep(1500);
    const b = await page.locator('.oo-host iframe').first().boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + 420);
  } else {
    await page.getByRole('button', { name: 'Cho phép Soạn thảo' }).last().click();
    await page.locator('.ProseMirror').first().waitFor();
    await sleep(1200);
    await page.locator('.ProseMirror p').first().click();
  }
  return {
    page,
    save: async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]); return fs.readFileSync(await d.path()); },
    close: () => ctx.close(),
  };
}

let n = 0, failed = 0;
const step = (name, a, b) => { try { assert.deepEqual(a, b); console.log(`✓ ${++n}. ${name}`); } catch (e) { failed++; console.log(`✗ ${++n}. ${name}\n    ${e.message.split('\n').slice(0, 40).join('\n    ')}`); } };
for (const name of ['ONLYOFFICE', 'trình soạn gọn']) {
  engine = name === 'ONLYOFFICE';
  if (engine && !oo) { console.log('Bỏ qua lượt ONLYOFFICE: chưa có lõi'); continue; }
  const src = await sample();
  let e = await open(src);
  const k = e.page.keyboard, down = async () => { await k.press('ArrowDown'); await k.press('End'); };
  await k.press('Control+Home'); await k.press('End'); await k.type(' them'); await k.press('Enter'); await k.type('Moi');
  await down(); await k.type(' them');
  await down(); await k.type('Dong trong');
  await down(); await k.type(' them');
  await down(); await k.press('Tab'); await k.type('O trong');
  await sleep(400);
  const first = await e.save();
  await e.close();
  const want = [['Mot them', T, 13, 0], ['Moi', T, 13, 0], ['Hai them', 'UTM Khong Co', 15, 0], ['Dong trong', T, 16, 1], ['Bon them', '.VnTime', 14, 0], ['O mot', T, 12, 0], ['O trong', T, 12, 0], ['Cuoi', 'Tahoma', 10, 0], ['', 'Verdana', 18, 0]];
  step(`${name}: gõ thêm vào từng đoạn, dòng trống, ô trống rồi lưu: đúng phông, cỡ của chỗ đó`, await read(first), want);
  e = await open(first);
  await k.press.call(e.page.keyboard, 'Control+End'); await e.page.keyboard.type('Het');
  await sleep(400);
  want[8][0] = 'Het';
  step(`${name}: mở lại, gõ vào dòng trống cuối, lưu lần hai: vẫn đúng`, await read(await e.save()), want);
  await e.close();
}
await browser.close(); web.close();
console.log(failed ? `\n${failed}/${n} ca hỏng` : `\nĐạt cả ${n} ca`);
process.exit(failed ? 1 : 0);
