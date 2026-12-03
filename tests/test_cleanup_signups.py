"""가입 도중 남은 로그인 계정 지우기(scripts/cleanup_signups.py, 백엔드 update163, 법무 12/1 '늦어도 5일 안에'). firebase-admin 없이 가짜로 돈다.
법무 12/2: 계정 목록은 uid 와 두 시각만(accounts:batchGet 의 fields), 서버 자료는 있는지만(field_paths=[]). 백엔드 update169"""

import sys
from pathlib import Path
from types import SimpleNamespace as NS

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import cleanup_signups as cs  # noqa: E402

DAY = cs.DAY_MS
NOW = cs.since_ms("2027-01-10") + 12 * 3600 * 1000  # 2027-01-10 정오(한국)
SINCE = cs.since_ms("2027-01-05")


class FakeDelete:
    def __init__(self, fail=()):
        self.fail, self.deleted = set(fail), []

    def __call__(self, uids):
        ok = [u for u in uids if u not in self.fail]
        self.deleted += ok
        return len(ok), len(uids) - len(ok)


class FakeDb:
    def __init__(self, docs):
        self.docs, self.reads, self.masks = set(docs), 0, []

    def collection(self, c):
        return NS(document=lambda u: NS(path=f"{c}/{u}", id=u))

    def get_all(self, refs, field_paths=None):
        self.reads += 1
        self.masks.append(field_paths)
        return [NS(exists=r.path in self.docs, reference=r) for r in refs]


class FakeSession:
    """Identity Toolkit accounts:batchGet 두 쪽(nextPageToken 으로 이어짐)"""
    def __init__(self, pages):
        self.pages, self.calls = pages, []

    def get(self, url, params=None, timeout=None):
        self.calls.append((url, dict(params or {}), timeout))
        body = self.pages[len(self.calls) - 1]
        return NS(raise_for_status=lambda: None, json=lambda: body)


def people():
    return [("old", SINCE - DAY, SINCE - DAY),           # 가입 단계 전에 만든 계정(옛 흐름): 그대로
            ("fresh", NOW - DAY // 2, NOW - DAY // 2),    # 만든 지 하루가 안 됨: 아직(가입 도중일 수 있다)
            ("active", NOW - 3 * DAY, NOW - 3600 * 1000),  # 마지막 로그인이 하루 안: 그대로
            ("joined", NOW - 2 * DAY, NOW - 2 * DAY),     # 가입을 마침(users 문서): 그대로
            ("friend", NOW - 2 * DAY, NOW - 2 * DAY),     # 친구 기능만 켬(profiles 문서): 그대로
            ("left1", NOW - 2 * DAY, 0),                   # 가입 도중 남은 계정(로그인 시각 없음 = 만든 때): 지운다
            ("left2", NOW - 4 * DAY, NOW - 4 * DAY)]


def test_picks_only_abandoned_sign_ups():
    delete, db = FakeDelete(), FakeDb({"users/joined", "profiles/friend"})
    assert cs.candidates(people(), NOW, SINCE) == ["joined", "friend", "left1", "left2"]
    r = cs.run(people(), delete, db, NOW, SINCE)
    assert r == {"checked": 7, "candidates": 2, "deleted": 2, "failed": 0, "skipped": False} and delete.deleted == ["left1", "left2"]
    assert db.masks == [[]]  # 서버 자료는 있는지만 본다(내용은 받지 않는다, 법무 12/2 ①)
    dry = FakeDelete()
    assert cs.run(people(), dry, db, NOW, SINCE, dry_run=True)["candidates"] == 2 and dry.deleted == []


def test_accounts_take_only_uid_and_two_times():
    s = FakeSession([{"users": [{"localId": "a", "createdAt": "100", "lastLoginAt": "200"}, {"localId": "b", "createdAt": "300"}], "nextPageToken": "t2"},
                     {"users": [{"localId": "c", "createdAt": "5", "lastLoginAt": "6"}]}])
    assert list(cs.accounts(s, "tt-wizard")) == [("a", 100, 200), ("b", 300, 300), ("c", 5, 6)]  # 마지막 로그인이 없으면 만든 때
    url, p1, _ = s.calls[0]
    assert url == "https://identitytoolkit.googleapis.com/v1/projects/tt-wizard/accounts:batchGet"
    assert p1 == {"maxResults": 1000, "fields": "users(localId,createdAt,lastLoginAt),nextPageToken"}  # 메일, 이름, 사진 주소는 안 받는다(법무 12/2 ②)
    assert s.calls[1][1]["nextPageToken"] == "t2" and len(s.calls) == 2
    assert list(cs.accounts(FakeSession([{}]), "p")) == []  # 계정이 없으면 users 칸이 없다


def test_main_skips_until_sign_up_ships_and_reports_failures(capsys):
    delete, db = FakeDelete(fail={"left2"}), FakeDb(set())
    # 가입 단계(account.js useSignUp)와 처리방침 그다음 판 시행일(법무 12/2)에 그날을 넣었다(update173: 12/3 에 올려 12/10 시행). 날이 없으면 건너뛴다
    assert cs.SINCE == "2026-12-10"
    assert cs.main(["--since", ""], users=people(), delete=delete, db=db, now_ms=NOW) == 0 and delete.deleted == []
    assert "건너뜀" in capsys.readouterr().out
    assert cs.main(["--since", "2027-01-05"], users=people(), delete=delete, db=db, now_ms=NOW) == 1  # 못 지운 것이 있으면 실패로(다음 날 다시)
    out = capsys.readouterr().out
    assert "못 지움 1" in out and "@" not in out and "left" not in out  # 기록에는 수만(메일·uid 없음)
    assert sorted(delete.deleted) == ["friend", "joined", "left1"]  # 서버 자료가 없으면 지운다(이 가짜에는 문서가 없다)


def test_workflow_uses_no_keys():
    wf = (ROOT / ".github" / "workflows" / "cleanup-signups.yml").read_text(encoding="utf-8")
    assert "id-token: write" in wf and "google-github-actions/auth@v2" in wf and "workload_identity_provider: ${{ vars.GCP_WIF_PROVIDER }}" in wf
    assert "if: vars.GCP_WIF_PROVIDER != '' && vars.GCP_CLEANUP_SA != ''" in wf  # 변수를 넣기 전에는 돌지 않는다
    assert "secrets." not in wf and "credentials_json" not in wf  # 키 파일·비밀값을 쓰지 않는다
    assert 'cron: "17 18 * * *"' in wf and "firebase-admin==7.8.0" in wf and "scripts/cleanup_signups.py" in wf
    src = (ROOT / "scripts" / "cleanup_signups.py").read_text(encoding="utf-8")
    assert "list_users" not in src.replace("Admin SDK list_users 는", "")  # 계정 목록은 Admin SDK 로 받지 않는다(메일까지 와서)
