/* ──────────────────────────────────────────────────────────────────────────
   TW Timeline — TW Project Manager(../index.html)의 Gantt 뷰

   데이터는 메인 앱과 같은 Firestore 문서 하나(tw-pm/data)를 그대로 읽는다.
   projects 배열의 필드 중 이 화면이 쓰는 것:
     name, publication, purpose, customer, bu, resource, pageId,
     startDate / releaseDate ('YYYY-MM-DD'), targetDate ('YYYY-MM' 또는 'July 2026'),
     pbStates { 1..5: 0=미착수 | 1=진행중 | 2=완료 }, boardDates { M,Q,Y }, createdAt

   모드(우측 상단):
     읽기 전용(기본) — 저장 안 함
     테스트          — localStorage 'tw_pm_projects_test'에만 저장(메인 앱 테스트 모드와 같은 키)
     편집            — 팀이 함께 쓰는 Firebase에 바로 저장
   ────────────────────────────────────────────────────────────────────────── */

/* ── 메인 앱과 동일한 연결 정보 ── */
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAUGSm4irR1v7WWTUL_5Ln0s28VYrbaFoU",
  authDomain: "twproject-b2226.firebaseapp.com",
  projectId: "twproject-b2226",
  storageBucket: "twproject-b2226.firebasestorage.app",
  messagingSenderId: "488013988358",
  appId: "1:488013988358:web:699a0188672560326cf987"
};
const FB_DATA_PATH     = 'tw-pm/data';
const REAL_STORAGE_KEY = 'tw_pm_projects_real';
const TEST_STORAGE_KEY = 'tw_pm_projects_test';

const STAGE_LABELS = ['Preparations', '1st Draft', 'Feedback/Rev.', 'Final Review', 'Closing'];
const MONTH_NAMES  = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const MONTH_SHORT  = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

/* 줌: pxPerDay와 헤더 2단(top/bottom)의 단위 */
const ZOOM = {
  week:    { ppd: 14,  top: 'month',   bot: 'week'    },
  month:   { ppd: 4.2, top: 'quarter', bot: 'month'   },
  quarter: { ppd: 1.5, top: 'year',    bot: 'quarter' },
};

const DAY = 86400000;

/* ── 상태 ── */
let projects = [];
let fbDb = null, fbUnsub = null;

const state = {
  zoom: 'month',
  groupBy: 'bu',
  sortBy: 'start',
  q: '',
  bu: new Set(),       // 비어 있으면 전체
  res: new Set(),
  hideDone: false,
  onlyDated: false,
  collapsed: new Set(),
  mode: 'read',        // read | test | edit
};

let PPD = ZOOM.month.ppd;
let RANGE_MIN = null;        // Date — 타임라인 왼쪽 끝
let visibleRows = [];        // CSV 내보내기용
let drag = null;

/* ════════════════════ 날짜 유틸 ════════════════════ */

