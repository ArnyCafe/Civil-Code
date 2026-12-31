#!/usr/bin/env python3
"""由大六法 index.html 產生勞動六法入口 labor/index.html。

勞動六法與大六法同一介面程式：入口殼只做三件事——
<base href="../"> 指回根目錄共用 css/js/data、設定 __EDITION__='labor'
啟用勞動篩選呈現層、換名稱/圖示/manifest。
大六法 index.html 改版後重跑本腳本，勞動六法介面自動跟上，不要手改 labor/index.html。
"""
import pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
src = (ROOT / "index.html").read_text(encoding="utf-8")
out = src

def sub(pat, rep, s, n=1):
    s2, k = re.subn(pat, rep, s, count=n, flags=re.S)
    if k == 0:
        sys.exit(f"sync_labor_shell: pattern not found: {pat}")
    return s2

# base 指回根目錄（必須在任何相對 URL 之前）
out = sub(r'(<meta charset="UTF-8">)', r'\1\n  <base href="../">', out)
out = sub(r'<meta name="apple-mobile-web-app-title" content="[^"]*">',
          '<meta name="apple-mobile-web-app-title" content="勞動六法">', out)
out = sub(r'<title>[^<]*</title>', '<title>勞動六法｜勞動法釋義全書</title>', out)
out = sub(r'<link rel="manifest" href="[^"]*">',
          '<link rel="manifest" href="./labor/manifest.json">', out)
# RSS autodiscovery：大六法 feed 換勞動版 feed
out = out.replace('<link rel="alternate" type="application/rss+xml" title="六法全書每日法令新訊（大六法版）" href="./feed.xml">',
                  '<link rel="alternate" type="application/rss+xml" title="勞動實務六法全書每日法令新訊（勞動版）" href="./labor/feed.xml">')
out = sub(r'<link rel="icon" type="image/svg\+xml" href="[^"]*">',
          '<link rel="icon" type="image/svg+xml" href="./labor/icon.svg">', out)
out = re.sub(r'\s*<link rel="apple-touch-icon"[^>]*>', '', out)
out = sub(r'(<link rel="icon"[^>]*>)',
          r'\1\n  <link rel="apple-touch-icon" href="./labor/icon.svg">', out)
# 頁首品牌：勞動／個別集體・勞動程序／六法
out = sub(r'<div class="brand" title="[^"]*">.*?</div>',
          '<div class="brand" title="勞動六法｜個別與集體勞動法・勞動程序">'
          '<span class="brand-shufa">勞動</span>'
          '<span class="brand-mid"><span>個別集體</span><span>勞動程序</span></span>'
          '<span class="brand-shufa">六法</span></div>', out)
out = out.replace('placeholder="🌐 全法典速查：民184、釋字748、關鍵字 (⌘K)" aria-label="全法典速查" title="搜尋全部法典：條號速跳、法規名稱、條文主旨與全文"',
                  'placeholder="🌐 勞動六法速查：勞基11、工會35、關鍵字 (⌘K)" aria-label="勞動六法速查" title="搜尋勞動六法：條號速跳、法規名稱、條文主旨與全文"')
# L37：顯示選單加勞動問題／考題開關（大六法殼缺時補入）
out = out.replace('<button class="toggle-pill active" data-chip-toggle="foreign"',
 '<button class="toggle-pill active" data-chip-toggle="issues" title="顯示或隱藏條文下💡 勞動問題入口">💡 勞動問題</button>\n                  <button class="toggle-pill active" data-chip-toggle="exams" title="顯示或隱藏條文下📝 考題入口">📝 考題</button>\n                  <button class="toggle-pill active" data-chip-toggle="foreign"',1) if 'data-chip-toggle="issues"' not in out else out
# L13：釋字開關補 data-chip-toggle（大六法殼缺此屬性，勞動版先修）
out = out.replace('id="btnToggleStudy" title="顯示或隱藏判解／問題意識按鈕"',
                  'id="btnToggleStudy" data-chip-toggle="rulings" title="顯示或隱藏憲釋晶片（釋字＋憲法法庭）"')
# L14：顯示選單全選／全不選（大六法殼 v256 已有；舊殼補上）
if 'btnDisplayAll' not in out:
    out = sub(r'(<div class="dd-menu right">)',
              r'\1\n                  <button class="toggle-pill" id="btnDisplayAll" title="顯示選單全部開啟">全選</button>'
              r'\n                  <button class="toggle-pill" id="btnDisplayNone" title="顯示選單全部關閉">全不選</button>', out)
# L15：＋選單補回自增連結入口（點開右欄互連建立自訂雙向連結）
if 'data-insert-kind="link"' not in out:
    out = out.replace('<button data-insert-kind="note">📝 文字筆記</button>',
                      '<button data-insert-kind="note">📝 文字筆記</button>\n    <button data-insert-kind="link">🔗 自增連結</button>')
# L35：使用說明絕對路徑＋用語統一（新聞／左欄／條文側欄）
out = out.replace('href="./guide/"', 'href="/Civil-Code/guide/"')
out = out.replace('title="RSS：重要釋令、司法新聞、精選判決"><span>🗞</span><span class="btn-lbl">RSS</span>', 'title="新聞：重要釋令、司法新聞、精選判決"><span>📰</span><span class="btn-lbl">新聞</span>')
out = out.replace('<div class="setting-label">RSS</div>', '<div class="setting-label">新聞</div>')
out = out.replace('title="切換側邊欄 (法典/目錄/筆記)" aria-label="切換側邊欄"', 'title="切換左欄 (法典/目錄/筆記)" aria-label="切換左欄"')
out = out.replace('title="關閉側欄" aria-label="關閉側欄"', 'title="關閉條文側欄" aria-label="關閉條文側欄"')
# 版號：保留現行 labor/index.html 的 app-build，不倒退（升版時先改 labor 殼版號再重跑）
_dst = ROOT / "labor" / "index.html"
_cur = re.search(r'<meta name="app-build" content="([^"]*)">',
                 _dst.read_text(encoding="utf-8")) if _dst.exists() else None
_build = _cur.group(1) if _cur else "勞動六法"
out = sub(r'<meta name="app-build" content="[^"]*">',
          f'<meta name="app-build" content="{_build}">', out)
# 版別旗標：在所有程式之前設定
out = sub(r'(<script src="\./js/palette\.js"></script>)',
          "<script>window.__EDITION__ = 'labor';</script>\n  \\1", out)
out = "<!-- 由 tools/sync_labor_shell.py 自大六法 index.html 產生，勿手改；大六法改版後重跑該腳本 -->\n" + out

dst = ROOT / "labor" / "index.html"
dst.parent.mkdir(exist_ok=True)
dst.write_text(out, encoding="utf-8")
print(f"wrote {dst} ({len(out)} bytes)")
