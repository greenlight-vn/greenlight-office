import 'dart:ui' show PlatformDispatcher;

/// Chữ hiển thị trên giao diện Flutter: tiếng Việt khi máy đặt tiếng Việt, còn lại tiếng Anh.
/// Thêm chữ mới: thêm một getter có đủ hai thứ tiếng. (Chữ trong trình soạn nằm ở app/src/i18n.ts.)
class S {
  const S(this.vi);

  final bool vi;

  static S get current => S(PlatformDispatcher.instance.locale.languageCode == 'vi');

  String _t(String vn, String en) => vi ? vn : en;

  String get appName => 'GreenLight Office';
  String get openFile => _t('Mở tệp', 'Open file');
  String get newDocument => _t('Tạo mới', 'New');
  String get word => _t('Văn bản', 'Document');
  String get excel => _t('Bảng tính', 'Spreadsheet');
  String get slides => _t('Trình chiếu', 'Presentation');
  String get recent => _t('Gần đây', 'Recent');
  String get noRecent => _t(
        'Chưa có tệp nào. Bấm "Mở tệp" để xem Word, Excel, PowerPoint hoặc PDF.',
        'No files yet. Tap "Open file" to view Word, Excel, PowerPoint or PDF.',
      );
  String get removeFromList => _t('Xóa khỏi danh sách', 'Remove from list');
  String openDocs(int n) => _t('Đang mở $n tài liệu', '$n open document${n == 1 ? '' : 's'}');
  String get backToDocs => _t('Quay lại', 'Return');
  String get phoneMode => _t(
        'Điện thoại: xem và chỉnh sửa nhanh. Dùng máy tính bảng để tạo tài liệu mới và soạn thảo đầy đủ.',
        'Phone: view and quick edits. Use a tablet to create documents and for full editing.',
      );
  String get preparing => _t('Đang chuẩn bị…', 'Getting ready…');
  String startFailed(String e) => _t('Không khởi động được: $e', 'Could not start: $e');
  String openFailed(String e) => _t('Không mở được tệp: $e', 'Could not open the file: $e');
  String get unsupported => _t('Loại tệp này chưa được hỗ trợ', 'This file type is not supported');

  String get about => _t('Thông tin ứng dụng', 'About');
  String version(String v) => _t('Phiên bản $v', 'Version $v');
  String get deviceMode => _t('Chế độ', 'Mode');
  String get tabletFull => _t('Máy tính bảng (đầy đủ tính năng)', 'Tablet (all features)');
  String get phoneBasic => _t('Điện thoại (tính năng cơ bản)', 'Phone (basic features)');
  String get privacy => _t('Chính sách quyền riêng tư', 'Privacy policy');
  String get terms => _t('Điều khoản sử dụng', 'Terms of use');
  String get support => _t('Hỗ trợ', 'Support');
  String get sourceCode => _t('Mã nguồn (GNU AGPL v3)', 'Source code (GNU AGPL v3)');
  String get licenses => _t('Giấy phép thành phần bên thứ ba', 'Third-party licences');
  String get licenseNote => _t(
        'GreenLight Office là phần mềm tự do, phát hành theo giấy phép GNU AGPL v3, không kèm bảo hành.',
        'GreenLight Office is free software released under the GNU AGPL v3, with no warranty.',
      );

  // --- Quét giấy tờ ---
  String get scanDocument => _t('Quét giấy tờ', 'Scan to PDF');
  String get modeDocument => _t('Tài liệu', 'Document');
  String get modeIdCard => _t('Căn cước', 'ID card');
  String get modePassport => _t('Hộ chiếu', 'Passport');
  String get scanHintDocument => _t('Mỗi ảnh thành một trang A4.', 'Each photo becomes one A4 page.');
  String get scanHintIdCard => _t(
        'Chụp mặt trước rồi mặt sau. Hai mặt nằm trên một trang A4, đúng kích thước thẻ.',
        'Take the front, then the back. Both sides go on one A4 page at real size.',
      );
  String get scanHintPassport => _t(
        'Chụp trang có ảnh. Trang được in đúng kích thước hộ chiếu trên giấy A4.',
        'Take the photo page. It is placed at real passport size on A4.',
      );
  String get noPages => _t('Chưa có trang nào', 'No pages yet');
  String pageNumber(int n) => _t('Trang $n', 'Page $n');
  String get takePhoto => _t('Chụp ảnh', 'Take photo');
  String get pickPhoto => _t('Chọn ảnh', 'Choose photo');
  String makePdf(int n) => _t('Tạo PDF ($n)', 'Create PDF ($n)');
  String get delete => _t('Xóa', 'Delete');
  String scanFailed(String e) => _t('Không xử lý được: $e', 'Something went wrong: $e');
  String get pdfCreated => _t('Đã tạo PDF', 'PDF created');
  String get openPdf => _t('Mở xem', 'Open');
  String get share => _t('Chia sẻ', 'Share');
  String get saveToDevice => _t('Lưu vào máy', 'Save to device');
  String get cropTitle => _t('Cắt ảnh', 'Crop');
  String get cropHint => _t('Kéo 4 góc cho khớp mép giấy tờ', 'Drag the 4 corners to the edges of the paper');
  String get done => _t('Xong', 'Done');
  String get filterOriginal => _t('Màu gốc', 'Colour');
  String get filterGray => _t('Xám', 'Grey');
  String get filterBw => _t('Đen trắng', 'B&W');

  // --- Quét mã QR / mã vạch ---
  String get scanQr => _t('Quét mã QR', 'Scan QR');
  String get qrHint => _t('Đưa mã QR hoặc mã vạch vào khung', 'Point the camera at a QR code or barcode');
  String get qrLink => _t('Liên kết', 'Link');
  String get qrContent => _t('Nội dung mã', 'Code content');
  String get openInBrowser => _t('Mở bằng trình duyệt', 'Open in browser');
  String get copy => _t('Sao chép', 'Copy');
}
