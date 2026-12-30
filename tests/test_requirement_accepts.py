"""전공으로 인정하는 다른 학과 과목과 그 한도(update238): 표(scripts/requirement_accepts.py), 표를 단 자료, 한도와 겹침을 지켜 세는 앱(web/js/requirements.js majorCourses).
졸업 학점으로도 인정하지 않는 과목(update242)도 여기서 본다."""

import json
import re
import sys
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import merged_courses  # noqa: E402
import requirement_accepts as ra  # noqa: E402
import requirement_joint as rj  # noqa: E402
import requirements_import as ri  # noqa: E402
import shared_majors as sm  # noqa: E402
from test_requirements import _run, node, programs  # noqa: E402

PROGS = programs()
NAMES = {p["program"]: pid for pid, p in PROGS.items()}
HIST, DEPTS = ri.history_courses(ri.HISTORY), ri.course_depts(ri.HISTORY)
MERGED = {code for code, *_ in merged_courses.MERGED}  # 2027년 1학기부터 열리는 번호(update254)
BOOK = {}  # 번호 → 편람이 그 과목을 연 (이름, 학점)들
for _path in ri.history_files(ri.HISTORY):
    for _c in json.loads(_path.read_text(encoding="utf-8"))["courses"]:
        BOOK.setdefault(_c[0], set()).add((_c[1], float(_c[3])))


def accepting():
    """인정 규칙이 있는 줄: (과정 id, 과정, 판, 줄)"""
    for pid, prog in PROGS.items():
        for v in prog["versions"]:
            for r in v["requirements"]:
                if r.get("accept"):
                    yield pid, prog, v, r


# ---------------------------------------------------------------- 표와 자료

def test_every_rule_of_the_table_is_in_the_data():
    """표의 줄은 모든 판에 규칙이 있고, 자료의 규칙은 모두 표에 있다. 한도는 역할이나 숫자다"""
    have = {}
    for pid, _, v, r in accepting():
        have.setdefault((pid, r["id"]), []).append(v["entry_years"])
    assert set(have) == {(pid, rid) for pid, rows in ra.ACCEPTS.items() for rid in rows}
    for (pid, rid), years in have.items():
        rows = [v["entry_years"] for v in PROGS[pid]["versions"] for r in v["requirements"] if r["id"] == rid]
        assert years == rows, (pid, rid)
    roles = {"single", "parallel", "double", "minor"}
    for pid, _, v, r in accepting():
        a, where = r["accept"], (pid, r["id"], v["entry_years"])
        assert a["parts"] and set(a) <= {"name", "roles", "max", "count", "letter", "alone", "twins", "parts"}, where
        assert set(a.get("roles") or []) <= roles, where
        for box in (a, *a["parts"]):
            for key in ("max", "count"):
                x = box.get(key)
                assert x is None or (isinstance(x, int) and x > 0) or (set(x) <= roles and all(n > 0 for n in x.values())), where
        for p in a["parts"]:
            assert set(p) <= {"courses", "prefixes", "depts", "any", "every", "not", "from", "until", "max", "count", "by_main", "claim"}, where
            assert p.get("courses") or p.get("prefixes") or p.get("depts") or p.get("any"), where
            assert all(re.fullmatch(r"20\d\d-[1SW2]", p[k]) for k in ("from", "until") if k in p), where


def test_two_rules_of_one_major_have_names():
    """한 역할에 규칙이 둘 이상이면 화면이 가를 이름이 저마다 있다(update242). 이름이 줄의 글에 나오는 말과 어긋나지 않게 짧게 적는다"""
    found = 0
    for pid, prog in PROGS.items():
        for v in prog["versions"]:
            for role in ("single", "parallel", "double", "minor"):
                names = [r["accept"].get("name") for r in v["requirements"] if r.get("accept") and role in (r["accept"].get("roles") or r.get("applies_to") or [role])]
                names += ["대학원 과목" for r in v["requirements"] if r.get("graduate") and role in (r["graduate"].get("roles") or r.get("applies_to") or [role])]  # 앱이 붙이는 이름(update274)
                if len(names) > 1:
                    found += 1
                    assert all(names) and len(set(names)) == len(names), (pid, v["entry_years"], role, names)
                assert all(len(n) <= 14 for n in names if n), (pid, names)
    assert found >= 30


NOT_OPENED = {"M2641.0019"}  # 동남아시아언어문명전공의 번호로 공식 목록에 있지만 2019년부터 열린 적이 없다


@lru_cache(None)
def opened(prefix):
    return any(code.startswith(prefix) for code in BOOK)


def test_rules_name_real_courses_and_departments():
    """표에 번호로 적은 과목은 2019년부터 열린 것이고, 학과 이름과 번호 앞자리로 열린 과목이 있다. 이름과 학점은 편람의 것이다. 한 규칙에 같은 과목이 두 번 없다"""
    names = {d for ds in DEPTS.values() for d in ds}
    written = {code for rows in ra.ACCEPTS.values() for specs in rows.values() for s in (specs if isinstance(specs, list) else [specs]) for p in s["parts"] for x in p.get("codes", "").split() for code in x.split("~")}
    assert len(written) > 250 and written <= set(HIST), written - set(HIST)
    for pid, _, v, r in accepting():
        where, seen = (pid, r["id"], v["entry_years"]), []
        for p in r["accept"]["parts"]:
            for c in p.get("courses") or []:
                assert set(c) <= {"code", "name", "credits", "alt_codes"} and c["name"], (where, c)  # 줄에 있던 목록(moved)에는 2019년 앞에 닫힌 번호도 있다
                assert c["code"] not in BOOK or "credits" not in c or c["credits"] in {n for _, n in BOOK[c["code"]]}, (where, c)
                seen.append(c["code"])
            assert set(p.get("depts") or []) <= names, (where, set(p["depts"]) - names)
            assert all(opened(x) or x in NOT_OPENED for x in [*(p.get("prefixes") or []), *(p.get("not") or [])]), where
        assert len(seen) == len(set(seen)), where
        for own, *others in r["accept"].get("twins") or []:
            assert {own, *others} <= set(BOOK), where


# 글이 한도를 다른 말로 적은 줄: 화학생물공학부(전공선택 가운데 4과목은 학부가 연 과목), 원자핵공학과와 산업공학과처럼 한도가 없는 줄은 볼 것이 없다
OTHER_WORDS = {("chem-bio-eng", "cbe-elective-scope")}


def test_caps_are_the_numbers_in_the_text():
    """한도의 숫자는 그 줄의 글에 있다. 역할마다 다르면 그 숫자가 모두 있다"""
    numbers = lambda x: set() if x is None else {x} if isinstance(x, int) else set(x.values())
    seen = 0
    for pid, prog, v, r in accepting():
        if (pid, r["id"]) in OTHER_WORDS:
            continue
        text, a, where = r["text"], r["accept"], (prog["program"], r["id"], v["entry_years"])
        for box in (a, *a["parts"]):
            for n in numbers(box.get("max")) | set(box.get("by_main") or []):
                assert re.search(rf"(?<!\d){n}학점", text) or any(re.search(rf"(?<!\d){n // 3}과목", text) for _ in [0] if n % 3 == 0), (where, n, text)
                seen += 1
            for n in numbers(box.get("count")):
                assert re.search(rf"(?<!\d){n}과목", text), (where, n, text)
                seen += 1
    assert seen > 150


