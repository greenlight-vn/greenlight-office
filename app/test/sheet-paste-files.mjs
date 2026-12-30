// Kiểm thử: chép ô dán sang trang khác, tệp khác (thẻ khác) và cửa sổ khác giữ đủ giá trị, công thức, phông, cỡ chữ, định dạng số, màu, viền.
//
// Lỗi cũ (có tới bản 1.4.49): dán sang tệp khác thì nơi nhận chỉ có bảng HTML gồm chữ đang hiển thị. Tiền kiểu Kế toán thành chữ,
// 12,5% thành 12,50%, mã "0987" thành 987, cỡ 11,5 thành 11; trên bản web "2.500" còn thành 2,5. Cách sửa: src/sheetShare.ts.
//
// Chạy: cd app && node test/sheet-paste-files.mjs [web|app] [thư mục lưu ảnh chụp]   (tự bật máy chủ Vite; lần đầu sau khi cài gói có thể phải chạy lại)
//   app (mặc định): trang http như app Windows, không đọc được bảng tạm;  web: trang được đọc bảng tạm
//   GL_REPO=<thư mục mã nguồn khác>  chạy trên một bản khác (vd. bản cũ, để thấy ca nào bắt được lỗi)
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = process.env.GL_REPO ? path.resolve(process.env.GL_REPO, 'app') : path.resolve(import.meta.dirname, '..');
const need = createRequire(path.join(root, 'package.json'));
const { createServer } = await import(need.resolve('vite'));
const pw = (() => { try { return require('playwright'); } catch { return require('/opt/node-tools/node_modules/playwright'); } })();
const JSZip = need('jszip');
const [, , mode = 'app', shots] = process.argv;
const vite = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false, allowedHosts: ['gl.test'] } });
await vite.listen();
const BASE = `http://${mode === 'web' ? 'localhost' : 'gl.test'}:${vite.httpServer.address().port}/`;

