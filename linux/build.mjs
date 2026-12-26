#!/usr/bin/env node
// Đóng gói GreenLight Office cho Linux (x64): .deb (Ubuntu, Debian, Mint...), .rpm (Fedora, RHEL, openSUSE...) và AppImage.
//
//   node onlyoffice/fetch.mjs --platform linux
//   cd app && npm ci && npm run build && cd ..
//   node linux/build.mjs [deb rpm appimage | dir]       (không ghi gì: cả ba; dir: chỉ dựng thư mục chạy thử)
//
// Cần: unzip, dpkg-deb, rpmbuild (gói rpm), mksquashfs (gói squashfs-tools). Kết quả ở linux/dist/.
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, promises as fs, readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.dirname(here);
const version = JSON.parse(readFileSync(path.join(repo, 'app/package.json'), 'utf8')).version;
const deps = JSON.parse(readFileSync(path.join(here, 'deps.json'), 'utf8'));
const want = process.argv.slice(2).length ? process.argv.slice(2) : ['deb', 'rpm', 'appimage'];
const dist = path.join(here, 'dist'), work = path.join(dist, 'work'), stage = path.join(work, 'greenlight-office');
const HOMEPAGE = 'https://office.greenlight.com.vn', MAINTAINER = 'GREENLIGHT SUSTAINABLE., JSC <greenlight.com.vn@gmail.com>';
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: ['ignore', 'ignore', 'inherit'], ...opts });
const out = (kind) => path.join(dist, `GreenLight-Office-${version}-linux-x64.${kind}`);

