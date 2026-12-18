import { useEffect, useRef } from 'react';
import type { UnitResult } from '../lib/useAnalysis';
import type { AnalyzerData } from '../engine/types';
import { useScores } from '../lib/store';
import { yearLabel } from '../lib/router';
import { fmt, fmtPct, Prob, VerdictBadge } from './common';
import AGENCY from '../data/real/agency.json';
import { isOk } from '../lib/suneung';

/** 입시기관 실채점 배치표(국수탐2 표준점수 합, 영어 1등급 기준) — scripts/rebase/agency-2027.json */
const AG = AGENCY as Record<string, { src: string; sum: number; prev?: number | null }[]>;
import { IconX } from './Icons';

const VERDICT_TEXT: Record<string, string> = {
  적정: '합격률 80% 이상 점수(적정점수)보다 높습니다.',
  예상: '합격률 50%(예상점수) 이상, 80% 미만 구간입니다.',
  소신: '합격률 20%(소신점수) 이상, 50% 미만 구간입니다.',
  위험: '소신점수(합격률 20%)에 못 미칩니다.',
};

export default function UnitDrawer({ r, A, years, onClose }: { r: UnitResult; A: AnalyzerData; years: string[]; onClose: () => void }) {
  const { u, j, f } = r;
  const { derived } = useScores();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const fdef = A.formulas[u[19]];
  const nd = A.naesin[u[19]];
  const [hi, mid, lo] = [u[2], u[3], u[4]];

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="ud-title">
        <div className="drawer-head">
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="muted small">{[u[10], u[11] && `${u[11]}군`, u[13] && `${u[13]} ${u[14]}`].filter(Boolean).join(' · ')}</div>
            <h2 id="ud-title">{u[0]} <span style={{ fontWeight: 600 }}>{u[1]}</span></h2>
            <div className="small muted" style={{ marginTop: 4 }}>
              정원 {u[12] !== null && u[12] >= 1 ? `${u[12]}명` : u[12] !== null ? '수시이월' : '–'} · {u[18]} · {u[15]}
            </div>
          </div>
          <button ref={closeRef} className="icon-btn" onClick={onClose} aria-label="닫기"><IconX /></button>
        </div>
        <div className="drawer-body">
          <section className="card card-pad">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <VerdictBadge v={j.verdict} reason={j.reason} />
              {j.prob !== null && <div style={{ flex: 1, minWidth: 180 }}><Prob p={j.prob} v={j.verdict} /></div>}
            </div>
            <p className="small" style={{ margin: '8px 0 0' }}>
              {j.verdict === '제외' ? `지원 불가: ${j.reason}` : VERDICT_TEXT[j.verdict] ?? '판정 정보가 없습니다.'}
              {j.prob !== null && <span className="muted"> 확률은 적정 80%·예상 50%·소신 20% 지점을 잇는 곡선으로 추정한 값입니다{derived.real ? '(실채점 데이터: 적정·소신선은 과거 5개년 입결의 해마다 변동폭으로 잡음)' : ''}.</span>}
            </p>
            {hi !== null && mid !== null && lo !== null && j.score !== null && <CutBar s={j.score} hi={hi} mid={mid} lo={lo} />}
          </section>

          <section className="kv">
            <div><span>내 환산점수</span><b>{fmt(j.score, 2)}</b></div>
            <div><span>적정 (80%)</span><b>{fmt(hi, 2)}</b></div>
            <div><span>예상 (50%)</span><b>{fmt(mid, 2)}</b></div>
            <div><span>소신 (20%)</span><b>{fmt(lo, 2)}</b></div>
            <div><span>예상점수와 차이</span><b style={{ color: j.gap !== null ? (j.gap >= 0 ? 'var(--ok)' : 'var(--danger)') : undefined }}>{j.gap !== null ? (j.gap >= 0 ? '+' : '') + fmt(j.gap, 2) : '–'}</b></div>
          </section>

          {nd && <NaesinBox name={u[19]} def={f.naesin} max={nd.max} min={nd.min} />}

          <AgencyBox k={`${u[0]}|${u[1]}`} />

          <section className="card">
            <div className="card-head"><h3>누적백분위로 본 위치</h3><span className="tiny muted">낮을수록 상위</span></div>
            <div className="card-pad">
              <div className="kv" style={{ marginBottom: 12 }}>
                <div><span>내 누백(전체)</span><b>{fmtPct(f.nb)}</b></div>
                <div><span>2027 적정 누백</span><b>{fmtPct(u[5])}</b></div>
                <div><span>2027 예상 누백</span><b>{fmtPct(u[6])}</b></div>
                <div><span>2027 소신 누백</span><b>{fmtPct(u[7])}</b></div>
              </div>
              <PastChart years={years} pass={u[8]} p70={u[9]} mine={f.nb} />
            </div>
          </section>

          <section className="card">
            <div className="card-head"><h3>수능 반영 방법</h3><span className="tiny muted">환산식: {u[19]}</span></div>
            <div className="card-pad">
              <div className="kv">
                <div><span>반영 지표</span><b>{u[21] || '–'}</b></div>
                <div><span>반영 영역</span><b>{u[22] || '–'}</b></div>
                <div><span>수학·탐구 지정</span><b>{u[20] || '–'}</b></div>
                <div><span>탐구 과목 수</span><b>{u[23] ?? '–'}</b></div>
              </div>
              {u[24].some((x) => x) && (
                <>
                  <h3 className="sub">국어 · 수학 · 탐구 반영 비율(영어 제외)</h3>
                  <div className="ratio" aria-hidden>
                    {u[24].map((x, i) => <i key={i} style={{ width: `${(x ?? 0) * 100}%` }} />)}
                  </div>
                  <div className="legend">
                    <span><i style={{ background: '#e0782f' }} />국어 {fmt((u[24][0] ?? 0) * 100, 1)}%</span>
                    <span><i style={{ background: 'var(--primary-2)' }} />수학 {fmt((u[24][1] ?? 0) * 100, 1)}%</span>
                    <span><i style={{ background: '#0f8a7e' }} />탐구 {fmt((u[24][2] ?? 0) * 100, 1)}%</span>
                  </div>
                </>
              )}
              {fdef && (fdef.meta.sel || fdef.meta.wsel) && (
                <p className="small" style={{ marginBottom: 0 }}>
                  {fdef.meta.req && <>필수 <b>{fdef.meta.req}</b> · </>}
                  {fdef.meta.sel && <>선택 <b>{fdef.meta.sel}</b> </>}
                  {fdef.meta.wsel && <>가중 선택 <b>{fdef.meta.wsel}</b></>}
                </p>
              )}
              <h3 className="sub">영어 등급별 점수(1등급 대비)</h3>
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead><tr>{u[25].map((_, i) => <th key={i}>{i + 1}</th>)}</tr></thead>
                  <tbody><tr>{u[25].map((x, i) => <td key={i}>{x === null ? '–' : fmt(x, 2)}</td>)}</tr></tbody>
                </table>
              </div>
              <h3 className="sub">내 영역별 환산값</h3>
              <FormulaBreakdown r={r} />
            </div>
          </section>
        </div>
      </aside>
    </>
  );
}

