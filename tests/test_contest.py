"""공모전 숫자(scripts/contest_numbers.py)와 경사 계수 비교 길(slope_travel.py --k, experiments.py --travel-slope, export_campus 의 slope_csv).
백엔드 update158. 높이 자료는 쓰지 않는다(이동시간 표만 만든다)."""

import csv
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import contest_numbers as cn  # noqa: E402
import export_web as ew  # noqa: E402


def _travel(path: Path, rows: dict) -> Path:
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["from", "to", "minutes", "source"])
        for (a, b), m in rows.items():
            w.writerow([a, b, m, "slope"])
    return path


def _zones(up: float, down: float, inner: float, science: float) -> dict:
    t = {}
    for i, a in enumerate(cn.LOWER):
        for b in cn.UPPER:
            t[(a, b)] = up + i  # 오르막 16쌍: up, up, up+1, up+1, …, up+7, up+7 → 중앙값 up + 3.5
            t[(b, a)] = down
        for b in cn.LOWER:
            if a != b:
                t[(a, b)] = inner
    for a in cn.SCIENCE:
        for b in cn.UPPER:
            t[(a, b)] = science
    return t


def test_zone_numbers_and_speed_scaling():
    t = _zones(12.0, 9.0, 2.0, 20.0)
    n = cn.zone_numbers(t)
    assert n["up"] == pytest.approx(15.5) and n["up_n"] == 16
    assert n["up_long"] == 8  # 15분 넘는 쌍: up+4 … up+7 의 8쌍
    assert (n["down"], n["inner"], n["science"]) == (9.0, 2.0, 20.0)
    fast = cn.zone_numbers(t, 1.3)  # 1.1 ÷ 1.3 배
    assert fast["up"] == pytest.approx(15.5 * 1.1 / 1.3) and fast["science"] == pytest.approx(20.0 * 1.1 / 1.3)
    assert fast["up_long"] == 4  # 18, 19분 쌍만 15분 넘음(× 0.846 → 15.2, 16.1. 17분 쌍은 14.4)
    del t[("31", "301")]
    with pytest.raises(SystemExit):
        cn.zone_numbers(t)


def test_public_table_reproduces_first_round():
    """앱이 쓰는 표(Tobler)로 공모전 1차에 쓴 숫자가 그대로 나온다(공모전 세션 11/23: 17.8분, 14쌍, 13.4분, 2.6분, 24.5분)."""
    n = cn.zone_numbers(cn.read_travel(ROOT / "data" / "travel_slope.csv"))
    assert round(n["up"], 1) == 17.8 and n["up_long"] == 14
    assert (round(n["down"], 1), round(n["inner"], 1), round(n["science"], 1)) == (13.4, 2.6, 24.5)


def test_main_writes_table(tmp_path):
    a = _travel(tmp_path / "k35.csv", _zones(18.0, 13.0, 2.6, 24.0))
    b = _travel(tmp_path / "k13.csv", _zones(15.0, 12.0, 2.5, 21.0))
    summary = tmp_path / "summary.csv"
    with open(summary, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["home", "home_label", "metric", "value", "unit"])
        w.writerow(["919A", "기숙사", cn.SAVING, "14.8", "분/주"])
        w.writerow(["919A", "기숙사", cn.SAVING_CI, "13.9–15.7", "분/주"])
        w.writerow(["GATE", "정문", cn.SAVING, "99", "분/주"])
    out = tmp_path / "숫자.md"
    assert cn.main(["--travel", f"3.5={a}", f"1.3={b}", "--experiments", f"3.5={summary}", "-o", str(out)]) == 0
    text = out.read_text(encoding="utf-8")
    rows = [line for line in text.splitlines() if line.startswith("| ") and "m/s" in line]
    assert len(rows) == 6 and rows[0].startswith("| Tobler (k 3.5") and rows[3].startswith("| 오르막 실측에 맞춘 식 (k 1.3)")
    assert "| 1.1 m/s | 21.5분 | 16/16 |" in rows[0]  # 18 + 3.5
    assert "| 14.8분 | 13.9–15.7분 |" in text and "99" not in text  # 기숙사 줄만
    for word in ("고도", "해발", "ascent", "net_rise"):  # 높이 값은 넣지 않는다
        assert word not in text


