"""학생이 전공에 넣고 뺀 과목(update286): 인정 목록에 없는 과목을 학과가 인정하기도 하고, 목록에 있는 과목을 인정하지 않기도 해서 전공 학점의 시트에서 고른다(디자인 281판 '학과에서 인정받은 과목').
고른 것은 given {'과정 id|학기|과목 번호': true | false} 이고, 앱이 스스로 정하는 것과 같아지면 지운다. 답을 만드는 곳은 tests/given_runner.mjs"""

import json
import shutil
import subprocess

import pytest
from test_requirement_accepts import ROOT, course, made, node, row, took, total

NODE = shutil.which("node")
HOST, ENGINEERING = "p-41df1808", ["chem-bio-eng", "p-121aa7bb", "p-49fa7eeb", "p-d8bff34e", "p-463194e6", "p-18cd75ef", "p-1ff44350", "p-26c40934"]  # 자유전공학부, 겹쳐 인정하지 않는 공과대학 전공들과 경제학부
KOREAN = "p-3e203121"
MAJOR = [row("전선", "major_elective", min_credits=30, sum={"of": "major", "cls": ["전선"]}), row("학과", "major_elective", min_credits=30, sum={"of": "major", "own": True})]
NEAR, ANY = {"depts": ["나"]}, {"parts": [{"any": True}]}


def ask(tmp_path, *asks):
    if not (ROOT / "web" / "data" / "requirements" / "course_map.json").exists():
        pytest.skip("web/data 가 없다(python scripts/export_web.py)")
    (tmp_path / "asks.json").write_text(json.dumps(asks, ensure_ascii=False), encoding="utf-8")
    r = subprocess.run([NODE, str(ROOT / "tests" / "given_runner.mjs"), str(ROOT), str(tmp_path / "asks.json")], capture_output=True, text=True, encoding="utf-8", timeout=600)
    assert r.returncode == 0, r.stderr[-1500:]
    return json.loads(r.stdout)


def hand(*xs):
    """다른 곳에서 수강한 과목. 꼴은 took 과 같고 번호 앞에 manual: 이 붙는다"""
    return [{**x, "code": f"manual:{x['code']}", "dept": "", "manual": True, "source": "domestic", "grade": None} for x in took(*xs)]


def who(picks, records, **more):
    return {"picks": [p if isinstance(p, tuple) else (p, "single") for p in picks], "records": records, **more}


@node
def test_put_in_and_take_out(tmp_path):
    """다른 학과의 과목, 교양과 교직 과목, 직접 넣은 과목을 전공에 넣고 뺀다. 넣은 과목은 전공선택 학점이고 전공 평점에도 든다. 학과가 연 과목만 세는 합에는 들지 않는다. 교양과 교직 학점에서는 빠지고 교양 줄에는 까닭이 붙는다.
    졸업 학점은 그대로다. 두 번씩 누르면 처음으로 돌아오고 적어 둔 것도 없다. F 를 받은 과목과 시트에서 체크한 과목은 목록에 없다. 넣을 과목이 없으면 목록도 없다"""
    p = made(None, total(39), *MAJOR, row("교양", "ge", min_credits=12, sum={"of": "ge"}), row("고르는 교양", "ge", min_count=1, courses=[course("G.1"), course("G.2")]), row("고르는 전공", "major_choose", min_count=2, courses=[course(x) for x in ("G.1", "O.8", "O.9")]),
             row("교직", "other", min_credits=2, sum={"of": "cls", "cls": ["교직"]}), pid="a")
    had = took("O.1:3:가", "x", "y:2", "G.1:3:기초교육원:::교양", "T.1:2:사범대학:::교직", "n:3:나::2026-1", "f:3:나:F") + hand("m", "z::::2025-1:일선")
    tick = {"code": "c", "name": "c", "credits": 3, "cls": "", "dept": "", "level": "학사", "term": None, "checked": True}
    four = [("a", "x"), ("a", "G.1"), ("a", "T.1"), ("a", "manual:m")]
    [got, alone, ticked] = ask(tmp_path, who([p], [*had, tick], taps=four * 2), who([p], took("O.1:3:가")), who([p], [tick], given={"a||c": True}))
    first, *_, full = got["looks"][:5]
    assert [(k, v) for k, v in first["list"]["a"].items()] == [("n", "off"), ("x", "off"), ("y", "off"), ("manual:m", "on"), ("manual:z", "off"), ("G.1", "off"), ("T.1", "off")]  # 새 학기부터, 교양과 교직은 끝에
    assert first["metas"]["a"] == {"n": "나 · 3학점 · 2026년 1학기", "x": "나 · 3학점 · 2025년 1학기", "y": "나 · 2학점 · 2025년 1학기", "manual:m": "직접 추가 · 3학점 · 2025년 1학기", "manual:z": "직접 추가 · 3학점 · 2025년 1학기",
                                   "G.1": "교양 · 3학점 · 2025년 1학기", "T.1": "교직 · 2학점 · 2025년 1학기"}
    assert (first["majors"], first["ge"], first["teaching"], first["general"], first["put"]) == ({"a": 6}, 3, 2, 14, {"a": 3}) and first["seats"] == ["a|합", "a|전선"]
    assert (full["majors"], full["ge"], full["teaching"], full["general"], full["put"]) == ({"a": 11}, 0, 0, 14, {"a": 8}) and {x["total"] for x in got["looks"]} == {25}
    assert {k: v for k, v in full["list"]["a"].items() if v != "off"} == {"x": "on mine", "G.1": "on mine", "T.1": "on mine"}
    assert full["rows"] | {"common|grad-credits": None, "common|grad-gpa": None} == {"common|grad-credits": None, "common|grad-gpa": None, "a|합": "28학점 남음", "a|전선": "19학점 남음", "a|학과": "27학점 남음", "common|교양": "12학점 남음", "common|고르는 교양": "1과목 남음",
                                                                                                    "a|고르는 전공": "1과목 남음", "a|교직": "2학점 남음"}
    assert (first["rows"]["common|고르는 교양"], first["rows"]["a|교직"]) == ("확인 필요", "충족")  # G.1 은 고르는 전공에도 있어서 어디에 쓸지 묻는다
    assert full["lines"]["common|교양"] == full["lines"]["common|고르는 교양"] == ["G.1 major"] and full["marked"] == {"고르는 교양": ["G.1 major"]}
    assert full["lines"]["a|합"] == ["O.1", "x+", "G.1+", "T.1+"] and full["lines"]["a|고르는 전공"] == ["G.1"] and full["lines"]["a|교직"] == ["T.1 major"]
    assert (first["gpa"]["a"], full["gpa"]["a"]) == (["O.1", "manual:m"], ["O.1", "x", "G.1", "T.1"])
    assert got["looks"][-1] == first and got["given"] == {}
    assert (alone["looks"][0]["seats"], alone["looks"][0]["put"]) == ([], {"a": None}) and ticked["looks"][0]["majors"] == {"a": 0}


