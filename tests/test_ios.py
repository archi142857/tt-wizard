"""아이폰 앱(app/ios)과 그것을 짓고 올리는 스크립트·워크플로 (백엔드 update207).

이 PC 와 pytest 가 도는 곳에는 Swift 컴파일러가 없다. 컴파일과 시뮬레이터 시험은 Actions 의 app 워크플로가 하고,
여기서는 글로 확인할 수 있는 것만 본다: 프로젝트 파일, 플러그인의 약속, 위젯의 글과 색이 안드로이드와 같은지, 권한, 열쇠를 쓰는 워크플로의 모양, 스크립트의 문법."""
import ast
import base64
import os
import plistlib
import re
import shutil
import struct
import subprocess
import sys
import zlib
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
IOS = ROOT / "app" / "ios" / "App"
ANDROID = ROOT / "app" / "android" / "app" / "src" / "main"
JAVA = ANDROID / "java" / "com" / "ttwizard" / "app"
FLOWS = ROOT / ".github" / "workflows"
SCRIPTS = ROOT / "scripts"
sys.path.insert(0, str(SCRIPTS))
import build_app  # noqa: E402
import ios_errors  # noqa: E402
import ios_logo  # noqa: E402

TEAM = "77K5Y9QD33"


def test_image_plugin_shares_calendar_files():
    """캘린더 파일은 공유 시트로 보낸다(웹뷰가 내려받기를 하지 않아서 이 길뿐이다). 받는 것은 안드로이드처럼 text/calendar 하나, 다른 것은 UNSUPPORTED"""
    swift = (IOS / "App" / "ImagePlugin.swift").read_text(encoding="utf-8")
    declared = re.findall(r'CAPPluginMethod\(name: "(\w+)"', swift)
    assert declared == ["share", "shareFile", "openCalendar", "save", "pick", "info"]
    for name in declared:  # 적어 둔 이름마다 함수가 있다(없으면 부를 때 앱이 꺼진다)
        assert f"@objc func {name}(_ call: CAPPluginCall)" in swift, name
    assert 'mime == "text/calendar" ? ".ics" : nil' in swift and 'call.reject("unsupported type", "UNSUPPORTED")' in swift
    assert '"saveFile"' not in swift  # 다운로드 폴더가 없다: canSaveFile 이 거짓이라 화면은 '파일로 저장'을 두지 않는다


def test_image_picker_has_no_camera():
    """이미지 고르기(update257): 시스템이 띄우는 사진 고르기와 파일 고르기만 쓴다. 고른 것만 받아서 권한을 묻지 않고, 카메라를 쓰지 않아 권한 글도 없다(법무 12/26).
    줄이는 것은 app/ios/App/Tests/PickTests.swift 가, 고르는 창은 둘러보기(scripts/ios_tour.py)가 본다"""
    plugin, picture = (source(f"App/{f}.swift") for f in ("ImagePlugin", "PickedImage"))
    assert "PHPickerConfiguration()" in plugin and "asked.filter = .images" in plugin and "photoLibrary:" not in plugin  # photoLibrary 를 주면 사진 접근 권한이 든다
    assert "UIDocumentPickerViewController(forOpeningContentTypes: [.png], asCopy: true)" in plugin and "removeItem(at: url)" in plugin  # 복사된 파일은 남기지 않는다
    assert '"pick": true' in plugin  # native.js 의 TTW_APP.canPickImages
    everything = "\n".join(p.read_text(encoding="utf-8") for p in (IOS / "App").glob("*.swift"))
    info = source("App/Info.plist")
    assert "UIImagePickerController" not in everything and "AVCapture" not in everything and "NSCameraUsageDescription" not in info and "NSPhotoLibraryUsageDescription" not in info
    # 창을 어떻게 닫아도 화면이 답을 듣는다
    for end in ("didFinishPicking", "didPickDocumentsAt", "documentPickerWasCancelled", "presentationControllerDidDismiss"):
        assert end in plugin, end
    side = re.search(r"static let side = ([\d.]+)", picture).group(1)
    assert f"const IMAGE_SIDE = {float(side):.0f};" in (ROOT / "web" / "js" / "account.js").read_text(encoding="utf-8")


def test_calendar_page_stays_on_the_phone():
    """캘린더에 추가(update215): 앱이 이 폰 안(127.0.0.1)에서만 파일을 건네고 앱 안 Safari 가 그 주소를 연다. 캘린더 권한은 묻지 않는다(법무: 파일과 공유 창만).
    받고 주는 것은 app/ios/App/Tests/CalendarTests.swift 가, 실제로 들어가는지는 둘러보기(scripts/ios_tour.py)가 본다"""
    page, plugin = ((IOS / "App" / f).read_text(encoding="utf-8") for f in ("CalendarPage.swift", "ImagePlugin.swift"))
    assert 'name.sin_addr.s_addr = inet_addr("127.0.0.1")' in page and 'URL(string: "http://127.0.0.1:\\(self.port)/\\(self.key)/")' in page and "INADDR_ANY" not in page  # 같은 와이파이의 다른 기기에는 안 보인다
    assert "key: String = UUID().uuidString.lowercased()" in page and "no-store" in page  # 폰의 다른 앱은 주소를 맞히지 못한다
    html = re.search(r'static let html = """\n(.+?)\n    """', page, flags=re.S).group(1)
    assert re.findall(r'href="([^"]+)"', html) == ["done", "timetable.ics"] and "http" not in html and "src=" not in html  # 밖에서 받는 것이 없다
    assert "animation: show 1ms 1.5s backwards" in html and "@keyframes show { from { visibility: hidden; } }" in html  # 글은 넣는 창으로 넘어간 뒤에(라이팅, 디자인 12/17)
    assert ">창 다시 열기</a>" in html and '"창 다시 열기"' in (SCRIPTS / "ios_tour.py").read_text(encoding="utf-8")  # 둘러보기가 누르는 글과 같다
    assert "SFSafariViewController(url: url)" in plugin and 'call.reject("no page", "FAILED")' in plugin
    everything = "\n".join(p.read_text(encoding="utf-8") for p in (IOS / "App").glob("*.swift"))
    assert "EventKit" not in everything and "NSCalendars" not in (IOS / "App" / "Info.plist").read_text(encoding="utf-8")


