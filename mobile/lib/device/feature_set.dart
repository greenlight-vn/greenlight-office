import 'device_profile.dart';

/// Các nhóm tính năng có thể bật/tắt theo loại thiết bị.
///
/// Thêm tính năng mới: thêm một giá trị ở đây, quyết định nó thuộc bộ nào trong
/// [FeatureSet.forDevice], rồi kiểm tra bằng `features.has(...)` ở Flutter hoặc
/// `mobileHas('tên')` ở lõi web (app/src/mobile.ts).
enum Feature {
  /// Xem Word, Excel, PowerPoint, PDF, ảnh.
  view,

  /// Chia sẻ tệp sang ứng dụng khác.
  share,

  /// Nút Chỉnh sửa: soạn và lưu Word, Excel, PowerPoint. Điện thoại có menu gọn (chỉ Trang đầu),
  /// máy tính bảng có thêm Chèn (xem `EditWindow` trong app/src/App.tsx).
  edit,

  /// Tạo tài liệu mới. Cũng bật thẻ Chèn trong menu chỉnh sửa trên di động.
  create,

  /// Sửa PDF cơ bản (thêm chữ, ảnh, xóa vùng, sắp xếp trang).
  pdfEdit,

  /// Trợ lý AI.
  ai,

  /// Chụp giấy tờ (căn cước, hộ chiếu, tài liệu) và ghép thành PDF.
  scan,

  /// Quét mã QR, mã vạch và mở liên kết bằng trình duyệt.
  qr,
}

/// Bộ tính năng của phiên chạy hiện tại.
class FeatureSet {
  const FeatureSet(this._enabled);

  final Set<Feature> _enabled;

  /// Điện thoại: tính năng cơ bản. Mở tệp là chế độ xem; bấm Chỉnh sửa thì chỉ có menu
  /// Trang đầu (gọn). Không tạo tài liệu mới, không Trợ lý AI, không đánh dấu PDF.
  static const phone = {Feature.view, Feature.share, Feature.edit, Feature.scan, Feature.qr};

  /// Máy tính bảng: đầy đủ.
  static const tablet = {
    Feature.view,
    Feature.share,
    Feature.edit,
    Feature.create,
    Feature.pdfEdit,
    Feature.ai,
    Feature.scan,
    Feature.qr,
  };

  factory FeatureSet.forProfile(DeviceProfile profile) {
    if (profile.os == 'ios' && !profile.isTablet) {
      return FeatureSet({...phone, Feature.pdfEdit});
    }
    if (profile.os == 'macos') {
      return FeatureSet(tablet.difference({Feature.qr}));
    }
    return FeatureSet.forDevice(profile.deviceClass);
  }

  factory FeatureSet.forDevice(DeviceClass device) =>
      FeatureSet(device == DeviceClass.tablet ? tablet : phone);

  bool has(Feature feature) => _enabled.contains(feature);

  /// Tên các tính năng đang bật, gửi cho lõi web qua `window.__GL_MOBILE__.features`.
  List<String> get names => _enabled.map((f) => f.name).toList()..sort();
}
