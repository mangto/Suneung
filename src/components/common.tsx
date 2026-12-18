import type { ReactNode } from 'react';
import type { Verdict } from '../engine/analyzer';
import { GRADE_CLASS, isOk, TAMS, type ConvResult } from '../lib/suneung';

export function GradeBox({ g }: { g: number }) {
  return (
    <div className={`gb ${GRADE_CLASS(g)}`} aria-label={`${g}등급`}>
      {g}
      <small>등급</small>
    </div>
  );
}

export function ResultBox({ r, empty, extra }: { r: ConvResult; empty: string; extra?: [string, ReactNode][] }) {
  if (!r) return <div className="res"><span className="muted small">{empty}</span></div>;
  if (!isOk(r)) return <div className="res"><span className="err" role="alert">{r.error}</span></div>;
  return (
    <div className="res">
      <GradeBox g={r.grade} />
      <dl>
        <dt>표준점수</dt><dd>{r.htmlStd ?? r.std}{r.note
          ? <span className="src-tag" title={r.est !== undefined ? `보정 전 추정 ${r.est}` : undefined}> {r.note}</span>
          : r.approx && <span className="src-tag" title="선택과목별 공식 환산이 없어 분포로 추정"> 추정</span>}</dd>
        {r.htmlStd !== undefined && r.htmlStd !== r.std && (
          <><dt title="같은 백분위의 분석기 표점 — 환산·합격 예측에 사용">분석기 환산</dt><dd>{r.std}</dd></>
        )}
        <dt>백분위</dt><dd>{r.pct}</dd>
        {extra?.map(([k, v]) => (
          <span key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></span>
        ))}
      </dl>
      {r.src === 'analyzer' && <span className="src-tag" title="가채점 분석 자료 범위 밖이라 분석기 표로 계산">분석기 표</span>}
    </div>
  );
}

export function VerdictBadge({ v, reason }: { v: Verdict; reason?: string }) {
  return (
    <span className={`v v-${v}`} title={reason}>
      {v === '위험' ? '소신↓' : v}
      {reason && v === '제외' ? <span className="sr-only">: {reason}</span> : null}
    </span>
  );
}

export const VERDICT_COLOR: Record<Verdict, string> = {
  적정: 'var(--v-safe)', 예상: 'var(--v-mid)', 소신: 'var(--v-reach)', 위험: 'var(--v-risk)', 제외: 'var(--v-out)', 정보없음: 'var(--v-out)',
};

export function Prob({ p, v }: { p: number | null; v: Verdict }) {
  if (p === null) return <span className="muted">–</span>;
  return (
    <span className="prob">
      <span className="prob-bar" aria-hidden><i style={{ width: `${p}%`, background: VERDICT_COLOR[v] }} /></span>
      <b className="num" style={{ minWidth: 34, textAlign: 'right' }}>{p.toFixed(0)}%</b>
    </span>
  );
}

export function TamSelect({ value, onChange, id }: { value: string; onChange: (v: string) => void; id?: string }) {
  return (
    <select id={id} className="select" value={value} onChange={(e) => onChange(e.target.value)}>
      <optgroup label="사회탐구">
        {TAMS.filter((t) => t.group === '사탐').map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
      </optgroup>
      <optgroup label="과학탐구">
        {TAMS.filter((t) => t.group === '과탐').map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
      </optgroup>
    </select>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: {
  value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.v} type="button" aria-pressed={value === o.v} onClick={() => onChange(o.v)}>{o.label}</button>
      ))}
    </div>
  );
}

export const fmt = (n: number | null | undefined, d = 2) =>
  n === null || n === undefined || !Number.isFinite(n) ? '–' : Number(n.toFixed(d)).toLocaleString('ko-KR', { maximumFractionDigits: d });

export const fmtPct = (n: number | null | undefined) =>
  n === null || n === undefined ? '–' : n < 0.001 ? '<0.01%' : `${n < 1 ? n.toFixed(2) : n < 10 ? n.toFixed(1) : n.toFixed(0)}%`;

export function Loading({ label = '분석 데이터 불러오는 중' }: { label?: string }) {
  return (
    <div className="empty" role="status"><span className="spinner" /> <span style={{ marginLeft: 8 }}>{label}…</span></div>
  );
}

/** 켜고 끄는 스위치(role=switch) */
export function Switch({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} className="switch" title={hint} onClick={() => onChange(!checked)}>
      <span className="switch-track" aria-hidden><span className="switch-thumb" /></span>
      <span>{label}</span>
    </button>
  );
}
