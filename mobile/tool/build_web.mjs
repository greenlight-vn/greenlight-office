// Dựng lõi web (thư mục app/) và đóng gói vào app di động:
//   mobile/assets/web.zip    toàn bộ app/dist, trừ những phần chỉ dùng cho web/máy tính
//   mobile/assets/web.stamp  mã băm của gói; app dựa vào đây để biết khi nào cần giải nén lại
// Chạy trước `flutter run` / `flutter build` mỗi khi mã trong app/ thay đổi:
//   node mobile/tool/build_web.mjs            (thêm --skip-build để chỉ đóng gói app/dist sẵn có)
// Chạy được trên Windows, macOS và Linux; chỉ cần Node.js (dùng JSZip có sẵn trong app/node_modules).
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const appDir = join(here, '..', '..', 'app');
const dist = join(appDir, 'dist');
const assets = join(here, '..', 'assets');

if (!process.argv.includes('--skip-build')) {
  if (!existsSync(join(appDir, 'node_modules'))) execSync('npm ci', { cwd: appDir, stdio: 'inherit' });
  execSync('npm run build', { cwd: appDir, stdio: 'inherit' });
}
if (!existsSync(join(dist, 'index.html'))) throw new Error('Chưa có app/dist/index.html. Hãy bỏ --skip-build.');

// Không đưa vào app di động: trang quản trị, trang giới thiệu của website, bộ cài Windows
const skip = (rel) => rel === 'admin.html' || rel.startsWith('site/') || /^assets\/admin-/.test(rel) || /\.(exe|zip|map)$/i.test(rel);

const JSZip = createRequire(join(appDir, 'package.json'))('jszip');
const zip = new JSZip();
let count = 0;
const walk = (dir) => {
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) { walk(full); continue; }
    const rel = relative(dist, full).split(sep).join('/');
    if (skip(rel)) continue;
    // Ngày cố định để cùng một nội dung luôn cho cùng một gói (mã băm không đổi)
    zip.file(rel, readFileSync(full), { date: new Date(Date.UTC(2020, 0, 1)) });
    count++;
  }
};
walk(dist);
// Bundle the OCR worker, embedded WASM and Vietnamese model for offline use.
const ocr = join(here, '..', 'build', 'scan-ocr');
mkdirSync(ocr, {recursive:true});
writeFileSync(join(ocr,'package.json'), '{"private":true}');
execSync('npm install --ignore-scripts --no-audit --no-fund --no-save tesseract.js@6.0.1 tesseract.js-core@6.0.0 @tesseract.js-data/vie@1.0.0', {cwd:ocr, stdio:'inherit'});
const add = (name, path) => zip.file('ocr/'+name, readFileSync(path), {date:new Date(Date.UTC(2020,0,1))});
add('scan.html', join(here,'scan.html'));
for (const [target, source] of Object.entries({
  'tesseract.min.js':'tesseract.js/dist/tesseract.min.js',
  'worker.min.js':'tesseract.js/dist/worker.min.js',
  'core.wasm.js':'tesseract.js-core/tesseract-core-lstm.wasm.js',
  'vie.traineddata.gz':'@tesseract.js-data/vie/4.0.0_best_int/vie.traineddata.gz',

})) add(target, join(ocr,'node_modules',source));

// Include the exact licenses from the OCR bundles alongside the web notices.
const ocrNotices = [
  'OCR: tesseract.js 6.0.1 and tesseract.js-core 6.0.0 (Apache-2.0)',
  'https://github.com/naptha/tesseract.js and https://github.com/naptha/tesseract.js-core',
  'Vietnamese trained data: https://github.com/tesseract-ocr/tessdata_best (Apache-2.0)',
  'Package @tesseract.js-data/vie 1.0.0 (MIT), Balearica and contributors, https://github.com/naptha/tessdata',
  `Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`,
  ...['tesseract.js/LICENSE.md', 'tesseract.js-core/LICENSE',
      'tesseract.js/dist/tesseract.min.js.LICENSE.txt', 'tesseract.js/dist/worker.min.js.LICENSE.txt']
    .map(file => readFileSync(join(ocr, 'node_modules', file), 'utf8')),
].join('\n\n');
const notices = readFileSync(join(dist, 'THIRD-PARTY-NOTICES.txt'), 'utf8') + '\n\n' + ocrNotices;
zip.file('THIRD-PARTY-NOTICES.txt', notices, {date: new Date(Date.UTC(2020,0,1))});
mkdirSync(assets, { recursive: true });
writeFileSync(join(assets, 'client-licenses.txt'), readFileSync(join(dist, 'LICENSE.txt'), 'utf8') + '\n\n' + notices);

const data = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 } });
mkdirSync(assets, { recursive: true });
writeFileSync(join(assets, 'web.zip'), data);
const stamp = createHash('sha256').update(data).digest('hex').slice(0, 16);
writeFileSync(join(assets, 'web.stamp'), stamp + '\n');
console.log(`Đã đóng gói ${count} tệp vào mobile/assets/web.zip (${(data.length / 1048576).toFixed(1)} MB), mã ${stamp}`);
