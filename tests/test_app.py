"""스토어 앱(Capacitor, app/): 웹 화면 묶기(scripts/build_app.py), 앱 연결 스크립트(app/src/native.js), 네이티브 프로젝트 설정.
안드로이드·iOS 빌드 자체는 GitHub Actions(app.yml)가 한다. node 가 없으면 연결 스크립트 확인은 건너뛴다."""

import json
import plistlib
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import build_app  # noqa: E402

APP = ROOT / "app"
RES = APP / "android" / "app" / "src" / "main" / "res"
IOS = APP / "ios" / "App"


def fake_web(tmp_path: Path) -> Path:
    """진짜 화면 파일 + 가짜 자료, 그리고 빠져야 할 것들(sw.js, model/, field/, vendor/three/, privacy/, support/, terms/, delete-account/, js/package.json, js/dev.js)."""
    web = tmp_path / "web"
    web.mkdir()
    for name in ("index.html", "style.css", "sw.js", "manifest.webmanifest"):
        shutil.copy2(ROOT / "web" / name, web / name)
    shutil.copytree(ROOT / "web" / "js", web / "js")
    shutil.copytree(ROOT / "web" / "icons", web / "icons")
    shutil.copytree(ROOT / "web" / "vendor" / "leaflet", web / "vendor" / "leaflet")
    shutil.copytree(ROOT / "web" / "licenses", web / "licenses")
    for extra in ("model/index.html", "field/index.html", "vendor/three/three.min.js", "privacy/index.html", "support/index.html", "terms/index.html",
                  "delete-account/index.html", "t/index.html", "f/index.html", "intro/one.webp", "js/t/keep.js"):  # js/t: 웹 바로 아래가 아닌 t 는 남긴다
        (web / extra).parent.mkdir(parents=True, exist_ok=True)
        (web / extra).write_text("x", encoding="utf-8")
    (web / "data" / "semesters").mkdir(parents=True)
    for name in ("campus.json", "courses.json", "routes.json", "semesters.json", "semesters/2025-1.json"):
        (web / "data" / name).write_text("{}", encoding="utf-8")
    (web / "data" / "requirements" / "programs").mkdir(parents=True)
    for name in ("index.json", "common.json", "programs/animal-biotech.json"):
        (web / "data" / "requirements" / name).write_text("{}", encoding="utf-8")
    (web / "data" / "calendar.json").write_text("{}", encoding="utf-8")
    (web / "data" / "limits.json").write_text("{}", encoding="utf-8")  # 수강 제한 알림(update105)
    (web / "data" / "credits.json").write_text("{}", encoding="utf-8")  # 베타 테스터 닉네임(update198)
    (web / "data" / "basemap.json").write_text("{}", encoding="utf-8")
    return web


def test_until_used(tmp_path):
    """화면이 아직 부르지 않는 모듈·자료(졸업 요건·성적 계산)는 앱 묶음에서 빼고, 화면이 부르면 넣는다."""
    def bundle(app_js: str) -> Path:
        out = tmp_path / "www"
        if out.exists():
            shutil.rmtree(out)
        (out / "js").mkdir(parents=True)
        (out / "data" / "requirements" / "programs").mkdir(parents=True)
        (out / "js" / "app.js").write_text(app_js, encoding="utf-8")
        (out / "js" / "requirements.js").write_text("// 자료: data/requirements/index.json", encoding="utf-8")
        (out / "data" / "requirements" / "index.json").write_text("{}", encoding="utf-8")
        (out / "data" / "requirements" / "programs" / "x.json").write_text("{}", encoding="utf-8")
        return out

    out = bundle('import { x } from "./engine.js";')
    assert build_app.drop_unused(out) == ["js/requirements.js", "data/requirements"]
    assert not (out / "js" / "requirements.js").exists() and not (out / "data" / "requirements").exists()
    assert (out / "js" / "app.js").exists()
    out = bundle('import { gpa } from "./requirements.js?v=1a2b";')  # 모듈만 부르면 자료는 뺀다(모듈 안의 주소는 세지 않는다)
    assert build_app.drop_unused(out) == ["data/requirements"] and (out / "js" / "requirements.js").exists()
    out = bundle('import { gpa } from "./requirements.js";\nfetch("data/requirements/index.json");')
    assert build_app.drop_unused(out) == [] and (out / "data" / "requirements" / "programs" / "x.json").exists()


def test_no_demo_build():
    """데모 빌드(update111)는 update117 에서 뺐다(날짜 막기가 11/15 에 다 열림, 사용자 11/15 '데모 빌드 굳이 필요 없지 않냐 그거 없애두셈')"""
    release = (ROOT / ".github" / "workflows" / "release.yml").read_text(encoding="utf-8")
    assert "inputs.demo" not in release and "tt-wizard-android-demo" not in release and "name: tt-wizard-android-release\n" in release
    assert not hasattr(build_app, "open_gates") and "--demo" not in (ROOT / "scripts" / "build_app.py").read_text(encoding="utf-8")


def test_build_app_bundle(tmp_path, monkeypatch):
    web = fake_web(tmp_path)
    font = tmp_path / "pretendard"
    sub = font / "dist" / "web" / "variable"
    (sub / "woff2-dynamic-subset").mkdir(parents=True)
    (sub / build_app.FONT_CSS).write_text("@font-face{}", encoding="utf-8")
    (sub / "woff2-dynamic-subset" / "PretendardVariable.subset.0.woff2").write_bytes(b"w")
    (font / "dist" / "LICENSE.txt").write_text("SIL Open Font License", encoding="utf-8")
    monkeypatch.setattr(build_app, "FONT", font)
    out = tmp_path / "www"
    info = build_app.build(web=web, out=out, remote="https://example.org/tt", tag="T1")

    files = {p.relative_to(out).as_posix() for p in out.rglob("*") if p.is_file()}
    assert {"index.html", "js/app.js", "js/engine.js", "js/search-worker.js", "js/search.js", "js/timetables.js", "js/native.js", "js/widget-map.js", "data/courses.json",
            "data/semesters/2025-1.json", "vendor/leaflet/leaflet.js", "vendor/pretendard/LICENSE.txt",
            "vendor/pretendard/woff2-dynamic-subset/PretendardVariable.subset.0.woff2", "app-build.json",
            "licenses/capacitor.txt", "licenses/androidx.txt", "licenses/cordova.txt", "licenses/snutt.txt", "licenses/pretendard.txt",
            "licenses/fredoka.txt", "licenses/odbl.txt", "licenses/kogl-type1.txt", "licenses/leaflet.txt"} <= files
    assert not [f for f in files if f == "sw.js" or f.startswith(("model/", "field/", "vendor/three/", "privacy/", "support/", "terms/", "delete-account/", "t/", "f/", "intro/"))
                or f.endswith("package.json") or f.startswith("icons/og-")]
    assert "js/t/keep.js" in files  # 링크 미리보기 페이지는 web 바로 아래 t/·f/ 만 뺀다(update163)
    assert (web / "js" / "dev.js").exists() and "js/dev.js" not in files  # 웹에만 둔 개발자 메뉴는 앱 묶음에 넣지 않는다(법무 10/24)
    for name in ("admin.js", "admin-core.js", "admin-status.js", "admin-feedback.js"):  # 웹에만 둔 관리자 화면도(update140, 204, 206)
        assert (web / "js" / name).exists() and f"js/{name}" not in files
    assert (web / "data" / "credits.json").exists() and "data/credits.json" not in files  # 베타 테스터 닉네임은 웹에만(update198)
    pending = tuple(build_app.UNTIL_USED)  # 화면이 아직 부르지 않는 모듈·자료는 묶음의 다른 HTML·JS 가 부를 때만 넣는다
    calls = "\n".join(p.read_text(encoding="utf-8") for p in out.rglob("*")
                      if p.suffix in (".html", ".js", ".mjs") and not p.relative_to(out).as_posix().startswith(pending))
    for rel, name in build_app.UNTIL_USED.items():
        assert (web / rel).exists(), rel
        assert any(f == rel or f.startswith(rel + "/") for f in files) == (name in calls), rel
    assert info["left_out"] == [rel for rel, name in build_app.UNTIL_USED.items() if name not in calls]
    html = (out / "index.html").read_text(encoding="utf-8")
    assert "cdn.jsdelivr.net" not in html and 'href="vendor/pretendard/' in html
    assert html.index('<script src="js/native.js"></script>') < html.index("</head>") < html.index('src="js/app.js"')
    native = (out / "js" / "native.js").read_text(encoding="utf-8")
    assert 'var BUILD = "T1"' in native and 'var REMOTE = "https://example.org/tt/"' in native and "__" not in native.split("var BUILD")[1][:40]
    assert info["font"] == "앱에 넣음" and info["files"] == len(files) - 1  # app-build.json 은 센 뒤에 쓴다
    assert json.loads((out / "app-build.json").read_text(encoding="utf-8"))["build"] == "T1"
    assert {"data/basemap.json", "data/routes.json"} <= files and 'var MAP_INSIDE = "app" !== "web";' in native and info["map"] == "앱에 넣음"

    # 지도 자료를 넣지 않은 묶음(아이폰, update213): 수치지형도로 만든 두 파일만 빠지고 앱이 웹에서 받는다
    bare = build_app.build(web=web, out=tmp_path / "bare", tag="T1", maps=False)
    less = {p.relative_to(tmp_path / "bare").as_posix() for p in (tmp_path / "bare").rglob("*") if p.is_file()}
    assert files - less == {"data/basemap.json", "data/routes.json"} and less <= files and bare["map"] == "웹에서 받음"
    assert 'var MAP_INSIDE = "web" !== "web";' in (tmp_path / "bare" / "js" / "native.js").read_text(encoding="utf-8")

    # npm ci 전(글꼴 없음): CDN 그대로, 나머지는 같다
    monkeypatch.setattr(build_app, "FONT", tmp_path / "none")
    info = build_app.build(web=web, out=out, tag="T2")
    assert info["font"] == "CDN" and "cdn.jsdelivr.net" in (out / "index.html").read_text(encoding="utf-8")

    # 앱에만 넣는 고지문(licenses/)이 web/licenses/ 의 것과 이름이 겹치면 덮어쓰지 않고 멈춘다
    (web / "licenses" / "capacitor.txt").write_text("x", encoding="utf-8")
    with pytest.raises(SystemExit):
        build_app.build(web=web, out=out, tag="T3")


