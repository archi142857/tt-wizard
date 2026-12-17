"""아이폰 시험이 읽는 안드로이드의 답(app/ios/App/Tests/Fixtures/golden.json)을 만든다(update207).

아이폰 위젯과 폰 알림의 셈(Shared/WidgetData.swift, App/ClassAlerts.swift, App/BookNews.swift)은 안드로이드 것을 옮긴 것이다.
여기 적은 지어낸 시간표와 물음에 안드로이드 코드가 낸 답(widget_golden.py)을 파일로 두고, Tests/GoldenTests.swift 가 같은 물음에 답해 견준다.
셈이나 물음을 바꾸면 다시 만든다(tests/test_ios_golden.py 가 낡은 파일을 막는다. JDK 가 있어야 한다):

    python tests/ios_golden.py
"""
import json
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import widget_golden  # noqa: E402

FIXTURE = widget_golden.ROOT / "app" / "ios" / "App" / "Tests" / "Fixtures" / "golden.json"


def lesson(name, place, start, end, color=0, **more):
    return {"name": name, "place": place, "start": start, "end": end, "color": color, "cls": more.pop("cls", "etc"), **more}


BIO = lesson("생명과학 1", "26동 104호", 630, 705, 1, cls="req", k="L0548.000300-001", b="26", walk=12, **{"from": "home"}, tree="star")
WRITING = lesson("대학 글쓰기 1", "1동 303호", 780, 855, 0, cls="gen", k="L0440.000600-041", b="1", walk=8, back=11, **{"from": "class"}, tree="leaf-1")
LATE = lesson("세포생물학 II", "504동 101호", 710, 800, 3, cls="elec", k="300.228-001", b="504", walk=16, late=11, **{"from": "class"}, tree="leaf-6")
OVERLAP = lesson("생물학실험", "26동 407호", 660, 790, 4, cls="req", k="L0548.000400-013", b="26", walk=0, **{"from": "class"}, tree="trunk")
NOROOM = lesson("미술론 입문", "", 540, 615, 6, cls="gen", k="L0441.001400-001")
EVENING = lesson("동아리 모임", "63동 학생회관", 1140, 1260, 7, k="", b="63", walk=9, back=10, **{"from": "class"})

DATA = {
    # 학사 일정이 있는 가을(겹치는 수업, 강의실 미정, 지각, 토요일, 직접 넣은 일정)과 그 뒤의 겨울(일정 없음)
    "fall": {"v": 1, "colors": "item", "home": "gate", "scheme": "system", "themeOff": "", "terms": [
        {"sem": "2026-2", "id": "k2", "label": "2026년 2학기", "title": "시간표 1", "from": "2026-09-01", "to": "2026-12-21", "start": "2026-09-01", "end": "2026-12-14",
         "skip": ["2026-09-24", "2026-09-25", "2026-10-05", "2026-10-09"], "untimed": 1,
         "days": [[BIO, OVERLAP, LATE], [NOROOM, {**WRITING, "walk": 5}], [WRITING, BIO, EVENING], [], [BIO, WRITING],
                  [lesson("현장 조사", "정문", 600, 720, 2, k="c1", b="gate", walk=0, back=0, **{"from": "home"})], []]},
        {"sem": "2026-W", "id": "w1", "label": "2026년 겨울학기", "title": "겨울", "from": "2026-12-22", "to": "2027-01-29", "untimed": 0,
         "days": [[{**BIO, "start": 540, "end": 720}], [], [], [{**BIO, "start": 540, "end": 720, "back": 12}], [], [], []]}]},
    # 교과구분 색, 고른 다크, 끈 크리스마스, 출발 지점 모름, 걷는 시간 없음, 뒤집힌 개강일
    "plain": {"v": 1, "colors": "cls", "home": "", "scheme": "dark", "themeOff": "xmas-2026", "terms": [
        {"sem": "2026-2", "id": "", "label": "2026년 2학기", "title": "", "from": "2026-09-01", "to": "2026-12-21", "start": "2026-12-14", "end": "2026-09-01", "skip": ["2026-12-25"],
         "days": [[lesson("물리학 1", "25동 210호", 540, 615, 9, b="25"), lesson("물리학 1 연습", "", 480, 530, -3)], [], [], [], [], [], [lesson("예배", "정문 앞", 660, 720, 2)]]}]},
    # 고른 라이트, 시간표 없음
    "bare": {"v": 1, "colors": "item", "home": "gate", "scheme": "light", "themeOff": "xmas-2025", "terms": []},
    # 읽지 못할 칸이 섞인 자료: 칸만 버린다
    "odd": {"v": 1, "colors": "tree", "scheme": "neon", "terms": [
        {"sem": "2026-2", "label": "2026년 2학기", "title": "x", "from": "2026-9-1", "to": "2026-12-21", "days": [[], [], [], [], [], [], []]},
        {"sem": "bad", "id": "a b", "label": "", "title": "y", "from": "2026-09-01", "to": "2026-12-21", "untimed": -4,
         "days": [[lesson("거꾸로", "", 700, 600), lesson("없는 시각", "", -1, 60), lesson("자정", "900동", 1380, 1440, k="a/b", b="900", late=-3, walk=3, **{"from": "class"}), lesson("넘침", "", 1400, 1500)], []]}]},
}

