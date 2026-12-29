// 로그인·기기 간 동기화·친구 시간표 — 백엔드 update110(사용자 11/14 '로그인이랑 친구 시간표도 지금 작업 시작하라고', 16일 데모데이).
// Firebase: Authentication(구글 로그인), Cloud Firestore(서울 asia-northeast3). SDK 는 로그인을 쓸 때만 gstatic 에서 받는다(앱 첫 화면에 넣지 않음).
// 설정 값은 web/js/firebase-config.js(배포 때 GitHub 변수 FIREBASE_WEB_CONFIG 로 채운다. 저장소에는 null). 없으면 available() 이 false.
// 서버 규칙은 firebase/firestore.rules(남의 시간표는 못 읽고, 친구 사본은 친구만). 순수 셈(합치기·사본·닉네임)은 sync.js. 자세한 건 docs/account.md.
//
// 화면이 부르는 것(모두 Promise. 실패는 Error 에 code: NO_CONFIG·OFFLINE·SIGNED_OUT·NOT_FOUND·SELF·BLOCKED·NOT_FRIEND·ALREADY(이미 친구)·BAD_NICK·
//   APP_LOGIN(앱이 옛 판이라 앱 안 로그인이 없음)·NO_ACCOUNT(폰에 구글 계정이 없거나 이 앱 서명이 Firebase 에 없음)·CANCELLED·FAILED·
//   TOO_YOUNG(아이폰 앱: 애플이 알려 준 나이대로는 로그인할 수 없다, update285)·
//   IN_APP_BROWSER(앱 안 브라우저라 구글 로그인이 안 된다. app 에 inapp.js 의 이름이 붙는다, update276)·
//   JOINING(가입 단계를 쓰는 화면에서 가입을 마치기 전, update163)·HELD(이용이 정지된 동안, update216. until 과 why 가 붙는다, 아래 restriction)):
//   available()                    로그인을 쓸 수 있나(설정이 있나). 동기
//   ready()                        → user | null   지금 로그인 상태(앱을 켤 때 이어진다)
//   onUser(cb)                     → 끊기 함수. cb(user | null). user = { uid, email(애플 계정은 빈 글), name, school(snu.ac.kr 계정. 화면 글은 '학교 계정(snu.ac.kr)'), way('google' | 'apple') }
//   loginWays()                    → ['google'] | ['google', 'apple']   이 기기에서 쓸 수 있는 로그인(동기). 버튼의 차례는 화면이 정한다(아이폰 앱은 애플이 위, 사용자 12/17). 아이폰 앱만 둘이다(update209):
//                                  구글 로그인이 있는 앱은 애플 로그인도 있어야 한다(App Store 심사 지침 4.8). 웹과 안드로이드는 구글뿐이라, 애플로 만든 계정은 거기서 쓸 수 없다
//   signIn(way = 'google')         → user | null(취소)   웹: 구글 창, 앱: 폰의 구글 계정 고르기(TTW_APP.googleSignIn, update111), 아이폰 앱: 시스템의 로그인 창.
//                                  way 'apple' 은 아이폰의 Apple 로그인 창이다(TTW_APP.appleSignIn, update209). 구글로 만든 계정과 애플로 만든 계정은 서로 다른 계정이다.
//                                  user.isNew: 처음 만드는 계정이다(이 계정의 서버 자료 users·profiles 가 없다. Firebase isNewUser 는 안 쓴다, 법무 12/1)
//   useSignUp(on = true)           가입 단계를 쓰는 화면이 켠다(update163, 사용자 12/1 '동의하는 거 받는 거는 회원가입 할 때만'). 켜면 서버 자료가 없는 계정은
//                                  finishSignUp() 전까지 서버에 쓰지 않는다(sync·닉네임·친구·신고가 JOINING). 끄면 지금처럼(앱 옛 판·시험)
//   signUpPending(store?)          → true | false   로그인돼 있는데 서버 자료가 없다(가입 도중 앱이 꺼졌다): 화면이 가입 단계를 다시 띄운다. 모르면(연결 없음) false.
//                                  store 를 주면 이 기기에서 맞춘 적이 있는 계정은 서버에 묻지 않는다(update200, 켤 때마다 읽기 둘)
//   finishSignUp({ terms }?)       가입하기: 서버에 계정 자리(users/{uid} 의 updated)를 만들고 쓰기를 연다. 동의 기록(약관 시행일 terms, 서버 시각)은
//                                  CONSENT_FROM(처리방침 그다음 판 시행일) 부터 남긴다(법무 12/1). 그 전에는 terms 를 받아도 남기지 않는다
//   cancelSignUp()                 → { removed }   취소·떠나기: 서버 자료가 없을 때만 방금 생긴 계정을 지우고(removed) 로그아웃한다. 서버 자료가 있으면 로그아웃만.
//                                  못 지운 계정은 정해진 작업이 지운다(scripts/cleanup_signups.py, 하루 한 번, 만든 지 하루 지난 것)
//   signOut()                      기기 자료는 그대로
//   appleCut()                     → true | false   아이폰 설정에서 이 앱과 Apple 계정의 연결을 끊었으면 로그아웃하고 true(update209, 법무 12/17). 화면은 앱을 열 때와 다시 앞으로 올 때 부르고,
//                                  true 면 까닭을 알린다. 서버 자료는 그대로다: 다시 로그인하면 쓰던 계정으로 들어오고, 지우려면 그 뒤에 계정 삭제를 누른다. 모르면(연결 없음) false
//   deleteAccount({ store }?)      서버의 시간표·프로필·친구·친구 사본과 계정을 지운다(기기 자료는 그대로). 로그인한 지 3분이 넘었으면 지우기 전에 다시 로그인을 묻고,
//                                그 창을 닫으면 아무것도 지우지 않는다(CANCELLED, update202). 애플 계정은 늘 다시 묻는다: 애플과의 연결을 끊으려면 방금 로그인한 코드가 있어야 한다(update209).
//                                store 를 주면 이 기기에 둔 이 계정의 친구 이름도 지운다(update166, 법무 12/2 '계정 삭제 때 같이')
//   sync(store)                    store = { get(k), set(k, v), keys(), remove?(k) }(화면의 기기 저장소, 'ttw.' 를 뗀 열쇠) → { changed: [학기], uploaded, downloaded, grad }
//                                  기기 시간표('timetables@<학기>')와 서버를 합쳐 둘 다 맞추고, 친구 기능을 켰으면 친구 사본도 올린다.
//                                  기기에는 맨 끝에 한 번만 적고, 맞추는 사이에 화면에서 고친 것은 지킨다(update201). 화면은 끝나자마자 changed 의 학기를 기기에서 다시 읽는다.
//                                  시간표는 맞췄는데 나머지(졸업 요건 자료, 친구 이름)에서 막히면 실패가 아니다: 결과를 주고, 막힌 것은 syncStatus 의 state(offline, error)로 알린다
//                                  GRAD_SYNC_FROM(처리방침 그다음 판 시행일 2026-12-10, update173) 부터는 졸업 요건 자료(기기 'grad'·'dept')도 맞춘다(update168).
//                                  grad: 서버 것을 받아 기기 'grad'·'dept' 를 바꿨다(화면은 졸업 요건과 학과·학번을 다시 그린다).
//                                  gradAsk: 이 기기에 이미 넣은 졸업 요건 자료가 있어 처음 올리기 전에 물어야 한다(법무 12/2 ②: [맞추기] [이 기기에만] → setGradSync)
//                                  gradOff: 다른 기기에서 [지우기]로 계정의 맞추기를 꺼서 이 기기도 껐다(update172. 기기 자료는 그대로, 고른 값은 'local')
//                                  names: 이 기기의 친구 이름이 서버 것과 맞추며 바뀌었다(update174, NAMES_SYNC_FROM 부터. 친구 목록을 다시 그릴 때)
//                                  서버 시간표는 하루 한 번과 다른 기기가 올렸을 때만 다 읽고, 그 밖에는 문서 하나만 읽어 그대로인지 본다(update200)
//                                  겹쳐 부르면 하나씩 차례로 한다(다른 탭과도). 맞추는 사이에 로그아웃하면 기기에 적지 않고 SIGNED_OUT
//   gradSyncChoice(store)          → 'sync' | 'local' | null   이 기기에서 이 계정의 졸업 요건 자료를 맞출지 고른 것(update169). null 은 아직 안 고름
//   setGradSync(store, mode, { removeServer }?)  mode 'sync'(맞추기) | 'local'(이 기기에만). 'local' 만이면 [남겨 두기](이 기기만 끔, 디자인 178판),
//                                  removeServer 를 주면 [지우기]: 계정의 졸업 요건 자료를 지우고 꺼짐 표시를 둬서 다른 기기도 다음 sync 에서 끈다(update172).
//                                  꺼진 뒤 'sync' 로 다시 켜면 이 기기 자료와 계정 자료를 합친다(mergeGrad). 고른 것은 나중에 바꿀 수 있다(법무 12/2 ②)
//   syncStatus(store?)             → { state: 'idle'|'syncing'|'offline'|'error'|'signedOut', last: ISO | null }(마지막으로 맞춘 때, 동기화 줄 '방금'·'3분 전')
//   onSyncStatus(cb)               → 끊기 함수. cb(syncStatus()) 를 바로 한 번, 바뀔 때마다
//   forget(store)                  이 기기의 맞추기 기록(지난번 서버에 있던 id·마지막 시각)을 지운다. 로그아웃·계정 삭제 때 기기 시간표를 지우면 같이 부른다
//                                  (안 지우면 다시 로그인할 때 '이 기기에서 지운 시간표'로 보고 서버 것을 지운다)
//   profile()                      → { nick, tag, showSchool } | null(친구 기능을 아직 안 켬). tag 는 계정 번호(여섯 자리).
//                                  옛 네 자리 번호면 이때 새 번호를 받는다(못 받으면 이번엔 옛 번호 그대로)
//   setNick(nick, { showSchool }?) → { nick, tag, showSchool }   2~12자 한글·영문·숫자·밑줄. 거르는 말이면 BAD_NICK(problem).
//                                  번호는 처음 정할 때 한 번 받고, 닉네임을 바꿔도 그대로다. 닉네임을 바꾸면 예전 '닉네임#번호'로는 못 찾는다.
//                                  showSchool 은 처음 true
//   friends({ store }?)            → { friends, incoming, outgoing, blocked, joined, invite } 앞의 다섯은 각 [{ uid, nick, tag, school }](school: 그 사람이 보이게 둔 snu.ac.kr 계정).
//                                joined 는 내 초대 링크로 와서 바로 친구가 됐는데 아직 알리지 않은 사람(friends 에도 있다. 알렸으면 seenJoined), invite 는 살아 있는 내 초대 링크
//                                { code, until(ISO), left(더 받을 수 있는 사람 수) } | null(update278).
//                                store(기기 저장소)를 주면 친구 줄마다 alias(내가 붙인 이름 | null, update166)를 달고 보이는 이름(alias 가 있으면 그것) 차례로 둔다.
//                                nick 은 늘 친구가 정한 닉네임이다: 신고, 링크, 이미지처럼 남에게 가는 곳에는 nick 을 쓴다(법무 12/2).
//                                친구가 아니게 됐거나(끊음, 막음) 친구가 닉네임을 바꾼 이름은 이때 지운다(사용자 12/2 '친구가 설정한 이름으로')
//   friendNews()                   → { profile, incoming, joined }   켤 때와 돌아왔을 때: profile() 과 받은 요청 수(빨간 점), 초대 링크로 온 사람(friends 의 joined 와 같다).
//                                  friends() 보다 훨씬 덜 읽는다(update200)
//   setFriendName(store, uid, name) → { uid, nick, tag, alias }   친구에게 내가 붙일 이름(나만 봄, 12자, 보이지 않는 글자는 뺌). 빈 글이거나 친구 닉네임과
//                                같으면 지운다(alias null). 친구가 아니면 NOT_FRIEND. 기기에 두고, 처리방침 그다음 판 시행일(NAMES_SYNC_FROM)부터 sync 가
//                                서버 users/{uid} 의 names 와 맞춘다(법무 12/2, update174. 다른 기기에 바로 보이게 하려면 sync 를 한 번)
//   find('영표#482193')             → { uid, nick, tag, school }   닉네임#번호로 찾은 사람. 닉네임이 지금 닉네임과 다르거나 번호만이면 NOT_FOUND
//                                  (화면은 '닉네임이나 번호가 맞지 않아요'만 보이고 지금 닉네임은 보이지 않는다, 법무 11/17)
//   request('영표#482193', { code }?) → { uid, accepted }. 예전 초대 링크의 '닉네임#0420' 도 된다. 상대가 먼저 보낸 요청이 있으면 그걸 수락한다(accepted: true).
//                                  code 는 초대 링크의 k(update278): 살아 있는 링크면 상대가 다시 수락하지 않아도 바로 친구가 된다(accepted: true). 아니면 지금처럼 요청을 보낸다(false).
//                                  이미 보냈으면 그대로, 이미 친구면 ALREADY. 하루 요청 수 제한은 없다(update138 에 넣었다가 사용자 11/17 22:54 '20개 제한 없애기로 했음
//                                  이름이랑 같이 식별하는 걸로 바꿔서', update139)
//   accept(uid) · decline(uid) · cancel(uid) · unfriend(uid, { store }?) · block(uid, { store }?) · unblock(uid)
//                                unfriend·block 에 store 를 주면 그 친구에게 붙인 이름도 지운다(안 줘도 다음 friends({ store }) 가 지운다).
//                                둘 다 살아 있는 내 초대 링크도 거둔다: 끊은 사람이 전에 받은 링크로 다시 들어오지 않게(update278, 처리방침 제4조)
//   friendTimetables(uid)          → [{ sem, items, look? }](새 학기가 앞). items 는 sync.js friendItems 꼴, look 은 친구 기기의 테마.
//                                    옛 판이 올린 사본에는 시간표 이름(title, update157 전)이나 고친 때(updated, update181 전)가 남아 있을 수 있다(다음에 올릴 때 통째로 바뀐다)
//                                  ('light'·'dark'·'xmas', update141. 옛 판 사본에는 없다). 친구가 아니면 NOT_FRIEND
//   openInvite({ nick, tag })      → { link, until, left }   초대 링크를 연다(update278, 사용자 12/27, 법무 12/27): 지금부터 INVITE.days 일 동안 INVITE.people 명까지, 이 링크로 온 사람은
//                                  내가 다시 수락하지 않아도 친구가 된다. 링크를 만들거나 QR 코드를 띄우는 버튼을 눌렀을 때만 부른다(그 곁에 사람 수와 날수, 서로 시간표를 본다는 글이 있어야 한다).
//                                  기한 안에 다시 부르면 같은 링크를 그때부터 새로 세고, 기한이 지났거나 자리가 찼으면 새 링크다. 열지 못하면(연결 없음, 이용 정지, 규칙을 게시하기 전)
//                                  실패가 아니라 요청만 보내는 지금까지의 링크를 준다(until null, left 0)
//   closeInvite()                  내 초대 링크를 거둔다(없으면 그대로). 이미 받은 사람은 그때부터 친구 요청만 보낸다
//   invitation('영표#482193', code) → { until, left } | null   그 초대 링크로 지금 바로 친구가 될 수 있나. 묻는 글을 정할 때(가입을 마치기 전에도 된다). 닉네임#번호가 지금 것과 다르면 null
//                                  (사용자 11/17 '현재 닉네임과 다르면 초대 발송이 안되는 걸로')
//   seenJoined([uid])              초대 링크로 온 사람을 알렸다: 표시를 지워 다른 기기에서 또 알리지 않는다. 화면은 알리고 바로 부른다(처리방침 제4조)
//   inviteLink({ nick, tag }, code?) → 'https://archi142857.github.io/tt-wizard/f/#friend=닉네임%23482193'(링크 미리보기 페이지 f/, update163.
//                                  # 뒤는 메신저 서버가 못 봐서 링크 종류마다 주소를 나눈다. 받는 쪽은 경로를 보지 않는다). code 를 주면 뒤에 '&k=…'(옛 판 앱은 friend 만 읽어 요청을 보낸다)
//   reportLink({ nick, tag })      → 닉네임 신고 메일 주소(mailto)
//   tagLink({ nick, tag })         → 번호 바꾸기 부탁 메일 주소(mailto, 본문 두 줄 TAG_MAIL_BODY). 번호는 고를 수 없고 부탁한 사람만 관리자가 바꿔 준다
//   isAdmin()                      → true | false   관리자 문서(admins/{uid})가 있는 계정인가: 웹 계정 화면에 '관리자 화면' 버튼을 띄울지(update140).
//                                  관리자 일(번호 바꿔 주기·신고·정리·관리자 더하기)은 비밀번호로 잠금을 푼 동안만 되고 web/js/admin-core.js 에 있다(앱 묶음에는 없다)
//   firestore()                    → { uid, db, F }   같은 로그인으로 Firestore 를 쓴다(웹 관리자 화면 admin-core.js 만 쓴다)
//   report({ uid, nick, tag }, reason, note?) → { id }   닉네임 신고(앱 안 목록). reason: 'nick'(부적절한 닉네임)·'impersonation'(사칭)·'stranger'(모르는 사람의 친구 요청)·
//                                  'other'. note 는 200자까지. 같은 사람은 하루 한 번(넘으면 ALREADY). 켜는 날은 처리방침 11/30 판 시행일 2026-11-30(그때까지 메일 신고, update145)
//                                  신고를 읽고 처리하는 것은 관리자 화면(admin-core.js reports·closeReport). 처리하고 1년 지나면 콘솔에서 지운다
//   restriction({ store, fresh }?) → null | { rename, hold, why, until }   이용 제한(update216, 이용약관 제8조②. RESTRICT_FROM 부터). 화면은 친구 화면과 계정 화면을 열 때 부르고, null 이 아니면 맨 위에
//                                  알린다. rename: 지금 닉네임이 관리자가 붙인 임시 닉네임(TEMP_NICK)이다. 새 닉네임을 정하면 없어진다. hold: 이용이 정지됐다(until 까지, ISO. 아니면 null).
//                                  why: 사유, 이용약관 제6조의 호 1~6(짧은 글은 RESTRICT_WHY[why - 1]). 정지된 동안에는 친구 요청 보내기와 수락, 닉네임 바꾸기, 닉네임 신고가 HELD({ until, why })로 막힌다.
//                                  제한이 없는 계정은 하루 한 번만 서버에 묻는다(store 를 주면 앱을 껐다 켜도). fresh 를 주면 바로 묻는다. 연결이 없으면 아는 대로(모르면 null).
//                                  rename 인데 화면이 옛 닉네임을 보이고 있으면 profile() 을 다시 부른다(앱을 켜 둔 사이에 바뀐 것)
//                                  앱에서는 꺼져 있어도 폰 알림으로 한 번 알린다(update219, 아래 '폰 알림으로도 알리기'). 그 알림이 먼저 알았으면 하루가 안 지났어도 다시 묻는다

