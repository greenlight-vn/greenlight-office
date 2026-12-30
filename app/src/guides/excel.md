# Hướng dẫn sử dụng GreenLight Spreadsheet (Excel)

**Định dạng hỗ trợ:** `.xlsx`, `.xlsm`, `.xlsb`, `.xls`, `.xlt`, `.xltx`, `.ods`, `.csv`, `.tsv` (các định dạng cũ khi lưu sẽ lưu thành `.xlsx` hoặc xuất `.csv`/`.pdf`). Tệp `.xls`/`.xlt` (Excel 97-2003), `.xlsb`, `.ods` được tự chuyển sang `.xlsx` qua máy chủ GreenLight khi mở để giữ đủ định dạng (xem mục 4).

---

## A. Thao tác trên giao diện

### 1. Các thẻ (Tab) trên thanh Ribbon
- **Tệp (File):** Thông tin bảng tính, Mở tệp, Lưu (`Ctrl+S`), Lưu thành (`.xlsx`, `.csv`, `.pdf`), **Xuất PDF** (một lần bấm, hỏi nơi lưu; co giãn và hướng giấy theo lựa chọn gần nhất ở trang In, mặc định vừa mọi cột trên một trang), In (`Ctrl+P` — hỗ trợ thiết lập vùng in & khổ trang cho bảng tính; mặc định dùng In mặc định: PDF của bảng tính đi thẳng tới máy in nên chữ sắc nét; đổi lề, khổ giấy hoặc số trang mỗi tờ thì app tự dùng In tương thích (ảnh 600 dpi), đổi hẳn sang In tương thích ở Tệp > Tùy chọn > Chế độ in), Đóng tệp, Tùy chọn.
- **Trang chủ (Home):** Nút **Dán** (bấm phần biểu tượng để dán ngay, bấm mũi tên ▾ bên cạnh để chọn kiểu dán, xem mục 5), Hoàn tác/Làm lại, Phông/Cỡ chữ, Đậm/Nghiêng/Gạch chân, Màu chữ & Màu nền ô, Kẻ khung viền ô, Căn lề ngang/dọc, Xuống dòng trong ô (`Wrap Text`), Gộp ô (`Merge`), Định dạng số (`#,##0`, `0.00%`, tiền tệ, ngày `dd/mm/yyyy`), Dọn ô.
- **Chèn (Insert):** Thêm hàng, thêm cột, chèn trang tính (Sheet) mới, Đầu trang & Chân trang khi in.
- **Bố cục trang (Page Layout):** Hướng trang In (Dọc / Ngang), khổ giấy, thu gọn trang in vừa chiều rộng/chiều cao.
- **Công thức (Formulas):** Thanh công thức (`fx`), chèn nhanh `SUM`, `AVERAGE`, `COUNT`, `MAX`, `MIN`, `IF`, `VLOOKUP`, `XLOOKUP`, `ROUND`, `TEXT`...
- **Dữ liệu (Data):** nhóm **Sắp xếp & Lọc** (Sắp xếp A→Z / Z→A, Sắp xếp tùy chỉnh, Lọc `Filter`, Xóa lọc, Áp dụng lại), Cố định dòng/cột tiêu đề (`Freeze Panes`). Thẻ Trang chủ cũng có nút thả xuống **Sắp xếp & Lọc**; menu chuột phải có **Tạo bộ lọc / Bỏ bộ lọc**.
- **Xem lại (Review) & Xem (View):** Đường lưới, thu phóng (`ZoomBar`: một thanh duy nhất ở góc dưới bên phải thanh trạng thái, cùng chỗ với Word; `Ctrl` + cuộn chuột cũng thu phóng), xem trước khi in.

### 2. Thanh công thức & Quản lý Sheet
- Ô **Hộp tên** hiển thị tọa độ ô đang chọn (vd `B2`), ô `fx` hiển thị công thức thật (`=SUM(B2:B10)`) hoặc giá trị.
- Phía dưới lưới là **Thanh tab Sheet** để chuyển đổi qua lại, thêm, đổi tên hoặc sắp xếp các trang tính.
- Thanh trạng thái hiển thị số sheet và vùng dữ liệu đang dùng (`Used range`).

