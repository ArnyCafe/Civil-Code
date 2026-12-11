#!/usr/bin/env python3
"""子法命令反查：依 App 內已有的條文交叉參照（data/laws/*.json 的 r 欄）與母法（parent 欄），
為每部勞動母法產生「哪些命令引用了本條」與「本法之子法命令一覽」。

用法：python3 tools/build_regs.py   （匯入或修正法規後執行；會同步 index.json 的 parent / regs 欄）

對象（母法）：分類為「勞動法規」之法律，以及任何被勞動法規命令指為母法之法規（如身心障礙者權益保障法）。
來源：分類為「勞動法規」「勞動法規命令」之法規條文。
輸出：data/regs/<母法 id>.json(.js)，window.__REGS__[id]
  { "arts": { "<條號>": [ {"law", "name", "art", "no"}, … ] },
    "children": [ {"law", "name", "cat"}, … ] }      ← parent 指向本法之子法（含各分類）
index.json：每部法規加 parent（若有）；母法加 regs = 引用筆數 + 子法數（App 據此決定是否載入）。
"""
import glob
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_study import jsave  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, "data")
OUT = os.path.join(D, "regs")
SRC_CATS = ("勞動法規", "勞動法規命令")
os.makedirs(OUT, exist_ok=True)

idx = json.load(open(os.path.join(D, "index.json"), encoding="utf-8"))
order = {l["id"]: i for i, l in enumerate(idx["laws"])}
laws = {}
for l in idx["laws"]:
    p = os.path.join(D, "laws", l["id"] + ".json")
    if os.path.exists(p):
        laws[l["id"]] = json.load(open(p, encoding="utf-8"))

targets = {lid for lid, l in laws.items() if l["category"] == "勞動法規"}
targets |= {l["parent"] for l in laws.values() if l["category"] == "勞動法規命令" and l.get("parent") in laws}

regs = {t: {"arts": {}, "children": []} for t in targets}
seen = set()
for lid in sorted(laws, key=order.get):
    law = laws[lid]
    if law["category"] not in SRC_CATS:
        continue
    for it in law["items"]:
        if it.get("t") != "A":
            continue
        for r in it.get("r") or []:
            if len(r) < 4 or r[2] not in targets or r[2] == lid:
                continue
            key = (r[2], r[3], lid, it["id"])
            if key in seen:
                continue
            seen.add(key)
            regs[r[2]]["arts"].setdefault(r[3], []).append(
                {"law": lid, "name": law["name"], "art": it["id"], "no": it.get("no", "")})
for lid in sorted(laws, key=order.get):
    p = laws[lid].get("parent")
    if p in regs:
        regs[p]["children"].append({"law": lid, "name": laws[lid]["name"], "cat": laws[lid]["category"]})

for old in glob.glob(os.path.join(OUT, "*.json")):
    if os.path.basename(old)[:-5] not in regs:
        os.remove(old)
        os.remove(old[:-5] + ".js")
for t, v in regs.items():
    jsave(os.path.join(OUT, t + ".json"), v, "__REGS__", t)

# 舊版：勞基法 regs 存在 interp/labor_std.json，已移至 data/regs/
ip = os.path.join(D, "interp", "labor_std.json")
if os.path.exists(ip):
    base = json.load(open(ip, encoding="utf-8"))
    if base.pop("regs", None) is not None:
        jsave(ip, base, "__INTERP__", "labor_std")

for e in idx["laws"]:
    l = laws.get(e["id"], {})
    e.pop("parent", None)
    e.pop("regs", None)
    if l.get("parent") in laws:
        e["parent"] = l["parent"]
    if e["id"] in regs:
        v = regs[e["id"]]
        n = sum(len(x) for x in v["arts"].values()) + len(v["children"])
        if n:
            e["regs"] = n
jsave(os.path.join(D, "index.json"), idx, "__LAWS_INDEX__")

for t in sorted(regs, key=order.get):
    v = regs[t]
    print(f"{laws[t]['name']}: {len(v['arts'])} 條被引用（{sum(len(x) for x in v['arts'].values())} 筆）、子法 {len(v['children'])} 部")
