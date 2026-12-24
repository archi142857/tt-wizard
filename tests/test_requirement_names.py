"""요건 줄의 이름(update235): scripts/requirement_names.py 의 이름표, 한 목록에서 이름이 겹치지 않는 것, 같은 과목이 두 줄로 되풀이되지 않는 것, 선발 학기로 갈리는 줄"""

import copy
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "tests"))
import requirement_names as rn  # noqa: E402
import requirements_counts as rc  # noqa: E402
from test_requirements import _run, node, programs  # noqa: E402

PROGS = programs()


def rows(pid, year, role=None):
    v = next(v for v in PROGS[pid]["versions"] if v["entry_years"][0] <= year <= v["entry_years"][1])
    return {r["id"]: r for r in v["requirements"] if role is None or role in (r.get("applies_to") or [role])}


def test_names_come_from_the_table():
    """이름표의 이름이 모두 쓰이고 자료에 그대로 있다. 교과인증과정은 글의 「」 안이 이름이다"""
    used = set()
    for p in PROGS.values():
        again = copy.deepcopy(p)
        assert rn.apply(again, used) == 0 and again == p, p["id"]
    assert used - set(rn.NAMES) == {i for i in used if i.startswith("ics-cert-")} and not set(rn.NAMES) - used, set(rn.NAMES) - used
    names = [n for x in rn.NAMES.values() for n in ([n for _, n in x] if isinstance(x, list) else [x])]
    assert all(2 < len(n) <= 18 and n == n.strip() and "·" not in n for n in names), [n for n in names if len(n) > 18]
    assert {r["name"] for r in rows("p-b4a82d66", 2022).values() if r["id"] == "metal-all"} == {"2~4학년 실기"}
    assert {r["name"] for r in rows("p-b4a82d66", 2025).values() if r["id"] == "metal-all"} == {"2~4학년 전공 과목"}


def test_name_of_years():
    """학번마다 다른 이름은 판이 그 학번 안에 다 들어갈 때만 붙는다"""
    row = {"id": "edu-pe-theory-b", "text": "과목"}
    assert rn.name_of(row, [2019, 2020]) == "이론 6과목 중 5과목" and rn.name_of(row, [2021, 2022]) == "이론 5과목 중 4과목"
    assert rn.name_of(row, [2019, 2026]) is None and rn.name_of({"id": "없는 줄", "text": "과목"}, [2019, 2026]) is None
    cert = "교과인증과정 「스마트팜」(그린바이오): 9학점"
    assert rn.name_of({"id": "ics-cert-smartfarm", "text": cert}, [2019, 2026]) == "스마트팜" and rn.name_of({"id": "sti-track-policy", "text": cert}, [2019, 2026]) is None


@node
def test_no_name_twice(tmp_path):
    """어느 과정, 학번, 역할, 선발 학기에서도 한 목록에 같은 이름이 두 번 나오지 않는다. 전에는 '지정 과목'이 넷씩 나오는 학과까지 50곳이었다"""
    pids = sorted(PROGS)
    cases = [{"kind": "names", "program": i, "terms": [None, "2024-2", "2026-2"], "years": sorted({max(2019, v["entry_years"][0]) for v in PROGS[i]["versions"]})} for i in pids]
    got = _run(tmp_path, cases)
    assert {i: x for i, x in zip(pids, got) if x} == {}


def test_required_list_shown_once():
    """복수전공과 부전공에서 전공필수 줄이 이미 세는 과목을 '복수전공 필수'로 되풀이하지 않는다. 글은 전체 학점 줄에 있다"""
    econ = rows("p-26c40934", 2025, "double")
    assert "econ-double" not in econ and econ["econ-double-total"]["min_credits"] == 39 and "평점 2.0" in econ["econ-double-total"]["text"]
    minor = rows("p-26c40934", 2025, "minor")  # 전공필수 줄이 부전공에는 걸리지 않는다
    assert minor["econ-minor"]["name"] == "부전공 필수" and minor["econ-minor"]["min_count"] == 5 and minor["econ-minor-total"]["min_credits"] == 21
    # 재료공학부 2019~2023학번의 주전공은 재료종합실험까지 13과목, 복수전공은 전공필수 12과목
    mse = rows("p-463194e6", 2022, "double")
    assert "mse-major-required" not in mse and mse["mse-double"]["min_count"] == 12 and len(rows("p-463194e6", 2022, "single")["mse-major-required"]["courses"]) == 13
    for p in PROGS.values():
        for v in p["versions"]:
            for r in v["requirements"]:
                if r["id"].endswith("-total") or r["type"] not in rc.WHOLE:
                    continue
                again = {"versions": [{"requirements": copy.deepcopy(v["requirements"])}]}
                assert rc.drop_covered(again) == 0, (p["id"], v["entry_years"])
                break


