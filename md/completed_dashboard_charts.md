# Completed Dashboard — 차트 상세

→ 상위 문서: [completed_dashboard.md](completed_dashboard.md)

## 차트 구현 방식
외부 라이브러리 없음. 화면(HTML)은 인라인 SVG, PPTX 내보내기는 PptxGenJS 네이티브 차트(`slide.addChart`) — 두 경로 모두 `computeCompletedDashboardData(list)`가 계산한 같은 데이터를 사용.

---

## 데이터 집계 — `computeCompletedDashboardData(list)`
화면/PPTX가 공유하는 단일 집계 함수. 반환값:
```js
{
  total, pubTotal,                              // 요약 카드
  buData, buLegendData,                         // By BU — 상품 수 기준
  ptData,                                       // By Publication Type — 상품 수 기준
  purData, purLegendData,                       // By Purpose — 상품 수 기준
  buDataByPub, ptDataByPub, purDataByPub,       // 위 3개를 Publication Count 합계 기준으로
  buLegendDataByPub, purLegendDataByPub,        // ByPub 파이 자신의 값 기준 정렬된 범례(PPTX 전용 — 슬라이드가 분리돼 있어 화면처럼 범례 공유 불가)
  pubData,                                      // Publication Distribution (Top 12)
  releaseData,                                  // Monthly Completed Count
  newData,                                      // Monthly NEW Count
  ltData,                                       // Lead Time Distribution
}
```
각 파이/바 데이터 항목은 `{ label, value, pub, color }` 형태 — `value`가 조각/막대 크기를 결정하고, `pub`은 반대 지표(상품 수 ↔ Publication 수)를 범례 보조 숫자로 표시.

---

## Product View — 파이 3개 (상품 수 기준)

### 1. By BU
- **데이터**: `p.bu` (빈 값 → `"(미지정)"`), IBU/RBU/OBU는 In Active 차트와 동일한 고유색
- **집계**: `_distMapWithPub(list, p => p.bu, ...)`
- **범례 순서**: `reorderLegend(buData, ['IBU','RBU','OBU'])` — 조각 크기 순서는 그대로, 범례 텍스트만 재배열

### 2. By Publication Type
- **데이터**: `p.publicationType` — NEW=빨강, Revision=주황, Regular Release=회색
- **집계**: `_distMapWithPub(list, p => p.publicationType, ...)`

### 3. By Purpose
- **데이터**: `p.purpose` — Delivery/Certification 포함 라벨은 항상 빨강(`isRedPurposeLabel`)
- **집계**: `_distMapWithPub(list, p => p.purpose, ...)`
- **범례 순서**: `reorderPurposeLegend(purData, ['S/W Release','Standardization','Master Data Building'])` — 빨간 그룹 맨 앞 고정

## Publication View — 파이 3개 (Publication Count 합계 기준)
Product View와 같은 3개 분류(BU/Publication Type/Purpose)를 **`_distMapByPubCount`**로 다시 집계 — 조각 크기(value)와 보조 숫자(pub)가 Product View와 서로 반대로 뒤바뀜. 범례는 Product View 것을 공유(같은 두 숫자라 중복 표시 안 함).

## 공유 범례
`makePieLegend(buData, buLegendData)` 등 — Product View 데이터로 한 번만 렌더링, Publication View 파이 아래에는 별도 범례 없음.

---

## Row 3 — 막대차트 2개

### 4. Publication Distribution (Top 12)
- **데이터**: `p.publication` 상위 12개, 빈도순, 막대마다 다른 색(`CHART_COLORS`)
- **함수**: `makeBarChart(pubData, { width: 900, color: '#3b82f6', labelMaxChars: 16 })`

### 5. Lead Time Distribution
- **데이터**: `p.startDate` → `p.releaseDate`(없으면 오늘) 기준 주 수, 단색(보라 `#8b5cf6`)
- **버킷**: `< 4w`, `4–8w`, `8–16w`, `16–24w`, `> 24w`
- **함수**: `makeBarChart(ltData, { width: 260, color: '#8b5cf6' })`

## Row 4 — 월별 트렌드 2개

