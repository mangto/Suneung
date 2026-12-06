import { useDeferredValue, useMemo, useState } from 'react';
import { Loading, Prob, VerdictBadge, fmt, fmtPct } from '../components/common';
import { IconInfo, IconSearch } from '../components/Icons';
import UnitDrawer from '../components/UnitDrawer';
import { useAnalysis, type UnitResult } from '../lib/useAnalysis';
import { useScores } from '../lib/store';
import { navigate } from '../lib/router';

export default function UnivPage({ initial }: { initial?: string }) {
  const { result, bundle, complete } = useAnalysis();
  const { inputs } = useScores();
  const [q, setQ] = useState('');
  const dq = useDeferredValue(q);
  const [sel, setSel] = useState<string | undefined>(initial);
  const [open, setOpen] = useState<UnitResult | null>(null);

  const univs = useMemo(() => {
    if (!result) return [];
    const m = new Map<string, { name: string; n: number; best: number }>();
    for (const r of result.rows) {
      const k = r.u[0];
      const e = m.get(k) ?? { name: k, n: 0, best: 999 };
      e.n++;
      if (r.u[6] !== null) e.best = Math.min(e.best, r.u[6]);
      m.set(k, e);
    }
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  }, [result]);

  const filtered = useMemo(() => {
    const w = dq.trim();
    return w ? univs.filter((u) => u.name.includes(w)) : univs;
  }, [univs, dq]);

  const current = sel ?? '서울대학교';
  const rows = useMemo(() => result?.rows.filter((r) => r.u[0] === current) ?? [], [result, current]);

  const formulas = useMemo(() => {
    const m = new Map<string, { name: string; rows: UnitResult[] }>();
    rows.forEach((r) => {
      const e = m.get(r.u[19]) ?? { name: r.u[19], rows: [] };
      e.rows.push(r);
      m.set(r.u[19], e);
    });
    return [...m.values()];
  }, [rows]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>대학별 환산점수</h1>
          <p>같은 대학이라도 모집단위(학과·계열)마다 환산식이 다를 수 있어, 환산식별 점수와 학과별 판정을 함께 보여줍니다.</p>
        </div>
      </div>
      {!complete && (
        <div className="notice"><IconInfo /><span>성적이 모두 입력되지 않았습니다. 빠진 영역은 0점으로 계산됩니다. <button className="btn" style={{ height: 30 }} onClick={() => navigate('score')}>성적 입력으로</button></span></div>
      )}
      {!result || !bundle ? <Loading /> : (
        <div className="univ-layout">
          <aside className="card" aria-label="대학 목록">
            <div className="card-pad" style={{ paddingBottom: 8 }}>
              <div className="field">
                <label htmlFor="u-q" className="sr-only">대학 검색</label>
                <div style={{ position: 'relative' }}>
                  <IconSearch style={{ position: 'absolute', left: 10, top: 12, width: 18, height: 18, color: 'var(--muted)' }} />
                  <input id="u-q" className="input" style={{ paddingLeft: 34 }} placeholder={`${univs.length}개 대학 검색`} value={q} onChange={(e) => setQ(e.target.value)} />
                </div>
              </div>
            </div>
            <div className="univ-list">
              {filtered.map((u) => (
                <button key={u.name} className="univ-item" aria-current={u.name === current} onClick={() => setSel(u.name)}>
                  <span>{u.name}</span><span>{u.n}개</span>
                </button>
              ))}
              {!filtered.length && <div className="empty small">검색 결과 없음</div>}
            </div>
          </aside>

          <section>
            <h2 className="sec" style={{ marginTop: 0 }}>{current} <span className="muted small">환산식 {formulas.length}개 · 모집단위 {rows.length}개</span></h2>
            <div className="formula-cards">
              {formulas.map(({ name, rows: fr }) => {
                const f = fr[0].f;
                const u = fr[0].u;
                const nd = bundle.engine.A.naesin[name];
                const customN = inputs.naesin[name];
                return (
                  <article key={name} className="card fcard">
                    <h4><span>{name}</span><span className="tiny muted">{u[21]} · {u[22]}</span></h4>
                    {f.eligible ? (
                      <>
                        <div className="big">{fmt(f.score, 2)}</div>
                        <div className="tiny muted">
                          수능 {fmt(f.suneung, 2)}{nd ? ` + 내신 ${fmt(f.naesin, 2)}${customN ? '' : ' (기본값)'}` : ''} · 누백 {fmtPct(f.nb)}
                        </div>
                      </>
                    ) : (
                      <div className="err" style={{ margin: '6px 0' }}>응시 조건 미충족 ({u[20]})</div>
                    )}
                    {u[24].some((x) => x) && (
                      <>
                        <div className="ratio" aria-hidden>{u[24].map((x, i) => <i key={i} style={{ width: `${(x ?? 0) * 100}%` }} />)}</div>
                        <div className="tiny muted">국 {fmt((u[24][0] ?? 0) * 100, 1)} · 수 {fmt((u[24][1] ?? 0) * 100, 1)} · 탐 {fmt((u[24][2] ?? 0) * 100, 1)}% · 탐구 {u[23]}과목 · {u[20]}</div>
                      </>
                    )}
                    <div className="tiny muted" style={{ marginTop: 4 }}>영어 2등급 {fmt(u[25][1], 2)} · 3등급 {fmt(u[25][2], 2)} · 적용 {fr.length}개 모집단위</div>
                  </article>
                );
              })}
            </div>

            <h2 className="sec">모집단위별 판정</h2>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th className="l">모집단위</th><th>군</th><th>정원</th><th className="l">환산식</th><th className="r">내 점수</th>
                    <th className="r">적정</th><th className="r">예상</th><th className="r">소신</th><th>판정</th><th>확률</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.i} className="click" tabIndex={0} onClick={() => setOpen(r)} onKeyDown={(e) => e.key === 'Enter' && setOpen(r)}>
                      <td className="l"><b>{r.u[1]}</b><span className="sub">{r.u[15]} · 탐{r.u[23]} · {r.u[20]}</span></td>
                      <td>{r.u[11]}</td>
                      <td className="num">{r.u[12] !== null && r.u[12] >= 1 ? r.u[12] : '–'}</td>
                      <td className="l tiny">{r.u[19]}</td>
                      <td className="r num"><b>{fmt(r.j.score, 2)}</b></td>
                      <td className="r num">{fmt(r.u[2], 2)}</td>
                      <td className="r num">{fmt(r.u[3], 2)}</td>
                      <td className="r num">{fmt(r.u[4], 2)}</td>
                      <td><VerdictBadge v={r.j.verdict} reason={r.j.reason} /></td>
                      <td>{r.j.verdict === '제외' ? <span className="tiny muted">{r.j.reason}</span> : <Prob p={r.j.prob} v={r.j.verdict} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
      {open && bundle && result && <UnitDrawer r={result.rows[open.i]} A={bundle.engine.A} years={bundle.engine.A.years} onClose={() => setOpen(null)} />}
    </>
  );
}