def test_license_notices_match_app():
    """앱에 넣는 고지문(licenses/)이 지금 쓰는 판과 맞고 전문이 들어 있다. 판을 올리면 고지문의 숫자도 고친다."""
    lic = ROOT / "licenses"
    pkg = json.loads((APP / "package.json").read_text(encoding="utf-8"))["dependencies"]
    cap = (lic / "capacitor.txt").read_text(encoding="utf-8")
    assert f"@capacitor/core, @capacitor/android, @capacitor/ios {pkg['@capacitor/core']}" in cap
    assert pkg["@capacitor/core"] == pkg["@capacitor/android"] == pkg["@capacitor/ios"]
    for name in ("app", "browser", "haptics"):
        assert f"@capacitor/{name} {pkg['@capacitor/' + name]}" in cap
    assert "Copyright (c) 2017-present Drifty Co." in cap and "Copyright 2020-present Ionic" in cap and cap.count("MIT License") >= 3
    gradle = dict(re.findall(r"(\w+) = '([^']+)'", (APP / "android" / "variables.gradle").read_text(encoding="utf-8")))
    ax = (lic / "androidx.txt").read_text(encoding="utf-8")
    for key, art in (("androidxAppCompatVersion", "appcompat:appcompat"), ("androidxCoreVersion", "core:core"),
                     ("androidxActivityVersion", "activity:activity"), ("androidxFragmentVersion", "fragment:fragment"),
                     ("androidxCoordinatorLayoutVersion", "coordinatorlayout:coordinatorlayout"),
                     ("androidxWebkitVersion", "webkit:webkit"), ("coreSplashScreenVersion", "core:core-splashscreen")):
        assert f"androidx.{art} {gradle[key]}" in ax, key
    # 앱 안 구글 로그인(update111): Credential Manager(AndroidX)와 Google ID·Play 서비스(Android SDK 라이선스, 안에 든 오픈소스 고지문)
    assert f"androidx.credentials:credentials {gradle['androidxCredentialsVersion']}" in ax
    assert f"androidx.credentials:credentials-play-services-auth {gradle['androidxCredentialsVersion']}" in ax
    google = (lic / "google.txt").read_text(encoding="utf-8")
    assert f"com.google.android.libraries.identity.googleid:googleid {gradle['googleIdVersion']}" in google
    assert "Android Software Development Kit License" in google and "https://developer.android.com/studio/terms" in google
    assert "Kotlin coroutines" in google and "J2ObjC" in google and "AndroidX " not in google.split("AndroidX 는 androidx.txt")[1]
    # 앱 안 업데이트(update118): Google Play 앱 내 업데이트(Play Core SDK 이용 약관, 약관 글은 라이브러리가 싣는 고지문 안에)
    assert f"com.google.android.play:app-update {gradle['playAppUpdateVersion']}" in google and "com.google.android.play:core-common " in google
    assert "Play Core Software Development Kit Terms of Service" in google and "https://developer.android.com/guide/playcore/license" in google
    cordova = (lic / "cordova.txt").read_text(encoding="utf-8")
    assert f"cordova-android {gradle['cordovaAndroidVersion']}" in cordova and "The Apache Software Foundation" in cordova
    apache = cordova[cordova.index("Apache License\n"):]  # 전문(파일 끝)
    assert "Version 2.0, January 2004" in apache and "END OF TERMS AND CONDITIONS" in apache
    # 화면은 줄마다 파일 하나를 연다: Apache-2.0 이 걸리는 세 파일 모두 전문을 품고, 따로 둔 파일을 가리키지 않는다
    assert apache in ax and apache in cap and "apache-2.0.txt" not in cap + ax + cordova
    # 웹에도 쓰는 고지문(web/licenses/): 웹은 그대로, 앱은 web/ 을 옮길 때 같은 licenses/ 로. 앱에만 넣는 것과 이름이 겹치지 않는다
    web_lic = ROOT / "web" / "licenses"
    assert {p.name for p in web_lic.glob("*.txt")} == {"snutt.txt", "pretendard.txt", "fredoka.txt", "odbl.txt", "kogl-type1.txt", "leaflet.txt"}
    assert not {p.name for p in web_lic.glob("*.txt")} & {p.name for p in lic.glob("*.txt")}
    assert "Copyright (c) 2025 Wafflestudio" in (web_lic / "snutt.txt").read_text(encoding="utf-8")
    font = (web_lic / "pretendard.txt").read_text(encoding="utf-8")
    font_version = json.loads((APP / "package.json").read_text(encoding="utf-8"))["devDependencies"]["pretendard"]
    assert font.startswith(f"Pretendard {font_version} ") and f"pretendard@v{font_version}/" in (ROOT / "web" / "index.html").read_text(encoding="utf-8")
    assert "Copyright (c) 2021, Kil Hyung-jin" in font and "SIL OPEN FONT LICENSE Version 1.1" in font and font.rstrip().endswith("OTHER DEALINGS IN THE FONT SOFTWARE.")
    # 로고 글꼴(google/fonts ofl/fredoka/OFL.txt 그대로), 지도 자료의 두 조건(ODbL 1.0 원문, 공공누리 제1유형 출처 표시와 조건 요약·원문 링크)
    fredoka = (web_lic / "fredoka.txt").read_text(encoding="utf-8")
    assert "Copyright 2016 The Fredoka Project Authors" in fredoka and fredoka.rstrip().endswith("OTHER DEALINGS IN THE FONT SOFTWARE.")
    odbl = (web_lic / "odbl.txt").read_text(encoding="utf-8")
    assert "© OpenStreetMap contributors" in odbl and "Open Data Commons Open Database License (ODbL)" in odbl
    assert "4.3 Notice for using output (Contents)" in odbl and odbl.rstrip().endswith("in order to meet the\nterms of this License.")  # 원문 끝까지
    kogl = (web_lic / "kogl-type1.txt").read_text(encoding="utf-8")
    assert "공공누리 제1유형으로 개방한 '수치지형도" in kogl and "https://map.ngii.go.kr" in kogl  # 공공누리가 권하는 출처 문장(법무 문안)
    assert "https://www.kogl.or.kr/info/licenseType1.do" in kogl and "/etc/clause.do" not in kogl  # clause.do 는 누리집 회원 약관이다
    assert "등고선" not in kogl.splitlines()[1]  # 등고선은 2026-11-03 에 바탕 지도에서 뺐다(docs/basemap.md)
    # Leaflet: vendor/leaflet/LICENSE 그대로에 판·주소 머리. 앱 안 서버는 확장자 없는 주소에 index.html 을 주니 화면은 이 파일을 읽는다
    leaflet = (web_lic / "leaflet.txt").read_text(encoding="utf-8")
    js_version = re.search(r"Leaflet (\d+\.\d+\.\d+)", (ROOT / "web" / "vendor" / "leaflet" / "leaflet.js").read_text(encoding="utf-8")[:300]).group(1)
    assert leaflet.startswith(f"Leaflet {js_version} — https://github.com/Leaflet/Leaflet\n")
    assert leaflet.endswith((ROOT / "web" / "vendor" / "leaflet" / "LICENSE").read_text(encoding="utf-8")) and "BSD 2-Clause License" in leaflet
    # 바탕 지도 자료의 출처 표기(basemap.json src_layers)와 같은 두 조건이 고지문에도 있다
    srcs = " ".join(g["src"] for g in json.loads((ROOT / "data" / "basemap.json").read_text(encoding="utf-8"))["src_layers"])
    assert "ODbL" in srcs and "공공누리 제1유형" in srcs



def test_app_license_files_have_extensions():
    """오픈소스 라이선스 화면이 읽는 파일은 주소 끝에 확장자가 있다. 앱 안 서버(Capacitor 8: 안드로이드 WebViewLocalServer,
    iOS Router)는 마지막 조각에 '.' 이 없는 주소에 index.html 을 주어서, 화면에 고지문 대신 페이지 소스가 보인다(11/4 Leaflet).
    파일은 web/ 이나 앱에만 넣는 licenses/ 에 있다."""
    app_js = (ROOT / "web" / "js" / "app.js").read_text(encoding="utf-8")
    body = app_js[app_js.index("function ossRows()"):]
    body = body[:body.index("\n}\n")]
    files = re.findall(r'file: "([^"]+)"', body)
    assert len(files) >= 8
    for f in files:
        assert "." in f.rsplit("/", 1)[-1], f"{f}: 확장자가 없으면 앱에서 index.html 이 온다"
        assert (ROOT / "web" / f).exists() or (f.startswith("licenses/") and (ROOT / f).exists()), f

