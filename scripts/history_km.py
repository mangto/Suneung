"""
과거 시험의 실제 선택과목별 원점수→표준점수 표(분석기 '참고4' 시트)로 이번 국어·수학 실채점 표준점수를 추정.

  python scripts/history_km.py --xlsx <분석기 xlsx 사본> [--write]

1) 연도별 표준점수→누적% 곡선을 만들고, 이번 공식 분포와 가장 비슷한 해(상위권 곡선 차이 최소)를 고름
2) 그 해의 (선택과목, 공통, 선택) 조합 누적 위치(구간 중앙)를 이번 공식 분포의 같은 위치 표준점수로 옮김
3) 백테스트: 과거 수능 각각을 '정답'으로 두고 다른 해로 예측해 정확도 측정
"""
import argparse, json, os, sys
import numpy as np
import openpyxl

ROOT = os.path.join(os.path.dirname(__file__), '..')
YEAR_COLS = {'2611가채점': 6, '2609모평': 10, '2606모평': 14, '2511수능': 18, '2411수능': 22, '2311수능': 26, '2211수능': 30, '2111수능': 34}
SELS = {'kor': ['국어(언매)', '국어(화작)'], 'math': ['수학(미적)', '수학(기하)', '수학(확통)']}


def load(xlsx):
    wb = openpyxl.load_workbook(xlsx, data_only=True, read_only=True)
    data = {y: {} for y in YEAR_COLS}
    for r in wb['참고4)원점수to표준점수'].iter_rows(min_row=4, values_only=True):
        if not r or r[0] not in ('국어', '수학') or not isinstance(r[3], (int, float)):
            continue
        sel, c, e = r[1], int(r[3]), int(r[4])
        for y, col in YEAR_COLS.items():
            s, cum = r[col], r[col + 3]
            if isinstance(s, (int, float)) and isinstance(cum, (int, float)):
                data[y].setdefault(sel, {})[(c, e)] = (int(s), float(cum))
    return data


def curve(tab):
    """선택과목 표들 → 표준점수별 [위 비율, 이상 비율](%) (누적%는 표점에만 의존)"""
    cum = {}
    for sel_t in tab.values():
        for s, cm in sel_t.values():
            cum[s] = cm
    out, prev = {}, 0.0
    for s in sorted(cum, reverse=True):
        out[s] = (prev, cum[s])
        prev = max(prev, cum[s])
    return out


def official_curve(off_area):
    """공식 도수분포 표 → 같은 형식 곡선"""
    tbl = off_area['tbl']
    n = off_area['n']
    # tbl은 [백분위, 등급]뿐이므로 extract 때 쓴 도수분포를 다시 만들 수 없음 → official.json에 dist가 없으면 link 키 순서로 대체 불가
    raise NotImplementedError


def place(m, cur):
    for s in sorted(cur, reverse=True):
        if m <= cur[s][1]:
            return s
    return min(cur)


def transfer(donor_tab, donor_cur, target_cur, sels):
    out = {}
    dmax, tmax = max(donor_cur), max(target_cur)
    for sel in sels:
        t = {}
        for (c, e), (s, _) in donor_tab.get(sel, {}).items():
            lo, hi = donor_cur.get(s, (0, 0))
            # 그 해 최고점 조합은 이번 공식 최고점으로(공식 최고점자가 실제로 있으므로)
            t[(c, e)] = tmax if s == dmax else place((lo + hi) / 2, target_cur)
        out[sel] = t
    return out


