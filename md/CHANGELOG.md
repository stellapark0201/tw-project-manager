# Changelog

## 2026-06-11 (미커밋)

### 변경 — 디자인 시스템 전면 개편 (IBM Carbon 스타일)
- 컬러 팔레트 교체: 배경/보더/텍스트/accent(파랑 `#0f62fe`)/green/red/amber 전부 Carbon 톤으로 변경
- `--radius: 0` — 버튼·모달·카드·테이블·인풋 등 전체 모서리를 각지게 통일 (둥근 모서리 제거)
- 그림자(`box-shadow`) 대부분 제거 또는 약화, `backdrop-filter: blur` 제거
- 본문 폰트 14px, letter-spacing 추가 / 헤더·네비바 패딩·높이 축소
- 버튼류(`btn-ghost`, `btn-danger`, `btn-util`, `btn-ppt` 등) 보더·배경·hover 색상 재조정
- 진행률 바, 카드, 모달, 사이드패널, 히스토리 패널, 멀티필터 드롭다운 등 세부 스타일 다듬음

### 추가 — 프로젝트 테이블
- 5번째 컬럼(`th/td:nth-child(5)`, left:402px) sticky 고정 추가, hover 배경 동기화

### 추가/변경 — Stage 3 (Feedback/Revision loop) 진행률 로직
- `getStage3LoopProgress(project, stage)`: 프로젝트별 loop 카운터(x/y) 오프셋을 반영한 done/total 계산 함수 추가
- `overallPercent()`: Stage 3을 "항목 1개"로 취급해 loop 진행률(done/total, 최대 1)을 합산하도록 재계산식 변경
- Progress Bar 색상 상태를 0~2(3단계) → 0~3(4단계) 순환으로 확장 (`pbStates`, `psClassFromState`, `pbStateToColClass`)
  - 0=흰색, 1·3=하늘색(wip), 2=네이비(done)
  - `clickProgressBar`: 작은 단계 클릭 시 그보다 큰 단계는 흰색으로 초기화, 큰 단계에 색이 들어가면 작은 단계는 자동 네이비로 채움
- 칸반 카드(`buildKanban`, `buildStandardKanban`)의 'g'(Review/Feedback/Revision loop) 항목에 `x/y/t` 인라인 입력 필드 추가
  - 프로젝트별: `tw_pm_proj_loop_<id>` localStorage에 저장 (`loadProjLoop`/`saveProjLoop`/`onProjLoopInput`)
  - Standard Checklist: `tw_pm_std_loop` localStorage에 저장 (`loadStdLoop`/`saveStdLoop`/`onStdLoopInput`), 빈 값일 때 프로젝트 기본값으로 사용
  - `updateStdCounts`/`buildStandardKanban`도 loop 오프셋(x/y)을 반영해 done/total 표시

### 추가/변경 — UX 디테일
- 뒤로가기 버튼 1번 클릭으로 즉시 이동되도록 수정 (`showDetail`: `pushState` + `location.hash` 변경을 단일 `pushState` 호출로 통합)
- `.table-wrap`에 가로 스크롤바 스타일 추가 (얇은 회색 스크롤바, hover 시 진해짐)
- 헤더/네비바 반응형 레이아웃 수정 — 브라우저 폭을 줄여도 버튼 줄바꿈/정렬이 깨지지 않도록 `flex-wrap`, `gap`, `overflow-x:auto` 적용
- 헤더 우측 유틸 버튼(새로고침/PPT/SharePoint/백업/복원) → 텍스트+이모지에서 모노톤 SVG 아이콘 전용 버튼(`btn-icon-only`)으로 교체, 풍선 도움말(title)로 기능 설명 표시 (Claude UI 느낌의 모노톤 스타일)
- "관리자 모드" 버튼도 동일하게 자물쇠(잠김/열림) SVG 아이콘 버튼으로 교체, 텍스트는 풍선 도움말로 이동. ON일 때 잠김 아이콘 + 헤더 빨간 배경, OFF일 때 열림 아이콘
- 접속자 표시(presence) 영역 정리
  - 본인(`MY_USER_ID`)과 본인과 같은 이니셜(`MY_NAME`)을 가진 항목은 접속자 목록에서 제외
  - 동일 이니셜의 중복 세션은 1개만 표시 (이름 기준 dedup)
  - 헤더 우측 "이니셜 아바타 + 이름 텍스트" 2개로 중복 표시되던 것을 아바타 1개(`#userAvatar`)로 통합, 클릭 시 이니셜/색상 변경 모달 오픈