def test_drop_covered():
    def cs(*codes):
        return [{"code": c, "name": c, "credits": 3} for c in codes]

    def go(*rows_):
        prog = {"versions": [{"requirements": [*rows_, {"id": "x-double-total", "type": "double", "applies_to": ["double"], "courses": [], "min_credits": 39, "status": "확인"}]}]}
        rc.drop_covered(prog)
        return [r["id"] for r in prog["versions"][0]["requirements"]]

    half = {"id": "x-double", "type": "double", "applies_to": ["double"], "status": "확인", "min_count": 3, "min_credits": None, "courses": cs("A", "B", "C")}
    core = {"id": "x-core", "type": "major_required", "applies_to": ["single", "double"], "status": "확인", "min_count": None, "min_credits": 9, "courses": cs("A", "B", "C")}
    assert go(core, half) == ["x-core", "x-double-total"]
    # 과목을 나눠 가진 두 줄(전공필수와 졸업논문 과목)이 합쳐서 다 요구해도 같다
    assert go({**core, "min_credits": 6, "courses": cs("A", "B")}, {**core, "id": "x-thesis", "type": "thesis", "min_credits": 3, "courses": cs("C")}, half) == ["x-core", "x-thesis", "x-double-total"]
    # 남기는 것: 고르는 줄, 확인하지 못한 줄, 그 역할에 걸리지 않는 줄, 선발 학기가 다른 줄
    for other in ({**core, "min_credits": 6}, {**core, "status": "부분"}, {**core, "applies_to": ["single"]}, {**core, "selected": ["2025-1", None]}):
        assert "x-double" in go(other, half), other
    # 셋 가운데 둘을 고르는 줄끼리는 목록과 수가 같을 때만
    pick = {**half, "min_count": 2}
    assert "x-double" not in go({**core, "min_count": 2, "min_credits": None}, pick) and "x-double" in go({**core, "min_count": 1, "min_credits": None}, pick)


@node
def test_rows_by_selection_term(tmp_path):
    """다전공 기준이 선발된 학기로 갈리는 줄(selected)은 그 학기의 한 벌만 나온다. 학기를 모르면 둘 다 나오고 이름이 다르다"""
    pick = {"program": "p-84fb4524", "entryYear": 2022, "role": "double"}
    main = {"program": "p-26c40934", "entryYear": 2022, "role": "parallel"}
    cases = [{"kind": "view", "picks": [main, {**pick, "selectionTerm": t}], "records": []} for t in ("2024-2", "2025-1", "2026-1", None)]
    old, new, later, unknown = ({i: r["name"] for i, r in g["bundles"][2]["rows"].items() if i.startswith("ae-double")} for g in _run(tmp_path, cases))
    assert old == {"ae-double-old": "복수전공 필수(이전 선발)", "ae-double-old-total": "복수전공 전체 학점(이전 선발)"}
    assert new == later == {"ae-double": "복수전공 필수", "ae-double-total": "복수전공 전체 학점"} and unknown == {**new, **old}
    assert "ae-major-required" not in rows("p-84fb4524", 2022, "double")
    # 2020학번은 2026년 1학기부터
    got = _run(tmp_path, [{"kind": "view", "picks": [main, {**pick, "entryYear": 2020, "role": "minor", "selectionTerm": t}], "records": []} for t in ("2025-2", "2026-1")])
    assert [[i for i in g["bundles"][2]["rows"] if i.startswith("ae-minor")] for g in got] == [["ae-minor-old", "ae-minor-old-total"], ["ae-minor", "ae-minor-total"]]
    # 건설환경공학부 복수전공의 설계 과목은 2026년 2학기 선발까지
    got = _run(tmp_path, [{"kind": "view", "picks": [main, {"program": "p-1ff44350", "entryYear": 2025, "role": "double", "selectionTerm": t}], "records": []} for t in ("2026-2", "2027-1", None)])
    assert ["cee-double-design" in g["bundles"][2]["rows"] for g in got] == [True, False, True]


def test_selected_is_a_pair_of_terms():
    """selected 는 [첫 학기, 끝 학기]이고, 한 판에 앞뒤 두 벌이 있으면 사이가 비지 않는다"""
    seen = {}
    for p in PROGS.values():
        for v in p["versions"]:
            for r in v["requirements"]:
                if "selected" in r:
                    a, b = r["selected"]
                    assert (a or b) and all(t is None or re.fullmatch(r"20\d\d-[12]", t) for t in (a, b)) and set(r["applies_to"]) <= {"double", "minor"}, (p["id"], r["id"])
                    seen.setdefault((p["id"], tuple(v["entry_years"])), set()).add((a, b))
    assert seen[("p-84fb4524", (2021, 2023))] == {("2025-1", None), (None, "2024-2")} and seen[("p-84fb4524", (2020, 2020))] == {("2026-1", None), (None, "2025-2")}
    assert {k[0] for k in seen} == {"p-84fb4524", "p-1ff44350"}
