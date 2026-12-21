#!/usr/bin/env bash
# Local offline build for the original Hello Brawl Studio. No Gradle or network required.
set -euo pipefail
umask 077
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
: "${SDK:?Set ANDROID_SDK_ROOT to an Android SDK with platforms;android-35 and build-tools;35.0.0 installed}"
BT="$SDK/build-tools/35.0.0"; ANDROID_JAR="$SDK/platforms/android-35/android.jar"
for tool in aapt2 d8 zipalign apksigner; do [[ -x "$BT/$tool" ]] || { echo "Missing $BT/$tool" >&2; exit 1; }; done
[[ -f "$ANDROID_JAR" ]] || { echo "Missing $ANDROID_JAR" >&2; exit 1; }
STAGE="$(mktemp -d)"; trap 'rm -rf -- "$STAGE"' EXIT
mkdir -p "$STAGE"/{classes,dex,assets} "$ROOT/dist"
for file in index.html styles.css render.js controls.js app.js; do
  [[ -s "$ROOT/assets/$file" ]] || { echo "Missing asset: $file" >&2; exit 1; }
  cp "$ROOT/assets/$file" "$STAGE/assets/$file"
done
mapfile -d '' sources < <(find "$ROOT/android/src" -name '*.java' -type f -print0 | sort -z)
(("${#sources[@]}" > 0)) || { echo "No Java source" >&2; exit 1; }
if command -v javac >/dev/null; then JC=(javac); else JC=(java -m jdk.compiler/com.sun.tools.javac.Main); fi
"${JC[@]}" -encoding UTF-8 -Xlint:-options -source 8 -target 8 -bootclasspath "$BT/core-lambda-stubs.jar:$ANDROID_JAR" -d "$STAGE/classes" "${sources[@]}"
mapfile -d '' classes < <(find "$STAGE/classes" -type f -name '*.class' -print0 | sort -z)
"$BT/d8" --release --min-api 23 --lib "$ANDROID_JAR" --output "$STAGE/dex" "${classes[@]}"
"$BT/aapt2" link --manifest "$ROOT/android/AndroidManifest.xml" -I "$ANDROID_JAR" -A "$STAGE/assets" -o "$STAGE/base.apk"
(cd "$STAGE/dex" && zip -q -X -0 "$STAGE/base.apk" classes*.dex)
"$BT/zipalign" -f -P 16 4 "$STAGE/base.apk" "$STAGE/aligned.apk"
# Supply a persistent key and password for repeatable updates; absent this we sign
# with a freshly generated disposable test identity, never stored with the source.
if [[ -n "${HB_KEYSTORE:-}" ]]; then
  : "${HB_STOREPASS:?Set HB_STOREPASS for the selected keystore}"
  KS="$HB_KEYSTORE"; ALIAS="${HB_KEY_ALIAS:-hello-brawl}"
else
  KS="$STAGE/disposable.p12"; ALIAS=hello-brawl
  export HB_STOREPASS; HB_STOREPASS="$(python3 -c 'import secrets; print(secrets.token_hex(24))')"
  keytool -genkeypair -storetype PKCS12 -keystore "$KS" -storepass:env HB_STOREPASS -keypass:env HB_STOREPASS -alias "$ALIAS" -keyalg RSA -keysize 3072 -validity 3650 -dname "CN=Hello Brawl Studio Test Build" -noprompt >/dev/null
fi
OUT="$ROOT/dist/hello-brawl-studio-1.0.0.apk"
"$BT/apksigner" sign --ks "$KS" --ks-key-alias "$ALIAS" --ks-pass env:HB_STOREPASS --key-pass env:HB_STOREPASS --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true --v4-signing-enabled false --out "$STAGE/signed.apk" "$STAGE/aligned.apk"
"$BT/apksigner" verify --verbose --print-certs "$STAGE/signed.apk"
"$BT/zipalign" -c -P 16 4 "$STAGE/signed.apk"
"$BT/aapt2" dump badging "$STAGE/signed.apk" > "$STAGE/badging.txt"
grep -E "^package: name='io\.hellobrawl\.studio'" "$STAGE/badging.txt"
grep -E "^launchable-activity: name='io\.hellobrawl\.studio\.MainActivity'" "$STAGE/badging.txt"
if grep -Eq "^uses-permission" "$STAGE/badging.txt"; then echo "Unexpected APK permissions" >&2; exit 1; fi
install -m 0644 "$STAGE/signed.apk" "$OUT"
(cd "$ROOT/dist" && sha256sum "$(basename "$OUT")" > SHA256SUMS)
cat "$ROOT/dist/SHA256SUMS"
