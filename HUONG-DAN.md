# GreenLight Office 1.4.52

Phiên bản 1.4.52.

## Bản cho Linux (từ 1.4.48)
GreenLight Office có thêm bản cài cho Linux 64-bit, cùng giao diện và lõi soạn thảo với bản Windows. Tải tại https://office.greenlight.com.vn/#download, khung **Linux**.
- **Ubuntu, Debian, Linux Mint:** tải tệp `.deb`, bấm đúp để cài, hoặc chạy `sudo apt install ./GreenLight-Office-1.4.52-linux-x64.deb`.
- **Fedora, RHEL, openSUSE:** tải tệp `.rpm`, chạy `sudo dnf install ./GreenLight-Office-1.4.52-linux-x64.rpm`.
- **Bản Linux khác:** tải tệp `.AppImage`, cho phép chạy (`chmod +x`) rồi mở. Ubuntu từ 24.04 hãy dùng `.deb`.
- **Chưa có so với bản Windows:** ký số PDF bằng USB Token (vẫn xem và kiểm tra được chữ ký), menu chuột phải GreenLight ZIP, tự cài bản mới (app báo có bản mới và mở trang tải về).

## Có gì mới trong 1.4.52
- **Mẫu văn bản hành chính có sẵn:** trang **Mới** có thêm 10 mẫu theo thể thức Nghị định 30/2020/NĐ-CP: Công văn, Quyết định, Tờ trình, Thông báo, Báo cáo, Kế hoạch, Biên bản họp, Giấy mời, Giấy giới thiệu, Giấy nghỉ phép. Bấm một mẫu là mở tài liệu mới có sẵn Quốc hiệu, tên cơ quan, số ký hiệu, nơi nhận và chỗ ký; thay các dấu "…" và chữ trong ngoặc vuông bằng nội dung của bạn rồi Lưu.
- **Tệp mới theo Nghị định 30:** Văn bản mới có sẵn khổ A4, lề trái 3 cm, các lề còn lại 2 cm, Times New Roman cỡ 13, canh đều, lùi đầu dòng, số trang giữa lề trên từ trang 2. Bảng tính và Trình chiếu mới dùng Times New Roman. Tệp có sẵn không đổi.
- **Bảng tính nhận công thức kiểu Excel Việt Nam:** gõ `=ROUND(A1;0)` hay `=ROUND(A1,0)` đều được; trước đây dấu chấm phẩy làm công thức báo lỗi. Sửa thêm nhóm hàm làm tròn, có hàm TRUNC.
- **Bảng tính viết số theo chuẩn Việt Nam:** ô, bản in và PDF hiện `2,5` và `1.234,50`. Gõ `12.5` hoặc `12,5` đều là 12,5; gõ `1.234,5` là 1234,5. Tệp lưu ra vẫn là số gốc, mở bằng Excel không đổi.
- **Máy cài mới mở ra là tiếng Việt.** Ai đã chọn ngôn ngữ thì giữ nguyên.
- **Cập nhật trong app:** máy cài từ những bản đầu không còn báo "Invalid update address". Máy đang bị lỗi này cần cài bản 1.4.52 bằng bộ cài một lần, từ đó về sau cập nhật trong app bình thường.
- **Văn bản trên trình duyệt:** hiện và giữ được đường kẻ ngang trên, dưới đoạn văn của tệp Word.

## Có gì mới trong 1.4.51
- **Văn bản, hai bảng liền nhau không còn in chồng chữ:** tệp Word có bảng "chữ chạy quanh" (Text wrapping: Around) đứng ngay trước một bảng thường, hay gặp ở phần Bên A / Bên B của hợp đồng, thì bảng sau nằm dưới bảng trước, hết chỗ thì sang trang mới, giống Microsoft Word. In và Xuất PDF cũng đúng theo. Tệp không bị thay đổi, chỉ cần mở lại.

## Có gì mới trong 1.4.50
- **Bảng tính, dán sang tệp khác không mất định dạng:** chép ô rồi dán sang tệp ở thẻ khác hoặc cửa sổ khác giữ đủ giá trị, công thức, phông, cỡ chữ, định dạng số (tiền, kế toán, ngày, phần trăm), màu, viền. Trước đây ô tiền có thể thành chữ, không cộng được. Chuột phải > **Dán** ở thẻ khác dán được ngay, không phải bấm thêm `Ctrl+V`. Ô đã dán hỏng bằng bản trước phải chép và dán lại.
- **Văn bản, chuột phải > Dán sang tài liệu khác:** dán được ngay nội dung vừa chép ở thẻ khác, kể cả ô chép từ Bảng tính. Trước đây lệnh này không dán gì, chỉ hiện hộp thoại nhắc dùng `Ctrl+V`.
- **Dán từ Văn bản sang Bảng tính:** mỗi đoạn một hàng, bảng vào đúng ô, giữ phông, cỡ chữ, màu, viền; số tiền, phần trăm, ngày là số thật. Dán từ Bảng tính sang Văn bản giữ gạch chân và căn phải số.
- **Dán vào Bảng tính từ ứng dụng khác:** tên phông được ghi đúng, lưu rồi mở bằng Microsoft Excel không bị đổi sang phông khác; cỡ chữ lẻ (11,5) không bị làm tròn. Mã có số 0 ở đầu (0987) chép từ Microsoft Excel giữ nguyên số 0.
- **Ảnh trong Bảng tính:** nút nhỏ cạnh ảnh đang chọn không còn đè lên trang Tệp hay thẻ khác khi rời bảng tính. Dấu "!" vàng cạnh ô cũng vậy.

## Có gì mới trong 1.4.49
- **Xuất PDF ngay ở menu Tệp:** Văn bản, Bảng tính, Trình chiếu, Ảnh và tệp chỉ xem đều có mục **Xuất PDF** dưới Lưu Như. Bấm một lần, chọn nơi lưu là xong; tài liệu đang mở giữ nguyên. Lưu Như của Ảnh có thêm kiểu `.pdf`. Bảng tính xuất PDF (cả ở Lưu Như) theo lựa chọn co giãn và hướng giấy gần nhất ở trang In.
- **Sửa ảnh ngay trên trang:** mở tệp ảnh là sửa được luôn, không còn hộp thoại hiện lên. Mọi lệnh nằm sẵn ở thanh ngang phía trên; công cụ sửa ảnh (cắt, xoay, đổi kích thước, hiệu chỉnh màu, loại bỏ nền, kiểu ảnh, mũi tên, khung, bút, chữ) nằm ở cột bên trái; tùy chọn của công cụ đang dùng hiện ở thanh ngang ngay dưới menu.
- Phần đang chỉnh dở tự được áp dụng khi Lưu, In hoặc đổi công cụ. `Enter` áp dụng, `Esc` bỏ, `Ctrl+Z` hoàn tác từng bước. Sửa ảnh JPG nhiều bước liên tiếp không làm ảnh giảm chất lượng dần.
- **Vẽ hình và chú thích trên ảnh nhanh hơn:** mũi tên, khung, bút vẽ, bút dạ quang theo sát chuột cả với ảnh chụp vài chục megapixel và máy yếu. Hoàn tác, thanh trượt Kiểu Ảnh cũng nhanh hơn.
- **Phóng to ảnh:** cuộn tới được cả mép trái và mép trên của ảnh (trước đây phần đó bị khuất), và giữ nguyên chỗ đang nhìn khi thu phóng.
- **Ảnh trong Bảng tính** cũng sửa ngay trên trang đang mở. Sửa lỗi cũ: chỉnh màu hoặc cắt ảnh mà cỡ ảnh không đổi thì trang tính vẫn hiện hình cũ.

