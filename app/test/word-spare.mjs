// Kiểm thử: tài liệu Văn bản mở vào khung dựng sẵn (đã có trang trắng, xem src/ooFrames.ts và swap trong onlyoffice/gl/shim.js) phải giống hệt
// mở theo cách thường: cùng nội dung hiện ra, cùng tệp lưu, cùng trạng thái khoá / theo dõi thay đổi, không hoàn tác được về trang trắng.
// Mỗi tệp mẫu mở hai lần (khung thường, khung dựng sẵn) rồi so với nhau.
//
// Chạy: node onlyoffice/fetch.mjs --platform linux; cd app && npm run build && node test/word-spare.mjs [thư mục lưu ảnh chụp]
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const repo = path.resolve(import.meta.dirname, '..', '..'), dist = path.join(repo, 'app', 'dist'), shots = process.argv[2];
const pw = (() => { try { return require('playwright'); } catch { return require('/opt/node-tools/node_modules/playwright'); } })();
const JSZip = createRequire(path.join(repo, 'app', 'package.json'))('jszip');
const ooRoot = path.join(repo, 'onlyoffice', 'dist', process.platform === 'win32' ? 'win' : 'linux');
if (!fs.existsSync(path.join(dist, 'index.html')) || !fs.existsSync(path.join(ooRoot, 'version.json'))) { console.error('Cần bản dựng của app và lõi ONLYOFFICE (xem đầu tệp)'); process.exit(2); }
const oo = (await import(pathToFileURL(path.join(repo, 'onlyoffice', 'server.mjs')).href)).createOnlyoffice({ root: ooRoot, glDir: path.join(repo, 'onlyoffice', 'gl'), cacheDir: fs.mkdtempSync(path.join(os.tmpdir(), 'gl-word-spare-')) });
await oo.getFonts();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.woff2': 'font/woff2' };
const web = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/onlyoffice/')) { if (!(await oo.handle(req, res))) res.writeHead(404).end(); return; }
    let f = path.join(dist, decodeURIComponent(url.pathname));
    if (f.endsWith(path.sep)) f += 'index.html';
    if (!f.startsWith(dist) || !fs.existsSync(f)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  } catch (e) { if (!res.headersSent) res.writeHead(500); res.end(String(e)); }
});
await new Promise((r) => web.listen(0, '127.0.0.1', r));
const PORT = web.address().port;

/* ---------- Tệp mẫu ---------- */
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const p = (t, x = '') => `<w:p>${x}<w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
async function docx({ settings = '', body = '', landscape = false, image = null } = {}) {
  const M = 'application/vnd.openxmlformats-officedocument.wordprocessingml.', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006/';
  const z = new JSZip(), parts = { document: 'document.main', styles: 'styles', settings: 'settings', header1: 'header', footer1: 'footer', comments: 'comments' };
  z.file('[Content_Types].xml', `${HEAD}<Types xmlns="${P}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>${Object.entries(parts).map(([n, t]) => `<Override PartName="/word/${n}.xml" ContentType="${M}${t}+xml"/>`).join('')}</Types>`);
  z.file('_rels/.rels', `${HEAD}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`);
  if (image) z.file('word/media/anh.png', image);
  z.file('word/_rels/document.xml.rels', `${HEAD}<Relationships xmlns="${P}relationships">${Object.entries(parts).slice(1).map(([n, t]) => `<Relationship Id="${n}" Type="${R}/${t}" Target="${n}.xml"/>`).join('')}${image ? `<Relationship Id="anh" Type="${R}/image" Target="media/anh.png"/>` : ''}</Relationships>`);
  z.file('word/styles.xml', `${HEAD}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Tahoma" w:hAnsi="Tahoma" w:cs="Tahoma"/><w:sz w:val="28"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`);
  z.file('word/settings.xml', `${HEAD}<w:settings ${W}>${settings}</w:settings>`);
  z.file('word/header1.xml', `${HEAD}<w:hdr ${W}>${p('Đầu trang riêng')}</w:hdr>`);
  z.file('word/footer1.xml', `${HEAD}<w:ftr ${W}>${p('Chân trang riêng')}</w:ftr>`);
  z.file('word/comments.xml', `${HEAD}<w:comments ${W}><w:comment w:id="0" w:author="An" w:date="2026-01-02T03:04:00Z" w:initials="A">${p('Xem lại chỗ này')}</w:comment></w:comments>`);
  z.file('word/document.xml', `${HEAD}<w:document ${W}><w:body>${p('Dòng đầu của tài liệu')}${body}${Array.from({ length: 60 }, (_, i) => p(`Đoạn số ${i + 1}`)).join('')}<w:sectPr><w:headerReference w:type="default" r:id="header1"/><w:footerReference w:type="default" r:id="footer1"/><w:pgSz ${landscape ? 'w:w="16838" w:h="11906" w:orient="landscape"' : 'w:w="11906" w:h="16838"'}/><w:pgMar w:top="1134" w:right="850" w:bottom="1134" w:left="1700" w:header="500" w:footer="500"/></w:sectPr></w:body></w:document>`);
  return z.generateAsync({ type: 'nodebuffer' });
}
const review = `<w:p><w:commentRangeStart w:id="0"/><w:r><w:t>Có nhận xét</w:t></w:r><w:commentRangeEnd w:id="0"/><w:r><w:commentReference w:id="0"/></w:r></w:p><w:p><w:r><w:t xml:space="preserve">Giữ </w:t></w:r><w:ins w:id="5" w:author="An" w:date="2026-01-02T03:04:00Z"><w:r><w:t>thêm</w:t></w:r></w:ins><w:del w:id="6" w:author="An" w:date="2026-01-02T03:04:00Z"><w:r><w:delText>bỏ</w:delText></w:r></w:del></w:p>`;
const picture = '<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="1440000" cy="1440000"/><wp:docPr id="1" name="Anh"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="1" name="Anh"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="anh"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1440000" cy="1440000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
const CASES = {
  'co-anh.docx': await docx({ body: picture, image: fs.readFileSync(path.join(ooRoot, 'editors/web-apps/apps/documenteditor/main/resources/img/v2/iconsbig.png')) }),
  'thuong.docx': await docx(),
  'ngang-nhan-xet.docx': await docx({ body: review, landscape: true }),
  'theo-doi.docx': await docx({ settings: '<w:trackRevisions/>' }),
  'chi-doc.docx': await docx({ settings: '<w:documentProtection w:edit="readOnly" w:enforcement="1"/>' }),
  'chi-nhan-xet.docx': await docx({ settings: '<w:documentProtection w:edit="comments" w:enforcement="1"/>' }),
  'cu.rtf': Buffer.from('{\\rtf1\\ansi{\\fonttbl{\\f0 Tahoma;}}\\f0\\fs28 Tep RTF dong mot\\par dong hai\\par}'),
};

