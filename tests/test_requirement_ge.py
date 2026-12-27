"""교양 요건을 학부대학이 해마다 내는 '대학별 교양 이수규정' 책자와 맞춘 것(update236): scripts/requirement_ge.py 가 넣고 고친 줄과, 그 줄을 세는 앱 엔진(web/js/requirements.js).
로드맵이 놓는 교양 학점이 판의 교양 학점과 같은지는 test_roadmap.py 가 모든 과정에서 본다"""

import copy
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "tests"))
import requirement_ge as ge  # noqa: E402
import requirements_lists as rl  # noqa: E402
from test_requirements import _run, load, node, programs  # noqa: E402
from test_requirements_counts import NAMES, row_of, took  # noqa: E402

PROGS = programs()
SOCIAL = {"정치학전공", "외교학전공", "경제학부", "사회학과", "인류학과", "심리학과", "지리학과", "사회복지학과", "언론정보학과"}


def cohorts(prog):
    """과정의 (판, 입학 연도, 그 학번이 보는 교양 줄). 전공 진입 연도로 고르는 판은 그보다 앞에 입학한 학번도 본다"""
    first, last = prog.get("exists_for") or (2019, 2026)
    for v in prog["versions"]:
        lo, hi = ge.seen(v)
        for year in range(max(lo, first), min(hi, last) + 1):
            yield v, year, [r for r in v["requirements"] if r["type"] == "ge" and not (r.get("entry_years") and not r["entry_years"][0] <= year <= r["entry_years"][1])]


def ask(pid, rid, *codes, year, kind="rows"):
    """그 번호들만 들었을 때의 줄 하나. 번호 뒤에 :학점(없으면 3). kind 가 view 면 영역 과목 표까지 쓰는 화면의 줄 모두"""
    records = took(*((x.split(":")[0], int(x.split(":")[1]) if ":" in x else 3) for x in codes), cls="교양")
    return ({"kind": "rows", "program": pid, "entryYear": year, "role": "single", "ids": [rid], "records": records} if kind == "rows"
            else {"kind": "view", "picks": [{"program": pid, "role": "single", "entryYear": year}], "records": records})


# ---------------------------------------------------------------- 자료

def test_every_cohort_sees_one_table():
    """주전공 과정의 모든 학번이 교양 표를 한 벌만 본다: 교양 학점 줄이 하나, 옛 교양(학문의 세계)과 새 교양(지성의 열쇠)은 섞이지 않고, 학번마다 나눈 줄은 그 가운데 하나.
    사회과학대학과 농업생명과학대학의 2024학번까지는 교양 학점 말고 아무 줄도 없었다"""
    bare, late = set(), set()
    for pid, prog in PROGS.items():
        for v, year, rows in cohorts(prog) if prog["kind"] == "major" else ():
            if not rows:
                bare.add(prog["program"])
                continue
            text = " ".join(r["text"] for r in rows)
            old, new = "학문의 세계" in text, "지성의 열쇠" in text
            if pid == NAMES["공과대학 광역(1학년 1학기)"]:  # 1학년 1학기에 들을 과목만 정한 표
                assert not old and not new
            else:
                assert old != new, (pid, year)
                if new != (year >= 2025):
                    late.add((prog["program"], new))
            whole = [r for r in rows if (r.get("sum") or {}).get("of") == "ge" and not r["sum"].get("after")]
            assert len(whole) == 1 and whole[0]["status"] == "확인", (pid, year)
            names = [re.sub(r"-20\d\d$", "", r["id"]) for r in rows]
            assert len(set(names)) == len(names), (pid, year, names)
    assert late == {("융합학습과학전공", True)}  # 2026학년도에 생겨 '입학년도와 관계없이' 한 표
    assert bare == {"혁신공유학부 교과인증과정(학부)", "수의학과(본과 4년)", "의학과(본과 4년)"}


