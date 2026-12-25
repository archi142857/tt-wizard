"""학과의 졸업이수규정을 사람이 읽고 맞춘 요건(update235): scripts/requirement_readings.py(학과), requirement_joint.py 와 program_courses.json(연합전공과 연계전공), 그 자료로 센 결과.
학과 글은 레포에 넣지 않아서(법무 11/17) 넣는 법은 지어낸 글로 보고, 적은 것이 자료에 그대로 있는지는 과정 파일로 본다"""

import copy
import json
import re
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "tests"))
import requirement_findings as rf  # noqa: E402
import requirement_joint as rj  # noqa: E402
import requirement_readings as rr  # noqa: E402
import requirements_counts as rc  # noqa: E402
import requirements_lists as rl  # noqa: E402
from test_official_credits import genie  # noqa: E402
from test_requirement_findings import ROLES, TYPES, covered, facts_of, row_or_total, rows_of  # noqa: E402
from test_requirements import STATUS, _run, node, programs  # noqa: E402
from test_requirements_counts import NAMES, c, courses_in, made, made_rows, row_of, took  # noqa: E402

PROGS = programs()
TABLES = [(pid, table) for tables in (rr.READINGS, rj.JOINT) for pid, table in tables.items()]
# 학과가 목록에 적었지만 2021년 1학기 뒤로 아직 열리지 않은 과목(스마트시스템과학과는 2026년에 생긴 학과)
NOT_YET = {"M132.000900", "M2605.001900", "M3659.000400", "M1232.002300"}
NEW_DEPT = ("M3704.", "M3705.")


# ---------------------------------------------------------------- 적은 것이 자료에 있다

def test_readings_are_in_the_data():
    """적은 줄과 새 줄이 과정 파일에 그대로 있고, 뺀 줄과 답을 찾은 물음은 없다. '부분'으로 적은 줄만 글(says)이나 편람(book)으로 '확인'이 된다"""
    def same(pid, want, got, total=False):  # total: 필수 과목 줄을 빼고 남은 전체 학점 줄(과목 수는 뺀 줄의 것이다)
        whole = total or any(c.get("times") for c in got["courses"])  # 여러 학기 수강하는 과목이 있는 줄은 과목 수 대신 학점으로 센다(requirement_repeats)
        keys = [k for k in ("text", "type", "min_count", "min_credits") if k in want and not (whole and k == "min_count")] + [k for k in ("name", "applies_to") if want.get(k)]
        assert {k: got.get(k) for k in keys} == {k: want[k] for k in keys}, (pid, got["id"])
        if "status" in want:
            assert got["status"] == want["status"] or (want["status"] == "부분" and got["status"] == "확인" and got["src"]), (pid, got["id"])

    for pid, table in TABLES:
        prog = PROGS[pid]
        for rid, value in (table.get("rows") or {}).items():
            seen = []  # 판 하나에는 먼저 맞는 것 하나만 들어간다
            for fact in facts_of(value):
                versions = [v for v in covered(prog, fact.get("years")) if v["entry_years"] not in seen]
                seen += [v["entry_years"] for v in versions]
                own = fact.get("id", rid)
                hits = [r for v in versions if (r := row_or_total(v, own))]
                assert hits, (pid, rid, fact.get("years"))
                for r in hits:
                    same(pid, fact, r, total=r["id"] != own)
        for new in table.get("new") or []:
            versions = covered(prog, new["years"])
            assert versions, (pid, new["row"]["id"])
            for v in versions:
                same(pid, new["row"], rows_of(v)[new["row"]["id"]])
        for rid, years in (table.get("drop") or {}).items():
            assert not any(rid in rows_of(v) for v in covered(prog, years)), (pid, rid)
        for word, ask in (table.get("asked") or {}).items():
            assert ask in prog["ask_department"] if ask else not any(word in q for q in prog["ask_department"]), (pid, word)
        for year in table.get("split") or ():
            assert year in {v["entry_years"][0] for v in prog["versions"]}, (pid, year)
        for kind in ("says", "book"):
            for rid in table.get(kind) or {}:
                assert any(r["status"] == "확인" for v in prog["versions"] if (r := row_or_total(v, rid))), (pid, kind, rid)


