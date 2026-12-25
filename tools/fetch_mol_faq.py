#!/usr/bin/env python3
"""抓取勞動部全球資訊網「常見問答」全收，輸出 data/labor-faq.json（+ .js 鏡像）。

來源：https://www.mol.gov.tw/1607/28690/2282/（清單 PageSize=40 分頁；
明細頁含主/次分類麵包屑、問題、答案、發布單位與日期、更新日期）。
答案為勞動部官方文字，本工具只做 HTML 消毒（移除 script/style/iframe/
事件屬性/追蹤圖）與連結絕對化，不改寫內容；站內呈現須標明來源與原文連結。

用法：
  python3 tools/fetch_mol_faq.py              # 抓清單與全部明細
  python3 tools/fetch_mol_faq.py --use-cache  # 用 .cache/mol-faq/ 原始 HTML 重跑，不連網

只用 Python 標準函式庫。失敗逐則記錄並在結尾列出，不靜默丟棄。
"""
import argparse
import html
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "https://www.mol.gov.tw"
LIST_URL = BASE + "/1607/28690/2282/"
CACHE_DIR = os.path.join(ROOT, ".cache", "mol-faq")
OUT_JSON = os.path.join(ROOT, "data", "labor-faq.json")
OUT_JS = os.path.join(ROOT, "data", "labor-faq.js")
INDEX_JSON = os.path.join(ROOT, "data", "index.json")
UA = ("SixLaws-LaborFAQ/1.0 (Taiwan labor codex FAQ sync; "
      "source: mol.gov.tw FAQ; contact: arnycafe@gmail.com)")
PAGE_SIZE = 40

VOID = {"br", "img", "hr", "meta", "link", "input", "col", "wbr", "source"}


# ---------------------------------------------------------------- DOM-lite
class Node:
    __slots__ = ("tag", "attrs", "children")

    def __init__(self, tag, attrs):
        self.tag = tag
        self.attrs = dict(attrs)
        self.children = []


class DomParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node("#root", [])
        self.stack = [self.root]

    def handle_starttag(self, tag, attrs):
        node = Node(tag, attrs)
        self.stack[-1].children.append(node)
        if tag not in VOID:
            self.stack.append(node)

    def handle_startendtag(self, tag, attrs):
        self.stack[-1].children.append(Node(tag, attrs))

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, 0, -1):
            if self.stack[i].tag == tag:
                del self.stack[i:]
                return

    def handle_data(self, data):
        if data:
            self.stack[-1].children.append(data)


def parse_dom(text):
    p = DomParser()
    p.feed(text)
    p.close()
    return p.root


def find_all(node, pred, out=None):
    out = [] if out is None else out
    for c in node.children:
        if isinstance(c, Node):
            if pred(c):
                out.append(c)
            find_all(c, pred, out)
    return out


def has_class(node, cls):
    return cls in (node.attrs.get("class") or "").split()


def text_of(node):
    parts = []

    def walk(n):
        for c in n.children:
            if isinstance(c, str):
                parts.append(c)
            elif c.tag == "br":
                parts.append("\n")
            else:
                walk(c)

    walk(node)
    return re.sub(r"[ \t ]+", " ", "".join(parts)).strip()


# ---------------------------------------------------------------- fetching
def fetch(url, cache_name, use_cache, delay):
    path = os.path.join(CACHE_DIR, cache_name)
    if use_cache and os.path.exists(path):
        with open(path, encoding="utf-8", errors="replace") as f:
            return f.read()
    last_err = None
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=30) as resp:
                raw = resp.read()
            text = raw.decode("utf-8", errors="replace")
            os.makedirs(CACHE_DIR, exist_ok=True)
            with open(path, "w", encoding="utf-8") as f:
                f.write(text)
            if delay:
                time.sleep(delay)
            return text
        except Exception as e:  # noqa: BLE001 - 逐則記錄，結尾彙報
            last_err = e
            time.sleep(2 + attempt * 3)
    raise RuntimeError(f"{url} 抓取失敗：{last_err}")


