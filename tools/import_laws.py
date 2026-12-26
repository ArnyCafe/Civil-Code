#!/usr/bin/env python3
"""
從全國法規資料庫「所有條文」頁（LawAll.aspx）匯入新法規到 data/laws/，
並更新 data/index.json、法條互連（r）與被引用反向連結（b）。

用法：
  python3 tools/import_laws.py <清單.tsv> <pcodes.json> <LawAll HTML 資料夾>
  RELINK=id1,id2 python3 tools/import_laws.py /dev/null x.json .   （僅重算指定法規之互連）

清單.tsv 每行：法規名稱<TAB>id<TAB>分類<TAB>簡稱1,簡稱2
pcodes.json：{ 法規名稱: pcode }（非全國法規資料庫之規範寫成「代碼|原始網址」，HTML 須先轉成同格式）
HTML 資料夾內為 <pcode>.html（curl https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=<pcode>）
之後請執行 tools/fetch_rulings_all.py 與 tools/build_study.py。
"""
import glob
import html
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, "data")

# 無法由名稱或首條自動判斷母法者
PARENTS = {
    "辦理強制執行事件應行注意事項": "comp_exec",
    "司法院大法官審理案件法施行細則": "-",  # 母法已全文修正更名為憲法訴訟法，條次不同
}

NOTES = {
    "勞動契約法": "民國25年公布，施行日期以命令定之，迄今尚未施行；現行勞動契約規範請參勞動基準法及民法僱傭。",
    "職業災害勞工保護法": "勞工職業災害保險及保護法自111年5月1日施行後，職災保險與保護事項請併參該法。",
    "律師倫理規範": "全國律師聯合會訂定（律師法第68條第2項），非全國法規資料庫收錄之法規命令。前言：律師以保障人權、實現社會正義及促進民主法治為使命，並應基於倫理自覺，實踐律師自治，維護律師職業尊嚴與榮譽。",
    "檢察官倫理規範": "法務部依法官法第89條第6項訂定，取自法務部主管法規查詢系統。",
    "司法院大法官審理案件法施行細則": "已於111年3月31日廢止（憲法訴訟法自111年1月4日施行）。保留供研讀大法官解釋（釋字）作成時之程序規定參考；文中「本法」指已全文修正之司法院大法官審理案件法，條次與現行憲法訴訟法不同，故不連結。",
    "憲法法庭審理規則": "司法院依憲法訴訟法訂定（110年6月30日訂定，111年1月4日施行）。",
    "法官倫理規範": "司法院依法官法第13條第2項訂定（101年1月5日發布、1月6日施行），取自司法院主管法規。",
    "辦理強制執行事件應行注意事項": "司法院訂定之行政規則，以「點」為單位；文中「本法」指強制執行法。現行版本為108年5月31日修正；附件格式及立法理由未收錄。",
}

CN = {"零": 0, "〇": 0, "一": 1, "二": 2, "兩": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9}
UNIT = {"十": 10, "百": 100, "千": 1000}
NUM = "零〇一二兩三四五六七八九十百千"


def cn2int(s):
    total, cur = 0, 0
    for ch in s:
        if ch in CN:
            cur = CN[ch]
        elif ch in UNIT:
            total += (cur or 1) * UNIT[ch]
            cur = 0
        else:
            return None
    return total + cur


def jsave(path, obj, js_global, js_key=None):
    txt = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    with open(path, "w", encoding="utf-8") as f:
        f.write(txt)
    with open(path[:-5] + ".js", "w", encoding="utf-8") as f:
        if js_key:
            f.write(f"window.{js_global}=window.{js_global}||{{}};window.{js_global}[{json.dumps(js_key)}]={txt};")
        else:
            f.write(f"window.{js_global}={txt};")


def clean(s):
    s = re.sub(r"<br\s*/?>", "\n", s)
    s = html.unescape(re.sub(r"<[^>]+>", "", s))
    return s.replace("\xa0", " ").replace("\r", "")


