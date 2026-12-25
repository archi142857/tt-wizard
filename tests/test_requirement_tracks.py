"""첨단융합학부의 교과인증과정 트랙(update246): 세 트랙 가운데 하나를 채우는 줄(web/js/requirements.js evaluateTracks)과 로드맵의 트랙 자리. 계산은 tests/tracks_runner.mjs 가 한다.

규칙: 한 트랙에서 10학점 이상. '나의 미래 1'(옛 '3: 개척')과 트랙마다 이름이 정해진 두 과목 가운데 하나는 꼭 수강한다. 전공이나 교양 과목은 교과구분을 일반선택으로 바꿔야 트랙 학점이 된다."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="node 없음")
DIGITAL, DATA, SUSTAIN = "p-7fccc8d9", "p-8a8be90a", "p-1643f5b3"
FUTURE, INTERN, CAPSTONE, STUDY = "M3639.002800", "M3639.001200", "M3639.001000", "E31.103"  # 나의 미래 1, 연구 인턴십, 캡스톤 첨단융합연구, 학생자율연구: 탐구(교양 2학점)
OWN, OTHER = "M3634.000400", "M3638.003900"  # 디지털헬스케어 심화연구(제 전공의 전공선택), 혁신신약 창의 연구
STARTUP, RESEARCH, POLICY = "기술창업트랙", "창의연구트랙", "정책리더십트랙"


def rec(code, credits=3, cls="일선", grade="A0"):
    return {"code": code, "name": code, "credits": credits, "cls": cls, "dept": "첨단융합학부" if code.startswith("M363") else "", "level": "학사", "term": "2026-1", "grade": grade}


def tick(code, credits):
    """요건 시트에서 체크한 과목"""
    return {"code": code, "name": code, "credits": credits, "cls": "", "dept": "", "level": "학사", "term": None, "checked": True}


def case(*records, picks=((DIGITAL, 2026, "single"),), **plan):
    return {"picks": [list(p) for p in picks], "records": list(records), **({"plan": {"grade": 1, **plan}} if plan else {})}


first, research = rec(FUTURE, cls="전필"), (rec(FUTURE, cls="전필"), rec(INTERN), rec(CAPSTONE))
own, other = rec(OWN, cls="전선"), rec(OTHER, cls="전선")
INSIDE = ((DIGITAL, 2026, "parallel"), (DATA, 2026, "double"))  # 첨단융합학부 안의 복수전공
CASES = {
    "none": case(grade=1), "first": case(first), "near": case(*research), "study": case(*research, rec(STUDY, 2, "교양")), "own": case(*research, own), "either": case(*research, own, rec(STUDY, 2, "교양")),
    "free": case(*research, own, rec(STUDY, 2, "교양"), other), "short": case(first, rec(INTERN), own), "named": case(first, other, rec("M3637.001900", cls="전선"), rec("M3635.000800", cls="전선"), grade=1),
    "nofirst": case(rec(INTERN), rec(CAPSTONE), other, rec("M3637.001900", cls="전선")), "failed": case(rec(FUTURE, cls="전필", grade="F"), rec(INTERN), rec(CAPSTONE)),
    "ticked": case(tick(FUTURE, 3), tick(INTERN, 3), tick(CAPSTONE, 3), tick(STUDY, 2)), "both": case(first, rec(INTERN), own, rec("M3635.000800", cls="전선"), picks=INSIDE),
    "old": case(rec("M3639.000700", 2, "전필"), picks=((SUSTAIN, 2024, "single"),)), "older": case(rec("M3639.000100", cls="전필"), picks=((SUSTAIN, 2024, "single"),), grade=1),
    "pick": case(swaps={INTERN: None}), "picks": case(swaps={INTERN: None, CAPSTONE: None, STUDY: None}), "mine": case(swaps={OWN: None}), "st": case(picks=((SUSTAIN, 2026, "single"),), grade=1),
    "st-pick": case(picks=((SUSTAIN, 2026, "single"),), swaps={"M3636.001700": None}), "full": case(picks=INSIDE, seasonal=True), "second": case(grade=2, seasonal=True),
}


@pytest.fixture(scope="module")
def out(tmp_path_factory):
    if not (ROOT / "web" / "data" / "semesters" / "2026-1.json").exists():
        pytest.skip("web/data 가 없다(python scripts/export_web.py)")
    f = tmp_path_factory.mktemp("tracks") / "cases.json"
    f.write_text(json.dumps(list(CASES.values()), ensure_ascii=False), encoding="utf-8")
    r = subprocess.run([NODE, str(ROOT / "tests" / "tracks_runner.mjs"), str(ROOT), str(f)], capture_output=True, text=True, cwd=ROOT, timeout=300, encoding="utf-8")
    assert r.returncode == 0, r.stderr
    return dict(zip(CASES, json.loads(r.stdout), strict=True))


def test_nearest_track(out):
    """남은 양은 가장 가까운 트랙의 것이고, 똑같이 가까우면 어느 트랙인지 정하지 않는다. 시트의 과목 차례는 자료 그대로다(체크할 때 줄이 움직이지 않는다)"""
    none, one, near = out["none"], out["first"], out["near"]
    assert none["value"] == "10학점 남음" and none["undecided"] and list(none["groups"]) == [STARTUP, RESEARCH, POLICY] and {g["value"] for g in none["groups"].values()} == {"10학점 남음"}
    assert one["value"] == "7학점 남음" and one["undecided"] and one["progress"] == {"have": 3, "need": 10, "unit": "학점"} and FUTURE not in one["missing"]
    assert near["summary"] == f"{RESEARCH} · 1학점 남음" and not near["undecided"] and near["progress"]["have"] == 9
    assert near["groups"][RESEARCH]["counted"] == [FUTURE, INTERN, CAPSTONE] and near["groups"][STARTUP]["value"] == "7학점 남음"
    assert set(near["missing"]) == set(near["groups"][RESEARCH]["order"]) - {FUTURE, INTERN, CAPSTONE}  # 가까운 트랙의 과목만 고른다
    assert all(x["groups"][RESEARCH]["order"] == none["groups"][RESEARCH]["order"] for k, x in out.items())
    assert all(x["alone"] for k, x in out.items() if k not in ("both", "full"))  # 앱의 요건 추천(evaluateProgram 만 부른다)도 같다


def test_courses_moved_to_the_track(out):
    """전공이나 교양인 과목은 옮기면 트랙 하나가 다 찰 때만 옮긴 것으로 본다. 그만큼 전공이나 교양 학점에서 빠진다"""
    study, own_, either, free = out["study"], out["own"], out["either"], out["free"]
    assert study["state"] == "met" and study["summary"] == RESEARCH and study["groups"][RESEARCH]["moved"] == {STUDY: "ge"} and study["credits"] == {"total": 11, "ge": 0, "general": 11, "majors": [0]}
    assert {g["value"] for g in study["groups"].values()} == {"충족", ""}  # 채우지 않은 트랙에는 값을 두지 않는다
    assert own_["state"] == "met" and own_["groups"][RESEARCH]["moved"] == {OWN: "major"} and own_["credits"]["majors"] == [0] and own_["gpa"] == [[]]  # 전공 평점에서도 빠진다
    # 어느 쪽이든 되면 학점이 적은 것만 옮기고, 옮기지 않아도 차면(혁신신약 창의 연구는 디지털헬스케어전공의 전공 학점이 아니다) 그대로 둔다
    assert either["groups"][RESEARCH]["moved"] == {STUDY: "ge"} and either["groups"][RESEARCH]["why"] == {OWN: "major"} and either["credits"]["majors"] == [3] and either["gpa"] == [[OWN]]
    assert free["state"] == "met" and free["groups"][RESEARCH]["moved"] == {} and free["groups"][RESEARCH]["why"] == {OWN: "major", STUDY: "ge"} and free["credits"]["ge"] == 2
    short = out["short"]  # 다 옮겨도 모자라면 전공 학점으로 둔다
    assert short["summary"] == f"{RESEARCH} · 4학점 남음" and short["groups"][RESEARCH]["why"] == {OWN: "major"} and short["credits"]["majors"] == [3]


def test_named_courses(out):
    """학점이 차도 '나의 미래 1'과 이름이 정해진 과목이 없으면 그 과목만 남는다. 센 값은 늘 학점이고 기준까지만이다. F 는 계산하지 않는다"""
    named, nofirst = out["named"], out["nofirst"]
    assert named["summary"] == f"{RESEARCH} · 필수 1과목 남음" and named["missing"] == [INTERN, CAPSTONE] and named["credits"]["general"] == 12
    assert nofirst["value"] == "필수 1과목 남음" and nofirst["missing"] == [FUTURE]
    assert named["progress"] == {"have": 10, "need": 10, "unit": "학점"} and named["groups"][RESEARCH]["value"] == "필수 1과목 남음"
    assert out["failed"]["value"] == "4학점 남음" and out["failed"]["groups"][RESEARCH]["counted"] == [INTERN, CAPSTONE]


def test_checked_and_old_courses(out):
    """시트에서 체크한 학생자율연구는 트랙에서 체크한 것이라 교양으로 보지 않는다. 옛 '나의 미래 3: 개척'은 '1'의 자리에 들고 '1: 탐색'은 들지 않는다"""
    ticked, old, older = out["ticked"], out["old"], out["older"]
    assert ticked["state"] == "met" and ticked["groups"][RESEARCH]["counted"] == [FUTURE, INTERN, CAPSTONE, STUDY] and ticked["groups"][RESEARCH]["moved"] == {} and ticked["credits"]["ge"] == 0
    assert old["value"] == "8학점 남음" and old["groups"][POLICY]["counted"] == [FUTURE] and old["rows"]["sti-future3"] == "충족"
    assert older["value"] == "10학점 남음" and older["rows"]["sti-future1"] == "충족" and older["rows"]["sti-future3"] == "1과목 남음"
    assert older["plan"]["chosen"][FUTURE] == ["sti-future3"]  # 로드맵이 '1: 탐색 및 개척'을 넣는다


def test_double_major_inside_the_college(out):
    """두 전공이 저마다 전공 학점으로 센 심화연구 둘을 옮기면 트랙이 찬다. 트랙 줄은 주전공에만 있다"""
    both = out["both"]
    assert both["state"] == "met" and both["groups"][RESEARCH]["moved"] == {OWN: "major", "M3635.000800": "major"} and both["credits"]["majors"] == [0, 0] and both["gpa"] == [[], []]


def test_slots_in_the_roadmap(out):
    """어느 트랙을 할지는 학생이 정한다: 로드맵은 과목 대신 고를 자리를 두고, 따로 확인할 요건에는 적지 않는다. 자리의 학점은 일반선택 학점이라 졸업 학점은 그대로다"""
    plan = out["none"]["plan"]
    assert plan["ok"] and plan["sum"] == 130 and plan["major"] == 60 and "sti-track" not in plan["notes"] and plan["rows"] == {} and plan["chosen"][FUTURE] == ["sti-future1"]
    assert {(s["kind"], s["name"], s["group"]) for s in plan["slots"]} == {("free", "교과인증과정 트랙", None)} and sum(s["credits"] for s in plan["slots"]) == 7 and sum(s["count"] for s in plan["slots"]) == 3
    assert all(s["grade"] >= 3 for s in plan["slots"])
    alts = plan["slots"][0]["alts"]
    # 고를 과목: 이름이 정해진 과목부터. 이미 넣은 과목(나의 미래 1, 전공선택으로 넣은 심화연구)과 닫힌 옛 과목은 없다
    assert alts[0] == "M3639.001100" and not {FUTURE, "M3639.000700", "054.001"} & set(alts) and not set(alts) & (set(plan["at"]) - {FUTURE}) and {STARTUP, RESEARCH, POLICY} < set(plan["slots"][0]["tags"])
    assert out["named"]["plan"]["slots"] == [] or all(set(s["alts"]) == {INTERN, CAPSTONE} for s in out["named"]["plan"]["slots"])


def test_slots_stand_in_regular_terms(out):
    """계절학기로 넘칠 것이 있으면 교양과 일반선택 자리가 가고, 고를 과목이 정규 학기에 열리는 트랙 자리는 정규 학기에 둔다(update248). 아직 열린 적 없는 전공필수 과목의 교과구분은 전필이다"""
    plan = out["second"]["plan"]
    assert plan["ok"] and plan["slots"] and sum(s["credits"] for s in plan["slots"]) == 7 and not [s for s in plan["slots"] if s["term"][-1] in "SW"]
    assert plan["cls"]["M3639.002600"] == "전필"


def test_picking_in_a_slot(out):
    """자리에서 고르면 그 과목이 일반선택 과목으로 들어가고 자리는 그 트랙의 남은 만큼으로 준다"""
    one, three = out["pick"]["plan"], out["picks"]["plan"]
    assert one["swapped"] == [{"code": INTERN, "from": None}] and one["rows"][INTERN]["cls"] == "일선" and one["sum"] == 130 and one["major"] == 60
    assert {s["group"] for s in one["slots"]} == {RESEARCH} and sum(s["credits"] for s in one["slots"]) == 4 and all(set(s["alts"]) <= set(out["none"]["groups"][RESEARCH]["order"]) for s in one["slots"])
    assert len(three["swapped"]) == 3 and three["slots"] == [] and three["rows"][STUDY]["cls"] == "일선" and three["sum"] == 130
    # 제 전공의 심화연구를 고르면 일반선택이 되고 전공 60학점은 다른 과목으로 채운다
    mine = out["mine"]["plan"]
    assert mine["rows"][OWN]["cls"] == "일선" and mine["chosen"][OWN] == ["sti-track"] and mine["major"] == 60 and mine["sum"] == 130
    # 지속가능기술전공은 창의연구가 전공 고르기 줄에도 있다: 트랙에 고르면 그 줄은 다른 과목을 넣는다
    row = lambda x: [c for c, rows in out[x]["plan"]["chosen"].items() if "st-choose-a" in rows]
    assert row("st") == ["M3636.001700"] and row("st-pick") == ["M3636.001200"] and out["st-pick"]["plan"]["chosen"]["M3636.001700"] == ["sti-track"]
    assert sum(s["credits"] for s in out["st"]["plan"]["slots"]) == 7 and sum(s["credits"] for s in out["st-pick"]["plan"]["slots"]) == 4


def test_slots_when_terms_are_full(out):
    """학부 안의 복수전공(145학점)처럼 학기가 꽉 차면 계절학기도 쓰는데, 고를 과목이 열린 적 있는 여름학기뿐이다(학생자율연구). 겨울학기에는 두지 않는다"""
    plan = out["full"]["plan"]
    assert plan["ok"] and sum(s["credits"] for s in plan["slots"]) == 7 and not [s for s in plan["slots"] if s["term"].endswith("W")] and len([s for s in plan["slots"] if s["term"].endswith("S")]) <= 1