def test_readings_are_well_formed():
    """줄의 종류, 상태, 역할은 정해진 말이고 글은 마침표로 끝나지 않는다. 학과 글에서 찾는 말은 짧은 정규식이다(글을 옮겨 싣지 않는다). 출처에는 주소와 읽은 날이 있다"""
    says = 0
    for pid, table in TABLES:
        assert set(table) <= {"rows", "new", "drop", "split", "credits", "accept", "asked", "ask", "changes", "says", "book"}, pid
        for f in [f for value in (table.get("rows") or {}).values() for f in facts_of(value)] + [n["row"] for n in table.get("new") or []]:
            assert f.get("status", "확인") in STATUS and f.get("type", "rule") in TYPES and set(f.get("applies_to") or []) | set(f.get("also") or ()) <= ROLES, (pid, f)
            assert not f.get("text") or not f["text"].endswith("."), (pid, f["text"])
            for g in (f.get("extra") or {}).get("groups") or []:  # 조건이 있는 분야는 그 조건을 글로 밝힌다
                assert g["name"] and (not g.get("cond") or g["cond"].endswith("요.")), (pid, g["name"])
        for rid, rule in (table.get("says") or {}).items():
            pats, _, since = rr._patterns(rule)
            says += len(pats)
            assert pats and all(re.compile(p) and len(p) <= 200 for p in pats) and (since is None or 2019 <= since <= 2026), (pid, rid)
        for *_, sources in table.get("credits") or []:  # 수강편람(BOOK)은 주소 대신 레포 안의 자리, 스마트시스템과학과 홈페이지는 http 로만 열린다
            assert all((s is rr.BOOK or s["url"].startswith(("https://", "http://smsys.snu.ac.kr/"))) and s["accessed"] for s in sources), pid
    assert says >= 270
    for p in PROGS.values():  # 확인한 줄에는 출처가 있다. 학칙의 평점 줄은 학칙이 출처다
        assert all(r["src"] for v in p["versions"] for r in v["requirements"] if r["status"] == "확인" and "학칙 제83조" not in r["text"]), p["program"]


def test_readings_courses_are_in_the_coursebooks():
    """손으로 옮겨 적은 과목 번호, 이름, 학점이 수강편람과 같다. 편람은 이름 뒤에 부제를 붙이기도 한다"""
    flat = lambda t: re.sub(r"[\s·.,:/()]", "", t).replace("Ⅰ", "1").replace("Ⅱ", "2")
    book = {}
    for path in sorted((ROOT / "data/history").glob("*.json")):
        for x in json.loads(path.read_text(encoding="utf-8")).get("courses", []):
            book.setdefault(x[0], set()).add((flat(x[1]), x[3]))
    listed = {(x["code"], x["name"], x["credits"]): x for x in courses_in([t for _, t in TABLES])}
    assert len(listed) > 1200
    for (code, name, credits), x in listed.items():
        if code not in NOT_YET and not code.startswith(NEW_DEPT):
            assert any(b.startswith(flat(name)) and n == credits for b, n in book.get(code, ())), (code, name, credits, book.get(code))
        assert all(a in book or a.startswith(NEW_DEPT) for a in x.get("alt_codes") or []), (code, name)
    assert not NOT_YET & set(book)  # 열렸으면 위의 목록에서 뺀다


def test_program_courses_file():
    """연합전공과 연계전공의 과목 목록: 정해진 꼴이고, 한 목록에 같은 번호가 두 번 없고, 적힌 과목은 모두 그 과정의 어느 줄엔가 있다"""
    assert set(rj.COURSES) <= set(rj.JOINT)
    for pid, lists in rj.COURSES.items():
        rows = {x["code"] for v in PROGS[pid]["versions"] for x in courses_in(v["requirements"])}
        for name, lines in lists.items():
            assert name and all(re.fullmatch(r"\S+ \S.* \d( ~ \S+( \S+)*)?( \| \S+( \S+)*)?", x) for x in lines), (pid, name)
            codes = [x.split(" ")[0] for x in lines]
            assert len(codes) == len(set(codes)) and set(codes) <= rows, (pid, name, set(codes) - rows)
    one = rj._courses("p-7c0ad312", next(iter(rj.COURSES["p-7c0ad312"])))
    assert one and all(set(x) <= {"code", "name", "credits", "alt_codes", "or_codes"} for x in one)


