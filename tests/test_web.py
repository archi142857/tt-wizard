"""웹 자료 내보내기(export_web.py)와 브라우저 엔진(web/js/engine.js)이 파이썬 탐색과 같은 답을 내는지. node 가 없으면 엔진 비교는 건너뛴다."""

import json
import random
import re
import shutil
import subprocess
import sys
import unicodedata
from pathlib import Path

import pytest

from ttwizard.models import Course, Meeting, Section
from ttwizard.search import search
from ttwizard.travel import Building, TravelMatrix

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import export_web as ew  # noqa: E402

SAMPLE = ROOT / "data" / "sample"


def _export(tmp_path):
    out = tmp_path / "web"
    assert ew.main(["--data", str(SAMPLE), "-o", str(out)]) == 0
    return json.loads((out / "courses.json").read_text(encoding="utf-8")), json.loads((out / "campus.json").read_text(encoding="utf-8")), out


def _python_side(courses_json, campus, mode="flat"):
    courses = {}
    for cid, name, _dept, _credit, _cls, _prog, secs in courses_json["courses"]:
        courses[cid] = Course(cid, name, [Section(cid, no, name, tuple(Meeting(*m) for m in ms), instructor=ins)
                                          for no, ins, _st, ms in secs])
    dense = campus[mode] or campus["flat"]
    ids = campus["ids"]
    table = {(a, b): dense[i][j] for i, a in enumerate(ids) for j, b in enumerate(ids)
             if i != j and dense[i][j] is not None}
    buildings = {b: Building(b, v[0], v[1], v[2]) for b, v in campus["buildings"].items()}
    return courses, TravelMatrix(buildings=buildings, table=table)


def test_room_text():
    """화면에서 '61동 ' 뒤에 오는 강의실 글. 한 곳이면 호실만, 여러 곳이면 다 적는다(update237)"""
    assert ew.room_text("38", "38-B105(무선랜제공)") == "B105" and ew.room_text("2", "2-104-1(무선랜제공)") == "104-1"
    assert ew.room_text("220-1", "220-1-201") == "201" and ew.room_text("83", "083-302") == "302" and ew.room_text("", "") == ""
    assert ew.room_text("500", "500-D-101") == "D-101" and ew.room_text("71", "71") == ""
    rooms = "/".join(["61-320(무선랜제공)", *(f"61-{n}" for n in range(102, 108))])
    assert ew.room_text("61", rooms) == "320, 102~107호" and ew.room_text("5", "5-101-1/5-101-2") == "101-1, 101-2호"
    assert ew.room_text("61", "61-320/61-107/61-106/61-105") == "320, 105~107호"  # 처음 적힌 곳 뒤로는 번호 차례
    assert ew.room_text("61", "61-107/61-106/61-105") == "107, 105, 106호" and ew.room_text("3", "3-9/3-104-1/3-104/3-B1") == "9, 104, 104-1, B1호"
    assert ew.room_text("2", "2-104-1(무선랜제공)/3-107") == "104-1호, 3동 107호"
    assert ew.room_text("2", "3-107/2-101/2-102") == "101, 102호, 3동 107호"  # 글이 '2동 ' 뒤에 오므로 그 동이 먼저다
    assert ew.room_text("61", "61-321/61-105(15:30~16:45)/61-106(15:30~16:45)/61-107(15:30~16:45)") == "321호, 105~107호(15:30~16:45)"
    assert ew.room_text("84", "84-301(12:30~14:20)/62(14:00~15:15)") == "301호(12:30~14:20), 62동(14:00~15:15)"


def test_room_number_rule_is_shared():
    """'호'를 붙일 호실 번호의 규칙은 세 곳이 같다: 자료(export_web), 화면과 위젯(timetables.js), 캘린더 파일(ics.js)"""
    rule = ew.ROOM_NO.pattern
    assert f"export const ROOM_NO = /^{rule}$/;" in (ROOT / "web" / "js" / "timetables.js").read_text(encoding="utf-8")
    assert f"/^{rule}$/.test(m.room)" in (ROOT / "web" / "js" / "ics.js").read_text(encoding="utf-8")


def test_no_section_meets_twice_at_once():
    """지금 학기 웹 자료에서 한 분반의 수업끼리 겹치지 않는다: 겹치면 동선이 지각으로 센다(update237)"""
    courses = ew.export_courses(ROOT / "data" / "lectures.json")["courses"]
    for c in courses:
        for no, _, _, ms in c[6]:
            assert not [1 for i, a in enumerate(ms) for b in ms[i + 1:] if a[0] == b[0] and a[1] < b[2] and b[1] < a[2]], (c[0], no)


