"""다른 단과대학에서 온 복수전공생과 자유전공학부 학생에게 걸리는 줄(update263): 자료는 scripts/requirement_chosen.py, 계산은 web/js/requirements.js 의 fitPicks, evaluateGroups, planRoadmap"""

from __future__ import annotations

import copy
import json
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import export_web as ew  # noqa: E402
import requirement_chosen as rc  # noqa: E402
from test_requirements import REQ, _run, node, programs  # noqa: E402

PROGS = programs()
AREAS = json.loads((REQ / "ge_areas.json").read_text(encoding="utf-8"))["areas"]
HUM = {pid for pid, p in PROGS.items() if p["college"] == "인문대학"}
STI = {pid for pid, p in PROGS.items() if p["unit"] == "첨단융합학부"}
NEW = {"hum-double-classics", "hum-double-2ndlang", "hum-chosen-2ndlang", "hum-double-foreign", "sti-chosen-total", "bio-chosen-bio"}
DUTIES = ["hum-double-classics", "hum-double-2ndlang", "hum-double-foreign"]
CHOSEN = "p-41df1808"  # 자유전공학부(기존 전공을 주전공으로)
DESIGNED = "p-a758e356"  # 학생설계전공(자유전공학부 주전공)
KOREAN, FRENCH, CHINESE, PHILOSOPHY, COMPUTER, CHEMISTRY, INDUSTRIAL, ENERGY = "p-3e203121", "p-1d91d72d", "p-e171f470", "p-4ad4be97", "p-18cd75ef", "p-38d77850", "p-49fa7eeb", "p-5754ebe4"


def rows_of(pid):
    for v in PROGS[pid]["versions"]:
        yield v["entry_years"], {r["id"]: r for r in v["requirements"]}


# ---------------------------------------------------------------- 자료

def test_the_step_writes_these_rows():
    """레포의 자료에서 이 단계가 적은 것을 걷어 내고 다시 부르면 레포의 자료가 된다. 줄이 느는 과정은 인문대학, 첨단융합학부, 생명과학부뿐이고 화학부는 있던 줄에 표시만 한다"""
    grown = set()
    for pid, prog in PROGS.items():
        bare = copy.deepcopy(prog)
        for v in bare["versions"]:
            v["requirements"] = [r for r in v["requirements"] if r["id"] not in NEW]
            for r in v["requirements"]:
                r.pop("college", None)
                if r["id"] == "asia-2ndlang":
                    r["src"].pop()  # 인문대학 안내
                if r["id"] == "chem-ge-phys":
                    assert (r["applies_to"].pop(), prog["sources"][r["src"].pop()]["title"]) == ("chosen", rc.CHEM_CHOSEN["title"])
                for g in (r.get("extra") or {}).get("groups") or []:
                    g.pop("maybe", None)
        if rc.apply(bare).get("새 줄"):
            grown.add(pid)
        assert bare == prog, prog["program"]
    assert grown == HUM | STI | {"life-sciences"} and (len(HUM), len(STI)) == (23, 5)


def test_humanities_duties_in_every_version():
    """인문대학-2710 안내의 의무 셋은 23개 과정의 모든 학번에 있다. 학과의 줄이 복수전공생의 외국어 진행 강좌도 세는 과정에는 셋째를 더하지 않는다"""
    own = set()
    for pid in HUM:
        for years, rows in rows_of(pid):
            for rid in DUTIES[:2]:
                r, split = rows[rid], pid in rc.ASIA and rid == DUTIES[1]
                assert r["college"] == ("rest" if split else "out") and r.get("either", False) == split and r["applies_to"] == (["double"] if split else ["double", "chosen"]) and r["min_count"] == 1 and r["type"] == "ge", (pid, years, rid)
                assert r["status"] == ("충돌" if split else "확인") and PROGS[pid]["sources"][r["src"][0]]["title"].startswith(rc.DUTIES) and len(r["src"]) == 1 + split
                # 외국어문계열 전공의 줄에는 제 언어를 언제까지 인정하는지도 적는다. 두 자료가 다르다는 줄(split)에는 그 대신 자료의 이름과 날짜를 적는다
                assert rid != DUTIES[1] or r["text"].endswith(rc.BEFORE) == (pid in rc.TONGUES and not split), (pid, years)
                # 아시아언어문명학부의 내규는 다른 단과대학의 복수전공생을 빼지만 자유전공학부 학생에게는 1과목을 요구한다
                if split:
                    own_row = rows["hum-chosen-2ndlang"]
                    assert {k for k in r if r[k] != own_row.get(k)} == {"id", "applies_to", "text", "status", "college", "either"}, (pid, years)
                    assert (own_row["applies_to"], own_row["status"], own_row["college"]) == (["chosen"], "확인", "free") and own_row["text"].endswith(rc.BEFORE), (pid, years)
                    rule = PROGS[pid]["sources"][r["src"][1]]
                    assert rule["title"].startswith("아시아언어문명학부, 외국어 및 주이수 언어 이수에 대한 내규") and "제2조" in rule["locator"]
            assert ("hum-chosen-2ndlang" in rows) == (pid in rc.ASIA)
            assert [c["name"] for c in rows["hum-double-classics"]["courses"]] == ["소그룹 고전원전읽기 1", "소그룹 고전원전읽기 2"]
            group = rows["hum-double-2ndlang"]["extra"]["groups"]
            assert len(group) == 1 and group[0]["min_grade"] == "C-" and group[0]["area"]
            taught = [r for r in rows.values() if r.get("foreign") and "double" in r["applies_to"]]
            assert len(taught) == 1 and taught[0]["foreign"]["min_count"] == 3, (pid, years)
            if taught[0]["id"] != "hum-double-foreign":
                own.add(PROGS[pid]["program"])
            else:
                assert taught[0]["college"] == "out" and taught[0]["applies_to"] == ["double"] and taught[0]["foreign"] == rows["hum-foreign-taught"]["foreign"]
    assert own == {"영어영문학과", "서어서문학과", "국사학과", "동남아시아언어문명전공", "인도언어문명전공", "서아시아언어문명전공", "일본언어문명전공"}


