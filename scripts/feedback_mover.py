"""의견 옮기기(백엔드 update176, 사용자 12/3 '저거 깃허브 페이지로 넘기지 말고 앱 안에서 자동으로 제보, 제안 되도록 바꿔줘', 받는 곳 '비공개 GitHub 이슈로').

앱(web/js/account.js sendFeedback)이 Firestore feedback/{id} 에 둔 의견(종류, 제목, 내용, 앱 정보, 받은 때. 계정과 uid 는 없다)을
비공개 저장소의 이슈로 옮기고 Firestore 에서 지운다. 그 비공개 저장소의 Actions 에 한 시간마다 예약해 둔다(워크플로는 이 레포 docs/feedback_repo/feedback.yml,
이 스크립트는 공개 레포 main 에서 받아 돌린다). 이슈는 그 저장소의 GITHUB_TOKEN(issues: write)으로 만들고, Google Cloud 에는 키 파일 없이
(Workload Identity Federation) 들어간다. 공개 레포에는 글이 남지 않는다.
기록에는 수만 남긴다(제목, 내용, 앱 정보는 찍지 않는다). 이슈 본문 끝에 <!-- feedback:<id> --> 를 둬서, 이슈를 만들고 지우기 전에 멈췄어도
다음에 같은 의견을 다시 올리지 않는다. 도배 막기(법무 12/3 ④): 규칙이 모두 합해 한 시간에 30개까지 받고, 이 작업은 하루(한국 날짜)에 이슈를 DAILY_MAX 개까지만
만든다(넘은 의견은 Firestore 에 두었다가 다음 날 옮긴다). 못 옮긴 의견도 받은 날부터 7일 안에 지운다(법무 12/3, 처리방침 제4조 '옮기는 즉시 삭제, 옮기지 못한 글도 7일 이내').
GitHub 예약 작업은 늦거나 빠져서(6시간마다 예약한 편람 갱신이 12/8 부터 16~20시간에 한 번 돌았다, 법무 12/15) 이틀을 남기고 EXPIRE(5일)가 지난 첫 차례에 지운다(update192).
받은 때가 이른 것부터 MAX_PER_RUN 개씩 읽고, 이슈는 한 번에 MAX_PER_RUN 개까지 만든다. 지울 때가 된 것이 남았을 때만 다음 묶음을 더 읽는다(MAX_PAGES 까지: 도배로 쌓여도
한 번에 다 지우고, Firestore 무료 읽기 하루 5만을 이 작업이 다 쓰지 않는다. 규칙이 하루 720개까지만 받는다). --dry-run 은 옮기지 않고 셈만 한다.
권한(법무 12/3 ③, 처리방침에 적을 실제 권한): 서비스 계정 ttw-feedback-mover 는 Firestore 문서 목록, 읽기, 지우기(datastore.entities.list, get, delete)뿐이지만
데이터베이스 전체에 걸린다. 의견만 둔 데이터베이스를 따로 만들면 좁힐 수 있는데 그건 유료 요금제(Blaze)에서만 된다(Firestore '무료 데이터베이스는 프로젝트에 하나',
추가 데이터베이스는 요금제를 올려야 함). 이 스크립트는 feedback 컬렉션만 읽고, 지우는 것은 옮긴 의견과 feedbackLimit/img(이미지 의견의 수, update256)뿐이다. 가입 정리 계정(ttw-signup-cleanup)과는 따로다.
update227: 관리자 화면의 열린 의견 목록(feedbackInbox/open 하나. 수, 번호, 종류, 연 때)을 쓰려면 역할에 datastore.entities.create, update 를 더한다.
처리방침이 이 계정의 권한을 '목록 조회, 읽기, 삭제'로 적고 있어 법무가 본 뒤에 더한다. 더하기 전에는 목록만 못 적고(기록에 한 줄) 옮기기는 그대로 된다.
update229: 같은 문서의 stores 칸에 Google Play 와 App Store 의 평균 별점과 평가 수를 적는다. 권한은 더 들지 않는다.
update259: 2027년 1월 12일부터 그 칸에 Google Play 리뷰의 별점, 제목, 글, 날짜도 적는다(play_reviews). 이 서비스 계정에 Play Console 의 리뷰 답하기 권한이 있어야 한다. 읽기만 한다.
update256: 의견에 붙은 이미지(imgs, JPEG 세 장까지)는 비공개 저장소의 릴리즈 첨부 파일로 올리고 이슈에서 보이게 한다. 깃에 넣지 않아서 지우면 기록에 남지 않는다. 이슈를 닫은 지 1년이 지났거나
이슈가 지워진 이미지는 이 작업이 지운다(sweep). 이미지를 켜기 전에 그 저장소의 워크플로에 contents: write 를 준다. 없으면 이미지는 못 옮기고 하루 뒤 글만 옮긴다.

한 번만 할 설정(사용자, 또는 사용자가 하나씩 허락하면 백엔드가 크롬으로. 가입 정리 scripts/cleanup_signups.py 의 설정과 같이 하면 된다):
  1. GitHub 에 비공개 저장소 하나(이름 tt-wizard-feedback). 라벨 bug, enhancement, documentation 을 둔다(새 저장소에는 기본으로 있다).
     docs/feedback_repo/feedback.yml 을 그 저장소의 .github/workflows/feedback.yml 로 올린다.
  2. Google Cloud 콘솔, Firebase 프로젝트 > IAM 및 관리자 > 역할 > 역할 만들기: 이름 ttw-feedback-mover, 권한 셋 datastore.entities.list(의견 목록),
     datastore.entities.get, datastore.entities.delete(옮긴 의견 지우기). 서비스 계정 > 만들기: 이름 ttw-feedback-mover, 역할은 이 맞춤 역할 하나. 키는 만들지 않는다.
  3. 워크로드 아이덴티티 풀 github(가입 정리 설정 2)의 제공업체 속성 조건에 이 저장소도 넣는다:
     assertion.repository in ['archi142857/tt-wizard', 'archi142857/tt-wizard-feedback']
  4. 2의 서비스 계정 > 권한 > 액세스 권한 부여: 주 구성원
     principalSet://iam.googleapis.com/projects/<프로젝트 번호>/locations/global/workloadIdentityPools/github/attribute.repository/archi142857/tt-wizard-feedback,
     역할 '워크로드 아이덴티티 사용자'(roles/iam.workloadIdentityUser).
  5. 비공개 저장소 Settings > Secrets and variables > Actions > Variables: GCP_WIF_PROVIDER(가입 정리와 같은 값), GCP_FEEDBACK_SA = 2의 서비스 계정 메일.
     둘이 없으면 워크플로는 건너뛴다.
  6. 리뷰의 글(update259): Google Cloud 콘솔에서 Google Play Android Developer API 사용, Play Console > 사용자 및 권한에서 2의 서비스 계정 메일을 초대하고 앱 권한은 리뷰 답하기만.
쓰는 것: google-auth(Apache-2.0), requests(Apache-2.0). 워크플로에서만 설치하고 레포 시험은 가짜로 돌린다.
"""

