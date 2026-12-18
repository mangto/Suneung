import { useEffect, useMemo, useState } from 'react';
import { Engine, type FormulaResult, type UnitJudgement } from '../engine/analyzer';
import type { AnalyzerData, ConvData, CumulData, UnitRow } from '../engine/types';
import { useScores } from './store';
import { conservativeUnits, type Risk } from './suneung';

export interface Bundle {
  engine: Engine;
  units: UnitRow[];
  risk?: Risk;
}

const pending: Partial<Record<'real' | 'analyzer', Promise<Bundle>>> = {};

/**
 * 큰 데이터(환산표·누백표·모집단위)는 필요할 때 한 번만 불러옵니다.
 * real: 실채점 점수로 다시 만든 사본(src/data/real, scripts/rebase) / analyzer: 분석기 원본
 */
export function loadBundle(kind: 'real' | 'analyzer' = 'real'): Promise<Bundle> {
  const make = () => (kind === 'real'
    ? Promise.all([import('../data/real/analyzer.json'), import('../data/real/conv.json'), import('../data/real/cumul.json'), import('../data/real/units.json')])
    : Promise.all([import('../data/analyzer.json'), import('../data/conv.json'), import('../data/cumul.json'), import('../data/units.json')])
  ).then(async ([a, c, cu, u]) => ({
    engine: new Engine(a.default as unknown as AnalyzerData, c.default as unknown as ConvData, cu.default as unknown as CumulData),
    units: u.default as unknown as UnitRow[],
    risk: (await import('../data/real/risk.json')).default as unknown as Risk, // 학과별 보수적 보정(모집단위 순서는 두 자료가 같음)
  }));
  return (pending[kind] ??= make());
}

export function useBundle(kind: 'real' | 'analyzer' = 'real') {
  const [b, setB] = useState<{ kind: string; bundle: Bundle } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    loadBundle(kind).then((x) => alive && setB({ kind, bundle: x })).catch((e) => alive && setErr(String(e)));
    return () => { alive = false; };
  }, [kind]);
  return { bundle: b && b.kind === kind ? b.bundle : null, error: err };
}

export interface UnitResult {
  i: number;
  u: UnitRow;
  j: UnitJudgement;
  f: FormulaResult;
}

/** 현재 성적으로 모든 모집단위를 판정 */
export function useAnalysis() {
  const { derived, inputs } = useScores();
  const { bundle, error } = useBundle(derived.real ? 'real' : 'analyzer');
  const naesin = useMemo(() => {
    const o: Record<string, number> = {};
    for (const [k, v] of Object.entries(inputs.naesin)) if (v !== '' && Number.isFinite(+v)) o[k] = +v;
    return o;
  }, [inputs.naesin]);

  const result = useMemo(() => {
    if (!bundle) return null;
    const run = bundle.engine.run(derived.student, naesin);
    const units = conservativeUnits(bundle.units, inputs.conservative ?? 0, bundle.risk);
    const rows: UnitResult[] = units.map((u, i) => ({ i, u, j: run.judge(u), f: run.formula(u[19]) }));
    return { run, rows };
  }, [bundle, derived.student, naesin, inputs.conservative]);

  return { bundle, error, result, ready: !!result, complete: derived.complete };
}
