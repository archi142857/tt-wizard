"""OpenStreetMap에서 캠퍼스 둘레의 버스·셔틀 정류장 점을 받아 data/osm_stops.geojson 으로 저장하고, data/hubs.csv 의 주요 거점 좌표를
그 정류장으로 채운다(백엔드 update160, 사용자 11/30 '행정관 셔틀 타는 사람들은 시작 지점이 꼭 동번호 붙은 건물이 아닐수도 있음.
주요 거점은 만들어야 할 듯', 거점은 사용자가 고른 행정관 정류장 하나).

  python scripts/fetch_osm_stops.py              # 받고 거점을 채운다
  python scripts/fetch_osm_stops.py --offline    # 받아 둔 data/osm_stops.geojson 으로 거점만 다시 채운다

- 인터넷이 되는 PC 에서 돌린다(클라우드 작업 공간에서는 OSM 서버가 막혀 있다). 채운 뒤 python scripts/slope_travel.py 를 돌리면
  거점에서 건물까지의 이동시간이 표에 들어가고, 웹 자료(export_web.py)가 그 거점을 출발·도착 후보로 낸다
- 정류장: highway=bus_stop, public_transport=platform·stop_position, amenity=bus_station 인 점(node). 범위는 캠퍼스 건물 둘레 MARGIN
- 거점 줄(hubs.csv)의 osm_name 이 정류장 이름(name, name:ko)에 든 것 가운데 near(동 번호) 건물 좌표에서 가장 가까운 것을 고른다.
  MAX_M 보다 멀거나 하나도 없으면 고르지 않고 실패로 끝난다(그 거점은 좌표가 비어 slope_travel.py 가 지점으로 쓰지 않는다)
- 데이터 © OpenStreetMap contributors (ODbL). 정류장 이름은 학교 셔틀 안내(snu.ac.kr 관악캠퍼스 셔틀 정류장)에서 쓰는 이름과 맞춘다
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

from common import OSM_META, console_safe, read_rows  # noqa: E402

DATA = ROOT / "data"
OUT = DATA / "osm_stops.geojson"
HUBS = DATA / "hubs.csv"
CAMPUS = DATA / "campus_buildings.csv"
MARGIN = 0.004  # 캠퍼스 건물 둘레(도, 약 350~450 m)
MAX_M = 300.0  # 거점의 near 건물에서 이보다 먼 정류장은 고르지 않는다
KEEP = ("name", "name:ko", "name:en", "highway", "public_transport", "amenity", "bus", "route_ref", "operator", "network", "shelter")
FIELDS = ["building", "name", "kind", "lat", "lon", "travel", "source", "note", "osm_name", "near"]


def stop_query(bb: str) -> str:
    return (f'[out:json][timeout:90];(node["highway"="bus_stop"]({bb});node["public_transport"~"^(platform|stop_position)$"]({bb});'
            f'node["amenity"="bus_station"]({bb}););out body;')


def to_stops(data: dict) -> list[dict]:
    """Overpass JSON → 정류장 점 GeoJSON Feature (osm 번호와 KEEP 태그만)."""
    feats, seen = [], set()
    for el in data.get("elements", []):
        if el.get("type") != "node" or "lat" not in el or el["id"] in seen:
            continue
        seen.add(el["id"])
        tags = el.get("tags", {})
        props = {"osm": f"node/{el['id']}", **{k: tags[k] for k in KEEP if k in tags}}
        feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [el["lon"], el["lat"]]}, "properties": props})
    return feats


def meters(a: tuple[float, float], b: tuple[float, float]) -> float:
    """(lat, lon) 두 점 사이 거리(m, 캠퍼스 넓이에서는 평면 근사로 충분)."""
    k = math.cos(math.radians((a[0] + b[0]) / 2))
    return math.hypot((a[0] - b[0]) * 111_320, (a[1] - b[1]) * 111_320 * k)


def building_coords(path: Path = CAMPUS) -> dict[str, tuple[float, float]]:
    return {r["building"].strip(): (float(r["lat"]), float(r["lon"])) for r in read_rows(path) if r.get("lat") and r.get("lon")}


def pick(stops: list[dict], osm_name: str, near: tuple[float, float], max_m: float = MAX_M) -> tuple[dict, float] | None:
    """이름에 osm_name 이 든 정류장 가운데 near 에서 가장 가까운 것과 거리(m). max_m 안에 없으면 None."""
    best = None
    for f in stops:
        p = f["properties"]
        if not any(osm_name in (p.get(k) or "") for k in ("name", "name:ko")):
            continue
        lon, lat = f["geometry"]["coordinates"]
        d = meters((lat, lon), near)
        if d <= max_m and (best is None or d < best[1]):
            best = (f, d)
    return best


def fill_hubs(stops: list[dict], hubs: Path = HUBS, campus: Path = CAMPUS) -> list[str]:
    """hubs.csv 의 거점 좌표를 정류장으로 채운다. 못 채운 거점 id 를 돌려준다(그 줄은 전에 있던 값을 그대로 둔다)."""
    rows = read_rows(hubs)
    coords = building_coords(campus)
    failed = []
    for r in rows:
        name, near = (r.get("osm_name") or "").strip(), (r.get("near") or "").strip()
        if not name or near not in coords:
            failed.append(r["building"])
            continue
        got = pick(stops, name, coords[near])
        if got is None:
            failed.append(r["building"])
            continue
        f, d = got
        lon, lat = f["geometry"]["coordinates"]
        r["lat"], r["lon"] = f"{lat:.6f}", f"{lon:.6f}"
        r["source"] = f"OSM {f['properties']['osm']} '{f['properties'].get('name', '')}' ({near}동에서 {d:.0f} m)"
    with open(hubs, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=FIELDS, lineterminator="\n", extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)
    return failed


def main(argv: list[str] | None = None) -> int:
    console_safe()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--offline", action="store_true", help="받지 않고 data/osm_stops.geojson 으로 거점만 채운다")
    ap.add_argument("--hubs", default=str(HUBS))
    ap.add_argument("-o", "--output", default=str(OUT))
    args = ap.parse_args(argv)
    out = Path(args.output)
    if args.offline:
        stops = json.loads(out.read_text(encoding="utf-8"))["features"]
    else:
        from fetch_osm_basemap import overpass
        from fetch_osm_footprints import bbox_from_campus

        s, w, n, e = bbox_from_campus(MARGIN)
        print(f"정류장 받기: 남 {s:.4f} 서 {w:.4f} 북 {n:.4f} 동 {e:.4f}")
        data = overpass(stop_query(f"{s},{w},{n},{e}"))
        if data is None:
            print("받지 못했다 → 몇 분 뒤 다시 실행. 기존 파일은 그대로 둔다")
            return 1
        stops = to_stops(data)
        out.write_text(json.dumps({"type": "FeatureCollection", "meta": OSM_META, "features": stops}, ensure_ascii=False, indent=0),
                       encoding="utf-8")
        print(f"저장: {out} (정류장 {len(stops)}곳)")
    failed = fill_hubs(stops, Path(args.hubs))
    for r in read_rows(Path(args.hubs)):
        print(f"  {r['building']} {r['name']}: " + (f"{r['lat']}, {r['lon']} ← {r['source']}" if r.get("lat") else "못 찾음"))
    if failed:
        names = sorted({f["properties"].get("name", "") for f in stops if f["properties"].get("name")})
        print(f"못 채운 거점 {failed}. 받은 정류장 이름: {', '.join(names[:60])}")
        return 1
    print("→ python scripts/slope_travel.py 로 이동시간 표를 다시 낸다")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
