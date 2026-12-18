/**
 * 학과별 보수적 보정용 위험도 → src/data/real/risk.json  ({ 모집단위 인덱스: [σ(로그 누백), 위쪽 편향(로그 누백)] })
 *
 *   npx vite-node scripts/rebase/risk.ts
 *
 * ① 과거 변동성: 그 학과 5개년 70% 누백의 해마다 로그 변화(강건 표준편차). 해 수가 적으면 같은 누백 구간 평균 쪽으로 당김
 * ② 출처 간 불일치: 같은 '50% 합격선'을 가리키는 다른 추정들과 앱 예상의 차이(로그 누백). 출처마다 전체 치우침(중앙값)은 빼고 학과별 차이만
 *    - 작년 실제 입결(대학어디가 70%컷, 올해 척도 환산)      data/pastcheck.json
 *    - ④ 작년 컷 분포로 본 합격선: 70%컷 − κ·(50%컷 − 70%컷)  (간격이 좁을수록 합격선이 70%컷에 붙음)
 *    - 과거 5개년 70% 누백 중앙값
 *    - 대성 지원가능점수(환산 척도가 같은 경우)              data/daesung-compare.json
 * σ = √(① 중 구간 평균을 넘는 초과분² + ②의 제곱평균)  (앱 확률 띠가 구간 평균 변동은 이미 반영), 편향 = 출처 차이 평균(앱보다 엄격한 쪽만 의미)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import type { CumulData, UnitRow } from '../../src/engine/types';
import { pctOf } from './sim';

const j = (p: string, d?: unknown) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { if (d !== undefined) return d; throw new Error(p); } };
const T: CumulData = j('src/data/real/cumul.json');
const A = j('src/data/real/analyzer.json');
const U: UnitRow[] = j('src/data/real/units.json');
const PC: { unit: string; e50: number; e70: number; app: number }[] = j('data/pastcheck.json', []);
const DS: { unit: string; dsLine: number; dsMine: number; appMine: number | null }[] = j('data/daesung-compare.json', []);
const ok = (x: unknown): x is number => typeof x === 'number' && x > 0 && Number.isFinite(x);
const med = (xs: number[]) => { const a = xs.filter(Number.isFinite).sort((x, y) => x - y); return a.length ? a[a.length >> 1] : NaN; };
const { i: pi, m: pm } = A.pop;
const blend = (t: CumulData['tables'][string], x: number) => { const a = t.i ? pctOf(t.i, T.pcts, x) : null, b = t.m ? pctOf(t.m, T.pcts, x) : null; return a !== null && b !== null ? (a * pi + b * pm) / (pi + pm) : a ?? b; };
/** 점수 → 혼합 누백 */
const nbAt = (f: string, x: number) => (T.tables[f] ? blend(T.tables[f], x) : null);

// ---- ① 과거 변동성(구간 평균) ----
const vol = (u: UnitRow) => { const v = u[9].filter((x, k) => ok(x) && ok(u[9][k + 1])); const d = u[9].slice(0, -1).map((x, k) => (ok(x) && ok(u[9][k + 1]) ? Math.abs(Math.log(x / u[9][k + 1]!)) : NaN)).filter(Number.isFinite); return { n: d.length, s: d.length ? med(d) / 0.6745 : NaN, v }; };
const BINS = [0, 0.3, 1, 3, 10, 30, 100];
const tierSig = BINS.slice(0, -1).map((lo, b) => { const e: number[] = []; for (const u of U) { if (!ok(u[6]) || u[6] <= lo || u[6] > BINS[b + 1]) continue; u[9].forEach((x, k) => { if (ok(x) && ok(u[9][k + 1])) e.push(Math.abs(Math.log(x / u[9][k + 1]!))); }); } return med(e) / 0.6745; });
const tierOf = (nb: number) => tierSig[Math.max(0, BINS.findIndex((b, k) => nb > b && nb <= BINS[k + 1]))] ?? 0.2;