/** 같은 모집단위의 입시기관 실채점 예상 합격선과 내 국수탐 표점합 */
function AgencyBox({ k }: { k: string }) {
  const { derived } = useScores();
  const rows = AG[k];
  if (!rows) return null;
  const parts = [derived.kor, derived.math, ...derived.tam];
  const mine = parts.every(isOk) && derived.tam.length === 2 ? parts.reduce((a, r) => a + (isOk(r) ? r.htmlStd ?? r.std : 0), 0) : null;
  return (
    <section className="card">
      <div className="card-head"><h3>입시기관 실채점 배치표</h3><span className="tiny muted">국수탐 표준점수 합 · 영어 1등급</span></div>
      <div className="card-pad">
        <div className="kv">
          {rows.map((r) => (
            <div key={r.src}><span>{r.src}{r.prev ? ` (작년 ${r.prev})` : ''}</span><b>{r.sum}</b></div>
          ))}
          <div><span>내 표점합</span><b style={{ color: mine === null ? undefined : mine >= Math.max(...rows.map((r) => r.sum)) ? 'var(--ok)' : mine < Math.min(...rows.map((r) => r.sum)) ? 'var(--danger)' : undefined }}>{mine ?? '–'}</b></div>
        </div>
        <p className="tiny muted" style={{ margin: '8px 0 0' }}>2026-12-11 종로학원·메가스터디 발표(베리타스알파 보도). 대학 환산식이 아닌 단순 표점합 기준이라 참고용입니다.</p>
      </div>
    </section>
  );
}

