# GreenLight Office

GreenLight Office là bộ ứng dụng văn phòng miễn phí, mã nguồn mở, hỗ trợ làm việc với Word, Excel, PowerPoint và PDF.

**Phiên bản mã nguồn ứng dụng:** 1.4.48.

**Tải về:** Windows, Linux (.deb, .rpm, AppImage), Android và iOS tại https://office.greenlight.com.vn/#download. Gói Linux cũng nằm ở mục [Releases](https://github.com/greenlight-vn/greenlight-office/releases).

## Mã nguồn và cấu trúc

- `app/`: ứng dụng React + TypeScript + Vite.
- `desktop/`: ứng dụng máy tính Windows và công cụ tạo bộ cài.
- `linux/`: ứng dụng máy tính Linux và công cụ đóng gói; xem [hướng dẫn](linux/README.md).
- `mobile/`: ứng dụng di động Flutter; xem [hướng dẫn](mobile/README.md).
- `onlyoffice/`: thành phần trình soạn thảo, tài liệu giấy phép và hướng dẫn liên quan.
- `docs/guides/`: tài liệu hướng dẫn sử dụng.

## Chạy ứng dụng web ở chế độ phát triển

```sh
cd app
npm ci
npm run dev
```

Đọc hướng dẫn build theo từng nền tảng trong các thư mục tương ứng. Một số chức năng trực tuyến (chuyển đổi định dạng, AI, kiểm tra cập nhật) cần dịch vụ máy chủ phù hợp; không ghi mật khẩu hay khóa API vào mã nguồn.

## Triển khai cho tổ chức

GreenLight Office có hệ thống quản trị tập trung hỗ trợ thống kê lượt cài đặt, quản lý phiên bản, phân phối bản cập nhật và quản lý quyền dùng dịch vụ AI. Giao diện quản trị vận hành riêng không được đóng gói vào ứng dụng dành cho người dùng cuối này.

Tổ chức có nhu cầu triển khai riêng, tự quản lý máy chủ và tích hợp hệ thống nội bộ có thể liên hệ đội ngũ GreenLight qua [website](https://office.greenlight.com.vn).

## Giấy phép

Copyright (C) 2026 GREENLIGHT SUSTAINABLE., JSC.

GreenLight Office phát hành theo GNU Affero General Public License phiên bản 3; xem [LICENSE](LICENSE). Phần mềm được phân phối không kèm bảo hành. Khi phân phối bản sửa đổi, giữ các thông báo bản quyền và tuân thủ điều kiện của giấy phép; tên và logo GreenLight thuộc GREENLIGHT SUSTAINABLE., JSC.

Các thông báo và giấy phép bên thứ ba: [app/public/THIRD-PARTY-NOTICES.txt](app/public/THIRD-PARTY-NOTICES.txt) và [onlyoffice/README.md](onlyoffice/README.md).

## Dựng bản Windows

1. Trên Ubuntu có Node.js 22, tar, dpkg, xz và unzip, chạy `node onlyoffice/fetch.mjs --platform win`. Công cụ kiểm SHA-256 của các gói gốc. Xem [các thay đổi đối với ONLYOFFICE](onlyoffice/README.md).
2. Chép nguyên thư mục `onlyoffice/dist/win` sang cùng đường dẫn trong cây mã nguồn trên Windows x64 có Node.js 22, .NET SDK, công cụ .NET Framework 4.8 và IExpress.
3. Tại thư mục gốc, chạy `npm ci --prefix app`, sau đó chạy `.\desktop\installer\build.ps1` bằng Windows PowerShell. Bộ cài nằm tại `desktop/GreenLight-Office-Setup.exe`.

## Dựng bản Linux

Trên Linux x64 có Node.js 24, `unzip`, `dpkg-deb`, `rpmbuild` và `mksquashfs`:

```sh
node onlyoffice/fetch.mjs --platform linux
npm ci --prefix app && npm run build --prefix app
node linux/build.mjs
```

Ba gói cài nằm tại `linux/dist/`. Chi tiết: [linux/README.md](linux/README.md).

Mã nguồn này ứng với bản 1.4.48 (tháng 12/2026): bản Linux đầu tiên và bản thử nghiệm cho Windows. Bản Windows ổn định 1.4.47 ứng với commit `c55bafc`. So với kho nội bộ, giao diện quản trị và phần máy chủ (cùng các bài thử cần tới chúng) được tách riêng, liên kết mã nguồn trỏ về kho này. Bản dành cho di động giữ phiên bản 1.4.36+9. Việc tự dựng ứng dụng không cấp quyền quản lý dịch vụ GreenLight.