def test_freshman_rows_are_marked():
    """그 단과대학에 입학한 학생에게만 걸리는 줄: 삶과 인문학, 첨단융합학부의 공통 전공필수와 등록 횟수, 48학점이 따로 있는 전공 학점"""
    marked = {(pid, rid) for pid in PROGS for _, rows in rows_of(pid) for rid, r in rows.items() if r.get("college") == "in"}
    assert {pid for pid, _ in marked} == HUM | STI and {rid for _, rid in marked} == rc.FRESHMEN | {"major-total"}
    assert {pid for pid, rid in marked if rid == "major-total"} == STI
    for pid in STI:
        for _, rows in rows_of(pid):
            assert rows["sti-chosen-total"]["sum"]["by_role"] == {"single": 48, "parallel": 48} and rows["major-total"]["sum"]["by_role"]["single"] == 60


def test_own_languages_are_complete():
    """외국어문계열 전공의 제 언어: 편람에 새 과목이 생기면(ge_areas.json) 이 표에도 넣어야 한다. 제 언어가 아닌 과목은 아래에 이름으로 적는다"""
    code = {c["code"]: c["name"] for a in AREAS.values() for c in a["courses"]}
    listed = {c for _, codes in rc.TONGUES.values() for c in codes.split()}
    assert listed <= set(code)
    for area in ("F22.", "F23.", "F24.", "F25.", "F26.", "F28.", "F29."):
        rest = {c["name"].rstrip(" 12") for c in AREAS[area]["courses"] if c["code"] not in listed}
        assert rest == {"F28.": {"역사와 철학 한문원전읽기"},  # 중어중문학과의 공통교육과정 외국어 목록에 없다
                        "F29.": {"고전그리스어", "라틴어", "몽골어", "스와힐리어", "이태리어", "초급폴란드어", "포르투갈어입문", "핀란드어", "히브리어"}}.get(area, set()), area
    for pid in HUM:
        word, codes = rc.TONGUES.get(pid, ("", ""))
        for years, rows in rows_of(pid):
            for r in (*(rows[x] for x in ("hum-double-2ndlang", "hum-chosen-2ndlang") if x in rows), next(rows[x] for x in rc.SECOND if x in rows)):
                assert r["extra"]["groups"][0]["maybe"] == ([{"codes": codes.split(), "cond": f"{word} 과목은 {PROGS[pid]['program']}에 진입하기 전에 수강한 것만 제2외국어로 인정돼요."}] if word else []), (pid, years)


# ---------------------------------------------------------------- 계산

@pytest.fixture(scope="module")
def web(tmp_path_factory):
    out = tmp_path_factory.mktemp("web") / "requirements"
    ew.export_requirements(REQ, out)
    return out


def rec(code, name, credits=3, term="2024-1", **kw):
    return {"code": code, "name": name, "credits": credits, "cls": "교양", "term": term, "status": "taken", **kw}


def view(tmp_path, web, *cases):
    """[(학번, [(과정, 역할[, 전공을 시작한 학기]) …], 들은 과목)] → 과정마다 {줄 id: 줄}"""
    got = _run(tmp_path, [{"kind": "view", "records": records, "lectureLang": {"terms": {"2024-1": {}, "2024-2": {}, "2025-1": {}}},
                           "picks": [{"program": pid, "role": role, "entryYear": year, "title": pid, "selectionTerm": term[0] if term else None} for pid, role, *term in picks]} for year, picks, records in cases], data=web)
    return [{b["id"]: b["rows"] for b in v["bundles"]} for v in got]


GERMAN, FRENCH1, CHINESE_2, CLASSICS = rec("F22.101", "초급독일어 1"), rec("F26.101", "초급프랑스어 1"), rec("F25.201", "중급중국어 1", term="2024-2"), rec("054.008", "소그룹 고전원전읽기 1", 1)


@node
def test_duties_follow_the_college_of_the_main_major(tmp_path, web):
    """의무 셋은 다른 단과대학에서 온 복수전공생에게만 보인다. 인문대학 학생은 주전공의 줄에 이미 있고, 부전공은 걸리지 않는다"""
    other, same, minor = view(tmp_path, web, (2024, [(COMPUTER, "parallel"), (KOREAN, "double")], [CLASSICS, GERMAN]), (2024, [(PHILOSOPHY, "parallel"), (KOREAN, "double")], []),
                              (2024, [(COMPUTER, "parallel"), (KOREAN, "minor")], []))
    assert [other[KOREAN][x]["value"] for x in DUTIES] == ["충족", "충족", "3과목 남음"]
    assert not set(DUTIES) & set(same[KOREAN]) and not set(DUTIES) & set(minor[KOREAN]) and "hum-foreign-taught" in same[PHILOSOPHY]


