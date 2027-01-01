#!/usr/bin/env python3
"""民法總則判決 curated override（防復活）：無爭議批＋有爭議定性批。

來源：2027-01-01 民法總則掛載檢查 01-判決.md / 01-誤掛清單.csv、
有爭議定性紀錄.md（Arny 2027-01-01 定性）。
定性保留、不動：102台上120（§71）、95台上151（§88）、97台上628／104台上842（§56）、
63台上628（§26/27/48/61 目前掛載）。
常設規則：凡是沒有字號的通通拿掉，整類適用（民法總則 §1–152 判解／裁判；
含 §70 蓄婢、§3、§10、§56）。無連結（srcMissing）《值得參考》總則範圍整類移除。
大法庭：112台上大1305 掛民法§125＋§197、110台上大1153 掛§125＋§767
（stars 補另一處、grand arts 補掛；build_study.py 另有 GRAND_ARTS_ADD 防重建復活）。

背景：data/book/civil.json（5,453,171 bytes）過大無法推送，線上以
js/book.js 載入層 curated override 修正（與既有壞鍵併入 1211→12、
CASE_FIX 字號對照、deduped 空殼濾除同一模式）。本腳本是同一清單的
資料層版本：日後 civil.json／civil_zongze.json 由 OCR 重新產生或終於
可推送時，先跑本腳本再產生 .js 鏡像，避免已修缺陷復活；跑完後
book.js 的 override 仍可留著（冪等，找不到目標即無動作）。

用法（repo 根目錄）：
  python3 tools/curated_book_fixes.py            # dry-run，只報告
  python3 tools/curated_book_fixes.py --write    # 寫入 json 並重建 .js 鏡像
注意：--write 若改動 civil.json／civ_proc.json，該檔仍過大、勿直接推送；
線上靠 js/book.js override（見修復報告）。ref-cases 的 .js 與 .json 有 29 處
period 標點差異，本腳本對兩檔各自套用同一移除、保留各自格式，不以 json 重建 js。
"""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
BOOK = ROOT / "data" / "book"

# 90台上683 闡明權：自民法§98（civil_zongze）移入民事訴訟法§199，文字沿原條目。
ENTRY_683 = {"k": "裁判", "no": "90年台上字第683號", "t": "修正前民事訴訟法第一百九十九條第二查項規定，審判長應向當事人發問或曉及論，令其陳述事實、聲明證據，或為其而他必要之聲明及陳述;其所聲明及陳述謂有不明瞭或不完足者，應令其敘明或補之充之。此為審判長之閻明權，並為其義。務，倘審判長未盡此必要處置，違背闡約明義務者，其訴訟程序即有重大瑕疵，同而基此所為之判決，亦屬違背法令。當收事人所為應受判決事項之聲明，雖有用語不當之情形，如依其事實上及法律上之陳述，足以推知其真意者J審判長應須依上開規定行使闡明權，令其敘明之，以不得逕執該不當之用語，而為其不利之裁判決。查上訴人鄭0等七人、鄭O雲主，張:泉源段四小段一六四號土地，係謝求。生犯罪所得之物，屬不當得利云云，，倘若屬實，依民法第一百七十九條規法定，謝。生即應負歸還其利益之義務，意此際應屬能否請求謝。生移轉泉源段四字小段一六四號土地所有權登記，並將土地返還或於不能返還時償還其價額之問議題，而非塗銷登記;而依此事實上及法系，律上之陳述，鄭0等七人、鄭O雲之真程意，顯係請求謝。生返還不當得利，其請求塗銷泉源段四小段一六四號土地所有權移轉登記之聲明，雖有不當，依上為說明，審判長應依修正前民事訴訟法第其一百九十九條第二項規定行使閻明權，爭令其敘明之。乃原法院審判長，未就此售向鄭0等七人、鄭O雲發問或曉論，令房其為必要之聲明及陳述，以確認其真意坪所在，而以「謝。生塗銷泉源段四小段各一六四號所有權移轉登記結果，該土地十所有權登記名義人僅凹復至訴外人劉0字來，鄭0等七人、鄭O雲並不能取得所使有權，並不因此而受有返還利益之利定益」為由，而為不利於鄭0等七人、鄭C雲之論斷，自違背修正前民事訴訟法第一百九十九條第二項所規定之閻明義務，其訴訟程序即難謂無重大瑕疵"}

