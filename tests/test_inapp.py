"""앱 안 브라우저 가려내기(web/js/inapp.js, update276): Instagram, 카카오톡 같은 앱이 링크를 제 안에서 여는 창에서는 Google 로그인이 되지 않는다.
사용자 에이전트의 꼴은 그 앱들이 남기는 것이고 기기 이름과 판 번호는 지어냈다."""

import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)"
WEBVIEW = "Mozilla/5.0 (Linux; Android 16; SM-S931N Build/BP2A.250605.031; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/145.0.7632.45 Mobile Safari/537.36"
CHROME = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Mobile Safari/537.36"

INSIDE = [
    ("instagram", f"{IPHONE} Mobile/22F76 Instagram 409.0.0.25.79 (iPhone15,2; iOS 18_5; ko_KR; ko; scale=3.00; 1179x2556; 779102355)"),
    ("instagram", f"{WEBVIEW} Instagram 409.0.0.48.170 Android (36/16; 480dpi; 1080x2340; samsung; SM-S931N; pa1q; qcom; ko_KR; 779102355)"),
    ("threads", f"{IPHONE} Mobile/22F76 Barcelona 409.0.0.20.80 (iPhone15,2; iOS 18_5; ko_KR; ko; scale=3.00; 1179x2556; 779102355)"),
    ("threads", f"{WEBVIEW} Barcelona 409.0.0.48.170 Android (36/16; 480dpi; 1080x2340; samsung; SM-S931N; pa1q; qcom; ko_KR; 779102355)"),
    ("facebook", f"{IPHONE} Mobile/22F76 [FBAN/FBIOS;FBAV/540.0.0.40.75;FBBV/800000000;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.5;FBSS/3;FBLC/ko_KR]"),
    ("facebook", f"{WEBVIEW} [FB_IAB/FB4A;FBAV/540.0.0.40.75;IABMV/1;]"),
    # 새 안드로이드 Facebook 은 웹뷰 표시(wv)를 빼기도 한다
    ("facebook", f"{CHROME} [FB_IAB/FB4A;FBAV/540.0.0.40.75;]"),
    ("messenger", f"{IPHONE} Mobile/22F76 [FBAN/MessengerForiOS;FBAV/530.0.0.30.107;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.5]"),
    ("messenger", f"{WEBVIEW} [FB_IAB/Orca-Android;FBAV/530.0.0.30.107;]"),
    ("kakaotalk", f"{IPHONE} Mobile/22F76 KAKAOTALK 25.10.0 (INAPP)"),
    ("kakaotalk", f"{WEBVIEW};KAKAOTALK 2510010"),
    ("naver", f"{IPHONE} Version/18.5 Mobile/15E148 Safari/605.1 NAVER(inapp; search; 2000; 12.14.3; 15PRO)"),
    ("naver", f"{WEBVIEW} NAVER(inapp; search; 2000; 12.14.3)"),
    ("line", f"{IPHONE} Mobile/15E148 Safari Line/15.10.0"),
    ("line", f"{WEBVIEW} Line/15.10.0/IAB"),
    # 이름을 모르는 앱은 웹뷰의 표시로
    ("other", f"{IPHONE} Mobile/22F76"),
    ("other", f"{IPHONE.replace('iPhone; CPU iPhone OS', 'iPad; CPU OS')} Mobile/22F76"),
    ("other", f"{IPHONE} Mobile/22F76 Twitter for iPhone/11.40"),
    ("other", WEBVIEW),
]
OUTSIDE = [
    CHROME,
    f"{IPHONE} Version/18.5 Mobile/15E148 Safari/604.1",  # Safari, 앱 안에 뜨는 Safari 창(SFSafariViewController)
    f"{IPHONE} CriOS/145.0.7632.45 Mobile/15E148 Safari/604.1",
    f"{IPHONE} FxiOS/147.0 Mobile/15E148 Safari/605.1.15",
    f"{IPHONE} EdgiOS/145.0.3800.40 Version/18.0 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (Linux; Android 16; SM-S931N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Android 16; Mobile; rv:147.0) Gecko/147.0 Firefox/147.0",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36 Edg/145.0.0.0",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:147.0) Gecko/20100101 Firefox/147.0",
    "",
    None,  # navigator 가 없는 곳(node)
]