def test_shell_scripts_parse():
    """맥 실행기에서만 도는 스크립트라 여기서는 문법만 본다(맥의 bash 는 3.2 라 새 문법을 쓰지 않는다)"""
    bash = shutil.which("bash")
    if not bash or b"GNU bash" not in subprocess.run([bash, "--version"], capture_output=True).stdout:
        pytest.skip("bash 가 없다")
    names = ("ios_xcode.sh", "ios_archive.sh", "ios_export.sh", "ios_lock.sh", "ios_test.sh")
    for name in names:
        text = (SCRIPTS / name).read_bytes()
        assert text.startswith(b"#!/usr/bin/env bash\n") and b"\r" not in text and b"set -euo pipefail" in text, name
        assert not re.search(rb"declare -A|mapfile|readarray|\$\{\w+,,\}|\$\{\w+\^\^\}", text), name
        done = subprocess.run([bash, "-n"], input=text, capture_output=True)
        assert done.returncode == 0, (name, done.stderr.decode("utf-8", "replace"))


def release_jobs() -> tuple[str, dict[str, str]]:
    """ios-release.yml → (머리, 작업 이름마다의 글)"""
    head, jobs = (FLOWS / "ios-release.yml").read_text(encoding="utf-8").split("\njobs:\n")
    parts = re.split(r"^  (\w+):\n", jobs, flags=re.M)
    assert parts[0] == ""
    return head, dict(zip(parts[1::2], parts[2::2]))


def test_release_workflow_keeps_the_key_apart():
    """App Store Connect 열쇠는 환경 app-store 의 두 작업에서만, 파일은 임시 폴더에만. 남이 만든 액션과 npm 은 그 작업에서 돌지 않는다"""
    head, jobs = release_jobs()
    assert re.search(r"^on:\n  workflow_dispatch:\n    inputs:\n      mac:\n(?:        .+\n)+\npermissions:\n  contents: read\n", head, re.M)  # 손으로만(고르는 것은 맥 하나), 읽기 권한만
    assert f"  TEAM: {TEAM} " in head
    assert list(jobs) == ["lock", "build", "testflight"]
    assert "ASC_" not in jobs["build"] and "environment:" not in jobs["build"]
    assert "    needs: lock\n" in jobs["build"] and "    needs: build\n" in jobs["testflight"]
    for name in ("lock", "testflight"):
        job = jobs[name]
        assert "    environment: app-store\n" in job, name
        assert "npm" not in job and "npx" not in job and "python scripts" not in job, name
        # 열쇠 글은 단계의 환경 변수로만 받고(스크립트 글에 끼워 넣지 않는다), 파일은 끝나면 지운다
        for run in re.findall(r"run: (?:\|\n((?:          .*\n|\n)+)|(.+))", job):
            assert "secrets." not in "".join(run), name
        assert "$RUNNER_TEMP/asc-key.p8" in job and "umask 077" in job, name
    uses = re.findall(r"uses: (\S+)", "".join(jobs.values()))
    assert uses and all(u.startswith("actions/") for u in uses), uses
    assert """trap 'rm -f "$RUNNER_TEMP/asc-key.p8"' EXIT""" in jobs["lock"]
    flight = jobs["testflight"]
    assert flight.rstrip().endswith('if: always()\n        run: rm -f "$RUNNER_TEMP/asc-key.p8"')
    assert "*.p8" in (ROOT / ".gitignore").read_text(encoding="utf-8").splitlines()
    # 올리기 전에 배포 서명에 든 권한을 본다
    assert flight.index("ios_export.sh export") < flight.index("ios_export.sh upload")


def test_release_locks_the_archive():
    """공개 저장소의 산출물은 GitHub 에 로그인한 사람이면 누구나 받는다. 앱 묶음은 잠가서 올리고 testflight 만 연다(애플 개발자 약관 7.6, 법무 12/17)"""
    _, jobs = release_jobs()
    build, flight = jobs["build"], jobs["testflight"]
    files = re.findall(r"uses: actions/upload-artifact\S*\n        with:\n(?:          .*\n)*?          path: (.+)\n", "".join(jobs.values()))
    assert files == ["${{ runner.temp }}/App.xcarchive.locked"] and "retention-days: 1\n" in build
    assert 'CERT: ${{ needs.lock.outputs.cert }}' in build and 'ios_lock.sh lock "$CERT"' in build
    assert build.index("ios_archive.sh") < build.index("ios_lock.sh lock") < build.index("upload-artifact")
    assert "cert: ${{ steps.cert.outputs.cert }}" in jobs["lock"] and "ios_lock.sh cert" in jobs["lock"]
    assert flight.index("download-artifact") < flight.index("ios_lock.sh open") < flight.index("ios_export.sh export")
    # app 워크플로는 앱 묶음을 올리지 않고, 맥에서도 잠기고 열리는지만 본다
    app = (FLOWS / "app.yml").read_text(encoding="utf-8")
    assert "run: bash scripts/ios_lock.sh try\n" in app
    assert re.findall(r"          path: (.+)\n", app.split("\n  ios:\n")[1]) == ["${{ runner.temp }}/shots"]


def test_lock_opens_only_with_the_same_key(tmp_path):
    """잠그고 여는 스크립트를 그대로 돌려 본다: 워크플로처럼 자물쇠 한 줄로 잠그고 그 키로만 열린다"""
    bash = shutil.which("bash")
    if not bash or b"GNU bash" not in subprocess.run([bash, "--version"], capture_output=True).stdout:
        pytest.skip("bash 가 없다")
    if subprocess.run([bash, "-c", "openssl version"], capture_output=True).returncode:
        pytest.skip("openssl 이 없다")
    run = lambda *a: subprocess.run([bash, (SCRIPTS / "ios_lock.sh").as_posix(), *a], capture_output=True, cwd=tmp_path, timeout=600)
    done = run("try")
    assert done.returncode == 0 and "통과" in done.stdout.decode("utf-8"), done.stderr.decode("utf-8", "replace")
    make = "openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -pkeyopt ec_param_enc:named_curve -out key.p8"
    assert subprocess.run([bash, "-c", make], capture_output=True, cwd=tmp_path).returncode == 0
    made = run("cert", "key.p8").stdout.decode("ascii")
    assert re.fullmatch(r"[A-Za-z0-9+/]{400,}={0,2}\n", made)  # 한 줄: 작업의 출력으로 넘긴다
    assert b"PRIVATE" not in base64.b64decode(made) and b"BEGIN CERTIFICATE" in base64.b64decode(made)
    text = bytes(range(256)) * 40 + b"\r\n\n"
    (tmp_path / "in").write_bytes(text)
    assert run("lock", made.strip(), "in", "locked").returncode == 0
    assert text[:64] not in (tmp_path / "locked").read_bytes()
    assert run("open", "key.p8", "locked", "out").returncode == 0 and (tmp_path / "out").read_bytes() == text
    assert run("lock", "", "in", "none").returncode == 1 and not (tmp_path / "none").exists()  # 앞 작업이 자물쇠를 못 넘겼다


