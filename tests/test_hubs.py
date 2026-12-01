"""주요 거점(data/hubs.csv, 백엔드 update160): OSM 정류장으로 좌표 채우기(fetch_osm_stops.py), 이동시간 표의 표 밖 지점(slope_travel.py),
웹 자료의 출발·도착 후보(export_web.py). 사용자 11/30 '행정관 셔틀 타는 사람들은 시작 지점이 꼭 동번호 붙은 건물이 아닐수도 있음'."""

import csv
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import export_web as ew  # noqa: E402
import fetch_osm_stops as fs  # noqa: E402
from common import read_rows  # noqa: E402


def _overpass():
    return {"elements": [
        {"type": "node", "id": 1, "lat": 37.46025, "lon": 126.95100, "tags": {"highway": "bus_stop", "name": "행정관", "bus": "yes", "x": "y"}},
        {"type": "node", "id": 2, "lat": 37.46300, "lon": 126.95150, "tags": {"highway": "bus_stop", "name": "서울대학교 행정관"}},  # 300 m 넘게
        {"type": "node", "id": 3, "lat": 37.45990, "lon": 126.95110, "tags": {"public_transport": "platform", "name": "학생회관"}},
        {"type": "node", "id": 1, "lat": 37.46025, "lon": 126.95100, "tags": {"highway": "bus_stop", "name": "행정관"}},  # 겹친 것
        {"type": "way", "id": 9, "tags": {"highway": "bus_stop"}},
    ]}


def _hubs(path: Path, rows) -> Path:
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fs.FIELDS, lineterminator="\n")
        w.writeheader()
        for r in rows:
            w.writerow({k: r.get(k, "") for k in fs.FIELDS})
    return path


def test_stops_and_pick():
    stops = fs.to_stops(_overpass())
    assert [f["properties"]["osm"] for f in stops] == ["node/1", "node/2", "node/3"]  # 점만, 한 번씩
    assert stops[0]["properties"] == {"osm": "node/1", "name": "행정관", "highway": "bus_stop", "bus": "yes"}  # 쓰는 태그만
    near = (37.46002, 126.95129)  # 60동
    f, d = fs.pick(stops, "행정관", near)
    assert f["properties"]["osm"] == "node/1" and 30 < d < 45
    assert fs.pick(stops, "행정관", (37.4700, 126.9600)) is None  # 300 m 안에 없다
    assert fs.pick(stops, "정문", near) is None


def test_fill_hubs(tmp_path):
    campus = tmp_path / "campus.csv"
    campus.write_text("building,name,lat,lon\n60,행정관,37.460020,126.951290\n", encoding="utf-8")
    hubs = _hubs(tmp_path / "hubs.csv", [
        {"building": "STOP60", "name": "행정관 정류장", "travel": "Y", "osm_name": "행정관", "near": "60", "note": "쉼표, 들어간 메모"},
        {"building": "STOP99", "name": "없는 곳", "travel": "Y", "osm_name": "없는곳", "near": "60", "lat": "37.1", "lon": "126.1"}])
    failed = fs.fill_hubs(fs.to_stops(_overpass()), hubs, campus)
    assert failed == ["STOP99"]
    rows = {r["building"]: r for r in read_rows(hubs)}
    assert (rows["STOP60"]["lat"], rows["STOP60"]["lon"]) == ("37.460250", "126.951000")
    assert rows["STOP60"]["source"].startswith("OSM node/1 '행정관' (60동에서 ") and rows["STOP60"]["note"] == "쉼표, 들어간 메모"
    assert (rows["STOP99"]["lat"], rows["STOP99"]["lon"]) == ("37.1", "126.1")  # 못 찾으면 전 값을 그대로


def test_offline_main(tmp_path):
    out = tmp_path / "stops.geojson"
    out.write_text(json.dumps({"type": "FeatureCollection", "features": fs.to_stops(_overpass())}), encoding="utf-8")
    hubs = _hubs(tmp_path / "hubs.csv", [{"building": "STOP60", "name": "행정관 정류장", "travel": "Y", "osm_name": "행정관", "near": "60"}])
    assert fs.main(["--offline", "--hubs", str(hubs), "-o", str(out)]) == 0  # 60동 좌표는 실제 캠퍼스 목록에서
    assert read_rows(hubs)[0]["lat"] == "37.460250"


def test_real_hubs_file():
    rows = read_rows(ROOT / "data" / "hubs.csv")
    assert [r["building"] for r in rows] == ["STOP60"] and rows[0]["name"] == "행정관 정류장" and rows[0]["travel"] == "Y"
    assert rows[0]["near"] in fs.building_coords() and rows[0]["osm_name"] == "행정관"


def test_export_campus_offers_hub_only_with_times(tmp_path):
    hubs = _hubs(tmp_path / "hubs.csv", [{"building": "STOP60", "name": "행정관 정류장", "travel": "Y", "lat": "37.46025", "lon": "126.951"}])
    rows = "from,to,minutes,source\nGATE,60,10.0,route\n60,GATE,9.0,route\n"
    (tmp_path / "travel.csv").write_text(rows, encoding="utf-8")
    (tmp_path / "travel_slope.csv").write_text(rows, encoding="utf-8")
    (tmp_path / "buildings.csv").write_text("building,name,lat,lon\nGATE,정문,37.466,126.948\n60,행정관,37.46002,126.95129\n", encoding="utf-8")
    c = ew.export_campus(tmp_path)
    assert c["homes"] == [["GATE", "정문"]]  # 이동시간 표에 없으면 후보가 아니다
    assert c["buildings"]["STOP60"][:3] == ["행정관 정류장", 37.46025, 126.951]
    rows += "STOP60,60,1.5,route\n60,STOP60,1.4,route\nSTOP60,GATE,11.0,route\nGATE,STOP60,12.0,route\n"
    (tmp_path / "travel.csv").write_text(rows, encoding="utf-8")
    (tmp_path / "travel_slope.csv").write_text(rows, encoding="utf-8")
    c = ew.export_campus(tmp_path)
    assert c["homes"] == [["GATE", "정문"], ["STOP60", "행정관 정류장"]] and "STOP60" in c["ids"]
    _hubs(hubs, [{"building": "STOP60", "name": "행정관 정류장", "travel": "N"}])
    assert ew.export_campus(tmp_path)["homes"] == [["GATE", "정문"]]
