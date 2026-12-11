#!/usr/bin/env python3
"""把 data-src/scope/<法規 id>.json（適用範圍整理表）併入 data/interp/<法規 id>.json 的 scope 欄，
並依文號對照該檔已有之函釋，補上日期、全文 id 與原文連結。
用法：python3 tools/build_scope.py
"""
import glob
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_study import jsave  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
for src in sorted(glob.glob(os.path.join(ROOT, "data-src", "scope", "*.json"))):
    lid = os.path.basename(src)[:-5]
    ip = os.path.join(ROOT, "data", "interp", lid + ".json")
    base = json.load(open(ip, encoding="utf-8"))
    spec = {k: v for k, v in json.load(open(src, encoding="utf-8")).items() if not k.startswith("_")}
    docs = base.get("docs", {})
    out = {}
    for art, s in spec.items():
        miss = []
        for sec in s["sections"]:
            rows = []
            for who, st, eff, no, memo in sec["rows"]:
                hit = None
                key = (re.findall(r"\d{5,}[A-Z]?", no) or [no])[0] if no else ""
                for did in base.get("arts", {}).get(art, []):
                    if key and key in re.sub(r"\s", "", docs[did]["no"]):
                        hit = did
                        break
                if no and not hit:
                    miss.append(no)
                d = docs.get(hit, {})
                rows.append({"who": who, "st": st, "eff": eff, "no": d.get("no", no), "date": d.get("date", ""), "doc": hit or "", "memo": memo})
            sec["rows"] = rows
        out[art] = s
        print(f"{lid} 第{art}條：{sum(len(x['rows']) for x in s['sections'])} 列" + (f"；查無函釋 {miss}" if miss else ""))
    base["scope"] = out
    jsave(ip, base, "__INTERP__", lid)
