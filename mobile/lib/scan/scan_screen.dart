
import 'package:file_picker/file_picker.dart';
import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';
import 'dart:io';
import 'package:flutter/services.dart';
import 'ocr.dart';

import '../app_controller.dart';
import '../files/document_store.dart';
import '../l10n/strings.dart';
import 'crop_screen.dart';
import 'image_ops.dart';
import 'pdf_builder.dart';

/// Quét giấy tờ thành PDF: chọn loại (tài liệu, căn cước, hộ chiếu), chụp hoặc chọn ảnh,
/// cắt từng ảnh, sắp xếp các trang rồi ghép thành một tệp PDF.
///
/// Mọi xử lý đều trên máy, ảnh không gửi đi đâu. Tệp PDF tạo ra nằm trong "Gần đây".
class ScanScreen extends StatefulWidget {
  const ScanScreen({super.key, required this.app});

  final AppController app;

  @override
  State<ScanScreen> createState() => _ScanScreenState();
}

class _ScanScreenState extends State<ScanScreen> {
  ScanMode _mode = ScanMode.document;
  final List<Uint8List> _pages = [];
  bool _busy = false;

  bool _compact = false;
  final _original = Expando<Uint8List>();
  final _picker = ImagePicker();

  /// Chụp bằng camera của máy hoặc chọn ảnh có sẵn, rồi qua bước cắt.
  Future<void> _addPage(ImageSource source) async {
    final s = S.current;
    setState(() => _busy = true);
    List<String>? paths;
    try {
      if (Platform.isIOS && source == ImageSource.camera) {
        paths = await const MethodChannel('greenlight/scanner').invokeListMethod<String>('scan');
        if (paths != null) {
          for (final path in paths) {
            if (!mounted) return;
            _pages.add(await prepareImage(await File(path).readAsBytes()));
          }
          return;
        }
      }
      final photos = source == ImageSource.gallery
          ? await _picker.pickMultiImage(imageQuality: 95, maxWidth: 2600, maxHeight: 2600)
          : [?await _picker.pickImage(source: source)];
      for (final shot in photos) {
        if (!mounted) return;
        final prepared = await prepareImage(await shot.readAsBytes());
        if (!mounted) return;
        final cropped = await Navigator.of(context).push<Uint8List>(
          MaterialPageRoute(builder: (_) => CropScreen(jpeg: prepared)),
        );
        if (cropped != null) _pages.add(cropped);
      }
    } catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(s.scanFailed('$e'))));
    } finally {
      for (final path in paths ?? const <String>[]) {
        try { await File(path).delete(); } on FileSystemException { /* temporary file */ }
      }
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _edit(int i, String action) async {
    final page = _pages[i];
    if (action == 'ocr') {
      await Navigator.push<void>(context, MaterialPageRoute(builder: (_) => ScanTextScreen(widget.app.webUrl, page)));
      return;
    }
    setState(() => _busy = true);
    try {
      if (action == 'restore') {
        _pages[i] = _original[page]!;
      } else {
        final enhanced = await cleanPaper(page);
        _original[enhanced] = page;
        _pages[i] = enhanced;
      }
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(S.current.scanFailed('$e'))));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _makePdf() async {
    final s = S.current;
    setState(() => _busy = true);
    try {
      final pages = _compact ? [for (final page in _pages) await shrinkPage(page)] : _pages;
      final bytes = await buildScanPdf(_mode, pages);
      final name = scanFileName(_mode, DateTime.now());
      final doc = await widget.app.addGenerated(name, bytes, open: false);
      if (!mounted) return;
      setState(() => _busy = false);
      await _showResult(doc, bytes);
    } catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(s.scanFailed('$e'))));
    }
  }

  /// PDF đã tạo xong: cho người dùng mở xem, chia sẻ hoặc lưu ra thư mục của máy.
  Future<void> _showResult(RecentFile doc, Uint8List bytes) async {
    final s = S.current;
    final app = widget.app;
    final action = await showModalBottomSheet<String>(
      context: context,
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(title: Text(s.pdfCreated), subtitle: Text("${doc.name} · ${(bytes.length / 1048576).toStringAsFixed(2)} MB")),
            ListTile(leading: const Icon(Icons.visibility_outlined), title: Text(s.openPdf), onTap: () => Navigator.pop(context, 'open')),
            ListTile(leading: const Icon(Icons.share_outlined), title: Text(s.share), onTap: () => Navigator.pop(context, 'share')),
            ListTile(leading: const Icon(Icons.save_alt), title: Text(s.saveToDevice), onTap: () => Navigator.pop(context, 'save')),
          ],
        ),
      ),
    );
    if (action == 'share') {
      await app.shareFile(doc.name, bytes);
    } else if (action == 'save') {
      await FilePicker.saveFile(fileName: doc.name, bytes: bytes, mimeType: 'application/pdf');
    }
    if (!mounted) return;
    Navigator.of(context).pop();
    if (action == 'open') app.openRecent(doc);
  }

  @override
  Widget build(BuildContext context) {
    final s = S.current;
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final dark = theme.brightness == Brightness.dark;
    final hint = switch (_mode) {
      ScanMode.document => s.scanHintDocument,
      ScanMode.idCard => s.scanHintIdCard,
      ScanMode.passport => s.scanHintPassport,
    };
    return Scaffold(
      appBar: AppBar(title: Text(s.scanDocument), actions: [
        FilterChip(label: Text(s.vi ? 'Nén PDF' : 'Compress'), selected: _compact,
          onSelected: _busy ? null : (v) => setState(() => _compact = v)),
        const SizedBox(width: 10),
      ]),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 720),
            child: Column(
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 10, 16, 8),
                  child: SegmentedButton<ScanMode>(
                    segments: [
                      ButtonSegment(value: ScanMode.document, icon: const Icon(Icons.article_outlined), label: Text(s.modeDocument)),
                      ButtonSegment(value: ScanMode.idCard, icon: const Icon(Icons.badge_outlined), label: Text(s.modeIdCard)),
                      ButtonSegment(value: ScanMode.passport, icon: const Icon(Icons.menu_book_outlined), label: Text(s.modePassport)),
                    ],
                    selected: {_mode},
                    onSelectionChanged: (v) => setState(() => _mode = v.first),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: Container(
                    width: double.infinity,
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                    decoration: BoxDecoration(
                      color: dark ? const Color(0xFF17271E) : const Color(0xFFEAF5ED),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: dark ? const Color(0xFF284333) : const Color(0xFFCCE4D3)),
                    ),
                    child: Text(hint, style: theme.textTheme.bodySmall, textAlign: TextAlign.center),
                  ),
                ),
                Expanded(
                  child: _busy
                      ? const Center(child: CircularProgressIndicator())
                      : _pages.isEmpty
                          ? Center(
                              child: Padding(
                                padding: const EdgeInsets.all(24),
                                child: Column(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Container(
                                      width: 64,
                                      height: 64,
                                      decoration: BoxDecoration(
                                        color: scheme.primary.withValues(alpha: 0.1),
                                        shape: BoxShape.circle,
                                      ),
                                      child: Icon(Icons.document_scanner_outlined, size: 30, color: scheme.primary),
                                    ),
                                    const SizedBox(height: 12),
                                    Text(s.noPages, style: theme.textTheme.bodyMedium?.copyWith(color: scheme.onSurfaceVariant)),
                                  ],
                                ),
                              ),
                            )
                          : ReorderableListView.builder(
                              padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                              itemCount: _pages.length,
                              onReorderItem: (from, to) => setState(() {
                                _pages.insert(to, _pages.removeAt(from));
                              }),
                              itemBuilder: (context, i) => Padding(
                                key: ObjectKey(_pages[i]),
                                padding: const EdgeInsets.only(bottom: 8),
                                child: Card(
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(14),
                                    side: BorderSide(color: dark ? const Color(0xFF28392F) : const Color(0xFFE1EAE3)),
                                  ),
                                  child: ListTile(
                                    leading: ClipRRect(
                                      borderRadius: BorderRadius.circular(8),
                                      child: SizedBox(width: 52, height: 52, child: Image.memory(_pages[i], fit: BoxFit.cover, cacheWidth: 160)),
                                    ),
                                    title: Text(s.pageNumber(i + 1), style: const TextStyle(fontWeight: FontWeight.w600)),
                                    trailing: Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        PopupMenuButton<String>(
                                          onSelected: (value) => _edit(i, value),
                                          itemBuilder: (_) => [
                                            PopupMenuItem(value: 'ocr', child: Text(s.vi ? 'Đọc chữ tiếng Việt' : 'Vietnamese OCR')),
                                            if (_original[_pages[i]] == null)
                                              PopupMenuItem(value: 'clean', child: Text(s.vi ? 'Làm trắng, giảm bóng và nét chữ' : 'Clean and sharpen'))
                                            else
                                              PopupMenuItem(value: 'restore', child: Text(s.vi ? 'Khôi phục ảnh' : 'Restore image')),
                                          ],
                                        ),
                                        IconButton(
                                          tooltip: s.delete,
                                          icon: const Icon(Icons.delete_outline),
                                          onPressed: () => setState(() => _pages.removeAt(i)),
                                        ),
                                        ReorderableDragStartListener(index: i, child: const Icon(Icons.drag_handle)),
                                      ],
                                    ),
                                  ),
                                ),
                              ),
                            ),
                ),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: dark ? const Color(0xFF141E18) : Colors.white,
                    border: Border(top: BorderSide(color: dark ? const Color(0xFF28392F) : const Color(0xFFE1EAE3))),
                  ),
                  child: Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    alignment: WrapAlignment.center,
                    children: [
                      if (!Platform.isMacOS) FilledButton.tonalIcon(
                        onPressed: _busy ? null : () => _addPage(ImageSource.camera),
                        icon: const Icon(Icons.photo_camera_outlined),
                        label: Text(s.takePhoto),
                      ),
                      FilledButton.tonalIcon(
                        onPressed: _busy ? null : () => _addPage(ImageSource.gallery),
                        icon: const Icon(Icons.photo_library_outlined),
                        label: Text(s.pickPhoto),
                      ),
                      FilledButton.icon(
                        onPressed: _busy || _pages.isEmpty ? null : _makePdf,
                        icon: const Icon(Icons.picture_as_pdf_outlined),
                        label: Text(s.makePdf(_pages.length)),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Tên tệp PDF quét, vd. `CanCuoc-20261216-115430.pdf`.
String scanFileName(ScanMode mode, DateTime t) {
  String two(int n) => n.toString().padLeft(2, '0');
  final prefix = switch (mode) {
    ScanMode.document => 'Scan',
    ScanMode.idCard => 'CanCuoc',
    ScanMode.passport => 'HoChieu',
  };
  return '$prefix-${t.year}${two(t.month)}${two(t.day)}-${two(t.hour)}${two(t.minute)}${two(t.second)}.pdf';
}
