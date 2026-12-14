"""첨단융합학부 다섯 전공의 졸업 요건(update178): scripts/sti_rules.py 가 다듬은 자료와 그 자료로 센 결과."""

import copy
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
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
        assert rows["sti-ge-veritas"]["min_credits"] == 6 and rows["sti-track-research"]["min_credits"] == 10
        assert all(rows[i]["name"] == n for i, n in sti.NAMES.items() if i in rows)  # 트랙 셋과 나의 미래 셋이 이름으로 갈린다
        assert set(sti.NAMES) - set(rows) == ({"sti-future3"} if year == 2026 else set())
        general = {i for i, r in rows.items() if r.get("credit") == "general"}
        assert general == {"sti-future1", "sti-future3", "sti-track-startup", "sti-track-research", "sti-track-policy"} & set(rows)
        assert rows.get("sti-future3", {}).get("shares") == (["sti-future1"] if year < 2026 else None)
        closed = {c["code"] for r in rows.values() for c in r["courses"] if c.get("closed")}
        assert closed <= set(sti.CLOSED) and "M3639.002800" in {c["code"] for c in rows["sti-future1"]["courses"]}
        for i in ("dh-advanced", "ids-applied", "iss-advanced", "ips-design"):
            assert i not in rows or rows[i]["type"] == "rule"  # 채울 요건이 아니라 규칙 설명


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