def test_patch_index_drops_the_web_intro():
    """웹 소개(index.html 의 <!-- intro --> 와 <!-- /intro --> 사이)는 앱에 넣지 않는다(update196). 짝이 안 맞으면 멈춘다"""
    page = '<html><head></head><body>\n<p>앞</p>\n  <!-- intro -->\n  <section><img src="intro/one.webp"></section>\n  <!-- /intro -->\n<p>뒤</p>\n<script type="module" src="js/app.js"></script></body></html>'
    html = build_app.patch_index(page, False)
    assert "intro" not in html and "<p>앞</p>\n<p>뒤</p>" in html
    assert build_app.patch_index(html.replace('<script src="js/native.js"></script>\n', ""), False) == html  # 소개가 없는 판은 그대로
    for half in ("<!-- intro -->", "<!-- /intro -->"):
        with pytest.raises(SystemExit):
            build_app.patch_index(page.replace(half, ""), False)


def test_patch_index_stops_on_unknown_markup():
    with pytest.raises(SystemExit):
        build_app.patch_index("<html><head></head><body><script type=module src=\"js/app.js\"></script></body></html>", True)
    with pytest.raises(SystemExit):
        build_app.patch_index("<html><body>no head</body></html>", False)


@pytest.mark.skipif(shutil.which("node") is None, reason="node 없음")
def test_native_shim():
    run = subprocess.run(["node", str(ROOT / "tests" / "native_runner.mjs")], capture_output=True, text=True, timeout=600)
    assert run.returncode == 0, run.stderr
    r = json.loads(run.stdout)
    assert r["webUntouched"]
    n = r["network"]
    assert (n["source"], n["from"], n["url"]) == ("network", "remote", "https://remote.example/tt/data/campus.json")
    assert n["saved"] and n["savedBuild"] == "B1" and n["other"] == n["post"] == "bundle" and n["platform"] == "android"
    f = r["fallback"]
    assert f["saved"] == ["saved", "remote"] and f["bundled"] == [None, "bundle"]
    assert f["oldBuild"] == "bundle" and f["notFound"] == "bundle"  # 빌드가 다른 저장본, 404 HTML 은 쓰지 않는다
    assert r["offline"] == {"from": "bundle", "remoteCalls": 0}
    assert r["slow"]["first"] == "bundle" and 3000 <= r["slow"]["waitedMs"] < 9000 and '"late"' in r["slow"]["savedLate"]  # 3초에 그만 기다린다(PC 가 바쁘면 늦는다)
    assert r["back"] == {"closed": True, "kept": True, "historyBack": 1, "minimized": 1}
    assert r["basemap"] == {"from": "bundle", "remoteCalls": 0}  # 바탕 지도는 앱에 넣은 것만
    # 지도 자료를 넣지 않은 묶음(아이폰, update213): 켤 때마다 새로 받고, 못 받으면 받아 둔 것, 처음이면 연결될 때까지 기다린다. 앱 안에서는 찾지 않는다
    old, new = [["web", "remote", 1]] * 2, [["web", "remote", 2]] * 2
    assert r["mapWeb"] == {"early": "기다림", "got": [*old, *old, 1], "fetched": [f"https://remote.example/tt/data/{n}.json" for n in ("basemap", "routes")],
                           "offline": old, "slow": old, "fresh": new, "drawn": 1, "marks": [1, 2, True, True, True, ""], "local": [], "other": "network"}
    # 기기 글자 크기(update194): html 글자 크기를 px 로(%로 넣으면 <meta name="text-scale"> 와 겹쳐 두 번 커질 수 있다). 기본 크기거나 못 읽으면 건드리지 않는다
    assert r["fontScale"] == {"big": ["18.4px", "20.8px", "32px", "13.6px"], "asIs": [None] * 6}
    # 앱 안 업데이트(update118): 상태 다섯 칸만 넘기고(ask 는 update154), 같은 상태는 이벤트 한 번, 모양이 다른 것은 버린다. start 는 result 를 붙이고 complete 는 참·거짓
    u = r["appUpdate"]
    assert u["st"] == {"status": "available", "versionCode": 119, "staleDays": 0, "progress": -1, "ask": False}
    assert u["events"] == [["available", -1], ["downloading", 0.42], ["downloaded", 1], ["pending", -1]]  # 마지막은 start() 의 답
    assert u["last"] == {"status": "downloaded", "versionCode": 119, "staleDays": 0, "progress": 1, "ask": False}
    assert u["started"]["result"] == "accepted" and u["started"]["status"] == "pending" and "extra" not in u["started"]
    assert u["done"] is True and u["notReady"] is False and u["calls"] == ["state", "state", "start", "complete"]
    assert u["ios"] and u["old"]
    # 우리 묻는 팝업(update154, 프론트엔드 ui164): ask 는 true 만 참으로 넘기고 바뀔 때 이벤트, shown·later 는 상태, openStore 는 store·web 말고는 null
    a = u["ask"]
    assert a["asked"]["ask"] is True and a["shownSt"]["ask"] is False and a["laterSt"]["ask"] is False
    assert a["events"] == [True, False] and a["calls"] == ["state", "shown", "later", "openStore"]
    assert (a["store"], a["web"], a["odd"], a["noStore"]) == ("store", "web", None, [None, None])
    # 안드로이드 상태 바 글자색: 기기 테마가 바뀌거나 앱으로 돌아오면 DEFAULT 를 다시 요청, 이벤트 테마 중에는 그대로, iOS·플러그인 없음은 듣지 않는다
    assert r["bars"] == {"listening": [1, 1], "start": 0, "afterChange": ["DEFAULT"], "withTheme": 1,
                         "afterThemeOff": ["DEFAULT", "DEFAULT"], "ios": 0, "noPlugin": 0, "threw": False}
    # 기기 브라우저로 여는 링크: 에브리타임(하위 주소 포함)과 data-browser="system" 링크만, 화면의 처리보다 먼저(capture) 전파를 끊고 기본 동작은 둔다
    assert r["links"] == {"capture": [True], "everytime": ["system", "system"], "subdomain": "system", "marked": "system",
                          "others": ["app"] * 6, "notLink": ["app", "app"], "web": 0}
    # 시간표 이미지: 바이트를 base64 로 앱 안 플러그인(TTWImage)에 넘긴다. 플러그인이 없으면(iOS·옛 앱) UNSUPPORTED → 화면은 웹과 같은 길
    i = r["image"]
    assert i["calls"] == [["share", "iVBORwD/", "시간표 1", "시간표 보내기"], ["save", "AQID", "a.png", ""]] and i["big"]
    assert i["saved"] == {"uri": "content://media/1"} and i["unsupported"] == "UNSUPPORTED" and i["bad"] == "no image data" and i["count"] == 3
    # 메뉴에 '이미지로 저장' 줄을 둘지(디자인 10/23): 켤 때 한 번 묻고 답이 오면 canSaveImage·canShareImage 가 바뀐다
    assert r["file"] == {"method": "shareFile", "text": "BEGIN:VCALENDAR\r\n가", "name": "TT Wizard 2026-2.ics", "mime": "text/calendar",
                         "title": "캘린더에 넣기", "old": "UNSUPPORTED", "gone": "UNSUPPORTED"}
    java = (APP / "android" / "app" / "src" / "main" / "java" / "com" / "ttwizard" / "app" / "ImagePlugin.java").read_text(encoding="utf-8")
    assert "public void shareFile(PluginCall call)" in java and '"text/calendar".equals(mime) ? ".ics" : null' in java  # 받는 mime 은 캘린더 하나
    # 캘린더(update104): 다운로드에 저장(10 이상, MediaStore.Downloads, 권한 없음)·캘린더 앱 셋까지·그 앱으로 열기(VIEW)
    c = r["calendar"]
    assert c["canSave"] is True and c["canSave9"] is False
    assert c["save"] == ["saveFile", "BEGIN:VCALENDAR", "2026년 2학기 시간표 1.ics", "text/calendar"]
    assert [a["id"] for a in c["apps"]] == ["com.samsung.android.calendar", "a", "b"] and c["apps"][0]["icon"] == "data:image/png;base64,QUJD"
    assert c["open"] == ["com.samsung.android.calendar", "BEGIN:VCALENDAR\r\n나", "2026년 2학기 시간표 1.ics"] and c["failedApps"] == []
    # 아이폰(update215): 캘린더 하나(앱 안 Safari). 파일을 여는 길이 없는 판에는 두지 않는다
    assert r["calendarIos"] == {"shown": [{"id": "ios", "app": "캘린더", "icon": ""}], "open": ["openCalendar", "BEGIN:VCALENDAR\r\n다", "a.ics", "text/calendar"],
                                "shut": "FAILED", "none": ["undefined", "undefined"]}
    assert "MediaStore.Downloads.getContentUri" in java and "Environment.DIRECTORY_DOWNLOADS" in java
    assert 'ret.put("saveFile", Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)' in java
    share = (APP / "android" / "app" / "src" / "main" / "java" / "com" / "ttwizard" / "app" / "SharePlugin.java").read_text(encoding="utf-8")
    assert "public void calendarApps(PluginCall call)" in share and "public void openCalendar(PluginCall call)" in share
    assert "MAX_CALENDARS = 3" in share and "Intent.ACTION_VIEW).setDataAndType(uri, CALENDAR).setPackage(pkg)" in share
    manifest = (APP / "android" / "app" / "src" / "main" / "AndroidManifest.xml").read_text(encoding="utf-8")
    assert '<data android:mimeType="text/calendar" />' in manifest and "android.permission.QUERY_ALL_PACKAGES" not in manifest
    # 아이폰의 이미지 고르기(update257): 같은 칸을 누르면 앱이 고르기를 맡는다. 의견 보내기는 줄인 JPEG 여럿, 시간표 이미지는 파일 그대로 하나. 읽지 못한 것은 빈 파일이다
    p = r["pick"]
    assert p["photos"] == {"can": True, "stopped": True, "asked": [["pick", False, 3]], "changed": 1,
                           "files": [["image-1.jpg", "image/jpeg", "\xff\xd8"], ["image-2.jpg", "image/jpeg", ""]]} and p["left"] == [["pick", False, 2]]
    assert p["table"] == {"can": True, "stopped": True, "asked": [["pick", True, 1]], "changed": 1, "files": [["image-1.png", "image/png", "\x89PNG"]]}
    assert [p["closed"][k] for k in ("stopped", "files", "changed")] == [True, [], 0] and [p["failed"][k] for k in ("stopped", "files", "changed")] == [True, [], 0]
    assert p["old"] == {"can": False, "stopped": False, "asked": [], "files": [], "changed": 0} and p["others"] == [[False, 0]] * 3
    # 누르는 칸은 문서 안에 있어야 여기까지 온다: 화면은 칸을 코드로 만들지 않고 index.html 에 두며, 카메라를 바로 여는 capture 는 넣지 않는다(법무 12/26)
    html, js = ((ROOT / "web" / f).read_text(encoding="utf-8") for f in ("index.html", "js/app.js"))
    fields = re.findall(r"<input\b[^>]*type=\"file\"[^>]*>", html)
    assert fields and all(re.search(r'accept="image/(png|\*)"', f) and "capture" not in f for f in fields)
    assert not re.search(r"""type\s*[:=]\s*["']file["']""", js) and "showOpenFilePicker" not in js
    n = r["imageInfo"]
    assert n["before"] == [False, False] and n["info"] == {"save": True, "share": True} and n["after"] == [True, True]
    assert n["ios"] == [{"save": True, "share": True}, True]  # iOS 도 사진에 저장한다(10/30)
    assert n["old"] == [{"save": False, "share": True}, False, True] and n["none"] == [{"save": False, "share": False}, False]
    # 저장 거절 code 는 플러그인 그대로(DENIED → 화면 '사진 접근이 꺼져 있어요' [설정]), 메서드가 없는 옛 플러그인은 UNSUPPORTED(화면은 공유로)
    assert r["saveCodes"] == ["DENIED", "FAILED", "UNSUPPORTED", "ok"]
    # 시간표 링크로 앱 열기: 켤 때 연 주소(launchUrl, 없거나 못 물으면 null)와 켜 둔 동안 연 주소('ttw:open-url'). 빈 주소는 보내지 않는다
    link = "https://archi142857.github.io/tt-wizard/#t=jWzEsIjIwMjYtMiJd"
    # 듣기는 문서를 다 읽은 뒤(화면이 'ttw:open-url' 을 듣기 시작한 다음)부터: 시스템이 정리한 앱을 링크로 열면 주소가 그리로만 온다(update208)
    assert r["launch"] == {"launched": [link, None, None], "opened": [link + "x"], "ios": [link], "web": True, "head": [False, [link]]}
    # 되살린 화면과 최근 앱에서 다시 연 화면이 들고 있는 예전 주소는 비운다(update208). Bridge 가 만들어질 때 intent 를 읽으므로 super.onCreate 보다 먼저
    act = (APP / "android" / "app" / "src" / "main" / "java" / "com" / "ttwizard" / "app" / "AppActivity.java").read_text(encoding="utf-8")
    create = act[act.index("public void onCreate(Bundle savedInstanceState)"):act.index("super.onCreate(savedInstanceState)")]
    assert "savedInstanceState != null" in create and "Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY" in create
    assert "setIntent(new Intent(Intent.ACTION_MAIN).setClass(this, AppActivity.class))" in create
    # 링크 공유·앱 설정(TTWShell): 링크만 글 공유로, 플러그인이 없는 옛 앱에는 함수가 없고, 메서드가 없으면 UNSUPPORTED
    sh = r["shell"]
    assert sh["calls"] == [["launch", "", ""], ["shareText", "https://archi142857.github.io/tt-wizard/#t=jAA", "2026년 2학기 시간표 1"], ["openSettings", "", ""]]
    # 설치 뒤 첫 실행(TTWShell.launch, update167): 켤 때 한 번 묻는다. 옛 앱(메서드 없음), 못 물음, 플러그인 없음은 false, 웹에는 TTW_APP 이 없다
    assert r["firstRun"] == {"answers": [True, False, False, False, False], "asked": 1, "web": True}
    shell = (APP / "android" / "app" / "src" / "main" / "java" / "com" / "ttwizard" / "app" / "ShellPlugin.java").read_text(encoding="utf-8")
    assert 'new File(ctx.getNoBackupFilesDir(), "launched")' in shell  # 백업에 안 들어가는 자리의 표시(다시 깔면 없다)
    assert "first = info.firstInstallTime == info.lastUpdateTime;" in shell and "private static Boolean firstRun = null;" in shell  # 업데이트한 사람은 아니다, 프로세스마다 한 답
    assert sh["notLink"] == "no link" and sh["none"] == ["undefined", "undefined"]
    assert (sh["old"], sh["oldSettings"], sh["failed"]) == ("UNSUPPORTED", "UNSUPPORTED", "FAILED")
    # 로그인(TTWAuth, update111·209): 애플은 아이폰에만. 닫으면 null, 모르는 실패는 FAILED, 플러그인이 없으면 함수가 없다
    a = r["auth"]
    assert a["android"] == [{"idToken": "G", "email": "a@b.c", "name": "A"}, "undefined", "undefined", [["signIn", {"clientId": "ID"}], ["signOut", {}]]]
    assert a["ios"] == [{"idToken": "G", "email": "", "name": ""}, {"idToken": "A", "nonce": "n", "code": "c"}, [["signIn", {"clientId": "ID"}], ["signInApple", {}]]]
    assert a["closed"] == [None, None] and a["failed"] == [["OFFLINE", "FAILED"], ["NO_CONFIG", "FAILED"], ["FAILED", "FAILED"]]
    assert a["cut"] == [[cut, [["appleState", {"user": "001.a"}]]] for cut in (True, False, False, False)]
    assert a["none"] == ["undefined"] * 4
    # 공유 카드의 바로 보내기(TTWShare, update80): 곳 목록(아이콘은 data URL, 받는 것은 true 만), 링크는 글로·이미지는 base64 로 넘긴다.
    # 못 물으면 [](거절하지 않는다), 빈 글은 거절, iOS·옛 앱에는 함수가 없고, 메서드가 없으면 UNSUPPORTED, 그 앱이 없어졌으면 MISSING
    sr = r["share"]
    assert sr["list"] == [{"id": "kakao", "app": "카카오톡", "icon": "data:image/png;base64,iVBO", "text": True, "image": True},
                          {"id": "instagram-story", "app": "Instagram", "icon": "", "text": False, "image": True},
                          {"id": "sms", "app": "메시지", "icon": "", "text": False, "image": False}]
    assert sr["calls"] == [{"target": "kakao", "text": "https://archi142857.github.io/tt-wizard/#t=jAA"},
                           {"target": "instagram-story", "data": "iVBORw==", "name": "시간표 1"}]
    assert sr["empty"] == "nothing to share" and sr["none"] == ["undefined", "undefined", "undefined"]
    assert sr["old"] == [[], "UNSUPPORTED"] and sr["missing"] == [[], "MISSING"] and sr["odd"] == []
    # 홈 화면 위젯(TTWWidget): 자료를 JSON 글로 넘기고 같은 자료는 다시 부르지 않는다. 못 넘기면 false(다음에 다시), iOS·옛 앱에는 함수가 없다
    w = r["widgets"]
    assert w["sent"] == [True, True, True] and w["calls"] == ["item", "cls"] and w["text"] == "string"
    assert w["cyclic"] is False and w["failed"] == [False, 1] and w["retry"] == [False, 2]
    assert w["info"] == [{"placed": 2}, None] and w["none"] == ["undefined", "undefined"]
    # 앱 연결이 기기에 둔 값으로 위젯 자료를 만든다(대표 시간표·출발 지점·이동 기준·칸 색). 같으면 다시 안 부르고, 화면이 넘기기 시작하면 멈춘다
    ws = r["widgetStore"]
    assert ws["colors"] == "cls" and ws["terms"] == [["2099-1", "시간표 1", "2099-03-01"]]
    assert ws["monday"] == [["생명과학 1", "A동 104호", 12, "home", 0, "etc"], ["대학 글쓰기 1", "B동 303호", 20, "class", 5, "gen"]]
    assert ws["same"] == 1 and ws["flat"] == [10, 17] and ws["afterScreen"] == [4, 4]
    # 앱 테마(update78): 테마 탭에서 고른 것(ttw.scheme)과 그 해에 끈 이벤트 테마(ttw.themeOff)를 그대로 넘긴다. 없으면 기본(기기 설정)
    assert ws["theme"] == ["system", "", "dark", "xmas-2099"]
    # 대표 시간표가 없어도 출발·도착 지점은 넘긴다(자료의 첫 출발 후보. 동선 지도 위젯)
    assert ws["empty"] == {"v": 1, "colors": "item", "home": "HOME", "scheme": "system", "themeOff": "", "terms": []} and ws["noCampus"] == [None, None]
    assert ws["listening"] == [2, 0]  # 안드로이드: 상태 바와 위젯이 visibilitychange 를 듣는다. 위젯 플러그인이 없으면 듣지 않는다
    # 아이폰 동선 지도 위젯의 그림(update207): 달라는 차례대로 하나씩 넘기고(못 넣은 것은 세지 않는다) 끝을 알린다. 놓을 자리가 없는 날은 "" 로.
    # 작업자는 자료를 한 번 받고 끝나면 닫는다. 작업자가 안 되면 화면 쪽에서 그리고(여기서는 그 파일이 없어 못 그린다), 못 그린 것은 넘기지 않는다
    wm = r["widgetMaps"]
    assert wm["sent"] == [3, 3] and wm["calls"][:6] == ["maps", ["a", "P:a"], ["none", ""], ["full", "P:full"], ["b", "P:b"], "done"]
    assert wm["workers"] == [["blob:", 1, "basemap,campus,routes"]]
    assert wm["files"] == ["js/widget-map.js", "data/basemap.json", "data/campus.json", "data/routes.json"]
    assert wm["calls"][6:] == ["maps"] and wm["again"] == [0, 0]
    assert wm["broken"] == [0, ["maps", "done"], [["blob:", 1, "basemap,campus,routes"]]] and wm["old"] == -1 and wm["android"] == "undefined"
    assert wm["listening"] == 2  # 내릴 때(자료)와 돌아올 때(자료와 그림)
    # 이용 제한의 폰 알림(TTWNotify, update219): 네 값만 넘기고 빈 것은 지우기다. 못 넘겨도 화면에는 오류가 없다
    li = r["limit"]
    assert li["calls"] == [["limitWatch", {"uid": "u", "token": "t", "key": "k", "project": "p"}], ["limitWatch", {}], ["limitSeen", {"at": 5}], ["limitTold", {}]]
    assert li["told"] == 7 and li["failed"] == li["old"] == [None, None, 0] and li["none"] == "undefined"
    # 기기에 둔 값의 사본(TTWKeep, update265): 아이폰의 웹뷰가 저장 공간을 통째로 지워도 화면의 기록('ttw.' 열쇠)이 남는다
    k = r["keep"]
    rows = lambda **kw: json.dumps({f"ttw.{n}": json.dumps(v, ensure_ascii=False) for n, v in kw.items()}, ensure_ascii=False, separators=(",", ":"))
    assert k["first"] == [[], ["read", rows(a=1), rows(b=2)], "1"] and k["wrote"] == rows(a=1)  # 바뀌었을 때만 적는다
    # 켜 둔 동안 지워지면 화면이 빈 것을 읽기 전에 그대로 다시 적고 화면에 한 번 알린다(셋째 줄은 온 storage 까지 둘). 그사이 화면이 적은 것(tab)은 두고, 화면이 지운 것(old)은 돌아오지 않는다
    assert k["during"]["quiet"] == {"keys": []}
    assert k["during"]["seen"] == [[how, '["시간표"]', '"grad"', None, "1", told] for how, told in (("2초", 1), ("누르기", 1), ("글자", 1), ("다른 화면이 지움", 2), ("돌아오기", 1), ("내리기", 1))]
    assert k["during"]["wrote"] == [rows(list=["시간표"], tab="mine"), rows(list=["시간표"], tab="grad")]
    # 지워진 채로 켰다: 파일에서 되살린다
    kept = {"ttw-kept": "1", "ttw.list": '["시간표"]', "ttw.own": '"새것"', "ttw.sem": '"2026-W"'}
    assert k["back"] == [["list", "sem"], kept, kept]
    # 파일이 잠겼거나 답이 없으면 되살리지도 적지도 않는다(다음에 켤 때 다시). 깨진 글은 없는 것으로
    assert k["shut"] == [[[], ["read"], None], [[], ["read"], None], [[], ["read", "{}"], "1"]]
    assert k["dead"] == [[], [], {}]  # 아무것도 적히지 않는 저장 공간: 서로를 부르며 돌지 않고, 사본도 덮지 않는다
    assert k["retry"] == [rows(a=1)] * 2 and k["widget"] == ["시간표 1"] and k["none"] == ["undefined"] * 3  # none: 플러그인이 없는 옛 앱, 안드로이드, 웹
    # 나이대(TTWAge, update285): 물어야 하는 사람에게만 묻는다. 못 묻거나 답이 오지 않으면 로그인을 막지 않는다. 처음 켰을 때는 한 번만 묻고, 기기에는 물었다는 표시만 남는다
    a = r["age"]
    assert a["login"] == [[True, ["due", "ask"]], [False, ["due", "ask"]], [False, ["due"]]]
    assert a["failed"] == [[False, ["due"]], [False, ["due"]], [False, ["due", "ask"]]]
    assert a["first"] == [[["due", "ask"], [["ttw-age", "1"]]], [[], [["ttw-age", "1"]]]] and a["elsewhere"] == [["due"], []]
    assert a["none"] == ["undefined"] * 3


