"""자료보다 새로운 학번이 볼 판(update252). export_web.py 가 졸업 요건 자료를 웹으로 옮길 때 부른다. 표준 라이브러리만 쓴다.

새 해 1학기 편람이 열리는 날(1월 중순)부터 앱의 학번 목록에 새 학번이 나온다. 그 학번의 이수규정은 그 뒤에야 다 나와서 요건 자료는 아직 지난해 학번까지다.
그대로 두면 새 학번을 고른 사람에게는 학과가 하나도 안 나오고 졸업 요건과 로드맵이 빈다. 그래서 지금 학기의 해가 자료의 끝 학번(index.json 의 cohorts)보다 새로우면,
지금도 있는 과정마다 가장 새 판을 한 벌 더 두어 새 학번도 그 판으로 계산한다. 자료에 새 학번이 들어오면 저절로 빠진다.

  - index.json, catalog.json, 과정 파일: cohorts 와 exists_for 의 끝을 새 학번으로
  - 과정의 versions 맨 끝에 가장 새 판을 옮긴 판: entry_years ["", 새 학번], known [그 판의 학번]. 화면의 판 이름은 known 으로 '2025~2026학번 규정'이다(requirements.js versionLabel).
    앞 칸이 빈 글인 것은 이미 나간 앱 때문이다. 판은 앞에서부터 찾아서 옛 학번은 제 판을 그대로 쓰고, 옛 학번이 더 새 판을 고르는 칸(versionChoices)에도 끼지 않는다
  - 그 판의 줄 하나(NOTICE): 규정이 아직 없다는 말. 새 학번의 주전공에만 나온다. 이미 나간 앱은 교양 줄(type ge)만 공통 묶음에 그려서 교양으로 적고,
    지금 엔진이 읽을 종류는 latest 에 둔다(requirement_released.py 와 같은 꼴)
  - 2027학번부터는 이론과 연습(실험)이 합쳐진 교양을 들으니(update254 merged_courses.py) 그 판의 옛 과목을 합친 과목으로 바꾼다
  - 정말 끝난 과정(ENDED)은 열지 않고, 새로 생겨 요건이 아직 없는 과정(ADDED)은 판 없이 더한다. 새 학번의 규정이 벌써 나온 과정(READY)은 빌려 온 판이 아니라 그 학번의 판이다
선발 연도로 판을 고르고 있던 학번을 모르는 과정(exists_for null)은 그대로 둔다: 엔진이 벌써 가장 가까운 판을 쓰고 그 판 이름을 붙인다(pickVersionFor 의 nearest)
"""

from __future__ import annotations

import re

import merged_courses

NOTICE = "entry-not-yet"  # 규정이 아직 없다는 줄의 id
# 자료가 아직 이 학번까지인 것이 아니라 정말 이 학번에서 끝난 과정: 의예과와 의학과(본과 4년). 2027학번부터 의학과(6년제) 하나로 뽑는다
ENDED = {"p-5881562d": 2026, "p-fccadae3": 2026}
# 새로 생긴 과정. 요건이 아직 공개되지 않아 판이 없다: 화면은 '아직 이 학과와 학번의 졸업 요건 정보가 없어요'(디자인 12/25). 요건이 나오면 조사 자료로 넣고 여기서 뺀다.
# id 는 조사 자료에 넣을 때 requirements_import.pid("prof", "의학과(6년제)", "의학과(6년제)") 와 dept_catalog.unit_id("의과대학", "의학과(6년제)") 가 만들 값이라,
# 그때도 이 학과를 골라 둔 사람이 그대로 이어진다. 학과는 학번보다 먼저 고르니 본과 4년의 '의학과' 와 갈리게 괄호까지 이름이다
ADDED = [{"first": 2027, "id": "p-41b48e5f", "unit_id": "u-4688c92a", "college": "의과대학", "name": "의학과(6년제)", "years": 6}]
# 새 학번의 규정이 벌써 나온 과정. 앞 학번의 판과 견주어 다른 곳은 texts 와 합친 과목뿐인 것만
READY = {
    "p-79fbff13": {"year": 2027, "texts": {
        "지성의 확장 7학점(공감과 공존, 자율과 창의, 예술과 체육, 지식의 세계, 학부생 세미나). 체육 1, 체육 2, 사회봉사 1 권장":
            "지성의 확장 7학점(공감과 공존, 자율과 창의, 예술과 체육, 지식의 세계, 학부생 세미나). 사회봉사-나눔 권장"},
        "source": {"title": "수의과대학, 수의예과 전공 및 공통교육과정 이수기준 안내(2027학번)", "url": "https://vet.snu.ac.kr/34121", "locator": "첨부 1~2쪽", "accessed": "2026-12-26"}},
}


def gap(cohorts: list[int], semester: str | None) -> tuple[int, int] | None:
    """(자료의 끝 학번, 새 학번). 자료가 지금 학기의 해까지 있으면 None"""
    m = re.match(r"(\d{4})-[12SW]$", semester or "")
    return (cohorts[1], int(m[1])) if m and int(m[1]) > cohorts[1] else None


def _open(span: list | None, last: int, year: int) -> list | None:
    return [span[0], year] if span and span[1] == last else span


def stays(pid: str, last: int) -> bool:
    """자료의 끝 학번에서 정말 끝난 과정"""
    return ENDED.get(pid) == last


def added(year: int) -> list[dict]:
    """새 학번까지 새로 생긴 과정"""
    return [a for a in ADDED if a["first"] <= year]