def test_joint_programs_count_only_their_courses():
    """여는 학과가 따로 없는 과정: 적은 과목과 그 전공의 번호만 전공으로 센다. 전공 학점은 연합전공 39, 연계전공 21이고, 그 학점을 세는 줄이 하나 있다.
    필수 과목이 아직 열리지 않아 번호가 없는 과학기술의학과 공연예술학은 셀 수 없어 글로 밝힌다. 요즘 학생을 뽑지 않는 세 전공은 규정을 못 찾았다"""
    words, unknown = set(), set()
    for pid in rj.JOINT:
        prog = PROGS[pid]
        assert (prog["kind"], prog["depts"], prog["version_key"]) == ("multi", [], "selection"), pid
        role, need = ("double", 39) if prog["unit"] == "연합전공" else ("minor", 21)
        for v in prog["versions"]:
            assert {r for x in v["requirements"] for r in x["applies_to"]} == {role}, (pid, v["entry_years"])
            wholes = [x for x in v["requirements"] if (x.get("sum") or {}).get("of") == "major" and x["min_credits"] == need]
            assert v["credits"][role] in (need, None) and len(wholes) <= 1, (pid, v["entry_years"])
            if v["credits"][role] and not wholes and rl.credit_sure(v["credits"], role):
                assert any(f"전공 {need}학점" in x["text"] and x["min_credits"] is None for x in v["requirements"]), pid
                words.add(prog["program"])
            elif v["credits"][role] and not wholes:
                assert all(x["status"] != "확인" for x in v["requirements"]), pid
                unknown.add(prog["program"])
    assert (words, unknown) == ({"과학기술의학", "공연예술학"}, {"중국학", "미국학", "통합창의디자인"})


# ---------------------------------------------------------------- 넣는 법

def small():
    """지어낸 과정 하나(판 하나, 2019~2026학번)"""
    row = lambda id_, **kw: {"id": id_, "type": "other", "applies_to": ["single", "parallel"], "text": id_, "min_count": None, "min_credits": None, "courses": [], "status": "부분", "note": "짐작", "src": ["s1"], **kw}
    return {"id": "p-made", "program": "가문학과", "sources": {"s1": {"title": "조사 자료", "locator": "1쪽", "accessed": "2026-11-12"}}, "ask_department": [], "versions": [
        {"entry_years": [2019, 2026], "credits": {"status": "부분", "src": ["s1"]}, "requirements": [row("논문"), row("답사"), row("내규"), row("필수", type="major_required", courses=rf.courses("100.101 가 3; 100.102 나 3 ~ 100.002"))]}]}


def test_apply_confirms_the_years_whose_text_says_so(monkeypatch):
    """그 학년도 글에 그 말이 있을 때만 그 학번을 확인한다: 맞는 줄이 달라지는 해에서 판을 나누고, 이어지는 내규(KEEPS)는 글이 없는 뒤 해에도, 적용 학번을 적은 글(Since)은 그 학번부터"""
    texts = genie(y2020="졸업논문은 지도교수 심사를 거친다. 답사 2회", y2021="졸업논문은  지도교수\n심사를 거친다", y2022="답사 2회 이상. 내규: 2021학번부터 시험을 본다")
    table = {"p-made": {"says": {"논문": r"졸업논문은 지도교수 심사", "답사": [r"답사 2회", r"답사 \d회"], "내규": (r"내규: 2021학번부터 시험", rr.Since(2021), rr.KEEPS)}}}
    prog = small()
    done = rr.apply(prog, texts, {}, {}, table)
    sure = {tuple(v["entry_years"]): [r["id"] for r in v["requirements"] if r["status"] == "확인"] for v in prog["versions"]}
    assert sure == {(2023, 2026): ["내규"], (2022, 2022): ["답사", "내규"], (2021, 2021): ["논문", "내규"], (2020, 2020): ["논문", "답사"], (2019, 2019): []}
    assert done == {"판 나눔": 4, "확인한 줄": 7} and all(v["split"] == rr.SPLIT_WHY for v in prog["versions"])
    row = rows_of(prog["versions"][2])
    assert "note" not in row["논문"] and row["답사"]["note"] == "짐작"  # 확인한 줄에서만 짐작을 지운다
    title = lambda v, rid: prog["sources"][rows_of(prog["versions"][v])[rid]["src"][-1]]["title"]
    assert "(2021학년도" in title(2, "논문") and "(2022학년도" in title(2, "내규") and "(2022학년도" in title(0, "내규")  # 그 말을 읽은 글이 출처다
    again = copy.deepcopy(prog)
    assert rr.apply(again, texts, {}, {}, table) == {} and again == prog
    assert rr.apply(small(), None, {}, {}, table) == {} and rr.apply({**small(), "id": "p-none"}, texts, {}, {}, table) == {}
    monkeypatch.setattr(rf, "MISSED", [])
    rr.apply(small(), texts, {}, {}, {"p-made": {"says": {"없는 줄": "가"}, "rows": {"논문": {"years": (2018, 2018), "text": "나"}}}})
    assert len(rf.MISSED) == 2 and any("없는 줄" in x for x in rf.MISSED) and any("논문" in x for x in rf.MISSED)  # 표에 적었는데 맞는 줄이 없으면 알린다


