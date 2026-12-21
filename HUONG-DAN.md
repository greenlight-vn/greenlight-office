# GreenLight Office 1.4.43

Phiên bản 1.4.43.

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
Chọn VI, Mới → Bản trình bày trống. Để sửa bài có sẵn, chỉ cần mở tệp PPTX: bài mở thẳng vào trình soạn. Riêng bài có bảng, biểu đồ, SmartArt hoặc đối tượng nhúng mở ở dạng xem trước để hiện đủ nội dung; muốn sửa thì bấm Cho phép Soạn thảo (các đối tượng đó sẽ không có trong bản sửa). Trình soạn thảo dùng tiếng Việt. Nhấp đúp để thay chữ, kéo để di chuyển, kéo góc phải dưới để đổi kích thước. Chọn Trang đầu để định dạng đối tượng, hoặc dùng nhóm Xoay & lật để xoay trái/phải 90°, lật ngang/dọc, nhập góc xoay bất kỳ hay bấm Bỏ xoay & lật khi chữ bị ngược. Kéo hình thu nhỏ để sắp xếp trang. Dùng Ctrl+M để thêm trang, Ctrl+S để tải PPTX, Ctrl+Z hoặc Ctrl+Y để hoàn tác hoặc làm lại. Nhấn F5 trong vùng soạn thảo để trình chiếu từ đầu hoặc chọn Trình chiếu để bắt đầu từ trang hiện tại. Phím mũi tên chuyển trang và Esc thoát.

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
- Bảng tính, Dữ liệu: nhập Từ Văn bản/CSV, Loại bỏ Trùng lặp, Xác thực Dữ liệu. Chèn: Liên kết, Ký hiệu. Trang chủ: Chỉ số trên/dưới. Xem lại: xóa và duyệt bình luận. Xem: ẩn hiện Thanh Công thức, Đầu đề.
- Trình chiếu, Trang đầu: Gạch ngang chữ, Đánh số, Căn đều hai bên, Kiểu chữ (tăng giảm cỡ, chữ hoa/thường, xóa định dạng), Đoạn văn (căn dọc, giãn dòng), Ký hiệu, Chép định dạng, Liên kết, Căn & thứ tự.
- Trình chiếu, Chèn: thư viện 22 Hình dạng, Đường kẻ, Mũi tên, Liên kết, Ký hiệu, Chân trang (số trang, ngày tháng, dòng chân trang).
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
