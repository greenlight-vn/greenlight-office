import 'package:material_ui/material_ui.dart';

import '../app_controller.dart';
import '../l10n/strings.dart';
import '../web/editor_view.dart';
import 'home_screen.dart';

/// Khung ngoài cùng: màn hình chính Flutter nằm TRÊN trình soạn (WebView).
///
/// WebView được tạo ngay khi app sẵn sàng và không bao giờ bị hủy; màn hình chính chỉ
/// che nó đi. Nhờ vậy lõi web nạp sẵn ở nền và mở tệp gần như tức thì.
class ShellScreen extends StatelessWidget {
  const ShellScreen({super.key, required this.app});

  final AppController app;

  @override
  Widget build(BuildContext context) {
    final s = S.current;
    final theme = Theme.of(context);
    return ListenableBuilder(
      listenable: app,
      builder: (context, _) {
        if (app.startError != null) {
          return Scaffold(
            body: Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.error_outline_rounded, size: 42, color: theme.colorScheme.error),
                    const SizedBox(height: 12),
                    Text(s.startFailed('${app.startError}'), textAlign: TextAlign.center),
                  ],
                ),
              ),
            ),
          );
        }
        if (!app.ready) {
          return Scaffold(
            body: Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 64,
                    height: 64,
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(colors: [Color(0xFF135D28), Color(0xFF1E8E43)]),
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: const Icon(Icons.description_rounded, color: Colors.white, size: 34),
                  ),
                  const SizedBox(height: 16),
                  Text(s.appName, style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
                  const SizedBox(height: 14),
                  const SizedBox(width: 24, height: 24, child: CircularProgressIndicator(strokeWidth: 2.6)),
                  const SizedBox(height: 10),
                  Text(s.preparing, style: theme.textTheme.bodySmall),
                ],
              ),
            ),
          );
        }
        return PopScope(
          // Nút Back khi đang xem tài liệu: đóng tài liệu (lõi web hỏi lưu nếu có thay đổi) rồi về màn hình chính
          canPop: app.showingHome,
          onPopInvokedWithResult: (didPop, _) {
            if (!didPop) app.backFromEditor();
          },
          child: Stack(
            children: [
              Scaffold(
                // Lõi web tự co giãn theo bàn phím qua chiều cao WebView
                resizeToAvoidBottomInset: true,
                body: SafeArea(child: EditorView(app: app)),
              ),
              Offstage(offstage: !app.showingHome, child: HomeScreen(app: app)),
            ],
          ),
        );
      },
    );
  }
}
