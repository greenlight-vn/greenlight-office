// Thu cac phan moi cua 1.4.48 tren app Windows that (WebView2), qua cong go loi. App phai dang mo san (chay-thu.ps1).
//   node kiem-1448.mjs --port 9362 --exe <GreenLightOffice.exe> --app <...\src\app> --pw <thu muc co node_modules\playwright-core> --out <thu muc anh va tep>
// Gom: Bang tinh giu phong / co chu / can le cua cot khi go ngay, phan tram roi luu; Trinh chieu giu phong cua chu de va nhieu phong trong mot hop khi
// xuat moi; Van ban mo vao khung dung san da co trang trang, noi dung dung, khong co dau chua luu, luu ghi dung tep goc. Doc lai chinh tep tren dia.
// Khong in, khong hop thoai Windows. Tep mau nam trong --out\mau. --exe: mo tep nhu bam dup, luu ghi de tep goc; khong co --exe (chay tren Linux) thi tai ve.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const port = arg('--port', '9362'), out = path.resolve(arg('--out', 'kq-1448')), app = path.resolve(arg('--app', '.')), pw = path.resolve(arg('--pw', app)), exe = arg('--exe', ''), match = arg('--match', 'greenlight.app/');
const req = createRequire(path.join(app, 'package.json'));
const JSZip = req('jszip'), PptxGenJS = req('pptxgenjs');
const { chromium } = createRequire(path.join(pw, 'x.js'))('playwright-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const need = (c, m) => { if (!c) throw new Error(m); };
const same = (a, b, what) => need(JSON.stringify(a) === JSON.stringify(b), `${what}: co ${JSON.stringify(a)}, mong doi ${JSON.stringify(b)}`);
const dir = path.join(out, 'mau'); fs.mkdirSync(dir, { recursive: true });
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', T = 'Times New Roman';

/* ---------- Tep mau ---------- */
async function xlsx() { // cot A (ngay, Times New Roman 13, can giua) va B dinh dang ca cot; o trong khong co kieu rieng
  const z = new JSZip(), NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', C = 'application/vnd.openxmlformats-officedocument.spreadsheetml.', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006/';
  z.file('[Content_Types].xml', `${HEAD}<Types xmlns="${P}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${C}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${C}worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${C}styles+xml"/></Types>`);
  z.file('_rels/.rels', `${HEAD}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  z.file('xl/_rels/workbook.xml.rels', `${HEAD}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>`);
  z.file('xl/workbook.xml', `${HEAD}<workbook ${NS} xmlns:r="${R}"><sheets><sheet name="Chi" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  z.file('xl/styles.xml', `${HEAD}<styleSheet ${NS}><fonts count="2"><font><sz val="11"/><color theme="1"/><name val="Calibri"/></font><font><sz val="13"/><color theme="1"/><name val="${T}"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf></cellXfs></styleSheet>`);
  z.file('xl/worksheets/sheet1.xml', `${HEAD}<worksheet ${NS}><cols><col min="1" max="2" width="18" style="1" customWidth="1"/></cols><sheetData><row r="1"><c r="A1" s="1"><v>1</v></c><c r="B1" s="1" t="inlineStr"><is><t>Thanh toán</t></is></c></row></sheetData></worksheet>`);
  return z.generateAsync({ type: 'nodebuffer' });
}
async function pptx() { // chu de Georgia / Cambria, mot hop nhieu phong
  const p = new PptxGenJS(); p.layout = 'LAYOUT_WIDE'; p.addSlide().addText('x', { x: 1, y: 1, w: 4, h: 1 });
  const z = await JSZip.loadAsync(await p.write({ outputType: 'nodebuffer' }));
  const edit = async (f, fn) => z.file(f, fn(await z.file(f).async('string')));
  await edit('ppt/theme/theme1.xml', (x) => x.replace(/(<a:majorFont>\s*<a:latin typeface=")[^"]*/, '$1Georgia').replace(/(<a:minorFont>\s*<a:latin typeface=")[^"]*/, '$1Cambria'));
  const r = (t, sz, f) => `<a:r><a:rPr lang="vi-VN" sz="${sz}"><a:latin typeface="${f}"/></a:rPr><a:t>${t}</a:t></a:r>`;
  await edit('ppt/slides/slide1.xml', (x) => x.replace(/<p:sp>[\s\S]*<\/p:sp>/, `<p:sp><p:nvSpPr><p:cNvPr id="12" name="Hop 12"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="600000" y="600000"/><a:ext cx="10000000" cy="2500000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p>${r('Phông ', 2400, T)}${r('đậm', 3200, 'Verdana')}</a:p><a:p>${r('Dòng hai', 1400, '+mj-lt')}</a:p></p:txBody></p:sp>`));
  return z.generateAsync({ type: 'nodebuffer' });
}
const NAMES = { x: 'phông bảng tính.xlsx', p: 'phông trình chiếu.pptx', w: 'văn bản mở nhanh.docx', w2: 'văn bản thứ hai.docx' };
const sample = fs.readFileSync(path.join(app, '..', 'onlyoffice', 'test', 'sample.docx'));
for (const [n, b] of [[NAMES.x, await xlsx()], [NAMES.p, await pptx()], [NAMES.w, sample], [NAMES.w2, sample]]) fs.writeFileSync(path.join(dir, n), b);
const plain = (x) => [...x.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join('');
const docText = async (b) => plain(await (await JSZip.loadAsync(b)).file('word/document.xml').async('string'));

const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
const page = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().includes(match));
if (!page) { console.error('Khong thay trang cua app'); process.exit(2); }
page.setDefaultTimeout(30000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
// Them hinh vao tep co san thi app hoi truoc khi xuat moi: dong y
const asked = []; page.on('dialog', (d) => { asked.push(d.message()); d.accept().catch(() => {}); });
let bad = 0;
const step = async (name, fn) => {
  try { const r = await fn(); console.log('PASS', name, r === undefined ? '' : JSON.stringify(r)); }
  catch (e) { bad++; console.log('FAIL', name, '-', String(e.message).split('\n')[0]); await page.screenshot({ path: path.join(out, `LOI-${name.replace(/[^\w]+/g, '-').slice(0, 60)}.png`) }).catch(() => {}); }
};
const open = async (name) => {
  const f = path.join(dir, name), t0 = Date.now();
  if (exe) spawn(exe, [f], { stdio: 'ignore', detached: true, env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '' } }).unref();
  else await page.locator('input[type=file][multiple]').first().setInputFiles(f);
  await page.locator('.doc-strip .doc-tab.on', { hasText: name }).waitFor({ timeout: 60000 });
  return t0;
};
/** Ctrl+S roi doc tep: tep goc tren dia (app Windows) hoac tep tai ve (trinh duyet) */
const save = async (name) => {
  const f = path.join(dir, name);
  if (!exe) { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.keyboard.press('Control+s')]); return fs.readFileSync(await d.path()); }
  const m = fs.statSync(f).mtimeMs; await page.keyboard.press('Control+s');
  for (let i = 0; i < 200 && fs.statSync(f).mtimeMs === m; i++) await sleep(150);
  need(fs.statSync(f).mtimeMs !== m, 'Ctrl+S khong ghi vao tep goc'); await sleep(800);
  return fs.readFileSync(f);
};
const dirty = async () => (await page.locator('.doc-strip .doc-tab.on .tab-name').textContent()).startsWith('● ');
const home = async () => { await page.locator('.doc-strip .doc-tab.home, .doc-tab.home').first().click(); };

