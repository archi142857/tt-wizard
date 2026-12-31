"""교과인증과정(마이크로 디그리, update287): 자료(scripts/certificates.py 가 만든 data/requirements/certificates.json)와 셈(web/js/requirements.js certsOf).

셈은 지어낸 전공과 과정으로 본다. 전공 t(학과 가): 전공필수 A.1과 A.2, 셋 가운데 하나(E.1~E.3), 전공 24학점, 교양 6학점, 교양 영역 하나(G.1, G.2). E.4 부터는 전공선택이고 X.1 처럼 적은 과목은 다른 학과의
전공선택이라 이 학생에게는 일반선택이다. 과목은 모두 3학점이고 학번은 따로 적지 않으면 2024 다. 답은 certificates_runner.mjs 가 낸다. 레포 자료로는 아무 학생이나 만들어 늘 지켜야 할 것만 본다(test_anyone_can_choose)"""
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import certificates  # noqa: E402
import export_web as ew  # noqa: E402
from same_courses import read_history, tord  # noqa: E402
from test_requirement_accepts import course, made, row, took, total  # noqa: E402

REQ = ROOT / "data" / "requirements"
node = pytest.mark.skipif(shutil.which("node") is None, reason="node 가 없음")


# ---------------------------------------------------------------- 자료

@pytest.fixture(scope="module")
def data():
    return json.loads((REQ / "certificates.json").read_text(encoding="utf-8"))


def courses(p):
    return [c for g in p["groups"] for c in g["courses"]]


def test_programs(data):
    ps, terms = data["programs"], data["terms"]
    assert len(ps) == 71 and sorted(p["no"] for p in ps) == list(range(1, 72))
    assert len({p["id"] for p in ps}) == len({p["name"] for p in ps}) == 71 and all(re.fullmatch(r"c-[0-9a-f]{8}", p["id"]) for p in ps)
    # 학생이 고른 과정은 id 로 저장된다(ttw.grad 의 certs). 이름이 바뀌어도 id 는 그대로 둔다
    ids = {p["id"]: p["name"] for p in ps}
    assert ids["c-84ab2280"] == "데이터 애널리틱스" and ids["c-9650a94b"] == "데이터 컴퓨팅" and ids["c-194042c4"] == "미시경제학 고급" and ids["c-0d505174"] == "자율창의 연구" and ids["c-202148e2"] == "그린리더십"
    assert terms == sorted(terms, key=tord) and set(data["lists"]) == set(terms) and all(p["first"] in terms for p in ps)
    assert set(data["hosts"]) == {p["host"] for p in ps} and len(set(data["hosts"])) == len(data["hosts"])
    assert {p["host"] for p in ps if p.get("ge")} == {"학부대학"} and {p["host"] for p in ps if p.get("track")} == {"첨단융합학부"}
    assert sum(p["host"] == "학부대학" for p in ps) == sum(bool(p.get("ge")) for p in ps) == 5 and sum(p["host"] == "첨단융합학부" for p in ps) == sum(bool(p.get("track")) for p in ps) == 3


def test_rules_and_sources(data):
    """한 사람이 둘까지, 12학점 이상인 과정만 전공과 3학점까지 겹친다(이수 신청 안내 2026-12-07 붙임 1). 신청 기간은 학기마다 바꾼다"""
    assert data["max"] == 2 and data["overlap"] == {"from": 12, "credits": 3}
    assert data["apply"]["term"] in data["terms"] and re.fullmatch(r"\d{4}-\d\d-\d\d", data["apply"]["from"]) and data["apply"]["from"] < data["apply"]["to"]
    assert f"const CERTS_MAX = {data['max']};" in (ROOT / "web/js/sync.js").read_text(encoding="utf-8")  # 기기끼리 맞출 때도 둘까지
    for s in [*data["lists"].values(), data["rules"]]:
        assert s["title"].startswith("서울대학교, ") and s["url"].startswith("https://") and s["accessed"] <= data["checked_on"]
    assert [data["lists"][t]["title"].split("교과인증과정")[1] for t in data["terms"]] == [" 승인 내역", "", "", "", "", " 편성 목록"]  # 이름은 문서에 적힌 대로(라이팅 12/30)
    assert all(p["page"]["url"].startswith("http") and p["page"]["title"] for p in data["programs"] if "page" in p)


def test_courses(data):
    """과목 번호는 한 과정에 한 번만 나오고, 어느 학기의 목록으로도 학점을 채울 수 있다"""
    terms = data["terms"]
    for p in data["programs"]:
        cs, name = courses(p), p["name"]
        codes = [x for c in cs for x in [c["code"], *c.get("alt_codes", [])]]
        assert len(codes) == len(set(codes)) and all(re.fullmatch(r"(?:[A-Z]\d{1,4}|\d{3,4}[A-Z]?)\.\d{3}(?:\d{3}|[A-Z])?", x) for x in codes), name
        assert 9 <= p["credits"] <= 13 and all(c["name"].strip() == c["name"] and c["name"] and c.get("credits", 3) in range(1, 13) for c in cs), name
        for c in cs:
            assert set(c) <= {"code", "name", "credits", "alt_codes", "alt_until", "since", "until"} and set(c.get("alt_until", {})) <= set(c.get("alt_codes", [])), (name, c)
            assert all(t in terms for t in [*c.get("alt_until", {}).values(), *([c["since"]] if "since" in c else []), *([c["until"]] if "until" in c else [])]), (name, c)
            assert "since" not in c or tord(c["since"]) > tord(p["first"]), (name, c)
        for t in [t for t in terms if tord(t) >= tord(p["first"])]:
            open_ = [c for c in cs if tord(c.get("since", t)) <= tord(t) <= tord(c.get("until", t))]
            assert sum(c.get("credits", 3) for c in open_) >= p["credits"], (name, t)


def test_groups(data):
    """묶음이 하나면 머리가 없고, 여럿이면 다 있다. 조건의 글은 숫자와 같다"""
    def said(g):
        n, m, a, b = (g.get(k) for k in ("min_count", "max_count", "min_credits", "max_credits"))
        return (f"{n}과목" if n == m else f"{n}과목 이상") if n else (f"{a}학점" if a == b else f"{a}학점 이상") if a else f"{m}과목까지" if m else f"{b}학점까지" if b else None

    for p in data["programs"]:
        gs = p["groups"]
        assert all(set(g) <= {"name", "need", "each", "min_count", "max_count", "min_credits", "max_credits", "prior", "only", "courses"} and g["courses"] for g in gs), p["name"]
        assert (len(gs) == 1) == ("name" not in gs[0]) and (len(gs) == 1 or len({g["name"] for g in gs}) == len(gs)), p["name"]
        for g in gs:
            assert g.get("need") == said(g) and not (g.get("each") and said(g)), (p["name"], g.get("name"))


def test_conditions(data):
    ps = {p["no"]: p for p in data["programs"]}
    assert ps[1]["gpa"] == {"min": 3.7, "over": True} and ps[59]["gpa"] == {"min": 3.0} and sum("gpa" in p for p in ps.values()) == 17
    assert all(2 <= p["gpa"]["min"] < 4.3 and set(p["gpa"]) <= {"min", "over"} for p in ps.values() if "gpa" in p)
    su = {no: p["su"] for no, p in ps.items() if "su" in p}
    assert {no for no, x in su.items() if x["max"] == 0} == {1, 2, 4, 17, 27, 45, 58} and {no for no, x in su.items() if x["max"] == 3} == {3, 16}
    assert su[17]["but"] == {"E11.174": "2025-1"} and all(set(x.get("but", {})) <= {c["code"] for c in courses(ps[no])} for no, x in su.items())
    assert [no for no, p in ps.items() if p.get("unknown")] == [46]  # 공개되지 않은 조건이 있는 과정: 다 채워도 확인 필요
    for no, p in ps.items():
        assert all(re.search(r"요(?:\([^()]*\))?\.$", x) and not re.search("[·ㆍ]|세다|셈|센다", x) for x in p.get("notes", [])), p["name"]
        assert ("su" in p) <= any("S/U로" in x for x in p.get("notes", [])), p["name"]


def test_conditions_for_the_roadmap(data):
    """로드맵이 지킬 조건(update289)은 셋이고, 학생에게 보일 글의 근거가 되는 조건이 NOTES 에도 있다"""
    ps, groups = {p["name"]: p for p in data["programs"]}, [(p["name"], g) for p in data["programs"] for g in p["groups"]]
    prior, only = {n: g["prior"] for n, g in groups if "prior" in g}, {n: g["only"] for n, g in groups if "only" in g}
    assert set(prior) == {"그린리더십", "융합케어"} and set(only) == {"파이버융합소재과학"} and all(x["text"].endswith("요") for x in [*prior.values(), *only.values()])
    green, care, fiber = prior["그린리더십"], prior["융합케어"], only["파이버융합소재과학"]
    assert {n: g["name"] for n, g in groups if "prior" in g or "only" in g} == {"그린리더십": "필수", "융합케어": "선택", "파이버융합소재과학": "선택"}
    known = {c[0] for f in sorted((ROOT / "data" / "history").glob("*.json")) for c in json.loads(f.read_text(encoding="utf-8"))["courses"]}
    mine = {x for c in courses(ps["그린리더십"]) for x in [c["code"], *c.get("alt_codes", [])]}
    assert green["count"] == 2 and len(green["codes"]) == len(set(green["codes"])) == 82 and not set(green["codes"]) & mine and len(set(green["codes"]) & known) >= 60
    first = ps["융합케어"]["groups"][care["group"]]
    assert (care["credits"], first["name"], first["min_credits"]) == (6, "간호대학 과목", 6) and set(care["depts"]) == {"간호학과", "간호대학"}
    cloth = json.loads((REQ / "programs" / f"{fiber['programs'][0]}.json").read_text(encoding="utf-8"))
    assert cloth["program"] == "의류학과" and "의류학과" in ps["파이버융합소재과학"]["notes"][fiber["note"]]


