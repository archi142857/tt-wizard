"""앱 안 브라우저 가려내기(web/js/inapp.js, update276): Instagram, 카카오톡 같은 앱이 링크를 제 안에서 여는 창에서는 Google 로그인이 되지 않는다.
사용자 에이전트의 꼴은 그 앱들이 남기는 것이고 기기 이름과 판 번호는 지어냈다."""

import json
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


def ask(cases):
    if shutil.which("node") is None:
        pytest.skip("node 없음")
    run = subprocess.run(["node", str(ROOT / "tests" / "inapp_runner.mjs")], input=json.dumps(cases), capture_output=True, text=True, encoding="utf-8", check=True)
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
