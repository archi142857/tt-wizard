"""비슷한 과목을 모두 수강해도 몇 과목만 전공으로 인정하는 과정(update267): 표(scripts/requirement_accepts.py 의 SIMILAR 와 twins), 표를 단 자료, 셈과 로드맵(web/js/requirements.js).
손으로 만든 과정과 레포 자료를 도는 것은 tests/similar_runner.mjs 에 있다."""

from __future__ import annotations

import copy
import json
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import requirement_accepts as ra  # noqa: E402
import requirement_findings  # noqa: E402
import requirements_import as ri  # noqa: E402
from test_requirements import _run, node, programs  # noqa: E402

PROGS = programs()
HIST = ri.history_courses(ri.HISTORY)
SPORTS, AI, CHIPS, TECH, INDUSTRIAL, FINANCE = "p-35c6807d", "p-21e29be7", "p-4d92ea73", "p-5f19ca61", "p-49fa7eeb", "p-46b9fb4b"


def rows(pid):
    for v in PROGS[pid]["versions"]:
        for r in v["requirements"]:
            yield v, r


def squeeze(text):
    return "".join(text.split()).replace("디지탈", "디지털")


def said(code, text):
    """줄의 글이 이 과목을 말하나. 편람 이름의 괄호와 부제는 빼고('재료화학 2: 기능 및 응용'), 묶음 이름이 붙은 것은 뒤만 본다('운동학습및심리-스포츠심리')"""
    name = HIST[code][0].split("(")[0].split(":")[0].split("-")[-1]
    return squeeze(name) in squeeze(text)


# ---------------------------------------------------------------- 표와 자료

def test_the_table_is_in_the_data():
    """표의 줄마다 그 줄이 있는 모든 판에 묶음이 적혀 있고, 자료의 묶음은 모두 표에 있다. 다시 불러도 같다"""
    have = {(p, r["id"]) for p in PROGS for _, r in rows(p) if "similar" in r}
    assert have == {(p, rid) for p, table in ra.SIMILAR.items() for rid in table}
    assert set(ra.SIMILAR) == {SPORTS, CHIPS, TECH, INDUSTRIAL, FINANCE}
    for pid, table in ra.SIMILAR.items():
        for v, r in rows(pid):
            assert ("similar" in r) == (r["id"] in table), (pid, v["entry_years"], r["id"])
        bare = copy.deepcopy(PROGS[pid])
        for v in bare["versions"]:
            for r in v["requirements"]:
                r.pop("similar", None)
        ra.alike(bare, HIST)
        assert bare == PROGS[pid]


def test_groups_name_real_courses_and_the_row_says_so():
    """번호는 수강편람에 있고, 그 이름이 줄의 글에 나온다. 인정하는 수는 묶음의 과목 수보다 작다"""
    seen = 0
    for pid, table in ra.SIMILAR.items():
        for _, r in rows(pid):
            for x in r.get("similar") or []:
                most = x.get("most", 1)
                assert set(x) <= {"codes", "most"} and 0 < most < len(x["codes"]) == len(set(x["codes"])), (pid, r["id"])
                assert all(said(c, r["text"]) for c in x["codes"]), (pid, r["id"], x["codes"], r["text"])
                assert most == 1 or f"중 {most}과목" in r["text"], r["text"]
                seen += 1
    assert seen >= 20


def test_the_rule_of_sports_science_starts_in_2021():
    """체육교육과: 스포츠심리학과 운동학습 및 제어 가운데 하나만 인정하는 규칙은 2021학번부터 있다. 두 과목은 이론 전공필수의 다른 줄에 하나씩 있다"""
    by = {}
    for v, r in rows(SPORTS):
        by.setdefault(tuple(v["entry_years"]), {})[r["id"]] = r
    assert {years for years, rs in by.items() if "edu-pe-theory-one" in rs} == {years for years in by if years[0] >= 2021} and any(years[1] <= 2020 for years in by)
    for years, rs in by.items():
        if years[0] < 2021:
            assert not any("similar" in r for r in rs.values())
            continue
        a, b = ({c["code"] for c in rs[k]["courses"]} for k in ("edu-pe-theory-a", "edu-pe-theory-b"))
        assert ("M1886.002300" in a) != ("M1886.002300" in b) and ("M1886.002400" in a) != ("M1886.002400" in b) and not a & b, years


