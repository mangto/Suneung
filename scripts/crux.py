"""Crux Table(오르비, 크럭스 컨설팅) 2027 수능 국어·수학 표준점수 산출 공식(최종)을 official.json에 넣는다.

출처: orbi.kr/00080893692 (2027 대수능 Crux Table [N2611], 성적조사 마감 후 최종 공식)
      orbi.kr/00080908815 (화작/미적 산출식 수정 안내, 성적조사 475건 피팅)
공식: 표점 = round_half_up(a·공통 + b·선택 + k)

scripts/community-anchors.json(오르비 성적표 인증 사례)으로 일치율을 계산해 함께 저장한다.
사용: python scripts/crux.py
"""
import json, os
from decimal import Decimal as D, ROUND_HALF_UP

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
F = {
    '국어(화작)': ('0.958', '0.808', '41.95'),
    '국어(언매)': ('0.958', '0.976', '43.11'),
    '수학(확통)': ('0.747', '0.896', '59.0'),
    '수학(미적)': ('0.747', '0.842', '62.2'),
    '수학(기하)': ('0.747', '0.840', '60.0'),
}
SHORT = {k[3:5]: k for k in F}


def std(sel: str, c: int, e: int) -> int:
    a, b, k = map(D, F[sel])
    return int((a * c + b * e + k).quantize(D('1'), rounding=ROUND_HALF_UP))


def main():
    path = os.path.join(ROOT, 'src/data/official.json')
    off = json.load(open(path, encoding='utf-8'))
    anchors = json.load(open(os.path.join(ROOT, 'scripts/community-anchors.json'), encoding='utf-8'))['anchors']
    for area in ('kor', 'math'):
        raw = {}
        for sel, t in off[area]['raw'].items():
            raw[sel] = {key: std(sel, *map(int, key.split('-'))) for key in t}
        use = [a for a in anchors if not a.get('doubt') and SHORT[a['sel']][:2] == ('국어' if area == 'kor' else '수학')]
        def score(get):
            ds = [get(SHORT[a['sel']], a['c'], a['e']) - a['std'] for a in use]
            return sum(d == 0 for d in ds), sum(abs(d) <= 1 for d in ds)
        hit, near = score(std)
        base = score(lambda s, c, e: off[area]['raw'][s][f'{c}-{e}'])
        hist = score(lambda s, c, e: off[area]['hist']['raw'][s][f'{c}-{e}']) if off[area].get('hist') else None
        off[area]['crux'] = {
            'formula': {s: [float(x) for x in F[s]] for s in F if s.startswith('국어' if area == 'kor' else '수학')},
            'raw': raw,
            'check': {'n': len(use), 'exact': hit, 'within1': near, 'base': base, 'hist': hist},
        }
        print(area, f'성적표 인증 {len(use)}건: Crux 일치 {hit}/±1 {near}, 기본 추정 {base}, 유사 연도 {hist}')
    json.dump(off, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('official.json에 crux 저장')


if __name__ == '__main__':
    main()
