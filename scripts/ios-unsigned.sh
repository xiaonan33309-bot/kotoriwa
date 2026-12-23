#!/usr/bin/env bash
set -euo pipefail
# Prefer an installed stable iOS 26 or later SDK.
export DEVELOPER_DIR="$(python3 - <<'PY'
import glob, os, re
versions = []
for path in glob.glob('/Applications/Xcode_*.app'):
    found = re.fullmatch(r'Xcode_([0-9]+(?:[.][0-9]+)*)[.]app', os.path.basename(path))
    if found:
        versions.append((tuple(map(int, found[1].split('.'))), path))
print((max(versions)[1] if versions else '/Applications/Xcode.app') + '/Contents/Developer')
PY
)"
xcodebuild -version
xcrun --sdk iphoneos --show-sdk-version
xcodebuild -project ios/Kotoriwa.xcodeproj -scheme Kotoriwa -configuration Release \
  -destination 'generic/platform=iOS' -derivedDataPath "$RUNNER_TEMP/Kotoriwa" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build
product="$RUNNER_TEMP/Kotoriwa/Build/Products/Release-iphoneos/Kotoriwa.app"
test -x "$product/Kotoriwa"
cmp ios/Kotoriwa/Resources/client.html "$product/client.html"
plutil -lint "$product/Info.plist"
test "$(plutil -extract CFBundleIdentifier raw "$product/Info.plist")" = 'app.kotoriwa.ios'
test "$(plutil -extract CFBundleShortVersionString raw "$product/Info.plist")" = '1.0'
test "$(plutil -extract CFBundleVersion raw "$product/Info.plist")" = '6'
test -s "$product/Assets.car"
test ! -e "$product/embedded.mobileprovision"
test ! -e "$product/_CodeSignature"
if find "$product" -type f | grep -E '\.(p12|p8|pem|key|jks)$'; then exit 1; fi
if otool -L "$product/Kotoriwa" | grep StoreKit; then exit 1; fi
echo 'Device build 1.0 (6) verified without a signing profile or StoreKit'
for language in en ja zh-Hans zh-Hant ko vi bn th es de; do
  plutil -lint "$product/$language.lproj/InfoPlist.strings"
done
grep -q 'name="kotoriwa-cloud"' "$product/client.html"
ditto -c -k --norsrc --keepParent "$product" Kotoriwa-iOS-1.0-6-unsigned.zip
unzip -tq Kotoriwa-iOS-1.0-6-unsigned.zip
