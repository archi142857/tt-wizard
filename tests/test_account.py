"""로그인·기기 간 동기화·친구 시간표(update110): 순수 함수(web/js/sync.js, node), Firebase 연결 모듈(web/js/account.js)의 꼴,
Firestore 규칙(firebase/firestore.rules)의 지킴, 배포 때 Firebase 설정을 채우는 길(export_web, GitHub 변수).
"""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import export_web as ew  # noqa: E402


@pytest.fixture(scope="module")
def r():
    if shutil.which("node") is None:
        pytest.skip("node 없음")
    run = subprocess.run(["node", str(ROOT / "tests" / "sync_runner.mjs")], capture_output=True, text=True, encoding="utf-8", check=True)
    return json.loads(run.stdout)


def test_nick_and_handle(r):
    assert r["nick"] == ["short", None, "banned", None, "long", "banned", "chars", None]
    assert r["handle"] == [{"nick": "영표", "tag": "0420"}, {"nick": "TT Wizard", "tag": "0042"}, None, None]
    assert r["key"] == "ttwizard#0042"


def test_account_numbers(r):
    """계정 번호(사용자 11/17 '계정마다 고유 번호 부여하고'): 숫자 여섯 자리(11/18 '0도 처음에 쓸 수 있게'), 닉네임을 바꿔도 그대로. 친구는 지금 닉네임#번호로만 찾는다
    (사용자 11/17 법무 채팅 '닉네임 + 번호로 친구추가 되게 하고, 현재 닉네임과 다르면 초대 발송이 안되는 걸로', update138). 번호만은 읽지 않는다"""
    assert r["number"] == [{"nick": "영표", "tag": "482193"}, None, None, None, None, {"nick": "영표", "tag": "012345"}, None, {"nick": "영표", "tag": "482193"}]
    assert r["numberKey"] == ["영표#482193", "tt_wizard#482193", "다른이름#482193"]
    assert r["random"] == ["000000", "999999", "500000"]
    assert r["isNumber"] == [True, True, True, True, False, False, False, True]


def test_server_copy_drops_instructor_and_home(r):
    """서버에는 교수 이름·출발 지점을 올리지 않고(설계안 5절), 받을 때 기기 값을 이어 쓴다. 메모는 내 사본에만 남는다"""
    s = r["server"]
    assert "from" not in s and all("instructor" not in it for it in s["items"]) and s["primary"] is True
    assert s["items"][0]["base"] == [{"day": 0, "start": 540, "end": 615, "building": "83", "room": "201"}]  # Firestore 는 배열 안 배열을 못 둔다
    assert r["back"]["items"][0]["base"] == [[0, 540, 615, "83", "201"]]
    assert s["items"][1]["memo"] == "회비"
    b = r["back"]
    assert b["from"] == {"home": "919", "mode": "slope"} and b["items"][0]["instructor"] == "김교수"


def test_merge(r):
    first = r["first"]
    a, b = first["local"]["2026-2"]
    assert (a["id"], b["id"], b["title"]) == ("t1", "t2", "시간표 1 (2)")  # 같은 이름이면 '(2)'
    assert "primary" not in a and b["primary"] is True  # 학기마다 대표 하나: 늦게 고친 쪽
    assert [u["id"] for u in first["upload"]] == ["t1"] and sorted(first["known"]) == ["t1", "t2"]
    assert r["deleted"]["upload"] == [{"id": "t3", "sem": "2026-2", "deleted": True, "updated": "2026-11-14T03:00:00.000Z"}]
    assert [t["id"] for t in r["gone"]["local"]["2026-2"]] == ["t1"] and r["gone"]["upload"] == []
    assert [u["id"] for u in r["revived"]["upload"]] == ["t4"] and r["revived"]["local"] == {}
    t = r["newer"]["local"]["2026-2"][0]
    assert t["title"] == "고친 이름" and t["from"]["home"] == "919" and t["items"][0]["instructor"] == "김교수" and r["newer"]["upload"] == []
    assert r["named"] == [["시간표 1 (2)", "물리 (1)", "시간표 1"], ["시간표 1", "시간표 1 (2)", "물리 (1)", "시간표 1 (3)"]]  # 다른 기기의 이름은 그대로, 겹칠 때만 번호


def test_share_is_a_term_setting(r):
    """'친구에게 보이기'는 학기의 값이다(디자인 188판 '사용자가 다시 켤 때까지 꺼져 있다', update179): 대표를 바꾸거나 지워도, 하나뿐인 것을 지우고 새로 만들어도,
    다른 기기와 합쳐도 이어받는다. 다시 켜면 꺼진 것만 보던 기기도 따라 켜진다. [친구에게 보이나, 기기 1, 기기 2, 더 주고받을 것이 없나]"""
    s = r["share"]
    assert s["primary"] == [False, "시간표 1, 시간표 2*-", "시간표 1, 시간표 2*-", True]
    assert s["deleted"] == [False, "시간표 2*-", "시간표 2*-", True]
    assert s["last"] == [False, "시간표 1*-", "시간표 1*-", True]
    assert s["on"] == [True, "시간표 1, 시간표 2*+", "시간표 1, 시간표 2*+", True]
    assert s["onLast"] == [True, "시간표 1*+", "시간표 1*+", True]
    assert s["oldApp"] == [True, "시간표 1*+", "시간표 1*+", True]
    assert s["left"] == [False, "시간표 1, 시간표 2*-", "시간표 1, 시간표 2*-", True]  # 이미 다시 보이던 학기도 꺼진다
    # 내용과 따로 합친다: 끈 것을 모르는 기기가 같은 시간표를 늦게 고쳐도 꺼져 있고(고친 내용은 남는다), 켠 것도 마찬가지다
    assert s["stale"] == s["late"] == [False, "고침*-", "고침*-", True]
    assert s["moved"] == [False, "고침*-, 시간표 2", "고침*-, 시간표 2", True]  # 대표는 늦게 고친 쪽이고 값은 그대로 따라간다
    assert s["onStale"] == [True, "고침*+", "고침*+", True]
    assert s["copy"] is None


def test_first_sync_keeps_the_account(r):
    """이 계정과 처음 맞추는 기기(로그인 전에 하나 넣어 본 새 폰): 계정의 대표와 이름은 그대로, 이 기기 것은 '(2)'로 더한다(디자인 12/14, update179)"""
    kept, empty, later = r["share"]["first"]
    assert kept == [[["new", "시간표 1 (2)", False], ["acc", "시간표 1", True]], [["new", "시간표 1 (2)", False]]]
    assert empty[0] == [["new", "시간표 1 (2)", True], ["acc", "시간표 1", False]]  # 계정의 대표에 든 것이 없으면 늦게 고친 쪽
    assert later == [[["new", "시간표 1", True], ["acc", "시간표 1 (2)", False]], [["new", "시간표 1", True]]]  # 맞춰 온 기기는 늦게 고친 쪽
    js = (ROOT / "web" / "js" / "account.js").read_text(encoding="utf-8")
    assert "undefined, { first: !known, last })" in js
    # 빈 시간표를 대표로 정한 계정(update188, QA 12/15): 전 대표의 서버 문서에도 primary 가 남아 있지만(둘 다) 새 기기에서도 나중에 정한 쪽이 대표다
    alone, older, newer = r["share"]["emptyMain"]
    assert alone == [2, "시간표 1, 빈 것*", "시간표 1, 빈 것*"]
    assert older == [2, "시간표 1, 빈 것*, 새 폰", "새 폰, 시간표 1, 빈 것*"]
    assert newer == [3, "시간표 1, 빈 것, 새 폰*", "새 폰*, 시간표 1, 빈 것"]  # 계정의 대표가 비어 있으면 늦게 고친 쪽


def test_undo_after_sync(r):
    """지운 것을 맞춘 뒤에 되돌려도 남는다(전에는 다음에 맞출 때 다시 사라졌다, update179). 다른 기기에서 지운 것은 그대로 지운다"""
    back, gone = r["share"]["undo"]
    assert back == ["시간표 1*, 시간표 2", "시간표 1*, 시간표 2"] and gone == ["시간표 1*", "시간표 1*"]


def test_friend_copy(r):
    """친구에게: 대표 시간표의 강좌(정한 시간·강의실)와 직접 넣은 일정의 제목·시간만. 메모·일정 장소·보이기 끈 시간표는 안 보인다.
    숨긴 항목은 시간만(이름·과목 번호·강의실·색 없이, 친구 화면의 회색 칸. 디자인 130판, update112)"""
    assert r["items"] == [{"course": "881.007", "no": "001", "name": "881.007 과목", "color": 2,
                           "meetings": [{"day": 1, "start": 600, "end": 675, "building": "25", "room": "102"}]},
                          {"hidden": True, "meetings": [{"day": 0, "start": 540, "end": 615}]},
                          {"title": "알바", "meetings": [{"day": 4, "start": 1080, "end": 1200, "building": "", "room": ""}]}]
    assert r["copies"]["2027-1"] is None and r["copies"]["2026-W"] is None
    # 친구 화면이 쓰는 것만 올린다: 시간표 이름(대표. update157, 법무 11/28)과 고친 때(updated. update181, 법무 12/15)는 없다, 메모도
    assert set(r["copies"]["2026-2"]) == {"sem", "items"} and "대표" not in json.dumps(r["copies"], ensure_ascii=False)
    assert "memo" not in json.dumps(r["copies"], ensure_ascii=False)
    assert r["looks"] == ["xmas", "dark", None, None, None] and "look" not in r["copies"]["2026-2"]  # 친구 사본의 테마(update141)
    # 친구 시간표 학기 차례(update142, 사용자 11/20 '이거 순서 왜 이럼'): 새 학기가 앞, 글자 차례가 아니다(2026-S 가 2026-2 앞에 오지 않는다)
    assert r["semOrder"] == [8104, 8105, 8106, 8107, 8103, -1, -1, -1]
    assert r["friendOrder"] == ["2027-1", "2026-W", "2026-2", "2026-S", "2026-1", "2025-W", "x"]
    acc = (ROOT / "web" / "js" / "account.js").read_text(encoding="utf-8")
    assert ".sort(newerSemFirst)" in acc and "String(b.sem).localeCompare(String(a.sem))" not in acc


def test_account_module_surface():
    js = (ROOT / "web" / "js" / "account.js").read_text(encoding="utf-8")
    # 앱 안 로그인(update111): 앱 플러그인이 없으면 APP_LOGIN, 폰 계정 오류는 NO_ACCOUNT 로. 이미 보낸 요청은 다시 쓰지 않는다(규칙이 막는다)
    assert 'throw err("APP_LOGIN")' in js and '"NO_ACCOUNT"' in js and "NOT_FRIEND" in js
    assert 'const mine = await readDoc(F, F.doc(db, "requests", reqId(uid, other)));' in js
    # 읽는 일은 서버에서만(update194, QA 12/15): SDK 의 getDocs 는 서버에 안 닿으면 오류 없이 빈 목록을 줘서 붙인 이름을 지우고 시간표를 덮어썼다
    core = (ROOT / "web" / "js" / "admin-core.js").read_text(encoding="utf-8")
    assert not re.search(r"\bF\.getDocs?\(", js + core) and js.count("F.getDocFromServer(") == js.count("F.getDocsFromServer(") == 1
    assert 'throw err("ALREADY", { uid: other })' in js and "[신고] 닉네임 " in js  # 디자인 130판(update112)
    # 번호 바꾸기 부탁 메일 본문 두 줄(법무 11/17 ③), 옛 번호·지운 계정의 번호는 지우지 않고 '안 씀'으로(법무 11/17 ⓓ)
    assert "바꾸고 싶은 번호(여섯 자리):" in js and "&body=${encodeURIComponent(TAG_MAIL_BODY)}" in js
    assert 'last.set(F.doc(db, "numbers", p.tag), { retired: true })' in js
    # 지운 계정의 열쇠(닉네임이 든 이름)는 '안 씀'으로 남기지 않고 지우고, 하루 요청 수도 지운다(법무 11/17, update138)
    assert 'last.delete(F.doc(db, "handles", key))' in js and '"handles", oldKey), { retired: true }' not in js
    assert 'last.delete(F.doc(db, "limits", uid))' in js
    # 하루 요청 수는 없앴다(update138 에 넣었다가 사용자 11/17 22:54, update139). 신고 까닭 네 가지(법무 11/17)
    req_fn = js.split("export async function request(")[1].split("\nexport ")[0]  # 친구 요청에는 하루 한도가 없다(LIMIT 은 의견 보내기의 한 시간 칸, update176)
    assert "REQUEST_DAY_LIMIT" not in js and '"LIMIT"' not in req_fn and 'F.doc(db, "limits"' not in js.replace('last.delete(F.doc(db, "limits", uid))', "")
    assert 'export const REPORT_REASONS = ["nick", "impersonation", "stranger", "other"];' in js and ".slice(0, 200)" in js
    for name in ("available", "ready", "onUser", "signIn", "signOut", "deleteAccount", "sync", "profile", "setNick", "friends",
                 "find", "request", "accept", "decline", "cancel", "unfriend", "block", "unblock", "friendTimetables", "friendNews", "inviteLink", "reportLink",
                 "tagLink", "isAdmin", "firestore", "report", "syncStatus", "onSyncStatus", "forget",
                 "useSignUp", "signUpPending", "finishSignUp", "cancelSignUp",  # 가입 단계(update163)
                 "setFriendName",  # 친구 이름(update166)
                 "openInvite", "closeInvite", "invitation", "seenJoined",  # 친구 초대 링크(update278)
                 "gradSyncChoice", "setGradSync"):  # 졸업 요건 자료를 맞출지(update169)
        assert re.search(rf"export (?:async function|function|const) {name}\b", js), name
    # 관리자 일은 웹에만 있는 admin-core.js 로 옮겼다(앱 묶음에 들어가지 않게, update140). 로그아웃하면 관리자 시간을 먼저 닫는다
    for name in ("adminSetTag", "listReports", "closeReport", "adminOrphans", "adminCleanOrphans"):
        assert f"export async function {name}" not in js, name
    assert "if (!inApp() && auth.currentUser) await within(LOCK_MS, lockAdmin(auth.currentUser.uid, db, F))" in js
    assert re.search(r'SDK_URL = "https://www\.gstatic\.com/firebasejs/\d+\.\d+\.\d+"', js)  # 판을 고정
    assert 'import FIREBASE from "./firebase-config.js"' in js
    assert (ROOT / "web" / "js" / "firebase-config.js").read_text(encoding="utf-8").rstrip().endswith("export default null;")  # 저장소에는 값이 없다


def test_admin_core_surface():
    """관리자 화면(사용자 11/18): 비밀번호는 기기에서 PBKDF2 로 섞은 값만 서버에 두고, 잠금 풀기는 sha256(h|끝나는 때|차례) 증명. 코드에 비밀번호·섞은 값이 없다"""
    core = (ROOT / "web" / "js" / "admin-core.js").read_text(encoding="utf-8")
    ui = (ROOT / "web" / "js" / "admin.js").read_text(encoding="utf-8")
    for name in ("state", "setPassword", "unlock", "lock", "reconnect", "changePassword", "retag", "reports", "closeReport", "orphans", "cleanOrphans",
                 "admins", "addAdmin", "removeAdmin", "resetPassword", "membersOpen", "members", "logs", "endSession", "deviceName",  # 명단과 기록(update195)
                 "reportsOf", "findMembers", "chores", "feedbackUse",  # 대시보드(update204)
                 "restrict", "free", "member",  # 이용 제한(update216), 신고 줄에서 회원 고르기(update218)
                 "cleanInvites"):  # 기한이 지난 초대 링크(update278)
        assert re.search(rf"export (?:async function|function|const) {name}\b", core), name
    assert 'name: "PBKDF2", hash: "SHA-256", salt: enc.encode(`ttw-admin:${uid}`), iterations: ROUNDS' in core and "const ROUNDS = 210000;" in core
    assert "const proof = await sha256(`${h}|${until}|${n}`);" in core
    assert "export const SESSION_MINUTES = 30;" in core and "export const MIN_PASSWORD = 10;" in core
    assert not re.search(r"[0-9a-f]{64}", core + ui)  # 섞은 값이나 비밀번호를 코드에 두지 않는다
    assert 'import("./admin-core.js")' in ui and 'id: "admin-sheet"' in ui and '"관리자 화면"' in ui
    app = (ROOT / "web" / "js" / "app.js").read_text(encoding="utf-8")
    assert 'adminMod = adminMod || await import("./admin.js");' in app
    # 웹에서 관리자 문서가 있는 계정만. 카드는 로그아웃 글(#account-foot) 아래 따로 둔 자리(디자인 156판 ㉢, update142)
    assert 'const admin = !!u && !IN_APP && acctAdmin, slot = acctAdminSlot();' in app
    assert 'slot.replaceChildren(...(admin ? [card(h("button", { type: "button", class: "info-row", "data-acct": "admin"' in app
    assert '$("account-foot").after(el);' in app and 'el.addEventListener("click", onAcctClick);' in app
    css = (ROOT / "web" / "style.css").read_text(encoding="utf-8")
    assert ".acct-admin { margin-top: var(--space-5); }" in css
    # 개발자 메뉴는 열린 관리자 화면에서만 연다. 시간표에 과목 하나 + 동선 확인하기로 열던 옛 길(개발자 루트)은 없앴다(사용자 11/18)
    assert "DEV_KEY" not in app and "devKey" not in app and "806.508A" not in app and 'import("./dev.js")' not in app
    assert '$("route-run").addEventListener("click", () => routeTt(curTt()));' in app
    # 지금은 열린 판의 네 번째 탭이고, 그 탭을 처음 열 때 받는다(update214)
    assert ui.count('import("./dev.js")') == 1 and ui.index('pane("dev")') > ui.index("function paint() {") and 'if (k === "dev") { if (mine.dev) mine.dev.measure(); else loadDev(); }' in ui
    # 넓은 화면 과목 추가 둘러보기 선택칸: 전체 과목 → 남은 요건 과목 → 교양 전체 → 학과(사용자 11/20)
    assert 'all = sel.querySelector(`option[value="${ALL_COURSES}"]`);' in app and "if (all) all.after(opt); else sel.prepend(opt);" in app


