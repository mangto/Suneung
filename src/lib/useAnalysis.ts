import { useEffect, useMemo, useState } from 'react';
import { Engine, type FormulaResult, type UnitJudgement } from '../engine/analyzer';
import type { AnalyzerData, ConvData, CumulData, UnitRow } from '../engine/types';
import { useScores } from './store';

export interface Bundle {
  engine: Engine;
  units: UnitRow[];
}

let pending: Promise<Bundle> | null = null;

/** 큰 데이터(환산표·누백표·모집단위)는 필요할 때 한 번만 불러옵니다. */
export function loadBundle(): Promise<Bundle> {
  if (!pending) {
    pending = Promise.all([
      import('../data/analyzer.json'),
      import('../data/conv.json'),
      import('../data/cumul.json'),
      import('../data/units.json'),
    ]).then(([a, c, cu, u]) => ({
      engine: new Engine(a.default as unknown as AnalyzerData, c.default as ConvData, cu.default as unknown as CumulData),
      units: u.default as unknown as UnitRow[],
    }));
  }
  return pending;
}

export function useBundle() {
  const [b, setB] = useState<Bundle | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    loadBundle().then((x) => alive && setB(x)).catch((e) => alive && setErr(String(e)));
    return () => { alive = false; };
  }, []);
  return { bundle: b, error: err };
}

export interface UnitResult {
  i: number;
  u: UnitRow;
  j: UnitJudgement;
  f: FormulaResult;
}

/** 현재 성적으로 모든 모집단위를 판정 */
export function useAnalysis() {
  const { bundle, error } = useBundle();
  const { derived, inputs } = useScores();
  const naesin = useMemo(() => {
    const o: Record<string, number> = {};
    for (const [k, v] of Object.entries(inputs.naesin)) if (v !== '' && Number.isFinite(+v)) o[k] = +v;
    return o;
  }, [inputs.naesin]);

  const result = useMemo(() => {
    if (!bundle) return null;
    const run = bundle.engine.run(derived.student, naesin);
    const rows: UnitResult[] = bundle.units.map((u, i) => ({ i, u, j: run.judge(u), f: run.formula(u[19]) }));
    return { run, rows };
  }, [bundle, derived.student, naesin]);

  return { bundle, error, result, ready: !!result, complete: derived.complete };
}