import FIREBASE from "./firebase-config.js";
import { inAppBrowser } from "./inapp.js";
import { mergeTimetables, keepEdits, friendCopies, nickProblem, parseHandle, handleKey, randomNumber, isNumber, newerSemFirst, cleanFriendName, applyFriendNames, mergeFriendNames,
  syncToken, remoteIndex, indexAfter, indexFits, needsRemote, copyMark, copyChanges,
  gradPart, stableJson, gradHasData, mergeGrad, knownFields, withNewer, GRAD_FIELDS, DEPT_FIELDS } from "./sync.js";
import { parseList, serialize, STORE_KEYS } from "./timetables.js";

export const SDK_URL = "https://www.gstatic.com/firebasejs/12.19.0"; // Firebase JS SDK(Apache-2.0). 판을 올리면 docs/account.md 도
export const APP_URL = "https://archi142857.github.io/tt-wizard/";
export const REPORT_MAIL = "sanger.lee138@gmail.com"; // 정보 화면의 개발자 메일과 같다
const SYNC_KEY = "syncKnown"; // 기기 저장소: { uid, ids, sent?, cut? }(지난번 맞춘 뒤 서버에 있던 시간표 id. 쓰다가 끊겼으면 올리려던 것과 지우려던 것도: 서버에 닿았는지 모른다)
const LAST_KEY = "syncLast"; // 기기 저장소: { uid, at }(마지막으로 맞춘 때, update112)
const SEEN_KEY = "syncSeen"; // 기기 저장소: { uid, token, day, docs, shared }(지난번 맞춘 뒤 서버에 있던 것, 아래 '시간표 맞추기', update200)
const GRAD_KEY = "gradSync"; // 기기 저장소: { uid, rev(지난번 맞출 때 서버 grad 의 rev), base(그때 맞춘 졸업 요건 자료), fields(그때 이 앱이 알던 칸 수) }(update168, 274)
const LIMIT_KEY = "restrictSeen"; // 기기 저장소: { uid, at }(이 계정에 이용 제한이 없는 것을 마지막으로 본 때, update216)
const INVITE_KEY = "inviteLook"; // 기기 저장소: { uid, at }(기한이 지난 내 초대 링크가 있는지 다음에 볼 때, update278)
const gradChoiceKey = (uid) => `gradSyncChoice@${uid}`; // 기기 저장소: 'sync' | 'local'(이 계정의 졸업 요건 자료를 이 기기에서 맞출지, update169)

let fb = null;
let injected = null; // 시험용: { sdk: { app, auth, firestore }, config, connect, gradSyncFrom(졸업 요건 맞추기를 켜는 날, update168) }
let apps = 0;

/** 시험(node·에뮬레이터)에서 SDK 와 설정을 넣는다. 켜는 날(gradSyncFrom, consentFrom)을 주지 않으면 꺼진 채다(update173: 날이 들어간 뒤에도
 *  시험이 날짜에 따라 달라지지 않게. 앱은 configure 를 부르지 않아 GRAD_SYNC_FROM, CONSENT_FROM 을 쓴다) */
export function configure({ sdk = null, config = null, connect = null, gradSyncFrom = null, consentFrom = null, namesSyncFrom = null, feedbackFrom = null, feedbackImagesFrom = null, restrictFrom = null, locks = null } = {}) {
  injected = { sdk, config, connect, gradSyncFrom, consentFrom, namesSyncFrom, feedbackFrom, feedbackImagesFrom, restrictFrom, locks };
  fb = null;
  signUp = null; // 가입 단계 기록(update163)은 사람마다
  limit = { uid: "", at: 0, doc: null, temp: false };
  shown = { uid: "", nick: "" };
  cards.clear();
  apps += 1;
}

const conf = () => (injected && injected.config) || FIREBASE;
export const available = () => !!(conf() && conf().apiKey && conf().projectId);

function err(code, extra = {}) {
  const e = new Error(code);
  e.code = code;
  Object.assign(e, extra);
  return e;
}

const inApp = () => !!(globalThis.Capacitor && globalThis.Capacitor.isNativePlatform && globalThis.Capacitor.isNativePlatform());

async function load() {
  if (fb) return fb;
  if (!available()) throw err("NO_CONFIG");
  const [appM, authM, fsM] = injected && injected.sdk
    ? [injected.sdk.app, injected.sdk.auth, injected.sdk.firestore]
    : await Promise.all([import(`${SDK_URL}/firebase-app.js`), import(`${SDK_URL}/firebase-auth.js`), import(`${SDK_URL}/firebase-firestore.js`)])
      .catch(() => { throw err("OFFLINE"); });
  const { googleClientId, googleIosClientId, ...options } = conf();
  const app = appM.initializeApp(options, injected ? `ttw-test-${apps}` : "ttw");
  // 앱(웹뷰)은 구글 창을 못 띄워 폰의 계정 고르기 → id 토큰으로 들어온다: 창·리다이렉트 처리 없이(인증 iframe 을 부르지 않게)
  const auth = inApp() && !injected ? authM.initializeAuth(app, { persistence: authM.indexedDBLocalPersistence }) : authM.getAuth(app);
  const db = fsM.getFirestore(app);
  if (injected && typeof injected.connect === "function") await injected.connect({ auth, db, authM, fsM });
  fb = { app, auth, db, A: authM, F: fsM };
  return fb;
}

// 서버에서 읽기(update194, QA 12/15). SDK 의 getDoc 과 getDocs 는 서버에 안 닿으면 오류 대신 이 기기에 남은 것을 줄 때가 있다(목록은 대개 빈 목록).
// 그것을 서버의 것으로 믿으면 친구에게 붙인 이름을 지우고, 다른 기기에서 고친 시간표를 이 기기 것으로 덮어쓴다. 그래서 읽는 일은 모두 여기를 거쳐
// 서버에서만 받고, 서버에 안 닿으면 OFFLINE 이다. navigator.onLine 만으로는 모른다(앱은 늘 참이었고, 와이파이에 붙어 있어도 서버에는 안 닿을 수 있다)
const unreachable = (e) => { throw e && e.code === "unavailable" ? err("OFFLINE", { cause: e }) : e; };
export const readDoc = (F, ref) => F.getDocFromServer(ref).catch(unreachable);
export const readDocs = (F, query) => F.getDocsFromServer(query).catch(unreachable);
/** 규칙이 막아 읽을 수 없는 문서(지운 계정, 나를 막은 사람)는 null 로 넘어가는 자리의 catch. 서버에 안 닿았거나(OFFLINE) 서버가 받아 주지 않은 것(하루 한도를
 * 넘긴 resource-exhausted 같은 것, update198)은 '없음'이 아니라 오류 그대로: 끊지 못한 친구를 끊었다고 하거나 계정을 지우며 닉네임 열쇠를 남기지 않게 */
const orNull = (e) => { if (e && e.code === "permission-denied") return null; throw e; };

const APPLE = "apple.com";
/** 무엇으로 로그인하는 계정인가. 애플 계정은 이메일을 받지 않아서 구글 계정과 합쳐지는 일이 없다(아래 apple) */
const wayOf = (u) => (((u && u.providerData) || []).some((p) => p && p.providerId === APPLE) ? "apple" : "google");
// 학교 계정 표시는 구글 계정에만(법무 12/17)
const schoolMail = (u) => !!(u && wayOf(u) === "google" && u.emailVerified !== false && /^[^@\s]+@snu\.ac\.kr$/i.test(u.email || ""));
const userOf = (u) => (u ? { uid: u.uid, email: u.email || "", name: u.displayName || "", school: schoolMail(u), way: wayOf(u) } : null);

// Firebase SDK 는 이 기기에서 로그인한 적이 있을 때만 받는다(법무 11/15 'SDK 를 로그인 때만 gstatic 에서', update115): 로그인하면 표시(MARK)를 두고
// 로그아웃·계정 삭제 때 지운다. 표시가 없으면 ready()·onUser 는 SDK 없이 '로그인 안 함'이고, signIn() 이 그때 받는다.
// 표시를 두기 전 판에서 로그인한 기기는 Firebase 가 남긴 저장소(firebaseLocalStorageDb)에 로그인한 사용자가 있을 때만 이어 간다(update116: 저장소는
// Firebase 를 한 번 켜기만 해도 생기고 로그아웃해도 남아서, 있는지만 보면 로그아웃한 기기도 늘 받았다. 처리방침 12절 '로그인하지 않으면 접속하지 않습니다').
const MARK = "ttw.signedIn";
const pending = new Set(); // 로그인 전에 붙은 onUser: 로그인하면 붙인다
function marked() {
  if (injected && injected.connect) return true; // 에뮬레이터 시험
  try { return !!globalThis.localStorage && globalThis.localStorage.getItem(MARK) === "1"; } catch { return false; }
}
function setMark(on) {
  try { if (on) globalThis.localStorage.setItem(MARK, "1"); else globalThis.localStorage.removeItem(MARK); } catch { /* 저장소가 막혀도 로그인은 된다 */ }
  if (!on) watch(null);
}
/** Firebase 가 기기에 둔 로그인 사용자가 있나(firebaseLocalStorageDb 의 firebaseLocalStorage 에 'firebase:authUser:' 열쇠). 없는 저장소는 만들지 않는다 */
async function storedUser() {
  const idb = globalThis.indexedDB;
  if (!idb || typeof idb.databases !== "function") return false;
  const dbs = await idb.databases();
  if (!dbs.some((d) => d && d.name === "firebaseLocalStorageDb")) return false;
  return new Promise((resolve) => {
    const req = idb.open("firebaseLocalStorageDb");
    req.onupgradeneeded = () => { try { req.transaction.abort(); } catch { /* 그사이 지워졌으면 만들지 않는다 */ } };
    req.onerror = () => resolve(false);
    req.onsuccess = () => {
      const db = req.result;
      const done = (v) => { try { db.close(); } catch { /* 닫혀 있음 */ } resolve(v); };
      try {
        if (!db.objectStoreNames.contains("firebaseLocalStorage")) return done(false);
        const keys = db.transaction("firebaseLocalStorage", "readonly").objectStore("firebaseLocalStorage").getAllKeys();
        keys.onsuccess = () => done((keys.result || []).some((k) => String(k).startsWith("firebase:authUser:")));
        keys.onerror = () => done(false);
      } catch { done(false); }
    };
  });
}
async function wanted() {
  if (fb || marked()) return true;
  try {
    if (await storedUser()) { setMark(true); return true; }
  } catch { /* 모르면 로그인 안 함으로 */ }
  return false;
}

async function me() {
  if (!(await wanted())) throw err("SIGNED_OUT");
  const { auth } = await load();
  if (!auth.currentUser) throw err("SIGNED_OUT");
  return auth.currentUser.uid;
}

export async function ready() {
  if (!(await wanted())) { watch(null); return null; }
  const { auth } = await load();
  if (typeof auth.authStateReady === "function") await auth.authStateReady();
  if (auth.currentUser) watch(auth.currentUser);
  else setMark(false); // 표시는 있는데 로그인 사용자가 없다(로그인해 둔 것이 풀렸거나 update115 가 빈 저장소를 보고 둔 표시): 다음부터 받지 않는다
  return userOf(auth.currentUser);
}

export function onUser(cb) {
  let off = null, closed = false;
  const attach = () => {
    pending.delete(attach);
    load().then(({ auth, A }) => {
      if (closed) return;
      off = A.onAuthStateChanged(auth, (u) => { if (u) watch(u); else setMark(false); cb(userOf(u)); }); // 사용자가 없으면 표시를 지운다(ready 와 같다)
    }).catch(() => cb(null));
  };
  wanted().then((yes) => {
    if (closed) return;
    if (yes) attach();
    else { pending.add(attach); watch(null); cb(null); }
  });
  return () => { closed = true; pending.delete(attach); if (off) off(); };
}


const onIphone = () => inApp() && typeof globalThis.Capacitor.getPlatform === "function" && globalThis.Capacitor.getPlatform() === "ios";
const appleOk = () => inApp() && !!globalThis.TTW_APP && typeof globalThis.TTW_APP.appleSignIn === "function";
export function loginWays() {
  if (!appleOk()) return ["google"];
  return (conf() || {}).googleIosClientId ? ["google", "apple"] : ["apple"]; // iOS 클라이언트 ID 를 아직 안 넣은 배포에서는 구글 버튼이 눌러도 안 되는 버튼이 된다
}
let appleCode = null; // { uid, code, at }: 방금 애플로 로그인하며 받은 코드. 계정을 지울 때 애플과의 연결을 끊는 데만 쓰고 저장하지 않는다(5분 뒤에는 못 쓴다)
let cutByUs = ""; // 계정을 지우며 애플과의 연결을 끊는 중인 uid: 이것은 설정에서 끊은 것이 아니다(appleCut)

/** 앱이 받은 토큰으로 들어가거나(다시) 확인한다 */
async function enter(auth, A, cred, reauth) {
  try {
    return reauth ? await A.reauthenticateWithCredential(auth.currentUser, cred) : await A.signInWithCredential(auth, cred);
  } catch (e) {
    if (e && /network/.test(e.code || "")) throw err("OFFLINE");
    throw err("FAILED", { cause: e });
  }
}

/** 애플 자격 얻기(아이폰 앱, update209). 닫으면 null. 애플에서는 이름도 이메일도 받지 않는다(AuthPlugin.swift 가 범위를 비운다).
 *  이메일을 받으면 Firebase 가 이메일이 같은 구글 계정과 합치는데, 학교 구글 계정(snu.ac.kr)은 애플 쪽에 밀려나 웹과 안드로이드에서 그 구글 계정으로
 *  못 들어오게 된다(Firebase 문서 Users 의 '믿는 제공자': 구글은 gmail.com 만, 애플은 늘). 그래서 두 로그인은 늘 서로 다른 계정이다 */
async function apple(reauth = false) {
  const { auth, A } = await load();
  if (!appleOk()) throw err("APP_LOGIN");
  let r;
  try {
    r = await globalThis.TTW_APP.appleSignIn();
  } catch (e) {
    throw err("FAILED", { cause: e });
  }
  if (!r || !r.idToken) return null;
  const got = await enter(auth, A, new A.OAuthProvider(APPLE).credential({ idToken: r.idToken, rawNonce: r.nonce }), reauth);
  appleCode = r.code ? { uid: got.user.uid, code: r.code, at: Date.now() } : null;
  cutByUs = "";
  return got;
}

