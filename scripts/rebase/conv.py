"""
분석기 환산표(conv.json)를 실채점(평가원) 표준점수·백분위·등급 기준으로 다시 만든 사본을 씁니다.
원본 src/data/*.json 은 건드리지 않고 src/data/real/{conv,analyzer}.json 을 만듭니다.

  python scripts/rebase/conv.py            # data/rebase-src.json 필요(source.py)

환산값(대학 환산식 × 과목 × 표점 한 칸)을 실채점 점수로 옮기는 방법 4가지를 비교합니다.
  M1 link   : 공식 표점과 같은 누적 위치의 분석기 표점 칸 값을 그대로(기존 앱 방식)
  M2 pct    : 같은 백분위의 분석기 칸 값(백분위로 선형 보간)
  M3 std    : 같은 표준점수의 분석기 칸 값(표점으로 선형 보간·외삽)
  M4 구조   : 칸 값을 만든 계산 구조(상수 / 표점 1차식 / 백분위 1차식 / 대학 변표(백분위) / 등급표 / 조합)를
              분석기 칸들에서 정확히 찾아낸 뒤, 공식 표점·백분위·등급을 넣어 다시 계산
평가: 분석기 칸 하나씩을 빼고 나머지로 그 칸을 맞히는 교차검증(새 점수 조합에 대한 일반화 능력).
"""
import json, os, sys
from collections import Counter, defaultdict
import numpy as np

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
P = lambda *a: os.path.join(ROOT, *a)
TOL = 5e-4

conv = json.load(open(P('src/data/conv.json'), encoding='utf-8'))
ana = json.load(open(P('src/data/analyzer.json'), encoding='utf-8'))
off = json.load(open(P('src/data/official.json'), encoding='utf-8'))
src = json.load(open(P('data/rebase-src.json'), encoding='utf-8'))
S, C = conv['subjects'], conv['cols']
VB = {g: {k: np.array(v) for k, v in t.items()} for g, t in src['vb'].items()}  # 인덱스 = 100 - 백분위

SCI = ['물리학 Ⅰ', '화학 Ⅰ', '생명과학 Ⅰ', '지구과학 Ⅰ', '물리학 Ⅱ', '화학 Ⅱ', '생명과학 Ⅱ', '지구과학 Ⅱ']
SOC = ['생활과 윤리', '윤리와 사상', '한국지리', '세계지리', '동아시아사', '세계사', '경제', '정치와 법', '사회·문화']
KM = ['국어', '수학(미적)', '수학(기하)', '수학(확통)', '수학']
REBASE = KM + SCI + SOC
nk = lambda s: s.replace(' ', '')


def official_rows(s):
    """실채점 칸: (표점, 백분위, 등급, 분석기 link 표점) — 도수분포에 나타난 표점 전부, 높은 순"""
    if s in KM:
        area = off['kor' if s == '국어' else 'math']
        dist = src['off']['국어' if s == '국어' else '수학']
    else:
        area = off['tam'][nk(s)]
        dist = src['off'][nk(s)]
    stds = sorted((int(k) for k, c in dist.items() if c > 0), reverse=True)
    return [(x, *area['tbl'][str(x)], area['link'][str(x)]) for x in stds]


VB_KEYS = [f'{g}:{k}' for g in ('과탐', '사탐') for k in VB[g]]
VB_MAT = np.column_stack([VB[k.split(':')[0]][k.split(':', 1)[1]] for k in VB_KEYS])  # (101, K)


def vb_feats(s, pct):
    """탐구 과목의 대학 변표 후보 행렬 (칸 수 × K) — 국수는 None"""
    if s in SCI or s in SOC:
        return VB_MAT[(100 - np.asarray(pct)).astype(int)]
    return None


