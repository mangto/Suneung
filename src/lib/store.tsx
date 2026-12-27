import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { derive, EMPTY_INPUTS, isOk, tamByKey, type ConvResult, type Derived, type Inputs } from './suneung';

const KEY = 'kice27.inputs.v5';
const HAS_LOCAL_API = import.meta.env.DEV || import.meta.env.MODE === 'selfhost';
// 이전 버전 저장값은 점수는 유지하고 표점 기준만 새 기본값(실채점)으로
const OLD_KEYS = ['kice27.inputs.v4', 'kice27.inputs.v3', 'kice27.inputs.v2', 'kice27.inputs.v1'];

function load(): Inputs {
  try {
    let raw = localStorage.getItem(KEY);
    let migrated = false;
    let from = '';
    for (const k of OLD_KEYS) {
      if (raw) break;
      raw = localStorage.getItem(k);
      migrated = !!raw;
      if (raw) from = k;
    }
    if (!raw) return EMPTY_INPUTS;
    const v = JSON.parse(raw) as Partial<Inputs>;
    if (migrated && from !== 'kice27.inputs.v3' && from !== 'kice27.inputs.v4') v.basis = 'official';
    if (migrated) v.histYear = false; // v5: 유사 연도 구조 기본 꺼짐(입시기관 추정과 비교해 기본 추정이 더 가까움)
    return norm(v);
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

const norm = (v: Partial<Inputs>): Inputs => ({
  ...EMPTY_INPUTS, ...v, kor: { ...EMPTY_INPUTS.kor, ...v.kor }, math: { ...EMPTY_INPUTS.math, ...v.math },
});

/** 터미널에 찍을 한 줄 요약 */
function summarize(inp: Inputs, d: Derived): Record<string, string> {
  const s = (r: ConvResult) => (isOk(r) ? `${r.htmlStd ?? r.std}(${r.pct}) ${r.grade}등급` : '–');
  const out: Record<string, string> = {
    국어: `${inp.kor.sel} ${s(d.kor)}`,
    수학: `${inp.math.sel} ${s(d.math)}`,
    영어: d.eng ? `${d.eng}등급` : '–',
    한국사: d.hist ? `${d.hist}등급` : '–',
  };
  inp.tam.forEach((t, i) => (out[`탐${i + 1}`] = `${tamByKey(t.key)?.label ?? t.key} ${s(d.tam[i])}`));
  const ok = [d.kor, d.math, ...d.tam].filter(isOk);
  if (ok.length) out.total = `표점합 ${ok.reduce((a, r) => a + (r.htmlStd ?? r.std), 0)} · 백분위합 ${ok.reduce((a, r) => a + r.pct, 0)} · 기준 ${({ official: '실채점', analyzer: '분석기', html: '가채점 자료' } as const)[inp.basis]}`;
  return out;
}

/** 브라우저마다 다른 임의 ID(성적 기록 파일을 나누는 용도) */
function clientId(): string {
  try {
    let id = localStorage.getItem('kice27.client');
    if (!id) {
      id = crypto.randomUUID().slice(0, 8);
      localStorage.setItem('kice27.client', id);
    }
    return id;
  } catch {
    return 'unknown';
  }
}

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

  // 성적은 이 브라우저에만 보관(다른 사람에게 보이지 않음).
  // 입력이 바뀌면 1초 뒤 PC에 '브라우저별'로 기록하고 서버 터미널에 출력합니다(서버에서 불러오지는 않음).
  useEffect(() => {
    if (!HAS_LOCAL_API || inputs === EMPTY_INPUTS) return;
    if (![derived.kor, derived.math, ...derived.tam].some(isOk) && !derived.eng && !derived.hist) return; // 아직 점수 없음
    const t = setTimeout(() => {
      fetch('api/scores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client: clientId(), inputs, summary: summarize(inputs, derived) }),
      }).catch(() => {});
    }, 1000);
    return () => clearTimeout(t);
  }, [inputs, derived]);
  // 성적표 보정 데이터가 바뀌면 PC(data/anchors/<브라우저ID>.json)에도 기록 → 나중에 재추정할 때 사용
  const anchorsKey = JSON.stringify(inputs.anchors);
  const firstAnchors = useMemo(() => anchorsKey, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!HAS_LOCAL_API) return;
    if (anchorsKey === firstAnchors && !inputs.anchors.length) return;
    const t = setTimeout(() => {
      fetch('api/anchors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client: clientId(), anchors: inputs.anchors }),
      }).catch(() => {});
    }, 800);
    return () => clearTimeout(t);
  }, [anchorsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo(() => ({ inputs, setInputs: setState, derived }), [inputs, derived]);
  return <ScoreCtx.Provider value={value}>{children}</ScoreCtx.Provider>;
}

export function useScores() {
  const c = useContext(ScoreCtx);
  if (!c) throw new Error('ScoreProvider 필요');
  return c;
}
