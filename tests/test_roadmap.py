"""로드맵(백엔드 update171, 사용자 12/2): web/js/requirements.js planRoadmap 과 scripts/roadmap_offers.py.
node 로 tests/roadmap_runner.mjs 를 돌려 본다(가짜 과정 + 레포 자료 동물생명공학전공)."""

import json
import re
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from types import SimpleNamespace

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import roadmap_offers as ro  # noqa: E402

NODE = shutil.which("node")
PARTS = 4  # roadmap_runner.mjs 를 나누는 몫
pytestmark = pytest.mark.skipif(NODE is None, reason="node 없음")


@pytest.fixture(scope="module")
def out():
    need = [ROOT / "web" / "data" / "semesters" / "2026-1.json", ROOT / "web" / "data" / "requirements" / "course_map.json"]
    if not all(p.exists() for p in need):
        pytest.skip("web/data 가 없다(python scripts/export_web.py)")
    # 레포의 모든 과정을 도는 묶음이 오래 걸려서(혼자 돌리면 1분 반) 네 몫으로 나눠 함께 돌리고 합친다
    def run(k):
        r = subprocess.run([NODE, str(ROOT / "tests" / "roadmap_runner.mjs"), str(ROOT), str(k), str(PARTS)], capture_output=True, text=True, cwd=ROOT, timeout=900)
        assert r.returncode == 0, r.stderr
        return json.loads(r.stdout)

    with ThreadPoolExecutor(PARTS) as pool:
        first, *others = pool.map(run, range(PARTS))
    for x in others:
        for a, b in ((first["u186"]["ge"], x["u186"]["ge"]), (first["u187"]["repo"], x["u187"]["repo"]), *((first["u190"], {k: x["u190"][k] for k in ("still", "asked")}),)):
            for k, v in b.items():
                a[k] += v  # 수와 목록
        for k, v in x.items():
            first.setdefault(k, v)
    return first


def test_offer_helpers(out):
    o = out["offer"]
    assert o[0] == {"open": True, "biennial": False} and o[1]["open"] is False  # A 는 1학기에만
    assert o[2]["open"] is False  # H 는 2022 뒤로 안 열림(최근 3해 밖)
    assert o[3] == {"open": False, "biennial": True} and o[4] == {"open": True, "biennial": True}  # J 는 2024, 2026 에 열려 2027 은 아니고 2028
    assert o[5] == {"1": [], "2": [2023, 2024, 2025, 2026], "S": [], "W": []} and o[6] == "전필" and o[7] is None  # 계절학기 칸이 없으면 빈 목록(update175)
    assert out["terms"] == [["2026-2", "2027-1", "2027-2", "2028-1"], ["2027-1", "2027-2"], []]
    assert out["target"] == ["2028-2", "2027-1", "2027-1"]  # 4학년 2학기, 지났으면 첫 학기
    # 재학연한 끝(update175, 학칙 제53조): 25학번은 8학년 2학기(2032-2)까지, 학번을 모르면 첫 학기 해부터 8해(16학기). 179판의 6학년 2학기는 사용자 12/3 로 넓혔다
    assert out["targets"][0][0] == "2027-1" and out["targets"][0][-1] == "2032-2" and out["targets"][1] == 16


def test_new_year_has_only_its_first_term(out):
    """update250: 1학기 편람만 먼저 들어온 새 해. 학기마다 제 끝 해까지 3해를 본다"""
    n = out["newYear"]
    shut, opened = {"open": False, "biennial": False}, {"open": True, "biennial": False}
    assert n["years"] == [2021, 2026] and n["spring"] == [shut, opened, {"open": False, "biennial": True}]  # 2024 에만 열린 과목, 2027 에 새로 열린 과목, 2025 와 2027
    assert n["fall"] == opened and n["odd"] == {"open": True, "biennial": True}
    assert n["moved"] == [["N"], []] and n["replaced"] == [["N"], ["P"], ["P"]]


def test_plan_places_by_half_grade_and_prereq(out):
    b = out["basic"]
    assert [t[:3] for t in b["terms"]] == [["2027-1", 3, 1], ["2027-2", 3, 2], ["2028-1", 4, 1], ["2028-2", 4, 2]]
    by = {c: t[0] for t in b["terms"] for c in t[4]}
    assert by["A"] == "2027-1" and by["D"] == "2028-1"  # 1학기에만 열리고, D 는 선이수 A 다음
    assert by["B"] == "2027-2" and by["C"] == "2027-1"  # 2학기에만, 학년이 지난 C 는 첫 학기
    assert {"G", "E"} <= set(by) and out["tags"]["G"][4] == "choice"  # 몇 중 몇은 낮은 학년부터 둘
    assert {"F", "X1", "X2"} <= set(by) and "Y" not in by  # 전공 학점은 그 과정 학과 전선으로(남의 학과 Y 는 아님, 사용자 12/2 '전선은 과목')
    assert b["left"] == [["H", "not_offered", "required"]]
    assert b["notes"] == [["eng", "강의 언어 자료가 없는 조건"], ["thesis", "thesis"]]
    slots = [s for t in b["terms"] for s in t[5]]
    assert "ge:지성의 열쇠:6x2" in slots and slots.count("ge:교양 학점:3x1") == 2  # 교양은 자리(영역 2, 교양 총 학점의 나머지). 한 학기 같은 요건 자리는 하나로(180판 ③)
    assert sum(int(x.split("x")[1]) for x in slots if x.startswith("free:")) == 6  # 졸업 130 - 들은 70 - 과목 30 - 교양 자리 12 = 일반선택 18학점
    assert b["slotsLeft"] == {"ge": 0, "major": 0, "free": 0} and b["target"] == 15
    assert all(t[3] <= 18 for t in b["terms"])
    assert out["tags"]["D"][3] == ["A"] and out["tags"]["A"][0] == 1 and out["tags"]["C"][0] is None


def test_plan_reports_what_does_not_fit(out):
    p = out["prereq"]  # 2027-2 ~ 2028-1: 1학기가 하나뿐이라 A 다음 학기에 D 를 못 넣는다
    assert ["D", "prereq", "required"] in p["left"] and "A" in p["terms"][1][4]
    f = out["full"]  # 학기 3학점
    assert [t[3] for t in f["terms"]] == [3, 3, 3, 3] and ["D", "full", "required"] in f["left"] and ["X1", "full", "elective"] in f["left"]
    c = out["clash"]  # A 와 K 는 같은 1학기 같은 시각
    assert ["K", "clash", "required"] in c["left"] and "A" in c["terms"][0][4]
    t = out["taken"]  # 들은 A, C 는 빼고, 상한 밖 B 는 학점을 세지 않는다
    codes = [c for x in t["terms"] for c in x[4]]
    assert "A" not in codes and "C" not in codes and t["terms"][1][3] == 15
    assert sum(int(s.split("x")[1]) for x in t["terms"] for s in x[5] if s.startswith("major:전공 학점")) == 2  # 채울 전선이 모자라면 전공 자리


def test_labels_tags_reasons_counts(out):
    """디자인 179판 셋: ① 요건 이름(주전공이면 줄 이름만, 다른 과정이면 과정 이름 앞에)과 태그 ② 못 넣은 까닭 글 ③ 넣은 과목 수"""
    lab = out["labels"]
    assert lab["A"] == ["전공필수", ["1학기만"]] and lab["C"] == ["전공필수", []]
    assert lab["D"] == ["전공필수", ["1학기만", "선이수 가과목"]] and lab["G"][0] == "선택필수"
    assert out["leftText"] == [["H", "남은 학기에 열리지 않아요", "전공필수"]]
    assert out["counts"] == {"total": 10, "placed": 9}
    assert ["K", "가과목", "가과목 수업과 시간이 겹쳐요"] in out["clashText"]
    assert ["A", "나학과 전공필수", ["1학기만"]] in out["otherLabel"]


def test_tracks_and_numbered_series(out):
    t = {c: x[0] for x in out["track"]["terms"] for c in x[4]}
    assert t["C"] == "2027-2"  # 이수표준형태 2학년 2학기: 학년이 지나 2학기 칸만 맞는 첫 학기(없으면 2027-1)
    s0, s1, s2 = out["series"]  # 유기화학 1 → 유기화학 2
    assert [x[4] for x in s0["terms"]] == [["S1"], ["S2"]]
    assert s1["terms"][0][4] == ["S2"]  # 1 을 들었으면 바로
    assert sorted(s2["terms"][0][4]) == ["S1", "S2"] and s2["left"] == []  # 학기가 하나뿐이면 같은 학기에(update187: 번호 차례는 권장이라 이것 때문에 빼지 않는다)


def test_plan_on_repo_data(out):
    r = out["real"]  # 동물생명공학전공 가상의 25학번: 3학년 1학기 전필 셋, 2학기 넷, 4학년에 논문연구와 경제동물생산학
    assert r["left"] == [] and [t[0] for t in r["terms"]] == ["2027-1", "2027-2", "2028-1", "2028-2"]
    by = {c: t for t in r["terms"] for c in t[3]}
    for code in ("5252.301", "5252.302", "5252.410"):
        assert by[code][1] == 1  # 1학기에만 열리는 3학년 과목
    for code in ("5252.307A", "5252.309A", "M1702.000600"):
        assert by[code][1] == 2
    assert by["M1702.000400"][0] in ("2028-1", "2028-2") and all(t[2] <= 18 for t in r["terms"])
    assert sum(r["slotsLeft"].values()) > 0  # 이 가상의 학생은 들은 학점이 적어 4학년 2학기까지 18학점으로 다 못 채운다(화면이 알린다)


def test_offers_build_with_fake_reader(tmp_path):
    hist = tmp_path / "history"
    hist.mkdir()
    for name in ("2024-1", "2024-2", "2025-1", "2025-S", "2025-2", "2026-1"):
        (hist / f"{name}.xls").write_bytes(b"")
    # history 에 없는 학기는 data/raw 의 날짜별 편람 가운데 가장 늦은 것(update175). history 에 있는 학기의 날짜별 편람은 쓰지 않는다
    for name in ("2026-W_2026-11-13_0008", "2026-W_2026-11-28_0613", "2026-1_2026-03-02_1200", "2019-W_2019-11-01_0000"):
        (tmp_path / f"{name}.xls").write_bytes(b"")
    data = {"2024-1": {"A": [(3, "전필"), (3, "전필")], "B": [(0, "교양")]}, "2024-2": {"A": [(2, "전선")]},
            "2025-1": {"C": [(1, "전선"), (2, "전선"), (2, "전선")]}, "2025-S": {"A": [(0, "교양")], "S": [(2, "전선")]}, "2025-2": {},
            "2026-1": {"A": [(4, "전필"), (0, "전필")]}, "2026-W_2026-11-28_0613": {"B": [(0, "교양")], "S": [(1, "전필")]}}
    d = ro.build(hist, 2024, reader=lambda f: data[f.stem])
    assert d["years"] == [2024, 2025] and d["terms"] == ["2024-1", "2024-2", "2025-1", "2025-S", "2025-2", "2026-1", "2026-W"]  # years 의 끝 해는 2학기까지 든 해(update250)
    assert d["courses"]["A"] == [4, "101", "100", "전필", "010", "000"]  # 학년과 교과구분은 마지막으로 열린 정규 학기(2026-1) 값, 계절학기 비트는 끝 두 칸
    assert d["courses"]["B"] == [0, "100", "000", "교양", "000", "001"] and d["courses"]["C"] == [2, "010", "000", "전선"]  # 계절학기에 안 열렸으면 넷째 칸까지
    assert d["courses"]["S"] == [1, "000", "000", "전필", "010", "001"]  # 계절학기에만 열렸으면 마지막 계절학기 값


