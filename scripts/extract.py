"""
고속성장분석기 xlsx 사본 + 가채점 분석 자료 HTML → src/data/*.json

사용:
  python scripts/extract.py --xlsx <analyzer.xlsx> --html <가채점 자료.html> --out src/data

xlsx는 scripts/convert-xlsb.ps1 로 만든 사본(수식 보존)이어야 합니다.
추출 데이터는 개인 로컬 사용 전용입니다(원본 파일의 배포 금지 조건을 따릅니다).
"""
import argparse
import json
import os
import re
import sys
from collections import Counter

import openpyxl
from openpyxl.utils import get_column_letter

S_CALC = '환산총점계산'
S_REF1 = '참고1)응시인원및변환표준점수'
S_REF2 = '참고2)표준점수to환산점수'
S_REF3 = '참고3)환산총점to누적백분위'
S_ANAL = '분석값'
S_UNITS = '전체기준분석결과'


def num(v, nd=4):
    if isinstance(v, bool) or v is None:
        return v
    if isinstance(v, (int, float)):
        r = round(float(v), nd)
        return int(r) if r == int(r) else r
    return v


def rows_of(ws, **kw):
    return [list(r) for r in ws.iter_rows(values_only=True, **kw)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--xlsx', required=True)
    ap.add_argument('--html', required=True)
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)

    print('loading workbook (values)...', flush=True)
    wv = openpyxl.load_workbook(a.xlsx, read_only=True, data_only=True)
    print('loading workbook (formulas)...', flush=True)
    wf = openpyxl.load_workbook(a.xlsx, read_only=True, data_only=False)

    # ---------- 참고1: 최고표점, 응시인원, 탐구 변표 최고점 ----------
    r1 = rows_of(wv[S_REF1], max_row=110)
    maxstd, pop = {}, {}
    for r in r1[4:]:
        if len(r) > 26 and r[23]:
            maxstd[str(r[23]).replace(' ', '')] = num(r[24])
            pop[str(r[23])] = num(r[26])
    hdr1 = r1[3]
    sci_max, soc_max = {}, {}
    am, fw, fx, lh = 38, 178, 179, 319  # AM..FW / FX..LH (0-index)
    for c in range(am, min(fw + 1, len(hdr1))):
        if hdr1[c]:
            sci_max[hdr1[c]] = num(r1[4][c])
    for c in range(fx, min(lh + 1, len(hdr1))):
        if hdr1[c]:
            soc_max[hdr1[c]] = num(r1[4][c])

    # ---------- 환산총점계산: 환산식 메타 + 수식 ----------
    cv = rows_of(wv[S_CALC], max_row=71)
    cf = rows_of(wf[S_CALC], max_row=71)
    ncol = max(len(r) for r in cv)

    def g(rows, r, c):  # 1-indexed row, 0-indexed col
        row = rows[r - 1]
        return row[c] if c < len(row) else None

    row_label = {}  # 환산총점계산 B열 라벨 -> 행 (MATCH 용)
    for r in range(44, 72):
        lab = g(cv, r, 1)
        if lab and lab not in row_label:
            row_label[lab] = r
    subj_rows = {r: g(cv, r, 0) for r in range(9, 44)}  # 9..43 과목 라벨

    sheet_ref1 = re.escape("'" + S_REF1 + "'!")

    def ref1_sub(m, table):
        return str(table.get(m.group(1), 0))

    def normalize(f, L):
        if f is None:
            return None
        if not isinstance(f, str):
            return str(num(f))
        s = f[1:] if f.startswith('=') else f
        s = re.sub(r'INDEX\(' + sheet_ref1 + r'\$AM\$1:\$FW\$105,5,MATCH\("([^"]+)",' + sheet_ref1 + r'\$AM\$4:\$FW\$4,0\)\)',
                   lambda m: ref1_sub(m, sci_max), s)
        s = re.sub(r'INDEX\(' + sheet_ref1 + r'\$FX\$1:\$LH\$105,5,MATCH\("([^"]+)",' + sheet_ref1 + r'\$FX\$4:\$LH\$4,0\)\)',
                   lambda m: ref1_sub(m, soc_max), s)
        s = re.sub(r'INDEX\(\$A\$1:\$[A-Z]+\$71,MATCH\("([^"]+)",\$B\$1:\$B\$71,0\),MATCH\("([^"]+)",\$A\$2:\$[A-Z]+\$2,0\)\)',
                   lambda m: f'XREF("{m.group(2)}",{row_label[m.group(1)]})', s)
        s = re.sub(r'HLOOKUP\("([^"]+)",\$2:\$3,2,FALSE\)', lambda m: f'XREF("{m.group(1)}",3)', s)
        s = re.sub(r'IFERROR\(VLOOKUP\("([^"]+)",\$R:\$R,1,FALSE\),""\)="[^"]+"', lambda m: f'INELIG("{m.group(1)}")', s)
        # 수능입력 시트 참조: C=표점/등급, D=백분위, E=등급
        inp_col = {'C': 'B', 'D': 'D', 'E': 'E'}
        s = re.sub(r'수능입력!\$([CDE])\$(\d+)(:\$([CDE])\$(\d+))?',
                   lambda m: inp_col[m.group(1)] + '!' + m.group(2) + (':' + m.group(5) if m.group(5) else ''), s)
        # 자기 열 참조
        s = re.sub(r'(?<![A-Z!])\$?' + L + r'\$?(\d+)(?![\d(])', r'@\1', s)
        # 고정 열 B/C (원점수·만점)
        s = re.sub(r'(?<![A-Z!])\$([BC])\$(\d+)(:\$[BC]\$(\d+))?',
                   lambda m: f'{m.group(1)}!{m.group(2)}' + (f':{m.group(4)}' if m.group(4) else ''), s)
        s = re.sub(r'@(\d+):@(\d+)', r'@\1:\2', s)
        left = re.findall(r"(?<![A-Z!@\"])\$?[A-Z]{1,3}\$?\d+", s)
        if left:
            print('  WARN unresolved refs', L, left, s[:200], file=sys.stderr)
        return s

    formulas = {}
    expr_table, expr_index = [], {}

    def intern(s):
        if s not in expr_index:
            expr_index[s] = len(expr_table)
            expr_table.append(s)
        return expr_index[s]

    meta_rows = {64: 'req', 65: 'sel', 66: 'wsel', 67: 'tamN', 68: 'mathSel', 69: 'tamSel', 70: 'hanSub', 71: 'lang2Sub'}
    for c in range(3, ncol):
        name = g(cv, 2, c)
        if not name:
            continue
        L = get_column_letter(c + 1)
        rows = {}
        for r in range(44, 64):
            s = normalize(g(cf, r, c), L)
            if s is not None and s != '':
                rows[r] = intern(s)
        meta = {k: (num(g(cv, r, c)) if g(cv, r, c) is not None else '') for r, k in meta_rows.items()}
        formulas[name] = {'univ': g(cv, 1, c), 'rows': rows, 'meta': meta}
    print('formulas', len(formulas), 'exprs', len(expr_table))

    # ---------- 참고2: 과목·표점별 환산값 ----------
    r2 = rows_of(wv[S_REF2])
    hdr2 = r2[3]
    fcols = [(c, hdr2[c]) for c in range(10, len(hdr2)) if hdr2[c] in formulas or hdr2[c] in ('★백분위합', '★표점합')]
    wanted = {str(v) for v in subj_rows.values() if v}
    subjects, order = {}, []
    cols = {name: [] for _, name in fcols}
    for r in r2[4:]:
        if not r or r[1] is None or r[1] not in wanted:
            continue
        sname = r[1]
        if sname not in subjects:
            subjects[sname] = {'off': len(order), 'std': [], 'pct': [], 'grade': []}
        sj = subjects[sname]
        sj['std'].append(num(r[2]))
        sj['pct'].append(num(r[4]))
        sj['grade'].append(num(r[6]))
        order.append(sname)
        for c, name in fcols:
            v = r[c] if c < len(r) else None
            cols[name].append(num(v, 7) if isinstance(v, (int, float)) else 0)
    print('conv rows', len(order), 'subjects', list(subjects))

    # ---------- 참고3: 환산총점 → 누백 ----------
    r3 = rows_of(wv[S_REF3])
    hdr3 = r3[3]
    pcts, cum = [], {}
    body = [r for r in r3[4:] if r and isinstance(r[0], (int, float))]
    pcts = [num(r[0], 6) for r in body]
    for c in range(1, len(hdr3)):
        h = hdr3[c]
        if not h:
            continue
        nm, _, side = str(h).rpartition(' ')
        key = 'i' if side == '이과' else 'm' if side == '문과' else None
        if not key:
            continue
        cum.setdefault(nm, {})[key] = [num(r[c]) if c < len(r) and isinstance(r[c], (int, float)) else None for r in body]

    # ---------- 분석값: 결격 조건 ----------
    av = rows_of(wv[S_ANAL])
    af = rows_of(wf[S_ANAL])
    univ_cond, unit_cond = {}, {}
    for i in range(2, len(af)):
        rv, rf = av[i], af[i]
        if len(rv) > 23 and rv[22] and len(rf) > 23 and rf[23]:
            univ_cond[rv[22]] = normalize(rf[23], 'ZZZ')
        if len(rv) > 28 and rv[26] and rv[27] and len(rf) > 28 and rf[28]:
            unit_cond[f'{rv[26]}|{rv[27]}'] = normalize(rf[28], 'ZZZ')

    # ---------- 모집단위 ----------
    ws = wv[S_UNITS]
    units = []
    years = None
    for i, r in enumerate(ws.iter_rows(values_only=True)):
        if i == 4:
            years = [str(int(v)) if isinstance(v, (int, float)) else str(v) for v in r[15:20]]
        if i < 5 or not r or not r[1]:
            continue
        def n(v):
            return num(v, 5) if isinstance(v, (int, float)) else None
        units.append([
            r[1], r[2],                                  # 0 대학, 1 전공
            n(r[9]), n(r[10]), n(r[11]),                 # 2-4 적정/예상/소신 점수
            n(r[12]), n(r[13]), n(r[14]),                # 5-7 적정/예상/소신 누백
            [n(v) for v in r[15:20]],                    # 8 과거 합격권 누백
            [n(v) for v in r[20:25]],                    # 9 과거 70% 누백
            r[25] or '', r[26] or '', n(r[27]),          # 10 대학구분, 11 모집군, 12 정원
            r[28] or '', r[29] or '', r[30] or '',       # 13 시도, 14 시군, 15 학과특성
            r[31] or '', r[32] or '', r[33] or '',       # 16 대학약칭, 17 전공약칭, 18 선발유형
            r[34] or '', r[35] or '', r[36] or '',       # 19 점수환산, 20 수탐선택, 21 수능요소
            r[37] or '', n(r[41]),                       # 22 수능조합, 23 탐구과목수
            [n(v) for v in r[45:48]],                    # 24 국수탐 구성비
            [n(v) for v in r[48:57]],                    # 25 영어 1~9 환산(감점)
        ])
    print('units', len(units), 'years', years)

    # ---------- 검증용: 분석기 파일에 저장된 현재 입력값과 계산 결과 ----------
    iv = rows_of(wv['수능입력'], max_row=43)
    check_inputs = {}
    for r in range(9, 44):
        row = iv[r - 1]
        if isinstance(row[2], (int, float)):
            check_inputs[str(r)] = {'v': num(row[2]), 'pct': num(row[3]), 'grade': num(row[4])}
    expected = {}
    for c in range(3, ncol):
        name = g(cv, 2, c)
        if name:
            expected[name] = {'total': num(g(cv, 3, c), 6),
                              'rows': {str(r): num(g(cv, r, c), 6) for r in (44, 45, 46, 49, 57, 58, 59, 60, 61)
                                       if isinstance(g(cv, r, c), (int, float))},
                              'nb': [num(g(cv, r, c), 6) for r in (5, 6, 7, 8)]}
    dump(os.path.join(a.out, 'check.json'), {'inputs': check_inputs, 'expected': expected})

    # ---------- 내신입력: 내신 반영 환산식의 만점·기본값 ----------
    nv = rows_of(wv['내신입력'], max_row=60)
    # 대학교·만점 칸은 병합 셀이라 위쪽 값을 이어 씁니다. 서울대는 교과평가 감점(-6~0) 방식입니다.
    naesin, cur_max = {}, None
    for row in nv[6:]:
        if len(row) < 6 or not row[1]:
            continue
        if isinstance(row[2], (int, float)):
            cur_max = num(row[2])
        seoul = str(row[1]).startswith('서울')
        naesin[row[1]] = {'max': 0 if seoul else cur_max, 'min': -6 if seoul else 0,
                          'def': num(row[5]) if isinstance(row[5], (int, float)) else 0}

    analyzer = {
        'naesin': naesin,
        'subjRows': {str(k): v for k, v in subj_rows.items()},
        'maxStd': maxstd,
        'pop': {'i': pop.get('수학(이과)'), 'm': pop.get('수학(문과)')},
        'exprs': expr_table,
        'formulas': formulas,
        'univCond': univ_cond,
        'unitCond': unit_cond,
        'years': years,
    }
    dump(os.path.join(a.out, 'analyzer.json'), analyzer)
    dump(os.path.join(a.out, 'conv.json'), {'subjects': subjects, 'cols': cols})
    dump(os.path.join(a.out, 'cumul.json'), {'pcts': pcts, 'tables': cum})
    dump(os.path.join(a.out, 'units.json'), units)

    # ---------- 참고4: 원점수 → 표준점수(이번 수능 가채점 열) — 자료 범위 밖 보조용 ----------
    raw = {}
    for r in wv['참고4)원점수to표준점수'].iter_rows(min_row=4, values_only=True):
        if not r or not r[1] or not isinstance(r[6], (int, float)):
            continue
        area, subj = r[0], str(r[1]).replace(' ', '')
        if area in ('국어', '수학'):
            key = f'{int(r[3])}-{int(r[4])}'
        elif area in ('과학탐구', '사회탐구'):
            key = str(int(r[2]))
        else:
            continue
        raw.setdefault(subj, {})[key] = [num(r[6]), num(r[7]), num(r[8])]
    dump(os.path.join(a.out, 'raw.json'), raw)

    # ---------- 가채점 분석 자료 HTML ----------
    html = open(a.html, encoding='utf-8').read()
    m = re.search(r'const D=(\{.*?\});\s*\n', html)
    D = json.loads(m.group(1))
    dump(os.path.join(a.out, 'suneung.json'), D)
    print('done')


def dump(path, obj):
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))
    print('  wrote', path, os.path.getsize(path) // 1024, 'KB')


if __name__ == '__main__':
    main()