def test_joint_major_courses_are_named_for_their_departments():
    """학과가 주관하는 연합전공과 연계전공의 과목(shared_majors.JOINT): 과정의 joint_prefixes 이고, 편람은 그 번호를 그 학과 이름으로도 연다. 번호 앞자리는 연합전공이나 연계전공의 것이다"""
    assert {p["program"]: p["joint_prefixes"] for p in PROGS.values() if p.get("joint_prefixes")} == {n: codes.split() for n, codes in sm.JOINT.items()}
    theirs = {x for t in rj.JOINT.values() for _, prefixes, *_ in t.get("accept") or [] for x in prefixes}
    ours = {x for codes in sm.JOINT.values() for x in codes.split()}
    hosts = {x: {d for code, ds in DEPTS.items() if code.startswith(x) for d in ds} for x in theirs | ours}  # 번호 앞자리 → 그 과목을 연 학과 이름들
    for name, codes in sm.JOINT.items():
        for x in codes.split():
            assert hosts[x] & set(PROGS[NAMES[name]]["depts"]), (name, x)
            assert x in theirs or (len(x.split(".")[1]) == 6 and x in HIST) or x == "4251.", (name, x)  # 지식경영전략(4251.002A)은 기술경영의 전공필수다
    # 다른 전공과 이름을 나눠 쓰지 않는 학과가 여는 연합전공, 연계전공의 번호는 모두 적혀 있다(경영학과의 251, M1338, M2171 은 경영학과의 번호다)
    for prog in PROGS.values():
        if prog["kind"] == "multi" or prog["code_prefixes"] or not prog["depts"] or prog["program"].startswith("혁신공유학부"):
            continue
        free = {d for d in prog["depts"] if d not in (prog.get("dept_prefixes") or {})}
        assert {x for x in theirs - {"251.", "M1338.", "M2171."} if hosts[x] & free} <= set(prog.get("joint_prefixes") or []), prog["program"]


# ---------------------------------------------------------------- 셈: 지어낸 과정

ROLES = ["single", "parallel", "double", "minor"]


def course(code, credits=3):
    return {"code": code, "name": code, "credits": credits}


def row(rid, typ="rule", roles=ROLES, **kw):
    return {"id": rid, "type": typ, "applies_to": list(roles), "text": rid, "name": rid, "status": "확인", "src": [], "min_count": None, "min_credits": None, "courses": [], **kw}


def total(need=39, **more):
    return row("합", "major_elective", min_credits=need, sum={"of": "major", **more})


def made(accept=None, *rows, pid="t", dept="가", **kw):
    """지어낸 과정 하나: 전공 학점 줄과 인정 규칙 줄"""
    rows = [*rows, *([row("인정", accept=accept)] if accept else [])]
    return {"id": pid, "program": pid, "college": "", "unit": pid, "kind": "major", "version_key": "entry", "depts": [dept] if dept else [], "code_prefixes": [], "exists_for": [2019, 2026], "sources": {},
            "versions": [{"entry_years": [2019, 2026], "basis": "입학년도", "credits": {"grad": 130}, "requirements": rows}], **kw}


def took(*xs):
    """'번호[:학점[:학과[:성적[:학기[:교과구분]]]]]' → 들은 과목. 학과는 '나', 교과구분은 전선"""
    out = []
    for x in xs:
        code, credits, dept, grade, term, cls = [*x.split(":"), *[""] * 5][:6]
        out.append({"code": code, "name": code, "credits": int(credits or 3), "dept": dept or "나", "grade": grade or "A0", "term": term or "2025-1", "cls": cls or "전선", "status": "taken"})
    return out


def count(tmp_path, *cases):
    """(과정들, 과목들) → 과정마다의 답. 과정은 과정이나 (과정, 역할)"""
    asked = [{"kind": "accepted", "records": records, "picks": [{"program": p, "role": role, "entryYear": 2024} for p, role in (x if isinstance(x, tuple) else (x, "single") for x in picks)]} for picks, records in cases]
    return _run(tmp_path, asked)


@node
def test_caps(tmp_path):
    """한도 안에서 학점이 가장 많아지게 고르고 과목을 쪼개지 않는다. 한도는 학점, 과목 수, 역할마다의 것, 부분마다의 것이 있다. 한도가 없으면 모두 센다"""
    na = {"depts": ["나"]}
    p = lambda **kw: made({"parts": [na], **kw}, total())
    four = took("a:4", "b:4", "c", "d")
    parts = made({"max": 9, "parts": [{"depts": ["다"], "max": 3}, na]}, total())
    [[x], [y], [z], *by_role, [w], [free]] = count(
        tmp_path, ([p(max=12)], four), ([p(count=2)], four), ([p(max=3)], took("a:4")),
        *(([(p(max={"single": 6, "parallel": 3}), role)], took("a", "b", "c")) for role in ROLES),
        ([parts], took("a:3:다", "b:3:다", "c", "d", "e")), ([p()], four))
    assert x["credits"] == 11 and x["rules"]["인정"] == {"max": 12, "count": None, "credits": 11, "taken": ["a", "b", "c"], "over": ["d"]}
    assert y["credits"] == 8 and y["rules"]["인정"]["taken"] == ["a", "b"] and z["credits"] == 0 and z["rules"]["인정"]["over"] == ["a"]
    assert x["why"] == {"d": "limit"} and y["why"] == {"c": "limit", "d": "limit"} and w["why"] == {"b": "limit", "e": "limit"} and not free["why"]  # 부분의 한도(b)도 한도다
    assert [r["credits"] for [r] in by_role] == [6, 3, 9, 9]  # 역할의 숫자가 없으면 한도가 없다
    assert w["credits"] == 9 and w["rules"]["인정"]["taken"] == ["a", "c", "d"] and free["credits"] == 14
    assert x["marked"] == {"합": ["a", "b", "c"]} and x["gpa"] == ["a", "b", "c"]  # 줄의 시트에 '인정'으로, 전공 평점에는 센 과목만


@node
def test_a_course_accepted_by_another_rule_is_not_over(tmp_path):
    """규칙이 둘이면 한 규칙의 한도를 넘은 과목을 다른 규칙이 인정할 수 있다. 그 과목은 넘은 것으로 알리지 않는다(update242, 라이팅 12/25)"""
    na = {"depts": ["나"]}
    p = made({"count": 1, "parts": [na]}, row("먼저", accept={"count": 2, "parts": [na]}), total())
    [[got]] = count(tmp_path, ([p], took("a", "b", "c", "d")))
    first, second = got["rules"]["먼저"], got["rules"]["인정"]
    assert got["credits"] == 9 and first["taken"] == ["a", "b"] and second["taken"] == ["c"] and first["over"] == second["over"] == ["d"]