def test_android_app_update():
    """앱 안 업데이트(update118): Google Play 의 앱 내 업데이트(유연한 업데이트만). 권한을 더하지 않는다. 같은 판은 하루 한 번·'나중에' 뒤 3일 쉬고(UpdatePolicy,
    JUnit UpdatePolicyTest), 받은 것은 사용자가 앱을 내릴 때 깐다(이 앱이 연 창에 가려진 것·화면 꺼짐은 빼고). 화면은 native.js 의 TTW_APP.appUpdate·'ttw:app-update'"""
    java = APP / "android" / "app" / "src" / "main" / "java" / "com" / "ttwizard" / "app"
    plugin = (java / "UpdatePlugin.java").read_text(encoding="utf-8")
    assert '@CapacitorPlugin(name = "TTWUpdate")' in plugin and "permissions" not in plugin.split("@CapacitorPlugin")[1].split(")")[0]
    for m in ("state", "start", "complete", "shown", "later", "openStore"):
        assert f"public void {m}(PluginCall call)" in plugin
    assert "AppUpdateType.FLEXIBLE" in plugin and "AppUpdateType.IMMEDIATE" not in plugin  # 앱을 막는 업데이트(즉시)는 쓰지 않는다
    assert "UpdatePolicy.shouldAsk(" in plugin and "manager.completeUpdate()" in plugin
    # update154: 앱이 앞에 올 때 Play 의 창을 스스로 띄우지 않고 상태의 ask 로 화면의 팝업에 맡긴다. Play 의 창은 start(화면이 부를 때)에서만
    check = plugin.split("private void check()")[1].split("\n    }\n")[0]
    assert "startFlow(" not in check and plugin.count("startFlow(info, call)") == 1 and 'o.put("ask", ask);' in plugin
    assert '"market://details?id="' in plugin and '"https://play.google.com/store/apps/details?id="' in plugin and '"com.android.vending"' in plugin
    assert "return LauncherIcon.mayComeBack(getContext());" in plugin  # 이 앱이 연 창에 갔거나 화면 꺼짐·잠김·우리 작업 위의 다른 앱 화면이면 깔지 않는다(계절 아이콘과 같은 잣대)
    policy = (java / "UpdatePolicy.java").read_text(encoding="utf-8")
    assert "ASK_AGAIN_MS = DAY_MS" in policy and "REST_AFTER_DECLINE_MS = 3 * DAY_MS" in policy
    assert (APP / "android" / "app" / "src" / "test" / "java" / "com" / "ttwizard" / "app" / "UpdatePolicyTest.java").exists()
    main = (java / "AppActivity.java").read_text(encoding="utf-8")
    assert main.index("registerPlugin(UpdatePlugin.class)") < main.index("super.onCreate(savedInstanceState)")
    assert "public void startActivityForResult(Intent intent, int requestCode, Bundle options)" in main and "public void startIntentSenderForResult(" in main
    gradle = (APP / "android" / "app" / "build.gradle").read_text(encoding="utf-8")
    assert 'implementation "com.google.android.play:app-update:$playAppUpdateVersion"' in gradle
    native = (APP / "src" / "native.js").read_text(encoding="utf-8")
    assert "app.appUpdate = {" in native and 'TTWUpdate.addListener("state"' in native and 'new CustomEvent("ttw:app-update"' in native
    for m in ("state", "start", "complete", "shown", "later", "openStore"):
        assert f'pluginCall("TTWUpdate", "{m}"' in native
    assert "testDebugUnitTest" in (ROOT / ".github" / "workflows" / "app.yml").read_text(encoding="utf-8")


