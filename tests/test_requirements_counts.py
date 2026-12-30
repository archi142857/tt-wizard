"""졸업 요건 줄의 셈을 바로잡은 것(update190): scripts/requirements_counts.py 와 requirements_shapes.py 가 다듬은 자료, 그 자료로 센 결과(web/js/requirements.js)."""

import copy
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import requirement_joint as rj  # noqa: E402
import requirement_readings as rr  # noqa: E402
import requirement_repeats  # noqa: E402
import requirements_counts as rc  # noqa: E402
import requirements_import as ri  # noqa: E402
import requirements_lists as rl  # noqa: E402
import requirements_shapes as rs  # noqa: E402
import same_courses  # noqa: E402
import sti_rules  # noqa: E402
from test_requirements import _run, load, node, programs  # noqa: E402

PROGS = programs()
MAP = load("course_map.json")
PAIRS = load("same_courses.json")["pairs"]
NAMES = {p["program"]: pid for pid, p in PROGS.items()}
DEPTS, ALWAYS_GE = ri.course_depts(ri.HISTORY), ri.always_ge(ri.HISTORY)
MOST = same_courses.repeats(ROOT / "data" / "requirements")


def courses_in(x):
    """표에 적은 과목들(번호가 있는 것)"""
    if isinstance(x, dict) and "code" in x:
        yield x
    for y in x.values() if isinstance(x, dict) else x if isinstance(x, (list, tuple)) else ():
        yield from courses_in(y)


def every_row():
    for pid, prog in PROGS.items():
        for v in prog["versions"]:
            for r in v["requirements"]:
                yield pid, prog, v, r


def version_of(prog, year):
    return next(v for v in prog["versions"] if v["entry_years"][0] <= year <= v["entry_years"][1])


def row_of(pid, rid, year):
    return next(r for r in version_of(PROGS[pid], year)["requirements"] if r["id"] == rid)


def took(*courses, cls="전필", dept="", term="2025-1", **kw):
    """들은 과목 기록. 과목은 요건 줄의 과목이나 (번호, 학점)"""
    out = []
    for c in courses:
        code, credits = (c["code"], c["credits"]) if isinstance(c, dict) else c
        out.append({"code": code, "name": code, "credits": credits, "cls": cls, "dept": dept, "term": term, "status": "taken", **kw})
    return out


# ---------------------------------------------------------------- 자료

def test_steps_are_already_applied():
    """들여오기가 부른 차례를 레포 파일에 다시 돌려도 고칠 것이 없다(바로잡기는 한 번이면 된다)"""
    table = load("ge_credits.json")
    for pid, prog in PROGS.items():
        again = copy.deepcopy(prog)
        done = {"shape": rs.reshape(again), "alts": rc.fix_alts(again), "accepted": rc.add_accepted(again), "same": rc.merge_same(again, MAP, PAIRS), "codes": rc.fill_codes(again),
                "one": rc.one_list(again, MAP, PAIRS, rl.countable), "whole": rc.split_whole(again), "each": rc.one_role_each(again), "roles": rc.add_role_totals(again), "ge": rc.add_ge_totals(again, table, rl.by_major),
                "fit": rc.fit_roles(again), "shares": rc.add_shares(again), "outside": rc.leave_out(again, DEPTS, ALWAYS_GE)}
        requirement_repeats.apply(again, MOST)
        assert not any(done.values()) and again == prog, (pid, done)


def test_each_course_once_in_a_list():
    """한 목록에 같은 과목이 두 번 없다. 옛 번호와 새 번호로 두 번 적힌 자리가 2,580곳이라 '대학 글쓰기 1' 하나로 두 과목이 찼다. 갈래도 같은 것이 두 번 없고 저마다 번호가 있다.
    지난 편람에서 저절로 찾는 짝(same_courses.build)도 앱은 한 과목으로 계산하니 두 줄로 보이면 안 된다(자유전공학부의 자율연구 2, update247)"""
    found = [{"old": old, "new": new} for old, new in (s["codes"] for s in same_courses.build()["same"])]
    assert len(found) > len(PAIRS)
    for pid, prog in PROGS.items():
        same = rc.SameCourse(MAP, found, prog)
        for v in prog["versions"]:
            for r in v["requirements"]:
                e = r.get("extra") or {}
                for where in [r, *(e.get("groups") or []), *(e.get("paths") or [])]:
                    keys = [same.find(c["code"]) for c in where.get("courses") or [] if c.get("code")]
                    assert len(keys) == len(set(keys)), (pid, v["entry_years"], r["id"], where.get("name"))
                ways = [frozenset(same.find(c) for c in p["codes"]) for p in e.get("paths") or []]
                assert all(ways) and len(ways) == len(set(ways)), (pid, v["entry_years"], r["id"])


# 이름이 같아도 학과가 따로 여는 다른 과목. 학과의 글이 두 번호를 따로 적어 인정한다
SAME_NAME = {("300.319", "500.402"),  # 분자생물학: 생명과학부, 농업생명과학대학
             ("4190.101", "881.436")}  # 이산수학: 컴퓨터공학부, 수리과학부


def test_same_name_twice_means_two_courses():
    """한 목록에 이름이 같은 과목이 두 줄이면 다른 과목이다. 글로벌환경경영학의 '건설환경시스템 지속가능공학'은 한 강의를 두 번호로 열었는데(2025-2) 두 줄이라 따로 계산됐다(update247).
    새로 걸리는 짝은 편람에서 교수와 시간을 보고, 같은 강의면 한 줄로 묶고 다른 과목이면 SAME_NAME 에 적는다"""
    twice = set()
    for _, _, _, r in every_row():
        for box, key in rc._lists(r):
            codes = defaultdict(set)
            for c in box.get(key) or []:
                codes[same_courses.norm(c.get("name"))].add(c.get("code"))
            twice |= {tuple(sorted(cs)) for cs in codes.values() if len(cs) > 1}
    assert twice == SAME_NAME


def test_one_row_lists_a_course_once():
    """앱이 세는 줄은 과목을 줄의 목록이나 분야, 갈래의 목록 한 곳에만 적는다. 요건 시트는 둘 다 그려서 사범대 교양 외국어와 공대 수학의 과목이 두 번씩 나왔다"""
    parts = 0
    for pid, _, v, r in every_row():
        e = r.get("extra") or {}
        inner = [g for k in ("groups", "paths") for g in e.get(k) or []]
        if r["type"] == "rule" or not inner or not rl.countable(r):
            continue
        parts += 1
        assert not r["courses"] or not any(g.get("courses") or g.get("codes") for g in inner), (pid, v["entry_years"], r["id"])
        assert all(p.get("courses") and {c["code"] for c in p["courses"]} == set(p["codes"]) for p in e.get("paths") or []), (pid, v["entry_years"], r["id"])
    assert parts > 1000, parts


def test_other_courses_are_marked():
    """대체 번호 가운데 그 자리에 인정될 뿐 다른 과목인 것은 or_codes 에도 있고(같은 과목으로 잇지 않는다), 잘못 읽혔던 번호와 둘로 나뉜 과목은 바로 적혀 있다"""
    marked, accepted, read = set(), {}, {}
    for rid, _, code, codes in rc.ACCEPTED:
        accepted.setdefault((rid, code), set()).update(codes)
    accepted[("sti-track", sti_rules.FUTURE)] = {sti_rules.OLD_THIRD}  # 트랙에서 '나의 미래 1'의 자리에 드는 옛 '나의 미래 3: 개척'(update246)
    for c in courses_in((rr.READINGS, rj.JOINT)):  # 학과 규정을 읽고 적은 것(update235)
        read.setdefault(c["code"], set()).update(c.get("or_codes") or [])
    for pid, _, _, r in every_row():
        for box, key in rc._lists(r):
            for c in box.get(key) or []:
                alts, others = c.get("alt_codes") or [], c.get("or_codes") or []
                assert set(others) <= set(alts), (pid, r["id"], c["code"])
                assert not any("~" in a or " " in a for a in alts), (pid, r["id"], c["code"])  # '652.275~652.278' 처럼 범위로 적힌 것
                if not rc.TEACH_WRITING.fullmatch(r["id"]):
                    assert set(others) <= set(rc.OTHER_COURSES.get(c["code"], [])) | accepted.get((r["id"], c["code"]), set()) | read.get(c["code"], set()), (pid, r["id"], c["code"])
                assert set(rc.OTHER_COURSES.get(c["code"], [])) & set(alts) <= set(others), (pid, r["id"], c["code"])
                marked |= {(c["code"], a) for a in others}
                if (pid, c["code"]) in rc.WRONG_ALTS:
                    assert [a for a in alts if a not in others] == rc.WRONG_ALTS[(pid, c["code"])]
                assert c["code"] not in rc.SPLIT_COURSES or len(alts) < 2  # 2022학번부터는 나뉜 두 과목으로
    assert {("445.213A", "M1569.003000"), ("445.213A", "M1569.002800")} <= marked  # 재료물리화학1 자리에 세라믹재료개론이나 금속재료개론


