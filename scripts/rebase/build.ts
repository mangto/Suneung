/**
 * 3단계: 실채점 척도 누백표·지원선 사본 만들기 → src/data/real/{cumul,units}.json (원본은 그대로)
 *
 *   npx vite-node scripts/rebase/build.ts [학생 수] [기본 모수 JSON] [앙상블 모수 JSON 배열]
 *
 * 누백표: 분석기 누백표(참값) × (같은 가상 학생들의 실채점 점수 분포 / 분석기 점수 분포) 비율(이웃 ±6지점 평활).
 *   - 가상 학생 모수는 분석기 누백표 상위 0.05~3%를 가장 잘 재현한 값(ρ=0.8, β=1.5: calib_top.ts),
 *     상위권 집중 표집(75%를 상위 꼬리에서)
 *   - 최상위권 판별(test_top.ts, 가상 세계 6개)에서 상위 3% 누백 오차 8.9%로 비교 방법 중 최소
 *     (현재 방식 9.8%, 앙상블 9.0%, 로그 평활 9.2%, 분석기 표 그대로 31%)
 *   - 앙상블 모수(세 번째 인자)를 주면 최상위권 환산식에 한해 비율 곡선을 평균
 * 지원선
 *   - 예상(50%): 같은 누백이 되는 점수로 옮김(새 점수 = 분석기 점수 + 두 표에서 그 누백 점수의 차)
 *   - 적정(80%)·소신(20%): 과거 5개년 입결의 해마다 변동폭(70% 누백의 로그 표준편차, 누백 구간별)으로 다시 잡음
 *     → 적정 누백 = 예상 누백 × e^(−0.8416σ), 소신 누백 = 예상 누백 × e^(+0.8416σ)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import type { CumulData, UnitRow } from '../../src/engine/types';
import { ANA, CUMUL, pctOf, population, simTables, TOP_NAMES, type Params } from './sim';

const N = +(process.argv[2] ?? 24000);
const BASE: Params = { rho: 0.8, beta: 1.5, n: N, seed: 2027, topW: 0.75, topMu: 2.3, topSd: 0.55, ...JSON.parse(process.argv[3] ?? '{}') };
const ENS: Partial<Params>[] = JSON.parse(process.argv[4] ?? '[]');
const H = 6; // 평활 반폭(지점 수)
const names = Object.keys(CUMUL.tables);
const pcts = CUMUL.pcts;
const t0 = Date.now();
const lap = (m: string) => console.log(m, ((Date.now() - t0) / 1000).toFixed(0) + 's');

type Tab = ReturnType<typeof simTables>;
const ratioOf = (A: Tab, O: Tab, n: string, sd: 'i' | 'm') =>
  O[n][sd].map((y, k) => { const z = A[n][sd][k]; return y === null || z === null || z === 0 ? null : y / z; });

const pop = population(BASE);
const sA = simTables(pop, 'a', names, pcts); lap('analyzer scale');
const sO = simTables(pop, 'o', names, pcts); lap('official scale');
const ens = ENS.map((e, i) => {
  const p = population({ ...BASE, ...e, n: Math.round(N * 0.6), seed: 3000 + i });
  const r = { A: simTables(p, 'a', TOP_NAMES, pcts), O: simTables(p, 'o', TOP_NAMES, pcts) };
  lap(`ensemble ${i + 1}/${ENS.length}`);
  return r;
});
const TOPSET = new Set(TOP_NAMES);

const win = (k: number): [number, number] => [Math.max(0, k - H), Math.min(pcts.length - 1, k + H)];
const tables: CumulData['tables'] = {};
for (const n of names) {
  tables[n] = {};
  for (const sd of ['i', 'm'] as const) {
    const a = CUMUL.tables[n][sd];
    if (!a) continue;
    const curves = [ratioOf(sA, sO, n, sd), ...(TOPSET.has(n) ? ens.map((e) => ratioOf(e.A, e.O, n, sd)) : [])];
    const r = curves[0].map((_, k) => { const v = curves.map((c) => c[k]).filter((x): x is number => x !== null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; });
    let prev = Infinity;
    tables[n][sd] = a.map((x, k) => {
      if (x === null) return null;
      const [lo, hi] = win(k);
      let s = 0, c = 0;
      for (let q = lo; q <= hi; q++) if (r[q] !== null) { s += r[q]!; c++; }
      const v = Math.min(prev, c ? x * (s / c) : x); // 내림차순 유지
      prev = v;
      return Math.round(v * 1e4) / 1e4;
    });
  }
}

// ---- 지원선 ----
const { i: pi, m: pm } = ANA.pop;
const blend = (t: CumulData['tables'][string], x: number) => {
  const a = t.i ? pctOf(t.i, pcts, x) : null, b = t.m ? pctOf(t.m, pcts, x) : null;
  return a !== null && b !== null ? (a * pi + b * pm) / (pi + pm) : a ?? b;
};
/** 혼합 누백이 target%가 되는 점수(이분법) */
const inv = (t: CumulData['tables'][string], target: number) => {
  const vals = [...(t.i ?? []), ...(t.m ?? [])].filter((v): v is number => v !== null);
  let lo = Math.min(...vals) - 50, hi = Math.max(...vals) + 50;
  for (let it = 0; it < 60; it++) {
    const mid = (lo + hi) / 2;
    const p = blend(t, mid);
    if (p === null) return null;
    if (p > target) lo = mid; else hi = mid; // 점수가 높을수록 누백(상위%)은 작음
  }
  return (lo + hi) / 2;
};

