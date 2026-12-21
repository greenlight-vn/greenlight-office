import 'dart:async';
import 'dart:convert';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:webview_flutter/webview_flutter.dart';
import '../l10n/strings.dart';

class ScanTextScreen extends StatefulWidget {
  const ScanTextScreen(this.origin, this.page, {super.key});
  final Uri origin;
  final Uint8List page;
  @override
  State<ScanTextScreen> createState() => _ScanTextState();
}

class _ScanTextState extends State<ScanTextScreen> {
  final _text = TextEditingController();
  late final WebViewController _web;
  late final Timer _timer;
  bool _waiting = true;
  bool _sent = false;
  void _finish(String value) {
    if (!mounted || !_waiting) return;
    _timer.cancel();
    _text.text = value;
    setState(() => _waiting = false);
  }

  @override
  void initState() {
    super.initState();
    _timer = Timer(const Duration(seconds: 90), () => _finish(''));
    _web = WebViewController();
    _start().catchError((Object _) => _finish(''));
  }

  Future<void> _start() async {
    final url = widget.origin.resolve('/ocr/scan.html');
    await _web.setJavaScriptMode(JavaScriptMode.unrestricted);
    await _web.addJavaScriptChannel('ScanText', onMessageReceived: (msg) {
      final data = jsonDecode(msg.message) as Map;
      _finish((data['text'] as String? ?? '').trim());
    });
    await _web.setNavigationDelegate(NavigationDelegate(
      onNavigationRequest: (r) => r.url == url.toString() ? NavigationDecision.navigate : NavigationDecision.prevent,
      onPageFinished: (loaded) async {
        if (!mounted || _sent || loaded != url.toString()) return;
        _sent = true;
        try {
          await _web.runJavaScript('void readScan("${base64Encode(widget.page)}")');
        } catch (_) { _finish(''); }
      },
    ));
    if (mounted) await _web.loadRequest(url);
  }

  @override
  void dispose() {
    _timer.cancel();
    _text.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final vi = S.current.vi;
    return Scaffold(
      appBar: AppBar(title: Text(vi ? 'Nhận dạng tiếng Việt' : 'Vietnamese OCR'), actions: [
        if (!_waiting && _text.text.isNotEmpty)
          IconButton(icon: const Icon(Icons.copy), tooltip: vi ? 'Sao chép' : 'Copy', onPressed: () {
            Clipboard.setData(ClipboardData(text: _text.text));
            ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(vi ? 'Đã sao chép' : 'Copied')));
          }),
      ]),
      body: SafeArea(child: Padding(padding: const EdgeInsets.all(16), child: _waiting
        ? Stack(children: [
            SizedBox(width: 2, height: 2, child: WebViewWidget(controller: _web)),
            const Center(child: CircularProgressIndicator()),
          ])
        : _text.text.isEmpty ? Text(vi ? 'Chưa đọc được chữ. Thử lại với ảnh rõ hơn.' : 'Unable to read text. Try a clearer image.')
        : TextField(controller: _text, maxLines: null, expands: true, textAlignVertical: TextAlignVertical.top))),
    );
  }
}
