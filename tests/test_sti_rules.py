"""첨단융합학부 다섯 전공의 졸업 요건(update178): scripts/sti_rules.py 가 다듬은 자료와 그 자료로 센 결과."""

import copy
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import export_web  # noqa: E402
import requirements_lists  # noqa: E402
import sti_rules as sti  # noqa: E402
from test_requirements import _run, node  # noqa: E402

PROGS = {pid: json.loads((ROOT / "data" / "requirements" / "programs" / f"{pid}.json").read_text(encoding="utf-8")) for pid in sti.PROGRAMS}


def rows_of(prog, year):
    v = next(v for v in prog["versions"] if v["entry_years"][0] == year)
    return v, {r["id"]: r for r in v["requirements"]}


@pytest.mark.parametrize("pid", sti.PROGRAMS)
def test_rules_are_already_applied(pid):
    """레포 파일에 다시 돌려도 같다(들여오기가 부르고, 혼자 돌릴 수도 있다)"""
    again = copy.deepcopy(PROGS[pid])
    assert sti.apply(again) and requirements_lists.add_major_totals(again) == 0
    assert again == PROGS[pid]
    assert sti.apply({"id": "animal-biotech"}) is False


@pytest.mark.parametrize("pid", sti.PROGRAMS)
def test_credits_names_and_rule_rows(pid):
    prog = PROGS[pid]
    assert [v["entry_years"][0] for v in prog["versions"]] == [2026, 2025, 2024] and prog["checked_on"] == sti.CHECKED
    assert len(prog["ask_department"]) == 3  # 남은 물음: 2024학번 인정 과목, 더 들을 전공 과목의 범위, 옛 전필 이수 인정
    for year, ge in ((2026, 48), (2025, 51), (2024, 51)):
        v, rows = rows_of(prog, year)
        assert v["status"] == v["credits"]["status"] == "확인" and v["credits"]["ge"] == rows["sti-ge-total"]["min_credits"] == ge
        assert rows["sti-ge-total"]["type"] == "ge" and rows["sti-ge-total"]["sum"] == {"of": "ge"}
        assert rows["sti-ge-veritas"]["min_credits"] == 6
        assert all(rows[i]["name"] == n for i, n in sti.NAMES.items() if i in rows)  # 나의 미래 셋이 이름으로 갈린다
        assert set(sti.NAMES) - set(rows) == ({"sti-future3"} if year == 2026 else set())
        general = {i for i, r in rows.items() if r.get("credit") == "general"}
        assert general == {"sti-future1", "sti-future3", "sti-track"} & set(rows)
        assert rows.get("sti-future3", {}).get("shares") == (["sti-future1"] if year < 2026 else None)
        closed = {c["code"] for r in rows.values() for c in r["courses"] if c.get("closed")}
        assert closed <= set(sti.CLOSED) and "M3639.002800" in {c["code"] for c in rows["sti-future1"]["courses"]}
        if year < 2026:  # '1: 탐색 및 개척'은 '1: 탐색'과 '3: 개척'을 합친 과목이라 '1: 탐색'과 같은 과목이 아니다(둘 다 수강해도 학점을 다 얻는다). '1'은 둘 중 하나로 채운다
            assert [(c["code"], c.get("alt_codes")) for c in rows["sti-future1"]["courses"]] == [("M3639.000100", None), ("M3639.002800", None)] and rows["sti-future1"]["min_count"] == 1
        for i in ("dh-advanced", "ids-applied", "iss-advanced", "ips-design"):
            assert i not in rows or rows[i]["type"] == "rule"  # 채울 요건이 아니라 규칙 설명


