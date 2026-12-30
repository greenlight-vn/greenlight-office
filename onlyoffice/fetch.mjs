#!/usr/bin/env node
// Dựng gói lõi ONLYOFFICE (AGPL-3.0) cho GreenLight Office từ các bản phát hành chính thức, đúng phiên bản và
// SHA-256 ghi trong version.json:
//   - editors/  : web-apps + sdkjs BẢN WEB (lấy từ gói Document Server), bỏ phần trợ giúp và ngôn ngữ không dùng
//   - converter/: x2t và thư viện đi kèm của nền tảng đích (lấy từ gói Desktop Editors)
//   - chèn gl/shim.js vào trang trình soạn để chạy không cần Document Server
//
//   node onlyoffice/fetch.mjs [--platform win|linux] [--out <thư mục>] [--cache <thư mục>]
//
// Chạy trên Linux (cần tar, xz, unzip; dpkg-deb hoặc ar). CI dựng gói cho Windows cũng bằng lệnh này trên Ubuntu.
// Kết quả mặc định: onlyoffice/dist/<nền tảng>/ (không đưa vào git).
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, promises as fs } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const platform = arg('--platform', process.platform === 'win32' ? 'win' : 'linux');
const ver = JSON.parse(await fs.readFile(path.join(here, 'version.json'), 'utf8'));
const converterPkg = ver.converter[platform];
if (!converterPkg) throw new Error(`Không có gói x2t cho nền tảng ${platform}`);
const out = path.resolve(arg('--out', path.join(here, 'dist', platform)));
const cacheDir = path.resolve(arg('--cache', path.join(here, '.cache')));
const sh = (script, ...a) => execFileSync('sh', ['-c', script, ...a], { stdio: 'inherit' });

async function sha256(p) {
  const h = createHash('sha256');
  await pipeline(createReadStream(p), h);
  return h.digest('hex');
}
async function download(pkg) {
  const file = path.join(cacheDir, path.basename(new URL(pkg.url).pathname));
  await fs.mkdir(cacheDir, { recursive: true });
  if (existsSync(file) && (await sha256(file)) === pkg.sha256) return file;
  if (pkg.size) console.log(`Tải ${pkg.url} (${(pkg.size / 1048576).toFixed(0)} MB)...`);
  const r = await fetch(pkg.url);
  if (!r.ok) throw new Error(`Tải lỗi ${r.status}: ${pkg.url}`);
  await pipeline(Readable.fromWeb(r.body), createWriteStream(file + '.part'));
  await fs.rename(file + '.part', file);
  const got = await sha256(file);
  if (got !== pkg.sha256) { await fs.rm(file, { force: true }); throw new Error(`Sai SHA-256 (${got}) cho ${pkg.url}`); }
  return file;
}
/** Giải nén một phần gói .deb: dpkg-deb nếu có, không thì ar + tar */
function untarDeb(deb, dest, members, excludes = []) {
  const ex = excludes.map((e) => `--exclude='${e}'`).join(' ');
  const list = members.map((m) => `'${m}'`).join(' ');
  try { sh(`dpkg-deb --fsys-tarfile "$0" | tar -x -C "$1" --wildcards ${ex} ${list}`, deb, dest); }
  catch { sh(`ar p "$0" "$(ar t "$0" | grep '^data\\.tar')" | tar -x -C "$1" --wildcards ${ex} --auto-compress ${list} 2>/dev/null || ar p "$0" data.tar.xz | tar -xJ -C "$1" --wildcards ${ex} ${list}`, deb, dest); }
}

const editorsFile = await download(ver.editors);
const converterFile = await download(converterPkg);

const tmp = out + '.tmp';
await fs.rm(tmp, { recursive: true, force: true });
await fs.mkdir(path.join(tmp, 'ds'), { recursive: true });
await fs.mkdir(path.join(tmp, 'conv'), { recursive: true });

