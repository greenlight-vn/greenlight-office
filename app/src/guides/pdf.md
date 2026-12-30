# Hướng dẫn sử dụng GreenLight PDF

**Định dạng hỗ trợ:** `.pdf`

---

## A. Thao tác trên giao diện

### 1. Xem & điều hướng trang
- Cuộn dọc để xem toàn bộ các trang PDF sắc nét qua `pdf.js`.
- Thanh trạng thái phía dưới hiện **`Trang X / Y`** (trang đang xem trên tổng số trang), tự cập nhật khi cuộn. Bấm vào số trang, gõ số khác rồi nhấn **`Enter`** để nhảy thẳng tới trang đó (`Esc` để bỏ).
- Dùng thanh thu phóng **`ZoomBar`** ở góc dưới bên phải để phóng to / thu nhỏ / vừa trang.
- Mục `Tệp > Xuất PDF` mờ đi vì tệp đang mở đã là PDF; muốn lưu thêm một bản thì dùng `Tệp > Lưu Như`.
- Có thể **bôi đen và sao chép văn bản** trực tiếp trên các trang PDF có lớp chữ (`TextLayer`).
- **PDF quét (scan):** các trang là ảnh quét đen trắng (nén CCITT/JBIG2, thường từ máy quét ScanSnap, máy photocopy) và ảnh JPEG 2000 đều hiển thị, in được, kể cả khi ngoại tuyến. Trang quét không có lớp chữ nên không bôi đen/sao chép chữ được.

### 2. Chỉnh sửa PDF tại chỗ (Trang chủ)
- **Xoay trái / Xoay phải (`90°`):** Xoay toàn bộ các trang PDF tại chỗ; hỗ trợ `Ctrl + Z` / `Ctrl + Y` để hoàn tác / làm lại.
- **Đánh dấu (`Highlight`):** Chọn màu bút nhớ rồi kéo bôi trực tiếp lên dòng chữ (hoặc kéo khung vùng trên trang scan) để đánh dấu màu.
- **Tẩy đánh dấu (`Erase`):** Chọn công cụ Tẩy rồi nhấp vào vùng đã tô màu để xóa.
- **Gộp nhiều tệp PDF (`Gộp PDF`):** Chọn thêm nhiều tệp PDF, dùng mũi tên lên/xuống để sắp xếp thứ tự các tệp, bấm **`Tạo bản sao`** để mở thành thẻ PDF mới rồi nhấn `Ctrl + S` để lưu.

### 3. Chỉnh sửa nội dung PDF (thẻ `Chỉnh sửa`)
Mọi thay đổi hiện ngay trên trang, chỉ ghi vào tệp khi **Lưu** (`Ctrl + S`); `Ctrl + Z` / `Ctrl + Y` hoàn tác / làm lại từng bước.
- **Thêm chữ:** bấm `Thêm chữ`, bấm vào chỗ muốn thêm trên trang rồi gõ (gõ được tiếng Việt có dấu, `Enter` để xuống dòng). Bấm ra ngoài để xong. Cụm **Kiểu chữ** chọn phông (Arimo giống Arial, Tinos giống Times New Roman), cỡ chữ, đậm, nghiêng, màu; chọn một hộp chữ rồi đổi kiểu thì hộp đó đổi theo.
- **Sửa chữ có sẵn:** bấm `Sửa chữ` rồi bấm vào một dòng chữ trên trang. Dòng cũ được che bằng màu nền, chữ mới đặt đúng vị trí, cỡ và màu cũ để gõ lại. Sửa theo từng dòng (đoạn văn không tự dàn lại), nét chữ có thể hơi khác vì dùng phông Arimo/Tinos thay cho phông gốc. Trang quét (scan) không có chữ để sửa: dùng `Xóa vùng` rồi `Thêm chữ`.
- **Thêm ảnh:** bấm `Thêm ảnh`, chọn tệp PNG/JPG/WebP/BMP (logo, con dấu, chữ ký tay; PNG nền trong suốt được giữ nguyên). Kéo để di chuyển, kéo ô vuông ở góc dưới phải để đổi kích thước.
- **Xóa vùng:** bấm `Xóa vùng` rồi kéo khung quanh nội dung cần xóa, hoặc bấm vào một dòng chữ. Vùng đó được che bằng màu nền của trang. **Lưu ý:** nội dung bị che vẫn còn trong tệp (vẫn tìm, chép được); muốn xóa hẳn (thông tin mật) thì bấm thêm `Trang thành ảnh`.
- **Chọn / di chuyển / bỏ:** bấm vào chữ, ảnh hoặc vùng che vừa thêm để chọn; kéo để di chuyển, phím mũi tên dịch từng chút (`Shift` dịch nhanh); bấm đúp vào hộp chữ để sửa lại; phím `Delete`, nút `×` hoặc `Bỏ đối tượng` để bỏ. Sau khi đã Lưu, các đối tượng trở thành nội dung của trang (muốn sửa tiếp thì dùng `Sửa chữ` / `Xóa vùng`).
- **Trang:** `Xóa trang` (trang đang xem), `Chèn trang trắng` (sau trang đang xem), `Lên trước` / `Xuống sau` (đổi thứ tự trang), `Trang thành ảnh` (đổi trang đang xem thành ảnh 200 dpi: nội dung bị che mất hẳn, chữ trên trang đó không chọn được nữa).
- **Giới hạn:** không sửa được tệp có mật khẩu. Tệp đã ký số: lưu bản chỉnh sửa sẽ làm chữ ký cũ mất hiệu lực (app có cảnh báo), nên giữ bản gốc. Hộp chữ thêm vào không tự xuống dòng.