def test_admin_log_and_members():
    """관리자 기록과 회원 명단(update195, 사용자 12/15 '현재 회원 명단이라던가', 법무 12/15). 에뮬레이터 시험은 rules_test.mjs, account_e2e.mjs"""
    rules = (ROOT / "firebase" / "firestore.rules").read_text(encoding="utf-8")
    core = (ROOT / "web" / "js" / "admin-core.js").read_text(encoding="utf-8")
    ui = (ROOT / "web" / "js" / "admin.js").read_text(encoding="utf-8")
    # 명단을 여는 날: 규칙(한국 0시)과 화면이 같은 날이고, 그날 시행하는 처리방침 판이 있다
    y, m, d = re.search(r"function membersOpen\(\) \{\s*return request\.time >= timestamp\.date\((\d+), (\d+), (\d+)\) - duration\.value\(9, 'h'\);", rules).groups()
    day = re.search(r'export const MEMBERS_FROM = "(\d{4}-\d{2}-\d{2})";', core).group(1)
    assert day == f"{int(y):04d}-{int(m):02d}-{int(d):02d}"
    policy = json.loads((ROOT / "data" / "policy.json").read_text(encoding="utf-8"))
    assert day in [p["next"] for p in [policy, *policy["past"]] if "privacy" in p["docs"]]
    profiles = rules[rules.index("match /profiles/{uid}"):rules.index("// ===== 친구 요청")]
    assert "allow get: if signedIn();\n      allow list: if isAdmin() && membersOpen();" in profiles and "allow read" not in profiles
    assert "if (!membersOpen()) throw err(\"NOT_YET\");" in core
    # 명단에 담는 것은 닉네임, 번호, 학교 계정 표시, 이용 제한(update216)뿐이고(계정 문서 users 는 관리자도 못 읽는다) 파일로 받거나 복사하는 길이 없다
    assert "return { uid: d.id, nick: p.nick, tag: p.tag, school: p.school === true && p.showSchool !== false, limit: limitOf(limits.get(d.id), p.nick) };" in core
    assert core.count("d.data(); return { uid: d.id,") == 1 and "const rows = snap.docs.map((d) => memberOf(d, limits));" in core and "found.set(d.id, memberOf(d, limits));" in core  # 찾기(update204)도 같은 것만 준다
    assert '"users"' not in core and not re.search(r"clipboard|download|Blob\(", core + ui)
    users = rules[rules.index("match /users/{uid}"):rules.index("// ===== 관리자 기록")]
    assert "isAdmin" not in users and "isOwner" not in users
    # 기록: 본인이 남기기만, 주인만 읽고, 아무도 못 고치고 못 지운다
    log = rules[rules.index("match /adminLog/{id}"):rules.index("// ===== 관리자 =====")]
    assert "allow read: if isOwner();" in log and "allow create: if" in log and not re.search(r"allow [^:]*(?:update|delete|write)", log)
    last = rules[rules.index("match /adminLast/{uid}"):rules.index("match /adminLog/{id}")]
    assert not re.search(r"allow [^:]*(?:read|get|list|delete|write)", last)
    # 일의 이름이 세 곳에서 같다: 규칙이 받는 것, 화면이 아는 것, 코드가 남기는 것. 잠긴 동안 남길 수 있는 것은 잠금에 딸린 넷뿐
    locked, opened = [re.findall(r"'(\w+)'", x) for x in re.findall(r"request\.resource\.data\.act in \[(.+?)\]", last, re.S)]
    assert sorted(locked) == ["lock", "open", "password", "try"]
    names = re.search(r"const ACT = \{(.+?)\};", ui, re.S).group(1)
    assert sorted(locked + opened) == sorted(re.findall(r"(\w+): \"", names))
    used = set(re.findall(r'note(?:First)?\((?:b, ctx|tx, ctx|b, \{ uid, db, F \}|ctx), "(\w+)"', core)) | {"remove", "reset"}  # 뒤의 둘은 dropAdmin 이 받는다
    assert 'note(tx, ctx, rename && days ? "both" : rename ? "rename" : "hold", [p.tag, ...keys.map(numberIn)], days, why);' in core  # 이용 제한(update216)
    used |= {"both", "rename", "hold"}
    assert used == set(locked + opened)
    # 관리자의 쓰기는 모두 기록과 한 묶음이다. 혼자 쓰는 것은 잠그기의 마지막 길 하나뿐(기록이 막혀도 잠글 수는 있어야 한다)
    assert core.count("F.setDoc(") == 1 and "return F.setDoc(ref, end);" in core and "F.updateDoc(" not in core and "F.deleteDoc(" not in core
    assert core.count("F.writeBatch(") == core.count("note(b, ") - 1  # 묶음마다 기록 하나(하나 빼는 것은 note 함수 머리)
    assert "(locks() || (unlocks() && logged(['open'])))" in rules
    assert "const CLEAN_STEP = 6;" in core  # 묶음 하나에서 규칙이 볼 수 있는 다른 문서는 20개까지: 정리 하나에 둘, 기록에 다섯
    # 목록을 보는 일은 세고, 남기고, 읽는 차례. 찾기에서는 무엇을 찾았는지 적지 않고, 한 사람이 받은 신고는 그 사람 번호를 적는다(법무 12/16, update204)
    for fn, line in (("export async function members(", 'await noteFirst(ctx, "members", "all", total)'), ("export async function findMembers(", 'await noteFirst(ctx, "members", "", sum)'),
                     ("async function readReports(", 'await noteFirst(ctx, "reports", who, n)'), ("export async function orphans(", 'await noteFirst(ctx, "orphans", "all", ')):
        body = core.split(fn)[1].split("\n}")[0]
        assert 0 < body.index("countOf(F, ") < body.index(line) < body.index("readDocs(F, "), fn
    one = core.split("export async function member(")[1].split("\n}")[0]  # 회원 하나(update218): 셀 것이 없으니 남기고 읽는다
    assert 'if (!membersOpen()) throw err("NOT_YET");' in one and 0 < one.index('await noteFirst(ctx, "members", "", 1)') < one.index("readDoc(F, ")
    assert core.count("return readReports(ctx, ") == 2 and 'F.where("target", "==", String(uid))), String(tag));' in core and ' : F.query(col, F.where("state", "==", "open")), "all");' in core
    # 화면: 시트를 닫거나 잠그면 명단이 사라지고, 잠그지 못했으면 잠갔다고 하지 않는다
    shut = ui[ui.index('sheet.addEventListener("close", () => {'):].split("\n  });")[0]
    assert [l.split(";")[0].strip() for l in shut.splitlines()[1:]] == ["if (trip || sheet.open) return", "turn += 1", "plain()"]  # trip: 시험을 보러 닫은 것(update214)
    plain = ui[ui.index("function plain(...kids) {"):].split("\n}")[0]
    assert all(x in plain for x in ("board.top.remove();", "board.main.remove();", "board = null;", "if (board.dev) board.dev.drop();"))
    lock = ui[ui.index("async function lockNow()"):].split("\n}")[0]
    assert lock.index("await core.lock();") < lock.index("`잠그지 못했어요. ") < lock.index("return;\n  }\n") < lock.index('await enter("잠갔어요")')
    # 로그아웃하면서 잠그는 것도 기록에 남는다
    acc = (ROOT / "web" / "js" / "account.js").read_text(encoding="utf-8")
    assert 'if (core) await core.endSession({ uid, db, F }, d.n);' in acc
    # 규칙 시험은 관리자 코드가 바뀔 때도, main 에 합치기 전 브랜치에서도 돈다
    flow = (ROOT / ".github" / "workflows" / "firebase.yml").read_text(encoding="utf-8")
    assert '"web/js/admin-core.js"' in flow and 'branches: [main, "backend-*"]' in flow


def test_admin_board():
    """관리자 화면의 대시보드(update204, 사용자 12/15 '거의 화면 크기 만큼의 팝업 … 대시보드의 형태로', 12/16 그림을 보고 '이대로'): 꼴과 글은 디자인 202판과 207~209판"""
    ui = (ROOT / "web" / "js" / "admin.js").read_text(encoding="utf-8")
    code = "\n".join(l for l in ui.splitlines() if not l.lstrip().startswith(("//", "*", "/**")))
    assert not re.search(r"처리(?!방침)|→|님", code)  # 화면 글 규칙: '처리' 대신 '끝내기', '→' 대신 '…으로 바꿨어요'
    for text in ('"지금 볼 것"', '"지금 볼 것이 없어요"', '"확인하는 중"', '`닉네임 신고 ${comma(n)}건`', '`${j.name} 실패`', '"편람 갱신한 지 하루 넘음"', '`지운 계정이 남긴 것 ${left}개`',
                 '"남은 번호와 열쇠 찾은 지 5일 넘음"', '`콘솔에서 지울 관리자 기록 ${comma(c.old)}개`', '"자동 작업 결과 모름"', '"닉네임을 정한 회원"', '"닉네임이나 번호로 찾기"',
                 'NOT_YET: "명단은 12월 24일부터 볼 수 있어요"', '"받은 신고가 없어요"', '"끝낸 신고도 보기"', '"남은 신고만 보기"', '"끝내기"', '`끝냈어요 · 남은 신고 ${comma(left)}건`',
                 '"남은 신고가 없어요"', '"끝내지 못했어요"', '"열린 이슈가 없어요"', '`이번 한 시간에 ${comma(use.n)}개 받음(${use.max}개까지)`', '"열린 의견이 없어요"', '"열린 의견은 주인 계정에만 나와요"', '"열린 의견은 자동 작업이 목록을 만들면 나와요"', 'OFFLINE: "인터넷에 연결되면 다시 해 주세요"', '"결과 모름"', '"main(배포 전)"', '"배포 시각 모름"', '"1년 동안 보관해요"',
                 '`최근 30일에 강의실이 바뀐 분반 ${comma(t.rooms)}개`', '"최근 30일에 바뀐 강의실 없음"', '"개인정보 처리방침"', '"다음 버전 없음"', '"GitHub에서 불러오지 못했어요"', '"다시 시도"',
                 '"이전 버전 앱으로 계정을 지우면 남아요. 5일 안에 한 번씩 찾아 정리해 주세요"', '"명단에서 회원을 고르면 나와요"', '"검색 결과가 없어요"', '"닉네임을 정한 회원이 없어요"', '"개발자 메뉴를 불러오지 못했어요"',
                 '`${handleOf(r)}${ro(r.tag)} 바꿨어요`', '`관리자로 더했어요 · ${handleOf(r)}`', '"더한 사람은 처음 들어올 때 자기 비밀번호를 정해요"', "잊으면 주인이 처음으로 돌려야 해요`",
                 '"잠갔어요"', 'LOCKED: "잠겼어요. 비밀번호를 다시 넣어 주세요"', '`신고 당시 ${r.handle}`', '`결과 ${comma(n)}명`', '"연결되면 다시 해 주세요"', '"이미 그 번호예요"'):
        assert text in ui, text
    for text in ("자료", "의견", "명단", "신고", "기록", "관리자 목록"):  # 못 한 일을 알릴 때는 무엇을 못 했는지 적는다(라이팅 12/17)
        assert re.search(rf'text: "{text}[을를] 불러오지 못했어요"', ui), text
    assert '"하지 못했어요"' not in ui and '"불러오지 못했어요"' not in ui
    assert "showSnackbar" not in code  # 스낵바는 시트 뒤에 가린다: 결과는 누른 카드의 맨 아래 한 줄로
    assert 'h("p", { class: "error-line", id: "adm-gate-err", hidden: true })' in ui and 'b.setAttribute("aria-busy", "true")' in ui and 'if (text) tell("status", text);' in ui
    # 열린 판은 같은 시트에 .is-board 를 달고, 작은 시트의 머리는 떼어 내지 않고 숨긴다(app.js 가 끌고 재는 일을 그 머리에 묶어 둔다)
    assert 'sheet.classList.add("is-board");' in ui and "small.hidden = body.hidden = true;" in ui and "dialog.sheet.adm-sheet.is-board { width: 100%;" in ui
    assert ".adm-msg:empty { display: none; }" in ui and ".adm-sheet .error-line {" in ui
    # 주인이 아닌 관리자에게는 기록과 관리자 카드가 없다(서버도 막는다). 기록은 명단과 신고를 본 기록이 남은 다음에 읽는다
    assert 'pane("admin", owner ? col(" is-2 adm-wide", card("logs",' in ui and 'col("", owner ? card("admins",' in ui and 'if (k === "admin" && mine.owner) {' in ui and 'admin: mine.owner ? ["admins"] : []' in ui and ".then(() => (mine.owner && board === mine ? load(\"logs\") : null))" in ui
    # 다 확인하기 전이나 못 확인한 것이 있으면 '지금 볼 것이 없어요'라고 하지 않는다
    assert '(!done ? [spinner(), "확인하는 중"] : sure ? [svg("ok"), "지금 볼 것이 없어요"] : ["지금 볼 것을 확인하지 못했어요"])' in ui
    # 서버의 의견은 관리자도 읽지 않는다: 이번 한 시간의 수만. 공개 저장소의 이슈와 헷갈리지 않게 의견이 앞이고, 다른 칸은 어느 저장소인지 이름에 있다(사용자 12/17)
    core = (ROOT / "web" / "js" / "admin-core.js").read_text(encoding="utf-8")
    assert 'F.doc(db, "feedbackLimit", "all")' in core and '"feedback"' not in core
    assert ui.index('card("feedback", "의견"') < ui.index('card("issues", "공개 저장소 이슈"') and '"공개 이슈"' not in ui


