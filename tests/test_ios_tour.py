"""시뮬레이터에서 아이폰 앱을 통째로 열어 보는 순회(scripts/ios_tour.py, app/ios/Hand, ios-tour 워크플로. 백엔드 update215).

맥이 없어서 시뮬레이터와 손은 Actions 에서만 돈다. 여기서는 일감을 주고받는 방법, 폰 고르기, 지어낸 자료, 워크플로의 모양을 본다.
"""
import json
import plistlib
import re
import shutil
import subprocess
import sys
import threading
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
HAND = ROOT / "app" / "ios" / "Hand"
FLOW = ROOT / ".github" / "workflows" / "ios-tour.yml"
sys.path.insert(0, str(ROOT / "scripts"))
import ios_tour  # noqa: E402
from test_ios import pbx, swift  # noqa: E402


def test_page_script():
    """화면 쪽 조각: 일감 파일을 읽어 한 번씩만 하고, 긴 답은 나눠 보내고, 못 한 일과 화면의 오류를 적는다"""
    if shutil.which("node") is None:
        pytest.skip("node 없음")
    done = subprocess.run(["node", str(ROOT / "tests" / "ios_tour_runner.mjs")], capture_output=True, text=True, encoding="utf-8", timeout=600)
    assert done.returncode == 0, done.stderr
    r = json.loads(done.stdout)
    assert r["hello"] == ['TOUR hello page 1/1 {"url":"capacitor://localhost/","agent":"시험"}'] and r["empty"]
    assert r["path"] == "/_capacitor_file_/tmp/job.js"  # Capacitor 가 앱 밖의 파일을 읽어 주는 주소
    assert r["sum"] == ["TOUR got a1 1/1 null", "TOUR done a1 1/1 3"]
    assert [line[:17] for line in r["long"]] == ["TOUR got a2 1/1 n", "TOUR done a2 1/3 ", "TOUR done a2 2/3 ", "TOUR done a2 3/3 "]
    assert max(len(line) for line in r["long"]) < 4000  # Capacitor 는 기록 한 줄을 4068자에서 자른다
    assert r["nothing"][-1] == "TOUR done a3 1/1 null"
    assert r["fail"][-1] == 'TOUR fail a4 1/1 "못 했다"' and r["wrong"][-1].startswith("TOUR fail a5 1/1 ")
    assert r["late"][-1] == 'TOUR fail a6 1/1 "기다려도 안 됨: 오지 않는 것"'
    assert [line[:15] for line in r["trouble"]] == ["TOUR error erro", "TOUR error reje"]
    assert all(ios_tour.LINE.search(line) for key in ("sum", "long", "fail") for line in r[key])  # 맥의 스크립트가 읽는 꼴
    assert r["slow"] is True


def test_jobs_go_and_answers_come(tmp_path):
    """일감은 한 번에 바꿔 넣고, 나뉘어 온 답은 이어 붙인다. 앱이 내보내는 다른 오류 줄도 모은다"""
    page = ios_tour.Page(tmp_path / "page" / "job.js")

    def app(answers: list[list[tuple[str, str]]]) -> threading.Thread:
        def run() -> None:
            for rows in answers:
                while True:
                    try:
                        name, code = page.job.read_text(encoding="utf-8").split("\n", 1)
                        break
                    except (FileNotFoundError, PermissionError):  # 아직 없거나, 윈도우에서 바꿔 넣는 그 순간에 열었다
                        time.sleep(0.01)
                seen.append(code)
                page.feed(f"⚡️  [log] - TOUR got {name[3:]} 1/1 null")
                while page.job.exists():  # 받았다고 하면 맥이 파일을 치운다
                    time.sleep(0.01)
                for i, (kind, text) in enumerate(rows):
                    page.feed(f"⚡️  [log] - TOUR {kind} {name[3:]} {i + 1}/{len(rows)} {text}")
        thread = threading.Thread(target=run, daemon=True)
        thread.start()
        return thread

    seen: list[str] = []
    thread = app([[("done", '{"a": "한'), ("done", '글", "b": [1, 2]}')], [("fail", '"없다"')]])
    assert page.ask("return 1;", 5) == {"a": "한글", "b": [1, 2]}
    with pytest.raises(ios_tour.Failed, match="없다"):
        page.ask("return 2;", 5)
    thread.join(5)
    assert seen == ["return 1;\n", "return 2;\n"] and not page.job.exists()
    page.feed("⚡️  To Native ->  TTWWidget update 81234")  # 늘 나오는 줄은 오류가 아니다
    page.feed('⚡️  [log] - TOUR error page 1/1 "error: x is not defined app.js:3"')
    page.feed("⚡️  JS Eval error A JavaScript exception occurred")
    assert page.errors == ["page: error: x is not defined app.js:3", "⚡️  JS Eval error A JavaScript exception occurred"]
    with pytest.raises(ios_tour.Failed, match="답하지 않음"):
        page.ask("return 3;", 0.2)
    assert not page.job.exists()


def test_put_goes_into_the_built_screens_only(tmp_path):
    """시험 조각은 맥에서 지을 화면 묶음에만 들어가고, 그것이 든 앱은 올릴 수 없다"""
    (tmp_path / "js").mkdir()
    index = tmp_path / "index.html"
    index.write_text(f"<head>{ios_tour.NATIVE_TAG}<script>1</script></head>", encoding="utf-8")
    ios_tour.put(tmp_path, Path("/tmp/x/job.js"))
    assert index.read_text(encoding="utf-8") == f'<head>{ios_tour.NATIVE_TAG}<script src="js/tour.js"></script><script>1</script></head>'
    made = (tmp_path / "js" / "tour.js").read_text(encoding="utf-8")
    assert 'var JOB = "/tmp/x/job.js";' in made and "__JOB__" not in made
    with pytest.raises(SystemExit):  # 두 번 넣지 않는다
        ios_tour.put(tmp_path)
    assert ios_tour.NATIVE_TAG in (ROOT / "scripts" / "build_app.py").read_text(encoding="utf-8").replace('\\"', '"')
    assert '[ ! -e "$app/public/js/tour.js" ] || fail' in (ROOT / "scripts" / "ios_archive.sh").read_text(encoding="utf-8")
    assert "tour.js" not in (ROOT / "web" / "index.html").read_text(encoding="utf-8")


def test_a_slow_mac_gets_twice_the_time(tmp_path, monkeypatch):
    """인텔 맥(macos-26-intel): 앱을 그 맥의 것으로 짓고, 쉬는 시간과 기다리는 한도를 두 배로 한다. 화면 쪽 조각의 것도"""
    ran, slept = [], []

    def run(args, **more):
        ran.append((args, more.get("timeout")))
        return subprocess.CompletedProcess(args, 0, "", "")

    monkeypatch.setattr(ios_tour.subprocess, "run", run)
    monkeypatch.setattr(ios_tour.time, "sleep", slept.append)
    for intel, times, chip in ((False, 1, "arm64"), (True, 2, "x86_64")):
        monkeypatch.setattr(ios_tour, "INTEL", intel)
        monkeypatch.setattr(ios_tour, "SLOW", times)
        ran.clear(), slept.clear()
        room = tmp_path / chip
        (room / "js").mkdir(parents=True)
        ios_tour.build(room)
        assert [a for args, _ in ran for a in args if a.startswith("ARCHS=")] == [f"ARCHS={chip}"] * 2  # 앱과 손
        ios_tour.simctl("boot", wait=10)
        ios_tour.rest(1.5)
        assert ran[-1][1] == 10 * times and slept == [1.5 * times]
        assert 58 * times < ios_tour.Tour(Still(), None, None, room / "out", minutes=1).end - time.monotonic() <= 60 * times
        (room / "index.html").write_text(ios_tour.NATIVE_TAG, encoding="utf-8")
        ios_tour.put(room)
        assert (room / "js" / "tour.js").read_text(encoding="utf-8").startswith("window.tourSlow = 2;\n") is intel
        hand = ios_tour.Hand(room, room, room / "hand.txt")
        hand.process = Still()
        for i, (more, wait) in enumerate((({"wait": 2}, 2), ({}, None)), 1):
            (room / f"{i}.out.json").write_text('{"ok": true}', encoding="utf-8")
            assert hand.do("tap", ["A"], **more) == {"ok": True}
            asked = json.loads((room / f"{i}.json").read_text(encoding="utf-8"))
            assert asked.get("wait") == ((wait or 5) * 2 if intel else wait)  # 손이 찾는 동안(적지 않으면 5초)
    page = ios_tour.Page(tmp_path / "page" / "job.js")
    began = time.monotonic()
    with pytest.raises(ios_tour.Failed, match="앱이 0.4초 안에"):
        page.hear(("done",), "x", 0.2)
    assert time.monotonic() - began >= 0.4


def test_picks_three_phones():
    """가장 새 iOS 에서 큰 노치 폰, 홈 단추가 있는 작은 폰, 가장 큰 폰"""
    kind = lambda n: {"name": n, "identifier": "com.apple.CoreSimulator.SimDeviceType." + re.sub(r"\W+", "-", n)}  # noqa: E731
    names = ["iPhone 16 Pro", "iPhone 17", "iPhone 17 Pro", "iPhone 17 Pro Max", "iPhone Air", "iPhone 9 Plus", "iPhone SE (2nd generation)", "iPhone SE (3rd generation)", "iPad Pro 11-inch (M5)"]
    types = [kind(n) for n in names]
    old = {"name": "iOS 18.6", "identifier": "r.iOS-18-6", "version": "18.6", "platform": "iOS", "isAvailable": True, "supportedDeviceTypes": types}
    new = {**old, "name": "iOS 26.10", "identifier": "r.iOS-26-10", "version": "26.10"}
    mid = {**old, "name": "iOS 26.4", "identifier": "r.iOS-26-4", "version": "26.4"}
    gone = {**old, "name": "iOS 27.0", "identifier": "r.iOS-27-0", "version": "27.0", "isAvailable": False}
    watch = {"name": "watchOS 30.0", "identifier": "r.watchOS", "version": "30.0", "platform": "watchOS", "isAvailable": True}
    runtime, phones = ios_tour.pick_phones({"runtimes": [old, new, mid, gone, watch], "devicetypes": types})
    assert runtime == "r.iOS-26-10"
    assert [p[:2] for p in phones] == [("pro", "iPhone 17 Pro"), ("se", "iPhone SE (3rd generation)"), ("max", "iPhone 17 Pro Max")]
    # 그 iOS 가 못 켜는 기기는 빼고 다음 것으로
    less = {**new, "supportedDeviceTypes": [kind("iPhone 17"), kind("iPhone 17e"), kind("iPhone 17 Pro Max")]}
    _, phones = ios_tour.pick_phones({"runtimes": [less], "devicetypes": [*types, kind("iPhone 17e")]})
    assert [p[:2] for p in phones] == [("pro", "iPhone 17"), ("se", "iPhone 17e"), ("max", "iPhone 17 Pro Max")]
    with pytest.raises(SystemExit):
        ios_tour.pick_phones({"runtimes": [watch], "devicetypes": types})


