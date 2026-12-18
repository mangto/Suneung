"""
국어·수학 선택과목별 실채점 표준점수 역추정.

  python scripts/fit_km.py --selftest     # V1 가상 시험 복원 + V2 탐구 검산 → data/km-selftest.json
  python scripts/fit_km.py --fit          # 공식 분포로 추정 → src/data/official.json(국어·수학) + data/km-fit.json

모델(km_model.py)
 - 원점수: 선택집단별 능력 분포(정규 2개 혼합) + 2PL 문항 반응, 실제 배점 구조로 정확한 합성곱
 - 환산: 평가원 선택과목 점수 조정 방식(km_model.kice_conv) — 집단별 공통·선택 원점수 평균·표준편차로 결정
 - 적합: 공식 표준점수 도수분포에 대한 다항 최대우도(반올림은 τ를 줄여 가며 부드럽게 → 마지막은 정확)
오차 범위: 최적 주변 원점수 모형 파라미터를 흔들어 ΔNLL ≤ T인 모든 경우의 환산표 최소~최대(T는 V1로 보정).
"""
import argparse, json, os, sys, time
import numpy as np
from scipy.optimize import minimize

sys.path.insert(0, os.path.dirname(__file__))
import km_model as M

ROOT = os.path.join(os.path.dirname(__file__), '..')
DOWNLOADS = os.path.expanduser('~/Downloads')
# 보도자료 <표 Ⅰ-2> 선택과목별 응시자 수
SIZES = {'kor': {'화작': 361269, '언매': 123755}, 'math': {'확통': 299124, '미적': 154870, '기하': 12283}}
RAW_KEY = {'화작': '국어(화작)', '언매': '국어(언매)', '확통': '수학(확통)', '미적': '수학(미적)', '기하': '수학(기하)'}
SCALE = {'kor': (20.0, 100.0), 'math': (20.0, 100.0), 'tam': (10.0, 50.0)}


def log(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)


def official_hist(area):
    import extract_official as E
    import openpyxl
    wb = openpyxl.load_workbook(E.find(DOWNLOADS, '도수분포'), data_only=True, read_only=True)
    if area in ('kor', 'math'):
        return E.blocks(list(wb['국수'].iter_rows(values_only=True)), 5)['국어' if area == 'kor' else '수학']
    return E.blocks(list(wb['사과탐'].iter_rows(values_only=True)), 5)


