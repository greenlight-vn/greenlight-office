# GreenLight Office cho Android và iOS

App di động của GreenLight Office, viết bằng **Flutter**. Một bộ mã chạy trên cả Android và iOS, tự nhận biết điện thoại hay máy tính bảng để bật bộ tính năng phù hợp.

Giấy phép: GNU AGPL v3, như cả dự án (xem [LICENSE](../LICENSE)).

## 1. App làm được gì

| Tính năng | Điện thoại | Máy tính bảng |
|---|---|---|
| Xem Word, Excel, PowerPoint, PDF, ảnh | Có | Có |
| Mở tệp từ ứng dụng khác ("Mở bằng", "Chia sẻ") | Android | Android |
| Chia sẻ tệp | Có | Có |
| Quét giấy tờ thành PDF (tài liệu, căn cước, hộ chiếu) | Có | Có |
| Quét mã QR, mã vạch, mở liên kết bằng trình duyệt | Có | Có |
| Chỉnh sửa và lưu Word, Excel, PowerPoint (bấm nút Chỉnh sửa) | Menu gọn: Trang chủ | Trang chủ + Chèn |
| Tạo tài liệu mới | Không | Có |
| Trợ lý AI | Không | Có |
| Tự động lưu, khôi phục khi app bị tắt đột ngột | Có | Có |

**Giao diện xem tài liệu** (giống các app xem PDF trên điện thoại): mở tệp luôn ở chế độ xem, thanh trên có nút quay lại và tên tệp, thanh dưới có các nút lớn Vừa màn hình, Xoay, Chỉnh sửa, Chia sẻ; phóng to / thu nhỏ bằng hai ngón tay. Không có nút In và không có hộp "Có phiên bản mới" (app cập nhật qua chợ ứng dụng). Mã: `MobileTopBar`, `MobileBottomBar`, `usePinchZoom` trong `app/src/mobileUi.tsx`, kiểu dáng `app/src/mobile.css`, chỗ dùng: `DocWindow` và `EditWindow` trong `app/src/App.tsx` (tìm `IS_MOBILE_APP`).

**Máy tính bảng** là thiết bị có cạnh ngắn của màn hình từ 600 dp trở lên (ngưỡng chuẩn của Android và Material Design). App nhận biết một lần lúc khởi động.

## 2. Kiến trúc

```
┌──────────────────────── App Flutter (mobile/) ────────────────────────┐
│  Màn hình chính, Quét giấy tờ, Quét QR, Thông tin   ← viết bằng Dart   │
│                                                                        │
│  ┌──────────── WebView ────────────┐      ┌── Máy chủ nội bộ ───────┐ │
│  │ Lõi web (thư mục app/, React):  │ ←──→ │ 127.0.0.1:47616          │ │
│  │ trình xem và trình soạn tài liệu│ HTTP │ phục vụ lõi web + tệp    │ │
│  └───────────────┬─────────────────┘      └──────────────────────────┘ │
│                  │ cầu nối (thông điệp JSON)                           │
│  ShellBridge: mở tệp, lưu, tự động lưu, chia sẻ                        │
└────────────────────────────────────────────────────────────────────────┘
```

- **Phần Flutter** lo những gì thuộc về thiết bị: màn hình chính, chọn tệp, lưu tệp, chia sẻ, camera, quét.
- **Lõi web** (`app/`, dùng chung với bản Windows và bản web) lo việc hiển thị và soạn tài liệu. Nó được đóng gói sẵn trong app nên xem tài liệu không cần mạng. Chỉ các việc sau cần mạng: chuyển định dạng cũ (.doc, .ppt...), Trợ lý AI.
- Hai bên nói chuyện qua **cầu nối**, dùng lại đúng giao thức của vỏ Windows (`window.chrome.webview`), nên lõi web gần như không phải sửa.

Vì sao không viết lại trình soạn bằng Flutter: xem phần mô tả của pull request tạo ra thư mục này. Tóm tắt: chưa có thư viện Flutter mã nguồn mở hợp giấy phép AGPL soạn được Word/Excel/PowerPoint, và dùng chung lõi thì tệp hiển thị giống bản PC, chỉ phải bảo trì một bộ trình soạn.

## 3. Sơ đồ mã nguồn

