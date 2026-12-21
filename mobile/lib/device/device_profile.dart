import 'dart:io' show Platform;
import 'dart:ui' show FlutterView;

import '../config/app_config.dart';

/// Loại thiết bị. Quyết định bộ tính năng được bật (xem `feature_set.dart`).
enum DeviceClass { phone, tablet }

/// Thông tin thiết bị, xác định MỘT LẦN lúc khởi động và giữ nguyên suốt phiên chạy.
///
/// Giữ nguyên để tính năng không bật/tắt giữa chừng khi người dùng chia đôi màn hình
/// hay gập/mở máy gập trong lúc đang soạn tài liệu. Mở lại app thì nhận biết lại.
class DeviceProfile {
  const DeviceProfile({required this.deviceClass, required this.os});

  final DeviceClass deviceClass;

  /// `android`, `ios` hoặc `macos`.
  final String os;

  bool get isTablet => deviceClass == DeviceClass.tablet;

  /// Phân loại theo cạnh ngắn của MÀN HÌNH (đơn vị dp), không theo cửa sổ app.
  static DeviceClass classify(double shortestSideDp) =>
      shortestSideDp >= AppConfig.tabletMinShortestSide
          ? DeviceClass.tablet
          : DeviceClass.phone;

  /// Nhận biết từ màn hình đang hiển thị app.
  factory DeviceProfile.detect(FlutterView view) {
    if (Platform.isMacOS) {
      return const DeviceProfile(deviceClass: DeviceClass.tablet, os: 'macos');
    }
    final os = Platform.isIOS ? 'ios' : 'android';
    final forced = AppConfig.forceDevice;
    if (forced == 'phone' || forced == 'tablet') {
      return DeviceProfile(
        deviceClass: forced == 'tablet' ? DeviceClass.tablet : DeviceClass.phone,
        os: os,
      );
    }
    final display = view.display;
    final ratio = display.devicePixelRatio == 0 ? 1.0 : display.devicePixelRatio;
    final shortest = display.size.shortestSide / ratio;
    return DeviceProfile(deviceClass: classify(shortest), os: os);
  }
}
