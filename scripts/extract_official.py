"""
2027 수능 실채점 공식 자료(평가원 xlsx) → src/data/official.json

  python scripts/extract_official.py --dir <xlsx 폴더> --xlsx <분석기 xlsx 사본> --out src/data

- 표준점수→백분위·등급: 도수분포로 직접 계산(백분위 = (아래 인원 + 동점 인원/2)/전체 ×100, 반올림), 등급은 공식 등급컷
- 탐구 원점수→표준점수: 과목별로 표점 = round(a + b·원점수). 실제로 나타난 표준점수 집합(빈 점수 포함)과
  가장 잘 맞는 (a, b)를 찾아 추정(배점상 원점수 1·49점은 불가능)
- 국어·수학 원점수(공통/선택)→표준점수: 공식 자료에 선택과목별 환산이 없으므로, 분석기 가채점 모델이 그 조합에
  매긴 누적 위치(상위 %)를 공식 분포에서 같은 위치의 표준점수로 옮김(분위 대응)
- link: 공식 표준점수 → 같은 누적 위치의 분석기 표준점수(대학 지원선이 분석기 분포 기준이므로)
"""
import argparse, glob, json, os, re
import openpyxl


def norm(name):
    s = str(name).strip()
    s = re.sub(r'\s*II$', 'Ⅱ', s)
    s = re.sub(r'\s*I$', 'Ⅰ', s)
    return s.replace(' ', '')


def find(d, key):
    fs = [f for f in glob.glob(os.path.join(d, '*.xlsx')) if key in os.path.basename(f)]
    if not fs:
        raise SystemExit(f'{key} xlsx 없음')
    return fs[0]


def blocks(rows, width, start_col=0):
    """헤더 행(과목명) 아래 [표점, 남, 여, 계, 누적] 블록들을 과목별 {표점: 인원}으로"""
    out = {}
    i = 0
    while i < len(rows):
        r = rows[i]
        names = [(c, r[c]) for c in range(start_col, len(r), width) if c < len(r) and isinstance(r[c], str) and r[c] not in ('표준점수', '계', '등급') and not r[c].startswith(('1.', '2.', '3.', '영역'))]
        nxt = rows[i + 1] if i + 1 < len(rows) else ()
        if names and nxt and any(v == '표준점수' for v in nxt):
            for c, n in names:
                dist = {}
                for rr in rows[i + 2:]:
                    if c >= len(rr) or not isinstance(rr[c], (int, float)):
                        break
                    if isinstance(rr[c + 3], (int, float)):
                        dist[int(rr[c])] = int(rr[c + 3])
                out.setdefault(norm(n), {}).update(dist)
        i += 1
    return out


def cut_blocks(rows):
    """[등급, (구분점수, 인원, 비율)×과목] 표 → 과목별 1~8등급 구분 점수"""
    out = {}
    for i, r in enumerate(rows):
        if r and r[0] == '등급' and i + 1 < len(rows) and rows[i + 1] and '등급' in rows[i + 1][:2]:
            names = [(c, v) for c, v in enumerate(r) if c > 0 and isinstance(v, str)]
            body = [rr for rr in rows[i + 3:i + 12] if rr and isinstance(rr[0], int)]
            for c, n in names:
                out[norm(n)] = [int(rr[c]) for rr in body if rr[0] <= 8]
    return out


def table(dist, cuts):
    n = sum(dist.values())
    below = 0
    t = {}
    for s in sorted(dist):
        c = dist[s]
        pct = round((below + c / 2) / n * 100)
        grade = next((g + 1 for g, cut in enumerate(cuts) if s >= cut), 9)
        t[s] = [pct, grade]
        below += c
    return t, n


def top_cum(dist):
    """표점 s → [s보다 높은 비율, s 이상 비율](%)"""
    n = sum(dist.values())
    acc = 0
    out = {}
    for s in sorted(dist, reverse=True):
        out[s] = [acc / n * 100, (acc + dist[s]) / n * 100]
        acc += dist[s]
    return out


def place(m, cum):
    """누적 위치 m(%) → 그 위치를 포함하는 표점"""
    for s in sorted(cum, reverse=True):
        lo, hi = cum[s]
        if m <= hi:
            return s
    return min(cum)