@pytest.mark.parametrize("pid", sti.PROGRAMS)
def test_one_track_of_three(pid):
    """교과인증과정 트랙 셋은 한 줄이다(update246). 트랙마다 10학점, '나의 미래 1'(옛 '3: 개척'도)과 이름이 정해진 두 과목 가운데 하나. 셈은 test_requirement_tracks.py"""
    for v in PROGS[pid]["versions"]:
        rows = {r["id"]: r for r in v["requirements"]}
        r = rows["sti-track"]
        assert not [i for i in rows if i.startswith("sti-track-") and rows[i]["type"] != "rule"] and r["status"] == "확인" and r["applies_to"] == ["single", "parallel"] and r["courses"] == []
        assert (r["credit"], r["min_count"], r["min_credits"], r["text"]) == ("general", None, sti.TRACK_CREDITS, sti.TRACK_TEXT) and requirements_lists.countable(r)
        assert set(r["extra"]) == {"groups", "track"} and [g["name"] for g in r["extra"]["groups"]] == ["기술창업트랙", "창의연구트랙", "정책리더십트랙"]
        for g in r["extra"]["groups"]:
            codes = [c["code"] for c in g["courses"]]
            assert codes[0] == sti.FUTURE and g["courses"][0]["or_codes"] == [sti.OLD_THIRD] and len(set(codes)) == len(codes) and not {sti.OLD_THIRD, "M3639.000100"} & set(codes)
            assert g["min_credits"] == sti.TRACK_CREDITS and g["needs"][0] == [sti.FUTURE] and len(g["needs"]) == len(g["needs"][1]) == 2 and set(g["needs"][1]) <= set(codes) and g["cond"].endswith("중 1과목 필수")
            assert all(c["credits"] for c in g["courses"]) and sum(c["credits"] for c in g["courses"]) >= 14
        assert sum(len(g["courses"]) for g in r["extra"]["groups"]) == 22 and [s for s in r["src"]] and all(s in PROGS[pid]["sources"] for s in r["src"])


def test_semiconductor_prerequisites():
    prog = PROGS[sti.SEMI]
    for year in (2026, 2025, 2024):
        _, rows = rows_of(prog, year)
        assert "2027학년도 1학기부터" in rows["iss-prereq"]["text"] and "2028학년도부터" in rows["iss-prereq-circuit"]["text"]
        assert ("iss-prereq-alt" in rows) == (year <= 2025)
        assert all(rows[i]["type"] == "rule" and rows[i]["src"] for i in ("iss-prereq", "iss-prereq-circuit"))


def test_major_numbers():
    """전공 번호: 학부 공통 전공선택은 다섯 전공 모두, M3632. 는 제 전공 것만. 나의 미래와 트랙 과목은 전공 학점이 아니다"""
    for pid, prog in PROGS.items():
        major = lambda c: c.startswith(tuple(prog["code_prefixes"]))
        assert len(prog["code_prefixes"]) == len(set(prog["code_prefixes"]))
        assert major("M3639.001500") and major("M3636.000100") and not major("M3639.002800") and not major("M3639.000800")
        assert major("M3632.001300") == (pid == sti.SUSTAIN) and major("M3632.000500") == (pid == sti.DIGITAL)
        assert all(major(f"M3639.00{n}00") for n in range(35, 46)) and not any(major(f"M3639.00{n}00") for n in (31, 33, 34, 47, 48, 49))  # 12월 교과과정의 새 번호


def test_course_whose_kind_the_documents_disagree_on():
    """캡스톤 프로젝트와 기기분석(update254): 졸업 규정에는 전공필수, 교과목 쪽과 12월 교과과정에는 전공선택이라 전공필수 목록에서 떼어 따로 확인하게 한다"""
    for pid, (core, own, code) in sti.DOUBTED.items():
        for year in (2026, 2025, 2024):
            _, rows = rows_of(PROGS[pid], year)
            r, c = rows[own], rows[core]
            assert r["status"] == "충돌" and r["either"] is True and [x["code"] for x in r["courses"]] == [code] and r["min_count"] == 1 and len(r["src"]) == 3
            assert c["status"] == "확인" and len(c["courses"]) == c["min_count"] == c["min_credits"] / 3 and code not in [x["code"] for x in c["courses"]]
            assert r["applies_to"] == c["applies_to"] and not any(x["type"] == "double" and x["courses"] for x in rows.values())  # 복수전공도 이 두 줄로
    assert set(sti.DOUBTED) == {sti.DATA, sti.SUSTAIN}