// ---- ② 출처별 학과 차이(로그 누백, 양수 = 앱보다 엄격) ----
type Src = Map<number, number>;
const idx = new Map(U.map((u, i) => [`${u[0]} ${u[1]}`, i]));
const fromScore = (i: number, score: number) => { const u = U[i]; const nb = nbAt(u[19], score); return ok(nb) && ok(u[6]) ? Math.log(u[6] / nb) : NaN; };
const rawLast: Src = new Map(), rawGap: Src = new Map(), rawYears: Src = new Map(), rawDs: Src = new Map();
for (const r of PC) {
  const i = idx.get(r.unit); if (i === undefined || !Number.isFinite(r.e70)) continue;
  rawLast.set(i, fromScore(i, r.e70));
  if (Number.isFinite(r.e50) && r.e50 >= r.e70) rawGap.set(i, r.e50 - r.e70);
}
// ④ 작년 50~70% 간격으로 본 합격선: e70 − κ·간격, κ는 전체 중앙값이 앱과 같아지게
const gapUnits = [...rawGap.keys()].filter((i) => PC.find((r) => idx.get(r.unit) === i));
let kappa = 1;
{
  const pairs = gapUnits.map((i) => { const r = PC.find((x) => idx.get(x.unit) === i)!; return { i, e70: r.e70, g: rawGap.get(i)!, app: U[i][3] as number }; }).filter((p) => p.g > 0.05);
  kappa = Math.max(0, med(pairs.map((p) => (p.e70 - p.app) / p.g)));
  for (const p of pairs) rawGap.set(p.i, fromScore(p.i, p.e70 - kappa * p.g));
  for (const i of [...rawGap.keys()]) if (!pairs.find((p) => p.i === i)) rawGap.delete(i);
}
U.forEach((u, i) => { const v = u[9].filter(ok); if (v.length >= 2 && ok(u[6])) rawYears.set(i, Math.log(u[6] / med(v))); });
for (const d of DS) { const i = idx.get(d.unit); if (i === undefined || d.appMine === null || Math.abs(d.appMine - d.dsMine) > 1.5) continue; rawDs.set(i, fromScore(i, d.dsLine)); }
const center = (m: Src, name: string) => { const c = med([...m.values()]); for (const [k, v] of m) m.set(k, v - c); console.log(`${name}: ${m.size}개, 전체 치우침 ${c.toFixed(3)}(로그 누백) 제거`); return m; };
const sources = [center(rawLast, '작년 실제 70%컷'), center(rawGap, `작년 컷 분포(κ=${kappa.toFixed(2)})`), center(rawYears, '5개년 70% 중앙'), center(rawDs, '대성')];

// ---- 합치기 ----
const out: Record<number, [number, number]> = {};
const sigs: number[] = [], biases: number[] = [];
U.forEach((u, i) => {
  if (!ok(u[6])) return;
  const { n, s } = vol(u);
  const tier = tierOf(u[6]);
  const k = 3;
  const s1 = Math.sqrt(((Number.isFinite(s) ? n * s * s : 0) + k * tier * tier) / ((Number.isFinite(s) ? n : 0) + k));
  // 출처 차이마다 ±0.6 상한, 불일치는 평균절대편차×1.25(정규분포 기준 σ) — 척도가 어긋난 출처 하나가 키우지 않게
  const d = sources.map((m) => m.get(i)).filter((x): x is number => x !== undefined && Number.isFinite(x)).map((x) => Math.max(-0.6, Math.min(0.6, x)));
  const s2 = d.length ? 1.2533 * d.reduce((a, x) => a + Math.abs(x), 0) / d.length : 0;
  // 앱 확률 띠(적정·소신)가 이미 구간 평균 변동(tier)을 반영하므로, 그보다 더 불안한 초과분만 + 출처 간 불일치
  const sig = Math.sqrt(Math.max(0, s1 * s1 - tier * tier) + s2 * s2);
  const bias = d.length ? d.reduce((a, x) => a + x, 0) / d.length : 0;
  out[i] = [Math.round(sig * 1e4) / 1e4, Math.round(bias * 1e4) / 1e4];
  if (u[6] <= 3) { sigs.push(sig); biases.push(bias); }
});
writeFileSync('src/data/real/risk.json', JSON.stringify(out));
const q = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.floor(p * (a.length - 1))];
console.log(`상위 3% ${sigs.length}개: σ(로그 누백) 10% ${q(sigs, 0.1).toFixed(3)} · 중앙 ${q(sigs, 0.5).toFixed(3)} · 90% ${q(sigs, 0.9).toFixed(3)} / 편향 10% ${q(biases, 0.1).toFixed(3)} · 90% ${q(biases, 0.9).toFixed(3)}`);
console.log('wrote src/data/real/risk.json', Object.keys(out).length);
