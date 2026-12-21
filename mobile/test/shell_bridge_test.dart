import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:greenlight_office/files/autosave_store.dart';
import 'package:greenlight_office/files/document_store.dart';
import 'package:greenlight_office/web/shell_bridge.dart';

/// Bản giả của phần giao diện/hệ điều hành.
class FakeHost implements ShellHost {
  ({String name, File file})? toPick;
  bool acceptSave = true;
  final saved = <String, Uint8List>{};
  final shared = <String>[];
  int? homeWith;
  bool editorShown = false;

  @override
  Future<({String name, File file})?> pickFile() async => toPick;
  @override
  Future<bool> saveFile(String name, Uint8List bytes) async {
    if (acceptSave) saved[name] = bytes;
    return acceptSave;
  }

  @override
  Future<void> shareFile(String name, Uint8List bytes) async => shared.add(name);
  @override
  String urlFor(File file) => 'http://local/${file.uri.pathSegments.last}';
  @override
  void showHome(int openDocs) => homeWith = openDocs;
  @override
  void showEditor() => editorShown = true;
  int rotations = 0;
  @override
  void toggleOrientation() => rotations++;
}

String b64(String s) => base64Encode(utf8.encode(s));

void main() {
  late Directory tmp;
  late FakeHost host;
  late DocumentStore docs;
  late ShellBridge bridge;
  late List<Map<String, Object?>> sent;

  setUp(() async {
    tmp = Directory.systemTemp.createTempSync('gl_bridge');
    host = FakeHost();
    docs = DocumentStore(Directory('${tmp.path}/documents'));
    await docs.load();
    sent = [];
    bridge = ShellBridge(
      host: host,
      documents: docs,
      autosave: AutosaveStore(Directory('${tmp.path}/autosave')),
      post: sent.add,
    );
  });

  tearDown(() => tmp.deleteSync(recursive: true));

  Future<void> send(Map<String, Object?> m) => bridge.handle(jsonEncode(m));

  test('tệp mở trước khi lõi web sẵn sàng được giữ lại tới khi có app-ready', () async {
    final src = File('${tmp.path}/a.docx')..writeAsStringSync('nội dung');
    bridge.openDocument(await docs.importFile('Báo cáo.docx', src));
    expect(sent, isEmpty);
    await send({'type': 'app-ready'});
    expect(sent.single['type'], 'open-file-ref');
    expect(sent.single['name'], 'Báo cáo.docx');
    expect(sent.single['url'], 'http://local/Báo cáo.docx');
  });

  test('disk-open-dialog: chọn tệp, chép vào kho và mở', () async {
    await send({'type': 'app-ready'});
    host.toPick = (name: 'bang.xlsx', file: File('${tmp.path}/x')..writeAsStringSync('123'));
    await send({'type': 'disk-open-dialog'});
    expect(sent.single['name'], 'bang.xlsx');
    expect(docs.items.single.name, 'bang.xlsx');
  });

  test('disk-save: lưu qua hộp thoại, cập nhật kho và trả lời tên tệp', () async {
    await send({'type': 'disk-save', 'id': 'd1', 'name64': b64('Hợp đồng.docx'), 'dialog': '1', 'data': base64Encode([1, 2, 3])});
    expect(host.saved['Hợp đồng.docx'], [1, 2, 3]);
    expect(sent.single, {'type': 'disk-reply', 'id': 'd1', 'path': 'Hợp đồng.docx', 'name': 'Hợp đồng.docx'});
    expect(docs.fileOf(docs.items.single).readAsBytesSync(), [1, 2, 3]);
  });

  test('disk-save: người dùng hủy thì trả lời canceled và không đổi kho', () async {
    host.acceptSave = false;
    await send({'type': 'disk-save', 'id': 'd2', 'name64': b64('a.docx'), 'data': ''});
    expect(sent.single, {'type': 'disk-reply', 'id': 'd2', 'canceled': true});
    expect(docs.items, isEmpty);
  });

  test('tự động lưu: ghi, liệt kê, đọc lại rồi xóa', () async {
    await send({'type': 'autosave-write', 'id': 'a1', 'key': 'abc123', 'name64': b64('Thư.docx'), 'data': base64Encode([9, 8])});
    expect(sent.last, {'type': 'disk-reply', 'id': 'a1'});
    await send({'type': 'autosave-list', 'id': 'a2'});
    final files = sent.last['files'] as List;
    expect((files.single as Map)['file'], 'abc123~Thư.docx');
    expect((files.single as Map)['name'], 'Thư.docx');
    await send({'type': 'autosave-read', 'id': 'a3', 'name64': b64('abc123~Thư.docx')});
    expect(base64Decode(sent.last['data'] as String), [9, 8]);
    await send({'type': 'autosave-clear', 'key': 'abc123'});
    await send({'type': 'autosave-list', 'id': 'a4'});
    expect(sent.last['files'], isEmpty);
  });

  test('tự động lưu từ chối khóa và tên tệp có đường dẫn', () async {
    await send({'type': 'autosave-write', 'id': 'b1', 'key': '../x', 'name64': b64('a.docx'), 'data': ''});
    expect(sent.last['error'], isNotNull);
    await send({'type': 'autosave-read', 'id': 'b2', 'name64': b64('../recent.json')});
    expect(sent.last['error'], isNotNull);
  });

  test('share-file mở bảng chia sẻ và trả lời share-result', () async {
    await send({'type': 'share-file', 'id': 's1', 'app': 'folder', 'name': 'a.pdf', 'data': ''});
    expect(host.shared, ['a.pdf']);
    expect(sent.single, {'type': 'share-result', 'id': 's1', 'how': 'system'});
  });

  test('mobile-view chuyển giữa màn hình chính và trình soạn', () async {
    await send({'type': 'mobile-view', 'view': 'doc', 'open': 1});
    expect(host.editorShown, isTrue);
    await send({'type': 'mobile-view', 'view': 'home', 'open': 2});
    expect(host.homeWith, 2);
  });

  test('mobile-rotate xoay màn hình', () async {
    await send({'type': 'mobile-rotate'});
    expect(host.rotations, 1);
  });

  test('thông điệp hỏng hoặc lạ bị bỏ qua', () async {
    await bridge.handle('không phải json');
    await send({'type': 'win-close-now'});
    expect(sent, isEmpty);
  });

  test('kho tệp: cùng tên chỉ giữ một bản, tên có đường dẫn bị làm sạch', () async {
    await docs.saveBytes('a.pdf', Uint8List.fromList([1]));
    await docs.saveBytes('A.PDF', Uint8List.fromList([1, 2]));
    expect(docs.items.length, 1);
    expect(docs.items.single.size, 2);
    expect(safeFileName('../../etc/passwd'), 'passwd');
    expect(safeFileName('a:b?.docx'), 'a_b_.docx');
    // Nạp lại từ đĩa vẫn còn
    final again = DocumentStore(docs.root);
    await again.load();
    expect(again.items.single.name, 'A.PDF');
  });

  test('cold start queues new and imported files once in order', () async {
    bridge.onPageStarted();
    bridge.createDocument('writer');
    bridge.openDocument(await docs.saveBytes('test.pdf', Uint8List(1)));
    expect(sent, isEmpty);
    await bridge.handle('{"type":"app-ready"}');
    await bridge.handle('{"type":"app-ready"}');
    expect(sent.map((m) => m['type']), ['mobile-new', 'open-file-ref']);
    expect(sent.first['kind'], 'writer');
    expect(sent.last['name'], 'test.pdf');
  });
}
