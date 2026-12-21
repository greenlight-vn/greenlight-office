// Chép các tệp phụ của PDF.js (bộ giải mã ảnh wasm, CMap, phông chuẩn, hồ sơ màu) vào app/public/pdfjs/
// để trình xem PDF dùng được cả khi ngoại tuyến. Chạy tự động trong `npm run dev` và `npm run build`.
// Thiếu thư mục wasm thì ảnh CCITT/JBIG2 (trang quét đen trắng) và JPEG 2000 không giải mã được: trang hiện trắng.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../node_modules/pdfjs-dist/', import.meta.url));
const out = fileURLToPath(new URL('../public/pdfjs/', import.meta.url));
rmSync(out, { recursive: true, force: true });
for (const dir of ['wasm', 'cmaps', 'standard_fonts', 'iccs']) cpSync(`${src}${dir}`, `${out}${dir}`, { recursive: true });

// Phông cho tính năng chỉnh sửa PDF (thêm/sửa chữ có dấu tiếng Việt): Arimo và Tinos, giấy phép SIL OFL 1.1,
// lấy từ các gói @expo-google-fonts (tệp TTF gốc của Google Fonts). Phông được nhúng vào PDF khi lưu.
const fonts = fileURLToPath(new URL('../node_modules/@expo-google-fonts/', import.meta.url));
mkdirSync(`${out}fonts`, { recursive: true });
for (const [pkg, name] of [['arimo', 'Arimo'], ['tinos', 'Tinos']]) {
  for (const [dir, style] of [['400Regular', 'Regular'], ['400Regular_Italic', 'Italic'], ['700Bold', 'Bold'], ['700Bold_Italic', 'BoldItalic']])
    cpSync(`${fonts}${pkg}/${dir}/${name}_${dir}.ttf`, `${out}fonts/${name}-${style}.ttf`);
  cpSync(`${fonts}${pkg}/LICENSE_FONT`, `${out}fonts/${name}-OFL.txt`);
}