@node
def test_which_courses_match(tmp_path):
    """목록, 번호 앞자리, 학과 가운데 하나에 맞으면 된다. 학과로 맞추는 것은 전필과 전선만(every 면 다). 교양, 교직, 대학원 과목, F 는 아니다"""
    na, p = {"depts": ["나"]}, lambda *parts, **kw: made({"parts": list(parts), **kw}, total())
    mixed = took("L.1:3:다::2025-1:일선", "P.1:3:다", "Q.1", "Q.2::::2025-1:일선", "Q.3::::2025-1:교양", "Q.4::::2025-1:교직", "Q.5::나:F", "Z.1:3:다", "X.1")
    listed = {"courses": [course("L.1")], "prefixes": ["P."], "depts": ["나"], "not": ["X."]}
    terms = took("Q.1:3:나:A0:2022-2", "Q.2:3:나:A0:2023-1", "Q.3:3:나:A0:2024-1")
    letters = took("Q.1:3:나:S:2021-2", "Q.2:3:나:S:2022-1", "Q.3")
    seminar = made({"parts": [na]}, total(), row("세미나", "other", credit="general", courses=[course("Q.1")]))  # 채워도 일반선택 학점인 줄(첨단융합학부의 '나의 미래')
    graduate = [{**x, "level": "석사", **box} for x, box in zip(took("G.1::::2026-1", "G.2::::2026-1", "G.3::::2026-1"), ({"toBachelor": True}, {"toBachelor": True}, {}))]
    got = count(tmp_path, ([p(listed)], mixed), ([p({"any": True})], mixed), ([p({"depts": ["나"], "every": True})], mixed),
                ([p({"depts": ["나"], "from": "2023-1"})], terms), ([p({"depts": ["나"], "until": "2023-1"})], terms),
                ([p({"depts": ["나"]}, letter=True)], letters), ([p({"depts": ["나"]}, letter="2022-1")], letters),
                ([p({"courses": [course("G.1")], "depts": ["나"]})], graduate), ([seminar], took("Q.1", "Q.2")))
    taken = [r["rules"]["인정"]["taken"] for [r] in got]
    assert taken == [["L.1", "P.1", "Q.1"], ["P.1", "Q.1", "Z.1", "X.1"], ["Q.1", "Q.2", "X.1"], ["Q.2", "Q.3"], ["Q.1", "Q.2"], ["Q.3"], ["Q.1", "Q.3"], ["G.1"], ["Q.2"]]
    assert [r["why"] for [r] in got] == [{}, {}, {}, {}, {}, {"Q.1": "letter", "Q.2": "letter"}, {"Q.2": "letter"}, {}, {}]  # S/U 때문에 빠진 것은 까닭을 알린다(update241)


@node
def test_own_courses_come_first(tmp_path):
    """제 과목은 한도에 들지 않는다. claim 이면 다른 줄 목록의 과목도 한도 안이고, 내용이 같은 제 과목(twins)이 있으면 인정하지 않는다. 학과가 다른 학과 학생을 위해 연 과목(for_others)과
    주관하는 연합전공의 과목(joint_prefixes)은 제 과목이 아니다"""
    common = row("공통", "major_choose", min_credits=3, courses=[course("C.1"), course("C.2"), course("C.3")])
    claim = lambda on: made({"max": 6, "parts": [{"prefixes": ["C."], **({"claim": True} if on else {})}]}, total(), common)
    twins = made({"parts": [{"depts": ["나"]}], "twins": [["T.1", "O.1", "O.2"]]}, total())
    named = made({"max": 3, "parts": [{"depts": ["가", "나"]}]}, total(), row("필수", "major_required", min_count=1, courses=[course("J.1")]), for_others=["G."], joint_prefixes=["J."])
    mine = took("J.1:3:가", "J.2:3:가", "J.3:3:가", "G.1:3:가", "O.1:3:가")
    got = count(tmp_path, ([claim(True)], took("C.1", "C.2", "C.3", "O.1:3:가")), ([claim(False)], took("C.1", "C.2", "C.3")),
                ([twins], took("T.1", "O.2:3:가")), ([twins], took("T.1", "O.3:3:가")), ([named], mine), ([(named, "minor")], mine))
    credits = [r["credits"] for [r] in got]
    assert credits == [9, 9, 3, 6, 9, 12]
    assert got[0][0]["rules"]["인정"]["over"] and got[0][0]["rows"]["공통"] and not got[1][0]["rules"]["인정"]["taken"] and got[2][0]["rules"]["인정"]["over"] == ["T.1"]
    assert got[4][0]["rules"]["인정"] == {"max": 3, "count": None, "credits": 3, "taken": ["J.2"], "over": ["J.3"]}  # 다른 학과 학생을 위한 G.1 은 넘친 것에도 없다
    assert got[2][0]["why"] == {"T.1": "twin"} and got[4][0]["why"] == {"J.3": "limit"}


@node
def test_courses_of_two_majors(tmp_path):
    """다른 전공에 이미 센 과목은 함께 셀 수 있는 3과목까지만 인정하고, 부전공과는 함께 세지 않는다. alone 이면 함께 이수하는 전공의 과목은 인정하지 않는다. by_main 은 주전공 학과의 한도가 따로다"""
    a, b = made(None, total(), pid="a", dept="나"), lambda **kw: made({"parts": [{"depts": ["나", "다"]}], **kw}, total(), pid="b")
    five = took("a", "b", "c", "d", "e:3:다")
    main = made({"parts": [{"depts": ["나", "다"], "by_main": [6, 3]}]}, total(), pid="b")
    six = took("a", "b", "c", "d:3:다", "e:3:다")
    got = count(tmp_path, ([(a, "parallel"), (b(), "double")], five), ([(a, "parallel"), (b(), "minor")], five), ([(a, "parallel"), (b(alone=True), "double")], five),
                ([(a, "parallel"), (b(alone=["double"]), "double")], five), ([(a, "parallel"), (b(alone=["minor"]), "double")], five), ([(a, "parallel"), (main, "double")], six), ([(b(), "single")], five))
    assert [r[-1]["credits"] for r in got] == [12, 3, 3, 3, 12, 9, 15]
    assert got[0][1]["rules"]["인정"]["taken"] == ["a", "b", "c", "e"] and got[0][1]["rules"]["인정"]["over"] == ["d"]
    assert got[5][1]["rules"]["인정"]["taken"] == ["a", "b", "d"] and got[5][1]["why"] == {"c": "limit", "e": "limit"}
    assert got[0][1]["why"] == {"d": "shared"} and got[1][1]["why"] == got[2][1]["why"] == dict.fromkeys("abcd", "shared")  # 겹쳐 셀 수 있는 3과목이 다 찬 것도 한도가 아니라 겹침이다


