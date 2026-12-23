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


def doc(i, kind="bug", title="[버그] 시간표가 안 보여요", what="내 시간표 탭이 비어 있어요\n둘째 줄", app="0.12.4 · Android 14 · 앱 · 2026년 2학기", at="2026-12-17T06:30:00.123Z"):
    return {"name": f"projects/tt-wizard/databases/(default)/documents/feedback/{i}", "createTime": at,
            "fields": {"kind": {"stringValue": kind}, "title": {"stringValue": title}, "what": {"stringValue": what}, "app": {"stringValue": app},
                       "at": {"timestampValue": at}}}


class FakeFirestore:
    def __init__(self, docs, fail_delete=()):
        self.docs, self.deleted, self.fail = list(docs), [], set(fail_delete)

    def get(self, url, params=None, timeout=None):
        assert url == fm.DOCS_URL.format(project="tt-wizard") and params["orderBy"] == "at" and 0 < params["pageSize"] <= fm.MAX_PER_RUN  # 한 쪽만, 오래된 것부터
        self.reads = getattr(self, "reads", 0) + 1
        left = [d for d in self.docs if d["name"].rsplit("/", 1)[-1] not in self.deleted]
        docs = sorted(left, key=lambda d: d["fields"]["at"]["timestampValue"])[: params["pageSize"]]
        return Resp(200, {"documents": docs, "nextPageToken": "more"} if docs else {})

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
    s = fm.issue_of("s", doc("s", kind="source", title="[출처] 동물생명공학전공 · 졸업논문", what="https://a.snu.ac.kr/b.pdf\n\n3쪽 표")["fields"])  # 졸업 요건 출처 알려 주기(update180)
    assert s["title"] == "[출처] 동물생명공학전공 · 졸업논문" and s["labels"] == ["documentation"] and s["body"].startswith("### 문서 주소와 내용\n\nhttps://a.snu.ac.kr/b.pdf\n\n3쪽 표")
    for title, want in (("[출처] 생명과학부", "[출처] 생명과학부"), ("[출처]", "[출처] https://a.snu.ac.kr/b.pdf")):  # 의견 보내기 화면의 출처: 학과만, 또는 머리말만(문서 주소를 붙인다)
        assert fm.issue_of("s", doc("s", kind="source", title=title, what="https://a.snu.ac.kr/b.pdf\n\n3쪽 표")["fields"])["title"] == want
    c = fm.issue_of("y", doc("y", title="머리말 없음", app="")["fields"])
    assert c["title"] == "[버그] 머리말 없음" and "### 앱 정보\n\n모름" in c["body"]


def test_move_makes_issue_then_deletes_and_skips_moved(capsys):
    fs, gh = FakeFirestore([doc("a1"), doc("a2", kind="idea", title="[제안] 다크 모드")]), FakeGitHub(existing=["…\n<!-- feedback:a2 -->\n"])
    n = fm.move(fs, gh, "archi142857/tt-wizard-feedback")
    assert n == {"found": 2, "made": 1, "already": 1, "removed": 2, "failed": 0, "held": 0, "expired": 0}  # a2 는 전에 이슈를 만들고 지우기 전에 멈춘 것: 다시 안 올리고 지우기만
    assert [p["title"] for p in gh.posts] == ["[버그] 시간표가 안 보여요"] and fs.deleted == ["a1", "a2"]
    assert capsys.readouterr().out == ""  # move 는 아무것도 찍지 않는다(글이 기록에 남지 않게)


def test_move_keeps_doc_when_issue_fails_and_dry_run():
    fs, gh = FakeFirestore([doc("b1")]), FakeGitHub(fail_post=True)
    now = fm.dt.datetime(2026, 12, 18, tzinfo=fm.dt.timezone.utc)  # 받은 지 하루
    assert fm.move(fs, gh, "archi142857/tt-wizard-feedback", now=now) == {"found": 1, "made": 0, "already": 0, "removed": 0, "failed": 1, "held": 0, "expired": 0} and fs.deleted == []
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
    now = fm.dt.datetime(2026, 12, 17, 3, tzinfo=fm.dt.timezone.utc)
    n = fm.move(fs, gh, "archi142857/tt-wizard-feedback", today="2026-12-17", now=now)
    assert n["held"] == 2 and n["made"] == 0 and gh.posts == [] and fs.deleted == []
    n2 = fm.move(FakeFirestore([doc("c1")]), FakeGitHub(existing=marks, made_at="2026-12-16T03:00:00Z"), "archi142857/tt-wizard-feedback", today="2026-12-17")
    assert n2["made"] == 1 and n2["held"] == 0  # 어제 만든 것은 오늘 수에 안 든다


