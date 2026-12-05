# Completed Dashboard

> 2026-07-22 업데이트: 예전엔 별도 Dashboard 페이지(dbPage4)였으나, 지금은 **Delivery Acceleration 페이지(dbPage1) 하단에 병합**되어 별도 페이지 전환 없이 스크롤로 이어서 보임.

보고 대상(월례회/이사회/연말, `boardTypes`에 `M`/`Q`/`Y` 중 하나라도 포함된 프로젝트)의 현황·경향 분석 대시보드.

## 위치
- 화면: Dashboard 페이지 → **Delivery Acceleration** (`#dbPage1` 안, `#db-completed-dashboard` div)
- Dashboard 페이지 수는 4개(Delivery Acceleration / In Active / 준비 중 / Resource Dashboard)로, Completed Dashboard는 이 중 어디에도 별도 페이지로 존재하지 않음 — 항상 Delivery Acceleration의 일부.

## 데이터 소스 및 필터
`projects` 배열 중:
- `boardTypes`에 `'M'`, `'Q'`, `'Y'` 중 하나라도 포함
- `matchesCdbPage(p)` — Completed Dashboard 자체의 IBU/RBU/OBU/Total 서브 탭 (`currentCdbPage`, 화면 상단 `#cdbNavDots`)
- `matchesDbDateRange(p)` — Dashboard 전체 공통 Release Date 범위 필터

## 구성 요소 (위→아래 순서)

1. **요약 카드**: Product Total(파란색), Publication Total(회색) — `list.length`, `publicationCount` 합계
2. **열 제목 행**: By BU / By Publication Type / By Purpose (한 번만, 큰 카드 맨 위)
3. **Product View** (소제목) — 파이 3개: 상품(프로젝트) 개수 기준 분포
4. **Publication View** (소제목) — 파이 3개: 같은 3개 분류를 Publication Count 합계 기준으로 다시 분포
5. **공유 범례** — Product/Publication View 두 파이가 같은 두 숫자(상품 수/Publication 수)를 담고 있어 범례는 한 번만 표시
6. **Publication Distribution (Top 12)** + **Lead Time Distribution** 바차트
7. **Monthly Completed Count** + **Monthly NEW Count** 바차트

상세 차트 구현은 → [completed_dashboard_charts.md](completed_dashboard_charts.md)

## 렌더링 함수
```js
computeCompletedDashboardData(list)  // 집계만 — HTML/PPTX가 공유
renderCompletedDashboard(list)       // 화면 HTML (computeCompletedDashboardData 사용)
renderCompletedDbPage()              // #db-completed-dashboard에 렌더 + list 필터링 담당
```
`showDashboardPage()`가 `curId === 'dbPage1'`일 때 `renderDeliveryChart()`와 함께 `renderCompletedDbPage()`도 호출.

## PPTX 내보내기 (2026-07-22 추가)
Dashboard 페이지에서 **Delivery Acceleration**을 보는 중에 PPTX 내보내기를 누르면, 기존 "Number of Publications Completed" 차트 슬라이드에 이어서 Completed Dashboard 전체가 **스크린샷이 아닌 네이티브(수정 가능한) PPTX 차트**로 추가 슬라이드에 내보내집니다.
```js
addCompletedDashboardPptSlides(pres, list)  // computeCompletedDashboardData 재사용, addChart(pie/bar)로 4개 슬라이드 생성
```
생성되는 슬라이드: Product View(파이 3개) / Publication View(파이 3개) / Publication·Lead Time(바 2개) / Monthly Trends(바 2개). `buildPptDeckForExport()`에서 `dbPage1`일 때 자동 호출됨.

## 향후 추가 예정
- 연도별 트렌드 (누적 추이)
- Progress % 분포 히스토그램