def test_courses_known_by_other_records(data):
    """열린 적이 있는 과목은 학점을 안다. 지난 편람에 없는 연건 수업은 열린 학기 표로, 다른 번호로 열린 과목은 그 번호로 본다. 같은 과목의 번호가 목록의 번호보다 나중에 열렸으면 그 번호가 자료에 있다"""
    past, offers = read_history(ROOT / "data" / "history", None), json.loads((REQ / "offers.json").read_text(encoding="utf-8"))
    cs = [c for p in certificates.with_terms(data, past, offers)["programs"] for c in courses(p)]
    for c in cs:
        assert "credits" in c or c.get("last", "") is None or c.get("offered"), c
        assert set(c.get("offered", {})) <= {c["code"], *c.get("alt_codes", [])} and all(x["credits"] and x["name"] and set(x) <= {"name", "credits", "last"} for x in c.get("offered", {}).values()), c
    by = {c["code"]: (c.get("credits"), c.get("last", "열림")) for c in cs}
    assert {k: by[k][0] for k in certificates.CREDITS} == certificates.CREDITS and all(by[k][1] and tord(by[k][1]) >= tord("2025-1") for k in certificates.CREDITS if by[k][1] != "열림")
    assert {k: by[k] for k in certificates.OPENED_AS} == {"C40.114": (3, "2024-2"), "M3500.008900": (1, "2023-1"), "M3500.009300": (3, "2023-2")}
    # 같은 과목의 번호(same_courses.json)
    kin = {}
    for x in json.loads((REQ / "same_courses.json").read_text(encoding="utf-8"))["pairs"]:
        both = kin.get(x["old"], {x["old"]}) | kin.get(x["new"], {x["new"]})
        for k in both:
            kin[k] = both
    newest = lambda k: max((tord(t) for t in (past[0].get(k) or {}).get("terms", [])), default=-1)  # noqa: E731
    for c in cs:
        mine = {c["code"], *c.get("alt_codes", []), certificates.OPENED_AS.get(c["code"])}
        assert "last" not in c or all(newest(k) <= (tord(c["last"]) if c["last"] else -1) for k in kin.get(c["code"], set()) - mine), c


def test_last_year():
    """지난 1년에 안 열린 과목에만 마지막 개설 학기를 붙인다. 지난 1년은 가장 새 정규학기까지의 네 학기이고, 옮겨 온 번호로 열렸으면 열린 것이다. 목록에서 빠진 옛 번호는 보지 않는다"""
    cs = [{"code": "A.1"}, {"code": "A.2"}, {"code": "A.3"}, {"code": "A.4", "alt_codes": ["B.4"]}, {"code": "A.5", "alt_codes": ["B.5"], "alt_until": {"B.5": "2023-1"}}]
    hist = {k: {"name": f"과목 : {k}", "credits": 3.0, "terms": terms} for k, terms in {"A.1": ["2025-1", "2025-2"], "A.2": ["2025-W"], "B.4": ["2026-1"], "B.5": ["2026-1"], "A.5": ["2024-2"]}.items()}
    last = lambda latest: [c.get("last", "열림") for c in certificates.with_terms({"programs": [{"groups": [{"courses": cs}]}]}, (hist, latest))["programs"][0]["groups"][0]["courses"]]  # noqa: E731
    assert last("2026-2") == last("2026-W") == ["2025-2", "열림", None, "열림", "2024-2"]
    assert last("2027-1") == ["2025-2", "2025-W", None, "2026-1", "2024-2"] and last("2026-S") == ["열림", "열림", None, "열림", "2024-2"]
    assert "last" not in json.dumps(cs)


def test_numbers_that_opened(monkeypatch):
    """인정되는 다른 번호가 있는 과목에는 열린 적이 있는 번호마다 이름, 학점, 마지막 개설 학기를 붙인다(update289). 지난 편람에 없는 수업은 열린 학기 표로 보고, 로드맵이 보는 3년의 첫 해도 준다"""
    cs = [{"code": "A.1", "alt_codes": ["B.1", "B.2"], "alt_until": {"B.1": "2023-1"}}, {"code": "A.2"}, {"code": "A.3"}, {"code": "A.4", "alt_codes": ["B.4"]}]
    hist = {k: {"name": f"과목 : {k}", "credits": 3.0, "terms": terms} for k, terms in {"B.1": ["2026-1"], "B.2": ["2024-1", "2024-2"], "C.3": ["2024-1"]}.items()}
    offers = {"years": [2021, 2026], "terms": ["2021-1", "2021-S", "2021-2", "2021-W", "2026-1", "2026-S", "2026-2"], "courses": {"A.2": [4, "000000", "000010", "전선"], "B.2": [4, "000000", "000100", "전선", "000010"], "B.4": [1, "000000", "000000", "전선", "000000", "100000"]}}
    monkeypatch.setattr(certificates, "OPENED_AS", {"A.3": "C.3"})
    see = lambda *more: [{k: v for k, v in c.items() if k in ("last", "offered")} for c in certificates.with_terms({"programs": [{"groups": [{"courses": cs}]}]}, (hist, "2026-2"), *more)["programs"][0]["groups"][0]["courses"]]  # noqa: E731
    named = lambda k, **kw: {"name": f"과목: {k}", "credits": 3, **kw}  # noqa: E731
    assert see(offers) == [{"last": "2025-S", "offered": {"B.1": named("B.1"), "B.2": named("B.2", last="2025-S")}}, {"last": "2025-2"}, {"last": "2024-1"}, {"last": "2021-W", "offered": {"B.4": {"last": "2021-W"}}}]
    assert see() == [{"last": "2024-2", "offered": {"B.1": named("B.1"), "B.2": named("B.2", last="2024-2")}}, {"last": None}, {"last": "2024-1"}, {"last": None, "offered": {}}]
    recent = lambda *more: certificates.with_terms({"programs": []}, (hist, "2026-2"), *more).get("recent")  # noqa: E731
    assert recent(offers) == {"1": 2024, "2": 2024, "S": 2024, "W": 2019} and recent() is None


def test_export(tmp_path, data):
    """웹으로 낼 때 지금 학기 편람까지 보고 마지막 개설 학기와 열린 번호들을 붙이고, 나머지는 그대로 둔다. 열린 학기 표가 있으면 그것도 본다"""
    (tmp_path / "src" / "programs").mkdir(parents=True)
    for f in ("index.json", "certificates.json"):
        (tmp_path / "src" / f).write_bytes((REQ / f).read_bytes())
    one = courses(data["programs"][0])[0]["code"]

    def export():
        ew.export_requirements(tmp_path / "src", tmp_path / "out", ("2026-2", [[one, "", "", 3, "전선", "학사", []]]))
        text = (tmp_path / "out" / "certificates.json").read_text(encoding="utf-8")
        assert "\n" not in text.strip()
        return json.loads(text)

    out = export()
    for c in (c for p in out["programs"] for c in courses(p)):
        mine = {c["code"], *c.get("alt_codes", [])}
        assert c.pop("last", "열림") == ("열림" if one in mine else None), c
        assert set(c.pop("offered", {})) == ({one} & mine if len(mine) > 1 else set()), c
    assert out == data
    (tmp_path / "src" / "offers.json").write_bytes((REQ / "offers.json").read_bytes())
    more = export()
    assert set(more["recent"]) == {"1", "2", "S", "W"} and sum("last" not in c for p in more["programs"] for c in courses(p)) > 300


# ---------------------------------------------------------------- 셈 (node)

def cert(name, credits, *groups, **kw):
    """지어낸 과정. 묶음은 과목 번호의 목록이거나 (조건, 과목 번호의 목록)"""
    split = [g if isinstance(g, tuple) else ({}, g) for g in groups]
    return {"id": name, "no": 1, "name": name, "host": "가", "first": "2023-1", "credits": credits, "groups": [{**g, "courses": [c if isinstance(c, dict) else course(c) for c in cs]} for g, cs in split], **kw}


def listed(code, **kw):
    return {**course(code), **kw}


def own(*xs, **kw):  # 전공 t 의 과목
    return [{**r, **kw} for r in took(*[f"{x}:3:가" for x in xs])]


def free(*xs, **kw):  # 다른 학과의 과목
    return [{**r, **kw} for r in took(*xs)]


def heavy(*xs):  # 4학점 과목으로
    return [{**r, "credits": 4} for r in xs]


def ge(*xs):
    return took(*[f"{x}:3:나:A0:2025-1:교양" for x in xs])


def graded(*grades, codes=("X.1", "X.2", "X.3", "X.4", "X.5")):
    return [r for x, g in zip(codes, grades) for r in free(x, grade=g)]


def names(*xs):
    return [course(x) for x in xs]


def word(on, *xs):
    """학생이 전공 t 에 넣었거나(True) 뺀(False) 과목"""
    return {f"t|2025-1|{x}": on for x in xs}


BASE = (row("필수", "major_required", courses=names("A.1", "A.2"), min_count=2), row("고름", "major_choose", min_count=1, courses=names("E.1", "E.2", "E.3")), total(24),
        row("교양 학점", "ge", min_credits=6, sum={"of": "ge"}), row("영역", "ge", min_count=1, courses=names("G.1", "G.2")))
MAJOR = made(None, *BASE)
LATE = json.loads(json.dumps({**MAJOR, "exists_for": [2027, 2027], "versions": [{**MAJOR["versions"][0], "entry_years": [2027, 2027]}]}))
MINOR = made(None, row("부전공 필수", "minor", ["minor"], min_count=1, courses=names("M.1", "M.2")), row("부전공 학점", "minor", ["minor"], min_credits=9, sum={"of": "major"}), pid="u", dept="다")
TRACK = made(None, *BASE, row("트랙", "other", credit="general", extra={"track": 1, "groups": [
    {"name": "가 트랙", "cond": "9학점 이상", "min_credits": 9, "courses": names("T.1", "T.2", "T.3", "X.1"), "needs": [["T.1"]]},
    {"name": "나 트랙", "cond": "9학점 이상", "min_credits": 9, "courses": names("T.7", "T.8", "T.9"), "needs": [["T.7"]]}]}))
LIMIT = made({"max": 6, "parts": [{"depts": ["나"]}]}, *BASE)  # 다른 학과 과목은 6학점까지 인정
ALIKE = made(None, *BASE, row("비슷", similar=[{"codes": ["E.4", "E.5"]}]))  # 둘 가운데 하나만 인정
SRC = {"title": "목록", "url": "https://example.com/list", "locator": "", "accessed": "2026-12-28"}
WORLD = {"checked_on": "2026-12-28", "max": 2, "overlap": {"from": 12, "credits": 3}, "apply": {"term": "2026-2", "from": "2027-01-05", "to": "2027-01-27"}, "terms": ["2023-1", "2025-1", "2026-1"],
         "lists": {t: {**SRC, "title": f"{t} 목록"} for t in ("2023-1", "2025-1", "2026-1")}, "rules": {**SRC, "title": "안내", "url": "https://example.com/rules"}, "hosts": ["가"]}


