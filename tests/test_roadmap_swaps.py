"""로드맵의 과목 바꾸기(web/js/requirements.js planRoadmap 의 swaps, update228) 시험. 손으로 만든 과정은 tests/roadmap_swaps_runner.mjs 에 있다."""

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
    r = subprocess.run([NODE, str(ROOT / "tests" / "roadmap_swaps_runner.mjs"), str(ROOT)], capture_output=True, text=True, cwd=ROOT, timeout=900, encoding="utf-8")
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def moved(a, b, but=()):
    """두 로드맵에서 학기가 달라졌거나 한쪽에만 있는 과목(but 은 빼고)"""
    return sorted(c for c in {*a["at"], *b["at"]} - set(but) if a["at"].get(c) != b["at"].get(c))


def test_what_can_be_swapped(out):
    base = out["base"]
    # 다 들어야 하는 과목(A, C)에는 없다. 분야가 나뉜 줄은 같은 분야만, 이제 안 열리는 과목(H, GD)은 뺀다
    assert base["alts"] == {"P1": ["p", "areas", "해석", ["P2"]], "Q1": ["p", "areas", "대수", ["Q2"]], "E": ["p", "pick", None, ["F", "J"]], "G": ["p", "pick", None, ["F", "J"]]}
    assert [x[1:] for x in base["ge"]] == [["geopt", 3, 1, ["GA", "GB", "GC"]]] * 2
    # 태그는 열리는 때와 아직 수강하지 않은 필수 선이수
    assert out["list"] == [{"code": "F", "name": "F 과목", "credits": 3, "cls": "전선", "tags": ["선이수 C 과목"]}, {"code": "J", "name": "J 과목", "credits": 3, "cls": "전선", "tags": ["1학기만"]}]
    assert base["swapped"] == [] and base["not"] == []
    assert out["same"] == [True] * 4  # 짝이 없거나 모르는 과목이면 로드맵은 그대로


def test_swapping_a_chosen_course(out):
    base, one = out["base"], out["one"]
    assert one["swapped"] == [{"code": "F", "from": "G"}] and one["at"]["F"] == base["at"]["G"] and "G" not in one["at"]
    assert moved(base, one, "FG") == []  # 나머지는 제자리
    assert one["alts"]["F"][3] == ["G", "J"]  # 되돌릴 수 있게 옛 과목이 목록에 있다
    assert out["area"]["swapped"] == [{"code": "P2", "from": "P1"}] and moved(base, out["area"], ("P1", "P2")) == []
    # 다 들어야 하는 줄에는 쓰지 않는다
    assert out["required"]["swapped"] == [] and out["required"]["not"] == [["J", "A", None, None]] and moved(base, out["required"]) == []
    # 전공 학점을 채우는 전선이 되어 돌아오지도 않는다
    was, now = out["elective"]
    assert "G" in was["at"] and "G" not in now["at"] and now["swapped"] == [{"code": "F", "from": "G"}] and now["sum"] == was["sum"]


def test_a_swapped_course_stays_when_its_original_is_gone(out):
    """바꾼 뒤에 그 줄의 다른 과목(other)이나 원래 과목(own)을 수강하면 원래 과목은 로드맵에 없다(update284, 라이팅 12/28). 바꾼 과목은 남고, 과목이 하나 더 들어가는 대신 로드맵이 고른 과목이 빠진다"""
    k = out["kept"]
    assert k["other"] == k["own"] == ["J P1 Q1", ["E → J"], [], True]
    assert k["full"] == ["P1 Q1", [], [["J", "G", None, None]], True]  # 그 줄이 다 찼으면 넣지 않는다. 기록된 원래 과목을 돌려준다
    assert k["elective"] == ["E F P1 Q1 Q2", ["P2 → Q2"], [], True]  # 전공 학점을 채우는 전선에서도
    assert k["two"][0] == "P2 Q2" and k["two"][2:] == [[], True]  # 바꾼 과목마다 다른 과목을 대신한다
    assert k["row"] == ["J P2 Q2", ["E → Q2"], [], True]  # 전공 학점을 채운 J 와 P2 도 Q2 로 바꿀 수 있지만 원래 과목이 있던 줄이 먼저
    assert [(gone, diff) for gone, _, diff in k["repo"]] == [([], 0)] * 3 and k["repo"][0][1] == ["700.006"]