from __future__ import annotations

import argparse
import base64
import datetime as dt
import json
import os
import re
import sys

PROJECT = "tt-wizard"
DOCS_URL = "https://firestore.googleapis.com/v1/projects/{project}/databases/(default)/documents/feedback"
DOC_URL = "https://firestore.googleapis.com/v1/{name}"
ISSUES_URL = "https://api.github.com/repos/{repo}/issues"
SCOPES = ["https://www.googleapis.com/auth/datastore"]
KST = dt.timezone(dt.timedelta(hours=9))
MAX_PER_RUN = 60  # 한 묶음에 읽는 수이자 한 번 돌 때 만드는 이슈 수(GitHub 가 1분에 80개쯤까지만 받는다)
MAX_PAGES = 20  # 한 번 돌 때 읽는 묶음 수(1,200개). 다음 묶음은 지울 때가 된 것이 남았거나 이슈를 더 만들 수 있을 때만 읽는다
DAILY_MAX = 100  # 하루(한국 날짜)에 만드는 이슈 수(법무 12/3 ④ '작업의 하루 상한')
EXPIRE = dt.timedelta(days=5)  # 못 옮긴 의견도 이만큼 지나면 지운다(처리방침 제4조 '받은 날부터 7일 이내'. 예약 작업이 하루 이틀 늦거나 빠져도 넘지 않게, 법무 12/15)
MARK = re.compile(r"<!-- feedback:([A-Za-z0-9]{1,40}) -->")
KINDS = {"bug": ("[버그]", "제보 내용", "bug"), "idea": ("[제안]", "제안 내용", "enhancement"),  # 머리말, 본문 제목(앱 칸 이름), 라벨(이슈 양식과 같다)
         # 졸업 요건 출처 알려 주기(update180). 제목에 과정과 요건 줄 이름이 들어 있다. 의견 보내기 화면에서 온 것은 학과 이름만 있거나 머리말뿐이다(그때는 첫 줄의 문서 주소를 붙인다)
         "source": ("[출처]", "문서 주소와 내용", "documentation")}
