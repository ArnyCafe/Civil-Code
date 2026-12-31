#!/usr/bin/env python3
"""由每日法令新訊資料產生可訂閱 RSS 與逐日補看頁。

輸入：data/news.json（sources[].items）＋ data/featured.json（精選判決），
只取有 rssDate 的選定項目，依 rssDate 逐日整理。
輸出：
  feed.xml              大六法版（edition=both+full）
  labor/feed.xml        勞動版（edition=both+labor）
  rss-archive/index.html 逐日彙整補看頁（兩版分段）
每日一則 RSS item，含當日三單元（重要釋令、司法新聞、精選判決）原本內容；
歷史日期全部保留、不截斷，新訂閱者可補看之前內容。
對外分享規則：不標 AI選入。

每日推送流程：9 點推送前，先把當日選定內容寫入 news.json／featured.json，
再跑 `python3 tools/build_rss.py`，把 feed.xml、labor/feed.xml、
rss-archive/index.html 與當日資料同一批推送；推送後線上驗證 feed 已含當日。
"""
import html
import json
import pathlib
from datetime import datetime, timezone, timedelta

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = "https://arnycafe.github.io/Civil-Code/"
TAIPEI = timezone(timedelta(hours=8))
SECTIONS = ["重要釋令", "司法新聞", "精選判決"]
EDITIONS = {
    "full": {"label": "大六法版", "keep": {"both", "full"},
             "feed": ROOT / "feed.xml", "feed_url": SITE + "feed.xml",
             "home": SITE, "title": "六法全書每日法令新訊（大六法版）",
             "desc": "重要釋令、司法新聞、精選判決，每日一則彙整；歷史逐日保留，可補看。"},
    "labor": {"label": "勞動版", "keep": {"both", "labor"},
              "feed": ROOT / "labor" / "feed.xml", "feed_url": SITE + "labor/feed.xml",
              "home": SITE + "labor/", "title": "勞動實務六法全書每日法令新訊（勞動版）",
              "desc": "勞動法重要釋令、司法新聞、精選判決，每日一則彙整；歷史逐日保留，可補看。"},
}


def esc(s):
    return html.escape(str(s or ""), quote=True)


def cat_label(item):
    c = item.get("category") or ""
    return "重要釋令" if c == "法規新訊" else c


def load_items():
    news = json.loads((ROOT / "data/news.json").read_text(encoding="utf-8"))
    feat = json.loads((ROOT / "data/featured.json").read_text(encoding="utf-8"))
    items = []
    for src in news.get("sources", []):
        for it in src.get("items", []):
            if it.get("rssDate"):
                items.append(dict(it, _src=it.get("source") or src.get("name", "")))
    for it in feat.get("items", []):
        if it.get("rssDate"):
            title = " ".join(x for x in [it.get("court"), it.get("caseNo"), it.get("title")] if x)
            items.append(dict(it, title=title, category=it.get("category") or "精選判決",
                              _src=it.get("source") or "精選判決"))
    return items


def item_html(it):
    meta = "・".join(x for x in [it.get("date", ""), it.get("_src", "")] if x)
    out = [f"<h3>{esc(it.get('title'))}</h3>"]
    if meta:
        out.append(f"<p><small>{esc(meta)}</small></p>")
    body = it.get("summary") or it.get("gist") or ""
    if body:
        out.append(f"<p>{esc(body)}</p>")
    if it.get("arts"):
        out.append(f"<p>相關條文：{esc(it['arts'])}</p>")
    if it.get("effectiveDate"):
        out.append(f"<p>生效日：{esc(it['effectiveDate'])}</p>")
    if it.get("employerAction"):
        out.append(f"<p>雇主要做什麼：{esc(it['employerAction'])}</p>")
    if it.get("content"):
        out.append(f"<pre>{esc(it['content'])}</pre>")
    links = list(it.get("links") or [])
    if it.get("url") and all(l.get("url") != it["url"] for l in links):
        links.append({"label": "原始連結", "url": it["url"]})
    if links:
        out.append("<ul>" + "".join(
            f'<li><a href="{esc(l["url"])}">{esc(l.get("label") or l["url"])}</a></li>'
            for l in links) + "</ul>")
    return "\n".join(out)