def test_admin_tabs():
    """관리자 화면의 탭 넷(update214, 사용자 12/17 '대시보드는 기본적으로 위아래 스크롤을 자제하고, 필요한 경우에는 탭을 나누는 방식으로, 그니까 한 화면에 다 보이도록', 그림을 보고 '이대로'): 꼴과 글은 디자인 207판"""
    ui, dev, app = [(ROOT / "web" / "js" / f).read_text(encoding="utf-8") for f in ("admin.js", "dev.js", "app.js")]

    def fn(head):
        assert ui.count(head) == 1, head
        return ui[ui.index(head):].split("\n}")[0]
    assert 'const TABS = [["now", "현황"], ["people", "회원"], ["admin", "관리자"], ["dev", "개발자 메뉴"]]' in ui
    paint, tab, keys = fn("function paint() {"), fn("function openTab(k) {"), fn("function tabKeys(e) {")
    assert re.findall(r'pane\("(\w+)"', paint) == ["now", "people", "admin", "dev"]  # 넷을 한 번에 그려 두고 hidden 으로만 바꾼다(고른 회원, 찾는 글, 보던 쪽이 남게)
    assert "p.hidden = p.id !== `adm-p-${k}`" in tab and "replaceChildren" not in tab
    assert not re.search(r"adm-(?:grid|run|grow|scroll|more|mem|jobs|links|two|nums)(?![\w-])|is-scrolled", ui + dev)  # 세로로 이어지던 판의 클래스
    # 여는 것만으로는 명단을 본 기록이 남지 않는다: 명단과 관리자 목록은 그 탭을 처음 열 때 읽고, 화살표로 지나가는 것은 여는 것이 아니다(법무 12/15, 12/16)
    assert 'loadSet(["jobs", "issues", "data", "feedback", "reports"]);' in paint and paint.count("load(") == 0
    assert 'if (k === "people" && !mine.asks.members) { LOAD.members.wait(); load("members"); }' in tab and 'if (!mine.asks.admins) load("admins");' in tab
    assert "all[to].focus();" in keys and "openTab" not in keys
    # 한 번 읽은 사람의 신고는 다시 골라도 다시 읽지 않는다(읽을 때마다 기록이 남는다). 새로고침만 다시 읽는다
    assert "if (!m.got.has(r.uid)) m.got.set(r.uid, leaves(mine, core.reportsOf(r.uid, r.tag))" in ui and ui.count("core.reportsOf(") == 1
    assert ui.count("got.clear()") == 1 and "got.clear()" in fn("async function refresh(b) {")
    # 긴 목록은 카드 안에서 스크롤하지 않고 쪽으로 넘긴다. 위아래로 스크롤하는 곳은 탭의 안과, 글을 자르지 않는 Google Play 리뷰의 목록뿐이다(디자인 262판). 서버에는 다음 쪽이 모자랄 때만 더 묻는다
    assert re.findall(r"^  (\w+): \{ rows:", ui[ui.index("const PAGED = {"):].split("\n};")[0], re.M) == ["members", "logs", "reports", "got"]
    assert "while (board === mine && p.next() && p.rows().length < until) await p.more();" in ui
    css = re.sub(r"/\*.*?\*/", "", ui.split("const CSS = `")[1].split("`;")[0], flags=re.S)
    assert [s.strip() for s in re.findall(r"([^{}]+)\{[^{}]*overflow(?:-y)?: (?:auto|scroll)", css)] == [".adm-main", ".adm-fill > .adm-reviews"]
    # 개발자 메뉴: 시트와 스타일 없이 탭의 안만 그린다. 시험은 대시보드를 떼어 두고 앱 화면에 띄우고, 앱이 끝났다고 알려 주면 되붙인다
    code = "\n".join(l for l in dev.splitlines() if not l.lstrip().startswith("//"))
    assert re.findall(r"^export \w+ (\w+)", dev, re.M) == ["draw"] and not re.search(r"showSnackbar|openSheet|wireSheet|const CSS", code)
    tests = re.findall(r'\["(\w+)", "[^"]+", "(\w*)"\]', dev.split("const TESTS = [")[1].split("];")[0])
    popups = dict(re.findall(r'(\w+): "(\w+)"', re.search(r"const POPUP = \{(.+?)\};", dev).group(1)))
    menu = app[app.index("const devApi = () => ({"):].split("\n});")[0]
    told = re.findall(r"^  (\w+)\(done\) \{", menu, re.M)
    assert len(tests) == 12 and sorted([k for k, icon in tests if icon == "next"]) == sorted([*popups, *told]) and len(told) == 6  # 끝난 때를 아는 길이 시험마다 하나
    assert all(re.search(rf"^  {name}\(opener\) \{{", menu, re.M) for name in popups.values())
    trial, back = fn("function trial("), fn("function back(run) {")
    assert trial.index("main.remove();") < trial.index("sheet.close();") < trial.index("start(opener")  # 떼어 두고 나서 닫는다
    assert "load" not in back and back.index("new Date(st.until).getTime() <= Date.now()") < back.index("sheet.prepend(board.top, board.main);") and "enter(ERR.LOCKED);" in back


def test_admin_feedback():
    """관리자 화면의 열린 의견(update206, update227 사용자 12/21 '이건 뭐 어쩌라는 거임? 둘 다 자동으로 연동 되어있도록 해줘').
    옮기는 작업이 적은 feedbackInbox/open(수, 번호, 종류, 연 때)을 읽고, 토큰은 없다"""
    js, ui, core = [(ROOT / "web" / "js" / f).read_text(encoding="utf-8") for f in ("admin-feedback.js", "admin.js", "admin-core.js")]
    code = "\n".join(l for l in js.splitlines() if not l.lstrip().startswith("//"))
    said = code[code.index("function reviewsOf("):code.index("const storesOf =")]  # Google Play 리뷰의 글만은 여기서 읽는다(update259, test_admin_reviews)
    assert not re.search(r"\.(?:body|user|title|text)\b", code.replace(said, "")) and not re.search(r"fetch\(|sessionStorage|indexedDB|caches\b", code)  # 의견의 제목과 글은 없고 GitHub 에 묻지도 않는다(법무 12/17)
    assert re.findall(r"localStorage\.(\w+)\(", code) == ["removeItem"]  # 12/17~12/21 에 잠가 둔 토큰은 지우기만
    assert not re.search(r"github_pat_|ghp_|NEW_TOKEN|tokenForm|inbox\.(?:list|link)|data-form=\"link\"", js + ui + core)  # 토큰 길은 없다
    # 옮길 때 이름표에서 정한 종류가 화면의 종류와 맞는다
    mover = (ROOT / "scripts" / "feedback_mover.py").read_text(encoding="utf-8")
    kinds = set(re.findall(r'"(\w+)": \("\[[^"]+\]", "[^"]+", "\w+"\)', mover))
    assert set(re.findall(r'"(\w+)"', re.search(r"KINDS = new Set\(\[(.+?)\]\)", js).group(1))) == kinds and len(kinds) == 3
    names = dict(re.findall(r'(\w+): "([^"]+)"', re.search(r"const KIND = \{(.+?)\};", ui).group(1)))
    index = (ROOT / "web" / "index.html").read_text(encoding="utf-8")
    assert set(names) == kinds and names == dict(re.findall(r'name="fb-kind" value="(\w+)"[^>]*>([^<]+)</label>', index))  # 의견 보내기의 종류와 같은 이름(라이팅 12/17)
    assert 'import { rowsOf } from "./admin-feedback.js";' in core and 'F.doc(db, "feedbackInbox", "open")' in core and not re.search(r"\b(?:hold|rekey|drop)\(", core)
    assert "board.owner ? core.feedbackOpen() : {}" in ui  # 주인만(서버 규칙도 주인만 읽게 한다)
    # 옮기는 작업이 몇 시간 밀리면(12/24) 목록의 때를 적는다. 이번 한 시간에 받은 것이 있으면 그 수가 먼저다
    assert "const LIST_OLD = 2 * 3600e3;" in ui and "const old = !use.n && Date.now() - Date.parse(got.at) > LIST_OLD;" in ui and "old ? `${pub.when(got.at)} 기준` : `이번 한 시간에" in ui
    # 줄: 첫 줄은 종류(모르면 '의견'), 둘째 줄은 번호와 연 날. 남이 적은 글이 HTML 로 들어가는 길은 관리자 화면 어디에도 없다
    assert 'rows.slice(0, n).map((x) => rowLink(x.url, KIND[x.kind] || "의견", [`#${x.number}`, pub.day(x.at)].join(" · "), null))' in ui
    for name in ("admin.js", "admin-core.js", "admin-status.js", "admin-feedback.js", "dev.js"):
        assert not re.search(r"innerHTML|outerHTML|insertAdjacentHTML|createContextualFragment|DOMParser|document\.write|setHTML|srcdoc", (ROOT / "web" / "js" / name).read_text(encoding="utf-8")), name
    if shutil.which("node") is None:
        pytest.skip("node 없음")
    script = """import { rowsOf, PAGE } from "URL";
const ts = (s) => ({ toDate: () => new Date(s) });
const full = rowsOf({ open: 5, more: true, at: ts("2026-12-21T14:00:00Z"), rows: [{ n: 17, kind: "bug", at: ts("2026-12-20T03:00:00Z"), title: "x" },
  { n: 15, kind: "other", at: "2026-12-19T03:00:00Z" }, { n: "3", kind: "bug" }, null, { n: 0 }] });
const stores = (play, ios) => rowsOf({ rows: [], stores: { at: ts("2026-12-24T03:41:00Z"), play, ios } }).stores;
console.log(JSON.stringify({ full, odd: rowsOf({ rows: "x", open: -1 }), page: PAGE, stores: [stores({ stars: 4.67, count: 12, text: "x" }, { stars: 5, count: 3, id: 6700000000 }),
  stores({ stars: null, count: 0 }, { stars: null, count: 0, id: 0 }), stores(), stores({ stars: "4", count: 3 }, { stars: 9, count: "2", id: "1" }),
  stores({ at: ts("2026-12-20T03:41:00Z") }, { at: ts("2026-12-20T03:41:00Z"), id: 6700000000 })] }));"""
    run = subprocess.run(["node", "--input-type=module", "-e", script.replace("URL", (ROOT / "web" / "js" / "admin-feedback.js").as_uri())],
                         capture_output=True, text=True, encoding="utf-8", check=True)
    r = json.loads(run.stdout)
    page = "https://github.com/archi142857/tt-wizard-feedback/issues"
    assert r["full"] == {"rows": [{"number": 17, "kind": "bug", "at": "2026-12-20T03:00:00.000Z", "url": f"{page}/17"},
                                  {"number": 15, "kind": "", "at": "2026-12-19T03:00:00Z", "url": f"{page}/15"}], "open": 5, "more": True, "at": "2026-12-21T14:00:00.000Z", "stores": None}
    assert r["odd"] == {"rows": [], "open": 0, "more": False, "at": "", "stores": None} and r["page"] == page  # 꼴이 다른 줄은 버리고, 제목이 와도 옮기지 않는다
    # 스토어 평점(update229): 별점과 수만. 못 받았으면 count 가 비고, 아직 안 열린 앱은 주소가 없다. 주소는 번호로만 만든다
    play, apple = "https://play.google.com/store/apps/details?id=com.ttwizard.app", "https://apps.apple.com/kr/app/id6700000000"
    assert [x.pop("reviews") for x in r["stores"]] == [None] * 5  # 리뷰는 받기 시작한 뒤에만(test_admin_reviews)
    assert r["stores"] == [{"play": {"url": play, "count": 12, "stars": 4.67}, "ios": {"url": apple, "count": 3, "stars": 5}},
                           {"play": {"url": play, "count": 0, "stars": None}, "ios": {"url": "", "count": 0, "stars": None}},
                           {"play": {"url": play, "count": None, "stars": None, "late": False}, "ios": {"url": "", "count": None, "stars": None, "late": False}},
                           {"play": {"url": play, "count": 3, "stars": None}, "ios": {"url": "", "count": None, "stars": None, "late": False}},
                           {"play": {"url": play, "count": None, "stars": None, "late": True}, "ios": {"url": apple, "count": None, "stars": None, "late": True}}]  # 전에 받은 적이 있다
    html = '<img src=x onerror=alert(1)> 검색이 안 돼요'
    # 꺾쇠가 든 제목도, 주소뿐인 제목도 줄의 글자 하나가 된다(태그나 링크가 생기지 않는다)
    titles = [html, "https://example.com/?a=1&b=<b>", "</span><script>alert(1)</script>"]
    rows = json.loads(subprocess.run(["node", str(ROOT / "tests" / "admin_rows_runner.mjs"), json.dumps({"titles": titles, "reviews": [{"stars": 5, "title": "", "text": "x", "day": "2027-01-12"}]})], capture_output=True, text=True, encoding="utf-8", check=True).stdout)
    link = {"class": "adm-row", "href": "https://github.com/x/y/issues/1", "target": "_blank", "rel": "noopener"}
    assert rows["rows"] == [["li", {}, ["a", link, ["span", {"class": "w"}, ["span", {}, t], ["small", {}, "버그 제보 · #1 · 12월 28일"]], "(ext)"]] for t in titles]
    # 스토어 별점 한 줄: 받은 때, 평균이 아직 없거나 안 열린 때, 못 받은 때. 주소가 없는 칸은 누를 수 없고, 무슨 칸인지는 목록의 이름이 말한다(디자인 12/23)
    assert all(row[:2] == ["ul", {"class": "adm-cells is-2 is-even adm-stores", "style": {"--k": "1"}, "aria-label": "스토어 별점"}] and [li[:2] for li in row[2:]] == [["li", {}]] * 2 for row in rows["stars"])
    seen = [[(c[0], c[1].get("href"), c[2][2][2], c[2][3][2]) for _, _, c in row[2:]] for row in rows["stars"]]
    assert seen == [[("a", play, "Google Play", "별점 4.7, 평가 1,204개"), ("a", apple, "App Store", "별점 5.0, 평가 3개")],
                    [("a", play, "Google Play", "별점 나오기 전"), ("div", None, "App Store", "공개 전")],
                    [("a", play, "Google Play", "확인한 지 3일 넘음"), ("div", None, "App Store", "확인하지 못했어요")]]  # 글은 라이팅 12/23
    assert "const stars = got.stores ? starRow(got.stores) : null, " in ui and "const n = review ? 1 : stars ? 2 : 3;" in ui  # 카드는 세 줄: 별점이 한 줄을 쓰면 의견은 새것 둘, 리뷰의 줄도 있으면 하나


def test_admin_reviews():
    """의견 카드의 Google Play 리뷰(update259, 사용자 12/21 '구글 플레이 리뷰나 앱스토어 평점도 연결 ㄱㄴ?'): 별점, 제목, 글, 날짜만 읽고,
    받은 지 사흘이 지나면 글을 보이지 않는다. 남이 쓴 글은 글자로만 들어간다. 관리자 화면의 두 파일 밖에서는 읽지 않는다(법무 12/26 '관리자 화면 밖에는 보이지 마')"""
    js, ui = [(ROOT / "web" / "js" / f).read_text(encoding="utf-8") for f in ("admin-feedback.js", "admin.js")]
    mover = (ROOT / "scripts" / "feedback_mover.py").read_text(encoding="utf-8")
    assert "const KEEP = 3 * 86400e3;" in js and re.search(r"^STORES_KEEP = dt\.timedelta\(days=3\)", mover, re.M)  # 서버가 글을 빼는 날수와 같다
    for f in (ROOT / "web").rglob("*.*"):
        if f.suffix in (".js", ".html") and f.name not in ("admin.js", "admin-feedback.js") and "data" not in f.relative_to(ROOT / "web").parts:
            assert not re.search(r"stores\.reviews|reviewsOf|feedbackInbox/open.*reviews", f.read_text(encoding="utf-8")), f.name
    # 의견의 첫 줄은 그대로이고 리뷰의 줄이 둘째다. 받은 적이 있는데 사흘이 지났으면 누를 수 없는 줄이고, 별점까지 못 받으면 두지 않는다. 잠그거나 닫았다 열면 의견부터다
    assert "rv.rows.length ? reviewsLine(rv.rows) : rv.late && got.stores.play.count !== null ? row(PLAY_REVIEWS, \"확인한 지 3일 넘음\", \"\") : null;" in ui
    assert "feedback: { got: null, reviews: false }" in ui and "if (!rv.rows.length) board.feedback.reviews = false;" in ui
    if shutil.which("node") is None:
        pytest.skip("node 없음")
    good = {"stars": 5, "title": " 좋아요 ", "text": "수업 사이 이동시간까지 나와요\n고마워요 ", "day": "2027-01-14", "who": "이름", "device": "x"}
    odd = [None, "x", {**good, "stars": 0}, {**good, "stars": 6}, {**good, "stars": 4.5}, {**good, "stars": "5"}, {**good, "day": "어제"}, {**good, "day": None}, {**good, "title": "", "text": " "}, {"stars": 3, "day": "2027-01-13", "title": 3, "text": "글만"}]
    script = """import { rowsOf } from "URL";
const now = Date.parse("2027-01-15T12:00:00Z"), DAY = 86400e3, ts = (ms) => ({ toDate: () => new Date(ms) });
const see = (reviews) => rowsOf({ rows: [], stores: { reviews } }, now).stores.reviews, rows = ROWS;
console.log(JSON.stringify({ read: see({ at: ts(now - 3600e3), rows }), none: see({ at: ts(now), rows: [] }), edge: see({ at: ts(now - 3 * DAY), rows }).rows.length,
  late: [see({ at: ts(now - 3 * DAY - 1), rows }), see({ at: ts(now - DAY) }), see({ rows })], never: [see(undefined), see(null), see("x")] }));"""
    run = subprocess.run(["node", "--input-type=module", "-e", script.replace("URL", (ROOT / "web" / "js" / "admin-feedback.js").as_uri()).replace("ROWS", json.dumps([good, *odd]))],
                         capture_output=True, text=True, encoding="utf-8", check=True)
    r = json.loads(run.stdout)
    assert r["read"] == {"late": False, "rows": [{"stars": 5, "title": "좋아요", "text": "수업 사이 이동시간까지 나와요\n고마워요", "day": "2027-01-14"}, {"stars": 3, "title": "", "text": "글만", "day": "2027-01-13"}]}  # 넷만 옮기고 꼴이 다른 줄은 버린다
    assert r["none"] == {"late": False, "rows": []} and r["edge"] == 2 and r["late"] == [{"late": True, "rows": []}] * 3 and r["never"] == [None] * 3
    # 꺾쇠가 든 제목과 글도 글자 하나가 된다. 미리 보기는 새 리뷰 하나의 별점, 제목, 글이고, 목록의 줄에는 제목이 있을 때만 제목이 있다
    html = '<img src=x onerror=alert(1)>'
    seen = [{"stars": 1, "title": html, "text": "</span><script>alert(1)</script>", "day": "2027-01-14"}, {"stars": 5, "title": "", "text": "글만", "day": "2027-01-02"}, {"stars": 4, "title": "제목만", "text": "", "day": "2026-12-28"}]
    rows = json.loads(subprocess.run(["node", str(ROOT / "tests" / "admin_rows_runner.mjs"), json.dumps({"titles": [], "reviews": seen})], capture_output=True, text=True, encoding="utf-8", check=True).stdout)
    assert rows["line"] == ["li", {}, ["button", {"type": "button", "class": "adm-row adm-rv", "data-adm": "reviews"},
                                       ["span", {"class": "w"}, ["span", {}, "최근 7일 Google Play 리뷰 3개"], ["small", {}, f"별점 1 · {html} </span><script>alert(1)</script>"]], "(next)"]]
    assert [x[:2] for x in rows["reviews"]] == [["li", {"class": "adm-row"}]] * 3 and [x[2][2:] for x in rows["reviews"]] == [
        [["b", {}, html], ["span", {}, "</span><script>alert(1)</script>"], ["small", {}, "별점 1 · 1월 14일"]], [["span", {}, "글만"], ["small", {}, "별점 5 · 1월 2일"]], [["b", {}, "제목만"], ["small", {}, "별점 4 · 12월 28일"]]]