def test_android_plugins_permissions_and_links():
    """앱 안 플러그인(TTWImage 이미지 공유·저장, TTWShell 링크 공유·설정)이 등록돼 있고, 권한은 아래 적은 것뿐이다(더하려면 법무에 먼저 묻는다).
    시간표 링크(웹 앱 첫 주소)는 App Links 로 앱이 연다."""
    java = APP / "android" / "app" / "src" / "main" / "java" / "com" / "ttwizard" / "app"
    plugin = (java / "ImagePlugin.java").read_text(encoding="utf-8")
    assert "name = \"TTWImage\"" in plugin and "public void share(PluginCall call)" in plugin and "public void save(PluginCall call)" in plugin
    assert "public void info(PluginCall call)" in plugin and 'ret.put("save", true)' in plugin
    # 저장: 10 이상 MediaStore(권한 없음), 9 이하는 저장소 권한을 물어서. 거절은 DENIED, 그 밖은 FAILED
    assert "Build.VERSION_CODES.Q" in plugin and "MediaStore" in plugin and "getExternalStoragePublicDirectory" in plugin
    assert "Manifest.permission.WRITE_EXTERNAL_STORAGE" in plugin and "@PermissionCallback" in plugin and '"DENIED"' in plugin and '"FAILED"' in plugin
    assert "getCacheDir()" in plugin and ".fileprovider" in plugin
    shell = (java / "ShellPlugin.java").read_text(encoding="utf-8")
    assert '@CapacitorPlugin(name = "TTWShell")' in shell and "public void shareText(PluginCall call)" in shell and "public void openSettings(PluginCall call)" in shell
    assert '"text/plain"' in shell and "Intent.EXTRA_TEXT" in shell and "Settings.ACTION_APPLICATION_DETAILS_SETTINGS" in shell
    # 기기 글자 크기(update194): 웹뷰의 확대를 묶는 것과 배율을 넘기는 것은 늘 같이다(묶기만 하면 글자를 키운 사람의 화면 글자가 작아진다).
    # 화면을 부르기 전(load)에 넣고, 글자 크기를 바꾸면 액티비티가 새로 만들어져야 다시 읽는다(configChanges 에 fontScale 이 없어야 한다)
    load = shell.split("public void load() {", 1)[1].split("\n    }\n")[0]
    assert "setTextZoom(100)" in load and 'addJavascriptInterface(new Device(getContext().getResources().getConfiguration().fontScale), "TTWDevice")' in load
    assert "@JavascriptInterface\n        public float fontScale()" in shell and "window.TTWDevice.fontScale()" in (APP / "src" / "native.js").read_text(encoding="utf-8")
    # 공유 카드의 바로 보내기(TTWShare, update80): SDK 없이 공유 인텐트를 그 앱으로 좁힌다. 인스타 스토리의 ADD_TO_STORY(Facebook 앱 ID 필요)는 쓰지 않는다.
    # 곳 id 는 native.js 가 알리는 것과 같다. 이미지는 TTWImage 와 같은 캐시·FileProvider 로
    send = (java / "SharePlugin.java").read_text(encoding="utf-8")
    assert '@CapacitorPlugin(name = "TTWShare")' in send and "public void targets(PluginCall call)" in send and "public void send(PluginCall call)" in send
    ids = re.findall(r'\{ "([a-z-]+)", ', send)
    assert ids == ["kakao", "instagram-story", "instagram-dm", "sms"]
    native_js = (APP / "src" / "native.js").read_text(encoding="utf-8")
    assert all(f'"{i}"' in native_js for i in ids)
    assert "ADD_TO_STORY\")" not in send and "source_application" not in send and "Telephony.Sms.getDefaultSmsPackage" in send
    assert "ImagePlugin.cacheForShare(" in send and '"MISSING"' in send and '"FAILED"' in send
    main = (java / "AppActivity.java").read_text(encoding="utf-8")
    for name in ("ImagePlugin", "ShellPlugin", "SharePlugin"):
        assert main.index(f"registerPlugin({name}.class)") < main.index("super.onCreate(savedInstanceState)")
    manifest = (APP / "android" / "app" / "src" / "main" / "AndroidManifest.xml").read_text(encoding="utf-8")
    assert re.findall(r'<uses-permission android:name="([^"]+)"(?! tools:node="remove")', manifest) == [
        "android.permission.INTERNET", "android.permission.ACCESS_NETWORK_STATE",  # 연결 상태: update194(법무 12/15). 없으면 navigator.onLine 이 늘 참이다
        "android.permission.WRITE_EXTERNAL_STORAGE", "android.permission.POST_NOTIFICATIONS",  # 알림: update109(법무 11/13)
        "android.permission.RECEIVE_BOOT_COMPLETED",  # 폰을 켰을 때 알람을 다시 건다: update208(QA 12/17)
        "android.permission.SCHEDULE_EXACT_ALARM"]  # 수업 알림을 제때: 쓰는 사람이 폰 설정에서 켠다, update212(QA, 법무 12/17)
    # 앱 안 구글 로그인(update111)의 라이브러리가 들여오는 생체 인증 권한은 병합 매니페스트에서 뺀다
    assert re.findall(r'<uses-permission android:name="([^"]+)" tools:node="remove" />', manifest) == [
        "android.permission.USE_BIOMETRIC", "android.permission.USE_FINGERPRINT"]
    assert '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" />' in manifest
    # 다른 앱이 보이는 범위(안드로이드 11 이상): 바로 보내기 곳의 앱(카카오톡·인스타그램)과 문자 앱만. 모든 앱(QUERY_ALL_PACKAGES)은 보지 않는다
    queries = re.search(r"<queries>(.*?)</queries>", manifest, re.S).group(1)
    assert re.findall(r'<package android:name="([^"]+)" />', queries) == ["com.kakao.talk", "com.instagram.android", "com.samsung.android.lool"]
    assert re.findall(r'android:(?:name|scheme|mimeType)="([^"]+)"', re.sub(r"<package [^>]*/>", "", queries)) == [
        "android.intent.action.SENDTO", "smsto", "android.intent.action.VIEW", "text/calendar"]  # 캘린더 파일을 여는 앱(update104)
    assert "android.permission.QUERY_ALL_PACKAGES" not in manifest and manifest.count("<queries>") == 1
    paths = (APP / "android" / "app" / "src" / "main" / "res" / "xml" / "file_paths.xml").read_text(encoding="utf-8")
    assert '<cache-path name="my_cache_images" path="." />' in paths and 'android:authorities="${applicationId}.fileprovider"' in manifest
    # 보안 점검(update143): 바깥 저장소 전체(external-path)는 넘기지 않는다. 앱 전용 사진 폴더(Capacitor 의 사진 찍기)와 캐시뿐
    assert "<external-path" not in paths and '<external-files-path name="my_images" path="Pictures/" />' in paths
    assert re.findall(r"<([\w-]+-path) ", paths) == ["external-files-path", "cache-path"]
    # App Links: 웹 앱 첫 주소와 링크 미리보기 페이지 t/·f/(update163)만(path 셋). 같은 사이트의 다른 페이지(실측·고지문·처리방침)는 브라우저로 열려야 한다
    link = re.search(r'<intent-filter android:autoVerify="true">(.*?)</intent-filter>', manifest, re.S).group(1)
    assert 'android.intent.action.VIEW' in link and 'android.intent.category.BROWSABLE' in link and 'android.intent.category.DEFAULT' in link
    assert re.findall(r"<data ([^>]*)/>", link) == [f'android:scheme="https" android:host="archi142857.github.io" android:path="/tt-wizard/{p}" ' for p in ("", "t/", "f/")]
    for page in ("t", "f"):  # 앱 링크 경로마다 웹에 미리보기 페이지가 있다
        assert (ROOT / "web" / page / "index.html").exists(), page
    assert build_app.REMOTE == "https://archi142857.github.io/tt-wizard/"  # 화면이 만드는 링크의 주소(TTW_APP.remote)와 같은 곳


