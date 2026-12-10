#!/usr/bin/env python3
"""歷屆律師考試試題：從考選部「考畢試題查詢」下載並轉成 App 用的資料。

用法：
  python3 tools/build_exams.py --fetch   # 下載 102 年起律師考試第一試、第二試試題與測驗題答案（存 .cache/moex）
  python3 tools/build_exams.py           # 由 .cache/moex 的 PDF 產生 data/exams/

輸出：
  data/exams/index.json(.js)   各份試卷：{id, roc, test(1/2), subject, group, n, hasAns}
  data/exams/<id>.json(.js)    {id, …, qs:[{n, q, o:[A..D], a:"B", refs:["civil:184", …]}]}
                               申論題無 o／a，q 內以換行分隔子題。
  data/exams/refs.json(.js)    {"civil:184": [["113-1-0201", 5], …]}，條文 → 引用該條的考題

依著作權法第 9 條第 1 項第 5 款，依法令舉行之各類考試試題不得為著作權之標的。
需要 pdftotext（poppler-utils）。
"""
import html, http.cookiejar, json, os, re, ssl, subprocess, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, ".cache", "moex")
OUT = os.path.join(ROOT, "data", "exams")
U = "https://wwwq.moex.gov.tw/exam/wFrmExamQandASearch.aspx"
FIRST_YEAR = 2013  # 民國 102 年

