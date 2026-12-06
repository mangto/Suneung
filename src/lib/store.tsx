import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { derive, EMPTY_INPUTS, type Derived, type Inputs } from './suneung';

const KEY = 'kice27.inputs.v2';
const OLD_KEY = 'kice27.inputs.v1'; // v1은 기본 표점 기준이 가채점 자료였음 → 점수는 유지하고 기준만 분석기로

function load(): Inputs {
  try {
    let raw = localStorage.getItem(KEY);
    let migrated = false;
    if (!raw) {
      raw = localStorage.getItem(OLD_KEY);
      migrated = !!raw;
    }
    if (!raw) return EMPTY_INPUTS;
    const v = JSON.parse(raw) as Partial<Inputs>;
    if (migrated) v.basis = 'analyzer';
    return { ...EMPTY_INPUTS, ...v, kor: { ...EMPTY_INPUTS.kor, ...v.kor }, math: { ...EMPTY_INPUTS.math, ...v.math } };
  } catch {
    return EMPTY_INPUTS;
  }
}

interface Ctx {
  inputs: Inputs;
  setInputs: (f: (prev: Inputs) => Inputs) => void;
  derived: Derived;
}
const ScoreCtx = createContext<Ctx | null>(null);

export function ScoreProvider({ children }: { children: ReactNode }) {
  const [inputs, setState] = useState<Inputs>(load);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(inputs));
    } catch {
      /* 저장 불가 환경 무시 */
    }
  }, [inputs]);
  const derived = useMemo(() => derive(inputs), [inputs]);
  const value = useMemo(() => ({ inputs, setInputs: setState, derived }), [inputs, derived]);
  return <ScoreCtx.Provider value={value}>{children}</ScoreCtx.Provider>;
}

export function useScores() {
  const c = useContext(ScoreCtx);
  if (!c) throw new Error('ScoreProvider 필요');
  return c;
}