/** 과거 입결 변동폭: 70% 누백의 해마다 로그 변화(강건 표준편차)를 예상 누백 구간별로 → 로그 누백에서 선형 보간 */
const units = JSON.parse(readFileSync('src/data/units.json', 'utf8')) as UnitRow[];
const ok = (x: unknown): x is number => typeof x === 'number' && x > 0;
const BINS = [0, 0.3, 1, 3, 10, 30, 100];
const sigmaPts: [number, number][] = [];
for (let b = 0; b < BINS.length - 1; b++) {
  const e: number[] = [];
  const mids: number[] = [];
  for (const u of units) {
    const m = u[6];
    if (!ok(m) || m <= BINS[b] || m > BINS[b + 1]) continue;
    mids.push(Math.log(m));
    const v = u[9];
    for (let t = 0; t < v.length - 1; t++) if (ok(v[t]) && ok(v[t + 1])) e.push(Math.abs(Math.log(v[t]! / v[t + 1]!)));
  }
  if (e.length < 30) continue;
  e.sort((x, y) => x - y);
  sigmaPts.push([mids.reduce((s, x) => s + x, 0) / mids.length, e[e.length >> 1] / 0.6745]);
}
const sigmaAt = (nb: number) => {
  const x = Math.log(nb);
  if (x <= sigmaPts[0][0]) return sigmaPts[0][1];
  for (let i = 1; i < sigmaPts.length; i++) if (x <= sigmaPts[i][0]) {
    const [x0, y0] = sigmaPts[i - 1], [x1, y1] = sigmaPts[i];
    return y0 + (x - x0) / (x1 - x0) * (y1 - y0);
  }
  return sigmaPts[sigmaPts.length - 1][1];
};
console.log('과거 입결 변동폭 σ(예상 누백 → σ):', sigmaPts.map(([x, s]) => `${Math.exp(x).toFixed(2)}%→${s.toFixed(3)}`).join(', '));

const Z80 = 0.8416;
const moved: number[] = [];
let rebanded = 0;
const outUnits = units.map((u) => {
  const f = u[19];
  if (!CUMUL.tables[f] || !tables[f]) return u;
  const v = [...u] as unknown as (number | null | string | (number | null)[])[];
  const mid = u[3], m = u[6];
  if (typeof mid !== 'number' || !ok(m)) return u;
  const a = inv(CUMUL.tables[f], m), o = inv(tables[f], m);
  if (a === null || o === null) return u;
  const midNew = mid + (o - a);
  moved.push(o - a);
  v[3] = Math.round(midNew * 1e5) / 1e5;
  const s = sigmaAt(m);
  const nbHi = m * Math.exp(-Z80 * s), nbLo = m * Math.exp(Z80 * s);
  const sh = inv(tables[f], nbHi), sl = inv(tables[f], nbLo);
  if (sh !== null && sl !== null) {
    v[2] = Math.round((midNew + (sh - o)) * 1e5) / 1e5;
    v[4] = Math.round((midNew + (sl - o)) * 1e5) / 1e5;
    v[5] = Math.round(nbHi * 1e5) / 1e5;
    v[7] = Math.round(nbLo * 1e5) / 1e5;
    rebanded++;
  }
  return v as unknown as UnitRow;
});
writeFileSync('src/data/real/cumul.json', JSON.stringify({ pcts, tables }));
writeFileSync('src/data/real/units.json', JSON.stringify(outUnits));
const abs = moved.map(Math.abs).sort((x, y) => x - y);
console.log(`예상점수 ${moved.length}개 이동: 평균 ${(moved.reduce((s, x) => s + x, 0) / moved.length).toFixed(2)}점, |이동| 중앙 ${abs[abs.length >> 1].toFixed(2)} · 90% ${abs[Math.floor(abs.length * 0.9)].toFixed(2)} · 최대 ${abs[abs.length - 1].toFixed(2)} / 적정·소신 다시 잡음 ${rebanded}개`);
lap('wrote src/data/real/cumul.json, units.json');
