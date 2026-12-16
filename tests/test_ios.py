"""아이폰 앱(app/ios)과 그것을 짓고 올리는 스크립트·워크플로 (백엔드 update207).

이 PC 와 pytest 가 도는 곳에는 Swift 컴파일러가 없다. 컴파일과 시뮬레이터 시험은 Actions 의 app 워크플로가 하고,
여기서는 글로 확인할 수 있는 것만 본다: 플러그인의 약속, 권한, 열쇠를 쓰는 워크플로의 모양, 스크립트의 문법."""
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
IOS = ROOT / "app" / "ios" / "App"
FLOWS = ROOT / ".github" / "workflows"
SCRIPTS = ROOT / "scripts"
sys.path.insert(0, str(SCRIPTS))
import ios_errors  # noqa: E402

TEAM = "77K5Y9QD33"


def test_image_plugin_shares_calendar_files():
    """캘린더 파일은 공유 시트로 보낸다(웹뷰가 내려받기를 하지 않아서 이 길뿐이다). 받는 것은 안드로이드처럼 text/calendar 하나, 다른 것은 UNSUPPORTED"""
    swift = (IOS / "App" / "ImagePlugin.swift").read_text(encoding="utf-8")
    declared = re.findall(r'CAPPluginMethod\(name: "(\w+)"', swift)
    assert declared == ["share", "shareFile", "save", "info"]
    for name in declared:  # 적어 둔 이름마다 함수가 있다(없으면 부를 때 앱이 꺼진다)
        assert f"@objc func {name}(_ call: CAPPluginCall)" in swift, name
    assert 'mime == "text/calendar" ? ".ics" : nil' in swift and 'call.reject("unsupported type", "UNSUPPORTED")' in swift
    assert '"saveFile"' not in swift  # 다운로드 폴더가 없다: canSaveFile 이 거짓이라 화면은 '파일로 저장'을 두지 않는다


def test_shell_scripts_parse():
    """맥 실행기에서만 도는 스크립트라 여기서는 문법만 본다(맥의 bash 는 3.2 라 새 문법을 쓰지 않는다)"""
    bash = shutil.which("bash")
    if not bash or b"GNU bash" not in subprocess.run([bash, "--version"], capture_output=True).stdout:
        pytest.skip("bash 가 없다")
    names = ("ios_xcode.sh", "ios_archive.sh", "ios_export.sh")
    for name in names:
        text = (SCRIPTS / name).read_bytes()
        assert text.startswith(b"#!/usr/bin/env bash\n") and b"\r" not in text and b"set -euo pipefail" in text, name
        assert not re.search(rb"declare -A|mapfile|readarray|\$\{\w+,,\}|\$\{\w+\^\^\}", text), name
        done = subprocess.run([bash, "-n"], input=text, capture_output=True)
        assert done.returncode == 0, (name, done.stderr.decode("utf-8", "replace"))


def test_release_workflow_keeps_the_key_apart():
    """App Store Connect 열쇠는 환경 app-store 의 작업에서만, 파일은 임시 폴더에만. 남이 만든 액션과 npm 은 그 작업에서 돌지 않는다"""
    text = (FLOWS / "ios-release.yml").read_text(encoding="utf-8")
    head, jobs = text.split("\njobs:\n")
    assert re.search(r"^on:\n  workflow_dispatch: \{\}\n\npermissions:\n  contents: read\n", head, re.M)  # 손으로만, 읽기 권한만
    assert f"  TEAM: {TEAM} " in head
    build, flight = jobs.split("\n  testflight:\n")
    assert "ASC_" not in build and "environment:" not in build
    assert "\n    environment: app-store\n" in flight and "needs: build" in flight
    assert "npm" not in flight and "npx" not in flight and "python scripts" not in flight
    uses = re.findall(r"uses: (\S+)", text)
    assert uses and all(u.startswith("actions/") for u in uses), uses
    # 열쇠 글은 단계의 환경 변수로만 받고(스크립트 글에 끼워 넣지 않는다), 파일은 끝나면 지운다
    for run in re.findall(r"run: (?:\|\n((?:          .*\n|\n)+)|(.+))", flight):
        assert "secrets." not in "".join(run)
    assert "$RUNNER_TEMP/asc-key.p8" in flight and "umask 077" in flight
    assert flight.rstrip().endswith('if: always()\n        run: rm -f "$RUNNER_TEMP/asc-key.p8"')
    assert "*.p8" in (ROOT / ".gitignore").read_text(encoding="utf-8").splitlines()
    # 올리기 전에 배포 서명에 든 권한을 본다
    assert flight.index("ios_export.sh export") < flight.index("ios_export.sh upload")


def test_release_waits_for_the_map_papers():
    """바탕 지도가 든 앱을 애플에 올리는 것은 국외반출이다(TestFlight 도). 허가에 애플이 드는지 법무가 보기 전에는 첫 단계에서 멈춘다(법무 12/17)"""
    text = (FLOWS / "ios-release.yml").read_text(encoding="utf-8")
    assert re.search(r'^  MAP_PAPERS: "(no|yes)"  #', text, re.M)
    build = text.split("\n  build:\n")[1].split("\n  testflight:\n")[0]
    first = build.split("    steps:\n")[1].split("\n      - ")[0]
    assert 'if [ "$MAP_PAPERS" != "yes" ]; then' in first and "exit 1" in first
    assert "needs: build" in text.split("\n  testflight:\n")[1]


def test_app_workflow_tries_the_same_archive():
    """브랜치와 main 의 app 워크플로가 TestFlight 에 올릴 때와 같은 스크립트로 묶어 본다(애플 계정 없이)"""
    app = (FLOWS / "app.yml").read_text(encoding="utf-8")
    release = (FLOWS / "ios-release.yml").read_text(encoding="utf-8")
    assert 'branches: [main, "backend-ios*"]' in app and '- "scripts/ios_*"' in app
    assert f'bash scripts/ios_archive.sh "$RUNNER_TEMP/App.xcarchive" 1 {TEAM}' in app
    assert 'bash scripts/ios_archive.sh "$RUNNER_TEMP/App.xcarchive" "$((GITHUB_RUN_NUMBER + 100))" "$TEAM"' in release
    for text in (app, release):
        assert "run: bash scripts/ios_xcode.sh" in text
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
