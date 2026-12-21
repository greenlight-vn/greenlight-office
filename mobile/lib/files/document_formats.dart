/// Các loại tệp app mở được (khớp với app/src/formats.ts của lõi web).
enum DocumentKind { word, excel, slides, pdf, image, archive, other }

final _kinds = <String, DocumentKind>{
  for (final e in ['docx', 'docm', 'dotx', 'doc', 'dot', 'rtf', 'odt', 'txt', 'log', 'md']) e: DocumentKind.word,
  for (final e in ['xlsx', 'xlsm', 'xlsb', 'xls', 'xlt', 'xltx', 'ods', 'csv', 'tsv']) e: DocumentKind.excel,
  for (final e in ['pptx', 'ppsx', 'potx', 'ppt', 'pps', 'odp']) e: DocumentKind.slides,
  'pdf': DocumentKind.pdf,
  for (final e in ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg']) e: DocumentKind.image,
  for (final e in ['zip', 'rar']) e: DocumentKind.archive,
};

String extensionOf(String name) {
  final dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.substring(dot + 1).toLowerCase();
}

/// Loại tài liệu theo đuôi tệp; `null` nếu app không mở được.
DocumentKind? kindOf(String name) => _kinds[extensionOf(name)];

/// Các đuôi tệp cho hộp chọn tệp.
List<String> get supportedExtensions => _kinds.keys.toList();