@node
def test_limits_stay_for_the_other_courses(tmp_path):
    """인정 한도를 넘은 과목을 넣어도 한도 안의 과목은 그대로고, 한도 안의 과목을 빼면 그 자리에 다른 과목이 들어간다. 규칙에 맞는 과목은 그 규칙의 묶음에 있고 목록에는 없다. 앱도 넣지 않을 과목을 뺀 것이면 까닭은 앱의 것이다"""
    p = made({"max": 3, "parts": [NEAR]}, total(), pid="a")
    [got, both, late] = ask(tmp_path, who([p], took("x", "y", "w:3:다"), taps=[("a", "y"), ("a", "x"), ("a", "y"), ("a", "x")]), who([p], took("x", "y", "w:3:다"), given={"a|2025-1|x": False, "a|2025-1|y": False, "a|2025-1|w": False}), who([p], took("x:2", "y"), taps=[("a", "x")]))
    rules = [x["rules"]["a"]["인정"] for x in got["looks"]]
    assert rules == [[3, ["x"], {"y": "limit"}], [6, ["x", "y+"], {}], [3, ["y"], {"x": None}], [0, [], {"x": None, "y": None}], [3, ["x"], {"y": "limit"}]]
    assert [x["majors"]["a"] for x in got["looks"]] == [3, 6, 3, 0, 3] and {tuple(x["list"]["a"].items()) for x in got["looks"]} == {(("w", "off"),)}
    assert got["given"] == {"a|2025-1|y": False} and both["looks"][0]["rules"]["a"]["인정"] == rules[3] and both["looks"][0]["list"]["a"] == {"w": "off"}
    assert [x["rules"]["a"]["인정"] for x in late["looks"]] == [[3, ["y"], {"x": "limit"}], [5, ["x+", "y"], {}]]  # 줄의 차례는 기록의 차례다


