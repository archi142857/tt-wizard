"""로드맵(백엔드 update171, 사용자 12/2): web/js/requirements.js planRoadmap 과 scripts/roadmap_offers.py.
node 로 tests/roadmap_runner.mjs 를 돌려 본다(가짜 과정 + 레포 자료 동물생명공학전공)."""

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import roadmap_offers as ro  # noqa: E402

NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="node 없음")


@pytest.fixture(scope="module")
def out():
    need = [ROOT / "web" / "data" / "semesters" / "2026-1.json", ROOT / "web" / "data" / "requirements" / "course_map.json"]
    if not all(p.exists() for p in need):
        pytest.skip("web/data 가 없다(python scripts/export_web.py)")
    r = subprocess.run([NODE, str(ROOT / "tests" / "roadmap_runner.mjs"), str(ROOT)], capture_output=True, text=True, cwd=ROOT, timeout=120)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_offer_helpers(out):
    o = out["offer"]
    assert o[0] == {"open": True, "biennial": False} and o[1]["open"] is False  # A 는 1학기에만
    assert o[2]["open"] is False  # H 는 2022 뒤로 안 열림(최근 3해 밖)
    assert o[3] == {"open": False, "biennial": True} and o[4] == {"open": True, "biennial": True}  # J 는 2024, 2026 에 열려 2027 은 아니고 2028
    assert o[5] == {"1": [], "2": [2023, 2024, 2025, 2026]} and o[6] == "전필" and o[7] is None
    assert out["terms"] == [["2026-2", "2027-1", "2027-2", "2028-1"], ["2027-1", "2027-2"], []]
    assert out["target"] == ["2028-2", "2027-1", "2027-1"]  # 4학년 2학기, 지났으면 첫 학기
    assert out["targets"][0][0] == "2027-1" and out["targets"][0][-1] == "2030-2" and out["targets"][1] == 12  # 6학년 2학기까지(디자인 179판), 학번 모르면 6해
    assert out["josa"] == ["과", "와", "과", "과", "과", "과", "와"]


def test_plan_places_by_half_grade_and_prereq(out):
    b = out["basic"]
    assert [t[:3] for t in b["terms"]] == [["2027-1", 3, 1], ["2027-2", 3, 2], ["2028-1", 4, 1], ["2028-2", 4, 2]]
    by = {c: t[0] for t in b["terms"] for c in t[4]}
    assert by["A"] == "2027-1" and by["D"] == "2028-1"  # 1학기에만 열리고, D 는 선이수 A 다음
    assert by["B"] == "2027-2" and by["C"] == "2027-1"  # 2학기에만, 학년이 지난 C 는 첫 학기
    assert {"G", "E"} <= set(by) and out["tags"]["G"][4] == "choice"  # 몇 중 몇은 낮은 학년부터 둘
    assert {"F", "X1", "X2"} <= set(by) and "Y" not in by  # 전공 학점은 그 과정 학과 전선으로(남의 학과 Y 는 아님, 사용자 12/2 '전선은 과목')
    assert b["left"] == [["H", "not_offered", "required"]]
    assert b["notes"] == [["eng", "강의 언어 자료가 없는 조건"], ["thesis", "thesis"]]
    slots = [s for t in b["terms"] for s in t[5]]
    assert "ge:지성의 열쇠:6x2" in slots and slots.count("ge:교양 학점:3x1") == 2  # 교양은 자리(영역 2, 교양 총 학점의 나머지). 한 학기 같은 요건 자리는 하나로(180판 ③)
    assert sum(int(x.split("x")[1]) for x in slots if x.startswith("free:")) == 6  # 졸업 130 - 들은 70 - 과목 30 - 교양 자리 12 = 일반선택 18학점
    assert b["slotsLeft"] == {"ge": 0, "major": 0, "free": 0} and b["target"] == 15
    assert all(t[3] <= 18 for t in b["terms"])
    assert out["tags"]["D"][3] == ["A"] and out["tags"]["A"][0] == 1 and out["tags"]["C"][0] is None