def test_made_up_widget_data():
    """순회가 넘기는 위젯 자료는 앱이 넘기는 것과 같은 꼴이다. 첫 수업은 11분 뒤, 걷기 8분이라 출발 알림은 3분 뒤에 온다"""
    real = json.loads((ROOT / "app" / "ios" / "App" / "Tests" / "Fixtures" / "golden.json").read_text(encoding="utf-8"))["data"]["fall"]
    lessons = {k for term in real["terms"] for day in term["days"] for lesson in day for k in lesson}
    for now in (datetime(2026, 12, 17, 12, 40), datetime(2026, 12, 20, 3, 5), datetime(2026, 12, 18, 22, 50)):
        made = ios_tour.soon(now)
        term = made["terms"][0]
        assert set(made) == set(real) and set(term) == set(real["terms"][0]) and len(term["days"]) == 7
        assert {k for day in term["days"] for lesson in day for k in lesson} <= lessons
        first = term["days"][now.weekday()][0]
        assert first["start"] - first["walk"] == now.hour * 60 + now.minute + 3
        assert term["from"] <= term["start"] < f"{now:%Y-%m-%d}" < term["end"] < term["to"]
        for day in term["days"]:
            assert all(0 <= x["start"] < x["end"] < 24 * 60 for x in day) and [x["start"] for x in day] == sorted(x["start"] for x in day)
    assert len(ios_tour.soon(datetime(2026, 12, 18, 22, 50))["terms"][0]["days"][4]) == 1  # 자정을 넘는 수업은 만들지 않는다
    for now in (datetime(2026, 12, 18, 23, 15), datetime(2026, 12, 18, 23, 58)):  # 앱은 24:00 을 넘는 수업을 버린다(WidgetData.Lesson, 12/19 첫째는 23시 15분에 걸었다)
        [late] = ios_tour.soon(now)["terms"][0]["days"][4]
        assert 0 <= late["start"] < late["end"] <= 24 * 60
    now = datetime(2026, 12, 18, 10, 0)
    today, other = (ios_tour.soon(now, key)["terms"][0]["days"][4] for key in ("F11.101-001", ""))
    assert today[0]["k"] == "F11.101-001" and today[1:] == other[1:]  # 첫 수업만 시간표에 든 과목의 열쇠다: 누르면 그 시트가 열려야 한다


class Still:
    """그림만 찍는 가짜 폰"""
    short = "pro"

    def shot(self, path: Path) -> None:
        path.write_bytes(b"png")

    def gone(self) -> bool:
        return True

    def trouble(self, path: Path) -> None:
        Path(f"{path}.cpu.txt").write_text("바쁨", encoding="utf-8")


def test_one_bad_scene_does_not_stop_the_tour(tmp_path, monkeypatch):
    """장면 하나가 안 되면 까닭과 멈춘 자리의 그림을 남기고 다음으로 간다"""
    page = ios_tour.Page(tmp_path / "room" / "job.js")
    tour = ios_tour.Tour(Still(), page, None, tmp_path / "out")
    monkeypatch.setattr(tour, "alive", lambda: None)

    def bad(t) -> None:
        page.feed("⚡️  JS Eval error")
        raise ios_tour.Failed("단추가 없다")
    assert tour.scene("앞", bad) is False and tour.scene("뒤", lambda t: None) is True
    assert tour.results == [("앞", False), ("뒤", True)] and tour.cut == 0
    text = (tmp_path / "out" / "tour.txt").read_text(encoding="utf-8")
    assert "■ 앞\n   안 됨: 단추가 없다\n   pro-01-stuck.png  멈춘 자리\n   오류 ⚡️  JS Eval error\n" in text and "■ 뒤\n" in text
    tour.scene("끊고", bad, cut=True)  # 일부러 인터넷을 끊은 장면의 오류는 따로 센다
    assert tour.cut == 1 and len(page.errors) == 2
    assert (tmp_path / "out" / "pro-01-stuck.png").exists()
    late = ios_tour.Tour(Still(), page, None, tmp_path / "late", minutes=-1)  # 시간이 다 됐으면 남은 장면은 건너뛴다
    assert late.scene("늦음", bad) is False and late.results == [("늦음", None)]


def test_a_closed_app_is_opened_again(tmp_path, monkeypatch):
    """장면이 안 된 까닭이 앱이 꺼진 것이면 다음 장면 전에 다시 연다. 살아 있으면 그대로 둔다(열면 위젯에 제 자료를 다시 넘긴다). 켜져 있으면 바쁜 앱처럼 기다린다"""
    page = ios_tour.Page(tmp_path / "room" / "job.js")
    tour = ios_tour.Tour(Still(), page, None, tmp_path / "out")
    asked, opened = [], []
    monkeypatch.setattr(tour, "open", lambda: opened.append(1))
    monkeypatch.setattr(page, "ask", lambda code, wait: asked.append((code, wait)))
    tour.alive()
    assert asked == [("return 1;", 5)] and not opened  # 꺼진 앱에는 짧게 묻는다
    monkeypatch.setattr(page, "ask", lambda code, wait: (_ for _ in ()).throw(ios_tour.Failed("누를 것이 없다")))
    tour.scene("꺼짐", lambda t: page.ask("", 1))
    assert opened == [1] and tour.results == [("꺼짐", False)] and "   앱이 꺼져 있어 다시 엶" in tour.lines
    monkeypatch.setattr(tour.phone, "gone", lambda: False)  # 다시 열면 앞 장면에서 해 둔 것을 잃는다(작은 폰 12/18 넷째)
    monkeypatch.setattr(page, "ask", lambda code, wait: asked.append((code, wait)))
    tour.alive()
    assert asked[-1] == ("return 1;", ios_tour.BUSY) and opened == [1]


def test_a_scene_the_app_froze_in_is_seen_again(tmp_path, monkeypatch):
    """앱이 답하지 않아 못 본 장면은 까닭을 적어 두고 한 번 더 돈다. 앞에서 해 둔 것에 이어지는 장면과, 다른 까닭으로 안 된 장면은 한 번만"""
    tour = ios_tour.Tour(Still(), ios_tour.Page(tmp_path / "room" / "job.js"), None, tmp_path / "out")
    monkeypatch.setattr(tour, "alive", lambda: None)
    ran = []

    def froze(times: int, why: str = "앱이 40초 안에 답하지 않음(j77)"):
        def run(t) -> None:
            ran.append(1)
            if len(ran) <= times:
                raise ios_tour.Failed(why)
        ran.clear()
        return run
    for title, run, ok, times in (("동선 탐색", froze(1), True, 2), ("다크", froze(9), False, 2), ("알림 오기", froze(9), False, 1), ("친구", froze(9, "단추가 없다"), False, 1)):
        ran.clear()
        assert tour.scene(title, run) is ok and len(ran) == times, title
    assert tour.results == [("동선 탐색", True), ("다크", False), ("알림 오기", False), ("친구", False)]  # 두 번 돌아도 한 장면이다
    assert len(list((tmp_path / "out").glob("pro-*-stuck-*.cpu.txt"))) >= 1
    assert set(ios_tour.ONCE) <= {title for title, _ in (*ios_tour.INSIDE, *ios_tour.OUTSIDE)}


def test_an_app_that_did_not_start_is_started_again(tmp_path, monkeypatch):
    """켜고 한참 빈 화면이면 까닭을 적어 두고 한 번 더 연다. 그래도 안 되면 장면이 안 된 것이다"""
    starts = []

    class Phone(Still):
        launch = staticmethod(lambda sink, log: starts.append(log.name))
    page = ios_tour.Page(tmp_path / "room" / "job.js")
    tour = ios_tour.Tour(Phone(), page, None, tmp_path / "out")

    def hear(bad: int):
        def run(kinds, name, wait):
            if len(starts) <= bad:
                raise ios_tour.Failed("앱이 120초 안에 답하지 않음(page)")
            return "hello", {"url": "capacitor://localhost"}
        return run
    monkeypatch.setattr(page, "hear", hear(1))
    assert tour.open() == {"url": "capacitor://localhost"} and starts == ["pro-console.txt"] * 2
    assert "   앱이 120초 안에 답하지 않음(page): 한 번 더 엶" in tour.lines and len(list((tmp_path / "out").glob("pro-01-stuck-*.cpu.txt"))) == 1
    starts.clear()
    monkeypatch.setattr(page, "hear", hear(2))
    with pytest.raises(ios_tour.Failed, match="답하지 않음"):
        tour.open()
    assert len(starts) == 2


def test_why_the_app_froze_is_written_down(tmp_path, monkeypatch):
    """멈췄을 때: 맥에서 바쁜 것과, 시뮬레이터의 앱과 웹 화면이 서 있는 자리를 적는다. 못 적어도 순회는 그대로 간다"""
    sim = "/Users/runner/Library/Developer/CoreSimulator/Devices/X/data/Containers/Bundle/Application/Y/App.app/App"
    web = "/Library/Developer/CoreSimulator/Volumes/iOS/iOS 26.5.simruntime/Contents/Resources/RuntimeRoot/System/Library/Frameworks/WebKit.framework/XPCServices/com.apple.WebKit.WebContent.xpc/com.apple.WebKit.WebContent"
    rows = [f"  501 180.0 02:11 {web}", "   77  95.2 10:00 /usr/libexec/photoanalysisd", f"  502   0.0 02:12 {sim}", "    1   0.0 1-02:00:00 /sbin/launchd"]
    ran = []

    def run(args, **more):
        ran.append(args)
        return subprocess.CompletedProcess(args, 0, "\n".join(rows) if args[0] == "ps" else f"Call graph {args[3]}", "")
    monkeypatch.setattr(ios_tour.subprocess, "run", run)
    phone = object.__new__(ios_tour.Phone)
    phone.trouble(tmp_path / "pro-16-stuck-042210")
    assert [a[3] for a in ran[1:]] == ["501", "502"] and all(a[:3] == ["sudo", "-n", "sample"] for a in ran[1:])
    assert {p.name: p.read_text(encoding="utf-8") for p in tmp_path.glob("*.txt")} == {
        "pro-16-stuck-042210.cpu.txt": "\n".join(rows) + "\n", "pro-16-stuck-042210.WebContent-501.txt": "Call graph 501", "pro-16-stuck-042210.App-502.txt": "Call graph 502"}
    monkeypatch.setattr(ios_tour.subprocess, "run", lambda args, **more: (_ for _ in ()).throw(subprocess.TimeoutExpired("ps", 60)))
    phone.trouble(tmp_path / "x")
    assert not list(tmp_path.glob("x*"))


def test_the_app_log_tells_the_time(tmp_path, monkeypatch):
    """앱의 기록에는 줄마다 때를 적고, 스크립트가 읽는 줄은 그대로 넘긴다"""
    real, seen = subprocess.Popen, []
    monkeypatch.setattr(ios_tour.subprocess, "Popen", lambda args, **more: real([sys.executable, "-c", "print('TOUR hello page 1/1 {}'); print('Loading')"], **more))
    phone = object.__new__(ios_tour.Phone)
    phone.udid, phone.running = "X", None
    phone.launch(seen.append, tmp_path / "console.txt")
    phone.running.wait(30)
    end = time.monotonic() + 10
    while len(seen) < 2 and time.monotonic() < end:
        time.sleep(0.02)
    assert seen == ["TOUR hello page 1/1 {}", "Loading"]
    assert re.fullmatch(r"\d\d:\d\d:\d\d TOUR hello page 1/1 \{\}\n\d\d:\d\d:\d\d Loading\n", (tmp_path / "console.txt").read_text(encoding="utf-8"))


