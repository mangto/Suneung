"""data/km-fit.json + data/km-selftest.json → docs/km-fit-report.html (로컬 리포트, 외부 리소스 없음)"""
import html, json, os

ROOT = os.path.join(os.path.dirname(__file__), '..')
AREA = {'kor': '국어', 'math': '수학'}
SOURCES = [
    ('파이낸셜뉴스 2026-12-10', 'https://www.fnnews.com/news/202612101426539230', '국어·수학 표준점수 최고점 모두 139점, 최고점자 국어 208명·수학 605명, 1등급컷 국어 130·수학 127'),
    ('이투데이 2026-12-10', 'https://www.etoday.co.kr/news/view/2659398', '최고점·최고점자 수·1등급컷 동일 보도'),
    ('공감신문 2026-11-19', 'https://www.gokorea.kr/news/articleView.html?idxno=886318', '2026학년도 참고: 수학 만점 미적분 139·확률과 통계 137 (2027 수치 아님)'),
]


def bars(diag, top_from):
    rows = [d for d in diag if d[0] >= top_from]
    if not rows:
        return ''
    mx = max(max(o, p) for _, o, p in rows) or 1
    W, bh, gap = 640, 12, 6
    H = len(rows) * (bh * 2 + gap) + 20
    out = [f'<svg viewBox="0 0 {W} {H}" width="100%" role="img" aria-label="관측 대 예측 분포">']
    y = 10
    for s, o, p in sorted(rows, reverse=True):
        ow, pw = o / mx * (W - 120), p / mx * (W - 120)
        out.append(f'<text x="0" y="{y + bh}" font-size="11">{s}</text>')
        out.append(f'<rect x="40" y="{y}" width="{ow:.1f}" height="{bh}" fill="#2f5bd3"><title>{s}점 관측 {o:,}명</title></rect>')
        out.append(f'<rect x="40" y="{y + bh}" width="{pw:.1f}" height="{bh}" fill="#e0782f"><title>{s}점 예측 {p:,.0f}명</title></rect>')
        out.append(f'<text x="{44 + max(ow, pw):.1f}" y="{y + bh + 4}" font-size="10" fill="#5b6577">{o:,} / {p:,.0f}</text>')
        y += bh * 2 + gap
    out.append('</svg>')
    return ''.join(out)


def matrix(tab, cmax_list, emax_list):
    head = ''.join(f'<th>{e}</th>' for e in emax_list)
    body = []
    for c in cmax_list:
        cells = []
        for e in emax_list:
            v = tab.get(f'{c}-{e}')
            if not v:
                cells.append('<td></td>')
                continue
            b, lo, hi = v
            rng = f'<small>{lo}~{hi}</small>' if lo != hi else ''
            cells.append(f'<td class="{"u" if lo != hi else ""}">{b}{rng}</td>')
        body.append(f'<tr><th>{c}</th>{"".join(cells)}</tr>')
    return f'<table><thead><tr><th>공통＼선택</th>{head}</tr></thead><tbody>{"".join(body)}</tbody></table>'


