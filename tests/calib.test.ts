import { describe, expect, it } from 'vitest';
import { convertKM, isOk, OFF } from '../src/lib/suneung';

const std = (r: ReturnType<typeof convertKM>) => (isOk(r) ? r.htmlStd : null);

describe('성적표 보정(국어·수학 실채점)', () => {
  const est = OFF.math.raw['수학(미적)']['70-22'];
  const estOther = OFF.math.raw['수학(미적)']['60-20'];

  it('스위치가 꺼져 있으면 추정값 그대로', () => {
    const r = convertKM('math', '미적', '70', '22', 'official', { on: false, anchors: [{ sel: '미적', c: 70, e: 22, std: est + 2 }] });
    expect(std(r)).toBe(est);
  });

  it('같은 원점수 조합은 성적표 값을 그대로 사용', () => {
    const r = convertKM('math', '미적', '70', '22', 'official', { on: true, anchors: [{ sel: '미적', c: 70, e: 22, std: est + 2 }] });
    expect(std(r)).toBe(est + 2);
    expect(isOk(r) && r.note).toBe('성적표');
  });

  it('다른 조합은 같은 선택과목 성적표와의 차이(중앙값)만큼 이동, 다른 선택과목은 영향 없음', () => {
    const cal = { on: true, anchors: [{ sel: '미적', c: 70, e: 22, std: est + 2 }] };
    expect(std(convertKM('math', '미적', '60', '20', 'official', cal))).toBe(Math.min(139, estOther + 2));
    expect(std(convertKM('math', '확통', '60', '20', 'official', cal))).toBe(OFF.math.raw['수학(확통)']['60-20']);
  });
});

describe('Crux 공식(오르비 성적조사 기반)', () => {
  const crux = (area: 'kor' | 'math', sel: string, c: number, e: number) =>
    std(convertKM(area, sel, String(c), String(e), 'official', { on: false, anchors: [], crux: true }));

  it('성적표로 확인된 만점 표점: 화작 134 · 언매 139 · 미적 139 · 확통 138 · 기하 137', () => {
    expect(crux('kor', '화작', 76, 24)).toBe(134);
    expect(crux('kor', '언매', 76, 24)).toBe(139);
    expect(crux('math', '미적', 74, 26)).toBe(139);
    expect(crux('math', '확통', 74, 26)).toBe(138);
    expect(crux('math', '기하', 74, 26)).toBe(137);
  });

  it('공식 반올림(0.5 올림)과 성적표 인증 예시', () => {
    expect(crux('kor', '언매', 74, 21)).toBe(134); // 134.498
    expect(crux('kor', '화작', 56, 18)).toBe(110); // Crux 적용 예시
    expect(crux('math', '확통', 66, 26)).toBe(132);
    expect(crux('math', '기하', 63, 15)).toBe(120);
  });

  it('배점상 가능한 조합으로는 공식 분포에서 0명인 국어 138점이 나오지 않음', () => {
    const t = OFF.kor.crux!.raw['국어(언매)'];
    const ok = (lost: number) => lost !== 1; // 국어는 2·3점 문항뿐
    const hits = Object.entries(t).filter(([k, v]) => {
      const [c, e] = k.split('-').map(Number);
      return v === 138 && ok(76 - c) && ok(24 - e);
    });
    expect(hits).toEqual([]);
  });

  it('켜면 유사 연도 구조보다 우선, 메모 표시', () => {
    const r = convertKM('math', '미적', '74', '26', 'official', { on: false, anchors: [], crux: true, hist: true });
    expect(isOk(r) && r.note).toBe('Crux 공식');
  });
});