function dOnly(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function dayDiff(a, b) { return Math.round((dOnly(b) - dOnly(a)) / DAY); }
function endOfMonth(d) { return new Date(d.getFullYear(), d.getMonth() + 1, 0); }
function startOfMonth(d) { return new Date(d.getFullYear(), d.getMonth(), 1); }
function fmt(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function today() { return dOnly(new Date()); }

/* 'YYYY-MM-DD' / 'YYYY-MM' / 'July 2026' 모두 받는다.
   precise=false면 일(日)이 없는 값 → 달 단위로 해석 */
function parseDateInfo(s) {
  const str = String(s || '').trim();
  if (!str) return { d: null, precise: false };

  let m = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return { d: new Date(+m[1], +m[2] - 1, +m[3]), precise: true };

  m = str.match(/^(\d{4})-(\d{1,2})$/);
  if (m) return { d: new Date(+m[1], +m[2] - 1, 1), precise: false };

  m = str.match(/^([A-Za-z]{3,})\s+(\d{4})$/);
  if (m) {
    const key = m[1].slice(0, 3).toLowerCase();
    const idx = MONTH_SHORT.findIndex(n => n.toLowerCase() === key);
    if (idx >= 0) return { d: new Date(+m[2], idx, 1), precise: false };
  }

  const d = new Date(str);
  return isNaN(d) ? { d: null, precise: false } : { d: dOnly(d), precise: true };
}

/* ════════════════════ 프로젝트 파생값 ════════════════════ */

/* 진행률: pbStates 합 / 10 (5단계 × 최대 2) — 메인 앱 Progress Bar와 같은 값을 쓴다 */
function progressPct(p) {
  const pb = p.pbStates || {};
  let sum = 0;
  for (let i = 1; i <= 5; i++) sum += Math.min(2, Number(pb[i]) || 0);
  return Math.round(sum / 10 * 100);
}
function isDone(p) { return progressPct(p) >= 100; }

/* 막대의 시작/종료. 날짜가 비어 있으면 추정(inferred)해서 점선으로 그린다 */
function derive(p) {
  const s = parseDateInfo(p.startDate);
  const r = parseDateInfo(p.releaseDate);
  const t = parseDateInfo(p.targetDate);

  const target = t.d ? (t.precise ? t.d : endOfMonth(t.d)) : null;

  let start = s.d, end = r.d;
  let inferredStart = false, inferredEnd = false;

  if (!end && target) { end = target; inferredEnd = true; }

  if (!start) {
    const c = p.createdAt ? new Date(p.createdAt) : null;
    if (c && !isNaN(c)) { start = dOnly(c); inferredStart = true; }
    else if (end)       { start = addDays(end, -30); inferredStart = true; }
  }
  if (!end && start) { end = addDays(start, 30); inferredEnd = true; }
  if (start && end && end < start) { end = addDays(start, 7); inferredEnd = true; }

  return {
    start, end, target,
    inferred: inferredStart || inferredEnd,
    hasDates: !!(start && end),
    boardDates: p.boardDates || {},
  };
}

function resourceList(p) {
  return String(p.resource || '').split(/[,、/]+/).map(s => s.trim()).filter(Boolean);
}
function buName(p) { return String(p.bu || '').trim().toUpperCase() || '미지정'; }
function groupKey(p) {
  if (state.groupBy === 'bu') return buName(p);
  if (state.groupBy === 'resource') return resourceList(p)[0] || '미지정';
  if (state.groupBy === 'purpose') return String(p.purpose || '').trim() || '미지정';
  return '';
}

/* ════════════════════ 데이터 로드 ════════════════════ */

function setConn(text, cls) {
  const el = document.getElementById('connStatus');
  el.textContent = text;
  el.className = 'conn' + (cls ? ' ' + cls : '');
}

function loadLocal(key) {
  try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; }
}

async function boot() {
  bindUi();

  if (state.mode === 'test') { loadTestData(); return; }

  if (typeof firebase === 'undefined') {
    setConn('Firebase SDK 없음 — 로컬 데이터', 'err');
    projects = loadLocal(REAL_STORAGE_KEY);
    render();
    return;
  }
  try {
    if (!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
    fbDb = firebase.firestore();
    subscribe();
  } catch (e) {
    console.warn('Firebase init 실패:', e);
    setConn('연결 실패 — 로컬 데이터', 'err');
    projects = loadLocal(REAL_STORAGE_KEY);
    render();
  }
}

function subscribe() {
  if (fbUnsub) { fbUnsub(); fbUnsub = null; }
  fbUnsub = fbDb.doc(FB_DATA_PATH).onSnapshot(snap => {
    if (drag) return;                              // 드래그 중에는 다시 그리지 않음
    const data = snap.exists ? snap.data() : {};
    projects = (data.projects || []).filter(p => p && p.id);
    setConn('실시간 연결됨 · ' + projects.length + '건', 'ok');
    render();
  }, err => {
    console.warn('onSnapshot 실패:', err);
    setConn('연결 끊김 — 로컬 데이터', 'err');
    projects = loadLocal(REAL_STORAGE_KEY);
    render();
  });
}

/* 테스트 모드 데이터 우선순위:
   localStorage 테스트본 → 메인 앱이 남긴 로컬 실데이터 → 지금 화면에 떠 있던 Firebase 데이터(사본) */
function loadTestData() {
  if (fbUnsub) { fbUnsub(); fbUnsub = null; }
  let seed = loadLocal(TEST_STORAGE_KEY);
  if (!seed.length) seed = loadLocal(REAL_STORAGE_KEY);
  if (!seed.length) seed = JSON.parse(JSON.stringify(projects));   // Firebase에서 읽어둔 것을 복사
  projects = seed;
  setConn('테스트 데이터 · ' + projects.length + '건', '');
  render();
}

/* ════════════════════ 저장 ════════════════════ */

async function patchDates(id, startDate, releaseDate) {
  const p = projects.find(x => x.id === id);
  if (p) { p.startDate = startDate; p.releaseDate = releaseDate; p.updatedAt = new Date().toISOString(); }

  if (state.mode === 'test') {
    try { localStorage.setItem(TEST_STORAGE_KEY, JSON.stringify(projects)); } catch (e) { console.warn(e); }
    setConn('테스트 저장됨 · ' + startDate + ' → ' + releaseDate, '');
    render();
    return;
  }
  if (state.mode !== 'edit') { render(); return; }

  if (!fbDb) { alert('Firebase에 연결되지 않아 저장할 수 없습니다.'); render(); return; }
  try {
    setConn('저장 중...', '');
    const ref  = fbDb.doc(FB_DATA_PATH);
    const snap = await ref.get();
    const arr  = ((snap.exists ? snap.data().projects : null) || []).map(row =>
      row.id === id
        ? Object.assign({}, row, { startDate, releaseDate, updatedAt: new Date().toISOString() })
        : row
    );
    // update()로 projects 필드만 갱신 — 같은 문서의 다른 필드는 건드리지 않는다
    await ref.update({ projects: arr, updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
    setConn('저장됨 · ' + startDate + ' → ' + releaseDate, 'ok');
  } catch (e) {
    console.warn('저장 실패:', e);
    setConn('저장 실패 — 새로고침 후 다시', 'err');
    alert('저장에 실패했습니다: ' + (e && e.message ? e.message : e));
  }
  render();
}

/* ════════════════════ 눈금(헤더 틱) ════════════════════ */

function buildTicks(min, max, unit) {
  const out = [];
  let cur;
  if (unit === 'week') {
    cur = new Date(min); cur.setDate(cur.getDate() - ((cur.getDay() + 6) % 7));   // 월요일 시작
  } else if (unit === 'month')   { cur = startOfMonth(min); }
  else if (unit === 'quarter')   { cur = new Date(min.getFullYear(), Math.floor(min.getMonth() / 3) * 3, 1); }
  else                           { cur = new Date(min.getFullYear(), 0, 1); }

  while (cur <= max) {
    let next, label;
    if (unit === 'week') {
      next = addDays(cur, 7);
      label = (cur.getMonth() + 1) + '/' + cur.getDate();
    } else if (unit === 'month') {
      next = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
      label = PPD < 3 ? String(cur.getMonth() + 1) : MONTH_SHORT[cur.getMonth()];
      if (cur.getMonth() === 0) label += " '" + String(cur.getFullYear()).slice(2);
    } else if (unit === 'quarter') {
      next = new Date(cur.getFullYear(), cur.getMonth() + 3, 1);
      label = 'Q' + (Math.floor(cur.getMonth() / 3) + 1) + (cur.getMonth() === 0 ? " '" + String(cur.getFullYear()).slice(2) : '');
    } else {
      next = new Date(cur.getFullYear() + 1, 0, 1);
      label = String(cur.getFullYear());
    }
    out.push({ start: new Date(cur), end: next, label });
    cur = next;
  }
  return out;
}

function xOf(d) { return dayDiff(RANGE_MIN, d) * PPD; }

/* ════════════════════ 렌더 ════════════════════ */

function filtered() {
  const q = state.q.trim().toLowerCase();
  return projects.filter(p => {
    if (state.hideDone && isDone(p)) return false;
    if (state.onlyDated && !(p.startDate || p.releaseDate || p.targetDate)) return false;
    if (state.bu.size && !state.bu.has(buName(p))) return false;
    if (state.res.size) {
      const rl = resourceList(p);
      if (!rl.length || !rl.some(r => state.res.has(r))) return false;
    }
    if (q) {
      const hay = [p.name, p.publication, p.purpose, p.customer, p.resource].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function sortRows(rows) {
  const dir = state.sortBy === 'progress' ? -1 : 1;
  return rows.slice().sort((a, b) => {
    if (state.sortBy === 'name')     return String(a.p.name || '').localeCompare(String(b.p.name || '')) * dir;
    if (state.sortBy === 'progress') return (progressPct(a.p) - progressPct(b.p)) * dir;
    const key = state.sortBy === 'end' ? 'end' : 'start';
    const av = a.d[key] ? a.d[key].getTime() : Infinity;
    const bv = b.d[key] ? b.d[key].getTime() : Infinity;
    return av - bv;
  });
}

function render() {
  const list = filtered();
  const rows = list.map(p => ({ p, d: derive(p) }));

  /* 타임라인 범위: 데이터 전체 + 오늘, 월 경계로 맞추고 양쪽에 여유를 둔다 */
  let min = null, max = null;
  rows.forEach(r => {
    [r.d.start, r.d.end, r.d.target].forEach(d => {
      if (!d) return;
      if (!min || d < min) min = d;
      if (!max || d > max) max = d;
    });
  });
  const t = today();
  if (!min || t < min) min = t;
  if (!max || t > max) max = t;
  min = startOfMonth(addDays(min, -15));
  max = endOfMonth(addDays(max, 15));

  PPD = ZOOM[state.zoom].ppd;
  RANGE_MIN = min;
  const totalW = Math.max(600, dayDiff(min, max) * PPD);
  document.documentElement.style.setProperty('--total-w', totalW + 'px');

  const topTicks = buildTicks(min, max, ZOOM[state.zoom].top);
  const botTicks = buildTicks(min, max, ZOOM[state.zoom].bot);

  renderOverlay(min, max, botTicks, topTicks);
  renderHead(topTicks, botTicks);
  renderBody(sortRows(rows));

  document.getElementById('rowCount').textContent =
    list.length + ' / ' + projects.length + '건 표시';
  document.getElementById('gScroll').classList.toggle('editable', state.mode !== 'read');
}

function renderOverlay(min, max, botTicks, topTicks) {
  const h = [];
  botTicks.forEach((tk, i) => {
    const x = xOf(tk.start);
    const w = dayDiff(tk.start, tk.end) * PPD;
    if (i % 2 === 1) h.push('<div class="o-band" style="left:' + x + 'px;width:' + w + 'px"></div>');
    h.push('<div class="o-line" style="left:' + x + 'px"></div>');
  });
  topTicks.forEach(tk => {
    h.push('<div class="o-line strong" style="left:' + xOf(tk.start) + 'px"></div>');
  });
  h.push('<div class="o-today" style="left:' + xOf(today()) + 'px"></div>');
  document.getElementById('gOverlay').innerHTML = h.join('');
}

function renderHead(topTicks, botTicks) {
  const seg = (ticks, cls) => ticks.map(tk => {
    const x = xOf(tk.start);
    const w = dayDiff(tk.start, tk.end) * PPD;
    const now = cls === 't-bot' && today() >= tk.start && today() < tk.end ? ' now' : '';
    return '<div class="' + cls + now + '" style="left:' + x + 'px;width:' + w + 'px">' + tk.label + '</div>';
  }).join('');

  document.getElementById('gHead').innerHTML =
    '<div class="g-head-row">' +
      '<div class="g-name">프로젝트 · Publication</div>' +
      '<div class="g-lane">' + seg(topTicks, 't-top') + '</div>' +
    '</div>' +
    '<div class="g-head-row bottom">' +
      '<div class="g-name" style="font-size:10.5px;color:rgba(255,255,255,0.5)">담당 · 진행률</div>' +
      '<div class="g-lane">' + seg(botTicks, 't-bot') + '</div>' +
    '</div>';
}

function renderBody(rows) {
  const html = [];
  visibleRows = [];

  if (state.groupBy === 'none') {
    rows.forEach(r => { html.push(rowHtml(r)); visibleRows.push(r); });
  } else {
    const groups = new Map();
    rows.forEach(r => {
      const k = groupKey(r.p);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    });
    [...groups.keys()].sort((a, b) => {
      if (a === '미지정') return 1;
      if (b === '미지정') return -1;
      return a.localeCompare(b);
    }).forEach(k => {
      const items = groups.get(k);
      const open = !state.collapsed.has(k);
      const avg = Math.round(items.reduce((s, r) => s + progressPct(r.p), 0) / items.length);
      html.push(
        '<div class="g-row group">' +
          '<div class="g-name" onclick="toggleGroup(' + esc(JSON.stringify(k)) + ')">' +
            '<span class="g-caret">' + (open ? '▾' : '▸') + '</span>' +
            '<span class="n-text n-main">' + esc(k) + '</span>' +
            '<span class="n-count">' + items.length + '건</span>' +
            '<span class="n-pct">' + avg + '%</span>' +
          '</div>' +
          '<div class="g-lane">' + groupSummaryHtml(items) + '</div>' +
        '</div>'
      );
      if (open) items.forEach(r => { html.push(rowHtml(r)); visibleRows.push(r); });
    });
  }

  if (!html.length) html.push('<div class="g-row"><div class="g-name" style="color:var(--text-muted)">표시할 프로젝트가 없습니다</div><div class="g-lane"></div></div>');
  document.getElementById('gBody').innerHTML = html.join('');
}

/* 그룹 행에는 묶인 프로젝트들의 전체 기간을 얇은 띠로 */
function groupSummaryHtml(items) {
  let min = null, max = null;
  items.forEach(r => {
    if (r.d.start && (!min || r.d.start < min)) min = r.d.start;
    if (r.d.end && (!max || r.d.end > max)) max = r.d.end;
  });
  if (!min || !max) return '';
  const x = xOf(min), w = Math.max(2, dayDiff(min, max) * PPD);
  return '<div style="position:absolute;top:12px;left:' + x + 'px;width:' + w + 'px;height:4px;background:var(--text-muted);opacity:0.45"></div>';
}

function rowHtml(r) {
  const p = r.p, d = r.d;
  const pct = progressPct(p);
  const nameMain = esc(p.name || '(이름 없음)') + (p.customer ? ' <span style="color:var(--text-muted)">(' + esc(p.customer) + ')</span>' : '');

  let lane = '';
  if (d.hasDates) {
    const x = xOf(d.start);
    const w = Math.max(6, dayDiff(d.start, d.end) * PPD);
    const pb = p.pbStates || {};
    let segs = '';
    for (let i = 1; i <= 5; i++) {
      const st = Math.min(2, Number(pb[i]) || 0);
      segs += '<div class="g-seg s' + st + '" title="' + STAGE_LABELS[i - 1] + '"></div>';
    }
    lane +=
      '<div class="g-bar' + (d.inferred ? ' inferred' : '') + '" data-id="' + esc(p.id) + '"' +
        ' style="left:' + x + 'px;width:' + w + 'px"' +
        ' onmousedown="onBarDown(event,\'move\')"' +
        ' onmouseenter="showTip(event,\'' + esc(p.id) + '\')" onmousemove="moveTip(event)" onmouseleave="hideTip()">' +
        segs +
        '<div class="g-handle l" onmousedown="onBarDown(event,\'start\')"></div>' +
        '<div class="g-handle r" onmousedown="onBarDown(event,\'end\')"></div>' +
      '</div>' +
      '<div class="g-bar-label" style="left:' + (x + w + 6) + 'px">' + pct + '%' + (d.inferred ? ' · 추정' : '') + '</div>';
  } else {
    lane += '<div class="no-date" style="left:' + Math.max(0, xOf(today()) - 30) + 'px">날짜 없음</div>';
  }

  if (d.target) {
    lane += '<div class="mk mk-tgt" style="left:' + xOf(d.target) + 'px" title="Target: ' + esc(p.targetDate || '') + '"></div>';
  }
  ['M', 'Q', 'Y'].forEach(k => {
    const bd = parseDateInfo(d.boardDates[k]);
    if (bd.d) lane += '<div class="mk mk-board-chip ' + k + '" style="left:' + xOf(bd.d) + 'px" title="' + k + ' 보고: ' + esc(d.boardDates[k]) + '"></div>';
  });

  return '<div class="g-row" data-id="' + esc(p.id) + '" ondblclick="onLaneDblClick(event,\'' + esc(p.id) + '\')">' +
    '<div class="g-name">' +
      '<span class="n-text"><span class="n-main">' + nameMain + '</span>' +
        '<span class="n-sub">' + esc(p.publication || '') + (p.purpose ? ' · ' + esc(p.purpose) : '') + '</span></span>' +
      '<span class="n-res">' + esc(resourceList(p).join(',')) + '</span>' +
      '<span class="n-pct">' + pct + '%</span>' +
    '</div>' +
    '<div class="g-lane">' + lane + '</div>' +
  '</div>';
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/* ════════════════════ 인터랙션 ════════════════════ */

function toggleGroup(k) {
  if (state.collapsed.has(k)) state.collapsed.delete(k); else state.collapsed.add(k);
  render();
}

function setState(key, val) { state[key] = val; render(); }
function onSearch(v) { state.q = v; render(); }

function scrollToToday() {
  if (!RANGE_MIN) return;            // 아직 한 번도 렌더되지 않음
  const sc = document.getElementById('gScroll');
  const nameW = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--name-w'));
  // 오늘을 화면의 약 70% 지점에 둔다 — 지나간 기간이 더 많이 보이도록
  sc.scrollLeft = Math.max(0, xOf(today()) + nameW - sc.clientWidth * 0.7);
}

/* ── 막대 드래그: 이동 / 좌우 끝 조절 ── */
function onBarDown(e, kind) {
  if (state.mode === 'read') return;
  const bar = e.currentTarget.classList.contains('g-bar') ? e.currentTarget : e.currentTarget.closest('.g-bar');
  if (!bar) return;
  e.preventDefault();
  e.stopPropagation();

  const p = projects.find(x => x.id === bar.dataset.id);
  if (!p) return;
  const d = derive(p);
  drag = {
    id: p.id, kind, bar,
    x0: e.clientX,
    start: d.start, end: d.end,
    left0: parseFloat(bar.style.left), w0: parseFloat(bar.style.width),
    cur: null,
  };
  document.body.classList.add('dragging');
  hideTip();
}

document.addEventListener('mousemove', e => {
  if (!drag) return;
  const dd = Math.round((e.clientX - drag.x0) / PPD);
  let s = drag.start, en = drag.end;
  if (drag.kind === 'move')  { s = addDays(s, dd); en = addDays(en, dd); }
  if (drag.kind === 'start') { s = addDays(s, dd); if (s > en) s = en; }
  if (drag.kind === 'end')   { en = addDays(en, dd); if (en < s) en = s; }
  drag.cur = { s, en };

  drag.bar.style.left  = xOf(s) + 'px';
  drag.bar.style.width = Math.max(6, dayDiff(s, en) * PPD) + 'px';

  const hint = document.getElementById('dragHint');
  hint.style.display = 'block';
  hint.style.left = (e.clientX + 14) + 'px';
  hint.style.top  = (e.clientY + 14) + 'px';
  hint.textContent = fmt(s) + ' → ' + fmt(en) + '  (' + (dayDiff(s, en) + 1) + '일)';
});

document.addEventListener('mouseup', () => {
  if (!drag) return;
  const d = drag;
  drag = null;
  document.body.classList.remove('dragging');
  document.getElementById('dragHint').style.display = 'none';
  if (d.cur && (fmt(d.cur.s) !== fmt(d.start) || fmt(d.cur.en) !== fmt(d.end))) {
    patchDates(d.id, fmt(d.cur.s), fmt(d.cur.en));
  }
});

/* 날짜가 없는 행에서 더블클릭 → 그 날짜부터 2주 기간을 만든다(편집/테스트 모드만) */
function onLaneDblClick(e, id) {
  if (state.mode === 'read') return;
  if (e.target.closest('.g-bar')) return;
  const lane = e.target.closest('.g-lane');
  if (!lane) return;
  const x = e.clientX - lane.getBoundingClientRect().left;
  const s = addDays(RANGE_MIN, Math.round(x / PPD));
  patchDates(id, fmt(s), fmt(addDays(s, 14)));
}

/* ── 툴팁 ── */
function showTip(e, id) {
  const p = projects.find(x => x.id === id);
  if (!p) return;
  const d = derive(p);
  const pb = p.pbStates || {};
  const stageTxt = STAGE_LABELS.map((lb, i) => {
    const st = Math.min(2, Number(pb[i + 1]) || 0);
    return (st === 2 ? '●' : st === 1 ? '◐' : '○') + ' ' + lb;
  }).join('<br>');

  const row = (k, v) => v ? '<div class="tip-row">' + k + ' <span>' + esc(v) + '</span></div>' : '';
  const tip = document.getElementById('tip');
  tip.innerHTML =
    '<b>' + esc(p.name || '') + (p.customer ? ' (' + esc(p.customer) + ')' : '') + '</b>' +
    row('Publication', p.publication) +
    row('Purpose', p.purpose) +
    row('BU / 담당', [buName(p), resourceList(p).join(',')].filter(Boolean).join(' · ')) +
    row('기간', (d.start ? fmt(d.start) : '?') + ' → ' + (d.end ? fmt(d.end) : '?') + (d.inferred ? '  (추정)' : '')) +
    row('Start / Release', (p.startDate || '—') + ' / ' + (p.releaseDate || '—')) +
    row('Target', p.targetDate) +
    row('진행률', progressPct(p) + '%') +
    '<div class="tip-row" style="margin-top:5px">' + stageTxt + '</div>';
  tip.style.display = 'block';
  moveTip(e);
}
function moveTip(e) {
  const tip = document.getElementById('tip');
  if (tip.style.display === 'none') return;
  const w = tip.offsetWidth, h = tip.offsetHeight;
  let x = e.clientX + 14, y = e.clientY + 14;
  if (x + w > innerWidth - 8) x = e.clientX - w - 14;
  if (y + h > innerHeight - 8) y = Math.max(8, e.clientY - h - 14);
  tip.style.left = x + 'px';
  tip.style.top = y + 'px';
}
function hideTip() { document.getElementById('tip').style.display = 'none'; }

/* ── 모드 전환 ── */
function setMode(mode) {
  if (mode === 'edit') {
    const ok = confirm(
      '편집 모드로 바꾸면 막대를 드래그할 때마다 팀이 함께 쓰는 Firebase(tw-pm/data)의\n' +
      'Start Date / Release Date가 즉시 바뀝니다. Firestore에는 되돌릴 이력이 없습니다.\n\n' +
      '연습만 하려면 "테스트" 모드를 쓰세요.\n\n편집 모드로 계속할까요?'
    );
    if (!ok) return;
  }
  state.mode = mode;
  document.querySelectorAll('.mode-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));

  const banner = document.getElementById('banner');
  if (mode === 'edit') {
    banner.style.display = 'block'; banner.className = 'banner danger';
    banner.textContent = '편집 모드 — 막대를 드래그하면 팀 공용 Firebase 데이터가 바로 바뀝니다. 바꾸는 값은 Start Date / Release Date뿐이고, 메인 앱의 수정 이력(History)에는 남지 않습니다.';
  } else if (mode === 'test') {
    banner.style.display = 'block'; banner.className = 'banner warn';
    banner.textContent = '테스트 모드 — 이 브라우저의 localStorage(tw_pm_projects_test)에만 저장됩니다. Firebase는 건드리지 않습니다. 메인 앱의 테스트 모드와 같은 데이터입니다.';
  } else {
    banner.style.display = 'none';
  }

  if (mode === 'test') loadTestData();
  else if (fbDb) subscribe();
  else boot();
}

/* ── CSV ── */
function exportCsv() {
  const head = ['Name', 'Customer', 'Publication', 'Purpose', 'BU', 'Resource', 'Start', 'End', 'StartDate(raw)', 'ReleaseDate(raw)', 'TargetDate', 'Progress%'];
  const lines = [head.join(',')];
  visibleRows.forEach(({ p, d }) => {
    const cells = [
      p.name, p.customer, p.publication, p.purpose, buName(p), resourceList(p).join(' '),
      d.start ? fmt(d.start) : '', d.end ? fmt(d.end) : '',
      p.startDate || '', p.releaseDate || '', p.targetDate || '', progressPct(p),
    ];
    lines.push(cells.map(c => {
      const s = String(c == null ? '' : c);
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }).join(','));
  });
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'tw-timeline-' + fmt(today()) + '.csv';
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ── 필터 칩(BU · 담당자) ── */
function renderChips() {
  const bus = [...new Set(projects.map(buName))].sort();
  const res = [...new Set(projects.flatMap(resourceList))].sort();

  const build = (el, values, set, prefix) => {
    el.innerHTML = values.map(v =>
      '<button class="chip' + (set.has(v) ? ' on' : '') + '" data-v="' + esc(v) + '">' + prefix + esc(v) + '</button>'
    ).join('');
    el.querySelectorAll('.chip').forEach(btn => {
      btn.onclick = () => {
        const v = btn.dataset.v;
        if (set.has(v)) set.delete(v); else set.add(v);
        renderChips(); render();
      };
    });
  };
  build(document.getElementById('buChips'), bus, state.bu, '');
  build(document.getElementById('resChips'), res, state.res, '@');
}

/* ── UI 바인딩 ── */
function bindUi() {
  document.querySelectorAll('.mode-btn').forEach(b => { b.onclick = () => setMode(b.dataset.mode); });
  document.querySelectorAll('.zoom-btn').forEach(b => {
    b.onclick = () => {
      document.querySelectorAll('.zoom-btn').forEach(x => x.classList.toggle('active', x === b));
      state.zoom = b.dataset.zoom;
      render();
      scrollToToday();
    };
  });
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && drag) {
      drag = null;
      document.body.classList.remove('dragging');
      document.getElementById('dragHint').style.display = 'none';
      render();
    }
  });
}

/* render() 후 칩 목록도 갱신 — projects가 바뀔 때만 다시 그린다.
   첫 데이터가 도착한 직후에 한 번 '오늘' 위치로 스크롤한다(초기 렌더는 빈 목록이라 소용없음) */
let _chipSig = '', _didInitialScroll = false;
const _render = render;
render = function () {
  _render();
  const sig = projects.length + '|' + [...new Set(projects.map(buName))].join(',') + '|' + [...new Set(projects.flatMap(resourceList))].join(',');
  if (sig !== _chipSig) { _chipSig = sig; renderChips(); }
  if (!_didInitialScroll && projects.length) { _didInitialScroll = true; setTimeout(scrollToToday, 0); }
};

boot();
