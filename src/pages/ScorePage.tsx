import { useMemo, useState } from 'react';
import { GradeBox, Prob, ResultBox, Seg, Switch, TamSelect, fmt, fmtPct } from '../components/common';
import UnitDrawer from '../components/UnitDrawer';
import ConservativeSlider from '../components/ConservativeSlider';
import type { Verdict } from '../engine/analyzer';
import { IconArrow, IconInfo } from '../components/Icons';
import { navigate } from '../lib/router';
import { useScores } from '../lib/store';
import { useAnalysis, type UnitResult } from '../lib/useAnalysis';
import { cardStdOf, donorLabel, EMPTY_INPUTS, OFF, GRADE_CLASS, isOk, KOR_SEL, MATH_SEL, setCardStd, vbOf, type Inputs } from '../lib/suneung';
import type { KorSel, MathSel } from '../engine/types';

const GRADES = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export default function ScorePage() {
  const { inputs, setInputs, derived } = useScores();
  const set = (f: (p: Inputs) => Inputs) => setInputs(f);
  const raw = inputs.mode === 'raw';
  const calibAvail = raw && inputs.basis === 'official';
  const calibOn = calibAvail && inputs.calib;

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
              options={[{ v: 'official', label: '실채점' }, { v: 'analyzer', label: '분석기' }, { v: 'html', label: '가채점 자료' }]} />
          )}
          {(!raw || inputs.basis === 'official') && (
            <Switch label="실채점 데이터" checked={inputs.real} onChange={(v) => set((p) => ({ ...p, real: v }))}
              hint="대학 환산표·누백표·지원선을 실채점 표준점수·백분위·등급으로 다시 만든 사본으로 계산(공식 표점을 그대로 환산, 최상위권에 맞춰 보정). 적정·소신선은 과거 5개년 입결의 해마다 변동폭으로 다시 잡음. 끄면 기존처럼 공식 표점을 같은 누적 위치의 분석기 표점으로 옮겨 분석기 원본 자료로 계산" />
          )}
          <ConservativeSlider />
          {calibAvail && OFF.math.crux && OFF.kor.crux && (
            <Switch label="Crux 공식" checked={inputs.crux} onChange={(v) => set((p) => ({ ...p, crux: v }))}
              hint={`국어·수학 원점수→표점을 오르비 Crux Table의 최종 산출 공식(수험생 성적조사로 맞춘 선택과목별 직선식)으로 계산. 오르비 성적표 인증 ${OFF.kor.crux.check.n + OFF.math.crux.check.n}건과 대조: ${OFF.kor.crux.check.exact + OFF.math.crux.check.exact}건 일치, ±1점 ${OFF.kor.crux.check.within1 + OFF.math.crux.check.within1}건. 켜면 유사 연도 구조는 쓰지 않음`} />
          )}
          {calibAvail && !inputs.crux && OFF.math.hist && OFF.kor.hist && (
            <Switch label={`유사 연도 구조(${donorLabel(OFF.math.hist.donor).replace(' 수능', '')})`} checked={inputs.histYear}
              onChange={(v) => set((p) => ({ ...p, histYear: v }))}
              hint={`국어·수학 원점수→표점을 이번 분포와 가장 비슷한 과거 수능(국어 ${donorLabel(OFF.kor.hist.donor)}, 수학 ${donorLabel(OFF.math.hist.donor)})의 선택과목 순위로 계산. 과거 수능 백테스트 정확도: 국어 ${Math.round(OFF.kor.hist.backtest.exact * 100)}%(±1점 ${Math.round(OFF.kor.hist.backtest.within1 * 100)}%), 수학 ${Math.round(OFF.math.hist.backtest.exact * 100)}%(±1점 ${Math.round(OFF.math.hist.backtest.within1 * 100)}%) — 참고용`} />
          )}
          {calibAvail && (
            <Switch label="성적표 보정" checked={inputs.calib} onChange={(v) => set((p) => ({ ...p, calib: v }))}
              hint="국어·수학 카드에 성적표 표준점수 칸이 생기고, 넣은 값으로 같은 선택과목 추정을 보정합니다" />
          )}
        </div>
      </div>

      {raw && (
        <div className="notice">
          <IconInfo />
          <span>
            <b>실채점</b>은 평가원 공식 도수분포·등급컷으로 백분위·등급을 계산합니다. 탐구 원점수→표점은 공식 분포에 맞춘 과목별 환산식(오차 없음),
            국어·수학은 공식 자료에 선택과목별 환산이 없어 <b>추정</b>입니다({inputs.crux ? '수험생 성적조사로 맞춘 Crux 공식 사용, ' : ''}성적표의 표준점수를 ‘표준점수’ 입력으로 넣으면 정확).
            {derived.real
              ? <>대학 환산점수는 <b>실채점 점수 그대로</b> 계산하고, 누백표·지원선도 실채점 척도로 다시 만든 자료로 합격 예측합니다.</>
              : '대학 지원선과 같은 분석기 분포로 옮겨 합격 예측합니다.'}</span>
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
          {calibOn && (
            <div className="field" style={{ marginTop: 10 }}>
              <label htmlFor="k-card">성적표 표준점수 <span className="muted">(있으면 · 보정 데이터로 저장)</span></label>
              <input id="k-card" className="input" type="number" inputMode="numeric" placeholder={inputs.kor.common === '' || inputs.kor.choice === '' ? '먼저 원점수 입력' : '예: 131'}
                disabled={inputs.kor.common === '' || inputs.kor.choice === ''} value={cardStdOf(inputs, 'kor')}
                onChange={(e) => set((p) => setCardStd(p, 'kor', e.target.value))} />
            </div>
          )}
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
          {calibOn && (
            <div className="field" style={{ marginTop: 10 }}>
              <label htmlFor="m-card">성적표 표준점수 <span className="muted">(있으면 · 보정 데이터로 저장)</span></label>
              <input id="m-card" className="input" type="number" inputMode="numeric" placeholder={inputs.math.common === '' || inputs.math.choice === '' ? '먼저 원점수 입력' : '예: 131'}
                disabled={inputs.math.common === '' || inputs.math.choice === ''} value={cardStdOf(inputs, 'math')}
                onChange={(e) => set((p) => setCardStd(p, 'math', e.target.value))} />
            </div>
          )}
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

      {calibOn && <AnchorList />}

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
  const { result, complete, bundle } = useAnalysis();
  const [sel, setSel] = useState<Verdict | null>(null);
  const [open, setOpen] = useState<UnitResult | null>(null);
  const counts = useMemo(() => {
    const c: Record<string, number> = { 적정: 0, 예상: 0, 소신: 0, 위험: 0 };
    result?.rows.forEach((r) => { if (r.j.verdict in c) c[r.j.verdict]++; });
    return c;
  }, [result]);
  // 고른 판정의 모집단위: 입결 높은(예상 누백 낮은) 순, 수시이월 제외
  const list = useMemo(() => {
    if (!result || !sel) return [];
    return result.rows
      .filter((r) => r.j.verdict === sel && r.u[11] !== '수시이월')
      .sort((a, b) => (a.u[6] ?? 1e9) - (b.u[6] ?? 1e9));
  }, [result, sel]);
  const [more, setMore] = useState(30);
  if (!complete) {
    return <p className="muted small" style={{ marginTop: 16 }}>국어·수학·영어·한국사·탐구 2과목을 모두 입력하면 전국 약 6,500개 모집단위의 합격 가능성이 계산됩니다.</p>;
  }
  if (!result) return null;
  return (
    <section style={{ marginTop: 20 }}>
      <h2 className="sec">내 성적으로 본 모집단위 판정 <span className="muted small" style={{ fontWeight: 500 }}>· 눌러서 목록 보기</span></h2>
      <div className="kpis">
        {([['적정', '합격률 80%↑'], ['예상', '50~79%'], ['소신', '20~49%'], ['위험', '20% 미만']] as const).map(([k, d]) => (
          <button key={k} className="kpi kpi-btn" aria-pressed={sel === k} aria-controls="qv-list"
            onClick={() => { setSel(sel === k ? null : k); setMore(30); }}>
            <span><span className={`v v-${k}`}>{k === '위험' ? '소신↓' : k}</span></span>
            <b>{counts[k].toLocaleString()}</b>
            <small>{d}</small>
          </button>
        ))}
      </div>
      {sel && (
        <div id="qv-list" className="card" style={{ marginTop: 12 }}>
          <div className="card-head">
            <h3>{sel === '위험' ? '소신↓' : sel} 모집단위 {list.length.toLocaleString()}개</h3>
            <span className="tiny muted">입결 높은 순 · 행을 누르면 분석 결과</span>
          </div>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr><th>합격 확률</th><th className="l">대학</th><th className="l">모집단위</th><th>군</th>
                  <th className="r">내 점수</th><th className="r">예상점수</th><th className="r">차이</th><th className="r">내 누백</th><th className="r">예상 누백</th></tr>
              </thead>
              <tbody>
                {list.slice(0, more).map((r) => (
                  <tr key={r.i} className="click" tabIndex={0} onClick={() => setOpen(r)} onKeyDown={(e) => e.key === 'Enter' && setOpen(r)}>
                    <td><Prob p={r.j.prob} v={r.j.verdict} /></td>
                    <td className="l"><b>{r.u[0]}</b></td>
                    <td className="l">{r.u[1]}</td>
                    <td>{r.u[11]}</td>
                    <td className="r num">{fmt(r.j.score, 1)}</td>
                    <td className="r num">{fmt(r.u[3], 1)}</td>
                    <td className="r num" style={{ color: r.j.gap === null ? undefined : r.j.gap >= 0 ? 'var(--ok)' : 'var(--danger)' }}>
                      {r.j.gap === null ? '–' : (r.j.gap >= 0 ? '+' : '') + fmt(r.j.gap, 1)}
                    </td>
                    <td className="r num">{fmtPct(r.f.nb)}</td>
                    <td className="r num">{fmtPct(r.u[6])}</td>
                  </tr>
                ))}
                {!list.length && <tr><td colSpan={9} className="empty">해당 모집단위가 없습니다.</td></tr>}
              </tbody>
            </table>
          </div>
          <div style={{ display: 'flex', gap: 8, padding: 12 }}>
            {list.length > more && <button className="btn" onClick={() => setMore(more + 50)}>50개 더 보기</button>}
            <span style={{ flex: 1 }} />
            <button className="btn" onClick={() => navigate('predict', { v: sel })}>합격 예측에서 필터로 보기 <IconArrow /></button>
          </div>
        </div>
      )}
      {open && bundle && <UnitDrawer r={open} A={bundle.engine.A} years={bundle.engine.A.years} onClose={() => setOpen(null)} />}
    </section>
  );
}

const SEL_NAME: Record<string, string> = { 언매: '언어와 매체', 화작: '화법과 작문', 미적: '미적분', 기하: '기하', 확통: '확률과 통계' };

/** 저장된 성적표 보정 데이터 목록 */
function AnchorList() {
  const { inputs, setInputs } = useScores();
  const list = inputs.anchors;
  return (
    <section className="card card-pad" style={{ marginTop: 12 }} aria-labelledby="h-anchor">
      <h3 id="h-anchor" style={{ margin: 0, fontSize: 15 }}>성적표 보정 데이터 <span className="muted small">{list.length}개</span></h3>
      <p className="small muted" style={{ margin: '4px 0 8px' }}>
        국어·수학 카드에서 원점수와 성적표 표준점수를 넣을 때마다 한 줄씩 쌓입니다(본인·지인 성적표 모두 가능).
        같은 선택과목의 다른 원점수 조합은 ‘성적표 − 추정’ 차이의 중앙값만큼 보정됩니다. 원점수 조합이 다양할수록 정확해집니다.
      </p>
      {list.length ? (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th className="l">선택과목</th><th>공통</th><th>선택</th><th>성적표 표점</th><th /></tr></thead>
            <tbody>
              {list.map((a, i) => (
                <tr key={`${a.sel}-${a.c}-${a.e}`}>
                  <td className="l">{SEL_NAME[a.sel] ?? a.sel}</td><td>{a.c}</td><td>{a.e}</td><td><b>{a.std}</b></td>
                  <td><button className="btn" style={{ height: 30 }} aria-label={`${SEL_NAME[a.sel]} ${a.c}+${a.e} 삭제`}
                    onClick={() => setInputs((p) => ({ ...p, anchors: p.anchors.filter((_, j) => j !== i) }))}>삭제</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="small muted" style={{ margin: 0 }}>아직 없습니다.</p>}
    </section>
  );
}
