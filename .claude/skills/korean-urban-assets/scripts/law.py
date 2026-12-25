#!/usr/bin/env python3
"""Read Korean rules as they stand today, and check that the stored ones still hold. Needs a network connection.

  law.py check footbridge      compare the stored quotes of these facilities with today's text
  law.py check                 the same for every facility (about ten seconds)
  law.py find 횡단보도          laws, decrees and ordinances with this word in their name
  law.py show 도로의구조ㆍ시설기준에관한규칙 제18조   print one article
  law.py show 교통약자의이동편의증진법시행규칙 "별표 1" 육교
                               the paragraphs of an appendix (a PDF) with this word; without a word, its headings
  law.py quote 도로의구조ㆍ시설기준에관한규칙 제18조 "시설한계 높이는 4.5미터 이상"
                               one rule ready to paste into a facility file, only if those words stand there today
  law.py editions              is there a newer edition of a stored guideline? (about half a minute)
  law.py guide "보도 설치 및 관리 지침" [낱말]
                               date, issue and attachments of a ministry guideline as it stands today

Laws come from the public copy of 국가법령정보센터 (github.com/legalize-kr), guidelines from www.law.go.kr and
www.molit.go.kr. Only names of laws and guidelines are sent.
A changed rule should be confirmed on law.go.kr before a limit is edited.
"""
import datetime, glob, html, http.cookiejar, json, os, re, shutil, subprocess, sys, tempfile, unicodedata, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__))
REFS = os.path.join(HERE, '..', 'references')
RAW = {'law': 'https://raw.githubusercontent.com/legalize-kr/legalize-kr/main/kr/',
       'admrule': 'https://raw.githubusercontent.com/legalize-kr/admrule-kr/main/'}
TREE = 'https://api.github.com/repos/legalize-kr/legalize-kr/git/trees/main:kr?recursive=1'
CACHE = os.path.join(tempfile.gettempdir(), 'atlas-law-cache')
nfc = lambda s: unicodedata.normalize('NFC', s)

def get(url, name=None):
    """One download per file and day."""
    import time
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, re.sub(r'\W+', '_', name or url)[-80:])
    if os.path.isfile(path) and time.time() - os.path.getmtime(path) < 86400: return open(path, encoding='utf-8').read()
    with urllib.request.urlopen(url, timeout=25) as r: text = r.read().decode('utf-8', 'replace')
    with open(path, 'w', encoding='utf-8') as f: f.write(text)
    return text

def norm(s):
    s = nfc(s).replace('\\', '')
    return re.sub(r'[\s·ㆍ・ᆞ"“”‘’\'「」『』<>〈〉()\[\]|│┃─━=]+', '', s)

def field(text, key):
    m = re.search(r'^%s:\s*[\'"]?([^\'"\n]+)' % key, text, re.M)
    return m.group(1).strip() if m else ''

def when(text):
    """The public copy holds the newest edition of a law, sometimes months before it is in force."""
    day = field(text, '시행일자')
    return day + (' (아직 시행 전인 새 판. 지금 문구는 law.go.kr에서 확인)' if day > datetime.date.today().isoformat() else '')

def paths():
    return [x['path'] for x in json.loads(get(TREE, 'tree'))['tree'] if x['type'] == 'blob']

def match(name):
    """Files of a law, named the way people write it (도로교통법 시행규칙) or the way find prints it."""
    flat = lambda t: norm(re.sub(r'\.md$', '', t)).replace('/', '')
    folder, key = lambda p: norm(p.split('/')[0]), flat(name)
    return [p for p in paths() if key in (folder(p), flat(p))] or [p for p in paths() if key in folder(p)]

def annex(link):
    """Lines of a PDF appendix, or None without the program pdftotext."""
    if not shutil.which('pdftotext'): return None
    with urllib.request.urlopen(urllib.request.Request(link, headers={'User-Agent': 'Mozilla/5.0'}), timeout=40) as r: data = r.read()
    text = subprocess.run(['pdftotext', '-layout', '-', '-'], input=data, stdout=subprocess.PIPE).stdout.decode('utf-8', 'replace')
    return [l.rstrip() for l in text.replace('\f', '\n').split('\n') if l.strip() and not re.search(r'\.hwpx?$|\d+쪽 중 \d+쪽', l)]