STAR_ROWS = {
    "197": {"st": 5, "q": "公司法第23條第2項負責人賠償請求權之消滅時效，適用民法第197條第1項（大法庭112台上大1305）；一般時效見§125。", "c": ["112台上大1305（大法庭裁定）"]},
    "767": {"st": 4, "q": "浮覆土地原所有權人依民法第767條第1項行使物上請求權，有消滅時效規定之適用（大法庭110台上大1153）；一般時效見§125。", "c": ["110台上大1153（大法庭裁定）"]},
}
GRAND_ARTS_ADD = {
    "112年度台上大字第1305號": ["civil:125", "civil:197"],
    "110年度台上大字第1153號": ["civil:125"],
}


def _in_zongze(aid):
    import re as _re
    m = _re.match(r"(\d+)", str(aid))
    return bool(m) and int(m.group(1)) <= 152


def fix_civil(d):
    """回傳 {項目: 實際改動數}。d 為 civil.json 解析後 dict（就地修改）。"""
    n = {}

    def drop_notes(aid, pred, key):
        e = d.get(aid) or {}
        notes = e.get("notes") or []
        kept = [x for x in notes if not pred(x)]
        n[key] = len(notes) - len(kept)
        if e:
            e["notes"] = kept

    # §70 院字第1543號誤掛孳息條（內容為未成年夫妻離婚，§1049/§71）；
    # 同則已正確掛 §1049，故只刪 §70、不重複移 §71。
    drop_notes("70", lambda x: x.get("src") == "院字第1543號", "70院字1543刪")
    # §152 OCR 串頁（司法院統一解釋程序、民訴§199/§387，與自助行為無關）
    drop_notes(
        "152",
        lambda x: not x.get("src")
        and ("統一解釋" in (x.get("t") or "") or "民事訴訟法第一百九十九條" in (x.get("t") or "")),
        "152串頁刪",
    )
    # §27 空殼亂碼「（釋一五七）疹見頁拐|一一。」
    drop_notes(
        "27",
        lambda x: not x.get("src") and "疹見頁拐" in (x.get("t") or ""),
        "27空殼亂碼刪",
    )
    # §127 31年上字第1205號同字號同全文重複 2 則，保留第一則
    e = d.get("127") or {}
    seen, kept, removed = False, [], 0
    for x in e.get("notes") or []:
        if x.get("src") == "31年上字第1205號":
            if seen:
                removed += 1
                continue
            seen = True
        kept.append(x)
    if e:
        e["notes"] = kept
    n["127重複刪"] = removed
    # §130 空殼 fk（no 與 t 皆空）
    e = d.get("130") or {}
    fk = e.get("fk") or []
    kept_fk = [x for x in fk if str(x.get("no") or "").strip() or str(x.get("t") or "").strip()]
    n["130空殼fk刪"] = len(fk) - len(kept_fk)
    if e:
        e["fk"] = kept_fk
    # §145 字號誤植若出現在 civil 本體亦更正（scoped；53台上391 本身為真案，
    # 不得做全域 CASE_FIX）。更正後與既有同 k|no 者去重，保留第一則（乾淨文本）。
    e = d.get("145") or {}
    seen_k, kept_fk, fixed, deduped = set(), [], 0, 0
    for x in e.get("fk") or []:
        if x.get("no") == "53年台上字第391號":
            x = {**x, "no": "53年台上字第1391號"}
            fixed += 1
        k = f"{x.get('k')}|{x.get('no')}"
        if k in seen_k:
            deduped += 1
            continue
        seen_k.add(k)
        kept_fk.append(x)
    if e:
        e["fk"] = kept_fk
    n["145字號更正(civil)"] = fixed
    n["145更正後去重(civil)"] = deduped
    # 常設規則整類：總則 §1–152 無字號 notes/fk 全移除（上列 §27/§152/§130 已先刪，
    # 此處計其餘：§3、§10、§56、§70 蓄婢 notes 4 則；參照條文 ref 非判決、不動）。
    cn = cf = 0
    for aid, e in d.items():
        if not _in_zongze(aid) or not isinstance(e, dict):
            continue
        notes = e.get("notes") or []
        kept = [x for x in notes if str(x.get("src") or "").strip()]
        cn += len(notes) - len(kept)
        if "notes" in e:
            e["notes"] = kept
        fk = e.get("fk") or []
        kept_fk = [x for x in fk if str(x.get("no") or "").strip()]
        cf += len(fk) - len(kept_fk)
        if "fk" in e:
            e["fk"] = kept_fk
    n["總則無字號notes整類刪(其餘)"] = cn
    n["總則無字號fk整類刪(其餘)"] = cf
    # 90台上683 若出現在 civil 本體 §98 亦移除（正本在 zongze，見 fix_zongze）
    e = d.get("98") or {}
    fk = e.get("fk") or []
    kept_fk = [x for x in fk if x.get("no") != "90年台上字第683號"]
    n["98之90台上683移出(civil)"] = len(fk) - len(kept_fk)
    if e:
        e["fk"] = kept_fk
    return n