def test_connections_and_late_numbers():
    """연결: 같은 요일, 앞이 끝나고 0~15분 안에 시작, 다른 건물, 다른 과목(백엔드 update159, 공모전 진단)."""
    s = [("A", "001", 0, 540, 590, "39"),   # 월 9:00–9:50 39동
         ("B", "001", 0, 590, 640, "301"),  # 쉬는 시간 0분 → 연결
         ("C", "001", 0, 605, 655, "302"),  # A 끝나고 15분 → 연결(경계)
         ("D", "001", 0, 606, 656, "301"),  # 16분 → 연결 아님
         ("E", "001", 0, 600, 650, "39"),   # 같은 건물 → 아님
         ("A", "002", 0, 595, 645, "43-1"),  # 같은 과목의 다른 분반 → 아님
         ("F", "001", 1, 600, 650, "301")]  # 다른 요일 → 아님
    conns = cn.connections(s)
    assert sorted((a[0], b[0], g) for a, b, g in conns) == [("A", "B", 0), ("A", "C", 15)]
    table = {("39", "301"): 12.0, ("39", "302"): 16.0}
    n = cn.late_numbers(conns, table)
    assert (n["n"], n["late"], n["pairs"], n["lower_upper"], n["missing"]) == (2, 2, 2, 2, 0)
    assert cn.late_numbers(conns, table, 1.3)["late"] == 1  # 1.1 ÷ 1.3 배: 12 → 10.2 > 0분, 16 → 13.5 < 15분
    assert cn.late_numbers(conns, {("39", "301"): 12.0})["missing"] == 1
    assert cn.lower_zone("43-2") and cn.lower_zone("31") and not cn.lower_zone("301") and cn.upper_zone("302")
    assert cn.unit_name("전기·정보공학부") == "전기정보공학부"


def test_diagnosis_reproduces_contest():
    """앱 표(Tobler)와 2026-2 편람으로 공모전 세션 11/30 값이 그대로 나온다: 연결 6,581개 중 1.1 m/s 1,966개(과목 쌍 958),
    1.3 m/s 842개(423), 1.1 m/s 에서 못 가는 연결의 81%(1,592)가 아랫공대 → 윗공대."""
    slots = cn.read_slots(ROOT / "data" / "history" / "2026-2.json")
    conns = cn.connections(slots)
    table = cn.read_travel(ROOT / "data" / "travel_slope.csv")
    a, b = (cn.late_numbers(conns, table, v) for v in (1.1, 1.3))
    assert (a["n"], a["late"], a["pairs"], a["lower_upper"], a["missing"]) == (6581, 1966, 958, 1592, 0)
    assert (b["late"], b["pairs"]) == (842, 423)


def test_export_campus_reads_other_slope_table(tmp_path):
    data = ROOT / "data"
    base = ew.export_campus(data)
    rows = list(csv.DictReader(open(data / "travel_slope.csv", encoding="utf-8")))
    a, b = rows[0]["from"], rows[0]["to"]
    rows[0]["minutes"] = "99.5"
    alt = tmp_path / "travel_slope_k13.csv"
    with open(alt, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["from", "to", "minutes", "source"], lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
    other = ew.export_campus(data, alt)
    i, j = other["ids"].index(a), other["ids"].index(b)
    assert other["slope"][i][j] == 99.5 and base["slope"][i][j] != 99.5
    assert other["flat"] == base["flat"]  # 평지 표는 그대로


def test_experiments_travel_slope_keeps_results(tmp_path):
    ex = pytest.importorskip("experiments")
    with pytest.raises(SystemExit):  # results/experiments 를 덮지 않게
        ex.main(["--travel-slope", str(tmp_path / "k13.csv")])
    assert ex.SLOPE_CSV is None  # 막힌 실행은 다음 실험의 표를 바꾸지 않는다
