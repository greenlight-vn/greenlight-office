import 'dart:io';
import 'dart:typed_data';

import 'package:path/path.dart' as p;

import 'document_store.dart' show safeFileName;

/// Bản tự động lưu của các tài liệu đang soạn (lõi web ghi 2 phút một lần).
///
/// Hệ điều hành di động có thể tắt app đang chạy nền bất cứ lúc nào; lần mở sau, lõi web
/// đọc danh sách này và hỏi người dùng có khôi phục không.
/// Cùng quy ước với vỏ Windows (desktop/Program.cs): mỗi tệp tên `<khóa>~<tên tài liệu>`.
class AutosaveStore {
  AutosaveStore(this.root);

  final Directory root;

  static final _key = RegExp(r'^[a-z0-9]{1,40}$');
  static const _maxAge = Duration(days: 30);

  Future<void> write(String key, String name, Uint8List bytes) async {
    if (!_key.hasMatch(key)) throw const FormatException('Khóa tự động lưu không hợp lệ');
    await root.create(recursive: true);
    await clear(key);
    await File(p.join(root.path, '$key~${safeFileName(name)}')).writeAsBytes(bytes, flush: true);
  }

  Future<void> clear(String key) async {
    if (!_key.hasMatch(key) || !root.existsSync()) return;
    for (final f in root.listSync().whereType<File>()) {
      if (p.basename(f.path).startsWith('$key~')) await f.delete();
    }
  }

  /// Danh sách bản còn lại, theo dạng lõi web chờ (`AutosaveFile` trong app/src/disk.ts).
  /// Bản cũ hơn 30 ngày bị dọn.
  Future<List<Map<String, Object>>> list() async {
    if (!root.existsSync()) return [];
    final out = <Map<String, Object>>[];
    for (final f in root.listSync().whereType<File>()) {
      final file = p.basename(f.path);
      final cut = file.indexOf('~');
      final stat = f.statSync();
      if (cut < 1 || DateTime.now().difference(stat.modified) > _maxAge) {
        await f.delete();
        continue;
      }
      out.add({
        'file': file,
        'name': file.substring(cut + 1),
        'size': stat.size,
        'time': stat.modified.millisecondsSinceEpoch,
      });
    }
    return out;
  }

  Future<Uint8List> read(String file) async {
    if (file != p.basename(file) || !file.contains('~')) {
      throw const FormatException('Tên tệp không hợp lệ');
    }
    return File(p.join(root.path, file)).readAsBytes();
  }
}
