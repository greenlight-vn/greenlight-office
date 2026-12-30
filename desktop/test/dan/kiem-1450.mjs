// Thu chep, dan cua 1.4.50 tren app that (Windows: WebView2; Linux: Electron), qua cong go loi. App phai dang mo san (chay-thu.ps1).
//   node kiem-1450.mjs --port 9368 --exe <app> --app <...\src\app> --pw <thu muc co node_modules\playwright-core> --out <thu muc anh va tep>
// Gom: Bang tinh sang the khac va cua so khac (Ctrl+V, chuot phai), Van ban sang Bang tinh, Bang tinh sang Van ban, Van ban sang Van ban,
// chep tu ung dung khac (bang tam that cua Windows, HTML kieu Excel), nut noi canh anh khong de len trang Tep va the khac.
// Dung phim that va bang tam that: noi dung dang co trong bang tam cua may bi thay. Ket qua doc lai tu chinh tep tren dia sau Ctrl+S.
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const port = arg('--port', '9368'), out = path.resolve(arg('--out', 'kq-1450')), app = path.resolve(arg('--app', '.')), pw = path.resolve(arg('--pw', app)), exe = arg('--exe', ''), match = arg('--match', 'greenlight.app/');
if (!exe) { console.error('Can --exe'); process.exit(2); }
const JSZip = createRequire(path.join(app, 'package.json'))('jszip');
const { chromium } = createRequire(path.join(pw, 'x.js'))('playwright-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const need = (c, m) => { if (!c) throw new Error(m); };
const same = (got, want, what = '') => need(JSON.stringify(got) === JSON.stringify(want), `${what} duoc ${JSON.stringify(got)}, can ${JSON.stringify(want)}`);
const until = async (fn, what, ms = 60000) => { for (const end = Date.now() + ms; ;) { let v; try { v = await fn(); } catch { v = false; } if (v) return v; if (Date.now() > end) throw new Error('cho qua lau: ' + what); await sleep(150); } };
const dir = path.join(out, 'mau'); fs.mkdirSync(dir, { recursive: true });

/* ---------- Tep mau ---------- */
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', PKG = 'http://schemas.openxmlformats.org/package/2006', OD = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const zip = async (files, main, types, extra = {}) => {
  const z = new JSZip();
  z.file('[Content_Types].xml', `${HEAD}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>${types.map(([p, t]) => `<Override PartName="/${p}" ContentType="application/vnd.openxmlformats-officedocument.${t}+xml"/>`).join('')}</Types>`);
  z.file('_rels/.rels', `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${OD}/officeDocument" Target="${main}"/></Relationships>`);
  for (const [n, b] of Object.entries(files)) z.file(n, HEAD + b);
  for (const [n, b] of Object.entries(extra)) z.file(n, b);
  return z.generateAsync({ type: 'nodebuffer' });
};
const S = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', ACC = '_-* #,##0.00\\ &quot;₫&quot;_-;\\-* #,##0.00\\ &quot;₫&quot;_-;_-* &quot;-&quot;??\\ &quot;₫&quot;_-;_-@_-';
const rel = (l) => `<Relationships xmlns="${PKG}/relationships">${l.map(([id, t, to]) => `<Relationship Id="${id}" Type="${OD}/${t}" Target="${to}"/>`).join('')}</Relationships>`;
/** cells: [[o, kieu, 's' | 'n' | 'f', gia tri, ket qua]] */
const book = async (cells, png) => {
  const rows = new Map();
  for (const [a, s, k, v, r] of cells) { const n = a.replace(/\D/g, ''); rows.set(n, (rows.get(n) ?? '') + (k === 's' ? `<c r="${a}" s="${s}" t="inlineStr"><is><t>${v}</t></is></c>` : k === 'f' ? `<c r="${a}" s="${s}"><f>${v}</f><v>${r}</v></c>` : `<c r="${a}" s="${s}"><v>${v}</v></c>`)); }
  const font = (n, z, x = '') => `<font>${x}<sz val="${z}"/><name val="${n}"/></font>`, side = ['left', 'right', 'top', 'bottom'].map((x) => `<${x} style="thin"><color rgb="FFFF0000"/></${x}>`).join('');
  const files = {
    'xl/workbook.xml': `<workbook ${S} xmlns:r="${OD}"><sheets><sheet name="Trang" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': rel([['rId1', 'worksheet', 'worksheets/sheet1.xml'], ['rId2', 'styles', 'styles.xml']]),
    'xl/styles.xml': `<styleSheet ${S}><numFmts count="4"><numFmt numFmtId="164" formatCode="#,##0 &quot;₫&quot;"/><numFmt numFmtId="165" formatCode="${ACC}"/><numFmt numFmtId="166" formatCode="dd/mm/yyyy"/><numFmt numFmtId="167" formatCode="0.0%"/></numFmts><fonts count="4">${font('Calibri', 11)}${font('Times New Roman', 14, '<b/>')}${font('Times New Roman', 13)}${font('Tahoma', 11.5, '<u/>')}</fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="2"><border/><border>${side}</border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="8">${[[0, 0, 0], [1, 0, 1], [2, 164, 0], [2, 165, 0], [2, 166, 0], [2, 167, 0], [3, 0, 0], [3, 164, 0]].map(([f, n, b]) => `<xf numFmtId="${n}" fontId="${f}" borderId="${b}" applyFont="1" applyNumberFormat="1" applyBorder="1"/>`).join('')}</cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': `<worksheet ${S}><sheetData>${[...rows].map(([n, c]) => `<row r="${n}">${c}</row>`).join('')}</sheetData>${png ? `<drawing xmlns:r="${OD}" r:id="rId1"/>` : ''}</worksheet>`,
  }, types = [['xl/workbook.xml', 'spreadsheetml.sheet.main'], ['xl/worksheets/sheet1.xml', 'spreadsheetml.worksheet'], ['xl/styles.xml', 'spreadsheetml.styles']];
  if (png) {
    files['xl/worksheets/_rels/sheet1.xml.rels'] = rel([['rId1', 'drawing', '../drawings/drawing1.xml']]);
    files['xl/drawings/_rels/drawing1.xml.rels'] = rel([['rId1', 'image', '../media/image1.png']]);
    files['xl/drawings/drawing1.xml'] = `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><xdr:oneCellAnchor><xdr:from><xdr:col>1</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>2</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="3048000" cy="1905000"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Anh"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip xmlns:r="${OD}" r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="3048000" cy="1905000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`;
    types.push(['xl/drawings/drawing1.xml', 'drawing']);
  }
  return zip(files, 'xl/workbook.xml', types, png ? { 'xl/media/image1.png': png } : {});
};
const run = (t, z, x = '', f = 'Times New Roman') => `<w:r><w:rPr><w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}"/>${x}<w:sz w:val="${z * 2}"/></w:rPr><w:t xml:space="preserve">${t}</w:t></w:r>`, para = (r) => `<w:p>${r}</w:p>`;
const docx = (body) => zip({ 'word/document.xml': `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>` }, 'word/document.xml', [['word/document.xml', 'wordprocessingml.document.main']]);
const TBL = [['Mã', 'Đơn giá', 'Tỷ lệ'], ['0987', '1.500.000 ₫', '12,5%'], ['A1', '1.234,50', '28/12/2026']];
const line = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`).join('');
const table = `<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders>${line}</w:tblBorders></w:tblPr><w:tblGrid>${'<w:gridCol w:w="3000"/>'.repeat(3)}</w:tblGrid>${TBL.map((r, i) => `<w:tr>${r.map((x) => `<w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr>${para(run(x, i ? 11.5 : 13, i ? '' : '<w:b/>'))}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;
const N = { a: 'nguồn giá.xlsx', b: 'nhận thẻ.xlsx', c: 'nhận cửa sổ.xlsx', d: 'nhận từ Word.xlsx', w: 'nguồn chữ.docx', v: 'nhận chữ.docx', i: 'có ảnh.xlsx' };
const f = (n) => path.join(dir, n), EMPTY = [['A1', 0, 's', 'x']];
fs.writeFileSync(f(N.a), await book([['A1', 1, 's', 'Tên hàng'], ['B1', 2, 'n', 1500000], ['C1', 3, 'n', 1234567.5], ['A2', 6, 's', '0987'], ['B2', 4, 'n', 46000], ['C2', 5, 'n', 0.125], ['A3', 6, 's', 'Bút bi'], ['B3', 7, 'n', 250000], ['C3', 2, 'f', 'B1*2', 3000000]]));
for (const k of ['b', 'c', 'd']) fs.writeFileSync(f(N[k]), await book(EMPTY));
fs.writeFileSync(f(N.w), await docx(para(run('Báo giá', 16, '<w:b/>')) + para(run('Đoạn thường', 11.5, '', 'Arial')) + table + para(run('Hết', 13))));
fs.writeFileSync(f(N.v), await docx(para(run('Tệp nhận', 11))));

/* ---------- App ---------- */
const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
const pages = () => browser.contexts().flatMap((c) => c.pages()).filter((p) => p.url().includes(match) && !p.isClosed());
const w1 = pages()[0];
if (!w1) { console.error('Khong thay trang cua app'); process.exit(2); }
const errs = []; let bad = 0;
const watch = (p) => { p.setDefaultTimeout(30000); p.on('pageerror', (e) => { if (!/'contains' on 'Node'/.test(e.message)) errs.push(e.message); }); };
watch(w1); await w1.bringToFront().catch(() => {}); await w1.locator('.titlebar').waitFor({ timeout: 60000 });
console.log('UA', await w1.evaluate(() => navigator.userAgent));
let last = w1;
// Linux khong co xclip thi khong dat duoc bang tam tu ngoai app
const skip = process.platform === 'linux' && spawnSync('xclip', ['-version']).error ? /ung dung khac/ : /^$/;
const step = async (name, fn) => {
  if (skip.test(name)) { console.log('BO QUA', name); return; }
  try { const r = await fn(); console.log('PASS', name, r === undefined ? '' : JSON.stringify(r)); }
  catch (e) { bad++; console.log('FAIL', name, '-', String(e.message).split('\n')[0]); await last.screenshot({ path: path.join(out, `LOI-${bad}.png`) }).catch(() => {}); await last.keyboard.press('Escape').catch(() => {}); }
};
const shot = (p, n) => p.screenshot({ path: path.join(out, n + '.png') }).catch(() => {});
const key = async (p, k, ms = 700) => { last = p; await p.keyboard.press(k); await sleep(ms); };
const start = (n) => spawn(exe, [f(n)], { stdio: 'ignore', detached: true, env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '' } }).unref();
const grid = (p) => p.locator('canvas:visible').evaluateAll((l) => l.map((c) => c.getBoundingClientRect()).filter((r) => r.height > 200 && r.width > 400).map((r) => ({ x: r.x, y: r.y }))[0]);
const wordReady = (p) => p.evaluate(() => [...document.querySelectorAll('.oo-wrap')].some((w) => w.getAttribute('data-ready') === '1' && w.getClientRects().length > 0));
const openX = async (n) => { last = w1; start(n); await w1.locator('.doc-strip .doc-tab.on', { hasText: n }).waitFor({ timeout: 60000 }); await until(() => grid(w1), 'bang tinh ' + n, 90000); await sleep(2500); };
const openW = async (n) => { last = w1; start(n); await w1.locator('.doc-strip .doc-tab.on', { hasText: n }).waitFor({ timeout: 60000 }); await until(() => wordReady(w1), 'van ban ' + n, 120000); await sleep(2000); };
const tab = async (n) => { last = w1; await w1.locator('.doc-strip .doc-tab', { hasText: n }).click(); await sleep(900); };
/** Chon o bang phim: bam A1 roi mui ten; giu Shift de chon toi o cuoi. r, c tinh tu 0 */
const select = async (p, r, c, r2 = r, c2 = c) => {
  const g = await until(() => grid(p), 'bang tinh'); await p.mouse.click(g.x + 80, g.y + 32); await sleep(200);
  const go = async (k, n) => { for (let i = 0; i < n; i++) { await p.keyboard.press(k); await sleep(40); } };
  await go('ArrowDown', r); await go('ArrowRight', c); await go('Shift+ArrowDown', r2 - r); await go('Shift+ArrowRight', c2 - c); await sleep(200);
};
/** Chuot phai o (r, c) > nut Dan dau tien. Cot, hang co the da doi co sau lan dan truoc: do bang o Ten (goc trai tren) roi chinh lai diem bam */
const sheetMenuPaste = async (p, r, c) => {
  const g = await grid(p); let x = g.x + 82 + c * 72, y = g.y + 31 + r * 20.1;
  for (let i = 0; ; i++) {
    await p.mouse.click(x, y); await sleep(250);
    const at = await p.evaluate(() => [...document.querySelectorAll('input')].filter((e) => e.getClientRects().length).map((e) => /^([A-Z])(\d+)$/.exec(e.value)).find(Boolean)?.slice(1)); need(at, 'khong doc duoc o Ten');
    const dc = c - (at[0].charCodeAt(0) - 65), dr = r - (+at[1] - 1); if (!dc && !dr) break; need(i < 12, 'khong bam trung o'); x += dc * 60; y += dr * 18;
  }
  await p.mouse.click(x, y, { button: 'right', delay: 60 }); await p.locator('.gcm .pa-row .pa-opt').first().click(); await sleep(1300); need(!(await p.locator('.pa-wait').count()), 'con phai bam them Ctrl+V');
};
const oo = async () => { const h = await w1.locator('.oo-host iframe:visible').first().elementHandle(); return { b: await h.boundingBox(), fr: await h.contentFrame() }; };
const inWord = async () => { const { b } = await oo(); await w1.mouse.click(b.x + b.width / 2, b.y + Math.min(480, b.height * 0.6)); await sleep(400); };
const wordMenuPaste = async () => { const { b, fr } = await oo(); await w1.mouse.click(b.x + b.width / 2, b.y + 300, { button: 'right' }); await fr.locator('.dropdown-menu:visible a', { hasText: /^\s*(Dán|Paste)/ }).first().click(); await sleep(1800); need(!(await fr.locator('.asc-window:visible').count()), 'hien hop thoai nhac Ctrl+V'); };
/** Ctrl+S roi doc lai tep tren dia */
const save = async (p, n) => { const m = fs.statSync(f(n)).mtimeMs; await key(p, 'Control+s', 100); await until(() => fs.statSync(f(n)).mtimeMs !== m, 'Ctrl+S ghi tep ' + n); await sleep(700); return JSZip.loadAsync(fs.readFileSync(f(n))); };
const unxml = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/** Moi o: [kieu, gia tri, phong, co, dinh dang so, so canh co vien, cong thuc] */
const cells = async (z, refs) => {
  const st = await z.file('xl/styles.xml').async('string'), sh = await z.file('xl/worksheets/sheet1.xml').async('string'), ssf = z.file('xl/sharedStrings.xml');
  const ss = ssf ? [...(await ssf.async('string')).matchAll(/<si\b[^>]*>(.*?)<\/si>/gs)].map((m) => [...m[1].matchAll(/<t\b[^>]*>(.*?)<\/t>/gs)].map((x) => x[1]).join('')) : [];
  const part = (t) => st.match(new RegExp(`<${t}\\b[^>]*>(.*?)</${t}>`, 's'))?.[1] ?? '';
  const list = (t, k) => [...part(t).matchAll(new RegExp(`<${k}(?:\\s[^>]*)?/>|<${k}(?:\\s[^>]*)?>.*?</${k}>`, 'gs'))].map((m) => m[0]);
  const fonts = list('fonts', 'font'), borders = list('borders', 'border'), xfs = list('cellXfs', 'xf'), fmts = new Map([...part('numFmts').matchAll(/<numFmt\b[^>]*>/g)].map(([m]) => [m.match(/numFmtId="(\d+)"/)[1], unxml(m.match(/formatCode="([^"]*)"/)[1])]));
  return refs.map((a) => {
    const m = sh.match(new RegExp(`<c\\b([^>]*\\br="${a}"[^>]*?)(?:/>|>(.*?)</c>)`, 's')); if (!m) return null;
    const at = (k) => m[1].match(new RegExp(`\\b${k}="([^"]*)"`))?.[1], x = xfs[+(at('s') ?? 0)] ?? '', id = (k) => x.match(new RegExp(`\\b${k}="(\\d+)"`))?.[1] ?? '0', fo = fonts[+id('fontId')] ?? '';
    const raw = m[2]?.match(/<v>(.*?)<\/v>/s)?.[1] ?? '', text = at('t') === 's' ? ss[+raw] : at('t') === 'inlineStr' ? [...m[2].matchAll(/<t\b[^>]*>(.*?)<\/t>/gs)].map((q) => q[1]).join('') : raw, str = ['s', 'str', 'inlineStr'].includes(at('t'));
    return [str ? 'chu' : 'so', str ? unxml(text) : +text, fo.match(/<name val="([^"]*)"/)?.[1], +fo.match(/<sz val="([^"]*)"/)?.[1], fmts.get(id('numFmtId')) ?? +id('numFmtId'), (borders[+id('borderId')].match(/style="/g) ?? []).length, unxml(m[2]?.match(/<f[^>]*>(.*?)<\/f>/s)?.[1] ?? '')];
  });
};
const box = (c, r, w = 3, h = 3) => Array.from({ length: w * h }, (_, k) => String.fromCharCode(65 + c + (k % w)) + (r + 1 + Math.floor(k / w)));
const V = '#,##0 "₫"', TNR = 'Times New Roman';
const accOf = unxml(ACC);
const want = (g) => [['chu', 'Tên hàng', TNR, 14, 0, 4, ''], ['so', 1500000, TNR, 13, V, 0, ''], ['so', 1234567.5, TNR, 13, accOf, 0, ''], ['chu', '0987', 'Tahoma', 11.5, 0, 0, ''], ['so', 46000, TNR, 13, 'dd/mm/yyyy', 0, ''], ['so', 0.125, TNR, 13, '0.0%', 0, ''], ['chu', 'Bút bi', 'Tahoma', 11.5, 0, 0, ''], ['so', 250000, 'Tahoma', 11.5, V, 0, ''], ['so', 3000000, TNR, 13, V, 0, g]];

/** App mo tep o cua so Windows vua kich hoat gan nhat, ma bringToFront cua cong go loi khong kich hoat cua so that. Bai can mot cua so nua xong
 *  (tep da luu) thi dong cua so do nhu bam nut X: tep mo sau vao cua so con lai */
const closeWindow = async (p) => {
  if (process.platform !== 'win32') return;
  const ps = (...a) => { const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', ...a], { encoding: 'utf8', windowsHide: true, timeout: 60000 }); need(r.status === 0, 'PowerShell: ' + String(r.stderr).trim().split('\n')[0]); return r.stdout.trim(); };
  const ask = (...a) => JSON.parse(ps('-File', path.join(import.meta.dirname, '..', 'tab-windows', 'cua-so.ps1'), ...a).split(/\r?\n/).pop());
  const pid = ps('-Command', `(Get-CimInstance Win32_Process -Filter "Name='GreenLightOffice.exe'" | Where-Object { $_.ExecutablePath -eq '${path.resolve(exe).replace(/'/g, "''")}' } | Sort-Object CreationDate | Select-Object -First 1).ProcessId`);
  const width = await p.evaluate(() => Math.round(innerWidth * devicePixelRatio)), found = ask('-Cmd', 'list', '-ProcId', pid).filter((x) => !x.tool && x.w > 300 && Math.abs(x.cw - width) <= 2);
  need(found.length === 1, `khong ro cua so nao rong ${width}: ${found.length}`); ask('-Cmd', 'close', '-Hwnd', found[0].hwnd); await until(() => p.isClosed(), 'cua so dong', 15000);
};

/* ---------- Cac bai ---------- */
await step('Bang tinh sang the khac, Ctrl+V: so that, phong, co 11,5, tien, ke toan, ngay, phan tram, vien, cong thuc', async () => {
  await openX(N.b); await openX(N.a); await select(w1, 0, 0, 2, 2); await key(w1, 'Control+c');
  await tab(N.b); await select(w1, 4, 1); await key(w1, 'Control+v', 1500); await shot(w1, '1-the-khac');
  same(await cells(await save(w1, N.b), box(1, 4)), want('C5*2'));
});
await step('Bang tinh sang the khac, chuot phai > Dan: dan ngay, khong phai bam them Ctrl+V', async () => {
  await sheetMenuPaste(w1, 12, 6); await shot(w1, '2-chuot-phai');
  same(await cells(await save(w1, N.b), box(6, 12)), want('H13*2'));
});
await step('Bang tinh sang cua so khac: Ctrl+V va Ctrl+Shift+V', async () => {
  await openX(N.c); const had = pages();
  await w1.locator('.doc-strip .doc-tab.on').click({ button: 'right' }); await w1.locator('.tab-menu button').first().click();
  const w2 = await until(() => pages().find((p) => !had.includes(p)), 'cua so moi'); watch(w2); await until(() => grid(w2), 'bang tinh o cua so moi', 90000); await sleep(2500);
  await w1.bringToFront(); await tab(N.a); await select(w1, 0, 0, 2, 2); await key(w1, 'Control+c');
  await w2.bringToFront(); last = w2; await sleep(500); await select(w2, 4, 1); await key(w2, 'Control+v', 1500);
  await select(w2, 10, 1); await key(w2, 'Control+Shift+v', 1500); await shot(w2, '3-cua-so-khac');
  const z = await save(w2, N.c); same(await cells(z, box(1, 4)), want('C5*2'));
  same((await cells(z, box(1, 10))).map((c) => c && [c[0], c[1], c[2], c[6]]), want('').map((c) => [c[0], c[1], 'Calibri', '']), 'chi gia tri:');
  await closeWindow(w2); await w1.bringToFront(); await sleep(400);
});
const FROM_WORD = [['chu', 'Mã', TNR, 13], ['chu', 'Đơn giá', TNR, 13], ['chu', 'Tỷ lệ', TNR, 13], ['chu', '0987', TNR, 11.5], ['so', 1500000, TNR, 11.5], ['so', 0.125, TNR, 11.5], ['chu', 'A1', TNR, 11.5], ['so', 1234.5, TNR, 11.5], ['so', 46384, TNR, 11.5]];
const wordCells = async (z, c, r) => { same((await cells(z, box(c, r + 2))).map((x) => x?.slice(0, 4)), FROM_WORD, 'bang:'); same((await cells(z, box(c, r, 1, 2))).map((x) => x?.slice(0, 4)), [['chu', 'Báo giá', TNR, 16], ['chu', 'Đoạn thường', 'Arial', 11.5]], 'doan:'); };
await step('Van ban sang Bang tinh, Ctrl+V: moi doan mot hang, bang vao dung o, so va ngay that', async () => {
  await openX(N.d); await openW(N.w); await inWord(); await key(w1, 'Control+a'); await key(w1, 'Control+c', 1200);
  await tab(N.d); await select(w1, 3, 0); await key(w1, 'Control+v', 1500); await shot(w1, '4-word-sang-excel');
  await wordCells(await save(w1, N.d), 0, 3);
});
await step('Van ban sang Bang tinh, chuot phai > Dan', async () => { await sheetMenuPaste(w1, 1, 6); await wordCells(await save(w1, N.d), 6, 1); });
await step('Van ban sang tai lieu khac, chuot phai > Dan: khong hien hop thoai', async () => {
  await openW(N.v); await inWord(); await key(w1, 'Control+End'); await wordMenuPaste();
  const x = await (await save(w1, N.v)).file('word/document.xml').async('string');
  need(x.includes('Báo giá') && x.includes('<w:tbl>') && x.includes('w:val="23"'), 'thieu noi dung hoac co chu');
});
await step('Van ban sang tai lieu khac, Ctrl+V', async () => {
  const n = (x) => x.split('Báo giá').length - 1, before = n(await (await JSZip.loadAsync(fs.readFileSync(f(N.v)))).file('word/document.xml').async('string'));
  await inWord(); await key(w1, 'Control+End'); await key(w1, 'Control+v', 1800);
  same(n(await (await save(w1, N.v)).file('word/document.xml').async('string')), before + 1, 'so lan co chu "Báo giá":');
});
const inDoc = async () => { const x = await (await save(w1, N.v)).file('word/document.xml').async('string'); const l = x.split('<w:tc>').filter((t) => t.includes('Tahoma') && t.includes('250.000')); need(l.length, 'chua dan duoc o tien'); const c = l.at(-1); need(/<w:jc w:val="(right|end)"/.test(c) && /<w:u w:val="single"/.test(c) && c.includes('<w:sz w:val="23"'), 'sai dinh dang: ' + c.slice(0, 400)); return l.length; };
await step('Bang tinh sang Van ban, chuot phai > Dan: phong, co, gach chan, so can phai', async () => {
  await tab(N.a); await select(w1, 0, 0, 2, 2); await key(w1, 'Control+c'); await tab(N.v); await inWord(); await key(w1, 'Control+End'); await wordMenuPaste(); await shot(w1, '5-excel-sang-word'); same(await inDoc(), 1);
});
await step('Bang tinh sang Van ban, Ctrl+V', async () => { await inWord(); await key(w1, 'Control+End'); await key(w1, 'Control+v', 1800); same(await inDoc(), 2); });
const HTML = '<table><tr><td style="font-family:\'Times New Roman\', serif;font-size:11.5pt">Tên</td><td style="font-family:Arial, sans-serif;font-size:13pt">Giá</td></tr></table>';
await step('chep tu ung dung khac (bang tam cua may, HTML): ten phong khong dinh dau nhay, co 11,5 giu nguyen', async () => {
  // Chu co dau truyen bang ma so de PowerShell 5.1 khong lam hong
  const ascii = HTML.replace(/[^\x20-\x7e]/g, (c) => `&#${c.codePointAt(0)};`);
  const r = process.platform === 'win32'
    ? spawnSync('powershell', ['-NoProfile', '-STA', '-Command', `Set-Clipboard -AsHtml -Value '${ascii.replace(/'/g, "''")}'`], { encoding: 'utf8', windowsHide: true })
    : spawnSync('xclip', ['-selection', 'clipboard', '-t', 'text/html', '-i'], { input: ascii, stdio: ['pipe', 'ignore', 'ignore'] });
  need(!r.error && r.status === 0, 'khong dat duoc bang tam: ' + (r.error?.message ?? r.stderr));
  await tab(N.b); await select(w1, 20, 1); await key(w1, 'Control+v', 1500);
  const z = await save(w1, N.b); same((await cells(z, ['B21', 'C21'])).map((c) => c?.slice(0, 4)), [['chu', 'Tên', TNR, 11.5], ['chu', 'Giá', 'Arial', 13]]);
  need(!/name val="[^"]*(&quot;|,)/.test(await z.file('xl/styles.xml').async('string')), 'ten phong trong tep con dau nhay');
});
const xl = (...a) => spawn('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', path.join(import.meta.dirname, 'excel-that.ps1'), ...a], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
const listen = (p) => { const o = { said: '', over: false }; for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { o.said += d; }); p.on('exit', () => { o.over = true; }); return o; };
let noExcel = process.platform !== 'win32';
if (noExcel) console.log('BO QUA hai bai voi Microsoft Excel that');
else await step('chep tu Microsoft Excel that: phong, co 11,5, so that, ma 0987 con so 0', async () => {
  const stop = path.join(out, `dung-excel-${Date.now()}.txt`), o = listen(xl('-Viec', 'chep', '-Dung', stop));
  await until(() => /SANSANG|KHONG-CO-EXCEL|LOI/.test(o.said) || o.over, 'Excel', 90000);
  if (/KHONG-CO-EXCEL/.test(o.said)) { noExcel = true; return 'may khong co Excel, bo qua'; }
  need(/SANSANG/.test(o.said), 'Excel: ' + o.said.trim().slice(0, 200));
  try {
    await tab(N.b); await select(w1, 24, 1); await key(w1, 'Control+v', 2000); await shot(w1, '7-tu-excel-that');
    const c = await cells(await save(w1, N.b), ['B25', 'C25', 'D25']);
    same(c.map((x) => x?.slice(0, 4)), [['chu', '0987', TNR, 11.5], ['so', 1500000, TNR, 13], ['so', 0.125, 'Arial', 9]]);
    return c.map((x) => x[4]);
  } finally { fs.writeFileSync(stop, 'xong'); await until(() => o.over, 'Excel dong', 40000).catch(() => console.log('EXCEL THU CHUA DONG')); fs.rmSync(stop, { force: true }); }
});
if (!noExcel) await step('Microsoft Excel that mo tep da luu: dung phong, co, dinh dang so', async () => {
  const o = listen(xl('-Viec', 'doc', '-Tep', f(N.b), '-O', 'B5,C5,B6,C7,B21')); await until(() => o.over, 'Excel doc tep', 90000);
  const got = [...o.said.matchAll(/^O (\w+)\|(.*?)\|(.*?)\|(.*?)\|(\w+)\r?$/gm)].map((m) => m.slice(1)); need(got.length === 5, o.said.trim().slice(0, 300));
  same(got.map((g) => [g[0], g[1], g[2], g[4]]), [['B5', TNR, '14', 'False'], ['C5', TNR, '13', 'True'], ['B6', 'Tahoma', '11.5', 'False'], ['C7', 'Tahoma', '11.5', 'True'], ['B21', TNR, '11.5', 'False']]);
  need(got[1][3].includes('₫'), 'dinh dang tien: ' + got[1][3]); return got.map((g) => g[3]);
});
await step('dau canh bao canh o chu toan so (ma 0987) khong nam lai tren trang Tep va the khac; chon lai o thi hien lai', async () => {
  const marks = () => w1.evaluate(() => [...document.querySelectorAll('.univer-fixed')].filter((e) => { const r = e.getBoundingClientRect(); return e.querySelector('svg') && r.width > 0 && r.x >= 0; }).length);
  const on = async () => { await select(w1, 0, 0); await sleep(300); await select(w1, 5, 1); await until(async () => await marks() === 1, 'dau canh bao hien canh o 0987', 8000); };
  await tab(N.b); await on();
  await w1.locator('.file-tab:visible').first().click(); await w1.locator('.bs-back').waitFor(); await sleep(600); same(await marks(), 0, 'dau canh bao tren trang Tep:');
  await w1.locator('.bs-back').click(); await sleep(600); await on(); await tab(N.a); await sleep(800); await shot(w1, '8-canh-bao-the-khac'); same(await marks(), 0, 'dau canh bao tren the khac:');
  await tab(N.b); await on();
});
await step('nut noi canh anh trong Bang tinh khong de len trang Tep va the khac; Delete van xoa anh', async () => {
  // Chon o A1 truoc: canh o chu toan so (ma 0987) Univer hien dau canh bao, cung la .univer-fixed co svg nhu nut canh anh
  const floats = () => w1.evaluate(() => [...document.querySelectorAll('.univer-fixed')].filter((e) => { const r = e.getBoundingClientRect(); return e.querySelector('svg') && r.width > 0 && r.x >= 0; }).length);
  const png = await w1.evaluate(() => { const c = document.createElement('canvas'); c.width = 640; c.height = 400; const g = c.getContext('2d'); g.fillStyle = '#4a90d9'; g.fillRect(0, 0, 640, 400); return c.toDataURL('image/png').split(',')[1]; });
  fs.writeFileSync(f(N.i), await book(EMPTY, Buffer.from(png, 'base64'))); await tab(N.b); await select(w1, 0, 0); await sleep(400); same(await floats(), 0, 'nut noi truoc khi mo tep co anh:'); await openX(N.i);
  const g = await grid(w1), bar = () => w1.locator('.sheet-picbar').count();
  const pick = async () => { for (const [x, y] of [[250, 150], [220, 200], [300, 180]]) { await w1.mouse.click(g.x + x, g.y + y); await sleep(500); if (await bar()) return; } throw new Error('khong chon duoc anh'); };
  await pick(); await w1.locator('.sheet-picbar .spb-btn', { hasText: /Màu|Color/ }).click(); await w1.locator('.spb-menu').getByText(/Thang xám|Grayscale/).click(); await sleep(1500);
  await w1.mouse.click(g.x + 700, g.y + 250); await sleep(400); await pick(); await until(async () => await floats() === 1, 'nut noi hien canh anh', 8000);
  await w1.locator('.file-tab:visible').first().click(); await w1.locator('.bs-back').waitFor(); await sleep(600); await shot(w1, '6-trang-tep'); same(await floats(), 0, 'nut noi tren trang Tep:');
  await w1.locator('.bs-back').click(); await sleep(900); await tab(N.b); same(await floats(), 0, 'nut noi tren the khac:');
  await tab(N.i); need(await bar(), 'tro lai thi anh khong con duoc chon'); await key(w1, 'Delete', 900);
  need(!Object.keys((await save(w1, N.i)).files).some((k) => /xl\/media\/.+/.test(k)), 'Delete khong xoa anh dang chon');
});
await step('khong co loi ma tren trang', async () => need(!errs.length, errs.slice(0, 3).join(' | ')));
console.log(bad ? `CO ${bad} LOI` : 'DAT HET');
await browser.close().catch(() => {});
process.exit(bad ? 1 : 0);