def day_html(date, items):
    y, m, d = (int(x) for x in date.split("-"))
    out = [f"<p>選用於{y}年{m}月{d}日RSS，共{len(items)}則。</p>"]
    for sec in SECTIONS:
        group = [i for i in items if cat_label(i) == sec]
        if not group:
            continue
        out.append(f"<h2>{sec}（{len(group)}）</h2>")
        out.extend(item_html(i) for i in group)
    other = [i for i in items if cat_label(i) not in SECTIONS]
    if other:
        out.append(f"<h2>其他（{len(other)}）</h2>")
        out.extend(item_html(i) for i in other)
    return "\n".join(out)


def by_day(items, keep):
    days = {}
    for it in items:
        if it.get("edition") in keep:
            days.setdefault(it["rssDate"], []).append(it)
    for v in days.values():
        v.sort(key=lambda i: i.get("rssOrder") or 99)
    return dict(sorted(days.items(), reverse=True))


def build_feed(key, days):
    ed = EDITIONS[key]
    now = datetime.now(TAIPEI)
    parts = ['<?xml version="1.0" encoding="UTF-8"?>',
             '<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" '
             'xmlns:atom="http://www.w3.org/2005/Atom">', "<channel>",
             f"<title>{esc(ed['title'])}</title>",
             f"<link>{esc(ed['home'])}</link>",
             f"<description>{esc(ed['desc'])}</description>",
             "<language>zh-Hant</language>",
             f'<atom:link href="{esc(ed["feed_url"])}" rel="self" type="application/rss+xml"/>',
             f"<lastBuildDate>{now.strftime('%a, %d %b %Y %H:%M:%S %z')}</lastBuildDate>"]
    for date, items in days.items():
        y, m, d = (int(x) for x in date.split("-"))
        pub = datetime(y, m, d, 9, 0, tzinfo=TAIPEI)
        body = day_html(date, items)
        parts += ["<item>",
                  f"<title>{y}年{m}月{d}日法令新訊（{ed['label']}）</title>",
                  f"<link>{esc(SITE + 'rss-archive/#' + key + '-' + date)}</link>",
                  f'<guid isPermaLink="false">civil-code-{key}-{date}</guid>',
                  f"<pubDate>{pub.strftime('%a, %d %b %Y %H:%M:%S %z')}</pubDate>",
                  f"<description>{esc('、'.join(SECTIONS))}共{len(items)}則，逐日彙整原本內容。</description>",
                  f"<content:encoded><![CDATA[{body.replace(']]>', ']]]]><![CDATA[>')}]]></content:encoded>",
                  "</item>"]
    parts += ["</channel>", "</rss>", ""]
    ed["feed"].parent.mkdir(parents=True, exist_ok=True)
    ed["feed"].write_text("\n".join(parts), encoding="utf-8")


