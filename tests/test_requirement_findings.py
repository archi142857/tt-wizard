"""학과 홈페이지에서 다시 찾은 요건(update230, scripts/requirement_findings.py): 적은 것이 자료에 그대로 있고, 과목이 편람에 있고, 넣는 법이 맞는지"""

import copy
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "tests"))
import requirement_findings as rf  # noqa: E402
import requirement_readings as rr  # noqa: E402
import requirement_rules as rules  # noqa: E402
import requirements_counts as rc  # noqa: E402
import requirements_lists as rl  # noqa: E402
from test_requirements import STATUS, programs  # noqa: E402

PROGS = programs()
ROLES = {"single", "parallel", "double", "minor"}
TYPES = {r["type"] for p in PROGS.values() for v in p["versions"] for r in v["requirements"]}


def rows_of(version):
    return {r["id"]: r for r in version["requirements"]}


def covered(prog, years):
    return [v for v in prog["versions"] if years is None or rules._covers(years, v)]


def facts_of(value):
    return value if isinstance(value, list) else [value]


def row_or_total(version, rid):
    """적은 줄. 다른 줄이 같은 과목을 이미 요구해서 필수 과목 줄을 뺀 복수전공, 부전공(requirements_counts.drop_covered)은 글과 학점이 있는 전체 학점 줄"""
    rows = rows_of(version)
    return rows.get(rid) or rows.get(f"{rid}-total")


def reread(pid, rid, version):
    """학과의 졸업이수규정 글을 읽고 다시 적은 칸(requirement_readings, update235). 뒤에 넣는 표라 그쪽이 맞다"""
    facts = facts_of((rr.READINGS.get(pid, {}).get("rows") or {}).get(rid) or [])
    return next((set(f) for f in facts if rules._covers(f.get("years") or rf.ALL, version)), set())


def test_findings_are_in_the_data():
    """적은 줄, 새 줄, 역할마다의 학점 상태, 전공으로 인정하는 번호, 나눈 학번이 과정 파일에 있고, 뺀 줄과 답을 찾은 물음은 없다"""
    for pid, table in rf.FINDINGS.items():
        prog = PROGS[pid]
        for rid, value in (table.get("rows") or {}).items():
            for fact in facts_of(value):
                hits = [(v, r) for v in covered(prog, fact.get("years")) if (r := row_or_total(v, rid))]
                assert hits, (pid, rid, fact.get("years"))
                for v, r in ((v, r) for v, r in hits if not r.get("auto")):  # 셈 규칙이 꼴을 바꾼 줄(교양 영역 등)은 글과 기준도 바뀐다
                    want = {k: fact[k] for k in {"text", "status", "min_credits", "min_count"} - reread(pid, rid, v) if fact.get(k) is not None}
                    if want.get("status") == "부분" and r["status"] == "확인" and r["src"]:
                        del want["status"]  # 뒤의 단계가 그 학번의 글이나 편람으로 확인한 줄(snugenie, requirement_readings 의 says 와 book)
                    assert {k: r.get(k) for k in want} == want, (pid, rid)
        for new in table.get("new") or []:
            want = new["row"]
            for v in covered(prog, new["years"]):
                r = rows_of(v)[want["id"]]
                assert (r["text"], r["type"], r["status"], r["applies_to"]) == (want["text"], want["type"], want["status"], want["applies_to"]), (pid, want["id"])
        for years, values, roles, _ in table.get("credits") or []:
            for v in covered(prog, years):
                assert {k: v["credits"][k] for k in values} == values and set(roles) <= set(v["credits"]["roles"]), (pid, years)
        for years, prefixes, *roles in table.get("accept") or []:  # 셋째는 그 역할에만
            for v in covered(prog, years):
                assert (v["accept_prefixes"], v.get("accept_roles")) == (list(prefixes), list(roles[0]) if roles else None), (pid, v["entry_years"])
        for year in table.get("split") or ():
            assert year in {v["entry_years"][0] for v in prog["versions"]}, (pid, year)
        for rid, years in (table.get("drop") or {}).items():
            assert not any(rid in rows_of(v) for v in covered(prog, years)), (pid, rid)
        answered = {w for w, a in (rr.READINGS.get(pid, {}).get("asked") or {}).items() if a is None}  # 새로 고친 물음의 답을 학과 글에서 찾은 것
        for word, ask in (table.get("asked") or {}).items():
            assert (ask in prog["ask_department"]) != any(w in ask for w in answered) if ask else not any(word in q for q in prog["ask_department"]), (pid, word)


def test_findings_rows_are_well_formed():
    """줄의 종류, 상태, 역할은 정해진 말이고, 새로 적은 글은 짐작하던 때의 말 없이 마침표로 끝나지 않는다"""
    for pid, table in rf.FINDINGS.items():
        facts = [f for value in (table.get("rows") or {}).values() for f in facts_of(value)] + [n["row"] for n in table.get("new") or []]
        for f in facts:
            assert f.get("status", "확인") in STATUS and f.get("type", "rule") in TYPES and set(f.get("applies_to") or []) | set(f.get("also") or ()) <= ROLES, (pid, f)
            assert not f.get("text") or not f["text"].endswith("."), (pid, f["text"])
        for _, _, roles, sources in table.get("credits") or []:
            assert set(roles) <= ROLES and set(roles.values()) <= STATUS and all(s["url"].startswith("https://") and s["accessed"] for s in sources), pid