MARK = re.compile(r'\s*(\d{1,2}\. |[가-하]\. |\d{1,2}\) |[가-하]\) |\(\d{1,2}\) |[①-⑳] ?)')
STYLE = [r'\d+\. ', r'[가-하]\. ', r'\d+\) ', r'[가-하]\) ', r'\(\d+\) ', r'[①-⑳]']
def tree(lines):
    """[depth, text, its lines] of every numbered paragraph: 1. 가. 1) 가) (1) ①"""
    out = []
    for l in lines:
        m = MARK.match(l)
        # "...하여야 한" and "다. 이 경우" on the next line is one sentence, not a paragraph 다.
        if m and m.group(1) == '다. ' and out and re.search(r'[가-힣]$', out[-1][1]): m = None
        if m: out.append([next(i for i, k in enumerate(STYLE) if re.match(k, m.group(1))), l.strip(), [l]])
        elif out: out[-1][1] += ' ' + l.strip(); out[-1][2].append(l)
        else: out.append([-1, l.strip(), [l]])
    return out

def show_annex(name, article, word=None):
    no, sub = re.match(r'별표\s*(\d*)(?:의\s*(\d+))?', article).groups()
    for p in match(name)[:6]:
        head = get(RAW['law'] + urllib.parse.quote(p), p).split('\n---', 1)[0]
        items = re.findall(r"별표번호: '(\d+)'\s+별표가지번호: '(\d+)'\s+별표구분: 별표\s+제목: (.+)\s+파일링크: \S+\s+PDF링크: (\S+)", head)
        mine = [i for i in items if int(i[0]) == int(no or 0) and int(i[1]) == int(sub or 0)] or (items if len(items) == 1 and not no else [])
        if not mine:
            print('## %s 에는 %s 가 없습니다. 있는 것: %s' % (p, article, ', '.join('별표 %d%s %s' % (int(a), '의%d' % int(b) if int(b) else '', t) for a, b, t, _ in items) or '없음'))
            continue
        title, link = mine[0][2:]
        print('## %s %s %s  시행 %s\n%s' % (p, article, title, when(head), link))
        lines = annex(link)
        if lines is None: return print('글자로 바꾸는 프로그램(pdftotext)이 없습니다. 위 주소를 직접 여세요.')
        rows = tree(lines)
        hits = [i for i, r in enumerate(rows) if (word in r[1] if word else 0 <= r[0] < 2)]
        if word and not any(word in l for l in lines): return print('그 낱말이 없습니다.')
        # A table has few numbered paragraphs. Its lines only make sense side by side.
        if len(hits) < 3 and not word or any(re.search(r'\S {4,}\S', l) for i in hits for l in rows[i][2]):
            near = {j for i, l in enumerate(lines) if not word or word in l for j in range(i - 8, i + 9)}
            return print('\n'.join([l[:200] for i, l in enumerate(lines) if i in near][:120]))
        keep = set(hits)
        for i in hits if word else ():
            depth = rows[i][0]
            for j in range(i - 1, -1, -1):                       # the headings above it
                if 0 <= rows[j][0] < depth: keep.add(j); depth = rows[j][0]
            for j in range(i + 1, len(rows)):                    # and everything below it
                if rows[j][0] <= rows[i][0]: break
                keep.add(j)
        for i in sorted(keep): print('  ' * max(rows[i][0], 0) + rows[i][1][:600 if word else 90])
        return

def show(name, article, word=None):
    hits = match(name)
    if not hits: return print('그런 이름의 법령이 없습니다. law.py find 로 찾아보세요.')
    if article.startswith('별표'): return show_annex(name, article, word)
    for p in hits[:6]:
        text = get(RAW['law'] + urllib.parse.quote(p), p)
        body = re.split(r'^#{2,6} (?=제\d+조)', text, flags=re.M)
        part = [b for b in body if re.match(re.escape(article) + r'(?!의?\d)', b)]
        for b in part[:1]:
            print('## %s  시행 %s\n%s' % (p, when(text), re.split(r'^#{1,6} ', b, flags=re.M)[0].strip()))
    if len(hits) > 6: print('비슷한 이름이 더 있습니다:', ', '.join(hits[6:12]))

def quote(name, article, words):
    found, head = match(name)[:6], re.match(r'제\d+조(의\d+)?', article)
    if not found or not head: return print('법령 이름이나 조 번호가 맞지 않습니다. law.py find 와 show 로 확인하세요.')
    for p in found:
        text = get(RAW['law'] + urllib.parse.quote(p), p)
        part = [b for b in re.split(r'^#{2,6} (?=제\d+조)', text, flags=re.M) if re.match(re.escape(head.group()) + r'(?!의?\d)', b)]
        if not any(norm(words) in norm(b) for b in part): continue
        path = os.path.join(REFS, 'sources.json')
        sources = json.load(open(path, encoding='utf-8'))
        file = next((k for k, s in sources.items() if s.get('path') == p), None)
        if not file:
            title = field(text, '제목') or p[:-3]
            file, url = p, 'https://www.law.go.kr/법령/' + re.sub(r'\s', '', title)
            sources[file] = {'kind': 'law', 'path': p, 'title': title, 'effective': field(text, '시행일자'), 'page': url, 'url': url}
            with open(path, 'w', encoding='utf-8') as f: json.dump(sources, f, ensure_ascii=False, indent=1)
        return print(json.dumps({'ref': 'R1', 'law': sources[file]['title'], 'article': article, 'force': 'must', 'quote': words, 'file': file, 'meaningKo': ''}, ensure_ascii=False))
    print('그 조에 이 문구가 없습니다. law.py show 로 지금 문구를 보고 그대로 옮기세요.')
    return 1