def ask(programs, records, chosen=(), picks=None, **kw):
    return {"picks": picks or [[MAJOR, "single"]], "entryYear": 2024, "records": records, "data": {**WORLD, "programs": programs}, "chosen": list(chosen), **kw}


FIVE = ["X.1", "X.2", "X.3", "X.4", "X.5"]
ALL = own("A.1", "A.2", "E.1", "E.4", "E.5", "E.6", "E.7", "E.8") + ge("G.1", "G.3") + [{**r, "credits": 91} for r in free("Z.1")]  # 졸업 요건을 모두 채운 학생(전공이 꼭 24학점)


def cases():
    out = {}
    plain, mix = cert("자유", 12, FIVE), cert("섞임", 12, ["A.1", "E.1", "E.2", "E.4", "X.1"])
    out["none"] = ask([plain], free(*FIVE[:3]), none=True)
    out["nobody"] = ask([plain], free("X.1"), picks=[]) | {"picks": []}
    out["not chosen"] = ask([plain, mix], free(*FIVE[:3]), open=["자유"])
    out["free"] = ask([plain], free(*FIVE[:3]), ["자유"])
    # 겹치는 것과 옮기는 것
    some = own("A.1", "E.2") + own("E.1", grade="C0") + own("E.4", grade="B0") + free("X.1")
    out["mix before"], out["mix"] = ask([mix], some, open=["섞임"], graded=True), ask([mix], some, ["섞임"], graded=True)
    out["nine"] = ask([cert("아홉", 9, ["A.1", "E.4", "X.1"])], own("A.1", "E.4") + free("X.1"), ["아홉"])
    mine, eight = cert("내 전공", 12, ["E.4", "E.5", "E.6", "E.7", "X.1"]), own("A.1", "A.2", "E.1", "E.2", "E.4", "E.5", "E.6", "E.7")
    out["mine"], out["mine and one"] = ask([mine], eight, ["내 전공"]), ask([mine], eight + free("X.1"), ["내 전공"])
    for key, more in (("ge", {"ge": True}), ("ge moved", {})):
        out[key] = ask([cert("교양", 9, ["G.1", "G.2", "X.1"], **more)], ge("G.1", "G.2") + free("X.1"), ["교양"])
    out["minor"] = ask([cert("부전공 과목", 12, ["M.1", "M.2", "M.3", "X.1", "X.2"])], took("M.1:3:다", "M.2:3:다", "M.3:3:다") + free("X.1", "X.2"), ["부전공 과목"], picks=[[MAJOR, "parallel"], [MINOR, "minor"]])
    # 옮길 것을 고르기: 전필만의 합은 모자라게 되면 안 되고, 전공필수로 센 것과 학점이 많은 것은 아끼고, 학점이 남는 쪽에서 옮긴다
    out["required sum"] = ask([cert("전필 둘", 12, ["R.1", "R.2", "X.1", "X.2"])], own("R.1", "R.2", cls="전필") + free("X.1", "X.2"), ["전필 둘"],
                              picks=[[made(None, *BASE, row("전필 학점", "major_required", min_credits=6, sum={"of": "major", "cls": ["전필"]})), "single"]])
    out["spare the required"] = ask([cert("하나만", 9, ["A.2", "E.2", "X.1", "X.2"])], own("A.1", "A.2", "E.1", "E.2") + free("X.1", "X.2"), ["하나만"],
                                    picks=[[made(None, {**BASE[0], "min_count": 1}, *BASE[1:]), "single"]])
    two = [{**r, "credits": 2} for r in own("E.9")]
    out["fewer credits"] = ask([cert("열하나", 11, ["E.4", course("E.9", 2), *FIVE[:3]])], ALL + own("E.0") + two + free(*FIVE[:3]), ["열하나"])
    first, second = cert("앞", 9, ["E.4", "X.1", "X.2"]), cert("뒤", 9, ["E.5", "G.3", "X.3", "X.4"])
    out["second"] = ask([first, second], ALL + own("E.0") + ge("G.2") + free(*FIVE[:4]), ["앞", "뒤"])
    out["cheaper second"] = ask([cert("앞", 9, ["E.4", "Z.1", "Z.2"]), cert("뒤", 9, [course("E.5", 4), "E.6", "Z.3", "Z.4"])], own("E.4", "E.6") + heavy(*own("E.5")) + free("Z.1", "Z.2", "Z.3", "Z.4"), ["앞", "뒤"])
    # 평점과 S/U
    for key, gpa, grades in (("gpa", {"min": 3.0}, ["A0", "B0", "C0", "B+"]), ("gpa low", {"min": 3.0}, ["C0", "B0", "C0", "C+"]), ("gpa over", {"min": 4.0, "over": True}, ["A0"] * 4),
                             ("gpa unknown", {"min": 3.0}, ["A0", "B0", None, "B+"]), ("gpa without one", {"min": 3.0}, ["A0", "B0", "C0", "D0", "A0"]), ("gpa and S", {"min": 3.0}, ["A0", "S", "S", "C0"])):
        out[key] = ask([cert("평점", 12, FIVE, gpa=gpa)], graded(*grades), ["평점"])
    out["all good"] = ask([cert("평점", 12, FIVE, gpa={"min": 3.0})], graded(*["A0"] * 5), ["평점"])
    for key, su, grades in (("no S", {"max": 0}, ["S", "A0", "A0", "A0"]), ("one S", {"max": 3}, ["S", "S", "A0", "A0"]), ("S since", {"max": 0, "but": {"X.1": "2025-1"}}, ["S", "A0", "A0", "A0"]),
                            ("S before", {"max": 0, "but": {"X.1": "2025-2"}}, ["S", "A0", "A0", "A0"])):
        out[key] = ask([cert("글자", 12, FIVE, su=su)], graded(*grades), ["글자"])
    # 묶음
    groups = cert("묶음", 12, ({"name": "필수", "each": True}, ["X.1", "X.2"]), ({"name": "고르기", "need": "1과목", "min_count": 1, "max_count": 1}, ["X.3", "X.4"]), ({"name": "그 밖의 과목"}, ["X.5"]))
    credits = cert("학점", 12, ({"name": "ㄱ", "need": "6학점 이상", "min_credits": 6}, FIVE[:3]), ({"name": "ㄴ", "need": "3학점까지", "max_credits": 3}, FIVE[3:]))
    out["groups empty"], out["groups part"], out["groups"] = ask([groups], [], ["묶음"]), ask([groups], free("X.1", "X.3", "X.4", "X.5"), ["묶음"]), ask([groups], free(*FIVE), ["묶음"])
    out["credits part"], out["credits"] = ask([credits], free("X.1", "X.4", "X.5"), ["학점"]), ask([credits], free(*FIVE), ["학점"])
    out["credits cap"] = ask([cert("한도", 9, ({"name": "ㄱ"}, FIVE[:3]), ({"name": "ㄴ", "need": "3학점까지", "max_credits": 3}, [course("X.4", 2), "X.5"]))], free(*FIVE[:3], "X.5") + [{**r, "credits": 2} for r in free("X.4")], ["한도"])
    # 두 과정
    a, b, c = cert("하나", 9, FIVE[:4]), cert("둘", 9, [*FIVE[:3], "Y.1"]), cert("셋", 9, ["X.1", "Y.2", "Y.3"])
    six = free(*FIVE[:4], "Y.1", "Y.2")
    out["two"], out["two back"], out["three"] = ask([a, b], six, ["하나", "둘"]), ask([a, b], six, ["둘", "하나"]), ask([a, b, c], six, ["둘", "하나", "셋"], open=["셋", "없음"])
    big, small = cert("큰 것", 12, [*FIVE[:3], "X.9"]), cert("작은 것", 9, FIVE[:3])
    out["taken from"], out["taken"] = ask([big, small], free(*FIVE[:3]), ["큰 것"], open=["작은 것"]), ask([big, small], free(*FIVE[:3]), ["큰 것", "작은 것"])
    # 입학한 학기의 목록
    lists = cert("목록", 9, [listed("X.1", alt_codes=["Y.1"], alt_until={"Y.1": "2023-1"}), listed("X.2", until="2023-1"), listed("X.3", since="2025-1"), listed("X.4", since="2026-1"), listed("X.5", alt_codes=["Y.5"])])
    for key, year, xs in (("list 2023", 2023, ["Y.1", "X.2", "X.3"]), ("list 2024", 2024, ["Y.1", "X.2", "X.3", "Y.5"]), ("list 2025", 2025, ["X.1", "X.3", "X.4"]), ("list 2025 enough", 2025, ["X.1", "X.3", "X.4", "X.5"]), ("list 2026", 2026, ["X.1", "X.3", "X.4"])):
        out[key] = ask([lists], free(*xs), ["목록"], entryYear=year)
    out["list 2027"] = ask([lists], free("X.1", "X.3", "X.4"), ["목록"], entryYear=2027, picks=[[LATE, "single"]])
    out["new program"] = ask([cert("새 과정", 9, FIVE[:3], first="2026-1")], free("X.1"), ["새 과정"], entryYear=2023)
    out["required later"] = ask([cert("나중 필수", 9, ({"name": "필수", "each": True}, ["X.1", listed("X.2", since="2026-1")]), ({"name": "그 밖의 과목"}, FIVE[2:]))], free("X.1", "X.3", "X.4"), ["나중 필수"], entryYear=2025)
    # 쓸 수 있는 기록
    four = cert("넷", 9, FIVE[:4])
    grad = [{**r, "level": "석사", "term": "2026-1"} for r in free("X.3")]
    out["graduate"], out["graduate counted"] = ask([four], free("X.1", "X.2") + grad, ["넷"], entryYear=2022), ask([four], free("X.1", "X.2") + [{**r, "toBachelor": True} for r in grad], ["넷"], entryYear=2022)
    out["graduate early"] = ask([four], free("X.1", "X.2") + [{**r, "toBachelor": True} for r in grad], ["넷"], entryYear=2025)
    out["ticked"] = ask([four], free("X.1", "X.2") + [{"code": "X.3", "name": "X.3", "credits": 3, "cls": "", "dept": "", "level": "학사", "term": None, "checked": True}], ["넷"])
    out["elsewhere"] = ask([four], free("X.1", "X.2") + [{**free("X.3")[0], "code": "manual:a", "dept": "", "manual": True, "source": "domestic"}], ["넷"])
    out["again"] = ask([four], free("X.1", grade="F") + free("X.1", term="2025-2") + free("X.2", grade="U") + free("X.3", dropped=True), ["넷"])
    # 알려 줄 과정
    full, three, sixes, moved, much = cert("찬 것", 9, FIVE[:3]), cert("셋 남음", 12, [*FIVE[:3], "X.9"]), cert("여섯 남음", 12, ["X.1", "X.2", "X.8", "X.9"]), cert("옮김", 9, ["E.4", "X.1", "X.2"]), cert("많이 옮김", 9, ["E.4", "E.5", "X.1"])
    near, had = [full, three, sixes, moved, much], own("E.4", "E.5") + free(*FIVE[:3])
    out["near"], out["near chosen"], out["near two chosen"] = ask(near, had, open=["옮김", "많이 옮김"]), ask(near, had, ["찬 것"]), ask(near, had, ["찬 것", "셋 남음"])
    out["near most"] = ask([cert(x, 9, [f"{x}.{i}" for i in (1, 2, 3)]) for x in ("X", "Y", "Z")], free(*[f"{x}.{i}" for x in "XYZ" for i in (1, 2, 3)]), ["X", "Y"])
    out["near moved"] = ask([moved, much], ALL + free("X.1", "X.2"))
    out["near unknown"] = ask([{**full, "unknown": True}, {**full, "id": "평점", "name": "평점", "gpa": {"min": 3.0}}], graded(None, None, None), open=["찬 것", "평점"])
    out["near not"] = ask([{**full, "gpa": {"min": 3.0}}, cert("내 것만", 9, ["E.4", "E.5", "E.6"])], graded("C0", "C0", "C0") + own("A.1", "A.2", "E.1", "E.4", "E.5", "E.6", "E.7", "E.8", "E.9", "E.0"), open=["내 것만"])
    closed = [cert("닫힘", 9, [listed("X.1", last="2024-1"), listed("X.2", last=None), "X.3", "X.4"]), cert("필수 닫힘", 9, ({"name": "필수", "each": True}, [listed("X.1", last="2024-1")]), ({"name": "그 밖의 과목"}, ["X.2", "X.3", "X.4"])),
              cert("셋만", 9, [listed("X.1", last="2024-1"), "X.3", "X.4"])]
    out["shut"], out["not shut"] = ask(closed, free("X.3", "X.4"), open=["닫힘", "필수 닫힘", "셋만"]), ask(closed[:2], free("X.1"), open=["닫힘", "필수 닫힘"])
    # 신청 기간
    done = ALL + free(*FIVE[:3])
    for day in ("2026-12-05", "2026-12-06", "2027-01-27", "2027-01-28"):
        out[f"apply {day}"] = ask([full], done, ["찬 것"], today=day)
    out["apply left"], out["apply not full"], out["apply not chosen"] = ask([full], done[1:], ["찬 것"], today="2027-01-05"), ask([three], done, ["셋 남음"], today="2027-01-05"), ask([full], done, today="2027-01-05")
    # 전공이 세지 않은 과목이 빈자리를 기다린다
    na, far = {"parts": [{"depts": ["나"]}]}, took(*[f"Z.{i}:3:라" for i in range(1, 5)])
    limit, alike = {"picks": [[LIMIT, "single"]]}, {"picks": [[ALIKE, "single"]]}
    had = own("A.1", "A.2") + free(*FIVE[:3]) + far
    out["limit before"], out["limit"] = ask([cert("셋", 9, FIVE[:3])], had, open=["셋"], **limit), ask([cert("셋", 9, FIVE[:3])], had, ["셋"], **limit)
    out["limit gpa"] = ask([cert("평점", 9, ["X.3", "Z.1", "Z.2", "Z.3"], gpa={"min": 3.5})], own("A.1", "A.2") + free("X.1", "X.2") + free("X.3", grade="D0") + far, ["평점"], **limit)
    out["limit refills"] = ask([cert("골라", 9, ["E.4", "E.5", "X.1", "X.2", "Z.1"])], had + own("E.4", "E.5") + free("X.4"), ["골라"], **limit)
    out["alike"], out["alike used"] = ask([cert("비슷", 9, ["E.6", "E.4", "Z.1", "Z.2"])], had + own("E.4", "E.5", "E.6"), ["비슷"], **alike), ask([cert("비슷", 9, ["E.4", "E.5", "Z.1"])], had + own("E.4", "E.5"), ["비슷"], **alike)
    pool = made(None, BASE[0], row("고름", "major_choose", min_count=1, courses=names("E.1", "E.2", "E.3", "E.9")), *BASE[2:], row("비슷", similar=[{"codes": ["E.1", "E.2", "E.3", "E.4"]}]))
    out["alike four"] = ask([cert("비슷", 9, ["E.1", "E.2", "Z.1"])], own("A.1", "A.2", "E.1", "E.2", "E.4", "E.3") + far, ["비슷"], picks=[[pool, "single"]])
    count = made(None, *BASE, row("인정 과목", "major_elective", accept={**na, "max": 6}, min_count=2), row("인정", accept={**na, "max": 3}))
    nine, only = cert("셈", 9, ["X.1", "X.3", "Z.1"]), {"picks": [[made(None, *BASE, count["versions"][0]["requirements"][-2]), "single"]]}
    out["counted"], out["counted and used"] = ask([nine], had, ["셈"], picks=[[count, "single"]]), ask([nine], had, ["셈"], **only)
    a, b = cert("앞", 9, ["X.3", "Z.1", "Z.2"]), cert("뒤", 9, ["X.1", "Z.3", "Z.4"])
    out["counted two"], out["counted two back"] = ask([a, b], had, ["앞", "뒤"], **only), ask([a, b], had, ["뒤", "앞"], **only)
    sides = [[made({**na, "count": 1}, *BASE), "parallel"], [made(None, row("둘째 학점", "double", ["double"], min_credits=3, sum={"of": "major"}), pid="v", dept="나"), "double"]]
    out["overlap refills"] = ask([cert("겹침", 12, ["Z.1", "Z.2", "X.3", course("E.4", 4), course("X.1", 4)])], own("A.1", "A.2", "E.1") + heavy(*own("E.4"), *free("X.1")) + free("X.3") + far[:2], ["겹침"], picks=sides)
    out["limit two"], out["limit first"], out["limit back"] = ask([a, b], had, ["앞", "뒤"], **limit), ask([a, b], had, ["앞"], open=["뒤"], **limit), ask([a, b], had, ["뒤"], open=["앞"], **limit)
    # 학생이 전공에 넣고 뺀 과목(update286)
    any9, first3, teach = cert("아홉", 9, FIVE), free("X.1", grade="B0") + free("X.2", "X.3"), took("X.4:3:나:A0:2025-1:교직")
    for key, ids in (("word before", []), ("word", ["아홉"])):
        out[key] = ask([any9], own("A.1") + first3, ids, open=["아홉"], graded=True, given=word(True, "X.1"))
    out["word lap"] = ask([plain], free(*FIVE[:4]), ["자유"], given=word(True, "X.1"))
    for key, ids in (("word ge before", []), ("word ge", ["교양"])):
        out[key] = ask([cert("교양", 9, ["G.1", "G.2", "X.1"], ge=True)], ge("G.1", "G.2") + free("X.1"), ids, given=word(True, "G.1"))
    out["teaching"], out["word teaching"] = ask([any9], first3[:2] + teach, ["아홉"]), ask([any9], first3[:2] + teach, ["아홉"], given=word(True, "X.4"))
    one, over = cert("하나", 9, ["X.1", "Z.1", "Z.2"]), cert("넘음", 9, ["X.3", "Z.1", "Z.2"])
    out["room"], out["word no room"] = ask([one], had, ["하나"], **limit), ask([one], had, ["하나"], open=["하나"], given=word(False, "X.3"), **limit)
    out["word over before"], out["word over"] = ask([over], had + free("X.4"), open=["넘음"], given=word(True, "X.3"), **limit), ask([over], had + free("X.4"), ["넘음"], given=word(True, "X.3"), **limit)
    small = own("A.1", "A.2") + [{**r, "credits": 2} for r in own("E.4")] + free(*FIVE[:3]) + far
    for key, x, recs, given in (("room first", "X.1", small, None), ("word room first", "X.1", small, word(False, "X.3")), ("word over first", "X.3", small + free("X.4"), word(True, "X.3"))):
        out[key] = ask([cert("여덟", 8, [course("E.4", 2), x, "Z.1", "Z.2"])], recs, ["여덟"], given=given, **limit)
    out["word twice"] = ask([plain], free(*FIVE[:4]) + [{**free("X.1")[0], "code": "manual:a", "dept": "", "manual": True, "source": "domestic"}], ["자유"])
    # 인정되는 다른 번호로 열린 과목(update289): (번호, 이름, 학점, 마지막 개설 학기. 없으면 지난 1년에 열렸다)
    def opened(code, *xs, **kw):
        return listed(code, alt_codes=[n for n, *_ in xs if n != code], offered={n: {"name": name, "credits": credits, **({"last": last[0]} if last else {})} for n, name, credits, *last in xs}, **kw)
    many = [opened("O.1", ("O.1", "O.1", 3), ("P.1", "다른 과목", 2), last="2020-1"), opened("O.2", ("P.2", "(공유) O.2", 2)), opened("O.3", ("O.3", "O.3", 3, "2021-1"), ("P.3", "다른 과목", 2)),
            opened("O.4", ("P.4", "하나", 3), ("P.5", "둘", 1)), opened("O.5", ("P.6", "하나", 3), ("P.7", "하 나", 3), ("P.8", "둘", 3, "2024-1")), opened("O.6", ("O.6", "O.6", 3, "2023-1"), ("P.9", "옛 과목", 2, "2024-2"), credits=None),
            opened("O.7", ("O.7", "O.7", 1, "2023-1"), ("P.10", "옛 과목", 2, "2022-S")), {**opened("O.8"), "alt_codes": ["P.11"]}, opened("O.9", ("P.12", "끝난 번호", 2), alt_until={"P.12": "2023-1"}), {**listed("O.10"), "last": "2022-2"}]
    for y in (2023, 2024):
        out[f"opened {y}"] = ask([cert("여러 번호", 12, many), cert("트랙 번호", 12, many, track=True)], own("A.1"), open=["여러 번호", "트랙 번호"], entryYear=y)
    # 지난 3년에 열린 과목이면 로드맵이 넣을 수 있다
    three = lambda *last: ({"name": "필수", "each": True}, [{**listed("X.1"), **({"last": last[0]} if last else {})}])  # noqa: E731
    out["three years"] = ask([], free("X.2", "X.3"), open=[f"{k}" for k in ("열림", "2024-1", "2023-2", "2025-W", "2024-W", "없음")], data={**WORLD, "recent": {"1": 2024, "2": 2024, "S": 2024, "W": 2025}, "programs": [
        cert(k, 9, three(*last), FIVE[1:3]) for k, *last in (("열림",), ("2024-1", "2024-1"), ("2023-2", "2023-2"), ("2025-W", "2025-W"), ("2024-W", "2024-W"), ("없음", None))]})
    # 다른 전공의 학생만 수강할 수 있는 묶음과 먼저 수강할 조건
    lock, far_major = cert("잠김", 9, ({"name": "프로젝트", "min_count": 1, "only": {"programs": ["t"], "text": "가 전공생만", "note": 1}}, ["X.1", "X.2"]), FIVE[2:], notes=["그 밖의 조건.", "가 전공생만 수강 가능."]), made(None, *BASE, pid="w", dept="라")
    for key, who, recs in (("own", [[MAJOR, "single"]], free("X.3", "X.4")), ("minor", [[far_major, "single"], [made(None, *MINOR["versions"][0]["requirements"]), "minor"]], free("X.3", "X.4")), ("other", [[far_major, "single"]], free("X.3", "X.4")),
                           ("other had", [[far_major, "single"]], free("X.2", "X.3")), ("other full", [[far_major, "single"]], free("X.2", "X.3", "X.4"))):
        out[f"only {key} before"], out[f"only {key}"] = ask([lock], recs, open=["잠김"], picks=who), ask([lock], recs, ["잠김"], picks=who, road=True)
    first, second = cert("학점 먼저", 12, ({"name": "먼저"}, ["X.1", "X.2"]), ({"name": "선택", "prior": {"credits": 6, "group": 0, "depts": ["마"], "text": "먼저 6학점"}}, ["Y.1", "Y.2"])), cert("과목 먼저", 12, ({"name": "선택", "prior": {"count": 2, "codes": ["Z.1", "Z.2", "Z.3"], "text": "먼저 2과목"}}, ["Y.1", "Y.2"]), ["X.5"])
    for key, xs in (("none", ["X.3"]), ("one", ["X.1", "Z.1"]), ("both", ["X.1", "X.2", "Z.1", "Z.2"]), ("dept", ["X.1", "V.1:3:마"]), ("failed", ["X.1", "X.2:3:나:F", "Z.1", "Z.2:3:나:F"]), ("twice", ["X.1", "X.1:3:나:A0:2025-2", "Z.3", "Z.3:3:나:A0:2025-2"])):
        out[f"prior {key}"] = ask([first, second], took(*xs), ["학점 먼저", "과목 먼저"], road=True)
    # 졸업논문을 대신하는 과목: 하나라도 남으면 나머지는 옮긴다
    paper = made(None, *BASE, row("졸업논문", "thesis", courses=names("E.7", "E.8")))
    for key, xs in (("both", ["E.7", "E.8"]), ("one", ["E.7"])):
        out[f"thesis {key}"] = ask([cert("논문", 9, ["E.7", "E.8", "X.1", "X.2"])], own("A.1", *xs) + free("X.1"), ["논문"], picks=[[paper, "single"]])
    # 교과인증과정 트랙이 졸업 요건인 학부
    hidden, other, who = cert("트랙 과정", 9, ["T.1", "T.2", "T.3", "X.1"], track=True), cert("다른 과정", 9, ["T.1", *FIVE[:4]]), {"picks": [[TRACK, "single"]]}
    out["track"] = ask([hidden, other], free("T.1", "T.2", "X.1", "X.2"), ["다른 과정", "트랙 과정"], open=["트랙 과정"], **who)
    out["track not full"] = ask([hidden, other], free("T.2", "X.1", "X.2"), ["다른 과정"], **who)
    out["track beside"] = ask([hidden, other], free("T.7", "T.8", "T.9", "T.1", "X.1", "X.2"), ["다른 과정"], **who)
    out["track apply"], out["track no apply"] = ask([hidden, other], ALL + free("T.1", "T.2", "T.3"), today="2027-01-10", **who), ask([hidden, other], ALL + free("T.1", "T.2", "X.4"), today="2027-01-10", **who)
    return out


