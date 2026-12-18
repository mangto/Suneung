import D from '../data/suneung.json';
import RAW from '../data/raw.json';
import OFFICIAL from '../data/official.json';
import type { KorSel, MathSel, StudentScores } from '../engine/types';

/** 가채점 분석 자료(HTML)의 표: mx[선택][총점][선택점수]=표점, ko/ma[표점]=[백분위,등급], tam[과목][원점수]=[표점,백분위,등급], vb[백분위]=변표 */
type SuneungData = {
  mx: Record<string, Record<string, Record<string, number>>>;
  ko: Record<string, [string, string]>;
  ma: Record<string, [string, string]>;
  tam: Record<string, Record<string, [number, number, number]>>;
  vb: Record<string, number>;
};
export const SD = D as unknown as SuneungData;
const RAWT = RAW as unknown as Record<string, Record<string, [number, number, number]>>;

/** 평가원 실채점 자료: tbl[표점]=[백분위,등급], raw=원점수→표점(국수는 추정, 탐구는 선형 적합), link[표점]=같은 누적 위치의 분석기 표점 */
type OffArea = { n: number; cuts: number[]; tbl: Record<string, [number, number]>; link: Record<string, number> };
type OfficialData = {
  kor: OffArea & { raw: Record<string, Record<string, number>>; hist?: HistModel; crux?: CruxModel };
  math: OffArea & { raw: Record<string, Record<string, number>>; hist?: HistModel; crux?: CruxModel };
  tam: Record<string, OffArea & { raw: Record<string, number>; fit: [number, number, number] }>;
  eng: number[]; hist: number[];
};
/** 유사 연도 구조: 이번 공식 분포와 가장 비슷한 과거 수능의 선택과목별 순위를 이번 분포로 옮긴 표 */
type HistModel = { donor: string; sim: number; raw: Record<string, Record<string, number>>; backtest: { exact: number; within1: number } };
/** Crux Table(오르비) 최종 산출 공식: 표점 = 반올림(a·공통 + b·선택 + k), 성적조사 기반. check=오르비 성적표 인증 대조 */
type CruxModel = { formula: Record<string, [number, number, number]>; raw: Record<string, Record<string, number>>; check: { n: number; exact: number; within1: number; base: [number, number]; hist: [number, number] | null } };
export const OFF = OFFICIAL as unknown as OfficialData;
/** '2411수능' → '25학년도 수능' */
export const donorLabel = (d: string) => `${(+d.slice(0, 2) + 1)}학년도 수능`;

/** 공식 표점 → 백분위·등급(공식) + 엔진용 분석기 표점 */
function fromOfficial(area: OffArea, std: number, approx: boolean): Converted | { error: string } {
  const keys = Object.keys(area.tbl).map(Number);
  const max = Math.max(...keys);
  if (std > max) return { error: `최고 ${max}점` };
  const k = area.tbl[String(std)] ? std : keys.filter((x) => x <= std).sort((a, b) => b - a)[0] ?? Math.min(...keys);
  const [pct, grade] = area.tbl[String(k)];
  return { std: area.link[String(k)] ?? std, htmlStd: std, pct, grade, src: 'official', approx };
}

export const KOR_SEL: { v: KorSel; label: string }[] = [
  { v: '언매', label: '언어와 매체' },
  { v: '화작', label: '화법과 작문' },
];
export const MATH_SEL: { v: MathSel; label: string }[] = [
  { v: '미적', label: '미적분' },
  { v: '기하', label: '기하' },
  { v: '확통', label: '확률과 통계' },
];

