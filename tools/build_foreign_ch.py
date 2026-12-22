#!/usr/bin/env python3
"""瑞士債務法（OR）與瑞士民法典（ZGB）現行德文全文 → data/compare/foreign_ch.json（+ .js）。

用法：python3 tools/build_foreign_ch.py [OR.html ZGB.html]
未給檔案時，經 Fedlex SPARQL 查出今日適用之彙編版本並下載 HTML。
中文自譯（僅供參考）取自 data-src/compare_swiss.py；對照表取自 data-src/compare_foreign.py，
並同步更新 data/compare/foreign.json 與 foreign_map.json 的 map 欄（不重抓 BGB）。
瑞士聯邦法規為公文書，不受著作權保護（URG Art. 5）。
"""
import datetime, json, os, re, sys, urllib.parse, urllib.request
from bs4 import BeautifulSoup

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_study import jsave  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "data-src"))
import compare_foreign as CF  # noqa: E402
import compare_swiss as CS  # noqa: E402

LAWS = {
    "OR": ("27/317_321_377", "Obligationenrecht（瑞士債務法）"),
    "ZGB": ("24/233_245_233", "Zivilgesetzbuch（瑞士民法典）"),
}
SPARQL = "https://fedlex.data.admin.ch/sparqlendpoint"


def current_html(cc):
    today = datetime.date.today().isoformat()
    q = f"""PREFIX jolux: <http://data.legilux.public.lu/resource/ontology/jolux#>
PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>
SELECT ?d ?url WHERE {{
 ?cons jolux:isMemberOf <https://fedlex.data.admin.ch/eli/cc/{cc}> ; jolux:dateApplicability ?d ; jolux:isRealizedBy ?e .
 ?e jolux:language <http://publications.europa.eu/resource/authority/language/DEU> ; jolux:isEmbodiedBy ?m .
 ?m jolux:userFormat <https://fedlex.data.admin.ch/vocabulary/user-format/html> ; jolux:isExemplifiedBy ?url .
 FILTER(?d <= "{today}"^^xsd:date)
}} ORDER BY DESC(?d) LIMIT 1"""
    url = SPARQL + "?" + urllib.parse.urlencode({"query": q})
    req = urllib.request.Request(url, headers={"Accept": "application/sparql-results+json"})
    b = json.load(urllib.request.urlopen(req, timeout=120))["results"]["bindings"][0]
    html = urllib.request.urlopen(b["url"]["value"], timeout=180).read().decode("utf-8")
    return html, b["d"]["value"]


def clean(s):
    return re.sub(r"\s+", " ", (s or "").replace("\xa0", " ")).strip()


def parse(html):
    soup = BeautifulSoup(html, "html.parser")
    out = {}
    for a in soup.find_all("article"):
        m = re.match(r"art_(.+)", a.get("id", ""))
        if not m:
            continue
        k = m.group(1).replace("_", "")
        ti = ""
        sec = a.find_parent("section")
        if sec:
            h = sec.find(class_="heading", recursive=False)
            if h:
                ti = re.sub(r"\s+\d+$", "", clean(h.get_text(" ", strip=True)))
        for f in a.select(".footnotes"):
            f.decompose()
        for sup in a.find_all("sup"):
            if sup.find("a"):
                sup.decompose()
        body = a.find(class_="collapseable")
        if not body:
            continue
        paras = []
        for p in body.find_all(["p", "dl"]):
            if p.name == "p" and p.find_parent("dl"):
                continue
            if p.name == "dl":
                t = clean(" ".join(x.get_text(" ", strip=True) for x in p.find_all(["dt", "dd"])))
            else:
                t = clean(p.get_text(" ", strip=True))
                t = re.sub(r"^(\d+[a-z]?) (?=\S)", r"(\1) ", t)
            if t:
                paras.append(t)
        h6 = a.find("h6")
        out[k] = {"no": clean(h6.get_text(" ", strip=True)) if h6 else "Art. " + k, "t": ti, "p": paras}
    return out


def main():
    files = sys.argv[1:]
    data, src, errs = {}, {}, []
    for i, (sysname, (cc, name)) in enumerate(LAWS.items()):
        if files:
            html, stand = open(files[i], encoding="utf-8").read(), ""
        else:
            html, stand = current_html(cc)
        arts = parse(html)
        data[sysname] = arts
        src[sysname] = {"name": name, "url": f"https://www.fedlex.admin.ch/eli/cc/{cc}/de",
                        "stand": (f"現行版本 {stand}・" if stand else "") + "取用日期 " + datetime.date.today().isoformat()}
    for key, zh in CS.ZH.items():
        s, k = key.split(" ", 1)
        a = data[s].get(k)
        if not a:
            errs.append(f"ZH {key}: not found")
        elif len(zh) != len(a["p"]):
            errs.append(f"ZH {key}: {len(zh)} zh vs {len(a['p'])} de")
        else:
            a["z"] = zh
    amap = {}
    for tw, s, refs, rel, note in CF.MAP:
        if s in data:
            for r in refs:
                k = r.replace("Art.", "").strip()
                if k not in data[s]:
                    errs.append(f"MAP 民法 {tw}: {s} {r} missing")
                elif "z" not in data[s][k]:
                    errs.append(f"MAP 民法 {tw}: {s} {r} has no translation")
        amap.setdefault(tw, []).append({"s": s, "r": refs, "rel": rel, "n": note})
    if errs:
        sys.exit("\n".join("error: " + e for e in errs))
    jsave(os.path.join(ROOT, "data", "compare", "foreign_ch.json"), {"src": src, **data}, "__FOREIGN_CH__")
    fp = os.path.join(ROOT, "data", "compare", "foreign.json")
    full = json.load(open(fp, encoding="utf-8"))
    full["map"] = amap
    full["src"].update(src)
    jsave(fp, full, "__FOREIGN__")
    jsave(os.path.join(ROOT, "data", "compare", "foreign_map.json"), {"rel": CF.REL_LABEL, "map": amap}, "__FOREIGN_MAP__")
    print(f"OR {len(data['OR'])} 條、ZGB {len(data['ZGB'])} 條；自譯 {len(CS.ZH)} 條；民法 {len(amap)} 條有對照")


if __name__ == "__main__":
    main()
