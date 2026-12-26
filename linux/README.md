# GreenLight Office cho Linux

Vỏ Electron cho giao diện trong `app/`, dùng cùng tin nhắn `chrome.webview` với vỏ Windows (`desktop/`), nên giao diện gần như không phải biết mình đang chạy ở đâu.

## Dựng gói cài
Cần Node.js 24, `unzip`, `dpkg-deb`, `rpmbuild` (gói `rpm`), `mksquashfs` (gói `squashfs-tools`), máy x64.
```
node onlyoffice/fetch.mjs --platform linux      # lõi ONLYOFFICE và phông chữ -> onlyoffice/dist/linux
cd app && npm ci && npm run build && cd ..
node linux/build.mjs                            # .deb, .rpm, .AppImage và SHA256SUMS.txt -> linux/dist
```
`node linux/build.mjs dir` chỉ dựng thư mục chạy thử `linux/dist/work/greenlight-office`. Electron và phần đầu AppImage được tải đúng phiên bản và SHA-256 ghi trong `deps.json`.

`build.mjs` (đủ ba gói) ghi tên, cỡ và SHA-256 vào `linux/release.json`. `app/scripts/site.mjs` đọc tệp đó để làm khung tải Linux trên trang web và `site/linux.json`, là nơi app Linux hỏi phiên bản mới.

## Các tệp
| Tệp | Việc |
|---|---|
| `main.mjs` | Cửa sổ, mở và lưu tệp, tự động lưu, một tiến trình duy nhất, phục vụ giao diện và lõi ONLYOFFICE qua `protocol.handle` (không mở cổng mạng nào) |
| `tabs.mjs` | Tách và gộp thẻ giữa các cửa sổ |
| `printing.mjs` | Máy in và lệnh in qua CUPS (`lpstat`, `lpoptions`, `lp`), xuất PDF |
| `sysinfo.mjs` | Khung Hệ thống ở Trang chủ |
| `verify.mjs` | Kiểm tra chữ ký số trong PDF bằng `openssl` |
| `preload.cjs` | Cầu nối `chrome.webview` cho giao diện; trang không chạm được vào Node.js |
| `greenlight-office.sh` | Lệnh mở app; `GL_WAYLAND=1` chạy thẳng trên Wayland |
| `fonts.conf` | Thêm phông đi kèm và ánh xạ phông của Microsoft sang phông cùng độ rộng chữ |

## Chưa có so với bản Windows
Ký số bằng USB Token, menu chuột phải nén/giải nén của trình quản lý tệp, kênh thử nghiệm và tự cài bản mới.

## Thử
`test/e2e.mjs` điều khiển app thật qua cổng gỡ lỗi (cách chạy ghi ở đầu tệp). Phần soạn thảo dùng chung bài thử `desktop/test/phong-chu/kiem-1448.mjs`.
