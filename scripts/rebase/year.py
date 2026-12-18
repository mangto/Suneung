"""
과년도 수능 척도 자료 만들기(검증용): 연도별 원점표점 대비표 xlsx 사본 → data/y<연도>/{dist,conv,analyzer}.json

  python scripts/rebase/year.py --xlsx <연도별변환점수및원점표점대비표 xlsx 사본> --year 202511

- dist: 과목별 {표점: [백분위, 등급, 누적%(그 표점 이상)]} (성적표 기준, 국어·수학은 영역 전체)
- conv/analyzer: 2027 환산식의 계산 구조(conv.py와 같은 식별)를 그 해 표점·백분위·등급에 적용한 환산표
  (변표를 쓰는 칸은 2027 분석기 변표를 그대로 써서 정확하지 않음 — 표점·백분위 반영 대학 검증에 사용)
"""
import argparse, json, os, sys
from collections import defaultdict
import numpy as np
import openpyxl

sys.path.insert(0, os.path.dirname(__file__))
import conv as C  # noqa: E402  (분석기 환산표·식별 함수 재사용)

ap = argparse.ArgumentParser()
ap.add_argument('--xlsx', required=True)
ap.add_argument('--year', default='202511')
a = ap.parse_args()

wb = openpyxl.load_workbook(a.xlsx, read_only=True, data_only=True)
ws = wb['원점표점대비표(성적표)']
hdr = [list(r) for r in ws.iter_rows(max_row=1, values_only=True)][0]
col = next(i for i, h in enumerate(hdr) if h and str(h).startswith(a.year + '표준점수'))
dist = defaultdict(dict)
for r in ws.iter_rows(min_row=4, values_only=True):
    area, subj = r[0], r[1]
    if not subj or not isinstance(r[col], (int, float)):
        continue
    key = {'국어': '국어', '수학': '수학'}.get(area, subj)
    s, p, g, cum = int(r[col]), r[col + 1], r[col + 2], r[col + 3]
    if not isinstance(cum, (int, float)):
        continue
    old = dist[key].get(s)
    if old is None or cum > old[2]:
        dist[key][s] = [int(p), int(g), float(cum)]
dist = {k: {str(s): v for s, v in sorted(d.items(), reverse=True)} for k, d in dist.items()}
out = os.path.join(C.P('data'), 'y' + a.year)
os.makedirs(out, exist_ok=True)
json.dump(dist, open(os.path.join(out, 'dist.json'), 'w', encoding='utf-8'), ensure_ascii=False)
print('subjects', sorted(dist))

# ---- 그 해 척도의 환산표 ----
ID = C.identify_all()
new_subjects, new_cols = {}, {k: [] for k in C.C}
max_new = {}
for s in C.S:
    sj = C.S[s]; o, n = sj['off'], len(sj['std'])
    std, pct, grade = np.array(sj['std'], float), np.array(sj['pct'], float), np.array(sj['grade'])
    src = '국어' if s == '국어' else '수학' if s.startswith('수학') else s
    if s not in C.REBASE or src not in dist:
        new_subjects[s] = {'off': 0, 'std': sj['std'], 'pct': sj['pct'], 'grade': sj['grade']}
        for k in C.C:
            new_cols[k].extend(C.C[k][o:o + n])
        continue
    rows = sorted(((int(x), v[0], v[1]) for x, v in dist[src].items()), reverse=True)
    ostd = np.array([r[0] for r in rows], float); opct = np.array([r[1] for r in rows], float); ogr = np.array([r[2] for r in rows])
    max_new[C.nk(s)] = int(ostd.max())
    new_subjects[s] = {'off': 0, 'std': [int(x) for x in ostd], 'pct': [int(x) for x in opct], 'grade': [int(x) for x in ogr]}
    for k in C.C:
        v = np.array(C.C[k][o:o + n], float)
        kind, co, _ = ID[(s, k)]
        grades = sorted(set(grade))
        if kind == 'const':
            nv = np.full(len(ostd), v[0])
        elif kind and not ('+grade' in kind and not set(ogr) <= set(grades)):
            cc = co.copy()
            if C.is_normalized(ID, s, k):
                cc[1] = co[1] * C.ana['maxStd'][C.nk(s)] / max_new[C.nk(s)]
            nv = C.predict_kind(kind, cc, s, ostd, opct, ogr, grades)
        else:
            nv = C.interp(opct, pct, v) if s not in C.KM else C.interp(ostd, std, v)
        new_cols[k].extend([round(float(x), 7) for x in nv])
off_ = 0
for s in C.S:
    new_subjects[s]['off'] = off_
    off_ += len(new_subjects[s]['std'])
ana = dict(C.ana); ms = dict(C.ana['maxStd']); ms.update(max_new); ana['maxStd'] = ms
C.dump(os.path.join(out, 'conv.json'), {'subjects': new_subjects, 'cols': new_cols})
C.dump(os.path.join(out, 'analyzer.json'), ana)
print('wrote', out, {k: max_new[k] for k in list(max_new)[:4]})