## Có gì mới trong 1.4.48
- **Bảng tính giữ đúng phông và cỡ chữ khi lưu:** ô nhập ngày, phần trăm, tô màu hoặc kẻ viền trong cột, hàng đã định dạng sẵn không còn trở về phông mặc định khi mở lại tệp. Tệp đã lưu sai bằng bản trước không tự trở lại: sao chép một ô còn đúng, chọn các ô bị sai, chuột phải > **Dán đặc biệt** > **Định dạng**, rồi lưu.
- **Trình chiếu giữ đúng phông:** phông và cỡ chữ lấy từ chủ đề của tệp `.pptx` hiện đúng thay vì thành Arial. Sửa chữ, tìm và thay, thêm hoặc xóa đối tượng không còn làm mỗi hộp chữ chỉ còn một phông.
- **Văn bản mở nhanh hơn khi app đang mở sẵn:** lúc rảnh, app chuẩn bị trước cả thanh công cụ và phông chữ, mở tệp thì chỉ còn đưa tài liệu vào. Đóng hết tệp Văn bản rồi mở tệp khác cũng vậy. Tệp đầu tiên mở bằng cách bấm đúp lúc app chưa chạy vẫn cần thời gian khởi động như trước.
- **Văn bản trên trình duyệt và máy tính bảng:** gõ vào dòng trống, ô bảng trống giữ đúng phông của chỗ đó.
- **Địa chỉ mã nguồn:** liên kết Mã nguồn trong app và bộ cài trỏ tới kho công khai mới `github.com/greenlight-vn/greenlight-office`.

## Có gì mới trong 1.4.47
- **Trình chiếu phủ kín màn hình:** cửa sổ app đang phóng to mà bấm `F5` thì phần chiếu kín cả màn hình, không còn hở một dải ở chỗ thanh tác vụ Windows. Nút **Toàn màn hình** khi xem PDF và ảnh cũng vậy. Bấm `Esc` thì cửa sổ trở lại đúng cỡ trước đó.
- **Trình chiếu, giao diện tiếng Anh:** chọn EN thì mọi thẻ, nút, menu chuột phải, bảng chọn và màn hình chiếu đều là tiếng Anh, tên lệnh theo Microsoft PowerPoint. Trước đây phần này vẫn là tiếng Việt.
- **Cửa sổ app giữ đúng cỡ:** phóng to rồi thu về nhiều lần, cửa sổ không còn cao dần lên. Lần đầu thu về, cửa sổ nằm giữa màn hình thay vì lệch ra ngoài mép.

## Có gì mới trong 1.4.46
- **Trang In gọn hơn:** bỏ nút gạt chế độ in dưới ô Máy in. Muốn đổi chế độ thì vào Tệp > Tùy chọn > **Chế độ in**.
- **In nét** đổi tên thành **In mặc định**. Cách in và lựa chọn đã lưu trên máy giữ nguyên.
- **Menu Tệp giống nhau ở mọi loại tệp:** nút **Tệp** ở góc trái trên có cùng kiểu, cùng chỗ ở Văn bản, Bảng tính, Trình chiếu, PDF, Ảnh và Tệp nén. Bấm vào đều mở trang Tệp với cùng danh sách: Lưu, Lưu Như, Mở, Đóng, Thông tin, Gần đây, Mới, In, Trợ giúp, Tùy chọn, Gửi phản hồi. Tệp nén không in được nên mục In mờ đi.
- **Lưu Như** có thêm ở Trình chiếu (`.pptx`, `.pdf`), PDF, Tệp nén và tệp chỉ xem; phím `F12` dùng được ở các loại tệp này.
- **Ảnh, Trình chiếu:** sau khi lưu sang tên khác, lần Lưu sau ghi thẳng vào tệp mới, không hỏi lại nơi lưu.
- **Trình chiếu, làm mờ và đổi màu ngay trên trang:** bấm vào hình hoặc ảnh là hiện thanh nút nhanh bên cạnh: **Tô màu, Viền, Làm mờ, Hiệu ứng**; với ảnh là **Làm mờ, Màu ảnh, Chỉnh sáng, Cắt ảnh**. Rê chuột trên bảng màu hoặc kéo trong ô pha màu thì đối tượng đổi theo ngay, rời chuột thì trở lại.
- **Trình chiếu, thẻ Định dạng và menu chuột phải** cho hình, ảnh, hộp chữ: kiểu mẫu, chuyển màu, đổ bóng, phát sáng, viền mềm, phản chiếu, đổi hình, cắt ảnh theo hình, đổi ảnh, đặt lại ảnh, kích thước theo cm.
- **Trình chiếu, thao tác chuột như PowerPoint:** 8 điểm kéo quanh khung, nút xoay, đường gióng bắt dính khi di chuyển, nhấp đúp vào hình để gõ chữ bên trong, dán ảnh và chữ từ ứng dụng khác, thả tệp ảnh vào trang. Thư viện có 36 hình.
- **Trình chiếu, giữ tệp gốc tốt hơn:** đổi màu, độ mờ, viền, vị trí, kích thước trong tệp `.pptx` có sẵn được ghi thẳng vào tệp gốc, không còn làm mất hoạt ảnh và định dạng phức tạp. Các hình như mũi tên, ngôi sao, tam giác trong tệp có sẵn hiện đúng hình thay vì thành chữ nhật.
- **Trình chiếu, con trỏ laser:** đang chiếu bấm `Ctrl+L`, nút **Laser** ở góc dưới trái, hoặc chuột phải > **Con trỏ laser**. Có ba màu đỏ, xanh lá, xanh dương. Giữ `Ctrl` và nhấn giữ chuột trái để dùng tạm. Muốn lần chiếu nào cũng có sẵn thì bật **Con trỏ laser** ở thẻ Trình chiếu. Chuột phải khi đang chiếu nay có menu.
- **Trình chiếu:** vừa mở tệp hoặc vừa chuyển thẻ mà bấm `F5` thì phím mũi tên, phím cách dùng được ngay, không phải bấm chuột vào trang chiếu trước.

## Có gì mới trong 1.4.45
- **Kéo thẻ ra thành cửa sổ riêng, như thẻ của Chrome** (app Windows): nắm một thẻ tệp trên thanh tiêu đề, kéo ra khỏi hàng thẻ rồi thả, tệp đó mở thành một cửa sổ GreenLight Office riêng ngay chỗ thả. Cách khác: chuột phải vào thẻ > **Chuyển sang cửa sổ mới**. Cửa sổ chỉ có một thẻ thì kéo thẻ là dời cả cửa sổ.
- **Gộp và đổi chỗ thẻ:** kéo thẻ thả lên hàng thẻ của một cửa sổ GreenLight Office khác để gộp vào cửa sổ đó, vạch xanh báo chỗ thẻ sẽ chèn vào; cửa sổ cũ hết thẻ thì tự đóng. Kéo ngang trong hàng thẻ để đổi thứ tự các thẻ, bấm `Esc` lúc đang kéo để thôi.
- **Phần đang sửa dở đi theo thẻ:** tệp chưa lưu sang cửa sổ mới vẫn giữ nguyên thay đổi và dấu chưa lưu, bấm `Ctrl+S` ở đó vẫn ghi đè đúng tệp gốc, bản tự động lưu cũng đi theo. Lịch sử Hoàn tác, vị trí con trỏ và vị trí cuộn không đi theo vì tài liệu được mở lại ở cửa sổ mới. Cửa sổ kia không nhận được thì thẻ hiện lại ở cửa sổ cũ, không mất gì.
- **Nhiều cửa sổ trong một app:** tệp đang mở ở một cửa sổ mà mở lần nữa thì app đưa đúng cửa sổ và thẻ đó lên, không mở thành hai bản. Nút X chỉ đóng cửa sổ đó và hỏi lưu các tệp chưa lưu của nó; app thoát khi cửa sổ cuối cùng đóng. Cài bản cập nhật sẽ đóng mọi cửa sổ, app hỏi trước nếu còn tệp chưa lưu.
- **Chuột trên thẻ:** bấm nút giữa (bánh xe) vào thẻ để đóng thẻ; chuột phải vào thẻ có **Chuyển sang cửa sổ mới** và **Đóng**.
- **Mọi nút In đều mở trang In của GreenLight:** nút In ở cửa sổ xem PDF và tệp chỉ xem, nút In trên thanh công cụ của trình soạn Văn bản, và mọi lệnh In của Trình chiếu giờ mở trang `Tệp > In` (xem trước, chọn máy in, số bản, khổ giấy) thay vì hộp thoại in của Windows. Muốn dùng hộp thoại của Windows thì bấm **In bằng hộp thoại của hệ thống…** ngay trên trang In.
- **Trình chiếu có trang In đầy đủ:** xem trước từng trang chiếu, in tất cả, trang hiện tại hoặc gõ số trang, in 2 mặt, nhiều trang mỗi tờ, **Xuất PDF** giữ khổ 16:9. In ra giấy A4 thì trang chiếu tự nằm ngang và co vừa giấy. Trang ẩn không được in.
- **Văn bản:** mục **In phần được chọn** ở menu chuột phải mở trang In với đúng phần đang chọn, có xem trước và In nét như in cả tài liệu.
- `Ctrl+P` / `Ctrl+F2` mở trang In ở mọi loại tệp; `Ctrl+Shift+P` và mục **In** ở menu chuột phải của cửa sổ không còn mở hộp thoại in của trình duyệt.
- **Trình chiếu:** sửa lỗi bấm nút cài đặt trong khung Trợ lý AI rồi quay lại thì mất phần đang sửa chưa lưu.
- **Văn bản:** sửa lỗi sau khi Lưu hoặc mở trang In đúng lúc trình soạn đang ghi nhận phần vừa gõ, có lúc app không còn nhận ra các chỉnh sửa tiếp theo: thẻ không hiện dấu chưa lưu, không tự động lưu, đóng app không hỏi lưu. Hay gặp nhất khi gõ xong vào ngay `Tệp > Lưu` với tài liệu dài.
- **Văn bản:** lưu xong thẻ không còn hiện lại dấu chưa lưu khi không sửa gì thêm; gõ tiếp ngay sau khi lưu thì dấu hiện lại tức thì.
- **Trợ lý AI:** thêm nút **Cập nhật model mới nhất** ở trang quản trị (mục Mô hình AI) và ở Tệp > Tùy chọn > Trợ lý AI cho cả Claude, Gemini, GPT. Chọn được ngay Claude Sonnet 5.6 và Opus 5.6; khi nhà cung cấp ra model mới chỉ cần bấm nút, không phải chờ bản cập nhật.
- **Trang quản trị > Trợ lý AI:** trước khi đổi model cho các máy dùng khóa công ty, trang hỏi lại rồi gọi thử model đó; không dùng được thì báo lý do và giữ model cũ. Có lời nhắc khi model đang dùng sắp bị ngừng.
- Máy dùng token công ty tặng hiện rõ model quản trị viên đang chọn (trong Tùy chọn và ở đầu khung AI).
- Khóa API riêng của Claude: nút **Kiểm tra & lưu** gọi thử đúng kiểu yêu cầu thật của model đã chọn, nên model nào lưu được là dùng được.

