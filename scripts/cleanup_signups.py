"""가입 도중 남은 로그인 계정 지우기(백엔드 update163, 법무 12/1 '늦어도 5일 안에', 사용자 12/1 'GitHub Actions').

가입 때만 동의(web/js/account.js 의 가입 단계)에서는 Google 로그인을 하면 인증 계정이 먼저 생긴다. 가입하기를 누르면 서버에 users/{uid} 가 생기고,
취소나 떠나기는 그 자리에서 계정을 지운다. 그래도 가입 도중 앱이 꺼지거나 지워지면 인증 계정만 남는다(개인정보 보호법 제21조 '지체 없이' 파기).
이 스크립트는 그런 계정을 지운다: 가입 단계가 나간 뒤(SINCE, 한국 날짜) 만들어졌고, 만든 지와 마지막 로그인이 모두 하루가 지났고,
서버 자료(users/{uid}, profiles/{uid})가 없는 인증 계정. 하루 한 번 돌아서 늦어도 이틀 안에 지운다.
기록에는 수만 남긴다(메일과 uid 는 찍지 않는다). --dry-run 은 지우지 않고 셈만 한다.
받는 것은 줄인다(법무 12/2): 계정 목록은 uid 와 만든 때, 마지막 로그인 때만(Identity Toolkit accounts:batchGet 의 fields. Admin SDK list_users 는 메일, 이름,
사진 주소까지 받아서 쓰지 않는다), 서버 자료는 있는지만(get_all 의 field_paths=[], 내용은 받지 않는다). 지우기는 Admin SDK delete_users(uid 만 보낸다).
이 작업은 GitHub 실행기(미국)에서 돌아서 처리방침 그다음 판에 GitHub Actions 줄이 들어간 뒤, 그 판 시행일을 SINCE 에 넣는다(법무 12/2).

돌리는 곳: .github/workflows/cleanup-signups.yml(하루 한 번 03:30). Google Cloud 에는 키 파일 없이 들어간다(Workload Identity Federation).
한 번만 할 설정(사용자, 또는 사용자가 하나씩 허락하면 백엔드가 크롬으로):
  1. Google Cloud 콘솔, Firebase 프로젝트 > IAM 및 관리자 > 역할 > 역할 만들기: 이름 ttw-signup-cleanup(ID 는 하이픈을 못 써서 ttw_signup_cleanup), 권한 셋 firebaseauth.users.get(accounts:batchGet),
     firebaseauth.users.delete(delete_users), datastore.entities.get(get_all). 이 작업이 쓰는 것만 묶은 맞춤 역할이다(법무 12/3: 'Firebase Authentication 관리자'와
     'Cloud Datastore 뷰어'는 쓰는 것보다 넓다, update172). 서비스 계정 > 만들기: 이름 ttw-signup-cleanup, 역할은 이 맞춤 역할 하나. 키는 만들지 않는다.
  2. IAM 및 관리자 > 워크로드 아이덴티티 제휴 > 풀 만들기: 풀 github, 제공업체 OpenID Connect github(발급자 https://token.actions.githubusercontent.com,
     속성 매핑 google.subject=assertion.sub · attribute.repository=assertion.repository, 속성 조건
     assertion.repository in ['archi142857/tt-wizard', 'archi142857/tt-wizard-feedback']: 의견 옮기기의 비공개 저장소도 같은 풀을 쓴다(update176, scripts/feedback_mover.py).
  3. 1의 서비스 계정 > 권한 > 액세스 권한 부여: 주 구성원
     principalSet://iam.googleapis.com/projects/<프로젝트 번호>/locations/global/workloadIdentityPools/github/attribute.repository/archi142857/tt-wizard,
     역할 '워크로드 아이덴티티 사용자'(roles/iam.workloadIdentityUser). 'IAM Service Account Credentials API' 를 켠다.
  4. GitHub 저장소 Settings > Secrets and variables > Actions > Variables(비밀값이 아니라 이름): GCP_WIF_PROVIDER =
     projects/<프로젝트 번호>/locations/global/workloadIdentityPools/github/providers/github, GCP_CLEANUP_SA = 1의 서비스 계정 메일.
     둘이 없으면 워크플로는 건너뛴다. SINCE 가 None 이면(가입 단계가 아직 안 나감) 스크립트가 아무것도 지우지 않는다.
쓰는 것: firebase-admin(Apache-2.0, 워크플로에서만 설치. google-auth 와 requests 도 같이 깔린다. 레포 시험은 가짜로 돌린다).
"""

from __future__ import annotations

import argparse
import datetime as dt
import os
import sys

SINCE: str | None = "2026-12-10"  # update173: 처리방침 그다음 판 시행일(12/3 에 올림). 가입 화면도 그날 켠다(프론트엔드). 가입 단계(account.js useSignUp)를 켠 웹 묶음이 나간 날('YYYY-MM-DD', 한국 날짜). 그 전에 만든 계정은 옛 흐름(로그인 때 동의)이라 지우지 않는다
DAY_MS = 24 * 60 * 60 * 1000
KST = dt.timezone(dt.timedelta(hours=9))


def since_ms(day: str | None) -> int | None:
    """'YYYY-MM-DD'(한국 날짜 0시) → 밀리초. None 이면 None"""
    if not day:
        return None
    return int(dt.datetime.strptime(day, "%Y-%m-%d").replace(tzinfo=KST).timestamp() * 1000)