def ask(cases, runner="inapp_runner.mjs"):
    if shutil.which("node") is None:
        pytest.skip("node 없음")
    run = subprocess.run(["node", str(ROOT / "tests" / runner)], input=json.dumps(cases), capture_output=True, text=True, encoding="utf-8", check=True)
    return json.loads(run.stdout)


def test_apps_are_told_apart():
    """앱마다 이름을 알려 준다: 화면이 밖으로 넘기는 길을 앱마다 다르게 고른다. 보통 브라우저는 모두 빈 글이라 로그인이 막히지 않는다"""
    got = ask([{"ua": ua} for _, ua in INSIDE])
    assert [(app, ua) for app, (_, ua) in zip(got, INSIDE)] == INSIDE
    assert ask([{"ua": ua} for ua in OUTSIDE]) == [""] * len(OUTSIDE)


def test_our_own_app_is_not_one():
    """우리 앱과 홈 화면에 추가한 웹 앱도 웹뷰의 표시를 남기지만 앱 안 브라우저가 아니다. Safari 의 보통 탭(standalone 이 false)은 표시로만 본다"""
    bare = f"{IPHONE} Mobile/22F76"
    assert ask([{"ua": WEBVIEW, "native": True}, {"ua": bare, "native": True}, {"ua": bare, "standalone": True}]) == [""] * 3
    assert ask([{"ua": bare, "standalone": False}, {"ua": WEBVIEW, "native": False}]) == ["other"] * 2


# ---- 링크를 앱 밖으로 넘기는 네 곳: 링크 미리보기 페이지 둘(f/ 친구 초대, t/ 시간표)과 웹 앱(index.html, 카카오톡만)의 머리 스크립트, 로그인 버튼(js/app.js 의 hostGo)
FRIEND, TIMETABLE = "#friend=%ED%86%A0%EB%81%BC%23123456", "#t=eJy-Ab_9"
INVITE = FRIEND + "&k=Ab3dEf9hJkLmN0pQ"  # 바로 친구가 되는 초대 링크(update278). 값이 떨어지면 전처럼 요청만 보내게 된다
SITE = "https://archi142857.github.io/tt-wizard/"


def pages(cases):
    return ask(cases, "inapp_pages_runner.mjs")


def test_pages_know_the_same_apps():
    """머리 스크립트는 모듈을 못 불러서 앱의 표를 따로 적었다. js/inapp.js 와 글자까지 같고, 두 미리보기 페이지의 스크립트도 같다"""
    table = re.compile(r"\bAPPS = \[\n(.*?)\n\s*\];", re.S)
    rows = {path: re.sub(r"(?m)^\s+", "", table.search((ROOT / "web" / path).read_text(encoding="utf-8")).group(1)) for path in ("js/inapp.js", "f/index.html", "t/index.html")}
    assert len(rows["js/inapp.js"].splitlines()) == 7
    assert len(set(rows.values())) == 1, rows
    script = [re.search(r"<script>\n(.*?)</script>", (ROOT / "web" / path).read_text(encoding="utf-8"), re.S).group(1) for path in ("f/index.html", "t/index.html")]
    assert script[0] == script[1]


