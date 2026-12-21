# Thư mục tài liệu hướng dẫn theo từng phân hệ (GreenLight Office)

Các tệp hướng dẫn chi tiết được đặt tại `app/src/guides/*.md` và nạp trực tiếp qua [aiGuides.ts](../../app/src/aiGuides.ts) (công cụ `read_app_guide` trong `AiPanel.tsx`), giúp cả người dùng đọc trực tiếp lẫn Trợ lý AI tra cứu cách thao tác và tự thực hiện lệnh trên từng loại tệp:

| Phân hệ | Tệp nguồn | Nội dung chính |
|---|---|---|
| **Word (Document)** | [word.md](../../app/src/guides/word.md) | Định dạng `.docx`/`.txt`/`.doc`, các tab Ribbon, BlockMenu (`⋮⋮`), phím tắt và 10 công cụ AI sửa tài liệu & Header/Footer |
| **Excel (Spreadsheet)** | [excel.md](../../app/src/guides/excel.md) | Định dạng `.xlsx`/`.xls`/`.ods`/`.csv`, thanh công thức `fx`, quản lý sheet, phím tắt và 5 công cụ AI đọc/ghi công thức |
| **PowerPoint (Presentation)** | [slides.md](../../app/src/guides/slides.md) | 8 tab Ribbon, menu chuột phải slide, hiệu ứng chuyển trang/hoạt ảnh, nút tương tác, âm thanh Web Audio và 13 công cụ AI |
| **PDF** | [pdf.md](../../app/src/guides/pdf.md) | Điều hướng, xoay, chỉnh sửa (thêm/sửa chữ, thêm ảnh, xóa vùng, thao tác trang), đánh dấu màu, gộp PDF, ký số USB Token (CMS/PKCS#7) và cách đính kèm PDF cho AI |
| **Image (Ảnh)** | [image.md](../../app/src/guides/image.md) | Xoay, lật, cắt, đổi kích thước, chỉnh màu, tách nền (`auto`/`keep_ink`), khung ảnh, chú thích và 9 công cụ AI |
| **Archive (`.zip` / `.rar`)** | [archive.md](../../app/src/guides/archive.md) | Xem cây thư mục, giải nén có mật khẩu, đóng gói `.zip` trong app và menu chuột phải Explorer `GreenLight ZIP` |
| **Hướng dẫn chung** | [general.md](../../app/src/guides/general.md) | Thanh tiêu đề, Giao diện (Themes), Ngôn ngữ `VI`/`EN`, Token AI & API Key, In ấn, Cập nhật & Offline |