def test_a_slow_picture_is_taken_again(tmp_path, monkeypatch):
    """시뮬레이터가 화면 찍기에 답하지 않으면 두 번까지 다시 한다"""
    phone, tries = object.__new__(ios_tour.Phone), []
    phone.udid = "X"
    monkeypatch.setattr(ios_tour.time, "sleep", lambda s: None)

    def slow(*args, wait):
        tries.append(args[-1])
        if len(tries) < 3:
            raise subprocess.TimeoutExpired("simctl", wait)
        return ""
    monkeypatch.setattr(ios_tour, "simctl", slow)
    phone.shot(tmp_path / "a.png")
    assert tries == [str(tmp_path / "a.png")] * 3
    monkeypatch.setattr(ios_tour, "simctl", lambda *a, wait: (_ for _ in ()).throw(subprocess.TimeoutExpired("simctl", wait)))
    with pytest.raises(subprocess.TimeoutExpired):
        phone.shot(tmp_path / "b.png")


def test_pictures_from_the_hand(tmp_path):
    """손이 찍은 그림은 차례에 들어간다. 못 찍었으면 그렇게 적는다"""
    tour = ios_tour.Tour(Still(), None, None, tmp_path / "out")
    made = tmp_path / "banner.png"
    made.write_bytes(b"png")
    tour.keep(made, "banner", "수업 알림")
    tour.keep(made, "banner", "수업 알림")
    assert (tmp_path / "out" / "pro-01-banner.png").read_bytes() == b"png" and not made.exists()
    assert tour.lines == ["   pro-01-banner.png  수업 알림", "   수업 알림: 손이 찍지 못함"]


def test_a_picture_the_mac_cannot_take_is_taken_by_the_hand(tmp_path):
    """맥의 simctl 이 그림 찍기에 끝내 답하지 않으면 손이 찍고 장면을 이어 간다(12/19 넷째: 처음 켜기가 그림 하나에 끊겨 뒤 장면이 다 안 됐다)"""
    class Stuck(Still):
        def shot(self, path: Path) -> None:
            raise subprocess.TimeoutExpired("simctl", 90)

    class Hand:
        room, ok = tmp_path / "room", True

        def do(self, what, names=None, **more):
            if self.ok:
                (self.room / more["shot"]).write_bytes(b"hand")
            return {"ok": self.ok}
    (tmp_path / "room").mkdir()
    (tmp_path / "room" / "snap.png").write_bytes(b"old")  # 앞에서 남은 그림은 쓰지 않는다
    hand = Hand()
    tour = ios_tour.Tour(Stuck(), None, hand, tmp_path / "out")
    assert tour.shot("dept-done", "학과와 학번을 고른 뒤", look=False).read_bytes() == b"hand"
    (tmp_path / "room" / "snap.png").write_bytes(b"old")
    hand.ok = False
    tour.shot("notice", "켤 때 뜨는 알림", look=False)
    assert tour.lines == ["   pro-01-dept-done.png  학과와 학번을 고른 뒤(맥이 못 찍어 손이 찍음)", "   켤 때 뜨는 알림: 맥도 손도 못 찍음"]


def test_korean_phone(tmp_path, monkeypatch):
    """앱을 깐 다음 폰을 끄고 설정 파일에 말을 적는다(다른 값은 그대로). 켜지면서 되돌렸으면 한 번 더 한다. 위젯을 놓은 바로 뒤에 눌러 본다"""
    monkeypatch.setattr(ios_tour, "DEVICES", tmp_path)
    phone, calls = object.__new__(ios_tour.Phone), []
    phone.udid = "X"
    path = tmp_path / "X" / "data" / "Library" / "Preferences" / ".GlobalPreferences.plist"

    def simctl(reset):
        def run(*args, **_):
            calls.append(args[0])
            if args[0] == "boot" and calls.count("boot") <= reset:  # 켜지며 맥의 말을 적는다
                path.write_bytes(plistlib.dumps({"AppleLanguages": ["en-US"], "Other": 1}, fmt=plistlib.FMT_BINARY))
            if args[0] == "spawn":
                raise subprocess.TimeoutExpired("simctl", 60)
            return ""
        return run
    monkeypatch.setattr(ios_tour, "simctl", simctl(0))
    phone.boot()  # 안내를 끄지 못해도 멈추지 않는다
    assert calls == ["boot", "bootstatus", "spawn"] and phone.language() == ""
    calls.clear()
    phone.speak_korean()
    assert calls == ["shutdown", "boot", "bootstatus"] and phone.language() == "ko-KR"
    calls.clear()
    monkeypatch.setattr(ios_tour, "simctl", simctl(1))
    phone.speak_korean()
    assert calls == ["shutdown", "boot", "bootstatus"] * 2
    assert plistlib.loads(path.read_bytes()) == {"AppleLanguages": ["ko-KR", "en-US"], "AppleLocale": "ko_KR", "Other": 1}
    assert not path.with_name("com.apple.Accessibility.plist").exists()  # 동작 줄이기로는 위젯을 놓을 때 홈 화면이 꺼지는 것을 못 막았다(12/18 다섯째)
    titles = [title for title, _ in ios_tour.KOREAN]
    assert titles.index("위젯 누르기") == titles.index("위젯 놓기") + 1


def test_an_app_that_did_not_go_in_is_put_again(tmp_path, monkeypatch):
    """앱이 깔리지 않으면 조금 뒤에 다시, 그래도 안 되면 폰을 껐다 켜고 다시 깐다"""
    phone, calls = object.__new__(ios_tour.Phone), []
    phone.udid, phone.running = "X", None
    monkeypatch.setattr(ios_tour.time, "sleep", lambda s: calls.append(s))

    def simctl(bad):
        def run(*args, **_):
            calls.append(args[0])
            if args[0] == "install" and calls.count("install") <= bad:
                raise ios_tour.Failed("simctl install: Failed to create promise.")
            return ""
        return run
    monkeypatch.setattr(ios_tour, "simctl", simctl(0))
    phone.install(tmp_path)
    assert calls == ["install"]
    calls.clear()
    monkeypatch.setattr(ios_tour, "simctl", simctl(2))
    phone.install(tmp_path)
    assert calls == ["install", 15, "install", 15, "shutdown", "boot", "bootstatus", "install"]
    calls.clear()
    monkeypatch.setattr(ios_tour, "simctl", simctl(3))
    with pytest.raises(ios_tour.Failed, match="promise"):
        phone.install(tmp_path)


def test_a_phone_that_does_not_turn_off_is_ended(monkeypatch):
    """끄기에 맥의 simctl 이 답하지 않으면 그 폰의 프로세스와 시뮬레이터 서비스를 끝내고 다음으로 간다(12/19 다섯째: 4분씩 두 번 안 꺼져서 둘러보기 전체가 끝났다)"""
    phone, calls, stuck = object.__new__(ios_tour.Phone), [], []
    phone.udid, phone.running = "X", None

    def simctl(*args, wait=120, check=True):
        calls.append(args[0])
        if args[0] == "shutdown" and stuck:
            raise subprocess.TimeoutExpired("simctl", wait)
        return ""
    monkeypatch.setattr(ios_tour, "simctl", simctl)
    monkeypatch.setattr(ios_tour.subprocess, "run", lambda command, **_: calls.append(" ".join(command)))
    monkeypatch.setattr(ios_tour, "rest", lambda seconds: calls.append(seconds))
    assert phone.close() is False and calls == ["shutdown"]
    calls.clear()
    stuck.append(True)
    assert phone.again() is True and phone.close() is True
    ended = ["shutdown", "pkill -9 -f X", "killall -9 com.apple.CoreSimulator.CoreSimulatorService", 5]
    assert calls == [*ended, "boot", "bootstatus", *ended]


class Walker:
    """한 일을 차례로 적는 가짜 폰"""
    short = "pro"

    def __init__(self, calls: list, korean: bool = False):
        self.calls, self.korean = calls, korean

    def language(self) -> str:
        return "ko-KR"

    def __getattr__(self, name: str):
        if name not in ("boot", "install", "speak_korean", "again", "close"):
            raise AttributeError(name)
        return lambda *a: self.calls.append(name)


class Sleepy:
    """starts 의 차례대로 켜지거나 안 켜지는 가짜 손"""

    def __init__(self, calls: list, starts: list[bool]):
        self.calls, self.starts, self.dead, self.why = calls, starts, False, "손 앱이 뜬 뒤 멈춤"

    def start(self, phone) -> bool:
        self.calls.append("hand")
        self.dead = False
        return self.starts.pop(0)

    def gone(self) -> bool:
        return self.dead

    def drop(self) -> None:
        self.calls.append("drop")

    def stop(self) -> None:
        self.calls.append("stop")


AGAIN = ["again", "open", "hand"]


@pytest.mark.parametrize("starts, seen, said", [([True], ["hand", "밖"], "손: 준비됨"), ([False, True], ["hand", *AGAIN, "밖"], "손: 준비됨"),
                                                ([False, False, True], ["hand", *AGAIN, *AGAIN, "밖"], "손: 준비됨"),
                                                ([False] * 3, ["hand", *AGAIN, *AGAIN], "손: 안 켜짐(손 앱이 뜬 뒤 멈춤. 기록은 hand.txt)")])
def test_a_hand_that_did_not_wake_is_started_again(tmp_path, monkeypatch, starts, seen, said):
    """손이 켜지지 않으면 폰을 껐다 켜고 앱을 다시 연 다음 다시 켠다. 12/18 일곱째에 두 폰이 두 번째도 안 켜져서 두 번까지 한다"""
    calls = []
    tour = ios_tour.Tour(Walker(calls), None, Sleepy(calls, list(starts)), tmp_path / "out")
    monkeypatch.setattr(ios_tour, "INSIDE", ())
    monkeypatch.setattr(ios_tour, "REPORTS", tmp_path)
    monkeypatch.setattr(tour, "open", lambda wait=60: calls.append("open"))
    monkeypatch.setattr(tour, "scene", lambda title, run, cut=False: calls.append(title))
    assert ios_tour.visit(tour, tmp_path, (("밖", None),), cut=False) is True
    assert calls == ["boot", "install", "open", *seen, "stop", "stop", "close"] and said in tour.lines
    assert tour.lines.count("손이 켜지지 않아(손 앱이 뜬 뒤 멈춤) 폰을 껐다 켬") == starts.count(False) - (not starts[-1])


def test_a_hand_that_died_is_started_again_before_the_next_scene(tmp_path, monkeypatch):
    """위젯을 놓다 홈 화면이 꺼지면 손이 죽는다(12/18 셋째). 다음 장면 전에 다시 켜서 남은 장면을 손 없이 돌지 않는다"""
    calls = []
    hand = Sleepy(calls, [True, True])
    tour = ios_tour.Tour(Walker(calls), None, hand, tmp_path / "out")
    monkeypatch.setattr(ios_tour, "INSIDE", ())
    monkeypatch.setattr(ios_tour, "REPORTS", tmp_path)
    monkeypatch.setattr(tour, "open", lambda wait=60: calls.append("open"))

    def scene(title, run, cut=False):
        calls.append(title)
        hand.dead = title == "위젯 놓기"
    monkeypatch.setattr(tour, "scene", scene)
    assert ios_tour.visit(tour, tmp_path, (("위젯 놓기", None), ("위젯 누르기", None)), cut=False) is True
    assert calls == ["boot", "install", "open", "hand", "위젯 놓기", "drop", "hand", "위젯 누르기", "stop", "stop", "close"]
    assert "손이 멈춰서 다시 켬: 준비됨" in tour.lines


