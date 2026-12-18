"""
입시기관 실채점 배치표(국수탐 표점합) ↔ 앱 모집단위 대조.
표점합 합격선을 실채점 ★표점합 누백표로 누백으로 바꿔, 앱(분석기) 지원선 누백·과거 입결과 비교.

  python scripts/rebase/agency.py [real|analyzer]
"""
import json, os, re, sys
import numpy as np
ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
P = lambda *a: os.path.join(ROOT, *a)
kind = sys.argv[1] if len(sys.argv) > 1 else 'real'
U = json.load(open(P('src/data/units.json'), encoding='utf-8'))
cum = json.load(open(P('src/data/real/cumul.json' if kind == 'real' else 'src/data/cumul.json'), encoding='utf-8'))
ana = json.load(open(P('src/data/analyzer.json'), encoding='utf-8'))
AG = json.load(open(P('scripts/rebase/agency-2027.json'), encoding='utf-8'))
pcts = cum['pcts']
FULL = {'서울대': '서울대학교', '연세대': '연세대학교', '고려대': '고려대학교', '가톨릭대': '가톨릭대학교', '울산대': '울산대학교', '성균관대': '성균관대학교',
        '경희대': '경희대학교', '한양대': '한양대학교', '중앙대': '중앙대학교', '이화여대': '이화여자대학교', '동국대': '동국대학교', '서강대': '서강대학교',
        '한국외대': '한국외국어대학교', '아주대': '아주대학교', '인하대': '인하대학교', '경북대': '경북대학교', '충남대': '충남대학교', '경상국립대': '경상국립대학교',
        '부산대': '부산대학교', '전북대': '전북대학교', '충북대': '충북대학교', '전남대': '전남대학교', '제주대': '제주대학교'}
SYN = {'의학과': '의예', '의과대학': '의과대학', '의학부': '의학부', '의예': '의예', '경영대학': '경영', '경영': '경영', '약학': '약학'}


def nb_of(table, x):
    """점수 x의 상위 % (선형 보간)"""
    prev = None
    for p, v in zip(pcts, table):
        if v is None:
            continue
        if x >= v:
            if prev is None:
                return p
            pp, pv = prev
            return pp + (pv - x) / (pv - v) * (p - pp) if pv != v else p
        prev = (p, v)
    return None


def blend(name, x):
    t = cum['tables'][name]
    a, b = nb_of(t['i'], x), nb_of(t['m'], x)
    pi, pm = ana['pop']['i'], ana['pop']['m']
    return (a * pi + b * pm) / (pi + pm)


def find(univ, unit, side):
    full = FULL.get(univ)
    key = re.sub(r'(학과|학부|계열|공학과)$', '', unit)
    key = SYN.get(unit, key)
    if univ == '고려대' and unit in ('의예', '의과대학'):
        key = '의과대학'
    if univ in ('중앙대',) and unit in ('의예', '의학부'):
        key = '의학부'
    if univ == '이화여대' and unit.startswith('의예'):
        key = '의예과/인문' if '인문' in unit else '의예과/자연'
    if univ == '이화여대' and '계열' in unit:
        return None
    cands = [u for u in U if u[0] == full and key in u[1] and '[' not in u[1] and isinstance(u[6], (int, float))]
    if key == '의예':
        cands = [u for u in cands if u[1].startswith('의예') or u[1].startswith('의학')] or cands
    if key == '약학':
        cands = [u for u in cands if u[1].startswith('약')] or cands
    return cands[0] if cands else None


rows = []
for r in AG['rows']:
    u = find(r['univ'], r['unit'], r['side'])
    if not u:
        continue
    nb = blend('★표점합', r['sum'])
    rows.append((r, u, nb))
print(f'[{kind}] 대조 {len(rows)}/{len(AG["rows"])}건 — 기관 표점합을 ★표점합 누백으로: 앱 예상누백과 비교')
lr_mid, lr_past = [], []
for r, u, nb in rows:
    mid, past = u[6], u[9][0]
    lr_mid.append(np.log(nb / mid))
    if isinstance(past, (int, float)) and past > 0:
        lr_past.append(np.log(nb / past))
    if r['src'] == '종로' or r['unit'] == '의예':
        print(f"  {r['src']} {r['univ']} {r['unit']:12} {r['sum']} → 누백 {nb:.3f}  | 앱 적정/예상/소신 {u[5]:.3f}/{u[6]:.3f}/{u[7]:.3f}  작년70% {past}  ({u[1]})")
lr_mid, lr_past = np.array(lr_mid), np.array(lr_past)
print(f'\n기관 누백 / 앱 예상누백: 중앙 배율 {np.exp(np.median(lr_mid)):.3f}, |로그| 중앙 {np.median(abs(lr_mid)):.3f}')
print(f'기관 누백 / 작년 70% 누백: 중앙 배율 {np.exp(np.median(lr_past)):.3f}, |로그| 중앙 {np.median(abs(lr_past)):.3f}')

# 앱 표시용: 모집단위(대학|전공) → 기관 표점합 합격선
if kind == 'real':
    out = {}
    for r, u, nb in rows:
        out.setdefault(f'{u[0]}|{u[1]}', []).append({'src': r['src'], 'sum': r['sum'], 'prev': r.get('prev')})
    with open(P('src/data/real/agency.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('wrote src/data/real/agency.json', len(out), '모집단위')