# ---------------------------------------------------------------- 下載
_ctx = ssl.create_default_context(cafile=os.environ.get("SSL_CERT_FILE") or None)
_op = urllib.request.build_opener(urllib.request.HTTPSHandler(context=_ctx),
                                  urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
_op.addheaders = [("User-Agent", "Mozilla/5.0")]


def get(u, data=None):
    if data is not None:
        data = urllib.parse.urlencode(data).encode()
    return _op.open(u, data, timeout=120).read()


def fields(h):
    d = {}
    for m in re.finditer(r'<input[^>]*type="hidden"[^>]*>', h):
        n = re.search(r'name="([^"]+)"', m.group(0))
        v = re.search(r'value="([^"]*)"', m.group(0))
        if n:
            d[n.group(1)] = html.unescape(v.group(1)) if v else ""
    return d


def options(h, name):
    m = re.search(r'<select name="%s".*?</select>' % re.escape(name), h, re.S)
    return re.findall(r'<option[^>]*value="([^"]*)"[^>]*>([^<]*)', m.group(0)) if m else []


YS, YE, EC = ("ctl00$holderContent$wUctlExamYearStart$ddlExamYear",
              "ctl00$holderContent$wUctlExamYearEnd$ddlExamYear", "ctl00$holderContent$ddlExamCode")


def fetch():
    os.makedirs(CACHE, exist_ok=True)
    h0 = get(U).decode("utf-8")
    years = [int(v) for v, _ in options(h0, YS) if v.isdigit() and int(v) >= FIRST_YEAR]
    catalog = []
    for y in sorted(years):
        d = fields(h0)
        d.update({YS: str(y), YE: str(y), "ctl00$holderContent$btnYear": "依考試年度設定考試簡稱"})
        hy = get(U, d).decode("utf-8")
        for code, title in options(hy, EC):
            if "律師" not in title:
                continue
            d = fields(hy)
            d.update({YS: str(y), YE: str(y), EC: code, "ctl00$holderContent$btnSearch": "查詢"})
            h = get(U, d).decode("utf-8")
            cls = dict(re.findall(r'<label for="ctl00_holderContent_chk_%s_(\d+)">([^<]+)</label>' % code, h))
            pick = [c for c, n in cls.items() if n.endswith("律師") and "司法官" not in n] or \
                   [c for c, n in cls.items() if "律師" in n]
            seen = set()
            for c in pick:
                subs = re.findall(r'<label for="ctl00_holderContent_chk_%s_%s_(\d+)" class="exam-title">([^<]+)</label>(.*?)</td>'
                                  % (code, c), h, re.S)
                for s, name, rest in subs:
                    if s in seen:
                        continue
                    seen.add(s)
                    has_s = "t=S&amp;" in rest
                    ent = {"year": y, "roc": y - 1911, "code": code, "exam": title, "cls": cls[c], "c": c, "s": s,
                           "subject": html.unescape(name).strip(), "hasAns": has_s}
                    for t in ("Q", "S") if has_s else ("Q",):
                        fn = os.path.join(CACHE, f"{code}_{c}_{s}_{t}.pdf")
                        if not os.path.exists(fn):
                            b = get(f"https://wwwq.moex.gov.tw/exam/wHandExamQandA_File.ashx?t={t}&code={code}&c={c}&s={s}&q=1")
                            if b[:4] != b"%PDF":
                                print("  非 PDF：", fn)
                                continue
                            open(fn, "wb").write(b)
                            time.sleep(0.5)
                    catalog.append(ent)
                    print(y - 1911, code, cls[c], ent["subject"])
            hy = h
    json.dump(catalog, open(os.path.join(CACHE, "catalog.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)


# ---------------------------------------------------------------- 解析
PUA = re.compile(r'[-]')
OPT = {0xE18C: "A", 0xE18D: "B", 0xE18E: "C", 0xE18F: "D", 0xE190: "E"}
SUB = {0xE129 + i: f"（{c}）" for i, c in enumerate("一二三四五六七八九十")}
CIRC = {0xE0C6 + i: chr(0x2460 + i) for i in range(20)}


def pdftext(fn, mode="-raw"):
    return subprocess.run(["pdftotext", mode, fn, "-"], capture_output=True, text=True).stdout


def clean_lines(t):
    out = []
    for l in t.split("\n"):
        s = l.strip()
        if not s or s == "|":
            continue
        if re.fullmatch(r'(代號|頁次)[:：]?', s) or re.match(r'^(代號|頁次)[:：]', s) or re.fullmatch(r'\d+[－-]\d+', s) or re.fullmatch(r'\|?\s*\d{4,5}', s):
            continue
        out.append(s)
    return out


def join(a, b):
    if a and b and re.match(r'[A-Za-z0-9,.;:)]', a[-1]) and re.match(r'[A-Za-z0-9(]', b[0]):
        return a + " " + b
    return a + b


def norm(s):
    s = s.replace("　", " ")
    s = re.sub(r'[ \t]+', ' ', s)
    # 中文字之間多餘空白（排版斷行造成）
    s = re.sub(r'(?<=[一-鿿，。、；：「」（）])\s+(?=[一-鿿，。、；：「」（）])', '', s)
    return s.strip()


def parse_mc(fn):
    ls = clean_lines(pdftext(fn))
    i = 0
    while i < len(ls) and not re.match(r'^1\s+\S', ls[i]):
        i += 1
    qs, cur, n = [], None, 0
    for l in ls[i:]:
        m = re.match(r'^(\d{1,3})\s+(.*)$', l)
        if m and int(m.group(1)) == n + 1 and not PUA.match(l):
            n += 1
            cur = {"n": n, "parts": [m.group(2)]}
            qs.append(cur)
            continue
        if cur is not None:
            cur["parts"].append(l)
    res = []
    for q in qs:
        s = ""
        for p in q["parts"]:
            s = join(s, p)
        segs = re.split(r'([-])', s)
        opts = {}
        for k in range(1, len(segs) - 1, 2):
            opts[OPT[ord(segs[k])]] = norm(PUA.sub("", segs[k + 1]))
        res.append({"n": q["n"], "q": norm(PUA.sub("", segs[0])), "o": [opts[x] for x in "ABCDE" if x in opts]})
    return res


def parse_ans(fn):
    t = pdftext(fn, "-layout")
    ans, nums = {}, None
    for l in t.split("\n"):
        l = l.strip()
        if l.startswith("題號"):
            nums = [int(x) for x in re.findall(r'第(\d+)題', l)] or [int(x) for x in l.split()[1:] if x.isdigit()]
        elif l.startswith("答案") and nums:
            for k, a in zip(nums, l.split()[1:]):
                ans[k] = a
            nums = None
    return ans


ESSAY_NO = re.compile(r'^([一二三四五六七八九十]+)、')


def parse_essay(fn):
    # 用 -layout：真正的題號「一、」在行首（不縮排）且第一行幾乎排滿；
    # 試題後附的參考法條款次（「一、破產。」）通常較短或有縮排，不當成新的一題。
    raw = pdftext(fn, "-layout").split("\n")
    ls = []
    for l in raw:
        s = l.strip()
        if not s or s == "|":
            continue
        if re.fullmatch(r'(代號|頁次)[:：]?', s) or re.match(r'^(代號|頁次)[:：]', s) or re.fullmatch(r'\d+[－-]\d+', s) \
                or re.fullmatch(r'\|?\s*\d{4,5}(\s+\d{4,5})*', s) or re.match(r'^\d{4,5}\s+\d{2,3}\s*年', s):
            continue
        ls.append((l, s))
    nums = "一二三四五六七八九十"
    qs, cur = [], None

    SCORE = re.compile(r'\d+\s*分\s*[）)]')

    def is_q(i, k):
        s = ls[i][1]
        m = ESSAY_NO.match(s)
        if not m or k >= 10 or m.group(1) != nums[k]:
            return False
        # 上一題須已出現配分；且本行之後，在出現下一個同樣的「X、」之前要先出現配分
        # （排除試題中引用或試題後附參考法條的款次「一、…二、…」）
        if cur is not None and not SCORE.search("".join(cur["parts"])):
            return False
        for j in range(i, len(ls)):
            if SCORE.search(ls[j][1]):
                return True
            if j > i and ls[j][1].startswith(m.group(0)):
                return False
        return False
    for i, (line, s) in enumerate(ls):
        if is_q(i, len(qs)):
            cur = {"n": len(qs) + 1, "parts": [s[len(ESSAY_NO.match(s).group(0)):]]}
            qs.append(cur)
            continue
        if cur is None:
            continue
        if re.match(r'^[【〈<]?\s*參考(法條|條文|資料)', s):
            cur["parts"].append("\n\n【參考法條】\n")
            continue
        cur["parts"].append(s)
    res = []
    for q in qs:
        t = ""
        for p in q["parts"]:
            if p and ord(p[0]) in SUB:
                t += "\n"
            if p.startswith("\n"):
                t += p
                continue
            t = join(t, p)
        t = "".join(SUB.get(ord(ch), CIRC.get(ord(ch), "" if PUA.match(ch) else ch)) for ch in t)
        t = "\n".join(norm(x) for x in t.split("\n"))
        res.append({"n": q["n"], "q": re.sub(r'\n{3,}', '\n\n', t).strip()})
    return res


# ---------------------------------------------------------------- 條文引用
CN = {"零": 0, "〇": 0, "一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9}


def cn2n(s):
    if s.isdigit():
        return int(s)
    n = cur = 0
    for ch in s:
        if ch in CN:
            cur = CN[ch]
        else:
            n += (cur or 1) * {"十": 10, "百": 100, "千": 1000}[ch]
            cur = 0
    return n + cur


def build_ref_matcher():
    idx = json.load(open(os.path.join(ROOT, "data", "index.json"), encoding="utf-8"))
    alias = {}
    for l in idx["laws"]:
        for a in [l["name"]] + l.get("shorts", []):
            if len(a) >= 2 and a not in ("公司", "票據", "保險", "海商", "著作", "本法"):
                alias.setdefault(a, l["id"])
    alias.setdefault("憲法", "const")
    alias.setdefault("增修條文", "const_add")
    valid = {}
    for l in idx["laws"]:
        p = os.path.join(ROOT, "data", "laws", l["id"] + ".json")
        law = json.load(open(p, encoding="utf-8"))
        valid[l["id"]] = {it["id"] for it in law["items"] if it.get("t") == "A"}
    names = sorted(alias, key=len, reverse=True)
    NUM = r'(\d+|[零〇一二三四五六七八九十百千]+)'
    law_re = re.compile("(" + "|".join(map(re.escape, names)) + r")(?:\s*)第\s*" + NUM + r"\s*條(?:\s*之\s*" + NUM + ")?")
    more_re = re.compile(r"^[^。？；]{0,40}?[、及與或和暨]\s*(?:同法)?第\s*" + NUM + r"\s*條(?:\s*之\s*" + NUM + ")?")
    same_re = re.compile(r"同法第\s*" + NUM + r"\s*條(?:\s*之\s*" + NUM + ")?")

    def aid(a, b):
        return str(cn2n(a)) + (f"-{cn2n(b)}" if b else "")

    def find(text):
        refs, last = [], None
        t = re.sub(r'\s+', ' ', text)
        pos = 0
        events = sorted([(m.start(), "law", m) for m in law_re.finditer(t)] + [(m.start(), "same", m) for m in same_re.finditer(t)],
                        key=lambda x: x[0])
        for _, kind, m in events:
            if kind == "law":
                lid = alias[m.group(1)]
                a = aid(m.group(2), m.group(3))
                last = lid
                end = m.end()
            else:
                if not last:
                    continue
                lid, a, end = last, aid(m.group(1), m.group(2)), m.end()
            if a in valid.get(lid, ()):
                refs.append(f"{lid}:{a}")
            # 「民法第 184 條、第 185 條」連續列舉
            rest = t[end:]
            while True:
                mm = more_re.match(rest)
                if not mm or law_re.match(rest[mm.start():].lstrip("、及與或和暨 ")):
                    break
                a2 = aid(mm.group(1), mm.group(2))
                if a2 in valid.get(lid, ()):
                    refs.append(f"{lid}:{a2}")
                rest = rest[mm.end():]
        out = []
        for r in refs:
            if r not in out:
                out.append(r)
        return out
    return find


def group_of(subject):
    s = subject
    if "憲法" in s and "行政" in s:
        return "公法"
    if "民法" in s or "民事訴訟" in s:
        return "民事"
    if "刑法" in s:
        return "刑事"
    if "公司法" in s or "商事" in s:
        return "商事"
    if "國文" in s:
        return "國文"
    return "選試"


def nice_subject(s):
    s = s.replace("(", "（").replace(")", "）")
    s = re.sub(r'^(綜合法學（[一二]）)(?!（)(.+)$', r'\1（\2）', s)
    return s


def jsave(path, obj, g=None, key=None):
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from build_study import jsave as js
    js(path, obj, g, key)


def build():
    cat = json.load(open(os.path.join(CACHE, "catalog.json"), encoding="utf-8"))
    find = build_ref_matcher()
    os.makedirs(OUT, exist_ok=True)
    index, refmap = [], {}
    total = {"mc": 0, "essay": 0, "refs": 0}
    for e in sorted(cat, key=lambda x: (-x["roc"], x["code"][-1] != "0", x["s"])):
        if "國文" in e["subject"]:
            continue
        test = 1 if "綜合法學" in e["subject"] else 2
        pid = f'{e["roc"]}-{test}-{e["s"]}'
        q = os.path.join(CACHE, f'{e["code"]}_{e["c"]}_{e["s"]}_Q.pdf')
        if not os.path.exists(q):
            continue
        if test == 1:
            qs = parse_mc(q)
            ans = parse_ans(q.replace("_Q.pdf", "_S.pdf")) if e["hasAns"] else {}
            for x in qs:
                if x["n"] in ans:
                    x["a"] = ans[x["n"]]
            total["mc"] += len(qs)
        else:
            qs = parse_essay(q)
            total["essay"] += len(qs)
        for x in qs:
            r = find(x["q"] + " " + " ".join(x.get("o", [])))
            if r:
                x["refs"] = r
                total["refs"] += 1
                for k in r:
                    refmap.setdefault(k, []).append([pid, x["n"]])
        subj = nice_subject(e["subject"])
        meta = {"id": pid, "roc": e["roc"], "test": test, "subject": subj, "group": group_of(subj), "n": len(qs),
                "hasAns": bool(test == 1 and e["hasAns"]), "src": f'{e["code"]}/{e["c"]}/{e["s"]}'}
        index.append(meta)
        jsave(os.path.join(OUT, pid + ".json"), dict(meta, qs=qs), "__EXAMS__", pid)
    jsave(os.path.join(OUT, "index.json"), index, "__EXAM_INDEX__")
    jsave(os.path.join(OUT, "refs.json"), refmap, "__EXAM_REFS__")
    print(f"試卷 {len(index)} 份；選擇題 {total['mc']} 題、申論題 {total['essay']} 題；"
          f"{total['refs']} 題引用條文，涉及 {len(refmap)} 條")


if __name__ == "__main__":
    if "--fetch" in sys.argv:
        fetch()
    build()
