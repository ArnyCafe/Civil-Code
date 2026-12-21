#!/usr/bin/env python3
"""國考考題 → 🏛 查詢面板檢索索引（v135）。

用法：python3 tools/build_exam_search.py
輸出 data/exam-search.json 與 data/exam-search.js（window.__EXAM_SEARCH__）。
格式同 ir-search entry：[type 5考題, yearCE, date, no, title, lawIdx, art, panel, text, 全文, paperId, 題號, 相關條文, 首條flag]
相關條文取 data/exams/bylaw.json 的掛載（e 明文引用／c 校訂／i 推定），明文引用優先；
首條為明文引用者 panel='exams'（跳條文並開考題面板，該題必在面板內），其餘 panel=''（只跳相關條文）。
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EX = os.path.join(ROOT, 'data', 'exams')
LETTERS = 'ABCDE'
FLAG_ORDER = {'e': 0, 'c': 1, 'i': 2}


def paper_label(m):
    if m.get('cat'):
        return f"{m['roc']} 年{m['cat']}・{m['subject']}"
    return f"{m['roc']} 年律師{'一試' if m['test'] == 1 else '二試'}・{m['subject']}"


def main():
    all_laws = {l['id']: l['name'] for l in json.load(open(os.path.join(ROOT, 'data', 'index.json')))['laws']}
    laws, law_idx = [], {}
    def law_index(lid):
        if lid not in law_idx:
            law_idx[lid] = len(laws)
            laws.append([lid, all_laws.get(lid, lid)])
        return law_idx[lid]
    bylaw = json.load(open(os.path.join(EX, 'bylaw.json')))
    mounts = {}
    for lid, lst in bylaw.items():
        for pid, n, arts in lst:
            mounts.setdefault((pid, n), []).extend((lid, a, f) for a, f in arts)
    idx = json.load(open(os.path.join(EX, 'index.json')))
    idx.sort(key=lambda m: (-m['roc'], m.get('cat') or '律師', m['test'], m['subject'], m['id']))
    entries = []
    for m in idx:
        paper = json.load(open(os.path.join(EX, m['id'] + '.json')))
        for q in sorted(paper['qs'], key=lambda x: x['n']):
            rel = sorted(mounts.get((m['id'], q['n']), []),
                         key=lambda t: (FLAG_ORDER.get(t[2], 3), t[0], t[1]))
            seen, uniq = set(), []
            for lid, a, f in rel:
                if (lid, a) in seen:
                    continue
                seen.add((lid, a))
                uniq.append((lid, a, f))
            first = uniq[0] if uniq else ('', '', '')
            head = paper_label(m)
            opts = q.get('o') or []
            full = q['q']
            if opts:
                full += '\n' + '\n'.join(f"({LETTERS[i]}) {o}" for i, o in enumerate(opts))
            if q.get('a'):
                full += f"\n【答案】{q['a']}"
            rel_str = ','.join(f'{lid}:{a}:{f}' for lid, a, f in uniq[:12])
            entries.append([
                5, m['roc'] + 1911, f"{m['roc']}年", f"第{q['n']}題", head,
                law_index(first[0]) if first[0] else -1, first[1],
                'exams' if first[2] == 'e' else '',
                '',  # 摘要由前端自全文取，避免與全文重複存一份
                full, m['id'], q['n'], rel_str, first[2],
            ])
    out = {'laws': laws, 'e': entries}
    with open(os.path.join(ROOT, 'data', 'exam-search.json'), 'w') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(ROOT, 'data', 'exam-search.js'), 'w') as f:
        f.write('window.__EXAM_SEARCH__ = ')
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
        f.write(';\n')
    print(f"exam-search: {len(entries)} 題, {len(idx)} 份試卷")


if __name__ == '__main__':
    main()
