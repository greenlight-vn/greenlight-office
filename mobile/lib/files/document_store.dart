import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:path/path.dart' as p;

import '../config/app_config.dart';

/// Một tệp trong danh sách "Gần đây" của màn hình chính.
class RecentFile {
  RecentFile({required this.id, required this.name, required this.size, required this.openedAt});

  final String id;
  final String name;
  final int size;
  final DateTime openedAt;

  factory RecentFile.fromJson(Map<String, dynamic> j) => RecentFile(
        id: j['id'] as String,
        name: j['name'] as String,
        size: j['size'] as int,
        openedAt: DateTime.fromMillisecondsSinceEpoch(j['openedAt'] as int),
      );

  Map<String, dynamic> toJson() =>
      {'id': id, 'name': name, 'size': size, 'openedAt': openedAt.millisecondsSinceEpoch};
}

/// Kho tệp gần đây: giữ một BẢN SAO của mỗi tệp đã mở trong bộ nhớ riêng của app.
///
/// Cần bản sao vì Android/iOS chỉ cho app đọc tệp người dùng chọn trong chốc lát.
/// Cấu trúc: `<thư mục>/<id>/<tên tệp>` và `<thư mục>/recent.json`.
/// Mỗi tên tệp chỉ có một mục; quá [AppConfig.maxRecentFiles] thì bỏ mục cũ nhất.
class DocumentStore {
  DocumentStore(this.root);

  final Directory root;
  final List<RecentFile> _items = [];

  /// Mới nhất đứng trước.
  List<RecentFile> get items => List.unmodifiable(_items);

  File get _index => File(p.join(root.path, 'recent.json'));

  File fileOf(RecentFile r) => File(p.join(root.path, r.id, r.name));

  Future<void> load() async {
    await root.create(recursive: true);
    _items.clear();
    try {
      final list = jsonDecode(await _index.readAsString()) as List;
      _items.addAll(list
          .map((e) => RecentFile.fromJson(e as Map<String, dynamic>))
          .where((r) => fileOf(r).existsSync()));
    } catch (_) {/* chưa có danh sách hoặc danh sách hỏng: bắt đầu lại */}
  }

  /// Chép tệp [source] vào kho dưới tên [name] và đưa lên đầu danh sách.
  Future<RecentFile> importFile(String name, File source) async =>
      _put(name, (target) => source.copy(target.path));

  /// Ghi nội dung mới (sau khi Lưu trong trình soạn) để lần sau mở lại đúng bản đã lưu.
  Future<RecentFile> saveBytes(String name, Uint8List bytes) async =>
      _put(name, (target) => target.writeAsBytes(bytes, flush: true));

  Future<void> remove(RecentFile r) async {
    _items.removeWhere((x) => x.id == r.id);
    await _deleteDir(r.id);
    await _saveIndex();
  }

  Future<RecentFile> _put(String name, Future<void> Function(File target) write) async {
    final safe = safeFileName(name);
    final same = _items.where((x) => x.name.toLowerCase() == safe.toLowerCase()).toList();
    final id = DateTime.now().microsecondsSinceEpoch.toRadixString(36);
    final target = File(p.join(root.path, id, safe));
    await target.parent.create(recursive: true);
    await write(target);
    final item = RecentFile(id: id, name: safe, size: await target.length(), openedAt: DateTime.now());
    for (final old in same) {
      _items.remove(old);
      await _deleteDir(old.id);
    }
    _items.insert(0, item);
    while (_items.length > AppConfig.maxRecentFiles) {
      await _deleteDir(_items.removeLast().id);
    }
    await _saveIndex();
    return item;
  }

  Future<void> _deleteDir(String id) async {
    final dir = Directory(p.join(root.path, id));
    if (await dir.exists()) await dir.delete(recursive: true);
  }

  Future<void> _saveIndex() =>
      _index.writeAsString(jsonEncode(_items.map((r) => r.toJson()).toList()), flush: true);
}

/// Bỏ ký tự không hợp lệ trong tên tệp và mọi phần đường dẫn.
String safeFileName(String name) {
  final base = name.split(RegExp(r'[\\/]')).last;
  final clean = base.replaceAll(RegExp(r'[\\/:*?"<>|\x00-\x1f]'), '_').trim();
  if (clean.isEmpty || clean == '.' || clean == '..') return 'GreenLight';
  return clean.length > 150 ? clean.substring(clean.length - 150) : clean;
}