async function sha256(file) { const h = createHash('sha256'); await pipeline(createReadStream(file), h); return h.digest('hex'); }
async function download({ url, sha256: sum }) {
  const dir = path.join(here, '.cache'), file = path.join(dir, sum.slice(0, 12) + '-' + path.basename(url));
  await fs.mkdir(dir, { recursive: true });
  if (!existsSync(file) || await sha256(file) !== sum) {
    console.log(`Tải ${url}`);
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Tải lỗi ${r.status}: ${url}`);
    await pipeline(Readable.fromWeb(r.body), createWriteStream(file));
    const got = await sha256(file);
    if (got !== sum) { await fs.rm(file); throw new Error(`Sai SHA-256 (${got}) cho ${url}`); }
  }
  return file;
}

/* ---------- 1) Thư mục chạy được ---------- */
const web = path.join(repo, 'app/dist'), oo = path.join(repo, 'onlyoffice/dist/linux');
if (!existsSync(path.join(web, 'index.html'))) throw new Error('Chưa dựng giao diện: chạy "npm run build" trong app/');
if (!existsSync(path.join(oo, 'version.json'))) throw new Error('Chưa có lõi ONLYOFFICE: chạy "node onlyoffice/fetch.mjs --platform linux"');
// Lõi dựng từ trước khi sửa onlyoffice/gl hay version.json thì phải dựng lại
if (JSON.parse(readFileSync(path.join(oo, 'version.json'), 'utf8')).glRev !== JSON.parse(readFileSync(path.join(repo, 'onlyoffice/version.json'), 'utf8')).glRev) throw new Error('Lõi ONLYOFFICE trong onlyoffice/dist/linux đã cũ (glRev khác): chạy lại fetch.mjs');

await fs.rm(work, { recursive: true, force: true });
await fs.mkdir(stage, { recursive: true });
run('unzip', ['-q', await download(deps.electron), '-d', stage]);
await fs.rename(path.join(stage, 'electron'), path.join(stage, 'greenlight-office-bin'));
await fs.rename(path.join(stage, 'LICENSE'), path.join(stage, 'LICENSE.electron.txt'));
await fs.rm(path.join(stage, 'resources/default_app.asar'), { force: true });
for (const f of await fs.readdir(path.join(stage, 'locales'))) if (!['en-US.pak', 'vi.pak'].includes(f)) await fs.rm(path.join(stage, 'locales', f));

const appDir = path.join(stage, 'resources/app');
await fs.mkdir(appDir, { recursive: true });
for (const f of ['main.mjs', 'tabs.mjs', 'printing.mjs', 'sysinfo.mjs', 'verify.mjs', 'preload.cjs', 'prompt-preload.cjs', 'prompt.html', 'ghost.html', 'shell.css', 'icon.png']) await fs.copyFile(path.join(here, f), path.join(appDir, f));
await fs.copyFile(path.join(repo, 'onlyoffice/server.mjs'), path.join(appDir, 'server.mjs'));
await fs.writeFile(path.join(appDir, 'package.json'), JSON.stringify({ name: 'greenlight-office', productName: 'GreenLight Office', version, main: 'main.mjs', desktopName: 'greenlight-office.desktop', license: 'AGPL-3.0-only', homepage: HOMEPAGE }, null, 2));
// Giao diện: bỏ trang quản trị và các trang giới thiệu của trang web
await fs.cp(web, path.join(appDir, 'web'), { recursive: true, filter: (p) => { const r = path.relative(web, p); return r !== 'admin.html' && r !== 'site' && !/^assets\/admin-/.test(r) && !r.endsWith('.exe'); } });
await fs.cp(oo, path.join(appDir, 'onlyoffice'), { recursive: true, verbatimSymlinks: true });
for (const f of ['fonts.conf']) await fs.copyFile(path.join(here, f), path.join(stage, f));
await fs.copyFile(path.join(here, 'greenlight-office.sh'), path.join(stage, 'greenlight-office'));
for (const f of ['LICENSE.txt', 'THIRD-PARTY-NOTICES.txt']) await fs.copyFile(path.join(web, f), path.join(stage, f));

// Quyền tệp thống nhất, không phụ thuộc umask của máy dựng
const exec = new Set(['greenlight-office', 'greenlight-office-bin', 'chrome_crashpad_handler', 'resources/app/onlyoffice/converter/x2t']);
(function modes(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { modes(p); execFileSync('chmod', ['755', p]); }
  }
})(stage);
run('find', [stage, '-type', 'f', '-exec', 'chmod', '644', '{}', '+']);
for (const f of exec) await fs.chmod(path.join(stage, f), 0o755);
await fs.chmod(path.join(stage, 'chrome-sandbox'), 0o4755);
await fs.chmod(stage, 0o755);
if (want.includes('dir')) { console.log(`Xong: ${stage}`); process.exit(0); }

/* ---------- 2) Cây thư mục cài đặt cho .deb và .rpm ---------- */
const root = path.join(work, 'root');
async function installTree() {
  if (existsSync(root)) return;
  for (const d of ['opt', 'usr/bin', 'usr/share/applications', 'usr/share/icons/hicolor/256x256/apps', 'usr/share/doc/greenlight-office']) await fs.mkdir(path.join(root, d), { recursive: true });
  // Liên kết cứng thay vì chép 600 MB
  run('cp', ['-al', stage, path.join(root, 'opt/greenlight-office')]);
  await fs.symlink('/opt/greenlight-office/greenlight-office', path.join(root, 'usr/bin/greenlight-office'));
  await fs.copyFile(path.join(here, 'greenlight-office.desktop'), path.join(root, 'usr/share/applications/greenlight-office.desktop'));
  await fs.copyFile(path.join(here, 'icon.png'), path.join(root, 'usr/share/icons/hicolor/256x256/apps/greenlight-office.png'));
  await fs.writeFile(path.join(root, 'usr/share/doc/greenlight-office/copyright'), `GreenLight Office ${version}\n${HOMEPAGE}\nSource: https://github.com/greenlight-vn/greenlight-office\n\nCopyright (C) 2026 GREENLIGHT SUSTAINABLE., JSC\nLicense: GNU Affero General Public License version 3 (see /opt/greenlight-office/LICENSE.txt).\nThird-party components: see THIRD-PARTY-NOTICES.txt, LICENSE.electron.txt and LICENSES.chromium.html in /opt/greenlight-office,\nand resources/app/onlyoffice/licenses in the same folder.\n`);
  run('chmod', ['-R', 'u=rwX,go=rX', path.join(root, 'usr')]);
  for (const d of ['', 'opt']) await fs.chmod(path.join(root, d), 0o755);
}

if (want.includes('deb')) {
  await installTree();
  const ctl = path.join(root, 'DEBIAN');
  await fs.mkdir(ctl, { recursive: true });
  await fs.chmod(ctl, 0o755);
  const size = Math.round(Number(execFileSync('du', ['-sk', '--exclude=DEBIAN', root], { encoding: 'utf8' }).split('\t')[0]));
  await fs.writeFile(path.join(ctl, 'control'), `Package: greenlight-office
Version: ${version}
Section: editors
Priority: optional
Architecture: amd64
Installed-Size: ${size}
Maintainer: ${MAINTAINER}
Homepage: ${HOMEPAGE}
Depends: libc6 (>= 2.31), libgtk-3-0t64 | libgtk-3-0, libnss3, libasound2t64 | libasound2, libgbm1, libxkbcommon0, libatk-bridge2.0-0t64 | libatk-bridge2.0-0, libcups2t64 | libcups2, xdg-utils
Recommends: cups-client, openssl
Description: Free office suite for Word, Excel, PowerPoint and PDF files
 GreenLight Office opens, edits and saves documents, spreadsheets,
 presentations and PDF files on this computer. No account is needed.
`);
  await fs.rm(out('deb'), { force: true });
  run('dpkg-deb', ['--root-owner-group', '-Zxz', '-z6', '--build', root, out('deb')]);
  await fs.rm(ctl, { recursive: true });
}

if (want.includes('rpm')) {
  await installTree();
  const top = path.join(work, 'rpm');
  await fs.mkdir(top, { recursive: true });
  // Phụ thuộc ghi theo tên thư viện để dùng chung cho Fedora, RHEL và openSUSE (mỗi nơi đặt tên gói một khác)
  await fs.writeFile(path.join(top, 'gl.spec'), `Name: greenlight-office
Version: ${version}
Release: 1
Summary: Free office suite for Word, Excel, PowerPoint and PDF files
License: AGPL-3.0-only
URL: ${HOMEPAGE}
Vendor: GREENLIGHT SUSTAINABLE., JSC
AutoReqProv: no
Requires: libgtk-3.so.0()(64bit), libnss3.so()(64bit), libasound.so.2()(64bit), libgbm.so.1()(64bit), libxkbcommon.so.0()(64bit), libcups.so.2()(64bit), xdg-utils
%define _build_id_links none
%define __os_install_post %{nil}
%define _binary_payload w6T0.xzdio
%description
GreenLight Office opens, edits and saves documents, spreadsheets, presentations and PDF files on this computer. No account is needed.
%files
%defattr(-,root,root,-)
%attr(4755,root,root) /opt/greenlight-office/chrome-sandbox
/opt/greenlight-office
/usr/bin/greenlight-office
/usr/share/applications/greenlight-office.desktop
/usr/share/icons/hicolor/256x256/apps/greenlight-office.png
%doc /usr/share/doc/greenlight-office
`);
  // rpmbuild xoá cây thư mục sau khi đóng gói: đưa cho nó một bản liên kết cứng
  run('cp', ['-al', root, path.join(top, 'root')]);
  run('rpmbuild', ['-bb', '--quiet', '--target', 'x86_64', '--define', `_topdir ${top}`, '--define', `_rpmdir ${top}`, '--define', 'debug_package %{nil}', '--buildroot', path.join(top, 'root'), path.join(top, 'gl.spec')], { stdio: ['ignore', 'ignore', 'inherit'] });
  await fs.rename(path.join(top, 'x86_64', `greenlight-office-${version}-1.x86_64.rpm`), out('rpm'));
}

if (want.includes('appimage')) {
  const dir = path.join(work, 'AppDir');
  run('cp', ['-al', stage, dir]);
  await fs.rm(path.join(dir, 'chrome-sandbox'));   // AppImage không giữ được quyền setuid
  await fs.symlink('greenlight-office', path.join(dir, 'AppRun'));
  await fs.copyFile(path.join(here, 'greenlight-office.desktop'), path.join(dir, 'greenlight-office.desktop'));
  await fs.copyFile(path.join(here, 'icon.png'), path.join(dir, 'greenlight-office.png'));
  await fs.symlink('greenlight-office.png', path.join(dir, '.DirIcon'));
  const squash = path.join(work, 'app.squashfs');
  await fs.rm(squash, { force: true });
  run('mksquashfs', [dir, squash, '-root-owned', '-noappend', '-comp', 'zstd', '-Xcompression-level', '19', '-no-progress', '-quiet']);
  await fs.writeFile(out('AppImage'), Buffer.concat([readFileSync(await download(deps.appimage)), readFileSync(squash)]));
  await fs.chmod(out('AppImage'), 0o755);
}
await fs.rm(work, { recursive: true, force: true });

const files = [];
for (const f of ['deb', 'rpm', 'AppImage'].map(out)) if (existsSync(f)) files.push([path.basename(f), statSync(f).size, await sha256(f)]);
await fs.writeFile(path.join(dist, 'SHA256SUMS.txt'), files.map(([n, , h]) => `${h}  ${n}\n`).join(''));
// Đủ ba gói: ghi lại cho trang tải về và cho app hỏi phiên bản mới (app/scripts/site.mjs đọc)
if (files.length === 3) await fs.writeFile(path.join(here, 'release.json'), JSON.stringify({ version, publishedAt: new Date().toISOString(), files: Object.fromEntries(files.map(([name, size, sha256]) => [name.split('.').pop().toLowerCase(), { name, size, sha256 }])) }, null, 2) + '\n');
for (const [n, s, h] of files) console.log(`${n}  ${(s / 1048576).toFixed(1)} MB  ${h}`);
