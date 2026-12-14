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
    assert o[5] == {"1": [], "2": [2023, 2024, 2025, 2026], "S": [], "W": []} and o[6] == "전필" and o[7] is None  # 계절학기 칸이 없으면 빈 목록(update175)
    assert out["terms"] == [["2026-2", "2027-1", "2027-2", "2028-1"], ["2027-1", "2027-2"], []]
    assert out["target"] == ["2028-2", "2027-1", "2027-1"]  # 4학년 2학기, 지났으면 첫 학기
    # 재학연한 끝(update175, 학칙 제53조): 25학번은 8학년 2학기(2032-2)까지, 학번을 모르면 첫 학기 해부터 8해(16학기). 179판의 6학년 2학기는 사용자 12/3 로 넓혔다
    assert out["targets"][0][0] == "2027-1" and out["targets"][0][-1] == "2032-2" and out["targets"][1] == 16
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
    hist = tmp_path / "history"
    hist.mkdir()
    for name in ("2024-1", "2024-2", "2025-1", "2025-S", "2025-2", "2026-1"):
        (hist / f"{name}.xls").write_bytes(b"")
    # history 에 없는 학기는 data/raw 의 날짜별 편람 가운데 가장 늦은 것(update175). history 에 있는 학기의 날짜별 편람은 쓰지 않는다
    for name in ("2026-W_2026-11-13_0008", "2026-W_2026-11-28_0613", "2026-1_2026-03-02_1200", "2019-W_2019-11-01_0000"):
        (tmp_path / f"{name}.xls").write_bytes(b"")
    data = {"2024-1": {"A": [(3, "전필"), (3, "전필")], "B": [(0, "교양")]}, "2024-2": {"A": [(2, "전선")]},
            "2025-1": {"C": [(1, "전선"), (2, "전선"), (2, "전선")]}, "2025-S": {"A": [(0, "교양")], "S": [(2, "전선")]}, "2025-2": {},
            "2026-1": {"A": [(4, "전필"), (0, "전필")]}, "2026-W_2026-11-28_0613": {"B": [(0, "교양")], "S": [(1, "전필")]}}
    d = ro.build(hist, 2024, reader=lambda f: data[f.stem])
    assert d["years"] == [2024, 2026] and d["terms"] == ["2024-1", "2024-2", "2025-1", "2025-S", "2025-2", "2026-1", "2026-W"]
    assert d["courses"]["A"] == [4, "101", "100", "전필", "010", "000"]  # 학년과 교과구분은 마지막으로 열린 정규 학기(2026-1) 값, 계절학기 비트는 끝 두 칸
    assert d["courses"]["B"] == [0, "100", "000", "교양", "000", "001"] and d["courses"]["C"] == [2, "010", "000", "전선"]  # 계절학기에 안 열렸으면 넷째 칸까지
    assert d["courses"]["S"] == [1, "000", "000", "전필", "010", "001"]  # 계절학기에만 열렸으면 마지막 계절학기 값


def test_offers_file_and_export():
    d = json.loads((ROOT / "data" / "requirements" / "offers.json").read_text(encoding="utf-8"))
    assert d["years"][0] == 2021 and len(d["courses"]) > 4000 and {"2025-S", "2025-W", "2026-W"} <= set(d["terms"])
    assert d["courses"]["F11.101"][4:] and len([v for v in d["courses"].values() if len(v) == 6]) > 300  # 글쓰기는 계절학기에도 열린다(update175)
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
                         "선이수: 서울대학교 농업생명과학대학 학생회 전공로드맵(각 전공 사무실 검토, 2025년 1월)",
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


