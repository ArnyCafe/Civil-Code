#!/usr/bin/env python3
"""
把編者撰寫的條文題旨套入法規資料，並重建題旨搜尋索引。

輸入：data-src/titles/<法規id>.tsv，每行「條號<TAB>題旨」
輸出：data/laws/<id>.json(.js)、data/search-index.json(.js)

用法：python3 tools/apply_titles.py   （之後再跑 tools/build_study.py）
"""
import glob
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from import_laws import jsave  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, "data")


def main():
    total = 0
    for path in sorted(glob.glob(os.path.join(ROOT, "data-src", "titles", "*.tsv"))):
        lid = os.path.basename(path)[:-4]
        lp = os.path.join(D, "laws", lid + ".json")
        law = json.load(open(lp, encoding="utf-8"))
        titles = {}
        for line in open(path, encoding="utf-8"):
            line = line.rstrip("\n")
            if line.strip():
                aid, ti = line.split("\t", 1)
                titles[aid.strip()] = ti.strip()
        arts = {it["id"]: it for it in law["items"] if it["t"] == "A"}
        missing = [a for a in titles if a not in arts]
        if missing:
            print(f"  ! {lid} 無此條：{missing}")
        n = 0
        for aid, ti in titles.items():
            if aid in arts and arts[aid].get("ti") != ti:
                arts[aid]["ti"] = ti
                n += 1
        if n:
            jsave(lp, law, "__LAW_DATA__", lid)
        total += n
        print(f"{lid}: 套用 {n} 條")

    index = json.load(open(os.path.join(D, "index.json"), encoding="utf-8"))
    sidx = []
    for l in index["laws"]:
        law = json.load(open(os.path.join(D, "laws", l["id"] + ".json"), encoding="utf-8"))
        for it in law["items"]:
            if it["t"] == "A" and it.get("ti") and not it.get("d"):
                sidx.append([l["id"], it["id"], it["ti"]])
    jsave(os.path.join(D, "search-index.json"), sidx, "__SEARCH_INDEX__")
    print(f"共更新 {total} 條題旨；搜尋索引 {len(sidx)} 筆")


if __name__ == "__main__":
    main()