def test_other_courses_stay_when_one_is_swapped(out):
    """바꿔 넣은 4학년 과목이 3, 4학년 학기에서 다른 과목과 시간이 겹치면(update248): 겹친 과목을 옮기지 않고 새 과목을 더 이른 학기에 둔다"""
    before, after = out["stay"]
    assert before == {"X": "2027-1", "W": "2029-1", "Y": "2030-1"} and after == {"W": "2029-1", "Y": "2030-1", "Z": "2028-1"}


def test_a_swapped_course_takes_the_seat_of_the_old_one(out):
    """목표까지 다 못 넣는 로드맵에서 과목을 바꾸면 새 과목이 옛 과목의 자리에 앉는다. 전부터 자리가 없던 과목이 먼저 들어오지 않는다(update295, QA 12/31: 바꾼 과목이 나중에 다른 과목을 고르면 말없이 빠졌다)"""
    assert out["seatless"] == [["J Q1", "P2", []], ["Q1 Q2", "P2", []], ["J Q2", "P2", []], ["P2 Q1", "Q2", []]]


def test_picking_a_course_for_a_ge_slot(out):
    base, ge = out["base"], out["ge"]
    # 두 자리 가운데 하나가 그 과목이 되고 학점 합은 그대로다
    assert ge["swapped"] == [{"code": "GC", "from": None}] and ge["at"]["GC"] in [x[0] for x in base["ge"]]
    assert [x[1:] for x in ge["ge"]] == [["geopt", 3, 1, ["GA", "GB"]]] and ge["alts"]["GC"] == ["p", "geopt", None, ["GA", "GB"]]
    assert moved(base, ge, ["GC"]) == [] and ge["sum"] == base["sum"]
    assert out["geTwo"]["ge"] == [] and {x["code"] for x in out["geTwo"]["swapped"]} == {"GB", "GC"} and out["geTwo"]["sum"] == base["sum"]
    # 줄이 필요한 만큼만 넣는다. 고른 과목을 또 바꾸면(GC 대신 GB) GB 하나를 고른 것이다
    assert len(out["geMore"]["swapped"]) == 2 and out["geMore"]["not"] == [["GC", None, None, None]]
    assert out["geBack"]["swapped"] == [{"code": "GB", "from": None}] and "GC" not in out["geBack"]["at"]
    # 거꾸로 GC 를 GB 로 바꾼 다음에 다른 자리에서 GC 를 골랐으면 둘 다 들어간다(update283)
    assert {x["code"] for x in out["geAgain"]["swapped"]} == {"GB", "GC"} and out["geAgain"]["ge"] == [] and out["geAgain"]["not"] == []
    # G 를 F 로 바꾸고 그 F 를 도로 G 로 바꾼 기록은 바꾸지 않은 것이다
    assert out["round"]["swapped"] == out["round"]["not"] == [] and moved(base, out["round"]) == []
    assert "F" in out["again"]["at"] and [x["code"] for x in out["again"]["swapped"]][:1] == ["F"]


