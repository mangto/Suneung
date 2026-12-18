/**
 * 가상 응시 집단 시뮬레이션: 같은 학생을 분석기(가채점) 척도와 실채점 척도로 동시에 채점(공통 난수)
 * → 환산식별 환산총점 분포(누백표)를 두 척도에서 계산.
 *
 * 학생 모형(가우스 코풀라): 공통 실력 g ~ N(0,1), 과목 실력 x = ρ·g + √(1-ρ²)·ε.
 *  - 집단: 이과(미적/기하 + 과탐2, 분석기 '수학(이과)' 인원) / 그 외. 실력이 높을수록 이과·미기 확률↑(기울기 β)
 *  - 과목 점수: 그 과목 응시자 안에서 x 순위(상위 %) → 분석기 누적표 / 평가원 도수분포의 같은 위치 표점
 *    (수학은 선택과목 안 순위 → 분석기 선택과목 표점 → 수학 전체 누적 위치 → 공식 표점)
 *  - 상위권 꼬리를 위해 g를 중요도 표집(가중치로 보정)
 */
import { readFileSync } from 'node:fs';
import { Engine } from '../../src/engine/analyzer';
import type { AnalyzerData, ConvData, CumulData, StudentScores } from '../../src/engine/types';

const j = <T>(p: string): T => JSON.parse(readFileSync(p, 'utf8'));
type Cum = Record<string, Record<string, [number, number]>>;
export interface Src { off: Record<string, Record<string, number>>; ana_cum: Cum; pop: Record<string, number> }

export const SRC = j<Src>('data/rebase-src.json');
export const ANA = j<AnalyzerData>('src/data/analyzer.json');
export const CUMUL = j<CumulData>('src/data/cumul.json');
const CONV_A = j<ConvData>('src/data/conv.json');
export const engineA = new Engine(ANA, CONV_A, CUMUL);
export const engineO = (() => {
  try { return new Engine(j<AnalyzerData>('src/data/real/analyzer.json'), j<ConvData>('src/data/real/conv.json'), CUMUL); }
  catch { return null; }
})();
for (const e of [engineA, engineO]) if (e) e.cumulPct = () => null; // 시뮬레이션 중엔 누백 계산 생략

export const SCI = ['물리학 Ⅰ', '화학 Ⅰ', '생명과학 Ⅰ', '지구과학 Ⅰ', '물리학 Ⅱ', '화학 Ⅱ', '생명과학 Ⅱ', '지구과학 Ⅱ'];
export const SOC = ['생활과 윤리', '윤리와 사상', '한국지리', '세계지리', '동아시아사', '세계사', '경제', '정치와 법', '사회·문화'];
const nk = (s: string) => s.replace(/ /g, '');

// ---------- 난수 ----------
export function rng(seed: number) {
  let a = seed >>> 0;
  const u = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const n = () => Math.sqrt(-2 * Math.log(u() + 1e-300)) * Math.cos(2 * Math.PI * u());
  return { u, n };
}
const phi = (x: number) => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
const sig = (x: number) => 1 / (1 + Math.exp(-x));

// ---------- 누적 위치 ↔ 표점 ----------
/** 표점 → [위 비율, 이상 비율](%) */
type Iv = Map<number, [number, number]>;
function ivFromCum(c: Record<string, [number, number]>, col: 0 | 1, grade = false): Iv {
  // 표점은 높을수록, 등급(영어·한국사)은 낮을수록 위
  const ks = Object.keys(c).map(Number).sort((a, b) => (grade ? a - b : b - a));
  const m: Iv = new Map();
  let above = 0;
  for (const k of ks) {
    const v = Math.max(c[String(k)][col], above);
    m.set(k, [above, v]);
    above = v;
  }
  return m;
}
function ivFromCounts(d: Record<string, number>): Iv {
  const ks = Object.keys(d).map(Number).sort((a, b) => b - a);
  const n = ks.reduce((s, k) => s + d[String(k)], 0);
  const m: Iv = new Map();
  let acc = 0;
  for (const k of ks) { const c = d[String(k)]; m.set(k, [acc / n * 100, (acc + c) / n * 100]); acc += c; }
  return m;
}
/** 상위 u% → 표점과 그 구간 안 상대 위치 */
function place(iv: Iv, u: number): [number, number] {
  let last: [number, [number, number]] | null = null;
  for (const [k, [lo, hi]] of iv) {
    if (hi <= lo) continue;
    last = [k, [lo, hi]];
    if (u <= hi) return [k, Math.min(1, Math.max(0, (u - lo) / (hi - lo)))];
  }
  return [last![0], 1];
}

