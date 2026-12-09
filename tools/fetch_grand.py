#!/usr/bin/env python3
"""抓取最高法院大法庭裁定（司法院裁判書系統 FJUD）。
用法：python3 tools/fetch_grand.py <輸出 grand_raw.json> <快取資料夾>
原始資料含當事人資訊，請勿提交；以 GRAND_RAW=... python3 tools/build_study.py 轉為 data/grand.json。"""
import re, html, json, os, subprocess, sys, time, urllib.parse
OUT = sys.argv[1]; CACHE = sys.argv[2]; os.makedirs(CACHE, exist_ok=True)
B = "https://judgment.judicial.gov.tw/FJUD/"
CJ = os.path.join(CACHE, "cj.txt")
def curl(args, out):
    for i in range(4):
        r = subprocess.run(["curl", "-sS", "-m", "60", "-b", CJ, "-c", CJ, "-o", out] + args, stderr=subprocess.DEVNULL)
        if r.returncode == 0 and os.path.exists(out) and os.path.getsize(out) > 2000: return open(out, encoding="utf-8", errors="ignore").read()
        time.sleep(3 + 3 * i)
    raise RuntimeError(args)
def form(t, extra):
    f = {}
    for n in ['__VIEWSTATE', '__VIEWSTATEGENERATOR', '__VIEWSTATEENCRYPTED', '__EVENTVALIDATION']:
        m = re.search(r'name="%s" id="%s" value="([^"]*)"' % (n, n), t); f[n] = html.unescape(m.group(1)) if m else ''
    f.update({'judtype': 'JUDBOOK', 'whosub': '1', 'jud_year': '', 'jud_no': '', 'jud_no_end': '', 'jud_title': '', 'jud_jmain': '', 'jud_kw': '', 'KbStart': '', 'KbEnd': '', 'dy1': '', 'dm1': '', 'dd1': '', 'dy2': '', 'dm2': '', 'dd2': '', 'sel_judword': '常用字別', 'ctl00$cp_content$btnQry': '送出查詢'})
    f.update(extra); return urllib.parse.urlencode(f)
def text(s):
    s = re.sub(r"<br\s*/?>", "\n", s); s = html.unescape(re.sub(r"<[^>]+>", "", s))
    return s
links = []
for court, sysx, case in [("TPS","V","台上大"),("TPS","V","台抗大"),("TPS","M","台上大"),("TPS","M","台抗大"),("TPS","M","台非大"),("TPA","A","大")]:
    ad = curl([B + "Default_AD.aspx"], os.path.join(CACHE, "ad.html"))
    data = form(ad, {'jud_court': court, 'jud_sys': sysx, 'jud_case': case})
    rr = curl(["--data", data, B + "Default_AD.aspx"], os.path.join(CACHE, "rr.html"))
    m = re.search(r'qryresultlst\.aspx\?ty=JUDBOOK&amp;q=([0-9a-f]+)', rr)
    if not m: print("no result", court, sysx, case); continue
    q = m.group(1); page = 1
    while True:
        lst = curl([B + f"qryresultlst.aspx?q={q}&sort=DS&page={page}&ty=JUDBOOK"], os.path.join(CACHE, f"l_{court}{sysx}{case}_{page}.html"))
        got = re.findall(r'href="(data\.aspx\?ty=JD&amp;id=[^"]+)"', lst)
        for g in got:
            u = html.unescape(g)
            if u not in links: links.append(u)
        tot = re.search(r'現在第 (\d+) / (\d+) 頁', html.unescape(re.sub(r'<[^>]+>', ' ', lst)).replace('\xa0',' '))
        tot = re.search(r'現在第\s*(\d+)\s*/\s*(\d+)\s*頁', re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', lst))))
        print(court, sysx, case, "page", page, len(got), tot.groups() if tot else None, flush=True)
        if not tot or page >= int(tot.group(2)): break
        page += 1
print("links", len(links), flush=True)
out = []
for u in links:
    idp = urllib.parse.unquote(re.search(r'id=([^&]+)', u).group(1))
    fn = os.path.join(CACHE, "d_" + re.sub(r'[^\w]', '_', idp) + ".html")
    t = curl([B + u], fn)
    m = re.search(r'<div class="htmlcontent">(.*?)</div>\s*</div>', t, re.S) or re.search(r'id="jud"(.*?)<!--', t, re.S)
    body = text(m.group(1) if m else t)
    body = re.sub(r'[ \t　]+', '', body)
    if "本大法庭裁定如下" not in body and "大法庭裁定如下" not in body: continue
    parts = idp.split(",")
    sysname = {"V": "民事", "M": "刑事", "A": "行政"}.get(parts[0][-1], "")
    court = "最高行政法院" if parts[0].startswith("TPA") else "最高法院"
    no = f"{parts[1]}年度{parts[2]}字第{parts[3]}號"
    d = parts[4]; date = f"{int(d[:4])-1911}年{d[4:6]}月{d[6:8]}日"
    lines = [l.strip() for l in body.split("\n") if l.strip()]
    joined = "\n".join(lines)
    mm = re.search(r'主\s*文\n?(.*?)\n\s*理\s*由', joined, re.S)
    main = re.sub(r'\n', '', mm.group(1)).strip() if mm else ""
    issue = ""
    mi = re.search(r'(?:本案|提案之)?法律爭議\n?(.*?)(?:\n[二三四貳參][、．.]|\n本大法庭)', joined, re.S)
    if mi: issue = re.sub(r'\n', '', mi.group(1)).strip()[:600]
    out.append({"ty": "G", "court": court, "sys": sysname, "no": f"{court}{no}{sysname}大法庭裁定" if sysname!="行政" else f"{court}{no}大法庭裁定",
                "date": date, "url": B + u.replace("&ot=in", ""), "main": main, "issue": issue, "full": joined[:20000]})
    print(no, sysname, main[:40], flush=True)
json.dump(out, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print("DONE", len(out))
