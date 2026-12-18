import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Loading, Prob, Seg, fmt } from '../components/common';
import { IconInfo } from '../components/Icons';
import UnitDrawer from '../components/UnitDrawer';
import ConservativeSlider, { conservativeLabel } from '../components/ConservativeSlider';
import { useScores } from '../lib/store';
import { navigate } from '../lib/router';
import { useAnalysis, type UnitResult } from '../lib/useAnalysis';
import { MIX_LABEL, TIERS, baselineNb, margin, toRec, type Mix, type RecRow, type Tier } from '../lib/recommend';

type Gun = 'all' | '가' | '나' | '다';
type Kind = 'univ' | 'univNoMed' | 'med' | 'all';
type Sort = 'adv' | 'prob' | 'margin' | 'cap';

interface Filters {
  gun: Gun;
  kind: Kind;
  field: string;
  regions: string[];
  mix: 'all' | Mix;
  inc: string;
  exc: string;
  minCap: number;
  onlyAdv: boolean;
  onePerUniv: boolean;
  carry: boolean;
  deep: boolean;
  sort: Sort;
  tiers: Tier[];
}
const DEF: Filters = {
  gun: 'all', kind: 'univ', field: 'all', regions: [], mix: 'all', inc: '', exc: '', minCap: 0,
  onlyAdv: false, onePerUniv: true, carry: false, deep: false, sort: 'adv', tiers: ['상향', '적정', '안정'],
};
const KEY = 'kice27.rec';
const SEOUL = ['서울', '경기', '인천'];
const SHOW = 10;

function useFilters() {
  const [f, setF] = useState<Filters>(() => {
    try {
      return { ...DEF, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
    } catch {
      return DEF;
    }
  });
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(f)); } catch { /* noop */ }
  }, [f]);
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setF((o) => ({ ...o, [k]: v }));
  return { f, set, reset: () => setF(DEF) };
}

const isCollege = (u: UnitResult['u']) => u[11] === '2년제' || u[11] === '3년제';
const isMed = (u: UnitResult['u']) => u[10].startsWith('★');
const words = (s: string) => s.trim().toLowerCase().split(/[\s,]+/).filter(Boolean);
const pctTxt = (x: number | null) => (x === null ? '–' : `${Math.round(x * 100)}`);