NEWS = {
    "news": {"v": 1, "terms": [{"id": "2027-1", "name": "2027년 1학기"}, {"id": "2026-W", "name": "2026년 겨울학기"}, {"id": "2026-2", "name": "2026년 2학기"}, {"id": "nope", "name": "x"}],
             "changes": [
                 {"id": "20260910-01", "term": "2026-2", "basis": "9월 10일 수강편람 기준", "sections": {"L0548.000300-001": {"what": "강의실", "now": "26동 105호", "was": "26동 104호"}}},
                 {"id": "20260911-01", "term": "2026-2", "basis": "9월 11일 수강편람 기준", "sections": {"L0548.000300-001": {"what": "시간", "now": "월 10:00~11:15"}, "300.228-001": {"what": "빠짐"}}},
                 {"id": "20260912-01", "term": "2026-1", "basis": "9월 12일 수강편람 기준", "sections": {"L0440.000600-041": {"what": "강의실", "now": "2동"}}},
                 {"id": "20260913-01", "term": "2026-2", "sections": {"L0440.000600-041": {"what": "시간과 강의실", "now": "수 13:00~14:15 2동 101호", "was": "수 14:00~15:15"}}}]},
    "quiet": {"v": 1, "terms": [], "changes": []},
    "broken": {"v": 0},
}

ASKS = [
    *[("at", "fall", t) for t in (
        "2026-08-20 09:00", "2026-08-31 23:59", "2026-09-01 08:00", "2026-09-01 09:30", "2026-09-07 10:29", "2026-09-07 10:30", "2026-09-07 11:10", "2026-09-07 11:50", "2026-09-07 13:15", "2026-09-07 13:20",
        "2026-09-23 18:00", "2026-09-23 19:30", "2026-09-24 10:00", "2026-09-26 11:00", "2026-09-27 12:00", "2026-10-30 10:00", "2026-10-30 12:00:40", "2026-10-30 14:15",
        "2026-12-01 09:00", "2026-12-14 23:00", "2026-12-15 09:00", "2026-12-21 23:59:30", "2026-12-22 00:00", "2026-12-31 10:00", "2027-01-28 13:00", "2027-02-10 09:00")],
    *[("at", "plain", t) for t in ("2026-09-07 07:00", "2026-09-07 08:49", "2026-09-07 10:15", "2026-12-06 11:30", "2026-12-21 12:00", "2026-12-22 12:00")],
    *[("at", "odd", t) for t in ("2026-09-07 22:00", "2026-09-07 23:30")],
    *[("at", "bare", t) for t in ("2026-11-30 23:59", "2026-12-01 00:00", "2027-01-01 00:00")],
    ("terms", "fall", 314, 308, 1), ("terms", "plain", 297, 265, 1.3), ("terms", "odd", 340, 336, 0.85),
    ("alerts", "fall", 10, "2026-08-25 12:00", 9), ("alerts", "fall", 0, "2026-09-23 12:00", 9), ("alerts", "fall", 30, "2026-12-10 08:00", 9), ("alerts", "plain", 5, "2026-09-04 08:00", 5),
    ("alerts", "odd", 15, "2026-09-06 08:00", 3),
    ("watches", "fall"), ("watches", "plain"), ("watches", "odd"),
    ("book", "news", "fall", "null", "null"), ("book", "news", "fall", "", "2026-2,2026-W"), ("book", "news", "fall", "20260911-01", "2027-1,2026-2,2026-W"),
    ("book", "news", "fall", "20260913-01", "2027-1,2026-2,2026-W"), ("book", "news", "plain", "", "2026-2"), ("book", "quiet", "fall", "20260901-01", "2026-2"), ("book", "broken", "fall", "", "2026-2"),
    *[("check", now, last, seen) for now, last, seen in (
        ("2026-10-30 07:00", "2026-10-29 18:40", 1), ("2026-10-30 08:00", "2026-10-29 18:40", 1), ("2026-10-30 12:00", "2026-10-30 08:20", 1), ("2026-10-30 18:00", "2026-10-30 17:50", 1),
        ("2026-10-30 23:00", "2026-10-30 18:40", 1), ("2026-10-30 12:00", "", 0), ("2026-10-30 12:00", "2026-10-30 11:50", 0))],
    *[("quiet", f"2026-10-30 {t}") for t in ("07:59", "08:00", "21:59", "22:00", "00:00")],
    *[("glue", name, fit) for name, fit in (
        ("생명과학 1", 20), ("생명과학 1", 5), ("대학 글쓰기 1", 5), ("세포생물학 II", 20), ("미적분학 Ⅱ", 20), ("컴퓨터 개론 A", 20), ("물리학 101", 20), ("물리학1", 20), ("인공지능 AI", 20), ("한국사  1", 20), (" 1", 20), ("1", 20))],
]


def build(tmp: Path) -> str | None:
    """파일에 둘 글. JDK 가 없으면 None"""
    wants = widget_golden.answers(tmp, ASKS, {**DATA, **NEWS})
    if wants is None:
        return None
    for want in wants:
        for term in (want or {}).get("terms", []) if isinstance(want, dict) else []:
            for day in term.get("days", []) if isinstance(term, dict) else []:
                day.pop("stops")  # 지도에 찍는 자리는 앱 화면이 정한다(widget-map.js, tests/test_ios_map.py)
    line = lambda o: json.dumps(o, ensure_ascii=False, separators=(",", ":"))
    cases = ",\n".join(line({"ask": [str(x) for x in ask], "want": want}) for ask, want in zip(ASKS, wants, strict=True))
    data = ",\n".join(f"{line(k)}:{line(v)}" for k, v in {**DATA, **NEWS}.items())
    return f'{{"data":{{\n{data}\n}},"cases":[\n{cases}\n]}}\n'


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        text = build(Path(tmp))
    if text is None:
        sys.exit("JDK 가 없어요")
    FIXTURE.parent.mkdir(parents=True, exist_ok=True)
    FIXTURE.write_text(text, encoding="utf-8", newline="\n")
