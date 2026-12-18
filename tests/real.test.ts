import { describe, expect, it } from 'vitest';
import { Engine } from '../src/engine/analyzer';
import type { AnalyzerData, ConvData, CumulData, UnitRow } from '../src/engine/types';
import A0 from '../src/data/analyzer.json';
import U0 from '../src/data/units.json';
import AR from '../src/data/real/analyzer.json';
import CR from '../src/data/real/conv.json';
import CUR from '../src/data/real/cumul.json';
import UR from '../src/data/real/units.json';
import { derive, EMPTY_INPUTS, isOk, OFF } from '../src/lib/suneung';

const conv = CR as unknown as ConvData;
const cumul = CUR as unknown as CumulData;
const units = UR as unknown as UnitRow[];
const E = new Engine(AR as unknown as AnalyzerData, conv, cumul);

describe('실채점 데이터 사본(src/data/real)', () => {
  it('국어·수학·탐구 표가 평가원 표점·백분위·등급', () => {
    const k = conv.subjects['국어'];
    expect(Math.max(...k.std)).toBe(139);
    for (let i = 0; i < k.std.length; i++) expect([k.pct[i], k.grade[i]]).toEqual(OFF.kor.tbl[String(k.std[i])]);
    const p = conv.subjects['물리학 Ⅰ'];
    for (let i = 0; i < p.std.length; i++) expect([p.pct[i], p.grade[i]]).toEqual(OFF.tam['물리학Ⅰ'].tbl[String(p.std[i])]);
  });

  it('★표점합·★백분위합이 공식 점수로 계산됨', () => {
    const st = { kor: { sel: '언매' as const, std: 131 }, math: { sel: '미적' as const, std: 128 }, eng: 2, hist: 3, tam: [{ subject: '물리학 Ⅰ', std: 64 }, { subject: '사회·문화', std: 60 }] };
    const run = E.run(st);
    expect(run.formula('★표점합').suneung).toBeCloseTo(131 + 128 + 64 + 60, 6);
    // 분석기 ★백분위합은 탐구 백분위를 절반씩 반영
    const pct = OFF.kor.tbl['131'][0] + OFF.math.tbl['128'][0] + (OFF.tam['물리학Ⅰ'].tbl['64'][0] + OFF.tam['사회·문화'].tbl['60'][0]) / 2;
    expect(run.formula('★백분위합').suneung).toBeCloseTo(pct, 6);
  });

  it('누백표는 점수 내림차순, 지원선은 모집단위·순서 그대로', () => {
    for (const t of Object.values(cumul.tables)) for (const a of [t.i, t.m]) {
      if (!a) continue;
      const v = a.filter((x): x is number => x !== null);
      for (let i = 1; i < v.length; i++) expect(v[i]).toBeLessThanOrEqual(v[i - 1]);
    }
    const u0 = U0 as unknown as UnitRow[];
    expect(units.length).toBe(u0.length);
    for (let i = 0; i < units.length; i += 97) {
      expect(units[i][0]).toBe(u0[i][0]);
      expect(units[i][19]).toBe(u0[i][19]);
      expect(units[i][6]).toBe(u0[i][6]); // 예상 누백은 그대로
      const [a, b, c] = [units[i][5], units[i][6], units[i][7]];
      if (a !== null && b !== null && c !== null) { expect(a).toBeLessThanOrEqual(b); expect(b).toBeLessThanOrEqual(c); } // 적정 ≤ 예상 ≤ 소신(누백)
      const [hi, mid, lo] = [units[i][2], units[i][3], units[i][4]];
      if (hi !== null && mid !== null && lo !== null) { expect(hi).toBeGreaterThanOrEqual(mid - 1e-6); expect(mid).toBeGreaterThanOrEqual(lo - 1e-6); }
    }
    expect(Object.keys((AR as unknown as AnalyzerData).formulas).length).toBe(Object.keys((A0 as unknown as AnalyzerData).formulas).length);
  });

  it('실채점 데이터 켜면 엔진에 공식 표점 그대로, 끄면 분석기 표점(link)', () => {
    const inp = { ...EMPTY_INPUTS, mode: 'std' as const, kor: { ...EMPTY_INPUTS.kor, std: '130' }, math: { ...EMPTY_INPUTS.math, std: '104' } };
    const on = derive(inp), off = derive({ ...inp, real: false });
    expect(on.real).toBe(true);
    expect(on.student.kor?.std).toBe(130);
    expect(on.student.math?.std).toBe(104);
    expect(off.real).toBe(false);
    expect(off.student.math?.std).toBe(OFF.math.link['104']);
    expect(isOk(on.math) && on.math.pct).toBe(OFF.math.tbl['104'][0]);
  });
});

import { conservativeUnits, type Risk } from '../src/lib/suneung';
import RISK from '../src/data/real/risk.json';
describe('보수적 보정 슬라이더', () => {
  it('0이면 그대로, 클수록 지원선이 높아지고 적정≥예상≥소신 유지', () => {
    expect(conservativeUnits(units, 0)).toBe(units);
    const R = RISK as unknown as Risk; const a = conservativeUnits(units, 1, R), b = conservativeUnits(units, 2, R);
    for (let i = 0; i < units.length; i += 53) {
      const u = units[i];
      if (typeof u[3] !== 'number' || typeof u[6] !== 'number') continue;
      expect(a[i][3]! as number).toBeGreaterThanOrEqual(u[3] - 1e-9);
      expect(b[i][3]! as number).toBeGreaterThanOrEqual((a[i][3] as number) - 1e-9);
      expect(b[i][2]! as number).toBeGreaterThanOrEqual(b[i][3] as number);
      expect(b[i][3]! as number).toBeGreaterThanOrEqual(b[i][4] as number);
    }
  });
});
