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

民法債編判決無爭議批（2027-01-01 債編掛載檢查 01-判決.md／01-無字號清單.csv）：
§153–756 無字號 notes 19＋字號不完整 fk 2（§179「台上55」、§184「台上2092」）整類移除；
確定誤掛 2（ref §227-2 之 115台上1333 只刪該處、§514 保留；notes §681 之
18年上字第2264號第二則退夥表示刪、第一則合夥債務保留）；重複 1（notes §184 之
58年台上字第1421號截斷首則刪，完整次則保留；rulings §184 之 70年台抗字第406號
同字號同要旨重複由 build_study.py 整類去重防復活）；字號異常 5（§247-1 fk
94年度台上字第0號→652號、§258 notes 43年台上太字第07號→43年台上字第607號、
§709-1 notes 47年台上[字第808號→47年台上字第1808號、§700 notes
18年上二太字第58號→18年上字第1722號、§440 notes 18年上二o字第051號與 fk
18上2051 同案同要旨刪 notes 保留 fk 乾淨版）；參見占位 103（notes 僅
「參見本法第X條。」）標 see=1，顯示層移出判解計數、另列【參見】交叉參照
（js/book.js deduped 分流，僅債編範圍；§225／§327 參見憲法、§442 參見第227條之2
不在 103 內、不動）；civil_zhaibian 壞鍵 487-11 改鍵 487-1。
有爭議定性表格 21 例（判決 8、憲判 10、考題 3）不動；ref 無連結 18 則（除
§227-2 確定誤掛外）、fk 無要旨 8 則、刪除條掛載不在本批。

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
import re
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


def _in_zhai(aid):
    import re as _re
    m = _re.match(r"(\d+)", str(aid))
    return bool(m) and 153 <= int(m.group(1)) <= 756


# 債編字號異常更正（scoped，逐則查證：全國法規資料庫判例要旨／引用判決）：
# §258 參見第249條者為 43年台上字第607號（相關法條民法第249、259條）；
# §709-1 參見第71條者為 47年台上字第1808號（相關法條民法第71、206、709-1條）；
# §700 隱名合夥要旨為 18年上字第1722號。
ZHAI_SRC_FIX = {
    ("258", "43年台上太字第07號"): "43年台上字第607號",
    ("709-1", "47年台上[字第808號"): "47年台上字第1808號",
    ("700", "18年上二太字第58號"): "18年上字第1722號",
}
ZHAI_FK_INCOMPLETE = {("179", "台上55"), ("184", "台上2092")}


def fix_zhai_book(d):
    """民法債編 §153–756 無爭議批（civil.json／civil_zhaibian.json 共用，冪等）。

    回傳計數 dict；參見占位只標 see=1（顯示層分流移出判解計數），不刪資料。
    """
    import re as _re

    n = {}
    # 字號異常更正（notes src）＋ §440 同案同要旨 notes 刪（fk 18上2051 保留）
    fixed = dropped440 = 0
    for (aid, bad), good in ZHAI_SRC_FIX.items():
        for x in (d.get(aid) or {}).get("notes") or []:
            if x.get("src") == bad:
                x["src"] = good
                fixed += 1
    e = d.get("440") or {}
    notes = e.get("notes") or []
    kept = [x for x in notes if x.get("src") != "18年上二o字第051號"]
    dropped440 = len(notes) - len(kept)
    if e:
        e["notes"] = kept
    n["債編字號更正notes"] = fixed
    n["440同案notes刪"] = dropped440
    # §247-1 fk 字號更正 94年度台上字第0號→652號，更正後同 k|no 去重
    e = d.get("247-1") or {}
    seen_k, kept_fk, fixed_fk, deduped_fk = set(), [], 0, 0
    for x in e.get("fk") or []:
        if x.get("no") == "94年度台上字第0號":
            x = {**x, "no": "94年度台上字第652號"}
            fixed_fk += 1
        k = f"{x.get('k')}|{x.get('no')}"
        if k in seen_k:
            deduped_fk += 1
            continue
        seen_k.add(k)
        kept_fk.append(x)
    if e:
        e["fk"] = kept_fk
    n["247-1字號更正fk"] = fixed_fk
    n["247-1更正後去重fk"] = deduped_fk
    # 確定誤掛：§681 18年上字第2264號第二則（退夥表示）刪，第一則合夥債務保留
    e = d.get("681") or {}
    notes = e.get("notes") or []
    kept = [x for x in notes
            if not (x.get("src") == "18年上字第2264號"
                    and str(x.get("t") or "").startswith("夥人之退夥"))]
    n["681退夥誤掛刪"] = len(notes) - len(kept)
    if e:
        e["notes"] = kept
    # 重複：§184 58年台上字第1421號截斷首則刪（完整次則保留）
    e = d.get("184") or {}
    notes = e.get("notes") or []
    kept = [x for x in notes
            if not (x.get("src") == "58年台上字第1421號"
                    and (x.get("t") or "") == "侵權行為固以故意或過失侵害他人之權利為成立要件")]
    n["184截斷重複刪"] = len(notes) - len(kept)
    if e:
        e["notes"] = kept
    # 無字號整類：債編 notes 無 src 全移除（19 則）；fk 字號不完整 2 則移除
    cn = cf = 0
    for aid, e in d.items():
        if not _in_zhai(aid) or not isinstance(e, dict):
            continue
        notes = e.get("notes") or []
        kept = [x for x in notes if str(x.get("src") or "").strip()]
        cn += len(notes) - len(kept)
        if "notes" in e:
            e["notes"] = kept
        fk = e.get("fk") or []
        kept_fk = [x for x in fk if (aid, x.get("no")) not in ZHAI_FK_INCOMPLETE]
        cf += len(fk) - len(kept_fk)
        if "fk" in e:
            e["fk"] = kept_fk
    n["債編無字號notes整類刪"] = cn
    n["債編不完整字號fk刪"] = cf
    # 參見占位 103：僅「參見本法第X條。」標 see=1（顯示層移出判解計數）
    see = 0
    for aid, e in d.items():
        if not _in_zhai(aid) or not isinstance(e, dict):
            continue
        for x in e.get("notes") or []:
            if _re.fullmatch(r"參見本法第\d+條。", x.get("t") or ""):
                x["see"] = 1
                see += 1
    n["債編參見占位see標記"] = see
    return n


def fix_zhaibian(d):
    """civil_zhaibian.json：壞鍵 487-11 改鍵 487-1（苗栗地院102勞訴5）＋債編批。"""
    moved = 0
    if "487-11" in d:
        cur = d.setdefault("487-1", {})
        for key in ("fk", "notes", "ref"):
            if d["487-11"].get(key):
                cur[key] = (cur.get(key) or []) + d["487-11"][key]
                moved += len(d["487-11"][key])
        del d["487-11"]
    n = fix_zhai_book(d)
    n["487-11改鍵487-1"] = moved
    return n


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
    # 民法債編無爭議批（§153–756，見 fix_zhai_book）
    n.update(fix_zhai_book(d))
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
    out = fix_zihao_book(d)
    if any(x.get("no") == ENTRY_683["no"] for x in fk):
        out["民訴199注入90台上683"] = 0
        return out
    fk.insert(0, dict(ENTRY_683))
    out["民訴199注入90台上683"] = 1
    return out


def fix_ref_cases(d):
    """ref-cases：民法總則 §1–152 無連結（srcMissing）整類移除（11 則）；
    債編確定誤掛 §227-2 之 115台上1333（承攬瑕疵§514短期時效）只刪該處，§514 保留。"""
    removed = 0
    civil = d.get("civil") or {}
    for aid, rows in list(civil.items()):
        if not _in_zongze(aid):
            continue
        kept = [r for r in rows if not r.get("srcMissing")]
        removed += len(rows) - len(kept)
        civil[aid] = kept
    rows = civil.get("227-2") or []
    kept = [r for r in rows if "115年度台上字第1333號" not in str(r.get("no") or "")]
    if "227-2" in civil:
        civil["227-2"] = kept
    return {"ref總則srcMissing刪": removed, "ref227-2誤掛1333刪": len(rows) - len(kept),
            "ref地院court修正": fix_zihao_ref_court(d)}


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


# 刑法無字號 fk（R9 批，crim-r9 疊加；原檔縮排誤置於 main 內使 jobs 不可達，本批修復）
CRIM_NO_NUMBER=[("1","53台上"),("10","22上"),("10","28上"),("13","45台上"),("19","48台上"),("25","69台上"),("28","20非"),("29","55台上"),("38","78台非"),("50","71台上"),("55","79台上"),("80","70台上"),("121","74台上"),("131","31上"),("168","44台上"),("169","19上"),("171","29上"),("227","67台上"),("233","64台上")]
def fix_crim(d):
    n=0
    for art,no in CRIM_NO_NUMBER:
        fk=d.get(art,{}).get("fk",[]); kept=[x for x in fk if x.get("no")!=no]; n+=len(fk)-len(kept)
        if art in d: d[art]["fk"]=kept
    return {"刑法無字號fk移除":n}


# 憲法無src／無字號 notes（R14 批，2027-01-02 憲法掛載檢查無爭議清單，Arny 批准）
CONST_NO_SRC_ARTS=["15","22","26","64","133","172"]
def fix_const(d):
    n=0
    for art in CONST_NO_SRC_ARTS:
        notes=d.get(art,{}).get("notes",[]); kept=[x for x in notes if x.get("src")]; n+=len(notes)-len(kept)
        if art in d: d[art]["notes"]=kept
    return {"憲法無字號notes移除":n}


# 刑訴無完整字號 fk（R16 批，2027-01-02 刑訴掛載檢查無爭議清單，Arny 批准）
CRIM_PROC_NO_NUMBER=[("1","42台非"), ("31","20上"), ("37","76台上"), ("67","27抗"), ("88","72台上"), ("108","19抗"), ("155","75台上"), ("163","61台上"), ("184","26上"), ("220","26淪上"), ("233","70台上"), ("300","13上"), ("303","21非"), ("303","27上"), ("303","30上"), ("308","53台上"), ("309","28上"), ("323","25上"), ("323","45台上"), ("323","48台上"), ("323","49台上"), ("323","50台上"), ("331","29上"), ("331","321上"), ("334","38穂上"), ("354","46台上"), ("363","21上"), ("370","26偷上"), ("376","29抗"), ("395","37上"), ("405","73台抗")]
def fix_crim_proc(d):
    n=0
    for art,no in CRIM_PROC_NO_NUMBER:
        fk=d.get(art,{}).get("fk",[]); kept=[x for x in fk if x.get("no")!=no]; n+=len(fk)-len(kept)
        if art in d: d[art]["fk"]=kept
    return {"刑訴無字號fk移除":n}

# 勞資爭議處理法無字號 fk（R17 批，2027-01-02 勞資爭議處理法掛載檢查無爭議清單，Arny 批准）
LABOR_DISP_NO_NUMBER=[("25","（裁判摘錄，字號未查得；原裁定為高雄高等行政八九停一一）")]
def fix_labor_disp(d):
    n=0
    for art,no in LABOR_DISP_NO_NUMBER:
        fk=d.get(art,{}).get("fk",[]); kept=[x for x in fk if x.get("no")!=no]; n+=len(fk)-len(kept)
        if art in d: d[art]["fk"]=kept
    return {"勞爭法無字號fk移除":n}

# 勞動法23部無爭議批（R18，2027-01-02 工會/團協、勞動基準等、勞保就保勞退職災、性平就服職安等掛載檢查，Arny批准）
def _rm_fk(d,pairs):
    n=0
    for art,no in pairs:
        fk=d.get(art,{}).get("fk",[]); kept=[x for x in fk if x.get("no")!=no]; n+=len(fk)-len(kept)
        if art in d: d[art]["fk"]=kept
    return n
def _merge_fk(d,groups):
    n=0
    for art,no1,no2 in groups:
        fk=d.get(art,{}).get("fk",[])
        i=[k for k,x in enumerate(fk) if x.get("no")==no1]
        j=[k for k,x in enumerate(fk) if x.get("no")==no2]
        if no1==no2:
            if len(i)<2: continue
            a,b=i[0],i[1]
        else:
            if len(i)!=1 or len(j)!=1: continue
            a,b=i[0],j[0]
        if fk[b].get("t") and fk[b]["t"] not in fk[a].get("t",""):
            fk[a]["t"]=fk[a].get("t","")+"\n"+fk[b]["t"]
        del fk[b]; n+=1
    return n
def fix_labor_union(d):
    n=_rm_fk(d,[("9","（裁判摘錄，字號未查得）"),("11","最高行政法院97年度判字第636號")])
    m=_merge_fk(d,[("34","高院一O五上七六","高院一O五上七六"),("35","台北高等行政一O二訴三四三","台北高等行政一O二訴三四三"),("35","一O二勞裁四","一o二勞裁四"),("35","一O四勞裁六","一O四勞裁六"),("35","台北高等行政一O二訴更㈠九四","台北高等行政102年度訴更一字第94號"),("35","台北高等行政一O四訴更㈠七九","台北高等行政104年度訴更一字第79號")])
    return {"工會法無字號/誤掛fk移除":n,"工會法重複合併":m}
def fix_labor_std(d):
    n=_rm_fk(d,[("8","（文獻目錄）"),("71","（文獻目錄）"),("53","（裁判摘錄，字號未查得）")])
    m=_merge_fk(d,[("2","高院九四重勞上二","高院九四重勞上二"),("2","台北地院九七勞訴一二O","台北地院九七勞訴一二O"),("10-1","台北地院九六勞訴二O六","台北地院九六勞訴二O六"),("10-1","桃園地院九八勞訴三","桃園地院九八勞訴三"),("12","高院九八重勞上一三","高院九八重勞上一三")])
    moved=0
    if "1211" in d and d["1211"].get("fk"):
        d.setdefault("12",{"fk":[]}).setdefault("fk",[]).extend(d["1211"]["fk"]); del d["1211"]; moved=1
    return {"勞基法無字號fk移除":n,"勞基法重複合併":m,"勞基法1211移12":moved}
def fix_mass_layoff(d):
    return {"大解法無字號fk移除":_rm_fk(d,[("4","（裁判摘錄，字號未查得）")])}
def fix_labor_pen(d):
    return {"勞退無字號fk移除":_rm_fk(d,[("11","（學說論述）"),("12","（裁判摘錄，字號未查得）")])}
def fix_welfare_fund(d):
    return {"福利金無字號fk移除":_rm_fk(d,[("5","（判決摘錄字號未查得；併合勞委會台勞福一字第36240號函）")])}
def fix_gender_work(d):
    pairs=[("7","台中高等行政九九簡二二二"),("11","台北高等行政九八簡四八"),("11","台北高等行政九九簡八六九"),("11","台北地院一O—簡一六四"),("12","台北高等行政九四簡六四"),("13","台北高等行政一O—簡一一二"),("35","台中高等行政九七簡六六"),("36","台中高等行政九八簡八第三"),("12","勞動部嗚勞動條⑷一O四O—三一一五八號")]
    return {"性平重複/函釋誤標fk移除":_rm_fk(d,pairs)}
def fix_emp_serv(d):
    n=0
    for x in d.get("5",{}).get("fk",[]):
        if x.get("no")=="台北咼等行政九八訴二八O三":
            x["no"]="台北高等行政98年度訴字第2803號"; n+=1
    return {"就服字誤修正":n}


# 字號檢核 R20（2027-01-02 全站字號與法院對應檢核，Arny 指示確定錯誤直接修正）：
# (1) ref-cases 地方法院判決（含簡上/勞簡上合議庭）court 誤登記高等法院 -> 地方法院（57處）。
# (2) book fk k欄與字別不符：k=解釋但裁判字號 -> 判例/裁判；k=判例但判/裁字 -> 裁判；
#     k=決議但單一裁判字號 -> 判例/裁判/解釋。OCR字別臺搞/台搞->臺抗/台抗等確定錯誤一併修正。
_ZIHAO_OCR = [("臺搞", "臺抗"), ("台搞", "台抗"), ("臺上上", "臺上"),
              ("名臺上", "臺上"), ("誰臺上", "臺上"), ("事臺上", "臺上")]
_ZIHAO_SUP = {"台上", "臺上", "上", "台抗", "臺抗", "抗", "台再", "臺再", "再",
              "台聲", "臺聲", "聲", "台非", "臺非", "非", "渝上", "渝抗", "滬上",
              "永上", "鄂上", "台簡抗", "臺簡抗", "聲再"}
def fix_zihao_book(d):
    n = 0
    for e in d.values():
        if not isinstance(e, dict):
            continue
        for x in e.get("fk") or []:
            no = str(x.get("no") or "")
            for a, b in _ZIHAO_OCR:
                if a in no:
                    no = no.replace(a, b); x["no"] = no; n += 1
            s = re.sub(r"\s", "", no)
            m = re.search(r"年(?:度)?([^\d字，。、；：]{1,8}?)字第", s)
            word = m.group(1) if m else None
            if s.count("字第") == 1 and "、" not in s and word:
                k = x.get("k")
                if k == "解釋" and word not in ("釋字", "院解字", "院字"):
                    x["k"] = "判例" if word in _ZIHAO_SUP else "裁判"; n += 1
                elif k == "判例" and word in ("判", "裁"):
                    x["k"] = "裁判"; n += 1
                elif k == "決議" and word != "民議" and "決議" not in s and "會議" not in s:
                    x["k"] = "解釋" if word in ("院字", "院解字", "釋字") else ("判例" if word in _ZIHAO_SUP else "裁判"); n += 1
    return {"字號檢核k欄/OCR字別修正": n}

def fix_zihao_ref_court(d):
    n = 0
    for dd in d.values():
        if not isinstance(dd, dict):
            continue
        for rows in dd.values():
            for r in rows or []:
                if r.get("court") == "高等法院" and re.search(
                        r"地方法院.*年度?(?:訴|簡|易|勞訴|重勞訴|原易|原訴|自|審易|虎簡|簡上|勞簡上)字",
                        str(r.get("no") or "")):
                    r["court"] = "地方法院"; n += 1
    return n

def main():
    write = "--write" in sys.argv
    total = {}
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
        ("data/book/civil_zhaibian.json", fix_zhaibian, "default",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["civil_zhaibian"]=', False),
        ("data/book/crim.json", fix_crim, "default",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["crim"]=', False),
        ("data/book/crim_proc.json", fix_crim_proc, "default",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["crim_proc"]=', False),
        ("data/book/labor_disp.json", fix_labor_disp, "default",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["labor_disp"]=', False),
        ("data/book/labor_union.json", fix_labor_union, "default",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["labor_union"]=', False),
        ("data/book/labor_std.json", fix_labor_std, "default",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["labor_std"]=', False),
        ("data/book/mass_layoff.json", fix_mass_layoff, "default",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["mass_layoff"]=', False),
        ("data/book/labor_pen.json", fix_labor_pen, "default",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["labor_pen"]=', False),
        ("data/book/welfare_fund.json", fix_welfare_fund, "default",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["welfare_fund"]=', False),
        ("data/book/gender_work.json", fix_gender_work, "default",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["gender_work"]=', False),
        ("data/book/emp_serv.json", fix_emp_serv, "default",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["emp_serv"]=', False),
        ("data/book/civil_appoint.json", fix_zihao_book, "auto",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["civil_appoint"]=', False),
        ("data/book/civil_merit.json", fix_zihao_book, "auto",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["civil_merit"]=', False),
        ("data/book/civil_pension_old.json", fix_zihao_book, "auto",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["civil_pension_old"]=', False),
        ("data/book/civil_retirement_old.json", fix_zihao_book, "auto",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["civil_retirement_old"]=', False),
        ("data/book/civil_service.json", fix_zihao_book, "auto",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["civil_service"]=', False),
        ("data/book/discipline.json", fix_zihao_book, "auto",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["discipline"]=', False),
        ("data/book/law_r0030001.json", fix_zihao_book, "auto",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["law_r0030001"]=', False),
        ("data/book/law_s0030001.json", fix_zihao_book, "auto",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["law_s0030001"]=', False),
        ("data/book/const.json", fix_const, "compact",
         'window.__BOOK__=window.__BOOK__||{};window.__BOOK__["const"]=', False),
    ]
    for rel, fixer, fmt, prefix, js_separate in jobs:
        path = ROOT / rel
        counts, changed, orig, text = _process(path, fixer, fmt, write, rel)
        for k, v in counts.items():
            total[k] = total.get(k, 0) + v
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
