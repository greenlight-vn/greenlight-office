# Hướng dẫn chung — GreenLight Office

**GreenLight Office** là bộ ứng dụng văn phòng tổng hợp gồm 6 phân hệ trong cùng một cửa sổ nhiều thẻ (Tab): **Document (Word)**, **Spreadsheet (Excel)**, **Presentation (PowerPoint)**, **PDF**, **Image (Ảnh)** và **Archive (`.zip`/`.rar`)**.

---

## A. Giao diện & Tùy chỉnh chung

1. **Thanh tiêu đề gộp & chuyển thẻ:**
   - Dòng trên cùng hiển thị nút `Trang chủ`, các thẻ tài liệu đang mở (có chấm báo chưa lưu), nút chuyển ngôn ngữ **`VI` / `EN`** và bộ nút cửa sổ Windows (**Thu nhỏ**, **Phóng to / Khôi phục**, **Đóng**). Có thể kéo trên thanh tiêu đề để di chuyển cửa sổ hoặc nhấp đúp để phóng to/thu nhỏ.
   - **Thanh Truy nhập Nhanh (góc trái, cạnh biểu tượng app):** khi đang mở Văn bản (Word), Bảng tính (Excel), Trình chiếu (PowerPoint) hoặc PDF đều có đủ 5 nút theo thứ tự **Lưu**, **Hoàn tác**, **Làm lại**, **Mở** (hộp chọn tệp, như `Ctrl + O`) và **In**. Word / Excel: nút In mở trang `Tệp > In` (như `Ctrl + P`) để chọn máy in, khổ giấy; Trình chiếu và PDF in ngay. Với PDF, Hoàn tác / Làm lại dùng cho các thao tác ở thẻ Chỉnh sửa và mờ đi khi chưa có gì để hoàn tác; tài liệu đang ở dạng xem trước (không sửa được) thì hai nút này cũng mờ. Nút Lưu của PDF và tài liệu xem trước là **Lưu bản sao**.
   - Chiều cao thanh ribbon được đồng bộ thống nhất trên tất cả các tab Word, Excel, PowerPoint, PDF, Ảnh, ZIP.
2. **Trang chủ dạng bảng điều khiển (mục `Tổng quan`, mở sẵn khi vào app):**
   - **Lời chào và lời cảm ơn:** dải màu xanh trên cùng hiện "Cảm ơn bạn đã sử dụng sản phẩm của chúng tôi!", ngày bắt đầu dùng, phiên bản, và 3 con số: **số ngày sử dụng** (tính từ ngày đầu tiên dùng app trên máy này), **số lần mở app**, **số tệp đã mở/tạo**. Số liệu đếm trên máy và gộp với số máy chủ đã ghi cho mã thiết bị (máy cài từ bản cũ vẫn thấy đúng ngày bắt đầu).
   - **Hệ thống:** thông tin phần cứng của chính máy đang cài: trạng thái (Ổn định / Đang bận / Quá tải), tên Windows, máy đã chạy bao lâu; vòng tròn % **CPU** (tên CPU, số luồng), **RAM** (đã dùng / tổng, còn trống), **ổ đĩa C:**; tốc độ **mạng** vào/ra, loại kết nối (Ethernet, Wi-Fi), tốc độ cổng; thanh dung lượng từng ổ đĩa; biểu đồ CPU gần đây. App Windows cập nhật mỗi 2 giây; thông tin này chỉ hiển thị trên máy, không gửi đi. Bản trình duyệt chỉ có số luồng CPU, RAM ước lượng và dung lượng lưu trữ của trình duyệt.
   - **Tạo mới:** nút Tài liệu trống, Sổ làm việc trống, Bản trình bày trống, Tệp nén trống (.zip) và Mở tệp….
   - **Mã thiết bị của bạn:** dạng `GL-XXXX-XXXX`, nút **Sao chép**. Người dùng đọc mã này cho bộ phận hỗ trợ GreenLight khi góp ý hoặc xin thêm token AI; mã ngẫu nhiên, không chứa thông tin cá nhân. Nếu máy dùng token AI GreenLight tặng, khung này hiện số token còn lại (gồm cả phần được tặng thêm riêng).
   - **Thời tiết (góc phải trên):** nhiệt độ, trạng thái trời, cảm giác như, độ ẩm, gió và dự báo 5 ngày. Bấm tên thành phố để chọn trong danh sách (Hà Nội, TP. Hồ Chí Minh, Đà Nẵng, Huế…) hoặc gõ tên rồi bấm **Tìm** để tìm thành phố bất kỳ; mặc định Hà Nội. App không dò vị trí máy. Trong menu đó có **Tắt khung thời tiết** (bật lại bằng nút trong khung). Dữ liệu của Open-Meteo.com, cập nhật mỗi 30 phút, cần mạng.
   - **Tài liệu Gần đây (cột phải):** tệp mở gần nhất, bấm để mở lại, nút × để xóa khỏi danh sách, **Xem tất cả** mở mục `Gần đây` (bảng đầy đủ tên, loại, kích cỡ, lần mở cuối).
   - **Mở là sửa được ngay** (app máy tính, từ 1.4.31): Văn bản, Bảng tính và Trình chiếu mở thẳng vào trình soạn, không còn nút `Cho phép Soạn thảo`. Ngoại lệ vẫn mở ở dạng xem trước: bài trình chiếu có bảng / biểu đồ / SmartArt / đối tượng nhúng, tệp `.txt` `.log` `.md`, định dạng cũ `.ppt` `.odp`, và app di động. PDF mở ở trình xem, sửa bằng thẻ Chỉnh sửa.
   - **Thanh tiến trình khi mở tệp** (app máy tính, sau bản 1.4.36): bấm mở (kể cả bấm đúp trong Explorer) là thẻ tài liệu hiện ngay kèm thanh tiến trình và bước đang làm: `Đang đọc tệp…` → `Đang chuẩn bị tài liệu…` → `Đang nạp trình soạn thảo…`, rồi một thanh mỏng ở mép trên trong lúc dựng tài liệu. Chờ quá 2 giây thì hiện số giây đã chờ. Nếu thấy `Đang lập danh sách phông chữ của máy…` là app đang dò phông (chỉ lần đầu chạy app); khi vừa cài thêm phông, app vẫn mở ngay bằng danh sách cũ và lập danh sách mới ở nền.
