#!/usr/bin/env python3
"""在台灣的電腦上執行：下載勞動部法令查詢系統（laws.mol.gov.tw）
「勞動基準法」每一條的「行政函釋」全文，打包成 zip。

網址格式（已由使用者在瀏覽器確認）：
  FLAWDOC02.aspx?rtype=E/48/行政函釋&id=FL014930&flno=1&ldate=20240731
  → 函釋清單（含分頁），清單中每一份函釋連到 FLAWDOC03.aspx。

用法（Mac 終端機）：
  python3 fetch_mol_fn.py                 # 預設 FL014930、ldate 20240731
  python3 fetch_mol_fn.py FL014930 20240731

只用 Python 標準函式庫。中斷後重跑會略過已下載的檔案。
輸出：~/Downloads/mol_fn_FL014930/ 與 ~/Downloads/mol_fn_FL014930.zip
"""
import hashlib
import html
import os
import re
import sys
import time
import urllib.parse
import urllib.request
import zipfile
from http.cookiejar import CookieJar

HOST = "laws.mol.gov.tw"
LAW = sys.argv[1] if len(sys.argv) > 1 else "FL014930"
LDATE = sys.argv[2] if len(sys.argv) > 2 else "20240731"
BASE = f"https://{HOST}/FLAW/"
OUT = os.path.join(os.path.expanduser("~/Downloads"), f"mol_fn_{LAW}")
os.makedirs(OUT, exist_ok=True)
op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CookieJar()))
op.addheaders = [("User-Agent", "Mozilla/5.0 (Macintosh) SixLaws-fetch")]


def get(url):
    for i in range(3):
        try:
            return op.open(url, timeout=60).read()
        except Exception as e:  # noqa: BLE001
            print("  重試", i + 1, url[:100], e)
            time.sleep(2 + i * 3)
    return None


def text_of(raw):
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return raw.decode("big5", "replace")


def qenc(s):
    """與網頁一致的編碼：斜線為 %2f（小寫），中文為小寫百分比編碼。"""
    return re.sub(r"%[0-9A-F]{2}", lambda m: m.group(0).lower(), urllib.parse.quote(s, safe=""))


def fn_rtype(h):
    """從條文頁取得行政函釋的 rtype（例：E/48/行政函釋）與宣告數量。"""
    for tag in re.findall(r"<input[^>]*>", h, re.I):
        n = re.search(r'name="ctl00\$cph_content\$rtype([^"]+)"', tag)
        v = re.search(r'value="([^"]*)"', tag)
        if n and v and "disable" not in n.group(0):
            val = html.unescape(v.group(1))
            if val.startswith("E/"):
                m = re.match(r"E/(\d+)/", val)
                return val, int(m.group(1)) if m else None
    return None, None


def links_in(base, h):
    out = []
    for m in re.finditer(r'href="([^"]+)"', h, re.I):
        out.append(urllib.parse.urljoin(base, html.unescape(m.group(1))))
    return list(dict.fromkeys(out))


def save(name, raw):
    with open(os.path.join(OUT, name), "wb") as f:
        f.write(raw)


all_docs = {}   # 函釋網址 → 本地檔名（全案去重）
index, summary = [], []
miss = 0
flno = 0
while miss < 3 and flno < 400:
    flno += 1
    art_url = f"{BASE}FLAWDOC01.aspx?id={LAW}&flno={flno}"
    raw = get(art_url)
    if raw is None or "條文內容" not in text_of(raw):
        miss += 1
        print(f"第 {flno} 條：無法打開條文頁")
        continue
    miss = 0
    rtype, declared = fn_rtype(text_of(raw))
    if not rtype:
        print(f"第 {flno} 條：沒有行政函釋")
        summary.append((flno, 0, 0))
        continue

    res_url = f"{BASE}FLAWDOC02.aspx?rtype={qenc(rtype)}&id={LAW}&flno={flno}&ldate={LDATE}"
    queue, seen_pages, listed = [res_url], set(), set()
    while queue and len(seen_pages) < 60:
        url = queue.pop(0)
        if url in seen_pages:
            continue
        seen_pages.add(url)
        page_raw = get(url)
        if page_raw is None:
            continue
        ptxt = text_of(page_raw)
        if len(seen_pages) == 1:
            save(f"list_{flno:03d}.html", page_raw)
        for u in links_in(url, ptxt):
            if "FLAWDOC03" in u:
                listed.add(u)
            if "FLAWDOC03" in u and u not in all_docs:
                fname = f"fn_{hashlib.md5(u.encode()).hexdigest()[:16]}.html"
                doc = get(u)
                if doc is not None:
                    save(fname, doc)
                    all_docs[u] = fname
                    time.sleep(0.3)
            # 分頁：同一份清單的其他頁
            if "FLAWDOC02" in u and f"flno={flno}" in u and "rtype=" in u and u not in seen_pages:
                queue.append(u)
        time.sleep(0.3)
    # 這一條實際列出的函釋（本頁連結數）
    got = len(listed)
    for u in listed:
        index.append(f"{flno}\t{all_docs.get(u, '')}\t{u}")
    flag = "" if declared is None or got == declared else f"  ※ 宣告 {declared} 份，清單 {got} 份"
    print(f"第 {flno} 條：函釋 {got} 份{flag}")
    summary.append((flno, declared or 0, got))

with open(os.path.join(OUT, "index.tsv"), "w", encoding="utf-8") as f:
    f.write("\n".join(index))
with open(os.path.join(OUT, "summary.tsv"), "w", encoding="utf-8") as f:
    f.write("\n".join(f"{a}\t{b}\t{c}" for a, b, c in summary))
zp = OUT + ".zip"
with zipfile.ZipFile(zp, "w", zipfile.ZIP_DEFLATED) as z:
    for fn in os.listdir(OUT):
        z.write(os.path.join(OUT, fn), fn)
tot_d = sum(b for _, b, _ in summary)
print(f"\n完成：條文 {len(summary)} 條；宣告函釋 {tot_d} 份；不重複的函釋全文 {len(all_docs)} 份")
print(f"zip：{zp}")
print("請把這個 zip 檔傳給 Claude。")
