"""전공 학점을 공식 자료로 확인하는 것(update234, scripts/official_credits.py): 본부 교과과정 해설의 표에서 찾는 법, 판이 없는 해, 학과 글에서 읽은 학점, 판 나누기, 레포 자료와 맞는지"""

import copy
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "tests"))
import official_credits as oc  # noqa: E402
import requirements_lists as rl  # noqa: E402
from test_requirements import programs  # noqa: E402

PROGS = programs()
NAMES = {p["program"]: p for p in PROGS.values()}

# 짝수 해 학번에서 그해 해설과 다른 판 학점(과정, 역할 → {학번: 학점}). 학과가 올린 그 학년도의 이수규정이나 내규가 해설과 다른 것뿐이다
DIFFERENT = {
    ("건설환경도시공학부", "double"): {2022: 40, 2024: 40},
    ("공예과 금속공예전공", "double"): {2020: 57}, ("공예과 도자공예전공", "double"): {2020: 57},  # 해설 2022년 판 비고: 2017학년도 1학기 이수자부터
    ("고고학전공", "minor"): {2020: 24, 2022: 24, 2024: 24}, ("미술사학전공", "minor"): {2020: 24, 2022: 24, 2024: 24},  # 학과 졸업이수규정
    ("교육학과", "single"): {2020: 62}, ("교육학과", "parallel"): {2020: 62},
    ("국어교육과", "minor"): {2020: 34, 2022: 34, 2024: 34},  # 학과 선발 계획(2023-09): 필수 12학점에 학과 과목 22학점
    ("노어노문학과", "double"): {2020: 42, 2022: 42, 2024: 42},  # 자료끼리 다르다('충돌')
    ("동양화과", "single"): {2020: 70}, ("동양화과", "parallel"): {2020: 62},
    ("바이오시스템공학전공", "double"): {2022: 41, 2024: 41}, ("바이오시스템공학전공", "minor"): {2022: 22, 2024: 22},
    ("산업인력개발학전공", "single"): {2020: 50}, ("산업인력개발학전공", "parallel"): {2020: 50}, ("산업인력개발학전공", "double"): {2020: 41},
    ("수의예과(예과 2년)", "single"): {2024: 26}, ("수의예과(예과 2년)", "parallel"): {2024: 26},
    ("응용생물학전공", "single"): {2024: 53}, ("응용생물학전공", "parallel"): {2024: 53}, ("응용생물학전공", "double"): {2024: 39},
    ("지역시스템공학전공", "single"): {2020: 68, 2022: 68, 2024: 71}, ("지역시스템공학전공", "parallel"): {2020: 68, 2022: 68, 2024: 71},
}


def version_of(prog, year):
    return next(v for v in prog["versions"] if v["entry_years"][0] <= year <= v["entry_years"][1])


def test_guide_by_name_and_edition():
    """이름이 적힌 줄이 먼저고, 없으면 그 단과대학의 '아래 이외의 학과'. 이름 뒤 괄호는 떼고, 학부로 적힌 줄은 그 학부의 전공에도 쓴다"""
    at = lambda name, edition=2024: [oc.guide(NAMES[name], role, edition) for role in oc.ROLES]
    assert at("국어국문학과") == [60, 39, 39, 21] and at("노어노문학과") == [60, 42, 39, 21]
    assert at("건축학전공(5년제)") == [110, 110, 110, 66] and at("산업공학과", 2018)[1] == 43 and at("산업공학과", 2020)[1] == 49
    assert at("화학생물공학부", 2022)[2:] == [39, 24] and at("화학생물공학부") == [62, 46, 42, 24]
    assert at("건설환경도시공학부") == [62, 48, 39, 21]  # 해설에는 옛 이름 건설환경공학부로 있다
    assert at("공예과 금속공예전공") == at("공예과 도자공예전공") == [69, 57, 57, 21] and at("수의학과(본과 4년)") == [148, None, None, None]
    new = [p for p in PROGS.values() if p.get("unit") == "첨단융합학부"]
    assert len(new) >= 5 and all(at(p["program"]) == [60, 48, 39, 24] and at(p["program"], 2022) == [None] * 4 for p in new)
    assert all(row[0] in oc.EDITIONS and row[1] in oc.EDITIONS and row[0] <= row[1] for table in (oc.MAIN, oc.OTHER) for names in table.values() for rows in names.values() for row in rows)