export interface TamSubject {
  key: string; // 공백 없는 키
  label: string; // 화면 표기
  html: string; // 가채점 자료 키
  analyzer: string; // 분석기 과목명
  group: '사탐' | '과탐';
}
const TAM_LIST: [string, string, '사탐' | '과탐'][] = [
  ['생활과 윤리', '생활과 윤리', '사탐'], ['윤리와 사상', '윤리와 사상', '사탐'], ['한국지리', '한국지리', '사탐'],
  ['세계지리', '세계지리', '사탐'], ['동아시아사', '동아시아사', '사탐'], ['세계사', '세계사', '사탐'],
  ['경제', '경제', '사탐'], ['정치와 법', '정치와 법', '사탐'], ['사회·문화', '사회·문화', '사탐'],
  ['물리학Ⅰ', '물리학 Ⅰ', '과탐'], ['화학Ⅰ', '화학 Ⅰ', '과탐'], ['생명과학Ⅰ', '생명과학 Ⅰ', '과탐'],
  ['지구과학Ⅰ', '지구과학 Ⅰ', '과탐'], ['물리학Ⅱ', '물리학 Ⅱ', '과탐'], ['화학Ⅱ', '화학 Ⅱ', '과탐'],
  ['생명과학Ⅱ', '생명과학 Ⅱ', '과탐'], ['지구과학Ⅱ', '지구과학 Ⅱ', '과탐'],
];
export const TAMS: TamSubject[] = TAM_LIST.map(([html, analyzer, group]) => ({
  key: html.replace(/ /g, ''), label: html, html, analyzer, group,
}));
export const tamByKey = (k: string) => TAMS.find((t) => t.key === k);

export type Basis = 'official' | 'html' | 'analyzer';
export interface Converted {
  std: number;
  pct: number;
  grade: number;
  src: Basis; // 실제로 쓴 표
  htmlStd?: number; // 화면에 보이는 표점(가채점 자료·실채점). std는 엔진(분석기 분포)용
  approx?: boolean; // 국어·수학 원점수 → 실채점 표점 추정값
  note?: string; // '성적표' | '보정 +2' 등
  est?: number; // 보정 전 추정 표점
}

/** 성적표 보정 데이터: 선택과목·공통·선택 원점수와 성적표 표준점수 */
export interface Anchor { sel: string; c: number; e: number; std: number }
export interface Calib { on: boolean; anchors: Anchor[]; hist?: boolean; crux?: boolean }

const median = (xs: number[]) => {
  const a = [...xs].sort((x, y) => x - y);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};

/**
 * 가채점 자료가 매긴 순위(백분위)를 분석기 분포에서 같은 백분위의 표점으로 옮깁니다.
 * 같은 백분위 표점이 여럿이면 자료 표점에 가장 가까운 값, 없으면 백분위가 가장 가까운 값.
 * → 엔진의 환산·누백·지원선이 모두 분석기 한 분포 위에서 계산됩니다.
 */
function linkToAnalyzer(table: string, h: Converted): Converted {
  const rows = Object.values(RAWT[table] ?? {});
  if (!rows.length) return h;
  const score = (v: [number, number, number]) => Math.abs(v[1] - h.pct) * 1000 + Math.abs(v[0] - h.std);
  const best = rows.reduce((a, b) => (score(b) < score(a) ? b : a));
  return { std: best[0], pct: h.pct, grade: h.grade, src: 'html', htmlStd: h.std };
}
export type ConvResult = Converted | { error: string } | null;
export const isOk = (r: ConvResult): r is Converted => !!r && !('error' in r);

const SEL_FULL: Record<string, string> = { 언매: '국어(언매)', 화작: '국어(화작)', 미적: '수학(미적)', 기하: '수학(기하)', 확통: '수학(확통)' };

function intIn(s: string, lo: number, hi: number): number | null | 'bad' {
  if (s.trim() === '') return null;
  const n = Number(s);
  if (!Number.isInteger(n) || n < lo || n > hi) return 'bad';
  return n;
}