def test_native_projects_match_config():
    """앱 아이디·판·시작 화면 색·아이콘·개인정보 매니페스트가 서로 맞다(네이티브 파일을 손으로 고칠 때 깨지기 쉬운 것)."""
    config = json.loads((APP / "capacitor.config.json").read_text(encoding="utf-8"))
    # 앱을 켤 때 화면이 내려앉지 않게 페이지가 뜨기 전부터 전체 화면으로 그린다(update255, QA 12/26). 페이지의 viewport-fit 과 같은 값이어야 한다
    assert config["plugins"]["SystemBars"]["initialViewportFitValueHint"] == "cover"
    assert "viewport-fit=cover" in re.search(r'<meta name="viewport"[^>]*>', (ROOT / "web" / "index.html").read_text(encoding="utf-8")).group(0)
    app_id = config["appId"]
    gradle = (APP / "android" / "app" / "build.gradle").read_text(encoding="utf-8")
    pbx = (IOS / "App.xcodeproj" / "project.pbxproj").read_text(encoding="utf-8")
    assert f'applicationId "{app_id}"' in gradle and f'namespace = "{app_id}"' in gradle
    assert pbx.count(f"PRODUCT_BUNDLE_IDENTIFIER = {app_id};") == 2
    activity = APP / "android" / "app" / "src" / "main" / "java" / Path(*app_id.split(".")) / "AppActivity.java"
    assert activity.exists() and activity.read_text(encoding="utf-8").startswith(f"package {app_id};")
    assert not activity.with_name("MainActivity.java").exists()  # update108: 런처 별칭 이름이 됐다(클래스는 AppActivity)

    web_version = re.search(r'const APP_VERSION = "([^"]+)"', (ROOT / "web" / "js" / "app.js").read_text(encoding="utf-8")).group(1)
    android_version = re.search(r'versionName "([^"]+)"', gradle).group(1)
    ios_versions = set(re.findall(r"MARKETING_VERSION = ([^;]+);", pbx))
    lock = json.loads((APP / "package-lock.json").read_text(encoding="utf-8"))
    npm_versions = {json.loads((APP / "package.json").read_text(encoding="utf-8"))["version"], lock["version"], lock["packages"][""]["version"]}
    assert android_version == web_version and ios_versions == {web_version} and npm_versions == {web_version}, (
        f"웹 APP_VERSION {web_version} 에 맞춰 app/android/app/build.gradle versionName, iOS MARKETING_VERSION, "
        "app/package.json·package-lock.json 의 version 을 올리세요")
    assert int(re.search(r"targetSdkVersion = (\d+)", (APP / "android" / "variables.gradle").read_text(encoding="utf-8")).group(1)) >= 36
    assert pbx.count("TARGETED_DEVICE_FAMILY = 1;") == 6  # 처음에는 iPhone 만 (디자인 규칙 '스토어 등록 자료'). 앱, 위젯, 시험의 두 설정

    colors = {d: re.search(r"#[0-9A-Fa-f]{6}", (RES / d / "colors.xml").read_text(encoding="utf-8")).group(0).upper()
              for d in ("values", "values-night")}
    assert colors == {"values": "#EEF0FF", "values-night": "#16171B"}
    launch = json.loads((IOS / "App" / "Assets.xcassets" / "LaunchBackground.colorset" / "Contents.json").read_text(encoding="utf-8"))
    assert [c.get("appearances", [{}])[0].get("value", "any") for c in launch["colors"]] == ["any", "dark"]
    assert 'name="LaunchBackground"' in (IOS / "App" / "Base.lproj" / "LaunchScreen.storyboard").read_text(encoding="utf-8")

    for density in ("mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"):
        for name in ("ic_launcher", "ic_launcher_round", "ic_launcher_foreground", "ic_launcher_background", "ic_launcher_monochrome",
                     "ic_launcher_xmas", "ic_launcher_xmas_round", "ic_launcher_xmas_foreground", "ic_launcher_xmas_background"):
            assert (RES / f"mipmap-{density}" / f"{name}.png").exists(), (density, name)
        assert not list((RES / f"mipmap-night-{density}").glob("ic_launcher*"))  # 기기가 다크여도 라이트 판만(디자인 126판)
    assert "<monochrome" in (RES / "mipmap-anydpi-v26" / "ic_launcher.xml").read_text(encoding="utf-8")
    # 12월 계절 아이콘(디자인 125판): 앞면·뒷면만 크리스마스 판, 단색 층(테마 아이콘)은 기본 것 그대로
    for name in ("ic_launcher_xmas", "ic_launcher_xmas_round"):
        xml = (RES / "mipmap-anydpi-v26" / f"{name}.xml").read_text(encoding="utf-8")
        assert re.findall(r'android:drawable="@mipmap/(\w+)"', xml) == [
            "ic_launcher_xmas_background", "ic_launcher_xmas_foreground", "ic_launcher_monochrome"], name
    icon = json.loads((IOS / "App" / "Assets.xcassets" / "AppIcon.appiconset" / "Contents.json").read_text(encoding="utf-8"))
    assert [i.get("appearances", [{}])[0].get("value", "any") for i in icon["images"]] == ["any", "dark"]
    shots = IOS / "App" / "Assets.xcassets" / "AppIcon.appiconset"
    assert (shots / "AppIcon-1024-dark.png").read_bytes() == (shots / "AppIcon-1024.png").read_bytes()  # Dark 모양 칸에도 라이트 판

    info = plistlib.loads((IOS / "App" / "Info.plist").read_bytes())
    assert info["ITSAppUsesNonExemptEncryption"] is False and info["CFBundleDevelopmentRegion"] == "ko"
    # 사진에 저장(TTWImage.save, 공유 시트의 '이미지 저장'): 목적 문구가 없으면 그 자리에서 앱이 꺼진다(디자인 79판 문구)
    assert info["NSPhotoLibraryAddUsageDescription"] == "시간표와 로드맵 이미지를 사진에 저장할 때 필요해요."  # 라이팅 12/17
    # 시간표 링크로 앱 열기(Universal Links): 권한 파일이 앱 타깃 두 설정(Debug·Release)에 걸려 있다
    ent = plistlib.loads((IOS / "App" / "App.entitlements").read_bytes())
    assert ent == {"com.apple.developer.associated-domains": ["applinks:archi142857.github.io"],
                   "com.apple.security.application-groups": ["group.com.ttwizard.app"],  # 앱 그룹: 홈 화면 위젯과 나눠 쓰는 폴더(update207)
                   "com.apple.developer.applesignin": ["Default"],  # Apple 로그인(update209)
                   "com.apple.developer.declared-age-range": True}  # 애플이 주는 나이대(update285)
    assert pbx.count("CODE_SIGN_ENTITLEMENTS = App/App.entitlements;") == 2
    # 앱 안 플러그인(Swift): 컴파일 단계에 들고, 웹 화면이 뜨기 전에 등록하고, 이름이 안드로이드와 같다
    for name, js in (("ImagePlugin", "TTWImage"), ("ShellPlugin", "TTWShell"), ("WidgetPlugin", "TTWWidget"), ("NotifyPlugin", "TTWNotify"), ("AuthPlugin", "TTWAuth"), ("KeepPlugin", "TTWKeep"), ("AgePlugin", "TTWAge")):
        assert pbx.count(f"{name}.swift in Sources") == 2, name  # 빌드 파일 + Sources 단계(프로젝트 파일 전체는 test_ios.py)
        assert f'public let jsName = "{js}"' in (IOS / "App" / f"{name}.swift").read_text(encoding="utf-8")
    privacy = plistlib.loads((IOS / "App" / "PrivacyInfo.xcprivacy").read_bytes())
    # App Store 의 앱 개인정보 답과 같은 일곱(법무 12/17, 12/26): 로그인한 사람의 것 넷은 사람과 이어지고, 의견 보내기의 셋(글, 이미지, 앱 정보)은 이어지지 않는다.
    # 이름은 없다: 아이폰 앱은 애플에도 구글에도 이름을 달라고 하지 않는다
    head = "NSPrivacyCollectedDataType"
    kinds = {k[head][len(head):]: [p[len(head + "Purpose"):] for p in k[head + "Purposes"]] for k in privacy["NSPrivacyCollectedDataTypes"]}
    linked = {k[head][len(head):] for k in privacy["NSPrivacyCollectedDataTypes"] if k[head + "Linked"]}
    assert linked == {"EmailAddress", "UserID", "Contacts", "OtherUserContent"}
    assert kinds == {**{k: ["AppFunctionality"] for k in (*linked, "CustomerSupport", "PhotosorVideos")}, "OtherDiagnosticData": ["AppFunctionality", "Analytics"]}
    assert privacy["NSPrivacyTracking"] is False and not any(k[head + "Tracking"] for k in privacy["NSPrivacyCollectedDataTypes"])
    assert privacy["NSPrivacyAccessedAPITypes"][0]["NSPrivacyAccessedAPITypeReasons"] == ["CA92.1"]
    assert pbx.count("PrivacyInfo.xcprivacy in Resources") == 4  # 빌드 파일 + Resources 단계. 앱의 것과 위젯의 것
    swift = (IOS / "App" / "SceneDelegate.swift").read_text(encoding="utf-8")
    assert "rootViewController = MainViewController()" in swift and "allowsBackForwardNavigationGestures = true" in swift
    assert all(f"registerPluginInstance({name}())" in swift for name in ("ImagePlugin", "ShellPlugin", "KeepPlugin", "AgePlugin"))
    assert 'customClass="MainViewController"' in (IOS / "App" / "Base.lproj" / "Main.storyboard").read_text(encoding="utf-8")