**Gõ công thức kiểu Excel Việt Nam:**
- Đối số cách nhau bằng dấu `;` hoặc dấu `,` đều được: `=ROUND(A1;0)` và `=ROUND(A1,0)` như nhau, áp dụng cho mọi hàm. Tên hàm gõ chữ thường cũng được.
- Khi dùng dấu `;`, số thập phân viết bằng dấu phẩy: `=ROUND(1234,567;2)`. Ngoài hàm cũng viết được dấu phẩy khi giao diện là tiếng Việt: `=A1*1,1`.
- Không trộn hai kiểu trong một công thức: `=SUM(1,5,A1;B1)` không rõ `1,5` là một số hay hai số nên ô báo lỗi. Không có dấu `;` thì `=SUM(1,5)` là cộng 1 và 5.
- Nhấn `Enter` xong, công thức được ghi lại theo kiểu gốc (`=ROUND(1234.567,2)`) để mở bằng Excel, WPS trên máy nào cũng đúng. Tệp cũ lỡ lưu công thức có dấu `;` được sửa khi mở.
- Bản 1.4.51 trở về trước chỉ nhận dấu `,`: gõ `=ROUND(A1;0)` ra `#N/A` hoặc `#NAME?`. Cách làm trên bản cũ: thay `;` bằng `,`.
- Mở ô có công thức để sửa (`F2`, nhấp đúp, thanh công thức) ở giao diện tiếng Việt: công thức hiện kiểu Việt Nam, `=ROUND(1234,567;2)`. Giao diện tiếng Anh hiện dấu `,`.

**Số viết theo chuẩn Việt Nam** (dấu phẩy là phần thập phân, dấu chấm ngăn hàng nghìn; mặc định, không cần cài đặt gì):
- Ô hiện `2,5` và `1.234,50`; thanh trạng thái (Tổng, Trung bình), bản in, PDF và chữ sao chép sang ứng dụng khác cũng vậy. Số lẻ dài hơn cột được làm tròn khi hiện, giá trị trong ô không đổi; kéo rộng cột để thấy đủ.
- Gõ hoặc dán số vào ô:

| Gõ | Ô nhận | Vì sao |
|---|---|---|
| `2,5` | 2,5 | dấu phẩy là thập phân |
| `1.500` | 1500 | dấu chấm trước đúng ba chữ số là hàng nghìn |
| `12.5`, `0.125`, `1234.567` | 12,5; 0,125; 1234,567 | dấu chấm không thể là hàng nghìn nên hiểu là thập phân |
| `1.234,5` hoặc `1,234.5` | 1234,5 | dấu đứng sau cùng là thập phân |
| `1.2.3` | chữ `1.2.3` | không phải số |

- Muốn nhập một phẩy năm trăm thì gõ `1,5` hoặc `1,500`, không gõ `1.500`.
- Tệp lưu ra vẫn chứa số thật: Excel, WPS trên máy khác hiện theo vùng của máy đó.
- Chưa theo kiểu Việt Nam: chữ do công thức ghép ra (`="Tổng: "&A1`, `TEXT`, `FIXED`) và danh sách giá trị trong bảng Lọc của ô định dạng Chung, vẫn dùng dấu chấm thập phân.

**Hàm làm tròn** (ví dụ với `A1` = 1234,567):
| Hàm | Dùng để | Ví dụ |
|---|---|---|
| `ROUND(số; chữ_số)` | Làm tròn thường; số âm để tròn chục, trăm, nghìn | `=ROUND(A1;0)` = 1235, `=ROUND(A1;-2)` = 1200 |
| `ROUNDUP` / `ROUNDDOWN` | Luôn làm tròn lên / xuống (theo độ lớn) | `=ROUNDUP(A1;-1)` = 1240, `=ROUNDDOWN(A1;-1)` = 1230 |
| `MROUND(số; bội_số)` | Tròn tới bội số gần nhất, vd tròn 500 đồng | `=MROUND(A1;500)` = 1000 |
| `CEILING` / `FLOOR` (và `CEILING.MATH`, `FLOOR.MATH`) | Tròn lên / xuống tới bội số | `=CEILING(A1;500)` = 1500, `=FLOOR(A1;500)` = 1000 |
| `INT` / `TRUNC` | Lấy phần nguyên / cắt bỏ phần lẻ (khác nhau ở số âm) | `=INT(-8,9)` = -9, `=TRUNC(-8,9;0)` = -8 |
| `EVEN` / `ODD` | Tròn lên số chẵn / số lẻ | `=EVEN(3)` = 4 |
| `QUOTIENT` / `MOD` | Thương nguyên / số dư | `=MOD(10;3)` = 1 |

- Hàm gõ thiếu đối số chỉ làm ô đó báo lỗi (`#N/A`, `#VALUE!`), các ô khác vẫn tính.

