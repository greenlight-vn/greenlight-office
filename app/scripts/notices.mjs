// Tạo public/THIRD-PARTY-NOTICES.txt: giấy phép của mọi thư viện mã nguồn mở được đóng gói vào ứng dụng
// (MIT / Apache-2.0 / BSD yêu cầu giữ thông báo bản quyền khi phân phối).
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const seen = new Map();
const walk = (name) => {
  if (seen.has(name)) return;
  const dir = path.join(root, 'node_modules', name);
  let j; try { j = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')); } catch { return; }
  const lic = typeof j.license === 'string' ? j.license : (j.license?.type ?? (j.licenses || []).map((l) => l.type).join(' OR ')) || 'UNKNOWN';
  const file = fs.readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.|$)/i.test(f));
  // Gói phông chữ (@expo-google-fonts/*): giấy phép của chính tệp phông (SIL OFL 1.1) nằm ở LICENSE_FONT
  const fontLic = fs.existsSync(path.join(dir, 'LICENSE_FONT')) ? '\n\n--- Font license ---\n' + fs.readFileSync(path.join(dir, 'LICENSE_FONT'), 'utf8').trim() : '';
  seen.set(name, { version: j.version, lic, url: typeof j.repository === 'string' ? j.repository : j.repository?.url ?? j.homepage ?? '', text: (file ? fs.readFileSync(path.join(dir, file), 'utf8').trim() : '') + fontLic });
  for (const d of Object.keys(j.dependencies || {})) walk(d);
};
for (const d of Object.keys(pkg.dependencies || {})) walk(d);
const bad = [...seen].filter(([, v]) => /GPL|AGPL|SSPL|BUSL|CC-BY-NC|UNKNOWN/i.test(v.lic) && !/MIT|Apache|BSD/i.test(v.lic));
if (bad.length) console.warn('⚠ Giấy phép cần xem lại:', bad.map(([n, v]) => `${n} (${v.lic})`).join(', '));
// Giấy phép của chính GreenLight Office (AGPL-3.0): chép LICENSE ở gốc kho vào public/ để app hiện được trong Tùy chọn > Giới thiệu
const SOURCE_URL = 'https://github.com/greenlight-vn/greenlight-office';
const license = fs.readFileSync(path.join(root, '..', 'LICENSE'), 'utf8');
fs.writeFileSync(path.join(root, 'public', 'LICENSE.txt'), [
  'GreenLight Office',
  `Copyright (C) ${new Date().getFullYear()} GREENLIGHT SUSTAINABLE., JSC`,
  '',
  'This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License,',
  'version 3, as published by the Free Software Foundation.',
  'This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of',
  'MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the license below for more details.',
  `Source code: ${SOURCE_URL}`,
  'Third-party components and their licenses: THIRD-PARTY-NOTICES.txt',
  '', '='.repeat(78), '', license].join('\n'));
const out = ['GreenLight Office - Third-party software notices',
  'GreenLight Office is free and open-source software, released under the GNU Affero General Public License version 3 (see LICENSE.txt).',
  `Source code: ${SOURCE_URL}`,
  'GreenLight Office includes the open-source components listed below. Each is used under its own license, reproduced here.',
  'Microsoft, Word, Excel, PowerPoint and Office are trademarks of Microsoft Corporation. GreenLight Office is not affiliated with or endorsed by Microsoft.',
  ''];
for (const [n, v] of [...seen].sort(([a], [b]) => a.localeCompare(b))) {
  out.push('='.repeat(78), `${n} ${v.version} - ${v.lic}`, v.url ? v.url.replace(/^git\+/, '') : '', '', v.text || `Licensed under ${v.lic}.`, '');
}
out.push('='.repeat(78), 'Microsoft.Web.WebView2 (Windows app only) - BSD-3-Clause', 'https://www.nuget.org/packages/Microsoft.Web.WebView2', '',
  'Copyright (C) Microsoft Corporation. All rights reserved. Redistribution and use in source and binary forms, with or without modification, are permitted under the terms of the BSD 3-Clause license.', '',
  '='.repeat(78), 'libarchive (compiled to WebAssembly inside libarchive.js, reads .rar archives) - BSD-2-Clause', 'https://github.com/libarchive/libarchive', '',
  'Copyright (c) 2003-2018 Tim Kientzle and the libarchive contributors. All rights reserved. Redistribution and use in source and binary forms, with or without modification, are permitted provided that the copyright notice, the list of conditions and the disclaimer of the BSD 2-Clause license are retained. The WebAssembly build also contains the compression libraries libarchive is built with; see https://github.com/nika-begiashvili/libarchivejs.', '',
  '='.repeat(78), 'SharpCompress (Windows app only, reads .zip/.rar/.7z archives) - MIT', 'https://github.com/adamhathcock/sharpcompress', '',
  'Copyright (c) Adam Hathcock. Permission is hereby granted, free of charge, to any person obtaining a copy of this software, to deal in the Software without restriction, under the terms of the MIT license; the copyright notice and permission notice shall be included in all copies.', '',
  '='.repeat(78), 'LibreOffice (server-side converter, not distributed with the app) - MPL-2.0', 'https://www.libreoffice.org/about-us/licenses/', '');