def main():
    fit = json.load(open(os.path.join(ROOT, 'data/km-fit.json'), encoding='utf-8'))
    st_p = os.path.join(ROOT, 'data/km-selftest.json')
    st = json.load(open(st_p, encoding='utf-8')) if os.path.exists(st_p) else {'v1': [], 'v2': []}
    parts = []
    parts.append('<h2>검증 V1 — 가상 시험 복원</h2><p>적합 모델과 다른 생성기(문항별 난이도·변별도, 3성분 능력 분포)로 만든 가상 시험을 같은 인원으로 표본추출한 뒤 추정했습니다.</p><table><tr><th>영역</th><th>회차</th><th>최적 환산표 정확 일치</th><th>정답 환산식 ΔNLL</th></tr>')
    for r in st['v1']:
        parts.append(f'<tr><td>{AREA.get(r["area"], r["area"])}</td><td>{r["run"]}</td><td>{r.get("exact_frac", 0) * 100:.1f}%</td><td>{r.get("dNLL_truth", float("nan")):.1f}</td></tr>')
    parts.append('</table><h2>검증 V2 — 탐구(정답을 아는 과목)</h2><table><tr><th>과목</th><th>원점수 20~50 불일치</th></tr>')
    for r in st['v2']:
        parts.append(f'<tr><td>{r["subj"]}</td><td>{len(r.get("mismatch_ge20", []))}개 {r.get("mismatch_ge20", [])[:8]}</td></tr>')
    parts.append('</table>')
    for area, r in fit.items():
        a = AREA[area]
        parts.append(f'<h2>{a} — 실제 공식 분포 적합 (V3)</h2>')
        parts.append(f'<p>환산식 표점 = round(k·공통 + p<sub>s</sub>·선택 + q<sub>s</sub>), 최적 k = {r["conv"][0]:.4f}. 임계값 T = {r["T"]:.0f} 안의 환산표 {len(r["samples"])}개로 범위를 냈습니다.</p>')
        parts.append('<table><tr><th>선택과목</th><th>p</th><th>q</th><th>모형상 만점 표점</th><th>응시자</th></tr>')
        for gi, g in enumerate(r['groups']):
            parts.append(f'<tr><td>{g}</td><td>{r["conv"][1 + 2 * gi]:.4f}</td><td>{r["conv"][2 + 2 * gi]:.3f}</td><td>{r["by_group"][g]["max"]}</td><td>{r["sizes"][gi]:,}</td></tr>')
        parts.append('</table><h3>상위 구간 관측(파랑) vs 예측(주황)</h3>')
        parts.append(bars(r['diag'], 110))
        for sel, tab in r['tables'].items():
            cs = sorted({int(k.split('-')[0]) for k in tab}, reverse=True)[:16]
            es = sorted({int(k.split('-')[1]) for k in tab}, reverse=True)
            parts.append(f'<h3>{html.escape(sel)} 환산표(상위, 음영 = 범위가 있는 칸)</h3>{matrix(tab, cs, es)}')
    parts.append('<h2>외부 자료 대조 (V4)</h2><ul>')
    for name, url, note in SOURCES:
        parts.append(f'<li><a href="{url}">{html.escape(name)}</a> — {html.escape(note)}</li>')
    parts.append('</ul><p>선택과목별 만점 표점·환산표를 공개한 출처는 찾지 못했습니다(2026-12-10 기준). 최고점·최고점자 수·1등급컷은 공식 도수분포와 일치합니다.</p>')
    parts.append('<h2>한계</h2><p>공식 자료에는 선택과목별 분포가 없어, 그룹 실력과 환산 오프셋이 일부 상쇄될 수 있습니다. 이 불확실성은 범위로 표시했습니다. 성적표 표준점수를 넣으면 그 조합은 정확하고, 범위도 좁혀집니다.</p>')
    doc = f'''<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>국수 역추정 리포트</title>
<style>body{{font-family:Pretendard,'Malgun Gothic',system-ui,sans-serif;max-width:1000px;margin:0 auto;padding:24px 16px;color:#0f172a;background:#f8fafc;line-height:1.55}}
table{{border-collapse:collapse;margin:8px 0 16px;font-size:12px;background:#fff}}td,th{{border:1px solid #e2e8f0;padding:3px 6px;text-align:center}}
td.u{{background:#fff4e5}}small{{display:block;color:#a15c00;font-size:10px}}h2{{margin-top:32px}}</style></head><body>
<h1>국어·수학 선택과목별 실채점 표준점수 역추정 리포트</h1>{"".join(parts)}</body></html>'''
    os.makedirs(os.path.join(ROOT, 'docs'), exist_ok=True)
    open(os.path.join(ROOT, 'docs/km-fit-report.html'), 'w', encoding='utf-8').write(doc)
    print('wrote docs/km-fit-report.html')


if __name__ == '__main__':
    main()