@node
def test_the_major_that_lacks_gets_the_course(tmp_path):
    """다른 학과에서 인정한 과목이 그 전공에 없어도 되면 모자라는 전공이 쓴다(update268): 둘 다 인정하는 과목은 모자라는 전공에 두고, 겹쳐 인정하는 3과목에 든 것이면 그 자리를 내준다.
    어느 전공의 어느 줄도 더 모자라게 하지 않고, 내놓은 과목은 다른 전공이 세고 있어야 하고, 제 학과 과목은 내놓지 않는다"""
    first = lambda need, theirs, *rows: (made({"parts": [{"depts": theirs}]} if theirs else None, total(need), *rows, pid="a"), "parallel")
    second = lambda need, theirs, role="double", **kw: (made({"parts": [{"depts": theirs}], **kw}, total(need), pid="b", dept="나"), role)
    a, b, c = (lambda n, k=1: took(*(f"A.{i}:3:가::2024-{k}:전필" for i in range(1, n + 1)))), (lambda n: took(*(f"B.{i}:3:나" for i in range(1, n + 1)))), (lambda n: took(*(f"C.{i}:3:다" for i in range(1, n + 1))))
    electives, required = (row(k, t, min_credits=9, sum={"of": "major", "cls": [k]}) for k, t in (("전선", "major_elective"), ("전필", "major_required")))
    got = count(tmp_path,
                ([first(9, ["다"]), second(15, ["다"])], a(3) + c(5)),  # 셋째 학과의 다섯 과목: 셋은 겹쳐 인정하고 남은 둘은 모자라는 쪽에
                ([first(9, ["나"]), second(21, ["가"])], a(4) + b(4)),  # 서로 인정한다: 앞의 전공이 차지한 겹치는 자리 셋을 뒤의 전공이 쓴다. 넷째 과목(B.4)이 그 자리에 다시 들어가지 않는다
                ([first(18, ["나"]), second(21, ["가"])], a(4) + b(4)),  # 앞의 전공에도 둘은 있어야 하니 한 자리만
                ([first(9, ["다"]), second(9, ["다"], "minor")], a(3) + c(3)),  # 부전공과는 겹쳐 인정하지 않는다: 셋을 다 넘긴다
                ([first(9, ["다"], electives), second(9, ["다"], "minor")], a(3) + c(3)),  # 전공 학점은 남아도 전선 9학점 줄이 모자라게 되면 넘기지 않는다
                ([first(9, ["다"]), second(10, ["다"], "minor", max=4)], a(3) + b(2) + took("C.1:3:다", "C.2:4:다")),  # C.2 까지 넘기면 한도 때문에 먼저 넘긴 C.1 을 아무도 세지 않는다
                ([first(9, None), second(18, ["가"])], a(6) + b(2)),  # 제 학과 과목은 남아도 그대로: 겹쳐 인정하는 셋까지만
                ([first(9, ["다"]), (made({"parts": [{"depts": ["다"]}]}, required, pid="b", dept="나"), "minor")], a(3) + c(3)))  # 전필이 모자란 것은 인정 과목으로 채워지지 않으니 그대로 둔다
    credits = [[r["credits"] for r in rs] for rs in got]
    assert credits == [[18, 15], [12, 21], [18, 15], [9, 9], [18, 0], [13, 9], [18, 15], [18, 0]]
    rules = [[r["rules"].get("인정") for r in rs] for rs in got]
    assert rules[0][0]["taken"] == ["C.1", "C.2", "C.3"] and rules[0][1]["taken"] == ["C.1", "C.2", "C.3", "C.4", "C.5"] and got[0][0]["why"] == {"C.4": "shared", "C.5": "shared"} and not got[0][1]["why"]
    assert rules[1][0]["taken"] == [] and got[1][0]["why"] == dict.fromkeys(["B.1", "B.2", "B.3", "B.4"], "shared") and rules[1][1]["taken"] == ["A.1", "A.2", "A.3"] and got[1][1]["why"] == {"A.4": "shared"}
    assert rules[5][0]["taken"] == ["C.2"] and rules[5][1]["taken"] == ["C.1"]
    assert got[0][0]["rows"] == {"합": "충족"} and got[0][1]["rows"] == {"합": "충족"} and got[4][1]["rows"] == {"합": "9학점 남음"}
    assert got[0][0]["gpa"] == ["A.1", "A.2", "A.3", "C.1", "C.2", "C.3"] and got[0][1]["gpa"] == ["C.1", "C.2", "C.3", "C.4", "C.5"]  # 전공 평점도 센 전공에만


@node
def test_listed_courses_of_other_departments_are_handed_over(tmp_path):
    """제 요건 줄에 적힌 다른 학과의 과목도, 겹쳐 인정하는 3과목이 다 차서 모자란 전공이 있으면 내놓는다(update290): 학점이 남는 경영학과가 사회학과에 산업조직론을 둔다.
    그 과목을 고르는 줄이 모자라거나 `확인 필요`가 되면 다른 과목을 내놓고, 제 학과 과목과 어느 학과가 열었는지 모르는 과목은 내놓지 않는다.
    겹친 과목이 셋보다 많아서 하나로는 자리가 나지 않으면 필요한 만큼만 함께 내놓는다"""
    first = lambda *rows, **kw: (made({"parts": [{"depts": ["다"]}]}, total(12), *rows, pid="a", **kw), "parallel")  # 가 학과. 다 학과 과목을 인정한다
    names = ["A.1", "A.2", "A.3", "C.1", "C.2"]
    listed = lambda *codes, n=None, dept="나", need=9: (made(None, total(need), row("목록", "major_choose", min_count=n or 1, courses=[course(c) for c in codes]), pid="b", dept=dept), "double")
    records = took(*(f"A.{i}:3:가" for i in (1, 2, 3)), "C.1:3:다", "C.2:3:다")
    both = lambda *codes: made(None, total(9), *(row(f"줄 {c}", "major_required", min_count=1, courses=[course(c)]) for c in codes), pid="b", dept="나")
    got = count(tmp_path,
                ([first(), listed(*names)], records),  # 다 학과의 과목 하나를 내놓는다
                ([first(), listed(*names, need=15)], records),  # 다섯 과목이 다 있어야 하는 전공은 그대로
                ([first(), (made(None, total(9), row("다른 학과", "major_choose", min_count=2, courses=[course("C.1"), course("C.2")]), row("목록", "major_choose", min_count=1, courses=[course(c) for c in names[:3]]), pid="b", dept="나"), "double")], records),  # C 두 과목을 다 써야 하면 겹쳐 센 A 하나를 내놓아 자리를 비운다
                ([first(), (both(*names), "double")], records),  # 모두 전공필수면 아무것도 내놓지 않는다
                ([(made({"parts": [{"depts": ["다"]}]}, total(15), row("목록", "major_choose", min_count=1, courses=[course("C.1"), course("C.2"), course("C.3")]), pid="a"), "parallel"), listed("C.4", dept="다")],
                 took("A.1:3:가", *(f"C.{i}:3:다" for i in range(1, 5)))))  # 다 학과의 전공은 제 과목 넷을 내놓지 않는다: 셋만 겹쳐 인정한다
    many = took(*(f"A.{i}:3:가" for i in range(1, 6)), *(f"B.{i}:3:나" for i in range(1, 5)))
    mine = lambda need: (made({"parts": [{"depts": ["나"]}]}, total(need), pid="a"), "parallel")
    five = [f"A.{i}" for i in range(1, 6)]
    must = lambda code: (made(None, total(18), row("필수", "major_required", min_count=1, courses=[course(code)]), row("목록", "major_choose", min_count=1, courses=[course(c) for c in five]), pid="b", dept="나"), "double")
    more = count(tmp_path, ([mine(18), listed(*five, need=18)], many), ([mine(18), listed(*five, need=21)], many), ([mine(21), listed(*five, need=15)], many), ([mine(24), listed(*five, need=15)], many), ([mine(18), must("A.1")], many),
                 ([mine(18), listed(*five, need=15)], many))
    assert [[r["credits"] for r in rs] for rs in more] == [[18, 18], [15, 27], [21, 15], [21, 15], [18, 18], [18, 18]]  # 셋을 내놓아 한 자리, 셋을 내놓으면 모자라게 되니 그대로, 넷을 내놓아 두 자리, 더 내놓을 수 없는 데까지, A.1 은 두고 셋, 남아도 셋만
    assert [len(rs[0]["rules"]["인정"]["taken"]) for rs in more] == [1, 0, 2, 2, 1, 1] and all(v == "충족" for rs in more for v in rs[1]["rows"].values())
    unsure = made(None, total(9), row("갈림", "major_required", status="충돌", either=True, min_count=1, courses=[course("C.1")]), row("목록", "major_choose", min_count=1, courses=[course(c) for c in names[:3]]), pid="b", dept="나")
    named = (made({"parts": [{"courses": [course("C.1"), course("C.2")]}]}, total(12), pid="a"), "parallel")
    kept = made(None, total(9), *(row(f"줄 {c}", "major_required", min_count=1, courses=[course(c)]) for c in names[:3]), row("목록", "major_choose", min_count=1, courses=[course(c) for c in names[3:]]), pid="b", dept="나")
    [alone, minor, either, known, ticked] = count(
        tmp_path, ([(made({"parts": [{"depts": ["다"]}]}, total(18), pid="a"), "parallel"), listed(*five, "C.1")], [*many[:5], records[3]]),  # 모자란 전공이 바로 쓸 과목이 있으면 그것 하나만
        ([mine(18), listed(*five[:4]), (made(None, total(3), row("목록", "minor", min_count=1, courses=[course("A.5")]), pid="c", dept="라"), "minor")], many),  # 부전공과 겹친 과목은 자리를 쓰지 않으니 넷 가운데 둘
        ([first(), (unsure, "double")], records[:4]), ([named, (kept, "double")], records), ([named, (kept, "double")], [x if x["code"][0] == "A" else {**x, "dept": ""} for x in records]))
    assert [[r["credits"] for r in rs] for rs in (alone, minor, either, known, ticked)] == [[18, 15], [18, 18, 3], [12, 9], [12, 12], [9, 15]]
    assert alone[0]["rules"]["인정"]["taken"] == ["C.1"] and either[1]["gpa"] == ["A.2", "A.3", "C.1"]  # C.1 이 없으면 `확인 필요`가 되니 A.1 을 내놓는다
    assert [[r["credits"] for r in rs] for rs in got] == [[12, 12], [9, 15], [12, 12], [9, 15], [12, 12]]
    assert got[0][0]["rules"]["인정"]["taken"] == ["C.1"] and got[0][1]["why"] == {} and got[2][0]["rules"]["인정"]["taken"] == ["C.1"]
    assert [rs[0]["rows"]["합"] for rs in got] == ["충족", "3학점 남음", "충족", "3학점 남음", "3학점 남음"]
    assert all(v == "충족" for rs in got for v in rs[1]["rows"].values())