// Electron (chỉ app Linux): linux/deps.json ghi đúng bản đóng kèm; toàn văn giấy phép cài cùng app
let electron = null;
try { electron = JSON.parse(fs.readFileSync(path.join(root, '..', 'linux', 'deps.json'), 'utf8')).electron; } catch { /* không có thư mục linux */ }
if (electron) {
  out.push('='.repeat(78), `Electron ${electron.version} (Linux app only, includes Chromium and Node.js) - MIT, BSD-3-Clause and others`, 'https://github.com/electron/electron', '',
    'Copyright (c) Electron contributors. Copyright (c) 2013-2020 GitHub Inc. Licensed under the MIT License.',
    'The full license texts of Electron, Chromium and their components are installed with the app in LICENSE.electron.txt and LICENSES.chromium.html.', '');
}
// PDFium (In mặc định, chỉ app Windows): desktop/installer/pdfium.json ghi đúng bản đóng kèm; build.ps1 cài kèm toàn văn giấy phép
let pdfium = null;
try { pdfium = JSON.parse(fs.readFileSync(path.join(root, '..', 'desktop', 'installer', 'pdfium.json'), 'utf8')); } catch { /* không có thư mục desktop */ }
if (pdfium) {
  out.push('='.repeat(78), `PDFium ${pdfium.version} (${pdfium.release}) - PDF engine for default printing, Windows app only (GLPdfium.dll) - BSD-3-Clause and others`,
    'https://pdfium.googlesource.com/pdfium  Windows x64 build: https://github.com/bblanchon/pdfium-binaries (MIT)', '',
    'Copyright 2014 The PDFium Authors. Redistribution and use in source and binary forms, with or without modification, are permitted under the terms of the BSD 3-Clause license.',
    'The PDFium build also contains FreeType (portions of this software are copyright (C) The FreeType Project, www.freetype.org; all rights reserved), libjpeg-turbo',
    '(this software is based in part on the work of the Independent JPEG Group), libpng, zlib, OpenJPEG, Little CMS, Anti-Grain Geometry, Abseil, ICU, HarfBuzz,',
    'fast_float, simdutf, Highway, Dragonbox and LLVM libc. The full license texts of PDFium and of these libraries are installed with the app in PDFIUM-LICENSES.txt.', '');
}
// Lõi ONLYOFFICE (chỉ có trong bộ cài Windows kèm lõi): giấy phép AGPL-3.0, phải nêu rõ nguồn và phần đã sửa
let oo = null;
try { oo = JSON.parse(fs.readFileSync(path.join(root, '..', 'onlyoffice', 'version.json'), 'utf8')); } catch { /* không có thư mục onlyoffice */ }
if (oo) {
  out.push('='.repeat(78), `ONLYOFFICE Docs ${oo.version} (build ${oo.build}) - document editor engine, Windows and Linux apps only - AGPL-3.0`,
    'https://github.com/ONLYOFFICE/DocumentServer  https://github.com/ONLYOFFICE/sdkjs  https://github.com/ONLYOFFICE/web-apps  https://github.com/ONLYOFFICE/core', '',
    'Copyright (C) Ascensio System SIA. ONLYOFFICE is a trademark of Ascensio System SIA.',
    'GreenLight Office is a separate product with its own name. It contains a modified version of ONLYOFFICE Docs; it is not the original ONLYOFFICE software',
    'and is not affiliated with or endorsed by Ascensio System SIA.',
    'The browser version does not include ONLYOFFICE. The Windows installer and the Linux packages include the ONLYOFFICE Docs editors (web-apps, sdkjs) and file converter (x2t), taken from the official release packages',
    'listed in onlyoffice/version.json and used under the GNU Affero General Public License version 3. GreenLight modifications (December 2026, GreenLight Office ' + pkg.version + '): an adapter script',
    '(onlyoffice/gl/shim.js) is added to the editor pages so the editor runs on this computer without ONLYOFFICE Document Server; the help files and',
    'unused interface languages are removed; the logo on the tab bar of the editor is hidden (ONLYOFFICE is credited in About GreenLight Office). GreenLight patches the Word style preview in sdkjs/word/sdk-all.js and one module-loading call in the app.js of the document and spreadsheet editors, and removes the Monaco editor. See onlyoffice/fetch.mjs and onlyoffice/README.md for the build instructions and changes. The full license text and the third-party notices of ONLYOFFICE',
    'are installed with the app in the folder onlyoffice\\licenses. Source release and component tags:',
    'https://github.com/ONLYOFFICE/DocumentServer/tree/v' + oo.version,
    'https://github.com/ONLYOFFICE/DesktopEditors/tree/v' + oo.version,
    ...['sdkjs','web-apps','core'].map(repo => 'https://github.com/ONLYOFFICE/' + repo + '/tree/v' + oo.version + '.' + oo.build),
    'See the LICENSE in each component for the additional terms, attribution and warranty notices.',
    'Certain icons, illustrations and documentation by Ascensio System SIA are licensed under CC BY-SA 4.0:',
    'https://creativecommons.org/licenses/by-sa/4.0/ . Trademark policy: https://www.onlyoffice.com/trademark-policy', '');
}
fs.writeFileSync(path.join(root, 'public', 'THIRD-PARTY-NOTICES.txt'), out.join('\n'));
console.log(`notices: ${seen.size} packages`);
