#!/usr/bin/env python3
"""Look up Korean size rules for one street asset, without opening the rule files.

  rule.py 육교              sizes, limits, ready-made sets, neighbours and where each rule comes from
  rule.py 육교 R1 R12       only the wording of these rules
  rule.py 육교 --law        the same as the first with the wording of every rule
  rule.py 회전교차로         several matches: their main sizes side by side
  rule.py 다리 --all        every match in full
  rule.py --todo [P1] [water]   what the editor lacks, names only (P0 = common and clear rules)
  rule.py --list [water]    every facility with its id and code
  rule.py --official        the 46 kinds of facility the law names, and how far each is covered
  rule.py --zoning [일반상업지역]   does a drawing need 용도지역, 지목 or 지구단위계획 first?

Groups: roads, walk, rail_vehicles, water, buildings. Files: references/rules/<group>/<id>.json
"""
import csv, datetime, glob, json, os, re, sys, unicodedata
HERE = os.path.dirname(os.path.abspath(__file__))
REFS = os.path.join(HERE, '..', 'references')
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
GROUPS = {'roads': '길', 'walk': '보행', 'rail_vehicles': '철도·탈것', 'water': '하천·배', 'buildings': '공공건물·공원·운동'}
WORDS = {'roads': '도로시설 찻길 차도시설', 'walk': '보행시설 보행자시설 인도시설', 'rail_vehicles': '운송수단 교통수단 이동수단 탈것 대중교통 차량 철도시설',
         'water': '수변 수변시설 하천시설 강시설 물가시설', 'buildings': '공공건축물 공공건물 공공시설 공원시설 체육시설 운동시설'}
BASIS = {'law': '법', 'guideline': '지침', 'reference': '실제 사례', 'design': '제안'}
FORCE = {'must': '', 'exception': ' [예외]', 'recommended': ' [권장]'}
nfc = lambda s: unicodedata.normalize('NFC', s)
squash = lambda s: re.sub(r'[\s·ㆍ・]', '', nfc(str(s))).lower()
read = lambda *p: json.load(open(os.path.join(REFS, *p), encoding='utf-8'))

def load():
    out = []
    for g in GROUPS:
        for p in sorted(glob.glob(os.path.join(REFS, 'rules', g, '*.json'))):
            out.append({**json.load(open(p, encoding='utf-8')), 'group': g})
    return sorted(out, key=lambda f: f['order'])

def project():
    """Everything the editor draws today, read from its source so that this never goes stale."""
    have, types, sized = set(), set(), set()
    path = os.path.join(REPO, 'data', 'taxonomy.csv')
    if os.path.isfile(path):
        with open(path, encoding='utf-8-sig', newline='') as f: have |= {row['code'] for row in csv.DictReader(f)}
    for p in glob.glob(os.path.join(REPO, 'app', '*.js')):
        if os.path.getsize(p) > 300000: continue
        text = open(p, encoding='utf-8').read()
        have |= set(re.findall(r"""code\s*=\s*['"]([a-z_]+(?:\.[a-z0-9_]+)+)['"]""", text))
        if os.path.basename(p) == 'lots.js': types = set(re.findall(r'^\s*(\w+):kind\(', text, re.M))
        if os.path.basename(p) == 'sizes.js': sized = set(re.findall(r"""^\s*['"]([a-z_]+(?:\.[a-z0-9_]+)+)['"]\s*:""", text, re.M))
    return have, types, sized

def state(f, now):
    was = {'yes': '있음', 'partial': '일부 있음', 'draft': '초안만 있음'}.get(f['inCatalog'])
    if was: return '크기 조절됨' if was != '있음' and f.get('catalogCode') in now[2] else was
    return '추가됨' if f.get('proposedCode') in now[0] or f['id'] in now[1] else '없음'

def size(v, unit):
    if v is None: return ''
    if unit == 'mm': return '%g m' % (v / 1000) if abs(v) >= 1000 else '%g mm' % v
    if unit == 'ratio': return '1/%g' % v
    return '%g%s' % (v, {'deg': '°', 'count': '', 'm2': ' m²'}.get(unit, unit or ''))

def span(p):
    lo, hi, u = size(p.get('min'), p.get('unit')), size(p.get('max'), p.get('unit')), p.get('unit')
    if u == 'ratio': return (' ~ '.join(x for x in (lo, hi) if x) or '정한 값 없음') + (' (1/n, n이 클수록 완만)' if lo or hi else '')
    return lo + ' ~ ' + hi if lo and hi else lo + ' 이상' if lo else hi + ' 이하' if hi else '정한 값 없음'