## Có gì mới trong 1.4.44
- **Văn bản mở nhanh hơn:** app chuẩn bị sẵn khung trình soạn lúc rảnh, mở tệp thì đưa tài liệu vào ngay thay vì nạp lại cả trình soạn. Máy có dưới 6 GB bộ nhớ hoặc WebView2 đời cũ thì khung được nạp song song với việc đọc tệp.
- **Bảng tính mở nhanh hơn và không làm đứng cửa sổ:** tệp Excel được đọc ở luồng riêng. Tệp khai sai vùng dữ liệu không còn làm treo app, và các ô nằm ngoài vùng khai báo không còn bị mất khi mở.
- **PDF nhiều trang:** hiện trang đầu trước, kích thước các trang sau nạp dần. Tệp từ 2 MB trở lên mở nhẹ hơn vì không còn phải mã hoá qua lại.
- **Trợ lý AI tốn ít token hơn:** mỗi câu hỏi chỉ gửi bản chụp tài liệu mới nhất, không gửi lại các bản cũ. Bấm Dừng giữa chừng rồi hỏi tiếp không còn báo lỗi.
- **Mở hai tệp trùng tên ở hai thư mục** thì hiện đủ hai thẻ; danh sách Gần đây cũng giữ đủ cả hai.
- **An toàn hơn khi mở tệp lạ:** tệp Word không tự gọi ra mạng (có ảnh lấy từ trang web thì app hỏi trước khi tải), không chèn được mã vào app; liên kết và phông chữ trong tệp được kiểm tra. Mở lại tệp ở một máy khác trong mạng mà app chưa từng dùng thì app hỏi một lần. Giải nén không ghi đè tệp đang có và giữ dấu "tải từ Internet" của Windows.
- **Chọn bản ổn định hay bản thử nghiệm:** Tệp > Tùy chọn > **Kênh cập nhật** có nút gạt. Mặc định là bản ổn định. Bật bản thử nghiệm thì nhận tính năng mới sớm hơn; tắt đi thì có nút quay về bản ổn định.
- **Trang quản trị > Phát hành:** gửi bản mới vào kênh thử nghiệm trước, xem số máy đang dùng, thử ổn thì bấm **Chuyển sang ổn định** để mọi người nhận. Có thể ngừng phát một bản lỗi hoặc đưa bản ổn định về thử nghiệm.
- **Trang quản trị > Trợ lý AI:** thêm **Giới hạn mỗi ngày của cả máy chủ** (mặc định 50 triệu token) và ô **Máy mới phải được duyệt trước**. Các máy đang dùng không bị ảnh hưởng.
- **Cuộn hàng thẻ khi mở nhiều tệp:** các thẻ dài hơn cửa sổ thì hiện mũi tên **‹ ›** ở hai đầu, lăn chuột trên hàng thẻ cũng cuộn được. Mở tệp mới hoặc chuyển thẻ thì hàng thẻ tự cuộn tới thẻ đang mở; nút Trang chủ luôn đứng yên bên trái.
- **Dán đặc biệt trong Bảng tính giống Microsoft Excel:** chuột phải có hàng nút **Tùy chọn dán** (Dán, Giá trị, Công thức, Chuyển hàng thành cột, Định dạng, Dán liên kết), trỏ vào **Dán đặc biệt** để xem đủ các kiểu. Nút **Dán** trên thẻ Trang chủ có thêm mũi tên mở bảng này. `Ctrl+Alt+V` mở hộp thoại có Cộng, Trừ, Nhân, Chia và Bỏ qua ô trống; `Ctrl+Shift+V` dán giá trị ngay. Ô chép từ Microsoft Excel hoặc trang web: chọn kiểu dán rồi bấm `Ctrl+V`.
- **Ẩn và Bỏ ẩn hàng, cột bằng chuột phải:** chọn hàng hoặc cột rồi chuột phải > **Ẩn**; chuột phải ở hàng, cột bên cạnh > **Bỏ ẩn** để hiện lại. Phím tắt như Excel: `Ctrl+9`, `Ctrl+Shift+9` cho hàng, `Ctrl+0`, `Ctrl+Shift+0` cho cột. Bấm chuột phải ở tiêu đề hàng thì menu chỉ còn lệnh của hàng, ở tiêu đề cột thì chỉ còn lệnh của cột.
- **Văn bản:** sửa lỗi thỉnh thoảng một tệp mở mãi không xong, phải đóng thẻ rồi mở lại.
- **Văn bản:** bấm **Ctrl+P** rồi **Esc** là đóng được trang In ngay, không phải bấm chuột vào trang In trước.

## Có gì mới trong 1.4.43
- **In nét (mới):** Văn bản, Bảng tính và PDF gửi thẳng tệp PDF tới máy in bằng PDFium, cùng lõi in mà Chrome/Edge dùng khi in bằng hộp thoại của hệ thống. Chữ và đường kẻ in ra sắc nét, đúng 100% khổ trang, trang ngang trong văn bản dọc vẫn tự xoay như trước. Cách cũ (chụp mỗi trang thành ảnh 600 dpi) vẫn còn để dùng khi cần.
- Trang In có nút gạt **In nét (mới) / In tương thích (cách cũ)**, đổi được cả ở Tệp > Tùy chọn > Chế độ in. Khi chọn khổ giấy, hướng giấy, lề khác hoặc nhiều trang trên một tờ, hay khi tệp không in nét được (PDF cấm in, ô biểu mẫu không vẽ được, máy in ảo như Microsoft Print to PDF...), app tự in bằng cách cũ và ghi lý do ngay dưới nút In. In nét chạy trong một tiến trình riêng nên tệp PDF hỏng không làm tắt app.

## Có gì mới trong 1.4.42
- **Mở app nhanh hơn:** bỏ màn hình logo chờ 2 giây. Giao diện hiện ngay khi nạp xong (thường dưới nửa giây); logo chỉ còn hiện khi máy nạp lâu. Bấm đúp một tệp trong Explorer cũng vào tài liệu sớm hơn chừng đó.
- **Xem PDF nhẹ và mượt hơn:** app chỉ vẽ các trang đang nhìn thay vì vẽ hết mọi trang ngay khi mở. Tệp PDF nhiều trang mở xong là có đủ số trang và thanh cuộn, tốn ít bộ nhớ hơn hẳn (tệp 150 trang: từ khoảng 2 GB xuống vài chục MB), cuộn, phóng to và xoay trang nhanh hơn.
- Trình soạn Bảng tính được nạp sẵn sớm hơn sau khi mở app, nên tệp Excel đầu tiên mở nhanh hơn. Sửa trang chiếu không còn làm cả app vẽ lại sau mỗi thao tác.
- Bảng tính: bỏ thanh thu phóng bị trùng ở góc dưới phải, chỉ còn một thanh ở thanh trạng thái.