def test_admin_status():
    """관리자 화면이 보이는 공개 정보(update204): GitHub 의 자동 작업과 공개 이슈, 웹이 내보내는 자료. 지어낸 답으로만 본다"""
    if shutil.which("node") is None:
        pytest.skip("node 없음")
    js = (ROOT / "web" / "js" / "admin-status.js").read_text(encoding="utf-8")
    flows = {p.name for p in (ROOT / ".github" / "workflows").glob("*.yml")}
    later = {"sync-due.yml", "sync-again.yml",  # 편람을 받을 때인지만 본다. 이것이 멈추면 화면에는 '편람 갱신한 지 하루 넘음'이 뜬다
             "ios-tour.yml"}  # 아이폰 앱을 시뮬레이터에서 둘러보기: 작업 브랜치에서만 저절로 돌고, 무엇이 맞는지는 그림을 보고 정해서 화면에 두지 않는다
    assert set(re.findall(r'"([\w-]+\.yml)"', js)) == flows - later  # 자동 작업이 늘거나 이름이 바뀌면 화면도 고친다
    assert not re.search(r"[Aa]uthorization|token\b", js)
    run = subprocess.run(["node", str(ROOT / "tests" / "admin_status_runner.mjs")], capture_output=True, text=True, encoding="utf-8", check=True)
    r = json.loads(run.stdout)
    u = r["usual"]
    assert [x[:4] for x in u["jobs"]] == [["sync.yml", "편람 갱신", "ok", "20:10"], ["pages.yml", "웹 배포", "run", "20:40"], ["cleanup-signups.yml", "가입 정리", "ok", "04:00"],
                                          ["firebase.yml", "규칙 시험", "ok", "12월 27일 22:14"], ["app.yml", "앱 빌드 확인", "bad", "12월 27일 22:15"], ["release.yml", "출시용 앱 빌드", "ok", "12월 24일 01:10"]]  # 안드로이드(12/16)와 아이폰(12/24) 가운데 나중 것
    assert all(re.fullmatch(r"/actions/runs/\d+", x[4]) for x in u["jobs"])
    assert u["old"] is False and u["web"] == ["로드맵을 넓은 화면에 맞춤", "19:32"] and u["main"] == ["관리자 화면을 대시보드로 바꿈", "20:39"]
    assert r["usualCalls"] == ["/actions/runs?per_page=100", "/actions/workflows/release.yml/runs?per_page=5", "/actions/workflows/ios-release.yml/runs?per_page=5&branch=main"]
    assert r["again"] == 3 and r["headers"] is True
    # 출시용 앱 빌드 한 칸: 둘 가운데 실패한 것, 도는 것, 나중 것. 하나를 못 받으면 받은 것만
    assert r["stores"] == {"둘 다 성공": ["ok", 2], "아이폰 실패": ["bad", 2], "안드로이드 실패": ["bad", 1], "도는 중": ["run", 1], "아이폰만": ["ok", 2], "안드로이드만": ["ok", 1], "없음": ["none", None]}
    assert r["atToday"] == ["20:10", "12월 27일 22:15", "12월 27일", "", ""]
    m = r["merge"]
    assert m["old"] is True and m["web"] == ["서버 읽기를 줄임", "19:00"] and m["main"] is None and m["jobs"][5][2:] == ["none", "", "/actions/workflows/release.yml"]
    assert r["miss"] == [["GitHub 403", "GitHub 403"], "로드맵을 넓은 화면에 맞춤", ["none", "ok", "none", "none", "none", "none"]]
    assert r["issues"] == [6, 3, {"number": 14, "title": "이슈 <b>14</b>", "at": "12월 26일", "url": "https://github.com/archi142857/tt-wizard/issues/14"}]
    first, after, bare = r["facts"]
    assert first == {"terms": [{"id": "2026-2", "name": "2026년 2학기 편람", "rooms": 0, "at": "2026-11-16T23:01+09:00"},
                               {"id": "2026-W", "name": "2026년 겨울학기 편람", "rooms": 2, "at": "2026-12-28T18:00+09:00"}], "policy": {"on": "2026-12-15", "next": "2026-12-24"}}
    assert after == {"on": "2026-12-24", "next": ""} and bare["policy"] is None and [t["rooms"] for t in bare["terms"]] == [None, None]
    assert r["fetched"][0]["policy"] == {"on": "2026-12-24", "next": ""} and r["fetched"][1] == ["data/semesters.json", "data/notify.json", "data/policy.json"]  # 날은 한국 날짜로
    assert r["noFacts"] == "data/semesters.json"
    assert r["hits"] == [True, True, True, True, True, False, False, False, True]


def test_firestore_rules():
    rules = (ROOT / "firebase" / "firestore.rules").read_text(encoding="utf-8")
    assert "rules_version = '2';" in rules and "allow read, write: if true" not in rules
    # 내 문서는 나만. 가입 확인 기록(terms, agreed)은 같이 한 번만 쓰고 바꾸거나 떼지 못한다(update174, 법무 12/1. 에뮬레이터 시험은 rules_test.mjs)
    assert "allow read, delete: if isMe(uid);\n      allow create: if isMe(uid) && consentNew();" in rules
    assert "allow update: if isMe(uid) && (('terms' in resource.data || 'agreed' in resource.data) ? consentKept() : consentNew());" in rules
    assert "d.terms.matches('^[0-9]{4}-[0-9]{2}-[0-9]{2}$') && d.agreed == request.time" in rules
    assert "allow read: if isMe(uid) || (signedIn() && friends(request.auth.uid, uid));" in rules  # 친구 사본은 친구만
    assert "!exists(/databases/$(database)/documents/blocks/$(request.resource.data.to)/list/$(request.auth.uid))" in rules  # 막은 사람은 요청 못 함
    assert "resource.data.to == request.auth.uid && resource.data.state == 'pending'" in rules  # 받은 사람만 수락
    # 학교 계정 표시는 본인이 보이게 둔 확인된 snu.ac.kr 메일만(update112)
    assert "request.auth.token.get('email', '').lower().matches('^[^@]+@snu[.]ac[.]kr$')" in rules and "schoolOk(d)" in rules
    assert rules.count("validProfile(request.resource.data)") == 2  # 지금 방식·옛 판 앱 둘 다
    # 계정 번호(2026-11-17): 여섯 자리, 내 번호는 내 프로필이 가리킬 때만 만들고, 한번 받은 번호는 내가 못 바꾼다
    assert "n.matches('^[0-9]{6}$')" in rules
    assert "profileAfter(request.resource.data.uid).data.tag == n" in rules
    assert "resource.data.tag == request.resource.data.tag" in rules and "isOldTag(resource.data.tag))" in rules
    assert not re.search(r"update ?\d", rules) and "법무" not in rules  # 사람이 읽는 설명만(세션·판 번호 없이, 콘솔에 그대로 올라간다)
    # 번호 문서는 남이 못 읽고(번호만으로 누구인지 모르게), 지우지 못한다(거두기만). 찾기는 닉네임#번호 열쇠로만(update138)
    numbers = rules[rules.index("match /numbers/{n}"):rules.index("// ===== 이용 제한")]
    assert "allow get: if signedIn() && (resource == null || resource.data.get('uid', '') == request.auth.uid || isAdmin());" in numbers
    assert "allow delete" not in numbers
    assert "return nick.lower().replace(' ', '') + '#' + tag;" in rules
    assert "request.resource.data.get('handle', '') == keyOf(request.resource.data.nick, request.resource.data.tag)" in rules
    # 하루 요청 수는 없앴다(update139): 요청은 limits 없이, 그때 남은 문서는 본인이 지우기만
    assert "countsOne" not in rules and "sent <= 20" not in rules
    assert "match /limits/{uid} {\n      allow delete: if isMe(uid);\n    }" in rules
    # 지운 계정이 남긴 번호·열쇠를 찾는 목록은 관리자만(법무 11/17)
    assert rules.count("allow list: if isAdmin();") == 3  # 번호, 열쇠, 이용 제한(update216)
    # 관리자 화면(update140): 관리자 문서가 있고 비밀번호로 연 시간 안에만. 비밀번호를 섞은 값은 아무도 못 읽고, 증명은 규칙이 같은 셈으로 본다
    assert "get(/databases/$(database)/documents/adminSessions/$(request.auth.uid)).data.until > request.time;" in rules
    assert "get(/databases/$(database)/documents/admins/$(request.auth.uid)).data.get('role', 'owner') == 'owner';" in rules
    keys = rules[rules.index("match /adminKeys/{uid}"):rules.index("function unlocks()")]
    assert "allow get: if isMe(uid) && resource == null;" in keys and "allow read" not in keys and "allow list" not in keys
    assert "d.proof == hashing.sha256(get(key).data.h + '|' + string(d.until.toMillis()) + '|' + string(d.n)).toHexString().lower();" in rules
    assert "d.until <= request.time + duration.value(60, 'm')" in rules
    assert "request.resource.data.n == (resource == null ? 1 : resource.data.n + 1)" in rules
    admins = rules[rules.index("match /admins/{uid}"):rules.index("function keyShape()")]
    assert "request.resource.data.role == 'admin'" in admins and "allow update" not in admins and "allow delete: if isOwner() && uid != request.auth.uid && logged(['remove']);" in admins
    # 보안 점검(update143) 무차별 대입 막기: 넣어 본 값은 맞든 틀리든 adminTries 에 남고(맞는지 알리지 않는다) 한 시간 칸에 열 번까지,
    # 잠금 풀기는 2분 안에 남긴 맞는 값이 있어야. 넣어 보기 규칙은 비밀번호 문서를 읽지 않는다(맞는지 알아보는 길이 되지 않게)
    tries = rules[rules.index("match /adminTries/{uid}"):rules.index("function unlocks()")]
    assert "allow get: if isMe(uid);" in tries and "allow list" not in tries and "adminKeys" not in tries and "hashing" not in tries
    assert "&& request.resource.data.at == request.time" in tries and "&& tryWindowOk()\n        && logged(['try']);" in tries
    assert "? (d.w == resource.data.w && d.k == resource.data.k + 1 && d.k <= 10)\n        : (d.w == request.time && d.k == 1);" in rules
    unl = rules[rules.index("function unlocks()"):rules.index("function locks()")]
    assert "&& get(tries).data.at > request.time - duration.value(2, 'm')" in unl
    assert "&& get(tries).data.guess == hashing.sha256(get(key).data.h + '|' + string(get(tries).data.n)).toHexString().lower()" in unl
    core = (ROOT / "web" / "js" / "admin-core.js").read_text(encoding="utf-8")
    assert "export const TRIES_PER_HOUR = 10;" in core and "await leaveTry(db, F, uid, h);" in core and "guess = await sha256(`${h}|${n}`)" in core
    assert '["adminSessions", "adminKeys", "adminTries", "admins"]' in core and '["adminSessions", "adminKeys", "adminTries"]' in core
    ui = (ROOT / "web" / "js" / "admin.js").read_text(encoding="utf-8")
    assert 'e && e.code === "TOO_MANY" ? tooMany(e)' in ui
    # 글은 디자인 159판: '…한 시간에 열 번 넘게 넣었어요. 21:40부터 다시 넣어 주세요', 때를 모르면 '…한 시간 뒤에 다시 넣어 주세요'
    assert 'const TOO_MANY_HEAD = "비밀번호를 한 시간에 열 번 넘게 넣었어요";' in ui
    assert '`${TOO_MANY_HEAD}. ${two(d.getHours())}:${two(d.getMinutes())}부터 다시 넣어 주세요`' in ui and '`${TOO_MANY_HEAD}. 한 시간 뒤에 다시 넣어 주세요`' in ui
    assert "넣을 수 있어요" not in ui and "여러 번 틀렸어요" not in ui
    # 보안 점검(update143) 닉네임: 앱의 글자·거르는 말을 서버도 본다(앱을 고쳐 보내도 '관리자' 같은 이름은 못 쓴다). 두 곳의 목록이 같아야 한다
    sync = (ROOT / "web" / "js" / "sync.js").read_text(encoding="utf-8")
    assert "const NICK_RE = /^[0-9A-Za-z가-힣_]+(?: [0-9A-Za-z가-힣_]+)?$/;" in sync
    assert "return nick.matches('^[0-9A-Za-z가-힣_]+( [0-9A-Za-z가-힣_]+)?$')" in rules and "&& nickOk(d.nick)" in rules
    banned = json.loads(re.search(r"export const BANNED = (\[.*?\]);", sync).group(1))
    words = re.search(r"\.matches\('\.\*\((.*?)\)\.\*'\)", rules).group(1).split("|")
    assert sorted(set(words)) == sorted({w.lower().replace(" ", "").replace("_", "") for w in banned})
    # 신고: 본인 이름으로 만들기만, 읽기·처리 표시는 관리자만, 지우기는 콘솔에서만(update195)
    reports = rules[rules.index("match /reports/{id}"):]
    assert "allow read: if isAdmin();" in reports and "allow delete" not in reports
    assert "request.resource.data.reason in ['nick', 'impersonation', 'stranger', 'other']" in reports and "note.size() <= 200" in reports
    assert "allow get: if signedIn() && (id.split('_')[0] == request.auth.uid || id.split('_')[1] == request.auth.uid);" in rules
    # 보안 점검(update143): 요청·신고의 때는 서버 시각만(아무 값으로 목록 차례를 흔들거나 문서를 키우지 못하게). 앱은 처음부터 serverTimestamp 를 쓴다
    reqs = rules[rules.index("match /requests/{id}"):rules.index("// ===== 하루 요청 수")]
    assert reqs.count("request.resource.data.updated == request.time") == 3 and "request.resource.data.created == request.time" in reqs  # 만들기, 초대 링크로 다시 온 것, 수락
    assert "request.resource.data.created == request.time" in reports and "request.resource.data.closed == request.time;" in reports
    acct = (ROOT / "web" / "js" / "account.js").read_text(encoding="utf-8")
    assert 'state: "pending", created: F.serverTimestamp(), updated: F.serverTimestamp() }' in acct and 'state: "accepted", updated: F.serverTimestamp() }' in acct
    assert 'note: text, created: F.serverTimestamp(), state: "open" }' in acct and '{ state: "closed", closed: F.serverTimestamp() }' in core
    assert json.loads((ROOT / "firebase" / "firebase.json").read_text(encoding="utf-8"))["firestore"]["rules"] == "firestore.rules"