def test_no_group_blocks_a_row_that_needs_all():
    """모두 들어야 하는 목록과 한 갈래(paths)에 비슷한 과목이 인정하는 수보다 많이 들어 있으면 그 줄은 찰 수 없다"""
    for pid in PROGS:
        for v in PROGS[pid]["versions"]:
            sets = [(set(x["codes"]), x.get("most", 1), set(r.get("applies_to") or [])) for r in v["requirements"] for x in r.get("similar") or []]
            sets += [({a, b}, 1, set(r["accept"].get("roles") or r.get("applies_to") or [])) for r in v["requirements"] for a, *others in (r.get("accept") or {}).get("twins") or [] for b in others]
            for r in v["requirements"]:
                n, whole = len(r.get("courses") or []), []
                if n and r["type"] != "rule" and r.get("min_count") in (None, n) and r.get("min_credits") is None:
                    whole.append({c["code"] for c in r["courses"]})
                for box in (r.get("extra") or {}).get("groups") or []:
                    if box.get("courses") and box.get("min_count") == len(box["courses"]):
                        whole.append({c["code"] for c in box["courses"]})
                whole += [{c["code"] for c in p.get("courses") or []} | set(p.get("codes") or []) for p in (r.get("extra") or {}).get("paths") or []]
                for codes, most, roles in sets:
                    if roles and r.get("applies_to") and not roles & set(r["applies_to"]):
                        continue
                    assert all(len(codes & w) <= most for w in whole), (pid, v["entry_years"], r["id"], codes)


def test_pairs_of_the_ai_major():
    """인공지능의 비슷한 과목들은 둘 다 다른 학과의 인정 과목이라 인정 규칙의 twins 에 적는다. 짝은 모두 규칙 줄의 글에 있고, 두 번호 모두 인정 목록에 있다"""
    for v in PROGS[AI]["versions"]:
        rs = {r["id"]: r for r in v["requirements"]}
        accept, text = rs["ai-total"]["accept"], rs["ai-similar"]["text"]
        listed = {c["code"] for p in accept["parts"] for c in p.get("courses") or []}
        assert len(accept["twins"]) == 6 and "similar" not in rs["ai-similar"]
        for pair in accept["twins"]:
            assert len(pair) == 2 and set(pair) <= listed
            assert all(said(c, text) for c in pair), pair


def test_the_table_is_strict(monkeypatch):
    """표에 적은 번호가 수강편람에 없거나 그런 줄이 없으면 재입력이 알린다"""
    missed = []
    monkeypatch.setattr(requirement_findings, "MISSED", missed)
    monkeypatch.setattr(ra, "SIMILAR", {SPORTS: {"edu-pe-theory-one": ["M1886.002300 X9999.000100"], "edu-pe-nothing": ["M1886.002300 M1886.002400"]}})
    ra.alike(copy.deepcopy(PROGS[SPORTS]), HIST)
    assert any("X9999.000100" in str(x) for x in missed) and any("edu-pe-nothing" in str(x) for x in missed)


# ---------------------------------------------------------------- 셈과 로드맵

@pytest.fixture(scope="module")
def out():
    exe = shutil.which("node")
    if exe is None:
        pytest.skip("node 없음")
    r = subprocess.run([exe, str(ROOT / "tests" / "similar_runner.mjs"), str(ROOT)], capture_output=True, text=True, cwd=ROOT, timeout=900, encoding="utf-8")
    assert r.returncode == 0, r.stderr[-3000:]
    return json.loads(r.stdout)


