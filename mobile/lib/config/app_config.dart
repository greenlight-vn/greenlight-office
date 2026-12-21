/// Các hằng số cấu hình của app di động. Đổi địa chỉ máy chủ, liên kết, cổng... ở đây.
///
/// Giá trị `String.fromEnvironment` đặt lúc build bằng `--dart-define=TÊN=giá_trị`
/// (xem mobile/README.md, mục "Chạy thử").
class AppConfig {
  const AppConfig._();

  /// Máy chủ GreenLight: chuyển đổi định dạng cũ, Trợ lý AI, thống kê ẩn danh.
  static const serverUrl = String.fromEnvironment(
    'GL_SERVER',
    defaultValue: 'https://office.greenlight.com.vn',
  );

  /// Ép loại thiết bị để thử giao diện: `phone` hoặc `tablet`. Để trống = tự nhận biết.
  static const forceDevice = String.fromEnvironment('GL_FORCE_DEVICE');

  /// Cổng của máy chủ nội bộ (chỉ nghe trên 127.0.0.1) phục vụ lõi web cho WebView.
  /// Phải cố định: dữ liệu của lõi web (tùy chọn, tệp gần đây) gắn với địa chỉ này.
  static const localPort = 47616;

  /// Màn hình có cạnh ngắn từ 600 dp trở lên được coi là máy tính bảng
  /// (cùng ngưỡng với hướng dẫn của Android và Material Design).
  static const tabletMinShortestSide = 600.0;

  /// Số tệp gần đây giữ lại trên máy.
  static const maxRecentFiles = 20;

  static const siteUrl = 'https://office.greenlight.com.vn';
  static const privacyUrl = '$siteUrl/privacy';
  static const termsUrl = '$siteUrl/terms';
  static const supportUrl = '$siteUrl/support';
  static const supportEmail = 'greenlight.com.vn@gmail.com';

  /// Nơi công bố mã nguồn (AGPL-3.0 yêu cầu người dùng lấy được mã nguồn).
  static const sourceUrl = 'https://github.com/greenlight-vn/greenlight-office';
  static const company = 'GREENLIGHT SUSTAINABLE., JSC';
}
