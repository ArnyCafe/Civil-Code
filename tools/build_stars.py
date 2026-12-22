#!/usr/bin/env python3
"""條文重要性星級（AI 依站內訊號評級）。

方法（誠實揭露，非逐條人工/AI 閱讀評級）：
- 範圍（v159 擴充，原僅核心 14 部）：核心 14 部 ＋ 六法核心法典（js/core-laws.js
  EINK_CORE 21 部）＋ 國考考題曾引用之法規（data/exams/refs.json）＋ 勞動法群
  （分類「勞動法規」主法＋勞動事件法群＋有函釋資料之法規 js/core-laws.js
  INTERP_LAWS；280 部勞動法規命令不逐條評級，避免無訊號條文灌水）。
  其餘法規未評級，介面不顯示 AI 星（使用者仍可自訂星級覆寫）。
- 分數 = 考題掛載數×4 + min(判解數,30) + 問題意識數×6
         + min(不當勞動行為裁決掛載數,20)/2 + min(函釋掛載數,40)/8
  訊號來源：data/exams/refs.json、data/ruling-counts.json、data/issues.json、
  data/uflb.json、data/interp/<lawId>.json（arts 掛載；著作權函釋分片不計，
  僅計 copyright.json 本體掛載）。
- 門檻：>=25 為 ★★★、>=8 為 ★★、其餘 ★。
輸出 data/stars.json：{lawId: {artId: 1|2|3}}。使用者覆寫存小六法本機
（U.starOv），不在本檔，覆寫優先於 AI 星級。
"""
import collections
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
CORE14 = ['const', 'const_add', 'civil', 'civ_proc', 'crim', 'crim_proc',
          'admin_proc', 'admin_lit', 'company', 'labor_std', 'labor_union',
          'coll_agree', 'labor_disp', 'labor_inc']


def load(p):
    return json.loads((ROOT / p).read_text(encoding='utf-8'))


def shared_list(name):
    src = (ROOT / 'js/core-laws.js').read_text(encoding='utf-8')
    m = re.search(name + r"\s*=\s*\[([^\]]*)\]", src)
    return re.findall(r"'([^']+)'", m.group(1)) if m else []


def scope(refs):
    idx = load('data/index.json')['laws']
    labor_main = [l['id'] for l in idx if l.get('category') == '勞動法規']
    exam_laws = sorted({k.split(':')[0] for k in refs})
    ids = (CORE14 + shared_list('EINK_CORE') + exam_laws + labor_main
           + ['labor_inc', 'labor_inc_rules', 'labor_inc_trial_rules']
           + shared_list('INTERP_LAWS'))
    seen, out = set(), []
    for i in ids:
        if i not in seen:
            seen.add(i)
            out.append(i)
    return out


def interp_counts():
    counts = {}
    for lid in shared_list('INTERP_LAWS'):
        p = ROOT / f'data/interp/{lid}.json'
        if not p.exists():
            continue
        arts = load(f'data/interp/{lid}.json').get('arts') or {}
        counts[lid] = {art: len(v) for art, v in arts.items()}
    return counts


def main():
    refs = load('data/exams/refs.json')
    rc = load('data/ruling-counts.json')
    iss = load('data/issues.json')
    uf = collections.Counter()
    for e in load('data/uflb.json'):
        for k in e.get('arts') or []:
            uf[k] += 1
    interp = interp_counts()
    out, counts, skipped = {}, collections.Counter(), []
    for lid in scope(refs):
        if not (ROOT / f'data/laws/{lid}.json').exists():
            skipped.append(lid)
            continue
        d = load(f'data/laws/{lid}.json')
        out[lid] = {}
        for it in d['items']:
            if it.get('t') != 'A' or it.get('d'):
                continue
            k = f"{lid}:{it['id']}"
            score = (len(refs.get(k, [])) * 4
                     + min(sum(rc.get(lid, {}).get(it['id'], [])), 30)
                     + len(iss.get(k, [])) * 6
                     + min(uf.get(k, 0), 20) / 2
                     + min(interp.get(lid, {}).get(it['id'], 0), 40) / 8)
            stars = 3 if score >= 25 else 2 if score >= 8 else 1
            out[lid][it['id']] = stars
            counts[stars] += 1
    (ROOT / 'data/stars.json').write_text(
        json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    total = sum(counts.values())
    print(f"laws={len(out)} articles={total} "
          f"3stars={counts[3]} 2stars={counts[2]} 1star={counts[1]} skipped={skipped}")


if __name__ == '__main__':
    main()