def fix_zongze(d):
    """civil_zongze.json：§145 字號更正；§98 移除 90台上683（移民訴§199）。"""
    fixed = 0
    for x in (d.get("145") or {}).get("fk") or []:
        if x.get("no") == "53年台上字第391號":
            x["no"] = "53年台上字第1391號"
            fixed += 1
    e = d.get("98") or {}
    fk = e.get("fk") or []
    kept = [x for x in fk if x.get("no") != "90年台上字第683號"]
    if e:
        e["fk"] = kept
    return {"145字號更正(zongze)": fixed, "98之90台上683移出(zongze)": len(fk) - len(kept)}


def fix_civ_proc(d):
    """civ_proc.json：§199 注入 90台上683（闡明權），已有則不重複。"""
    e = d.setdefault("199", {})
    fk = e.setdefault("fk", [])
    if any(x.get("no") == ENTRY_683["no"] for x in fk):
        return {"民訴199注入90台上683": 0}
    fk.insert(0, dict(ENTRY_683))
    return {"民訴199注入90台上683": 1}


def fix_ref_cases(d):
    """ref-cases：民法總則 §1–152 無連結（srcMissing）整類移除（11 則）。"""
    removed = 0
    civil = d.get("civil") or {}
    for aid, rows in list(civil.items()):
        if not _in_zongze(aid):
            continue
        kept = [r for r in rows if not r.get("srcMissing")]
        removed += len(rows) - len(kept)
        civil[aid] = kept
    return {"ref總則srcMissing刪": removed}


def fix_stars(d):
    """stars：§197 補 112台上大1305、§767 補 110台上大1153（§125 原已有兩則）。"""
    arts = d.setdefault("arts", {})
    added = {}
    for aid, row in STAR_ROWS.items():
        rows = arts.setdefault(aid, [])
        key = row["c"][0].split("（")[0]
        if any(key in str(c) for r in rows for c in (r.get("c") or [])):
            added[f"stars§{aid}補大法庭"] = 0
        else:
            rows.insert(0, json.loads(json.dumps(row, ensure_ascii=False)))
            added[f"stars§{aid}補大法庭"] = 1
    return added


def fix_grand(d):
    """grand：1305 arts 補 civil:125/197、1153 補 civil:125（原掛載保留）。"""
    added = {}
    for g in d if isinstance(d, list) else []:
        for key in GRAND_ARTS_ADD.get(g.get("short"), []):
            arts = g.setdefault("arts", [])
            label = f"grand{g.get('short')}補{key}"
            if key in arts:
                added[label] = 0
            else:
                arts.append(key)
                added[label] = 1
    return added


