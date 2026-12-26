"""여러 학기 수강하는 과목(update244): 학기 수 표(data/requirements/repeat_courses.json), 요건 줄에 적은 학기 수(scripts/requirement_repeats.py),
학기마다 한 과목으로 계산하는 앱(web/js/requirements.js perSemester). 앱은 tests/repeats_runner.mjs 로 돌려 본다."""

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import requirement_repeats as rr  # noqa: E402
import requirements_import as ri  # noqa: E402
import same_courses  # noqa: E402
import shared_majors  # noqa: E402
from test_requirements import REQ, load, node, programs  # noqa: E402

PROGS = programs()
NAMES = {name(p["program"]): pid for name in (ri.plain, str) for pid, p in PROGS.items()}  # 괄호를 뺀 이름으로도 찾는다
MOST = same_courses.repeats(REQ)
ROLES = ["single", "parallel", "double", "minor"]


def every_row():
    for pid, prog in PROGS.items():
        for v in prog["versions"]:
            for r in v["requirements"]:
                yield pid, prog, v, r


def row_of(name, rid, year):
    v = next(v for v in PROGS[NAMES[name]]["versions"] if v["entry_years"][0] <= year <= v["entry_years"][1])
    return next((r for r in v["requirements"] if r["id"] == rid), None)


# ---------------------------------------------------------------- 표와 자료

def test_table_of_repeated_courses():
    """번호마다 학점을 얻는 가장 많은 학기 수가 하나씩, 근거와 함께 있다. 편람에 있는 학사 과목이고, 앱이 칸의 번호를 한 자리로 쓰니 여덟 학기까지다"""
    table = load("repeat_courses.json")["courses"]
    codes = [c for x in table for c in x["codes"]]
    book = ri.history_courses(ri.HISTORY)
    assert len(codes) == len(set(codes)) == len(MOST) >= 60
    assert all(2 <= x["times"] <= rr.MOST and x["name"] and x["src"] and set(x) == {"codes", "name", "times", "src"} for x in table)
    assert [c for c in codes if c not in book] == [] and not any(".n" in c for c in codes)
    assert MOST["6531.2220"] == 8 and MOST["650.3307"] == 6 and MOST["M2183.000400"] == MOST["M1797.003200"] == 4  # 번호가 바뀐 과목은 같은 값


def test_table_reaches_the_app(tmp_path):
    """앱에는 course_map.json 의 repeat 으로 간다. 표가 없으면 빈 값"""
    assert same_courses.enrich({"rows": []}, REQ, same_courses.read_history(tmp_path)) == {"rows": [], "repeat": MOST}
    assert same_courses.enrich({"rows": []}, tmp_path) == {"rows": [], "repeat": {}}


def test_rows_say_how_many_semesters():
    """요건 줄마다 과목의 학기 수가 글과 같고 표를 넘지 않으며, 학점 × 학기 수의 합이 줄의 학점과 맞는다(problems)"""
    assert rr.problems(list(PROGS.values()), MOST) == []
    entries = [(r, c) for _, _, _, r in every_row() for c in r.get("courses") or [] if c.get("times")]
    assert len(entries) >= 500 and all(isinstance(c["times"], int) and c["times"] >= 2 for _, c in entries)
    assert not any("repeat_count" in (r.get("extra") or {}) for r, _ in entries)
    core = {c["name"]: c.get("times") for c in row_of("피아노과", "piano-core", 2025)["courses"]}
    assert core["피아노실기"] == 8 and core["연주"] == 4 and core["건반화성"] == 2 and core["서양음악사 1"] is None


def test_semesters_in_the_text():
    """글에서 그 과목의 학기 수를 읽는다. 다른 과목 이름의 일부이거나 학기 수가 없으면 모른다"""
    text = "전공필수 47학점: 피아노실기 8학기, 연주 4학기(1~2학년), 실내악앙상블(중주) 2개 학기, 국악관현악 4회, 관현악 1 3학기, 시창청음 1·2"
    assert [rr.said(text, n) for n in ("피아노실기", "연주", "실내악앙상블(중주)", "국악관현악", "관현악 1", "시창청음 1", "실기", "합창")] == [8, 4, 2, 4, 3, None, None, None]
    assert rr.said("전공필수: 국악지휘실기(또는 국악작곡실기) 8학기", "국악지휘실기") == 8
    double = "복수전공 38학점 이상: 필수 과목 7과목 11(국악사 1·2), 네 학기 반복 이수 과목 20(국악이론, 국악이론세미나, 연주), 전공선택 7"
    assert [rr.said(double, n) for n in ("국악이론", "국악이론세미나", "연주", "국악사 1")] == [4, 4, 4, None]
    assert rr.semesters("6532.1337:1-3 650.2246 650.1289:3-4") == ["6532.1337", "6532.1337.n2", "6532.1337.n3", "650.2246", "650.1289.n3", "650.1289.n4"]