def test_accepted_courses_are_in_the_lists():
    """글과 쪽지에만 있던 '대신 들어도 되는 과목'이 목록의 과목에 붙어 있다: 적은 학번까지만. 사범대의 대학 글쓰기 2 자리에는 그 학과의 논술 과목"""
    used = {}
    for pid, _, v, r in every_row():
        for box, key in rc._lists(r):
            for c in box.get(key) or []:
                for a in c.get("or_codes") or []:
                    used.setdefault((r["id"], c["code"], a), []).append(v["entry_years"][1])
    for rid, until, code, codes in rc.ACCEPTED:
        for a in codes:
            assert (rid, code, a) in used, (rid, code, a)
            assert until is None or a in rc.OTHER_COURSES.get(code, []) or max(used[(rid, code, a)]) <= until, (rid, code, a)
    teachers = {}
    for pid, prog, v, r in every_row():
        if rc.TEACH_WRITING.fullmatch(r["id"]) and "대체 가능" in (r.get("note") or ""):
            names = {x["code"]: x["name"] for q in v["requirements"] for box, key in rc._lists(q) for x in box.get(key) or []}
            second = [c for box, key in rc._lists(r) for c in box.get(key) or [] if c["name"].startswith("대학 글쓰기 2")]
            assert len(second[0]["or_codes"]) == 1 and "논술" in names[second[0]["or_codes"][0]], (pid, v["entry_years"], r["id"])
            assert not any(c.get("or_codes") for c in second[1:]), (pid, r["id"])  # 시트에는 첫 과목에만
            teachers[prog["program"]] = second[0]["or_codes"][0]
    assert len(teachers) >= 10 and teachers["국어교육과"] == "705.327"
    assert {("M1250.000100", "M3533.000700"), ("109.416", "M3544.001200")} <= {(p["old"], p["new"]) for p in PAIRS}


def test_required_and_total_rows():
    """필수 과목과 전체 학점이 한 줄에 적힌 복수전공과 부전공은 두 줄이다. 전체 학점 줄은 전공 과목의 학점 합으로 센다"""
    cse = version_of(PROGS[NAMES["컴퓨터공학부"]], 2025)["requirements"]
    at = {r["id"]: r for r in cse}
    need, total = at["cse-double"], at["cse-double-total"]
    assert (need["name"], need["min_count"], need["min_credits"], len(need["courses"])) == ("복수전공 필수", 7, None, 7)
    assert (total["name"], total["min_count"], total["min_credits"], total["courses"], total["sum"]["of"]) == ("복수전공 전체 학점", None, 39, [], "major")

    # 컴퓨터공학부의 복수전공과 부전공은 모든 판에서 공대 공통 과목을 합에서 뺀다(update196, update197). 다른 과정에서 빼는 과목은 test_courses_of_other_departments
    # 공대 공통은 번호가 400 이나 M2177 로 시작하는 과목이라, 줄의 목록에 없어도 컴퓨터공학부가 연 세 과목을 더 뺀다
    off = {(pid, r["id"], tuple(v["entry_years"])): r["sum"]["not"] for pid, prog, v, r in every_row() if (r.get("sum") or {}).get("not") and pid == NAMES["컴퓨터공학부"]}
    years = [tuple(v["entry_years"]) for v in PROGS[NAMES["컴퓨터공학부"]]["versions"]]
    common = {c["code"] for y, _ in years for c in row_of(NAMES["컴퓨터공학부"], "cse-eng-common", y)["courses"]}
    assert sorted(off) == sorted((NAMES["컴퓨터공학부"], rid, y) for rid in ("cse-double-total", "cse-minor-total") for y in years)
    assert all(set(codes) == common | {"400.021", "M2177.003000", "M2177.004300"} and len(codes) == 53 for codes in off.values())
    assert [r["id"] for r in cse].index("cse-double-total") == [r["id"] for r in cse].index("cse-double") + 1 and need["text"] == total["text"]
    left = set()
    for pid, prog, v, r in every_row():  # 목록을 다 들어도 전체 학점에 안 닿는 줄이 없다. 여러 학기 수강하는 과목은 학기 수를 곱한다(update244)
        cs = r["courses"]
        if r["type"] in rc.WHOLE and r["status"] == "확인" and cs and not r.get("extra") and not r.get("sum") and r["min_credits"] is not None \
                and all(c["credits"] is not None for c in cs) and requirement_repeats.total(r) < r["min_credits"]:
            left.add((pid, r["id"]))
    assert not left


def test_courses_of_other_departments():
    """다른 학과 과목은 그 과정이 인정하는 역할의 학점 합에만 든다(leave_out, update230). 앱은 어느 줄에든 적힌 과목을 그 과정의 전공 과목으로 보아서,
    주전공만 인정하는 공학개론과 타 학과 인정 과목이 복수전공과 부전공의 학점에도 들어갔다"""
    cse, told = NAMES["컴퓨터공학부"], {(NAMES["심리학과"], "psy-minor-total"): {"E11.146"},  # 학과가 부전공 21학점과 별도라고 적은 심리학개론
                                   **{(NAMES[p], f"{i}-{role}"): {"M2174.001600"} for p, i in (("의류학과", "cl"), ("식품영양학과", "fn")) for role in ("double", "minor")}}
    refused = {(pid, rid): {code} for pid, ids, code, _ in rc.REFUSED for rid in ids}
    seen = {}
    for pid, prog, v, r in every_row():
        s, k = r.get("sum") or {}, (pid, r["id"])
        if s.get("of") != "major" or pid == cse:
            assert "not" not in s or pid == cse, k
            continue
        no, listed, needed = set(s.get("not") or []), set(), set()
        assert s.get("not") is None or (no and s["not"] == sorted(no)), k
        for q in (q for q in v["requirements"] if q["type"] != "ge" and q.get("credit") != "general"):
            codes = {x for box, key in rc._lists(q) for c in box.get(key) or [] for x in [c["code"], *(c.get("alt_codes") or [])]}
            listed |= codes
            if q["type"] == "major_required" or set(q["applies_to"]) & set(r["applies_to"]):
                needed |= codes
        by, joint = prog.get("dept_prefixes") or {}, tuple(prog.get("joint_prefixes") or [])  # 다른 과정과 나눠 쓰는 이름은 제 번호만 제 학과의 과목이다(update233). 주관하는 연합전공의 과목은 아니다(update238)
        own = {x for x in no if not x.startswith(joint) and any(d in prog["depts"] and (d not in by or x.startswith(tuple(by[d]))) for d in DEPTS.get(x, []))}
        extra = refused.get(k, set()) | told.get(k, set())
        assert own <= extra and no - extra <= listed - ALWAYS_GE, (k, v["entry_years"])  # 학과가 연 과목은 불인정이라고 적힌 것만 빼고, 앱이 셀 과목만 적는다
        assert k in rc.OWN_ONLY or not (no - extra) & needed, (k, v["entry_years"])  # 그 역할의 줄이나 전공필수 줄에 있는 과목은 센다
        if no:
            seen.setdefault(k, set()).update(no)
    assert set(rc.OWN_ONLY) - set(seen) == {(NAMES["인류학과"], "anth-own-dept")}  # 학과가 연 과목만 세는 줄인데, 목록에 다른 학과 과목이 아직 없다
    assert set(refused) | set(told) <= set(seen) and not rc.ANY_LIST & set(seen) and len(seen) > 50
    assert all(codes <= seen[k] for k, codes in {**refused, **told}.items())
    ids = {(pid, r["id"]) for pid, _, _, r in every_row() if (r.get("sum") or {}).get("of") == "major"}
    assert rc.ANY_LIST <= ids

    off = lambda program, rid, year=2025: set(row_of(NAMES.get(program, program), rid, year)["sum"].get("not") or [])
    mech, industrial = "400.013", "400.015"  # 기계공학개론, 산업공학개론
    assert all({mech, "400.310"} <= off("산업공학과", rid) for rid in ("ie-dept-elective", "ie-double-total", "ie-minor-total"))
    assert off("산업공학과", "ie-major-total") == off("산업공학과", "ie-parallel") == {industrial} and industrial not in off("산업공학과", "ie-double-total")
    common = row_of(NAMES["산업공학과"], "ie-eng-common", 2025)
    assert industrial not in {c["code"] for c in common["courses"]} and len(common["courses"]) == 43 and common["text"].endswith("산업공학개론 제외)")
    assert mech in off("원자핵공학과", "nuc-dept-48", 2024) and {"207.230", "M2836.000100"} <= off("경영학과", "biz-minor")  # 사회심리학 및 실험, 창업론 실습 1(연합전공 벤처경영학)
    # 역할을 가리지 않고 인정하는 과목은 그대로 센다: 공학개론(전기·정보공학부), 공대 공통 과목 모두(에너지자원공학과), 사범대학이 여는 과학논리 및 논술
    assert not off("전기·정보공학부", "ece-double-total") | off("에너지자원공학과", "double-total") | off("지구과학교육과", "edu-earth-minor", 2024)