def test_expire_before_seven_days():
    """못 옮긴 의견도 받은 날부터 7일 안에 지운다(처리방침 제4조): 하루 한도에 걸린 것, 이슈를 못 만든 것. 예약 작업이 늦거나 빠져도 넘지 않게 5일부터 지운다(법무 12/15)"""
    marks = [f"<!-- feedback:old{i} -->" for i in range(fm.DAILY_MAX)]
    now = fm.dt.datetime(2026, 12, 25, 3, tzinfo=fm.dt.timezone.utc)
    fs = FakeFirestore([doc("old", at="2026-12-17T06:30:00Z"), doc("new", at="2026-12-24T06:30:00Z")])
    n = fm.move(fs, FakeGitHub(existing=marks, made_at="2026-12-25T01:00:00Z"), "archi142857/tt-wizard-feedback", today="2026-12-25", now=now)
    assert n["expired"] == 1 and n["held"] == 1 and fs.deleted == ["old"]  # 오래된 것만 이슈 없이 지우고, 하루 된 것은 남긴다
    fs2 = FakeFirestore([doc("bad", at="2026-12-17T06:30:00Z")])
    assert fm.move(fs2, FakeGitHub(fail_post=True), "archi142857/tt-wizard-feedback", now=now)["expired"] == 1 and fs2.deleted == ["bad"]
    edge = fm.dt.datetime(2026, 12, 17, 6, 30, tzinfo=fm.dt.timezone.utc) + fm.EXPIRE  # 이때부터 지운다
    assert fm.EXPIRE <= fm.dt.timedelta(days=5)  # 이틀 동안 한 번도 안 돌아도 7일을 넘지 않는다
    for when, gone in ((edge - fm.dt.timedelta(minutes=1), []), (edge, ["bad"])):
        fs3 = FakeFirestore([doc("bad", at="2026-12-17T06:30:00Z")])
        fm.move(fs3, FakeGitHub(fail_post=True), "archi142857/tt-wizard-feedback", now=when)
        assert fs3.deleted == gone


def test_reads_one_page_oldest_first():
    """도배로 쌓여도 한 번에 MAX_PER_RUN 개만 읽는다(Firestore 무료 읽기 하루 5만): 받은 때가 이른 것부터, 다음 쪽은 읽지 않는다"""
    many = [doc(f"d{i:03d}", at=f"2026-12-{10 + i // 60:02d}T{i % 24:02d}:{i % 60:02d}:00Z") for i in range(150)]
    fs = FakeFirestore(many)
    n = fm.move(fs, FakeGitHub(), "archi142857/tt-wizard-feedback", today="2026-12-12", now=fm.dt.datetime(2026, 12, 12, 12, tzinfo=fm.dt.timezone.utc))
    assert fs.reads == 1 and n["found"] == fm.MAX_PER_RUN and n["made"] == fm.MAX_PER_RUN
    oldest = sorted(many, key=lambda d: d["fields"]["at"]["timestampValue"])[: fm.MAX_PER_RUN]
    assert fs.deleted == [d["name"].rsplit("/", 1)[-1] for d in oldest]


