import D from '../data/suneung.json';
import RAW from '../data/raw.json';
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

export type Basis = 'html' | 'analyzer';
export interface Converted {
  std: number;
  pct: number;
  grade: number;
  src: Basis; // 실제로 쓴 표
  htmlStd?: number; // 백분위 맞추기 전 가채점 자료 표점
}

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
export function convertKM(area: 'kor' | 'math', sel: string, common: string, choice: string, basis: Basis): ConvResult {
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
  const h = fromHtml();
  const r = basis === 'html' ? (h ? linkToAnalyzer(SEL_FULL[sel], h) : fromAnalyzer()) : fromAnalyzer() ?? h;
  return r ?? { error: '배점상 나올 수 없는 조합' };
}

/** 국어·수학 표준점수 직접 입력 → 백분위·등급 */
export function convertKMStd(area: 'kor' | 'math', std: string): ConvResult {
  const s = intIn(std, 0, 200);
  if (s === null) return null;
  if (s === 'bad') return { error: '표준점수를 정수로 입력' };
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
}

export const EMPTY_INPUTS: Inputs = {
  mode: 'raw',
  basis: 'analyzer',
  kor: { sel: '언매', common: '', choice: '', std: '' },
  math: { sel: '미적', common: '', choice: '', std: '' },
  eng: '',
  hist: '',
  tam: [
    { key: '사회·문화', raw: '', std: '' },
    { key: '생명과학Ⅰ', raw: '', std: '' },
  ],
  naesin: {},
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
}

export function derive(inp: Inputs): Derived {
  const kor = inp.mode === 'raw'
    ? convertKM('kor', inp.kor.sel, inp.kor.common, inp.kor.choice, inp.basis)
    : convertKMStd('kor', inp.kor.std);
  const math = inp.mode === 'raw'
    ? convertKM('math', inp.math.sel, inp.math.common, inp.math.choice, inp.basis)
    : convertKMStd('math', inp.math.std);
  const tam = inp.tam.map((t) => (inp.mode === 'raw' ? convertTam(t.key, t.raw, inp.basis) : convertTamStd(t.key, t.std)));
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
  return { kor, math, eng, hist, tam, student, complete, dupTam };
}

export const GRADE_CLASS = (g: number) => `g${Math.min(g, 6)}`;