## Có gì mới trong 1.4.41
- Sửa lỗi của 1.4.39 và 1.4.40: trang In không thấy máy in nào (báo "Windows liệt kê máy in quá lâu"), không in thẳng ra máy in được và Xuất PDF không chạy. Nguyên nhân là bản 1.4.39 lỡ xoá mất các lệnh máy in trong phần chương trình Windows; bản này trả lại đầy đủ. Bản in vẫn dựng ở 600 dpi theo máy in để chữ không mờ.

## Có gì mới trong 1.4.40
- Sửa trang In báo "Timeout" và "Chưa cài máy in nào" trên máy có máy in mạng đang tắt hoặc mất kết nối: app đọc thông tin từng máy in song song và chỉ chờ tối đa vài giây, máy in nào chậm vẫn hiện trong danh sách.
- Thêm liên kết **In bằng hộp thoại của hệ thống…** dưới ô Máy in, để in qua hộp thoại in của Windows khi cần.

## Có gì mới trong 1.4.39
- Sửa lỗi bản 1.4.38: bấm In trong Văn bản bị treo ở "Đang in..." và PDF in ra vẫn mờ. App bỏ cách in qua trình xem PDF ẩn, quay về cách in đã chạy ổn nhưng dựng mỗi trang ở đúng độ phân giải của máy in (600 dpi với máy laser, trước đây 200 dpi) nên chữ in ra nét. Chỉ dựng các trang đã chọn để in nhanh hơn, và chờ ảnh trang sẵn sàng rồi mới gửi máy in.

## Có gì mới trong 1.4.38
- Thử in Văn bản, Bảng tính và PDF dạng chữ (vector) qua trình xem PDF ẩn (đã bỏ ở 1.4.39 vì bị treo trên một số máy).

## Có gì mới trong 1.4.37
- Thanh tiến trình khi mở tệp: bấm mở hoặc bấm đúp tệp trong Explorer là thẻ tài liệu hiện ngay với thanh tiến trình và bước đang làm (đọc tệp, chuẩn bị tài liệu, nạp trình soạn thảo, hiển thị), chờ lâu thì hiện số giây. Sau khi cập nhật app không còn phải lập lại danh sách phông chữ (trước đây làm lần mở Word đầu tiên sau mỗi bản cập nhật chậm thêm khoảng 10 giây); khi vừa cài thêm phông, app mở ngay bằng danh sách cũ và lập danh sách mới ở nền.
- Số trang đang xem: PDF hiện **Trang X / Y** ở thanh trạng thái; Bảng tính hiện trang tính đang xem trên tổng số trang tính; Trình chiếu hiện trang chiếu đang xem trên tổng số. Khung xem trước khi in của PDF và Trình chiếu cũng ghi **Trang X / Y**.
- Thanh Truy nhập Nhanh ở góc trái trên có đủ 5 nút **Lưu, Hoàn tác, Làm lại, Mở, In** trong Văn bản, Bảng tính, Trình chiếu và PDF.
- Trang Trợ giúp gọn hơn: bỏ khối phiên bản và tải về; có nút **Giao diện** (sáng/tối/theo mùa) ngay cạnh nút đổi ngôn ngữ.
- Tệp > Thông tin ứng dụng thu gọn thành hai cột: logo cùng bản quyền, nhãn hiệu và liên kết ở cột trái, thông tin phiên bản ở cột phải; điều khoản và giấy phép mở ra bên dưới.
- Tệp > Tùy chọn: các thẻ được xếp vào cột còn trống, không còn khoảng trống lớn giữa các thẻ, tự xếp lại khi đổi cỡ cửa sổ.

## Có gì mới trong 1.4.34
- Bảng tính có rất nhiều công thức (hàng chục nghìn ô SUMIFS, INDEX/MATCH theo tên vùng) mở nhanh và dùng được ngay: công thức được tính lại ở chế độ chạy nền, gõ và cuộn không bị đơ; sửa một ô thì các ô liên quan cũng được tính lại ở nền.
- Sửa lỗi bảng tính có quy tắc tô màu dùng hàm `_xludf.` (thường gặp ở tệp xuất từ Google Trang tính) bị ghi số 0 vào ô trống sau khi tính, làm sai mã và số tồn. Quy tắc vẫn được giữ khi lưu.
- Tệp bảng tính vừa mở không còn bị đánh dấu "đã sửa" chỉ vì công thức được tính lại.
- In văn bản Word: trang được co cho vừa khổ giấy của máy in, bảng không còn bị hụt bên phải; trang ngang được giữ nguyên trang.

## Có gì mới trong 1.4.33
- Token AI GreenLight tặng có thể tính theo ngày: mỗi máy được dùng miễn phí một số token mỗi ngày, 0 giờ mỗi ngày (giờ Việt Nam) lại về đúng mức đó, không cộng dồn. Hết token trong ngày, khung Trợ lý AI báo giờ được làm mới; muốn dùng tiếp ngay thì nhập khóa API riêng trong Tệp > Tùy chọn > Trợ lý AI.
- Tùy chọn > Trợ lý AI hiện số token tặng mỗi ngày, số đã dùng hôm nay và giờ làm mới.
- Trang quản trị: ô khóa API của công ty không còn bị trình duyệt tự điền mật khẩu; thêm mục cài đặt tặng token theo ngày.
- Bản di động: phóng to/thu nhỏ mượt hơn khi xem PDF và trình chiếu, mở được tệp nén ZIP/RAR.

## Có gì mới trong 1.4.32
- Trợ lý AI cho biết tiến trình: khung trò chuyện hiện việc đang làm (đang chờ mẫu nào trả lời, đang viết, đang thao tác gì) kèm số giây; Gemini và GPT hiện chữ chạy dần như Claude.
- Gemini quá tải (lỗi 503), không trả lời sau 45 giây hoặc hết lượt miễn phí trong ngày của một mẫu: app tự thử lại, tự chuyển sang mẫu Gemini khác và ghi rõ trong khung trò chuyện. Hết lượt gọi mỗi phút thì app tự chờ rồi chạy tiếp. Không còn cảnh "Đang xử lý" vô hạn.
- Ô kết nối Gemini: có nút **Dán khóa**; chỉ khi bấm **Kết nối** app mới kiểm tra, hiện từng bước, có nút **Dừng**. App gọi thử cùng lúc vài mẫu và chọn mẫu ưu tiên nhất đang trả lời được (ưu tiên gemini-4-hydrogen).
- Tùy chọn > Trợ lý AI: **Kiểm tra & lưu** hiện bước đang kiểm tra và số giây, tối đa 20 giây mỗi bước, có nút **Dừng**.
- Lưu ý gói Gemini miễn phí của Google giới hạn số lượt mỗi ngày theo từng mẫu (ví dụ 20 lượt mỗi ngày với mẫu mới nhất).
- `Ctrl+P` (và `Ctrl+F2`) mở trang In để chọn máy in, như Word và Excel; trước đây phím này mở trang Thông tin. Trong Trình chiếu, `Ctrl+P` mở thẳng hộp thoại in, mỗi trang chiếu một trang giấy (thẻ Tệp cũng có nút In).
- `F12` hoặc `Ctrl+Shift+S` mở trang Lưu Như; `Alt+F` mở thẻ Tệp; `Ctrl+O` hoặc `Ctrl+F12` mở tệp.
- `Ctrl+N` tạo tệp mới cùng loại với tệp đang mở (Excel ra bảng tính, Trình chiếu ra bài trình chiếu).
- `Ctrl+W` hoặc `Ctrl+F4` đóng tab; `Ctrl+Tab` và `Ctrl+Shift+Tab` chuyển tab.
- `F1` mở Trợ giúp và cuộn tới bảng phím tắt, chia nhóm theo Văn bản, Bảng tính, Trình chiếu, PDF.
- Các phím trên chạy cả khi con trỏ đang ở trong trình soạn ONLYOFFICE hoặc trình soạn Trình chiếu. Phím định dạng của trình soạn (`Ctrl+B/I/U`, `Ctrl+Z/Y`, `Ctrl+F/H`) giữ nguyên.
- Trong app Windows, `F5` và `Ctrl+R` không còn tải lại cửa sổ làm mất tài liệu đang mở.