def test_apple_logo_is_fetched_only_for_the_iphone_app():
    """로그인 버튼의 Apple 로고는 저장소에 두지 않고 아이폰 앱을 지을 때 애플에서 받아 그 묶음에만 넣는다(법무 12/17)"""
    for folder in ("web", "app/assets", "app/src", "app/android", "licenses"):
        assert not [p for p in (ROOT / folder).rglob("*") if "apple-logo" in p.name], folder
    _, jobs = release_jobs()
    app = (FLOWS / "app.yml").read_text(encoding="utf-8")
    tour = (FLOWS / "ios-tour.yml").read_text(encoding="utf-8")
    for job, build in ((jobs["build"], "ios_archive.sh"), (app.split("\n  ios:\n")[1], "xcodebuild -project"), (tour, "ios_tour.py build")):
        assert job.index("npx cap sync ios") < job.index("run: python scripts/ios_logo.py\n") < job.index(build)
    users = {p.name for p in FLOWS.glob("*.yml") if "ios_logo" in p.read_text(encoding="utf-8")}
    assert users == {"app.yml", "ios-release.yml", "ios-tour.yml"} and "ios_logo" not in app.split("\n  ios:\n")[0]
    assert ios_logo.PUBLIC == IOS / "App" / "public"  # 넣는 자리는 아이폰 묶음 하나. 저장소에는 안 들어간다
    assert "App/App/public" in (ROOT / "app" / "ios" / ".gitignore").read_text(encoding="utf-8").splitlines()
    assert "public/icons/apple-logo.svg" in (SCRIPTS / "ios_archive.sh").read_text(encoding="utf-8")


