import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';


import 'package:package_info_plus/package_info_plus.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import 'config/app_config.dart';
import 'device/device_profile.dart';
import 'device/feature_set.dart';
import 'files/autosave_store.dart';
import 'files/document_formats.dart';
import 'files/document_store.dart';
import 'files/incoming_files.dart';
import 'web/local_server.dart';
import 'web/shell_bridge.dart';
import 'web/shell_script.dart';
import 'web/web_bundle.dart';

/// Trạng thái chung của app và nơi nối các phần lại với nhau:
/// thiết bị + bộ tính năng, kho tệp, máy chủ nội bộ, cầu nối với lõi web.
///
/// Màn hình nghe thay đổi qua `ListenableBuilder`. App nhỏ nên không dùng thư viện
/// quản lý trạng thái nào khác.
class AppController extends ChangeNotifier implements ShellHost {
  AppController(this.device) : features = FeatureSet.forProfile(device);

  final DeviceProfile device;
  final FeatureSet features;

  late final DocumentStore documents;
  late final ShellBridge bridge;
  late final LocalServer _server;
  late final String version;

  /// JavaScript máy chủ nội bộ chèn vào index.html (xem `shell_script.dart`).
  late final String shellScript;

  /// Địa chỉ WebView nạp lõi web.
  late final Uri webUrl;

  /// Hàm gửi thông điệp vào WebView; `EditorView` gán khi WebView tạo xong.
  void Function(Map<String, Object?> message)? sendToWeb;

  bool ready = false;
  Object? startError;

  /// `true`: đang hiện màn hình chính Flutter; `false`: đang hiện trình soạn (WebView).
  bool showingHome = true;

  /// Số tài liệu đang mở trong lõi web.
  int openDocs = 0;

  /// Thông báo ngắn cho người dùng (màn hình chính hiện bằng SnackBar rồi xóa).
  String? notice;

  Future<void> start() async {
    try {
      final support = await getApplicationSupportDirectory();
      final info = await PackageInfo.fromPlatform();
      version = info.version;
      documents = DocumentStore(Directory(p.join(support.path, 'documents')));
      await documents.load();
      shellScript = buildShellScript(device: device, features: features, shellVersion: version);

      _server = LocalServer(webRoot: await WebBundle.prepare(), headScript: shellScript);
      await _server.start(AppConfig.localPort);
      webUrl = _server.origin.replace(path: '/');

      bridge = ShellBridge(
        host: this,
        documents: documents,
        autosave: AutosaveStore(Directory(p.join(support.path, 'autosave'))),
        post: (m) => sendToWeb?.call(m),
      );
      ready = true;
      var imports = Future<void>.value();
      await IncomingFiles.listen((name, file) {
        imports = imports.then((_) => openExternalFile(name, file));
      });
    } catch (e) {
      startError = e;
    }
    notifyListeners();
  }

  /* ---------- Việc người dùng làm ở màn hình chính ---------- */

  /// Bấm "Mở tệp".
  Future<void> pickAndOpen() async {
    final picked = await pickFile();
    if (picked != null) await openExternalFile(picked.name, picked.file);
  }

  /// Mở một tệp từ bên ngoài: chép vào kho rồi đưa cho lõi web.
  Future<void> openExternalFile(String name, File file) async {
    if (kindOf(name) == null) {
      _notify('unsupported');
      return;
    }
    try {
      openRecent(await documents.importFile(name, file));
    } catch (e) {
      _notify('open-failed:$e');
    }
  }

  void openRecent(RecentFile doc) {
    bridge.openDocument(doc);
    showEditor();
  }

  Future<void> removeRecent(RecentFile doc) async {
    await documents.remove(doc);
    notifyListeners();
  }

  /// Tạo tài liệu mới trong lõi web. [kind]: `writer`, `sheets` hoặc `slides`.
  void createNew(String kind) {
    if (!features.has(Feature.create)) return;
    bridge.createDocument(kind);
    showEditor();
  }

  /// Đưa một tệp do app tự tạo (vd. PDF vừa quét) vào kho và mở ra xem.
  Future<RecentFile> addGenerated(String name, Uint8List bytes, {bool open = true}) async {
    final doc = await documents.saveBytes(name, bytes);
    notifyListeners();
    if (open) openRecent(doc);
    return doc;
  }

  String? takeNotice() {
    final n = notice;
    notice = null;
    return n;
  }

  void _notify(String code) {
    notice = code;
    notifyListeners();
  }

  /* ---------- ShellHost: việc cầu nối nhờ làm ---------- */

  @override
  Future<({String name, File file})?> pickFile() async {
    final picked = await FilePicker.pickFile();
    final path = picked?.path;
    if (picked == null || path == null) return null;
    return (name: picked.name, file: File(path));
  }

  @override
  Future<bool> saveFile(String name, Uint8List bytes) async {
    final exported = await FilePicker.saveFile(fileName: p.basename(name), bytes: bytes);
    return exported != null;
  }

  @override
  Future<void> shareFile(String name, Uint8List bytes) async {
    // Bảng chia sẻ cần một tệp thật trên đĩa; trên iPad cần sharePositionOrigin hợp lệ để mở popover
    final dir = Directory(p.join((await getTemporaryDirectory()).path, 'share'));
    if (dir.existsSync()) dir.deleteSync(recursive: true);
    dir.createSync(recursive: true);
    final file = File(p.join(dir.path, name))..writeAsBytesSync(bytes);
    final view = PlatformDispatcher.instance.views.first;
    final ratio = view.devicePixelRatio == 0 ? 1.0 : view.devicePixelRatio;
    final size = view.physicalSize / ratio;
    final origin = Rect.fromCenter(center: Offset(size.width / 2, size.height / 2), width: 2, height: 2);
    await SharePlus.instance.share(ShareParams(files: [XFile(file.path)], sharePositionOrigin: origin));
  }

  @override
  String urlFor(File file) => _server.registerFile(file);

  @override
  void showHome(int openDocs) {
    this.openDocs = openDocs;
    showingHome = true;
    // Về màn hình chính: bỏ khóa xoay, màn hình lại xoay theo máy
    if (_landscape != null) {
      _landscape = null;
      SystemChrome.setPreferredOrientations(const []);
    }
    notifyListeners();
  }

  /// `null`: xoay theo máy; `true` / `false`: người dùng đã khóa ngang / dọc bằng nút Xoay.
  bool? _landscape;

  @override
  void toggleOrientation() {
    final view = PlatformDispatcher.instance.views.first;
    final nowLandscape = _landscape ?? view.physicalSize.width > view.physicalSize.height;
    _landscape = !nowLandscape;
    SystemChrome.setPreferredOrientations(
      _landscape!
          ? const [DeviceOrientation.landscapeLeft, DeviceOrientation.landscapeRight]
          : const [DeviceOrientation.portraitUp],
    );
  }

  /// Nút Back của Android khi đang xem tài liệu: lõi web đóng tài liệu (hỏi lưu nếu cần) rồi tự
  /// báo `mobile-view: home`.
  void backFromEditor() => sendToWeb?.call({'type': 'mobile-back'});

  @override
  void showEditor() {
    if (openDocs == 0) openDocs = 1;
    showingHome = false;
    notifyListeners();
  }
}