class Problem:
    def __init__(self, area, obs, sizes):
        self.area = area
        self.L = M.Layout(area)
        f = M.FORMATS[area]
        self.cmax, self.emax = f['cmax'], f['emax']
        self.sizes = sizes
        self.lo, self.hi = min(obs) - 20, max(obs) + 20
        self.obs = np.zeros(self.hi - self.lo + 1)
        for s, n in obs.items():
            self.obs[s - self.lo] = n
        self.obs_max = max(s for s, n in obs.items() if n > 0)
        self.zero = [s for s in range(min(obs), self.obs_max) if obs.get(s, 0) == 0]
        fc = set(M.feasible(f['common']))
        fe = set(M.feasible(f['sel'])) if f['sel'] else {0}
        self.mask = np.array([[c in fc and e in fe for e in range(self.emax + 1)] for c in range(self.cmax + 1)])

    def joints(self, v):
        return [J * self.mask for J in self.L.joint(v)]

    def conv(self, joints):
        sd, center = SCALE[self.area]
        return M.kice_conv(joints, self.sizes, self.cmax, self.emax, sd, center)

    def loss(self, v, tau=0.0):
        J = self.joints(v)
        return M.nll(self.obs, M.predict_hist(J, self.sizes, self.conv(J), self.lo, self.hi, tau))

    def loss_fixed(self, v, conv, tau):
        J = self.joints(v)
        return M.nll(self.obs, M.predict_hist(J, self.sizes, conv, self.lo, self.hi, tau))

    def fit(self, v0, conv0=None, iters=200, seed=0):
        v = v0
        # 0) 초기 환산식을 고정하고 원점수 모형만 맞춰 올바른 골짜기 근처로
        if conv0 is not None:
            for tau in (0.6, 0.25):
                v = minimize(lambda z: self.loss_fixed(z, conv0, tau), v, method='L-BFGS-B', options={'maxiter': iters}).x
        # 1) 평가원 조정 방식으로 환산식을 원점수 모형에서 계산하며 함께 맞춤(반올림을 점점 정확하게)
        for tau in (0.6, 0.25, 0.08, 0.03):
            v = minimize(lambda z: self.loss(z, tau), v, method='L-BFGS-B', options={'maxiter': iters}).x
        return self.polish(v, seed=seed)

    def polish(self, v, n=1500, seed=0):
        """정확한 반올림 우도로 국소 탐색(반올림 위상 맞추기)"""
        rng = np.random.default_rng(seed)
        best = self.loss(v)
        scale = 0.02
        for i in range(n):
            cand = v + rng.normal(0, scale, len(v))
            l = self.loss(cand)
            if l < best:
                v, best = cand, l
            if i % 300 == 299:
                scale *= 0.6
        return v, best

    def tables(self, v):
        J = self.joints(v)
        c = self.conv(J)
        return [M.table(self.cmax, self.emax, c, gi) for gi in range(len(self.sizes))], J, c

    def checks(self, v, anchors=()):
        """반드시 지킬 조건: 최고점 일치, 0명 표점에 기대 인원 3명 미만, 앵커 일치"""
        Ts, J, _ = self.tables(v)
        top = max(int(T[self.mask].max()) for T in Ts)
        ok_top = top == self.obs_max
        bad_zero = [z for z in self.zero if sum((Jg * n)[T == z].sum() for Jg, n, T in zip(J, self.sizes, Ts)) >= 3]
        bad_anchor = [a for a in anchors if Ts[a[0]][a[1], a[2]] != a[3]]
        return ok_top and not bad_zero and not bad_anchor, {'top': top, 'bad_zero': bad_zero, 'bad_anchor': bad_anchor}


def fit_best(P, restarts=4, seed=0, anchors=(), conv0=None):
    rng = np.random.default_rng(seed)
    runs = []
    for r in range(restarts):
        v, l = P.fit(P.L.init(rng if r else None), conv0, seed=seed + r)
        ok, info = P.checks(v, anchors)
        log(f'  [{P.area}] 시작 {r}: NLL {l:.1f}  조건 {"통과" if ok else info}')
        runs.append((not ok, l, v))
    runs.sort(key=lambda t: (t[0], t[1]))
    return runs[0][2], runs[0][1], runs


def plausible(P, v_best, l_best, T, anchors=(), n=3000, seed=1):
    """최적 주변 원점수 모형 파라미터를 흔들어 ΔNLL ≤ T이고 조건을 지키는 환산식 모음"""
    rng = np.random.default_rng(seed)
    out = [(0.0, P.tables(v_best)[2])]
    scale = 0.03
    acc = 0
    for i in range(n):
        v = v_best + rng.normal(0, scale, len(v_best))
        l = P.loss(v)
        d = l - l_best
        if d <= T and P.checks(v, anchors)[0]:
            out.append((d, P.tables(v)[2]))
            acc += 1
        if i % 100 == 99:  # 수락률 20~50%가 되도록 보폭 조절
            rate = acc / 100
            scale *= 1.3 if rate > 0.5 else 0.75 if rate < 0.2 else 1.0
            acc = 0
    return out


