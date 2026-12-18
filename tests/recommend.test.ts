import { describe, expect, it } from 'vitest';
import { Engine } from '../src/engine/analyzer';
import type { AnalyzerData, ConvData, CumulData, UnitRow } from '../src/engine/types';
import AR from '../src/data/real/analyzer.json';
import CR from '../src/data/real/conv.json';
import CUR from '../src/data/real/cumul.json';
import UR from '../src/data/real/units.json';
import { baselineNb, mixOf, tierOf, toRec, type RecRow } from '../src/lib/recommend';

const E = new Engine(AR as unknown as AnalyzerData, CR as unknown as ConvData, CUR as unknown as CumulData);
const units = UR as unknown as UnitRow[];
const run = (st: Parameters<Engine['run']>[0]) => {
  const r = E.run(st);
  const rows = units.map((u, i) => ({ i, u, j: r.judge(u), f: r.formula(u[19]) }));
  const base = baselineNb(rows);
  return { rows, base, rec: rows.map((x) => toRec(x, base)).filter((x): x is RecRow => !!x) };
};

describe('추천', () => {
  it('구간은 환산점수 기반 합격 확률로만 나뉨', () => {
    expect(tierOf(19.9)).toBeNull();
    expect(tierOf(20)).toBe('상향');
    expect(tierOf(50)).toBe('적정');
    expect(tierOf(80)).toBe('안정');
    expect(tierOf(99)).toBe('안정');
    expect(mixOf([0.25, 0.5, 0.25])).toBe('수학');
    expect(mixOf([0.33333, 0.33333, 0.33333])).toBe('균등');
    expect(mixOf([null, null, null])).toBeNull();
  });

  it('수학이 강한 학생은 수학 비중 큰 곳에서 반영비 궁합이 좋다', () => {
    // 같은 백분위대에서 수학만 높은 학생과 국어만 높은 학생
    const mathy = run({ kor: { sel: '화작', std: 118 }, math: { sel: '미적', std: 137 }, eng: 2, hist: 2, tam: [{ subject: '물리학 Ⅰ', std: 66 }, { subject: '화학 Ⅰ', std: 66 }] });
    const kory = run({ kor: { sel: '언매', std: 137 }, math: { sel: '미적', std: 118 }, eng: 2, hist: 2, tam: [{ subject: '물리학 Ⅰ', std: 66 }, { subject: '화학 Ⅰ', std: 66 }] });
    const avg = (rs: RecRow[], m: string) => {
      const v = rs.filter((r) => r.mix === m && r.adv !== null).map((r) => r.adv!);
      return v.reduce((a, b) => a + b, 0) / v.length;
    };
    expect(mathy.rec.length).toBeGreaterThan(100);
    expect(avg(mathy.rec, '수학')).toBeGreaterThan(avg(kory.rec, '수학'));
    expect(avg(kory.rec, '국어')).toBeGreaterThan(avg(mathy.rec, '국어'));
    for (const r of mathy.rec) expect(r.j.prob!).toBeGreaterThanOrEqual(20);
    
  });
});