def test_music_texts_count_semesters():
    """음악대학 글의 학기 수는 '연주 4개 학기'다. '연주 4학기'는 그 학기에 열리는 과목으로도 읽힌다(라이팅 12/25). 학기 이름은 그대로 둔다"""
    texts = ["건반화성 2학기, 실내앙상블(중주) 1학기", "3학년 1학기와 2학기에 수강, 2026년 2학기부터", "2025학년도 2학기에 폐지, 졸업연주(제8학기 전공실기)"]
    prog = {"college": "음악대학", "versions": [{"requirements": [{"text": t} for t in texts]}]}
    assert rr.count_texts(prog) == 1 and [r["text"] for r in prog["versions"][0]["requirements"]] == ["건반화성 2개 학기, 실내앙상블(중주) 1개 학기", *texts[1:]]
    prog["college"] = "인문대학"
    prog["versions"][0]["requirements"][0]["text"] = texts[0]
    assert rr.count_texts(prog) == 0
    shown = [(p["program"], r["id"], t) for _, p, _, r in every_row() if p["college"] == "음악대학"
             for t in (r["text"], (r.get("spare") or {}).get("text"), (r.get("spare") or {}).get("cond"), (r.get("sum") or {}).get("cond")) if t]
    assert len(shown) > 400 and not [x for x in shown if rr._COUNT.search(x[2])]


def test_steps_on_a_made_program(monkeypatch):
    """줄에 학기 수를 적는 단계와, 자료가 어긋나면 알려 주는 단계"""
    row = lambda rid, text, courses, **kw: {"id": rid, "type": "major_required", "status": "확인", "text": text, "min_count": None, "min_credits": None, "courses": courses, **kw}
    c = lambda code, name, credits=1, **kw: {"code": code, "name": name, "credits": credits, **kw}
    prog = {"id": "p", "program": "가전공", "versions": [{"entry_years": [2023, 2026], "requirements": [
        row("core", "전공필수 9학점: 실기 4학기, 이론", [c("S", "실기", 2), c("T", "이론")], min_count=2, min_credits=9, extra={"repeat_count": 4}),
        row("hand", "전공필수 표와 같음", [c("S", "실기", 2)]), row("pair", "합주 1·2", [c("E1", "합주 1"), c("E2", "합주 2")], min_count=2),
        row("rule", "실기는 4학기", [c("S", "실기", 2)], type="rule")]}]}
    monkeypatch.setattr(rr, "ROWS", {("p", "hand"): [((2023, 2026), {"S": 3})], ("p", "pair"): [((2023, 2026), {"E1": 1})]})
    monkeypatch.setattr(rr, "SPARE", {("p", "core"): [((2023, 2026), ("parallel",), "S:3-4", "까닭", {"partner": {"outside": True}})]})
    monkeypatch.setattr(rr, "SECOND", {"E2": "E1"})
    most = {"S": 4, "E1": 2}
    assert rr.apply(prog, most) == 2 and rr.problems([prog], most) == []
    core, hand, pair, rule = prog["versions"][0]["requirements"]
    assert core["courses"][0]["times"] == 4 and core["min_count"] is None and core["extra"] is None and rr.total(core) == 9
    assert core["spare"] == {"codes": ["S.n3", "S.n4"], "cond": "까닭", "roles": ["parallel"], "partner": {"outside": True}}
    assert hand["courses"][0]["times"] == 3 and pair["courses"][1]["alt_codes"] == ["E1.n2"] and "times" not in rule["courses"][0]
    before = json.dumps(prog, ensure_ascii=False)
    rr.apply(prog, most)
    assert json.dumps(prog, ensure_ascii=False) == before  # 다시 돌려도 그대로다
    assert any("표에는 2학기까지" in x for x in rr.problems([prog], {"S": 2, "E1": 2}))
    core["text"] = "전공필수 9학점: 실기 3학기, 이론"
    assert any("글에는 3학기인데 4학기로" in x for x in rr.problems([prog], most))
    core.update(text="전공필수 10학점: 실기 4학기, 이론", min_credits=10)
    assert any("합 9이 줄의 10학점과" in x for x in rr.problems([prog], most))
    core.update(text="전공필수: 실기, 이론", min_credits=None)
    del core["courses"][0]["times"], core["spare"]
    said = rr.problems([prog], most)
    assert any("몇 학기 인정하는지 모른다" in x for x in said) and any("SPARE" in x for x in said)
    monkeypatch.setattr(rr, "ROWS", {("p", "없는 줄"): [((2023, 2026), {"S": 3})]})
    assert any("쓰이지 않았다" in x for x in rr.problems([prog], most))


def test_music_majors_have_their_own_numbers():
    """학과 하나를 나눠 쓰는 음악대학의 전공은 제 실기의 번호로 갈린다(앱이 지난 시간표로 전공을 짐작하고, 로드맵이 제 학과의 전공선택을 먼저 고른다)"""
    depts, book = load("catalog.json")["depts"], ri.history_courses(ri.HISTORY)
    for name, (dept, own) in shared_majors.MUSIC.items():
        assert next(x["prefixes"] for x in depts[dept]["programs"] if x["id"] == NAMES[name]) == own, name
        assert any(code.startswith(tuple(own)) for code in book), name
    music = {ri.plain(p["program"]) for p in PROGS.values() if p["college"] == "음악대학"}
    assert set(shared_majors.MUSIC) <= music and all(PROGS[NAMES[n]]["depts"] for n in music)