@node
def test_other_majors_stay(tmp_path):
    """한 전공에 넣고 빼도 함께 이수하는 전공은 그대로다. 겹쳐 인정하는 3과목을 다 쓴 뒤에 넣은 과목은 그 수에 넣지 않는다. 겹쳐 인정하지 않는 부전공에도 학생은 넣을 수 있다.
    한 전공에 넣은 교양 과목은 다른 학과 과목을 다 인정하는 전공에도 들지 않고, 그 전공이 인정하지 않는다고 밝힌 과목은 넣지 못한다"""
    a, b = made({"parts": [NEAR]}, total(), pid="a"), made(None, total(), pid="b", dept="나")
    four = took("x1", "x2", "x3", "x4")
    [got, minor] = ask(tmp_path, who([(a, "parallel"), (b, "double")], four, taps=[("a", "x4"), ("a", "x1")]), who([(b, "parallel"), (a, "minor")], [*four, *took("w:3:다")], taps=[("a", "x1"), ("a", "w"), ("b", "w")]))
    assert [x["majors"] for x in got["looks"]] == [{"a": 9, "b": 12}, {"a": 12, "b": 12}, {"a": 9, "b": 12}] and [x["shared"] for x in got["looks"]] == [3, 3, 3]
    assert got["looks"][0]["rules"]["a"]["인정"][2] == {"x4": "shared"} and got["looks"][1]["rules"]["a"]["인정"][1] == ["x1", "x2", "x3", "x4+"] and got["looks"][2]["rules"]["a"]["인정"] == [9, ["x2", "x3", "x4"], {"x1": None}]  # 뺀 자리에는 넣어 둔 과목이 들어가서 겹쳐 인정하는 3과목이 다시 찬다
    assert [x["majors"] for x in minor["looks"]] == [{"a": 0, "b": 12}, {"a": 3, "b": 12}, {"a": 6, "b": 12}, {"a": 6, "b": 15}] and [x["list"] for x in minor["looks"][2:]] == [{"a": {"w": "on mine"}, "b": {"w": "off shared"}}, {"a": {"w": "on mine shared"}, "b": {"w": "on mine shared"}}]
    one, two, three, no = made(ANY, total(), pid="a"), made(None, total(), pid="b", dept="나"), made(None, total(), pid="c", dept="마"), made(None, total(), row("금지", roles=["double"], uncounted={"courses": [course("x")]}), pid="d", dept="라")
    [third, ge, off] = ask(tmp_path, who([(one, "parallel"), (two, "double"), (three, "minor")], took("x"), taps=[("c", "x")]), who([(two, "parallel"), (one, "double")], took("G.1:3:기초교육원:::교양"), taps=[("b", "G.1")]),
                           who([(two, "parallel"), (no, "double")], took("x:3:다"), given={"d|2025-1|x": True}))
    assert [x["majors"] for x in third["looks"]] == [{"a": 3, "b": 3, "c": 0}, {"a": 3, "b": 3, "c": 3}] and [x["shared"] for x in third["looks"]] == [1, 1]
    assert ge["looks"][1]["majors"] == {"a": 0, "b": 3} and ge["looks"][1]["rules"]["a"]["인정"] == [0, [], {}] and off["looks"][0]["majors"] == {"b": 0, "d": 0} and off["looks"][0]["list"] == {"b": {"x": "off"}, "d": {}}


@node
def test_majors_that_never_share(tmp_path):
    """겹쳐 인정하지 않는 두 전공(자유전공학부의 공과대학 전공들)은 한쪽에 넣으면 다른 쪽에서 빠지고, 다른 쪽에 넣으면 앞서 넣은 것이 지워진다. 기기 둘에서 따로 골라 둘 다에 넣은 것이 되어도 한쪽에만 들고, 거기서 빼면 다른 쪽에 든다.
    인정한 과목을 모자라는 전공에 넘기는 셈(handOver)도 학생이 넣은 과목은 건드리지 않는다: 주전공에 넣은 과목을 가져가면 두 전공에 다 들게 된다"""
    free = made(None, row("규칙", apart=["공과대학"]), pid="f", dept="바")

    def three(*rows):
        a, b = (made(ANY, total(need), *rows, pid=pid, dept=dept, college="공과대학") for pid, dept, need in (("a", "가", 30), ("b", "나", 39)))
        a["versions"][0]["credits"]["parallel"], b["versions"][0]["credits"]["parallel"] = 30, 39
        return [free, (a, "parallel"), (b, "parallel")]

    picks = three()
    [got, own, twice, main] = ask(tmp_path, who(picks, took("x:3:다"), taps=[("a", "x"), ("b", "x"), ("a", "x"), ("a", "x")]), who(picks, took("O.1:3:가"), taps=[("a", "O.1"), ("a", "O.1")]),
                                  who(picks, took("x:3:다"), given={"a|2025-1|x": True, "b|2025-1|x": True}, taps=[("b", "x")]), who(three(row("고르기", "major_choose", min_count=1, courses=[course("x"), course("w")])), took("x:3:다", "y:3:다"), taps=[("f", "x")]))
    in_a, in_b = {"f": 0, "a": 3, "b": 0}, {"f": 0, "a": 0, "b": 3}  # 전공 학점이 더 모자란 b 가 먼저다
    assert [x["majors"] for x in got["looks"]] == [in_b, in_a, in_b, in_a, in_b] and got["given"] == {} and got["looks"][1]["rules"]["b"]["인정"] == [0, [], {"x": "shared"}]
    assert [x["majors"] for x in own["looks"]] == [in_b, in_a, in_b] and [x["own"]["a"] for x in own["looks"]] == [{"O.1": "off"}, {"O.1": "on mine"}, {"O.1": "off"}] and own["given"] == {}
    assert [x["majors"] for x in twice["looks"]] == [in_b, in_a] and twice["given"] == {"a|2025-1|x": True}
    assert [x["majors"] for x in main["looks"]] == [{"f": 0, "a": 0, "b": 6}, {"f": 3, "a": 0, "b": 6}]


