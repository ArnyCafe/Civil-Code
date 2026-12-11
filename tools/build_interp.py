#!/usr/bin/env python3
"""把 tools/fetch_mol_fn.py 下載的勞動部行政函釋，整理成 App 資料。

用法：
  python3 tools/build_interp.py <解壓後的 mol_fn_FL014930 資料夾> [法規代碼=FL014930] [法規 id=labor_std]

輸出：
  data/interp/<法規 id>.json(.js)
    { "docs": { "<函釋id>": {unit, no, date, subject, body, src}, … },
      "arts": { "<條號>": ["<函釋id>", …（發文日期由新到舊）] } }

函釋內容取自「主旨」「說明」（新版格式）或「全文內容」（舊版解釋令）。
來源網址即勞動部法令查詢系統，App 會顯示「原文連結」。
"""
import html
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_study import jsave  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser("~/Downloads/mol_fn_FL014930")
LAW = sys.argv[2] if len(sys.argv) > 2 else "FL014930"
LID = sys.argv[3] if len(sys.argv) > 3 else "labor_std"
OUT_DIR = os.path.join(ROOT, "data", "interp")
os.makedirs(OUT_DIR, exist_ok=True)

NAV = re.compile(r"共 \d+ 筆.*?最末筆|隱私權政策.*$|版權所有.*$|勞動法令查詢系統每月週期更新.*?」。|查詢系統每月週期更新.*?」。")


def text_of(path):
    h = open(path, "rb").read().decode("utf-8", "replace")
    h = re.sub(r"<script.*?</script>|<style.*?</style>", " ", h, flags=re.S)
    h = re.sub(r"<br\s*/?>|</p>|</div>|</li>|</tr>", "\n", h, flags=re.I)
    t = html.unescape(re.sub(r"<[^>]+>", " ", h))
    t = re.sub(r"[ \t　\xa0]+", " ", t)
    return re.sub(r"\n\s*\n+", "\n", t).strip()


def field(t, label, stops):
    m = re.search(re.escape(label) + r"\s*(.*?)(?=" + "|".join(re.escape(s) for s in stops) + r"|$)", t, re.S)
    return re.sub(r"\s+", " ", m.group(1)).strip() if m else ""


def roc_iso(s):
    m = re.search(r"民國\s*(\d+)\s*年\s*(\d+)\s*月\s*(\d+)\s*日", s)
    if not m:
        return ""
    y, mo, d = (int(x) for x in m.groups())
    return f"{y + 1911:04d}-{mo:02d}-{d:02d}"


def parse(path):
    t = text_of(path)
    unit = field(t, "發文單位：", ["發文字號："])
    no = field(t, "發文字號：", ["發文日期："])
    date = roc_iso(field(t, "發文日期：", ["資料來源："]))
    ref_line = field(t, "相關法條：", ["（民國", "(民國", "要 旨", "要旨"])
    refs = [re.sub(r"\s+", "", x) for x in re.findall(r"勞動基準法\s*第\s*([\d\-、，,\s]+?)\s*條", t)]
    refs = [x for x in refs]
    subject = field(t, "要 旨：", ["主 旨：", "全文內容：", "共 "]) or field(t, "要旨：", ["主旨：", "全文內容：", "共 "])
    if "主 旨：" in t or "主旨：" in t:
        mt = field(t, "主 旨：", ["說 明：", "說明：", "相關", "共 "])
        ms = field(t, "說 明：", ["相關法條", "共 ", "隱私權"])
        body = (f"主旨：{mt}\n\n說明：{ms}").strip()
    else:
        body = field(t, "全文內容：", ["共 ", "隱私權政策", "版權所有"])
    body = NAV.sub("", body).strip()
    return {"unit": unit, "no": no, "date": date, "ref_line": ref_line, "subject": subject, "body": body}, refs


def law_refs(ref_line):
    """從「相關法條」欄位取出所引勞基法條號，例如「第 21、30、84-1 條」→ ['21','30','84-1']。"""
    out = []
    for m in re.finditer(r"勞動基準法\s*第\s*([\d\-、，,\s]+?)\s*條", ref_line):
        for n in re.split(r"[、，,]", m.group(1)):
            n = re.sub(r"\s+", "", n)
            if re.fullmatch(r"\d+(-\d+)?", n) and n not in out:
                out.append(n)
    return out


def main():
    idx_path = os.path.join(SRC, "index.tsv")
    rows = [l.rstrip("\n").split("\t") for l in open(idx_path, encoding="utf-8") if l.strip()]
    urls, flno_of = {}, {}
    for flno, fname, url in rows:
        urls.setdefault(fname, url.strip())
        flno_of.setdefault(fname, flno)
    files = [f for f in os.listdir(SRC) if f.startswith("fn_") and f.endswith(".html")]
    docs, out, unmapped = {}, {}, 0
    for fname in sorted(files):
        rec, _ = parse(os.path.join(SRC, fname))
        rec["src"] = urls.get(fname, "")
        rec["id"] = re.sub(r"\.html$", "", fname)
        arts = law_refs(rec["ref_line"])
        if not arts:
            # 相關法條未列勞基法條號（只引用他法）：依網站列於第幾條底下（頁碼）對應
            unmapped += 1
            arts = [flno_of[fname]] if fname in flno_of else []
        if not arts:
            continue
        docs[rec["id"]] = {k: rec[k] for k in ("unit", "no", "date", "subject", "body", "src")}
        for a in arts:
            out.setdefault(a, []).append(rec["id"])
    for k in out:
        out[k].sort(key=lambda i: docs[i]["date"] or "", reverse=True)
    ordered = dict(sorted(out.items(), key=lambda kv: [int(x) for x in re.split(r"-", kv[0])]))
    total = sum(len(v) for v in ordered.values())
    print(f"全文 {len(docs)} 份；對應到 {len(ordered)} 個條號；函釋（含跨條重複）{total} 次；僅引他法、依網站頁碼對應 {unmapped} 份")
    jsave(os.path.join(OUT_DIR, f"{LID}.json"), {"docs": docs, "arts": ordered}, "__INTERP__", LID)
    print(f"已寫入 data/interp/{LID}.json（與 .js）")


if __name__ == "__main__":
    main()