/* ---------- Tệp mẫu như Excel ghi ---------- */
const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const ACC = '_-* #,##0.00\\ "₫"_-;\\-* #,##0.00\\ "₫"_-;_-* "-"??\\ "₫"_-;_-@_-';
const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** cells: { A1: [xf, 's'|'n'|'f', giá trị, kết quả công thức] } */
async function book(sheets, { base = ['Calibri', 11], names = '' } = {}) {
  const z = new JSZip(), T = 'application/vnd.openxmlformats-officedocument.spreadsheetml.', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006';
  const font = (name, sz, x = '') => `<font>${x}<sz val="${sz}"/><name val="${name}"/></font>`;
  const fonts = [font(...base), font('Times New Roman', 14, '<b/>').replace('<sz', '<color rgb="FF0000FF"/><sz'), font('Times New Roman', 13), font('Arial', 9, '<i/>'), font('Cambria', 11.5), font('Tahoma', 12, '<u/>')];
  const fmts = ['#,##0 "₫"', ACC, 'dd/mm/yyyy', '0.0%', '@', '[>=1000]#,##0;0'];
  // xf: 0 mặc định · 1 tiêu đề (nền vàng, viền đỏ, giữa, ngắt dòng) · 2 tiền · 3 kế toán · 4 ngày · 5 phần trăm · 6 chữ cỡ 11,5 · 7 gạch chân · 8 TNR 13 không định dạng số · 9 điều kiện
  const xfs = [[0, 0], [1, 0, 1, 1], [2, 164], [3, 165], [2, 166], [2, 167], [4, 168], [5, 164], [2, 0], [2, 169]];
  z.file('[Content_Types].xml', `${HEAD}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${T}worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="${T}styles+xml"/></Types>`);
  z.file('_rels/.rels', `${HEAD}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  z.file('xl/_rels/workbook.xml.rels', `${HEAD}<Relationships xmlns="${P}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId99" Type="${R}/styles" Target="styles.xml"/></Relationships>`);
  z.file('xl/workbook.xml', `${HEAD}<workbook ${NS} xmlns:r="${R}"><sheets>${sheets.map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${names}</workbook>`);
  z.file('xl/styles.xml', `${HEAD}<styleSheet ${NS}><numFmts count="${fmts.length}">${fmts.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${xml(f)}"/>`).join('')}</numFmts><fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/></patternFill></fill></fills><borders count="2"><border/><border>${['left', 'right', 'top', 'bottom'].map((s) => `<${s} style="thin"><color rgb="FFFF0000"/></${s}>`).join('')}</border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.map(([f, n, fill, bd]) => `<xf numFmtId="${n}" fontId="${f}" fillId="${fill ? 2 : 0}" borderId="${bd ? 1 : 0}" xfId="0" applyFont="1" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1">${fill ? '<alignment horizontal="center" vertical="center" wrapText="1"/>' : ''}</xf>`).join('')}</cellXfs></styleSheet>`);
  sheets.forEach(({ cells, cols = '', tail = '' }, i) => {
    const rows = new Map();
    for (const [a, [s, k, v, res]] of Object.entries(cells)) {
      const r = a.replace(/\D/g, '');
      rows.set(r, (rows.get(r) ?? '') + (k === 's' ? `<c r="${a}" s="${s}" t="inlineStr"><is><t>${xml(v)}</t></is></c>` : k === 'f' ? `<c r="${a}" s="${s}"><f>${xml(v)}</f><v>${res}</v></c>` : `<c r="${a}" s="${s}"><v>${v}</v></c>`));
    }
    z.file(`xl/worksheets/sheet${i + 1}.xml`, `${HEAD}<worksheet ${NS}>${cols}<sheetData>${[...rows].map(([r, c]) => `<row r="${r}">${c}</row>`).join('')}</sheetData>${tail}</worksheet>`);
  });
  return z.generateAsync({ type: 'nodebuffer' });
}
const SRC = await book([
  { name: 'Báo giá', cols: '<cols><col min="1" max="1" width="24" customWidth="1"/><col min="5" max="5" width="16" style="2" customWidth="1"/></cols>', tail: '<mergeCells count="1"><mergeCell ref="A5:B5"/></mergeCells>',
    cells: {
      A1: [1, 's', 'Tên hàng <A&B>'], B1: [2, 'n', 1500000], C1: [3, 'n', 1234567.5], D1: [7, 'f', 'B1*2', 3000000],
      A2: [6, 's', '0987'], B2: [4, 'n', 46000], C2: [5, 'n', 0.125], D2: [2, 'f', "'Đơn giá'!A1*2", 500],
      A3: [0, 's', 'ô thường'], B3: [8, 'n', 1234.5], C3: [9, 'n', 2500], D3: [2, 'f', 'Thue*10', 80],
      A5: [1, 's', 'Tổng'], C5: [3, 'n', -2500000], D5: [2, 'f', 'SUM(B1:C1)', 2734567.5],
    } },
  { name: 'Đơn giá', cells: { A1: [0, 'n', 250], A2: [0, 'n', 8] } },
  { name: 'Trang 3', cells: {} },
], { base: ['Verdana', 10], names: '<definedNames><definedName name="Thue">\'Đơn giá\'!$A$2</definedName></definedNames>' });
const DST = await book([{ name: 'Nhận', cells: { A1: [0, 's', 'x'] } }]);

let n = 0, failed = 0;
const step = async (name, fn) => { try { await fn(); console.log(`✓ ${++n}. ${name}`); } catch (e) { failed++; console.log(`✗ ${++n}. ${name}\n    ${String(e.message).split('\n').slice(0, 24).join('\n    ')}`); } };
const browser = await pw.chromium.launch({ args: ['--host-resolver-rules=MAP gl.test 127.0.0.1'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: shots ? 2 : 1, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true });
  // Mỗi thẻ là một bảng tính riêng: ghi lại tất cả theo thứ tự mở
  await ctx.addInitScript(() => {
    localStorage.setItem('gl.lang', 'vi'); localStorage.setItem('gl.theme', 'light');
    let last; window.__all = [];
    Object.defineProperty(window, '__glUniver', { get: () => last, set: (x) => { last = x; window.__all.push(x); } });
  });
  const errors = [];
  const newPage = async () => {
    const p = await ctx.newPage();
    p.setDefaultTimeout(15000);
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(BASE);
    return p;
  };
  /** Mở tệp thành thẻ mới, trả về số thứ tự của bảng tính */
  const open = async (p, name, buffer) => {
    const had = await p.evaluate(() => window.__all.length);
    await p.locator('input[type=file][multiple]').first().setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
    await p.waitForFunction((k) => window.__all.length > k && window.__glUniver.getActiveWorkbook() && [...document.querySelectorAll('canvas')].some((c) => c.getBoundingClientRect().height > 200), had, { timeout: 90000 });
    await p.waitForTimeout(2000);
    return (await p.evaluate(() => window.__all.length)) - 1;
  };
  const read = (p, i, a1, sheet) => p.evaluate(([k, a, name]) => {
    const wb = window.__all[k].getActiveWorkbook(), ws = name ? wb.getSheetByName(name) : wb.getActiveSheet(), raw = ws.getSheet(), r = ws.getRange(a), out = [];
    const hex = (c) => { const m = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(c ?? ''); return m ? `#${m.slice(1).map((x) => (+x).toString(16).padStart(2, '0')).join('')}` : c?.toLowerCase() ?? null; };
    for (let y = r.getRow(); y <= r.getLastRow(); y++) for (let x = r.getColumn(); x <= r.getLastColumn(); x++) {
      const c = raw.getCellRaw(y, x) ?? {}, s = raw.getComposedCellStyleByCellData(y, x, c) ?? {};
      out.push({ v: c.v ?? null, f: ws.getRange(y, x).getFormula() || null, font: s.ff, size: s.fs, n: s.n?.pattern ?? null, color: hex(s.cl?.rgb) ?? '#000000' /* lưu xong, chữ không ghi màu được ghi là đen */, bg: hex(s.bg?.rgb), b: s.bl === 1, i: s.it === 1, u: s.ul?.s === 1, ht: s.ht ?? null, vt: s.vt ?? null, wrap: s.tb ?? null,
        bd: Object.entries(s.bd ?? {}).filter(([, e]) => e).map(([e, { s: line, cl }]) => `${e}${line}${hex(cl?.rgb)}`).sort().join(' '), show: ws.getRange(y, x).getDisplayValue() });
    }
    return out;
  }, [i, a1, sheet]);
  /** Bấm vào bảng tính đang hiện cho có tiêu điểm rồi chọn vùng */
  const select = async (p, i, a1, sheet) => {
    await p.evaluate(([k, s]) => { if (s) window.__all[k].getActiveWorkbook().getSheetByName(s).activate(); }, [i, sheet]);
    await p.waitForTimeout(250);
    const [x, y] = (await p.locator('canvas:visible').evaluateAll((l) => l.map((c) => c.getBoundingClientRect()).filter((r) => r.height > 200).map((r) => [r.x, r.y])))[0];
    await p.mouse.click(x + 80, y + 32);
    await p.evaluate(([k, a]) => window.__all[k].getActiveWorkbook().getActiveSheet().getRange(a).activate(), [i, a1]);
    await p.waitForTimeout(150);
    return [x, y];
  };
  const key = async (p, k, wait = 700) => { await p.keyboard.press(k); await p.waitForTimeout(wait); };
  /** Dán rồi chờ các công thức vừa dán được tính xong */
  const paste = async (p, i, area) => {
    await key(p, 'Control+V', 900);
    await p.waitForFunction(([k, r]) => { const g = window.__all[k].getActiveWorkbook().getActiveSheet().getRange(r), v = g.getValues(); return g.getFormulas().every((row, y) => row.every((f, x) => !f || (v[y][x] ?? '') !== '')); }, [i, area], { timeout: 10000 }).catch(() => {});
  };
  const tab = async (p, name) => { await p.locator('.doc-tab', { hasText: name }).first().click(); await p.waitForTimeout(600); };
  const shot = async (p, name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await p.screenshot({ path: path.join(shots, `${name}.png`) }); } };
  const merged = (p, i) => p.evaluate((k) => window.__all[k].getActiveWorkbook().getActiveSheet().getMergeData().map((r) => r.getA1Notation()).sort(), i);

  const p = await newPage();
  const a = await open(p, 'Nguon.xlsx', SRC);
  const src = await read(p, a, 'A1:E5');
  assert.deepEqual([src[1].font, src[1].size, src[1].show, src[10].font, src[4].n], ['Times New Roman', 13, '1.500.000 ₫', 'Verdana', '#,##0 "₫"']);
  /** Sang tệp khác: công thức trỏ sang trang khác (D2) hoặc tên vùng (D3) thành kết quả, còn lại như gốc (tham chiếu dời theo ô) */
  const want = (move) => src.map((c, k) => (k === 8 || k === 13 ? { ...c, f: null } : { ...c, f: c.f && move(c.f) }));

  await step('Sang trang khác trong cùng tệp: giữ nguyên mọi thứ', async () => {
    await select(p, a, 'A1:E5', 'Báo giá');
    await key(p, 'Control+C');
    await select(p, a, 'A1', 'Trang 3');
    await paste(p, a, 'A1:E5');
    assert.deepEqual(await read(p, a, 'A1:E5'), src);
  });

  await select(p, a, 'A1:E5', 'Báo giá');
  await key(p, 'Control+C');
  const b = await open(p, 'Nhan.xlsx', DST);
  await step('Sang tệp ở thẻ khác (Ctrl+V): giá trị, công thức, phông, cỡ 11,5, tiền, kế toán, ngày, phần trăm, màu, viền', async () => {
    await select(p, b, 'B7');
    await paste(p, b, 'B7:F11');
    await shot(p, '1-dan-sang-tep-khac');
    assert.deepEqual(await read(p, b, 'B7:F11'), want((f) => f.replace(/([A-C])1/g, (_, c) => `${String.fromCharCode(c.charCodeAt(0) + 1)}7`)));
    assert.deepEqual(await merged(p, b), ['B11:C11']);
  });
  await step('Hoàn tác một lần là sạch; Làm lại được', async () => {
    const one = async () => (await read(p, b, 'B7:C11')).map((c) => [c.v, c.font, c.size]);
    const done = await one();
    await key(p, 'Control+Z');
    assert.ok((await one()).every(([v, f, s]) => v === null && f === 'Calibri' && s === 11));
    assert.deepEqual(await merged(p, b), []);
    await key(p, 'Control+Y');
    assert.deepEqual(await one(), done);
  });

  const quick = async (i, a1, at) => {
    const [x, y] = await select(p, i, a1);
    const [dx, dy] = await p.evaluate(([k, s]) => { const ws = window.__all[k].getActiveWorkbook().getActiveSheet(), r = ws.getRange(s), sh = ws.getSheet(); let u = 0, v = 0; for (let j = 0; j < r.getColumn(); j++) u += sh.getColumnWidth(j); for (let j = 0; j < r.getRow(); j++) v += sh.getRowHeight(j); return [u + 20, v + 8]; }, [i, a1]);
    await p.mouse.click(x + 46 + dx, y + 20 + dy, { button: 'right', delay: 60 });
    await p.locator('.gcm .pa-row .pa-opt').nth(at).click();
    await p.waitForTimeout(900);
  };
  await step('Chuột phải > Dán, Giá trị, Định dạng ở tệp khác: dán ngay, không phải bấm thêm Ctrl+V', async () => {
    await key(p, 'Control+Z');
    await tab(p, 'Nguon.xlsx');
    await select(p, a, 'A1:C3', 'Báo giá');
    await key(p, 'Control+C');
    await tab(p, 'Nhan.xlsx');
    const from = [0, 1, 2, 5, 6, 7, 10, 11, 12].map((k) => src[k]);
    await quick(b, 'A3', 0);
    assert.equal(await p.locator('.pa-wait').count(), 0);
    assert.deepEqual(await read(p, b, 'A3:C5'), from);
    await quick(b, 'A8', 1);
    assert.deepEqual((await read(p, b, 'A8:C10')).map((c) => [c.v, c.font, c.n]), from.map((c) => [c.v, 'Calibri', null]));
    await quick(b, 'A12', 4);
    assert.deepEqual((await read(p, b, 'A12:C14')).map(({ v, show: _show, ...c }) => [v, c]), from.map(({ v: _v, show: _show, ...c }) => [null, c]));
    await shot(p, '2-chuot-phai');
  });
  await step('Dán giữ độ rộng cột gốc và Dán không viền sang tệp khác', async () => {
    const special = (o, a1) => p.evaluate(async ([k, opts, s]) => { const u = window.__all[k]; u.getActiveWorkbook().getActiveSheet().getRange(s).activate(); return (await import('/src/sheetPaste.ts')).pasteSpecial(u, opts); }, [b, o, a1]);
    assert.equal(await special({ what: 'allWidths' }, 'H1'), '');
    const w = (k, col) => p.evaluate(([i, c]) => window.__all[i].getActiveWorkbook().getActiveSheet().getColumnWidth(c), [k, col]);
    assert.deepEqual([await w(b, 7), (await read(p, b, 'I1'))[0].show], [await w(a, 0), '1.500.000 ₫']);
    assert.equal(await special({ what: 'noBorders' }, 'H6'), '');
    const [h6] = await read(p, b, 'H6');
    assert.deepEqual([h6.v, h6.bd, h6.bg, h6.size], ['Tên hàng <A&B>', '', '#ffff00', 14]);
    assert.notEqual(await special({ what: 'link' }, 'H12'), '');
  });

  await step('Lưu tệp nhận rồi mở lại: định dạng vẫn đủ', async () => {
    const before = await read(p, b, 'A3:C5');
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.keyboard.press('Control+S')]);
    const c = await open(p, 'Mo lai.xlsx', fs.readFileSync(await d.path()));
    assert.deepEqual(await read(p, c, 'A3:C5'), before);
  });

  await step('Bảng chép từ ứng dụng khác (HTML kiểu Excel): tên phông không dính dấu nháy, cỡ 11,5 không thành 11, lưu ra đúng tên phông', async () => {
    await tab(p, 'Nhan.xlsx');
    await select(p, b, 'L1');
    // Chép từ một trang khác, như chép ở ứng dụng khác
    const other = await ctx.newPage();
    await other.goto(BASE);
    assert.ok(await other.evaluate(() => {
      document.addEventListener('copy', (e) => {
        e.preventDefault();
        e.clipboardData.setData('text/html', `<html><head><style>.x1{font-family:"Times New Roman", serif;font-size:11.5pt;font-weight:700}</style></head><body><table><tr><td class="x1">Tên</td><td style="font-family:Arial, sans-serif;font-size:13pt">Giá</td></tr></table></body></html>`);
        e.clipboardData.setData('text/plain', 'Tên\tGiá');
      }, { once: true });
      return document.execCommand('copy');
    }));
    await other.close();
    await p.bringToFront();
    await key(p, 'Control+V', 1200);
    const got = async (i) => (await read(p, i, 'L1:M1')).map((c) => [c.v, c.font, c.size, c.b]);
    assert.deepEqual(await got(b), [['Tên', 'Times New Roman', 11.5, true], ['Giá', 'Arial', 13, false]]);
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.keyboard.press('Control+S')]);
    const styles = await (await JSZip.loadAsync(fs.readFileSync(await d.path()))).file('xl/styles.xml').async('string');
    assert.ok(!/name val="[^"]*(&quot;|,)/.test(styles), 'tên phông trong tệp còn dấu nháy hoặc dấu phẩy');
  });

  await step('Sang cửa sổ khác, cả khi đã đóng tệp gốc; giá trị (Ctrl+Shift+V) cũng đúng số', async () => {
    const q = await newPage();
    const c = await open(q, 'Nhan.xlsx', DST);
    await p.bringToFront();
    await tab(p, 'Nguon.xlsx');
    await select(p, a, 'A1:C3', 'Báo giá');
    await key(p, 'Control+C');
    await p.close();
    await q.bringToFront();
    await q.evaluate(() => window.dispatchEvent(new Event('blur')));
    const from = [0, 1, 2, 5, 6, 7, 10, 11, 12].map((k) => src[k]);
    await select(q, c, 'A3');
    await key(q, 'Control+V', 1200);
    assert.deepEqual(await read(q, c, 'A3:C5'), from);
    await select(q, c, 'A8');
    await key(q, 'Control+Shift+V', 1200);
    assert.deepEqual((await read(q, c, 'A8:C10')).map((x) => [x.v, x.font, x.n]), from.map((x) => [x.v, 'Calibri', null]));
  });

  const real = errors.filter((m) => !/reading 'setConfig'/.test(m)); // Vite đang gom thư viện lần đầu
  assert.deepEqual(real, []);
} finally { await browser.close(); await vite.close(); }
console.log(failed ? `\n${failed} bài lỗi` : `\nXong: ${n} bài đạt (${mode})`);
process.exit(failed ? 1 : 0);
