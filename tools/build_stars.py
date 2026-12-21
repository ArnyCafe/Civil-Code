#!/usr/bin/env python3
"""條文重要性星級（AI 依站內訊號評級，核心法典限定）。

方法（誠實揭露，非逐條人工/AI 閱讀評級）：
- 範圍：核心 14 部法律的現行條文（憲法、憲法增修、民法、民訴、刑法、刑訴、
  行政程序、行政訴訟、公司法、勞基法、工會法、團體協約法、勞資爭議處理法、勞動事件法）。
  其餘法規未評級，介面不顯示星。
- 分數 = 考題掛載數×4 + min(判解數,30) + 問題意識數×6 + min(不當勞動行為裁決掛載數,20)/2
  訊號來源：data/exams/refs.json、data/ruling-counts.json、data/issues.json、data/uflb.json。
- 門檻：>=25 為 ★★★、>=8 為 ★★、其餘 ★。
輸出 data/stars.json：{lawId: {artId: 1|2|3}}，可逐批擴充涵蓋法規（改 CORE 後重跑）。
"""
import collections
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
CORE = ['const', 'const_add', 'civil', 'civ_proc', 'crim', 'crim_proc',
        'admin_proc', 'admin_lit', 'company', 'labor_std', 'labor_union',
        'coll_agree', 'labor_disp', 'labor_inc']


def load(p):
    return json.loads((ROOT / p).read_text(encoding='utf-8'))


def main():
    refs = load('data/exams/refs.json')
    rc = load('data/ruling-counts.json')
    iss = load('data/issues.json')
    uf = collections.Counter()
    for e in load('data/uflb.json'):
        for k in e.get('arts') or []:
            uf[k] += 1
    out = {}
    counts = collections.Counter()
    for lid in CORE:
        d = load(f'data/laws/{lid}.json')
        out[lid] = {}
        for it in d['items']:
            if it.get('t') != 'A' or it.get('d'):
                continue
            k = f"{lid}:{it['id']}"
            score = (len(refs.get(k, [])) * 4
                     + min(sum(rc.get(lid, {}).get(it['id'], [])), 30)
                     + len(iss.get(k, [])) * 6
                     + min(uf.get(k, 0), 20) / 2)
            stars = 3 if score >= 25 else 2 if score >= 8 else 1
            out[lid][it['id']] = stars
            counts[stars] += 1
    (ROOT / 'data/stars.json').write_text(
        json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    total = sum(counts.values())
    print(f"laws={len(CORE)} articles={total} "
          f"3stars={counts[3]} 2stars={counts[2]} 1star={counts[1]}")


if __name__ == '__main__':
    main()