def test_one_row_for_each_role():
    """복수전공과 부전공을 함께 적은 줄은 역할마다 하나다(update233). 부전공 학생에게 이름이 '복수전공'인 줄이 보였다. 그 역할의 '내규에 따름' 줄이 따로 있으면 되풀이하지 않는다"""
    both = {"id": "함께", "type": "double", "applies_to": ["double", "minor"], "status": "미확인", "text": "복수전공(39), 부전공(21)의 필수 과목, 조건"}
    names = lambda prog: [(r["id"], r["type"], r["applies_to"], r["name"]) for r in prog["versions"][0]["requirements"]]
    prog = made({**both, "min_credits": 39})
    prog["versions"][0]["requirements"][0].pop("name")
    assert rc.one_role_each(prog) == 1 and rc.one_role_each(prog) == 0
    assert names(prog) == [("함께", "double", ["double"], "복수전공 필수"), ("함께-minor", "minor", ["minor"], "부전공 필수")]
    assert [r["min_credits"] for r in prog["versions"][0]["requirements"]] == [39, None]
    prog = made(both, {"id": "복수", "type": "double", "applies_to": ["double"], "status": "부분"})
    prog["versions"][0]["requirements"][0].pop("name")
    assert rc.one_role_each(prog) == 1 and names(prog) == [("함께-minor", "minor", ["minor"], "부전공 필수"), ("복수", "double", ["double"], "복수")]
    shared = {(p["program"], r["text"].split(":")[0]) for p in PROGS.values() for v in p["versions"] for r in v["requirements"] if r["type"] == "double" and "minor" in r["applies_to"]}
    assert {text for _, text in shared} <= {"복수전공과 부전공 이수규정", "복수전공과 부전공 이수규정(전공선택 인정 포함)"}, shared
    ids = {name: {r["id"] for v in PROGS[NAMES[name]]["versions"] for r in v["requirements"]} for name in ("원자핵공학과", "서양사학과")}
    assert {"nuc-double", "nuc-minor"} <= ids["원자핵공학과"] and not any(i.startswith("nuc-dm-courses") for i in ids["원자핵공학과"])
    assert "wh22-double-minor" not in ids["서양사학과"]  # 복수전공과 부전공의 필수를 줄마다 역할로 적었다(update238)


def test_courses_of_a_shared_name():
    """옛 이름 하나로 두 학과가 열던 과목(기계항공공학부)은 번호로 가른다(dept_prefixes, update233): 제 번호는 제 학과의 것이고, 남의 번호는 그 역할의 줄에 없으면 학점 합에서 뺀다"""
    book = {code: ["기계항공공학부"] for code in ("M2794.001", "M2795.002")}

    def off(**kw):
        prog = made({"id": "고르기", "type": "major_choose", "applies_to": ["single"], "courses": [c("M2794.001"), c("M2795.002")]},
                    {"id": "복수", "type": "double", "applies_to": ["double"], "min_credits": 39, "sum": {"of": "major"}}, depts=("기계공학부", "기계항공공학부"), **kw)
        rc.leave_out(prog, book, set())
        return prog["versions"][0]["requirements"][1]["sum"].get("not")

    assert off(dept_prefixes={"기계항공공학부": ["400.", "M2794."]}) == ["M2795.002"] and off() is None
    assert "M2795.002100" in row_of(NAMES["기계공학부"], "me-major-total-single", 2024)["sum"]["not"]


def test_life_and_humanities_is_not_a_major_course():
    """인문대학의 삶과 인문학(세미나)은 꼭 듣지만 교과구분이 일반선택이라 전공 학점이 아니다(update230). 전에는 전공 학점에 1학점이 더해졌다"""
    rows = [r for _, _, _, r in every_row() if r["id"] in rc.GENERAL]
    assert len(rows) > 80 and all(r["credit"] == "general" and r["type"] == "other" for r in rows)
    kinds = {c[4] for path in ri.history_files(ri.HISTORY) for c in json.loads(path.read_text(encoding="utf-8"))["courses"] if c[0] in {x["code"] for r in rows for x in r["courses"]}}
    assert kinds == {"일선"}


def test_every_role_has_its_total():
    """전공 학점(단일전공, 병행, 복수전공, 부전공)이 '확인'이거나 '부분'인 판에는 그 학점을 세는 줄이 있고, 교양 줄이 있는 판의 교양 학점도 판에 적힌 것과 같다.
    확인했는지는 역할마다 본다(credits.roles, update230). 2026학번은 과정 절반 가까이가 전공을 몇 학점 들어야 하는지 앱에 안 나왔다(update234)"""
    counted = {(role, status): 0 for role in ("single", "parallel", "double", "minor") for status in ("확인", "부분")}
    for pid, prog in PROGS.items():
        for v in prog["versions"]:
            for role, status in counted:
                need = v["credits"][role]
                if rl.credit_status(v["credits"], role) != status or not need or not prog["depts"] or prog["college"] == rl.MUSIC:
                    continue
                rows = [r for r in v["requirements"] if rl.counts_total(r, role, need) or rl.lists_total(r, role, need) or (role in rc.WHOLE and rc._lists_enough(r, role, need))]
                rows = [r for r in rows if (((r.get("sum") or {}).get("by_role") or {}).get(role) or r["min_credits"]) >= need]  # '학부 전공 54학점'은 62학점의 일부다
                assert rows and (status == "부분" or any(r["status"] == "확인" for r in rows)), (pid, v["entry_years"], role)
                assert all(r["status"] == status for r in rows if r.get("auto") in ("major_total", "role_total")), (pid, v["entry_years"], role)  # 더한 줄은 학점의 상태대로
                counted[role, status] += 1
            for r in v["requirements"]:
                if r.get("auto") == "ge_total":
                    assert r["min_credits"] == v["credits"]["ge"] and r["sum"] == {"of": "ge"} and r["name"] == "교양 학점", (pid, r["id"])
                by = (r.get("sum") or {}).get("by_role")
                if by and r["min_credits"] is None:  # 역할마다 기준이 다른 줄은 기준이 있는 역할에만
                    roles = {x for w in r["applies_to"] for x in (("single", "parallel") if w == "chosen" else (w,))}  # chosen: 자유전공학부 학생이 고른 주전공
                    assert roles <= set(by), (pid, r["id"])
    assert all(counted[role, "확인"] > 380 and counted[role, "부분"] >= 10 for role in ("single", "parallel", "double", "minor")), counted  # 확인될 때마다 '부분'이 준다
    alc = [r["id"] for r in version_of(PROGS[NAMES["응용생명화학전공"]], 2024)["requirements"] if r["type"] == "minor"]
    assert alc == ["alc-minor"]  # '전필 30학점 모두'가 곧 전체 30학점이다


@node
def test_required_courses_fill_the_total(tmp_path):
    """전공필수를 다 들으면 그 학점만큼 찬다(update291). 응용생명화학전공 부전공은 `전필`로 열린 과목만 더해서, 분자생물학이 전공선택으로 열리는 바람에 열두 과목을 다 들어도 3학점이 남았다"""
    alc = NAMES["응용생명화학전공"]
    records = [{**r, "cls": "전선" if r["code"] == "500.402" else "전필"} for r in took(*row_of(alc, "alc-core", 2024)["courses"])]
    got = _run(tmp_path, [{"kind": "rows", "program": alc, "entryYear": 2024, "role": "minor", "ids": ["alc-core", "alc-minor"], "records": xs} for xs in (records, records[:-1])])
    assert len(records) == 12 and sum(r["credits"] for r in records) == 30 and {r["cls"] for r in records} == {"전필", "전선"}
    assert [[r["value"] for r in x.values()] for x in got] == [["충족", "충족"], ["1과목 남음", f"{records[-1]['credits']}학점 남음"]]
    assert not [(pid, r["id"]) for pid, _, _, r in every_row() if (r.get("sum") or {}).get("cls") == ["전필"] and r["sum"]["of"] == "major"]  # 다른 과정에도 없다


def test_totals_take_the_place_of_rows_with_only_the_credits():
    """글이 학점뿐인 줄은 그 자리가 전체 학점 줄이 된다(update234). 전에는 같은 학점이 '복수전공 전체 학점'과 '복수전공 필수'로 두 번 나왔다.
    줄 번호는 그대로라 학생이 켜 둔 '이 요건을 채웠어요'가 남고, 다른 기준이 함께 적힌 줄은 그대로 있다"""
    only = lambda text, role="double", need=52: rc.only_credits({"type": role, "applies_to": [role], "text": text}, role, need)
    assert all(only(t) for t in ("복수전공 52학점", "복수전공 52학점 이상", "복수전공 52학점(해설 표 2)", "복수전공 52학점, '서울대학교 규정에 따른다'(2024 목록)", "복수전공 52(해설 2018 표 2)"))
    assert only("부전공(2019학번): 24학점 이상", "minor", 24) and only("부전공 21학점(서울대학교 규정에 따름)", "minor", 21)
    assert not any(only(t) for t in ("복수전공 52학점(세부 기준은 학과 내규에 따름)", "복수전공 52학점(전공필수 9학점 포함)", "복수전공 48학점", "부전공 52학점", "복수전공 52학점 이상. 필수 과목은 공개된 자료에서 확인되지 않음"))
    assert not rc.only_credits({"type": "double", "applies_to": ["double", "minor"], "text": "복수전공 52학점"}, "double", 52)

    def totals(status, *rows, need=52):
        prog = made(*[{"type": "double", "applies_to": ["double"], "status": "부분", "src": ["s1"], **r} for r in rows])
        prog["versions"][0]["credits"].update(double=need, status=status, src=["s2"])
        for r in prog["versions"][0]["requirements"]:
            r.pop("name")
        n = rc.add_role_totals(prog)
        assert rc.add_role_totals(prog) == 0  # 다시 돌려도 같다
        return n, [(r["id"], r["status"], r.get("name"), r["text"], r["src"], r.get("sum")) for r in prog["versions"][0]["requirements"]]

    plain, more = {"id": "두", "text": "복수전공 52학점(해설 표 2)", "min_credits": 52}, {"id": "두", "text": "복수전공 52학점 이상. 필수 과목은 공개된 자료에서 확인되지 않음", "min_credits": 52}
    total = lambda rid, status, *src: (rid, status, "복수전공 전체 학점", "복수전공 52학점 이상", list(src), {"of": "major"})
    for status in ("확인", "부분"):
        assert totals(status, plain) == (1, [total("두", status, "s1", "s2")]) and totals(status) == (1, [total("double-total", status, "s2")])
        assert totals(status, more) == (1, [("두", "부분", "복수전공 필수", more["text"], ["s1"], None), total("double-total", status, "s2")])
    assert totals("충돌") == (0, []) and totals("충돌", plain) == (0, [("두", "부분", None, plain["text"], ["s1"], None)])
    # 이미 학점 합을 단 줄(requirements_lists.unsure_total)이 있으면 더하지 않고 이름만 적는다
    ruled = {"id": "두", "text": "복수전공 52학점(세부 기준은 학과 내규에 따름)", "min_credits": 52, "sum": {"of": "major"}}
    assert totals("부분", ruled) == (0, [("두", "부분", "복수전공 전체 학점", ruled["text"], ["s1"], {"of": "major"})])
    for name, rid, role in (("수학교육과", "edu-math-double", "double"), ("지구과학교육과", "edu-earth-minor", "minor")):
        rows = [r for r in version_of(PROGS[NAMES[name]], 2024)["requirements"] if r["type"] == role and (r.get("sum") or {}).get("of") == "major"]
        assert [(r["id"], r["status"], r["name"]) for r in rows] == [(rid, "확인", f"{rc.WHOLE[role]} 전체 학점")], name