const C = SRC.ana_cum;
const IV = {
  aKor: ivFromCum(C['국어'], 0),
  aMath: ivFromCum(C['수학'], 0),
  aSel: { 미적: ivFromCum(C['수학(미적)'], 1), 기하: ivFromCum(C['수학(기하)'], 1), 확통: ivFromCum(C['수학(확통)'], 1) } as Record<string, Iv>,
  aEng: ivFromCum(C['영어'], 0, true),
  aHist: ivFromCum(C['한국사'], 0, true),
  aTam: Object.fromEntries([...SCI, ...SOC].map((s) => [s, ivFromCum(C[nk(s)], 0)])) as Record<string, Iv>,
  oKor: ivFromCounts(SRC.off['국어']),
  oMath: ivFromCounts(SRC.off['수학']),
  oTam: Object.fromEntries([...SCI, ...SOC].map((s) => [s, ivFromCounts(SRC.off[nk(s)])])) as Record<string, Iv>,
};

// ---------- 과년도 척도(검증용, data/y<연도>/dist.json 이 있을 때) ----------
type YDist = Record<string, Record<string, [number, number, number]>>;
export const YEAR = process.env.REBASE_YEAR ?? '202511';
const YD: YDist | null = (() => { try { return j<YDist>(`data/y${YEAR}/dist.json`); } catch { return null; } })();
const ivY = (k: string): Iv | null => {
  if (!YD?.[k]) return null;
  const c: Record<string, [number, number]> = {};
  for (const [s, v] of Object.entries(YD[k])) c[s] = [v[2], v[2]];
  return ivFromCum(c, 0);
};
const IVP = YD ? { kor: ivY('국어')!, math: ivY('수학')!, tam: Object.fromEntries([...SCI, ...SOC].map((s) => [s, ivY(s)])) as Record<string, Iv | null> } : null;

// ---------- 모형 ----------
export interface Params {
  rho: number; // 과목 간 공통 실력 비중
  beta: number; // 실력 → 이과·미기 선택 기울기
  n: number; // 학생 수
  seed: number;
  iShare?: number; // 이과 비율(기본: 분석기 인원)
  unmae?: number; // 언매 비율
  nu?: number; // t-코풀라 자유도(작을수록 최상위권이 여러 과목에서 함께 최상위 — 꼬리 의존). 없으면 가우스
  rhoT?: number; // 탐구 과목의 공통 실력 비중(기본 rho)
  rhoE?: number; // 영어·한국사(절대평가)의 공통 실력 비중(기본 rho)
  topW?: number; // 중요도 표집에서 상위 꼬리 몫(기본 0.5)
  topMu?: number; // 상위 꼬리 표집 중심(기본 1.9)
  topSd?: number; // 상위 꼬리 표집 폭(기본 0.6)
}
export interface Student { w: number; side: 'i' | 'm'; a: StudentScores; o: StudentScores; p?: StudentScores }

/** 평균이 목표 비율이 되도록 로지스틱 절편을 맞춤 */
function intercept(gs: number[], ws: number[], beta: number, target: number) {
  let lo = -20, hi = 20;
  const W = ws.reduce((s, x) => s + x, 0);
  for (let it = 0; it < 60; it++) {
    const mid = (lo + hi) / 2;
    let p = 0;
    for (let i = 0; i < gs.length; i++) p += ws[i] * sig(mid + beta * gs[i]);
    if (p / W > target) hi = mid; else lo = mid;
  }
  return (lo + hi) / 2;
}