def test_u175_terms_targets_and_names(out):
    """update175(사용자 12/3 '졸업 목표는 최대 학년까지로 해줘. 6학년으로 제한하지 말고', '계절학기도 넣어줘야 함'): 학기 목록, 재학연한 끝, 넣은 학년, 학기 이름"""
    u = out["u175"]
    assert u["terms"][0] == ["2027-1", "2027-S", "2027-2", "2027-W", "2028-1", "2028-S"]  # 목표(2028-1) 바로 뒤 여름학기까지(8월 졸업)
    assert u["terms"][1][0] == "2027-S" and u["terms"][2][0] == "2027-1"  # 지금이 1학기면 그 여름학기도, 지금이 겨울학기면 그 겨울학기는 빼고
    assert u["terms"][3] == ["2027-1", "2027-2"] and u["terms"][4] == []  # 계절학기를 안 쓰면 정규 학기만
    assert u["targets"] == ["2032-2", "2033-2", "2031-2", "2032-2", 0, "2034-2"]  # 학사 8년, 복수전공이나 연합전공은 9년, 넣은 학년으로 셈, 이미 지났으면 []
    assert u["dflt"] == ["2027-2", "2027-1", "2028-2"]  # 처음 목표 4학년 2학기도 넣은 학년으로(지났으면 첫 학기)
    assert u["names"] == ["3학년 1학기", "3학년 여름학기", "3학년 겨울학기", "3학년 1학기", "2027년 1학기", "2027년 1학기"]
    assert u["offer"][0]["S"] == [2023, 2024, 2025, 2026] and u["offer"][1]["open"] and not u["offer"][2]["open"]
    assert u["offer"][3] == [] and not u["offer"][4]["open"]  # 계절학기 칸이 없는 과목은 계절학기에 안 열린다
    assert u["gradeAt"][0][0] == ["2027-1", 3, 5] and u["gradeAt"][1][0] == ["2027-1", 8]  # 2020학번이라도 2026년에 2학년이면 2027-1 은 3학년


def test_u175_seasonal_overflow_and_verdict(out):
    """계절학기는 정규 학기에 못 넣는 과목과 자리만(학기당 9학점), 목표까지 다 넣었나(ok, short), 가장 이른 목표"""
    on, off, roomy = out["u175"]["season"]
    by = {c: t[0] for t in on["terms"] for c in t[4]}
    assert by["SO"] == "2027-S" and by["Q5"] == "2027-S" and by["Q6"] == "2027-W"  # 여름에만 열리는 과목, 넘친 과목, 여름 편람에서 SO 와 겹친 과목은 겨울로
    assert [t[0] for t in on["terms"] if not t[2]] == ["2027-1", "2027-2"] and all(t[3] <= 9 for t in on["terms"] if t[2])
    assert ["2027-W", "W", True, 3, ["Q6"], ["Q6"]] in on["terms"]  # 겨울 편람이 없으면 시간 미정
    assert on["ok"] and on["short"] == {"courses": 0, "credits": 0}
    assert not off["ok"] and off["short"] == {"courses": 3, "credits": 9} and ["SO", "not_offered"] in off["left"]  # 계절학기를 안 쓰면 못 넣는다
    assert roomy["ok"] and all(not t[2] for t in roomy["terms"])  # 정규 학기로 다 들어가면 계절학기는 없다
    assert out["u175"]["slots"]["ok"] and out["u175"]["slotsTerms"] == [["2027-1", []], ["2027-S", ["free:6x2"]], ["2027-2", []], ["2027-W", ["free:6x2"]]]
    e = out["u175"]["earliest"]
    assert e["six"] == ["2028-1", True, 3] and e["linear"] == "2028-1"  # 둘로 나눠 찾은 것과 하나씩 늦춰 본 것이 같다
    assert e["so"] is None and e["last"] is None  # 목표를 늦춰도 안 되면(열리지 않는 과목), 더 늦출 목표가 없으면 null


def test_u175_real_data_seasonal(out):
    """레포 자료(사례 4): 4학년 2학기까지 정규 학기로는 27학점이 모자라고, 계절학기를 켜면 9학점 안에서 넣어 다 들어간다. 목표를 늦추면 계절학기는 안 쓴다"""
    r = out["u175"]["real"]
    assert r["off"] == [False, {"courses": 0, "credits": 27}]
    assert r["on"][0] is True and r["on"][1] == {"courses": 0, "credits": 0} and r["on"][2] and all(c <= 9 for _, c in r["on"][2])
    assert r["regularSame"] and r["late"] == [True, 0]


