#!/bin/bash
# 組裝 Mac 安裝包：dist/六法全書_Mac安裝版.zip
# 用法：bash tools/build_mac.sh   （Linux / macOS 皆可執行）
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIST="$ROOT/dist"
PKG="$DIST/六法全書_Mac安裝版"
APP="$PKG/六法全書.app"
rm -rf "$PKG" "$DIST/六法全書_Mac安裝版.zip"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/web"
cp "$ROOT/mac/Info.plist" "$APP/Contents/Info.plist"
cp "$ROOT/mac/launch" "$APP/Contents/MacOS/launch"
cp "$ROOT/mac/AppIcon.icns" "$APP/Contents/Resources/AppIcon.icns"
printf 'APPL????' > "$APP/Contents/PkgInfo"
for f in index.html manifest.json sw.js server.py css js data icons docs fonts; do
  cp -R "$ROOT/$f" "$APP/Contents/Resources/web/"
done
cp "$ROOT/mac/一鍵安裝到應用程式.command" "$ROOT/mac/製作安裝程式pkg.command" \
   "$ROOT/mac/移除六法全書.command" "$ROOT/mac/安裝說明.txt" "$PKG/"
chmod +x "$APP/Contents/MacOS/launch" "$APP/Contents/Resources/web/server.py" "$PKG"/*.command
cd "$DIST"
# -y 保留符號連結；zip 會保留執行權限
zip -qry "六法全書_Mac安裝版.zip" "六法全書_Mac安裝版"
echo "✅ $(du -h "六法全書_Mac安裝版.zip" | cut -f1)  $DIST/六法全書_Mac安裝版.zip"
