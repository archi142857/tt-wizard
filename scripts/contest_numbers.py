"""공모전 숫자: 공대 구역 이동시간과 비교 실험의 주간 절약을 경사 계수별로 한 표에 (백엔드 update158).

서울공대 데이터 공모전 2차 보고서(공모전 세션 11/23): 심사위원이 걷는 속도와 경사 가정을 물을 수 있어서, 앱이 쓰는 Tobler(k 3.5)
표와 오르막 실측에 맞춘 경사 계수(k 1.3, docs/field_measurement.md)로 다시 낸 표를 평지 속도 1.1, 1.3, 1.5 m/s 에서 견준다.

  python scripts/contest_numbers.py --travel 3.5=data/travel_slope.csv 1.3=data/local/travel_slope_k13.csv
      --experiments 3.5=data/local/exp_k35/summary.csv 1.3=data/local/exp_k13/summary.csv -o 공모전_수치.md

k 1.3 표는 PC 에서 slope_travel.py --k 1.3 으로, 비교 실험은 experiments.py --travel-slope 로 낸다(높이 자료가 PC 에만 있다).
이 스크립트는 이동시간과 실험 요약만 읽는다. 높이·고도·경사 % 는 읽지도 쓰지도 않는다.

구역(2026-2 편람에서 공대 학부 수업이 열리는 동, 공모전 세션 11/23)
  아랫공대 31, 33, 34, 35, 36, 38, 39, 43동 · 윗공대 301, 302동 · 자연과학관 24~27동
숫자
  오르막      아랫공대 → 윗공대 16쌍의 중앙값과 15분 넘는 쌍
  내리막      윗공대 → 아랫공대 16쌍의 중앙값
  아랫공대 안  아랫공대 동끼리 56쌍(방향별)의 중앙값
  자연과학관   24~27동 → 윗공대 8쌍의 중앙값
  평지 속도 1.1 m/s 로 낸 표를 1.3, 1.5 m/s 에서는 1.1 ÷ 속도 배로 본다(경사 반영 시간은 평지 속도에 반비례한다. 빠른 경로를
  고르는 6초 기준만 다르다. 공모전 세션이 1차에 낸 방식과 같다)
  비교 실험   experiments.py summary.csv 의 기숙사(919A) '이동시간 절약 (평균)'과 95% 구간
"""

from __future__ import annotations

import argparse
import csv
import statistics
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import console_safe  # noqa: E402

LOWER = ["31", "33", "34", "35", "36", "38", "39", "43"]  # 아랫공대
UPPER = ["301", "302"]  # 윗공대
SCIENCE = ["24", "25", "26", "27"]  # 자연과학관
SPEEDS = [1.1, 1.3, 1.5]  # 평지 속도(m/s). 표는 1.1 로 낸 것
BASE_SPEED = 1.1
LONG = 15.0  # 오르막에서 '15분 넘는 쌍'
DORM = "919A"
SAVING = "이동시간 절약 (평균)"
SAVING_CI = "이동시간 절약 평균의 95% 구간"
NAMES = {3.5: "Tobler (k 3.5, 앱이 쓰는 값)", 1.3: "오르막 실측에 맞춘 식 (k 1.3)"}


def read_travel(path: Path) -> dict[tuple[str, str], float]:
    with open(path, newline="", encoding="utf-8-sig") as f:
        return {(r["from"].strip(), r["to"].strip()): float(r["minutes"]) for r in csv.DictReader(f)}


def pick(table: dict, pairs: list[tuple[str, str]]) -> list[float]:
    missing = [p for p in pairs if p not in table]
    if missing:
        raise SystemExit(f"이동시간 표에 없는 쌍: {missing[:5]}")
    return [table[p] for p in pairs]


def zone_numbers(table: dict[tuple[str, str], float], speed: float = BASE_SPEED) -> dict:
    """구역 숫자(분). 표는 평지 속도 1.1 m/s 로 낸 것이라 speed 에서는 1.1 ÷ speed 배."""
    f = BASE_SPEED / speed
    up = [t * f for t in pick(table, [(a, b) for a in LOWER for b in UPPER])]
    down = [t * f for t in pick(table, [(b, a) for a in LOWER for b in UPPER])]
    inner = [t * f for t in pick(table, [(a, b) for a in LOWER for b in LOWER if a != b])]
    science = [t * f for t in pick(table, [(a, b) for a in SCIENCE for b in UPPER])]
    return {"speed": speed, "up": statistics.median(up), "up_long": sum(t > LONG for t in up), "up_n": len(up),
            "down": statistics.median(down), "inner": statistics.median(inner), "science": statistics.median(science)}


