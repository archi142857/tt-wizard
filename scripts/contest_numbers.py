"""공모전 숫자: 공대 구역 이동시간과 비교 실험의 주간 절약을 경사 계수별로 한 표에 (백엔드 update158).

서울공대 데이터 공모전 2차 보고서(공모전 세션 11/23): 심사위원이 걷는 속도와 경사 가정을 물을 수 있어서, 앱이 쓰는 Tobler(k 3.5)
표와 오르막 실측에 맞춘 경사 계수(k 1.3, docs/field_measurement.md)로 다시 낸 표를 평지 속도 1.1, 1.3, 1.5 m/s 에서 견준다.

  python scripts/contest_numbers.py --travel 3.5=data/travel_slope.csv 1.3=data/local/travel_slope_k13.csv
      --experiments 3.5=data/local/exp_k35/summary.csv 1.3=data/local/exp_k13/summary.csv
      --diagnosis data/history/2026-2.json -o 공모전_수치.md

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
  진단       (--diagnosis, 백엔드 update159, 공모전 세션 11/30) 줄인 편람(data/history/<학기>.json)에서 공대 학부(이수과정 학사 또는
             빈칸) 개설 단위 13곳(ENG_UNITS)의 수업 칸(분반의 수업 시간마다, 건물이 있는 것)끼리, 같은 요일에 앞 수업이 끝나고
             0~15분 안에 다른 건물에서 다른 과목(교과목번호) 수업이 시작되는 연결(앞 → 뒤 순서) 가운데 걷는 시간이 쉬는 시간보다 긴 것의
             수와 과목 쌍(앞 과목, 뒤 과목)·분반 쌍(앞 분반, 뒤 분반) 수, 그중 아랫공대(30~40번대 동, 43-1·43-2동 포함) → 윗공대(300번대 동)인
             것. 평지 1.1, 1.3 m/s. 두 분반의 수업 시간(건물이 없는 시간도)이 한 주 어느 요일에든 겹치면 한 학생이 같이 들을 수 없어 연결로
             세지 않는다(update161, 공모전 세션 12/1). 1.5 m/s 줄과 쉬는 시간별(15·10·5·0분) 못 가는 연결도 낸다(update170, 공모전 세션 12/2)
  학과별 실험 (--bundles, update170, 공모전 세션 12/2) experiments.py bundles.csv 의 기숙사(919A) 줄을 공대(college 공과대학) 묶음과 그 밖으로 나눠
             이동시간 절약 평균(95% 구간 = 평균 ± 1.96 × 표준오차, experiments.py 와 같다)과 1위에도 지각이 남는 묶음(opt_late > 0)의 수와 비율.
             1.5 m/s 줄은 이동시간 표 둘(data/travel.csv, 경사 표)을 1.1 ÷ 1.5 배로 바꾼 복사본에서 experiments.py 를 다시 돌린 것이다
  자료 요청  (--diagnosis, update170) 공대에 수강 인원을 물을 분반 쌍의 수: 같은 요일에 앞 수업이 끝나고 0~15분 안에 뒤 수업이 시작되고
             다른 과목이며 한 학생이 같이 들을 수 있는(겹치지 않는) (앞 분반, 뒤 분반) 순서쌍. 같은 건물과 건물을 모르는 수업 시간도 넣는다.
             공대 분반끼리, 그리고 한쪽만 공대 분반이고 다른 쪽은 아무 학부(학사·빈칸) 분반인 것까지 넓힌 수
"""

from __future__ import annotations

import argparse
import bisect
import csv
import json
import re
import statistics
import sys
from collections import Counter, defaultdict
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
# 진단: 공대 학부 개설 단위(공모전 세션 11/30). 편람의 개설학과에서 가운뎃점·띄어쓰기를 뺀 이름('전기·정보공학부' → 전기정보공학부)으로 맞춘다
ENG_UNITS = ("공과대학", "건설환경도시공학부", "기계공학부", "재료공학부", "전기정보공학부", "컴퓨터공학부", "화학생물공학부",
             "건축학과", "산업공학과", "에너지자원공학과", "원자핵공학과", "조선해양공학과", "항공우주공학과")