3. **Chủ đề giao diện (`Themes`):**
   - Bấm biểu tượng **bảng màu** ở góc trên bên phải (cạnh nút ngôn ngữ EN/VI) để mở nhanh bảng chọn giao diện, hoặc vào **`Tệp > Tùy chọn > Giao diện`** để đổi màu: **Sáng (Light)**, **Tối (Dark)**, **Xuân**, **Hạ**, **Thu**, **Đông**, hoặc **Tự đổi theo mùa**. Giao diện trang soạn thảo luôn giữ trang giấy sáng/chữ rõ để dễ đọc.

---

## B. Trợ lý AI (`✦ AI`) & Đính kèm tệp

1. **Bật Trợ lý AI:** Bấm nút **`✦ AI`** ở góc phải trên cùng của trình soạn thảo **Word**, **Excel**, **PowerPoint** hoặc **Ảnh**.
2. **Cách cấp quyền AI (`Tệp > Tùy chọn > Trợ lý AI`):** chọn một trong ba nhà cung cấp (Gemini đứng đầu và là mặc định khi chưa chọn gì), mỗi nhà cung cấp giữ khóa và mẫu riêng:
   - **Claude (Anthropic):** dùng **hạn mức token GreenLight tặng theo từng máy** qua máy chủ GreenLight (khung AI hiện số token còn lại), hoặc nhập **Anthropic API Key riêng**. Quản trị viên có thể bật **tặng token theo ngày**: mỗi máy được dùng miễn phí một số token mỗi ngày, không cộng dồn, 0 giờ mỗi ngày (giờ Việt Nam) lại về đúng mức đó; khi bật thì hạn mức tổng một lần không áp dụng (phần quản trị viên tặng riêng cho máy vẫn dùng được sau khi hết mức ngày). Khi hết token trong ngày, AI báo hết token hôm nay và giờ làm mới; người dùng chờ sang ngày mới hoặc nhập khóa API riêng. Tùy chọn > Trợ lý AI hiện số token tặng mỗi ngày, số đã dùng hôm nay và giờ làm mới.
   - **Gemini (Google), mặc định khi mới cài:** ô **Dùng Gemini bằng tài khoản Google của bạn** hiện đầu tiên trong khung Trợ lý AI và trong Tùy chọn. Bấm **Đăng nhập Google**: trình duyệt mặc định (Chrome...) mở trang khóa API của Google AI Studio (aistudio.google.com/apikey). Người dùng đăng nhập Google ở đó, bấm **Create API key** rồi bấm nút sao chép cạnh khóa, quay lại app bấm **Dán khóa** (app cũng tự điền khóa vừa chép vào ô) rồi bấm **Kết nối**. Chỉ khi bấm Kết nối app mới kiểm tra: hiện từng bước và số giây, gọi thử cùng lúc vài mẫu (ưu tiên `gemini-4-hydrogen`, rồi các mẫu Flash) và chọn mẫu ưu tiên nhất đang trả lời được, lưu và chuyển Trợ lý AI sang Gemini. Bấm **Dừng** để hủy kiểm tra. Khóa dạng `AIza...` và dạng mới `AQ....` đều dùng được. AI chạy bằng hạn mức Gemini của chính người dùng, không dùng token của GreenLight. **Ngắt kết nối** xóa khóa khỏi máy. App không biết mật khẩu Google và không đăng nhập thay người dùng.
   - **Giới hạn của Gemini miễn phí:** Google giới hạn số lượt gọi mỗi ngày và mỗi phút, tính riêng cho từng mẫu (ví dụ mẫu mới nhất có thể chỉ 20 lượt mỗi ngày; mỗi bước AI thao tác trên tài liệu là một lượt). Khi một mẫu hết lượt trong ngày hoặc quá tải (lỗi 503), app tự chuyển sang mẫu Flash khác và ghi rõ trong khung trò chuyện; hết lượt mỗi phút thì app tự chờ rồi chạy tiếp. Nếu mọi mẫu đều hết lượt: chờ hôm sau, bật thanh toán trong Google AI Studio, hoặc chuyển sang Claude / GPT.
   - **Tiến trình khi chờ AI:** khung trò chuyện luôn hiện việc đang làm (đang chờ mẫu nào trả lời, đang viết, đang thao tác gì trên tài liệu) kèm số giây, và chữ trả lời hiện dần với cả Gemini, Claude và GPT. Mẫu không trả lời sau 45 giây thì app đổi mẫu hoặc báo lỗi rõ ràng, không chờ vô hạn. Nút **Dừng** hủy lượt đang chạy.
   - Máy có token GreenLight tặng: trong ô đó có nút **Dùng token GreenLight tặng (Claude)** để chuyển sang Claude bằng một lần bấm.
   - **GPT (OpenAI):** nhập API key lấy ở platform.openai.com (dạng `sk-...`).
   - **Gemini bằng cách nhập khóa:** vẫn nhập được API key lấy ở aistudio.google.com vào ô Khóa API Gemini như trước.
   - **Kiểm tra & lưu:** bấm nút này sau khi nhập khóa. App gọi thử nhà cung cấp theo từng bước (khóa hợp lệ, nạp danh sách mẫu, gửi một yêu cầu thật có dùng công cụ) và **chỉ lưu khi mọi bước đạt**. Nếu lỗi, app nói rõ nguyên nhân: khóa sai, tài khoản chưa nạp tiền hoặc chưa bật thanh toán, hết hạn mức, khóa không có quyền dùng mẫu đã chọn, hoặc không có mạng. Một khóa đúng nhưng tài khoản chưa có tiền sẽ không được lưu.
   - **Mẫu (model):** bấm **Nạp danh sách mẫu** để lấy danh sách mẫu mà khóa dùng được rồi chọn; để trống thì app chọn mẫu phù hợp.
   - **Mọi nhà cung cấp dùng chung một bộ công cụ:** Gemini, Claude và GPT đều đọc và sửa trực tiếp được Văn bản, Bảng tính, Trình chiếu, Ảnh với cùng danh sách công cụ, và đều đọc được tệp đính kèm (ảnh, PDF, Word, Excel). Đổi nhà cung cấp không làm mất tính năng nào. Với PDF, mọi nhà cung cấp đều chỉ đọc tệp đính kèm (xem Hướng dẫn PDF mục B).
   - GPT và Gemini không dùng hạn mức token của công ty; phí tính vào tài khoản của khóa đã nhập.
