#!/usr/bin/env bash
# 앱 묶음을 잠그고 연다 — 백엔드 update207. ios-release.yml 이 쓰고, app.yml 은 try 로 되는지만 본다.
#   bash scripts/ios_lock.sh cert <키.p8>                             자물쇠(그 키의 인증서)를 만들어 한 줄로 찍는다. 여는 열쇠는 들어 있지 않다
#   bash scripts/ios_lock.sh lock <자물쇠 한 줄> <파일> <잠근 파일>
#   bash scripts/ios_lock.sh open <키.p8> <잠근 파일> <파일>
#   bash scripts/ios_lock.sh try                                      한 번 쓰고 버리는 키로 셋을 이어서 해 보고, 다른 키로는 안 열리는지 본다
#
# 왜 이렇게 하나: 짓는 작업과 올리는 작업을 나눠서(까닭은 ios-release.yml 머리에) 앱 묶음을 산출물로 넘기는데, 공개 저장소의 산출물은 GitHub 에 로그인한 사람이면 누구나 받는다.
# 애플 개발자 약관 7.6 은 앱을 스토어와 TestFlight 말고 다른 길로 남이 받게 두지 말라고 한다(법무 12/17). 그래서 잠가서 올린다.
# 짓는 작업은 npm 꾸러미를 돌리므로 열쇠를 두지 않고 공개키로 잠그기만 한다(CMS, AES-256). 여는 열쇠는 이미 있는 App Store Connect API 키라 비밀값을 더 만들지 않는다.
set -euo pipefail

usage() {
  echo "쓰는 법: bash scripts/ios_lock.sh cert <키.p8> | lock <자물쇠> <파일> <잠근 파일> | open <키.p8> <잠근 파일> <파일> | try" >&2
  exit 2
}
fail() { echo "::error::$1" >&2; exit 1; }

# 맥에 딸려 오는 것은 LibreSSL 이다. 실행기에 OpenSSL 3 이 있으면 그것을 쓴다(잠글 때와 열 때가 같게)
ssl=openssl
for found in /opt/homebrew/opt/openssl@3/bin/openssl /usr/local/opt/openssl@3/bin/openssl; do
  if [ -x "$found" ]; then ssl="$found"; break; fi
done
umask 077
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

cert() {
  printf '[req]\nprompt = no\ndistinguished_name = dn\n[dn]\nCN = ios-archive\n' > "$work/req.cnf"
  "$ssl" req -x509 -new -key "$1" -sha256 -days 2 -config "$work/req.cnf" -out "$work/made.pem"
  base64 < "$work/made.pem" | tr -d '\r\n'
}
lock() {
  [ -n "$1" ] || fail "자물쇠가 비어 있다(앞 작업 lock 의 출력을 본다)"
  printf '%s' "$1" | base64 --decode > "$work/lock.pem"
  "$ssl" cms -encrypt -binary -stream -aes256 -outform DER -in "$2" -out "$3" "$work/lock.pem"
}
unlock() { "$ssl" cms -decrypt -binary -inform DER -inkey "$1" -in "$2" -out "$3"; }

case "${1:-} $#" in
  "cert 2") cert "$2"; echo ;;
  "lock 4") lock "$2" "$3" "$4" ;;
  "open 4") unlock "$2" "$3" "$4" ;;
  "try 1")
    "$ssl" version
    for name in ours other; do
      "$ssl" genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -pkeyopt ec_param_enc:named_curve -out "$work/$name.p8"
    done
    head -c 5000000 /dev/urandom > "$work/file"
    made="$(cert "$work/ours.p8")"
    lock "$made" "$work/file" "$work/locked"
    unlock "$work/ours.p8" "$work/locked" "$work/opened"
    cmp "$work/file" "$work/opened" || fail "열었더니 다르다"
    if unlock "$work/other.p8" "$work/locked" "$work/stolen" 2>/dev/null; then fail "다른 키로도 열린다"; fi
    echo "잠그고 열기: 통과"
    ;;
  *) usage ;;
esac
