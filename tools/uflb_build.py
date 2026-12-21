# 不當勞動行為裁決決定：掛載與資料檔產生（v133）。先跑 tools/uflb_parse.py
import json,re,csv,collections,os
import os
D=os.environ.get('UFLB_DIR','uflbdrive'); R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P=json.load(open(f'{D}/parsed.json'))
rows=list(csv.DictReader(open(f'{D}/total.csv',encoding='utf-8-sig')))
def nk(c):
    a,b=c.split('-',1)
    if b.isdigit(): return f'{a}-{int(b):02d}'
    return f'{a}-更1'
C={nk(r['案號']):r for r in rows}
LID={'工會法':'labor_union','工會法施行細則':'union_rules','團體協約法':'coll_agree','勞資爭議處理法':'labor_disp','勞動基準法':'labor_std','大量解僱勞工保護法':'mass_layoff','不當勞動行為裁決辦法':'ulp','民法':'civil'}
def arts_of(lid):
    d=json.load(open(f'{R}/data/laws/{lid}.json')); return {it['id'] for it in (d['items'] if isinstance(d,dict) else d) if it.get('t')=='A'}
ART={l:arts_of(l) for l in set(LID.values())}
def ok(c): return LID.get(c[0]) and c[1] in ART[LID[c[0]]]
out=[];full=collections.defaultdict(dict);stat=collections.Counter()
for p in P:
    k=p['key']; c=C.get(k) or C.get(k.replace('更1','更1'))
    main=p['main']
    if k=='110-46':
        m=re.search(r'\n主\n(.*?)\n事實及理由',p['full'],re.S); main=m.group(1).replace('工會文法','工會法')
    full_txt=p['full']
    # 實體法：主文 → 請求裁決事項 → 全文最多引用之工會法35/團協6
    sub=None
    KO=re.compile(r'(?:構成|違反)(?:新)?(工會法|團體協約法)第(\d+)條(?:第(\d+)項)?')
    def kfind(t,pos=0):
        for m in KO.finditer(t,pos):
            if t[m.end():m.end()+5] in ('規定之事由','規定所生爭') or t[m.end():m.end()+4]=='規定之事': continue
            return m
    fm=kfind(re.sub(r'\s+','',main))
    if not fm:
        ff=re.sub(r'\s+','',full_txt); i=ff.find('請求裁決事項')
        fm=kfind(ff,max(i,0))
    if fm and (fm.group(1),fm.group(2),fm.group(3),None,0) and ok((fm.group(1),fm.group(2))): sub=(fm.group(1),fm.group(2),fm.group(3),None,0)
    for x in (p['mainc'] if p['main'] and not sub else []):
        if x[0] not in ('勞資爭議處理法','不當勞動行為裁決辦法') and ok(x): sub=x;break
    if not sub:
        i=re.sub(r'\s+','',full_txt).find('請求裁決事項')
        if i>=0:
            for x in p['cites']:
                if x[4]>i and x[0] not in ('勞資爭議處理法','不當勞動行為裁決辦法') and ok(x): sub=x;break
    if not sub:
        cnt=collections.Counter((x[0],x[1]) for x in p['cites'] if x[0] not in ('勞資爭議處理法','不當勞動行為裁決辦法') and ok(x))
        if cnt: t=cnt.most_common(1)[0][0]; sub=(t[0],t[1],None,None,0)
    arts=[]
    if sub: arts.append(LID[sub[0]]+':'+sub[1]); stat['sub:'+arts[0]]+=1
    else: stat['nosub']+=1
    res=(c or {}).get('裁決結果','') or ('不受理' if '不受理' in main[:30] else '')
    if '不受理' in res or re.match(r'^本件不受理',main):
        proc='labor_disp:41' if '41' in [x[1] for x in p['cites'] if x[0]=='勞資爭議處理法'] else None
        # 不受理：據上論結引用之勞爭法條文（46 以外第一條）
        tail=full_txt[full_txt.rfind('據上論結'):] if '據上論結' in full_txt else ''
        from_tail=[x for x in json.loads(json.dumps(p['cites'])) if False]
        tc=[m for m in re.finditer(r'勞資爭議處理法第\s*(\d+)\s*條',tail)]
        pa=[m.group(1) for m in tc if m.group(1)!='46']
        pa=pa or [x[1] for x in p['cites'] if x[0]=='勞資爭議處理法' and x[1]!='46']
        proc='labor_disp:'+(pa[0] if pa else '41')
    elif sub and sub[0]=='工會法' and sub[1]=='35' and sub[2]=='2' and not any(x[0]=='工會法' and x[1]=='35' and x[2]=='1' for x in p['mainc']):
        proc='labor_disp:39'
    else: proc='labor_disp:51'
    if proc not in arts: arts.append(proc)
    stat['proc:'+proc]+=1
    y=p['y']
    e=dict(k=k,no=p['no'],date=p['date'],y=y,gist=p['gist'],main=main,arts=arts)
    if c:
        e['app']=c['申請人']; e['resp']=c['相對人（單位）'] or c['相對人（代表人）']; e['type']=c['案件類型'] if c['案件類型']!='-' else ''
        e['res']={'構成不當勞動行為（成立或部分成立）':'成立','駁回':'駁回','不受理':'不受理'}.get(c['裁決結果'],c['裁決結果'])
        e['url']=c['原始網址']
    else:
        e['res']='不受理' if '不受理' in main[:20] else ('駁回' if re.search(r'駁回。?$',main) and '構成' not in main else '成立')
        m=re.search(r'申請人[：:\s]*([^\n]*?)(?:住|設)',full_txt); e['app']=m.group(1).strip() if m else ''
        m=re.search(r'相對人[：:\s]*([^\n]*?)(?:住|設)',full_txt); e['resp']=m.group(1).strip() if m else ''
        e['type']=''; e['url']=''
    e['drive']='https://drive.google.com/file/d/%s/view'%p['id']
    if p['ocr']: e['ocr']=1
    out.append(e); full[str(y)][k]=full_txt
def sk(e):
    a,b=e['k'].split('-'); return (int(a), 999 if not b.isdigit() else int(b))
out.sort(key=sk)
json.dump(out,open(f'{D}/uflb-meta.json','w'),ensure_ascii=False)
json.dump(dict(full),open(f'{D}/uflb-full.json','w'),ensure_ascii=False)
print(len(out)); print(stat.most_common(30))
print('no date',[e['k'] for e in out if not e['date']])
