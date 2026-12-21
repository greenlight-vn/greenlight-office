import 'package:flutter_test/flutter_test.dart';
import 'package:greenlight_office/device/device_profile.dart';
import 'package:greenlight_office/device/feature_set.dart';

void main() {
  test('Mac keeps editing tools without mobile camera actions', () {
    const mac = DeviceProfile(deviceClass: DeviceClass.tablet, os: 'macos');
    final features = FeatureSet.forProfile(mac);
    expect(features.names, containsAll(['edit', 'create', 'pdfEdit', 'share']));
    expect(features.has(Feature.scan), isTrue);
    const iphone = DeviceProfile(deviceClass: DeviceClass.phone, os: 'ios');
    expect(FeatureSet.forProfile(iphone).has(Feature.pdfEdit), isTrue);
    expect(features.has(Feature.qr), isFalse);
    const ipad = DeviceProfile(deviceClass: DeviceClass.tablet, os: 'ios');
    expect(FeatureSet.forProfile(ipad).has(Feature.scan), isTrue);
  });

  test('cạnh ngắn dưới 600 dp là điện thoại, từ 600 dp là máy tính bảng', () {
    expect(DeviceProfile.classify(360), DeviceClass.phone); // điện thoại phổ biến
    expect(DeviceProfile.classify(430), DeviceClass.phone); // iPhone Pro Max
    expect(DeviceProfile.classify(599.9), DeviceClass.phone);
    expect(DeviceProfile.classify(600), DeviceClass.tablet); // máy tính bảng 7 inch
    expect(DeviceProfile.classify(744), DeviceClass.tablet); // iPad mini
    expect(DeviceProfile.classify(1024), DeviceClass.tablet); // iPad Pro
  });

  test('điện thoại: xem, chia sẻ, quét và chỉnh sửa gọn; không tạo mới, không AI', () {
    final f = FeatureSet.forDevice(DeviceClass.phone);
    expect(f.has(Feature.view), isTrue);
    expect(f.has(Feature.share), isTrue);
    expect(f.has(Feature.scan), isTrue);
    expect(f.has(Feature.qr), isTrue);
    expect(f.has(Feature.edit), isTrue);
    expect(f.has(Feature.create), isFalse);
    expect(f.has(Feature.pdfEdit), isFalse);
    expect(f.has(Feature.ai), isFalse);
  });

  test('máy tính bảng có đủ mọi tính năng', () {
    final f = FeatureSet.forDevice(DeviceClass.tablet);
    for (final feature in Feature.values) {
      expect(f.has(feature), isTrue, reason: feature.name);
    }
  });
}
