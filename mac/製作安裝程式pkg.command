#!/bin/bash
# 在您的 Mac 上產生標準 .pkg 安裝精靈（需 macOS 內建的 pkgbuild，無須另裝軟體）
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
OUT="$DIR/六法全書_安裝程式.pkg"
xattr -dr com.apple.quarantine "$DIR/六法全書.app" 2>/dev/null || true
codesign --force --deep -s - "$DIR/六法全書.app" >/dev/null 2>&1 || true
pkgbuild --component "$DIR/六法全書.app" --install-location /Applications \
  --identifier tw.local.sixlaws.app --version 2.0.0 "$OUT"
echo "✅ 已產生：$OUT"
open -R "$OUT"