def test_offers_take_in_one_term(tmp_path):
    """update250: 지금 학기는 편람을 받을 때마다 그 학기만 새로 넣는다. 한꺼번에 만든 것과 같다. 새 해 1학기만 들어왔을 때 years 의 끝 해는 그대로다(옛 앱은 그 해까지 3해를 본다)"""
    hist = tmp_path / "history"
    hist.mkdir()
    read = {"2025-1": {"A": [(3, "전필")], "B": [(1, "교양")], "D": [(2, "전선")]}, "2025-S": {"A": [(1, "교양")], "S": [(2, "전선")]}, "2025-2": {"B": [(2, "교양")]}, "2025-W": {"S": [(1, "교양")]},
            "2026-1": {"A": [(4, "전선")], "B": [(1, "교양")], "D": [(3, "전필")]}, "2026-S": {"S": [(4, "전필")]}, "2026-2": {"C": [(1, "전선")]}, "2026-W": {"C": [(3, "교양")]},
            "2027-1": {"A": [(2, "전필")], "D": [(0, "")], "N": [(1, "전선")]}}
    for name in read:
        (hist / f"{name}.xls").write_bytes(b"")
    whole = ro.build(hist, 2025, reader=lambda f: read[f.stem])
    assert whole["years"] == [2025, 2026] and whole["terms"][-1] == "2027-1" and whole["source"] == "서울대학교 수강편람(2025학년도부터 2027학년도 1학기까지)"
    assert whole["courses"] == {"A": [2, "111", "000", "전필", "100", "000"], "B": [1, "110", "100", "교양"], "C": [1, "000", "010", "전선", "000", "010"], "D": [0, "111", "000", ""],
                                "N": [1, "001", "000", "전선"], "S": [4, "000", "000", "전필", "110", "100"]}
    part = {"years": [], "terms": [], "courses": {}}
    for t in ("2025-1", "2026-2", "2026-S", "2027-1", "2025-W", "2025-S", "2026-1", "2025-2", "2026-W", "2026-S", "2027-1"):  # 어느 차례로, 두 번 넣어도
        part = ro.add_term(part, t, read[t])
    assert part == {k: whole[k] for k in part}
    assert ro.kept(whole, "2025-S") == {"A": [(2, "전필")], "S": [(4, "전필")]} and ro.kept(whole, "2027-S") == {}

    f = tmp_path / "offers.json"
    before = ro.build(hist, 2025, reader=lambda f: read[f.stem] if f.stem != "2027-1" else {})
    before = {**before, "checked_on": "2020-01-01", "years": [2025, 2026], "terms": before["terms"][:-1], "source": ro.source_text(before["terms"][:-1]),
              "courses": {c: [v[0], *[x[:2] if set(x) <= set("01") and x else x for x in v[1:]]] for c, v in before["courses"].items()}}
    f.write_text(json.dumps(before, ensure_ascii=False), encoding="utf-8")
    was = f.read_bytes()
    take = lambda got: ro.update(tmp_path / "x.xls", "2027-1", f, reader=lambda _: got)
    assert "덜 차서" in take({}) and "덜 차서" in take({"A": [(2, "전필")]}) and f.read_bytes() == was  # 작년 1학기 세 과목의 절반이 안 되면 기다린다
    assert take(read["2027-1"]) == "열린 학기 표: 2027-1 3과목"
    now = json.loads(f.read_text(encoding="utf-8"))
    assert {k: now[k] for k in part} == part and now["checked_on"] > "2020-01-01" and now["note"] == whole["note"]
    was = f.read_bytes()
    assert "그대로" in take(read["2027-1"]) and f.read_bytes() == was  # 바뀐 것이 없으면 쓰지 않는다
    take({"A": [(2, "전필")], "B": [(1, "교양")]})  # D 와 새 과목 N 이 빠지고 B 가 늘었다
    now = json.loads(f.read_text(encoding="utf-8"))["courses"]
    assert "N" not in now and now["D"][1] == "110" and now["B"] == [1, "111", "100", "교양"] and now["S"] == whole["courses"]["S"]


def test_offers_file_and_export():
    d = json.loads((ROOT / "data" / "requirements" / "offers.json").read_text(encoding="utf-8"))
    past = {p.stem for p in (ROOT / "data" / "history").glob("*.json") if p.stem >= "2021"}
    assert past <= set(d["terms"])  # 지난 학기가 모두 들었다: 지금 학기일 때 받은 편람으로 들어가 있다(update250)
    assert all(len(b) == int(d["terms"][-1][:4]) - 2020 for v in d["courses"].values() for b in (v[1], v[2], *v[4:]))  # 비트는 마지막 학기의 해까지
    assert d["years"][0] == 2021 and len(d["courses"]) > 4000 and {"2025-S", "2025-W", "2026-W"} <= set(d["terms"])
    assert d["courses"]["F11.101"][4:] and len([v for v in d["courses"].values() if len(v) == 6]) > 300  # 글쓰기는 계절학기에도 열린다(update175)
    assert "1" in d["courses"]["5252.301"][1] and "1" not in d["courses"]["5252.301"][2]  # 동물영양학 및 실험: 1학기
    src = (ROOT / "scripts" / "export_web.py").read_text(encoding="utf-8")
    assert '"lecture_lang.json", "offers.json"' in src  # web/data/requirements/ 로 옮긴다


def test_tracks_file_sources_and_export(out):
    """update172(법무 12/3 '이수표준형태(tracks.json): 돼', 출처 줄 둘): tracks.json 을 레포에 두고 웹으로 옮긴다. 출처 글은 자료의 source 와 roadmapSources"""
    t = json.loads((ROOT / "data" / "requirements" / "tracks.json").read_text(encoding="utf-8"))
    assert t["source"] == "서울대학교 교과과정(2024학년도 기준) 전공별 교과목(학사)의 이수표준형태" and len(t["programs"]) >= 130  # 91 → 134개 과정(update248)
    ab = t["programs"]["animal-biotech"]
    assert ab["519.002"] == ["2-1"] and ab["5252.202A"] == ["2-2"]  # 동물생명공학전공 표: 칸 값만(과목 이름, 해설 글은 없음)
    assert all(re.fullmatch(r"[1-6]-[12]", k) for v in t["programs"].values() for ks in v.values() for k in ks)
    o = json.loads((ROOT / "data" / "requirements" / "offers.json").read_text(encoding="utf-8"))
    assert o["source"] == ro.source_text(o["terms"]) and ro.source_text(["2021-1", "2026-W"]) == "서울대학교 수강편람(2021~2026학년도)"
    assert ro.source_text(["2021-1", "2027-1"]) == "서울대학교 수강편람(2021학년도부터 2027학년도 1학기까지)"  # 한 해가 다 들기 전에는 어느 학기까지인지 적는다(update250)
    src = (ROOT / "scripts" / "export_web.py").read_text(encoding="utf-8")
    assert '"offers.json",\n                 "tracks.json"' in src
    s = out["sources"]
    assert s["file"] == ["권장 이수 학기: 서울대학교 교과과정(2024학년도 기준) 전공별 교과목(학사)의 이수표준형태",
                         "선이수: 서울대학교 농업생명과학대학 학생회 전공로드맵(각 전공 사무실 검토, 2025년 1월)",
                         f"개설 학기와 권장 학년: {o['source']}"]
    assert s["sameTerms"] and s["programs"] == ["tracks", "offers"]
    assert s["none"] == ["offers"] and s["otherProgram"] == ["offers"] and s["empty"] == []  # 고른 과정에 이수표준형태가 없으면 편람 줄만
    assert s["bare"] == ["권장 이수 학기: 서울대학교 교과과정(2024학년도 기준) 전공별 교과목(학사)의 이수표준형태", "개설 학기와 권장 학년: 서울대학교 수강편람(2022~2027학년도)"]


def test_tracks_match_programs():
    import roadmap_tracks as rt  # PDF 는 레포에 없어서 읽기는 조사 때만 돈다(pdfplumber)

    progs = [{"id": "ab", "unit": "식품·동물생명공학부", "program": "동물생명공학전공"}, {"id": "fb", "unit": "식품·동물생명공학부", "program": "식품생명공학전공"},
             {"id": "cbe", "unit": "화학생물공학부", "program": "화학생물공학부"}]
    tables = [{"dept": "525", "dept_name": "식품 동물생명공학부", "major": None, "rows": {1: {1: [], 2: [("M1702.000100", "**")]}}},
              {"dept": "525", "dept_name": "식품 동물생명공학부", "major": "동물생명공학전공", "rows": {2: {1: [("519.002", "*")], 2: [("500.301A", "*")]},
                                                                                     3: {1: [], 2: [("500.301A", "*")]}}},
              {"dept": "458", "dept_name": "화학생물공학부", "major": None, "rows": {2: {1: [("458.201", "*")], 2: []}}}]
    got = rt.match(tables, progs)
    assert got["ab"] == {"500.301A": ["2-2", "3-2"], "519.002": ["2-1"], "M1702.000100": ["1-2"]}  # 학과 전체 표는 그 학과 전공 모두에
    assert got["fb"] == {"M1702.000100": ["1-2"]} and got["cbe"] == {"458.201": ["2-1"]}
    assert rt.norm("물리⋅천문학부") == rt.norm("물리·천문학부") == "물리천문학부"


def test_tracks_match_names_of_the_booklet():
    """update248: 앱의 이름과 책자의 머리가 다르게 적힌 과정, 학과 전체의 표, 연합전공, 책자를 쓰지 않는 학부"""
    import roadmap_tracks as rt

    progs = [{"id": i, "unit": u, "program": n} for i, u, n in (
        ("pol", "정치외교학부", "정치학전공"), ("dip", "정치외교학부", "외교학전공"), ("ceramic", "공예과", "공예과 도자공예전공"), ("arch", "건축학과", "건축학전공(5년제)"),
        ("info", "연합전공", "정보문화학"), ("chip", "첨단융합학부", "차세대지능형반도체전공"), ("pharm", "약학계열(6년제)", "약학과(6년제)"), ("cse", "컴퓨터공학부", "컴퓨터공학부"))]
    assert [rt.short_name(x) for x in progs] == ["정치학전공", "외교학전공", "도자공예전공", "건축학전공", "정보문화학", "차세대지능형반도체전공", "약학과", "컴퓨터공학부"]
    table = lambda dept, major, code: {"dept": "1", "dept_name": dept, "major": major, "rows": {1: {1: [(code, "*")], 2: []}}}
    got = rt.match([table("정치외교학부", "외교학전공", "A.1"), table("공예과", "도자공예전공", "A.2"), table("건축학과", "건축학전공", "A.3"), table("연합전공 정보문화학", None, "A.4"),
                    table("첨단융합학부", "차세대지능형반도체전공", "A.5"), table("약학과", None, "A.6")], progs)
    assert {i: list(v) for i, v in got.items()} == {"pol": ["A.1"], "dip": ["A.1"], "ceramic": ["A.2"], "arch": ["A.3"], "info": ["A.4"], "pharm": ["A.6"]}
    t = json.loads((ROOT / "data" / "requirements" / "tracks.json").read_text(encoding="utf-8"))["programs"]
    unit = {f.stem: json.loads(f.read_text(encoding="utf-8"))["unit"] for f in (ROOT / "data" / "requirements" / "programs").glob("*.json")}
    of = lambda name: [t.get(i) for i, u in unit.items() if u == name]
    assert of("첨단융합학부") == [None] * 5 and all(of("역사학부")) and all(of("국악과")) and len(of("국악과")) == 5
    assert len([x for x in of("연합전공") if x]) >= 11 and len([x for x in of("연계전공") if x]) >= 12


