"""폰 알림(update109, 법무 11/13, 디자인 '폰 알림' 01·02): 편람 알림 자료(web/data/notify.json), 앱의 수업 알림·편람 알림 셈
(ClassAlerts·BookNews 를 javac 로 돌림), 안드로이드 연결(매니페스트·권한·채널·자원)과 native.js 의 TTW_APP.notify.
"""

from __future__ import annotations

import json
import re
import shutil
import struct
import subprocess
import sys
import zlib
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import build_app  # noqa: E402
import export_web as ew  # noqa: E402

ANDROID = ROOT / "app" / "android" / "app" / "src" / "main"
JAVA = ANDROID / "java" / "com" / "ttwizard" / "app"
RES = ANDROID / "res"


def _change(data: Path, stem: str, body: dict) -> None:
    (data / "changes").mkdir(parents=True, exist_ok=True)
    (data / "changes" / f"{stem}.json").write_text(json.dumps(body, ensure_ascii=False), encoding="utf-8")


def test_notify_export(tmp_path):
    """바뀜 파일 → 학기·기준 시각·화면 꼴 글. 강의실만·시간만·둘 다·빠짐, 호실 표기만 바뀐 것은 뺀다. 30일 넘은 것과 학기를 모르는 것도 뺀다"""
    data = tmp_path / "data"
    m = lambda d, s, e, b, r: [d, s, e, b, r]  # noqa: E731
    _change(data, "2026-11-13_0008", {"term": "2026-2", "created": [], "deleted": ["X.100-001"], "updated": [
        {"key": "A.1-001", "fields": ["meetings"], "before": {"meetings": [m(0, 540, 615, "81", "81-101"), m(2, 540, 615, "81", "81-101")]},
         "after": {"meetings": [m(0, 540, 615, "83", "83-201"), m(2, 540, 615, "83", "83-201")]}},
        {"key": "B.2-001", "fields": ["meetings"], "before": {"meetings": [m(1, 600, 675, "25", "25-102")]},
         "after": {"meetings": [m(3, 630, 705, "25", "25-102")]}},
        {"key": "C.3-001", "fields": ["meetings", "instructor"], "before": {"meetings": [m(1, 600, 675, "25", "25-102")]},
         "after": {"meetings": [m(4, 780, 855, "301", "301-118(무선랜제공)")]}},
        {"key": "D.4-001", "fields": ["meetings"], "before": {"meetings": [m(1, 600, 675, "2", "2-110(무선랜제공)")]},
         "after": {"meetings": [m(1, 600, 675, "2", "2-110")]}},  # 화면에는 같은 '2동 110호'
        {"key": "E.5-001", "fields": ["instructor"], "before": {"instructor": "가"}, "after": {"instructor": "나"}},
        {"key": "F.6-001", "fields": ["meetings"], "before": {"meetings": []}, "after": {"meetings": [m(0, 540, 615, "", "")]}},
    ]})
    _change(data, "2026-11-05_1541", {"created": [], "deleted": ["Y.200-001"], "updated": []})  # 학기는 stats.csv 의 같은 분 줄
    _change(data, "2026-10-01_1200", {"term": "2026-2", "created": [], "deleted": ["Z.300-001"], "updated": []})  # 30일 넘음
    _change(data, "2026-11-06_1539", {"created": [], "deleted": ["W.400-001"], "updated": []})  # 학기를 모름
    (data / "stats.csv").write_text("timestamp,semester\n2026-11-05T15:41+09:00,2026-W\n", encoding="utf-8")
    out = tmp_path / "notify.json"
    n = ew.export_notify(data, out, [["2026-W", "courses.json"], ["2026-2", "semesters/2026-2.json"]], today="2026-11-14")
    assert json.loads(out.read_text(encoding="utf-8")) == n and "\n" not in out.read_text(encoding="utf-8")
    assert n["v"] == 1 and n["terms"] == [{"id": "2026-W", "name": "2026년 겨울학기"}, {"id": "2026-2", "name": "2026년 2학기"}]
    assert [(c["id"], c["term"], c["basis"]) for c in n["changes"]] == [
        ("2026-11-05_1541", "2026-W", "수강편람 11월 5일 15:41 기준"), ("2026-11-13_0008", "2026-2", "수강편람 11월 13일 00:08 기준")]
    assert n["changes"][0]["sections"] == {"Y.200-001": {"what": "빠짐"}}
    assert n["changes"][1]["sections"] == {
        "A.1-001": {"what": "강의실", "now": "83동 201호", "was": "81동 101호"},
        "B.2-001": {"what": "시간", "now": "목 10:30~11:45", "was": "화 10:00~11:15"},
        "C.3-001": {"what": "시간과 강의실", "now": "금 13:00~14:15 301동 118호", "was": "화 10:00~11:15 25동 102호"},
        "F.6-001": {"what": "시간", "now": "월 09:00~10:15", "was": "시간 미정"},
        "X.100-001": {"what": "빠짐"},
    }
    assert ew.term_name("2027-S") == "2027년 여름학기" and ew.place_text("38", "38-B105(무선랜제공)") == "38동 B105호"
    assert ew.place_text("", "") == "" and ew.place_text("71", "") == "71동" and ew.place_text("71", "71-강당") == "71동 강당"
    # 여러 곳인 수업과 붙임표가 든 호실(update237)
    assert ew.place_text("61", "61-320/61-102/61-103") == "61동 320, 102, 103호" and ew.place_text("2", "2-104-1/3-107") == "2동 104-1호, 3동 107호"
    assert ew.place_text("2", "2-104-1(무선랜제공)") == "2동 104-1호" and ew.place_text("500", "500-D-101") == "500동 D-101호"
    assert ew.meetings_text([m(0, 540, 615, "83", "83-201"), m(2, 540, 615, "83", "83-201"), m(4, 600, 650, "83", "83-201")]) == (
        "월수 09:00~10:15 83동 201호, 금 10:00~10:50 83동 201호")  # 폰 알림에만 쓰는 글이라 가운뎃점이 없다(update220)
    assert ew.meetings_text([m(0, 540, 615, "83", "83-201"), m(2, 540, 615, "81", "81-101")], time=False) == "83동 201호, 81동 101호"