def range_tables(P, convs):
    """환산식 모음 → 선택과목별 {c-e: [대표, 최소, 최대]} (대표 = 최적)"""
    groups = P.L.groups
    feas_c = M.feasible(M.FORMATS[P.area]['common'])
    feas_e = M.feasible(M.FORMATS[P.area]['sel']) if M.FORMATS[P.area]['sel'] else [0]
    out = {}
    for gi, g in enumerate(groups):
        Ts = np.array([M.table(P.cmax, P.emax, c, gi) for c in convs])
        b, lo, hi = Ts[0], Ts.min(0), Ts.max(0)
        out[RAW_KEY.get(g, g)] = {f'{c}-{e}': [int(b[c, e]), int(lo[c, e]), int(hi[c, e])] for c in feas_c for e in feas_e}
    return out


def analyzer_init(area):
    """분석기 가채점 원점수→표점 표를 직선으로 근사한 초기 환산식(공식 자료와 독립)"""
    raw = json.load(open(os.path.join(ROOT, 'src/data/raw.json'), encoding='utf-8'))
    groups = M.FORMATS[area]['groups']
    X, y = [], []
    for gi, g in enumerate(groups):
        for ce, (s_, _, _) in raw[RAW_KEY[g]].items():
            c, e = map(int, ce.split('-'))
            if c + e < 40:
                continue
            row = [c] + [0] * (2 * len(groups))
            row[1 + 2 * gi], row[2 + 2 * gi] = e, 1
            X.append(row); y.append(s_)
    coef, *_ = np.linalg.lstsq(np.array(X, float), np.array(y, float), rcond=None)
    return coef


def html_tam_init(subj):
    """가채점 분석 자료(HTML)의 탐구 원점수→표점(30~50점)을 직선 근사(공식 자료와 독립)"""
    D = json.load(open(os.path.join(ROOT, 'src/data/suneung.json'), encoding='utf-8'))
    for k, rows in D['tam'].items():
        if k.replace(' ', '') == subj:
            r = np.array([int(x) for x in rows]); s_ = np.array([v[0] for v in rows.values()])
            b, a = np.polyfit(r, s_, 1)
            return np.array([b, 0.0, a])
    return None


# ---------------------------------------------------------------- V1 · V2
def synthetic(area, seed):
    """적합 모델과 다른 생성기(문항별 난이도·변별도, 3성분 능력 분포) + 평가원 조정 방식으로 만든 가상 시험"""
    rng = np.random.default_rng(seed)
    f = M.FORMATS[area]
    sizes = [SIZES[area][g] for g in f['groups']]

    def items(points):
        b = np.array([{2: -1.6, 3: -0.5, 4: 0.7}[p] for p in points]) + rng.normal(0, 0.7, len(points))
        return b, np.exp(rng.normal(np.log(1.6), 0.3, len(points)))

    def dist(points, b, a):
        P = np.zeros((len(M.THETA), sum(points) + 1)); P[:, 0] = 1
        for w, bi, ai in zip(points, b, a):
            pc = (1 / (1 + np.exp(-ai * (M.THETA - bi))))[:, None]
            Q = P * (1 - pc); Q[:, w:] += P[:, :-w] * pc; P = Q
        return P

    Pc = dist(f['common'], *items(f['common']))
    joints = []
    for gi in range(len(sizes)):
        mus = rng.normal([0.4 * gi - 0.2, -1.0, 1.0], 0.3)
        sds = np.exp(rng.normal(np.log([0.9, 0.8, 0.6]), 0.15))
        ws = rng.dirichlet([5, 3, 2])
        w = sum(wi * np.exp(-0.5 * ((M.THETA - m) / s) ** 2) / s for wi, m, s in zip(ws, mus, sds))
        w /= w.sum()
        Ps = dist(f['sel'], *items(f['sel']))
        joints.append((Pc * w[:, None]).T @ Ps)
    conv = M.kice_conv(joints, sizes, f['cmax'], f['emax'])
    H = M.predict_hist(joints, sizes, conv, -50, 250)
    counts = rng.multinomial(sum(sizes), H / H.sum())
    hist = {-50 + i: int(n) for i, n in enumerate(counts) if n}
    return hist, sizes, conv, joints


