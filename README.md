# 2027 정시 분석기 (로컬 전용)

가채점 점수로 표준점수·등급, 대학/학과별 환산점수, 합격 가능성을 계산하는 React 앱입니다.

- **표준점수·백분위·등급**: `2027 수능 가채점 분석 자료.html`의 표 (범위 밖 원점수는 분석기 표로 보조)
- **대학 환산식 565개 · 모집단위 6,510개 · 2027 지원선 · 과거 5개년 입결(누백)**: 고속성장분석기(2026.11.29 가채점판)

> 두 자료 모두 배포 금지 조건이 있습니다. 이 앱과 `src/data/*.json`은 개인 PC에서만 쓰고 외부에 올리거나 공유하지 마세요.

## 실행

```powershell
npm install
npm run dev
```

브라우저에서 http://127.0.0.1:5173 을 엽니다.

## 페이지

| 페이지 | 내용 |
| --- | --- |
| 성적 입력 | 원점수/표준점수 입력, 국·수·영·한국사·탐구 2과목, 표점 합·백분위 합·변표 합 |
| 대학별 환산 | 대학 선택 → 환산식별 내 점수(같은 대학이라도 계열·학과별로 다름) + 학과별 판정 |
| 합격 예측 | 전체 모집단위 필터(군·지역·계열·대학 종류)·정렬, 적정/예상/소신 판정과 추정 합격 확률 |
| 등급컷 / 표점 조회 | 가채점 자료의 등급컷, 국·수 환산표, 표점→백분위, 탐구 환산·변표 |

합격 확률은 분석기 정의(적정점수=80%, 예상=50%, 소신=20%)를 지나는 곡선으로 추정한 값입니다.

## 분석기 업데이트 시 데이터 다시 만들기

Excel이 설치된 Windows에서:

```powershell
powershell -File scripts/convert-xlsb.ps1 -Src "<분석기 .xlsb 경로>" -Dst "$env:TEMP\analyzer.xlsx"
```

```powershell
python scripts/extract.py --xlsx "$env:TEMP\analyzer.xlsx" --html "<가채점 자료 .html 경로>" --out src/data
```

```powershell
npm test
```

`convert-xlsb.ps1`은 원본을 읽기 전용으로 열고 매크로를 끈 채 수식이 보존된 사본만 만듭니다.
`npm test`는 분석기 파일에 저장된 계산 결과와 엔진 결과(565개 환산식 점수·누백)를 대조합니다.
`tests/fixtures/humanities.json`은 문과형 입력(화작·확통·사탐)으로 엑셀에서 재계산한 결과이며, 분석기 버전이 바뀌면 이 테스트는 다시 만들어야 합니다.

## 구조

- `src/engine/formula.ts` — 분석기 엑셀 수식(IF, LARGE, COUNTIFS …)을 해석하는 작은 평가기
- `src/engine/analyzer.ts` — 환산점수·누백·결격 조건·비교내신·판정
- `src/lib/suneung.ts` — 원점수 → 표준점수 변환, 입력 상태
- `scripts/extract.py` — xlsx/HTML → `src/data/*.json`
