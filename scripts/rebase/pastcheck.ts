/**
 * 과년도 실제 입결로 2027 지원선 검증 (대학 환산식 그대로)
 *
 *   REBASE_YEAR=202511 npx vite-node scripts/rebase/pastcheck.ts [학생 수]
 *
 * data/adiga-2026.json: 대학어디가 대학별 성적분석의 '전년도 입시결과'(대학 제공, 최종등록자 수능 환산점수 50%·70% cut)
 * 같은 가상 학생을 2026 수능 척도(data/y202511)와 2027 실채점 척도로 동시에 채점 →
 * 작년 컷이 작년 집단에서 상위 몇 %였는지(q) 구하고, 올해 같은 q의 점수(= 작년 컷의 올해 환산)를 계산.
 * 그 값과 앱 예상점수(50%)·대성 지원가능점수를 비교. 분석기 과거 70% 누백과 q(70%)도 대조.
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
const U0 = j<UnitRow[]>('src/data/units.json');
const AD = j<Record<string, string[]>>('data/adiga-all.json');
const DS = (() => { try { return j<{ unit: string; dsLine: number; dsMine: number; appMine: number | null }[]>('data/daesung-compare.json'); } catch { return []; } })();

const norm = (s: string) => s.replace(/\s|\(6년제\)|\(학석사통합\)|대학원|학부|학과|과$/g, '').replace(/·/g, '');
type Cut = { key: string; univ: string; unit: string; region: boolean; c50: number; c70: number; i: number };
const cuts: Cut[] = [];
const miss: string[] = [];
for (const [k, v] of Object.entries(AD)) {
  const m = k.match(/^(\S+) \[[^\]]+\] 정시\(.\) (.+?) 수능위주 > (.*?) (산출내역|지원불가사유)/);
  if (!m) continue;
  const [, univ, unit, jh] = m;
  if (/기회균형|농어촌|저소득|특수교육|재외|특성화|고른기회/.test(jh)) continue;
  const tag = /지역균형|지역인재|지역의사/.test(jh) ? '[지역]' : /교과/.test(jh) ? '[교과]' : '';
  const region = tag === '[지역]';
  const c50 = parseFloat((v[3] ?? '').replace('50%', '')), c70 = parseFloat((v[4] ?? '').replace('70%', ''));
  if (!Number.isFinite(c50) || !Number.isFinite(c70)) continue;
  const key = norm(unit.replace(/^\(학부대학\)/, '학부대학'));
  const cand = U.map((u, i) => ({ u, i })).filter(({ u }) => u[0].replace(/\s/g, '') === univ.replace(/\s/g, '') && (tag ? u[1].includes(tag) : !u[1].includes('[')));
  const base = (u: UnitRow) => norm(u[1].replace(/\[[^\]]*\]/g, ''));
  const hit = cand.find(({ u }) => base(u) === key) ?? cand.find(({ u }) => base(u).startsWith(key) || key.startsWith(base(u))) ?? cand.filter(({ u }) => base(u).includes(key) || key.includes(base(u))).sort((a, b) => Math.abs(base(a.u).length - key.length) - Math.abs(base(b.u).length - key.length))[0];
  if (!hit) { miss.push(`${univ} ${unit} (${jh})`); continue; }
  cuts.push({ key: k, univ, unit, region, c50, c70, i: hit.i });
}
console.log(`입결 ${cuts.length}개 대조, 못 찾음 ${miss.length}: ${miss.slice(0, 6).join(' / ')}`);
const names = [...new Set(cuts.map((c) => U[c.i][19]))];
const N = +(process.argv[2] ?? 40000);
const t0 = Date.now();
const pop = population({ rho: 0.8, beta: 1.5, n: N, seed: 2026, topW: 0.8, topMu: 2.6, topSd: 0.5 });
const sc = (e: Engine, st: any) => { const r = e.run(st); return names.map((n) => r.formula(n).score ?? NaN); };
const SP = pop.map((s) => sc(EP, s.p!)), SO = pop.map((s) => sc(EO, s.o));
console.log('scored', ((Date.now() - t0) / 1000).toFixed(0) + 's', names);
const W = pop.reduce((s, x) => s + x.w, 0);
/** 점수 x 이상인 비율(%) */
const qOf = (S: number[][], k: number, x: number) => { let s = 0; for (let i = 0; i < pop.length; i++) if (S[i][k] >= x) s += pop[i].w; return s / W * 100; };
/** 상위 q% 지점 점수 */
const scoreAt = (S: number[][], k: number, q: number) => {
  const o = pop.map((_, i) => i).filter((i) => Number.isFinite(S[i][k])).sort((a, b) => S[b][k] - S[a][k]);
  let acc = 0;
  for (const i of o) { acc += pop[i].w / W * 100; if (acc >= q) return S[i][k]; }
  return S[o[o.length - 1]][k];
};
const out: any[] = [];
console.log('\n모집단위 | 2026컷(50/70) → 2027 환산(50/70) | 앱 예상 | 대성 | q70 vs 분석기 26년 70% 누백');
for (const c of cuts) {
  const u = U[c.i], k = names.indexOf(u[19]);
  const q50 = qOf(SP, k, c.c50), q70 = qOf(SP, k, c.c70);
  const e50 = scoreAt(SO, k, q50), e70 = scoreAt(SO, k, q70);
  const ds = DS.find((d) => d.unit === `${u[0]} ${u[1]}`);
  const dsLine = ds && ds.appMine !== null && Math.abs(ds.appMine - ds.dsMine) < 1.5 ? ds.dsLine : null;
  const row = { unit: `${u[0]} ${u[1]}`, c50: c.c50, c70: c.c70, e50, e70, app: u[3], app0: U0[c.i][3], ds: dsLine, q70, nb70: U0[c.i][9][0] };
  out.push(row);
  console.log(`${row.unit.padEnd(28)} ${c.c50}/${c.c70} → ${e50.toFixed(1)}/${e70.toFixed(1)} | 앱 ${u[3]?.toFixed(1)} | 대성 ${dsLine ?? '-'} | q70 ${q70.toFixed(3)}% vs ${row.nb70}`);
}
const med = (xs: number[]) => { const a = xs.filter(Number.isFinite).sort((x, y) => x - y); return a.length ? a[a.length >> 1] : NaN; };
const both = out.filter((r) => r.ds !== null && r.app !== null);
console.log(`\n요약(n=${out.length}): 앱 예상 − 작년70%컷의 올해환산 중앙 ${med(out.map((r) => r.app - r.e70)).toFixed(2)}, 앱 − 작년50% 환산 ${med(out.map((r) => r.app - r.e50)).toFixed(2)}`);
console.log(`대성 있는 ${both.length}개: 대성 − 작년70% 환산 중앙 ${med(both.map((r) => r.ds - r.e70)).toFixed(2)}, 대성 − 작년50% 환산 ${med(both.map((r) => r.ds - r.e50)).toFixed(2)}, 앱 − 70% ${med(both.map((r) => r.app - r.e70)).toFixed(2)}`);
console.log(`q70 / 분석기 26년 70% 누백 중앙 배율 ${Math.exp(med(out.filter((r) => r.nb70 > 0).map((r) => Math.log(r.q70 / r.nb70)))).toFixed(3)}`);
writeFileSync('data/pastcheck.json', JSON.stringify(out));
