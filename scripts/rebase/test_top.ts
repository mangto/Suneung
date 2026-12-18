/**
 * 최상위권 판별: 누백표를 실채점 척도로 옮기는 방법을 상위 0.05~3%에서 비교(참값을 아는 가상 세계).
 *
 *   npx vite-node scripts/rebase/test_top.ts <기본 모수 JSON> <앙상블 모수 JSON 배열> [학생 수]
 *
 * 세계: 기본 모수에서 ρ·ν(꼬리 의존)·β·영어 상관·이과 비율을 바꾼 6개. 참값 표는 학생 수 2배·상위권 집중 표집.
 * 방법
 *  K0 분석기 누백표 그대로
 *  K6 현재 방식(가우스 ρ=.85, 상위권 표집 약함, 비율 보정 + 지점 평활)
 *  T1 최상위 보정 모수 + 상위권 집중 표집, 비율 보정 + 지점 평활
 *  T2 T1 + 로그 % 평활(상위일수록 좁은 창)
 *  T3 여러 그럴듯한 모수의 비율 곡선 평균(앙상블) + 로그 % 평활
 *  T4 개인 이동량: 분석기 점수가 그 지점 근처인 가상 학생들의 (실채점 − 분석기) 평균을 더함
 */
import { CUMUL, nbError, population, scores, engineA, engineO, topQuantiles, TOP_NAMES, TOP_P, type Params, type Student } from './sim';

const pcts = CUMUL.pcts;
const names = TOP_NAMES;
const BASE: Params = { rho: 0.85, beta: 1.5, n: 8000, seed: 1, ...JSON.parse(process.argv[2] ?? '{}') };
const ENS: Partial<Params>[] = JSON.parse(process.argv[3] ?? '[]');
const N = +(process.argv[4] ?? 10000);
const TOP: Partial<Params> = { topW: 0.75, topMu: 2.3, topSd: 0.55 };
type Tab = Record<string, Record<'i' | 'm', (number | null)[]>>;
type Run = { A: Tab; O: Tab; sA: Float64Array[]; sO: Float64Array[]; pop: Student[] };

function run(P: Params): Run {
  const pop = population(P);
  const sA = pop.map((s) => scores(engineA, s.a, names));
  const sO = pop.map((s) => scores(engineO!, s.o, names));
  const tab = (S: Float64Array[]) => {
    const o: Tab = {};
    names.forEach((n, k) => {
      o[n] = { i: [], m: [] };
      for (const sd of ['i', 'm'] as const) {
        const idx = pop.map((_, q) => q).filter((q) => pop[q].side === sd);
        o[n][sd] = topQuantiles(idx.map((q) => S[q][k]), idx.map((q) => pop[q].w), pcts);
      }
    });
    return o;
  };
  return { A: tab(sA), O: tab(sO), sA, sO, pop };
}

const ratio = (r: Run, n: string, sd: 'i' | 'm') => r.O[n][sd].map((y, k) => { const z = r.A[n][sd][k]; return y === null || z === null || z === 0 ? null : y / z; });
function applyRatio(tA: Tab, curves: (n: string, sd: 'i' | 'm') => (number | null)[], win: (k: number) => [number, number]): Tab {
  const o: Tab = {};
  for (const n of names) {
    o[n] = { i: [], m: [] };
    for (const sd of ['i', 'm'] as const) {
      const r = curves(n, sd);
      let prev = Infinity;
      o[n][sd] = tA[n][sd].map((x, k) => {
        if (x === null) return x;
        const [a, b] = win(k);
        let s = 0, c = 0;
        for (let q = a; q <= b; q++) if (r[q] !== null && r[q] !== undefined) { s += r[q]!; c++; }
        const v = Math.min(prev, c ? x * (s / c) : x);
        prev = v;
        return v;
      });
    }
  }
  return o;
}
const idxWin = (h: number) => (k: number): [number, number] => [Math.max(0, k - h), Math.min(pcts.length - 1, k + h)];
const logWin = (f: number) => (k: number): [number, number] => {
  const p = Math.max(pcts[k], 0.01);
  let a = k, b = k;
  while (a > 0 && Math.max(pcts[a - 1], 0.01) >= p / f) a--;
  while (b < pcts.length - 1 && pcts[b + 1] <= p * f) b++;
  return [a, b];
};
function shiftMethod(tA: Tab, r: Run): Tab {
  const o: Tab = {};
  names.forEach((n, k) => {
    o[n] = { i: [], m: [] };
    for (const sd of ['i', 'm'] as const) {
      const idx = r.pop.map((_, q) => q).filter((q) => r.pop[q].side === sd && Number.isFinite(r.sA[q][k]) && Number.isFinite(r.sO[q][k]));
      idx.sort((p, q) => r.sA[q][k] - r.sA[p][k]);
      const W = idx.reduce((s, q) => s + r.pop[q].w, 0);
      const pos: number[] = [];
      let acc = 0;
      for (const q of idx) { pos.push((acc + r.pop[q].w / 2) / W * 100); acc += r.pop[q].w; }
      let prev = Infinity;
      o[n][sd] = tA[n][sd].map((x, j) => {
        if (x === null) return x;
        const p = Math.max(pcts[j], 0.01);
        let s = 0, c = 0;
        for (let t = 0; t < idx.length; t++) if (pos[t] >= p / 1.25 && pos[t] <= p * 1.25) { const q = idx[t]; s += r.pop[q].w * (r.sO[q][k] - r.sA[q][k]); c += r.pop[q].w; }
        const v = Math.min(prev, c ? x + s / c : x);
        prev = v;
        return v;
      });
    }
  });
  return o;
}

