#!/usr/bin/env python3
"""民法總則判決無爭議批 curated override（防復活）。

來源：2027-01-01 民法總則掛載檢查 01-判決.md / 01-誤掛清單.csv 之「確定」項。
疑似誤掛／過掛／無連結／無字號等爭議項不在本清單，不得在此擅自增刪。

背景：data/book/civil.json（5,453,171 bytes）過大無法推送，線上以
js/book.js 載入層 curated override 修正（與既有壞鍵併入 1211→12、
CASE_FIX 字號對照、deduped 空殼濾除同一模式）。本腳本是同一清單的
資料層版本：日後 civil.json／civil_zongze.json 由 OCR 重新產生或終於
可推送時，先跑本腳本再產生 .js 鏡像，避免已修缺陷復活；跑完後
book.js 的 override 仍可留著（冪等，找不到目標即無動作）。

用法（repo 根目錄）：
  python3 tools/curated_book_fixes.py            # dry-run，只報告
  python3 tools/curated_book_fixes.py --write    # 寫入 json 並重建 .js 鏡像
注意：--write 若改動 civil.json，該檔仍過大、勿直接推送；推送包只帶
js/book.js 與 civil_zongze.json/.js（見修復報告）。
"""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
BOOK = ROOT / "data" / "book"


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
    return n


def fix_zongze(d):
    """civil_zongze.json：§145 fk 字號 53台上391→1391（連錯案一併修）。"""
    fixed = 0
    for x in (d.get("145") or {}).get("fk") or []:
        if x.get("no") == "53年台上字第391號":
            x["no"] = "53年台上字第1391號"
            fixed += 1
    return {"145字號更正(zongze)": fixed}


def write_mirror(name, text):
    (BOOK / f"{name}.json").write_text(text, encoding="utf-8")
    prefix = f'window.__BOOK__=window.__BOOK__||{{}};window.__BOOK__["{name}"]='
    (BOOK / f"{name}.js").write_text(prefix + text + ";", encoding="utf-8")


def main():
    write = "--write" in sys.argv
    total = {}
    for name, fixer in [("civil", fix_civil), ("civil_zongze", fix_zongze)]:
        p = BOOK / f"{name}.json"
        if not p.exists():
            print(f"{name}.json 不存在，跳過")
            continue
        orig = p.read_text(encoding="utf-8")
        d = json.loads(orig)
        counts = fixer(d)
        total.update(counts)
        # 沿用原檔格式：civil 為緊湊、zongze 為預設分隔；以原檔是否含 '": {' 判斷
        if '": {' in orig[:200]:
            text = json.dumps(d, ensure_ascii=False)
        else:
            text = json.dumps(d, ensure_ascii=False, separators=(",", ":"))
        changed = text != orig
        print(f"{name}.json: {counts} changed={changed} bytes {len(orig.encode())}->{len(text.encode())}")
        if write and changed:
            write_mirror(name, text)
            print(f"  已寫入 {name}.json + {name}.js 鏡像")
            if name == "civil":
                print("  警告：civil.json 過大，勿直接推送；線上靠 js/book.js override。")
    print("合計:", total, "（dry-run，未寫入）" if not write else "（已寫入）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