def test_apply_reads_the_coursebook_marks():
    """그 해 편람에서 줄의 과목이 모두 전공필수면 확인한다(옛 번호로 열린 해도). 아니면 멈춘다. 분야의 from 은 편람에 그 앞자리로 열린 과목들이 된다"""
    book = {y: {"100.101": {"전필"}, ("100.102" if y > 2025 else "100.002"): {"전필", "전선"}} for y in (2025, 2026)}
    table = {"p-made": {"split": (2025,), "book": {"필수": (2025, 2026)}, "rows": {"답사": {"years": (2025, 2026), "extra": {"groups": [{"name": "가", "from": "200."}]}}}}}
    prog, hist = small(), {"200.102": ("나", 3.0, "2024-1"), "200.101": ("가", 2.0, "2023-1"), "300.101": ("다", 3.0, "2024-1")}
    done = rr.apply(prog, genie(y2020="글"), hist, book, table)
    new, old = (rows_of(v) for v in prog["versions"])
    assert (done["편람 확인"], new["필수"]["status"], old["필수"]["status"]) == (1, "확인", "부분") and prog["sources"][new["필수"]["src"][-1]] == rr.BOOK
    assert new["답사"]["extra"]["groups"] == [{"name": "가", "courses": [{"code": "200.101", "name": "가", "credits": 2}, {"code": "200.102", "name": "나", "credits": 3}]}]
    book[2026]["100.101"] = {"전선"}
    with pytest.raises(ValueError, match="2026년 편람에서 전공필수가 아닌 과목"):
        rr.apply(small(), genie(y2020="글"), hist, book, table)


def test_credits_proven_by_a_row():
    """전공 학점을 적은 줄이 '확인'이고 판의 학점과 같으면 그 역할의 학점도 '확인'이다. 다른 수나 전선만 세는 줄, 아직 '부분'인 줄로는 아니다"""
    total = lambda role, n, **kw: {"id": f"{role}{n}", "type": "double", "applies_to": [role], "min_credits": n, "sum": {"of": "major"}, "src": ["s9"], **kw}
    def after(*rows):
        prog = made(*rows)
        prog["versions"][0]["credits"].update({"double": 39, "minor": 21, "status": "부분", "src": ["s1"]})
        return rc.prove_credits(prog), prog["versions"][0]["credits"].get("roles")
    assert after(total("double", 39)) == (1, {"double": {"status": "확인", "src": ["s9"]}})
    assert after(total("double", 45), total("minor", 21, status="부분"), total("double", 39, sum={"of": "major", "cls": ["전선"]})) == (0, None)


# ---------------------------------------------------------------- 그 자료로 센 결과

@node
def test_courses_shared_by_two_rows(tmp_path):
    """두 요건에 다 적힌 과목: 겹치는 과목을 나눠도 두 줄이 다 차면 둘 다 충족이고(통계학은 한쪽에, 수학은 다른 쪽에), 나눌 수 없으면 둘 다 확인하게 한다"""
    prog = made({"id": "가", "type": "ge", "min_count": 1, "courses": [c("S"), c("M")]}, {"id": "나", "type": "ge", "min_count": 1, "courses": [c("S"), c("P")]})
    ask = lambda *codes: {"kind": "rows", "program": prog, "entryYear": 2025, "ids": ["가", "나"], "records": took(*[(x, 3) for x in codes], cls="교양")}
    alone, two, apart = _run(tmp_path, [ask("S"), ask("S", "M"), ask("M", "P")])
    assert [alone[k]["value"] for k in "가나"] == ["확인 필요"] * 2 and [two[k]["state"] for k in "가나"] == [apart[k]["state"] for k in "가나"] == ["met"] * 2