@node
def test_chosen_majors_keep_only_what_the_department_asks(tmp_path, web):
    """자유전공학부 학생이 고른 주전공: 학과의 교양과 신입생 과목은 안 보이고, 학과가 이 학생에게도 요구하는 것만 보인다. 전공이 하나면 단일전공, 둘이면 저마다 다른 전공과 함께 이수하는 학점이다"""
    one, two, bio, chem, guest, health, own = view(tmp_path, web, (2024, [(CHOSEN, "single"), (KOREAN, "single")], []), (2024, [(CHOSEN, "single"), (KOREAN, "single"), (FRENCH, "single")], []),
                                      (2024, [(CHOSEN, "single"), ("life-sciences", "single")], []), (2024, [(CHOSEN, "single"), (CHEMISTRY, "single")], []),
                                      (2024, [(COMPUTER, "parallel"), (CHEMISTRY, "double")], []), (2025, [(CHOSEN, "single"), ("p-7fccc8d9", "single")], []), (2025, [("p-7fccc8d9", "single")], []))
    ge = lambda pid, year: {r["id"] for v in PROGS[pid]["versions"] if v["entry_years"][0] <= year <= v["entry_years"][1] for r in v["requirements"] if r["type"] == "ge"}
    assert ge(KOREAN, 2024) & set(one[KOREAN]) == set(DUTIES[:2]) and "hum-foreign-taught" in one[KOREAN] and not {"hum-double-foreign", "hum-life"} & set(one[KOREAN])
    assert one[KOREAN]["major-total"]["value"] == "60학점 남음"
    assert [two[pid]["major-total"]["value"] for pid in (KOREAN, FRENCH)] == ["39학점 남음", "42학점 남음"]
    assert ge("life-sciences", 2024) & set(bio["life-sciences"]) == {"bio-chosen-bio"} and bio["life-sciences"]["bio-chosen-bio"]["value"] == "4과목 남음"
    assert ge(CHEMISTRY, 2024) & set(chem[CHEMISTRY]) == {"chem-ge-phys"} and chem[CHEMISTRY]["chem-ge-phys"]["value"] == "1과목 남음" and not ge(CHEMISTRY, 2024) & set(guest[CHEMISTRY])
    assert health["p-7fccc8d9"]["sti-chosen-total"]["value"] == "48학점 남음" and not {"major-total", "sti-regist", "sti-future1"} & set(health["p-7fccc8d9"])
    assert own["p-7fccc8d9"]["major-total"]["value"] == "60학점 남음" and "sti-chosen-total" not in own["p-7fccc8d9"]
    assert one[CHOSEN].keys() == two[CHOSEN].keys()  # 첫째 과정의 줄은 그대로


@node
def test_own_language_and_low_grades(tmp_path, web):
    """제 전공의 언어는 전공에 진입하기 전에 수강한 것만 제2외국어라 확인 필요다. 함께 고른 전공의 언어도 가린다. C- 보다 낮은 성적은 세지 않는다"""
    pair = [(COMPUTER, "parallel"), (FRENCH, "double")]
    low, just = dict(GERMAN, grade="D+"), dict(GERMAN, grade="C-")
    three = [rec("F25.101", "초급중국어 1"), rec("F25.102", "초급중국어 2", term="2024-2"), rec("F25.201", "중급중국어 1", term="2025-1")]
    got = view(tmp_path, web, (2024, pair, [FRENCH1]), (2024, pair, [FRENCH1, GERMAN]), (2024, pair, [low]), (2024, pair, [just]), (2024, [(KOREAN, "single")], three), (2024, [(KOREAN, "parallel"), (CHINESE, "double")], three),
               (2024, [(KOREAN, "parallel"), (CHINESE, "minor")], three), (2024, [(CHINESE, "single")], [*three, GERMAN]), (2024, [(CHOSEN, "single"), (KOREAN, "single"), (CHINESE, "single")], three[:1]))
    second = [x[FRENCH]["hum-double-2ndlang"] for x in got[:4]]
    assert [x["value"] for x in second] == ["확인 필요", "충족", "1과목 남음", "충족"]
    assert second[0]["because"] == "프랑스어 과목은 불어불문학과에 진입하기 전에 수강한 것만 제2외국어로 인정돼요."
    main = [x["common"]["hum-ge-2ndlang"] for x in got[4:8]]
    assert [x["value"] for x in main] == ["충족", "확인 필요", "충족", "확인 필요"] and "중국어와 한문 과목은" in main[1]["because"]
    assert [got[8][pid]["hum-double-2ndlang"]["value"] for pid in (KOREAN, CHINESE)] == ["확인 필요", "확인 필요"]


@node
def test_the_term_a_major_started_decides(tmp_path, web):
    """전공을 시작한 학기를 알면 묻지 않는다: 그 전에 처음 수강한 제 언어는 세고(뒤에 재수강해도), 그 학기부터 수강한 것은 세지 않고 목록에 까닭을 붙인다. 시트에서 체크한 과목은 학기를 몰라 확인 필요다"""
    row = lambda got, pid, rid: (got[pid][rid]["value"], got[pid][rid]["notes"][0], got[pid][rid]["because"])
    asked = "프랑스어 과목은 불어불문학과에 진입하기 전에 수강한 것만 제2외국어로 인정돼요."
    ticked = {k: v for k, v in rec("F26.101", "초급프랑스어 1", term=None).items() if k != "status"} | {"checked": True}
    again = [dict(FRENCH1, grade="D+"), rec("F26.101", "초급프랑스어 1", term="2025-1", grade="A0")]
    records = [[FRENCH1], [dict(FRENCH1, term="2024-2")], [dict(FRENCH1, term="2025-1")], again, [ticked]]
    got = view(tmp_path, web, *((2024, [(COMPUTER, "parallel"), (FRENCH, "double", "2024-2")], x) for x in records))
    assert [row(g, FRENCH, "hum-double-2ndlang") for g in got] == [("충족", [], None), ("1과목 남음", ["032.027:entered"], None), ("1과목 남음", ["032.027:entered"], None), ("충족", [], None), ("확인 필요", [], asked)]
    # 주전공의 제2외국어 9학점에서도 함께 고른 전공의 언어를 그 전공의 학기로 가린다. 그 과목의 교양 학점은 그대로다
    three = [rec("F25.101", "초급중국어 1"), rec("F25.102", "초급중국어 2", term="2024-2"), rec("F25.201", "중급중국어 1", term="2025-1")]
    early, late, own = view(tmp_path, web, *((2024, [(KOREAN, "parallel"), (CHINESE, "double", t)], three) for t in ("2025-2", "2025-1")), (2024, [(CHINESE, "parallel"), (KOREAN, "double", "2025-1")], three))
    assert [row(g, "common", "hum-ge-2ndlang")[:2] for g in (early, late, own)] == [("충족", []), ("1과목 남음", ["032.012:entered"]), ("확인 필요", [])]
    assert early["common"]["hum-ge-total"]["value"] == late["common"]["hum-ge-total"]["value"]