### 3. Lọc & sắp xếp theo cột (giống WPS/Excel)
- Chọn một ô trong bảng rồi bấm **Lọc** (thẻ Dữ liệu): hàng tiêu đề hiện nút ▾ ở góc phải mỗi ô (nút đè lên ô, chữ tiêu đề không bị đẩy xuống dòng). Bấm lại **Lọc** để bỏ bộ lọc; **Xóa lọc** chỉ xóa điều kiện, giữ nút ▾.
- Bấm ▾ ở một cột để mở bảng lọc:
  - Hàng nút trên cùng: **Tăng dần**, **Giảm dần** (sắp xếp các hàng dữ liệu theo cột này, hàng tiêu đề giữ nguyên, hàng đang bị lọc ẩn không bị xáo trộn) và **Theo màu ▾**: chọn một **Màu nền ô** hoặc **Màu Phông** có trong cột để đưa các hàng có màu đó lên đầu (cột không có ô tô màu sẽ báo "Cột này không có ô tô màu").
  - Các thẻ **Theo giá trị / Theo màu sắc / Theo điều kiện**: lọc theo danh sách giá trị (có ô tìm kiếm), theo màu nền/màu chữ, hoặc theo điều kiện (Bằng, Không bằng, Lớn hơn, Nhỏ hơn, Giữa, Văn bản chứa, bắt đầu với…, kết hợp và/hoặc; dùng `*` thay nhiều ký tự, `?` thay một ký tự).
  - Dòng **Chọn tất cả (đã chọn/tổng) | Đảo chọn**: Đảo chọn đổi các mục đang tích thành bỏ tích và ngược lại. Bên phải có **Tên ↑/↓** và **Số lượng ↓/↑** để sắp danh sách giá trị theo tên hoặc theo số lần xuất hiện (bấm lần nữa để đảo chiều). Mục **(Trống)** là các ô rỗng. Cột ngày được nhóm theo Năm → Tháng → Ngày.
  - **Xác nhận** áp dụng, **Hủy bỏ** đóng bảng, **Xóa lọc** bỏ điều kiện của cột này. Điều kiện lọc và các hàng đang bị ẩn được giữ khi lưu `.xlsx`.
- Mọi thao tác lọc/sắp xếp đều hoàn tác được bằng `Ctrl + Z`.

**Bảng tính mới:** phông mặc định Times New Roman cỡ 12 (cả trang tính thêm sau), khổ in A4, lề in trên 2 cm, dưới 2 cm, trái 3 cm, phải 2 cm như Nghị định 30/2020/NĐ-CP. Tệp có sẵn giữ phông và lề của tệp.