def test_booklet_tables_are_read_by_position():
    """update248: 책자의 표는 칸이 놓인 자리로 읽는다. 학기는 표 머리의 칸이고, 학년 글자는 제 칸의 한가운데에 있다"""
    import roadmap_tracks as rt

    table = SimpleNamespace(rows=[SimpleNamespace(cells=[(0, 0, 40, 20), (40, 0, 200, 20), (200, 0, 360, 20)])])
    assert rt.half_columns(table, ["학년학기", "I", "II"]) == rt.half_columns(table, ["학년\n학기", "Ⅰ", " Ⅱ"]) == {1: (40, 200), 2: (200, 360)}
    assert rt.half_columns(table, ["과목", "I", "II"]) is None and rt.half_columns(table, ["학년학기", "I", None]) is None
    assert rt.year_bands([(30, [1]), (50, [2])], [40, 60], 20) == [(20, 40, [1]), (40, 60, [2])]
    assert rt.year_bands([(50, [1, 2]), (110, [3])], [40, 60, 80, 100, 140], 20) == [(20, 80, [1, 2]), (80, 140, [3])]  # 여러 줄에 걸친 학년 칸
    assert rt.year_bands([(30, [2]), (90, [3])], [40, 60, 80, 100, 120], 20) == [(20, 80, [2]), (80, 100, [3])]  # 학년을 첫 줄에만 적은 표: 아래 줄은 앞 학년 것
    assert rt.covers(0, 10, 4, 30) and not rt.covers(0, 10, 6, 30)  # 줄에 조금 걸친 칸은 그 학년이 아니다


def test_grad_view_plan_feeds_roadmap(out):
    """update172(프론트엔드 12/3 ① 'gradView 가 과정마다 센 줄을 돌려줘'): view.plan 은 시트와 같은 셈의 줄(체크한 교양 과목은 교양으로)이고 view.taken 과 함께
    planRoadmap 에 그대로 넘긴다. 화면이 evaluateProgram 을 다시 부르면 체크한 교양 과목이 교양 학점에서 빠졌다"""
    v = out["viewPlan"]
    assert v["n"] == 1 and v["program"] == "animal-biotech" and v["role"] == "single" and v["same"] is True
    assert v["geView"] == v["geDirect"] + 3 and v["taken"] is True and v["placed"] is True


def test_spread_courses_by_term_target(out):
    """update172(프론트엔드 12/3 ④ '목표를 늦추면 과목은 앞 장에 몰리고 6학년 2학기는 0학점이야. 과목도 학기 목표 학점으로 고르게'):
    과목도 목표 학점(넣을 것 모두 ÷ 학기 수, 상한 안) 안의 학기부터 넣고, 목표 안에 자리가 없을 때만 상한까지 채운다. 권장 학기에는 2학점까지 더 담는다(update187)"""
    one, two, more = out["spread"]
    assert one == [3, ["P1", "P2", "P3", "P4"], [3, 3, 3, 3]]  # 전에는 넷 다 첫 학기(12학점, 상한 18 안)
    assert two == [6, ["P1+P2", "P3+P4"], [6, 6]]
    assert more[0] == 8 and more[1] == ["P1+P2+P3", "P4", "", ""] and sum(more[2]) == 32  # 일반선택 자리까지 32학점이면 목표 8: 권장 학기에 10학점까지 과목 셋(9학점), 다음은 둘째 학기로


def test_design180_tags_actual_and_slots_left(out):
    """디자인 180판: 격년 태그, 시간 미정 태그(끝), 이미 나온 학기 편람에 없는 과목은 그 학기에 안 열림, 못 넣은 자리는 종류마다"""
    t = out["tags180"]
    assert t["N"] == ["2027-1", ["1학기만", "시간 미정"], False, True]
    assert t["J"] == ["2028-1", ["격년 1학기", "시간 미정"], True, True] and t["C"][1] == []
    a = out["actual"]
    assert a["C"] == ["2027-1", False] and a["N"] == ["2028-1", True]  # 2027-1 편람에 N 이 없다
    assert out["slotsLeft"] == [{"ge": 0, "major": 0, "free": 0}, {"ge": 12, "major": 0, "free": 0}]


def test_english_order_in_roadmap(out):
    """영어는 그 구간 단계부터 한 단계씩, 앞 단계 다음 학기 뒤로(update172). 영어 과목만큼 외국어 자리가 준다"""
    p0, p1, p2, p3 = out["engPlan"]
    assert p0 == {"courses": [["2026-1", "F21.100"], ["2026-2", "F21.101"]], "slots": 1}  # 기초영어 구간: 기초영어 → 대학영어 1
    assert p1 == {"courses": [["2026-1", "F21.101"]], "slots": 1}
    assert p2 == {"courses": [], "slots": 1}  # 대학영어 1 을 들었으면 영어는 끝
    assert p3["courses"] == [["2026-1", "F21.101"]]  # 수강부적격으로 들은 대학영어 2 는 없는 셈


def test_english_ineligible_cases(out):
    """사용자 12/3 'TEPS 270 에 대학영어 2 만 들었는데 충족'. 2025학년도 2학기 기초교양 수강편람 137~141쪽"""
    e = out["engEval"]
    assert e["only2"] == ["remaining", "1과목 남음", ["F21.202:order"], ["F21.202:order"], "2과목 남음"]  # 외국어 과목 수에서도 빠진다
    assert e["order"][:2] == ["met", "충족"] and e["order"][2] == []
    assert e["same"][2] == ["F21.202:same_term"] and e["same"][1] == "충족"  # 같은 학기 두 단계: 높은 쪽만
    assert e["direct2"][1:3] == ["충족", []]  # 구간 2 는 대학영어 2 부터 바로
    assert e["basicFirst"][2] == ["F21.101:order"] and e["basicThen"][1:3] == ["충족", []]  # 기초영어 구간은 기초영어 먼저
    assert e["lower"][2] == ["F21.101:lower"]  # 점수보다 낮은 단계
    assert e["noTerm"][1:3] == ["충족", []]  # 학기를 모르면 따지지 않는다
    assert out["inel"] == [["F21.201", "same_term"], ["F21.301", "order"], ["F21.302", "order"]]


def test_u175_terms_targets_and_names(out):
    """update175(사용자 12/3 '졸업 목표는 최대 학년까지로 해줘. 6학년으로 제한하지 말고', '계절학기도 넣어줘야 함'): 학기 목록, 재학연한 끝, 넣은 학년, 학기 이름"""
    u = out["u175"]
    assert u["terms"][0] == ["2027-1", "2027-S", "2027-2", "2027-W", "2028-1", "2028-S"]  # 목표(2028-1) 바로 뒤 여름학기까지(8월 졸업)
    assert u["terms"][1][0] == "2027-S" and u["terms"][2][0] == "2027-1"  # 지금이 1학기면 그 여름학기도, 지금이 겨울학기면 그 겨울학기는 빼고
    assert u["terms"][3] == ["2027-1", "2027-2"] and u["terms"][4] == []  # 계절학기를 안 쓰면 정규 학기만
    assert u["targets"] == ["2032-2", "2033-2", "2031-2", "2032-2", 0, "2034-2"]  # 학사 8년, 복수전공이나 연합전공은 9년, 넣은 학년으로 셈, 이미 지났으면 []
    assert u["dflt"] == ["2027-2", "2027-1", "2028-2"]  # 처음 목표 4학년 2학기도 넣은 학년으로(지났으면 첫 학기)
    assert u["names"] == ["3학년 1학기", "3학년 여름학기", "3학년 겨울학기", "3학년 1학기", "2027년 1학기", "2027년 1학기"]
    assert u["offer"][0]["S"] == [2023, 2024, 2025, 2026] and u["offer"][1]["open"] and not u["offer"][2]["open"]
    assert u["offer"][3] == [] and not u["offer"][4]["open"]  # 계절학기 칸이 없는 과목은 계절학기에 안 열린다
    assert u["gradeAt"][0][0] == ["2027-1", 3, 5] and u["gradeAt"][1][0] == ["2027-1", 8]  # 2020학번이라도 2026년에 2학년이면 2027-1 은 3학년


def test_u175_seasonal_overflow_and_verdict(out):
    """계절학기는 정규 학기에 못 넣는 과목과 자리만(학기당 9학점), 목표까지 다 넣었나(ok, short), 가장 이른 목표"""
    on, off, roomy = out["u175"]["season"]
    by = {c: t[0] for t in on["terms"] for c in t[4]}
    assert by["SO"] == "2027-S" and by["Q5"] == "2027-S" and by["Q6"] == "2027-W"  # 여름에만 열리는 과목, 넘친 과목, 여름 편람에서 SO 와 겹친 과목은 겨울로
    assert [t[0] for t in on["terms"] if not t[2]] == ["2027-1", "2027-2"] and all(t[3] <= 9 for t in on["terms"] if t[2])
    assert ["2027-W", "W", True, 3, ["Q6"], ["Q6"]] in on["terms"]  # 겨울 편람이 없으면 시간 미정
    assert on["ok"] and on["short"] == {"courses": 0, "credits": 0}
    assert not off["ok"] and off["short"] == {"courses": 3, "credits": 9} and ["SO", "not_offered"] in off["left"]  # 계절학기를 안 쓰면 못 넣는다
    assert roomy["ok"] and all(not t[2] for t in roomy["terms"])  # 정규 학기로 다 들어가면 계절학기는 없다
    assert out["u175"]["slots"]["ok"] and out["u175"]["slotsTerms"] == [["2027-1", []], ["2027-S", ["free:6x2"]], ["2027-2", []], ["2027-W", ["free:6x2"]]]
    e = out["u175"]["earliest"]
    assert e["six"] == ["2028-1", True, 3] and e["linear"] == "2028-1"  # 둘로 나눠 찾은 것과 하나씩 늦춰 본 것이 같다
    assert e["so"] is None and e["last"] is None  # 목표를 늦춰도 안 되면(열리지 않는 과목), 더 늦출 목표가 없으면 null


def test_u175_real_data_seasonal(out):
    """레포 자료(사례 4): 4학년 2학기까지 정규 학기로는 24학점이 모자라고(update301: 자유 선택 자리를 빈 2학점에도 나눠 넣는다. 전에는 27학점), 계절학기를 켜면 9학점 안에서 넣어 다 들어간다. 목표를 늦추면 계절학기는 안 쓴다"""
    r = out["u175"]["real"]
    assert r["off"] == [False, {"courses": 0, "credits": 24}]
    assert r["on"][0] is True and r["on"][1] == {"courses": 0, "credits": 0} and r["on"][2] and all(c <= 9 for _, c in r["on"][2])
    assert r["regularSame"] and r["late"] == [True, 0]