// 1) Trình soạn bản web: Word + bảng tính (dùng khi sửa dữ liệu biểu đồ trong Word)
console.log('Giải nén web-apps + sdkjs (bản web)...');
const ds = './var/www/onlyoffice/documentserver';
untarDeb(editorsFile, path.join(tmp, 'ds'), [
  `${ds}/web-apps/apps/api`, `${ds}/web-apps/apps/common`, `${ds}/web-apps/apps/documenteditor/main`, `${ds}/web-apps/apps/spreadsheeteditor/main`,
  `${ds}/web-apps/vendor`, `${ds}/sdkjs/common`, `${ds}/sdkjs/word`, `${ds}/sdkjs/cell`,
  // Trình chiếu: chỉ cần hai tệp mã để x2t đổi .ppt/.pptx/.odp sang PDF ngay trên máy (không kèm trình soạn và thư viện chủ đề)
  `${ds}/sdkjs/slide/sdk-all.js`, `${ds}/sdkjs/slide/sdk-all-min.js`,
  `${ds}/LICENSE.txt`, `${ds}/3rd-Party.txt`, `${ds}/license`,
], ['*/resources/help/*', '*/sdk-all.bin', '*/sdk-all.cache']);
const dsRoot = path.join(tmp, 'ds', ds);
const stage = path.join(tmp, 'stage');
await fs.mkdir(path.join(stage, 'editors'), { recursive: true });
await fs.rename(path.join(dsRoot, 'web-apps'), path.join(stage, 'editors', 'web-apps'));
await fs.rename(path.join(dsRoot, 'sdkjs'), path.join(stage, 'editors', 'sdkjs'));
await fs.mkdir(path.join(stage, 'licenses'), { recursive: true });
for (const f of ['LICENSE.txt', '3rd-Party.txt', 'license']) {
  if (existsSync(path.join(dsRoot, f))) await fs.rename(path.join(dsRoot, f), path.join(stage, 'licenses', f));
}

// 2) x2t của nền tảng đích
console.log(`Giải nén x2t (${platform})...`);
if (platform === 'linux') {
  untarDeb(converterFile, path.join(tmp, 'conv'), ['./opt/onlyoffice/desktopeditors/converter']);
  await fs.rename(path.join(tmp, 'conv', 'opt/onlyoffice/desktopeditors/converter'), path.join(stage, 'converter'));
} else {
  try { execFileSync('unzip', ['-q', converterFile, 'converter/*', '-d', path.join(tmp, 'conv')], { stdio: 'inherit' }); }
  catch { execFileSync('tar', ['-xf', converterFile, '-C', path.join(tmp, 'conv'), 'converter'], { stdio: 'inherit' }); }
  await fs.rename(path.join(tmp, 'conv', 'converter'), path.join(stage, 'converter'));
}
// Tệp mẫu "tài liệu mới" theo ngôn ngữ: chỉ giữ bản mặc định và các ngôn ngữ dùng
const keepLocales = new Set(['default', 'en-US', 'vi-VN']);
const emptyDir = path.join(stage, 'converter', 'empty');
if (existsSync(emptyDir)) {
  for (const e of await fs.readdir(emptyDir, { withFileTypes: true })) {
    if (e.isDirectory() && !keepLocales.has(e.name)) await fs.rm(path.join(emptyDir, e.name), { recursive: true, force: true });
  }
}

// 3) Gọn lại: chỉ giữ ngôn ngữ giao diện cần dùng
const locales = new Set((ver.locales || ['en']).map((l) => `${l}.json`));
async function pruneLocales(dir) {
  if (!existsSync(dir)) return;
  for (const f of await fs.readdir(dir)) if (f.endsWith('.json') && !locales.has(f)) await fs.rm(path.join(dir, f), { force: true });
}
const apps = path.join(stage, 'editors', 'web-apps', 'apps');
for (const app of ['documenteditor', 'spreadsheeteditor']) await pruneLocales(path.join(apps, app, 'main', 'locale'));

// 4) api.js: Document Server sinh từ api.js.tpl khi cài; ở đây gắn số bản dựng làm tiền tố đường dẫn
//    (/onlyoffice/10.0.0-169/web-apps/...) để WebView lưu đệm lâu dài mà vẫn đổi theo phiên bản.
const apiDir = path.join(apps, 'api', 'documents');
const tpl = await fs.readFile(path.join(apiDir, 'api.js.tpl'), 'utf8');
await fs.writeFile(path.join(apiDir, 'api.js'), tpl.replaceAll('{{HASH_POSTFIX}}', `${ver.build}${ver.glRev ? `.gl${ver.glRev}` : ''}`));

