#!/usr/bin/env python3
"""從立法院法律系統（lis.ly.gov.tw）抓「法條沿革」：逐條的歷次條文與立法／修正理由。

用法：
  python3 tools/fetch_reasons.py const_proc labor_inc osha
  python3 tools/fetch_reasons.py --all     # 重新抓所有已有沿革的法律

輸出（與民法、勞基法原有的沿革資料同一格式，App 的「📜 理由／修法」按鈕直接使用）：
  data/history/<id>.json(.js)  { "<條號>": [ {"d": "2018-12-18", "a": "全文修正", "c": "條文…", "r": "理由…"}, … ] }
                               版本由新到舊；日期為立法院三讀（議決）日期。
  data/laws/<id>.json(.js)     各條加上 hc（沿革數）、hr（有理由）、ho（有修正前舊條文），法律標 hasHistory
  data/index.json(.js)         hasHistory

全文修正的法律只保留最近一次全文修正（含）以後的版本，以免舊法條號
（例如憲法訴訟法之前身司法院大法官審理案件法）與新法混在一起；
舊法內容仍可從理由中「原條文第X條」的說明對照。

注意：lis.ly.gov.tw 仍使用舊版 TLS 重新協商，需打開 OP_LEGACY_SERVER_CONNECT（憑證照常驗證）。
"""
import html
import http.cookiejar
import json
import os
import re
import ssl
import sys
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, "data")
BASE = "https://lis.ly.gov.tw"

