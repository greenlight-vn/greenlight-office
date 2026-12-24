# Thử "In mặc định" (tới bản 1.4.45 gọi là "In nét") (PdfiumPrint.cs) trên Windows

Không in ra giấy: mọi lệnh in ghi ra tệp qua "Microsoft Print to PDF" (PDF) hoặc trình điều khiển máy in thật (tệp .prn).

1. Tạo tệp thử (Linux, cần reportlab, pypdf, Pillow): `python3 make_pdfs.py <thư mục>\pdfs`. Thêm `t13-word-sample.pdf` là một tài liệu Word bất kỳ đã đổi sang PDF (LibreOffice).
2. Thư mục chạy trên Windows: `app\` (GreenLightOffice.exe, các DLL, `GLPdfium.dll`), `pdfs\`, `web.zip` (thư mục `app/dist` đã dựng, dùng cho phần B), cùng ba tệp script ở đây.
3. `powershell -NoProfile -ExecutionPolicy Bypass -File run-tests.ps1 [-RealPrinter "<tên máy in>"]`: 26 ca, kết quả và `log.txt` trong `results\`. Phần B (qua giao diện WebView2 thật, `cdp-test.mjs`) chỉ chạy khi GreenLight Office đang đóng.
4. `node analyze.mjs <thư mục chạy> <thư mục node_modules có pdfjs-dist và @napi-rs/canvas>`: đo từng trang in ra so với trang gốc: khổ giấy, 4 ô vuông 5x5 mm cách mỗi góc 15 mm (vị trí từng góc, tỉ lệ ngang/dọc), độ lệch và phần mực không khớp (cả trang và ô 15 mm kém nhất), số ảnh trong trang PDF. Đọc được PDF, PWG raster và URF. Đạt khi lệch ≤ 0,5 mm và tỉ lệ 100 ± 0,3 %.

# Thử "mọi nút In mở trang In của app" trên Windows

Bản chạy không cần Windows (đầy đủ hơn, vỏ app được giả lập): `cd app && npm run build && node test/print-routes.mjs`.

`routes-cdp.mjs` thử lại các lối In chính trên app thật qua cổng gỡ lỗi của WebView2: nút In ở cửa sổ PDF, nút In trên thanh công cụ của trình soạn Văn bản (ONLYOFFICE), nút In của Trình chiếu, `Ctrl+P`. Không in ra giấy và không mở hộp thoại nào; lối In nào còn gọi hộp thoại in của trình duyệt thì script chặn lại và báo FAIL.

1. Đóng app đang chạy, mở lại với cổng gỡ lỗi: `set WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333` rồi chạy `GreenLightOffice.exe`.
2. `node routes-cdp.mjs --port 9333 --app <...\src\app> --pw <thư mục có node_modules\playwright-core> --out <thư mục ảnh>`: 16 bước, mỗi bước một dòng PASS / FAIL / BO QUA.
3. Bước "shim.js moi da duoc nap" hỏng nghĩa là WebView2 còn dùng `onlyoffice/gl/shim.js` cũ: nâng `glRev` trong `onlyoffice/version.json` và chạy lại `node onlyoffice/fetch.mjs --platform win`. Khi đó script không bấm nút In của trình soạn, vì shim cũ sẽ mở hộp thoại in thật.

Phải thử bằng tay (script không với tới giao diện gốc của Windows):

- Bấm chuột phải vào chỗ trống trong cửa sổ đang mở một tệp (vd. vùng xám quanh trang PDF), chọn **In** ở menu của WebView2: phải ra trang In của app, không ra hộp thoại in của trình duyệt. Ở Trang chủ thì mục này không làm gì.
- Bấm `Ctrl+P` và `Ctrl+Shift+P` bằng bàn phím thật ở Trang chủ, cửa sổ PDF, Trình chiếu: không lần nào hiện hộp thoại in của trình duyệt / Windows. (Phím gửi qua cổng gỡ lỗi không đi qua phím tắt của trình duyệt nên script chỉ xem được app đã chặn sự kiện.)
- In thử một bài Trình chiếu từ trang In ra máy in thật hoặc "Microsoft Print to PDF", và bấm **Xuất PDF**: mỗi trang chiếu một trang, chữ nét, đủ ảnh và nền.