def test_u175_foreign_taught_courses(out):
    """외국어 진행 강좌(사용자 12/3 '이건 수강하는 과목 중에 외국어 강좌가 있으면 채워지는 건데 왜 확인을 못하냐. 이것도 되게 해줘'): 강의 언어로 넣은 과목의 외국어 분반을 고른다"""
    f = out["u175"]["foreign"]
    assert f["two"]["marked"] == [["2027-1", "A", ["외국어 진행"], ["001"], "required"], ["2027-2", "X1", ["외국어 진행"], ["001"], "elective"]]  # 전공 조건 먼저, 그다음 아무 과목
    assert f["two"]["foreignLeft"] == [] and not f["two"]["noted"] and f["two"]["credits"] == f["base"]  # 다 채우면 과목이 아닌 요건에서 빠지고, 학점은 그대로
    assert f["eng"]["marked"] == [["2027-2", "X1", ["영어 진행"], ["001"], "elective"]]  # 영어만 세는 줄: 중국어 분반(A)은 안 세고, 전공 전선 X1 이 전공 조건까지
    assert f["eng"]["slots"] == [["2028-1", "외국어 진행 강좌", "영어", 1, 3]]  # 남은 하나는 일반선택 자리를 그 줄의 자리로
    assert f["free"]["slots"] == [["2028-1", "외국어 진행 강좌", "any", 3, 9]] and f["free"]["foreignLeft"] == []
    assert f["none"]["noted"] and f["none"]["marked"] == [] and f["none"]["slots"] == []  # 강의 언어 자료가 없으면 지금처럼
    mm = f["majorMiss"]  # 전공 과목으로 채울 수 없으면 그 하나는 남겨 두고(ok 아님) 과목이 아닌 요건에도
    assert mm["slots"] == [["2028-1", "외국어 진행 강좌", "any", 1, 3]] and mm["noted"]
    assert mm["foreignLeft"] == [{"program": "p", "row": "fl", "name": "외국어 진행 강좌", "left": 1, "unit": "과목", "majorLeft": 1, "majorUnit": "과목"}]
    r = out["u175"]["realForeign"]  # 레포 자료: 25학번 동물생명공학전공(3과목, 전공 1과목)
    assert r["left"] == {"left": 3, "unit": "과목", "majorLeft": 1, "majorUnit": "과목", "lang": "any", "exclude": []}
    assert r["foreignLeft"] == [] and not r["noted"] and r["marked"] == 3 and r["major"]  # 전공 과목 하나는 넣은 전공 과목의 영어 분반으로


def test_u177_new_foreign_courses_and_season_window(out):
    """update177(프론트엔드 12/3): ① 외국어 분반 과목을 새로 넣는 두 길이 멈추지 않는다(전에는 분반을 빠뜨려 'why.find is not a function')
    ② 첫 학기 앞 계절학기는 수강신청이 끝났으면 뺀다(calendar.json registration, 모르는 학기는 그 해 보통 끝나는 날)"""
    u = out["u177"]
    assert u["added"] == [["2027-1", "GB", "choice", ["002"], ["외국어 진행"], ["geopt", "fl"]], ["2027-2", "M9", "elective", ["002"], ["외국어 진행"], ["total", "fl"]]]
    assert u["foreignLeft"] == [] and not u["noted"] and u["ok"] and u["geSlots"] == []  # 교양 자리는 그 목록의 외국어 분반 과목(GB)으로 바뀌었다
    assert u["newMajor"] == {"added": [["2027-2", "M9", ["002"], "외국어 진행 강좌"]], "credits": [9, 6], "free": [3, 3], "ok": True}  # 일반선택 자리 하나를 전공 과목으로
    assert u["season"][0] == ["2027-1", "2027-S"] and u["season"][1] == ["2026-W", "2027-1", "2027-S"]  # 12/3 은 2026-W 수강신청(10/27~11/3)이 끝남, 10/1 은 아직
    assert u["season"][2] == ["2027-2", "2027-W"] and u["season"][3] == ["2027-S", "2027-2", "2027-W"]  # 자료에 없는 2027-S 는 보통 끝나는 날(5/13)까지
    assert u["season"][4] == [True, False, True, False]


# ---------------------------------------------------------------- update178: 학과 안내의 권장 학기와 선이수

def test_prereq_links_and_sources(out):
    """선이수는 고른 과정의 것만, 두 과정에 다 있으면 필수 쪽. 출처 줄은 권장 학기와 선이수가 같은 문서면 하나(라이팅 12/15)"""
    u = out["u178"]
    assert u["links"] == [{"D": ["A recommended"], "F": ["E required 2028-1"]}, {"D": ["A0 required", "C recommended"], "F": ["E required 2028-1"]}, {}, 0]
    both, after = "권장 이수 학기와 선이수: 가학과 홈페이지", "선이수: 나학과 홈페이지"
    assert u["sources"] == [["권장 이수 학기: 책자", both, after], ["권장 이수 학기: 책자", both], [after], []]