@node
def test_courses_handed_to_the_other_major_can_be_put_back(tmp_path):
    """모자라는 전공에 내놓은 과목(handOver)도 학생이 다시 넣으면 두 전공에 다 든다(update290). 겹쳐 인정하는 3과목도, 다른 전공의 학점도 그대로고, 체크를 풀면 처음과 같다.
    겹쳐 인정하지 않는 전공끼리는 학생이 넣은 전공에 두고, 그 전공의 학점이 남아도 모자라는 전공이 가져가지 않는다"""
    first = lambda need, dept: (made({"parts": [{"depts": [dept]}]}, total(need), pid="a"), "parallel")
    second = (made({"parts": [{"depts": ["가"]}]}, total(21), pid="b", dept="나"), "double")
    listed = (made(None, total(9), row("목록", "major_choose", min_count=1, courses=[course(c) for c in ("A.1", "A.2", "A.3", "C.1", "C.2")]), pid="b", dept="나"), "double")
    a = took("A.1:3:가", "A.2:3:가", "A.3:3:가")
    [rule, own] = ask(tmp_path, who([first(9, "나"), second], [*a, *took("A.4:3:가", *(f"B.{i}:3:나" for i in range(1, 5)))], taps=[("a", "B.1"), ("a", "B.1")]), who([first(12, "다"), listed], [*a, *took("C.1:3:다", "C.2:3:다")], taps=[("b", "C.1"), ("b", "C.1")]))
    assert [x["majors"] for x in rule["looks"]] == [{"a": 12, "b": 21}, {"a": 15, "b": 21}, {"a": 12, "b": 21}] and [x["majors"] for x in own["looks"]] == [{"a": 12, "b": 12}, {"a": 12, "b": 15}, {"a": 12, "b": 12}]
    assert [x["rules"]["a"]["인정"][1] for x in rule["looks"]] == [[], ["B.1+"], []] and [x["own"]["b"] for x in own["looks"]] == [{"C.1": "off"}, {"C.1": "on mine"}, {"C.1": "off"}]
    for x in (rule, own):
        assert [y["shared"] for y in x["looks"]] == [3, 3, 3] and x["looks"][0] == x["looks"][2] and x["given"] == {}
    free = made(None, row("규칙", apart=["공과대학"]), pid="f", dept="바")
    apart = [free, *((made(ANY, total(need), pid=pid, dept=dept, college="공과대학"), "parallel") for pid, dept, need in (("a", "가", 3), ("b", "나", 9)))]
    [both] = ask(tmp_path, who(apart, took("A.1:3:가::2024-1", "x:3:다"), taps=[("a", "x"), ("a", "x")]))
    assert [(x["majors"]["a"], x["majors"]["b"]) for x in both["looks"]] == [(3, 3), (6, 0), (3, 3)]


@node
def test_similar_courses_can_be_put_in(tmp_path):
    """비슷한 과목을 인정해서 앱이 뺀 제 학과 과목(twin)도 넣을 수 있다. 앱이 넣은 제 학과 과목은 뺄 수 없다"""
    p = made(None, row("선택", "major_choose", min_count=1, courses=[course("O.1"), course("O.2"), course("O.3")]), total(), row("비슷", similar=[{"codes": ["O.1", "O.2"], "most": 1}]), pid="a")
    minor = made(None, row("부전공", "minor", ["minor"], min_credits=21, courses=[course(f"L.{i}") for i in range(1, 11)]), row("비슷", roles=["minor"], similar=[{"codes": ["L.1", "L.2"], "most": 1}]), pid="b", dept="다")
    minor["versions"][0]["credits"]["minor"] = 21  # 목록이 곧 전공 학점인 줄
    [got, small] = ask(tmp_path, who([p], took("O.1:3:가", "O.2:3:가:A0:2025-2"), taps=[("a", "O.2"), ("a", "O.2")]), who([(made(None, total(), pid="h", dept="바"), "parallel"), (minor, "minor")], took("L.1:3:다", "L.2:3:다", "x"), given={"b|2025-1|x": True}))
    assert small["looks"][0]["rows"]["b|부전공"] == "15학점 남음" and small["looks"][0]["lines"]["b|부전공"] == ["L.1", "L.2 twin", "x+"]
    assert [x["majors"]["a"] for x in got["looks"]] == [3, 6, 3] and [x["own"]["a"] for x in got["looks"]] == [{"O.2": "off"}, {"O.2": "on mine"}, {"O.2": "off"}] and got["given"] == {} and {str(x["list"]) for x in got["looks"]} == {"{'a': {}}"}


