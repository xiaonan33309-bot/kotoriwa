#!/usr/bin/env bash
set -euo pipefail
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
xcrun --sdk iphonesimulator --show-sdk-version
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
xcodebuild -project ios/Kotoriwa.xcodeproj -scheme Kotoriwa -configuration Release \
  -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' -derivedDataPath "$RUNNER_TEMP/Clean" \
  ARCHS="$(uname -m)" CURRENT_PROJECT_VERSION=5 COMPILER_INDEX_STORE_ENABLE=NO CODE_SIGNING_ALLOWED=NO build > "$RUNNER_TEMP/clean-ios.log" 2>&1 || {
  grep -E 'error:|failed' "$RUNNER_TEMP/clean-ios.log" | tail -10
  exit 1
}
cmp ios/Kotoriwa/Resources/client.html "$RUNNER_TEMP/Clean/Build/Products/Release-iphonesimulator/Kotoriwa.app/client.html"
echo 'NATIVE Clean build resources match'
cp -R ios "$RUNNER_TEMP/qa-size-ios"
cp qa/ScreenTests.swift qa/screen.rb "$RUNNER_TEMP/qa-size-ios/"
if ! ruby -rxcodeproj -e 'puts Xcodeproj::VERSION' ;then
  gem install --user-install --no-document xcodeproj -v 1.27.0 || true
fi
if (cd "$RUNNER_TEMP/qa-size-ios" && ruby screen.rb);then
  touch "$RUNNER_TEMP/qa-size-ios/ready"
fi
python3 qa/iphone.py
