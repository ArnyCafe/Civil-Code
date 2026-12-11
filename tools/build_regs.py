#!/usr/bin/env python3
"""依 App 內已有的條文交叉參照（data/laws/*.json 的 r 欄），找出引用勞基法各條的勞動部命令，
寫入 data/interp/labor_std.json 的 regs 欄位（與 .js 同步更新）。

用法：python3 tools/build_regs.py
結構：regs = { "<勞基法條號>": [ {"law": 法規id, "name": 法規名稱, "art": 條號, "no": "第 N 條"}, … ] }
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_study import jsave  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TARGET = "labor_std"
CATS = ("勞動法規", "勞動法規命令")

idx = json.load(open(os.path.join(ROOT, "data", "index.json"), encoding="utf-8"))
regs, seen = {}, set()
for law in idx["laws"]:
    if law["category"] not in CATS or law["id"] == TARGET:
        continue
    path = os.path.join(ROOT, "data", "laws", law["id"] + ".json")
    if not os.path.exists(path):
        continue
    data = json.load(open(path, encoding="utf-8"))
    for it in data.get("items", []):
        if it.get("t") != "A":
            continue
        for r in it.get("r") or []:
            if len(r) >= 4 and r[2] == TARGET:
                key = (r[3], law["id"], it["id"])
                if key in seen:
                    continue
                seen.add(key)
                regs.setdefault(r[3], []).append({"law": law["id"], "name": law["name"], "art": it["id"], "no": it.get("no", "")})

ip = os.path.join(ROOT, "data", "interp", TARGET + ".json")
base = json.load(open(ip, encoding="utf-8"))
base["regs"] = regs
jsave(ip, base, "__INTERP__", TARGET)
print(f"勞基法 {len(regs)} 條有相關命令；共 {sum(len(v) for v in regs.values())} 筆")