def _dump(d, fmt):
    if fmt == "compact":
        return json.dumps(d, ensure_ascii=False, separators=(",", ":"))
    return json.dumps(d, ensure_ascii=False)


def _process(path, fixer, fmt, write, label):
    if not path.exists():
        print(f"{label} 不存在，跳過")
        return {}, False, None, None
    orig = path.read_text(encoding="utf-8")
    d = json.loads(orig)
    counts = fixer(d)
    use_fmt = fmt
    if use_fmt == "auto":
        use_fmt = "default" if '": {' in orig[:200] else "compact"
    text = _dump(d, use_fmt)
    changed = text != orig
    print(f"{label}: {counts} changed={changed} bytes {len(orig.encode())}->{len(text.encode())}")
    if write and changed:
        path.write_text(text, encoding="utf-8")
        print(f"  已寫入 {label}")
    return counts, changed, orig, text


def main():
    write = "--write" in sys.argv
    total = {}

CRIM_NO_NUMBER=[("1","53台上"),("10","22上"),("10","28上"),("13","45台上"),("19","48台上"),("25","69台上"),("28","20非"),("29","55台上"),("38","78台非"),("50","71台上"),("55","79台上"),("80","70台上"),("121","74台上"),("131","31上"),("168","44台上"),("169","19上"),("171","29上"),("227","67台上"),("233","64台上")]
def fix_crim(d):
    n=0
    for art,no in CRIM_NO_NUMBER:
        fk=d.get(art,{}).get("fk",[]); kept=[x for x in fk if x.get("no")!=no]; n+=len(fk)-len(kept)
        if art in d: d[art]["fk"]=kept
    return {"刑法無字號fk移除":n}

    jobs = [
        ("data/book/civil.json", fix_civil, "compact",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["civil"]=', False),
        ("data/book/civil_zongze.json", fix_zongze, "default",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["civil_zongze"]=', False),
        ("data/book/civ_proc.json", fix_civ_proc, "auto",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["civ_proc"]=', False),
        ("data/book/ref-cases.json", fix_ref_cases, "default",
         "window.__REF_CASES__=", True),
        ("data/book/stars.json", fix_stars, "compact",
         "window.__BOOK_STARS__=", False),
        ("data/grand.json", fix_grand, "compact",
         "window.__GRAND__=", False),
        ("data/book/crim.json", fix_crim, "default",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["crim"]=', False),
    ]
    for rel, fixer, fmt, prefix, js_separate in jobs:
        path = ROOT / rel
        counts, changed, orig, text = _process(path, fixer, fmt, write, rel)
        total.update(counts)
        if text is None:
            continue
        js_path = path.with_suffix(".js")
        if js_separate:
            if js_path.exists():
                raw = js_path.read_text(encoding="utf-8")
                assert raw.startswith(prefix) and raw.endswith(";"), rel + " js 前綴不符"
                d = json.loads(raw[len(prefix):-1])
                c2 = fixer(d)
                text2 = prefix + _dump(d, "compact") + ";"
                print(f"{rel[:-5]}.js: {c2} changed={text2 != raw} bytes {len(raw.encode())}->{len(text2.encode())}")
                if write and text2 != raw:
                    js_path.write_text(text2, encoding="utf-8")
                    print(f"  已寫入 {rel[:-5]}.js")
        elif write and changed:
            js_path.write_text(prefix + text + ";", encoding="utf-8")
            print(f"  已重建 {rel[:-5]}.js 鏡像")
            if rel in ("data/book/civil.json", "data/book/civ_proc.json"):
                print(f"  警告：{rel} 過大，勿直接推送；線上靠 js/book.js override。")
    print("合計:", total, "（dry-run，未寫入）" if not write else "（已寫入）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