BREAK = 15  # 앞 수업이 끝나고 이 안(분)에 시작하는 다음 수업까지를 연결로 본다
DIAG_SPEEDS = [1.1, 1.3, 1.5]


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


def unit_name(dept: str) -> str:
    return re.sub(r"[·\s]", "", dept or "")


def base_number(building: str) -> int:
    m = re.match(r"\d+", building or "")
    return int(m.group()) if m else -1


def lower_zone(building: str) -> bool:
    """아랫공대: 30~40번대 동(43-1·43-2동 포함)"""
    return 30 <= base_number(building) < 50


def upper_zone(building: str) -> bool:
    """윗공대: 300번대 동"""
    return 300 <= base_number(building) < 400


def read_sections(path: Path, all_units: bool = False) -> dict[tuple[str, str], list[tuple]]:
    """줄인 편람(data/history/<학기>.json: fields 가 칸 이름) → 공대 학부 분반 (교과목번호, 분반) → 수업 시간 (요일, 시작, 끝, 건물) 목록.
    개설 단위가 ENG_UNITS 이고 이수과정이 학사(또는 빈칸)인 분반. 건물이 없는 시간도 넣는다(겹침을 볼 때 쓴다).
    all_units: 개설 단위와 상관없이 학부(학사·빈칸) 분반 모두(자료 요청 크기, update170)"""
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    f = data["fields"]
    ci, si, mi = ({k: i for i, k in enumerate(f[n])} for n in ("course", "section", "meeting"))
    out: dict[tuple[str, str], list[tuple]] = {}
    for c in data["courses"]:
        if (not all_units and unit_name(c[ci["dept"]]) not in ENG_UNITS) or c[ci["program"]] not in ("", "학사"):
            continue
        for s in c[ci["sections"]]:
            out.setdefault((c[ci["id"]], s[si["no"]]), []).extend(
                (m[mi["day"]], m[mi["start"]], m[mi["end"]], m[mi["building"]]) for m in s[si["meetings"]])
    return out


def slots_of(sections: dict[tuple[str, str], list[tuple]]) -> list[tuple]:
    """분반 → 수업 칸 (교과목번호, 분반, 요일, 시작, 끝, 건물). 건물이 있는 수업 시간만."""
    return [(cid, no, d, a, b, bld) for (cid, no), ms in sections.items() for d, a, b, bld in ms if bld]


def read_slots(path: Path) -> list[tuple]:
    """공대 학부 수업 칸 (교과목번호, 분반, 요일, 시작, 끝, 건물). 건물이 있는 수업 시간만."""
    return slots_of(read_sections(path))


def overlaps(x: list[tuple], y: list[tuple]) -> bool:
    """두 분반의 수업 시간이 같은 요일에 겹치는가(끝과 시작이 맞닿는 것은 겹침이 아니다)."""
    return any(p[0] == q[0] and p[1] < q[2] and q[1] < p[2] for p in x for q in y)


def connections(slots: list[tuple], gap_max: int = BREAK, sections: dict | None = None) -> list[tuple]:
    """같은 요일에 앞 수업이 끝나고 0~gap_max 분 안에 다른 건물에서 다른 과목 수업이 시작되는 (앞 칸, 뒤 칸, 쉬는 시간).
    sections(분반 → 수업 시간)를 주면 두 분반의 수업 시간이 어느 요일에든 겹치는 연결은 뺀다(같이 들을 수 없다)."""
    by_day = defaultdict(list)
    for s in slots:
        by_day[s[2]].append(s)
    out = []
    for day in sorted(by_day):
        xs = by_day[day]
        for a in xs:
            for b in xs:
                gap = b[3] - a[4]
                if a is not b and 0 <= gap <= gap_max and a[5] != b[5] and a[0] != b[0]:
                    if sections is None or not overlaps(sections[a[:2]], sections[b[:2]]):
                        out.append((a, b, gap))
    return out