def read_saving(path: Path) -> tuple[str, str]:
    """experiments.py summary.csv → (기숙사 '이동시간 절약 (평균)', 95% 구간)."""
    with open(path, newline="", encoding="utf-8-sig") as f:
        rows = {r["metric"]: r["value"] for r in csv.DictReader(f) if r["home"] == DORM}
    if SAVING not in rows:
        raise SystemExit(f"{path}: 기숙사({DORM}) '{SAVING}' 줄이 없다")
    return rows[SAVING], rows.get(SAVING_CI, "")


def pairs_arg(values: list[str]) -> dict[float, Path]:
    out = {}
    for v in values:
        k, sep, path = v.partition("=")
        if not sep:
            raise SystemExit(f"'경사계수=경로' 꼴이 아니다: {v}")
        out[float(k)] = Path(path)
    return out


def render(travel: dict[float, dict], saving: dict[float, tuple[str, str]], sources: dict[float, Path]) -> str:
    lines = [f"# 공모전 수치: 경사 계수별 공대 구역 이동시간 (백엔드 update158, {date.today():%Y-%m-%d})", "",
             "공대 구역(아랫공대 31·33·34·35·36·38·39·43동, 윗공대 301·302동, 자연과학관 24~27동) 이동시간의 중앙값(분). "
             "평지 속도 1.1 m/s 표를 1.3·1.5 m/s 에서는 1.1 ÷ 속도 배로 본다. 높이·경사 값은 넣지 않았다.", ""]
    for k in sorted(sources, reverse=True):
        lines.append(f"- k {k:g}: `{sources[k].as_posix()}`" + (f" — {NAMES[k]}" if k in NAMES else ""))
    lines += ["", "| 경사 모형 | 평지 속도 | 오르막 (아랫→윗 16쌍) | 15분 넘는 쌍 | 내리막 (윗→아랫 16쌍) | 아랫공대 안 (56쌍) | 자연과학관→윗공대 (8쌍) |",
              "|---|---|---|---|---|---|---|"]
    for k in sorted(travel, reverse=True):
        for n in travel[k]:
            lines.append(f"| {NAMES.get(k, f'k {k:g}')} | {n['speed']:.1f} m/s | {n['up']:.1f}분 | {n['up_long']}/{n['up_n']} | "
                         f"{n['down']:.1f}분 | {n['inner']:.1f}분 | {n['science']:.1f}분 |")
    if saving:
        lines += ["", "비교 실험(experiments.py, 가상 묶음, 기숙사 출발, 경사 계수만 바꿔 같은 편람·같은 seed 로 돌린 것): 프로그램 1위가 무작위보다 주에 덜 걷는 시간",
                  "", "| 경사 모형 | 주 평균 절약 | 95% 구간 |", "|---|---|---|"]
        for k in sorted(saving, reverse=True):
            v, ci = saving[k]
            lines.append(f"| {NAMES.get(k, f'k {k:g}')} | {v}분 | {ci}분 |")
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    console_safe()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--travel", nargs="+", required=True, help="경사계수=이동시간 CSV (from,to,minutes)")
    ap.add_argument("--experiments", nargs="*", default=[], help="경사계수=experiments.py summary.csv")
    ap.add_argument("-o", "--output", default="", help="마크다운으로 쓸 곳(없으면 화면에만)")
    args = ap.parse_args(argv)
    sources = pairs_arg(args.travel)
    travel = {k: [zone_numbers(read_travel(p), s) for s in SPEEDS] for k, p in sources.items()}
    saving = {k: read_saving(p) for k, p in pairs_arg(args.experiments).items()}
    text = render(travel, saving, sources)
    print(text)
    if args.output:
        Path(args.output).write_text(text, encoding="utf-8")
        print(f"→ {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