function FormulaBreakdown({ r }: { r: UnitResult }) {
  return (
    <div className="kv">
      <div><span>수능 환산</span><b>{fmt(r.f.suneung, 2)}</b></div>
      {r.f.naesin ? <div><span>내신</span><b>{fmt(r.f.naesin, 2)}</b></div> : null}
      <div><span>합계</span><b>{fmt(r.f.score, 2)}</b></div>
    </div>
  );
}

function NaesinBox({ name, def, max, min }: { name: string; def: number; max: number | null; min: number }) {
  const { inputs, setInputs } = useScores();
  const v = inputs.naesin[name] ?? '';
  return (
    <section className="card card-pad">
      <div className="field">
        <label htmlFor="nsn">내신 점수 ({name}) {max !== null && <span className="muted">· {min}~{max}</span>}</label>
        <input id="nsn" className="input" type="number" inputMode="decimal" step="0.01" value={v} placeholder={`미입력 시 기본값 ${fmt(def, 2)}`}
          onChange={(e) => setInputs((p) => ({ ...p, naesin: { ...p.naesin, [name]: e.target.value } }))} />
        <span className="tiny muted">
          {name.startsWith('서울') ? '서울대 교과평가: 평균 이상 0, 매우 불리 -3, 극히 불리 -6.' : '어디가(adiga.kr) 성적분석 등으로 계산한 대학 환산 내신을 넣으세요.'} 같은 환산식을 쓰는 모든 모집단위에 적용됩니다.
        </span>
      </div>
    </section>
  );
}

/** 소신-예상-적정 구간 위에 내 점수 위치 */
function CutBar({ s, hi, mid, lo }: { s: number; hi: number; mid: number; lo: number }) {
  // 지원선 구간이 읽히도록 축은 [소신-1.5폭, 적정+1.5폭]으로 고정하고, 범위 밖 점수는 끝에 화살표로 표시
  const span = Math.max(hi - lo, Math.abs(hi) * 0.002, 0.5);
  const min = lo - span * 1.5, max = hi + span * 1.5;
  const W = 600;
  const x = (v: number) => 16 + ((Math.min(Math.max(v, min), max) - min) / (max - min)) * (W - 32);
  const off = s < min ? 'left' : s > max ? 'right' : null;
  const cuts: [string, number][] = [['소신', lo], ['예상', mid], ['적정', hi]];
  const anchor = (v: number) => (x(v) < 70 ? 'start' : x(v) > W - 70 ? 'end' : 'middle');
  return (
    <svg className="chart" viewBox={`0 0 ${W} 84`} role="img" aria-label={`내 점수 ${s.toFixed(2)}, 소신 ${lo.toFixed(2)}, 예상 ${mid.toFixed(2)}, 적정 ${hi.toFixed(2)}`} style={{ marginTop: 12 }}>
      <rect x={16} y={30} width={x(lo) - 16} height={10} rx={5} fill="var(--v-risk-bg)" />
      <rect x={x(lo)} y={30} width={x(mid) - x(lo)} height={10} fill="var(--v-reach-bg)" />
      <rect x={x(mid)} y={30} width={x(hi) - x(mid)} height={10} fill="var(--v-mid-bg)" />
      <rect x={x(hi)} y={30} width={W - 16 - x(hi)} height={10} rx={5} fill="var(--v-safe-bg)" />
      {cuts.map(([l, v], i) => (
        <g key={l}>
          <line x1={x(v)} x2={x(v)} y1={26} y2={44} stroke="var(--line-2)" strokeWidth={2} />
          <text x={x(v)} y={i === 1 ? 76 : 60} textAnchor={anchor(v)}>{l} {v.toFixed(1)}</text>
        </g>
      ))}
      <g>
        {off ? (
          <path d={off === 'left' ? `M16 35 l12 -8 v16 z` : `M${W - 16} 35 l-12 -8 v16 z`} fill="var(--ink)" />
        ) : (
          <path d={`M${x(s)} 26 l-6 -10 h12 z`} fill="var(--ink)" />
        )}
        <text x={off === 'left' ? 16 : off === 'right' ? W - 16 : x(s)} y={12} textAnchor={off === 'left' ? 'start' : off === 'right' ? 'end' : anchor(s)}
          style={{ fill: 'var(--ink)', fontWeight: 700 }}>
          나 {s.toFixed(1)}{off ? ' (구간 밖)' : ''}
        </text>
      </g>
    </svg>
  );
}