## Có gì mới trong 1.4.31
- Mở tệp là sửa được ngay: app máy tính không còn bước **Cho phép Soạn thảo**. Văn bản (`.docx`, `.doc`, `.rtf`, `.odt`) và Trình chiếu (`.pptx`) mở thẳng vào trình soạn, giống Bảng tính. Trợ lý AI vì thế cũng dùng được ngay sau khi mở tệp. Chỉ còn mở ở dạng xem trước khi trình soạn chưa giữ được đúng bản gốc: bài trình chiếu có bảng, biểu đồ, SmartArt hoặc đối tượng nhúng; tệp `.txt`, `.log`, `.md`; và máy không có lõi ONLYOFFICE. App di động vẫn mở ở dạng xem trước như cũ.
- Mở tệp nhanh hơn: Văn bản chỉ nạp trình soạn một lần (trước đây nạp một lần để xem, một lần nữa khi bấm Cho phép Soạn thảo). App nạp sẵn mã trình soạn lúc rảnh ngay sau khi khởi động, và giữ lại mã của lõi ONLYOFFICE để các lần mở sau không phải tải lại.
- Trang chủ mới dạng bảng điều khiển (mục Tổng quan): lời cảm ơn kèm số ngày bạn đã dùng, số lần mở app và số tệp đã mở; khung Hệ thống hiện phần cứng của chính máy (CPU, RAM, ổ đĩa, mạng, phiên bản Windows, cập nhật mỗi 2 giây); nút tạo mới nhanh; danh sách tệp gần đây ở cột phải.
- Khung thời tiết ở góc phải trên: nhiệt độ, độ ẩm, gió, dự báo 5 ngày. Bấm tên thành phố để đổi (mặc định Hà Nội) hoặc tìm thành phố bất kỳ; có thể tắt. Dữ liệu của Open-Meteo, app không dò vị trí máy.
- Mã thiết bị `GL-XXXX-XXXX` hiện ở Trang chủ (nút Sao chép). Phản hồi gửi từ app kèm mã này.
- Trang quản trị: mục Thiết bị mới (tìm theo mã, nền tảng, phiên bản, lần đầu/lần cuối, số lần mở, số phản hồi, token AI), thống kê phiên bản đang dùng trên mọi thiết bị, xem phản hồi của từng thiết bị, **Tặng token** AI cho một thiết bị cụ thể (cũng có ở mục Trợ lý AI).
- Chính sách quyền riêng tư cập nhật: phản hồi kèm mã thiết bị; thời tiết lấy từ Open-Meteo theo thành phố bạn chọn; thông tin phần cứng chỉ hiển thị trên máy.
- Trợ lý AI ưu tiên Gemini bằng tài khoản Google của người dùng: lần đầu mở khung AI hiện ô **Dùng Gemini bằng tài khoản Google của bạn**. Bấm **Đăng nhập Google**, trình duyệt mặc định mở trang khóa API của Google AI Studio; đăng nhập, bấm Create API key, bấm sao chép rồi quay lại app, app tự nhận khóa, kiểm tra và lưu. AI chạy bằng hạn mức Gemini của chính người dùng. Token GreenLight tặng (Claude) và các ô nhập khóa API Claude, GPT, Gemini vẫn giữ nguyên; máy có token tặng chuyển sang Claude bằng nút **Dùng token GreenLight tặng (Claude)**. Máy đã lưu lựa chọn AI trước đó không bị đổi.


## Có gì mới trong 1.4.30
- Trợ lý AI thao tác được trên nội dung có sẵn của Văn bản: bôi màu (bôi vàng), in đậm, đổi màu, cỡ chữ cho từ hay cụm từ tìm được (`format_text`, tìm được cả khi chữ bị chia nhỏ như tệp chuyển từ PDF); căn lề, giãn dòng, đổi kiểu đoạn văn (`format_paragraphs`); thêm/xóa hàng cột, sửa chữ trong ô, gộp ô, tô nền, kẻ viền bảng (`edit_table`, `format_table`); đổi kích thước, kiểu bao chữ, căn chỉnh, xoay, xóa hình ảnh (`edit_image`); chèn ảnh đính kèm ngay sau một đoạn chữ. Mỗi thao tác hoàn tác được bằng Ctrl+Z.
- Trợ lý AI trong Bảng tính: kẻ viền, gạch chân, đổi phông, căn dọc (`format_range`); tô màu các ô theo chữ tìm được (`format_matching_cells`); thêm/xóa/ẩn hàng cột và đổi độ rộng (`edit_rows_columns`); gộp ô (`merge_cells`); chèn, di chuyển, đổi cỡ, xóa hình ảnh (`insert_attachment_image`, `edit_image`).

- PDF: thẻ Chỉnh sửa mới. Thêm chữ (có dấu tiếng Việt, chọn phông, cỡ, đậm, nghiêng, màu), sửa một dòng chữ có sẵn, thêm ảnh, xóa (che) một vùng, xoay, xóa, chèn trang trắng và đổi thứ tự trang. Lưu ghi lại tệp PDF; chữ ký số cũ trong tệp sẽ mất hiệu lực (app có cảnh báo).

## Có gì mới trong 1.4.29
- Trình soạn Văn bản: danh sách ngôn ngữ của chữ (thanh trạng thái, thẻ Cộng tác, menu chuột phải) gọn lại, chỉ còn Tiếng Việt và tiếng Anh (United States, United Kingdom).

## Có gì mới trong 1.4.28
- PDF: sửa lỗi trang trắng khi mở PDF quét. Các trang là ảnh quét đen trắng (nén CCITT/JBIG2, thường từ máy quét, máy photocopy) và ảnh JPEG 2000 nay hiển thị và in được, kể cả khi ngoại tuyến.
- PDF dùng phông không nhúng hoặc phông chữ Trung, Nhật, Hàn hiển thị đúng hơn nhờ đóng kèm bộ phông chuẩn và bảng mã của PDF.js.

## Có gì mới trong 1.4.27
- Lưu thành chọn được đường dẫn: Tệp > Lưu thành có ô Lưu vào và nút Chọn thư mục… để chọn thư mục và tên tệp trước khi bấm Lưu. Lưu (Ctrl+S) ghi thẳng lên tệp đang mở. Tệp > Thông tin hiện vị trí tệp.
- Trình soạn Văn bản ONLYOFFICE là mặc định: bỏ khung chọn trình soạn trong Tùy chọn; ẩn thẻ Tệp riêng của ONLYOFFICE, chỉ còn thẻ Tệp của GreenLight; chữ ONLYOFFICE chuyển sang góc phải.
- Trợ lý AI trở lại trong trình soạn Văn bản: nút ✦ AI mở khung bên phải, AI đọc, chèn, thay, tìm và thay chữ, chèn ảnh đính kèm, đổi khổ giấy và lề ngay trong tài liệu.
- Trợ lý AI dùng được với GPT (OpenAI) và Gemini (Google) ngoài Claude: Tệp > Tùy chọn > Trợ lý AI, nhập API key rồi bấm Kiểm tra & lưu. App gọi thử thật và chỉ lưu khi khóa dùng được; nếu không, app nói rõ lý do (khóa sai, tài khoản chưa nạp tiền, hết hạn mức, không có quyền dùng mẫu).
- Phông tiếng Việt: sửa lỗi ô kiểu hiện sai dấu ("Tiờu đề") khi kiểu dùng phông đời cũ như `.VnTime`; bộ cài kèm 18 bộ phông Unicode có đủ dấu tiếng Việt (giấy phép mở OFL). Phông TCVN3/VNI đời cũ không có giấy phép mở nên không kèm; máy đã cài thì vẫn dùng được.
- Trang Tùy chọn xếp nhiều cột để ít phải cuộn.
- Bộ cài: bỏ trình soạn macro của ONLYOFFICE (khoảng 25 MB trước khi nén); macro trong tài liệu không chạy.
- GreenLight Office là phần mềm miễn phí, mã nguồn mở cho mọi người, phát hành theo giấy phép GNU AGPL v3. Không cần khóa bản quyền hay đăng ký.
- Tệp > Tùy chọn > Thông tin ứng dụng ghi rõ giấy phép, liên kết mã nguồn, và có bốn mục xem ngay trong app: Điều khoản sử dụng và quyền riêng tư, Giấy phép (GNU AGPL v3), Giấy phép mã nguồn mở của các thư viện, Mã nguồn.
- Ghi nhận ONLYOFFICE rõ hơn: trình soạn Văn bản và bộ chuyển đổi dựa trên ONLYOFFICE Docs của Ascensio System SIA, đã được GreenLight sửa đổi; GreenLight Office không phải phần mềm ONLYOFFICE gốc.
- Xem `.pptx` (Dạng xem được Bảo vệ) dùng bộ đọc của chính GreenLight Presentation thay cho thư viện `pptx-preview` không có mã nguồn. Tệp có biểu đồ, SmartArt hoặc đối tượng nhúng được tự chuyển sang PDF để xem.
- Cửa sổ tệp nén đọc `.rar` bằng libarchive (giấy phép BSD) thay cho mã UnRAR. Tệp `.rar` có mật khẩu chưa mở được trong cửa sổ này; dùng chuột phải trong Explorer > GreenLight ZIP > Giải nén, hoặc nhờ người gửi nén lại thành `.zip`.
- Bộ cài chép `LICENSE.txt` và `THIRD-PARTY-NOTICES.txt` vào thư mục cài; mục GreenLight Office trong Settings > Apps của Windows có ghi giấy phép và địa chỉ mã nguồn.

