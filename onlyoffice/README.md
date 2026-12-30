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
| `test/` | `OoEngineTest` (tự kiểm lõi C# với x2t), `e2e-shell.mjs` (kiểm thử app Windows thật qua WebView2), `load-order.mjs` (tệp mã nào về chậm cũng không làm hỏng khung), `sample.docx` |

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
GreenLight Office không thuộc và không được Ascensio bảo trợ. Logo ONLYOFFICE trên thanh thẻ của trình soạn được ẩn từ `glRev` 9; trang Giới thiệu của trình soạn được chuyển vào Thông tin ứng dụng của GreenLight (xem dưới).

Thay đổi của GreenLight so với bản phát hành gốc (2026): chèn `gl/shim.js` vào trang trình soạn; bỏ tệp trợ giúp và các ngôn ngữ giao diện không dùng;
sinh `api.js` từ `api.js.tpl` như Document Server làm khi cài. Từ 2026-12-16 (`glRev` 2 trong `version.json`) có thêm:
- một dòng sửa trong `sdkjs/word/sdk-all.js` (bảng `SDK_PATCHES` của `fetch.mjs`): chữ mẫu của ô kiểu đi qua `window.GL_OO_styleName` để kiểu dùng phông TCVN3/VNI đời cũ vẫn hiện đúng dấu tiếng Việt. Bản vá gắn với đúng số bản dựng; đổi phiên bản ONLYOFFICE thì phải tìm lại chuỗi cần vá;
- bỏ `web-apps/vendor/monaco` (trình soạn macro, khoảng 25 MB) và tắt macro trong cấu hình trình soạn;
- `gl/shim.js` ẩn thẻ Tệp của ONLYOFFICE (app dùng thẻ Tệp của GreenLight), và nhận lệnh của Trợ lý AI (`glHost: 'ai'`: đọc, chèn, thay, tìm và thay, khổ trang);
- thư mục `fonts/` chứa các phông Unicode tiếng Việt giấy phép OFL-1.1 liệt kê trong `fonts.json` (tải từ npm `@expo-google-fonts/*`, kiểm SHA-256), giấy phép từng phông ở `licenses/fonts/`. Phông này được nạp cùng phông hệ thống qua `x2t -create-allfonts <thư mục ra> <thư mục phông thêm>`; khi phát triển có thể thêm thư mục bằng biến `GL_OO_FONTS`.
Từ `glRev` 3: `gl/shim.js` ẩn nút Giới thiệu (chữ i, `#left-btn-about`) ở thanh trái. Nội dung trang đó (logo ONLYOFFICE lấy từ `web-apps/apps/common/main/resources/img/about/logo_s.svg` của chính lõi, phiên bản, Ascensio System SIA, câu ghi nhận nhãn hiệu) hiện trong Tệp > Tùy chọn > Thông tin ứng dụng (`AboutBox`, `app/src/App.tsx`). Đừng bỏ khung này (lý do ở mục `glRev` 9). Cũng từ `glRev` 3, `gl/shim.js` bọc `Common.util.LanguageInfo.getLanguages` để danh sách ngôn ngữ của chữ chỉ còn vi-VN, en-US, en-GB (bảng `GL_LANGS`).
Từ `glRev` 4: `gl/shim.js` nhận thêm các lệnh của Trợ lý AI thao tác trên nội dung có sẵn (`formatText`, `formatParagraphs`, `tables`, `tableEdit`, `tableFormat`, `images`, `imageEdit`, `insertAfter`). Các lệnh này chạy hàm `glCommand` bằng `callCommand` của trình soạn (cùng đường với plugin và macro) với API Document Builder (`Api.GetDocument().Search(...)`, `ApiTable`, `ApiDrawing`), nên mỗi lệnh là một bước Hoàn tác và không sửa tệp nào của ONLYOFFICE. Hàm `glCommand` được đổi thành chuỗi rồi chạy trong phạm vi của sdk: không dùng biến bên ngoài, dữ liệu vào đặt ở `Asc.scope`. Định nghĩa công cụ phía app ở `app/src/aiDocTools.ts`.
Từ `glRev` 6: `web-apps/apps/documenteditor/main/app.js` và `web-apps/apps/spreadsheeteditor/main/app.js` đổi một lời gọi `require(` thành `(window.GL_OO_require || require)(` (bước 6b của `fetch.mjs`); hàm `GL_OO_require` trong `gl/shim.js` nạp trước vài tệp nền mà các tệp khác dùng nhưng không khai báo. Không có bước này, tệp nền về chậm thì khung trình soạn dừng giữa chừng và tài liệu không bao giờ mở xong. Đổi phiên bản ONLYOFFICE thì chạy lại `node onlyoffice/test/load-order.mjs`: nó làm chậm lần lượt từng tệp mã và báo tệp nào làm khung hỏng.
Từ `glRev` 9: `gl/shim.js` ẩn logo ONLYOFFICE trên thanh thẻ. `LICENSE.txt` của bản 10.0.0 không còn điều khoản bắt giữ logo như các bản cũ. Phần Additional Terms ở cuối tệp đó vẫn đòi: giữ các thông báo bản quyền và nguồn gốc (mục 1); ghi rõ là bản đã sửa đổi, dựa trên ONLYOFFICE của Ascensio System SIA, kèm thời điểm sửa (mục 2); giao diện có chỗ dễ thấy để người dùng biết nhà phát triển gốc, biết đây có thể là bản đã sửa và xem được giấy phép (mục 3); không cấp quyền dùng nhãn hiệu, logo (mục 4). Khung ONLYOFFICE trong Thông tin ứng dụng đáp ứng các điều này nên không được bỏ. Đổi phiên bản ONLYOFFICE, nhất là lùi về bản cũ, thì đọc lại phần này trước.
Từ `glRev` 7: `gl/shim.js` chặn mọi lối In của trình soạn (nút In, In vùng chọn, `window.print`) và báo cho app mở trang In của GreenLight.
Từ `glRev` 8 (dấu "chưa lưu" của Văn bản): trình soạn gom thay đổi rồi mới "ghi lên máy chủ" (1-3 giây sau lần sửa cuối), và chỉ báo "tài liệu đã thay đổi" ở lần sửa đầu tiên sau mỗi lượt ghi; khung trình soạn khác nguồn với app nên lúc bị ẩn (trang Tệp / trang In đang mở, tài liệu ở thẻ khác) trình duyệt chỉ cho hẹn giờ của nó chạy mỗi giây một lần. Vì vậy ổ cắm giả trong `gl/shim.js`: (1) trả lời lệnh `unSaveLock` (trình soạn xin thôi ghi khi app gọi xuất tệp chen vào giữa một lượt ghi; không trả lời thì trình soạn kẹt, từ đó sửa gì app cũng không biết); (2) gửi câu trả lời bằng `MessageChannel` thay cho `setTimeout` để không bị bóp khi khung ẩn; (3) nhận lệnh `flush` của app trước mỗi lần xuất tệp: ghi hết thay đổi đang chờ rồi mới trả lời `flushed`, nhờ đó mọi tin báo thay đổi tới sau lúc xuất đều là thay đổi thật (trước đây lượt ghi cũ tới sau khi lưu làm thẻ hiện lại dấu chưa lưu); (4) phòng xa, trình soạn báo "đang có thay đổi chưa ghi" 6-9 giây liền thì tự báo app. Phía app: `app/src/onlyoffice.tsx` (`flush`, `changedAfter`). Kiểm thử: `app/test/word-unsaved.mjs` (trình duyệt thường, dựng lại được cả hai lỗi cũ) và `onlyoffice/test/unsaved-shell.mjs` (app Windows thật).
Từ `glRev` 10: `gl/shim.js` nhận lệnh `swap` của app: thay trang trắng trong khung dựng sẵn bằng tài liệu thật, dùng đúng hàm `onRefreshFile` / `asc_refreshFile` mà ONLYOFFICE dùng khi tệp trên máy chủ có bản mới. Nhờ vậy thanh công cụ và phông chữ đã sẵn sàng từ trước khi mở tệp. Hàm đó không báo lại `onDocumentReady` nên shim tự báo `swapped`; những gì giao diện chỉ đọc một lần lúc tài liệu đầu tiên hiện (bảo vệ tài liệu, theo dõi thay đổi, chữ ký, chấm nhận xét mới) được đọc lại trong `perDocument`. Trang trắng cố ý không ghi thiết lập nào (`blankDocument` trong `app/src/onlyoffice.tsx`), vì trình soạn giữ vài thiết lập như khoảng tab mặc định sang tài liệu sau. Tắt để so sánh: `localStorage 'gl.oo.blank' = '0'`. Đổi phiên bản ONLYOFFICE thì chạy lại `app/test/word-spare.mjs`: nó so từng điểm ảnh, trạng thái giao diện và tệp lưu với cách mở thường.
Từ `glRev` 12: thêm một chỗ vá trong `sdkjs/word/sdk-all.js` (bảng `SDK_PATCHES` của `fetch.mjs`): khi đặt vị trí cho một bảng thường trong thân văn bản, trình soạn hỏi `window.GL_OO_tablePlace` (`gl/shim.js`) để tránh các bảng nổi (`w:tblpPr`) đứng trước trên cùng trang. Bản gốc chỉ thu hẹp bảng khi còn chỗ bên cạnh (và chỉ với tài liệu kiểu Word 2010 trở về trước), nên bảng nổi rộng hết khổ bị bảng sau in đè. Chưa xử lý: bảng trong đầu trang, chân trang, hộp chữ, ô bảng; bảng nổi bắt đầu ở giữa thân của bảng thường. Đổi phiên bản ONLYOFFICE thì tìm lại chuỗi cần vá và chạy `app/test/word-float-table.mjs`.
Không sửa tệp nào khác của ONLYOFFICE. Mã nguồn tương ứng: các kho
[sdkjs](https://github.com/ONLYOFFICE/sdkjs/tree/v10.0.0.169), [web-apps](https://github.com/ONLYOFFICE/web-apps/tree/v10.0.0.169) và [core](https://github.com/ONLYOFFICE/core/tree/v10.0.0.169) theo phiên bản và số build trong `version.json`. Các gói phát hành lấy từ [DocumentServer](https://github.com/ONLYOFFICE/DocumentServer/tree/v10.0.0) và [DesktopEditors](https://github.com/ONLYOFFICE/DesktopEditors/tree/v10.0.0).
Xem [điều khoản bổ sung của ONLYOFFICE](https://github.com/ONLYOFFICE/sdkjs/blob/v10.0.0.169/LICENSE), bao gồm ghi công Ascensio System SIA, thông báo sửa đổi và [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) cho các tài nguyên phi mã nguồn thuộc phạm vi nêu trong giấy phép. Giấy phép đầy đủ được cài kèm trong `onlyoffice\licenses`.

GreenLight Office phát hành theo AGPL-3.0 (tệp `LICENSE` ở gốc kho), cùng giấy phép với lõi này, và công bố mã nguồn cho mọi người dùng.
Theo chính sách nhãn hiệu của ONLYOFFICE (05/2026): sản phẩm giữ tên riêng (GreenLight Office), ghi rõ trong app và tài liệu rằng đây là bản đã sửa đổi,
không phải ONLYOFFICE gốc, và hiện câu "ONLYOFFICE is a trademark of Ascensio System SIA." ở Tệp > Tùy chọn > Thông tin ứng dụng.
