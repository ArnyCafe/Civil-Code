#!/usr/bin/env python3
"""Build the comparative-law data (民法 ↔ 德國 BGB／瑞士 OR・ZGB).

Usage: python3 tools/build_foreign.py [path/to/BJNR001950896.xml]
Without a path the official BGB XML is downloaded from gesetze-im-internet.de.
Writes data/compare/foreign.json (+ .js): full current BGB text (German), editor's
Chinese translations for the mapped sections, and the article map from
data-src/compare_foreign.py.  German statutes are official works (§ 5 UrhG).
"""
import io, json, os, re, sys, urllib.request, zipfile
import xml.etree.ElementTree as ET

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_study import jsave

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "data-src"))
import compare_foreign as CF  # noqa: E402

URL = "https://www.gesetze-im-internet.de/bgb/xml.zip"


def clean(s):
    return re.sub(r"\s+", " ", s or "").strip()


def ptext(P):
    parts, cur = [], P.text or ""
    for ch in P:
        if ch.tag == "DL":
            if clean(cur):
                parts.append(clean(cur))
            cur, dt = "", None
            for x in ch:
                if x.tag == "DT":
                    dt = clean("".join(x.itertext()))
                elif x.tag == "DD":
                    parts.append(f"{dt} {clean(''.join(x.itertext()))}")
            cur = ch.tail or ""
        else:
            cur += "".join(ch.itertext()) + (ch.tail or "")
    if clean(cur):
        parts.append(clean(cur))
    return parts


def load_xml(path):
    if path:
        return ET.parse(path).getroot(), None
    raw = urllib.request.urlopen(URL, timeout=120).read()
    z = zipfile.ZipFile(io.BytesIO(raw))
    name = [n for n in z.namelist() if n.endswith(".xml")][0]
    return ET.fromstring(z.read(name)), None


def main():
    root, _ = load_xml(sys.argv[1] if len(sys.argv) > 1 else None)
    stand = ""
    arts, order = {}, []
    for norm in root.iter("norm"):
        md = norm.find("metadaten")
        if md is None:
            continue
        enb = md.findtext("enbez")
        if not enb or not enb.startswith("§"):
            continue
        k = enb.replace("§", "").strip()
        td = norm.find("textdaten/text/Content")
        ps = []
        if td is not None:
            for P in td.findall("P"):
                ps += ptext(P)
        arts[k] = {"t": clean(md.findtext("titel")), "p": ps}
        order.append(k)

    errs = []
    for k, zh in CF.ZH.items():
        if k not in arts:
            errs.append(f"ZH § {k}: not in BGB")
        elif len(zh) != len(arts[k]["p"]):
            errs.append(f"ZH § {k}: {len(zh)} zh paragraphs vs {len(arts[k]['p'])} de")
        else:
            arts[k]["z"] = zh
    amap = {}
    for tw, sysname, refs, rel, note in CF.MAP:
        if sysname == "BGB":
            for r in refs:
                if r not in arts:
                    errs.append(f"MAP 民法 {tw}: BGB § {r} missing")
                elif "z" not in arts[r]:
                    errs.append(f"MAP 民法 {tw}: BGB § {r} has no translation")
        amap.setdefault(tw, []).append({"s": sysname, "r": refs, "rel": rel, "n": note})
    if errs:
        print("\n".join("error: " + e for e in errs))
        sys.exit(1)

    os.makedirs(os.path.join(ROOT, "data", "compare"), exist_ok=True)
    out = {
        "src": {"BGB": {"name": "Bürgerliches Gesetzbuch（德國民法典）", "url": "https://www.gesetze-im-internet.de/bgb/", "stand": "取用日期 " + __import__("datetime").date.today().isoformat()},
                "OR": {"name": "Obligationenrecht（瑞士債務法）", "url": "https://www.fedlex.admin.ch/eli/cc/27/317_321_377/de"},
                "ZGB": {"name": "Zivilgesetzbuch（瑞士民法典）", "url": "https://www.fedlex.admin.ch/eli/cc/24/233_245_233/de"}},
        "rel": CF.REL_LABEL,
        "order": order,
        "bgb": arts,
        "map": amap,
    }
    jsave(os.path.join(ROOT, "data", "compare", "foreign.json"), out, "__FOREIGN__")
    # 輕量對照表：條文下方標籤數量用，啟動時即可載入
    jsave(os.path.join(ROOT, "data", "compare", "foreign_map.json"), {"rel": CF.REL_LABEL, "map": amap}, "__FOREIGN_MAP__")
    print(f"BGB {len(arts)} §§ ({sum('z' in a for a in arts.values())} translated); 民法 {len(amap)} articles mapped")


if __name__ == "__main__":
    main()
