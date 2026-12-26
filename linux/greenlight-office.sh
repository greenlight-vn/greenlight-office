#!/bin/sh
# Lệnh mở GreenLight Office trên Linux.
#   GL_WAYLAND=1       chạy thẳng trên Wayland (mặc định đi qua XWayland để kéo thẻ giữa các cửa sổ và bộ gõ tiếng Việt hoạt động ổn định)
#   GL_NO_SANDBOX=1    bản AppImage: chạy khi hệ thống không cho dựng vùng cách ly (kém an toàn hơn)
here=$(dirname "$(readlink -f "$0")")

# Phông đi kèm app dùng được trong giao diện mà không phải cài vào máy
[ -n "$FONTCONFIG_FILE" ] || export FONTCONFIG_FILE="$here/fonts.conf"

if { [ -n "$GL_WAYLAND" ] || [ -z "$DISPLAY" ]; } && [ -n "$WAYLAND_DISPLAY" ]; then
  set -- --ozone-platform=wayland --enable-wayland-ime "$@"
else
  set -- --ozone-platform=x11 "$@"
fi

# Trang hiển thị tài liệu chạy trong vùng cách ly của Chromium. Bản .deb / .rpm có tệp chrome-sandbox lo việc đó; AppImage thì cần
# hệ thống cho phép "user namespaces" (Ubuntu từ 24.04 chặn).
if [ -n "$APPIMAGE" ] && ! unshare -Ur true 2>/dev/null; then
  if [ -n "$GL_NO_SANDBOX" ]; then
    set -- --no-sandbox "$@"
  else
    msg="Hệ thống này không cho AppImage dựng vùng cách ly bảo vệ khi mở tài liệu. Hãy cài gói .deb hoặc .rpm của GreenLight Office.

This system does not let an AppImage create the sandbox that protects you when opening documents. Please install the .deb or .rpm package of GreenLight Office instead.

https://office.greenlight.com.vn/#download"
    echo "$msg" >&2
    if command -v zenity >/dev/null; then zenity --error --title="GreenLight Office" --no-markup --width=460 --text="$msg" 2>/dev/null
    elif command -v kdialog >/dev/null; then kdialog --title "GreenLight Office" --error "$msg" 2>/dev/null; fi
    exit 1
  fi
fi

exec "$here/greenlight-office-bin" "$@"