/** 가중 순위 → 상위 % (동점 없음: 연속 실력) */
function topPct(idx: number[], x: number[], w: number[]): Map<number, number> {
  const o = [...idx].sort((p, q) => x[q] - x[p]);
  const W = o.reduce((s, i) => s + w[i], 0);
  const m = new Map<number, number>();
  let acc = 0;
  for (const i of o) { m.set(i, (acc + w[i] / 2) / W * 100); acc += w[i]; }
  return m;
}

function pickWeighted(r: ReturnType<typeof rng>, items: string[], wts: number[], exclude?: string) {
  let tot = 0;
  for (let i = 0; i < items.length; i++) if (items[i] !== exclude) tot += wts[i];
  let t = r.u() * tot;
  for (let i = 0; i < items.length; i++) {
    if (items[i] === exclude) continue;
    t -= wts[i];
    if (t <= 0) return items[i];
  }
  return items.find((x) => x !== exclude)!;
}

export function population(P: Params): Student[] {
  const r = rng(P.seed);
  const N = P.n;
  // 중요도 표집: (1-topW)는 N(0,1), topW는 상위 꼬리 N(topMu, topSd²) — 가중치로 원래 분포 복원
  const tw = P.topW ?? 0.5, tm = P.topMu ?? 1.9, ts = P.topSd ?? 0.6;
  const g: number[] = [], w: number[] = [];
  for (let i = 0; i < N; i++) {
    const x = r.u() >= tw ? r.n() : tm + ts * r.n();
    const q = (1 - tw) * phi(x) + tw * phi((x - tm) / ts) / ts;
    g.push(x); w.push(phi(x) / q);
  }
  // t-코풀라: 학생마다 공통 배율 √(ν/χ²_ν)를 모든 과목 잠재 실력에 곱함(순위만 쓰므로 주변분포는 그대로)
  const scale = g.map(() => {
    if (!P.nu) return 1;
    let c = 0;
    for (let k = 0; k < P.nu; k++) { const z = r.n(); c += z * z; }
    return Math.sqrt(P.nu / c);
  });
  const pop = SRC.pop;
  const iShare = P.iShare ?? pop['수학(이과)'] / (pop['수학(이과)'] + pop['수학(문과)']);
  const miki = pop['수학(미기)'] / (pop['수학(미기)'] + pop['수학(확통)']);
  const gihaShare = pop['수학(기하)'] / pop['수학(미기)'];
  const unmae = P.unmae ?? pop['국어(언매)'] / pop['국어'];
  const bi = intercept(g, w, P.beta, iShare);
  const side: ('i' | 'm')[] = g.map((x) => (r.u() < sig(bi + P.beta * x) ? 'i' : 'm'));
  // 그 외 집단의 미기 비율 = (전체 미기 - 이과) / 그 외
  const mIdx = g.map((_, i) => i).filter((i) => side[i] === 'm');
  const mikiM = Math.max(0.01, (miki - iShare) / (1 - iShare));
  const bm = intercept(mIdx.map((i) => g[i]), mIdx.map((i) => w[i]), P.beta, mikiM);
  const msel: string[] = g.map((x, i) => {
    const isMiki = side[i] === 'i' || r.u() < sig(bm + P.beta * x);
    return isMiki ? (r.u() < gihaShare ? '기하' : '미적') : '확통';
  });
  const bk = intercept(g, w, 0.5, unmae);
  const ksel = g.map((x) => (r.u() < sig(bk + 0.5 * x) ? '언매' : '화작'));
  // 탐구 두 과목: 이과는 과탐만, 그 외는 (전체 - 이과 몫) 비율로
  const sciN = SCI.map((s) => pop[nk(s)]), socN = SOC.map((s) => pop[nk(s)]);
  const iTot = iShare * (pop['수학(이과)'] + pop['수학(문과)']) * 2;
  const sciSum = sciN.reduce((a, b) => a + b, 0);
  const sciLeft = sciN.map((c) => Math.max(0, c - (c / sciSum) * iTot));
  const allT = [...SCI, ...SOC], allW = [...sciLeft, ...socN];
  const tams: [string, string][] = side.map((sd) => {
    const items = sd === 'i' ? SCI : allT, wts = sd === 'i' ? sciN : allW;
    const t1 = pickWeighted(r, items, wts);
    return [t1, pickWeighted(r, items, wts, t1)];
  });
  // 과목 실력
  const lat = (i: number, rho = P.rho) => scale[i] * (rho * g[i] + Math.sqrt(1 - rho * rho) * r.n());
  const rT = P.rhoT ?? P.rho, rE = P.rhoE ?? P.rho;
  const xk = g.map((_, i) => lat(i)), xm = g.map((_, i) => lat(i)), xe = g.map((_, i) => lat(i, rE)), xh = g.map((_, i) => lat(i, rE));
  const xt = g.map((_, i) => [lat(i, rT), lat(i, rT)]);
  const all = g.map((_, i) => i);
  const uK = topPct(all, xk, w), uE = topPct(all, xe, w), uH = topPct(all, xh, w);
  const uSel = new Map<number, number>();
  for (const s of ['미적', '기하', '확통']) {
    const idx = all.filter((i) => msel[i] === s);
    for (const [i, u] of topPct(idx, xm, w)) uSel.set(i, u);
  }
  const uT: Map<number, number>[] = [new Map(), new Map()];
  for (const s of allT) {
    const pairs: [number, number][] = [];
    for (const i of all) for (const k of [0, 1]) if (tams[i][k] === s) pairs.push([i, k]);
    const key = pairs.map((_, q) => q);
    const xx = pairs.map(([i, k]) => xt[i][k]), ww = pairs.map(([i]) => w[i]);
    for (const [q, u] of topPct(key, xx, ww)) uT[pairs[q][1]].set(pairs[q][0], u);
  }
  const out: Student[] = [];
  for (const i of all) {
    const ka = place(IV.aKor, uK.get(i)!)[0], ko = place(IV.oKor, uK.get(i)!)[0];
    const [ma, fr] = place(IV.aSel[msel[i]], uSel.get(i)!);
    const [lo, hi] = IV.aMath.get(ma) ?? [0, 0];
    const mo = place(IV.oMath, lo + fr * (hi - lo))[0];
    const eng = place(IV.aEng, uE.get(i)!)[0], hist = place(IV.aHist, uH.get(i)!)[0];
    const ta = tams[i].map((s, k) => ({ subject: s, std: place(IV.aTam[s], uT[k].get(i)!)[0] }));
    const to = tams[i].map((s, k) => ({ subject: s, std: place(IV.oTam[s], uT[k].get(i)!)[0] }));
    const base = { eng, hist };
    const p: StudentScores | undefined = IVP ? {
      ...base,
      kor: { sel: ksel[i] as never, std: place(IVP.kor, uK.get(i)!)[0] },
      math: { sel: msel[i] as never, std: place(IVP.math, lo + fr * (hi - lo))[0] },
      tam: tams[i].map((s, k) => ({ subject: s, std: IVP.tam[s] ? place(IVP.tam[s]!, uT[k].get(i)!)[0] : to[k].std })),
    } : undefined;
    out.push({
      p, w: w[i], side: side[i],
      a: { ...base, kor: { sel: ksel[i] as never, std: ka }, math: { sel: msel[i] as never, std: ma }, tam: ta },
      o: { ...base, kor: { sel: ksel[i] as never, std: ko }, math: { sel: msel[i] as never, std: mo }, tam: to },
    });
  }
  return out;
}