def test_picking_never_adds_slots(out):
    """학점만 남은 교양 줄은 처음 목록의 첫 과목 학점으로 나눈다(update232, 디자인 12/24). 남은 목록으로 나누면 통계학을 고른 뒤 1학점짜리 실험이 첫 과목이 되어 여섯 자리가 열세 자리가 됐다"""
    # 8학점은 3, 3, 2 → 3학점 과목을 고르거나 들으면 3, 2 → 1학점 과목이면 3, 3, 1. 둘 다면 2
    assert out["seats"]["made"] == [[3, 8], [2, 5], [2, 5], [3, 7], [1, 2]]
    assert out["seats"]["area"] == [[2, 6], [1, 3]]  # 2과목 6학점에서 2과목 4학점을 들었는데 영역 하나가 비었다. 그 영역의 한 과목이 남은 학점도 채운다
    # 교양 12학점: 고르는 교양 6학점, 꼭 듣는 과목 3학점, 남은 3학점. 남은 학기에 안 열려 못 넣은 과목의 학점은 자리로 또 두지 않고, 이제 아주 안 열리는 과목의 학점은 다른 교양 자리로 둔다
    assert out["seats"]["total"] == [["no_term", [2, 6], [1, 3]], ["not_offered", [2, 6], [2, 6]]]
    for name, was, picked, taken, _ in out["seats"]["repo"]:
        assert picked[0] < was[0] and picked[1] < was[1] and taken == picked, name
    # 목록의 첫 과목. 영역 차례이고 영역 안은 가나다다(update281). 그 실험도 같은 줄에 들어온다(update283). 이론과 실험(연습)이 한 자리라 둘이 함께 빠진다(update301)
    assert [x[1:4] for x in out["seats"]["repo"]] == [[[8, 16], [6, 12], [6, 12]], [[6, 12], [4, 9], [4, 9]], [[6, 12], [4, 8], [4, 8]]]
    assert out["seats"]["repo"][0][0] == "생명과학을 위한 통계학" and out["seats"]["repo"][0][4] == ["생명과학을 위한 통계학실험"]


def test_courses_swapped_one_after_another(out):
    """과목을 이어 바꾸면 그때마다 누른 과목만 바뀐다(update302): 먼저 바꾼 과목이 나중에 빠진 과목의 자리로 옮겨 가지 않고, 새 과목은 누른 과목이 있던 학기에 앉는다.
    그러느라 거절되거나 빠지는 과목이 생길 때만 먼저 바꾼 과목이 비킨다"""
    x = out["inTurn"]
    assert x["stay"] == [[{"A": "1", "D": "1", "E": "2"}, [], []], [{"N": "2", "D": "1", "E": "2"}, [], []], [{"N": "2", "P": "1", "E": "2"}, [], []]]
    assert x["turn"] == [[{"A": "1", "E": "2", "F": "1", "G": "1"}, [], []], [{"N": "1", "E": "2", "F": "1", "G": "2"}, [], []], [{"N": "1", "E": "2", "F": "1", "P": "2"}, [], []]]
    assert x["again"][2:] == [[{"G": "1", "D": "1", "B": "2", "A": "2"}, [], []], [{"G": "1", "D": "1", "B": "2", "F": "2"}, [], []]]
    assert x["tight"][2:] == [[{"H": "1", "A": "1", "E": "2", "F": "2"}, ["G"], []], [{"H": "1", "A": "2", "E": "2", "D": "1"}, ["G"], []]]  # D 는 1학기에만 열린다. A 가 비켜서 들어간다
    assert x["whole"][-1] == [{"J": "1", "G": "1", "E": "2", "H": "1", "D": "2"}, [], []]


