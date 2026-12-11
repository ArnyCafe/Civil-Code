#!/usr/bin/env python3
"""舊職保法體系與災保法體系之規範意旨對照：data-src/compare.json → data/interp/compare.json，
並為「不再適用」之舊規定在法規附註加註狀態（data/index.json 與 data/laws/<id>.json 的 note、stale 欄）。
用法：python3 tools/build_compare.py
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_study import jsave  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = json.load(open(os.path.join(ROOT, "data-src", "compare.json"), encoding="utf-8"))
idx_p = os.path.join(ROOT, "data", "index.json")
idx = json.load(open(idx_p, encoding="utf-8"))
names = {L["id"]: L["name"] for L in idx["laws"]}

STALE_NOTE = ("自民國111年5月1日起不再適用（勞工職業災害保險及保護法第106條第2項），未經廢止程序；"
              "施行前發生之職業災害，依同法第103至106條仍可能適用本規定。新制請見「🔁 新法對照」。")

out = {}
for e in src["entries"]:
    for lid, _ in e["old"] + e["new"]:
        if lid not in names:
            sys.exit(f"compare.json 引用不存在之法規：{lid}")
    for side, mine, other in (("old", e["old"], e["new"]), ("new", e["new"], e["old"])):
        for lid, label in mine:
            out.setdefault(lid, []).append({
                "gist": e["gist"], "side": side, "self": label, "rel": e.get("relation", "取代"),
                "other": [[o, names[o], ol] for o, ol in other], "diff": e["diff"],
            })
jsave(os.path.join(ROOT, "data", "interp", "compare.json"), out, "__INTERP__", "compare")

stale = src["stale"]
for L in idx["laws"]:
    if L["id"] in stale:
        L["name"] = stale[L["id"]]
        L["note"] = STALE_NOTE
        L["stale"] = True
    if L["id"] in out:
        L["cmp"] = len(out[L["id"]])
    else:
        L.pop("cmp", None)
jsave(idx_p, idx, "__LAWS_INDEX__")
for lid, name in stale.items():
    p = os.path.join(ROOT, "data", "laws", lid + ".json")
    d = json.load(open(p, encoding="utf-8"))
    d["name"], d["note"], d["stale"] = name, STALE_NOTE, True
    jsave(p, d, "__LAW_DATA__", lid)
print(f"對照 {len(src['entries'])} 組、涉及 {len(out)} 部法規；標示不再適用 {len(stale)} 部")
