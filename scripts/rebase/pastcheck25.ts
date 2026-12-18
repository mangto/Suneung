/**
 * 2025학년도 실제 입결(대학 환산점수 50%·70% cut)로 2027 지원선 검증
 *
 *   REBASE_YEAR=202411 npx vite-node scripts/rebase/pastcheck25.ts [학생 수]
 *
 * data/adiga-2025.json: adiga25.py가 만든 [{univ, gun, jh, unit, n, c50, c70, total}]
 * pastcheck.ts와 같은 방식: 같은 가상 학생을 2025 수능 척도(data/y202411)와 2027 실채점 척도로 채점 →
 * 25 컷이 25 집단에서 상위 몇 %(q)였는지 → 27 같은 q의 점수(= 25 컷의 올해 환산).
 * 환산식은 2027 것을 씀. 그해 반영 방식이 달랐던 곳은 q70이 분석기 25학년도 70% 누백과 크게 어긋나므로 그 비율로 걸러 냄.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { Engine } from '../../src/engine/analyzer';
import type { AnalyzerData, ConvData, CumulData, UnitRow } from '../../src/engine/types';
import { population, YEAR } from './sim';

const j = <T>(p: string): T => JSON.parse(readFileSync(p, 'utf8'));
const CUM = j<CumulData>('src/data/cumul.json');
const EO = new Engine(j<AnalyzerData>('src/data/real/analyzer.json'), j<ConvData>('src/data/real/conv.json'), CUM);
const EP = new Engine(j<AnalyzerData>(`data/y${YEAR}/analyzer.json`), j<ConvData>(`data/y${YEAR}/conv.json`), CUM);
for (const e of [EO, EP]) e.cumulPct = () => null;
const U = j<UnitRow[]>('src/data/real/units.json');
const YI = 1; // units[9]: [2511, 2411, 2311, 2211, 2111] → 2411 = 2025학년도
type Rec = { univ: string; gun: string; jh: string; unit: string; n: number | null; c50: number | null; c70: number; total: number | null };
const AD = j<Rec[]>(process.env.CUTS ?? 'data/adiga-2025.json');
const DS = (() => { try { return j<{ unit: string; dsLine: number; dsMine: number; appMine: number | null }[]>('data/daesung-compare.json'); } catch { return []; } })();

const norm = (s: string) => s.replace(/\s|\(6년제\)|\(학석사통합\)|\(.*?\)|대학원|학부|학과|과$|전공$/g, '').replace(/[·ㆍ‧]/g, '');
type Cut = Rec & { i: number };
const cuts: Cut[] = [];
const miss: string[] = [];
for (const r of AD) {
  const jh = r.jh;
  if (/기회균형|농어촌|저소득|특수교육|재외|특성화|고른기회|북한|실기|예체능|수시|한마음|사회통합|사회배려|기초생활|차상위|장애|국가보훈|만학도|서해5도|체육|특기/.test(jh)) continue;
  if (r.c50 !== null && r.c70 - r.c50 > 0.5) continue; // 50% < 70%면 높낮이 거꾸로(등급·석차 등) → 제외
  const tag = /지역균형|지역인재|지역의사|지역/.test(jh) ? '[지역]' : /교과/.test(jh) ? '[교과]' : '';
  const key = norm(r.unit);
  if (!key) continue;
  const cand = U.map((u, i) => ({ u, i })).filter(({ u }) => u[0].replace(/\s/g, '') === r.univ.replace(/\s/g, '') && (tag ? u[1].includes(tag) : !u[1].includes('[')));
  const base = (u: UnitRow) => norm(u[1].replace(/\[[^\]]*\]/g, ''));
  const hit = cand.find(({ u }) => base(u) === key) ?? cand.find(({ u }) => base(u).startsWith(key) || key.startsWith(base(u)));
  if (!hit) { miss.push(`${r.univ} ${r.unit}${jh ? ` (${jh})` : ''}`); continue; }
  cuts.push({ ...r, i: hit.i });
}
console.log(`25학년도 입결 ${cuts.length}개 대조, 못 찾음 ${miss.length}`);
const names = [...new Set(cuts.map((c) => U[c.i][19]))];
const N = +(process.argv[2] ?? 40000);
const t0 = Date.now();
const pop = population({ rho: 0.8, beta: 1.5, n: N, seed: 2025, topW: 0.8, topMu: 2.6, topSd: 0.5 });
const sc = (e: Engine, st: any) => { const r = e.run(st); return names.map((n) => r.formula(n).score ?? NaN); };
const SP = pop.map((s) => sc(EP, s.p!)), SO = pop.map((s) => sc(EO, s.o));
console.log('scored', ((Date.now() - t0) / 1000).toFixed(0) + 's', names.length, 'formulas');
const W = pop.reduce((s, x) => s + x.w, 0);
const qOf = (S: number[][], k: number, x: number) => { let s = 0; for (let i = 0; i < pop.length; i++) if (S[i][k] >= x) s += pop[i].w; return s / W * 100; };
const maxOf = (S: number[][], k: number) => { let m = -Infinity; for (const r of S) if (r[k] > m) m = r[k]; return m; };
const scoreAt = (S: number[][], k: number, q: number) => {
  const o = pop.map((_, i) => i).filter((i) => Number.isFinite(S[i][k])).sort((a, b) => S[b][k] - S[a][k]);
  let acc = 0;
  for (const i of o) { acc += pop[i].w / W * 100; if (acc >= q) return S[i][k]; }
  return S[o[o.length - 1]][k];
};
const MED = /의예|의학|치의|치과|한의|약학|수의/;
const out: any[] = [];
for (const c of cuts) {
  const u = U[c.i], k = names.indexOf(u[19]);
  const top = maxOf(SP, k);
  const q70 = qOf(SP, k, c.c70), e70 = scoreAt(SO, k, q70);
  const e50 = c.c50 === null ? NaN : scoreAt(SO, k, qOf(SP, k, c.c50));
  const nb = u[9][YI];
  const ds = DS.find((d) => d.unit === `${u[0]} ${u[1]}`);
  const dsLine = ds && ds.appMine !== null && Math.abs(ds.appMine - ds.dsMine) < 1.5 ? ds.dsLine : null;
  // 척도 확인: 25 컷이 이 환산식 25 척도 범위 안이고, q70이 분석기 25학년도 70% 누백과 2배 이내
  // ok: 시뮬레이션 순위가 분석기 25 70% 누백과 1.4배 이내(그해 변표·반영 방식을 2027 식으로 재현 가능) → e70 신뢰
  // 아니면(대개 변표 대학) 분석기가 그해 실제 방식으로 계산한 25 70% 누백을 올해 척도 점수로 옮긴 e70a를 대신 씀
  const ok = c.c70 <= top + 1e-6 && q70 > 0 && nb !== null && nb > 0 && Math.abs(Math.log(q70 / nb)) < Math.log(1.4);
  const e70a = nb !== null && nb > 0 ? scoreAt(SO, k, nb) : NaN;
  const best = ok ? e70 : e70a;
  out.push({ unit: `${u[0]} ${u[1]}`, src: `${c.univ} ${c.unit}`, jh: c.jh, med: MED.test(u[1]), c50: c.c50, c70: c.c70, top, e50, e70, e70a, best, app: u[3], ds: dsLine, q70, nb70: nb, ok });
}
const med = (xs: number[]) => { const a = xs.filter(Number.isFinite).sort((x, y) => x - y); return a.length ? a[a.length >> 1] : NaN; };
const show = (label: string, rs: any[]) => {
  const d = rs.filter((r) => r.ds !== null);
  const okN = rs.filter((r) => r.ok).length;
  console.log(`${label.padEnd(24)} n=${String(rs.length).padStart(3)}(직접 ${okN}) | 앱−25 70% ${med(rs.map((r) => r.app - r.best)).toFixed(2)} | 대성 있는 ${d.length}: 대성−25 70% ${med(d.map((r) => r.ds - r.best)).toFixed(2)}, 앱−25 70% ${med(d.map((r) => r.app - r.best)).toFixed(2)}`);
};
const all = out.filter((r) => Number.isFinite(r.best) && r.app !== null);
console.log(`\n시뮬 순위가 분석기 25 누백과 맞는 것 ${out.filter((r) => r.ok).length}/${out.length} (q70 / 분석기 25 70% 누백 중앙 배율 ${Math.exp(med(out.filter((r) => r.q70 > 0 && r.nb70 > 0).map((r) => Math.log(r.q70 / r.nb70)))).toFixed(3)})`);
const tier = (r: any) => (r.nb70 ?? 99) <= 0.5 ? '최상위(25 70%누백≤0.5%)' : (r.nb70 ?? 99) <= 3 ? '상위(0.5~3%)' : '그 아래(>3%)';
show('전체', all);
show(' 의약(25 의대 증원 해)', all.filter((r) => r.med));
show(' 그 외', all.filter((r) => !r.med));
for (const t of ['최상위(25 70%누백≤0.5%)', '상위(0.5~3%)', '그 아래(>3%)']) {
  show(` ${t}`, all.filter((r) => tier(r) === t));
  show(`   의약`, all.filter((r) => tier(r) === t && r.med));
  show(`   그 외`, all.filter((r) => tier(r) === t && !r.med));
}
writeFileSync('data/pastcheck25.json', JSON.stringify({ rows: out, miss }));
console.log('\n예시:');
for (const r of all.filter((r) => /서울대|연세대|고려대/.test(r.unit) || r.med).slice(0, 40))
  console.log(`${r.unit.padEnd(26)} 25컷 ${r.c50}/${r.c70} → 27환산 ${r.best.toFixed(1)}${r.ok ? '' : '(누백)'} | 앱 ${r.app?.toFixed(1)} | 대성 ${r.ds ?? '-'} | q70 ${r.q70.toFixed(3)}% vs ${r.nb70}`);