def stored(only):
    """(who uses it, rule) for every stored quote."""
    for p in sorted(glob.glob(os.path.join(REFS, 'rules', '*', '*.json'))):
        f = json.load(open(p, encoding='utf-8'))
        if only and f['id'] not in only: continue
        for r in f.get('rules', []): yield f['nameKo'], r
    if not only:
        for r in json.load(open(os.path.join(REFS, 'zoning.json'), encoding='utf-8')).get('refs') or []: yield '용도지역 설명', r

def check(only):
    sources = json.load(open(os.path.join(REFS, 'sources.json'), encoding='utf-8'))
    broken = 0
    for p in sorted(glob.glob(os.path.join(REFS, 'rules', '*', '*.json'))):
        f = json.load(open(p, encoding='utf-8'))
        if only and f['id'] not in only: continue
        refs = {r['ref'] for r in f.get('rules', [])}
        lost = [x for k in ('params', 'choices', 'relations') for e in f.get(k, []) for x in e.get('refs') or [] if x not in refs]
        lost += [e['key'] for e in f.get('params', []) if e.get('basis') in ('law', 'guideline') and not e.get('refs')]
        lost += [r['ref'] for r in f.get('rules', []) if nfc(r['file']) not in sources]
        if lost: broken += 1; print('근거가 이어지지 않습니다: %s %s' % (f['id'], ', '.join(lost)))
    todo = {}
    for who, r in stored(only): todo.setdefault(nfc(r['file']), []).append((who, r))
    if not todo: return print('그런 id의 시설이 없습니다. rule.py --list 로 id를 확인하세요.')
    def one(name):
        s = sources.get(name) or {}
        if s.get('kind') not in ('law', 'admrule', 'annex'): return name, None, None
        try: return name, s, get(RAW['admrule' if s['kind'] == 'admrule' else 'law'] + urllib.parse.quote(s['path']), s['path'])
        except Exception as e: return name, s, e
    changed = same = manual = failed = 0
    early = []
    with ThreadPoolExecutor(6) as ex:
        for name, s, text in ex.map(one, todo):
            rows = todo[name]
            if s is None: manual += len(rows); continue
            if isinstance(text, Exception): failed += len(rows); print('읽지 못함: %s (%s)' % (name, text)); continue
            if s['kind'] == 'annex':
                if 'flSeq=%s' % s['flSeq'] in text: same += len(rows)
                else:
                    changed += len(rows)
                    print('별표가 바뀌었거나 다시 올라왔습니다: %s\n   %s, 관련 시설: %s' % (s['title'], s.get('page', ''), ', '.join(sorted({who for who, _ in rows}))))
                continue
            if len(when(text)) > 10: early.append('%s(%s)' % (s['title'], field(text, '시행일자')))
            body = norm(text)
            for who, r in rows:
                if norm(r['quote']) in body: same += 1
                else: changed += 1; print('문구가 바뀌었습니다: %s / %s %s\n   저장된 문구: %s\n   %s' % (who, r['law'], r['article'], ' '.join(r['quote'].split()), s.get('page', '')))
    print('그대로 %d, 바뀜 %d, 읽지 못함 %d, 지침과 웹 자료 %d (새 판이 있는지는 law.py editions)' % (same, changed, failed, manual))
    if early: print('아직 시행 전인 새 판과 대조한 법:', ', '.join(sorted(early)))
    return 1 if changed or failed or broken else 0

LAW = 'https://www.law.go.kr/'
LIST = 'https://www.molit.go.kr/USR/policyData/m_34681/lst.jsp?'

def visitor():
    """Both sites answer only a visitor who keeps their cookie."""
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    op.addheaders = [('User-Agent', 'Mozilla/5.0')]
    return lambda url, back=LAW: op.open(urllib.request.Request(url, headers={'Referer': back}), timeout=40).read().decode('utf-8', 'replace')

def plain(page):
    page = re.sub(r'(?is)<(script|style|select).*?</\1>', '', page)
    return re.sub(r'[ \t\r\xa0]+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', re.sub(r'(?i)</(p|div|li|tr|h\d)>|<br\s*/?>', '\n', page))))