```
mobile/
  lib/
    main.dart                  Điểm vào: nhận biết thiết bị, dựng giao diện
    app_controller.dart        Trạng thái chung, nối các phần lại với nhau
    config/app_config.dart     Hằng số: máy chủ, liên kết, cổng, ngưỡng máy tính bảng
    device/
      device_profile.dart      Nhận biết điện thoại / máy tính bảng
      feature_set.dart         BẢNG TÍNH NĂNG theo loại thiết bị  ← sửa ở đây để bật/tắt
    screens/
      shell_screen.dart        Khung: màn hình chính nằm trên WebView
      home_screen.dart         Màn hình chính
      about_screen.dart        Thông tin, điều khoản, giấy phép
    web/
      editor_view.dart         WebView chạy lõi web
      local_server.dart        Máy chủ nội bộ 127.0.0.1
      web_bundle.dart          Giải nén lõi web đóng kèm
      shell_script.dart        JavaScript chèn vào lõi web (giả lập vỏ)
      shell_bridge.dart        CẦU NỐI: bảng lệnh giữa lõi web và app
    files/
      document_store.dart      Kho tệp gần đây
      autosave_store.dart      Bản tự động lưu
      incoming_files.dart      Tệp gửi tới từ ứng dụng khác
      document_formats.dart    Danh sách loại tệp
    scan/
      scan_screen.dart         Quét giấy tờ: chọn loại, danh sách trang
      crop_screen.dart         Kéo 4 góc để cắt, chọn bộ lọc màu
      image_ops.dart           Cắt, nắn thẳng, lọc màu (chạy ở luồng phụ)
      pdf_builder.dart         Ghép ảnh thành PDF, bố cục căn cước / hộ chiếu
    qr/qr_scan.dart            Quét mã QR / mã vạch, mở liên kết
    l10n/strings.dart          Chữ trên giao diện (Việt / Anh)
  test/                        Kiểm thử tự động
  tool/build_web.mjs           Dựng và đóng gói lõi web vào assets/
  tool/make_icons.py           Sinh biểu tượng app từ logo
  android/, ios/               Dự án gốc của từng hệ điều hành

app/src/mobile.ts              Phía lõi web: đọc loại thiết bị và bộ tính năng
app/src/mobileUi.tsx           Phía lõi web: thanh trên, thanh nút lớn, phóng to bằng hai ngón tay
app/src/mobile.css             Kiểu dáng riêng cho app di động (ẩn thanh tiêu đề máy tính, nút In...)
```

## 4. Chạy thử