@node
def test_words_follow_the_course(tmp_path):
    """적어 둔 학기에 그 과목이 없으면(재수강했거나 직접 넣은 과목의 학기를 고쳤다) 다른 학기의 그 과목에 쓰고, 다시 누르면 옛 열쇠도 지운다. 다른 과정의 것과 참, 거짓이 아닌 것은 보지 않는다.
    옛 학기의 것이 여럿이면 새 학기의 것을, 한 과목의 번호가 둘이면 기록의 번호로 적은 것을 쓴다. 여러 학기 수강한 과목은 가장 새 학기의 기록에 쓴다"""
    p = made(None, total(), pid="a")
    again, moved = took("x:3:나:D+:2024-1", "x"), took("x:3:나::2025-2")
    asks = [who([p], again, given={"a|2024-1|x": True}, taps=[("a", "x")]), who([p], moved, given={"a|2025-1|x": True, "a|2024-2|x": False}, taps=[("a", "x")]), who([p], moved, given={"a|2025-2|x": False, "a|2024-2|x": True}, taps=[("a", "x"), ("a", "x")]),
            who([p], moved, given={"b|2025-2|x": True, "a|2025-2|x": "yes", "a|2025-2|w": True, "a": True})]
    got = ask(tmp_path, *asks)
    two = made(None, total(), row("고르는 교양", "ge", min_count=1, courses=[{**course("x"), "alt_codes": ["y"]}]), pid="a")
    often = next(iter(json.loads((ROOT / "web" / "data" / "requirements" / "course_map.json").read_text(encoding="utf-8"))["repeat"]))
    more = ask(tmp_path, who([p], moved, given={"a|2024-1|x": False, "a|2024-2|x": True}), who([two], took("x"), given={"a|2025-1|y": False, "a|2025-1|x": True}),
               who([p], took(f"{often}:1:나::2024-1", f"{often}:2:나::2025-1"), given={f"a|2023-2|{often}": True}))
    assert [g["looks"][0]["majors"]["a"] for g in more] == [3, 3, 2]
    assert [[x["majors"]["a"] for x in g["looks"]] for g in got] == [[3, 0], [3, 0], [0, 3, 0], [0]] and [g["given"] for g in got[:3]] == [{}, {}, {}]


@node
def test_rows_that_take_them(tmp_path):
    """합 줄이 없는 과정에서 목록이 곧 전공 학점인 줄(원자핵공학과 부전공)에도 넣은 과목이 든다. 다른 곳에서 전필로 수강한 과목은 전필만의 합이 따로 없으면 전공선택 학점이다. 전공 학점의 줄이 없으면 목록을 둘 자리도 없다.
    목록의 과목을 다 들어야 하는 줄에는 들지 않는다. 합에서 빼기로 한 번호도 학과가 인정했으면 넣는다. 여는 학과의 전필도, 일반선택으로 넣은 과목도 넣으면 전공선택이다"""
    listed = made(None, row("부전공", "minor", ["minor"], min_credits=21, courses=[course(f"L.{i}") for i in range(1, 11)]), row("고르기", "major_choose", ["minor"], min_count=1, courses=[course("L.1"), course("L.2")]), pid="a", dept="다")
    listed["versions"][0]["credits"]["minor"] = 21
    split = [row(x, "major_elective", min_credits=20, sum={"of": "major", "cls": [x]}) for x in ("전선", "전필")]
    host, one, two, none = made(None, total(), pid="h", dept="바"), made(None, split[0], pid="a"), made(None, *split, pid="a"), made(None, row("고르기", "major_choose", min_count=1, courses=[course("L.1")]), pid="a")
    must = hand("m::::2025-1:전필")
    [a, b, c, d] = ask(tmp_path, who([(host, "parallel"), (listed, "minor")], took("L.1:3:다", "x"), taps=[("a", "x")]), who([one], must), who([two], must), who([none], took("x"), taps=[("a", "x")]))
    assert [x["rows"]["a|부전공"] for x in a["looks"]] == ["18학점 남음", "15학점 남음"] and a["looks"][1]["lines"]["a|부전공"] == ["L.1", "x+"] and a["looks"][1]["rows"]["a|고르기"] == "충족" and a["looks"][0]["seats"] == ["h|합", "a|부전공"]
    assert b["looks"][0]["rows"]["a|전선"] == "17학점 남음" and (c["looks"][0]["rows"]["a|전선"], c["looks"][0]["rows"]["a|전필"]) == ("20학점 남음", "17학점 남음")
    assert d["looks"][1]["majors"] == {"a": 3} and d["looks"][1]["seats"] == [] and c["looks"][0]["seats"] == ["a|전선"]
    whole, some = (made(None, row("부전공", "minor", ["minor"], min_credits=21, courses=[course(f"L.{i}") for i in range(1, n)]), row("고르기", "major_choose", ["minor"], min_count=1, courses=[course("G.1"), course("L.2")]), pid="a", dept="다") for n in (8, 11))
    whole["versions"][0]["credits"]["minor"] = some["versions"][0]["credits"]["minor"] = 21
    [a, b, c, d] = ask(tmp_path, who([(host, "parallel"), (whole, "minor")], took("L.1:3:다", "x"), taps=[("a", "x")]), who([(host, "parallel"), (some, "minor")], took("G.1:3:기초교육원:::교양"), taps=[("a", "G.1")]),
                       who([made(None, row("합", "major_elective", min_credits=30, sum={"of": "major", "not": ["x"]}), pid="a")], took("x"), taps=[("a", "x")]), who([two], [*took("x:3:나:::전필"), *hand("z::::2025-1:일선")], taps=[("a", "x"), ("a", "manual:z")]))
    assert [x["rows"]["a|부전공"] for x in a["looks"]] == ["6과목 남음"] * 2 and a["looks"][1]["majors"]["a"] == 6 and a["looks"][1]["seats"] == ["h|합"]
    assert (b["looks"][1]["rows"]["a|부전공"], b["looks"][1]["rows"]["a|고르기"]) == ("18학점 남음", "충족") and c["looks"][1]["rows"]["a|합"] == "27학점 남음"
    assert [(x["rows"]["a|전선"], x["rows"]["a|전필"]) for x in d["looks"]] == [("20학점 남음", "20학점 남음"), ("17학점 남음", "20학점 남음"), ("14학점 남음", "20학점 남음")]