def design(kind, std, pct, grade, vbm, grades):
    std, pct = np.asarray(std, float), np.asarray(pct, float)
    one = np.ones_like(std)
    gd = [(np.asarray(grade) == g).astype(float) for g in grades[1:]]
    base, _, extra = kind.partition('+')
    cols = [one]
    if base == 'std': cols.append(std)
    elif base == 'pct': cols.append(pct)
    elif base.startswith('vb:'): cols.append(vbm[:, VB_KEYS.index(base[3:])])
    elif base == 'std,pct': cols += [std, pct]
    elif base.startswith('std,vb:'): cols += [std, vbm[:, VB_KEYS.index(base[7:])]]
    if extra == 'grade': cols += gd
    return np.column_stack(cols)


def candidates(vb_keys):
    ks = ['std', 'pct'] + [f'vb:{k}' for k in vb_keys]
    ks += ['const+grade', 'std+grade', 'pct+grade'] + [f'vb:{k}+grade' for k in vb_keys]
    ks += ['std,pct'] + [f'std,vb:{k}' for k in vb_keys]
    return ks


def identify(std, pct, grade, v, vbm):
    """칸 값을 정확히 재현하는 가장 단순한 구조 → (종류, 계수, 한 칸 빼기 예측 오차 배열)"""
    grades = sorted(set(grade))
    if np.allclose(v, v[0], atol=TOL):
        return 'const', None, np.zeros(len(v))
    keys = []
    if vbm is not None:
        sd = vbm.std(0)
        ok = sd > 0
        vc = v - v.mean()
        cor = np.zeros(vbm.shape[1])
        cor[ok] = np.abs(((vbm[:, ok] - vbm[:, ok].mean(0)) * vc[:, None]).mean(0) / (sd[ok] * v.std()))
        keys = [VB_KEYS[i] for i in np.argsort(-cor)[:6]]
    for kind in candidates(keys):
        X = design(kind, std, pct, grade, vbm, grades)
        co, *_ = np.linalg.lstsq(X, v, rcond=None)
        r = X @ co - v
        if np.abs(r).max() < TOL:
            # 한 칸 빼기 잔차 = r_i / (1 - h_ii); h_ii≈1 이면 그 칸 없이는 식별 불가(NaN)
            H = X @ np.linalg.pinv(X)
            h = np.clip(np.diag(H), 0, 1)
            loo = np.where(h > 1 - 1e-8, np.nan, np.abs(r) / np.maximum(1 - h, 1e-12))
            return kind, co, loo
    return None, None, None


def predict_kind(kind, co, s, std, pct, grade, grades):
    X = design(kind, std, pct, grade, vb_feats(s, pct), grades)
    return X @ co


def interp(x, xs, ys):
    """중복 x는 평균, 범위 밖은 끝 두 점으로 선형 외삽"""
    d = defaultdict(list)
    for a, b in zip(xs, ys):
        d[a].append(b)
    kx = np.array(sorted(d)); ky = np.array([np.mean(d[k]) for k in kx])
    if len(kx) == 1:
        return np.full(len(np.atleast_1d(x)), ky[0])
    x = np.atleast_1d(np.asarray(x, float))
    y = np.interp(x, kx, ky)
    lo, hi = x < kx[0], x > kx[-1]
    y[lo] = ky[0] + (x[lo] - kx[0]) * (ky[1] - ky[0]) / (kx[1] - kx[0])
    y[hi] = ky[-1] + (x[hi] - kx[-1]) * (ky[-1] - ky[-2]) / (kx[-1] - kx[-2])
    return y


def normalized_slope(kind, co, s):
    """표점 1차식이 '표점/최고표점 × 만점' 꼴이면 True (최고표점이 바뀌면 기울기도 바뀜)"""
    if not kind or not kind.startswith('std') or co is None:
        return False
    b = co[1]
    if abs(b) < 1e-9:
        return False
    m = ana['maxStd'][nk(s)]
    on = lambda x, step: abs(x / step - round(x / step)) < 1e-6
    # 만점(b·최고점)은 0.05 단위로 깔끔하고, 기울기 자체는 고정 가중치(0.0125 단위)가 아닐 때
    return on(b * m, 0.05) and not on(b, 0.0125)