3. **Đính kèm tệp cho AI đọc:** Kéo thả, dán ảnh (`Ctrl + V`) hoặc bấm **`📎 Đính kèm`** hỗ trợ ảnh (`PNG`, `JPG`, `GIF`, `WebP`), `PDF`, `Word (.docx)`, `Excel (.xlsx/.xls/.csv)` và file văn bản thuần (`.txt`, `.md`, `.json`, `.xml`, `.html`...).
4. **Tra cứu hướng dẫn phần mềm (`read_app_guide`):**
   - Khi người dùng hỏi cách dùng bất kỳ chức năng nào của GreenLight Office (kể cả phần Archive/PDF hoặc phím tắt), AI sẽ tự gọi công cụ `read_app_guide` để trả lời đúng giao diện thực tế và tự thực hiện thao tác nếu chức năng đó có công cụ AI hỗ trợ.

---

## C. In ấn, Cập nhật & Ứng dụng Desktop Windows

1. **In ấn (`Ctrl + P`):** Chọn máy in đã cài trong Windows (bao gồm máy in mạng), xem trạng thái máy in (Sẵn sàng / Ngoại tuyến / Kẹt giấy), đặt số bản, in 2 mặt, in nhiều trang/tờ, mở **Tùy chọn máy in (`Printing Preferences`)** của hãng hoặc xuất thành PDF. Nếu máy in không có khổ giấy của tài liệu (vd. văn bản Letter, máy in chỉ có A4) thì bản in tự co vừa khổ giấy của máy in để không bị hụt mép phải. Dưới khung xem trước bản in có **`‹ Trang X / Y ›`** cho biết đang xem trang nào trên tổng số trang sẽ in; bấm mũi tên hoặc gõ số trang rồi `Enter` để chuyển trang. Word, Excel và PDF có hai chế độ in, đổi bằng nút gạt **In nét (mới) / In tương thích (cách cũ)** ngay dưới ô Máy in hoặc ở `Tệp > Tùy chọn > Chế độ in` (lựa chọn được nhớ cho các lần sau): **In nét** (mặc định từ bản 1.4.43, chỉ app Windows) gửi thẳng tệp PDF tới máy in, chữ và đường kẻ đi dạng nét vẽ như khi in từ Word hay Edge, đúng 100% kích thước; **In tương thích** chụp mỗi trang thành ảnh 600 dpi rồi mới in, như các bản trước. App tự dùng In tương thích và ghi lý do ngay dưới nút In khi người dùng đổi khổ giấy, hướng giấy, lề hoặc số trang mỗi tờ, khi PDF có ô biểu mẫu không có hình hiển thị sẵn (PDF đã ký số hoặc biểu mẫu thông thường vẫn in nét), các trang khác khổ giấy, máy in không có khổ giấy của tài liệu, hoặc máy in là máy in ra tệp (Microsoft Print to PDF, XPS, OneNote). Dòng dưới nút In cho biết lần in vừa rồi dùng chế độ nào. Bản In nét bị lệch hay thiếu nội dung thì tắt nút gạt để in như cũ. Quản trị viên có thể tắt hẳn In nét trên một máy bằng cách tạo tệp trống `direct-pdf.disabled` trong thư mục cài app. Không thấy máy in nào (Windows liệt kê máy in quá lâu, thường do máy in mạng đang tắt) thì bấm ⟳ để thử lại hoặc bấm **In bằng hộp thoại của hệ thống…** dưới ô Máy in.
2. **Kiểm tra & Cập nhật tự động:** Ứng dụng Desktop tự kiểm tra phiên bản mới từ máy chủ GreenLight (hoặc vào `Tệp > Thông tin / Tùy chọn`). Khi chạy lần đầu trên máy thiếu **Microsoft Edge WebView2 Runtime**, trình cài đặt sẽ thông báo song ngữ Việt/Anh kèm nút tự động tải cài hoặc mở trang tải chính thức của Microsoft.
3. **Chạy ngoại tuyến (Offline):** Giao diện chính (`web/`) được đóng gói sẵn cùng `GreenLightOffice.exe` nên mở & sửa `.docx`, `.xlsx`, `.pptx`, `.pdf`, ảnh, `.zip/.rar` được ngay cả khi không có mạng; định dạng Office đời cũ (`.doc`, `.xls`, `.ppt`...) cũng được chuyển ngay trên máy khi Chuyển đổi định dạng để Ngoại tuyến (mặc định); chỉ tính năng AI dùng token GreenLight tặng, cập nhật và chế độ chuyển đổi Trực tuyến cần kết nối tới máy chủ.