/** 학생별 환산총점(수능+기본 내신) — names 순서, 계산 불가는 NaN */
export function scores(e: Engine, st: StudentScores, names: string[]): Float64Array {
  const run = e.run(st);
  const v = new Float64Array(names.length);
  for (let k = 0; k < names.length; k++) {
    const f = run.formula(names[k]);
    v[k] = f.score ?? NaN;
  }
  return v;
}

/** 가중 분위: 상위 p% 지점의 점수 */
export function topQuantiles(vals: number[], ws: number[], pcts: number[]): (number | null)[] {
  const o = vals.map((_, i) => i).filter((i) => Number.isFinite(vals[i])).sort((a, b) => vals[b] - vals[a]);
  if (o.length < 20) return pcts.map(() => null);
  const W = o.reduce((s, i) => s + ws[i], 0);
  const cum: number[] = [];
  let acc = 0;
  for (const i of o) { cum.push((acc + ws[i] / 2) / W * 100); acc += ws[i]; }
  return pcts.map((p) => {
    if (p <= cum[0]) return vals[o[0]];
    let lo = 0, hi = cum.length - 1;
    if (p >= cum[hi]) return vals[o[hi]];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= p) lo = m; else hi = m; }
    const t = (p - cum[lo]) / (cum[hi] - cum[lo]);
    return vals[o[lo]] + t * (vals[o[hi]] - vals[o[lo]]);
  });
}

