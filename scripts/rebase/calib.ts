/** 1단계: 분석기 척도 시뮬레이션이 분석기 누백표(참값)를 얼마나 재현하는지로 모형 모수(ρ, β) 고르기 */
import { CUMUL, EVAL_P, nbError, population, simTables } from './sim';
const names = Object.keys(CUMUL.tables).filter((_, i) => i % 8 === 3);
const pcts = CUMUL.pcts;
const N = +(process.argv[2] ?? 4000);
const grid: [number, number][] = [];
for (const rho of [0.6, 0.75, 0.85, 0.92, 0.99]) for (const beta of [0.5, 1.5]) grid.push([rho, beta]);
const res: { rho: number; beta: number; mean: number; med: number; top: number }[] = [];
for (const [rho, beta] of grid) {
  const t0 = Date.now();
  const pop = population({ rho, beta, n: N, seed: 7 });
  const sim = simTables(pop, 'a', names, pcts);
  const all: number[] = [], top: number[] = [];
  for (const nm of names) for (const sd of ['i', 'm'] as const) {
    const tr = CUMUL.tables[nm][sd]; if (!tr) continue;
    const e = nbError(tr, sim[nm][sd], pcts);
    all.push(...e); top.push(...e.slice(0, 6));
  }
  all.sort((a, b) => a - b);
  const mean = all.reduce((s, x) => s + x, 0) / all.length;
  const r = { rho, beta, mean, med: all[all.length >> 1], top: top.reduce((s, x) => s + x, 0) / top.length };
  res.push(r);
  console.log(`ρ=${rho} β=${beta}  누백 상대오차 평균 ${(mean * 100).toFixed(1)}%  중앙 ${(r.med * 100).toFixed(1)}%  상위(≤3%) ${(r.top * 100).toFixed(1)}%  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
res.sort((a, b) => a.mean - b.mean);
console.log('BEST', JSON.stringify(res[0]));