LABEL_KIND = {label: kind for kind, (_, _, label) in KINDS.items()}  # 이름표에서 종류로(관리자 화면 admin.js KIND 와 같은 종류)
# 관리자 화면의 열린 의견(update227, 사용자 12/21 '둘 다 자동으로 연동 되어있도록 해줘'): 열린 이슈의 수와 새것의 번호, 종류, 연 때만 적는다.
# 제목과 글은 적지 않는다(법무 12/17 '제목은 어디에도 저장하지 않는다'). 서버 규칙은 주인만 읽게 한다(firebase/firestore.rules feedbackInbox)
INBOX_URL = "https://firestore.googleapis.com/v1/projects/{project}/databases/(default)/documents/feedbackInbox/open"
INBOX_ROWS = 20  # 넘기는 줄 수(새것부터). 화면은 셋을 보인다
# 스토어 평점(update229, 사용자 12/21 '구글 플레이 리뷰나 앱스토어 평점도 연결 ㄱㄴ?'): 평균 별점과 평가 수만. 리뷰의 제목, 글, 작성자는 받지도 적지도 않는다(법무 12/23: 누구인지 알 수 있는 것이
# 없어 처리방침을 고치지 않아도 된다). Google Play 는 앱 페이지에 검색 엔진이 읽으라고 둔 표시(JSON-LD 의 aggregateRating), App Store 는 Apple 의 공개 조회(iTunes lookup)에서 받는다.
# 둘 다 로그인이 없고 robots 가 막지 않는 주소다(12/23. Play 의 getreviews, iTunes 의 rss 와 나라가 앞에 오는 /kr/lookup 은 막혀 있어 부르지 않는다). GitHub 토큰은 보내지 않는다.
# 법무 12/23 꼭: 조회에 우리 앱이 없으면 빈칸으로 두고 App Store 웹 페이지에서 대신 읽지 않는다. Play 페이지에는 리뷰를 쓴 사람의 이름과 사진이 있어서 숫자 둘만 꺼내고,
# 받은 페이지는 오류가 났을 때도 파일이나 기록에 남기지 않는다. 막히면(403, 429, 로봇인지 묻는 화면) 그때는 건너뛴다. 관리자 화면에만 보인다
APP_ID = "com.ttwizard.app"
PLAY_URL = "https://play.google.com/store/apps/details"
APPLE_URL = "https://itunes.apple.com/lookup"
STORES_EVERY = dt.timedelta(hours=6)  # 이만큼 지나야 스토어에 다시 묻는다. 그 사이에는 문서에 있던 값을 그대로 둔다
STORES_KEEP = dt.timedelta(days=3)  # 못 받는 동안 지난번 값을 두는 때. 지나면 별점과 수, 리뷰의 글을 뺀다(화면은 '확인한 지 3일 넘음')
# Google Play 리뷰의 글(update259, 법무 12/26 '된다'). 처리방침 1/12 판이 시행되는 때부터다. 그 판을 미루면 이 날과 이미지를 켜는 날(account.js FEEDBACK_IMAGES_FROM)을 같이 미룬다.
# 꼭(법무): 별점, 제목, 글, 날짜 넷만 두고 작성자 이름, 리뷰 번호, 기기, 언어는 받은 자리에서 버린다. 기록에는 수만. 쌓지 않고 통째로 바꿔 쓴다. 읽기만 하고(GET) 주인에게만 보인다.
# 새 리뷰는 스토어에 공개되기 하루쯤 전에 먼저 오니 관리자 화면 밖에 보이지 않는다. 웹에 싣거나 오래 두려면 먼저 법무에 묻는다
REVIEWS_URL = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/{app}/reviews"
REVIEWS_SCOPES = ["https://www.googleapis.com/auth/androidpublisher"]
REVIEWS_FROM = dt.datetime(2027, 1, 12, tzinfo=KST)
REVIEWS_DAYS = dt.timedelta(days=7)  # 구글이 이만큼 안에 쓰거나 고친 것만 준다. 처리방침에 적은 때라 여기서도 본다
REVIEWS_MAX, REVIEW_CHARS = 20, 1000  # 두는 개수(새것부터), 글 하나의 글자 수(Google Play 는 500자까지 받는다)


# 의견에 붙은 이미지(update256, 사용자 12/15 '나중에 의견 보내기에 이미지 추가도 가능하도록 해줘'). GitHub 는 이슈에 붙이는 파일을 API 로 받지 않아서 릴리즈의 첨부 파일로 둔다.
# 릴리즈는 의견을 받은 달마다 하나(첨부 파일은 하나에 1,000개까지), 파일 이름은 <의견 id>-<차례>.jpg 다. 로그인한 그 저장소 사람에게만 보인다
RELEASES_URL = "https://api.github.com/repos/{repo}/releases"
UPLOAD_URL = "https://uploads.github.com/repos/{repo}/releases/{release}/assets"
ROOM_URL = "https://firestore.googleapis.com/v1/projects/{project}/databases/(default)/documents/feedbackLimit/img"  # 아직 안 옮긴 이미지 의견의 수(규칙이 10까지 받는다)
IMAGES_MAX, IMAGE_BYTES = 3, 200000  # 의견 하나의 장수, 한 장의 바이트(web/js/account.js FEEDBACK_IMAGES, 규칙과 같다)
IMAGES_WAIT = dt.timedelta(days=1)  # 이미지를 못 올리면 이만큼은 다음 번에 다시 해 보고, 그 뒤에는 글만 옮긴다
IMAGES_KEEP = dt.timedelta(days=365)  # 이슈를 닫은 뒤 이미지를 두는 때(처리방침의 '처리를 마치고 1년')
IMAGES_NEW = dt.timedelta(days=2)  # 이만큼 안에 올린 것은 이슈가 안 보여도 지우지 않는다(올리고 이슈를 만들기 전에 멈춘 것)
IMAGE_TAG, IMAGE_NAME = "images-", re.compile(r"([A-Za-z0-9]{1,40})-[1-3]\.jpg")
ISSUE_PAGES = 50  # 이미지를 지울지 볼 때 읽는 이슈 묶음 수(5,000개). 다 못 읽었으면 이슈가 없어 보여도 지우지 않는다
JPEG_KEEP = {0xE0: b"JFIF\0", 0xE2: b"ICC_PROFILE\0", 0xEE: b"Adobe"}  # 그림을 바르게 보이는 데 드는 조각. 다른 APP 조각(찍은 때, 위치, 기기)과 설명 글은 뺀다
JPEG_NEXT = re.compile(rb"\xff[^\x00\xd0-\xd7\xff]")  # 그림 자료가 끝나고 다음 조각이 시작하는 자리


