/**
 * 4단계: 학생 단위 비교 — 같은 가상 학생을
 *   기존: 공식 표점 → 분석기 표점(link) → 분석기 원본 자료
 *   새것: 공식 표점 그대로 → 실채점 사본(src/data/real)
 * 으로 판정했을 때 누백·판정이 얼마나 달라지는지, 그리고 ★표점합/★백분위합이 공식 점수 합과 같은지 확인.
 */
import { readFileSync } from 'node:fs';
import { Engine } from '../../src/engine/analyzer';
import type { AnalyzerData, ConvData, CumulData, StudentScores, UnitRow } from '../../src/engine/types';
import { population } from './sim';

const j = <T>(p: string): T => JSON.parse(readFileSync(p, 'utf8'));
const OFF = j<{ kor: { link: Record<string, number>; tbl: Record<string, [number, number]> }; math: { link: Record<string, number>; tbl: Record<string, [number, number]> }; tam: Record<string, { link: Record<string, number>; tbl: Record<string, [number, number]> }> }>('src/data/official.json');
const old = new Engine(j<AnalyzerData>('src/data/analyzer.json'), j<ConvData>('src/data/conv.json'), j<CumulData>('src/data/cumul.json'));
const neu = new Engine(j<AnalyzerData>('src/data/real/analyzer.json'), j<ConvData>('src/data/real/conv.json'), j<CumulData>('src/data/real/cumul.json'));
const uOld = j<UnitRow[]>('src/data/units.json'), uNew = j<UnitRow[]>('src/data/real/units.json');
const nk = (s: string) => s.replace(/ /g, '');

// 공식 표점 → 분석기 표점(앱의 기존 link)
const linked = (o: StudentScores): StudentScores => ({
  ...o,
  kor: o.kor && { ...o.kor, std: OFF.kor.link[String(o.kor.std)] ?? o.kor.std },
  math: o.math && { ...o.math, std: OFF.math.link[String(o.math.std)] ?? o.math.std },
  tam: o.tam.map((t) => ({ ...t, std: OFF.tam[nk(t.subject)]?.link[String(t.std)] ?? t.std })),
});

const pop = population({ rho: 0.85, beta: 1.5, n: +(process.argv[2] ?? 600), seed: 99 }).filter((_, i) => i % 1 === 0);
let sumOk = 0, sumN = 0;
const dNb: number[] = [];
let same = 0, adj = 0, tot = 0;
const ORDER = ['적정', '예상', '소신', '위험'];
const step = Math.max(1, Math.floor(uOld.length / 1500)); // 모집단위 표본
for (const s of pop) {
  const o = s.o;
  const rn = neu.run(o), ro = old.run(linked(o));
  // ★표점합·★백분위합 = 공식 점수 합(국·수·탐2)
  const fsum = rn.formula('★표점합').suneung;
  const want = o.kor!.std + o.math!.std + o.tam[0].std + o.tam[1].std;
  sumN++; if (fsum !== null && Math.abs(fsum - want) < 1e-6) sumOk++;
  for (let i = 0; i < uOld.length; i += step) {
    const a = ro.judge(uOld[i]), b = rn.judge(uNew[i]);
    if (!ORDER.includes(a.verdict) || !ORDER.includes(b.verdict)) continue;
    tot++;
    const da = ORDER.indexOf(a.verdict), db = ORDER.indexOf(b.verdict);
    if (da === db) same++; else if (Math.abs(da - db) === 1) adj++;
    const fa = ro.formula(uOld[i][19]).nb, fb = rn.formula(uNew[i][19]).nb;
    if (fa !== null && fb !== null && fa < 30) dNb.push(fb - fa);
  }
}
dNb.sort((a, b) => a - b);
const q = (p: number) => dNb[Math.floor(p * (dNb.length - 1))];
console.log(`★표점합 = 공식 표점 합: ${sumOk}/${sumN}`);
console.log(`판정 일치 ${(same / tot * 100).toFixed(1)}%, 한 단계 차이 ${(adj / tot * 100).toFixed(1)}%, 두 단계 이상 ${((tot - same - adj) / tot * 100).toFixed(1)}%  (학생×모집단위 ${tot})`);
console.log(`누백(상위 30% 이내) 새것−기존: 5% ${q(0.05).toFixed(3)} · 25% ${q(0.25).toFixed(3)} · 중앙 ${q(0.5).toFixed(3)} · 75% ${q(0.75).toFixed(3)} · 95% ${q(0.95).toFixed(3)} %p`);