### 4. Ký số PDF bằng USB Token (trên app Desktop Windows)
- App Linux chưa ký số được bằng USB Token, chỉ xem và kiểm tra chữ ký có sẵn trong PDF.
- Khi mở tệp PDF đã có chữ ký số sẵn, thanh thông báo sẽ hiển thị danh sách người ký, thời gian ký, đơn vị cấp và trạng thái **hợp lệ / không hợp lệ / thay đổi sau khi ký**.
- Để ký số mới:
  1. Bấm công cụ **Ký số** trên thanh công cụ.
  2. **Bước 1/2:** Kéo khung tại vị trí muốn đặt chữ ký trên trang PDF (hoặc nhấp 1 lần để đặt khung mặc định `180 × 60 pt`).
  3. **Bước 2/2:** Chọn chứng thư số đọc từ USB Token trong hộp thoại, nhập mã **PIN** và bấm Ký.
  4. Tệp PDF sau khi ký được lưu chuẩn CMS/PKCS#7 giữ nguyên chữ ký số.

### 5. Lưu, Chia sẻ & In ấn
- `Ctrl + S`: Lưu thay đổi (chỉnh sửa, đánh dấu, xoay trang) đè lên tệp `.pdf` gốc (hoặc chọn `Lưu thành` trong thẻ `Tệp`). Thay đổi chưa lưu được tự động lưu mỗi 2 phút vào thư mục tạm; đóng tệp hoặc đóng app sẽ hỏi Lưu / Không lưu / Hủy (xem Hướng dẫn chung).
- `Ctrl + P` (hoặc `Ctrl + F2`) hoặc nút In: mở trang In của thẻ Tệp để Chọn máy in vật lý, số bản, in 2 mặt, nhiều trang/tờ (`Printing Preferences` ngay trong app). Dưới khung xem trước có **`‹ Trang X / Y ›`**: cho biết đang xem trang nào của bản in; bấm `‹` / `›` hoặc gõ số trang rồi `Enter` để chuyển trang. App dùng **In mặc định**: tệp PDF đi thẳng tới máy in, chữ và đường kẻ sắc nét, đúng 100% kích thước. PDF đã ký số và biểu mẫu đã điền vẫn in được bằng In mặc định (như Chrome). PDF có ô biểu mẫu không có hình hiển thị sẵn, các trang khác khổ giấy, hoặc khi đổi khổ / hướng / lề / số trang mỗi tờ thì app tự in bằng **In tương thích** (ảnh trang 600 dpi) và ghi lý do dưới nút In. Đổi giữa In mặc định và In tương thích ở `Tệp > Tùy chọn > Chế độ in` (trang In không có nút này). Nút In trên thanh Truy nhập Nhanh và nút In ở thẻ Trang đầu cũng mở trang In này (không mở hộp thoại in của hệ thống); muốn dùng hộp thoại in của Windows thì bấm **In bằng hộp thoại của hệ thống…** dưới ô Máy in.

---

## B. Sử dụng AI với tệp PDF

- Việc chỉnh sửa PDF (thêm/sửa chữ, thêm ảnh, xóa vùng, thao tác trang) làm bằng tay trên thẻ `Chỉnh sửa`; tệp PDF **không có khung AI sửa trực tiếp lên nội dung**. Khi người dùng hỏi cách sửa PDF, hãy hướng dẫn theo mục A.3.
- Nếu bạn muốn **AI đọc, tóm tắt, dịch, trích xuất bảng hoặc tạo tài liệu/slide từ file PDF**:
  1. Mở một thẻ **Word**, **Excel** hoặc **PowerPoint** (hoặc tạo tài liệu mới).
  2. Bấm **`✦ AI`** rồi kéo thả tệp `.pdf` (hoặc bấm nút **`📎 Đính kèm`**) vào khung chat AI.
  3. Yêu cầu AI xử lý (vd: *"Trích xuất bảng trong file PDF đính kèm vào Excel"* hoặc *"Tạo 6 slide tóm tắt file PDF này"*), AI sẽ tự động viết thẳng kết quả vào tài liệu đang mở.