Cần: [Flutter](https://docs.flutter.dev/get-started/install) 3.50 trở lên, Node.js 22 trở lên, Android Studio (cho Android) hoặc máy Mac có Xcode (cho iOS).

```
node mobile/tool/build_web.mjs     # dựng lõi web và đóng gói vào mobile/assets/ (bắt buộc trước lần chạy đầu)
cd mobile
flutter pub get
flutter run                        # chạy trên máy thật hoặc máy ảo đang cắm
```

- Sửa mã trong `app/` thì chạy lại `node mobile/tool/build_web.mjs` rồi `flutter run`. Nên sửa và thử lõi web trên trình duyệt trước (`cd app && npm run dev`), xong mới đóng gói.
- Thử giao diện điện thoại trên máy tính bảng (hoặc ngược lại): `flutter run --dart-define=GL_FORCE_DEVICE=phone` (hoặc `tablet`).
- Đổi máy chủ: `--dart-define=GL_SERVER=https://máy-chủ-của-bạn`.
- Kiểm tra trước khi gửi mã: `flutter analyze` và `flutter test`.

Dựng bản cài: `flutter build apk --release` (Android), `flutter build ipa` (iOS, trên máy Mac).

## 5. Việc thường gặp

**Bật/tắt một tính năng cho điện thoại hoặc máy tính bảng.** Sửa hai tập `phone` và `tablet` trong `lib/device/feature_set.dart`. Phía Flutter kiểm tra bằng `app.features.has(Feature.x)`, phía lõi web bằng `mobileHas('x')` (`app/src/mobile.ts`).

**Thêm một tính năng mới.** Thêm giá trị vào `enum Feature`, xếp nó vào tập `phone` và/hoặc `tablet`, thêm cùng tên vào `MobileFeature` trong `app/src/mobile.ts`, rồi cập nhật bảng ở mục 1 và bài kiểm thử `test/device_test.dart`.

**Thêm một lệnh giữa lõi web và app.** Thêm một `case` trong `ShellBridge.handle` (`lib/web/shell_bridge.dart`), cập nhật bảng lệnh ở đầu tệp đó, gọi từ lõi web bằng `mobilePost({ type: '...' })`. Viết kèm bài kiểm thử trong `test/shell_bridge_test.dart`.

**Thêm chữ trên giao diện.** Thêm một getter đủ hai thứ tiếng trong `lib/l10n/strings.dart`.

**Thêm thư viện.** Chỉ dùng thư viện có giấy phép tương thích AGPL v3 (MIT, BSD, Apache-2.0, MPL, LGPL, GPL/AGPL). Không dùng thư viện đóng như Google ML Kit, kể cả khi miễn phí. Ghi vào bảng ở mục 7.

**Đổi biểu tượng app.** `python3 mobile/tool/make_icons.py đường-dẫn-logo.png` (logo vuông, nên từ 1024 px).

## 6. Bảo mật và quyền riêng tư

- Tệp người dùng mở, ảnh quét và mã QR đều xử lý trên máy. Tệp chỉ rời máy khi người dùng tự chia sẻ, dùng Trợ lý AI, hoặc mở định dạng cũ cần máy chủ chuyển đổi.
- Máy chủ nội bộ chỉ nghe trên `127.0.0.1`. Tệp người dùng được trao cho WebView qua địa chỉ có mã ngẫu nhiên 128 bit.
- WebView chỉ nạp lõi web của app; mọi liên kết ngoài mở bằng trình duyệt của máy.
- Mã QR: app luôn hiện địa chỉ cho người dùng xem trước khi mở, và chỉ mở liên kết http/https.
- Quyền app xin: mạng, camera (quét mã QR, chụp giấy tờ), ảnh (chọn ảnh để ghép PDF).

## 7. Thư viện bên thứ ba

| Thư viện | Dùng cho | Giấy phép |
|---|---|---|
| Flutter, material_ui, cupertino_icons | Nền tảng giao diện | BSD-3-Clause, MIT |
| webview_flutter | WebView | BSD-3-Clause |
| file_picker | Hộp chọn / lưu tệp | MIT |
| share_plus, package_info_plus | Chia sẻ, số phiên bản | BSD-3-Clause |
| path_provider, url_launcher, image_picker, path | Thư mục app, mở liên kết, chụp ảnh | BSD-3-Clause |
| archive | Giải nén lõi web | MIT |
| flutter_zxing (zxing-cpp) | Quét mã QR / mã vạch | MIT (zxing-cpp: Apache-2.0) |
| image | Xử lý ảnh quét | MIT |
| pdf | Tạo PDF | Apache-2.0 |

Lõi web và thư viện của nó: xem [README gốc](../README.md). Trong app, mục Thông tin > Giấy phép thành phần bên thứ ba liệt kê toàn văn.

## 8. Việc còn mở

Chưa thử trên máy thật: bản đầu mới được kiểm bằng kiểm thử tự động, chạy lõi web trong trình duyệt giả lập vỏ di động, và dựng thành công APK. Cần cài lên điện thoại và máy tính bảng Android, iPhone, iPad để kiểm lại, nhất là: bàn phím trong trình soạn, lưu tệp, camera.

- **Apple**: xem [Hướng dẫn iPhone, iPad và macOS](APPLE.md) để dựng và chạy thử.
- **Lưu đè tệp gốc**: mỗi lần Lưu, app mở hộp "Lưu vào…" của hệ điều hành. Lưu đè đúng tệp gốc cần thêm quyền truy cập lâu dài (Android SAF, iOS bookmark).
- **Sửa PDF**: chưa có trên app di động (nút Chỉnh sửa chỉ có với Word, Excel, PowerPoint).
- **Quét giấy tờ**: chưa tự dò mép giấy (người dùng kéo 4 góc), chưa nhận dạng chữ (OCR).
- **Trình soạn Word lõi ONLYOFFICE**: app di động dùng trình soạn TipTap của lõi web. Lõi ONLYOFFICE cần bộ chuyển đổi x2t chạy trên máy, phải dựng riêng cho Android/iOS.
- **Xem bảng tính trên điện thoại**: trình xem đơn giản, chưa hiện màu ô và định dạng số như trình soạn.
- **Phát hành**: chưa có khóa ký Android và chứng chỉ iOS; biểu tượng đang sinh từ logo 256 px; số liệu trên trang quản trị đang gộp app di động vào nhóm "Web trên điện thoại".
