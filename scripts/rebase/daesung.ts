/**
 * 대성마이맥 2027 정시 합격예측(실채점) 지원가능점수와 앱 판정 비교 — 같은 학생 성적으로.
 * data/daesung-2027.txt: 모집단위|군|계열|지원가능점수|내점수|판정 확률|모집인원 (사용자 계정에서 읽은 값, 로컬 전용)
 *   npx vite-node scripts/rebase/daesung.ts [real|analyzer]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { Engine } from '../../src/engine/analyzer';
import { derive, EMPTY_INPUTS } from '../../src/lib/suneung';
const j = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const kind = process.argv[2] ?? 'real';
const dir = kind === 'real' ? 'src/data/real' : 'src/data';
const E = new Engine(j(`${dir}/analyzer.json`), j(`${dir}/conv.json`), j(`${dir}/cumul.json`));
const U = j(`${dir}/units.json`);
const AG = j('src/data/real/agency.json');
// 성적표 값(대성 입력과 같음)
const inp = { ...EMPTY_INPUTS, mode: 'std' as const, real: kind === 'real', kor: { sel: '언매' as const, common: '', choice: '', std: '133' }, math: { sel: '미적' as const, common: '', choice: '', std: '139' }, eng: '1', hist: '1', tam: [{ key: '물리학Ⅱ', raw: '', std: '61' }, { key: '지구과학Ⅱ', raw: '', std: '67' }] };
const d = derive(inp);
const run = E.run(d.student);
const SHORT: Record<string, string> = { 서울대: '서울대학교', 연세대: '연세대학교', 고려대: '고려대학교', 성균관대: '성균관대학교', 한양대: '한양대학교', 서강대: '서강대학교', 중앙대: '중앙대학교', 경희대: '경희대학교', 이화여대: '이화여자대학교', 한국외대: '한국외국어대학교', 서울시립대: '서울시립대학교', 건국대: '건국대학교', 동국대: '동국대학교', 아주대: '아주대학교', 인하대: '인하대학교', 울산대: '울산대학교', 가톨릭대: '가톨릭대학교', 충남대: '충남대학교', 충북대: '충북대학교', 계명대: '계명대학교', 영남대: '영남대학교', 조선대: '조선대학교', 동아대: '동아대학교', 고신대: '고신대학교', 인제대: '인제대학교', 원광대: '원광대학교', 순천향대: '순천향대학교', 한림대: '한림대학교', 제주대: '제주대학교', 단국대: '단국대학교', 삼육대: '삼육대학교', 경성대: '경성대학교', 대구가톨릭대: '대구가톨릭대학교', 대전대: '대전대학교', 세명대: '세명대학교', 동신대: '동신대학교', 우석대: '우석대학교', 상지대: '상지대학교', 동의대: '동의대학교', 대구한의대: '대구한의대학교', 차의과학대: '차의과학대학교', 숙명여대: '숙명여자대학교', 덕성여대: '덕성여자대학교', 동덕여대: '동덕여자대학교' };
const univOf = (s: string) => {
  const m = s.match(/^([^\s(]+)(\(([^)]*)\))?/)!;
  const base = m[1], camp = m[3];
  if (base === '연세대미래') return ['연세대학교(미래)'];
  if (base === '건국대글로컬') return ['건국대학교(글로컬)'];
  if (base === '동국대WISE') return ['동국대학교(WISE)', '동국대학교(경주)'];
  if (base === '고려대세종') return ['고려대학교(세종)'];
  if (base === '한양대ERICA') return ['한양대학교(ERICA)'];
  const full = SHORT[base] ?? base.replace(/대$/, '대학교');
  return [full, `${full}(${camp ?? ''})`, `${full.replace('대학교', '')}대학교(${camp ?? ''})`];
};
const norm = (s: string) => s.replace(/\s/g, '').replace(/학과|학부|공학|과$|전공|계열/g, (x) => (x === '공학' ? '공' : '')).replace(/[()[\]·\-/]/g, '');
const lines = readFileSync('data/daesung-2027.txt', 'utf8').trim().split('\n').map((l) => l.split('|'));
type Row = { nbDS: number | null; nbAg: number | null; ag: string; name: string; ds: number | null; dsLine: number; dsMine: number; app: number | null; appMid: number | null; appMine: number | null; nb: number | null; mid: number | null; unit: string; v: string };
const out: Row[] = [];
let miss = 0;
for (const [name, , , line, mine, verdict] of lines) {
  if (!line) continue;
  const [univPart, ...rest] = name.split(' ');
  const unitName = rest.join(' ');
  const tag = /\(지균\)/.test(unitName) ? '[지역]' : /\(교과우수자\)/.test(unitName) ? '[교과]' : /\(지역\)/.test(unitName) ? '[지역]' : '';
  const key = norm(unitName.replace(/\((지균|교과우수자|지역|계약)\)/g, ''));
  const unames = univOf(univPart);
  const cands = U.map((u: any, i: number) => ({ u, i })).filter(({ u }: any) => unames.includes(u[0]) && (tag ? u[1].includes(tag) : !u[1].includes('[')));
  const hit = cands.find(({ u }: any) => norm(u[1].replace(/\[[^\]]*\]/g, '')) === key) ?? cands.find(({ u }: any) => norm(u[1].replace(/\[[^\]]*\]/g, '')).startsWith(key) || key.startsWith(norm(u[1].replace(/\[[^\]]*\]/g, ''))));
  if (!hit) { miss++; continue; }
  const jd = run.judge(hit.u);
  const m = verdict.match(/([\d.]+)/);
  let ds: number | null = m ? +m[1] : null;
  if (/90\+/.test(verdict)) ds = 95; if (/10-/.test(verdict)) ds = 5;
  const A = E.A.pop;
  const nbAt = (f: string, x: number) => { const a = E.cumulPct(f, 'i', x), b = E.cumulPct(f, 'm', x); return a !== null && b !== null ? (a * A.i + b * A.m) / (A.i + A.m) : a ?? b; };
  const scaleOk = jd.score !== null && Math.abs(jd.score - +mine) < 1.5;
  const agr = AG[`${hit.u[0]}|${hit.u[1]}`];
  const agSum = agr ? agr.reduce((s: number, x: any) => s + x.sum, 0) / agr.length : null;
  out.push({ nbDS: scaleOk ? nbAt(hit.u[19], +line) : null, nbAg: agSum !== null ? nbAt('★표점합', agSum) : null, ag: agr ? agr.map((x: any) => x.src + x.sum).join(' ') : '', name, unit: `${hit.u[0]} ${hit.u[1]}`, ds, dsLine: +line, dsMine: +mine, app: jd.prob, appMid: hit.u[3], appMine: jd.score, nb: run.formula(hit.u[19]).nb, mid: hit.u[6], v: jd.verdict });
}
console.log(`[${kind}] 대조 ${out.length}개 (못 찾음 ${miss})`);
const same = out.filter((r) => r.appMine !== null && Math.abs(r.appMine - r.dsMine) < 1.5);
console.log(`환산 척도가 같은(내 점수 차 1.5 미만) 모집단위 ${same.length}개 → 지원가능점수 − 앱 예상점수:`);
const diffs = same.filter((r) => r.appMid !== null).map((r) => r.dsLine - r.appMid!).sort((a, b) => a - b);
const q = (p: number) => diffs[Math.floor(p * (diffs.length - 1))];
console.log(`  중앙 ${q(0.5).toFixed(2)} · 25% ${q(0.25).toFixed(2)} · 75% ${q(0.75).toFixed(2)}`);
const both = out.filter((r) => r.ds !== null && r.app !== null);
const bins: [string, (r: Row) => boolean][] = [['앱 예상누백 ≤0.2%', (r) => (r.mid ?? 99) <= 0.2], ['0.2~1%', (r) => (r.mid ?? 99) > 0.2 && (r.mid ?? 99) <= 1], ['1~5%', (r) => (r.mid ?? 99) > 1 && (r.mid ?? 99) <= 5]];
for (const [bn, f] of bins) {
  const b = both.filter(f);
  const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  console.log(`  ${bn}: n=${b.length} 대성 확률 평균 ${mean(b.map((r) => r.ds!)).toFixed(1)} / 앱 ${mean(b.map((r) => r.app!)).toFixed(1)}`);
}
for (const r of out.filter((r) => (r.mid ?? 99) <= 1.2 && r.ds !== null).sort((a, b) => (a.mid ?? 0) - (b.mid ?? 0)).slice(0, 60))
  console.log(`  ${r.name.padEnd(22)} 대성 ${r.dsLine} (내 ${r.dsMine}) ${r.ds}% | 앱 예상 ${r.appMid?.toFixed(1)} (내 ${r.appMine?.toFixed(1)}) ${r.app?.toFixed(0)}% ${r.v} 예상누백 ${r.mid}`);
writeFileSync('data/daesung-compare.json', JSON.stringify(out));
const tri = out.filter((r) => r.nbDS && r.nbAg && r.mid);
const med = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y); return a[a.length >> 1]; };
console.log(`\n세 출처 비교(대성 지원가능점수·기관 표점합·앱 예상을 같은 누백으로) n=${tri.length}`);
console.log(`  기관/앱 중앙 배율 ${Math.exp(med(tri.map((r) => Math.log(r.nbAg! / r.mid!)))).toFixed(3)}, |로그| 중앙 ${med(tri.map((r) => Math.abs(Math.log(r.nbAg! / r.mid!)))).toFixed(3)}`);
console.log(`  기관/대성 중앙 배율 ${Math.exp(med(tri.map((r) => Math.log(r.nbAg! / r.nbDS!)))).toFixed(3)}, |로그| 중앙 ${med(tri.map((r) => Math.abs(Math.log(r.nbAg! / r.nbDS!)))).toFixed(3)}`);
console.log(`  대성/앱 중앙 배율 ${Math.exp(med(tri.map((r) => Math.log(r.nbDS! / r.mid!)))).toFixed(3)}`);
const mix = tri.map((r) => Math.abs(Math.log(r.nbAg! / Math.sqrt(r.nbDS! * r.mid!))));
console.log(`  기관 vs (앱·대성 기하평균) |로그| 중앙 ${med(mix).toFixed(3)}`);
for (const r of tri) console.log(`   ${r.name.padEnd(20)} 앱 ${r.mid?.toFixed(3)} 대성 ${r.nbDS?.toFixed(3)} 기관(${r.ag}) ${r.nbAg?.toFixed(3)}`);
const all = out.filter((r) => r.nbDS && r.mid);
for (const [lo, hi] of [[0, 0.2], [0.2, 1], [1, 3], [3, 10]]) {
  const b = all.filter((r) => r.mid! > lo && r.mid! <= hi);
  if (b.length) console.log(`  예상누백 ${lo}~${hi}%: 대성/앱 누백 배율 중앙 ${Math.exp(med(b.map((r) => Math.log(r.nbDS! / r.mid!)))).toFixed(3)} (n=${b.length})`);
}