### 4. Mở & lưu tệp Excel giữ nguyên định dạng gốc
Khi mở `.xlsx`/`.xlsm`, ứng dụng hiển thị gần đúng như Excel/WPS:
- **Định dạng ô:** kẻ khung viền (mảnh, đậm, nét đứt, đôi, màu viền, đường chéo), màu nền ô (kể cả màu theme có độ sáng/tối), phông chữ (tên, cỡ, đậm, nghiêng, gạch chân, gạch ngang, màu, chỉ số trên/dưới), căn ngang/dọc, xuống dòng trong ô, co chữ vừa ô, xoay chữ & chữ dọc, thụt lề, định dạng số.
- **Định dạng của cả cột / cả hàng:** ô nhập thêm vào cột hoặc hàng đã định dạng sẵn giữ đủ phông, cỡ chữ, căn lề khi lưu. Tới bản 1.4.47 có lỗi: ô ngày, phần trăm hoặc ô vừa tô màu, kẻ viền trong cột như vậy bị về phông mặc định khi mở lại tệp. Tệp đã bị từ trước không tự hồi lại: sao chép một ô còn đúng, chọn các ô bị lỗi, chuột phải > **Dán đặc biệt** > **Định dạng**, rồi lưu.
- Ô trống có viền/nền vẫn giữ viền/nền; kiểu áp cho cả hàng/cột cũng được giữ.
- **Bố cục:** ô gộp, độ rộng cột theo phông mặc định của tệp (vd Times New Roman 12), chiều cao hàng, hàng/cột ẩn, cố định dòng/cột (`Freeze Panes`), ẩn đường lưới, màu thẻ trang tính, trang tính ẩn.
- **Định dạng có điều kiện:** so sánh số, công thức, chứa chữ, trùng/duy nhất, top/bottom, trên/dưới trung bình, thang màu (Color Scale), thanh dữ liệu (Data Bar).
- **Xác thực dữ liệu:** danh sách thả xuống, số nguyên/thập phân/ngày/độ dài chữ, công thức tùy chỉnh, thông báo lỗi.
- **Ghi chú ô** hiện thành bình luận (tam giác đỏ góc ô).
- **Bộ lọc (AutoFilter):** giữ vùng lọc và điều kiện lọc của từng cột (danh sách giá trị, ô trống, điều kiện, lọc theo màu), các hàng đang bị ẩn do lọc; bộ lọc nằm trong Table của Excel/WPS cũng được đọc.
- **Ngày tháng:** ô định dạng ngày mặc định của Excel hiện `dd/mm/yyyy` khi dùng tiếng Việt (không còn hiện số như `46106`).
- **Chiều cao hàng:** hàng có ô xuống dòng mà tệp không lưu chiều cao cố định sẽ tự giãn cho đủ chữ, không bị chồng lên hàng dưới.
- **Chữ nhiều kiểu trong cùng một ô:** mỗi đoạn giữ phông, cỡ, đậm/nghiêng, màu riêng (vd ô tiêu đề có tên công ty đỏ đậm, địa chỉ và số điện thoại xanh nhỏ ở dòng dưới).
- **Hình ảnh** đặt trong ô (ảnh sản phẩm ở báo giá); ảnh rộng hoặc cao dưới 1 điểm ảnh (Excel/WPS cũng không hiện) được bỏ qua. Trang đang mở nạp ảnh trước.
- **Sửa ảnh trên trang tính:** bấm vào ảnh rồi chọn **Cắt xén**, **Loại bỏ Nền**, **Ghi chú lên Ảnh** hoặc **Sửa Ảnh** ở thanh Công cụ Ảnh. Phần sửa ảnh hiện ngay trên trang đang mở (không mở hộp thoại): công cụ ở cột bên trái, tùy chọn ở thanh ngang; bấm **Xong** để về lại trang tính. Ctrl+Z trả lại ảnh trước khi sửa.
- **Tệp `.xls` (Excel 97-2003), `.xlt`, `.xlsb`, `.ods`:** khi mở, ứng dụng chuyển tệp sang `.xlsx` ngay trên máy bằng bộ chuyển cài sẵn (chế độ Ngoại tuyến, mặc định) hoặc gửi tới máy chủ GreenLight (chế độ Trực tuyến; đổi ở Tệp → Tùy chọn → Chuyển đổi định dạng), rồi mở như `.xlsx` nên giữ đủ màu nền, màu chữ, phông, cỡ chữ, kẻ khung, căn lề, ô gộp, xuống dòng, hình ảnh, trang tính ẩn và định dạng số giống WPS/Excel. Nếu chuyển không thành công (lỗi bộ chuyển, hoặc không kết nối được máy chủ ở chế độ Trực tuyến), tệp vẫn mở trực tiếp nhưng chỉ có chữ, số và độ rộng cột (thiếu màu, khung, hình; cột số hẹp có thể hiện `#####`) và có thông báo. Khi lưu, tệp được lưu thành `.xlsx`.
- **Tệp nhiều công thức (hàng chục nghìn ô, SUMIFS / INDEX-MATCH theo tên vùng):** bảng tính hiện ra và dùng được ngay với giá trị đã lưu trong tệp; công thức được tính lại ở luồng phụ (chạy nền), giá trị mới tự cập nhật khi tính xong. Khi sửa một ô, các ô công thức phụ thuộc cũng được tính lại ở nền nên vẫn gõ, cuộn bình thường; với tệp rất lớn có thể mất vài chục giây mới thấy số mới. Tên vùng (Name Manager) được nạp cùng lúc với tệp. Tệp vừa mở không bị đánh dấu "đã sửa" chỉ vì công thức được tính lại. Nếu lưu khi công thức còn đang tính, tệp được đánh dấu để Excel/WPS tự tính lại toàn bộ khi mở.
- **Quy tắc định dạng có điều kiện dùng hàm `_xludf.*`** (hàm Excel/WPS không biết, hay gặp ở tệp xuất từ Google Trang tính, vd `_xludf.ISFORMULA(A3)`): Excel/WPS báo `#NAME?` nên không bao giờ tô màu; ứng dụng cũng không tính các quy tắc này (tránh làm chậm và ghi nhầm số 0 vào ô trống) nhưng vẫn giữ nguyên chúng khi lưu tệp.
Khi **Lưu `.xlsx`**, mọi định dạng trên (kể cả bộ lọc, chiều cao hàng mặc định và chữ nhiều kiểu trong ô) được ghi lại để mở lại trong Excel/WPS vẫn đúng như cũ.
Chưa hỗ trợ: biểu đồ, bảng Pivot, Table có kiểu, nhóm hàng/cột (outline), bộ biểu tượng (Icon Set) của định dạng có điều kiện.