def test_export_runs_without_pandas():
    """Pages 배포는 pip 설치 없이 이 스크립트를 돌린다: 엑셀을 읽는 pandas 를 끌어오면 배포가 멈춘다"""
    code = "import sys; sys.modules['pandas'] = sys.modules['numpy'] = None; sys.path[:0] = sys.argv[1:]; import export_web; print(export_web.room_text('2', '2-104-1'))"
    res = subprocess.run([sys.executable, "-c", code, str(ROOT), str(ROOT / "scripts")], capture_output=True, text=True, encoding="utf-8", timeout=600)
    assert res.returncode == 0 and res.stdout.strip() == "104-1", res.stderr


def test_building_display_names():
    """화면에 쓰는 건물 이름(update85): 캠퍼스맵의 '관악 223동[우석경제관]' 꼴은 대괄호 안만, 끝의 괄호 덧말은 뺀다. 지도의 건물 이름과
    건물 고르기('223동 우석경제관')가 이 이름을 쓴다. 원본 목록은 그대로 둔다"""
    assert ew.display_name("관악 223동[우석경제관]") == "우석경제관"
    assert ew.display_name("관악 43-2동[데이터사이언스대학원 및 공과대학 강의동 2]") == "데이터사이언스대학원 및 공과대학 강의동 2"
    assert ew.display_name(" 관악 300동[유회진 학술정보관] ") == "유회진 학술정보관"
    assert ew.display_name("예술관(미대)1") == "예술관(미대)1" and ew.display_name("관악사후생관") == "관악사후생관"
    assert ew.display_name("행정관(본부)") == "행정관"
    campus = ew.export_campus(ROOT / "data")
    names = {b: v[0] for b, v in campus["buildings"].items()}
    assert names["223"] == "우석경제관" and names["56-1"] == "김철수물리관"
    assert not [n for n in names.values() if re.match(r"^관악\s*\S+동\s*\[", n or "")]
    raw = (ROOT / "data" / "campus_buildings.csv").read_text(encoding="utf-8-sig")
    assert "관악 223동[우석경제관]" in raw  # 받은 목록은 그대로


def test_building_name_breaks():
    """지도 건물 이름을 두 줄로 나눌 자리(디자인 117판, update88): 띄어쓰기가 없는 긴 이름 다섯 동은 buildings 의 넷째 값에 "\n" 하나로 나눈 이름.
    줄바꿈을 빼면 화면 이름과 같아야 화면(app.js nameLines)이 쓴다. 다른 동은 세 값 그대로(위젯·실험 스크립트는 앞 세 값만 읽는다)"""
    campus = ew.export_campus(ROOT / "data")
    b = campus["buildings"]
    assert set(ew.NAME_BREAKS) == {"83", "84", "105-1", "312", "314"}
    for k, split in ew.NAME_BREAKS.items():
        assert b[k][3] == split and split.count("\n") == 1 and " " not in split, k  # 이름이 바뀌면 여기서 걸린다(나눌 자리를 다시 받는다)
        assert split.replace("\n", "") == b[k][0] and all(split.split("\n")), k
        assert b[k][1] is not None and len(b[k]) == 4, k
    assert all(len(v) == 3 for k, v in b.items() if k not in ew.NAME_BREAKS)
    assert b["84"][3] == "근대법학교육\n100주년기념관"


def test_export_web(tmp_path):
    courses, campus, out = _export(tmp_path)
    assert courses["courses"] and all(len(c) == 7 for c in courses["courses"])
    assert campus["ids"] and len(campus["flat"]) == len(campus["ids"])
    assert all(campus["flat"][i][i] == 0 for i in range(len(campus["ids"])))
    assert (out / "routes.json").exists()