def test_book_tables_are_counted():
    """책자에서 옮긴 줄은 모두 확인된 줄이고 앱이 셀 수 있다. 2019~2020학번의 외국어 4~6학점은 자유 선택 줄이 그만큼 늘어난다고 적는다"""
    seen = set()
    for pid, prog in PROGS.items():
        table = ge.BLOCKS.get(prog.get("ge_key"))
        if prog["kind"] != "major" or not table:
            continue
        for v, year, rows in cohorts(prog):
            mine = [r for r in rows if re.fullmatch(table[1], r["id"]) or r["id"].startswith(re.match(r".*?-ge(?:-soc|-cals-\w+)?", r["id"]).group(0))]
            assert all(r["status"] == "확인" and (rl.countable(r) or r.get("sum")) for r in mine), (pid, year)
            if prog["ge_key"] == "사회과학대학":
                assert len(rows) >= 5, (pid, year)
                seen.add(prog["program"])
            by = {re.sub(r"-20\d\d$", "", r["id"]).rsplit("-", 1)[-1]: r for r in rows}
            if year <= 2024 and "free" in by:
                assert (ge.MORE in by["free"]["text"]) == (year <= 2020) == ("4~6학점" in by["foreign"]["text"]), (pid, year)
    assert seen == SOCIAL
    assert row_of("animal-biotech", "ge-cals-natural-old-math", 2022)["name"] == "수량적 분석과 추론"
    teps = {y: r["text"] for v, y, rows in cohorts(PROGS[NAMES["경제학부"]]) for r in rows if "외국어 2개" in r["text"]}
    assert [("452점" in teps[y], "4~6학점" in teps[y]) for y in (2020, 2022, 2023)] == [(True, True), (True, False), (False, False)]


def test_facts_from_the_books_are_in_the_data():
    """표에 적은 글이 그 학번의 과정 파일에 있다. 2025, 2026학년도 책자가 정한 것은 그 학번에만"""
    for pid, table in ge.FIXES.items():
        for rid, facts in table["rows"].items():
            for fact in facts if isinstance(facts, list) else [facts]:
                lo, hi = fact.get("years") or (2019, 2026)
                rows = [r for v, year, rows in cohorts(PROGS[pid]) for r in rows if lo <= year <= hi and re.sub(r"-20\d\d$", "", r["id"]) == rid]
                assert rows and all(r["status"] == fact.get("status", "확인") for r in rows), (pid, rid)
                if "text" in fact:
                    assert {r["text"] for r in rows} == {fact["text"]}, (pid, rid)
    for pattern, fact in ge.ROWS:
        rows = [r for prog in PROGS.values() for v, year, rows in cohorts(prog) for r in rows if re.fullmatch(pattern, r["id"]) and fact["years"][0] <= year <= fact["years"][1]]
        assert len({r["id"] for r in rows}) == 7 and all(r["status"] == "확인" and r["min_credits"] == 24 for r in rows), pattern


def test_recommended_course_sits_inside_the_world_row():
    """사범대학의 '권장과목 1과목 필수'는 학문의 세계 12학점 안에서 채운다. 줄이 따로면 로드맵이 한 과목을 더 놓는다. 교육학, 국어, 윤리, 체육교육과는 해당 없음"""
    has, none = set(), set()
    for prog in PROGS.values():
        for v in prog["versions"]:
            assert not any(r["id"].endswith("-geold-reco") for r in v["requirements"]), prog["program"]
            for r in v["requirements"]:
                if r["id"].endswith("-geold-world"):
                    (has if any(g.get("also") and g["name"] == "권장과목" for g in r["extra"]["groups"]) else none).add(prog["program"])
    assert none == {"교육학과", "국어교육과", "윤리교육과", "체육교육과"} and len(has) == 11 and not has & none


# ---------------------------------------------------------------- 표를 옮기는 법

def test_book_source_links():
    """한 해면 그 해 PDF 와 쪽, 여러 해면 책자가 걸린 쪽과 해마다의 쪽(같은 쪽은 묶는다)"""
    one, many = ge.book("간호대학", 2022), ge.book("간호대학", 2019, 2024)
    assert one["title"] == "학부대학, 2022학년도 대학별 교양 이수규정" and one["url"].endswith("/liberaledu_2022.pdf") and one["locator"] == "PDF p.5 □ 간호대학"
    assert many["title"] == "학부대학, 2019~2024학년도 대학별 교양 이수규정" and many["url"] == ge.LISTED
    assert many["locator"] == "□ 간호대학(PDF 쪽: 2019~2021학년도 4, 2022학년도 5, 2023~2024학년도 6)"
    assert set(ge.FILES) == set(range(2019, 2025)) and all(len(pages) == 6 for pages in ge.PAGES.values())


