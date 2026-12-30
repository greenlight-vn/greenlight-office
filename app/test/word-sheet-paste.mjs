// Kiểm thử: sao chép, dán giữa Văn bản (lõi ONLYOFFICE) và Bảng tính, và giữa hai tài liệu Văn bản, bằng phím và bằng chuột phải.
//
// Lỗi cũ (có tới bản 1.4.49):
//   - Văn bản, chuột phải > Dán: không dán được thứ chép ở tài liệu khác hoặc ở Bảng tính, chỉ hiện hộp thoại "hãy dùng Ctrl+V".
//   - Văn bản sang Bảng tính: các đoạn văn dồn vào một ô, tên phông dính dấu nháy, cỡ 11,5 thành 11, "0987" thành 987, "1.234,50" thành chữ.
//   - Bảng tính sang Văn bản: mất gạch chân, số không căn phải.
// Mã: src/appClip.ts, src/sheetFromWord.ts, src/sheetShare.ts, onlyoffice/gl/shim.js.
//
// Chạy: cd app && node test/word-sheet-paste.mjs [thư mục lưu ảnh chụp]   (tự bật máy chủ Vite)
// Cần lõi ONLYOFFICE: node onlyoffice/fetch.mjs --platform linux (hoặc win). Thiếu lõi thì bỏ qua.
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
const shots = process.argv[2];
const ooRoot = path.join(repo, 'onlyoffice', 'dist', process.platform === 'win32' ? 'win' : 'linux');
if (!fs.existsSync(path.join(ooRoot, 'version.json'))) { console.log('Bỏ qua: chưa có lõi ONLYOFFICE (node onlyoffice/fetch.mjs --platform linux)'); process.exit(0); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-word-sheet-'));
const oo = (await import(pathToFileURL(path.join(repo, 'onlyoffice', 'server.mjs')).href)).createOnlyoffice({ root: ooRoot, glDir: path.join(repo, 'onlyoffice', 'gl'), cacheDir: path.join(tmp, 'oo') });
const ooWeb = httpServer(async (req, res) => { try { if (!(await oo.handle(req, res))) res.writeHead(404).end(); } catch (e) { if (!res.headersSent) res.writeHead(500); res.end(String(e)); } });
await new Promise((r) => ooWeb.listen(0, '127.0.0.1', r));
const vite = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false, allowedHosts: ['app.gl.test'] } });
await vite.listen();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- Tệp mẫu ---------- */
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', PKG = 'http://schemas.openxmlformats.org/package/2006', OD = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
async function zip(files, main, type) {
  const z = new JSZip();
  z.file('[Content_Types].xml', `${HEAD}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${type}</Types>`);
  z.file('_rels/.rels', `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${OD}/officeDocument" Target="${main}"/></Relationships>`);
  for (const [name, body] of Object.entries(files)) z.file(name, HEAD + body);
  return z.generateAsync({ type: 'nodebuffer' });
}
const run = (text, size, x = '', font = 'Times New Roman') => `<w:r><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/>${x}<w:sz w:val="${size * 2}"/></w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
const para = (runs, pr = '') => `<w:p><w:pPr>${pr}</w:pPr>${runs}</w:p>`;
const docx = (body) => zip({ 'word/document.xml': `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>` },
  'word/document.xml', '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>');
const RED = '<w:color w:val="FF0000"/>';
const TABLE = [['Mã', 'Đơn giá', 'Tỷ lệ'], ['0987', '1.500.000 ₫', '12,5%'], ['A1', '1.234,50', '28/12/2026']];
const line = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`).join('');
const SRC = await docx(para(run('Báo giá', 16, '<w:b/><w:color w:val="0000FF"/>'), '<w:jc w:val="center"/>') + para(run('Đoạn thường ', 13) + run('nghiêng', 11.5, '<w:i/>', 'Arial'))
  + `<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders>${line}</w:tblBorders></w:tblPr><w:tblGrid>${'<w:gridCol w:w="3000"/>'.repeat(3)}</w:tblGrid>${TABLE.map((r, i) => `<w:tr>${r.map((x, c) => `<w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr>${para(run(x, i ? 11.5 : 13, (i ? '' : '<w:b/>') + (c === 1 ? RED : '')))}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>` + para(run('Hết', 13)));
const DST = await docx(para(run('Tệp nhận', 11)));
const S = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', SM = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
const BOOK = await zip({
  'xl/workbook.xml': `<workbook ${S} xmlns:r="${OD}"><sheets><sheet name="Nguồn" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${OD}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${OD}/styles" Target="styles.xml"/></Relationships>`,
  'xl/styles.xml': `<styleSheet ${S}><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0 &quot;₫&quot;"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Times New Roman"/></font><font><u/><sz val="11.5"/><name val="Tahoma"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="164" fontId="2" applyFont="1" applyNumberFormat="1"/></cellXfs></styleSheet>`,
  'xl/worksheets/sheet1.xml': `<worksheet ${S}><sheetData><row r="1"><c r="A1" s="1" t="inlineStr"><is><t>Bút bi</t></is></c><c r="B1" s="2"><v>1500000</v></c></row></sheetData></worksheet>`,
}, 'xl/workbook.xml', `<Override PartName="/xl/workbook.xml" ContentType="${SM}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${SM}worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${SM}styles+xml"/>`);

/* ---------- Trình duyệt: hai nguồn khác nhau, http thường, như app Windows ---------- */
const browser = await pw.chromium.launch({ args: ['--no-sandbox', '--host-resolver-rules=MAP *.gl.test 127.0.0.1'] });
let n = 0, failed = 0;
const step = async (name, fn) => { try { await fn(); console.log(`✓ ${++n}. ${name}`); } catch (e) { failed++; console.log(`✗ ${++n}. ${name}\n    ${String(e.message).split('\n').slice(0, 24).join('\n    ')}`); } };
try {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: shots ? 2 : 1, acceptDownloads: true });
  await ctx.addInitScript((base) => { localStorage.setItem('gl.lang', 'vi'); localStorage.setItem('gl.theme', 'light'); window.__GL_ONLYOFFICE__ = base; }, `http://oo.gl.test:${ooWeb.address().port}/onlyoffice/`);
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  await p.goto(`http://app.gl.test:${vite.httpServer.address().port}/`);
  const add = (name, buffer) => p.locator('input[type=file][multiple]').first().setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
  const key = async (k, wait = 600) => { await p.keyboard.press(k); await sleep(wait); };
  const tab = async (name) => { await p.locator('.doc-tab', { hasText: name }).first().click(); await sleep(700); };
  const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await p.screenshot({ path: path.join(shots, `${name}.png`) }); } };
  const saved = async (file) => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.keyboard.press('Control+s')]); return (await JSZip.loadAsync(fs.readFileSync(await d.path()))).file(file).async('string'); };
  /* Văn bản */
  const openW = async (name, data) => { await add(name, data); await p.waitForFunction((x) => document.querySelector('.doc-tab.on')?.textContent.includes(x) && [...document.querySelectorAll('.oo-wrap')].some((e) => e.offsetHeight > 0 && e.getAttribute('data-ready') === '1'), name, { timeout: 90000 }); await sleep(1500); };
  const frame = async () => { const h = await p.locator('.oo-host iframe:visible').first().elementHandle(); return { box: await h.boundingBox(), f: await h.contentFrame() }; };
  const inWord = async () => { const { box } = await frame(); await p.mouse.click(box.x + box.width / 2, box.y + 480); await sleep(300); };
  const wordMenuPaste = async () => {
    const { box, f } = await frame();
    await p.mouse.click(box.x + box.width / 2, box.y + 300, { button: 'right' });
    await f.locator('.dropdown-menu:visible a', { hasText: /^\s*Dán/ }).first().click();
    await sleep(1500);
    return f.locator('.asc-window:visible').count();
  };
  /* Bảng tính */
  const openX = async (name, data) => { await add(name, data); await p.waitForFunction((x) => document.querySelector('.doc-tab.on')?.textContent.includes(x) && window.__glUniver?.getActiveWorkbook() && [...document.querySelectorAll('canvas')].some((c) => c.getBoundingClientRect().height > 200), name, { timeout: 90000 }); await sleep(2000); };
  const select = async (a1) => {
    const [x, y] = (await p.locator('canvas:visible').evaluateAll((l) => l.map((c) => c.getBoundingClientRect()).filter((r) => r.height > 200).map((r) => [r.x, r.y])))[0];
    await p.mouse.click(x + 80, y + 32);
    await sleep(100);
    const at = await p.evaluate((a) => { const ws = window.__glUniver.getActiveWorkbook().getActiveSheet(), r = ws.getRange(a), sh = ws.getSheet(); r.activate(); let u = 0, v = 0; for (let j = 0; j < r.getColumn(); j++) u += sh.getColumnWidth(j); for (let j = 0; j < r.getRow(); j++) v += sh.getRowHeight(j); return [u + 61, v + 28]; }, a1);
    await sleep(150);
    return [x + at[0], y + at[1]];
  };
  const sheetMenuPaste = async (a1) => { const [x, y] = await select(a1); await p.mouse.click(x, y, { button: 'right', delay: 60 }); await p.locator('.gcm .pa-row .pa-opt').first().click(); await sleep(1200); };
  const cells = (a1) => p.evaluate((a) => {
    const ws = window.__glUniver.getActiveWorkbook().getActiveSheet(), raw = ws.getSheet(), r = ws.getRange(a), out = [];
    for (let y = r.getRow(); y <= r.getLastRow(); y++) for (let x = r.getColumn(); x <= r.getLastColumn(); x++) {
      const c = raw.getCellRaw(y, x) ?? {}, s = raw.getComposedCellStyleByCellData(y, x, c) ?? {};
      out.push([typeof c.v, ws.getRange(y, x).getDisplayValue(), s.ff, s.fs, s.bl ?? 0, /255, ?0, ?0/.test(s.cl?.rgb ?? '') ? 'đỏ' : '', Object.values(s.bd ?? {}).filter(Boolean).length, s.ht ?? 0]);
    }
    return out;
  }, a1);
  const T = 'Times New Roman';
  const WANT = [
    ['string', 'Mã', T, 13, 1, '', 4, 0], ['string', 'Đơn giá', T, 13, 1, 'đỏ', 4, 0], ['string', 'Tỷ lệ', T, 13, 1, '', 4, 0],
    ['string', '0987', T, 11.5, 0, '', 4, 0], ['number', '1.500.000 ₫', T, 11.5, 0, 'đỏ', 4, 0], ['number', '12,5%', T, 11.5, 0, '', 4, 0],
    ['string', 'A1', T, 11.5, 0, '', 4, 0], ['number', '1.234,50', T, 11.5, 0, 'đỏ', 4, 0], ['number', '28/12/2026', T, 11.5, 0, '', 4, 0]];

  await openW('Nguon.docx', SRC);
  await inWord(); await key('Control+a'); await key('Control+c', 900);
  await openX('Bang.xlsx', BOOK);
  await step('Văn bản sang Bảng tính (Ctrl+V): mỗi đoạn một hàng, bảng vào đúng ô, đủ phông, cỡ 11,5, màu, viền, số và ngày thật', async () => {
    await select('A4'); await key('Control+v', 1200);
    await shot('1-van-ban-sang-bang-tinh');
    assert.deepEqual(await cells('A4'), [['string', 'Báo giá', T, 16, 1, '', 0, 2]]);
    assert.equal((await cells('A5'))[0][1], 'Đoạn thường nghiêng');
    assert.deepEqual(await cells('A6:C8'), WANT);
    assert.equal((await cells('A9'))[0][1], 'Hết');
  });
  await step('Văn bản sang Bảng tính (chuột phải > Dán): dán ngay, không phải bấm thêm Ctrl+V', async () => {
    await sheetMenuPaste('E4');
    assert.deepEqual(await cells('E6:G8'), WANT);
    const xml = await saved('xl/styles.xml');
    assert.ok(xml.includes('name val="Times New Roman"') && !/name val="[^"]*&quot;/.test(xml));
  });
  await openW('Nhan.docx', DST);
  await step('Văn bản sang tài liệu khác (chuột phải > Dán): dán được, không hiện hộp thoại', async () => {
    await inWord(); await key('Control+End');
    assert.equal(await wordMenuPaste(), 0);
    const xml = await saved('word/document.xml');
    assert.ok(xml.includes('Báo giá') && xml.includes('w:val="23"') && xml.includes('<w:tbl>') && /w:color[^>]*w:val="ff0000"/i.test(xml));
  });
  await step('Bảng tính sang Văn bản (chuột phải > Dán): đủ phông, cỡ, gạch chân; số căn phải', async () => {
    await tab('Bang.xlsx'); await select('A1:B1'); await key('Control+c');
    await tab('Nhan.docx'); await inWord(); await key('Control+End');
    assert.equal(await wordMenuPaste(), 0);
    await shot('2-bang-tinh-sang-van-ban');
    const xml = await saved('word/document.xml'), cell = xml.split('<w:tc>').find((x) => x.includes('Tahoma') && x.includes('1.500.000')) ?? '';
    assert.ok(xml.includes('Bút bi'), 'chưa dán');
    assert.ok(/<w:jc w:val="(right|end)"/.test(cell) && /<w:u w:val="single"/.test(cell) && cell.includes('<w:sz w:val="23"'), cell.slice(0, 900));
  });
  await step('Rời ứng dụng rồi quay lại: bảng tạm có thể đã đổi, nên nhắc bấm Ctrl+V chứ không dán nội dung cũ', async () => {
    await p.evaluate(() => { document.hasFocus = () => false; window.dispatchEvent(new Event('blur')); });
    await sleep(100);
    await p.evaluate(() => { delete document.hasFocus; });
    await inWord();
    assert.equal(await wordMenuPaste(), 0);
    assert.match((await p.locator('.toast').allTextContents()).join(), /Ctrl\+V/);
    await tab('Bang.xlsx');
    await sheetMenuPaste('J1');
    assert.equal((await cells('J1'))[0][0], 'undefined');
  });
} finally { await browser.close(); await vite.close(); ooWeb.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
console.log(failed ? `\n${failed} bài lỗi` : `\nXong: ${n} bài đạt`);
process.exit(failed ? 1 : 0);