def _value(field: dict | None) -> str:
    if not field:
        return ""
    for k in ("stringValue", "timestampValue"):
        if k in field:
            return str(field[k])
    return ""


def feedback_docs(session, project: str = PROJECT, limit: int = MAX_PER_RUN):
    """Firestore REST 로 feedback 문서 가운데 받은 때(at)가 이른 limit 개 → [(name, id, fields, createTime)]. 한 쪽만 읽는다(나머지는 다음 번).
    session 은 google-auth AuthorizedSession(가짜도 된다)"""
    r = session.get(DOCS_URL.format(project=project), params={"pageSize": limit, "orderBy": "at"}, timeout=30)
    r.raise_for_status()
    out = []
    for d in r.json().get("documents", []):
        name = d["name"]
        out.append((name, name.rsplit("/", 1)[-1], d.get("fields", {}), d.get("createTime", "")))
    return sorted(out, key=lambda d: _value(d[2].get("at")) or d[3])[:limit]  # 오래된 것부터


def plain_jpeg(data: bytes) -> bytes | None:
    """JPEG 에서 그림이 아닌 조각을 뺀 것. 꼴이 JPEG 가 아니면 None. 앱이 기기에서 새로 그려 보내서 찍은 때나 위치는 이미 없지만, 앱을 고쳐 보낸 것도 여기를 지난다"""
    if data[:3] != b"\xff\xd8\xff" or len(data) > IMAGE_BYTES:
        return None
    out, i = [data[:2]], 2
    while data[i:i + 1] == b"\xff":
        mark, end = data[i + 1] if i + 1 < len(data) else 0, i + 2 + int.from_bytes(data[i + 2:i + 4], "big")
        if mark == 0xD9:
            return b"".join(out) + b"\xff\xd9"  # 그 뒤에 붙은 것은 버린다
        if end < i + 4 or end > len(data):
            return None
        if mark == 0xDA:
            nxt = JPEG_NEXT.search(data, end)
            if not nxt:
                return None
            end = nxt.start()
        app, needed = 0xE0 <= mark <= 0xEF, JPEG_KEEP.get(mark)
        if (needed and data[i + 4:end].startswith(needed)) if app else mark != 0xFE:
            out.append(data[i:end])
        i = end
    return None


def images_of(doc_id: str, fields: dict) -> list[bytes]:
    """의견의 imgs 칸에서 JPEG 만. 규칙은 바이트 수만 보니 꼴은 여기서 본다"""
    if not IMAGE_NAME.fullmatch(f"{doc_id}-1.jpg"):
        return []  # 앱이 만드는 id 가 아니다: 파일 이름으로 쓰지 않는다
    out = []
    for v in fields.get("imgs", {}).get("arrayValue", {}).get("values", [])[:IMAGES_MAX]:
        try:
            out.append(plain_jpeg(base64.b64decode(v.get("bytesValue") or "", validate=True)))
        except ValueError:
            pass
    return [x for x in out if x]


def _pages(gh, url: str, limit: int, **params) -> tuple[list, bool]:
    """GitHub 목록을 100개씩 → (모두, 끝까지 읽었나)"""
    out: list = []
    for p in range(1, limit + 1):
        r = gh.get(url, params={**params, "per_page": 100, "page": p}, timeout=30)
        r.raise_for_status()
        got = r.json()
        out += got
        if len(got) < 100:
            return out, True
    return out, False


