import { useMemo } from 'react';
import { GRADE_CLASS, KOR_SEL, MATH_SEL, OFF, SD, TAMS } from '../lib/suneung';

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

      <OfficialCuts />
      <SelCompare />
      <h2 className="sec">가채점 분석 자료 기준</h2>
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

/** 평가원 실채점 공식 등급컷 */
function OfficialCuts() {
  const pctOf = (tbl: Record<string, [number, number]>, s: number) => tbl[String(s)]?.[0];
  const rows: [string, number[], Record<string, [number, number]> | null][] = [
    ['국어', OFF.kor.cuts, OFF.kor.tbl], ['수학', OFF.math.cuts, OFF.math.tbl],
    ...TAMS.map((t) => [t.label, OFF.tam[t.key]?.cuts ?? [], OFF.tam[t.key]?.tbl ?? null] as [string, number[], Record<string, [number, number]> | null]),
  ];
  return (
    <section>
      <h2 className="sec" style={{ marginTop: 0 }}>실채점 공식 등급컷 (평가원 발표)</h2>
      <div className="tbl-wrap tall">
        <table className="tbl">
          <thead><tr><th className="l">영역·과목</th><th>만점 표점</th>{[1, 2, 3, 4, 5, 6, 7, 8].map((g) => <th key={g}>{g}등급</th>)}</tr></thead>
          <tbody>
            {rows.map(([n, cuts, tbl]) => (
              <tr key={n}>
                <th>{n}</th>
                <td>{tbl ? Math.max(...Object.keys(tbl).map(Number)) : '–'}</td>
                {cuts.map((c, i) => (
                  <td key={i} className={i < 2 ? GRADE_CLASS(i + 1) : undefined}>
                    <b>{c}</b>{tbl && <span className="sub" style={i < 2 ? { color: 'inherit', opacity: .85 } : undefined}>백분위 {pctOf(tbl, c)}</span>}
                  </td>
                ))}
              </tr>
            ))}
            <tr><th>영어 (원점수)</th><td>–</td>{OFF.eng.map((c, i) => <td key={i}>{c}</td>)}</tr>
            <tr><th>한국사 (원점수)</th><td>–</td>{OFF.hist.map((c, i) => <td key={i}>{c}</td>)}</tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** 선택과목별 비교: 성적 발표 후 오르비 성적표 인증으로 확인된 값 vs 모델들 (평가원은 선택과목별 수치 미공개) */
const EXT: { sel: string; area: 'kor' | 'math'; label: string; max: number; cut: string; cutMid: number }[] = [
  { sel: '국어(언매)', area: 'kor', label: '언어와 매체', max: 139, cut: '90', cutMid: 90 },
  { sel: '국어(화작)', area: 'kor', label: '화법과 작문', max: 134, cut: '96', cutMid: 96 },
  { sel: '수학(미적)', area: 'math', label: '미적분', max: 139, cut: '84', cutMid: 84 },
  { sel: '수학(기하)', area: 'math', label: '기하', max: 137, cut: '86~88', cutMid: 87 },
  { sel: '수학(확통)', area: 'math', label: '확률과 통계', max: 138, cut: '86', cutMid: 86 },
];

function modelStats(t: Record<string, number> | undefined, area: 'kor' | 'math') {
  if (!t) return { max: null as number | null, cut: null as number | null };
  const [cm, em, c1] = area === 'kor' ? [76, 24, OFF.kor.cuts[0]] : [74, 26, OFF.math.cuts[0]];
  let cut: number | null = null;
  for (let T = 100; T >= 50; T--) {
    let e = Math.round((T * em) / 100), c = T - e;
    if (c > cm) { c = cm; e = T - cm; }
    const v = t[`${c}-${e}`];
    if (v === undefined) continue;
    if (v >= c1) cut = T; else break;
  }
  return { max: t[`${cm}-${em}`] ?? null, cut };
}

function SelCompare() {
  const ck = (k: 'kor' | 'math') => OFF[k].crux?.check;
  const sum = (f: (c: NonNullable<ReturnType<typeof ck>>) => number) => {
    const a = ck('kor'), b = ck('math');
    return a && b ? f(a) + f(b) : 0;
  };
  const n = sum((c) => c.n);
  return (
    <section>
      <h2 className="sec">선택과목별 만점 표점·1등급 원점수 — 성적표 확인값과 비교</h2>
      <p className="small muted" style={{ marginTop: -4 }}>
        평가원은 선택과목별 수치를 발표하지 않습니다. 만점 표점·1등급 원점수는 성적 발표(12/11) 뒤 오르비에 올라온 성적표 인증으로 확인된 값입니다
        (만점은 Crux Table·호바 정리와 인증글이 모두 일치, 기하 1등급은 인증이 적어 범위). 앱의 1등급 원점수는 공통·선택 득점률이 비슷한 대표 조합 기준이고, 1등급컷은 공식 국어 {OFF.kor.cuts[0]}·수학 {OFF.math.cuts[0]}입니다.
      </p>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr><th className="l">선택과목</th><th>성적표 만점</th><th>Crux</th><th>앱 기본</th><th>25수능 구조</th><th>성적표 1등급 원점수</th><th>Crux</th><th>앱 기본</th><th>25수능 구조</th></tr>
          </thead>
          <tbody>
            {EXT.map((x) => {
              const cx = modelStats(OFF[x.area].crux?.raw[x.sel], x.area);
              const a = modelStats(OFF[x.area].raw[x.sel], x.area);
              const h = modelStats(OFF[x.area].hist?.raw[x.sel], x.area);
              const diff = (v: number | null, ref: number) => (v === null ? undefined : { color: Math.abs(v - ref) <= 1 ? 'var(--ok)' : 'var(--danger)', fontWeight: 700 });
              return (
                <tr key={x.sel}>
                  <th>{x.label}</th>
                  <td>{x.max}</td>
                  <td style={diff(cx.max, x.max)}>{cx.max ?? '–'}</td>
                  <td style={diff(a.max, x.max)}>{a.max ?? '–'}</td>
                  <td style={diff(h.max, x.max)}>{h.max ?? '–'}</td>
                  <td>{x.cut}</td>
                  <td style={diff(cx.cut, x.cutMid)}>{cx.cut ?? '–'}</td>
                  <td style={diff(a.cut, x.cutMid)}>{a.cut ?? '–'}</td>
                  <td style={diff(h.cut, x.cutMid)}>{h.cut ?? '–'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {n > 0 && (
        <p className="small muted">
          오르비 성적표 인증 {n}건(공통·선택 원점수와 성적표 표점을 함께 밝힌 글) 대조 — 표점 정확히 일치:
          Crux 공식 <b>{sum((c) => c.exact)}건</b>(±1점 {sum((c) => c.within1)}), 앱 기본 {sum((c) => c.base[0])}건(±1점 {sum((c) => c.base[1])}),
          25수능 구조 {sum((c) => c.hist?.[0] ?? 0)}건(±1점 {sum((c) => c.hist?.[1] ?? 0)}). 초록: 1점 이내 · 빨강: 2점 이상 차이.
        </p>
      )}
    </section>
  );
}
