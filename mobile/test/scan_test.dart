import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:greenlight_office/qr/qr_scan.dart';
import 'package:greenlight_office/scan/image_ops.dart';
import 'package:greenlight_office/scan/pdf_builder.dart';
import 'package:greenlight_office/scan/scan_screen.dart';
import 'package:image/image.dart' as img;

/// Ảnh thử: nền xám, "tờ giấy" trắng ở giữa.
Uint8List sample(int w, int h) {
  final image = img.Image(width: w, height: h);
  img.fill(image, color: img.ColorRgb8(90, 90, 90));
  img.fillRect(image, x1: w ~/ 4, y1: h ~/ 4, x2: w * 3 ~/ 4, y2: h * 3 ~/ 4, color: img.ColorRgb8(250, 250, 250));
  return img.encodeJpg(image);
}

int pageCount(Uint8List pdf) => RegExp(r'/Type\s*/Page[^s]').allMatches(String.fromCharCodes(pdf)).length;

void main() {
  test('cắt và nắn thẳng: kết quả đúng kích thước vùng chọn và chỉ còn tờ giấy', () {
    final out = img.decodeImage(rectifySync(
      sample(400, 300),
      [(0.25, 0.25), (0.75, 0.25), (0.75, 0.75), (0.25, 0.75)],
      ScanFilter.original,
    ))!;
    expect(out.width, closeTo(200, 3));
    expect(out.height, closeTo(150, 3));
    final center = out.getPixel(out.width ~/ 2, out.height ~/ 2);
    expect(center.r, greaterThan(230));
  });

  test('bộ lọc xám và đen trắng cho ảnh không màu', () {
    final src = img.Image(width: 40, height: 40);
    img.fill(src, color: img.ColorRgb8(200, 40, 40));
    const all = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)];
    for (final filter in [ScanFilter.gray, ScanFilter.blackWhite]) {
      final p = img.decodeImage(rectifySync(img.encodeJpg(src), all, filter))!.getPixel(20, 20);
      expect((p.r - p.g).abs(), lessThan(6), reason: filter.name);
      expect((p.g - p.b).abs(), lessThan(6), reason: filter.name);
    }
  });

  test('tài liệu: mỗi ảnh một trang PDF', () async {
    final pdf = await buildScanPdfSync(ScanMode.document, [sample(200, 280), sample(200, 280), sample(280, 200)]);
    expect(String.fromCharCodes(pdf.take(5)), '%PDF-');
    expect(pageCount(pdf), 3);
  });

  test('căn cước: hai mặt nằm chung một trang, mặt thứ ba sang trang mới', () async {
    expect(pageCount(await buildScanPdfSync(ScanMode.idCard, [sample(320, 200), sample(320, 200)])), 1);
    expect(pageCount(await buildScanPdfSync(ScanMode.idCard, [sample(320, 200), sample(320, 200), sample(320, 200)])), 2);
  });

  test('hộ chiếu: mỗi ảnh một trang', () async {
    expect(pageCount(await buildScanPdfSync(ScanMode.passport, [sample(375, 264)])), 1);
  });

  test('tên tệp quét theo loại giấy tờ và thời gian', () {
    final t = DateTime(2026, 12, 16, 9, 5, 7);
    expect(scanFileName(ScanMode.document, t), 'Scan-20261216-090507.pdf');
    expect(scanFileName(ScanMode.idCard, t), 'CanCuoc-20261216-090507.pdf');
    expect(scanFileName(ScanMode.passport, t), 'HoChieu-20261216-090507.pdf');
  });

  test('mã QR: chỉ liên kết http/https mới được mở bằng trình duyệt', () {
    expect(linkOf('https://office.greenlight.com.vn/support').toString(), 'https://office.greenlight.com.vn/support');
    expect(linkOf('  http://example.com/a?b=1 ').toString(), 'http://example.com/a?b=1');
    expect(linkOf('greenlight.com.vn/abc').toString(), 'https://greenlight.com.vn/abc');
    expect(linkOf('8934567890123'), isNull); // mã vạch sản phẩm
    expect(linkOf('javascript:alert(1)'), isNull);
    expect(linkOf('file:///etc/passwd'), isNull);
    expect(linkOf('tel:+84901234567'), isNull);
    expect(linkOf('Xin chào GreenLight'), isNull);
    expect(linkOf('WIFI:S:GreenLight;T:WPA;P:matkhau;;'), isNull);
  });
}
