// Thu hai bang lien nhau trong Van ban (1.4.51) tren app that (Windows: WebView2; Linux: Electron), qua cong go loi. App phai dang mo san (chay-thu.ps1).
//   node kiem-1451.mjs --port 9370 --exe <app> --app <...\src\app> --pw <thu muc co node_modules\playwright-core> --out <thu muc anh va tep>
// Tep mau tu dung: bang dau "chu chay quanh" (w:tblpPr), bang sau la bang thuong. Vi tri doc tu trinh soan trong app (ten bien cua sdkjs 10.0.0.169).
// Windows co Microsoft Word: mo cung tep bang Word that (ban rieng, an) va in vi tri de doi chieu (dong WORD, chi bao, khong tinh hong).
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const port = arg('--port', '9370'), out = path.resolve(arg('--out', 'kq-1451')), app = path.resolve(arg('--app', '.')), pw = path.resolve(arg('--pw', app)), exe = arg('--exe', ''), match = arg('--match', 'greenlight.app/');
if (!exe) { console.error('Can --exe'); process.exit(2); }
const JSZip = createRequire(path.join(app, 'package.json'))('jszip');
const { chromium } = createRequire(path.join(pw, 'x.js'))('playwright-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, what, ms = 60000) => { for (const end = Date.now() + ms; ;) { let v; try { v = await fn(); } catch { v = false; } if (v) return v; if (Date.now() > end) throw new Error('cho qua lau: ' + what); await sleep(150); } };
const dir = path.join(out, 'mau'); fs.mkdirSync(dir, { recursive: true });

const p = (t) => `<w:p><w:pPr><w:spacing w:after="0"/></w:pPr>${t ? `<w:r><w:t>${t}</w:t></w:r>` : ''}</w:p>`, lines = (n) => Array.from({ length: n }, (_, i) => p(`Dong ${i + 1}`)).join('');
const table = (name, rows, w, float, h = 400) => {
  const c = [Math.round(w * 0.3), w - Math.round(w * 0.3)], line = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`).join('');
  return `<w:tbl><w:tblPr>${float ? `<w:tblpPr w:leftFromText="180" w:rightFromText="180" w:vertAnchor="text" w:horzAnchor="text" w:tblpXSpec="${float}" w:tblpY="17"/>` : ''}<w:tblW w:w="${w}" w:type="dxa"/><w:tblBorders>${line}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${c.map((x) => `<w:gridCol w:w="${x}"/>`).join('')}</w:tblGrid>${Array.from({ length: rows }, (_, i) => `<w:tr><w:trPr><w:trHeight w:val="${h}" w:hRule="atLeast"/></w:trPr>${c.map((x, j) => `<w:tc><w:tcPr><w:tcW w:w="${x}" w:type="dxa"/></w:tcPr>${p(j ? 'noi dung' : name + (i + 1))}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;
};
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', PKG = 'http://schemas.openxmlformats.org/package/2006', OD = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', M = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
async function docx(body) {
  const z = new JSZip();
  z.file('[Content_Types].xml', `${HEAD}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${M}document.main+xml"/><Override PartName="/word/settings.xml" ContentType="${M}settings+xml"/><Override PartName="/word/styles.xml" ContentType="${M}styles+xml"/></Types>`);
  z.file('_rels/.rels', `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${OD}/officeDocument" Target="word/document.xml"/></Relationships>`);
  z.file('word/_rels/document.xml.rels', `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${OD}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${OD}/settings" Target="settings.xml"/></Relationships>`);
  z.file('word/settings.xml', `${HEAD}<w:settings ${W}><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`);
  z.file('word/styles.xml', `${HEAD}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`);
  z.file('word/document.xml', `${HEAD}<w:document ${W}><w:body>${body}${p('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1701" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return z.generateAsync({ type: 'nodebuffer' });
}
// [ten tep, noi dung, dieu phai dung: a, b = { trang, tren, duoi, trai } cua bang dau va bang sau, mm]
const below = (a, b) => b.trang > a.trang || (b.trang === a.trang && b.tren >= a.duoi - 0.1);
const CASES = [
  ['cuoi trang', lines(42) + table('A', 6, 9450, 'left') + table('B', 5, 9000, '', 900), (a, b) => a.trang === 1 && b.trang === 2 && b.tren < 25],
  ['giua trang', lines(5) + table('A', 6, 9000, 'left') + table('B', 5, 9000), (a, b) => a.trang === b.trang && below(a, b) && b.tren - a.duoi < 5],
  ['bang dau hep, bang sau rong', lines(5) + table('A', 6, 4000, 'left') + table('B', 4, 9000), below],
  ['hai bang hep nam canh nhau', lines(5) + table('A', 6, 4000, 'left') + table('B', 4, 4000), (a, b) => b.trang === a.trang && b.trai > a.trai + 65],
];

const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
const w1 = browser.contexts().flatMap((c) => c.pages()).find((x) => x.url().includes(match));
if (!w1) { console.error('Khong thay trang cua app'); process.exit(2); }
w1.setDefaultTimeout(30000); await w1.locator('.titlebar').waitFor({ timeout: 60000 });
let bad = 0;
const fmt = (o) => `trang ${o.trang}, tren ${o.tren.toFixed(1)}, trai ${o.trai.toFixed(1)}`;
for (const [name, body, ok] of CASES) {
  const file = path.join(dir, `hai bang ${name}.docx`); fs.writeFileSync(file, await docx(body));
  try {
    spawn(exe, [file], { stdio: 'ignore', detached: true, env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '' } }).unref();
    await w1.locator('.doc-strip .doc-tab.on', { hasText: path.basename(file) }).waitFor({ timeout: 60000 });
    await until(() => w1.evaluate(() => [...document.querySelectorAll('.oo-wrap')].some((e) => e.getAttribute('data-ready') === '1' && e.getClientRects().length > 0)), 'van ban ' + name, 120000);
    await sleep(2000);
    const fr = await (await w1.locator('.oo-host iframe:visible').first().elementHandle()).contentFrame();
    const [a, b] = await fr.evaluate(() => window.editor.wa.La.aa.filter((x) => x.E_()).map((t) => {
      // Bang chuyen han sang trang sau de lai mot trang rong: lay trang dau tien co dong
      const i = t.Ta.findIndex((g) => g.Gb.ab - g.Gb.Ua > 1), g = t.Ta[Math.max(i, 0)].Gb;
      return { trang: t.jf + Math.max(i, 0) + 1, tren: g.Ua, duoi: t.Ta[t.Ta.length - 1].Gb.ab, trai: g.Ia };
    }));
    await w1.screenshot({ path: path.join(out, `${name.replace(/\W+/g, '-')}.png`) });
    const good = ok(a, b); if (!good) bad++;
    console.log(good ? 'PASS' : 'FAIL', name, '| bang dau:', fmt(a) + `, duoi ${a.duoi.toFixed(1)}`, '| bang sau:', fmt(b));
  } catch (e) { bad++; console.log('FAIL', name, '-', String(e.message).split('\n')[0]); await w1.screenshot({ path: path.join(out, `LOI-${bad}.png`) }).catch(() => {}); }
}
if (process.platform === 'win32') {
  const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(import.meta.dirname, 'word-that.ps1'), '-Muc', dir], { encoding: 'utf8', windowsHide: true, timeout: 90000 });
  console.log(String(r.stdout || r.error || r.stderr).trim());
} else console.log('BO QUA doi chieu Microsoft Word (khong phai Windows)');
console.log(bad ? `CO ${bad} LOI` : 'DAT HET');
await browser.close().catch(() => {});
process.exit(bad ? 1 : 0);
