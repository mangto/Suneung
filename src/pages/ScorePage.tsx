import { useMemo } from 'react';
import { GradeBox, ResultBox, Seg, TamSelect, fmt } from '../components/common';
import { IconArrow, IconInfo } from '../components/Icons';
import { navigate } from '../lib/router';
import { useScores } from '../lib/store';
import { useAnalysis } from '../lib/useAnalysis';
import { EMPTY_INPUTS, GRADE_CLASS, isOk, KOR_SEL, MATH_SEL, vbOf, type Inputs } from '../lib/suneung';
import type { KorSel, MathSel } from '../engine/types';

const GRADES = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export default function ScorePage() {
  const { inputs, setInputs, derived } = useScores();
  const set = (f: (p: Inputs) => Inputs) => setInputs(f);
  const raw = inputs.mode === 'raw';

  const sums = useMemo(() => {
    const parts = [derived.kor, derived.math, ...derived.tam].filter(isOk);
    const tv = derived.tam.filter(isOk).map((t) => vbOf(t.pct));
    return {
      n: parts.length,
      std: parts.reduce((s, x) => s + x.std, 0),
      pct: parts.reduce((s, x) => s + x.pct, 0),
      vb: isOk(derived.kor) && isOk(derived.math) && tv.length === 2 && tv.every((x) => x !== undefined)
        ? derived.kor.std + derived.math.std + (tv[0] as number) + (tv[1] as number)
        : null,
    };
  }, [derived]);

  const chips: [string, number | null][] = [
    ['국어', isOk(derived.kor) ? derived.kor.grade : null],
    ['수학', isOk(derived.math) ? derived.math.grade : null],
    ['영어', derived.eng],
    ['한국사', derived.hist],
    ['탐1', isOk(derived.tam[0]) ? derived.tam[0].grade : null],
    ['탐2', isOk(derived.tam[1]) ? derived.tam[1].grade : null],
  ];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>성적 입력</h1>
          <p>가채점 원점수(또는 표준점수)를 넣으면 표준점수·백분위·등급과 대학별 환산점수·합격 예측이 바로 계산됩니다.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Seg label="입력 방식" value={inputs.mode} onChange={(v) => set((p) => ({ ...p, mode: v }))}
            options={[{ v: 'raw', label: '원점수' }, { v: 'std', label: '표준점수' }]} />
          {raw && (
            <Seg label="표준점수 기준" value={inputs.basis} onChange={(v) => set((p) => ({ ...p, basis: v }))}
              options={[{ v: 'html', label: '가채점 자료 기준' }, { v: 'analyzer', label: '분석기 기준' }]} />
          )}
        </div>
      </div>

      {raw && (
        <div className="notice">
          <IconInfo />
          <span>
            <b>분석기 기준</b>은 고속성장분석기 표점표를 그대로 씁니다. <b>가채점 자료 기준</b>은 설명회 자료가 매긴 내 순위(백분위)를
            분석기 분포에서 같은 백분위의 표점으로 옮겨 계산하므로, 어느 쪽이든 지원선과 같은 분포 위에서 비교됩니다.
          </span>
        </div>
      )}

      <div className="grid grid-inputs">
        {/* 국어 */}
        <section className="card card-pad score-card" aria-labelledby="h-kor">
          <h3 id="h-kor">국어 <em>{raw ? '공통 76 + 선택 24' : '표준점수'}</em></h3>
          <div className="stack">
            <div className="field">
              <label htmlFor="k-sel">선택과목</label>
              <select id="k-sel" className="select" value={inputs.kor.sel}
                onChange={(e) => set((p) => ({ ...p, kor: { ...p.kor, sel: e.target.value as KorSel } }))}>
                {KOR_SEL.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
              </select>
            </div>
            {raw ? (
              <div className="row2">
                <NumField id="k-c" label="공통 원점수" max={76} value={inputs.kor.common} onChange={(v) => set((p) => ({ ...p, kor: { ...p.kor, common: v } }))} />
                <NumField id="k-e" label="선택 원점수" max={24} value={inputs.kor.choice} onChange={(v) => set((p) => ({ ...p, kor: { ...p.kor, choice: v } }))} />
              </div>
            ) : (
              <NumField id="k-s" label="표준점수" max={200} value={inputs.kor.std} onChange={(v) => set((p) => ({ ...p, kor: { ...p.kor, std: v } }))} />
            )}
          </div>
          <ResultBox r={derived.kor} empty={raw ? '공통·선택 원점수를 입력하세요' : '표준점수를 입력하세요'} />
        </section>

        {/* 수학 */}
        <section className="card card-pad score-card" aria-labelledby="h-math">
          <h3 id="h-math">수학 <em>{raw ? '공통 74 + 선택 26' : '표준점수'}</em></h3>
          <div className="stack">
            <div className="field">
              <label htmlFor="m-sel">선택과목</label>
              <select id="m-sel" className="select" value={inputs.math.sel}
                onChange={(e) => set((p) => ({ ...p, math: { ...p.math, sel: e.target.value as MathSel } }))}>
                {MATH_SEL.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
              </select>
            </div>
            {raw ? (
              <div className="row2">
                <NumField id="m-c" label="공통 원점수" max={74} value={inputs.math.common} onChange={(v) => set((p) => ({ ...p, math: { ...p.math, common: v } }))} />
                <NumField id="m-e" label="선택 원점수" max={26} value={inputs.math.choice} onChange={(v) => set((p) => ({ ...p, math: { ...p.math, choice: v } }))} />
              </div>
            ) : (
              <NumField id="m-s" label="표준점수" max={200} value={inputs.math.std} onChange={(v) => set((p) => ({ ...p, math: { ...p.math, std: v } }))} />
            )}
          </div>
          <ResultBox r={derived.math} empty={raw ? '공통·선택 원점수를 입력하세요' : '표준점수를 입력하세요'} />
        </section>

        {/* 영어 · 한국사 */}
        <section className="card card-pad score-card" aria-labelledby="h-eh">
          <h3 id="h-eh">영어 · 한국사 <em>절대평가 등급</em></h3>
          <div className="stack">
            <div className="row2">
              <div className="field">
                <label htmlFor="e-g">영어 등급</label>
                <select id="e-g" className="select" value={inputs.eng} onChange={(e) => set((p) => ({ ...p, eng: e.target.value }))}>
                  <option value="">선택</option>
                  {GRADES.map((g) => <option key={g} value={g}>{g}등급</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="h-g">한국사 등급</label>
                <select id="h-g" className="select" value={inputs.hist} onChange={(e) => set((p) => ({ ...p, hist: e.target.value }))}>
                  <option value="">선택</option>
                  {GRADES.map((g) => <option key={g} value={g}>{g}등급</option>)}
                </select>
              </div>
            </div>
          </div>
          <div className="res">
            {derived.eng ? <GradeBox g={derived.eng} /> : null}
            {derived.hist ? <GradeBox g={derived.hist} /> : null}
            <span className="muted small">
              {derived.eng && derived.hist ? '영어 · 한국사 등급' : '영어 원점수 90↑ 1등급(10점 간격), 한국사 40↑ 1등급(5점 간격)'}
            </span>
          </div>
        </section>

        {/* 탐구 */}
        {[0, 1].map((i) => {
          const t = inputs.tam[i];
          const r = derived.tam[i];
          const vb = isOk(r) ? vbOf(r.pct) : undefined;
          const dup = i === 1 && derived.dupTam;
          return (
            <section key={i} className="card card-pad score-card" aria-labelledby={`h-t${i}`}>
              <h3 id={`h-t${i}`}>탐구 {i + 1} <em>{raw ? '원점수 0~50' : '표준점수'}</em></h3>
              <div className="stack">
                <div className="field">
                  <label htmlFor={`t${i}-s`}>과목</label>
                  <TamSelect id={`t${i}-s`} value={t.key}
                    onChange={(v) => set((p) => ({ ...p, tam: p.tam.map((x, j) => (j === i ? { ...x, key: v } : x)) }))} />
                </div>
                {raw ? (
                  <NumField id={`t${i}-r`} label="원점수" max={50} value={t.raw}
                    onChange={(v) => set((p) => ({ ...p, tam: p.tam.map((x, j) => (j === i ? { ...x, raw: v } : x)) }))} />
                ) : (
                  <NumField id={`t${i}-std`} label="표준점수" max={100} value={t.std}
                    onChange={(v) => set((p) => ({ ...p, tam: p.tam.map((x, j) => (j === i ? { ...x, std: v } : x)) }))} />
                )}
              </div>
              {dup ? (
                <div className="res"><span className="err" role="alert">탐구 1과 다른 과목을 고르세요</span></div>
              ) : (
                <ResultBox r={r} empty={raw ? '원점수를 입력하세요' : '표준점수를 입력하세요'}
                  extra={[['변환표점', vb !== undefined ? vb.toFixed(2) : <span className="muted">자료 없음</span>]]} />
              )}
            </section>
          );
        })}
      </div>

      <div className="summary" aria-live="polite">
        <div><span>표준점수 합 (국·수·탐)</span><b>{sums.n ? sums.std : '–'}</b><small>{sums.n}개 영역 반영</small></div>
        <div><span>백분위 합 (국·수·탐)</span><b>{sums.n ? sums.pct : '–'}</b><small>탐구 2과목 포함</small></div>
        <div><span>국·수 표점 + 탐구 변표</span><b>{sums.vb !== null ? fmt(sums.vb, 2) : '–'}</b><small>사과탐 공통 변표(백분위 80↑)</small></div>
        <div>
          <span>등급</span>
          <div className="grades">
            {chips.map(([n, g]) => (
              <i key={n} className={`chip ${g ? GRADE_CLASS(g) : 'g6'}`} style={{ fontStyle: 'normal' }}>{n} {g ?? '–'}</i>
            ))}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        <button className="btn" onClick={() => setInputs((p) => ({ ...EMPTY_INPUTS, mode: p.mode, basis: p.basis }))}>입력 초기화</button>
        <span style={{ flex: 1 }} />
        <button className="btn" onClick={() => navigate('univ')}>대학별 환산 보기</button>
        <button className="btn primary" onClick={() => navigate('predict')}>합격 예측 보기 <IconArrow /></button>
      </div>

      <QuickVerdicts />
    </>
  );
}

function NumField({ id, label, value, onChange, max }: { id: string; label: string; value: string; onChange: (v: string) => void; max: number }) {
  const n = Number(value);
  const bad = value !== '' && (!Number.isInteger(n) || n < 0 || n > max);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} className="input" type="number" inputMode="numeric" min={0} max={max} placeholder={`0~${max}`}
        value={value} aria-invalid={bad} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function QuickVerdicts() {
  const { result, complete } = useAnalysis();
  const counts = useMemo(() => {
    const c: Record<string, number> = { 적정: 0, 예상: 0, 소신: 0, 위험: 0 };
    result?.rows.forEach((r) => { if (r.j.verdict in c) c[r.j.verdict]++; });
    return c;
  }, [result]);
  if (!complete) {
    return <p className="muted small" style={{ marginTop: 16 }}>국어·수학·영어·한국사·탐구 2과목을 모두 입력하면 전국 약 6,500개 모집단위의 합격 가능성이 계산됩니다.</p>;
  }
  if (!result) return null;
  return (
    <section style={{ marginTop: 20 }}>
      <h2 className="sec">내 성적으로 본 모집단위 판정</h2>
      <div className="kpis">
        {([['적정', '합격률 80%↑'], ['예상', '50~79%'], ['소신', '20~49%'], ['위험', '20% 미만']] as const).map(([k, d]) => (
          <button key={k} className="kpi kpi-btn" onClick={() => navigate('predict')}>
            <span><span className={`v v-${k}`}>{k === '위험' ? '소신↓' : k}</span></span>
            <b>{counts[k].toLocaleString()}</b>
            <small>{d}</small>
          </button>
        ))}
      </div>
    </section>
  );
}