### Lưu tệp, Tự động lưu & Hỏi lưu khi đóng (app Windows, từ 1.4.26)
- **Lưu (`Ctrl + S`) ghi đè tệp gốc:** tệp mở từ máy (bấm đúp trong Explorer, `Mở` trong app, hoặc mục Gần đây còn tệp trên đĩa) khi bấm Lưu sẽ ghi thẳng lên chính tệp đó, không tải thêm bản sao vào thư mục Downloads. Thông báo "Đã lưu" hiện đường dẫn đầy đủ.
- **Khi nào app hỏi nơi lưu:** tệp mới tạo, tệp kéo thả vào cửa sổ, tệp phải đổi định dạng khi lưu (`.xls` → `.xlsx`, `.doc` → `.docx`, `.rar` → `.zip`). Hộp thoại Lưu của Windows mở ra; từ đó các lần Lưu sau ghi đè tệp vừa chọn. Xuất `.pdf` luôn hỏi nơi lưu và không đổi tệp đang sửa.
- **Lưu thành, chọn đường dẫn (từ 1.4.27):** `Tệp > Lưu thành` có ô **Lưu vào** hiện thư mục hiện tại và nút **Chọn thư mục…** mở hộp thoại của Windows để chọn thư mục và tên tệp; đường dẫn đã chọn hiện trong ô, bấm **Lưu** để ghi tệp vào đúng chỗ đó. Chưa chọn mà bấm Lưu thì app hỏi nơi lưu. `Tệp > Thông tin` hiện **Vị trí** của tệp đang mở.
- **Bật/tắt Tự động lưu:** `Tệp > Tùy chọn > Tự động lưu` có nút gạt (mặc định bật), hiện đường dẫn thư mục và nút `Mở thư mục`.
- **Tự động lưu mỗi 2 phút:** mọi tài liệu đang có thay đổi chưa lưu (Văn bản, Bảng tính, Trình chiếu, PDF, Ảnh, ZIP) được ghi một bản vào thư mục tạm `%LOCALAPPDATA%\GreenLightOffice\AutoSave`. Bản tự động lưu **không** đụng tới tệp gốc; nó bị xoá khi người dùng Lưu hoặc đóng tài liệu. Tên mỗi bản gồm một mã ngắn, dấu `~` và tên tệp; có thể mở thẳng từ thư mục này.
- **Khôi phục sau khi app tắt đột ngột:** lần mở app kế tiếp hiện hộp **Khôi phục tài liệu** liệt kê các bản tự động lưu còn lại; bấm `Mở` để mở bản đó (tên có thêm "(khôi phục)", cần Lưu để chọn nơi cất), `Mở thư mục` để xem thư mục AutoSave, `Xoá tất cả` để bỏ, `Để sau` để giữ lại tới lần sau.
- **Bấm X đóng app:** app kiểm tra từng tài liệu chưa lưu và lần lượt hiện hộp hỏi kiểu Microsoft Office "Bạn có muốn lưu thay đổi cho "tên tệp" không?" với 3 nút: **Lưu** (ghi đè tệp gốc, hoặc hỏi nơi lưu nếu tệp chưa có trên máy), **Không lưu** (bỏ thay đổi của tệp đó), **Hủy** (dừng đóng app, quay lại làm việc). Trả lời hết các tệp thì app mới đóng. Đóng một thẻ tài liệu chưa lưu (nút × trên thẻ, `Ctrl + W`) cũng hiện hộp hỏi này.
- Trợ lý AI không có công cụ để lưu hay đóng tệp thay người dùng; khi được hỏi, hãy hướng dẫn các bước trên.
- Bản chạy trên trình duyệt không ghi được tệp xuống máy: Lưu vẫn tải tệp về và không có tự động lưu.

