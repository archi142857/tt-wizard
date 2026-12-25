"""자료보다 새로운 학번이 볼 판(update252). export_web.py 가 졸업 요건 자료를 웹으로 옮길 때 부른다. 표준 라이브러리만 쓴다.

새 해 1학기 편람이 열리는 날(1월 중순)부터 앱의 학번 목록에 새 학번이 나온다. 그 학번의 이수규정은 그 뒤에야 다 나와서 요건 자료는 아직 지난해 학번까지다.
그대로 두면 새 학번을 고른 사람에게는 학과가 하나도 안 나오고 졸업 요건과 로드맵이 빈다. 그래서 지금 학기의 해가 자료의 끝 학번(index.json 의 cohorts)보다 새로우면,
지금도 있는 과정마다 가장 새 판을 한 벌 더 두어 새 학번도 그 판으로 계산한다. 자료에 새 학번이 들어오면 저절로 빠진다.

  - index.json, catalog.json, 과정 파일: cohorts 와 exists_for 의 끝을 새 학번으로
  - 과정의 versions 맨 끝에 가장 새 판을 옮긴 판: entry_years ["", 새 학번], known [그 판의 학번]. 화면의 판 이름은 known 으로 '2025~2026학번 규정'이다(requirements.js versionLabel).
    앞 칸이 빈 글인 것은 이미 나간 앱 때문이다. 판은 앞에서부터 찾아서 옛 학번은 제 판을 그대로 쓰고, 옛 학번이 더 새 판을 고르는 칸(versionChoices)에도 끼지 않는다
  - 그 판의 줄 하나(NOTICE): 규정이 아직 없다는 말. 새 학번의 주전공에만 나온다. 이미 나간 앱은 교양 줄(type ge)만 공통 묶음에 그려서 교양으로 적고,
    지금 엔진이 읽을 종류는 latest 에 둔다(requirement_released.py 와 같은 꼴)
선발 연도로 판을 고르고 있던 학번을 모르는 과정(exists_for null)은 그대로 둔다: 엔진이 벌써 가장 가까운 판을 쓰고 그 판 이름을 붙인다(pickVersionFor 의 nearest)
"""

from __future__ import annotations

import re

NOTICE = "entry-not-yet"  # 규정이 아직 없다는 줄의 id


def gap(cohorts: list[int], semester: str | None) -> tuple[int, int] | None:
    """(자료의 끝 학번, 새 학번). 자료가 지금 학기의 해까지 있으면 None"""
    m = re.match(r"(\d{4})-[12SW]$", semester or "")
    return (cohorts[1], int(m[1])) if m and int(m[1]) > cohorts[1] else None


def _open(span: list | None, last: int, year: int) -> list | None:
    return [span[0], year] if span and span[1] == last else span


def opened(data, last: int, year: int):
    """index.json 과 catalog.json 에서 cohorts 와 exists_for 의 끝을 새 학번으로 바꾼 것(옛 학번에서 끝난 학과는 그대로)"""
    if isinstance(data, dict):
        return {k: _open(v, last, year) if k in ("cohorts", "exists_for") else opened(v, last, year) for k, v in data.items()}
    return [opened(v, last, year) for v in data] if isinstance(data, list) else data


def with_next(prog: dict, last: int, year: int) -> dict:
    """새 학번의 판을 더한 과정"""
    if not prog.get("exists_for") or prog["exists_for"][1] != last:
        return prog
    v = next(v for v in prog["versions"] if v["entry_years"][1] == last)
    rows = [{**r, "entry_years": _open(r["entry_years"], last, year), "known": r["entry_years"]} if (r.get("entry_years") or [0, 0])[1] == last else r for r in v["requirements"]]
    if prog["kind"] == "major":
        new = f"{year}" if year == last + 1 else f"{last + 1}~{year}"  # 한 해 치가 기본. 자료가 더 늦으면 그 사이 학번도
        rows.insert(0, {"id": NOTICE, "type": "ge", "name": f"{new}학번 규정", "text": f"{new}학번 규정이 나오기 전까지 {last}학번 규정으로 계산해요", "status": "미확인",
                        "applies_to": ["single", "parallel"], "courses": [], "src": [], "entry_years": [last + 1, year], "known": v["entry_years"], "notice": True,
                        "latest": {"type": "other"}})
    return {**prog, "exists_for": _open(prog["exists_for"], last, year), "versions": [*prog["versions"], {**v, "entry_years": ["", year], "known": v["entry_years"], "requirements": rows}]}
