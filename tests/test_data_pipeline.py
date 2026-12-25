"""엑셀 파싱과 갱신 정책 테스트 (네트워크 없이)."""

import json
import shutil
import subprocess
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

from ttwizard.parse_sugang import location_stats, parse_sugang_excel, sections_to_json  # noqa: E402
import build_history  # noqa: E402
import sync  # noqa: E402
import sync_due  # noqa: E402

KST = timezone(timedelta(hours=9))


def _fake_excel(path: Path) -> None:
    """수강편람 엑셀 모양: 제목 줄 2개 + 헤더 + 데이터."""
    header = ["교과구분", "개설대학", "개설학과", "이수과정", "학년", "교과목번호", "강좌번호", "교과목명", "부제명",
              "학점", "강의", "실습", "수업교시", "수업형태", "강의실(동-호)(#연건, *평창)", "주담당교수", "정원", "수강신청인원", "비고"]
    rows = [
        ["전선", "농업생명과학대학", "식품·동물생명공학부", "학사", "3", "M1101.000100", 1, "동물생리학", "", 3, 3, 0,
         "월(09:30~10:45)/수(09:30~10:45)", "이론", "200-205/200-205", "김OO", 40, 38, ""],
        ["전선", "농업생명과학대학", "식품·동물생명공학부", "학사", "3", "M1101.000100", 2, "동물생리학", "", 3, 3, 0,
         "화(11:00~12:15)/목(11:00~12:15)", "이론", "220-1-201", "이OO", 40, 12, ""],
        ["교양", "기초교육원", "기초교육원", "학사", "1", "L0444.000100", 12, "대학글쓰기", "인문학 글쓰기", 3, 3, 0,
         "금(09:00~11:50)", "이론", "083-101", "한OO", 20, 20, ""],
        ["전필", "의과대학", "의학과", "학사", "2", "M9999.000100", 1, "해부학", "", 3, 3, 0,
         "월(09:00~09:50)", "이론", "#101-1-2", "박OO", 100, 100, ""],
        ["전선", "공과대학", "화학생물공학부", "학사", "3", "M1103.000100", 1, "화공열역학", "", 3, 3, 0,
         "월(14:00~15:15)/수(14:00~15:15)", "이론", "미정", "정OO", 60, 0, ""],
    ]
    df = pd.DataFrame([["2026학년도 2학기 개설강좌"] + [""] * (len(header) - 1), [""] * len(header), header] + rows)
    df.to_excel(path, header=False, index=False)


def test_parse_excel_layout(tmp_path):
    p = tmp_path / "coursebook.xlsx"
    _fake_excel(p)
    secs = parse_sugang_excel(p)  # 관악만
    keys = {s.key for s in secs}
    assert "M1101.000100-001" in keys and "M1101.000100-012" not in keys
    assert "L0444.000100-012" in keys  # 강좌번호 12 → '012'
    assert "M9999.000100-001" not in keys  # 연건 제외
    a = next(s for s in secs if s.key == "M1101.000100-002")
    assert [m.building for m in a.meetings] == ["220-1", "220-1"]
    g = next(s for s in secs if s.key == "L0444.000100-012")
    assert g.course_name == "대학글쓰기 (인문학 글쓰기)" and g.meetings[0].building == "83"
    c = next(s for s in secs if s.key == "M1103.000100-001")
    assert not c.has_location  # 미정
    st = location_stats(secs)
    assert st["sections_total"] == 4 and st["sections_timed"] == 4 and st["sections_located"] == 3

    all_secs = parse_sugang_excel(p, campus=None)
    assert len(all_secs) == 5