def test_findings_courses_are_in_the_coursebooks():
    """손으로 옮겨 적은 과목 번호, 이름, 학점이 수강편람과 같다"""
    book = {}
    for path in sorted((ROOT / "data/history").glob("*.json")):
        for c in json.loads(path.read_text(encoding="utf-8")).get("courses", []):
            book.setdefault(c[0], set()).add((re.sub(r"[\s·.,:/()]", "", c[1]), c[3]))
    seen = {}

    def walk(x):
        if isinstance(x, dict) and "code" in x:
            seen[x["code"], x["name"]] = x
        elif isinstance(x, dict):
            [walk(v) for v in x.values()]
        elif isinstance(x, (list, tuple)):
            [walk(v) for v in x]

    walk(rf.FINDINGS)
    assert len(seen) > 150
    # 약학대학 2026년 12월 이수표준형태의 새 전공선택(update254). 편람에 나오면 다른 과목처럼 견준다
    coming = {code for code in (f"M2175.0{n}00" for n in range(167, 174)) if code not in book}
    for (code, name), c in ((k, c) for k, c in seen.items() if k[0] not in coming):
        assert (re.sub(r"[\s·.,:/()]", "", name), c["credits"]) in book.get(code, ()), (code, name, c["credits"], book.get(code))
        assert {a for a in c.get("alt_codes", []) if a not in book} <= {"650.1241"}, (code, name)  # 옛 시창청음 2: 모은 편람(2021-1부터)보다 앞선 번호


def test_apply_on_a_small_program(monkeypatch):
    """판을 나누고, 학점 상태를 역할마다 적고, 전공으로 인정하는 번호를 적고, 줄을 학번마다 고치고, 새 줄을 넣고, 다른 줄이 세는 줄을 빼고, 물음과 바뀐 점을 고친다"""
    doc = rf._doc("학과, 규정", "https://example.snu.ac.kr/", "1쪽")
    listed = rf.courses("100.101 가 3; 100.102 나 3 ~ 100.002; 100.103 다 3")
    assert listed[1] == {"code": "100.102", "name": "나", "credits": 3, "alt_codes": ["100.002"]}
    prog = {"id": "p-x", "sources": {"s1": {"title": "앞", "url": "u", "locator": "", "accessed": "2026-01-01"}},
            "ask_department": ["복수전공 필수 과목은?", "그대로 둘 물음", "졸업논문 요건?"], "change_points": [{"what": "2024학번부터 바뀜", "status": "부분"}],
            "versions": [{"entry_years": [2022, 2026], "note": "옛 쪽지", "credits": {"status": "부분", "src": ["s1"], "single": 60, "parallel": 45, "double": 39, "minor": 21}, "requirements": [
                {"id": "x-core", "type": "major_required", "applies_to": ["single", "parallel"], "text": "전공필수", "courses": listed[:2], "status": "부분", "note": "짐작", "src": ["s1"]},
                {"id": "x-double", "type": "double", "applies_to": ["double"], "text": "?", "min_credits": 39, "courses": [], "status": "부분", "note": "?", "extra": {"a": 1}, "src": ["s1"]},
                {"id": "x-gone", "type": "other", "applies_to": ["single"], "text": "또 센다", "courses": [], "status": "확인", "src": ["s1"]}]}]}
    monkeypatch.setitem(rf.FINDINGS, "p-x", {
        "split": (2025,),
        "credits": [((2022, 2026), {"double": 42}, {"double": "확인"}, (doc,))],
        "accept": [((2025, 2026), ("400.",))],
        "rows": {"x-core": [{"years": (2025, 2026), "also": ("double",), "more": rf.courses("100.103 다 3; 100.101 가 3"), "note": None, "status": "확인", "sources": (doc,)}],
                 "x-double": rf.whole("double", 42, "복수전공 42학점 이상", ("100.103",), src=(doc,))},
        "drop": {"x-gone": (2025, 2026)},
        "new": [{"after": "x-core", "years": (2022, 2024), "sources": (doc,), "row": rf.row("x-minor", "minor", "minor", "부전공 필수", count=1, courses_of="x-core", without=("100.102",))}],
        "asked": {"복수전공 필수": None, "졸업논문": "졸업논문을 언제 내는지"}, "ask": ["새 물음"],
        "notes": [((2025, 2026), "새 쪽지")],
        "changes": [("2024학번부터", {"status": "확인"}), (None, {"what": "2027년에 바뀜", "status": "확인"})]})
    done = rf.apply(prog)
    new, old = prog["versions"]
    assert (new["entry_years"], old["entry_years"], new["note"], old["note"]) == ([2025, 2026], [2022, 2024], "새 쪽지", "옛 쪽지")
    assert (new["accept_prefixes"], "accept_prefixes" in old) == (["400."], False)
    assert done == {"판 나눔": 1, "학점": 2, "인정 번호": 1, "줄": 3, "뺀 줄": 1, "새 줄": 1, "물음": 3, "바뀐 점": 2}
    core, was = rows_of(new)["x-core"], rows_of(old)["x-core"]
    key = core["src"][-1]
    assert prog["sources"][key] == doc and core["src"] == ["s1", key] and was["src"] == ["s1"]
    assert core["applies_to"] == ["single", "parallel", "double"] and "note" not in core and was["note"] == "짐작"
    assert [c["code"] for c in core["courses"]] == ["100.101", "100.102", "100.103"] and len(was["courses"]) == 2  # 이미 있는 번호는 다시 넣지 않는다
    double = rows_of(new)["x-double"]
    assert (double["min_credits"], double["src"], double["name"], double["sum"]) == (42, [key], "복수전공 전체 학점", {"of": "major", "not": ["100.103"]})
    assert "extra" not in double and "note" not in double
    assert "x-gone" not in rows_of(new) and "x-gone" in rows_of(old)
    minor = rows_of(old)["x-minor"]
    assert "x-minor" not in rows_of(new) and [c["code"] for c in minor["courses"]] == ["100.101"] and not {"courses_of", "without"} & set(minor)
    for v in prog["versions"]:
        cr = v["credits"]
        assert cr["double"] == 42 and cr["roles"] == {"double": {"status": "확인", "src": [key]}}
        assert (rl.credit_sure(cr, "double"), rl.credit_sure(cr, "minor"), rl.credit_src(cr, "single", "double")) == (True, False, ["s1", key])
    assert prog["ask_department"] == ["그대로 둘 물음", "졸업논문을 언제 내는지", "새 물음"]
    assert [c["status"] for c in prog["change_points"]] == ["확인", "확인"] and prog["change_points"][1]["what"] == "2027년에 바뀜"
    assert rf.apply({"id": "p-none", "versions": []}) == {}


