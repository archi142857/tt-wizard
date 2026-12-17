#!/usr/bin/env bash
# 서명 없이 묶은 앱(scripts/ios_archive.sh)에 배포 서명을 넣어 내보낸다 — 백엔드 update207. ios-release.yml 의 testflight 작업만 부른다.
#   bash scripts/ios_export.sh export <묶음.xcarchive> <키 파일.p8> <팀 ID>   파일(.ipa)로 내보내 서명에 든 권한과 판을 본다
#   bash scripts/ios_export.sh upload <묶음.xcarchive> <키 파일.p8> <팀 ID>   App Store Connect 에 올린다(TestFlight 에 나온다)
# 묶음에 지도 자료(바탕 지도, 길)가 들어 있으면 멈춘다: 수치지형도로 만든 것이라 애플에 보내면 국외반출이다(법무 12/17). 아이폰 앱은 넣지 않고 짓는다(build_app.py --no-map).
# 환경 변수 KEY_ID·ISSUER_ID 는 App Store Connect API 키의 값. 인증서와 프로필은 xcodebuild 가 애플 서버에서 만들고 받는다(-allowProvisioningUpdates).
set -euo pipefail

if [ $# -ne 4 ] || { [ "$1" != export ] && [ "$1" != upload ]; }; then
  echo "쓰는 법: bash scripts/ios_export.sh export|upload <묶음.xcarchive> <키 파일.p8> <팀 ID>" >&2
  exit 2
fi
mode="$1"
archive="$2"
key="$3"
team="$4"
root="$(cd "$(dirname "$0")/.." && pwd)"
ios="$root/app/ios/App"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
fail() { echo "::error::$1"; exit 1; }

web="$archive/Products/Applications/App.app/public"
[ -f "$web/index.html" ] || fail "묶음에서 화면을 찾지 못했다: $web"
map="$(find "$archive" \( -name 'basemap.json' -o -name 'routes.json' \) | head -1)"
[ -z "$map" ] || fail "묶음에 지도 자료가 들어 있어서 애플에 보내지 않는다: ${map##*/} (docs/app.md 'TestFlight 에 올리기')"

# method app-store-connect: 스토어와 TestFlight. 빌드 번호는 우리가 정한 것을 그대로 쓴다(애플이 바꾸지 않게)
cat > "$work/options.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>method</key>
	<string>app-store-connect</string>
	<key>destination</key>
	<string>$mode</string>
	<key>signingStyle</key>
	<string>automatic</string>
	<key>teamID</key>
	<string>$team</string>
	<key>manageAppVersionAndBuildNumber</key>
	<false/>
	<key>uploadSymbols</key>
	<true/>
</dict>
</plist>
PLIST

xcodebuild -exportArchive -archivePath "$archive" -exportOptionsPlist "$work/options.plist" -exportPath "$work/out" \
  -allowProvisioningUpdates -authenticationKeyPath "$key" -authenticationKeyID "$KEY_ID" -authenticationKeyIssuerID "$ISSUER_ID"

version() { /usr/libexec/PlistBuddy -c "Print :CFBundleShortVersionString" -c "Print :CFBundleVersion" "$1/Info.plist" | tr '\n' ' '; }
summary() { echo "$1"; if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then echo "$1" >> "$GITHUB_STEP_SUMMARY"; fi; }

if [ "$mode" = upload ]; then
  summary "- App Store Connect 에 올렸다: $(version "$archive/Products/Applications/App.app"). 처리가 끝나면 TestFlight 에 나온다"
  exit 0
fi

ipa="$(find "$work/out" -name '*.ipa' | head -1)"
[ -n "$ipa" ] || fail "내보낸 파일이 없다"
unzip -q "$ipa" -d "$work/ipa"
app="$work/ipa/Payload/App.app"
codesign --verify --deep --strict "$app" || fail "서명이 맞지 않는다"

# 권한 파일에 적은 것이 배포 서명에도 그대로 있는지, 우리 팀의 앱인지, 디버깅이 꺼졌는지
check() {
  codesign -d --entitlements - --xml "$1" 2>/dev/null > "$work/have.plist"
  python3 - "$work/have.plist" "$2" "$3" <<'PY'
import plistlib, sys
have, want = (plistlib.load(open(p, "rb")) for p in sys.argv[1:3])
bad = [f"{k}: {have.get(k)!r} (바라는 값 {v!r})" for k, v in want.items() if have.get(k) != v]
if have.get("application-identifier") != sys.argv[3]:
    bad.append(f"application-identifier: {have.get('application-identifier')!r}")
if have.get("get-task-allow"):
    bad.append("get-task-allow 가 켜져 있다")
for line in bad:
    print(f"::error::{line}")
sys.exit(1 if bad else 0)
PY
}
id="$(/usr/libexec/PlistBuddy -c "Print :CFBundleIdentifier" "$app/Info.plist")"
check "$app" "$ios/App/App.entitlements" "$team.$id" || fail "앱의 권한이 배포 서명에서 빠졌다"
summary "### TestFlight 에 올릴 앱"
summary "- 판(빌드 번호): $(version "$app") · $(du -h "$ipa" | cut -f1)"
for item in "$app"/PlugIns/*.appex; do
  [ -e "$item" ] || continue
  name="$(basename "$item" .appex)"
  check "$item" "$ios/$name/$name.entitlements" "$team.$(/usr/libexec/PlistBuddy -c "Print :CFBundleIdentifier" "$item/Info.plist")" \
    || fail "$name 의 권한이 배포 서명에서 빠졌다"
  summary "- 같이 든 것: $name"
done
summary "- 서명과 권한 확인 통과"
