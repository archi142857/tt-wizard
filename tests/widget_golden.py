"""안드로이드 위젯·알림의 셈을 돌려 답을 받는다(update207). 아이폰 쪽은 같은 셈을 옮긴 것이라 이 답과 견준다.

- 물음은 글 한 줄씩(tests/widget_java/com/ttwizard/app/WidgetGolden.java 의 차례), 답은 JSON 배열.
- JDK 가 없으면 None 을 준다(부르는 시험이 건너뛴다)."""
import json
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
JAVA = ROOT / "app" / "android" / "app" / "src" / "main" / "java" / "com" / "ttwizard" / "app"


def answers(tmp: Path, asks: list[tuple], data: dict[str, object] = {}, maps: list[Path] = ()) -> list | None:
    """asks = (이름, 값 …)의 목록, data = 자료 이름 → JSON 으로 쓸 값, maps = basemap·campus·routes"""
    if shutil.which("javac") is None or shutil.which("java") is None:
        return None
    out = tmp / "golden-classes"
    sources = [JAVA / f"{n}.java" for n in ("WidgetData", "RouteMap", "ClassAlerts", "BookNews", "LimitNews", "Wrap")]
    sources += [ROOT / "tests" / "widget_java" / "com" / "ttwizard" / "app" / "WidgetGolden.java", *sorted((ROOT / "tests" / "widget_java" / "org").rglob("*.java"))]
    if not out.exists():
        subprocess.run(["javac", "-encoding", "UTF-8", "-d", str(out), *map(str, sources)], check=True, capture_output=True)
    for name, value in data.items():
        (tmp / f"{name}.json").write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")
    sheet = tmp / "asks.txt"
    sheet.write_text("\n".join("\t".join(map(str, a)) for a in asks) + "\n", encoding="utf-8")
    run = subprocess.run(["java", "-cp", str(out), "com.ttwizard.app.WidgetGolden", str(sheet), str(tmp), *map(str, maps)], check=True, capture_output=True)
    return json.loads(run.stdout.decode("utf-8"))
