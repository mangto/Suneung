export interface FormulaDef {
  univ: string;
  rows: Record<string, number>; // 행 번호 → exprs 인덱스
  meta: {
    req: string; sel: string; wsel: string; tamN: number | string;
    mathSel: string; tamSel: string; hanSub: string; lang2Sub: string;
  };
}

export interface AnalyzerData {
  naesin: Record<string, { max: number | null; min: number; def: number }>;
  subjRows: Record<string, string>;
  maxStd: Record<string, number>;
  pop: { i: number; m: number };
  exprs: string[];
  formulas: Record<string, FormulaDef>;
  univCond: Record<string, string>;
  unitCond: Record<string, string>;
  years: string[];
}

export interface ConvData {
  subjects: Record<string, { off: number; std: number[]; pct: number[]; grade: number[] }>;
  cols: Record<string, number[]>;
}

export interface CumulData {
  pcts: number[];
  tables: Record<string, { i?: (number | null)[]; m?: (number | null)[] }>;
}

/** units.json 한 행(추출 스크립트의 컬럼 순서) */
export type UnitRow = [
  string, string, // 0 대학, 1 전공
  number | null, number | null, number | null, // 2-4 적정/예상/소신 점수
  number | null, number | null, number | null, // 5-7 적정/예상/소신 누백
  (number | null)[], (number | null)[], // 8 과거 합격권 누백, 9 과거 70% 누백
  string, string, number | null, // 10 대학구분, 11 모집군, 12 정원
  string, string, string, // 13 시도, 14 시군, 15 학과특성
  string, string, string, // 16 대학약칭, 17 전공약칭, 18 선발유형
  string, string, string, // 19 점수환산, 20 수탐선택, 21 수능요소
  string, number | null, // 22 수능조합, 23 탐구과목수
  (number | null)[], (number | null)[], // 24 국수탐 구성비, 25 영어 1~9 환산
];

export type KorSel = '언매' | '화작';
export type MathSel = '미적' | '기하' | '확통';

/** 엔진 입력: 표준점수·등급 기준 */
export interface StudentScores {
  kor: { sel: KorSel; std: number } | null;
  math: { sel: MathSel; std: number } | null;
  eng: number | null; // 등급
  hist: number | null; // 등급
  tam: { subject: string; std: number }[]; // 분석기 과목명(예: '물리학 Ⅰ')
}
