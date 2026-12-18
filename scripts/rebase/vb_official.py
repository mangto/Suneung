"""
대학이 발표한 탐구 변환표준점수(변표)를 실채점 환산표(src/data/real/conv.json)에 반영합니다.
conv.py 다음에 실행합니다(npm run rebase 에 들어 있음). 여러 번 실행해도 결과가 같습니다.

  python scripts/rebase/vb_official.py

입력: scripts/rebase/vb-official.json
  official : 대학·언론이 발표한 백분위 → 변표 (확정)
  derived  : 발표된 값으로 계산한 값 (예: '100과 90 차이')
  full     : 대학 입학처 공식 전체 표(백분위 100..0, 101개)가 확보되면 여기에 넣으면 그대로 씀
  parts    : 사탐·과탐 표가 다를 때 {"사탐": {full|official|derived}, "과탐": {...}} (없으면 위 값을 둘 다에 씀)
  normMax  : 대학 식이 과목별 변표를 그 표의 최고점으로 나눠 반영할 때(예: 이화여대) true.
             분석기 칸은 분석기 표 최고점으로 나눈 값이라 k 에 (분석기 최고점 / 새 표 최고점)을 곱함
발표되지 않은 백분위(추정): 분석기 변표 + (가까운 두 확정점의 '발표값 - 분석기값' 차이를 선형 보간).
  가장 낮은 확정점 아래는 그 차이가 백분위 0에서 0이 되도록 줄여 갑니다.

칸 값 구조(분석기 열에서 확인): 칸 = k × 변표(백분위) + a × 백분위 + c (변표 가산점은 k 에 들어 있음)
→ 분석기 열에서 k·a·c 를 찾고, 실채점 백분위와 새 변표로 칸을 다시 계산합니다. 가산 구조는 그대로 둡니다.
출력: real/conv.json 의 해당 열('vbOfficial' 기록 포함), src/data/real/vb.json(대학별 환산 페이지의 변표 표시용)
"""
import json, os, sys
import numpy as np

sys.stdout.reconfigure(encoding='utf-8')
ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
P = lambda *a: os.path.join(ROOT, *a)

CFG = json.load(open(P('scripts/rebase/vb-official.json'), encoding='utf-8'))
src = json.load(open(P('data/rebase-src.json'), encoding='utf-8'))
conv0 = json.load(open(P('src/data/conv.json'), encoding='utf-8'))
real = json.load(open(P('src/data/real/conv.json'), encoding='utf-8'))

SCI = ['물리학 Ⅰ', '화학 Ⅰ', '생명과학 Ⅰ', '지구과학 Ⅰ', '물리학 Ⅱ', '화학 Ⅱ', '생명과학 Ⅱ', '지구과학 Ⅱ']
SOC = ['생활과 윤리', '윤리와 사상', '한국지리', '세계지리', '동아시아사', '세계사', '경제', '정치와 법', '사회·문화']


def build_table(cfg, old):
    """백분위 0..100 → (변표, 종류) ; old[100-p] = 분석기 변표"""
    if cfg.get('full'):
        full = cfg['full']
        assert len(full) == 101, '공식 전체 표는 백분위 100..0 의 101개'
        return [(float(full[100 - p]), 'official') for p in range(101)]
    known = {int(k): (float(v), 'official') for k, v in cfg['official'].items()}
    known.update({int(k): (float(v), 'derived') for k, v in cfg.get('derived', {}).items()})
    ps = sorted(known)
    dx = [0] + ps
    dy = [0.0] + [known[p][0] - old[100 - p] for p in ps]
    if ps[0] == 0:
        dx, dy = dx[1:], dy[1:]
    out = []
    for p in range(101):
        if p in known:
            out.append(known[p])
        else:
            out.append((round(old[100 - p] + float(np.interp(p, dx, dy)), 2), 'est'))
    vals = [v for v, _ in out]
    bad = [p for p in range(1, 101) if vals[p] < vals[p - 1]]
    assert not bad, f'변표가 백분위에 대해 단조가 아님: {bad}'
    return out


PARTS = (('사탐', SOC), ('과탐', SCI))