def roc_date(text):
    m = re.search(r"民國\s*(\d+)\s*年\s*(\d+)\s*月\s*(\d+)\s*日", text)
    if not m:
        return ""
    return f"{int(m.group(1)) + 1911:04d}{int(m.group(2)):02d}{int(m.group(3)):02d}"


def parse_lawall(t):
    head = re.search(r'<div class="table-title">(.*?)</table>', t, re.S)
    head_txt = clean(head.group(1)) if head else ""
    mod = ""
    for lab in ("修正日期", "公發布日", "公布日期", "發布日期"):
        m = re.search(lab + r"：\s*(民國[^\n]*)", head_txt)
        if m:
            mod = roc_date(m.group(1))
            break
    body = re.search(r'<div class="law-reg-content">(.*?)(?:<div class="law-reg-footer|<footer)', t, re.S)
    body = body.group(0) if body else t
    items = []
    for m in re.finditer(r'<div class="h3 char-\d">(.*?)</div>|<div class="row"><div class="col-no">(.*?)</div><div class="col-data"><div class="law-article">(.*?)</div>\s*</div></div>', body, re.S):
        if m.group(1) is not None:
            raw = html.unescape(re.sub(r"<[^>]+>", "", m.group(1))).replace("\xa0", " ")
            indent = len(raw) - len(raw.lstrip(" "))
            items.append({"t": "C", "i": indent, "x": raw.strip()})
            continue
        a = re.search(r'name="([^"]+)"', m.group(2))
        no = clean(m.group(2)).strip()
        aid = a.group(1) if a else re.sub(r"[^\d-]", "", no)
        lines = [clean(x).strip() for x in re.findall(r'<div class="line-\d+[^"]*">(.*?)</div>', m.group(3), re.S)]
        lines = [x for x in lines if x]
        if not lines:
            lines = [clean(m.group(3)).strip()]
        it = {"t": "A", "id": aid, "no": no, "c": "\n".join(lines).replace(":::", "").strip()}
        if "本條文有附件" in no:
            it["no"] = no.replace("本條文有附件", "").strip()
            it["att"] = 1
        items.append(it)
    return mod, items


def auto_title(c, aid, law_name):
    """只為格式固定、可確定的條文自動產生題旨；其他留白。"""
    s = c.split("\n")[0]
    if re.fullmatch(r"[（(]刪除[）)]。?", c.strip()):
        return "（刪除）"
    if re.search(r"特制定本(法|條例)", s):
        return "立法目的"
    if re.match(r"本(法|條例|規則|細則|辦法|準則|標準)[^，。]{0,4}依[^。]{0,40}(規定)?訂定之", s):
        return "訂定依據"
    if re.match(r"本(法|條例)[^，。]{0,6}(所稱)?主管機關", s):
        return "主管機關"
    if re.match(r"本(法|條例|規則|細則|辦法|準則)[^。]{0,6}用詞，?定義如下", s) or re.match(r"本(法|條例|規則|細則|辦法|準則)用(詞|語)定義", s):
        return "用詞定義"
    if re.match(r"本(法|條例|規則|細則|辦法|準則)(施行細則)?，?由[^。]{0,20}定之。?$", s):
        return "施行細則之訂定" if "施行細則" in s else ""
    if re.match(r"本(法|條例|規則|細則|辦法|準則)[^。]{0,30}(自公布日施行|自發布日施行|施行日期)", s):
        return "施行日"
    return ""


def build_alias(laws):
    alias = {}
    for law in laws:
        for a in [law["name"]] + law.get("shorts", []):
            if len(a) >= 2:
                alias.setdefault(a, law["id"])
    alias.update({"刑法": "crim", "中華民國刑法": "crim", "民法": "civil", "憲法": "const"})
    return sorted(alias.items(), key=lambda kv: -len(kv[0]))


