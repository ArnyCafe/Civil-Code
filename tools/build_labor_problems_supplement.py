#!/usr/bin/env python3
"""由補充題庫簡答草稿＋分類索引產生勞動問題補充資料。

輸出 data/labor-problems-supplement.json 與 .js 鏡像。
法條 chips 只取能對應站內法規與條號者；指導原則、函釋、釋字、
分級表等無法對應條文者列入 metadata.unmapped，不硬做連結。
"""
import argparse
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DEFAULT_DRAFT = pathlib.Path.home() / "workspace/your_files/臺灣勞動法補充題庫100題-簡答草稿-待審.md"
DEFAULT_INDEX = pathlib.Path.home() / "workspace/work/labor-faq-supplement/臺灣勞動法問答合編-分類索引初稿.md"

# 待核處補查結果（2026-12-25 查官方／網路來源；查不到者依推理並標 AI推論）
OVERRIDES = {
    89: {
        "sourceType": "官方來源",
        "sourceName": "勞動力發展署外國人勞動權益網、直接聘僱專區",
        "replace": [("（待核：必載事項之法規依據本批未查原文）",
                     "（勞動力發展署說明：家庭看護工休假依勞動契約辦理，每7日至少1日休假，未休應給加班費）")],
        "append": "補充查證：雇主聘僱外國人許可及管理辦法第66條明定，雇主依勞動契約給付工資，除外國人應負擔項目外應全額以現金直接給付，並檢附中文與本國文字對照薪資明細表；欠薪可據此向主管機關申訴。",
        "extraRefs": "雇主聘僱外國人許可及管理辦法第66條",
    },
    90: {
        "sourceType": "官方來源",
        "sourceName": "勞動部105年3月1日勞動條3字第1050130362號函",
        "replace": [("（待核：境外勞務適用範圍之行政函釋本批未查）", "")],
        "append": "補充查證：勞動部105年3月1日勞動條3字第1050130362號函指出，勞工與臺灣母公司具僱傭關係而基於借調至國外子公司工作者，勞動契約未終止，自有我國勞動基準法之適用；若與母公司合意終止、另與國外子公司成立勞動契約者，則無我國勞動基準法之適用。境外遠距員工選用臺灣法時，應先區分是借調續存原契約，還是另訂新契約，再處理工作地強制規範。",
    },
    4: {
        "sourceType": "AI推論",
        "sourceName": "依消費者保護法第2條定義推理",
        "replace": [("（待核：消費者保護法是否適用勞動契約有爭議，本批未查）",
                     "（AI推論：消費者保護法第2條所稱消費者，係以消費為目的而為交易、使用商品或接受服務者；勞工提供勞務換取工資，並非消費關係，原則不適用消費者保護法，定型化勞動條款應改依民法第247條之1與誠信原則審查）")],
        "extraRefs": "消費者保護法第2條；民法第247條之1",
    },
    28: {
        "sourceType": "網路來源",
        "sourceName": "臺灣護師醫療產業工會整理勞動部114年3月21日勞動條3字第1140147851號函",
        "replace": [("（待核原文）", "")],
        "append": "補充查證：勞動部114年3月21日勞動條3字第1140147851號函表示，延長工作時間縱未足30分鐘或1小時，仍應依實際出勤時間計給延時工資，例如加班20分鐘即換算為20/60小時計給加班費。一律截尾至18:00與此不符。",
    },
    40: {
        "sourceType": "官方來源",
        "sourceName": "行政院勞工委員會83年5月11日台勞動2字第35290號函（勞動部勞動法令查詢系統）",
        "replace": [("（待核原文）", "")],
        "append": "補充查證：行政院勞工委員會83年5月11日台勞動2字第35290號函明定，停工可歸責於雇主（含雇主經營風險）者工資照給；可歸責於勞工者雇主得不給薪；不可歸責於雙方者勞工不必補服勞務、雇主亦不必發給工資，另有約定從其約定。無論何種情形，均不得單方以特休、補休或事假扣抵。",
    },
}

ALIASES = {
    "勞基法": "勞動基準法",
    "個資法": "個人資料保護法",
    "刑法": "中華民國刑法",
    "職安法": "職業安全衛生法",
    "性平法": "性別平等工作法",
}


def load_laws():
    idx = json.loads((ROOT / "data/index.json").read_text(encoding="utf-8"))
    by_name = {}
    articles = {}
    for law in idx["laws"]:
        by_name[law["name"]] = law
        for short in law.get("shorts") or []:
            # 過短通稱簡稱（民／公司／保險／土地等）會誤命中一般用語，排除
            if len(short) <= 2 and short not in ("刑法", "憲法"):
                continue
            by_name.setdefault(short, law)
    for alias, name in ALIASES.items():
        if name in by_name:
            by_name[alias] = by_name[name]
    return by_name, articles


