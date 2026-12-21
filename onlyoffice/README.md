# Lõi ONLYOFFICE trong GreenLight Office (bản thử, Word trước)

Thư mục này đưa trình soạn văn bản của [ONLYOFFICE Docs](https://github.com/ONLYOFFICE/DocumentServer) vào app Windows của
GreenLight Office để mở, sửa và lưu `.docx` (và `.doc`, `.rtf`, `.odt`) **ngay trên máy, không cần Document Server**.

## Cách chạy

| Phần | Vai trò |
| --- | --- |
| `version.json` | Phiên bản ONLYOFFICE đang dùng, địa chỉ và SHA-256 của các gói phát hành chính thức |
| `fetch.mjs` | Tải các gói đó, lấy `web-apps` + `sdkjs` (bản web, từ gói Document Server) và `x2t` (từ gói Desktop Editors), chèn `gl/shim.js`, ghi ra `dist/<nền tảng>/` |
| `gl/shim.js` | Chạy trong trang trình soạn: thay kết nối tới Document Server bằng một "máy chủ giả" tại chỗ (đăng nhập, khoá, lưu, tải về, in, ảnh, phông) |
| `server.mjs` | Máy chủ cục bộ bản Node, dùng khi phát triển (`npm run dev` trong `app/` tự bật nếu đã có `dist/`) |
| `../desktop/OnlyOffice.cs` | Cùng các địa chỉ đó viết bằng C# cho app Windows. `Program.cs` trả lời mọi yêu cầu tới địa chỉ ảo `http://onlyoffice.greenlight.app/onlyoffice/` bằng lớp này, không mở cổng mạng nào |
| `../app/src/onlyoffice.tsx` | Khung ONLYOFFICE trong giao diện GreenLight: mở, lưu (`downloadAs`), PDF, hoàn tác, phím tắt |
| `test/` | `OoEngineTest` (tự kiểm lõi C# với x2t), `e2e-shell.mjs` (kiểm thử app Windows thật qua WebView2), `sample.docx` |

Luồng một tài liệu: app gửi tệp tới `gl/open` → x2t đổi sang `Editor.bin` + `media/` → trình soạn mở qua shim.
Khi lưu / tải về / in, trình soạn gửi nội dung tới `downloadas/<id>` → x2t đổi sang `.docx`, `.pdf`... → app nhận tệp ở sự kiện `onDownloadAs`.
Mỗi lần đổi dùng một thư mục tạm riêng (x2t để lại tệp thừa nếu dùng lại thư mục tạm).

## Dựng và thử

```sh
node onlyoffice/fetch.mjs --platform linux   # hoặc win; cần tar, xz, unzip
cd app && npm run dev                        # mở một tệp .docx
```

Bộ cài Windows: `desktop/installer/build.ps1` tự đóng kèm lõi khi có `onlyoffice/dist/win` (kèm ba tệp Visual C++ runtime mà `x2t.exe` cần).
Workflow **ONLYOFFICE preview build** dựng bộ cài thử và chạy kiểm thử trên Windows cho mỗi PR đụng tới phần này.
Từ 1.4.25 workflow phát hành chính thức (**GreenLight Office release**) cũng đóng kèm lõi, nên máy đã cài chỉ cần cập nhật trong app là có trình soạn mới.

Lưu ý khi sửa:
- Chỉ dùng `web-apps`/`sdkjs` từ gói **Document Server**. Bản trong gói Desktop Editors gọi thẳng vào chương trình gốc của ONLYOFFICE nên không chạy trong WebView thường.
- Bản web chờ tệp phông đã XOR 32 byte đầu; máy chủ cục bộ làm việc này khi trả `fonts/<tên>`.
- `dist/<nền tảng>/editors/gl/shim.js` là bản chép lúc chạy `fetch.mjs`: sửa `gl/shim.js` xong phải chạy lại (máy chủ Node khi phát triển thì đọc thẳng bản nguồn).
- Trong app Windows khung trình soạn khác nguồn (origin) với giao diện và không phải ngữ cảnh bảo mật; hai bên chỉ nói chuyện bằng `postMessage`.

## Giấy phép và ghi nhận

ONLYOFFICE Docs (web-apps, sdkjs, core/x2t) © Ascensio System SIA, giấy phép **GNU AGPL v3**. ONLYOFFICE là nhãn hiệu của Ascensio System SIA;
GreenLight Office không thuộc và không được Ascensio bảo trợ. Logo ONLYOFFICE trên thanh thẻ của trình soạn được giữ nguyên; trang Giới thiệu của trình soạn được chuyển vào Thông tin ứng dụng của GreenLight (xem dưới).

Thay đổi của GreenLight so với bản phát hành gốc (2026): chèn `gl/shim.js` vào trang trình soạn; bỏ tệp trợ giúp và các ngôn ngữ giao diện không dùng;
sinh `api.js` từ `api.js.tpl` như Document Server làm khi cài. Từ 2026-12-16 (`glRev` 2 trong `version.json`) có thêm:
- một dòng sửa trong `sdkjs/word/sdk-all.js` (bảng `SDK_PATCHES` của `fetch.mjs`): chữ mẫu của ô kiểu đi qua `window.GL_OO_styleName` để kiểu dùng phông TCVN3/VNI đời cũ vẫn hiện đúng dấu tiếng Việt. Bản vá gắn với đúng số bản dựng; đổi phiên bản ONLYOFFICE thì phải tìm lại chuỗi cần vá;
- bỏ `web-apps/vendor/monaco` (trình soạn macro, khoảng 25 MB) và tắt macro trong cấu hình trình soạn;
- `gl/shim.js` ẩn thẻ Tệp của ONLYOFFICE (app dùng thẻ Tệp của GreenLight), chuyển logo ONLYOFFICE sang bên phải thanh thẻ (logo vẫn giữ nguyên), và nhận lệnh của Trợ lý AI (`glHost: 'ai'`: đọc, chèn, thay, tìm và thay, khổ trang);
- thư mục `fonts/` chứa các phông Unicode tiếng Việt giấy phép OFL-1.1 liệt kê trong `fonts.json` (tải từ npm `@expo-google-fonts/*`, kiểm SHA-256), giấy phép từng phông ở `licenses/fonts/`. Phông này được nạp cùng phông hệ thống qua `x2t -create-allfonts <thư mục ra> <thư mục phông thêm>`; khi phát triển có thể thêm thư mục bằng biến `GL_OO_FONTS`.
Từ `glRev` 3: `gl/shim.js` ẩn nút Giới thiệu (chữ i, `#left-btn-about`) ở thanh trái. Nội dung trang đó (logo ONLYOFFICE lấy từ `web-apps/apps/common/main/resources/img/about/logo_s.svg` của chính lõi, phiên bản, Ascensio System SIA, câu ghi nhận nhãn hiệu) hiện trong Tệp > Tùy chọn > Thông tin ứng dụng (`AboutBox`, `app/src/App.tsx`); logo trên thanh thẻ của trình soạn vẫn giữ. Đừng bỏ khung này: AGPL v3 mục 7(b) yêu cầu giữ logo. Cũng từ `glRev` 3, `gl/shim.js` bọc `Common.util.LanguageInfo.getLanguages` để danh sách ngôn ngữ của chữ chỉ còn vi-VN, en-US, en-GB (bảng `GL_LANGS`).
Từ `glRev` 4: `gl/shim.js` nhận thêm các lệnh của Trợ lý AI thao tác trên nội dung có sẵn (`formatText`, `formatParagraphs`, `tables`, `tableEdit`, `tableFormat`, `images`, `imageEdit`, `insertAfter`). Các lệnh này chạy hàm `glCommand` bằng `callCommand` của trình soạn (cùng đường với plugin và macro) với API Document Builder (`Api.GetDocument().Search(...)`, `ApiTable`, `ApiDrawing`), nên mỗi lệnh là một bước Hoàn tác và không sửa tệp nào của ONLYOFFICE. Hàm `glCommand` được đổi thành chuỗi rồi chạy trong phạm vi của sdk: không dùng biến bên ngoài, dữ liệu vào đặt ở `Asc.scope`. Định nghĩa công cụ phía app ở `app/src/aiDocTools.ts`.
Không sửa tệp nào khác của ONLYOFFICE. Mã nguồn tương ứng: các kho
[sdkjs](https://github.com/ONLYOFFICE/sdkjs/tree/v10.0.0.169), [web-apps](https://github.com/ONLYOFFICE/web-apps/tree/v10.0.0.169) và [core](https://github.com/ONLYOFFICE/core/tree/v10.0.0.169) theo phiên bản và số build trong `version.json`. Các gói phát hành lấy từ [DocumentServer](https://github.com/ONLYOFFICE/DocumentServer/tree/v10.0.0) và [DesktopEditors](https://github.com/ONLYOFFICE/DesktopEditors/tree/v10.0.0).
Xem [điều khoản bổ sung của ONLYOFFICE](https://github.com/ONLYOFFICE/sdkjs/blob/v10.0.0.169/LICENSE), bao gồm ghi công Ascensio System SIA, thông báo sửa đổi và [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) cho các tài nguyên phi mã nguồn thuộc phạm vi nêu trong giấy phép. Giấy phép đầy đủ được cài kèm trong `onlyoffice\licenses`.

GreenLight Office phát hành theo AGPL-3.0 (tệp `LICENSE` ở gốc kho), cùng giấy phép với lõi này, và công bố mã nguồn cho mọi người dùng.
Theo chính sách nhãn hiệu của ONLYOFFICE (05/2026): sản phẩm giữ tên riêng (GreenLight Office), ghi rõ trong app và tài liệu rằng đây là bản đã sửa đổi,
không phải ONLYOFFICE gốc, và hiện câu "ONLYOFFICE is a trademark of Ascensio System SIA." ở Tệp > Tùy chọn > Thông tin ứng dụng.
