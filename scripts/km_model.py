"""
국어·수학 선택과목별 표준점수 역추정용 생성 모델.

표준점수 = round(k·공통 + p_s·선택 + q_s)        (선택과목 s마다 p_s, q_s, k는 공통)
원점수   = 문항 반응 모형(2PL)으로 생성: 선택과목 그룹마다 능력 분포(정규 2개 혼합),
           문항 난이도는 배점 등급(2·3·4점)별 평균 + 퍼짐(고정 분위수), 공통 문항은 모든 그룹이 공유.
예측 분포 = Σ_s N_s · Σ_(c,e) P_s(c,e) · 1[round(...)=x]   — 원점수 분포는 정확한 합성곱으로 계산.
"""
import numpy as np
from scipy.special import expit
from scipy.stats import norm

THETA = np.linspace(-5, 5, 61)

# 평가원 문항 배점 구조
FORMATS = {
    'kor': {'common': [2] * 26 + [3] * 8, 'sel': [2] * 9 + [3] * 2, 'groups': ['화작', '언매'], 'cmax': 76, 'emax': 24},
    'math': {'common': [2] * 2 + [3] * 10 + [4] * 10, 'sel': [2] * 1 + [3] * 4 + [4] * 3, 'groups': ['확통', '미적', '기하'], 'cmax': 74, 'emax': 26},
    'tam': {'common': [2] * 10 + [3] * 10, 'sel': [], 'groups': ['tam'], 'cmax': 50, 'emax': 0},
}


def score_dist(points, b, a):
    """θ 격자별 원점수 분포 [len(THETA), sum(points)+1] — 문항별 정오를 합성곱"""
    total = sum(points)
    P = np.zeros((len(THETA), total + 1))
    P[:, 0] = 1.0
    for w, bi in zip(points, b):
        pc = expit(a * (THETA - bi))[:, None]
        Q = P * (1 - pc)
        Q[:, w:] += P[:, :-w] * pc if w else 0
        P = Q
    return P


def tier_difficulties(points, mus, log_sds):
    """배점 등급별 평균·퍼짐 → 문항 난이도(등급 안에서는 표준정규 분위수로 퍼뜨림)"""
    b = np.empty(len(points))
    tiers = sorted(set(points))
    for ti, t in enumerate(tiers):
        idx = [i for i, p in enumerate(points) if p == t]
        z = norm.ppf((np.arange(len(idx)) + 0.5) / len(idx))
        b[idx] = mus[ti] + np.exp(log_sds[ti]) * z
    return b


def theta_weights(pi_logit, mu1, ls1, mu2, ls2):
    pi = expit(pi_logit)
    w = pi * norm.pdf(THETA, mu1, np.exp(ls1)) + (1 - pi) * norm.pdf(THETA, mu2, np.exp(ls2))
    return w / w.sum()


class Layout:
    """파라미터 벡터 ↔ 구조 변환"""

    def __init__(self, area):
        f = FORMATS[area]
        self.area = area
        self.groups = f['groups']
        self.common, self.sel = f['common'], f['sel']
        self.ct = sorted(set(self.common))
        self.st = sorted(set(self.sel))
        self.names = []
        # 공통 문항: 변별도, 등급별 평균·퍼짐
        self.names += ['c_loga'] + [f'c_mu{t}' for t in self.ct] + [f'c_lsd{t}' for t in self.ct]
        for g in self.groups:
            if self.sel:
                self.names += [f'{g}_loga'] + [f'{g}_mu{t}' for t in self.st] + [f'{g}_lsd{t}' for t in self.st]
            # 능력 분포(첫 그룹의 첫 성분은 위치·척도 고정: 평균 0, 표준편차 1)
            if g == self.groups[0]:
                self.names += [f'{g}_pi', f'{g}_mu2', f'{g}_ls2']
            else:
                self.names += [f'{g}_pi', f'{g}_mu1', f'{g}_ls1', f'{g}_mu2', f'{g}_ls2']
        self.idx = {n: i for i, n in enumerate(self.names)}

    def init(self, rng=None):
        v = np.zeros(len(self.names))
        for n, i in self.idx.items():
            if n.endswith('loga'):
                v[i] = np.log(1.5)
            elif '_lsd' in n:
                v[i] = np.log(0.8)
            elif n.endswith('_pi'):
                v[i] = 1.0
            elif n.endswith('_ls1') or n.endswith('_ls2'):
                v[i] = np.log(1.0)
            elif n.endswith('_mu2'):
                v[i] = -1.0
        # 배점 높을수록 어렵게
        for t in self.ct:
            v[self.idx[f'c_mu{t}']] = {2: -1.5, 3: -0.5, 4: 0.6}[t]
        for g in self.groups:
            for t in self.st:
                v[self.idx[f'{g}_mu{t}']] = {2: -1.5, 3: -0.5, 4: 0.6}[t]
        if rng is not None:
            v += rng.normal(0, 0.15, size=v.shape)
        return v

    def joint(self, v):
        """그룹별 (공통, 선택) 원점수 결합분포 [c, e]"""
        g = lambda n: v[self.idx[n]]
        bc = tier_difficulties(self.common, [g(f'c_mu{t}') for t in self.ct], [g(f'c_lsd{t}') for t in self.ct])
        Pc = score_dist(self.common, bc, np.exp(g('c_loga')))
        out = []
        for grp in self.groups:
            if grp == self.groups[0]:
                w = theta_weights(g(f'{grp}_pi'), 0.0, 0.0, g(f'{grp}_mu2'), g(f'{grp}_ls2'))
            else:
                w = theta_weights(g(f'{grp}_pi'), g(f'{grp}_mu1'), g(f'{grp}_ls1'), g(f'{grp}_mu2'), g(f'{grp}_ls2'))
            if self.sel:
                bs = tier_difficulties(self.sel, [g(f'{grp}_mu{t}') for t in self.st], [g(f'{grp}_lsd{t}') for t in self.st])
                Ps = score_dist(self.sel, bs, np.exp(g(f'{grp}_loga')))
            else:
                Ps = np.ones((len(THETA), 1))
            out.append((Pc * w[:, None]).T @ Ps)  # Σ_θ w(θ) P(c|θ) P(e|θ)
        return out