def test_music_totals_are_counted():
    """음악대학의 전공 학점도 다른 학과처럼 합으로 센다(update244). 실기를 학기마다 반복하는데 앱이 같은 과목을 한 번만 세던 때에는 학생이 직접 더해야 했다"""
    music = {pid: p for pid, p in PROGS.items() if p["college"] == rl.MUSIC}
    assert len(music) >= 12 and all(rl.sums_major(p) for p in music.values())
    autos = []
    for pid, prog in music.items():
        for v in prog["versions"]:
            for r in v["requirements"]:
                assert "반복해 이수하는 과목은 학기마다" not in r["text"], (pid, r["id"])
                if r.get("auto") in ("major_total", "role_total"):
                    assert r["sum"]["of"] == "major" and not r["courses"] and rl.countable(r) == (r["status"] == "확인"), (pid, r["id"])
                    autos.append(r["id"])
    assert {"major-total", "minor-total"} <= set(autos)
    # 전공 학점이 모두 전공필수인 과정에는 전공 학점 줄을 따로 두지 않는다
    base = {"id": "p-m", "college": rl.MUSIC, "depts": [], "versions": [{"credits": {"status": "확인", "src": ["s1"], "single": 65, "parallel": 65}, "requirements": [
        {"id": "m-core", "type": "major_required", "status": "확인", "applies_to": ["single", "parallel"], "text": "전공필수 65학점", "min_credits": 65,
         "courses": [{"code": "650.3307", "name": "연주", "credits": 1, "times": 4}]}]}]}
    assert rl.add_major_totals(copy.deepcopy(base)) == 0
    more = copy.deepcopy(base)
    more["versions"][0]["credits"]["single"] = 70
    assert rl.add_major_totals(more) == 1 and rl.add_major_totals(more) == 0  # 다시 돌려도 같다
    [row] = [r for r in more["versions"][0]["requirements"] if r["id"] == "major-total"]
    assert row["sum"] == {"of": "major", "by_role": {"single": 70}} and row["text"] == "전공 70학점 이상(단일전공)"
    # 필수 과목과 전체 학점이 한 줄인 복수전공은 다른 단과대학처럼 둘로 나눈다. 여러 학기 수강하는 과목이 있으면 필수는 과목 수가 아니라 학기 수까지 곱한 학점이다
    listed = {"id": "m-double", "type": "double", "status": "확인", "applies_to": ["double"], "text": "복수전공 38학점", "min_credits": 38, "courses": [{"code": "650.3307", "name": "연주", "credits": 1}]}
    for times, count, credits in ((None, 1, None), (4, None, 4)):
        one = {"id": "p-m", "college": rl.MUSIC, "depts": ["국악과"], "versions": [{"requirements": [copy.deepcopy(listed)]}]}
        if times:
            one["versions"][0]["requirements"][0]["courses"][0]["times"] = times
        assert rc.split_whole(one) == 1
        need, whole = one["versions"][0]["requirements"]
        assert (need["name"], need["min_count"], need["min_credits"]) == ("복수전공 필수", count, credits)
        assert (whole["name"], whole["min_credits"], whole["sum"]["of"], whole["courses"]) == ("복수전공 전체 학점", 38, "major", [])