def selftest(n_runs):
    report = {'v1': [], 'v2': []}
    for area in ('math', 'kor'):
        for run in range(n_runs):
            hist, sizes, conv_t, J_t = synthetic(area, 300 + run)
            P = Problem(area, hist, sizes)
            log(f'V1 {area} run{run}: 가상 시험 (최고 {P.obs_max})')
            v, l, _ = fit_best(P, restarts=3, seed=run, conv0=analyzer_init(area))
            Ts, J, conv_b = P.tables(v)
            exact = tot = top_exact = top_tot = 0
            worst = 0
            for gi, n in enumerate(sizes):
                Tt = M.table(P.cmax, P.emax, conv_t, gi)
                m = P.mask & ((J_t[gi] * n) >= 0.5)
                eq = (Ts[gi] == Tt)
                exact += (m & eq).sum(); tot += m.sum()
                mt = m & (Tt >= 120)
                top_exact += (mt & eq).sum(); top_tot += mt.sum()
                worst = max(worst, int(np.abs(Ts[gi] - Tt)[m].max()))
            # 정답 원점수 분포를 넣었을 때의 NLL(모형 밖이므로 근사): 정답 환산식과 최적 환산식의 우도 차
            l_truth = M.nll(P.obs, M.predict_hist(J_t, sizes, conv_t, P.lo, P.hi))
            rec = {'area': area, 'run': run, 'exact_frac': exact / tot, 'top_exact_frac': top_exact / max(top_tot, 1),
                   'max_abs_err': worst, 'nll_fit': l, 'nll_truth_model': l_truth,
                   'conv_true': [round(float(x), 4) for x in conv_t], 'conv_fit': [round(float(x), 4) for x in conv_b]}
            log(f'   → 정확 일치 {rec["exact_frac"]*100:.1f}% (표점 120↑ {rec["top_exact_frac"]*100:.1f}%), 최대 오차 {worst}, '
                f'적합 NLL−정답 NLL {l - l_truth:.1f}')
            report['v1'].append({k: (float(x) if isinstance(x, (np.floating, np.integer)) else x) for k, x in rec.items()})
    off = json.load(open(os.path.join(ROOT, 'src/data/official.json'), encoding='utf-8'))
    tam = official_hist('tam')
    for subj in ['생활과윤리', '사회·문화', '지구과학Ⅰ', '생명과학Ⅰ', '물리학Ⅱ']:
        obs = tam[subj]
        P = Problem('tam', obs, [sum(obs.values())])
        v, l, _ = fit_best(P, restarts=2, conv0=html_tam_init(subj))
        T = P.tables(v)[0][0][:, 0]
        truth = off['tam'][subj]['raw']
        mism = [r for r in M.feasible(M.FORMATS['tam']['common']) if r >= 20 and int(T[r]) != truth[str(r)]]
        report['v2'].append({'subj': subj, 'mismatch_ge20': mism})
        log(f'V2 {subj}: 원점수 20~50 불일치 {len(mism)}개 {mism[:8]}')
    os.makedirs(os.path.join(ROOT, 'data'), exist_ok=True)
    json.dump(report, open(os.path.join(ROOT, 'data/km-selftest.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    return report


# ---------------------------------------------------------------- 실제 추정
def load_anchors(area):
    """성적표 보정 데이터(data/anchors.jsonl): {"sel":"미적","c":70,"e":22,"std":131}"""
    groups = M.FORMATS[area]['groups']
    out = set()
    p = os.path.join(ROOT, 'data/anchors.jsonl')
    if os.path.exists(p):
        for line in open(p, encoding='utf-8'):
            try:
                a = json.loads(line)
            except ValueError:
                continue
            if a.get('sel') in groups:
                out.add((groups.index(a['sel']), int(a['c']), int(a['e']), int(a['std'])))
    return sorted(out)


def fit_real(area, T):
    groups = M.FORMATS[area]['groups']
    obs = official_hist(area)
    sizes = [SIZES[area][g] for g in groups]
    anchors = load_anchors(area)
    P = Problem(area, obs, sizes)
    log(f'[{area}] 실제 추정 — 앵커 {len(anchors)}개, 0명 표점 {P.zero}')
    v, l, runs = fit_best(P, restarts=5, anchors=anchors, conv0=analyzer_init(area))
    ok, info = P.checks(v, anchors)
    plaus = plausible(P, v, l, T, anchors)
    # 다른 시작점에서 비슷하게 좋은 해도 범위에 포함
    for bad, lr, vr in runs:
        if not bad and lr - l <= T:
            plaus.append((lr - l, P.tables(vr)[2]))
    convs = [c for _, c in sorted(plaus, key=lambda t: t[0])]
    tables = range_tables(P, convs)
    Ts, J, conv = P.tables(v)
    H = M.predict_hist(J, sizes, conv, P.lo, P.hi)
    N = sum(sizes)
    diag = [[P.lo + i, int(P.obs[i]), round(float(H[i] / H.sum() * N), 1)] for i in range(len(H)) if P.obs[i] > 0 or H[i] * N > 0.5]
    by_group = {}
    for gi, g in enumerate(groups):
        top = int(Ts[gi][P.mask].max())
        tops = sorted({int(M.table(P.cmax, P.emax, c, gi)[P.mask].max()) for c in convs})
        by_group[g] = {'max': top, 'max_range': [tops[0], tops[-1]], 'n_at_max': round(float((J[gi] * sizes[gi])[Ts[gi] == top].sum()), 1)}
    log(f'[{area}] NLL {l:.1f}, 조건 {info}, 범위 환산식 {len(convs)}개, 만점 {by_group}')
    idx = np.linspace(0, len(convs) - 1, min(300, len(convs))).astype(int)
    return {'groups': groups, 'sizes': sizes, 'conv': [round(float(x), 6) for x in conv], 'nll': l, 'T': T, 'checks': info,
            'samples': [[round(float(x), 6) for x in convs[i]] for i in idx], 'tables': tables, 'diag': diag,
            'by_group': by_group, 'anchors': anchors}


def write_outputs(res):
    p = os.path.join(ROOT, 'src/data/official.json')
    off = json.load(open(p, encoding='utf-8'))
    for area, r in res.items():
        off[area]['raw'] = {sel: {ce: v[0] for ce, v in t.items()} for sel, t in r['tables'].items()}
        off[area]['range'] = {sel: {ce: [v[1], v[2]] for ce, v in t.items() if v[1] != v[2]} for sel, t in r['tables'].items()}
        off[area]['model'] = {'groups': [RAW_KEY[g] for g in r['groups']], 'conv': r['conv'], 'samples': r['samples'],
                              'cmax': M.FORMATS[area]['cmax'], 'emax': M.FORMATS[area]['emax']}
    json.dump(off, open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    json.dump(res, open(os.path.join(ROOT, 'data/km-fit.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    log('src/data/official.json(국어·수학) 갱신, data/km-fit.json 저장')


def calibrated_T():
    """V1에서 '적합 NLL − 정답 NLL'의 최대치(모형 오차 크기)를 근거로 임계값 설정"""
    p = os.path.join(ROOT, 'data/km-selftest.json')
    if not os.path.exists(p):
        return 50.0
    r = json.load(open(p, encoding='utf-8'))['v1']
    gaps = [abs(x['nll_fit'] - x['nll_truth_model']) for x in r]
    return max(20.0, 1.5 * max(gaps)) if gaps else 50.0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--selftest', action='store_true')
    ap.add_argument('--fit', action='store_true')
    ap.add_argument('--runs', type=int, default=3)
    a = ap.parse_args()
    if a.selftest:
        selftest(a.runs)
    if a.fit:
        T = calibrated_T()
        res = {area: fit_real(area, T) for area in ('math', 'kor')}
        write_outputs(res)


if __name__ == '__main__':
    main()
