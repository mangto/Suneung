"""
실채점 재구성에 필요한 원자료를 한 번만 읽어 data/rebase-src.json 으로 캐시합니다(원본 파일은 읽기만 함).

  python scripts/rebase/source.py --dir <평가원 xlsx 폴더> --xlsx <분석기 xlsx 사본>

- off: 평가원 표준점수 도수분포 {과목: {표점: 인원}} (국어·수학·탐구 17과목)
- ana_cum: 분석기 가채점 누적% {과목: {표점: [누적%(성적표), 누적%(선택과목內)]}}
- vb: 분석기 참고1의 대학별 탐구 변환표준점수 {'과탐'|'사탐': {열이름: [백분위 100..0 → 변표]}}
- pop: 분석기 응시인원(2611 가채점 추정)
"""
import argparse, json, os, sys
import openpyxl

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from extract_official import blocks, find, norm  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dir', required=True)
    ap.add_argument('--xlsx', required=True)
    ap.add_argument('--out', default='data/rebase-src.json')
    a = ap.parse_args()

    dist_wb = openpyxl.load_workbook(find(a.dir, '도수분포'), data_only=True, read_only=True)
    off = blocks(list(dist_wb['국수'].iter_rows(values_only=True)), 5)
    off.update(blocks(list(dist_wb['사과탐'].iter_rows(values_only=True)), 5))
    off = {k: {str(s): c for s, c in v.items()} for k, v in off.items()}

    wb = openpyxl.load_workbook(a.xlsx, data_only=True, read_only=True)
    rows = [list(r) for r in wb['참고1)응시인원및변환표준점수'].iter_rows(max_row=110, values_only=True)]
    ana_cum, pop = {}, {}
    left = [list(r) for r in wb['참고1)응시인원및변환표준점수'].iter_rows(min_row=5, max_col=21, values_only=True)]
    for r in left:
        if r[1] and isinstance(r[2], (int, float)) and isinstance(r[8], (int, float)):
            ana_cum.setdefault(norm(r[1]), {})[str(int(r[2]))] = [float(r[8]), float(r[9])]
    for r in rows[4:]:
        if r[23] and isinstance(r[26], (int, float)):
            pop[norm(r[23])] = int(r[26])
    # 두 번째 블록(L~U열): 수학(문과)·수학(이과) 등
    for r in left:
        if len(r) > 20 and r[12] and isinstance(r[13], (int, float)) and isinstance(r[19], (int, float)):
            ana_cum.setdefault(norm(r[12]), {})[str(int(r[13]))] = [float(r[19]), float(r[20])]

    # 변환표준점수 표: 4행 헤더에서 '과탐백분위'/'사탐백분위' 열부터 다음 백분위 열 전까지
    hdr3, hdr4 = rows[2], rows[3]
    vb = {}
    starts = [c for c, v in enumerate(hdr4) if v in ('과탐백분위', '사탐백분위')]
    for i, c0 in enumerate(starts):
        grp = '과탐' if hdr4[c0] == '과탐백분위' else '사탐'
        end = starts[i + 1] if i + 1 < len(starts) else len(hdr4)
        body = [r for r in rows[4:] if c0 < len(r) and isinstance(r[c0], (int, float))]
        assert [int(r[c0]) for r in body] == list(range(100, -1, -1)), (grp, [r[c0] for r in body][:5])
        tbl = {}
        for c in range(c0 + 1, end):
            name = hdr3[c] or hdr4[c]
            if not name:
                continue
            vals = [r[c] if c < len(r) else None for r in body]
            if all(isinstance(v, (int, float)) for v in vals):
                tbl[str(name)] = [round(float(v), 6) for v in vals]
        vb[grp] = tbl
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    with open(a.out, 'w', encoding='utf-8') as f:
        json.dump({'off': off, 'ana_cum': ana_cum, 'vb': vb, 'pop': pop}, f, ensure_ascii=False)
    print('off', sorted(off), '\nana_cum', sorted(ana_cum), '\nvb', {k: len(v) for k, v in vb.items()}, '\npop', len(pop))


if __name__ == '__main__':
    main()