def test_clears_all_expired_in_one_run():
    """도배로 쌓였는데 작업이 며칠에 한 번만 돌아도 지울 때가 된 것은 한 번에 다 지운다(update192). 아직인 것이 나오면 더 읽지 않는다"""
    marks = [f"<!-- feedback:old{i} -->" for i in range(fm.DAILY_MAX)]
    now = fm.dt.datetime(2026, 12, 25, 3, tzinfo=fm.dt.timezone.utc)
    old = [doc(f"o{i:03d}", at=f"2026-12-{17 + i // 60:02d}T{i % 24:02d}:{i % 60:02d}:00Z") for i in range(150)]  # 12/17~12/19
    new = [doc(f"n{i:03d}", at=f"2026-12-24T{i % 24:02d}:{i % 60:02d}:30Z") for i in range(100)]
    cap = lambda: FakeGitHub(existing=marks, made_at="2026-12-25T01:00:00Z")
    fs, gh = FakeFirestore(new + old), cap()
    n = fm.move(fs, gh, "archi142857/tt-wizard-feedback", today="2026-12-25", now=now)
    assert n["expired"] == 150 and n["held"] == 30 and n["made"] == 0 and gh.posts == []  # 셋째 묶음에서 새것 30개를 만나 멈춘다
    assert fs.reads == 3 and sorted(fs.deleted) == [f"o{i:03d}" for i in range(150)]
    # 지우지 못하면 같은 것을 되풀이해 읽지 않는다
    fs2 = FakeFirestore(old, fail_delete={f"o{i:03d}" for i in range(150)})
    n2 = fm.move(fs2, cap(), "archi142857/tt-wizard-feedback", today="2026-12-25", now=now)
    assert fs2.reads == 1 and n2["expired"] == 0 and n2["held"] == fm.MAX_PER_RUN


def test_issue_made_once_and_moved_ones_do_not_use_the_limit():
    """이미 이슈가 있는 것은 이번에 만드는 수에 들지 않는다: 그만큼 다음 묶음을 더 읽어 옮긴다"""
    docs = [doc(f"d{i:03d}", at=f"2026-12-17T{i // 60:02d}:{i % 60:02d}:00Z") for i in range(70)]
    gh = FakeGitHub(existing=[f"<!-- feedback:d{i:03d} -->" for i in range(20)])
    fs = FakeFirestore(docs)
    n = fm.move(fs, gh, "archi142857/tt-wizard-feedback", today="2026-12-17", now=fm.dt.datetime(2026, 12, 17, 12, tzinfo=fm.dt.timezone.utc))
    assert n["already"] == 20 and n["made"] == 50 and n["removed"] == 70 and fs.reads == 2 and len(gh.posts) == 50


class FakeOpen:
    """열린 이슈(update227): 제목과 글, 끌어오기 요청이 섞여 온다"""

    def get(self, url, params=None, timeout=None):
        assert url == "https://api.github.com/repos/archi142857/tt-wizard-feedback/issues" and params["state"] == "open" and params["direction"] == "desc"

        def mk(n, labels):
            return {"number": n, "title": f"비밀 제목 {n}", "body": f"비밀 글 {n}", "created_at": f"2026-12-{n:02d}T03:00:00Z", "labels": [{"name": x} for x in labels]}
        return Resp(200, [mk(21, ["bug"]), {**mk(20, []), "pull_request": {}}, mk(19, ["question", "enhancement"]), mk(18, []), *[mk(n % 28 + 1, ["documentation"]) for n in range(30)]])


class Patch:
    def __init__(self, status=200):
        self.sent, self.status = [], status

    def patch(self, url, json=None, timeout=None):
        self.sent.append((url, json))
        return Resp(self.status)