### 6. Monthly Completed Count
- **데이터**: `p.releaseDate`(YYYY-MM-DD) → YYYY-MM 집계, 단색(초록 `#10b981`)
- **함수**: `makeBarChart(releaseData, { width: 360, color: '#10b981' })`

### 7. Monthly NEW Count
- **데이터**: `publicationType === 'NEW'`이고 `releaseDate` 있는 것만 YYYY-MM 집계, 단색(빨강 `#ef4444`)
- **함수**: `makeBarChart(newData, { width: 360, color: '#ef4444' })`

---

## 공통 헬퍼 함수

```js
_distMap(list, fn, fallbackLabel)                    // 문자열 필드 빈도 집계 → [['label', count], ...]
_distMapWithPub(list, fn, fallbackLabel, colorFn)    // 위 + Publication Count 합계(pub) 동봉, 상품 수 기준 정렬
_distMapByPubCount(list, fn, fallbackLabel, colorFn) // 반대로 Publication Count 합계를 기준(value)으로, 상품 수를 보조(pub)로

makePieSvg(data, size=180)        // 파이 SVG만 (범례 없음)
makePieLegend(data, legendData)   // 범례만 (data의 value/total 기준 %, value/pub 쌍 표시)
makePieChart(data, size, legendData)  // 파이+범례 조합 헬퍼 (현재 화면에서는 미사용, 필요 시 재사용용)

makeBarChart(data, { width, height, color, labelMaxChars })  // 수직 바차트 SVG
```

## PPTX 네이티브 차트 헬퍼 (2026-07-22 추가)
```js
addPieSlideRow(pres, title, groups)   // groups: [{label, data, legendData?}] 최대 3개 — 슬라이드 1장에 파이 나란히
addBarSlideRow(pres, title, charts)   // charts: [{label, data}] 최대 2개 — 슬라이드 1장에 바 나란히
addCompletedDashboardPptSlides(pres, list)  // 위 두 헬퍼로 4개 슬라이드 생성 (Product View/Publication View/Publication·Lead Time/Monthly Trends)
```
PptxGenJS `slide.addChart(pres.ChartType.pie | bar, ...)`로 실제 편집 가능한 차트 객체를 만듦 (이미지 아님) — 값(labels/values)이 차트에 그대로 들어있어 PowerPoint에서 "데이터 편집"으로 수정 가능. `chartColors`는 데이터 배열의 `color`를 `#` 없이 순서대로 매핑.

**범례는 PowerPoint 기본 차트 범례(`showLegend`)를 쓰지 않고 `addText`로 직접 그림** — 기본 범례는 카테고리 라벨만 표시되고 화면의 "라벨 + %  + 값 /보조값" 조합을 담을 수 없기 때문. `addPieSlideRow`가 각 파이 아래에 `g.legendData`(없으면 `g.data`) 순서대로 한 줄씩 컬러 불릿(`●`)+라벨+%+값/보조값을 그려서 화면 범례와 동일한 정보를 유지함. Publication View 파이는 화면과 달리 슬라이드가 분리돼 있어 범례를 공유할 수 없으므로, 자기 자신의 값 기준으로 정렬된 `buLegendDataByPub`/`purLegendDataByPub`을 사용 — 파이 조각 비율과 범례 숫자가 항상 일치.

## 차트 공통 CSS
```css
.cp-dash-outer-card   /* Product/Publication View + 공유 범례를 감싸는 큰 테두리 카드 */
.cp-dash-chart-wrap   /* Row 3/4 바차트 카드 (개별 테두리) */
.cp-dash-subchart     /* 파이/열제목 칸 — 고정폭(280px), 파이 열과 세로 정렬 */
.cp-dash-legend-group /* 공유 범례 칸 — subchart와 같은 고정폭이되 내용은 가운데 정렬 */
.cp-dash-charts       /* flex 행 */
.cp-dash-col-title    /* By BU 등 열 제목 — 가운데 정렬, 굵게 */
.cp-dash-section-title /* Product View/Publication View 소제목 — 옅은 색 */
.cp-dash-legend       /* 범례 컨테이너 */
.cp-dash-legend-dot   /* 범례 색상 점 */
```

---

## 향후 추가 후보
- Progress % 히스토그램
- 연도별 누적 트렌드 라인차트