- Release/RMQY 컬럼 사이 간격 버그 수정 — `loadCols()`에서 7번(spacer) 컬럼은 저장된 폭 무시하고 항상 0으로 고정
- Progress Bar 디자인: 모서리 둥글게 복원 + 한 스텝을 24x24px 정사각형으로 고정 (컬럼 폭을 늘려도 비율 변하지 않음)
- "R" 버튼 풍선 도움말 텍스트: "Released 날짜 설정" → "Release 날짜 입력"

### 변경 — Project/Standard Checklist 칸반 Adobe AEM 스타일
- 체크리스트(`buildKanban`, `buildStandardKanban`) 내 이모지/문자 아이콘을 헤더 버튼과 동일한 모노톤 선(stroke) SVG 아이콘으로 교체
  - 신규 아이콘 상수 추가: `INFO_SVG`(설명 보기 ℹ), `CLOSE_SVG`(삭제 ✕), `CHECK_SVG`(완료 ✓), `ALERT_SVG`(예외 ⚠), `HELP_SVG`(보류 `?`)
  - check-cycle 상태 아이콘(`cycleIcon`/`exIcon`), 항목 삭제 버튼, 영구 삭제 버튼, "예외"/"삭제됨" 섹션 라벨 아이콘 모두 교체
  - 색상/기능은 변경 없음 — `currentColor`로 기존 `.state-pb`/`.state-true`/`.state-ex` 색상 그대로 유지
- 칸반 글자 크기 축소
  - `.kanban-stage-name` 17px→15px, `.kanban-stage-num` 13px→12px, `.kanban-stage-count` 14px→12px
  - `.kanban-card-title` 15px→13px, `.checklist .kanban-card-title` 16px→14px
  - `.kanban-card-desc-inline` 14.5px→12.5px, `.checklist .kanban-card-desc` 13px→12px

### 사고/복구 기록
- 작업 중 PowerShell `Set-Content` 명령이 `index.html`을 ANSI(CP949)로 재인코딩하여 ─, ✓, ✕, 이모지 등 특수문자가 전부 `?`로 깨지는 사고 발생
- git HEAD(구버전, 정상 인코딩) + 깨진 파일(CP949→UTF-8 복원, 최신 내용)을 diff 기반으로 병합하고, 손실된 약 80개 기호를 HEAD의 동일 UI 문자열과 대조하여 수동 복구 완료. 오늘 작업한 내용은 모두 보존됨
- **주의**: 앞으로 `index.html`을 셸 명령(`Get-Content`/`Set-Content` 등)으로 직접 수정하지 말 것 — 반드시 Edit 도구 사용

### 비고
- 위 변경사항은 아직 커밋되지 않은 working tree 상태

## 2026-06-15 (작업 중)

## 2026-05-29

### 추가
- Report / Analysis 2섹션 분리 테이블 (단일 `<table>` 구조)
- Analysis 컬럼: Resource, BU, Status, Project Type, Progress (%), Start Date, Lead Time (Week)
- 각 Analysis 컬럼 필터 드롭다운
- Progress Rate 바 클릭으로 체크리스트 단계 일괄 체크/해제 (양방향 동기화)
- 표 하단 `+` 버튼으로 인라인 행 추가 (모달 제거)
- 컬럼 폭 드래그 조절 (localStorage 저장, 삭제 목록 표와 동기화)
- 체크박스·Product 컬럼 가로 스크롤 시 고정(sticky)
- 삭제 확인 커스텀 모달
- 삭제된 프로젝트 하단 목록 (되돌리기 버튼 포함, 체크리스트 상태 보존)
- See more / 삭제 → SVG 아이콘 버튼으로 교체
- 브라우저 뒤로가기 버튼으로 대시보드 ↔ Check List 이동

### 변경
- 페이지 제목: `[IBU] Core Technical Documentation Status`
- In Active 소제목 추가
- PPT 헤더를 단일 행으로 변경 (1,2,3,4,5 행 제거)
- Status 컬럼: Progress Bar → 최고 활성 단계 숫자 뱃지
- localStorage 키: `tw_pm_projects_v2`