ACCOUNTS_URL = "https://identitytoolkit.googleapis.com/v1/projects/{project}/accounts:batchGet"
ACCOUNT_FIELDS = "users(localId,createdAt,lastLoginAt),nextPageToken"  # 메일, 이름, 사진 주소는 받지 않는다(법무 12/2 ②)
SCOPES = ["https://www.googleapis.com/auth/cloud-platform"]


def accounts(session, project: str, page: int = 1000):
    """계정마다 (uid, 만든 때 ms, 마지막 로그인 ms). 마지막 로그인이 없으면 만든 때. session 은 google-auth AuthorizedSession(가짜도 된다)"""
    token = None
    while True:
        params = {"maxResults": page, "fields": ACCOUNT_FIELDS}
        if token:
            params["nextPageToken"] = token
        r = session.get(ACCOUNTS_URL.format(project=project), params=params, timeout=30)
        r.raise_for_status()
        body = r.json() or {}
        for u in body.get("users") or []:
            made = int(u.get("createdAt") or 0)
            yield u["localId"], made, int(u.get("lastLoginAt") or made)
        token = body.get("nextPageToken")
        if not token:
            return


def candidates(users, now_ms: int, since: int) -> list[str]:
    """지울 후보(서버 자료는 아직 안 봄): since 뒤에 만들었고, 만든 지·마지막 로그인이 하루 넘은 계정의 uid. users = [(uid, 만든 때, 마지막 로그인)]"""
    return [uid for uid, made, last in users if made >= since and now_ms - made >= DAY_MS and now_ms - (last or made) >= DAY_MS]


def without_data(db, uids: list[str], chunk: int = 100) -> list[str]:
    """서버 자료(users/{uid}, profiles/{uid})가 하나도 없는 uid 만. 있는지만 본다(field_paths=[]: 문서 내용은 받지 않는다, 법무 12/2 ①)"""
    out = []
    for i in range(0, len(uids), chunk):
        part = uids[i:i + chunk]
        refs = [db.collection(c).document(u) for u in part for c in ("users", "profiles")]
        have = {s.reference.id for s in db.get_all(refs, field_paths=[]) if s.exists}
        out += [u for u in part if u not in have]
    return out


def run(users, delete, db, now_ms: int, since: int | None, dry_run: bool = False) -> dict:
    """{'checked': 본 계정 수, 'candidates': 후보, 'deleted': 지운 수, 'failed': 못 지운 수}. users = [(uid, 만든 때, 마지막 로그인)],
    delete(uids) → (지운 수, 못 지운 수)"""
    if since is None:
        return {"checked": 0, "candidates": 0, "deleted": 0, "failed": 0, "skipped": True}
    users = list(users)
    pick = without_data(db, candidates(users, now_ms, since))
    deleted = failed = 0
    if pick and not dry_run:
        for i in range(0, len(pick), 1000):  # delete_users 는 한 번에 1000개까지
            ok, bad = delete(pick[i:i + 1000])
            deleted += ok
            failed += bad
    return {"checked": len(users), "candidates": len(pick), "deleted": deleted, "failed": failed, "skipped": False}


def main(argv: list[str] | None = None, *, users=None, delete=None, db=None, now_ms: int | None = None) -> int:
    ap = argparse.ArgumentParser(description="가입 도중 남은 로그인 계정 지우기(update163)")
    ap.add_argument("--project", default=os.environ.get("GOOGLE_CLOUD_PROJECT") or os.environ.get("GCLOUD_PROJECT"),
                    help="Firebase 프로젝트 ID(워크플로의 Google 로그인이 넣는다)")
    ap.add_argument("--since", default=SINCE, help="가입 단계가 나간 날 YYYY-MM-DD(기본 SINCE)")
    ap.add_argument("--dry-run", action="store_true", help="지우지 않고 셈만")
    args = ap.parse_args(argv)
    since = since_ms(args.since)
    if since is None:
        print("가입 단계가 아직 나가지 않았다(SINCE 없음): 건너뜀")
        return 0
    if users is None or delete is None or db is None:  # 워크플로: Workload Identity Federation 이 넣은 기본 자격으로
        import firebase_admin
        import google.auth
        from google.auth.transport.requests import AuthorizedSession
        from firebase_admin import auth as fauth, firestore
        if not args.project:
            sys.exit("Firebase 프로젝트 ID 가 없다(--project 또는 GOOGLE_CLOUD_PROJECT)")
        firebase_admin.initialize_app(options={"projectId": args.project})
        creds, _ = google.auth.default(scopes=SCOPES)
        users = accounts(AuthorizedSession(creds), args.project)

        def delete(uids):
            r = fauth.delete_users(uids)
            return r.success_count, r.failure_count

        db = firestore.client()
    now = now_ms if now_ms is not None else int(dt.datetime.now(dt.timezone.utc).timestamp() * 1000)
    r = run(users, delete, db, now, since, args.dry_run)
    print(f"계정 {r['checked']}개를 보고 가입 도중 남은 계정 {r['candidates']}개" + (" (지우지 않음)" if args.dry_run else f"를 지웠다(못 지움 {r['failed']})"))
    return 1 if r["failed"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
