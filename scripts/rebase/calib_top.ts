/**
 * 최상위권 판별: 분석기 척도 시뮬레이션이 분석기 누백표(참값)의 상위 0.05~3% 구간을
 * 얼마나 재현하는지(최상위권 환산식만, 상대 누백 오차)로 모형 모수를 고름.
 */
import { CUMUL, nbError, population, simTables, TOP_NAMES, TOP_P, type Params } from './sim';
const pcts = CUMUL.pcts;
const N = +(process.argv[2] ?? 8000);
const TOP: Partial<Params> = { topW: 0.75, topMu: 2.3, topSd: 0.55 };
let grid: Partial<Params>[] = [];
for (const rho of [0.8, 0.85, 0.9]) for (const nu of [0, 8, 4]) for (const beta of [1.5, 3]) grid.push({ rho, nu: nu || undefined, beta });
grid.push({ rho: 0.85, beta: 1.5, rhoE: 0.65 }, { rho: 0.85, beta: 1.5, rhoT: 0.75 }, { rho: 0.85, nu: 8, beta: 1.5, rhoE: 0.65 });
if (process.argv[3]) grid = JSON.parse(process.argv[3]);
console.log('top formulas', TOP_NAMES.length);
const res: { p: Partial<Params>; e: number; e1: number }[] = [];
for (const g of grid) {
  const t0 = Date.now();
  const pop = population({ rho: 0.85, beta: 1.5, n: N, seed: 7, ...TOP, ...g } as Params);
  const sim = simTables(pop, 'a', TOP_NAMES, pcts);
  const es: number[] = [], e1: number[] = [];
  for (const nm of TOP_NAMES) for (const sd of ['i', 'm'] as const) {
    const tr = CUMUL.tables[nm][sd]; if (!tr) continue;
    const e = nbError(tr, sim[nm][sd], pcts, TOP_P);
    es.push(...e); e1.push(...e.slice(0, 9));
  }
  const m = es.reduce((s, x) => s + x, 0) / es.length, m1 = e1.reduce((s, x) => s + x, 0) / e1.length;
  res.push({ p: g, e: m, e1: m1 });
  console.log(JSON.stringify(g), `상위3% ${(m * 100).toFixed(1)}%  상위1% ${(m1 * 100).toFixed(1)}%  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
res.sort((a, b) => a.e - b.e);
console.log('BEST', res.slice(0, 4).map((r) => JSON.stringify(r.p) + ' ' + (r.e * 100).toFixed(1)).join(' | '));
