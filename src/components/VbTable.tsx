import VB from '../data/real/vb.json';

/** 대학별 탐구 변환표준점수(변표). 생성: scripts/rebase/vb_official.py */
export interface VbMeta { univ: string; title: string; announced: string; source: string; url: string; bonus: string }
export type VbPart = '사탐' | '과탐';
/** part: 사탐·과탐 표가 다른 대학(예: 이화여대)의 표 구분. 없으면 사탐·과탐 같은 표 */
export interface VbTableData { values: number[]; kind: 'official' | 'partial' | 'analyzer'; est: number[]; meta?: VbMeta; part?: VbPart }
/** cols[열] = [실채점 표(사탐·과탐 분리면 사탐 표), 분석기 표, 실채점 과탐 표(분리일 때만)] */
const DATA = VB as unknown as { tables: VbTableData[]; cols: Record<string, [number, number] | [number, number, number]> };

/** 환산식 열이 쓰는 변표: real=true 면 실채점 기준(대학 발표 반영), false 면 분석기 추정. 변표를 안 쓰면 null.
 *  part 를 주면 그 탐구(사탐/과탐)에 쓰는 표 */
export function vbFor(col: string, real: boolean, part: VbPart = '사탐'): { id: number; t: VbTableData } | null {
  const c = DATA.cols[col];
  if (!c) return null;
  const id = !real ? c[1] : part === '과탐' && c.length > 2 ? c[2]! : c[0];
  return { id, t: DATA.tables[id] };
}

/** 환산식 열이 쓰는 변표 전부(사탐·과탐 분리면 2개) */
export function vbsFor(col: string, real: boolean): { id: number; t: VbTableData }[] {
  const a = vbFor(col, real, '사탐');
  if (!a) return [];
  const b = vbFor(col, real, '과탐')!;
  return a.id === b.id ? [a] : [a, b];
}


export const VB_KIND_LABEL: Record<VbTableData['kind'], string> = {
  official: '대학 공식 발표',
  partial: '일부 발표 + 추정',
  analyzer: '분석기 추정 (대학 발표 전)',
};

export const vbAt = (t: VbTableData, pct: number) => t.values[100 - pct];

/** 행 = 백분위 십의 자리, 열 = 일의 자리. mine: 내 탐구 백분위(강조) */
export function VbGrid({ t, mine = [] }: { t: VbTableData; mine?: { pct: number; label: string }[] }) {
  const est = new Set(t.est);
  const mineAt = new Map<number, string[]>();
  for (const m of mine) mineAt.set(m.pct, [...(mineAt.get(m.pct) ?? []), m.label]);
  const tens = [100, 90, 80, 70, 60, 50, 40, 30, 20, 10, 0];
  return (
    <div className="tbl-wrap">
      <table className="tbl vb-grid">
        <thead><tr><th className="l">백분위</th>{Array.from({ length: 10 }, (_, d) => <th key={d}>+{9 - d}</th>)}</tr></thead>
        <tbody>
          {tens.map((tn) => (
            <tr key={tn}>
              <th>{tn === 100 ? '100' : `${tn}대`}</th>
              {Array.from({ length: 10 }, (_, d) => {
                const p = tn + 9 - d;
                if (p > 100 || (tn === 100 && p !== 100)) return <td key={d} />;
                const isEst = t.kind === 'analyzer' || est.has(p);
                const who = mineAt.get(p);
                const cls = [isEst ? 'vb-est' : 'vb-known', who ? 'vb-mine' : ''].join(' ');
                return (
                  <td key={d} className={cls}
                    title={`백분위 ${p} · 변표 ${vbAt(t, p).toFixed(2)} · ${isEst ? '추정' : '발표값'}${who ? ` · 내 ${who.join(', ')}` : ''}`}>
                    {vbAt(t, p).toFixed(2)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