console.log('ban', await page.evaluate(() => window.__GL_DESKTOP__ ?? 'trinh duyet'));
await page.bringToFront().catch(() => {});
await page.locator('.titlebar').waitFor({ timeout: 60000 });

/* ================= Van ban: khung dung san ================= */
await page.evaluate(() => { window.__got = []; addEventListener('message', (e) => { if (e.data?.glOnlyoffice) window.__got.push(e.data.glOnlyoffice); }, true); });
const spareReady = async () => {
  const t0 = Date.now();
  const fr = await (await page.waitForSelector('.oo-spare iframe', { state: 'attached', timeout: 60000 })).contentFrame();
  await fr.waitForFunction(() => window.DE?.getController?.('Toolbar')?._isDocReady, null, { timeout: 60000 });
  return Date.now() - t0;
};
const word = async (name, mark) => {
  await spareReady();
  await page.evaluate(() => { window.__got.length = 0; });
  const t0 = await open(name);
  await page.waitForFunction(() => [...document.querySelectorAll('.oo-wrap')].some((w) => w.getAttribute('data-ready') === '1' && w.getClientRects().length > 0), null, { timeout: 120000, polling: 20 });
  const ms = Date.now() - t0;
  const got = await page.evaluate(() => window.__got);
  need(got.includes('swapped') && !got.includes('swapfail'), 'khong di qua khung dung san: ' + got.join());
  const el = page.locator('.docwin.oo-doc:visible .oo-host iframe').first(), fr = await (await el.elementHandle()).contentFrame();
  await fr.waitForFunction(() => window.DE.getController('Toolbar')._isDocReady);
  await sleep(2500);
  await page.screenshot({ path: path.join(out, `word-${mark}.png`) });
  need(!(await dirty()), 'vua mo da co dau chua luu');
  const b = await el.boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + Math.min(420, b.height * 0.6));
  await page.keyboard.press('Control+End'); await page.keyboard.type(mark, { delay: 25 });
  for (let i = 0; i < 40 && !(await dirty()); i++) await sleep(100);
  need(await dirty(), 'go chu ma khong co dau chua luu');
  const text = await docText(await save(name)), before = await docText(sample);
  need(text.includes(mark), 'tep da luu thieu chu vua go'); need(text.replace(mark, '') === before, 'noi dung cu bi doi');
  for (let i = 0; i < 60 && (await dirty()); i++) await sleep(100);
  need(!(await dirty()), 'luu xong van con dau chua luu');
  return { 'mo (ms)': ms };
};
await step('Van ban: mo vao khung dung san, dung noi dung, go, luu', () => word(NAMES.w, 'KIEM1448A'));
await step('Van ban: ve Trang chu, mo tep thu hai cung qua khung dung san', async () => { await home(); return word(NAMES.w2, 'KIEM1448B'); });
await step('Van ban: tep thu nhat van con nguyen o the cua no', async () => {
  await page.locator('.doc-strip .doc-tab', { hasText: NAMES.w }).click(); await sleep(800);
  need(!(await dirty()), 'the thu nhat hien dau chua luu');
});