def test_decide_interval():
    now = datetime(2026, 7, 10, 12, 0, tzinfo=KST)
    # 새 학기 감지 후 7일 → 6시간
    st = {"detected_at": (now - timedelta(days=7)).isoformat()}
    assert sync_due.decide_interval(now, st, []) == (sync_due.BOOST_INTERVAL, "새 학기 감지 후 7일째")
    # 감지 후 40일, 일정표 없음 → 12시간
    st = {"detected_at": (now - timedelta(days=40)).isoformat()}
    assert sync_due.decide_interval(now, st, [])[0] == sync_due.BASE_INTERVAL
    # 감지 후 40일이지만 수강신청 기간 → 6시간 (장바구니 8/10~8/12, 변경 9/1~9/7, 여유 3일)
    windows = [
        {"type": "장바구니 신청", "start": date(2026, 8, 10), "end": date(2026, 8, 12)},
        {"type": "수강신청변경", "start": date(2026, 9, 1), "end": date(2026, 9, 7)},
        {"type": "예비수강신청", "start": date(2026, 7, 20), "end": date(2026, 7, 22)},  # 부스트 대상 아님
    ]
    assert sync_due.boost_window(windows) == (date(2026, 8, 7), date(2026, 9, 10))
    t = datetime(2026, 8, 8, 9, 0, tzinfo=KST)
    assert sync_due.decide_interval(t, st, windows)[0] == sync_due.BOOST_INTERVAL
    t = datetime(2026, 7, 21, 9, 0, tzinfo=KST)  # 예비수강신청만 있는 날 → 기본
    assert sync_due.decide_interval(t, st, windows)[0] == sync_due.BASE_INTERVAL


def test_diff_sections(tmp_path):
    p = tmp_path / "a.xlsx"
    _fake_excel(p)
    old = parse_sugang_excel(p, campus=None)
    new = list(old)
    # 강의실이 채워진 경우를 흉내: 화공열역학 미정 → 302-106
    from dataclasses import replace

    from ttwizard.models import Meeting
    c = next(s for s in new if s.key == "M1103.000100-001")
    new.remove(c)
    new.append(replace(c, meetings=tuple(Meeting(m.day, m.start, m.end, "302", "302-106") for m in c.meetings)))
    new = [s for s in new if s.key != "M9999.000100-001"]  # 폐강
    d = sync.diff_sections(old, new)
    assert d["deleted"] == ["M9999.000100-001"]
    assert d["created"] == []
    assert len(d["updated"]) == 1 and d["updated"][0]["fields"] == ["meetings"]


def test_new_semester_archives_previous(tmp_path):
    """학기가 바뀌면: 이전 학기 lectures.json 은 비교하지 않고(전부 신설), history/<학기>.json 에 웹 형식으로 보관한다."""
    p = tmp_path / "a.xlsx"
    _fake_excel(p)
    secs = parse_sugang_excel(p)
    lectures = tmp_path / "lectures.json"
    sections_to_json(secs, lectures)
    assert len(sync.previous_sections({"lectures_semester": "2026-2"}, "2026-2", lectures)) == len(secs)
    assert sync.previous_sections({"lectures_semester": "2026-2"}, "2026-W", lectures) == []
    path = sync.archive_semester("2026-2", lectures, tmp_path / "history", updated="2026-12-20T10:00+09:00")
    payload = json.loads(path.read_text(encoding="utf-8"))
    assert path.name == "2026-2.json" and payload["meta"] == {"semester": "2026-2", "updated": "2026-12-20T10:00+09:00"}
    assert {c[0] for c in payload["courses"]} == {s.course_id for s in secs}


def test_raw_only_keeps_one_file(tmp_path, monkeypatch):
    """PC 에 원본만 받아 두기(--raw-only): data/raw 에 파일 하나만 생기고 다른 자료는 그대로다. 이름은 course_limits 가 읽는 꼴"""
    data = tmp_path / "data"
    for name, path in {"DATA": data, "CHANGES": data / "changes", "RAW": data / "raw", "LECTURES": data / "lectures.json", "STATE": data / "sync_state.json",
                       "STATS": data / "stats.csv"}.items():
        monkeypatch.setattr(sync, name, path)
    monkeypatch.setattr(sync, "now_kst", lambda: datetime(2027, 1, 20, 9, 5, tzinfo=KST))
    monkeypatch.setattr(sync.sc, "new_session", lambda: None)
    monkeypatch.setattr(sync.sc, "current_coursebook", lambda s: sync.sc.Coursebook(2027, "U000200001U000300001"))
    monkeypatch.setattr(sync.sc, "download_excel", lambda s, cb, lang: b"\xd0\xcf\x11\xe0 xls")
    assert sync.main(["--raw-only"]) == 0
    files = [p.relative_to(data).as_posix() for p in data.rglob("*") if p.is_file()]
    assert files == ["raw/2027-1_2027-01-20_0905.xls"]
    assert sync.course_limits.stamp_of(data / files[0]) == "2027-01-20T09:05+09:00"