def test_apple_logo_comes_out_of_the_image_as_it_is():
    """dmg 에서 이름이 맞는 SVG 하나를 바이트 그대로 꺼낸다(지어낸 묶음으로). 묶음의 지문이 다르면 멈춘다"""
    def svg(title: str) -> bytes:
        return f'<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg"><title>{title}</title></svg>\n'.encode()

    def dmg(files: list[bytes]) -> bytes:
        blocks = [b"".join(f.ljust(4096, b"\0") for f in files[:1]), b"".join(f.ljust(4096, b"\0") for f in files[1:])]
        pressed = zlib.compress(blocks[1])
        chunks = [(2, 0, 8, 0, 0), (1, 8, len(blocks[0]) // 512, 0, len(blocks[0])),  # 빈 자리, 그대로 둔 덩이, 누른 덩이, 끝
                  (0x80000005, 8 + len(blocks[0]) // 512, len(blocks[1]) // 512, len(blocks[0]), len(pressed)), (0xFFFFFFFF, 0, 0, 0, 0)]
        table = b"mish" + struct.pack(">IQQQ", 1, 0, 0, 0) + bytes(168) + struct.pack(">I", len(chunks))
        table += b"".join(struct.pack(">IIQQQQ", kind, 0, *rest) for kind, *rest in chunks)
        body = blocks[0] + pressed
        plist = plistlib.dumps({"resource-fork": {"blkx": [{"Data": table}]}})
        return body + plist + (b"koly" + bytes(212) + struct.pack(">QQ", len(body), len(plist))).ljust(512, b"\0")

    want = svg(ios_logo.TITLE)
    made = dmg([svg("Left White Logo Medium"), want, svg("Black Logo Square")])
    assert ios_logo.pick(ios_logo.unpack(made)) == want
    for wrong in ([want, want], [svg("x"), svg("y")]):  # 둘이거나 없으면 고르지 않는다
        with pytest.raises(SystemExit):
            ios_logo.pick(ios_logo.unpack(dmg(wrong)))
    with pytest.raises(SystemExit, match="법무"):
        ios_logo.check(made)
    with pytest.raises(SystemExit):
        ios_logo.unpack(b"<html>" * 200)


def test_iphone_app_leaves_the_map_out():
    """수치지형도로 만든 지도 자료(바탕 지도, 길)가 든 앱을 애플에 올리면 국외반출이다(TestFlight 도, 법무 12/17). 아이폰 앱은 넣지 않고 짓고 웹에서 받는다(update213)"""
    _, jobs = release_jobs()
    step = "- name: Bundle web screens into the app\n"
    assert step + "        run: python scripts/build_app.py --no-map\n" in jobs["build"]
    tried = (FLOWS / "app.yml").read_text(encoding="utf-8").split("\n  ios:\n")[1]  # 시험도 올릴 때와 같은 묶음으로
    assert re.search(step + r"(        #.*\n)?        run: python scripts/build_app\.py --no-map\n", tried)
    assert build_app.MAP_DATA == ("data/basemap.json", "data/routes.json")


def test_export_stops_when_the_map_is_inside(tmp_path):
    """ios_export.sh 를 가짜 xcodebuild 로 돌려 본다: 묶음에 지도 자료가 하나라도 들어 있으면 내보내기도 올리기도 하지 않는다"""
    bash = shutil.which("bash")
    if not bash or b"GNU bash" not in subprocess.run([bash, "--version"], capture_output=True).stdout:
        pytest.skip("bash 가 없다")
    tools = tmp_path / "bin"
    tools.mkdir()
    (tools / "xcodebuild").write_text('#!/usr/bin/env bash\necho "EXPORT"\nexit 7\n', encoding="utf-8", newline="\n")  # 여기까지 왔으면 애플에 보내려 한 것
    (tools / "xcodebuild").chmod(0o755)
    data = tmp_path / "App.xcarchive" / "Products" / "Applications" / "App.app" / "public" / "data"
    data.mkdir(parents=True)
    (data.parent / "index.html").write_text("x", encoding="utf-8")
    (data / "campus.json").write_text("{}", encoding="utf-8")

    def run(mode: str) -> tuple[int, str]:
        line = f'PATH="$(pwd)/bin:$PATH"; bash "$1" {mode} App.xcarchive key.p8 TEAM'
        done = subprocess.run([bash, "-c", line, "x", (SCRIPTS / "ios_export.sh").as_posix()], cwd=tmp_path,
                              env={**os.environ, "KEY_ID": "K", "ISSUER_ID": "I"}, capture_output=True)
        return done.returncode, done.stdout.decode("utf-8", "replace")

    for mode in ("export", "upload"):
        assert run(mode) == (7, "EXPORT\n")
    for rel in build_app.MAP_DATA:
        inside = data.parent / rel
        inside.write_text("{}", encoding="utf-8")
        for mode in ("export", "upload"):
            code, said = run(mode)
            assert code == 1 and "EXPORT" not in said and f"보내지 않는다: {inside.name}" in said, (mode, said)
        inside.unlink()


def test_archive_stops_when_an_old_iphone_could_not_open_it(tmp_path):
    """ios_archive.sh 를 가짜 xcodebuild 와 otool 로 돌려 본다: iOS 26 에 생긴 틀(나이대, update285)이 꼭 있어야 하는 것으로 걸렸거나 아예 빠졌으면 멈춘다"""
    bash = shutil.which("bash")
    if not bash or b"GNU bash" not in subprocess.run([bash, "--version"], capture_output=True).stdout:
        pytest.skip("bash 가 없다")
    tools = tmp_path / "bin"
    tools.mkdir()
    made = 'while [ "$1" != -archivePath ]; do shift; done; app="$2/Products/Applications/App.app"; mkdir -p "$app/public/icons"; echo x > "$app/App"; echo x > "$app/public/icons/apple-logo.svg"'
    for name, body in (("xcodebuild", made), ("otool", 'cat "$LINKS"')):
        (tools / name).write_text(f"#!/usr/bin/env bash\n{body}\n", encoding="utf-8", newline="\n")
        (tools / name).chmod(0o755)

    def run(*links: tuple[str, str]) -> str:
        rows = "".join(f"Load command {i}\n          cmd {cmd}\n      cmdsize 96\n         name {path} (offset 24)\n" for i, (cmd, path) in enumerate(links))
        (tmp_path / "links.txt").write_text(rows, encoding="utf-8", newline="\n")
        line = f'export LINKS="$(pwd)/links.txt" PATH="$(pwd)/bin:$PATH"; bash "$1" "$(pwd)/App.xcarchive" 1 {TEAM}'
        done = subprocess.run([bash, "-c", line, "x", (SCRIPTS / "ios_archive.sh").as_posix()], cwd=tmp_path, capture_output=True)
        assert done.returncode == 1  # 맥이 아니라 끝까지 가지는 못한다(PlistBuddy 가 없다)
        return done.stdout.decode("utf-8", "replace")

    uikit, age = ("LC_LOAD_DYLIB", "/System/Library/Frameworks/UIKit.framework/UIKit"), "/System/Library/Frameworks/DeclaredAgeRange.framework/DeclaredAgeRange"
    assert "DeclaredAgeRange" not in run(uikit, ("LC_LOAD_WEAK_DYLIB", age), uikit)
    assert "꼭 있어야 하는 틀로 걸렸다" in run(uikit, ("LC_LOAD_DYLIB", age))
    assert "걸리지 않았다" in run(uikit)


def test_workflows_use_the_mac_that_is_there():
    """애플 칩 맥은 2026년 11월부터 GitHub 전체에서 모자라 못 받는 때가 많다. 맥에서 도는 작업은 모두 인텔 맥이 기본이고, 손으로 돌릴 때는 고른다"""
    macs = {}
    for path in FLOWS.glob("*.yml"):
        text = path.read_text(encoding="utf-8")
        for runner in re.findall(r"^    runs-on: (.+)$", text, re.M):
            if "ubuntu" not in runner:
                assert runner == "${{ inputs.mac || 'macos-26-intel' }}", path.name
                assert "        options: [macos-26-intel, macos-latest]\n        default: macos-26-intel\n" in text, path.name
                macs[path.name] = macs.get(path.name, 0) + 1
    assert macs == {"app.yml": 1, "ios-release.yml": 2, "ios-tour.yml": 1}
    # Xcode 를 고르다 멈춘 실행기를 작업의 제한(60~350분)까지 기다리지 않는다
    for name, count in macs.items():
        text = (FLOWS / name).read_text(encoding="utf-8")
        assert text.count("run: bash scripts/ios_xcode.sh") == len(re.findall(r"- name: Newest Xcode\n        timeout-minutes: 5 .*\n        run: bash scripts/ios_xcode\.sh\n", text)) == count, name


def test_app_workflow_tries_the_same_archive():
    """브랜치와 main 의 app 워크플로가 TestFlight 에 올릴 때와 같은 스크립트로 묶어 본다(애플 계정 없이)"""
    app = (FLOWS / "app.yml").read_text(encoding="utf-8")
    release = (FLOWS / "ios-release.yml").read_text(encoding="utf-8")
    assert 'branches: [main, "backend-ios*"]' in app and '- "scripts/ios_*"' in app
    assert f'bash scripts/ios_archive.sh "$RUNNER_TEMP/App.xcarchive" 1 {TEAM}' in app
    assert 'bash scripts/ios_archive.sh "$RUNNER_TEMP/App.xcarchive" "$((GITHUB_RUN_NUMBER + 100))" "$TEAM"' in release
    for text in (app, release):
        assert "run: bash scripts/ios_xcode.sh" in text
    # 시뮬레이터 시험이 찍은 위젯 그림을 내려받을 수 있게 올린다
    assert 'bash scripts/ios_test.sh "$RUNNER_TEMP/shots"' in app and "path: ${{ runner.temp }}/shots" in app
    assert "TEST_RUNNER_SHOTS=" in (SCRIPTS / "ios_test.sh").read_text(encoding="utf-8")
    assert 'environment["SHOTS"]' in (IOS / "Tests" / "ShotTests.swift").read_text(encoding="utf-8")
    for flow in (app, release):  # tee 로 기록을 남길 때 앞 명령의 실패를 놓치지 않는다
        for run in re.findall(r"run: \|\n((?:          .*\n|\n)+)", flow):
            assert "| tee" not in run or "set -o pipefail" in run


def test_errors_are_picked_from_xcodebuild_log():
    """xcodebuild 기록에서 오류만, 같은 것은 한 번. 저장소 안의 파일은 저장소에서 본 길로"""
    here = ROOT.as_posix()
    log = f"""
CompileSwift normal arm64 {here}/app/ios/App/App/A.swift
{here}/app/ios/App/App/A.swift:12:9: error: cannot find 'x' in scope
{here}/app/ios/App/App/A.swift:12:9: error: cannot find 'x' in scope
{here}/app/ios/App/App/A.swift:14:1: warning: unused variable
/Applications/Xcode.app/Foo.h:3:1: fatal error: 'Bar.h' file not found
{here}/app/ios/App/Tests/T.swift:30: error: -[Tests.T testIt] : XCTAssertEqual failed: ("1") is not equal to ("2")
xcodebuild: error: Unable to find a destination
ld: error: undefined symbol: _main
** BUILD FAILED **
"""
    if not here.startswith("/"):  # 윈도 길은 / 로 시작하지 않는다: 맥의 길 꼴로 바꿔 본다
        log = log.replace(here, "/r")
    got = ios_errors.errors(log)
    base = "" if here.startswith("/") else "/r/"
    assert got == [
        (f"{base}app/ios/App/App/A.swift", 12, "cannot find 'x' in scope"),
        ("/Applications/Xcode.app/Foo.h", 3, "'Bar.h' file not found"),
        (f"{base}app/ios/App/Tests/T.swift", 30, '-[Tests.T testIt] : XCTAssertEqual failed: ("1") is not equal to ("2")'),
        ("", 0, "Unable to find a destination"),
        ("", 0, "undefined symbol: _main"),
    ]


# ---- Swift 파일과 프로젝트 파일 ----

def swift(text: str) -> tuple[str, list[str]]:
    """Swift 글 → (주석과 문자열을 뺀 코드, 문자열들). 문자열 안의 \\( … ) 는 {} 로 적고, 그 안의 코드와 문자열도 따로 센다"""
    code: list[str] = []
    found: list[str] = []

    def read(i: int, inside: bool) -> int:
        """코드를 읽는다. inside 면 \\( 안이라 짝이 맞는 ) 에서 끝난다"""
        depth = 0
        while i < len(text):
            if text.startswith("//", i):
                i = text.find("\n", i) if "\n" in text[i:] else len(text)
            elif text.startswith("/*", i):
                i = text.index("*/", i) + 2
            elif text.startswith('"""', i):
                i = block(i + 3)
            elif text[i] == '"':
                i = quote(i + 1)
            else:
                if inside and text[i] == ")" and depth == 0:
                    return i + 1
                depth += (text[i] == "(") - (text[i] == ")")
                code.append(text[i])
                i += 1
        assert not inside, "\\( 가 닫히지 않았다"
        return i

    def quote(i: int) -> int:
        out = ""
        at = len(found)
        found.append("")
        while text[i] != '"':
            assert text[i] != "\n", f"문자열이 닫히지 않았다: {out}"
            if text.startswith("\\(", i):
                code.append("(")
                i = read(i + 2, True)
                code.append(")")
                out += "{}"
            else:
                step = 2 if text[i] == "\\" else 1
                out += text[i:i + step]
                i += step
        found[at] = out
        code.append('""')
        return i + 1

    def block(i: int) -> int:
        """여러 줄 문자열. 여는 줄에는 글이 없고, 닫는 \"\"\" 앞의 빈칸만큼 모든 줄이 들어가 있어야 한다(아니면 컴파일되지 않는다)"""
        assert text[i] == "\n", "여러 줄 문자열은 다음 줄에서 시작한다"
        end = text.index('"""', i)
        lines = text[i + 1:end].split("\n")
        pad = lines.pop()
        assert not pad.strip() and all(not l or l.startswith(pad) for l in lines), "여러 줄 문자열의 들여쓰기"
        out = "\n".join(l[len(pad):] for l in lines)
        assert "\\" not in out, "여러 줄 문자열에는 \\ 를 쓰지 않는다(이 읽기가 모른다)"
        found.append(out)
        code.append('""')
        return end + 3

    read(0, False)
    return "".join(code), found


def source(name: str) -> str:
    return (IOS / name).read_text(encoding="utf-8")


def test_swift_files_are_closed():
    """괄호의 짝과 문자열의 끝(컴파일은 Actions 에서만 된다. 흔한 실수라도 여기서 잡는다)"""
    files = [p for d in ("App", "Shared", "Widgets", "Tests") for p in sorted((IOS / d).glob("*.swift"))]
    assert len(files) >= 18
    for path in files:
        raw = path.read_bytes()
        assert b"\r" not in raw and b"\t" not in raw and raw.endswith(b"}\n"), path.name
        code, _ = swift(raw.decode("utf-8"))
        stack = []
        for n, ch in enumerate(code):
            if ch in "([{":
                stack.append((ch, code[:n].count("\n") + 1))
            elif ch in ")]}":
                assert stack and "([{".index(stack[-1][0]) == ")]}".index(ch), (path.name, ch, stack[-1:] or "여는 괄호가 없다")
                stack.pop()
        assert not stack, (path.name, stack[-1])


def pbx(text: str) -> dict:
    """project.pbxproj(옛 plist 꼴) → 사전"""
    words = re.findall(r'"(?:\\.|[^"\\])*"|[{}()=;,]|[A-Za-z0-9_$/.:-]+', re.sub(r"/\*.*?\*/|^//[^\n]*", "", text, flags=re.S | re.M))
    at = 0

    def take(want: str = "") -> str:
        nonlocal at
        word = words[at]
        assert not want or word == want, (want, words[at - 3:at + 3])
        at += 1
        return word

    def value():
        word = take()
        if word == "{":
            out = {}
            while words[at] != "}":
                key = take().strip('"')
                take("=")
                assert key not in out, f"두 번 적혔다: {key}"
                out[key] = value()
                take(";")
            take("}")
            return out
        if word == "(":
            items = []
            while words[at] != ")":
                items.append(value())
                if words[at] != ")":
                    take(",")
            take(")")
            return items
        assert word not in "{}()=;,", words[at - 3:at + 3]
        return word.strip('"')

    doc = value()
    assert at == len(words)
    return doc


def test_project_file():
    """앱, 위젯, 시험 세 대상에 있는 파일이 맞게 들어간다. 새 Swift 파일을 만들고 프로젝트에 넣지 않으면 여기서 걸린다"""
    text = source("App.xcodeproj/project.pbxproj")
    objects = pbx(text)["objects"]
    project = next(o for o in objects.values() if o["isa"] == "PBXProject")

    def ids(v) -> list[str]:
        if isinstance(v, dict):
            return [i for x in v.values() for i in ids(x)]
        return [i for x in v for i in ids(x)] if isinstance(v, list) else [v] if re.fullmatch(r"[0-9A-F]{24}", v) else []
    assert set(ids(list(objects.values()))) <= set(objects)

    paths: dict[str, str] = {}

    def walk(gid: str, base: list[str]) -> None:
        here = base + ([objects[gid]["path"]] if "path" in objects[gid] else [])
        for child in objects[gid]["children"]:
            o = objects[child]
            assert child not in paths, o
            if o["isa"] in ("PBXGroup", "PBXVariantGroup"):
                walk(child, here)
            if o["isa"] == "PBXVariantGroup":
                paths[child] = "/".join([*here, o["name"]])
            elif o["isa"] == "PBXFileReference" and o["sourceTree"] == "<group>":
                paths[child] = "/".join([*here, o["path"]])
    walk(project["mainGroup"], [])
    made = {"App/public", "App/capacitor.config.json", "App/config.xml"}  # npx cap sync 가 만든다
    for path in paths.values():
        assert path in made or path.endswith(".storyboard") or (IOS / path).exists(), path

    def files(target: dict, isa: str) -> set[str]:
        found = [objects[objects[b]["fileRef"]] and paths[objects[b]["fileRef"]] for p in target["buildPhases"] if objects[p]["isa"] == isa for b in objects[p]["files"]]
        assert len(found) == len(set(found)), target["name"]
        return set(found)

    def disk(folder: str) -> set[str]:
        return {f"{folder}/{p.name}" for p in (IOS / folder).glob("*.swift")}

    targets = {objects[t]["name"]: objects[t] for t in project["targets"]}
    assert list(targets) == ["App", "Widgets", "Tests"]
    kinds = {n: t["productType"].rsplit(".", 1)[1] for n, t in targets.items()}
    assert kinds == {"App": "application", "Widgets": "app-extension", "Tests": "unit-test"}
    phase = "PBXSourcesBuildPhase"
    assert files(targets["App"], phase) == disk("App") | disk("Shared") - {"Shared/WidgetTimeline.swift"}
    assert files(targets["Widgets"], phase) == disk("Shared") | disk("Widgets")
    assert files(targets["Tests"], phase) == disk("Shared") | disk("Tests") | disk("Widgets") - {"Widgets/Widgets.swift"} | {"App/AgeGate.swift", "App/BookNews.swift", "App/CalendarPage.swift", "App/ClassAlerts.swift", "App/GoogleLogin.swift", "App/LimitNews.swift", "App/PickedImage.swift"}
    phase = "PBXResourcesBuildPhase"
    assert {"App/PrivacyInfo.xcprivacy", "App/public"} <= files(targets["App"], phase)
    assert files(targets["Widgets"], phase) == {"Widgets/Assets.xcassets", "Widgets/PrivacyInfo.xcprivacy"}
    assert files(targets["Tests"], phase) == {"Widgets/Assets.xcassets", "Tests/Fixtures/golden.json"}

    # 앱에 위젯이 끼워진다
    embed = next(objects[p] for p in targets["App"]["buildPhases"] if objects[p]["isa"] == "PBXCopyFilesBuildPhase")
    assert embed["dstSubfolderSpec"] == "13" and [objects[b]["fileRef"] for b in embed["files"]] == [targets["Widgets"]["productReference"]]
    assert [objects[objects[d]["target"]]["name"] for d in targets["App"]["dependencies"]] == ["Widgets"]

    def settings(name: str) -> list[dict]:
        return [objects[c]["buildSettings"] for c in objects[targets[name]["buildConfigurationList"]]["buildConfigurations"]]

    app = settings("App")[0]
    for s in settings("Widgets"):
        assert s["PRODUCT_BUNDLE_IDENTIFIER"] == app["PRODUCT_BUNDLE_IDENTIFIER"] + ".widgets"
        assert (s["MARKETING_VERSION"], s["CURRENT_PROJECT_VERSION"], s["SWIFT_VERSION"]) == (app["MARKETING_VERSION"], app["CURRENT_PROJECT_VERSION"], app["SWIFT_VERSION"])
        assert s["IPHONEOS_DEPLOYMENT_TARGET"] == "17.0" and s["SKIP_INSTALL"] == "YES" and s["APPLICATION_EXTENSION_API_ONLY"] == "YES"
        assert s["CODE_SIGN_ENTITLEMENTS"] == "Widgets/Widgets.entitlements" and s["INFOPLIST_FILE"] == "Widgets/Info.plist"
    # Capacitor 는 이 파일의 첫 값을 앱의 최소 판으로 읽는다(CapApp-SPM/Package.swift 를 만들 때)
    assert re.search(r"IPHONEOS_DEPLOYMENT_TARGET = ([\d.]+);", text).group(1) == app["IPHONEOS_DEPLOYMENT_TARGET"] == "15.0"
    # 스킴이 제 대상을 가리킨다: App(짓고 묶기), Tests(시험만. 앱을 짓지 않는다)
    key = {objects[t]["name"]: t for t in project["targets"]}
    for scheme in ("App", "Tests"):
        xml = source(f"App.xcodeproj/xcshareddata/xcschemes/{scheme}.xcscheme")
        assert set(re.findall(r'BlueprintIdentifier = "(\w+)"', xml)) == {key[scheme]}, scheme
    assert "<TestableReference" in source("App.xcodeproj/xcshareddata/xcschemes/Tests.xcscheme")


# ---- 위젯과 알림 ----

def test_widget_and_alert_plugins_keep_the_same_promise():
    """화면이 부르는 이름이 안드로이드와 같다. 동선 지도 그림을 넘기는 셋은 아이폰에만 있다(안드로이드는 위젯이 직접 그린다)"""
    for name, js, extra in (("WidgetPlugin", "TTWWidget", ["maps", "putMap", "mapsDone"]), ("NotifyPlugin", "TTWNotify", [])):
        java = (JAVA / f"{name}.java").read_text(encoding="utf-8")
        text = source(f"App/{name}.swift")
        declared = re.findall(r'CAPPluginMethod\(name: "(\w+)"', text)
        assert sorted(declared) == sorted(re.findall(r"@PluginMethod[^\n]*\n\s*public void (\w+)\(PluginCall", java) + extra), name
        for method in declared:
            assert f"@objc func {method}(_ call: CAPPluginCall)" in text, (name, method)
        assert f'public let jsName = "{js}"' in text and f'@CapacitorPlugin(name = "{js}"' in java
        assert f"registerPluginInstance({name}())" in source("App/SceneDelegate.swift")


def test_login_asks_for_as_little_as_it_can():
    """로그인(update209): 안드로이드와 같은 이름에 애플 것이 둘 더 있다. 애플에서는 이름도 이메일도 받지 않고(이메일이 같은 구글 계정과 합쳐지지 않게,
    web/js/account.js 의 apple), 구글에는 이메일만 달라고 한다. 토큰과 코드는 기기에 두지 않는다. 글과 주소의 셈은 Tests/LoginTests.swift 가 본다"""
    java = (JAVA / "AuthPlugin.java").read_text(encoding="utf-8")
    text, login = source("App/AuthPlugin.swift"), source("App/GoogleLogin.swift")
    declared = re.findall(r'CAPPluginMethod\(name: "(\w+)"', text)
    assert sorted(declared) == sorted(re.findall(r"@PluginMethod[^\n]*\n\s*public void (\w+)\(PluginCall", java) + ["signInApple", "appleState"])
    for method in declared:
        assert f"@objc func {method}(_ call: CAPPluginCall)" in text, method
    assert "registerPluginInstance(AuthPlugin())" in source("App/SceneDelegate.swift")
    assert "request.requestedScopes = []" in text and 'URLQueryItem(name: "scope", value: "openid email")' in login
    assert "error == nil && state == .revoked" in text  # 연결이 없어 못 알아본 때의 state 도 revoked(0)로 올 수 있다: 그때 로그아웃하면 안 된다
    for word in ("UserDefaults", "FileManager", "Keychain", "SecItem", "print(", "NSLog", "os_log"):
        assert word not in text + login, word


def test_age_range_is_thrown_away():
    """나이대(update285): 애플이 물어야 한다고 답한 사람에게 묻고, 받은 나이대는 로그인할 수 없는 나이인지만 보고 버린다(법무 12/28, 꼭). 넘기는 것은 참거짓 둘이고, 적어 두거나 기록에 남기지 않는다.
    나이대를 읽는 셈은 Tests/AgeTests.swift 가 본다"""
    text = source("App/AgePlugin.swift")
    methods = re.findall(r'CAPPluginMethod\(name: "(\w+)"', text)
    assert methods == ["due", "ask"] and all(f"@objc func {m}(_ call: CAPPluginCall)" in text for m in methods)
    assert "registerPluginInstance(AgePlugin())" in source("App/SceneDelegate.swift")
    assert plistlib.loads((IOS / "App" / "App.entitlements").read_bytes())["com.apple.developer.declared-age-range"] is True
    assert text.count("guard #available(iOS 26.2, *) else {") == 2 and "requestAgeRange(ageGates: 13, 16, 18, in: screen)" in text
    code, _ = swift(text)
    assert re.findall(r"call\.\w+\([^\n]*", code) and code.count("call.") == code.count("call.resolve([") == 4  # 거절하지 않는다
    assert set(re.findall(r'call\.resolve\(\["(\w+)": (?:false|due \?\? false|young)\]\)', text)) == {"due", "young"}
    for word in ("UserDefaults", "FileManager", "URLSession", "Keychain", "print(", "NSLog", "os_log", "Logger"):
        assert word not in text + source("App/AgeGate.swift"), word


def test_kept_copy_stays_on_the_device():
    """화면의 기록 사본(update265): 앱만 보는 폴더의 파일 하나에 통째로 바꿔 넣고, 못 읽었을 때 없다고 하지 않는다(없다고 하면 화면이 빈 기록으로 덮는다). 기기 밖으로 보내는 것도 남기는 글도 없다"""
    text = source("App/KeepPlugin.swift")
    methods = re.findall(r'CAPPluginMethod\(name: "(\w+)"', text)
    assert methods == ["write", "read"] and all(f"@objc func {m}(_ call: CAPPluginCall)" in text for m in methods)
    assert ".applicationSupportDirectory" in text and "options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]" in text
    read = text[text.index("@objc func read("):]
    assert read.index("fileExists(") < read.index('["data": ""]') < read.index("Data(contentsOf:") < read.index('"FAILED"')
    for word in ("URLSession", "UserDefaults", "containerURL", "print(", "NSLog", "os_log", "isExcludedFromBackup"):
        assert word not in text, word


def test_app_and_widgets_share_one_folder():
    """앱 그룹의 이름이 코드와 두 권한 파일에서 같다. 나누는 것은 파일뿐이라 개인정보 매니페스트에 적을 까닭이 앱의 CA92.1 말고 없다"""
    group = re.search(r'static let group = "([^"]+)"', source("Shared/WidgetStore.swift")).group(1)
    for path in ("App/App.entitlements", "Widgets/Widgets.entitlements"):
        assert plistlib.loads((IOS / path).read_bytes())["com.apple.security.application-groups"] == [group], path
    privacy = plistlib.loads((IOS / "Widgets" / "PrivacyInfo.xcprivacy").read_bytes())
    assert privacy["NSPrivacyTracking"] is False and not privacy["NSPrivacyCollectedDataTypes"] and not privacy["NSPrivacyAccessedAPITypes"]
    asks = r"UserDefaults|AppStorage|[cC]reationDate|[mM]odificationDate|\bf?l?stat(?:fs|vfs)?\(|getattrlist|systemUptime|mach_absolute_time|volumeAvailableCapacity|system(?:Free)?Size\b|activeInputModes"
    for folder in ("App", "Shared", "Widgets"):
        for path in (IOS / folder).glob("*.swift"):
            code, _ = swift(path.read_text(encoding="utf-8"))
            used = set(re.findall(asks, code))
            assert used <= ({"UserDefaults"} if folder == "App" else set()), (path.name, used)


def test_background_refresh_is_declared():
    """뒤에서 깨워 달라는 일의 이름이 Info.plist 에 없으면 앱이 켜지다 꺼진다"""
    info = plistlib.loads((IOS / "App" / "Info.plist").read_bytes())
    task = re.search(r'static let refreshTask = "([^"]+)"', source("App/Notifier.swift")).group(1)
    assert info["BGTaskSchedulerPermittedIdentifiers"] == [task] and info["UIBackgroundModes"] == ["fetch"]
    assert "Notifier.shared.start()" in source("App/AppDelegate.swift").split("didFinishLaunchingWithOptions", 1)[1].split("return true", 1)[0]


def android_strings() -> dict[str, str]:
    """strings.xml 의 글. 채우는 자리는 {}, \\u2002 처럼 번호로 적은 글자는 그 글자"""
    text = (ANDROID / "res" / "values" / "strings.xml").read_text(encoding="utf-8")
    text = re.sub(r"\\u([0-9a-f]{4})", lambda m: chr(int(m[1], 16)), text)
    return {n: re.sub(r"%\d\$[sd]", "{}", t) for n, t in re.findall(r'<string name="(\w+)"[^>]*>([^<]*)</string>', text)}


def test_widget_words_match_android():
    """위젯의 글은 안드로이드와 같다(한쪽만 고치면 여기서 걸린다)"""
    s = android_strings()
    xml = (ANDROID / "res" / "values" / "strings.xml").read_text(encoding="utf-8")
    days = re.findall(r"<item>([^<]+)</item>", xml)
    whole = set(s.values()) | set(days)
    walk = s["w_walk"].split("{}")
    pieces = {*walk, *(s[n].replace("{}", "") for n in ("w_hero_leave", "w_hero_end", "w_hero_start"))}  # 큰 줄은 수와 낱말의 크기가 달라 나눠 쓴다
    here = {"앱을 열면 지도가 보여요"}  # 아이폰에만: 그날의 지도를 아직 그려 두지 않았다
    used = [re.sub(r"\\u\{(\w+)\}", lambda m: chr(int(m[1], 16)), t) for t in swift(source("Widgets/WidgetText.swift"))[1] if re.search("[가-힣©]", t)]
    assert len(used) > 35
    for t in used:
        assert t in whole | pieces | here, t
    assert here <= set(used)
    for n in ("w_no_data", "w_no_term", "w_empty", "w_untimed", "w_untimed_said", "w_term_over", "w_no_route", "w_map_attr", "w_open_mine", "w_now_tag", "w_before_term", "w_no_class_today", "w_next_line", "w_more", "w_map_said", "w_last", "w_term_start", "w_map_start"):
        assert s[n] in used, n
    assert swift(source("Widgets/WidgetText.swift"))[1][:14] == days  # 월요일 … 일요일, 월 … 일
    # 시간이 정해지지 않은 강의만 있을 때 위젯마다의 글(update277): 다음 수업과 오늘 수업은 w_untimed, 동선 지도는 w_no_route, 주간 시간표는 격자와 줄이나 w_no_data
    asked = re.findall(r"let problem = WidgetText\.(\w+)\(data, term(?:, loose: WidgetText\.(\w+))?\)", source("Widgets/WidgetViews.swift"))
    assert asked == [("problem", ""), ("problem", ""), ("weekProblem", ""), ("problem", "noRoute")]
    # 위젯을 고르는 화면의 이름과 설명
    text = source("Widgets/Widgets.swift")
    for kind in ("next", "today", "week", "map"):
        one = text.split(f"StaticConfiguration(kind: WidgetKind.{kind}.rawValue", 1)[1].split("\n    }\n", 1)[0]
        assert f'.configurationDisplayName("{s[f"widget_{kind}_name"]}")' in one and f'.description("{s[f"widget_{kind}_desc"]}")' in one, kind
        assert ".contentMarginsDisabled()" in one, kind
    for t in swift(source("Widgets/WidgetViews.swift"))[1]:
        assert not re.search("[가-힣]", t) or t in whole, t
    # 위젯과 알림의 글에는 가운뎃점을 쓰지 않는다(update220. 안드로이드 것은 test_widgets.py)
    for name in ("Widgets/WidgetText.swift", "Widgets/WidgetViews.swift", "Widgets/Widgets.swift", "App/ClassAlerts.swift", "App/BookNews.swift", "App/LimitNews.swift", "App/Notifier.swift"):
        assert not [t for t in swift(source(name))[1] if "·" in t], name
    # 잠금 화면에서 내용을 숨겼을 때의 글
    note = source("App/Notifier.swift")
    assert f'hiddenPreviewsBodyPlaceholder: "{s["notify_class_public"]}"' in note and f'hiddenPreviewsBodyPlaceholder: "{s["notify_book_public"]}"' in note
    assert f'hiddenPreviewsBodyPlaceholder: "{s["notify_account_public"]}"' in note


def test_widget_colors_match_android():
    """위젯의 색은 안드로이드와 같다: 글과 바탕과 점은 colors.xml(크리스마스는 widget_themes.xml), 주간 시간표의 칸은 WeekBitmap.java"""
    def xml(folder: str, name: str) -> dict[str, int]:
        text = (ANDROID / "res" / folder / name).read_text(encoding="utf-8")
        return {n: int(v, 16) for n, v in re.findall(r'<color name="(\w+)">#([0-9A-F]{6})</color>', text)}

    java = (JAVA / "WeekBitmap.java").read_text(encoding="utf-8")

    def bitmap(name: str) -> list:
        body = re.search(rf"static final Ink {name} = new Ink\((.*?)\);\n", java, re.S).group(1)
        body = re.sub(r"//[^\n]*", "", body)
        body = re.sub(r"all\((\d), (0x\w+)\)", lambda m: "[" + ", ".join([m[2]] * int(m[1])) + "]", body)
        values = ast.literal_eval("[" + re.sub(r"new int\[\] \{(.*?)\}", r"[\1]", body, flags=re.S) + "]")
        return [[x & 0xFFFFFF for x in v] if isinstance(v, list) else v & 0xFFFFFF for v in values]

    palette = source("Widgets/Palette.swift")
    themes = xml("values", "widget_themes.xml")
    tree = ["star", "leaf_1", "leaf_2", "leaf_3", "leaf_4", "leaf_5", "leaf_6", "trunk"]
    for name, colors, end in (("light", xml("values", "colors.xml"), ""), ("dark", xml("values-night", "colors.xml"), ""), ("xmas", themes, "_xmas")):
        body = re.search(rf"static let {name} = Ink\((.*?)\)\n\n", palette, re.S).group(1)
        ink = ast.literal_eval("{" + re.sub(r"(\w+): \[", r'"\1": [', body) + "}")
        text3, line, accent, weak, danger, card, item, cls, item_name, item_place, cls_name, cls_place, *rest = bitmap(name.upper())
        get = lambda n: colors[f"widget_{n}{end}"]
        assert ink["words"] == [get("bg"), get("text"), get("text2"), get("text3"), line, get("accent"), get("accent_weak"), get("danger"), get("band"), get("on_band"), get("on_band3")], name
        assert [card, text3, accent, weak, danger] == [ink["words"][i] for i in (0, 3, 5, 6, 7)], name
        assert ink["itemDots"] == [get(f"mark_item{i}") for i in range(8)] and ink["clsDots"] == [get(f"mark_{c}") for c in ("req", "elec", "gen", "etc")], name
        assert ink.get("treeDots", []) == ([get(f"mark_tree_{t}") for t in tree] if rest else []), name
        want = {"itemCells": (item, item_name, item_place), "clsCells": (cls, cls_name, cls_place), "treeCells": tuple(rest) or ([], [], [])}
        for key, (fills, names, places) in want.items():
            cells = [(c + ink["words"][1:3])[:3] if len(c) == 1 else c for c in ink.get(key, [])]
            assert cells == [list(c) for c in zip(fills, names, places, strict=True)], (name, key)


def test_event_theme_days_match_android():
    java = (JAVA / "WidgetData.java").read_text(encoding="utf-8")
    rows = re.findall(r'\{ "(\w+)", "(\d\d-\d\d)", "(\d\d-\d\d)" \}', re.search(r"String\[\]\[\] THEMES = (.*?);\n", java, re.S).group(1))
    assert rows and re.findall(r'\(name: "(\w+)", from: "(\d\d-\d\d)", to: "(\d\d-\d\d)"\)', source("Shared/WidgetData.swift")) == rows


def test_gallery_maps_are_current():
    """위젯을 고르는 화면의 지어낸 지도(scripts/ios_widget_art.py 가 안드로이드의 미리 보기 그림에서 만든다)"""
    done = subprocess.run([sys.executable, "-X", "utf8", str(SCRIPTS / "ios_widget_art.py"), "--check"], capture_output=True, text=True, encoding="utf-8")
    assert done.returncode == 0, done.stdout + done.stderr