/** 국어·수학 원점수(공통/선택) → 표점·백분위·등급 */
export function convertKM(area: 'kor' | 'math', sel: string, common: string, choice: string, basis: Basis, cal?: Calib): ConvResult {
  const cmax = area === 'kor' ? 76 : 74, emax = area === 'kor' ? 24 : 26;
  const c = intIn(common, 0, cmax), e = intIn(choice, 0, emax);
  if (c === null || e === null) return null;
  if (c === 'bad' || e === 'bad') return { error: `공통 0~${cmax}, 선택 0~${emax} 정수` };
  const fromHtml = (): Converted | null => {
    const std = SD.mx[sel]?.[String(c + e)]?.[String(e)];
    if (std === undefined) return null;
    const [p, g] = (area === 'kor' ? SD.ko : SD.ma)[String(std)] ?? [];
    if (p === undefined) return null;
    return { std, pct: +p, grade: +g, src: 'html' };
  };
  const fromAnalyzer = (): Converted | null => {
    const v = RAWT[SEL_FULL[sel]]?.[`${c}-${e}`];
    return v ? { std: v[0], pct: v[1], grade: v[2], src: 'analyzer' } : null;
  };
  if (basis === 'official') {
    const oa = area0(area);
    const cruxT = cal?.crux ? oa.crux?.raw[SEL_FULL[sel]] : undefined;
    const histT = !cruxT && cal?.hist ? oa.hist?.raw[SEL_FULL[sel]] : undefined;
    const table = cruxT ?? histT ?? oa.raw[SEL_FULL[sel]] ?? {};
    const est = table[`${c}-${e}`];
    if (est === undefined) return { error: '배점상 나올 수 없는 조합' };
    const baseNote = cruxT ? 'Crux 공식' : histT && oa.hist ? `${donorLabel(oa.hist.donor).replace('학년도 수능', '수능')} 구조` : undefined;
    if (cal?.on) {
      const mine = cal.anchors.filter((a) => a.sel === sel);
      // 같은 원점수 조합의 성적표 값이 있으면 그대로(정확)
      const exact = mine.find((a) => a.c === c && a.e === e);
      if (exact) {
        const r = fromOfficial(oa, exact.std, false);
        return 'error' in r ? r : { ...r, note: '성적표', est };
      }
      // 다른 조합의 성적표 값들과 추정의 차이(중앙값)만큼 이 선택과목 표 전체를 이동
      const deltas = mine.map((a) => a.std - (table[`${a.c}-${a.e}`] ?? a.std));
      if (deltas.length) {
        const max = Math.max(...Object.keys(oa.tbl).map(Number));
        const off = Math.round(median(deltas));
        const v = Math.min(max, est + off);
        const r = fromOfficial(oa, v, true);
        return 'error' in r ? r : { ...r, note: off ? `보정 ${off > 0 ? '+' : ''}${off}` : '보정 0', est };
      }
    }
    const r = fromOfficial(oa, est, true);
    return 'error' in r || !baseNote ? r : { ...r, note: baseNote };
  }
  const h = fromHtml();
  const r = basis === 'html' ? (h ? linkToAnalyzer(SEL_FULL[sel], h) : fromAnalyzer()) : fromAnalyzer() ?? h;
  return r ?? { error: '배점상 나올 수 없는 조합' };
}

const area0 = (a: 'kor' | 'math') => (a === 'kor' ? OFF.kor : OFF.math);

/** 국어·수학 표준점수 직접 입력(성적표) → 공식 백분위·등급 */
export function convertKMStd(area: 'kor' | 'math', std: string): ConvResult {
  const s = intIn(std, 0, 200);
  if (s === null) return null;
  if (s === 'bad') return { error: '표준점수를 정수로 입력' };
  if (OFF[area]) return fromOfficial(area0(area), s, false);
  const tbl = area === 'kor' ? SD.ko : SD.ma;
  const keys = Object.keys(tbl).map(Number);
  if (s > Math.max(...keys)) return { error: `최고 ${Math.max(...keys)}점` };
  const k = keys.filter((x) => x <= s).sort((a, b) => b - a)[0] ?? Math.min(...keys);
  const [p, g] = tbl[String(k)];
  return { std: s, pct: +p, grade: +g, src: 'html' };
}

/** 탐구 원점수 → 표점·백분위·등급 */
export function convertTam(key: string, raw: string, basis: Basis): ConvResult {
  const t = tamByKey(key);
  const r = intIn(raw, 0, 50);
  if (!t || r === null) return null;
  if (r === 'bad') return { error: '0~50 정수' };
  const fromHtml = (): Converted | null => {
    const v = SD.tam[t.html]?.[String(r)];
    return v ? { std: v[0], pct: v[1], grade: v[2], src: 'html' } : null;
  };
  const fromAnalyzer = (): Converted | null => {
    const v = RAWT[t.key]?.[String(r)];
    return v ? { std: v[0], pct: v[1], grade: v[2], src: 'analyzer' } : null;
  };
  if (basis === 'official') {
    const o = OFF.tam[t.key];
    const v = o?.raw[String(r)];
    return v === undefined ? { error: '배점상 나올 수 없는 점수' } : fromOfficial(o, v, false);
  }
  const h = fromHtml();
  const out = basis === 'html' ? (h ? linkToAnalyzer(t.key, h) : fromAnalyzer()) : fromAnalyzer() ?? h;
  return out ?? { error: '배점상 나올 수 없는 점수' };
}