def test_rows_split_by_cohort():
    """학번마다 글이 다른 줄: 판에 드는 만큼만 두고, 판의 학번을 다 덮지 않는 줄에만 입학 연도를 단다"""
    base, src = {"id": "f", "text": "", "src": [], "entry_years": [2019, 2020]}, lambda years: [f"s{years[0]}"]
    lay = lambda years, basis="입학 연도": [(r["id"], r.get("entry_years"), "4~6" in r["text"], r["src"]) for r in ge.laid({"entry_years": list(years), "basis": basis}, copy.deepcopy(base), ge.FOREIGN, src)]
    assert lay((2019, 2020)) == [("f", None, True, ["s2019"])] and lay((2023, 2024)) == [("f", None, False, ["s2021"])]
    assert lay((2020, 2022)) == [("f", [2020, 2020], True, ["s2019"]), ("f-2021", [2021, 2022], False, ["s2021"])]
    assert lay((2021, 2023), "전공 진입 연도") == [("f", [2019, 2020], True, ["s2019"]), ("f-2021", [2021, 2023], False, ["s2021"])]  # 2019학번이 2021년에 진입했다
    assert lay((2025, 2026)) == []


# ---------------------------------------------------------------- 세는 법

@node
def test_old_tables_count(tmp_path):
    """옛 교양 표를 새 번호로 들어도 센다: 수학 한 짝, 실험까지 함께인 과학 2과목, 네 묶음의 학문의 세계, 학문의 기초로 대신하는 한 영역"""
    natural, human = "animal-biotech", NAMES["농업·자원경제학전공"]
    math = lambda *codes: ask(natural, "ge-cals-natural-old-math", *codes, year=2022)
    nature = lambda *codes: ask(human, "ge-cals-humanities-old-nature", *codes, year=2021)
    world = lambda pid, rid, year, *codes: ask(pid, rid, *codes, year=year)
    got = [next(iter(x.values())) for x in _run(tmp_path, [
        math("F31.104:2", "F31.104L:1", "F31.105:2", "F31.105L:1"), math("F31.104:2", "F31.104L:1"),
        ask(natural, "ge-cals-natural-old-science", "034.007", "034.011:1", "F34.106", "F34.103L:1", year=2020), ask(natural, "ge-cals-natural-old-science", "034.007", "034.029", "034.033:1", year=2020),
        world(natural, "ge-cals-natural-old-world", 2022, "041.001", "043.001", "044.001", "045.001"), world(natural, "ge-cals-natural-old-world", 2022, "041.001", "042.001", "043.001", "044.001"),
        nature("046.001", "047.001"), nature("046.001", "033.001"), nature("046.001", "046.002"),
        world(NAMES["산업공학과"], "ie-ge-world", 2022, "041.001", "046.001", "047.001", "047.002"), world(NAMES["산업공학과"], "ie-ge-world", 2024, "041.001", "046.001", "047.001", "047.002"),
        world(NAMES["영어교육과"], "edu-eng-geold-world", 2022, "041.001", "043.065", "044.001", "046.001")])]
    pair, half, labs, lab_missing, four, twice, both, replaced, same_area, three, need4, star = got
    assert pair["state"] == "met" and half["value"] == "2과목 남음"
    assert labs["state"] == "met" and lab_missing["value"] == "1과목 남음"  # 물리학실험이 빠졌다
    assert four["state"] == "met" and twice["value"] == "3학점 남음"  # 언어와 문학, 문화와 예술은 한 묶음이라 인간과 사회가 남았다
    assert both["state"] == replaced["state"] == "met" and same_area["value"] == "1영역 남음"
    assert three["state"] == "met" and need4["value"] == "1영역 남음"  # 2024학번부터 4개 영역
    assert star["state"] == "remaining" and "권장과목" in star["summary"]


