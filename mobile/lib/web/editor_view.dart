import 'dart:convert';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';
import 'package:webview_flutter_wkwebview/webview_flutter_wkwebview.dart';

import '../app_controller.dart';
import 'shell_script.dart';

/// WebView chạy lõi web (trình xem và trình soạn Word, Excel, PowerPoint, PDF).
///
/// Chỉ tạo một lần và giữ sống suốt phiên chạy (xem `ShellScreen`), nên tài liệu đang mở
/// không mất khi người dùng quay về màn hình chính.
///
/// Hai chiều liên lạc với lõi web:
/// - lõi web -> app: kênh JavaScript [shellChannelName] (`window.glShell.postMessage`);
/// - app -> lõi web: chạy `window.__glShellDispatch(...)`.
class EditorView extends StatefulWidget {
  const EditorView({super.key, required this.app});

  final AppController app;

  @override
  State<EditorView> createState() => _EditorViewState();
}

class _EditorViewState extends State<EditorView> {
  late final WebViewController _web;

  AppController get app => widget.app;

  /// Liên kết thuộc lõi web (ở lại trong WebView) hay trang ngoài (mở bằng trình duyệt)?
  bool _isInternal(Uri url) =>
      url.scheme == 'about' ||
      url.scheme == 'blob' ||
      url.scheme == 'data' ||
      (url.scheme == app.webUrl.scheme && url.host == app.webUrl.host && url.port == app.webUrl.port);

  @override
  void initState() {
    super.initState();
    final PlatformWebViewControllerCreationParams params =
        WebViewPlatform.instance is WebKitWebViewPlatform
            ? WebKitWebViewControllerCreationParams(
                allowsInlineMediaPlayback: true,
                mediaTypesRequiringUserAction: const <PlaybackMediaTypes>{},
              )
            : const PlatformWebViewControllerCreationParams();
    _web = WebViewController.fromPlatformCreationParams(params)
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..enableZoom(false)
      ..addJavaScriptChannel(shellChannelName, onMessageReceived: (m) => app.bridge.handle(m.message))
      ..setNavigationDelegate(NavigationDelegate(
        onPageStarted: (_) => app.bridge.onPageStarted(),
        onNavigationRequest: (request) {
          final url = Uri.tryParse(request.url);
          if (url == null || _isInternal(url)) return NavigationDecision.navigate;
          // Trang ngoài (liên kết trong tài liệu, trang hỗ trợ...) mở bằng trình duyệt của máy
          if (const {'http', 'https', 'mailto', 'tel'}.contains(url.scheme)) {
            launchUrl(url, mode: LaunchMode.externalApplication);
          }
          return NavigationDecision.prevent;
        },
      ));

    final platform = _web.platform;
    if (platform is AndroidWebViewController) {
      AndroidWebViewController.enableDebugging(kDebugMode);
      // Giữ tỷ lệ chữ chuẩn theo trang tài liệu/bảng tính khi máy phóng cỡ chữ hệ thống
      platform.setTextZoom(100);
      // <input type="file"> trong lõi web (vd. chèn ảnh): mở hộp chọn tệp của hệ điều hành
      platform.setOnShowFileSelector((_) async {
        final picked = await FilePicker.pickFile();
        return picked == null ? <String>[] : [picked.uri.toString()];
      });
    } else if (platform is WebKitWebViewController) {
      platform.setInspectable(kDebugMode);
      platform.setAllowsBackForwardNavigationGestures(false);
    }

    app.sendToWeb = (message) => _web.runJavaScript(
          'window.__glShellDispatch && window.__glShellDispatch(${jsonEncode(message)});',
        );
    _web.loadRequest(app.webUrl);
  }

  @override
  void dispose() {
    app.sendToWeb = null;
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final platform = _web.platform;
    if (platform is AndroidWebViewController) {
      // Hybrid Composition giúp bàn phím rời, phím tắt và bút Samsung S Pen hoạt động chuẩn trong WebView
      return WebViewWidget.fromPlatformCreationParams(
        params: AndroidWebViewWidgetCreationParams(
          controller: platform,
          displayWithHybridComposition: true,
        ),
      );
    }
    return WebViewWidget(controller: _web);
  }
}