@node
def test_groups_without_their_own_minimum(tmp_path):
    """분야 줄: 제 기준이 없는 분야(전체 목록)와 기준이 있는 분야가 같은 과목을 품어도 두 번 센 것이 아니다. 첨단융합학부 2026학번의 수학·과학·컴퓨팅 20학점이 다 들어도 '확인 필요'였다"""
    prog = made({"id": "합", "type": "ge", "min_credits": 9, "extra": {"groups": [{"name": "전체", "courses": [c("A"), c("B"), c("C")]}, {"name": "수학", "min_count": 1, "courses": [c("A"), c("D")]}]}})
    ask = lambda *codes: {"kind": "rows", "program": prog, "entryYear": 2025, "ids": ["합"], "records": took(*[(x, 3) for x in codes], cls="교양")}
    full, no_math = [x["합"] for x in _run(tmp_path, [ask("A", "B", "C"), ask("B", "C")])]
    assert full["state"] == "met" and no_math["state"] == "remaining"


@node
def test_history_courses_count_in_two_rows(tmp_path):
    """역사학부: 졸업논문을 대신하는 과목과 세부전공의 필수 과목은 과목군별 이수에도 센다"""
    hist = NAMES["한국사학전공"]
    must = [row_of(hist, rid, 2026)["courses"][0] for rid in ("hist-thesis", "kh-view")]
    [rows] = _run(tmp_path, [{"kind": "rows", "program": hist, "entryYear": 2026, "role": "double", "ids": ["hist-thesis", "kh-view", "hist-groups"], "records": took(*must, dept="역사학부")}])
    assert rows["hist-thesis"]["state"] == rows["kh-view"]["state"] == "met"
    left = {name: text for name, _, _, text in rows["hist-groups"]["groups"]}
    assert rows["hist-groups"]["value"] == "11과목 남음" and (left["공통과목군"], left["한국사학 전공과목군"]) == ("3과목 남음", "3과목 남음")


@node
def test_main_language_of_asian_programs(tmp_path):
    """아시아언어문명학부의 주이수 언어(내규 2020-09-23): 한 언어로 3과목. 두 언어를 섞으면 모자라고, 일본언어문명전공은 고급일본어 1, 2나 집중일본어 2가 하나 있어야 한다. 옛 번호로 들은 것도 센다"""
    sea, jpn = NAMES["동남아시아언어문명전공"], NAMES["일본언어문명전공"]
    lang = {g["name"]: [x["code"] for x in g["courses"]] for g in row_of(sea, "asia-main-lang", 2026)["extra"]["groups"]}
    whole, must = row_of(jpn, "asia-main-lang", 2026)["extra"]["groups"]
    malay, viet, need = lang["말레이-인도네시아어"], lang["베트남어"], [x["code"] for x in must["courses"]]
    plain = [x["code"] for x in whole["courses"] if x["code"] not in need]
    old = next(x["alt_codes"][0] for x in row_of(sea, "asia-main-lang", 2026)["extra"]["groups"][0]["courses"] if x.get("alt_codes"))
    ask = lambda pid, *codes: {"kind": "rows", "program": pid, "entryYear": 2026, "role": "parallel", "ids": ["asia-main-lang"], "records": took(*[(x, 3) for x in codes], cls="교양")}
    mixed, one, renamed, no_must, done = [x["asia-main-lang"] for x in _run(tmp_path, [
        ask(sea, *malay[:2], viet[0]), ask(sea, *malay[:3]), ask(sea, old, *[x for x in malay if x not in malay[:1]][:2]), ask(jpn, *plain[:3]), ask(jpn, *plain[:2], need[0])])]
    assert mixed["value"] == "한 분야에서 1과목 남음" and one["state"] == done["state"] == "met" and renamed["state"] == "met"
    assert no_must["state"] == "remaining" and len(plain) >= 3 and len(need) == 3


@node
def test_programs_that_need_a_second_major(tmp_path):
    """단일전공이 없는 과정(아시아언어문명학부)만 고르면 다른 전공과 함께 이수할 때의 줄과 규칙을 보인다. 전에는 전공 줄이 거의 안 나왔다"""
    alone = {p["program"] for p in PROGS.values() for v in p["versions"] if v["credits"].get("parallel") and not v["credits"].get("single")}
    assert alone == {"동남아시아언어문명전공", "서아시아언어문명전공", "인도언어문명전공", "일본언어문명전공"}
    pid = NAMES["동남아시아언어문명전공"]
    ask = lambda role: {"kind": "view", "records": [], "picks": [{"program": pid, "role": role, "entryYear": 2026}]}
    one, two = _run(tmp_path, [ask("single"), ask("parallel")])
    assert one == two
    rows = made_rows(one, pid)
    assert rows["major-total"]["value"] == "39학점 남음" and {"asia-core", "asia-main-lang"} <= set(rows)
    assert any("단일전공 불가" in text for b in one["bundles"] for *_, text in b.get("rules") or [])


