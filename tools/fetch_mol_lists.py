#!/usr/bin/env python3
"""
抓取勞動部「勞動法規」相關清單頁（laws.mol.gov.tw），供檢查附屬法規是否完整收錄。

於 Mac 終端機執行（只用標準函式庫，不需安裝套件）：
  python3 fetch_mol_lists.py

輸出（預設 ~/Downloads/mol_lists/）：
  <名稱>.html     每個清單頁的原始 HTML
  <名稱>_links.tsv 頁內所有連結：文字<TAB>網址
完成後請把整個 mol_lists 資料夾壓縮成 zip 並上傳。
"""
import html
import os
import re
import ssl
import sys
import urllib.parse
import urllib.request

OUT = os.path.join(os.path.expanduser("~"), "Downloads", "mol_lists")

PAGES = [
    ("mol_laws_list", "https://laws.mol.gov.tw/FLAW/results.aspx?atype=A%2a%2a%2a&now=1&pcode=01%2c02%2c03&searchmode=002%2c0309&mode=name"),
    ("sub_labor_disp", "https://laws.mol.gov.tw/FLAW/FLAWDAT06.aspx?id=FL014924&rltype=S"),
    ("sub_labor_std", "https://laws.mol.gov.tw/FLAW/FLAWDAT06.aspx?id=FL014930&rltype=S"),
    ("sub_labor_union", "https://laws.mol.gov.tw/FLAW/FLAWDAT06.aspx?id=FL014918&rltype=S"),
    ("sub_delivery", "http://laws.mol.gov.tw/FLAW/FLAWDAT06.aspx?id=FL105973&rltype=S"),
    ("sub_gender_work", "https://laws.mol.gov.tw/FLAW/FLAWDAT06.aspx?id=FL015149&rltype=S"),
    ("emp_ins_rules_page", "https://laws.mol.gov.tw/FLAW/FLAWDAT01.aspx?id=FL023222"),
]

UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"


def fetch(url):
    ctx = ssl.create_default_context()
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "zh-TW,zh;q=0.9"})
    with urllib.request.urlopen(req, context=ctx, timeout=60) as r:
        raw = r.read()
    for enc in ("utf-8", "big5", "cp950"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", "replace")


def links(base, page):
    out = []
    for m in re.finditer(r'<a\b[^>]*?href="([^"]+)"[^>]*>(.*?)</a>', page, re.S | re.I):
        href = html.unescape(m.group(1)).strip()
        text = re.sub(r"<[^>]+>", "", m.group(2))
        text = html.unescape(re.sub(r"\s+", " ", text)).strip()
        if not href or href.startswith(("javascript:", "#")):
            continue
        out.append((text, urllib.parse.urljoin(base, href)))
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    failed = []
    for name, url in PAGES:
        try:
            page = fetch(url)
        except Exception as e:  # noqa: BLE001
            print(f"✗ {name}: {e}")
            failed.append(name)
            continue
        with open(os.path.join(OUT, name + ".html"), "w", encoding="utf-8") as f:
            f.write(page)
        ls = links(url, page)
        with open(os.path.join(OUT, name + "_links.tsv"), "w", encoding="utf-8") as f:
            for text, href in ls:
                f.write(f"{text}\t{href}\n")
        print(f"✓ {name}: {len(page)} 字元、{len(ls)} 個連結")
    print(f"\n輸出位置：{OUT}")
    if failed:
        print("失敗：", "、".join(failed), "（請把上面的錯誤訊息貼給 Claude）")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
