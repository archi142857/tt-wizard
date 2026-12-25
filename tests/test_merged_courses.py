"""2027년 1학기부터 이론과 연습(실험)이 한 과목으로 합쳐진 교양(update254, scripts/merged_courses.py):
새 학번이 볼 요건 줄, 로드맵, 영역 목록에 옛 과목이 남지 않고, 합친 과목을 들은 학생이 나눠 들은 옛 학번과 같은 결과를 본다.
2026학번까지의 학생이 합친 과목을 들으면 인정한다고 밝힌 학과의 줄은 채워지고 나머지 줄은 확인 필요가 된다"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import export_web as ew  # noqa: E402
import merged_courses as mc  # noqa: E402
import next_entry as ne  # noqa: E402
import requirement_released as rel  # noqa: E402
import same_courses as sc  # noqa: E402
from test_requirements import REQ, node, programs  # noqa: E402

OLD = mc.FROM - 1  # 나눠 듣는 마지막 학번
GONE, NEW = set(mc.THEORY) | mc.LABS, {code for code, *_ in mc.MERGED}
BOOKS = sorted((ROOT / "data" / "history").glob(f"{mc.FROM}-*.json"))


def read(name):
    return json.loads((REQ / name).read_text(encoding="utf-8"))


def newest():
    """(과정, 옛 학번의 판, 그 판에서 옛 학번이 보는 줄). 새 학번을 뽑지 않는 과정은 뺀다"""
    for p in programs().values():
        if p.get("exists_for") and p["exists_for"][1] >= OLD and p["id"] not in ne.ENDED:
            v = next(v for v in p["versions"] if v["entry_years"][0] <= OLD <= v["entry_years"][1])
            yield p, v, [{k: x for k, x in r.items() if k != "entry_years"} for r in v["requirements"] if not r.get("entry_years") or r["entry_years"][0] <= OLD <= r["entry_years"][1]]


def seen(r):
    """화면에 나오는 글: 줄 이름과 글, 분야와 갈래의 이름"""
    extra = r.get("extra") or {}
    return [r.get("name") or "", r["text"], *(g.get("name") or "" for g in [*(extra.get("groups") or []), *(extra.get("paths") or [])])]


def test_table():
    """합친 과목의 학점은 이론과 연습(실험)의 합이고 번호는 같은 영역에 있다"""
    known = {c["code"]: c for a in read("ge_areas.json")["areas"].values() for c in a["courses"]}
    assert len(mc.MERGED) == len(NEW) == len({name for _, name, *_ in mc.MERGED}) == len(mc.THEORY) == 28 and not NEW & GONE
    for code, name, credits, theory, lab in mc.MERGED:
        assert credits == known[theory]["credits"] + known[lab]["credits"], name
        assert code.split(".")[0] == theory.split(".")[0] == lab.split(".")[0] and " 및 " in name
        assert (known.get(code) or {"name": name})["name"] == name


@pytest.mark.skipif(not BOOKS, reason="합친 과목이 열린 편람이 아직 없음")
def test_table_matches_the_coursebook():
    book = {c[0]: c for f in BOOKS for c in json.loads(f.read_text(encoding="utf-8"))["courses"]}
    for code, name, credits, *_ in mc.MERGED:
        if code in book:
            assert (book[code][1], float(book[code][3])) == (name, credits)
    assert NEW & set(book)


def test_new_entrants_see_no_old_course():
    """새 학번의 줄에 옛 번호가 없고, 글에도 없어진 연습과 실험의 이름이 없고, 바꿔 적은 글은 다 쓰인다"""
    known = {c["code"]: c["name"] for a in read("ge_areas.json")["areas"].values() for c in a["courses"]}
    labs, used = {known[lab] for lab in mc.LABS}, set()
    for p, _, rows in newest():
        for r in rows:
            new = mc.row(r)
            left = json.dumps({k: x for k, x in new.items() if k not in ("note", "extra_research")}, ensure_ascii=False)
            assert not [c for c in GONE if f'"{c}"' in left], (p["program"], r["id"])
            assert not [(n, t) for t in seen(new) for n in labs if n in t], (p["program"], r["id"])
            used |= {t for t in seen(mc.own(r)) if t in mc.TEXTS}
            assert mc.row(new) == new and "joined" not in new  # 두 번 해도 같다
    assert used == set(mc.TEXTS)


def test_departments_that_accept_them():
    """합친 과목도 인정한다고 밝힌 학과의 줄에만 표시와 글이 있고, 새 학번이 볼 줄에는 둘 다 없다"""
    marked = {}
    for p in programs().values():
        for v in p["versions"]:
            for r in v["requirements"]:
                if r.get("joined"):
                    marked.setdefault(p["id"], {}).setdefault(r["id"], []).append(v["entry_years"])
                    end = mc.ACCEPT[p["id"]]["rows"][r["id"]]
                    assert r["joined"] == ("both" if mc.ACCEPT[p["id"]].get("both") else True)
                    assert r["text"].endswith(end) and not mc.own(r)["text"].endswith(end) and end not in mc.row(r)["text"]
                    assert p["sources"][r["src"][-1]] == mc.ACCEPT[p["id"]]["source"] and r["status"] == "확인"
                    assert GONE & {code for c in [*r["courses"], *(c for x in (r.get("extra") or {}).get("paths") or [] for c in x["courses"])] for code in (c["code"], *(c.get("alt_codes") or []))}
                else:
                    assert mc.own(r) is r
    assert {pid: set(rows) for pid, rows in marked.items()} == {pid: set(a["rows"]) for pid, a in mc.ACCEPT.items()}
    # 졸업 학점에서 빼는 이론(전기·정보공학부의 물리학)은 합친 과목도 뺀다
    cut = [{c["code"], *(c.get("alt_codes") or [])} for p in programs().values() for v in p["versions"] for r in v["requirements"] for c in (r.get("uncounted") or {}).get("courses") or []]
    assert sum(bool(codes & set(mc.THEORY)) for codes in cut) > 5
    assert all({mc.THEORY[x]["code"] for x in codes if x in mc.THEORY} <= codes for codes in cut)
    for pid, rows in marked.items():
        first, last = mc.ACCEPT[pid]["years"]
        assert last == OLD
        for years in rows.values():
            assert sorted(y for a, b in years for y in range(a, b + 1)) == list(range(first, last + 1))


def test_how_many_courses():
    """과목 수: 이론과 실험을 따로 센 줄은 줄고, 이론만 센 줄과 학점으로 세는 줄은 그대로다"""
    pair = lambda a, b, n: [{"code": a, "name": "이론", "credits": n}, {"code": b, "name": "실험", "credits": 1}]  # noqa: E731
    phys, chem, bio = pair("F33.106", "F33.106L", 3), pair("F34.104", "F34.104L", 3), pair("F35.104", "F35.104L", 3)
    row = lambda courses, **kw: mc.row({"text": "과학", "courses": courses, **kw})  # noqa: E731
    assert [c["code"] for c in row(phys + chem)["courses"]] == ["F33.118", "F34.110"]
    assert row(phys + chem, min_count=4)["min_count"] == 2  # 모두 수강
    assert row(phys + chem + bio, min_count=4, min_credits=8)["min_count"] == 2  # 이론과 실험을 한 과목씩
    assert row(phys + chem + bio, min_count=2, min_credits=8)["min_count"] == 2  # 이론만
    assert "min_count" not in row(phys + chem + bio, min_credits=8)
    groups = [{"name": "물리", "courses": phys[:1], "min_count": 1}, {"name": "실험", "courses": phys[1:], "min_count": 1}]
    got = mc.row({"text": "과학", "courses": [], "min_count": 2, "extra": {"groups": groups}})
    assert got["min_count"] == 1 and [g["name"] for g in got["extra"]["groups"]] == ["물리"]


def test_offers_borrow_until_the_new_course_has_opened():
    """새 과목이 열린 학기의 편람이 없는 학기는 옛 이론 과목이 열리던 학기로, 편람이 나온 학기는 제 것으로"""
    old = {"terms": ["2026-1", "2026-S", "2026-2", "2026-W"], "courses": {"F31.104": [1, "11", "01", "교양", "10", "00"], "F31.105": [1, "01", "11", "교양"]}}
    got = mc.offers(old)["courses"]
    assert got["F31.116"] == [1, "11", "01", "교양", "10", "00"] and got["F31.117"] == [1, "01", "11", "교양"] and got["F31.104"] == old["courses"]["F31.104"]
    book = {"terms": ["2026-1", "2026-S", "2026-2", "2026-W", "2027-1"], "courses": {**old["courses"], "F31.116": [1, "01", "00", "교양"]}}
    got = mc.offers(book)["courses"]
    assert got["F31.116"] == [1, "01", "01", "교양", "10", "00"] and got["F31.117"] == [1, "00", "11", "교양"]  # 2027-1 에 안 열린 수학 및 연습 2 는 1학기에 안 열리는 과목


def test_prerequisites_follow_the_entry_year():
    link = lambda code, kind="recommended", **kw: {"code": code, "kind": kind, **kw}  # noqa: E731
    data = {"programs": {"p": {"F31.104": ["1-1"], "034.007": ["1-1"], "X": ["2-1"]}}, "more": [],
            "prereqs": [{"programs": {"p": {"X": [link("F35.104"), link("F35.104L", "required"), link("Y")], "F31.105": [link("F31.104")], "F31.105L": [link("F31.104L")]}}},
                        {"links": {"F33.109": [link("F33.108", any=1), link("F33.106", any=1)], "Z": [link("F33.106L", entry_min=2020)]}}]}
    got = mc.tracks(data, [{"2024": {"code": "034.007"}, "2025": {"code": "F33.105"}, "2026": {"code": "F33.105"}}])
    assert got["programs"]["p"] == {"F31.104": ["1-1"], "034.007": ["1-1"], "X": ["2-1"], "F31.116": ["1-1"], "F33.117": ["1-1"]}
    p = got["prereqs"][0]["programs"]["p"]
    # 이론은 권장이고 실험은 필수면 합친 과목은 필수. 옛 번호는 옛 학번에만
    assert p["X"] == [link("F35.104", entry_max=OLD), link("F35.108", "required", entry_min=mc.FROM), link("F35.104L", "required", entry_max=OLD), link("Y")]
    assert p["F31.117"] == [link("F31.116")] and p["F31.105"] == [link("F31.104")] and p["F31.105L"] == [link("F31.104L")]
    links = got["prereqs"][1]["links"]
    assert links["F33.121"] == [link("F33.120", any=1), link("F33.118", any=1)] and links["Z"] == [link("F33.106L", entry_min=2020, entry_max=OLD), link("F33.118", entry_min=mc.FROM)]


def test_export_changes_them_only_for_new_entrants(tmp_path):
    """새 학번이 보이기 전에는 자료 그대로, 새 해 1학기 편람이 열리면 합친 과목이 더해진다. 그 편람을 받은 뒤에는 열린 학기 표(offers.json)에 이미 들어 있다"""
    if read("index.json")["cohorts"][1] >= mc.FROM:
        pytest.skip("요건 자료에 새 학번이 들어왔음")
    names = ("ge_areas.json", "offers.json", "tracks.json")
    for f in (*names, "index.json", "course_map.json"):
        (tmp_path / "src").mkdir(exist_ok=True)
        (tmp_path / "src" / f).write_bytes((REQ / f).read_bytes())
    (tmp_path / "src" / "programs").mkdir()
    for term, new in ((f"{OLD}-W", False), (f"{mc.FROM}-1", True)):
        ew.export_requirements(tmp_path / "src", tmp_path / term, (term, []))
        for f in names:
            text = (tmp_path / term / f).read_text(encoding="utf-8")
            assert ("F33.118" in text) == (new or "F33.118" in (REQ / f).read_text(encoding="utf-8")) and "F33.106" in text, (term, f)


@pytest.fixture(scope="module")
def compared():
    areas, offers, tracks, course_map = read("ge_areas.json"), read("offers.json"), read("tracks.json"), read("course_map.json")
    course_map |= sc.build(REQ, sc.read_history(), course_map)  # 웹의 표처럼 번호 짝까지: 옛 번호(010.137 지구시스템과학)는 영역의 번호 앞자리로 시작하지 않는다
    known, pairs, but = {c["code"]: c.get("credits") for a in areas["areas"].values() for c in a["courses"]}, [], {}
    for p, v, rows in newest():
        rows = rel.for_old_apps({"id": p["id"], "versions": [{**v, "requirements": rows}]})["versions"][0]["requirements"] if p["id"] not in ne.READY else rows
        new = [mc.row(r) for r in rows]
        if new != rows:
            pairs.append({"program": {**p, "versions": []}, "before": {**v, "requirements": rows}, "after": {**v, "requirements": new}})
            # 졸업 학점에서 빼는 과목(전기·정보공학부의 물리학): 전에는 실험만 들어갔고 이제는 통째로 빠진다
            but[p["id"]] = [code for r in rows for c in (r.get("uncounted") or {}).get("courses") or [] for code in (c["code"], *(c.get("alt_codes") or []))]
    but["p-38d77850"] = ["F34.106"]  # 화학부: 고급화학과 '화학실험 1'이 짝이었는데 합친 과목은 '화학실험'과의 짝이다
    # 앞 학번의 판(교양 줄만): 옛 번호와 옛 영역으로 적혀 있다
    olds = [{"program": {**p, "versions": []}, "version": {**v, "requirements": [r for r in v["requirements"] if r["type"] == "ge"]}, "year": y} for p in programs().values() if p["kind"] == "major"
            for y in (2020, 2024) for v in p["versions"] if v["entry_years"][0] <= y <= v["entry_years"][1] < OLD]
    data = {"pairs": pairs, "olds": olds, "table": [[code, name, credits, theory, lab, known[theory]] for code, name, credits, theory, lab in mc.MERGED], "areas": {"before": areas, "after": mc.areas(areas)},
            "offers": {"before": offers, "after": mc.offers(offers)}, "tracks": {"before": tracks, "after": mc.tracks(tracks, course_map["rows"])},
            "common": read("common.json"), "courseMap": course_map, "seed": 11, "last": OLD, "but": but, "accepting": {pid: list(a["rows"]) for pid, a in mc.ACCEPT.items()}}
    run = subprocess.run(["node", str(ROOT / "tests" / "merged_runner.mjs")], input=json.dumps(data), cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=120)
    assert run.returncode == 0, run.stderr[-1800:]
    return {**json.loads(run.stdout), "borrowed": not any(int(t[:4]) >= mc.FROM for t in offers["terms"])}


@node
def test_same_result_as_taking_both_halves(compared):
    """과목을 아무렇게나 골라 들은 학생들: 나눠 들은 옛 학번과 합친 과목을 들은 새 학번의 요건 줄이 모두 같다(과목 수로 알리는 줄은 남은 과목 수만 준다)"""
    assert compared["wrongs"] == 0, compared["wrong"]
    assert compared["students"] > 700 and compared["met"] > 700


@node
def test_roadmap_of_new_entrants(compared):
    """로드맵에 옛 과목이 없고, 옛 학번의 로드맵에 있던 이론은 합친 과목으로 있고, 놓은 학점의 합이 같다(합친 과목이 열린 편람이 나온 뒤로는 열리는 학기가 옛 과목과 다를 수 있다)"""
    assert len(compared["plans"]) > 50
    for name, a, b in compared["plans"]:
        old, new = [[c for _, courses in x["terms"] for c in courses] for x in (a, b)]
        assert not set([*new, *b["left"]]) & GONE, name
        if compared["borrowed"]:
            assert {mc.THEORY[c]["code"] for c in old if c in mc.THEORY} == set(new) & NEW and a["credits"] == b["credits"], name


@node
def test_earlier_entrants_who_took_a_merged_course(compared):
    """2026학번까지의 학생이 합친 과목을 들었을 때: 인정한다고 밝힌 학과의 줄은 나눠 들은 것과 같고, 나머지는 그 과목이 있어야 더 채워지는 줄만 확인 필요다.
    로드맵은 어느 쪽이든 나눠 들은 것과 같아서, 이미 들은 수학 1 을 다시 넣지 않고 수학 2 는 넣는다. 확인할 줄은 따로 알린다"""
    old = compared["older"]
    assert old["wrongs"] == 0, old["wrong"]
    assert old["asked"] > 500 and old["accepted"] > 10 and old["plans"] > 50 and old["students"] > 500 and old["marks"] > 4000 and old["again"] > 1500
    ask, new = "이론과 실험을 합친 과목을 들음", "물리학 및 실험 1"
    both = [["F33.106", 3, new], ["F33.106L", 1, new]]
    assert old["rows"] == [
        ["check", ask, both, [], False],  # 인정되면 채워진다
        ["remaining", None, [], ["F33.106", "F33.106L"], None],  # F 를 받은 과목은 묻지 않는다
        ["remaining", None, [], ["F33.106", "F33.106L"], None],  # '물리의 기본 및 실험 1'은 실험이 같아도 물리학 1 이 아니다
        ["check", ask, [["F33.106", 3, None], ["F33.106L", 1, new]], [], False],  # 이미 들은 이론은 그대로
        ["met", None, both, [], None],  # 인정한다고 밝힌 학과
        ["met", None, both, [], None],  # 이론과 실험을 하나도 수강하지 않은 학생에게만 인정하는 학과
        ["check", ask, [["F33.106", 3, None], ["F33.106L", 1, new]], [], False],  # 그 학과에서 이론을 따로 수강한 학생
        ["check", "자료 부분", both, [], None],  # 다른 까닭으로 이미 확인 필요인 줄
        ["check", ask, both, ["F33.107", "F33.107L"], True],  # 인정되어도 더 들어야 한다
        ["check", ask, both, [], False],  # 물리학 1 에서 F 를 받고 합친 과목으로 다시 들음
        ["check", ask, both, [], False]]  # 하나도 수강하지 않은 학생에게만 인정하는 학과에서는 F 를 받은 것도 수강한 것이다
    assert old["because"].startswith(f"이론과 연습(실험)을 합친 새 과목을 수강했어요. {OLD}학번에도 인정되는지 학과에 확인해 주세요.")
    # 시트에 이론과 실험이 수강한 과목으로 보인다. 인정하지 않는 과목의 실험은 보이지 않고, 따로 수강한 이론은 그 기록 그대로다
    assert old["fixed"] == [[["F33.118", "F33.118", new, 4], ["F33.106", "F33.118", new, 3], ["F33.106L", "F33.118", new, 1]], [["F33.115", "F33.115", "물리의 기본 및 실험 1", 4]],
                            [["F33.106", "F33.106", "물리학 1", 3], ["F33.118", "F33.118", new, 4], ["F33.106L", "F33.118", new, 1]]]


@node
def test_area_lists_follow_the_entry_year(compared):
    """'물리' 영역의 과목 목록: 옛 학번은 옛 과목만, 새 학번은 합친 과목만, 학번을 고르기 전에는 둘 다"""
    before, after, both = map(set, compared["area"])
    assert not before & NEW and not after & GONE and both == before | after and before - GONE == after - NEW != set()
    assert before & GONE and after & NEW
