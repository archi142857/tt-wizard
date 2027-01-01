"""편람을 받을 때인지 자주 보기(scripts/sync_due.py, sync-due, sync-again, sync, pages 워크플로. 백엔드 update222, update224, update300)"""
import json
import random
import re
import sys
from datetime import date, datetime, timedelta
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
FLOWS = ROOT / ".github" / "workflows"
sys.path.insert(0, str(ROOT / "scripts"))
import sync  # noqa: E402
import sync_due  # noqa: E402
from sync_due import KST  # noqa: E402

NOW = datetime(2026, 12, 18, 12, 17, tzinfo=KST)
PLAIN = {"semester": "2026-W", "detected_at": "2026-10-14T20:49+09:00", "registration_windows": [{"type": "수강취소(개강전)", "start": "2026-12-11", "end": "2026-12-21"}]}
BUSY = {**PLAIN, "registration_windows": [{"type": "장바구니 신청", "start": "2026-12-20", "end": "2026-12-22"}]}


def ago(hours: float, state: dict = PLAIN) -> dict:
    return {**state, "last_fetch": (NOW - timedelta(hours=hours)).isoformat(timespec="minutes")}


def ran(hours: float, conclusion: str = "success", status: str = "completed") -> dict:
    at = (NOW - timedelta(hours=hours)).astimezone(sync_due.timezone.utc)
    return {"status": status, "conclusion": conclusion, "updatedAt": at.strftime("%Y-%m-%dT%H:%M:%SZ")}  # gh 가 주는 꼴


def go(state: dict, *runs: dict, said: tuple = ()) -> tuple[bool, bool]:
    return sync_due.decide(NOW, state, {"sync": list(runs), "due": list(said)})[:2]


def test_only_when_it_is_time():
    """마지막으로 받은 지 12시간, 새 학기와 수강신청 때는 6시간(30분 일찍까지)"""
    assert go(ago(11.4)) == (False, False) and go(ago(11.5)) == (True, False) and go({**PLAIN}) == (True, False)
    assert go(ago(5.4, BUSY)) == (False, False) and go(ago(5.5, BUSY)) == (True, False)
    fresh = {**PLAIN, "detected_at": (NOW - timedelta(days=3)).isoformat()}
    assert go(ago(6, fresh)) == (True, False) and go(ago(6)) == (False, False)
    assert sync.is_due is sync_due.is_due and sync.STATE == sync_due.STATE  # 받을 때도 같은 규칙으로 한 번 더 본다


def test_running_and_failed():
    """돌고 있으면 또 돌리지 않고, 방금 실패했으면 여섯 시간 뒤에 다시 한다"""
    due = ago(13)
    for status in ("queued", "in_progress", "waiting"):
        assert go(due, ran(0.1, "", status)) == (False, False)
    for bad in ("failure", "timed_out"):
        assert go(due, ran(1, bad), ran(13)) == (False, False) and go(due, ran(6.1, bad), ran(13)) == (True, False)
    assert go(due, ran(1, "cancelled"), ran(13)) == (True, False) and go(due, ran(13)) == (True, False)


def test_says_so_once_a_day():
    """주기의 세 배가 지나도록 못 받으면 하루에 한 번 알린다"""
    assert go(ago(35), ran(1, "failure")) == (False, False) and go(ago(37), ran(1, "failure")) == (False, True)
    assert go(ago(17, BUSY), ran(1, "failure")) == (False, False) and go(ago(19, BUSY), ran(1, "failure")) == (False, True)
    assert go(ago(50), ran(7, "failure"), said=(ran(13, "failure"),)) == (True, False)
    assert go(ago(62), ran(7, "failure"), said=(ran(23, "failure"), ran(47, "failure"))) == (True, True)


WINTER = {**PLAIN, "lectures_semester": "2026-W"}  # 겨울학기 편람이 떠 있고 그것을 갖고 있다