@pytest.mark.parametrize("page,link", [("f/", FRIEND), ("f/", INVITE), ("t/", TIMETABLE)])
def test_links_leave_the_app(page, link):
    """받은 링크를 저절로 밖에서 연다. 길은 로그인 버튼의 것과 같다. 아이폰의 Facebook 은 눌러야만 나가고 카카오톡은 웹 앱의 스크립트가 넘기고
    나머지는 길을 몰라서, 기다리지 않고 웹 앱으로 간다. 보통 브라우저도 그렇다"""
    url = SITE + page + link
    tapped = pages([{"app": app, "ua": ua, "url": url} for app, ua in INSIDE])
    got = pages([{"page": page, "ua": ua, "hash": link} for _, ua in INSIDE])
    for (app, ua), tap, x in zip(INSIDE, tapped, got):
        ios = "Android" not in ua
        assert bool(tap["out"]) == (app not in ("naver", "other")), app
        assert (tap["how"] == "open") == (ios and app == "facebook"), app
        if app in ("kakaotalk", "naver", "other") or (ios and app == "facebook"):
            assert x == {"out": "", "how": "", "at": 0, "to": "../" + link, "kept": None}, (app, ios)
        else:
            assert x == {"out": tap["out"], "how": "meta" if ios else "href", "at": 2000, "to": "../" + link, "kept": link}, (app, ios)
    ways = {(app, "Android" in ua): tap["out"] for (app, ua), tap in zip(INSIDE, tapped)}
    inside = url.replace("%", "%25").replace(":", "%3A").replace("/", "%2F").replace("#", "%23").replace("=", "%3D").replace("&", "%26")
    assert {app for app, android in ways if ways[app, android] == f"intent://{url[8:]}#Intent;scheme=https;end"} == {"instagram", "threads", "facebook", "messenger", "line"}
    assert ways["instagram", False] == f"instagram://extbrowser/?url={inside}" and ways["threads", False] == f"barcelona://extbrowser/?url={inside}"
    assert ways["messenger", False] == ways["line", False] == ways["facebook", False] == f"x-safari-{url}"
    normal = pages([{"page": page, "ua": ua, "hash": link} for ua in OUTSIDE if ua is not None])
    assert normal == [{"out": "", "how": "", "at": 0, "to": "../" + link, "kept": None}] * (len(OUTSIDE) - 1)


def test_kakaotalk_leaves_from_the_web_app():
    """카카오톡에서는 웹 앱(index.html)의 머리 스크립트가 넘긴다. 길은 로그인 버튼의 것과 같고 다른 앱과 브라우저에서는 아무 일도 하지 않는다"""
    everyone = INSIDE + [("", ua) for ua in OUTSIDE if ua is not None]
    for link in (FRIEND, INVITE, TIMETABLE):
        tapped = pages([{"app": app, "ua": ua, "url": SITE + link} for app, ua in everyone])
        got = pages([{"page": "", "ua": ua, "hash": link} for _, ua in everyone])
        for (app, _), tap, x in zip(everyone, tapped, got):
            left = app == "kakaotalk"
            assert (x["out"], x["how"], x["kept"]) == ((tap["out"], "href", link) if left else ("", "", None)), app
            assert x["at"] is None and tap["out"].startswith("kakaotalk://web/openExternal?url=https%3A") == left


def test_links_leave_once_and_only_as_links():
    """같은 링크는 그 창에서 한 번만 넘긴다(돌아왔을 때 또 튕기지 않게). # 뒤는 남이 쓴 글일 수 있어 링크의 꼴인 데까지만 넘긴다"""
    iphone, android = INSIDE[0][1], INSIDE[1][1]
    stay = {"out": "", "how": "", "at": 0}
    for ua in (iphone, android):
        again, other, closed, plain, away = pages([{"page": "f/", "ua": ua, "hash": FRIEND, "sent": FRIEND}, {"page": "f/", "ua": ua, "hash": FRIEND, "sent": TIMETABLE},
                                                   {"page": "f/", "ua": ua, "hash": FRIEND, "storage": False}, {"page": "f/", "ua": ua, "hash": ""},
                                                   {"page": "f/", "ua": ua, "hash": FRIEND, "hidden": True}])
        assert again == {**stay, "to": "../" + FRIEND, "kept": FRIEND}
        assert other["out"] and other["kept"] == FRIEND
        assert closed == {**stay, "to": "../" + FRIEND, "kept": None} and plain == {**stay, "to": "../", "kept": None}
        assert away["out"] and away["at"] == "back" and away["to"] == "../" + FRIEND  # 밖에서 돌아왔을 때 웹 앱으로 간다
    line = next(ua for app, ua in INSIDE if app == "line")  # 주소를 그대로 이어 붙이는 길
    for link in (FRIEND, INVITE):
        good = pages([{"page": "f/", "ua": ua, "hash": link} for ua in (iphone, android, line)])
        for tail in ('"><script>alert(1)</script>', "' onload='x", "&tab=mine", " javascript:x", "&k=", '&k="><script>'):
            bad = pages([{"page": "f/", "ua": ua, "hash": link + tail} for ua in (iphone, android, line)])
            assert [x["out"] for x in bad] == [x["out"] for x in good], tail
        assert all(x["out"] for x in good)