def article_ids(law_id, cache):
    if law_id not in cache:
        path = ROOT / "data/laws" / f"{law_id}.json"
        if not path.exists():
            cache[law_id] = set()
        else:
            data = json.loads(path.read_text(encoding="utf-8"))
            cache[law_id] = {
                str(item["id"]) for item in data.get("items", [])
                if item.get("t") == "A" and item.get("id") is not None
            }
    return cache[law_id]


def expand_range(start, end):
    """start/end 為 (base, sub|None)，回傳條號字串清單。"""
    sb, ss = start
    eb, es = end
    if ss is not None and es is not None and sb == eb and es >= ss and es - ss <= 12:
        return [f"{sb}-{s}" for s in range(ss, es + 1)]
    if ss is None and es is None and eb >= sb and eb - sb <= 12:
        return [str(n) for n in range(sb, eb + 1)]
    if eb - sb > 12:
        print(f"警告：條號範圍第{sb}至{eb}條逾12條，只取首尾，請人工確認", file=sys.stderr)
    return [f"{sb}-{ss}" if ss else str(sb), f"{eb}-{es}" if es else str(eb)]


def parse_article_expr(text, pos):
    """在 text[pos:]（以「第」開頭）解析條號列舉，回傳 (條號清單, 結束位置) 或 None。

    支援：第24條、第24、30、32條、第9、24條之1、24條之2、
    第27至29、37條、第64條至第69條、第22條之1至第22條之3。
    第X項／第X款不解析（回傳 None 或在該處停止列舉）。
    """
    i = pos
    arts = []
    first = True
    has_tiao_any = False
    while True:
        if text.startswith("第", i):
            i += 1
        elif not first and not (i < len(text) and text[i].isdigit()):
            break
        m = re.match(r"(\d+)", text[i:])
        if not m:
            return (arts, i) if arts else None
        base = int(m.group(1))
        i += len(m.group(1))
        sub = None
        has_tiao = False
        if text.startswith("條", i):
            has_tiao = True
            has_tiao_any = True
            i += 1
            m2 = re.match(r"之(\d+)", text[i:])
            if m2:
                sub = int(m2.group(1))
                i += len(m2.group(0))
        elif i < len(text) and text[i] in "項款點號":
            return (arts, i) if arts else None
        # 範圍
        if text.startswith("至", i):
            j = i + 1
            if text.startswith("第", j):
                j += 1
            m3 = re.match(r"(\d+)", text[j:])
            if m3:
                eb = int(m3.group(1))
                j += len(m3.group(1))
                es = None
                end_tiao = False
                if text.startswith("條", j):
                    end_tiao = True
                    j += 1
                    m4 = re.match(r"之(\d+)", text[j:])
                    if m4:
                        es = int(m4.group(1))
                        j += len(m4.group(0))
                # 第27至29、37條：範圍本身無「條」，但列舉後段有「條」
                list_tiao = bool(re.match(r"(?:[、，及]第?\d+(?:條之\d+|條)?)*條", text[j:]))
                if end_tiao or has_tiao or list_tiao:
                    has_tiao_any = True
                    arts.extend(expand_range((base, sub), (eb, es)))
                    i = j
                else:
                    # 第4至6項之類：非條號範圍
                    return (arts, i) if arts else None
            else:
                arts.append(f"{base}-{sub}" if sub else str(base))
        else:
            arts.append(f"{base}-{sub}" if sub else str(base))
        first = False
        # 列舉分隔：、，及 後接數字或第數字（且非項款點號）
        if i < len(text) and text[i] in "、，及":
            j = i + 1
            k = j + 1 if text.startswith("第", j) else j
            m5 = re.match(r"\d+", text[k:])
            if m5:
                after = k + len(m5.group(0))
                # 第6款／第6項／第3點／第740號：停止
                if after < len(text) and text[after] in "項款點號":
                    break
                i = j
                continue
            break
        break
    # 第2、3點／第1、2款等列舉全程無「條」者不是條號，不得誤掛
    return (arts, i) if arts and has_tiao_any else None