def test_looks_for_the_new_term():
    """새 학기 편람을 기다리는 1월과 7월에는 받을 때가 아니어도 첫 화면을 두 시간마다 본다(update300). 바뀐 것을 알면 바로 받는다"""
    def at(now, state, *runs, hours=3.0):
        back = lambda h: (now - timedelta(hours=h)).astimezone(sync_due.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")  # noqa: E731
        got = {**state, "last_fetch": (now - timedelta(hours=hours)).isoformat(timespec="minutes")}
        return sync_due.decide(now, got, {"sync": [{"status": s, "conclusion": c, "updatedAt": back(h)} for h, c, s in runs], "due": []})[:2]
    jan, ok, bad = datetime(2027, 1, 12, 10, 0, tzinfo=KST), ("success", "completed"), ("failure", "completed")
    assert at(jan, WINTER, (1.5, *ok)) == (True, False) and at(jan, WINTER, (1.4, *ok)) == (False, False) and at(jan, WINTER) == (True, False)
    assert at(jan, WINTER, (2, "", "in_progress"), (5, *ok)) == (False, False)  # 오래 걸리고 있어도 또 돌리지 않는다
    assert at(jan, WINTER, (3, *bad)) == (False, False) and at(jan, WINTER, (6.1, *bad)) == (True, False)  # 학교 사이트가 안 될 때는 전처럼 여섯 시간 뒤에
    summer = {**WINTER, "semester": "2027-S", "lectures_semester": "2027-S", "detected_at": "2027-04-14T20:49+09:00"}
    for state, day, look in ((WINTER, (2027, 1, 4), False), (WINTER, (2027, 1, 5), True), (WINTER, (2027, 2, 28), True), (WINTER, (2027, 3, 1), False), (WINTER, (2026, 12, 18), False),
                             (summer, (2027, 7, 4), False), (summer, (2027, 7, 5), True), (summer, (2027, 8, 31), True), (summer, (2027, 9, 1), False),
                             ({**WINTER, "semester": "2027-1", "lectures_semester": "2027-1"}, (2027, 1, 12), False)):
        assert at(datetime(*day, 10, tzinfo=KST), state, (3, *ok)) == (look, False), (state["semester"], day)
    # 첫 화면에서 학기가 바뀐 것을 알면 그 자리에서 받는다. 받기 전까지는 두 시간마다, 받은 다음에는 여섯 시간마다
    fresh = {**WINTER, "semester": "2027-1", "detected_at": jan.isoformat()}
    due = lambda state, h: sync_due.is_due(jan, {**state, "last_fetch": (jan - timedelta(hours=h)).isoformat()}, [])[0]  # noqa: E731
    assert due(fresh, 1.5) and not due(fresh, 1.4)
    assert due({**fresh, "lectures_semester": "2027-1"}, 5.5) and not due({**fresh, "lectures_semester": "2027-1"}, 5.4)


def test_one_run_waits_at_a_time():
    """한 시간 뒤에 다시 보려고 기다리는 실행은 늘 하나다(update300): 무엇이 깨우든 늘어나지 않고, 끊기면 다음에 깨운 것이 다시 잇는다"""
    made = lambda h, status="waiting": {"status": status, "createdAt": (NOW - timedelta(hours=h)).astimezone(sync_due.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}  # noqa: E731
    assert sync_due.chain(NOW, {"again": []}) and not sync_due.chain(NOW, {}) and sync_due.chain(NOW, {"again": [made(0.1, "completed")]})
    for status in ("waiting", "queued", "pending"):
        assert not sync_due.chain(NOW, {"again": [made(0.1, "completed"), made(1.05, status)]}), status
    assert not sync_due.chain(NOW, {"again": [made(0.01, "in_progress")]}) and sync_due.chain(NOW, {"again": [made(1.03, "in_progress")]})  # 다 기다리고 이 실행을 방금 부른 것
    assert sync_due.chain(NOW, {"again": [made(3.1)]})  # 세 시간 넘게 기다리면 멈춘 것이다
    rng, hour = random.Random(3), timedelta(hours=1)
    wakes, waiting, looks, most = [NOW + hour * 7 * i for i in range(18)] + [NOW + hour * rng.uniform(0, 120) for _ in range(40)], [], [], 0  # 예약은 일곱 시간에 한 번, 다른 작업이 끝난 것이 40번
    lost = {20, 50}  # 부르지 못해 끊긴 것
    while wakes or waiting:
        now = min([*wakes, *(a + hour + timedelta(minutes=2) for a in waiting)])
        if now > NOW + hour * 120:
            break
        began = now - hour - timedelta(minutes=2)
        if now in wakes:
            wakes.remove(now)
        runs = [{"status": "in_progress" if a == began else "waiting", "createdAt": a.astimezone(sync_due.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")} for a in waiting]
        waiting = [a for a in waiting if a != began]
        looks.append(now)
        if sync_due.chain(now, {"again": runs}) and len(looks) not in lost:
            waiting.append(now)
        most = max(most, len(waiting))
    gaps = sorted((b - a) / hour for a, b in zip(looks, looks[1:]))
    assert most == 1 and gaps[-3] < 1.1 and gaps[-1] <= 7, gaps[-4:]


def test_answer_goes_to_the_next_step(tmp_path, monkeypatch, capsys):
    """다음 단계가 읽는 값 셋. 실행 목록이 깨졌으면 마지막으로 받은 때만 보고 정한다"""
    state, runs, out = tmp_path / "state.json", tmp_path / "runs.json", tmp_path / "out.txt"
    now = datetime.now(KST)
    state.write_text(json.dumps({**PLAIN, "last_fetch": (now - timedelta(hours=13)).isoformat()}), encoding="utf-8")
    monkeypatch.setattr(sync_due, "STATE", state)
    monkeypatch.setenv("GITHUB_OUTPUT", str(out))
    runs.write_text('{"sync": [{"status": "in_progress", "conclusion": "", "updatedAt": "2026-12-18T00:00:00Z"}], "due": []}', encoding="utf-8")
    assert sync_due.main([str(runs)]) == 0 and out.read_text(encoding="utf-8") == "go=false\nagain=false\nlate=false\n"
    assert "이미 돌고 있다" in capsys.readouterr().out
    out.unlink()
    runs.write_text('{"sync": [], "due": [], "again": []}', encoding="utf-8")
    assert sync_due.main([str(runs)]) == 0 and out.read_text(encoding="utf-8") == "go=true\nagain=true\nlate=false\n"
    out.unlink()
    runs.write_text('{"sync": , "due": []}', encoding="utf-8")
    assert sync_due.main([str(runs)]) == 0 and out.read_text(encoding="utf-8") == "go=true\nagain=false\nlate=false\n"
    assert "::warning::" in capsys.readouterr().out


def live(state: dict, hours: int, late, down=lambda at: False, seed: int = 1) -> tuple[list[datetime], list[datetime], list[datetime]]:
    """한 시간마다 예약한 것이 늦거나 빠질 때: (받은 때, 사이트에 간 때, 알린 때)"""
    rng, runs, said = random.Random(seed), [], []
    got, went = [], []
    state = dict(state)
    ticks = sorted(NOW + timedelta(hours=h, minutes=late(rng)) for h in range(hours) if rng.random() > 0.3)
    for at in ticks:
        ready, nag, _ = sync_due.decide(at, state, {"sync": runs[:10], "due": said[:3]})
        stamp = at.astimezone(sync_due.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        if ready:
            went.append(at)
            runs.insert(0, {"status": "completed", "conclusion": "failure" if down(at) else "success", "updatedAt": stamp})
            if not down(at):
                got.append(at)
                state["last_fetch"] = at.isoformat(timespec="minutes")
        if nag:
            said.insert(0, {"status": "completed", "conclusion": "failure", "updatedAt": stamp})
    return got, went, [datetime.fromisoformat(r["updatedAt"]) for r in reversed(said)]


def test_a_month_with_late_and_missing_runs():
    """예약이 세 시간까지 늦고 열에 셋이 빠져도 주기를 세 시간 넘게 넘기지 않고, 학교 사이트에 가는 것은 하루 네 번까지다"""
    for state, interval in ((PLAIN, 12), (BUSY, 6)):
        got, went, said = live(ago(0, state), 24 * 5, lambda rng: rng.randint(0, 180))
        gaps = [(b - a).total_seconds() / 3600 for a, b in zip([NOW, *got], got)]
        assert interval - 0.5 <= min(gaps) and max(gaps) <= interval + 4, gaps
        assert went == got and said == []
    # 사흘 동안 사이트가 안 되면: 여섯 시간마다 다시 하고, 하루 반이 지나면 하루에 한 번 알린다. 되면 바로 받는다
    down = lambda at: at < NOW + timedelta(hours=72)  # noqa: E731
    got, went, said = live(ago(0), 24 * 5, lambda rng: rng.randint(0, 50), down)
    tries = [at for at in went if down(at)]
    assert 8 <= len(tries) <= 11 and min((b - a).total_seconds() for a, b in zip(tries, tries[1:])) >= 6 * 3600
    assert len(said) == 2 and got[0] - (NOW + timedelta(hours=72)) < timedelta(hours=9)


def test_sync_looks_once_more(tmp_path, monkeypatch, capsys):
    """sync.py 는 방금 읽은 일정표로 한 번 더 본다. 손으로 돌렸는데 아직 때가 아니면 첫 화면만 읽고 엑셀은 받지 않는다"""
    data = tmp_path / "data"
    for name, path in {"DATA": data, "CHANGES": data / "changes", "RAW": data / "raw", "STATE": data / "sync_state.json"}.items():
        monkeypatch.setattr(sync, name, path)
    data.mkdir()
    (data / "sync_state.json").write_text(json.dumps(ago(7)), encoding="utf-8")
    table, asked = [{"type": "수강취소(개강전)", "start": date(2026, 12, 11), "end": date(2026, 12, 21)}], []
    monkeypatch.setattr(sync, "now_kst", lambda: NOW)
    monkeypatch.setattr(sync.sc, "new_session", lambda: None)
    monkeypatch.setattr(sync.sc, "current_coursebook", lambda s: sync.sc.Coursebook(2026, "U000200002U000300002"))
    monkeypatch.setattr(sync.sc, "registration_windows", lambda s: table)
    monkeypatch.setattr(sync.course_limits, "update_registration", lambda *a: False)
    monkeypatch.setattr(sync.sc, "download_excel", lambda *a: asked.append(1) or (_ for _ in ()).throw(RuntimeError("받으러 감")))
    assert sync.main([]) == 0 and not asked and "건너뜀" in capsys.readouterr().out
    assert json.loads((data / "sync_state.json").read_text(encoding="utf-8"))["last_fetch"] == ago(7)["last_fetch"]
    table.append({"type": "장바구니 신청", "start": date(2026, 12, 20), "end": date(2026, 12, 22)})  # 첫 화면에 수강신청 일정이 새로 떴다: 이제 6시간 주기
    with pytest.raises(RuntimeError, match="받으러 감"):
        sync.main([])


def test_sync_takes_the_new_term_at_once(tmp_path, monkeypatch, capsys):
    """첫 화면만 보러 갔다가 학기가 바뀐 것을 알면 그 자리에서 받는다(update300). 안 바뀌었으면 첫 화면만 본다"""
    data, asked = tmp_path / "data", []
    for name, path in {"DATA": data, "CHANGES": data / "changes", "RAW": data / "raw", "STATE": data / "sync_state.json"}.items():
        monkeypatch.setattr(sync, name, path)
    data.mkdir()
    jan = datetime(2027, 1, 12, 10, 0, tzinfo=KST)
    (data / "sync_state.json").write_text(json.dumps({**WINTER, "last_fetch": (jan - timedelta(hours=2)).isoformat(timespec="minutes")}), encoding="utf-8")
    term = [(2026, "W")]
    monkeypatch.setattr(sync, "now_kst", lambda: jan)
    monkeypatch.setattr(sync.sc, "new_session", lambda: None)
    monkeypatch.setattr(sync.sc, "current_coursebook", lambda s: sync.sc.Coursebook(term[0][0], sync.sc.CODE_OF_SEMESTER[term[0][1]]))
    monkeypatch.setattr(sync.sc, "registration_windows", lambda s: [])
    monkeypatch.setattr(sync.course_limits, "update_registration", lambda *a: False)
    monkeypatch.setattr(sync.sc, "download_excel", lambda *a: asked.append(1) or (_ for _ in ()).throw(RuntimeError("받으러 감")))
    assert sync.main([]) == 0 and not asked and "건너뜀" in capsys.readouterr().out
    term[0] = (2027, "1")
    with pytest.raises(RuntimeError, match="받으러 감"):
        sync.main([])
    assert "새 학기 편람 감지: 2026-W → 2027-1" in capsys.readouterr().out


def test_workflows():
    """자주 도는 것은 때만 보는 작업이고, 편람 갱신은 받을 때만 돈다. 자료가 바뀌었을 때만 웹을 다시 올린다"""
    due, work, pages, wait = ((FLOWS / f"{n}.yml").read_text(encoding="utf-8") for n in ("sync-due", "sync", "pages", "sync-again"))
    assert '    - cron: "7,22,37,52 * * * *"' in due and "permissions:\n  contents: read\n  actions: write" in due
    assert "pip install" not in due and "gh workflow run sync.yml --ref main" in due and "if: steps.due.outputs.go == 'true'" in due
    for path in re.findall(r"^            (\S+)$", due.split("sparse-checkout: |\n")[1].split("sparse-checkout-cone-mode")[0], re.M):
        assert (ROOT / path).exists(), path
    heads = {p.name: p.read_text(encoding="utf-8").split("\njobs:\n")[0] for p in FLOWS.glob("*.yml")}
    assert [n for n, head in heads.items() if "schedule:" in head and "sync" in n] == ["sync-due.yml"]
    assert "workflow_run" not in pages and "  workflow_dispatch: {}" in heads["pages.yml"] and "  workflow_dispatch: {}" in heads["sync.yml"]
    # 예약이 빠질 때 받치는 것: 다른 작업이 끝날 때도 본다. 남의 끌어오기 요청(pull_request)으로 도는 것은 두지 않는다(이 작업은 Actions 를 돌릴 수 있다)
    named = {re.search(r"^name: (.+)$", p.read_text(encoding="utf-8"), re.M).group(1): p.name for p in FLOWS.glob("*.yml")}
    after = re.search(r"\n  workflow_run:\n    workflows: \[(.+)\]\n    types: \[completed\]\n", heads["sync-due.yml"]).group(1).split(", ")
    assert {"pages", "app", "firebase"} <= set(after) and all(n in named and "pull_request" not in heads[named[n]] for n in after), after
    assert "          ref: main\n" in due  # 무엇이 깨웠든 main 의 것만 읽는다
    # 한 시간 뒤에 다시 보기(update300): 기다리는 것은 환경의 시간이 하고, 그 시간이 꺼져 있으면 부르지 않는다(둘이 쉬지 않고 서로 부르는 것을 막는다)
    assert "sync-again" not in after and heads["sync-again.yml"].split("\non:\n")[1] == "  workflow_dispatch: {}\n\npermissions: {}\n"
    assert "    environment:\n      name: later\n      deployment: false" in wait and "checkout" not in wait and "    permissions:\n      actions: write" in wait
    guard, call = wait.index('if [ "$waited" -lt 30 ]; then'), wait.index("gh workflow run sync-due.yml --ref main")
    assert guard < wait.index("            exit 0\n          fi\n") < call and wait.count("gh workflow run") == 1
    assert "        if: steps.due.outputs.again == 'true'\n        run: gh workflow run sync-again.yml --ref main ||" in due and due.index("sync-again.yml --ref main") < due.index("steps.due.outputs.late")
    assert '"again": %s}' in due and "gh run list --workflow sync-again.yml --limit 5 --json status,createdAt" in due
    assert "concurrency:\n  group: sync-coursebook\n  cancel-in-progress: false\n" in heads["sync.yml"]
    fetch, web = re.split(r"^  (?:sync|web):\n", work.split("\njobs:\n")[1], flags=re.M)[1:]
    # 꾸러미를 깔고 돌리는 작업에는 다른 작업을 돌릴 권한이 없다
    assert "pip install" in fetch and "actions: write" not in fetch + heads["sync.yml"] and "changed: ${{ steps.save.outputs.changed }}" in fetch
    assert "needs: sync\n" in web and "if: needs.sync.outputs.changed == 'true'" in web and "permissions:\n      actions: write\n" in web
    assert "gh workflow run pages.yml --ref main" in web and "checkout" not in web
