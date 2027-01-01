#!/usr/bin/env python3
"""歷屆律師考題 → 各法「考古題」分頁資料，並為每題標出解題需要的條文。

用法：
  python3 tools/build_exam_bylaw.py          # 產生 data/exams/bylaw.json(.js)
  python3 tools/build_exam_bylaw.py --eval   # 以「題目明文引用條文」的題目評估推定準確度

每題的條文分兩種：
  e：題目、選項或申論題【參考法條】明文引用的條文（build_exams.py 已抽出的 refs）
  c：編者逐題校訂之條文（data-src/exams/curated.json；有校訂者不再自動推定；
     陣列首項為 "!" 者，表示題目引用條文抽取有誤，改以校訂條文完全取代；
     "-法規:條號" 為逐條排除：refs 套裝污染或推定誤掛者由此移除，重建不復活，
     且不影響同題其他掛載；"+法規:條號" 為逐條增補校訂條文，同樣不清除推定。
     僅有 -／+ 條目時保留自動推定；有一般校訂條目時維持原語意（不再推定）。）
  i：推定條文——依題目與選項用語，在該科目涵蓋的法律中以 BM25 比對條文內容與題旨，取分數最高者。
     題目點名某法（如「依勞動基準法規定」）時，只在該法中比對。

輸出 data/exams/bylaw.json：
  {"labor_std": [["114-2-0103", 2, [["11","e"], ["12","i"]]], …], …}
  依年度新→舊排序；一題涉及數法時，於各法皆列出（條文只列該法者）。
"""
import json, math, os, re, sys
ANS_W = int(os.environ.get('ANS_W', 0)); RATIO = float(os.environ.get('RATIO', .7))
from collections import Counter, defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EX = os.path.join(ROOT, 'data', 'exams')

PUB = ['const', 'const_add', 'const_proc', 'crsl', 'local_gov', 'admin_proc', 'admin_app', 'admin_lit',
       'admin_exec', 'admin_pen', 'state_comp', 'org_basic', 'admin_corp', 'conflict_laws']
CIV = ['civil', 'civ_proc', 'family', 'non_lit']
CRIM = ['crim', 'crim_proc', 'lay_judge']
ETH = ['lawyer', 'lawyer_ethics', 'judges', 'judge_ethics']
COM = ['company', 'insurance', 'bill', 'securities']
LABOR = ['labor_std', 'labor_union', 'coll_agree', 'labor_disp', 'labor_ins', 'labor_pen', 'gender_work',
         'labor_occ_ins', 'emp_ins', 'emp_serv', 'mass_layoff', 'labor_inc', 'senior_emp', 'labor_std_rules', 'labor_leave']
TAX = ['tax_coll', 'income_tax', 'vat', 'estate_tax', 'land_tax', 'house_tax', 'amt', 'taxpayer', 'deed_tax', 'customs']
IP = ['patent', 'trademark', 'copyright', 'trade_secret', 'fair_trade']


def subject_laws(s):
    if '海商' in s: return ['maritime']
    if '勞動' in s: return LABOR
    if '財稅' in s: return TAX
    if '智慧財產' in s: return IP
    if '刑法' in s: return CRIM + (ETH if '倫理' in s else [])
    if '民法' in s: return CIV
    if '公司' in s or '商事' in s:
        return COM + (['comp_exec'] if '強制執行' in s else []) + (['maritime'] if '海商' in s else [])
    if '憲法' in s or '行政' in s: return PUB
    return []


def bigrams(t):
    t = re.sub(r'第\s*[\d一二三四五六七八九十百○〇零]+\s*條(之[\d一二三四五六七八九十]+)?', ' ', t)
    out = []
    for seg in re.findall(r'[一-鿿]+', t):
        out += [seg[i:i + 2] for i in range(len(seg) - 1)]
    return out


def load_laws(ids):
    arts = {}
    for lid in ids:
        f = os.path.join(ROOT, 'data', 'laws', lid + '.json')
        if not os.path.exists(f): continue
        d = json.load(open(f, encoding='utf-8'))
        for it in d['items']:
            if it.get('t') != 'A' or it.get('d'): continue
            c = it.get('c', '')
            if '（刪除）' in c[:8] or c.strip() in ('刪除', '（刪除）'): continue
            ti = it.get('ti') or ''
            arts[(lid, it['id'])] = bigrams(c) + bigrams(ti) * 2
    return arts