def test_firebase_config_from_variable(tmp_path):
    f = tmp_path / "c.js"
    snippet = 'const firebaseConfig = {\n  apiKey: "AIzaTEST",\n  authDomain: "tt-wizard.firebaseapp.com",\n  projectId: "tt-wizard",\n  appId: "1:2:web:3",\n};'
    assert ew.write_firebase_config(snippet, f)
    text = f.read_text(encoding="utf-8")
    assert json.loads(text.split("export default ", 1)[1].rstrip().rstrip(";")) == {
        "apiKey": "AIzaTEST", "authDomain": "tt-wizard.firebaseapp.com", "projectId": "tt-wizard", "appId": "1:2:web:3"}
    assert ew.write_firebase_config('{"apiKey":"x","projectId":"p","googleClientId":"g","other":1}', f)
    assert '"googleClientId": "g"' in f.read_text(encoding="utf-8") and "other" not in f.read_text(encoding="utf-8")
    assert not ew.write_firebase_config("", f) and not ew.write_firebase_config("nope", f) and not ew.write_firebase_config('{"apiKey":"x"}', f)
    # 콘솔 코드 조각 전체(import·주석·initializeApp 줄, https:// 값)를 붙여도 설정 객체만 읽는다(update111)
    whole = ('// Import the functions you need from the SDKs you need\nimport { initializeApp } from "firebase/app";\n'
             'const firebaseConfig = {\n  apiKey: "AIzaTEST",\n  databaseURL: "https://x.firebaseio.com",\n  projectId: "tt-wizard",\n'
             '  googleClientId: "621792010542-abc.apps.googleusercontent.com"\n};\nconst app = initializeApp(firebaseConfig);')
    assert ew.write_firebase_config(whole, f)
    got = json.loads(f.read_text(encoding="utf-8").split("export default ", 1)[1].rstrip().rstrip(";"))
    assert got == {"apiKey": "AIzaTEST", "projectId": "tt-wizard", "googleClientId": "621792010542-abc.apps.googleusercontent.com"}
    # googleClientId 를 중괄호 밖에 둔 것도 꼴로 찾는다. 다른 값(보안 비밀번호 같은 것)은 버린다
    outside = 'const firebaseConfig = {\n  apiKey: "AIzaTEST",\n  projectId: "tt-wizard",\n};\ngoogleClientId: "621792010542-abc.apps.googleusercontent.com"\nGOCSPX-secret'
    assert ew.write_firebase_config(outside, f)
    text = f.read_text(encoding="utf-8")
    assert '"googleClientId": "621792010542-abc.apps.googleusercontent.com"' in text and "GOCSPX" not in text
    for wf in ("pages.yml", "app.yml", "release.yml"):
        text = (ROOT / ".github" / "workflows" / wf).read_text(encoding="utf-8")
        assert "FIREBASE_WEB_CONFIG: ${{ vars.FIREBASE_WEB_CONFIG }}" in text, wf
        assert "FIREBASE_WEB_CONFIG_SECRET: ${{ secrets.FIREBASE_WEB_CONFIG }}" in text, wf  # 비밀값 탭에 넣었어도(update113)
    # 중괄호 없이 '열쇠: 값' 줄만 붙여도, 작은따옴표여도 읽는다(update113)
    bare = 'apiKey: "AIzaTEST",\n  projectId: \'tt-wizard\',\n  googleClientId: "621792010542-abc.apps.googleusercontent.com"'
    assert ew.write_firebase_config(bare, f)
    got = json.loads(f.read_text(encoding="utf-8").split("export default ", 1)[1].rstrip().rstrip(";"))
    assert got == {"apiKey": "AIzaTEST", "projectId": "tt-wizard", "googleClientId": "621792010542-abc.apps.googleusercontent.com"}
    # 줄 사이 쉼표가 빠졌거나 둥근 따옴표여도 아는 열쇠의 값만 하나씩 읽는다(update114, 사용자 변수 390자를 못 읽던 것)
    no_comma = 'const firebaseConfig = {\n  apiKey: "AIzaTEST",\n  projectId: "tt-wizard",\n  appId: "1:6:web:a"\n  googleClientId: "621792010542-abc.apps.googleusercontent.com"\n};'
    curly = 'const firebaseConfig = {\n  apiKey: \u201cAIzaTEST\u201d,\n  projectId: \u201ctt-wizard\u201d\n};'
    for raw in (no_comma, curly):
        assert ew.write_firebase_config(raw, f), raw
        got = json.loads(f.read_text(encoding="utf-8").split("export default ", 1)[1].rstrip().rstrip(";"))
        assert got["apiKey"] == "AIzaTEST" and got["projectId"] == "tt-wizard"
    assert got == {"apiKey": "AIzaTEST", "projectId": "tt-wizard"}
    assert ew.write_firebase_config(no_comma, f) and '"googleClientId": "621792010542-abc.apps.googleusercontent.com"' in f.read_text(encoding="utf-8")
    # 클라이언트 ID 가 둘이면 이름으로 가린다(update209): 아이폰 것을 어디에 두어도 웹 로그인의 값이 바뀌지 않는다
    web, ios = "621792010542-abc.apps.googleusercontent.com", "621792010542-ios1.apps.googleusercontent.com"
    for raw in (f'{{\n  apiKey: "AIzaTEST",\n  projectId: "tt-wizard",\n  googleClientId: "{web}",\n  googleIosClientId: "{ios}",\n}}',
                f'const firebaseConfig = {{\n  apiKey: "AIzaTEST",\n  projectId: "tt-wizard",\n  googleIosClientId: "{ios}"\n}};\ngoogleClientId: "{web}"',
                f'{{"apiKey": "AIzaTEST", "projectId": "tt-wizard", "googleClientId": "{web}"}}\ngoogleIosClientId: "{ios}"',
                f'{{"apiKey": "AIzaTEST", "projectId": "tt-wizard", "googleIosClientId": "{ios}"}}\n{web}'):
        assert ew.write_firebase_config(raw, f), raw
        got = json.loads(f.read_text(encoding="utf-8").split("export default ", 1)[1].rstrip().rstrip(";"))
        assert (got["googleClientId"], got["googleIosClientId"]) == (web, ios), raw
    # 못 읽은 까닭은 값 없이(글자 수·찾은 열쇠 이름만)
    assert "비었다" in ew.config_problem("") and "Variables" in ew.config_problem(None)
    why = ew.config_problem('{"apiKey": "AIzaSECRETVALUE"}')
    assert "AIzaSECRETVALUE" not in why and "apiKey" in why and "읽지 못함" in why


def test_app_google_sign_in_wiring():
    """앱 안 구글 로그인(update111): 웹뷰는 구글 창을 못 띄워 앱 플러그인 TTWAuth 가 폰의 계정 고르기(Credential Manager)로 id 토큰을 받는다.
    권한은 더하지 않고, 화면은 native.js 의 TTW_APP.googleSignIn 을 account.js 가 부른다"""
    java = ROOT / "app" / "android" / "app" / "src" / "main" / "java" / "com" / "ttwizard" / "app"
    plugin = (java / "AuthPlugin.java").read_text(encoding="utf-8")
    assert '@CapacitorPlugin(name = "TTWAuth")' in plugin and "permissions" not in plugin.split("@CapacitorPlugin")[1].split(")")[0]
    for m in ("signIn", "signOut"):
        assert f"public void {m}(PluginCall call)" in plugin
    assert "new GetSignInWithGoogleOption.Builder(clientId)" in plugin and "TYPE_GOOGLE_ID_TOKEN_SIWG_CREDENTIAL" in plugin
    assert "GetCredentialCancellationException" in plugin and '"NO_ACCOUNT"' in plugin and '"NO_CONFIG"' in plugin
    activity = (java / "AppActivity.java").read_text(encoding="utf-8")
    assert activity.index("registerPlugin(AuthPlugin.class)") < activity.index("super.onCreate(savedInstanceState)")
    gradle = (ROOT / "app" / "android" / "app" / "build.gradle").read_text(encoding="utf-8")
    for dep in ('"androidx.credentials:credentials:$androidxCredentialsVersion"', '"androidx.credentials:credentials-play-services-auth:$androidxCredentialsVersion"',
                '"com.google.android.libraries.identity.googleid:googleid:$googleIdVersion"'):
        assert f"implementation {dep}" in gradle
    native = (ROOT / "app" / "src" / "native.js").read_text(encoding="utf-8")
    assert "app.googleSignIn = function" in native and "app.googleSignOut = function" in native and 'pluginCall("TTWAuth", "signIn"' in native
    js = (ROOT / "web" / "js" / "account.js").read_text(encoding="utf-8")
    assert "app.googleSignIn({ clientId })" in js and "A.GoogleAuthProvider.credential(r.idToken)" in js


def test_login_ways():
    """로그인 두 가지(update209): 웹과 안드로이드는 구글, 아이폰 앱은 구글과 애플(심사 지침 4.8). 애플에서는 이메일을 받지 않아 구글 계정과 합쳐지지 않는다.
    애플 계정을 지우거나 가입을 그만두면 애플과의 연결도 끊는다(심사 지침 5.1.1). 그러려면 방금 받은 코드가 있어야 해서 지우기 전에 늘 다시 로그인하고,
    그 창을 닫으면 아무것도 지우지 않는다. 연결을 끊지 못해도 계정은 지운다. 아이폰 설정에서 연결을 끊은 사람은 로그아웃만 한다(법무 12/17)"""
    if shutil.which("node") is None:
        pytest.skip("node 없음")
    run = subprocess.run(["node", str(ROOT / "tests" / "login_runner.mjs")], capture_output=True, text=True, encoding="utf-8", check=True)
    r = json.loads(run.stdout)
    assert r["ways"] == {"web": ["google"], "android": ["google"], "ios": ["google", "apple"], "iosNoId": ["apple"]}
    assert r["noId"] == ["NO_CONFIG", []] and r["appleElsewhere"] == ["APP_LOGIN"] * 2
    for platform, client in (("android", "web-id"), ("ios", "ios-id")):
        user, log = r["google"][platform]
        assert (user["way"], user["school"], user["isNew"]) == ("google", True, True) and log == [["google", client], ["in", {"google.com": "G"}]]
    assert r["options"] == ["apiKey", "projectId"]  # 클라이언트 ID 는 Firebase 설정에 넣지 않는다
    apple = {"apple.com": {"idToken": "A", "rawNonce": "raw"}}
    user, log = r["apple"]
    assert user == {"uid": "a1", "email": "", "name": "", "school": False, "way": "apple", "isNew": True} and log == [["apple"], ["in", apple]]
    assert r["keptOnDevice"] == [["ttw.signedIn", "1"]] and r["appleSchool"] is False  # 애플의 코드와 토큰은 기기에 두지 않는다
    assert r["failures"] == [None, "FAILED", "OFFLINE", "FAILED"] and r["googleOffline"] == "OFFLINE"
    revoke = lambda uid, code: ["revoke", "https://identitytoolkit.googleapis.com/v2/accounts:revokeToken?key=k",  # noqa: E731
                                {"providerId": "apple.com", "tokenType": "CODE", "token": code, "idToken": f"id-{uid}"}]
    done, log = r["cancel"]
    assert done == {"removed": True} and log == [["apple"], ["in", apple], revoke("a2", log[2][2]["token"]), ["delete", "a2"]]
    assert r["deleteClosed"] == ["CANCELLED", ["apple"], ["requests/a1_x", "users/a1", "users/a1/timetables/t1"]]
    done, log, left = r["deleteApple"]
    assert done == "ok" and left == [] and log == [["apple"], ["again", apple], revoke("a1", log[2][2]["token"]), ["delete", "a1"]]
    assert r["deleteNoRevoke"] == [["ok", ["apple", "again", "revoke", "delete"], []]] * 2
    assert r["deleteSlow"] == ["ok", ["apple", "again", "revoke", "old login", "apple", "again", "revoke", "delete"]]
    assert r["deleteGoogle"] == ["ok", ["delete"], []] and r["deleteGoogleOld"] == ["ok", ["google", "again", "delete"]]
    asked = [["state", "001.anna"]]  # 애플이 준 사용자 번호
    assert r["cut"] == [[True, asked, False, False, True], [False, asked, True, True, True], [False, asked, True, True, True], [False, [], True, True, True]]
    assert r["cutSignedOut"] == [False] * 3
    assert r["cutWhileDeleting"] == ["ok", ["apple", "again", "revoke", "state", ["cut", False], "delete"], []]
    assert "googleIosClientId" in ew.FIREBASE_KEYS  # 배포가 이 값을 firebase-config.js 에 넣는다
    # 이용 제한을 폰 알림으로도(update219): 켜는 날부터 로그인한 계정을 앱에 맡기고, 로그인이 없으면(로그아웃, 계정 삭제) 지운다(법무 12/17). 켜는 날 전에는 맡기지 않는다
    p = r["phone"]
    login = [["watch", {"uid": "g1", "token": "keep-g1", "key": "k", "project": "p"}]]
    gone = [["watch", None]]
    assert p["on"] == {"before": gone, "signedIn": login, "again": login, "signedOut": gone * 2, "deleted": gone * 2}
    assert p["early"] == p["future"] == {"before": gone, "signedIn": gone, "again": gone, "signedOut": gone * 2, "deleted": gone * 2}
    # 하루에 한 번만 묻지만, 폰 알림이 먼저 알았으면 바로 다시 묻는다(누르면 카드가 있어야 한다). 앱에서 본 제한은 폰 알림으로 알리지 않는다
    assert p["none"] == p["sameDay"] == [None, []] and p["told"] == [{"hold": True, "rename": False, "why": 2}, [["seen", True]]]
    assert p["web"] == p["android"] == [True, []]  # 웹과 옛 앱에서는 넘기는 것 없이 그대로다
    # 앱 안 브라우저(update276): 웹의 구글 창은 끝까지 갈 수 없어서 띄우지 않고 어느 앱인지 알린다. 보통 브라우저와 우리 앱은 전과 같다
    assert r["popup"] == ["g1", [["popup", {"prompt": "select_account"}]]] and r["popupFailures"] == [None, "OFFLINE", "FAILED"]
    assert r["inApp"] == [["IN_APP_BROWSER", "instagram"], [], None]
    assert r["inAppDelete"] == [["IN_APP_BROWSER", "instagram"], [], ["requests/g1_x", "users/g1", "users/g1/timetables/t1"]]
    assert r["ownApp"] == ["g1", ["google", "in"]]
    # 나이대(update285, 법무 12/28): 애플이 로그인할 수 없는 나이라고 답하면 로그인 창을 열지 않는다. 계정을 지우려고 다시 로그인할 때는 묻지 않는다
    assert r["young"] == [["TOO_YOUNG", "TOO_YOUNG", ["age", "age"]], ["ok", "ok", ["age", "google", "in", "age", "apple", "in"]], ["ok", None, ["google", "in"]]]
    assert r["youngDelete"] == ["ok", ["apple", "again", "revoke", "delete"], []]


def test_friend_names():
    """친구 이름(update166, 사용자 12/2 '친구 닉네임도 내가 보는 것만으로는 바꿀 수 있도록. 카카오톡처럼. 만약 친구가 닉네임을 업데이트 했으면 내가 이름을
    바꿨더라도 친구가 설정한 이름으로 보이게', 법무 12/2): 나만 보는 이름을 이 기기에 계정마다 두고(friendNames@uid), 친구가 닉네임을 바꾸거나 친구가 아니게 되면
    지운다. nick 은 늘 친구가 정한 닉네임이다(남에게 가는 곳은 nick). 서버에 두기는 처리방침 그다음 판부터라 아직 서버에 쓰지 않는다"""
    if shutil.which("node") is None:
        pytest.skip("node 없음")
    run = subprocess.run(["node", str(ROOT / "tests" / "friend_names_runner.mjs")], capture_output=True, text=True, encoding="utf-8", check=True)
    r = json.loads(run.stdout)
    assert r["clean"] == ["김철수 형", "철수", 12, "", "", 12]  # 보이지 않는 글자와 줄바꿈을 빼고 공백 하나, 닉네임과 같은 12자(디자인 177판)
    assert [x["alias"] for x in r["apply"]["rows"]] == ["A", None, "C"] and sorted(r["apply"]["names"]) == ["a", "c"] and r["apply"]["changed"] is True
    assert r["plainKeys"] == ["nick,school,tag,uid"] * 3  # store 를 안 주면 지금과 같다(옛 화면)
    assert r["set1"] == {"uid": "f1", "nick": "철수", "tag": "111111", "alias": "김철수 형"} and r["setSame"]["alias"] is None
    assert r["setLong"]["alias"] == "가" * 12 and (r["notFriend"], r["self"], r["nobody"]) == ("NOT_FRIEND", "SELF", "NOT_FRIEND")
    assert r["keys"] == ["friendNames@me"]
    assert r["saved"] == {"f1": {"name": "김철수 형", "base": "철수", "at": "string"}, "f3": {"name": "가" * 12, "base": "수진", "at": "string"}}
    assert r["named"] == [["f3", "수진", "가" * 12], ["f1", "철수", "김철수 형"], ["f2", "민수", None]]  # 보이는 이름 차례, nick 은 그대로
    assert r["incoming"] == [["x", False]] and r["serverNames"] is False  # 요청 줄에는 없고, 서버에는 아직 두지 않는다
    assert r["renamed"][-1] == ["f1", "철수2", None] and r["afterRename"] == ["f3"]  # 친구가 닉네임을 바꾸면 친구가 정한 이름으로
    # 남의 프로필은 1분 동안 다시 읽지 않는다(update200). 다만 붙인 이름을 지울 일이면 기억한 닉네임을 믿지 않고 다시 읽는다
    assert r["remembered"] == "철수" and (r["freshName"]["nick"], r["freshName"]["alias"]) == ("철수2", "다른 기기에서 붙임")
    assert r["afterUnfriend"] == ["f2"] and r["afterBlock"] is None and r["afterTheyLeft"] is None  # 끊기, 막기, 상대가 끊음
    assert r["beforeDelete"] == ["f1"] and r["afterDelete"] is None and r["signedOut"] is None  # 계정을 지우면 같이
    # 서버에 안 닿으면(update194, QA 12/15) 모두 OFFLINE 이고, 붙인 이름과 서버 자료가 그대로다
    off = r["offline"]
    assert {k: off[k] for k in ("friends", "terms", "profile", "find", "request", "name", "unfriend", "remove")} == dict.fromkeys(
        ("friends", "terms", "profile", "find", "request", "name", "unfriend", "remove"), "OFFLINE")
    assert off["names"] == [["f1", "철수형"]] and off["kept"] is True and off["user"] == "me" and r["backOnline"] == [["f1", "철수형"]]
    # 서버가 받아 주지 않으면(하루 한도, update198) 오류로 멈추고 아무것도 지우지 않는다. 규칙이 막은 것만 '없는 사람'이다
    assert r["refused"] == dict.fromkeys(("find", "friends", "unfriend", "number", "handle"), "resource-exhausted")
    assert r["refusedKept"] == {"docs": True, "names": ["f1"], "user": "me"}
    assert r["denied"] == "NOT_FOUND" and r["deniedRow"] == [["f1", "", "철수형"]]
    # 다시 지우면 번호는 '안 씀'으로 남고 닉네임이 든 열쇠와 나머지는 모두 지워진다
    assert r["left"] == {"number": {"retired": True}, "mine": []}
    # 로그인한 지 오래됐으면 지우기 전에(서버 자료가 아직 있을 때) 다시 로그인을 묻고, 그 창을 닫으면 아무것도 지우지 않는다(update202, QA 12/16)
    assert r["askClosed"] == {"code": "CANCELLED", "asked": [True], "kept": True, "user": "me"} and r["askFirst"] == [True]
    # 방금 로그인했으면 먼저 묻지 않는다. 지우는 사이에 막혀 그때 물은 창을 닫으면 FAILED 로 알리고, 다시 누르면 지운다
    assert r["late"] == ["FAILED", False, "ok", None, [False, False]]


