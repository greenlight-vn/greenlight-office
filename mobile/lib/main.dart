import 'package:material_ui/material_ui.dart';

import 'package:flutter/foundation.dart' as licenses;
import 'package:flutter/services.dart' show rootBundle;

import 'app_controller.dart';
import 'device/device_profile.dart';
import 'screens/shell_screen.dart';

/// Điểm vào của app GreenLight Office trên Android và iOS.
/// Sơ đồ các phần: xem mobile/README.md.
void main() {
  WidgetsFlutterBinding.ensureInitialized();
  licenses.LicenseRegistry.addLicense(() async* {
    final notices = await rootBundle.loadString('assets/client-licenses.txt');
    yield licenses.LicenseEntryWithLineBreaks(const ['GreenLight Office'], notices);
  });
  runApp(const GreenLightApp());
}

class GreenLightApp extends StatefulWidget {
  const GreenLightApp({super.key});

  @override
  State<GreenLightApp> createState() => _GreenLightAppState();
}

class _GreenLightAppState extends State<GreenLightApp> {
  AppController? _app;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // Nhận biết điện thoại / máy tính bảng một lần, ở lần dựng đầu tiên
    _app ??= AppController(DeviceProfile.detect(View.of(context)))..start();
  }

  static ThemeData _theme(Brightness brightness) {
    const green = Color(0xFF1B8A3A);
    final dark = brightness == Brightness.dark;
    final scheme = ColorScheme.fromSeed(seedColor: green, brightness: brightness);
    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: dark ? const Color(0xFF0F1612) : const Color(0xFFF4F7F5),
      appBarTheme: AppBarTheme(
        scrolledUnderElevation: 0,
        centerTitle: false,
        backgroundColor: dark ? const Color(0xFF141E18) : const Color(0xFFF4F7F5),
        foregroundColor: scheme.onSurface,
        titleTextStyle: TextStyle(
          color: scheme.onSurface,
          fontSize: 19,
          fontWeight: FontWeight.w700,
          letterSpacing: -0.2,
        ),
      ),
      cardTheme: CardThemeData(
        elevation: 0,
        color: dark ? const Color(0xFF18241D) : Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      ),
      snackBarTheme: const SnackBarThemeData(behavior: SnackBarBehavior.floating),
    );
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'GreenLight Office',
      debugShowCheckedModeBanner: false,
      theme: _theme(Brightness.light),
      darkTheme: _theme(Brightness.dark),
      home: ShellScreen(app: _app!),
    );
  }
}
