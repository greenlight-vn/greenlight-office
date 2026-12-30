// Vỏ Linux của GreenLight Office (Electron). Làm cùng việc với vỏ Windows (desktop/Program.cs, Windows.cs):
// mở cửa sổ, phục vụ giao diện đã cài sẵn và lõi ONLYOFFICE qua địa chỉ ảo, lưu / mở tệp, in, nhiều cửa sổ.
//
// Giao diện, lõi ONLYOFFICE và tệp đang mở đi qua ba địa chỉ http://...greenlight.app giống bản Windows. Vỏ chặn các địa chỉ đó
// ngay trong tiến trình (protocol.handle) và tự trả lời: không mở cổng mạng nào, chương trình khác không gọi vào được.
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, net, screen, session, shell } from 'electron';
import { cpSync, createReadStream, existsSync, promises as fs, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { createOnlyoffice } from './server.mjs';
import { listPrinters, openPrinterSettings, printPdf, setDefault } from './printing.mjs';
import { memoryGb, readSysInfo } from './sysinfo.mjs';
import { verifySignature } from './verify.mjs';
import { createTabs } from './tabs.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const VERSION = app.getVersion();
const SERVER = 'https://office.greenlight.com.vn';
const APP_ORIGIN = 'http://greenlight.app';
const FILE_ORIGIN = 'http://localfile.greenlight.app';
const OO_ORIGIN = 'http://onlyoffice.greenlight.app';
const HOME = `${APP_ORIGIN}/index.html`;
const webDir = path.join(here, 'web');
const ooRoot = path.join(here, 'onlyoffice');
/** Chạy thẳng trên Wayland thì ứng dụng không được biết vị trí cửa sổ và con trỏ trên màn hình: tắt phần kéo thẻ ra ngoài */
const WAYLAND = app.commandLine.getSwitchValue('ozone-platform') === 'wayland';

// Bản chạy thử cạnh bản đã cài (GL_INSTANCE=tên): thư mục dữ liệu và khoá "chỉ một bản chạy" riêng, giống bản Windows
const instance = /^[A-Za-z0-9_]{1,32}$/.test(process.env.GL_INSTANCE || '') ? `-${process.env.GL_INSTANCE}` : '';
app.setPath('userData', path.join(app.getPath('appData'), `GreenLightOffice${instance}`));
const dataDir = app.getPath('userData');
const autosaveDir = path.join(dataDir, 'AutoSave');

/* ================= Tiện ích ================= */
const from64 = (s) => Buffer.from(String(s || ''), 'base64').toString('utf8');
const isId = (s) => /^[a-z0-9]{1,40}$/.test(s || '');
const inside = (dir, p) => p.startsWith(dir + path.sep);
const safeName = (n) => String(n || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().replace(/^\.+/, '') || 'GreenLight';
let logLine = Promise.resolve();
/** Nhật ký của lõi ONLYOFFICE: ~/.config/GreenLightOffice/engine.log (tự cắt khi quá 1 MB) */
function log(message) {
  const file = path.join(dataDir, 'engine.log');
  logLine = logLine.then(async () => {
    try { if ((await fs.stat(file)).size > 1048576) await fs.rm(file); } catch { /* chưa có tệp */ }
    await fs.appendFile(file, `${new Date().toISOString()} ${message}\n`);
  }).catch(() => {});
}
/** Chữ trong hộp thoại của vỏ theo ngôn ngữ đang chọn trong app */
let lang = 'vi';
const L = (vi, en) => (lang === 'vi' ? vi : en);

function openExternal(url) {
  if (/^https?:\/\//i.test(url)) shell.openExternal(url).catch(() => {});
}

/* ================= Tệp trên máy ================= */
// Chỉ ghi đè thẳng lên tệp mà người dùng đã mở bằng app hoặc đã chọn trong hộp thoại Lưu; đường dẫn khác luôn hỏi lại.
const allowedPaths = new Set();
// Loại tệp app mở và lưu được: giao diện không được tự ghi đè hay mở loại khác (cùng danh sách với desktop/Program.cs)
const DOCUMENT = /\.(docx|docm|dotx|dotm|doc|dot|rtf|odt|ott|txt|log|md|html?|epub|fb2|xlsx|xlsm|xltx|xltm|xlsb|xls|xlt|ods|csv|tsv|tab|pptx|pptm|ppsx|ppsm|potx|potm|ppt|pps|pot|odp|pdf|png|jpe?g|jfif|gif|bmp|webp|svg|ico|tiff?|avif|heic|heif|zip|rar|7z|tar|gz|tgz|bz2|xz)$/i;
const OPEN_EXT = 'docx docm dotx doc dot rtf odt txt log md xlsx xlsm xlsb xls xlt xltx ods csv tsv pptx ppsx potx ppt pps odp pdf png jpg jpeg webp gif bmp svg ico avif zip rar'.split(' ');
const isDocument = (p) => path.isAbsolute(p) && DOCUMENT.test(p) && !inside(here, path.resolve(p));
const isFile = (p) => { try { return statSync(p).isFile(); } catch { return false; } };

/** Ghi qua tệp tạm rồi thay thế, để mất điện giữa chừng không làm hỏng tệp gốc. Giữ quyền của tệp cũ và liên kết tượng trưng. */
async function writeReplace(target, bytes) {
  const real = await fs.realpath(target).catch(() => target);
  const old = await fs.stat(real).catch(() => null);
  const tmp = `${real}.~gl${randomUUID().slice(0, 6)}`;
  try {
    const f = await fs.open(tmp, 'w', old ? old.mode & 0o777 : 0o666);
    try { await f.writeFile(bytes); await f.sync(); } finally { await f.close(); }
    if (old) await fs.chmod(tmp, old.mode & 0o7777).catch(() => {});
    await fs.rename(tmp, real);
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    // Thư mục không cho tạo tệp mới (thư mục chia sẻ, tệp của người khác cho phép ghi): ghi thẳng vào tệp đang có
    if (old && ['EACCES', 'EPERM', 'EROFS'].includes(e.code)) { await fs.writeFile(real, bytes); return; }
    throw e;
  }
}

/* ================= Lõi ONLYOFFICE ================= */
let engine = null;
function startEngine() {
  if (!existsSync(path.join(ooRoot, 'converter', 'x2t'))) return;
  const cacheDir = path.join(dataDir, 'onlyoffice');
  let bundledFonts = path.join(ooRoot, 'fonts');
  try {
    // Thư mục làm việc của lần chạy trước (app bị tắt đột ngột)
    const ready = fs.rm(path.join(cacheDir, 'docs'), { recursive: true, force: true }).catch(() => {});
    // AppImage gắn vào một thư mục tạm mới mỗi lần chạy, còn danh sách phông ghi đường dẫn tuyệt đối: chép phông đi kèm ra chỗ cố định
    if (process.env.APPIMAGE) {
      const keep = path.join(cacheDir, 'bundled-fonts', VERSION);
      if (!existsSync(path.join(keep, '.done'))) {
        rmSync(path.dirname(keep), { recursive: true, force: true });
        cpSync(bundledFonts, keep, { recursive: true });
        writeFileSync(path.join(keep, '.done'), '');
      }
      bundledFonts = keep;
    }
    const fontsRoot = path.join(cacheDir, 'fonts');
    const fontsDir = path.join(fontsRoot, fontStamp(bundledFonts));
    engine = createOnlyoffice({ root: ooRoot, cacheDir, fontsDir, bundledFonts, log });
    ready.then(async () => {
      await engine.getFonts();
      // Bộ phông của lần cài phông trước không còn dùng
      for (const d of await fs.readdir(fontsRoot)) if (path.join(fontsRoot, d) !== fontsDir) await fs.rm(path.join(fontsRoot, d), { recursive: true, force: true });
    }).catch((e) => log(`Không lập được danh sách phông: ${e.message}`));
  } catch (e) { engine = null; log(`Không khởi động được lõi ONLYOFFICE: ${e.message}`); }
}
/** Dấu của các thư mục phông trên máy: cài thêm hay gỡ phông thì dấu đổi và danh sách phông được lập lại */
function fontStamp(bundled) {
  const h = createHash('sha1');
  const walk = (dir, depth) => {
    let list; try { h.update(`${dir}|${statSync(dir).mtimeMs}\n`); list = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    if (depth < 6) for (const e of list) if (e.isDirectory()) walk(path.join(dir, e.name), depth + 1);
  };
  const home = os.homedir();
  for (const d of ['/usr/share/fonts', '/usr/local/share/fonts', path.join(home, '.fonts'), path.join(home, '.local/share/fonts')]) walk(d, 0);
  h.update(`${bundled}|${VERSION}`);
  return `set-${h.digest('hex').slice(0, 12)}`;
}

/* ================= Địa chỉ ảo ================= */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.pfb': 'application/octet-stream', '.bcmap': 'application/octet-stream' };
const CORS = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
const stream = (file) => Readable.toWeb(createReadStream(file));
/** Tệp lớn chờ giao diện tải: mã -> đường dẫn, dùng một lần */
const fileTokens = new Map();

async function serve(req) {
  const url = new URL(req.url);
  try {
    if (url.origin === APP_ORIGIN) {
      const file = path.join(webDir, path.normalize(decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)));
      if (!inside(webDir, file) || !isFile(file)) return new Response('Not Found', { status: 404 });
      return new Response(stream(file), { headers: { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' } });
    }
    if (url.origin === FILE_ORIGIN) {
      const token = decodeURIComponent(url.pathname.slice(1));
      if (token.startsWith('tab/')) return await tabs.serve(token.slice(4), req);
      const file = fileTokens.get(token);
      fileTokens.delete(token);
      if (!file || !isFile(file)) return new Response(null, { status: 404, headers: CORS });
      return new Response(stream(file), { headers: { 'Content-Type': 'application/octet-stream', ...CORS } });
    }
    if (url.origin === OO_ORIGIN && engine) {
      const body = req.body ? Buffer.from(await req.arrayBuffer()) : Buffer.alloc(0);
      const r = await engine.answer({ url: url.pathname + url.search, method: req.method, headers: Object.fromEntries(req.headers), body });
      if (!r) return new Response(null, { status: 404, headers: CORS });
      return new Response(r.stream ? stream(r.stream) : r.body?.length ? r.body : null, { status: r.status, headers: r.headers });
    }
    if (/(^|\.)greenlight\.app$/.test(url.hostname)) return new Response(null, { status: 404, headers: CORS });
  } catch (e) {
    log(`Lỗi khi trả lời ${url.origin}${url.pathname}: ${e.message}`);
    return new Response(null, { status: 500, headers: CORS });
  }
  return net.fetch(req, { bypassCustomProtocolHandlers: true });
}

/* ================= Cửa sổ ================= */
const wins = [];      // cửa sổ vừa dùng gần nhất nằm cuối
const byContents = new Map();

class Win {
  appReady = false; closing = false; checking = false;
  pending = []; docPaths = new Set(); dirty = 0;

  /** files: tệp mở khi khởi động. born: thẻ được kéo từ cửa sổ khác sang. bounds: vị trí và cỡ (không có: phóng to) */
  constructor(files = [], born = null, bounds = null) {
    this.pending = files; this.born = born;
    const area = screen.getPrimaryDisplay().workAreaSize;
    this.bw = new BrowserWindow({
      ...(bounds ?? { width: Math.min(1280, area.width), height: Math.min(800, area.height) }),
      minWidth: 480, minHeight: 320, frame: false, show: false, title: 'GreenLight Office', backgroundColor: '#ffffff', icon: path.join(here, 'icon.png'),
      webPreferences: { preload: path.join(here, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false },
    });
    this.wc = this.bw.webContents;
    this.startMax = !bounds;
    // Cỡ khi không phóng to. Không dùng getNormalBounds(): cửa sổ phóng to ngay từ đầu thì trên X11 nó trả về luôn cỡ phóng to
    this.normal = this.bw.getBounds();
    const keep = () => { if (this.alive && !this.startMax && this.bw.isNormal()) this.normal = this.bw.getBounds(); };
    this.bw.on('resize', keep); this.bw.on('move', keep);
    wins.push(this); byContents.set(this.wc.id, this);
    const { bw, wc } = this;
    bw.once('ready-to-show', () => { if (this.startMax) bw.maximize(); bw.show(); });
    bw.on('focus', () => { wins.splice(wins.indexOf(this), 1); wins.push(this); });
    for (const e of ['maximize', 'unmaximize']) bw.on(e, () => { this.startMax = false; this.post({ type: 'win-state', maximized: bw.isMaximized() }); });
    bw.on('close', (e) => { if (!this.closing && this.appReady && !wc.isCrashed()) { e.preventDefault(); void this.askClose(); } });
    const id = wc.id;
    bw.on('closed', () => { wins.splice(wins.indexOf(this), 1); byContents.delete(id); tabs.closed(this); });
    wc.on('dom-ready', () => { wc.insertCSS(readFileSync(path.join(here, 'shell.css'), 'utf8')).catch(() => {}); });
    wc.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });
    wc.on('will-navigate', (e, url) => { if (new URL(url).origin !== APP_ORIGIN) { e.preventDefault(); openExternal(url); } });
    // Trang xin giữ lại (còn tệp chưa lưu) khi nạp lại, ví dụ lúc đổi ngôn ngữ
    wc.on('will-prevent-unload', (e) => {
      const r = this.closing ? 0 : dialog.showMessageBoxSync(bw, { type: 'question', message: L('Còn thay đổi chưa lưu. Vẫn tiếp tục?', 'There are unsaved changes. Continue anyway?'),
        buttons: [L('Tiếp tục', 'Continue'), L('Ở lại', 'Stay')], defaultId: 1, cancelId: 1 });
      if (r === 0) e.preventDefault();
    });
    wc.on('context-menu', (_e, p) => this.contextMenu(p));
    wc.on('render-process-gone', (_e, d) => log(`Trang của cửa sổ dừng đột ngột: ${d.reason}`));
    wc.loadURL(born ? `${HOME}#gl-take=${born.ref}&n=${encodeURIComponent(born.name)}` : HOME).catch((e) => log(`Không nạp được giao diện: ${e.message}`));
  }

  get alive() { return !this.bw.isDestroyed(); }
  post(msg) { if (this.alive) this.wc.send('gl-post', JSON.stringify(msg)); }
  error(text) { if (this.alive) dialog.showMessageBox(this.bw, { type: 'error', message: text, title: 'GreenLight Office' }).catch(() => {}); }
  js(code) { return this.wc.executeJavaScript(code); }

  /** Để tài liệu đang mở hỏi Lưu / Không lưu / Hủy trước khi đóng */
  async askClose() {
    if (this.checking) return;
    this.checking = true;
    try { if (await this.js('window.greenLightCheckClose?.() === true')) return; } catch { /* trang đã đóng */ } finally { this.checking = false; }
    this.close();
  }
  close() { this.closing = true; if (this.alive) this.bw.destroy(); }
  bringUp() {
    if (this.bw.isMinimized()) this.bw.restore();
    this.bw.show(); this.bw.focus(); this.bw.moveTop();
  }

  contextMenu(p) {
    const t = [], sel = p.selectionText.trim(), f = p.editFlags;
    if (p.linkURL && /^https?:/i.test(p.linkURL)) t.push({ label: L('Mở liên kết', 'Open Link'), click: () => openExternal(p.linkURL) }, { label: L('Chép địa chỉ liên kết', 'Copy Link Address'), click: () => clipboard.writeText(p.linkURL) }, { type: 'separator' });
    if (p.isEditable) t.push({ role: 'undo', label: L('Hoàn tác', 'Undo'), enabled: f.canUndo }, { role: 'redo', label: L('Làm lại', 'Redo'), enabled: f.canRedo }, { type: 'separator' },
      { role: 'cut', label: L('Cắt', 'Cut'), enabled: f.canCut }, { role: 'copy', label: L('Sao chép', 'Copy'), enabled: f.canCopy }, { role: 'paste', label: L('Dán', 'Paste'), enabled: f.canPaste },
      { role: 'pasteAndMatchStyle', label: L('Dán chữ thuần', 'Paste as Plain Text'), enabled: f.canPaste });
    else if (sel) t.push({ role: 'copy', label: L('Sao chép', 'Copy') });
    if (p.mediaType === 'image') t.push({ label: L('Sao chép ảnh', 'Copy Image'), click: () => this.wc.copyImageAt(p.x, p.y) });
    if (t.length) t.push({ type: 'separator' });
    t.push({ role: 'selectAll', label: L('Chọn tất cả', 'Select All') }, { label: L('In…', 'Print…'), click: () => this.post({ type: 'print-request' }) });
    Menu.buildFromTemplate(t).popup({ window: this.bw });
  }

  /** Gửi các tệp chờ mở sang giao diện (mở thành thẻ) */
  flushFiles() {
    if (!this.appReady) return;
    for (const file of this.pending.splice(0)) {
      // Tệp đang mở sẵn ở cửa sổ khác thì chuyển sang cửa sổ đó, để một tệp không bị sửa ở hai nơi rồi lưu đè lẫn nhau
      const other = wins.find((w) => w !== this && w.appReady && w.docPaths.has(file));
      if (other) { other.pending.push(file); other.bringUp(); other.flushFiles(); continue; }
      const name = path.basename(file);
      let size; try { size = statSync(file).size; } catch (e) { this.error(`${L('Không mở được tệp', 'Cannot open the file')}:\n${file}\n\n${e.message}`); continue; }
      allowedPaths.add(file);
      if (size > 300 * 1048576) { this.error(`${L('Tệp quá lớn để mở', 'The file is too large to open')}: ${name}`); continue; }
      const token = randomUUID().replaceAll('-', '');
      fileTokens.set(token, file);
      this.post({ type: 'open-file-ref', name, path: file, token, url: `${FILE_ORIGIN}/${token}` });
    }
  }
}

/* ================= Lệnh từ giao diện ================= */
async function askSavePath(w, cur, name) {
  name = safeName(name);
  const ext = path.extname(name);
  const dir = cur && existsSync(path.dirname(cur)) ? path.dirname(cur) : lastDir;
  const r = await dialog.showSaveDialog(w.bw, {
    title: L('Lưu', 'Save'), defaultPath: path.join(dir, name), properties: ['showOverwriteConfirmation', 'createDirectory'],
    filters: [...(ext.length > 1 ? [{ name: `${ext.slice(1).toUpperCase()} (*${ext})`, extensions: [ext.slice(1)] }] : []), { name: L('Tất cả tệp', 'All files'), extensions: ['*'] }],
  });
  if (r.canceled || !r.filePath) return null;
  let to = r.filePath;
  if (ext && !path.extname(to)) {
    to += ext;
    // Đuôi do app thêm nên hộp thoại chưa hỏi ghi đè cho đúng tên này
    if (existsSync(to) && (await dialog.showMessageBox(w.bw, { type: 'warning', message: L(`"${path.basename(to)}" đã có. Ghi đè?`, `"${path.basename(to)}" already exists. Replace it?`),
      buttons: [L('Ghi đè', 'Replace'), L('Hủy', 'Cancel')], defaultId: 1, cancelId: 1 })).response !== 0) return null;
  }
  lastDir = path.dirname(to);
  allowedPaths.add(to);
  return to;
}
let lastDir = os.homedir();

const autosaveFiles = async (key) => (await fs.readdir(autosaveDir).catch(() => [])).filter((f) => f.startsWith(`${key}~`));
/** Trả lời disk-reply; lỗi thành { error } */
const diskReply = async (w, id, work) => {
  if (!isId(id)) return;
  let r; try { r = await work(); } catch (e) { r = { error: e.message }; }
  w.post({ type: 'disk-reply', id, ...r });
};
const printerReply = async (w, id, work) => {
  let error; try { await work(); } catch (e) { error = e.message; }
  w.post({ type: 'printer-done', id, ...(error ? { error } : {}) });
};
/** Chụp các trang in giao diện đã dựng sẵn thành PDF. Khổ trang tính bằng inch. */
const pagePdf = (w, m) => w.wc.printToPDF({ printBackground: true, margins: { top: 0, bottom: 0, left: 0, right: 0 }, ...(m.width > 1 && m.height > 1 ? { pageSize: { width: m.width, height: m.height } } : {}) });
let printing = false;

const commands = {
  'app-ready'(w) {
    const reloaded = w.appReady;
    w.appReady = true;
    w.post({ type: 'win-state', maximized: w.bw.isMaximized() || (w.startMax && !w.bw.isVisible()) });
    tabs.ready(w, reloaded);
    w.flushFiles();
  },
  // win-drag, win-resize-top: hệ thống tự lo (shell.css, viền cửa sổ)
  'win-minimize': (w) => w.bw.minimize(),
  'win-maximize': (w) => (w.bw.isMaximized() ? w.bw.unmaximize() : w.bw.maximize()),
  'win-close': (w) => w.bw.close(),
  'win-close-now': (w) => w.close(),
  'sys-info': async (w, m) => { w.post({ type: 'sys-info', id: String(m.id), data: await readSysInfo().catch((e) => ({ error: e.message })) }); },

  'disk-save': (w, m) => diskReply(w, m.id, async () => {
    let to = from64(m.path64);
    if (m.dialog === '1' || !allowedPaths.has(to) || !isDocument(to)) to = await askSavePath(w, to, from64(m.name64));
    if (!to) return { canceled: true };
    await writeReplace(to, Buffer.from(m.data || '', 'base64'));
    return { path: to, name: path.basename(to) };
  }),
  'disk-pick': (w, m) => diskReply(w, m.id, async () => {
    const to = await askSavePath(w, from64(m.path64), from64(m.name64));
    return to ? { path: to, name: path.basename(to) } : { canceled: true };
  }),
  async 'disk-open-dialog'(w) {
    const r = await dialog.showOpenDialog(w.bw, { title: L('Mở', 'Open'), defaultPath: lastDir, properties: ['openFile', 'multiSelections'],
      filters: [{ name: L('Tệp hỗ trợ', 'Supported files'), extensions: [...OPEN_EXT, ...OPEN_EXT.map((e) => e.toUpperCase())] }, { name: L('Tất cả tệp', 'All files'), extensions: ['*'] }] });
    if (r.canceled || !r.filePaths.length) return;
    lastDir = path.dirname(r.filePaths[0]);
    w.pending.push(...r.filePaths);
    w.flushFiles();
  },
  'disk-open-path': (w, m) => diskReply(w, m.id, async () => {
    const file = from64(m.path64), ok = isDocument(file) && isFile(file);
    if (ok) { w.pending.push(path.resolve(file)); w.flushFiles(); }
    return { ok };
  }),

  // Bản tự động lưu: ~/.config/GreenLightOffice/AutoSave/<khóa>~<tên tệp>. Mỗi tài liệu đang mở giữ một bản.
  'autosave-write': (w, m) => isId(m.key) && diskReply(w, m.id, async () => {
    tabs.liveKeys.set(m.key, w);
    await fs.mkdir(autosaveDir, { recursive: true, mode: 0o700 });
    const target = `${m.key}~${safeName(from64(m.name64))}`;
    await writeReplace(path.join(autosaveDir, target), Buffer.from(m.data || '', 'base64'));
    for (const old of await autosaveFiles(m.key)) if (old !== target) await fs.rm(path.join(autosaveDir, old), { force: true });
    return {};
  }),
  async 'autosave-clear'(_w, m) {
    if (!isId(m.key)) return;
    tabs.liveKeys.delete(m.key);
    for (const f of await autosaveFiles(m.key)) await fs.rm(path.join(autosaveDir, f), { force: true });
  },
  'autosave-list': (w, m) => diskReply(w, m.id, async () => {
    const files = [];
    for (const file of await fs.readdir(autosaveDir).catch(() => [])) {
      const p = path.join(autosaveDir, file), cut = file.indexOf('~'), st = await fs.stat(p).catch(() => null);
      if (!st) continue;
      if (cut < 1 || file.includes('.~gl') || st.mtimeMs < Date.now() - 30 * 86400e3) { await fs.rm(p, { force: true }).catch(() => {}); continue; }
      if (tabs.offerLeftover(file)) files.push({ file, name: file.slice(cut + 1), size: st.size, time: Math.round(st.mtimeMs) });
    }
    return { files };
  }),
  'autosave-read': (w, m) => diskReply(w, m.id, async () => {
    const file = from64(m.name64);
    if (!file || file !== path.basename(file) || file === '..') throw new Error('Tên tệp không hợp lệ');
    return { data: (await fs.readFile(path.join(autosaveDir, file))).toString('base64') };
  }),
  async 'autosave-folder'() { await fs.mkdir(autosaveDir, { recursive: true, mode: 0o700 }); await shell.openPath(autosaveDir); },

  // Chưa tự cài bản mới trên Linux: mở trang tải về
  'install-update'(w) { openExternal(`${SERVER}/#download`); w.post({ type: 'update-error', message: L('Hãy tải bản mới ở trang vừa mở rồi cài đè lên.', 'Download the new version from the page that just opened, then install it.') }); },

  async 'print-pdf'(w, m) {
    try { w.post({ type: 'pdf-result', id: m.id, data: (await pagePdf(w, m)).toString('base64') }); }
    catch (e) { w.post({ type: 'pdf-result', id: m.id, error: e.message }); }
  },
  async 'printers-list'(w, m) {
    try { w.post({ type: 'printers-result', id: m.id, printers: await listPrinters() }); }
    catch (e) { w.post({ type: 'printers-result', id: m.id, error: e.message }); }
  },
  'printer-default': (w, m) => printerReply(w, m.id, () => setDefault(from64(m.name64))),
  'printer-find': (w, m) => printerReply(w, m.id, openPrinterSettings),
  'printer-props': (w, m) => printerReply(w, m.id, openPrinterSettings),
  'print-pages': (w, m) => printerReply(w, m.id, async () => printPdf(await pagePdf(w, m), {
    printer: from64(m.name64), title: w.bw.getTitle(), copies: m.copies, sides: m.duplex, collate: m.collate !== 'no', perSheet: m.perSheet, size: [m.width * 25.4, m.height * 25.4] })),
  async 'direct-pdf-v1'(w, m) {
    let state = 'sent', reason;
    if (printing) { state = 'error'; reason = 'busy'; }
    else {
      printing = true;
      try { await printPdf(Buffer.from(m.data || '', 'base64'), { printer: from64(m.name64), title: from64(m.doc64), copies: m.copies, sides: m.duplex, collate: m.collate !== 'no', pages: m.pages }); }
      catch (e) { state = 'error'; reason = e.message; }
      finally { printing = false; }
    }
    w.post({ type: 'direct-pdf-done', id: m.id, state, ...(reason ? { reason } : {}) });
  },

  // Kết nối Gemini: chỉ trả về khóa API Gemini nếu bộ nhớ tạm đang chứa đúng một khóa như vậy
  'clip-read'(w, m) {
    const text = clipboard.readText().trim();
    w.post({ type: 'clip-reply', id: m.id, key: text.length <= 200 && /^(AIza[\w-]{30,60}|AQ\.[\w-]{30,120})$/.test(text) ? text : '' });
  },
  async 'share-file'(w, m) {
    let how = 'folder', error;
    try {
      const root = path.join(os.tmpdir(), `GreenLightShare-${os.userInfo().uid}`);
      await fs.mkdir(root, { recursive: true, mode: 0o700 });
      for (const d of await fs.readdir(root)) { const p = path.join(root, d); if ((await fs.stat(p)).mtimeMs < Date.now() - 86400e3) await fs.rm(p, { recursive: true, force: true }); }
      const dir = await fs.mkdtemp(path.join(root, 's-'));
      const file = path.join(dir, safeName(m.name));
      await fs.writeFile(file, Buffer.from(m.data || '', 'base64'));
      // Chép tệp vào bộ nhớ tạm để dán (Ctrl+V) vào khung chat
      clipboard.writeBuffer('text/uri-list', Buffer.from(`${new URL(`file://${encodeURI(file).replace(/[?#]/g, encodeURIComponent)}`).href}\r\n`));
      const web = { zalo: 'https://chat.zalo.me/', telegram: 'https://web.telegram.org/', whatsapp: 'https://web.whatsapp.com/', messenger: 'https://www.messenger.com/' }[m.app];
      if (web) { openExternal(web); how = 'app'; } else shell.showItemInFolder(file);
    } catch (e) { error = e.message; }
    w.post({ type: 'share-result', id: m.id, how, ...(error ? { error } : {}) });
  },

  'sign-list-certs': (w, m) => w.post({ type: 'sign-certs', id: m.id, error: 'NO_SHELL' }),
  'sign-data': (w, m) => w.post({ type: 'sign-result', id: m.id, error: 'NO_SHELL' }),
  async 'sign-verify'(w, m) {
    try { w.post({ type: 'sign-verified', id: m.id, ...await verifySignature(Buffer.from(m.data || '', 'base64'), Buffer.from(m.cms || '', 'base64')) }); }
    catch (e) { w.post({ type: 'sign-verified', id: m.id, error: e.message }); }
  },
};

const tabs = createTabs({ wins, Win, commands, from64, isId, log, FILE_ORIGIN, CORS, here });

/** Cửa sổ gửi tin này, chỉ khi tin tới từ chính giao diện của app (khung chính, đúng nguồn) */
const senderWin = (e) => (e.senderFrame && e.senderFrame === e.sender.mainFrame && e.senderFrame.origin === APP_ORIGIN ? byContents.get(e.sender.id) : null);
ipcMain.on('gl-init', (e) => {
  const w = senderWin(e);
  e.returnValue = w ? {
    __GL_SERVER__: SERVER, __GL_DESKTOP__: VERSION, __GL_OS__: 'linux', __GL_CUSTOM_FRAME__: true, __GL_DISK__: 2, __GL_CLIP__: 1, __GL_DIRECT_PDF__: 1,
    __GL_RAM_GB__: memoryGb(), __GL_MAXIMIZED__: w.bw.isVisible() ? w.bw.isMaximized() : w.startMax, ...(WAYLAND ? {} : { __GL_WINDOWS__: 1 }),
    ...(engine ? { __GL_ONLYOFFICE__: `${OO_ORIGIN}/onlyoffice/` } : {}),
  } : null;
});
ipcMain.on('gl-msg', (e, text) => {
  const w = senderWin(e);
  if (!w) return;
  let m; try { m = JSON.parse(text); } catch { return; }
  if (!m || !Object.hasOwn(commands, m.type)) return;
  Promise.resolve().then(() => commands[m.type](w, m)).catch((err) => log(`Lỗi lệnh ${m.type}: ${err.message}`));
});
// window.prompt: trang chờ (sendSync) tới khi hộp nhập đóng
ipcMain.on('gl-prompt', (e, text, value) => {
  const w = senderWin(e);
  if (!w) { e.returnValue = null; return; }
  const d = new BrowserWindow({ parent: w.bw, modal: true, width: 440, height: 170, useContentSize: true, resizable: false, minimizable: false, maximizable: false, title: 'GreenLight Office', show: false,
    webPreferences: { sandbox: true, contextIsolation: true, preload: path.join(here, 'prompt-preload.cjs') } });
  let answer = null;
  const done = (ev, v) => { if (ev.sender === d.webContents) { answer = typeof v === 'string' ? v : null; d.close(); } };
  ipcMain.on('gl-prompt-done', done);
  d.webContents.ipc.on('gl-prompt-init', (ev) => { ev.returnValue = { text, value, ok: 'OK', cancel: L('Hủy', 'Cancel') }; });
  d.once('ready-to-show', () => d.show());
  d.on('closed', () => { ipcMain.off('gl-prompt-done', done); e.returnValue = answer; });
  d.loadFile(path.join(here, 'prompt.html'));
});

/* ================= Khởi động ================= */
/** Tệp trong dòng lệnh (bấm đúp trong trình quản lý tệp). Nhận cả đường dẫn thường lẫn địa chỉ file://. */
function filesIn(argv, cwd) {
  return argv.slice(1).filter((a) => a && !a.startsWith('-')).map((a) => { try { return /^file:\/\//i.test(a) ? fileURLToPath(a) : path.resolve(cwd, a); } catch { return ''; } }).filter((p) => p && isFile(p));
}

if (!app.requestSingleInstanceLock({ files: filesIn(process.argv, process.cwd()) })) app.exit(0);
else {
  app.on('second-instance', (_e, _argv, _cwd, extra) => {
    const w = wins.at(-1);
    const files = Array.isArray(extra?.files) ? extra.files.filter((f) => typeof f === 'string' && isFile(f)) : [];
    if (!w) return;
    w.pending.push(...files);
    w.bringUp(); w.flushFiles();
  });
  app.on('window-all-closed', () => app.quit());
  // Mọi trang chỉ là của app; không trang nào được gắn thêm webview hay xin quyền thiết bị
  app.on('web-contents-created', (_e, wc) => wc.on('will-attach-webview', (ev) => ev.preventDefault()));
  Menu.setApplicationMenu(null);
  app.whenReady().then(() => {
    const ses = session.defaultSession;
    ses.setUserAgent(`${ses.getUserAgent().replace(/ (Electron|GreenLight-?Office)\/\S+/gi, '')} GreenLightOffice/${VERSION}`);
    const allowed = new Set(['clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'pointerLock']);
    ses.setPermissionRequestHandler((_wc, perm, cb) => cb(allowed.has(perm)));
    ses.setPermissionCheckHandler((_wc, perm) => allowed.has(perm));
    ses.protocol.handle('http', serve);
    // Trang web phát /site/linux.json như tệp tĩnh, không kèm CORS: cho giao diện của app đọc đúng tệp này
    ses.webRequest.onHeadersReceived({ urls: ['https://*/site/linux.json'] }, (d, cb) => cb({ responseHeaders: { ...d.responseHeaders, 'Access-Control-Allow-Origin': [APP_ORIGIN] } }));
    startEngine();
    const first = new Win(filesIn(process.argv, process.cwd()));
    first.wc.once('did-finish-load', async () => {
      // Cấu hình phông riêng của app chỉ dành cho app: không để trình duyệt, trình quản lý tệp mở từ app dùng theo
      delete process.env.FONTCONFIG_FILE;
      lang = await first.js("localStorage.getItem('gl.lang')").catch(() => null) === 'en' ? 'en' : 'vi'; // chưa chọn: tiếng Việt, như app/src/lang.ts
    });
  });
  // Đổi ngôn ngữ trong app là nạp lại trang: đọc lại lựa chọn
  app.on('web-contents-created', (_e, wc) => wc.on('did-finish-load', () => {
    if (wc.getURL().startsWith(APP_ORIGIN)) wc.executeJavaScript("localStorage.getItem('gl.lang')").then((v) => { lang = v === 'en' ? 'en' : 'vi'; }, () => {});
  }));
}