@node
def test_asian_majors_ask_about_the_second_language(tmp_path, web):
    """아시아언어문명학부를 복수전공하는 다른 단과대학 학생: 인문대학 안내와 학부 내규가 달라 확인 필요고, 1과목을 이수했으면 어느 쪽으로 봐도 충족이다. 자유전공학부 학생은 그 전공을 주전공으로 고르든 복수전공하든 1과목이다"""
    japan = "p-ef30f28f"
    other, done, unsure, chosen, twice = view(tmp_path, web, *((2024, [(COMPUTER, "parallel"), (japan, "double")], x) for x in ([], [GERMAN], [rec("F29.118", "초급일본어 1")])),
                                              (2024, [(CHOSEN, "single"), (japan, "single")], []), (2024, [(CHOSEN, "parallel"), (COMPUTER, "parallel"), (japan, "double")], []))
    assert other[japan]["hum-double-2ndlang"]["value"] == "확인 필요" and other[japan]["hum-double-2ndlang"]["because"].startswith("공개된 자료끼리 내용이 달라요.") and "hum-chosen-2ndlang" not in other[japan]
    assert [x[japan]["hum-double-2ndlang"]["value"] for x in (done, unsure)] == ["충족", "확인 필요"]
    assert unsure[japan]["hum-double-2ndlang"]["because"] == other[japan]["hum-double-2ndlang"]["because"] + " 채웠는지 학과에 확인하고 목록 아래에서 체크해 주세요."  # 제 언어를 언제 수강했는지 모른다
    assert other[japan]["hum-double-2ndlang"]["groups"] == [["제2외국어", "확인 필요"]] and len(other[japan]["hum-double-2ndlang"]["groupCourses"][0]) > 10  # 분야도 남았다고 하지 않는다
    for x in (chosen, twice):
        assert x[japan]["hum-chosen-2ndlang"]["value"] == "1과목 남음" and "hum-double-2ndlang" not in x[japan] and "hum-double-classics" in x[japan]


@node
def test_lists_leave_out_what_does_not_count(tmp_path, web):
    """요건 시트의 과목 목록에 세지 않는 과목이 없다: 2024학번까지의 제2외국어 목록에 영어 과목이 나왔다"""
    english = {"F21.101", "L0441.000600", "032.017"}
    rows = view(tmp_path, web, *((year, [(KOREAN, "single")], []) for year in (2019, 2022, 2024, 2025)))
    for x in rows:
        row = x["common"].get("hum-ge-2ndlang") or x["common"]["hum-ge25-2ndlang"]
        assert all(len(cs) > 10 and not english & set(cs) for cs in row["groupCourses"])


@node
def test_a_refused_course_is_listed_once(tmp_path, web):
    """번호만 바뀐 과목(대학영어 2: 032.018, L0441.000700)이 목록에 둘 다 있어도 인정되지 않은 과목은 수강한 번호의 한 줄이다. 수강부적격 과목은 모든 줄에 두 번 나왔다(프론트엔드 12/26)"""
    english = rec("L0441.000700", "대학영어 2: 글쓰기", 2)
    got = _run(tmp_path, [{"kind": "view", "records": [english], "teps": 1, "picks": [{"program": COMPUTER, "role": "single", "entryYear": 2024, "title": COMPUTER}]}], data=web)[0]
    lists = [(rid, codes) for rid, r in got["bundles"][0]["rows"].items() for codes in r["groupCourses"] or [] if {"032.018", "L0441.000700"} & set(codes)]
    assert lists and all([c for c in codes if c in ("032.018", "L0441.000700")] == ["L0441.000700"] for _, codes in lists), lists
    assert got["ineligible"]


@node
def test_engineering_majors_do_not_share_credits(tmp_path, web):
    """자유전공학부 학생의 공과대학 전공끼리는 전공학점이 중복 인정되지 않는다(전공 이수 규정 제5조): 겹친 과목의 학점은 한 전공에만 들고, 과목을 묻는 줄은 두 전공에서 다 충족이다. 다른 학생과 다른 단과대학의 전공은 그대로다"""
    major = lambda code, name: rec(code, name, cls="전선", dept="공과대학")
    both = [major("400.018", "창의공학설계"), major("400.013", "기계공학개론")]
    total = lambda got, pid: next(r["progress"]["have"] for r in got[pid].values() if r["name"] in ("전공 학점", "복수전공 전체 학점") and r["progress"])
    free, other = view(tmp_path, web, (2023, [(CHOSEN, "single"), (INDUSTRIAL, "single"), (COMPUTER, "single")], both), (2023, [(INDUSTRIAL, "parallel"), (ENERGY, "double")], both))
    assert sorted(total(free, pid) for pid in (INDUSTRIAL, COMPUTER)) == [0, 6] and [free[pid][rid]["value"] for pid, rid in ((INDUSTRIAL, "ie-eng-common"), (COMPUTER, "cse-eng-common"))] == ["충족", "충족"]
    assert [total(other, pid) for pid in (INDUSTRIAL, ENERGY)] == [6, 6]
    marked = {(pid, r["id"]) for pid, p in PROGS.items() for v in p["versions"] for r in v["requirements"] if r.get("apart")}
    assert marked == {(CHOSEN, "cls-overlap")} and all(r["cls-overlap"]["apart"] == ["공과대학"] and "공과대학 전공끼리는 중복 인정되지 않음." in r["cls-overlap"]["text"] for _, r in rows_of(CHOSEN))