def run(asked, tmp):
    (tmp / "cases.json").write_text(json.dumps(asked, ensure_ascii=False), encoding="utf-8")
    p = subprocess.run(["node", str(ROOT / "tests" / "certificates_runner.mjs"), str(ROOT), str(tmp / "cases.json")], capture_output=True, text=True, encoding="utf-8", timeout=600)
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


@pytest.fixture(scope="module")
def got(tmp_path_factory):
    return run(cases(), tmp_path_factory.mktemp("certs"))


def used(x, i=0):
    return x["chosen"][i]["used"]


@node
def test_nothing_changes_without_a_choice(got):
    a, b = got["none"], got["not chosen"]
    assert a["certs"] is None and got["nobody"]["certs"] is None  # 자료를 안 줬거나 학과를 모른다
    assert {k: a[k] for k in ("total", "majors", "ge", "general", "rows", "plan", "taken")} == {k: b[k] for k in ("total", "majors", "ge", "general", "rows", "plan", "taken")} and b["moved"] == [] and b["chosen"] == [] and b["most"] == 2
    assert b["near"] == [["자유", "3학점 남음", 3]] and b["list"] == {"자유": [9, 12, "3학점 남음", FIVE[:3]], "섞임": [3, 12, "9학점 남음", ["X.1"]]}
    # 고르기 전에 열어 본 시트는 고른 뒤와 같다(lack 은 고르기 전에만)
    assert b["open"]["자유"] == got["free"]["chosen"][0]
    x = got["free"]["chosen"][0]
    assert (x["text"], x["summary"], x["host"], x["list"]) == ("3학점 남음", "12학점 중 9학점 · 3학점 남음", "가", "2025-1") and x["groups"] == [[None, None, None]]
    assert x["order"] == ["X.1", "X.2", "X.3", "X.4", "X.5"] and x["sources"] == [["출처: 2025-1 목록", SRC["url"]], ["출처: 안내", "https://example.com/rules"]]


