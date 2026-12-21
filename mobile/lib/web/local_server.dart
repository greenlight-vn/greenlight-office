import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:path/path.dart' as p;

/// Máy chủ HTTP nội bộ, chỉ nghe trên 127.0.0.1, làm hai việc:
///
/// 1. Phục vụ lõi web (đã giải nén từ `assets/web.zip`) cho WebView. Dùng HTTP thật
///    thay vì `file://` để lõi web chạy như trên trình duyệt (fetch, wasm, IndexedDB).
/// 2. Trao tệp người dùng mở cho lõi web qua địa chỉ `/__local_file__/<mã>`.
///    Mã là 128 bit ngẫu nhiên, nên ứng dụng khác trên máy không đoán được.
///
/// Tệp chỉ đi trong máy, không ra mạng.
class LocalServer {
  LocalServer({required this.webRoot, this.headScript});

  /// Thư mục chứa lõi web.
  final Directory webRoot;

  /// JavaScript chèn vào đầu `<head>` của index.html (xem `shell_script.dart`).
  final String? headScript;

  HttpServer? _server;
  final _files = <String, File>{};
  final _random = Random.secure();

  static const _fileRoute = '/__local_file__/';

  Uri get origin => Uri.parse('http://127.0.0.1:${_server!.port}');

  /// Mở cổng [port]; cổng đang bận thì thử vài cổng kế tiếp.
  Future<void> start(int port) async {
    for (var i = 0; ; i++) {
      try {
        _server = await HttpServer.bind(InternetAddress.loopbackIPv4, port + i);
        break;
      } on SocketException {
        if (i >= 4) rethrow;
      }
    }
    _server!.listen(_handle);
  }

  Future<void> stop() async => _server?.close(force: true);

  /// Đăng ký một tệp và trả về địa chỉ để lõi web tải về.
  String registerFile(File file) {
    final bytes = List<int>.generate(16, (_) => _random.nextInt(256));
    final token = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
    _files[token] = file;
    return '$origin$_fileRoute$token';
  }

  Future<void> _handle(HttpRequest req) async {
    final res = req.response;
    try {
      if (req.method != 'GET' && req.method != 'HEAD') {
        res.statusCode = HttpStatus.methodNotAllowed;
      } else if (req.uri.path.startsWith(_fileRoute)) {
        await _serveUserFile(req);
      } else {
        await _serveWeb(req);
      }
    } catch (_) {
      try {
        res.statusCode = HttpStatus.internalServerError;
      } catch (_) {/* đã gửi header */}
    } finally {
      await res.close();
    }
  }

  Future<void> _serveUserFile(HttpRequest req) async {
    final res = req.response;
    final file = _files[req.uri.path.substring(_fileRoute.length)];
    if (file == null || !file.existsSync()) {
      res.statusCode = HttpStatus.notFound;
      return;
    }
    res.headers
      ..set('Cache-Control', 'no-store')
      ..contentType = ContentType.binary
      ..contentLength = file.lengthSync();
    if (req.method == 'GET') await res.addStream(file.openRead());
  }

  Future<void> _serveWeb(HttpRequest req) async {
    final res = req.response;
    final root = webRoot;
    var rel = Uri.decodeComponent(req.uri.path);
    if (rel.endsWith('/')) rel += 'index.html';
    final path = p.normalize(p.join(root.path, rel.substring(1)));
    // Chặn đường dẫn thoát khỏi thư mục lõi web (../)
    if (!p.isWithin(root.path, path) || !File(path).existsSync()) {
      res.statusCode = HttpStatus.notFound;
      return;
    }
    final file = File(path);
    res.headers
      ..set('Content-Type', mimeOf(path))
      // Tệp trong /assets/ có mã băm trong tên nên giữ đệm lâu được
      ..set('Cache-Control', rel.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    if (headScript != null && rel == '/index.html') {
      final html = injectHeadScript(await file.readAsString(), headScript!);
      final bytes = utf8.encode(html);
      res.headers.contentLength = bytes.length;
      if (req.method == 'GET') res.add(bytes);
      return;
    }
    res.headers.contentLength = file.lengthSync();
    if (req.method == 'GET') await res.addStream(file.openRead());
  }

  /// Chèn [script] ngay sau thẻ `<head>` để nó chạy trước mọi mã khác của trang.
  static String injectHeadScript(String html, String script) {
    final tag = '<script>$script</script>';
    final m = RegExp(r'<head[^>]*>', caseSensitive: false).firstMatch(html);
    return m == null ? tag + html : html.replaceRange(m.end, m.end, tag);
  }

  static const _mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.wasm': 'application/wasm',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
    '.pdf': 'application/pdf',
  };

  static String mimeOf(String path) =>
      _mime[p.extension(path).toLowerCase()] ?? 'application/octet-stream';
}
