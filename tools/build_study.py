#!/usr/bin/env python3
"""
整合「判解・大法庭・問題意識」學習資料，並把各條統計寫回法規檔。

輸入：
  data/laws/<id>.json                 法規條文（由原六法全書資料而來）
  data/rulings/<id>.json              各條相關判解（tools/fetch_rulings_all.py 抓取）
  data-src/grand_raw.json             大法庭裁定原始資料（tools/fetch_grand.py 抓取，可省略）
  data-src/issues.json                編者整理的問題意識 { "lawId:artId": [ {q, a, tag} ] }
輸出：
  data/rulings/<id>.json(.js)         加上 ty=G 大法庭裁定、imp 重要標記
  data/grand.json(.js)                大法庭裁定索引
  data/ruling-index.json(.js)         判解字號 → 條文 對照（搜尋用）
  data/issues.json(.js)
  data/laws/<id>.json(.js)            每條加上 rc（判解數）、ri（重要數）、rg（大法庭數）
  data/index.json(.js)                每部法規加上 rulingCount

用法：python3 tools/build_study.py
"""
import glob
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, "data")
SRC = os.path.join(ROOT, "data-src")

# 編者標記之「重要／常考」大法官解釋（釋字號）。憲法法庭判決、大法庭裁定一律視為重要。
IMPORTANT_C = {
    166, 251, 371, 384, 392, 396, 400, 419, 436, 442, 443, 445, 469, 476, 490, 499, 509, 520, 523,
    530, 535, 542, 552, 554, 567, 576, 582, 584, 585, 587, 603, 617, 623, 631, 636, 644, 653, 654,
    656, 664, 666, 669, 670, 689, 690, 691, 699, 709, 711, 712, 717, 720, 724, 728, 731, 736, 737,
    738, 739, 741, 742, 744, 748, 752, 755, 756, 762, 765, 767, 768, 774, 775, 776, 777, 778, 779,
    780, 784, 785, 786, 791, 792, 793, 794, 796, 797, 799, 800, 801, 802, 803, 804, 805, 806, 807,
    808, 810, 812, 813,
}


def jload(p, default=None):
    if not os.path.exists(p):
        return default
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def jsave(path, obj, js_global=None, js_key=None):
    """Write compact JSON plus a .js twin so the app also works from file://."""
    txt = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    with open(path, "w", encoding="utf-8") as f:
        f.write(txt)
    if js_global:
        jp = path[:-5] + ".js"
        with open(jp, "w", encoding="utf-8") as f:
            if js_key:
                f.write(f"window.{js_global}=window.{js_global}||{{}};window.{js_global}[{json.dumps(js_key)}]={txt};")
            else:
                f.write(f"window.{js_global}={txt};")


def load_exclusions():
    """編者排除清單 tools/ruling_exclusions.json：{(law, art, ty, 字號去空白)}。

    重建時剔除清單內掛載（連帶 ruling-index 與 rc/ri 計數），
    使已移出之誤掛（如民法總則憲判明顯誤掛 47 處）不因重抓/重建復活。
    """
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ruling_exclusions.json")
    if not os.path.exists(p):
        print("警告：找不到 tools/ruling_exclusions.json，排除清單未套用，誤掛可能復活")
        return set()
    data = jload(p, {}) or {}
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

# 編者補掛之大法庭條文（2027-01-01 定性）
GRAND_ARTS_ADD = {
    "112年度台上大字第1305號": ["civil:125", "civil:197"],
    "110年度台上大字第1153號": ["civil:125"],
}

def norm(s):
    s = (s or "").replace("\xa0", " ").replace("　", " ")
    return re.sub(r"[ \t]+", "", s)


def build_alias(index):
    alias = {}
    for law in index["laws"]:
        for a in [law["name"]] + law.get("shorts", []):
            if len(a) >= 2:
                alias.setdefault(a, law["id"])
    extra = {"刑法": "crim", "中華民國刑法": "crim", "民法": "civil", "憲法": "const", "公司法": "company",
             "刑事訴訟法": "crim_proc", "民事訴訟法": "civ_proc", "強制執行法": "comp_exec", "行政訴訟法": "admin_lit",
             "行政程序法": "admin_proc", "勞動基準法": "labor_std", "消費者保護法": "consumer", "土地法": "land",
             "家事事件法": "family", "非訟事件法": "non_lit", "票據法": "bill", "保險法": "insurance", "海商法": "maritime",
             "洗錢防制法": "aml", "毒品危害防制條例": "drug", "槍砲彈藥刀械管制條例": "gun", "個人資料保護法": "pdpa",
             "通訊保障及監察法": "comm_surv", "少年事件處理法": "juvenile", "詐欺犯罪危害防制條例": "fraud",
             "所得稅法": "income_tax", "稅捐稽徵法": "tax_coll", "訴願法": "admin_app", "憲法訴訟法": "const_proc",
             "法院組織法": "court_org", "中華民國刑法施行法": "crim_enf", "刑法施行法": "crim_enf"}
    alias.update(extra)
    return sorted(alias.items(), key=lambda kv: -len(kv[0]))


