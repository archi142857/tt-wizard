"""아이폰 동선 지도 위젯의 그림(app/src/widget-map.js, update207): 짜임의 숫자와 색이 안드로이드(RouteMap.java, DayMapBitmap.java)와 같은지.

같은 그림을 두 언어로 그려서 한쪽만 고치면 어긋난다. 숫자는 실제 바탕·길 자료로 만든 여러 날에서 견준다(node 와 JDK 가 없으면 건너뛴다)."""
import json
import random
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "scripts"), str(ROOT / "tests")]
import export_web as ew  # noqa: E402
import widget_golden  # noqa: E402

BITMAP = ROOT / "app" / "android" / "app" / "src" / "main" / "java" / "com" / "ttwizard" / "app" / "DayMapBitmap.java"


@pytest.fixture(scope="module")
def drawn(tmp_path_factory):
    """(물음, 아이폰의 답, 안드로이드의 답)"""
    if shutil.which("node") is None:
        pytest.skip("node 없음")
    tmp = tmp_path_factory.mktemp("map")
    assert ew.main(["--data", str(ROOT / "data"), "-o", str(tmp / "web")]) == 0
    maps = [tmp / "web" / f for f in ("basemap.json", "campus.json", "routes.json")]
    ids = list(json.loads(maps[1].read_text(encoding="utf-8"))["buildings"])
    rand = random.Random(20261217)
    asks = [("map", "GATE", "301", 728, 340, 2), ("map", "", "301", 728, 340, 2), ("map", "301", "301,301", 728, 340, 2), ("map", "GATE", "", 728, 340, 2),
            ("map", "", "", 728, 340, 2), ("map", "", "모름", 300, 200, 2), ("map", "GATE", "301,,302,301,302", 1010, 480, 2.5)]
    for _ in range(80):
        day = [rand.choice([*rand.sample(ids, 5), ""]) for _ in range(rand.randint(1, 6))]
        w, h = rand.choice([(292, 100), (321, 106), (338, 116), (364, 128), (292, 266), (364, 340)])
        dp = rand.choice([2, 2.5, 3])
        asks.append(("map", rand.choice(["GATE", rand.choice(ids), ""]), ",".join(day), int(w * dp), int(h * dp), dp))
    theirs = widget_golden.answers(tmp, asks, maps=maps)
    run = subprocess.run(["node", str(ROOT / "tests" / "widget_map_runner.mjs"), str(tmp / "asks.txt") if theirs else _sheet(tmp, asks), *map(str, maps)],
                         capture_output=True, text=True, encoding="utf-8")
    assert run.returncode == 0, run.stderr
    return asks, json.loads(run.stdout), theirs


def _sheet(tmp: Path, asks: list[tuple]) -> str:
    sheet = tmp / "asks.txt"
    sheet.write_text("\n".join("\t".join(map(str, a)) for a in asks) + "\n", encoding="utf-8")
    return str(sheet)


def test_day_map_matches_android(drawn):
    """길, 비킨 돌아가는 길, 선 끝과 핀을 잇는 점선, 핀의 자리와 번호, 배율이 안드로이드와 같다(화소로 0.05 안. 안드로이드는 float 이라 끝자리가 다르다)"""
    asks, ours, theirs = drawn
    if theirs is None:
        pytest.skip("JDK 없음")
    assert len(ours["plans"]) == len(theirs) == len(asks)
    near = lambda want: pytest.approx(want, abs=0.05)  # noqa: E731
    seen = {"stubs": 0, "back": 0, "joined": 0}
    for ask, a, b in zip(asks, ours["plans"], theirs):
        assert (a is None) == (b is None), ask
        if a is None:
            continue
        assert a["view"] == pytest.approx(b["view"], rel=1e-9), ask
        assert (a["home"] is None) == (b["home"] is None) and (a["home"] is None or a["home"] == near(b["home"])), ask
        assert [s[2] for s in a["spots"]] == [s[2] for s in b["spots"]] and [x for s in a["spots"] for x in s[:2]] == near([x for s in b["spots"] for x in s[:2]]), ask
        assert [(lg["back"], lg["ends"], len(lg["px"]), len(lg["stubs"])) for lg in a["legs"]] == \
            [(lg["back"], lg["ends"], len(lg["px"]), len(lg["stubs"])) for lg in b["legs"]], ask
        for x, y in zip(a["legs"], b["legs"]):
            assert x["px"] == near(y["px"]) and [v for s in x["stubs"] for v in s] == near([v for s in y["stubs"] for v in s]), ask
            seen["stubs"] += len(x["stubs"])
            seen["back"] += x["back"]
        seen["joined"] += sum(", " in s[2] for s in a["spots"])
    assert all(seen.values()), seen  # 견준 날들에 점선, 돌아가는 길, 묶인 핀이 다 들어 있다


def test_day_map_without_places_or_data(drawn):
    """놓을 자리가 없으면 그림이 없다(위젯은 '강의실이 정해진 수업이 없어요'). 자료가 깨져도 멈추지 않고, 바탕이 없으면 길과 핀만 그린다"""
    asks, ours, _ = drawn
    for ask, p in zip(asks, ours["plans"]):
        if ask[1:3] in (("", ""), ("", "모름")):
            assert p is None
    assert ours["broken"] == [None, 0, 0] and ours["bare"] == 1
    assert ours["sizes"]["areas"] > 100 and ours["sizes"]["roads"] > 50 and ours["sizes"]["places"] > 100


def test_day_map_colors_match_android(drawn):
    """색 세 벌(라이트, 다크, 크리스마스)이 DayMapBitmap 과 같다. 그쪽은 tests/test_widgets.py 가 web/style.css 와 견준다"""
    java = BITMAP.read_text(encoding="utf-8")
    ours = drawn[1]
    tokens = [t.removeprefix("map-") for t in re.findall(r'"([a-z-]+)"', re.search(r"TOKENS = \{(.*?)\};", java, re.S)[1])]
    assert ours["tokens"] == tokens
    for name, mine in ours["inks"].items():
        body = re.search(r"%s = (?:new int\[\] )?\{(.*?)\};" % name.upper(), java, re.S)[1]
        assert [mine[t] for t in tokens] == [f"#{v[-6:].upper()}" for v in re.findall(r"0x([0-9A-Fa-f]{8})", body)], name
