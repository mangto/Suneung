import type { CSSProperties } from 'react';
import { useScores } from '../lib/store';

const HINT =
  '학과마다 불확실한 만큼 지원선을 엄격하게 옮깁니다. 불확실성 = 그 학과 과거 5개년 합격선 변동 + 출처(작년 실제 입결·작년 컷 분포·5개년 70%컷·대성) 간 차이. ' +
  '약하게 = 0.5σ, 강하게 = 1σ(다른 출처들이 이 학과를 유독 높게 보면 그만큼 더)';

/** 0(끔)~1(약하게)~2(강하게) 사이의 값을 사람이 읽는 말로 */
export function conservativeLabel(t: number) {
  if (!(t > 0)) return '끔';
  if (t === 1) return '약하게';
  if (t === 2) return '강하게';
  return t < 1 ? `약 ${Math.round(t * 100)}%` : `강 ${Math.round((t - 1) * 100)}%`;
}

/** 보수적 보정 슬라이더(성적 입력·합격 예측 화면 공용, 값은 성적 입력과 함께 저장) */
export default function ConservativeSlider() {
  const { inputs, setInputs } = useScores();
  const t = inputs.conservative ?? 0;
  const on = t > 0;
  const put = (v: number) => setInputs((p) => ({ ...p, conservative: v }));
  // 값 표시를 누르면 끔 → 약하게 → 강하게 → 끔 순서로 딱 맞춰 이동
  const next = t < 1 ? 1 : t < 2 ? 2 : 0;
  return (
    <div className="cslider" data-on={on} title={HINT} role="group" aria-label="보수적 보정">
      <label className="cslider-name" htmlFor="cslider-range">보수적 보정</label>
      <span className="cslider-track" style={{ '--p': `${(t / 2) * 100}%` } as CSSProperties}>
        <input id="cslider-range" type="range" min={0} max={2} step={0.1} value={t} aria-label="보수적 보정 정도"
          aria-valuetext={conservativeLabel(t)} onChange={(e) => put(+e.target.value)} />
        {[0, 1, 2].map((k) => <i key={k} className={k <= t ? 'on' : undefined} style={{ left: `calc(9px + (100% - 18px) * ${k / 2})` }} />)}
      </span>
      <button type="button" className="cslider-val" onClick={() => put(next)}
        aria-label={`보수적 보정 ${conservativeLabel(t)}, 누르면 ${conservativeLabel(next)}`}>{conservativeLabel(t)}</button>
    </div>
  );
}

export { HINT as CONSERVATIVE_HINT };
