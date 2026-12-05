"""
PPTX_Import 폴더의 .pptx 파일들을 읽어 TW Project Manager가 가져올 수 있는
JSON(import_ready.json)으로 변환한다.

배경: 브라우저(Chrome)가 사내 보안 소프트웨어(DLP)에 의해 .pptx 원본 파일을
직접 읽지 못하는 문제가 있어(File System Access API든 <input type=file>이든
동일하게 차단됨), 대신 이 파이썬 스크립트가 파일을 읽어 안전한 .json으로
변환해두고, 앱에서는 그 .json만 "PPTX Import" 버튼으로 불러온다.

사용법:
  1) PPTX_Import 폴더에 .pptx 파일을 넣는다 (여러 개 가능)
  2) 이 스크립트를 실행한다 (또는 Convert_PPTX_to_JSON.bat 더블클릭)
  3) 같은 폴더에 생성된 import_ready.json을 앱의 "PPTX Import" 버튼으로 선택

표 구조/색상 규칙은 index.html의 parsePptxToProjects()와 동일하게 맞춰져 있다.
(그 쪽 로직을 변경했다면 이 스크립트도 같이 수정할 것)
"""
import json
import re
import sys
import uuid
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from xml.etree import ElementTree as ET

if sys.stdout.encoding and sys.stdout.encoding.lower() != 'utf-8':
    sys.stdout.reconfigure(encoding='utf-8')

NS = {'a': 'http://schemas.openxmlformats.org/drawingml/2006/main'}

# index.html의 STAGES 상수와 동일 (e, n은 항상 false이므로 제외)
STAGES = [
    (1, ['a', 'b', 'c', 'd']),
    (2, ['f']),
    (3, ['g', 'h']),
    (4, ['i']),
    (5, ['j', 'k', 'l', 'm']),
]

DONE_COLORS = {'002060', '00205F', '1F3864'}
WIP_COLORS = {'ACCBF9', 'BDD7EE'}


def cell_bg(tc):
    tcPr = tc.find('a:tcPr', NS)
    if tcPr is None:
        return None
    fill = tcPr.find('a:solidFill/a:srgbClr', NS)
    if fill is not None:
        return fill.get('val')
    if tcPr.find('a:noFill', NS) is not None:
        return 'NOFILL'
    return None


def cell_text(tc):
    text = ''.join(t.text or '' for t in tc.findall('.//a:t', NS))
    return text.replace('\xa0', ' ')


def norm(s):
    return re.sub(r'\s+', ' ', (s or '')).strip()


def detect_columns(header_cells):
    col = {'name': -1, 'publication': -1, 'purpose': -1, 'progressStart': -1, 'targetDate': -1}
    for idx, (text, _bg) in enumerate(header_cells):
        t = text.strip()
        if col['name'] == -1 and t.startswith('Product'):
            col['name'] = idx
        elif col['publication'] == -1 and t.startswith('Publication'):
            col['publication'] = idx
        elif col['purpose'] == -1 and t.startswith('Purpose'):
            col['purpose'] = idx
        elif col['progressStart'] == -1 and t.startswith('Progress'):
            col['progressStart'] = idx
        elif col['targetDate'] == -1 and t.startswith('Target'):
            col['targetDate'] = idx
    return col


def parse_table_rows(xml_bytes):
    root = ET.fromstring(xml_bytes)
    tbl = root.find('.//a:tbl', NS)
    if tbl is None:
        return []
    rows = []
    for tr in tbl.findall('a:tr', NS):
        cells = [(cell_text(tc), cell_bg(tc)) for tc in tr.findall('a:tc', NS)]
        rows.append(cells)
    return rows