/** 이 앱과 애플 계정의 연결을 끊는다(심사 지침 5.1.1: 계정을 지우면 애플의 토큰도 거둔다). 아직 로그인돼 있을 때 부른다.
 *  Firebase 의 주소를 바로 부른다: JS SDK 의 revokeAccessToken 은 웹에서 받은 토큰만 받고, 아이폰에서 받는 것은 코드다.
 *  안 되어도 계정은 지운다(사용자가 설정 > Apple 계정 > 'Apple로 로그인'에서 끊을 수 있다) → 끊었나 */
async function leaveApple(user) {
  const c = appleCode;
  appleCode = null;
  if (!c || !user || c.uid !== user.uid || Date.now() - c.at > 5 * 60e3) return false;
  cutByUs = user.uid;
  try {
    const idToken = await user.getIdToken();
    const r = await globalThis.fetch(`https://identitytoolkit.googleapis.com/v2/accounts:revokeToken?key=${encodeURIComponent(conf().apiKey)}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ providerId: APPLE, tokenType: "CODE", token: c.code, idToken }),
    });
    return !!r.ok;
  } catch {
    return false;
  }
}

/** 아이폰 설정 > Apple 계정 > 'Apple로 로그인'에서 이 앱과의 연결을 끊었나. 끊었으면 로그아웃한다(애플이 그렇게 안내한다). 저절로 지우지는 않는다: 지우면 되돌릴 수 없고,
 *  다시 로그인하면 쓰던 계정으로 들어온다(법무 12/17). 애플이 보는 번호는 Firebase 가 로그인 방법(providerData)에 둔 것이라 따로 저장하지 않는다 */
export async function appleCut() {
  const app = globalThis.TTW_APP;
  if (!inApp() || !app || typeof app.appleCut !== "function") return false;
  const who = () => (fb && fb.auth.currentUser) || null;
  const user = await ready().then(who, () => null);
  const p = ((user && user.providerData) || []).find((x) => x && x.providerId === APPLE);
  if (!p || !p.uid || !(await app.appleCut(p.uid).catch(() => false))) return false;
  if (!who() || who().uid !== user.uid || cutByUs === user.uid) return false; // 그사이 나갔거나 다른 계정으로 들어왔다. 또는 계정을 지우는 중이다
  await signOut();
  return true;
}

/** 그 계정의 로그인 창을 다시 띄운다 → 닫으면 null */
const askAgain = (user) => (wayOf(user) === "apple" ? apple(true) : google(true));

/** 구글 자격 얻기: 앱은 폰의 계정 고르기(id 토큰), 웹은 구글 창. 앱 안 브라우저에서는 끝까지 갈 수 없는 창이라 띄우지 않는다(update276) */
async function google(reauth = false) {
  const host = inAppBrowser();
  if (host) throw err("IN_APP_BROWSER", { app: host });
  const { auth, A } = await load();
  if (inApp()) {
    const app = globalThis.TTW_APP;
    if (!app || typeof app.googleSignIn !== "function") throw err("APP_LOGIN");
    const clientId = (onIphone() ? conf().googleIosClientId : conf().googleClientId) || ""; // 아이폰은 iOS 클라이언트 ID(update209)
    if (!clientId) throw err("NO_CONFIG");
    let r;
    try {
      r = await app.googleSignIn({ clientId });
    } catch (e) {
      throw err(e && ["NO_ACCOUNT", "NO_CONFIG", "OFFLINE"].includes(e.code) ? e.code : "FAILED", { cause: e });
    }
    if (!r || !r.idToken) return null;
    return enter(auth, A, A.GoogleAuthProvider.credential(r.idToken), reauth);
  }
  const provider = new A.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    return reauth ? await A.reauthenticateWithPopup(auth.currentUser, provider) : await A.signInWithPopup(auth, provider);
  } catch (e) {
    if (e && /popup-closed|cancelled-popup|user-cancelled/.test(e.code || "")) return null;
    if (e && /network/.test(e.code || "")) throw err("OFFLINE");
    throw err("FAILED", { cause: e });
  }
}

/** 애플이 알려 준 나이대로는 로그인할 수 없는 나이인가(아이폰 앱, update285). 미국 몇 개 주의 법이 묻고 따르게 한다: '만 14세 이상이에요'를 켰어도 이 답이 먼저다(법무 12/28).
 *  답은 어디에도 적지 않는다. 계정을 지우려고 다시 로그인할 때(askAgain)는 묻지 않는다: 누구든 제 계정은 지울 수 있어야 한다 */
const tooYoung = () => (globalThis.TTW_APP && typeof globalThis.TTW_APP.tooYoung === "function" ? globalThis.TTW_APP.tooYoung() : false);

export async function signIn(way = "google") {
  if (onIphone() && (await tooYoung())) throw err("TOO_YOUNG");
  const r = way === "apple" ? await apple() : await google();
  if (!r) return null;
  setMark(true);
  // 처음 만드는 계정인가: 서버 자료로 가린다(지우기가 실패해 남은 인증 계정도 다음 로그인 때 다시 가입 단계로, 법무 12/1). 못 보면 새 계정으로 본다
  // (가입하기는 users 문서에 merge 로 쓰고, 취소는 서버 자료가 없을 때만 지워서 있는 계정이 잘못 지워지지 않는다)
  const isNew = await hasServerData(r.user.uid).then((x) => !x, () => true);
  signUp = { uid: r.user.uid, pending: isNew };
  for (const attach of [...pending]) attach(); // 로그인 전에 붙은 onUser 를 이제 붙인다
  return { ...userOf(r.user), isNew };
}

// ---------------------------------------------------------------- 가입 단계(update163, 사용자 12/1 '동의하는 거 받는 거는 회원가입 할 때만 받으면 되는 거잖아')
// Google 로그인을 먼저 하고, 처음 만드는 계정이면 같은 카드에서 만 14세·이용약관 확인을 받는다(디자인 175판). 법무 12/1: 새 계정인지는 서버 자료로 가리고,
// 가입 전에는 서버에 아무것도 쓰지 않고, 떠나면 바로 로그아웃하고 지운다. 동의 기록은 users/{uid} 에 약관 시행일 글과 서버 시각 둘만, 처음 한 번
// (처리방침 그다음 판 시행 뒤부터: CONSENT_FROM). 가입 도중 남은 인증 계정은 scripts/cleanup_signups.py 가 하루 한 번 지운다(늦어도 5일 안, 법무 12/1)

export const CONSENT_FROM = "2026-12-10"; // 동의 기록을 남기기 시작하는 날('YYYY-MM-DD', 처리방침 그다음 판 시행일: 12/3 에 올림, update173). null 이면 남기지 않는다
let signUpOn = false; // 가입 단계를 쓰는 화면인가(useSignUp)
let signUp = null; // { uid, pending }: 이 계정에 서버 자료가 없는지 본 것(로그인·signUpPending 때 한 번, finishSignUp·cancelSignUp 이 고친다)

export function useSignUp(on = true) {
  signUpOn = !!on;
}

/** 이 계정의 서버 자료가 있나: 시간표를 맞춘 적이 있거나(users/{uid}) 친구 기능을 켰다(profiles/{uid}) */
async function hasServerData(uid) {
  const { db, F } = await load();
  const [u, p] = await Promise.all([readDoc(F, F.doc(db, "users", uid)), readDoc(F, F.doc(db, "profiles", uid))]);
  return u.exists() || p.exists();
}

async function pendingFor(uid) {
  if (signUp && signUp.uid === uid) return signUp.pending;
  const pending = !(await hasServerData(uid));
  signUp = { uid, pending };
  return pending;
}

/** 이 기기가 이 계정과 맞추며 서버 자료를 본 적이 있나(syncSeen 의 token 은 users/{uid} 를 읽은 적이 있어야 생긴다): 가입을 마친 계정이다 */
const joined = (store, uid) => {
  const s = store && store.get(SEEN_KEY);
  return !!(s && s.uid === uid && s.token);
};

/** 서버에 쓰는 일 앞에: 가입 단계를 쓰는 화면에서 가입을 마치지 않은 계정이면 JOINING */
async function writer(store = null) {
  const uid = await me();
  if (signUpOn && !joined(store, uid) && (await pendingFor(uid))) throw err("JOINING");
  return uid;
}

export async function signUpPending(store = null) {
  if (!(await wanted())) return false;
  const { auth } = await load();
  if (typeof auth.authStateReady === "function") await auth.authStateReady();
  if (!auth.currentUser) return false;
  if (joined(store, auth.currentUser.uid)) return false;
  return pendingFor(auth.currentUser.uid).catch(() => false); // 연결이 없으면 모른다: 동기화가 다음에 다시 본다(쓰기 전에 writer 가 본다)
}

// 켜는 날은 한국 날짜다(update173: 전에는 UTC 날짜라 시행일 0~9시에 아직 꺼져 있었다). 시험은 configure 로 날을 준다
const consentFrom = () => (injected && injected.consentFrom !== undefined ? injected.consentFrom : CONSENT_FROM);
const today = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const consentOn = () => Boolean(consentFrom()) && today() >= consentFrom();

export async function finishSignUp({ terms = null } = {}) {
  const uid = await me();
  const { db, F, auth } = await load();
  const data = { updated: F.serverTimestamp() };
  if (terms && consentOn()) Object.assign(data, { terms: String(terms), agreed: F.serverTimestamp() });
  await F.setDoc(F.doc(db, "users", uid), data, { merge: true });
  signUp = { uid, pending: false };
  return userOf(auth.currentUser);
}

export async function cancelSignUp() {
  let removed = false;
  if (fb && fb.auth.currentUser) {
    const { auth, A } = fb;
    const u = auth.currentUser;
    const empty = await hasServerData(u.uid).then((x) => !x, () => false); // 모르면 지우지 않는다(있는 계정을 잘못 지우면 닉네임·친구가 주인 없이 남는다)
    if (empty) {
      await leaveApple(u);
      removed = await A.deleteUser(u).then(() => true, () => false);
    }
  }
  signUp = null;
  await signOut();
  return { removed };
}

const LOCK_MS = 4e3; // 로그아웃이 관리자 시간 닫기를 기다리는 가장 긴 시간
/** p 가 끝날 때까지, 길어도 ms 까지만 기다린다 */
const within = (ms, p) => new Promise((done) => { const timer = setTimeout(done, ms), end = () => { clearTimeout(timer); done(); }; p.then(end, end); });

export async function signOut() {
  leaves += 1;
  setMark(false);
  signUp = null;
  cards.clear();
  appleCode = null;
  if (!fb) return; // SDK 를 받은 적이 없다: 로그인한 적도 없다
  const { auth, A, db, F } = await load();
  // 웹 관리자 화면을 열어 둔 채 로그아웃하면 같은 기기의 다음 사람이 쓰지 못하게 관리자 시간을 먼저 닫는다(update140, 규칙의 '잠그기').
  // 서버가 답하지 않으면 더 기다리지 않고 나간다: 로그인이 없으면 그 시간도 쓸 수 없고, 30분이 지나면 저절로 끝난다
  if (!inApp() && auth.currentUser) await within(LOCK_MS, lockAdmin(auth.currentUser.uid, db, F));
  await A.signOut(auth);
  if (inApp() && globalThis.TTW_APP && typeof globalThis.TTW_APP.googleSignOut === "function") globalThis.TTW_APP.googleSignOut();
}

async function lockAdmin(uid, db, F) {
  const s = await readDoc(F, F.doc(db, "adminSessions", uid));
  const d = s.exists() ? s.data() : null;
  if (!d || !d.until || d.until.toMillis() <= Date.now()) return;
  const core = await import("./admin-core.js").catch(() => null); // 잠근 것도 관리자 기록에 남긴다(update195). 그 파일을 못 받으면 잠그기만
  if (core) await core.endSession({ uid, db, F }, d.n);
  else await F.setDoc(F.doc(db, "adminSessions", uid), { until: F.serverTimestamp(), proof: "", n: (d.n || 0) + 1 });
}

// ---------------------------------------------------------------- 시간표 맞추기

const semsOf = (store) => (store.keys() || []).map((k) => /^timetables@(\d{4}-[12SW])$/.exec(k)).filter(Boolean).map((m) => m[1]);

function localLists(store) {
  const lists = {};
  for (const sem of semsOf(store)) lists[sem] = parseList(store.get(`${STORE_KEYS.list}@${sem}`), sem);
  return lists;
}

// 동기화 상태(디자인 130판 동기화 줄: '방금'·'3분 전'·'14:05'·'맞추는 중'·'연결되면 맞춰요')
let status = { state: "idle", last: null, uid: null };
const listeners = new Set();
function setStatus(next) {
  status = { ...status, ...next };
  const view = syncStatus();
  for (const cb of listeners) { try { cb(view); } catch { /* 화면 쪽 오류는 무시 */ } }
}

export function syncStatus(store = null) {
  let last = status.last;
  if (!last && store) {
    const saved = store.get(LAST_KEY);
    if (saved && saved.at && (!status.uid || saved.uid === status.uid)) last = saved.at;
  }
  return { state: status.state, last: last || null };
}

export function onSyncStatus(cb) {
  listeners.add(cb);
  cb(syncStatus());
  return () => listeners.delete(cb);
}

const offline = () => typeof navigator !== "undefined" && navigator && navigator.onLine === false;
const unreached = (e) => Boolean(e && (e.code === "OFFLINE" || e.code === "unavailable")) || offline(); // 서버에 닿지 않아서 안 됐나

// 맞추기와 계정 지우기는 하나씩 차례로 한다(update200): 이 화면 안에서도, 같은 브라우저의 다른 탭과도(Web Locks. 탭끼리는 기기 시간표와 맞추기 기록을 같이 쓴다).
// 멈춘 탭이 자물쇠를 쥐고 있을 수 있어 TURN_MS 까지만 기다리고, 자물쇠가 없는 브라우저에서는 그냥 한다
const TURN_MS = 20e3;
let turn = Promise.resolve();
let leaves = 0; // 로그아웃과 forget 을 한 수: 맞추는 사이에 늘었으면 그 맞추기는 그만둔다(sync 의 left)
/** run 을 자물쇠를 쥔 채 한다. 결과는 놓기 전에 넘긴다: 놓은 뒤에 넘기면 그 틈에 화면이 다시 읽지 않은 옛 목록으로 고친 것을 적을 수 있다 */
async function locked(run) {
  const locks = injected ? injected.locks : globalThis.navigator && globalThis.navigator.locks;
  if (!locks) return run();
  return new Promise((resolve, reject) => {
    const wait = new AbortController(), timer = setTimeout(() => wait.abort(), TURN_MS);
    let began = false;
    const go = () => {
      began = true;
      clearTimeout(timer);
      const job = run();
      job.then(resolve, reject);
      return job.catch(() => {});
    };
    Promise.resolve().then(() => locks.request("ttw-sync", { signal: wait.signal }, go)).catch(() => { if (!began) go(); }); // 못 쥐었으면 그냥 한다
  });
}
function inTurn(run) {
  const job = turn.then(() => locked(run));
  turn = job.catch(() => {});
  return job;
}

export function forget(store) {
  leaves += 1;
  for (const k of [SYNC_KEY, SEEN_KEY, LAST_KEY, GRAD_KEY, INVITE_KEY]) {
    if (typeof store.remove === "function") store.remove(k);
    else store.set(k, null);
  }
  status = { state: "idle", last: null, uid: null };
  setStatus({});
}

export async function sync(store) {
  let uid;
  try {
    uid = await writer(store); // 가입을 마치기 전이면 JOINING(화면은 가입 단계를 띄운다, update163)
  } catch (e) {
    if (e && e.code === "SIGNED_OUT") setStatus({ state: "signedOut", last: null, uid: null });
    else if (e && e.code === "OFFLINE") setStatus({ state: "offline" });
    throw e;
  }
  const saved = store.get(LAST_KEY);
  setStatus({ state: "syncing", uid, last: status.uid === uid && status.last ? status.last : saved && saved.uid === uid ? saved.at : null });
  if (offline()) {
    setStatus({ state: "offline" });
    throw err("OFFLINE");
  }
  const mark = leaves, had = marked(), here = () => Boolean(fb && fb.auth.currentUser && fb.auth.currentUser.uid === uid);
  const left = () => mark !== leaves || !here() || (had && !marked()); // 그사이 로그아웃했거나(계정 삭제도. 다른 탭에서 했으면 로그인 표시가 먼저 없어진다) 기기 것을 지웠다
  try {
    const { failed, ...r } = await inTurn(() => syncNow(uid, store, left));
    const at = new Date().toISOString();
    store.set(LAST_KEY, { uid, at });
    setStatus({ state: !failed ? "idle" : unreached(failed) ? "offline" : "error", last: at });
    return r; // syncNow 가 기기에 적은 뒤로 기다리는 것이 없다: 화면이 고칠 틈 없이 바로 다시 읽는다
  } catch (e) {
    const code = e && e.code;
    if (left() || code === "SIGNED_OUT") { // 맞추는 사이에 떠났다: 무엇 때문에 멈췄든 로그아웃으로 본다
      setStatus({ state: here() ? "idle" : "signedOut", last: null, uid: null });
      throw err("SIGNED_OUT", { cause: e });
    }
    if (unreached(e)) {
      setStatus({ state: "offline" });
      throw err("OFFLINE", { cause: e });
    }
    setStatus({ state: code === "JOINING" ? "idle" : "error" }); // JOINING: 다른 기기에서 지운 계정이다(syncNow). 화면이 가입 단계를 띄운다
    throw code && /^[A-Z_]+$/.test(code) ? e : err("FAILED", { cause: e });
  }
}

// 서버에서 덜 읽기(update200): 맞춘 뒤 서버에 있던 것을 기기 syncSeen 에 적어 두고, 다음에는 users/{uid} 하나만 읽어 그대로인지 본다.
//   token   그때 users/{uid} 의 글(sync.js syncToken). 같으면 그사이 시간표를 올린 기기가 없다
//   docs    서버의 시간표 목록(remoteIndex: id, 학기, 고친 때, 지움, 대표, 친구에게 보이기). 이것과 합치면 되고, 강좌가 있어야 할 때만 다 읽는다
//   shared  서버에 있는 친구 사본의 지문 { 학기: copyMark }. 친구 기능을 켜지 않은 계정이면 null
//   day     마지막으로 다 읽은 날(한국 날짜). 어디서 놓친 것이 있어도 남지 않게 하루에 한 번은 다 읽는다
// 올릴 것이 있으면 시간표, users 문서, 친구 사본을 한 트랜잭션으로 쓴다: users 를 읽고 쓰는 사이에 다른 기기가 올렸으면 아무것도 쓰지 않고, 다 읽어 다시 합친다.
// 그래야 적어 둔 것이 서버와 어긋나지 않고, 다른 기기에서 '친구에게 보이기'를 끈 것을 모른 채 사본을 다시 올리지도 않는다
const TRIES = 5; // 올리는 사이에 다른 기기가 올렸을 때 다 읽어 다시 해 보는 수
const dataOf = (snap) => (snap.exists() ? snap.data() : null);

/** 지난번에 적어 둔 것. 이 계정의 것이고 오늘 다 읽은 적이 있고 syncKnown 과 맞을 때만. 아니면 null(다 읽는다) */
function readSeen(store, uid, known) {
  const s = store.get(SEEN_KEY);
  return s && s.uid === uid && s.token && s.day === kstToday() && Array.isArray(s.docs) && indexFits(s.docs, known) ? s : null;
}

// 화면(app.js)은 보던 학기의 목록을 들고 있다가 고칠 때마다 그 학기를 통째로 기기에 적고, sync 가 끝나야 기기 것을 다시 읽는다. 그래서 받은 시간표를 먼저 적어 두면 그사이나
// 나머지를 하다가 끊긴 뒤에 화면에서 고칠 때 받은 것이 빠진 채로 적히고, 다음 맞추기가 그것을 '이 기기에서 지웠다'로 보아 모든 기기에서 지운다(update201, 12/16 에 찾음).
// 기기에는 서버 일이 다 끝난 맨 끝에 한 번만 적고, 그사이 화면에서 고친 것은 지킨다(finish, sync.js keepEdits)
async function syncNow(uid, store, left) {
  const { db, F } = await load();
  const ref = F.doc(db, "users", uid), col = F.collection(db, "users", uid, "timetables"), terms = F.collection(db, "shared", uid, "terms");
  const saved = store.get(SYNC_KEY) || {};
  let mine = saved.uid === uid; // 이 계정의 맞추기 기록이 기기에 있나
  let known = mine && Array.isArray(saved.ids) ? saved.ids : null; // 이 계정과 맞춘 적이 없으면 null
  let sent = mine && Array.isArray(saved.sent) ? saved.sent : [], cut = mine && Array.isArray(saved.cut) ? saved.cut : []; // 지난번에 쓰다가 끊긴 것(note)
  const prev = store.get(LAST_KEY), prevAt = prev && prev.uid === uid ? Date.parse(prev.at) : NaN;
  const last = known && Number.isFinite(prevAt) ? new Date(prevAt - 60e3).toISOString() : ""; // 이 때까지 고른 것은 서버에 올라갔다(맞추는 동안 고른 것은 모르니 1분 앞)
  const seen = known ? readSeen(store, uid, known) : null;
  let user = null, all = null, done = null; // user: 마지막으로 읽은 users/{uid}, all: 다 읽은 서버 시간표(다 읽었을 때만), done: 맞춘 것
  // 그사이 로그아웃하거나 이 기기 것을 지웠으면(다른 탭에서 했으면 맞추기 기록이 없어졌다) 그만둔다. 이어 가면 빈 기기를 '이 기기에서 다 지웠다'로 적어, 다음에 로그인할 때 서버 것까지 지운다
  const still = () => {
    const cur = store.get(SYNC_KEY);
    if (left() || (mine && !(cur && cur.uid === uid))) throw err("SIGNED_OUT");
  };
  still();

  /** 서버에 있는 내 친구 사본의 지문. 친구 기능을 켜지 않았으면 null */
  const copiesNow = async () => ((await profile()) ? Object.fromEntries((await readDocs(F, terms)).docs.map((d) => [d.id, copyMark(d.data())])) : null);
  /** 기기 시간표를 지금 읽어 서버 목록(remote)과 합치고, 친구 사본에서 바꿀 것을 고른다(have: 서버에 있는 사본의 지문). 기기에는 적지 않는다(맨 끝의 finish) */
  const merge = (remote, have, lists = localLists(store)) => {
    still();
    const there = new Set(remote.filter((d) => !d.deleted).map((d) => d.id)), here = new Set(Object.values(lists).flat().map((t) => t.id));
    // 올리려던 것이 서버에 있으면 올라간 것이고, 지우려던 것이 기기에 있으면 그 뒤에 되돌린 것이다
    const base = [...(known || []), ...sent.filter((id) => there.has(id))].filter((id) => !(here.has(id) && cut.includes(id)));
    const m = mergeTimetables(lists, remote, base, undefined, { first: !known, last });
    const copies = have ? copyChanges(friendCopies({ ...lists, ...m.local }, friendLook()), have) : { set: [], drop: [], marks: null };
    const ids = (gone) => m.upload.filter((d) => !!d.deleted === gone).map((d) => d.id);
    return { ...m, lists, both: [...here].filter((id) => there.has(id)), send: ids(false).filter((id) => here.has(id)), drop: ids(true), copies,
      write: m.upload.length + copies.set.length + copies.drop.length > 0 };
  };
  /** 쓰기 바로 전에 올리려는 것(sent)과 지우려는 것(cut)을 적어 둔다. 답을 못 받으면 서버에 닿았는지 몰라서, 그 뒤에 이 기기에서 지우거나 되돌린 것을 다른 기기가 한 일로 볼 수 있다.
   *  받은 것을 고쳐 올릴 때(대표나 이름이 겹쳐서)는 적지 않는다: 아직 이 기기에 없어서, 적으면 다음에 '이 기기에서 지웠다'가 된다 */
  const note = (m) => {
    const add = (list, more) => [...new Set([...list, ...more])];
    if (known) known = add(known, m.both); // 양쪽에 다 있는 것은 맞춘 것이다
    sent = add(sent, [...(known ? [] : m.both), ...m.send]);
    cut = add(cut, m.drop);
    store.set(SYNC_KEY, { uid, ...(known ? { ids: known } : {}), sent, cut });
    mine = true;
  };
  /** 서버 시간표가 token 때 그대로면 합쳐서(get) 올린다. 그사이 바뀌었거나 합칠 수 없으면 null */
  const put = async (token, get) => {
    const id = newRev();
    let m = null;
    try {
      await F.runTransaction(db, async (tx) => {
        user = await tx.get(ref);
        m = syncToken(dataOf(user)) === token ? get() : null;
        if (!m) throw err("STALE");
        note(m);
        for (const d of m.upload) tx.set(F.doc(col, d.id), d);
        for (const c of m.copies.set) tx.set(F.doc(terms, c.sem), c);
        for (const sem of m.copies.drop) tx.delete(F.doc(terms, sem));
        if (m.upload.length) tx.set(ref, { updated: F.serverTimestamp(), rev: { id, at: F.serverTimestamp() } }, { merge: true });
      }, { maxAttempts: 3 });
    } catch (e) {
      if (e && (e.code === "STALE" || e.code === "aborted" || e.code === "failed-precondition")) return null;
      throw e;
    }
    return { ...m, token: m.upload.length ? `r:${id}` : token };
  };

  if (seen) {
    let have = seen.shared;
    const quick = () => { const lists = localLists(store); return needsRemote(lists, seen.docs) ? null : merge(seen.docs, have, lists); };
    let m = quick();
    if (m && !m.write) { // 올릴 것이 없다: 하나만 읽어 본다. 읽는 동안 고쳤을 수 있어 다시 합쳐 본다
      user = await readDoc(F, ref);
      m = syncToken(dataOf(user)) === seen.token ? quick() : null;
      if (m && !m.write) done = { ...m, token: seen.token };
    }
    if (m && !done) {
      if (!have) have = await copiesNow(); // 옛 판을 쓰는 기기에서 친구 기능을 켰을 수 있다(이 판은 켤 때 updated 를 바꿔 알린다, claimNumber)
      done = await put(seen.token, quick);
    }
  }
  const fresh = !!done && !done.write; // 방금 읽은 users/{uid} 뒤로 쓴 것이 없다
  for (let i = 0; !done; i++) {
    if (i === TRIES) throw err("FAILED"); // 다른 기기와 자꾸 겹친다: 덮어쓰지 않고 다음에 다시
    user = user || await readDoc(F, ref); // 시간표보다 먼저 읽은 것이어야 한다: 그 사이에 다른 기기가 올린 것은 다음에 글이 달라 다시 읽는다
    if (!user.exists()) { // 가입하면 생기는 문서가 없다: 다른 기기(나 탭)에서 계정을 지웠을 수 있다. 지운 것을 다시 올리지 않게 가입했는지부터 다시 본다
      dropKey(store, SEEN_KEY);
      signUp = null;
      await writer(store);
    }
    const token = syncToken(dataOf(user));
    const [docs, have] = await Promise.all([readDocs(F, col), copiesNow()]);
    all = docs.docs.map((d) => ({ ...d.data(), id: d.id }));
    const m = merge(all, have);
    done = m.write ? await put(token, () => merge(all, have)) : { ...m, token };
  }
  // 시간표를 맞췄으면 나머지(졸업 요건 자료, 친구 이름)가 막혀도 받은 시간표는 적고 화면에 알린다. 막힌 것은 상태(offline, error)로 알리고 다음 맞추기에서 다시 한다
  let failed = null;
  const rest = async (run) => {
    if (failed && unreached(failed)) return null; // 끊겼다: 나머지도 안 된다
    try { return await run(); } catch (e) { failed = failed || e || err("FAILED"); return null; }
  };
  const g = (gradSyncOn() && (await rest(() => syncGrad(uid, store, db, F, user, fresh)))) || { ask: false, off: false };
  const n = (namesSyncOn() && (await rest(() => syncNames(uid, store, db, F, user, fresh)))) || {};
  const look = await rest(() => tidyInvite(uid, store));
  // finish: 여기부터 화면이 다시 읽을 때까지 기다리지 않는다
  still();
  const now = localLists(store), changed = Object.keys(done.local);
  for (const sem of changed) {
    const k = `${STORE_KEYS.list}@${sem}`, put = serialize(keepEdits(done.lists[sem] || [], done.local[sem], now[sem] || []));
    store.set(k, put);
    if (stableJson(store.get(k)) !== stableJson(put)) throw err("FAILED"); // 저장 공간이 차면 조용히 안 적힌다: 맞췄다고 적으면 다음에 '이 기기에서 지웠다'가 된다
  }
  store.set(SYNC_KEY, { uid, ids: done.known });
  store.set(SEEN_KEY, { uid, token: done.token, day: all ? kstToday() : seen.day, docs: indexAfter(all ? remoteIndex(all, done.known) : seen.docs, done.upload), shared: done.copies.marks });
  if (look) store.set(INVITE_KEY, look);
  const grad = g.apply ? g.apply() : false, names = n.apply ? n.apply() : false;
  return { changed, uploaded: done.upload.length, downloaded: changed.length, grad, gradAsk: g.ask, gradOff: g.off, names, failed };
}

/** users/{uid} 에서 제 칸(grad, names)만 통째로 바꾼다(지운 것이 서버에 남지 않게: mergeFields 는 적은 칸만 쓰고 그 칸은 덮는다).
 *  updated 는 시간표를 올린 때라(syncToken) 건드리지 않고, 아직 없는 문서일 때만 같이 쓴다(update200. 전에는 늘 같이 써서, 성적만 고쳐도 시간표를 다 다시 읽게 된다) */
function setPart(F, ref, user, part) {
  const data = { ...part, ...(user && !syncToken(user) ? { updated: F.serverTimestamp() } : {}) };
  return F.setDoc(ref, data, { mergeFields: Object.keys(data) });
}

// ---------------------------------------------------------------- 친구에게 붙인 이름 맞추기(update174, 처리방침 그다음 판 제1조②, 제4조)
// 기기 'friendNames@<uid>' 를 users/{uid} 의 names 칸 { [친구 uid]: { name, base(그때 친구 닉네임), at } } 과 맞춘다(나만 읽고 쓴다, 규칙 그대로).
// 기기 'friendNamesSync@<uid>' = { base: 지난번 맞춘 names }. 친구마다 한쪽만 바뀌었으면 그쪽(지운 것도), 둘 다 바뀌었으면 at 이 나중인 것(sync.js mergeFriendNames).
// 처음 맞추는 기기는 둘 다 남긴다. 친구가 아니게 됐거나 닉네임이 바뀐 이름은 friends({ store }) 가 기기에서 빼고 다음 sync 에서 서버에서도 빠진다('확인되면 삭제').
// 계정을 지우면 users 문서와 같이 지워진다. 처리방침 그다음 판 시행일(NAMES_SYNC_FROM, 한국 날짜)부터, 그 전에는 지금처럼 기기에만
export const NAMES_SYNC_FROM = "2026-12-10";
const namesFrom = () => (injected && injected.namesSyncFrom !== undefined ? injected.namesSyncFrom : NAMES_SYNC_FROM); // 시험은 configure 로 날을 준다
const namesSyncOn = () => Boolean(namesFrom()) && kstToday() >= namesFrom();
const namesSyncKey = (uid) => `friendNamesSync@${uid}`;

// user: sync 가 읽은 users/{uid}, fresh: 방금 읽은 것인가(아니면 쓰기 바로 전에 다시 읽는다: 그사이 다른 기기가 고친 것을 덮지 않게, update200).
// 서버 일만 하고, 기기에 적는 것은 돌려주는 apply() 로 sync 맨 끝에 한다(그사이 기기에서 고친 것은 합친다, update201). apply() 는 기기 것이 바뀌었나를 돌려준다
async function syncNames(uid, store, db, F, user, fresh) {
  const local = readNames(store, uid);
  const saved = store.get(namesSyncKey(uid));
  const base = saved && typeof saved === "object" && saved.base && typeof saved.base === "object" ? saved.base : null;
  const ref = F.doc(db, "users", uid), doc = dataOf(user), raw = doc && doc.names !== undefined ? doc.names : null;
  const next = mergeFriendNames(local, raw, base);
  if (raw == null ? Object.keys(next).length > 0 : stableJson(next) !== stableJson(raw)) {
    if (!fresh) return syncNames(uid, store, db, F, await readDoc(F, ref), true);
    await setPart(F, ref, doc || {}, { names: next }); // 꼴이 틀린 값은 다듬은 것으로
  }
  return {
    apply: () => {
      const now = readNames(store, uid), put = stableJson(now) === stableJson(local) ? next : mergeFriendNames(now, next, local);
      const changed = stableJson(put) !== stableJson(now);
      if (changed) writeNames(store, uid, put);
      store.set(namesSyncKey(uid), { base: next });
      return changed;
    },
  };
}

// ---------------------------------------------------------------- 졸업 요건 자료 맞추기(update168, 사용자 12/2 '성적도 동기화해야지 고치자')
// 기기 'grad'(성적, 드랍, 다른 곳에서 들은 과목, 체크한 과목, 고른 판, 목표 평점, 졸업 평점 체크, 채운 요건 줄, 입학 때 TEPS, 졸업 학점에 넣을지 고른 대학원 과목)와 'dept'(학과와 학번)를
// users/{uid} 의 grad 칸 { grad, dept, updated(고친 때), rev(고칠 때마다 새 글), fields(올린 앱이 아는 칸 수) } 하나로(나만 읽고 쓴다, 규칙 그대로). 마지막으로 본 화면(view)은 보내지 않는다. 계정을 지우면 users 문서와 같이 지워진다.
// 서버에 두는 것은 처리방침 그다음 판 시행일부터(법무 답 뒤 GRAD_SYNC_FROM 에 그날, 한국 날짜). 그 전에는 지금처럼 기기에만.
// 한쪽만 바뀌었으면 그쪽을 따르고(지운 성적도 옮겨 간다), 둘 다 바뀌었으면 지난번 맞춘 값과 견줘 열쇠마다 합친다(sync.js mergeGrad: 한쪽만 고친 것은 그쪽,
// 둘 다 고친 것은 이 기기 것). 처음 맞추는 기기는 둘을 다 남긴다(겹치면 이 기기 것).
// 아무것도 넣지 않은 새 기기는 서버 것을 그대로 받는다.
// 법무 12/2 ②: '이 기기에만'이라고 듣고 넣은 값이라, 이 기기에 이미 자료가 있으면 처음 올리기 전에 한 번 묻는다(sync 의 gradAsk → 화면 [맞추기] [이 기기에만] →
// setGradSync). 고르기 전에는 서버에 아무것도 안 보내고 받지도 않는다. 자료가 없는 기기는 묻지 않고 맞춘다. 고른 것은 기기마다, 계정마다 둔다(gradSyncChoice@uid)
// 계정 꺼짐(update172, 디자인 178판 '[지우기]는 계정의 grad 칸을 지우고 모든 기기에서 맞추기를 꺼. 각 기기 자료는 남겨'): [지우기]는 grad 칸을 자료 대신
// 꺼짐 표시 { off: true, epoch, offAt, rev, updated } 로 바꾼다. 맞추던 기기는 다음 sync 에서 이것을 보고(빈 서버 값을 보고 제 자료를 지우거나 다시 올리지 않고)
// 제 맞추기를 끈다(gradOff). 그사이 다른 기기가 다시 켜서 자료가 올라갔어도 epoch 가 이 기기가 맞춘 때와 다르면 끈다. 새 기기도 꺼진 계정이면 끈다.
// 새로 생긴 칸(bachelor, given)을 모르는 나간 앱이 올리면 그 칸이 서버에서 없어진다. 지운 것이 아니니 지난번 맞춘 값에서 채워(sync.js withNewer) 다시 올린다(update274).
// 새 판이 나온 줄 모르고 열어 둔 웹 화면이 이 기기의 값에서 그 칸을 빼고 저장한 것도 같은 값으로 채우고, 채운 것을 기기에 다시 둔다(update286)
// 꺼진 뒤 이 기기에서 다시 켜면(setGradSync 'sync', offAt 보다 나중) 지난번 맞춘 값 없이 이 기기 자료와 계정 자료를 합치고(mergeGrad), 자료가 없어도 올려 꺼짐 표시를 푼다.
// 다시 올리는 자료에는 epoch 와 offAt 을 그대로 둔다(다음 [지우기]는 새 epoch)
export const GRAD_SYNC_FROM = "2026-12-10"; // 졸업 요건 자료를 서버와 맞추기 시작하는 날('YYYY-MM-DD', 한국 날짜, 처리방침 그다음 판 시행일: update173). null 이면 기기에만
const kstToday = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const gradFrom = () => (injected && injected.gradSyncFrom !== undefined ? injected.gradSyncFrom : GRAD_SYNC_FROM); // 시험은 configure 로 날을 준다
const gradSyncOn = () => Boolean(gradFrom()) && kstToday() >= gradFrom();

const newRev = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const dropKey = (store, k) => { if (typeof store.remove === "function") store.remove(k); else store.set(k, null); };

// user, fresh 는 syncNames 와 같다
async function syncGrad(uid, store, db, F, user, fresh) {
  const here = () => gradPart(store.get("grad"), store.get("dept")), raw = here();
  const choice = store.get(gradChoiceKey(uid));
  if (choice === "local") return { ask: false, off: false };
  const saved = store.get(GRAD_KEY), own = saved && saved.uid === uid ? saved : null;
  const mine = own && own.base ? own : null;
  const ref = F.doc(db, "users", uid), doc = dataOf(user);
  const g0 = doc ? doc.grad : null, g = g0 && typeof g0 === "object" ? g0 : null;
  const offMark = Boolean(g && g.off === true);
  const epoch = g && typeof g.epoch === "string" ? g.epoch : null, offAt = g && typeof g.offAt === "string" ? g.offAt : "";
  const resumed = Boolean(own && typeof own.resume === "string" && own.resume >= offAt); // 꺼진 뒤(또는 처음) 이 기기에서 켰다
  const missed = Boolean(mine && epoch && (mine.epoch || null) !== epoch); // 이 기기가 맞춘 뒤 다른 기기에서 [지우기]
  if ((offMark || missed) && !resumed) {
    if (!fresh) return syncGrad(uid, store, db, F, await readDoc(F, ref), true);
    store.set(gradChoiceKey(uid), "local"); // 이 기기도 끈다. 기기 자료는 그대로
    if (own) dropKey(store, GRAD_KEY);
    return { ask: false, off: true };
  }
  if (choice !== "sync") {
    if (gradHasData(raw)) return { ask: true, off: false }; // 처음 올리기 전에 묻는다
    store.set(gradChoiceKey(uid), "sync"); // 넣은 것이 없는 기기는 묻지 않고 맞춘다
  }
  const prev = resumed ? null : mine; // 다시 켰으면 지난번 맞춘 값 없이 합친다(지운 것으로 보지 않는다)
  const base = prev ? gradPart(prev.base.grad, prev.base.dept) : null, filled = (part) => (gradHasData(part) ? withNewer(part, knownFields(null), base) : part), local = filled(raw); // 통째로 없어진 값은 채우지 않는다(서버 것을 받는다)
  const sent = g && !offMark ? gradPart(g.grad, g.dept) : null, remote = sent && withNewer(sent, knownFields(g), base);
  const lh = stableJson(local), rh = remote ? stableJson(remote) : null;
  let next = local, up = false;
  if (!remote) up = gradHasData(local) || offMark; // 꺼진 계정을 다시 켜면 자료가 없어도 올려 꺼짐 표시를 푼다
  else if (lh === rh) next = local;
  else if (!gradHasData(local)) next = remote;
  else if (!gradHasData(remote)) up = true;
  else {
    // 이 기기의 앱이 그 칸을 모르던 때 맞췄으면 base 에 없다: rev 가 같아도 서버 것이 새것이다
    const localChanged = !base || stableJson(base) !== lh, remoteChanged = !prev || prev.rev !== (g.rev || null) || knownFields(prev) < knownFields(g);
    if (localChanged && !remoteChanged) up = true;
    else if (!localChanged && remoteChanged) next = remote;
    else { next = mergeGrad(local, remote, base); up = stableJson(next) !== rh; }
  }
  if (remote !== sent && stableJson(next) !== stableJson(sent)) up = true;
  let rev = g ? g.rev || null : null;
  if (up) {
    if (!fresh) return syncGrad(uid, store, db, F, await readDoc(F, ref), true);
    rev = newRev();
    // 꺼진 적이 있으면 epoch, offAt 은 그대로
    const g2 = { grad: next.grad, dept: next.dept, updated: new Date().toISOString(), rev, fields: GRAD_FIELDS.length, ...(epoch ? { epoch, offAt } : {}) };
    await setPart(F, ref, doc || {}, { grad: g2 });
  }
  const apply = () => {
    if (store.get(gradChoiceKey(uid)) !== "sync") return false; // 그사이 이 기기의 맞추기를 껐다
    const seen = here(), now = filled(seen), put = stableJson(now) === lh ? next : mergeGrad(now, next, local);
    const changed = stableJson(put) !== stableJson(seen);
    if (changed) {
      const cur = store.get("grad"), out = cur && typeof cur === "object" && !Array.isArray(cur) ? { ...cur } : {};
      for (const k of GRAD_FIELDS) delete out[k];
      store.set("grad", { ...out, v: out.v || 1, ...put.grad });
      if (Object.keys(put.dept).length) {
        const d = store.get("dept"), was = d && typeof d === "object" && !Array.isArray(d) ? { ...d } : {};
        for (const k of DEPT_FIELDS) delete was[k];
        store.set("dept", { ...was, v: was.v || 1, ...put.dept });
      }
    }
    store.set(GRAD_KEY, { uid, rev, base: next, fields: GRAD_FIELDS.length, ...(epoch ? { epoch } : {}) });
    return changed;
  };
  return { ask: false, off: false, apply };
}

export async function gradSyncChoice(store) {
  const uid = await me();
  const v = store && typeof store.get === "function" ? store.get(gradChoiceKey(uid)) : null;
  return v === "sync" || v === "local" ? v : null;
}

export async function setGradSync(store, mode, { removeServer = false } = {}) {
  if (mode !== "sync" && mode !== "local") throw err("FAILED");
  const uid = mode === "sync" || removeServer ? await writer() : await me();
  const choose = () => {
    const was = store.get(gradChoiceKey(uid)), saved = store.get(GRAD_KEY), own = saved && saved.uid === uid ? saved : null;
    store.set(gradChoiceKey(uid), mode);
    if (mode === "local") { if (own) dropKey(store, GRAD_KEY); }
    else if (was !== "sync") store.set(GRAD_KEY, { ...(own || {}), uid, resume: new Date().toISOString() }); // 켠 때: 꺼짐 표시보다 나중이면 다시 맞춘다
    return mode;
  };
  if (mode !== "local" || !removeServer) return choose();
  // [지우기](update172, 디자인 178판): 계정의 졸업 요건 자료를 지우고 꺼짐 표시를 둔다. 다른 기기는 다음 sync 에서 보고 맞추기를 끈다(기기 자료는 그대로).
  // 서버에 쓴 뒤에 이 기기를 끈다(못 쓰면 OFFLINE 이나 FAILED, 고른 값은 그대로). 하고 있는 맞추기가 끝난 뒤에 한다: 그 맞추기가 지운 자료를 다시 올리지 않게(update200)
  const { db, F } = await load();
  return inTurn(async () => {
    const id = newRev(), at = new Date().toISOString();
    try {
      await setPart(F, F.doc(db, "users", uid), null, { grad: { off: true, epoch: id, offAt: at, rev: id, updated: at } });
    } catch (e) {
      throw err(e && e.code === "unavailable" ? "OFFLINE" : "FAILED", { cause: e });
    }
    return choose();
  });
}

/** 친구 사본에 넣을 이 기기의 테마(update141, 11/20 사용자 '친구 시간표는 친구의 테마로 보여줘야 함'): 화면에 켠 이벤트 테마 id, 아니면 라이트·다크.
 *  화면(app.js applyTheme)이 html 의 data-theme·data-scheme 에 둔 값 그대로라 지금 보이는 모습이다. 테마가 바뀌면 화면이 다시 맞춘다(syncSoon) */
function friendLook() {
  if (typeof document === "undefined") return "";
  const d = document.documentElement.dataset;
  return d.theme || (d.scheme === "dark" ? "dark" : "light");
}

// ---------------------------------------------------------------- 친구

async function readProfile(id) {
  const { db, F } = await load();
  const s = await readDoc(F, F.doc(db, "profiles", id));
  return s.exists() ? s.data() : null;
}

// ---------------------------------------------------------------- 닉네임과 계정 번호
// profiles/{uid} = { nick, tag(계정 번호), handle(찾는 열쇠 '닉네임#번호'), oldHandle?(예전 '닉네임#네 자리' 열쇠), showSchool, school }. 1.0.2 까지는 고친 때(updated)도 적었다(trimProfile)
// numbers/{번호} = { uid }(겹치지 않게만, 남은 못 읽는다), handles/{닉네임#번호} = { uid }(친구 찾기).
// 번호는 처음 닉네임을 정할 때 한 번 받고 닉네임을 바꿔도 그대로다(사용자 11/17 '계정마다 고유 번호 부여하고'). 친구는 지금 닉네임#번호로만 찾는다
// (사용자 11/17 법무 채팅 '닉네임 + 번호로 친구추가 되게 하고, 현재 닉네임과 다르면 초대 발송이 안되는 걸로'): 닉네임을 바꾸면 예전 열쇠를 지워서
// 예전 링크·QR 은 열리지 않는다. 번호는 다시 주지 않아 지운 열쇠가 남에게 갈 일은 없다.
// 그 전의 네 자리 번호로 만든 프로필은 profile()·setNick() 이 처음 부를 때 새 번호로 옮기고, 네 자리 열쇠는 닉네임을 바꾸거나 계정을 지울 때까지 남긴다.

/** 번호를 하나 받아 프로필에 붙인다(처음이거나 옛 네 자리 번호일 때). 이미 번호가 있으면(다른 기기가 먼저 받음) 그 프로필 그대로 */
async function claimNumber(uid, fields) {
  const { db, F } = await load();
  for (let i = 0; i < 8; i++) {
    const n = randomNumber(), key = handleKey(fields.nick, n);
    // 남의 번호는 읽을 수 없다(못 읽으면 쓰는 번호). 비었으면 아래 쓰기에서 만든다(그새 누가 가져가면 규칙이 막아 다시 뽑는다)
    const s = await readDoc(F, F.doc(db, "numbers", n)).catch(orNull);
    if (!s || s.exists()) continue;
    try {
      return await F.runTransaction(db, async (tx) => {
        const ps = await tx.get(F.doc(db, "profiles", uid));
        const old = ps.exists() ? ps.data() : null;
        if (old && isNumber(old.tag)) return old;
        const next = { nick: fields.nick, tag: n, handle: key, showSchool: fields.showSchool, school: fields.school };
        if (old && old.handle) next.oldHandle = old.handle; // 네 자리 때 열쇠는 예전 열쇠로 남긴다(예전 초대 링크)
        tx.set(F.doc(db, "numbers", n), { uid });
        tx.set(F.doc(db, "handles", key), { uid });
        tx.set(F.doc(db, "profiles", uid), next);
        tx.set(F.doc(db, "users", uid), { updated: F.serverTimestamp() }, { merge: true }); // 기기들이 다음에 맞출 때 다 읽고 친구 사본을 올리게(update200)
        return next;
      });
    } catch (e) {
      if (e && e.code === "permission-denied") continue;
      throw err("FAILED", { cause: e });
    }
  }
  throw err("FAILED");
}

/** 번호는 있는데 찾는 열쇠가 없거나 맞지 않는 프로필(update136 때 꼴: handle 칸에 예전 열쇠)을 고친다 */
async function fixHandle(uid, p) {
  const { db, F } = await load();
  const key = handleKey(p.nick, p.tag);
  const next = { nick: p.nick, tag: p.tag, handle: key, showSchool: p.showSchool !== false, school: p.school === true };
  const old = p.oldHandle || (p.handle && /#[0-9]{4}$/.test(p.handle) ? p.handle : null);
  if (old) next.oldHandle = old;
  const b = F.writeBatch(db);
  b.set(F.doc(db, "handles", key), { uid });
  b.set(F.doc(db, "profiles", uid), next);
  await b.commit();
  return next;
}

let trimmed = ""; // 고친 때를 떼어 본 계정
/** 1.0.2 까지 닉네임에 같이 적던 고친 때(updated)를 뗀다: 쓰는 화면이 없는데 로그인한 남도 읽을 수 있는 자리다(법무 12/17). 화면이 켜져 있는 동안 한 번만 해 보고, 안 되면 다음에 */
async function trimProfile(uid) {
  trimmed = uid;
  const { db, F } = await load();
  await F.updateDoc(F.doc(db, "profiles", uid), { updated: F.deleteField() });
}

export async function profile() {
  const uid = await me();
  let p = await readProfile(uid);
  // 옛 네 자리 번호는 새 번호로, 열쇠가 맞지 않으면 고친다. 못 하면(연결이 끊김 등) 이번엔 그대로 보이고 다음에 다시
  if (p && !isNumber(p.tag)) p = await claimNumber(uid, { nick: p.nick, showSchool: p.showSchool !== false, school: p.school === true }).catch(() => p);
  else if (p && p.handle !== handleKey(p.nick, p.tag)) p = await fixHandle(uid, p).catch(() => p);
  else if (p && "updated" in p && trimmed !== uid) trimProfile(uid).catch(() => {}); // 기다리지 않는다
  shown = { uid, nick: p ? p.nick : "" };
  return p ? { nick: p.nick, tag: p.tag, showSchool: p.showSchool !== false } : null;
}

export async function setNick(nick, opts = {}) {
  let name = String(nick ?? "").trim();
  const problem = name === TEMP_NICK ? null : nickProblem(name);
  if (problem) throw err("BAD_NICK", { problem });
  const uid = await writer();
  const { db, F, auth } = await load();
  const cur = await readProfile(uid), temp = !!cur && cur.nick === TEMP_NICK;
  // 화면을 켜 둔 사이에 관리자가 임시 닉네임으로 바꿨으면 화면은 옛 닉네임을 안다. 그대로 넘긴 것(학교 계정 표시만 바꿀 때)은 새로 정한 것이 아니라 되돌리지 않는다(update216)
  if (temp && shown.uid === uid && name === shown.nick) name = TEMP_NICK;
  // 임시 닉네임은 관리자만 붙인다. 띄어쓰기만 다른 것도 같은 열쇠로 찾는 이름이라 고르지 못한다(QA 12/18)
  if (handleKey(name, "") === handleKey(TEMP_NICK, "") && !(temp && name === TEMP_NICK)) throw err("BAD_NICK", { problem: "banned" });
  if (limitsOn() && name !== (cur && cur.nick)) {
    await readLimit(uid);
    const now = limitNow(uid);
    if (now && now.hold) throw held(now);
  }
  const showSchool = typeof opts.showSchool === "boolean" ? opts.showSchool : cur ? cur.showSchool !== false : true;
  // 학교 계정 표시는 본인이 보이게 둔 snu.ac.kr 계정만(규칙이 로그인 토큰의 메일로 다시 본다)
  const school = !!(showSchool && schoolMail(auth.currentUser));
  const done = (tag) => {
    shown = { uid, nick: name };
    if (limit.uid === uid) limit.temp = name === TEMP_NICK;
    return { nick: name, tag, showSchool };
  };
  try {
    let p = cur && isNumber(cur.tag) ? cur : await claimNumber(uid, { nick: name, showSchool, school });
    if (p.handle !== handleKey(p.nick, p.tag)) p = await fixHandle(uid, p);
    if (p.nick === name && (p.showSchool !== false) === showSchool && (p.school === true) === school) return done(p.tag);
    // 번호는 그대로. 닉네임이 바뀌면 찾는 열쇠도 바꾸고, 예전 열쇠들은 지운다(지금 닉네임#번호로만 찾는다)
    const key = handleKey(name, p.tag), next = { nick: name, tag: p.tag, handle: key, showSchool, school };
    const b = F.writeBatch(db);
    if (key !== p.handle) {
      b.set(F.doc(db, "handles", key), { uid });
      b.delete(F.doc(db, "handles", p.handle));
      if (p.oldHandle) b.delete(F.doc(db, "handles", p.oldHandle));
    } else if (p.oldHandle) {
      next.oldHandle = p.oldHandle;
    }
    b.set(F.doc(db, "profiles", uid), next);
    await b.commit();
    return done(p.tag);
  } catch (e) {
    if (e && e.code && /^[A-Z_]+$/.test(e.code)) throw e;
    throw err("FAILED", { cause: e });
  }
}

const reqId = (from, to) => `${from}_${to}`;

// 남의 프로필은 1분 동안 다시 읽지 않는다(update200: 친구 화면은 열 때와 무엇을 할 때마다 목록을 다시 받는데, 닉네임은 거의 안 바뀐다). 이 화면이 켜져 있는 동안만 기억한다.
// 내가 붙인 이름(names)이 기억한 닉네임과 안 맞으면 다시 읽는다: 친구가 닉네임을 바꿨다고 보고 붙인 이름을 지우는 자리라 지금 것이어야 한다
const CARD_MS = 60e3;
const cards = new Map(); // uid → { at, card }
const cardOf = (p) => (p ? { nick: p.nick, tag: p.tag, school: p.school === true } : null);
const remember = (u, p) => { const card = cardOf(p); cards.set(u, { at: Date.now(), card }); return card; };

async function people(uids, names = {}) {
  const out = new Map();
  await Promise.all([...new Set(uids)].map(async (u) => {
    const c = cards.get(u), good = c && Math.abs(Date.now() - c.at) < CARD_MS && (!names[u] || !c.card || names[u].base === c.card.nick);
    out.set(u, good ? c.card : remember(u, await readProfile(u).catch(orNull)));
  }));
  return out;
}

// 친구 이름(update166): 기기 저장소 'friendNames@<내 uid>' = { [친구 uid]: { name, base(그때 친구 닉네임), at } }. 계정마다 따로라 이 기기에서 다른 계정으로
// 로그인하면 보이지 않는다. 서버(users/{uid} 의 names)에 두어 기기끼리 맞추는 것은 처리방침 그다음 판 시행일부터(법무 12/2, `법무_검토.md` 7절. sync 의 syncNames, update174)
const namesKey = (uid) => `friendNames@${uid}`;

function readNames(store, uid) {
  const v = store && typeof store.get === "function" ? store.get(namesKey(uid)) : null;
  return v && typeof v === "object" && !Array.isArray(v) ? { ...v } : {};
}

function writeNames(store, uid, names) {
  if (!store) return;
  if (Object.keys(names).length) store.set(namesKey(uid), names);
  else if (typeof store.remove === "function") store.remove(namesKey(uid));
  else store.set(namesKey(uid), null);
}

function dropName(store, uid, other) {
  if (!store || !uid) return;
  const names = readNames(store, uid);
  if (!(other in names)) return;
  delete names[other];
  writeNames(store, uid, names);
}

/** 켤 때와 돌아왔을 때 보는 것만(update200): 친구 기능을 켰는지(profile)와 받은 요청 수(빨간 점), 초대 링크로 온 사람(update278). friends() 는 친구마다 둘씩 읽으니 친구 화면에서만 부른다 */
export async function friendNews() {
  const uid = await me();
  const { db, F } = await load();
  const reqs = F.collection(db, "requests"), mine = F.where("to", "==", uid), asked = F.where("state", "==", "pending"), came = F.where("link", "==", true);
  // 한 번에 묻는다(없으면 읽기 하나). 서버가 이 물음에 색인을 따로 만들라고 하면 둘로 나눠 묻는다
  const news = async () => {
    try {
      return (await readDocs(F, F.query(reqs, F.and(mine, F.or(asked, came))))).docs;
    } catch (e) {
      if (!e || e.code !== "failed-precondition") throw e;
      return (await Promise.all([asked, came].map((c) => readDocs(F, F.query(reqs, mine, c))))).flatMap((s) => s.docs);
    }
  };
  const [p, docs] = await Promise.all([profile(), news()]);
  const rows = docs.map((d) => d.data()), joined = rows.filter((r) => r.link === true).map((r) => r.from);
  return { profile: p, incoming: rows.filter((r) => r.state === "pending").length, joined: await cardRows(joined) };
}

const rowOf = (names) => (uid) => ({ uid, ...(names.get(uid) || { nick: "", tag: "", school: false }) });
const cardRows = async (uids) => (uids.length ? uids.map(rowOf(await people(uids))) : []);

export async function friends({ store = null } = {}) {
  const uid = await me();
  const { db, F } = await load();
  const reqs = F.collection(db, "requests");
  const [sent, got, blocks, link] = await Promise.all([
    readDocs(F, F.query(reqs, F.where("from", "==", uid))),
    readDocs(F, F.query(reqs, F.where("to", "==", uid))),
    readDocs(F, F.collection(db, "blocks", uid, "list")),
    myInvite(uid),
  ]);
  const rows = [...sent.docs.map((d) => d.data()), ...got.docs.map((d) => d.data())];
  const blocked = blocks.docs.map((d) => d.id);
  const names = await people([...rows.map((r) => (r.from === uid ? r.to : r.from)), ...blocked], readNames(store, uid));
  const row = rowOf(names), live = !!link && link.until > Date.now();
  if (link && !live) dropInvite(uid).catch(() => {}); // 기한이 지난 링크는 지운다. 못 지웠으면 다음 맞추기가 지운다(tidyInvite)
  const out = { friends: [], incoming: [], outgoing: [], blocked: blocked.map(row), joined: rows.filter((r) => r.to === uid && r.link === true).map((r) => row(r.from)),
    invite: live ? { ...link, until: new Date(link.until).toISOString() } : null };
  const seen = new Set();
  for (const r of rows) {
    const other = r.from === uid ? r.to : r.from;
    if (r.state === "accepted") { if (!seen.has(other)) out.friends.push(row(other)); seen.add(other); }
    else if (r.to === uid) out.incoming.push(row(other));
    else out.outgoing.push(row(other));
  }
  if (store) {
    const r = applyFriendNames(out.friends, readNames(store, uid));
    out.friends = r.rows;
    if (r.changed) writeNames(store, uid, r.names);
  }
  const byName = (a, b) => `${a.alias || a.nick}#${a.tag}`.localeCompare(`${b.alias || b.nick}#${b.tag}`);
  for (const k of ["friends", "incoming", "outgoing", "blocked", "joined"]) out[k].sort(byName);
  return out;
}

export async function setFriendName(store, other, name) {
  if (!store || typeof store.get !== "function" || typeof store.set !== "function") throw err("FAILED");
  const uid = await me();
  if (!other || other === uid) throw err("SELF");
  const { db, F } = await load();
  let p;
  try {
    const [a, b, prof] = await Promise.all([reqId(uid, other), reqId(other, uid)].map((id) => readDoc(F, F.doc(db, "requests", id)))
      .concat(readDoc(F, F.doc(db, "profiles", other))));
    if (![a, b].some((x) => x.exists() && x.data().state === "accepted")) throw err("NOT_FRIEND");
    p = prof.exists() ? prof.data() : null;
  } catch (e) {
    if (e && /^[A-Z_]+$/.test(String(e.code || ""))) throw e; // NOT_FRIEND, OFFLINE
    throw err("FAILED", { cause: e });
  }
  if (!p) throw err("NOT_FOUND");
  remember(other, p); // 방금 읽은 닉네임으로: 아래 base 와 어긋나면 친구 목록이 붙인 이름을 지운다
  const clean = cleanFriendName(name), names = readNames(store, uid);
  if (!clean || clean === p.nick) delete names[other];
  else names[other] = { name: clean, base: p.nick, at: new Date().toISOString() };
  writeNames(store, uid, names);
  return { uid: other, nick: p.nick, tag: p.tag, alias: names[other] ? clean : null };
}

/** 친구 찾기 칸의 글 → 그 사람 uid. '닉네임#번호'(예전 '닉네임#네 자리'도)의 열쇠로 찾는다. 닉네임이 지금 것과 다르면 열쇠가 없어 NOT_FOUND */
async function lookup(text) {
  const h = parseHandle(text);
  if (!h) throw err("NOT_FOUND");
  await me();
  const { db, F } = await load();
  const s = await readDoc(F, F.doc(db, "handles", handleKey(h.nick, h.tag)));
  if (!s.exists() || !s.data().uid) throw err("NOT_FOUND"); // 거둔 번호·열쇠({ retired: true })는 없는 사람
  return s.data().uid;
}

export async function find(text) {
  const other = await lookup(text);
  const p = remember(other, await readProfile(other).catch(orNull));
  if (!p) throw err("NOT_FOUND");
  return { uid: other, ...p };
}

export async function request(text, { code = "" } = {}) {
  const link = await liveInvite(text, code);
  const other = link ? link.uid : await lookup(text);
  const uid = await writer();
  const { db, F } = await load();
  if (other === uid) throw err("SELF");
  const theirs = await readDoc(F, F.doc(db, "requests", reqId(other, uid)));
  if (theirs.exists()) {
    if (theirs.data().state === "accepted") throw err("ALREADY", { uid: other });
    await accept(other);
    return { uid: other, accepted: true };
  }
  const mine = await readDoc(F, F.doc(db, "requests", reqId(uid, other))); // 이미 보냈거나 친구다: 다시 쓰면 규칙이 막는다(받은 사람만 고친다)
  if (mine.exists() && mine.data().state === "accepted") throw err("ALREADY", { uid: other });
  if (link && (await joinBy(uid, other, code))) return { uid: other, accepted: true };
  if (mine.exists()) return { uid: other, accepted: false };
  try {
    await F.setDoc(F.doc(db, "requests", reqId(uid, other)), { from: uid, to: other, state: "pending", created: F.serverTimestamp(), updated: F.serverTimestamp() });
  } catch (e) {
    if (e && e.code === "permission-denied") throw (await heldBy(e)) || err("BLOCKED"); // 나를 막아 둔 사람이거나 그 사람 계정이 없다
    throw err("FAILED", { cause: e });
  }
  return { uid: other, accepted: false };
}

export async function accept(other) {
  const uid = await writer();
  const { db, F } = await load();
  try {
    await F.updateDoc(F.doc(db, "requests", reqId(other, uid)), { state: "accepted", updated: F.serverTimestamp() });
  } catch (e) {
    throw (await heldBy(e)) || e;
  }
}

async function dropRequests(other) {
  const uid = await writer();
  const { db, F } = await load();
  await Promise.all([reqId(uid, other), reqId(other, uid)].map(async (id) => {
    const ref = F.doc(db, "requests", id);
    const s = await readDoc(F, ref).catch(orNull);
    if (s && s.exists()) await F.deleteDoc(ref);
  }));
}

export const decline = (other) => dropRequests(other);
export const cancel = (other) => dropRequests(other);
export async function unfriend(other, { store = null } = {}) {
  await dropInvite(await writer()); // 먼저 거둔다: 못 거뒀는데 끊으면 그 사람이 받아 둔 링크로 바로 다시 들어온다
  await dropRequests(other);
  dropName(store, await me(), other);
}

export async function block(other, { store = null } = {}) {
  const uid = await writer();
  const { db, F } = await load();
  await F.setDoc(F.doc(db, "blocks", uid, "list", other), { at: F.serverTimestamp() });
  await dropInvite(uid);
  await dropRequests(other);
  dropName(store, uid, other);
}

export async function unblock(other) {
  const uid = await writer();
  const { db, F } = await load();
  await F.deleteDoc(F.doc(db, "blocks", uid, "list", other));
}

export async function friendTimetables(other) {
  await me();
  const { db, F } = await load();
  let snap;
  try {
    snap = await readDocs(F, F.collection(db, "shared", other, "terms"));
  } catch (e) {
    if (e && e.code === "permission-denied") throw err("NOT_FRIEND"); // 친구가 아니다(끊겼거나 막혔다)
    if (e && e.code === "OFFLINE") throw e;
    throw err("FAILED", { cause: e });
  }
  return snap.docs.map((d) => d.data()).sort(newerSemFirst); // 새 학기가 앞(겨울 > 2학기 > 여름 > 1학기, update142. 전에는 글자 차례라 2026-S 가 2026-2 앞)
}

// ---------------------------------------------------------------- 친구 초대 링크(update278, 사용자 12/27 '자꾸 사용자들에게 뭘 시키지 말고 최대한 편하게', 법무 12/27)
// 링크를 만든 사람이 미리 수락한 것이라, 링크로 온 사람이 친구가 되기를 누르면 만든 사람이 다시 수락하지 않아도 친구다(이용약관 제7조①). 기한, 사람 수, 차단, 이용 정지는 규칙이 본다.
//   invites/{code} = { uid(만든 사람), created(만든 때, 서버 시각), left(더 받을 수 있는 사람 수) }. code 는 링크의 k: 맞힐 수 없는 글자 16개라, 아는 사람은 링크를 받은 사람이다
//   inviteOf/{uid} = { code }: 규칙이 만든 사람에서 그 링크를 찾는 길. 두 문서는 늘 같이 생기고 같이 없어진다
//   requests 의 link: true: 이 링크로 왔다. 만든 사람에게 누가 왔는지 알리면 뗀다(seenJoined)
// 한 사람에게 하나뿐이다. 자리가 차면 마지막에 온 사람의 쓰기가, 거두거나 누구를 끊거나 막거나 계정을 지우면 만든 사람의 쓰기가 지운다.
// 기한이 지난 것은 만든 사람이 앱이나 웹을 다시 켤 때 지운다(처리방침 제4조): 어느 기기에서 켜도 지우게 맞추기가 본다(tidyInvite)
export const INVITE = { days: 7, people: 10 }; // firestore.rules 의 opened, byLink 와 같게
const INVITE_MS = INVITE.days * 86400e3;
const INVITE_CODE = /^[0-9A-Za-z]{16}$/; // 글자와 숫자만: 메신저가 주소 끝의 '-'나 '_'를 링크에서 빼기도 한다

function newCode() {
  const abc = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
  let s = "";
  while (s.length < 16) for (const b of globalThis.crypto.getRandomValues(new Uint8Array(24))) if (b < 248 && s.length < 16) s += abc[b % 62]; // 248 = 62 × 4: 고르게 나오게 넘는 것은 버린다
  return s;
}

export const inviteLink = (p, code = "") => `${APP_URL}f/#friend=${encodeURIComponent(`${p.nick}#${p.tag}`)}${code ? `&k=${code}` : ""}`; // 링크 미리보기 페이지 f/(update163)

export async function openInvite(p) {
  try {
    const uid = await writer();
    const { db, F } = await load();
    const of = F.doc(db, "inviteOf", uid), at = (code) => F.doc(db, "invites", code);
    const open = (again) => F.runTransaction(db, async (tx) => {
      const ptr = await tx.get(of), old = ptr.exists() ? ptr.data().code : "", was = old ? await tx.get(at(old)) : null, there = !!was && was.exists();
      const code = again && there && was.data().created.toMillis() + INVITE_MS > Date.now() ? old : newCode();
      tx.set(at(code), { uid, created: F.serverTimestamp(), left: INVITE.people });
      if (code !== old) {
        tx.set(of, { code });
        if (there) tx.delete(at(old));
      }
      return code;
    });
    // 기기 시계가 늦으면 기한이 지난 링크를 아직 산 줄 안다. 규칙은 지난 링크를 되살리지 못하게 막으니(법무 12/27) 새 값으로 만든다
    const code = await open(true).catch((e) => { if (e && e.code === "permission-denied") return open(false); throw e; });
    return { link: inviteLink(p, code), until: new Date(Date.now() + INVITE_MS).toISOString(), left: INVITE.people };
  } catch {
    return { link: inviteLink(p), until: null, left: 0 };
  }
}

/** 서버에 있는 내 초대 링크 { code, until(끝나는 때, ms), left } | null. 기한이 지났어도 준다 */
async function myInvite(uid) {
  const { db, F } = await load();
  const got = await readDocs(F, F.query(F.collection(db, "invites"), F.where("uid", "==", uid))).catch(orNull), d = got && got.docs[0]; // 규칙을 게시하기 전이면 없는 것으로
  return d ? { code: d.id, until: d.data().created.toMillis() + INVITE_MS, left: d.data().left } : null;
}

/** 내 링크와 그것을 가리키는 문서를 같이 지운다(없으면 그대로) */
async function dropInvite(uid) {
  const { db, F } = await load();
  const of = F.doc(db, "inviteOf", uid), now = async () => { const s = await readDoc(F, of).catch(orNull); return s && s.exists() ? s.data().code : ""; };
  const code = await now();
  if (!code) return;
  const b = F.writeBatch(db);
  b.delete(F.doc(db, "invites", code));
  b.delete(of);
  try { await b.commit(); } catch (e) { if (await now()) throw e; } // 그사이 자리가 다 차서 없어졌으면 됐다
}

export async function closeInvite() {
  await dropInvite(await writer());
}

/** 맞출 때: 기한이 지난 내 링크를 지운다. 링크는 만든 때부터 7일이라, 없던 것을 본 뒤 7일이 되기 전에는 (다른 기기에서 만들었어도) 지날 것이 없고, 있던 것은 그 기한까지 볼 것이 없다.
 *  그래서 기기마다 이레에 한 번쯤만 읽는다. 다음에 볼 때를 돌려준다(이번에 안 봤으면 null) */
async function tidyInvite(uid, store) {
  const saved = store.get(INVITE_KEY), now = Date.now();
  if (saved && saved.uid === uid && saved.at > now && saved.at - now <= INVITE_MS) return null; // 너무 먼 때는 기기 시계가 틀렸을 때 적은 것이다
  const link = await myInvite(uid), live = !!link && link.until > now;
  if (link && !live) await dropInvite(uid);
  return { uid, at: live ? link.until : now + INVITE_MS };
}

/** 초대 링크의 글(닉네임#번호)과 값 → 살아 있는 링크면 { uid, until(ms), left }, 아니면 null. 닉네임이 만든 사람의 지금 닉네임과 다르면 없는 링크로 본다(예전 링크가 열리지 않는 것과 같다) */
async function liveInvite(text, code) {
  const h = INVITE_CODE.test(String(code || "")) ? parseHandle(text) : null;
  if (!h) return null;
  const uid = await me();
  const { db, F } = await load();
  const s = await readDoc(F, F.doc(db, "invites", code)).catch(orNull);
  if (!s || !s.exists() || s.data().uid === uid) return null; // 내 링크를 내가 열었으면 전처럼 SELF
  const { uid: other, created, left } = s.data(), until = created.toMillis() + INVITE_MS;
  if (until <= Date.now()) return null;
  const p = (await people([other])).get(other);
  return p && handleKey(p.nick, p.tag) === handleKey(h.nick, h.tag) ? { uid: other, until, left } : null;
}

export async function invitation(text, code) {
  const link = await liveInvite(text, code);
  return link ? { until: new Date(link.until).toISOString(), left: link.left } : null;
}

/** 살아 있는 링크의 한 자리로 바로 친구가 된다. 그사이 링크가 없어졌거나 규칙이 막으면(기한, 차단, 이용 정지) false: 요청을 보내 보면 까닭을 안다 */
async function joinBy(uid, other, code) {
  const { db, F } = await load();
  const link = F.doc(db, "invites", code), ref = F.doc(db, "requests", reqId(uid, other));
  let seen = 0; // 이번에 본 남은 자리
  const once = () => F.runTransaction(db, async (tx) => {
    const s = await tx.get(link), was = await tx.get(ref);
    if (was.exists() && was.data().state === "accepted") return true; // 그사이 수락했다
    if (!s.exists() || s.data().uid !== other) return false;
    seen = s.data().left;
    const now = { state: "accepted", link: true, updated: F.serverTimestamp() };
    if (was.exists()) tx.update(ref, now);
    else tx.set(ref, { from: uid, to: other, created: F.serverTimestamp(), ...now });
    if (seen > 1) tx.update(link, { left: seen - 1 });
    else { tx.delete(link); tx.delete(F.doc(db, "inviteOf", other)); }
    tx.delete(F.doc(db, "blocks", uid, "list", other)); // 막아 둔 사람의 링크를 스스로 눌러 친구가 됐으면 막은 것을 푼다
    return true;
  });
  for (let i = 0; i < 4; i++) {
    try {
      return await once();
    } catch (e) {
      if (e && e.code === "unavailable") throw err("OFFLINE", { cause: e });
      if (!e || e.code !== "permission-denied") throw err("FAILED", { cause: e });
    }
    // 여럿이 한꺼번에 눌러 자리 수가 그사이 줄었으면 규칙이 막는다: 달라졌으면 다시 한다
    const s = await readDoc(F, link).catch(orNull);
    if (!s || !s.exists() || s.data().left === seen) return false;
  }
  return false;
}

export async function seenJoined(uids) {
  const uid = await me();
  const { db, F } = await load();
  await Promise.all(uids.map((u) => F.updateDoc(F.doc(db, "requests", reqId(u, uid)), { link: F.deleteField() })
    .catch((e) => { if (!e || !["permission-denied", "not-found"].includes(e.code)) throw e; }))); // 그사이 끊긴 사람
}

export const reportLink = (p) => `mailto:${REPORT_MAIL}?subject=${encodeURIComponent(`[신고] 닉네임 ${p.nick}#${p.tag}`)}`; // 디자인 130판
// 번호 바꾸기 부탁(법무 11/17 ③): 본문에 두 줄을 미리 채운다
export const TAG_MAIL_BODY = "바꾸고 싶은 번호(여섯 자리):\n\n이 계정에 로그인한 Google 메일 주소로 보내 주세요. 다른 사람과 헷갈리거나 규칙에 어긋나는 번호는 바꿔 드리지 않을 수 있어요.";
export const tagLink = (p) => `mailto:${REPORT_MAIL}?subject=${encodeURIComponent(`[번호 바꾸기] 닉네임 ${p.nick}#${p.tag}`)}&body=${encodeURIComponent(TAG_MAIL_BODY)}`;

// ---------------------------------------------------------------- 관리자(웹 관리자 화면 admin.js·admin-core.js, update140)
// 관리자는 admins/{uid} 문서가 있는 계정이다(콘솔에서 만든 주인, 주인이 관리자 화면에서 더한 사람). 저장소에는 누구인지 적지 않는다.
// 관리자 일은 비밀번호로 잠금을 푼 동안만 된다(규칙 firestore.rules '관리자'). 그 일의 코드는 웹에만 있는 admin-core.js 에 두어 앱 묶음에 들어가지 않는다

export async function isAdmin() {
  const uid = await me();
  const { db, F } = await load();
  try {
    return (await readDoc(F, F.doc(db, "admins", uid))).exists();
  } catch {
    return false;
  }
}

export async function firestore() {
  const uid = await me();
  const { db, F } = await load();
  return { uid, db, F };
}

// ---------------------------------------------------------------- 닉네임 신고(앱 안 목록)
// 사용자 11/17 '목록으로 모아 보는 이 방식으로 가자', 법무 11/17: 받는 것은 신고한 사람·신고된 사람 uid, 그때 닉네임#번호, 까닭, 덧붙임 글(선택, 200자),
// 보낸 때. 관리자만 읽고 처리 표시를 한다. 신고한 사람은 신고된 사람에게 알리지 않는다. 처리를 마치고 1년이 지나면 지운다(콘솔).
// 같은 사람은 하루 한 번(문서 이름에 날). 켜는 날은 처리방침 11/30 판 시행일 2026-11-30(update145), 그때까지 화면은 메일 신고(reportLink)

export const REPORT_REASONS = ["nick", "impersonation", "stranger", "other"];

export async function report(p, reason, note = "") {
  if (!p || !p.uid) throw err("NOT_FOUND");
  if (!REPORT_REASONS.includes(reason)) throw err("BAD_REASON");
  const uid = await writer();
  if (p.uid === uid) throw err("SELF");
  const { db, F } = await load();
  const text = String(note ?? "").trim().slice(0, 200), handle = `${p.nick || ""}#${p.tag || ""}`.slice(0, 24);
  const today = Math.floor(Date.now() / 86400000);
  let stopped = null; // 막힌 것
  for (const day of [today, today + 1, today - 1]) { // 날은 서버 시각 기준이라 기기 시계가 날을 넘나들면 앞뒤 날로 한 번씩 더
    const id = `${uid}_${p.uid}_${day}`;
    try {
      await F.setDoc(F.doc(db, "reports", id), { reporter: uid, target: p.uid, handle, reason, note: text, created: F.serverTimestamp(), state: "open" });
      return { id };
    } catch (e) {
      if (!e || e.code !== "permission-denied") throw err("FAILED", { cause: e });
      stopped = e;
    }
  }
  throw (await heldBy(stopped)) || err("ALREADY"); // 오늘 이미 그 사람을 신고했다
}

// ---------------------------------------------------------------- 이용 제한(update216)
// 이용약관 제8조②: 약관에 어긋나는 닉네임은 임시 닉네임으로 바꾸고, 되풀이되거나 심하면 7일이나 30일 이용을 정지한다. 관리자가 서버 restrictions/{uid} 에
// { rename, why, from, days } 로 남기고(admin-core.js restrict), 본인은 읽기만 한다. 막는 것은 규칙(firestore.rules '이용 제한')이고 여기서는 까닭을 알린다.
// 규칙이 아직 게시되지 않았으면 이 문서를 못 읽는다: 제한이 없는 것과 같다

export const RESTRICT_FROM = "2026-12-31"; // 켜는 날('YYYY-MM-DD', 한국 날짜, 처리방침과 이용약관 12/31 판 시행일). firestore.rules 의 restrictOpen 날과 같게
export const TEMP_NICK = "임시 닉네임"; // 관리자가 붙이는 닉네임. 규칙의 tempNick 과 같게
/** 사유를 알리는 짧은 글: 이용약관 제6조 1~6호 차례(restriction().why - 1). 본인에게 알리는 화면과 관리자 화면이 같이 쓴다(라이팅 12/17. 둘째는 '성적'만 쓰면 학점으로 읽혀서 '성적인 표현') */
export const RESTRICT_WHY = ["다른 사람, 학교, 기관 사칭", "욕설, 비방, 혐오, 성적인 표현", "다른 사람의 개인정보 노출", "다른 사람의 계정 이용", "대량의 친구 요청이나 허위 신고", "과도한 자동 요청이나 서비스 방해"];
const limitsFrom = () => (injected && injected.restrictFrom !== undefined ? injected.restrictFrom : RESTRICT_FROM);
export const limitsOn = () => Boolean(limitsFrom()) && today() >= limitsFrom();
const CHECK_MS = 24 * 3600e3; // 제한이 없는 계정을 다시 보는 사이
let limit = { uid: "", at: 0, doc: null, temp: false }; // 마지막으로 읽은 것. temp: 서버의 내 닉네임이 임시 닉네임인가(임시 닉네임을 받은 적이 있을 때만 본다)
let shown = { uid: "", nick: "" }; // 화면에 마지막으로 준 내 닉네임(화면은 이것을 보이고 있다)

async function readLimit(uid) {
  const { db, F } = await load();
  const s = await readDoc(F, F.doc(db, "restrictions", uid)).catch(orNull), doc = s && s.exists() ? s.data() : null;
  const p = doc && doc.rename ? await readProfile(uid) : null; // 화면이 아는 닉네임은 바뀌기 전 것일 수 있다
  limit = { uid, at: Date.now(), doc, temp: !!p && p.nick === TEMP_NICK };
}

/** 마지막으로 읽은 것으로 지금 알릴 것 */
function limitNow(uid) {
  const d = limit.uid === uid ? limit.doc : null;
  if (!d) return null;
  const end = d.from.toMillis() + d.days * 86400e3;
  const rename = d.rename === true && limit.temp, hold = end > Date.now();
  if (!rename && !hold) return null;
  if (phone()) phone().seen(Math.floor(d.from.toMillis())); // 앱에서 봤으니 폰 알림으로는 알리지 않는다
  return { rename, hold, why: d.why, until: hold ? new Date(end).toISOString() : null };
}
const held = (now, cause) => err("HELD", { until: now.until, why: now.why, cause });

/** 규칙이 막은 것이 이용 정지 때문이면 HELD, 아니면 null */
async function heldBy(e) {
  if (!e || e.code !== "permission-denied" || !limitsOn()) return null;
  const uid = await me();
  await readLimit(uid).catch(() => {});
  const now = limitNow(uid);
  return now && now.hold ? held(now, e) : null;
}

export async function restriction({ store = null, fresh = false } = {}) {
  if (!limitsOn()) return null;
  const uid = await me(), seen = store && store.get(LIMIT_KEY), mine = limit.uid === uid;
  const clear = Math.max(mine && !limit.doc ? limit.at : 0, seen && seen.uid === uid ? Date.parse(seen.at) || 0 : 0); // 제한이 없는 것을 마지막으로 본 때
  const temp = shown.uid === uid && shown.nick === TEMP_NICK;
  if (!fresh && !temp && !(mine && limit.doc) && Math.abs(Date.now() - clear) < CHECK_MS && (phone() ? await phone().told() : 0) <= clear) return null;
  try {
    await readLimit(uid);
    if (store && !limit.doc) store.set(LIMIT_KEY, { uid, at: new Date().toISOString() });
    else if (store) dropKey(store, LIMIT_KEY);
  } catch (e) {
    if (!e || e.code !== "OFFLINE") throw err("FAILED", { cause: e });
  }
  return limitNow(uid);
}

// 폰 알림으로도 알리기(update219, 사용자 12/17 '알림까지도', 앱만). 알림을 보내는 서버가 없어서, 앱이 꺼져 있을 때 앱의 네이티브 쪽이 본인의 restrictions/{uid} 를 하루에 한 번 읽는다
// (안드로이드와 아이폰의 LimitNews). 로그인은 이 SDK 안에만 있으므로, 켜는 날부터 로그인한 계정의 uid 와 refresh token 을 앱에 맡긴다(TTW_APP.limit, app/src/native.js). 로그아웃했거나
// 계정을 지웠거나 이 기기에 로그인이 없으면 null 을 넘겨 맡긴 것을 지운다(법무 12/17)
const phone = () => (inApp() && globalThis.TTW_APP && globalThis.TTW_APP.limit) || null;
function watch(user) {
  if (!phone()) return;
  const { apiKey, projectId } = conf() || {};
  phone().watch(user && limitsOn() ? { uid: user.uid, token: user.refreshToken, key: apiKey, project: projectId } : null);
}

// ---------------------------------------------------------------- 의견 보내기(update176)
// 사용자 12/3 '저거 깃허브 페이지로 넘기지 말고 앱 안에서 자동으로 제보, 제안 되도록 바꿔줘', 받는 곳은 '비공개 GitHub 이슈로'(12/3): 쓴 글을 Firestore feedback/{id}
// 에 두면 비공개 저장소의 Actions 가 한 시간마다 이슈로 옮기고 지운다(scripts/feedback_mover.py, docs/feedback.md 2절). 로그인하지 않아도 되고 계정, uid, 연락처는
// 붙이지 않는다. 모두 합해 한 시간에 FEEDBACK_HOURLY 개까지(feedbackLimit/all, 규칙 '의견 보내기'). 켜는 날(FEEDBACK_FROM)은 처리방침 12/15 판
// 시행일이고(update182, 규칙의 날도 같이), 그 전에는 앱이 지금처럼 GitHub 를 연다. 로그인한 적 없는 기기도 보낼 때만 SDK 를 받는다(처리방침 제12조)

export const FEEDBACK_FROM = "2026-12-15"; // 의견 보내기를 켜는 날('YYYY-MM-DD', 한국 날짜, 처리방침 12/15 판 시행일). firestore.rules 의 feedbackOpen 날과 같게. null 이면 GitHub 를 연다
export const FEEDBACK_HOURLY = 30; // 규칙의 한 시간 칸 수와 같게
export const FEEDBACK_KINDS = ["bug", "idea", "source"]; // source: 졸업 요건 '출처 알려 주기'(사용자 12/14 '앱 안에서', update180). 규칙과 scripts/feedback_mover.py 의 KINDS 와 같게
export const FEEDBACK_LIMITS = { title: 60, what: 500, app: 160 }; // 규칙과 같은 글자 수(제목은 머리말 '[버그] '까지)
const feedbackFrom = () => (injected && injected.feedbackFrom !== undefined ? injected.feedbackFrom : FEEDBACK_FROM);
export const feedbackOn = () => Boolean(feedbackFrom()) && today() >= feedbackFrom();

// 이미지(update256, 사용자 12/15 '나중에 의견 보내기에 이미지 추가도 가능하도록 해줘', docs/feedback.md 2-4절): 버그 제보와 기능 제안에 세 장까지. 고른 그림은 기기에서 새로 그려
// 작은 JPEG 로 줄인다. 새로 그리면 사진에 든 위치와 촬영 정보가 없어진다(법무: 보내기 전에 기기에서 지운다. 원래 파일 이름도 보내지 않는다). 새 서비스 없이 의견 문서의 imgs 칸에 두고, 의견을 옮기는 작업이
// 비공개 저장소로 옮기며 같이 지운다. 이미지가 든 의견은 아직 안 옮긴 것이 모두 합해 waiting 개일 때까지만 받는다(feedbackLimit/img, 다 옮기면 그 작업이 지운다):
// 작업이 멈춰도 이미지가 쌓여 서버의 무료 저장 공간을 채우지 않는다
export const FEEDBACK_IMAGES_FROM = "2026-12-27"; // 이미지를 켜는 날('YYYY-MM-DD', 한국 날짜, 법무 12/26). 처리방침에 적은 날, firestore.rules 의 feedbackImagesOpen 날과 같게. null 이면 못 붙인다
export const FEEDBACK_IMAGES = { count: 3, bytes: 200000, waiting: 10 }; // 의견 하나의 장수, 한 장의 바이트, 아직 안 옮긴 의견 수. 규칙과 scripts/feedback_mover.py 와 같게
const IMAGE_KINDS = ["bug", "idea"]; // 출처 알려 주기는 공개 문서의 주소를 받는 것이라 그림을 받지 않는다
const IMAGE_SIDE = 8192; // 긴 쪽의 픽셀. 세로로 아주 긴 캡처만 걸린다
// 그려 볼 크기(픽셀 수)와 JPEG 질. 앞의 것부터 해 보고 bytes 안에 드는 첫 것을 쓴다. SDK 가 한 번 보내기를 15초에서 끊어서, 느린 연결에서도 세 장이 가게 되도록 작게 한다
const IMAGE_TRIES = [[2.4e6, 0.8], [1.6e6, 0.75], [1.6e6, 0.6], [1e6, 0.6], [0.6e6, 0.5], [0.3e6, 0.4]];
const imagesFrom = () => (injected && injected.feedbackImagesFrom !== undefined ? injected.feedbackImagesFrom : FEEDBACK_IMAGES_FROM);
/** 의견에 이미지를 붙일 수 있나(그 칸을 보일지). 아이폰 앱은 이미지 고르기를 앱이 맡는 판부터(TTW_APP.canPickImages): 웹뷰의 고르기에는 카메라가 있는데 앱에 카메라 권한 글이 없어서 누르면 앱이 꺼진다 */
export const feedbackImagesOn = (kind = "bug") => feedbackOn() && IMAGE_KINDS.includes(kind) && Boolean(imagesFrom()) && today() >= imagesFrom()
  && (!onIphone() || (globalThis.TTW_APP || {}).canPickImages === true);

/** 그린 것을 JPEG Blob 으로. 한 장의 바이트를 넘거나 못 만들었으면 null. toBlob 은 쓰지 않는다(update266): 크로미움은 toBlob 을 화면이 한가할 때 하고, 한가한 때가 안 오면 휴대폰에서는 4초 뒤에야 한다.
 *  안드로이드 앱의 웹뷰는 움직이는 것이 있으면 한가한 때가 없어서, 줄이는 표시가 도는 동안 한 번 그릴 때마다 4초씩 걸리다 이미지가 빠졌다(QA 12/26). 만들어지는 바이트는 toBlob 과 같다 */
function jpegBlob(canvas, quality) {
  const [head, body = ""] = canvas.toDataURL("image/jpeg", quality).split(",");
  if (head !== "data:image/jpeg;base64" || !body || body.length > Math.ceil(FEEDBACK_IMAGES.bytes / 3) * 4) return null; // 넘는 것은 바이트로 바꾸지 않는다
  const blob = new Blob([Uint8Array.from(atob(body), (c) => c.charCodeAt(0))], { type: "image/jpeg" });
  return blob.size <= FEEDBACK_IMAGES.bytes ? blob : null;
}
/** 고른 그림 하나를 보낼 꼴로 → { blob(JPEG), width, height }. 화면은 이 blob 을 작게 보여 준다(가는 것과 같은 그림). 못 여는 파일이면 err.code BAD_IMAGE */
export async function feedbackImage(file) {
  const url = URL.createObjectURL(file), canvas = document.createElement("canvas");
  try {
    const img = new Image();
    img.src = url;
    let refused = false;
    // 크로미움 149 까지의 안드로이드는 큰 사진을 다 불러와 놓고도 decode() 만 실패로 돌려준다(update272, QA 12/26). 그릴 수는 있어서, 불러온 그림이면 그려 본다
    await img.decode().catch((e) => { if (!(img.complete && img.naturalWidth > 0)) throw e; refused = true; });
    const w = img.naturalWidth, h = img.naturalHeight;
    if (!(w > 0 && h > 0)) throw err("BAD_IMAGE"); // 크기가 없는 SVG
    for (const [area, quality] of IMAGE_TRIES) {
      const k = Math.min(1, Math.sqrt(area / (w * h)), IMAGE_SIDE / Math.max(w, h));
      canvas.width = Math.max(1, Math.round(w * k));
      canvas.height = Math.max(1, Math.round(h * k));
      const g = canvas.getContext("2d");
      g.fillStyle = "#fff"; // JPEG 에는 투명한 곳이 없다: 안 칠하면 까맣게 나온다
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.imageSmoothingQuality = "high";
      g.drawImage(img, 0, 0, canvas.width, canvas.height);
      if (refused && g.getImageData(0, 0, canvas.width, canvas.height).data.every((v) => v === 255)) break; // 아무것도 안 그려졌다(WebKit 에서 뒤가 잘린 JPEG): 하얀 그림은 보내지 않는다
      const blob = jpegBlob(canvas, quality);
      if (blob) return { blob, width: canvas.width, height: canvas.height };
    }
  } catch (e) {
    throw err("BAD_IMAGE", { cause: e });
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = canvas.height = 0; // 사파리는 그리던 자리를 늦게 비운다
  }
  throw err("BAD_IMAGE");
}

/**
 * 의견 하나 보내기. { kind: 'bug' | 'idea' | 'source', title(머리말을 붙인 제목, 비워도 됨), what(내용, 꼭), app(앱 정보 '0.10.0 · Android 14 · 앱 · 2026년 2학기') }
 * source 는 title '[출처] 과정 이름 · 줄 이름'(의견 보내기 화면에서 보낸 것은 '[출처] 학과 이름'이나 '[출처]'), what 첫 줄에 공개 문서 주소(꼭), 한 줄 비우고 문서 내용(없어도 됨). 학번, 성적, 수강한 과목은 넣지 않는다(법무 12/14)
 * images: feedbackImage 가 준 blob 들(세 장까지, feedbackImagesOn(kind) 일 때만)
 * → { id }. 실패하면 err.code: OFF(켜는 날 전), BAD_KIND, EMPTY, NO_URL(source 의 첫 줄이 http 주소가 아님), OFFLINE, LIMIT(이번 한 시간 칸이 다 참), FAILED,
 *   IMAGES_OFF(이미지를 못 붙이는 때나 종류), BAD_IMAGE(네 장부터, JPEG 가 아니거나 너무 큼), LIMIT_IMAGES(이미지가 든 의견을 더 못 받음: 글만은 보낼 수 있다)
 */
export async function sendFeedback({ kind, title = "", what = "", app = "", images = [] } = {}) {
  if (!feedbackOn()) throw err("OFF");
  if (!FEEDBACK_KINDS.includes(kind)) throw err("BAD_KIND");
  const body = String(what ?? "").trim().slice(0, FEEDBACK_LIMITS.what);
  if (!body) throw err("EMPTY");
  if (kind === "source" && !/^https?:\/\/[^\s/.]+\.\S+/i.test(body)) throw err("NO_URL");
  const head = String(title ?? "").trim().slice(0, FEEDBACK_LIMITS.title), info = String(app ?? "").trim().slice(0, FEEDBACK_LIMITS.app);
  const pics = [...(images || [])];
  if (pics.length && !feedbackImagesOn(kind)) throw err("IMAGES_OFF");
  if (pics.length > FEEDBACK_IMAGES.count || !pics.every((b) => b && b.type === "image/jpeg" && b.size > 0 && b.size <= FEEDBACK_IMAGES.bytes)) throw err("BAD_IMAGE");
  if (globalThis.navigator && globalThis.navigator.onLine === false) throw err("OFFLINE");
  const { db, F } = await load();
  const imgs = await Promise.all(pics.map(async (b) => F.Bytes.fromUint8Array(new Uint8Array(await b.arrayBuffer()))));
  const gate = F.doc(db, "feedbackLimit", "all"), room = F.doc(db, "feedbackLimit", "img");
  // 칸이 이어지는지는 서버 시각으로 규칙이 본다. 기기 시계로 짐작한 쪽이 막히면 다른 쪽으로 한 번 더
  const attempt = async (flip) => {
    const ref = F.doc(F.collection(db, "feedback"));
    await F.runTransaction(db, async (tx) => {
      const g = await tx.get(gate);
      const d = g.exists() ? g.data() : null;
      const w = d && d.w && typeof d.w.toMillis === "function" ? d.w.toMillis() : null;
      let same = w != null && Date.now() < w + 3600e3;
      if (flip) same = !same && w != null;
      if (same && Number(d.k) >= FEEDBACK_HOURLY) throw err("LIMIT");
      const r = imgs.length ? await tx.get(room) : null, waiting = r && r.exists() ? Number(r.data().k) : 0;
      if (waiting >= FEEDBACK_IMAGES.waiting) throw err("LIMIT_IMAGES");
      tx.set(gate, same ? { w: d.w, k: Number(d.k) + 1, last: ref.id } : { w: F.serverTimestamp(), k: 1, last: ref.id });
      if (imgs.length) tx.set(room, { k: waiting + 1, last: ref.id });
      tx.set(ref, { kind, title: head, what: body, app: info, at: F.serverTimestamp(), ...(imgs.length ? { imgs } : {}) });
    });
    return { id: ref.id };
  };
  for (const flip of [false, true]) {
    try {
      return await attempt(flip);
    } catch (e) {
      if (e && (e.code === "LIMIT" || e.code === "LIMIT_IMAGES")) throw e;
      if (e && (e.code === "unavailable" || e.code === "deadline-exceeded")) throw err("OFFLINE", { cause: e });
      if (!(e && e.code === "permission-denied") || flip) throw err("FAILED", { cause: e });
    }
  }
  throw err("FAILED");
}

// ---------------------------------------------------------------- 계정 지우기

/** 로그인한 지 오래됐나. Firebase 는 5분이 지난 로그인으로는 계정을 지워 주지 않는다(지우는 데 걸리는 시간을 빼고 3분). 모르면 그대로 지워 본다 */
async function loginIsOld(user) {
  try { return !(Date.now() - Date.parse((await user.getIdTokenResult()).authTime) < 3 * 60e3); } catch { return false; }
}

export async function deleteAccount({ store = null } = {}) {
  await me();
  const { auth } = await load();
  // 다시 로그인은 지우기 전에 묻는다(update202, QA 12/16): 다 지운 뒤에 물으면 그 창을 닫았을 때 서버 자료만 없어지고 계정은 남는다.
  // 차례를 기다리기 전이기도 하다: 구글 창은 누른 자리에서 바로 열어야 브라우저가 막지 않는다
  // 애플 계정은 늘 묻는다(update209): 애플과의 연결을 끊는 데 방금 받은 코드가 든다
  if ((wayOf(auth.currentUser) === "apple" || (await loginIsOld(auth.currentUser))) && !(await askAgain(auth.currentUser))) throw err("CANCELLED");
  return inTurn(() => removeAccount(store)); // 하고 있는 맞추기가 끝난 뒤에: 지우는 사이에 올린 것이 서버에 남지 않게(update200)
}

async function removeAccount(store) {
  const uid = await me();
  const { db, F, auth, A } = await load();
  // 읽을 것을 다 읽은 뒤에 지운다(update198): 읽다가 막히면 아무것도 지우지 않은 채로 실패하고, 다시 누르면 처음부터 한다
  const p = await readProfile(uid);
  const mine = async (ref) => { const s = await readDoc(F, ref).catch(orNull); return !!(s && s.exists() && s.data().uid === uid); };
  const number = !!(p && isNumber(p.tag) && (await mine(F.doc(db, "numbers", p.tag))));
  const handles = [];
  for (const key of new Set((p ? [p.handle, p.oldHandle, p.tag && !isNumber(p.tag) ? handleKey(p.nick, p.tag) : null] : []).filter(Boolean))) {
    if (await mine(F.doc(db, "handles", key))) handles.push(key);
  }
  const limited = await readDoc(F, F.doc(db, "restrictions", uid)).catch(orNull); // 이용 제한(update216)
  await dropInvite(uid); // 초대 링크(update278)는 친구를 읽기 전에 거둔다: 지우는 사이에 링크로 새 친구가 생기지 않게
  const refs = [];
  for (const sub of [["users", uid, "timetables"], ["shared", uid, "terms"], ["blocks", uid, "list"]]) {
    refs.push(...(await readDocs(F, F.collection(db, ...sub))).docs.map((d) => d.ref));
  }
  const reqs = F.collection(db, "requests");
  for (const field of ["from", "to"]) refs.push(...(await readDocs(F, F.query(reqs, F.where(field, "==", uid)))).docs.map((d) => d.ref));
  for (let i = 0; i < refs.length; i += 400) {
    const batch = F.writeBatch(db);
    for (const ref of refs.slice(i, i + 400)) batch.delete(ref);
    await batch.commit();
  }
  // 번호·열쇠·프로필(과 update138 때 남은 하루 요청 수)은 마지막에 한 번에. 번호는 누구 것이었는지만 지워 '안 씀'으로 남기고(다시 남에게 주지 않는다),
  // 닉네임이 든 열쇠는 지운다(법무 11/17). 규칙은 프로필을 같이 지울 때만 거두고 지우게 한다
  const last = F.writeBatch(db);
  if (number) last.set(F.doc(db, "numbers", p.tag), { retired: true });
  for (const key of handles) last.delete(F.doc(db, "handles", key));
  last.delete(F.doc(db, "limits", uid));
  if (limited && limited.exists()) last.delete(F.doc(db, "restrictions", uid));
  last.delete(F.doc(db, "profiles", uid));
  last.delete(F.doc(db, "users", uid));
  await last.commit();
  writeNames(store, uid, {}); // 이 기기의 친구 이름(update166)
  if (store) for (const k of [namesSyncKey(uid), SEEN_KEY, LIMIT_KEY, INVITE_KEY]) dropKey(store, k); // 친구 이름 맞추기 기록(update174), 서버에 있던 것(update200), 이용 제한을 본 때, 초대 링크를 볼 때
  await leaveApple(auth.currentUser);
  try {
    await A.deleteUser(auth.currentUser);
  } catch (e) {
    if (!e || e.code !== "auth/requires-recent-login") throw err("FAILED", { cause: e });
    if (!(await askAgain(auth.currentUser))) throw err("FAILED", { cause: e }); // 서버 자료는 이미 지웠으니 창을 닫았어도 알린다. 다시 누르면 이어서 지운다
    await leaveApple(auth.currentUser);
    await A.deleteUser(auth.currentUser);
  }
  signUp = null;
  setMark(false);
}