@node
def test_overlap_and_move(got):
    """12학점 과정은 전공과 3학점까지 겹친다. 겹치는 것은 전공필수부터이고 나머지는 일반선택으로 옮긴다. 옮기면 다른 요건이 모자라게 되는 과목(고름을 채운 하나)은 옮기지 않는다"""
    a, b = got["mix before"], got["mix"]
    x, y = a["open"]["섞임"], b["chosen"][0]
    assert y["text"] == "충족" and y["used"] == {"A.1": "겹침 major", "E.1": "옮김 major", "E.4": "옮김 major", "X.1": "그대로"} and y["why"] == {"E.2": "major"}
    assert x["lack"] == [["합", 6]] and y["lack"] == [] and {**x, "lack": []} == y and y["move"] == {"names": ["E.1", "E.4"], "ge": False}
    assert (a["total"], a["majors"], a["general"]) == (15, {"t": 12}, 3) and (b["total"], b["majors"], b["general"]) == (15, {"t": 6}, 9)  # 졸업 학점은 그대로
    assert a["rows"]["t|합"] == "12학점 남음" and b["rows"]["t|합"] == "18학점 남음" and {k: v for k, v in a["rows"].items() if k != "t|합"} == {k: v for k, v in b["rows"].items() if k != "t|합"}
    assert b["why"] == {"t|고름": ["E.1 general"], "t|합": ["E.1 general", "E.4 general"]} and b["moved"] == ["2025-1|E.1", "2025-1|E.4"] and (a["average"], b["average"]) == (3.25, 4)  # 전공 평점에서도 빠진다
    assert next(r for r in b["plan"][0] if r[0] == "합")[1:3] == ["remaining", {"credits": 6, "count": 2, "codes": []}]  # 로드맵도 옮긴 셈으로 채운다
    # 12학점보다 적은 과정은 겹치지 못해서 전공필수를 쓰지 않는다
    z = got["nine"]["chosen"][0]
    assert z["text"] == "3학점 남음" and z["used"] == {"E.4": "옮김 major", "X.1": "그대로"} and z["why"] == {"A.1": "major"} and z["order"] == ["E.4", "X.1", "A.1"]  # 쓴 과목부터


@node
def test_what_to_move(got):
    """옮길 것이 여럿이면 다른 요건을 깨지 않는 것 가운데 전공필수가 아닌 것, 학점이 적은 것을 고른다. 두 과정이 옮긴 것은 함께 계산한다"""
    x = got["required sum"]
    assert x["chosen"][0]["text"] == "3학점 남음" and x["chosen"][0]["used"] == {"R.1": "겹침 major", "X.1": "그대로", "X.2": "그대로"} and x["rows"]["t|전필 학점"] == "충족" and x["moved"] == []
    assert used(got["spare the required"]) == {"E.2": "옮김 major", "X.1": "그대로", "X.2": "그대로"} and got["spare the required"]["rows"]["t|고름"] == "충족"
    assert got["fewer credits"]["moved"] == ["2025-1|E.9"] and got["fewer credits"]["rows"]["t|합"] == "충족"
    x = got["cheaper second"]  # 앞 과정 때문에 이미 모자란 전공에서는 4학점보다 3학점을 옮긴다
    assert used(x) == {"E.4": "옮김 major", "Z.1": "그대로", "Z.2": "그대로"} and used(x, 1) == {"E.6": "옮김 major", "Z.3": "그대로", "Z.4": "그대로"}
    y = got["second"]  # 전공은 3학점만 남아서 앞 과정이 쓰고, 뒤 과정은 남는 교양에서 옮긴다
    assert used(y) == {"E.4": "옮김 major", "X.1": "그대로", "X.2": "그대로"} and used(y, 1) == {"G.3": "옮김 ge", "X.3": "그대로", "X.4": "그대로"} and y["rows"]["t|합"] == y["rows"]["common|교양 학점"] == "충족"