def test_inbox_has_no_titles_and_writes_one_doc():
    """관리자 화면의 열린 의견(update227, 사용자 12/21 '둘 다 자동으로 연동 되어있도록 해줘'): 수, 번호, 종류, 연 때만 한 문서에 통째로"""
    import json
    box = fm.inbox(FakeOpen(), "archi142857/tt-wizard-feedback")
    assert box["open"] == 33 and box["more"] is False and len(box["rows"]) == fm.INBOX_ROWS
    assert box["rows"][:3] == [{"n": 21, "at": "2026-12-21T03:00:00Z", "kind": "bug"}, {"n": 19, "at": "2026-12-19T03:00:00Z", "kind": "idea"},
                               {"n": 18, "at": "2026-12-18T03:00:00Z", "kind": ""}]  # 끌어오기 요청은 빼고, 모르는 이름표는 건너뛴다
    s = Patch()
    assert fm.put_inbox(s, box, now=fm.dt.datetime(2026, 12, 21, 23, 0, tzinfo=fm.KST)) is True and len(s.sent) == 1
    url, body = s.sent[0]
    assert url == "https://firestore.googleapis.com/v1/projects/tt-wizard/databases/(default)/documents/feedbackInbox/open"
    f = body["fields"]
    assert f["open"] == {"integerValue": "33"} and f["more"] == {"booleanValue": False} and f["at"] == {"timestampValue": "2026-12-21T14:00:00Z"}
    assert f["rows"]["arrayValue"]["values"][0] == {"mapValue": {"fields": {"n": {"integerValue": "21"}, "kind": {"stringValue": "bug"}, "at": {"timestampValue": "2026-12-21T03:00:00Z"}}}}
    assert "비밀" not in json.dumps(body, ensure_ascii=False) and "비밀" not in json.dumps(box, ensure_ascii=False)  # 제목과 글은 서버에 가지 않는다(법무 12/17)
    assert fm.put_inbox(Patch(403), box) is False  # 역할에 만들기와 고치기를 더하기 전


PLAY_PAGE = ('<script nonce="a">var x = {"ratingValue": "1.0"};</script><script type="application/ld+json" nonce="b">{"@type": "Organization", "name": "비밀"}</script>'
             '<script type="application/ld+json" nonce="b">%s</script><div>비밀 리뷰의 글</div>')


class Shops:
    """스토어 둘(update229): Google Play 는 앱 페이지의 JSON-LD, App Store 는 공개 조회의 답. 쓰지 않을 글이 섞여 온다"""

    def __init__(self, play=("4.666666507720947", "12"), apple=(5.0, 3), down=()):
        self.play, self.apple, self.down, self.asked = play, apple, down, []

    def get(self, url, params=None, timeout=None):
        import json
        self.asked.append((url, params))
        name = "play" if "play.google" in url else "ios"
        if name in self.down:
            return Resp(503)
        if name == "play":
            app = {"@type": "SoftwareApplication", "url": "https://play.google.com/store/apps/details/TT_Wizard?id=com.ttwizard.app", "description": "비밀 소개"}
            if self.play:
                app["aggregateRating"] = {"@type": "AggregateRating", "ratingValue": self.play[0], "ratingCount": self.play[1]}
            r = Resp()
            r.text = PLAY_PAGE % json.dumps(app, ensure_ascii=False)
            return r
        app = self.apple and {"bundleId": "com.ttwizard.app", "trackId": 6700000000, "averageUserRating": self.apple[0], "userRatingCount": self.apple[1], "sellerName": "비밀"}
        return Resp(200, {"resultCount": 1, "results": [{"bundleId": "com.other"}, app]} if app else {"resultCount": 0, "results": []})


class Doc:
    """지금 적혀 있는 feedbackInbox/open"""

    def __init__(self, stores=None):
        self.stores = stores

    def get(self, url, params=None, timeout=None):
        assert url == fm.INBOX_URL.format(project="tt-wizard")
        return Resp(200, {"fields": {"open": {"integerValue": "0"}, "stores": {"mapValue": {"fields": self.stores}}}}) if self.stores else Resp(404, {})


