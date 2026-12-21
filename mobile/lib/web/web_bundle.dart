import 'dart:io';
import 'dart:isolate';

import 'package:archive/archive_io.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

/// Lõi web đóng kèm trong app.
///
/// `tool/build_web.sh` dựng thư mục app/ rồi nén thành `assets/web.zip`, kèm
/// `assets/web.stamp` (mã băm của gói). Lần chạy đầu sau khi cài hoặc cập nhật, app giải nén gói
/// vào bộ nhớ riêng; các lần sau dùng lại ngay.
class WebBundle {
  const WebBundle._();

  static const _zipAsset = 'assets/web.zip';
  static const _stampAsset = 'assets/web.stamp';

  /// Trả về thư mục chứa lõi web đã sẵn sàng để phục vụ.
  static Future<Directory> prepare() async {
    final stamp = (await rootBundle.loadString(_stampAsset)).trim();
    final base = Directory(p.join((await getApplicationSupportDirectory()).path, 'web'));
    final dir = Directory(p.join(base.path, stamp));
    final done = File(p.join(dir.path, '.unpacked'));
    if (done.existsSync()) return dir;

    final data = await rootBundle.load(_zipAsset);
    final bytes = data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes);
    // Giải nén ở luồng phụ để màn hình chờ không bị đứng
    await Isolate.run(() async {
      if (dir.existsSync()) dir.deleteSync(recursive: true);
      dir.createSync(recursive: true);
      await extractArchiveToDisk(ZipDecoder().decodeBytes(bytes), dir.path);
    });
    done.writeAsStringSync(stamp);
    // Dọn bản lõi web của phiên bản cũ
    for (final old in base.listSync().whereType<Directory>()) {
      if (old.path != dir.path) old.deleteSync(recursive: true);
    }
    return dir;
  }
}
