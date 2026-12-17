"""아이폰 앱의 로그인 버튼에 들어갈 Apple 로고를 애플에서 받아 앱 묶음에만 넣는다 — 백엔드 update209.

    python scripts/ios_logo.py        # npx cap sync ios 뒤에. app/ios/App/App/public/icons/apple-logo.svg 를 만든다

GitHub Actions 의 app·ios-release 가 아이폰 앱을 지을 때만 돌린다. 로고는 애플의 것이라 저장소에 두지 않는다.
받는 묶음(dmg)에 허락이 들어 있다: Developer Artwork License Agreement for Sign in with Apple (EA1677, 2020-01-30). 법무가 읽고 적은 조건(12/17):
- Apple 로 로그인하는 버튼 안에만, 애플 운영체제에서 도는 앱에만 쓴다. 웹과 안드로이드 묶음에는 넣지 않는다(그래서 넣는 자리를 받지 않고 여기에 박아 둔다).
- 파일을 저장소, 사이트, Actions 산출물에 따로 두지 않는다. SVG 의 경로를 코드에 옮겨 적는 것도 같다.
- 자르거나 줄이거나 색을 바꾸지 않고 받은 그대로 넣는다.
허락의 글도 같이 대 보려고 로고 하나가 아니라 묶음 전체의 지문(SHA-256)을 본다. 애플이 묶음을 바꾸면 여기서 멈춘다. 그때는 법무가 새 글을 읽은 다음에 SHA256 을 바꾼다.

맥에서 dmg 를 열면 동의 창이 떠서 스크립트로 열기 까다롭다. 파일 하나만 꺼내면 되므로 표준 라이브러리로 푼다(맥이 아니어도 된다).
"""
import hashlib
import plistlib
import struct
import subprocess
import sys
import zlib
from pathlib import Path

URL = "https://devimages-cdn.apple.com/design/resources/download/Logo-Sign-in-with-Apple.dmg"
SHA256 = "99fba5c8a294a86653294b3766d7ce21dde47cc75a77367659c45ea168699af6"
TITLE = "Left Black Logo Medium"  # 묶음의 SVG 여덟 가운데 하나(31×44, 디자인 12/17)
PUBLIC = Path(__file__).resolve().parent.parent / "app" / "ios" / "App" / "App" / "public"


def fail(why: str) -> None:
    sys.exit(f"::error::Apple 로고: {why}")


def fetch() -> bytes:
    """묶음을 받는다. 실행기에 늘 있는 curl 로(끊기면 세 번 더)"""
    got = subprocess.run(["curl", "-fsSL", "--retry", "3", "--connect-timeout", "20", "--max-time", "120", URL], capture_output=True)
    if got.returncode:
        fail(f"받지 못했다({got.stderr.decode('utf-8', 'replace').strip()})")
    return got.stdout


def check(dmg: bytes) -> bytes:
    if hashlib.sha256(dmg).hexdigest() != SHA256:
        fail("애플이 묶음을 바꿨다. 허락의 글도 바뀌었을 수 있으니 법무가 읽은 다음에 지문을 고친다(이 파일 머리)")
    return dmg


def unpack(dmg: bytes) -> bytes:
    """dmg(UDIF) → 디스크의 내용. 꼬리 512바이트가 plist 의 자리를, 그 안의 blkx 가 눌러 담은 덩이들의 자리를 적어 둔다"""
    tail = dmg[-512:]
    if tail[:4] != b"koly":
        fail("dmg 가 아니다")
    at, size = struct.unpack(">QQ", tail[216:232])
    disk = bytearray()
    for part in plistlib.loads(dmg[at:at + size])["resource-fork"]["blkx"]:
        table = part["Data"]
        first, _, base = struct.unpack(">QQQ", table[8:32])
        for i in range(struct.unpack(">I", table[200:204])[0]):
            kind, _, sector, _, start, length = struct.unpack(">IIQQQQ", table[204 + 40 * i:244 + 40 * i])
            if kind not in (0x80000005, 1):  # zlib 로 누른 것, 그대로 둔 것. 나머지는 빈 자리와 끝 표시
                continue
            data = dmg[base + start:base + start + length]
            if kind != 1:
                data = zlib.decompress(data)
            where = (first + sector) * 512
            disk.extend(bytes(max(0, where + len(data) - len(disk))))
            disk[where:where + len(data)] = data
    return bytes(disk)


def pick(disk: bytes) -> bytes:
    """제목이 TITLE 인 SVG 하나를 바이트 그대로. 파일은 디스크에 이어져 있고 뒤에 남는 자리는 0 이다"""
    mark = f"<title>{TITLE}</title>".encode()
    if disk.count(mark) != 1:
        fail(f"'{TITLE}' 이 하나가 아니다")
    begin = disk.rfind(b"<?xml", 0, disk.index(mark))
    svg = disk[begin:disk.index(b"\0", begin)]
    if begin < 0 or not svg.rstrip().endswith(b"</svg>"):
        fail("SVG 를 온전히 꺼내지 못했다")
    return svg


def main() -> None:
    if not (PUBLIC / "index.html").exists():
        fail("npx cap sync ios 를 먼저 돌린다")
    svg = pick(unpack(check(fetch())))
    out = PUBLIC / "icons" / "apple-logo.svg"
    out.parent.mkdir(exist_ok=True)
    out.write_bytes(svg)
    print(f"Apple 로고: {out.relative_to(PUBLIC.parent)} ({len(svg)}바이트)")


if __name__ == "__main__":
    main()