REF = re.compile(r"前[二三四五]?條|第([" + NUM + r"]+)條(?:之([" + NUM + r"]+))?")
# 兩個條號之間只有這些字（項、款、頓號、及、或、至…）時，視為同一法規之列舉
CONT = re.compile(r"^(?:第[" + NUM + r"]+(?:項|款|目)(?:前段|後段|但書)?|前段|後段|但書|[、，及或與至和暨並]|之[" + NUM + r"]+)*$")
# 列舉延續：前一錨點（法名／罪章／條號）與本條號之間是頓號列舉
# （如「刑法公共危險罪章、詐欺背信及重利罪、第二百三十一條之一」、
#   「第一百條第二項之預備內亂罪、第一百零一條」），視為同一法規。
CONT2 = re.compile(r"^(?:[^。；：\n、]{0,24}、|第[" + NUM + r"]+(?:項|款|目)(?:前段|後段|但書)?|[，及或與至和暨並]|之[" + NUM + r"]+|前段|後段|但書|之罪|罪|章)*$")
CHAP_REF = re.compile(r"第([" + NUM + r"]+)(章|編|節)(?:之([" + NUM + r"]+))?")
NAME_SUFFIX = ("法", "條例", "通則", "規則", "辦法", "細則", "準則", "標準", "規範", "要點", "綱要", "注意事項")


def build_name_index(laws):
    """裸列法名連結用索引：全名（及刑法／民法／憲法）→ (id, 首條 id)，
    另建各法編章節首條與「○○罪章」對照。回傳 (name_re, name_map, chap_map, crime_chap)。
    chap_map: {(law_id, '章', n, sub): 首條 id}；crime_chap: {'妨害投票罪章': (law_id, 首條 id)}"""
    name_map = {}
    chap_map = {}
    crime_chap = {}
    for law in laws:
        arts = [it for it in law["items"] if it["t"] == "A"]
        if not arts:
            continue
        first = arts[0]["id"]
        name = law["name"]
        if len(name) >= 3 and name.endswith(NAME_SUFFIX):
            name_map.setdefault(name, (law["id"], first))
        # 編章節 → 其後第一條
        pending = []
        for it in law["items"]:
            if it["t"] == "C":
                x = re.sub(r"\s+", "", it["x"])
                m = re.match(r"第([" + NUM + r"]+)(編|章|節)(?:之([" + NUM + r"]+))?(.*)$", x)
                if m:
                    key = (law["id"], m.group(2), cn2int(m.group(1)),
                           cn2int(m.group(3)) if m.group(3) else 0)
                    pending.append((key, m.group(4)))
            elif it["t"] == "A" and pending:
                for key, title in pending:
                    chap_map.setdefault(key, it["id"])
                    if key[1] == "章" and title.endswith("罪"):
                        crime_chap.setdefault(title + "章", (law["id"], it["id"]))
                pending = []
    for a, lid in (("刑法", "crim"), ("民法", "civil"), ("憲法", "const")):
        if any(l["id"] == lid for l in laws):
            name_map.setdefault(a, (lid, "1"))
    names = sorted(name_map, key=lambda s: -len(s))
    name_re = re.compile("|".join(re.escape(s) for s in names)) if names else None
    return name_re, name_map, chap_map, crime_chap


def embedded_word(c, s, e, name):
    """法名黏連在長詞中而非引用該法：有關稅法（有關＋稅法）切出關稅法、
    國民法官／平民法律切出民法、憲法法庭／憲法上／憲法審查切出憲法、
    ○○法律通稱（任用法律、土地法律）、醫療法人／公司法人。命中不連結。"""
    pre = c[s - 1] if s else ""
    nxt = c[e:e + 2]
    if pre and pre in "有無相" and name.startswith("關"):
        return True
    if name == "民法" and ((pre == "國" and nxt.startswith("官")) or (pre == "平" and nxt.startswith("律"))):
        return True
    if name == "憲法" and (nxt.startswith("法庭") or nxt[:1] in "上審"):
        return True
    if name.endswith("法") and nxt.startswith("律"):
        return True
    if name in ("醫療法", "公司法") and nxt.startswith("人"):
        return True
    return False