def test_korean_music_credits_by_year():
    """국악과의 전공 학점은 학사 내규의 학번별 표대로다. 다른 전공과 함께 이수하면 필수 전공선택이 6학점(기악)이나 4학점으로 줄고, 그때의 합(전공필수 + 6이나 4 + 전공선택 8)은 표에 없어 확인 필요다"""
    table = {"기악": [76, 74, 65, 61, 56, 56, 60, 60], "성악": [68, 69, 63, 61, 56, 56, 60, 60], "이론": [72, 72, 65, 63, 56, 56, 60, 60], "작곡": [75, 74, 65, 65, 59, 59, 61], "지휘": [75, 74, 65, 65, 59, 59, 61]}
    cut = {"기악": 2022, "성악": 2021, "이론": 2022, "작곡": 2020, "지휘": 2020}  # 필수 전공선택이 줄어드는 마지막 학번
    for major, credits in table.items():
        name = f"국악과 {major}전공"
        for year, n in enumerate(credits, 2019):
            total, less, chosen = (row_of(name, rid, year) for rid in ("major-total", "major-total-unsure", "korean-req-elective-parallel"))
            assert total["status"] == "확인" and total["sum"]["by_role"]["single"] == n, (name, year)
            if year > cut[major]:
                assert total["sum"]["by_role"]["parallel"] == n and less is None and chosen is None, (name, year)
            else:
                all_, few = row_of(name, "korean-req-elective", year), 6 if major == "기악" else 4
                assert all_["applies_to"] == ["single"] and chosen["applies_to"] == ["parallel"] and chosen["min_credits"] == few and chosen["status"] == "확인", (name, year)
                assert less["status"] == "부분" and less["sum"]["by_role"] == {"parallel": row_of(name, "korean-core", year)["min_credits"] + few + 8}, (name, year)


# ---------------------------------------------------------------- 앱(node)

def c(code, credits=3, **kw):
    return {"code": code, "name": code, "credits": credits, **kw}


def made(*rows, pid="t", college="가대학"):
    """지어낸 과정 하나(판 하나). 줄에는 바꿀 것만 적는다"""
    base = {"type": "major_required", "status": "확인", "applies_to": ROLES, "min_count": None, "min_credits": None, "courses": [], "src": []}
    return {"id": pid, "program": pid, "college": college, "unit": pid, "kind": "major", "version_key": "entry", "depts": ["가학과"], "code_prefixes": [], "exists_for": [2019, 2026], "sources": {},
            "versions": [{"entry_years": [2019, 2026], "basis": "입학년도", "credits": {"grad": 40}, "requirements": [{**base, "text": r["id"], "name": r["id"], **r} for r in rows]}]}


def took(*xs):
    """'번호:학기[:성적[:학점]]' → 들은 과목(성적은 A0, 학점은 2). 학기가 '체크'면 요건 시트에서 체크한 것"""
    out = []
    for x in xs:
        code, term, grade, credits = [*x.split(":"), "", ""][:4]
        out.append({"code": code, "name": code, "credits": int(credits or 2), "dept": "", "cls": "", "term": None, "grade": None, "checked": True} if term == "체크" else
                   {"code": code, "name": code, "credits": int(credits or 2), "dept": "가학과", "cls": "전필", "term": term, "grade": grade or "A0", "status": "taken"})
    return out


# 실기 P 는 네 학기, 합주 E 는 두 학기, 이론 T 는 한 번
SOLO = made({"id": "필수", "min_credits": 13, "courses": [c("P", 2, times=4), c("E", 1, times=2), c("T")]}, {"id": "합", "type": "other", "sum": {"of": "major", "by_role": {r: 16 for r in ROLES}}})
TIMES = {"P": 4, "E": 2}
OPEN = {"years": [2021, 2026], "courses": {k: [1, "111111", "111111", "전필"] for k in "PETNQ"}}


def ask(tmp_path, *cases):
    """사례: (과정이나 [(과정, 역할)], 들은 과목, 나머지). 학번은 나머지의 year, 없으면 24학번"""
    out = []
    for prog, records, *more in cases:
        extra = {"year": 2024, **(more[0] if more else {})}
        picks = [{"program": p, "role": role, "entryYear": extra["year"]} for p, role in (prog if isinstance(prog, list) else [(prog, "single")])]
        out.append({"picks": picks, "records": records, "repeat": TIMES, "offers": OPEN, **extra})
    (tmp_path / "repeats.json").write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    run = subprocess.run(["node", str(ROOT / "tests" / "repeats_runner.mjs"), str(ROOT), str(tmp_path / "repeats.json")], capture_output=True, text=True, encoding="utf-8")
    assert run.returncode == 0, run.stderr[-1500:]
    return json.loads(run.stdout)


@node
def test_each_semester_is_a_course(tmp_path):
    """한 학기가 과목 하나다: 학점은 학기마다 더하고, 줄은 '학점'으로 말하고, 시트에는 저마다의 학기가 적힌다"""
    [x, ticked] = ask(tmp_path, (SOLO, took("P:2024-1", "P:2024-2:B0", "P:2025-1", "E:2024-1::1", "T:2024-2::3")),
                      (SOLO, took("P:2024-1", "P.n2:체크", "P.n4:체크", "E:체크::1")))
    assert x["lists"]["필수"] == ["P", "P.n2", "P.n3", "P.n4", "E", "E.n2", "T"]
    assert x["credits"] == {"t": 10} and x["total"] == 10 and x["taken"] == ["P", "P.n2", "P.n3", "E", "T"]
    assert x["rows"]["필수"]["value"] == "3학점 남음" and x["rows"]["필수"]["summary"] == "13학점 중 10학점 · 3학점 남음"
    assert x["rows"]["필수"]["courses"][:4] == [["P", True, "2학점 · 2024년 1학기"], ["P.n2", True, "2학점 · 2024년 2학기"], ["P.n3", True, "2학점 · 2025년 1학기"], ["P.n4", False, "2학점"]]
    assert [y[0] for y in x["rows"]["합"]["courses"]] == ["P", "P.n2", "P.n3", "E", "T"] and x["rows"]["합"]["courses"][1][2] == "2학점 · 2024년 2학기"  # 합 줄의 시트도
    assert x["gpa"]["major"]["credits"] == 10 and x["gpa"]["major"]["gpa"] == 3.8 and x["rows"]["합"]["value"] == "6학점 남음"
    assert ticked["taken"] == ["P", "P.n2", "P.n4", "E"] and ticked["rows"]["필수"]["value"] == "6학점 남음"