def fit_linear(dist, html_pairs):
    """실제 나타난 표점 집합과 가장 잘 맞는 표점 = round(a + b·raw)"""
    feasible = [r for r in range(0, 51) if r not in (1, 49)]
    S = {s for s, c in dist.items() if c > 0}
    top = max(S)
    lo = min(S)
    best = []
    for bi in range(400, 1400):
        b = bi / 1000
        for ai in range(0, 101):
            a = top - 50 * b - 0.5 + ai / 100
            if round(a + 50 * b) != top:
                continue
            G = {round(a + b * r) for r in feasible}
            G = {g for g in G if g >= lo}
            score = -len(G ^ S)
            if html_pairs:  # 가채점 표와의 차이(동점 깨기용)
                score -= 0.001 * sum(abs(round(a + b * r) - s) for r, s in html_pairs)
            best.append((score, a, b))
    best.sort(reverse=True)
    top_score = best[0][0]
    cands = [x for x in best if x[0] >= top_score - 1e-9]
    a = sum(x[1] for x in cands) / len(cands)
    b = sum(x[2] for x in cands) / len(cands)
    return a, b, int(round(-top_score))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dir', required=True)
    ap.add_argument('--xlsx', required=True, help='분석기 xlsx 사본(누적% 표)')
    ap.add_argument('--out', required=True)
    a = ap.parse_args()

    dist_wb = openpyxl.load_workbook(find(a.dir, '도수분포'), data_only=True, read_only=True)
    km_dist = blocks(list(dist_wb['국수'].iter_rows(values_only=True)), 5)
    tam_dist = blocks(list(dist_wb['사과탐'].iter_rows(values_only=True)), 5)
    cut_wb = openpyxl.load_workbook(find(a.dir, '등급구분표준점수'), data_only=True, read_only=True)
    cuts = cut_blocks(list(cut_wb['등급구분점수'].iter_rows(values_only=True)))
    abs_wb = openpyxl.load_workbook(find(a.dir, '절대평가'), data_only=True, read_only=True)
    abs_cuts = cut_blocks(list(abs_wb['등급구분점수'].iter_rows(values_only=True)))

    # 분석기(가채점) 누적% 표와 원점수→표점 표
    wb = openpyxl.load_workbook(a.xlsx, data_only=True, read_only=True)
    ana_cum = {}
    for r in wb['참고1)응시인원및변환표준점수'].iter_rows(min_row=5, max_col=10, values_only=True):
        if r[1] and isinstance(r[2], (int, float)) and isinstance(r[8], (int, float)):
            ana_cum.setdefault(norm(r[1]), {})[int(r[2])] = float(r[8])
    raw = json.load(open(os.path.join(a.out, 'raw.json'), encoding='utf-8'))
    html = json.load(open(os.path.join(a.out, 'suneung.json'), encoding='utf-8'))

    def ana_interval(subj, s):
        """분석기 표점 s의 누적 구간 [위 비율, s 이상 비율]"""
        c = ana_cum[subj]
        above = max((c[x] for x in c if x > s), default=0.0)
        return above, c.get(s, above)

    out = {'kor': {}, 'math': {}, 'tam': {}, 'eng': abs_cuts.get('영어'), 'hist': abs_cuts.get('한국사')}
    for key, area, ana in (('kor', '국어', '국어'), ('math', '수학', '수학')):
        d = km_dist[area]
        t, n = table(d, cuts[area])
        cum = top_cum(d)
        # 원점수 조합 → 공식 표점(분석기 누적 위치의 중앙을 공식 분포에 대응)
        km = {}
        for sel_name, combos in raw.items():
            if not sel_name.startswith(area):
                continue
            m = {}
            for ce, (s, _, _) in combos.items():
                lo, hi = ana_interval(ana, int(s))
                m[ce] = place((lo + hi) / 2, cum)
            km[sel_name] = m
        link = {}
        for s in d:
            lo, hi = cum[s]
            mid = (lo + hi) / 2
            ac = ana_cum[ana]
            link[s] = place(mid, {x: list(ana_interval(ana, x)) for x in ac})
        out[key] = {'n': n, 'cuts': cuts[area], 'tbl': t, 'raw': km, 'link': link}
        tops = {k: v.get('76-24' if area == '국어' else '74-26') for k, v in km.items()}
        print(area, 'N', n, '만점 추정', tops, '1컷', cuts[area][0])

    for subj, d in tam_dist.items():
        if subj not in cuts:
            continue
        t, n = table(d, cuts[subj])
        hp = []
        for hk, rows in html['tam'].items():
            if norm(hk) == subj:
                hp = [(int(r), v[0]) for r, v in rows.items()]
        A, B, miss = fit_linear(d, hp)
        rawmap = {r: round(A + B * r) for r in range(0, 51) if r not in (1, 49)}
        cum = top_cum(d)
        link = {}
        if subj in ana_cum:
            ac = ana_cum[subj]
            for s in d:
                lo, hi = cum[s]
                link[s] = place((lo + hi) / 2, {x: list(ana_interval(subj, x)) for x in ac})
        out['tam'][subj] = {'n': n, 'cuts': cuts[subj], 'tbl': t, 'raw': rawmap, 'fit': [round(A, 4), round(B, 4), miss], 'link': link}
        print(f'{subj}: 표점≈{A:.2f}+{B:.3f}·원점수, 불일치 {miss}, 50점 {rawmap[50]}, 45점 {rawmap[45]}')

    with open(os.path.join(a.out, 'official.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('wrote official.json', os.path.getsize(os.path.join(a.out, 'official.json')) // 1024, 'KB')


if __name__ == '__main__':
    main()