def find_refs(c, law_id, art_ids, prev_id, aliases, valid, parent=None, name_idx=None):
    """parent：法規命令之母法 id；命令中之「本法／本條例」指母法。
    name_idx：build_name_index 結果；有給時另連結裸列法名（→該法首條）、
    「○○罪章」與「法名第X章」（→該章首條），此類連結標記第 5 欄 1，
    不計入被引用反向連結，避免灌爆首條。"""
    # 錨點事件：(start, end, kind, payload)；kind: name/chap/crime/art
    events = []
    if name_idx:
        name_re, name_map, chap_map, crime_chap = name_idx
        if name_re:
            for m in name_re.finditer(c):
                if embedded_word(c, m.start(), m.end(), m.group(0)):
                    continue
                lid, first = name_map[m.group(0)]
                rest = c[m.end():m.end() + 12]
                if re.match(r"第[" + NUM + r"]+條", rest):
                    continue  # 法名＋條號由條號事件處理（span 含法名）
                cm = CHAP_REF.match(rest)
                if cm:
                    key = (lid, cm.group(2), cn2int(cm.group(1)),
                           cn2int(cm.group(3)) if cm.group(3) else 0)
                    if key in chap_map:
                        events.append((m.start(), m.end() + cm.end(), "chap",
                                       (lid, chap_map[key])))
                        continue
                if rest.startswith(("施行細則", "施行法", "細則")):
                    continue  # 未收錄之子法全名，不誤連母法
                events.append((m.start(), m.end(), "name", (lid, first)))
        for title, (lid, first) in crime_chap.items():
            for m in re.finditer(re.escape(title), c):
                s = m.start()
                # 「刑法妨害投票罪章」整段連結（法名錨點會被覆蓋去重）
                for a in ("中華民國刑法", "刑法"):
                    if c[max(0, s - len(a)):s] == a:
                        s -= len(a)
                        break
                events.append((s, m.end(), "crime", (lid, first)))
    for m in REF.finditer(c):
        events.append((m.start(), m.end(), "art", m))
    events.sort(key=lambda e: (e[0], -(e[1] - e[0])))

    out = []
    last_end, last_law = -1, None
    occupied_until = -1
    for ev_start, ev_end, kind, payload in events:
        if kind != "art":
            lid, first = payload
            if ev_start < occupied_until:
                continue
            occupied_until = ev_end
            last_end, last_law = ev_end, lid
            if lid != law_id and f"{lid}:{first}" in valid:
                out.append([ev_start, ev_end, lid, first, 1])
            continue
        m = payload
        if m.group(0).startswith("前"):
            if prev_id:
                out.append([m.start(), m.end(), law_id, prev_id])
            last_end, last_law = m.end(), law_id
            continue
        n = cn2int(m.group(1))
        if n is None:
            continue
        aid = str(n) + (f"-{cn2int(m.group(2))}" if m.group(2) else "")
        pre = c[max(0, m.start() - 48):m.start()]
        target, start = None, m.start()
        for a, lid in aliases:
            if pre.endswith(a) and not embedded_word(c, m.start() - len(a), m.start(), a):
                target, start = lid, m.start() - len(a)
                break
        if target is None:
            between = c[last_end:m.start()] if last_end >= 0 else ""
            if last_end >= 0 and CONT.match(between):
                if last_law is None:  # 接續未收錄法規之列舉（如「施行細則第四十條至第四十八條」）：同樣不連結
                    last_end = m.end()
                    continue
                target = last_law
            elif (last_law and len(between) <= 80 and ("、" in between or "至" in between)
                    and CONT2.match(between)):
                target = last_law  # 頓號列舉延續同一法規（如罪章列舉後之條號）
            elif re.search(r"(法|條例|規則|細則|辦法|準則|標準)$", pre) and not re.search(r"本(法|條例|規則|細則|辦法|準則|標準)$", pre):
                # 「○○法施行細則第X條」等未收錄法規：不連結，也不延續
                last_end, last_law = m.end(), None
                continue
            else:
                target = law_id
                pm = re.search(r"本(法|條例|規則|細則|辦法|準則|標準)$", pre)
                if pm:
                    start = m.start() - len(pm.group(0))
                    if parent and pm.group(1) in ("法", "條例"):
                        if parent == "-":  # 母法未收錄（如已廢止）：「本法第X條」不連結
                            last_end, last_law = m.end(), None
                            continue
                        target = parent
        last_end, last_law = m.end(), target
        occupied_until = max(occupied_until, m.end())
        if f"{target}:{aid}" in valid:
            out.append([start, m.end(), target, aid])
    out.sort(key=lambda r: (r[0], r[1]))
    # 去除重疊（保留先開始、較長者）
    dedup, until = [], -1
    for r in sorted(out, key=lambda r: (r[0], -(r[1] - r[0]))):
        if r[0] >= until:
            dedup.append(r)
            until = r[1]
    return sorted(dedup, key=lambda r: r[0])