@node
def test_majors_that_never_share_hand_courses_over(tmp_path):
    """겹쳐 인정하지 않는 전공끼리도(자유전공학부 학생이 고른 공과대학 전공들) 처음에 앞의 전공에 둔 과목을 모자라는 전공이 가져간다(update268). 앞의 전공이 모자라게 되면 그대로 둔다"""
    free = (made(None, row("규칙", apart=["공과대학"]), pid="f", dept="바"), "single")
    major = lambda pid, dept, need: (made({"parts": [{"depts": ["다"]}]}, total(need), pid=pid, dept=dept, college="공과대학"), "parallel")
    records = took(*(f"A.{i}:3:가" for i in (1, 2, 3)), *(f"C.{i}:3:다" for i in range(1, 6)))
    got = count(tmp_path, *(([free, major("a", "가", x), major("b", "나", y)], records) for x, y in ((9, 15), (12, 15), (12, 9))))
    assert [[r["credits"] for r in rs[1:]] for rs in got] == [[9, 15], [12, 12], [15, 9]]
    assert [rs[2]["rows"]["합"] for rs in got] == ["충족", "3학점 남음", "충족"] and all(rs[1]["rows"]["합"] == "충족" for rs in got)
    for _, a, b in got:  # 한 과목은 한 전공에만 있고, 다른 전공에는 까닭이 붙는다. 전공 평점도 같다
        x, y = a["rules"]["인정"], b["rules"]["인정"]
        assert sorted(x["taken"] + y["taken"]) == ["C.1", "C.2", "C.3", "C.4", "C.5"] and (a["why"], b["why"]) == (dict.fromkeys(y["taken"], "shared"), dict.fromkeys(x["taken"], "shared"))
        assert a["gpa"] == ["A.1", "A.2", "A.3", *x["taken"]] and b["gpa"] == y["taken"]


@node
def test_a_course_goes_where_foreign_lectures_are_not_lost(tmp_path):
    """줄마다 본다: 전공 학점이 남아도, 넘기면 전공에서 외국어진행강좌 1과목이 모자라게 되는 과목은 그대로 두고 다른 과목을 넘긴다(update268)"""
    a = made({"parts": [{"depts": ["다"]}]}, total(9), row("외국어", "other", min_count=1, foreign={"lang": "any", "min_count": 1, "major_count": 1}), pid="a")
    b = made({"parts": [{"depts": ["다"]}]}, total(3), pid="b", dept="나")
    picks = [{"program": a, "role": "parallel", "entryYear": 2024}, {"program": b, "role": "minor", "entryYear": 2024}]
    records = [{**x, "no": "001"} for x in took("A.1:3:가", "A.2:3:가", "A.3:3:가", "C.1:3:다", "C.2:3:다")]
    lang = {"terms": {"2025-1": {"C.1": "001"}}}
    [view] = _run(tmp_path, [{"kind": "view", "picks": picks, "records": records, "lectureLang": lang}])
    rows = {(b["id"], k): r["value"] for b in view["bundles"] for k, r in b["rows"].items()}
    assert rows["a", "외국어"] == rows["a", "합"] == rows["b", "합"] == "충족", rows


@node
def test_graduate_courses_that_a_rule_names(tmp_path):
    """요건 줄이나 인정 규칙이 번호로 적은 대학원 과목은 학생이 고르기 전에도 학사 과목처럼 센다(update269, 디자인 12/26). 적지 않은 것은 졸업 학점에 넣지 않고, 그 과목을 연 학과의 전공으로도 세지 않는다.
    학생이 고르는 것과 1, 2학년 때 수강한 것은 tests/test_graduate_courses.py"""
    grad = lambda *xs: [{**x, "level": "석박사통합", "term": "2026-1"} for x in took(*xs)]
    instead = lambda code, other: {**course(code), "alt_codes": [other], "or_codes": [other]}  # 그 자리에 인정되는 다른 과목
    p = made({"max": 3, "parts": [{"courses": [instead("G.1", "G.7"), course("G.2")], "depts": ["나"]}]}, total(), row("목록", "major_choose", min_count=1, courses=[instead("G.3", "G.6")]))
    host = made(None, total(), pid="h", dept="나")
    math, chem = grad("326.513:3:통계학과:::전필"), grad("458.502:3:화학생물공학부")
    got = count(tmp_path, ([p], grad("G.1", "G.3", "G.4", "G.5:3:가")), ([p], grad("G.1", "G.2")), ([(host, "parallel"), (p, "double")], grad("G.1", "G.3", "G.4")),
                (["p-638ed6b5", ("p-fe1827e6", "minor")], math), (["p-638ed6b5"], math), (["chem-bio-eng"], chem), ([p], grad("G.6", "G.7")))
    assert [[r["credits"] for r in rs] for rs in got] == [[6], [3], [0, 6], [0, 3], [0], [3], [6]]
    assert got[0][0]["rules"]["인정"]["taken"] == ["G.1"] and not got[0][0]["why"] and got[0][0]["rows"]["목록"] == "충족" and got[0][0]["gpa"] == ["G.1", "G.3"] and got[1][0]["why"] == {"G.2": "limit"}


@node
def test_sums_with_accepted_courses(tmp_path):
    """인정한 과목은 전공선택으로 센다: 전공 학점과 전선 합에는 들고, 전필 합과 '학과가 연 과목만'(own) 합에는 들지 않는다"""
    p = made({"max": 6, "parts": [{"depts": ["나"]}]}, total(39), row("전선", "major_elective", min_credits=30, sum={"of": "major", "cls": ["전선"]}),
             row("전필", "major_elective", min_credits=9, sum={"of": "major", "cls": ["전필"]}), row("학과", "major_elective", min_credits=30, sum={"of": "major", "own": True}))
    [[got]] = count(tmp_path, ([p], took("a::::2025-1:전필", "b", "c", "O.1:3:가::2025-1:전필", "O.2:3:가")))
    assert got["credits"] == 12 and got["rows"] == {"합": "27학점 남음", "전선": "21학점 남음", "전필": "6학점 남음", "학과": "24학점 남음"}
    assert set(got["marked"]) == {"합", "전선"} and got["gpa"] == ["a", "b", "O.1", "O.2"]


