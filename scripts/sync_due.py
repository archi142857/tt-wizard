"""수강편람을 받을 때인지 본다 — 백엔드 update222, update224(12/18), update300(1/2). 표준 라이브러리만 쓴다(꾸러미를 깔지 않고 자주 돈다).

GitHub 는 예약한 작업을 늦게 돌리거나 빼먹는다: 6시간마다 예약한 편람 갱신이 2026년 12월에는 12~24시간에 한 번(가운데값 17시간) 받았고,
한 시간마다 둔 예약도 12/18 아침에 세 시간 넘게 빠졌다. 그래서 15분마다, 그리고 푸시마다 도는 워크플로가 끝날 때 때만 보고
(.github/workflows/sync-due.yml) 받을 때가 됐으면 sync.yml 을 돌린다. 때가 아니면 학교 사이트에 가지 않는다.
그래도 15분마다 둔 예약이 일곱 시간에 한 번 돌아서(12/27~1/2 가운데값 429분, 길게는 641분), 한 시간 뒤에 스스로 다시 보게 한다(sync-again.yml, update300).

갱신 정책(sync.py 도 이것을 쓴다)
- 기본: 12시간마다
- 부스트 1: 새 학기 편람을 감지한 시각부터 30일간 6시간마다
- 부스트 2: 수강신청 기간(장바구니 시작 3일 전 ~ 수강신청변경 마감 3일 후) 6시간마다
  일정은 첫 화면 일정표를 파싱해 읽는다(sync.py). 표가 없으면(방학 등) 기본 주기로.
- 새 학기 편람을 기다리는 때(1월 5일과 7월 5일부터): 학기가 바뀌었는지 첫 화면만 2시간마다 본다. 바뀌었으면 바로 받고, 비어 있어서 못 받았으면 2시간마다 다시 받는다

사용법
  python scripts/sync_due.py <실행 목록.json>   # go(받을 때인가), again(한 시간 뒤에 다시 보게 할까), late(너무 오래 못 받았나)를 GITHUB_OUTPUT 에 true·false 로 적는다

실행 목록은 gh run list 의 답이다: {"sync": [sync.yml 의 실행, 새것부터], "due": [sync-due.yml 의 실패한 실행, 새것부터], "again": [sync-again.yml 의 실행, 새것부터]}.
못 읽으면 마지막으로 받은 때만 보고 정한다.
"""

from __future__ import annotations

import json
import os
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STATE = ROOT / "data" / "sync_state.json"

KST = timezone(timedelta(hours=9))
BASE_INTERVAL = timedelta(hours=12)
BOOST_INTERVAL = timedelta(hours=6)
LOOK_INTERVAL = timedelta(hours=2)  # 새 학기 편람을 기다리는 때 첫 화면을 보는 사이(update300)
LOOK_WHEN = {"W": ((1, 5), (3, 1)), "S": ((7, 5), (9, 1))}  # 계절학기 편람이 떠 있는 동안 다음 정규 학기의 것이 열린다: 1학기는 1월, 2학기는 7월(이 날부터 저 날 앞까지)
SLACK = timedelta(minutes=30)  # 조금 일찍 돌아도 받는다. 안 그러면 한 번에 한 시간씩 밀린다
NEW_SEMESTER_BOOST_DAYS = 30
REG_MARGIN_DAYS = 3
BOOST_TYPES = ("장바구니", "선착순", "수강신청변경")  # 부스트 2에 포함할 일정표 '구분' 키워드
RETRY = timedelta(hours=6)  # 실패한 다음 다시 해 볼 때까지: 학교 사이트가 안 될 때 자꾸 두드리지 않는다
NAG = timedelta(hours=22)  # 너무 오래 못 받았다고 알리는 사이(하루에 한 번)
STUCK = timedelta(hours=3)  # 한 시간 뒤에 다시 보려고 기다리는 실행이 이보다 오래됐으면 멈춘 것으로 본다(update300)
CALLING = timedelta(minutes=30)  # 만든 지 이만큼 지나서 돌고 있으면 다 기다리고 sync-due 를 부르는 중이다
BAD = ("failure", "timed_out", "startup_failure")


def parse_iso(s: str | None) -> datetime | None:
    return datetime.fromisoformat(s) if s else None


def boost_window(windows: list[dict]) -> tuple[date, date] | None:
    """일정표에서 부스트 2 구간 계산. 해당 유형이 없으면 None."""
    rel = [w for w in windows if any(k in w["type"] for k in BOOST_TYPES)]
    if not rel:
        return None
    start = min(w["start"] for w in rel) - timedelta(days=REG_MARGIN_DAYS)
    end = max(w["end"] for w in rel) + timedelta(days=REG_MARGIN_DAYS)
    return start, end


