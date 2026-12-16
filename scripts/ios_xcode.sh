#!/usr/bin/env bash
# 실행기에 깔린 Xcode 가운데 가장 새 정식판을 고른다 — 백엔드 update207. GitHub Actions 의 app·ios-release 가 부른다.
# 열쇠를 쓰는 작업에서 남이 만든 액션(setup-xcode)을 돌리지 않으려고 여기서 고른다. Capacitor 8 과 App Store 올리기는 Xcode 26 이상이어야 한다.
set -euo pipefail
xcode="$(python3 - <<'PY'
import glob, re
found = []
for path in glob.glob("/Applications/Xcode_*.app"):
    m = re.fullmatch(r"/Applications/Xcode_(\d+(?:\.\d+)*)\.app", path)  # 베타·RC 는 이름에 다른 글이 붙어 빠진다
    if m:
        found.append((tuple(int(x) for x in m.group(1).split(".")), path))
print(max(found)[1] if found else "")
PY
)"
if [ -n "$xcode" ]; then sudo xcode-select -s "$xcode"; fi
xcodebuild -version
major="$(xcodebuild -version | sed -nE '1s/^Xcode ([0-9]+).*/\1/p')"
if [ "${major:-0}" -lt 26 ]; then
  echo "::error::Xcode 26 이상이 있어야 한다(지금 ${major:-모름})"
  exit 1
fi