## Giấy phép, mã nguồn mở và điều khoản sử dụng
GreenLight Office miễn phí cho mọi người, dùng cho cá nhân lẫn công việc, cài trên bao nhiêu máy tùy ý. Phần mềm phát hành theo giấy phép GNU Affero General Public License phiên bản 3 (AGPL v3): ai cũng được dùng, sao chép, sửa đổi và phát hành lại, với điều kiện giữ nguyên thông báo bản quyền và phát hành bản sửa đổi theo cùng giấy phép kèm mã nguồn. Mã nguồn: https://github.com/greenlight-vn/greenlight-office. Phần mềm được cung cấp "nguyên trạng", không kèm bảo hành; hãy sao lưu tệp quan trọng. Tệp được xử lý trên máy; máy chủ GreenLight chỉ nhận yêu cầu kiểm tra cập nhật, thống kê ẩn danh (mã máy ngẫu nhiên, phiên bản, loại tệp đã mở), phản hồi do người dùng gửi, tệp cần chuyển đổi khi chọn chế độ Trực tuyến, và yêu cầu Trợ lý AI khi dùng token GreenLight tặng. Xem đầy đủ trong Tệp > Tùy chọn > Thông tin ứng dụng. Trình soạn Văn bản và bộ chuyển đổi dựa trên ONLYOFFICE Docs (© Ascensio System SIA, AGPL v3), đã được GreenLight sửa đổi năm 2026. ONLYOFFICE is a trademark of Ascensio System SIA. GreenLight Office không phải phần mềm ONLYOFFICE gốc, không thuộc và không được Ascensio System SIA bảo trợ. Các thư viện khác (Univer, SheetJS, TipTap, PDF.js...) dùng theo giấy phép riêng, liệt kê trong `THIRD-PARTY-NOTICES.txt`.

## Có gì mới trong 1.4.26
- Lưu ghi đè tệp gốc: tệp mở từ máy khi bấm Lưu (Ctrl+S) được ghi thẳng lên chính tệp đó thay vì tải bản sao vào Downloads. Tệp mới, tệp đổi định dạng (`.xls` → `.xlsx`, `.doc` → `.docx`) và Lưu Như mở hộp thoại Lưu của Windows để chọn nơi cất.
- Tự động lưu: cứ 2 phút, tài liệu đang có thay đổi chưa lưu (Văn bản, Bảng tính, Trình chiếu, PDF, Ảnh, ZIP) được ghi một bản vào `%LOCALAPPDATA%\GreenLightOffice\AutoSave`. Tệp gốc không bị đụng tới. Nếu app tắt đột ngột, lần mở sau hiện hộp Khôi phục tài liệu.
- Hỏi lưu khi đóng: bấm X để đóng app, app kiểm tra từng tệp chưa lưu và hỏi lần lượt Lưu / Không lưu / Hủy như Microsoft Office. Đóng một thẻ chưa lưu cũng hỏi như vậy.
- Nút Mở dùng hộp thoại Mở của Windows; mục Gần đây mở lại bản mới nhất của tệp trên đĩa.
- Chuyển định dạng cũ ngay trên máy: `.doc`, `.rtf`, `.odt`, `.xls`, `.xlsb`, `.ods`, `.ppt`, `.pps`, `.odp` được bộ chuyển cài sẵn đổi sang định dạng mới hoặc PDF mà không gửi lên máy chủ. Tệp > Tùy chọn > Chuyển đổi định dạng có nút gạt Ngoại tuyến (mặc định) hoặc Trực tuyến.
- Tùy chọn > Tự động lưu: nút gạt bật/tắt, đường dẫn thư mục lưu và nút Mở thư mục.
- Giao diện kiểu Office 2024: hộp thoại, menu, nút, trang Tệp và trang Tùy chọn phẳng, bo góc, bóng mềm; chức năng giữ nguyên.
- Trợ giúp: bỏ dòng báo dung lượng bộ cài.

## Lưu tệp, tự động lưu và hỏi lưu khi đóng
Áp dụng cho app Windows từ 1.4.26. Lưu (Ctrl+S) ghi đè tệp gốc và thông báo hiện đường dẫn đã lưu. App hỏi nơi lưu khi tệp chưa có trên máy (tệp mới, tệp kéo thả vào cửa sổ), khi phải đổi định dạng, và khi chọn Tệp > Lưu Như; xuất PDF luôn hỏi nơi lưu và không đổi tệp đang sửa. Tự động lưu chạy mỗi 2 phút cho tài liệu có thay đổi, ghi vào thư mục `%LOCALAPPDATA%\GreenLightOffice\AutoSave`; bản này bị xoá khi Lưu hoặc đóng tài liệu, bản sót lại quá 30 ngày được dọn. Khi bấm X, mỗi tệp chưa lưu hiện một hộp hỏi: Lưu ghi đè tệp gốc rồi đóng, Không lưu bỏ thay đổi, Hủy dừng việc đóng app. Bản chạy trên trình duyệt vẫn tải tệp về khi Lưu và không có tự động lưu. Tắt hoặc bật tự động lưu ở Tệp > Tùy chọn > Tự động lưu; mỗi bản trong thư mục có tên gồm một mã ngắn, dấu `~` và tên tệp, mở được như tệp thường.

## Chuyển đổi định dạng cũ: Ngoại tuyến hay Trực tuyến
Tệp > Tùy chọn > Chuyển đổi định dạng. Ngoại tuyến (mặc định): bộ chuyển x2t của lõi ONLYOFFICE cài kèm app Windows đổi tệp ngay trên máy, tệp không rời máy và không cần mạng; nếu lỗi, app báo lỗi chứ không tự gửi tệp đi. Trực tuyến: gửi tệp lên máy chủ GreenLight để chuyển, cần mạng; nên thử khi tệp hiển thị chưa đúng ở chế độ Ngoại tuyến. Thiết bị không có bộ chuyển (trình duyệt, điện thoại) luôn dùng máy chủ. Để chuyển Trình chiếu sang PDF ngoại tuyến, bộ cài kèm thêm phần mã trình chiếu của ONLYOFFICE (khoảng 2,3 MB nén).

## Trình soạn Word bằng lõi ONLYOFFICE
Bộ cài Windows kèm lõi ONLYOFFICE Docs 10.0. Tệp Văn bản (`.docx`, `.doc`, `.rtf`, `.odt`) mở và sửa bằng trình soạn ONLYOFFICE ngay trên máy, không cần mạng: mở tệp là sửa được ngay (không còn bước Cho phép Soạn thảo), Ctrl+S lưu lại đúng tệp đang mở (`.doc` cũ được lưu thành `.docx`), Tệp > Lưu thành để chọn nơi lưu hoặc xuất `.pdf`, Ctrl+P để in, ✦ AI để mở Trợ lý AI. Từ 1.4.27 đây là trình soạn duy nhất cho Văn bản; trình soạn cũ chỉ tự bật khi máy không có lõi hoặc lõi lỗi. Bảng tính và Trình chiếu chưa đổi. Lõi ONLYOFFICE dùng giấy phép AGPL-3.0: trước khi phát hành app kèm lõi ra ngoài công ty cần công bố mã nguồn GreenLight Office theo giấy phép này. Chi tiết kỹ thuật: `onlyoffice/README.md`.