class BM25:
    def __init__(self, docs, k1=1.4, b=0.6):
        self.keys = list(docs)
        self.tf = [Counter(docs[k]) for k in self.keys]
        self.len = [len(docs[k]) or 1 for k in self.keys]
        self.avg = sum(self.len) / max(1, len(self.len))
        df = Counter()
        for c in self.tf: df.update(c.keys())
        N = len(self.keys)
        self.idf = {w: math.log(1 + (N - n + .5) / (n + .5)) for w, n in df.items()}
        self.k1, self.b = k1, b
        self.by_law = defaultdict(list)
        for i, k in enumerate(self.keys): self.by_law[k[0]].append(i)

    def score(self, q, laws):
        qc = Counter(w for w in q if w in self.idf)
        res = []
        idx = [i for l in laws for i in self.by_law.get(l, [])]
        for i in idx:
            tf, L, s = self.tf[i], self.len[i], 0.0
            for w, qn in qc.items():
                f = tf.get(w)
                if f: s += self.idf[w] * f * (self.k1 + 1) / (f + self.k1 * (1 - self.b + self.b * L / self.avg)) * (1 + math.log(qn))
            if s > 0: res.append((s, self.keys[i]))
        res.sort(reverse=True)
        return res


def law_names():
    cat = json.load(open(os.path.join(ROOT, 'data', 'index.json'), encoding='utf-8'))['laws']
    names = []
    for x in cat:
        if '命令' in x.get('category', '') or '廢止' in x.get('category', ''): continue
        for n in {x['name'], *(x.get('shorts') or [])}:
            n = n.replace('中華民國', '')
            # 只認法規全名或以「法、條例、規則…」結尾的簡稱，避免「公司」「保險」「土地」等一般用語誤判
            if n.endswith(('法', '條例', '規則', '細則', '規範', '通則', '條文')) and len(n) >= 2:
                names.append((n, x['id']))
    names.sort(key=lambda a: -len(a[0]))
    return names


def mentioned(text, names):
    found, t = set(), text
    for n, lid in names:
        if n in t:
            found.add(lid)
            t = t.replace(n, '　')
    return found


def pick(res, top_n, ratio):
    if not res: return []
    s0 = res[0][0]
    if s0 < 12: return [res[0][1]]  # 稽核修復：每題至少掛一條，低分仍取最高分推定
    out = [res[0][1]]
    for s, k in res[1:top_n]:
        if s >= s0 * ratio: out.append(k)
    return out