def test_one_row_for_ge_credits():
    """학교 표로 교양 학점이 정해진 판에는 조사할 때 정하지 못한 줄이 따로 남지 않는다('교양 45학점 이상'과 '확인되지 않음'이 나란히 나왔다)"""
    filled = []
    for pid, prog in PROGS.items():
        for v in prog["versions"]:
            rows = [r for r in v["requirements"] if r["type"] == "ge" and (r["id"] == "ge-total" or rc.GE_TOTAL_ROW.fullmatch(r["id"]))]
            if any(r.get("auto") == "ge_total" for r in rows):
                assert len(rows) == 1, (pid, v["entry_years"], [r["id"] for r in rows])
                filled += [r["id"] for r in rows if r["id"] != "ge-total"]
    assert sorted(filled) == ["arch5-ge-total", "archae-ge-total", "cee-ge-total", "cse-ge-total", "edu-bio-geold-total", "edu-bio-geold-total", "ere-ge-total", "nuc-ge-total"]
    cse, nuc, bio = ({r["id"]: r for r in version_of(PROGS[NAMES[x]], 2019)["requirements"]} for x in ("컴퓨터공학부", "원자핵공학과", "생물교육과"))
    assert (cse["cse-ge-total"]["text"], cse["cse-ge-total"]["min_credits"], cse["cse-ge-total"].get("note")) == ("교양 45학점 이상", 45, None)
    assert nuc["nuc-ge-total"]["text"] == "교양 45학점 이상" and "학과 시트 50" in nuc["nuc-ge-total"]["note"]  # 자료끼리 달랐던 것은 쪽지에
    assert bio["edu-bio-geold-total"]["text"].startswith("교양 39학점 이상(옛 체계")
    for year in (2019, 2022, 2024, 2026):  # 이름이 둘 다 '수학'이던 두 줄
        at = {r["id"]: r for r in version_of(PROGS[NAMES["컴퓨터공학부"]], year)["requirements"]}
        assert (at["cse-ge-math1"]["name"], at["cse-ge-math2"]["name"]) == ("수학 1", "수학 2"), year
        for program, names in (("화학부", {"chem-ge-chem": "화학", "chem-ge-phys": "물리학"}), ("통계학과", {"stat-ge-stat": "통계학", "stat-ge-calc": "미적분학"})):
            at = {r["id"]: r.get("name") for r in version_of(PROGS[NAMES[program]], year)["requirements"]}
            assert names.items() <= at.items(), (program, year)


PIANO_WITH = "다른 단과대학 전공을 복수전공하면 주전공 49학점이에요."


def test_partner_rows():
    """무엇과 함께 이수하는지에 따라 주전공 학점이 다른 공과대학의 다섯 과정과 피아노과. 옛 앱은 floor 와 cond 만 읽으니 둘도 같은 값이다"""
    want = {"컴퓨터공학부": (45, 48), "전기·정보공학부": (45, 48), "기계공학부": (45, 48), "재료공학부": (48, 54), "산업공학과": (49, 59)}
    seen, piano = {}, []
    for _, prog, v, r in every_row():
        by = (r.get("sum") or {}).get("partner")
        if not by:
            continue
        if prog["program"] == "피아노과":  # 다른 단과대학의 전공을 복수전공할 때만 49학점이다(update244)
            piano.append((v["entry_years"], r["sum"]["by_role"]["parallel"], r["sum"]["floor"], by, r["sum"]["cond"]))
            continue
        low, high = want[prog["program"]]
        assert v["entry_years"][0] >= 2020 and r["status"] == "확인" and r["applies_to"] == ["parallel"]
        assert (by["double"], by["joint"], by["linked"], by["minor"]) == (low, low, high, high) and by.get("designed") in (None, low, high)
        assert (r["sum"]["floor"], r["min_credits"]) == (low, high)
        assert re.fullmatch(rf"복수전공이나 연합전공(, 학생설계전공)?과 함께 이수하면 주전공 {low}학점이에요\.", r["sum"]["cond"])
        assert ("학생설계전공" in r["sum"]["cond"]) == (by.get("designed") != high)
        seen.setdefault(prog["program"], []).append((v["entry_years"][0], by.get("designed")))
    assert set(seen) == set(want)
    assert piano == [(years, n, 49, {"double": n, "outside": 49, "minor": n, "linked": n}, PIANO_WITH) for years, n in (([2025, 2026], 57), ([2023, 2024], 60))]
    assert sorted(seen["전기·정보공학부"]) == [(2020, 48), (2021, None), (2024, 45), (2025, 45)]  # 2021~2023학번은 자료끼리 다르다


def test_computer_science_rows():
    """컴퓨터공학부(update197, 자료 조사 12/15 가 학부 문서를 다시 읽음). 부전공 필수는 2024학번부터 네 과목 중 셋, 2023학번까지 알고리즘을 뺀 세 과목이다.
    뒤 학번의 기준을 골라도 되니 셈은 모두 네 과목 중 셋이고 글에 두 기준을 적는다. 공대 공통 필수는 2019학번 여섯 과목 중 하나, 2020학번부터 딥러닝의 기초를 뺀 50과목에서 3학점"""
    pid = NAMES["컴퓨터공학부"]
    six, four = {"400.013", "400.015", "400.020", "400.022", "400.023", "400.024"}, {"M2177.006300", "M2177.002400", "M2177.000100", "M2177.005700"}
    for v in PROGS[pid]["versions"]:
        at, new = {r["id"]: r for r in v["requirements"]}, v["entry_years"][0] >= 2020
        minor, total, common = at["cse-minor"], at["cse-minor-total"], at["cse-eng-common"]
        assert (minor["status"], minor["min_count"], minor["min_credits"], minor["name"]) == ("확인", 3, None, "부전공 필수")
        assert [c["name"] for c in minor["courses"]] == ["자료구조", "컴퓨터구조", "시스템프로그래밍", "알고리즘"]
        assert (total["min_credits"], total["name"], total["text"]) == (21, "부전공 전체 학점", minor["text"]) and "minor-total" not in at and "note" not in total["sum"]
        late = v["entry_years"][0] >= 2024
        assert ("부전공(2024~2026학번)" in minor["text"]) == late and ("2024학번 이후 기준을 선택하면" in minor["text"]) == (not late)
        assert all("공과대학 공통 과목 제외" in at[x]["text"] for x in ("cse-minor", "cse-double"))
        codes = {c["code"] for c in common["courses"]}
        assert common["status"] == "확인" and "M2177.004300" not in codes
        assert (len(codes) == 50 and six | four <= codes and common["min_credits"] == 3) if new else (codes == six and common["min_count"] == 1)
        scope = {r["id"]: r for r in v["requirements"] if r["id"].startswith("cse-elective-scope")}
        assert set(scope) == ({"cse-elective-scope", "cse-elective-scope-2"} if new else {"cse-elective-scope-2"})
        assert all(r["type"] == "rule" and r["status"] == "확인" and r["src"] for r in scope.values()) and scope["cse-elective-scope-2"]["applies_to"] == ["double", "minor"]
        assert not new or {c["code"] for c in scope["cse-elective-scope"]["courses"]} == {"M2177.004300", "400.021"}  # 전공 학점이 되는 과목이라 규칙 줄에 적어 둔다
    # 같은 공대 공통 목록을 쓰는 다른 학과는 그대로다
    others = {pid: {c["code"] for c in r["courses"]} for pid, _, v, r in every_row() if r.get("auto") == "rule_eng_common" and pid != NAMES["컴퓨터공학부"] and v["entry_years"][1] >= 2025}
    assert others and all("M2177.004300" in codes and not codes & four and len(codes) <= 47 for codes in others.values())


def test_shares_name_rows_that_overlap():
    """함께 세는 줄(shares)은 같은 판에 있고 겹치는 과목이 있다. 사범대 기본이수와 교과교육은 전공으로 들은 과목을 다시 본다"""
    kinds = set()
    for pid, _, v, r in every_row():
        at = {x["id"]: x for x in v["requirements"]}
        for other in r.get("shares") or []:
            assert other in at and other != r["id"], (pid, r["id"], other)
            codes = [{x for box, key in rc._lists(q) for c in box.get(key) or [] for x in [c["code"], *(c.get("alt_codes") or [])]} for q in (r, at[other])]
            assert codes[0] & codes[1], (pid, r["id"], other)
            kinds.add((r["id"].split("-")[0], other.split("-")[-1]))
    assert {("nuc", "core"), ("edu", "core"), ("sti", "future1")} <= kinds


