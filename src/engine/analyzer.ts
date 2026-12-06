import { evalScalar, XlError, type EvalContext, type Scalar } from './formula';
import type { AnalyzerData, ConvData, CumulData, StudentScores, UnitRow } from './types';

const KOR_ROW: Record<string, number> = { 화작: 9, 언매: 10 };
const MATH_ROW: Record<string, number> = { 미적: 12, 기하: 13, 확통: 14 };
const META_ROW: Record<number, keyof AnalyzerData['formulas'][string]['meta']> = {
  64: 'req', 65: 'sel', 66: 'wsel', 67: 'tamN', 68: 'mathSel', 69: 'tamSel', 70: 'hanSub', 71: 'lang2Sub',
};

export interface SubjectCell {
  subject: string; // 분석기 과목명
  std: number; // 입력 표준점수(등급)
  idx: number; // conv 테이블 상대 인덱스
  pct: number;
  grade: number;
}

export interface FormulaResult {
  name: string;
  suneung: number | null; // 수능 환산점수
  naesin: number; // 내신(기본값 또는 입력)
  score: number | null; // 수능 + 내신
  eligible: boolean;
  nb: number | null; // 전체 누백(%)
  nbI: number | null;
  nbM: number | null;
}

export type Verdict = '적정' | '예상' | '소신' | '위험' | '제외' | '정보없음';

export interface UnitJudgement {
  verdict: Verdict;
  reason?: string;
  score: number | null;
  prob: number | null; // 0~100
  gap: number | null; // 내 점수 - 예상점수
}

export class Engine {
  constructor(public A: AnalyzerData, public conv: ConvData, public cumul: CumulData) {}

  /** 과목 표에서 표준점수 위치(정확히 없으면 그 이하 중 가장 가까운 값, 범위 밖이면 끝값) */
  locate(subject: string, std: number): SubjectCell | null {
    const s = this.conv.subjects[subject];
    if (!s) return null;
    let best = -1;
    for (let i = 0; i < s.std.length; i++) {
      if (s.std[i] === std) { best = i; break; }
      if (s.std[i] < std && (best < 0 || s.std[i] > s.std[best])) best = i;
    }
    if (best < 0) {
      // 입력이 표 최솟값보다 작으면 최솟값
      best = s.std.reduce((bi, v, i) => (v < s.std[bi] ? i : bi), 0);
    }
    if (std > Math.max(...s.std)) best = s.std.indexOf(Math.max(...s.std));
    return { subject, std, idx: best, pct: s.pct[best], grade: s.grade[best] };
  }

  /** 학생 점수 → 분석기 행(9~43)별 셀 */
  cells(st: StudentScores): Map<number, SubjectCell> {
    const m = new Map<number, SubjectCell>();
    const put = (row: number, subject: string, std: number) => {
      const c = this.locate(subject, std);
      if (c) m.set(row, c);
    };
    // 행 9/10(화작/언매)은 분석기에서 별도 표가 없어 국어 통합표를 씁니다. 11=국어, 15=수학 통합표.
    if (st.kor) {
      put(KOR_ROW[st.kor.sel], '국어', st.kor.std);
      put(11, '국어', st.kor.std);
    }
    if (st.math) {
      put(MATH_ROW[st.math.sel], `수학(${st.math.sel})`, st.math.std);
      put(15, '수학', st.math.std);
    }
    if (st.eng) put(16, '영어', st.eng);
    if (st.hist) put(17, '한국사', st.hist);
    const rowOf: Record<string, number> = {};
    for (const [r, name] of Object.entries(this.A.subjRows)) rowOf[name] = +r;
    for (const t of st.tam) {
      const r = rowOf[t.subject];
      if (r) put(r, t.subject, t.std);
    }
    return m;
  }