def put_images(gh, repo: str, doc_id: str, pics: list[bytes], at: str) -> list[str] | None:
    """이미지를 그달의 릴리즈에 올린 주소들. 하나라도 못 올리면 None. 전에 올리다 멈춘 것이 있으면 있는 것은 그대로 쓰고, 덜 올라간 것은 지우고 다시 올린다"""
    base = RELEASES_URL.format(repo=repo)
    try:
        month = dt.datetime.fromisoformat(at.replace("Z", "+00:00")).astimezone(KST).strftime("%Y-%m")
        r = gh.get(f"{base}/tags/{IMAGE_TAG}{month}", timeout=30)
        if r.status_code == 404:
            r = gh.post(RELEASES_URL.format(repo=repo), json={"tag_name": f"{IMAGE_TAG}{month}", "name": f"의견에 붙은 이미지 {month}", "make_latest": "false",
                                                              "body": "의견을 옮기는 작업이 올리고 지웁니다. 이슈를 닫은 지 1년이 지났거나 이슈를 지운 이미지는 저절로 지워집니다."}, timeout=30)
        r.raise_for_status()
        release = r.json()["id"]
        have = {a["name"]: a for a in _pages(gh, f"{base}/{release}/assets", 10)[0]}
        links = []
        for n, pic in enumerate(pics, 1):
            name = f"{doc_id}-{n}.jpg"
            got = have.get(name)
            if got and got.get("state") != "uploaded":
                gh.delete(f"{base}/assets/{got['id']}", timeout=30).raise_for_status()
                got = None
            if not got:
                r = gh.post(UPLOAD_URL.format(repo=repo, release=release), params={"name": name}, data=pic, headers={"Content-Type": "image/jpeg"}, timeout=60)
                r.raise_for_status()
                got = r.json()
            links.append(str(got["browser_download_url"]))
        return links
    except Exception:  # noqa: BLE001  GitHub 가 답을 안 하거나 권한이 없다: 글은 지키고 다음 번에 다시
        return None


def sweep(gh, repo: str, now: dt.datetime | None = None) -> int:
    """둘 때가 지난 이미지를 지운다: 이슈를 닫은 지 IMAGES_KEEP 이 지난 것, 이슈가 지워진 것 → 지운 수"""
    now = now or dt.datetime.now(dt.timezone.utc)
    base = RELEASES_URL.format(repo=repo)
    files = [a for rel in _pages(gh, base, 3)[0] if str(rel.get("tag_name")).startswith(IMAGE_TAG) for a in _pages(gh, f"{base}/{rel['id']}/assets", 10)[0]]
    if not files:
        return 0
    issues, whole = _pages(gh, ISSUES_URL.format(repo=repo), ISSUE_PAGES, state="all", sort="created", direction="desc")
    closed = {i: str(it.get("closed_at") or "") for it in issues for i in MARK.findall(it.get("body") or "")}
    gone = 0
    for a in files:
        name = IMAGE_NAME.fullmatch(str(a["name"]))
        end = closed.get(name.group(1)) if name else None
        if end is None:
            old = whole and _age(a.get("created_at"), now) >= IMAGES_NEW
        else:
            old = bool(end) and _age(end, now) >= IMAGES_KEEP
        if old:
            gh.delete(f"{base}/assets/{a['id']}", timeout=30).raise_for_status()
            gone += 1
    return gone


def issue_of(doc_id: str, fields: dict, links: list[str] | None = ()) -> dict:
    """의견 하나 → 이슈 { title, body, labels }. 제목은 앱이 붙인 머리말 그대로(비었거나 머리말이 없으면 붙이고, 비면 내용 첫 줄 50자).
    links 는 옮긴 이미지의 주소(put_images. None 이면 못 옮긴 것)"""
    kind = _value(fields.get("kind"))
    head, section, label = KINDS.get(kind, ("[의견]", "내용", None))
    what = _value(fields.get("what")).strip()
    title = _value(fields.get("title")).strip()
    if not title or title == head:
        first = what.splitlines()[0] if what else ""
        title = f"{head} {first[:50]}".strip()
    elif not title.startswith("["):
        title = f"{head} {title}"
    at = _value(fields.get("at"))
    when = ""
    if at:
        try:
            when = dt.datetime.fromisoformat(at.replace("Z", "+00:00")).astimezone(KST).strftime("%Y-%m-%d %H:%M")
        except ValueError:
            when = at
    app = _value(fields.get("app")).strip() or "모름"
    pics = "이미지를 옮기지 못했습니다." if links is None else " ".join(f'<a href="{u}"><img src="{u}" alt="이미지 {n}" width="280"></a>' for n, u in enumerate(links, 1))
    pics = f"### 이미지\n\n{pics}\n\n" if pics else ""
    body = f"### {section}\n\n{what}\n\n{pics}### 앱 정보\n\n{app}\n\n받은 때: {when or '모름'}(한국 시각)\n\n<!-- feedback:{doc_id} -->\n"
    return {"title": title[:120], "body": body, "labels": [label] if label else []}