# ---------------------------------------------------------------- parsing
def parse_list_page(text):
    """回傳 (總筆數, [ {seq, title, sub, unit, published, updated, url, id} ])。"""
    m = re.search(r"共\s*<span>(\d+)</span>\s*筆資料", text)
    total = int(m.group(1)) if m else None
    dom = parse_dom(text)
    rows = []
    # table_list 是外層 div，真正的 table 無 class：取含 /post 連結的 table
    for table in find_all(dom, lambda n: n.tag == "table"):
        for tr in find_all(table, lambda n: n.tag == "tr"):
            tds = [c for c in tr.children if isinstance(c, Node) and c.tag == "td"]
            if len(tds) < 6:
                continue
            links = find_all(tds[1], lambda n: n.tag == "a" and "/post" in (n.attrs.get("href") or ""))
            if not links:
                continue
            href = urllib.parse.urljoin(BASE, links[0].attrs["href"])
            mid = re.search(r"/(\d+)/post/?$", href)
            rows.append({
                "seq": text_of(tds[0]),
                "title": text_of(links[0]),
                "sub": text_of(tds[2]),
                "unit": text_of(tds[3]),
                "published": text_of(tds[4]),
                "updated": text_of(tds[5]),
                "url": href,
                "id": mid.group(1) if mid else href,
            })
    return total, rows


ALLOWED = {"p", "br", "ul", "ol", "li", "table", "thead", "tbody", "tfoot",
           "tr", "td", "th", "strong", "em", "a", "b", "i", "u", "sub", "sup"}
DROP = {"script", "style", "iframe", "noscript", "form", "button", "input",
        "select", "textarea", "object", "embed", "svg", "head", "title"}


def sanitize(node, base_url):
    """消毒答案 HTML：保留排版/表格/連結，移除 script 等與事件屬性。"""
    out = []

    def walk(n):
        for c in n.children:
            if isinstance(c, str):
                out.append(html.escape(c))
                continue
            tag = c.tag
            if tag in DROP:
                continue
            if tag == "img":  # 內容圖（公式/流程圖）保留；1x1 追蹤圖移除
                src = urllib.parse.urljoin(base_url, c.attrs.get("src") or "")
                w = c.attrs.get("width") or ""
                h = c.attrs.get("height") or ""
                tiny = (w.replace(".", "", 1).isdigit() and float(w) <= 1 and
                        h.replace(".", "", 1).isdigit() and float(h) <= 1)
                if tiny or not re.match(r"^https?://", src):
                    alt = (c.attrs.get("alt") or "").strip()
                    if alt:
                        out.append(html.escape(f"［圖：{alt}］"))
                    continue
                alt = (c.attrs.get("alt") or "").strip()
                out.append(f'<img src="{html.escape(src, quote=True)}" '
                           f'alt="{html.escape(alt, quote=True)}" loading="lazy">')
                continue
            if tag == "br":
                out.append("<br>")
                continue
            if tag not in ALLOWED:  # div/span/font/html/body 等：拆殼保留內容
                walk(c)
                continue
            if tag == "a":
                href = urllib.parse.urljoin(base_url, c.attrs.get("href") or "")
                if not re.match(r"^(https?|mailto):", href):
                    walk(c)
                    continue
                out.append(f'<a href="{html.escape(href, quote=True)}" '
                           f'target="_blank" rel="noopener">')
                walk(c)
                out.append("</a>")
                continue
            attrs = ""
            if tag in ("td", "th"):
                for k in ("colspan", "rowspan"):
                    v = c.attrs.get(k) or ""
                    if v.isdigit():
                        attrs += f' {k}="{v}"'
            out.append(f"<{tag}{attrs}>")
            walk(c)
            out.append(f"</{tag}>")

    walk(node)
    s = "".join(out)
    s = re.sub(r"(<br>\s*){3,}", "<br><br>", s)
    s = re.sub(r"<p>\s*</p>", "", s)
    return s.strip()


def parse_detail(text, url):
    dom = parse_dom(text)
    main = sub = ""
    crumbs = find_all(dom, lambda n: has_class(n, "breadcrumb"))
    if crumbs:
        labels = [text_of(a) for a in find_all(crumbs[0], lambda n: n.tag == "a")]
        labels = [x for x in labels if x]
        if len(labels) >= 2:
            main, sub = labels[-2], labels[-1]
    if not main:
        menus = find_all(dom, lambda n: has_class(n, "leftmenu"))
        if menus:
            titles = find_all(menus[0], lambda n: has_class(n, "title"))
            if titles:
                main = text_of(titles[0])

    q = a_html = ""
    for table in find_all(dom, lambda n: n.tag == "table" and has_class(n, "scroltable")):
        for tr in find_all(table, lambda n: n.tag == "tr"):
            ths = [c for c in tr.children if isinstance(c, Node) and c.tag == "th"]
            tds = [c for c in tr.children if isinstance(c, Node) and c.tag == "td"]
            if not ths or not tds:
                continue
            label = text_of(ths[0])
            if label == "問題":
                q = text_of(tds[0])
            elif label == "答案":
                a_html = sanitize(tds[0], url)

    unit = published = updated = ""
    for cls in ("publish_info_down", "publish_info_top"):
        for ul in find_all(dom, lambda n, c=cls: has_class(n, c)):
            for li in find_all(ul, lambda n: n.tag == "li"):
                t = text_of(li)
                m = re.match(r"(發布單位|發布日期|更新日期)\s*[:：]\s*(.*)", t)
                if not m:
                    continue
                if m.group(1) == "發布單位":
                    unit = m.group(2).strip()
                elif m.group(1) == "發布日期":
                    published = m.group(2).strip()
                else:
                    updated = m.group(2).strip()
    return {"main": main, "sub": sub, "q": q, "a": a_html,
            "unit": unit, "published": published, "updated": updated}