### Chuyển đổi định dạng cũ: Ngoại tuyến hay Trực tuyến (từ 1.4.26)
- Định dạng cũ (`.doc`, `.dot`, `.rtf`, `.odt`, `.xls`, `.xlt`, `.xlsb`, `.ods`, `.ppt`, `.pps`, `.odp`) phải được chuyển sang `.docx`/`.xlsx`/`.pptx` hoặc PDF trước khi mở, in, xuất PDF.
- `Tệp > Tùy chọn > Chuyển đổi định dạng` có nút gạt:
  - **Ngoại tuyến (mặc định):** bộ chuyển x2t cài kèm app Windows xử lý ngay trên máy. Tệp không rời khỏi máy, không cần mạng. Nếu chuyển lỗi, app báo lỗi chứ không tự gửi tệp lên máy chủ.
  - **Trực tuyến:** tệp được gửi lên máy chủ GreenLight (LibreOffice) để chuyển rồi gửi về; cần mạng. Nên thử khi tệp hiển thị chưa đúng ở chế độ Ngoại tuyến (ví dụ `.xls` có nhiều ảnh).
- Thiết bị không có bộ chuyển cài sẵn (trình duyệt, điện thoại, bộ cài nhẹ) luôn chuyển qua máy chủ và nút gạt bị khoá.
- Thay đổi áp dụng cho các tệp mở sau đó. In/xuất PDF của Bảng tính cũng theo lựa chọn này.