def test_friend_names_sync():
    """친구에게 붙인 이름 맞추기(update174, 처리방침 그다음 판 제1조②, 제4조): 기기 friendNames@<uid> 를 users/{uid} 의 names 칸과 맞춘다(그 칸만 씀).
    켜는 날(NAMES_SYNC_FROM, 2026-12-10) 전에는 기기에만. 친구마다 한쪽만 바뀐 것은 그쪽(지운 것도), 둘 다 바뀌면 at 이 나중인 것, 처음 맞추는 기기는 둘 다 남긴다.
    서버 값은 다듬어 받고(꼴이 틀리면 다듬은 것으로 다시 씀), 친구가 아니게 됐거나 닉네임이 바뀐 이름은 friends 가 빼고 다음 sync 에서 서버에서도 빠진다"""
    if shutil.which("node") is None:
        pytest.skip("node 없음")
    js = (ROOT / "web" / "js" / "account.js").read_text(encoding="utf-8")
    assert 'export const NAMES_SYNC_FROM = "2026-12-10";' in js
    run = subprocess.run(["node", str(ROOT / "tests" / "names_sync_runner.mjs")], capture_output=True, text=True, encoding="utf-8", check=True)
    r = json.loads(run.stdout)
    n = lambda name, base, at: {"name": name, "base": base, "at": at}
    both = {"f1": n("철수형", "철수", "2026-12-10T01:00:00Z"), "f2": n("민수", "민수2", "2026-12-10T01:00:00Z")}
    assert r["off"] == {"names": False, "server": None, "key": None}
    assert r["up"] == {"names": False, "server": both, "base": {"base": both}, "writes": [{"path": "users/me", "keys": ["names"], "opts": ["mergeFields"]}]}
    assert r["again"] == {"names": False, "writes": 1} and r["down"] == {"names": True, "b": both}
    renamed = {"f1": n("철수 선배", "철수", "2026-12-10T02:00:00Z")}
    assert r["move"] == {"b": True, "a": True, "aNames": renamed, "server": renamed}  # A 의 새 이름과 B 가 지운 f2 가 서로 옮겨 감
    assert r["both"] == {"a": "비 이름", "b": "비 이름", "server": "비 이름"}  # 둘 다 고치면 at 이 나중인 것
    assert r["first"] == {"names": True, "c": {"f1": n("비 이름", "철수", "2026-12-10T04:00:00Z"), "f3": n("수진이", "수진", "2026-12-02T00:00:00Z")}, "server": ["f1", "f3"]}
    cleaned = {"f1": n("긴" * 12, "철수", "2026-12-11T00:00:00Z")}
    assert r["clean"] == cleaned and r["cleanServer"] == cleaned
    assert r["prune"] == {"before": ["f1", "f3", "f6"], "aliases": [["f6", None], ["f1", "철수형"]], "e": ["f1"], "server": ["f1"]}
    # 서버에 안 닿으면(update194) 아무것도 쓰지 않고, 이어지면 다른 기기에서 고친 것을 받는다(전에는 이 기기 것을 다시 올려 덮었다)
    assert r["offline"] == {"code": "OFFLINE", "state": "offline", "writes": 0, "title": "처음 이름"}
    assert r["backOnline"] == {"title": "다른 기기에서 고친 이름", "server": "다른 기기에서 고친 이름", "state": "idle"}


def test_grad_sync():
    """졸업 요건 자료 맞추기(update168, 사용자 12/2 '성적도 동기화해야지 고치자'): 기기 grad(성적 등)와 dept(학과와 학번)를 users/{uid} 의 grad 칸 하나로.
    켜는 날(GRAD_SYNC_FROM, 처리방침 그다음 판 시행일)은 아직 없어 서버에 안 간다. 켜면 한쪽만 바뀐 것은 그쪽(지운 성적도), 둘 다 바뀐 것은 지난번 맞춘 값과 견줘 열쇠마다,
    처음 맞추는 기기는 둘 다 남기고 겹치면 이 기기 것. 마지막으로 본 화면(view)은 안 보낸다"""
    if shutil.which("node") is None:
        pytest.skip("node 없음")
    js = (ROOT / "web" / "js" / "account.js").read_text(encoding="utf-8")
    assert 'export const GRAD_SYNC_FROM = "2026-12-10";' in js  # 법무 답과 처리방침 그다음 판 시행일 전에는 기기에만(날을 넣는 묶음이 이 줄도 고친다)
    run = subprocess.run(["node", str(ROOT / "tests" / "grad_sync_runner.mjs")], capture_output=True, text=True, encoding="utf-8", check=True)
    r = json.loads(run.stdout)
    assert r["off"] == {"grad": False, "server": None, "key": None}
    # 이 기기에 이미 넣은 자료가 있으면 처음 올리기 전에 묻는다(법무 12/2 ②): 고르기 전에는 서버에 안 간다. 자료가 없는 기기는 묻지 않고 맞춘다(choice 'sync')
    assert r["ask"] == {"gradAsk": True, "grad": False, "server": None, "choice": None} and r["setSync"] == "sync"
    assert r["upload0"] == {"gradAsk": False, "choice": "sync"} and r["firstAsk"] is True
    assert r["download"]["gradAsk"] is False and r["download"]["choice"] == "sync"
    # [이 기기에만]은 올리지도 받지도 않는다
    assert r["local"] == {"gradAsk": False, "grad": False, "server": False, "grades": ["2023-1|Q"]}
    # update172(디자인 178판 '[지우기]는 계정의 grad 칸을 지우고 모든 기기에서 맞추기를 꺼. 각 기기 자료는 남겨'): grad 칸이 자료 대신 꺼짐 표시가 되고
    # (users 문서와 A 자료는 남음), 맞추던 B 와 새 기기 E 는 다음 sync 에서 끈다(gradOff, 다시 올리지 않음). 다시 켜면 이 기기 자료와 계정 자료를 합치고
    # (지난번 맞춘 값 없이), 꺼짐 표시를 못 본 G 는 그사이 다시 켜졌어도 끈다. 다시 켜진 계정의 새 기기 H 는 지금처럼 받는다
    assert r["removed"] == {"keys": ["epoch", "off", "offAt", "rev", "updated"], "off": True, "sameRev": True, "key": None, "choice": "local", "users": True, "aGrades": True}
    assert r["bOff"] == {"gradOff": True, "grad": False, "choice": "local", "key": None, "same": True, "server": True}
    assert r["bAgain"] == {"gradOff": False, "gradAsk": False} and r["eOff"] == {"gradOff": True, "gradAsk": False, "choice": "local", "grades": {}}
    assert r["aOn"] == {"gradOff": False, "gradAsk": False, "off": False, "epoch": True, "offAt": True,
                        "grades": ["2024-2|Z", "2025-1|M1", "2025-2|M3", "2026-1|X", "2026-1|Y"], "keyEpoch": True, "resume": False}
    both = ["2024-2|Z", "2025-1|M1", "2025-2|M3", "2026-1|X", "2026-1|Y", "2027-1|W"]
    assert r["bOn"] == {"gradOff": False, "server": both, "b": both}  # 꺼진 동안 B 에 넣은 W 도 남는다
    assert r["gOff"] == {"gradOff": True, "choice": "local", "same": True, "hadData": True}
    assert r["hOn"] == {"gradOff": False, "grad": True, "choice": "sync", "w": True} and r["resumeKept"] is False
    # 졸업 학점에 넣을지 고른 대학원 과목(bachelor, update274): 다른 칸처럼 옮겨 가고, 이 칸을 모르는 나간 앱이 올려서 서버에서 없어지면 다음에 맞추는 기기가 되살린다.
    # 그사이 이 기기에서 바꾼 것과 지운 것은 그대로고, 나간 앱이던 기기가 새 앱이 된 뒤 처음 맞출 때도 서버의 것을 지우지 않는다
    two = {"2026-1|G1": True, "2026-1|G2": False}
    assert r["box"] == {"b": two, "server": {"bachelor": two, "fields": 12}} and r["boxAll"] == {"a": two, "c": two}
    assert r["boxBack"] == {"lost": {"bachelor": None, "fields": None}, "b": two, "server": {"bachelor": two, "fields": 12}, "grade": "B-"}
    on = {"2026-1|G1": True, "2026-1|G2": True}
    assert r["boxBoth"] == {"a": on, "server": {"bachelor": on, "fields": 12}, "grade": "B0"}
    left = {"2026-1|G2": True}
    assert r["boxGone"] == {"b": left, "server": {"bachelor": left, "fields": 12}} and r["boxNewApp"] == {"c": left, "server": {"bachelor": left, "fields": 12}, "grade": "A-"}
    assert r["boxClean"] == {"server": {"bachelor": {}, "fields": 12}, "b": {}, "known": 12}
    # 전공에 넣고 뺀 과목(given, update286)도 같다. 새 판이 나오기 전에 열어 둔 웹 화면이 이 기기에서 그 칸을 빼고 저장해도 지운 것으로 보지 않고 기기에 되돌려 둔다. 화면이 비운 것({})은 옮겨 간다
    put = {"a|2026-1|X": True, "a|2026-1|Y": False}
    server = {"given": put, "fields": 12}
    assert r["given"] == {"b": put, "server": server} and r["givenBack"] == {"b": put, "server": server, "grade": "C0"} and r["givenSame"] == put
    both = {"a|2026-1|X": True, "b|2026-1|Z": True}
    assert r["givenBoth"] == {"a": both, "b": both}
    # 이 기기의 값이 통째로 없어졌으면 채우지 않고 서버 것을 받는다(채운 칸만 올리면 서버의 성적이 지워진다)
    assert r["givenLost"] == {"b": both, "server": {"given": both, "fields": 12}, "grade": ["B+", "B+"], "dept": [True, True]}
    assert r["givenStale"] == {"a": put, "b": put, "server": server, "grade": "B+"} and r["givenGone"] == {"b": {}, "c": {}, "server": {"given": {}, "fields": 12}}
    assert r["givenNew"] == {"a": None, "b": None, "server": {"given": None, "fields": 12}}
    # 고른 교과인증과정(certs, update287): 따로 더하고 뺀 것이 다 옮겨 가고 두 개까지 남는다. 이 칸을 모르는 앱(1.0.13 까지)이 올려도, 열어 둔 옛 화면이 빼고 저장해도 되살아난다
    assert r["certs"] == {"b": ["c-1"], "server": ["c-1"]} and r["certsBoth"] == {"a": ["c-2"], "b": ["c-2"], "server": ["c-2"]}
    assert r["certsMany"] == {"a": ["c-2", "c-4"], "b": ["c-2", "c-4"], "server": ["c-2", "c-4"]}
    assert r["certsBack"] == {"lost": None, "b": ["c-2", "c-4"], "server": ["c-2", "c-4"], "fields": 12, "grade": "A0"}
    assert r["certsMerge"] == [["a", "b"], ["a", "b"], ["a"], ["a", "b"], ["b", "c"], ["a", "b"], ["a"], [], ["a"], None]
    assert r["certsStale"] == {"b": ["c-2", "c-4"], "server": ["c-2", "c-4"], "grade": "B+"}
    assert r["certsClean"] == {"b": [], "c": [], "server": []} and r["certsAsk"] is True
    u = r["upload"]
    assert u["keys"] == ["dept", "fields", "grad", "rev", "updated"] and u["view"] is False and u["v"] is False and u["dept"] == "동물생명공학전공"
    assert u["gradKeys"] == ["checks", "dropped", "gpaOk", "grades", "manual", "rowOk", "target", "teps", "versions"]
    # grad 칸은 통째로 바꾼다(지운 성적이 서버에 남지 않게). updated 는 시간표를 올린 때라(update200) 아직 없는 문서일 때만 같이 쓴다
    assert u["write"] == {"path": "users/me", "keys": ["grad", "updated"], "opts": ["mergeFields"]}
    assert r["bUpload"]["write"] == {"path": "users/me", "keys": ["grad"], "opts": ["mergeFields"]}
    d = r["download"]
    assert d["grad"] is True and d["grades"] == {"2025-1|M1": "A+", "2025-1|M2": "B0"} and d["dept"] == "동물생명공학전공" and d["teps"] == {"scale": "new", "score": "412"}
    assert r["bUpload"]["server"] == ["2025-1|M1", "2025-2|M3"]  # B 에서 지운 성적은 서버에서도 빠진다
    assert r["aDownload"] == {"grad": True, "grades": ["2025-1|M1", "2025-2|M3"], "view": "taken"}  # A 에서도 빠지고 A 의 화면은 그대로
    m = r["merge"]
    assert m["server"] == {"2025-1|M1": "A0", "2025-2|M3": "A0", "2026-1|X": "B+", "2026-1|Y": "C+"} and m["same"] is True  # A 가 고친 M1 이 B 의 옛 값에 덮이지 않는다
    f = r["firstDevice"]
    assert f["grades"]["2024-2|Z"] == "B+" and f["grades"]["2025-1|M1"] == "F" and "2026-1|X" in f["grades"] and f["dept"] == "동물생명공학전공"
    assert r["noop"] == {"grad": False, "wrote": 0} and r["forgot"] is None and r["deleted"] is False


def test_read_less_helpers(r):
    """서버에서 덜 읽기의 순수 함수(update200): 서버가 그대로인지 아는 글(올린 판이 남긴 rev, 옛 판이 올렸으면 updated, 모르면 빈 글), 기기에 적어 둘 목록(합치기가 보는 칸만:
    이름과 강좌는 없다. 받지 못한 문서는 뺀다), 친구 사본에서 바뀐 학기만"""
    lean = r["lean"]
    assert lean["token"] == ["", "", "", "t:10.5", "r:x1", "t:11.0", "t:10.5"]
    sem = lean["index"][0]["sem"]
    t1 = {"id": "t1", "sem": sem, "updated": "2026-12-02", "primary": True, "shareOff": True, "shareAt": "2026-12-01"}
    t3 = {"id": "t3", "sem": sem, "updated": "2026-12-04", "deleted": True}
    assert lean["index"] == [t1, {"id": "t2", "sem": sem, "updated": "2026-12-03"}, t3]
    assert lean["after"] == [t1, {"id": "t2", "sem": sem, "updated": "2026-12-06", "deleted": True}, t3, {"id": "t5", "sem": sem, "updated": "2026-12-06"}]
    assert lean["fits"] == [True, True, False, False, False]
    assert lean["needs"] == [True, False, False]  # 기기 것이 서버 것보다 옛것이면 강좌까지 읽어야 한다
    assert lean["mark"] == [True, False, False]
    assert lean["changes"] == [[["2026-1", sem], [], ["2026-1", sem]], [[], [sem, "2025-2"], ["2026-1"]]]