### 5. Dán đặc biệt, Ẩn / Bỏ ẩn hàng cột (giống Microsoft Excel)
**Dán đặc biệt:** sao chép vùng ô (`Ctrl + C`), chọn ô đích, rồi dùng một trong các cách:
- **Chuột phải:** hàng nút **Tùy chọn dán** gồm Dán, Giá trị, Công thức, Chuyển hàng thành cột, Định dạng, Dán liên kết. Trỏ vào **Dán đặc biệt ›** để mở bảng nút đầy đủ, trỏ vào nút nào thì tên kiểu dán hiện ở dòng dưới.
- **Trang chủ > Dán ▾:** cùng bảng nút đó.
- **`Ctrl + Alt + V`:** hộp thoại Dán đặc biệt. **`Ctrl + Shift + V`:** dán giá trị ngay.
- **Dán sang tệp khác** (thẻ khác hoặc cửa sổ khác của ứng dụng) giống dán trong cùng tệp: giữ đủ số thật, công thức, phông, cỡ chữ, định dạng số (tiền, kế toán, ngày, phần trăm), màu, viền, ô gộp. Công thức trỏ sang trang tính khác, tên vùng hoặc bảng của tệp gốc thì dán thành kết quả. Công thức còn lại tính theo ô ở nơi dán như Excel: chép riêng ô tổng `=SUM(...)` mà muốn giữ con số thì dùng **Giá trị và định dạng gốc**. Định dạng có điều kiện và Xác thực Dữ liệu không đi theo sang tệp khác. Tới bản 1.4.49 có lỗi: dán sang tệp khác thì ô tiền có thể thành chữ, mất định dạng số. Ô đã dán hỏng từ trước phải chép và dán lại.
- **Dán từ Văn bản (Word) của ứng dụng:** mỗi đoạn văn vào một hàng, bảng vào đúng từng ô, giữ phông, cỡ chữ (cả cỡ lẻ như 11,5), đậm, nghiêng, gạch chân, màu, viền. Số viết kiểu Việt Nam (`1.234,50`, `1.500.000 ₫`, `12,5%`) và ngày `28/12/2026` thành số thật, tính toán được. Mã có số 0 ở đầu (`0987`), dãy dài hơn 11 chữ số và số viết kiểu `1234.5` giữ là chữ. Dấu chấm tròn, số thứ tự của danh sách và ảnh không đi theo. Số hiện `#######` là do cột hẹp: kéo rộng cột.
- **Ô chép từ ứng dụng khác (Microsoft Excel, trang web):** `Ctrl + Shift + V` vẫn dán giá trị ngay. Với các nút và hộp thoại, trên bản cài Windows chọn kiểu dán xong sẽ hiện dòng nhắc, bấm thêm `Ctrl + V` để dán theo kiểu đó (`Esc` hoặc bấm chuột chỗ khác để bỏ). Ô chép ngay trong ứng dụng thì dán luôn, trừ khi vừa chuyển sang cửa sổ khác rồi quay lại.

Các kiểu dán:
- **Dán (Tất cả)**, **Công thức**, **Công thức và định dạng số**, **Không viền** (giữ viền sẵn có ở nơi dán), **Giữ độ rộng cột gốc**, **Chuyển hàng thành cột** (hàng đổi thành cột và ngược lại, công thức đổi tham chiếu theo).
- **Giá trị** (công thức thành số, mã có số 0 đứng đầu như `0123` giữ nguyên), **Giá trị và định dạng số**, **Giá trị và định dạng gốc**.
- **Định dạng**, **Dán liên kết** (ghi `=A1` trỏ về ô gốc, chỉ trong cùng một tệp), **Độ rộng cột**, **Xác thực Dữ liệu**.
- Trong hộp thoại còn có **Phép tính** (Cộng, Trừ, Nhân, Chia số đang có ở ô đích với số vừa chép; ô chữ giữ nguyên), **Bỏ qua ô trống** và **Chuyển hàng thành cột**. Mẹo: chép ô có số `1`, chọn vùng số đang bị lưu dạng chữ, Dán đặc biệt > Giá trị + Nhân để đổi thành số.
- Vùng đã **Cắt** (`Ctrl + X`) chỉ dán thường được, không dùng được Dán đặc biệt. Mỗi lần dán hoàn tác bằng một lần `Ctrl + Z`.

**Ẩn / Bỏ ẩn:**
- Chọn hàng (bấm số hàng, kéo để chọn nhiều hàng) hoặc cột (bấm chữ cột), chuột phải > **Ẩn**. Đang chọn ô thì dùng chuột phải > **Ẩn / Bỏ ẩn ›** > Ẩn Hàng, Ẩn Cột, Bỏ ẩn Hàng, Bỏ ẩn Cột.
- Hiện lại: chọn cả hàng (cột) ở hai bên chỗ đang ẩn, hoặc chỉ hàng (cột) nằm sát chỗ ẩn, rồi chuột phải > **Bỏ ẩn**. Mục này mờ đi khi quanh vùng chọn không có gì đang ẩn. Muốn hiện lại tất cả: bấm ô góc trên bên trái của lưới (chọn cả trang tính) rồi Bỏ ẩn.
- Phím tắt: `Ctrl + 9` ẩn hàng, `Ctrl + Shift + 9` bỏ ẩn hàng, `Ctrl + 0` ẩn cột, `Ctrl + Shift + 0` bỏ ẩn cột. Lệnh này cũng có ở Trang chủ > Định dạng.
- Hàng, cột đang ẩn được giữ khi lưu `.xlsx`. Hàng ẩn do bộ lọc thì hiện lại bằng **Xóa lọc**.