## Các bản trước
- 1.4.26: Lưu ghi đè tệp gốc, tự động lưu mỗi 2 phút, hỏi lưu khi đóng, chuyển định dạng cũ ngay trên máy, giao diện kiểu Office 2024.
- 1.4.26: Lưu ghi đè tệp gốc, tự động lưu mỗi 2 phút, hỏi lưu khi đóng; chuyển định dạng cũ ngay trên máy; giao diện kiểu Office 2024.
- 1.4.25: bộ lọc cột Bảng tính kiểu WPS, mở `.xls`/`.xlsb`/`.ods` giữ định dạng, menu Bố trí Trang, Công thức, Dữ liệu; Trình chiếu thêm Hình dạng, Chủ đề, Bảng, Biểu đồ, Chế độ diễn giả; Word hiển thị ảnh nổi, hộp chữ giống bản gốc; bộ cài kèm lõi ONLYOFFICE cho Văn bản.
- 1.4.24: Slides có nhóm Xoay & lật, nhãn ribbon không chồng nhau, biểu tượng cho Chuyển trang và Hoạt hình; Bảng tính mở và lưu `.xlsx` giữ định dạng; bản cài đặt build tự động theo số phiên bản.
- 1.4.23: PPTX hiển thị đúng hình SVG tùy biến, lật hai lần, màu HSL, đầu mũi tên, đổ bóng; sửa bố cục thanh trên cùng.
- 1.4.22: thanh tiêu đề không viền, PPTX trung thực hơn cùng hiệu ứng/âm thanh tương tác, sửa lỗi mở PDF từ Zalo, hướng dẫn AI cho từng phân hệ.
- 1.4.21: trình sửa ảnh, quản lý zip/rar và menu chuột phải, AI cho ảnh và slide, ribbon thống nhất, kiểm tra thành phần cần cài.

## Chạy ứng dụng
Dùng Node.js 24. Từ thư mục app chạy `npm ci` rồi `npm run dev`. Mở địa chỉ Vite in ra. Chạy `npm run build` để tạo dist, sau đó dùng `npm run preview` để kiểm tra. Máy chủ cần phục vụ cả thư mục dist tại đường dẫn gốc, bao gồm slides/index.html và assets.

## Tạo và sửa bài
Chọn VI, Mới → Bản trình bày trống. Để sửa bài có sẵn, chỉ cần mở tệp PPTX: bài mở thẳng vào trình soạn. Riêng bài có bảng, biểu đồ, SmartArt hoặc đối tượng nhúng mở ở dạng xem trước để hiện đủ nội dung; muốn sửa thì bấm Cho phép Soạn thảo (các đối tượng đó sẽ không có trong bản sửa). Trình soạn thảo dùng tiếng Việt. Nhấp đúp để thay chữ, kéo để di chuyển, kéo các điểm tròn quanh khung để đổi kích thước. Chọn Trang đầu để định dạng đối tượng, hoặc dùng nhóm Xoay & lật để xoay trái/phải 90°, lật ngang/dọc, nhập góc xoay bất kỳ hay bấm Bỏ xoay & lật khi chữ bị ngược. Kéo hình thu nhỏ để sắp xếp trang. Dùng Ctrl+M để thêm trang, Ctrl+S để tải PPTX, Ctrl+Z hoặc Ctrl+Y để hoàn tác hoặc làm lại. Nhấn F5 trong vùng soạn thảo để trình chiếu từ đầu hoặc chọn Trình chiếu để bắt đầu từ trang hiện tại. Phím mũi tên chuyển trang và Esc thoát.

## Giới hạn
Lưu bản sao và giữ tệp gốc. Trình nhập quy đổi về 16:9, hỗ trợ chữ với một kiểu chính mỗi hộp, ảnh PNG/JPEG, hình chữ nhật, elip, màu RGB và ghi chú cơ bản. Trang cái, nhóm, bảng, biểu đồ, SmartArt, video, hiệu ứng, phông và màu chủ đề có thể bị thiếu hoặc thay đổi sau khi lưu. Các định dạng PPT/ODP vẫn theo luồng xem cũ. Tệp gần đây được lưu trong trình duyệt theo cơ chế hiện có. Tải PPTX để giữ bản chính.

Bản HTML chạy riêng được tạo bằng `node scripts/portable-slides.mjs` trong app. Mở bằng Chrome hoặc Edge. Bản riêng lưu một bản nháp cục bộ nếu trình duyệt cho phép và còn dung lượng.

## Chỉnh sửa PDF
Mở tệp PDF rồi vào thẻ Chỉnh sửa. Thêm chữ: bấm vào trang rồi gõ (có dấu tiếng Việt), chọn phông, cỡ, đậm, nghiêng, màu ở cụm Kiểu chữ. Sửa chữ: bấm vào một dòng chữ có sẵn, dòng cũ được che đi và thay bằng chữ mới cùng vị trí; sửa theo từng dòng, nét chữ có thể hơi khác vì dùng phông Arimo/Tinos. Thêm ảnh: chèn logo, con dấu, chữ ký tay (PNG, JPG), kéo để di chuyển và đổi kích thước. Xóa vùng: kéo khung quanh nội dung hoặc bấm vào dòng chữ để che bằng màu nền; nội dung bị che vẫn còn trong tệp, muốn xóa hẳn thì bấm thêm Trang thành ảnh. Nhóm Trang: Xóa trang, Chèn trang trắng, Lên trước, Xuống sau. Ctrl+Z hoàn tác, Delete bỏ đối tượng đang chọn, Ctrl+S lưu. Không sửa được tệp có mật khẩu; lưu bản chỉnh sửa của tệp đã ký số làm chữ ký cũ mất hiệu lực. Tính năng dùng pdf-lib, fontkit (MIT) và phông Arimo, Tinos (SIL OFL 1.1).

## PDF 1.4.20
Trong Trang chủ, bấm Xoay phải hoặc Xoay trái để xoay toàn bộ PDF tại chỗ. Dùng Ctrl+Z và Ctrl+Y để hoàn tác và làm lại. Nhập số trang rồi Enter để chuyển trang. Nhấn Ctrl+S sau khi hoàn tất hoặc chọn Lưu khi đóng thẻ. Bản lưu tải về máy. Giữ tệp gốc có chữ ký số. Khi đóng cửa sổ Windows mà còn thay đổi PDF, xử lý từng thẻ rồi đóng lại cửa sổ sau khi tải xong.

Để gộp PDF, thêm tệp và dùng các mũi tên để sắp xếp, chọn Tạo bản sao rồi nhấn Ctrl+S ở thẻ mới.

## Presentation 1.4.20
Sửa tỉ lệ chữ trên slide khổ lớn, đọc định dạng từng đoạn, đặt ảnh theo bố cục mẫu và tự thu chữ khi phông thay thế làm tràn khung. Khi chỉ sửa nội dung chữ, ứng dụng giữ các phần khác của gói PPTX nếu cấu trúc tương thích. Khi thay đổi bố cục, bản xuất có thể giản lược định dạng như mô tả ở trên.

Ctrl+C/X/V sao chép, cắt và dán đối tượng trong một bài. Ctrl+D nhân bản. Các phím mũi tên dịch chuyển đối tượng, giữ Shift để di chuyển nhanh. Ctrl+B/I/U định dạng chữ. Ctrl+F hoặc Ctrl+H mở Tìm và thay thế.

## Bảng tính — giữ định dạng Excel
Mở tệp `.xlsx` hiển thị đúng kẻ khung, màu nền, phông chữ, căn lề, xuống dòng, xoay chữ, cố định dòng/cột, ẩn lưới, màu thẻ trang tính, định dạng có điều kiện và danh sách thả xuống như trong Excel/WPS. Lưu lại `.xlsx` giữ nguyên các định dạng này, kể cả chữ nhiều kiểu trong một ô. Chưa giữ: biểu đồ, Pivot, nhóm hàng/cột.