@node
def test_courses_that_wait_for_room(got):
    """인정 한도를 넘었거나 비슷한 과목을 인정해서 전공이 세지 않은 과목은, 센 과목을 옮기면 그 자리에 들어온다. 과정에 쓴 과목은 들어오지 않는다(한 과목을 두 번 쓰지 않는다). 옮길 것은 자리가 다시 차는 것부터 고른다"""
    a, b = got["limit before"], got["limit"]
    assert a["majors"] == {"t": 12} and a["open"]["셋"]["used"] == used(b) == {"X.1": "옮김 major", "X.2": "옮김 major", "X.3": "그대로"} and a["open"]["셋"]["lack"] == [["합", 6]]
    assert b["majors"] == {"t": 6} and b["rows"]["t|합"] == "18학점 남음" and b["general"] == a["general"] + 6
    x = got["limit refills"]  # 전공의 과목을 옮기면 6학점이 모자라게 되지만 인정받은 과목은 X.3 과 X.4 가 그 자리에 들어온다
    assert used(x) == {"X.1": "옮김 major", "X.2": "옮김 major", "Z.1": "그대로"} and x["majors"] == {"t": 18} and x["chosen"][0]["why"] == {"E.4": "major", "E.5": "major"}
    x, y = got["alike"], got["alike used"]
    assert used(x) == {"E.4": "옮김 major", "Z.1": "그대로", "Z.2": "그대로"} and x["majors"] == {"t": 12} and used(y) == {"E.4": "옮김 major", "E.5": "그대로", "Z.1": "그대로"} and y["majors"] == {"t": 6}
    assert y["why"]["t|합"] == ["E.4 general", "E.5 twin"]
    x = got["alike four"]  # E.1 을 옮기고 E.2 를 쓰면 남은 둘 가운데 고름을 채우는 E.3 이 들어온다
    assert used(x) == {"E.1": "옮김 major", "E.2": "그대로", "Z.1": "그대로"} and x["rows"]["t|고름"] == "충족" and x["majors"] == {"t": 9}
    assert b["over"] == {"t|인정": ["X.3 general"]} and got["limit first"]["over"] == {"t|인정": ["X.3 limit"]}  # 자리가 나도 안 들어오는 까닭
    assert got["limit gpa"]["chosen"][0]["why"] == {"X.3": "gpa"} and got["limit gpa"]["over"] == {"t|인정": ["X.3 limit"]}  # 전공에 들어온 것이 아니라 평점 때문에 뺐다
    x, y = got["counted"], got["counted and used"]  # 인정받은 과목을 세는 줄(2과목)은 깨지 않는다: 둘 다 옮기지도, 하나를 옮기고 기다리던 것을 쓰지도 않는다
    assert used(x) == {"X.3": "옮김 major", "Z.1": "그대로"} and used(y) == {"X.3": "그대로", "Z.1": "그대로"} and x["rows"]["t|인정 과목"] == y["rows"]["t|인정 과목"] == "충족" and x["chosen"][0]["text"] == y["chosen"][0]["text"] == "3학점 남음"
    x, y = got["counted two"], got["counted two back"]  # 두 과정이 나누어 깨지도 않는다. 뒤의 과정이 못 쓴 X.3 은 옮긴 X.1 대신 전공에 들어온 것이다
    assert used(x) == {"X.3": "그대로", "Z.1": "그대로", "Z.2": "그대로"} and used(x, 1) == {"Z.3": "그대로", "Z.4": "그대로"} and x["chosen"][1]["why"] == {"X.1": "major"}
    assert used(y) == {"X.1": "옮김 major", "Z.3": "그대로", "Z.4": "그대로"} and used(y, 1) == {"Z.1": "그대로", "Z.2": "그대로"} and y["chosen"][1]["why"] == {"X.3": "major"} and x["rows"]["t|인정 과목"] == y["rows"]["t|인정 과목"] == "충족"
    x = got["overlap refills"]  # 겹쳐서 인정된 과목은 그대로 전공이라 다른 전공의 빈자리에도 들어온다: E.4 를 옮기면 4학점, X.1 을 옮기면 1학점이 모자라게 된다
    assert used(x) == {"Z.1": "그대로", "Z.2": "그대로", "X.3": "겹침 major", "X.1": "옮김 major"} and x["majors"] == {"t": 16, "v": 3}
    # 두 과정: 한쪽이 기다리는 과목을 쓰고 다른 쪽이 센 과목을 옮긴다. 어느 쪽을 먼저 골라도 3학점이 모자라게 되고 고르기 전에 말한다
    assert got["limit two"]["majors"] == {"t": 9} and got["limit first"]["majors"] == got["limit back"]["majors"] == {"t": 12} and got["limit first"]["open"]["뒤"]["lack"] == got["limit back"]["open"]["앞"]["lack"] == [["합", 3]]


@node
def test_courses_put_into_the_major(got):
    """학생이 전공에 넣고 뺀 과목(update286)은 넣고 뺀 셈에서 시작한다. 넣은 과목은 제 전공 과목처럼 3학점까지 겹치거나 일반선택으로 옮기고, 뺀 과목은 자리가 나도 전공에 안 들어온다"""
    a, b = got["word before"], got["word"]
    assert (a["majors"], a["hands"]["t"], a["open"]["아홉"]["lack"], a["average"]) == ({"t": 6}, {"X.1": "on mine", "X.2": "off", "X.3": "off"}, [["합", 3]], 3.5)
    assert used(b) == {"X.1": "옮김 major", "X.2": "그대로", "X.3": "그대로"} and (b["majors"], b["general"], b["moved"], b["average"]) == ({"t": 3}, 9, ["2025-1|X.1"], 4)
    assert b["hands"]["t"] == {"X.2": "off", "X.3": "off"} and b["why"] == {"t|합": ["X.1 general"]}  # 옮긴 과목은 고르는 목록에 없고, 전공 시트가 까닭을 말한다
    x = got["word lap"]
    assert used(x) == {"X.1": "겹침 major", "X.2": "그대로", "X.3": "그대로", "X.4": "그대로"} and x["majors"] == {"t": 3} and x["moved"] == [] and x["hands"]["t"]["X.1"] == "on mine"
    # 전공에 넣은 교양은 학부대학의 과정에서도 교양으로 겹치지 않는다
    a, b = got["word ge before"], got["word ge"]
    assert (a["majors"], a["ge"], a["marked"]) == ({"t": 3}, 3, {"영역": ["G.1 major"]}) and used(b) == {"G.1": "옮김 major", "G.2": "겹침 ge", "X.1": "그대로"}
    assert (b["majors"], b["ge"], b["general"], b["marked"], b["chosen"][0]["move"]) == ({"t": 0}, 3, 6, {"영역": ["G.1 general"]}, {"names": ["G.1"], "ge": False})
    assert used(got["teaching"])["X.4"] == "옮김 teaching" and used(got["word teaching"])["X.4"] == "옮김 major" and got["teaching"]["general"] == got["word teaching"]["general"] == 9
    # 인정 한도: X.1 을 옮기면 기다리던 X.3 이 들어오는데 학생이 뺐으면 안 들어온다. 한도를 넘겨 넣은 X.3 은 옮겨도 자리가 나지 않는다
    a, b = got["room"], got["word no room"]
    assert (a["majors"], a["over"]) == ({"t": 12}, {}) and (b["majors"], b["over"]) == ({"t": 9}, {"t|인정": ["X.3 null"]})
    a, b = got["word over before"], got["word over"]
    assert (a["majors"], a["open"]["넘음"]["lack"]) == ({"t": 15}, [["합", 3]]) and (b["majors"], b["over"]) == ({"t": 12}, {"t|인정": ["X.4 limit"]}) and used(b)["X.3"] == "옮김 major"
    see = {k: (used(got[k]), got[k]["majors"]["t"]) for k in ("room first", "word room first", "word over first")}  # 옮길 것을 고를 때도 자리가 다시 차는지를 말대로 본다
    rest = {"Z.1": "그대로", "Z.2": "그대로"}
    assert see == {"room first": ({"X.1": "옮김 major", **rest}, 14), "word room first": ({"E.4": "옮김 major", **rest}, 12), "word over first": ({"E.4": "옮김 major", **rest}, 15)}
    x = got["word twice"]  # 시간표의 과목을 전선으로 또 넣었다: 그 과목은 주전공이고, 지울 때 함께 적을 것도 그대로다
    assert used(x)["X.1"] == "겹침 major" and x["majors"] == {"t": 3} and x["total"] == 12 and x["twice"] == {"manual:a": {"t|2025-1|X.1": True}}


@node
def test_not_only_the_own_major(got):
    x, y = got["mine"]["chosen"][0], got["mine and one"]["chosen"][0]
    assert (x["text"], x["have"], x["mineOnly"]) == ("1과목 남음", 12, True)
    assert (y["text"], y["have"], y["mineOnly"]) == ("충족", 12, False) and y["used"]["X.1"] == "그대로" and sorted(y["used"].values()) == ["겹침 major", "그대로", "옮김 major", "옮김 major"] and list(y["why"].values()) == ["major"]


@node
def test_general_education(got):
    """학부대학의 과정은 교양과 모두 겹친다. 다른 과정에 쓴 교양은 일반선택이 되고, 교양 영역을 채운 과목은 옮기지 않는다"""
    a, b = got["ge"], got["ge moved"]
    assert a["chosen"][0]["text"] == "충족" and used(a) == {"G.1": "겹침 ge", "G.2": "겹침 ge", "X.1": "그대로"} and a["ge"] == 6 and a["rows"]["common|교양 학점"] == "충족" and a["moved"] == []
    x = b["chosen"][0]
    assert x["text"] == "3학점 남음" and x["move"]["ge"] is True and sorted(x["used"].values()) == ["그대로", "옮김 ge"] and list(x["why"].values()) == ["ge"]
    assert b["ge"] == 3 and b["rows"]["common|교양 학점"] == "3학점 남음" and b["rows"]["common|영역"] == "충족" and b["total"] == a["total"] == 9