### 6. Phím tắt thường dùng
- `Ctrl + S`: Lưu bảng tính (ghi đè tệp `.xlsx`/`.csv` gốc; tệp `.xls`, `.xlsb`, `.ods` hỏi nơi lưu bản `.xlsx` lần đầu; có tự động lưu mỗi 2 phút vào thư mục tạm và hộp hỏi lưu khi đóng, xem Hướng dẫn chung)
- `Ctrl + Z` / `Ctrl + Y`: Hoàn tác / Làm lại
- `F2`: Sửa nhanh nội dung/công thức trong ô đang chọn
- `Enter` / `Tab`: Xác nhận nhập ô và xuống dòng / sang cột phải
- `Ctrl + C` / `Ctrl + X` / `Ctrl + V`: Sao chép / Cắt / Dán · `Ctrl + Shift + V`: Dán giá trị · `Ctrl + Alt + V`: hộp thoại Dán đặc biệt
- `Ctrl + 9` / `Ctrl + Shift + 9`: Ẩn / Bỏ ẩn hàng · `Ctrl + 0` / `Ctrl + Shift + 0`: Ẩn / Bỏ ẩn cột
- `Ctrl + P` hoặc `Ctrl + F2`: Mở trang In (chọn máy in, khổ giấy, vùng in) / Xuất PDF. Dưới khung xem trước có **`‹ Trang X / Y ›`** cho biết đang xem trang in nào trên tổng số trang; bấm mũi tên hoặc gõ số trang rồi `Enter` để chuyển.
- Thanh trạng thái phía dưới hiện **`Trang tính X / Y`**: trang tính đang mở trên tổng số trang tính, đổi theo khi chuyển, thêm, xóa trang tính.
- `F12` hoặc `Ctrl + Shift + S`: Mở trang Lưu Như · `Alt + F`: Mở thẻ Tệp
- `Ctrl + F` / `Ctrl + H`: Tìm / Thay thế · `Alt + Enter`: Xuống dòng trong ô · `Ctrl + phím mũi tên`: Nhảy tới mép vùng dữ liệu
- Phím chung của app (`Ctrl + N`, `Ctrl + O`, `Ctrl + W`, `Ctrl + Tab`, `F1`): xem mục Phím tắt trong Hướng dẫn chung

---

## B. Trợ lý AI (`✦ AI`) — Tự thao tác trực tiếp trên bảng tính

Mỗi tin nhắn gửi cho AI đều kèm sẵn lưới dữ liệu sheet hiện tại (`<sheet>` tối đa 40 cột × 300 dòng, hiển thị rõ công thức `=...`) và vùng ô đang chọn (`<selection>`). Người dùng có thể kéo thả thêm file Excel/CSV/PDF/Ảnh vào khung AI để AI trích xuất và điền thẳng vào bảng.