def test_launcher_aliases_for_season_icon():
    """계절 앱 아이콘(update108, 디자인 125판): 런처 아이콘은 AppActivity 를 여는 별칭 둘이고, 12월·안드로이드 11 이상에서 앱이 안 보일 때만 바꾼다.
    기본 별칭 이름은 update108 전 앱 화면 이름(.MainActivity) 그대로라 업데이트해도 홈 화면 아이콘이 남는다."""
    java = APP / "android" / "app" / "src" / "main" / "java" / "com" / "ttwizard" / "app"
    manifest = (APP / "android" / "app" / "src" / "main" / "AndroidManifest.xml").read_text(encoding="utf-8")
    activities = re.findall(r"<activity\s(.*?)</activity>", manifest, re.S)
    assert len(activities) == 1 and 'android:name=".AppActivity"' in activities[0]
    assert "android.intent.category.LAUNCHER" not in activities[0] and 'android:autoVerify="true"' in activities[0]  # 링크는 별칭과 상관없이 늘 연다
    aliases = {re.search(r'android:name="([^"]+)"', a).group(1): a for a in re.findall(r"<activity-alias\s(.*?)</activity-alias>", manifest, re.S)}
    assert list(aliases) == [".MainActivity", ".MainActivityXmas"]
    want = {".MainActivity": ("true", "ic_launcher"), ".MainActivityXmas": ("false", "ic_launcher_xmas")}
    for name, (enabled, icon) in want.items():
        a = aliases[name]
        assert 'android:targetActivity=".AppActivity"' in a and 'android:exported="true"' in a and f'android:enabled="{enabled}"' in a, name
        assert f'android:icon="@mipmap/{icon}"' in a and f'android:roundIcon="@mipmap/{icon}_round"' in a, name
        assert "android.intent.action.MAIN" in a and "android.intent.category.LAUNCHER" in a, name
        assert 'android:label="@string/title_activity_main"' in a, name
    assert manifest.count("android.intent.category.LAUNCHER") == 2
    assert 'android:icon="@mipmap/ic_launcher"' in re.search(r"<application(.*?)>", manifest, re.S).group(1)  # 앱 정보·설정의 아이콘은 기본
    icon = (java / "LauncherIcon.java").read_text(encoding="utf-8")
    namespace = re.search(r'namespace = "([^"]+)"', (APP / "android" / "app" / "build.gradle").read_text(encoding="utf-8")).group(1)
    assert re.findall(r'static final String (?:DEFAULT|XMAS) = "([^"]+)"', icon) == [namespace + n for n in aliases]
    assert "sdk >= Build.VERSION_CODES.R && month == 12 ? XMAS : DEFAULT" in icon  # 12월 한 달, 안드로이드 11 이상
    # 1월에는 크리스마스 별칭을 매니페스트 값이 아니라 꺼짐으로 적는다(update255, QA 12/26: 매니페스트 값이면 그 별칭으로 연 작업이 최근 앱에 이름 없이 남고 눌러도 안 열린다).
    # 바꿀 때인지 보는 것과 바꾸는 것이 같은 표를 쓴다(다르면 받을 때마다 다시 바꾸려 한다)
    states = icon.split("static int[] states(int sdk, int month) {", 1)[1].split("\n    }\n")[0]
    assert "return new int[] { OFF, ON };" in states and "return new int[] { BACK, sdk >= Build.VERSION_CODES.R ? OFF : BACK };" in states
    assert icon.count("states(Build.VERSION.SDK_INT, month)") == 2 and "int firstState = want[xmas ? 1 : 0];" in icon and "int secondState = want[xmas ? 0 : 1];" in icon
    assert icon.count("PackageManager.DONT_KILL_APP") == 4 and "AppActivity.visible() || mayComeBack(c)" in icon
    assert "isInteractive()" in icon and "isKeyguardLocked()" in icon and icon.count("getAppTasks()") == 2
    # 끈 별칭으로 연 작업은 앱이 바로 치운다(update260, QA 12/26): 시스템은 1초 뒤에 치워서 그 사이에 돌아온 사람 앞에서 앱이 닫혔다. 이름이 같은 작업만
    change = icon.split("static void sync(Context c, int month) {", 1)[1].split("\n    }\n")[0]
    assert change.rindex("setComponentEnabledSetting(second, secondState,") < change.index("clearOld(c, second);") < change.index("Log.i(TAG, xmas")
    assert "if (off.equals(task.getTaskInfo().baseIntent.getComponent())) task.finishAndRemoveTask();" in icon and icon.count("finishAndRemoveTask()") == 1
    # 문자처럼 따로 열리는 앱에 공유한 동안에는 바꾸지 않는다(update194, QA 12/15: 바꾸면 돌아올 앱이 없어진다). 연 창에서 돌아올 때까지, 길어도 30분
    assert icon.split("static boolean mayComeBack(Context c) {", 1)[1].lstrip().startswith("if (AppActivity.leftForOwnWindow()) return true;")
    # 바꾸는 때: 앱 화면이 안 보이게 됐을 때와 위젯 받는 곳(0시 알람·시각 바뀜·앱 업데이트)
    app = (java / "AppActivity.java").read_text(encoding="utf-8")
    assert "if (!isChangingConfigurations()) LauncherIcon.sync(this);" in app
    assert "< (ownWindowOpen ? OWN_AWAY_MS : OWN_BACK_MS)" in app and "OWN_AWAY_MS = 30 * 60 * 1000L" in app
    assert "ownWindowOpen = false;" in app.split("public void onResume() {", 1)[1].split("\n    }\n")[0] and app.count("markOwnLaunch();") == 2
    updater = (java / "WidgetUpdater.java").read_text(encoding="utf-8")
    body = updater.split("public void onReceive(Context context, Intent intent) {", 1)[1]
    assert body.lstrip().startswith("if (LauncherIcon.due(context)) syncIcon(context.getApplicationContext());")
    # 방송은 앱이 열리는 때와 겹친다(update243, QA 12/25: 강제 중지한 앱을 12월에 처음 열면 BOOT_COMPLETED 가 화면보다 먼저 와서 앱이 닫혔다). 조금 있다가 보면 열리던 화면이 보여 지나간다
    wait = updater.split("private void syncIcon(Context app) {", 1)[1].split("\n    }\n")[0]
    assert "PendingResult hold = goAsync();" in wait and wait.index("LauncherIcon.sync(app);") < wait.index("hold.finish();") < wait.index("}, ICON_WAIT_MS);")
    assert updater.count("LauncherIcon.sync(") == 1 and "ICON_WAIT_MS = 3000;" in updater
    assert "if (!due(c, month) || AppActivity.visible() || mayComeBack(c)) return;" in icon
    # 위젯이 여는 화면은 별칭이 아니라 AppActivity(12월에 기본 별칭이 꺼져도 열린다)
    views = (java / "WidgetViews.java").read_text(encoding="utf-8")
    assert "c, AppActivity.class)" in views and "MainActivity.class" not in views