/* ================= Bang tinh ================= */
await step('Bang tinh: go ngay, phan tram, chu vao cot Times New Roman 13 roi luu: tep giu phong, co chu, can giua', async () => {
  await open(NAMES.x);
  await page.waitForFunction(() => [...document.querySelectorAll('.docwin canvas')].some((c) => c.getBoundingClientRect().height > 200), null, { timeout: 90000 });
  await sleep(2500);
  const box = await page.evaluate(() => { const c = [...document.querySelectorAll('.docwin canvas')].map((e) => e.getBoundingClientRect()).filter((r) => r.height > 200).sort((a, b) => b.width * b.height - a.width * a.height)[0]; return { x: c.x, y: c.y }; });
  await page.mouse.click(box.x + 46 + 40, box.y + 20 + 8); await sleep(300); // o A1
  const type = async (t, key) => { await page.keyboard.type(t, { delay: 25 }); await page.keyboard.press(key); await sleep(300); };
  await page.keyboard.press('ArrowDown'); await sleep(200);
  await type('08/12/2026', 'Enter'); await type('15%', 'Enter'); await type('Chữ thường', 'Enter');
  await page.screenshot({ path: path.join(out, 'bang-tinh.png') });
  const saved = await save(NAMES.x); fs.writeFileSync(path.join(out, 'bang-tinh-da-luu.xlsx'), saved);
  const z = await JSZip.loadAsync(saved), st = await z.file('xl/styles.xml').async('string'), sh = await z.file('xl/worksheets/sheet1.xml').async('string');
  const cut = (tag, item) => [...(new RegExp(`<${tag}[ >][\\s\\S]*?</${tag}>`).exec(st)?.[0] ?? '').matchAll(new RegExp(`<${item}(?: [^>]*?)?(?:/>|>[\\s\\S]*?</${item}>)`, 'g'))].map((m) => m[0]);
  const fonts = cut('fonts', 'font'), xfs = cut('cellXfs', 'xf'), got = {};
  for (const a of ['A1', 'A2', 'A3', 'A4', 'B1']) {
    const c = new RegExp(`<c r="${a}"[^>]*>`).exec(sh)?.[0]; need(c, `thieu o ${a} trong tep da luu`);
    const xf = xfs[+(/ s="(\d+)"/.exec(c)?.[1] ?? 0)] ?? '', f = fonts[+(/fontId="(\d+)"/.exec(xf)?.[1] ?? 0)] ?? '';
    got[a] = [/<name val="([^"]*)"/.exec(f)?.[1], +/<sz val="([^"]*)"/.exec(f)?.[1], /horizontal="([^"]*)"/.exec(xf)?.[1]];
    same(got[a], [T, 13, 'center'], `o ${a}`);
  }
  need(/<c r="A2"[^>]*><v>46364<\/v>/.test(sh), 'o A2 khong phai ngay 08/12/2026: ' + /<c r="A2"[\s\S]*?<\/c>/.exec(sh)?.[0]);
  return got;
});