def test_store_ratings_are_numbers_only():
    """스토어 평점(update229, 사용자 12/21 '구글 플레이 리뷰나 앱스토어 평점도 연결 ㄱㄴ?'): 평균 별점과 평가 수만. 리뷰의 글과 작성자는 적지 않는다(법무 12/23)"""
    import json
    now, web = fm.dt.datetime(2026, 12, 24, 3, 41, tzinfo=fm.dt.timezone.utc), Shops()
    at = {"timestampValue": "2026-12-24T03:41:00Z"}
    got = fm.stores(Doc(), web, now=now)
    assert got == {"at": at, "play": {"mapValue": {"fields": {"stars": {"doubleValue": 4.67}, "count": {"integerValue": "12"}, "at": at}}},
                   "ios": {"mapValue": {"fields": {"stars": {"doubleValue": 5.0}, "count": {"integerValue": "3"}, "id": {"integerValue": "6700000000"}, "at": at}}}}
    assert "비밀" not in json.dumps(got, ensure_ascii=False)
    assert web.asked == [("https://play.google.com/store/apps/details", {"id": "com.ttwizard.app", "hl": "ko", "gl": "KR"}),
                         ("https://itunes.apple.com/lookup", {"bundleId": "com.ttwizard.app", "country": "kr"})]  # 한 번씩만, robots 가 막지 않는 두 주소만
    # 평가가 적어 평균이 없는 앱, 아직 열리지 않은 앱
    few = fm.stores(Doc(), Shops(play=None, apple=None), now=now)
    assert few["play"]["mapValue"]["fields"] == {"stars": {"nullValue": None}, "count": {"integerValue": "0"}, "at": at}
    assert few["ios"]["mapValue"]["fields"] == {"stars": {"nullValue": None}, "count": {"integerValue": "0"}, "id": {"integerValue": "0"}, "at": at}
    # 같은 문서의 stores 칸에 같이 쓴다. 평점이 없으면 칸을 두지 않는다
    s, box = Patch(), {"open": 0, "more": False, "rows": []}
    assert fm.put_inbox(s, box, now=now, stars=got) is True and fm.put_inbox(s, box, now=now) is True
    assert [url for url, _ in s.sent] == [fm.INBOX_URL.format(project="tt-wizard")] * 2
    assert s.sent[0][1]["fields"]["stores"] == {"mapValue": {"fields": got}} and set(s.sent[1][1]["fields"]) == {"open", "more", "rows", "at"}


def test_store_ratings_every_six_hours():
    """여섯 시간에 한 번만 묻고, 못 받은 스토어는 지난번 값을 사흘까지 둔다. 그 뒤에는 마지막으로 받은 때만 남는다"""
    t0 = fm.dt.datetime(2026, 12, 24, 0, 41, tzinfo=fm.dt.timezone.utc)
    old = fm.stores(Doc(), Shops(), now=t0)
    web = Shops(play=("3.5", "20"))
    assert fm.stores(Doc(old), web, now=t0 + fm.dt.timedelta(hours=5, minutes=59)) == old and web.asked == []
    new = fm.stores(Doc(old), web, now=t0 + fm.STORES_EVERY)
    assert new["play"]["mapValue"]["fields"]["stars"] == {"doubleValue": 3.5} and len(web.asked) == 2
    # Google Play 가 답을 안 하면 App Store 만 새것이다. 물은 때는 새로 적어서 여섯 시간 뒤에 다시 묻는다
    half = fm.stores(Doc(old), Shops(apple=(4.0, 9), down={"play"}), now=t0 + fm.dt.timedelta(days=2))
    assert half["play"] == old["play"] and half["ios"]["mapValue"]["fields"]["count"] == {"integerValue": "9"} and half["at"] == {"timestampValue": "2026-12-26T00:41:00Z"}
    late = fm.stores(Doc(half), Shops(down={"play", "ios"}), now=t0 + fm.STORES_KEEP)
    assert late["play"] == {"mapValue": {"fields": {"at": old["at"]}}} and late["ios"] == half["ios"]  # 사흘이 지나면 마지막으로 받은 때만 남는다
    gone = fm.stores(Doc(late), Shops(down={"play", "ios"}), now=t0 + fm.dt.timedelta(days=9))
    assert gone["play"] == late["play"] and set(gone["ios"]["mapValue"]["fields"]) == {"at", "id"}  # 그 뒤로도 그대로고, App Store 는 앱 페이지로 갈 번호도 남는다
    odd = Shops()
    odd.get = lambda url, params=None, timeout=None: type("R", (Resp,), {"text": "<html>꼴이 바뀜</html>"})(200, {})
    assert fm.stores(Doc(), odd, now=t0) == {"at": {"timestampValue": "2026-12-24T00:41:00Z"}}  # 꼴이 바뀌면 짐작하지 않는다