def test_u175_foreign_taught_courses(out):
    """외국어 진행 강좌(사용자 12/3 '이건 수강하는 과목 중에 외국어 강좌가 있으면 채워지는 건데 왜 확인을 못하냐. 이것도 되게 해줘'): 강의 언어로 넣은 과목의 외국어 분반을 고른다"""
    f = out["u175"]["foreign"]
    assert f["two"]["marked"] == [["2027-1", "A", ["외국어 진행"], ["001"], "required"], ["2027-2", "X1", ["외국어 진행"], ["001"], "elective"]]  # 전공 조건 먼저, 그다음 아무 과목
    assert f["two"]["foreignLeft"] == [] and not f["two"]["noted"] and f["two"]["credits"] == f["base"]  # 다 채우면 따로 확인할 요건에서 빠지고, 학점은 그대로
    assert f["eng"]["marked"] == [["2027-2", "X1", ["영어 진행"], ["001"], "elective"]]  # 영어만 세는 줄: 중국어 분반(A)은 안 세고, 전공 전선 X1 이 전공 조건까지
    assert f["eng"]["slots"] == [["2028-1", "외국어 진행 강좌", "영어", 1, 3]]  # 남은 하나는 일반선택 자리를 그 줄의 자리로
    assert f["free"]["slots"] == [["2028-1", "외국어 진행 강좌", "any", 3, 9]] and f["free"]["foreignLeft"] == []
    assert f["none"]["noted"] and f["none"]["marked"] == [] and f["none"]["slots"] == []  # 강의 언어 자료가 없으면 지금처럼
    mm = f["majorMiss"]  # 전공 과목으로 채울 수 없으면 그 하나는 남겨 두고(ok 아님) 따로 확인할 요건에도
    assert mm["slots"] == [["2028-1", "외국어 진행 강좌", "any", 1, 3]] and mm["noted"]
    assert mm["foreignLeft"] == [{"program": "p", "row": "fl", "name": "외국어 진행 강좌", "left": 1, "unit": "과목", "majorLeft": 1, "majorUnit": "과목"}]
    r = out["u175"]["realForeign"]  # 레포 자료: 25학번 동물생명공학전공(3과목, 전공 1과목)
    assert r["left"] == {"left": 3, "unit": "과목", "majorLeft": 1, "majorUnit": "과목", "lang": "any", "exclude": []}
    assert r["foreignLeft"] == [] and not r["noted"] and r["marked"] == 3 and r["major"]  # 전공 과목 하나는 넣은 전공 과목의 영어 분반으로


def test_u177_new_foreign_courses_and_season_window(out):
    """update177(프론트엔드 12/3): ① 외국어 분반 과목을 새로 넣는 두 길이 멈추지 않는다(전에는 분반을 빠뜨려 'why.find is not a function')
    ② 첫 학기 앞 계절학기는 수강신청이 끝났으면 뺀다(calendar.json registration, 모르는 학기는 그 해 보통 끝나는 날)"""
    u = out["u177"]
    assert u["added"] == [["2027-1", "GB", "choice", ["002"], ["외국어 진행"], ["geopt", "fl"]], ["2027-2", "M9", "elective", ["002"], ["외국어 진행"], ["total", "fl"]]]
    assert u["foreignLeft"] == [] and not u["noted"] and u["ok"] and u["geSlots"] == []  # 교양 자리는 그 목록의 외국어 분반 과목(GB)으로 바뀌었다
    assert u["newMajor"] == {"added": [["2027-2", "M9", ["002"], "외국어 진행 강좌"]], "credits": [9, 6], "free": [3, 3], "ok": True}  # 일반선택 자리 하나를 전공 과목으로
    assert u["season"][0] == ["2027-1", "2027-S"] and u["season"][1] == ["2026-W", "2027-1", "2027-S"]  # 12/3 은 2026-W 수강신청(10/27~11/3)이 끝남, 10/1 은 아직
    assert u["season"][2] == ["2027-2", "2027-W"] and u["season"][3] == ["2027-S", "2027-2", "2027-W"]  # 자료에 없는 2027-S 는 보통 끝나는 날(5/13)까지
    assert u["season"][4] == [True, False, True, False]


# ---------------------------------------------------------------- update178: 학과 안내의 권장 학기와 선이수

def test_prereq_links_and_sources(out):
    """선이수는 고른 과정의 것만, 두 과정에 다 있으면 필수 쪽. 출처 줄은 권장 학기와 선이수가 같은 문서면 하나(라이팅 12/15)"""
    u = out["u178"]
    assert u["links"] == [{"D": ["A recommended"], "F": ["E required 2028-1"]}, {"D": ["A0 required", "C recommended"], "F": ["E required 2028-1"]}, {}, 0]
    both, after = "권장 이수 학기와 선이수: 가학과 홈페이지", "선이수: 나학과 홈페이지"
    assert u["sources"] == [["권장 이수 학기: 책자", both, after], ["권장 이수 학기: 책자", both], [after], []]


def test_prereq_order_in_plan(out):
    u = out["u178"]
    order, one_term, took = u["required"]
    assert order == [[["P2"], ["P1 <P2 선이수 피과목나"]], []]  # 필수는 앞 과목 다음 학기에, 태그도 붙는다
    assert one_term == [[["P2"]], ["P1 prereq"]] and took == [[["P1 <P2"]], []]  # 학기가 하나뿐이면 못 넣고, 앞 과목을 들었으면 바로
    assert u["recommended"] == [[[["P2"], ["P1 <P2"]], []], [[["P1", "P2"]], []]]  # 권장은 되도록 차례로, 자리가 없으면 같은 학기에(화살표는 없다)
    assert u["later"] == [[[["P1", "P2"]], []], [[["P2"]], ["P1 prereq"]]]  # 2028-1 부터 필수: 그 전 학기에는 권장, 그 학기부터는 필수
    missing, hinted, closed = u["outside"]  # 로드맵에 없는 앞 과목: 필수면 같이 넣고(update187), 권장이거나 안 열리는 과목이면 그대로
    assert missing == [[["P2", "P4"], ["P1 <P4 선이수 피과목라"]], []] and hinted == closed == [[["P1"], ["P2"]], []]
    assert u["cycle"] == [[["P1", "P2"]], []]
    assert u["repo"]["arrows"] == [True, True]
    assert all(12 <= n <= 14 for n in u["repo"]["history"]), u["repo"]["history"]  # 한국사학, 동양사학, 서양사학 복수전공의 과목군 줄(update235)


def test_required_prereqs_apart(out):
    """update183(사용자 12/15 '필수 선이수랑 권장 선이수는 꼭!!! 구분해야 함. 필수가 훨씬 중요해'): must 는 after 가운데 필수만이고, 태그 '선이수 OO' 도 필수만"""
    m = out["must"]
    must, soft, must_took, soft_took = m["links"]
    assert must == [["P2"], ["P2"], ["선이수 피과목나"]] and soft == [["P2"], [], []]
    assert must_took == [["P2"], ["P2"], []] and soft_took == [["P2"], [], []]  # 이미 수강한 앞 과목은 태그에 없다
    before, since = m["later"]
    assert before == [["P2"], [], []] and since == [["P2"], ["P2"], ["선이수 피과목나"]]  # 시행 전에 놓이면 권장
    by_number, chart_soft, chart_must = m["numbered"]
    assert by_number == chart_soft == [["S1"], [], []]  # 유기화학 1 → 유기화학 2: 번호 차례로만 이은 것은 권장
    assert chart_must == [["S1"], ["S1"], ["선이수 유기화학 1"]]
    step, took, first = m["english"]
    assert step == [["F21.100"], ["F21.100"], ["선이수 기초영어"]] and took == [["F21.100"], ["F21.100"], []] and first == [[], [], []]  # 영어 단계는 필수
    inside, musts, afters, extra = m["repo"]
    assert inside and 5 < musts < afters and extra == []  # 생명과학부와 화학생물공학부: 안내에 필수로 적힌 것만


def test_choose_rows_general_rows_and_renumbered_courses(out):
    u = out["u178"]
    assert u["choose"] == [["P1", "P2"], ["P1", "P2"], ["P1", "P2", "P3"], ["P2"]]  # 모자란 과목 수와 학점이 다 찰 때까지, closed 는 뒤로
    assert u["general"] == [1, 2]  # 일반선택이 되는 과목은 전공 학점을 채우지 않는다
    assert u["renumbered"] == [[["NOW"], ["NEW"]], ["GONE not_offered"], ["OLD", "NEW"], ["Z"]]
    r = u["repo"]
    assert r["closed"] == [["M1587.001500", 2]]  # 화학생물공학부 2021학번 복수전공: 폐지된 물질 및 에너지 수지(1학기) 대신 화학생물공학의 이해(2학기)
    assert r["inorganic"] == [["458.311A", 2]]
    assert r["phys"] == [["M1419.001300", 1], ["M2173.004300", 1]] and r["physLeft"] == []  # 역학 1, 양자물리 1 은 2024년부터 새 번호


def test_slot_credits_are_whole(out):
    """과목 수와 학점을 같이 적은 교양 줄(6과목 20학점). 전에는 자리가 3.33…학점씩이라 남은 자리가 '21.333…학점'으로 나왔다"""
    six, two, last, narrow = out["u178"]["mixed"]
    assert six == [[[10, 3], [4, 1], [3, 1], [3, 1]], 0, [10, 4, 3, 3]]  # 4, 4, 3, 3, 3, 3 이고 합은 20
    assert two == [[[3, 1], [2, 1]], 0, [3, 2, 0, 0]]
    assert last[0] == [[3, 1]]  # 한 과목만 남았으면 평균을 반올림
    assert narrow[0] == [[3, 1]] * 4 and narrow[1] == 8  # 못 넣은 자리도 정수


def test_ge_slots_add_up(out):
    """교양 자리 학점의 합(update186, QA 12/15 '교양 자리를 요건보다 많이 잡아. 주전공 과정 120개 중 38개'). 전에는 목록에서 고르는 줄이 첫 과목의 학점을 모든 자리에 썼고(과학 16학점이
    24학점), 큰 줄에 든 작은 줄을 또 더했고(첨단융합학부 20학점이 37학점), '자유 선택 N학점' 줄만 있는 과정은 N학점만 교양으로 봤다"""
    u = out["u186"]
    science, writing, part = u["listed"]
    assert science["과학"] == [8, 4] and writing["글쓰기"] == [4, 2] and part["과학"] == [4, 2]
    first, took, turned = u["nested"]  # 20학점 안의 과학 두 분야(6)와 컴퓨팅 1과목(3)은 11학점만 더. 들은 물리 3학점도 두 줄에 같이
    assert {k: first[k] for k in ("합", "과학", "컴퓨팅")} == {"합": [11, 4], "과학": [6, 2], "컴퓨팅": [3, 1]} == {k: turned[k] for k in ("합", "과학", "컴퓨팅")}
    assert took["과학"] == [3, 1] and took["합"] == [11, 4]
    assert list(turned)[0] == "컴퓨팅"  # 자리 차례는 요건 차례
    assert u["split"]["학문의 세계"] == [15, 5] and "배분" not in u["split"]
    free, stated, took, none = u["total"]
    assert free["열쇠"] == [9, 3] and free["자유 선택"] == [27, 9]  # 33 + 3 = 36학점
    assert stated["교양"] == [6, 2] and took["열쇠"] == [6, 2] and took["교양"] == [3, 1] and "교양" not in none  # 판의 교양 학점 15 - 얻은 교양 6 - 열쇠 6 = 3
    # 레포 자료 모두(자연과학대학은 '수학·과학·컴퓨팅 24학점' 안에 수학 줄과 과학 줄이 든다. 번호가 새것과 옛것으로 달라도 같은 과목으로 본다, update236).
    # 건축학과 두 과정은 요건 줄을 다 채우면 교양 40학점을 넘는 것이 맞다: 공학수학 1 을 교양이 아닌 과목으로 대신할 수 있어 '수학 6~9학점'이다(update190)
    off = [x for x in u["ge"]["off"] if not (x[0] in ("건축학전공(5년제)", "건축공학전공") and 0 < x[3] - x[2] <= 3)]
    assert u["ge"]["n"] > 440 and off == [] and len(u["ge"]["off"]) == 6