def late_numbers(conns: list[tuple], table: dict[tuple[str, str], float], speed: float = BASE_SPEED) -> dict:
    """걷는 시간(표 × 1.1 ÷ speed)이 쉬는 시간보다 긴 연결의 수, 과목 쌍(앞 과목, 뒤 과목) 수, 그중 아랫공대 → 윗공대. 표에 없는 쌍은 따로 센다."""
    f = BASE_SPEED / speed
    late, missing = [], 0
    for a, b, gap in conns:
        t = table.get((a[5], b[5]))
        if t is None:
            missing += 1
        elif t * f > gap:
            late.append((a, b))
    return {"speed": speed, "n": len(conns), "late": len(late), "pairs": len({(a[0], b[0]) for a, b in late}),
            "section_pairs": len({(a[:2], b[:2]) for a, b in late}),
            "lower_upper": sum(1 for a, b in late if lower_zone(a[5]) and upper_zone(b[5])), "missing": missing,
            "gaps": dict(sorted(Counter(g for _, _, g in conns).items(), reverse=True)),
            "late_gaps": dict(sorted(Counter(b[3] - a[4] for a, b in late).items(), reverse=True))}


def request_pairs(eng: dict[tuple[str, str], list[tuple]], every: dict[tuple[str, str], list[tuple]] | None = None,
                  gap_max: int = BREAK) -> int:
    """공대에 수강 인원을 물을 (앞 분반, 뒤 분반) 순서쌍 수(update170): 같은 요일에 앞 수업이 끝나고 0~gap_max 분 안에 뒤 수업이 시작되고,
    다른 과목이고, 두 분반의 수업 시간이 겹치지 않는 것. 같은 건물과 건물을 모르는 수업 시간도 넣는다.
    every(학부 분반 모두)를 주면 한쪽이라도 공대 분반(eng)인 쌍까지"""
    pool = every if every is not None else eng
    by_day = defaultdict(list)
    for key, ms in pool.items():
        for d, a, b, _ in ms:
            by_day[d].append((key, a, b))
    pairs = set()
    for xs in by_day.values():
        xs.sort(key=lambda x: x[1])
        starts = [x[1] for x in xs]
        for k1, _, end in xs:
            lo = bisect.bisect_left(starts, end)
            hi = bisect.bisect_right(starts, end + gap_max)
            for k2, _, _ in xs[lo:hi]:
                if k1[0] != k2[0] and (k1 in eng or k2 in eng):
                    pairs.add((k1, k2))
    return sum(1 for k1, k2 in pairs if not overlaps(pool[k1], pool[k2]))


def pairs_arg(values: list[str]) -> dict[float, Path]:
    out = {}
    for v in values:
        k, sep, path = v.partition("=")
        if not sep:
            raise SystemExit(f"'경사계수=경로' 꼴이 아니다: {v}")
        out[float(k)] = Path(path)
    return out


def ci95(xs: list[float]) -> tuple[float, float, float]:
    """평균과 95% 구간(평균 ± 1.96 × 표준오차, experiments.py ci95 와 같다)"""
    m = statistics.fmean(xs)
    h = 1.96 * statistics.stdev(xs) / len(xs) ** 0.5 if len(xs) > 1 else 0.0
    return m, m - h, m + h


def split_numbers(path: Path, home: str = DORM) -> dict:
    """bundles.csv → {'eng': {...}, 'other': {...}}: 묶음 수, 절약 평균과 95% 구간, 1위에도 지각이 남는 묶음 수(update170)"""
    with Path(path).open(encoding="utf-8-sig", newline="") as f:
        rows = [r for r in csv.DictReader(f) if r["home"] == home and r["saving"] != ""]
    out = {}
    for key, sel in (("eng", lambda r: r["college"] == "공과대학"), ("other", lambda r: r["college"] != "공과대학")):
        rs = [r for r in rows if sel(r)]
        m, lo, hi = ci95([float(r["saving"]) for r in rs])
        out[key] = {"n": len(rs), "saving": m, "lo": lo, "hi": hi, "late": sum(1 for r in rs if float(r["opt_late"] or 0) > 0)}
    return out


def bundles_arg(values: list[str]) -> dict[tuple[float, float], Path]:
    """'경사계수:평지속도=bundles.csv' → {(k, 속도): 경로}"""
    out = {}
    for v in values:
        key, sep, path = v.partition("=")
        k, colon, speed = key.partition(":")
        if not sep or not colon:
            raise SystemExit(f"'경사계수:평지속도=경로' 꼴이 아니다: {v}")
        out[(float(k), float(speed))] = Path(path)
    return out