FAMILY = {'국어': ['국어'], **{x: KM[1:] for x in KM[1:]}, **{x: SCI + SOC for x in SCI + SOC}}


def identify_all():
    out = {}
    for s in REBASE:
        sj = S[s]; o, n = sj['off'], len(sj['std'])
        std, pct, grade = np.array(sj['std'], float), np.array(sj['pct'], float), np.array(sj['grade'])
        vbm = vb_feats(s, pct)
        for k in C:
            out[(s, k)] = identify(std, pct, grade, np.array(C[k][o:o + n], float), vbm)
    return out


def is_normalized(ID, s, k):
    """최고표점 정규화 여부: 같은 계열의 최고점이 다른 과목에서 기울기가 똑같으면 고정 가중치로 봄"""
    kind, co, _ = ID[(s, k)]
    if not normalized_slope(kind, co, s):
        return False
    for t in FAMILY[s]:
        if t == s or ana['maxStd'][nk(t)] == ana['maxStd'][nk(s)]:
            continue
        kt, ct, _ = ID[(t, k)]
        if kt and kt.startswith('std') and ct is not None and abs(ct[1] - co[1]) < 1e-6:
            return False
    return True


def main():
    rep = {'loo': {}, 'kinds': {}, 'diff_vs_link': {}}
    ID = identify_all()
    n_norm = Counter()
    new_subjects, new_cols = {}, {k: [] for k in C}
    order = list(S)  # 원래 과목 순서 유지
    loo = {m: Counter() for m in ('M2 pct', 'M3 std', 'M4 구조')}
    loo_err = {m: [] for m in loo}
    kinds = Counter()
    unresolved = []
    diff_link = defaultdict(list)
    max_new = {}
    for s in order:
        sj = S[s]
        o, n = sj['off'], len(sj['std'])
        std, pct, grade = np.array(sj['std'], float), np.array(sj['pct'], float), np.array(sj['grade'])
        if s not in REBASE:
            new_subjects[s] = {'off': None, 'std': sj['std'], 'pct': sj['pct'], 'grade': sj['grade']}
            for k in C:
                new_cols[k].extend(C[k][o:o + n])
            continue
        orows = official_rows(s)
        ostd = np.array([r[0] for r in orows], float)
        opct = np.array([r[1] for r in orows], float)
        ogr = np.array([r[2] for r in orows])
        olink = [r[3] for r in orows]
        max_new[nk(s)] = int(ostd.max())
        new_subjects[s] = {'off': None, 'std': [int(x) for x in ostd], 'pct': [int(x) for x in opct], 'grade': [int(x) for x in ogr]}
        grp = 'KM' if s in KM else '탐구'
        vbm = vb_feats(s, pct)
        for fi, k in enumerate(C):
            v = np.array(C[k][o:o + n], float)
            kind, co, l4 = ID[(s, k)]
            grades = sorted(set(grade))
            kinds[(grp, (kind or '미확인').split(':')[0].split('+')[0] + ('+grade' if kind and '+grade' in kind else ''))] += 1
            # ---- 교차검증(한 칸 빼고 맞히기): 환산식 4개 중 1개 표본 ----
            if fi % 4 == 0:
                for i in range(n):
                    m = np.ones(n, bool); m[i] = False
                    p2 = interp(pct[i], pct[m], v[m])[0]
                    p3 = interp(std[i], std[m], v[m])[0]
                    e4 = l4[i] if l4 is not None else abs((p2 if grp == '탐구' else p3) - v[i])
                    for name, e in (('M2 pct', abs(p2 - v[i])), ('M3 std', abs(p3 - v[i])), ('M4 구조', e4)):
                        if e == e:  # NaN(식별 불가) 제외
                            loo[name][(grp, e < 0.01)] += 1; loo_err[name].append((grp, e))
            # ---- 실채점 값 ----
            if kind == 'const':
                nv = np.full(len(ostd), v[0])
            elif kind and not ('+grade' in kind and not set(ogr) <= set(grades)):
                cc = co.copy()
                if is_normalized(ID, s, k):
                    cc[1] = co[1] * ana['maxStd'][nk(s)] / max_new[nk(s)]
                    n_norm[s] += 1
                nv = predict_kind(kind, cc, s, ostd, opct, ogr, grades)
            else:
                if kind is None:
                    unresolved.append((s, k))
                # 구조를 못 찾으면: 탐구는 백분위(변표 성격), 국수는 표점 보간
                nv = interp(opct, pct, v) if grp == '탐구' else interp(ostd, std, v)
            # M1(link)과 차이
            lv = np.array([v[list(sj['std']).index(x)] if x in sj['std'] else interp(x, std, v)[0] for x in olink])
            diff_link[grp].extend(np.abs(nv - lv).tolist())
            new_cols[k].extend([round(float(x), 7) for x in nv])
    # 오프셋 다시 매기기
    off_ = 0
    for s in order:
        new_subjects[s]['off'] = off_
        off_ += len(new_subjects[s]['std'])
    assert off_ == len(next(iter(new_cols.values())))

    # ---- 보고 ----
    print('\n[구조 식별] 칸(환산식×과목) 수')
    for (g, k), c in sorted(kinds.items()):
        print(f'  {g:3} {k:14} {c}')
    print(f'  구조 미확인 {len(unresolved)}건', Counter(s for s, _ in unresolved).most_common(6))
    print('  최고표점 정규화(표점/최고점×만점) 칸', dict(n_norm))
    rep['normalized'] = dict(n_norm)
    print('\n[교차검증] 한 칸씩 빼고 맞히기: 정확(|오차|<0.01) 비율 / 평균 오차')
    for m in loo:
        for g in ('KM', '탐구'):
            ok, bad = loo[m][(g, True)], loo[m][(g, False)]
            es = [e for gg, e in loo_err[m] if gg == g]
            print(f'  {m:8} {g:3} {ok / (ok + bad) * 100:6.2f}%  평균 {np.mean(es):.4f}  (n={ok + bad})')
            rep['loo'][f'{m}|{g}'] = {'exact': ok / (ok + bad), 'mae': float(np.mean(es)), 'n': ok + bad}
    print('\n[M4 vs 기존 link] 실채점 칸 값 차이')
    for g, d in diff_link.items():
        d = np.array(d)
        print(f'  {g:3} 평균 {d.mean():.3f}  90% {np.percentile(d, 90):.3f}  최대 {d.max():.3f}  (n={len(d)})')
        rep['diff_vs_link'][g] = {'mean': float(d.mean()), 'p90': float(np.percentile(d, 90)), 'max': float(d.max())}
    rep['kinds'] = {f'{g}|{k}': c for (g, k), c in kinds.items()}
    rep['unresolved'] = unresolved

    # ---- 사본 쓰기 ----
    os.makedirs(P('src/data/real'), exist_ok=True)
    real_ana = dict(ana)
    ms = dict(ana['maxStd'])
    ms.update(max_new)
    crux = off['kor'].get('crux', {}).get('raw', {}), off['math'].get('crux', {}).get('raw', {})
    for t in (*crux,):
        for sel, tbl in t.items():
            ms[nk(sel)] = max(tbl.values())
    ms['수학(미기)'] = max(ms['수학(미적)'], ms['수학(기하)'])
    ms['수학(이과)'] = ms['수학(문과)'] = ms['수학']
    real_ana['maxStd'] = ms
    dump(P('src/data/real/analyzer.json'), real_ana)
    dump(P('src/data/real/conv.json'), {'subjects': new_subjects, 'cols': new_cols})
    json.dump(rep, open(P('data/rebase-conv-report.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('\nmaxStd(실채점)', {k: ms[k] for k in ('국어', '국어(언매)', '국어(화작)', '수학', '수학(미적)', '수학(기하)', '수학(확통)')})
    print('wrote src/data/real/conv.json, analyzer.json')


def dump(path, obj):
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main()