def test_required_courses_not_offered_yet(out):
    """편람에 한 번도 없는 필수 과목(update186, QA 12/15: 디지털헬스케어전공과 융합데이터과학전공은 '졸업 목표를 늦춰도 졸업 요건을 다 채우지 못해요'가 늘 떴다)"""
    u = out["u186"]
    f = u["fresh"]
    assert f["plain"] == [[["NEW1", "2030-1", ["시간 미정"]]], ["H not_offered"], False]  # 권장 칸을 모르면 4학년부터. 2022 뒤로 안 열린 H 는 그대로
    assert f["track"][0] == [["NEW1", "2029-2", ["시간 미정"]]] and f["six"][0] == [["NEW1", "2032-1", ["시간 미정"]]]
    assert f["early"][1] == ["H not_offered", "NEW1 no_term"]  # 목표가 그 앞이면 못 넣고, 목표를 늦추면 된다
    assert f["old"][1] == ["OLD1 not_offered"] and f["gone"][1] == ["H not_offered", "NEW1 not_offered"]  # 옛 판에만 있는 번호, 없어진 과정
    assert f["actual"][0] == [["NEW1", "2030-2", ["시간 미정"]]]  # 그 학기 편람이 나왔는데 없으면 다음 학기로
    health, data, pharm, arch = u["newMajors"]
    assert health[:2] == [[], ["디지털헬스케어 설계 및 실습 4-2 시간 미정"]] and data[:2] == [[], ["캡스톤 프로젝트 4-2 시간 미정,확인 필요"]]
    assert pharm[0] == [] and len(pharm[1]) == 4 and all(" 6-" in x for x in pharm[1]) and arch[:2] == [[], []]
    assert u["opens"] == ["F"]  # 몇 중 몇 줄은 요즘 열리는 과목부터


def test_target_is_last_year_of_program(out):
    """처음 졸업 목표는 과정의 마지막 학년 2학기(update186, QA 12/15: 건축학전공과 약학과도 4학년 2학기라 처음부터 '다 채우지 못해요'가 떴다)"""
    y = out["u186"]["years"]
    assert y["target"] == ["2029-2", "2030-2", "2031-2", "2027-2", "2028-2", "2030-2"]  # 4, 5, 6, 2, 3년. 끝은 2026년에 2학년인 6년제
    assert y["of"] == [{"years": 4, "max": 8}, {"years": 6, "max": 8}, {"years": 2, "max": 4}, {"years": 4, "max": 8}]
    y["data"].pop("의학과(6년제)", None)  # 2027학번부터 있는 과정이라 2027-1 편람이 열린 뒤에만 나온다(next_entry.ADDED)
    assert y["data"] == {"건축학전공(5년제)": [5, None], "약학과(6년제)": [6, None], "제약학과(6년제)": [6, None], "의예과(예과 2년)": [2, 4], "수의예과(예과 2년)": [2, 4],
                         "치의학과 학사과정(통합과정 3년)": [3, None]}


def test_read_department_tables(tmp_path):
    """자료 조사의 학기표와 선이수 표 읽기: 빼는 칸(번호 모름, 변경 예고, 무순서, 그림이 틀린 칸, 같은 학기 칸, 개편안)과 시행 학기"""
    import roadmap_tracks as rt

    f = tmp_path / "학기표.csv"
    head = "과정 id,과목 번호,학년,학기,배치 유형\n"
    f.write_text(head + "p,M3639.001500,1,2,과목\np,M3639.001700,2,1~2,과목\np,M3639.001800,무순서,무순서,과목\np,모름,2,1,과목\np,M3639.001900,3,1,변경 예고\n"
                 "chem-bio-eng,458.311A,3,1,과목\nchem-bio-eng,458.306,3,2,과목\nchem-bio-eng,458.306,4,1,과목\n", encoding="utf-8-sig")
    assert rt.read_csv(f) == {"chem-bio-eng": {"458.306": ["3-2", "4-1"]}, "p": {"M3639.001500": ["1-2"], "M3639.001700": ["2-1", "2-2"]}}
    assert [rt.since(x) for x in ("2027-1부터", "2028학년도부터", "2027-2부터 필수", "", None)] == ["2027-1", "2028-1", "2027-2", None, None]
    g = tmp_path / "선이수.csv"
    g.write_text("과정 id,앞 과목 번호,뒤 과목 번호,필수인지 권장인지,시행 시점,비고\n"
                 "p,M3639.001500,M3639.001700,필수,2028학년도부터,\np,M3639.001700,M3639.001500,권장,,\np,M3639.001500,M3639.001700,권장,,\n"
                 "p,모름,M3639.001700,필수,,\np,M3639.002000,M3639.001900,권장,,2027학년도 개편안\np,M3639.002200,M3639.002300,권장,,\n"
                 "q,M3639.001500,M3639.001700,권장,,\n", encoding="utf-8-sig")
    cells = {"p": {"M3639.002200": ["2-1"], "M3639.002300": ["2-1"]}}
    got, cut = rt.read_prereqs(g, cells, ["p"])
    assert got == {"p": {"M3639.001500": [{"code": "M3639.001700", "kind": "recommended"}],
                         "M3639.001700": [{"code": "M3639.001500", "kind": "required", "from": "2028-1"}]}}
    assert cut == {"번호 모름": 1, "개편안": 1, "같은 학기 칸": 1}
    data = rt.with_more({"programs": {}, "prereqs": [{"source": "옛", "programs": {"p": {}}}, {"source": "남", "programs": {"q": {}}}]}, {"source": "새", "programs": {"p": {}}}, "prereqs")
    assert [x["source"] for x in data["prereqs"]] == ["남", "새"]  # 같은 과정의 옛 안내만 바뀐다
    # 뒤에 붙이는 안내(beside, update254): 앞 안내에만 있는 과목이 남는다. 같은 출처를 다시 읽으면 제 것만 바뀐다
    more = {"more": [{"source": "이수체계도", "programs": {"p": {"A": ["1-1"]}}}, {"id": "손으로", "source": "규칙", "programs": {"p": {}}}]}
    for cells in ({"A": ["1-2"]}, {"A": ["2-1"]}):
        more = rt.with_more(more, {"source": "교과과정", "programs": {"p": cells}}, beside=True)
        assert [(x["source"], x["programs"]["p"]) for x in more["more"]] == [("이수체계도", {"A": ["1-1"]}), ("규칙", {}), ("교과과정", cells)]


def test_booklet_numbers_and_misprints():
    """2024 책자의 번호 꼴과 오타(2026-12-15): 앞뒤가 잘린 번호('5878.0014', 'L0440.000')가 들어가지 않는다"""
    import roadmap_tracks as rt

    read = lambda text: [m.group(1) for m in rt.CODE.finditer(rt.TYPO.sub(lambda m: rt.TYPOS[m.group(0)], text))]
    assert read("M15878.001400 반도체 소재 및 공정\nM1587.000300 물질") == ["M1587.001400", "M1587.000300"]
    assert read("538.301* 환경경영학\n38.301* 환경경영학") == ["538.301", "538.301"]
    assert read("500.E304* 농업교육학개론 500.E305 교육봉사활동 L0440.000600 T2183.000100 F34.104L 5252.202A") == [
        "500.E304", "500.E303", "L0440.000600", "T2183.000100", "F34.104L", "5252.202A"]


def test_tracks_file_links():
    """tracks.json 의 선이수: 번호와 종류가 바르고, 과정 안에서 돌고 돌지 않는다. 화학생물공학부는 2026학년도 이수체계도가 책자를 덮는다"""
    import roadmap_tracks as rt

    t = json.loads((ROOT / "data" / "requirements" / "tracks.json").read_text(encoding="utf-8"))
    ids = {f.stem for f in (ROOT / "data" / "requirements" / "programs").glob("*.json")}
    assert all(rt.CODE.fullmatch(c) for c in {c for x in [t, *t["more"]] for v in x["programs"].values() for c in v})
    assert "5878.0014" not in t["programs"]["chem-bio-eng"]
    def no_cycle(links, where):
        left = {b: {p["code"] for p in ps} for b, ps in links.items()}  # 앞 과목이 다 빠진 것부터 지워 나가서 남는 것이 없으면 도는 곳이 없다
        while left:
            free = [b for b, ps in left.items() if not ps & set(left)]
            assert free, (where, left)
            for b in free:
                del left[b]

    seen = set()
    for x in t["prereqs"]:
        rules = x.get("id") == "rules"  # 과목에 걸린 조건(update187): links 는 어느 과정에나, programs 는 그 과정에만. 나머지는 학과의 선이수 그림
        assert x["source"].startswith("서울대학교 ") and "누리집" not in x["source"] and x["checked_on"] and (rules or "links" not in x)
        kinds, keys = ({"required", "recommended", "order"}, {"code", "kind", "any", "with", "from", "entry_min", "entry_max"}) if rules else ({"required", "recommended"}, {"code", "kind", "from"})
        for pid, links in [("links", x.get("links") or {}), *x["programs"].items()]:
            if pid != "links":
                assert pid in ids and (rules or pid not in seen)  # 한 과정은 한 그림에만
            if not rules:
                seen.add(pid)
            for b, ps in links.items():
                for p in ps:
                    assert rt.CODE.fullmatch(b) and rt.CODE.fullmatch(p["code"]) and p["kind"] in kinds and set(p) <= keys
                    assert "from" not in p or re.fullmatch(r"20\d\d-[12]", p["from"])
                    assert all(2019 <= p.get(k, 2020) <= 2026 for k in ("entry_min", "entry_max"))
            no_cycle(links, pid)
    assert {"animal-biotech", "chem-bio-eng", "life-sciences", "p-76b45405"} <= seen
    cells = rt.cells_of(t)["chem-bio-eng"]
    assert cells["458.311A"] == ["3-2"] and cells["458.402"] == ["3-2"] and cells["400.313"] == ["4-2"] and cells["M1587.001400"] == ["4-1"]
    life = next(x["programs"]["life-sciences"] for x in t["prereqs"] if "life-sciences" in x["programs"] and "id" not in x)
    assert {"code": "F35.104L", "kind": "required"} in life["M1410.000100"] and "300.313" not in {p["code"] for p in life.get("300.319", [])}


def test_course_rules_in_tracks_file():
    """과목에 걸린 선이수(자료 조사 12/15, update187): 학부대학 편람의 짝이 모든 과정에 걸리고, 요건 줄 글에 적힌 필수 선이수를 옮긴 것(ROW_LINKS)은 그 줄의 글과 맞는다"""
    import roadmap_tracks as rt

    t = json.loads((ROOT / "data" / "requirements" / "tracks.json").read_text(encoding="utf-8"))
    rules = {x["source"]: x for x in t["prereqs"] if x.get("id") == "rules"}
    book = rules[rt.GE_BOOK]
    assert {"code": "F11.101", "kind": "required"} in book["links"]["F11.203"]  # 대학 글쓰기 1 → 2
    assert book["apart"] == rt.APART and any(p["kind"] == "order" for ps in book["links"].values() for p in ps)
    ece = next(x for s, x in rules.items() if "전기·정보공학부" in s)
    assert ece["links"] and len(rules) == len([x for x in t["prereqs"] if x.get("id") == "rules"])  # 출처가 같은 것은 하나로
    for pid, (row, source, links) in rt.ROW_LINKS.items():
        prog = json.loads((ROOT / "data" / "requirements" / "programs" / f"{pid}.json").read_text(encoding="utf-8"))
        assert any(r["id"] == row for v in prog["versions"] for r in v["requirements"]), (pid, row)  # 그 줄이 없어지면 이 표도 본다
        have = rules[source]["programs"][pid]
        for before, afters, cond in links:
            for b in afters:
                assert {p["code"] for p in have[b]} >= set(before) and all(p["kind"] == "required" for p in have[b] if p["code"] in before)
    for pid, (row, source, pairs) in rt.ROW_ORDERS.items():  # 거꾸로 금지는 과목에 걸려 모든 과정에 쓴다(update254)
        prog = json.loads((ROOT / "data" / "requirements" / "programs" / f"{pid}.json").read_text(encoding="utf-8"))
        texts = [r["text"] for v in prog["versions"] for r in v["requirements"] if r["id"] == row]
        assert texts and all("수강한 뒤에는" in x and "같은 학기에 함께 수강할 수도 없음" in x for x in texts), (pid, row)
        assert rules[source]["links"] == {b: [{"code": a, "kind": "order"}] for a, b in pairs} and rules[source]["programs"] == {}