def test_a_picked_course_sits_where_the_slot_was_tapped(out):
    """자리에서 고른 과목의 값은 누른 자리의 학기다(update281): 그 학기에, 안 열리거나 안 들어가면 가까운 학기에. 거리가 같으면 그 줄의 자리가 있는 학기, 그다음 뒤 학기"""
    n, one = out["near"], {"2028-1": 1, "2028-2": 1}
    assert n["first"] == [{}, {"2028-1": 2, "2028-2": 1}]
    assert n["null"] == n["past"] == [{"TA": "2028-1"}, one]  # 학기를 모르거나 지났으면 그 줄의 이른 자리에
    assert n["here"] == [{"TA": "2028-2"}, {"2028-1": 2}] and n["chain"] == [{"TD": "2028-2"}, {"2028-1": 2}]
    assert n["both"] == [{"TA": "2028-1", "TD": "2028-1"}, {"2028-2": 1}]
    assert n["slot"] == [{"TB": "2028-2"}, {"2028-1": 2}] and n["back"] == [{"TC": "2028-1"}, one]  # 2027-2 도 똑같이 가깝다
    assert n["close"] == [{"TB": "2027-2"}, one]  # 자리가 있는 2028-2 보다 가깝다. 없어지는 자리는 누른 자리에 가까운 것
    assert n["later"] == [{"TA": "2028-2", "TB": "2028-2"}, {"2028-1": 1}]
    t = out["tight"]
    assert t["slots"] == [["2027-2", 1], ["2028-2", 1], ["2029-2", 1]]
    assert t["clash"] == [{"U1": "2028-2", "U2": "2029-1"}, {"U2": "2028-2", "U1": "2029-1"}]  # 시간이 겹치면 먼저 고른 것이 그 학기에
    assert t["full"] == {"U3": "2029-2", "U4": "2029-2", "U1": "2030-1"}  # 최대 학점이 찼으면 옆 학기에
    assert t["pair"] == [{"U7": "2028-2", "U8": "2028-2"}, {"U8": "2027-2", "U7": "2027-2"}]  # 이론과 그 연습은 학년이 달라도 한 학기에, 먼저 고른 것을 따라
    assert t["way"] == {"U1": "2027-1", "U2": "2027-2"}  # 갈래를 채우려고 따라 들어온 U2 도 같은 때지만, 시간이 겹치니 고른 과목이 먼저
    assert t["soon"] == {"U5": "2029-1"}  # 4학년 과목을 1학년 자리에서 골랐다
    assert t["tie"] == {"U6": "2029-2"}  # 2030-2 도 똑같이 가깝지만 그 줄의 자리가 없다
    assert t["goal"] == {"U3": "2027-2", "U4": "2027-2", "U6": "2027-2"}  # 학기마다 고르게 나누는 것보다 누른 학기에 가까운 것이 먼저
    assert t["first"] == {"U1": "2030-2"}  # 선이수가 있는 U1 은 뒤에 앉아서 U2 가 자리를 먼저 차지하지만, 먼저 고른 것이 남는다


def test_a_lab_brought_by_its_lecture(out):
    """자리에서 고른 이론이 데려온 실험(update283)은 보탬이 되는 가장 좁은 줄을 채우고, 남은 학기에 안 열리면 오지 않는다. 고른 연습 때문에 이론이 다음 번호의 이론 뒤로 가지는 않는다"""
    labs = out["labs"]
    assert labs["narrow"] == [{"V1": "2028-1", "V1L": "2028-1"}, {"wide": 1}, [], "lab"]
    assert labs["shut"] == [{"V2": "2028-1"}, {"wide": 2}, []]
    was, now = ({k: v for k, v in x[0].items() if k[0] == "W"} for x in labs["order"])
    assert was == {"W1": "2027-1", "W2": "2028-1"} and now == {**was, "W1L": "2028-2"}


def test_labs_of_a_needed_course_stay(out):
    """고급수학 2 를 고르면 필수 선이수 고급수학 1 과 그 연습이 같이 들어온다(update233, 프론트엔드 12/24). 연습을 다른 과목으로 바꿔도 도로 들어와서 둘 다 바꿀 목록이 없다.
    연습만 고르면 같은 갈래의 고급수학 1 이 따라 들어오고(update281), 고른 연습은 바꿀 수 있다"""
    assert out["tied"] == [{"고급수학 1": False, "고급수학연습 1": True}, {"고급수학 1": False, "고급수학연습 1": False, "고급수학 2": True}]


