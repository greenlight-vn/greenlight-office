import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../app_controller.dart';
import '../device/feature_set.dart';
import '../files/document_formats.dart';
import '../files/document_store.dart';
import '../l10n/strings.dart';
import '../qr/qr_scan.dart';
import '../scan/scan_screen.dart';
import 'about_screen.dart';

/// Màn hình chính: thẻ chào mừng, thanh công cụ nhanh, tạo tài liệu (máy tính bảng) và tệp gần đây.
/// Nút nào hiện ra là do bộ tính năng của thiết bị quyết định (`app.features`).
class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key, required this.app});

  final AppController app;

  @override
  Widget build(BuildContext context) {
    final s = S.current;
    final f = app.features;
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final dark = theme.brightness == Brightness.dark;
    _showNotice(context, s);
    final recent = app.documents.items;
    final tools = <Widget>[
      _QuickCard(
        icon: Icons.folder_open_rounded,
        label: s.openFile,
        color: const Color(0xFF1B8A3A),
        onTap: app.pickAndOpen,
      ),
      if (f.has(Feature.scan))
        _QuickCard(
          icon: Icons.document_scanner_outlined,
          label: s.scanDocument,
          color: const Color(0xFF0D7C66),
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute<void>(builder: (_) => ScanScreen(app: app)),
          ),
        ),
      if (f.has(Feature.qr))
        _QuickCard(
          icon: Icons.qr_code_scanner_rounded,
          label: s.scanQr,
          color: const Color(0xFF4F46E5),
          onTap: () => scanQrAndAct(context),
        ),
    ];

    return CallbackShortcuts(
      bindings: <ShortcutActivator, VoidCallback>{
        const SingleActivator(LogicalKeyboardKey.keyO, control: true): app.pickAndOpen,
        const SingleActivator(LogicalKeyboardKey.keyO, meta: true): app.pickAndOpen,
        if (f.has(Feature.create)) ...{
          const SingleActivator(LogicalKeyboardKey.keyN, control: true): () => app.createNew('writer'),
          const SingleActivator(LogicalKeyboardKey.keyN, meta: true): () => app.createNew('writer'),
        },
        if (app.openDocs > 0) const SingleActivator(LogicalKeyboardKey.escape): app.showEditor,
      },
      child: Focus(
        autofocus: true,
        child: Scaffold(
      appBar: AppBar(
        titleSpacing: 16,
        title: Row(
          children: [
            Container(
              width: 32,
              height: 32,
              decoration: BoxDecoration(
                gradient: const LinearGradient(colors: [Color(0xFF135D28), Color(0xFF1E8E43)]),
                borderRadius: BorderRadius.circular(10),
              ),
              child: const Icon(Icons.description_rounded, color: Colors.white, size: 18),
            ),
            const SizedBox(width: 10),
            Flexible(child: Text(s.appName, overflow: TextOverflow.ellipsis)),
          ],
        ),
        actions: [
          IconButton(
            tooltip: s.about,
            icon: const Icon(Icons.info_outline_rounded),
            onPressed: () => Navigator.of(context).push(
              MaterialPageRoute<void>(builder: (_) => AboutScreen(app: app)),
            ),
          ),
          const SizedBox(width: 4),
        ],
      ),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            // Trên máy tính bảng nội dung không trải hết bề ngang
            constraints: const BoxConstraints(maxWidth: 880),
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
              children: [
                _HeroBanner(app: app, isTablet: f.has(Feature.create)),
                const SizedBox(height: 16),
                Row(
                  children: [
                    for (var i = 0; i < tools.length; i++) ...[
                      if (i > 0) const SizedBox(width: 10),
                      Expanded(child: tools[i]),
                    ],
                  ],
                ),
                if (f.has(Feature.create)) ...[
                  const SizedBox(height: 22),
                  Text(
                    s.newDocument,
                    style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: _CreateCard(
                          icon: Icons.description_rounded,
                          label: s.word,
                          ext: 'DOCX',
                          color: const Color(0xFF2B579A),
                          onTap: () => app.createNew('writer'),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: _CreateCard(
                          icon: Icons.grid_on_rounded,
                          label: s.excel,
                          ext: 'XLSX',
                          color: const Color(0xFF217346),
                          onTap: () => app.createNew('sheets'),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: _CreateCard(
                          icon: Icons.slideshow_rounded,
                          label: s.slides,
                          ext: 'PPTX',
                          color: const Color(0xFFD24726),
                          onTap: () => app.createNew('slides'),
                        ),
                      ),
                    ],
                  ),
                ] else ...[
                  const SizedBox(height: 14),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                    decoration: BoxDecoration(
                      color: dark ? const Color(0xFF17271E) : const Color(0xFFEAF5ED),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: dark ? const Color(0xFF284333) : const Color(0xFFCCE4D3),
                      ),
                    ),
                    child: Row(
                      children: [
                        Icon(Icons.info_outline_rounded, size: 18, color: scheme.primary),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            s.phoneMode,
                            style: theme.textTheme.bodySmall?.copyWith(height: 1.35),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 24),
                Row(
                  children: [
                    Text(
                      s.recent,
                      style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                    ),
                    if (recent.isNotEmpty) ...[
                      const SizedBox(width: 8),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                        decoration: BoxDecoration(
                          color: scheme.primary.withValues(alpha: 0.12),
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Text(
                          '${recent.length}',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: scheme.primary,
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: 10),
                if (recent.isEmpty)
                  _EmptyRecent(text: s.noRecent)
                else
                  for (final doc in recent) _RecentTile(app: app, doc: doc),
              ],
            ),
          ),
        ),
      ),
    ),
    ),
    );
  }

  void _showNotice(BuildContext context, S s) {
    final code = app.takeNotice();
    if (code == null) return;
    final text = code == 'unsupported'
        ? s.unsupported
        : code.startsWith('open-failed:')
            ? s.openFailed(code.substring('open-failed:'.length))
            : code;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
    });
  }
}