@node
def test_retakes_of_a_repeated_course(tmp_path):
    """다시 수강한 F 는 재수강, 한 학기에 둘이면 하나, 학점을 얻는 학기 수를 넘으면 C+ 이하부터 빠진다. 한 번만 듣는 과목은 전처럼 마지막 것만 남는다"""
    failed, last, over, many, twice, more = ask(
        tmp_path, (SOLO, took("P:2024-1:F", "P:2024-2", "P:2025-1:C0", "T:2024-1:C0:3", "T:2025-1:A0:3")), (SOLO, took("P:2024-1", "P:2024-2:F")),
        (SOLO, took("P:2023-1:B0", "P:2023-2:C0", "P:2024-1", "P:2024-2", "P:2025-1")), (SOLO, took(*[f"P:20{y}-{h}" for y in (22, 23, 24) for h in (1, 2)])),
        (SOLO, took("P:2024-1:B0", "P:2024-1:F")), (SOLO, took("P:2024-1", "P:2024-2", "P:2025-1", "P.n2:체크", "P.n4:체크")))
    assert failed["keys"] == [["P", "2024-2", 2], ["P.n2", "2025-1", 2], ["T", "2025-1", 3]] and failed["replaced"] == [["P", "2024-1", "2024-2"], ["T", "2024-1", "2025-1"]]
    assert last["keys"] == [["P", "2024-1", 2], ["P.n2", "2024-2", 0]] and last["taken"] == ["P"]  # F 는 들은 과목이 아니라서 로드맵이 다시 넣는다
    assert over["replaced"] == [["P", "2023-2", "2024-1"]] and [k for k, *_ in over["keys"]] == ["P", "P.n2", "P.n3", "P.n4"]
    assert many["credits"] == {"t": 8} and [t for _, t, _ in many["replaced"]] == ["2022-1", "2022-2"]
    assert twice["keys"] == [["P", "2024-1", 2]] and len(twice["replaced"]) == 1
    assert more["taken"] == ["P", "P.n2", "P.n3", "P.n4"]  # 체크한 칸은 시간표에 있는 학기 수보다 뒤의 것만


@node
def test_ticked_semesters_and_timetables(tmp_path):
    """체크해 둔 학기는 새 학기의 시간표가 들어와도 남고(그만큼 는다), 체크해 둔 학기의 시간표를 나중에 넣으면 두 번 세지 않는다: 둘을 더해 입학한 뒤 지난 학기 수를 넘는 만큼 앞의 체크가 빠진다"""
    now = lambda term, **kw: {"now": term, "year": 2025, **kw}
    first, next_, later, some, eight, failed, old = ask(
        tmp_path, (SOLO, took("P:2026-2", "P.n2:체크", "P.n3:체크"), now("2026-2")), (SOLO, took("P:2026-2", "P:2027-1", "P.n2:체크", "P.n3:체크"), now("2027-1")),
        (SOLO, took("P:2025-1", "P:2025-2", "P:2026-1", "P:체크", "P.n2:체크", "P.n3:체크"), now("2026-1")), (SOLO, took("P:2025-1", "P:2026-1", "P:체크", "P.n2:체크"), now("2026-1")),
        (SOLO, took("P:2026-1", "P:2026-2", "P:2027-1", "P.n3:체크", "P.n4:체크"), now("2027-1")), (SOLO, took("P:2026-1", "P:2026-2:F", "P.n2:체크"), now("2026-2")),
        (SOLO, took("P:2026-2", "P:2027-1", "P.n2:체크", "P.n3:체크"), {"year": 2025}))
    assert first["keys"] == [["P", "2026-2", 2], ["P.n2", None, 2], ["P.n3", None, 2]] and first["fixed"] == ["P"]
    assert next_["keys"] == [["P", "2026-2", 2], ["P.n4", "2027-1", 2], ["P.n2", None, 2], ["P.n3", None, 2]] and next_["fixed"] == ["P", "P.n4"] and next_["credits"] == {"t": 8}
    assert later["credits"] == {"t": 6} and later["fixed"] == ["P", "P.n2", "P.n3"]  # 세 학기를 체크했다가 그 시간표를 넣었다
    assert some["keys"] == [["P", "2025-1", 2], ["P.n3", "2026-1", 2], ["P.n2", None, 2]]  # 세 학기 가운데 시간표가 둘
    assert eight["credits"] == {"t": 8} and eight["fixed"] == ["P", "P.n2", "P.n3"]  # 학점은 네 학기까지
    assert failed["keys"] == [["P", "2026-1", 2], ["P.n3", "2026-2", 0], ["P.n2", None, 2]] and failed["taken"] == ["P", "P.n2"]
    assert old["credits"] == {"t": 6} and old["fixed"] == ["P", "P.n2"]  # 지금 학기를 안 주면 시간표의 학기가 앞 칸부터