def build_archive(all_days):
    css = ("body{font-family:-apple-system,'PingFang TC','Microsoft JhengHei',sans-serif;"
           "background:#f3ead8;color:#2b2620;margin:0;padding:16px;line-height:1.7}"
           "main{max-width:760px;margin:0 auto}h1{font-size:22px}h2{font-size:18px;color:#8f2a20;"
           "border-bottom:1px solid #ddd0b8;padding-bottom:4px}h3{font-size:16px;margin:18px 0 4px}"
           "a{color:#1e3a5f}details{background:#fbf6ea;border:1px solid #ddd0b8;border-radius:12px;"
           "padding:10px 14px;margin:10px 0}summary{font-weight:700;cursor:pointer}"
           "pre{white-space:pre-wrap;font-size:13px}.sub a{display:inline-block;margin:0 8px 8px 0;"
           "padding:6px 12px;border:1px solid #ddd0b8;border-radius:999px;background:#fbf6ea;"
           "text-decoration:none;font-weight:700}"
           ".help{background:#fbf6ea;border:2px solid #8f2a20;border-radius:16px;padding:18px 20px;margin:16px 0;font-size:19px;line-height:2}"
           ".help h2{font-size:24px;border:0;margin:0 0 8px}.help h3{font-size:21px}"
           ".help ol{margin:8px 0;padding-left:28px}.help li{margin:10px 0}"
           ".bigbtn{display:block;width:100%;box-sizing:border-box;margin:14px 0;padding:16px;font-size:21px;font-weight:700;text-align:center;border-radius:14px;border:2px solid #1e3a5f;background:#1e3a5f;color:#fff;text-decoration:none;cursor:pointer}"
           ".bigbtn.line{background:#06c755;border-color:#06c755}")
    out = ["<!DOCTYPE html>", '<html lang="zh-Hant"><head><meta charset="UTF-8">',
           '<meta name="viewport" content="width=device-width, initial-scale=1">',
           "<title>每日法令新訊逐日彙整｜六法全書</title>",
           f"<style>{css}</style></head><body><main>",
           "<h1>每日法令新訊逐日彙整</h1>",
           "<p>訂閱 RSS，每日一則；之前沒訂閱到的，在這裡逐日補看原本內容。</p>",
           '<p class="sub"><a href="../labor/feed.xml">訂閱勞動版 RSS</a>'
           '<a href="../feed.xml">訂閱大六法版 RSS</a>'
           '<a href="../labor/">勞動六法</a><a href="../">大六法</a></p>',
           '<section class="help" id="how-to-subscribe">',
           "<h2>不會訂閱也沒關係，這樣看最簡單</h2>",
           "<p>不熟悉手機操作也沒關係。</p><p>第一次使用，照下面一步一步來就好。</p><p>不用註冊。</p><p>不用付費。</p><p>不用密碼。</p>",
           "<h3>方法一：加到手機桌面（最簡單）</h3>",
           "<ol><li>先把這一頁加到手機桌面。</li>"
           "<li>iPhone 用 Safari：點下方「分享」圖示。</li><li>再點「加入主畫面」。</li>"
           "<li>iPhone 用 Chrome：點「分享」。</li><li>再點「加入主畫面」。</li>"
           "<li>Android 用 Chrome：點右上角三個點。</li><li>再點「加到主畫面」。</li>"
           "<li>以後每天點桌面上的圖示打開。</li><li>點日期，就能看那天的新訊。</li>"
           "<li>以前的日期也都在下面，可以慢慢補看。</li></ol>",
           "<h3>方法二：請家人或朋友幫忙設定一次</h3>",
           "<p>把勞動版連結傳給家人或朋友。</p><p>請家人或朋友幫忙裝 RSS 閱讀器，貼上連結。</p>"
           "<p>裝好以後，每天打開閱讀器就能看。</p>",
           '<button class="bigbtn" id="copy-labor" type="button">複製勞動版連結</button>',
           '<a class="bigbtn line" href="https://line.me/R/share?text=https%3A%2F%2Farnycafe.github.io%2FCivil-Code%2Flabor%2Ffeed.xml">用 LINE 傳給家人或朋友</a>',
           "<p>勞動版連結：https://arnycafe.github.io/Civil-Code/labor/feed.xml</p>",
           "<p>點開連結如果看到一堆英文亂碼，不要怕。</p><p>那是給閱讀器看的，關掉就好，不會壞。</p>",
           "<p>看不懂時，用方法一就好。</p></section>",
           "<script>document.getElementById('copy-labor').addEventListener('click',function(){"
           "var u='https://arnycafe.github.io/Civil-Code/labor/feed.xml';var b=this;"
           "function ok(){b.textContent='已複製，請貼到 LINE 傳給家人或朋友';}"
           "if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(u).then(ok,function(){window.prompt('請複製這個連結',u);});}"
           "else{window.prompt('請複製這個連結',u);}});</script>"]
    for key, days in all_days.items():
        out.append(f"<h2>{EDITIONS[key]['label']}</h2>")
        for date, items in days.items():
            y, m, d = (int(x) for x in date.split("-"))
            out.append(f'<details id="{key}-{date}"><summary>{y}年{m}月{d}日（{len(items)}則）</summary>')
            out.append(day_html(date, items))
            out.append("</details>")
    out += ["</main></body></html>", ""]
    dst = ROOT / "rss-archive" / "index.html"
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_text("\n".join(out), encoding="utf-8")


def main():
    items = load_items()
    all_days = {}
    for key, ed in EDITIONS.items():
        days = by_day(items, ed["keep"])
        all_days[key] = days
        build_feed(key, days)
        total = sum(len(v) for v in days.values())
        print(f"{key}: {len(days)} days, {total} items -> {ed['feed'].relative_to(ROOT)}")
        for date, v in days.items():
            print(f"  {date}: {len(v)}")
    build_archive(all_days)
    print("archive -> rss-archive/index.html")


if __name__ == "__main__":
    main()