def rows_to_projects(rows, page_id):
    if len(rows) < 2:
        return []
    col = detect_columns(rows[0])
    if col['name'] == -1 or col['progressStart'] == -1 or col['targetDate'] == -1:
        return []

    out = []
    last_name, last_customer, last_is_new = '', '', False

    for r in range(1, len(rows)):
        cells = rows[r]
        raw_name = norm(cells[col['name']][0]) if col['name'] < len(cells) else ''

        if raw_name:
            m = re.search(r'\(([^)]*)\)', raw_name)
            customer = m.group(1).strip() if m else ''
            base = re.sub(r'\([^)]*\)', '', raw_name).strip()
            is_new = bool(re.search(r'\bNEW$', base))
            name = re.sub(r'\bNEW$', '', base).strip()
            last_name, last_customer, last_is_new = name, customer, is_new
        else:
            name, customer, is_new = last_name, last_customer, last_is_new
        if not name:
            continue

        publication = norm(cells[col['publication']][0]) if col['publication'] < len(cells) else ''
        purpose = norm(cells[col['purpose']][0]) if col['purpose'] != -1 and col['purpose'] < len(cells) else ''
        target_date = norm(cells[col['targetDate']][0]) if col['targetDate'] < len(cells) else ''

        pb_states = {}
        core_stages = []
        for s in range(1, 6):
            idx = col['progressStart'] + (s - 1)
            text, bg = cells[idx] if idx < len(cells) else ('', None)
            raw = text.strip()
            if bg in DONE_COLORS:
                state = 2
            elif bg in WIP_COLORS:
                state = 1
            else:
                state = 0
            pb_states[str(s)] = state
            if '*' in raw:
                core_stages.append(s)

        checks = {}
        for stage_num, items in STAGES:
            state = pb_states[str(stage_num)]
            for i, key in enumerate(items):
                checks[key] = 'pb' if state == 2 else ('pb' if state == 1 and i == 0 else False)
        checks['e'] = False
        checks['n'] = False

        proj = {
            'id': str(uuid.uuid4()),
            'name': name, 'customer': customer, 'publication': publication,
            'purpose': purpose, 'targetDate': target_date,
            'resource': '', 'bu': '', 'publicationType': '',
            'level': -1, 'pageId': page_id,
            'boardTypes': [], 'boardDates': {},
            'projectType': '', 'startDate': '', 'releaseDate': '',
            'checks': checks,
            'createdAt': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.') + f"{datetime.now().microsecond // 1000:03d}Z",
            'pbStates': pb_states, 'coreStages': core_stages,
        }
        if is_new:
            proj['isNew'] = True
        out.append(proj)
    return out


def convert_pptx(path: Path):
    projects = []
    with zipfile.ZipFile(path) as z:
        slide_names = sorted(
            (n for n in z.namelist() if re.fullmatch(r'ppt/slides/slide\d+\.xml', n)),
            key=lambda n: int(re.search(r'slide(\d+)\.xml', n).group(1))
        )
        for i, name in enumerate(slide_names):
            page_id = i + 1
            rows = parse_table_rows(z.read(name))
            projects.extend(rows_to_projects(rows, page_id))
    return projects


def main():
    folder = Path(__file__).parent / 'PPTX_Import'
    if not folder.exists():
        print(f'폴더를 찾을 수 없습니다: {folder}')
        sys.exit(1)

    pptx_files = sorted(folder.glob('*.pptx'))
    if not pptx_files:
        print(f'"{folder}" 안에 .pptx 파일이 없습니다.')
        sys.exit(1)

    all_projects = []
    for f in pptx_files:
        try:
            projs = convert_pptx(f)
            print(f'  {f.name}: {len(projs)}개 프로젝트')
            all_projects.extend(projs)
        except Exception as e:
            print(f'  {f.name}: 변환 실패 — {e}')

    out_path = folder / 'import_ready.json'
    out_path.write_text(json.dumps(all_projects, ensure_ascii=False, indent=2), encoding='utf-8')
    print(f'\n✓ 총 {len(all_projects)}개 프로젝트 → {out_path}')
    print('  앱의 "PPTX Import" 버튼으로 이 JSON 파일을 선택해서 가져오세요.')


if __name__ == '__main__':
    main()