def test_only_some_of_similar_courses_count(out):
    """줄 a 는 S, A1~A3 가운데 3과목, 줄 b 는 T, B1~B4 가운데 4과목이고 S 와 T 는 하나만 인정한다. 어느 것을 인정할지는 남는 요건이 가장 적은 쪽이다"""
    c = out["count"]
    assert c["none"]["rows"]["a"][0] == c["none"]["rows"]["b"][0] == "met"  # 규칙이 없으면 둘 다 인정한다
    # 어느 쪽을 빼도 1과목이 남으면 먼저 수강한 것을 인정한다
    assert (c["earlier"]["rows"], c["earlier"]["marks"]) == ({"a": ["met", 3, 9], "b": ["remaining", 3, 9], "total": ["remaining", 6, 18]}, ["b T twin"])
    assert (c["later"]["rows"], c["later"]["marks"]) == ({"a": ["remaining", 2, 6], "b": ["met", 4, 12], "total": ["remaining", 6, 18]}, ["a S twin"])
    # 과목이 남는 줄이 있으면 거기서 뺀다: 두 줄 다 찬다
    for key, mark in (("spareA", "a S twin"), ("spareB", "b T twin")):
        assert c[key]["rows"]["a"][0] == c[key]["rows"]["b"][0] == "met" and c[key]["marks"] == [mark], key
        assert c[key]["why"] == [mark, "total " + mark[2:]] and c[key]["general"] == 3 and c[key]["total"] == 24, key  # 전공이 아니어도 졸업 학점이다
    assert c["groups"]["rows"]["g"] == ["met", 7, 21] and c["groups"]["marks"] == ["g S twin"]  # 분야로 나뉜 줄도
    assert c["failed"]["rows"]["b"][0] == "met" and not c["failed"]["marks"]  # 학점을 못 받은 과목은 자리를 차지하지 않는다
    assert c["one"]["left"] == {"a": ["A2", "A3"], "b": ["B2", "B3", "B4"]}  # 하나를 수강했으면 다른 하나는 남은 과목으로 권하지 않는다


def test_how_many_count_and_for_whom(out):
    c = out["count"]
    assert c["credits"]["rows"]["total"][1:] == [2, 7] and c["credits"]["why"] == ["total X1 twin"]  # 학점이 많은 쪽
    assert c["most"]["rows"] == {"c": ["met", 2, 6], "total": ["remaining", 2, 6]} and c["most"]["marks"] == ["c X3 twin"]  # 셋 가운데 2과목까지
    assert c["full"]["left"] == {"c": ["X4"]}
    assert c["role"]["rows"]["total"][1:] == [2, 6]  # 복수전공의 규칙은 단일전공에 걸리지 않는다
    assert c["back"]["rows"]["total"][1:] == [1, 3] and c["other"] == [3, 3]  # 뺀 과목은 제 인정 규칙으로 되돌아오지 않고, 다른 전공은 인정할 수 있다


def test_the_roadmap_picks_only_courses_that_count(out):
    p = out["plan"]
    for key in ("fresh", "tight", "inside", "had", "swap", "fill", "oust", "idle"):
        assert p[key]["ok"] and all(state == "met" for row, (state, *_) in p[key]["after"].items() if row != "total" or key in ("fill", "oust", "idle")), key
    assert "S" in p["fresh"]["codes"] and "T" not in p["fresh"]["codes"] and p["fresh"]["alts"]["S"] == ["T"]
    assert "T" not in p["had"]["codes"] and not any("T" in x for x in p["had"]["alts"].values())
    assert "T" in p["swap"]["codes"] and "S" not in p["swap"]["codes"] and not p["swap"]["not"]
    assert p["tight"]["codes"] == ["A2", "A3", "B1", "B2", "B4", "T"]  # T 가 있어야 차는 줄이 있으면 앞줄에서 A1 을 고르지 않는다
    assert (p["inside"]["codes"], p["inside"]["alts"]) == (["A1", "B1"], {"A1": ["A2"]})  # 한 줄에 함께 있어도
    # 전공 학점을 채우는 과목: X2 는 X1 자리에만 내놓는다. 셋째부터는 인정하지 않으면 자리로 남긴다
    assert {"X1", "X2"} & set(p["fill"]["codes"]) == {"X1"} and [k for k, xs in p["fill"]["alts"].items() if "X2" in xs] == ["X1"]
    assert len(p["most"]["codes"]) == 2 and p["most"]["slots"] == 3


