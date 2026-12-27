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
# Run the identical WKWebView and HTML with a test-only driver in an ephemeral simulator project.
cp -R ios "$RUNNER_TEMP/qa-host"
python3 - "$RUNNER_TEMP/qa-host/Kotoriwa/AppDelegate.swift" <<'PY'
from pathlib import Path
import sys
target=Path(sys.argv[1])
app=target.read_text()
line='window.makeKeyAndVisible()'
assert app.count(line)==1
for point,stage in [('let window = UIWindow(windowScene: scene)','scene'),('startupNavigation = webView.loadFileURL(page, allowingReadAccessTo: page)','request')]:
    assert app.count(point)==1
    app=app.replace(point,'PhoneDimensions.mark("'+stage+'")\n        '+point)
needle='    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {'
assert app.count(needle)==1
app=app.replace(needle,needle+'\n        PhoneDimensions.mark("navigation-complete")')
marker='            replaceClient(keepRecovery: true)'
assert app.count(marker)==1
app=app.replace(marker,'            PhoneDimensions.mark("late-welcome")\n'+marker)
bind='        view.insertSubview(webView, at: 0)'
assert app.count(bind)==1
app=app.replace(bind,bind+'\n        PhoneDimensions.rebound(to: webView)')
target.write_text(app.replace(line,line+'\n        DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) { PhoneDimensions.begin(window) }')+Path('qa/PhoneDimensions.swift').read_text())
PY
xcodebuild -project "$RUNNER_TEMP/qa-host"/Kotoriwa.xcodeproj -scheme Kotoriwa -configuration Release \
  -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' -derivedDataPath "$RUNNER_TEMP/Instrumented" \
  ARCHS="$(uname -m)" COMPILER_INDEX_STORE_ENABLE=NO CODE_SIGNING_ALLOWED=NO build > "$RUNNER_TEMP/clean-ios.log" 2>&1 || {
  grep -E 'error:|failed' "$RUNNER_TEMP/clean-ios.log" | tail -10
  exit 1
}
cmp ios/Kotoriwa/Resources/client.html "$RUNNER_TEMP/Instrumented/Build/Products/Release-iphonesimulator/Kotoriwa.app/client.html"
echo 'NATIVE screen probe uses byte-identical HTML'
python3 qa/iphone.py

