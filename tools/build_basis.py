#!/usr/bin/env python3
"""
勞動基準法子法（法規命令）之母法依據與立法院修正理由。

對每部以勞動基準法為母法的子法，取其第 1 條所稱「依勞動基準法第X條（第Y項）規定訂定之」，
再依勞基法該條之沿革（data/history/labor_std.json，來自立法院法條沿革）列出修正理由。
MOJ 全國法規資料庫「沿革」所列公布修正日（MOJ_AMEND）與立法院議決日逐一比對；
找不到對應之立法院修正理由者標記「理由缺」，並列出舊法（若可得）。

輸出：data/interp/basis.json（與 .js）：
  { <子法 id>: { art, para, text, hist: [ {d, mod, a, r, miss} ] } }

用法：python3 tools/build_basis.py
"""
import datetime
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
from build_study import jsave  # noqa: E402

D = os.path.join(ROOT, "data")

# 全國法規資料庫（MOJ）勞基法「沿革」中，影響各條之「總統公布令」修正日（民國→西元，已人工核對）。
# 1984 年制定（73.7.30 公布）另列。
MOJ_AMEND = {
    "28": ["2015-02-04"],
    "43": [],
    "45": ["2013-12-11"],
    "49": ["2002-12-25"],
    "56": ["2002-06-12", "2015-02-04"],
    "72": ["2000-07-19"],
    "74": ["2016-12-21"],
    "83": [],
    "85": [],
}
MOJ_ENACT = "1984-07-30"

CN = {"零": 0, "〇": 0, "一": 1, "二": 2, "兩": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9}
UNIT = {"十": 10, "百": 100, "千": 1000}


def cn2int(s):
    total, cur = 0, 0
    for ch in s:
        if ch in CN:
            cur = CN[ch]
        elif ch in UNIT:
            total += (cur or 1) * UNIT[ch]
            cur = 0
        else:
            return None
    return total + cur


BASIS = re.compile(r"勞動基準法(?:（以下簡稱本法）)?第([〇一二三四五六七八九十百零兩]+)條(?:之[〇一二三四五六七八九十]+)?(?:第([〇一二三四五六七八九十百]+)項)?")


def parse_basis(first_text):
    m = BASIS.search(first_text)
    if not m:
        return None
    art = str(cn2int(m.group(1)))
    para = f"第 {cn2int(m.group(2))} 項" if m.group(2) else ""
    return art, para, m.group(0)


def days_between(a, b):
    da = datetime.date(int(a[:4]), int(a[5:7]), int(a[8:10]))
    db = datetime.date(int(b[:4]), int(b[5:7]), int(b[8:10]))
    return (db - da).days


def iso(d):
    return f"{d[:4]}-{d[4:6]}-{d[6:8]}"


def main():
    hist = json.load(open(os.path.join(D, "history", "labor_std.json"), encoding="utf-8"))
    out = {}
    warnings = []
    for p in sorted(os.listdir(os.path.join(D, "laws"))):
        if not p.endswith(".json"):
            continue
        law = json.load(open(os.path.join(D, "laws", p), encoding="utf-8"))
        if law.get("parent") != "labor_std":
            continue
        first = next((i["c"] for i in law["items"] if i["t"] == "A"), "")
        b = parse_basis(first)
        if not b:
            warnings.append(f"{law['id']}：第1條未找到勞基法依據")
            continue
        art, para, text = b
        entries = hist.get(art, [])
        rows = []
        # 母法沿革：制定與各次修正（以 MOJ 公布日為準，立法院議決日於其前）
        for ent in entries:
            if ent.get("a") not in ("修正", "制定", "全文修正"):
                continue
            rows.append({"d": ent["d"], "a": ent["a"], "r": ent.get("r", "")})
        rows.sort(key=lambda x: x["d"])
        matched = set()
        result = []
        for mod in MOJ_AMEND.get(art, []):
            cand = [r for r in rows if r["a"] != "制定" and 0 <= days_between(r["d"], mod) <= 120]
            if cand:
                r = max(cand, key=lambda x: x["d"])
                matched.add(r["d"])
                result.append({"d": r["d"], "mod": mod, "a": r["a"], "r": r["r"], "miss": False})
            else:
                result.append({"d": "", "mod": mod, "a": "修正", "r": "", "miss": True})
                warnings.append(f"{law['id']} 第{art}條 {mod} 修正：找不到立法院修正理由（理由缺）")
        for r in rows:
            if r["a"] == "制定" and not any(x["d"] == r["d"] for x in result):
                result.append({"d": r["d"], "mod": MOJ_ENACT, "a": "制定", "r": r["r"], "miss": False})
        result.sort(key=lambda x: x["mod"])
        out[law["id"]] = {"art": art, "para": para, "text": text, "hist": result}
        print(f"{law['id']:<24} 第{art}條{para}  沿革 {len(result)} 筆")

    jsave(os.path.join(D, "interp", "basis.json"), out, "__INTERP__", "basis")
    for w in warnings:
        print("⚠️", w)
    print(f"完成：{len(out)} 部子法")


if __name__ == "__main__":
    main()
