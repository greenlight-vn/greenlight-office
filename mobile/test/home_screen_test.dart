import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:greenlight_office/app_controller.dart';
import 'package:greenlight_office/device/device_profile.dart';
import 'package:greenlight_office/files/document_store.dart';
import 'package:greenlight_office/screens/home_screen.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  Future<void> pumpHome(WidgetTester tester, DeviceClass device) async {
    final tmp = Directory.systemTemp.createTempSync('gl_home');
    addTearDown(() => tmp.deleteSync(recursive: true));
    final app = AppController(DeviceProfile(deviceClass: device, os: 'android'))
      ..version = '1.0.0'
      ..documents = DocumentStore(tmp);
    await tester.pumpWidget(MaterialApp(home: HomeScreen(app: app)));
    expect(find.text('v1.0.0'), findsOneWidget);
  }

  testWidgets('điện thoại: có Mở tệp, Quét, QR; không có nút tạo mới; có ghi chú về chỉnh sửa nhanh', (tester) async {
    await pumpHome(tester, DeviceClass.phone);
    expect(find.text('Open file'), findsOneWidget);
    expect(find.text('Scan to PDF'), findsOneWidget);
    expect(find.text('Scan QR'), findsOneWidget);
    expect(find.text('Document'), findsNothing);
    expect(find.text('Spreadsheet'), findsNothing);
    expect(find.text('Presentation'), findsNothing);
    expect(find.textContaining('quick edits'), findsOneWidget);
  });

  testWidgets('máy tính bảng: có thêm nút tạo Văn bản, Bảng tính, Trình chiếu', (tester) async {
    await pumpHome(tester, DeviceClass.tablet);
    expect(find.text('Open file'), findsOneWidget);
    expect(find.text('Document'), findsOneWidget);
    expect(find.text('Spreadsheet'), findsOneWidget);
    expect(find.text('Presentation'), findsOneWidget);
    expect(find.textContaining('quick edits'), findsNothing);
  });
}