// 5) Chèn shim (máy chủ giả trong trình duyệt) vào trang chính của trình soạn
const inject = `<script>window.GL_OO={version:${JSON.stringify(ver.version)},build:${Number(ver.build) || 0}};</script>` +
  '<script src="../../../../gl/shim.js"></script>';
for (const app of ['documenteditor', 'spreadsheeteditor']) {
  for (const page of ['index.html', 'index_loader.html']) {
    const p = path.join(apps, app, 'main', page);
    if (!existsSync(p)) continue;
    let html = await fs.readFile(p, 'utf8');
    if (html.includes('gl/shim.js')) continue;
    html = html.replace(/<head>/i, (m) => `${m}\n    ${inject}`);
    if (!html.includes('gl/shim.js')) throw new Error(`Không chèn được shim vào ${p}`);
    await fs.writeFile(p, html);
  }
}

// 6) Vá sdkjs (hai chỗ). Tên biến do trình nén sinh ra nên chuỗi tìm chỉ khớp đúng bản dựng ghi ở đây.
//    a) Ảnh xem trước của kiểu trong thư viện kiểu được vẽ bằng chính phông của kiểu. Kiểu dùng phông
//    tiếng Việt đời cũ (TCVN3 .VnTime, VNI...) sẽ vẽ tên "Tiêu đề" thành "Tiờu đề"; gọi GL_OO_styleName (gl/shim.js) để đổi tên
//    sang đúng bảng mã của phông trước khi vẽ.
//    b) Bảng thường đứng sau bảng nổi (w:tblpPr) trong thân văn bản: bản gốc đặt nó đè lên bảng nổi. Lúc trình soạn đặt vị trí cho bảng
//       (hàm Reset của bảng), hỏi GL_OO_tablePlace (gl/shim.js) chỗ còn trống rồi mới dàn trang. Đoạn chèn chỉ gom số liệu:
//       a, b, d = mép trái, mép trên, mép phải; e = trang; Nu[e].b5 = các bảng nổi đã đặt trên trang; Na = thứ tự trong thân văn bản.
const SDK_PATCHES = {
  '10.0.0.169': [{
    file: 'sdkjs/word/sdk-all.js',
    find: 'p=new Ge(h,!1);p.Ye(e);k.Hg(0,h,!1);',
    replace: 'p=new Ge(h,!1);p.Ye(window.GL_OO_styleName?window.GL_OO_styleName(e,n):e);k.Hg(0,h,!1);',
  }, {
    file: 'sdkjs/word/sdk-all.js',
    find: 'z.Wf=function(a,b,d,f,e,h,g,n,k){this.ma=this.DX=a;this.ka=b+.001;',
    replace: 'z.Wf=function(a,b,d,f,e,h,g,n,k){if(window.GL_OO_tablePlace&&this.Ba&&this.Ba===this.Qa&&this.Qs()&&this.Qa.tb&&this.Qa.tb.Nu[e]){' +
      'var glT=this,glF=this.Qa.tb.Nu[e].b5.filter(function(q){return q.O_b()&&q.Table.Ba===glT.Ba&&q.Table.Na<glT.Na});' +
      'if(glF.length){var glP=this.xh(!1).Xg,glR=0<this.Ak()&&this.od(0).xh(!1).ie,glB=window.GL_OO_tablePlace({x:a,y:b,right:d,' +
      'width:Gf===glP.gx.ha?glP.gx.Ha:3===glP.gx.ha?(d-a)*glP.gx.Ha/100:0,grid:this.Mw.reduce(function(q,v){return q+v},0),indent:glP.Ju||0,' +
      'row:glR?glR.ra:0,shrink:yj===glP.aG&&this.Qa.XQ()<=AscCommon.QAa,' +
      'floats:glF.map(function(q){return{x:q.ma,y:q.ka,w:q.Ha,h:q.mb,l:q.Fn.rf,t:q.Fn.Hi,r:q.Fn.ob,b:q.Fn.Db}})});a=glB.x;b=glB.y;d=glB.right}}' +
      'this.ma=this.DX=a;this.ka=b+.001;',
  }],
};
for (const patch of SDK_PATCHES[`${ver.version}.${ver.build}`] || []) {
  const p = path.join(stage, 'editors', patch.file);
  const src = await fs.readFile(p, 'utf8');
  if (src.split(patch.find).length !== 2) throw new Error(`Không vá được ${patch.file}: chuỗi cần tìm không xuất hiện đúng một lần`);
  await fs.writeFile(p, src.replace(patch.find, () => patch.replace));
}
if (!SDK_PATCHES[`${ver.version}.${ver.build}`]) console.warn('CHÚ Ý: chưa có bản vá sdkjs cho phiên bản ONLYOFFICE này (xem SDK_PATCHES trong fetch.mjs).');