@pytest.mark.parametrize("closing, said", [(True, "폰이 꺼지지 않아 시뮬레이터를 끝냄"),
                                           (subprocess.TimeoutExpired("simctl", 240), "폰을 끄지 못함: Command 'simctl' timed out after 240 seconds")])
def test_a_phone_that_does_not_turn_off_does_not_end_the_tour(tmp_path, monkeypatch, closing, said):
    """폰이 꺼지지 않아도 그 폰에서 그치고 까닭을 남긴다(12/19 다섯째: 끄다 난 시간 초과로 둘러보기 전체가 끝나 다른 두 폰을 못 봤다). 손이 도는 동안 맥이 바빴던 것도 적는다"""
    calls = []

    class Stubborn(Walker):
        def again(self):
            calls.append("again")
            return True

        def close(self):
            calls.append("close")
            if isinstance(closing, Exception):
                raise closing
            return closing
    tour = ios_tour.Tour(Stubborn(calls), None, Sleepy(calls, [False, True]), tmp_path / "out")
    monkeypatch.setattr(ios_tour, "INSIDE", ())
    monkeypatch.setattr(ios_tour, "REPORTS", tmp_path)
    monkeypatch.setattr(ios_tour, "busy", lambda path: calls.append(path.name))
    monkeypatch.setattr(tour, "open", lambda wait=60: calls.append("open"))
    monkeypatch.setattr(tour, "scene", lambda title, run, cut=False: calls.append(title))
    assert ios_tour.visit(tour, tmp_path, (("밖", None),), cut=False) is True
    assert calls == ["boot", "install", "open", "hand", "again", "open", "hand", "밖", "pro-cpu-hand.txt", "stop", "stop", "close"]
    assert "   폰이 꺼지지 않아 시뮬레이터를 끝내고 켬" in tour.lines and tour.lines[-1] == said


def test_a_busy_app_is_waited_for(tmp_path, monkeypatch):
    """앱이 바빠 1~2분 멈춰도(인텔 맥 12/18 셋째: 학번 고르기 93초) 안 된 것으로 치지 않고 기다린다. 일찍 답하면 바로 돌아온다"""
    tour, asked = ios_tour.Tour(Still(), ios_tour.Page(tmp_path / "room" / "job.js"), None, tmp_path / "out"), []
    monkeypatch.setattr(tour.page, "ask", lambda code, wait=20: asked.append(wait))
    tour.js("return T.name();")
    tour.js("return 1;", 150)
    assert asked == [ios_tour.BUSY, 150] and ios_tour.BUSY * 2 > 93
    page, heard = ios_tour.Page(tmp_path / "room2" / "job.js"), []  # 일을 받는 것부터 늦어도 기다린다(작은 폰 12/18 넷째: 34초 뒤에 받았다)
    monkeypatch.setattr(page, "hear", lambda kinds, name, wait: heard.append((kinds[0], wait)) or (kinds[0], 1))
    assert page.ask("return 1;", ios_tour.BUSY) == 1 and page.ask("return 1;", 5) == 1
    assert heard == [("got", ios_tour.BUSY), ("done", ios_tour.BUSY), ("got", 5), ("done", 5)]


def test_the_keyboard_scene_stops_where_there_is_no_box(tmp_path, monkeypatch):
    """누를 칸이 없으면 그 까닭으로 멈춘다(처음 안내에 머문 작은 폰에서 'NoneType' 오류로 끝났다, 12/18 넷째)"""
    tour = ios_tour.Tour(Still(), None, None, tmp_path / "out")
    monkeypatch.setattr(tour, "open", lambda wait=60: None)
    monkeypatch.setattr(tour, "js", lambda code, wait=20: None)
    with pytest.raises(ios_tour.Failed, match="누를 것이 없다: #q"):
        ios_tour.keyboard(tour)


def test_a_late_photos_question_is_waited_for(tmp_path, monkeypatch):
    """사진 권한 창은 늦게 뜰 때가 있어서(큰 폰 12/18 넷째) 뜰 때까지 기다린 다음에 찍고 누른다"""
    monkeypatch.setattr(ios_tour, "rest", lambda s: None)
    tour, did = ios_tour.Tour(Still(), None, None, tmp_path / "out"), []
    for name in ("open", "tab", "click", "tree", "js"):
        monkeypatch.setattr(tour, name, lambda *a, **k: True)
    monkeypatch.setattr(tour, "shot", lambda slug, *a, **k: did.append(slug))
    monkeypatch.setattr(tour, "tap", lambda names, **k: did.append((names[0], k.get("do", "tap"), k.get("wait"))) or {"ok": True})
    ios_tour.share_out(tour)
    at = did.index("photos-ask")
    assert did[at - 1:at + 2] == [("Allow", "find", 20), "photos-ask", ("Allow", "tap", 5)]


def test_the_saved_image_is_picked_again(tmp_path, monkeypatch):
    """이미지로 추가(update257): 파일 선택은 열었다 닫고, 사진 보관함에서는 오늘 찍힌 것부터 고른다. 시간표가 안 들어오면 화면의 말을 까닭으로 적는다"""
    monkeypatch.setattr(ios_tour, "rest", lambda s: None)
    tour, did = ios_tour.Tour(Still(), None, None, tmp_path / "out"), []
    for name in ("open", "tab", "click", "tree", "shot"):
        monkeypatch.setattr(tour, name, lambda *a, **k: True)
    monkeypatch.setattr(tour, "tap", lambda names, **k: did.append((names, k.get("kind"))) or {"ok": True})

    def play(*answers):
        said = iter(answers)
        monkeypatch.setattr(tour, "js", lambda code, wait=20: next(said))
        did.clear()
        ios_tour.pick(tour)
    play(True, 1, [2, ""])
    assert [names[0] for names, _ in did[:3]] == ["파일 선택", "Cancel", "사진 보관함"]
    assert did[3][1] == "image" and f"{ios_tour.datetime.now().month}월 " in did[3][0][1] and did[3][0][2:] == ["Photo", "사진"]
    with pytest.raises(ios_tour.Failed, match="시간표 정보가 없는 이미지예요"):
        play(True, 1, [1, "시간표 정보가 없는 이미지예요"])
    with pytest.raises(ios_tour.Failed, match="아무 말도 없음"):
        play(True, 1, [1, ""])
    with pytest.raises(ios_tour.Failed, match="맡지 않는다"):
        play(False)
    titles = [title for title, _ in ios_tour.OUTSIDE]
    assert titles.index("이미지로 추가") == titles.index("공유 창") + 1  # 공유 창 장면이 사진에 저장한 것을 고른다


def test_two_photos_come_back_small(tmp_path, monkeypatch):
    """여러 장 고르기: 의견 보내기의 이미지 칸으로 줄인 JPEG 둘이 들어오고 둘 다 화면에 나와야 한다. 한 장만 오거나 줄지 않았거나 못 여는 것이면 까닭에 적는다"""
    monkeypatch.setattr(ios_tour, "rest", lambda s: None)
    tour, did = ios_tour.Tour(Still(), None, None, tmp_path / "out"), []
    for name in ("open", "tree", "shot"):
        monkeypatch.setattr(tour, name, lambda *a, **k: True)
    monkeypatch.setattr(tour, "tap", lambda names, **k: did.append((names[0], k.get("index"))) or {"ok": True})
    monkeypatch.setattr(tour, "click", lambda sel, *a, **k: did.append((sel.split("=")[-1].strip("]"), None)) or True)

    def play(got, shown=([800, 1067], [700, 1517])):
        said = iter((True, got, shown))
        monkeypatch.setattr(tour, "js", lambda code, wait=20: next(said))
        ios_tour.pick_many(tour)
    one = ["image-1.jpg", "image/jpeg", 900_000, 1732, 2309]
    two = [one, ["image-2.jpg", "image/jpeg", 300_000, 1080, 2340]]
    play(two)
    assert did == [("info", None), ("feedback", None), ("#fb-add", None), ("Photo", 0), ("Photo", 1), ("Add", None)]
    for less in ([], [[800, 1067]], [[800, 1067], [0, 0]]):
        with pytest.raises(ios_tour.Failed, match="화면에 나오지"):
            play(two, less)
    index = (ROOT / "web" / "index.html").read_text(encoding="utf-8")
    assert all(f'id="{i}"' in index for i in ("fb-add", "fb-file", "fb-imgs"))
    for wrong in (None, [one], [one, ["image-2.jpg", "image/jpeg", 0, None, None]], [one, ["image-2.png", "image/png", 9, 10, 10]], [one, ["image-2.jpg", "image/jpeg", 9, 4032, 3024]]):
        with pytest.raises(ios_tour.Failed, match="줄인 두 장"):
            play(wrong)


def test_wiped_records_come_back(tmp_path, monkeypatch):
    """지워진 기록(update265): 시간표의 수와 표시가 켜 둔 채로도, 껐다 켜도 그대로여야 하고, 껐다 켠 뒤에는 화면이 한 번 새로 열렸어야 한다"""
    monkeypatch.setattr(ios_tour, "rest", lambda s: None)
    tour, opened = ios_tour.Tour(Still(), None, None, tmp_path / "out"), []
    monkeypatch.setattr(tour, "open", lambda *a: opened.append(1))
    monkeypatch.setattr(tour, "shot", lambda *a, **k: None)

    def play(had, back, again):
        said = iter((had, True, back, True, again))
        monkeypatch.setattr(tour, "js", lambda code, wait=20: next(said))
        ios_tour.wiped(tour)
    play([2, "1"], [2, "1"], [2, "1", "1"])
    assert len(opened) == 2
    for had, back, again, why in (([0, "1"], [0, "1"], [0, "1", "1"], "비워 볼"), ([2, None], [2, None], [2, None, "1"], "비워 볼"), ([2, "1"], [0, None], [2, "1", "1"], "켜 둔 동안"),
                                  ([2, "1"], [2, "1"], [0, "1", None], "지워진 채"), ([2, "1"], [2, "1"], [2, "1", None], "지워진 채")):
        with pytest.raises(ios_tour.Failed, match=why):
            play(had, back, again)
    assert "ttw-kept" in (ROOT / "app" / "src" / "native.js").read_text(encoding="utf-8")


def test_korean_goes_in_after_the_app(tmp_path, monkeypatch):
    calls = []
    tour = ios_tour.Tour(Walker(calls, korean=True), None, Sleepy(calls, []), tmp_path / "out")
    monkeypatch.setattr(ios_tour, "INSIDE", ())
    monkeypatch.setattr(ios_tour, "REPORTS", tmp_path)
    monkeypatch.setattr(tour, "open", lambda wait=60: calls.append("open"))
    assert ios_tour.visit(tour, tmp_path, (), cut=False) is True
    assert calls == ["boot", "install", "speak_korean", "open", "stop", "close"] and "폰의 말: ko-KR" in tour.lines