class _HeroBanner extends StatelessWidget {
  const _HeroBanner({required this.app, required this.isTablet});

  final AppController app;
  final bool isTablet;

  @override
  Widget build(BuildContext context) {
    final s = S.current;
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [Color(0xFF125A27), Color(0xFF1E8E43)],
        ),
        borderRadius: BorderRadius.circular(20),
        boxShadow: [
          BoxShadow(
            color: const Color(0xFF1B8A3A).withValues(alpha: 0.22),
            blurRadius: 16,
            offset: const Offset(0, 6),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.18),
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(isTablet ? Icons.tablet_mac_rounded : Icons.smartphone_rounded, size: 14, color: Colors.white),
                    const SizedBox(width: 5),
                    Text(
                      isTablet ? s.tabletFull : s.phoneBasic,
                      style: const TextStyle(color: Colors.white, fontSize: 11.5, fontWeight: FontWeight.w600),
                    ),
                  ],
                ),
              ),
              const Spacer(),
              Text(
                'v${app.version}',
                style: TextStyle(color: Colors.white.withValues(alpha: 0.8), fontSize: 12, fontWeight: FontWeight.w500),
              ),
            ],
          ),
          const SizedBox(height: 12),
          const Text(
            'Word · Excel · PowerPoint · PDF',
            style: TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.w700, letterSpacing: -0.2),
          ),
          if (app.openDocs > 0) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.16),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Row(
                children: [
                  const Icon(Icons.edit_document, color: Colors.white, size: 18),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      s.openDocs(app.openDocs),
                      style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600, fontSize: 13),
                    ),
                  ),
                  FilledButton(
                    style: FilledButton.styleFrom(
                      backgroundColor: Colors.white,
                      foregroundColor: const Color(0xFF135D28),
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                      minimumSize: Size.zero,
                      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    ),
                    onPressed: app.showEditor,
                    child: Text(s.backToDocs, style: const TextStyle(fontWeight: FontWeight.w700)),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// Thẻ công cụ nhanh đầu màn hình.
class _QuickCard extends StatelessWidget {
  const _QuickCard({required this.icon, required this.label, required this.color, required this.onTap});

  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    return Material(
      color: dark ? const Color(0xFF18241D) : Colors.white,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: () {
          HapticFeedback.selectionClick();
          onTap();
        },
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 8),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: dark ? const Color(0xFF28392F) : const Color(0xFFE1EAE3)),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: color.withValues(alpha: dark ? 0.22 : 0.12),
                  borderRadius: BorderRadius.circular(13),
                ),
                child: Icon(icon, size: 24, color: dark ? color.withValues(alpha: 0.95) : color),
              ),
              const SizedBox(height: 8),
              Text(
                label,
                textAlign: TextAlign.center,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600, fontSize: 13, height: 1.2),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Thẻ tạo tài liệu mới trên máy tính bảng.