@node
def test_one_line_for_each_repeated_course(tmp_path):
    """요건 시트의 줄(디자인 247판): 학기마다인 칸을 과목마다 한 줄로 묶는다. 모두 수강해야 하는지, 시간표에 있는 학기와 체크한 학기, 고를 수 있는 학기 수, 줄의 글이 함께 간다"""
    choice = made({"id": "선택", "type": "major_choose", "min_credits": 4, "courses": [c("N", 2), c("Q", 2), c("P", 2, times=4)]})
    now = {"now": "2026-2", "year": 2025}
    empty, some, full, few, chosen = ask(
        tmp_path, (SOLO, [], now), (SOLO, took("P:2026-1", "P:2026-2", "P:체크", "E:체크::1", "T:2025-1::3"), now), (SOLO, took("P:2025-1", "P:2025-2", "P:2026-1", "P:2026-2"), now),
        (SOLO, took("P:2026-1", "P:2026-2"), {"now": "2026-2", "year": 2026}), (choice, took("P:2025-1"), now))
    line = lambda code, of, every, text, **kw: {"code": code, "of": of, "every": every, "taken": [], "ticked": 0, "count": 0, "most": of, "text": text, "when": None, **kw}
    assert empty["elapsed"] == 4 and empty["lines"]["필수"] == [line("P", 4, True, "2학점씩 4개 학기"), line("E", 2, True, "1학점씩 2개 학기"), "T"] and empty["lines"]["합"] == []
    assert some["lines"]["필수"] == [line("P", 4, True, "2학점씩 4개 학기", taken=["2026-1", "2026-2"], ticked=1, count=3, when={"text": "2026년 1~2학기, 직접 체크 1개 학기", "said": "2026년 1학기와 2학기, 직접 체크 1개 학기"}),
                                   line("E", 2, True, "1학점씩 2개 학기", ticked=1, count=1), "T"]
    # 수강한 과목만 모은 시트: 기준이 없는 목록(every 가 null)이고 한 학기만 수강한 과목은 보통 줄이다
    assert some["ticks"] == ["P", "E"] and empty["ticks"] == []  # '체크한 과목': 시간표에 있는 T 는 없다
    assert some["lines"]["합"] == [line("P", 3, None, "2학점씩 3개 학기", taken=["2026-1", "2026-2"], ticked=1, count=3, most=3, when=some["lines"]["필수"][0]["when"]), "E", "T"]
    assert full["lines"]["필수"][0]["when"]["text"] == "2025년 1~2학기, 2026년 1~2학기" and full["lines"]["필수"][0]["count"] == 4
    assert few["elapsed"] == 2 and few["lines"]["필수"][0]["most"] == 2  # 지난 학기가 모두 시간표에 있으면 더 골라도 학점이 되지 않는다
    assert chosen["lines"]["선택"] == ["N", "Q", line("P", 4, False, "2학점씩 4개 학기까지", taken=["2025-1"], count=1, when={"text": "2025년 1학기", "said": "2025년 1학기"})]


@node
def test_choosing_how_many_semesters(tmp_path):
    """줄에서 학기 수를 고르면 시간표에 있는 학기를 뺀 만큼 앞 칸부터 체크하고, 그 과목의 다른 체크는 푼다. 어느 칸인지는 엔진이 정한다"""
    now = {"now": "2026-2", "year": 2025}
    first, fewer, none, more, holes = ask(
        tmp_path, (SOLO, [], {**now, "tick": ["필수", "P", 3]}), (SOLO, took("P:체크", "P.n2:체크", "P.n3:체크", "T:체크::3"), {**now, "tick": ["필수", "P", 2]}),
        (SOLO, took("P:체크", "P.n2:체크", "T:체크::3"), {**now, "tick": ["필수", "P", 0]}), (SOLO, took("P:2026-1", "P:2026-2", "P:체크"), {**now, "tick": ["필수", "P", 4]}),
        (SOLO, took("P.n4:체크"), {**now, "tick": ["필수", "P", 2]}))
    assert first["ticked"]["checks"] == ["P", "P.n2", "P.n3"] and first["ticked"]["line"]["count"] == 3
    assert fewer["ticked"]["checks"] == ["T", "P", "P.n2"] and none["ticked"]["checks"] == ["T"] and none["ticked"]["line"]["count"] == 0
    assert more["ticked"]["checks"] == ["P", "P.n2"] and more["ticked"]["line"]["count"] == 4 and more["ticked"]["line"]["when"]["text"] == "2026년 1~2학기, 직접 체크 2개 학기"
    assert holes["lines"]["필수"][0]["count"] == 1 and holes["ticked"]["checks"] == ["P", "P.n2"]


@node
def test_timetables_fill_the_front_semesters(tmp_path):
    """뒤 칸만 체크해 둔 학생의 시간표가 다 들어오면 시간표의 학기가 앞 칸부터 찬다(전에는 바꾼 체크의 뒤 칸에 들어가 두 학기를 세는 줄이 하나 모자랐다)"""
    prog = made({"id": "필수", "min_credits": 4, "courses": [c("P", 2, times=2)]})
    [x] = ask(tmp_path, (prog, took("P:2025-1", "P:2025-2", "P.n4:체크"), {"now": "2025-2", "year": 2025}))
    assert x["fixed"] == ["P", "P.n2"] and x["ticks"] == [] and x["rows"]["필수"]["value"] == "충족"


