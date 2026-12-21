#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -e macos ]]; then
  echo "macos already exists; keeping local Xcode settings"
  exit 0
fi
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
flutter create --no-pub --platforms=macos --org vn.com.greenlight --project-name greenlight_office "$tmp/office"
cd "$tmp/office/macos"
sed -i '' -E 's/^PRODUCT_NAME = .*/PRODUCT_NAME = GreenLight Office/; s/^PRODUCT_BUNDLE_IDENTIFIER = .*/PRODUCT_BUNDLE_IDENTIFIER = vn.com.greenlight.office/' Runner/Configs/AppInfo.xcconfig
sed -i '' -E 's/MACOSX_DEPLOYMENT_TARGET = [^;]+;/MACOSX_DEPLOYMENT_TARGET = 13.0;/g' Runner.xcodeproj/project.pbxproj
# Phiên bản và số build lấy theo pubspec.yaml (Flutter truyền qua FLUTTER_BUILD_NAME / FLUTTER_BUILD_NUMBER)
sed -i '' -E 's|^([[:space:]]*)INFOPLIST_FILE = Runner/Info.plist;|&\
\1MARKETING_VERSION = "$(FLUTTER_BUILD_NAME)";\
\1CURRENT_PROJECT_VERSION = "$(FLUTTER_BUILD_NUMBER)";|' Runner.xcodeproj/project.pbxproj
for f in Runner/*.entitlements; do
  for key in network.client network.server files.user-selected.read-write; do
    /usr/libexec/PlistBuddy -c "Delete :com.apple.security.$key" "$f" 2>/dev/null || true
    /usr/libexec/PlistBuddy -c "Add :com.apple.security.$key bool true" "$f"
  done
done
/usr/libexec/PlistBuddy -c 'Add :NSAppTransportSecurity dict' Runner/Info.plist || true
/usr/libexec/PlistBuddy -c 'Add :NSAppTransportSecurity:NSAllowsLocalNetworking bool true' Runner/Info.plist
# Mac App Store bắt buộc khai danh mục ứng dụng
/usr/libexec/PlistBuddy -c 'Add :LSApplicationCategoryType string public.app-category.productivity' Runner/Info.plist
cd - >/dev/null
icons="$tmp/office/macos/Runner/Assets.xcassets/AppIcon.appiconset"
source_icon="ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-1024x1024@1x.png"
for size in 16 32 64 128 256 512 1024; do
  sips -z "$size" "$size" "$source_icon" --out "$icons/app_icon_$size.png" >/dev/null
done
cp -R "$tmp/office/macos" macos
