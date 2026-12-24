// Phan B: kiem thu duong di day du giao dien -> vo app (Program.cs DirectPdf) -> tien trinh in -> tra loi, tren WebView2 that.
// Khong in ra giay: chi dung may in khong ton tai va may in ra tep (bo in net tra "legacy" truoc khi in).
import fs from 'node:fs';
import path from 'node:path';
const [wsUrl, pdfPath, resDir] = process.argv.slice(2);
if (typeof WebSocket === 'undefined') { console.log('NO_WEBSOCKET (Node ' + process.version + ')'); process.exit(0); }
const ws = new WebSocket(wsUrl);
let n = 0; const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); const p = m.id && pending.get(m.id); if (p) { pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } };
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
const send = (method, params = {}) => new Promise((res, rej) => { const id = ++n; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, info) => { results.push({ name, ok, info }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${info === undefined ? '' : JSON.stringify(info)}`); };

console.log('UA ' + await ev('navigator.userAgent'));
check('__GL_DIRECT_PDF__ = 1', await ev('window.__GL_DIRECT_PDF__') === 1, await ev('window.__GL_DIRECT_PDF__'));

// Giao dien: tep PDF mo tu dong lenh, Ctrl+P mo trang In (nut gat che do in chi con o Tuy chon)
for (let i = 0; i < 40 && !(await ev('!!document.querySelector(".pdf-page canvas")')); i++) await sleep(500);
await send('Page.bringToFront');
const key = async (type) => send('Input.dispatchKeyEvent', { type, modifiers: 2, key: 'p', code: 'KeyP', windowsVirtualKeyCode: 80 });
await key('rawKeyDown'); await key('keyUp');
for (let i = 0; i < 40 && !(await ev('!!document.querySelector(".print-page")')); i++) await sleep(500);
check('Print page open, no print mode switch on it', await ev('!!document.querySelector(".print-page") && !document.querySelector(".print-page [role=switch]")'), await ev('document.querySelector(".print-page [role=switch]")?.outerHTML || null'));
await sleep(2500);
const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(path.join(resDir, 'print-page.png'), Buffer.from(shot.data, 'base64'));
check('Printer list loaded', await ev('!!document.querySelector(".print-left .pcard-txt b") && document.querySelector(".print-left .pcard-txt b").textContent'), await ev('document.querySelector(".print-left .pcard-txt b")?.textContent'));

// Ham gui lenh direct-pdf-v1 nhu print.ts va cho tra loi
await ev(`window.__glDirect = (printer, data, extra) => new Promise((resolve) => {
  const id = Math.random().toString(36).slice(2, 12), t0 = performance.now();
  const h = (e) => { const d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
    if (d && d.type === 'direct-pdf-done' && d.id === id) { chrome.webview.removeEventListener('message', h); resolve(Object.assign({}, d, { ms: Math.round(performance.now() - t0) })); } };
  chrome.webview.addEventListener('message', h);
  const enc = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
  chrome.webview.postMessage(JSON.stringify(Object.assign({ type: 'direct-pdf-v1', name64: enc(printer), copies: 1, duplex: 'one', collate: 'yes', pages: 'all', doc64: enc('cdp test.pdf'), data }, extra || {}, { id })));
  setTimeout(() => resolve({ timeout: true }), 180000);
}); window.__glRand = (mb) => { const a = new Uint8Array(mb * 1048576); for (let i = 0; i < a.length; i += 65536) crypto.getRandomValues(a.subarray(i, i + 65536)); let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode.apply(null, a.subarray(i, i + 32768)); return btoa(s); }; 1`);
const pdf64 = fs.readFileSync(pdfPath).toString('base64');
let r = await ev(`__glDirect('Khong co may in nay', ${JSON.stringify(pdf64)})`);
check('Unknown printer -> legacy printer', r.state === 'legacy' && r.reason === 'printer', r);
r = await ev(`__glDirect('Microsoft Print to PDF', ${JSON.stringify(pdf64)})`);
check('File printer -> helper runs, legacy virtual-printer', r.state === 'legacy' && r.reason === 'virtual-printer', r);
r = await ev(`__glDirect('Microsoft Print to PDF', __glRand(30))`);
check('30 MB payload -> legacy virtual-printer', r.state === 'legacy' && r.reason === 'virtual-printer', r);
r = await ev(`__glDirect('Microsoft Print to PDF', __glRand(33))`);
check('33 MB payload -> legacy size', r.state === 'legacy' && r.reason === 'size', r);
r = await ev(`__glDirect('Microsoft Print to PDF', 'khong-phai-base64!!')`);
check('Bad base64 -> legacy data', r.state === 'legacy' && r.reason === 'data', r);
r = await ev(`Promise.all([__glDirect('Microsoft Print to PDF', ${JSON.stringify(pdf64)}), __glDirect('Microsoft Print to PDF', ${JSON.stringify(pdf64)})])`);
check('Two at once -> one runs, other busy', r.some((x) => x.state === 'legacy') && r.some((x) => x.state === 'error' && x.reason === 'busy'), r);
r = await ev(`__glDirect('Microsoft Print to PDF', ${JSON.stringify(pdf64)})`);
check('Busy flag released afterwards', r.state === 'legacy' && r.reason === 'virtual-printer', r);
fs.writeFileSync(path.join(resDir, 'part-b.json'), JSON.stringify(results, null, 1));
console.log(`PART B ${results.filter((x) => x.ok).length}/${results.length} passed`);
ws.close();
process.exit(0);