def seen_ids(gh, repo: str, pages: int = 3, today: str | None = None) -> tuple[set[str], int]:
    """최근 이슈 본문의 <!-- feedback:<id> -->(이미 옮긴 의견)와 그 가운데 오늘(한국 날짜) 만든 수"""
    out: set[str] = set()
    made_today = 0
    today = today or dt.datetime.now(KST).strftime("%Y-%m-%d")
    for p in range(1, pages + 1):
        r = gh.get(ISSUES_URL.format(repo=repo), params={"state": "all", "per_page": 100, "page": p, "sort": "created", "direction": "desc"}, timeout=30)
        r.raise_for_status()
        items = r.json()
        for it in items:
            ids = MARK.findall(it.get("body") or "")
            out.update(ids)
            made = str(it.get("created_at") or "")
            if ids and made:
                try:
                    day = dt.datetime.fromisoformat(made.replace("Z", "+00:00")).astimezone(KST).strftime("%Y-%m-%d")
                except ValueError:
                    day = ""
                made_today += day == today
        if len(items) < 100:
            break
    return out, made_today


def _age(stamp: str, now: dt.datetime) -> dt.timedelta:
    try:
        return now - dt.datetime.fromisoformat(str(stamp).replace("Z", "+00:00"))
    except ValueError:
        return dt.timedelta(0)


def move(session, gh, repo: str, project: str = PROJECT, dry_run: bool = False, today: str | None = None, now: dt.datetime | None = None) -> dict:
    """옮기기: 아직 없는 의견은 이슈를 만들고, 이슈가 있는(이번에 만든 것이나 전에 만든 것) 의견은 Firestore 에서 지운다. 한 번에 MAX_PER_RUN 개, 하루 DAILY_MAX 개를
    넘으면 남기고, 못 옮긴 채 EXPIRE 가 지난 의견은 이슈 없이 지운다(expired). 이미지는 이슈보다 먼저 올리고, 못 올렸으면 IMAGES_WAIT 까지 그 의견을 남긴다.
    → 수만. images 는 옮긴 이미지, waiting 은 이미지가 든 채 남은 의견(다 못 읽어 모르면 None)"""
    now = now or dt.datetime.now(dt.timezone.utc)
    seen: set[str] | None = None
    made_today = found = made = already = removed = failed = held = expired = images = waiting = 0
    whole = False  # 의견을 끝까지 읽었나

    def drop(name) -> bool:
        d = session.delete(DOC_URL.format(name=name), timeout=30)
        return d.status_code < 300 or d.status_code == 404

    def room() -> bool:
        return made < MAX_PER_RUN and made_today + made < DAILY_MAX

    for _ in range(MAX_PAGES):
        docs = feedback_docs(session, project)
        found += len(docs)
        if dry_run or not docs:
            whole = not dry_run
            break
        if seen is None:
            seen, made_today = seen_ids(gh, repo, today=today)
        old = False
        for name, doc_id, fields, created in docs:
            at = _value(fields.get("at")) or created
            old, stays = _age(at, now) >= EXPIRE, "imgs" in fields
            if doc_id in seen:
                already += 1
            elif not room():
                if old and drop(name):
                    expired += 1  # 이번이나 오늘 한도를 넘었고 지울 때가 됐다: 이슈 없이 지운다
                else:
                    held += 1  # 다음 번이나 다음 날 옮긴다
                    waiting += stays
                continue
            else:
                pics = images_of(doc_id, fields)
                links = put_images(gh, repo, doc_id, pics, at) if pics else None if stays else []  # 이미지라고 온 것이 JPEG 가 아니면 못 옮긴 것으로 적는다
                if pics and links is None and _age(at, now) < IMAGES_WAIT:
                    failed += 1
                    waiting += 1
                    continue
                r = gh.post(ISSUES_URL.format(repo=repo), json=issue_of(doc_id, fields, links), timeout=30)
                if r.status_code >= 300:
                    if old and drop(name):
                        expired += 1
                    else:
                        failed += 1
                        waiting += stays
                    continue
                made += 1
                images += len(links or [])
            if drop(name):
                removed += 1
            else:
                failed += 1
                waiting += stays
        # 오래된 것부터 읽으니 이 묶음의 끝이 아직이면 그 뒤도 아직이다. 남긴 것이나 못 한 것이 있으면 다시 읽어도 같은 것이라 멈춘다
        whole = len(docs) < MAX_PER_RUN
        if whole or held or failed or not (old or room()):
            break
    return {"found": found, "made": made, "already": already, "removed": removed, "failed": failed, "held": held, "expired": expired,
            "images": images, "waiting": waiting if whole else None}


def inbox(gh, repo: str) -> dict:
    """열린 의견의 수와 새것 INBOX_ROWS 개의 번호, 종류, 연 때. 제목과 글은 받아도 쓰지 않는다"""
    r = gh.get(ISSUES_URL.format(repo=repo), params={"state": "open", "per_page": 100, "page": 1, "sort": "created", "direction": "desc"}, timeout=30)
    r.raise_for_status()
    got = r.json()
    items = [it for it in got if "pull_request" not in it]
    rows = [{"n": int(it["number"]), "at": str(it.get("created_at") or ""),
             "kind": next((LABEL_KIND[x.get("name")] for x in it.get("labels") or [] if x.get("name") in LABEL_KIND), "")} for it in items[:INBOX_ROWS]]
    return {"open": len(items), "more": len(got) >= 100, "rows": rows}


