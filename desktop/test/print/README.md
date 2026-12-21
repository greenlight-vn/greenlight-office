# Thử "In nét" (PdfiumPrint.cs) trên Windows

Không in ra giấy: mọi lệnh in ghi ra tệp qua "Microsoft Print to PDF" (PDF) hoặc trình điều khiển máy in thật (tệp .prn).

1. Tạo tệp thử (Linux, cần reportlab, pypdf, Pillow): `python3 make_pdfs.py <thư mục>\pdfs`. Thêm `t13-word-sample.pdf` là một tài liệu Word bất kỳ đã đổi sang PDF (LibreOffice).
2. Thư mục chạy trên Windows: `app\` (GreenLightOffice.exe, các DLL, `GLPdfium.dll`), `pdfs\`, `web.zip` (thư mục `app/dist` đã dựng, dùng cho phần B), cùng ba tệp script ở đây.
3. `powershell -NoProfile -ExecutionPolicy Bypass -File run-tests.ps1 [-RealPrinter "<tên máy in>"]`: 26 ca, kết quả và `log.txt` trong `results\`. Phần B (qua giao diện WebView2 thật, `cdp-test.mjs`) chỉ chạy khi GreenLight Office đang đóng.
4. `node analyze.mjs <thư mục chạy> <thư mục node_modules có pdfjs-dist và @napi-rs/canvas>`: đo từng trang in ra so với trang gốc: khổ giấy, 4 ô vuông 5x5 mm cách mỗi góc 15 mm (vị trí từng góc, tỉ lệ ngang/dọc), độ lệch và phần mực không khớp (cả trang và ô 15 mm kém nhất), số ảnh trong trang PDF. Đọc được PDF, PWG raster và URF. Đạt khi lệch ≤ 0,5 mm và tỉ lệ 100 ± 0,3 %.
