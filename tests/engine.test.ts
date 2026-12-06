import { describe, expect, it } from 'vitest';
import { Engine } from '../src/engine/analyzer';
import type { AnalyzerData, ConvData, CumulData, StudentScores } from '../src/engine/types';
import A from '../src/data/analyzer.json';
import conv from '../src/data/conv.json';
import cumul from '../src/data/cumul.json';
import check from '../src/data/check.json';

/**
 * 분석기 파일에 저장된 입력값(check.json)으로 엔진을 돌려,
 * 엑셀이 계산해 둔 환산점수·누백과 같은지 확인합니다.
 */
const engine = new Engine(A as unknown as AnalyzerData, conv as ConvData, cumul as unknown as CumulData);
const inp = check.inputs as Record<string, { v: number }>;
const rows = A.subjRows as Record<string, string>;

function studentFromCheck(): StudentScores {
  const st: StudentScores = { kor: null, math: null, eng: null, hist: null, tam: [] };
  if (inp['9']) st.kor = { sel: '화작', std: inp['9'].v };
  if (inp['10']) st.kor = { sel: '언매', std: inp['10'].v };
  if (inp['12']) st.math = { sel: '미적', std: inp['12'].v };
  if (inp['13']) st.math = { sel: '기하', std: inp['13'].v };
  if (inp['14']) st.math = { sel: '확통', std: inp['14'].v };
  if (inp['16']) st.eng = inp['16'].v;
  if (inp['17']) st.hist = inp['17'].v;
  for (let r = 18; r <= 34; r++) if (inp[String(r)]) st.tam.push({ subject: rows[String(r)], std: inp[String(r)].v });
  return st;
}

describe('문과형 입력(화작·확통·사탐)도 엑셀 재계산 결과와 일치', async () => {
  const fx = (await import('./fixtures/humanities.json')).default as unknown as {
    student: StudentScores; totals: Record<string, number | null>; units: [string, string, string, number | null][];
  };
  const units = (await import('../src/data/units.json')).default as unknown as import('../src/engine/types').UnitRow[];
  const run = engine.run(fx.student);

  it('환산점수', () => {
    const bad: string[] = [];
    for (const [name, want] of Object.entries(fx.totals)) {
      if (want === null || name.startsWith('★')) continue;
      const got = run.formula(name).suneung;
      if (got === null || Math.abs(got - want) > 1e-6 * Math.max(1, Math.abs(want))) bad.push(`${name}: ${got} vs ${want}`);
    }
    expect(bad).toEqual([]);
  });

  it('모집단위 판정(적정/예상/소신/제외)', () => {
    const map: Record<string, string> = {
      '적정점수 이상': '적정', '예상점수 이상': '예상', '소신점수 이상': '소신', '소신점수 미만': '위험',
    };
    const bad: string[] = [];
    fx.units.forEach(([univ, major, want, g], i) => {
      const u = units[i];
      expect(u[0]).toBe(univ);
      const j = run.judge(u);
      const w = want.startsWith('제외') ? '제외' : map[want];
      if (w && j.verdict !== w) bad.push(`${univ} ${major}: ${j.verdict}(${j.reason ?? ''}) vs ${want}`);
      if (w && w !== '제외' && g !== null && (j.score === null || Math.abs(j.score - g) > 1e-6))
        bad.push(`${univ} ${major}: 점수 ${j.score} vs ${g}`);
    });
    expect(bad.slice(0, 15)).toEqual([]);
  });
});

describe('분석기 환산식 재현', () => {
  const run = engine.run(studentFromCheck());
  const expected = check.expected as Record<string, { total: number | string; nb: (number | string)[] }>;

  it('565개 환산식 수능 환산점수가 엑셀 값과 일치', () => {
    const bad: string[] = [];
    for (const [name, ex] of Object.entries(expected)) {
      if (typeof ex.total !== 'number' || name.startsWith('★')) continue;
      const got = run.formula(name).suneung;
      if (got === null || Math.abs(got - ex.total) > 1e-6 * Math.max(1, Math.abs(ex.total)))
        bad.push(`${name}: got ${got} expected ${ex.total}`);
    }
    expect(bad).toEqual([]);
  });

  it('누백(이과/문과)이 엑셀 값과 일치', () => {
    const bad: string[] = [];
    for (const [name, ex] of Object.entries(expected)) {
      const [i1, i2, m1, m2] = ex.nb;
      if (typeof i1 !== 'number' || typeof i2 !== 'number' || name.startsWith('★')) continue;
      const f = run.formula(name);
      const wantI = (i1 + i2) / 2;
      if (f.nbI === null || Math.abs(f.nbI - wantI) > 1e-6) bad.push(`${name} 이과: got ${f.nbI} expected ${wantI}`);
      if (typeof m1 === 'number' && typeof m2 === 'number') {
        const wantM = (m1 + m2) / 2;
        if (f.nbM === null || Math.abs(f.nbM - wantM) > 1e-6) bad.push(`${name} 문과: got ${f.nbM} expected ${wantM}`);
      }
    }
    expect(bad.slice(0, 20)).toEqual([]);
  });
});