/** 탐구 표준점수 직접 입력 → 백분위·등급(같은 표점 중 하나, 없으면 가까운 아래 값) */
export function convertTamStd(key: string, std: string): ConvResult {
  const t = tamByKey(key);
  const s = intIn(std, 0, 100);
  if (!t || s === null) return null;
  if (s === 'bad') return { error: '표준점수를 정수로 입력' };
  if (OFF.tam[t.key]) return fromOfficial(OFF.tam[t.key], s, false);
  const rows: [number, number, number][] = [
    ...Object.values(SD.tam[t.html] ?? {}),
    ...Object.values(RAWT[t.key] ?? {}),
  ];
  if (!rows.length) return { error: '자료 없음' };
  const exact = rows.find((v) => v[0] === s);
  const near = exact ?? rows.filter((v) => v[0] <= s).sort((a, b) => b[0] - a[0])[0] ?? rows.sort((a, b) => a[0] - b[0])[0];
  if (s > Math.max(...rows.map((v) => v[0]))) return { error: `최고 ${Math.max(...rows.map((v) => v[0]))}점` };
  return { std: s, pct: near[1], grade: near[2], src: 'html' };
}

export const vbOf = (pct: number): number | undefined => SD.vb[String(pct)];

// ---------------- 입력 상태 ----------------
export interface Inputs {
  mode: 'raw' | 'std';
  basis: Basis;
  kor: { sel: KorSel; common: string; choice: string; std: string };
  math: { sel: MathSel; common: string; choice: string; std: string };
  eng: string; // 등급
  hist: string; // 등급
  tam: { key: string; raw: string; std: string }[];
  naesin: Record<string, string>;
  calib: boolean; // 성적표 보정 스위치
  histYear: boolean; // 유사 연도 구조 스위치
  crux: boolean; // 커뮤니티 공식(Crux) 스위치
  conservative: number; // 보수적 보정 0(끔)~1(약하게)~2(강하게)
  real: boolean; // 실채점 데이터(환산표·누백표·지원선을 실채점 점수로 다시 만든 사본) 스위치
  anchors: Anchor[];
}

export const EMPTY_INPUTS: Inputs = {
  mode: 'raw',
  basis: 'official',
  kor: { sel: '언매', common: '', choice: '', std: '' },
  math: { sel: '미적', common: '', choice: '', std: '' },
  eng: '',
  hist: '',
  tam: [
    { key: '사회·문화', raw: '', std: '' },
    { key: '생명과학Ⅰ', raw: '', std: '' },
  ],
  naesin: {},
  calib: false,
  histYear: false,
  crux: true,
  real: true,
  conservative: 0,
  anchors: [],
};

export interface Derived {
  kor: ConvResult;
  math: ConvResult;
  eng: number | null;
  hist: number | null;
  tam: ConvResult[];
  student: StudentScores;
  complete: boolean; // 국·수·영·한·탐2 모두 입력
  dupTam: boolean;
  real: boolean; // 엔진이 실채점 데이터 사본을 씀(공식 표점 그대로 환산)
}

/** 실채점 데이터를 쓸 수 있는 입력인지: 실채점 기준 원점수 또는 표준점수 직접 입력(공식 표) */
export const usesReal = (inp: Inputs) => inp.real && (inp.mode === 'std' || inp.basis === 'official');

