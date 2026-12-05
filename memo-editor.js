/* 메모 리치 에디터 — index.html의 사이드 노트(notesEditor)·플로팅 메모(memoModalEditor),
   그리고 보드(activity-update/tracker, pMemoEditor)가 전부 이 파일을 그대로 불러와 쓴다.
   데이터를 어디서 읽고 쓰는지만 페이지마다 다르므로, 그 부분만 아래 형태로 넘겨받는다:
     window.MemoDataAdapter = {
       load(pid)        → 저장된 HTML 문자열을 돌려준다
       save(pid, html)  → 저장한다 (반환값은 기다리지 않는다)
       onSaved(pid, html) → 저장 직후 화면 쪽 후처리 (있을 때만, 생략 가능)
     }
*/

(function () {
  if (document.getElementById('neStyle')) return;
  const s = document.createElement('style');
  s.id = 'neStyle';
  s.textContent = `
    .ne-btn { background:none; border:1px solid transparent; border-radius:4px;
      padding:4px 7px; cursor:pointer; font-family:inherit; font-size:13px;
      color:var(--text-secondary); transition:background 0.1s,color 0.1s,border-color 0.1s;
      display:inline-flex;align-items:center;justify-content:center;min-width:26px;height:26px; }
    .ne-btn:hover { background:var(--accent-light); border-color:var(--border); color:var(--accent); }
    .ne-btn.ne-color { width:18px;height:18px;min-width:18px;border-radius:50%;
      background:var(--nc,#eee);border:1.5px solid transparent;padding:0;margin:0 2px; }
    .ne-btn.ne-color:hover { border-color:#888;transform:scale(1.2); }
    .ne-btn[title="전체 지우기"]:hover { background:var(--red-light,#fee2e2); color:var(--red,#ef4444); }
    #notesEditor h3, #memoModalEditor h3, #pMemoEditor h3 { font-size:15px; font-weight:600; margin:10px 0 4px; color:var(--text-primary); }
    #notesEditor p, #memoModalEditor p, #pMemoEditor p { margin:2px 0; }
    #notesEditor ul, #notesEditor ol, #memoModalEditor ul, #memoModalEditor ol, #pMemoEditor ul, #pMemoEditor ol { margin:4px 0 4px 20px; }
    #notesEditor .note-entry-header, #memoModalEditor .note-entry-header, #pMemoEditor .note-entry-header {
      display:flex; align-items:center; gap:7px; margin:12px 0 4px;
      padding:5px 10px; background:var(--surface-2); border-radius:6px;
    }
    #notesEditor .note-entry-header:first-child, #memoModalEditor .note-entry-header:first-child, #pMemoEditor .note-entry-header:first-child { margin-top:0; }
    #notesEditor .note-entry-header button:hover, #memoModalEditor .note-entry-header button:hover, #pMemoEditor .note-entry-header button:hover { background:var(--red-light,#fee2e2); color:var(--red,#ef4444); }
  `;
  document.head.appendChild(s);
})();

function _meEsc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function nfmt(cmd, val, editorId) {
  document.getElementById(editorId || 'notesEditor')?.focus();
  document.execCommand(cmd, false, val || null);
}

// 노트 안에 "+ 새 항목"으로 넣은 contenteditable=false 블록(이니셜+날짜)을 Backspace/Delete로
// 못 지우는 문제 두 가지를 처리한다.
// 1) 그 블록이 포함된 범위가 선택된 상태 — execCommand('delete')가 조용히 실패하므로
//    Range.deleteContents()로 직접 지운다.
// 2) 커서만 있고(선택 범위 없음) 그 블록 바로 앞/뒤에 커서가 있는 상태 — contenteditable=false
//    블록은 일반 문자 취급이 안 돼서 브라우저 기본 삭제가 아무 것도 못 지우는 경우가 있어,
//    그 블록을 직접 찾아서 제거한다.
function handleNoteEditorDeleteKey(e) {
  if (e.key !== 'Backspace' && e.key !== 'Delete') return;
  const editor = e.currentTarget;
  const sel = window.getSelection();
  if (!sel.rangeCount) return;
  const range = sel.getRangeAt(0);
  if (!editor.contains(range.commonAncestorContainer)) return;

  if (!sel.isCollapsed) {
    e.preventDefault();
    range.deleteContents();
    sel.removeAllRanges();
    sel.addRange(range);
    return;
  }

  const dir = e.key === 'Backspace' ? -1 : 1;
  const header = findAdjacentNoteHeader(editor, range, dir);
  if (header) {
    e.preventDefault();
    header.remove();
  }
}

// range가 collapse된 지점이 editor 직계 자식 블록의 맨 앞(dir=-1)/맨 뒤(dir=1) 경계에 있고,
// 그 방향의 형제 블록이 note-entry-header이면 그 요소를 반환한다.
function findAdjacentNoteHeader(editor, range, dir) {
  let block = range.startContainer;
  while (block && block !== editor && block.parentNode !== editor) block = block.parentNode;
  if (!block || block === editor || !editor.contains(block)) return null;

  const edgeRange = document.createRange();
  edgeRange.selectNodeContents(block);
  edgeRange.collapse(dir === -1);
  const atEdge = range.compareBoundaryPoints(
    dir === -1 ? Range.START_TO_START : Range.END_TO_END, edgeRange
  ) === 0;
  if (!atEdge) return null;

  const candidate = dir === -1 ? block.previousElementSibling : block.nextElementSibling;
  return (candidate && candidate.classList && candidate.classList.contains('note-entry-header'))
    ? candidate : null;
}