const t0 = Date.now();
const lap = (m: string) => console.log(m, ((Date.now() - t0) / 1000).toFixed(0) + 's');
const old = run({ rho: 0.85, beta: 1.5, n: N, seed: 11 });
lap('K6 base');
const tuned = run({ ...BASE, ...TOP, n: N, seed: 12 });
lap('T1 base');
const ens = ENS.map((e, i) => run({ ...BASE, ...TOP, ...e, n: Math.round(N / 2), seed: 20 + i }));
lap('ensemble');
const methods: Record<string, (tA: Tab) => Tab> = {
  'K0 분석기 누백표 그대로': (tA) => tA,
  'K6 현재 방식': (tA) => applyRatio(tA, (n, sd) => ratio(old, n, sd), idxWin(6)),
  'T1 최상위 보정+집중 표집': (tA) => applyRatio(tA, (n, sd) => ratio(tuned, n, sd), idxWin(6)),
  'T2 T1+로그 평활': (tA) => applyRatio(tA, (n, sd) => ratio(tuned, n, sd), logWin(1.3)),
  'T3 앙상블+로그 평활': (tA) => applyRatio(tA, (n, sd) => {
    const cs = [tuned, ...ens].map((r) => ratio(r, n, sd));
    return cs[0].map((_, k) => { const v = cs.map((c) => c[k]).filter((x): x is number => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; });
  }, logWin(1.3)),
  'T4 개인 이동량': (tA) => shiftMethod(tA, tuned),
};
const worlds: [string, Partial<Params>][] = [
  ['기본 모수', {}],
  ['ρ −0.07', { rho: BASE.rho - 0.07 }],
  ['ρ +0.05', { rho: Math.min(0.97, BASE.rho + 0.05) }],
  ['꼬리 의존 강함(ν=3)', { nu: 3 }],
  ['꼬리 의존 없음(가우스)', { nu: undefined }],
  ['β×2·영어 상관 .6·이과 1.3배', { beta: BASE.beta * 2, rhoE: 0.6, iShare: 0.15 }],
];
const agg: Record<string, number[][]> = {};
for (const [wn, wp] of worlds) {
  const tr = run({ ...BASE, ...TOP, ...wp, n: N * 2, seed: 100 + worlds.findIndex((w) => w[0] === wn) });
  const line: string[] = [];
  for (const [mn, f] of Object.entries(methods)) {
    const pred = f(tr.A);
    const es: number[] = [], e1: number[] = [];
    for (const n of names) for (const sd of ['i', 'm'] as const) {
      if (!CUMUL.tables[n][sd]) continue;
      const e = nbError(tr.O[n][sd], pred[n][sd], pcts, TOP_P);
      es.push(...e); e1.push(...e.slice(0, 9));
    }
    const m = es.reduce((s, x) => s + x, 0) / es.length, m1 = e1.reduce((s, x) => s + x, 0) / e1.length;
    (agg[mn] ??= []).push([m, m1]);
    line.push(`${mn.split(' ')[0]} ${(m * 100).toFixed(1)}%`);
  }
  console.log(`[${wn}]`, line.join('  '));
  lap('');
}
console.log('\n최상위권 누백 상대오차 평균(상위 3% 이내 / 1% 이내)');
for (const mn of Object.keys(methods)) {
  const a = agg[mn].reduce((s, x) => s + x[0], 0) / agg[mn].length, b = agg[mn].reduce((s, x) => s + x[1], 0) / agg[mn].length;
  const worst = Math.max(...agg[mn].map((x) => x[0]));
  console.log(`  ${mn.padEnd(20)} ${(a * 100).toFixed(2)}%  /  ${(b * 100).toFixed(2)}%   (최악 세계 ${(worst * 100).toFixed(1)}%)`);
}