@node
def test_semesters_mixed_with_another_course(tmp_path):
    """학기마다 둘 가운데 하나를 수강하는 과목(update270): 섞어 수강해도 학기를 차례로 더한다. 전에는 칸마다 두 과목의 같은 차례만 봐서, 앞 학기에 하나를 수강하고 뒤에 다른 것을 수강하면 모자라게 나왔다"""
    prog = made({"id": "필수", "min_credits": 11, "courses": [c("P", 2, times=4, alt_codes=["Q"], or_codes=["Q"]), c("T")]})
    now = {"repeat": {"P": 4, "Q": 4}, "now": "2026-2", "year": 2024}
    mixed, other, over, failed, later, gap, up, down, plan = ask(
        tmp_path, (prog, took("P:2024-1", "Q:2024-2", "Q:2025-1", "P:2025-2"), now), (prog, took("Q:2024-1", "Q:2024-2", "Q:2025-1"), now),
        (prog, took("P:2024-1", "P:2024-2", "Q:2025-1", "Q:2025-2", "Q:2026-1"), now), (prog, took("P:2024-1:F", "Q:2024-2", "P:2025-1", "Q:2025-2:F"), now),
        (prog, took("P:2024-1", "P:2024-2:F", "Q:2025-1", "Q:2025-2", "Q:2026-1"), now), (prog, took("P:2024-1", "P:2024-2", "Q:2025-1", "Q.n4:체크"), now),
        (prog, took("P:2024-1", "Q:2024-2", "Q.n2:체크"), {**now, "tick": ["필수", "P", 4]}), (prog, took("P:2024-1", "Q:2024-2", "Q.n2:체크", "Q.n3:체크"), {**now, "tick": ["필수", "P", 2]}),
        (prog, took("P:2026-1", "Q:2026-2"), {**now, "year": 2026, "to": "2028-2"}))
    said = lambda x: (x["rows"]["필수"]["value"], x["lines"]["필수"][0]["taken"], x["lines"]["필수"][0]["count"])
    assert said(mixed) == ("3학점 남음", ["2024-1", "2024-2", "2025-1", "2025-2"], 4) and said(other) == ("5학점 남음", ["2024-1", "2024-2", "2025-1"], 3)
    assert said(over) == ("3학점 남음", ["2024-1", "2024-2", "2025-1", "2025-2"], 4) and over["credits"] == {"t": 10}  # 네 학기를 넘은 것은 줄에서만 빠진다
    assert said(failed) == ("7학점 남음", ["2024-2", "2025-1"], 2) and said(later) == ("3학점 남음", ["2024-1", "2025-1", "2025-2", "2026-1"], 4)  # F 를 받은 학기의 자리도 다른 과목으로 채운다
    assert said(gap) == ("3학점 남음", ["2024-1", "2024-2", "2025-1"], 4)  # 가운데 칸이 비어 있어도 체크해 둔 뒤 칸을 센다
    assert up["ticked"]["checks"] == ["P", "P.n2"] and up["ticked"]["line"]["count"] == 4 and down["ticked"]["checks"] == [] and down["ticked"]["line"]["count"] == 2  # 다른 과목으로 체크해 둔 학기도 그 줄의 체크다
    assert plan["plan"]["ok"] and sorted(x for xs in plan["plan"]["terms"].values() for x in xs) == ["P.n3", "P.n4", "T"]  # 로드맵은 남은 두 학기만 넣는다
    # 실제 과정: 작곡과 지휘전공(지휘자를 위한 피아노가 2021-2 에 생기기 전에는 선택실기), 국악과 지휘전공(국악지휘실기는 2020-1 이 마지막), 전자음악 실기를 섞어 수강하는 작곡전공
    real = lambda year, now, **kw: {"repeat": None, "offers": None, "year": year, "now": now, **kw}
    piano, korean, composer = ask(
        tmp_path, ("p-101b786d", took(*[f"M2183.000100:{t}::1" for t in ("2020-1", "2020-2", "2021-1")], "M2183.003200:2021-2::1"), real(2020, "2021-2")),
        ("p-4ccd7012", took("6543.1258:2019-2", "6543.1258:2020-1", "6544.1259:2020-2", "6544.1259:2021-1"), real(2019, "2021-1")),
        ("p-a0bdc6e6", took("6521.2220:2025-1", "6521.2240:2025-2", "6521.2240:2026-1", "6521.2240:2026-2"), real(2025, "2026-2", to="2028-2")))
    for x, row, code, credits, terms in ((piano, "cond-core", "M2183.003200", 4, "2020-1 2020-2 2021-1 2021-2"), (korean, "korean-core", "6543.1258", 8, "2019-2 2020-1 2020-2 2021-1"),
                                         (composer, "comp-core", "6521.2220", 8, "2025-1 2025-2 2026-1 2026-2")):
        [line] = [y for y in x["lines"][row] if isinstance(y, dict) and y["code"] == code]
        assert (line["count"], line["taken"]) == (4, terms.split()) and list(x["credits"].values()) == [credits]
    assert sum(x.startswith(("6521.2220", "6521.2240")) for xs in composer["plan"]["terms"].values() for x in xs) == 4  # 여덟 학기 가운데 남은 네 학기