def test_sync_fills_requirement_tables(tmp_path, monkeypatch, capsys):
    """편람을 받을 때마다 졸업 요건의 두 표(외국어 강좌, 열린 과목)에 그 학기를 새로 넣는다(update250). 새 학기가 열린 날부터다. 표가 틀어져도 편람 갱신은 끝까지 간다"""
    data, book = tmp_path / "data", tmp_path / "book.xlsx"
    paths = {"ROOT": tmp_path, "DATA": data, "CHANGES": data / "changes", "RAW": data / "raw", "LECTURES": data / "lectures.json", "HISTORY": data / "history",
             "STATE": data / "sync_state.json", "STATS": data / "stats.csv"}
    for name, path in paths.items():
        monkeypatch.setattr(sync, name, path)
    data.mkdir()
    _fake_excel(book)
    sections_to_json(parse_sugang_excel(book), data / "lectures.json")
    (data / "sync_state.json").write_text(json.dumps({"semester": "2026-W", "last_fetch": "2027-01-13T21:00+09:00"}), encoding="utf-8")
    lang, offers = data / "lecture_lang.json", data / "offers.json"
    lang.write_text(json.dumps({"source": "s", "note": "n", "terms": {"2026-1": {"M1101.000100": "001"}, "2026-W": {"X": "001:중국어"}}}), encoding="utf-8")
    offers.write_text(json.dumps({"checked_on": "2020-01-01", "years": [2026, 2026], "terms": ["2026-1", "2026-2", "2026-W"], "source": "s", "note": "n",
                                  "courses": {"M1101.000100": [3, "1", "0", "전선"], "X": [1, "0", "1", "교양", "0", "1"]}}), encoding="utf-8")
    monkeypatch.setattr(sync.lecture_lang, "OUT", lang)
    monkeypatch.setattr(sync.roadmap_offers, "OUT", offers)

    clock = [datetime(2027, 1, 14, 9, 3, tzinfo=KST)]
    monkeypatch.setattr(sync, "now_kst", lambda: clock[0])
    monkeypatch.setattr(sync.sc, "new_session", lambda: None)
    monkeypatch.setattr(sync.sc, "current_coursebook", lambda s: sync.sc.Coursebook(2027, "U000200001U000300001"))
    monkeypatch.setattr(sync.sc, "registration_windows", lambda s: [])
    monkeypatch.setattr(sync.sc, "download_excel", lambda *a: book.read_bytes())
    monkeypatch.setattr(sync.course_limits, "update_registration", lambda *a: False)
    monkeypatch.setattr(sync.course_limits, "build_file", lambda *a: {"counts": {"rule": 0, "mark": 0, "note": 0}})
    load = lambda f: json.loads(f.read_text(encoding="utf-8"))

    def coursebook(langs, drop=None):
        _fake_excel(book)
        df = pd.read_excel(book, header=None)
        df[len(df.columns)] = ["", "", "강의언어", *langs]
        df[df[5] != drop].to_excel(book, header=False, index=False)

    coursebook(["영어", "한국어", "한국어", "한국어", "중국어"])
    assert sync.main([]) == 0
    assert (data / "history" / "2026-W.json").exists() and load(data / "sync_state.json")["semester"] == "2027-1"
    assert load(lang)["terms"] == {"2026-1": {"M1101.000100": "001"}, "2026-W": {"X": "001:중국어"}, "2027-1": {"M1101.000100": "001", "M1103.000100": "001:중국어"}}
    got = load(offers)
    assert got["years"] == [2026, 2026] and got["terms"][-1] == "2027-1" and got["checked_on"] > "2020-01-01"
    assert got["courses"]["M1101.000100"] == [3, "11", "00", "전선"] and got["courses"]["X"] == [1, "00", "10", "교양", "00", "10"] and got["courses"]["L0444.000100"] == [1, "01", "00", "교양"]
    # 같은 편람을 다시 받으면 파일을 쓰지 않는다. 분반이 늘고 과목이 빠지면 그 학기만 바뀐다
    was = lang.read_bytes(), offers.read_bytes()
    assert sync.main(["--force"]) == 0 and (lang.read_bytes(), offers.read_bytes()) == was
    clock[0] += timedelta(hours=6)
    coursebook(["영어", "영어", "한국어", "한국어", "중국어"], drop="M1103.000100")
    assert sync.main(["--force"]) == 0
    assert load(lang)["terms"]["2027-1"] == {"M1101.000100": "001 002"} and "M1103.000100" not in load(offers)["courses"]
    # 강의언어 칸이 없는 편람: 외국어 표는 그대로 두고 까닭을 찍는다
    clock[0] += timedelta(hours=6)
    was = lang.read_bytes()
    _fake_excel(book)
    capsys.readouterr()
    assert sync.main(["--force"]) == 0 and lang.read_bytes() == was and "M1103.000100" in load(offers)["courses"]
    said = capsys.readouterr().out
    assert "lecture_lang 표를 고치지 못함" in said and "열린 학기 표: 2027-1" in said and load(data / "sync_state.json")["last_fetch"] == "2027-01-14T21:03+09:00"