@node
def test_ge_areas_lose_them(tmp_path):
    """실제 과정(국어국문학과 2026학번): 전공에 넣은 교양 과목은 영역에서 빠지고, 영역의 그 줄에는 까닭 'major' 가 붙는다. 영역의 목록에 없는 번호도, 번호가 둘인 과목의 수강한 번호도 그렇다"""
    [got, new, *both] = ask(tmp_path, who([KOREAN], took("C10.101:3:기초교육원::2026-1:교양", "C20.101:3:기초교육원::2026-1:교양"), entryYear=2026, taps=[(KOREAN, "C10.101")]),
                            who([KOREAN], took("C10.999:3:기초교육원::2026-1:교양", "C10.101:3:기초교육원::2026-1:교양"), entryYear=2026, taps=[(KOREAN, "C10.999")]), *(who([KOREAN], took(f"{x}:3:기초교육원::2026-1:교양"), entryYear=2026, taps=[(KOREAN, x)]) for x in ("C10.151", "C10.175")))
    first, then = got["looks"]
    fuller = {k for k in first["rows"] if first["rows"][k] != then["rows"][k]}
    assert first["ge"] == 6 and then["ge"] == 3 and then["majors"] == {KOREAN: 3} and not any("C10.101 major" in xs for xs in first["lines"].values())
    marked = {k for k, xs in then["lines"].items() if "C10.101 major" in xs}
    assert len(marked) >= 2 and marked <= fuller, (marked, fuller)
    assert first["marked"] == then["marked"] == {}  # 영역의 과목은 시트가 엔진의 것을 그려서 규정 쪽에는 적지 않는다
    keys = "common|hum-ge25-keys"  # 문화 해석과 상상, 역사적 탐구와 철학적 사유 …: 센 것, 전공에 넣은 것 차례로 맨 앞에
    assert new["looks"][1]["lines"][keys] == ["C10.101", "C10.999 major"] and [x["looks"][1]["lines"][keys] for x in both] == [["C10.151 major"], ["C10.175 major"]]


@node
def test_halves_lectures_and_tracks(tmp_path):
    """이론과 실험을 합친 교양을 전공에 넣으면 이론도 실험도 교양 줄을 채우지 않는다. 전공 평점의 전공은 외국어 진행 강좌의 줄까지 보고 넘긴 것(handOver)과 같다. 첨단융합학부의 트랙은 전공에 넣은 과목을 가져가지 않고, 트랙에 쓴 과목은 목록에 없다"""
    areas = {"areas": {"F33.": {"name": "물리", "courses": [{"code": "F33.901", "name": "합친 과목", "credits": 4, "since": 2027, "of": ["F33.902", "F33.903"]}, course("F33.902"), course("F33.903", 1)]}}}
    joined = who([made(None, total(), row("이론", "ge", min_count=1, courses=[course("F33.902")]), row("이론도", "ge", min_count=1, courses=[course("F33.902")], joined=True), pid="a")], took("F33.901:4:기초교육원:::교양"), taps=[("a", "F33.901")], data={"areas": areas})
    near, far = made(ANY, total(3), pid="a"), made(ANY, total(9), row("외국어", "other", min_count=1, foreign={"lang": "any", "min_count": 1, "major_count": 1}), pid="b", dept="나")
    spoken = who([(near, "parallel"), (far, "double")], [{**x, "no": "001"} for x in took(*(f"x{i}:3:다" for i in range(1, 5)))], data={"lectureLang": {"terms": {"2025-1": {"x4": "001"}}}})
    study, digital = "E31.103", "p-7fccc8d9"  # 학생자율연구: 탐구, 디지털헬스케어전공. 창의연구트랙이 이 교양 과목을 옮겨야 다 찬다(tests/test_requirement_tracks.py 의 study)
    records = [{"code": code, "name": code, "credits": n, "cls": cls, "dept": dept, "level": "학사", "term": "2026-1", "grade": "A0"}
               for code, n, cls, dept in (("M3639.002800", 3, "전필", "첨단융합학부"), ("M3639.001200", 3, "일선", "첨단융합학부"), ("M3639.001000", 3, "일선", "첨단융합학부"), (study, 2, "교양", ""))]
    [a, b, free, kept] = ask(tmp_path, joined, spoken, *(who([digital], records, entryYear=2026, given=g) for g in (None, {f"{digital}|2026-1|{study}": True})))
    assert [(x["rows"]["common|이론"], x["rows"]["common|이론도"]) for x in a["looks"]] == [("확인 필요", "충족"), ("1과목 남음", "1과목 남음")] and a["looks"][1]["majors"] == {"a": 4}
    assert a["looks"][1]["lines"] == {"a|합": ["F33.901+"]}
    assert b["looks"][0]["majors"] == {"a": 9, "b": 12} and b["looks"][0]["gpa"] == {"a": ["x1", "x2", "x3"], "b": ["x1", "x2", "x3", "x4"]}
    [free, kept] = [x["looks"][0] for x in (free, kept)]
    assert (free["general"], free["majors"][digital], study in free["list"][digital]) == (11, 0, False) and (kept["general"], kept["majors"][digital], kept["list"][digital][study]) == (9, 2, "on mine")