def test_a_phone_that_did_not_wake_is_seen_last(tmp_path, monkeypatch):
    """열리지 않은 폰은 다른 폰을 본 뒤 새 폰으로 한 번 더 켠다. 그래도 안 되면 거기서 그친다"""
    screens = tmp_path / "Build" / "Products" / "Debug-iphonesimulator" / "App.app" / "public" / "js"
    screens.mkdir(parents=True)
    (screens / "tour.js").write_text("", encoding="utf-8")
    summary = tmp_path / "summary.md"
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(summary))
    monkeypatch.setattr(ios_tour, "ROOM", tmp_path / "room")
    monkeypatch.setattr(ios_tour.subprocess, "run", lambda *a, **_: None)
    monkeypatch.setattr(ios_tour, "simctl", lambda *a, **_: "{}")
    monkeypatch.setattr(ios_tour, "pick_phones", lambda _: ("iOS-26-5", [("pro", "프로", "p"), ("se", "작은 폰", "s"), ("max", "큰 폰", "m")]))
    monkeypatch.setattr(ios_tour, "Phone", lambda short, *_, korean=False: (short, korean))

    def walk(asleep):
        seen = []

        def visit(tour, app, outside, cut, first):
            seen.append((tour.phone, len(outside), cut, first))
            opened = len(seen) not in asleep
            tour.results += [("장면", True)] * opened
            return opened
        monkeypatch.setattr(ios_tour, "visit", visit)
        summary.unlink(missing_ok=True)
        code = ios_tour.run(tmp_path, tmp_path / "shots")
        return code, seen, summary.read_text(encoding="utf-8").splitlines()[2:]
    inside = len(ios_tour.INSIDE)
    pro, se, large = (("pro", False), len(ios_tour.OUTSIDE), True, inside), (("se", False), 1, False, inside), (("max", True), len(ios_tour.KOREAN), False, 2)
    late = "프로: 열리지 않아 맨 뒤에 한 번 더"
    fine = ["작은 폰: 장면 1/1, 오류 0개", "큰 폰: 장면 1/1, 오류 0개"]
    assert walk(()) == (0, [pro, se, large], ["프로: 장면 1/1, 오류 0개", *fine])
    assert walk((1,)) == (0, [pro, se, large, pro], [late, *fine, "프로: 장면 1/1, 오류 0개"])
    assert walk((1, 4)) == (0, [pro, se, large, pro], [late, *fine, "프로: 장면 0/0, 오류 0개"])
    assert walk(range(1, 7))[0] == 1

    def made(short, *_, korean=False):  # 앞 폰이 시뮬레이터를 망가뜨려 폰을 만들지 못해도 다음 폰과 요약은 남긴다(12/19 다섯째)
        if short == "se":
            raise ios_tour.Failed("simctl create: 답이 없다")
        return short, korean
    monkeypatch.setattr(ios_tour, "Phone", made)
    assert walk(()) == (0, [pro, large], ["프로: 장면 1/1, 오류 0개", "작은 폰: 폰을 만들지 못함(simctl create: 답이 없다)", fine[1]])


def test_a_hand_without_an_answer_is_put_away(tmp_path, monkeypatch):
    """켜지지 않은 손의 명령을 남겨 두지 않는다(다음에 켜는 손과 겹친다). 켜지면 남겨 둔다"""
    script = tmp_path / "hand.py"
    script.write_text("import sys, time\nopen(sys.argv[1], 'w').close() if len(sys.argv) > 1 else None\ntime.sleep(60)\n", encoding="utf-8")
    room, made = tmp_path / "room", []
    real = subprocess.Popen

    def popen(ready):
        def run(args, **more):
            assert args[0] == "xcodebuild" and more["env"]["TEST_RUNNER_HAND"] == str(room)
            made.append(real([sys.executable, str(script), *([str(room / "ready.json")] if ready else [])], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL))
            return made[-1]
        return run
    hand, phone = ios_tour.Hand(room, tmp_path, tmp_path / "hand.txt"), Still()
    phone.udid = "X"
    monkeypatch.setattr(ios_tour.subprocess, "Popen", popen(False))
    assert hand.start(phone, wait=1) is False and hand.process is None and made[0].poll() is not None
    monkeypatch.setattr(ios_tour.subprocess, "Popen", popen(True))
    done = b"Test Case '-[Hand.HandTests testHand]' failed (561.097 seconds).\n"
    (tmp_path / "hand.txt").write_bytes(done)  # 앞에 죽은 손이 남긴 줄은 새 손과 상관없다
    try:
        assert hand.start(phone, wait=30) is True and hand.process is made[1] and made[1].poll() is None
        assert not hand.gone()
        with (tmp_path / "hand.txt").open("ab") as f:  # 홈 화면이 꺼지면 시험이 실패로 끝나고 xcodebuild 만 남는다(12/18 셋째)
            f.write(b"    t =   512.91s Unable to monitor animations\n" + done)
        assert hand.gone() and made[1].poll() is None
    finally:
        hand.drop()
    assert made[1].poll() is not None and hand.process is None and hand.gone()


@pytest.mark.parametrize("says, stays, why", [("Hand-Runner[1:2] [Default] Running tests...", True, "손 앱이 뜬 뒤 멈춤"), ("", True, "손 앱이 뜨지 않음"),
                                              ("xcodebuild: error: Unable to find a device matching the provided destination specifier:", False, "시뮬레이터를 못 찾음"),
                                              ("** BUILD FAILED **", False, "xcodebuild 가 끝남")])
def test_a_hand_that_stalls_is_given_up_early(tmp_path, monkeypatch, says, stays, why):
    """손 앱이 뜬 뒤 시험이 시작되지 않으면 끝까지 기다리지 않는다(12/18 일곱째: 8분 동안 그대로). 안 켜진 까닭을 남기고, 시뮬레이터를 찾는 한도는 30초(기본)보다 늘린다"""
    script = tmp_path / "hand.py"
    script.write_text(f"import time\nprint({says!r}, flush=True)\ntime.sleep(60 if {stays} else 0)\n", encoding="utf-8")
    real, made = subprocess.Popen, []

    def popen(args, **more):
        assert args[args.index("-destination-timeout") + 1] == str(60 * ios_tour.SLOW)
        made.append(real([sys.executable, str(script)], stdout=more["stdout"], stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL))
        return made[-1]
    monkeypatch.setattr(ios_tour.subprocess, "Popen", popen)
    hand, phone = ios_tour.Hand(tmp_path / "room", tmp_path, tmp_path / "hand.txt"), Still()
    phone.udid = "X"
    began = time.monotonic()
    assert hand.start(phone, wait=20 if says else 2, stall=1) is False and hand.why == why
    assert hand.process is None and made[0].poll() is not None and time.monotonic() - began < 15


def test_a_hand_whose_test_began_is_given_more_time(tmp_path, monkeypatch):
    """손의 시험이 시작됐으면 한도가 지나도 ready.json 을 late 초 더 기다린다(12/19 다섯째: 시험이 막 시작된 손을 껐다). 그래도 안 되면 그 까닭을 남긴다"""
    room, script = tmp_path / "room", tmp_path / "hand.py"
    script.write_text("import sys, time\nprint('Hand-Runner[1:2] [Default] Running tests...', flush=True)\nprint(\"Test Case '-[Hand.HandTests testHand]' started.\", flush=True)\n"
                      "time.sleep(3)\nopen(sys.argv[1], 'w').close() if len(sys.argv) > 1 else None\ntime.sleep(60)\n", encoding="utf-8")
    real, made = subprocess.Popen, []

    def popen(ready):
        def run(args, **more):
            made.append(real([sys.executable, str(script), *([str(room / "ready.json")] if ready else [])], stdout=more["stdout"], stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL))
            while b"started." not in hand.said() and made[-1].poll() is None:  # 바쁜 PC 에서는 파이썬이 뜨는 데만 2초가 넘는다. 한도(wait)는 시험이 시작된 때부터 잰다
                time.sleep(0.05)
            return made[-1]
        return run
    hand, phone = ios_tour.Hand(room, tmp_path, tmp_path / "hand.txt"), Still()
    phone.udid = "X"
    monkeypatch.setattr(ios_tour.subprocess, "Popen", popen(True))
    try:
        assert hand.start(phone, wait=2, stall=1, late=10) is True
    finally:
        hand.drop()
    monkeypatch.setattr(ios_tour.subprocess, "Popen", popen(False))
    began = time.monotonic()
    assert hand.start(phone, wait=2, stall=1, late=3) is False and hand.why == "시험이 시작된 뒤 멈춤"
    assert 3 <= time.monotonic() - began < 15 and hand.process is None and made[1].poll() is not None


class Finger:
    """시키는 일을 적어 두고 정해 둔 대로 답하는 가짜 손"""

    def __init__(self, room: Path, front: list[bool], banner: bool = True):
        self.room, self.fronts, self.banner, self.asked = room, front, banner, []

    def gone(self) -> bool:
        return False

    def do(self, what: str, names=None, **more) -> dict:
        self.asked.append(what)
        if what == "state":
            return {"ok": True, "front": self.fronts.pop(0)}
        if what in ("tap", "find"):
            if "shot" in more:
                (self.room / more["shot"]).write_bytes(b"png")
            return {"ok": self.banner, "label": "TT WIZARD, now, 생명과학 1, 10:18 출발, 8분, 26동 104호까지", "frame": [8, 60, 386, 66]}
        return {"ok": True}


class Clock(datetime):
    """정해 둔 때를 내는 시계. 잠들면 그만큼 간다"""
    at = datetime(2026, 12, 18, 23, 50, 30)
    slept: list = []

    @classmethod
    def now(cls, tz=None):
        return Clock.at

    @staticmethod
    def sleep(seconds: float) -> None:
        Clock.slept.append(seconds)
        Clock.at += timedelta(seconds=seconds)


def test_alerts_wait_for_midnight(tmp_path, monkeypatch):
    """11분 뒤의 수업이 자정을 넘으면 앱이 버린다(12/19 첫째: 23시 15분에 걸어 알림이 안 왔다). 그때는 자정이 지나기를 기다렸다가 건다"""
    monkeypatch.setattr(ios_tour, "datetime", Clock)
    monkeypatch.setattr(ios_tour.time, "sleep", Clock.sleep)
    tour = ios_tour.Tour(Still(), None, None, tmp_path / "out")
    sent = []
    monkeypatch.setattr(tour, "tab", lambda name: None)
    monkeypatch.setattr(tour, "js", lambda code, wait=20: sent.append(code) or (["k-1", "생명과학 1"] if "data-item" in code else [True, {}]))
    for at, slept, due in ((datetime(2026, 12, 18, 23, 15, 51), [], datetime(2026, 12, 18, 23, 18, 51)),
                           (datetime(2026, 12, 18, 23, 50, 30), [580], datetime(2026, 12, 19, 0, 3, 10))):
        Clock.at, Clock.slept, tour.launched = at, [], at.timestamp()
        ios_tour.arm(tour)
        assert Clock.slept == slept and tour.due == due and tour.armed == tour.launched
        data = json.loads(re.search(r"updateWidgets\((.*?)\); const s", sent[-1]).group(1))
        first = data["terms"][0]["days"][due.weekday()][0]
        assert first["start"] - first["walk"] == due.hour * 60 + due.minute and first["end"] <= 24 * 60 and first["k"] == "k-1"