_ctx = ssl.create_default_context(cafile=os.environ.get("SSL_CERT_FILE") or None)
_ctx.options |= getattr(ssl, "OP_LEGACY_SERVER_CONNECT", 0x4)
_op = urllib.request.build_opener(urllib.request.HTTPSHandler(context=_ctx),
                                  urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
_op.addheaders = [("User-Agent", "Mozilla/5.0")]


def get(url, data=None):
    if not url.startswith("http"):
        url = BASE + url
    if data is not None:
        data = urllib.parse.urlencode(data).encode()
    raw = _op.open(url, data, timeout=120).read()
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return raw.decode("big5hkscs", "replace")


def links(h):
    for m in re.finditer(r"<a [^>]*href=([^ >]+)[^>]*>(.*?)</a>", h, re.S):
        yield m.group(1).strip("\"'"), re.sub(r"<[^>]+>", "", m.group(2)).strip()


def search(name):
    """回傳該法律的 lawsingle 網址。"""
    h = get("/lglawc/lglawkm")
    f = re.search(r'<form[^>]*action="([^"]*)".*?</form>', h, re.S)
    data = {}
    for m in re.finditer(r"<input type=hidden (?:name=(\S+) value=(\"[^\"]*\"|'[^']*'|\S+)|value=(\S+) name=(\S+))>", f.group(0)):
        if m.group(1):
            data[m.group(1)] = m.group(2).strip("\"'")
        else:
            data[m.group(4)] = m.group(3)
    data.update({"_1_6_T": name, "_1_5_T": "", "_IMG_檢索.x": "5", "_IMG_檢索.y": "5"})
    h = get(f.group(1), data)
    for href, t in links(h):
        if "lawsingle" in href and t == name:
            return href
    raise SystemExit(f"立法院法律系統查無：{name}")


CN = {"零": 0, "〇": 0, "一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9}


def cn2n(s):
    n = cur = 0
    for ch in s:
        if ch in CN:
            cur = CN[ch]
        else:
            n += (cur or 1) * {"十": 10, "百": 100, "千": 1000}[ch]
            cur = 0
    return n + cur


def artno(s):
    m = re.fullmatch(r"第([零〇一二三四五六七八九十百千]+)條\s*(?:之([零〇一二三四五六七八九十百千]+))?", s)
    if not m:
        return None
    return str(cn2n(m.group(1))) + ("-" + str(cn2n(m.group(2))) if m.group(2) else "")


def lines(h):
    h = re.sub(r"(?is)<script.*?</script>|<style.*?</style>", "", h)
    h = re.sub(r"(?i)<br\s*/?>|</(?:p|div|tr|td|li|font)>", "\n", h)
    t = html.unescape(re.sub(r"<[^>]+>", "", h)).replace("\xa0", " ")
    return [l.strip() for l in t.split("\n") if l.strip()]


def parse(ls):
    out, cur, ver, field = {}, None, None, None
    for l in ls:
        a = artno(l)
        if a:
            cur, ver, field = a, None, None
            out.setdefault(a, [])
            continue
        m = re.fullmatch(r"\((\d{7}) ?(.*?)\)", l)
        if m and cur:
            d = m.group(1)
            ver = {"d": f"{int(d[:3])}.{d[3:5]}.{d[5:]}", "k": m.group(2) or "修正", "c": [], "r": []}
            out[cur].append(ver)
            field = None
            continue
        if ver is None:
            continue
        if l in ("條文", "理由"):
            field = "c" if l == "條文" else "r"
            continue
        if field:
            ver[field].append(l)
    return out


def dkey(d):
    y, m, dd = d.split(".")
    return (int(y), int(m), int(dd))


def iso(d):
    y, m, dd = dkey(d)
    return f"{y + 1911:04d}-{m:02d}-{dd:02d}"


def apply_predecessor(lid, arts, out, cutoff):
    """依 data-src/predecessors.json，在全文修正的理由前註明來自舊法第幾條，並附上舊法條文（o 欄）。"""
    p = os.path.join(ROOT, "data-src", "predecessors.json")
    conf = json.load(open(p, encoding="utf-8")).get(lid) if os.path.exists(p) else None
    if not conf:
        return
    # 舊法＝本次全文修正前施行之版本：只取前一次全文修正（含）以後的條文，排除更早已失效之條號
    prev = sorted({v["d"] for vs in arts.values() for v in vs
                   if v["k"] == "全文修正" and dkey(v["d"]) < dkey(cutoff)}, key=dkey)
    pf = prev[-1] if prev else None
    old = {}
    for a, vs in arts.items():
        before = [v for v in vs if dkey(v["d"]) < dkey(cutoff) and (not pf or dkey(v["d"]) >= dkey(pf))]
        if before and "".join(before[-1]["c"]).strip() not in ("（刪除）", "(刪除)"):
            old[a] = before[-1]
    name = conf["name"]
    used = set()
    for a, es in out.items():
        full = next((e for e in es if e["a"] == "全文修正" and e["d"] == iso(cutoff)), None)
        if not full:
            continue
        src, ref = conf.get("src", {}).get(a), conf.get("ref", {}).get(a)
        if src:
            note = f"【舊法對照】本條由{name}{'、'.join(src)}修正移列。"
        elif ref:
            note = f"【舊法對照】本條新增，參照{name}{'、'.join(ref)}。"
        else:
            if "條次變更" in full["r"][:12]:
                print(f"  警告：第{a}條理由為條次變更，但 predecessors.json 未列舊法條號")
            note = f"【舊法對照】本條新增，{name}無相當條文。"
        full["r"] = note + "\n" + full["r"]
        nums = []
        for s in (src or ref or []):
            m = re.match(r"第(\d+(?:-\d+)?)條", s)
            if m and m.group(1) not in nums:
                nums.append(m.group(1))
        for n in nums:
            v = old.get(n)
            if not v:
                print(f"  警告：舊法無第{n}條")
                continue
            used.add(n)
            parts = [s[len(f"第{n}條"):] for s in (src or ref) if re.match(rf"第{n}條(?!\d)", s)]
            parts = [x for x in parts if x]
            es.append({"d": iso(v["d"]), "a": "舊法", "o": f"{name}第{n}條" + (f"（{'、'.join(parts)}）" if parts else ""),
                       "c": "\n".join(v["c"]), "r": "\n".join(v["r"])})
    gone = sorted((n for n in old if n not in used), key=lambda x: [int(p) for p in x.split("-")])
    print(f"  {name}未移列至新法之條文：第{'、'.join(gone)}條")
    # 供 App「新舊條文對照表」使用
    return {"name": name, "short": conf.get("short", ""), "date": iso(cutoff),
            "src": conf.get("src", {}), "ref": conf.get("ref", {}),
            "gone": {n: "\n".join(old[n]["c"]) for n in gone}}


def fetch(lid):
    law = json.load(open(os.path.join(D, "laws", lid + ".json"), encoding="utf-8"))
    single = search(law["name"])
    h = get(single)
    hist = next((href for href, t in links(h) if t == "法條沿革"), None)
    if not hist:
        raise SystemExit(f"{law['name']}：找不到法條沿革")
    arts = parse(lines(get(hist)))
    full = [v["d"] for vs in arts.values() for v in vs if v["k"] == "全文修正"]
    cutoff = max(full, key=dkey) if full else None
    out = {}
    for a, vs in arts.items():
        keep = []
        for v in vs:
            if cutoff and dkey(v["d"]) < dkey(cutoff):
                continue
            y, m, dd = dkey(v["d"])
            keep.append({"d": f"{y + 1911:04d}-{m:02d}-{dd:02d}", "a": v["k"], "c": "\n".join(v["c"]), "r": "\n".join(v["r"])})
        if keep:
            out[a] = keep[::-1]
    # 書載立法理由（三民六法「謹按」等，OCR 校對後存於 data-src/book_reasons）補入空白之制定理由
    bp = os.path.join(os.path.dirname(D), "data-src", "book_reasons", lid + ".json")
    if os.path.exists(bp):
        for a, pieces in json.load(open(bp, encoding="utf-8")).items():
            for e in out.get(a, []):
                if e["a"] == "制定" and not e["r"]:
                    e["r"] = "\n\n".join(pieces) + "\n\n（錄自三民書局《六法全書》所載民法立法理由）"
    pred = apply_predecessor(lid, arts, out, cutoff) if cutoff else None
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from build_study import jsave
    jsave(os.path.join(D, "history", lid + ".json"), out, "__LAW_HISTORY__", lid)
    valid = set()
    for it in law["items"]:
        if it.get("t") != "A":
            continue
        valid.add(it["id"])
        for k in ("hc", "hr", "ho"):
            it.pop(k, None)
        h = out.get(it["id"])
        if h:
            it["hc"] = len(h)
            if any(e["r"] for e in h):
                it["hr"] = 1
            if len(h) > 1:
                it["ho"] = 1
    law["hasHistory"] = True
    law.pop("pred", None)
    if pred:
        law["pred"] = pred
    jsave(os.path.join(D, "laws", lid + ".json"), law, "__LAW_DATA__", lid)
    ip = os.path.join(D, "index.json")
    index = json.load(open(ip, encoding="utf-8"))
    for l in index["laws"]:
        if l["id"] == lid:
            l["hasHistory"] = True
            l.pop("hasPred", None)
            if pred:
                l["hasPred"] = True
    jsave(ip, index, "__LAWS_INDEX__")
    miss = [a for a in out if a not in valid]
    nr = sum(1 for vs in out.values() for v in vs if v["r"])
    print(f"{lid} {law['name']}：{len(out)} 條、{nr} 則理由" + (f"（起自 {cutoff} 全文修正）" if cutoff else "")
          + (f"；本站無此條號：{miss}" if miss else ""))


def main():
    ids = sys.argv[1:]
    if ids == ["--all"]:
        ids = sorted(p[:-5] for p in os.listdir(os.path.join(D, "history")) if p.endswith(".json"))
    for lid in ids:
        fetch(lid)


if __name__ == "__main__":
    main()
