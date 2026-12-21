"""Sinh biểu tượng app cho Android và iOS từ logo GreenLight.

Chạy lại khi đổi logo:  python3 mobile/tool/make_icons.py [đường-dẫn-logo.png]
Mặc định dùng app/public/logo-mark.png (256 px). Trước khi đưa lên chợ ứng dụng nên dùng
logo vuông từ 1024 px trở lên để biểu tượng không bị mờ. Cần thư viện Pillow.
"""
import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / "app" / "public" / "logo-mark.png"


def icon(size: int) -> Image.Image:
    """Logo đặt giữa nền trắng, chiếm 72% bề ngang (iOS không cho biểu tượng trong suốt)."""
    logo = Image.open(SRC).convert("RGBA")
    inner = round(size * 0.72)
    logo = logo.resize((inner, inner), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (255, 255, 255, 255))
    canvas.alpha_composite(logo, ((size - inner) // 2, (size - inner) // 2))
    return canvas.convert("RGB")


android = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
for name, size in android.items():
    icon(size).save(ROOT / "android/app/src/main/res" / f"mipmap-{name}" / "ic_launcher.png")

ios = ROOT / "ios/Runner/Assets.xcassets/AppIcon.appiconset"
for image in json.loads((ios / "Contents.json").read_text())["images"]:
    points = float(image["size"].split("x")[0])
    scale = int(image["scale"].rstrip("x"))
    icon(round(points * scale)).save(ios / image["filename"])

print("Đã sinh biểu tượng từ", SRC)
