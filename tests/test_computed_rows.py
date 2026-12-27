"""앱이 못 계산하던 줄과 잘못 계산하던 줄(update280): 실기만 인정하는 체육, 의예과의 예체능, 화학교육과의 기본이수, 체육교육과의 전공 실기, 건설환경도시공학부의 전공심화.
자료(data/requirements)와 그 자료로 계산한 값, 로드맵을 본다. 앱처럼 돌리는 것은 tests/computed_rows_runner.mjs"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import requirement_accepts as ra  # noqa: E402
import requirement_rules  # noqa: E402
import requirements_import as ri  # noqa: E402
from test_requirements import programs  # noqa: E402

PROGS = programs()
HIST = ri.history_courses(ri.HISTORY)
NODE = shutil.which("node")
BUSINESS, DENTAL, PREMED, CHEMISTRY, SPORTS, CIVIL, ECONOMICS = "p-dc24e59c", "p-a346f2bb", "p-5881562d", "p-7e32b985", "p-35c6807d", "p-1ff44350", "p-26c40934"
ENGLISH, LEARNING = "p-0975d7e3", "p-2249d85e"
THEORY, CLAY = {"E43.101", "E43.116", "E43.117", "E43.130"}, "E43.132"


def rows(pid, rid):
    """판마다의 (학번, 줄)"""
    return [(tuple(v["entry_years"]), r) for v in PROGS[pid]["versions"] for r in v["requirements"] if r["id"] == rid]


def codes(row):
    return {x for c in row["courses"] for x in (c["code"], *(c.get("alt_codes") or []))}


def took(*asked, term="2026-1"):
    """'번호[:학점[:교과구분[:학기]]]' → 수강한 과목. 학점과 이름은 편람의 것"""
    out = []
    for x in asked:
        code, credits, cls, when = (x.split(":") + [""] * 3)[:4]
        out.append({"code": code, "name": HIST[code][0], "credits": float(credits or HIST[code][1]), "cls": cls or "교양", "term": when or term, "grade": "A0"})
    return out


def seats(answer, rid):
    """로드맵에서 그 줄의 자리(모두 합친 학점, 과목 수)"""
    mine = [(credits, count) for _, row, credits, count in answer["slots"] if row == rid]
    return sum(c for c, _ in mine), sum(n for _, n in mine)


def ask(tmp_path, *cases):
    """(과정 id 나 [(과정 id, 역할, 진입 학기)], 학번, 수강한 과목, 줄들[, 로드맵 학기]) → 답"""
    if NODE is None or not (ROOT / "web" / "data" / "semesters" / "2026-1.json").exists():
        pytest.skip("node 나 web/data 가 없다")
    asks = []
    for picks, year, records, ids, *plan in cases:
        chosen = [(picks, "single", None)] if isinstance(picks, str) else picks
        asks.append({"picks": [{"id": i, "role": role, "selectionTerm": term} for i, role, term in chosen], "entryYear": year, "records": records, "rows": ids, **({"plan": plan[0]} if plan else {})})
    (tmp_path / "asks.json").write_text(json.dumps(asks, ensure_ascii=False), encoding="utf-8")
    r = subprocess.run([NODE, str(ROOT / "tests" / "computed_rows_runner.mjs"), str(ROOT), str(tmp_path / "asks.json")], capture_output=True, text=True, encoding="utf-8", cwd=ROOT, timeout=300)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


# ---------------------------------------------------------------- 체육은 실기만

def test_which_sports_rows_leave_courses_out():
    """실기만 인정하는 줄에는 이론 과목 넷이, 체육만 보는 줄에는 번호만 체육인 조소과 과목이 적혀 있다. 예술도 보는 줄에서는 그 과목을 빼지 않는다"""
    seen = {}
    for pid, prog in PROGS.items():
        for v in prog["versions"]:
            for r in v["requirements"]:
                extra = r.get("extra") or {}
                areas = {p for g in extra.get("groups") or [] for p in g.get("prefixes") or []}
                if not areas & ra.SPORTS:
                    continue
                out, where = {c["code"] for c in extra.get("not_counted") or []}, (pid, r["id"], v["entry_years"])
                assert out & THEORY == (THEORY if r["id"] in ra.PRACTICE.get(pid, ()) else set()), where
                assert (CLAY in out) == ("E43." in areas and not areas & ra.FINE_ARTS), where
                seen.setdefault((pid, r["id"]), out)
    assert {(pid, rid) for pid, ids in ra.PRACTICE.items() for rid in ids} <= set(seen) and sum(out == {CLAY} for out in seen.values()) >= 14
    assert all("실기" in r["text"] for pid, ids in ra.PRACTICE.items() for rid in ids for _, r in rows(pid, rid))


def test_sports_step_is_strict(monkeypatch):
    """표의 줄이 없거나 편람에 없는 번호면 가져오기가 알린다. 줄에 적혀 있던 뺄 과목은 그대로 두고 같은 것을 두 번 적지 않는다"""
    monkeypatch.setattr(ra.findings, "MISSED", [])
    monkeypatch.setitem(ra.PRACTICE, "t", ("실기", "없는 줄"))
    group = lambda *p: {"extra": {"groups": [{"name": "가", "prefixes": list(p), "area": True}]}}
    old = {"id": "실기", **group("051.")}
    old["extra"]["not_counted"] = [{"code": "A.1"}, {"code": "E43.101"}]
    prog = {"id": "t", "program": "가", "versions": [{"requirements": [old, {"id": "체육", **group("E43.")}, {"id": "예술도", **group("E43.", "E41.")}, {"id": "다른 분야", **group("F11.")}, {"id": "목록"}]}]}
    hist = {c: (c, 1.0, "2026-1") for one in (*ra.SPORTS_THEORY.split(), ra.NOT_SPORTS) for c in one.split("~") if c != "E43.130"}
    assert ra.sports(prog, hist) == 2
    left = [[c["code"] for c in (r.get("extra") or {}).get("not_counted") or []] for r in prog["versions"][0]["requirements"]]
    assert left == [["A.1", "E43.101", "E43.116", "E43.117"], [CLAY], [], [], []]
    assert [x.split(" 체육 ", 1)[1] for x in ra.findings.MISSED] == ["실기: 편람에 없는 번호 E43.130~051.033", "없는 줄: 체육 분야가 있는 줄이 없다"]


def test_theory_does_not_fill_practice(tmp_path):
    """이론인 건강과 삶은 실기만 인정하는 줄을 채우지 못한다(새 번호도 옛 번호도). 테니스 같은 실기는 채운다. 사범대의 줄(2학점)은 이론도 인정하고, 조소과 과목은 인정하지 않는다"""
    theory, practice = took("E43.101"), took("E43.102")
    out = ask(tmp_path, (BUSINESS, 2025, theory, ["biz-ge-pe"]), (BUSINESS, 2025, practice, ["biz-ge-pe"]), (BUSINESS, 2023, took("051.029"), ["biz-ge-pe-old"]), (DENTAL, 2025, [*theory, *practice], ["dent-ge-free-2"]),
              (ENGLISH, 2025, theory, ["edu-eng-ge-pe"]), (ENGLISH, 2025, took(CLAY), ["edu-eng-ge-pe"]))
    assert [list(x["rows"].values())[0]["value"] for x in out] == ["1과목 남음", "충족", "1과목 남음", "1과목 남음", "1학점 남음", "2학점 남음"]


# ---------------------------------------------------------------- 의예과의 예체능

def test_premed_arts(tmp_path):
    """예체능 3학점: 체육 실기, 예술 실기, 미술대학과 음악대학의 과목을 함께 계산한다. 체육 이론과 '문화와 예술' 영역의 과목은 들지 않는다. 로드맵에는 자리로 둔다(교양 자유 선택의 몫이라 전체 학점은 그대로).
    실기 과목은 많아야 2학점이라 3학점은 두 과목이다"""
    assert [r["status"] for _, r in rows(PREMED, "premed-arts")] == ["확인"] * 5
    plan = {"from": "2027-1", "to": "2030-2"}
    full, part, theory, none, art, college = ask(tmp_path, (PREMED, 2024, took("051.013", "E41.101", CLAY), ["premed-arts"]), (PREMED, 2026, took("E43.102"), ["premed-arts"], plan),
                                                 (PREMED, 2026, took("E43.101", "E43.116"), ["premed-arts"]), (PREMED, 2026, [], ["premed-arts"], plan),
                                                 (PREMED, 2026, took("E41.101", "E42.101"), ["premed-arts"]), (PREMED, 2026, took("601.306A:2:전선"), ["premed-arts"]))
    assert full["rows"]["premed-arts"]["value"] == "충족" and part["rows"]["premed-arts"]["value"] == "2학점 남음" and theory["rows"]["premed-arts"]["value"] == "3학점 남음"
    assert [name for name, _, _ in full["rows"]["premed-arts"]["groups"]] == ["체육 실기", "예술 실기", "미술대학과 음악대학 과목"]
    assert [value for _, value, _ in art["rows"]["premed-arts"]["groups"]] == ["0과목", "2과목", "0과목"] and art["rows"]["premed-arts"]["value"] == "충족" and college["rows"]["premed-arts"]["value"] == "1학점 남음"
    assert seats(none, "premed-arts") == (3, 2) and seats(part, "premed-arts") == (2, 1) and "premed-arts" not in none["notes"] + part["notes"]
    assert none["ok"] and none["credits"] == 74


def test_seats_of_rows_that_name_only_areas(tmp_path):
    """목록 없이 영역만 적힌 줄은 그 영역의 과목 하나가 주는 학점으로 자리를 나눈다: 체육 2학점은 1학점 두 과목(체육 번호를 쓰는 조소과의 2학점 과목 하나에 끌려가지 않는다), 지성의 열쇠 9학점은 세 과목.
    제 기준이 남은 영역이 있으면 그 영역을 따른다: 융합학습과학전공의 예술과 체육 2학점은 체육 1학점이 들어야 해서 두 과목이고, 체육을 들었으면 한 과목"""
    plan = {"from": "2027-1", "to": "2030-2"}
    english, learning, half, business, twice, wider = ask(tmp_path, (ENGLISH, 2026, [], ["edu-eng-ge-pe"], plan), (LEARNING, 2026, [], ["edu-lsci-ge-pe"], plan), (LEARNING, 2026, took("E43.102"), ["edu-lsci-ge-pe"], plan),
                                                          (BUSINESS, 2026, [], ["biz-ge-pe", "biz-ge-keys"], plan), (LEARNING, 2026, [], ["edu-lsci-ge-pe"], {**plan, "both": [CLAY]}),
                                                          (LEARNING, 2026, took("E43.102"), ["edu-lsci-ge-pe"], {**plan, "set": {"edu-lsci-ge-pe": {"min_credits": 3}}}))
    assert seats(english, "edu-eng-ge-pe") == (2, 2) and seats(learning, "edu-lsci-ge-pe") == (2, 2) and seats(half, "edu-lsci-ge-pe") == (1, 1)
    assert seats(business, "biz-ge-pe") == (1, 1) and seats(business, "biz-ge-keys") == (9, 3) and english["ok"] and learning["ok"] and business["ok"]
    assert seats(twice, "edu-lsci-ge-pe") == (2, 2)  # 그 2학점 과목이 두 학기에 다 열려도 한 과목이다
    assert seats(wider, "edu-lsci-ge-pe") == (2, 1)  # 지어낸 기준(3학점): 체육 1학점을 채웠으면 나머지는 예술 과목 하나로 된다


# ---------------------------------------------------------------- 사범대의 목록

def test_basic_courses_of_chemistry_teachers(tmp_path):
    """화학교육과의 기본이수 과목은 모두 전공필수라 로드맵에 과목이 늘지 않고, 일곱 과목 21학점을 이수하면 충족이다"""
    core = {years: codes(r) for years, r in rows(CHEMISTRY, "edu-chem-core")}
    assert all(len(r["courses"]) == 13 and codes(r) & {"718.316"} and codes(r) <= core[years] and "edu-chem-core" in r["shares"] for years, r in rows(CHEMISTRY, "edu-chem-basic"))
    six = took("718.201:3:전필", "718.202:3:전필", "718.208:3:전필", "718.309:3:전필", "718.214:3:전필", "718.215:3:전필")
    short, full = ask(tmp_path, (CHEMISTRY, 2025, six, ["edu-chem-basic", "edu-chem-core"], {"from": "2027-1", "to": "2030-2"}), (CHEMISTRY, 2025, [*six, *took("718.311:3:전필")], ["edu-chem-basic"]))
    assert short["rows"]["edu-chem-basic"]["value"] == "1과목 남음" and full["rows"]["edu-chem-basic"]["value"] == "충족"
    assert set(short["courses"]["edu-chem-basic"]) <= set(short["courses"]["edu-chem-core"])


def test_practice_of_physical_education(tmp_path):
    """체육교육과의 전공 실기 21학점: 학과의 1학점 실기 과목이고, 실기 전공필수와 특별활동, 계절 스포츠가 그 안에 든다. 무용은 여러 학기를 계산하지만 로드맵은 한 과목을 여러 학기로 채우지 않는다"""
    for years, r in rows(SPORTS, "edu-pe-practical-total"):
        inside = [x for rid in ("edu-pe-practical-core", "edu-pe-season") for y, x in rows(SPORTS, rid) if y == years]
        lists = [c["code"] for x in inside for c in (x["courses"] or [c for g in x["extra"]["groups"] for c in g["courses"]])]
        assert all(c["credits"] == 1 for c in r["courses"]) and set(lists) | {"722.225A"} <= codes(r) and not codes(r) & {"722.104", "M1886.003100"}, years
        assert (len(r["courses"]) == 44) == (years == (2019, 2020)) and ("051.001" in codes(r)) == (years == (2019, 2020))
    dance = took(*(f"722.241A:1:전선:{t}" for t in ("2024-1", "2025-1", "2026-1")))
    some, none = ask(tmp_path, (SPORTS, 2024, dance, ["edu-pe-practical-total"]), (SPORTS, 2026, [], ["edu-pe-practical-total", "edu-pe-practical-core", "edu-pe-activity", "edu-pe-season"], {"from": "2027-1", "to": "2030-2"}))
    assert some["rows"]["edu-pe-practical-total"]["value"] == "18학점 남음" and some["majors"][SPORTS] == 3
    picked = none["courses"]["edu-pe-practical-total"]
    assert len(picked) == 21 and {*none["courses"]["edu-pe-practical-core"], *none["courses"]["edu-pe-activity"], *none["courses"]["edu-pe-season"]} <= set(picked)
    assert [c for c in picked if ".n" in c] == ["722.225A.n2", "722.225A.n3"]


# ---------------------------------------------------------------- 건설환경도시공학부의 전공심화

def test_advanced_courses_of_civil_engineering(tmp_path):
    """복수전공은 2026년 2학기 진입까지 전공심화 5과목과 디지털 공학설계, 2027년 1학기부터 6과목. 부전공은 3과목. 목록은 분야로 나뉜 전공심화 줄의 과목이고 전공심화 필수는 뺀다"""
    areas = {years: {c["code"] for g in r["extra"]["groups"] for c in g["courses"]} for years, r in rows(CIVIL, "cee-advanced-distribution")}
    want = {"cee-double-advanced": (5, 15, [None, "2026-2"]), "cee-double-advanced-2027": (6, 18, ["2027-1", None]), "cee-minor-advanced": (3, 9, None)}
    for rid, (count, credits, selected) in want.items():
        for years, r in rows(CIVIL, rid):
            mine = {c["code"] for c in r["courses"]}
            assert (r["min_count"], r["min_credits"], r.get("selected")) == (count, credits, selected) and mine and mine == areas[years] - {"457.408"}, (rid, years)
    ids, plan = ["cee-double-design", *want], {"from": "2027-1", "to": "2031-2"}
    second = lambda role, term: ([(ECONOMICS, "parallel", None), (CIVIL, role, term)], 2023, [], ids, plan)
    old, new, unknown, minor = ask(tmp_path, second("double", "2026-2"), second("double", "2027-1"), second("double", None), second("minor", "2026-2"))
    assert {k: v["value"] for k, v in old["rows"].items()} == {"cee-double-design": "1과목 남음", "cee-double-advanced": "5과목 남음"}
    assert {k: v["value"] for k, v in new["rows"].items()} == {"cee-double-advanced-2027": "6과목 남음"} and {k: v["value"] for k, v in minor["rows"].items()} == {"cee-minor-advanced": "3과목 남음"}
    assert set(unknown["rows"]) == set(ids) - {"cee-minor-advanced"} and len({r["name"] for r in unknown["rows"].values()}) == 3  # 진입 학기를 모르면 둘 다 나오고 이름이 다르다
    assert (len(old["courses"]["cee-double-advanced"]), old["courses"]["cee-double-design"], len(new["courses"]["cee-double-advanced-2027"]), len(minor["courses"]["cee-minor-advanced"])) == (5, ["M1586.003400"], 6, 3)


def test_courses_of_a_row_in_groups():
    """courses_of 는 분야로 나뉜 줄의 과목도 옮긴다. 여러 분야에 적힌 과목은 한 번이고, 원래 줄과 이어지지 않는다"""
    a, b = {"code": "A"}, {"code": "B"}
    given = [{"id": "목록", "courses": [a]}, {"id": "분야", "courses": [], "extra": {"groups": [{"courses": [a, b]}, {"name": "영역", "prefixes": ["F."]}, {"courses": [b]}]}}]
    assert requirement_rules.list_of(given, "목록") == [a] and requirement_rules.list_of(given, "분야") == [a, b] and requirement_rules.list_of(given, "분야")[0] is not a
