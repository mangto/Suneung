import type { UnitRow } from '../engine/types';
import type { UnitResult } from './useAnalysis';

/**
 * 추천: 각 모집단위의 환산식(반영비 포함)으로 계산한 내 환산점수를 그 모집단위의 지원선(적정·예상·소신 점수)과 비교합니다.
 * 판정·합격 확률은 환산점수만으로 정하고, 누백은 쓰지 않습니다.
 */
export type Tier = '상향' | '적정' | '안정';
export const TIERS: { t: Tier; lo: number; hi: number; desc: string }[] = [
  { t: '상향', lo: 20, hi: 50, desc: '합격 확률 20~49%' },
  { t: '적정', lo: 50, hi: 80, desc: '50~79%' },
  { t: '안정', lo: 80, hi: 101, desc: '80% 이상' },
];

export function tierOf(p: number | null): Tier | null {
  if (p === null) return null;
  return TIERS.find((x) => p >= x.lo && p < x.hi)?.t ?? null;
}

/** 국·수·탐 반영 비중의 성격 */
export type Mix = '수학' | '국어' | '탐구' | '균등' | '혼합';
export const MIX_LABEL: Record<Mix, string> = {
  수학: '수학 비중 큰 곳', 국어: '국어 비중 큰 곳', 탐구: '탐구 비중 큰 곳', 균등: '국수탐 비슷한 곳', 혼합: '그 밖',
};
export function mixOf(r: UnitRow[24]): Mix | null {
  const [k, m, t] = r;
  if (k === null || m === null || t === null) return null; // 택n 등 비중이 정해지지 않은 곳
  const mx = Math.max(k, m, t);
  const mn = Math.min(k, m, t);
  if (mx - mn < 0.04) return '균등';
  const second = k + m + t - mx - mn;
  if (mx - second < 0.04) return '혼합';
  return mx === m ? '수학' : mx === k ? '국어' : '탐구';
}

export interface RecRow extends UnitResult {
  tier: Tier;
  /** 반영비 궁합: 이 환산식에서의 내 위치가 평소(기준)보다 얼마나 위인지. +0.2 = 상위 % 숫자가 20% 작음 */
  adv: number | null;
  mix: Mix | null;
}

/**
 * 기준 위치 = 가·나·다군 모집단위가 쓰는 환산식들에서 내 상위 %의 중앙값.
 * 각 환산식의 상위 %는 그 식(반영비)으로 계산한 환산점수의 순위라, 중앙값과 비교하면 어느 반영비가 나에게 유리한지 보입니다.
 */
export function baselineNb(rows: UnitResult[]): number | null {
  const seen = new Map<string, number>();
  for (const r of rows) {
    if (!['가', '나', '다'].includes(r.u[11]) || r.j.verdict === '제외' || r.j.verdict === '정보없음') continue;
    if (r.f.nb !== null && r.f.nb > 0) seen.set(r.f.name, r.f.nb);
  }
  const v = [...seen.values()].sort((a, b) => a - b);
  if (!v.length) return null;
  const h = v.length >> 1;
  return v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2;
}

/** 안정 구간 상한: 예상점수에서 (적정점수−예상점수)의 이 배수까지만. 그보다 한참 아래 대학은 추천에서 뺌 */
export const SAFE_MAX = 2.5;

export function toRec(r: UnitResult, base: number | null, deep = false): RecRow | null {
  const tier = tierOf(r.j.prob);
  if (!tier || r.j.verdict === '제외' || r.j.verdict === '정보없음') return null;
  if (tier === '안정' && !deep && (margin(r) ?? 0) > SAFE_MAX) return null;
  const adv = base !== null && r.f.nb !== null && r.f.nb > 0 ? 1 - r.f.nb / base : null;
  return { ...r, tier, adv, mix: mixOf(r.u[24]) };
}

/** 여유 = (내 점수 − 예상점수)를 그 모집단위 지원선 간격으로 나눈 값. 환산식마다 만점이 달라도 비교 가능 */
export function margin(r: UnitResult): number | null {
  const [, , hi, mid, lo] = r.u;
  const s = r.j.score;
  if (s === null || hi === null || mid === null || lo === null) return null;
  const step = s >= mid ? hi - mid : mid - lo;
  return step > 1e-6 ? (s - mid) / step : null;
}