@node
def test_two_chosen_majors_stand_beside_each_other(tmp_path, web):
    """무엇과 함께 이수하는지로 갈리는 주전공 학점(sum.partner): 자유전공학부 학생이 고른 다른 주전공은 복수전공처럼 본다. 높은 학점은 부전공, 연계전공, 학생설계전공과만 병행할 때의 것이라 학생설계전공을 고르면 그 학점이다.
    자유전공학부 자신은 함께 이수하는 전공이 아니다(전공이 하나면 단일전공)"""
    need = lambda got, pid: next(r["progress"]["need"] for r in got[pid].values() if r["name"] == "전공 학점")
    two, designed, one = view(tmp_path, web, *((2023, [(CHOSEN, "single"), (INDUSTRIAL, "single"), *more], []) for more in ([(COMPUTER, "single")], [(DESIGNED, "single")], [])))
    assert [need(two, pid) for pid in (INDUSTRIAL, COMPUTER)] == [49, 45] and need(designed, INDUSTRIAL) == 59 and need(one, INDUSTRIAL) == 59


FIT = """
import assert from "node:assert";
import { fitPicks } from "./web/js/requirements.js";
const version = (...rows) => ({ entry_years: [2024, 2024], requirements: rows }), row = (id, applies_to, more = {}) => ({ id, type: "other", applies_to, ...more });
const tongue = (code) => ({ codes: [code], cond: code }), lang = (maybe) => ({ extra: { groups: [{ name: "제2외국어", maybe }] } });
const make = (id, college, unit, ...rows) => ({ program: { id, college, unit }, version: version(...rows) });
const all = ["single", "parallel"], ids = (p) => p.version.requirements.map((r) => r.id);
const A = make("a", "가대학", "가학과", row("core", all), row("ge", all, { type: "ge", ...lang([tongue("A1")]) }), row("fresh", all, { college: "in" }), row("guest", ["double", "chosen"], { type: "ge", college: "out", ...lang([tongue("A1")]) }),
  row("both", [...all, "double"], { type: "ge" }));
const B = make("b", "가대학", "나학과", row("core", [...all, "double"]), row("ge", all, { type: "ge", ...lang([tongue("B1")]) }), row("guest", ["double"], { college: "out" }), row("inside", ["double"], { college: "in" }));
const plain = make("c", "나대학", "다학과", row("core", [...all, "double", "minor"]), row("ge", all, { type: "ge" }));
const role = (p, r, more = {}) => ({ ...p, role: r, ...more });
// 달라질 것이 없으면 그 판 그대로고, 같은 것을 또 부르면 같은 객체다
const [one] = fitPicks([role(plain, "single")]), pair = [role(plain, "parallel"), role(A, "double")];
assert.strictEqual(one.version, plain.version);
assert.strictEqual(fitPicks(pair)[1].version, fitPicks(pair)[1].version);
assert.deepStrictEqual(fitPicks([]), []);
assert.strictEqual(fitPicks([{ ...plain, version: null }])[0].version, null);
// 복수전공: 주전공이 같은 단과대학인가
assert.deepStrictEqual(ids(fitPicks([role(plain, "parallel"), role(B, "double")])[1]), ["core", "ge", "guest"]);
assert.deepStrictEqual(ids(fitPicks([role(A, "parallel"), role(B, "double")])[1]), ["core", "ge", "inside"]);
// 자유전공학부, 첨단융합학부, 연합전공은 한 단과대학 이름을 같이 쓴다: 학부로 가른다
const shared = "학부대학·첨단융합학부", X = make("x", shared, "자유전공학부", row("core", all)), Y = make("y", shared, "첨단융합학부", row("core", ["double"]), row("in", ["double"], { college: "in" }), row("out", ["double"], { college: "out" }));
assert.deepStrictEqual(ids(fitPicks([role(X, "parallel"), role(Y, "double")])[1]), ["core", "out"]);
assert.deepStrictEqual(ids(fitPicks([role({ ...Y }, "parallel"), role(Y, "double")])[1]), ["core", "in"]);
// 학과가 자유전공학부 학생만 다르게 보는 줄: 주전공으로 고르든 복수전공하든 free, 그 밖의 단과대학은 rest
const Z = make("z", "다대학", "라학과", row("core", [...all, "double"]), row("free", ["chosen"], { type: "ge", college: "free" }), row("rest", ["double"], { type: "ge", college: "rest" }), row("out", ["double", "chosen"], { type: "ge", college: "out" }));
const of = (...ps) => { const p = fitPicks(ps).at(-1); return p.version.requirements.filter((r) => r.applies_to.includes(p.role)).map((r) => r.id); };
assert.deepStrictEqual([of(role(X, "single"), role(Z, "single")), of(role(X, "parallel"), role(A, "parallel"), role(Z, "double")), of(role(A, "parallel"), role(Z, "double")), of(role({ ...Z }, "parallel"), role(Z, "double"))],
  [["core", "free", "out"], ["core", "free", "out"], ["core", "rest", "out"], ["core"]]);
// 고른 주전공: chosen 이 있는 줄은 주전공의 줄이 되고, 신입생 줄과 학과의 교양은 빠진다. 복수전공생에게도 걸리는 교양(both)은 남는다
const [main, chosen] = fitPicks([role(X, "single"), role(A, "single", { own: A.version })]);
assert.deepStrictEqual([ids(main), ids(chosen), chosen.own], [["core"], ["core", "guest", "both"], chosen.version]);
assert.deepStrictEqual(chosen.version.requirements[1].applies_to, ["double", "chosen", "single", "parallel"]);
assert.deepStrictEqual([main.role, chosen.role], ["single", "single"]);
// 둘을 고르면 모두 다른 전공과 함께 이수하는 학점, 복수전공이 하나 더 있어도 그 역할은 그대로
assert.deepStrictEqual(fitPicks([role(X, "single"), role(A, "single"), role(B, "single"), role(plain, "double")]).map((p) => p.role), ["parallel", "parallel", "parallel", "double"]);
// 주전공끼리 전공학점을 겹쳐 인정하지 않는 단과대학(apart): 고른 주전공에만 붙는다
const L = make("l", shared, "자유전공학부", row("rule", all, { type: "rule", apart: ["가대학"] })), marks = (...ps) => fitPicks(ps).map((p) => p.apart || null);
assert.deepStrictEqual(marks(role(L, "single"), role(A, "single"), role(B, "single"), role(plain, "single")), [null, "가대학", "가대학", null]);
assert.deepStrictEqual([marks(role(L, "parallel"), role(A, "parallel"), role(B, "double")), marks(role(A, "parallel"), role(B, "double"))], [[null, "가대학", null], [null, null]]);
// 언어: 부전공은 빼고 함께 고른 전공의 것까지 모은다. 자료의 판은 그대로다
const said = (p, i) => p.version.requirements.find((r) => r.extra).extra.groups[0].maybe.map((m) => m.codes[0]).join(" ");
assert.deepStrictEqual([[role(A, "single")], [role(A, "parallel"), role(B, "double")], [role(A, "parallel"), role(B, "minor")]].map((ps) => said(fitPicks(ps)[0])), ["A1", "A1 B1", "A1"]);
assert.strictEqual(said(A), "A1");
// 전공을 시작한 학기는 그 전공의 언어에만 붙는다
const when = (ps) => fitPicks(ps).map((p) => p.version.requirements.find((r) => r.extra).extra.groups[0].maybe.map((m) => `${m.codes[0]} ${m.before || "?"}`).join(", ")), two = [role(A, "parallel"), role(B, "double", { selectionTerm: "2025-1" })];
assert.deepStrictEqual(when(two), ["A1 ?, B1 2025-1", "A1 ?, B1 2025-1"]);
// 이미 거친 것을 또 넣어도 같다: 화면이 한 번 거르고 gradView 가 또 거른다
for (const ps of [pair, two, [role(X, "single"), role(A, "single", { own: A.version }), role(B, "single", { selectionTerm: "2025-2" })]]) {
  const once = fitPicks(ps), twice = fitPicks(once);
  assert.deepStrictEqual(twice, once);
  assert.ok(twice.every((p, i) => p.version === once[i].version));
}
console.log("ok");
"""


