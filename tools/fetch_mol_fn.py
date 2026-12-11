#!/usr/bin/env python3
"""在台灣的電腦上執行：逐條下載勞動部法令查詢系統（laws.mol.gov.tw）
「勞動基準法」每一條的「行政函釋」全文，打包成 zip。

做法：
  1. 逐條打開條文頁 FLAWDOC01.aspx?id=FL014930&flno=N（N 從 1 開始，連續 3 條打不開即停止）。
  2. 讀出該條「行政函釋(N)」的數量與勾選框，模擬網頁勾選後送出（ASP.NET 回傳）。
  3. 從結果頁取出每一份函釋的連結（FLAWDOC03.aspx），逐一下載全文。
  4. 核對「頁面上寫的數量」與「實際下載的份數」，不符時在畫面上提醒。

用法（Mac 終端機）：
  python3 fetch_mol_fn.py            # 預設 FL014930（勞動基準法）

中斷後可直接重跑；已下載的檔案會略過。只用 Python 標準函式庫。
輸出：~/Downloads/mol_fn_FL014930/   與   ~/Downloads/mol_fn_FL014930.zip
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
BASE = f"https://{HOST}/FLAW/"
OUT = os.path.join(os.path.expanduser("~/Downloads"), f"mol_fn_{LAW}")
os.makedirs(OUT, exist_ok=True)
op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CookieJar()))
op.addheaders = [("User-Agent", "Mozilla/5.0 (Macintosh) SixLaws-fetch")]
CB = "ctl00$cph_content$rtype"  # 勾選框名稱的前綴（例：ctl00$cph_content$rtypeE）


def get(url, data=None):
    body = urllib.parse.urlencode(data).encode() if data is not None else None
    for i in range(3):
        try:
            return op.open(urllib.request.Request(url, data=body), timeout=60).read()
        except Exception as e:  # noqa: BLE001
            print("  重試", i + 1, url[:90], e)
            time.sleep(2 + i * 3)
    return None


def text_of(raw):
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return raw.decode("big5", "replace")


def hidden_fields(h):
    d = {}
    for tag in re.findall(r"<input[^>]*>", h, re.I):
        if not re.search(r'type="hidden"', tag, re.I):
            continue
        n = re.search(r'name="([^"]+)"', tag)
        v = re.search(r'value="([^"]*)"', tag)
        if n:
            d[html.unescape(n.group(1))] = html.unescape(v.group(1)) if v else ""
    return d


def fn_checkbox(h):
    """回傳 (勾選框名稱, value, 宣告數量)；找不到則 None。"""
    for tag in re.findall(r"<input[^>]*>", h, re.I):
        n = re.search(r'name="(ctl00\$cph_content\$rtype[^"]+)"', tag)
        v = re.search(r'value="([^"]*)"', tag)
        if n and v and "disable" not in n.group(1):
            val = html.unescape(v.group(1))
            if val.startswith("E/"):  # E 為行政函釋
                cnt = re.match(r"E/(\d+)/", val)
                return n.group(1), val, int(cnt.group(1)) if cnt else None
    return None


def fn_links(base, h):
    out = []
    for m in re.finditer(r'href="([^"]*FLAWDOC03\.aspx[^"]*)"', h, re.I):
        out.append(urllib.parse.urljoin(base, html.unescape(m.group(1))))
    return list(dict.fromkeys(out))


def save(name, raw):
    with open(os.path.join(OUT, name), "wb") as f:
        f.write(raw)


index, summary = [], []
miss = 0
flno = 0
while miss < 3 and flno < 400:
    flno += 1
    url = f"{BASE}FLAWDOC01.aspx?id={LAW}&flno={flno}"
    raw = get(url)
    if raw is None or "條文內容" not in text_of(raw):
        miss += 1
        print(f"第 {flno} 條：無法打開條文頁")
        continue
    miss = 0
    page = text_of(raw)
    save(f"art_{flno:03d}.html", raw)
    cb = fn_checkbox(page)
    if not cb:
        print(f"第 {flno} 條：沒有行政函釋")
        summary.append((flno, 0, 0))
        time.sleep(0.3)
        continue
    name, val, declared = cb
    form = hidden_fields(page)
    form["__EVENTTARGET"] = ""
    form["__EVENTARGUMENT"] = ""
    form[name] = val
    form["ctl00$cph_content$btnSend"] = "送出查詢"  # 頁面上的「送出查詢」按鈕，必須一併送出
    res_raw = get(url, form)
    if res_raw is None:
        print(f"第 {flno} 條：送出勾選失敗")
        summary.append((flno, declared or 0, 0))
        continue
    res = text_of(res_raw)
    links = fn_links(url, res)
    if not links:
        save(f"debug_art_{flno:03d}_result.html", res_raw)
    got = 0
    for u in links:
        fname = f"fn_{hashlib.md5(u.encode()).hexdigest()[:16]}.html"
        p = os.path.join(OUT, fname)
        if not os.path.exists(p):
            doc = get(u)
            if doc is None:
                continue
            save(fname, doc)
        index.append(f"{flno}\t{fname}\t{u}")
        got += 1
        time.sleep(0.3)
    flag = "" if (declared is None or got == declared) else f"  ※ 宣告 {declared} 份，實際 {got} 份"
    print(f"第 {flno} 條：函釋 {got} 份{flag}")
    summary.append((flno, declared or 0, got))
    time.sleep(0.3)

with open(os.path.join(OUT, "index.tsv"), "w", encoding="utf-8") as f:
    f.write("\n".join(index))
with open(os.path.join(OUT, "summary.tsv"), "w", encoding="utf-8") as f:
    f.write("\n".join(f"{a}\t{b}\t{c}" for a, b, c in summary))
zp = OUT + ".zip"
with zipfile.ZipFile(zp, "w", zipfile.ZIP_DEFLATED) as z:
    for fn in os.listdir(OUT):
        z.write(os.path.join(OUT, fn), fn)
tot_d = sum(b for _, b, _ in summary)
tot_g = sum(c for _, _, c in summary)
print(f"\n完成：條文 {len(summary)} 條；宣告函釋 {tot_d} 份，實際下載 {tot_g} 份")
print(f"zip：{zp}")
print("請把這個 zip 檔（與終端機的最後幾行）傳給 Claude。")
