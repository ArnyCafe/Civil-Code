#!/usr/bin/env python3
"""在台灣的電腦上執行：下載勞動部不當勞動行為裁決委員會（uflb.mol.gov.tw）全部裁決決定書。

勞動部網站只接受台灣連線，雲端主機無法直接抓取，所以由這支程式在 Mac 上下載後打包。

流程：
  1. GET  /front/querydecision           取得 _csrf 與 session cookie
  2. POST /front/filterDecisionList      DataTables 分頁清單（caseNo、案由、申請人、相對人、結果、上傳日、PDF 連結）
  3. 逐筆下載決定書 PDF（/attachment/downloadFile/…）

用法（Mac 終端機）：
  python3 fetch_uflb.py            # 全部
  python3 fetch_uflb.py 0 50       # 只抓清單前 50 筆（測試用）

只用 Python 標準函式庫。中斷後重跑會略過已下載的 PDF。
輸出：~/Downloads/uflb/（list.json＋pdf/）與 ~/Downloads/uflb.zip
請把 uflb.zip 上傳到 Google 雲端硬碟（或其他可分享處），告訴 Claude 檔名即可。
"""
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
import zipfile
from http.cookiejar import CookieJar

BASE = "https://uflb.mol.gov.tw"
OUT = os.path.expanduser("~/Downloads/uflb")
PDF_DIR = os.path.join(OUT, "pdf")
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"
PAGE = 100

jar = CookieJar()
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))


def req(url, data=None, headers=None, tries=4):
    h = {"User-Agent": UA, "Referer": BASE + "/front/querydecision"}
    h.update(headers or {})
    body = urllib.parse.urlencode(data).encode() if data is not None else None
    for i in range(tries):
        try:
            with opener.open(urllib.request.Request(url, data=body, headers=h), timeout=60) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            if i == tries - 1:
                raise
            print(f"  重試 {i + 1}：{e}")
            time.sleep(3 * (i + 1))


def csrf():
    page = req(BASE + "/front/querydecision").decode("utf-8", "replace")
    m = re.search(r'name="_csrf"[^>]*value="([^"]+)"', page) or re.search(r'value="([^"]+)"[^>]*name="_csrf"', page)
    if not m:
        m = re.search(r'<meta[^>]*name="_csrf"[^>]*content="([^"]+)"', page)
    if not m:
        open(os.path.join(OUT, "querydecision.html"), "w", encoding="utf-8").write(page)
        sys.exit("找不到 _csrf，已存 querydecision.html，請把它一併提供給 Claude。")
    return m.group(1)


def fetch_list(limit=None, offset=0):
    token = csrf()
    rows, start, total = [], offset, None
    while True:
        n = PAGE if limit is None else min(PAGE, offset + limit - start)
        if n <= 0:
            break
        raw = req(BASE + "/front/filterDecisionList", data={
            "draw": 1, "start": start, "length": n, "_csrf": token,
            "keyword": "", "filterCaseType": "", "filterStatus": "",
        }, headers={"X-Requested-With": "XMLHttpRequest", "X-CSRF-TOKEN": token})
        try:
            d = json.loads(raw.decode("utf-8"))
        except ValueError:
            open(os.path.join(OUT, "list_error.html"), "wb").write(raw)
            sys.exit("清單回應不是 JSON，已存 list_error.html，請把它一併提供給 Claude。")
        total = d.get("recordsFiltered", d.get("recordsTotal"))
        part = d.get("data") or []
        rows.extend(part)
        print(f"清單 {len(rows)}／{total}")
        start += len(part)
        if not part or (total is not None and start >= total):
            break
        time.sleep(0.5)
    return rows, total


def safe(s):
    return re.sub(r"[^\w\-（）()更一二三四五六七八九十]", "_", s)


def main():
    os.makedirs(PDF_DIR, exist_ok=True)
    offset = int(sys.argv[1]) if len(sys.argv) > 1 else 0
    limit = int(sys.argv[2]) if len(sys.argv) > 2 else None
    rows, total = fetch_list(limit, offset)
    json.dump({"fetched": time.strftime("%Y-%m-%d %H:%M"), "total": total, "rows": rows},
              open(os.path.join(OUT, "list.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    ok = fail = skip = 0
    failed = []
    for i, x in enumerate(rows, 1):
        link = x.get("link") or ""
        no = str(x.get("caseNo") or f"row{i}")
        if not link.startswith("/"):
            failed.append([no, "無 PDF 連結"]); fail += 1
            continue
        path = os.path.join(PDF_DIR, safe(no) + ".pdf")
        if os.path.exists(path) and os.path.getsize(path) > 1000:
            skip += 1
            continue
        try:
            b = req(BASE + link)
            if not b.startswith(b"%PDF"):
                raise ValueError("回應不是 PDF")
            open(path, "wb").write(b)
            ok += 1
            print(f"[{i}/{len(rows)}] {no} {len(b) // 1024}KB")
        except Exception as e:  # noqa: BLE001
            failed.append([no, str(e)]); fail += 1
            print(f"[{i}/{len(rows)}] {no} 失敗：{e}")
        time.sleep(0.4)
    json.dump(failed, open(os.path.join(OUT, "failed.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    zpath = OUT + ".zip"
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
        for root, _, files in os.walk(OUT):
            for f in files:
                p = os.path.join(root, f)
                z.write(p, os.path.relpath(p, os.path.dirname(OUT)))
    print(f"\n完成：清單 {len(rows)} 筆（網站總數 {total}）；新下載 {ok}、略過已存在 {skip}、失敗 {fail}")
    print(f"壓縮檔：{zpath}（{os.path.getsize(zpath) // 1024 // 1024} MB）")


if __name__ == "__main__":
    main()
