#!/usr/bin/env bash
set -euo pipefail
mkdir -p evidence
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
sed 's/<manifest xmlns:/<manifest package="app.kotoriwa.learner.beta" android:versionName="1.0" android:versionCode="5" xmlns:/;s/<application android:/<uses-sdk android:minSdkVersion="26" android:targetSdkVersion="35"\/><application android:debuggable="false" android:/' "$main/AndroidManifest.connected.xml" > AndroidManifest.xml
aapt2 compile --dir "$main/res" -o resources.zip
aapt2 link -I "$jarfile" --manifest AndroidManifest.xml -A "$main/assets" -o unsigned.apk resources.zip
javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$jarfile:$ANDROID_HOME/build-tools/35.0.0/core-lambda-stubs.jar" -d classes "$main/java/app/kotoriwa/preview/MainActivity.java"
d8 --lib "$jarfile" --min-api 26 --output dex $(find classes -name '*.class')
jar uf unsigned.apk -C dex classes.dex
zipalign -f -p 4 unsigned.apk aligned.apk

export TEMP_PASS=$(openssl rand -hex 24)
key="$RUNNER_TEMP/kt4.p12"
keytool -genkeypair -keystore "$key" -alias beta -storepass:env TEMP_PASS -keyalg RSA -keysize 3072 -dname CN=Kotoriwa-Beta -validity 3650
out=learner-check.apk
apksigner sign --ks "$key" --ks-pass env:TEMP_PASS --out "$out" aligned.apk
unset TEMP_PASS
rm -f "$key"
apksigner verify --verbose "$out"
zipalign -c 4 "$out"
aapt dump badging "$out" > badging.txt
grep "package: name='app.kotoriwa.learner.beta' versionCode='5'" badging.txt
grep 'android.permission.INTERNET' badging.txt
if grep -q 'application-debuggable' badging.txt; then exit 1; fi
unzip -p "$out" assets/client.html | cmp - android/app/src/main/assets/client.html
cp "$out" "$RUNNER_TEMP/$out"
img='system-images;android-35;google_apis;x86_64'
sudo chmod 660 /dev/kvm
sudo chown root:"$(id -gn)" /dev/kvm
sdkmanager "emulator" "platform-tools" "build-tools;35.0.0" "$img" >/dev/null
apksigner verify --verbose "$RUNNER_TEMP/$out"
aapt dump badging "$RUNNER_TEMP/$out" | grep "^package:"
unzip -p "$RUNNER_TEMP/$out" assets/client.html > "$RUNNER_TEMP/client.html"
grep -q 'name="kotoriwa-reader"' "$RUNNER_TEMP/client.html"
if grep -Eq 'applePrepare|appleVerify|squareCheckout|kotoriwaStore|app.kotoriwa.ios.membership.month' "$RUNNER_TEMP/client.html"; then exit 1; fi
echo "MEASURE ephemeral APK signature and learner bundle verified"
echo no | avdmanager create avd -n learner5 -k "$img" -p "$ANDROID_AVD_HOME/learner5.avd" -d pixel_6 -f >/dev/null
test -f "$ANDROID_AVD_HOME/learner5.avd/config.ini"
printf 'avd.ini.encoding=UTF-8\npath=%s\ntarget=android-35\n' "$ANDROID_AVD_HOME/learner5.avd" > "$ANDROID_AVD_HOME/learner5.ini"
emulator -list-avds
adb start-server
emulator -avd learner5 -accel on -gpu swiftshader_indirect -no-window -no-audio -no-boot-anim -no-snapshot -camera-back none -camera-front none -cores 2 -memory 3072 > "$RUNNER_TEMP/emulator.log" 2>&1 &
emu=$!
trap 'adb emu kill >/dev/null 2>&1 || true' EXIT
for i in {1..150};do
  if ! kill -0 "$emu" 2>/dev/null;then grep -Ei 'ERROR|FATAL|PANIC' "$RUNNER_TEMP/emulator.log" | tail -5; exit 1;fi
  if [[ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" == "1" ]];then break;fi
  sleep 2
done
[[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == "1" ]]
adb shell input keyevent 82
adb shell svc wifi disable
adb shell svc data disable
adb shell cmd connectivity airplane-mode enable
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
# Let the launcher and input method finish initialization before any display override.
sleep 22
adb shell settings put secure show_ime_with_hard_keyboard 1
adb install "$RUNNER_TEMP/$out"
adb shell am start -W -n app.kotoriwa.learner.beta/app.kotoriwa.preview.MainActivity
sleep 7
pkg=app.kotoriwa.learner.beta
main="$pkg/app.kotoriwa.preview.MainActivity"
adb shell settings put secure show_ime_with_hard_keyboard 1
adb shell settings put system accelerometer_rotation 0
python3 qa/phone.py