def test_widget_data_is_sent_again_after_the_app_reopened(tmp_path, monkeypatch):
    """알림 걸기 뒤에 앱을 다시 열면 앱이 제 시간표를 위젯에 넘긴다(12/19 첫째). 위젯을 놓기 전에 지어낸 수업을 다시 넘기고, 띠가 손을 가리지 않게 수업 알림은 끈다"""
    tour = ios_tour.Tour(Still(), None, None, tmp_path / "out")
    sent = []
    monkeypatch.setattr(tour, "tab", lambda name: None)
    monkeypatch.setattr(tour, "js", lambda code, wait=20: sent.append(code) or (["k-1", "생명과학 1"] if "data-item" in code else [True, False]))
    tour.launched = tour.armed = 5.0
    ios_tour.refill(tour)
    assert sent == []  # 건 뒤로 그대로인 앱
    for launched, armed in ((9.0, 5.0), (3.0, None)):  # 다시 연 앱, 걸지 못한 앱
        tour.launched, tour.armed = launched, armed
        sent.clear()
        ios_tour.refill(tour)
        code = sent[-1]
        assert code.index("classOn: false") < code.index("updateWidgets") and '"k": "k-1"' in code and tour.armed == launched
    sent.clear()
    ios_tour.refill(tour)
    assert sent == []


@pytest.mark.parametrize("front, how", [([True], None), ([False, True, True], "tap"), ([False, False, False, True, True], "point"), ([False] * 5, "")])
def test_tapped_alert_must_open_the_app(tmp_path, monkeypatch, front, how):
    """알림을 누른 뒤 앱이 앞에 있는지 본다. 띠에서 안 되면 알림 센터에서 이름으로, 그다음 자리로 누르고, 다 안 되면 장면이 안 된 것이다"""
    monkeypatch.setattr(ios_tour.time, "sleep", lambda s: None)
    tour = ios_tour.Tour(Still(), None, Finger(tmp_path, front), tmp_path / "out")
    monkeypatch.setattr(tour, "js", lambda code, wait=20: "item-sheet" if code == "return T.name();" else {"name": "item-sheet", "size": 0, "view": 0, "inset": 0, "theme": "", "flaws": []})
    if how == "":
        with pytest.raises(ios_tour.Failed, match="앱이 열리지 않는다.앱이 꺼져 있다"):
            ios_tour.banner(tour)
    else:
        ios_tour.banner(tour)
    shots = [p.name.split("-", 2)[2] for p in sorted((tmp_path / "out").glob("*.png"))]
    centre = ["center-tap.png", "center-point.png"]
    assert shots == {None: ["banner.png", "banner-open.png"], "tap": ["banner.png", "banner-missed.png", centre[0], "center-open.png"],
                     "point": ["banner.png", "banner-missed.png", *centre, "center-open.png"], "": ["banner.png", "banner-missed.png", *centre]}[how]
    assert tour.hand.asked[-1] == ("home" if how == "" else "state")


def test_a_banner_gone_before_the_tap_is_looked_for_in_the_center(tmp_path, monkeypatch):
    """띠가 누르기 전에 올라가면(12/19 둘째의 17 Pro) 손은 죽지 않고 '사라졌다'고 답한다. 그러면 더 기다리지 않고 알림 센터에서 찾는다. 꺼진 앱에서는 그렇게 적고 안 된 것이다"""
    monkeypatch.setattr(ios_tour.time, "sleep", lambda s: None)
    finger = Finger(tmp_path, [True, True])
    real, taps = finger.do, []

    def do(what, names=None, **more):
        if what == "tap" and "shot" in more:
            taps.append(more["shot"])
            return {"ok": False, "why": "사라졌다"}
        return real(what, names, **more)
    monkeypatch.setattr(finger, "do", do)
    tour = ios_tour.Tour(Still(), None, finger, tmp_path / "out")
    monkeypatch.setattr(tour, "js", lambda code, wait=20: "item-sheet" if code == "return T.name();" else {"name": "item-sheet", "size": 0, "view": 0, "inset": 0, "theme": "", "flaws": []})
    ios_tour.banner(tour)
    assert taps == ["banner.png"] and any(line.startswith("      띠가 왔는데 누르기 전에 올라감 ") for line in tour.lines)
    assert [p.name.split("-", 2)[2] for p in sorted((tmp_path / "out").glob("*.png"))] == ["center-tap.png", "center-open.png"]

    class Gone(Still):
        leave = staticmethod(lambda: None)
    late = ios_tour.Tour(Gone(), None, finger, tmp_path / "late")
    finger.fronts = [False]
    monkeypatch.setattr(late, "open", lambda wait=60: None)
    monkeypatch.setattr(ios_tour, "arm", lambda t: None)
    with pytest.raises(ios_tour.Failed, match="앱이 꺼진 동안 온 알림의 띠가 누르기 전에 올라갔다"):
        ios_tour.cold(late)


def test_a_hand_that_died_waiting_for_the_banner_is_started_again(tmp_path, monkeypatch):
    """띠를 기다리다 손이 죽으면 그 장면 안에서 다시 켜고 마저 기다린다(12/19 둘째: 죽은 손에 남은 시간을 다 쓰고 알림 센터도 못 열었다). 못 켜면 그만 기다린다"""
    monkeypatch.setattr(ios_tour.time, "sleep", lambda s: None)

    class Dying:
        room, why = tmp_path, "손 앱이 뜨지 않음"

        def __init__(self, starts: list[bool]):
            self.starts, self.calls, self.dead = starts, [], False

        def do(self, what, names=None, **more):
            self.calls.append(what)
            if len(self.calls) == 1:
                self.dead = True
                return {"ok": False, "why": "손이 멈췄다"}
            (self.room / more["shot"]).write_bytes(b"png")
            return {"ok": True, "label": "TT WIZARD, now, 생명과학 1, 10:18 출발, 8분, 26동 104호까지", "frame": [8, 60, 386, 66]}

        def gone(self) -> bool:
            return self.dead

        def drop(self) -> None:
            self.calls.append("drop")

        def start(self, phone) -> bool:
            self.calls.append("start")
            self.dead = not self.starts[0]
            return self.starts.pop(0)
    for starts, caught, calls in (([True], True, ["tap", "drop", "start", "tap"]), ([False], False, ["tap", "drop", "start"])):
        hand = Dying(starts)
        tour = ios_tour.Tour(Still(), None, hand, tmp_path / f"out{caught}")
        tour.due = datetime.now()
        assert ios_tour.catch(tour) is caught and hand.calls == calls
        assert "      손이 멈춰서 다시 켬: " + ("준비됨" if caught else "안 켜짐(손 앱이 뜨지 않음)") in tour.lines


def test_a_hand_whose_test_ended_is_not_waited_for(tmp_path):
    """손의 시험이 떨어져 끝나면 xcodebuild 가 몇 분 남아 있어도 답을 기다리지 않고 치운다(12/19 둘째: 남은 일마다 2분씩 기다렸다). 살아 있는 손의 답은 기다린다"""
    hand = ios_tour.Hand(tmp_path / "room", tmp_path, tmp_path / "hand.txt")
    hand.room.mkdir()
    made = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"], stdin=subprocess.DEVNULL)
    hand.process = made
    try:
        (tmp_path / "hand.txt").write_bytes(b"Test Case '-[Hand.HandTests testHand]' started.\n")

        def answer():  # 진짜 손(Hand.swift)도 다 쓴 파일을 한 번에 놓는다: 바로 쓰면 바쁜 PC 에서 아직 빈 파일을 읽는다
            (hand.room / "1.new").write_text('{"ok": true}', encoding="utf-8")
            (hand.room / "1.new").replace(hand.room / "1.out.json")
        threading.Timer(0.5, answer).start()
        assert hand.do("find", ["A"]) == {"ok": True}
        with (tmp_path / "hand.txt").open("ab") as f:
            f.write(b"Test Case '-[Hand.HandTests testHand]' failed (997.055 seconds).\n")
        began = time.monotonic()
        assert hand.do("tap", ["A"]) == {"ok": False, "why": "손이 멈췄다"}
        assert time.monotonic() - began < 10 and hand.process is None and made.poll() is not None
        assert hand.do("tap", ["A"]) == {"ok": False, "why": "손이 없다"}
    finally:
        made.kill()
        made.wait(10)


def test_crash_records_are_kept(tmp_path, monkeypatch):
    """도는 동안 앱이나 위젯, 홈 화면이 꺼졌으면 맥이 적은 기록을 그림 옆에 둔다"""
    (tmp_path / "reports").mkdir()
    monkeypatch.setattr(ios_tour, "REPORTS", tmp_path / "reports")
    assert ios_tour.crashes(tmp_path, "pro", 0) == []
    for name in ("App-2026-12-17-212403.ips", "Widgets-2026-12-17-212501.ips", "AppleSpell-2026-12-17-1.ips", "Hand-Runner-2026.ips", "SpringBoard-2026-12-18-072613.ips"):
        (tmp_path / "reports" / name).write_text("기록", encoding="utf-8")
    assert ios_tour.crashes(tmp_path, "pro", 0) == ["App-2026-12-17-212403.ips", "SpringBoard-2026-12-18-072613.ips", "Widgets-2026-12-17-212501.ips"]
    assert (tmp_path / "pro-App-2026-12-17-212403.ips").exists()
    assert ios_tour.crashes(tmp_path, "se", time.time() + 60) == []  # 앞 폰에서 꺼진 것은 다시 세지 않는다


def test_hosts_are_touched_only_on_the_runner(monkeypatch):
    """사이트를 막는 것은 Actions 의 실행기에서만(내 PC 의 hosts 를 고치지 않는다)"""
    monkeypatch.delenv("GITHUB_ACTIONS", raising=False)
    monkeypatch.setattr(ios_tour.subprocess, "run", lambda *a, **k: pytest.fail("명령을 돌렸다"))
    with pytest.raises(ios_tour.Failed):
        ios_tour.hosts(True)


def test_hand_project():
    """화면 밖을 누르는 손: UI 시험 대상 하나, 파일 하나. 스크립트가 시키는 일과 이름이 같다"""
    objects = pbx((HAND / "Hand.xcodeproj" / "project.pbxproj").read_text(encoding="utf-8"))["objects"]
    target = next((i, o) for i, o in objects.items() if o["isa"] == "PBXNativeTarget")
    assert target[1]["productType"] == "com.apple.product-type.bundle.ui-testing" and sum(o["isa"] == "PBXNativeTarget" for o in objects.values()) == 1
    sources = next(o for o in objects.values() if o["isa"] == "PBXSourcesBuildPhase")
    assert [objects[objects[f]["fileRef"]]["path"] for f in sources["files"]] == ["Hand.swift"] == [p.name for p in HAND.glob("*.swift")]
    scheme = ET.parse(HAND / "Hand.xcodeproj" / "xcshareddata" / "xcschemes" / "Hand.xcscheme")
    assert {e.get("BlueprintIdentifier") for e in scheme.iter("BuildableReference")} == {target[0]}
    assert scheme.find("TestAction").get("systemAttachmentLifetime") == "keepNever"  # 손이 도는 동안 XCTest 가 화면을 저절로 담지 않게(12/19: 손을 켤 때마다 VTEncoderXPCService 가 CPU 150%)
    raw = (HAND / "Hand.swift").read_text(encoding="utf-8")
    assert "try? found.snapshot()" in raw and "seen.frame.midX" in raw and '"사라졌다"' in raw  # 사라지는 띠는 그때의 모습으로 읽고 그 자리를 누른다(12/19 둘째)
    code, texts = swift(raw)
    assert raw.endswith("}\n") and "\t" not in raw and all(code.count(a) == code.count(b) for a, b in ("()", "[]", "{}"))
    script = (ROOT / "scripts" / "ios_tour.py").read_text(encoding="utf-8")
    can = {name for names in re.findall(r"case ((?:\"\w+\"(?:, )?)+):", raw) for name in re.findall(r"\w+", names)}
    asked = set(re.findall(r'hand\.do\("(\w+)"', script)) | set(re.findall(r'"do": "(\w+)"', script)) | {"tap"}
    assert asked <= can | {"stop"} and "stop" in texts
    kinds = set(re.findall(r'"(\w+)": \.\w+', raw))
    assert set(re.findall(r'kind="(\w+)"', script)) <= kinds and '"HAND"' in raw and "TEST_RUNNER_HAND" in script


