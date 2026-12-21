import 'dart:isolate';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:image/image.dart' as img;

/// Bộ lọc màu áp cho trang quét.
enum ScanFilter { original, gray, blackWhite }

/// Cạnh dài tối đa (điểm ảnh) của ảnh làm việc: đủ nét để in A4, PDF không quá nặng.
const _maxSide = 2200;

/// Chất lượng JPEG của trang quét.
const _jpegQuality = 82;

/// Chuẩn bị ảnh vừa chụp: xoay đúng chiều (theo EXIF) và thu nhỏ. Chạy ở luồng phụ.
/// Ném [FormatException] nếu không đọc được ảnh.
Future<Uint8List> prepareImage(Uint8List raw) => Isolate.run(() {
      final decoded = img.decodeImage(raw);
      if (decoded == null) throw const FormatException('Không đọc được ảnh');
      var image = img.bakeOrientation(decoded);
      final longest = math.max(image.width, image.height);
      if (longest > _maxSide) {
        image = img.copyResize(
          image,
          width: image.width >= image.height ? _maxSide : null,
          height: image.height > image.width ? _maxSide : null,
          interpolation: img.Interpolation.average,
        );
      }
      return img.encodeJpg(image, quality: _jpegQuality);
    });

/// Cắt phần giấy tờ khỏi ảnh và nắn thẳng (sửa phối cảnh), rồi áp bộ lọc. Chạy ở luồng phụ.
///
/// [corners] là 4 góc của giấy tờ theo thứ tự trên-trái, trên-phải, dưới-phải, dưới-trái;
/// mỗi góc là (x, y) tính theo tỉ lệ 0..1 của chiều rộng và chiều cao ảnh.
Future<Uint8List> rectifyImage(
  Uint8List jpeg,
  List<(double, double)> corners,
  ScanFilter filter,
) =>
    Isolate.run(() => rectifySync(jpeg, corners, filter));

/// Phần tính toán của [rectifyImage] (tách riêng để kiểm thử).
Uint8List rectifySync(Uint8List jpeg, List<(double, double)> corners, ScanFilter filter) {
  final src = img.decodeImage(jpeg);
  if (src == null) throw const FormatException('Không đọc được ảnh');
  final pts = [
    for (final (x, y) in corners) img.Point(x.clamp(0, 1) * (src.width - 1), y.clamp(0, 1) * (src.height - 1)),
  ];
  double dist(img.Point a, img.Point b) =>
      math.sqrt(math.pow(a.x - b.x, 2) + math.pow(a.y - b.y, 2));
  // Kích thước ảnh kết quả = cạnh dài hơn của mỗi cặp cạnh đối
  final width = math.max(dist(pts[0], pts[1]), dist(pts[3], pts[2])).round().clamp(16, _maxSide);
  final height = math.max(dist(pts[0], pts[3]), dist(pts[1], pts[2])).round().clamp(16, _maxSide);
  var out = img.copyRectify(
    src,
    topLeft: pts[0],
    topRight: pts[1],
    bottomRight: pts[2],
    bottomLeft: pts[3],
    interpolation: img.Interpolation.linear,
    toImage: img.Image(width: width, height: height),
  );
  switch (filter) {
    case ScanFilter.original:
      break;
    case ScanFilter.gray:
      out = img.grayscale(out);
    case ScanFilter.blackWhite:
      // Xám + tăng tương phản mạnh: chữ đậm, nền giấy sáng
      out = img.adjustColor(img.grayscale(out), contrast: 1.8, brightness: 1.1);
  }
  return img.encodeJpg(out, quality: _jpegQuality);
}

// Estimate the paper brightness locally, then sharpen fine text in monochrome.
Future<Uint8List> cleanPaper(Uint8List jpeg) => Isolate.run(() {
  final src = img.decodeJpg(jpeg)!;
  final w = src.width, h = src.height;
  final small = img.copyResize(src, width: math.max(1, w ~/ 32),
      height: math.max(1, h ~/ 32), interpolation: img.Interpolation.average);
  final result = img.Image(width: w, height: h);
  for (final pixel in src) {
    final x = pixel.x, y = pixel.y;
    final background = small.getPixelInterpolate(
      x * (small.width - 1) / w, y * (small.height - 1) / h,
      interpolation: img.Interpolation.linear,
    ).luminance;
    final l = pixel.luminance;
    final avg = (src.getPixel(math.max(0, x-1), y).luminance +
        src.getPixel(math.min(w-1, x+1), y).luminance +
        src.getPixel(x, math.max(0, y-1)).luminance +
        src.getPixel(x, math.min(h-1, y+1)).luminance) / 4;
    final v = ((l + 0.6 * (l - avg)) * 268 / math.max(75, background)).round().clamp(0, 255);
    result.setPixelRgb(x, y, v, v, v);
  }
  return img.encodeJpg(result, quality: 88);
});

Future<Uint8List> shrinkPage(Uint8List jpeg) => Isolate.run(() {
  var src = img.decodeJpg(jpeg)!;
  if (math.max(src.width, src.height) > 1500) {
    src = img.copyResize(src, width: src.width >= src.height ? 1500 : null,
        height: src.height > src.width ? 1500 : null, interpolation: img.Interpolation.average);
  }
  final small = img.encodeJpg(src, quality: 65);
  return small.length < jpeg.length ? small : jpeg;
});