def test_credits(tmp_path, capsys, monkeypatch):
    """베타 테스터 닉네임(update198): 배포 때 GitHub 비밀값에서만 온다. 닉네임으로 보이지 않는 줄은 넣지 않고, 누구나 보는 배포 기록에는
    이름도 넣지 않은 줄의 글도 찍지 않는다(줄 번호만)"""
    raw = ("\ufeff  가나다 라 \r\n\r\nTTW\t1\n가나다 라\nsomeone@example.com\n01012345678\n2025-12345\n"
           "열두 자를 훌쩍 넘는 메모\n\u202e거꾸로\n" + unicodedata.normalize("NFD", "열두글자를꽉채운닉네임임"))
    good = ["가나다 라", "TTW 1", "거꾸로", "열두글자를꽉채운닉네임임"]
    assert ew.credits_from(raw) == (good, [5, 6, 7, 8]) and len(good[-1]) == ew.CREDIT_MAX
    assert ew.credits_from(None) == ew.credits_from(" \n") == ([], [])

    monkeypatch.delenv("TESTER_NICKNAMES", raising=False)
    out = _export(tmp_path)[2] / "credits.json"
    assert out.read_text(encoding="utf-8") == '{"testers":[]}' and "::warning::" not in capsys.readouterr().out
    monkeypatch.setenv("TESTER_NICKNAMES", raw)
    _export(tmp_path)
    log = capsys.readouterr().out
    assert json.loads(out.read_text(encoding="utf-8")) == {"testers": good}
    assert "닉네임 4개" in log and "::warning::TESTER_NICKNAMES 의 5, 6, 7, 8번째 줄" in log
    assert not [w for w in (*good, "example.com", "0101234", "2025-12345", "훌쩍") if w in log]
    # 비밀값은 웹 배포에만 준다(앱 빌드에는 주지 않는다)
    flows = (ROOT / ".github" / "workflows").glob("*.yml")
    assert [f.name for f in flows if "TESTER_NICKNAMES" in f.read_text(encoding="utf-8")] == ["pages.yml"]


def test_map_review(tmp_path):
    """바탕 지도의 간행심사 표시(update199): data/map_review.json 이 있을 때만 campus.json 에 싣고 화면은 그것을 읽는다.
    빠지거나 꼴이 다른 값이 있으면 내보내지 않고 멈춘다"""
    data = tmp_path / "data"
    shutil.copytree(SAMPLE, data)
    path = data / "map_review.json"
    assert not path.exists() and "map_review" not in ew.export_campus(data)
    good = {"year": "2026", "by": "심사기관", "on": "2026년 1월 2일", "no": "2026 심사필(000호)"}
    path.write_text(json.dumps({**good, "memo": "통지서"}, ensure_ascii=False), encoding="utf-8")
    assert ew.export_campus(data)["map_review"] == good
    for bad in ({"by": ""}, {"year": "26"}, {"on": "2026-01-02"}, {"no": "심사필"}, {"no": None}):
        path.write_text(json.dumps({**good, **bad}, ensure_ascii=False), encoding="utf-8")
        with pytest.raises(SystemExit):
            ew.export_campus(data)
    js = (ROOT / "web" / "js" / "app.js").read_text(encoding="utf-8")
    assert js.count("state.campus?.map_review") == 1 and js.count("mapReview()") == 2  # 자료 출처, 크게 보는 지도


@pytest.mark.skipif(shutil.which("node") is None, reason="node 없음")
def test_web_engine_matches_python(tmp_path):
    courses_json, campus, out = _export(tmp_path)
    courses, travel = _python_side(courses_json, campus)
    rng = random.Random(7)
    ids = [c for c in courses if len(courses[c].sections) >= 1]
    cases = [{"ids": rng.sample(ids, min(len(ids), rng.randint(2, 4))), "home": "919", "mode": "flat", "topK": 5}
             for _ in range(12)]
    (tmp_path / "cases.json").write_text(json.dumps(cases), encoding="utf-8")
    run = subprocess.run(["node", str(ROOT / "tests" / "web_runner.mjs"), str(out / "courses.json"),
                          str(out / "campus.json"), str(tmp_path / "cases.json")],
                         capture_output=True, text=True, encoding="utf-8", check=True)
    js = json.loads(run.stdout)
    for case, got in zip(cases, js):
        res = search([courses[i] for i in case["ids"]], travel, case["home"], top_k=5)
        assert got == pytest.approx([e.cost for e in res.ranked], abs=1e-5), case


