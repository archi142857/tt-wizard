#!/usr/bin/env bash
# iPhone 앱을 서명 없이 묶고(.xcarchive), 들어갈 권한을 임시 서명으로 적어 둔다 — 백엔드 update207. 맥에서만 돈다(GitHub Actions 의 app·ios-release).
#   bash scripts/ios_archive.sh <만들 묶음.xcarchive> <빌드 번호> <팀 ID>
# 앞서 할 것: scripts/export_web.py → app 에서 npm ci → scripts/build_app.py → npx cap sync ios → scripts/ios_logo.py
#
# 왜 이렇게 하나: 묶을 때의 자동 서명은 개발 인증서와 등록한 기기가 있어야 되는데 이 프로젝트에는 Mac 도 등록한 기기도 없다.
# 그래서 서명 없이 묶고, 배포 서명은 내보낼 때(ios-release.yml 의 xcodebuild -exportArchive) 애플 서버에서 받는다.
# 내보내기는 앱에 적힌 서명에서 권한을 읽는다. 서명이 아예 없으면 링크로 앱 열기와 위젯의 App Group 이 조용히 빠지므로,
# 인증서가 필요 없는 임시 서명(-)으로 권한만 적어 둔다. 이 서명은 내보낼 때 배포 서명으로 바뀐다.
set -euo pipefail

if [ $# -ne 3 ]; then
  echo "쓰는 법: bash scripts/ios_archive.sh <묶음.xcarchive> <빌드 번호> <팀 ID>" >&2
  exit 2
fi
archive="$1"
build="$2"
team="$3"
root="$(cd "$(dirname "$0")/.." && pwd)"
ios="$root/app/ios/App"
fail() { echo "::error::$1"; exit 1; }

rm -rf "$archive"
cd "$ios"
xcodebuild -project App.xcodeproj -scheme App -configuration Release \
  -destination "generic/platform=iOS" -derivedDataPath build/archive -archivePath "$archive" \
  CURRENT_PROJECT_VERSION="$build" CODE_SIGNING_ALLOWED=NO archive

app="$archive/Products/Applications/App.app"
info="$archive/Info.plist"
[ -d "$app" ] || fail "앱이 묶이지 않았다: $app"
[ -f "$app/public/icons/apple-logo.svg" ] || fail "로그인 버튼의 Apple 로고가 없다(scripts/ios_logo.py 를 먼저 돌린다)"
[ ! -e "$app/public/js/tour.js" ] || fail "시뮬레이터 시험 조각(scripts/ios_tour.py put)이 든 앱은 올리지 않는다"
# iOS 26 에 생긴 틀(나이대, update285)은 없어도 되는 것으로 걸려 있어야 한다(LC_LOAD_WEAK_DYLIB). 꼭 있어야 하는 것으로 걸리면 그보다 옛 iOS 에서는 앱이 켜지지 않는다
links="$(otool -l "$app/App" | awk '$1 == "cmd" { cmd = $2 } $1 == "name" { print cmd, $2 }')"
case "$links" in
  *"LC_LOAD_DYLIB /System/Library/Frameworks/DeclaredAgeRange"*) fail "DeclaredAgeRange 가 꼭 있어야 하는 틀로 걸렸다(옛 iOS 에서 켜지지 않는다)" ;;
  *"LC_LOAD_WEAK_DYLIB /System/Library/Frameworks/DeclaredAgeRange"*) ;;
  *) fail "DeclaredAgeRange 가 걸리지 않았다" ;;
esac
/usr/libexec/PlistBuddy -c "Print :ApplicationProperties" "$info" \
  || fail "앱 묶음이 아니다(ApplicationProperties 없음): 묶음에 앱 말고 다른 것이 들어갔는지 본다"

# 안쪽부터 서명한다: 프레임워크 → 위젯 → 앱(바깥을 먼저 서명하면 안을 바꿀 때 깨진다)
adhoc() { codesign --force --sign - --timestamp=none "$@"; }
for item in "$app"/Frameworks/*; do
  [ -e "$item" ] || continue
  adhoc "$item"
done
for item in "$app"/PlugIns/*.appex; do
  [ -e "$item" ] || continue
  name="$(basename "$item" .appex)"
  adhoc --entitlements "$ios/$name/$name.entitlements" "$item"
done
adhoc --entitlements "$ios/App/App.entitlements" "$app"

# 어느 팀의 앱인지(서명 없이 묶으면 비어 있다)
/usr/libexec/PlistBuddy -c "Delete :ApplicationProperties:Team" "$info" 2>/dev/null || true
/usr/libexec/PlistBuddy -c "Add :ApplicationProperties:Team string $team" "$info"

# 권한 파일에 적은 것이 서명에 다 들어갔는지, 앱과 위젯의 판이 같은지
plain() { plutil -convert json -o - "$1" | python3 -c 'import json, sys; print(json.dumps(json.load(sys.stdin), sort_keys=True))'; }
signed() { codesign -d --entitlements - --xml "$1" 2>/dev/null | plain -; }
version() { /usr/libexec/PlistBuddy -c "Print :CFBundleShortVersionString" -c "Print :CFBundleVersion" "$1/Info.plist" | tr '\n' ' '; }
[ "$(signed "$app")" = "$(plain "$ios/App/App.entitlements")" ] || fail "앱의 권한이 서명에 들어가지 않았다"
for item in "$app"/PlugIns/*.appex; do
  [ -e "$item" ] || continue
  name="$(basename "$item" .appex)"
  [ "$(signed "$item")" = "$(plain "$ios/$name/$name.entitlements")" ] || fail "$name 의 권한이 서명에 들어가지 않았다"
  [ "$(version "$item")" = "$(version "$app")" ] || fail "앱과 $name 의 판이 다르다: $(version "$app") / $(version "$item")"
done
echo "묶음: $archive"
echo "판: $(version "$app")"
echo "권한: $(signed "$app")"