def test_reads_sync():
    """서버에서 덜 읽기(update200, 무료 한도 하루 읽기 5만): 맞춘 뒤 서버에 있던 것을 기기에 적어 두고 다음에는 users/{uid} 하나만 읽는다. 수는 [읽기, 쓰기]. 덜 읽어도 다른 기기,
    옛 앱이 고친 것을 놓치지 않고, 읽고 쓰는 사이에 다른 기기나 탭, 로그아웃이 끼어들어도 잃거나 되살아나는 것이 없다"""
    if shutil.which("node") is None:
        pytest.skip("node 없음")
    run = subprocess.run(["node", str(ROOT / "tests" / "reads_sync_runner.mjs")], capture_output=True, text=True, encoding="utf-8", check=True)
    r = json.loads(run.stdout)
    # 시간표 셋(두 학기): 처음은 다 읽고 올린다(기한이 지난 초대 링크가 있는지도 이레에 한 번 본다, update278). 그대로면 읽기 하나, 고치면 그 시간표와 users 문서만 쓴다(친구 기능이 꺼져
    # 있으면 켰는지 하나 더 본다)
    assert (r["first"], r["again"], r["edit"], r["afterEdit"]) == ([5, 4], [1, 0], [2, 2], [1, 0])
    # 친구 기능을 켜면 다 읽고 학기마다 사본. 그 뒤로 대표를 고치면 그 학기 사본까지 셋, 대표가 아닌 것은 둘만 쓴다
    assert r["friendOn"] == [7, 2] and r["copies"] == ["2026-1", "2026-2"] and (r["friendAgain"], r["friendEdit"], r["otherEdit"]) == ([1, 0], [1, 3], [1, 2])
    assert r["copyNow"] == ["M.새것"] and r["theme"] == [1, 2] and r["look"] == "dark"
    assert r["open"] == [3, 0]  # 앱을 켤 때: 맞추기 하나, 친구 기능을 켰는지와 받은 요청(friendNews)
    assert r["news"] == [[1, [["p2", "닉p2"]]]] * 2 and r["newsBill"] == [3, 0]  # 받은 요청 하나와 링크로 온 사람 하나(그 사람의 닉네임은 1분 동안 다시 읽지 않는다)
    # 닉네임을 고친 때는 적지 않고, 1.0.2 까지 적은 것은 한 번 뗀다(쓰는 화면이 없는데 로그인한 남도 읽을 수 있는 자리다, 법무 12/17)
    assert r["trim"] == [4, 1] and r["profile"] == {"nick": "영표", "tag": r["profile"]["tag"], "handle": f"영표#{r['profile']['tag']}", "showSchool": True, "school": False}
    assert (r["nextDay"], r["nextDayAgain"]) == ([7, 0], [1, 0])  # 하루에 한 번은 다 읽는다
    # 다른 기기가 고치고 만들고 지운 것, 옛 앱(updated 만 바꾼다)이 고친 것이 온다
    assert r["inA"] == {"a1": "B 에서 고침", "b1": "B 에서 만듦", "a3": "지난 학기"} and r["fromB"][0] > 1 and r["fromBAgain"] == [1, 0] and r["oldApp"] == "옛 앱에서 고침"
    # 읽고 쓰는 사이에 다른 기기가 올렸다: 둘 다 남고, 다른 기기에서 끈 친구 사본이 다시 올라가지 않고, 되돌린 시간표도 남는다
    both = {"a1": "A 의 고침", "b1": "B 에서 만듦", "a3": "B 의 고침"}
    assert r["race"] == {"a": both, "server": {**both, "a2": None}} and r["raceB"] == both
    assert r["shareOff"] == {"copies": ["2026-1"], "a": True, "course": "M.또"}
    assert r["deleted"] == {"server": None, "b": False}
    undone = {**both, "a3": "그 사이에"}
    assert r["undone"] == {"a": undone, "b": undone, "server": {**undone, "a2": None}}
    assert r["older"][0] > 1 and r["olderTitle"] == "그 사이에"  # 기기 것이 서버 것보다 옛것이 되면 다 읽어 서버 것을 받는다
    assert r["busy"] == [["ok", "겹쳐도"], ["FAILED", "겹쳐도"], "자꾸 겹침", [1, 0]]  # 잇달아 겹치면 다시 해 보고, 끝내 안 되면 덮어쓰지 않고 다음에
    assert r["offline"] == ["OFFLINE", "offline", "자꾸 겹침"] and r["backOnline"] == "끊김"
    assert r["misfit"] is True and r["otherUser"] is True and r["forget"] == []  # 기록이 어긋나거나 다른 계정 것이면 믿지 않는다
    # 성적과 친구 이름도 같은 한 번 읽기를 쓰고, 그것만 고치면 updated 가 그대로라 다른 기기가 시간표를 다시 읽지 않는다
    assert (r["gradUp"], r["gradDown"]) == ([1, 2], [1, 0]) and r["grad"] == {"b": "B0", "name": "형", "sameUpdated": True}
    # 다른 기기에서 계정을 지웠으면 이 기기 것을 다시 올리지 않고 가입 단계로
    assert r["bSeen"] is None and r["gonePendingBefore"] is False and r["gone"] == ["JOINING", "idle", []] and r["gonePending"] is True and r["rejoined"] is True
    # 올라갔는데 답을 못 받았어도 올라간 것을 알아보고, 그 시간표를 지우면 지워진 채다
    assert r["lost"] == ["ok", "답을 늦게 받음", "OFFLINE", "답을 못 받음", None, None, []]
    # 관리자 시간을 닫는 데 서버가 답하지 않아도 로그아웃은 끝난다(4초까지만 기다린다)
    assert r["stuckLeave"] == ["ok", None, [4000]]
    # 탭 둘이나 한 화면에서 두 번이 겹치면 차례로: 올리는 것은 한 번(읽기 둘에 다음 것의 하나)이다. 자물쇠를 못 얻어도 맞추고, 하다가 난 오류를 자물쇠 탓으로 다시 하지 않는다
    assert r["tabs"] == [[3, 2], "탭에서", [3, 2], "한 화면에서 두 번", "자물쇠 없이", "OFFLINE", 1]
    # 맞추는 사이에 로그아웃하고 이 기기의 시간표를 지웠다: 그 맞추기는 아무것도 적지 않고 멈추고, 다시 로그인하면 서버 것이 다 온다(서버에서 지워진 것이 없다)
    leave = r["leave"]
    for name in ("first", "same", "full", "edit", "keep"):
        assert leave[name]["said"] == ["SIGNED_OUT signedOut"] and leave[name]["same"] is True, name
        assert leave[name]["kept"] == ([] if name != "keep" else ["inviteLook", "syncKnown", "syncLast", "syncSeen", "timetables@2026-1", "timetables@2026-2"]), name
    assert (leave["first"]["times"], leave["same"]["times"]) == (5, 1) and min(leave["full"]["times"], leave["edit"]["times"]) >= 5 and leave["title"].startswith("고치고 떠남 6")
    # 맞추는 사이에 계정을 지우면 맞추기가 끝난 뒤에 지워 서버에 남는 것이 없고, 그 뒤에 온 맞추기는 하지 않는다
    assert r["goneWhile"] == ["ok", "ok", "SIGNED_OUT", [], "signedOut"]
    js = (ROOT / "web" / "js" / "account.js").read_text(encoding="utf-8")
    assert "globalThis.navigator && globalThis.navigator.locks" in js and 'locks.request("ttw-sync"' in js


def test_edits_during_sync():
    """맞추는 사이나 끊긴 뒤에 화면에서 고쳐도 시간표가 사라지지 않는다(update201). 전에는 다른 기기에서 받은 시간표를 먼저 기기에 적고 화면에는 맨 끝에 알려서,
    그사이 화면에서 고치면 받은 것이 빠진 목록이 적히고 다음 맞추기가 그것을 모든 기기에서 지웠다. 서버에 닿는 자리마다 화면의 일, 끊김, 앱 꺼짐, 로그아웃을 끼워 본다"""
    if shutil.which("node") is None:
        pytest.skip("node 없음")
    run = subprocess.run(["node", str(ROOT / "tests" / "keep_lists_runner.mjs")], capture_output=True, text=True, encoding="utf-8", check=True)
    r = json.loads(run.stdout)
    for name in ("plain", "edit", "make", "drop", "undo", "unmake", "cut", "cutEdit", "cutMake", "dieUndo", "dieUnmake", "outUndo", "leave"):
        assert r[name]["places"] >= 4 and r[name]["bad"] == [], (name, r[name]["bad"][:1])
    # 시간표를 맞춘 뒤 나머지(친구에게 붙인 이름)에서 끊겼으면 받은 시간표는 적고 화면에 알린다(changed). 끊긴 것은 상태로 알리고 다음에 이어 올린다
    part = r["part"]
    assert (part["code"], part["state"], part["told"], part["names"]) == ("ok", "offline", True, []) and "x" in part["titles"] and r["partNext"] == ["idle", ["f1"]]
    # 저장 공간이 차서 안 적혔으면 맞췄다고 하지 않는다(맞췄다고 하면 다음에 '이 기기에서 지웠다'가 된다). 자리가 나면 다시 받는다
    assert r["full"] == ["FAILED", "error", "ok", True]
    assert r["grades"] == ["다른 기기,맞추는 사이,처음"] and r["names"] == ["f1,f2"]  # 성적과 친구 이름도 그사이 넣은 것이 덮이지 않는다
    assert r["keep"] == ["a2 b2 d1 x1", "a9 b2 d1 x1", "a2 b2 c9 d1 x1", "b2 d1 x1", "a2 b2 d1 n1 x1", "x1"]
    js = (ROOT / "web" / "js" / "account.js").read_text(encoding="utf-8")
    body = js.split("async function syncNow(")[1].split("\n}\n")[0]
    assert "await" not in body.split("const now = localLists(store)")[1]  # 기기에 적은 뒤로 화면이 다시 읽을 때까지 기다리지 않는다


def test_sign_up_step():
    """가입 때만 동의(update163, 사용자 12/1 '동의하는 거 받는 거는 회원가입 할 때만 받으면 되는 거잖아', 법무 12/1): 새 계정인지는 서버 자료(users·profiles)로
    가리고(isNew), 가입 단계를 쓰는 화면(useSignUp)에서는 가입하기 전까지 서버에 쓰지 않는다(JOINING). 가입하기는 users 문서만 만들고(동의 기록은
    CONSENT_FROM 부터), 취소는 서버 자료가 없을 때만 방금 생긴 계정을 지운다(못 보면 지우지 않는다). 가입 도중 꺼진 앱은 다음에 다시 가입 단계"""
    if shutil.which("node") is None:
        pytest.skip("node 없음")
    run = subprocess.run(["node", str(ROOT / "tests" / "signup_runner.mjs")], capture_output=True, text=True, encoding="utf-8", check=True)
    r = json.loads(run.stdout)
    assert r["first"]["isNew"] is True and r["syncOld"] == "ok"  # 가입 단계를 안 쓰는 화면(옛 판)은 그대로
    assert r["second"]["isNew"] is True and r["pending"] is True and (r["syncJoining"], r["nickJoining"]) == ("JOINING", "JOINING") and r["u2Before"] is False
    assert r["u2Doc"] == {"updated": {"ts": True}} and r["pendingAfter"] is False and r["syncAfter"] == "ok"  # 동의 기록은 CONSENT_FROM 전에는 아직
    assert r["again"]["isNew"] is False and r["cancelExisting"] == {"removed": False} and r["afterCancelExisting"] is None
    assert r["third"]["isNew"] is True and r["cancelNew"] == {"removed": True} and r["deleted"] == ["u3"] and r["afterCancelNew"] is None
    assert r["resume"] is True and r["failDelete"] == {"removed": False} and r["offlineCancel"] == {"removed": False} and r["offlinePending"] is False
    assert r["offlineSync"] == ["OFFLINE", "offline"]
    assert r["deletedEnd"] == ["u3"]
    assert r["invite"] == "https://archi142857.github.io/tt-wizard/f/#friend=%EC%98%81%ED%91%9C%23482193"  # 링크 미리보기 페이지 f/
    # 그날부터는 동의한 이용약관의 시행일과 서버 시각을 남긴다(update173: 처리방침 그다음 판을 12/3 에 올려 12/10 시행, 날은 한국 날짜)
    assert r["consentDoc"] == {"updated": {"ts": True}, "terms": "2026-12-10", "agreed": {"ts": True}}
    js = (ROOT / "web" / "js" / "account.js").read_text(encoding="utf-8")
    assert 'export const CONSENT_FROM = "2026-12-10";' in js and "const today = () => new Date(Date.now() + 9 * 3600 * 1000)" in js


def test_sdk_only_after_sign_in():
    """Firebase SDK(gstatic)는 이 기기에서 로그인한 적이 있을 때만 받는다(update115, 법무 11/15): 표시가 없으면 ready·onUser 는 '로그인 안 함',
    sync 는 SIGNED_OUT, 로그아웃은 SDK 없이. 표시 전 판에서 로그인한 기기(Firebase 저장소에 로그인 사용자가 있음)는 이어 가고,
    저장소만 있고 사용자가 없으면(Firebase 를 켜기만 했거나 로그아웃한 기기) 받지 않는다(update116)"""
    if shutil.which("node") is None:
        pytest.skip("node 없음")
    run = subprocess.run(["node", str(ROOT / "tests" / "lazy_runner.mjs")], capture_output=True, text=True, encoding="utf-8", check=True)
    r = json.loads(run.stdout)
    assert r["available"] is True and r["ready"] is None and r["onUser"] == [None] and r["sync"] == "SIGNED_OUT"
    assert r["signOut"] == "ok" and r["markAfterSignOut"] is None
    assert r["readyEmpty"] is None and r["markEmpty"] is None
    assert r["readyOld"] == "OFFLINE" and r["markOld"] == "1"  # 받으려 했다(시험에는 네트워크가 없다)


def test_restrictions_match():
    """이용 제한(update216, 이용약관 제8조②): 켜는 날, 임시 닉네임, 정지 날수, 사유가 규칙과 account.js, admin-core.js 에서 같다. 돌려 보는 것은 rules_test.mjs, account_e2e.mjs"""
    acc, core, rules = ((ROOT / p).read_text(encoding="utf-8") for p in ("web/js/account.js", "web/js/admin-core.js", "firebase/firestore.rules"))
    y, m, d = (int(x) for x in re.search(r'export const RESTRICT_FROM = "(\d{4})-(\d{2})-(\d{2})";', acc).groups())
    assert re.search(r"function restrictOpen\(\) \{\s*return (.+?);\s*\}", rules).group(1) == f"request.time >= timestamp.date({y}, {m}, {d}) - duration.value(9, 'h')"  # 한국 날짜 0시
    assert (y, m, d) == (2026, 12, 31)  # 처리방침과 이용약관 12/31 판 시행일. 시행일이 밀리면 같이 민다(법무 12/17)
    nick = re.search(r'export const TEMP_NICK = "(.+?)";', acc).group(1)
    assert re.search(r"function tempNick\(\) \{\s*return '(.+?)';\s*\}", rules).group(1) == nick == "임시 닉네임"
    assert 'import { firestore, readDoc, readDocs, limitsOn, TEMP_NICK, RESTRICT_WHY, FEEDBACK_HOURLY, INVITE } from "./account.js";' in core and "export { limitsOn, TEMP_NICK, RESTRICT_WHY };" in core and nick not in core.split("\nimport ")[1]
    days = json.loads(re.search(r"export const HOLD_DAYS = (\[.+?\]);", core).group(1))
    assert days == [7, 30] and f"d.days in {days}" in rules
    assert "return n is int && n >= 1 && n <= 6;" in rules and "why < 1 || why > 6" in core  # 이용약관 제6조의 호
    terms = (ROOT / "docs" / "legal" / "terms.md").read_text(encoding="utf-8")
    six = re.split(r"\n#+ ", terms.split("제6조", 1)[1])[0]
    assert "6. " in six and "7. " not in six
    # 본인에게 보이는 짧은 글도 여섯(라이팅 12/17). 관리자 화면의 기록 이름과 같은 표의 '번호 바꾸기'에 맞춘다
    assert json.loads(re.search(r"export const RESTRICT_WHY = (\[.+?\]);", acc).group(1)) == ["다른 사람, 학교, 기관 사칭", "욕설, 비방, 혐오, 성적인 표현", "다른 사람의 개인정보 노출",
                                                                                              "다른 사람의 계정 이용", "대량의 친구 요청이나 허위 신고", "과도한 자동 요청이나 서비스 방해"]
    assert 'rename: "임시 닉네임으로 바꾸기", hold: "이용 정지", both: "임시 닉네임과 이용 정지", free: "이용 제한 풀기"' in (ROOT / "web" / "js" / "admin.js").read_text(encoding="utf-8")
    # 정지된 동안 막는 것은 넷: 닉네임 정하기와 바꾸기(두 길), 친구 요청 보내기(초대 링크로 바로 친구가 되는 길도), 수락하기, 신고하기. 까닭은 본인이 늘 읽고, 남에게 보이는 프로필에는 적지 않는다.
    # 초대 링크는 미리 하는 수락이라, 정지된 사람은 새로 만들지 못하고(opened) 전에 만든 것으로도 친구가 되지 않는다(byLink)
    assert rules.count("!held(request.auth.uid)") == 4 and rules.count("&& nickOpen(uid)") == 2 and rules.count("!held(uid)") == 1
    assert rules.count("&& !held(to);") == 1 and rules.count("&& !held(d.uid);") == 1
    block = rules[rules.index("match /restrictions/{uid}"):rules.index("// ===== 찾는 열쇠")]
    assert "allow get: if isMe(uid) || isAdmin();" in block and "allow list: if isAdmin();" in block and "allow read" not in block and "allow write" not in block
    assert "(isMe(uid) && !existsAfter(profilePath(uid)))" in block  # 본인은 계정을 지울 때만 지운다
    assert acc.count("await heldBy(") == 3 and acc.count("throw held(now)") == 1 and 'err("HELD", { until: now.until, why: now.why, cause })' in acc
    assert 'last.delete(F.doc(db, "restrictions", uid));' in acc and "restrictSeen" in acc
    # 폰 알림(update219)도 같은 날 같은 시각부터 묻는다: 그 전의 처리방침에는 앱이 꺼져 있을 때의 접속이 없다(법무 12/17)
    start = int(datetime(y, m, d, tzinfo=timezone(timedelta(hours=9))).timestamp() * 1000)
    java, swift = (ROOT / "app" / p for p in ("android/app/src/main/java/com/ttwizard/app/LimitNews.java", "ios/App/App/LimitNews.swift"))
    assert f"static final long FROM = {start:_}L;" in java.read_text(encoding="utf-8") and f"static let from = {start:_}\n" in swift.read_text(encoding="utf-8")
    for p in (java, swift):
        assert f'"{nick}"' in p.read_text(encoding="utf-8"), p.name