def test_prereq_order_in_plan(out):
    u = out["u178"]
    order, one_term, took = u["required"]
    assert order == [[["P2"], ["P1 <P2 선이수 피과목나"]], []]  # 필수는 앞 과목 다음 학기에, 태그도 붙는다
    assert one_term == [[["P2"]], ["P1 prereq"]] and took == [[["P1 <P2"]], []]  # 학기가 하나뿐이면 못 넣고, 앞 과목을 들었으면 바로
    assert u["recommended"] == [[[["P2"], ["P1 <P2"]], []], [[["P1", "P2"]], []]]  # 권장은 되도록 차례로, 자리가 없으면 같은 학기에(화살표는 없다)
    assert u["later"] == [[[["P1", "P2"]], []], [[["P2"]], ["P1 prereq"]]]  # 2028-1 부터 필수: 그 전 학기에는 권장, 그 학기부터는 필수
    assert u["outside"] == [[["P1"], ["P2"]], []] and u["cycle"] == [[["P1", "P2"]], []]
    assert u["repo"]["arrows"] == [True, True]


def test_choose_rows_general_rows_and_renumbered_courses(out):
    u = out["u178"]
    assert u["choose"] == [["P1", "P2"], ["P1", "P2"], ["P1", "P2", "P3"], ["P2"]]  # 모자란 과목 수와 학점이 다 찰 때까지, closed 는 뒤로
    assert u["general"] == [1, 2]  # 일반선택이 되는 과목은 전공 학점을 채우지 않는다
    assert u["renumbered"] == [[["NOW"], ["NEW"]], ["GONE not_offered"], ["OLD", "NEW"], ["Z"]]
    r = u["repo"]
    assert r["closed"] == [["M1587.001500", 2]]  # 화학생물공학부 2021학번 복수전공: 폐지된 물질 및 에너지 수지(1학기) 대신 화학생물공학의 이해(2학기)
    assert r["inorganic"] == [["458.311A", 2]]
    assert r["phys"] == [["M1419.001300", 1], ["M2173.004300", 1]] and r["physLeft"] == []  # 역학 1, 양자물리 1 은 2024년부터 새 번호


def test_slot_credits_are_whole(out):
    """과목 수와 학점을 같이 적은 교양 줄(6과목 20학점). 전에는 자리가 3.33…학점씩이라 남은 자리가 '21.333…학점'으로 나왔다"""
    six, two, last, narrow = out["u178"]["mixed"]
    assert six == [[[10, 3], [4, 1], [3, 1], [3, 1]], 0, [10, 4, 3, 3]]  # 4, 4, 3, 3, 3, 3 이고 합은 20
    assert two == [[[3, 1], [2, 1]], 0, [3, 2, 0, 0]]
    assert last[0] == [[3, 1]]  # 한 과목만 남았으면 평균을 반올림
    assert narrow[0] == [[3, 1]] * 4 and narrow[1] == 8  # 못 넣은 자리도 정수


def test_read_department_tables(tmp_path):
    """자료 조사의 학기표와 선이수 표 읽기: 빼는 칸(번호 모름, 변경 예고, 무순서, 그림이 틀린 칸, 같은 학기 칸, 개편안)과 시행 학기"""
    import roadmap_tracks as rt

    f = tmp_path / "학기표.csv"
    head = "과정 id,과목 번호,학년,학기,배치 유형\n"
    f.write_text(head + "p,M3639.001500,1,2,과목\np,M3639.001700,2,1~2,과목\np,M3639.001800,무순서,무순서,과목\np,모름,2,1,과목\np,M3639.001900,3,1,변경 예고\n"
                 "chem-bio-eng,458.311A,3,1,과목\nchem-bio-eng,458.306,3,2,과목\nchem-bio-eng,458.306,4,1,과목\n", encoding="utf-8-sig")
    assert rt.read_csv(f) == {"chem-bio-eng": {"458.306": ["3-2", "4-1"]}, "p": {"M3639.001500": ["1-2"], "M3639.001700": ["2-1", "2-2"]}}
    assert [rt.since(x) for x in ("2027-1부터", "2028학년도부터", "2027-2부터 필수", "", None)] == ["2027-1", "2028-1", "2027-2", None, None]
    g = tmp_path / "선이수.csv"
    g.write_text("과정 id,앞 과목 번호,뒤 과목 번호,필수인지 권장인지,시행 시점,비고\n"
                 "p,M3639.001500,M3639.001700,필수,2028학년도부터,\np,M3639.001700,M3639.001500,권장,,\np,M3639.001500,M3639.001700,권장,,\n"
                 "p,모름,M3639.001700,필수,,\np,M3639.002000,M3639.001900,권장,,2027학년도 개편안\np,M3639.002200,M3639.002300,권장,,\n"
                 "q,M3639.001500,M3639.001700,권장,,\n", encoding="utf-8-sig")
    cells = {"p": {"M3639.002200": ["2-1"], "M3639.002300": ["2-1"]}}
    got, cut = rt.read_prereqs(g, cells, ["p"])
    assert got == {"p": {"M3639.001500": [{"code": "M3639.001700", "kind": "recommended"}],
                         "M3639.001700": [{"code": "M3639.001500", "kind": "required", "from": "2028-1"}]}}
    assert cut == {"번호 모름": 1, "개편안": 1, "같은 학기 칸": 1}
    data = rt.with_more({"programs": {}, "prereqs": [{"source": "옛", "programs": {"p": {}}}, {"source": "남", "programs": {"q": {}}}]}, {"source": "새", "programs": {"p": {}}}, "prereqs")
    assert [x["source"] for x in data["prereqs"]] == ["남", "새"]  # 같은 과정의 옛 안내만 바뀐다