### Lõi ONLYOFFICE cho Văn bản (mặc định trên app Windows)
- Bộ cài có thư mục `onlyoffice` cạnh app (trình soạn, bộ chuyển tệp x2t, thư mục `fonts` chứa phông tiếng Việt). Tệp Văn bản luôn mở bằng ONLYOFFICE, mọi xử lý nằm trên máy. Từ 1.4.27 không còn mục chọn trình soạn; trình soạn cũ chỉ là dự phòng khi máy không có lõi hoặc lõi lỗi.
- Tệp > Tùy chọn > Giới thiệu hiện phiên bản lõi.
- Trình soạn và bộ chuyển đổi dựa trên ONLYOFFICE Docs do Ascensio System SIA phát triển (giấy phép AGPL-3.0), đã được GreenLight sửa đổi năm 2026. ONLYOFFICE is a trademark of Ascensio System SIA. GreenLight Office không phải phần mềm ONLYOFFICE gốc, không thuộc và không được Ascensio System SIA bảo trợ. Giấy phép đầy đủ nằm trong `onlyoffice\licenses` của thư mục cài. Phông kèm theo: `onlyoffice\licenses\fonts`, giấy phép OFL-1.1.
- Chi tiết cách dùng: xem mục 0 của hướng dẫn Word.

### Trang Tùy chọn (từ 1.4.27)
- `Tệp > Tùy chọn` xếp các khung thành nhiều cột theo bề rộng cửa sổ (2 đến 3 cột trên màn hình rộng) nên ít phải cuộn. Cửa sổ hẹp tự về một cột.

---

## D. Giấy phép, mã nguồn mở & điều khoản sử dụng (từ 1.4.27)

- **Miễn phí cho mọi người:** GreenLight Office dùng miễn phí cho cá nhân lẫn công việc, cài trên bao nhiêu máy tùy ý, không cần khóa bản quyền, tài khoản hay đăng ký. Khi người dùng hỏi "có mất phí không", "có cần bản quyền không", "dùng cho công ty được không": trả lời là miễn phí và được phép.
- **Giấy phép:** phần mềm mã nguồn mở, phát hành theo **GNU Affero General Public License phiên bản 3 (AGPL v3)**. Ai cũng được dùng, sao chép, tìm hiểu, sửa đổi và phát hành lại; bản sửa đổi khi phát hành phải giữ thông báo bản quyền, dùng cùng giấy phép AGPL v3 và kèm mã nguồn. Bản quyền thuộc GREENLIGHT SUSTAINABLE., JSC.
- **Mã nguồn:** https://github.com/greenlight-vn/greenlight-office
- **Xem ở đâu trong app:** `Tệp > Tùy chọn > Thông tin ứng dụng`. Bảng thông tin có dòng **Giấy phép** và **Mã nguồn**; bên dưới có bốn liên kết:
  - `Điều khoản sử dụng và quyền riêng tư`: bản tóm tắt 9 điểm (miễn phí, mã nguồn mở, không bảo hành, tệp của bạn, dữ liệu gửi về máy chủ, Trợ lý AI, dịch vụ trực tuyến, thành phần bên thứ ba, nhãn hiệu).
  - `Giấy phép (GNU AGPL v3)`: toàn văn giấy phép của GreenLight Office.
  - `Giấy phép mã nguồn mở`: giấy phép của từng thư viện đi kèm (ONLYOFFICE Docs, Univer, SheetJS, TipTap, PDF.js...).
  - `Mã nguồn`: mở trang mã nguồn bằng trình duyệt.
