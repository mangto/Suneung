/** 과거 각 해의 70% 누백(분석기)을 올해 실채점 누백표로 점수로 바꿔 앱 예상·대성과 비교 */
import { readFileSync } from 'node:fs';
import type { CumulData, UnitRow } from '../../src/engine/types';
import { pctOf } from './sim';
const j = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const T: CumulData = j('src/data/real/cumul.json'); const A = j('src/data/real/analyzer.json');
const U: UnitRow[] = j('src/data/real/units.json');
const DS: any[] = j('data/daesung-compare.json'); const PC: any[] = j('data/pastcheck.json');
const { i: pi, m: pm } = A.pop;
const blend = (t: any, x: number) => { const a = t.i ? pctOf(t.i, T.pcts, x) : null, b = t.m ? pctOf(t.m, T.pcts, x) : null; return a !== null && b !== null ? (a * pi + b * pm) / (pi + pm) : a ?? b; };
const inv = (f: string, target: number) => { const t = T.tables[f]; if (!t) return null; let lo = -100, hi = 3000; for (let k = 0; k < 70; k++) { const mid = (lo + hi) / 2; const p = blend(t, mid); if (p === null) return null; if (p > target) lo = mid; else hi = mid; } return (lo + hi) / 2; };
const years = ['26', '25', '24', '23', '22'];
const med = (xs: number[]) => { const a = xs.filter(Number.isFinite).sort((x, y) => x - y); return a.length ? a[a.length >> 1] : NaN; };
const rows: any[] = [];
for (const u of U) {
  if (typeof u[6] !== 'number' || u[6] > 3 || typeof u[3] !== 'number') continue;
  const name = `${u[0]} ${u[1]}`;
  const ds = DS.find((d) => d.unit === name && d.appMine !== null && Math.abs(d.appMine - d.dsMine) < 1.5);
  const eq = u[9].map((nb) => (typeof nb === 'number' && nb > 0 ? inv(u[19], nb) : null));
  rows.push({ name, med: /의예|의학|치의|약학|한의|수의/.test(u[1]), app: u[3], ds: ds?.dsLine ?? null, eq });
}
for (const grp of [true, false]) {
  const R = rows.filter((r) => r.med === grp);
  console.log(`\n[${grp ? '의약계열' : '그 외'} 예상누백 3% 이내 n=${R.length}] 각 해 70%컷 누백을 올해 점수로 환산했을 때`);
  years.forEach((y, k) => {
    const d1 = R.filter((r) => r.eq[k] !== null).map((r) => r.app - r.eq[k]);
    const d2 = R.filter((r) => r.eq[k] !== null && r.ds !== null).map((r) => r.ds - r.eq[k]);
    console.log(`  ${y}학년도: 앱 예상 − 그 해 70% 환산 ${med(d1).toFixed(2)} (n=${d1.length}) | 대성 − 그 해 70% 환산 ${med(d2).toFixed(2)} (n=${d2.length})`);
  });
}
for (const r of rows.filter((r) => r.ds !== null && /서울대학교 (의예과|치의학과|약학계열|수의예과)$|연세대학교 (의예과|치의예과)|경희대학교 의예과$|부산대학교 의예과$|경북대학교 의예과$/.test(r.name)))
  console.log(`  ${r.name.padEnd(26)} 앱 ${r.app.toFixed(1)} 대성 ${r.ds} | 26년70% ${r.eq[0]?.toFixed(1)} 25년70% ${r.eq[1]?.toFixed(1)} 24년 ${r.eq[2]?.toFixed(1)}`);
