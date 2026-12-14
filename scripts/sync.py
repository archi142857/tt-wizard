"""수강편람 갱신 스크립트 (SNUTT의 sugangSnuMigrationJob에 해당).

갱신 정책
- 기본: 12시간마다
- 부스트 1: 새 학기 편람을 감지한 시각부터 30일간 6시간마다
- 부스트 2: 수강신청 기간(장바구니 시작 3일 전 ~ 수강신청변경 마감 3일 후) 6시간마다
  일정은 첫 화면 일정표를 파싱해 읽는다. 표가 없으면(방학 등) 기본 주기로.

실행할 때마다 하는 일
1. 현재 학기 확인 → 바뀌었으면 detected_at 갱신
2. 정책상 아직 때가 아니면 종료 (GitHub Actions cron은 6시간마다 이 스크립트를 부르고, 실제 다운로드
   여부는 여기서 결정한다)
3. 엑셀 다운로드 → 파싱 → 이전 lectures.json과 (교과목번호, 강좌번호) 키로 비교
4. 바뀐 게 있으면 lectures.json 갱신 + changes/ 에 diff 기록. 받은 엑셀은 raw/<학기>_<시각>.xls 로 두고 6의 비고를 읽는 데 쓴다.
   원본은 저장소에 올리지 않는다(.gitignore, 2026-12-14 사용자 'PC에만 두기'): GitHub Actions 에서는 그 실행이 끝나면 없어지고, PC 에는 --raw-only 로 받아 둔다.
   학기가 바뀌었으면 먼저 끝난 학기의 lectures.json 을 history/<학기>.json(웹 형식)에 보관한다(웹 화면 학기 선택)
5. stats.csv 에 (시각, 분반 수, 강의실 확정 수) 한 줄 추가 — 보고서 그래프용
6. 수강 제한 알림(update105): 일정표 줄을 학기마다 data/registration.json 에 모으고(첫 화면에서 지난 줄이 빠져도 남긴다),
   편람이 바뀌었으면 그 학기 비고를 다시 읽어 data/limits/<학기>.json 을 만든다(scripts/course_limits.py, docs/limits.md)

사용법
  python scripts/sync.py            # 정책대로
  python scripts/sync.py --force    # 무조건 다운로드
  python scripts/sync.py --dry-run  # 다운로드만 하고 파일은 안 건드림
  python scripts/sync.py --raw-only # 지금 학기 엑셀 원본만 data/raw/ 에 받아 둔다(PC 용. 다른 자료는 그대로)
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

from ttwizard.parse_sugang import location_stats, parse_sugang_excel, sections_from_json, sections_to_json  # noqa: E402
import build_history  # noqa: E402
import course_limits  # noqa: E402
import sugang_client as sc  # noqa: E402

DATA = ROOT / "data"
STATE = DATA / "sync_state.json"
LECTURES = DATA / "lectures.json"
CHANGES = DATA / "changes"
RAW = DATA / "raw"
STATS = DATA / "stats.csv"
HISTORY = DATA / "history"

KST = timezone(timedelta(hours=9))
BASE_INTERVAL = timedelta(hours=12)
BOOST_INTERVAL = timedelta(hours=6)
NEW_SEMESTER_BOOST_DAYS = 30
REG_MARGIN_DAYS = 3
BOOST_TYPES = ("장바구니", "선착순", "수강신청변경")  # 부스트 2에 포함할 일정표 '구분' 키워드


def now_kst() -> datetime:
    return datetime.now(KST)


def load_state() -> dict:
    if STATE.exists():
        return json.loads(STATE.read_text(encoding="utf-8"))
    return {}


def save_state(state: dict) -> None:
    STATE.write_text(json.dumps(state, ensure_ascii=False, indent=1), encoding="utf-8")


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


def decide_interval(now: datetime, state: dict, windows: list[dict]) -> tuple[timedelta, str]:
    detected = parse_iso(state.get("detected_at"))
    if detected and now - detected < timedelta(days=NEW_SEMESTER_BOOST_DAYS):
        return BOOST_INTERVAL, f"새 학기 감지 후 {(now - detected).days}일째"
    bw = boost_window(windows)
    if bw and bw[0] <= now.date() <= bw[1]:
        return BOOST_INTERVAL, f"수강신청 기간 {bw[0]}~{bw[1]}"
    return BASE_INTERVAL, "기본"


def diff_sections(old: list, new: list) -> dict:
    """(교과목번호, 강좌번호) 키로 신설/변경/삭제를 찾는다. 변경은 어떤 필드가 바뀌었는지 기록."""
    def as_dict(s):
        return {
            "course_name": s.course_name, "instructor": s.instructor, "department": s.department,
            "credit": s.credit, "classification": s.classification,
            "meetings": [(m.day, m.start, m.end, m.building, m.room) for m in s.meetings],
        }

    om = {s.key: s for s in old}
    nm = {s.key: s for s in new}
    created = sorted(nm.keys() - om.keys())
    deleted = sorted(om.keys() - nm.keys())
    updated = []
    for k in sorted(nm.keys() & om.keys()):
        a, b = as_dict(om[k]), as_dict(nm[k])
        fields = [f for f in a if a[f] != b[f]]
        if fields:
            updated.append({"key": k, "fields": fields, "before": {f: a[f] for f in fields}, "after": {f: b[f] for f in fields}})
    return {"created": created, "deleted": deleted, "updated": updated}


def previous_sections(state: dict, label: str, lectures: Path = LECTURES) -> list:
    """비교할 이전 분반. lectures.json 이 다른 학기 것이면(새 학기 첫 다운로드) 빈 목록 → 전부 신설로 기록한다."""
    if not lectures.exists() or state.get("lectures_semester", label) != label:
        return []
    return sections_from_json(lectures)


def archive_semester(label: str, lectures: Path = LECTURES, history: Path = HISTORY, updated: str = "") -> Path:
    """끝난 학기의 lectures.json → history/<학기>.json (웹 화면 형식). 웹 화면에서 지난 학기로 고를 수 있다."""
    rows = json.loads(lectures.read_text(encoding="utf-8"))
    return build_history.write_semester(label, rows, history, updated)


def append_stats(ts: datetime, label: str, stats: dict) -> None:
    new_file = not STATS.exists()
    with open(STATS, "a", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        if new_file:
            w.writerow(["timestamp", "semester", "sections_total", "sections_timed", "sections_located",
                        "located_ratio", "courses", "courses_multi_section", "courses_multi_building",
                        "multi_building_ratio", "buildings"])
        w.writerow([ts.isoformat(timespec="minutes"), label] + [stats[k] for k in (
            "sections_total", "sections_timed", "sections_located", "located_ratio", "courses",
            "courses_multi_section", "courses_multi_building", "multi_building_ratio", "buildings")])


def keep_raw(data: bytes, label: str, now: datetime) -> Path:
    """받은 엑셀을 raw/<학기>_<받은 시각>.xls 로(course_limits 와 roadmap_offers 가 이름에서 학기와 시각을 읽는다)"""
    path = RAW / f"{label}_{now.strftime('%Y-%m-%d_%H%M')}{sc.excel_extension(data)}"
    path.write_bytes(data)
    return path


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--raw-only", action="store_true", help="지금 학기 엑셀 원본만 data/raw/ 에 받아 둔다(다른 자료는 그대로)")
    args = ap.parse_args(argv)

    DATA.mkdir(exist_ok=True)
    CHANGES.mkdir(exist_ok=True)
    RAW.mkdir(exist_ok=True)
    now = now_kst()
    if args.raw_only:
        s = sc.new_session()
        cb = sc.current_coursebook(s)
        path = keep_raw(sc.download_excel(s, cb, "ko"), cb.label, now)
        print(f"{cb.label} 편람 원본 {path.stat().st_size // 1024} KB → {path}")
        return 0
    state = load_state()
    state.setdefault("lectures_semester", state.get("semester"))  # lectures.json 이 담고 있는 학기

    s = sc.new_session()
    cb = sc.current_coursebook(s)
    if state.get("semester") != cb.label:
        print(f"새 학기 편람 감지: {state.get('semester')} → {cb.label}")
        state["semester"] = cb.label
        state["detected_at"] = now.isoformat(timespec="minutes")

    try:
        windows = sc.registration_windows(s)
    except Exception as e:  # 일정표 파싱 실패는 치명적이지 않다
        print(f"일정표 파싱 실패, 기본 주기 사용: {e}")
        windows = []
    state["registration_windows"] = [
        {"type": w["type"], "start": w["start"].isoformat(), "end": w["end"].isoformat()} for w in windows
    ]
    if not args.dry_run and course_limits.update_registration(cb.label, state["registration_windows"], now.date().isoformat()):
        print(f"수강신청 일정표: {cb.label} 줄 {len(windows)}개 확인 → data/registration.json")

    interval, reason = decide_interval(now, state, windows)
    last = parse_iso(state.get("last_fetch"))
    due = last is None or now - last >= interval - timedelta(minutes=30)
    print(f"학기 {cb.label} · 주기 {interval} ({reason}) · 마지막 {last} · {'실행' if (due or args.force) else '건너뜀'}")
    if not (due or args.force):
        if not args.dry_run:
            save_state(state)
        return 0

    data = sc.download_excel(s, cb, "ko")
    ext = sc.excel_extension(data)
    latest = RAW / f"latest{ext}"
    latest.write_bytes(data)
    new_sections = parse_sugang_excel(latest)
    old_sections = previous_sections(state, cb.label)
    d = diff_sections(old_sections, new_sections)
    stats = location_stats(new_sections)
    print(f"분반 {stats['sections_total']}개 (학사·설강·시간 있음 {stats['sections_timed']}개, 강의실 확정 {stats['located_ratio']:.1%}) · "
          f"신설 {len(d['created'])} · 변경 {len(d['updated'])} · 삭제 {len(d['deleted'])}")

    if args.dry_run:
        return 0

    stamp = now.strftime("%Y-%m-%d_%H%M")
    changed = any(d[k] for k in ("created", "updated", "deleted")) or not LECTURES.exists()
    if changed:
        done = state.get("lectures_semester")
        if done and done != cb.label and LECTURES.exists():
            path = archive_semester(done, updated=state.get("last_fetch", ""))
            print(f"끝난 학기 보관: {path.relative_to(ROOT)}")
        sections_to_json(new_sections, LECTURES)
        state["lectures_semester"] = cb.label
        d["term"] = cb.label  # 편람 알림(export_web notify.json, update109)이 어느 학기 바뀜인지 안다
        (CHANGES / f"{stamp}.json").write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")
        raw = keep_raw(data, cb.label, now)
        try:  # 수강 제한 알림 자료. 읽기가 틀어져도 편람 갱신은 그대로 간다
            lim = course_limits.build_file(raw, cb.label)
            print(f"수강 제한 규칙: 규칙 {lim['counts']['rule']} · 기호만 {lim['counts']['mark']} · 원문 {lim['counts']['note']}")
        except Exception as e:  # noqa: BLE001
            print(f"수강 제한 규칙을 만들지 못함(지난 파일 그대로): {e}")
    append_stats(now, cb.label, stats)
    state["last_fetch"] = now.isoformat(timespec="minutes")
    state["last_change"] = stamp if changed else state.get("last_change")
    save_state(state)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
