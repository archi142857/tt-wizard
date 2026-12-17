"""아이폰 위젯을 고르는 화면의 동선 지도 보기 그림을 만든다 (백엔드 update207).

안드로이드의 미리 보기 그림(res/drawable/widget_map_preview_art.xml, 디자인 108판)을 SVG 로 옮긴다. 길, 핀, 색이 같다(색은 values(-night)/colors.xml).
지어낸 지도다. 그림에 관한 약속(학교의 장소나 상징으로 부르지 않는다, 광고·유료 테마 전에는 바꾸거나 허락받는다. 법무 10/22)은 그 파일 머리에 있고 여기서도 같다.
크게 놓는 위젯은 거의 정사각형이라 위아래로 땅을 넓힌 그림이 하나 더 있다: 경로와 핀은 그대로 두고 길, 녹지, 건물만 더 그렸다(BELOW·ABOVE).

    python scripts/ios_widget_art.py          # 다시 만든다
    python scripts/ios_widget_art.py --check  # 지금 파일과 같은지 본다(다르면 1)
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "app" / "android" / "app" / "src" / "main" / "res"
ART = RES / "drawable" / "widget_map_preview_art.xml"
OUT = ROOT / "app" / "ios" / "App" / "Widgets" / "Assets.xcassets"
NS = "{http://schemas.android.com/apk/res/android}"

WIDE = (320, 140)  # 안드로이드 그림의 크기. 중간 크기 위젯의 지도 자리(314×112 쯤)를 채우면 위아래가 조금 잘린다
TALL = (320, 314)  # 큰 위젯의 지도 자리(314×308 쯤)
DROP = 87  # 넓힌 그림에서 안드로이드 그림이 놓이는 높이

# 넓힌 땅(안드로이드 그림의 좌표. 위는 y < 0, 아래는 y > 140): (색, 선 굵기(채움이면 0), 길)
GROUND = [
    ("widget_map_green", 0, "M0,3H71.5L70,0c-7,-14 -2,-34 -22,-44c-20,-8 -36,-4 -48,2z"),
    ("widget_map_green", 0, "M214,-87h106v34c-30,10 -58,8 -78,-4c-14,-8 -24,-18 -28,-30z"),
    ("widget_map_green", 0, "M320,137v43c-26,4 -48,-6 -54,-22c-1,-3 0,-9 2,-18l0.7,-3z"),
    ("widget_map_green", 0, "M0,227v-44c22,-10 46,-6 58,10c8,12 6,24 -2,34z"),
]
ROADS = [(12, 9, "M0,178C80,186 190,172 320,186"), (10, 7, "M90,0C102,-19 112,-54 114,-87"), (10, 7, "M0,-34C60,-30 190,-44 292,-34"),
         (10, 7, "M296,0C300,-22 290,-56 296,-87"), (10, 7, "M304,140C307,164 304,200 298,227"), (10, 7, "M150,112C146,134 150,158 154,180")]
HOUSES = [(128, -76, 30, 16), (164, -24, 34, 14), (36, -72, 26, 16), (232, 138, 26, 16), (92, 196, 34, 16), (190, 198, 30, 14), (30, 136, 26, 16), (256, 198, 24, 14)]


def house(x: int, y: int, w: int, h: int) -> str:
    """모서리가 둥근 건물 하나(안드로이드 그림의 건물과 같은 꼴)"""
    return f"M{x + 3},{y}h{w - 6}a3,3 0,0 1,3,3v{h - 6}a3,3 0,0 1,-3,3h-{w - 6}a3,3 0,0 1,-3,-3v-{h - 6}a3,3 0,0 1,3,-3z"


def colors(night: bool) -> dict[str, str]:
    text = (RES / ("values-night" if night else "values") / "colors.xml").read_text(encoding="utf-8")
    return dict(re.findall(r'<color name="(widget_\w+)">(#[0-9A-F]{6})</color>', text))


def paths() -> list[dict[str, str]]:
    """안드로이드 그림의 길들: { d, fill, stroke, width, round }"""
    out = []
    for p in ET.parse(ART).getroot().iter("path"):
        get = lambda k: p.get(NS + k, "")
        out.append({"d": get("pathData"), "fill": get("fillColor"), "stroke": get("strokeColor"), "width": get("strokeWidth"), "round": get("strokeLineCap")})
    return out


def svg(size: tuple[int, int], drop: int, ink: dict[str, str]) -> str:
    def color(ref: str) -> str:
        return ink[ref.removeprefix("@color/")] if ref else "none"

    def line(d: str, fill: str, stroke: str = "", width: str = "", smooth: str = "") -> str:
        pen = f' stroke="{color(stroke)}" stroke-width="{width}"' if stroke else ""
        return f'<path d="{d}" fill="{color(fill)}"{pen}{" stroke-linecap=\"round\" stroke-linejoin=\"round\"" if smooth else ""}/>'

    art = paths()
    body = []
    if drop:
        land, rest = art[0], art[1:]
        assert land["fill"] == "@color/widget_map_land"
        body.append(line(f"M0,{-drop}h{size[0]}v{size[1]}h-{size[0]}z", land["fill"]))
        body += [line(d, c) for c, _, d in GROUND]
        body += [line(d, "", "widget_map_road_line", str(w)) for w, _, d in ROADS]
        # 넓힌 길은 안드로이드 그림의 길과 한 줄로 이어져야 해서 테두리를 다 그린 뒤에 속을 그린다
        first = next(i for i, p in enumerate(rest) if p["stroke"])
        last = next(i for i, p in enumerate(rest) if p["fill"] == "@color/widget_map_building")
        roads = rest[first:last]
        body += [line(p["d"], p["fill"]) for p in rest[:first]]
        body += [line(p["d"], "", p["stroke"], p["width"]) for p in roads if p["stroke"].endswith("road_line")]
        body += [line(d, "", "widget_map_road", str(w)) for _, w, d in ROADS]
        body += [line(p["d"], "", p["stroke"], p["width"]) for p in roads if not p["stroke"].endswith("road_line")]
        body += [line(house(*h), "widget_map_building") for h in HOUSES]
        art = rest[last:]
    body += [line(p["d"], p["fill"], p["stroke"], p["width"], p["round"]) for p in art]
    inner = "\n".join(body)
    if drop:
        inner = f'<g transform="translate(0,{drop})">\n{inner}\n</g>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{size[0]}" height="{size[1]}" viewBox="0 0 {size[0]} {size[1]}">\n{inner}\n</svg>\n'


def files() -> dict[str, str]:
    """만들 파일들(Assets.xcassets 아래의 길 → 글)"""
    info = {"author": "xcode", "version": 1}
    dump = lambda o: json.dumps(o, ensure_ascii=False, indent=2) + "\n"
    images = [{"filename": "light.svg", "idiom": "universal"},
              {"appearances": [{"appearance": "luminosity", "value": "dark"}], "filename": "dark.svg", "idiom": "universal"}]
    out = {"Contents.json": dump({"info": info})}
    for name, size, drop in (("MapSample", WIDE, 0), ("MapSampleLarge", TALL, DROP)):
        out[f"{name}.imageset/Contents.json"] = dump({"images": images, "info": info, "properties": {"preserves-vector-representation": True}})
        for night in (False, True):
            out[f"{name}.imageset/{'dark' if night else 'light'}.svg"] = svg(size, drop, colors(night))
    return out


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--check", action="store_true")
    check = p.parse_args().check
    bad = 0
    for rel, text in files().items():
        f = OUT / rel
        if check:
            if not f.exists() or f.read_text(encoding="utf-8") != text:
                print(f"다름: {rel}")
                bad = 1
        else:
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_text(text, encoding="utf-8", newline="\n")
    return bad


if __name__ == "__main__":
    sys.exit(main())