  run(st: StudentScores, naesinInput: Record<string, number> = {}) {
    const cells = this.cells(st);
    const memo = new Map<string, Map<number, Scalar>>();
    const A = this.A;
    const conv = this.conv;

    const extVal = (col: string, row: number): Scalar => {
      const c = cells.get(row);
      if (col === 'B') return c ? c.std : 0;
      if (!c) return '';
      if (col === 'C') return A.maxStd[(A.subjRows[row] ?? c.subject).replace(/ /g, '')] ?? '';
      if (col === 'D') return c.pct;
      if (col === 'E') return c.grade;
      return '';
    };

    const selfVal = (name: string, row: number): Scalar => {
      let fm = memo.get(name);
      if (!fm) memo.set(name, (fm = new Map()));
      if (fm.has(row)) return fm.get(row)!;
      const def = A.formulas[name];
      let v: Scalar = null;
      if (!def) v = new XlError('#REF!');
      else if (row >= 9 && row <= 43) {
        const c = cells.get(row);
        if (c && row !== 9 && row !== 10) {
          const sj = conv.subjects[c.subject];
          const col = conv.cols[name];
          v = col && sj ? col[sj.off + c.idx] ?? 0 : 0;
        } else v = 0;
      } else if (row === 3) {
        let s = 0;
        for (const r of [57, 58, 59, 60, 61]) {
          const x = selfVal(name, r);
          if (x instanceof XlError) { s = NaN; break; }
          if (typeof x === 'number') s += x;
          else if (typeof x === 'boolean') s += x ? 1 : 0;
        }
        v = Number.isNaN(s) ? new XlError('#VALUE!') : s;
      } else if (META_ROW[row]) {
        const mv = def.meta[META_ROW[row]];
        v = mv === '' ? null : mv;
      } else if (def.rows[row] !== undefined) {
        fm.set(row, new XlError('#CIRC!')); // 순환 참조 방지
        v = evalScalar(A.exprs[def.rows[row]], ctxFor(name));
      }
      fm.set(row, v);
      return v;
    };

    const eligible = (name: string) => {
      const a = selfVal(name, 62), b = selfVal(name, 63);
      return typeof a === 'number' && typeof b === 'number' && a * b === 1;
    };

    const ctxCache = new Map<string, EvalContext>();
    const ctxFor = (name: string): EvalContext => {
      let c = ctxCache.get(name);
      if (!c) {
        c = {
          self: (r) => selfVal(name, r),
          ext: extVal,
          xref: (n, r) => selfVal(n, r),
          inelig: (n) => !eligible(n),
        };
        ctxCache.set(name, c);
      }
      return c;
    };

    const results = new Map<string, FormulaResult>();
    const condCtx: EvalContext = { self: () => null, ext: extVal, xref: (n, r) => selfVal(n, r), inelig: (n) => !eligible(n) };

    const formula = (name: string): FormulaResult => {
      let r = results.get(name);
      if (r) return r;
      const t = selfVal(name, 3);
      const suneung = typeof t === 'number' && Number.isFinite(t) ? t : null;
      const nd = A.naesin[name];
      const naesin = nd ? (naesinInput[name] ?? defaultNaesin(name, nd.def, cells, () => selfVal(name, 3))) : 0;
      const score = suneung === null ? null : suneung + naesin;
      const nbI = score === null ? null : this.cumulPct(name, 'i', score);
      const nbM = score === null ? null : this.cumulPct(name, 'm', score);
      const { i: pi, m: pm } = A.pop;
      const nb = nbI !== null && nbM !== null ? (nbI * pi + nbM * pm) / (pi + pm) : nbI ?? nbM;
      r = { name, suneung, naesin, score, eligible: eligible(name), nb, nbI, nbM };
      results.set(name, r);
      return r;
    };

    const condition = (src: string | undefined): string => {
      if (!src) return '';
      const v = evalScalar(src, condCtx);
      return typeof v === 'string' ? v : '';
    };

    const judge = (u: UnitRow): UnitJudgement => {
      const fname = u[19];
      const f = formula(fname);
      if (!A.formulas[fname]) return { verdict: '정보없음', reason: '환산식 없음', score: null, prob: null, gap: null };
      if (!f.eligible) return { verdict: '제외', reason: eligReason(A.formulas[fname].meta, st), score: f.score, prob: null, gap: null };
      const r1 = condition(A.univCond[fname]) || condition(A.unitCond[`${u[0]}|${u[1]}`]);
      if (r1) return { verdict: '제외', reason: r1.replace(/^제외\(|\)$/g, ''), score: f.score, prob: null, gap: null };
      const [, , hi, mid, lo] = u;
      if (f.score === null || hi === null || mid === null || lo === null)
        return { verdict: '정보없음', score: f.score, prob: null, gap: null };
      const s = f.score;
      const verdict: Verdict = s >= hi ? '적정' : s >= mid ? '예상' : s >= lo ? '소신' : '위험';
      return { verdict, score: s, prob: probability(s, hi, mid, lo), gap: s - mid };
    };

    return { cells, formula, judge, eligible };
  }

  /** 환산점수 → 누백(%) : 분석기와 같은 방식(동점 포함/제외 평균) */
  cumulPct(name: string, side: 'i' | 'm', score: number): number | null {
    const arr = this.cumul.tables[name]?.[side];
    if (!arr) return null;
    const pcts = this.cumul.pcts;
    const one = (x: number) => {
      const first = arr.find((v) => v !== null);
      if (first == null) return null;
      if (x >= first) return 1e-10;
      let j = -1;
      for (let k = 0; k < arr.length; k++) {
        const v = arr[k];
        if (v !== null && v >= x) j = k;
      }
      return j < 0 ? null : pcts[j];
    };
    const a = one(score + 0.00999), b = one(score - 0.00999);
    if (a === null || b === null) return a ?? b;
    return (a + b) / 2;
  }
}

