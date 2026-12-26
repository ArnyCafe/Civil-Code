#!/usr/bin/env python3
"""抓取近期法令新訊及法律新聞，產生共用 data/news.json（大/勞動共用，勞動呈現層篩選）。
來源：勞動部新聞公告、全國法規資料庫最新訊息、法務部新聞發布、法源法律新聞（勞動關鍵字）。
用法：python3 tools/fetch_news.py
抓取失敗的來源保留舊資料並在 sources 註記 error，不空白假裝最新。
精選判決 data/featured.json 人工加入，本工具不更動，但會同步進儀表板。
同步：寫完 news.json 後自動重跑 tools/build_dashboard.py 更新共用
 data/dashboard-index.json/.js（大/勞動共用）；全國法規資料庫新訊
 （與電子報同源）有新修正時，儀表板修法/命令清單一併重算，
 精選判決 featured.json 亦由同一索引帶入儀表板。
news.json 中 manual=true 的項目（如法源新聞全文、聯合新聞網連結）重抓時保留並置前，同標題自動抓取項目去重；不在自動抓取清單的 manual 來源（如 udn）整組保留。
"""
import json, re, subprocess, sys, urllib.request, urllib.parse
from datetime import datetime, timezone, timedelta
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'news.json'
UA = {'User-Agent': 'Mozilla/5.0 (SixLaws news fetcher)'}
LABOR_KW = ['勞動', '勞工', '工會', '就業', '職業', '勞資', '雇主', '工資', '工時', '休假', '育嬰', '產假', '退休', '派遣', '職災', '最低工資', '性別平等工作']

def fetch(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=25) as r:
        raw = r.read()
    for enc in ('utf-8', 'big5', 'cp950'):
        try: return raw.decode(enc)
        except UnicodeDecodeError: pass
    return raw.decode('utf-8', 'replace')

class Anchors(HTMLParser):
    def __init__(self):
        super().__init__(); self.items = []; self.cur = None; self.text_all = []
    def handle_starttag(self, tag, attrs):
        if tag == 'a':
            self.cur = {'href': dict(attrs).get('href', ''), 'text': ''}
    def handle_data(self, data):
        t = data.strip()
        if t: self.text_all.append(t)
        if self.cur is not None and t: self.cur['text'] += t
    def handle_endtag(self, tag):
        if tag == 'a' and self.cur is not None:
            if self.cur['text'] and self.cur['href']: self.items.append(self.cur)
            self.cur = None

def parse(url):
    p = Anchors(); p.feed(fetch(url)); return p

def clean(s): return re.sub(r'\s+', ' ', s or '').strip()
def roc_to_iso(y, m, d):
    y = int(y); y = y + 1911 if y < 1000 else y
    return f"{y:04d}-{int(m):02d}-{int(d):02d}"
def find_date(s):
    m = re.search(r'(20\d\d)[-/](\d{1,2})[-/](\d{1,2})', s)
    if m: return roc_to_iso(*m.groups())
    m = re.search(r'(1\d\d)[-/](\d{1,2})[-/](\d{1,2})', s)
    if m: return roc_to_iso(*m.groups())
    return ''

def mol():
    url = 'https://www.mol.gov.tw/1607/1632/1633/'
    p = parse(url); out = []; seen = set()
    texts = p.text_all
    for a in p.items:
        href = urllib.parse.urljoin(url, a['href']); title = clean(a['text'])
        if '/1607/1632/1633/' not in href or not href.endswith('/post') or len(title) < 8 or title in seen: continue
        if re.fullmatch(r'[\d\s/頁第下上一最末]+', title): continue
        seen.add(title)
        date = ''
        for i, t in enumerate(texts):
            if title[:20] in t:
                date = find_date(' '.join(texts[i:i+6])); break
        out.append({'title': title, 'date': date, 'url': href, 'summary': ''})
        if len(out) >= 15: break
    return out

def lawdb():
    url = 'https://law.moj.gov.tw/News/NewsList.aspx'
    p = parse(url); out = []; seen = set()
    for a in p.items:
        href = urllib.parse.urljoin(url, a['href']); title = clean(a['text'])
        if len(title) < 8 or title in seen or 'NewsList' in href: continue
        if not re.search(r'令|公告|修正|訂定|廢止|草案|公布', title): continue
        seen.add(title)
        date = ''
        for i, t in enumerate(p.text_all):
            if title[:16] in t:
                date = find_date(' '.join(p.text_all[max(0,i-4):i+2])); break
        out.append({'title': title, 'date': date, 'url': href, 'summary': ''})
        if len(out) >= 20: break
    return out