def test_booklet_numbers_and_misprints():
    """2024 책자의 번호 꼴과 오타(2026-12-15): 앞뒤가 잘린 번호('5878.0014', 'L0440.000')가 들어가지 않는다"""
    import roadmap_tracks as rt

    read = lambda text: [m.group(1) for m in rt.CODE.finditer(rt.TYPO.sub(lambda m: rt.TYPOS[m.group(0)], text))]
    assert read("M15878.001400 반도체 소재 및 공정\nM1587.000300 물질") == ["M1587.001400", "M1587.000300"]
    assert read("538.301* 환경경영학\n38.301* 환경경영학") == ["538.301", "538.301"]
    assert read("500.E304* 농업교육학개론 500.E305 교육봉사활동 L0440.000600 T2183.000100 F34.104L 5252.202A") == [
        "500.E304", "500.E303", "L0440.000600", "T2183.000100", "F34.104L", "5252.202A"]


def test_tracks_file_links():
    """tracks.json 의 선이수: 번호와 종류가 바르고, 과정 안에서 돌고 돌지 않는다. 화학생물공학부는 2026학년도 이수체계도가 책자를 덮는다"""
    import roadmap_tracks as rt

    t = json.loads((ROOT / "data" / "requirements" / "tracks.json").read_text(encoding="utf-8"))
    ids = {f.stem for f in (ROOT / "data" / "requirements" / "programs").glob("*.json")}
    assert all(rt.CODE.fullmatch(c) for c in {c for x in [t, *t["more"]] for v in x["programs"].values() for c in v})
    assert "5878.0014" not in t["programs"]["chem-bio-eng"]
    seen = set()
    for x in t["prereqs"]:
        assert x["source"].startswith("서울대학교 ") and "누리집" not in x["source"] and x["checked_on"]
        for pid, links in x["programs"].items():
            assert pid in ids and pid not in seen  # 한 과정은 한 안내에만
            seen.add(pid)
            before = {b: {p["code"] for p in ps} for b, ps in links.items()}
            for b, ps in links.items():
                for p in ps:
                    assert rt.CODE.fullmatch(b) and rt.CODE.fullmatch(p["code"]) and p["kind"] in ("required", "recommended") and set(p) <= {"code", "kind", "from"}
                    assert "from" not in p or re.fullmatch(r"20\d\d-[12]", p["from"])
            left = dict(before)  # 앞 과목이 다 빠진 것부터 지워 나가서 남는 것이 없으면 도는 곳이 없다
            while left:
                free = [b for b, ps in left.items() if not ps & set(left)]
                assert free, (pid, left)
                for b in free:
                    del left[b]
    assert {"animal-biotech", "chem-bio-eng", "life-sciences", "p-76b45405"} <= seen
    cells = rt.cells_of(t)["chem-bio-eng"]
    assert cells["458.311A"] == ["3-2"] and cells["458.402"] == ["3-2"] and cells["400.313"] == ["4-2"] and cells["M1587.001400"] == ["4-1"]
    life = next(x["programs"]["life-sciences"] for x in t["prereqs"] if "life-sciences" in x["programs"])
    assert {"code": "F35.104L", "kind": "required"} in life["M1410.000100"] and "300.313" not in {p["code"] for p in life.get("300.319", [])}