def test_release_workflow_keeps_key_secret():
    """출시 AAB(release 워크플로, update86): 손으로만 돌리고, 업로드 키는 저장소 비밀값으로만 받아 단계의 env 로 넘기며(명령 줄·로그에 비밀값을 쓰지 않는다),
    키 파일은 저장소 폴더 밖(RUNNER_TEMP)에 풀었다가 늘 지운다. versionCode 는 실행 번호 + 100, build.gradle 은 환경 변수로만 서명한다."""
    text = (ROOT / ".github" / "workflows" / "release.yml").read_text(encoding="utf-8")
    assert re.search(r"^on:\n  workflow_dispatch:", text, re.M) and "pull_request" not in text and "push:" not in text
    assert "permissions:\n  contents: read" in text
    names = {"TTW_KEYSTORE_BASE64", "TTW_KEYSTORE_PASSWORD", "TTW_KEY_ALIAS", "TTW_KEY_PASSWORD",
             "FIREBASE_WEB_CONFIG"}  # 웹 앱 구성(공개 값)을 비밀값 탭에 넣었을 때도 읽게(update113)
    uses = re.findall(r"\$\{\{\s*secrets\.(\w+)\s*\}\}", text)
    assert set(uses) == names
    for line in text.splitlines():  # 비밀값은 env 의 'NAME: ${{ secrets.X }}' 줄에서만
        if "secrets." in line and not line.lstrip().startswith("#"):
            assert re.fullmatch(r"\s+[A-Z_]+: \$\{\{ secrets\.[A-Z_0-9]+ \}\}", line), line
    run_lines = [l for l in text.splitlines() if "echo" in l]
    assert not [l for l in run_lines if re.search(r"\$(KEYSTORE|STORE_PASSWORD|KEY_PASSWORD|KEY_ALIAS|TTW_KEYSTORE_PASSWORD|TTW_KEY_PASSWORD)\b", l)]
    assert 'base64 -d > "$RUNNER_TEMP/upload-key.jks"' in text and "TTW_KEYSTORE_FILE=$RUNNER_TEMP/upload-key.jks" in text
    assert "export TTW_VERSION_CODE=$((GITHUB_RUN_NUMBER + 100))" in text and "./gradlew bundleRelease" in text
    assert 'jarsigner -verify "$aab" | grep -q "jar verified."' in text
    assert "path: app/android/app/build/outputs/bundle/release/app-release.aab" in text
    assert re.search(r"- name: Remove key file\n\s+if: always\(\)\n\s+run: rm -f \"\$RUNNER_TEMP/upload-key.jks\"", text)
    gradle = (APP / "android" / "app" / "build.gradle").read_text(encoding="utf-8")
    assert 'versionCode((System.getenv("TTW_VERSION_CODE") ?: "1") as Integer)' in gradle
    for env in ("TTW_KEYSTORE_FILE", "TTW_KEYSTORE_PASSWORD", "TTW_KEY_ALIAS", "TTW_KEY_PASSWORD"):
        assert f'System.getenv("{env}")' in gradle
    assert not re.search(r"(storePassword|keyPassword)\s+['\"]", gradle)  # 비밀번호를 글로 적지 않는다
    ignore = (ROOT / ".gitignore").read_text(encoding="utf-8").splitlines()
    assert "*.jks" in ignore and "*.keystore" in ignore


def test_notice_sentences_are_formal():
    """고지문의 한국어 문장은 -ㅂ니다 체로 쓴다(사용자 11/7: 처리방침·오픈소스 고지문처럼 법무 성격의 글. 앱 화면 글은 해요체 그대로).
    '다.' 로 끝나는 한국어 줄은 '니다.' 로 끝난다(줄 앞의 짧은 이름·목록 줄은 문장이 아니라 보지 않는다)"""
    files = sorted((ROOT / "web" / "licenses").glob("*.txt")) + sorted((ROOT / "licenses").glob("*.txt"))
    assert files
    for f in files:
        for line in f.read_text(encoding="utf-8").splitlines():
            text = line.rstrip()
            if re.search(r"[가-힣]", text) and text.endswith("다."):
                assert text.endswith("니다."), (f.name, text)

