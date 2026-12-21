# GreenLight Office trên iPhone, iPad và macOS

Nhánh `ios` dùng chung lõi tài liệu trong `app/`. Máy Mac cần Xcode, Flutter 3.50.3 và Node.js 22. Từ thư mục gốc kho mã chạy:

```bash
node mobile/tool/build_web.mjs
cd mobile
flutter pub get
flutter devices
```

## iPhone và iPad

Mở Simulator trong Xcode, chọn mẫu máy, chạy `flutter run -d <id>` với ID trong danh sách. Để thử trên máy thật, mở `ios/Runner.xcworkspace`, chọn Runner → Signing & Capabilities, chọn nhóm phát triển được phép ký cho `vn.com.greenlight.office`, chọn máy đã kết nối rồi bấm Run. Bản build --no-codesign dùng để kiểm tra biên dịch. Không thể cài gói này trực tiếp lên iPhone.

Để chạy gói Simulator từ GitHub Actions, giải nén các lớp ZIP rồi chạy tại thư mục chứa Runner.app trên máy Mac có Simulator tương thích đang mở:

```bash
xcrun simctl install booted Runner.app
xcrun simctl launch booted vn.com.greenlight.office
```

## macOS

Từ thư mục mobile, chạy:

```bash
bash tool/prepare_macos.sh
flutter pub get
flutter run -d macos
flutter build macos --release
```

Script tạo project macOS từ mẫu Flutter và giữ nguyên cấu hình nếu đã có thư mục macos. Bản thử nằm ở `build/macos/Build/Products/Release/GreenLight Office.app`. Bản tải từ CI chưa được ký bằng Developer ID và công chứng. Nếu máy chặn bản tải xuống, hãy dựng tại chỗ bằng các lệnh trên.

Mac dùng bố cục máy tính bảng, tắt hai công cụ quét bằng camera. Từ trang chủ dùng ⌘O để mở và ⌘N để tạo văn bản. Lưu ra thư mục do người dùng chọn. Hãy lưu trước khi đóng cửa sổ.

## Kiểm tra trên thiết bị

- iPhone và iPad: đóng hẳn ứng dụng rồi dùng Tệp để mở tài liệu bằng GreenLight Office. Thử thêm một tệp khi ứng dụng đã chạy.
- Trên tài liệu nhiều trang, dùng hai ngón để thu/phóng và một ngón để kéo, kiểm tra tại mức vừa chiều ngang. Thử xoay máy và chia màn hình trên iPad.
- Thử mở DOCX, XLSX, PPTX và PDF. Sửa một bản sao, lưu, đóng và mở lại bằng ứng dụng khác. Kiểm tra chia sẻ trên iPad.
- Mac và iPad: tạo tài liệu trước khi lõi web tải xong. Kiểm tra tài liệu chỉ mở một lần. Thử thay đổi kích thước cửa sổ và mở lại từ mục gần đây.