def test_export_semesters(tmp_path):
    """학기 선택: 지난 학기(data/history/<학기>.json)를 web/data/semesters/ 로, 목록은 최신 학기부터."""
    data = tmp_path / "data"
    shutil.copytree(SAMPLE, data)
    (data / "sync_state.json").write_text(json.dumps({"semester": "2027-1", "lectures_semester": "2026-2", "last_fetch": "2026-08-30T17:40+09:00"}), encoding="utf-8")
    hist = data / "history"
    hist.mkdir()
    for label, at in (("2025-2", "2026-01-05T09:00+09:00"), ("2026-1", "2026-06-20T23:01+09:00")):
        payload = ew.export_courses(SAMPLE / "lectures.json")
        payload["meta"] = {"semester": label, "updated": at}
        (hist / f"{label}.json").write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    (hist / "2026-2.json").write_text("{}", encoding="utf-8")  # 지금 학기는 lectures.json 을 쓴다
    (hist / "notes.json").write_text("{}", encoding="utf-8")  # 학기 이름이 아니면 무시
    out = tmp_path / "web"
    assert ew.main(["--data", str(data), "-o", str(out)]) == 0
    idx = json.loads((out / "semesters.json").read_text(encoding="utf-8"))
    # 새 학기(2027-1)를 감지했어도 아직 받기 전이면 lectures.json 은 2026-2 다
    # updated: 새 학기 둘의 편람을 받은 때만(update204, 관리자 화면의 자료 카드)
    assert idx == {"current": "2026-2", "list": [["2026-2", "courses.json"], ["2026-1", "semesters/2026-1.json"],
                                                  ["2025-2", "semesters/2025-2.json"]],
                   "updated": {"2026-2": "2026-08-30T17:40+09:00", "2026-1": "2026-06-20T23:01+09:00"}}
    assert json.loads((out / "courses.json").read_text(encoding="utf-8"))["meta"]["semester"] == "2026-2"
    assert json.loads((out / "semesters" / "2025-2.json").read_text(encoding="utf-8"))["meta"]["semester"] == "2025-2"
    assert sorted(ew.semester_key(x) for x in ("2026-W", "2026-1", "2026-S", "2026-2")) == [(2026, 0), (2026, 1), (2026, 2), (2026, 3)]
    # 계절학기 편람이 나와도 켤 때 여는 학기(current)는 가장 새 1학기나 2학기다(디자인 253판, update251)
    lists = {t: ew.export_semesters(data, out, t) and json.loads((out / "semesters.json").read_text(encoding="utf-8")) for t in ("2026-W", "2027-1", "2027-S", "")}
    assert {t: x["current"] for t, x in lists.items()} == {"2026-W": "2026-2", "2027-1": "2027-1", "2027-S": "2026-2", "": "2026-2"}
    assert lists["2026-W"]["list"][:2] == [["2026-W", "courses.json"], ["2026-2", "semesters/2026-2.json"]]



def test_store_badges_agree():
    """스토어에 앱 페이지가 열렸는지(data-play, data-appstore)는 앱과 소개 페이지에 따로 적는다. 앱을 내릴 때 한쪽만 고치면 배지가 남는다"""
    apps, intro = [dict(re.findall(r' data-(play|appstore)="(\w*)"', re.search(r"<html[^>]*>", (ROOT / "web" / p).read_text(encoding="utf-8")).group(0)))
                   for p in ("index.html", "intro/index.html")]
    assert apps == intro and set(apps) == {"play", "appstore"}


def test_stamp_assets(tmp_path):
    """배포 때 스크립트·스타일 주소에 판(?v=)을 붙인다: 내용이 바뀌면 판도 바뀌고, 두 번 해도 같다."""
    web = tmp_path / "web"
    for name in ("index.html", "intro/index.html", "style.css", "js/app.js", "js/engine.js", "js/search-worker.js", "js/search.js", "js/timetables.js", "js/roadmap.js"):
        (web / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / "web" / name, web / name)
    v = ew.stamp_assets(web)
    html = (web / "index.html").read_text(encoding="utf-8")
    app = (web / "js" / "app.js").read_text(encoding="utf-8")
    assert f'href="style.css?v={v}"' in html and f'src="js/app.js?v={v}"' in html
    intro = (web / "intro" / "index.html").read_text(encoding="utf-8")  # 소개 페이지가 앱을 미리 받으려면 판까지 같아야 한다
    assert f'href="../style.css?v={v}"' in intro and f'"../js/app.js?v={v}"' in intro
    assert f'from "./engine.js?v={v}"' in app and f'from "./roadmap.js?v={v}"' in app
    assert f'from "./engine.js?v={v}"' in (web / "js" / "search-worker.js").read_text(encoding="utf-8")
    # 화면이 워커·과목 검색을 붙이면 그 주소에도 판이 붙는다(붙이기 전에는 건너뛴다). 아직 안 붙였으면 붙인 셈 치고 본다
    if "./search-worker.js" not in app:
        app += '\nnew Worker(new URL("./search-worker.js", import.meta.url), { type: "module" });\n'
    if "./search.js" not in app:
        app = 'import { searchCourses } from "./search.js";\n' + app
    if "./timetables.js" not in app:
        app = 'import * as timetables from "./timetables.js";\n' + app
    (web / "js" / "app.js").write_text(app, encoding="utf-8")
    v1 = ew.stamp_assets(web)
    app = (web / "js" / "app.js").read_text(encoding="utf-8")
    assert f'new URL("./search-worker.js?v={v1}"' in app and f'from "./search.js?v={v1}"' in app and f'from "./timetables.js?v={v1}"' in app
    v = v1
    html = (web / "index.html").read_text(encoding="utf-8")
    assert ew.stamp_assets(web) == v and (web / "index.html").read_text(encoding="utf-8") == html
    (web / "js" / "engine.js").write_text((web / "js" / "engine.js").read_text(encoding="utf-8") + "\n// 바뀜\n", encoding="utf-8")
    v2 = ew.stamp_assets(web)
    assert v2 != v and f'src="js/app.js?v={v2}"' in (web / "index.html").read_text(encoding="utf-8")
    # 레포의 원본은 판 없이 두고, 배포할 때만 붙인다
    assert "?v=" not in (ROOT / "web" / "index.html").read_text(encoding="utf-8")
    assert "export_web.py --stamp" in (ROOT / ".github" / "workflows" / "pages.yml").read_text(encoding="utf-8")


