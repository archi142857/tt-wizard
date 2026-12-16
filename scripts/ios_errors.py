"""xcodebuild 기록에서 오류만 뽑아 GitHub Actions 실행 화면에 적는다 — 백엔드 update207.

이 PC 에는 Swift 컴파일러가 없어서 아이폰 코드의 오류는 Actions 에서 처음 본다. 기록은 수만 줄이라 파일·줄·까닭만 모은다:
실행 화면의 표시(annotation, 앞에서 열까지 보인다)와 요약(Summary, 모두).

    python scripts/ios_errors.py <기록.log> …
"""
from __future__ import annotations

import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PLACE = re.compile(r"^(?P<file>/[^:]+):(?P<line>\d+):(?:\d+:)? (?:fatal )?error: (?P<text>.+)$")  # 컴파일 오류와 XCTest 실패
PLAIN = re.compile(r"^(?:.*?\s)?error: (?P<text>.+)$")  # 파일이 없는 오류(링크, 패키지, 서명)


def errors(text: str) -> list[tuple[str, int, str]]:
    """(파일, 줄, 까닭). 같은 것은 한 번, 나온 차례. 파일이 없으면 빈 글과 0"""
    out: list[tuple[str, int, str]] = []
    for line in text.splitlines():
        line = line.strip()
        m = PLACE.match(line)
        if m:
            file = m["file"]
            base = f"{ROOT.as_posix()}/"
            item = (file[len(base):] if file.startswith(base) else file, int(m["line"]), m["text"])
        elif m := PLAIN.match(line):
            item = ("", 0, m["text"])
        else:
            continue
        if item not in out:
            out.append(item)
    return out


def main(argv: list[str]) -> int:
    summary = []
    for name in argv:
        path = Path(name)
        found = errors(path.read_text(encoding="utf-8", errors="replace")) if path.exists() else []
        summary.append(f"### {path.stem}: 오류 {len(found)}개")
        for file, line, text in found:
            place = f" file={file},line={line}" if file else ""
            print(f"::error{place}::{text}")
            summary.append(f"- `{file}:{line}` {text}" if file else f"- {text}")
    where = os.environ.get("GITHUB_STEP_SUMMARY")
    if where:
        with open(where, "a", encoding="utf-8") as f:
            f.write("\n".join(summary) + "\n")
    else:
        print("\n".join(summary))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
