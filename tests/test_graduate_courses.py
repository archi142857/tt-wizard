"""수강한 대학원 과목(update274, 디자인 269판): 학점은 학사 졸업 학점과 석사 수료 학점 가운데 하나에만 넣을 수 있어 학생이 고르고(기록의 toBachelor), 1, 2학년 때 수강한 것은 학교가 졸업 학점에 넣지 않는다.
넣지 않아도 수강한 학점과 평점에는 들어간다. 번호를 적지 않고 전공선택으로 인정하는 네 학과의 표(scripts/requirement_accepts.py 의 GRADUATE)와 앱의 계산(web/js/requirements.js)을 본다."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import requirement_accepts as ra  # noqa: E402
import requirements_import as ri  # noqa: E402
from test_requirement_accepts import course, made, row, took, total  # noqa: E402
from test_requirements import _run, node, programs  # noqa: E402

PROGS = programs()
LIFE, PHYSICS, MATH, GEOGRAPHY = "life-sciences", "p-76162784", "p-58922b29", "p-259c8d96"
BOOK = {}  # 대학원 과목 번호 → (이름, 학과, 학점, 교과구분, 이수과정): 2019년부터의 편람에서 마지막 것
for _path in ri.history_files(ri.HISTORY):
    for _code, _name, _dept, _credits, _cls, _level, *_ in json.loads(_path.read_text(encoding="utf-8"))["courses"]:
        if _level in ("석사", "박사", "석박사통합"):
            BOOK[_code] = (_name, _dept, float(_credits), _cls, _level)


def grad(*xs, box=None):
    """took 과 같은 꼴의 대학원 과목. 학기를 적지 않으면 2026년 1학기다. box: 수강한 과목의 칸 '졸업 학점에 포함'에서 고른 것(없으면 고른 적이 없다)"""
    return [{**t, "level": "석박사통합", "term": (x.split(":") + [""] * 5)[4] or "2026-1", **({} if box is None else {"toBachelor": box})} for x, t in zip(xs, took(*xs))]


def real(*codes, box=True, term="2026-1"):
    """편람의 대학원 과목을 들은 기록"""
    return [{"code": c, "name": BOOK[c][0], "dept": BOOK[c][1], "credits": BOOK[c][2], "cls": BOOK[c][3], "level": BOOK[c][4], "grade": "A0", "term": term, "toBachelor": box} for c in codes]


def ask(tmp_path, *cases):
    """(과정들, 과목들[, 학번과 학년]) → 답. 과정은 과정(이나 id)이나 (과정, 역할), 학번은 적지 않으면 2023"""
    out = []
    for picks, records, *more in cases:
        year, grade, told = (more[0] if more else ()) or (2023, None, None)
        chosen = [x if isinstance(x, tuple) else (x, "single") for x in picks]
        out.append({"kind": "graduate", "records": records, "grade": grade, "gradeYear": told, "picks": [{"program": p, "role": role, "entryYear": year} for p, role in chosen]})
    return _run(tmp_path, out)


# ---------------------------------------------------------------- 표와 자료

def test_the_table_of_departments():
    """번호 없이 대학원 과목을 전공선택으로 인정하는 줄은 모든 판에 표의 범위가 있고, 자료의 것은 모두 표에 있다. 학과 이름과 번호 앞자리로 열린 대학원 과목이 있고, 한도와 이수과정이 줄의 글에 있다"""
    have = {}
    for pid, prog in PROGS.items():
        for v in prog["versions"]:
            for r in v["requirements"]:
                if r.get("graduate"):
                    g, where = r["graduate"], (pid, r["id"], v["entry_years"])
                    have.setdefault((pid, r["id"]), []).append(v["entry_years"])
                    assert set(g) <= {"depts", "prefixes", "levels", "max", "roles"} and bool(g.get("depts")) != bool(g.get("prefixes")), where
                    assert "대학원" in r["text"] and "3학년" in r["text"] and ("max" not in g or re.search(rf"대학원 과목은( [^.]*)? {g['max']}학점까지", r["text"])), (where, r["text"])
                    assert "levels" not in g or f"대학원 과목({', '.join(g['levels'])})" in r["text"], (where, r["text"])
                    assert r.get("accept", {}).get("name") == ra.OTHERS, where  # 옆에 나오는 다른 학과 과목의 묶음과 가른다
    assert set(have) == {(pid, rid) for pid, rows in ra.GRADUATE.items() for rid in rows} and {pid for pid, _ in have} == {LIFE, PHYSICS, MATH, GEOGRAPHY}
    for (pid, rid), years in have.items():
        assert years == [v["entry_years"] for v in PROGS[pid]["versions"] for r in v["requirements"] if r["id"] == rid], (pid, rid)
        g = ra.GRADUATE[pid][rid]
        assert set(g.get("depts") or []) <= {dept for _, dept, *_ in BOOK.values()}, (pid, rid)
        assert all(any(code.startswith(x) for code in BOOK) for x in g.get("prefixes") or []), (pid, rid)
        if g.get("levels"):  # 적은 이수과정과 적지 않은 이수과정의 과목이 모두 있을 때만 적는다
            levels = {level for code, (*_, level) in BOOK.items() if code.startswith(tuple(g["prefixes"]))}
            assert set(g["levels"]) <= {"석사", "석박사통합", "박사"} and levels & set(g["levels"]) and levels - set(g["levels"]), (pid, rid, levels)


def test_other_texts_about_graduate_courses_do_not_accept_them():
    """글에 '대학원 과목'이 나오는데 표에 없는 줄은 전공으로 인정한다는 말이 아니다(수강할 수 있는 학년, 일반선택으로만 인정, 대상에서 제외). 새 줄이 생기면 표에 넣을지 본다"""
    others = {r["id"] for p in PROGS.values() for v in p["versions"] for r in v["requirements"] if "대학원 과목" in r["text"] and not r.get("graduate")}
    assert others == {"comp-grad-courses", "cls-substitute", "forestenv-grad-course", "edu-math-grad-course"}


# ---------------------------------------------------------------- 계산: 지어낸 과정

@node
def test_the_first_two_years(tmp_path):
    """1, 2학년 때인 것이 확실하면 학생이 고른 적이 있어도 졸업 학점에 넣지 않고 칸도 없다: 입학한 해와 그다음 해, 그해에 2학년을 넘을 수 없었던 때(학년은 해마다 하나씩만 오른다).
    확실하지 않으면 학생이 고른다. 입학할 때 2학년이 넘은 편입생은 고른 학년으로만 본다"""
    p = made(None, total())
    case = lambda term, entry, grade=None, told=None: ([p], grad(f"G.1::::{term}", box=True), (entry, grade, told))
    early = [case("2025-1", 2025), case("2026-2", 2025), case("2026-W", 2025), case("2026-2", 2023, 2, 2026), case("2025-1", 2023, 2, 2026), case("2024-2", 2023, 3, 2026), case("2026-2", 2025, 1, 2025), case("2025-2", 2025, 2, 2025)]
    asked = [case("2026-1", 2024), case("2026-S", 2024, 3, 2026), case("2026-1", 2023, 2, 2025), case("2025-1", 2023, 3, 2026), case("2025-2", 2025, 3, 2025), case("2026-1", 2025, 2, 2025), case("2025-1", 2025, 4, 2026)]
    got = ask(tmp_path, *early, *asked)
    for (_, [record], who), g in zip([*early, *asked], got):
        term, sure = record["term"], len(early) > 0 and (record["term"], who) in {(r["term"], w) for _, [r], w in early}
        assert g["taken"] == 3 and g["average"][:2] == [4, 3], (term, who)  # 수강한 학점과 평점에는 늘 있다
        assert (g["total"], g["have"], g["box"]) == ((0, 0, {}) if sure else (3, 3, {f"G.1 {term}": True})), (term, who, g)
        assert len(g["lost"]) == int(sure) and not g["left"], (term, who)
    assert got[0]["byTerm"] == {"2025-1": 3} and got[0]["lost"] == ["G.1 3학점 · 2025년 1학기"] and got[0]["meta"] == {"G.1 2025-1": "대학원 과목 · 3학점"} and got[0]["terms"] == {"2025-1": "3학점"}


@node
def test_the_student_chooses(tmp_path):
    """칸은 졸업 학점과 요건에 넣을지만 정한다. 고른 적이 없으면 규정이 번호로 적은 과목만 넣는다. 뺀 과목이 목록에 있으면 까닭이 붙고, 그 줄은 다시 남고, 같은 과목을 다시 권하지 않는다"""
    p = made(None, total(), row("목록", "major_choose", min_count=1, courses=[course("G.1"), course("A.1")]))
    named, other = (lambda box=None: ([p], grad("G.1", box=box))), (lambda box=None: ([p], grad("G.9", box=box)))
    on, on2, off, none, none2, yes = ask(tmp_path, named(), named(True), named(False), other(), other(False), other(True))
    for g in (on, on2):
        assert (g["total"], g["box"], g["left"], g["programs"][0]["credits"], g["programs"][0]["rows"]["목록"]) == (3, {"G.1 2026-1": True}, [], 3, "충족") and g["average"] == [4, 3, 4, 3] and not g["programs"][0]["why"]
    assert (off["total"], off["box"], off["left"], off["lost"], off["programs"][0]["credits"]) == (0, {"G.1 2026-1": False}, ["G.1 3학점 · 2026년 1학기"], [], 0)
    assert off["programs"][0]["rows"]["목록"] == "1과목 남음" and off["programs"][0]["why"] == off["programs"][0]["sheet"] == {"목록": ["G.1:choice"]} and off["programs"][0]["missing"]["목록"] == ["A.1"]
    assert off["taken"] == 3 and off["average"] == [4, 3, None, 0] and off["byTerm"] == {"2026-1": 3}  # 전공 학점에 없으니 전공 평점에도 없다
    for g in (none, none2):
        assert (g["total"], g["general"], g["box"], g["left"], g["taken"], g["average"][:2]) == (0, 0, {"G.9 2026-1": False}, ["G.9 3학점 · 2026년 1학기"], 3, [4, 3])
    assert (yes["total"], yes["general"], yes["box"], yes["left"], yes["programs"][0]["credits"]) == (3, 3, {"G.9 2026-1": True}, [], 0)  # 과정이 적지 않은 과목은 일반선택 학점이다
    assert on["fixed"] == off["fixed"] == ["G.1"] and none["fixed"] == yes["fixed"] == ["G.9"]  # 수강한 과목이라는 표시(빈 동그라미와 까닭)는 어느 쪽이든 있다
    # 체크한 과목이 앞에 있어도 전공 평점에서 빠지는 것은 그 대학원 과목이다(앱은 평점을 체크한 과목 없이 낸다)
    ticked = {"code": "A.1", "name": "A.1", "credits": 3, "cls": "", "dept": "", "level": "학사", "term": None, "checked": True}
    [mixed] = ask(tmp_path, ([made(None, total(), row("목록", "major_choose", min_count=3, courses=[course("G.1"), course("A.1"), course("A.2")]))], [ticked, *grad("G.1", box=False), *took("A.2::나:B0:2026-1")]))
    assert mixed["average"] == [3.5, 6, 3, 3] and mixed["programs"][0]["rows"]["목록"] == "1과목 남음"


@node
def test_a_list_that_only_needs_the_excluded_course(tmp_path):
    """목록의 과목을 다 수강했는데 하나를 졸업 학점에 넣지 않았으면 '확인 필요'가 아니라 그 과목이 남은 것이다(산업공학과의 대학원 세미나). 1, 2학년 때 수강한 것도 같다. 묶음이 있는 줄도 그 과목을 계산하지 않는다"""
    seminar = made(None, total(), row("세미나", "other", min_count=1, courses=[course("G.1", 1)]))
    both = made(None, total(), row("둘", "major_required", min_count=2, courses=[course("G.1"), course("A.1")]))
    groups = made(None, total(), row("영역", "major_choose", extra={"groups": [{"name": "ㄱ", "min_count": 1, "courses": [course("G.1"), course("A.1")]}, {"name": "ㄴ", "min_count": 1, "courses": [course("B.1")]}]}))
    first = lambda p, code: ([p], [*grad(f"{code}:1" if p is seminar else code, box=False), *took("B.1", "B.2")])
    one, early, two, area, area_on = ask(tmp_path, first(seminar, "G.1"), ([seminar], grad("G.1:1:::2025-1"), (2025, 1, 2025)), first(both, "G.1"), first(groups, "G.1"), ([groups], [*grad("G.1", box=True), *took("B.1")]))
    assert one["programs"][0]["rows"]["세미나"] == early["programs"][0]["rows"]["세미나"] == "1과목 남음"
    assert one["programs"][0]["why"] == {"세미나": ["G.1:choice"]} and early["programs"][0]["why"] == {"세미나": ["G.1:early"]} and "세미나" not in one["programs"][0]["missing"]
    assert two["programs"][0]["rows"]["둘"] == "2과목 남음" and two["programs"][0]["missing"]["둘"] == ["A.1"]
    assert area["programs"][0]["rows"]["영역"] == "1과목 남음" and area["programs"][0]["why"] == {"영역": ["G.1:choice"]} and area["programs"][0]["missing"]["영역"] == ["A.1"] and area_on["programs"][0]["rows"]["영역"] == "충족"


@node
def test_courses_without_credit_have_no_box(tmp_path):
    """드랍, F, U 인 과목에는 넣을 학점이 없다: 칸도 없고 어느 묶음에도 나오지 않는다. F 는 학사 과목처럼 평점에만 들어간다. 목록에 적힌 과목이면 아직 남은 과목이고(다시 수강할 수 있다),
    1, 2학년 때의 F 는 전공 평점에 들어가지 않는다"""
    p = made(None, total(), row("목록", "major_choose", min_count=1, courses=[course("G.1"), course("A.1")]))
    dropped = [{**x, "dropped": True} for x in grad("G.1", box=True)]
    f, u, d, first = ask(tmp_path, ([p], grad("G.1::나:F", box=True)), ([p], grad("G.1::나:U", box=True)), ([p], dropped), ([p], grad("G.1::나:F:2024-1")))
    for g in (f, u, d, first):
        assert (g["total"], g["taken"], g["box"], g["lost"], g["left"]) == (0, 0, {}, [], [])
        assert g["programs"][0]["missing"]["목록"] == ["G.1", "A.1"] and not g["programs"][0]["why"] and not g["programs"][0]["sheet"]
    assert f["average"] == [0, 3, 0, 3] and first["average"] == [0, 3, None, 0] and u["average"][1] == d["average"][1] == 0


@node
def test_a_retaken_course_follows_the_last_attempt(tmp_path):
    """재수강하면 마지막 수강에서 고른 것을 따른다. 1, 2학년 때 수강하고 3학년 때 재수강한 것도 고를 수 있다. 앞의 수강에는 칸이 없고 학점은 한 번만 있다"""
    p = made(None, total())
    pair = lambda a, b: [*grad("G.1::나:C0:2026-1", box=a), *grad("G.1::나:A0:2026-2", box=b)]
    on, off, late = ask(tmp_path, ([p], pair(False, True)), ([p], pair(True, False)), ([p], [*grad("G.1::나:C0:2024-1"), *grad("G.1", box=True)]))
    assert (on["total"], on["taken"], on["box"], on["left"]) == (3, 3, {"G.1 2026-2": True}, []) and on["average"][:2] == [4, 3]
    assert (off["total"], off["taken"], off["box"], off["left"]) == (0, 3, {"G.1 2026-2": False}, ["G.1 3학점 · 2026년 2학기"])
    assert (late["total"], late["taken"], late["box"], late["lost"]) == (3, 3, {"G.1 2026-1": True}, [])
    assert all(g["meta"][f"G.1 {term}"].endswith(" retake") for g, term in ((on, "2026-1"), (off, "2026-1"), (late, "2024-1")))


@node
def test_an_excluded_course_does_not_replace_a_bachelor_course(tmp_path):
    """같은 과목으로 보는 학사 과목과 대학원 과목을 모두 수강했을 때: 대학원 과목을 졸업 학점에 넣지 않으면 학사 과목이 그대로 있고, 넣으면 뒤의 수강이 앞의 것을 대신한다(재수강)"""
    p = made(None, total(), row("목록", "major_choose", min_count=1, courses=[{**course("A.1"), "alt_codes": ["G.1"]}]))
    records = lambda box: [*took("A.1::나:B0:2025-1"), *grad("G.1", box=box)]
    off, on, alone = ask(tmp_path, ([p], records(False)), ([p], records(True)), ([p], grad("G.1", box=False)))
    assert (off["total"], off["taken"], off["left"], off["programs"][0]["rows"]["목록"]) == (3, 6, ["G.1 3학점 · 2026년 1학기"], "충족") and not off["programs"][0]["why"]
    assert not any(m.endswith("retake") for m in off["meta"].values()) and off["average"] == [3.5, 6, 3, 3]  # 전공 평점에는 학사 과목만
    assert (on["total"], on["taken"], on["left"]) == (3, 3, []) and on["meta"]["A.1 2025-1"].endswith(" retake")
    assert alone["programs"][0]["rows"]["목록"] == "1과목 남음" and alone["programs"][0]["why"] == {"목록": ["A.1:choice"]}


@node
def test_courses_taken_in_several_semesters(tmp_path):
    """여러 학기 수강하는 과목(times)이면 학기마다 고른다: 넣은 학기만 줄의 칸을 채운다"""
    p = made(None, total(), row("실기", "major_required", min_count=2, courses=[{**course("G.1", 2), "times": 2}]))
    terms = lambda *boxes: [x for term, box in zip(("2025-2", "2026-1", "2026-2"), boxes) for x in grad(f"G.1:2:::{term}", box=box)]
    two, one, none = ask(tmp_path, ([p], terms(True, True)), ([p], terms(True, False, None)), ([p], terms(False, False)))
    assert (two["total"], two["programs"][0]["rows"]["실기"]) == (4, "충족")
    assert (one["total"], one["taken"], one["box"]) == (4, 6, {"G.1 2025-2": True, "G.1 2026-1": False, "G.1 2026-2": True}) and one["left"] == ["G.1 2학점 · 2026년 1학기"] and one["programs"][0]["rows"]["실기"] == "충족"
    assert one["average"] == [4, 6, 4, 4]  # 전공 평점에는 넣은 두 학기만
    assert (none["total"], none["taken"], none["programs"][0]["rows"]["실기"]) == (0, 4, "2과목 남음")


@node
def test_the_rule_without_numbers(tmp_path):
    """번호 없이 인정하는 줄(graduate): 학과나 번호 앞자리가 맞는 대학원 과목만, 적은 역할에서만, 한도 안에서 전공으로 인정한다. 같은 학과의 학사 과목은 아니다"""
    p = made(None, total(), row("대학원", graduate={"depts": ["나"], "max": 6, "roles": ["single", "double"]}))
    host = (made(None, total(), pid="h", dept="다"), "parallel")
    many = [*grad("G.1", "G.2", "G.3", box=True), *grad("G.4:3:라", box=True), *took("A.1", "A.2")]
    one, two, minor = ask(tmp_path, ([p], many), ([host, (p, "double")], many), ([host, (p, "minor")], many))
    assert one["programs"][0]["accepted"] == {"대학원#graduate": ["대학원 과목", 6, 6, ["G.1", "G.2"], ["G.3:limit"]]} == two["programs"][1]["accepted"]
    assert (one["programs"][0]["credits"], one["general"], one["total"]) == (6, 12, 18) and two["programs"][1]["credits"] == 6
    assert minor["programs"][1]["accepted"] == {} and minor["programs"][1]["credits"] == 0
    # 대학원 과목으로 채운 학점도 그 전공의 것이다: 앞의 전공에 남은 다른 학과 과목(C.1)을 모자라는 전공에 넘길 수 있다(update268)
    theirs = {"parts": [{"depts": ["다"]}]}
    [full] = ask(tmp_path, ([(made(theirs, total(9), row("대학원", graduate={"depts": ["가"]}), pid="a"), "parallel"), (made(theirs, total(3), pid="b", dept="나"), "minor")], [*took("A.1:3:가", "A.2:3:가", "C.1:3:다"), *grad("G.1:3:가", box=True)]))
    assert [x["credits"] for x in full["programs"]] == [9, 3] and [x["rows"]["합"] for x in full["programs"]] == ["충족", "충족"]


# ---------------------------------------------------------------- 계산: 번호 없이 인정하는 네 학과

@node
def test_four_departments_accept_graduate_courses(tmp_path):
    """졸업 학점에 넣은 것만 전공선택으로 인정한다: 생명과학부는 자연과학대학 과목 6학점까지, 지리학과는 제 과목 6학점까지, 물리학전공은 제 전공의 번호 가운데 박사 과목이 아닌 것, 수리과학부는 제 과목. 한도를 넘은 것은 일반선택 학점이다"""
    life = real("3344.619", "3343.503A", "3344.572")  # 생명과학부 3, 화학부 3, 생명과학부 2
    physics, math, geography = real("3342.514", "M1419.000900", "M1420.000100", "3342.669"), real("3341.601", "3341.642"), real("208.540", "208.549", "208.552A")
    host = ("p-638ed6b5", "parallel")
    a, b, c, d, e, f, g = ask(tmp_path, ([LIFE], life), ([PHYSICS], physics), ([MATH], math), ([GEOGRAPHY], geography), ([host, (GEOGRAPHY, "minor")], geography[:1]), ([host, (MATH, "double")], math), ([LIFE], [{**x, "toBachelor": False} for x in life]))
    rule = lambda got, i=0: next(iter(got["programs"][i]["accepted"].items()))
    assert rule(a) == ("bio-elective#graduate", ["대학원 과목", 6, 6, ["3344.619", "3343.503A"], ["3344.572:limit"]]) and (a["programs"][0]["credits"], a["general"], a["total"]) == (6, 2, 8)
    assert rule(b) == ("phys-elective#graduate", ["대학원 과목", None, 6, ["3342.514", "M1419.000900"], []]) and (b["programs"][0]["credits"], b["general"]) == (6, 6)  # 천문학전공 과목과 박사 과목은 일반선택
    assert rule(c)[1][2:] == [6, ["3341.601", "3341.642"], []] and c["general"] == 0
    assert rule(d)[1][1:3] == [6, 6] and len(rule(d)[1][4]) == 1 and (d["programs"][0]["credits"], d["general"]) == (6, 3)
    assert rule(e, 1)[1][2] == e["programs"][1]["credits"] == 3 and rule(f, 1)[1][2] == f["programs"][1]["credits"] == 6 and f["programs"][0]["credits"] == 0  # 통계학과는 수리과학부 과목을 인정하지만 대학원 과목은 아니다
    assert rule(g)[1][2:] == [0, [], []] and (g["total"], g["general"], g["taken"]) == (0, 0, 8) and len(g["left"]) == 3
    assert a["average"][2:] == [4, 6]  # 전공 평점은 전공으로 인정한 것만