/** 집단(이과/그 외)별 환산식 누백표: tables[name][side] = 상위 pcts% 점수 */
export function simTables(pop: Student[], which: 'a' | 'o', names: string[], pcts: number[]) {
  const e = which === 'a' ? engineA : engineO!;
  const S = pop.map((s) => scores(e, s[which], names));
  const out: Record<string, { i: (number | null)[]; m: (number | null)[] }> = {};
  for (let k = 0; k < names.length; k++) {
    const t: Record<string, (number | null)[]> = {};
    for (const sd of ['i', 'm'] as const) {
      const idx = pop.map((_, q) => q).filter((q) => pop[q].side === sd);
      t[sd] = topQuantiles(idx.map((q) => S[q][k]), idx.map((q) => pop[q].w), pcts);
    }
    out[names[k]] = t as { i: (number | null)[]; m: (number | null)[] };
  }
  return out;
}

// ---------- 누백 오차 ----------
/** 누백표(점수 내림차순)에서 점수 x의 상위 % (선형 보간) */
export function pctOf(arr: (number | null)[], pcts: number[], x: number): number | null {
  let prev: [number, number] | null = null;
  for (let k = 0; k < arr.length; k++) {
    const v = arr[k];
    if (v === null) continue;
    if (x >= v) {
      if (!prev) return pcts[k];
      const [pp, pv] = prev;
      return pv === v ? pcts[k] : pp + (pv - x) / (pv - v) * (pcts[k] - pp);
    }
    prev = [pcts[k], v];
  }
  return prev ? prev[0] : null;
}
export const EVAL_P = [0.1, 0.3, 0.5, 1, 2, 3, 5, 7, 10, 15, 20, 30, 40, 50, 60];
/** 최상위권 판별 지점(상위 %) */
export const TOP_P = [0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.7, 1, 1.5, 2, 3];
/** 최상위권 모집단위(예상 누백 5% 이내)에 쓰이는 환산식 */
export const TOP_NAMES = (() => {
  const U = j<(string | number | null)[][]>('src/data/units.json');
  return [...new Set(U.filter((u) => typeof u[6] === 'number' && (u[6] as number) <= 5).map((u) => u[19] as string))].filter((n) => CUMUL.tables[n]);
})();
/** 예측 표 pred의 각 지점 점수를 참값 표 truth에서 읽은 누백과 원래 % 의 차이 */
export function nbError(truth: (number | null)[], pred: (number | null)[], pcts: number[], at = EVAL_P) {
  const errs: number[] = [];
  for (const p of at) {
    const k = pcts.findIndex((x) => Math.abs(x - p) < 1e-9);
    const v = pred[k];
    if (k < 0 || v === null) continue;
    const q = pctOf(truth, pcts, v);
    if (q !== null) errs.push(at === EVAL_P ? Math.abs(q - p) / Math.max(p, 1) : Math.abs(q - p) / p); // 상대 오차(기본 판별은 1% 미만에서 %p)
  }
  return errs;
}