def render(travel: dict[float, dict], saving: dict[float, tuple[str, str]], sources: dict[float, Path],
           diag: dict[float, list[dict]] | None = None, diag_source: Path | None = None, diag_slots: int = 0,
           request: dict | None = None, split: dict | None = None) -> str:
    lines = [f"# 공모전 수치: 경사 계수별 공대 구역 이동시간 (백엔드 update158{', 진단 update159·161·170' if diag else ''}, {date.today():%Y-%m-%d})", "",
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
    if split:
        lines += ["", "학과별 비교 실험(update170, 공모전 세션 12/2): experiments.py bundles.csv 의 기숙사 출발 줄을 공대(공과대학) 묶음과 그 밖으로 나눈 것. "
                  "절약은 프로그램 1위가 무작위보다 주에 덜 걷는 시간, 지각은 1위에도 지각이 남는 묶음(opt_late > 0). "
                  "1.5 m/s 는 이동시간 표 둘(data/travel.csv, 경사 표)을 1.1 ÷ 1.5 배로 바꾼 복사본에서 다시 돌린 것", "",
                  "| 경사 모형 | 평지 속도 | 공대 묶음 | 공대 절약 (95% 구간) | 공대 지각 남음 | 그 밖 묶음 | 그 밖 절약 (95% 구간) | 그 밖 지각 남음 |",
                  "|---|---|---|---|---|---|---|---|"]
        for (k, v) in sorted(split, key=lambda x: (-x[0], x[1])):
            e, o = split[(k, v)]["eng"], split[(k, v)]["other"]
            lines.append(f"| {NAMES.get(k, f'k {k:g}')} | {v:.1f} m/s | {e['n']:,}개 | {e['saving']:.1f}분 ({e['lo']:.1f}–{e['hi']:.1f}) | "
                         f"{e['late']}개 ({e['late'] / e['n']:.1%}) | {o['n']:,}개 | {o['saving']:.1f}분 ({o['lo']:.1f}–{o['hi']:.1f}) | "
                         f"{o['late']}개 ({o['late'] / o['n']:.1%}) |")
    if diag:
        n = next(iter(diag.values()))[0]["n"]
        lines += ["", "## 진단: 공대 학부 수업 사이에 걸어서 제때 못 가는 연결", "",
                  f"편람 `{diag_source.as_posix() if diag_source else ''}`에서 공대 학부(학사) 개설 단위 13곳({', '.join(ENG_UNITS)})의 "
                  f"수업 칸(분반의 수업 시간마다, 건물이 있는 것) {diag_slots:,}개끼리, 같은 요일에 앞 수업이 끝나고 0~{BREAK}분 안에 다른 건물에서 "
                  f"다른 과목 수업이 시작되는 연결(앞 → 뒤) 가운데, 두 분반의 수업 시간(건물이 없는 시간도)이 한 주 어느 요일에도 겹치지 않아 "
                  f"한 학생이 같이 들을 수 있는 {n:,}개(" + ", ".join(f"쉬는 시간 {g}분 {c:,}개" for g, c in next(iter(diag.values()))[0]["gaps"].items())
                  + ")에서 걷는 시간이 쉬는 시간보다 긴 것. 과목 쌍은 (앞 과목, 뒤 과목), 분반 쌍은 (앞 분반, 뒤 분반) 순서쌍, "
                  "아랫공대는 30~40번대 동(43-1·43-2동 포함), 윗공대는 300번대 동이다. 1.3·1.5 m/s 는 1.1 ÷ 속도 배.",
                  "", "| 경사 모형 | 평지 속도 | 못 가는 연결 | 과목 쌍 | 분반 쌍 | 그중 아랫공대→윗공대 |", "|---|---|---|---|---|---|"]
        for k in sorted(diag, reverse=True):
            for d in diag[k]:
                share = f" ({d['lower_upper'] / d['late']:.0%})" if d["late"] else ""
                lines.append(f"| {NAMES.get(k, f'k {k:g}')} | {d['speed']:.1f} m/s | {d['late']:,}개 ({d['late'] / d['n']:.1%}) | "
                             f"{d['pairs']:,}쌍 | {d['section_pairs']:,}쌍 | {d['lower_upper']:,}개{share} |")
        gaps = list(next(iter(diag.values()))[0]["gaps"])
        lines += ["", "쉬는 시간별 못 가는 연결(update170, 공모전 세션 12/2: 그 쉬는 시간인 연결 가운데)", "",
                  "| 경사 모형 | 평지 속도 | " + " | ".join(f"쉬는 시간 {g}분 ({next(iter(diag.values()))[0]['gaps'][g]:,}개 중)" for g in gaps) + " |",
                  "|---|---|" + "---|" * len(gaps)]
        for k in sorted(diag, reverse=True):
            for d in diag[k]:
                lines.append(f"| {NAMES.get(k, f'k {k:g}')} | {d['speed']:.1f} m/s | "
                             + " | ".join(f"{d['late_gaps'].get(g, 0):,}개" for g in gaps) + " |")
        missing = max(d["missing"] for ds in diag.values() for d in ds)
        if missing:
            lines += ["", f"이동시간 표에 없는 건물 쌍의 연결 {missing:,}개는 세지 않았다."]
    if request:
        lines += ["", "## 자료 요청 크기: 공대에 수강 인원을 물을 분반 쌍 (update170)", "",
                  f"같은 요일에 앞 수업이 끝나고 0~{BREAK}분 안에 뒤 수업이 시작되고, 다른 과목이며, 두 분반의 수업 시간이 겹치지 않아 한 학생이 같이 들을 수 있는 "
                  "(앞 분반, 뒤 분반) 순서쌍. 같은 건물과 건물을 모르는 수업 시간도 넣는다.", "",
                  "| 범위 | 분반 쌍 |", "|---|---|",
                  f"| 공대 학부 분반끼리 | {request['eng']:,}쌍 |",
                  f"| 한쪽이라도 공대 학부 분반(다른 쪽은 아무 학부 분반) | {request['wide']:,}쌍 |"]
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    console_safe()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--travel", nargs="+", required=True, help="경사계수=이동시간 CSV (from,to,minutes)")
    ap.add_argument("--experiments", nargs="*", default=[], help="경사계수=experiments.py summary.csv")
    ap.add_argument("--bundles", nargs="*", default=[], help="경사계수:평지속도=experiments.py bundles.csv (학과별 실험, update170)")
    ap.add_argument("--diagnosis", default="", help="진단에 쓸 줄인 편람(data/history/<학기>.json). 없으면 진단 표를 안 낸다")
    ap.add_argument("-o", "--output", default="", help="마크다운으로 쓸 곳(없으면 화면에만)")
    args = ap.parse_args(argv)
    sources = pairs_arg(args.travel)
    for p in sources.values():
        if not p.exists():
            raise SystemExit(f"이동시간 표가 없다: {p} (k 1.3 표는 PC 에서 slope_travel.py --k 1.3 으로 먼저 낸다)")
    tables = {k: read_travel(p) for k, p in sources.items()}
    travel = {k: [zone_numbers(t, s) for s in SPEEDS] for k, t in tables.items()}
    saving = {k: read_saving(p) for k, p in pairs_arg(args.experiments).items()}
    diag, slots, request = None, [], None
    if args.diagnosis:
        sections = read_sections(Path(args.diagnosis))
        slots = slots_of(sections)
        conns = connections(slots, sections=sections)
        diag = {k: [late_numbers(conns, t, s) for s in DIAG_SPEEDS] for k, t in tables.items()}
        request = {"eng": request_pairs(sections), "wide": request_pairs(sections, read_sections(Path(args.diagnosis), all_units=True))}
    split = {key: split_numbers(path) for key, path in bundles_arg(args.bundles).items()}
    text = render(travel, saving, sources, diag, Path(args.diagnosis) if args.diagnosis else None, len(slots), request, split)
    print(text)
    if args.output:
        Path(args.output).write_text(text, encoding="utf-8")
        print(f"→ {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