def ministry(name):
    """(date, issue, page) of a guideline on the law site, or None if it is not listed there under this name."""
    read = visitor()
    page = read(LAW + urllib.parse.quote('행정규칙/' + re.sub(r'\s', '', name)))
    seq, rid = (re.search(k + r'["\s:=]+"?(\d+)', page) for k in ('admRulSeq', 'admRulId'))
    if not seq: return None
    page = read(LAW + 'LSW/admRulLsInfoR.do?admRulSeq=%s&admRulId=%s&joTpYn=Y&languageType=KO&chrClsCd=010202' % (seq.group(1), rid.group(1) if rid else ''),
                LAW + 'LSW/admRulLsInfoP.do?admRulSeq=' + seq.group(1))
    m = re.search(r'\[\s*시행\s*(\d+)\.\s*(\d+)\.\s*(\d+)[^\]]*\]\s*\[([^\]]*)\]', plain(page))
    return ('%s-%02d-%02d' % (m.group(1), int(m.group(2)), int(m.group(3))), m.group(4).strip(), page) if m else None

def guide(name, word=None):
    now = ministry(name)
    if not now: return print('국가법령정보센터의 행정규칙에 그런 이름이 없습니다. 국토교통부 자료일 수 있습니다: law.py editions 낱말')
    date, issue, page = now
    print('%s  시행 %s  (%s)' % (name, date, issue))
    for seq, title in re.findall(r'flDownload\.do\?flSeq=(\d+)&amp;flNm=([^&"]*)[^>]*>\s*<img alt="PDF', page):
        print('  %s  %sLSW/flDownload.do?flSeq=%s' % (urllib.parse.unquote_plus(title), LAW, seq))
    if word:
        for line in plain(page).split('\n'):
            if word in line: print('  >', line.strip()[:300])

def editions(word=''):
    """Stored guidelines against the edition of today."""
    sources = json.load(open(os.path.join(REFS, 'sources.json'), encoding='utf-8'))
    listed, posts, users = {}, {}, {}
    for who, r in stored(set()): users.setdefault(nfc(r['file']), set()).add(who)
    for file, s in sources.items():
        url = nfc(urllib.parse.unquote(s.get('url', '')))
        if word not in s['title'] + url: continue
        if url.startswith(LAW + '행정규칙/'): listed.setdefault(url.split('/')[4], []).append(file)
        elif s['kind'] == 'guide': posts.setdefault(s['title'], []).append(file)
    def one(name):
        try: return name, ministry(name)
        except Exception as e: return name, e
    new = 0
    with ThreadPoolExecutor(5) as ex:
        for name, now in ex.map(one, listed):
            ours = {sources[f].get('effective') for f in listed[name]}
            if isinstance(now, Exception) or not now: print('읽지 못함: %s (%s)' % (name, now or '그 이름이 없음')); continue
            if all(str(d) >= now[0] for d in ours): continue
            new += 1
            print('새 판: %s  저장 %s, 지금 %s\n   관련 시설: %s' % (name, ', '.join(sorted(map(str, ours))), now[0], ', '.join(sorted({u for f in listed[name] for u in users.get(f, ())}))))
    print('국가법령정보센터의 지침과 고시 %d개 가운데 새 판 %d개' % (len(listed), new))
    known, read = set(re.findall(r'm_34681/dtl\.jsp\?id=(\d+)', json.dumps(sources))), visitor()
    for title in sorted(posts) or ([word] if word else []):
        date = min([sources[f].get('effective', '') for f in posts.get(title, ())] or [''])
        page = read(LIST + urllib.parse.urlencode({'search': word or title.split()[0], 'srch_usr_titl': 'Y', 'psize': 30 if date else 8}))
        for row in re.findall(r'(?s)<tr[^>]*>(.*?)</tr>', page)[:30 if date else 9]:
            post, text = re.search(r'dtl\.jsp\?[^"\']*id=(\d+)', row), ' '.join(plain(row).split())
            day = re.search(r'\d{4}-\d\d-\d\d$', text)
            if post and day and day.group() > date and post.group(1) not in known:
                known.add(post.group(1))
                print('국토교통부 정책자료에 새 글: %s\n   https://www.molit.go.kr/USR/policyData/m_34681/dtl.jsp?id=%s' % (re.sub(r'^\d+ ', '', text), post.group(1)))
    return 1 if new else 0

def main(a):
    if len(a) >= 3 and a[0] == 'show': return show(*a[1:4])
    if len(a) == 4 and a[0] == 'quote': return quote(*a[1:])
    if len(a) >= 2 and a[0] == 'find': return print('\n'.join(p for p in paths() if norm(a[1]) in norm(p)) or '없음')
    if a and a[0] == 'check': return check(set(a[1:]))
    if len(a) >= 2 and a[0] == 'guide': return guide(*a[1:3])
    if a and a[0] == 'editions': return editions(*a[1:2])
    print(__doc__)

if __name__ == '__main__': sys.exit(main(sys.argv[1:]))