// 6b) Thứ tự nạp mã của trình soạn: app.js gọi GL_OO_require (gl/shim.js, có giải thích) thay cho require ở lần nạp hơn 160 tệp cùng lúc
for (const app of ['documenteditor', 'spreadsheeteditor']) {
  const p = path.join(apps, app, 'main', 'app.js');
  const src = await fs.readFile(p, 'utf8');
  const find = /\brequire\((?=\[\s*'common\/main\/lib\/mods\/dropdown',)/g;
  if ((src.match(find) || []).length !== 1) throw new Error(`Không vá được thứ tự nạp trong ${p}: chỗ cần tìm không xuất hiện đúng một lần`);
  await fs.writeFile(p, src.replace(find, '(window.GL_OO_require || require)('));
}

// 7) Bỏ trình soạn mã Monaco (25 MB, chỉ dùng cho hộp thoại Macro mà app đã tắt)
await fs.rm(path.join(stage, 'editors', 'web-apps', 'vendor', 'monaco'), { recursive: true, force: true });

// 8) Phông tiếng Việt đi kèm (onlyoffice/fonts.json): tải gói, kiểm SHA-256, chép tệp .ttf vào fonts/ và giấy phép vào licenses/fonts/
const fontList = (JSON.parse(await fs.readFile(path.join(here, 'fonts.json'), 'utf8')).fonts || []).filter((f) => !f.platform || f.platform === platform);
if (fontList.length) {
  console.log(`Phông đi kèm: ${fontList.length} họ phông...`);
  const fontsOut = path.join(stage, 'fonts');
  const licOut = path.join(stage, 'licenses', 'fonts');
  await fs.mkdir(fontsOut, { recursive: true });
  await fs.mkdir(licOut, { recursive: true });
  for (const f of fontList) {
    const tgz = await download({ url: f.url, sha256: f.sha256, size: 0 });
    const dir = path.join(tmp, 'font-' + f.name);
    await fs.mkdir(dir, { recursive: true });
    execFileSync('tar', ['-xzf', tgz, '-C', dir, 'package/LICENSE_FONT', ...f.files.map((x) => `package/${x}`)], { stdio: 'inherit' });
    for (const x of f.files) await fs.copyFile(path.join(dir, 'package', x), path.join(fontsOut, path.basename(x)));
    await fs.copyFile(path.join(dir, 'package', 'LICENSE_FONT'), path.join(licOut, `${f.name}-OFL.txt`));
  }
}

await fs.mkdir(path.join(stage, 'editors', 'gl'), { recursive: true });
await fs.copyFile(path.join(here, 'gl', 'shim.js'), path.join(stage, 'editors', 'gl', 'shim.js'));
// Dấu nội dung: bộ cài chỉ giải nén lại lõi khi dấu này đổi (đổi phiên bản ONLYOFFICE, shim hoặc cách dựng gói)
async function contentHash(dir) {
  const h = createHash('sha256');
  const walk = async (d, rel) => {
    for (const e of (await fs.readdir(d, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) await walk(path.join(d, e.name), r);
      else if (e.isFile()) h.update(`${r}\0${await sha256(path.join(d, e.name))}\n`);
    }
  };
  await walk(dir, '');
  return h.digest('hex');
}
await fs.writeFile(path.join(stage, 'version.json'), JSON.stringify({
  version: ver.version, build: ver.build, glRev: ver.glRev || 0, platform, content: await contentHash(stage),
  sources: { editors: { url: ver.editors.url, sha256: ver.editors.sha256 }, converter: { url: converterPkg.url, sha256: converterPkg.sha256 } },
}, null, 2));

await fs.rm(out, { recursive: true, force: true });
await fs.mkdir(path.dirname(out), { recursive: true });
await fs.rename(stage, out);
await fs.rm(tmp, { recursive: true, force: true });
console.log(`Xong: ONLYOFFICE ${ver.version}.${ver.build} (${platform}) tại ${out}`);