def index_of(data: dict, last: int, year: int) -> dict:
    """index.json: cohorts 와 과정마다 exists_for 의 끝을 새 학번으로(옛 학번에서 끝난 과정은 그대로), 새로 생긴 과정은 그 대학의 끝에"""
    programs = [p if stays(p["id"], last) else {**p, "exists_for": _open(p["exists_for"], last, year)} for p in data["programs"]]
    for a in added(year):
        at = max(i for i, p in enumerate(programs) if p["college"] == a["college"]) + 1
        programs.insert(at, {"id": a["id"], "college": a["college"], "unit": a["name"], "program": a["name"], "unit_kind": "학과", "kind": "major",
                             "exists_for": [a["first"], year], "version_key": "entry", "predecessor": None, "splits_into": [], "splits_when": None, "versions": [], "data": True})
    return {**data, "cohorts": _open(data["cohorts"], last, year), "programs": programs}


def catalog_of(data: dict, last: int, year: int) -> dict:
    """catalog.json: 학과(부)와 과정의 exists_for. 학과(부)는 든 과정이 모두 끝났으면 그대로. 편람 학과 이름(depts)에는 새 과정을 넣지 않는다(옛 '의학과' 와 겹친다)"""
    def unit(u: dict) -> dict:
        return u if u["programs"] and all(stays(pid, last) for pid in u["programs"]) else {**u, "exists_for": _open(u.get("exists_for"), last, year)}

    programs = {pid: p if stays(pid, last) else {**p, "exists_for": _open(p["exists_for"], last, year)} for pid, p in data["programs"].items()}
    colleges = [{**c, "units": [unit(u) for u in c["units"]]} for c in data["colleges"]]
    for a in added(year):
        span = [a["first"], year]
        next(c for c in colleges if c["name"] == a["college"])["units"].append(
            {"id": a["unit_id"], "name": a["name"], "splits": False, "undecided": False, "ask_entry": False, "wide": False, "multi_major": False, "programs": [a["id"]],
             "when": None, "exists_for": span})
        programs[a["id"]] = {"name": a["name"], "short": a["name"], "unit": a["unit_id"], "college": a["college"], "kind": "major", "version_key": "entry", "major_entry": False,
                             "exists_for": span, "double": None, "minor": None, "data": True, "newer": None}
    return {**data, "colleges": colleges, "others": [unit(u) for u in data["others"]], "programs": programs}


def files_of(year: int, checked_on: str) -> dict[str, dict]:
    """새로 생긴 과정의 파일: 판이 하나도 없다"""
    return {a["id"]: {"id": a["id"], "college": a["college"], "unit": a["name"], "program": a["name"], "kind": "major", "depts": [], "code_prefixes": [], "ge_key": None,
                      "exists_for": [a["first"], year], "years": a["years"], "version_key": "entry", "predecessor": None, "structure": {}, "change_points": [], "versions": [],
                      "sources": {}, "checked_on": checked_on} for a in added(year)}


def _rows(v: dict, last: int, year: int) -> list[dict]:
    """새 학번이 볼 줄: 끝 학번까지의 줄을 새 학번까지로 늘리고, 합쳐진 교양은 합친 과목으로.
    전공 진입 연도로 고르는 판은 그 앞 학번(진입 = 학번 + 1)도 이 판을 쓰니, 과목이 바뀌는 줄은 앞 학번의 것과 새 학번의 것을 다 둔다(rowsForEntry 가 학번으로 고른다).
    요건 시트는 판에서 줄을 id 로 찾으니(나간 앱도) 새 학번의 줄에는 제 id 를 준다"""
    out, by_major = [], str(v.get("basis") or "").startswith("전공 진입")
    for r in v["requirements"]:
        span = r.get("entry_years")
        if span and span[1] != last:
            out.append(r)
            continue
        new = {**r, "entry_years": _open(span, last, year), "known": span} if span else r
        merged = merged_courses.row(new) if year >= merged_courses.FROM else new
        if by_major and merged != new:
            out.append(r if span else {**r, "entry_years": [v["entry_years"][0], last]})
            merged = {**merged, "id": f"{r['id']}-{last + 1}", "entry_years": [last + 1, year], "known": span or v["entry_years"]}
        out.append(merged)
    return out


def with_next(prog: dict, last: int, year: int) -> dict:
    """새 학번의 판을 더한 과정"""
    if not prog.get("exists_for") or prog["exists_for"][1] != last or stays(prog["id"], last):
        return prog
    v, ready = next(v for v in prog["versions"] if v["entry_years"][1] == last), READY.get(prog["id"])
    rows = _rows(v, last, year)
    if ready and ready["year"] == year == last + 1:
        key = f"s{max((int(k[1:]) for k in prog['sources'] if k[1:].isdigit()), default=0) + 1}"
        rows = [{**r, "text": ready["texts"].get(r["text"], r["text"]), "src": [key]} for r in rows]
        return {**prog, "exists_for": _open(prog["exists_for"], last, year), "sources": {**prog["sources"], key: ready["source"]},
                "versions": [*prog["versions"], {**v, "entry_years": [year, year], "requirements": rows}]}
    if prog["kind"] == "major":
        new = f"{year}" if year == last + 1 else f"{last + 1}~{year}"  # 한 해 치가 기본. 자료가 더 늦으면 그 사이 학번도
        rows.insert(0, {"id": NOTICE, "type": "ge", "name": f"{new}학번 규정", "text": f"{new}학번 규정은 준비 중이라 {last}학번 규정으로 계산해요", "status": "미확인",
                        "applies_to": ["single", "parallel"], "courses": [], "src": [], "entry_years": [last + 1, year], "known": v["entry_years"], "notice": True,
                        "latest": {"type": "other"}})
    return {**prog, "exists_for": _open(prog["exists_for"], last, year), "versions": [*prog["versions"], {**v, "entry_years": ["", year], "known": v["entry_years"], "requirements": rows}]}
