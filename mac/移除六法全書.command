#!/bin/bash
echo "即將移除《六法全書.app》（不會刪除您的瀏覽器與 iPad 同步筆記）..."
pkill -f "六法全書.app/Contents/Resources/web/server.py" 2>/dev/null || true
rm -rf "/Applications/六法全書.app" "$HOME/Applications/六法全書.app" 2>/dev/null || true
echo "✅ 已移除《六法全書.app》。"
