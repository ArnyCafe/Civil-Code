#!/usr/bin/env python3
"""
清理 v25～v27 匯入瑕疵（可重複執行）：
  1. 假條文 id "0"：施行日期附註、法源資訊編、標題重複行 → 併入法規 note；
     「前言」→ note；以「點」為單位卻被誤判為條文模式者（調解注意事項）→ 重新切點。
  2. 條號黏著「本條文有附件」→ 移除並標記 att:1（app 顯示 📎附件）。
  3. 條文尾端 ::: 殘留（勞動部網頁導覽錨點）→ 移除。
  4. 勞動法規命令漏綁母法 → 依第 1 條／法源資訊編之依據（含半形括號、「以下稱本法／本條例」）
     與機關組織法（處務規程、辦事細則、編制表）補綁。
之後執行：RELINK=... python3 tools/import_laws.py /dev/null x.json . 重算互連，並重建下游索引。
"""
import glob
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from import_laws import D, NUM, build_alias, jsave  # noqa: E402

CNP = "一二三四五六七八九十百"
laws = {}
for p in glob.glob(os.path.join(D, "laws", "*.json")):
    d = json.load(open(p, encoding="utf-8"))
    laws[d["id"]] = d
changed = set()
log = []


def add_note(law, txt):
    txt = txt.strip()
    if not txt or txt in (law.get("note") or ""):
        return
    law["note"] = (law.get("note", "") + ("；" if law.get("note") else "") + txt).strip()


# ---- 3. ::: 殘留 ----
for lid, law in laws.items():
    for it in law["items"]:
        if it["t"] == "A" and ":::" in it["c"]:
            ls = [l.replace(":::", "").rstrip() for l in it["c"].split("\n")]
            it["c"] = "\n".join(l for l in ls if l.strip())
            changed.add(lid)

# ---- 2. 本條文有附件 ----
n_att = 0
for lid, law in laws.items():
    for it in law["items"]:
        if it["t"] == "A" and "本條文有附件" in it.get("no", ""):
            it["no"] = it["no"].replace("本條文有附件", "").strip()
            it["att"] = 1
            n_att += 1
            changed.add(lid)

# ---- 1. 假條文 id "0" ----
POINT = re.compile(r"^([%s]+)、" % CNP)
for lid, law in laws.items():
    items = law["items"]
    zeros = [it for it in items if it["t"] == "A" and it["id"] == "0"]
    if not zeros:
        continue
    arts = [it for it in items if it["t"] == "A"]
    if len(arts) - len(zeros) <= 2 and sum(1 for it in zeros if POINT.match(it["c"])) >= 3:
        # 整部以「點」為單位：重新切點
        lines = []
        for it in items:
            if it["t"] != "A":
                continue
            c = it["c"] if it["id"] == "0" else it["no"].replace(" ", "") + it["c"]  # 內文「第X條…」誤判為條文：還原
            for l in c.split("\n"):
                if lines and not re.search(r"[。：；）)」]$", lines[-1]) and not POINT.match(l) and not re.match(r"^（[%s]+）" % CNP, l):
                    lines[-1] += l  # PDF 斷行
                else:
                    lines.append(l)
        new = [it for it in items if it["t"] == "C"]
        cur = None
        for l in lines:
            m = POINT.match(l)
            if m:
                cur = {"t": "A", "id": str(sum(1 for x in new if x["t"] == "A") + 1), "no": m.group(1) + "、", "c": l[m.end():].strip()}
                new.append(cur)
            elif cur:
                cur["c"] += "\n" + l
            else:
                add_note(law, l)
        law["items"] = new
        log.append(f"{lid}：重新切點 {len(zeros)} → {sum(1 for x in new if x['t'] == 'A')} 點")
        changed.add(lid)
        continue
    keep = []
    for it in items:
        if not (it["t"] == "A" and it["id"] == "0"):
            keep.append(it)
            continue
        c = it["c"].strip()
        if c.startswith("前言"):
            add_note(law, "前言：" + c[2:].strip())
        elif c.startswith("┌") or "│" in c:  # 編制表表格：保留為說明
            keep.append(dict(it, id="表", no="編制表"))
        elif c == law["name"] or c.startswith(law["name"]) and len(c) < len(law["name"]) + 40:
            if c != law["name"]:
                add_note(law, c[len(law["name"]):].strip())
        else:
            add_note(law, c.replace("法源資訊編：", ""))
    # 施行附註斷行（第一行未完）合併已於 add_note 中各自加入；修正「…二百十；一、四百…」
    law["note"] = re.sub(r"([%s])；([%s]+、)" % (CNP, CNP), r"\1\2", law.get("note", ""))
    arts = [x for x in keep if x["t"] == "A"]
    if not arts:  # 只有法源說明的編制表：保留一則說明，避免空白法規
        keep.append({"t": "A", "id": "1", "no": "說明", "c": law["note"] or "內容請參閱勞動部法令查詢系統之圖表附檔。"})
        law["note"] = ""
    # 編制表等有說明條目後，id 重複檢查
    ids = [x["id"] for x in keep if x["t"] == "A"]
    assert len(ids) == len(set(ids)), (lid, ids)
    law["items"] = keep
    changed.add(lid)