### Danh sách công cụ AI gọi trực tiếp
- `read_range`: Đọc thêm dữ liệu ở một vùng A1 bất kỳ (vd `A1:H200`) hoặc ở sheet khác ngoài phạm vi hiển thị mặc định.
- `write_cells`: Ghi giá trị hoặc công thức Excel thật (chuỗi bắt đầu bằng `=`, đối số ngăn bằng dấu `,` và số thập phân dấu `.`, vd `=SUM(C2:C20)`, `=VLOOKUP(...)`) vào một khối ô bắt đầu từ ô góc trên trái (`start`).
- `format_range`: Định dạng một vùng ô có sẵn: `bold`, `italic`, `underline`, `strikethrough`, `font_color`, `background` (tô nền ô, `none` để bỏ), `font_size`, `font_family`, `align`, `vertical_align` (`top`/`middle`/`bottom`), `wrap`, `number_format` như `#,##0`, `0.00%`, `dd/mm/yyyy`, `border` (`type` = `all`/`outside`/`inside`/`horizontal`/`vertical`/`top`/`bottom`/`left`/`right`/`none`, `style` = `thin`/`medium`/`thick`/`dashed`/`dotted`/`double`, `color`), `clear_format: true` để xóa hết định dạng trước.
- `format_matching_cells`: Tìm các ô có chữ chứa (hoặc bằng) `find` rồi định dạng đúng các ô đó, không ghi lại giá trị. Ví dụ tô vàng mọi ô có chữ "Hà Nội". `range` (mặc định cả vùng có dữ liệu), `match` = `contains`/`equals`/`starts_with`/`ends_with`, `match_case`, `whole_row: true` để định dạng cả hàng của bảng; các thuộc tính định dạng giống `format_range`.
- `edit_rows_columns`: Thêm, xóa, ẩn, hiện, đổi kích thước hàng hoặc cột. `action` = `insert`/`delete`/`hide`/`show`/`resize`; `rows` (vd `5` hoặc `5:8`) hoặc `columns` (vd `C` hoặc `C:E`); `count` khi chèn; `size_px` hoặc `auto_fit: true` khi đổi kích thước. Chèn hàng thì hàng mới nằm phía trên, chèn cột thì cột mới nằm bên trái.
- `copy_range`: Chép một vùng sang chỗ khác như Sao chép + Dán đặc biệt, không đụng tới bảng tạm của người dùng. `from` (vd `A1:D20`), `to` (ô góc trên trái hoặc vùng đích), `sheet`, `to_sheet`; `paste` = `all` (mặc định)/`values`/`formulas`/`formats`/`values_and_number_formats`/`formulas_and_number_formats`/`values_and_formats`/`all_except_borders`/`all_with_widths`/`column_widths`/`validation`/`link`; `operation` = `add`/`subtract`/`multiply`/`divide` (tính với số đang có ở vùng đích); `skip_blanks`; `transpose: true` để đổi hàng thành cột. Ví dụ: đổi công thức thành số thì `from` và `to` cùng một vùng, `paste: "values"`; tăng giá 10% thì ghi `1.1` vào một ô trống, chép ô đó vào cột giá với `paste: "values"`, `operation: "multiply"`, rồi xóa ô tạm.
- `merge_cells`: Gộp một vùng thành một ô (`range`), `unmerge: true` để bỏ gộp.
- `get_images` / `insert_attachment_image` / `edit_image`: Liệt kê hình trên trang tính; chèn ảnh người dùng đính kèm vào một ô (`cell`, `width_px`); chuyển hình sang ô khác (`cell`), đổi kích thước (`width_px`/`height_px`) hoặc xóa (`delete: true`) theo số thứ tự `image`.
- `clear_range`: Xóa giá trị trong vùng ô (vẫn giữ nguyên định dạng nền/viền/phông).
- `add_sheet`: Tạo một trang tính (Sheet) mới và chuyển sang sheet đó làm việc.
- `filter`: Lọc một cột (tạo bộ lọc nếu chưa có). Tham số: `sheet`, `range` (cả bảng kể cả hàng tiêu đề, vd `A2:L53`; bắt buộc khi sheet chưa có bộ lọc, bỏ trống thì dùng bộ lọc hiện có), `column` (chữ cột như `C` hoặc tên tiêu đề), và một trong: `values` (danh sách giá trị cần hiện, có thể gồm `""` cho ô trống), `condition` (`operator` = equal/notEqual/greaterThan/greaterThanOrEqual/lessThan/lessThanOrEqual/contains/notContains/beginsWith/endsWith, `value`, có thể thêm `operator2`, `value2`, `join` and/or; ngày ghi `yyyy-mm-dd` hoặc `dd/mm/yyyy`), `fill_color` hoặc `font_color` (mã `#RRGGBB`). Kết quả báo số hàng còn hiện, vd "8 of 51 row(s) shown".
- `clear_filter`: Xóa điều kiện lọc của một cột (`column`) hoặc của cả bộ lọc; `remove: true` để bỏ hẳn bộ lọc.
- `sort`: Sắp xếp một vùng theo một cột: `range`, `column`, `order` (`asc`/`desc`), `has_header` (mặc định true), hoặc `fill_color`/`font_color` để đưa các hàng có màu đó lên đầu.
- Khi sheet đang có bộ lọc, ngữ cảnh gửi cho AI kèm thẻ `<filter range=".." hidden_rows="..">` mô tả điều kiện đang lọc của từng cột.

**Lưu ý:** Mọi thay đổi từ AI đều có thể hoàn tác bằng `Ctrl + Z`. Khi hỏi thống kê/kiểm tra số liệu, AI có thể vừa trả lời vừa ghi công thức tổng hợp trực tiếp vào sheet nếu được yêu cầu.

---

## C. Các nút bổ sung trên Ribbon (đối chiếu ONLYOFFICE)

### 1. Trang chủ, Chèn
- **Trang chủ:** thêm `Chỉ số dưới` và `Chỉ số trên` cho chữ trong ô.
- **Chèn:** `Liên kết` (gắn địa chỉ web vào ô đang chọn) và `Ký hiệu` (bảng ký hiệu ✓ ★ → € ₫ …, nhấp để chèn vào ô).

### 2. Bố trí Trang (thiết lập in)
- `Lề`: Thường / Rộng / Hẹp hoặc `Lề Tùy chỉnh...` (nhập cm). `Hướng`: Dọc / Ngang. `Kích cỡ`: A4, A3, A5, B4, B5, Letter, Legal, Tabloid, Executive.
- `Vùng In`: Đặt Vùng In theo vùng ô đang chọn, Thêm vào Vùng In, Xóa Vùng In.
- `Ngắt`: Chèn Ngắt Trang phía trên hàng / bên trái cột đang chọn, Loại bỏ Ngắt Trang, Đặt lại Tất cả Ngắt Trang.
- `In Tiêu đề`: chọn các hàng lặp lại ở đầu mỗi trang in (vd `1:2`) và cột lặp lại bên trái (vd `A:A`).
- `Co giãn cho Vừa`: Chiều rộng / Chiều cao (Tự động, 1 đến 9 trang) hoặc Tỷ lệ % (10 đến 400).
- `Tùy chọn Trang tính`: Đường lưới và Đầu đề, mỗi loại có ô `Xem` (hiện trên màn hình) và ô `In` (in ra giấy).
- Nút mũi tên mở hộp thoại **Thiết lập Trang** gồm 3 thẻ Trang / Lề / Trang tính; có thêm Căn giữa trang theo chiều ngang, dọc.
- Mọi thiết lập này được lưu vào tệp `.xlsx` (Excel, WPS mở ra vẫn thấy) và được dùng khi In hoặc xuất PDF.