def test_years_between_the_editions():
    """해설은 두 해에 한 번이다. 판이 없는 해는 앞뒤 판의 학점이 같을 때만 쓰고, 다르면 비고에 적용 학번이 있을 때만. 2025학번부터, 학과 규정이 해설과 다른 과정, 음악대학에는 쓰지 않는다"""
    at = lambda name, role, year, n: oc.guide_editions(NAMES[name], role, year, n)
    assert at("국어국문학과", "single", 2024, 60) == (2024,) and at("국어국문학과", "single", 2021, 60) == (2020, 2022)
    assert at("국어국문학과", "single", 2024, 63) == at("국어국문학과", "single", 2025, 60) == ()
    assert at("산업공학과", "parallel", 2019, 43) == at("산업공학과", "parallel", 2019, 49) == ()  # 2018년 판 43, 2020년 판 49
    assert at("간호학과", "single", 2019, 96) == (2018,) and at("간호학과", "single", 2019, 85) == () and at("간호학과", "single", 2020, 85) == (2020,)
    assert at("의예과(예과 2년)", "single", 2023, 23) == (2022,) and at("공예과 금속공예전공", "double", 2019, 57) == (2022,)
    assert at("지역시스템공학전공", "single", 2022, 60) == at("국어교육과", "minor", 2022, 21) == at("응용생명화학전공", "minor", 2024, 30) == ()
    assert at("국어교육과", "double", 2022, 52) == (2022,) and at("피아노과", "single", 2024, 60) == ()
    assert set(oc.NOT_GUIDE) <= set(PROGS) and all({role for role in roles} <= set(oc.ROLES) for roles in oc.NOT_GUIDE.values())


def test_credits_in_a_text():
    """학과 글에 그 학점이 적혀 있을 때만. '14+12'는 나누어 적힌 두 학점이다"""
    text = "[이수규정] 전공 60학점 이상, 다른 전공 병행 시 42 학점. 주전공 학점계: 69. 전공필수 14학점, 전공선택 12학점"
    assert all(oc.in_text(text, n) for n in (60, 42, 69, "14+12")) and not any(oc.in_text(text, n) for n in (6, 39, 2, "14+13"))
    assert not oc.in_text("전공 160학점", 60) and not oc.in_text("2060학년도", 60) and not oc.in_text(None, 60)


def genie(**texts):
    """지어낸 스누지니 자료: 학년도(y2024) → 졸업이수규정 글"""
    return {"codes": {"p-made": ["100A"]}, "log": [], "subjects": {}, "rules": {"100A": {"groups": [{"years": [int(k[1:])], "text": t} for k, t in texts.items()]}}}


def made(first, last, **credits):
    """지어낸 인문대학 과정(해설: 60, 39, 39, 21)"""
    return {"id": "p-made", "kind": "major", "program": "가문학과", "unit": "가문학과", "college": "인문대학", "sources": {"s1": {"title": "조사 자료", "locator": "1쪽"}},
            "versions": [{"entry_years": [first, last], "basis": "입학 연도", "requirements": [{"id": "core", "src": ["s1"]}],
                          "credits": {"grad": 130, "single": 60, "parallel": 39, "double": 39, "minor": 21, "status": "부분", "src": ["s1"], **credits}}]}


def seen(prog):
    """판마다 [학번, 확인된 역할 → 출처 이름들]"""
    name = lambda k: prog["sources"][k]["title"]
    return [(v["entry_years"], {role: [name(k) for k in x["src"]] for role, x in (v["credits"].get("roles") or {}).items()}) for v in prog["versions"]]


def test_versions_are_split_where_the_proof_ends():
    """해설로 확인되는 2024학번까지와 그 뒤를 나눈다. 값은 바꾸지 않고, 해설과 다른 역할은 확인하지 않는다. 다시 돌려도 같다"""
    prog = made(2023, 2026, minor=24)
    assert oc.apply(prog, None) == {"판 나눔": 1, "학점": 3}
    guide = ["서울대학교 2024 교과과정 해설", "서울대학교 2022 교과과정 해설"]
    assert seen(prog) == [([2025, 2026], {}), ([2023, 2024], {"single": guide, "parallel": guide, "double": guide})]
    new, old = prog["versions"]
    assert new["split"] == old["split"] == oc.SPLIT_WHY and new["credits"] == {k: x for k, x in old["credits"].items() if k != "roles"}
    assert new["requirements"] == old["requirements"] and new["requirements"][0] is not old["requirements"][0]
    assert {s["locator"] for s in prog["sources"].values()} == {"1쪽", *oc.TABLES.values()} and {s["url"] for s in prog["sources"].values() if "url" in s} == {oc.URLS[2022], oc.URLS[2024]}
    again = copy.deepcopy(prog)
    assert oc.apply(again, None) == {"판 나눔": 0, "학점": 0} and again == prog


