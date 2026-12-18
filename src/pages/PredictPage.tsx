import { useDeferredValue, useMemo, useState } from 'react';
import { Loading, Prob, VerdictBadge, fmt, fmtPct } from '../components/common';
import { IconInfo } from '../components/Icons';
import UnitDrawer from '../components/UnitDrawer';
import ConservativeSlider, { conservativeLabel } from '../components/ConservativeSlider';
import { useScores } from '../lib/store';
import type { Verdict } from '../engine/analyzer';
import { navigate, yearLabel } from '../lib/router';
import { useAnalysis, type UnitResult } from '../lib/useAnalysis';

const VERDICTS: { v: Verdict; label: string; desc: string }[] = [
  { v: '적정', label: '적정', desc: '합격률 80%↑' },
  { v: '예상', label: '예상', desc: '50~79%' },
  { v: '소신', label: '소신', desc: '20~49%' },
  { v: '위험', label: '소신↓', desc: '20% 미만' },
  { v: '제외', label: '제외', desc: '응시 조건 미충족' },
];
type Sort = 'nb' | 'prob' | 'gap' | 'name';
const PAGE = 50;

export default function PredictPage() {
  const { result, bundle, complete, error } = useAnalysis();
  const cons = useScores().inputs.conservative ?? 0;
  const [q, setQ] = useState('');
  const dq = useDeferredValue(q);
  const [gun, setGun] = useState('all');
  const [kind, setKind] = useState('all');
  const [field, setField] = useState('all');
  const [region, setRegion] = useState('all');
  // 성적 입력 화면에서 판정 카드로 넘어오면(#/predict?v=적정) 그 판정만
  const [vset, setVset] = useState<Set<Verdict>>(() => {
    const v = new URLSearchParams(location.hash.split('?')[1] ?? '').get('v') as Verdict | null;
    return new Set(v && VERDICTS.some((x) => x.v === v) ? [v] : ['적정', '예상', '소신', '위험']);
  });
  const [sort, setSort] = useState<Sort>('nb');
  const [withCarry, setWithCarry] = useState(false);
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<UnitResult | null>(null);

  const regions = useMemo(() => (bundle ? [...new Set(bundle.units.map((u) => u[13]).filter(Boolean))].sort() : []), [bundle]);

  const base = useMemo(() => {
    if (!result) return [];
    const words = dq.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return result.rows.filter(({ u }) => {
      if (!withCarry && u[11] === '수시이월') return false;
      if (gun !== 'all') {
        if (gun === 'etc' ? ['가', '나', '다', '수시이월'].includes(u[11]) : u[11] !== gun) return false;
      }
      if (kind === 'med' && !u[10].startsWith('★')) return false;
      if (kind === 'univ' && (u[11] === '2년제' || u[11] === '3년제')) return false;
      if (kind === 'college' && !(u[11] === '2년제' || u[11] === '3년제')) return false;
      if (field !== 'all' && u[15] !== field) return false;
      if (region !== 'all' && u[13] !== region) return false;
      if (words.length) {
        const hay = `${u[0]} ${u[1]} ${u[16]} ${u[17]} ${u[10]}`.toLowerCase();
        if (!words.every((w) => hay.includes(w))) return false;
      }
      return true;
    });
  }, [result, dq, gun, kind, field, region, withCarry]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    base.forEach((r) => (c[r.j.verdict] = (c[r.j.verdict] ?? 0) + 1));
    return c;
  }, [base]);

  const rows = useMemo(() => {
    const out = base.filter((r) => vset.has(r.j.verdict));
    const nbOf = (r: UnitResult) => r.u[6] ?? 999;
    out.sort((a, b) => {
      if (sort === 'nb') return nbOf(a) - nbOf(b);
      if (sort === 'prob') return (b.j.prob ?? -1) - (a.j.prob ?? -1) || nbOf(a) - nbOf(b);
      if (sort === 'gap') return (a.j.gap ?? 1e9) - (b.j.gap ?? 1e9);
      return a.u[0].localeCompare(b.u[0], 'ko') || a.u[1].localeCompare(b.u[1], 'ko');
    });
    return out;
  }, [base, vset, sort]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const cur = Math.min(page, pages - 1);
  const shown = rows.slice(cur * PAGE, cur * PAGE + PAGE);
  const years = bundle?.engine.A.years ?? [];
  const resetPage = <T,>(f: (v: T) => void) => (v: T) => { f(v); setPage(0); };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>합격 예측</h1>
          <p>고속성장분석기의 2027 지원선(적정 80%·예상 50%·소신 20%)과 과거 5개년 입결(누백)을 내 환산점수와 비교합니다.</p>
        </div>
        <div className="page-tools"><ConservativeSlider /></div>
      </div>

      {error && <div className="notice"><IconInfo /><span>데이터를 불러오지 못했습니다: {error}</span></div>}
      {!complete && (
        <div className="notice">
          <IconInfo />
          <span>
            국어·수학·영어·한국사·탐구 2과목을 모두 입력해야 정확한 판정이 나옵니다. 빠진 영역은 0점으로 계산되어 대부분 ‘소신↓’로 보입니다.{' '}
            <button className="btn" style={{ height: 30, marginLeft: 6 }} onClick={() => navigate('score')}>성적 입력으로</button>
          </span>
        </div>
      )}

      {!result ? <Loading /> : (
        <>
          <div className="kpis" style={{ marginBottom: 12 }}>
            {VERDICTS.map(({ v, label, desc }) => (
              <button key={v} className="kpi kpi-btn" aria-pressed={vset.has(v)}
                onClick={() => { const n = new Set(vset); if (n.has(v)) n.delete(v); else n.add(v); setVset(n); setPage(0); }}>
                <span><span className={`v v-${v}`}>{label}</span></span>
                <b>{(counts[v] ?? 0).toLocaleString()}</b>
                <small>{desc}</small>
              </button>
            ))}
          </div>

          <div className="filters" role="search">
            <div className="field grow">
              <label htmlFor="f-q">대학 · 모집단위 검색</label>
              <input id="f-q" className="input" placeholder="예: 연세 경영, 의예, 컴퓨터" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
            </div>
            <Select id="f-gun" label="모집군" value={gun} onChange={resetPage(setGun)}
              options={[['all', '전체'], ['가', '가군'], ['나', '나군'], ['다', '다군'], ['etc', '군외·전문대']]} />
            <Select id="f-kind" label="대학 종류" value={kind} onChange={resetPage(setKind)}
              options={[['all', '전체'], ['med', '의치한약수·교대'], ['univ', '4년제'], ['college', '전문대']]} />
            <Select id="f-field" label="계열" value={field} onChange={resetPage(setField)}
              options={[['all', '전체'], ['인문', '인문'], ['자연', '자연'], ['공통', '공통·예체능']]} />
            <Select id="f-reg" label="지역" value={region} onChange={resetPage(setRegion)}
              options={[['all', '전체'], ...regions.map((r) => [r, r] as [string, string])]} />
            <Select id="f-sort" wide label="정렬" value={sort} onChange={(v) => setSort(v as Sort)}
              options={[['nb', '입결 높은 대학 순'], ['prob', '합격 확률 높은 순'], ['gap', '아슬아슬한 순(예상점 근처)'], ['name', '대학 이름순']]} />
            <label className="chk" style={{ height: 42 }}>
              <input type="checkbox" checked={withCarry} onChange={(e) => { setWithCarry(e.target.checked); setPage(0); }} /> 수시이월 모집단위 포함
            </label>
          </div>

          <p className="small muted" style={{ margin: '0 0 8px' }}>
            {rows.length.toLocaleString()}개 모집단위 · 행을 누르면 지원선·과거 입결·반영 방법을 볼 수 있어요.
            {cons > 0 && <> · <b style={{ color: 'var(--primary)' }}>보수적 보정 {conservativeLabel(cons)}</b>: 예상점수·지원선이 학과마다 불확실한 만큼 올라가 있습니다.</>}
          </p>

          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>판정</th><th>합격 확률</th><th className="l">대학</th><th className="l">모집단위</th><th>군</th><th>정원</th>
                  <th className="r">내 점수</th><th className="r">예상점수</th><th className="r">차이</th>
                  <th className="r">내 누백</th><th className="r">예상 누백</th><th className="r">{years[0] ? `${yearLabel(years[0])} 70%` : '전년 70%'}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.i} className="click" tabIndex={0} onClick={() => setOpen(r)} onKeyDown={(e) => e.key === 'Enter' && setOpen(r)}>
                    <td><VerdictBadge v={r.j.verdict} reason={r.j.reason} /></td>
                    <td>{r.j.verdict === '제외' ? <span className="tiny muted">{r.j.reason}</span> : <Prob p={r.j.prob} v={r.j.verdict} />}</td>
                    <td className="l"><b>{r.u[0]}</b><span className="sub">{r.u[13]} {r.u[14]}</span></td>
                    <td className="l">{r.u[1]}<span className="sub">{r.u[15]} · {r.u[21]}</span></td>
                    <td>{r.u[11]}</td>
                    <td className="num">{r.u[12] !== null && r.u[12] >= 1 ? r.u[12] : '–'}</td>
                    <td className="r num">{fmt(r.j.score, 1)}</td>
                    <td className="r num">{fmt(r.u[3], 1)}</td>
                    <td className="r num" style={{ color: r.j.gap === null ? undefined : r.j.gap >= 0 ? 'var(--ok)' : 'var(--danger)' }}>
                      {r.j.gap === null ? '–' : (r.j.gap >= 0 ? '+' : '') + fmt(r.j.gap, 1)}
                    </td>
                    <td className="r num">{fmtPct(r.f.nb)}</td>
                    <td className="r num">{fmtPct(r.u[6])}</td>
                    <td className="r num">{fmtPct(r.u[9][0])}</td>
                  </tr>
                ))}
                {!shown.length && <tr><td colSpan={12} className="empty">조건에 맞는 모집단위가 없습니다.</td></tr>}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <div className="pager">
              <button className="btn" disabled={cur === 0} onClick={() => setPage(cur - 1)}>이전</button>
              <span className="small num">{cur + 1} / {pages}</span>
              <button className="btn" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>다음</button>
            </div>
          )}
        </>
      )}
      {open && bundle && <UnitDrawer r={result!.rows[open.i]} A={bundle.engine.A} years={years} onClose={() => setOpen(null)} />}
    </>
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
