// Kiểm thử thứ tự nạp mã của trình soạn: làm chậm lần lượt từng tệp .js, khung vẫn phải khởi động xong và không báo lỗi nào.
// Tệp nào làm khung hỏng là tệp được dùng mà không khai báo với RequireJS: thêm nó vào FIRST trong gl/shim.js.
// Cần lõi đã dựng bằng fetch.mjs. Không cần Windows, không cần app. Mất khoảng một phút cho mỗi trình soạn.
// Chạy: node onlyoffice/test/load-order.mjs [word | cell] [biểu thức lọc tên tệp]
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createOnlyoffice } from '../server.mjs';

const require = createRequire(import.meta.url);
const pw = (() => { try { return require('playwright'); } catch { return require('/opt/node-tools/node_modules/playwright'); } })();
const [, , type = 'word', only = ''] = process.argv;
const dir = path.resolve(import.meta.dirname, '..');
const oo = createOnlyoffice({ root: path.join(dir, 'dist', process.platform === 'win32' ? 'win' : 'linux'), glDir: path.join(dir, 'gl') });
const HOLD = 700, LIMIT = 20_000, PAGES = 4;

const PAGE = `<!doctype html><body style="margin:0;height:800px"><div id="p"></div>
<script src="/onlyoffice/web-apps/apps/api/documents/api.js"></script>
<script>new DocsAPI.DocEditor('p', { type: 'desktop', width: '100%', height: '100%', documentType: ${JSON.stringify(type)},
  editorConfig: { mode: 'edit', lang: 'vi', user: { id: 'u', name: 'U' } }, events: { onAppReady() { window.ready = true; } } });</script>`;

/** Một máy chủ riêng cho mỗi trang, để mỗi trang làm chậm một tệp khác nhau */
async function lane(browser) {
  const seen = new Set();
  let slow = null;
  const web = createServer(async (req, res) => {
    // Bỏ tiền tố phiên bản (/onlyoffice/10.0.0-169.gl6/...)
    const file = new URL(req.url, 'http://x').pathname.replace(/^\/onlyoffice\/(\d[\w.-]*\/)?/, '');
    if (file.endsWith('.js')) seen.add(file);
    if (file === slow) await new Promise((r) => setTimeout(r, HOLD));
    if (await oo.handle(req, res)) return;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(PAGE);
  });
  await new Promise((r) => web.listen(0, r));
  const open = async (file) => {
    slow = file;
    const context = await browser.newContext({ viewport: { width: 1200, height: 800 } }); // bộ đệm trống
    const page = await context.newPage(), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://localhost:${web.address().port}/`);
    const ready = await page.waitForFunction(() => window.ready, null, { timeout: LIMIT }).then(() => true, () => false);
    await context.close();
    return ready && !errors.length ? null : `${file}: ${ready ? 'khởi động được nhưng có lỗi' : 'KHÔNG khởi động được'} ${[...new Set(errors)].join(' | ')}`;
  };
  return { seen, open, close: () => web.close() };
}

const browser = await pw.chromium.launch({ args: ['--no-sandbox'], ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) });
const lanes = await Promise.all(Array.from({ length: PAGES }, () => lane(browser)));
assert.equal(await lanes[0].open(null), null, 'Không làm chậm tệp nào mà khung đã hỏng');
const files = [...lanes[0].seen].filter((f) => new RegExp(only).test(f)), queue = [...files], bad = [];
await Promise.all(lanes.map(async (l) => { for (let f; (f = queue.shift());) { const r = await l.open(f); if (r) bad.push(r); } }));
await browser.close();
for (const l of lanes) l.close();
console.log(`${type}: làm chậm lần lượt ${files.length} tệp, ${bad.length} tệp làm hỏng khung`);
for (const b of bad) console.log('  ' + b);
process.exit(bad.length ? 1 : 0);