@node
def test_one_course_meets_both_rows(tmp_path):
    """2024학번: '나의 미래 1: 탐색 및 개척' 하나가 '1'과 '3'을 채우고 전공 학점에는 안 든다. 데이터과학개론은 전공 학점"""
    rec = lambda code, name, cls: {"code": code, "name": name, "credits": 3, "cls": cls, "dept": "첨단융합학부", "term": "2026-1", "grade": "A0"}
    recs = [rec("M3639.002800", "첨단융합전공과 나의 미래 1: 탐색 및 개척", "전필"), rec("M3639.001500", "데이터과학개론", "전선")]
    got = _run(tmp_path, [{"kind": "view", "picks": [{"program": sti.SEMI, "role": "single", "entryYear": y}], "records": recs} for y in (2024, 2026)])
    for view in got:
        rows = {k: v for b in view["bundles"] for k, v in b["rows"].items()}
        assert rows["sti-future1"]["value"] == "충족"
        assert rows["major-total"]["progress"] == {"have": 3, "need": 60, "unit": "학점"}
    old = {k: v for b in got[0]["bundles"] for k, v in b["rows"].items()}
    assert old["sti-future3"]["value"] == "충족"


@node
def test_new_numbers_fill_the_old_rows(tmp_path):
    """2027학년도에 학부 공통 번호로 바뀐 과목(same_courses.json, update254): 새 번호로 수강해도 옛 번호로 적힌 전공필수 줄이 찬다"""
    pairs = {p["old"]: p for p in json.loads((ROOT / "data" / "requirements" / "same_courses.json").read_text(encoding="utf-8"))["pairs"] if p["new"].startswith("M3639.")}
    assert len(pairs) == 8 and all(p["from"] == "2027-1" for p in pairs.values())
    want = {sti.SEMI: ("iss-core", 2, ["M3637.002400", "M3637.002500"]), sti.DRUG: ("ips-core", 1, ["M3638.002700"]), sti.SUSTAIN: ("st-instrument", 1, ["M3632.001500"])}
    cases = [{"kind": "view", "picks": [{"program": pid, "role": "single", "entryYear": 2025}],
              "records": [{"code": pairs[c]["new"], "name": pairs[c]["names"][1], "credits": 3, "cls": "전필", "dept": "첨단융합학부", "term": "2027-1", "grade": "A0"} for c in codes]}
             for pid, (_, _, codes) in want.items()]
    export_web.export_requirements(ROOT / "data" / "requirements", tmp_path / "requirements")  # 짝은 내보낼 때 course_map.json 에 붙는다
    for view, (row, n, _) in zip(_run(tmp_path, cases, data=tmp_path / "requirements"), want.values()):
        courses = {k: v for b in view["bundles"] for k, v in b["rows"].items()}[row]["courses"]
        assert sum(bool(taken) for _, taken, _ in courses) == n, (row, courses)


@node
def test_a_doubted_course_is_done_once_taken(tmp_path):
    """전공필수인지 자료끼리 다른 과목(DOUBTED): 이수하기 전에는 확인 필요고, 이수했으면 어느 자료로 봐도 충족이다(either, update263)"""
    names = {c["code"]: c["name"] for pid in sti.DOUBTED for _, r in sti.rows(PROGS[pid], sti.DOUBTED[pid][1]) for c in r["courses"]}
    cases = [{"kind": "view", "picks": [{"program": pid, "role": "single", "entryYear": 2025}],
              "records": [{"code": code, "name": names[code], "credits": 3, "cls": "전필", "dept": "첨단융합학부", "term": "2025-2", "grade": "A0"}] if took else []}
             for pid, (_, _, code) in sti.DOUBTED.items() for took in (False, True)]
    got = [{k: v for b in view["bundles"] for k, v in b["rows"].items()} for view in _run(tmp_path, cases)]
    assert [x[row]["value"] for x, row in zip(got, [row for _, row, _ in sti.DOUBTED.values() for _ in range(2)])] == ["확인 필요", "충족"] * 2