class _CreateCard extends StatelessWidget {
  const _CreateCard({required this.icon, required this.label, required this.ext, required this.color, required this.onTap});

  final IconData icon;
  final String label;
  final String ext;
  final Color color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    return Material(
      color: dark ? const Color(0xFF18241D) : Colors.white,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: () {
          HapticFeedback.selectionClick();
          onTap();
        },
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: dark ? const Color(0xFF28392F) : const Color(0xFFE1EAE3)),
          ),
          child: Row(
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: color.withValues(alpha: dark ? 0.24 : 0.12),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(icon, color: color, size: 22),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '.$ext',
                      style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: theme.colorScheme.outline),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _EmptyRecent extends StatelessWidget {
  const _EmptyRecent({required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 28),
      decoration: BoxDecoration(
        color: dark ? const Color(0xFF18241D) : Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: dark ? const Color(0xFF28392F) : const Color(0xFFE1EAE3)),
      ),
      child: Column(
        children: [
          Container(
            width: 54,
            height: 54,
            decoration: BoxDecoration(
              color: theme.colorScheme.primary.withValues(alpha: 0.1),
              shape: BoxShape.circle,
            ),
            child: Icon(Icons.folder_open_rounded, size: 28, color: theme.colorScheme.primary),
          ),
          const SizedBox(height: 12),
          Text(
            text,
            textAlign: TextAlign.center,
            style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant, height: 1.4),
          ),
        ],
      ),
    );
  }
}

class _RecentTile extends StatelessWidget {
  const _RecentTile({required this.app, required this.doc});

  final AppController app;
  final RecentFile doc;

  static const _look = <DocumentKind, (IconData, Color, String)>{
    DocumentKind.word: (Icons.description_rounded, Color(0xFF2B579A), 'WORD'),
    DocumentKind.excel: (Icons.grid_on_rounded, Color(0xFF217346), 'EXCEL'),
    DocumentKind.slides: (Icons.slideshow_rounded, Color(0xFFD24726), 'SLIDES'),
    DocumentKind.pdf: (Icons.picture_as_pdf_rounded, Color(0xFFC62828), 'PDF'),
    DocumentKind.image: (Icons.image_rounded, Color(0xFF6A1B9A), 'IMAGE'),
    DocumentKind.archive: (Icons.folder_zip_rounded, Color(0xFFB45309), 'ZIP/RAR'),
  };

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final (icon, color, badge) = _look[kindOf(doc.name)] ?? (Icons.insert_drive_file_rounded, Colors.grey, 'FILE');
    final local = MaterialLocalizations.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Material(
        color: dark ? const Color(0xFF18241D) : Colors.white,
        borderRadius: BorderRadius.circular(14),
        child: InkWell(
          borderRadius: BorderRadius.circular(14),
          onTap: () => app.openRecent(doc),
          child: Container(
            padding: const EdgeInsets.fromLTRB(12, 10, 6, 10),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: dark ? const Color(0xFF28392F) : const Color(0xFFE1EAE3)),
            ),
            child: Row(
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    color: color.withValues(alpha: dark ? 0.22 : 0.11),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(icon, color: color, size: 24),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        doc.name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14.5),
                      ),
                      const SizedBox(height: 3),
                      Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                            decoration: BoxDecoration(
                              color: color.withValues(alpha: dark ? 0.2 : 0.1),
                              borderRadius: BorderRadius.circular(6),
                            ),
                            child: Text(
                              badge,
                              style: TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: color),
                            ),
                          ),
                          const SizedBox(width: 6),
                          Flexible(
                            child: Text(
                              '${local.formatShortDate(doc.openedAt)} · ${formatSize(doc.size)}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                IconButton(
                  tooltip: S.current.removeFromList,
                  icon: Icon(Icons.close_rounded, size: 20, color: theme.colorScheme.outline),
                  onPressed: () => app.removeRecent(doc),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

String formatSize(int bytes) => bytes < 1024
    ? '$bytes B'
    : bytes < 1048576
        ? '${(bytes / 1024).toStringAsFixed(0)} KB'
        : '${(bytes / 1048576).toStringAsFixed(1)} MB';
