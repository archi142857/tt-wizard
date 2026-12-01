"""가입 도중 남은 로그인 계정 지우기(scripts/cleanup_signups.py, 백엔드 update163, 법무 12/1 '늦어도 5일 안에'). firebase-admin 없이 가짜로 돈다."""

import sys
from pathlib import Path
from types import SimpleNamespace as NS

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import cleanup_signups as cs  # noqa: E402

DAY = cs.DAY_MS
NOW = cs.since_ms("2027-01-10") + 12 * 3600 * 1000  # 2027-01-10 정오(한국)
SINCE = cs.since_ms("2027-01-05")


class FakeAuth:
    def __init__(self, users, fail=()):
        self.users, self.fail, self.deleted = users, set(fail), []

    def list_users(self):
        return NS(iterate_all=lambda: iter(self.users))

    def delete_users(self, uids):
        ok = [u for u in uids if u not in self.fail]
        self.deleted += ok
        return NS(success_count=len(ok), failure_count=len(uids) - len(ok))


class FakeDb:
    def __init__(self, docs):
        self.docs, self.reads = set(docs), 0

    def collection(self, c):
        return NS(document=lambda u: NS(path=f"{c}/{u}", id=u))

    def get_all(self, refs):
        self.reads += 1
        return [NS(exists=r.path in self.docs, reference=r) for r in refs]


def user(uid, made, last=None):
    return NS(uid=uid, user_metadata=NS(creation_timestamp=made, last_sign_in_timestamp=last))


def people():
    return [user("old", SINCE - DAY),                 # 가입 단계 전에 만든 계정(옛 흐름): 그대로
            user("fresh", NOW - DAY // 2),             # 만든 지 하루가 안 됨: 아직(가입 도중일 수 있다)
            user("active", NOW - 3 * DAY, NOW - 3600 * 1000),  # 마지막 로그인이 하루 안: 그대로
            user("joined", NOW - 2 * DAY),             # 가입을 마침(users 문서): 그대로
            user("friend", NOW - 2 * DAY),             # 친구 기능만 켬(profiles 문서): 그대로
            user("left1", NOW - 2 * DAY),              # 가입 도중 남은 계정: 지운다
            user("left2", NOW - 4 * DAY, NOW - 4 * DAY)]


def test_picks_only_abandoned_sign_ups():
    auth, db = FakeAuth(people()), FakeDb({"users/joined", "profiles/friend"})
    assert cs.candidates(people(), NOW, SINCE) == ["joined", "friend", "left1", "left2"]
    r = cs.run(auth, db, NOW, SINCE)
    assert r == {"checked": 7, "candidates": 2, "deleted": 2, "failed": 0, "skipped": False} and auth.deleted == ["left1", "left2"]
    dry = FakeAuth(people())
    assert cs.run(dry, db, NOW, SINCE, dry_run=True)["candidates"] == 2 and dry.deleted == []


def test_main_skips_until_sign_up_ships_and_reports_failures(capsys):
    auth = FakeAuth(people(), fail={"left2"})
    db = FakeDb(set())
    assert cs.SINCE is None  # 가입 단계(account.js useSignUp)를 켜는 묶음에서 그날을 넣는다
    assert cs.main([], auth=auth, db=db, now_ms=NOW) == 0 and auth.deleted == []
    assert "건너뜀" in capsys.readouterr().out
    assert cs.main(["--since", "2027-01-05"], auth=auth, db=db, now_ms=NOW) == 1  # 못 지운 것이 있으면 실패로(다음 날 다시)
    out = capsys.readouterr().out
    assert "못 지움 1" in out and "@" not in out and "left" not in out  # 기록에는 수만(메일·uid 없음)
    assert sorted(auth.deleted) == ["friend", "joined", "left1"]  # 서버 자료가 없으면 지운다(이 가짜에는 문서가 없다)


def test_workflow_uses_no_keys():
    wf = (ROOT / ".github" / "workflows" / "cleanup-signups.yml").read_text(encoding="utf-8")
    assert "id-token: write" in wf and "google-github-actions/auth@v2" in wf and "workload_identity_provider: ${{ vars.GCP_WIF_PROVIDER }}" in wf
    assert "if: vars.GCP_WIF_PROVIDER != '' && vars.GCP_CLEANUP_SA != ''" in wf  # 변수를 넣기 전에는 돌지 않는다
    assert "secrets." not in wf and "credentials_json" not in wf  # 키 파일·비밀값을 쓰지 않는다
    assert 'cron: "17 18 * * *"' in wf and "firebase-admin==7.8.0" in wf and "scripts/cleanup_signups.py" in wf