@node
def test_same_course_counts_once(tmp_path):
    """시간표에 있는 과목을 다른 곳에서 수강한 과목에 또 넣으면 한 번만 센다. 전필이나 전선으로 넣은 것은 학과가 인정했다는 말이라 시간표의 과목을 주전공에 넣은 것으로 보고, 시트에서 뺄 수 있다. 두 번 넣은 줄을 지워도 전공 학점은 그대로다. 이름은 띄어쓰기와 가운뎃점이 달라도 같다.
    시간표의 것이 F 이거나 드랍했거나 졸업 학점에 넣지 않은 대학원 과목이면 직접 넣은 것을 센다. 여러 학기 수강하는 과목은 같은 학기에 있을 때만 하나다"""
    p = made(None, total(39), *MAJOR, row("교양", "ge", min_credits=12, sum={"of": "ge"}), row("고르기", "major_choose", min_count=1, courses=[course("O.8"), course("O.9")]), pid="a")
    had = took("O.1:3:가", "x:3:나", "G.1:3:기초교육원:::교양", "y:3:나", "w:3:나", "z:3:나")
    had[1]["name"], typed = "시장 · 가격 1", [{**x, "name": n} for x, n in zip(hand("x:2", "G.1:3::::전필", "y:3::::일선", "w:3::::교양"), ("시장가격1", "G.1", " y ", "w"))]
    [got, said, late] = ask(tmp_path, who([p], [*had, *typed], taps=[("a", "x"), ("a", "x"), (None, "manual:x"), (None, "manual:y")]), who([p], [*had, *typed], given={"a|2025-1|x": False, "a|2025-1|y": True}), who([p], [*had, *hand("z:3:::2026-1")]))
    first, off, back, gone, other = got["looks"]
    keep = {f"manual:{x}": {f"a|2025-1|{x}": True} for x in ("x", "G.1")}
    assert (first["twice"], off["twice"], gone["twice"], said["looks"][0]["twice"]) == (keep, {"manual:G.1": keep["manual:G.1"]}, {"manual:G.1": keep["manual:G.1"]}, {"manual:G.1": keep["manual:G.1"]})
    for x in (gone, other):
        assert {k: v for k, v in x.items() if k not in ("list", "twice")} == {k: v for k, v in first.items() if k not in ("list", "twice")} and x["list"]["a"] == {**first["list"]["a"], "x": "on mine"}
    assert (first["total"], first["ge"], first["general"], first["majors"], first["put"], got["sum"]) == (18, 0, 9, {"a": 9}, {"a": 6}, 18)
    assert first["list"]["a"] == {"x": "on", "y": "off", "w": "off", "z": "off", "G.1": "on"} and first["metas"]["a"]["x"] == "나 · 3학점 · 2025년 1학기" and first["lines"]["a|합"] == ["O.1", "x+", "G.1+"] and first["gpa"]["a"] == ["O.1", "x", "G.1"]
    assert said["once"] == {f"manual:{x}": f"직접 추가 · {cls} · {n}학점 · 이미 시간표에 있음" for x, cls, n in (("x", "전선", 2), ("G.1", "전필", 3), ("y", "일선", 3), ("w", "교양", 3))} and list(got["once"]) == ["manual:G.1", "manual:w"]
    assert (off["total"], off["majors"], off["list"]["a"]["x"]) == (18, {"a": 6}, "off") and back == first and got["given"] == keep["manual:x"]
    assert said["looks"][0]["majors"] == {"a": 9} and said["looks"][0]["list"]["a"] == {"x": "off", "y": "on mine", "w": "off", "z": "off", "G.1": "on"}  # 시트에서 고른 것이 먼저다
    assert (late["looks"][0]["total"], late["looks"][0]["majors"], late["sum"], late["once"]) == (18, {"a": 6}, 18, {"manual:z": "직접 추가 · 전선 · 3학점 · 이미 2025년 1학기 시간표에 있음"})  # 학기가 달라도 한 과목이다

    lost = [{**took("x:3:나")[0], **m} for m in ({"grade": "F"}, {"dropped": True}, {"level": "석사", "toBachelor": False}, {"name": ""})]
    often = next(iter(json.loads((ROOT / "web" / "data" / "requirements" / "course_map.json").read_text(encoding="utf-8"))["repeat"]))
    nameless = [{**x, "name": ""} for x in hand("x")]
    more = ask(tmp_path, *(who([p], [x, *(hand("x") if x["name"] else nameless)]) for x in lost), *(who([p], [*took(f"{often}:1:나"), *hand(f"{often}:1:::{t}")]) for t in ("2025-1", "2025-2")))
    assert [(g["looks"][0]["total"], g["looks"][0]["majors"]["a"], len(g["once"])) for g in more] == [(3, 3, 0)] * 3 + [(6, 3, 0), (1, 1, 1), (2, 1, 0)]

    # 시트에서 체크한 과목도 같다: 다른 곳에서 전필로 수강하고 그 요건을 체크한 학생. 학점을 모르는 과목이면 직접 넣은 것을 센다
    tick = {"code": "O.8", "name": "O.8", "credits": 3, "cls": "", "dept": "", "level": "학사", "term": None, "checked": True}
    listed = made(None, total(), row("고르는 교양", "ge", min_count=1, courses=[course("F11.999"), course("F11.998")]), row("교양", "ge", min_credits=12, sum={"of": "ge"}), pid="a")
    [ticked, unknown, general] = ask(tmp_path, who([p], [tick, *hand("O.8:3::::전필")]), who([p], [{**tick, "credits": 0}, *hand("O.8:3::::전필")]), who([listed], [{**tick, "code": "F11.999", "name": "글"}, {**hand("w")[0], "name": "글"}]))
    assert (ticked["looks"][0]["total"], ticked["looks"][0]["majors"], ticked["looks"][0]["rows"]["a|고르기"], ticked["sum"], ticked["once"]) == (3, {"a": 3}, "충족", 3, {}) and ticked["looks"][0]["list"] == {"a": {}}
    assert (unknown["looks"][0]["total"], unknown["looks"][0]["majors"]) == (3, {"a": 3})
    assert (general["looks"][0]["total"], general["looks"][0]["ge"], general["looks"][0]["majors"], general["looks"][0]["rows"]["common|고르는 교양"]) == (3, 3, {"a": 0}, "충족")  # 어느 요건인지는 체크한 쪽이 정한다