def test_teaching_rows():
    """교직 과목은 전공 학점이 아니다(credit: general). 전에는 사범대생의 교직 과목이 전공 학점에 더해져 전공 학점이 일찍 찼다"""
    ids = [(pid, r["id"], r.get("credit")) for pid, _, _, r in every_row() if r["id"].endswith(rs.TEACHING)]
    assert len(ids) > 100 and all(c == "general" for *_, c in ids)
    assert [(pid, r["id"]) for pid, _, _, r in every_row() if "group" in (r.get("extra") or {})] == []  # 조사 때 붙인 묶음 이름. 남아 있으면 앱이 문장형 조건으로 보고 계산하지 않는다(update249)
    old = {a for a in rs.OLD_TEACHING}
    for pid, _, _, r in every_row():
        if r["id"].endswith(rs.TEACHING) and r.get("auto") == "shape":
            assert not old & {c["code"] for c in r["courses"]}, (pid, r["id"])  # 옛 번호는 alt_codes 로


def test_shapes_all_match_rows():
    """줄마다 적은 꼴(SHAPES)이 다 쓰이고, 그렇게 바꾼 줄에는 표시(auto: shape)가 있다. 필수 과목 줄이 빠지고 전체 학점 줄만 남아도 된다(drop_covered). 학교
    이수규정으로 정해진 줄(SETTLED)은 '확인'이다"""
    used = {}
    for pid, _, _, r in every_row():
        used.setdefault(r["id"], set()).add((pid, r.get("auto")))
    for key in rs.SHAPES:
        pid, rid = key if isinstance(key, tuple) else (None, key)
        assert any(auto == "shape" and pid in (None, p) for i in (rid, f"{rid}-total") for p, auto in used.get(i, ())), key
    for rid in rs.SETTLED:
        assert all(r["status"] == "확인" and r["sum"]["partner"] for _, _, v, r in every_row() if r["id"] == rid and v["entry_years"][0] >= 2020)


def test_shape_stops_when_the_source_changes():
    """조사 자료가 바뀌어 적어 둔 과목이 목록에서 빠지거나 교양 학점이 달라지면 조용히 틀리지 않고 멈춘다"""
    r = {"id": "x-ge", "type": "ge", "courses": [{"code": "1", "name": "통계학", "credits": 3}]}
    with pytest.raises(ValueError, match="통계학실험"):
        rs._pick(r, "통계학", "통계학실험")
    with pytest.raises(ValueError, match="교양 38학점"):
        rs._free(7, 40)(r, {"ge_total": 38})


# ---------------------------------------------------------------- 셈: 지어낸 과정

def made(*rows, depts=("가학과",), **prog):
    """지어낸 과정 하나(판 하나). 줄에는 바꿀 것만 적는다"""
    base = {"type": "major_required", "status": "확인", "min_count": None, "min_credits": None, "courses": [], "src": []}
    reqs = [{**base, "text": r["id"], "name": r["id"], **r} for r in rows]
    return {"id": "made", "program": "가짜 전공", "kind": "major", "unit": "가학부", "depts": list(depts), "code_prefixes": [], "sources": {}, "version_key": "entry",
            "versions": [{"entry_years": [2019, 2026], "status": "확인", "credits": {"grad": 130, "ge": None, "single": None, "parallel": None, "double": None, "minor": None, "status": "확인", "src": []},
                          "requirements": reqs}], **prog}


def c(code, credits=3, **kw):
    return {"code": code, "name": code, "credits": credits, **kw}


def made_rows(view, pid="made"):
    return next(b for b in view["bundles"] if b["id"] == pid)["rows"]


@node
def test_one_course_counts_once_in_a_row(tmp_path):
    """옛 번호와 새 번호가 목록에 따로 있어도(앞으로 들어올 자료) 들은 과목 하나는 한 번만 센다. 레포 자료로는 대학 글쓰기 1 만 들으면 글쓰기가 한 과목 남는다"""
    twice = made({"id": "글쓰기", "type": "ge", "min_count": 2, "courses": [c("L0440.000600", 2), c("F11.101", 2), c("W2", 2)]})
    cse, sti = NAMES["컴퓨터공학부"], NAMES["지속가능기술전공"]
    got = _run(tmp_path, [
        {"kind": "evaluate", "program": twice, "entryYear": 2022, "role": "single", "records": took(("F11.101", 2), cls="교양")},
        {"kind": "evaluate", "program": twice, "entryYear": 2022, "role": "single", "records": took(("F11.101", 2), ("W2", 2), cls="교양")},
        {"kind": "rows", "program": cse, "entryYear": 2022, "ids": ["cse-ge-writing", "cse-ge-engmath"], "records": took(("F11.101", 2), ("F31.201", 3), cls="교양")},
        {"kind": "rows", "program": sti, "entryYear": 2024, "ids": ["sti-ge-writing"], "records": took(("F11.101", 2), cls="교양")},
    ])
    assert got[0]["글쓰기"] == {"state": "remaining", "reason": None, "have": 1, "missing": ["W2"]}
    assert got[1]["글쓰기"]["state"] == "met"
    writing, math = got[2]["cse-ge-writing"], got[2]["cse-ge-engmath"]
    assert writing["state"] == math["state"] == "remaining" and writing["value"] == math["value"] == "1과목 남음"
    assert [g[3] for g in got[3]["sti-ge-writing"]["groups"]] == ["충족", "1과목 남음"]


@node
def test_other_course_is_not_the_same_course(tmp_path):
    """or_codes: 재료물리화학1 자리에 세라믹재료개론이 인정되지만 둘은 다른 과목이라, 둘 다 들으면 학점이 다 남고 '대체 과목을 둘 다 들음'이 아니다"""
    row = {"id": "필수", "min_count": 1, "courses": [c("A", alt_codes=["B", "A0"], or_codes=["B"])]}
    prog = made(row, {"id": "전공 학점", "type": "other", "min_credits": 9, "sum": {"of": "major"}})
    view = lambda *codes: {"kind": "view", "picks": [{"program": prog, "role": "single", "entryYear": 2025, "version": 0}], "records": [
        r for i, x in enumerate(codes) for r in took((x, 3), dept="가학과", term=f"202{4 + i}-1")]}
    both, again = _run(tmp_path, [view("A", "B"), view("A", "A0")])
    rows = made_rows(both)
    assert both["total"] == 6 and rows["필수"]["value"] == "충족" and rows["전공 학점"]["value"] == "3학점 남음"
    assert again["total"] == 3  # 번호만 바뀐 같은 과목은 재수강


@node
def test_other_departments_are_added_only_where_they_count(tmp_path):
    """산업공학과: 기계공학개론은 주전공 59학점에만 들고 '학과 개설 21학점', 복수전공, 부전공에는 안 든다. 산업공학개론은 거꾸로 주전공에만 안 든다.
    국어국문학과의 삶과 인문학은 줄은 채우지만 전공 학점이 아니다"""
    ie, kor = NAMES["산업공학과"], NAMES["국어국문학과"]
    intro = took(("400.013", 3), cls="전선", dept="기계공학부") + took(("400.015", 3), cls="전선", dept="산업공학과")
    see = lambda pid, role, records, *ids, year=2025: {"kind": "rows", "program": pid, "entryYear": year, "role": role, "ids": list(ids), "records": records}
    main, double, minor, hum = _run(tmp_path, [
        see(ie, "single", intro, "ie-major-total", "ie-dept-elective", "ie-eng-common"), see(ie, "double", intro, "ie-double-total"), see(ie, "minor", intro, "ie-minor-total"),
        see(kor, "single", took(("100.165", 1), cls="일선", dept="인문대학"), "major-total", "hum-life", year=2024)])
    counted = lambda row: [x[0] for x in row["courses"]]
    assert (counted(main["ie-major-total"]), counted(main["ie-dept-elective"]), main["ie-eng-common"]["value"]) == (["400.013"], [], "충족")
    assert counted(double["ie-double-total"]) == counted(minor["ie-minor-total"]) == ["400.015"]
    assert hum["hum-life"]["value"] == "충족" and counted(hum["major-total"]) == []


@node
def test_list_taken_but_short(tmp_path):
    """목록을 다 들었는데 기준에 모자랄 때: 학점이 줄어든 전공필수는 과목 수로 채운 것이고, 목록 밖 과목까지 세는 줄은 '확인 필요'에 체크할 자리를 둔다(전에는 늘 '남음'이라 채울 길이 없었다)"""
    core = made({"id": "전필", "min_credits": 7, "courses": [c("A", 4), c("B", 3)]}, {"id": "실기", "type": "major_elective", "min_credits": 8, "courses": [c("P", 2)]})
    records = took(("A", 3), ("B", 3), ("P", 2), dept="가학과")  # A 가 3학점일 때 들었다
    pick = {"program": core, "role": "single", "entryYear": 2025, "version": 0}
    got, ticked = _run(tmp_path, [{"kind": "view", "picks": [pick], "records": records}, {"kind": "view", "picks": [pick], "records": records, "rowChecks": {"made|실기": True}}])
    rows = made_rows(got)
    assert rows["전필"]["value"] == "충족"
    assert rows["실기"]["value"] == "확인 필요" and rows["실기"]["cond"] is True and rows["실기"]["because"].startswith("목록에 있는 과목을 모두 수강했지만 기준에 모자라요.")
    assert made_rows(ticked)["실기"]["value"] == "충족" and made_rows(ticked)["실기"]["byChecks"] is True