def extract_refs(source_text, by_name, cache, unmapped, invalid, qn):
    """從法源文字抽取 (law_id, law_name, art)；無法對應者記入 unmapped。"""
    text = re.sub(r"\s+", "", source_text).replace("���", "法")
    # 括號內註記不抽條號（待核、新制說明等）
    text_no_paren = re.sub(r"（[^）]*）", "", text)
    names = sorted(by_name.keys(), key=len, reverse=True)
    refs = []
    seen = set()
    # 找出法規名稱出現位置
    hits = []
    for name in names:
        start = 0
        while True:
            p = text_no_paren.find(name, start)
            if p < 0:
                break
            hits.append((p, p + len(name), name))
            start = p + len(name)
    hits.sort()
    # 去除被較長名稱涵蓋的短名命中（如「民法」在「涉外民事法律適用法」內不存在此例，
    # 但「勞動基準法」涵蓋「勞基法」外的位置需處理）
    filtered = []
    for h in hits:
        if any(h[0] >= f[0] and h[1] <= f[1] and h != f for f in hits):
            continue
        if h not in filtered:
            filtered.append(h)
    hits = filtered
    for idx, (s, e, name) in enumerate(hits):
        seg_end = hits[idx + 1][0] if idx + 1 < len(hits) else len(text_no_paren)
        seg = text_no_paren[e:seg_end]
        # 法源以；／。分段：段後是另一個法源（指導原則、函釋等），
        # 其條號不得串入本法（如「民法第482條；…指導原則第2、3點」）
        seg = re.split(r"[；。]", seg, maxsplit=1)[0]
        # 以「，」連接的非法規法源（要點／指導原則／釋字）不得串入本法
        seg = re.split(r"要點|指導原則|釋字", seg, maxsplit=1)[0]
        # 「就業服務法第5條、施行細則第1條之1」：施行細則承接母法名稱
        parts = [(by_name[name], seg)]
        sub_name = name + "施行細則"
        if sub_name not in by_name:
            sub_name = by_name[name]["name"] + "施行細則"
        if "施行細則" in seg and sub_name in by_name:
            main_seg, sub_seg = seg.split("施行細則", 1)
            parts = [(by_name[name], main_seg), (by_name[sub_name], sub_seg)]
        found = 0
        for law, part in parts:
            pos = 0
            while True:
                p = part.find("第", pos)
                if p < 0:
                    break
                parsed = parse_article_expr(part, p)
                if not parsed:
                    pos = p + 1
                    continue
                arts, endpos = parsed
                for art in arts:
                    key = (law["id"], art)
                    if art not in article_ids(law["id"], cache):
                        invalid.append(f"補充第{qn}題 {law['name']}第{art}條（站內無此條）")
                        continue
                    if key not in seen:
                        seen.add(key)
                        refs.append({"law": law["id"], "lawName": law["name"], "art": art})
                        found += 1
                pos = max(endpos, p + 1)
        if found == 0 and "第" in seg:
            unmapped.append(f"補充第{qn}題 {name}{seg.split('；')[0].rstrip('。')}" )
    # 完全無法對應的法源片段（指導原則、函、釋字、要點等）
    for seg in re.split(r"[；。]", text_no_paren):
        if not seg:
            continue
        if any(name in seg for name in names):
            continue
        if re.search(r"第\d|字第|釋字|分級表|準則|要點|原則", seg):
            unmapped.append(f"補充第{qn}題 {seg}")
    return refs


def clean_answer(lines):
    out = []
    for line in lines:
        s = line.rstrip()
        s = s.replace("���", "法")
        s = re.sub(r"\*\*(.+?)\*\*", r"\1", s)
        if s.startswith("- "):
            s = s[2:]
        elif s.startswith("  - "):
            s = "・" + s[4:]
        out.append(s)
    while out and not out[0].strip():
        out.pop(0)
    while out and not out[-1].strip():
        out.pop()
    return "\n".join(out)


def parse_draft(path):
    text = path.read_text(encoding="utf-8")
    items = []
    group = ""
    appendix_sub = ""
    in_appendix = False
    cur = None
    for line in text.splitlines():
        if line.startswith("## 待 Arny 裁示清單"):
            break
        m = re.match(r"## (.+)", line)
        if m:
            title = re.sub(r"（續）$", "", m.group(1).strip())
            if title.startswith("附編"):
                in_appendix = True
                appendix_sub = re.sub(r"^附編\s*", "", title)
                appendix_sub = re.sub(r"（\d+ 題）$", "", appendix_sub).strip()
                group = f"補充題庫・附編：{appendix_sub}" if appendix_sub and "其他勞動法規" not in appendix_sub else group
            else:
                in_appendix = False
                group = f"補充題庫・{title}"
            cur = None
            continue
        m = re.match(r"### 原第 (\d+) 題｜(.+)", line)
        if m:
            cur = {"n": int(m.group(1)), "q": m.group(2).strip(),
                   "group": group, "lines": [], "source": ""}
            items.append(cur)
            continue
        m = re.match(r"### (.+)", line)
        if m and in_appendix:
            appendix_sub = m.group(1).strip()
            group = f"補充題庫・附編：{appendix_sub}"
            cur = None
            continue
        if cur is not None:
            if line.startswith("- **法源**"):
                cur["source"] = line.split("：", 1)[1].strip() if "：" in line else line
            cur["lines"].append(line)
    return items