/** 과거 5개년 입결(누백) — 위로 갈수록 상위 */
function PastChart({ years, pass, p70, mine }: { years: string[]; pass: (number | null)[]; p70: (number | null)[]; mine: number | null }) {
  const order = [...years.keys()].reverse(); // 오래된 해 → 최근
  const past = [...pass, ...p70].filter((v): v is number => v !== null && Number.isFinite(v));
  if (!past.length) return <p className="small muted">과거 입결 자료가 없습니다(신설·변경 모집단위).</p>;
  // 내 누백이 과거 값보다 훨씬 크면 축에 넣지 않고 아래쪽에 따로 표시
  const pastMax = Math.max(...past);
  const include = mine !== null && mine <= pastMax * 2.5;
  const lo = 0, hi = Math.max(pastMax, include ? (mine as number) : 0) * 1.15 || 1;
  const W = 600, H = 200, L = 44, R = 12, T = 12, B = 28;
  const x = (k: number) => L + (k / (order.length - 1)) * (W - L - R);
  const y = (v: number) => T + ((v - lo) / (hi - lo)) * (H - T - B);
  const line = (arr: (number | null)[]) =>
    order.flatMap((yi, k) => (arr[yi] === null ? [] : [{ cx: x(k), cy: y(arr[yi] as number), v: arr[yi] }]));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => lo + t * (hi - lo));
  const series: [string, (number | null)[], string][] = [['합격권', pass, 'var(--primary-2)'], ['상위 70%컷', p70, '#e0782f']];
  return (
    <>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="과거 5개년 입결 누백 추이">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--line)" />
            <text x={L - 6} y={y(t) + 4} textAnchor="end">{t.toFixed(t < 1 ? 2 : 1)}%</text>
          </g>
        ))}
        {order.map((yi, k) => <text key={yi} x={x(k)} y={H - 8} textAnchor="middle">{yearLabel(years[yi])}</text>)}
        {mine !== null && !include && (
          <text x={W - R} y={H - B - 6} textAnchor="end" style={{ fill: 'var(--danger)', fontWeight: 700 }}>나 {fmtPct(mine)} ↓ (차트 아래)</text>
        )}
        {mine !== null && include && (
          <g>
            <line x1={L} x2={W - R} y1={y(mine)} y2={y(mine)} stroke="var(--ink)" strokeDasharray="5 4" strokeWidth={1.5} />
            <text x={W - R} y={y(mine) - 5} textAnchor="end" style={{ fill: 'var(--ink)', fontWeight: 700 }}>나 {fmtPct(mine)}</text>
          </g>
        )}
        {series.map(([name, arr, color]) => {
          const pts = line(arr);
          return (
            <g key={name}>
              <polyline points={pts.map((p) => `${p.cx},${p.cy}`).join(' ')} fill="none" stroke={color} strokeWidth={2.5} />
              {pts.map((p, i) => <circle key={i} cx={p.cx} cy={p.cy} r={4} fill="var(--surface)" stroke={color} strokeWidth={2}><title>{name} {fmtPct(p.v)}</title></circle>)}
            </g>
          );
        })}
      </svg>
      <div className="legend" style={{ marginTop: 6 }}>
        {series.map(([n, , c]) => <span key={n}><i style={{ background: c }} />{n}</span>)}
        {mine !== null && <span><i style={{ background: 'var(--ink)' }} />내 누백</span>}
      </div>
      <div className="tbl-wrap" style={{ marginTop: 10 }}>
        <table className="tbl">
          <thead><tr><th className="l">누백</th>{order.map((yi) => <th key={yi}>{yearLabel(years[yi])}</th>)}</tr></thead>
          <tbody>
            {series.map(([n, arr]) => (
              <tr key={n}><th>{n}</th>{order.map((yi) => <td key={yi}>{fmtPct(arr[yi])}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

