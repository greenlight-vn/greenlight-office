import 'package:flutter/services.dart';
import 'package:flutter_zxing/scanner.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../l10n/strings.dart';

/// Liên kết web trong nội dung mã vừa quét, hoặc `null` nếu mã không phải liên kết.
/// Chỉ nhận http/https; mã chỉ ghi tên miền (vd. `greenlight.com.vn/abc`) được thêm https.
Uri? linkOf(String text) {
  final t = text.trim();
  if (t.isEmpty || t.contains(RegExp(r'\s'))) return null;
  final uri = Uri.tryParse(t);
  if (uri != null && (uri.scheme == 'http' || uri.scheme == 'https') && uri.host.isNotEmpty) return uri;
  if (RegExp(r'^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$', caseSensitive: false).hasMatch(t)) {
    return Uri.tryParse('https://$t');
  }
  return null;
}

/// Mở camera quét mã QR / mã vạch (thư viện zxing-cpp, giải mã ngay trên máy), rồi hiện
/// kết quả: mã là liên kết thì có nút mở bằng trình duyệt mặc định (Chrome, Safari...).
///
/// App luôn hiện địa chỉ để người dùng xem trước khi mở, tránh mã QR dẫn tới trang giả mạo.
Future<void> scanQrAndAct(BuildContext context) async {
  final s = S.current;
  final barcode = await scanBarcode(context, hint: s.qrHint);
  if (barcode == null || !barcode.isValid || !context.mounted) return;
  final text = barcode.text;
  final link = linkOf(text);
  await showModalBottomSheet<void>(
    context: context,
    showDragHandle: true,
    builder: (context) => SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(link != null ? s.qrLink : s.qrContent, style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 8),
            ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 200),
              child: SingleChildScrollView(child: SelectableText(text)),
            ),
            const SizedBox(height: 16),
            if (link != null)
              FilledButton.icon(
                icon: const Icon(Icons.open_in_browser),
                label: Text(s.openInBrowser),
                onPressed: () async {
                  Navigator.pop(context);
                  await launchUrl(link, mode: LaunchMode.externalApplication);
                },
              ),
            const SizedBox(height: 8),
            OutlinedButton.icon(
              icon: const Icon(Icons.copy),
              label: Text(s.copy),
              onPressed: () async {
                await Clipboard.setData(ClipboardData(text: text));
                if (context.mounted) Navigator.pop(context);
              },
            ),
          ],
        ),
      ),
    ),
  );
}
