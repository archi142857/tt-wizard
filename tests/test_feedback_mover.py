"""의견 옮기기(백엔드 update176, scripts/feedback_mover.py): 가짜 Firestore 와 GitHub 로 본다. 이슈 꼴, 옮긴 뒤 지우기, 이미 옮긴 것 다시 안 올리기, 기록에 글 없음"""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import feedback_mover as fm  # noqa: E402


class Resp:
    def __init__(self, status=200, data=None):
        self.status_code, self._data = status, data

    def json(self):
        return self._data

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(self.status_code)


def doc(i, kind="bug", title="[버그] 시간표가 안 보여요", what="내 시간표 탭이 비어 있어요\n둘째 줄", app="0.12.4 · Android 14 · 앱 · 2026년 2학기"):
    return {"name": f"projects/tt-wizard/databases/(default)/documents/feedback/{i}",
            "fields": {"kind": {"stringValue": kind}, "title": {"stringValue": title}, "what": {"stringValue": what}, "app": {"stringValue": app},
                       "at": {"timestampValue": "2026-12-17T06:30:00.123Z"}}}


class FakeFirestore:
    def __init__(self, docs, fail_delete=()):
        self.docs, self.deleted, self.fail = list(docs), [], set(fail_delete)

    def get(self, url, params=None, timeout=None):
        assert url == fm.DOCS_URL.format(project="tt-wizard")
        return Resp(200, {"documents": self.docs} if self.docs else {})

    def delete(self, url, timeout=None):
        i = url.rsplit("/", 1)[-1]
        if i in self.fail:
            return Resp(500)
        self.deleted.append(i)
        return Resp(200)


class FakeGitHub:
    def __init__(self, existing=(), fail_post=False, made_at="2026-12-16T01:00:00Z"):
        self.posts, self.existing, self.fail, self.made_at = [], list(existing), fail_post, made_at

    def get(self, url, params=None, timeout=None):
        assert url == "https://api.github.com/repos/archi142857/tt-wizard-feedback/issues" and params["state"] == "all"
        return Resp(200, [{"body": b, "created_at": self.made_at} for b in self.existing] if params["page"] == 1 else [])

    def post(self, url, json=None, timeout=None):
        self.posts.append(json)
        return Resp(500 if self.fail else 201, {})


def test_issue_shape():
    a = fm.issue_of("abc123", doc("abc123")["fields"])
    assert a["title"] == "[버그] 시간표가 안 보여요" and a["labels"] == ["bug"]
    assert a["body"].startswith("### 제보 내용\n\n내 시간표 탭이 비어 있어요\n둘째 줄\n\n### 앱 정보\n\n0.12.4 · Android 14 · 앱 · 2026년 2학기\n\n")
    assert "받은 때: 2026-12-17 15:30(한국 시각)" in a["body"] and a["body"].endswith("<!-- feedback:abc123 -->\n")
    b = fm.issue_of("x", doc("x", kind="idea", title="", what="위젯에 다음 수업 장소도\n자세히")["fields"])
    assert b["title"] == "[제안] 위젯에 다음 수업 장소도" and b["labels"] == ["enhancement"] and b["body"].startswith("### 제안 내용\n\n")  # 제목이 비면 내용 첫 줄
    c = fm.issue_of("y", doc("y", title="머리말 없음", app="")["fields"])
    assert c["title"] == "[버그] 머리말 없음" and "### 앱 정보\n\n모름" in c["body"]


def test_move_makes_issue_then_deletes_and_skips_moved(capsys):
    fs, gh = FakeFirestore([doc("a1"), doc("a2", kind="idea", title="[제안] 다크 모드")]), FakeGitHub(existing=["…\n<!-- feedback:a2 -->\n"])
    n = fm.move(fs, gh, "archi142857/tt-wizard-feedback")
    assert n == {"found": 2, "made": 1, "already": 1, "removed": 2, "failed": 0, "held": 0}  # a2 는 전에 이슈를 만들고 지우기 전에 멈춘 것: 다시 안 올리고 지우기만
    assert [p["title"] for p in gh.posts] == ["[버그] 시간표가 안 보여요"] and fs.deleted == ["a1", "a2"]
    assert capsys.readouterr().out == ""  # move 는 아무것도 찍지 않는다(글이 기록에 남지 않게)


def test_move_keeps_doc_when_issue_fails_and_dry_run():
    fs, gh = FakeFirestore([doc("b1")]), FakeGitHub(fail_post=True)
    assert fm.move(fs, gh, "archi142857/tt-wizard-feedback") == {"found": 1, "made": 0, "already": 0, "removed": 0, "failed": 1, "held": 0} and fs.deleted == []
    fs2, gh2 = FakeFirestore([doc("b2")]), FakeGitHub()
    assert fm.move(fs2, gh2, "archi142857/tt-wizard-feedback", dry_run=True)["found"] == 1 and gh2.posts == [] and fs2.deleted == []
    fs3, gh3 = FakeFirestore([doc("b3")], fail_delete={"b3"}), FakeGitHub()
    assert fm.move(fs3, gh3, "archi142857/tt-wizard-feedback")["failed"] == 1  # 이슈는 만들었고 지우기만 실패: 다음 번에 표시를 보고 지운다


def test_main_skips_without_repo(monkeypatch, capsys):
    monkeypatch.delenv("FEEDBACK_REPO", raising=False)
    monkeypatch.delenv("GITHUB_TOKEN", raising=False)
    assert fm.main([]) == 0 and "건너뜀" in capsys.readouterr().out


def test_workflow_template():
    """비공개 저장소에 둘 워크플로(docs/feedback_repo/feedback.yml): 공개 레포 main 의 스크립트, 키 없는 연결, 이 저장소 이슈 쓰기만"""
    y = (ROOT / "docs" / "feedback_repo" / "feedback.yml").read_text(encoding="utf-8")
    assert "repository: archi142857/tt-wizard" in y and "sparse-checkout: scripts/feedback_mover.py" in y
    assert "issues: write" in y and "id-token: write" in y and "contents: read" in y and "contents: write" not in y
    assert "vars.GCP_FEEDBACK_SA" in y and "secrets." not in y and "GITHUB_TOKEN: ${{ github.token }}" in y
    assert not (ROOT / ".github" / "workflows" / "feedback.yml").exists()  # 공개 레포에서는 돌지 않는다(글이 공개 기록에 남지 않게)


def test_daily_cap_holds_rest():
    """하루 상한(법무 12/3 ④): 오늘(한국 날짜) 이미 DAILY_MAX 개를 만들었으면 새 의견은 이슈를 만들지 않고 Firestore 에 남긴다(다음 날 옮김)"""
    marks = [f"<!-- feedback:old{i} -->" for i in range(fm.DAILY_MAX)]
    fs, gh = FakeFirestore([doc("c1"), doc("c2")]), FakeGitHub(existing=marks, made_at="2026-12-17T03:00:00Z")  # 한국 12/17 12시
    n = fm.move(fs, gh, "archi142857/tt-wizard-feedback", today="2026-12-17")
    assert n["held"] == 2 and n["made"] == 0 and gh.posts == [] and fs.deleted == []
    n2 = fm.move(FakeFirestore([doc("c1")]), FakeGitHub(existing=marks, made_at="2026-12-16T03:00:00Z"), "archi142857/tt-wizard-feedback", today="2026-12-17")
    assert n2["made"] == 1 and n2["held"] == 0  # 어제 만든 것은 오늘 수에 안 든다