@node
def test_fit_picks_on_made_up_programs():
    run = subprocess.run(["node", "--input-type=module", "-e", FIT], cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
    assert run.returncode == 0 and run.stdout.strip() == "ok", run.stderr[-1800:]


SHARE = """
import * as R from "./web/js/requirements.js"; import { parseCourses, feasible } from "./web/js/engine.js";
const all = ["single", "parallel"], ok = { status: "확인", min_count: null, min_credits: null, courses: [] }, c = (code) => ({ code, name: `과목 ${code}`, credits: 3 });
const make = (id, more = []) => ({ id, college: "공과대학", unit: `${id}학과`, program: `${id}전공`, depts: [`${id}학과`], versions: [{ entry_years: [2025, 2025], credits: { grad: 130, single: 12, parallel: 12, double: 12 }, requirements: [
  { ...ok, id: "common", type: "major_choose", name: "공통", applies_to: [...all, "double"], text: "공통 1과목", min_count: 1, courses: [c("S1"), c("S2")] },
  { ...ok, id: "total", type: "other", name: "전공 학점", applies_to: [...all, "double"], text: "전공 12학점", min_credits: 12, sum: { of: "major" } }, ...more] }] });
const guests = (max, ...codes) => [{ ...ok, id: "guests", type: "rule", applies_to: [...all, "double"], text: `다른 학과 과목 ${max}학점`, accept: { max, parts: [{ courses: codes.map(c) }] } }];
const A = make("가", guests(3, "D1", "D2")), B = make("나", guests(6, "A9", "D1", "D2"));
const free = { id: "자유", college: "학부대학·첨단융합학부", unit: "자유전공학부(학부대학)", program: "자유전공학부", depts: ["자유전공학부"], versions: [{ entry_years: [2025, 2025], credits: { grad: 130 }, requirements: [
  { ...ok, id: "rule", type: "rule", applies_to: all, text: "공과대학 전공끼리는 중복 인정되지 않음", apart: ["공과대학"] }] }] };
const dept = (code) => ({ A: "가학과", B: "나학과", S: "공과대학", D: "라학과" })[code[0]];
const took = (codes) => codes.split(" ").map((code) => ({ code, name: `과목 ${code}`, credits: 3, cls: "전선", dept: dept(code), term: "2025-1", status: "taken" }));
const picksOf = (programs, role) => programs.map((program, i) => ({ program, version: program.versions[0], role: i && role ? role : "single", entryYear: 2025 }));
const seen = (codes, programs = [free, A, B], role = null) => {
  const v = R.gradView({ picks: picksOf(programs, role), records: took(codes), sameCourse: (x) => x });
  return Object.fromEntries(v.bundles.filter((b) => b.kind === "program" && b.id !== "자유").map((b) => { const r = Object.fromEntries(b.rows.map((x) => [x.id, x])), rule = b.rules.find((x) => x.accepted);
    return [b.id, { common: r.common.value.text, have: r.total.progress.have, value: r.total.value.text, away: r.total.sheet.courses.filter((x) => x.why).map((x) => `${x.code}:${x.why}`), listed: r.total.sheet.courses.length,
      ...(rule ? { guests: rule.accepted.taken.map((x) => x.code), over: rule.accepted.over.map((x) => `${x.code}:${x.why}`) } : {}) }]; }));
};
const sec = (code, i) => [code, `과목 ${code}`, dept(code), 3, "전선", "학사", [["001", "", "", [[i % 5, 540 + 90 * Math.floor(i / 5), 615 + 90 * Math.floor(i / 5), "1", ""]]]]];
const codes = ["S1", "S2", "A1", "A2", "A3", "A4", "A5", "B1", "B2", "B3", "B4", "B5"], book = parseCourses({ courses: codes.map(sec) });
const offers = R.offerTable({ years: [2021, 2026], courses: Object.fromEntries(codes.map((x) => [x, [1, "111111", "111111", "전선"]])) });
const plan = (programs, role = null) => {
  const v = R.gradView({ picks: picksOf(programs, role), records: [], sameCourse: (x) => x }), p = R.planRoadmap(v.plan, { from: "2027-1", to: "2028-2", entryYear: 2025, offers, basis: { 1: book, 2: book }, fits: (cs) => feasible(cs), cap: 18, total: 130, earned: 100, sameCourse: (x) => x, taken: [] });
  return { ok: p.ok, courses: p.terms.flatMap((t) => t.courses.map((x) => x.code)).sort().join(" ") };
};
console.log(JSON.stringify({ far: seen("S1 S2 A1 A2 A3 B1"), near: seen("S1 S2 A1 A2 B1 B2 B3"), lend: seen("A1 A2 A3 A4 A9 B1 B2 B3 S1"), keep: seen("A1 A2 A9 B1 B2 B3 B4"), freed: seen("A1 A2 A3 A4 D1 D2"), usual: seen("S1 S2 A1 B1", [A, B], "double"),
  tests: R.majorTests(took("S1 A1 B1"), R.fitPicks(picksOf([free, A, B]))).map((f) => took("S1 A1 B1").filter(f).map((x) => x.code).join(" ")), apart: plan([free, A, B]), shared: plan([A, B], "double") }));
"""


@node
def test_a_shared_course_goes_where_credits_are_short():
    """겹쳐 인정하지 않는 전공끼리(apart) 겹친 과목은 전공 학점이 더 모자란 쪽에 든다(어느 쪽인지는 학생이 정한다). 다른 쪽 전공 학점의 시트에는 '다른 전공으로 인정'(shared)으로 남고, 과목을 묻는 줄은 둘 다 채운다.
    인정 규칙으로 받는 과목도 같다. 로드맵은 겹친 과목의 학점을 한 전공에만 넣고 다른 전공을 과목 하나 더 채운다"""
    run = subprocess.run(["node", "--input-type=module", "-e", SHARE], cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
    assert run.returncode == 0, run.stderr[-1800:]
    got = json.loads(run.stdout)
    pair = lambda name, key: [got[name][pid][key] for pid in ("가", "나")]
    assert pair("far", "have") == [9, 9] and pair("far", "away") == [["S1:shared", "S2:shared"], []] and pair("far", "common") == ["충족", "충족"] and pair("far", "listed") == [5, 3]
    assert pair("near", "value") == ["충족", "3학점 남음"] and pair("near", "away") == [[], ["S1:shared", "S2:shared"]]
    # 가학과의 A9: 나학과가 다른 학과 과목으로 3학점까지 인정한다. 가학과가 넉넉하면 나학과에, 나학과가 다 찼으면 가학과에 든다
    assert got["lend"]["나"]["guests"] == ["A9"] and pair("lend", "value") == ["충족", "충족"] and got["lend"]["가"]["away"] == ["A9:shared"]
    assert (got["keep"]["나"]["guests"], got["keep"]["나"]["over"], got["keep"]["가"]["have"]) == ([], ["A9:shared"], 9)
    # 라학과의 D1 과 D2 를 가학과는 3학점까지, 나학과는 6학점까지 인정한다. 둘 다 인정한 D1 이 나학과로 가서 가학과의 한도에 자리가 나도 나학과가 인정한 D2 를 가져오지 않는다
    assert (got["freed"]["가"]["guests"], got["freed"]["가"]["over"], got["freed"]["나"]["guests"], pair("freed", "have")) == ([], ["D1:shared", "D2:shared"], ["D1", "D2"], [12, 6])
    assert pair("usual", "have") == [9, 9] and pair("usual", "away") == [[], []]
    assert got["tests"] == ["", "S1 A1", "B1"]
    assert got["apart"]["ok"] and got["shared"]["ok"] and (len(got["apart"]["courses"].split()), len(got["shared"]["courses"].split())) == (8, 7)


# ---------------------------------------------------------------- 로드맵

PLAN = """
import * as R from "./web/js/requirements.js"; import { parseCourses, feasible } from "./web/js/engine.js";
const all = ["single", "parallel"], ok = { status: "확인", min_count: null, min_credits: null, courses: [] };
const areas = { areas: { "F2.": { name: "외국어", courses: [["F2.1", "초급가어 1"], ["F2.2", "초급나어 1"], ["F2.3", "초급다어 1"]].map(([code, name]) => ({ code, name, credits: 3 })) },
  "F1.": { name: "영어", courses: [{ code: "F1.1", name: "대학영어 1", credits: 3 }] }, "K1.": { name: "예술", courses: ["1", "2", "3", "4"].map((n) => ({ code: `K1.${n}`, name: `교양 ${n}`, credits: 3 })) } } };
const group = (prefixes, more = {}) => ({ groups: [{ name: prefixes[0] === "K1." ? "예술" : "외국어", prefixes, area: true, ...more }] });
const taught = (id, n, more = {}) => ({ ...ok, id, type: "other", name: "외국어 진행 강좌", text: `외국어 진행 강좌 ${n}과목`, foreign: { lang: "any", min_count: n }, ...more });
const main = { id: "m", college: "가대학", unit: "가학과", program: "가전공", depts: ["가학과"], versions: [{ entry_years: [2025, 2025], credits: { grad: 130 }, requirements: [
  { ...ok, id: "lang", type: "ge", name: "외국어", applies_to: all, text: "외국어 1과목", min_count: 1, extra: group(["F1.", "F2."]) },
  { ...ok, id: "art", type: "ge", name: "예술", applies_to: all, text: "예술 2과목", min_count: 2, extra: group(["K1."]) }, taught("taught", 2, { applies_to: all })] }] };
const guest = (id, dept, own = null, asked = true) => ({ id, college: "나대학", unit: dept, program: dept, depts: [dept], versions: [{ entry_years: [2025, 2025], credits: { grad: 130 }, requirements: [
  { ...ok, id: "one", type: "ge", name: "원전읽기", applies_to: ["double", "chosen"], college: "out", text: "원전읽기 1과목", min_count: 1, courses: [{ code: "C1", name: "원전읽기 1", credits: 1 }, { code: "C2", name: "원전읽기 2", credits: 1 }] },
  { ...ok, id: "second", type: "ge", name: "제2외국어", applies_to: ["double", "chosen"], college: "out", text: "제2외국어 1과목", min_count: 1, extra: group(["F2."], { maybe: own ? [{ codes: [own], cond: "제 전공 언어예요." }] : [] }) },
  ...(own && asked ? [{ ...ok, id: "own", type: "major_required", name: "지정 교양", applies_to: ["double"], text: "지정 교양 1과목", min_count: 1, courses: [{ code: own, name: "초급가어 1", credits: 3 }] }] : []),
  taught("guest-taught", 3, { applies_to: ["double"], college: "out" })] }] });
const sec = (id, name, credit, day) => [id, name, "기초", credit, "교양", "학사", [["001", "", "", [[day, 540, 615, "1", ""]]]]];
const book = parseCourses({ courses: [sec("F1.1", "대학영어 1", 3, 0), sec("F2.1", "초급가어 1", 3, 1), sec("F2.2", "초급나어 1", 3, 2), sec("F2.3", "초급다어 1", 3, 3), sec("C1", "원전읽기 1", 1, 4), sec("C2", "원전읽기 2", 1, 4),
  ...["1", "2", "3", "4"].map((n) => sec(`K1.${n}`, `교양 ${n}`, 3, Number(n)))] });
const offers = R.offerTable({ years: [2021, 2026], courses: Object.fromEntries(["F1.1", "F2.1", "F2.2", "F2.3", "C1", "C2", "K1.1", "K1.2", "K1.3", "K1.4"].map((c) => [c, [1, "111111", "111111", "교양"]])) });
const seen = (programs, taughtIn, earned) => {
  const picks = programs.map((program, i) => ({ program, version: program.versions[0], role: i ? "double" : "parallel", entryYear: 2025 })), same = R.buildSameCourse({ rows: [] }, programs);
  const lectureLang = { terms: { "2026-1": taughtIn, "2026-2": taughtIn } }, v = R.gradView({ picks, records: [], sameCourse: same, areas: areas.areas ? areas : { areas }, lectureLang });
  const p = R.planRoadmap(v.plan, { from: "2027-1", to: "2028-2", entryYear: 2025, offers, basis: { 1: book, 2: book }, fits: (cs) => feasible(cs), cap: 18, total: 130, earned, sameCourse: same, taken: v.taken, lectureLang });
  const slots = p.terms.flatMap((t) => t.slots);
  return { ok: p.ok, slots: slots.filter((s) => s.kind === "ge").flatMap((s) => Array(s.count || 1).fill(s.name)).sort(), courses: p.terms.flatMap((t) => t.courses.map((c) => c.name)).sort(), free: slots.filter((s) => s.kind === "free").reduce((n, s) => n + s.credits, 0),
    marked: slots.filter((s) => s.foreign).map((s) => `${s.program}:${s.count}`), short: p.foreignLeft.map((f) => `${f.program}:${f.left}`), notes: p.notes.map((n) => `${n.program}|${n.row}`) };
};
const some = { "F1.1": "001", "K1.1": "001", "K1.2": "001", "F2.1": "001" }, two = [main, guest("a", "나학과"), guest("b", "다학과")];
const but = { ...main, versions: [{ ...main.versions[0], requirements: main.versions[0].requirements.map((r) => (r.id === "lang" ? { ...r, extra: { ...r.extra, not_counted: [{ code: "F2.3", name: "초급다어 1" }] } } : r)) }] };
console.log(JSON.stringify({ one: seen(two.slice(0, 2), some, 90), two: seen(two, some, 90), tight: seen(two.slice(0, 2), some, 121), none: seen(two.slice(0, 2), { "F1.1": "001" }, 121),
  own: seen([main, guest("a", "나학과", "F2.1")], some, 90), mine: seen([main, guest("a", "나학과", "F2.1", false)], some, 121), but: seen([but, two[1]], some, 90) }));
"""


@node
def test_majors_share_their_places_in_the_roadmap():
    """한 과목이 여러 전공의 같은 요건을 함께 채우니 로드맵도 자리를 하나만 둔다: 제2외국어 자리 하나가 주전공의 외국어와 두 복수전공의 제2외국어를, 외국어로 진행하는 일반선택 자리 셋이 세 전공의 줄을 채운다.
    일반선택 자리가 없으면 교양 자리에서 고를 외국어 진행 과목이 그만큼 있을 때 못 채우는 요건으로 세지 않고, 어느 과목일지는 따로 확인할 요건으로 알린다"""
    run = subprocess.run(["node", "--input-type=module", "-e", PLAN], cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
    assert run.returncode == 0, run.stderr[-1800:]
    got = json.loads(run.stdout)
    for one in (got["one"], got["two"]):
        assert one["ok"] and one["slots"] == ["예술", "예술", "원전읽기", "제2외국어"] and one["short"] == [] and one["notes"] == []
        assert sum(int(x.split(":")[1]) for x in one["marked"]) == 3
    assert got["tight"]["ok"] and got["tight"]["free"] == 0 and got["tight"]["short"] == [] and got["tight"]["notes"] == ["m|taught", "a|guest-taught"]
    assert not got["none"]["ok"] and got["none"]["short"] and "a|guest-taught" in got["none"]["notes"]
    # 제 전공 언어인 초급가어 1 은 주전공의 외국어는 채우지만 제2외국어는 아니다. 주전공의 외국어가 세지 않는 과목이 제2외국어의 목록에 있으면 어느 과목을 고를지 몰라 자리를 따로 둔다
    assert got["own"]["ok"] and "초급가어 1" in got["own"]["courses"] and got["own"]["slots"] == ["예술", "예술", "원전읽기", "제2외국어"]
    assert not got["mine"]["ok"] and got["mine"]["short"] == ["a:3"]  # 제2외국어 자리에서 외국어로 진행하는 초급가어 1 을 고를 수 없다
    assert got["but"]["ok"] and got["but"]["slots"] == ["예술", "예술", "외국어", "원전읽기", "제2외국어"]