def dated(name, rule, sources):
    d = rule.get('effective') or sources.get(nfc(rule['file']), {}).get('effective') or ''
    return (d or '날짜 미상') + (', 아직 시행 전인 글' if d > datetime.date.today().isoformat() else '')

def wording(f, rules, sources):
    for r in rules:
        print('%s%s %s %s (%s)\n   "%s"' % (r['ref'], FORCE.get(r['force'], ''), r['law'], r['article'], dated(f['id'], r, sources), ' '.join(r['quote'].split())))

def show(f, now, law, only=(), items=()):
    sources = read('sources.json')
    if only: return wording(f, [r for r in f.get('rules', []) if r['ref'] in only], sources)
    print('\n# %s  id %s  %s  %s' % (f['nameKo'], f['id'], f['priority'], state(f, now)))
    print(f['descriptionKo'])
    print('코드 %s | %s | 부품 %s' % (f.get('catalogCode') or f.get('proposedCode'), f['level'], ', '.join(f.get('parts', []))))
    print('\n크기 (key · 한계 · 기본값 · 근거)')
    for p in f.get('params', []):
        print('- %s %s: %s, 기본 %s%s <%s>%s' % (p['labelKo'], p['key'], span(p), size(p.get('default'), p.get('unit')) or '없음',
            ', 간격 ' + size(p['step'], p['unit']) if p.get('step') else '',
            ' '.join([BASIS[p['basis']], *(p.get('refs') or [])]), ' ' + p['note'] if p.get('note') else ''))
    for c in f.get('choices', []): print('- %s %s: %s' % (c['labelKo'], c['key'], ' / '.join(map(str, c['options']))))
    if f.get('variants'): print('\n종류')
    for v in f.get('variants', []): print('* %s %s %s' % (v['nameKo'], json.dumps(v['params'], ensure_ascii=False), v.get('whyKo', '')))
    if f.get('relations'): print('\n옆에 오는 것')
    for r in f.get('relations', []): print('> %s: %s %s' % (r['with'], r['ruleKo'], ' '.join(r.get('refs') or [])))
    print('\n근거' + ('' if law else ' (문구는 번호를 붙여: rule.py %s R1)' % f['id']))
    if law: wording(f, f.get('rules', []), sources)
    else:
        by, used = {}, {x for p in f.get('params', []) for x in p.get('refs') or []}
        for r in f.get('rules', []):
            row = by.setdefault((r['law'], dated(f['id'], r, sources)), [])
            if len(f['rules']) < 25 or r['ref'] in used or r['force'] != 'recommended': row.append(r['ref'] + FORCE.get(r['force'], '') + ' ' + r['article'])
        for (name, day), rows in by.items(): print('- %s (%s)%s' % (name, day, ': ' + ', '.join(rows) if rows else ''))
        if len(f.get('rules', [])) >= 25: print('- 크기와 의무 규칙의 조항만 적었다. 나머지까지 보려면 --law')
    if (f.get('zoning') or {}).get('noteKo'): print('용도지역: ' + f['zoning']['noteKo'])
    for u in f.get('unknownsKo', []): print('모르는 것: ' + u)
    kin = [g for g in items if g is not f and (g['id'].startswith(f['id'] + '_') or squash(f['nameKo']) in squash(g['nameKo']))]
    if kin: print('따로 있는 표: ' + ', '.join('%s(%s)' % (g['nameKo'], g['id']) for g in kin))
    if state(f, now) != '있음': print('넣는 방법: ' + route(f))

def route(f):
    code = f.get('proposedCode') or f.get('catalogCode') or ''
    if f['group'] == 'buildings' and f['level'] == 'building' and code.startswith('building.') and code.count('.') == 1:
        return 'references/add-asset.md 의 건물 종류 (종류 키는 %s)' % f['id']
    if code.startswith('road.intersection.roundabout'): return 'references/add-asset.md 의 Route E (회전교차로)'
    if f['level'] in ('above', 'below', 'water') or code.startswith('water.'): return 'references/over-under.md 를 먼저 보고, 길이나 땅에 걸치지 않는 물건이면 references/add-asset.md'
    if code.split('.')[0] in ('road', 'rail', 'plaza'): return '길처럼 땅에 깔리는 것은 기존 도로 코드에 종류를 더한다. 그 밖의 물건은 references/add-asset.md'
    return 'references/add-asset.md'

def line(f, now): return '%s %-6s %s · %s · %s' % (f['priority'], state(f, now), f['nameKo'], f['id'], f.get('proposedCode') or f.get('catalogCode') or '')

