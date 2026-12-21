import 'dart:convert';

import '../config/app_config.dart';
import '../device/device_profile.dart';
import '../device/feature_set.dart';

/// Tên kênh JavaScript -> Dart: lõi web gọi `window.glShell.postMessage(chuỗi JSON)`.
/// Đăng ký trong `editor_view.dart`.
const shellChannelName = 'glShell';

/// Đoạn JavaScript chạy TRƯỚC mã của lõi web, biến WebView thành "vỏ" mà lõi web hiểu.
/// Máy chủ nội bộ chèn nó vào đầu index.html (`LocalServer.injectHeadScript`).
///
/// Lõi web (thư mục app/) vốn nói chuyện với vỏ Windows qua `window.chrome.webview`
/// (postMessage / sự kiện "message"). Ở đây ta tạo một đối tượng cùng hình dạng, nên
/// lõi web dùng lại nguyên các lệnh sẵn có (mở tệp, lưu, tự động lưu, chia sẻ).
/// Danh sách lệnh: xem `shell_bridge.dart`.
///
/// Các biến toàn cục đặt cho lõi web:
/// - `__GL_MOBILE__`: thông tin thiết bị và danh sách tính năng (đọc ở app/src/mobile.ts).
/// - `__GL_SERVER__`: địa chỉ máy chủ GreenLight.
/// - `__GL_DISK__ = 1`: vỏ biết lưu tệp và tự động lưu (đọc ở app/src/disk.ts).
String buildShellScript({
  required DeviceProfile device,
  required FeatureSet features,
  required String shellVersion,
}) {
  final info = jsonEncode({
    'os': device.os,
    'device': device.deviceClass.name,
    'version': shellVersion,
    'features': features.names,
  });
  return '''
(function () {
  if (window.__GL_MOBILE__) return;
  window.__GL_MOBILE__ = $info;
  window.__GL_SERVER__ = ${jsonEncode(AppConfig.serverUrl)};
  window.__GL_DISK__ = 1;
  var listeners = [];
  window.chrome = window.chrome || {};
  window.chrome.webview = {
    postMessage: function (m) {
      window.$shellChannelName.postMessage(typeof m === 'string' ? m : JSON.stringify(m));
    },
    addEventListener: function (t, h) { if (t === 'message') listeners.push(h); },
    removeEventListener: function (t, h) { var i = listeners.indexOf(h); if (i >= 0) listeners.splice(i, 1); }
  };
  // Dart gọi hàm này để gửi một thông điệp cho lõi web
  window.__glShellDispatch = function (data) {
    listeners.slice().forEach(function (h) { try { h({ data: data }); } catch (e) { console.error(e); } });
  };
})();
''';
}
