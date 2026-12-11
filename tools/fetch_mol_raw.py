#!/usr/bin/env python3
"""在台灣的電腦上執行：下載勞動部法令查詢系統（laws.mol.gov.tw）中
「勞動基準法」及其逐條相關函釋、解釋令的原始網頁，打包成 zip。

laws.mol.gov.tw 不接受海外連線，所以需在使用者自己的電腦上執行；
產生的 zip 再交給 Claude 解析成 App 資料。

用法（Mac 終端機）：
  python3 fetch_mol_raw.py               # 預設：勞動基準法 FL014930
  python3 fetch_mol_raw.py FL014930 3000 # 法規代碼、最多頁數

中斷後直接重新執行同一行指令即可接續下載（進度存在 state.json）。
只用 Python 標準函式庫；每頁間隔 0.3 秒。
"""
import hashlib
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
import zipfile

HOST = "laws.mol.gov.tw"
LAW = sys.argv[1] if len(sys.argv) > 1 else "FL014930"
LIMIT = int(sys.argv[2]) if len(sys.argv) > 2 else 3000
START = f"https://{HOST}/FLAW/FLAWDAT01.aspx?id={LAW}"
OUT = os.path.join(os.path.expanduser("~/Downloads"), f"mol_{LAW}")
STATE = os.path.join(OUT, "state.json")
os.makedirs(OUT, exist_ok=True)
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor())
opener.addheaders = [("User-Agent", "Mozilla/5.0 (Macintosh) SixLaws-fetch")]


def fetch(url):
    for i in range(3):
        try:
            return opener.open(url, timeout=60).read()
        except Exception as e:  # noqa: BLE001
            print("  重試", i + 1, url, e)
            time.sleep(2 + i * 3)
    return None


def links(base, html):
    for m in re.finditer(r'(?:href|src)\s*=\s*["\']([^"\'#]+)', html, re.I):
        u = urllib.parse.urljoin(base, m.group(1).replace("&amp;", "&"))
        p = urllib.parse.urlparse(u)
        if p.netloc.lower() != HOST or not re.search(r"/FLAW/.*\.aspx", p.path, re.I):
            continue
        yield u
    for m in re.finditer(r"""(?:open|location\.href\s*=)\s*\(?\s*['"]([^'"]*FLAW[^'"]*\.aspx[^'"]*)""", html, re.I):
        yield urllib.parse.urljoin(base, m.group(1).replace("&amp;", "&"))


def relevant(u, depth):
    q = u.upper()
    other = re.findall(r"FL\d{6}", q)
    if other and LAW not in other and depth <= 1:
        return False
    return not re.search(r"(PRINT|DOWNLOAD|\.PDF|\.DOC|LOGIN)", q)


def save_state(st):
    tmp = STATE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(st, f, ensure_ascii=False)
    os.replace(tmp, STATE)


if os.path.exists(STATE):
    st = json.load(open(STATE, encoding="utf-8"))
    print(f"接續上次進度：已下載 {st['n']} 頁，待處理 {len(st['queue'])} 頁")
else:
    st = {"seen": [], "queue": [[START, 0]], "n": 0, "index": []}

seen = set(st["seen"])
queue = [tuple(x) for x in st["queue"]]
n = st["n"]
index = st["index"]

while queue and n < LIMIT:
    url, d = queue.pop(0)
    if url in seen:
        continue
    seen.add(url)
    raw = fetch(url)
    if raw is None:
        continue
    n += 1
    name = hashlib.md5(url.encode()).hexdigest()[:16] + ".html"
    with open(os.path.join(OUT, name), "wb") as f:
        f.write(raw)
    index.append(f"{name}\t{d}\t{url}")
    try:
        html = raw.decode("utf-8")
    except UnicodeDecodeError:
        html = raw.decode("big5", "replace")
    if d < 4:
        for u in links(url, html):
            if u not in seen and relevant(u, d + 1):
                queue.append((u, d + 1))
    if n % 25 == 0:
        print(f"已下載 {n} 頁，待處理 {len(queue)}")
        save_state({"seen": sorted(seen), "queue": [list(x) for x in queue], "n": n, "index": index})
    time.sleep(0.3)

save_state({"seen": sorted(seen), "queue": [list(x) for x in queue], "n": n, "index": index})
with open(os.path.join(OUT, "index.tsv"), "w", encoding="utf-8") as f:
    f.write("\n".join(index))
zp = OUT + ".zip"
with zipfile.ZipFile(zp, "w", zipfile.ZIP_DEFLATED) as z:
    for fn in os.listdir(OUT):
        if fn not in ("state.json",) and not fn.endswith(".tmp"):
            z.write(os.path.join(OUT, fn), fn)
state = "全部完成" if not queue else f"尚有 {len(queue)} 頁未抓（再執行一次即可接續）"
print(f"\n{state}；共 {n} 頁 → {zp}")
print("請把這個 zip 檔傳給 Claude。")