def test_section_label_in_web():
    """화면의 분반 표기도 061(나민애) 하나다. '061분반' 모양이 다시 생기지 않게."""
    app = (ROOT / "web" / "js" / "app.js").read_text(encoding="utf-8")
    assert "function sectionLabel" in app and '"교수 미정"' in app
    assert not re.search(r"\$\{[^}]*\.no\}분반", app)


def test_search_worker_contract():
    """탐색 워커: 화면이 부를 때 쓰는 주소 모양 하나(배포 판이 붙게), 워커 파일이 엔진을 부르는지."""
    app = (ROOT / "web" / "js" / "app.js").read_text(encoding="utf-8")
    worker = (ROOT / "web" / "js" / "search-worker.js").read_text(encoding="utf-8")
    if "search-worker.js" in app:  # 화면이 워커를 붙였으면
        assert app.count('"./search-worker.js"') == 1, 'new Worker(new URL("./search-worker.js", import.meta.url), { type: "module" }) 모양으로'
    assert 'from "./engine.js"' in worker and "whyNone" in worker and '"progress"' in worker and "countFeasible" in worker and "total" in worker
    assert "rules" in worker and "cause" in worker  # 조건(공강 요일·점심시간)을 넘겨받고, 조합이 없으면 까닭을 알린다


_RUNNER = {}


def _conflict_runner():
    """tests/conflict_runner.mjs 를 한 번만 돌려 결과를 나눠 쓴다(몇 초 걸린다)."""
    if "r" not in _RUNNER:
        run = subprocess.run(["node", str(ROOT / "tests" / "conflict_runner.mjs")], capture_output=True, text=True,
                             encoding="utf-8", check=True)
        _RUNNER["r"] = json.loads(run.stdout)
    return _RUNNER["r"]


@pytest.mark.skipif(shutil.which("node") is None, reason="node 없음")
def test_conflicts_and_progress():
    """겹치지 않는 조합이 없을 때 까닭인 과목(가장 작은 묶음), 진행 알림(결과는 같다), 더 찾기, 전체 조합 수."""
    r = _conflict_runner()
    assert r["pair"] == ["A", "B"] and r["triple"] == ["A", "B", "C"] and r["ok"] == []
    assert r["feasible"] == [False, False, True]
    assert r["ticks"] >= 2 and r["ticksMonotone"] and r["lastTick"] == 1 and r["sameResult"]
    # 더 찾기: topK 를 키워 다시 찾으면 앞쪽은 그대로이고 그 뒤 순위가 이어 붙는다. 비용이 같은 조합(끝자리만 다른 것 포함)이 많은 묶음 80개
    assert r["moreOk"] == 80 and r["moreTies"] > 1000 and r["moreNoise"] > 100
    # 워커도 같다: 처음 20개(전체 수 포함) → 40개(total: false 면 다시 세지 않는다) → 전부(total 이 정확한 수)
    assert r["worker"] == {"first": True, "more": True, "all": True, "enough": True}
    # 전체 조합 수: 기본은 끝까지 센다(1만을 넘어도). limit 을 주면 그보다 많을 때 {limit, false}, 시간이 없으면 exact=false
    assert r["count"] == [{"count": 1, "exact": True}, {"count": 0, "exact": True}, {"count": 0, "exact": True}, {"count": 3, "exact": True}]
    assert r["countLimit"] == {"count": 10000, "exact": False} and r["countAll"] == {"count": 8 ** 5, "exact": True}
    assert r["countDefault"] == {"count": 8 ** 5, "exact": True} and r["countBudget"] == {"count": 0, "exact": False}
    # 하나씩 세지 않아도 하나씩 센 것과 같다: 무작위 묶음 150개(수업 여러 번·시간 없는 분반·분반 많은 과목), limit 도 같은 뜻
    assert r["randomOk"] and r["randomBig"] == 150 and r["randomLimit"]
    # 하나씩 세면 3억 개가 넘는 묶음도 바로 센다(시간이 같은 분반은 묶어 곱하고, 같은 상태는 한 번만)
    assert r["countShared"] == {"count": 5 ** 6 * 8 * 7 * 6 * 5 * 4 * 3, "exact": True}
    # 시간 제한에 걸리면 바로 멈추고 센 데까지만 준다: 다 세면 10,556,929개(하나씩 세어 확인한 값, 0.3초쯤)인 묶음을 2ms 에서 끊으면
    # 그 1/10 도 못 센다(멈추지 않고 끝까지 돌면 거의 다 센다)
    assert r["countHard"] == {"count": 10556929, "exact": True}
    assert r["countHardCut"]["exact"] is False and 0 <= r["countHardCut"]["count"] < 10556929 // 10


