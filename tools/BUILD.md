# Build the Android package

This project builds from the native wrapper and the five local files under `assets/`. It does not retrieve or modify other Android apps. Use Linux, Bash, Info-ZIP's `zip`, Python 3, a JDK (tested with OpenJDK 21), and an Android SDK with **platform android-35** and **build-tools 35.0.0**. If the SDK is not installed, install those packages using your Android SDK Manager first.

```sh
export ANDROID_SDK_ROOT=/path/to/your/android-sdk
bash tools/build-apk.sh
```

Outputs: `dist/hello-brawl-studio-1.0.0.apk` and `dist/SHA256SUMS`. The script compiles Java against the Android platform, converts the compiled code using D8, packages the local assets and manifest with aapt2, aligns the package and signs it. It verifies the signature, application ID, launcher, absence of requested permissions and ZIP alignment.

**Signing and updates:** By default each local build creates a new temporary test key and deletes it afterward. Therefore APKs made this way cannot overwrite one another on a device if their signatures differ: uninstall the earlier test build first (which clears saved settings). To keep the same signing identity for future releases, use a private keystore and set `HB_KEYSTORE`, `HB_KEY_ALIAS`, and `HB_STOREPASS` before running the script. The key password must match the store password. Never commit these credentials or the keystore. Identical source is rebuildable; separately signed APK files are not expected to be byte-identical.

The app targets Android 15/API 35, minSdk 23 (Android 6.0), and relies on the installed Android System WebView. APK metadata/signature verification is not a physical device test.
