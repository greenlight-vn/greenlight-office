// Lọc những thứ lấy từ tệp của người khác trước khi đưa vào trang (liên kết, tên phông, màu).

/** Giữ liên kết web, thư, điện thoại, tệp và liên kết không ghi giao thức (trong tài liệu, tương đối); bỏ javascript:, data: và loại lạ */
export function safeHref(href: string): string {
  const h = href.trim();
  if (h.startsWith('#')) return h;
  // Trình duyệt bỏ qua ký tự điều khiển và khoảng trắng trong tên giao thức ("java\nscript:")
  // eslint-disable-next-line no-control-regex
  const plain = h.replace(/[\u0000-\u0020]/g, '');
  return /^(https?|ftp|mailto|tel|file):/i.test(plain) || !/^[a-z][a-z0-9+.-]*:/i.test(plain) ? h : '';
}

/** Tên phông dùng trong CSS/HTML: bỏ mọi ký tự có thể thoát khỏi chuỗi font-family */
export const safeFont = (name: string) => name.replace(/["'<>&;{}()\\/\u0000-\u001f]/g, '').trim().slice(0, 80);

/** Màu RRGGBB (không dấu #); chuỗi khác trả undefined */
export const safeHex = (c: string | undefined | null) => (c && /^[0-9a-f]{6}$/i.test(c) ? c : undefined);