def test_read_course_rules(tmp_path):
    """선이수 표 셋(선이수, 선이수_전공, 역수강_금지) → 안내: 필수, 여럿 중 하나, 학번, 그 학부 강좌에만 걸린 조건, 거꾸로만 안 되는 짝. 번호로만 이은 권장과 정도를 모르는 줄은 뺀다"""
    import roadmap_tracks as rt

    head = "과정 id,앞 과목 번호,뒤 과목 번호,필수인지 권장인지,적용 학번,앞 과목명,뒤 과목명,연결 유형,문서 제목,비고,적힌 정도\n"
    book, ece = "학부대학 2026학년도 2학기 기초교양 수강편람", "전기·정보공학부 공지: 2026학년도 1학기 선이수 지정 교과목 수강 신청 안내"
    (tmp_path / "선이수.csv").write_text(head + f"모든 과정,F11.101,F11.201,필수,모든 학번,대학 글쓰기 1,대학 글쓰기 2,두 과목,{book},,\n"
                                         f"모든 과정,F31.104,F31.105,권장,모든 학번,수학 1,수학 2,두 과목,{book},,\n"  # 번호로만 이은 권장
                                         f"모든 과정,F22.101,F22.201,권장,모든 학번,초급중국어 1,중급중국어 1,두 과목,{book},,\n"  # 거꾸로 금지 표에 있는 짝
                                         f"모든 과정,F31.101,F31.201,권장,모든 학번,수학의 기초,공학수학 1,두 과목,{book},,조건이 안 적힘\n", encoding="utf-8-sig")
    (tmp_path / "선이수_전공.csv").write_text(head + f"p-121aa7bb,F33.107,430.201A,필수,모든 학번,물리학 2,기초전자기학,여럿 중 하나,{ece},,\n"
                                          f"p-121aa7bb,F33.109,430.201A,필수,모든 학번,고급물리학 2,기초전자기학,여럿 중 하나,{ece},,\n"
                                          f"p-121aa7bb,F37.202,430.211,필수,2021학번부터,컴퓨터의 개념 및 실습,프로그래밍방법론,두 과목,{ece},다른 학부 강좌에는 없는 조건,\n"
                                          f"p-121aa7bb,F31.201,430.202B,권장,모든 학번,공학수학 1,기초회로이론,두 과목,{ece},,\n", encoding="utf-8-sig")
    (tmp_path / "역수강_금지.csv").write_text("먼저 들을 과목 번호,나중에 들을 과목 번호\nF22.101,F22.201\nF11.101,F11.201\n", encoding="utf-8-sig")
    got = {x["source"]: x for x in rt.read_rules(tmp_path, "2026-12-15")}
    ge, dept = got[rt.GE_BOOK], got[rt.RULE_SOURCES[ece]]
    assert ge["links"] == {"F11.201": [{"code": "F11.101", "kind": "required"}], "F22.201": [{"code": "F22.101", "kind": "order"}]}  # 필수인 짝은 order 로 또 적지 않는다
    assert dept["links"] == {"430.201A": [{"code": "F33.107", "kind": "required", "any": 1}, {"code": "F33.109", "kind": "required", "any": 1}]}
    assert dept["programs"] == {"p-121aa7bb": {"430.202B": [{"code": "F31.201", "kind": "recommended"}], "430.211": [{"code": "F37.202", "kind": "required", "entry_min": 2021}]}}
    assert all(x["id"] == "rules" and x["checked_on"] == "2026-12-15" for x in got.values()) and set(rt.ROW_LINKS) <= {p for x in got.values() for p in x["programs"]}
    (tmp_path / "선이수_전공.csv").write_text(head + f"p,모름,430.201A,필수,모든 학번,물리학 2,기초전자기학,두 과목,{ece},,\n", encoding="utf-8-sig")
    with pytest.raises(SystemExit, match="읽지 못한 줄"):
        rt.read_rules(tmp_path, "2026-12-15")


def test_prereq_kinds_in_plan(out):
    """선이수의 종류(update187): 필수는 앞 학기에(뒤 과목이 제 권장 학기에 들어가게 당겨서), with 는 같은 학기도, order 는 거꾸로만 안 되고 필수라고 하지 않는다. 학번이 안 맞으면 없는 것"""
    must, along, order, hint, later_entry, old_entry = out["u187"]["kinds"]
    assert must == old_entry == [{"A": "1-2", "X": "2-1"}, [["A"], ["A"], ["선이수 에이"], "전공필수"]]
    assert along[0] == {"A": "2-1", "X": "2-1"} and order == [{"A": "1-2", "X": "2-1"}, [[], ["A"], [], "전공필수"]]
    assert hint == [{"A": "2-1", "X": "2-2"}, [[], ["A"], [], "전공필수"]] and later_entry == [{"A": "2-1", "X": "2-1"}, [[], [], [], "전공필수"]]
    assert out["u187"]["barred"] == [{"M0": "1-1"}, {"M2": "3-1"}]  # 중급을 들었으면 초급은 고르지 않는다(들으면 F)


def test_missing_required_prereqs_are_added(out):
    """필수 선이수가 로드맵에 없으면 같이 넣는다(update187: 전기·정보공학부 계획에 물리학 2 가 없는데 기초회로이론 및 실험이 들어갔다)"""
    u = out["u187"]
    one, either, has, took, loose, hint, chain = u["added"]
    assert one == either == [{"A": "1-2", "X": "2-1"}, True] and has == [{"B": "1-2", "X": "2-1"}, True]  # 여럿 중 하나면 앞의 것 하나, 로드맵에 있으면 그것
    assert took == loose == hint == [{"X": "2-1"}, True]  # 들었거나, '이에 준하는 과목'도 되거나, 권장이면 넣지 않는다
    assert chain == [{"B": "1-1", "A": "1-2", "X": "2-1"}, True]  # 넣은 과목의 선이수도
    assert u["addedLabel"] == [[], [], [], "필수 선이수로 넣은 과목", None]
    listed, path, plain = u["inRow"]  # 남은 교양 줄에 드는 과목이면 그 줄을 채우고 자리는 그만큼 준다
    assert listed == [{"G2": "1-2", "G2L": "1-2", "X": "2-1"}, ["1-1 4x2"], ["과학"]]
    assert path == [{"G1": "1-1", "G1L": "1-1", "G2": "1-2", "G2L": "1-2", "X": "2-1"}, [], ["과학"]]  # 갈래로 고르는 줄이면 그 갈래를 다
    assert plain == [{"X": "2-1"}, ["1-1 4x2", "1-2 4x2"], []]  # 갈래의 자리: 이론과 실험은 한 학기에 두 과목, 1 과 2 는 다른 학기



def test_a_lecture_slot_goes_with_its_lab(out):
    """이론은 고르는 자리, 실험은 과목으로 넣는 줄(update301): 실험 1학점이 1학기에 들어가도 이론 3학점이 안 들어가면 둘 다 2학기다. 4학점이 들어갈 학기가 없으면 떼어서라도 다 넣는다.
    1학기에 이론만 들어갈 3학점이 남아도 실험이 있는 2학기에 둔다. 실험까지 고르는 자리는 실험도 열리는 학기에 둔다"""
    assert out["u187"]["labSeat"] == [["2-2", ["2-2 3x1"], True], ["2-1", ["2-2 3x1"], True], ["2-2", ["2-2 3x1"], True]]
    assert out["u187"]["lateLab"] == ["2-2 4x2"]


def test_a_slot_comes_before_the_course_that_needs_it(out):
    """넣은 과목의 앞 과목(권장 선이수, 이름의 앞 번호, 그 앞의 것까지)을 고를 자리는 그 과목보다 앞 학기에 둔다(update302). 전에는 자리를 맨 나중에 두어서 같은 학기나 뒤에 놓였다.
    건너뛰어도 되는 짝은 보지 않고 목록의 첫 과목(2학기에만 열린다)을 대어 본다. 그 과목이 첫 학기에만 열려서 앞에 둘 수 없으면 한 학기에 둔다: 권장 학기에 있는 과목은 앞 과목의 자리와 한 학기여도 된다(update303)"""
    hint, number, chain, skip, late = out["u187"]["seatFirst"]
    assert hint == number == ["2-2", ["2-1 3x1"], True] and chain == ["3-1", ["2-1 3x1", "2-2 3x1"], True]
    assert skip == ["2-1", ["2-2 3x1"], True] and late == ["2-1", ["2-1 3x1"], True]
    # 자리 둘을 먼저 놓아도 첫 학기에 자리가 남은 엑스는 권장 학기에 그대로다
    assert out["u187"]["besideSeat"] == [{"X": "2-1", "Y": "2-2", "Q": "2-2", "R": "2-2"}, ["2-1 3x1"], ["2-1 3x1"], True]


def test_slots_go_to_seasonal_terms_only_with_a_course_there(out):
    """교양 자리는 고를 과목이 하나도 안 열리는 계절학기에 두지 않는다(update303, 디자인 1/2). 거기서 열리는 다른 자리와 맞바꾸고, 바꿀 자리가 없으면 계절학기에도 열리는 과목이 비켜 준다.
    그것도 없으면 못 둔 자리로 계산하고, 비운 계절학기는 일반선택이 쓴다"""
    trade, move, none, free = out["u187"]["season"]
    done, full = {"ge": 0, "major": 0, "free": 0}, {"A": "2-1", "B": "2-1", "C": "2-2", "D": "2-2"}
    assert trade == [{"A": "2-1", "C": "2-2"}, ["2-1 3x1", "2-2 3x1"], ["2-S 3x1"], [], done, True]
    assert move == [{**full, "A": "2-S"}, ["2-1 3x1"], [], [], done, True]
    assert none == [full, [], [], [], {**done, "ge": 3}, False] and free == [full, [], [], ["2-S 3", "2-W 3"], {**done, "ge": 3}, False]
    # 지성 자리를 겨울로 보내면 2학기에 있는 C 의 권장 선이수가 뒤에 오니, 공감 자리와 바꾼다
    assert out["u187"]["seasonOrder"] == [{"A": "2-1", "H": "2-S", "C": "2-2"}, ["2-2 3x1"], ["2-1 3x1"], ["2-W 3x1"], done, True]


def test_tags_tell_the_seasonal_terms_too(out):
    """최근 세 해에 계절학기에도 열린 과목의 태그에는 그 계절학기까지 적는다(update303, 디자인 299판): 생물학 1 은 `1학기만`인데 옮길 수 있는 학기에는 여름학기가 셋 있었다.
    네 해 전에 열린 것은 적지 않고, 두 학기 다 열리는 과목과 격년 과목은 그대로다"""
    assert out["u187"]["also"] == {"가": ["1학기와 여름학기만"], "나": ["2학기와 겨울학기만"], "다": ["1학기와 계절학기만"], "라": ["1학기만"], "마": [], "바": ["격년 1학기"]}


