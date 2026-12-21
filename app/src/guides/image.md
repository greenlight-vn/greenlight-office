# Hướng dẫn sử dụng GreenLight Image (Xem & Chỉnh sửa Ảnh)

**Định dạng hỗ trợ:** `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.bmp`, `.svg`, `.ico`, `.avif` (xuất lưu dạng PNG, JPEG hoặc WebP).

---

## A. Thao tác trên giao diện

### 1. Xem ảnh & Thu phóng
- Cuộn chuột / dùng thanh công cụ thu phóng (**Phóng to**, **Thu nhỏ**, **Vừa cửa sổ**, **Toàn màn hình**).
- Hỗ trợ hoàn tác/làm lại nhiều bước qua **`Ctrl + Z`** / **`Ctrl + Y`**, nút **Đặt lại (`Reset`)** để quay về ảnh gốc ban đầu, **Lưu (`Ctrl+S`, ghi đè ảnh gốc; có tự động lưu mỗi 2 phút và hỏi lưu khi đóng, xem Hướng dẫn chung)** và **In ảnh** (`Ctrl + P` mở trang In, `F12` mở Lưu Như, `Alt + F` mở thẻ Tệp).

### 2. Công cụ chỉnh sửa cơ bản
- **Sắp xếp (`Arrange`):** Xoay trái `90°`, Xoay phải `90°`, Lật ngang (`Flip Horizontal`), Lật dọc (`Flip Vertical`).
- **Cắt ảnh (`Crop`):** Kéo chọn vùng muốn giữ lại trên ảnh rồi bấm **Áp dụng**.
- **Đổi kích thước (`Resize`):** Nhập chiều rộng (`Width px`) / chiều cao (`Height px`), bật/tắt **Giữ tỉ lệ (`Keep aspect ratio`)** rồi Áp dụng.
- **Điều chỉnh màu (`Corrections`):** Kéo thanh trượt Độ sáng, Tương phản, Độ bão hòa màu, Trắng đen, Nâu cổ (Sepia), Làm mờ, Độ mờ đục.
- **Tách nền (`Remove Background`):**
  - Tách nền trơn tự động (`Auto`) theo ngưỡng sai số màu biên.
  - Chế độ lọc nền giấy giữ nét mực (`Keep Ink`) rất hữu ích khi chụp **chữ ký tay** hoặc **văn bản/hóa đơn** trên nền giấy để chèn vào Word/PDF.
- **Kiểu khung ảnh (`Picture Styles`):** Chọn khung viền bo góc, viền trắng, viền tối hoặc đổ bóng.
- **Chú thích (`Annotate`):** Vẽ trực tiếp chữ, mũi tên, khung chữ nhật, hình tròn lên ảnh để đánh dấu minh họa.

---

## B. Trợ lý AI (`✦ AI`) — Tự thao tác trực tiếp trên ảnh

Khi bấm **`✦ AI`**, ảnh đang mở (cùng tên tệp & kích thước `W × H` px) được gửi kèm để AI quan sát trực tiếp và chỉnh sửa ngay trên canvas:

### Danh sách công cụ AI gọi trực tiếp
- `rotate_image`: Xoay ảnh theo góc bất kỳ (`degrees`, vd `90`, `-90`, `180`).
- `flip_image`: Lật ảnh theo chiều ngang (`horizontal`) hoặc dọc (`vertical`).
- `crop_image`: Cắt ảnh theo tọa độ phần trăm (`x_pct`, `y_pct`, `width_pct`, `height_pct` từ `0` đến `100`).
- `resize_image`: Thay đổi kích thước theo `width`/`height` pixel hoặc hệ số tỉ lệ `scale` (vd `0.5`).
- `adjust_image`: Chỉnh `brightness`, `contrast`, `saturate`, `grayscale`, `sepia`, `blur`, `opacity`.
- `remove_background`: Tách nền tự động (`mode: "auto"`) hoặc giữ nét mực trên nền giấy (`mode: "keep_ink"` — lọc nền trắng cho ảnh chụp chữ ký, biên bản, con dấu).
- `apply_frame`: Áp khung viền ảnh (`Picture Styles`).
- `annotate_image`: Vẽ chú thích (`text`, mũi tên, hình chữ nhật, hình tròn) theo phần trăm tọa độ trên ảnh.
- `reset_image`: Khôi phục lại ảnh gốc ban đầu.

**Lưu ý:** Mọi thao tác do AI thực hiện đều lưu trong lịch sử chỉnh sửa và hoàn tác được bằng `Ctrl + Z`.