def cite_arts(text, aliases, valid):
    out = []
    for m in re.finditer(r"第(\d+)條(?:之(\d+))?", text):
        pre = text[max(0, m.start() - 16):m.start()]
        law = None
        for a, lid in aliases:
            if pre.endswith(a):
                # 子字串防護（整類）：別名只是較長法名之後綴時不掛。
                # 例「入出國及移民法第38條」之「民法」前為「移」，是移民法
                # 之尾，不是民法；不得掛 civil:38。別名前一字若為漢字且
                # 非連接/介詞等功能字，視為較長法名之一部，整串不採
                # （更短別名同為其後綴，亦不採）。
                before = pre[:len(pre) - len(a)]
                if before and "\u4e00" <= before[-1] <= "\u9fff" and before[-1] not in "依按就與及和或之為於對將被使令請參照援引適用準違反牴觸求另亦並但若如因所其該本此等":
                    break
                law = lid
                break
        if not law:
            continue
        aid = m.group(1) + ("-" + m.group(2) if m.group(2) else "")
        key = f"{law}:{aid}"
        if key in valid and key not in out:
            out.append(key)
    return out


def process_grand(raw, aliases, valid):
    out = []
    for x in raw:
        full = norm(x.get("full", ""))
        main = ""
        m = re.search(r"主文(.*?)理由", full, re.S)
        if m:
            main = m.group(1).replace("\n", "").strip()
        issue = ""
        for m in re.finditer(r"法律(?:爭議|問題)", full):
            rest = full[m.end():]
            t = re.search(r"\n?(?:[參肆三四][、．]|本大法庭之(?:見解|理由))", rest)
            cand = (rest[:t.start()] if t else rest[:700]).replace("\n", "").strip()
            cand = re.sub(r"^[：:]", "", cand)
            if cand.startswith("（") or cand.startswith("(") or len(cand) < 8:
                continue
            issue = cand[:700]
            break
        if not main or (len(main) < 15 and "駁回" in main):
            continue
        no = x["no"]
        mm = re.search(r"(\d+)年度(台\S+?)字第(\d+)號", no)
        short = f"{mm.group(1)}年度{mm.group(2)}字第{mm.group(3)}號" if mm else no
        local = list(aliases)
        amap = dict(aliases)
        for lm in re.finditer(r"([\u4e00-\u9fff]{2,20}?(?:法|條例))（下稱([^）]{1,10})）", full):
            base = lm.group(1)
            lid = None
            for a, l in aliases:
                if base.endswith(a):
                    lid = l
                    break
            if lid and lm.group(2) not in amap:
                local.append((lm.group(2), lid))
        local.sort(key=lambda kv: -len(kv[0]))
        arts = cite_arts(main + issue, local, valid)
        out.append({
            "ty": "G", "no": no, "short": short, "sys": x.get("sys", ""), "date": x.get("date", ""),
            "url": x.get("url", ""), "main": main, "issue": issue, "arts": arts,
        })
    best = {}
    for g in out:
        k = g["short"] + g["sys"]
        if k not in best or len(g["issue"]) > len(best[k]["issue"]):
            best[k] = g
    out = list(best.values())
    def sk(g):
        m = re.search(r"(\d+)年度\S+?字第(\d+)號", g["short"])
        return (int(m.group(1)), int(m.group(2))) if m else (0, 0)
    out.sort(key=sk, reverse=True)
    return out


