# TW Timeline (Gantt 뷰)

`../index.html`(TW Project Manager)과 **같은 Firestore 문서 `tw-pm/data`** 를 읽어서
프로젝트를 Gantt 차트로 보여주는 화면입니다. 별도 데이터베이스나 복사본을 만들지 않으므로
메인 앱에서 날짜를 바꾸면 이 화면도 실시간(`onSnapshot`)으로 따라옵니다.

```
gantt/
├─ index.html   화면 구조 (헤더 · 툴바 · 타임라인 · 범례)
├─ gantt.css    스타일 (메인 앱과 같은 Carbon 톤)
├─ gantt.js     데이터 로드 · 타임라인 계산 · 렌더 · 드래그 편집
└─ README.md
```

## 여는 방법

- 메인 앱 상단 네비게이션의 **Timeline** 메뉴 (새 창으로 열림)
- 직접: `gantt/index.html`
- 배포 후: `https://stellapark0201.github.io/tw-project-manager/gantt/`

로컬에서 볼 때는 `file://`이 아니라 HTTP로 띄우세요 (Firestore가 `file://` 출처에서 막힐 수 있습니다).

```bash
python -m http.server 8010 --directory "C:/Users/Stella.Park/.claude/TW_Project_Manager"
```

→ `http://localhost:8010/gantt/`

## 막대를 어떻게 그리는지

| 요소 | 근거 데이터 |
|---|---|
| 막대 시작 | `startDate` (비어 있으면 `createdAt`, 그것도 없으면 종료일 −30일 → **점선**) |
| 막대 종료 | `releaseDate` (비어 있으면 `targetDate`의 월말 → **점선**) |
| 막대 안 5칸 | `pbStates[1..5]` — 진한 남색 = 완료(2), 회색 = 진행 중(1), 흰색 = 미착수(0) |
| 막대 오른쪽 % | `pbStates` 합 ÷ 10 (메인 앱 Progress Bar와 같은 값) |
| ◆ 주황 마커 | `targetDate` |
| M / Q / Y 원형 | `boardDates.M` / `.Q` / `.Y` (월례회 · 이사회 · 연말 보고) |
| 빨간 세로선 | 오늘 |

`targetDate`는 `2026-07`, `2026-07-15`, 구버전 `July 2026` 형식을 모두 읽습니다.
5칸은 Preparations · 1st Draft · Feedback/Rev. · Final Review · Closing 순서입니다.

## 툴바

- **검색** — 프로젝트명 · Publication · Purpose · 고객 · 담당자
- **묶기** — BU / 담당자 / Purpose / 없음 (그룹 헤더 클릭으로 접기, 그룹 전체 기간이 얇은 띠로 표시)
- **정렬** — 시작일 / 종료일 / 이름 / 진행률
- **주 · 월 · 분기** — 가로 축 축척
- **오늘** — 오늘 위치로 스크롤
- **완료 숨김** — 진행률 100%(모든 단계 완료) 숨김
- **날짜 있는 것만** — `startDate`·`releaseDate`·`targetDate`가 전부 빈 프로젝트 숨김
- **BU · @담당자 칩** — 여러 개 선택 가능 (아무것도 안 고르면 전체)
- **CSV** — 지금 보이는 행을 그대로 내보내기 (Excel용 BOM 포함)

## 모드 — 저장 동작 (중요)

헤더 오른쪽에 세 개가 있고, **새로고침하면 항상 "읽기 전용"으로 돌아옵니다.**

| 모드 | 저장 위치 |
|---|---|
| **읽기 전용** (기본) | 저장하지 않음. 드래그 불가 |
| **테스트** | 이 브라우저 `localStorage['tw_pm_projects_test']`에만 저장. Firebase 안 건드림 (메인 앱 테스트 모드와 같은 데이터) |
| **편집** | 팀 공용 Firestore `tw-pm/data`에 즉시 저장 (전환할 때 확인창) |

편집/테스트 모드에서:

- 막대 **가운데를 드래그** → 기간 전체 이동
- 막대 **좌우 끝을 드래그** → 시작일/종료일 조절
- 날짜 없는 행의 **빈 칸을 더블클릭** → 그 날짜부터 2주 기간 생성
- 드래그 중 `Esc` → 취소

편집 모드가 바꾸는 값은 **`startDate` / `releaseDate` 두 개뿐**입니다
(`projects` 필드만 `update()`로 갱신하므로 같은 문서의 다른 필드는 그대로 유지됩니다).

### 주의

- Firestore에는 되돌릴 버전 이력이 없습니다(PITR 미설정). 연습은 **테스트 모드**에서 하세요.
- 이 화면의 편집은 메인 앱의 **수정 이력(History)에 기록되지 않고**, 팀원 접속 표시(presence)도 보내지 않습니다.
  이력이 남아야 하는 변경은 메인 앱에서 하세요.
- 체크리스트·단계(`pbStates`, `checks`)는 이 화면에서 바꿀 수 없습니다. 읽기만 합니다.