- **Khung ONLYOFFICE trong Thông tin ứng dụng (app Windows):** hiện logo ONLYOFFICE, phiên bản lõi (ví dụ 10.0.0.169), tên và địa chỉ liên hệ của Ascensio System SIA, ghi rõ đây là bản đã được GreenLight sửa đổi và câu "ONLYOFFICE is a trademark of Ascensio System SIA.". Khung này thay cho trang Giới thiệu (nút chữ i) của trình soạn ONLYOFFICE, nút đó đã ẩn. Không được bỏ logo và câu ghi nhận này vì giấy phép AGPL v3 của ONLYOFFICE yêu cầu giữ.
- **Trong thư mục cài (app Windows):** `LICENSE.txt` và `THIRD-PARTY-NOTICES.txt` nằm tại `%LOCALAPPDATA%\Programs\GreenLightOffice`; giấy phép của ONLYOFFICE nằm trong thư mục con `onlyoffice\licenses`.
- **Không bảo hành:** phần mềm được cung cấp "nguyên trạng"; tác giả không chịu trách nhiệm về mất dữ liệu. Nên sao lưu tệp quan trọng.
- **Quyền riêng tư:** tệp được mở, sửa, lưu trên máy. Máy chủ GreenLight chỉ nhận: yêu cầu kiểm tra cập nhật; thống kê ẩn danh (mã máy ngẫu nhiên, phiên bản app, loại tệp đã mở, không có tên hay nội dung tệp); phản hồi do người dùng chủ động gửi; tệp cần chuyển khi chọn chế độ chuyển đổi **Trực tuyến**; yêu cầu Trợ lý AI khi dùng token GreenLight tặng. Nội dung gửi cho Trợ lý AI được chuyển tới nhà cung cấp AI đang chọn: Google khi dùng Gemini (mặc định, bằng tài khoản Google của người dùng), Anthropic khi dùng Claude, hoặc OpenAI khi dùng GPT.
- **Dịch vụ trực tuyến:** cập nhật, chuyển đổi Trực tuyến và token AI tặng là dịch vụ tùy chọn do GreenLight vận hành, có thể thay đổi hoặc ngừng; app đã cài vẫn chạy ngoại tuyến.
- **Nhãn hiệu:** tên và logo GreenLight thuộc GREENLIGHT SUSTAINABLE., JSC; người phát hành bản sửa đổi cần đặt tên và logo khác. Microsoft, Word, Excel, PowerPoint là nhãn hiệu của Microsoft; ONLYOFFICE là nhãn hiệu của Ascensio System SIA.
- Trợ lý AI không có công cụ nào cho phần này; chỉ hướng dẫn người dùng mở các mục trên. Không đưa ra tư vấn pháp lý vượt quá nội dung giấy phép.

## Phím tắt (giống Microsoft Office)

Danh sách đầy đủ trong app: `Tệp > Trợ giúp > Phím tắt`, hoặc bấm **`F1`** ở bất kỳ đâu (app chuyển về Trang chủ, mở Trợ giúp và cuộn tới bảng phím tắt). Phím chung cho mọi loại tệp:
- `Ctrl + N`: Tạo tệp mới **cùng loại với tệp đang mở** (đang ở Excel thì ra bảng tính mới, ở Trình chiếu thì ra bài trình chiếu mới; ở Trang chủ thì ra văn bản mới).
- `Ctrl + O` hoặc `Ctrl + F12`: Mở tệp · `Ctrl + S`: Lưu · `F12` hoặc `Ctrl + Shift + S`: Mở trang Lưu Như.
- `Ctrl + P` hoặc `Ctrl + F2`: Mở trang **In** để chọn máy in, số bản, khổ giấy (như Word/Excel). Riêng Trình chiếu thì mở thẳng hộp thoại in.
- `Ctrl + W` hoặc `Ctrl + F4`: Đóng tab đang mở (còn thay đổi chưa lưu thì hỏi Lưu / Không lưu / Hủy).
- `Ctrl + Tab` / `Ctrl + Shift + Tab`: Chuyển sang tab sau / tab trước (kể cả tab Trang chủ).
- `Alt + F`: Mở thẻ Tệp · `Esc`: Quay lại tài liệu từ thẻ Tệp, đóng hộp thoại.
- `Ctrl + Z` / `Ctrl + Y`, `Ctrl + X` / `C` / `V`, `Ctrl + cuộn chuột` (phóng to/thu nhỏ) như Office.
- Trong app Windows, `F5` và `Ctrl + R` không còn tải lại cửa sổ (tránh mất tài liệu đang mở); trong Trình chiếu `F5` / `Shift + F5` là trình chiếu từ đầu / từ trang hiện tại.
- Các phím trên vẫn chạy khi con trỏ đang ở trong trình soạn ONLYOFFICE (Văn bản) hoặc trình soạn Trình chiếu. Phím định dạng của trình soạn (`Ctrl + B/I/U`, `Ctrl + F/H`...) không bị ảnh hưởng.
- Trợ lý AI không có công cụ bấm phím tắt; khi người dùng hỏi phím tắt, trả lời theo danh sách này.

---

## E. App di động Android / iOS (đang phát triển)