const browser = await pw.chromium.launch({ args: ['--no-sandbox', '--host-resolver-rules=MAP greenlight.test 127.0.0.1, MAP onlyoffice.greenlight.test 127.0.0.1'] });
/** Mở một tệp, gom mọi thứ cần so. how: 'direct' (khung thường), 'spare' (chờ trang trắng xong), 'early' (mở lúc trang trắng đang dựng dở) */
async function run(name, how) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true });
  try {
    await ctx.addInitScript(([o, off]) => {
      if (window !== window.top) return;
      localStorage.setItem('gl.lang', 'vi');
      if (off) localStorage.setItem('gl.oo.spare', '0');
      window.__GL_ONLYOFFICE__ = o; window.__got = [];
      addEventListener('message', (e) => { if (e.data?.glOnlyoffice) window.__got.push(e.data.glOnlyoffice); }, true);
    }, [`http://onlyoffice.greenlight.test:${PORT}/onlyoffice/`, how === 'direct']);
    const page = await ctx.newPage(), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(60000);
    await page.goto(`http://greenlight.test:${PORT}/`);
    await page.locator('.titlebar').waitFor();
    if (how !== 'direct') {
      const spare = await (await page.waitForSelector('.oo-spare iframe', { state: 'attached' })).contentFrame();
      // 'opening': trang trắng vừa bắt đầu mở
      if (how === 'early') await page.waitForFunction(() => window.__got.includes('opening'), null, { polling: 5 });
      else await spare.waitForFunction(() => window.DE?.getController?.('Toolbar')?._isDocReady);
    }
    const t0 = Date.now();
    await page.locator('input[type=file][multiple]').first().setInputFiles({ name, mimeType: 'application/octet-stream', buffer: CASES[name] });
    await page.waitForFunction(() => document.querySelector('.oo-wrap')?.getAttribute('data-ready') === '1', null, { polling: 20 });
    const ms = Date.now() - t0;
    const el = page.locator('.oo-host iframe').first(), fr = await (await el.elementHandle()).contentFrame();
    await fr.waitForFunction(() => window.DE.getController('Toolbar')._isDocReady);
    await sleep(2500);
    if (shots) await page.screenshot({ path: path.join(shots, `${name}-${how}.png`) });
    const state = () => fr.evaluate(() => {
      const a = window.Asc.editor, prot = a.asc_getDocumentProtection(), seen = (e) => e.getClientRects().length > 0;
      return {
        'tên': a.asc_getDocumentName(), 'số trang': a.getCountPages(), 'hoàn tác được': !!a.asc_getCanUndo(), 'đã sửa': !!a.isDocumentModified(),
        'bảo vệ': prot ? prot.asc_getEditType() : null, 'theo dõi': [a.asc_GetLocalTrackRevisions(), a.asc_GetGlobalTrackRevisions()], 'có thay đổi': a.asc_HaveRevisionsChanges(),
        'nút bị khoá': [...document.querySelectorAll('#toolbar .btn.disabled, #toolbar button.disabled, #toolbar button[disabled]')].map((b) => b.closest('[id]')?.id).filter(Boolean).filter((id) => !/^asc-gen/.test(id)).sort(),
        'chấm báo mới': [...document.querySelectorAll('.notify')].filter(seen).length, 'nút theo dõi bật': document.querySelectorAll('#btn-doc-review.active, #btn-doc-review .active').length, 'thông báo': [...document.querySelectorAll('.synch-tip-root')].filter(seen).map((e) => e.textContent.trim()),
        'tiêu đề': document.title, 'thanh trạng thái': document.querySelector('#label-pages')?.textContent, 'thu phóng': document.querySelector('#label-zoom')?.textContent,
      };
    });
    const out = { ms, swapped: await page.evaluate(() => window.__got.includes('swapped')), state: await state(), dirtyAtOpen: (await page.locator('.doc-tab.on .tab-name').textContent()).startsWith('● ') };
    // Con trỏ gõ có nhấp nháy ở đó không (tài liệu chỉ đọc thì không)
    out.state['có con trỏ gõ'] = await fr.evaluate(async () => { for (let i = 0; i < 40; i++) { const c = document.getElementById('id_target_cursor'); if (c && getComputedStyle(c).display !== 'none' && c.getClientRects().length) return true; await new Promise((r) => setTimeout(r, 50)); } return false; });
    // Ảnh cả khung trình soạn (thanh công cụ, thước, trang giấy), giấu con trỏ gõ đang nhấp nháy
    await fr.evaluate(() => { const c = document.createElement('style'); c.textContent = '#id_target_cursor{opacity:0!important}'; document.head.appendChild(c); });
    out.picture = (await page.screenshot({ clip: await el.boundingBox() })).toString('base64');
    const b = await el.boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + 420);
    await page.keyboard.press('Control+Home'); await page.keyboard.type('Gõ thử ', { delay: 30 });
    await sleep(500);
    out.dirtyAfterTyping = (await page.locator('.doc-tab.on .tab-name').textContent()).startsWith('● ');
    const [d] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
    out.savedAs = d.suggestedFilename();
    const saved = fs.readFileSync(await d.path());
    if (/\.docx$/.test(out.savedAs)) {
      const z = await JSZip.loadAsync(saved);
      out.parts = {};
      for (const f of Object.keys(z.files).filter((x) => /media\//.test(x))) out.parts['ảnh ' + f.replace(/.*\//, '')] = (await z.file(f).async('base64'));
      for (const f of Object.keys(z.files).filter((x) => /\.(xml|rels)$/.test(x) && !/docProps/.test(x)).sort()) out.parts[f] = (await z.file(f).async('string')).replace(/ w:date="[^"]*"| w:rsid\w*="[^"]*"| w14:(paraId|textId)="[^"]*"| (w16\w*|w15):\w+="[^"]*"/g, '');
    } else out.parts = { text: saved.toString('latin1').replace(/\\(creatim|revtim)[^}]*/g, '') };
    // Hoàn tác hết: về đúng tài liệu, không về trang trắng
    for (let i = 0; i < 12; i++) await page.keyboard.press('Control+z');
    await sleep(300);
    out.afterUndo = (await state())['số trang'];
    out.errors = errors;
    return out;
  } finally { await ctx.close(); }
}

