"""폰 홈 화면 설치(PWA): 매니페스트·아이콘·서비스 워커가 서로 맞는지."""

import json
import re
import shutil
import struct
import subprocess
from pathlib import Path

import pytest

WEB = Path(__file__).resolve().parent.parent / "web"


def png_size(path: Path) -> tuple[int, int]:
    head = path.read_bytes()[:24]
    assert head[:8] == b"\x89PNG\r\n\x1a\n", path
    return struct.unpack(">II", head[16:24])


def test_manifest_icons_exist_with_declared_sizes():
    m = json.loads((WEB / "manifest.webmanifest").read_text(encoding="utf-8"))
    assert m["display"] == "standalone" and m["start_url"] == m["scope"] == "./"
    assert {i.get("purpose", "any") for i in m["icons"]} == {"any", "maskable"}
    for icon in m["icons"]:
        w, h = map(int, icon["sizes"].split("x"))
        assert png_size(WEB / icon["src"]) == (w, h)
    assert any(i["sizes"] == "512x512" for i in m["icons"]) and any(i["sizes"] == "192x192" for i in m["icons"])


def test_web_and_app_point_at_each_other():
    """웹 매니페스트의 related_applications 와 앱의 asset_statements(update198). 둘이 맞아야 안드로이드 크롬의 웹이 앱이 깔렸는지 안다"""
    m = json.loads((WEB / "manifest.webmanifest").read_text(encoding="utf-8"))
    app = WEB.parent / "app"
    app_id = json.loads((app / "capacitor.config.json").read_text(encoding="utf-8"))["appId"]
    assert m["related_applications"] == [{"platform": "play", "id": app_id, "url": f"https://play.google.com/store/apps/details?id={app_id}"}]
    assert m["prefer_related_applications"] is False  # 참이면 크롬이 홈 화면에 추가 대신 스토어를 권한다
    res = (app / "android" / "app" / "src" / "main" / "res" / "values" / "strings.xml").read_text(encoding="utf-8")
    raw = re.search(r'<string name="asset_statements" translatable="false">(.*?)</string>', res).group(1)
    assert '"' not in raw.replace('\\"', "")  # 따옴표는 모두 \" 로(아니면 안드로이드가 지운다)
    links = (WEB.parent / "scripts" / "build_app.py").read_text(encoding="utf-8")
    site = re.search(r'^REMOTE = "(https://[^/"]+)/', links, re.M).group(1)
    assert json.loads(raw.replace('\\"', '"')) == [
        {"relation": ["delegate_permission/common.handle_all_urls"], "target": {"namespace": "web", "site": site}}]
    manifest = (app / "android" / "app" / "src" / "main" / "AndroidManifest.xml").read_text(encoding="utf-8")
    head = manifest[manifest.index("<application"):manifest.index("<activity")]  # 앱 전체의 값이라 화면 안이 아니라 application 바로 아래
    assert '<meta-data android:name="asset_statements" android:resource="@string/asset_statements" />' in head


def test_index_links_manifest_and_icons():
    html = (WEB / "index.html").read_text(encoding="utf-8")
    for href in re.findall(r'<link rel="(?:manifest|icon|apple-touch-icon)" href="([^"]+)"', html):
        assert (WEB / href).exists(), href
    assert 'rel="manifest"' in html and 'rel="apple-touch-icon"' in html
    assert png_size(WEB / "icons" / "apple-touch-icon.png") == (180, 180)


def test_service_worker_precache_list():
    sw = (WEB / "sw.js").read_text(encoding="utf-8")
    shell = re.findall(r'"([^"]+)"', re.search(r"const SHELL = \[(.*?)\];", sw, re.S).group(1))
    assert "./" in shell and "index.html" in shell and "js/engine.js" in shell and "js/search-worker.js" in shell and "js/search.js" in shell and "js/timetables.js" in shell
    for path in shell:
        if path == "./" or path.startswith("data/"):  # data/ 는 export_web.py 가 만든다
            continue
        assert (WEB / path).exists(), path
    # 지도 타일(다른 사이트)과 큰 모델 파일은 다루지 않는다
    assert "url.origin !== self.location.origin" in sw and '["/model/", "/intro/"].some((x) => url.pathname.includes(x))' in sw  # 큰 모델과 한 번 보는 소개 그림은 저장하지 않는다


@pytest.mark.skipif(shutil.which("node") is None, reason="node 없음")
def test_service_worker_keeps_the_opening_coursebook():
    """update251: 설치할 때 켤 때 여는 학기(semesters.json 의 current)의 편람도 저장한다. 계절학기 편람이 나온 동안에는 셸의 courses.json 이 그 학기가 아니다"""
    def install(books):
        run = subprocess.run(["node", str(WEB.parent / "tests" / "sw_runner.mjs"), str(WEB / "sw.js"), books if books == "-" else json.dumps(books)],
                             capture_output=True, text=True, encoding="utf-8", check=True)
        got = json.loads(run.stdout)
        assert got["skipped"] == 1 and {"js/app.js", "data/courses.json"} <= set(got["files"])
        return [f for f in got["files"] if f.startswith("data/semesters/")]
    books = [["2026-W", "courses.json"], ["2026-2", "semesters/2026-2.json"], ["2026-S", "semesters/2026-S.json"]]
    assert install({"current": "2026-2", "list": books}) == ["data/semesters/2026-2.json"]
    assert install({"current": "2027-1", "list": [["2027-1", "courses.json"], *books[1:]]}) == []
    assert install("-") == []  # 목록을 못 받아도 설치는 끝난다


def test_service_worker_skips_stale_browser_cache():
    """배포 직후에도 새 파일: 서버에 바뀌었는지 묻고, 판(?v=)을 뗀 주소로 파일마다 하나만 저장한다."""
    sw = (WEB / "sw.js").read_text(encoding="utf-8")
    assert 'fetch(req, { cache: "no-cache" })' in sw and 'cache: "reload"' in sw
    assert "cache.put(key," in sw and "cache.match(key)" in sw and 'u.search = ""' in sw


def test_service_worker_caches_fonts():
    """글꼴(Pretendard CDN)은 캐시 먼저, 셸 캐시 이름을 올려도 지우지 않는다. 화면이 부르는 주소와 같아야 한다."""
    sw = (WEB / "sw.js").read_text(encoding="utf-8")
    html = (WEB / "index.html").read_text(encoding="utf-8")
    prefix = re.search(r'const FONT_PREFIX = "([^"]+)"', sw).group(1)
    assert prefix in html, "index.html 의 글꼴 주소가 바뀌면 sw.js 의 FONT_PREFIX 도 바꾼다"
    assert "k !== FONT_CACHE" in sw and "fontFirst(event)" in sw
