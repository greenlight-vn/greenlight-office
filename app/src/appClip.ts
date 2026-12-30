// Nội dung vừa chép trong cửa sổ này (bảng tính hoặc văn bản) và chắc chắn còn nằm trong bảng tạm.
// App Windows chạy trang http nên không đọc được bảng tạm; nhờ bản này mà nút Dán và chuột phải > Dán vẫn dán được ngay giữa các thẻ,
// kể cả giữa Văn bản và Bảng tính. Chép thứ khác hoặc rời ứng dụng thì bảng tạm có thể đã đổi: quên đi, người dùng bấm Ctrl+V.
export interface Clip { html: string; text: string }
let clip: Clip | null = null;
export const lastClip = () => clip;
export const setClip = (c: Clip | null) => { clip = c; };
/** Tiêu điểm vừa rời trang này hoặc một khung trong trang: chỉ quên khi cả cửa sổ mất tiêu điểm, không phải khi chuyển qua lại giữa trang và khung. */
export const focusMoved = () => { setTimeout(() => { if (!document.hasFocus()) clip = null; }, 0); };

window.addEventListener('blur', focusMoved);
// Bảng tính ghi lại nội dung của mình ngay sau đó (sheetPaste.ts); khung Văn bản có sự kiện riêng (onlyoffice.tsx)
for (const type of ['copy', 'cut']) window.addEventListener(type, () => { clip = null; }, true);