# ---------------------------------------------------------------- refs
CN_DIGITS = {"零": 0, "一": 1, "二": 2, "三": 3, "四": 4, "五": 5,
             "六": 6, "七": 7, "八": 8, "九": 9}


def cn_to_int(s):
    if s.isdigit():
        return int(s)
    total, num = 0, 0
    for ch in s:
        if ch in CN_DIGITS:
            num = CN_DIGITS[ch]
        elif ch == "十":
            total += (num or 1) * 10
            num = 0
        elif ch == "百":
            total += (num or 1) * 100
            num = 0
        else:
            return None
    return total + num


def build_ref_extractor():
    with open(INDEX_JSON, encoding="utf-8") as f:
        laws = json.load(f)["laws"]
    name_to_law = {}
    for law in laws:
        name_to_law.setdefault(law["name"], law)
    # 簡稱：長度 >=3 且不歧義者才收（例：勞基法）；歧義簡稱不猜
    short_owners = {}
    for law in laws:
        for s in law.get("shorts") or []:
            if len(s) >= 3 and s != law["name"]:
                short_owners.setdefault(s, set()).add(law["id"])
    by_id = {law["id"]: law for law in laws}
    for s, owners in short_owners.items():
        if len(owners) == 1 and s not in name_to_law:
            name_to_law[s] = by_id[next(iter(owners))]
    names = sorted(name_to_law, key=len, reverse=True)
    pat = re.compile(
        "(" + "|".join(re.escape(n) for n in names) + ")"
        r"\s*第\s*([0-9]+|[零一二三四五六七八九十百]+)\s*條"
        r"(?:\s*之\s*([0-9]+|[零一二三四五六七八九十百]+))?")

    def extract(text):
        refs, seen = [], set()
        for m in pat.finditer(text):
            law = name_to_law[m.group(1)]
            base = cn_to_int(m.group(2))
            if not base:
                continue
            art = str(base)
            if m.group(3):
                sub = cn_to_int(m.group(3))
                if sub:
                    art = f"{base}-{sub}"
            key = (law["id"], art)
            if key in seen:
                continue
            seen.add(key)
            refs.append({"law": law["id"], "lawName": law["name"], "art": art})
        return refs

    return extract


def plain_text(html_str):
    return re.sub(r"<[^>]+>", " ", html_str)


