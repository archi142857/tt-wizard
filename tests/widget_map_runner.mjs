// tests/test_ios_map.py 가 부른다: 아이폰 동선 지도 그림의 짜임(app/src/widget-map.js)을 물음마다 JSON 으로 낸다.
// 물음과 답의 꼴은 tests/widget_java/com/ttwizard/app/WidgetGolden.java 의 map 과 같다(안드로이드의 답).
//   node tests/widget_map_runner.mjs <물음 파일> <basemap.json> <campus.json> <routes.json>
import { readFileSync } from "node:fs";
import "../app/src/widget-map.js";

const { parse, plan, INKS, TOKENS } = globalThis.TTWWidgetMap;
const [asks, basemap, campus, routes] = process.argv.slice(2).map((f) => readFileSync(f, "utf8"));
const map = parse({ basemap, campus, routes });
const round = (x) => Math.round(x * 1000) / 1000;
const plans = asks.split("\n").filter((s) => s.startsWith("map\t")).map((line) => {
  const [, home, stops, w, h, dp] = line.split("\t");
  const p = plan(map, stops.split(","), home, +w, +h, +dp);
  return p && {
    legs: p.legs.map((lg) => ({ back: lg.back, ends: lg.ends, px: lg.px.map(round), stubs: lg.stubs.map((s) => s.map(round)) })),
    spots: p.spots.map((s) => [round(s.x), round(s.y), s.label]),
    home: p.home && [round(p.home.x), round(p.home.y)],
    view: [p.scale, p.ox, p.oy, p.metersPerPx],
  };
});
const broken = parse({ basemap: "{", campus: "null", routes: "" }); // 자료가 깨졌거나 없으면 그 부분만 빠진다
console.log(JSON.stringify({ plans, inks: INKS, tokens: TOKENS,
  sizes: { areas: map.areas.building.length, roads: map.lines.road.length, places: Object.keys(map.where).length },
  broken: [plan(broken, ["301"], "GATE", 300, 200, 2), Object.keys(broken.areas).length, Object.keys(broken.where).length],
  bare: plan(parse({ campus }), ["301"], "", 300, 200, 2)?.spots.length ?? 0 }));
