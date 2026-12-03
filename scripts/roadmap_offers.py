"""로드맵 자료(백엔드 update171, 사용자 12/2 '졸업 목표 시기를 정하면 정해진 조건들을 만족하면서 시간이 겹치지 않도록 로드맵을 짜주는'):
지난 수강편람 엑셀(data/raw/history/<학기>.xls)에서 학사 과목마다 편람의 '학년' 칸(권장 학년)과 학기(1, 2학기, 여름, 겨울)마다 열린 해를 모아
data/requirements/offers.json 으로 쓴다. export_web.py 가 web/data/requirements/ 로 옮기고, requirements.js planRoadmap 이 읽는다.
history 에 아직 없는 학기(지금 학기)는 data/raw/<학기>_<날짜>_<시각>.xls 가운데 가장 늦은 것을 쓴다.

  python scripts/roadmap_offers.py                 # 2021-1 ~ 있는 마지막 정규 학기
  python scripts/roadmap_offers.py --from 2019

꼴: {"checked_on", "years": [첫 해, 끝 해], "terms": [넣은 학기…], "source", "note",
     "courses": {교과목번호: [학년, 1학기 비트, 2학기 비트, 교과구분] 이나 계절학기에 열린 적이 있으면 [..., 여름학기 비트, 겨울학기 비트]}}
  - source: 출처 줄 글(법무 12/3, update172) '서울대학교 수강편람(2021~2026학년도)'. 화면은 앞에 '개설 학기와 권장 학년: '(requirements.js roadmapSources)
  - 학년: 그 과목이 마지막으로 열린 정규 학기(정규 학기에 연 적이 없으면 계절학기)의 분반 '학년' 칸 가운데 가장 많은 값(1~6, 모르면 0).
    대학원 과목(이수과정이 학사나 빈칸이 아닌 것)은 뺀다
  - 비트: 첫 해부터 끝 해까지 해마다 '1'(그 학기에 열림) 또는 '0'. 예: years [2021, 2026], "011011" 은 2022, 2023, 2025, 2026 에 열렸다
  - 교과구분: 마지막으로 열린 학기 분반의 교과구분(전필, 전선, 교양 …) 가운데 가장 많은 것. 화면에서 작년 편람에 없는 과목의 색에 쓴다
  - 폐강 대상만 있고 설강 분반이 없는 학기도 열린 것으로 친다(편람에 올라온 과목)
  - 계절학기(update175, 사용자 12/3 '계절학기도 넣어줘야 함'): 여름(S)과 겨울(W)에 열린 해도 같은 꼴의 비트로. 계절학기에 연 적이 없는 과목은 넷째 칸까지만
편람 엑셀은 이미 레포에 있는 자료다(수강편람 공개 자료, 원문을 옮기지 않고 칸 값만). 표준 라이브러리 + pandas(xlrd)
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HISTORY = ROOT / "data" / "raw" / "history"
OUT = ROOT / "data" / "requirements" / "offers.json"
TERM = re.compile(r"^(\d{4})-(1|2|S|W)$")
SNAPSHOT = re.compile(r"^(\d{4})-(1|2|S|W)_\d{4}-\d{2}-\d{2}_\d{4}$")  # data/raw 의 날짜별 편람(sync)
HALVES = ("1", "2", "S", "W")
GRADE = re.compile(r"(\d)")


def read_term(path: Path) -> dict[str, list[tuple[int, str]]]:
    """편람 엑셀 하나 → {교과목번호: [분반마다 (학년 값(0 은 모름), 교과구분)]} (학사나 빈칸 이수과정만)"""
    import pandas as pd

    raw = pd.read_excel(path, header=None, dtype=str, engine="xlrd" if path.suffix.lower() == ".xls" else None)
    head = next((i for i in range(min(15, len(raw))) if "교과목번호" in [str(x).strip() for x in raw.iloc[i].tolist()]), None)
    if head is None:
        raise ValueError(f"{path.name}: 머리 줄(교과목번호)을 못 찾음")
    cols = [str(x).strip() for x in raw.iloc[head].tolist()]
    at = {k: cols.index(k) for k in ("교과목번호", "이수과정", "학년", "교과구분") if k in cols}
    if "교과목번호" not in at:
        raise ValueError(f"{path.name}: 교과목번호 칸이 없음")
    out: dict[str, list[tuple[int, str]]] = {}
    for row in raw.iloc[head + 1:].itertuples(index=False, name=None):
        code = str(row[at["교과목번호"]] or "").strip()
        if not code or code.lower() == "nan":
            continue
        prog = str(row[at["이수과정"]]).strip() if "이수과정" in at else ""
        if prog.lower() == "nan":
            prog = ""
        if prog not in ("", "학사"):
            continue
        g = GRADE.search(str(row[at["학년"]])) if "학년" in at else None
        cls = str(row[at["교과구분"]]).strip() if "교과구분" in at else ""
        out.setdefault(code, []).append((int(g.group(1)) if g else 0, "" if cls.lower() == "nan" else cls))
    return out


def build(history: Path = HISTORY, first_year: int = 2021, reader=read_term, raw: Path | None = None) -> dict:
    """학기 엑셀들 → offers 자료(dict). reader 는 시험에서 바꾼다. raw 는 history 에 없는 학기의 날짜별 편람을 찾는 곳(기본 history 의 부모)"""
    terms = []
    for f in sorted(history.glob("*.xls*")):
        m = TERM.match(f.stem)
        if m and int(m.group(1)) >= first_year:
            terms.append((int(m.group(1)), m.group(2), f))
    have = {(y, s) for y, s, _ in terms}
    latest: dict[tuple[int, str], Path] = {}
    for f in sorted((raw or history.parent).glob("*.xls*")):  # 이름 차례 = 날짜 차례라 마지막 것이 남는다
        m = SNAPSHOT.match(f.stem)
        if m and int(m.group(1)) >= first_year and (int(m.group(1)), m.group(2)) not in have:
            latest[(int(m.group(1)), m.group(2))] = f
    terms += [(y, s, f) for (y, s), f in latest.items()]
    if not terms:
        raise SystemExit(f"{history} 에 {first_year} 이후 학기 엑셀이 없다")
    order = {"1": 0, "S": 1, "2": 2, "W": 3}
    terms.sort(key=lambda x: (x[0], order[x[1]]))
    years = [terms[0][0], terms[-1][0]]
    n = years[1] - years[0] + 1
    seen: dict[str, dict] = {}
    for y, s, f in terms:
        for code, rows in reader(f).items():
            c = seen.setdefault(code, {**{h: ["0"] * n for h in HALVES}, "grades": [], "regular": False})
            c[s][y - years[0]] = "1"
            # 학년과 교과구분은 마지막으로 열린 정규 학기 값(차례대로 읽으니 마지막 것이 남는다). 정규 학기에 연 적이 없으면 계절학기 값
            if s in ("1", "2") or not c["regular"]:
                c["grades"] = rows
            c["regular"] = c["regular"] or s in ("1", "2")
    courses = {}
    for code in sorted(seen):
        c = seen[code]
        known = [g for g, _ in c["grades"] if g > 0]
        grade = Counter(known).most_common(1)[0][0] if known else 0
        kinds = [k for _, k in c["grades"] if k]
        cls = Counter(kinds).most_common(1)[0][0] if kinds else ""
        row = [grade, "".join(c["1"]), "".join(c["2"]), cls]
        if "1" in c["S"] or "1" in c["W"]:
            row += ["".join(c["S"]), "".join(c["W"])]
        courses[code] = row
    return {
        "checked_on": date.today().isoformat(),
        "years": years,
        "terms": [f"{y}-{s}" for y, s, _ in terms],
        "source": f"서울대학교 수강편람({years[0]}~{years[1]}학년도)",
        "note": "수강편람(학사나 빈칸 이수과정)의 학년 칸과 학기(1학기, 2학기, 여름학기, 겨울학기)마다 열린 해. 학년과 교과구분은 마지막으로 열린 정규 학기 분반 값 가운데 "
                "가장 많은 것(학년 0 은 모름). 비트는 years 첫 해부터 해마다 1(열림), 0. 계절학기에 연 적이 있으면 다섯째와 여섯째 칸에 여름학기, 겨울학기 비트",
        "courses": courses,
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--from", dest="first", type=int, default=2021, help="첫 해(기본 2021)")
    ap.add_argument("--history", default=str(HISTORY))
    ap.add_argument("--out", default=str(OUT))
    a = ap.parse_args(argv)
    data = build(Path(a.history), a.first)
    Path(a.out).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    graded = sum(1 for v in data["courses"].values() if v[0])
    season = sum(1 for v in data["courses"].values() if len(v) > 4)
    print(f"offers.json: 과목 {len(data['courses'])}개(학년 있는 것 {graded}, 계절학기에 연 적 있는 것 {season}), 학기 {data['terms'][0]}~{data['terms'][-1]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
