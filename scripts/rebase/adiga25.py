"""
대학어디가 '대학정보 > 평가기준 및 입시결과'(2026학년도 화면)의 '2025학년도 전형 결과' 표 → 정시 환산점수 50%·70% cut

  python scripts/rebase/adiga25.py [data/adiga-2025-raw.jsonl] [data/adiga-2025.json]

입력: 한 줄에 {name, code, tables: [[행('¦'로 칸 구분, rowspan/colspan 펼침)]]} (브라우저에서 수집)
출력: [{univ, gun, jh(전형), unit, n(최종 모집인원), c50, c70, total(총점)}]
대교협 표준 양식: 위 행에 '대학별 환산점수', 아래 행에 '최종등록자 50% cut / 70% cut / 총점(수능)'.
"""
import json, re, sys

src = sys.argv[1] if len(sys.argv) > 1 else 'data/adiga-2025-raw.jsonl'
dst = sys.argv[2] if len(sys.argv) > 2 else 'data/adiga-2025.json'
num = lambda s: float(s.replace(',', '')) if re.fullmatch(r'-?\d+(?:,\d{3})*(?:\.\d+)?', s.strip()) else None

out, seen = [], set()
for line in open(src, encoding='utf-8'):
    d = json.loads(line)
    if 'name' not in d:
        continue
    univ = re.sub(r'\[.*?\]', '', d['name'])
    for t in d['tables']:
        rows = [r.split('¦') for r in t]
        # 환산점수 50/70% cut 칸 찾기: 아래 머리행에서 '50% cut','70% cut', 그 위 행 같은 칸에 '환산'
        hi = None
        for i, r in enumerate(rows[:6]):
            c50 = [j for j, c in enumerate(r) if re.search(r'50\s*%\s*cut', c, re.I)]
            c70 = [j for j, c in enumerate(r) if re.search(r'70\s*%\s*cut', c, re.I)]
            if not c50 or not c70:
                continue
            up = rows[i - 1] if i else r
            pick = [(a, b) for a, b in zip(c50, c70) if b > a and ('환산' in up[a] or '환산' in r[a] or '수능' in up[a])]
            if pick:
                hi = (i, *pick[0])
                break
        if not hi:
            # 70% cut만 공개(예: 고려대): 위 행이 '대학별 환산'인 첫 '70% cut' 칸
            for i, r in enumerate(rows[1:6], 1):
                up = rows[i - 1]
                c70 = [j for j, c in enumerate(r) if re.fullmatch(r'(최종\s*등록자\s*)?70\s*%\s*cut', c.strip(), re.I) and '환산' in up[j]]
                if c70:
                    hi = (i, None, c70[0])
                    break
        if not hi:
            continue
        i, j50, j70 = hi
        # 전형 이름: 첫 행에서 머리말이 아닌 값 중 가장 많은 것(예: '정시 지역균형전형', '일반학생전형')
        cand = [c for c in rows[0] if c and not re.search(r'구분|모집단위|모집군|^군$|cut|경쟁률|인원|순위|환산|백분위|총점|등록자|성적', c)] if i > 0 else []
        title = max(set(cand), key=cand.count) if cand else ''
        if not re.search(r'정시|수능', title + ' '.join(rows[i - 1]) if i else title):
            # 정시 표인지 다시 확인: 제목 행이나 표 안에 '정시'/'수능' 없으면 수시 교과 등
            if not any('정시' in c or '수능' in c for c in rows[0] + rows[1]):
                continue
        hdr = rows[i]
        jt = next((j for j, c in enumerate(hdr) if '총점' in c and j > j70), None)
        jl = j50 if j50 is not None else j70
        jn = max((j for j, c in enumerate(hdr) if re.search(r'최종(?!\s*등록)|모집인원', c) and j < jl), default=None)
        ju = next((j for j, c in enumerate(rows[i - 1] if i else hdr) if '모집단위' in c), 1)
        jg = 0
        for r in rows[i + 1:]:
            if len(r) <= j70:
                continue
            a, b = (num(r[j50]) if j50 is not None else None), num(r[j70])
            if b is None or b <= 0 or (j50 is not None and (a is None or a <= 0)):
                continue
            unit = r[ju].strip()
            if not unit or unit in ('-', '계', '합계'):
                continue
            g = r[jg].strip() if jg != ju else ''
            rec = dict(univ=univ, gun=g, jh=title or g, unit=unit,
                       n=num(r[jn]) if jn is not None and jn < len(r) else None, c50=a, c70=b,
                       total=num(r[jt]) if jt is not None and jt < len(r) else None)
            k = (univ, title, unit, a, b)
            if k in seen:
                continue
            seen.add(k)
            out.append(rec)

json.dump(out, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
sys.stdout.reconfigure(encoding='utf-8')
by = {}
for r in out:
    by[r['univ']] = by.get(r['univ'], 0) + 1
print(f'{len(out)}개 모집단위, {len(by)}개 대학 → {dst}')
for u in ['서울대학교', '연세대학교', '고려대학교', '성균관대학교', '한양대학교', '가톨릭대학교', '경희대학교', '울산대학교']:
    rs = [r for r in out if r['univ'] == u]
    print(u, len(rs), [(r['jh'][:10], r['unit'], r['c50'], r['c70'], r['total']) for r in rs[:4]])