# ---- 1b. 條文內文以「第二百二十一條」等起行，被誤切成假條文（條號為國字）----
#   合併回前一條；再把夾在內文中的「第 N 條」（阿拉伯數字、條號格式）切回獨立條文。
FAKE_NO = re.compile(r"^第\s*([%s]+)\s*條$" % CNP)
EMBED = re.compile(r"(?:(?<=\n)|(?<=[─┘│]))第 (\d+(?:-\d+)?) 條")
n_fake = 0
for lid, law in laws.items():
    items = law["items"]
    digit_style = sum(1 for x in items if x["t"] == "A" and re.match(r"^第 \d", x.get("no", "")))
    if not digit_style:
        continue
    out = []
    for x in items:
        m = FAKE_NO.match(x.get("no", "")) if x["t"] == "A" else None
        prev = next((y for y in reversed(out) if y["t"] == "A"), None)
        if m and prev is not None:
            prev["c"] = prev["c"] + "第" + m.group(1) + "條" + x["c"]
            prev.pop("r", None)
            n_fake += 1
            changed.add(lid)
            continue
        out.append(x)
    have = {x["id"] for x in out if x["t"] == "A" and x["c"].strip()}
    res = []
    for x in out:
        res.append(x)
        if x["t"] != "A":
            continue
        while True:
            m = EMBED.search(x["c"])
            if not m or m.group(1) in have and m.group(1) != x["id"]:
                break
            nid = m.group(1)
            rest = x["c"][m.end():].strip()
            x["c"] = x["c"][:m.start()].rstrip()
            x.pop("r", None)
            # 已存在之空條文以內容補上；否則新增
            tgt = next((y for y in out if y["t"] == "A" and y["id"] == nid), None)
            if tgt is not None:
                tgt["c"] = rest
            else:
                x = {"t": "A", "id": nid, "no": "第 %s 條" % nid, "c": rest}
                res.append(x)
            have.add(nid)
            n_fake += 1
            changed.add(lid)
    law["items"] = res
    ids = [x["id"] for x in res if x["t"] == "A"]
    assert len(ids) == len(set(ids)), (lid, [i for i in ids if ids.count(i) > 1])
log.append("誤切條文修復 %d 處" % n_fake)

# activeCount/totalCount
for lid in changed:
    law = laws[lid]
    arts = [it for it in law["items"] if it["t"] == "A"]
    law["activeCount"] = sum(1 for a in arts if not a.get("d"))
    law["totalCount"] = len(arts)
    law["chapters"] = [{"idx": i, "indent": it["i"], "text": it["x"]} for i, it in enumerate(law["items"]) if it["t"] == "C"]

# ---- 4. 母法 ----
aliases = build_alias([{"id": l["id"], "name": l["name"], "shorts": l.get("shorts", [])} for l in laws.values()])
BASIS = re.compile(r"依(?:據)?\s*(.{2,40}?)\s*(?:[（(]以下(?:簡)?稱[^）)]{1,8}[）)])?\s*第\s*[" + NUM + r"\d]+\s*條")
ORG = {  # 機關名 → 組織法 id（處務規程、辦事細則、編制表）
}
for l in laws.values():
    if l["name"].endswith("組織法"):
        ORG[l["name"][:-3]] = l["id"]


def find_parent(law):
    first = next((it["c"] for it in law["items"] if it["t"] == "A"), "")
    for src in (first, law.get("note", "")):
        m = BASIS.search(src)
        if not m:
            continue
        cand = re.sub(r"^(?:中華民國)?", "", m.group(1))
        for a, pid in aliases:
            if cand.endswith(a) and pid != law["id"]:
                return pid, "依據：" + cand
    m = re.match(r"(.+?)(?:處務規程|辦事細則|編制表|組織規程|各分署組織準則)$", law["name"])
    if m:
        org = m.group(1)
        if org in ORG:
            return ORG[org], "組織法"
        # 分署、中心等 → 上一層機關組織法
        for name in sorted(ORG, key=len, reverse=True):
            if org.startswith(name):
                return ORG[name], "上級組織法"
    return None, ""


unbound = []
for lid, law in laws.items():
    if law.get("category") != "勞動法規命令" or law.get("parent"):
        continue
    pid, why = find_parent(law)
    if pid:
        law["parent"] = pid
        law["note"] = re.sub(r"；?訂定依據：[^；]*（母法本 App 未收錄）", "", law.get("note", "")).strip("；")
        changed.add(lid)
        log.append(f"母法 {law['name']} → {laws[pid]['name']}（{why}）")
    else:
        unbound.append(law["name"])
        first = next((it["c"] for it in law["items"] if it["t"] == "A"), "")
        m = BASIS.search(first)
        if m and "訂定依據" not in law.get("note", ""):
            add_note(law, "訂定依據：" + re.sub(r"\s*[（(]以下.*?[）)]\s*", "", m.group(0))[1:] + "（母法本 App 未收錄）")
            changed.add(lid)

for lid in sorted(changed):
    jsave(os.path.join(D, "laws", lid + ".json"), laws[lid], "__LAW_DATA__", lid)

index = json.load(open(os.path.join(D, "index.json"), encoding="utf-8"))
for e in index["laws"]:
    l = laws.get(e["id"])
    if l and e["id"] in changed:
        for k in ("note", "activeCount", "totalCount"):
            e[k] = l.get(k, e.get(k))
jsave(os.path.join(D, "index.json"), index, "__LAWS_INDEX__")

print("\n".join(log))
print(f"附件標記 {n_att} 條；更新 {len(changed)} 部")
print(f"仍未綁母法 {len(unbound)} 部：")
for n in unbound:
    print("  ", n)
print("RELINK=" + ",".join(sorted(changed)))
