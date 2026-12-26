# Hướng dẫn sử dụng GreenLight Archive (Giải nén & Nén `.zip`, `.rar`)

**Định dạng hỗ trợ:**
- Đọc & giải nén: `.zip`, `.rar` (RAR4 và RAR5). Từ 1.4.27 cửa sổ Archive trong app đọc `.rar` bằng thư viện mã nguồn mở libarchive nên **không mở được tệp `.rar` có mật khẩu**: app báo "Chưa hỗ trợ tệp RAR có mật khẩu". Khi đó hướng dẫn người dùng nhấp chuột phải vào tệp trong Explorer > `GreenLight ZIP` > Giải nén (cách này vẫn hỏi mật khẩu), hoặc nhờ người gửi nén lại thành `.zip`.
- Tạo mới & lưu chỉnh sửa: `.zip` *(file `.rar` mở lên không sửa đè trực tiếp; khi lưu sẽ xuất sang `.zip`)*.

---

## A. Thao tác bên trong ứng dụng (`GreenLight Archive`)

### 1. Xem & giải nén tệp `.zip` / `.rar`
- Mở trực tiếp tệp `.zip` hoặc `.rar` từ Trang chủ / Explorer -> ứng dụng hiển thị cây thư mục kèm Tên, Kích thước, Kiểu tệp, Ngày sửa đổi.
- **Tìm kiếm nhanh:** Nhập từ khóa vào ô **Tìm trong tệp nén (`Search in archive…`)** để lọc tệp.
- **Mở xem nhanh một tệp:** Nhấp đúp lên tệp bên trong kho nén (nếu là Word, Excel, PowerPoint, PDF, Ảnh, Text... GreenLight Office sẽ mở thẳng thành một thẻ mới mà không cần tự giải nén thủ công).
- **Giải nén:** Bấm **Giải nén các mục đã chọn (`Extract Selected`)** hoặc **Giải nén tất cả (`Extract All`)** để lưu ra thư mục trên máy.

### 2. Tạo mới & đóng gói tệp `.zip`
- Ở Trang chủ chọn tạo mới tệp nén `.zip`, hoặc mở một tệp nén có sẵn.
- Bấm **Thêm tệp (`Add Files`)**, **Thêm thư mục (`Add Folder`)** hoặc kéo thả tệp từ ngoài vào danh sách.
- Có thể chọn **Xóa** các mục không cần thiết trong danh sách.
- Bấm **Lưu `.zip` (`Ctrl + S`)** để ghi đè tệp `.zip` gốc (tệp mới hoặc tệp `.rar` thì hỏi nơi lưu bản `.zip`). Thay đổi chưa lưu được tự động lưu mỗi 2 phút vào thư mục tạm; đóng tệp hoặc đóng app sẽ hỏi Lưu / Không lưu / Hủy (xem Hướng dẫn chung).

---

## B. Menu chuột phải Windows Explorer (`GreenLight ZIP`)

Trên bản Windows Desktop đã đăng ký liên kết tệp, bạn có thể thao tác nhanh như WinRAR ngay ngoài màn hình/thư mục Explorer (app Linux chưa có menu này, hãy mở tệp nén bằng app):
- **Khi nhấp chuột phải vào tệp `.zip` hoặc `.rar`** -> vào mục **`GreenLight ZIP`**:
  - `Giải nén tại đây (Extract Here)`
  - `Giải nén vào thư mục riêng` (tự tạo thư mục trùng tên tệp nén)
  - `Giải nén đến… (Extract files…)` (chọn thư mục đích tùy ý)
  - *(Nếu tệp có mật khẩu, hộp thoại nhập mật khẩu sẽ hiện ra tự động).*
- **Khi nhấp chuột phải vào tệp hoặc thư mục bất kỳ:**
  - `Nén thành tệp .zip` (tạo ngay file `.zip` cùng thư mục)
  - `Nén thành .zip vào vị trí khác…`

---

## C. Hỗ trợ từ Trợ lý AI (`✦ AI`)
- Giao diện Archive hiện không có khung AI riêng gắn trên tab nén/giải nén; nếu bạn cần hỏi cách giải nén, nén file hoặc xử lý mật khẩu `.rar`, AI ở bất kỳ tab nào đều có thể tra cứu hướng dẫn này để chỉ dẫn từng bước chính xác.
