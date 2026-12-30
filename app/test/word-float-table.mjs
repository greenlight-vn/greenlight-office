// Kiểm thử: bảng thường đứng sau bảng nổi (w:tblpPr) trong Văn bản không bị đặt đè lên bảng nổi.
//
// Lỗi cũ (có tới bản 1.4.50): hợp đồng có bảng "Bên A" là bảng nổi, ngay sau là bảng "Bên B" thường: hai bảng in chồng lên nhau, MS Word thì
// cho bảng sau xuống dưới hoặc sang trang. Sửa ở SDK_PATCHES (onlyoffice/fetch.mjs) và GL_OO_tablePlace (onlyoffice/gl/shim.js).
// Vị trí được đọc từ tệp PDF do trình soạn xuất ra, nên kiểm luôn cả đường In và Xuất PDF. Tài liệu mẫu đều tự dựng.
//
// Chạy: node onlyoffice/fetch.mjs --platform linux && cd app && npm run build && node test/word-float-table.mjs [chữ trong tên ca]
//       (GL_REPO=<thư mục mã nguồn khác>: chạy trên một bản dựng khác; GL_PDF=<thư mục>: giữ lại các tệp PDF để xem)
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
const pdfjs = await import(pathToFileURL(createRequire(path.join(app, 'package.json')).resolve('pdfjs-dist/legacy/build/pdf.mjs')).href);
const ooRoot = path.join(repo, 'onlyoffice', 'dist', process.platform === 'win32' ? 'win' : 'linux');
if (!fs.existsSync(path.join(dist, 'index.html')) || !fs.existsSync(path.join(ooRoot, 'version.json'))) { console.error('Thiếu bản dựng app hoặc lõi ONLYOFFICE (xem đầu tệp)'); process.exit(2); }
const oo = (await import(pathToFileURL(path.join(repo, 'onlyoffice', 'server.mjs')).href)).createOnlyoffice({ root: ooRoot, glDir: path.join(repo, 'onlyoffice', 'gl'), cacheDir: fs.mkdtempSync(path.join(os.tmpdir(), 'gl-float-table-')) });
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.woff2': 'font/woff2' };
const web = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/onlyoffice/')) { if (!(await oo.handle(req, res))) res.writeHead(404).end(); return; }
    let f = path.join(dist, decodeURIComponent(url.pathname));
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!f.startsWith(dist) || !fs.existsSync(f)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  } catch (e) { if (!res.headersSent) res.writeHead(500); res.end(String(e)); }
});
await new Promise((r) => web.listen(0, '127.0.0.1', r));
const BASE = `http://localhost:${web.address().port}/`;