@node
def test_lines_of_real_programs(tmp_path):
    """여러 학기 수강하는 과목이 있는 과정에서: 묶은 줄의 학기 수를 더하면 줄이 계산한 과목 수이고, 고를 수 있는 학기 수는 어느 것을 골라도 그 수로 계산된다"""
    asks = []
    for pid, prog in PROGS.items():
        years = range(*(lambda lo, hi: (lo, hi + 1))(*(prog.get("exists_for") or [2019, 2026])))
        for year in sorted({y for y in (2021, 2024, 2025) if y in years}):
            v = next((v for v in prog["versions"] if v["entry_years"][0] <= year <= v["entry_years"][1]), None)
            many = [x for r in (v or {"requirements": []})["requirements"] for x in r.get("courses") or [] if x.get("times")]
            if not many:
                continue
            records = [r for i, x in enumerate({x["code"]: x for x in many}.values()) for r in took(*[f"{x['code']}:{t}" for t in ("2025-2", "2026-1", "2026-2")[:i % 4]], *([f"{x['code']}:체크"] if i % 3 == 0 else []))]
            role = "double" if prog["kind"] == "multi" else "single"
            asks.append((pid, year, ([(pid, role)], records, {"now": "2026-2", "repeat": None, "offers": None, "year": year, "every": True})))
    got = [x["every"] for x in ask(tmp_path, *(a for _, _, a in asks))]
    assert [(pid, year, x["wrong"]) for (pid, year, _), x in zip(asks, got) if x["wrong"]] == []
    assert len(asks) >= 40 and sum(x["lines"] for x in got) >= 150 and sum(x["picks"] for x in got) >= 600


@node
def test_courses_left_out_by_a_condition(tmp_path):
    """학생이 아는 조건에 따라 듣지 않아도 되는 과목(spare)만 남으면 확인 필요다. 함께 이수하는 전공으로 정해지면(partner) 앱이 빼거나 남긴다"""
    courses = [c("P", 2, times=4), c("T")]
    known = made({"id": "필수", "min_credits": 11, "courses": courses, "spare": {"codes": ["P.n3", "P.n4"], "cond": "까닭"}})
    main = made({"id": "필수", "min_credits": 11, "courses": courses, "applies_to": ["parallel"], "spare": {
        "codes": ["P.n3", "P.n4"], "cond": "까닭", "roles": ["parallel"], "text": "줄인 글", "partner": {"outside": True, "double": False, "minor": False}}},
        {"id": "합", "type": "other", "applies_to": ["parallel"], "min_credits": 20, "sum": {"of": "major", "partner": {"double": 20, "minor": 20, "outside": 14}, "floor": 14, "cond": "까닭"}})
    near, far = made({"id": "x"}, pid="near"), made({"id": "x"}, pid="far", college="나대학")
    joint = {**made({"id": "x"}, pid="joint", college=""), "unit": "연합전공"}
    half, whole = took("P:2024-1", "P:2024-2", "T:2024-1::3"), took("P:2024-1", "T:2024-1::3")
    a, b, *with_ = ask(tmp_path, (known, half), (known, whole), *(([(main, "parallel"), (other, role)], half) for other, role in ((far, "double"), (near, "double"), (far, "minor"), (joint, "double"))))
    assert a["rows"]["필수"]["value"] == "확인 필요" and a["rows"]["필수"]["because"] == "까닭" and b["rows"]["필수"]["value"] == "6학점 남음"
    outside, inside, minor, unknown = ([x["rows"][k]["value"] for k in ("필수", "합")] for x in with_)
    assert outside == ["충족", "7학점 남음"] and with_[0]["rows"]["필수"]["text"] == "줄인 글"
    assert inside == minor == ["4학점 남음", "13학점 남음"] and unknown == ["확인 필요", "13학점 남음"]


@node
def test_electives_without_the_required_semesters(tmp_path):
    """전공필수 줄이 세는 학기를 뺀 합(sum.but): 필수가 두 학기인 실기를 세 학기 들으면 셋째 학기는 전공선택이다"""
    prog = made({"id": "필수", "min_credits": 4, "courses": [c("P", 2, times=2)]}, {"id": "선택", "type": "major_elective", "min_credits": 6, "sum": {"of": "major", "but": ["필수"]}})
    [x] = ask(tmp_path, (prog, took("P:2024-1", "P:2024-2", "P:2025-1", "N:2024-1::3")))
    assert x["rows"]["필수"]["value"] == "충족" and x["rows"]["선택"]["value"] == "1학점 남음"
    assert [y[0] for y in x["rows"]["선택"]["courses"]] == ["P.n3", "N"]


@node
def test_roadmap_puts_one_in_each_semester(tmp_path):
    """로드맵은 한 학기에 하나씩 앞 칸부터 놓는다. 남은 학기가 모자라면 남는 만큼 까닭과 함께 빠지고, 못 받은 학기는 다시 들어온다"""
    full, short, again, moved, onto = ask(
        tmp_path, (SOLO, [], {"to": "2028-2"}), (SOLO, [], {"to": "2028-1"}), (SOLO, took("P:2025-1", "P:2025-2:F", "E:2025-1::1"), {"to": "2028-2"}),
        (SOLO, [], {"to": "2029-2", "moves": {"P.n2": "2029-1"}}), (SOLO, [], {"to": "2029-2", "moves": {"P.n2": "2028-1"}}))
    where = lambda x: {code: t for t, codes in x["plan"]["terms"].items() for code in codes}
    assert full["plan"]["ok"] and full["plan"]["terms"] == {"2027-1": ["P", "E", "T"], "2027-2": ["P.n2", "E.n2"], "2028-1": ["P.n3"], "2028-2": ["P.n4"]}
    assert full["plan"]["after"] == {} and set(full["plan"]["kinds"].values()) == {"required"}  # 칸끼리는 선이수가 아니다
    assert not short["plan"]["ok"] and short["plan"]["left"] == [["P.n4", "times", "한 학기에 한 번씩 수강할 학기가 모자라요"]]
    assert {k: t for k, t in where(again).items() if k[0] in "PE"} == {"P.n2": "2027-1", "P.n3": "2027-2", "P.n4": "2028-1", "E.n2": "2027-1"}
    assert where(moved)["P.n2"] == "2029-1" and sum(k.startswith("P") for k in where(moved)) == 4 and moved["plan"]["moved"][0]["reason"] is None
    assert onto["plan"]["moved"][0]["reason"] == "clash" and where(onto)["P.n2"] == "2028-1"  # 옮기는 것은 막지 않고 까닭을 말한다