@node
def test_courses_taken_elsewhere(tmp_path):
    """다른 곳에서 수강한 과목을 전필이나 전선으로 직접 넣으면(manual) 주전공의 학점이다(update286): 넣은 교과구분대로 전필과 전선의 합에 든다. 학과가 연 과목만 세는 합(own)과 인정 과목의 한도, 함께 이수하는
    전공에는 들지 않고, 복수전공만 고른 학생에게는 일반선택이다. 교양, 일선, 교직으로 넣은 것은 전공이 아니다"""
    hand = lambda *xs: [{**x, "code": f"manual:{x['code']}", "dept": "", "manual": True, "source": "domestic", "grade": None} for x in took(*xs)]
    sums = [row("전선", "major_elective", min_credits=30, sum={"of": "major", "cls": ["전선"]}), row("전필", "major_elective", min_credits=9, sum={"of": "major", "cls": ["전필"]}),
            row("학과", "major_elective", min_credits=30, sum={"of": "major", "own": True})]
    p = made({"max": 3, "parts": [{"any": True}]}, total(39), *sums)
    other = made({"parts": [{"any": True}]}, total(39), *sums, pid="b", dept="나")
    mine = hand("a::::2025-1:전필", "b", "c:2", "d::::2025-1:교양", "e::::2025-1:일선", "f::::2025-1:교직")
    free = (made(None, row("규칙", apart=["공과대학"]), pid="f", dept="바"), "single")
    [[one], [first, second], [linked], [failed], chosen] = count(tmp_path, ([p], mine + took("x", "y")), ([(p, "parallel"), (other, "double")], mine), ([(p, "double")], mine), ([p], [{**mine[0], "grade": "F"}]),
                                                                 ([free, (p, "parallel"), (other, "parallel")], mine))
    assert one["credits"] == 11 and one["rows"] == {"합": "28학점 남음", "전선": "22학점 남음", "전필": "6학점 남음", "학과": "30학점 남음"}
    assert one["rules"]["인정"]["taken"] == ["x"] and one["rules"]["인정"]["over"] == ["y"]  # 한도 3학점은 그대로 남아 있었다
    assert first["credits"] == 8 and second["credits"] == linked["credits"] == failed["credits"] == 0
    assert second["rows"] == {"합": "39학점 남음", "전선": "30학점 남음", "전필": "9학점 남음", "학과": "30학점 남음"} and not second["why"]
    assert [x["credits"] for x in chosen] == [0, 8, 0]  # 자유전공학부 학생은 고른 주전공 가운데 첫째에


@node
def test_failed_courses_in_the_major_average(tmp_path):
    """F 는 학점이 되지 않지만 평점에는 들어간다: 제 학과 과목의 F 는 전공 평점에 세고, 다른 학과 과목은 학점을 받아야 전공이 되므로 F 를 세지 않는다. 한도를 넘은 과목도 세지 않는다(update241)"""
    p = made({"max": 3, "parts": [{"depts": ["나"]}]}, total(), row("필수", "major_required", min_count=1, courses=[course("R.1")]))
    mine = took("O.1:3:가:F", "O.2:3:가", "R.1:3:다:F::일선", "a:3:나:F", "b", "c:3:나:C0:2025-2")
    cse = took("4190.308:3:컴퓨터공학부:F", "4190.407:3:컴퓨터공학부", "400.310:3:공과대학", "M2177.008900:3:공과대학", "400.313:3:공과대학", "400.320:3:공과대학:C0:2025-2")
    [[x], [y]] = count(tmp_path, ([p], mine), (["p-18cd75ef"], cse))  # 둘째는 컴퓨터공학부의 실제 자료
    assert x["gpa"] == ["O.1", "O.2", "R.1", "b"] and x["average"] == 2.0 and x["why"] == {"c": "limit"}  # (0 + 4.0 + 0 + 4.0) / 4
    assert y["gpa"] == [r["code"] for r in cse[:-1]] and y["average"] == 3.2


# ---------------------------------------------------------------- 셈: 실제 과정

def listed_cases():
    """규칙 목록의 과목을 편람이 연 학과 이름마다 하나씩 넣은 사례. 규칙마다"""
    for pid, prog, v, r in accepting():
        listed = {c["code"]: c for p in r["accept"]["parts"] for c in p.get("courses") or []}
        year = v["entry_years"][1] - (1 if (v.get("basis") or "").startswith("전공 진입") else 0)
        for role in r["accept"].get("roles") or r["applies_to"]:
            for i in range(max([len(DEPTS.get(k) or []) for k in listed] or [0])):
                records = [{"code": k, "name": c["name"], "credits": c.get("credits") or 3, "cls": "전선", "dept": DEPTS[k][i], "term": "2025-1", "grade": "A0", "status": "taken"}
                           for k, c in listed.items() if len(DEPTS.get(k) or []) > i]
                yield (prog["program"], r["id"], role), {"kind": "accepted", "picks": [{"program": pid, "entryYear": year, "role": role}], "records": records}


# 규칙 목록에 있어도 제 과목이나 다른 줄의 과목이라 한도 밖인 것: 서양사학과의 노문사적강독(유럽어 사적강독 줄), 언론정보학과의 정보문화기술입문(2025학번까지 전공필수), 화학생물공학부의 대학원 과목(학부 과목으로
# 옮긴 것만 센다), 인도언어문명전공의 이슬람세계 예술의 이해(다른 세 전공의 과목 줄이 먼저 센다)
NOT_CAPPED = {("서양사학과", "wh22-elective"): {"1061.301"}, ("언론정보학과", "comm-elective"): {"2114.304"},
              ("화학생물공학부", "cbe-elective-scope"): {"458.501", "458.502", "458.503", "458.505", "M1587.000900"}, ("인도언어문명전공", "asia-elective-credit"): {"M2752.001200"}}


@node
def test_listed_courses_stay_under_their_cap(tmp_path):
    """인정 규칙의 목록에 있는 과목이 학과 이름이나 다른 줄 때문에 한도 밖에서 전공으로 세어지지 않는다(정보문화학 과목은 언론정보학과의 이름으로 열린다)"""
    keys, cases = zip(*listed_cases())
    out = {}
    for (name, rid, role), case, [got] in zip(keys, cases, _run(tmp_path, list(cases))):
        if rid in got["rules"]:  # 합 줄에 단 규칙(연합전공의 전체 학점)은 화면의 규칙 줄이 아니라 답에 없다
            left = {x["code"] for x in case["records"]} - set(got["rules"][rid]["taken"]) - set(got["rules"][rid]["over"])
            out.setdefault((name, rid), set()).update(left)
    assert {k: x for k, x in out.items() if x} == NOT_CAPPED and len(out) > 15