def _stamp(now: dt.datetime) -> dict:
    return {"timestampValue": now.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}


def _rating(stars, count) -> dict:
    """평균 별점과 평가 수(Firestore 의 꼴). 평가가 적어 스토어가 평균을 아직 안 내면 stars 는 빈 값"""
    n, s = max(0, int(count or 0)), float(stars or 0)
    return {"stars": {"doubleValue": round(s, 2)} if n and 1 <= s <= 5 else {"nullValue": None}, "count": {"integerValue": str(n)}}


def play_rating(web) -> dict:
    r = web.get(PLAY_URL, params={"id": APP_ID, "hl": "ko", "gl": "KR"}, timeout=20)
    r.raise_for_status()
    for raw in re.findall(r'<script type="application/ld\+json"[^>]*>(.*?)</script>', r.text, re.S):
        app = json.loads(raw)
        if app.get("@type") == "SoftwareApplication" and APP_ID in str(app.get("url")):
            got = app.get("aggregateRating") or {}
            return _rating(got.get("ratingValue"), got.get("ratingCount"))
    raise ValueError("앱 페이지의 꼴이 바뀜")


def apple_rating(web) -> dict:
    """한국 App Store 의 값. id 는 앱 페이지의 번호고, 아직 열리지 않은 앱이면 0"""
    r = web.get(APPLE_URL, params={"bundleId": APP_ID, "country": "kr"}, timeout=20)
    r.raise_for_status()
    app = next((x for x in r.json()["results"] if x.get("bundleId") == APP_ID), {})
    return {**_rating(app.get("averageUserRating"), app.get("userRatingCount")), "id": {"integerValue": str(int(app.get("trackId") or 0))}}


def play_reviews(play, now: dt.datetime) -> dict:
    """최근 7일 안에 쓰거나 고친 리뷰의 별점, 제목, 글, 날짜(Firestore 의 꼴, 새것부터). 다른 칸은 읽지 않는다. play 는 리뷰를 읽는 권한만 든 연결"""
    r = play.get(REVIEWS_URL.format(app=APP_ID), params={"maxResults": 100}, timeout=30)
    r.raise_for_status()
    rows = []
    for c in (c["userComment"] for x in r.json().get("reviews") or [] for c in x["comments"] if "userComment" in c):
        at, stars = dt.datetime.fromtimestamp(int(c["lastModified"]["seconds"]), KST), int(c["starRating"])
        title, tab, text = str(c.get("text") or "").partition("\t")  # 제목과 글이 탭 하나로 이어져 온다. 제목이 없으면 탭으로 시작한다
        title, text = (title.strip(), text.strip()) if tab else ("", title.strip())
        if now - at <= REVIEWS_DAYS and 1 <= stars <= 5 and (title or text):
            rows.append((at, {"stars": {"integerValue": str(stars)}, "title": {"stringValue": title[:REVIEW_CHARS]}, "text": {"stringValue": text[:REVIEW_CHARS]},
                              "day": {"stringValue": at.strftime("%Y-%m-%d")}}))
    rows.sort(key=lambda x: x[0], reverse=True)
    return {"rows": {"arrayValue": {"values": [{"mapValue": {"fields": x}} for _, x in rows[:REVIEWS_MAX]]}}}


def stores(session, web, project: str = PROJECT, now: dt.datetime | None = None, play=None) -> dict:
    """문서의 stores 칸에 쓸 값(Firestore 의 꼴 그대로). STORES_EVERY 가 안 지났으면 문서에 있던 값, 지났으면 새로 묻는다. 못 받은 스토어는 지난번 값을 STORES_KEEP 까지 두고,
    지나면 마지막으로 받은 때와 앱 페이지의 번호만 남긴다. web 은 GitHub 토큰이 없는 연결, play 는 play_reviews 의 연결.
    리뷰의 글(reviews)은 별점과 따로 세어, 별점만 받고 글을 사흘 넘게 못 받으면 글을 뺀다"""
    now = now or dt.datetime.now(dt.timezone.utc)
    r = session.get(INBOX_URL.format(project=project), timeout=30)
    old = r.json().get("fields", {}).get("stores", {}).get("mapValue", {}).get("fields", {}) if r.status_code == 200 else {}
    fresh = lambda fields, limit: bool(_value(fields.get("at"))) and _age(_value(fields.get("at")), now) < limit  # noqa: E731
    if fresh(old, STORES_EVERY):
        return old
    at = _stamp(now)
    out = {"at": at}
    asks = [("play", lambda: play_rating(web)), ("ios", lambda: apple_rating(web))]
    if play is not None and now >= REVIEWS_FROM:
        asks.append(("reviews", lambda: play_reviews(play, now)))
    for key, ask in asks:
        try:
            out[key] = {"mapValue": {"fields": {**ask(), "at": at}}}
        except Exception:  # noqa: BLE001  스토어가 답을 안 해도 의견 목록은 적는다
            last = old.get(key, {}).get("mapValue", {}).get("fields", {})
            if last:
                out[key] = {"mapValue": {"fields": last if fresh(last, STORES_KEEP) else {k: v for k, v in last.items() if k in ("at", "id")}}}
    return out


