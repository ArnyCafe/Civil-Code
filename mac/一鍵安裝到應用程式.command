#!/bin/bash
set -e
SRC_DIR="$(cd "$(dirname "$0")" && pwd)"
SRC_APP="$SRC_DIR/六法全書.app"

if [ -w "/Applications" ]; then
  TARGET="/Applications/六法全書.app"
else
  mkdir -p "$HOME/Applications"
  TARGET="$HOME/Applications/六法全書.app"
fi

echo "正在安裝《六法全書》至：$TARGET ..."
pkill -f "六法全書.app/Contents/Resources/web/server.py" 2>/dev/null || true
# 關掉其他位置（舊版）留在 8640 埠的伺服器，避免開到舊畫面
for pid in $(lsof -ti tcp:8640 -sTCP:LISTEN 2>/dev/null); do
  if ps -o command= -p "$pid" | grep -q "server.py"; then kill "$pid" 2>/dev/null || true; fi
done
rm -rf "$TARGET"
cp -R "$SRC_APP" "$TARGET"
chmod +x "$TARGET/Contents/MacOS/launch" "$TARGET/Contents/Resources/web/server.py"
xattr -dr com.apple.quarantine "$TARGET" 2>/dev/null || true
# 以本機臨時簽章重新簽署，避免 Apple Silicon 上「已損毀」的提示
codesign --force --deep -s - "$TARGET" >/dev/null 2>&1 || true

echo "✅ 安裝完成！正在開啟《六法全書》..."
echo "   （筆記存在瀏覽器中；升級不會刪除舊筆記，建議先在 App 內「☁️ 同步備份 → 匯出 JSON」備份一次。）"
open "$TARGET"
