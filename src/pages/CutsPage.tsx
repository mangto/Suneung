import { useMemo } from 'react';
import { GRADE_CLASS, KOR_SEL, MATH_SEL, SD, TAMS } from '../lib/suneung';

/** 표준점수→[백분위,등급] 표에서 등급별 최저 표준점수 */
function kmCuts(tbl: Record<string, [string, string]>, upto = 4) {
  const entries = Object.entries(tbl).map(([s, [p, g]]) => ({ s: +s, p: +p, g: +g }));
  return Array.from({ length: upto }, (_, i) => {
    const g = i + 1;
    const c = entries.filter((e) => e.g <= g).sort((a, b) => a.s - b.s)[0];
    return c ?? null;
  });
}

/** 탐구 원점수표에서 등급컷(원점수가 같은 표점이면 '46=45'로 표기). 자료 하한(30점)에 걸리면 null */
function tamCuts(rows: Record<string, [number, number, number]>, upto = 4) {
  const list = Object.entries(rows).map(([r, [s, p, g]]) => ({ r: +r, s, p, g })).sort((a, b) => a.r - b.r);
  return Array.from({ length: upto }, (_, i) => {
    const ents = list.filter((e) => e.g === i + 1);
    if (!ents.length || ents[0].r === list[0].r) return null;
    const c = ents[0];
    const same = list.filter((e) => e.s === c.s && e.r > c.r).map((e) => e.r);
    return { ...c, label: same.length ? `${Math.max(...same)}=${c.r}` : `${c.r}` };
  });
}

export default function CutsPage() {
  const ko = useMemo(() => kmCuts(SD.ko), []);
  const ma = useMemo(() => kmCuts(SD.ma), []);
  const maxes = useMemo(() => {
    const out: { area: string; label: string; std: number; pct: string }[] = [];
    for (const s of KOR_SEL) {
      const std = Math.max(...Object.values(SD.mx[s.v]['100'] ?? {}));
      out.push({ area: '국어', label: s.label, std, pct: SD.ko[String(std)]?.[0] ?? '–' });
    }
    for (const s of MATH_SEL) {
      const std = Math.max(...Object.values(SD.mx[s.v]['100'] ?? {}));
      out.push({ area: '수학', label: s.label, std, pct: SD.ma[String(std)]?.[0] ?? '–' });
    }
    return out;
  }, []);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>예상 등급컷</h1>
          <p>가채점 분석 자료 기준 추정치입니다. 총점이 같아도 공통·선택 점수 조합에 따라 표준점수가 달라질 수 있어요.</p>
        </div>
      </div>

      <div className="kpis">
        <div className="kpi"><span>국어 1등급컷</span><b style={{ color: '#c2410c' }}>{ko[0]?.s}</b><small>백분위 {ko[0]?.p}</small></div>
        <div className="kpi"><span>수학 1등급컷</span><b style={{ color: 'var(--primary)' }}>{ma[0]?.s}</b><small>백분위 {ma[0]?.p}</small></div>
        <div className="kpi"><span>국어 만점(언매)</span><b>{maxes[0].std}</b><small>백분위 {maxes[0].pct}</small></div>
        <div className="kpi"><span>수학 만점(미적)</span><b>{maxes[2].std}</b><small>백분위 {maxes[2].pct}</small></div>
      </div>

      <h2 className="sec">국어 · 수학 등급컷 (표준점수)</h2>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead><tr><th className="l">영역</th>{[1, 2, 3, 4].map((g) => <th key={g}>{g}등급컷</th>)}</tr></thead>
          <tbody>
            {([['국어', ko], ['수학', ma]] as const).map(([n, cuts]) => (
              <tr key={n}>
                <th>{n}</th>
                {cuts.map((c, i) => <td key={i}>{c ? <><b>{c.s}</b><span className="sub">백분위 {c.p}</span></> : '–'}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="sec">선택과목별 만점 표준점수</h2>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead><tr><th className="l">영역</th><th className="l">선택과목</th><th>만점 표준점수</th><th>백분위</th></tr></thead>
          <tbody>
            {maxes.map((m) => <tr key={m.label}><th>{m.area}</th><td className="l">{m.label}</td><td><b>{m.std}</b></td><td>{m.pct}</td></tr>)}
          </tbody>
        </table>
      </div>

      {(['사탐', '과탐'] as const).map((grp) => (
        <section key={grp}>
          <h2 className="sec">{grp === '사탐' ? '사회탐구' : '과학탐구'} 등급컷 (원점수 · 표준점수 · 백분위)</h2>
          <p className="small muted" style={{ marginTop: -4 }}>‘46=45’는 두 원점수의 표준점수가 같다는 뜻이며 등급컷은 낮은 쪽(45점)입니다.</p>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th className="l">과목</th><th>만점 표점·백분위</th>{[1, 2, 3, 4].map((g) => <th key={g}>{g}등급컷</th>)}</tr></thead>
              <tbody>
                {TAMS.filter((t) => t.group === grp).map((t) => {
                  const rows = SD.tam[t.html];
                  const top = rows['50'];
                  const cuts = tamCuts(rows);
                  return (
                    <tr key={t.key}>
                      <th>{t.label}</th>
                      <td>{top ? <><b>{top[0]}</b> · {top[1]}</> : '–'}</td>
                      {cuts.map((c, i) => (
                        <td key={i} className={c ? GRADE_CLASS(i + 1) : undefined} style={c ? undefined : { color: 'var(--muted)' }}>
                          {c ? <><b>{c.label}</b><span className="sub" style={{ color: 'inherit', opacity: .85 }}>{c.s} · {c.p}</span></> : '자료 범위 밖'}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </>
  );
}