def main():
    tsv, pcodes_path, src = sys.argv[1:4]
    pcodes = json.load(open(pcodes_path, encoding="utf-8"))
    index = json.load(open(os.path.join(D, "index.json"), encoding="utf-8"))
    existing = {l["id"] for l in index["laws"]}
    new = []
    for line in open(tsv, encoding="utf-8"):
        if not line.strip():
            continue
        name, lid, cat, shorts = (line.rstrip("\n").split("\t") + [""])[:4]
        pcode, _, url = pcodes[name].partition("|")  # 非全國法規資料庫者以「代碼|原始網址」表示
        t = open(os.path.join(src, pcode + ".html"), encoding="utf-8").read()
        mod, items = parse_lawall(t)
        arts = [it for it in items if it["t"] == "A"]
        if not arts:
            print("⚠️ 無條文：", name)
            continue
        for it in arts:
            if re.fullmatch(r"[（(]刪除[）)]。?", it["c"].strip()):
                it["d"] = 1
            ti = auto_title(it["c"], it["id"], name)
            if ti:
                it["ti"] = ti
        chapters = [{"idx": i, "indent": it["i"], "text": it["x"]} for i, it in enumerate(items) if it["t"] == "C"]
        sh = [x for x in shorts.split(",") if x] + [name]
        law = {
            "id": lid, "name": name, "category": cat, "shorts": sh, "note": NOTES.get(name, ""),
            "url": url or f"https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode={pcode}",
            "modifiedDate": mod, "effectiveDate": "",
            "activeCount": sum(1 for a in arts if not a.get("d")), "totalCount": len(arts),
            "hasHistory": False, "chapters": chapters, "items": items,
        }
        new.append(law)

    laws = {}
    for p in glob.glob(os.path.join(D, "laws", "*.json")):
        d = json.load(open(p, encoding="utf-8"))
        laws[d["id"]] = d
    for law in new:
        laws[law["id"]] = law
    valid = {f"{l['id']}:{it['id']}" for l in laws.values() for it in l["items"] if it["t"] == "A"}
    aliases = build_alias([{"id": l["id"], "name": l["name"], "shorts": l.get("shorts", [])} for l in laws.values()])

    # 法規命令之母法：施行細則依名稱，其他依「本辦法依○○法第X條規定訂定之」
    for law in new:
        parent = PARENTS.get(law["name"])
        if not parent and not re.search(r"((?<!辦)法|條例)$", law["name"]):
            cands = [law["name"][:-4]] if law["name"].endswith("施行細則") else []
            first = next((it["c"] for it in law["items"] if it["t"] == "A"), "")
            m = re.search(r"依(?:據)?\s*(.{2,40}?)\s*(?:[（(]以下(?:簡)?稱[^）)]{1,8}[）)])?\s*第\s*[" + NUM + r"\d]+\s*條", first)
            if m:
                cands.append(m.group(1))
            for cand in cands:
                for a, lid in aliases:
                    if cand.endswith(a) and lid != law["id"]:
                        parent = lid
                        break
                if parent:
                    break
        if parent and parent != "-":
            law["parent"] = parent

    # 新法規（及環境變數 RELINK 列出之既有法規，RELINK=ALL 為全站）：產生法條互連
    name_idx = build_name_index(list(laws.values()))
    if os.environ.get("RELINK") == "ALL":
        relink = [l for l in laws.values() if l["id"] not in {x["id"] for x in new}]
    else:
        relink = [laws[x] for x in os.environ.get("RELINK", "").split(",") if x in laws and x not in {l["id"] for l in new}]
    for law in new + relink:
        for it in law["items"]:
            it.pop("r", None)
        prev = None
        for it in law["items"]:
            if it["t"] != "A":
                continue
            r = find_refs(it["c"], law["id"], None, prev, aliases, valid, law.get("parent") or PARENTS.get(law["name"]), name_idx)
            r = [x for x in r if not (x[2] == law["id"] and x[3] == it["id"])]
            if r:
                it["r"] = r
            prev = it["id"]

    # 全部法規：重算被引用反向連結
    back = {}
    for l in laws.values():
        for it in l["items"]:
            if it["t"] != "A":
                continue
            src_key = f"{l['id']}:{it['id']}"
            for ref in it.get("r", []):
                if len(ref) > 4:
                    continue  # 裸列法名／罪章連結不計被引用，避免灌爆首條
                _, _, tl, ta = ref[:4]
                k = f"{tl}:{ta}"
                if k != src_key:
                    back.setdefault(k, [])
                    if src_key not in back[k]:
                        back[k].append(src_key)
    changed = set(x["id"] for x in new) | set(x["id"] for x in relink)
    for l in laws.values():
        for it in l["items"]:
            if it["t"] != "A":
                continue
            b = back.get(f"{l['id']}:{it['id']}", [])
            if sorted(b) != sorted(it.get("b", [])):
                changed.add(l["id"])
            if b:
                it["b"] = b
            else:
                it.pop("b", None)
    for lid in changed:
        jsave(os.path.join(D, "laws", lid + ".json"), laws[lid], "__LAW_DATA__", lid)

    # 索引：依分類順序插入
    entries = [l for l in index["laws"] if l["id"] not in {x["id"] for x in new}]
    for law in new:
        entries.append({k: law[k] for k in ("id", "name", "category", "shorts", "note", "modifiedDate", "activeCount", "totalCount", "hasHistory")})
    cat_order = []
    for l in entries:
        if l["category"] not in cat_order:
            cat_order.append(l["category"])
    entries.sort(key=lambda l: cat_order.index(l["category"]))  # stable: keeps order within category
    index["laws"] = entries
    jsave(os.path.join(D, "index.json"), index, "__LAWS_INDEX__")

    # 條文題旨搜尋索引
    sidx = []
    for l in entries:
        for it in laws[l["id"]]["items"]:
            if it["t"] == "A" and it.get("ti") and not it.get("d"):
                sidx.append([l["id"], it["id"], it["ti"]])
    jsave(os.path.join(D, "search-index.json"), sidx, "__SEARCH_INDEX__")

    n_art = sum(l["totalCount"] for l in new)
    n_ti = sum(1 for l in new for it in l["items"] if it.get("ti"))
    n_r = sum(len(it.get("r", [])) for l in new for it in l["items"])
    print(f"新增 {len(new)} 部法規、{n_art} 條（自動題旨 {n_ti} 條、互連 {n_r} 處）；更新 {len(changed) - len(new)} 部既有法規之反向連結；共 {len(entries)} 部")


if __name__ == "__main__":
    main()