/* ---------- Tài liệu mẫu ---------- */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const p = (t, x = '') => `<w:p><w:pPr><w:spacing w:after="0"/></w:pPr>${t ? `<w:r><w:t>${t}</w:t></w:r>` : ''}${x}</w:p>`;
const lines = (n) => Array.from({ length: n }, (_, i) => p(`Dong ${i + 1}`)).join('');
/** Bảng hai cột; ô đầu mỗi dòng ghi <tên><số dòng>. o: rows, w (twip), h (chiều cao dòng), float = thuộc tính của w:tblpPr, jc, auto = tự co, cell = thêm vào ô cuối dòng đầu */
function tbl(name, o) {
  const w = o.w ?? 9000, c1 = Math.round(w * 0.3), c2 = w - c1;
  const cell = (cw, x) => `<w:tc><w:tcPr><w:tcW w:w="${cw}" w:type="dxa"/></w:tcPr>${x}</w:tc>`;
  const rows = Array.from({ length: o.rows }, (_, i) => `<w:tr><w:trPr><w:trHeight w:val="${o.h ?? 400}" w:hRule="atLeast"/></w:trPr>${cell(c1, p(name + (i + 1)))}${cell(c2, p('noi dung', i ? '' : o.cell))}</w:tr>`).join('');
  return `<w:tbl><w:tblPr>${o.float ? `<w:tblpPr w:leftFromText="180" w:rightFromText="180" ${o.float}/>` : ''}<w:tblW w:w="${o.auto ? 0 : w}" w:type="${o.auto ? 'auto' : 'dxa'}"/>${o.jc ? `<w:jc w:val="${o.jc}"/>` : ''}${o.auto ? '' : '<w:tblLayout w:type="fixed"/>'}<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((b) => `<w:${b} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`).join('')}</w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="${c1}"/><w:gridCol w:w="${c2}"/></w:tblGrid>${rows}</w:tbl>`;
}
const TEXT = 'w:vertAnchor="text" w:horzAnchor="text"';
/** Ảnh nổi chữ chạy quanh, đặt trong ô: buộc trình soạn dàn lại trang nhiều lượt */
const PIC = '<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="114300" distR="114300" simplePos="0" relativeHeight="2" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:posOffset>900000</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>20000</wp:posOffset></wp:positionV><wp:extent cx="360000" cy="360000"/><wp:wrapSquare wrapText="bothSides"/><wp:docPr id="1" name="Anh"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="1" name="Anh"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId3"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="360000" cy="360000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>';
async function docx(body, mode = 15) {
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
  const M = 'application/vnd.openxmlformats-officedocument.wordprocessingml.', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006/';
  const z = new JSZip();
  z.file('[Content_Types].xml', `${HEAD}<Types xmlns="${P}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="${M}document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${M}styles+xml"/><Override PartName="/word/settings.xml" ContentType="${M}settings+xml"/></Types>`);
  z.file('_rels/.rels', `${HEAD}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`);
  z.file('word/_rels/document.xml.rels', `${HEAD}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${R}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${R}/settings" Target="settings.xml"/><Relationship Id="rId3" Type="${R}/image" Target="media/a.png"/></Relationships>`);
  z.file('word/media/a.png', PNG);
  z.file('word/settings.xml', `${HEAD}<w:settings ${NS}><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="${mode}"/></w:compat></w:settings>`);
  z.file('word/styles.xml', `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`);
  z.file('word/document.xml', `${HEAD}<w:document ${NS}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1701" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return z.generateAsync({ type: 'nodebuffer' });
}

/* ---------- Mở, xuất PDF, đọc vị trí ---------- */
const browser = await pw.chromium.launch({ args: ['--no-sandbox'] });
async function open(buffer) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 950 }, acceptDownloads: true });
  await ctx.route((u) => u.hostname !== 'localhost' && /^https?:/.test(u.protocol), (r) => r.abort());
  await ctx.addInitScript((url) => { localStorage.setItem('gl.lang', 'vi'); window.__GL_ONLYOFFICE__ = url; }, BASE + 'onlyoffice/');
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.setDefaultTimeout(40000);
  await page.goto(BASE);
  await page.locator('input[type=file][multiple]').first().setInputFiles({ name: 'mau.docx', mimeType: 'application/octet-stream', buffer });
  await page.waitForFunction(() => document.querySelector('.oo-wrap')?.getAttribute('data-ready') === '1', null, { timeout: 60000 });
  await page.waitForTimeout(800);
  let turn = 0;
  return {
    page, errors, close: () => ctx.close(),
    /** Vị trí (mm, tính từ góc trái trên) của mọi chữ: { 'A1': { page, x, y }, ... } */
    async read(name) {
      await page.locator('.docwin:visible .file-tab').first().click();
      const [res] = await Promise.all([page.waitForResponse((r) => /\/gl\/dl\/.*\.pdf/.test(r.url())), page.locator('.backstage .bs-item', { hasText: /^\s*Xuất PDF\s*$/ }).click()]);
      const data = await res.body(), out = {};
      if (process.env.GL_PDF) { fs.mkdirSync(process.env.GL_PDF, { recursive: true }); fs.writeFileSync(path.join(process.env.GL_PDF, `${name.replace(/[^\p{L}\d]+/gu, '-').slice(0, 60)}-${++turn}.pdf`), data); }
      const pdf = await pdfjs.getDocument({ data: new Uint8Array(data), verbosity: 0 }).promise;
      for (let n = 1; n <= pdf.numPages; n++) {
        const pg = await pdf.getPage(n), H = pg.getViewport({ scale: 1 }).height, words = (await pg.getTextContent()).items.filter((i) => i.str.trim());
        // Trình soạn ghi từng chữ cái một: nối các mẩu nằm sát nhau trên cùng một dòng
        let cur = null;
        for (const i of words) {
          const x = i.transform[4], y = H - i.transform[5];
          if (cur && Math.abs(cur.y0 - y) < 0.5 && Math.abs(x - cur.end) < 1) { cur.text += i.str; cur.end = x + i.width; }
          else { cur = { text: i.str, page: n, x0: x, y0: y, end: x + i.width }; (out.all ??= []).push(cur); }
        }
      }
      for (const w of out.all) { const t = w.text.trim(); if (/^[A-Z]\d+$/.test(t)) out[t] = { page: w.page, x: w.x0 * 0.352778, y: w.y0 * 0.352778 }; }
      out.pages = pdf.numPages;
      await page.locator('.bs-back').click({ timeout: 3000 }).catch(() => {});
      return out;
    },
  };
}
const need = (r, ...names) => names.forEach((n) => assert.ok(r[n], `không thấy "${n}" trong PDF: ${r.all.map((w) => w.text).join(' | ').slice(0, 300)}`));
/** b nằm dưới a trên cùng trang (cách ít nhất gần một dòng) hoặc ở trang sau */
const under = (r, a, b) => { need(r, a, b); assert.ok(r[b].page > r[a].page || r[b].page === r[a].page && r[b].y > r[a].y + 4, `${b} (trang ${r[b].page}, ${r[b].y.toFixed(1)} mm) phải ở dưới ${a} (trang ${r[a].page}, ${r[a].y.toFixed(1)} mm)`); };

/* ---------- Các ca ---------- */
const cases = [];
const test = (name, body, check, mode) => cases.push({ name, body, check, mode });
const FULL = { rows: 6, float: `${TEXT} w:tblpXSpec="left" w:tblpY="17"` };
test('bảng nổi ở cuối trang: bảng sau sang trang 2, chữ sau bảng đi theo', lines(42) + tbl('A', { ...FULL, w: 9450 }) + tbl('B', { rows: 5, h: 900 }) + p('C1'), async (k, r) => {
  under(r, 'A6', 'B1'); under(r, 'B5', 'C1');
  assert.deepEqual([r.A1.page, r.A6.page, r.B1.page, r.C1.page], [1, 1, 2, 2]);
  assert.ok(r.B1.y < 30, `bảng sau phải ở đầu trang 2, đang ở ${r.B1.y} mm`);
});
test('bảng nổi ở giữa trang: bảng sau nằm sát ngay dưới', lines(5) + tbl('A', FULL) + tbl('B', { rows: 5 }) + p('C1'), async (k, r) => {
  under(r, 'A6', 'B1'); under(r, 'B5', 'C1');
  assert.ok(r.B1.y - r.A6.y < 12, `cách quá xa: ${r.B1.y - r.A6.y} mm`);
});
test('sửa trong bảng nổi (thêm dòng chữ, Hoàn tác): bảng sau chạy theo', lines(5) + tbl('A', FULL) + tbl('B', { rows: 5 }), async (k, r) => {
  const keys = k.page.keyboard, box = await k.page.locator('.oo-host iframe').first().boundingBox();
  await k.page.mouse.click(box.x + box.width / 2, box.y + 300);
  await keys.press('Control+Home');
  for (let i = 0; i < 5; i++) await keys.press('ArrowDown');
  for (let i = 0; i < 4; i++) { await keys.press('End'); await keys.press('Enter'); }
  await k.page.waitForTimeout(500);
  const more = await k.read('sửa');
  under(more, 'A6', 'B1');
  assert.ok(more.A2.y > r.A2.y + 15, 'chưa gõ được vào bảng nổi');
  assert.ok(Math.abs((more.B1.y - more.A6.y) - (r.B1.y - r.A6.y)) < 0.5, 'khoảng cách hai bảng bị đổi');
  await k.page.mouse.click(box.x + box.width / 2, box.y + 300);
  for (let i = 0; i < 6; i++) await keys.press('Control+z');
  await k.page.waitForTimeout(500);
  const back = await k.read('hoàn tác');
  assert.ok(Math.abs(back.B1.y - r.B1.y) < 0.5 && Math.abs(back.A6.y - r.A6.y) < 0.5, 'Hoàn tác không trả lại vị trí cũ');
});
test('hai bảng nổi nối nhau rồi tới bảng thường', lines(3) + tbl('A', FULL) + tbl('D', FULL) + tbl('B', { rows: 3 }), async (k, r) => { under(r, 'A6', 'B1'); under(r, 'D6', 'B1'); });
test('bảng nổi dài qua hai trang: bảng sau nằm dưới phần cuối', lines(30) + tbl('A', { ...FULL, rows: 25 }) + tbl('B', { rows: 3 }), async (k, r) => { under(r, 'A25', 'B1'); assert.equal(r.B1.page, r.A25.page); });
test('bảng nổi hẹp bên trái, bảng sau hẹp: nằm cạnh nhau', lines(3) + tbl('A', { ...FULL, w: 4000 }) + tbl('B', { rows: 4, w: 4000 }), async (k, r) => {
  need(r, 'A1', 'B1');
  assert.equal(r.B1.page, r.A1.page);
  assert.ok(r.B1.x > r.A1.x + 70, `bảng sau phải ở bên phải bảng nổi: ${r.B1.x} so với ${r.A1.x}`);
  assert.ok(Math.abs(r.B1.y - r.A1.y) < 3, 'bảng sau phải ngang hàng bảng nổi');
});
test('bảng nổi hẹp bên phải, bảng sau hẹp ở lề trái: giữ nguyên chỗ', lines(3) + tbl('A', { ...FULL, w: 4000, float: `${TEXT} w:tblpXSpec="right" w:tblpY="17"` }) + tbl('B', { rows: 4, w: 4000 }), async (k, r) => {
  need(r, 'A1', 'B1');
  assert.ok(r.A1.x > r.B1.x + 70 && r.B1.x < 35 && Math.abs(r.B1.y - r.A1.y) < 3, JSON.stringify([r.A1, r.B1]));
});
test('bảng nổi hẹp, bảng sau rộng hết khổ: xuống dưới', lines(3) + tbl('A', { ...FULL, w: 4000 }) + tbl('B', { rows: 4 }), async (k, r) => under(r, 'A6', 'B1'));
test('tài liệu kiểu Word 2010, bảng sau tự co', lines(3) + tbl('A', FULL) + tbl('B', { rows: 4, auto: true }), async (k, r) => under(r, 'A6', 'B1'), 14);
test('ảnh nổi trong ô của bảng sau: vẫn mở xong, không chồng', lines(3) + tbl('A', FULL) + tbl('B', { rows: 4, cell: PIC }), async (k, r) => under(r, 'A6', 'B1'));
test('bảng nổi neo ở chân trang, bảng sau ở đầu trang: không bị đẩy', lines(3) + tbl('A', { ...FULL, float: 'w:vertAnchor="page" w:horzAnchor="text" w:tblpX="1" w:tblpY="12000"' }) + tbl('B', { rows: 4 }), async (k, r) => {
  need(r, 'A1', 'B4');
  assert.ok(r.B1.page === 1 && r.B1.y < 45 && r.B4.y < r.A1.y, JSON.stringify([r.A1, r.B1]));
});

const picked = cases.filter((c) => !process.argv[2] || c.name.includes(process.argv[2]));
let failed = 0;
const left = picked.entries();
await Promise.all([1, 2, 3].map(async () => {
  for (const [, c] of left) {
    let k;
    try {
      k = await open(await docx(c.body + p(''), c.mode));
      await c.check(k, await k.read(c.name));
      assert.deepEqual(k.errors, []);
      console.log(`✓ ${c.name}`);
    } catch (e) { failed++; console.log(`✗ ${c.name}\n    ${String(e.message).split('\n').slice(0, 12).join('\n    ')}`); } finally { await k?.close(); }
  }
}));
await browser.close(); web.close();
console.log(failed ? `\n${failed}/${picked.length} ca hỏng` : `\nĐạt cả ${picked.length} ca`);
process.exit(failed ? 1 : 0);