def test_plan_reports_what_does_not_fit(out):
    p = out["prereq"]  # 2027-2 ~ 2028-1: 1학기가 하나뿐이라 A 다음 학기에 D 를 못 넣는다
    assert ["D", "prereq", "required"] in p["left"] and "A" in p["terms"][1][4]
    f = out["full"]  # 학기 3학점
    assert [t[3] for t in f["terms"]] == [3, 3, 3, 3] and ["D", "full", "required"] in f["left"] and ["X1", "full", "elective"] in f["left"]
    c = out["clash"]  # A 와 K 는 같은 1학기 같은 시각
    assert ["K", "clash", "required"] in c["left"] and "A" in c["terms"][0][4]
    t = out["taken"]  # 들은 A, C 는 빼고, 상한 밖 B 는 학점을 세지 않는다
    codes = [c for x in t["terms"] for c in x[4]]
    assert "A" not in codes and "C" not in codes and t["terms"][1][3] == 15
    assert sum(int(s.split("x")[1]) for x in t["terms"] for s in x[5] if s.startswith("major:전공 학점")) == 2  # 채울 전선이 모자라면 전공 자리


def test_labels_tags_reasons_counts(out):
    """디자인 179판 셋: ① 요건 이름(주전공이면 줄 이름만, 다른 과정이면 과정 이름 앞에)과 태그 ② 못 넣은 까닭 글 ③ 넣은 과목 수"""
    lab = out["labels"]
    assert lab["A"] == ["전공필수", ["1학기만"]] and lab["C"] == ["전공필수", []]
    assert lab["D"] == ["전공필수", ["1학기만", "선이수 가과목"]] and lab["G"][0] == "선택필수"
    assert out["leftText"] == [["H", "남은 학기에 열리지 않아요", "전공필수"]]
    assert out["counts"] == {"total": 10, "placed": 9}
    assert ["K", "가과목", "가과목과 시간이 겹쳐요"] in out["clashText"]
    assert ["A", "나학과 전공필수", ["1학기만"]] in out["otherLabel"]


def test_tracks_and_numbered_series(out):
    t = {c: x[0] for x in out["track"]["terms"] for c in x[4]}
    assert t["C"] == "2027-2"  # 이수표준형태 2학년 2학기: 학년이 지나 2학기 칸만 맞는 첫 학기(없으면 2027-1)
    s0, s1, s2 = out["series"]  # 유기화학 1 → 유기화학 2
    assert [x[4] for x in s0["terms"]] == [["S1"], ["S2"]]
    assert s1["terms"][0][4] == ["S2"]  # 1 을 들었으면 바로
    assert s2["left"] == [["S2", "prereq", "required"]]  # 학기가 하나뿐이면 2 는 못 넣는다


def test_plan_on_repo_data(out):
    r = out["real"]  # 동물생명공학전공 가상의 25학번: 3학년 1학기 전필 셋, 2학기 넷, 4학년에 논문연구와 경제동물생산학
    assert r["left"] == [] and [t[0] for t in r["terms"]] == ["2027-1", "2027-2", "2028-1", "2028-2"]
    by = {c: t for t in r["terms"] for c in t[3]}
    for code in ("5252.301", "5252.302", "5252.410"):
        assert by[code][1] == 1  # 1학기에만 열리는 3학년 과목
    for code in ("5252.307A", "5252.309A", "M1702.000600"):
        assert by[code][1] == 2
    assert by["M1702.000400"][0] in ("2028-1", "2028-2") and all(t[2] <= 18 for t in r["terms"])
    assert sum(r["slotsLeft"].values()) > 0  # 이 가상의 학생은 들은 학점이 적어 4학년 2학기까지 18학점으로 다 못 채운다(화면이 알린다)


def test_offers_build_with_fake_reader(tmp_path):
    for name in ("2024-1", "2024-2", "2025-1", "2025-S", "2025-2", "2026-1"):
        (tmp_path / f"{name}.xls").write_bytes(b"")
    data = {"2024-1": {"A": [(3, "전필"), (3, "전필")], "B": [(0, "교양")]}, "2024-2": {"A": [(2, "전선")]},
            "2025-1": {"C": [(1, "전선"), (2, "전선"), (2, "전선")]}, "2025-2": {}, "2026-1": {"A": [(4, "전필"), (0, "전필")]}}
    d = ro.build(tmp_path, 2024, reader=lambda f: data[f.stem])
    assert d["years"] == [2024, 2026] and d["terms"] == ["2024-1", "2024-2", "2025-1", "2025-2", "2026-1"]  # 계절학기는 뺀다
    assert d["courses"]["A"] == [4, "101", "100", "전필"]  # 학년과 교과구분은 마지막으로 열린 학기(2026-1) 값
    assert d["courses"]["B"] == [0, "100", "000", "교양"] and d["courses"]["C"] == [2, "010", "000", "전선"]