def parse_index_sources(path):
    """附編主要法源（原題號 -> 法源文字）。"""
    sources = {}
    if not path.exists():
        return sources
    for line in path.read_text(encoding="utf-8").splitlines():
        m = re.match(r"- 原第 (\d+) 題｜[^｜]+｜(.+)", line)
        if m:
            sources[int(m.group(1))] = m.group(2).strip()
    return sources


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--draft", default=str(DEFAULT_DRAFT))
    ap.add_argument("--index", default=str(DEFAULT_INDEX))
    args = ap.parse_args()
    by_name, cache = load_laws()
    items = parse_draft(pathlib.Path(args.draft))
    index_sources = parse_index_sources(pathlib.Path(args.index))
    if len(items) != 100:
        sys.exit(f"題數不是 100：{len(items)}")
    nums = [it["n"] for it in items]
    if sorted(nums) != list(range(1, 101)):
        sys.exit(f"原題號不完整或重複：{sorted(nums)}")
    unmapped, invalid = [], []
    out_items = []
    total_refs = 0
    for it in items:
        refs = extract_refs(it["source"], by_name, cache, unmapped, invalid, it["n"])
        # 併入分類索引附編主要法源；第68題索引法源為舊誤（第12條之1），草稿已更正，不併
        if it["n"] in index_sources and it["n"] != 68:
            extra = extract_refs(index_sources[it["n"]], by_name, cache, unmapped, invalid, it["n"])
            seen = {(r["law"], r["art"]) for r in refs}
            for r in extra:
                if (r["law"], r["art"]) not in seen:
                    refs.append(r)
                    seen.add((r["law"], r["art"]))
        ov = OVERRIDES.get(it["n"], {})
        if ov.get("extraRefs"):
            extra = extract_refs(ov["extraRefs"], by_name, cache, unmapped, invalid, it["n"])
            seen = {(r["law"], r["art"]) for r in refs}
            for r in extra:
                if (r["law"], r["art"]) not in seen:
                    refs.append(r)
                    seen.add((r["law"], r["art"]))
        if not refs:
            sys.exit(f"補充第{it['n']}題無法對應任何法條 chip")
        answer = clean_answer(it["lines"])
        for old, new in ov.get("replace", []):
            answer = answer.replace(old, new)
        if ov.get("append"):
            answer += "\n" + ov["append"]
        if not answer.strip():
            sys.exit(f"補充第{it['n']}題無答案")
        total_refs += len(refs)
        out_items.append({
            "id": f"s{it['n']}",
            "n": it["n"],
            "label": f"補充第{it['n']}題",
            "section": "supplement",
            "group": it["group"],
            "q": it["q"],
            "a": answer,
            "refs": refs,
            "sourceType": ov.get("sourceType", "通說／一般說法"),
            "sourceName": ov.get("sourceName", ""),
        })
    # 去重 unmapped/invalid 保序
    unmapped = list(dict.fromkeys(unmapped))
    invalid = list(dict.fromkeys(invalid))
    if invalid:
        sys.exit("法源引用站內無此條，請修正法源或補收法規：\n" + "\n".join(invalid))
    source_counts = {}
    for it in out_items:
        source_counts[it["sourceType"]] = source_counts.get(it["sourceType"], 0) + 1
    data = {
        "title": "臺灣勞動法補充題庫 100 題",
        "note": "答案為通說或一般說法，Arny 審查中，不代表其見解；使用者可修改自己的答案版本（只存本機）。",
        "count": len(out_items),
        "refCount": total_refs,
        "sourceCounts": source_counts,
        "unmapped": unmapped,
        "invalid": invalid,
        "items": out_items,
    }
    json_path = ROOT / "data/labor-problems-supplement.json"
    js_path = ROOT / "data/labor-problems-supplement.js"
    payload = json.dumps(data, ensure_ascii=False, indent=1)
    json_path.write_text(payload + "\n", encoding="utf-8")
    js_path.write_text(
        "/* 勞動六法 L11：補充題庫 100 題（tools/build_labor_problems_supplement.py 產生，勿手改） */\n"
        "window.SixLawsLaborProblemsSupplement = " + payload + ";\n",
        encoding="utf-8")
    groups = {}
    for it in out_items:
        groups[it["group"]] = groups.get(it["group"], 0) + 1
    print(json.dumps({
        "count": len(out_items), "refCount": total_refs, "sourceCounts": source_counts,
        "groups": groups, "unmapped": unmapped, "invalid": invalid,
        "json": str(json_path), "js": str(js_path),
    }, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