def looking(now: datetime, state: dict) -> bool:
    """새 학기 편람이 열리기를 기다리는 때인가(update300)"""
    span = LOOK_WHEN.get(str(state.get("semester"))[-1:])
    return span is not None and span[0] <= (now.month, now.day) < span[1]


def decide_interval(now: datetime, state: dict, windows: list[dict]) -> tuple[timedelta, str]:
    if state.get("lectures_semester") and state["lectures_semester"] != state.get("semester"):  # 학기가 바뀌었는데 아직 앞 학기의 것을 갖고 있다
        return LOOK_INTERVAL, "새 학기 편람을 아직 못 받았다"
    detected = parse_iso(state.get("detected_at"))
    if detected and now - detected < timedelta(days=NEW_SEMESTER_BOOST_DAYS):
        return BOOST_INTERVAL, f"새 학기 감지 후 {(now - detected).days}일째"
    bw = boost_window(windows)
    if bw and bw[0] <= now.date() <= bw[1]:
        return BOOST_INTERVAL, f"수강신청 기간 {bw[0]}~{bw[1]}"
    return BASE_INTERVAL, "기본"


def is_due(now: datetime, state: dict, windows: list[dict]) -> tuple[bool, timedelta, str]:
    """(받을 때인가, 주기, 그 주기인 까닭)"""
    interval, reason = decide_interval(now, state, windows)
    last = parse_iso(state.get("last_fetch"))
    return last is None or now - last >= interval - SLACK, interval, reason


def saved_windows(state: dict) -> list[dict]:
    """sync.py 가 지난번에 적어 둔 일정표"""
    return [{"type": w["type"], "start": date.fromisoformat(w["start"]), "end": date.fromisoformat(w["end"])} for w in state.get("registration_windows") or []]


def decide(now: datetime, state: dict, runs: dict) -> tuple[bool, bool, str]:
    """(sync.yml 을 돌릴까, 너무 오래 못 받았다고 알릴까, 까닭 한 줄)"""
    ready, interval, reason = is_due(now, state, saved_windows(state))
    last = parse_iso(state.get("last_fetch"))
    asked = runs.get("sync") or []
    newest = asked[0] if asked else {}
    go, why = ready, "받을 때가 됐다" if ready else "아직 때가 아니다"
    if ready and any(r.get("status") != "completed" for r in asked):
        go, why = False, "이미 돌고 있다"
    elif ready and newest.get("conclusion") in BAD and now - parse_iso(newest["updatedAt"]) < RETRY:
        go, why = False, "방금 실패해서 기다린다"
    elif not ready and looking(now, state) and all(r.get("status") == "completed" for r in asked) and (
            not asked or now - parse_iso(newest["updatedAt"]) >= (RETRY if newest.get("conclusion") in BAD else LOOK_INTERVAL - SLACK)):
        go, why = True, "새 학기 편람이 열렸는지 첫 화면을 본다"  # 안 바뀌었으면 sync.py 가 첫 화면만 보고 끝난다
    # 주기의 세 배가 지나도록 못 받았으면(두 번 넘게 놓쳤다) 하루에 한 번 이 작업이 실패로 끝난다: 예약한 작업의 실패는 GitHub 가 메일로 알린다
    late = last is not None and now - last > 3 * interval and not any(now - parse_iso(r["updatedAt"]) < NAG for r in runs.get("due") or [])
    return go, late, f"마지막 {last} · 주기 {interval} ({reason}) · {why}" + (" · 너무 오래 못 받았다" if late else "")


def chain(now: datetime, runs: dict) -> bool:
    """한 시간 뒤에 다시 보게 할까(update300): 기다리는 실행이 없을 때만 이어서, 무엇이 깨웠든 기다리는 것은 늘 하나다. 목록을 못 읽었으면 잇지 않는다.
    이 실행을 방금 부른 것은 아직 돌고 있을 수 있다: 그것을 기다리는 것으로 보면 줄이 끊긴다"""
    waits = lambda r: r.get("status") != "completed" and now - parse_iso(r["createdAt"]) < (CALLING if r["status"] == "in_progress" else STUCK)  # noqa: E731
    return "again" in runs and not any(waits(r) for r in runs["again"])


def main(argv: list[str]) -> int:
    if len(argv) != 1:
        print(__doc__)
        return 2
    state = json.loads(STATE.read_text(encoding="utf-8"))
    try:
        runs = json.loads(Path(argv[0]).read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        print(f"::warning::실행 목록을 읽지 못해 마지막으로 받은 때만 본다: {e}")
        runs = {}
    now = datetime.now(KST)
    go, late, why = decide(now, state, runs)
    print(why)
    out = f"go={str(go).lower()}\nagain={str(chain(now, runs)).lower()}\nlate={str(late).lower()}\n"
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            f.write(out)
    else:
        print(out, end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
