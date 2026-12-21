import 'dart:io';

import 'package:flutter/services.dart';

/// Tệp được gửi tới app từ bên ngoài: "Mở bằng GreenLight Office" hoặc "Chia sẻ" từ Zalo,
/// Tệp, Gmail...
///
/// Phần Android nằm ở android/.../MainActivity.kt; phần iOS nằm ở ios/Runner/AppDelegate.swift
/// và SceneDelegate.swift: chép tệp vào bộ nhớ đệm rồi báo qua kênh này.
class IncomingFiles {
  IncomingFiles._();

  static const _channel = MethodChannel('greenlight/incoming_file');

  /// Bắt đầu nghe. [onFile] được gọi với tên gốc và bản sao tạm của mỗi tệp gửi tới,
  /// kể cả tệp đã khiến app được mở lên.
  static Future<void> listen(void Function(String name, File file) onFile) async {
    if (!Platform.isAndroid && !Platform.isIOS) return;
    void deliver(Object? args) {
      if (args is! Map) return;
      final name = args['name'], path = args['path'];
      if (name is String && path is String) onFile(name, File(path));
    }

    _channel.setMethodCallHandler((call) async {
      if (call.method == 'incoming') deliver(call.arguments);
    });
    try {
      final pending = await _channel.invokeMethod<Object?>('takePending');
      if (pending is List) {
        pending.forEach(deliver);
      } else {
        deliver(pending);
      }
    } on MissingPluginException {
      // Chạy trong bài kiểm thử: không có phần Android
    }
  }
}