@node
def test_limits_that_may_be_lower(tmp_path):
    """기준이 낮아질 수 있는 줄은 낮은 기준까지는 '남음', 그 뒤로는 학생이 확인한다: 진단평가로 면제받은 자연과학대학 2026학번(24학점, 최소 8학점),
    책자(4개 영역)와 졸업기준(3개 영역)이 다른 경영대학 2022학번까지"""
    area = lambda year, *codes: ask("life-sciences", "bio-ge-msc-area", *codes, year=year)
    world = lambda year, *codes: ask(NAMES["경영학과"], "biz-ge-world", *codes, year=year)
    math = ("F31.104:2", "F31.104L:1", "F31.105:2", "F31.105L:1")
    rows = _run(tmp_path, [area(2026, *math), area(2026, *math, "F35.103"), area(2025, *math, "F35.103"), area(2026, *(f"F31.{n}" for n in range(301, 309))),
                           world(2022, "041.001", "042.001", "046.001", "046.002"), world(2022, "041.001", "042.001", "046.001"), world(2022, "041.001", "042.001", "043.001", "044.001"),
                           world(2022, "041.001", "042.001", "043.001", "046.001"), world(2023, "041.001", "042.001", "046.001", "046.002")])
    seen = _run(tmp_path, [ask("life-sciences", None, *math, "F35.103", year=2026, kind="view"), ask(NAMES["경영학과"], None, "041.001", "042.001", "046.001", "046.002", year=2020, kind="view")])
    assert [seen[i]["bundles"][0]["rows"][rid]["because"] for i, rid in enumerate(("bio-ge-msc-area", "biz-ge-world"))] == [
        rl.EXEMPTED.format(8), "학부대학 교양 이수규정에는 4개, 경영대학 졸업기준에는 3개 영역 이상으로 적혀 있어요."]
    six, nine, last_year, full, three, few, no_nature, four, after = [next(iter(x.values())) for x in rows]
    assert six["value"] == "18학점 남음" and nine["state"] == "check" and nine["progress"] == {"have": 9, "need": 24, "unit": "학점"}
    assert last_year["value"] == "15학점 남음" and full["state"] == "met"  # 2025학번에는 면제가 없다
    assert three["state"] == "check" and few["state"] == "remaining" and four["state"] == "met" and after["value"] == "1영역 남음"
    assert no_nature["state"] == "remaining"  # 영역이 넷이어도 자연과 기술, 생명과 환경이 없으면


MOVED = {"C20.134": "E11.211", "C40.117": "E11.212", "C30.102": "E11.213", "C30.140": "E11.214", "C40.112": "E11.215", "C40.109": "E11.216"}


def test_moved_courses_have_their_years():
    """2026학년도에 지성의 열쇠에서 지성의 확장으로 옮긴 여섯 과목(update282). 과목 표에서 옛 번호는 2025학번까지, 새 번호는 2026학번부터의 것이다. 대응표에 그런 과목이 늘면 표도 같이 는다"""
    pairs = [(r["2025"]["code"], r["2026"]["code"]) for r in load("course_map.json")["rows"] if "2025" in r and "2026" in r]
    assert {a: b for a, b in pairs if a.split(".")[0] != b.split(".")[0]} == MOVED
    table = {c["code"]: c for a in load("ge_areas.json")["areas"].values() for c in a["courses"]}
    assert {k: c["until"] for k, c in table.items() if "until" in c} == dict.fromkeys(MOVED, 2025)
    assert {k: c["since"] for k, c in table.items() if "since" in c} == dict.fromkeys(MOVED.values(), 2026)


def test_every_number_of_a_course_has_its_credits():
    """열린 적이 없는 번호는 편람에 학점이 없다. 같은 과목의 다른 번호에 있으면 그 학점을 쓴다(update281): 자아탐색과 자아실현은 2025학번의 번호로 열린 적이 없어서 요건 시트에 학점 없이 나왔다"""
    table = {c["code"]: c for a in load("ge_areas.json")["areas"].values() for c in a["courses"]}
    for row in load("course_map.json")["rows"]:
        known = {"credits" in table[row[y]["code"]] for y in ("2024", "2025", "2026") if y in row and row[y]["code"] in table}
        assert len(known) < 2, row
    assert table["C20.134"]["credits"] == table["E11.211"]["credits"] == 3 and sum("credits" not in c for c in table.values()) < 10