def test_the_department_text_comes_first():
    """그 학년도의 학과 글이 해설과 다르면 학과 글을 따른다: 판 학점과 같을 때만 확인하고, 다르면 해설이 같아도 확인하지 않는다"""
    std = lambda single, parallel: f"졸업(수료)학점- 130, 교양학점- 36, 단일전공 이수- {single}, 다른 전공 병행이수- {parallel}"
    same = made(2024, 2026)
    assert oc.apply(same, genie(y2025=std(60, 39)))["판 나눔"] == 2
    title = "서울대학교 스누지니 전공 탐색 졸업이수규정, 전공 교과목(2025학년도, 2026-11-17 확인)"
    assert [(years, sorted(roles)) for years, roles in seen(same)] == [([2026, 2026], []), ([2025, 2025], ["parallel", "single"]), ([2024, 2024], ["double", "minor", "parallel", "single"])]
    assert seen(same)[1][1]["single"] == [title]
    other = made(2024, 2024)
    oc.apply(other, genie(y2024=std(63, 39)))
    assert sorted(seen(other)[0][1]) == ["double", "minor", "parallel"]  # 학과 글은 63, 판은 60
    sure = made(2024, 2024, status="확인")
    assert oc.apply(sure, None) == {"판 나눔": 0, "학점": 0} and "roles" not in sure["versions"][0]["credits"]  # 이미 확인된 학점은 그대로
    for skip in ({"kind": "multi"}, {"college": rl.MUSIC}):
        assert oc.apply({**made(2024, 2024), **skip}, None)["학점"] == 0


def test_read_texts_are_checked_again(monkeypatch):
    """사람이 읽어 옮긴 학점(TEXTS)은 가져올 때마다 글에 있는지 본다. 글이 바뀌어 없어졌으면 확인하지 않는다"""
    monkeypatch.setitem(oc.TEXTS, "p-made", [((2025, 2026), {"single": 60, "parallel": "20+19"})])
    text = "전공 60학점 이상. 다른 전공과 함께: 전공필수 20학점, 전공선택 19학점"
    assert oc.stated(made(2025, 2026), 2025, genie(y2025=text)) == {"single": 60, "parallel": 39}
    assert oc.stated(made(2025, 2026), 2026, genie(y2025=text)) == {} and oc.stated(made(2025, 2026), 2025, None) == {}
    assert oc.stated(made(2025, 2026), 2025, genie(y2025=text.replace("60", "63"))) == {"parallel": 39}


def test_department_texts_are_in_the_data():
    """학과 글에서 읽은 학점은 그 학번의 판 학점과 같고 '확인'이다(글은 레포에 넣지 않아서 여기서는 옮긴 학점만 본다)"""
    for pid, table in oc.TEXTS.items():
        for (first, last), credits in table:
            for year in range(first, last + 1):
                cr = version_of(PROGS[pid], year)["credits"]
                for role, n in credits.items():
                    assert cr[role] == sum(map(int, str(n).split("+"))) and rl.credit_sure(cr, role), (PROGS[pid]["program"], year, role)


def test_credits_match_the_guide():
    """짝수 해 학번의 전공 학점은 그해 해설과 같다. 다른 것은 DIFFERENT 뿐이고, 같은 것은 거의 다 '확인'이다. 확인된 학점에는 출처가 있다"""
    differ, sure, unsure = {}, 0, []
    for pid, prog in PROGS.items():
        for v in prog["versions"] if prog["kind"] != "multi" else ():
            cr, (first, last) = v["credits"], v["entry_years"]
            for role, x in (cr.get("roles") or {}).items():
                assert x["status"] != "확인" or (cr[role] and x["src"] and set(x["src"]) <= set(prog["sources"])), (pid, v["entry_years"], role)
            for year in (y for y in oc.EDITIONS if first <= y <= last and prog["college"] != rl.MUSIC):
                for role in oc.ROLES:
                    n, told = cr.get(role), oc.guide(prog, role, year)
                    if n and told and n != told:
                        differ.setdefault((prog["program"], role), {})[year] = n
                    elif n and told and rl.credit_sure(cr, role):
                        sure += 1
                    elif n and told:
                        unsure.append((prog["program"], role, year))
    assert differ == DIFFERENT
    assert sure > 1050 and {(name, role) for name, role, _ in unsure} == {("지역시스템공학전공", "double"), ("지역시스템공학전공", "minor")}, unsure