def main():
    index = jload(os.path.join(D, "index.json"))
    laws = {}
    valid = set()
    for p in glob.glob(os.path.join(D, "laws", "*.json")):
        law = jload(p)
        laws[law["id"]] = law
        for it in law["items"]:
            if it.get("t") == "A":
                valid.add(f"{law['id']}:{it['id']}")
    aliases = build_alias(index)

    raw = jload(os.environ.get("GRAND_RAW") or os.path.join(SRC, "grand_raw.json"), None)
    if raw is not None:
        grand = process_grand(raw, aliases, valid)
    else:
        grand = jload(os.path.join(D, "grand.json"), [])
    for g in grand:
        for key in GRAND_ARTS_ADD.get(g.get("short"), []):
            if key not in g.setdefault("arts", []):
                g["arts"].append(key)
    jsave(os.path.join(D, "grand.json"), grand, "__GRAND__")
    grand_by_art = {}
    for g in grand:
        for k in g["arts"]:
            grand_by_art.setdefault(k, []).append(g)

    os.makedirs(os.path.join(D, "rulings"), exist_ok=True)
    rindex = []
    rcounts = {}
    for lid, law in sorted(laws.items()):
        rp = os.path.join(D, "rulings", lid + ".json")
        rul = jload(rp, {}) or {}
        # strip previously injected grand rulings, then re-inject
        for aid in list(rul.keys()):
            rul[aid] = [r for r in rul[aid] if r.get("ty") != "G"]
        # 編者排除清單：已移出之誤掛重建不復活（ruling-index/rc 一併不計）
        if EXCLUSIONS:
            n_ex = 0
            for aid in list(rul.keys()):
                kept = [r for r in rul[aid]
                        if (lid, aid, r.get("ty"), re.sub(r"\s", "", r.get("no", ""))) not in EXCLUSIONS]
                n_ex += len(rul[aid]) - len(kept)
                rul[aid] = kept
            if n_ex:
                print(f"{lid}: 排除清單剔除 {n_ex} 處誤掛")
        # 同條同字號同要旨重複整類去重（保留第一則）：如民法§184 之
        # 70年台抗字第406號 JC=A/B 各一則（2027-01-01 債編掛載檢查確定項），
        # 重抓/重建不復活；同字號不同要旨（判例多點）不刪。
        n_dup = 0
        for aid in list(rul.keys()):
            seen_dup, kept_dup = set(), []
            for r in rul[aid]:
                k = (r.get("ty"), re.sub(r"\s", "", r.get("no", "")),
                     json.dumps(r.get("parts"), ensure_ascii=False))
                if k in seen_dup:
                    n_dup += 1
                    continue
                seen_dup.add(k)
                kept_dup.append(r)
            rul[aid] = kept_dup
        if n_dup:
            print(f"{lid}: 同字號同要旨重複去重 {n_dup} 則")
        # 編者新增清單：定性新增掛載重建時補回（已有同字號不重複）
        for (alid, aid), entries in ADDITIONS.items():
            if alid != lid:
                continue
            lst = rul.setdefault(aid, [])
            have = {(r.get("ty"), re.sub(r"\s", "", r.get("no", ""))) for r in lst}
            for e in entries:
                if (e.get("ty"), re.sub(r"\s", "", e.get("no", ""))) not in have:
                    lst.insert(0, dict(e))
                    print(f"{lid}:{aid}: 新增清單補回 {e.get('no')}")
        for key, gl in grand_by_art.items():
            gl_lid, aid = key.split(":", 1)
            if gl_lid != lid:
                continue
            rul.setdefault(aid, [])
            for g in gl:
                # 去重：additions 已補回之大法庭掛載（如112台上大1305@civil:197）
                # 不因 grand arts 注入而重複。
                if any(r.get("ty") == "G" and re.sub(r"\s", "", r.get("no", "")) == re.sub(r"\s", "", g["no"])
                       for r in rul[aid]):
                    continue
                rul[aid].insert(0, {"ty": "G", "no": g["no"], "date": g["date"], "url": g["url"], "main": g["main"], "issue": g["issue"]})
        for aid, lst in list(rul.items()):
            if not lst:
                del rul[aid]
                continue
            for r in lst:
                r.pop("imp", None)
                if r["ty"] == "C":
                    m = re.search(r"(\d+)", r["no"])
                    if m and int(m.group(1)) in IMPORTANT_C:
                        r["imp"] = 1
                snippet = ""
                if r["ty"] == "G":
                    snippet = r["main"][:40]
                rindex.append([r["no"], r["ty"], lid, aid, snippet])
        jsave(rp, rul, "__RULINGS__", lid)
        total = 0
        for it in law["items"]:
            if it.get("t") != "A":
                continue
            lst = rul.get(it["id"], [])
            for k in ("rc", "ri", "rg"):
                it.pop(k, None)
            if lst:
                it["rc"] = len(lst)
                ri = sum(1 for r in lst if r.get("imp") or r["ty"] in ("CJ", "G"))
                rg = sum(1 for r in lst if r["ty"] == "G")
                if ri:
                    it["ri"] = ri
                if rg:
                    it["rg"] = rg
                total += len(lst)
        rcounts[lid] = total
        jsave(os.path.join(D, "laws", lid + ".json"), law, "__LAW_DATA__", lid)

    jsave(os.path.join(D, "ruling-index.json"), rindex, "__RULING_INDEX__")

    for l in index["laws"]:
        l["rulingCount"] = rcounts.get(l["id"], 0)
    jsave(os.path.join(D, "index.json"), index, "__LAWS_INDEX__")

    issues = jload(os.path.join(SRC, "issues.json"), {}) or {}
    issues = {k: v for k, v in issues.items() if not k.startswith("_")}
    # 大法庭法律問題 → 自動成為相關條文的「問題意識」
    for g in grand:
        if not g["issue"]:
            continue
        for k in g["arts"]:
            issues.setdefault(k, []).append({"q": g["issue"], "a": f"【{g['sys']}大法庭 {g['short']}】{g['main']}", "tag": "大法庭"})
    bad = [k for k in issues if k not in valid]
    if bad:
        print("警告：問題意識條號不存在：", bad[:20])
    jsave(os.path.join(D, "issues.json"), issues, "__ISSUES__")

    n_r = sum(rcounts.values())
    print(f"判解 {n_r} 筆（{len(rindex)} 索引）、大法庭 {len(grand)} 則（對應 {len(grand_by_art)} 條）、"
          f"問題意識 {sum(len(v) for v in issues.values())} 則／{len(issues)} 條")


if __name__ == "__main__":
    main()