def kice_conv(joints, sizes, cmax, emax, sd=20.0, center=100.0):
    """평가원 선택과목 점수 조정 방식 → 환산식 [k, p_1, q_1, ...]
       선택 조정점수 e* = (e−μe_s)/σe_s · (r·σc_s) + r·μc_s   (r = 선택만점/공통만점, μc·σc는 그 선택집단의 공통 원점수)
       영역 조정점수 T = c + e*,  표준점수 = 20·(T−μ_T)/σ_T + 100  (μ_T, σ_T는 영역 전체)"""
    r = emax / cmax if emax else 0.0
    c = np.arange(cmax + 1)[:, None]
    e = np.arange(emax + 1)[None, :]
    ab, mom = [], []
    for J in joints:
        J = J / J.sum()
        mc, me = float((J * c).sum()), float((J * e).sum())
        sc = float(np.sqrt((J * (c - mc) ** 2).sum()))
        se = float(np.sqrt((J * (e - me) ** 2).sum())) if emax else 1.0
        a = r * sc / se if emax else 0.0
        b = r * mc - a * me
        T1 = float((J * (c + a * e + b)).sum())
        T2 = float((J * (c + a * e + b) ** 2).sum())
        ab.append((a, b))
        mom.append((T1, T2))
    N = float(sum(sizes))
    mu = sum(n * m[0] for n, m in zip(sizes, mom)) / N
    var = sum(n * m[1] for n, m in zip(sizes, mom)) / N - mu ** 2
    k = sd / np.sqrt(var)
    conv = [k]
    for a, b in ab:
        conv += [k * a, k * (b - mu) + center]
    return np.array(conv)


def std_grid(cmax, emax, k, p, q):
    c = np.arange(cmax + 1)[:, None]
    e = np.arange(emax + 1)[None, :]
    return k * c + p * e + q


def predict_hist(joints, sizes, conv, lo, hi, tau=0.0):
    """예측 표준점수 분포(비율) over [lo, hi]. tau>0이면 반올림을 부드럽게(최적화용)"""
    k = conv[0]
    H = np.zeros(hi - lo + 1)
    N = sum(sizes)
    for gi, (J, n) in enumerate(zip(joints, sizes)):
        p, q = conv[1 + 2 * gi], conv[2 + 2 * gi]
        X = std_grid(J.shape[0] - 1, J.shape[1] - 1, k, p, q)
        if tau <= 0:
            s = np.clip(np.floor(X + 0.5).astype(int), lo, hi) - lo
            H += np.bincount(s.ravel(), weights=(J * n / N).ravel(), minlength=len(H))
        else:
            # 반올림 경계(소수 .5) 근처 ±τ/2 구간에서만 위/아래 칸에 선형으로 나눔 → τ→0이면 정확한 반올림
            base = np.floor(X)
            u = np.clip((X - base - 0.5) / tau + 0.5, 0.0, 1.0)
            b0 = np.clip(base.astype(int), lo, hi) - lo
            b1 = np.clip(base.astype(int) + 1, lo, hi) - lo
            W = J * n / N
            H += np.bincount(b0.ravel(), weights=(W * (1 - u)).ravel(), minlength=len(H))
            H += np.bincount(b1.ravel(), weights=(W * u).ravel(), minlength=len(H))
    return H


def nll(obs, H):
    """다항 음의 로그우도(관측 인원 obs, 예측 비율 H)"""
    H = np.maximum(H / H.sum(), 1e-12)
    return -float(np.sum(obs * np.log(H)))


def table(cmax, emax, conv, gi):
    k, p, q = conv[0], conv[1 + 2 * gi], conv[2 + 2 * gi]
    return np.floor(std_grid(cmax, emax, k, p, q) + 0.5).astype(int)


def feasible(points):
    """배점상 가능한 원점수 집합"""
    s = {0}
    for w in points:
        s |= {x + w for x in s}
    return sorted(s)