def main(evaluate=False):
    index = json.load(open(os.path.join(EX, 'index.json'), encoding='utf-8'))
    all_laws = sorted({l for m in index for l in subject_laws(m['subject'])})
    names = law_names()
    arts = load_laws(all_laws + [lid for _, lid in names if lid not in all_laws and lid in {
        'land', 'comp_exec', 'maritime', 'conflict_laws', 'labor_inc', 'fair_trade'}])
    bm = BM25(arts)
    valid = set(arts)
    bylaw = defaultdict(list)
    cur_f = os.path.join(ROOT, 'data-src', 'exams', 'curated.json')
    curated = {k: v for k, v in json.load(open(cur_f, encoding='utf-8')).items() if not k.startswith('_')} if os.path.exists(cur_f) else {}
    hit = tot = 0
    refs_e = Counter()  # 各法應為 e（明文引用且未排除）之掛載數，供整類滅失檢核
    nq = ni = 0
    for m in sorted(index, key=lambda x: (-x['roc'], x['id'])):
        p = json.load(open(os.path.join(EX, m['id'] + '.json'), encoding='utf-8'))
        core = [l for l in subject_laws(m['subject']) if l in bm.by_law]
        for q in p['qs']:
            essay = not q.get('o')
            text = q['q'].split('【參考法條】')[0] + '\n' + '\n'.join(q.get('o') or [])
            exp = [tuple(r.split(':', 1)) for r in (q.get('refs') or [])]
            exp = [k for k in exp if k[0]]
            men = {l for l in mentioned(text, names) if l in bm.by_law}
            laws = (men & set(core)) or men or set(core)
            inf = []
            if essay:
                parts = re.split(r'\n(?=[（(]?[一二三四五六七八九十]+[)）、])', q['q'].split('【參考法條】')[0])
                facts = bigrams(parts[0])
                for sub in parts[1:] or parts:
                    sl = ({l for l in mentioned(sub, names) if l in bm.by_law} & set(core)) or laws
                    inf += pick(bm.score(bigrams(sub) * 3 + facts, sl), 3, .75)
            else:
                L = 'ABCDE'
                ans = [o for i, o in enumerate(q.get('o') or []) if q.get('a') and L[i] in q['a'] and not re.search(r'[#*]', q['a'])]
                inf = pick(bm.score(bigrams(text) + bigrams(' '.join(ans)) * ANS_W, laws), 3, RATIO)
            if evaluate and exp and not essay:
                tot += 1
                hit += any(k in exp for k in inf)
                continue
            cur = curated.get(f"{m['id']}#{q['n']}")
            bang = bool(cur and cur[0] == '!')
            if bang:  # 題目引用條文抽取有誤：以校訂條文完全取代
                exp, cur = [], cur[1:]
            # 逐條排除／增補（-／+）：只動指名條文，不清除同題其他掛載；
            # refs 套裝污染（如公司法題掛民法§59）以 - 排除，重跑 build 不復活。
            excl = {tuple(r[1:].split(':', 1)) for r in (cur or []) if r.startswith('-')}
            adds = [tuple(r[1:].split(':', 1)) for r in (cur or []) if r.startswith('+')]
            plain = [r for r in (cur or []) if not r.startswith(('-', '+'))]
            exp = [k for k in exp if k not in excl]
            for k in exp: refs_e[k[0]] += 1
            arts_q = []
            for k in exp:
                if k not in arts_q: arts_q.append((k, 'e'))
            seen = {k for k, _ in arts_q}
            if plain or bang or cur == []:  # 一般校訂／!／空陣列：維持原語意，不再自動推定
                inf = []
                for r in plain:
                    k = tuple(r.split(':', 1))
                    if k not in seen and k not in excl: arts_q.append((k, 'c')); seen.add(k)
            for k in inf:
                if k not in seen and k not in excl and k in valid: arts_q.append((k, 'i')); seen.add(k)
            for k in adds:  # 增補校訂：已明文引用者保留 e，推定者升 c，未掛者新增 c
                if k in excl: continue
                if k in seen:
                    arts_q = [(kk, 'c' if kk == k and f == 'i' else f) for kk, f in arts_q]
                else:
                    arts_q.append((k, 'c')); seen.add(k)
            nq += 1; ni += bool(arts_q)
            per = defaultdict(list)
            for (l, a), f in arts_q: per[l].append([a, f])
            if not per and laws:
                per[sorted(laws, key=lambda l: core.index(l) if l in core else 99)[0]] = []
            for l, lst in per.items():
                bylaw[l].append([m['id'], q['n'], lst])
    if evaluate:
        print(f'明文引用之選擇題 {tot} 題：推定條文命中至少一條 {hit} 題（{hit / max(1, tot):.1%}）')
        return
    # 整類檢核：某法 refs 明文引用眾多卻產出 e=0，表示 bylaw 未隨 refs 重建或 flag 被降級
    # （2027-01-01 民法 2,492 處 e 全數誤標 i 即此類），寧可停下也不要產出錯誤標示。
    e_out = Counter(l for l, lst in bylaw.items() for _, _, arts in lst for _, f in arts if f == 'e')
    dead = [(l, refs_e[l]) for l in refs_e if refs_e[l] >= 20 and not e_out[l]]
    if dead: raise SystemExit(f'e flag 整類滅失，請查 refs 與重建流程：{dead}')
    print('flag 分布：', dict(Counter(f for lst in bylaw.values() for _, _, arts in lst for _, f in arts)),
          '；民法 e', e_out['civil'])
    out = dict(sorted(bylaw.items()))
    json.dump(out, open(os.path.join(EX, 'bylaw.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    open(os.path.join(EX, 'bylaw.js'), 'w', encoding='utf-8').write(
        'window.__EXAM_BYLAW__=' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')
    print(f'{nq} 題，其中 {ni} 題標出條文；{len(out)} 部法律：',
          ', '.join(f'{l}:{len(v)}' for l, v in sorted(out.items(), key=lambda a: -len(a[1]))[:25]))


if __name__ == '__main__':
    main('--eval' in sys.argv)
