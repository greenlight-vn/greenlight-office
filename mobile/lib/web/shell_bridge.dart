import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import '../files/autosave_store.dart';
import '../files/document_store.dart';

/// Những việc cầu nối cần phần giao diện/hệ điều hành làm giúp.
/// `AppController` hiện thực bằng plugin thật; bài kiểm thử dùng bản giả.
abstract class ShellHost {
  /// Cho người dùng chọn một tệp để mở. `null`: người dùng hủy.
  Future<({String name, File file})?> pickFile();

  /// Mở hộp "Lưu vào…" của hệ điều hành. `false`: người dùng hủy.
  Future<bool> saveFile(String name, Uint8List bytes);

  /// Mở bảng chia sẻ của hệ điều hành.
  Future<void> shareFile(String name, Uint8List bytes);

  /// Đăng ký tệp với máy chủ nội bộ, trả về địa chỉ để lõi web tải.
  String urlFor(File file);

  /// Lõi web đã về trang chủ của nó: hiện màn hình chính Flutter.
  /// [openDocs] là số tài liệu còn đang mở trong lõi web.
  void showHome(int openDocs);

  /// Lõi web đang hiển thị một tài liệu.
  void showEditor();

  /// Người dùng bấm Xoay khi xem tài liệu (không phải PDF): đổi màn hình dọc <-> ngang.
  void toggleOrientation();
}

/// Cầu nối giữa lõi web và app Flutter: nhận lệnh từ lõi web, trả lời lại.
///
/// Giao thức dùng lại của vỏ Windows (desktop/Program.cs): mỗi thông điệp là một JSON
/// có trường `type`. Lệnh có trả lời mang thêm `id`; trả lời là
/// `{type: 'disk-reply', id, ...}`.
///
/// | Lõi web gửi          | Ý nghĩa                                   | Trả lời                         |
/// |----------------------|-------------------------------------------|---------------------------------|
/// | `app-ready`          | lõi web nạp xong, sẵn sàng nhận tệp       | các tệp đang chờ mở             |
/// | `disk-open-dialog`   | người dùng bấm Mở                         | `open-file-ref`                 |
/// | `disk-open-path`     | mở lại theo đường dẫn (không hỗ trợ)      | `ok: false`                     |
/// | `disk-save`          | lưu tài liệu                              | `path`, `name` hoặc `canceled`  |
/// | `autosave-write`     | ghi bản tự động lưu                       | rỗng hoặc `error`               |
/// | `autosave-clear`     | bỏ bản tự động lưu                        | không                           |
/// | `autosave-list`      | liệt kê bản còn lại từ lần chạy trước     | `files`                         |
/// | `autosave-read`      | đọc một bản tự động lưu                   | `data` (base64)                 |
/// | `share-file`         | chia sẻ tệp                               | `share-result`                  |
/// | `mobile-view`        | lõi web đổi màn hình (trang chủ/tài liệu) | không                           |
/// | `mobile-rotate`      | xoay màn hình dọc <-> ngang               | không                           |
///
/// App gửi cho lõi web: `open-file-ref {name, url}` để mở một tệp, `mobile-new {kind}` để tạo
/// tài liệu mới, `mobile-back` khi người dùng bấm nút Back của Android lúc đang xem tài liệu.
///
/// Thêm lệnh mới: thêm một `case` trong [handle], cập nhật bảng này và phía lõi web.
class ShellBridge {
  ShellBridge({
    required this.host,
    required this.documents,
    required this.autosave,
    required this.post,
  });

  final ShellHost host;
  final DocumentStore documents;
  final AutosaveStore autosave;

  /// Gửi một thông điệp cho lõi web (gọi `window.__glShellDispatch`).
  final void Function(Map<String, Object?> message) post;

  bool _webReady = false;
  final List<void Function()> _pending = [];

  void createDocument(String kind) {
    if (!_webReady) {
      _pending.add(() => createDocument(kind));
      return;
    }
    post({'type': 'mobile-new', 'kind': kind});
  }

  /// Lõi web vừa được nạp lại (vd. WebView bị hệ điều hành khởi động lại).
  void onPageStarted() => _webReady = false;

  /// Mở một tệp đã nằm trong kho. Lõi web chưa sẵn sàng thì chờ `app-ready`.
  void openDocument(RecentFile doc) {
    if (!_webReady) {
      _pending.add(() => openDocument(doc));
      return;
    }
    post({
      'type': 'open-file-ref',
      'name': doc.name,
      'url': host.urlFor(documents.fileOf(doc)),
    });
  }

  /// Xử lý một thông điệp JSON từ lõi web.
  Future<void> handle(String raw) async {
    final Map<String, dynamic> msg;
    try {
      msg = jsonDecode(raw) as Map<String, dynamic>;
    } catch (_) {
      return;
    }
    final id = msg['id'] as String?;
    void reply(Map<String, Object?> body) {
      if (id != null) post({'type': 'disk-reply', 'id': id, ...body});
    }

    try {
      switch (msg['type']) {
        case 'app-ready':
          _webReady = true;
          for (final dispatch in _pending.toList()) {
            dispatch();
          }
          _pending.clear();
        case 'disk-open-dialog':
          final picked = await host.pickFile();
          if (picked != null) openDocument(await documents.importFile(picked.name, picked.file));
        case 'disk-open-path':
          // Điện thoại/máy tính bảng không mở lại được theo đường dẫn: lõi web tự dùng bản nó đã lưu đệm
          reply({'ok': false});
        case 'disk-save':
          final name = safeFileName(_text64(msg['name64']));
          final bytes = base64Decode(msg['data'] as String? ?? '');
          if (!await host.saveFile(name, bytes)) {
            reply({'canceled': true});
          } else {
            await documents.saveBytes(name, bytes);
            reply({'path': name, 'name': name});
          }
        case 'autosave-write':
          await autosave.write(
            msg['key'] as String? ?? '',
            _text64(msg['name64']),
            base64Decode(msg['data'] as String? ?? ''),
          );
          reply({});
        case 'autosave-clear':
          await autosave.clear(msg['key'] as String? ?? '');
        case 'autosave-list':
          reply({'files': await autosave.list()});
        case 'autosave-read':
          reply({'data': base64Encode(await autosave.read(_text64(msg['name64'])))});
        case 'share-file':
          final name = safeFileName(msg['name'] as String? ?? '');
          final bytes = base64Decode(msg['data'] as String? ?? '');
          // Trả lời ngay: lõi web chỉ chờ vài giây, còn bảng chia sẻ có thể mở rất lâu
          post({'type': 'share-result', 'id': id, 'how': 'system'});
          await host.shareFile(name, bytes);
        case 'mobile-rotate':
          host.toggleOrientation();
        case 'mobile-view':
          if (msg['view'] == 'home') {
            host.showHome((msg['open'] as num?)?.toInt() ?? 0);
          } else {
            host.showEditor();
          }
      }
    } catch (e) {
      if (msg['type'] == 'share-file') {
        post({'type': 'share-result', 'id': id, 'error': '$e'});
      } else {
        reply({'error': '$e'});
      }
    }
  }

  static String _text64(Object? value) => utf8.decode(base64Decode(value as String? ?? ''));
}
