import 'package:flutter_test/flutter_test.dart';
import 'package:greenlight_office/scan/image_ops.dart';
import 'package:image/image.dart' as img;

void main() {
  test('clean paper lightens shadow but retains dark ink', () async {
    final page = img.Image(width: 160, height: 96);
    img.fill(page, color: img.ColorRgb8(160, 160, 160));
    for (var x = 30; x < 130; x++) {
      page.setPixelRgb(x, 48, 10, 10, 10);
    }
    final result = img.decodeJpg(await cleanPaper(img.encodeJpg(page)))!;
    expect(result.getPixel(20, 20).luminance, greaterThan(225));
    expect(result.getPixel(80, 48).luminance, lessThan(80));
  });
  test('compressed export is readable and no larger', () async {
    final source = img.encodeJpg(img.Image(width: 1600, height: 240));
    final smaller = await shrinkPage(source);
    expect(smaller.length, lessThanOrEqualTo(source.length));
    expect(img.decodeJpg(smaller), isNotNull);
  });
}