@pytest.mark.skipif(shutil.which("node") is None, reason="node 없음")
def test_rules():
    """조건(공강 요일·점심시간): 찾기·세기·까닭이 엔진과 따로 짠 판정(1분 단위로 훑기)과 같은지, 조건이 없으면 전과 같은지."""
    r = _conflict_runner()
    # 무작위 묶음 160개 × 무작위 조건: 조합 수(limit 포함), 찾은 조합과 차례(더 찾기 포함), 조합이 없을 때 까닭과 과목 묶음이 모두 맞다.
    # 조건이 조합을 줄인 묶음도, 까닭 네 가지도 넉넉히 나와야 본 것이다
    assert r["rulesBad"] == []
    assert r["rulesCut"] > 100 and all(n >= 5 for n in r["ruleCauses"].values()), r["ruleCauses"]
    none, one = {"count": 0, "exact": True}, {"count": 1, "exact": True}
    h = r["hand"]
    # 월 11:00~12:15 와 12:30~13:45 를 함께 들으면 11~14시 사이에 1시간이 안 빈다(15분은 빈다). 까닭은 점심, 과목은 그 둘
    assert h["lunchPair"] == [none, {"cause": "lunch", "courseIds": ["A", "B"]}, None, 0, 1]
    assert h["edge"] == one  # 수업이 11시에 끝나고 14시에 시작하면 11~14시를 통째로 비운 것이다
    # 수요일 공강: 수요일에만 열리는 과목이 둘이면 둘 다 알린다. 월요일 공강: 월요일 분반만 빠진다
    assert h["freeDays"] == [none, {"cause": "freeDays", "courseIds": ["A", "C"]}, one, ["A-001 B-002 C-001"]]
    # 조건 하나씩은 되는데 둘을 함께 걸면 안 되면 rules, 조건과 상관없이 겹치면 overlap, 조합이 있으면 null
    assert h["either"] == [None, None, {"cause": "rules", "courseIds": ["A"]}]
    assert h["overlap"] == {"cause": "overlap", "courseIds": ["A", "B"]} and h["ok"] is None
    # 둘이서 점심을 막는 과목(X·Y)이 있으면 그 둘을 알린다. X 를 빼면 셋이 모여야 막는 A·B·C 가 남는다(그중 둘만으로는 1시간이 빈다)
    assert h["pairFirst"] == [{"cause": "lunch", "courseIds": ["X", "Y"]}, ["A", "B", "C"], one]
    assert h["meets"] == [True, False, False]
    # 조합이 없는 큰 묶음은 탐색 나무에 들어가기 전에 안다(하나씩 돌면 1억 번 넘게 겹침을 본다)
    assert r["quick"] == {"ranked": 0, "nodes": 0, "feasible": False, "why": {"cause": "overlap", "courseIds": ["X", "Y"]}}
    # 워커: rules 를 넘기면 조건을 지키는 조합과 그 수, 조합이 없으면 까닭(cause)과 과목
    assert r["workerRules"] == {"result": True, "counted": True, "cut": True, "conflict": True, "plain": True}