/**
 * 내신 미입력 시 분석기가 쓰는 기본값(비교내신). 일부 대학은 수능 등급으로 환산합니다.
 * (분석기 '내신입력' 시트 J~AA열 규칙)
 */
function defaultNaesin(name: string, fallback: number, cells: Map<number, SubjectCell>, suneung: () => Scalar): number {
  const g = (row: number) => cells.get(row)?.grade;
  const tamGrades = (from: number, to: number) => {
    const gs: number[] = [];
    for (let r = from; r <= to; r++) { const x = g(r); if (x !== undefined) gs.push(x); }
    return gs.sort((a, b) => b - a).slice(0, 2); // LARGE 1, 2 (나쁜 등급부터)
  };
  const tams = [...tamGrades(18, 25), ...tamGrades(26, 34)];
  const kor = g(11), math = g(15), eng = g(16), hist = g(17);
  const byTable = (t: number[], x: number | undefined) => (x === undefined ? undefined : t[x - 1]);
  const prefix = name.slice(0, 4);
  if (prefix === '경기자전') {
    const s = suneung();
    if (typeof s !== 'number') return fallback;
    return s >= 89 ? 5 : s >= 60 ? 4.9 : s >= 23 ? 4.8 : s >= 4 ? 4.5 : -0.5;
  }
  if (prefix === '경희태권') {
    const T = [100 / 3, 32, 89 / 3, 77 / 3, 20, 40 / 3, 23 / 3, 11 / 3, 0];
    const a = byTable(T, kor), b = byTable(T, eng);
    const t = tams.map((x) => T[x - 1]);
    if (a === undefined || b === undefined) return fallback;
    return a + b + (t.length ? Math.max(...t) : 0);
  }
  if (prefix === '김천간호') {
    const T = [20, 19.6, 19.2, 18.8, 18.4, 18, 17.2, 16, 14];
    const parts = [kor, math, eng, hist].map((x) => byTable(T, x));
    if (parts.some((x) => x === undefined)) return fallback;
    const t = tams.map((x) => T[x - 1]);
    return (parts as number[]).reduce((s, x) => s + x, 0) + (t.length ? Math.max(...t) : 0);
  }
  if (name === '상지물치') {
    const k = kor ?? 9, m = math ?? 9, e = eng ?? 9;
    const t = tams.length ? Math.min(...tams) : 9;
    return 2 * (105 - 5 * ((k + m + e + t) / 4));
  }
  if (prefix === '을지간호' || prefix === '을지사회') {
    const T = [10, 9.8, 9.6, 9.4, 9.2, 9, 7, 4, 1];
    const k = byTable(T, kor), m = byTable(T, math), e = byTable(T, eng);
    const t = tams.map((x) => T[x - 1]);
    const avgT = t.length ? t.reduce((s, x) => s + x, 0) / t.length : undefined;
    const best = (x: number | undefined) => Math.max(x ?? -Infinity, avgT ?? -Infinity);
    if (prefix === '을지간호') {
      if (m === undefined || e === undefined) return fallback;
      return m * 4 + e * 3 + best(k) * 3;
    }
    if (k === undefined || e === undefined) return fallback;
    return k * 3 + e * 4 + best(m) * 3;
  }
  return fallback;
}

function eligReason(meta: AnalyzerData['formulas'][string]['meta'], st: StudentScores): string {
  if (meta.mathSel === '미기' && !(st.math && st.math.sel !== '확통')) return '미적·기하 필수';
  if (meta.mathSel === '확' && st.math?.sel !== '확통') return '확통 필수';
  if (meta.tamSel === '과') return '과탐 필수';
  if (meta.tamSel === '사') return '사탐 필수';
  if (meta.tamSel === '(사)과' || meta.tamSel === '사(과)') return '지정 탐구 필요';
  return '응시 조건 미충족';
}

/**
 * 합격 확률 추정: 분석기 정의(적정=80%, 예상=50%, 소신=20%)를 지나는 로지스틱 곡선.
 * 예상점수 위/아래 구간의 기울기를 따로 맞춥니다.
 */
export function probability(s: number, hi: number, mid: number, lo: number): number {
  const L4 = Math.log(4);
  const up = Math.max(hi - mid, 1e-6) / L4;
  const dn = Math.max(mid - lo, 1e-6) / L4;
  const z = s >= mid ? (s - mid) / up : (s - mid) / dn;
  const p = 1 / (1 + Math.exp(-z));
  return Math.min(99, Math.max(1, p * 100));
}