def test_sync_records_term():
    """sync.py 가 바뀜 파일에 그 학기를 적는다(편람 알림이 어느 학기 바뀜인지 안다)"""
    src = (ROOT / "scripts" / "sync.py").read_text(encoding="utf-8")
    assert 'd["term"] = cb.label' in src
    assert src.index('d["term"] = cb.label') < src.index('(CHANGES / f"{stamp}.json").write_text')


@pytest.mark.skipif(shutil.which("javac") is None or shutil.which("java") is None or shutil.which("node") is None, reason="JDK·node 없음")
def test_alerts_and_book_news(tmp_path):
    """앱의 수업 알림(출발 시각 lead 분 전, 위젯과 같은 걷기·지각, 학사 일정의 수업 없는 날·종강)과 편람 알림(처음엔 알리지 않음, 새 학기, 바뀜 하나·여럿·빠짐)"""
    web = tmp_path / "web"
    assert ew.main(["--data", str(ROOT / "data" / "sample"), "-o", str(web)]) == 0
    data = tmp_path / "widgets.json"
    subprocess.run(["node", str(ROOT / "tests" / "widgets_runner.mjs"), str(web / "campus.json"), str(data)],
                   capture_output=True, text=True, encoding="utf-8", check=True)
    out = tmp_path / "classes"
    sources = [JAVA / n for n in ("WidgetData.java", "RouteMap.java", "ClassAlerts.java", "BookNews.java", "LimitNews.java", "Wrap.java")]
    sources += sorted((ROOT / "tests" / "widget_java").rglob("*.java"))
    subprocess.run(["javac", "-encoding", "UTF-8", "-d", str(out), *map(str, sources)], check=True, capture_output=True)
    run = subprocess.run(["java", "-cp", str(out), "com.ttwizard.app.NotifyCheck", str(data), str(tmp_path / "widgets-dated.json")], check=True, capture_output=True)
    r = json.loads(run.stdout.decode("utf-8"))
    url = build_app.REMOTE + "#tab=mine&sem=2026-2&tt="
    item = lambda u: re.fullmatch(re.escape(url) + r"[A-Za-z0-9._-]+&item=[A-Za-z0-9._-]+", u) is not None  # noqa: E731  id·열쇠는 만들 때마다 다르다
    assert r["leads"] == [0, 5, 10, 15, 30] and r["lead7"] == 10
    # 월요일 아침: 첫 수업은 출발·도착 지점에서 걷기 12분 → 09:18 출발, 10분 전 알림
    [first] = r["monMorning"]
    assert (first["at"], first["depart"], first["title"], first["text"]) == ("2026-10-26 09:08", "2026-10-26 09:18", "생명과학 1, 09:18 출발",
                                                                          "12분, A동 104호까지") and item(first["url"])
    assert first["head"] == first["title"]  # 접힌 제목도 같다(update225)
    # 앞 수업에서 걸어서 5분 늦음: 앞 수업이 끝나는 10:45 가 출발
    assert [(a["at"], a["title"], a["line"], a["text"]) for a in r["afterFirst"]] == [
        ("2026-10-26 10:35", "대학 글쓰기 1, 10:45 출발", *["20분, B동 303호까지, 5분 지각"] * 2)]  # 지각은 접혀도 그대로(사용자 12/18)
    # 제목은 과목명이 먼저고 접혀도 같다(update225, 사용자 12/19). 글은 걷는 분이 먼저고 '걷기'를 쓰지 않는다(update226, 사용자 12/19).
    # 접힌 글은 '어디에서'를 넣지 않는다(update220, 디자인 12/18). 강의실이 없으면 '12분 거리'
    assert r["lines"] == ["통계학, 08:51 출발|통계학, 08:51 출발|9분, 25동 102호까지|9분, 25동 102호까지",
                          "유전학, 10:18 출발|유전학, 10:18 출발|12분, 83동 201호까지|12분, 25동에서 83동 201호까지",
                          "생화학 1, 11:45 출발|생화학 1, 11:45 출발|18분, 301동 105호까지, 3분 지각|18분, 301동 105호까지, 3분 지각",
                          "모임, 14:48 출발|모임, 14:48 출발|12분 거리|12분 거리", "물리학 1, 17:00 시작|물리학 1, 17:00 시작|강의실 미정|강의실 미정"]
    # 펼친 알림은 낱말 가운데서 줄이 바뀌지 않는다(QA 12/23). 못 바꾸는 자리는 |, 줄이 안 바뀌는 띄어쓰기는 ~. 제목은 마지막 낱말만 잇는다(다 이으면 출발 시각이 잘리는 과목이 는다)
    assert r["wrap"] == ["유전학, 10:18~출|발", "대학 글쓰기 2: 과학기술 글쓰기, 17:00~시|작", "유전학 강의실이 바|뀌|었|어|요", "2027년 1학기 수강편람이 나|왔|어|요", "Biology",
                         "12|분, 25|동|에|서 83|동 201|호|까|지", "71|동 대|강|당|(지|하)|에|서\n71|동 LAB|으|로", "수|강|편|람 11|월 20|일 09:00 기|준"]
    n = (JAVA / "Notifier.java").read_text(encoding="utf-8")
    assert "setBigContentTitle(Wrap.title(title)).bigText(Wrap.text(text))" in n and n.count("Wrap.") == 2  # 접힌 글은 한 줄이라 그대로 둔다
    # 앱을 12일 넘게 안 연 갤럭시의 펼친 글(update255): 그 전, 꼭 12일, 넘은 때, 기기 시각이 뒤로 간 때
    assert r["reminded"] == ["12분, 83동 201호까지", "12분, 83동 201호까지", "12분, 83동 201호까지\n앱을 한 번 열면 알림이 계속 와요", "12분, 83동 201호까지"]
    assert r["dueLate"] == r["dueEarly"] == r["afterFirst"] and r["dueStale"] == r["tooEarly"] == []  # 5분 이른 알람부터 출발 뒤 7분까지 알린다
    # 수업 없는 날·종강 뒤(위젯 자료의 학사 일정, update208). 학사 일정이 없는 학기는 어림 기간(12/21 까지)
    assert r["holiday"][0]["at"] == "2026-10-28 09:08" and r["termOver"] == [] and r["rough"][0]["at"] == "2026-12-16 09:08"
    assert r["leadZero"][0]["at"] == "2026-10-26 09:18"
    assert (r["noRoom"][0]["at"], r["noRoom"][0]["text"]) == ("2027-03-02 09:33", "12분, A동까지")
    assert r["vacation"][0]["at"].startswith("2027-03-0")  # 방학 동안 앱을 안 열어도 개강 첫날(update208. 전에는 21일 앞까지만 찾았다)
    # 알람을 거는 때(update208, QA 12/17 '늦거나 아예 안 올 수 있어'): 창의 끝이 알릴 때가 되게. 멀면 두 시간 남짓 앞에 한 번 깨고, 빠듯하면 앞뒤 5분의 창 하나.
    # 하루에 한 번뿐이면(제한 버킷. 앱을 8일 넘게 안 연 폰) 앞에서 깨지 않는다(그날 몫을 써 버린다). 일주일 넘게 남은 것도
    assert r["wake"] == [[-125, -5, 10], [-30, -10, 10], [-3, -3, 3], [-125, -5, 10], [-5, -5, 10], [-5, -5, 10], [-5, -5, 10], [-5, -5, 10], [-125, -5, 10]]
    assert r["exact"] == [[0, 60_000, 600_000]] * len(r["wake"])  # '알람 및 리마인더'를 켠 폰(update212): 늘 제때, 받침은 1분 뒤
    for gap, s in r["sim"].items():  # [가장 이른 것, 가장 늦은 것, 가장 많이 깬 수]
        for kind in ("awake", "old"):  # 깨어 있는 폰: 5분 앞부터 제때까지, 한 시간에 열 번 안
            assert -5 <= s[kind][0] <= s[kind][1] <= 0 and s[kind][2] <= 8, (gap, kind, s)
        assert -5 <= s["doze"][0] <= s["doze"][1] <= 9, (gap, s)  # 깊이 잠든 폰(9분에 한 번): 전에는 창 끝(한 시간 뒤까지)에 왔다
        for kind in ("frequent", "rare", "rareOld"):  # 오래 안 연 앱(한 시간에 두 번이나 한 번): 앞뒤 5분
            assert -5 <= s[kind][0] <= s[kind][1] <= 5 and s[kind][2] <= 2, (gap, kind, s)
        assert -5 <= s["restricted"][0] <= s["restricted"][1] <= 5 and s["restricted"][2] == 1, (gap, s)  # 하루에 한 번: 그 한 번에 알린다
    same = ["23 08:00", "23 06:50", "23 09:10", "23 18:30", "22 18:30", "21 18:30", "20 18:30"]
    assert r["clear"] == {"30": same, "40": ["23 09:10", *same[1:]], "45": ["23 09:10"] * 3 + ["23 18:30"] + ["23 09:10"] * 2 + ["20 18:30"]}
    # 편람 알림. 시간이 정해지지 않은 것도 지켜본다(update277: 전에는 빠져서 그 강의의 '시간이 정해졌어요'가 가지 않았다)
    assert [(w.split("|")[0], w.split("|")[2]) for w in r["watch"]] == [("2026-2", "생명과학 1"), ("2026-2", "대학 글쓰기 1"), ("2026-2", "통계학"),
                                                                       ("2026-2", "시간 미정"), ("2027-1", "물리학 1")]
    assert r["first"] == {"notes": [], "seen": "2026-11-13_0008", "terms": ["2027-1", "2026-2"]}
    term_note, change = r["one"]["notes"]
    assert term_note == {"title": "2027년 여름학기 수강편람이 나왔어요", "line": "", "text": "", "url": build_app.REMOTE + "#tab=mine&sem=2027-S"}
    assert (change["title"], change["line"], change["text"]) == ("대학 글쓰기 1 강의실이 바뀌었어요", "B동 303호에서 C동 101호로",
                                                                 "B동 303호에서 C동 101호로\n수강편람 11월 20일 09:00 기준\n수업 공지도 확인해 주세요") and item(change["url"])
    assert r["one"]["seen"] == "2026-11-20_0900" and r["one"]["terms"] == ["2027-1", "2026-2", "2027-S"]
    assert r["many"]["notes"] == [{"title": "담은 과목 2개가 바뀌었어요", "line": "대학 글쓰기 1, 통계학",
                                   "text": "대학 글쓰기 1, 통계학\n수강편람 11월 22일 10:00 기준\n수업 공지도 확인해 주세요", "url": build_app.REMOTE + "#tab=mine&sem=2026-2"}]
    [gone] = r["gone"]["notes"]
    assert (gone["title"], gone["line"], gone["text"]) == ("통계학 분반이 수강편람에서 빠졌어요", "수강편람 11월 23일 10:00 기준",
                                                           "수강편람 11월 23일 10:00 기준\n수업 공지도 확인해 주세요") and r["bad"] is None
    # 바뀐 것의 글(update220, 사용자 12/17 '81동 101호에서 83동 201호로'): 24자를 넘으면 '에서' 뒤에서 줄을 나누고(접힌 알림에는 새 값이 있는 끝 줄만),
    # 안 정해졌던 것은 '정해졌어요'와 새 값만, 전 값이 빈 글이면 새 값만
    assert r["changed"] == ["유전학 강의실이 바뀌었어요|81동 101호에서 83동 201호로", "유전학 강의실이 바뀌었어요|301동 1105호에서 302동 1105호로", "유전학 강의실이 바뀌었어요|301동 1105호에서|302동 B1105호로",
                            "유전학 강의실이 바뀌었어요|화목 11:00~12:15에서|월수 10:30~11:45으로", "유전학 강의실이 바뀌었어요|화목 11:00~12:15 81동 101호에서|월수 10:30~11:45 83동 201호로",
                            "유전학 강의실이 바뀌었어요|금 13:00~16:00에서|금 09:00~12:00로", "유전학 강의실이 바뀌었어요|83동 201호에서 강의실 미정으로", "유전학 강의실이 정해졌어요|83동 201호",
                            "유전학 강의실이 정해졌어요|월수 10:30~11:45", "유전학 강의실이 바뀌었어요|83동 201호"]
    assert r["toward"] == {"12:00": "로", "11:45": "으로", "83동 201호": "로", "시간 미정": "으로", "71동 강당": "으로", "71동 서울": "로", "71동 대강당(지하)": "로", "71동 LAB": "로", "71동 M": "으로",
                           "71동 10": "으로", "71동 7": "로", "61동 321호, 105~107호(15:30~16:45)": "로"}
    # 디자인 129판(update111): 걷는 시간을 모르면 강의실만(없으면 '강의실 미정'), 편람 알림은 11/15(처리방침 11/15 판 시행, update119)부터 처음 값이 켜짐,
    # 밤 10시~아침 8시엔 받아 보지 않고 아침 8시·저녁 6시 반 무렵에 본다(본 뒤 3시간 넘어)
    assert r["unknownWalk"] == ["83동 201호", "강의실 미정"]
    assert r["defaultOn"] == [False, True] and r["quiet"] == [False, True, True, False]
    assert r["nextCheck"] == ["2026-11-21 08:00", "2026-11-21 08:00", "2026-11-21 18:30", "2026-11-21 23:01"]


