#!/usr/bin/env python3
"""產出儀表板索引 data/dashboard-index.json 與 data/dashboard-index.js。

資料來源：repo 內 data/（若存在）優先，否則抓 GitHub Pages 線上 data/。
內容：最近法律/命令修正（修正重點＋十條以下條號內容）、考題分母與
民法實例題號清單、重要釋令、最新憲釋、近日重要判決。
用法：python3 tools/build_dashboard.py [--base-url URL] [--out-dir DIR]
"""
import argparse, json, re, sys, urllib.request
from pathlib import Path

DEFAULT_BASE = "https://arnycafe.github.io/Civil-Code"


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
    amend_laws = [amend_entry(a.base_url, root, l) for l in [x for x in laws if not is_order(x)][:30]]  # 近日修法保留最近30部
    amend_orders = [amend_entry(a.base_url, root, l) for l in [x for x in laws if is_order(x)][:30]]  # 近日命令修正保留最近30部

    exam_index = load(a.base_url, root, "data/exams/index.json") or []
    bylaw = load(a.base_url, root, "data/exams/bylaw.json") or {}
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
    prev_amend = prev.get("amendments") or {}
    amend_laws = merge_keep(amend_laws, prev_amend.get("laws"),
                            lambda i: (i.get("id", ""), i.get("modifiedDate", "")))
    amend_orders = merge_keep(amend_orders, prev_amend.get("orders"),
                              lambda i: (i.get("id", ""), i.get("modifiedDate", "")))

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