export function derive(inp: Inputs): Derived {
  const cal: Calib = { on: inp.calib, anchors: inp.anchors ?? [], hist: inp.histYear, crux: inp.crux };
  const real = usesReal(inp);
  // 실채점 데이터 사본은 공식 표점 그대로 환산 → 분석기 표점으로 옮기지 않음
  const own = (r: ConvResult): ConvResult => (real && isOk(r) && r.src === 'official' ? { ...r, std: r.htmlStd ?? r.std } : r);
  const kor = own(inp.mode === 'raw'
    ? convertKM('kor', inp.kor.sel, inp.kor.common, inp.kor.choice, inp.basis, cal)
    : convertKMStd('kor', inp.kor.std));
  const math = own(inp.mode === 'raw'
    ? convertKM('math', inp.math.sel, inp.math.common, inp.math.choice, inp.basis, cal)
    : convertKMStd('math', inp.math.std));
  const tam = inp.tam.map((t) => own(inp.mode === 'raw' ? convertTam(t.key, t.raw, inp.basis) : convertTamStd(t.key, t.std)));
  const eng = inp.eng ? +inp.eng : null;
  const hist = inp.hist ? +inp.hist : null;
  const dupTam = inp.tam.length === 2 && inp.tam[0].key === inp.tam[1].key;
  const student: StudentScores = {
    kor: isOk(kor) ? { sel: inp.kor.sel, std: kor.std } : null,
    math: isOk(math) ? { sel: inp.math.sel, std: math.std } : null,
    eng,
    hist,
    tam: inp.tam
      .map((t, i) => ({ t, r: tam[i] }))
      .filter(({ r }, i) => isOk(r) && !(dupTam && i === 1))
      .map(({ t, r }) => ({ subject: tamByKey(t.key)!.analyzer, std: (r as Converted).std })),
  };
  const complete = !!(student.kor && student.math && eng && hist && student.tam.length === 2);
  return { kor, math, eng, hist, tam, student, complete, dupTam, real };
}

export const GRADE_CLASS = (g: number) => `g${Math.min(g, 6)}`;

/** 현재 입력 조합의 성적표 표점(보정 데이터)을 넣거나 지움 */
export function setCardStd(inp: Inputs, area: 'kor' | 'math', value: string): Inputs {
  const sel = inp[area].sel;
  const c = Number(inp[area].common), e = Number(inp[area].choice);
  const rest = inp.anchors.filter((a) => !(a.sel === sel && a.c === c && a.e === e));
  const v = Number(value);
  if (value.trim() === '' || !Number.isInteger(v) || inp[area].common === '' || inp[area].choice === '') return { ...inp, anchors: rest };
  return { ...inp, anchors: [...rest, { sel, c, e, std: v }] };
}

export function cardStdOf(inp: Inputs, area: 'kor' | 'math'): string {
  const sel = inp[area].sel, c = Number(inp[area].common), e = Number(inp[area].choice);
  if (inp[area].common === '' || inp[area].choice === '') return '';
  const a = inp.anchors.find((x) => x.sel === sel && x.c === c && x.e === e);
  return a ? String(a.std) : '';
}

/**
 * 보수적 보정(학과별): 지원선(적정·예상·소신)을 그 학과 위험도만큼 엄격한 누백 쪽으로 옮긴 사본.
 * risk[i] = [σ, 편향] (로그 누백, scripts/rebase/risk.ts): σ = 구간 평균보다 큰 과거 변동 + 출처 간 불일치, 편향 = 다른 출처들이 이 학과만 더 엄격하게 보는 정도.
 * t(0~2): 이동량 = (t/2)·(max(0, 편향) + σ)  → 약하게(1) = 0.5σ(+편향의 절반), 강하게(2) = 1σ(+편향).
 * 위험도가 없으면 σ 0.1로 처리. 점수 이동은 그 학과의 적정~소신 구간 기울기로 환산.
 */
export type Risk = Record<string, [number, number]>;
export function conservativeUnits<T extends (number | null | string | (number | null)[])[]>(units: T[], t: number, risk?: Risk): T[] {
  if (!(t > 0)) return units;
  const ok = (x: unknown): x is number => typeof x === 'number' && x > 0;
  return units.map((u, i) => {
    const [hi, mid, lo, nh, nm, nl] = [u[2], u[3], u[4], u[5], u[6], u[7]];
    if (typeof hi !== 'number' || typeof mid !== 'number' || typeof lo !== 'number' || !ok(nh) || !ok(nm) || !ok(nl) || nl <= nh) return u;
    const [sig0, bias0] = risk?.[i] ?? [0.1, 0];
    const sig = Math.min(0.6, Math.max(0, sig0)), bias = Math.min(0.5, Math.max(0, bias0));
    const dLog = -(t / 2) * (sig + bias); // 누백을 줄이는 쪽(엄격)
    const slope = (hi - lo) / (Math.log(nh) - Math.log(nl)); // 점수 / 로그 누백 (음수)
    const d = slope * dLog, f = Math.exp(dLog);
    const v = [...u] as T;
    v[2] = hi + d; v[3] = mid + d; v[4] = lo + d;
    v[5] = nh * f; v[6] = nm * f; v[7] = nl * f;
    return v;
  });
}
