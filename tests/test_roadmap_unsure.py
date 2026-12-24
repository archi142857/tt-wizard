"""자료가 '부분'이나 '충돌'인 전공 줄의 과목을 로드맵에 넣는 것과 전공 학점을 채운 전선 바꾸기(web/js/requirements.js planRoadmap, update231), 확인되지 않은 전공 학점 채우기(update234) 시험. 손으로 만든 과정은 tests/roadmap_unsure_runner.mjs 에 있다."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="node 없음")


@pytest.fixture(scope="module")
def out():
    need = [ROOT / "web" / "data" / "semesters" / "2026-1.json", ROOT / "web" / "data" / "requirements" / "course_map.json"]
    if not all(p.exists() for p in need):
        pytest.skip("web/data 가 없다(python scripts/export_web.py)")
    r = subprocess.run([NODE, str(ROOT / "tests" / "roadmap_unsure_runner.mjs"), str(ROOT)], capture_output=True, text=True, cwd=ROOT, timeout=300, encoding="utf-8")
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def moved(a, b, but=()):
    """두 로드맵에서 학기가 달라졌거나 한쪽에만 있는 과목(but 은 빼고)"""
    return sorted(c for c in {*a["at"], *b["at"]} - set(but) if a["at"].get(c) != b["at"].get(c))


def test_unsure_major_rows_are_planned_with_a_tag(out):
    got, sure = out["unsure"], out["certain"]
    assert got["at"] == sure["at"] and got["kind"] == sure["kind"] and got["ok"]  # 확실한 줄일 때와 같은 자리
    # 확실한 줄도 부르는 S 에는 달지 않는다. B 의 필수 선이수 K 는 B 와 같다
    assert got["check"] == got["tagged"] == ["A", "B", "D", "E", "K"] and sure["check"] == sure["tagged"] == []
    assert got["alts"] == {"D": ["pick", ["F"]], "E": ["pick", ["F"]]}  # 몇 중 몇이면 바꿀 수도 있다
    # 과목을 다 넣은 줄은 알림에서 빠지고, 넣지 않는 줄은 그대로: 미확인, 문장형 조건, 기타 조건, 목록을 다 들어도 모자란 줄, 기준 수가 없는 줄
    assert [n[0] for n in got["notes"]] == ["unknown", "words", "other", "over", "free"] and sure["notes"] == []
    assert out["credits"]["check"] == ["A", "B", "K", "S"]  # 학점으로 적은 줄


def test_unsure_rows_partly_taken_closed_or_full(out):
    assert sorted(out["half"]["at"]) == ["B", "E", "K", "S"] and out["half"]["notes"] == []
    assert out["done"]["at"] == {} and [n[0] for n in out["done"]["notes"]] == ["core", "pick"]  # 다 들었으면 전처럼 확인만
    # 이제 안 열리는 과목은 못 넣은 과목으로 치지 않고 알림으로 남긴다. 확실한 줄이면 못 넣은 과목이다
    assert out["closed"]["at"] == {"A": "2027-1"} and out["closed"]["left"] == [] and out["closed"]["ok"] and out["closed"]["notes"] == [["history", "자료 부분"]]
    assert out["closedSure"]["left"] == [["C", "not_offered", False]] and not out["closedSure"]["ok"]
    assert out["onlyClosed"]["at"] == {} and out["onlyClosed"]["notes"] == [["history", "자료 부분"]]
    # 자리가 없으면 못 넣은 과목이고 거기에도 표시가 있다
    assert out["full"]["left"] == [["S", "full", True], ["B", "prereq", True]] and not out["full"]["ok"]


def test_electives_can_be_swapped(out):
    fill = out["fill"]
    assert {c for c, k in fill["kind"].items() if k == "elective"} == {"X1", "X4", "X5", "X6", "X7", "X8"}
    # 이 줄을 채울 수 있는 전선 모두에서 고른다. 다른 과목(X7)이 꼭 먼저 들어야 하는 X1 은 바꿔도 도로 들어와서 목록이 없다
    assert fill["alts"] == {"D": ["pick", ["E", "F"]], **{c: ["major-total", ["X2", "X3", "E", "F"]] for c in ("X4", "X5", "X6", "X7", "X8")}}
    assert out["fillFew"]["alts"]["X1"][1] == ["X2", "X3", "E", "F"] and out["fillFew"]["alts"]["X5"][1] == ["X7", "X2", "X3", "E", "F"]  # X1 대신 X7 을 넣으면 X1 이 도로 들어온다
    one = out["fillOne"]
    assert one["swapped"] == [{"code": "X2", "from": "X5"}] and one["at"]["X2"] == fill["at"]["X5"] and moved(fill, one, ("X2", "X5")) == []
    assert one["kind"]["X2"] == "elective" and "X5" in one["alts"]["X2"][1]  # 되돌릴 수 있게 옛 과목이 목록에 있다


def test_swapping_one_elective_leaves_the_others(out):
    fill = out["fill"]
    # 1학점 대신 3학점을 넣어 전공 학점이 남아도 다른 과목은 그대로다. 3학점 대신 1학점이면 모자란 만큼 하나를 더 넣는다
    assert moved(fill, out["fillMore"], ("X2", "X4")) == [] and out["fillMore"]["swapped"] == [{"code": "X2", "from": "X4"}]
    assert moved(fill, out["fillLess"], ("X3", "X5")) == ["X2"] and out["fillLess"]["ok"]
    # 몇 중 몇 줄(D, E, F) 목록에도 있는 과목을 전선 대신 넣어도 그 줄이 고른 D 는 그대로다
    listed = out["fillListed"]
    assert moved(fill, listed, ("E", "X5")) == [] and listed["kind"]["E"] == "elective" and listed["kind"]["D"] == "choice"
    assert moved(fill, out["fillBoth"], ("X2", "X5", "D", "F")) == [] and len(out["fillBoth"]["swapped"]) == 2
    assert out["fillChain"]["swapped"] == [{"code": "E", "from": "X5"}] and not {"X2", "X5"} & set(out["fillChain"]["at"])
    assert out["fillMoved"]["at"]["X2"] == "2029-1" and moved(out["fillOne"], out["fillMoved"], ["X2"]) == []


def test_unsure_major_credits_are_filled_with_a_tag(out):
    """이 학번의 자료로 확인되지 않은 전공 학점(update234). 전에는 그런 과정의 로드맵에 전공선택이 하나도 없었다"""
    fill, loose = out["fill"], out["loose"]
    assert loose["at"] == fill["at"] and loose["kind"] == fill["kind"] and loose["ok"] and loose["notes"] == []  # 확실한 줄일 때와 같은 과목, 같은 자리
    electives = sorted(c for c, k in loose["kind"].items() if k == "elective")
    assert loose["check"] == loose["tagged"] == electives and fill["check"] == []  # 전공필수(A, S)와 고르는 과목(D)은 확실한 줄이 부른 것이라 달지 않는다
    assert loose["alts"] == {c: [row.replace("major-total", "loose"), xs] for c, (row, xs) in fill["alts"].items()}  # 바꾸는 것도 같다
    swap = out["looseSwap"]
    assert swap["swapped"] == [{"code": "X2", "from": "X5"}] and "X2" in swap["check"] and moved(loose, swap, ("X2", "X5")) == []
    # 확실한 학점 줄이 먼저 고른다: 16학점까지 고른 것은 확실하고, 24학점까지 더 넣은 것에만 단다
    both = out["looseBoth"]
    sure = {c for c, k in both["kind"].items() if k == "elective"} - set(both["check"])
    assert both["at"] == fill["at"] and len(sure) >= 2 and both["check"] and set(both["check"]) | sure == set(electives)
    # 고를 전선이 모자라면 자리로 두고 거기에도 표시가 있다. 확실한 줄의 자리에는 없다
    many = out["looseMany"]
    assert many["slots"] and all(row == "loose" and check for row, _, check in many["slots"]) and loose["slots"] == fill["slots"] == []
    # 들은 만큼 빼고 넣는다. 다 들었어도 기준이 맞는지는 몰라 따로 확인할 요건으로 남긴다
    credit = lambda got: sum(1 if c in ("X3", "X4") else 3 for c in got["at"])
    assert 15 <= credit(out["looseSome"]) <= 17 and out["looseSome"]["notes"] == [] and "X5" not in out["looseSome"]["at"]
    assert out["looseDone"]["at"] == {} and out["looseDone"]["notes"] == [["loose", "자료 부분"]]


def test_every_required_major_course_on_repo_data(out):
    r = out["repo"]
    assert r["missing"] == [] and r["untagged"] == [] and len(r["closed"]) <= 3
    assert r["programs"] >= 15 and r["rows"] >= 5  # 줄이 확인될 때마다 준다(update231 때 55 과정 57 줄, update235 에서 18 과정 8 줄)
    # 2026학번의 전공 학점이 확인되지 않은 과정: 전선이나 자리로 채우고 모두 표시가 있다. 다른 줄이 이미 다 채우면(동물생명공학전공) 넣을 것이 없다
    totals = r["totals"]
    assert len(totals) >= 10 and all(untagged == 0 and not note for _, _, untagged, note in totals.values()), totals
    assert sum(1 for _, n, _, _ in totals.values() if n >= 3) >= 8 and totals["사회복지학과"][:2] == [60, 19] and totals["동물생명공학전공"][:2] == [48, 0]
    # 경제학부: 전공필수 다섯과, 모두 바꿀 수 있는 전선
    assert r["core"] == 5 and r["electives"] >= 10 and r["fixed"] == 0 and r["swaps"] >= 5 and r["bad"] == []
