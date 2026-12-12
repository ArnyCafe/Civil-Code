#!/bin/bash
# 打包 Android APK：dist/六法全書_Android.apk
# 需要：JDK 17+、Android SDK（platforms;android-35、build-tools;35.0.0）
#   ANDROID_SDK=/path/to/sdk  KEYSTORE=/path/to/sixlaws.keystore  KS_PASS=…  bash tools/build_android.sh
# 簽章金鑰請自行妥善保存：日後更新必須用同一把金鑰簽章，否則需先移除舊版（會清除 App 內筆記）。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SDK="${ANDROID_SDK:?請設定 ANDROID_SDK}"
BT="$SDK/build-tools/35.0.0"
JAR="$SDK/platforms/android-35/android.jar"
KS="${KEYSTORE:?請設定 KEYSTORE}"
PASS="${KS_PASS:?請設定 KS_PASS}"
VER_NAME="$(grep -o 'app-build" content="v[0-9]*' "$ROOT/index.html" | grep -o 'v[0-9]*$')"
VER_CODE="${VER_NAME#v}"
B="$(mktemp -d)"
trap 'rm -rf "$B"' EXIT

# 1. 網頁資源（https 模式只讀 .json，不需 data 內的 .js 雙胞胎；不含 service worker）
mkdir -p "$B/assets/web"
for f in index.html manifest.json css js icons docs fonts; do cp -R "$ROOT/$f" "$B/assets/web/"; done
(cd "$ROOT" && find data -type f -name '*.json' -print0 | while IFS= read -r -d '' f; do
  mkdir -p "$B/assets/web/$(dirname "$f")"; cp "$f" "$B/assets/web/$f"; done)

# 2. 資源與圖示
cp -R "$ROOT/android/res" "$B/res"
python3 - "$ROOT/icons/icon-512.png" "$B/res" <<'PY'
import sys, os
from PIL import Image
src = Image.open(sys.argv[1]).convert("RGBA")
for d, n in {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}.items():
    p = os.path.join(sys.argv[2], f"mipmap-{d}"); os.makedirs(p, exist_ok=True)
    src.resize((n, n), Image.LANCZOS).save(os.path.join(p, "ic_launcher.png"))
PY
"$BT/aapt2" compile --dir "$B/res" -o "$B/res.zip"
"$BT/aapt2" link -o "$B/base.apk" -I "$JAR" --manifest "$ROOT/android/AndroidManifest.xml" \
  --min-sdk-version 24 --target-sdk-version 34 --version-code "$VER_CODE" --version-name "$VER_NAME" \
  -A "$B/assets" "$B/res.zip"

# 3. 程式
mkdir -p "$B/classes" "$B/dex"
javac --release 11 -classpath "$JAR" -d "$B/classes" $(find "$ROOT/android/src" -name '*.java')
"$BT/d8" --release --min-api 24 --lib "$JAR" --output "$B/dex" $(find "$B/classes" -name '*.class')
(cd "$B/dex" && zip -q "$B/base.apk" classes.dex)

# 4. 對齊與簽章
mkdir -p "$ROOT/dist"
"$BT/zipalign" -f -p 4 "$B/base.apk" "$B/aligned.apk"
# apksigner（Java）在非 UTF-8 語系下無法處理中文檔名，先輸出到暫存英文檔名
"$BT/apksigner" sign --v4-signing-enabled false --ks "$KS" --ks-pass "pass:$PASS" --out "$B/signed.apk" "$B/aligned.apk"
"$BT/apksigner" verify "$B/signed.apk"
mv "$B/signed.apk" "$ROOT/dist/六法全書_Android.apk"
ls -la "$ROOT/dist/六法全書_Android.apk"