let n = 0, failed = 0, cmp;
const step = (name, f) => { try { f(); console.log(`✓ ${++n}. ${name}`); } catch (e) { failed++; console.log(`✗ ${++n}. ${name}\n    ${e.message.split('\n').slice(0, 30).map((x) => x.slice(0, 300)).join('\n    ')}`); } };
const jobs = Object.keys(CASES).filter((c) => !process.env.ONLY || c.includes(process.env.ONLY)).flatMap((c) => ['direct', 'spare', ...(c === 'thuong.docx' ? ['early'] : [])].map((h) => [c, h]));
const got = {}, queue = [...jobs];
await Promise.all([0, 1, 2].map(async () => { for (let j; (j = queue.shift());) got[j.join('|')] = await run(...j).catch((e) => ({ crash: e.message })); }));
for (const [c, h] of jobs.filter((j) => j[1] !== 'direct')) {
  const a = got[`${c}|direct`], b = got[`${c}|${h}`], tag = `${c}${h === 'early' ? ' (trang trắng đang dựng dở)' : ''}`;
  if (a.crash || b.crash) { step(`${tag}: mở được`, () => assert.fail(a.crash || b.crash)); continue; }
  step(`${tag}: đi qua khung dựng sẵn (${b.ms} ms, khung thường ${a.ms} ms), không lỗi mã`, () => { assert.equal(a.swapped, false); assert.equal(b.swapped, true); assert.deepEqual(b.errors, a.errors); });
  step(`${tag}: giao diện cùng trạng thái, chưa có dấu chưa lưu`, () => { assert.deepEqual(b.state, a.state); assert.equal(b.dirtyAtOpen, false); assert.equal(b.state['hoàn tác được'], false); });
  const off = await differ(a.picture, b.picture);
  step(`${tag}: hiện ra giống hệt`, () => assert.equal(off, 0, `ảnh khung trình soạn khác nhau ${off} điểm ảnh`));
  step(`${tag}: gõ thêm, lưu ra cùng một tệp`, () => { assert.equal(b.dirtyAfterTyping, a.dirtyAfterTyping); assert.equal(b.savedAs, a.savedAs); assert.deepEqual(Object.keys(b.parts), Object.keys(a.parts)); for (const f in a.parts) if (a.parts[f] !== b.parts[f]) assert.fail(`${f} khác nhau:\n${diff(a.parts[f], b.parts[f])}`); assert.equal(b.afterUndo, a.afterUndo); });
}
// Đóng tệp Văn bản cuối cùng thì về Trang chủ: khung cho tệp kế tiếp phải được dựng sẵn (tới 1.4.47 thì không, tệp kế tiếp lại chờ khoảng 3 giây)
if (!process.env.ONLY) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 } });
  let made = false, swapped = false;
  try {
    await ctx.addInitScript((o) => { if (window !== window.top) return; localStorage.setItem('gl.lang', 'vi'); window.__GL_ONLYOFFICE__ = o; window.__got = []; addEventListener('message', (e) => { if (e.data?.glOnlyoffice) window.__got.push(e.data.glOnlyoffice); }, true); }, `http://onlyoffice.greenlight.test:${PORT}/onlyoffice/`);
    const page = await ctx.newPage();
    page.setDefaultTimeout(30000);
    await page.goto(`http://greenlight.test:${PORT}/`);
    const openIt = async (name) => { await page.locator('input[type=file][multiple]').first().setInputFiles({ name, mimeType: 'application/octet-stream', buffer: CASES['thuong.docx'] }); await page.waitForFunction(() => document.querySelector('.oo-wrap')?.getAttribute('data-ready') === '1'); };
    await openIt('mot.docx');
    await page.locator('.doc-tab.on button.x').click();
    await page.locator('.oo-wrap').waitFor({ state: 'detached' });
    const fr = await (await page.waitForSelector('.oo-spare iframe', { state: 'attached', timeout: 15000 })).contentFrame();
    await fr.waitForFunction(() => window.DE?.getController?.('Toolbar')?._isDocReady);
    made = true;
    await page.evaluate(() => { window.__got.length = 0; });
    await openIt('hai.docx');
    swapped = await page.evaluate(() => window.__got.includes('swapped'));
  } catch (e) { console.log(`    ${e.message.split('\n')[0]}`); }
  await ctx.close();
  step('đóng tệp Văn bản cuối cùng: khung cho tệp kế tiếp được dựng sẵn và được dùng', () => { assert.equal(made, true); assert.equal(swapped, true); });
}
async function differ(x, y) {
  if (x === y) return 0;
  cmp ??= await browser.newPage();
  return cmp.evaluate(async (two) => {
    const [p, q] = await Promise.all(two.map(async (b) => { const i = new Image(); i.src = `data:image/png;base64,${b}`; await i.decode(); const c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height); }));
    if (p.width !== q.width || p.height !== q.height) return Infinity;
    let k = 0;
    for (let i = 0; i < p.data.length; i += 4) for (let c = 0; c < 3; c++) if (Math.abs(p.data[i + c] - q.data[i + c]) > 8) { k++; break; } // card đồ hoạ làm tròn màu lệch 1-2 mức, mắt không thấy
    return k;
  }, [x, y]);
}
function diff(x, y) { let i = 0; while (i < x.length && x[i] === y[i]) i++; return `${x.slice(Math.max(0, i - 80), i + 120)}\n${y.slice(Math.max(0, i - 80), i + 120)}`; }
await browser.close(); web.close();
console.log(failed ? `\n${failed}/${n} ca hỏng` : `\nĐạt cả ${n} ca`);
process.exit(failed ? 1 : 0);