/* ================= Trinh chieu ================= */
await step('Trinh chieu: phong cua chu de doc dung; them hinh (xuat moi) roi luu: tung mau chu giu phong va co chu', async () => {
  await open(NAMES.p);
  const sl = await (await page.locator('.slides-main:visible iframe').first().elementHandle({ timeout: 45000 })).contentFrame();
  // Truoc khi nap xong, khung chua bai mac dinh (dang an va bi khoa): cho khung hien ra moi doc, khong thi doc nham bai mac dinh
  await sl.waitForFunction(() => !!window.slidesAi && !document.body.inert && document.querySelector('#frame').style.visibility === 'visible' && document.querySelectorAll('#frame .obj').length > 0, null, { timeout: 45000, polling: 100 });
  const look = () => sl.evaluate(() => slidesAi.rawItems(1).filter((o) => o.type === 'text' && o.paragraphs).map((o) => o.paragraphs.map((p) => p.runs.map((r) => [r.value, r.font, Math.round((r.size * 3) / 4)])))[0]);
  const want = [[['Phông ', T, 24], ['đậm', 'Verdana', 32]], [['Dòng hai', 'Georgia', 14]]];
  same(await look(), want, 'luc mo');
  await sl.evaluate(() => slidesAi.addShape({ slide_number: 1, shape: 'rect', x: 900, y: 600, w: 100, h: 60, color: '#1b8976' }));
  await sleep(400); await page.screenshot({ path: path.join(out, 'trinh-chieu.png') });
  // Trinh chieu dat ten bai la "... - Copy" nen Ctrl+S mo hop thoai Luu cua Windows (bai nay khong bam duoc). Go lai ten goc vao o ten bai: Ctrl+S ghi de tep goc
  if (exe) { await sl.locator('#title').fill(NAMES.p.replace(/\.pptx$/, '')); await sleep(200); }
  const b = await page.locator('.slides-main:visible iframe').first().boundingBox();
  await page.mouse.click(b.x + 4, b.y + b.height - 60); // dua con tro ban phim vao khung trinh chieu
  const saved = await save(NAMES.p); fs.writeFileSync(path.join(out, 'trinh-chieu-da-luu.pptx'), saved);
  const x = await (await JSZip.loadAsync(saved)).file('ppt/slides/slide1.xml').async('string');
  const runs = [...x.matchAll(/<a:r>([\s\S]*?)<\/a:r>/g)].map((m) => [/<a:t>([^<]*)/.exec(m[1])?.[1], /<a:latin typeface="([^"]*)"/.exec(m[1])?.[1], +/ sz="(\d+)"/.exec(m[1])?.[1] / 100]);
  same(runs.filter((r) => r[0]?.trim()), want.flat(), 'trong tep da luu');
  return { runs, hoi: asked.map((t) => t.slice(0, 60)) };
});
await step('khong co loi ma tren trang', async () => need(!errs.length, errs.slice(0, 3).join(' | ')));
console.log(bad ? `CO ${bad} LOI` : 'DAT HET');
await browser.close().catch(() => {});
process.exit(bad ? 1 : 0);