def test_store_pages_leave_no_trace(tmp_path, monkeypatch, capsys):
    """법무 12/23 꼭: Google Play 페이지에는 리뷰를 쓴 사람의 이름과 사진이 있다. 숫자 둘만 꺼내고 받은 페이지는 오류가 나도 파일이나 기록에 남기지 않는다. 막히면 그때는 건너뛴다"""
    monkeypatch.chdir(tmp_path)
    now = fm.dt.datetime(2026, 12, 24, 0, 41, tzinfo=fm.dt.timezone.utc)
    page = lambda status, body: type("R", (Resp,), {"text": body})(status, {})  # noqa: E731
    for r in (page(403, "비밀 이름"), page(429, "비밀 이름"), page(200, "로봇이 아닙니까? 비밀 이름"), page(200, '<script type="application/ld+json">{비밀 이름</script>')):
        web = Shops()
        web.get = lambda url, params=None, timeout=None, r=r, asked=web.asked: asked.append(url) or r
        assert fm.stores(Doc(), web, now=now) == {"at": {"timestampValue": "2026-12-24T00:41:00Z"}} and len(web.asked) == 2  # 다시 묻거나 다른 길로 가지 않는다
    assert capsys.readouterr() == ("", "") and list(tmp_path.iterdir()) == []
    src = (Path(__file__).resolve().parents[1] / "scripts" / "feedback_mover.py").read_text(encoding="utf-8")
    import re
    google = "firestore.googleapis.com/v1/"
    assert sorted(re.findall(r'_URL = "https://([^"]+)"', src)) == ["api.github.com/repos/{repo}/issues", google + "projects/{project}/databases/(default)/documents/feedback",
                                                                     google + "projects/{project}/databases/(default)/documents/feedbackInbox/open", google + "{name}",
                                                                     "itunes.apple.com/lookup", "play.google.com/store/apps/details"]  # 부르는 주소는 이 여섯뿐이다
    assert src.count(".text") == 1 and not any(x in src for x in ("open(", "write_text", "logging", "traceback"))


def test_main_keeps_moving_when_inbox_fails(monkeypatch, capsys):
    """목록을 못 적어도 옮기기의 결과는 그대로다. 기록에는 수만"""
    src = (Path(__file__).resolve().parents[1] / "scripts" / "feedback_mover.py").read_text(encoding="utf-8")
    body = src[src.index("    if not a.dry_run:  # 목록은 덤이다"):src.index('    return 1 if n["failed"] else 0')]
    assert "except Exception:" in body and "print(f\"관리자 화면 목록: 열린 의견 {box['open']}개, 스토어 평점 {sum('count' in str(x) for x in stars.values())}곳\" if ok" in body and "title" not in body


def test_writes_only_the_inbox_doc():
    """법무 12/21 ① '쓰는 문서는 그 하나뿐(다른 곳에 쓰지 않는 것을 시험이 보게)': 역할에 만들기와 고치기를 더해도 Firestore 에 쓰는 문서는 feedbackInbox/open 하나다"""
    import re
    src = (Path(__file__).resolve().parents[1] / "scripts" / "feedback_mover.py").read_text(encoding="utf-8")
    assert sorted(re.findall(r"\b(\w+)\.(patch|post|put)\((\w+)", src)) == [("gh", "post", "ISSUES_URL"), ("session", "patch", "INBOX_URL")]  # GitHub 이슈 만들기와 그 문서 하나
    assert not re.search(r":commit|:batchWrite|:beginTransaction|\.request\(", src)
    assert fm.INBOX_URL.endswith("/documents/feedbackInbox/open") and re.findall(r"\{(\w+)\}", fm.INBOX_URL) == ["project"]
    # 읽는 곳도 정해져 있다. 스토어에는 GitHub 토큰이 없는 새 연결로 묻는다(update229)
    assert sorted(set(re.findall(r"\b(\w+)\.get\((\w+_URL)", src))) == [("gh", "ISSUES_URL"), ("session", "DOCS_URL"), ("session", "INBOX_URL"), ("web", "APPLE_URL"), ("web", "PLAY_URL")]
    assert "stars = stores(session, requests.Session(), project)" in src and re.findall(r"(\w+)\.headers", src) == ["gh"]
