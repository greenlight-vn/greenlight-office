import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';

import '../l10n/strings.dart';
import 'image_ops.dart';

/// Bước cắt ảnh: người dùng kéo 4 góc cho khớp mép giấy tờ, chọn bộ lọc màu rồi bấm Xong.
/// Trả về (qua `Navigator.pop`) ảnh JPEG đã cắt, nắn thẳng và lọc màu.
///
/// Chưa có tự dò mép giấy: người dùng tự kéo góc (xem mobile/README.md, "Việc còn mở").
class CropScreen extends StatefulWidget {
  const CropScreen({super.key, required this.jpeg});

  /// Ảnh đã qua [prepareImage].
  final Uint8List jpeg;

  @override
  State<CropScreen> createState() => _CropScreenState();
}

class _CropScreenState extends State<CropScreen> {
  /// 4 góc theo tỉ lệ 0..1: trên-trái, trên-phải, dưới-phải, dưới-trái.
  final List<Offset> _corners = const [
    Offset(0.06, 0.06),
    Offset(0.94, 0.06),
    Offset(0.94, 0.94),
    Offset(0.06, 0.94),
  ].toList();

  ScanFilter _filter = ScanFilter.original;
  ui.Image? _image;
  bool _busy = false;

  /// Vùng chạm quanh mỗi góc (dp).
  static const _handle = 44.0;

  @override
  void initState() {
    super.initState();
    decodeImageFromList(widget.jpeg).then((image) {
      if (mounted) setState(() => _image = image);
    });
  }

  Future<void> _done() async {
    setState(() => _busy = true);
    try {
      final out = await rectifyImage(widget.jpeg, [for (final c in _corners) (c.dx, c.dy)], _filter);
      if (mounted) Navigator.of(context).pop(out);
    } catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = S.current;
    final image = _image;
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        title: Text(s.cropTitle),
        actions: [
          TextButton(onPressed: _busy || image == null ? null : _done, child: Text(s.done)),
        ],
      ),
      body: image == null || _busy
          ? const Center(child: CircularProgressIndicator())
          : Column(
              children: [
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.all(_handle / 2),
                    child: Center(
                      child: AspectRatio(
                        aspectRatio: image.width / image.height,
                        child: LayoutBuilder(builder: (context, box) => _cropArea(box.biggest)),
                      ),
                    ),
                  ),
                ),
                Container(
                  color: Theme.of(context).colorScheme.surface,
                  padding: const EdgeInsets.all(12),
                  child: SafeArea(
                    top: false,
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(s.cropHint, style: Theme.of(context).textTheme.bodySmall),
                        const SizedBox(height: 8),
                        SegmentedButton<ScanFilter>(
                          segments: [
                            ButtonSegment(value: ScanFilter.original, label: Text(s.filterOriginal)),
                            ButtonSegment(value: ScanFilter.gray, label: Text(s.filterGray)),
                            ButtonSegment(value: ScanFilter.blackWhite, label: Text(s.filterBw)),
                          ],
                          selected: {_filter},
                          onSelectionChanged: (v) => setState(() => _filter = v.first),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
    );
  }

  /// Ảnh, khung 4 góc vẽ đè lên và 4 nút kéo.
  Widget _cropArea(Size size) {
    return Stack(
      clipBehavior: Clip.none,
      children: [
        Positioned.fill(child: RawImage(image: _image, fit: BoxFit.fill)),
        Positioned.fill(child: CustomPaint(painter: _QuadPainter(_corners))),
        for (var i = 0; i < 4; i++)
          Positioned(
            left: _corners[i].dx * size.width - _handle / 2,
            top: _corners[i].dy * size.height - _handle / 2,
            width: _handle,
            height: _handle,
            child: GestureDetector(
              onPanUpdate: (d) => setState(() {
                _corners[i] = Offset(
                  (_corners[i].dx + d.delta.dx / size.width).clamp(0.0, 1.0),
                  (_corners[i].dy + d.delta.dy / size.height).clamp(0.0, 1.0),
                );
              }),
              child: Center(
                child: Container(
                  width: 22,
                  height: 22,
                  decoration: BoxDecoration(
                    color: Colors.white,
                    shape: BoxShape.circle,
                    border: Border.all(color: const Color(0xFF1B8A3A), width: 3),
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}

class _QuadPainter extends CustomPainter {
  _QuadPainter(this.corners);

  final List<Offset> corners;

  @override
  void paint(Canvas canvas, Size size) {
    final path = Path()
      ..addPolygon([for (final c in corners) Offset(c.dx * size.width, c.dy * size.height)], true);
    canvas.drawPath(
      path,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.5
        ..color = const Color(0xFF39D353),
    );
  }

  @override
  bool shouldRepaint(_QuadPainter old) => true;
}