def png_rgba(path):
    """8비트 RGBA PNG → ((폭, 높이), [화소 (r, g, b, a)]). Pillow 가 없는 곳에서도 돌게 표준 라이브러리로 읽는다"""
    data, at, packed = path.read_bytes(), 8, b""
    while at < len(data):
        n, kind = int.from_bytes(data[at:at + 4], "big"), data[at + 4:at + 8]
        body = data[at + 8:at + 8 + n]
        if kind == b"IHDR":
            wide, high, *form = struct.unpack(">IIBBBBB", body)
            assert form == [8, 6, 0, 0, 0], path  # 8비트, RGBA, 겹쳐 그리기 없음
        elif kind == b"IDAT":
            packed += body
        at += 12 + n
    raw, row, pixels = zlib.decompress(packed), bytearray(wide * 4), []
    for y in range(high):
        kind, line = raw[y * (wide * 4 + 1)], bytearray(raw[y * (wide * 4 + 1) + 1:(y + 1) * (wide * 4 + 1)])
        for i in range(wide * 4):
            left, up, corner = line[i - 4] if i > 3 else 0, row[i], row[i - 4] if i > 3 else 0
            near = left + up - corner
            line[i] = (line[i] + (0, left, up, (left + up) // 2, min((left, up, corner), key=lambda v: abs(near - v)))[kind]) & 255
        row = line
        pixels += zip(*(line[k::4] for k in range(4)))
    return (wide, high), pixels


def test_android_notify_wiring():
    """권한은 알림, 부팅, '알람 및 리마인더', 받는 곳은 밖에서 못 부름, 플러그인 등록, 다시 거는 곳, 채널·잠금 화면 공개 판·자원"""
    manifest = (ANDROID / "AndroidManifest.xml").read_text(encoding="utf-8")
    assert '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />' in manifest
    # 수업 알림을 제때(update212): 쓰는 사람이 폰 설정에서 켜는 권한만. 깔면 저절로 켜지는 USE_EXACT_ALARM 은 알람이 핵심인 앱만 쓸 수 있다(Play 정책)
    used = re.findall(r'<uses-permission android:name="android\.permission\.(\w+)"', manifest)
    assert used.count("SCHEDULE_EXACT_ALARM") == 1 and "USE_EXACT_ALARM" not in used
    # 폰을 켰을 때 다시 걸기(update208): 폰을 끄면 걸린 알람이 지워진다
    assert '<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />' in manifest
    updater = manifest[manifest.index('android:name=".WidgetUpdater"'):]
    updater = updater[:updater.index("</receiver>")]
    assert '<action android:name="android.intent.action.BOOT_COMPLETED" />' in updater and 'android:exported="false"' in updater
    assert '<action android:name="android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED" />' in updater  # 그 설정을 켰을 때 다시 건다
    assert '<receiver android:name=".NotifyReceiver" android:exported="false" />' in manifest
    app = (JAVA / "AppActivity.java").read_text(encoding="utf-8")
    assert app.index("registerPlugin(NotifyPlugin.class)") < app.index("super.onCreate(savedInstanceState)")
    plugin = (JAVA / "NotifyPlugin.java").read_text(encoding="utf-8")
    assert '@CapacitorPlugin(name = "TTWNotify"' in plugin and "Manifest.permission.POST_NOTIFICATIONS" in plugin
    for m in ("state", "request", "settings", "update", "limitWatch", "limitSeen", "limitTold"):
        assert f"public void {m}(PluginCall call)" in plugin
    assert "Settings.ACTION_APP_NOTIFICATION_SETTINGS" in plugin and "@PermissionCallback" in plugin
    # 그 종류만 꺼 둔 폰은 그 종류의 화면으로(update208). 종류의 이름은 채널 이름과 같다
    assert 'call.getString("kind", "")' in plugin and "putExtra(Settings.EXTRA_CHANNEL_ID, kind)" in plugin and "!Notifier.channelOn(getContext(), kind)" in plugin
    assert "Notifier.rearm(" in plugin[plugin.index("handleOnResume()"):plugin.index("public void state(")]  # 폰 설정에서 켜고 돌아왔을 때(update208)
    assert 'new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + pkg))' in plugin and 'if (exact != null) ret.put("exact"' in plugin
    n = (JAVA / "Notifier.java").read_text(encoding="utf-8")
    assert 'CLASS = "class"' in n and 'BOOK = "book"' in n
    # 갤럭시의 '절전 예외 앱'(update255): 갤럭시이고 그 화면이 있을 때만. 연 때는 앱이 보일 때마다 적고, 알림의 한 줄은 접힌 글에 넣지 않는다
    awake = n[n.index("static Intent awake(Context c) {"):].split("\n    }\n")[0]
    assert "if (!samsung()) return null;" in awake and "i.resolveActivity(c.getPackageManager()) == null ? null : i" in awake and 'putExtra("activity_type", 2)' in awake
    assert 'if (Notifier.awake(getContext()) != null) ret.put("sleep", true);' in plugin and "if (list != null && open(list))" in plugin
    assert plugin.index("Notifier.opened(getContext());") < plugin.index("public void state(") and plugin.count("Notifier.opened(") == 1
    assert "a.line, samsung() ? ClassAlerts.reminded(a.text, now, opened) : a.text, a.url" in n and n.count("ClassAlerts.reminded(") == 1
    assert "setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP" in n and "setWindow(AlarmManager.RTC_WAKEUP" in n and "setWindow(AlarmManager.RTC," in n
    # 정확한 알람은 걸 수 있을 때만, 깊이 잠든 폰에서도 울리는 것으로. 시계 앱의 알람(setAlarmClock)은 상태 바에 알람 그림이 뜨니 쓰지 않는다
    assert "if (exact) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, w[0], idlePi);" in n and n.count("setExact") == 1 and "setAlarmClock" not in n
    assert "m.canScheduleExactAlarms()" in n and "if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return null;" in n
    assert "ClassAlerts.wake(now, next.get(0).at, bucket, exact)" in n and "!exact) check = ClassAlerts.clear(check, next.get(0).at, bucket)" in n  # 대기 버킷을 보고 건다
    codes = re.findall(r"alarm\(c, NotifyReceiver\.ACTION_\w+, (\d)\)", n)
    assert sorted(codes) == ["1", "2", "3"]  # 알람 셋의 번호가 달라야 서로 지우지 않는다
    assert "setVisibility(NotificationCompat.VISIBILITY_PRIVATE)" in n and ".setPublicVersion(pub)" in n
    assert "R.drawable.ic_stat_tt" in n and "R.color.notify_accent" in n
    assert re.search(r'NOTIFY_URL = "([^"]+)"', n).group(1) == build_app.REMOTE + "data/notify.json"
    assert re.search(r'OPEN_URL = "([^"]+)"', (JAVA / "ClassAlerts.java").read_text(encoding="utf-8")).group(1) == (
        re.search(r'OPEN_URL = "([^"]+)"', (JAVA / "WidgetViews.java").read_text(encoding="utf-8")).group(1))
    assert "Notifier.rearm(getContext())" in (JAVA / "WidgetPlugin.java").read_text(encoding="utf-8")
    assert "Notifier.rearm(context)" in (JAVA / "WidgetUpdater.java").read_text(encoding="utf-8")
    receiver = (JAVA / "NotifyReceiver.java").read_text(encoding="utf-8")
    assert "goAsync()" in receiver and "pending.finish()" in receiver
    strings = (RES / "values" / "strings.xml").read_text(encoding="utf-8")
    want = {"notify_class": "수업 알림", "notify_class_public": "곧 출발 시각", "notify_book": "편람 알림", "notify_book_public": "수강편람 소식",
            "notify_account": "계정 알림", "notify_account_desc": "이용 제한 안내", "notify_account_public": "계정 소식"}
    for k, v in want.items():
        assert f'<string name="{k}">{v}</string>' in strings
    assert '<color name="notify_accent">#415FEC</color>' in (RES / "values" / "colors.xml").read_text(encoding="utf-8")
    assert not any("notify_accent" in p.read_text(encoding="utf-8") for p in RES.glob("values-night*/*.xml"))  # 테마와 상관없이
    for d, px in (("mdpi", 24), ("hdpi", 36), ("xhdpi", 48), ("xxhdpi", 72), ("xxxhdpi", 96)):
        size, pixels = png_rgba(RES / f"drawable-{d}" / "ic_stat_tt.png")
        assert size == (px, px) and len(pixels) == px * px
        assert {p[:3] for p in pixels if p[3]} == {(255, 255, 255)}  # 흰 단색(안드로이드가 모양만 쓴다)


def test_account_notice_wiring():
    """이용 제한의 폰 알림(update219, 디자인 '폰 알림', 법무 12/17). 무엇을 묻고 언제 알리는지는 widget_golden.py 의 물음(limit)이 본다. 여기서는 안드로이드와 아이폰에서
    편람 알림을 받는 사람의 것만 편람을 볼 때 같이 묻는지, 로그인 토큰이 백업에 들어가지 않고 다른 자료와 섞이지 않는지, 채널이 처음 보낼 때 생기는지"""
    n = (JAVA / "Notifier.java").read_text(encoding="utf-8")
    # 채널은 보낼 때만 만든다(제한된 적이 없으면 폰 설정에 안 보인다). 처음에 만드는 것은 둘이다
    both = n[n.index("static void channels(Context c) {"):].split("\n    }\n")[0]
    assert "ACCOUNT" not in both and both.count("channel(c, ") == 2 and n.count("channel(c, ACCOUNT, ") == 1
    assert "if (account) channel(c, ACCOUNT," in n[n.index("static void post("):].split("\n    }\n")[0]
    # 편람을 받은 뒤에(꺼 뒀거나 알림이 막혔으면 거기까지 안 간다), 다음 알람을 건 다음에 묻는다
    book = n[n.index("static void checkBook(Context c) {"):].split("\n    }\n")[0]
    assert "if (!bookOn(c) || !allowed(c)) return;" in book and book.rstrip().split("\n")[-1].strip().startswith("if (json != null) checkLimit(c);")
    assert n.count("checkLimit(") == 2 and book.rindex("rearm(c);") < book.index("checkLimit(c)")
    ask = n[n.index("private static void checkLimit(Context c) {"):].split("\n    }\n")[0]
    assert "if (!LimitNews.due(w, now) || BookNews.quiet(now)) return;" in ask and ask.index("LimitNews.due(") < ask.index("LimitNews.look(")
    assert "if (!before.equals(watched(c))) return;" in ask  # 묻는 사이에 로그아웃했으면 알리지도 다시 적지도 않는다
    assert "new File(c.getNoBackupFilesDir(), WATCH_FILE)" in n and "token" not in re.sub(r"//[^\n]*|/\*.*?\*/", "", n[:n.index("private static AtomicFile watchFile")], flags=re.S).lower()
    swift = (ROOT / "app" / "ios" / "App" / "App" / "Notifier.swift").read_text(encoding="utf-8")
    assert "rearm { self.checkBook { self.checkLimit { finish(true) } } }" in swift and swift.count("checkLimit") == 2  # 앱을 연 사람에게는 앱이 알린다
    guard = swift[swift.index("private func checkLimit("):].split("else {", 1)[0]
    assert 'self.bookOn, permission == "granted", !BookNews.quiet(now), let w = self.watched(), LimitNews.due(w, now)' in guard
    assert "self.watched() == w" in swift and "isExcludedFromBackup = true" in swift and ".completeFileProtectionUntilFirstUserAuthentication" in swift
    assert "applicationSupportDirectory" in swift and "forSecurityApplicationGroupIdentifier" not in swift  # 위젯과 나눠 쓰는 폴더가 아니다
    # 사유는 서버에 달라고 하지도 않는다. 누르면 친구 탭(이용 제한 카드)
    java, ios = (JAVA / "LimitNews.java").read_text(encoding="utf-8"), (ROOT / "app" / "ios" / "App" / "App" / "LimitNews.swift").read_text(encoding="utf-8")
    for text in (java, ios):
        assert '"rename", "from", "days"' in text and '"why"' not in text and f'"{build_app.REMOTE}#tab=friends"' in text


def test_native_bridge_notify():
    """TTW_APP.notify 넷과 고를 수 있는 시각(앱의 ClassAlerts.LEADS 와 같다). 학사 일정은 위젯 자료에 들어가고 웹의 새것을 읽는다(update208)"""
    js = (ROOT / "app" / "src" / "native.js").read_text(encoding="utf-8")
    block = js[js.index("if (plugins.TTWNotify) {"):]
    for name in ("state:", "request:", "settings:", "set:"):
        assert name in block
    assert '["class", "book", "exact", "sleep"].indexOf(kind) >= 0 ? { kind: kind } : {}' in block  # 다른 값(누름 이벤트 같은 것)은 넘기지 않는다
    leads = re.search(r"LEADS: \[([^\]]+)\]", block).group(1)
    java = re.search(r"LEADS = \{ ([^}]+) \}", (JAVA / "ClassAlerts.java").read_text(encoding="utf-8")).group(1)
    assert [int(x) for x in leads.split(",")] == [int(x) for x in java.split(",")]
    assert 'window.fetch("data/calendar.json")' in js and "calendar: m[3]" in js and 'nativeFetch("data/calendar.json")' not in js