- GreenLight Office có app di động viết bằng Flutter (thư mục `mobile/` của mã nguồn), dùng chung lõi xem và soạn tài liệu với bản Windows. App **tự nhận biết loại thiết bị** lúc khởi động: màn hình có cạnh ngắn từ 600 dp trở lên là máy tính bảng, còn lại là điện thoại. Ngôn ngữ theo ngôn ngữ của máy.
- **Mở tệp luôn ở chế độ xem** (cả điện thoại lẫn máy tính bảng): thanh trên có nút `‹` (quay lại) và tên tệp, số trang; thanh dưới có các nút lớn `Vừa màn hình`, `Xoay`, `Chỉnh sửa`, `Chia sẻ`. Phóng to / thu nhỏ bằng hai ngón tay. `Xoay` với PDF là xoay trang 90°, với tệp khác là xoay màn hình ngang / dọc. `Chia sẻ` mở thẳng bảng chia sẻ của máy (Zalo, Telegram, Gmail...). Không có nút In trong app di động.
- **Bấm `Chỉnh sửa`** (Word, Excel, PowerPoint) mới vào trình soạn, với menu gọn: điện thoại chỉ có thẻ `Trang chủ`, máy tính bảng có thêm `Chèn` (thẻ Bảng / Ảnh tự hiện khi chọn bảng, ảnh). Thanh trên có `Hoàn tác`, `Làm lại`, `Lưu`, `Chia sẻ`. PDF chưa sửa được trên app di động.
- **Điện thoại:** xem, chia sẻ, chỉnh sửa nhanh, quét giấy tờ, quét mã QR. Không tạo tài liệu mới, không có Trợ lý AI.
- **Máy tính bảng:** thêm tạo tài liệu mới (nút `Văn bản`, `Bảng tính`, `Trình chiếu` ở màn hình chính), Trợ lý AI (nút `✦ AI` khi chỉnh sửa), tự động lưu 2 phút một lần và hỏi khôi phục sau khi app bị tắt đột ngột.
- **Màn hình chính của app** (không phải trang chủ trong trình soạn): `Mở tệp`, `Quét giấy tờ`, `Quét mã QR`, danh sách **Gần đây**. Nút `‹` hoặc nút Back của Android khi đang xem tài liệu là đóng tài liệu và về màn hình chính; nếu có thay đổi chưa lưu, app hỏi Lưu / Không lưu / Hủy.
- **Lưu:** hệ điều hành mở hộp "Lưu vào…" để chọn nơi lưu (chưa lưu đè thẳng lên tệp gốc). Bản đã lưu cũng nằm trong danh sách Gần đây.
- **Cập nhật app:** qua CH Play / App Store; app di động không hiện hộp "Có phiên bản mới".
- **Quét giấy tờ thành PDF:** chọn loại `Tài liệu` (mỗi ảnh một trang A4), `Căn cước` (chụp mặt trước rồi mặt sau, hai mặt nằm trên một trang A4 đúng kích thước thẻ) hoặc `Hộ chiếu` (trang có ảnh, đúng kích thước thật). Bấm `Chụp ảnh` hoặc `Chọn ảnh`, kéo 4 góc cho khớp mép giấy, chọn `Màu gốc` / `Xám` / `Đen trắng`, bấm `Xong`. Kéo biểu tượng ≡ để đổi thứ tự trang, bấm thùng rác để bỏ trang, rồi `Tạo PDF`. Sau đó chọn `Mở xem`, `Chia sẻ` hoặc `Lưu vào máy`. Ảnh chỉ xử lý trên máy. Chưa có tự dò mép giấy và nhận dạng chữ (OCR).
- **Quét mã QR / mã vạch:** đưa mã vào khung; app hiện nội dung mã. Nếu là liên kết web thì có nút `Mở bằng trình duyệt` (mở Chrome, Safari hoặc trình duyệt mặc định của máy) và `Sao chép`. App luôn cho xem địa chỉ trước khi mở.
- **Cần mạng khi nào:** mở định dạng cũ (.doc, .ppt, .rtf, .odt…) và dùng Trợ lý AI. Xem .docx, .xlsx, .pptx, .pdf và quét thì không cần mạng.
- **Chưa có trong app di động:** in, ký số USB, sửa PDF, trình soạn Văn bản lõi ONLYOFFICE (app di động dùng trình soạn Văn bản dự phòng), mở tệp nén.
- Thông tin, điều khoản, quyền riêng tư, hỗ trợ và giấy phép: biểu tượng ⓘ ở góc trên màn hình chính.
