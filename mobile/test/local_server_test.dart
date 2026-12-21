import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:greenlight_office/web/local_server.dart';

Future<(int, String, HttpHeaders)> get(Uri url) async {
  final client = HttpClient();
  final res = await (await client.getUrl(url)).close();
  final body = await res.transform(utf8.decoder).join();
  client.close();
  return (res.statusCode, body, res.headers);
}

void main() {
  late Directory tmp;
  late LocalServer server;

  setUp(() async {
    tmp = Directory.systemTemp.createTempSync('gl_server');
    final web = Directory('${tmp.path}/web')..createSync();
    File('${web.path}/index.html').writeAsStringSync('<html><head><title>x</title></head></html>');
    Directory('${web.path}/assets').createSync();
    File('${web.path}/assets/app.js').writeAsStringSync('console.log(1)');
    File('${tmp.path}/secret.txt').writeAsStringSync('bí mật');
    server = LocalServer(webRoot: web, headScript: 'window.A=1');
    await server.start(47700);
  });

  tearDown(() async {
    await server.stop();
    tmp.deleteSync(recursive: true);
  });

  test('phục vụ index.html có chèn đoạn mã vỏ ngay sau <head>', () async {
    final (status, body, _) = await get(server.origin.replace(path: '/'));
    expect(status, 200);
    expect(body, contains('<head><script>window.A=1</script><title>'));
  });

  test('phục vụ tệp tĩnh đúng kiểu nội dung', () async {
    final (status, body, headers) = await get(server.origin.replace(path: '/assets/app.js'));
    expect(status, 200);
    expect(body, 'console.log(1)');
    expect(headers.value('content-type'), startsWith('text/javascript'));
  });

  test('không cho đọc tệp nằm ngoài thư mục lõi web', () async {
    // Gửi nguyên văn "../" (HttpClient thường tự rút gọn đường dẫn nên phải dùng socket)
    final socket = await Socket.connect('127.0.0.1', server.origin.port);
    socket.write('GET /../secret.txt HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n');
    final reply = await utf8.decodeStream(socket);
    expect(reply, startsWith('HTTP/1.1 404'));
    expect(reply, isNot(contains('bí mật')));
    final (status, _, _) = await get(server.origin.replace(path: '/%2e%2e/secret.txt'));
    expect(status, 404);
  });

  test('tệp người dùng chỉ tải được bằng đúng mã đã cấp', () async {
    final url = Uri.parse(server.registerFile(File('${tmp.path}/secret.txt')));
    final (status, body, _) = await get(url);
    expect(status, 200);
    expect(body, 'bí mật');
    final (wrong, _, _) = await get(server.origin.replace(path: '/__local_file__/${'0' * 32}'));
    expect(wrong, 404);
  });
}