@node
def test_rows_that_both_need_the_whole_list(tmp_path):
    """두 줄이 다 '목록 모두'면 겹친 과목을 두 줄에 센다(달리 채울 길이 없다). 한쪽이 '몇 중 몇'이면 그대로 확인 필요"""
    both = made({"id": "전필", "min_count": 2, "courses": [c("A"), c("B")]}, {"id": "교과교육", "min_count": 2, "courses": [c("B"), c("C")]})
    some = made({"id": "전필", "min_count": 2, "courses": [c("A"), c("B")]}, {"id": "선택", "min_count": 1, "courses": [c("B"), c("C")]})
    shared = made({"id": "전필", "min_count": 2, "courses": [c("A"), c("B")]}, {"id": "선택", "min_count": 1, "courses": [c("B"), c("C")], "shares": ["전필"]})
    geo = NAMES["지리교육과"]
    one = took(("B", 3))
    got = _run(tmp_path, [{"kind": "evaluate", "program": p, "entryYear": 2025, "role": "single", "records": one} for p in (both, some, shared)] + [
        {"kind": "evaluate", "program": geo, "entryYear": 2025, "role": "single", "records": took(row_of(geo, "edu-geo-core", 2025)["courses"][0])}])
    assert [got[0][k]["state"] for k in ("전필", "교과교육")] == ["remaining", "remaining"] and [got[0][k]["have"] for k in ("전필", "교과교육")] == [1, 1]
    assert [got[1][k]["reason"] for k in ("전필", "선택")] == ["여러 요건에 걸린 과목"] * 2
    assert [got[2][k]["state"] for k in ("전필", "선택")] == ["remaining", "met"]
    assert [got[3][k]["have"] for k in ("edu-geo-core", "edu-geo-subjedu")] == [1, 1]  # 지리교육론


@node
def test_unsure_totals_show_the_credits_so_far(tmp_path):
    """이 학번의 자료로 확인되지 않은 전공 학점 줄(update234): 들은 학점은 세어 보이지만, 기준만큼 들어도 맞는 기준인지 몰라 늘 '확인 필요'다. 학생이 '이 요건을 채웠어요'를 켜면 충족이다.
    '확인'인 줄은 전처럼 남은 학점이나 충족이다"""
    row = {"id": "학점", "type": "other", "name": "전공 학점", "sum": {"of": "major", "by_role": {"single": 9, "parallel": 6}}}
    loose, sure = made({**row, "status": "부분"}), made(row)
    odd = made({"id": "학점", "type": "double", "status": "충돌", "min_credits": 9, "applies_to": ["double"], "sum": {"of": "major"}}, {"id": "교양", "type": "ge", "status": "부분", "min_credits": 9, "sum": {"of": "ge"}})
    two, four = took(("A", 3), ("B", 3), dept="가학과"), took(("A", 3), ("B", 3), ("C", 3), ("D", 3), dept="가학과")
    see = lambda prog, records, role="single", **kw: {"kind": "view", "picks": [{"program": prog, "role": role, "entryYear": 2026}], "records": records, **kw}
    views = _run(tmp_path, [see(loose, two), see(loose, four), see(loose, two, rowChecks={"made|학점": True}), see(loose, two, role="parallel"), see(sure, two), see(sure, four), see(odd, two, role="double")])
    rows = [made_rows(v)["학점"] for v in views]
    seen = [(r["value"], [r["progress"][k] for k in ("have", "need", "unit")] if r["progress"] else None, r["cond"], r["byChecks"]) for r in rows]
    assert seen[:4] == [("확인 필요", [6, 9, "학점"], True, False), ("확인 필요", [12, 9, "학점"], True, False), ("충족", None, True, True), ("확인 필요", [6, 6, "학점"], True, False)]
    assert [s[0] for s in seen[4:6]] == ["3학점 남음", "충족"] and not seen[4][2] and not seen[5][2]
    assert seen[6][:3] == ("확인 필요", [6, 9, "학점"], True) and rows[6]["because"] == "공개된 자료끼리 내용이 달라요."
    assert rows[0]["because"].startswith("2026학번 ") and [c[0] for c in rows[0]["courses"]] == ["A", "B"]  # 무엇을 세었는지도 보인다
    ge = {**{r: x for b in views[6]["bundles"] for r, x in b["rows"].items()}}["교양"]
    assert ge["value"] == "확인 필요" and ge["progress"] is None and ge["cond"]  # 전공 학점이 아닌 합은 전처럼 세지 않고, 채웠다는 표시만 받는다(update249)


@node
def test_every_undecided_row_can_be_ticked(tmp_path):
    """확인 필요인 줄에는 모두 '이 요건을 채웠어요'가 있고, 켜면 충족이 된다(update249). 전에는 과목 목록이 있는 줄(의학과의 본과 전공필수, 삶과 인문학)에 체크가 없어 다 들은 학생도 끝내 채우지 못했다.
    졸업 평점만 빠진다: 제 시트에서 묻는다"""
    ids = sorted(programs())
    seen = dict(zip(ids, _run(tmp_path, [{"kind": "ticks", "program": pid} for pid in ids]), strict=True))
    assert {row for x in seen.values() for row in x["open"] if not row.endswith("-gpa")} == set()  # 켜도 확인 필요로 남는 줄
    assert {pid: x["odd"] for pid, x in seen.items() if x["odd"]} == {} and sum(x["ticked"] for x in seen.values()) > 1000


ASK, DONE = "채웠는지 학과에 확인하고 목록 아래에서 체크해 주세요.", "이 요건을 채웠다면 목록 아래에서 체크해 주세요."


@node
def test_the_reason_points_at_the_tick(tmp_path):
    """목록에 더 체크할 과목이 없으면 까닭이 목록 아래의 체크를 알린다(디자인 250판): 긴 목록에서는 그 줄이 첫 화면에 안 보인다. 켜도 까닭은 그대로다"""
    courses = [c("A"), c("B"), c("C")]
    prog = made({"id": "고르기", "min_count": 2, "status": "부분", "courses": courses}, {"id": "학점", "min_credits": 6, "status": "충돌", "courses": courses}, {"id": "수 없음", "status": "미확인", "courses": courses[:2]},
                {"id": "목록 없음", "type": "other"}, {"id": "합", "type": "other", "status": "부분", "min_credits": 6, "sum": {"of": "major"}}, {"id": "기준 없음", "courses": courses[:2]})
    overlap = made({"id": "전필", "min_count": 2, "courses": courses[:2]}, {"id": "선택", "min_count": 1, "courses": courses[1:]})
    look = lambda p, *codes, **kw: {"kind": "view", "picks": [{"program": p, "role": "single", "entryYear": 2025, "version": 0}], "records": took(*[(x, 3) for x in codes], dept="가학과"), **kw}
    one, two, ticked, part, full = _run(tmp_path, [look(prog, "A"), look(prog, "A", "B"), look(prog, "A", "B", rowChecks={f"made|{r['id']}": True for r in prog["versions"][0]["requirements"]}),
                                                   look(overlap, "B"), look(overlap, "A", "B")])
    because = lambda view: {k: r["because"] for k, r in made_rows(view).items()}
    assert not [k for k, t in because(one).items() if "체크해" in t]
    assert {k: t.split(". ", 1)[1] for k, t in because(two).items() if ". " in t} == {**dict.fromkeys(("고르기", "학점", "수 없음", "합"), ASK), "기준 없음": DONE}  # 자료 때문에 모르는 줄만 학과에 확인하라고 한다
    assert because(two)["고르기"] == f"2025학번 세부 규정이 공개 자료에 다 나오지 않았어요. {ASK}" and because(ticked) == because(two)
    assert {r["value"] for r in made_rows(ticked).values()} == {"충족"}
    # 과목이 겹친 줄의 까닭은 이미 '학과에 확인해 주세요'로 끝난다. 한 줄만 다 채웠으면 그 줄에만 붙는다
    assert because(full)["전필"].endswith(f"학과에 확인해 주세요. {DONE}") and because(full) == dict.fromkeys(("전필", "선택"), because(full)["전필"])
    assert [t.endswith(DONE) for t in because(part).values()] == [False, True]


@node
def test_a_course_or_another_way(tmp_path):
    """과목 대신 다른 길로도 채우는 줄(update249): 과목이 모자라면 남음이 아니라 확인 필요고, 다 들으면 충족이다. 전에는 과목을 다 들어도 확인 필요였다.
    생명과학부는 2025학번부터 연구실습 1회가 꼭 필요해 남음으로 시작한다"""
    bio, child = "life-sciences", NAMES["아동가족학전공"]
    look = lambda pid, year, codes, **kw: {"kind": "view", "picks": [{"program": pid, "role": "single", "entryYear": year}], "records": took(*[(x, 2) for x in codes]), **kw}
    labs = [[x["code"] for x in row_of(bio, "bio-research", 2022)["courses"]][:n] for n in (0, 1, 2)]
    views = _run(tmp_path, [look(bio, year, codes) for year in (2022, 2025) for codes in labs] + [look(child, 2023, codes) for codes in ([], ["M2808.003100"])]
                 + [look(bio, 2022, labs[1], rowChecks={"life-sciences|bio-research": True})])
    rows = [made_rows(v, pid)[rid] for v, (pid, rid) in zip(views, [(bio, "bio-research")] * 6 + [(child, "cf-thesis")] * 2 + [(bio, "bio-research")], strict=True)]
    assert [r["value"] for r in rows] == ["확인 필요", "확인 필요", "충족", "1과목 남음", "확인 필요", "충족", "확인 필요", "충족", "충족"]
    assert [r["progress"]["have"] for r in rows[:2]] == [0, 1] and rows[0]["progress"]["need"] == 2 and "인턴십" in rows[0]["because"] and rows[8]["byChecks"]
    assert rows[8]["because"] == rows[1]["because"] == rows[0]["because"]  # 조건부 요건에는 체크를 알리는 말을 붙이지 않는다
    assert rows[6]["because"] == "실적심사를 선택하면 이 과목을 수강하지 않아도 돼요." and rows[7]["because"] is None