def test_offers_file_and_export():
    d = json.loads((ROOT / "data" / "requirements" / "offers.json").read_text(encoding="utf-8"))
    assert d["years"][0] == 2021 and len(d["courses"]) > 4000
    assert d["courses"]["5252.301"][1].endswith("1") and d["courses"]["5252.301"][2] == "000000"  # 동물영양학 및 실험: 1학기
    src = (ROOT / "scripts" / "export_web.py").read_text(encoding="utf-8")
    assert '"lecture_lang.json", "offers.json"' in src  # web/data/requirements/ 로 옮긴다


def test_tracks_file_sources_and_export(out):
    """update172(법무 12/3 '이수표준형태(tracks.json): 돼', 출처 줄 둘): tracks.json 을 레포에 두고 웹으로 옮긴다. 출처 글은 자료의 source 와 roadmapSources"""
    t = json.loads((ROOT / "data" / "requirements" / "tracks.json").read_text(encoding="utf-8"))
    assert t["source"] == "서울대학교 교과과정(2024학년도 기준) 전공별 교과목(학사)의 이수표준형태" and len(t["programs"]) >= 90
    ab = t["programs"]["animal-biotech"]
    assert ab["519.002"] == ["2-1"] and ab["5252.202A"] == ["2-2"]  # 동물생명공학전공 표: 칸 값만(과목 이름, 해설 글은 없음)
    assert all(re.fullmatch(r"[1-6]-[12]", k) for v in t["programs"].values() for ks in v.values() for k in ks)
    o = json.loads((ROOT / "data" / "requirements" / "offers.json").read_text(encoding="utf-8"))
    assert o["source"] == "서울대학교 수강편람(2021~2026학년도)"
    src = (ROOT / "scripts" / "export_web.py").read_text(encoding="utf-8")
    assert '"offers.json",\n                 "tracks.json"' in src
    s = out["sources"]
    assert s["file"] == ["권장 이수 학기: 서울대학교 교과과정(2024학년도 기준) 전공별 교과목(학사)의 이수표준형태",
                         "개설 학기와 권장 학년: 서울대학교 수강편람(2021~2026학년도)"]
    assert s["sameTerms"] and s["programs"] == ["tracks", "offers"]
    assert s["none"] == ["offers"] and s["otherProgram"] == ["offers"] and s["empty"] == []  # 고른 과정에 이수표준형태가 없으면 편람 줄만
    assert s["bare"] == ["권장 이수 학기: 서울대학교 교과과정(2024학년도 기준) 전공별 교과목(학사)의 이수표준형태", "개설 학기와 권장 학년: 서울대학교 수강편람(2022~2027학년도)"]


def test_tracks_match_programs():
    import roadmap_tracks as rt  # PDF 는 레포에 없어서 읽기는 조사 때만 돈다(pdfplumber)

    progs = [{"id": "ab", "unit": "식품·동물생명공학부", "program": "동물생명공학전공"}, {"id": "fb", "unit": "식품·동물생명공학부", "program": "식품생명공학전공"},
             {"id": "cbe", "unit": "화학생물공학부", "program": "화학생물공학부"}]
    tables = [{"dept": "525", "dept_name": "식품 동물생명공학부", "major": None, "rows": {1: {1: [], 2: [("M1702.000100", "**")]}}},
              {"dept": "525", "dept_name": "식품 동물생명공학부", "major": "동물생명공학전공", "rows": {2: {1: [("519.002", "*")], 2: [("500.301A", "*")]},
                                                                                     3: {1: [], 2: [("500.301A", "*")]}}},
              {"dept": "458", "dept_name": "화학생물공학부", "major": None, "rows": {2: {1: [("458.201", "*")], 2: []}}}]
    got = rt.match(tables, progs)
    assert got["ab"] == {"500.301A": ["2-2", "3-2"], "519.002": ["2-1"], "M1702.000100": ["1-2"]}  # 학과 전체 표는 그 학과 전공 모두에
    assert got["fb"] == {"M1702.000100": ["1-2"]} and got["cbe"] == {"458.201": ["2-1"]}
    assert rt.norm("물리⋅천문학부") == rt.norm("물리·천문학부") == "물리천문학부"