@node
def test_moved_courses_count_in_the_area_of_the_entry_year(tmp_path):
    """영역은 입학 연도 규정으로 판정한다(2026-2 기초교양 수강편람): 공공행정의 이해는 2025학번에게 지성의 열쇠, 2026학번에게 지성의 확장이다. 어느 해의 번호로 수강했어도 같고 두 영역에 다 세지 않는다.
    과목 표 없이 번호로만 셀 때(로드맵)도 같다. 시트의 목록에도 제 학번의 영역에만 나온다. 전에는 2026학번이 이 과목을 들으면 지성의 열쇠의 한 영역이 채워진 것으로 보였다"""
    pid = NAMES["국어국문학과"]
    look = lambda year, *codes, areas=True: {**ask(pid, None, *codes, year=year, kind="view"), **({} if areas else {"areas": False})}
    asks = [look(year, code, areas=areas) for year in (2025, 2026) for code in ("C30.102", "E11.213") for areas in (True, False)]
    *took_one, none25, none26, old = [x["bundles"][0]["rows"] for x in _run(tmp_path, [*asks, look(2025), look(2026), look(2024, "E11.213")])]
    parts = lambda rows: [[text for _, text in rows[rid]["groups"]] for rid in ("hum-ge25-keys", "hum-ge25-expansion")]  # 영역마다 센 것
    empty = parts(none25)
    assert empty == parts(none26)
    for i, rows in enumerate(took_one):
        counted = [a != b for a, b in zip(parts(rows), empty)]
        assert counted == ([True, False] if i < 4 else [False, True]), (i, parts(rows))
    listed = lambda rows, rid: {c for g in rows[rid]["groupCourses"] for c in g}
    for rows, year in ((none25, 2025), (none26, 2026)):
        keys, more = listed(rows, "hum-ge25-keys"), listed(rows, "hum-ge25-expansion")
        assert (set(MOVED) <= keys, bool(set(MOVED.values()) & more)) == ((True, False) if year == 2025 else (False, True)), year
        assert not (set(MOVED) | set(MOVED.values())) & (more if year == 2025 else keys)
    assert old["hum-ge-world"]["groups"][3] == ["정치와 경제", "1과목"]  # 2024학번까지는 옛 번호의 영역
    # 융합학습과학전공은 학번과 상관없이 2026학년도 표라, 먼저 입학한 학생에게도 지성의 열쇠가 아니다
    assert {pid for pid, prog in PROGS.items() for v in prog["versions"] if "ge_year" in v} == {NAMES["융합학습과학전공"]} == set(ge.TABLE_YEAR)
    asks = [{**ask(NAMES["융합학습과학전공"], None, *codes, year=2024, kind="view"), "areas": areas} for codes in ((), ("E11.213",), ("C30.103",)) for areas in (True, False)]
    none, bare, moved, moved_bare, other, other_bare = [x["bundles"][0]["rows"]["edu-lsci-ge-keys"] for x in _run(tmp_path, asks)]
    assert none["groups"] == moved["groups"] and bare["groups"] == moved_bare["groups"] and other["groups"] != none["groups"] and other_bare["groups"] != bare["groups"]
    assert not {c for g in none["groupCourses"] for c in g} & (set(MOVED) | set(MOVED.values()))


@node
def test_a_course_is_found_by_any_of_its_numbers(tmp_path):
    """소그룹 고전원전읽기 1 은 003.087A, 054.008, E52.103 이 한 과목이라 대표 번호가 어느 영역의 것도 아니다. 과목 표가 없어도 옛 번호로 선택교양에 센다(전에는 로드맵이 다시 셀 때 이 학점이 빠졌다)"""
    pid = NAMES["국어국문학과"]
    asks = [{**ask(pid, None, "E52.103:1", year=2023, kind="view"), "areas": areas} for areas in (True, False)]
    with_table, bare = [x["bundles"][0]["rows"]["hum-ge-select"]["value"] for x in _run(tmp_path, asks)]
    assert with_table == bare == "1학점 남음"


@node
def test_sheet_names_the_cohorts_of_the_row(tmp_path):
    """시트 윗줄의 규정 이름은 그 줄의 학번이다. 한 판 안에서 학번마다 다른 줄은 제 학번, 나머지는 판의 학번"""
    early, late = [x["bundles"][0]["rows"] for x in _run(tmp_path, [ask(NAMES["경제학부"], None, year=y, kind="view") for y in (2020, 2022)])]
    assert early["econ-ge-soc-old-free"]["meta"] == "공통 · 2019~2020학번 규정" and late["econ-ge-soc-old-free-2021"]["meta"] == "공통 · 2021~2024학번 규정"
    assert early["econ-ge-soc-old-world"]["meta"] == late["econ-ge-soc-old-world"]["meta"] == "공통 · 2019~2024학번 규정"


@node
def test_one_table_for_every_cohort(tmp_path):
    """융합학습과학전공은 어느 학번이든 2026학년도 교양이다. 전에 옛 번호로 들은 교양도 그 영역에 센다. 예술과 체육 2학점은 남은 학점이 큰 쪽(2학점)으로 보인다"""
    pid = NAMES["융합학습과학전공"]
    looks = [("msc", "L0442.000100:2", "L0442.000200:1", "034.029"), ("keys", "041.046", "043.065"), ("lang", "L0441.001500", "L0441.001300"),
             ("pe",), ("pe", "051.029:1"), ("pe", "E41.101:2"), ("pe", "E41.101:2", "051.029:1")]
    got = _run(tmp_path, [ask(pid, None, *codes, year=2023, kind="view") for _, *codes in looks])
    values = [x["bundles"][0]["rows"][f"edu-lsci-ge-{rid}"]["value"] for (rid, *_), x in zip(looks, got)]
    assert values == ["충족", "1영역 남음", "충족", "2학점 남음", "1학점 남음", "1학점 남음", "충족"]