@node
def test_minor_never_overlaps(got):
    x = got["minor"]["chosen"][0]
    assert x["text"] == "충족" and sorted(x["used"].values()) == ["그대로", "그대로", "옮김 major", "옮김 major"] and "겹침 major" not in x["used"].values()
    assert len([c for c in ("M.1", "M.2") if x["why"].get(c) == "major"]) == 1 and got["minor"]["rows"]["u|부전공 필수"] == "충족"


@node
def test_average(got):
    see = {k: (v["chosen"][0]["text"], v["chosen"][0]["gpa"]) for k, v in got.items() if k.startswith("gpa")}
    assert see == {"gpa": ("충족", 3.08), "gpa low": ("평점 3.0 미만", 2.32), "gpa over": ("평점 4.0 이하", 4), "gpa unknown": ("확인 필요", None), "gpa without one": ("충족", 3.25), "gpa and S": ("충족", 3)}
    assert got["all good"]["chosen"][0]["have"] == 15 and got["gpa without one"]["chosen"][0]["why"] == {"X.4": "gpa"} and got["gpa low"]["chosen"][0]["kind"] == "left" and got["gpa low"]["chosen"][0]["summary"] == "12학점 중 12학점"


@node
def test_letter_grades(got):
    see = {k: (got[k]["chosen"][0]["text"], got[k]["chosen"][0]["why"]) for k in ("no S", "one S", "S since", "S before")}
    assert see["no S"] == see["S before"] == ("3학점 남음", {"X.1": "letter"}) and see["S since"] == ("충족", {})
    assert see["one S"][0] == "3학점 남음" and list(see["one S"][1].values()) == ["letter"] and list(see["one S"][1])[0] in ("X.1", "X.2")


@node
def test_groups_count(got):
    say = {k: (got[k]["chosen"][0]["text"], got[k]["chosen"][0]["have"], got[k]["chosen"][0]["groups"], got[k]["chosen"][0]["why"]) for k in ("groups empty", "groups part", "groups", "credits part", "credits")}
    assert say["groups empty"] == ("12학점 남음", 0, [["필수", None, "2과목 남음"], ["고르기", "1과목", "1과목 남음"], ["그 밖의 과목", None, "0과목"]], {})
    text, have, groups, why = say["groups part"]
    assert (text, have, groups) == ("3학점 남음", 9, [["필수", None, "1과목 남음"], ["고르기", "1과목", "충족"], ["그 밖의 과목", None, "1과목"]]) and list(why.values()) == ["limit"] and list(why)[0] in ("X.3", "X.4")
    assert say["groups"][:3] == ("충족", 12, [["필수", None, "충족"], ["고르기", "1과목", "충족"], ["그 밖의 과목", None, "1과목"]])
    text, have, groups, why = say["credits part"]
    assert (text, have, groups) == ("6학점 남음", 6, [["ㄱ", "6학점 이상", "3학점 남음"], ["ㄴ", "3학점까지", "1과목"]]) and list(why.values()) == ["limit"]
    assert say["credits"][:2] == ("충족", 12)
    assert used(got["credits cap"]) == dict.fromkeys(["X.1", "X.2", "X.3", "X.5"], "그대로")  # 한도 안에서는 학점이 많은 쪽


@node
def test_one_course_one_program(got):
    a, b, c = got["two"], got["two back"], got["three"]
    assert [x["text"] for x in a["chosen"]] == [x["text"] for x in b["chosen"]] == ["충족", "3학점 남음"]  # 둘 다 채울 수 없으면 먼저 고른 과정부터
    for x in (a, b):
        assert not set(used(x)) & set(used(x, 1)) and all(w.startswith("cert ") for y in x["chosen"] for w in y["why"].values())
    assert any(w == "cert 하나" for w in a["chosen"][1]["why"].values()) and any(w == "cert 둘" for w in b["chosen"][1]["why"].values())
    assert c["most"] == 2 and len(c["chosen"]) == 2 and c["near"] == [] and c["open"]["없음"] is None and c["open"]["셋"]["used"] in ({"X.1": "그대로", "Y.2": "그대로"}, {"Y.2": "그대로"})
    # 새로 고르는 과정이 먼저 고른 과정의 과목을 가져오면 말하고, 알려 줄 과정으로는 보이지 않는다
    d, e = got["taken from"], got["taken"]
    assert d["open"]["작은 것"]["text"] == "충족" and d["open"]["작은 것"]["lack"] == [["큰 것", 9]] and d["near"] == []
    assert [x["text"] for x in e["chosen"]] == ["12학점 남음", "충족"] and e["chosen"][0]["why"] == dict.fromkeys(FIVE[:3], "cert 작은 것")


@node
def test_list_of_the_entry_term(got):
    """목록은 입학한 학기의 것이고, 그때 공개된 목록이 없으면 그 뒤의 첫 목록이다. 입학한 뒤 목록에 들어온 과목은 인정되는지 몰라서 그것이 있어야 차면 확인 필요다"""
    see = {k: (v["chosen"][0]["list"], v["chosen"][0]["text"], sorted(v["chosen"][0]["used"]), v["chosen"][0]["later"]) for k, v in got.items() if k.startswith("list ")}
    assert see["list 2023"] == ("2023-1", "확인 필요", ["X.1", "X.2", "X.3"], ["X.3", "X.4"])  # Y.1 은 2023-1 목록까지 X.1 의 번호였다
    assert see["list 2024"] == ("2025-1", "3학점 남음", ["X.3", "X.5"], ["X.4"])  # X.2 는 빠졌고 Y.1 은 이제 X.1 이 아니다
    assert see["list 2025"] == ("2025-1", "확인 필요", ["X.1", "X.3", "X.4"], ["X.4"]) and see["list 2025 enough"][1:] == ("충족", ["X.1", "X.3", "X.4", "X.5"], [])
    assert see["list 2026"] == see["list 2027"] == ("2026-1", "충족", ["X.1", "X.3", "X.4"], [])
    x = got["required later"]["chosen"][0]  # 나중에 들어온 필수 과목은 이 학생에게 필수가 아니다
    assert (x["text"], x["groups"][0], x["later"]) == ("충족", ["필수", None, "충족"], [])
    x = got["new program"]["chosen"][0]
    assert (x["list"], x["text"], x["later"]) == ("2026-1", "6학점 남음", [])


@node
def test_which_records_count(got):
    see = {k: (got[k]["chosen"][0]["text"], got[k]["chosen"][0]["why"]) for k in ("graduate", "graduate counted", "graduate early", "ticked", "elsewhere", "again")}
    assert see["graduate"] == ("3학점 남음", {"X.3": "choice"}) and see["graduate early"] == ("3학점 남음", {"X.3": "early"})  # 졸업 학점에 넣은 대학원 과목만
    assert see["graduate counted"] == see["ticked"] == ("충족", {}) and see["elsewhere"] == ("3학점 남음", {}) and see["again"] == ("6학점 남음", {})


@node
def test_nearly_complete(got):
    """고르지 않아도 알려 줄 과정은 둘까지: 남은 학점과 고르면 모자라게 되는 학점이 3 이하인 것"""
    assert got["near"]["near"] == [["찬 것", "충족", 0], ["셋 남음", "3학점 남음", 3]]
    assert [got["near"]["open"][k]["lack"] for k in ("옮김", "많이 옮김")] == [[["합", 3]], [["합", 6]]]
    assert got["near chosen"]["near"] == [] == got["near two chosen"]["near"] and got["near most"]["near"] == [] and [x["text"] for x in got["near most"]["chosen"]] == ["충족"] * 2 and got["near moved"]["near"] == [["옮김", "3학점 남음", 3]]
    a, b = got["near unknown"], got["near not"]
    assert a["near"] == [["평점", "확인 필요", 0]] and [a["open"][k]["text"] for k in ("찬 것", "평점")] == ["확인 필요"] * 2
    assert b["near"] == [] and b["open"]["내 것만"]["text"] == "1과목 남음" and b["list"]["찬 것"][2] == "평점 3.0 미만"


@node
def test_not_open_last_year(got):
    """지난 1년에 열린 과목만으로는 다 채울 수 없는 과정. 이미 수강한 과목은 닫혔어도 된다. 알려 줄 과정에서도 빠진다"""
    a, b = got["shut"], got["not shut"]
    assert {k: (v["text"], v["shut"]) for k, v in a["open"].items()} == {"닫힘": ("3학점 남음", True), "필수 닫힘": ("3학점 남음", True), "셋만": ("3학점 남음", True)} and a["near"] == []
    assert {k: (v["text"], v["shut"]) for k, v in b["open"].items()} == {"닫힘": ("6학점 남음", False), "필수 닫힘": ("6학점 남음", False)}


@node
def test_open_within_three_years(got):
    """로드맵은 지난 3년에 열린 과목이면 남은 학기에도 열릴 것으로 보아서, 그 과목이 있으면 다 채울 수 있는 과정이다(update289). 학기마다 따로 본다"""
    x = got["three years"]
    assert {k: v["shut"] for k, v in x["open"].items()} == {"열림": False, "2024-1": False, "2023-2": True, "2025-W": False, "2024-W": True, "없음": True}
    assert {v["text"] for v in x["open"].values()} == {"3학점 남음"} and [n[0] for n in x["near"]] == ["열림", "2024-1"]  # 알려 줄 과정은 둘까지


@node
def test_courses_opened_under_other_numbers(got):
    """마지막 개설 학기와 학점은 그 학생에게 인정되는 번호까지 보고(update289), 지난 1년에 이름이 다른 과목으로도 열렸으면 그 이름을 모두 준다(update292). 목록의 이름으로도 열렸으면 표시한다"""
    a, b = ({k: tuple(v) for k, v in got[f"opened {y}"]["open"]["여러 번호"]["known"].items()} for y in (2023, 2024))
    assert a == {"O.1": ("열림", "다른 과목 도", 3), "O.2": ("열림", None, 2), "O.3": ("열림", "다른 과목", 2), "O.4": ("열림", "하나/둘", 3), "O.5": ("열림", "하나", 3), "O.6": ("2024-2", None, 2), "O.7": ("2023-1", None, 3), "O.8": (None, None, 3),
                 "O.9": ("열림", "끝난 번호", 2), "O.10": ("2022-2", None, 3)}
    assert b == {**a, "O.9": (None, None, 3)}  # 2024 학번에게는 끝난 번호가 인정되지 않는다