def test_tour_workflow():
    """열쇠 없이, 그림과 기록만 올린다. 앱은 올릴 때와 같이 지도를 빼고 짓고, 조각은 동기화한 다음 짓기 전에 넣는다"""
    flow = FLOW.read_text(encoding="utf-8")
    assert "permissions:\n  contents: read\n" in flow and 'branches: ["backend-ios*"]' in flow and "\n  workflow_dispatch:\n" in flow
    assert set(re.findall(r"secrets\.(\w+)", flow)) == {"FIREBASE_WEB_CONFIG"} and "environment:" not in flow
    assert all(u.startswith("actions/") for u in re.findall(r"uses: (\S+)", flow))
    assert re.findall(r"          path: (.+)\n", flow) == ["${{ runner.temp }}/shots"]  # 지은 앱은 올리지 않는다(Apple 로고와 약관 7.6)
    order = ["build_app.py --no-map", "npx cap sync ios", "ios_logo.py\n", "ios_tour.py put", 'ios_tour.py build "$RUNNER_TEMP/tour"', 'ios_tour.py run "$RUNNER_TEMP/tour" "$RUNNER_TEMP/shots"']
    at = [flow.rindex(step) for step in order]
    assert at == sorted(at)


class Home:
    """아이폰의 홈 화면처럼 굴러가는 가짜 손. 편집은 맥이 그림을 찍으면(오래 걸려) 저절로 끝나고, 위젯이 둘 넘게 차면 빈 자리가 없어 누른 것의 메뉴가 뜬다"""
    steps = {("edit", "Edit"): "edit menu", ("icon menu", "Edit Home Screen"): "edit", ("edit menu", "Add Widget"): "gallery", ("gallery", "Search Widgets"): "search",
             ("search", "TT Wizard"): "pick", ("pick", " Add Widget"): "edit", ("edit", "Done"): "home"}

    def __init__(self, room: Path, dead: bool = False):
        self.room, self.dead, self.at, self.placed, self.pressed, self.pages, self.widgets = room, dead, "home", 0, 0, 0, []

    def do(self, what: str, names: list | None = None, **more) -> dict:
        if what == "shot":
            (self.room / more["shot"]).write_bytes(b"png")
        elif what == "point" and not self.dead:
            assert more["seconds"] > 2 and self.at == "home"  # 편집하는 중에 또 누르면 편집이 끝난다
            self.pressed += 1
            self.at = "icon menu" if len(self.widgets) > 2 else "edit"
        elif what == "swipe" and self.at == "pick":
            self.pages += 1 if more["text"] == "left" else -1 if self.pages else 0
        elif what == "tap":
            name = next((n for n in names if (self.at, n) in self.steps), None)
            if not name:
                return {"ok": False, "why": "없다"}
            if self.at == "pick":
                self.widgets.append(self.pages)
            self.at = self.steps[self.at, name]
            self.pages = self.pages if self.at == "edit" else 0
        return {"ok": True}


def test_widgets_are_placed_while_the_edit_mode_lasts(tmp_path, monkeypatch):
    """편집은 열자마자 이어 누른다. 편집하는 동안의 그림은 손이 찍는다: 맥이 찍으면 그사이 편집이 끝났다(12/18). 끝났으면 다시 열고, 빈 자리가 없으면 메뉴에서 연다"""
    monkeypatch.setattr(ios_tour.time, "sleep", lambda s: None)
    monkeypatch.setattr(ios_tour, "INTEL", False)  # 애플 칩 맥: 손으로 놓는다
    home = Home(tmp_path)

    class Phone(Still):
        tool = staticmethod(lambda *a: "")

        def shot(self, path: Path) -> None:
            assert home.at == "home", "편집하는 동안 맥이 찍었다"
            path.write_bytes(b"png")
    for ends in (False, True):  # 위젯을 놓은 뒤 편집이 이어지는 폰과, 끝나 있는 폰
        home.__init__(tmp_path)
        tour = ios_tour.Tour(Phone(), None, home, tmp_path / f"out{ends}")
        monkeypatch.setattr(tour, "js", lambda code, wait=20: [402, 874])
        if ends:
            real = tour.snap
            monkeypatch.setattr(tour, "snap", lambda slug, title: (real(slug, title), setattr(home, "at", "home") if slug.startswith("placed") else None))
        ios_tour.widgets(tour)
        assert home.widgets == [page for _, page in ios_tour.PLACED] and home.at == "home"
        assert home.pressed == (4 if ends else 1)
        names = [p.name.split("-", 2)[2][:-4] for p in sorted((tmp_path / f"out{ends}").glob("*.png"))]
        assert names == ["home", "gallery", "gallery-search", *(f"pick-{n}" for n in ios_tour.GALLERY), *(f"placed-{n}" for n, _ in ios_tour.PLACED), "widget-home", "widget-home-2", "widget-home-2-dark", "widget-home-dark"]
    home.__init__(tmp_path, dead=True)
    with pytest.raises(ios_tour.Failed, match="편집이 열리지 않았다"):
        ios_tour.edit_home(ios_tour.Tour(Phone(), None, home, tmp_path / "never"), [201, 629])


def test_tapping_a_class_on_the_widget_opens_it(tmp_path, monkeypatch):
    """주간 위젯의 수업 칸을 누르면 그 과목의 시트가 떠야 한다. 칸이 없으면 앱 아이콘을 누르지 않고 안 된 것으로 적는다"""
    monkeypatch.setattr(ios_tour.time, "sleep", lambda s: None)
    asked = []

    class Hand:
        ok, room = True, tmp_path

        def do(self, what, names=None, **more):
            asked.append((what, names, more.get("kind"), more.get("part")))
            return {"ok": self.ok, "label": f"금 10:30 {ios_tour.LESSON}", "frame": [0, 0, 1, 1]}

    class Up(Still):
        gone = staticmethod(lambda: False)  # 앞 장면에서 연 앱이 그대로 있다
    tour = ios_tour.Tour(Up(), ios_tour.Page(tmp_path / "room" / "job.js"), Hand(), tmp_path / "out")
    monkeypatch.setattr(tour, "js", lambda code, wait=20: "생명과학 1")
    for name, ok in (("item-sheet", True), ("view-mine", False)):
        monkeypatch.setattr(tour, "name", lambda name=name: name)
        monkeypatch.setattr(tour, "alive", lambda: None)
        assert tour.scene("위젯 누르기", ios_tour.widget_tap) is ok
    assert [a[0] for a in asked[:2]] == ["home", "home"] and asked[2] == ("tap", [ios_tour.LESSON], "button", True)  # 앱에서 나오면 둘째 쪽이 보여서 홈을 한 번 더 누른다(12/19 셋째)
    monkeypatch.setattr(Hand, "ok", False)
    with pytest.raises(ios_tour.Failed, match="찾지 못했다"):
        ios_tour.widget_tap(tour)
    first = ios_tour.soon(datetime(2026, 12, 18, 10, 0))["terms"][0]["days"][4][0]
    assert f"{first['name']} {first['place']}" == ios_tour.LESSON  # 위젯이 그 칸을 읽는 글(WidgetText.said)
    assert "said" in (ROOT / "app" / "ios" / "App" / "Widgets" / "WidgetText.swift").read_text(encoding="utf-8")


def test_a_closed_app_opened_by_the_widget_must_show_the_course(tmp_path, monkeypatch):
    """인텔 맥은 위젯을 놓느라 폰을 껐다 켜서 앱이 꺼져 있다. 그러면 위젯이 앱을 켜는 길을 먼저 보고(출력을 못 받아 손으로 시트의 글을 찾는다), 다시 연 앱에 위젯 자료를 다시 넘겨 한 번 더 누른다"""
    monkeypatch.setattr(ios_tour.time, "sleep", lambda s: None)
    done, opened, sent = [], [], []

    class Hand:
        sheet, room = True, tmp_path

        def do(self, what, names=None, **more):
            done.append(names[0] if what == "tap" else what)
            if what == "shot":
                (self.room / more["shot"]).write_bytes(b"png")
            return {"ok": self.sheet if what == "find" else True, "label": ios_tour.LESSON, "frame": [0, 0, 1, 1]}
    tour = ios_tour.Tour(Still(), ios_tour.Page(tmp_path / "room" / "job.js"), Hand(), tmp_path / "out")
    monkeypatch.setattr(tour, "open", lambda wait=60: opened.append(1))
    monkeypatch.setattr(tour, "name", lambda: "item-sheet")
    monkeypatch.setattr(tour, "alive", lambda: None)

    def js(code, wait=20):
        sent.append(code)
        return ["k-1", "생명과학 1"] if "data-item" in code else "생명과학 1"
    monkeypatch.setattr(tour, "js", js)
    assert tour.scene("위젯 누르기", ios_tour.widget_tap)
    assert done == ["home", "home", ios_tour.LESSON, "find", "shot", "tree", "home", "home", ios_tour.LESSON, "shot"] and opened == [1]  # 그림은 손이 찍는다(12/19 둘째: 맥의 simctl 이 90초를 넘겼다)
    assert tour.lines.index("      꺼진 앱에서 그 과목의 시트: 떴다") < next(i for i, line in enumerate(tour.lines) if line.endswith("widget-cold.png  꺼진 앱을 위젯으로 연 뒤"))
    assert '"k": "k-1"' in next(code for code in sent if "updateWidgets" in code)  # 다시 넘긴 지어낸 수업에 그 과목의 열쇠
    assert [p.name.split("-", 2)[2][:-4] for p in sorted((tmp_path / "out").glob("*.png"))] == ["widget-cold", "widget-open"]
    Hand.sheet = False
    with pytest.raises(ios_tour.Failed, match="꺼진 앱을 위젯으로 켜면"):
        ios_tour.widget_tap(tour)


def stock(app: str, extension: str, name: str) -> dict:
    """새 폰의 첫 쪽에 놓여 있는 위젯 칸(iOS 26 시뮬레이터의 꼴, 12/18 여섯째의 -iconstate-0)"""
    return {"widgetIdentifier": f"{app}.kind", "elementType": "widget", "containerBundleIdentifier": app, "bundleIdentifier": extension,
            "displayIdentifier": f"{name}-d", "uniqueIdentifier": name, "allowsSuggestions": True, "allowsExternalSuggestions": True,
            "gridSize": "small", "iconType": "custom", "intentData": b"x"}


def pile(name: str) -> dict:
    """쌓인 위젯 칸: 칸에는 크기와 이름표만, 위젯마다의 것은 elements 에"""
    return {"displayIdentifier": f"{name}-d", "gridSize": "small", "iconType": "custom", "allowsSuggestions": True, "allowsExternalSuggestions": True,
            "elements": [{"elementType": "widget", "widgetIdentifier": "c.kind", "containerBundleIdentifier": "com.apple.mobilecal",
                          "uniqueIdentifier": f"{name}-{n}", "bundleIdentifier": "com.apple.mobilecal.CalendarWidgetExtension"} for n in (1, 2)]}


