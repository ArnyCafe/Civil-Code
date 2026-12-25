# 不當勞動行為裁決決定：PDF 文字解析（v133）。用法：UFLB_DIR=<下載目錄> python3 tools/uflb_parse.py
import json,re,subprocess,os,sys,csv,collections
import os
D=os.environ.get('UFLB_DIR','uflbdrive')
dl=json.load(open(f'{D}/dl.json'))
NUMS='０１２３４５６７８９'
def raw(i):
    p=f'{D}/txt/{i}.ocr.txt'
    if os.path.exists(p): return open(p).read(),True
    return subprocess.run(['pdftotext','-q',f'{D}/pdf/{i}.pdf','-'],capture_output=True,text=True).stdout,False
FOOT=re.compile(r'^(第\s*\d+\s*頁\s*[，,]?\s*共\s*\d+\s*頁|\d{3}\s*-\s*\S+\s*裁決決定書.*|.*裁決決定書\s*第\s*\d+\s*頁.*|-\s*\d+\s*-)$')
MARK=re.compile(r'^(?:[壹貳參肆伍陸柒捌玖拾]+[、，]|[一二三四五六七八九十]+[、，]|[（(][一二三四五六七八九十0-9]+[)）]|\d+[、.．]|【|主文$|事實及理由|事實$|理由$|據上論結|中華民國|如不服|申請人[：:\s]|相對人[：:\s]|代表人|代理人|勞動部不當|行政院勞工委員會|裁決委員|主任裁決委員|上列當事人)')
def clean(t):
    t=t.replace('\f','\n').replace('\u3000',' ')
    lines=[l.strip() for l in t.split('\n')]
    nnum=sum(1 for l in lines if re.fullmatch(r'\d{1,2}',l))
    numbered = nnum>40
    out=[]
    for l in lines:
        if not l: continue
        if FOOT.match(l): continue
        if re.fullmatch(r'\d{1,3}',l): continue
        if numbered: l=re.sub(r'^\d{1,2}\s+(?=\D)','',l)
        out.append(l)
    # join
    paras=[]
    for l in out:
        c=re.sub(r'\s+','',l) if len(l)<=6 else l
        if paras and not MARK.match(re.sub(r'\s+','',l)) and not re.search(r'[。：:」]$',paras[-1]) :
            paras[-1]+=l
        else: paras.append(l)
    txt='\n'.join(paras)
    # remove spaces between CJK chars
    txt=re.sub(r'(?<=[\u4e00-\u9fff，。、；：「」（）])[ \t]+(?=[\u4e00-\u9fff，。、；：「」（）])','',txt)
    return txt
LAWS=['工會法施行細則','工會法','團體協約法','勞資爭議處理法','勞動基準法','大量解僱勞工保護法','不當勞動行為裁決辦法','民法','性別平等工作法','性別工作平等法','勞工退休金條例','職業安全衛生法','行政程序法','行政訴訟法','憲法','教師法','勞動事件法','民事訴訟法','就業服務法']
LID={'工會法':'labor_union','工會法施行細則':'union_rules','團體協約法':'coll_agree','勞資爭議處理法':'labor_disp','勞動基準法':'labor_std','大量解僱勞工保護法':'mass_layoff','不當勞動行為裁決辦法':'ulp','民法':'civil','性別平等工作法':None,'性別工作平等法':None,'勞工退休金條例':None,'憲法':'const'}
CN={'一':1,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10}
def cn(s):
    if s.isdigit(): return int(s)
    if s=='十':return 10
    if s.startswith('十'): return 10+CN[s[1]]
    if len(s)==2 and s[1]=='十': return CN[s[0]]*10
    if len(s)==3: return CN[s[0]]*10+CN[s[2]]
    return CN.get(s)
CITE=re.compile('('+'|'.join(LAWS)+r')第(\d+|[一二三四五六七八九十]+)條(?:之(\d+))?(?:第(\d+)項)?(?:第(\d+)(?:[、及]\d+)*款)?')
def cites(t):
    s=re.sub(r'\s+','',t)
    return [(m.group(1),str(cn(m.group(2)))+('-'+m.group(3) if m.group(3) else ''),m.group(4),m.group(5),m.start()) for m in CITE.finditer(s)]
rows=list(csv.DictReader(open(f'{D}/total.csv',encoding='utf-8-sig')))
res=[]
for x in dl:
    t,ocr=raw(x['id'])
    full=clean(t)
    flat=re.sub(r'\s+','',t)
    flat=re.sub(r'第\d+頁[，,]?共\d+頁','',flat)
    y=x['k'][0]; n=x['k'][1]
    if n=='更1': no=f'{y}年勞裁更(一)字第1號'; key=f'{y}-更1'
    else: no=f'{y}年勞裁字第{n}號'; key=f'{y}-{n:02d}'
    g=re.search(r'【裁決要旨】(.*?)【裁決(?:本文|主文)】',full,re.S)
    gist=g.group(1).strip() if g else ''
    gist=re.sub(r'\n(?!(?:[一二三四五六七八九十]+、|\d+、|[（(]))','',gist) if gist else ''
    m=re.search(r'\n主\s*文\n?(.*?)\n(?:事實及理由|事\s*實\s*及\s*理\s*由|理\s*由|事實|壹、)',full,re.S)
    main=m.group(1).strip() if m else ''
    main=re.sub(r'(^|\n)文\n','\\1',main)
    ds=re.findall(r'中華民國(1\d\d|\d\d)\d{0,2}年(\d{1,2})\d{0,0}月(\d{1,2})日',flat)
    date=''
    if not ds:
        ds=re.findall(r'於(?:民國)?(?:（[^）]*）)?(1\d\d|\d\d)年(\d{1,2})月(\d{1,2})日詢問程序終結',flat)
    if ds:
        a,b,c=(int(v) for v in ds[-1])
        # L5：OCR 日期驗證（報告3）——民國年須在案號年至案號年+2、月1-12、日1-31，
        # 不合者寧留空不產假日期（舊版產出 1921 年、45 月等錯誤日期）
        if y<=a<=y+2 and 1<=b<=12 and 1<=c<=31:
            date=f'{a+1911}-{b:02d}-{c:02d}'
            full=re.sub(r'中華民國\s*年\s*月\s*日',f'中華民國{a}年{b}月{c}日',full)
    res.append(dict(key=key,no=no,y=y,id=x['id'],ocr=ocr,gist=gist,main=main,date=date,full=full,cites=cites(t),mainc=cites(main)))
json.dump(res,open(f'{D}/parsed.json','w'),ensure_ascii=False)
print(len(res),'gist',sum(1 for r in res if r['gist']),'main',sum(1 for r in res if r['main']),'date',sum(1 for r in res if r['date']))
print('nomain',[r['key'] for r in res if not r['main']][:40])
print('nodate',[r['key'] for r in res if not r['date']])
print('nogist',[r['key'] for r in res if not r['gist']][:60])