@node
def test_names_of_accepted_courses(got):
    """목록과 이름이 다른 과목은 그 이름으로도 찾게 준다(update292): 이미 수강한 학생이 찾으니 이제 열리지 않는 과목도. '(공유)'나 띄어쓰기만 다르면 뺀다. 첨단융합학부의 트랙은 찾을 이름만 있고 시트에는 적지 않는다"""
    a, b = (got[f"opened {y}"] for y in (2023, 2024))
    old = ["다른 과목→O.1", "다른 과목→O.3", "하나→O.4", "둘→O.4", "하나→O.5", "둘→O.5", "옛 과목→O.6", "옛 과목→O.7"]
    assert a["list"]["여러 번호"][4] == a["list"]["트랙 번호"][4] == [*old, "끝난 번호→O.9"] and b["list"]["여러 번호"][4] == old
    track = {k: tuple(v) for k, v in a["open"]["트랙 번호"]["known"].items()}
    assert {v[1] for v in track.values()} == {None} and {k: (v[0], v[2]) for k, v in track.items()} == {k: (v[0], v[2]) for k, v in a["open"]["여러 번호"]["known"].items()}


@node
def test_only_for_other_majors(got):
    """다른 전공의 학생만 수강할 수 있는 묶음 때문에 채울 수 없는 과정(update289): 까닭을 상태로 주고 아래 조건에서는 뺀다. 알려 줄 과정에서도 빠지고 로드맵에도 넣지 않는다. 이미 수강했으면 막지 않는다"""
    see = lambda k: (got[f"only {k} before"]["open"]["잠김"], [n[0] for n in got[f"only {k} before"]["near"]], got[f"only {k}"]["chosen"][0], got[f"only {k}"]["road"].get("잠김"))  # noqa: E731
    for k in ("own", "minor", "other had"):
        x, near, y, road = see(k)
        assert (x["barred"], x["notes"], near, y["barred"], road[0]) == (None, ["그 밖의 조건.", "가 전공생만 수강 가능."], ["잠김"], None, None), k
    x, near, y, road = see("other")
    assert (x["barred"], x["notes"], x["text"], near, y["barred"], y["notes"], road[0]) == ("가 전공생만", ["그 밖의 조건."], "3학점 남음", [], "가 전공생만", ["그 밖의 조건."], "가 전공생만")
    x, near, y, road = see("other full")
    assert (x["barred"], len(x["notes"]), x["text"], near, road) == (None, 2, "충족", ["잠김"], None)


@node
def test_what_to_take_first(got):
    """로드맵에 주는 먼저 수강할 조건은 수강한 과목으로 이미 채웠으면 없다(update289). 못 딴 과목은 세지 않고 두 번 수강한 과목은 한 번 센다"""
    see = {k[6:]: [v["road"]["학점 먼저"][1][1], v["road"]["과목 먼저"][1][0]] for k, v in got.items() if k.startswith("prior ")}
    a, b = "먼저 6학점", "먼저 2과목"
    assert see == {"none": [a, b], "one": [a, b], "both": [None, None], "dept": [None, b], "failed": [a, b], "twice": [a, b]}


@node
def test_courses_in_place_of_a_thesis(got):
    """몇 과목이어야 하는지 적히지 않은 졸업논문 줄: 대신하는 과목이 하나라도 남으면 나머지는 과정으로 옮긴다"""
    a, b = got["thesis both"]["chosen"][0], got["thesis one"]["chosen"][0]
    assert sorted(a["used"].values()) == ["그대로", "옮김 major"] and [w for w in a["why"].values()] == ["major"] and (b["used"], b["why"]) == ({"X.1": "그대로"}, {"E.7": "major"})


@node
def test_when_to_apply(got):
    """신청이 시작하기 30일 전부터 끝나는 날까지. 제목 옆에는 남은 졸업 요건이 없을 때만 보인다"""
    when = {"from": "2027-01-05", "to": "2027-01-27"}
    say = {k: (v["apply"], v["chosen"][0]["apply"] if v["chosen"] else None) for k, v in got.items() if k.startswith("apply ")}
    assert say == {"apply 2026-12-05": (None, None), "apply 2026-12-06": (when, when), "apply 2027-01-27": (when, when), "apply 2027-01-28": (None, None),
                   "apply left": (None, when), "apply not full": (None, None), "apply not chosen": (None, None)}
    assert [k for k, v in got["apply 2027-01-27"]["rows"].items() if v != "충족"] == ["common|grad-gpa"]  # 졸업 평점은 성적을 안 넣어 확인 필요


@node
def test_tracks_are_one_of_the_two(got):
    """첨단융합학부는 교과인증과정 트랙 하나가 졸업 요건이라 한 과정만 더 고르고, 가장 가까운 트랙이 쓰는 과목은 다른 과정에 쓰지 않는다"""
    a, b, c = got["track"], got["track not full"], got["track beside"]
    assert a["most"] == 1 and list(a["list"]) == ["다른 과정"] and a["open"]["트랙 과정"] is None and len(a["chosen"]) == 1
    assert a["rows"]["t|트랙"] == "충족" and used(a) == {"X.2": "그대로"} and a["chosen"][0]["why"] == {"T.1": "cert 가 트랙", "X.1": "cert 가 트랙"}
    assert b["rows"]["t|트랙"] == "필수 1과목 남음" and used(b) == {"X.2": "그대로"} and b["chosen"][0]["why"] == {"X.1": "cert 가 트랙"}
    assert c["rows"]["t|트랙"] == c["chosen"][0]["text"] == "충족" and c["why"]["t|트랙"] == ["T.1 cert 다른 과정", "X.1 cert 다른 과정"]  # 찬 트랙이 안 쓰는 과목은 쓰고, 트랙 시트에 어느 과정에 썼는지
    assert c["groups"]["t|트랙"] == [["가 트랙", "", []], ["나 트랙", "충족", ["T.7", "T.8", "T.9"]]] and a["groups"]["t|트랙"][0] == ["가 트랙", "충족", ["T.1", "T.2", "X.1"]]
    assert got["track apply"]["apply"] == {"from": "2027-01-05", "to": "2027-01-27"} and got["track apply"]["chosen"] == [] and got["track no apply"]["apply"] is None


@node
def test_best_of_all_splits(tmp_path):
    """지어낸 전공에서 아무 과정이나 만들어 과목을 나누는 길을 모두 세어 본다. 엔진이 고른 것은 남은 학점이 가장 적고, 그다음은 평점 조건을 채우고, 학점의 합이 덜 모자라고, 전공필수와 학점을 덜 옮긴 것이다"""
    pool = took("A.1:3:가::2025-1:전필", "A.2:3:가::2025-1:전필") + own(*[f"E.{i}" for i in range(1, 9)]) + ge("G.1", "G.2", "G.3") + free(*FIVE)
    base = {"best": 60, "entryYear": 2024, "data": WORLD, "sums": ["t|합", "u|부전공 학점", "common|교양 학점", "common|grad-credits", "common|grad-gpa"]}
    x = run({"one": {**base, "seed": 5, "picks": [[MAJOR, "single"]], "pool": pool},
             "minor": {**base, "seed": 6, "picks": [[MAJOR, "parallel"], [MINOR, "minor"]], "pool": pool + took("M.1:3:다", "M.2:3:다", "M.3:3:다", "M.4:3:다")}}, tmp_path)
    for k, y in x.items():
        assert y["bad"] == [] and y["students"] == 60 and min(y["moved"], y["overlap"], y["full"], y["short"]) >= 15, (k, y)
    # 전공이 세지 않은 과목이 빈자리를 기다리는 전공: 인정 한도, 비슷한 과목, 인정받은 과목을 세는 줄
    base, far, waits = {**base, "sums": [*base["sums"][:1], *base["sums"][2:]]}, pool + took("Z.1:3:라", "Z.2:3:라", "Z.3:3:라"), {"limit": 15, "alike": 4, "count": 3}
    count = made(LIMIT["versions"][0]["requirements"][-1]["accept"], *BASE, row("인정 과목", "major_elective", accept={"max": 6, "parts": [{"depts": ["나"]}]}, min_count=2))
    x = run({k: {**base, "seed": 7 + i, "picks": [[p, "single"]], "pool": far} for i, (k, p) in enumerate((("limit", LIMIT), ("alike", ALIKE), ("count", count)))}, tmp_path)
    for k, y in x.items():
        assert y["bad"] == [] and y["students"] == 60 and min(y["moved"], y["overlap"], y["full"]) >= 15 and y["waits"] >= waits[k], (k, y)
    # 아무 과목이나 전공에 넣고 뺀 학생(update286)
    x = run({k: {**base, "seed": 11 + i, "picks": [[p, "single"]], "pool": far, "words": True} for i, (k, p) in enumerate((("plain", MAJOR), ("limit", LIMIT), ("alike", ALIKE), ("count", count)))}, tmp_path)
    for k, y in x.items():
        assert y["bad"] == [] and y["students"] == 60 and min(y["moved"], y["overlap"], y["full"], y["put"]) >= 15, (k, y)


@node
def test_anyone_can_choose(tmp_path):
    """레포 자료의 아무 학생이 과정을 하나나 둘 고른다: 고르지 않으면 요건이 그대로이고, 골라도 졸업 학점은 그대로이고, 모자라게 되는 요건과 과정은 미리 말하고, 한 과목은 한 과정에만 쓰고, 전공과는 3학점까지만 겹친다.
    일반선택으로 옮긴 셈은 그 과목들의 교과구분을 바꾼 기록의 셈과 같다. 절반은 아무 과목이나 전공에 넣고 뺀 학생이다(update286)"""
    x = run({"a": {"random": 60, "seed": 11}}, tmp_path)["a"]
    assert x["bad"] == [] and x["students"] >= 50 and x["choices"] >= 80 and x["moved"] >= 10 and x["overlap"] >= 8 and x["full"] >= 40 and x["words"] >= 60
