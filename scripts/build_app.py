"""웹 화면(web/)을 스토어 앱(Capacitor) 묶음 app/www/ 로 옮긴다. 방법·순서는 docs/app.md.

  python scripts/export_web.py      # web/data/ (자료가 없거나 오래됐으면 먼저)
  cd app && npm ci && cd ..         # Capacitor·글꼴 (처음 한 번, package-lock.json 이 바뀌면 다시)
  python scripts/build_app.py       # → app/www/
  cd app && npx cap sync            # → android/, ios/ 에 복사하고 플러그인을 잇는다

하는 일
  - web/ 의 화면·엔진·지도·아이콘·자료(지난 학기 포함)를 복사한다. 앱이 첫 실행부터 오프라인으로 돈다(디자인 규칙 '스토어 출시').
    서비스 워커(sw.js, 앱은 파일을 품고 있다), 3D·2D 모델(model/, vendor/three/), 실측 페이지(field/), 웹에만 둔 개발자 메뉴(js/dev.js)·관리자 화면(js/admin.js·admin-core.js·admin-status.js·admin-feedback.js)·소개(intro/ 와 index.html 의 <!-- intro --> 칸), 개발용 파일은 뺀다.
  - 글꼴 Pretendard 를 CDN 대신 앱에 넣는다(app/node_modules/pretendard, npm ci 뒤). 없으면 CDN 그대로 두고 알린다.
  - 앱에만 들어가는 다른 사람 코드의 고지문(licenses/*.txt: Capacitor, AndroidX, Cordova)을 묶음의 licenses/ 로 넣는다.
    웹에도 쓰는 고지문(web/licenses/: SNUTT, Pretendard)은 web/ 을 복사할 때 같은 licenses/ 로 들어간다.
    앱의 '오픈소스 라이선스' 화면이 연다(MIT·Apache-2.0 은 고지문을 함께 배포하라고 한다).
  - app/src/native.js 를 js/native.js 로 넣고 index.html <head> 에서 app.js 보다 먼저 부른다:
    자료를 웹 서버에서 새로 받기(안 되면 받아 둔 것 → 앱에 넣은 것), 안드로이드 뒤로 가기, <html data-platform>.
    app/src/widget-map.js(아이폰 동선 지도 위젯의 그림)도 js/ 에 넣는다. native.js 가 아이폰에서만 읽는다.
  - --no-map 이면 지도 자료(MAP_DATA: 바탕 지도와 길)를 넣지 않는다: 앱이 웹에서 받는다(native.js fetchMap). 수치지형도에서 온 것이라 앱에 든 채로 애플에 올리면
    국외반출이다(법무 12/17). 아이폰 앱은 늘 이렇게 짓는다(app.yml, ios-release.yml).
  표준 라이브러리만 쓴다.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
from datetime import datetime, timezone
from pathlib import Path

from common import console_safe

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
APP = ROOT / "app"
OUT = APP / "www"
NATIVE = APP / "src" / "native.js"
WIDGET_MAP = APP / "src" / "widget-map.js"  # 아이폰 동선 지도 위젯의 그림(native.js 가 부른다, update207)
FONT = APP / "node_modules" / "pretendard"
LICENSES = ROOT / "licenses"  # 앱에만 들어가는 다른 사람 코드의 고지문 → 앱 묶음의 licenses/(web/licenses/ 와 같은 곳)
REMOTE = "https://archi142857.github.io/tt-wizard/"  # 앱이 자료를 새로 받는 곳 (GitHub Pages, 끝에 /)

SKIP_DIRS = {"model", "field", "three", "privacy", "support", "terms", "delete-account"}  # 3D·2D 모델과 three.js, 실측 페이지,
# 개인정보 처리방침·문의·이용 규칙·계정 삭제 안내 페이지(앱은 웹 주소를 바깥 링크로 연다. 앱에 옛 판이 남지 않게. scripts/legal_pages.py, update116)
SKIP_TOP = {"t", "f", "intro"}  # web/ 바로 아래의 링크 미리보기 페이지(시간표 t/, 친구 초대 f/, update163): 메신저 카드용이라 앱은 쓰지 않는다(링크는 App Links 로 앱이 연다).
#                                  웹 소개의 그림(intro/, update196): 브라우저로 처음 온 사람에게만 보인다
SKIP_FILES = {"sw.js", "README.md", "package.json", "dev.js", "admin.js", "admin-core.js", "admin-status.js", "admin-feedback.js",  # 서비스 워커, 설명, node 테스트용 모듈 표시,
              "og-default.png", "og-timetable.png", "og-friend.png",  # 링크 미리보기 그림(웹에만, update163)
              "credits.json"}  # 베타 테스터 닉네임(update198): 앱은 웹에서 받아 보여 준다. 이름이 앱 파일에 남지 않게
# 웹에만 둔 개발자 메뉴(js/dev.js: 스토어 앱은 열지 않는다. 숨긴 기능을 앱에 넣지 않는다, 법무 10/24),
# 웹에만 둔 관리자 화면(js/admin.js·admin-core.js·admin-status.js·admin-feedback.js, update140: 사용자 11/18 '앱에까지 넣으면 앱이 나 하나 때문에 무거워질테니 웹에서만')
UNTIL_USED = {"js/requirements.js": "requirements.js", "data/requirements": "data/requirements",  # 화면이 아직 부르지 않는 모듈·자료:
              "js/ics.js": "ics.js", "data/calendar.json": "data/calendar.json",
              "js/limits.js": "limits.js", "data/limits.json": "data/limits.json"}
# 묶음의 다른 HTML·JS 가 이름을 부를 때만 넣는다(졸업 요건·성적 계산 docs/requirements.md, 캘린더 파일 docs/calendar.md,
# 수강 제한 알림 docs/limits.md.
# 숨긴 기능을 앱에 넣지 않는다, 법무 10/24)
MAP_DATA = ("data/basemap.json", "data/routes.json")  # 수치지형도로 만든 지도 자료: 바탕 지도, 건물 사이 길(data/graph_patch/README.md)
INTRO = re.compile(r"[ \t]*<!-- intro -->.*?<!-- /intro -->[ \t]*\n?", re.S)  # index.html 의 웹 소개(update196). 앱 묶음에서는 지운다
NEEDED = ("index.html", "style.css", "js/app.js", "js/engine.js", "js/search-worker.js", "js/search.js", "js/timetables.js",
          "data/campus.json", "data/courses.json")
FONT_CSS = "pretendardvariable-dynamic-subset.css"
CDN_FONT = re.compile(r'<link rel="stylesheet" href="https://cdn\.jsdelivr\.net/gh/orioncactus/pretendard@[^"]+'
                      r'/dist/web/variable/pretendardvariable-dynamic-subset(?:\.min)?\.css"[^>]*>')
CDN_PRECONNECT = re.compile(r'[ \t]*<link rel="preconnect" href="https://cdn\.jsdelivr\.net"[^>]*>\n?')


def build_id() -> str:
    """앱 빌드 표시: UTC 시각 + git 커밋. 앱을 새로 내면 받아 둔 자료 대신 새 스냅샷부터 쓴다(native.js)."""
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    try:
        rev = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, capture_output=True, text=True,
                             timeout=10).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        rev = ""
    return f"{stamp}-{rev}" if rev else stamp


def copy_web(web: Path, out: Path) -> int:
    def ignore(folder: str, names: list[str]) -> set[str]:
        here = Path(folder)
        return {n for n in names if (n in SKIP_DIRS and (here / n).is_dir()) or (n in SKIP_FILES and (here / n).is_file())
                or (n in SKIP_TOP and here == web and (here / n).is_dir())}

    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(web, out, ignore=ignore)
    return sum(1 for p in out.rglob("*") if p.is_file())


def drop_unused(out: Path) -> list[str]:
    """UNTIL_USED 가운데 묶음의 다른 HTML·JS 가 이름을 부르지 않는 것을 뺀다(뺀 것의 목록). 빼려는 것 안의 글은 세지 않는다."""
    pending = {rel: out / rel for rel in UNTIL_USED if (out / rel).exists()}

    def inside(p: Path) -> bool:
        return any(p == q or q in p.parents for q in pending.values())

    texts = [p.read_text(encoding="utf-8", errors="ignore") for p in out.rglob("*")
             if p.is_file() and p.suffix in (".html", ".js", ".mjs") and not inside(p)]
    dropped = []
    for rel, path in pending.items():
        if any(UNTIL_USED[rel] in t for t in texts):
            continue
        if path.is_dir():
            shutil.rmtree(path)
        else:
            path.unlink()
        dropped.append(rel)
    return dropped


def patch_index(html: str, local_font: bool) -> str:
    """CDN 글꼴 → 앱에 넣은 글꼴, 웹 소개는 빼고, native.js 를 <head> 끝(app.js 모듈보다 먼저)에. 모양이 바뀌었으면 멈춘다."""
    html = INTRO.sub("", html)
    if re.search(r"<!-- /?intro -->", html):
        raise SystemExit("index.html: <!-- intro --> 와 <!-- /intro --> 의 짝이 맞지 않습니다")
    if local_font:
        html, n = CDN_FONT.subn(f'<link rel="stylesheet" href="vendor/pretendard/{FONT_CSS}">', html)
        if n != 1:
            raise SystemExit("index.html: Pretendard CDN <link> 를 찾지 못했습니다 (scripts/build_app.py CDN_FONT 를 고치세요)")
        html = CDN_PRECONNECT.sub("", html)
    if html.count("</head>") != 1 or 'src="js/app.js"' not in html:
        raise SystemExit("index.html: </head> 나 js/app.js 를 찾지 못했습니다")
    return html.replace("</head>", '<script src="js/native.js"></script>\n</head>', 1)


def copy_font(out: Path) -> bool:
    src = FONT / "dist" / "web" / "variable"
    if not (src / FONT_CSS).exists():
        return False
    dst = out / "vendor" / "pretendard"
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src / FONT_CSS, dst / FONT_CSS)
    shutil.copytree(src / "woff2-dynamic-subset", dst / "woff2-dynamic-subset", dirs_exist_ok=True)
    for lic in (FONT / "dist" / "LICENSE.txt", FONT / "LICENSE", FONT / "LICENSE.txt"):
        if lic.exists():  # SIL OFL: 글꼴과 함께 라이선스를 둔다
            shutil.copy2(lic, dst / "LICENSE.txt")
            break
    return True


def copy_licenses(out: Path, src: Path = LICENSES) -> int:
    """앱에만 들어가는 고지문을 묶음의 licenses/ 에 더한다. web/licenses/ 에서 온 것과 이름이 겹치면 멈춘다(덮어쓰지 않게)."""
    texts = sorted(src.glob("*.txt"))
    if not texts:
        raise SystemExit(f"{src} 에 고지문(*.txt)이 없습니다")
    dst = out / "licenses"
    dst.mkdir(parents=True, exist_ok=True)
    clash = [t.name for t in texts if (dst / t.name).exists()]
    if clash:
        raise SystemExit(f"licenses/ 와 web/licenses/ 에 같은 이름의 고지문: {', '.join(clash)}")
    for t in texts:
        shutil.copy2(t, dst / t.name)
    return len(texts)


def build(web: Path = WEB, out: Path = OUT, remote: str = REMOTE, tag: str | None = None, maps: bool = True) -> dict:
    missing = [n for n in NEEDED if not (web / n).exists()]
    if missing:
        raise SystemExit(f"web/ 에 없는 파일: {', '.join(missing)} (자료면 먼저 python scripts/export_web.py)")
    if not remote.endswith("/"):
        remote += "/"
    copy_web(web, out)
    if not maps:
        for rel in MAP_DATA:
            (out / rel).unlink(missing_ok=True)
    left_out = drop_unused(out)
    copy_licenses(out)
    local_font = copy_font(out)
    index = out / "index.html"
    index.write_text(patch_index(index.read_text(encoding="utf-8"), local_font), encoding="utf-8")
    bid = tag or build_id()
    native = NATIVE.read_text(encoding="utf-8")
    for key, value in (("__BUILD__", bid), ("__REMOTE__", remote), ("__MAP__", "app" if maps else "web")):
        if native.count(key) != 1:
            raise SystemExit(f"app/src/native.js: {key} 자리가 하나가 아닙니다")
        native = native.replace(key, value)
    (out / "js" / "native.js").write_text(native, encoding="utf-8")
    shutil.copyfile(WIDGET_MAP, out / "js" / WIDGET_MAP.name)
    paths = [p for p in out.rglob("*") if p.is_file()]
    info = {"build": bid, "remote": remote, "files": len(paths), "bytes": sum(p.stat().st_size for p in paths),
            "font": "앱에 넣음" if local_font else "CDN", "map": "앱에 넣음" if maps else "웹에서 받음"}
    (out / "app-build.json").write_text(json.dumps(info, ensure_ascii=False, indent=1), encoding="utf-8")
    info["left_out"] = left_out
    return info


def main(argv: list[str] | None = None) -> int:
    console_safe()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--remote", default=REMOTE, help="앱이 자료를 새로 받는 주소")
    ap.add_argument("-o", "--output", default=str(OUT))
    ap.add_argument("--no-map", action="store_true", help="지도 자료를 넣지 않는다(앱이 웹에서 받는다. 아이폰)")
    args = ap.parse_args(argv)
    info = build(out=Path(args.output), remote=args.remote, maps=not args.no_map)
    print(f"저장: {args.output} (파일 {info['files']}개, {info['bytes'] / 1e6:.1f} MB, 글꼴 {info['font']}, 지도 {info['map']}, 빌드 {info['build']})")
    if info["left_out"]:
        print(f"  화면이 아직 부르지 않아 뺌: {', '.join(info['left_out'])}")
    if info["font"] == "CDN":
        print("  글꼴을 앱에 넣으려면 먼저 app 폴더에서 npm ci")
    print("다음: cd app && npx cap sync")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