def counted(stars: dict, now: dt.datetime) -> str:
    """기록에 남길 말: 평점을 아는 스토어의 수와 리뷰의 수뿐"""
    fields = lambda key: stars.get(key, {}).get("mapValue", {}).get("fields", {})  # noqa: E731
    said = f"스토어 평점 {sum('count' in fields(key) for key in ('play', 'ios'))}곳"
    if now < REVIEWS_FROM:
        return said
    rows = fields("reviews").get("rows")
    if not rows:
        return said + ", 리뷰 못 받음(API 와 서비스 계정의 리뷰 답하기 권한이 있는지)"
    return said + f", 리뷰 {len(rows['arrayValue']['values'])}개" + ("" if fields("reviews")["at"] == stars["at"] else "(지난번 것)")


def put_inbox(session, box: dict, project: str = PROJECT, now: dt.datetime | None = None, stars: dict | None = None) -> bool:
    """feedbackInbox/open 을 통째로 바꿔 쓴다. stars 는 stores() 의 값. 서비스 계정 역할에 만들기와 고치기(datastore.entities.create, update)가 없으면 False"""
    now = now or dt.datetime.now(dt.timezone.utc)
    when = lambda s: {"timestampValue": s} if s else {"nullValue": None}  # noqa: E731
    rows = [{"mapValue": {"fields": {"n": {"integerValue": str(x["n"])}, "kind": {"stringValue": x["kind"]}, "at": when(x["at"])}}} for x in box["rows"]]
    body = {"fields": {"open": {"integerValue": str(box["open"])}, "more": {"booleanValue": bool(box["more"])},
                       "rows": {"arrayValue": {"values": rows}}, "at": _stamp(now)}}
    if stars:
        body["fields"]["stores"] = {"mapValue": {"fields": stars}}
    return session.patch(INBOX_URL.format(project=project), json=body, timeout=30).status_code == 200


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--dry-run", action="store_true", help="옮기지 않고 셈만")
    a = ap.parse_args(argv)
    repo, token = os.environ.get("FEEDBACK_REPO", ""), os.environ.get("GITHUB_TOKEN", "")
    if not repo or not token:
        print("FEEDBACK_REPO 나 GITHUB_TOKEN 이 없어 건너뜀")
        return 0
    import google.auth  # 워크플로에서만 설치
    import requests
    from google.auth.transport.requests import AuthorizedSession

    creds, _ = google.auth.default(scopes=SCOPES)
    session = AuthorizedSession(creds)
    gh = requests.Session()
    gh.headers.update({"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"})
    project = os.environ.get("FIREBASE_PROJECT", PROJECT)
    n = move(session, gh, repo, project, a.dry_run)
    print(f"의견 {n['found']}개: 이슈 만듦 {n['made']}, 이미 있음 {n['already']}, 지움 {n['removed']}, 남김 {n['held']}, 못 옮긴 채 오래돼 지움 {n['expired']}, 실패 {n['failed']}, 이미지 {n['images']}장"
          + (" (셈만)" if a.dry_run else ""))
    late = False
    if not a.dry_run:
        try:
            if n["waiting"] == 0:  # 이미지가 든 의견을 다 옮겼다: 수를 지워 다시 받는다
                session.delete(ROOM_URL.format(project=project), timeout=30).raise_for_status()  # 없는 문서를 지우는 것은 200 이다
            print(f"둘 때가 지난 이미지 {sweep(gh, repo)}장 지움")
        except Exception:  # noqa: BLE001  다음 번에 다시 한다. 1년을 넘기지 않게 빨강으로 알린다
            late = True
            print("이미지 의견의 수나 둘 때가 지난 이미지를 못 지움(서비스 계정의 지우기 권한, 워크플로의 contents: write 가 있는지)")
    if not a.dry_run:  # 목록은 덤이다: 못 적어도 옮기기와 지우기의 결과(초록, 빨강)는 그대로 둔다. 기록에는 수만
        try:
            box = inbox(gh, repo)
            play = AuthorizedSession(google.auth.default(scopes=REVIEWS_SCOPES)[0])  # Firestore 의 토큰과 따로
            stars = stores(session, requests.Session(), project, play=play)  # 스토어에는 GitHub 토큰이 없는 새 연결로
            ok = put_inbox(session, box, project, stars=stars)
        except Exception:  # noqa: BLE001
            box, stars, ok = None, {}, False
        print(f"관리자 화면 목록: 열린 의견 {box['open']}개, {counted(stars, dt.datetime.now(KST))}" if ok
              else "관리자 화면 목록을 못 적음(서비스 계정 역할에 datastore.entities.create, update 가 있는지)")
    return 1 if n["failed"] or late else 0


if __name__ == "__main__":
    sys.exit(main())
