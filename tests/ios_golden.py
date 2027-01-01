"""아이폰 시험이 읽는 안드로이드의 답(app/ios/App/Tests/Fixtures/golden.json)을 만든다(update207).

아이폰 위젯과 폰 알림의 셈(Shared/WidgetData.swift, App/ClassAlerts.swift, App/BookNews.swift, App/LimitNews.swift)은 안드로이드 것을 옮긴 것이다.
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


def item(name, k="", color=0, cls="etc", tree="leaf-6"):
    """시간이 정해지지 않은 강의(update277)"""
    return {"name": name, "k": k, "color": color, "cls": cls, "tree": tree}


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
    # 시간이 정해지지 않은 강의(update277): 섞여 있는 가을(9~17시), 그런 강의만 있는 겨울(읽지 못할 칸은 버린다), 수만 있는 옛 자료의 봄
    "loose": {"v": 1, "colors": "item", "home": "gate", "scheme": "system", "themeOff": "", "terms": [
        {"sem": "2026-2", "id": "k3", "label": "2026년 2학기", "title": "시간표 1", "from": "2026-09-01", "to": "2026-12-21", "untimed": 5,
         "untimedItems": [item("사회봉사 1", "F43.101-001", 5, "gen"), item("현장실습 2", "M1234.000100-002", 2, "elec"), item("피아노실기", "c2", 9),
                          item("인공지능을 위한 선형대수학과 최적화 이론 세미나 2", "M2199.002100-008", 6, "elec"), item("열쇠 없음", "", -1)],
         "days": [[NOROOM, BIO], [], [WRITING, lesson("통계학", "25동 210호", 930, 1005, 2, cls="elec", k="326.211-001", b="25", walk=6, back=9, **{"from": "class"})], [], [WRITING], [], []]},
        {"sem": "2026-W", "id": "w3", "label": "2026년 겨울학기", "title": "겨울", "from": "2026-12-22", "to": "2027-02-28", "untimed": 13,
         "untimedItems": [*[item(f"세미나 {i}", f"M2199.0021{i:02}-008", i, "gen") for i in range(1, 12)], "x", None, {}, {"name": "이름만"}, {"name": "이상한 값", "k": "a b", "color": "셋", "cls": "?", "tree": "leaf-7"}],
         "days": [[], [], [], [], [], [], []]},
        {"sem": "2027-1", "id": "s3", "label": "2027년 1학기", "title": "봄", "from": "2027-03-01", "to": "2027-06-21", "untimed": 2, "days": [[], [], [], [], [], [], []]}]},
    # 낮은 위젯에서 빈 시간을 빼는 시간표(update296): 시간이 정해지지 않은 강의 둘이 있는 오후 수업, 50분 수업(75분으로 본다), 오전 수업과 세 시간 수업의 계절학기, 저녁 수업
    "low": {"v": 1, "colors": "item", "home": "gate", "scheme": "system", "themeOff": "", "terms": [
        {"sem": "2026-2", "id": "k4", "label": "2026년 2학기", "title": "오후", "from": "2026-09-01", "to": "2026-12-21", "untimed": 2, "untimedItems": [item("사회봉사 1", "F43.101-001", 5, "gen"), item("현장실습 2", "", 2)],
         "days": [[{**WRITING, "start": 780, "end": 855}], [], [{**BIO, "start": 885, "end": 960}], [], [], [], []]},
        {"sem": "2026-W", "id": "w4", "label": "2026년 겨울학기", "title": "오전", "from": "2026-12-22", "to": "2027-02-28", "untimed": 0,
         "days": [[{**BIO, "start": 540, "end": 590}], [{**BIO, "start": 600, "end": 720}], [], [], [], [], []]},
        {"sem": "2027-1", "id": "s4", "label": "2027년 1학기", "title": "세 시간", "from": "2027-03-01", "to": "2027-06-21", "untimed": 0, "days": [[{**BIO, "start": 540, "end": 720}], [], [], [], [], [], []]},
        {"sem": "2027-2", "id": "k5", "label": "2027년 2학기", "title": "저녁", "from": "2027-09-01", "to": "2027-12-21", "untimed": 0, "days": [[], [{**BIO, "start": 1140, "end": 1215}], [], [], [], [], []]}]},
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
    # 시간이 정해지지 않았던 강의의 시간이 정해졌다(update277: 전에는 이런 강의를 지켜보지 않았다)
    "decided": {"v": 1, "terms": [{"id": "2026-W", "name": "2026년 겨울학기"}, {"id": "2026-2", "name": "2026년 2학기"}], "changes": [
        {"id": "20260915-01", "term": "2026-2", "basis": "9월 15일 수강편람 기준", "sections": {"M2199.002100-008": {"what": "시간", "now": "월 10:00~11:50", "was": "시간 미정"}}}]},
    "quiet": {"v": 1, "terms": [], "changes": []},
    "broken": {"v": 0},
}


def reply(status: int, body: object = "") -> dict:
    return {"status": status, "body": body if isinstance(body, str) else json.dumps(body, ensure_ascii=False)}


def fields(**values) -> dict:
    """서버(Firestore REST)가 주는 문서의 꼴"""
    kinds = {bool: lambda v: {"booleanValue": v}, int: lambda v: {"integerValue": str(v)}, str: lambda v: {"timestampValue" if v.endswith("Z") else "stringValue": v}}
    return reply(200, {"name": "projects/p/databases/(default)/documents/x/u", "fields": {k: kinds[type(v)](v) for k, v in values.items()}})


def limit(*replies: dict, **past: int) -> dict:
    """맡아 둔 계정 하나와 서버가 차례대로 줄 답"""
    return {"watch": {"uid": "uid1", "token": "AMf-v/B+c=", "key": "key_1", "project": "tt-wizard", "seen": 0, "last": 0, "told": 0, **past}, "replies": list(replies)}


PASS = reply(200, {"id_token": "proof", "refresh_token": "fresh", "expires_in": "3600"})
START = "2026-12-31T05:32:10.987654Z"  # 한국 12월 31일 14:32
START_MS = 1_798_695_130_987
# 이용 제한의 폰 알림(LimitNews, update219): 맡아 둔 계정과 지난 일, 서버의 답
LIMITS = {"limits": {
    "none": limit(PASS, reply(404)),
    "closed": limit(reply(200, {"id_token": "proof"}), reply(403)),  # 규칙이 막으면 제한이 없는 것으로 본다. 새 토큰을 안 주면 쓰던 것
    "hold": limit(PASS, fields(rename=False, **{"from": START}, days=7)),
    "both": limit(PASS, fields(rename=True, **{"from": START}, days=30), told=5),
    "nick": limit(PASS, fields(rename=True, **{"from": START}, days=0), fields(nick="임시 닉네임")),
    "chosen": limit(PASS, fields(rename=True, **{"from": START}, days=0), fields(nick="새싹")),
    "gone": limit(PASS, fields(rename=True, **{"from": START}, days=0), reply(404)),
    "seen": limit(PASS, fields(rename=True, **{"from": START}, days=7), seen=START_MS, last=1, told=1),
    "again": limit(PASS, fields(rename=False, **{"from": "2027-01-03T00:00:00Z"}, days=7), seen=START_MS, last=1, told=1),  # 풀렸다가 다시
    "cut": limit(reply(400), seen=3),
    "down": limit(reply(503)),
    "silent": limit(PASS),
    "broken": limit(PASS, reply(500)),
    "strange": limit(reply(200, "<html>")),
    "odd": limit(PASS, fields(rename=True, **{"from": "어제"}, days=7)),
    "recent": limit(PASS, reply(404), last=START_MS),
    "ahead": limit(PASS, reply(404), last=START_MS + 400 * 86_400_000),
}}

ASKS = [
    *[("at", "fall", t) for t in (
        "2026-08-20 09:00", "2026-08-31 23:59", "2026-09-01 08:00", "2026-09-01 09:30", "2026-09-07 10:29", "2026-09-07 10:30", "2026-09-07 11:10", "2026-09-07 11:50", "2026-09-07 13:15", "2026-09-07 13:20",
        "2026-09-23 18:00", "2026-09-23 19:30", "2026-09-24 10:00", "2026-09-26 11:00", "2026-09-27 12:00", "2026-10-30 10:00", "2026-10-30 12:00:40", "2026-10-30 14:15",
        "2026-12-01 09:00", "2026-12-14 23:00", "2026-12-15 09:00", "2026-12-21 23:59:30", "2026-12-22 00:00", "2026-12-31 10:00", "2027-01-28 13:00", "2027-02-10 09:00")],
    *[("at", "plain", t) for t in ("2026-09-07 07:00", "2026-09-07 08:49", "2026-09-07 10:15", "2026-12-06 11:30", "2026-12-21 12:00", "2026-12-22 12:00")],
    *[("at", "odd", t) for t in ("2026-09-07 22:00", "2026-09-07 23:30")],
    *[("at", "loose", t) for t in ("2026-10-26 12:00", "2026-12-21 23:00", "2026-12-28 10:15", "2027-03-10 10:15")],
    *[("at", "bare", t) for t in ("2026-11-30 23:59", "2026-12-01 00:00", "2027-01-01 00:00")],
    ("terms", "fall", 314, 308, 1), ("terms", "plain", 297, 265, 1.3), ("terms", "odd", 340, 336, 0.85), ("terms", "loose", 300, 216, 1),
    # 주간 격자 아래의 줄: 안드로이드 400×400(다섯이 다 보인다), 320×320, 250×250, 180×180(아래 여백 10), 아이폰 338×354, 321×324(12)와 글자 크기 1.3, 0.85
    *[("rows", "loose", *size) for size in ((356, 10, 1), (276, 10, 1), (206, 10, 1), (136, 10, 1), (308, 12, 1), (278, 12, 1), (271.2, 10, 1.3), (303.2, 12, 1.3), (278.4, 10, 0.85))], ("rows", "fall", 276, 10, 1),
    # 빈 시간을 뺀 격자(update296): 같은 크기들과, 그 시각으로 놓은 칸
    *[("rows", "low", *size) for size in ((356, 10, 1), (317, 10, 1), (276, 10, 1), (206, 10, 1), (136, 10, 1), (308, 12, 1), (278, 12, 1), (271.2, 10, 1.3), (303.2, 12, 1.3), (278.4, 10, 0.85))], ("terms", "low", 300, 206, 1),
    *[("cell", h, f) for h, f in ((5, 1), (14.5, 1), (14.6, 1), (25, 1), (25.2, 1), (27.5, 1), (30, 1), (40, 1), (41, 1), (60, 1), (32, 1.3), (32.1, 1.3), (34, 1.3), (40, 1.3), (21.6, 0.85), (21.7, 0.85), (30, 0.85))],
    ("alerts", "fall", 10, "2026-08-25 12:00", 9), ("alerts", "fall", 0, "2026-09-23 12:00", 9), ("alerts", "fall", 30, "2026-12-10 08:00", 9), ("alerts", "plain", 5, "2026-09-04 08:00", 5),
    ("alerts", "odd", 15, "2026-09-06 08:00", 3),
    ("watches", "fall"), ("watches", "plain"), ("watches", "odd"), ("watches", "loose"),
    ("book", "news", "fall", "null", "null"), ("book", "news", "fall", "", "2026-2,2026-W"), ("book", "news", "fall", "20260911-01", "2027-1,2026-2,2026-W"),
    ("book", "news", "fall", "20260913-01", "2027-1,2026-2,2026-W"), ("book", "news", "plain", "", "2026-2"), ("book", "quiet", "fall", "20260901-01", "2026-2"), ("book", "broken", "fall", "", "2026-2"),
    ("book", "decided", "loose", "20260901-01", "2026-2,2026-W"),
    *[("changed", now, was) for now, was in (
        ("83동 201호", "81동 101호"), ("302동 1105호", "301동 1105호"), ("302동 B1105호", "301동 1105호"), ("월수 10:30~11:45", "화목 11:00~12:15"), ("금 09:00~12:00 71동 강당", "금 13:00~16:00"),
        ("강의실 미정", "83동 201호"), ("83동 201호", "강의실 미정"), ("월수 10:30~11:45", "시간 미정"), ("83동 201호", ""), ("71동 서울", "1동"), ("71동 대강당(지하)", "1동"), ("71동 LAB", "1동"), ("71동 M", "1동"), ("71동 10", "1동"), ("71동 7", "1동"))],
    *[("check", now, last, seen) for now, last, seen in (
        ("2026-10-30 07:00", "2026-10-29 18:40", 1), ("2026-10-30 08:00", "2026-10-29 18:40", 1), ("2026-10-30 12:00", "2026-10-30 08:20", 1), ("2026-10-30 18:00", "2026-10-30 17:50", 1),
        ("2026-10-30 23:00", "2026-10-30 18:40", 1), ("2026-10-30 12:00", "", 0), ("2026-10-30 12:00", "2026-10-30 11:50", 0))],
    *[("quiet", f"2026-10-30 {t}") for t in ("07:59", "08:00", "21:59", "22:00", "00:00")],
    *[("glue", name, fit) for name, fit in (
        ("생명과학 1", 20), ("생명과학 1", 5), ("대학 글쓰기 1", 5), ("세포생물학 II", 20), ("미적분학 Ⅱ", 20), ("컴퓨터 개론 A", 20), ("물리학 101", 20), ("물리학1", 20), ("인공지능 AI", 20), ("한국사  1", 20), (" 1", 20), ("1", 20))],
    *[("buildings", place) for place in ("301동 118호", "301동", "", "2동 104-1호, 3동 107호", "61동 320, 102~107호", "43-1동 304호, 43-1동 305호, 43동 201호", "84동 301호(12:30~14:20), 62동(14:00~15:15)",
                                         "카페, 2동 앞", "중앙도서관 앞, 지하", "강동 회관")],
    *[("limit", name, "2027-01-04 09:10") for name in LIMITS["limits"]],
    *[("limit", name, t) for name, t in (("none", "2026-12-30 23:59:59"), ("none", "2026-12-31 00:00"), ("hold", "2027-01-07 14:32:10"), ("hold", "2027-01-07 14:32:11"),
                                         ("both", "2027-01-30 14:33"), ("recent", "2027-01-01 10:32:09"), ("recent", "2027-01-01 10:32:11"))],
    *[("login", "seen", *row) for row in (("uid1", "new/token", "key_1", "tt-wizard"), ("uid2", "new/token", "key_1", "tt-wizard"), ("", "", "", ""), ("uid1", "", "key_1", "tt-wizard"),
                                          ("../uid1", "t", "key_1", "tt-wizard"), ("uid1", "t", "key_1", "TT/Wizard"))],
]


def build(tmp: Path) -> str | None:
    """파일에 둘 글. JDK 가 없으면 None"""
    wants = widget_golden.answers(tmp, ASKS, {**DATA, **NEWS, **LIMITS})
    if wants is None:
        return None
    for want in wants:
        for term in (want or {}).get("terms", []) if isinstance(want, dict) else []:
            for day in term.get("days", []) if isinstance(term, dict) else []:
                day.pop("stops")  # 지도에 찍는 자리는 앱 화면이 정한다(widget-map.js, tests/test_ios_map.py)
    line = lambda o: json.dumps(o, ensure_ascii=False, separators=(",", ":"))
    cases = ",\n".join(line({"ask": [str(x) for x in ask], "want": want}) for ask, want in zip(ASKS, wants, strict=True))
    data = ",\n".join(f"{line(k)}:{line(v)}" for k, v in {**DATA, **NEWS, **LIMITS}.items())
    return f'{{"data":{{\n{data}\n}},"cases":[\n{cases}\n]}}\n'


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        text = build(Path(tmp))
    if text is None:
        sys.exit("JDK 가 없어요")
    FIXTURE.parent.mkdir(parents=True, exist_ok=True)
    FIXTURE.write_text(text, encoding="utf-8", newline="\n")