def main():
    S0, C0 = conv0['subjects'], conv0['cols']
    SR, CR = real['subjects'], real['cols']
    applied = real.setdefault('vbOfficial', {})
    ui = {}
    for key, cfg in CFG.items():
        parts = cfg.get('parts') or {'사탐': cfg, '과탐': cfg}
        same = 'parts' not in cfg
        cols = [c for c in C0 if c.startswith(key) and not any(c.startswith(x) for x in cfg.get('exclude', []))
                and src['vb']['과탐'].get(f'{c} 과탐')]
        tables, refs = {}, {}
        for part, _ in PARTS:
            # 분석기 변표: rebase-src 의 '<열> 사탐/과탐' (같은 대학 열은 모두 같은 표)
            olds = [src['vb'][part][f'{c} {part}'] for c in cols]
            assert all(o == olds[0] for o in olds), f'같은 대학 열의 분석기 {part} 변표가 서로 다름'
            refs[part] = olds[0]
            tables[part] = build_table(parts[part], refs[part])
        for c in cols:
            rec = {}
            for part, subs in PARTS:
                ref, new = refs[part], np.array([v for v, _ in tables[part]])  # new 인덱스 = 백분위
                for s in subs:
                    o0, n0 = S0[s]['off'], len(S0[s]['std'])
                    p0 = np.array(S0[s]['pct'])
                    v0 = np.array(C0[c][o0:o0 + n0], float)
                    X = np.c_[np.array(ref)[100 - p0], p0, np.ones(n0)]
                    co, *_ = np.linalg.lstsq(X, v0, rcond=None)
                    assert np.abs(X @ co - v0).max() < 1e-3, f'{c} {s}: 칸 = k×변표 + 가산 구조가 아님'
                    if cfg.get('normMax'):
                        assert abs(co[1]) < 1e-6 and abs(co[2]) < 1e-4, f'{c} {s}: 최고점 정규화 열인데 상수·백분위 항이 있음'
                        co = co * (max(ref) / new.max())
                    o, n = SR[s]['off'], len(SR[s]['std'])
                    pr = np.array(SR[s]['pct'])
                    vr = np.c_[new[pr], pr, np.ones(n)] @ co  # 같은 식에 새 변표와 실채점 백분위를 넣어 다시 계산
                    CR[c][o:o + n] = [round(float(x), 7) for x in vr]
                rec[part] = [float(x) for x in new]
            applied[c] = rec['과탐'] if same else rec
        for part, _ in PARTS[:1] if same else PARTS:
            table, ref = tables[part], refs[part]
            n_est = sum(1 for _, t in table if t == 'est')
            print(f'{cfg["univ"]}{"" if same else " " + part}: 열 {cols} 반영, 확정 {101 - n_est}개 / 추정 {n_est}개')
            for p in (100, 99, 95, 90, 80, 70, 58, 50, 30, 0):
                print(f'  백분위 {p:3}: {table[p][0]:6.2f} ({table[p][1]})  분석기 {ref[100 - p]:6.2f}')
        meta = {k2: cfg.get(k2, '') for k2 in ('univ', 'title', 'announced', 'source', 'url', 'bonus')}
        ui[key] = {'meta': meta, 'cols': cols,
                   'tables': {None: tables['과탐']} if same else tables}
    with open(P('src/data/real/conv.json'), 'w', encoding='utf-8') as f:
        json.dump(real, f, ensure_ascii=False, separators=(',', ':'))
    write_ui(ui, C0)


def write_ui(ui, C0):
    """환산 페이지용 src/data/real/vb.json: 변표를 쓰는 환산식 열 → [실채점 기준 표, 분석기 기준 표, (실채점 과탐 표)]
    사탐·과탐 표가 다른 대학은 0번이 사탐 표, 2번이 과탐 표(part 로 구분).
    tables[i] = {values: 백분위 100..0, kind: official|partial|analyzer, est: 추정 백분위 목록, meta, part?}"""
    tables, index = [], {}

    def add(values, kind, est=(), meta=None, part=None):
        key = (tuple(values), kind, tuple(est), (meta or {}).get('univ'), part)
        if key not in index:
            index[key] = len(tables)
            tables.append({'values': list(values), 'kind': kind, 'est': list(est),
                           **({'meta': meta} if meta else {}), **({'part': part} if part else {})})
        return index[key]

    cols = {}
    for c in C0:
        old = src['vb']['과탐'].get(f'{c} 과탐') or src['vb']['사탐'].get(f'{c} 사탐')
        if not old:
            continue
        ai = add(old, 'analyzer')
        cols[c] = [ai, ai]
    for key, u in ui.items():
        ids = {}
        for part, tb in u['tables'].items():
            est = [p for p in range(100, -1, -1) if tb[p][1] == 'est']
            ids[part] = add([tb[p][0] for p in range(100, -1, -1)], 'partial' if est else 'official', est, u['meta'], part)
        for c in u['cols']:
            if None in ids:
                cols[c][0] = ids[None]
            else:
                cols[c][0] = ids['사탐']
                cols[c].append(ids['과탐'])
    with open(P('src/data/real/vb.json'), 'w', encoding='utf-8') as f:
        json.dump({'tables': tables, 'cols': cols}, f, ensure_ascii=False, separators=(',', ':'))
    print(f'vb.json: 변표 쓰는 환산식 {len(cols)}개, 표 {len(tables)}개')

if __name__ == '__main__':
    main()