def similarity(a, b, lo=105):
    """상위권(표점 lo 이상) 누적% 곡선 차이(작을수록 비슷): 공통 표점에서 '이상 비율' 평균 절대차"""
    ss = [s for s in set(a) & set(b) if s >= lo]
    if not ss:
        return 1e9
    return float(np.mean([abs(a[s][1] - b[s][1]) for s in ss]))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--xlsx', required=True)
    ap.add_argument('--write', action='store_true')
    a = ap.parse_args()
    data = load(a.xlsx)
    off = json.load(open(os.path.join(ROOT, 'src/data/official.json'), encoding='utf-8'))
    dist = json.load(open(os.path.join(ROOT, 'data/official-dist.json'), encoding='utf-8'))
    report = {}
    for area in ('kor', 'math'):
        sels = SELS[area]
        curves = {y: curve({s: data[y][s] for s in sels if s in data[y]}) for y in YEAR_COLS}
        # 이번 공식 곡선
        d = {int(k): v for k, v in dist[area].items()}
        n = sum(d.values()); acc = 0; oc = {}
        for s in sorted(d, reverse=True):
            oc[s] = (acc / n * 100, (acc + d[s]) / n * 100); acc += d[s]
        sim = {y: similarity(curves[y], oc) for y in YEAR_COLS if y.endswith('수능')}  # 모평 표는 백테스트에서 나빠 제외
        # 백테스트: 과거 수능을 정답으로
        bt = {}
        suneung = [y for y in YEAR_COLS if y.endswith('수능')]
        for tgt in suneung:
            rows = []
            for don in YEAR_COLS:
                if don == tgt or not don.endswith('수능'):
                    continue
                pred = transfer(data[don], curves[don], curves[tgt], sels)
                ex = w1 = tot = 0
                for sel in sels:
                    cm, em = (76, 24) if area == 'kor' else (74, 26)
                    for ce, (s_true, _) in data[tgt].get(sel, {}).items():
                        # 현실적인 조합(공통·선택 득점률 차 0.15 이내, 표점 110↑)만 채점
                        if s_true < 110 or abs(ce[0] / cm - ce[1] / em) > 0.15 or ce not in pred[sel]:
                            continue
                        dlt = abs(pred[sel][ce] - s_true)
                        tot += 1; ex += dlt == 0; w1 += dlt <= 1
                rows.append({'donor': don, 'sim': similarity(curves[don], curves[tgt]), 'exact': ex / tot, 'within1': w1 / tot})
            rows.sort(key=lambda r: r['sim'])
            bt[tgt] = rows
        best_by_sim = [bt[t][0] for t in suneung]
        print(f'\n== {AREA[area]} ==')
        print('이번 공식 분포와의 유사도(작을수록 비슷):', {y: round(v, 3) for y, v in sorted(sim.items(), key=lambda kv: kv[1])})
        for t in suneung:
            r0 = bt[t][0]; rb = max(bt[t], key=lambda r: r['exact'])
            print(f'  백테스트 {t}: 가장 비슷한 해 {r0["donor"]} → 정확 {r0["exact"]*100:.0f}% ±1 {r0["within1"]*100:.0f}%  (최선 {rb["donor"]} {rb["exact"]*100:.0f}%)')
        print('  평균(가장 비슷한 해 사용): 정확 %.0f%%, ±1 %.0f%%' % (np.mean([r['exact'] for r in best_by_sim]) * 100, np.mean([r['within1'] for r in best_by_sim]) * 100))
        donor = min(sim, key=sim.get)
        report[area] = {'sim': sim, 'donor': donor, 'backtest': bt, 'curves': None}
        if a.write:
            pred = transfer(data[donor], curves[donor], oc, sels)
            off[area]['hist'] = {'donor': donor, 'sim': round(sim[donor], 4),
                                 'raw': {sel: {f'{c}-{e}': v for (c, e), v in t.items()} for sel, t in pred.items()},
                                 'backtest': {'exact': float(np.mean([r['exact'] for r in best_by_sim])), 'within1': float(np.mean([r['within1'] for r in best_by_sim]))}}
    if a.write:
        json.dump(off, open(os.path.join(ROOT, 'src/data/official.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        print('\nofficial.json에 hist(유사 연도 추정) 저장')
    json.dump(report, open(os.path.join(ROOT, 'data/history-backtest.json'), 'w', encoding='utf-8'), ensure_ascii=False, default=str)


AREA = {'kor': '국어', 'math': '수학'}
if __name__ == '__main__':
    main()
