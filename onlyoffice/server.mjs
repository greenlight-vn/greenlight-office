// Máy chủ ONLYOFFICE "trên máy" cho môi trường phát triển và kiểm thử (Node).
// Vỏ Windows (desktop/OnlyOffice.cs) làm đúng các việc này bằng C#, cùng các đường dẫn bên dưới /onlyoffice/.
//
//   GET  gl/info                    -> { ok, version, build }
//   POST gl/open?name=a.docx        -> x2t: tệp -> Editor.bin + media/, trả { id }
//   POST gl/convert?name=a.xls&to=xlsx -> x2t đổi tệp ngay trên máy (docx | xlsx | pptx | pdf), trả nội dung tệp
//   GET  gl/doc/<id>/files          -> { "Editor.bin": url, "media/image1.png": url, ... }
//   GET  gl/doc/<id>/<đường dẫn>    -> tệp trong thư mục làm việc của tài liệu
//   POST gl/close/<id>              -> xoá thư mục làm việc
//   POST gl/imgurls/<id>            -> lưu ảnh dán vào (data: URL hoặc http) vào media/
//   POST upload/<id>/...            -> ảnh chèn từ máy (trình soạn tự gửi)
//   POST downloadas/<id>?cmd=<json> -> trình soạn gửi nội dung tài liệu (Tải về, Lưu, In): x2t đổi sang .docx/.pdf/...
//   GET  gl/dl/<id>/<khoá>/<tên>    -> tệp kết quả của downloadas
//   GET  fonts/<tên>                -> tệp phông của máy (danh sách do x2t -create-allfonts lập)
//   GET  sdkjs/common/AllFonts.js   -> danh sách phông dạng web
//   GET  <còn lại>                  -> tệp tĩnh trong <root>/editors (web-apps, sdkjs, gl)
//
// Vỏ Linux (linux/main.mjs) dùng thẳng tệp này qua answer(), không mở cổng mạng nào.
//
// App GreenLight có thể nằm ở nguồn (origin) khác với trình soạn, nên mọi trả lời đều kèm
// Access-Control-Allow-Origin: * và app chỉ gửi yêu cầu "đơn giản" (POST không kèm tiêu đề riêng).
import { createReadStream, existsSync, promises as fs, readFileSync, statSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import os from 'node:os';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.wasm': 'application/wasm', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.otf': 'font/otf', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.bin': 'application/octet-stream',
  '.emf': 'image/emf', '.wmf': 'image/wmf', '.bmp': 'image/bmp', '.tif': 'image/tiff', '.tiff': 'image/tiff',
};
// Mã định dạng của x2t (AVS_OFFICESTUDIO_FILE_*)
export const FORMATS = { pptx: 129, xlsx: 257, docx: 65, doc: 66, odt: 67, rtf: 68, txt: 69, html: 70, docm: 75, dotx: 76, pdf: 513, pdfa: 2057, bin: 8193 };
const BASE = '/onlyoffice/';
const STATIC_CACHE = 'public, max-age=31536000, immutable';
const FONT_KEY = [0xA0, 0x66, 0xD6, 0x20, 0x14, 0x96, 0x47, 0xFA, 0x95, 0x69, 0xB8, 0x50, 0xB0, 0x41, 0x49, 0x48];

const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * fontsDir: nơi giữ danh sách phông đã lập (mặc định <cacheDir>/fonts). bundledFonts: thư mục phông đi kèm app
 * (mặc định <root>/fonts); đổi khi <root> nằm ở chỗ mỗi lần chạy một khác (AppImage), vì danh sách phông ghi đường dẫn tuyệt đối.
 */