def test_the_roadmap_and_accepted_twins(out):
    """인정한 다른 학과 과목과 내용이 같은 제 학과 과목을 넣으면 그 과목이 인정에서 빠진다"""
    p = out["plan"]
    assert p["oust"]["codes"] == ["X1", "X2", "X3"]  # 전공필수라 넣어야 하면 빠지는 3학점을 더 채운다(K1 을 그대로 세면 한 과목 모자란다)
    assert p["idle"]["codes"] == ["X2", "X3"]  # 고를 수 있으면 X1 이나 A1 을 고르지 않는다
    fresh, first, other, one, two = p["guests"]
    offered = lambda q: {x for xs in q["alts"].values() for x in xs if x.startswith("K")}  # noqa: E731
    assert offered(fresh) == {"K1", "K2", "K3"} and offered(first) == offered(other) == {"K3"}
    for got, mine, twin in ((one, "K1", "K2"), (two, "K2", "K1")):
        assert mine in got["codes"] and [k for k, xs in got["alts"].items() if twin in xs] == [mine] and got["after"]["total"][0] == "met"


def test_suggestions_do_not_hold_both(out):
    ours, free = out["plan"]["term"]
    assert free == ["S", "T"] and len(ours) == 1


def test_real_roadmaps_fill_the_rows(out):
    """그런 규칙이 있는 과정마다 새내기 로드맵에 함께 인정되지 않는 과목이 없고, 따라가면 전공 요건이 찬다(자리로 남긴 학점은 빼고)"""
    assert {x["id"] for x in out["repo"]} == {*ra.SIMILAR, AI, "p-121aa7bb"} and len(out["repo"]) >= 25
    for x in out["repo"]:
        assert x["ok"] and not x["over"], x
        assert all(unit == "학점" and left <= x["slots"] for _, left, unit in x["short"]), x


@node
def test_sports_science_student(tmp_path):
    """체육교육과 24학번: 두 줄에 하나씩 든 두 과목을 다 수강하면 과목이 남는 줄에서 하나를 뺀다"""
    v = next(v for v in PROGS[SPORTS]["versions"] if v["entry_years"][0] <= 2024 <= v["entry_years"][1])
    by = {r["id"]: r for r in v["requirements"]}
    pair = {"M1886.002300", "M1886.002400"}
    def took(a, b):
        xs = []
        for rid, n in (("edu-pe-theory-a", a), ("edu-pe-theory-b", b)):
            cs = sorted(by[rid]["courses"], key=lambda c: c["code"] not in pair)[:n]
            xs += [{"code": c["code"], "name": c["name"], "credits": c["credits"], "cls": "전필", "dept": "체육교육과", "level": "학사", "term": "2025-1", "no": "001", "grade": "A0"} for c in cs]
        return xs
    pick = {"program": SPORTS, "role": "single", "entryYear": 2024}
    got = _run(tmp_path, [{"kind": "accepted", "picks": [pick], "records": took(a, b)} for a, b in ((4, 4), (3, 5), (3, 4))])
    assert [(g[0]["rows"]["edu-pe-theory-a"], g[0]["rows"]["edu-pe-theory-b"], g[0]["credits"]) for g in got] == [("충족", "충족", 21), ("충족", "충족", 21), ("충족", "1과목 남음", 18)]
