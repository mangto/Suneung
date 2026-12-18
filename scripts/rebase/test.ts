/**
 * 2단계: 누백표를 실채점 척도로 옮기는 방법 비교(참값을 아는 가상 세계에서).
 * 세계마다 모형 가정(ρ, β, 이과 비율, 언매 비율)을 바꿔 '참 분석기 표'와 '참 실채점 표'를 만들고,
 * 각 방법이 참 분석기 표 + 기본 모형만 보고 참 실채점 표를 얼마나 맞히는지 누백 오차로 잼.
 */
import { CUMUL, nbError, population, simTables, type Params } from './sim';
const names = Object.keys(CUMUL.tables).filter((_, i) => i % 8 === 3);
const pcts = CUMUL.pcts;
const N = +(process.argv[2] ?? 3000);
const BASE: Params = { rho: 0.85, beta: 1.5, n: N, seed: 101 };
const worlds: [string, Params][] = [
  ['기본과 같은 가정', { ...BASE, seed: 202 }],
  ['ρ 0.75', { ...BASE, rho: 0.75, seed: 203 }],
  ['ρ 0.93', { ...BASE, rho: 0.93, seed: 204 }],
  ['β 0.5', { ...BASE, beta: 0.5, seed: 205 }],
  ['이과 1.4배·언매 35%', { ...BASE, iShare: 0.163, unmae: 0.35, seed: 206 }],
];
type T = ReturnType<typeof simTables>;
const sub = (a: T, b: T, c: T, mul = false): T => {
  const o: T = {};
  for (const n of names) {
    o[n] = { i: [], m: [] };
    for (const sd of ['i', 'm'] as const) o[n][sd] = a[n][sd].map((x, k) => {
      const y = b[n][sd][k], z = c[n][sd][k];
      if (x === null || y === null || z === null) return x;
      return mul ? x * (y / z) : x + y - z;
    });
  }
  return o;
};
/** 차이(또는 비율) 곡선을 이웃 지점 평균으로 매끄럽게(꼬리 잡음 감소) */
const smooth = (a: T, b: T, c: T, mul: boolean, h = 6): T => {
  const o: T = {};
  for (const n of names) {
    o[n] = { i: [], m: [] };
    for (const sd of ['i', 'm'] as const) {
      const d = b[n][sd].map((y, k) => { const z = c[n][sd][k]; return y === null || z === null ? null : mul ? y / z : y - z; });
      o[n][sd] = a[n][sd].map((x, k) => {
        if (x === null) return x;
        let s = 0, c2 = 0;
        for (let q = Math.max(0, k - h); q <= Math.min(d.length - 1, k + h); q++) if (d[q] !== null) { s += d[q]!; c2++; }
        if (!c2) return x;
        return mul ? x * (s / c2) : x + s / c2;
      });
    }
  }
  return o;
};
const basePop = population(BASE), baseCo = population({ ...BASE, rho: 0.99 });
const bA = simTables(basePop, 'a', names, pcts), bO = simTables(basePop, 'o', names, pcts);
const cA = simTables(baseCo, 'a', names, pcts), cO = simTables(baseCo, 'o', names, pcts);
const methods: Record<string, (tA: T) => T> = {
  'K0 분석기 누백표 그대로': (tA) => tA,
  'K1 순수 시뮬레이션': () => bO,
  'K2 차이 보정(코풀라 ρ=.85)': (tA) => sub(tA, bO, bA),
  'K3 차이 보정(완전 상관)': (tA) => sub(tA, cO, cA),
  'K4 비율 보정(코풀라)': (tA) => sub(tA, bO, bA, true),
  'K5 차이 보정+평활': (tA) => smooth(tA, bO, bA, false),
  'K6 비율 보정+평활': (tA) => smooth(tA, bO, bA, true),
};
const agg: Record<string, number[]> = {}, aggTop: Record<string, number[]> = {};
for (const [wn, wp] of worlds) {
  const pop = population(wp);
  const tA = simTables(pop, 'a', names, pcts), tO = simTables(pop, 'o', names, pcts);
  const line: string[] = [];
  for (const [mn, f] of Object.entries(methods)) {
    const pred = f(tA);
    const es: number[] = [], top: number[] = [];
    for (const n of names) for (const sd of ['i', 'm'] as const) { const e = nbError(tO[n][sd], pred[n][sd], pcts); es.push(...e); top.push(...e.slice(0, 6)); }
    const m = es.reduce((s, x) => s + x, 0) / es.length, t = top.reduce((s, x) => s + x, 0) / top.length;
    (agg[mn] ??= []).push(m); (aggTop[mn] ??= []).push(t);
    line.push(`${mn.split(' ')[0]} ${(m * 100).toFixed(1)}%`);
  }
  console.log(`[${wn}]`, line.join('  '));
}
console.log('\n평균 누백 상대오차(전체 / 상위 3% 이내)');
for (const mn of Object.keys(methods)) {
  const a = agg[mn].reduce((s, x) => s + x, 0) / agg[mn].length, t = aggTop[mn].reduce((s, x) => s + x, 0) / aggTop[mn].length;
  console.log(`  ${mn.padEnd(24)} ${(a * 100).toFixed(2)}%  /  ${(t * 100).toFixed(2)}%`);
}