@node
def test_subject_teaching_rows_are_counted(tmp_path):
    """독어교육과와 지구과학교육과의 교과교육(update249): 옛 묶음 이름 때문에 과목을 다 들어도 확인 필요였다"""
    for name, rid, n in (("독어교육과", "edu-ger-subjedu", 4), ("지구과학교육과", "edu-earth-subjedu", 3)):
        codes = [x["code"] for x in row_of(NAMES[name], rid, 2022)["courses"]]
        none, one, all_ = [x[rid] for x in _run(tmp_path, [ask(NAMES[name], rid, *cs, year=2022, cls="전필") for cs in ([], codes[:1], codes)])]
        assert [none["value"], one["value"], all_["value"]] == [f"{n}과목 남음", f"{n - 1}과목 남음", "충족"] and len(codes) == n


@node
def test_only_open_groups_are_suggested(tmp_path):
    """분야마다 학점이 정해진 줄에서 다 채운 분야의 과목은 더 권하지 않는다: 기계공학부 과학 12학점 = 물리학 8 + 그 밖의 과학 4"""
    me = NAMES["기계공학부"]
    physics, other = row_of(me, "me-ge-science", 2025)["extra"]["groups"]
    ask = lambda *cs: {"kind": "rows", "program": me, "entryYear": 2025, "ids": ["me-ge-science"], "records": took(*cs, cls="교양")}
    eight = [x for x in physics["courses"] if x["name"] in ("물리학 1", "물리학실험 1", "물리학 2", "물리학실험 2")]
    none, half, all_physics = [x["me-ge-science"] for x in _run(tmp_path, [ask(), ask(*eight), ask(*physics["courses"])])]
    assert none["value"] == "12학점 남음" and {x["code"] for x in physics["courses"]} <= set(none["missing"])
    assert half["value"] == "4학점 남음" and set(half["missing"]) == {x["code"] for x in other["courses"]}
    assert all_physics["state"] == "remaining" and all_physics["value"] == "4학점 남음"  # 전에는 물리학만 들어도 12학점이 찼다


@node
def test_paths_to_choose_from(tmp_path):
    """갈래 줄은 고를 수 있는 갈래의 과목을 다 보인다(전에는 가장 짧은 갈래 하나만). 대신 들을 수 있는 갈래(alt)는 듣기 시작한 뒤에만 남은 과목으로 보인다"""
    med, life = NAMES["의예과(예과 2년)"], "life-sciences"
    math = [x for x in row_of(life, "bio-ge-math", 2025)["extra"]["paths"]]
    ask = lambda pid, rid, *cs: {"kind": "rows", "program": pid, "entryYear": 2025, "ids": [rid], "records": took(*cs, cls="교양")}
    free, started, bio, alt, alt_done = [next(iter(x.values())) for x in _run(tmp_path, [
        ask(med, "premed-ge-math"), ask(med, "premed-ge-math", ("F31.106", 2)), ask(life, "bio-ge-math"),
        ask(life, "bio-ge-math", ("F31.111", 3)), ask(life, "bio-ge-math", ("F31.111", 3), ("F31.112", 3))])]
    assert set(free["missing"]) == {"F31.111", "F31.112", "F31.106", "F31.106L", "F31.107", "F31.107L"} and free["value"] == "1과목 남음"
    assert started["missing"] == ["F31.106L"]  # 고급수학 1 을 들었으면 고급수학연습 1 로 끝난다
    assert [p.get("alt", False) for p in math] == [False, False, False, True]
    assert not {"F31.111", "F31.112"} & set(bio["missing"]) and bio["value"] == "4과목 남음"
    assert alt["missing"] == ["F31.112"] and alt["value"] == "1과목 남음" and alt_done["value"] == "충족"


def ask(pid, rid, *codes, year=2025, role="single", cls="교양"):
    """그 번호만 들었을 때의 줄 하나. 학점은 세지 않는 줄이라 모두 3으로 둔다"""
    return {"kind": "rows", "program": pid, "entryYear": year, "role": role, "ids": [rid], "records": took(*[(x, 3) for x in codes], cls=cls)}


@node
def test_paths_that_share_a_course(tmp_path):
    """갈래끼리 같은 과목을 품은 줄(화학과 고급화학이 화학실험을 함께 쓴다): 들은 과목이 든 갈래부터 보이고, 한 과목으로 두 갈래를 채우지 않는다"""
    chem, phys = NAMES["화학부"], NAMES["물리학전공"]
    science = lambda *codes: ask("animal-biotech", "ge-cals-natural-science", *codes)  # 다섯 과목 가운데 둘, 저마다 실험과 함께
    got = [next(iter(x.values())) for x in _run(tmp_path, [
        science(), science("F34.103", "F34.103L"), science("F34.103", "F34.103L", "F34.106"), science("F34.106", "F34.103L", "F35.103", "F35.103L"),
        ask(chem, "chem-ge-chem", "F34.104", "F34.104L"), ask(chem, "chem-ge-chem", "F34.106"), ask(chem, "chem-ge-chem", "F34.106", "F34.104L"),
        ask(phys, "phys-ge-calc", "F31.109", "F31.109L"), ask(phys, "phys-ge-calc", "F31.109", "F31.109L", "F31.105"), ask(phys, "phys-ge-calc", "F31.109", "F31.109L", "F31.105", "F31.105L")])]
    none, one, lab_once, done, general, advanced, advanced_done, calc, math2, math2_done = got
    assert none["summary"] == "물리학 + 물리학실험 · 화학 + 화학실험 · 4과목 남음"  # 전에는 실험을 함께 쓰는 화학과 고급화학을 권해서 3과목이었다
    assert one["summary"] == "물리학 + 물리학실험 · 2과목 남음" and not {"F34.106", "F34.103", "F34.103L"} & set(one["missing"])
    assert lab_once["value"] == "2과목 남음" and dict(lab_once["paths"])["고급화학 + 화학실험"] == ""  # 실험 하나로 두 과목이 되지 않는다
    assert done["state"] == "met"
    assert general["missing"] == ["F34.105", "F34.105L"] and advanced["missing"] == ["F34.104L"] and advanced_done["state"] == "met"  # 화학부: 화학 1 을 들었으면 화학 2 쪽
    assert calc["missing"] == ["F31.110", "F31.110L"] and math2["missing"] == ["F31.105L"] and math2_done["state"] == "met"  # 미적분학 2 대신 수학 2


@node
def test_physics_and_statistics_rows(tmp_path):
    """공과대학 물리 8학점은 물리학 1, 물리학 2, 실험 둘이 저마다 한 자리다(원자핵공학과는 물리의 기본도 인정, 전기·정보공학부는 아님). 통계학과 부전공은 수리통계 1과 2 대신 수리통계 하나도 된다"""
    nuc, ece, stat = NAMES["원자핵공학과"], NAMES["전기·정보공학부"], NAMES["통계학과"]
    basic = ("F33.103", "F33.104", "F33.106L", "F33.107L")
    minor = ("326.211", "326.212", "M1399.000900", "326.313")
    got = [next(iter(x.values())) for x in _run(tmp_path, [
        ask(nuc, "nuc-ge-phys", *basic), ask(ece, "ece-ge-phys", *basic), ask(nuc, "nuc-ge-phys", "F33.106L"),
        ask(stat, "stat-minor", *minor, year=2024, role="minor", cls="전필"), ask(stat, "stat-minor", *minor[:3], year=2024, role="minor", cls="전필"),
        ask(stat, "stat-minor", *minor, year=2022, role="minor", cls="전필")])]
    assert got[0]["state"] == "met" and got[1]["missing"] == ["F33.106", "F33.108", "F33.107", "F33.109"]
    assert got[2]["value"] == "3과목 남음"
    assert got[3]["state"] == "met" and got[4]["missing"] == ["326.313"] and got[5]["missing"] == ["326.311", "326.312"]  # 2022학번까지는 글에 없다


@node
def test_teachers_writing_course(tmp_path):
    """사범대: 대학 글쓰기 2 자리를 학과의 논술 과목이 채운다. 그 과목은 교양이 아니라 전공 학점이다(교양 학점은 그만큼 더 채워야 한다)"""
    kor = NAMES["국어교육과"]
    records = took(("F11.101", 2), cls="교양") + took(("705.327", 3), cls="전필", dept="국어교육과")
    row, view = _run(tmp_path, [{"kind": "rows", "program": kor, "entryYear": 2025, "ids": ["edu-kor-ge-writing"], "records": records},
                                {"kind": "view", "picks": [{"program": kor, "role": "single", "entryYear": 2025}], "records": records}])
    assert row["edu-kor-ge-writing"]["state"] == "met" and view["ge"] == 2 and view["total"] == 5