export default function RecommendPage() {
  const { result, bundle, complete, error } = useAnalysis();
  const cons = useScores().inputs.conservative ?? 0;
  const { f, set, reset } = useFilters();
  const inc = useDeferredValue(f.inc);
  const exc = useDeferredValue(f.exc);
  const [more, setMore] = useState<Record<string, number>>({});
  const [open, setOpen] = useState<UnitResult | null>(null);

  const regions = useMemo(() => (bundle ? [...new Set(bundle.units.map((u) => u[13]).filter(Boolean))].sort() : []), [bundle]);
  const base = useMemo(() => (result ? baselineNb(result.rows) : null), [result]);

  // 판정 가능한 모집단위 → 추천 후보(합격 확률 20% 이상)
  const cands = useMemo(() => {
    if (!result) return [];
    const out: RecRow[] = [];
    for (const r of result.rows) {
      const x = toRec(r, base, f.deep);
      if (x) out.push(x);
    }
    return out;
  }, [result, base, f.deep]);

  const filtered = useMemo(() => {
    const iw = words(inc);
    const ew = words(exc);
    const rs = new Set(f.regions);
    return cands.filter(({ u, adv, mix }) => {
      const g = u[11];
      if (g === '수시이월') { if (!f.carry) return false; } else if (!['가', '나', '다'].includes(g)) return false;
      if (f.gun !== 'all' && g !== f.gun && g !== '수시이월') return false;
      if (f.kind === 'univ' && isCollege(u)) return false;
      if (f.kind === 'univNoMed' && (isCollege(u) || isMed(u))) return false;
      if (f.kind === 'med' && !isMed(u)) return false;
      if (f.field !== 'all' && u[15] !== f.field) return false;
      if (rs.size && !rs.has(u[13])) return false;
      if (f.mix !== 'all' && mix !== f.mix) return false;
      if (f.minCap && !(u[12] !== null && u[12] >= f.minCap)) return false;
      if (f.onlyAdv && !(adv !== null && adv > 0)) return false;
      if (iw.length || ew.length) {
        const hay = `${u[0]} ${u[1]} ${u[16]} ${u[17]} ${u[10]}`.toLowerCase();
        if (iw.length && !iw.some((w) => hay.includes(w))) return false;
        if (ew.some((w) => hay.includes(w))) return false;
      }
      return true;
    });
  }, [cands, inc, exc, f]);

  const byTier = useMemo(() => {
    const cmp = (a: RecRow, b: RecRow) => {
      const d = f.sort === 'adv' ? (b.adv ?? -9) - (a.adv ?? -9)
        : f.sort === 'prob' ? (b.j.prob ?? 0) - (a.j.prob ?? 0)
          : f.sort === 'margin' ? (margin(b) ?? -9) - (margin(a) ?? -9)
            : (b.u[12] ?? 0) - (a.u[12] ?? 0);
      return d || (b.j.prob ?? 0) - (a.j.prob ?? 0);
    };
    const out = {} as Record<Tier, RecRow[]>;
    for (const { t } of TIERS) {
      let rows = filtered.filter((r) => r.tier === t).sort(cmp);
      if (f.onePerUniv) {
        const seen = new Set<string>();
        rows = rows.filter((r) => (seen.has(r.u[0] + r.u[11]) ? false : (seen.add(r.u[0] + r.u[11]), true)));
      }
      out[t] = rows;
    }
    return out;
  }, [filtered, f.sort, f.onePerUniv]);

  // 군별 한눈에 보기: 각 군·구간의 1순위
  const pick = useMemo(() => {
    const o: Record<string, Partial<Record<Tier, RecRow>>> = {};
    for (const g of ['가', '나', '다']) {
      o[g] = {};
      for (const { t } of TIERS) o[g][t] = byTier[t].find((r) => r.u[11] === g);
    }
    return o;
  }, [byTier]);

  const toggleRegion = (r: string) => set('regions', f.regions.includes(r) ? f.regions.filter((x) => x !== r) : [...f.regions, r]);
  const toggleTier = (t: Tier) => set('tiers', f.tiers.includes(t) ? f.tiers.filter((x) => x !== t) : TIERS.map((x) => x.t).filter((x) => x === t || f.tiers.includes(x)));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>추천</h1>
          <p>
            대학마다 반영 비율이 달라 같은 성적도 환산점수가 다릅니다. 각 모집단위의 환산식으로 계산한 <b>내 환산점수</b>를 그 모집단위의
            지원선(적정·예상·소신 점수)과 비교해 합격 확률을 내고, 상향·적정·안정으로 나눠 추천합니다. 누백으로 고르지 않습니다.
          </p>
        </div>
        <div className="page-tools"><ConservativeSlider /></div>
      </div>

      {error && <div className="notice"><IconInfo /><span>데이터를 불러오지 못했습니다: {error}</span></div>}
      {!complete && (
        <div className="notice">
          <IconInfo />
          <span>
            국어·수학·영어·한국사·탐구 2과목을 모두 입력해야 추천이 맞게 나옵니다.{' '}
            <button className="btn" style={{ height: 30, marginLeft: 6 }} onClick={() => navigate('score')}>성적 입력으로</button>
          </span>
        </div>
      )}

      {!result ? <Loading /> : (
        <>
          <section className="card card-pad rec-filters" aria-label="추천 조건">
            <div className="rec-row">
              <span className="rec-lab">모집군</span>
              <Seg label="모집군" value={f.gun} onChange={(v) => set('gun', v)}
                options={[{ v: 'all', label: '전체' }, { v: '가', label: '가군' }, { v: '나', label: '나군' }, { v: '다', label: '다군' }]} />
              <span className="rec-lab">구간</span>
              <div className="seg" role="group" aria-label="추천 구간">
                {TIERS.map(({ t }) => (
                  <button key={t} type="button" aria-pressed={f.tiers.includes(t)} onClick={() => toggleTier(t)}>
                    {t} <span className="num muted">{byTier[t].length}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="rec-row">
              <span className="rec-lab">지역</span>
              <div className="rec-chips">
                <button type="button" className="rchip" aria-pressed={!f.regions.length} onClick={() => set('regions', [])}>전국</button>
                <button type="button" className="rchip" aria-pressed={SEOUL.every((r) => f.regions.includes(r)) && f.regions.length === 3}
                  onClick={() => set('regions', SEOUL)}>수도권</button>
                <span className="rec-sep" aria-hidden />
                {regions.map((r) => (
                  <button key={r} type="button" className="rchip" aria-pressed={f.regions.includes(r)} onClick={() => toggleRegion(r)}>{r}</button>
                ))}
              </div>
            </div>

            <div className="filters" style={{ marginBottom: 0 }}>
              <div className="field grow">
                <label htmlFor="r-inc">학과 키워드 (하나라도 포함)</label>
                <input id="r-inc" className="input" placeholder="예: 컴퓨터 소프트 전자" value={f.inc} onChange={(e) => set('inc', e.target.value)} />
              </div>
              <div className="field grow">
                <label htmlFor="r-exc">제외 키워드</label>
                <input id="r-exc" className="input" placeholder="예: 간호 교육 신학" value={f.exc} onChange={(e) => set('exc', e.target.value)} />
              </div>
              <Select id="r-kind" label="대학 종류" value={f.kind} onChange={(v) => set('kind', v as Kind)}
                options={[['univ', '4년제 전체'], ['univNoMed', '4년제(의치한약수·교대 빼고)'], ['med', '의치한약수·교대만'], ['all', '전문대 포함']]} wide />
              <Select id="r-field" label="계열" value={f.field} onChange={(v) => set('field', v)}
                options={[['all', '전체'], ['인문', '인문'], ['자연', '자연'], ['공통', '공통·예체능']]} />
              <Select id="r-mix" label="반영 비중" value={f.mix} onChange={(v) => set('mix', v as Filters['mix'])}
                options={[['all', '전체'], ...(['수학', '국어', '탐구', '균등'] as Mix[]).map((m) => [m, MIX_LABEL[m]] as [string, string])]} wide />
              <Select id="r-cap" label="정원" value={String(f.minCap)} onChange={(v) => set('minCap', +v)}
                options={[['0', '전체'], ['3', '3명 이상'], ['5', '5명 이상'], ['10', '10명 이상'], ['20', '20명 이상']]} />
              <Select id="r-sort" label="구간 안 정렬" value={f.sort} onChange={(v) => set('sort', v as Sort)} wide
                options={[['adv', '반영비가 나에게 유리한 순'], ['prob', '합격 확률 높은 순'], ['margin', '지원선 대비 여유 큰 순'], ['cap', '정원 많은 순']]} />
            </div>
            <div className="rec-row" style={{ marginTop: 10, marginBottom: 0 }}>
              <label className="chk"><input type="checkbox" checked={f.onlyAdv} onChange={(e) => set('onlyAdv', e.target.checked)} /> 반영비가 유리한 곳만</label>
              <label className="chk"><input type="checkbox" checked={f.onePerUniv} onChange={(e) => set('onePerUniv', e.target.checked)} /> 대학·군마다 1개만</label>
              <label className="chk" title="끄면 안정은 적정점수 바로 위 대학까지만 보여 줍니다"><input type="checkbox" checked={f.deep} onChange={(e) => set('deep', e.target.checked)} /> 안정에 한참 아래 대학도 포함</label>
              <label className="chk"><input type="checkbox" checked={f.carry} onChange={(e) => set('carry', e.target.checked)} /> 수시이월 포함</label>
              <button className="btn" style={{ marginLeft: 'auto', height: 32 }} onClick={() => { reset(); setMore({}); }}>조건 초기화</button>
            </div>
          </section>

          <p className="small muted" style={{ margin: '10px 0' }}>
            <b>반영비 궁합</b>: 그 대학 반영비로 계산한 내 순위가 평소(가·나·다군 대학 환산식들의 중간값
            {base !== null && <> = 상위 {fmt(base, 2)}%</>})보다 얼마나 위인지입니다. +20이면 상위 % 숫자가 20% 작다는 뜻입니다.
            {cons > 0 && <> · <b style={{ color: 'var(--primary)' }}>보수적 보정 {conservativeLabel(cons)}</b> 적용 중.</>}
          </p>

          {f.gun === 'all' && (
            <section className="card" style={{ marginBottom: 14 }}>
              <div className="card-head"><h3>군별 1순위</h3><span className="tiny muted">위 조건과 정렬 기준으로 각 군·구간에서 맨 위</span></div>
              <div className="rec-pick">
                {(['가', '나', '다'] as const).map((g) => (
                  <div key={g} className="rec-pick-col">
                    <h4>{g}군</h4>
                    {TIERS.filter(({ t }) => f.tiers.includes(t)).map(({ t }) => {
                      const r = pick[g][t];
                      return (
                        <button key={t} type="button" className="rec-pick-item" disabled={!r} onClick={() => r && setOpen(r)}>
                          <span className={`rec-t rec-t-${t}`}>{t}</span>
                          {r ? (
                            <span className="rec-pick-name"><b>{r.u[16] || r.u[0]}</b> {r.u[17] || r.u[1]}
                              <span className="tiny muted"> · {r.j.prob?.toFixed(0)}%{r.adv !== null && ` · 궁합 ${r.adv >= 0 ? '+' : ''}${pctTxt(r.adv)}`}</span>
                            </span>
                          ) : <span className="muted small">조건에 맞는 곳 없음</span>}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </section>
          )}

          {TIERS.filter(({ t }) => f.tiers.includes(t)).map(({ t, desc }) => {
            const rows = byTier[t];
            const n = more[t] ?? SHOW;
            return (
              <section key={t} className="rec-sec">
                <h3 className="rec-h"><span className={`rec-t rec-t-${t}`}>{t}</span> <span className="small muted">{desc}{t === '안정' && !f.deep && ' (적정점수 바로 위까지)'} · {rows.length.toLocaleString()}곳</span></h3>
                <div className="tbl-wrap">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th className="l">대학</th><th className="l">모집단위</th><th>군</th><th>정원</th>
                        <th className="l">반영 비중 (국·수·탐)</th><th className="r" title="그 대학 반영비로 본 내 순위가 평소보다 얼마나 위인지">반영비 궁합</th>
                        <th className="r">내 환산</th><th className="r">예상점수</th><th className="r">차이</th><th>합격 확률</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.slice(0, n).map((r) => (
                        <tr key={r.i} className="click" tabIndex={0} onClick={() => setOpen(r)} onKeyDown={(e) => e.key === 'Enter' && setOpen(r)}>
                          <td className="l"><b>{r.u[0]}</b><span className="sub">{r.u[13]} {r.u[14]}</span></td>
                          <td className="l">{r.u[1]}<span className="sub">{r.u[15]} · {r.u[21]} · {r.u[22]}</span></td>
                          <td>{r.u[11]}</td>
                          <td className="num">{r.u[12] !== null && r.u[12] >= 1 ? r.u[12] : '–'}</td>
                          <td className="l"><Mix3 r={r.u[24]} /></td>
                          <td className="r num" style={{ color: r.adv === null ? undefined : r.adv > 0.02 ? 'var(--ok)' : r.adv < -0.02 ? 'var(--danger)' : undefined }}>
                            {r.adv === null ? '–' : (r.adv >= 0 ? '+' : '') + pctTxt(r.adv)}
                          </td>
                          <td className="r num">{fmt(r.j.score, 1)}</td>
                          <td className="r num">{fmt(r.u[3], 1)}</td>
                          <td className="r num" style={{ color: r.j.gap === null ? undefined : r.j.gap >= 0 ? 'var(--ok)' : 'var(--danger)' }}>
                            {r.j.gap === null ? '–' : (r.j.gap >= 0 ? '+' : '') + fmt(r.j.gap, 1)}
                          </td>
                          <td><Prob p={r.j.prob} v={r.j.verdict} /></td>
                        </tr>
                      ))}
                      {!rows.length && <tr><td colSpan={10} className="empty">조건에 맞는 모집단위가 없습니다.</td></tr>}
                    </tbody>
                  </table>
                </div>
                {rows.length > n && (
                  <div className="pager">
                    <button className="btn" onClick={() => setMore({ ...more, [t]: n + 20 })}>20개 더 보기 ({(rows.length - n).toLocaleString()}개 남음)</button>
                  </div>
                )}
              </section>
            );
          })}
        </>
      )}
      {open && bundle && result && (
        <UnitDrawer r={result.rows[open.i]} A={bundle.engine.A} years={bundle.engine.A.years} onClose={() => setOpen(null)} />
      )}
    </>
  );
}

function Mix3({ r }: { r: (number | null)[] }) {
  if (r.some((x) => x === null)) return <span className="tiny muted">택 반영 (고정 비율 없음)</span>;
  return (
    <span className="mix3">
      <span className="ratio" aria-hidden>{r.map((x, i) => <i key={i} style={{ width: `${(x ?? 0) * 100}%` }} />)}</span>
      <span className="tiny num">{r.map((x) => Math.round((x ?? 0) * 100)).join(' · ')}</span>
    </span>
  );
}

function Select({ id, label, value, onChange, options, wide }: {
  id: string; label: string; value: string; onChange: (v: string) => void; options: [string, string][]; wide?: boolean;
}) {
  return (
    <div className="field" style={wide ? { width: 210 } : undefined}>
      <label htmlFor={id}>{label}</label>
      <select id={id} className="select" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );
}
