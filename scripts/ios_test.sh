#!/usr/bin/env bash
# 아이폰 위젯과 폰 알림의 시험을 시뮬레이터에서 돌리고, 위젯 그림을 파일로 찍는다 — 백엔드 update207. 맥에서만 돈다(GitHub Actions 의 app).
#   bash scripts/ios_test.sh <그림을 둘 폴더>
# 앱은 짓지 않는다(App.xcodeproj 의 Tests 만): 앱 빌드가 깨져도 위젯 쪽 오류를 같이 본다.
# 앞서 할 것: app 에서 npm ci → npx cap sync ios(프로젝트가 기대는 꾸러미를 찾을 수 있어야 한다)
set -euo pipefail

if [ $# -ne 1 ]; then
  echo "쓰는 법: bash scripts/ios_test.sh <그림을 둘 폴더>" >&2
  exit 2
fi
mkdir -p "$1"
shots="$(cd "$1" && pwd)"
root="$(cd "$(dirname "$0")/.." && pwd)"

# 실행기에 있는 아이폰 시뮬레이터 하나: iOS 가 가장 새 것
list="$(mktemp)"
xcrun simctl list devices available --json > "$list"
device="$(python3 - "$list" <<'PY'
import json, re, sys
found = []
for runtime, devices in json.load(open(sys.argv[1]))["devices"].items():
    m = re.search(r"iOS-(\d+)-(\d+)", runtime)
    for d in devices:
        if m and d["name"].startswith("iPhone"):
            found.append((int(m.group(1)), int(m.group(2)), d["name"], d["udid"]))
print(max(found)[3] if found else "")
PY
)"
rm -f "$list"
if [ -z "$device" ]; then
  echo "::error::시뮬레이터에 아이폰이 없다"
  exit 1
fi

cd "$root/app/ios/App"
# TEST_RUNNER_ 로 시작하는 값은 앞을 떼고 시험에 넘어간다(ShotTests.swift 의 SHOTS)
TEST_RUNNER_SHOTS="$shots" xcodebuild -project App.xcodeproj -scheme Tests -configuration Debug \
  -destination "platform=iOS Simulator,id=$device" -derivedDataPath build CODE_SIGNING_ALLOWED=NO test
echo "위젯 그림 $(ls "$shots" | wc -l | tr -d ' ')장: $shots"
