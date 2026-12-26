#!/usr/bin/env python3
"""產出儀表板索引 data/dashboard-index.json 與 data/dashboard-index.js。

資料來源：repo 內 data/（若存在）優先，否則抓 GitHub Pages 線上 data/。
內容：與考試最相關的法律/命令修正（核心95部＋考題掛載數＋近期加權
篩選排序，法律12部、命令8部，不列太細的內部規範與表單費率細節；
修正重點＋十條以下條號內容）、考題分母與
民法實例題號清單、重要釋令、最新憲釋、近日重要判決。
用法：python3 tools/build_dashboard.py [--base-url URL] [--out-dir DIR]
同步：每日新聞 tools/fetch_news.py 更新 news.json 後自動重跑本工具；
全國法規資料庫新訊（電子報同源）觸發修法清單重算；精選判決
featured.json 與新聞共用同一 dashboard-index，大/勞動共用不各修一套。
"""
import argparse, json, re, sys, urllib.request
from pathlib import Path

DEFAULT_BASE = "https://arnycafe.github.io/Civil-Code"

CORE95 = set("""const const_add civil civ_proc crim crim_proc admin_proc admin_lit
comp_exec family non_lit conflict_laws company insurance bill securities maritime
const_proc admin_pen admin_exec state_comp admin_app court_org land land_reg_rules
labor_std lawyer lawyer_ethics crsl local_gov law_d0030001 consumer fair_trade
copyright trademark patent pdpa gov_info law_h0080067 dom_violence trade_secret
labor_union coll_agree labor_disp labor_ins emp_ins labor_occ_ins gender_work
labor_pen tax_coll income_tax vat estate_tax land_tax house_tax fiscal_div taxpayer
ocean_basic territorial_sea eez ship seafarer civil_gen_enf civil_obl_enf
civil_prop_enf civil_fam_enf civil_succ_enf civ_proc_enf crim_enf crim_proc_enf
law_a0030156 law_d0060002 family_rules non_lit_rules law_g0380029 law_g0390003
law_g0400002 labor_std_rules law_i0020005 law_i0020007 law_d0030022 law_j0170002
law_d0050072 law_j0070008 law_j0070002 law_j0150006 union_rules gender_work_rules
labor_ins_rules emp_ins_rules labor_occ_ins_rules labor_pen_rules law_g0340039
law_g0340004 law_g0340097""".split())
# 太細、不列：機關內部規範/參考範例、基金專戶表單類細節
TOO_FINE = re.compile(r"機關內部規範|參考範例|基金|專戶|表單|收費標準|規費|扶助|補助|閱卷|設置標準")


def load(base, root, rel):
    local = root / rel
    if local.exists():
        try:
            return json.loads(local.read_text(encoding="utf-8"))
        except Exception:
            pass
    try:
        with urllib.request.urlopen(f"{base}/{rel}", timeout=30) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception as e:
        print(f"warn: {rel}: {e}", file=sys.stderr)
        return None


def clean(t):
    return re.sub(r"\s+", " ", str(t or "")).strip()


def is_order(law):
    return bool(law.get("parent")) or "法規命令" in (law.get("category") or "") or bool(
        re.search(r"(施行細則|細則|規則|辦法|準則|要點|標準|規程|綱要)$", law.get("name") or ""))


def gist(entries):
    for e in entries:
        r = re.sub(r"^（錄自[^）]*）", "", clean(e.get("r")))
        if r and not r.startswith("謹按"):
            return r[:160] + "…" if len(r) > 160 else r
    return ""