def moj():
    url = 'https://www.moj.gov.tw/2204/2795/2796/Lpsimplelist'
    p = parse(url); out = []; seen = set()
    for a in p.items:
        href = urllib.parse.urljoin(url, a['href']); title = re.sub(r'^\d+', '', clean(a['text']))
        if '/2795/2796/' not in href or not href.endswith('/post') or len(title) < 8 or title in seen: continue
        if re.fullmatch(r'[\d\s/頁第下上一最末]+', title): continue
        seen.add(title)
        date = ''
        for i, t in enumerate(p.text_all):
            if title[:20] in t:
                date = find_date(' '.join(p.text_all[i:i+6])); break
        out.append({'title': title, 'date': date, 'url': href, 'summary': ''})
        if len(out) >= 15: break
    return out

def lawbank():
    # 法源法律新聞清單（公開頁）；只取標題/日期/連結，不複製全文
    url = 'https://www.lawbank.com.tw/news/NewsList.aspx'
    p = parse(url); out = []; seen = set()
    for a in p.items:
        href = urllib.parse.urljoin(url, a['href']); title = clean(a['text'])
        if 'NewsContent' not in href or len(title) < 8 or title in seen: continue
        if not any(k in title for k in LABOR_KW): continue
        seen.add(title)
        date = find_date(title)
        title = re.sub(r'\(\d{4}-\d{2}-\d{2}\)\s*$', '', title)
        out.append({'title': title, 'date': date, 'url': href, 'summary': ''})
        if len(out) >= 15: break
    if not out: raise RuntimeError('法源清單頁未取得勞動相關標題（可能需授權或版面變更）')
    return out

SOURCES = [
    ('mol', '勞動部新聞公告', mol, True),
    ('lawdb', '全國法規資料庫法規新訊', lawdb, False),
    ('moj', '法務部最新消息', moj, False),
]

def main():
    old = {}
    if OUT.exists():
        try: old = {s['id']: s for s in json.loads(OUT.read_text(encoding='utf-8')).get('sources', [])}
        except Exception: pass
    now = datetime.now(timezone(timedelta(hours=8))).strftime('%Y-%m-%d %H:%M')
    sources = []
    for sid, name, fn, labor_all in SOURCES:
        try:
            items = fn()
            if not items: raise RuntimeError('未解析到任何標題')
            for it in items:
                it['labor'] = bool(labor_all or any(k in it['title'] for k in LABOR_KW))
            sources.append({'id': sid, 'name': name, 'fetchedAt': now, 'error': '', 'items': items})
            print(sid, len(items), 'latest', max((i['date'] for i in items), default=''))
        except Exception as e:
            prev = old.get(sid, {'items': [], 'fetchedAt': ''})
            sources.append({'id': sid, 'name': name, 'fetchedAt': prev.get('fetchedAt', ''), 'error': str(e)[:200], 'items': prev.get('items', [])})
            print(sid, 'ERROR', e, 'kept', len(prev.get('items', [])), file=sys.stderr)
    manual = {}
    for sid, prev in old.items():
        manual[sid] = [i for i in prev.get('items', []) if i.get('manual')]
    manual_titles = {i['title'] for v in manual.values() for i in v}
    for src in sources:
        src['items'] = manual.get(src['id'], []) + [i for i in src['items'] if i['title'] not in manual_titles and not i.get('manual')]
    known = {src['id'] for src in sources}
    for sid, prev in old.items():
        if sid not in known and manual.get(sid):
            sources.append({'id': sid, 'name': prev.get('name', sid), 'fetchedAt': prev.get('fetchedAt', ''),
                            'error': prev.get('error', ''), 'items': manual[sid]})
    data = {'updatedAt': now, 'sources': sources,
            'featuredNote': '精選判決人工加入 data/featured.json（title/caseNo/gist/url），目前留空。'}
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding='utf-8')
    print('wrote', OUT)
    # 每日新聞同步儀表板共用索引（修法/命令/釋令/精選判決同一份）
    bd = ROOT / 'tools' / 'build_dashboard.py'
    if bd.exists():
        r = subprocess.run([sys.executable, str(bd)], capture_output=True, text=True)
        print('dashboard-index sync:', (r.stdout or r.stderr).strip()[:300])

if __name__ == '__main__':
    main()