@node
def test_rule_sheet_names_the_courses(tmp_path):
    """이수 규칙 시트는 글만 보인다. 목록에만 있고 글에 이름이 없는 과목은 글 뒤에 이름을 잇고, 이미 적힌 글은 그대로다"""
    rule = lambda id_, text, *codes: {"id": id_, "type": "rule", "text": text, "courses": [{**c(x), "name": f"{x} 과목"} for x in codes]}
    prog = made(rule("한도", "다른 학과 과목은 12학점까지 인정", "가", "나"), rule("적음", "가과목과 나 과목은 전공으로 인정", "가", "나"), rule("없음", "학과장 승인이 필요"), {"id": "필수", "courses": [c("A")]})
    [view] = _run(tmp_path, [{"kind": "view", "records": [], "picks": [{"program": prog, "role": "single", "entryYear": 2025}]}])
    texts = {x[0]: x[3] for b in view["bundles"] for x in b["rules"]}
    assert texts == {"한도": "다른 학과 과목은 12학점까지 인정. 과목: 가 과목, 나 과목", "적음": "가과목과 나 과목은 전공으로 인정", "없음": "학과장 승인이 필요"}


@node
def test_art_courses_count_only_in_the_main_major(tmp_path):
    """미술대학은 주전공이면 어느 학과의 과목이든 전공선택으로 인정한다. 복수전공에는 그런 말이 없어 제 학과 과목만 센다(accept_roles).
    서양화과는 주전공에도 서양화과 과목만 인정한다(학과 내규)"""
    records = took(("M1774.004700", 3), cls="전선", dept="공예과")  # 도자공예
    for name, want in (("조소과", [3, 3, 0]), ("서양화과", [0, 0, 0])):
        pid = NAMES[name]
        [v] = [v for v in PROGS[pid]["versions"] if v["entry_years"][0] <= 2026 <= v["entry_years"][1]]
        assert (v.get("accept_roles") == ["single", "parallel"] and "M1774." in v["accept_prefixes"]) == any(want), name
        got = _run(tmp_path, [{"kind": "credits", "picks": [{"program": pid, "entryYear": 2026, "role": role}], "records": records} for role in ("single", "parallel", "double")])
        assert [x["majors"][pid] for x in got] == want, name


@node
def test_every_joint_program_can_be_finished(tmp_path):
    """연합전공과 연계전공: 적힌 과목을 다 들으면 과목을 세는 줄이 모두 찬다. 조건이 붙은 분야는 그 조건을 문장으로 보이고 학생이 고르게 한다"""
    cases = []
    for pid in rj.JOINT:
        prog = PROGS[pid]
        role = "double" if prog["unit"] == "연합전공" else "minor"
        for v in prog["versions"]:
            listed = {x["code"]: x for r in v["requirements"] if r["type"] != "rule" for x in courses_in(r)}
            cases.append((pid, v, {"kind": "view", "records": took(*listed.values(), cls="전선"), "picks": [{"program": pid, "role": role, "entryYear": 2024, "selectionTerm": f"{v['entry_years'][1]}-2"}]}))
    left = {}
    for (pid, v, _), view in zip(cases, _run(tmp_path, [x for *_, x in cases])):
        rows = made_rows(view, pid)
        for r in v["requirements"]:
            if r["type"] == "rule" or r["status"] != "확인" or rows[r["id"]]["value"] == "충족":  # 확인되지 않은 줄은 다 들어도 학생이 확인한다
                continue
            conds = [g["cond"] for g in (r.get("extra") or {}).get("groups") or [] if g.get("cond")]
            assert rows[r["id"]]["value"] == "확인 필요", (pid, r["id"], rows[r["id"]]["value"])
            assert not conds or rows[r["id"]]["because"] in conds, (pid, r["id"])
            left.setdefault(pid, []).append((r["id"], r["type"], bool(conds), bool(list(courses_in(r)))))
    odd = {(pid, i) for pid, xs in left.items() for i, kind, cond, listed in xs if listed and not cond}
    assert odd == set(), odd  # 과목 목록이 있는데 다 들어도 차지 않는 줄은 없다
