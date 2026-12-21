import 'dart:isolate';
import 'dart:typed_data';

import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

/// Loại giấy tờ đang quét, quyết định cách xếp ảnh lên trang PDF.
enum ScanMode {
  /// Tài liệu thường: mỗi ảnh một trang A4.
  document,

  /// Thẻ căn cước: hai mặt xếp trên cùng một trang A4, đúng kích thước thật.
  idCard,

  /// Hộ chiếu: trang thông tin, đúng kích thước thật trên trang A4.
  passport,
}

/// Kích thước thật của thẻ ID-1 (căn cước, bằng lái, thẻ ngân hàng), tính bằng mm.
const idCardSizeMm = (85.6, 53.98);

/// Kích thước thật của trang hộ chiếu ID-3, tính bằng mm.
const passportSizeMm = (125.0, 88.0);

/// Ghép các trang quét (ảnh JPEG) thành một tệp PDF. Chạy ở luồng phụ.
Future<Uint8List> buildScanPdf(ScanMode mode, List<Uint8List> pages) =>
    Isolate.run(() => buildScanPdfSync(mode, pages));

/// Phần tính toán của [buildScanPdf] (tách riêng để kiểm thử).
Future<Uint8List> buildScanPdfSync(ScanMode mode, List<Uint8List> pages) {
  const mm = PdfPageFormat.mm;
  final doc = pw.Document(title: 'GreenLight Office Scan', creator: 'GreenLight Office');

  // Ảnh nằm gọn trong khung [size] mm, giữ tỉ lệ; ảnh chụp dọc thì khung cũng xoay dọc
  pw.Widget fixedSize(Uint8List jpeg, (double, double) size) {
    final image = pw.MemoryImage(jpeg);
    final portrait = (image.height ?? 0) > (image.width ?? 0);
    final (w, h) = portrait ? (size.$2, size.$1) : size;
    return pw.SizedBox(width: w * mm, height: h * mm, child: pw.Image(image, fit: pw.BoxFit.contain));
  }

  switch (mode) {
    case ScanMode.document:
      for (final page in pages) {
        doc.addPage(pw.Page(
          pageFormat: PdfPageFormat.a4,
          margin: const pw.EdgeInsets.all(8 * mm),
          build: (_) => pw.Center(child: pw.Image(pw.MemoryImage(page), fit: pw.BoxFit.contain)),
        ));
      }
    case ScanMode.idCard:
      // Mỗi trang A4 hai ảnh: mặt trước ở trên, mặt sau ở dưới
      for (var i = 0; i < pages.length; i += 2) {
        final pair = pages.skip(i).take(2).toList();
        doc.addPage(pw.Page(
          pageFormat: PdfPageFormat.a4,
          build: (_) => pw.Center(
            child: pw.Column(
              mainAxisSize: pw.MainAxisSize.min,
              children: [
                for (final (n, side) in pair.indexed) ...[
                  if (n > 0) pw.SizedBox(height: 15 * mm),
                  fixedSize(side, idCardSizeMm),
                ],
              ],
            ),
          ),
        ));
      }
    case ScanMode.passport:
      for (final page in pages) {
        doc.addPage(pw.Page(
          pageFormat: PdfPageFormat.a4,
          build: (_) => pw.Center(child: fixedSize(page, passportSizeMm)),
        ));
      }
  }
  return doc.save();
}