def test_widgets_are_written_into_the_home_layout(tmp_path, monkeypatch):
    """인텔 맥에서는 손으로 놓으면 홈 화면이 꺼져서 폰을 끈 채 배치 파일에 적는다. 첫 쪽의 기본 위젯을 본떠 종류, 묶음, 앱, 크기만 바꾸고 쪽의 수는 그대로 둔다"""
    icons = ["com.apple.mobilecal", "com.apple.mobileslideshow"]
    layout = {"buttonBar": ["com.apple.mobilesafari"], "iconLists": [[stock("com.apple.Maps", "com.apple.Maps.GeneralMapsWidget", "A"), pile("B"), *icons], ["com.apple.Fitness", ios_tour.APP]]}
    assert ios_tour.lay_out(layout) == 3
    first, second = layout["iconLists"]
    assert first[1:] == icons and second[2:] == ["com.apple.Fitness", ios_tour.APP]
    ours = [first[0], *second[:2]]
    assert [(w["gridSize"], w["widgetIdentifier"]) for w in ours] == [("large", "week"), ("small", "next"), ("medium", "today")]
    for w in ours:
        assert (w["elementType"], w["containerBundleIdentifier"], w["bundleIdentifier"], w["iconType"]) == ("widget", ios_tour.APP, ios_tour.WIDGETS, "custom")
        assert "intentData" not in w and "elements" not in w and w["allowsSuggestions"] is True  # 다른 앱의 설정은 빼고 나머지 열쇠는 그대로
    names = [w[k] for w in ours for k in ("uniqueIdentifier", "displayIdentifier")]
    assert len(set(names) | {"A", "A-d"}) == 8  # 이름표는 모두 새로
    assert len(ios_tour.placed(layout, ios_tour.WIDGETS)) == len(ios_tour.placed(layout)) == 3
    assert len(ios_tour.placed({"iconLists": [[pile("C"), *icons]]})) == 1 and not ios_tour.placed({"iconLists": [[pile("C")]]}, ios_tour.WIDGETS)
    made = ios_tour.copy_widget(pile("C"), "next", "small")  # 쌓인 위젯만 있으면 맨 앞 것을 본떠 하나로
    assert "elements" not in made and (made["elementType"], made["widgetIdentifier"], made["bundleIdentifier"], made["gridSize"]) == ("widget", "next", ios_tour.WIDGETS, "small")
    assert ios_tour.lay_out({"iconLists": [icons]}) == 0  # 본뜰 위젯이 없으면 그대로

    monkeypatch.setattr(ios_tour, "DEVICES", tmp_path)
    calls = []
    monkeypatch.setattr(ios_tour, "simctl", lambda *a, **k: calls.append(a[0]) or "")

    class Running:
        killed = False

        def kill(self):
            Running.killed = True
    phone = object.__new__(ios_tour.Phone)
    phone.udid, phone.short, phone.running = "X", "pro", None
    out = tmp_path / "out"
    out.mkdir()
    assert phone.lay_widgets(out).startswith("홈 화면 배치가 없다") and calls == ["shutdown", "boot", "bootstatus"]  # 못 적어도 폰은 켠다
    path = phone.layout()
    path.parent.mkdir(parents=True)
    path.write_bytes(plistlib.dumps({"iconLists": [[stock("com.apple.Maps", "m", "A"), "com.apple.mobilecal"], [ios_tour.APP]]}, fmt=plistlib.FMT_BINARY))
    phone.running = Running()
    assert phone.lay_widgets(out) == "홈 화면 배치에 위젯 3개를 적고 폰을 켬" and Running.killed
    assert path.read_bytes().startswith(b"bplist") and (out / "pro-iconstate-0.plist").exists() and (out / "pro-iconstate-1.plist").read_bytes() == path.read_bytes()
    assert phone.kept(out) == "켠 뒤 홈 화면 배치에 있는 우리 위젯: 3개" and (out / "pro-iconstate-2.plist").exists()
    path.write_bytes(plistlib.dumps({"iconLists": [["com.apple.mobilecal"]]}))
    assert phone.kept(out) == "켠 뒤 홈 화면 배치에 있는 우리 위젯: 0개(SpringBoard 폴더: IconState.plist)"  # 지워졌으면 다른 파일에서 되돌렸는지 보게
    path.write_bytes(plistlib.dumps({"iconLists": [[{"listType": "folder", "iconLists": []}, "com.apple.mobilecal"]]}))
    assert phone.lay_widgets(out) == "홈 화면 배치에 본뜰 위젯이 없다(첫 쪽 칸의 열쇠: iconLists, listType)"  # 꼴이 또 다르면 무엇이 있었는지


def test_intel_writes_the_widgets_instead_of_placing_them(tmp_path, monkeypatch):
    """인텔 맥: 위젯 고르는 화면의 그림까지는 같고, 손으로 놓지 않고 폰을 끈 채 배치에 적은 다음 손을 다시 켜서 홈 화면을 찍는다"""
    monkeypatch.setattr(ios_tour.time, "sleep", lambda s: None)
    monkeypatch.setattr(ios_tour, "INTEL", True)
    steps = []

    class Hand(Home):
        def do(self, what, names=None, **more):
            if what == "home":
                self.at = "home"
            if "start" in steps:
                steps.append(what)
            return super().do(what, names, **more)

        def stop(self):
            steps.append("stop")

        def start(self, phone):
            steps.append("start")
            return True
    home = Hand(tmp_path)

    class Phone(Still):
        tool = staticmethod(lambda *a: "")
        lay_widgets = staticmethod(lambda out: steps.append("lay") or "적음")
        kept = staticmethod(lambda out: "남음")
    tour = ios_tour.Tour(Phone(), None, home, tmp_path / "out")
    monkeypatch.setattr(tour, "js", lambda code, wait=20: [402, 874])
    ios_tour.widgets(tour)
    assert steps[:4] == ["stop", "lay", "start", "home"] and home.widgets == []  # 다시 켠 폰이 둘째 쪽에서 열려도 첫 쪽을 찍는다(12/19 첫째)
    names = [p.name.split("-", 2)[2][:-4] for p in sorted((tmp_path / "out").glob("*.png"))]
    assert names == ["home", "gallery", "gallery-search", *(f"pick-{n}" for n in ios_tour.GALLERY), "widget-home", "widget-home-2", "widget-home-2-dark", "widget-home-dark"]
    assert "      적음" in tour.lines and tour.lines[-1] == "      남음"

    def stuck(t, spot, first):  # 큰 폰에서 고르는 화면을 찍다가 손이 멎었다(12/19 첫째)
        raise ios_tour.Failed("위젯 목록에 우리 앱이 없다")
    monkeypatch.setattr(ios_tour, "gallery", stuck)
    steps.clear()
    tour = ios_tour.Tour(Phone(), None, Hand(tmp_path), tmp_path / "stuck")
    monkeypatch.setattr(tour, "js", lambda code, wait=20: [402, 874])
    ios_tour.widgets(tour)
    assert steps[:3] == ["stop", "lay", "start"] and "   위젯 고르는 화면을 못 봄(위젯 목록에 우리 앱이 없다): 배치 파일에는 적는다" in tour.lines
    assert [p.name.split("-", 2)[2][:-4] for p in sorted((tmp_path / "stuck").glob("*.png"))] == ["home", "widget-home", "widget-home-2", "widget-home-2-dark", "widget-home-dark"]
    monkeypatch.setattr(ios_tour, "INTEL", False)  # 손으로 놓는 맥에서는 고르는 화면 없이 놓을 수 없다
    tour = ios_tour.Tour(Phone(), None, Hand(tmp_path), tmp_path / "apple")
    monkeypatch.setattr(tour, "js", lambda code, wait=20: [402, 874])
    with pytest.raises(ios_tour.Failed, match="우리 앱이 없다"):
        ios_tour.widgets(tour)


def test_swiping_back_is_tried_on_a_screen_opened_by_a_finger(tmp_path, monkeypatch):
    """왼쪽 끝에서 밀기: 켤 때 연 탭부터 손가락으로 눌러 들어간 화면에서 본다. 앞 화면으로 안 가면 안 된 것이다"""
    monkeypatch.setattr(ios_tour.time, "sleep", lambda s: None)
    pressed = []

    class Hand:
        def do(self, what, names=None, **more):
            pressed.append((what, more.get("at"), more.get("to")))
            return {"ok": True}
    tour = ios_tour.Tour(Still(), None, Hand(), tmp_path / "out")
    monkeypatch.setattr(tour, "tab", lambda name: name)
    monkeypatch.setattr(tour, "shot", lambda *a, **k: None)
    monkeypatch.setattr(tour, "js", lambda code, wait=20: {"x": 300, "y": 800, "w": 80, "h": 40} if "T.box" in code else True)
    for after in ("view-theme", "view-info"):
        names = iter(["view-info", after])
        monkeypatch.setattr(tour, "name", lambda: next(names))
        pressed.clear()
        if after == "view-info":
            with pytest.raises(ios_tour.Failed, match="앞 화면으로 안 간다"):
                ios_tour.turned(tour)
        else:
            ios_tour.turned(tour)
        assert pressed[2:] == [("point", [340, 820], None)] * 3 + [("point", [2, 420], [320, 420])]
    monkeypatch.setattr(tour, "js", lambda code, wait=20: None)
    with pytest.raises(ios_tour.Failed, match="누를 것이 없다"):
        tour.touch("#없는것")


def test_the_alert_must_open_its_course(tmp_path, monkeypatch):
    """알림을 눌러 앱이 앞에 와도 그 과목의 시트가 아니면 안 된 것으로 적는다"""
    tour = ios_tour.Tour(Still(), ios_tour.Page(tmp_path / "room" / "job.js"), None, tmp_path / "out")
    monkeypatch.setattr(tour, "alive", lambda: None)
    monkeypatch.setattr(tour, "js", lambda code, wait=20: "대학 글쓰기 1")
    for name in ("item-sheet", "view-mine"):
        monkeypatch.setattr(tour, "name", lambda name=name: name)
        tour.scene(name, ios_tour.landed)
    assert tour.results == [("item-sheet", True), ("view-mine", False)]


def test_the_korean_phone_sees_the_system_windows_first(tmp_path, monkeypatch):
    """시간이 모자라도 시스템 창의 글을 보게, 한국어 폰은 시간표를 만든 다음 화면 밖부터 보고 나머지 화면 안은 그 뒤에 본다"""
    seen = []
    scene = lambda name: (name, lambda t: seen.append(name))  # noqa: E731
    monkeypatch.setattr(ios_tour, "INSIDE", tuple(map(scene, ("켜기", "만들기", "다크"))))

    class Ready:
        start = staticmethod(lambda phone: True)
        stop = staticmethod(lambda: None)
        gone = staticmethod(lambda: False)

    class Phone(Still):
        korean = False
        boot = install = close = staticmethod(lambda *a: None)
    tour = ios_tour.Tour(Phone(), ios_tour.Page(tmp_path / "room" / "job.js"), Ready(), tmp_path / "out")
    monkeypatch.setattr(tour, "open", lambda wait=60: {})
    assert ios_tour.visit(tour, tmp_path, (scene("권한 창"), scene("공유 창")), cut=False, first=2)
    assert seen == ["켜기", "만들기", "권한 창", "공유 창", "다크"]
    seen.clear()
    assert ios_tour.visit(tour, tmp_path, (scene("키보드"),), cut=False)
    assert seen == ["켜기", "만들기", "다크", "키보드"]
