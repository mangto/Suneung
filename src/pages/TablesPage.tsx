import { useMemo, useState } from 'react';
import { Seg } from '../components/common';
import { GRADE_CLASS, KOR_SEL, MATH_SEL, SD, TAMS, vbOf } from '../lib/suneung';

type Tab = 'kor' | 'math' | 'pct' | 'tam';

export default function TablesPage() {
  const [tab, setTab] = useState<Tab>('kor');
  return (
    <>
      <div className="page-head">
        <div>
          <h1>표준점수 조회</h1>
          <p>가채점 분석 자료의 원점수 → 표준점수 · 백분위 · 등급 표입니다. 칸에 마우스를 올리면 백분위가 보여요.</p>
        </div>
        <Seg label="표 종류" value={tab} onChange={setTab}
          options={[{ v: 'kor', label: '국어 환산' }, { v: 'math', label: '수학 환산' }, { v: 'pct', label: '표점→백분위' }, { v: 'tam', label: '탐구 환산' }]} />
      </div>
      <Legend />
      {tab === 'kor' && KOR_SEL.map((s) => <Matrix key={s.v} sel={s.v} title={s.label} area="kor" />)}
      {tab === 'math' && MATH_SEL.map((s) => <Matrix key={s.v} sel={s.v} title={s.label} area="math" />)}
      {tab === 'pct' && <PctTable />}
      {tab === 'tam' && <TamTable />}
    </>
  );
}

function Legend() {
  return (
    <div className="legend" style={{ marginBottom: 12 }}>
      {[1, 2, 3, 4, 5, 6].map((g) => (
        <span key={g}><i className={GRADE_CLASS(g)} />{g === 6 ? '6등급↓' : `${g}등급`}</span>
      ))}
    </div>
  );
}

/** 행 = 총 원점수, 열 = 선택과목 원점수 */
function Matrix({ sel, title, area }: { sel: string; title: string; area: 'kor' | 'math' }) {
  const data = SD.mx[sel];
  const lut = area === 'kor' ? SD.ko : SD.ma;
  const { totals, choices } = useMemo(() => {
    const totals = Object.keys(data).map(Number).sort((a, b) => b - a);
    const cs = new Set<number>();
    Object.values(data).forEach((r) => Object.keys(r).forEach((c) => cs.add(+c)));
    return { totals, choices: [...cs].sort((a, b) => b - a) };
  }, [data]);
  return (
    <section>
      <h2 className="sec">{title}</h2>
      <div className="tbl-wrap tall">
        <table className="tbl mx">
          <thead>
            <tr><th className="corner">총점＼선택</th>{choices.map((c) => <th key={c}>{c}</th>)}</tr>
          </thead>
          <tbody>
            {totals.map((t) => (
              <tr key={t}>
                <th>{t}</th>
                {choices.map((c) => {
                  const std = data[String(t)]?.[String(c)];
                  if (std === undefined) return <td key={c} className="na" aria-label="불가능한 조합" />;
                  const [p, g] = lut[String(std)] ?? ['-', '9'];
                  return <td key={c} className={GRADE_CLASS(+g)} title={`표준점수 ${std} · 백분위 ${p} · ${g}등급`}>{std}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function PctTable() {
  const stds = useMemo(() => {
    const s = new Set([...Object.keys(SD.ko), ...Object.keys(SD.ma)].map(Number));
    return [...s].sort((a, b) => b - a);
  }, []);
  return (
    <div className="tbl-wrap tall" style={{ maxWidth: 640 }}>
      <table className="tbl">
        <thead><tr><th>표준점수</th><th>국어 백분위</th><th>국어 등급</th><th>수학 백분위</th><th>수학 등급</th></tr></thead>
        <tbody>
          {stds.map((s) => {
            const k = SD.ko[String(s)], m = SD.ma[String(s)];
            return (
              <tr key={s}>
                <th style={{ textAlign: 'center' }}>{s}</th>
                <td>{k?.[0] ?? ''}</td><td className={k ? GRADE_CLASS(+k[1]) : undefined}>{k?.[1] ?? ''}</td>
                <td>{m?.[0] ?? ''}</td><td className={m ? GRADE_CLASS(+m[1]) : undefined}>{m?.[1] ?? ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function TamTable() {
  const [grp, setGrp] = useState<'사탐' | '과탐'>('사탐');
  const subs = TAMS.filter((t) => t.group === grp);
  const raws = Array.from({ length: 21 }, (_, i) => 50 - i);
  return (
    <>
      <div style={{ marginBottom: 10 }}>
        <Seg label="탐구 영역" value={grp} onChange={setGrp} options={[{ v: '사탐', label: '사회탐구' }, { v: '과탐', label: '과학탐구' }]} />
      </div>
      <div className="tbl-wrap tall">
        <table className="tbl mx">
          <thead><tr><th className="corner">원점수</th>{subs.map((s) => <th key={s.key}>{s.label}</th>)}</tr></thead>
          <tbody>
            {raws.map((r) => (
              <tr key={r}>
                <th>{r}</th>
                {subs.map((s) => {
                  const v = SD.tam[s.html]?.[String(r)];
                  if (!v) return <td key={s.key} className="na" aria-label="불가능한 점수" />;
                  const vb = vbOf(v[1]);
                  return (
                    <td key={s.key} className={GRADE_CLASS(v[2])} title={`표준점수 ${v[0]} · 백분위 ${v[1]} · ${v[2]}등급${vb !== undefined ? ` · 변표 ${vb}` : ''}`}>
                      <b>{v[0]}</b><span className="sub" style={{ color: 'inherit', opacity: .8 }}>{v[1]}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2 className="sec">사과탐 공통 변환표준점수 (백분위 80~100)</h2>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead><tr><th className="l">백분위</th>{Object.keys(SD.vb).map(Number).sort((a, b) => b - a).map((p) => <th key={p}>{p}</th>)}</tr></thead>
          <tbody><tr><th>변표</th>{Object.keys(SD.vb).map(Number).sort((a, b) => b - a).map((p) => <td key={p}>{SD.vb[String(p)].toFixed(2)}</td>)}</tr></tbody>
        </table>
      </div>
    </>
  );
}
