#!/usr/bin/env python3
"""抓取全國法規資料庫「相關判解」（憲法法庭判決 CJ、大法官解釋 C、判例 J）。
用法：python3 tools/fetch_rulings_all.py <網頁根目錄> <輸出資料夾> <快取資料夾> [略過法規id,...]
可用環境變數 PRI=const,crim,... 指定優先順序。完成後複製到 data/rulings/ 並執行 tools/build_study.py。"""
import html, json, os, re, subprocess, sys, threading, time, glob
from concurrent.futures import ThreadPoolExecutor, as_completed
WEB = sys.argv[1]; OUTDIR = sys.argv[2]; CACHE = sys.argv[3]
SKIP = set(sys.argv[4].split(",")) if len(sys.argv) > 4 else set()
BASE = "https://law.moj.gov.tw"
SINGLE = BASE + "/LawClass/LawSingle.aspx?pcode={p}&flno={a}"
RELA = BASE + "/LawClass/LawSingleRela.aspx?PCODE={p}&FLNO={a}&ty={t}"
TYPES = ["CJ", "C", "J"]
os.makedirs(CACHE, exist_ok=True); os.makedirs(OUTDIR, exist_ok=True)

def get(url, path):
    if os.path.exists(path) and os.path.getsize(path) > 3000:
        return open(path, encoding="utf-8", errors="ignore").read()
    for i in range(6):
        r = subprocess.run(["curl", "-sS", "-m", "60", "-o", path, url], stderr=subprocess.DEVNULL)
        if r.returncode == 0 and os.path.exists(path) and os.path.getsize(path) > 3000:
            time.sleep(0.2)
            return open(path, encoding="utf-8", errors="ignore").read()
        time.sleep(2 + 3 * i)
    raise RuntimeError(url)

def clean(s):
    s = re.sub(r"<br\s*/?>", "\n", s)
    s = html.unescape(re.sub(r"<[^>]+>", "", s))
    out = "".join(l.strip() for l in s.replace("\r", "").split("\n") if l.strip())
    return re.sub(r"\s{2,}", " ", out).strip()

def parse(t, ty):
    out = []
    m = re.search(r'<div id="pnJudge">(.*?)(?:<!-- 主要內容結束|<footer)', t, re.S)
    if not m: return out
    for tr in re.findall(r"<tr>(.*?)</tr>", m.group(1), re.S):
        rows = re.findall(r'<div class="col-th">\s*(.*?)</div>\s*<div class="col-td[^"]*">(.*?)</div>\s*</div>', tr, re.S)
        if not rows: continue
        item = {"ty": ty}
        for th, td in rows:
            th = clean(th).rstrip("：:")
            if "字號" in th:
                a = re.search(r'href="([^"]+)"', td)
                item["no"] = clean(td)
                if a: item["url"] = BASE + html.unescape(a.group(1))
            elif "日期" in th:
                item["date"] = clean(td).replace("民國", "").strip()
            else:
                item.setdefault("parts", []).append([th, clean(td)])
        if item.get("no"): out.append(item)
    return out

def work(pcode, lid, aid):
    safe = f"{lid}_{aid}"
    t = get(SINGLE.format(p=pcode, a=aid), os.path.join(CACHE, f"s_{safe}.html")).replace("&amp;", "&")
    res = []
    for ty in TYPES:
        if f"ty={ty}\"" in t:
            rt = get(RELA.format(p=pcode, a=aid, t=ty), os.path.join(CACHE, f"r_{safe}_{ty}.html"))
            res.extend(parse(rt, ty))
    return res

def load_exclusions():
    """編者排除清單 tools/ruling_exclusions.json（與本腳本同目錄）。

    全國法規資料庫「相關判解」含關鍵字/主題擴張掛載；已判定誤掛並
    移出者（如民法總則憲判明顯誤掛 47 處，含「移民法第38條」子字串
    誤掛 civil:38）重抓時一律剔除，不復活。比對鍵 law+art+ty+字號去空白。
    """
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ruling_exclusions.json")
    if not os.path.exists(p):
        print("警告：找不到 tools/ruling_exclusions.json，排除清單未套用，誤掛可能復活")
        return set()
    with open(p, encoding="utf-8") as f:
        data = json.load(f)
    return {(e["law"], str(e["art"]), e["ty"], re.sub(r"\s", "", e["no"]))
            for e in data.get("exclude", [])}


EXCLUSIONS = load_exclusions()


def load_additions():
    """編者新增清單 tools/ruling_additions.json：{(law, art): [entry, ...]}。

    定性新增掛載（如民法§8-10釋字330、§2釋字728、憲法§15釋字469）
    全國法規資料庫判解未掛此條；重抓/重建時若缺此掛載一律補回，
    已有同字號掛載則不重複。
    """
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ruling_additions.json")
    if not os.path.exists(p):
        print("警告：找不到 tools/ruling_additions.json，新增清單未套用，定性掛載可能遺失")
        return {}
    with open(p, encoding="utf-8") as f:
        data = json.load(f)
    out = {}
    for e in data.get("add", []):
        out.setdefault((e["law"], str(e["art"])), []).append(e["entry"])
    return out


ADDITIONS = load_additions()

PRI = os.environ.get("PRI", "").split(",")
def _k(f):
    b = os.path.basename(f)[:-5]
    return (PRI.index(b) if b in PRI else 999, b)
for f in sorted(glob.glob(os.path.join(WEB, "data/laws/*.json")), key=_k):
    law = json.load(open(f, encoding="utf-8"))
    lid = law["id"]
    out = os.path.join(OUTDIR, lid + ".json")
    if lid in SKIP or os.path.exists(out): continue
    pcode = re.search(r"pcode=(\w+)", law["url"]).group(1)
    ids = [it["id"] for it in law["items"] if it.get("t") == "A"]
    result, failed = {}, []
    with ThreadPoolExecutor(10) as ex:
        futs = {ex.submit(work, pcode, lid, a): a for a in ids}
        for fu in as_completed(futs):
            a = futs[fu]
            try:
                r = fu.result()
                if r: result[a] = r
            except Exception:
                failed.append(a)
    if EXCLUSIONS:
        n_ex = 0
        for aid in list(result.keys()):
            kept = [r for r in result[aid]
                    if (lid, aid, r.get("ty"), re.sub(r"\s", "", r.get("no", ""))) not in EXCLUSIONS]
            n_ex += len(result[aid]) - len(kept)
            if kept:
                result[aid] = kept
            else:
                del result[aid]
        if n_ex:
            print(f"{lid}: 排除清單剔除 {n_ex} 處誤掛（不復活）")
    # 編者新增清單：定性新增掛載重抓時補回（已有同字號不重複）
    for (alid, aid), entries in ADDITIONS.items():
        if alid != lid:
            continue
        lst = result.setdefault(aid, [])
        have = {(r.get("ty"), re.sub(r"\s", "", r.get("no", ""))) for r in lst}
        for e in entries:
            if (e.get("ty"), re.sub(r"\s", "", e.get("no", ""))) not in have:
                lst.insert(0, dict(e))
                print(f"{lid}:{aid}: 新增清單補回 {e.get('no')}")
    json.dump(result, open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"{lid} {law['name']}: {len(ids)} 條, 有判解 {len(result)} 條, 共 {sum(len(v) for v in result.values())} 筆, 失敗 {failed[:10]}", flush=True)
print("ALL DONE", flush=True)