def test_swapping_a_course_taught_in_a_foreign_language(out):
    """외국어 진행 강좌의 전공 조건을 채우던 과목(update234): 바꾸면 그 조건은 다른 전공 과목이 채우고 옛 과목은 돌아오지 않는다. 채울 전공 과목이 하나뿐이면 바꿔도 도로 들어와서 바꿀 수 없다"""
    two, swap, only = (out["foreign"][k] for k in ("two", "swap", "only"))
    assert two["foreign"] == ["J"] and "Q2" not in two["at"] and "P2" in two["alts"]["J"][3]
    assert swap["swapped"] == [{"code": "P2", "from": "J"}] and "J" not in swap["at"] and swap["foreign"] == ["Q2"] and swap["kinds"]["Q2"] == "foreign"
    assert only["foreign"] == ["J"] and only["at"] == two["at"] and "J" not in only["alts"] and only["alts"]["F"] == two["alts"]["F"]
    assert two["lack"] == swap["lack"] == only["lack"] == 0
    repo = out["foreign"]["repo"]
    assert repo["산업교육교재론"] == [True, False] and sum(swappable for foreign, swappable in repo.values() if not foreign) >= 8


def test_a_course_put_in_for_its_language_can_be_changed(out):
    """외국어 진행 강좌를 채우려고 로드맵이 교양 자리 둘에 넣은 TA 와 TD(update281). 하나를 바꾸면 그것만 빠지고, 자리를 고른 과목이 쓰면 남은 자리만큼만 둔다. 옛 과목이 이제 없어도 고른 과목은 남는다(돌아올 것이 없어서 from 은 null, update284).
    남은 자리가 있어도 바꾼 과목은 도로 넣지 않고(again), 새 과목은 바꾼 과목이 있던 학기에 놓는다(late). 바꾸기 전의 과목을 수강했으면(done) 그 자리는 찼다"""
    assert out["taught"] == {
        "first": ["TA TD", {"TA": "TE TF", "TD": "TE TF"}, []],
        "one": ["TD TE", {"TD": "TA TF", "TE": "TA TF"}, ["TA"]],
        "both": ["TE TF", {"TE": "TA TD", "TF": "TA TD"}, ["TA", "TD"]],
        "slot": ["TA TE", {"TA": "TD TF", "TE": "TD TF"}, [None]],
        "gone": ["TA TE", {"TA": "TD TF", "TE": "TD TF"}, [None]],
        "done": ["TD", {"TD": "TE TF"}, []],
        "again": ["TA 2028-1", "TE 2028-1"], "late": ["TB 2028-2", "TE 2028-2"],
    }