def test_big_slots_go_first_when_one_is_left(out):
    """못 둔 자리가 있는데 학점은 남았으면 큰 자리부터 다시 둔다(update301)"""
    assert out["u187"]["bigFirst"] == [[["하나 3x1", "과학 4x2"], ["둘 3x1", "과학 4x2"]], 0, True]


def test_free_slots_are_split_over_what_is_left(out):
    """3학점이 통째로 들어갈 학기가 없어도 2학점과 1학점은 들을 수 있다(update301. 전에는 과목을 바꾸거나 옮긴 뒤에만 나눴다)"""
    assert out["u187"]["gaps"] == [[["free 2x1"], ["free 1x1"]], True]


def test_ge_slots_keep_course_order(out):
    """교양 자리도 선이수와 열리는 학기를 지킨다(update187: 대학 글쓰기 1, 2 자리가 거의 모든 계획에서 1학년 1학기에 같이 있었다)"""
    u = out["u187"]
    writing, math, later, options = u["slots"]
    assert writing == ["1-1 2x1", "1-2 2x1"] and math == ["1-2 3x1"] and later == ["2-1 3x1"]  # 2학기에만 열리는 과목, 2학년 과목의 자리
    assert options == ["W1", "W2", "W3"]  # 고를 목록은 줄의 것 그대로
    assert u["renumbered"] == [{"NEW": "1-1"}, []]  # 옛 번호와 새 번호를 같이 적은 줄은 과목 하나


def test_area_slots_with_a_condition_left(out):
    """권장과목이 남은 영역 자리(update281): 한 자리면 그 과목만 고르고, 1학점짜리라 한 과목으로 안 되면 두 자리, 이제 열리지 않으면 조건은 두고 자리는 그대로"""
    one, small, gone = out["u187"]["asked"]
    assert one == [["1-1 3x1"], ["나"]]
    assert small == [["1-1 3x2"], ["가", "나", "다", "라"]]
    assert gone == [["1-1 3x1"], ["가", "나", "다", "라"]]


def test_number_series_is_only_a_hint(out):
    both, by_grade, apart_term, unordered = out["u187"]["series"]
    assert both == {"L1": "3-1", "L2": "3-1"} and unordered == both  # 학년도 열리는 학기도 같은 실습 1, 2 와 차례가 없다고 적힌 과목은 한 학기에
    assert by_grade == {"L1": "3-1", "L2": "4-1"} and apart_term == {"L1": "3-1", "L2": "3-2"}
    later, hinted, lab, earlier, with_lab = out["u187"]["numbers"]  # 자리가 없어 차례가 뒤집힌 짝을 바로잡는다(update279)
    assert later == {"A1": "2-2", "M": "2-2", "A2": "3-1"} and earlier == {"B1": "2-1", "B2": "2-2", "M": "3-1"} and with_lab == {**earlier, "B2L": "2-2"}
    stay = {"A1": "2-2", "A2": "2-2", "M": "3-1"}
    assert hinted == {**stay, "S": "2-2"} and lab == {**stay, "A2L": "2-2"}
    soft, must, third, tight, broken, front = out["u187"]["numbersKeep"]  # 지키던 차례는 어기지 않는다
    assert soft == {**stay, "T": "3-1"} and must == {**stay, "T": "3-1", "Z": "3-2"} and third == {**stay, "A3": "3-1"}
    assert tight == {"K": "2-1", "D1": "2-1", "D2": "2-2", "D3": "2-2"} and broken == {**later, "T": "2-2"}
    assert front == {"M": "2-1", "B1": "2-2", "B1L": "2-2", "B2": "2-2"} and out["u187"]["numbersStay"] == {"A1": "2-2", "A2": "2-2", "H1": "2-1", "U": "3-1"}
    assert out["u187"]["numbersFree"] == [{"X": "1-1", "F1": "2-1", "N": "2-2", "F2": "2-2"}, earlier]
    kept = {"G1": "4-1", "G3": "4-1", "K": "4-2", "L": "5-1", "G2": "5-2"}  # 둘을 같이 옮기거나, 못 옮기면 과목도 학점도 도로 제자리
    assert out["u187"]["numbersBoth"] == [[{"G1": "4-1", "L": "4-1", "G2": "4-2", "G3": "5-1", "K": "5-2"}, "2028-2", [9, 7, 6, 8]],
                                          [{**kept, "S": "4-2"}, "2029-2", [9, 8, 7, 6]], [{**kept, "G3L": "4-1"}, "2029-2", [7, 8, 9, 6]]]
    assert out["u187"]["numbersSwap"] == [{"A0": "2-1", "A1": "2-2", "M": "3-1"}, {"A2": "2-1", "A1": "2-2", "M": "3-1"}]
    pair, numbered, strangers = out["u187"]["deeper"]
    assert pair == numbered == {"L1": "3-2", "L2": "3-1"} and strangers == {"L1": "3-1", "L2": "3-1"}  # 약학대학의 (핵심) 다음에 (심화)


def test_plan_tries_again_for_left_courses(out):
    """못 넣은 과목 다시(update187): 막은 과목을 다른 학기로 옮기고, 안 되면 고른 과목을 바꾼다. 고를 때는 남은 학기에 열리는 과목부터"""
    u = out["u187"]
    assert u["again"] == [[{"N": "2-1", "M": "2-2"}, [], True], [{"R": "2-1", "O": "2-2"}, [], True], [{"Q": "2-1"}, [], True]]
    chain, needed, ahead, seated, beside = u["chain"]
    assert chain == [{"N": "2-1", "M": "2-2", "K": "3-1"}, [], True]  # 막은 과목이 갈 자리도 막혀 있으면 그 과목까지(update271)
    assert needed == [{"M": "2-1", "K": "2-2", "L": "3-1"}, ["N clash"], False] and ahead == [{"M": "2-1", "K": "2-2", "D": "2-2"}, ["N clash"], False]  # 필수 선이수의 차례를 지키고, 안 되면 모두 제자리
    assert seated == [{"M": "2-1", "K": "2-2", "E": "2-2"}, ["N clash"], False]  # 더 뒤로 갈 수 있는 과목이어도 지금 놓인 자리보다 앞에
    assert beside == [{"M": "2-1", "D": "2-2", "P": "3-1"}, ["N clash"], False]  # 같은 학기에 들어도 되는 필수 선이수도 새로 놓은 과목보다 뒤로 가지 않는다
    assert u["chainMoved"] == [{"N": "2-1", "M": "2-2", "K": "2-2"}, [["K", "2027-1", "2026-2", "clash", "엠"]]]  # 과목을 옮길 때도 같은 로드맵에서
    assert u["chainWorse"] == [{"M": "2-1", "K": "2-2", "Q": "2-2", "Y": "3-1"}, ["N clash"]]  # 이어 옮겨서 다른 과목이 빠지면 하지 않는다
    assert u["chainMany"] == [["2-1", 4], [None, 6]]  # 많이 빠진 학생은 남은 학기가 모자란 것이라 해 보지 않는다
    easy, full, took, single = u["electives"]
    assert easy == [["E2"], []] and full == [["E1", "E2", "E3", "Z"], []] and took == [["E1"], []]  # 새로 들을 필수 선이수가 있는 전선은 뒤로, 쓰면 선이수도
    assert single == [["E2", "Z"], ["E1 prereq"]]  # 2학기에만 열리는 E3 은 남은 학기가 1학기뿐이면 맨 뒤
    biennial, pair, general, major = u["near"]
    assert biennial == {"J4": "3-1"}  # 격년이라 4학년에 안 열리면 첫 학기가 아니라 가까운 3학년에
    assert pair == {"T": "3-1", "TL": "3-1", "U": "4-1"}  # 이론과 그 연습은 목표 학점을 넘겨도 한 학기에
    assert general == {"P": "2-1", "PL": "2-1"} and major == {"P": "2-1", "PL": "3-2"}  # 교양은 이론과 실험을 같은 학기에 수강해야 한다


def test_prereq_sources_only_when_used(out):
    every, used, unused, own, plain, hinted = out["u187"]["sources"]
    assert every == ["선이수: 가 편람", "선이수: 나 안내"] == used and unused == ["선이수: 나 안내"] and own == ["선이수: 가 편람"]
    assert plain[0] == "선이수: 가" and len(hinted) == 1  # 로드맵에 그 앞뒤 과목이 다 있을 때만


def test_required_links_hold_for_every_program(out):
    """레포 자료 모두(주전공 과정마다 2022, 2026학번): 넣은 과목의 필수 선이수가 다 앞에 있고, 글쓰기를 고르는 자리는 한 학기에 하나. 이름이나 학점을 모르는 과목을 넣지 않는다"""
    r = out["u187"]["repo"]
    assert r["plans"] > 200 and r["links"] > 100 and r["broken"] == [] and r["writing"] == [] and r["named"] == []


def test_picked_courses_fill_the_row(out):
    """분야나 갈래가 있는 줄과 서로 겹치는 줄(update190): 넣은 과목을 다 들으면 줄이 찬다. 전에는 분야를 보지 않고 앞에서부터 골라 '트랙 하나에서 14학점' 같은 줄이 안 찼다"""
    w = out["u190"]
    # 트랙 하나에서 6학점, 들은 과목이 있는 트랙부터, 분야마다 하나, 꼭 듣는 과목이 낀 목록, 한 분야에서 둘 이상
    assert w["groups"] == ["A1 A2", "B1", "A1 B1", "A1 B3", "A1 A2 B1"]
    # 작은 줄이 큰 줄 안에 들면 세 과목으로 둘을 채우고, 함께 셀 수 없는 두 줄에는 다른 과목을
    assert w["rows"] == ["A1 A2 B1", "A1 B2"]
    assert w["electives"] == 2  # '전공선택 6학점'은 넣은 전필 9학점을 빼지 않는다
    # 교양: 다 들어야 하는 글쓰기 1 은 과목으로 나머지는 자리로, 갈래를 고르면 자리, 갈래가 하나면 과목, 전공필수가 대신 채운 글쓰기 2 는 자리 없음.
    # 대신 들어도 될 뿐인 과목(or_codes, 사범대의 논술 과목)이 전공필수에 있어도 글쓰기 2 자리는 둔다: 교양 학점은 그대로 채워야 한다
    assert w["ge"] == [["W1", [2]], ["", [3]], ["W1 W2", []], ["D1 W1", []], ["D1 W1", [2]]]
    assert w["teaching"] == [[], ["교직"]]


def test_rows_nothing_can_fill_are_told(out):
    """채울 과목이 남지 않은 전공 줄(update288): 뒤 과목을 먼저 들으면 들을 수 없는 과목(경제원론 1 과 미시경제이론) 때문에 넣은 과목을 다 들어도 안 차는 줄은 따로 확인할 요건으로 알린다.
    전에는 다른 분야의 과목으로 수만 채우고 말이 없었고, 다 들어야 하는 줄이면 들을 수 없는 과목을 넣었다"""
    w = out["u190"]
    told = w["told"]
    assert told["each"] == [["A1 A2 B1"], ["A1 A2 B3"], ["A1 A2 A3", "분야"]]  # 분야마다 하나씩 셋: 들을 수 있는 과목이 남았으면 그것으로
    assert told["tracks"] == [["A1 A2"], ["A1 A2", "분야"]]  # 분야 하나면 되는 줄은 다른 분야로 찬다
    assert told["together"] == [["B2 B3"], ["A1", "분야"]]  # 한 분야에서 둘 이상
    assert told["also"] == [["A1 A2 B3"], ["A1 A2", "분야"]]  # 꼭 듣는 과목이 따로 있는 목록
    assert told["list"] == [["A1 B2"], ["A1", "목록"], ["A1", "목록"]]
    assert told["must"] == [["A1 B1"], ["A1", "전공필수"], ["", "전공필수"]]
    assert told["unsure"] == [["A1", "목록"], ["A1", "목록"], ["A1", "목록"]]  # 자료가 부분인 줄도, 이미 알린 줄은 한 번만
    assert w["ppe"] == [False, False, True, False]  # 정치-경제-철학 연계전공의 핵심 교과목