export function createOnlyoffice({ root, cacheDir = path.join(os.tmpdir(), 'gl-onlyoffice'), fontsDir = path.join(cacheDir, 'fonts'), bundledFonts = path.join(root, 'fonts'), glDir, log = () => {} }) {
  const editors = path.join(root, 'editors');
  // Khi phát triển: lấy gl/shim.js thẳng từ mã nguồn để sửa xong là thấy ngay
  glDir ??= path.join(editors, 'gl');
  const converterDir = path.join(root, 'converter');
  const x2t = path.join(converterDir, process.platform === 'win32' ? 'x2t.exe' : 'x2t');
  const docsDir = path.join(cacheDir, 'docs');
  // Phông đi kèm app (onlyoffice/fonts.json -> <root>/fonts) + thư mục thêm khi thử (GL_OO_FONTS, cách nhau bằng dấu :)
  const extraFontDirs = [bundledFonts, ...(process.env.GL_OO_FONTS || '').split(path.delimiter)].filter((d) => d && existsSync(d));
  const version = (() => {
    try { return JSON.parse(readFileSync(path.join(root, 'version.json'), 'utf8')); } catch { return {}; }
  })();
  let fontsPromise = null;
  // Số tệp tĩnh của trình soạn đã trả (gl/info báo lại): để đo xem trình duyệt có dùng lại bản đã lưu đệm không
  let staticServed = 0;

  function runX2t(args, cwd = converterDir) {
    return new Promise((resolve, reject) => {
      // Linux: x2t dừng hẳn (không mở được .rtf) khi biến LANG trỏ tới ngôn ngữ chưa cài trên máy, nên luôn chạy nó với ngôn ngữ C
      const env = process.platform === 'win32' ? process.env : { ...process.env, LC_ALL: 'C' };
      execFile(x2t, args, { cwd, env, timeout: 180_000, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
        if (err) reject(new Error(`x2t ${args[0]}: ${err.message}\n${stderr || stdout || ''}`.trim()));
        else resolve(stdout);
      });
    });
  }

  // Giống SafeOptions trong desktop/OnlyOffice.cs: x2t không được kết nối mạng, phần XML sau giải nén có mức trần
  const NO_NETWORK = '<options><allowNetworkRequest>false</allowNetworkRequest></options>\n';
  const SAFE_OPTIONS = `<m_oInputLimits><m_oInputLimit type="docx;dotx;docm;dotm"><m_oZip uncompressed="314572800" template="*.xml"/></m_oInputLimit><m_oInputLimit type="xlsx;xltx;xlsm;xltm"><m_oZip uncompressed="838860800" template="*.xml"/></m_oInputLimit><m_oInputLimit type="pptx;ppsx;potx;pptm;ppsm;potm"><m_oZip uncompressed="314572800" template="*.xml"/></m_oInputLimit></m_oInputLimits>
`;

  /** Mỗi lần đổi dùng một thư mục tạm riêng rồi xoá: x2t để lại docx_unpacked/... trong thư mục tạm,
   *  dùng lại sẽ làm tệp kết quả lẫn phần thừa của lần đổi trước. */
  async function convert({ from, to, format, tmp, extra = '', net = false }) {
    const work = path.join(tmp, `c-${randomUUID()}`);
    await fs.mkdir(work, { recursive: true });
    const fonts = await getFonts();
    const params = path.join(work, 'params.xml');
    await fs.writeFile(params, `<?xml version="1.0" encoding="utf-8"?>
<TaskQueueDataConvert xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">
<m_sFileFrom>${xmlEsc(from)}</m_sFileFrom>
<m_sFileTo>${xmlEsc(to)}</m_sFileTo>
<m_nFormatTo>${format}</m_nFormatTo>
<m_bIsNoBase64>true</m_bIsNoBase64>
<m_sAllFontsPath>${xmlEsc(fonts.nativeAllFonts)}</m_sAllFontsPath>
<m_sFontDir>${xmlEsc(fontsDir)}</m_sFontDir>
<m_sTempDir>${xmlEsc(work)}</m_sTempDir>
${net ? '' : NO_NETWORK}${SAFE_OPTIONS}${extra}</TaskQueueDataConvert>`);
    try { await runX2t([params]); } finally { await fs.rm(work, { recursive: true, force: true }); }
    if (!existsSync(to)) throw new Error('x2t không tạo được tệp kết quả');
  }

  /** Danh sách phông của máy: x2t -create-allfonts lập AllFonts.js (đường dẫn tuyệt đối) cho x2t,
   *  rồi đổi thành bản web (tên tệp) cho trình soạn; /onlyoffice/fonts/<tên> trả đúng tệp phông. */
  function getFonts() {
    fontsPromise ??= (async () => {
      const nativeAllFonts = path.join(fontsDir, 'AllFonts.js');
      if (!existsSync(nativeAllFonts) || !existsSync(path.join(fontsDir, 'font_selection.bin'))) {
        await fs.mkdir(fontsDir, { recursive: true });
        log('ONLYOFFICE: đang lập danh sách phông...');
        await runX2t(['-create-allfonts', fontsDir, ...extraFontDirs]);
      }
      const js = await fs.readFile(nativeAllFonts, 'utf8');
      const m = /(window\["__fonts_files"\]\s*=\s*)(\[[\s\S]*?\]);/.exec(js);
      if (!m) throw new Error('AllFonts.js không đúng định dạng');
      const files = JSON.parse(m[2]);
      const byName = new Map();
      const names = files.map((p) => {
        const base = path.basename(p.replace(/\\/g, '/'));
        let name = base, i = 1;
        while (byName.has(name)) name = `${i++}_${base}`;
        byName.set(name, p);
        return name;
      });
      const web = js.slice(0, m.index) + m[1] + JSON.stringify(names, null, 0).replace(/","/g, '",\n"') + ';' + js.slice(m.index + m[0].length);
      return { nativeAllFonts, web: web.replace(/^\uFEFF/, ''), byName };
    })();
    fontsPromise.catch(() => { fontsPromise = null; });
    return fontsPromise;
  }

  function docPath(id, ...rest) {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) throw httpError(400, 'bad id');
    const p = path.resolve(docsDir, id, ...rest);
    if (!p.startsWith(path.resolve(docsDir, id))) throw httpError(400, 'bad path');
    return p;
  }

  async function listFiles(id) {
    const out = docPath(id, 'out');
    const res = {};
    const walk = async (dir, rel) => {
      for (const e of await fs.readdir(dir, { withFileTypes: true })) {
        const r = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) await walk(path.join(dir, e.name), r);
        // Phần nội dung do trình soạn gửi để xuất tệp (dl-*.bin) không thuộc tài liệu
        else if (!r.startsWith('dl-')) res[r] = `${BASE}gl/doc/${id}/${r.split('/').map(encodeURIComponent).join('/')}`;
      }
    };
    await walk(out, '');
    return res;
  }

  async function saveMedia(id, buf, ext) {
    const mediaDir = docPath(id, 'out', 'media');
    await fs.mkdir(mediaDir, { recursive: true });
    const name = `gl${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}.${ext}`;
    await fs.writeFile(path.join(mediaDir, name), buf);
    return { path: `media/${name}`, url: `${BASE}gl/doc/${id}/media/${name}` };
  }

  const handlers = [
    ['GET', /^gl\/info$/, async () => json({ ok: true, version: version.version || null, build: version.build || null, served: staticServed })],
    ['POST', /^gl\/open$/, async (req, url) => {
      const name = url.searchParams.get('name') || 'document.docx';
      const ext = (path.extname(name).slice(1).toLowerCase() || 'docx').replace(/[^a-z0-9]/g, '');
      const id = randomUUID().replace(/-/g, '');
      const dir = docPath(id);
      await fs.mkdir(path.join(dir, 'out'), { recursive: true });
      const input = path.join(dir, `input.${ext}`);
      await fs.writeFile(input, await readBody(req));
      const t0 = Date.now();
      await convert({ from: input, to: path.join(dir, 'out', 'Editor.bin'), format: FORMATS.bin, tmp: path.join(dir, 'tmp'), net: url.searchParams.get('net') === '1' });
      log(`ONLYOFFICE: mở ${name} (${Date.now() - t0} ms)`);
      return json({ id });
    }],
    ['POST', /^gl\/convert$/, async (req, url) => {
      const name = url.searchParams.get('name') || '', to = (url.searchParams.get('to') || '').toLowerCase();
      if (!['docx', 'xlsx', 'pptx', 'pdf'].includes(to)) throw httpError(400, 'bad format');
      const ext = path.extname(name).slice(1).toLowerCase().replace(/[^a-z0-9]/g, '');
      if (!ext) throw httpError(400, 'bad name');
      const dir = docPath('cv' + randomUUID().replace(/-/g, ''));
      await fs.mkdir(dir, { recursive: true });
      try {
        const input = path.join(dir, `input.${ext}`), output = path.join(dir, `output.${to}`);
        await fs.writeFile(input, await readBody(req));
        const t0 = Date.now();
        // Bảng tính sang PDF để xem, in: viết số kiểu Việt Nam (1.234,5) như trên màn hình, không thì x2t dùng kiểu Mỹ
        const extra = to === 'pdf' && /^(xls[xm]?|ods)$/.test(ext) ? '<m_nLcid>1066</m_nLcid>\n' : '';
        await convert({ from: input, to: output, format: FORMATS[to], tmp: path.join(dir, 'tmp'), extra });
        log(`ONLYOFFICE: đổi ${name} -> ${to} (${Date.now() - t0} ms)`);
        return { status: 200, headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' }, body: await fs.readFile(output) };
      } finally { await fs.rm(dir, { recursive: true, force: true }); }
    }],
    ['GET', /^gl\/doc\/([^/]+)\/files$/, async (_req, _url, [id]) => json(await listFiles(id))],
    ['GET', /^gl\/doc\/([^/]+)\/(.+)$/, async (_req, _url, [id, rel]) => file(docPath(id, 'out', ...decodeURIComponent(rel).split('/')))],
    ['POST', /^gl\/close\/([^/]+)$/, async (_req, _url, [id]) => { await fs.rm(docPath(id), { recursive: true, force: true }); return json({ ok: true }); }],
    ['DELETE', /^gl\/doc\/([^/]+)$/, async (_req, _url, [id]) => { await fs.rm(docPath(id), { recursive: true, force: true }); return json({ ok: true }); }],
    // Trình soạn gửi nội dung để tải về / lưu / in. Tài liệu lớn được chia nhiều phần (savetype 0,1 rồi 2; một phần duy nhất là 3).
    ['POST', /^downloadas\/([^/]+)$/, async (req, url, [id]) => {
      let cmd;
      try { cmd = JSON.parse(url.searchParams.get('cmd') || '{}'); } catch { throw httpError(400, 'cmd'); }
      const dir = docPath(id);
      if (!existsSync(dir)) throw httpError(404, 'doc');
      const key = /^[A-Za-z0-9_-]{6,40}$/.test(String(cmd.savekey || '')) ? String(cmd.savekey) : `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      // Đặt cạnh media/ vì nội dung PDF tham chiếu ảnh theo đường dẫn tương đối
      const part = path.join(dir, 'out', `dl-${key}.bin`);
      const body = await readBody(req);
      if (cmd.savetype === 0 || cmd.savetype === 3) await fs.writeFile(part, body); else await fs.appendFile(part, body);
      if (cmd.savetype !== 2 && cmd.savetype !== 3) return json({ type: 'save', status: 'ok', data: key });
      const title = safeName(cmd.title || 'document.docx');
      const ext = path.extname(title).slice(1).toLowerCase() || 'docx';
      let format = Number(cmd.outputformat) || FORMATS[ext] || FORMATS.docx;
      let extra = '';
      if (format === FORMATS.pdfa) { format = FORMATS.pdf; extra += '<m_bIsPDFA>true</m_bIsPDFA>\n'; }
      if (Number.isInteger(cmd.codepage)) extra += `<m_nCsvTxtEncoding>${cmd.codepage}</m_nCsvTxtEncoding>\n`;
      if (Number.isInteger(cmd.lcid)) extra += `<m_nLcid>${cmd.lcid}</m_nLcid>\n`;
      const outDir = path.join(dir, 'dl', key);
      await fs.mkdir(outDir, { recursive: true });
      const target = path.join(outDir, title);
      const t0 = Date.now();
      try { await convert({ from: part, to: target, format, tmp: path.join(dir, 'tmp'), extra }); }
      finally { await fs.rm(part, { force: true }); }
      log(`ONLYOFFICE: xuất ${title} (${Date.now() - t0} ms)`);
      const u = `${BASE}gl/dl/${id}/${key}/${encodeURIComponent(title)}${cmd.inline ? '?inline=1' : ''}`;
      return json({ type: 'save', status: 'ok', data: key, gl: { url: u, filetype: ext } });
    }],
    ['GET', /^gl\/dl\/([^/]+)\/([A-Za-z0-9_-]+)\/([^/]+)$/, async (_req, url, [id, key, name]) => {
      const r = file(docPath(id, 'dl', key, safeName(decodeURIComponent(name))));
      const disp = url.searchParams.get('inline') ? 'inline' : 'attachment';
      r.headers['Content-Disposition'] = `${disp}; filename*=UTF-8''${encodeURIComponent(safeName(decodeURIComponent(name)))}`;
      r.headers['Cache-Control'] = 'no-store';
      return r;
    }],
    ['POST', /^gl\/imgurls\/([^/]+)$/, async (req, _url, [id]) => {
      const urls = JSON.parse((await readBody(req)).toString('utf8') || '[]');
      const out = [];
      for (const u of urls) {
        try {
          let buf, ext;
          const m = /^data:image\/([a-z0-9.+-]+);base64,(.*)$/is.exec(u);
          if (m) { buf = Buffer.from(m[2], 'base64'); ext = m[1].toLowerCase().replace('svg+xml', 'svg').replace('jpeg', 'jpg'); }
          else if (/^https?:/i.test(u)) {
            const r = await fetch(u);
            if (!r.ok) throw new Error(String(r.status));
            buf = Buffer.from(await r.arrayBuffer());
            ext = (/image\/([a-z0-9.+-]+)/i.exec(r.headers.get('content-type') || '')?.[1] || 'png').replace('svg+xml', 'svg').replace('jpeg', 'jpg');
          } else throw new Error('unsupported');
          out.push(await saveMedia(id, buf, ext.replace(/[^a-z0-9]/g, '') || 'png'));
        } catch { out.push({ url: 'error', path: 'error' }); }
      }
      return json(out);
    }],
    ['POST', /^upload\/([^/]+)(?:\/.*)?$/, async (req, _url, [id]) => {
      const type = String(req.headers['content-type'] || '');
      const ext = (/image\/([a-z0-9.+-]+)/i.exec(type)?.[1] || 'png').replace('svg+xml', 'svg').replace('jpeg', 'jpg').replace(/[^a-z0-9]/g, '');
      const r = await saveMedia(id, await readBody(req), ext);
      return json({ [r.path]: r.url });
    }],
    ['GET', /^sdkjs\/common\/AllFonts\.js$/, async () => {
      const f = await getFonts();
      return { status: 200, headers: { 'Content-Type': MIME['.js'], 'Cache-Control': 'no-cache' }, body: Buffer.from(f.web) };
    }],
    ['GET', /^fonts\/(.+)$/, async (_req, _url, [name]) => {
      const f = await getFonts();
      const p = f.byName.get(decodeURIComponent(name));
      if (!p) throw httpError(404, 'font');
      // Bản web của sdkjs chờ phông "odttf": 32 byte đầu XOR với khoá cố định (như Document Server ghi vào /fonts)
      const data = await fs.readFile(p);
      for (let i = 0; i < Math.min(32, data.length); i++) data[i] ^= FONT_KEY[i % 16];
      // no-store: tệp phông lớn (hàng chục MB) được nhiều khung cùng tải, ghi vào bộ đệm của trình duyệt dễ lỗi
      return { status: 200, headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' }, body: data };
    }],
  ];

  async function handle(req, res) {
    const r = await answer(req);
    return r ? send(res, r) : false;
  }

  /** Trả lời một yêu cầu: { status, headers, body | stream }, hoặc null nếu địa chỉ không thuộc /onlyoffice/. Không ném lỗi.
   *  req: yêu cầu của node:http, hoặc { url, method, headers, body: Buffer } (vỏ Linux). */
  async function answer(req) {
    const url = new URL(req.url, 'http://localhost');
    if (!url.pathname.startsWith(BASE)) return null;
    // api.js gắn tiền tố phiên bản (/onlyoffice/10.0.0-169/web-apps/...) để trình duyệt lưu đệm theo phiên bản: bỏ đi khi tìm tệp
    const raw = url.pathname.slice(BASE.length);
    const rel = raw.replace(/^\d+\.\d+\.\d+-[\w.]+\//, '');
    // Tệp tĩnh gọi qua tiền tố phiên bản không bao giờ đổi nội dung (đổi bản ONLYOFFICE hoặc glRev là đổi tiền tố):
    // cho trình duyệt giữ lâu dài để lần mở tài liệu sau không tải và biên dịch lại hơn 20 MB mã của trình soạn.
    const versioned = raw !== rel;
    // Trang .html để nguyên: fetch.mjs chèn gl/shim.js vào đó, đổi cách chèn là phải thấy ngay
    const still = (r) => { staticServed++; if (versioned && !rel.endsWith('.html')) r.headers['Cache-Control'] = STATIC_CACHE; return r; };
    try {
      if (req.method === 'OPTIONS') return cors({ status: 204, headers: { 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS', 'Access-Control-Allow-Headers': '*', 'Access-Control-Max-Age': '86400' }, body: Buffer.alloc(0) });
      for (const [method, re, fn] of handlers) {
        const m = re.exec(rel);
        if (m && req.method === method) return cors(await fn(req, url, m.slice(1)));
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') throw httpError(404, 'not found');
      if (rel.startsWith('gl/')) {
        const p = path.resolve(glDir, ...decodeURIComponent(rel.slice(3)).split('/'));
        if (p.startsWith(path.resolve(glDir) + path.sep) && existsSync(p)) return cors(file(p));
      }
      // Tệp tĩnh của trình soạn
      const p = path.resolve(editors, ...decodeURIComponent(rel).split('/'));
      if (!p.startsWith(editors + path.sep)) throw httpError(400, 'bad path');
      return cors(still(file(p)));
    } catch (e) {
      const status = e.status || 500;
      if (status >= 500) log(`ONLYOFFICE lỗi ${rel}: ${e.message}`);
      return cors({ status, headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: Buffer.from(e.message || 'error') });
    }
  }

  return { handle, answer, getFonts, convert, root };
}

/** Tên tệp an toàn để ghi vào thư mục làm việc (không dấu gạch chéo, không ký tự Windows cấm). */
function safeName(name) {
  const n = String(name).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').trim().slice(-120);
  return n || 'document';
}
function httpError(status, message) { return Object.assign(new Error(message), { status }); }
function json(obj) { return { status: 200, headers: { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' }, body: Buffer.from(JSON.stringify(obj)) }; }
function file(p, type) {
  let st;
  try { st = statSync(p); } catch { throw httpError(404, 'not found'); }
  if (!st.isFile()) throw httpError(404, 'not found');
  return { status: 200, headers: { 'Content-Type': type || MIME[path.extname(p).toLowerCase()] || 'application/octet-stream', 'Content-Length': String(st.size) }, stream: p };
}
/** App GreenLight ở nguồn (origin) khác với trình soạn */
const cors = (r) => ({ ...r, headers: { 'Access-Control-Allow-Origin': '*', ...r.headers } });
function send(res, r) {
  res.writeHead(r.status, r.headers);
  if (r.stream) createReadStream(r.stream).pipe(res);
  else res.end(r.body);
  return true;
}
function readBody(req) {
  if (Buffer.isBuffer(req.body)) return Promise.resolve(req.body);
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