def test_invite_links_match():
    """초대 링크(update278, 법무 12/27): 날수, 사람 수, 값의 꼴이 규칙과 account.js 에서 같다. 돌려 보는 것은 rules_test.mjs, account_e2e.mjs"""
    acc, rules = ((ROOT / p).read_text(encoding="utf-8") for p in ("web/js/account.js", "firebase/firestore.rules"))
    days, people = (int(x) for x in re.search(r"export const INVITE = \{ days: (\d+), people: (\d+) \};", acc).groups())
    assert (days, people) == (7, 10)
    part = rules[rules.index("match /requests/{id}"):rules.index("// ===== 하루 요청 수")]
    # 쓰는 때(byLink)와 다시 여는 때 둘 다 기한을 보고, 새로 열면 늘 같은 사람 수다
    assert [int(n) for n in re.findall(r"\.created \+ duration\.value\((\d+), 'd'\) > request\.time", part)] == [days, days]
    assert f"&& d.left == {people}\n" in part and f"// 만든 때부터 {days}일, {people}명까지다" in part
    assert f"code.matches('{re.search(r'const INVITE_CODE = /(.+?)/;', acc).group(1)}')" in part
    # 값을 아는 사람만 하나씩 읽고, 목록은 제 것만. 관리자는 기한이 지난 것만 목록으로 보고 지운다(살아 있는 것의 값을 알면 그 사람의 친구가 될 수 있다, 법무 12/27)
    links = part[part.index("match /invites/{code}"):part.index("match /inviteOf/{uid}")]
    assert re.findall(r"allow (?:get|list|read)[^;]*;", links) == ["allow get: if signedIn();", "allow list: if signedIn() && resource.data.uid == request.auth.uid;", "allow list: if isAdmin() && expired();"]
    assert f"return resource.data.created < request.time - duration.value({days}, 'd');" in links and "(expired() && logged(['links']))" in links and links.count("expired()") == 3
    core, ui = ((ROOT / "web" / "js" / f).read_text(encoding="utf-8") for f in ("admin-core.js", "admin.js"))
    clean = core.split("export async function cleanInvites(")[1].split("\n}")[0]
    assert "Date.now() - INVITE.days * DAY - HOUR" in clean and 'F.where("created", "<", past)' in clean and "const LINK_STEP = 4," in core  # 규칙은 묶음 하나에서 문서 20개까지: 링크 하나에 셋, 기록에 다섯
    assert ui.count("tidyLinks(board);") == 1 and ui.count("core.cleanInvites()") == 1 and 'links: "기한이 지난 초대 링크 자동 정리"' in ui  # 화면을 열 때 저절로, 누를 것 없이
    # 화면이 저절로 부르는 곳에서는 링크가 생기지 않는다: openInvite 를 부를 때만(미리 수락하는 것이라 알고 누른 때여야 한다)
    assert acc.count("tx.set(at(code), { uid, created: F.serverTimestamp(), left: INVITE.people })") == 1 and "openInvite(" not in acc.split("export async function openInvite(p)")[1]
    # 끊기, 막기, 계정 지우기, 기한이 지난 것을 볼 때 지운다(처리방침 제4조)
    for name in ("unfriend", "block", "closeInvite", "tidyInvite", "removeAccount"):
        assert "dropInvite(" in re.split(r"\n(?:export )?(?:async )?(?:function|const) ", acc.split(f"function {name}(")[1])[0], name


def test_admin_limit_card():
    """관리자 화면의 이용 제한 카드(update218, 디자인 211판, 사용자 12/17 '이대로'). 눌러 보는 것은 공유 폴더의 대역으로 한다(docs/account.md '대시보드')"""
    ui = (ROOT / "web" / "js" / "admin.js").read_text(encoding="utf-8")

    def fn(head):
        assert ui.count(head) == 1, head
        return ui[ui.index(head):].split("\n}")[0]
    # 회원 탭의 자리는 하나다: 명단이 열린 2026-12-24 에 그전의 자리(누구인지 적는 칸, 신고 여섯씩)를 지웠다
    people = fn("function paint() {").split('pane("people", ')[1].split('pane("admin"')[0]
    assert [x in people for x in ("membersCard()", "retagCard()", 'card("got"', 'card("limit", "이용 제한"', "reportsCard()", "orphansCard()")] == [True] * 6
    assert not [x for x in ("mine.list", "board.list", "core.membersOpen", "adm-retag-from") if x in ui]
    assert "ROWS = 10, LEAST = 5, REPORTS = 5, GOT = 3;" in ui
    for text in ("이용 제한은 12월 31일부터 쓸 수 있어요", "명단에서 회원을 고르면 쓸 수 있어요", "명단에서 회원을 골라 주세요", "임시 닉네임으로 바꾸기", "이미 임시 닉네임이에요", "정지는 위반이 반복되거나 심할 때만 써 주세요",
                 "처음이면 임시 닉네임부터예요", "사유 고르기", "사유를 골라 주세요", "임시 닉네임이나 이용 정지를 골라 주세요", "이용 정지 기간을 골라 주세요", "네 자리 번호를 쓰는 회원이에요. 번호부터 바꿔 주세요",
                 "이용을 제한하지 못했어요", "이용 제한을 풀지 못했어요", "임시 닉네임으로 바꿨어요", "이용 제한을 풀었어요", "지난 제한을 지웠어요", "정지 중", "제한하는 중", "푸는 중", "정말 제한하기", "정말 풀기"):
        assert f'"{text}"' in ui, text
    # 사유가 본인에게 어디서 보이는지. 안 보이는 옛 앱을 말하던 뒤 문장은 알림이 든 판이 모두에게 나간 뒤 뺐다(법무 12/17, 12/24)
    assert 'const TOLD = "본인에게 사유와 문의 주소가 보여요";' in ui
    # 두 번 눌러야 하고, 다른 것을 누르거나 고른 것이 바뀌면 처음으로. 서버에 부르는 곳은 하나다
    body = fn("async function restrict(form) {")
    assert body.index("if (!b.dataset.armed) {") < body.index("arm = setTimeout(disarm, 8000);") < body.index("    return;\n  }\n  if (hasty(b)) return;\n  clearTimeout(arm);") < body.index("core.restrict(p.uid, want)")
    assert ui.count("core.restrict(") == ui.count("core.free(") == 1 and "\n  disarm();\n" in fn("function wipe() {") and fn("async function act(k, b) {").count("disarm();") == 1
    assert 'else if (e.target.closest(\'[data-form="limit"]\')) wipe();' in ui
    # 첫 누름 뒤 0.7초 안의 누름은 세지 않는다: 더블클릭이나 누르고 있는 Enter 가 확인 글을 지나치지 않게(QA 12/18). 신고가 빠지고 다음 줄이 올라온 때도 같다
    press = fn("async function act(k, b) {")
    assert "const QUICK = 700;" in ui and body.count("b.drawn = Date.now();") == press.count("b.drawn = Date.now();") == 1 and press.index("if (hasty(b)) return;") < press.index("b.back(); //")
    assert 'if (k === "close" && hasty(board.reports)) return;' in press and fn("async function closeReport(b) {").index("paintReports();") < fn("async function closeReport(b) {").index("r.drawn = Date.now();")
    assert "(${want.why}호). 한 번 더 눌러 주세요" in body
    # 켜는 날은 account.js 한 곳(limitsOn)에서 온다. 제한하거나 푸는 동안에는 다른 사람을 고르지 못한다(답이 남의 카드에 적히지 않게)
    assert "on = core.limitsOn()" in fn("function paintLimit() {") and "if (working()) return;" in fn("function pick(r) {") and "if (working()) return;" in fn("async function findReported(b) {")


def test_feedback_send_and_rules_match():
    """의견 보내기(update176, 사용자 12/3 '앱 안에서 자동으로 제보, 제안 되도록', 받는 곳 '비공개 GitHub 이슈로'): account.js sendFeedback 과 규칙이 같은 값을 쓴다"""
    acc = (ROOT / "web" / "js" / "account.js").read_text(encoding="utf-8")
    rules = (ROOT / "firebase" / "firestore.rules").read_text(encoding="utf-8")
    m = re.search(r'export const FEEDBACK_FROM = (null|"(\d{4})-(\d{2})-(\d{2})");', acc)
    assert m, "FEEDBACK_FROM 꼴"
    gate = re.search(r"function feedbackOpen\(\) \{\s*return request\.time >= (.+?);\s*\}", rules).group(1)
    assert m.group(1) == '"2026-12-15"'  # 처리방침 12/15 판 시행일(update182)
    if m.group(1) == "null":
        assert gate == "timestamp.date(2099, 1, 1)"  # 켜는 날을 정하기 전에는 규칙도 먼 날(아무도 못 둔다)
    else:  # 한국 날짜 0시
        y, mo, d = (int(m.group(i)) for i in (2, 3, 4))
        assert gate == f"timestamp.date({y}, {mo}, {d}) - duration.value(9, 'h')"
    assert "export const FEEDBACK_HOURLY = 30;" in acc and "d.k <= 30)" in rules.split("function feedbackWindowOk()")[1].split("}")[0]
    assert 'export const FEEDBACK_LIMITS = { title: 60, what: 500, app: 160 };' in acc
    block = rules.split("match /feedback/{id}")[1].split("\n    }")[0]
    kinds = json.loads(re.search(r"export const FEEDBACK_KINDS = (\[.+?\]);", acc).group(1))
    assert kinds == ["bug", "idea", "source"] and f"data.kind in {kinds}".replace('"', "'") in block  # 앱, 규칙, 옮기는 작업이 같은 종류를 받는다
    sys.path.insert(0, str(ROOT / "scripts"))
    import feedback_mover
    assert list(feedback_mover.KINDS) == kinds
    assert "title.size() <= 60" in block and "what.size() <= 500" in block and "app.size() <= 160" in block and "'uid'" not in block
    # 이미지(update256, 사용자 12/15 '나중에 의견 보내기에 이미지 추가도 가능하도록 해줘'): 켜는 날과 장수, 바이트, 아직 안 옮긴 수가 앱과 규칙에서 같다. 처리방침에 적은 날과 같은지는 test_legal_pages.py 가 본다
    m = re.search(r'export const FEEDBACK_IMAGES_FROM = (null|"(\d{4})-(\d{2})-(\d{2})");', acc)
    gate = re.search(r"function feedbackImagesOpen\(\) \{\s*return request\.time >= (.+?);\s*\}", rules).group(1)
    assert m.group(1) == '"2026-12-27"'  # 법무 12/26(update262)
    assert gate == "timestamp.date({}, {}, {}) - duration.value(9, 'h')".format(*(int(m.group(i)) for i in (2, 3, 4)))
    assert "export const FEEDBACK_IMAGES = { count: 3, bytes: 200000, waiting: 10 };" in acc and 'const IMAGE_KINDS = ["bug", "idea"];' in acc
    fn = rules.split("function imageOk(b)")[1].split("match /feedbackLimit/{id}")[0]
    assert "b is bytes && b.size() > 0 && b.size() <= 200000" in fn and "d.imgs.size() <= 3" in fn and "d.kind in ['bug', 'idea']" in fn and "feedbackImagesOpen()" in fn
    room = rules.split("match /feedbackLimit/{id}")[1].split("\n    }")[0]
    assert "id == 'img' && feedbackImagesOpen()" in room and "request.resource.data.k <= 10" in room and "allow delete" not in room
    assert 3 * 200000 + 4096 < 1048576  # 문서 하나의 한도(1MiB) 안에 세 장과 글이 든다
    assert "(!('imgs' in request.resource.data) || imagesOk(request.resource.data, id))" in block
    assert "allow create:" in block and "allow read" not in block and "allow update" not in block and "allow delete" not in block


def test_feedback_client_runner():
    """가짜 Firestore 로 sendFeedback: 켜는 날, 고르기, 자르기, 한 시간 칸(30), 기기 시계가 틀릴 때 한 번 더, 연결 없음"""
    if shutil.which("node") is None:
        pytest.skip("node 없음")
    run = subprocess.run(["node", str(ROOT / "tests" / "feedback_runner.mjs")], capture_output=True, text=True, encoding="utf-8", check=True)
    o = json.loads(run.stdout)
    assert o["off"] == [False, {"code": "OFF"}]
    assert o["sent"] == {"on": True, "keys": ["app", "at", "kind", "title", "what"], "what": "내 시간표 탭이 비어 있어요", "at": True, "gate": [1, True]}  # 계정, uid 없음
    assert o["bad"] == [{"code": "BAD_KIND"}, {"code": "EMPTY"}] and o["cut"] == [60, 500, 160, 2]
    assert o["source"] == ["source", "[출처] 동물생명공학전공 · 졸업논문", True, True, "NO_URL", "NO_URL", "NO_URL", "NO_URL"]
    assert o["limit"] == {"code": "LIMIT"} and o["newWindow"] == 1 and o["skew"] == 6
    assert o["offline"] == {"code": "OFFLINE"} and o["navOffline"] == {"code": "OFFLINE"} and o["imagesOffline"] == {"code": "OFFLINE"}


def test_feedback_images_runner():
    """의견에 이미지(update256, 켜는 날은 처리방침 그다음 판 시행일): 켜는 날, 종류, 장수와 크기, 아직 안 옮긴 수, 아이폰 앱, 그림 줄이기"""
    if shutil.which("node") is None:
        pytest.skip("node 없음")
    run = subprocess.run(["node", str(ROOT / "tests" / "feedback_runner.mjs")], capture_output=True, text=True, encoding="utf-8", check=True)
    o = json.loads(run.stdout)
    assert o["imagesOff"] == o["imagesLater"] == [False, {"code": "IMAGES_OFF"}] and o["imagesAlone"] is False
    assert o["images"] == {"on": [True, True, False, False], "sizes": [3, 200000], "first": [7, 7, 7], "room": [1, True, 2, True, 2], "hour": 3, "plain": False}  # 글만 보낸 의견에는 칸이 없다
    assert o["imagesBad"] == ["BAD_IMAGE"] * 6 + ["IMAGES_OFF"] and o["imagesFull"] == ["LIMIT_IMAGES", True] and o["imagesAgain"] == [2, 6]
    assert o["imagesShell"] == [False, False, True, True]
    s = o["shrink"]  # 너비, 높이, 바이트, 꼴, 들어 있는 바이트 값(가짜 그림은 모두 231), 그려 본 수, 바탕색 수, 남은 주소(0), 비운 캔버스(0)
    assert s["phone"] == [1052, 2280, 134319, "image/jpeg", "231", 1, 1, 0, 0]
    assert s["photo"] == [1155, 866, 180041, "image/jpeg", "231", 4, 1, 0, 0]  # 안 들면 다음 크기와 질로
    assert s["small"][:2] == [300, 200] and s["small"][5] == 1  # 키우지 않는다
    assert s["long"][1] == 8192 and s["long"][2] <= 200000 and s["long"][5] == 1
    assert s["full"][:6] == [1000, 1000, 200000, "image/jpeg", "231", 1] and s["over"][:6] == [1000, 1000, 187501, "image/jpeg", "231", 2]  # 한 장의 한도까지, 1바이트라도 넘으면 다음 질로
    assert s["noise"] == s["broken"] == s["half"] == s["white"] == s["empty"] == s["blank"] == ["BAD_IMAGE", 0, 0]
    assert s["refused"] == s["paper"] == s["phone"]  # 다 불러온 큰 사진에 decode() 만 실패하는 옛 웹뷰(update272)