### 3. Công thức
- Thư viện hàm theo nhóm: `Dùng Gần đây`, `Tài chính`, `Lô-gic`, `Văn bản`, `Ngày & Giờ`, `Tra cứu & Tham chiếu`, `Toán & Lượng giác`, `Hàm Khác` (Thống kê, Kỹ thuật, Thông tin). Chọn một hàm để bắt đầu nhập `=TÊN_HÀM(` ngay trong ô, kèm gợi ý đối số.
- `Quản lý Tên`, `Xác định Tên` (đặt tên cho vùng ô, phạm vi cả sổ hoặc một trang tính), `Dùng trong Công thức` (chèn tên vào công thức, vd `=SUM(DoanhThu)`). Tên được lưu vào tệp `.xlsx`.
- `Tính Ngay` (tính lại mọi công thức, chạy nền ở luồng phụ) và `Tùy chọn Tính toán`.

### 4. Dữ liệu, Xem lại, Xem
- **Dữ liệu:** `Từ Văn bản/CSV` (chọn tệp `.csv` / `.txt`, tự nhận bảng mã và dấu phân cách, xem trước rồi nhập vào trang tính mới hoặc tại ô đang chọn; mã có số 0 đứng đầu và số điện thoại được giữ nguyên dạng chữ). `Loại bỏ Trùng lặp` (chọn các cột dùng để so sánh, có ô `Dữ liệu có tiêu đề`; giữ dòng đầu tiên, không phân biệt hoa thường, các ô ngoài vùng không bị ảnh hưởng). `Xác thực Dữ liệu` (tạo quy tắc, Danh sách thả xuống, Quản lý quy tắc, Xóa xác thực ở các ô đang chọn).
- **Xem lại:** `Xóa` bình luận (ô đang chọn / cả trang tính / cả sổ), `Trước` / `Sau` để nhảy giữa các bình luận.
- **Xem:** ô đánh dấu `Thanh Công thức`, `Đường lưới`, `Đầu đề` để hiện hoặc ẩn.

### 5. Công cụ AI bổ sung
- `page_setup`: Đọc hoặc đổi thiết lập in của một trang tính: `orientation`, `paper`, `margin_preset` / `margins_cm`, `fit_width` / `fit_height` / `scale`, `print_area`, `title_rows` / `title_cols`, `add_row_breaks` / `add_col_breaks` / `clear_breaks`, `print_gridlines`, `print_headings`, `center_horizontally` / `center_vertically`, `header` / `footer`. Gọi không tham số để đọc thiết lập hiện tại.
- `remove_duplicates`: Xóa các dòng trùng trong vùng `range` (so theo `columns`, mặc định mọi cột; `has_header` mặc định `true`).
- `define_name`: Tạo hoặc thay tên vùng (`name` + `refers_to`), xóa (`delete: true`), hoặc liệt kê mọi tên (không tham số).

### 6. Bổ sung đợt 2: Bảng, Biểu đồ, Dò tìm Mục tiêu
- **Trang chủ > Định dạng thành Bảng:** chọn một trong 6 kiểu màu, xác nhận vùng dữ liệu; hàng tiêu đề được tô đậm nền màu, các hàng xen kẽ màu nhạt, kẻ khung và bật nút lọc. Chỉ đổi định dạng, không đổi giá trị.
- **Chèn > Biểu đồ:** Biểu đồ cột, thanh ngang, đường, tròn từ vùng đang chọn (hàng đầu là tên chuỗi, cột đầu là tên mục). Biểu đồ được đặt bên phải dữ liệu dưới dạng **ảnh**: có lưu trong tệp `.xlsx` và in ra, nhưng không tự cập nhật khi số liệu đổi, cần chèn lại.
- **Dữ liệu > Dò tìm Mục tiêu:** nhập Ô đích (ô có công thức), giá trị cần đạt và ô đầu vào cần thay đổi; app tìm giá trị đầu vào để công thức đạt kết quả đó. `Ctrl + Z` hoàn tác một bước.
- Công cụ AI: `format_as_table` (`range`, `style`, `has_header`, `banded_rows`, `filter`), `insert_chart` (`range`, `type`, `title`), `goal_seek` (`set_cell`, `to_value`, `by_changing_cell`).
- Chưa có: nhóm hàng/cột (Outline) và bảo vệ trang tính bằng mật khẩu.