function insertNoteEntry(pid, initials, color, editorId) {
  const editor = document.getElementById(editorId || 'notesEditor');
  if (!editor) return;
  const today = new Date();
  const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  // 커서가 이미 이 에디터 안에 있으면 그 위치에 바로 삽입(연결)하고, 밖에 있었을 때만(처음 클릭 등) 맨 끝으로
  const sel = window.getSelection();
  let cursorInEditor = false;
  if (sel.rangeCount > 0) {
    cursorInEditor = editor.contains(sel.getRangeAt(0).commonAncestorContainer);
  }
  editor.focus();
  if (!cursorInEditor) {
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  }
  document.execCommand('insertHTML', false,
    `<div class="note-entry-header" style="--entry-color:${color};" contenteditable="false">
      <span style="width:22px;height:22px;border-radius:50%;background:${color};color:white;
        font-size:10px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;">
        ${_meEsc(initials.slice(0, 2))}</span>
      <input type="date" value="${dateStr}"
        onchange="void 0"
        style="flex-shrink:0;min-width:0;width:118px;border:none;background:transparent;font-size:12px;color:var(--text-muted);
          font-family:inherit;cursor:pointer;outline:none;"
        contenteditable="false" />
      <button type="button" class="note-entry-delete-btn" onclick="removeNoteEntry(this,'${pid}','${editorId || 'notesEditor'}')" title="이 항목 삭제"
        style="flex-shrink:0;margin-left:auto;background:var(--surface);border:1px solid var(--border);color:var(--text-secondary);cursor:pointer;
          font-size:14px;font-weight:700;line-height:1;width:22px;height:22px;border-radius:50%;padding:0;">×</button>
    </div><p>　</p>`
  );
  saveChecklistNotes(pid, editorId);
}

// 이 × 버튼이 생기기 전에 저장된 예전 항목(이니셜+날짜만 있고 버튼이 없는 것)에도
// 화면에 표시될 때 자동으로 버튼을 붙여준다 (저장된 데이터 자체는 안 건드리고, 지우면 그때 갱신됨).
function ensureNoteEntryDeleteButtons(editor, pid, editorId) {
  if (!editor) return;
  editor.querySelectorAll('.note-entry-header').forEach(header => {
    if (header.querySelector('.note-entry-delete-btn')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'note-entry-delete-btn';
    btn.title = '이 항목 삭제';
    btn.textContent = '×';
    btn.style.cssText = 'flex-shrink:0;margin-left:auto;background:var(--surface);border:1px solid var(--border);color:var(--text-secondary);cursor:pointer;font-size:14px;font-weight:700;line-height:1;width:22px;height:22px;border-radius:50%;padding:0;';
    btn.addEventListener('click', () => removeNoteEntry(btn, pid, editorId));
    header.appendChild(btn);
  });
}

function removeNoteEntry(btn, pid, editorId) {
  const header = btn.closest('.note-entry-header');
  if (!header) return;
  header.remove();
  saveChecklistNotes(pid, editorId);
}

// 텍스트와 "+"로 넣은 항목(이니셜+날짜)을 모두 한 번에 지운다.
function clearNoteEditor(pid, editorId) {
  const editor = document.getElementById(editorId || 'notesEditor');
  if (!editor) return;
  if (!editor.textContent.trim() && !editor.querySelector('.note-entry-header')) return; // 이미 비어있으면 확인창 생략
  if (!confirm('메모 내용을 모두 지우시겠습니까?\n이 작업은 되돌릴 수 없습니다.')) return;
  editor.innerHTML = '';
  saveChecklistNotes(pid, editorId);
}

// 저장은 페이지가 올려둔 window.MemoDataAdapter에 맡긴다 — 어디서 편집하든 같은 함수를 거치므로,
// 같은 pid를 보여주고 있는 다른 에디터(사이드 ↔ 플로팅 ↔ 보드)도 바로 맞춰 둔다.
function saveChecklistNotes(pid, editorId) {
  const editor = document.getElementById(editorId || 'notesEditor');
  if (!editor) return;
  const adapter = window.MemoDataAdapter;
  if (!adapter) return;
  const newVal = editor.innerHTML;
  if ((adapter.load(pid) || '') === newVal) return;
  adapter.save(pid, newVal);
  ['notesEditor', 'memoModalEditor', 'pMemoEditor'].forEach(id => {
    if (id === (editorId || 'notesEditor')) return;
    const other = document.getElementById(id);
    if (other && other.dataset.pid === pid) other.innerHTML = newVal;
  });
  if (adapter.onSaved) adapter.onSaved(pid, newVal);
}