@node
def test_roadmap_of_courses_not_opened_lately(tmp_path):
    """요즘 열리지 않은 과목은 마지막 학년에 두지만, 여러 학기 수강하는 과목은 그 학기 수가 들어갈 학년부터 둔다"""
    prog = made({"id": "필수", "min_credits": 11, "courses": [c("P", 2, times=4), c("T")]})
    [x] = ask(tmp_path, (prog, [], {"to": "2030-2", "offers": {"years": [2021, 2026], "courses": {"Q": [1, "111111", "111111", "전필"]}}}))
    assert {t: codes for t, codes in x["plan"]["terms"].items() if codes} == {"2029-1": ["P"], "2029-2": ["P.n2"], "2030-1": ["P.n3", "T"], "2030-2": ["P.n4"]}


@node
def test_alternatives_show_only_the_next_semester(tmp_path):
    """바꿀 과목에는 여러 학기 수강하는 과목의 다음 칸 하나만 나온다"""
    prog = made({"id": "선택", "type": "major_choose", "min_credits": 4, "courses": [c("N", 2), c("Q", 2), c("P", 2, times=4)]})
    [x, y] = ask(tmp_path, (prog, [], {"to": "2028-2"}), (prog, took("P:2025-1"), {"to": "2028-2"}))
    alts = {a for xs in x["plan"]["alts"].values() for a in xs}
    assert len(x["plan"]["kinds"]) == 2 and x["plan"]["ok"]
    planned = {k for k in x["plan"]["kinds"] if k.startswith("P")}
    assert {a for a in alts if a.startswith("P")} <= {"P", *(f"P.n{len(planned) + 1}",)} and "P.n4" not in alts
    assert "P" not in {a for xs in y["plan"]["alts"].values() for a in xs} | set(y["plan"]["kinds"])


@node
def test_roadmaps_of_real_programs(tmp_path):
    """여러 학기 수강하는 과목이 있는 과정(음악대학, 미술대학, 체육교육과)의 로드맵: 학번마다 목표 학기까지 다 들어가고, 한 학기에 같은 과목이 둘 있지 않다"""
    pids = sorted({pid for pid, prog, _, r in every_row() if prog["kind"] == "major" and any(c.get("times") for c in r.get("courses") or [])})
    asks = [(pid, year) for pid in pids for year in (2023, 2025) if (PROGS[pid].get("exists_for") or [2019, 2026])[1] >= year]
    got = ask(tmp_path, *(([(pid, "single")], [], {"to": "2030-2", "offers": None, "repeat": None, "year": year}) for pid, year in asks))
    assert len(pids) >= 15
    for (pid, year), x in zip(asks, got):
        for term, codes in x["plan"]["terms"].items():
            plain = [k.partition(".n")[0] if k[-3:-1] == ".n" else k for k in codes]
            assert len(plain) == len(set(plain)), (PROGS[pid]["program"], year, term, codes)
        assert not [y for y in x["plan"]["left"] if y[1] == "times"], (PROGS[pid]["program"], year, x["plan"]["left"])
    solo = dict(zip(asks, got))[(NAMES["피아노과"], 2025)]["plan"]
    assert solo["ok"] and [sum(k.startswith("6531.2220") for k in codes) for codes in solo["terms"].values() if codes] == [1] * 8


@node
def test_piano_with_a_double_major(tmp_path):
    """피아노과는 다른 단과대학 전공을 복수전공할 때만 전공필수가 39학점, 전공 학점이 49학점이다"""
    piano, core = NAMES["피아노과"], ["6531.2220"] * 8 + ["650.3307"] * 2 + ["650.1289"] * 2 + ["6531.3303", "650.1240", "650.1245", "650.2241", "650.2242", "650.3243", "650.3244",
                                                                                         "M1797.001700", "M1797.002000", "M1797.002300", "M1796.000200"]
    credits = {x["code"]: x["credits"] for x in row_of("피아노과", "piano-core", 2025)["courses"]}
    seen, records = {}, []
    for code in core:
        k = seen[code] = seen.get(code, 0) + 1
        records.append({"code": code, "name": code, "credits": credits[code], "dept": "피아노과", "cls": "전필", "term": f"{2025 + (k - 1) // 2}-{(k - 1) % 2 + 1}", "grade": "A0", "status": "taken"})
    picks = lambda other, role: [(piano, "parallel"), (other, role)]
    got = ask(tmp_path, *((picks(o, r), records, {"offers": None, "repeat": None, "year": 2025}) for o, r in ((NAMES["경영학과"], "double"), (NAMES["관현악과 관악전공"], "double"), (NAMES["경영학과"], "minor"), (NAMES["인공지능"], "double"))))
    values = [[x["rows"][k]["value"] for k in ("piano-core", "piano-parallel")] for x in got]
    assert values == [["충족", "10학점 남음"], ["8학점 남음", "18학점 남음"], ["8학점 남음", "18학점 남음"], ["확인 필요", "18학점 남음"]]
    assert got[0]["rows"]["piano-core"]["text"].startswith("다른 단과대학 전공을 복수전공하면 전공필수 39학점")