def test_electives_start_with_its_own(out):
    """전공 학점을 채우는 전공선택(update248): 한 학과를 나눠 쓰는 전공은 제 번호의 과목부터, 여러 학기 수강하는 과목은 다음 학기도 고른다. 교육론과 교재연구는 사범대학이 아니면 마지막에"""
    w = out["picks"]
    assert w["own"] == ["S.1", "S.3", "S.R", "S.R.n2", "S.R.n3", "W.1"] and w["teacher"] == ["S.1", "S.2", "S.3", "S.R", "S.R.n2", "S.R.n3"]
    assert w["next"][0] == ["S.1"] and "S.R.n2" in w["next"][1] and not {"S.R", "S.R.n3"} & set(w["next"][1])  # 한 학기를 수강했으면 바꿀 과목에 그다음 학기가 나온다
    # 관현악과 현악전공은 관악전공의 합주와 문헌을 고르지 않는다(QA 12/25)
    assert w["strings"] == [[]] * 6 and w["solo"]


def test_repeated_courses_go_on_every_semester(out):
    """학기마다 이어서 수강하는 과목은 쉬었거나 F 를 받아 권장 학기가 지났으면 같은 반기를 기다리지 않고 다음 학기부터 넣는다(QA 12/25, 피아노과 피아노실기)"""
    after = ["2027-1", "2027-2", "2028-1", "2028-2", "2029-1"]
    assert out["picks"]["piano"] == [after, after, after]


def test_courses_stay_near_their_year(out):
    """레포 자료 모두(2022, 2026학번): 로드맵이 권장 학년보다 두 학년 넘게 이르게 놓는 전공 과목은 아는 것뿐이다. 그렇게 놓을 수밖에 없는 전공선택은 다른 과목으로 다시 고른다"""
    assert set(out["u187"]["repo"]["early"]) <= set()


def test_plan_completes_every_major_row(out):
    """레포 자료 모두(2022, 2026학번): 로드맵대로 다 들은 학생의 전공 쪽 줄에 남은 것이 없다. 앱이 끝까지 못 세는 줄은 '목록을 다 들어도 모자란 조건' 으로만 남는다
    (학과가 인정하는 과목까지 세는 두 줄. 학기마다 다시 듣는 전공실기는 update244 부터 학기마다 센다)"""
    w = out["u190"]
    assert w["still"] == []
    assert {reason for *_, reason in w["asked"]} == {"목록을 다 들어도 모자란 조건"}
    assert {rid for _, _, rid, _ in w["asked"]} == {"edu-his-extra", "sdm-core"}


def test_moving_courses(out):
    """과목 옮기기(update193, 사용자 12/15 '나. 놓게 하고 경고만 보이기'): 옮긴 과목만 그 학기로 가고 나머지는 제자리다. 문제가 있는 학기에도 놓고, 그 까닭을 moved 와 moveTo 로 알려 준다"""
    v = out["moves"]
    base = v["base"]
    assert base["moved"] == [] and v["empty"] == base and v["ghost"] == base  # 모르는 과목, 지난 학기, 목표보다 뒤인 학기, 원래 학기는 옮긴 것이 아니다
    at = lambda p: {c: t[0] for t in p["terms"] for c in t[1]}  # noqa: E731
    bars = lambda p: [(m["code"], m["from"], m["to"], [(r["reason"], r["with"]) for r in m["reasons"]]) for m in p["moved"]]  # noqa: E731
    others = lambda p, *skip: {c: t for c, t in at(p).items() if c not in skip}  # noqa: E731
    closed = v["closed"]  # 1학기에만 열리는 A 를 2학기로. D 는 그 뒤에 있으니 A 에만 까닭이 붙는다
    assert at(closed)["A"] == "2027-2" and others(closed, "A") == others(base, "A") and bars(closed) == [("A", "2027-1", "2027-2", [("not_offered", None)])]
    assert [t[2] for t in closed["terms"]] == [t[2] for t in base["terms"]]  # 최대 학점을 안 넘으면 자리도 그대로
    one, two = v["both"]  # 선이수 A 를 D 뒤로, D 를 앞으로: 까닭은 다 옮긴 모습으로 보고, 옮긴 차례와 상관없다
    assert one == two and bars(one) == [("A", "2027-1", "2028-2", [("not_offered", None), ("next", "라과목")]), ("D", "2028-1", "2027-1", [("prereq", "가과목")])]
    assert (closed["moved"][0]["reason"], one["moved"][1]["reason"], one["moved"][1]["with"]) == ("not_offered", "prereq", "가과목")
    room = v["room"]  # 최대 12학점: 2028-1 에 3학점을 더 담으면 그 학기 일반선택 3학점만 빈 학기로 간다
    assert at(room)["C"] == "2028-1" and room["moved"][0]["reasons"] == [] and others(room, "C") == others(v["small"], "C")
    assert [t[3] for t in room["terms"]] == [12, 12, 12, 9] and [t[2] for t in room["terms"]] == [["ge6", "free3"], [], ["ge6"], ["free3"]]
    assert v["full"]["terms"][1][3] == 15 and bars(v["full"]) == [("X1", "2028-2", "2027-2", [("full", None)])]  # 과목만으로 최대 학점을 넘는다
    assert bars(v["clash"]) == [("K", "2028-1", "2027-1", [("clash", "가과목")])] and at(v["clash"])["A"] == "2027-1"
    assert bars(v["lost"]) == [("H", None, "2027-2", [("not_offered", None)])] and v["lost"]["left"] == [] and v["lost"]["ok"]  # 못 넣던 과목도 옮기면 넣은 것으로 센다
    ways = v["ways"]
    assert ways["H"] is None and ways["ZZZ"] is None  # 로드맵이 넣은 과목만 옮긴다
    assert ways["A"] == [["2027-1", True, True, []], ["2027-2", False, False, [["not_offered", None]]], ["2028-1", False, False, [["next", "라과목"]]],
                         ["2028-2", False, False, [["not_offered", None], ["next", "라과목"]]]]
    assert ways["D"][0] == ["2027-1", False, False, [["prereq", "가과목"]]] and ways["then"][:2] == [["2027-1", False, True, []], ["2027-2", True, False, [["not_offered", None]]]]


def test_moved_courses_keep_their_prerequisites(out):
    """까닭은 걸리는 과목마다 하나씩이고, 옮겨서 앞뒤가 뒤집힌 선이수도 after 와 must 에 남는다(update193, 프론트엔드 12/15: 화면이 그 과목을 짚어 보인다). '선이수 OO' 태그는 앞 학기 것만"""
    base, early, late, soft = out["moves"]["tied"]  # D 의 필수 선이수는 A 와 C, X1 은 필수 A 와 권장 B
    tags = lambda c: [t for t in c[3] if t.startswith("선이수")]  # noqa: E731
    assert base == {"D": ["2028-1", ["A", "C"], ["A", "C"], ["1학기만", "선이수 가과목", "선이수 다과목"]], "X1": ["2028-2", ["A", "B"], ["A"], ["2학기만", "선이수 가과목"]], "reasons": []}
    for got in (early, late, soft):
        assert [got["D"][1:3], got["X1"][1:3]] == [[["A", "C"], ["A", "C"]], [["A", "B"], ["A"]]]
    assert early["D"][0] == "2027-1" and tags(early["D"]) == [] and early["reasons"] == [["D", [["prereq", "가과목"], ["prereq", "다과목"]]]]  # D 를 둘과 같은 학기로
    assert late["reasons"] == [["A", [["not_offered", None], ["next", "라과목"], ["next", "엑스1"]]]]  # A 를 둘보다 뒤로
    assert tags(late["D"]) == ["선이수 다과목"] and tags(late["X1"]) == []
    assert soft["reasons"] == [["B", []]]  # 권장 선이수는 뒤로 가도 까닭이 아니다


def test_moving_foreign_taught_courses(out):
    """외국어 진행 강좌로 세는 과목을 옮겨도 다른 과목으로 바뀌지 않는다(update193, 프론트엔드 12/15). 새 학기에 외국어 분반이 없을 때만 모자란 만큼 새로 채운다"""
    v = out["moves"]["foreign"]
    before, after = v["listed"]  # A 는 1학기에만 열리고 외국어로 진행한다: 2학기로 옮겨도(안 열림) 전처럼 센다
    assert before["at"]["A"] == ["2027-1", True] and after["at"] == {**before["at"], "A": ["2027-2", True]} and after["left"] == 0
    base = v["base"]  # 전공 조건은 C, 나머지 하나는 교양 자리에 넣은 GB
    assert base["at"] == {"C": ["2027-1", True], "GB": ["2027-2", True]} and base["left"] == 0
    assert base["can"] == [["", "", "", ""], ["not_offered", "", "not_offered", ""], None]  # 채우려고 넣은 GB 도 옮길 수 있다
    assert v["open"]["at"] == {**base["at"], "GB": ["2028-2", True]} and v["open"]["moved"] == [["GB", "2027-2", "2028-2", []]]
    assert v["closed"]["at"] == {**base["at"], "GB": ["2027-1", True]} and v["closed"]["moved"] == [["GB", "2027-2", "2027-1", ["not_offered"]]]
    lost = v["lost"]  # C 는 2학기에도 열리지만 외국어 분반이 없다: M9 가 새로 들어오고, 새로 들어온 과목은 옮길 수 없다
    assert lost["at"] == {"C": ["2027-2", False], "GB": ["2027-2", True], "M9": ["2027-2", True]} and lost["left"] == 0 and lost["can"][1:] == [base["can"][1], None]
    both, plain = v["both"], v["plain"]  # GB 는 1학기에도 열리지만 한국어로 진행한다(update298): 까닭 없이 옮기고, 세지 않는 만큼 일반선택 자리에 표시한다
    assert both["at"] == base["at"] and both["can"][1] == ["", "", "", ""] and both["marked"] == []
    assert plain["at"] == {**base["at"], "GB": ["2027-1", False]} and plain["moved"] == [["GB", "2027-2", "2027-1", []]] and plain["left"] == 0 and plain["marked"] == [3]
    assert v["shared"] == [[["fl", 2], ["fl2", 2]]] * 2  # 외국어 진행 강좌 줄이 둘이면 표시한 자리 하나를 둘 다 한 번씩만 센다


def test_moving_courses_on_repo_data(out):
    """레포 자료 네 과정에서 여섯 번씩 이어 옮긴다: 나머지 과목(외국어 진행 강좌를 채우려고 넣은 것도)은 제자리, 자리는 최대 학점 안에서만, 학점 합은 그대로, 미리 알려 준 까닭이 옮긴 뒤와 같다. 한 학기에 있던 이론과 실험, 연습은 같이 옮겨진다(led, update283)"""
    r = out["moves"]["repo"]
    assert r["bad"] == [] and r["moves"] == 24 and r["led"] >= 4 and r["foreign"] >= 1 and r["reasons"].get("not_offered", 0) >= 5