def test_tables_keep_terms_without_a_file(tmp_path):
    """한꺼번에 다시 만들 때 엑셀이 이 PC 에 없는 학기는 지금 파일의 것을 그대로 둔다(update250. 지금 학기 편람은 깃허브에서 받아 PC 에 없을 수 있다)"""
    import lecture_lang
    import roadmap_offers

    hist = tmp_path / "history"
    hist.mkdir()
    _fake_excel(hist / "2026-1.xlsx")
    df = pd.read_excel(hist / "2026-1.xlsx", header=None)
    df[len(df.columns)] = ["", "", "강의언어", "영어", "한국어", "", "한국어", "중국어"]
    df.to_excel(hist / "2026-1.xlsx", header=False, index=False)
    lang, offers = tmp_path / "lang.json", tmp_path / "offers.json"
    lang.write_text(json.dumps({"terms": {"2018-2": {"X": "001"}, "2026-1": {"X": "009"}, "2026-W": {"X": "001"}}}), encoding="utf-8")
    assert lecture_lang.main(["--raw", str(hist), "-o", str(lang)]) == 0
    assert json.loads(lang.read_text(encoding="utf-8"))["terms"] == {"2026-1": {"M1101.000100": "001", "M1103.000100": "001:중국어"}, "2026-W": {"X": "001"}}
    offers.write_text(json.dumps({"years": [2026, 2026], "terms": ["2026-1", "2026-W"], "courses": {"X": [2, "1", "0", "교양", "0", "1"], "M1101.000100": [1, "1", "0", "교양"]}}), encoding="utf-8")
    assert roadmap_offers.main(["--history", str(hist), "--out", str(offers)]) == 0
    got = json.loads(offers.read_text(encoding="utf-8"))
    assert got["terms"] == ["2026-1", "2026-W"] and got["courses"]["X"] == [2, "0", "0", "교양", "0", "1"] and got["courses"]["M1101.000100"] == [3, "1", "0", "전선"]


def test_raw_originals_stay_out_of_the_repo():
    """수강편람 엑셀 원본은 공개 저장소에 올리지 않는다(2026-12-14 사용자 'PC에만 두기', 법무 12/14: 산출물, 캐시, Releases 에도)"""
    flow = (ROOT / ".github" / "workflows" / "sync.yml").read_text(encoding="utf-8")
    assert "git add data/" in flow and not any(w in flow for w in ("upload-artifact", "actions/cache", "gh release", "softprops", "git add -f"))
    if shutil.which("git") is None or not (ROOT / ".git").exists():
        pytest.skip("git 저장소가 아님")
    for name in ("2027-1_2027-01-20_0905.xls", "2027-1_2027-01-20_0905.xlsx", "latest.xls", "history/2026-2.xls", "history/2026-2.xlsx"):
        assert subprocess.run(["git", "check-ignore", "--no-index", "-q", f"data/raw/{name}"], cwd=ROOT).returncode == 0, name
    assert subprocess.run(["git", "check-ignore", "--no-index", "-q", "data/lectures.json"], cwd=ROOT).returncode == 1


def test_build_history(tmp_path):
    raw = tmp_path / "raw"
    raw.mkdir()
    _fake_excel(raw / "2025-2.xlsx")
    _fake_excel(raw / "notes.xlsx")  # 학기 이름이 아니면 건너뛴다
    out = tmp_path / "history"
    assert build_history.main(["--raw", str(raw), "-o", str(out)]) == 0
    assert [f.name for f in out.iterdir()] == ["2025-2.json"]
    payload = json.loads((out / "2025-2.json").read_text(encoding="utf-8"))
    assert payload["meta"]["semester"] == "2025-2" and len(payload["courses"]) == 3  # 관악만 (연건 해부학 제외)