# ---------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--use-cache", action="store_true",
                    help="用 .cache/mol-faq/ 原始 HTML 重跑，不連網")
    ap.add_argument("--delay", type=float, default=0.35,
                    help="每則請求後禮貌延遲秒數（預設 0.35）")
    args = ap.parse_args()

    failures = []
    first = fetch(f"{LIST_URL}?PageSize={PAGE_SIZE}&Page=1",
                  "list-1.html", args.use_cache, args.delay)
    total, rows = parse_list_page(first)
    if total is None:
        failures.append("清單第 1 頁：抓不到總筆數")
        total = len(rows)
    pages = (total + PAGE_SIZE - 1) // PAGE_SIZE
    print(f"清單總計 {total} 則，共 {pages} 頁（每頁 {PAGE_SIZE}）")
    for page in range(2, pages + 1):
        try:
            text = fetch(f"{LIST_URL}?PageSize={PAGE_SIZE}&Page={page}",
                         f"list-{page}.html", args.use_cache, args.delay)
            _, page_rows = parse_list_page(text)
            if not page_rows:
                failures.append(f"清單第 {page} 頁：解析到 0 列")
            rows.extend(page_rows)
        except Exception as e:  # noqa: BLE001
            failures.append(str(e))
    seqs = [r["seq"] for r in rows]
    print(f"清單列數 {len(rows)}，項次 {seqs[0] if seqs else '-'}–{seqs[-1] if seqs else '-'}")
    if len(rows) != total:
        failures.append(f"清單列數 {len(rows)} 與官網總筆數 {total} 不符")

    # 官網清單有完全重複列（同 URL、同標題、同分類出現兩次）：
    # 依 URL 去重保留首次出現，讀者不看到同一題兩次（Arny 2026-12-25 定）。
    seen_urls, unique_rows, duplicate_rows = set(), [], []
    for row in rows:
        if row["url"] in seen_urls:
            duplicate_rows.append(row)
        else:
            seen_urls.add(row["url"])
            unique_rows.append(row)
    if duplicate_rows:
        print(f"清單重複列 {len(duplicate_rows)} 列已去重："
              + "、".join(f"{r['id']} {r['title']}" for r in duplicate_rows))
    rows = unique_rows

    extract_refs = build_ref_extractor()
    items = []
    for i, row in enumerate(rows, 1):
        try:
            text = fetch(row["url"], f"detail-{row['id']}.html",
                         args.use_cache, args.delay)
            d = parse_detail(text, row["url"])
            if not d["q"] or not d["a"]:
                failures.append(f"明細 {row['id']}（{row['title']}）：問題或答案解析為空")
                continue
            item = {
                "id": row["id"],
                "q": d["q"],
                "a": d["a"],
                "main": d["main"],
                "sub": d["sub"] or row["sub"],
                "unit": d["unit"] or row["unit"],
                "published": d["published"] or row["published"],
                "updated": d["updated"] or row["updated"],
                "url": row["url"],
            }
            item["refs"] = extract_refs(item["q"] + " " + plain_text(item["a"]))
            items.append(item)
        except Exception as e:  # noqa: BLE001
            failures.append(f"明細 {row['id']}（{row['title']}）：{e}")
        if i % 50 == 0:
            print(f"  明細 {i}/{len(rows)}")

    categories, cat_index = [], {}
    for it in items:
        key = (it["main"], it["sub"])
        if key not in cat_index:
            cat_index[key] = {"main": it["main"], "sub": it["sub"], "count": 0}
            categories.append(cat_index[key])
        cat_index[key]["count"] += 1
    # 分類排序：主分類依首次出現、次分類依其在該主分類下首次出現（清單本身交錯）
    main_order = {}
    for c in categories:
        main_order.setdefault(c["main"], len(main_order))
    categories.sort(key=lambda c: main_order[c["main"]])  # stable，保留次分類原序

    taipei = timezone(timedelta(hours=8))
    if args.use_cache:  # 以快取原始 HTML 的最新抓取時間為準
        mtimes = [os.path.getmtime(os.path.join(CACHE_DIR, f))
                  for f in os.listdir(CACHE_DIR)] or [time.time()]
        fetched = datetime.fromtimestamp(max(mtimes), taipei)
    else:
        fetched = datetime.now(taipei)
    payload = {
        "source": "勞動部全球資訊網常見問答",
        "sourceUrl": LIST_URL,
        "fetchedAt": fetched.strftime("%Y-%m-%d %H:%M（台北時間）"),
        "count": len(items),
        "listRows": len(rows) + len(duplicate_rows),
        "duplicatesRemoved": len(duplicate_rows),
        "categories": categories,
        "items": items,
    }
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    with open(OUT_JS, "w", encoding="utf-8") as f:
        f.write("window.__LABOR_FAQ__ = ")
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")

    refs_items = sum(1 for it in items if it["refs"])
    refs_total = sum(len(it["refs"]) for it in items)
    print(f"完成：{len(items)} 則，主分類 {len({c['main'] for c in categories})}、"
          f"次分類 {len(categories)}；refs 覆蓋 {refs_items} 則、共 {refs_total} 處")
    for c in categories:
        print(f"  {c['main']}／{c['sub']}：{c['count']}")
    print(f"輸出 {OUT_JSON}（{os.path.getsize(OUT_JSON)} bytes）、"
          f"{OUT_JS}（{os.path.getsize(OUT_JS)} bytes）")
    if failures:
        print(f"失敗 {len(failures)} 項：", file=sys.stderr)
        for f_ in failures:
            print("  - " + f_, file=sys.stderr)
        return 1
    print("失敗 0 項")
    return 0


if __name__ == "__main__":
    sys.exit(main())