REAL = [
    # 과정들, 과목들 → 과정마다 인정한 과목과 전공 학점
    # 컴퓨터공학부: 공과대학 공통 과목은 9학점까지. 딥러닝의 기초(M2177.004300)는 이 제한 없이 전공이고, 연합전공 인공지능의 과목은 학부장이 인정한 것만이라 세지 않는다
    ([("컴퓨터공학부", 2024, "single")], "400.310:3:공과대학 M2177.008900:3:공과대학 400.313:3:공과대학 400.320:3:공과대학 M2177.004300:3:공과대학 M3244.000400:3:컴퓨터공학부 4190.308:3:컴퓨터공학부", [(9, 15)]),
    # 전기·정보공학부: 공대와 자연대, 경영대를 합해 9학점, 경영대는 지정한 과목만 3학점. 자료구조(M1522.000900)는 같은 내용의 제 과목(430.217)을 들었으면 전공이 아니다
    ([("전기·정보공학부", 2024, "single")], "251.101:3:경영학과 251.301:3:경영학과 251.424:3:경영학과 4190.307:3:컴퓨터공학부 881.007:3:수리과학부 M1522.000900:4:컴퓨터공학부 430.217:3:전기·정보공학부", [(9, 12)]),
    # 전기·정보공학부: 공과대학 공통 과목은 9학점 밖에서 한도 없이 센다. 머신러닝을 위한 기초 수학 및 프로그래밍 실습(M2177.005800)은 2019학번만 센다(졸업사정 카드). 공통 과목은 규칙 줄이 아니라 전공 학점 줄의 것이라 앞 숫자에는 없다
    ([("전기·정보공학부", 2024, "single")], "M2177.004300:3:공과대학 M2177.008900:3:공과대학 M2177.005800:3:공과대학 4190.307:3:컴퓨터공학부 4190.308:3:컴퓨터공학부 881.007:3:수리과학부 4190.409:3:컴퓨터공학부", [(9, 15)]),
    ([("전기·정보공학부", 2019, "single")], "M2177.004300:3:공과대학 M2177.005800:3:공과대학 4190.307:3:컴퓨터공학부", [(3, 9)]),
    # 언론정보학과 단일전공: 정보문화학 과목과 합해 18학점, 다른 학과 과목은 12학점까지. 목록에 없는 정보문화학 과목도 인정한다
    ([("언론정보학과", 2024, "single")], "2114.414:3:언론정보학과 2114.416:3:언론정보학과 115.402:3:미학과 206.338:3:인류학과 206.340:3:인류학과 207.230:3:심리학과 205.301:3:사회학과 211.301:3:언론정보학과", [(18, 21)]),
    ([("언론정보학과", 2024, "parallel"), ("정보문화학", 2024, "double")], "2114.414:3:언론정보학과 2114.416:3:언론정보학과 2114.417:3:언론정보학과 2114.419:3:언론정보학과 M1313.000200:3:언론정보학과", [(9, 9), (0, 15)]),
    # 경영학과: 연합전공 벤처경영학의 전공필수는 전공이고 전공선택은 아니다
    ([("경영학과", 2024, "single")], "M2836.000100:3:경영학과 M2836.001000:3:경영학과 M1338.000200:3:경영학과 M1338.000700:3:경영학과 M1338.002000:3:경영학과", [(0, 9)]),
    # 심리학과: 뇌-마음-행동은 9학점 안에서, 부전공은 인정하지 않는다
    ([("심리학과", 2024, "single")], "2071.301:3:심리학과 2071.302:1:심리학과 113.365:3:철학과 108.320:3:언어학과 114.310:3:종교학과 207.304:3:심리학과", [(9, 12)]),
    ([("경제학부", 2024, "parallel"), ("심리학과", 2024, "minor")], "2071.301:3:심리학과 113.365:3:철학과 207.304:3:심리학과", [(0, 0), (0, 3)]),
    # 화학부: 단일전공 15학점, 다른 전공을 함께 이수하면 6학점. S/U 로 들은 과목은 빼고, 학부가 다른 학과 학생을 위해 연 과목은 전공이 아니다(선형대수학은 경영학과도 전공선택으로 인정한다)
    ([("화학부", 2024, "single")], "884.301:3:물리·천문학부 884.302:3:물리·천문학부:S 881.007:3:수리과학부 886.031:3:화학부", [(6, 6)]),
    ([("화학부", 2024, "parallel"), ("경영학과", 2024, "double")], "884.301:3:물리·천문학부 884.306:3:물리·천문학부 881.007:3:수리과학부", [(6, 6), (0, 3)]),
    # 국사학과(2022학번까지): 동양사, 서양사, 고고미술사 3과목 9학점과 역사학부 공통 4과목 12학점이 따로다
    ([("국사학과", 2021, "single")], "111.402:3:동양사학과 112.301:3:서양사학과 116.218:3:고고미술사학과 112.405:3:서양사학과 M3533.000100:3:역사학부 M3533.000900:3:역사학부", [(15, 15)]),
    # 인류학과: 모든 학과의 전공 과목 9학점. 학과 개설 과목 줄에는 들지 않는다
    ([("인류학과", 2024, "single")], "251.101:3:경영학과 881.007:3:수리과학부 4190.101:3:컴퓨터공학부 113.226:3:철학과 M3236.000100:3:인류학과 206.211:3:인류학과", [(9, 12)]),
]