def compare(rows, now):
    """Several matches side by side: the three main sizes of each, and where the numbers come from."""
    sources, used = read('sources.json'), {}
    for f in rows:
        print(line(f, now))
        part = f.get('params', [])[:3]
        if len(rows) <= 12 and part:
            print('   ' + ' · '.join('%s %s, 기본 %s <%s>' % (p['labelKo'], span(p), size(p.get('default'), p.get('unit')) or '없음', ' '.join([BASIS[p['basis']], *(p.get('refs') or [])])) for p in part))
            for r in f.get('rules', []):
                if any(r['ref'] in (p.get('refs') or []) for p in part): used.setdefault('%s (%s)' % (r['law'], dated(f['id'], r, sources)), {})[r['article']] = 1
    for name, articles in used.items(): print('근거 %s: %s' % (name, ', '.join(articles)))
    print('전부 보려면 id로 다시 부른다. 예: rule.py %s' % rows[0]['id'])

def names(rows, now):
    for g, ko in GROUPS.items():
        part = [f['nameKo'] + ('*' if state(f, now) in ('일부 있음', '초안만 있음') else '') for f in rows if f['group'] == g]
        if part: print('%s %d (%s): %s' % (ko, len(part), g, ' · '.join(part)))
    print('* 편집기에 있지만 크기나 종류가 모자란 것')

def official(items, now):
    d, by = read('official.json'), {f['id']: f for f in items}
    print(d['source'] + '\n' + d['noteKo'])
    for k in d['kinds']:
        have = [c for c in sorted(now[0]) if any(c.startswith(x) for x in k['now'])]
        print('- %s / %s: 편집기 %s | 규칙표 %s' % (k['group'], k['name'], '%d종' % len(have) if have else '없음',
            (', '.join(by[i]['nameKo'] for i in k['rules'][:6]) + (' 외 %d' % (len(k['rules']) - 6) if len(k['rules']) > 6 else '')) if k['rules'] else '없음' + (' (' + k['noteKo'] + ')' if k.get('noteKo') else '')))

def zoning(zone):
    z = read('zoning.json')
    if zone:
        for row in z['zoneTable']:
            if squash(zone) in squash(row['zone']): print(json.dumps(row, ensure_ascii=False, indent=1))
        return
    print(z['answerKo'] + '\n\n나중에 넣는다면: ' + z['laterOptionKo'] + '\n\n지목: ' + z['jimokKo'] + '\n\n지구단위계획: ' + z['districtPlanKo'])
    print('\n근거 문구와 21개 용도지역 표: references/zoning.json (한 지역만 보려면 --zoning 일반상업지역)')

def find(items, words):
    q = squash(''.join(words))
    def of(f):
        names = [n for n in [f['nameKo'], f['id'], f.get('proposedCode'), f.get('catalogCode'), *f.get('aliases', [])] if n]
        return [squash(x) for n in names for x in [n, re.sub(r'\(.*?\)', '', n), *re.findall(r'\((.*?)\)', n)] if x]
    return [f for f in items if q in of(f)] or [f for f in items if any(q in n for n in of(f))] or [f for f in items if any(len(n) > 1 and n in q for n in of(f))]

def main(args):
    flags, words = {a for a in args if a.startswith('--')}, [a for a in args if not a.startswith('--')]
    only = [w.upper() for w in words if re.fullmatch(r'[Rr]\d+', w)]; words = [w for w in words if w.upper() not in only]
    known = {'--law', '--all', '--todo', '--list', '--official', '--zoning'}
    if flags - known or not args or not (words or flags - {'--law', '--all'}): return print(__doc__)
    if '--zoning' in flags: return zoning(''.join(words))
    items, now = load(), project()
    if '--official' in flags: return official(items, now)
    if flags & {'--todo', '--list'}:
        level = next((w for w in words if w in ('P0', 'P1', 'P2')), 'P0' if '--todo' in flags else None)
        group = next((w for w in words if w in GROUPS), None)
        rows = [f for f in items if (not level or f['priority'] == level) and (not group or f['group'] == group)]
        if '--list' in flags: return print('\n'.join(line(f, now) for f in rows))
        return names([f for f in rows if state(f, now) not in ('있음', '추가됨', '크기 조절됨')], now)
    group = next((g for g, w in WORDS.items() if squash(''.join(words)) in w.split()), None)
    hits = [f for f in items if f['group'] == group] if group else find(items, words)
    if not hits: return print('표에 없습니다: %s. --list 로 전체를 보거나 law.py find 로 법령을 찾으세요.' % ' '.join(words))
    if len(hits) > 1 and '--all' not in flags:
        return compare(hits, now)
    for f in hits: show(f, now, '--law' in flags, only, items)

if __name__ == '__main__': main(sys.argv[1:])