def amend_entry(base, root, law):
    hist = load(base, root, f"data/history/{law['id']}.json")
    entries = []
    if isinstance(hist, dict) and hist:
        latest = max((e.get("d", "") for es in hist.values() for e in es), default="")
        for art, es in hist.items():
            for e in es:
                if e.get("d") == latest:
                    entries.append({"art": art, "action": e.get("a", ""),
                                    "content": e.get("c", ""), "r": e.get("r", "")})
        entries.sort(key=lambda e: float(re.sub(r"[^0-9.]", "", e["art"].replace("-", ".")) or 0))
    out = {"id": law["id"], "name": law["name"], "category": law.get("category", ""),
           "modifiedDate": law.get("modifiedDate", "")}
    if entries:
        out["gist"] = gist(entries)
        out["count"] = len(entries)
        if len(entries) <= 10:
            out["articles"] = [{"art": e["art"], "action": e["action"],
                                "content": e["content"]} for e in entries]
        else:
            out["artList"] = [e["art"] for e in entries]
        return out
    data = load(base, root, f"data/laws/{law['id']}.json") or {}
    note = clean(data.get("note"))
    items = {it["id"]: it for it in data.get("items", []) if it.get("t") == "A"}
    nums, seen = [], set()
    for m in re.finditer(r"第\s*([0-9]+(?:-[0-9]+)?)\s*條", note.split("。")[0]):
        if m.group(1) not in seen:
            seen.add(m.group(1)); nums.append(m.group(1))
    arts = [{"art": n, "action": "", "content": items[n].get("c", "")}
            for n in nums if n in items]
    out["gist"] = note[:200] + "…" if len(note) > 200 else note
    out["count"] = len(nums)
    if arts and len(arts) <= 10:
        out["articles"] = arts
    elif len(nums) > 10:
        out["artList"] = nums
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", default=DEFAULT_BASE)
    ap.add_argument("--root", default=str(Path(__file__).resolve().parent.parent))
    ap.add_argument("--out-dir", default=None)
    a = ap.parse_args()
    root = Path(a.root)
    out_dir = Path(a.out_dir) if a.out_dir else root / "data"
    out_dir.mkdir(parents=True, exist_ok=True)

    index = load(a.base_url, root, "data/index.json") or {}
    laws = [l for l in index.get("laws", []) if l.get("modifiedDate")]
    laws.sort(key=lambda l: l["modifiedDate"], reverse=True)

    exam_index = load(a.base_url, root, "data/exams/index.json") or []
    bylaw = load(a.base_url, root, "data/exams/bylaw.json") or {}
    # 考試相關度：核心95部（或其子法）＋本法典考題掛載題數＋近期加權。
    # 不要太細：內部規範/基金專戶表單類不列；只留最相關，法律12部、命令8部。
    exam_count = {lid: len({(x[0], x[1]) for x in lst}) for lid, lst in bylaw.items()}
    import datetime
    today = datetime.date.today()
    def exam_score(l):
        md = str(l.get("modifiedDate", ""))
        try:
            days = (today - datetime.date(int(md[:4]), int(md[4:6]), int(md[6:8]))).days
        except Exception:
            days = 9999
        recency = 20 if days <= 180 else 10 if days <= 365 else 0
        core = 50 if (l["id"] in CORE95 or l.get("parent") in CORE95) else 0
        return core + min(exam_count.get(l["id"], 0), 200) / 10 + recency, days
    def pick(pool, cap, min_score):
        scored = []
        for l in pool[:160]:
            if exam_score(l)[1] > 540:  # 只看近一年半修正，太舊不算近日修法
                continue
            if TOO_FINE.search((l.get("name") or "") + (l.get("category") or "")):
                continue
            sc, days = exam_score(l)
            if sc >= min_score:
                scored.append((sc, l))
        scored.sort(key=lambda t: (t[0], t[1]["modifiedDate"]), reverse=True)
        out = []
        for sc, l in scored[:cap]:
            e = amend_entry(a.base_url, root, l)
            e["examScore"] = round(sc, 1)
            e["examCount"] = exam_count.get(l["id"], 0)
            e["core"] = l["id"] in CORE95 or l.get("parent") in CORE95
            out.append(e)
        return out
    amend_laws = pick([x for x in laws if not is_order(x)], 12, 30)
    amend_orders = pick([x for x in laws if is_order(x)], 8, 60)  # 命令更嚴：核心子法/高考題才列
    test_of = {x["id"]: x.get("test") for x in exam_index}
    civil_essay = sorted({f"{pid}#{n}" for lid, lst in bylaw.items()
                          if lid.startswith("civil")
                          for pid, n, _ in lst if test_of.get(pid) == 2})
    choice_papers = sorted(x["id"] for x in exam_index if x.get("test") == 1)
    choice_total = sum(x.get("n", 0) for x in exam_index if x.get("test") == 1)

    news = load(a.base_url, root, "data/news.json") or {}
    featured = load(a.base_url, root, "data/featured.json") or {}
    shizi = load(a.base_url, root, "data/shizi.json") or []

    interp = [i for s in news.get("sources", []) for i in s.get("items", [])
              if i.get("category") in ("法規新訊", "重要釋令")]
    interp.sort(key=lambda i: str(i.get("rssDate") or i.get("date") or ""), reverse=True)
    cases = [{"title": i.get("title", ""), "sub": f"{i.get('court','')} {i.get('caseNo','')}".strip()
              + (f"・{i['arts']}" if i.get("arts") else ""),
              "date": i.get("date", ""), "url": i.get("url", ""), "gist": i.get("gist", "")}
             for i in featured.get("items", [])]
    cases += [{"title": i.get("title", ""), "sub": i.get("source", ""),
               "date": i.get("date") or i.get("rssDate", ""), "url": i.get("url", ""),
               "gist": i.get("summary", "")}
              for s in news.get("sources", []) for i in s.get("items", [])
              if i.get("category") == "司法新聞"
              and re.search(r"法院|判決|裁定", i.get("title", "") + i.get("source", ""))]
    cases.sort(key=lambda i: str(i["date"]), reverse=True)

    def sz_key(x):
        m = re.search(r"(\d+)\s*年\s*(\d+)\s*月\s*(\d+)", x.get("date", ""))
        return int(m.group(1)) * 10000 + int(m.group(2)) * 100 + int(m.group(3)) if m else 0
    latest_shizi = [{"no": x.get("no", ""), "date": x.get("date", ""),
                     "gist": str(x["parts"][0][1])[:70] if x.get("parts") else "",
                     "hash": x["arts"][0] if x.get("arts") else "", "url": x.get("url", "")}
                    for x in sorted(shizi, key=sz_key, reverse=True)[:6]]

    # 保留原則：近日修法、判決、新聞都要保留——重生時合併舊索引，
    # 舊項目不因來源輪替或排序改變而被汰除（以 url/標題/法id+日期去重）。
    prev = load(a.base_url, root, "data/dashboard-index.json") or {}
    def merge_keep(new_items, old_items, keyfn):
        seen = {keyfn(i) for i in new_items}
        return new_items + [i for i in (old_items or []) if keyfn(i) not in seen]
    interp = merge_keep(interp, prev.get("interp"),
                        lambda i: (i.get("url") or i.get("link") or "", i.get("title", "")))
    cases = merge_keep(cases, prev.get("cases"),
                       lambda i: (i.get("url", ""), i.get("title", "")))
    # 修法/命令依考試相關篩選，不合併舊清單（太細者汰除）；判決/新聞仍全保留。

    payload = {
        "version": 1,
        "examDates": {"exam1": "2027-08-07", "exam2": "2027-10-24",
                      "note": "116年律師/司法官預定日期，以考選部公告為準，可自填"},
        "exams": {"civilEssayQids": civil_essay, "civilTotal": len(civil_essay),
                  "choicePaperIds": choice_papers, "choiceTotal": choice_total},
        "amendments": {"laws": amend_laws, "orders": amend_orders},
        "interp": interp,  # 新聞/釋令全保留，不截斷
        "shizi": latest_shizi,
        "cases": cases,  # 近日判決全保留，不截斷
        "lawNames": {l["id"]: l["name"] for l in index.get("laws", [])},
    }
    text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    (out_dir / "dashboard-index.json").write_text(text, encoding="utf-8")
    (out_dir / "dashboard-index.js").write_text(
        "window.__DASHBOARD_INDEX__=" + text + ";\n", encoding="utf-8")
    print(f"dashboard-index: laws={len(amend_laws)} orders={len(amend_orders)} "
          f"civilTotal={len(civil_essay)} choiceTotal={choice_total} "
          f"interp={len(payload['interp'])} cases={len(payload['cases'])} bytes={len(text)}")


if __name__ == "__main__":
    main()