@node
def test_double_major_can_be_finished(tmp_path):
    """복수전공: 전필만 다 들으면 전체 학점이 남고, 전선까지 39학점을 들으면 두 줄이 다 찬다(전에는 목록 21학점으로 39학점을 세서 끝내도 남음이었다)"""
    cse, host = NAMES["컴퓨터공학부"], "animal-biotech"
    must = took(*row_of(cse, "cse-double", 2025)["courses"], dept="컴퓨터공학부")
    more = took(*[(f"4190.9{i:02d}", 3) for i in range(6)], cls="전선", dept="컴퓨터공학부")
    view = lambda records: {"kind": "view", "records": records, "picks": [
        {"program": host, "role": "parallel", "entryYear": 2025}, {"program": cse, "role": "double", "entryYear": 2025, "selectionTerm": "2025-2"}]}
    common = took(("400.018", 3), ("400.023", 3), ("400.313", 3), ("400.320", 3), ("M2177.004300", 3), cls="전선", dept="공과대학")
    half, done, eng = [made_rows(x, cse) for x in _run(tmp_path, [view(must), view(must + more), view(must + common)])]
    assert half["cse-double"]["value"] == "충족" and half["cse-double-total"]["value"] == "18학점 남음"
    assert done["cse-double"]["value"] == done["cse-double-total"]["value"] == "충족"
    assert eng["cse-double-total"]["value"] == "18학점 남음"  # 공대 공통 과목은 39학점에 안 든다(QA 12/15)


@node
def test_computer_science_engineering_common(tmp_path):
    """컴퓨터공학부와 공대 공통 과목(update197): 부전공 21학점에는 안 든다. 주전공에서 딥러닝의 기초는 전공 학점이지만 공대 공통 필수 3학점은 아니다(가을에는 전기·정보공학부가 연다)"""
    cse, host = NAMES["컴퓨터공학부"], "animal-biotech"
    view = lambda role, year, *records: {"kind": "view", "records": [x for part in records for x in part], "picks": [{"program": cse, "role": "single", "entryYear": year}] if role == "single" else [
        {"program": host, "role": "parallel", "entryYear": year}, {"program": cse, "role": role, "entryYear": year, "selectionTerm": f"{year + 1}-2"}]}
    common = took(("400.013", 3), ("400.015", 3), ("M2177.004300", 3), cls="전선", dept="공과대학")
    more = took(*[(f"4190.9{i:02d}", 3) for i in range(4)], cls="전선", dept="컴퓨터공학부")
    for year in (2019, 2020, 2022, 2024, 2025):
        ds, ca, sp, al = (took(c, dept="컴퓨터공학부") for c in row_of(cse, "cse-minor", year)["courses"])
        left = 21 - sum(x[0]["credits"] for x in (ds, ca, sp))
        two, three, with_al, eng, done = [made_rows(x, cse) for x in _run(tmp_path, [view("minor", year, *r) for r in (
            (ds, ca), (ds, ca, sp), (ds, ca, al), (ds, ca, sp, common), (ds, ca, sp, more))])]
        assert two["cse-minor"]["value"] == "1과목 남음" and three["cse-minor"]["value"] == with_al["cse-minor"]["value"] == "충족", year
        assert three["cse-minor-total"]["value"] == eng["cse-minor-total"]["value"] == f"{left}학점 남음" and done["cse-minor-total"]["value"] == "충족", year
    deep = took(("M2177.004300", 3), cls="전선", dept="전기·정보공학부", term="2024-2")
    old = took(("M2177.006300", 3), cls="전선", dept="공과대학", term="2021-2")
    for year in (2020, 2022, 2024, 2025):
        a, b = [made_rows(x, cse) for x in _run(tmp_path, [view("single", year, deep), view("single", year, old)])]
        assert (a["cse-eng-common"]["value"], b["cse-eng-common"]["value"]) == ("3학점 남음", "충족"), year
        assert a["cse-major-total"]["value"] == b["cse-major-total"]["value"] == "60학점 남음", year


@node
def test_major_credits_depend_on_the_partner(tmp_path):
    """주전공 학점이 함께 이수하는 과정에 따라 다르다: 복수전공이나 연합전공이 하나라도 있으면 45, 부전공이나 연계전공뿐이면 48. 자료끼리 다른 것(2022학번의 학생설계전공)만 확인 필요"""
    others = {"복수": (NAMES["심리학과"], "double"), "부전공": (NAMES["심리학과"], "minor"), "연합": (NAMES["인공지능"], "double"), "연계": (NAMES["중국학"], "double"),
              "학생설계": (NAMES["학생설계전공(복수전공)"], "double")}

    def case(main, year, n, *keys):
        prog = PROGS[NAMES[main]]
        head = next(iter(prog["code_prefixes"]), "X.")
        picks = [{"program": prog["id"], "role": "parallel", "entryYear": year}] + [
            {"program": others[k][0], "role": others[k][1], "entryYear": year, "selectionTerm": f"{year}-2"} for k in keys]
        return {"kind": "view", "picks": picks, "records": took(*[(f"{head}Z{i:02d}", 1) for i in range(n)], cls="전선", dept=prog["depts"][0], term="2024-1")}
    asks = [("컴퓨터공학부", 2025, 46, "복수"), ("컴퓨터공학부", 2025, 46, "부전공"), ("컴퓨터공학부", 2025, 46, "연합"), ("컴퓨터공학부", 2025, 46, "연계"), ("컴퓨터공학부", 2025, 46, "부전공", "복수"),
            ("컴퓨터공학부", 2025, 46, "학생설계"), ("전기·정보공학부", 2024, 46, "학생설계"), ("전기·정보공학부", 2022, 46, "학생설계"), ("전기·정보공학부", 2022, 46, "학생설계", "부전공"),
            ("전기·정보공학부", 2022, 46, "학생설계", "복수"), ("재료공학부", 2025, 50, "복수"), ("재료공학부", 2025, 50, "부전공"), ("산업공학과", 2025, 50, "복수"), ("산업공학과", 2025, 50, "부전공")]
    got = _run(tmp_path, [case(*a) for a in asks])
    values = []
    for a, x in zip(asks, got):
        values.append(next(r["value"] for k, r in made_rows(x, NAMES[a[0]]).items() if k.endswith("parallel")))
    assert values == ["충족", "2학점 남음", "충족", "2학점 남음", "충족", "2학점 남음", "충족", "확인 필요", "확인 필요", "충족", "충족", "4학점 남음", "충족", "9학점 남음"], list(zip(asks, values))
    unknown = _run(tmp_path, [{"kind": "evaluate", "program": NAMES["컴퓨터공학부"], "entryYear": 2025, "role": "parallel",
                               "records": took(*[(f"4190.Z{i:02d}", 1) for i in range(46)], cls="전선", dept="컴퓨터공학부")}])[0]
    assert unknown["cse-parallel"]["state"] == "check" and unknown["cse-parallel"]["reason"] == "조건부 요건"  # 함께 이수하는 과정을 모르면 45~48학점은 확인하게 한다


@node
def test_teaching_courses_are_not_major_credits(tmp_path):
    """사범대: 교직 과목은 교직 학점에만 들어가고 전공 과목으로 보지 않는다(전공 학점 줄이 isMajorCourse 로 센다). 교과교육은 전공 과목이다"""
    geo = NAMES["지리교육과"]
    teach, subject = row_of(geo, "edu-geo-teach-theory", 2025)["courses"][:2], row_of(geo, "edu-geo-subjedu", 2025)["courses"][1]
    records = took(*teach, cls="교직") + took(subject, cls="전필", dept="지리교육과")
    got, major = _run(tmp_path, [{"kind": "credits", "picks": [{"program": geo, "role": "single", "entryYear": 2025}], "records": records},
                                 {"kind": "major", "program": geo, "entryYear": 2025, "courses": records}])
    n = sum(x["credits"] for x in teach)
    assert major == [False, False, True]
    assert got["total"] == n + 3 and got["teaching"] == n and got["majors"] == {geo: 3}


@node
def test_track_rows_only_for_single_major(tmp_path):
    """바이오시스템공학전공 2019~2021학번: 트랙공통 9학점(세 과목 가운데 둘 포함)과 고른 트랙 14학점은 단일전공에만 건다"""
    bse = NAMES["바이오시스템공학전공"]
    common, track = row_of(bse, "bse-track", 2020), row_of(bse, "bse-track-2", 2020)
    assert common["applies_to"] == track["applies_to"] == ["single"] and common["name"] == "트랙공통" and track["name"] == "선택한 트랙"
    must = common["extra"]["groups"][1]
    assert must["also"] is True and must["min_count"] == 2 and must["name"] == ", ".join(x["name"] for x in must["courses"]) and len(must["courses"]) == 3
    others = [x for x in common["extra"]["groups"][0]["courses"] if x["code"] not in {y["code"] for y in must["courses"]}][:3]
    ask = lambda role, *cs: {"kind": "rows", "program": bse, "entryYear": 2020, "role": role, "ids": ["bse-track", "bse-track-2"], "records": took(*cs, dept="바이오시스템·소재학부")}
    missing, full, pair = _run(tmp_path, [ask("single", *others), ask("single", *must["courses"][:2], *others), ask("parallel", *others)])
    assert missing["bse-track"]["state"] == "remaining" and full["bse-track"]["state"] == "met" and pair == {}