def test_accepted_courses_of_other_departments(out):
    """한도를 두고 인정하는 다른 학과 과목(update238): 로드맵이 먼저 고르지 않고, 전공 학점을 채운 전선 대신 넣을 과목으로 한도가 남은 만큼만 내놓는다"""
    g = out["guests"]
    a, b, c = g["spots"]
    offered = lambda x: {code: alts for code, (_, alts) in g[x]["fill"].items()}
    # 내용이 같은 제 과목(A)이 있는 K4 와 81과목 가운데 번호로 적지 않은 것은 없다. 여는 학과의 전필(K1)도 전공선택이다
    assert offered("first") == {x: ["K1", "K2", "K3", "K5", "Z7"] for x in (a, b, c)} and g["first"]["marks"] == ["false false 전선", "true true 전선"]
    assert not [x for x in g["first"]["all"] if x[0] in "KZ"]
    # 하나(3학점)를 넣으면 하나가 더 들고, 둘이면 6학점이 차서 넣은 것끼리만 바꿀 수 있다
    assert offered("one") == {"K1": ["K2", "K3", "K5", "Z7"], b: ["K2", "K3", "K5", "Z7"], c: ["K2", "K3", "K5", "Z7"]} and g["one"]["fill"]["K1"][0] == "전선" and a not in g["one"]["all"]
    assert offered("two") == {"K1": ["K2", "K3", "K5"], "Z7": ["K2", "K3", "K5"], c: []}
    assert g["three"]["not"] == [["K3", None]] and set(g["three"]["fill"]) == {"K1", "K2", c}  # 한도를 넘는 짝은 쓰지 않는다
    assert g["crowd"]["not"] == [["K2", None]] and set(g["crowd"]["fill"]) == {"K1", b, c}  # 둘을 바꾼 뒤에 K5 를 수강해 한 과목만 더 된다. 대신할 다른 전선이 있어도 한 번만 찾아본다(update284)
    assert g["word"]["not"] == [] and set(g["word"]["fill"]) == {"K1", "K2", c}  # 학생이 전공에 넣은 K5(S 라서 앱은 넣지 않았다)는 한도를 쓰지 않고 학점만 채운다(update286)
    assert len(g["twin"]["fill"]) == 3 and len(g["kept"]["fill"]) == 2  # 내용이 같은 A 를 들으면 K4 는 인정에서 빠지지만, 학생이 넣은 K4 는 그대로다
    # 이미 들은 인정 과목도 한도에 든다
    assert list(offered("had").values()) == [["K1", "K2", "K3", "Z7"]] * 2 and list(offered("full").values()) == [[]]
    # 과목 수와 부분의 한도, 학과가 연 과목만 세는 합, 인정하지 않는 역할, 함께 이수하는 전공의 제 과목
    assert offered("count") == {"K2": ["K1", "K3", "K5", "Z7"], b: [], c: []} and offered("part")[b] == ["Z7", "Z8"] and offered("part")["K1"] == ["K2", "K3", "K5", "Z7", "Z8"]
    assert all(not x for k in ("own", "minor") for x in offered(k).values()) and all(x == ["Z7"] for x in offered("both").values())


def test_swaps_that_chain_fail_or_are_done(out):
    base = out["base"]
    # F 를 G 대신, J 를 F 대신 = J 를 G 대신
    assert out["chain"]["swapped"] == [{"code": "J", "from": "G"}] and not {"F", "G"} & set(out["chain"]["at"])
    # 새 과목을 못 넣으면 옛 과목이 돌아오고 까닭을 돌려준다
    assert out["fail"]["not"] == [["H", "G", "not_offered", "남은 학기에 열리지 않아요"]] and moved(base, out["fail"]) == []
    assert out["late"]["not"][0][:3] == ["J", "G", "no_term"] and "G" in out["late"]["at"]
    # 새 과목(F)을 이미 수강했으면 옛 과목(E)은 계속 뒤다
    was, now = out["taken"]
    assert "E" in was["at"] and "G" not in was["at"] and "G" in now["at"] and "E" not in now["at"] and now["swapped"] == [] and now["not"] == []


def test_swaps_with_each_other_and_with_moves(out):
    one, many = out["one"], out["many"]
    assert {(x["code"], x["from"]) for x in many["swapped"]} == {("F", "G"), ("P2", "P1"), ("GC", None)} and moved(out["base"], many, ("F", "G", "P1", "P2", "GC")) == []
    assert out["moved"]["at"]["F"] == "2028-1" and moved(one, out["moved"], "F") == [] and out["moved"]["swapped"] == one["swapped"]
    assert out["other"]["at"]["C"] == "2027-2" and moved(one, out["other"], "C") == []
    assert out["ways"] == [["2027-1", False, False], ["2027-2", True, True], ["2028-1", False, False], ["2028-2", False, False]]


def test_swaps_on_repo_data(out):
    r = out["repo"]
    assert r["bad"] == []
    assert r["courses"] >= 20 and r["slots"] >= 15 and r["english"] >= 1 and r["moves"] >= 40 and r["led"] >= 3  # led: 옮긴 과목을 따라간 실험이나 연습(update283)
    assert r["shifted"] * 50 <= r["kept"]  # 나머지 과목은 거의 다 제자리