@node
def test_real_programs(tmp_path):
    """학과마다의 한도와 겹침을 실제 자료로 센다"""
    ids = {re.sub(r"\(.*", "", n): pid for n, pid in NAMES.items()}
    terms = ("2024-1", "2024-2", "2025-1", "2025-2")
    cases = [{"kind": "accepted", "picks": [{"program": ids[name], "entryYear": year, "role": role} for name, year, role in picks],
              "records": [dict(x, term=terms[min(i // 4, 3)]) for i, x in enumerate(took(*said.split()))]} for picks, said, _ in REAL]
    for (picks, said, want), got in zip(REAL, _run(tmp_path, cases)):
        assert [(sum(x["credits"] for x in b["rules"].values()), b["credits"]) for b in got] == want, (picks, said, got)


# ---------------------------------------------------------------- 졸업 학점으로도 인정하지 않는 과목(update242)

def lost(tmp_path, *cases):
    """(과정들, 과목들) → 졸업 학점과 뺀 과목. 과정은 과정이나 (과정, 역할, 학번)"""
    pick = lambda x: dict(zip(("program", "role", "entryYear"), (*x, 2024)[:3] if isinstance(x, tuple) else (x, "single", 2024)))
    return _run(tmp_path, [{"kind": "uncounted", "records": records, "picks": [pick(x) for x in picks]} for picks, records in cases])


def test_uncounted_courses_are_in_the_data():
    """표에 적은 줄과 학번에만 있고, 번호는 편람에 있으며, 목록에 적은 과목은 줄의 글이 이름을 말한다"""
    have = {(pid, r["id"], *v["entry_years"]): r for pid, prog in PROGS.items() for v in prog["versions"] for r in v["requirements"] if r.get("uncounted")}
    want = set()
    for pid, rows in ra.UNCOUNTED.items():
        for rid, specs in rows.items():
            for s in specs if isinstance(specs, list) else [specs]:
                lo, hi = s.get("years") or ra.ALL
                want |= {(pid, rid, *v["entry_years"]) for v in PROGS[pid]["versions"] for r in v["requirements"] if r["id"] == rid and lo <= v["entry_years"][0] and v["entry_years"][1] <= hi}
    assert set(have) == want and len(want) >= 15
    for where, r in have.items():
        u = r["uncounted"]
        assert set(u) <= {"courses", "prefixes", "depts", "not"} and (u.get("courses") or u.get("prefixes")), where
        assert all(re.sub(r" \d$", "", c["name"]) in r["text"] for c in u.get("courses") or []), (where, r["text"])
        assert {c["code"] for c in u.get("courses") or []} | {a for c in u.get("courses") or [] for a in c.get("alt_codes") or []} | set(u.get("not") or []) <= set(HIST) | MERGED, where
        assert all(opened(x) for x in u.get("prefixes") or []) and set(u.get("depts") or []) <= {d for ds in DEPTS.values() for d in ds}, where


@node
def test_uncounted_courses_leave_the_total(tmp_path):
    """주전공이 인정하지 않는 과목은 졸업 학점, 교양 학점, 전공 학점, 요건 줄에서 모두 빠지고 어느 규칙 때문인지 알린다. 다른 전공이 인정하지 않는 과목은 그 전공에서만 빠진다.
    번호 앞자리는 적은 학과가 연 과목만(학과를 모르는 과목은 번호로만), not 은 세고, F 는 알리지 않는다"""
    rule = lambda roles=ROLES, **u: row("금지", roles=roles, uncounted=u)
    a = made(None, total(), row("필수", "major_required", min_count=2, courses=[course("X.1"), course("O.1")]), rule(courses=[course("X.1")]), pid="a", dept="나")
    b = made(None, total(), rule(["double", "minor"], prefixes=["X."], depts=["나"], **{"not": ["X.2"]}), pid="b", dept="나")
    three = took("X.1", "X.2", "O.1", "X.9:3:나:F", "G.1:3:다::2025-1:교양")
    ge = made(None, total(), rule(prefixes=["G."], depts=["다"]), pid="g", dept="나")
    general = [*took("G.1:3:다::2025-1:교양", "G.2:2:라::2025-1:교양"), {"code": "G.3", "name": "G.3", "credits": 1, "cls": "교양", "dept": "", "term": None, "checked": True}]
    x, both, minor, single, g = lost(tmp_path, ([a], three), ([(a, "parallel"), (b, "double")], three), ([(ge, "single"), (b, "minor")], three), ([b], three), ([ge], general))
    assert (x["total"], x["have"], x["ge"], x["lost"]) == (9, 9, 3, ["X.1 3학점 · 2025년 1학기"])
    assert x["programs"] == [{"credits": 6, "rules": {"금지": ["X.1"]}, "rows": {"합": "33학점 남음", "필수": "1과목 남음"}}]
    assert both["total"] == 9 and [p["credits"] for p in both["programs"]] == [6, 6] and [p["rules"] for p in both["programs"]] == [{"금지": ["X.1"]}] * 2
    assert minor["total"] == 9 and minor["lost"] == ["G.1 3학점 · 2025년 1학기"] and minor["programs"][1]["credits"] == 6 and minor["programs"][1]["rules"] == {"금지": ["X.1"]}  # 부전공이 인정하지 않아도 졸업 학점에는 든다
    assert (single["total"], single["lost"], single["programs"][0]["credits"]) == (12, [], 9)  # 역할이 다르면 규칙이 없다
    assert (g["total"], g["ge"], g["lost"]) == (2, 2, ["G.1 3학점 · 2025년 1학기", "G.3 1학점 · 체크"])


@node
def test_uncounted_courses_of_real_programs(tmp_path):
    """전기·정보공학부(2020학번부터)의 물리학과 머신러닝 기초 수학, 수리과학부(2019~2021학번)의 다른 학과용 과목, 체육교육과의 교양 체육"""
    ece, math, pe = "p-121aa7bb", "p-58922b29", "p-35c6807d"
    physics = took("F33.105:3:물리·천문학부::2025-1:교양", "034.005:3:물리·천문학부::2024-1:교양", "F33.101:3:물리·천문학부::2025-2:교양", "M2177.005800:3:공과대학", "430.201A:3:전기·정보공학부")
    maths = took("881.007:3:수리과학부", "881.006:3:수리과학부:A0:2021-2", "300.203A:3:수리과학부")
    sports = took("051.001:1:체육교육과::2020-1:교양", "051.019:1:체육교육과::2020-1:교양", "E43.104:1:체육교육과::2025-1:교양", "E43.132:2:조소과::2026-2:교양", "E11.136:2:체육교육과::2025-1:교양")
    got = lost(tmp_path, ([(ece, "single", 2024)], physics), ([(ece, "single", 2019)], physics), ([(math, "single", 2020)], maths), ([(math, "single", 2024)], maths),
               ([("p-26c40934", "parallel", 2020), (math, "minor", 2020)], maths), ([("p-26c40934", "parallel", 2024), (math, "minor", 2024)], maths), ([(pe, "single", 2020)], sports), ([(pe, "single", 2024)], sports))
    codes = [[x.split()[0] for x in r["lost"]] for r in got]
    assert codes[:2] == [["F33.105", "034.005", "M2177.005800"], []] and [r["total"] for r in got[:2]] == [6, 15] and got[0]["programs"][0]["rules"] == {"ece-elective-scope": ["M2177.005800"]}
    assert codes[2:4] == [["881.007", "881.006"], []] and [r["total"] for r in got[2:4]] == [3, 9] and got[2]["programs"][0]["rules"] == {"math-not-allowed": ["881.007", "881.006"]}
    assert codes[4:6] == [[], []] and [r["total"] for r in got[4:6]] == [9, 9] and [r["programs"][1]["credits"] for r in got[4:6]] == [3, 9]  # 부전공이 인정하지 않아도 졸업 학점에는 든다
    assert codes[6:] == [["051.019", "E43.104"], ["051.001", "051.019", "E43.104"]] and [r["total"] for r in got[6:]] == [5, 4]


def test_apply_is_strict(monkeypatch):
    """표가 가리키는 줄이나 판이 없거나, 편람에 없는 번호를 적으면 가져오기가 알린다. 옮긴 과목은 줄에서 빠지고, 규칙이 있는 판의 합에는 '세지 않았어요' 쪽지가 없다"""
    monkeypatch.setattr(ra.findings, "MISSED", [])
    monkeypatch.setitem(ra.ACCEPTS, "t", {"인정": [{"years": (2019, 2020), "max": 3, "parts": [ra.moved("A.")]}, {"years": (2021, 2022), "parts": [ra.part("없음", prefixes=("B.",))]}], "없는줄": {"parts": [ra.LISTED]}})
    listed = {"courses": [{**course("A.1"), "status": "확인"}, course("B.1")]}
    prog = made(None, row("인정", **listed), {**total(), "sum": {"of": "major", "note": ra.WHOLE_NOTE}})
    prog["versions"] = [{**prog["versions"][0], "entry_years": years, "requirements": json.loads(json.dumps(prog["versions"][0]["requirements"]))} for years in ([2019, 2020], [2021, 2022], [2023, 2026])]
    assert ra.apply(prog, {}) == 2
    first, second, third = [v["requirements"] for v in prog["versions"]]
    assert first[0]["accept"] == {"max": 3, "parts": [{"courses": [course("A.1")]}]} and first[0]["courses"] == [course("B.1")] and "note" not in first[1]["sum"]
    assert second[0]["accept"] == {"parts": [{"courses": [], "prefixes": ["B."]}]} and "accept" not in third[0] and third[1]["sum"]["note"] == ra.WHOLE_NOTE
    assert [x.split(": ", 1)[1] for x in ra.findings.MISSED] == ["편람에 없는 번호 없음", "2023~2026 판에 맞는 규칙이 없다", "모든 학번 규칙이 맞는 줄이 없다"]


def test_uncount_is_strict(monkeypatch):
    """졸업 학점으로도 인정하지 않는 과목의 표도 맞는 줄이 없거나 편람에 없는 번호면 알린다"""
    monkeypatch.setattr(ra.findings, "MISSED", [])
    monkeypatch.setitem(ra.UNCOUNTED, "t", {"줄": [{"years": (2019, 2020), "codes": "A.1~A.2 없음"}, {"years": (2021, 2022), "prefixes": ("A.",), "out": ("A.1",)}], "없는줄": {"codes": "A.1"}})
    prog = made(None, row("줄"))
    prog["versions"] = [{**prog["versions"][0], "entry_years": years, "requirements": [row("줄")]} for years in ([2019, 2020], [2021, 2026])]
    assert ra.uncount(prog, {"A.1": ("과목", 3.0, "2025-1"), "A.2": ("과목", 3.0, "2025-1")}) == 1
    assert prog["versions"][0]["requirements"][0]["uncounted"] == {"courses": [{"code": "A.1", "name": "과목", "credits": 3, "alt_codes": ["A.2"]}]} and "uncounted" not in prog["versions"][1]["requirements"][0]
    assert [x.split(": ", 1)[1] for x in ra.findings.MISSED] == ["편람에 없는 번호 없음", "2021~2022 에 맞는 줄이 없다", "2019~2026 에 맞는 줄이 없다"]