Tệp `.xls`, `.xlsb`, `.ods` được chuyển sang `.xlsx` khi mở (ngay trên máy ở chế độ Ngoại tuyến, hoặc qua máy chủ GreenLight ở chế độ Trực tuyến), nhờ vậy giữ được màu, khung, ô gộp và hình ảnh. Khi không kết nối được máy chủ, tệp vẫn mở nhưng chỉ có chữ và số. Lưu lại sẽ thành tệp `.xlsx`.

Bấm Lọc ở thẻ Dữ liệu rồi bấm nút ▾ trên hàng tiêu đề để lọc theo giá trị, màu hoặc điều kiện. Hàng nút trên cùng của bảng lọc sắp xếp tăng dần, giảm dần hoặc đưa các hàng có một màu nền hay màu chữ lên đầu. Đảo chọn đổi các mục đang tích, còn Tên và Số lượng sắp lại danh sách giá trị. Bộ lọc và các hàng đang ẩn được lưu vào `.xlsx`.

## Menu bổ sung đối chiếu ONLYOFFICE (đợt 1)
- Bảng tính, Bố trí Trang: Lề, Hướng, Kích cỡ giấy, Vùng In, Ngắt trang, In Tiêu đề, Co giãn cho Vừa, tùy chọn xem/in Đường lưới và Đầu đề, hộp thoại Thiết lập Trang. Các thiết lập được lưu vào tệp .xlsx và dùng khi in, xuất PDF.
- Bảng tính, Công thức: thư viện hàm theo nhóm, Quản lý Tên, Xác định Tên, Dùng trong Công thức, Tính Ngay.
- Bảng tính, gõ công thức: nhận cả dấu `;` kiểu Excel Việt Nam (`=ROUND(A1;0)`, `=ROUND(1234,567;2)`) lẫn dấu `,`; thư viện hàm có đủ nhóm làm tròn (ROUND, ROUNDUP, ROUNDDOWN, MROUND, CEILING, FLOOR, INT, TRUNC, EVEN, ODD).
- Bảng tính viết số theo chuẩn Việt Nam: ô, thanh trạng thái, bản in và PDF đều hiện `2,5` và `1.234,50`; gõ `12.5` hiểu là 12,5 (trước đây thành 125), gõ `1.234,5` là số 1234,5; mở công thức để sửa thì hiện `=ROUND(A1;0)`. Tệp lưu ra vẫn là số và công thức gốc.
- Máy cài mới mở ra là giao diện tiếng Việt (Windows, Linux, bản web). Ai đã chọn EN hoặc VI thì giữ nguyên; đổi bằng nút **EN / VI** ở góc trên bên phải. App di động theo ngôn ngữ của máy.
- Tệp mới theo Nghị định 30/2020/NĐ-CP: Văn bản mới có sẵn khổ A4, lề trên 2, dưới 2, trái 3, phải 2 cm, Times New Roman cỡ 13, canh đều, lùi đầu dòng 1,27 cm, số trang giữa lề trên từ trang 2. Bảng tính mới dùng Times New Roman 12, Trình chiếu mới dùng Times New Roman. Tệp có sẵn không đổi.
- Trang Mới, nhóm Văn bản hành chính: 10 mẫu theo Nghị định 30/2020/NĐ-CP (Công văn, Quyết định, Tờ trình, Thông báo, Báo cáo, Kế hoạch, Biên bản họp, Giấy mời, Giấy giới thiệu, Giấy nghỉ phép). Tài liệu mở ra là tệp mới chưa lưu, tên theo loại văn bản (ví dụ `Công văn 1.docx`).
- Bảng tính, Dữ liệu: nhập Từ Văn bản/CSV, Loại bỏ Trùng lặp, Xác thực Dữ liệu. Chèn: Liên kết, Ký hiệu. Trang chủ: Chỉ số trên/dưới. Xem lại: xóa và duyệt bình luận. Xem: ẩn hiện Thanh Công thức, Đầu đề.
- Trình chiếu, Trang đầu: Gạch ngang chữ, Đánh số, Căn đều hai bên, Kiểu chữ (tăng giảm cỡ, chữ hoa/thường, xóa định dạng), Đoạn văn (căn dọc, giãn dòng), Ký hiệu, Chép định dạng, Liên kết, Căn & thứ tự.
- Trình chiếu, Chèn: thư viện Hình dạng, Đường kẻ, Mũi tên, Liên kết, Ký hiệu, Chân trang (số trang, ngày tháng, dòng chân trang).
- Trình chiếu, Thiết kế: 6 Chủ đề màu và phông, Nền chuyển màu, Ảnh nền, Nền cho tất cả. Hoạt ảnh: Thời lượng, Trễ, Sớm hơn/Muộn hơn. Tab Xem mới: thu phóng, Ghi chú, Đường lưới.
- Trợ lý AI: thêm công cụ page_setup, remove_duplicates, define_name (Bảng tính) và set_deck_theme, set_slide_footer, arrange_slide_item (Trình chiếu); mở rộng update_slide_item, add_slide_shape, set_slide_background.
- Word hiện tại chưa thêm menu mới vì sẽ chuyển sang lõi ONLYOFFICE.

## Menu bổ sung đối chiếu ONLYOFFICE (đợt 2)
- Bảng tính: Định dạng thành Bảng (6 kiểu màu), Biểu đồ cột/thanh ngang/đường/tròn (chèn dạng ảnh, không tự cập nhật theo số liệu), Dò tìm Mục tiêu.
- Trình chiếu: Bảng (sửa ô trực tiếp, thêm xóa hàng cột), Biểu đồ (lưu thành biểu đồ thật trong PPTX), Chữ nghệ thuật 5 kiểu, Chế độ diễn giả (trang kế tiếp, ghi chú, đồng hồ trên cùng một màn hình).
- Trợ lý AI: format_as_table, insert_chart, goal_seek (Bảng tính); add_slide_table, add_slide_chart (Trình chiếu).
- Chưa làm: nhóm hàng/cột và bảo vệ trang tính (lõi bảng tính chưa hỗ trợ), khổ trang chiếu 4:3, chế độ diễn giả trên hai màn hình.

## Văn bản (Word) — ảnh nổi, hộp chữ và phân trang giống bản gốc
Mở tệp `.docx` giữ đúng vị trí ảnh nổi (toạ độ ngang/dọc so với đoạn neo như Word), kiểu bao chữ (Hình vuông, Sát, Xuyên qua, Trên và dưới, Sau chữ, Trước chữ), khoảng cách tới chữ, ảnh đứng cạnh nhau, ảnh đã cắt (crop) và hộp chữ nổi. Ảnh nổi dài quá phần còn lại của trang thì ở lại trang của đoạn neo và lấn xuống lề dưới như Word, chữ phía sau sang trang kế (ảnh dài quá mép giấy mới chuyển sang trang sau).

Sắp xếp ảnh: bấm vào ảnh rồi bấm nút Tùy chọn Bố trí cạnh ảnh, hoặc vào Định dạng → Ngắt Dòng Văn bản để chọn kiểu; dùng Vị trí hoặc 3 nút căn để đưa ảnh về trái/giữa/phải. Kéo ảnh nổi để di chuyển, hoặc dùng phím mũi tên để nhích (giữ Ctrl để nhích từng px). Lưu lại `.docx` giữ các bố trí này. Bản Xem trước khi In và PDF hiển thị ảnh nổi như trên màn hình soạn thảo. Ctrl+Z ngay sau khi mở tệp không còn xoá trắng tài liệu.

Khoảng cách và phân trang theo quy tắc của Word: khoảng cách giữa hai đoạn lấy số lớn hơn giữa "sau" của đoạn trên và "trước" của đoạn dưới (không cộng dồn); đầu trang của tệp cao hơn lề trên thì phần thân lùi xuống theo; dấu cách cuối dòng không làm chữ xuống dòng sớm; khoảng cách sau của đoạn cuối trang không đẩy đoạn đó sang trang sau. Lưu rồi mở lại giữ nguyên giãn dòng và ngắt trang (ngắt trang trước một đoạn được ghi thành "Ngắt trang phía trước").

Chưa giữ: hình vẽ (shape) không có chữ, nhóm hình, WordArt, biểu đồ; ảnh nổi đặt chồng lên nhau được tách ra cho khỏi che nhau.
