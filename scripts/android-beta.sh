#!/usr/bin/env bash
set -euo pipefail
export JAVA_HOME="$JAVA_HOME_17_X64"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/build-tools/35.0.0:$PATH"
export ANDROID_USER_HOME="$HOME/.android" ANDROID_EMULATOR_HOME="$HOME/.android" ANDROID_AVD_HOME="$HOME/.android/avd"
mkdir -p "$ANDROID_AVD_HOME"
sdkmanager 'platforms;android-35' 'build-tools;35.0.0' >/dev/null
grep -q 'name="kotoriwa-reader"' android/app/src/main/assets/client.html
if grep -Eq 'applePrepare|appleVerify|squareCheckout|kotoriwaStore|app.kotoriwa.ios.membership.month' android/app/src/main/assets/client.html; then exit 1; fi
jarfile="$ANDROID_HOME/platforms/android-35/android.jar"
main=android/app/src/main
mkdir -p classes dex
sed 's/<manifest xmlns:/<manifest package="app.kotoriwa.learner.beta" android:versionName="1.0" android:versionCode="6" xmlns:/;s/<application android:/<uses-sdk android:minSdkVersion="26" android:targetSdkVersion="35"\/><application android:debuggable="false" android:/' "$main/AndroidManifest.xml" > AndroidManifest.xml
aapt2 compile --dir "$main/res" -o resources.zip
aapt2 link -I "$jarfile" --manifest AndroidManifest.xml -A "$main/assets" -o unsigned.apk resources.zip
javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$jarfile:$ANDROID_HOME/build-tools/35.0.0/core-lambda-stubs.jar" -d classes "$main/java/app/kotoriwa/preview/MainActivity.java"
d8 --lib "$jarfile" --min-api 26 --output dex $(find classes -name '*.class')
jar uf unsigned.apk -C dex classes.dex
zipalign -f -p 4 unsigned.apk aligned.apk

export TEMP_PASS=$(openssl rand -hex 24)
key="$RUNNER_TEMP/kotoriwa-beta.p12"
keytool -genkeypair -keystore "$key" -alias beta -storepass:env TEMP_PASS -keyalg RSA -keysize 3072 -dname CN=Kotoriwa-Beta -validity 3650
out=Kotoriwa-Android-1.0-6.apk
apksigner sign --ks "$key" --ks-pass env:TEMP_PASS --out "$out" aligned.apk
unset TEMP_PASS
rm -f "$key"
apksigner verify --verbose "$out"
zipalign -c 4 "$out"
aapt dump badging "$out" > badging.txt
grep "package: name='app.kotoriwa.learner.beta' versionCode='6'" badging.txt
grep 'android.permission.INTERNET' badging.txt
aapt2 dump resources "$out" > packaged-resources.txt
for drawable in mipmap/ic_kotoriwa drawable/kotoriwa_foreground drawable/kotoriwa_mono color/kotoriwa_bg; do
  grep -F "$drawable" packaged-resources.txt >/dev/null
done
echo "Verified adaptive launcher icon and monochrome artwork"
if grep -q 'application-debuggable' badging.txt; then exit 1; fi
unzip -p "$out" assets/client.html | cmp - android/app/src/main/assets/client.html
sha256sum "$out" > "$out.sha256"