def test_grad_view_plan_feeds_roadmap(out):
    """update172(프론트엔드 12/3 ① 'gradView 가 과정마다 센 줄을 돌려줘'): view.plan 은 시트와 같은 셈의 줄(체크한 교양 과목은 교양으로)이고 view.taken 과 함께
    planRoadmap 에 그대로 넘긴다. 화면이 evaluateProgram 을 다시 부르면 체크한 교양 과목이 교양 학점에서 빠졌다"""
    v = out["viewPlan"]
    assert v["n"] == 1 and v["program"] == "animal-biotech" and v["role"] == "single" and v["same"] is True
    assert v["geView"] == v["geDirect"] + 3 and v["taken"] is True and v["placed"] is True


def test_spread_courses_by_term_target(out):
    """update172(프론트엔드 12/3 ④ '목표를 늦추면 과목은 앞 장에 몰리고 6학년 2학기는 0학점이야. 과목도 학기 목표 학점으로 고르게'):
    과목도 목표 학점(넣을 것 모두 ÷ 학기 수, 상한 안) 안의 학기부터 넣고, 목표 안에 자리가 없을 때만 상한까지 채운다"""
    one, two, more = out["spread"]
    assert one == [3, ["P1", "P2", "P3", "P4"], [3, 3, 3, 3]]  # 전에는 넷 다 첫 학기(12학점, 상한 18 안)
    assert two == [6, ["P1+P2", "P3+P4"], [6, 6]]
    assert more[1] == ["P1+P2+P3", "P4", "", ""] and sum(more[2]) == 40  # 일반선택 자리까지 40학점이면 목표 10: 과목 셋(9학점) 다음은 둘째 학기로


def test_design180_tags_actual_and_slots_left(out):
    """디자인 180판: 격년 태그, 시간 미정 태그(끝), 이미 나온 학기 편람에 없는 과목은 그 학기에 안 열림, 못 넣은 자리는 종류마다"""
    t = out["tags180"]
    assert t["N"] == ["2027-1", ["1학기만", "시간 미정"], False, True]
    assert t["J"] == ["2028-1", ["격년 1학기", "시간 미정"], True, True] and t["C"][1] == []
    a = out["actual"]
    assert a["C"] == ["2027-1", False] and a["N"] == ["2028-1", True]  # 2027-1 편람에 N 이 없다
    assert out["slotsLeft"] == [{"ge": 0, "major": 0, "free": 0}, {"ge": 12, "major": 0, "free": 0}]


def test_english_order_in_roadmap(out):
    """영어는 그 구간 단계부터 한 단계씩, 앞 단계 다음 학기 뒤로(update172). 영어 과목만큼 외국어 자리가 준다"""
    p0, p1, p2, p3 = out["engPlan"]
    assert p0 == {"courses": [["2026-1", "F21.100"], ["2026-2", "F21.101"]], "slots": 1}  # 기초영어 구간: 기초영어 → 대학영어 1
    assert p1 == {"courses": [["2026-1", "F21.101"]], "slots": 1}
    assert p2 == {"courses": [], "slots": 1}  # 대학영어 1 을 들었으면 영어는 끝
    assert p3["courses"] == [["2026-1", "F21.101"]]  # 수강부적격으로 들은 대학영어 2 는 없는 셈


def test_english_ineligible_cases(out):
    """사용자 12/3 'TEPS 270 에 대학영어 2 만 들었는데 충족'. 2025학년도 2학기 기초교양 수강편람 137~141쪽"""
    e = out["engEval"]
    assert e["only2"] == ["remaining", "1과목 남음", ["F21.202:order"], ["F21.202:order"], "2과목 남음"]  # 외국어 과목 수에서도 빠진다
    assert e["order"][:2] == ["met", "충족"] and e["order"][2] == []
    assert e["same"][2] == ["F21.202:same_term"] and e["same"][1] == "충족"  # 같은 학기 두 단계: 높은 쪽만
    assert e["direct2"][1:3] == ["충족", []]  # 구간 2 는 대학영어 2 부터 바로
    assert e["basicFirst"][2] == ["F21.101:order"] and e["basicThen"][1:3] == ["충족", []]  # 기초영어 구간은 기초영어 먼저
    assert e["lower"][2] == ["F21.101:lower"]  # 점수보다 낮은 단계
    assert e["noTerm"][1:3] == ["충족", []]  # 학기를 모르면 따지지 않는다
    assert out["inel"] == [["F21.201", "same_term"], ["F21.301", "order"], ["F21.302", "order"]]
