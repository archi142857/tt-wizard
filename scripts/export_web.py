"""웹 화면(web/)이 읽는 자료를 만든다: data/ → web/data/.

  python scripts/export_web.py
  python -m http.server 8000 -d web      # 그다음 브라우저에서 http://localhost:8000

출력 (화면과 알고리즘을 잇는 유일한 접점이라 형식을 바꾸면 web/js/ 도 같이 바꾼다)
  web/data/courses.json  과목 → 분반 → 수업(요일, 시작·끝 분, 동, 호실). 논문 과목은 뺀다
  web/data/campus.json   이동시간 행렬(평지 data/travel.csv, 경사 반영 data/travel_slope.csv: 둘 다 우리 경로), 건물 이름·좌표, 출발 후보, 갱신 시각,
                         바탕 지도의 간행심사 표시(data/map_review.json 이 있을 때만. docs/basemap.md)
  web/data/routes.json   지도에 그릴 경로 모양(data/route_paths.json 그대로. 없으면 화면이 직선으로 잇는다)
  web/data/basemap.json  바탕 지도(data/basemap.json 그대로. scripts/basemap.py 가 만든다. 형식은 docs/basemap.md)
  web/data/semesters.json, semesters/<학기>.json
                         학기 선택: 지난 학기 편람(data/history/<학기>.json, 이미 courses.json 형식)과 목록, 새 학기 둘의 편람을 받은 때(updated, 관리자 화면).
                         지금 학기는 courses.json. data/history/ 는 build_history.py(처음 한 번)와 sync.py(학기가 바뀔 때)가 채운다.
                         current 는 앱이 켤 때 여는 학기: 편람이 있는 가장 새 1학기나 2학기(update251)
  web/data/calendar.json 학기 기간·수업 없는 날(data/calendar/terms.json, 캘린더 파일 내보내기 web/js/ics.js, docs/calendar.md)
  web/data/requirements/ 졸업 요건 미리 보기·성적 계산(data/requirements/ 를 줄 바꿈 없이 그대로. 형식은 docs/requirements.md,
                         계산은 web/js/requirements.js). 과정 파일은 고른 과정만 화면이 받는다
  web/data/limits.json   수강 제한 알림: 지금 학기의 분반 규칙(data/limits/<학기>.json, sync.py 가 편람 비고에서 만든다) +
                         그 학기 수강신청 일정표(data/registration.json 의 줄 → 일차별 날짜·변경기간). 계산은 web/js/limits.js,
                         형식은 docs/limits.md. 지금 학기 규칙이 없으면 만들지 않는다
  web/data/notify.json   편람 알림(앱의 폰 알림, update109): 편람이 있는 학기 목록과 최근 30일의 분반 바뀜(data/changes/ 의 시간·강의실 바뀜과
                         빠진 분반, 글은 화면 꼴로). 앱이 가끔 받아 대표 시간표의 과목과 견준다(docs/app.md '폰 알림')
  web/data/policy.json   처리방침·이용약관 바뀜 알림 판(data/policy.json 꼴을 보고 그대로. 없으면 만들지 않는다. docs/app.md 3)
  web/data/credits.json  베타 테스터 닉네임 {"testers": [...]}. 저장소에는 두지 않고 배포 때 GitHub 비밀값에서 온다. 없으면 빈 목록
                         (docs/app.md '베타 테스터 닉네임')

배포(GitHub Actions)에서는 --stamp 를 더 붙여 web/index.html·intro/index.html·js/app.js·js/search-worker.js 가 부르는 스타일·스크립트 주소에
?v=<내용 해시> 를 붙인다. GitHub Pages 는 파일을 10분 동안 다시 묻지 않고 쓰게 해서, 주소가 그대로면 배포 직후 새로고침한
화면에 옛 스크립트가 붙는다(새 화면 + 옛 동작). 로컬에서는 붙이지 않는다(붙이면 그 파일들이 바뀐다).

표준 라이브러리만 쓴다(GitHub Actions 에서 따로 설치 없이 돈다).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import sys
import unicodedata
from pathlib import Path

import legal_pages
from common import console_safe, read_rows

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from ttwizard.models import Meeting, merge_duplicate_meetings, split_place  # noqa: E402

DATA = ROOT / "data"
OUT = ROOT / "web" / "data"
# 출발·도착 조건의 차례(화면에 이 차례로 나온다: 정문 · 기숙사 · 다른 건물). 기숙사 항목의 동은 화면이 처음 고르는 동이다.
# 같은 이름이 둘이면 자료에 있는 첫 것만 쓴다: 919A 가 없는 자료(data/sample)는 예전처럼 919 한 점
HOMES = [("GATE", "정문"), ("919A", "기숙사"), ("919", "기숙사")]
# 주요 거점(data/hubs.csv 의 travel = Y. 행정관 정류장 STOP60, 백엔드 update160): 이동시간 표에 있을 때만(fetch_osm_stops.py 로 좌표를
# 채우고 slope_travel.py 를 돌린 뒤) 기숙사 다음 차례로 출발·도착 후보가 된다. 이름은 hubs.csv 의 name
HUBS = "hubs.csv"
STAND_IN = {"71-1": "71"}  # 좌표가 없는 지점 → 지도에 대신 찍을 건물(slope_travel.ALIASES 와 같게. 71-1동은 이제 좌표가 있어 쓰이지 않는다)
SKIP_CLASSIFICATION = {"논문"}  # 논문연구 등: 수업 시간이 없어 시간표와 무관


# 호실 번호: 118, B102, 301A, 101-1, D-101(500동처럼 날개가 있는 동). 화면이 이런 글에만 '호'를 붙인다(web/js/timetables.js ROOM_NO 와 같다)
ROOM_NO = re.compile(r"(?:[A-Za-z]-)?[A-Za-z]?\d+[A-Za-z]?(?:-\d+)?[A-Za-z]?")


def _room_order(room: str) -> list:
    """'9' < '102' < '104-1': 글 속의 수를 수로 견준다"""
    return [int(x) if i % 2 else x for i, x in enumerate(re.split(r"(\d+)", room))]


def _room_ranges(rooms: list[str]) -> str:
    """['320', '102', '103', '104'] → '320, 102~104호'. 번호가 셋 넘게 이어지면 묶는다"""
    out: list[str] = []
    i = 0
    while i < len(rooms):
        j = i
        while j + 1 < len(rooms) and rooms[j].isdigit() and rooms[j + 1].isdigit() and int(rooms[j + 1]) == int(rooms[j]) + 1:
            j += 1
        out += [f"{rooms[i]}~{rooms[j]}"] if j - i >= 2 else rooms[i : j + 1]
        i = j + 1
    return ", ".join(out) + ("호" if ROOM_NO.fullmatch(rooms[-1]) else "")


def room_text(building: str, room: str) -> str:
    """수업의 강의실 원문 → 화면에서 '61동 ' 뒤에 오는 글(update237).
    한 곳이면 호실만: '38-B105(무선랜제공)' → 'B105', '2-104-1' → '104-1'('호'는 화면이 붙인다)
    여러 곳이면(merge_duplicate_meetings 가 '/'로 이은 것) 다 적는다: '320, 102~107호', 다른 동이면 '104-1호, 3동 107호'. 처음 적힌 곳만 앞에 두고 나머지는 번호 차례다.
    시각이 다르면 '321호, 105~107호(15:30~16:45)'. 검색은 이 글을 web/js/search.js placesOf 로 되읽는다"""
    spots: dict[tuple[str, str], list[str]] = {}
    for piece in (room or "").split("/"):
        when = re.search(r"\(\d\d:\d\d~\d\d:\d\d\)$", piece)
        b, r = split_place(piece)
        spots.setdefault((b or building, when[0] if when else ""), []).append(r)
    if sum(map(len, spots.values())) == 1:
        return next(iter(spots.values()))[0]
    out = []
    for (b, when), rooms in sorted(spots.items(), key=lambda x: x[0][0] != building):  # 이 수업의 동이 먼저(글이 그 동 뒤에 온다)
        rooms = [r for r in rooms if r]
        rooms = rooms[:1] + sorted(rooms[1:], key=_room_order) if not out else sorted(rooms, key=_room_order)
        text = " ".join(filter(None, ("" if b == building else f"{b}동", _room_ranges(rooms) if rooms else "")))
        if text:
            out.append(text + when)
    return ", ".join(out)


def export_courses(lectures: Path) -> dict:
    return courses_from_rows(json.loads(lectures.read_text(encoding="utf-8")))


def courses_from_rows(data: list[dict]) -> dict:
    """lectures.json 형식(분반 목록) → 웹 화면 courses.json 형식(과목 → 분반 → 수업)."""
    courses: dict[str, list] = {}
    for d in data:
        if d.get("classification", "") in SKIP_CLASSIFICATION:
            continue
        meetings = merge_duplicate_meetings(Meeting(**m) for m in d["meetings"])
        c = courses.get(d["course_id"])
        if c is None:
            c = courses[d["course_id"]] = [d["course_id"], d["course_name"], d.get("department", ""),
                                            d.get("credit", 0), d.get("classification", ""), d.get("program", ""), []]
        c[6].append([d["section_no"], d.get("instructor", ""), "" if d.get("status", "설강") == "설강" else d["status"],
                     [[m.day, m.start, m.end, m.building, room_text(m.building, m.room)] for m in meetings]])
    for c in courses.values():
        c[6].sort(key=lambda s: s[0])
    return {"fields": {"course": ["id", "name", "dept", "credit", "cls", "program", "sections"],
                       "section": ["no", "instructor", "status", "meetings"],
                       "meeting": ["day", "start", "end", "building", "room"]},
            "courses": sorted(courses.values(), key=lambda c: (c[1], c[0]))}


def read_travel(path: Path) -> dict[tuple[str, str], float]:
    return {(r["from"].strip(), r["to"].strip()): float(r["minutes"]) for r in read_rows(path)}


# 캠퍼스맵이 몇 동을 '관악 223동[우석경제관]' 꼴로 적는다. 화면(지도의 건물 이름, 건물 고르기의 '223동 …')에는 대괄호 안만 쓴다(update85, 11/3
# 사용자: 확대하면 건물 이름이 다 보이게 → 이름이 지도에 많이 나온다). 원본 목록(campus_buildings.csv 등)은 받은 그대로 둔다
CAMPUS_NAME = re.compile(r"^관악\s*[0-9A-Za-z-]+동\s*\[(.+)\]$")


def display_name(name: str) -> str:
    """건물 이름 → 화면에 쓰는 이름: 끝의 괄호 덧말을 빼고, '관악 N동[이름]' 은 대괄호 안만"""
    name = re.sub(r"\s*\(.*\)$", "", name.strip())
    m = CAMPUS_NAME.match(name)
    return m.group(1).strip() if m else name


# 지도 건물 이름을 두 줄로 나눌 자리(디자인 117판 '지도 건물 이름', 11/3). 화면은 폭 120px 를 넘는 이름을 가운데에 가까운 띄어쓰기에서 나누는데,
# 띄어쓰기가 없는 다섯 동은 여기 적은 자리("\n")에서 나눈다. campus.json buildings 의 넷째 값. 줄바꿈을 빼면 화면 이름(display_name)과 같아야
# 화면이 쓴다(이름이 바뀌어 어긋나면 넷째 값을 넣지 않고, tests/test_web.py 가 알린다). 말줄임·짧게 지은 이름은 쓰지 않는다
NAME_BREAKS = {
    "83": "인문사회계\n멀티미디어강의동",
    "84": "근대법학교육\n100주년기념관",
    "105-1": "창업보육센터및\n유전공학연구소",
    "312": "정밀기계연구소\n실험연구동",
    "314": "차세대자동차\n신기술연구소",
}


def export_campus(data: Path, slope_csv: Path | None = None) -> dict:
    """slope_csv: 경사 반영 표를 다른 파일에서(비교 실험 experiments.py --travel-slope. 없으면 data/travel_slope.csv)"""
    flat = read_travel(data / "travel.csv")
    slope = read_travel(Path(slope_csv) if slope_csv else data / "travel_slope.csv")
    ids = sorted({a for a, _ in flat} | {b for _, b in flat} | {a for a, _ in slope} | {b for _, b in slope},
                 key=lambda b: (not b[0].isdigit(), [int(x) if x.isdigit() else x for x in re.split(r"(\d+)", b)]))

    def dense(table):
        if not table:
            return None
        return [[0 if a == b else (round(table[(a, b)], 2) if (a, b) in table else None) for b in ids] for a in ids]

    # 이름은 캠퍼스맵 목록을 먼저, 좌표는 알고리즘이 쓰는 buildings.csv 를 가장 앞세운다(없는 쌍의 추정에 쓰는 좌표).
    # 마법 지도용 목록은 GATE 처럼 다른 데 없는 지점(근사 좌표)만, 기숙사 동 목록은 좌표는 캠퍼스맵에 없는 동(901동, 919A~D)만 채우고
    # 이름은 가장 앞선다(확인해 고친 이름: 캠퍼스맵은 학부생활관인 906동을 대학원 생활관으로 적는다)
    files = ["campus_buildings.csv", "buildings_elevation.csv", "buildings.csv", "buildings_for_magicmap.csv", HUBS, "dorm_buildings.csv"]
    names, coords = {}, {}
    for path in ["dorm_buildings.csv"] + files[:-1]:
        for r in read_rows(data / path):
            if r.get("name"):
                names.setdefault(r["building"].strip(), display_name(r["name"]))
    for path in reversed(files):  # 뒤에 읽는 쪽이 우선
        for r in read_rows(data / path):
            if r.get("lat") and r.get("lon"):
                coords[r["building"].strip()] = (round(float(r["lat"]), 6), round(float(r["lon"]), 6))
    for b, other in STAND_IN.items():
        if b not in coords and other in coords:
            coords[b] = coords[other]
    buildings = {b: [names.get(b, ""), *coords[b]] if b in coords else [names.get(b, ""), None, None]
                 for b in sorted(set(names) | set(coords) | set(ids))}
    for b, split in NAME_BREAKS.items():  # [이름, 위도, 경도, 두 줄로 나눈 이름]
        if b in buildings and split.replace("\n", "") == buildings[b][0]:
            buildings[b].append(split)
    state = json.loads((data / "sync_state.json").read_text(encoding="utf-8")) if (data / "sync_state.json").exists() else {}
    homes = {}
    for b, label in HOMES:
        if b in buildings:
            homes.setdefault(label, b)
    for r in read_rows(data / HUBS):
        b, label = r["building"].strip(), (r.get("name") or "").strip()
        if (r.get("travel") or "").strip().upper() == "Y" and label and b in ids:
            homes.setdefault(label, b)
    campus = {
        "ids": ids,
        "flat": dense(flat),
        "slope": dense(slope),
        "buildings": buildings,
        "homes": [[b, label] for label, b in homes.items()],
        # 기숙사 동 [동, 종류(학부·대학원·글로벌·가족·BK)]. ids 에 있으면 이동시간이 있다. 919 는 ids 에 없다: 919A~D 네 동이 대신하고,
        # 이 줄은 화면이 919 를 건물 번호로 그리지 않게 남긴다(캠퍼스맵 목록에는 919 한 점이 있다)
        "dorms": [[r["building"].strip(), (r.get("kind") or "").strip()] for r in read_rows(data / "dorm_buildings.csv")
                  if r["building"].strip() in buildings],
        "estimate": {"walk_kmh": 4.0, "detour": 1.35, "default_minutes": 15.0},  # ttwizard/travel.py 와 같은 값
        "meta": {"semester": state.get("lectures_semester") or state.get("semester", ""), "updated": state.get("last_fetch", "")},
    }
    review = map_review(data / "map_review.json")
    if review:
        campus["map_review"] = review
    return campus


def map_review(path: Path) -> dict[str, str] | None:
    """바탕 지도의 간행심사 표시(update199): 통지서의 간행연도 year, 심사기관 by, 심사한 날짜 on, 심사번호 no. 화면의 자료 출처와 크게 보는 지도에 나온다.
    코드가 아니라 자료로 두어 앱을 새로 내지 않고도 값을 넣는다(docs/basemap.md '간행심사 표시'). 파일이 없으면 None.
    빠지거나 꼴이 다른 값이 있으면 멈춘다(틀린 표시를 내보내지 않게)"""
    if not path.exists():
        return None
    raw = json.loads(path.read_text(encoding="utf-8"))
    got = {k: str(raw.get(k) or "").strip() for k in ("year", "by", "on", "no")}
    if not (re.fullmatch(r"\d{4}", got["year"]) and got["by"] and re.fullmatch(r"\d{4}년 \d{1,2}월 \d{1,2}일", got["on"]) and re.search(r"\d", got["no"])):
        raise SystemExit(f"{path.name}: year(2026), by, on(2026년 1월 2일), no 넷을 통지서대로 적는다")
    return got


TERMS = "1S2W"  # 1학기, 여름, 2학기, 겨울 순


def semester_key(label: str) -> tuple[int, int]:
    """'2026-2' → (2026, 2). 형식이 다르면 맨 뒤로."""
    m = re.fullmatch(r"(\d{4})-([12SW])", label or "")
    return (int(m.group(1)), TERMS.index(m.group(2))) if m else (-1, -1)


def current_semester(data: Path) -> str:
    """lectures.json 이 담고 있는 학기. 새 학기를 감지하고 아직 받기 전에는 state['semester'] 와 다를 수 있다."""
    path = data / "sync_state.json"
    state = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    return state.get("lectures_semester") or state.get("semester", "")


def export_semesters(data: Path, out: Path, current: str) -> list[list[str]]:
    """지난 학기(data/history/<학기>.json) → out/semesters/, 목록 → out/semesters.json. 최신 학기가 앞.
    updated: 새 학기 둘의 편람을 받은 때(지금 학기는 sync_state 의 last_fetch, 지난 학기는 그 파일에 적힌 때. 모르면 뺀다). 관리자 화면의 자료 카드가 쓴다(web/js/admin-status.js).
    목록의 current 는 편람이 있는 가장 새 1학기나 2학기다(디자인 253판, update251). 계절학기 편람은 학기 중에 나오고 과목이 적어서(2026년 겨울학기는 10월 14일, 176과목),
    그 학기로 열면 처음 켠 사람은 찾는 과목이 없고 수업을 듣는 사람은 켤 때마다 빈 시간표를 본다"""
    items = [[current, "courses.json"]]
    history = data / "history"
    for path in sorted(history.glob("*.json")) if history.exists() else []:
        label = path.stem
        if label == current or semester_key(label) == (-1, -1):
            continue
        (out / "semesters").mkdir(exist_ok=True)
        shutil.copyfile(path, out / "semesters" / path.name)
        items.append([label, f"semesters/{path.name}"])
    items.sort(key=lambda it: semester_key(it[0]), reverse=True)
    state = json.loads((data / "sync_state.json").read_text(encoding="utf-8")) if (data / "sync_state.json").exists() else {}
    updated = {label: state.get("last_fetch") if label == current else json.loads((history / f"{label}.json").read_text(encoding="utf-8")).get("meta", {}).get("updated")
               for label, _ in items[:2]}
    updated = {label: at for label, at in updated.items() if at}
    opens = next((label for label, _ in items if label[4:] in ("-1", "-2")), current)
    (out / "semesters.json").write_text(json.dumps({"current": opens, "list": items, **({"updated": updated} if updated else {})}, ensure_ascii=False,
                                                   separators=(",", ":")), encoding="utf-8")
    return items


WEB = ROOT / "web"
# 주소에 판(?v=)을 붙일 곳: 파일 → 그 안에서 부르는 주소
STAMP_REFS = {
    "index.html": ("style.css", "js/app.js"),
    "intro/index.html": ("../style.css", "../js/app.js"),  # 소개 페이지: app.js 는 부르지 않고 미리 받아만 둔다(시작하기를 누르면 바로 열리게)
    "js/app.js": ("./engine.js", "./search-worker.js", "./search.js", "./timetables.js", "./roadmap.js"),
    "js/search-worker.js": ("./engine.js",),
}
# 아직 안 부를 수도 있는 주소(0곳이면 건너뛴다): 탐색 워커·과목 검색(search.js)·저장한 시간표(timetables.js)는 화면이 붙이기 전까지 app.js 에 없다
STAMP_OPTIONAL = {("js/app.js", "./search-worker.js"), ("js/app.js", "./search.js"), ("js/app.js", "./timetables.js")}
STAMP_FILES = ("style.css", "js/app.js", "js/engine.js", "js/search-worker.js", "js/search.js", "js/timetables.js", "js/roadmap.js")  # 이 파일들 내용이 바뀌면 판이 바뀐다


def export_requirements(src: Path, out: Path, now: tuple[str, list] | None = None) -> tuple[int, int] | None:
    """졸업 요건 자료를 줄 바꿈 없이 옮긴다: index.json, common.json, course_map.json, ge_credits.json, ge_areas.json(교양 영역 과목 표, update128),
    lecture_lang.json(학기마다 외국어로 진행된 분반: 외국어진행강좌 줄, update135), offers.json(과목마다 편람 학년과 열린 학기: 로드맵, update171),
    tracks.json(과정마다 이수표준형태의 권장 학년과 학기: 로드맵, update172), certificates.json(교과인증과정, update287. 지난 1년에 안 열린 과목에 마지막 개설 학기를 붙인다), programs/<id>.json.
    course_map.json 에는 이름·번호가 바뀐 과목(same)·지금 이름(now)·더 안 열리는 과목(ended)을 지난 편람(src 옆 history/)과 지금 학기 편람(now: (학기, courses.json 의 과목 줄들))으로 그때그때 붙인다
    (update131, 250 same_courses.py). ge_areas.json 에는 표를 만든 뒤 처음 열린 교양 과목을 더한다(update250).
    과정 파일은 이미 나간 앱도 받아 읽으니 옛 계산 코드가 틀리게 셀 줄을 바꿔 적는다(update244 requirement_released.py).
    지금 학기의 해가 자료의 끝 학번보다 새로우면(새 해 1학기 편람이 열리고 그해 이수규정은 아직일 때) 새 학번도 가장 새 판으로 보게 한다(update252 next_entry.py).
    2027학번이 보이면 이론과 연습(실험)이 합쳐진 교양을 로드맵 자료와 영역 표에도 더한다(update254 merged_courses.py)"""
    import certificates  # 표준 라이브러리만
    import merged_courses  # 표준 라이브러리만
    import next_entry  # 표준 라이브러리만
    import requirement_released  # 표준 라이브러리만
    import same_courses  # 표준 라이브러리만

    if not (src / "index.json").exists():
        return None
    compact = {"ensure_ascii": False, "separators": (",", ":")}
    (out / "programs").mkdir(parents=True, exist_ok=True)
    past = same_courses.read_history(src.parent / "history", now)
    index = json.loads((src / "index.json").read_text(encoding="utf-8"))
    ahead = next_entry.gap(index["cohorts"], now and now[0])
    merged = (ahead or index["cohorts"])[1] >= merged_courses.FROM
    for name in ("index.json", "catalog.json", "common.json", "course_map.json", "ge_credits.json", "ge_areas.json", "lecture_lang.json", "offers.json",
                 "tracks.json", "certificates.json"):
        if (src / name).exists():
            data = json.loads((src / name).read_text(encoding="utf-8"))
            if name == "course_map.json":
                data = same_courses.enrich(data, src, past)
            if name == "ge_areas.json":
                data = same_courses.grow_areas(data, past[0])
            if name == "certificates.json":
                data = certificates.with_terms(data, past, json.loads((src / "offers.json").read_text(encoding="utf-8")) if (src / "offers.json").exists() else None)
            if merged and name == "ge_areas.json":
                data = merged_courses.areas(data)
            if merged and name == "offers.json":
                data = merged_courses.offers(data)
            if merged and name == "tracks.json":
                data = merged_courses.tracks(data, json.loads((src / "course_map.json").read_text(encoding="utf-8"))["rows"])
            if ahead and name in ("index.json", "catalog.json"):
                data = (next_entry.index_of if name == "index.json" else next_entry.catalog_of)(data, *ahead)
            (out / name).write_text(json.dumps(data, **compact), encoding="utf-8")
    files = sorted((src / "programs").glob("*.json"))
    for f in files:
        data = requirement_released.for_old_apps(json.loads(f.read_text(encoding="utf-8")))
        if ahead:
            data = next_entry.with_next(data, *ahead)
        (out / "programs" / f.name).write_text(json.dumps(data, **compact), encoding="utf-8")
    new = next_entry.files_of(ahead[1], index["checked_on"]) if ahead else {}  # 새로 생겨 요건이 아직 없는 학과(의학과 6년제)
    for pid, data in new.items():
        (out / "programs" / f"{pid}.json").write_text(json.dumps(data, **compact), encoding="utf-8")
    return len(index["programs"]) + len(new), len(files) + len(new)


def export_limits(data: Path, out: Path, term: str, calendar: Path | None = None) -> dict | None:
    """지금 학기 수강 제한 규칙 + 일정표 → web/data/limits.json(줄 바꿈 없이). 규칙이 없으면 옛 파일을 지우고 None"""
    import course_limits as cl  # 표준 라이브러리만 쓰는 쪽(엑셀을 읽는 함수는 부르지 않는다)

    src = data / "limits" / f"{term}.json"
    if not term or not src.exists():
        if out.exists():
            out.unlink()
        return None
    limits = json.loads(src.read_text(encoding="utf-8"))
    holidays: set[str] = set()
    if calendar and calendar.exists():
        for t in (json.loads(calendar.read_text(encoding="utf-8")).get("terms") or {}).values():
            holidays.update(d["date"] for d in t.get("no_class", []))
    reg_path = data / "registration.json"
    reg = json.loads(reg_path.read_text(encoding="utf-8")) if reg_path.exists() else {}
    t = (reg.get("terms") or {}).get(term)
    schedule = cl.schedule_of(t["rows"], holidays) if t else None
    if schedule is not None:
        schedule["collected"] = t.get("collected")
    limits["schedule"] = schedule
    limits["schedule_source"] = reg.get("source", "서울대학교 수강신청 사이트")
    limits["schedule_url"] = reg.get("url", cl.SITE)
    out.write_text(json.dumps(limits, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return limits


NOTIFY_DAYS = 30  # 편람 알림 자료에 남기는 바뀜(앱은 마지막으로 본 바뀜 뒤 것만 알린다)
NOTIFY_TERMS = 6  # 편람 알림 자료의 학기 목록(새 학기가 나왔는지 보는 데 쓴다)
DAY_KO = "월화수목금토일"
TERM_NAMES = {"1": "1학기", "S": "여름학기", "2": "2학기", "W": "겨울학기"}


def term_name(label: str) -> str:
    """'2027-1' → '2027년 1학기'(web/js/timetables.js termLabel 과 같다)"""
    y, _, k = str(label).partition("-")
    return f"{y}년 {TERM_NAMES[k]}" if k in TERM_NAMES else str(label)


def place_text(building: str, room: str) -> str:
    """화면 강의실 꼴(web/js/ics.js placeOf): 301동 118호, 호수가 글이면 '301동 강당', 여러 곳이면 '61동 320, 102~107호', 강의실이 없으면 '301동', 동도 없으면 """""
    if not building:
        return ""
    r = room_text(building, room)
    if not r:
        return f"{building}동"
    return f"{building}동 {r}호" if ROOM_NO.fullmatch(r) else f"{building}동 {r}"


def _hm(minute: int) -> str:
    return f"{minute // 60:02d}:{minute % 60:02d}"


def meetings_text(meetings: list, *, time: bool = True, place: bool = True) -> str:
    """편람 알림에 쓰는 글. 수업들 → '월수 10:30~11:45 83동 201호'. 같은 시각·같은 곳은 요일을 묶는다. time=False 면 곳만('83동 201호, 81동 101호').
    수업이 없으면 '시간 미정', 곳이 없으면 '강의실 미정'(앱이 이 글을 보고 '정해졌어요'라고 쓴다, BookNews). 폰 알림에는 가운뎃점을 쓰지 않는다(update220)"""
    if not time:
        places = []
        for m in meetings:
            p = place_text(m[3], m[4])
            if p and p not in places:
                places.append(p)
        return ", ".join(places) or "강의실 미정"
    if not meetings:
        return "시간 미정"
    groups: list[list] = []
    for day, start, end, building, room in sorted(meetings, key=lambda m: (m[1], m[2], m[0])):
        key = (start, end, place_text(building, room) if place else "")
        for g in groups:
            if g[0] == key:
                g[1].append(day)
                break
        else:
            groups.append([key, [day]])
    groups.sort(key=lambda g: (min(g[1]), g[0][0]))
    return ", ".join(f"{''.join(DAY_KO[d] for d in sorted(days))} {_hm(s)}~{_hm(e)}{' ' + p if p else ''}" for (s, e, p), days in groups)


def section_change(before: list, after: list) -> dict | None:
    """분반 하나의 수업 바뀜 → {what: 시간|강의실|시간과 강의실, now, was}. 화면에 보이는 곳·시각이 같으면(호실 표기만 바뀜) None"""
    times = lambda ms: sorted((m[0], m[1], m[2]) for m in ms)  # noqa: E731
    places = lambda ms: sorted({place_text(m[3], m[4]) for m in ms} - {""})  # noqa: E731  곳이 없는 수업은 곳 바뀜으로 치지 않는다
    t, p = times(before) != times(after), places(before) != places(after)
    if t and p:
        return {"what": "시간과 강의실", "now": meetings_text(after), "was": meetings_text(before)}
    if t:
        return {"what": "시간", "now": meetings_text(after, place=False), "was": meetings_text(before, place=False)}
    if p:
        return {"what": "강의실", "now": meetings_text(after, time=False), "was": meetings_text(before, time=False)}
    return None


def export_notify(data: Path, out: Path, semesters: list, today: str | None = None) -> dict:
    """편람 알림 자료 → web/data/notify.json(줄 바꿈 없이). 바뀜 파일의 학기는 파일 안 term(sync.py update109 부터), 없으면 같은 분의 stats.csv 줄"""
    from datetime import date, timedelta

    stats: dict[str, str] = {}
    stats_path = data / "stats.csv"
    if stats_path.exists():
        for row in read_rows(stats_path):
            ts = (row.get("timestamp") or "")[:16]
            if ts:
                stats[ts] = row.get("semester") or ""
    since = (date.fromisoformat(today) if today else date.today()) - timedelta(days=NOTIFY_DAYS)
    changes = []
    for f in sorted((data / "changes").glob("*.json")):
        m = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})", f.stem)
        if not m or date(int(m[1]), int(m[2]), int(m[3])) < since:
            continue
        d = json.loads(f.read_text(encoding="utf-8"))
        term = d.get("term") or stats.get(f"{m[1]}-{m[2]}-{m[3]}T{m[4]}:{m[5]}", "")
        if not term:
            continue
        sections = {}
        for u in d.get("updated") or []:
            if "meetings" in (u.get("fields") or []):
                c = section_change(u["before"]["meetings"], u["after"]["meetings"])
                if c:
                    sections[u["key"]] = c
        for key in d.get("deleted") or []:
            sections[key] = {"what": "빠짐"}
        if sections:
            changes.append({"id": f.stem, "term": term, "basis": f"수강편람 {int(m[2])}월 {int(m[3])}일 {m[4]}:{m[5]} 기준",
                            "sections": sections})
    terms = [{"id": label, "name": term_name(label)} for label, _ in semesters[:NOTIFY_TERMS] if label]
    notify = {"v": 1, "terms": terms, "changes": changes}
    out.write_text(json.dumps(notify, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return notify


FIREBASE_KEYS = ("apiKey", "authDomain", "projectId", "storageBucket", "messagingSenderId", "appId", "googleClientId", "googleIosClientId")


def _config_object(raw: str) -> str | None:
    """붙여 넣은 글에서 설정 객체 { … } 하나를 꺼낸다(콘솔 코드 조각 전체를 붙여도: import 줄·주석·initializeApp 줄은 버린다)"""
    text = re.sub(r"^\s*//.*$", "", raw, flags=re.M)  # 줄 주석(값 안의 https:// 는 줄 머리가 아니라 남는다)
    m = re.search(r"\bfirebaseConfig\s*=\s*", text)
    start = text.find("{", m.end() if m else 0)
    if start < 0 and re.search(r"\bapiKey\s*:", text):  # 중괄호 없이 '열쇠: 값' 줄만 붙였다(update113)
        lines = [ln.strip().rstrip(",") for ln in text.splitlines() if re.match(r"\s*[A-Za-z_]\w*\s*:\s*[\"']", ln)]
        return "{" + ",".join(lines) + "}" if lines else None
    depth = 0
    for i in range(max(start, 0), len(text)):
        if start < 0:
            break
        if text[i] == "{":
            depth += 1
        elif text[i] == "}":
            depth -= 1
            if depth == 0:
                return text[start:i + 1]
    return None


def config_problem(raw: str | None) -> str:
    """설정을 못 채운 까닭(값은 찍지 않는다: 글자 수와 찾은 열쇠 이름만, update113)"""
    if not raw or not raw.strip():
        return ("GitHub 변수 FIREBASE_WEB_CONFIG 가 비었다. Settings > Secrets and variables > Actions > Variables 탭의 Repository variables 에 넣는다"
                "(Environments 나 다른 저장소가 아니라)")
    found = [k for k in FIREBASE_KEYS if re.search(rf"\b{k}\b", raw)]
    return (f"변수는 있지만({len(raw.strip())}자) 읽지 못함 — 찾은 열쇠: {', '.join(found) or '없음'}. "
            "apiKey·projectId 가 든 '{ 열쇠: \"값\", … }' 꼴이어야 한다(docs/account.md)")


QUOTES = "\"'\u201c\u201d\u2018\u2019"


def config_by_keys(raw: str) -> dict:
    """아는 열쇠(FIREBASE_KEYS)마다 '열쇠: "값"' 을 하나씩 찾는다. 줄 사이 쉼표가 빠졌거나, 메모장·메신저가 따옴표를 둥근 따옴표로 바꿨어도 읽는다
    (사용자 11/14 17시 변수 390자에 열쇠는 다 있는데 JSON 으로 못 읽음, update114). 값에 따옴표·공백은 없다"""
    out = {}
    for k in FIREBASE_KEYS:
        m = re.search(rf"\b{k}\b[\"'\u201c\u201d\u2018\u2019]?\s*[:=]\s*[{QUOTES}]([^{QUOTES}\s]+)[{QUOTES}]", raw)
        if m:
            out[k] = m.group(1)
    return out


def write_firebase_config(raw: str | None, path: Path) -> bool:
    """로그인(update110): GitHub 변수 FIREBASE_WEB_CONFIG(JSON, 콘솔의 웹 앱 구성 + googleClientId)로 web/js/firebase-config.js 를 채운다.
    값이 없거나 깨졌으면 손대지 않는다(저장소의 null 그대로 → 로그인이 숨는다). 저장소에는 이 값을 넣지 않는다(사용자 규칙: 키는 저장소 밖).
    콘솔의 'const firebaseConfig = {…};' 를 그대로(코드 조각 전체도) 붙여도 되고, 앱 안 로그인용 googleClientId 는 중괄호 안에 한 줄로 넣는다.
    중괄호 밖에 두어도 '….apps.googleusercontent.com' 꼴이면 그 값을 쓴다(update111, 사용자 11/14 '값 2가 중괄호 안으로 들어가는 거임?').
    남기는 열쇠는 FIREBASE_KEYS 뿐이다(웹 클라이언트 보안 비밀번호 같은 다른 값은 버린다)"""
    if not raw or not raw.strip():
        return False
    cfg = None
    text = _config_object(raw)
    if text:
        try:
            cfg = json.loads(text)
        except json.JSONDecodeError:
            try:  # 따옴표 없는 열쇠(JS 꼴)·작은따옴표 값 → JSON
                js = re.sub(r",\s*}", "}", re.sub(r"([{,]\s*)([A-Za-z_]\w*)\s*:", r'\1"\2":', text))
                cfg = json.loads(re.sub(r"'([^'\"]*)'", r'"\1"', js))
            except json.JSONDecodeError:
                cfg = None
    if not isinstance(cfg, dict) or not cfg.get("apiKey") or not cfg.get("projectId"):
        cfg = config_by_keys(raw)  # 쉼표가 빠졌거나 둥근 따옴표(“ ”)여도 아는 열쇠의 값만 하나씩(update114)
    if not cfg.get("apiKey") or not cfg.get("projectId"):
        return False
    named = config_by_keys(raw)  # 중괄호 밖에 둔 것도 열쇠 이름이 있으면 그 값. 클라이언트 ID 가 웹 것과 아이폰 것 둘이라 꼴로만 찾으면 뒤바뀐다(update209)
    for k in ("googleClientId", "googleIosClientId"):
        if not cfg.get(k) and named.get(k):
            cfg[k] = named[k]
    if not cfg.get("googleClientId"):
        ids = [i for i in re.findall(r"\b(\d+-[0-9a-z]+\.apps\.googleusercontent\.com)\b", raw) if i != cfg.get("googleIosClientId")]
        if ids:
            cfg["googleClientId"] = ids[0]
    keep = {k: str(cfg[k]) for k in FIREBASE_KEYS if cfg.get(k)}
    path.write_text("// 배포 때 export_web.py 가 GitHub 변수 FIREBASE_WEB_CONFIG 로 쓴 파일(저장소에는 null)\n"
                    f"export default {json.dumps(keep, ensure_ascii=False)};\n", encoding="utf-8")
    return True


def export_calendar(src: Path, out: Path) -> int | None:
    """학기 기간·수업 없는 날(data/calendar/terms.json) → web/data/calendar.json(줄 바꿈 없이). 학기 수를 돌려준다"""
    if not src.exists():
        return None
    data = json.loads(src.read_text(encoding="utf-8"))
    out.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return len(data.get("terms") or {})


POLICY_DOCS = ("privacy", "terms")  # 바뀜 알림이 다루는 문서(web/privacy/, web/terms/)
POLICY_KEYS = {"next", "posted", "markTo", "docs", "sameDay"}  # 한 판의 열쇠. 맨 위 판에는 past(앞서 시행된 판들)도 둘 수 있다
POLICY_NOTICE_DAYS = 7  # 처리방침 17절·이용약관: 바꾸면 시행일 7일 전에 앱 안과 페이지에 알린다


def check_policy(data) -> str | None:
    """바뀜 알림 판의 꼴이 틀린 곳(맞으면 None). 프론트엔드 ui163 이 받는 꼴과 같다: 날짜는 한국 시각 'YYYY-MM-DD' 글자,
    posted(올린 날) + 7일 <= next(시행일) <= markTo(정보 줄 값 끝 날), docs 는 privacy·terms 가운데 바뀌는 것(빼면 둘 다).
    past(update182, 없어도 된다)는 앞서 시행된 판들로 꼴이 같고 시행일 차례다. 정보 두 줄이 '지금 시행 중인 판의 시행일'을 보이는데, 이 판이 시행되기 전이거나
    이 판에서 바뀌지 않은 문서의 날짜는 여기에 있다. 옛 앱은 모르는 열쇠라 그냥 지나친다.
    sameDay(update182)는 올린 날 바로 시행한 판에만 true 로 둔다(posted = next, 7일을 보지 않는다): 처리방침 제17조① 단서의 '새로운 기능을 켜는 이용자에게만 적용되는 내용'을
    그 기능을 켜는 화면에 방침 링크를 두어 알린 때만이다. 알림 기간이 없어 바뀜 알림은 뜨지 않고 정보 두 줄의 날짜만 바뀐다"""
    if not isinstance(data, dict):
        return "객체가 아니다"
    past = data.get("past", [])
    if "past" in data and not (isinstance(past, list) and past):
        return f"past 는 앞서 시행된 판의 목록이어야 한다: {past!r}"
    for i, note in enumerate(past):
        problem = _check_policy_note(note)
        if problem:
            return f"past 의 {i + 1}번째 판: {problem}"
    problem = _check_policy_note({k: v for k, v in data.items() if k != "past"})
    if problem:
        return problem
    order = [note["next"] for note in (*past, data)]
    if order != sorted(set(order)):
        return f"past 는 시행일 차례이고 모두 이 판보다 앞이어야 한다: {order}"
    return None


def policy_days(data) -> dict:
    """문서마다 마지막으로 바뀐 판의 시행일. 어느 판에도 없으면 빠진다"""
    return {doc: note["next"] for note in (*data.get("past", []), data) for doc in note.get("docs", POLICY_DOCS)}


def _check_policy_note(data) -> str | None:
    """판 하나의 꼴이 틀린 곳(맞으면 None)"""
    from datetime import date, timedelta

    if not isinstance(data, dict):
        return "객체가 아니다"
    if set(data) - POLICY_KEYS or not {"next", "posted", "markTo"} <= set(data):
        return f"열쇠는 next·posted·markTo(와 docs, sameDay)여야 한다: {sorted(data)}"
    days = {}
    for key in ("posted", "next", "markTo"):
        v = data[key]
        if not (isinstance(v, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", v)):
            return f"{key} 가 'YYYY-MM-DD' 글자가 아니다: {v!r}"
        try:
            days[key] = date.fromisoformat(v)
        except ValueError:
            return f"{key} 가 없는 날이다: {v}"
    if "sameDay" in data:
        if data["sameDay"] is not True or days["next"] != days["posted"]:
            return f"sameDay 는 올린 날 바로 시행한 판에만 true 로 둔다: 올린 날 {data['posted']}, 시행일 {data['next']}"
    elif days["next"] - days["posted"] < timedelta(days=POLICY_NOTICE_DAYS):
        return f"올린 날({data['posted']})에서 시행일({data['next']})까지 {POLICY_NOTICE_DAYS}일이 안 된다"
    if days["markTo"] < days["next"]:
        return f"markTo({data['markTo']})가 시행일({data['next']})보다 앞이다"
    if "docs" in data:
        docs = data["docs"]
        if not (isinstance(docs, list) and docs and len(set(docs)) == len(docs) and set(docs) <= set(POLICY_DOCS)):
            return f"docs 는 {list(POLICY_DOCS)} 가운데 하나 이상(겹침 없이)이어야 한다: {docs!r}"
    return None


def export_policy(src: Path, out: Path, pages: dict | None = None) -> dict | None:
    """처리방침·이용약관 바뀜 알림 판(data/policy.json) → web/data/policy.json(줄 바꿈 없이). 앱이 켤 때 한 번 받아 알림 제목·[보기]·
    정보 두 줄 값을 이 판으로 한다(프론트엔드 ui163). 자료가 없으면 만들지 않는다(받는 쪽은 404 면 앱에 적힌 11/30 판을 쓴다).
    꼴이 틀리면 배포를 멈춘다: 받는 쪽은 틀린 파일을 버리고 적힌 판을 써서, 새 판 알림이 소리 없이 안 나가기 때문.
    pages(페이지의 시행일, legal_pages.days())를 주면 문서마다 마지막 시행일도 견준다(update258, 법무 12/26): 이 판에서 바뀌지 않은 문서를 past 에 옮기지 않으면
    정보 화면의 날짜와 그 뒤에 가입한 사람의 동의 기록이 앞 판으로 돌아간다"""
    if not src.exists():
        return None
    data = json.loads(src.read_text(encoding="utf-8"))
    problem = check_policy(data)
    if not problem and pages and policy_days(data) != pages:
        problem = f"문서의 시행일이 페이지와 다르다. 이 판에서 바뀌지 않은 문서는 past 의 마지막 판에 있어야 한다: 여기는 {policy_days(data)}, 페이지는 {pages}"
    if problem:
        raise SystemExit(f"{src}: {problem}")
    out.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return data


CREDIT_MAX = 12  # 베타 테스터 닉네임의 글자 수(닉네임 설문과 같게, 띄어쓰기 포함)


def credits_from(raw: str | None) -> tuple[list[str], list[int]]:
    """베타 테스터 닉네임(한 줄에 하나) → (보일 이름, 넣지 않은 줄 번호). 적힌 차례대로, 같은 이름은 한 번만.

    누구나 받는 파일이 되므로 닉네임으로 보이지 않는 줄은 넣지 않는다: @ 이 든 줄(이메일), 숫자가 여덟 자 이상인 줄(전화번호나 학번),
    CREDIT_MAX 자를 넘는 줄(메모). 보이지 않는 글자(줄 앞 BOM, 글 방향 바꾸기)는 빼고 본다"""
    names: list[str] = []
    skipped: list[int] = []
    for no, line in enumerate((raw or "").splitlines(), 1):
        line = unicodedata.normalize("NFC", line)  # 맥에서 복사하면 자모가 풀려 글자 수가 늘어난다
        name = " ".join("".join(c for c in line if c.isspace() or unicodedata.category(c) not in ("Cc", "Cf", "Cs")).split())
        if "@" in name or sum(c.isdigit() for c in name) >= 8 or len(name) > CREDIT_MAX:
            skipped.append(no)
        elif name and name not in names:
            names.append(name)
    return names, skipped


def export_credits(raw: str | None, out: Path) -> tuple[list[str], list[int]]:
    """닉네임 → web/data/credits.json. 비밀값이 없어도(로컬, 아직 넣기 전) 빈 목록을 쓴다: 화면이 없는 파일을 받으러 가지 않게.
    잘못 적은 줄이 있어도 배포를 멈추지 않는다"""
    names, skipped = credits_from(raw)
    out.write_text(json.dumps({"testers": names}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return names, skipped


def stamp_assets(web: Path = WEB) -> str:
    """index.html·intro/index.html·app.js·search-worker.js 가 부르는 스타일·스크립트 주소에 ?v=<STAMP_FILES 내용 해시 8자리> 를 붙인다.

    여러 번 해도 같다(이미 붙은 ?v= 는 빼고 해시한 뒤 바꿔 쓴다). 줄바꿈은 건드리지 않는다. 판을 돌려준다.
    """
    h = hashlib.sha256()
    for name in STAMP_FILES:
        h.update(re.sub(rb"\?v=[0-9a-f]+", b"", (web / name).read_bytes()))
    v = h.hexdigest()[:8]
    for name, refs in STAMP_REFS.items():
        path = web / name
        text = path.read_bytes().decode("utf-8")
        for ref in refs:
            text, n = re.subn(rf'(["\']){re.escape(ref)}(?:\?v=[0-9a-f]+)?\1', rf"\g<1>{ref}?v={v}\g<1>", text)
            if n != 1 and not (n == 0 and (name, ref) in STAMP_OPTIONAL):
                raise SystemExit(f"{path}: '{ref}' 을 부르는 곳이 {n}곳이다(한 곳이어야 판을 붙인다)")
        path.write_bytes(text.encode("utf-8"))
    return v


def main(argv: list[str] | None = None) -> int:
    console_safe()
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=str(DATA))
    ap.add_argument("-o", "--output", default=str(OUT))
    ap.add_argument("--requirements", default=str(DATA / "requirements"), help="졸업 요건 자료 폴더(없으면 건너뛴다)")
    ap.add_argument("--calendar", default=str(DATA / "calendar" / "terms.json"), help="학기 기간 자료(없으면 건너뛴다)")
    ap.add_argument("--stamp", action="store_true",
                    help="배포용: web/index.html·intro/index.html·js/*.js 의 스타일·스크립트 주소에 ?v=<내용 해시> 를 붙인다(파일이 바뀐다)")
    args = ap.parse_args(argv)
    data, out = Path(args.data), Path(args.output)
    out.mkdir(parents=True, exist_ok=True)

    courses = export_courses(data / "lectures.json")
    campus = export_campus(data)
    courses["meta"] = campus["meta"]
    compact = {"ensure_ascii": False, "separators": (",", ":")}
    (out / "courses.json").write_text(json.dumps(courses, **compact), encoding="utf-8")
    (out / "campus.json").write_text(json.dumps(campus, **compact), encoding="utf-8")
    routes = data / "route_paths.json"
    if routes.exists():
        shutil.copyfile(routes, out / "routes.json")
    else:
        (out / "routes.json").write_text('{"ids":[],"paths":{}}', encoding="utf-8")
    basemap = data / "basemap.json"
    if basemap.exists():
        shutil.copyfile(basemap, out / "basemap.json")
    semesters = export_semesters(data, out, campus["meta"]["semester"])
    reqs = export_requirements(Path(args.requirements), out / "requirements", (campus["meta"]["semester"], courses["courses"]))
    terms = export_calendar(Path(args.calendar), out / "calendar.json")
    limits = export_limits(data, out / "limits.json", campus["meta"]["semester"], Path(args.calendar))
    notify = export_notify(data, out / "notify.json", semesters)
    policy = export_policy(data / "policy.json", out / "policy.json", legal_pages.days())
    testers, skipped = export_credits(os.environ.get("TESTER_NICKNAMES"), out / "credits.json")
    raw_config = os.environ.get("FIREBASE_WEB_CONFIG") or os.environ.get("FIREBASE_WEB_CONFIG_SECRET")  # 변수(Variables)가 먼저, 비밀값(Secrets)에 넣었어도(update113)
    firebase = write_firebase_config(raw_config, WEB / "js" / "firebase-config.js")

    n_sec = sum(len(c[6]) for c in courses["courses"])
    print(f"저장: {out}")
    print(f"  courses.json  과목 {len(courses['courses']):,}개 · 분반 {n_sec:,}개"
          f" ({(out / 'courses.json').stat().st_size / 1e6:.2f} MB)")
    print(f"  campus.json   지점 {len(campus['ids'])}개 · 평지 {'있음' if campus['flat'] else '없음'}"
          f" · 경사 반영 {'있음' if campus['slope'] else '없음'} · 건물 {len(campus['buildings'])}개"
          f" · 지도 심사 표시 {campus['map_review']['no'] if 'map_review' in campus else '없음'}")
    print(f"  routes.json   {'data/route_paths.json 복사' if routes.exists() else '없음 → 직선으로 표시'}")
    print(f"  basemap.json  {f'data/basemap.json 복사 ({basemap.stat().st_size / 1e3:.0f} KB)' if basemap.exists() else '없음'}")
    print(f"  semesters.json 학기 {len(semesters)}개 ({semesters[0][0] or '학기 모름'}"
          f"{' ~ ' + semesters[-1][0] if len(semesters) > 1 else ''})")
    print(f"  requirements/  {f'과정 목록 {reqs[0]}개 · 과정 파일 {reqs[1]}개' if reqs else '없음'}")
    print(f"  calendar.json  {f'학기 {terms}개' if terms else '없음'}")
    if limits:
        c = limits.get("counts", {})
        sched = limits.get("schedule") or {}
        print(f"  limits.json    {limits['term']} 규칙 {c.get('rule', 0)} · 기호만 {c.get('mark', 0)} · 원문 {c.get('note', 0)}"
              f" · 일정표 {'일차 ' + str(len(sched.get('days', {}))) + '일' if sched.get('days') else '없음'}"
              f"{' · 변경기간 ' + '~'.join(sched['change']) if sched.get('change') else ''}")
    else:
        print("  limits.json    없음(지금 학기 규칙이 없다)")
    if firebase:  # 값은 찍지 않는다(어느 열쇠가 들었는지만)
        has = json.loads((WEB / "js" / "firebase-config.js").read_text(encoding="utf-8").split("export default ", 1)[1].rstrip().rstrip(";"))
        print(f"  firebase-config.js GitHub 변수로 채움 (앱 안 로그인 googleClientId {'있음' if has.get('googleClientId') else '없음: 앱에서는 로그인이 안 된다'})")
    else:
        print(f"  firebase-config.js 그대로(로그인 숨김: {config_problem(raw_config)})")
    print(f"  notify.json    학기 {len(notify['terms'])}개 · 바뀜 {len(notify['changes'])}번(최근 {NOTIFY_DAYS}일)")
    if policy:
        docs = ", ".join(policy.get("docs", POLICY_DOCS))
        print(f"  policy.json    시행일 {policy['next']} · 올린 날 {policy['posted']} · 정보 줄 값 {policy['markTo']}까지 · {docs}")
    else:
        print("  policy.json    없음(앱에 적힌 판)")
    print(f"  credits.json   베타 테스터 닉네임 {len(testers)}개")  # 이름은 찍지 않는다(배포 기록은 누구나 본다)
    if skipped:
        print(f"::warning::TESTER_NICKNAMES 의 {', '.join(map(str, skipped))}번째 줄은 넣지 않았다"
              f"(이메일, 전화번호나 학번, {CREDIT_MAX}자를 넘는 글)")
    if args.stamp:
        print(f"  화면 파일 주소에 판 ?v={stamp_assets()} 를 붙임 (index.html, intro/index.html, js/app.js, js/search-worker.js)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
