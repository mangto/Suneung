"""
탐구 원점수→표준점수 표를 성적표 확인값(scripts/tam-anchors.json)으로 고칩니다(official.json 탐구 부분만 수정).

  python scripts/rebase/tam_fix.py

공식 분포의 표점 집합과 정확히 맞는 round(a+b·원점수) 후보 중 확인값을 모두 지키는 후보만 남기고,
그 안에서 기존과 같은 방식(가채점 자료와 가장 가까운 후보들의 평균)으로 a, b를 정함.
확인값이 없는 과목은 그대로 둠.
"""
import json, os
ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
P = lambda *a: os.path.join(ROOT, *a)
src = json.load(open(P('data/rebase-src.json'), encoding='utf-8'))
off = json.load(open(P('src/data/official.json'), encoding='utf-8'))
html = json.load(open(P('src/data/suneung.json'), encoding='utf-8'))
anc = json.load(open(P('scripts/tam-anchors.json'), encoding='utf-8'))['anchors']
norm = lambda s: s.replace(' ', '').replace('II', 'Ⅱ').replace('I', 'Ⅰ')
feas = [r for r in range(0, 51) if r not in (1, 49)]
for subj, A in anc.items():
    d = {int(k): v for k, v in src['off'][subj].items()}
    S = {s for s, c in d.items() if c > 0}; top, lo = max(S), min(S)
    hp = [(int(r), v[0]) for hk, rows in html['tam'].items() if norm(hk) == subj for r, v in rows.items()]
    cands = []
    for bi in range(400, 1400):
        b = bi / 1000
        for ai in range(0, 101):
            a = top - 50 * b - 0.5 + ai / 100
            if round(a + 50 * b) != top:
                continue
            G = {g for g in (round(a + b * r) for r in feas) if g >= lo}
            if G ^ S or any(round(a + b * int(r)) != s for r, s in A.items()):
                continue
            cands.append((-sum(abs(round(a + b * r) - s) for r, s in hp), a, b))
    if not cands:
        print(subj, '확인값을 지키는 후보 없음 — 그대로 둠'); continue
    best = max(c[0] for c in cands)
    tied = [c for c in cands if c[0] >= best - 1e-9]
    a = sum(c[1] for c in tied) / len(tied); b = sum(c[2] for c in tied) / len(tied)
    old = off['tam'][subj]['raw']
    new = {str(r): round(a + b * r) for r in feas}
    chk = all(new[r] == s for r, s in A.items())
    diff = [(r, old[r], new[r]) for r in new if old.get(r) != new[r]]
    off['tam'][subj]['raw'] = new
    off['tam'][subj]['fit'] = [round(a, 4), round(b, 4), 0]
    print(f'{subj}: 후보 {len(cands)}개 → a={a:.3f} b={b:.4f}, 확인값 {"모두 일치" if chk else "불일치!"}, 바뀐 원점수 {len(diff)}개 {diff[:8]}')
json.dump(off, open(P('src/data/official.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