@node
def test_same_course_goes_to_the_main_major(tmp_path):
    """전공으로 또 넣은 시간표의 과목은 주전공에 넣은 것이다: 인정 한도와 겹쳐 인정하는 과목 수를 쓰지 않고, 앱이 이미 인정한 과목이면 달라지는 것이 없다. 복수전공은 그대로고, 주전공 없이 복수전공만 고른 학생은 일반선택이다.
    자유전공학부 학생은 고른 주전공이고, 겹쳐 인정하지 않는 공과대학 전공을 여럿 골랐으면 어느 전공인지 몰라서 학생이 고를 때까지 넣지 않는다"""
    p, b = made({"max": 3, "parts": [NEAR]}, total(), pid="a"), made(None, total(), pid="b", dept="나")
    free = made(None, row("규칙", apart=["공과대학"]), pid="f", dept="바")
    c, d = (made(None, total(), pid=pid, dept=dept, college="공과대학") for pid, dept in (("c", "다"), ("d", "라")))
    [over, inside, double, alone, one, two] = ask(tmp_path, who([p], [*took("x", "y"), *hand("y")], taps=[("a", "y"), ("a", "y")]), who([p], [*took("x", "y"), *hand("x")]), who([(p, "parallel"), (b, "double")], [*took("x", "y"), *hand("y")]), who([(b, "double")], [*took("x:3:다"), *hand("x")]),
                                           who([free, (c, "parallel")], [*took("x"), *hand("x")]), who([free, (c, "parallel"), (d, "parallel")], [*took("x"), *hand("x")], taps=[("d", "x"), ("d", "x")]))
    assert [x["rules"]["a"]["인정"] for x in over["looks"]] == [[6, ["x", "y+"], {}], [3, ["x"], {"y": None}], [6, ["x", "y+"], {}]] and over["given"] == {}
    assert inside["looks"][0]["rules"]["a"]["인정"] == [3, ["x"], {"y": "limit"}] and inside["looks"][0]["total"] == 6
    assert (double["looks"][0]["majors"], double["looks"][0]["shared"], double["looks"][0]["total"]) == ({"a": 6, "b": 6}, 1, 6)
    assert (alone["looks"][0]["majors"], alone["looks"][0]["total"], alone["looks"][0]["list"]) == ({"b": 0}, 3, {"b": {"x": "off"}})
    assert one["looks"][0]["majors"] == {"f": 0, "c": 3} and [x["majors"] for x in two["looks"]] == [{"f": 0, "c": 0, "d": 0}, {"f": 0, "c": 0, "d": 3}, {"f": 0, "c": 0, "d": 0}] and two["looks"][0]["total"] == 3
    assert (one["looks"][0]["twice"], two["looks"][0]["twice"], alone["looks"][0]["twice"]) == ({"manual:x": {"c|2025-1|x": True}}, {}, {})


@node
def test_anyone_can_put_in_and_take_out(tmp_path):
    """레포 자료의 아무 학생이 아무 과목이나 넣고 빼도 지킬 것(tests/given_runner.mjs 의 anyone). 셋째는 공과대학 전공을 겹쳐 고른 자유전공학부 학생이다"""
    got = ask(tmp_path, {"random": 90, "seed": 1}, {"random": 40, "seed": 2, "main": HOST, "withs": ENGINEERING})
    assert [g["bad"] for g in got] == [{}, {}] and got[0]["students"] > 60 and got[1]["students"] > 30 and all(g["words"] > 2 * g["students"] and g["taps"] > g["students"] for g in got)
