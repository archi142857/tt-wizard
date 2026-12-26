// 로그인·동기화·친구·관리자 화면 끝까지 시험: Firebase 에뮬레이터(Auth 9099, Firestore 8085)에서 web/js/account.js·admin-core.js 를 여러 사람(A·B·C·D·E·R·S)으로 돌린다.
//   cd firebase && npx firebase emulators:exec --only auth,firestore --project demo-ttw "node ../tests/account_e2e.mjs"
import * as appM from "firebase/app";
import * as authM from "firebase/auth";
import * as fsM from "firebase/firestore";
import * as account from "../web/js/account.js";
import * as core from "../web/js/admin-core.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const store = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { get: (k) => (m.has(k) ? JSON.parse(JSON.stringify(m.get(k))) : null), set: (k, v) => m.set(k, JSON.parse(JSON.stringify(v))), keys: () => [...m.keys()],
    remove: (k) => m.delete(k), m };
};
const as = (sub, email, more = {}) => account.configure({
  ...more,
  sdk: { app: appM, auth: authM, firestore: fsM },
  config: { apiKey: "demo-key", projectId: "demo-ttw", authDomain: "demo-ttw.firebaseapp.com" },
  connect: async ({ auth, db }) => {
    authM.connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    fsM.connectFirestoreEmulator(db, "127.0.0.1", 8085);
    await authM.signInWithCredential(auth, authM.GoogleAuthProvider.credential(JSON.stringify({ sub: sub, email, email_verified: true })));
  },
});
// 에뮬레이터 주인(규칙을 거치지 않음)으로 쓰고 읽기: 옛 판 앱이 남긴 자료를 만들고, 서버에 무엇이 남았는지 본다
const base = "http://127.0.0.1:8085/v1/projects/demo-ttw/databases/(default)/documents";
const enc = (path) => path.split("/").map(encodeURIComponent).join("/");
const owner = (path, fields) => fetch(`${base}/${enc(path)}`, {
  method: "PATCH", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" }, body: JSON.stringify({ fields }) });
const value = (v) => ("stringValue" in v ? v.stringValue : "integerValue" in v ? Number(v.integerValue) : "booleanValue" in v ? v.booleanValue : "timestampValue" in v ? "time" : null);
const peek = async (path) => {
  const r = await fetch(`${base}/${enc(path)}`, { headers: { Authorization: "Bearer owner" } });
  if (r.status === 404) return null;
  const j = await r.json();
  return Object.fromEntries(Object.entries(j.fields || {}).map(([k, v]) => [k, value(v)]));
};
/** 관리자 기록을 남은 차례대로(규칙을 거치지 않고) */
const logsIn = async () => {
  const j = await (await fetch(`${base}/adminLog?pageSize=300`, { headers: { Authorization: "Bearer owner" } })).json();
  return (j.documents || []).map((d) => ({ at: d.fields.at.timestampValue, act: d.fields.act.stringValue, who: d.fields.who.stringValue, n: Number(d.fields.n.integerValue), by: d.fields.by.stringValue }))
    .sort((a, b) => a.at.localeCompare(b.at));
};
const str = (s) => ({ stringValue: s });
const int = (n) => ({ integerValue: String(n) });
const no = (p) => p.then(() => "ok", (e) => e.code);
const today = Math.floor(Date.now() / 86400000); // 하루 요청 수·신고의 날(세계 표준시 날짜, 규칙 today())
const out = {};
const t1 = { v: 1, id: "t1", sem: "2026-2", title: "시간표 1", created: "2026-11-01T00:00:00.000Z", updated: "2026-11-10T00:00:00.000Z", source: "manual", primary: true,
  from: { home: "919", mode: "slope" },
  items: [{ course: "881.007", no: "001", name: "유전학", instructor: "김교수", credit: 3, cls: "전필", base: [[0, 630, 705, "83", "201"]] },
          { custom: "c1", title: "병원", meetings: [[2, 600, 660, "", ""]], hidden: true }, { custom: "c2", title: "동아리", meetings: [[4, 1080, 1200, "63", "1층"]], memo: "회비" }] };
const phoneA = store({ "timetables@2026-2": [t1] });

as("google-a", "yp@snu.ac.kr");
out.userA = await account.ready();
const A = out.userA.uid;
out.statusBefore = account.syncStatus(phoneA);
out.syncA = await account.sync(phoneA);
out.statusAfter = account.syncStatus(phoneA);
// 시간표를 올리면 rev 의 서버 시각이 updated 와 같다(sync.js syncToken, update200): 그래야 올린 기기가 제가 쓴 것인지 다시 읽지 않고 안다
{
  const { fields } = await (await fetch(`${base}/users/${A}`, { headers: { Authorization: "Bearer owner" } })).json(), rev = fields.rev.mapValue.fields;
  assert.equal(rev.at.timestampValue, fields.updated.timestampValue);
  assert.equal(phoneA.get("syncSeen").token, `r:${rev.id.stringValue}`);
}
out.lastSaved = phoneA.get("syncLast");
out.nickA = await account.setNick("영표");
const tagA = out.nickA.tag;
out.profileA = await account.profile();
out.serverA = [await peek(`numbers/${tagA}`), await peek(`handles/영표#${tagA}`), await peek(`profiles/${A}`)];
as("google-b", "friend@gmail.com");
const B = (await account.ready()).uid;
out.nickB = await account.setNick("친구");
const tagB = out.nickB.tag;
out.found = await account.find(`영표#${tagA}`); // 닉네임#번호로 누구인지(요청 전 확인)
out.request = await account.request(`영표#${tagA}`);
out.again = await account.request(` 영표 # ${tagA} `); // 이미 보낸 요청: 다시 써서 막히지 않고 그대로(update111)
out.limitB = await peek(`limits/${B}`);
out.notFriendYet = await account.friendTimetables(A).then(() => "read", (e) => e.code);
out.self = await account.request(`친구#${tagB}`).catch((e) => e.code);
const unused = ["100000", "100001", "100002"].find((n) => ![tagA, tagB].includes(n));
// 번호만·닉네임이 다름·없는 번호·0 으로 시작·없는 예전 열쇠: 모두 '없는 사람'(화면은 '닉네임이나 번호가 맞지 않아요'만, 법무 11/17)
out.missing = [];
for (const text of [tagA, `#${tagA}`, `딴이름#${tagA}`, `영표#${unused}`, "영표#012345", "없는사람#0000"]) out.missing.push(await no(account.request(text)));
out.missingFind = [await no(account.find(tagA)), await no(account.find(`딴이름#${tagA}`))];
as("google-a", "yp@snu.ac.kr");
out.newsA = [await account.friendNews()]; // 켤 때 보는 것: 친구 기능을 켰는지와 받은 요청 수(update200)
out.beforeA = await account.friends();
await account.accept(out.beforeA.incoming[0].uid);
out.newsA.push(await account.friendNews());
out.afterA = await account.friends();
out.publishA = await account.sync(phoneA); // 닉네임이 있어 친구 사본도 올린다
as("google-b", "friend@gmail.com");
out.friendView = await account.friendTimetables(A);
out.alreadyFriend = await account.request(`영표#${tagA}`).catch((e) => e.code);
out.friendsOfB = await account.friends(); // A 는 snu.ac.kr 이고 보이게 둠 → school
as("google-a", "yp@snu.ac.kr");
out.sameNick = await account.setNick("영표", { showSchool: false }); // 같은 닉네임: 번호 그대로, 학교 계정 숨기기만(update112)
out.renamed = await account.setNick("영표바꿈"); // 닉네임을 바꿔도 번호 그대로, 예전 열쇠는 지운다
out.renamedKeys = [await peek(`handles/영표#${tagA}`), await peek(`handles/영표바꿈#${tagA}`)];
as("google-b", "friend@gmail.com");
out.friendsOfB2 = await account.friends();
out.afterRename = [await no(account.find(`영표#${tagA}`)), (await account.find(`영표바꿈#${tagA}`)).uid]; // 바꾸기 전 링크는 열리지 않는다
as("google-a", "yp@snu.ac.kr");
await account.setNick("영표");
// A 의 다른 기기: 비어 있다가 서버에서 받는다
as("google-a", "yp@snu.ac.kr");
const laptopA = store({});
out.laptop = await account.sync(laptopA);
out.laptopList = laptopA.get("timetables@2026-2");
// 로그아웃하며 기기 시간표를 지울 때 forget 을 같이 부르면, 다시 로그인해도 서버 것을 지우지 않고 받는다(update112)
const wiped = store({ "timetables@2026-2": [t1] });
await account.sync(wiped);
wiped.m.delete("timetables@2026-2");
account.forget(wiped);
out.forgotKeys = wiped.keys();
out.afterForget = await account.sync(wiped);
out.afterForgetList = (wiped.get("timetables@2026-2") || []).map((t) => t.id);
// 이 기기에서 지우면 다른 기기에서도 지운다
phoneA.set("timetables@2026-2", []);
out.deleteSync = await account.sync(phoneA);
out.laptop2 = await account.sync(laptopA);
out.laptopAfter = laptopA.get("timetables@2026-2");

// 예전 네 자리 번호(옛 판 앱이 만든 프로필): 새 앱이 처음 프로필을 읽을 때 번호를 받고, 네 자리 열쇠는 예전 열쇠로 남겨 그때 초대 링크가 열린다
as("google-d", "old@gmail.com");
const D = (await account.ready()).uid;
await owner("handles/옛사람#0420", { uid: str(D) });
await owner(`profiles/${D}`, { nick: str("옛사람"), tag: str("0420"), handle: str("옛사람#0420"), showSchool: { booleanValue: true }, school: { booleanValue: false } });
out.migrated = await account.profile();
out.migratedAgain = await account.profile(); // 두 번째는 그대로
const tagD = out.migrated.tag;
out.migratedDoc = await peek(`profiles/${D}`);
as("google-b", "friend@gmail.com");
out.oldLink = await account.request("옛사람#0420"); // 예전 초대 링크
out.newKeyD = await account.find(`옛사람#${tagD}`);
out.numberOnlyD = await no(account.find(tagD));
// 옮긴 사람이 닉네임을 바꾸면 네 자리 예전 열쇠도 같이 지운다(법무 11/17: 바꾸기 전 초대 링크·QR 은 열리지 않는다)
as("google-d", "old@gmail.com");
out.renamedD = await account.setNick("옛사람2");
out.renamedDKeys = [await peek("handles/옛사람#0420"), await peek(`handles/옛사람#${tagD}`), await peek(`handles/옛사람2#${tagD}`)];
out.renamedDDoc = await peek(`profiles/${D}`);
as("google-b", "friend@gmail.com");
out.oldLinkAfterRename = await no(account.request("옛사람#0420"));
// update136 판 앱이 만든 프로필: 번호는 있는데 찾는 열쇠가 없다(S) / 열쇠 칸에 네 자리 열쇠가 있다(R). 새 앱이 처음 읽을 때 고친다
const known = () => [tagA, tagB, tagD, unused];
as("google-r", "r@gmail.com");
const R = (await account.ready()).uid;
const tagR = ["200001", "200002", "200003"].find((n) => !known().includes(n));
await owner(`numbers/${tagR}`, { uid: str(R) });
await owner("handles/옛판#0101", { uid: str(R) });
await owner(`profiles/${R}`, { nick: str("옛판"), tag: str(tagR), handle: str("옛판#0101"), showSchool: { booleanValue: true }, school: { booleanValue: false } });
out.fixedR = await account.profile();
out.fixedDocR = await peek(`profiles/${R}`);
as("google-s", "s@gmail.com");
const S = (await account.ready()).uid;
const tagS = ["200004", "200005", "200006"].find((n) => !known().includes(n) && n !== tagR);
await owner(`numbers/${tagS}`, { uid: str(S) });
await owner(`profiles/${S}`, { nick: str("새판"), tag: str(tagS), showSchool: { booleanValue: true }, school: { booleanValue: false } });
out.fixedS = await account.setNick("새판"); // 닉네임 저장에서도 고친다
out.fixedDocS = await peek(`profiles/${S}`);
as("google-b", "friend@gmail.com");
out.foundR = [(await account.find(`옛판#${tagR}`)).uid, (await account.request("옛판#0101")).uid];
out.foundS = (await account.find(`새판#${tagS}`)).uid;

// 하루 요청 수는 없앴다(update139, 사용자 11/17 22:54): update138 때 다 쓴 것으로 남아 있어도 보내고, 그 문서는 새로 쓰지 않는다
as("google-e", "e@gmail.com");
const E = (await account.ready()).uid;
out.nickE = await account.setNick("Tt_Lim");
const tagE = out.nickE.tag;
await owner(`limits/${E}`, { day: int(today), sent: int(20) });
out.afterCap = [await account.request(`영표#${tagA}`), await account.request(`친구#${tagB}`)];
out.limitE = await peek(`limits/${E}`);
as("google-b", "friend@gmail.com");
out.caseFree = await account.find(`tt_lim#${tagE}`); // 열쇠는 대소문자 차이 없이

// 관리자 화면(update140): 관리자 문서(콘솔에서 만든 주인 = B, 에뮬레이터에서는 owner 로 쓴다)가 있어도 비밀번호로 잠금을 풀어야 관리자 일이 된다
const makeAdmin = (uid) => owner(`admins/${uid}`, { on: { booleanValue: true } });
const PW = "시간표 마법사 관리자 비밀번호", PW2 = "두 번째 관리자의 긴 비밀번호", PW3 = "주인이 새로 바꾼 비밀번호 문장";
as("google-a", "yp@snu.ac.kr");
out.notAdmin = [await account.isAdmin(), (await core.state()).role, await no(core.retag(`친구#${tagB}`, "100003")), await no(core.reports()),
  await no(core.setPassword(PW))];
as("google-c", "other@gmail.com");
const C = (await account.ready()).uid;
out.nickC = await account.setNick("영표"); // 같은 닉네임의 다른 사람: 번호가 달라 서로 다른 사람이다
const tagC = out.nickC.tag;
await makeAdmin(B);
as("google-b", "friend@gmail.com");
out.isAdminB = await account.isAdmin();
out.stateB0 = await core.state();
out.lockedRetag = await no(core.retag(`영표#${tagA}`, tagC)); // 비밀번호를 정하기 전(잠김)
out.shortPw = await no(core.setPassword("짧은 말"));
out.setPw = typeof (await core.setPassword(PW)).until;
out.stateB1 = await core.state();
out.setAgain = await no(core.setPassword(PW3)); // 처음 한 번만(바꾸기는 changePassword)
await core.lock();
out.stateB2 = (await core.state()).until;
out.lockedReports = await no(core.reports());
out.wrongPw = await no(core.unlock("틀린 비밀번호를 넣어 봄"));
out.unlocked = typeof (await core.unlock(PW)).until;
out.taken = await no(core.retag(`영표#${tagA}`, tagC)); // C 가 쓰는 번호
const used = new Set([...known(), tagR, tagS, tagE, tagC]);
// 0으로 시작하는 번호(11/18)로 바꿔 줘 본다
const fresh = () => { for (let n = 4; ; n++) { const s = String(n).padStart(6, "0"); if (!used.has(s)) { used.add(s); return s; } } };
const newTag = fresh(), newTagC = fresh();
out.retag = await core.retag(` 영표 #${tagA}`, newTag);
out.retagByNumber = await core.retag(tagC, newTagC); // 관리자는 번호만으로도 찾는다
out.retagServer = [await peek(`numbers/${tagA}`), await peek(`numbers/${newTag}`), await peek(`handles/영표#${tagA}`), await peek(`handles/영표#${newTag}`)];
const nobody = fresh();
out.retagMissing = [await no(core.retag(`영표#${nobody}`, fresh())), await no(core.retag(nobody, fresh()))];
out.retagBad = [await no(core.retag("영표", "100008")), await no(core.retag(`영표#${newTag}`, "12a4")), await no(core.retag(`영표#${newTag}`, "1234567"))];
out.oldHandle = await no(account.request(`영표#${tagA}`)); // 옛 번호의 열쇠는 지웠다
out.reuseRetired = await no(core.retag(`영표#${newTagC}`, tagA)); // 거둔 번호는 다시 주지 않는다
as("google-a", "yp@snu.ac.kr");
out.profileRetag = await account.profile();
out.keepTag = await account.setNick("영표", { showSchool: true }); // 바뀐 번호 그대로 쓴다
as("google-c", "other@gmail.com");
out.profileC = await account.profile();

// 닉네임 신고(앱 안 목록): 신고는 누구나, 읽고 처리 표시는 열린 관리자(B)만
as("google-a", "yp@snu.ac.kr");
const pC = await account.find(`영표#${newTagC}`);
out.report = await account.report(pC, "impersonation", "  저랑 같은 닉네임이에요  ");
out.reportAgain = await no(account.report(pC, "nick")); // 같은 사람은 하루 한 번
out.reportBad = [await no(account.report(pC, "spam")), await no(account.report({ uid: A, nick: "영표", tag: newTag }, "nick")), await no(account.report(null, "nick"))];
out.reportList = await no(core.reports());
as("google-d", "old@gmail.com");
out.report2 = await account.report(pC, "stranger", "가".repeat(250)); // 덧붙임 글은 200자까지
as("google-b", "friend@gmail.com");
out.open = await core.reports();
await core.closeReport(out.report.id);
out.openAfter = (await core.reports()).map((r) => r.id);
out.all = await core.reports({ all: true });
// 한 사람이 받은 신고(update204, 회원 줄을 펼 때): 끝낸 것까지. 받은 것이 없으면 기록도 없고, 있으면 그 사람 번호로 남는다
out.received = [(await core.reportsOf(C, newTagC)).map((r) => r.state).sort(), await core.reportsOf(B, tagB)];
as("google-a", "yp@snu.ac.kr");
out.receivedNotAdmin = await no(core.reportsOf(C, newTagC));
out.closeNotAdmin = await no(core.closeReport(out.report2.id));

// 관리자 더하기·빼기(주인 B 만): C 를 더하면 C 는 자기 비밀번호를 정하고 연다. 주인이 아니라 관리자를 더하지는 못한다
as("google-b", "friend@gmail.com");
out.addBad = [await no(core.addAdmin("영표")), await no(core.addAdmin(`없는사람#${fresh()}`)), await no(core.addAdmin(`친구#${tagB}`))];
out.addC = await core.addAdmin(`영표#${newTagC}`);
out.addAgain = await no(core.addAdmin(`영표#${newTagC}`));
out.adminList = (await core.admins()).map((r) => [r.uid, r.role, r.nick, r.tag, r.me]);
as("google-c", "other@gmail.com");
out.stateC0 = await core.state();
out.setC = typeof (await core.setPassword(PW2)).until;
out.cReports = (await core.reports({ all: true })).length;
out.cNotOwner = [await no(core.admins()), await no(core.addAdmin(`친구#${tagB}`)), await no(core.resetPassword(B)), await no(core.logs())];
as("google-b", "friend@gmail.com");
await core.resetPassword(C);
as("google-c", "other@gmail.com");
out.stateC1 = await core.state();
as("google-b", "friend@gmail.com");
await core.removeAdmin(C);
out.removeSelf = await no(core.removeAdmin(B));
as("google-c", "other@gmail.com");
out.stateC2 = [await account.isAdmin(), (await core.state()).role];
// 내 비밀번호 바꾸기(열린 동안)
as("google-b", "friend@gmail.com");
await core.changePassword(PW3);
await core.lock();
out.oldPw = await no(core.unlock(PW));
out.newPw = typeof (await core.unlock(PW3)).until;
// 넣어 보기는 한 시간에 열 번까지(update143 보안 점검: 무차별 대입 막기). B 는 이 시간 칸에서 다섯 번 넣어 봤다(정하기·틀림·열기·옛 비밀번호·새 비밀번호).
// 열려 있는 동안 틀려도 열린 시간은 그대로다(아래 정리하기를 그대로 한다)
out.tries = [];
for (let i = 0; i < 5; i++) out.tries.push(await no(core.unlock(`틀린 비밀번호를 ${i + 1}번 더 넣어 봄`)));
out.tooMany = await core.unlock(PW3).then(() => "opened", (e) => [e.code, typeof e.retry === "string" && !Number.isNaN(Date.parse(e.retry))]);

// 막기: B 가 A 를 막으면 친구가 끊기고 A 는 다시 요청 못 한다
as("google-b", "friend@gmail.com");
await account.block(A);
out.blockedB = await account.friends();
as("google-a", "yp@snu.ac.kr");
out.blockedRequest = await no(account.request(`친구#${tagB}`));
out.limitA = await peek(`limits/${A}`);
out.cantSee = await account.friendTimetables(B).then(() => "read", (e) => e.code);
// 계정 지우기: 번호는 '안 씀'으로 남기고(다시 주지 않음), 닉네임이 든 열쇠와 프로필은 지운다
await account.deleteAccount();
as("google-b", "friend@gmail.com");
out.afterDelete = await account.friendTimetables(A).then((r) => r.length, () => "denied");
out.handleGone = await no(account.request(`영표#${newTag}`));
out.leftA = [await peek(`numbers/${newTag}`), await peek(`handles/영표#${newTag}`), await peek(`profiles/${A}`)];
// 예전 열쇠가 있던 사람(D)이 계정을 지우면 예전 열쇠도 지운다
as("google-d", "old@gmail.com");
await account.deleteAccount();
as("google-b", "friend@gmail.com");
out.oldLinkGone = [await no(account.request("옛사람#0420")), await no(account.request(`옛사람2#${tagD}`))];
out.leftD = [await peek(`numbers/${tagD}`), await peek("handles/옛사람#0420"), await peek(`handles/옛사람#${tagD}`), await peek(`handles/옛사람2#${tagD}`)];
// update138 때 남은 하루 요청 수도 계정과 같이 지운다
as("google-e", "e@gmail.com");
await account.deleteAccount();
out.leftE = [await peek(`limits/${E}`), await peek(`profiles/${E}`), await peek(`handles/tt_lim#${tagE}`)];
// 지운 계정이 남긴 번호·열쇠(옛 판 앱으로 계정을 지우면 남는다): 관리자가 찾아 정리한다(법무 11/17: 늦어도 5일 안에)
const ghostNum = fresh();
await owner(`numbers/${ghostNum}`, { uid: str("ghost-uid") });
await owner("handles/유령#0777", { uid: str("ghost-uid") });
as("google-c", "other@gmail.com");
out.orphanNotAdmin = await no(core.orphans());
as("google-b", "friend@gmail.com");
out.orphans = await core.orphans();
out.cleaned = await core.cleanOrphans(out.orphans);
out.orphanLeft = [await peek(`numbers/${ghostNum}`), await peek("handles/유령#0777")];
out.orphansAfter = await core.orphans();
// 회원 명단(update195, 법무 12/15): 처리방침 12/24 판이 시행되는 날부터만. 닉네임을 정한 계정의 닉네임#번호와 학교 계정 표시, 인원 수까지
out.members = await core.members().catch((e) => e.code);
// 찾기(update204): 닉네임#번호의 앞부분이나 번호의 앞부분. 없으면 기록도 없다
out.searched = core.membersOpen() ? await Promise.all(["친", `친구#${tagB.slice(0, 3)}`, tagB, `#${tagB}`, "없는사람", "#"].map((t) => core.findMembers(t))) : await core.findMembers("친").catch((e) => e.code);
// 관리자 기록(update195): 관리자가 한 일이 모두 남고 주인만 본다
out.logs = (await core.logs()).rows;
out.chores = await core.chores(await core.logs()); // 지울 만큼 오래된 기록은 없고, 남은 것은 방금 찾아봤다
out.choresEmpty = (await core.chores({ rows: [], next: null })).due; // 찾아본 기록이 없으면 찾을 때가 됐다
out.feedbackUse = await core.feedbackUse();
as("google-a", "yp@snu.ac.kr"); // 지운 계정으로 다시 들어온 사람(관리자 아님)
await account.ready();
out.logsNotAdmin = await no(core.logs());
out.choresNotOwner = await no(core.chores({ rows: [], next: null }));

// 이용 제한(update216)과 의견의 이미지(update256): 여기서부터는 켜는 날(2026-12-31, 2026-12-27)의 해만 2020 으로 바꾼 규칙으로 돈다(위는 모두 원래 규칙). 날이 account.js 와 같은지는 test_account.py 가 글로 본다
const rulesFile = readFileSync(new URL("../firebase/firestore.rules", import.meta.url), "utf8");
const early = ["restrictOpen", "feedbackImagesOpen"].reduce((text, name) => {
  const next = text.replace(new RegExp(`(function ${name}\\(\\) \\{\\s*return request\\.time >= timestamp\\.date\\()\\d{4}`), (m, head) => `${head}2020`);
  assert.notEqual(next, text, name);
  return next;
}, rulesFile);
const loaded = await fetch("http://127.0.0.1:8085/emulator/v1/projects/demo-ttw:securityRules", { method: "PUT", body: JSON.stringify({ rules: { files: [{ content: early }] } }) });
assert.ok(loaded.ok, `규칙을 바꿔 넣지 못했다(${loaded.status})`);
// 의견 보내기의 이미지: 진짜 SDK 로 보내서 서버의 의견 문서에 바이트 그대로 있는지, 아직 안 옮긴 수가 하나씩 느는지
{
  as("google-b", "friend@gmail.com", { feedbackFrom: "2020-01-01", feedbackImagesFrom: "2020-01-01" });
  const at = async (path) => (await (await fetch(`${base}/${path}`, { headers: { Authorization: "Bearer owner" } })).json()).fields;
  const pics = [200000, 1234, 200000].map((n, k) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + k) % 256));
  const send = (images) => account.sendFeedback({ kind: "bug", title: "[버그] 이미지", what: "글", app: "시험", images: images.map((u) => new Blob([u], { type: "image/jpeg" })) });
  const { id } = await send(pics), doc = await at(`feedback/${id}`);
  assert.deepEqual(doc.imgs.arrayValue.values.map((v) => Buffer.compare(Buffer.from(v.bytesValue, "base64"), Buffer.from(pics[doc.imgs.arrayValue.values.indexOf(v)]))), [0, 0, 0]);
  assert.deepEqual(Object.keys(doc).sort(), ["app", "at", "imgs", "kind", "title", "what"]); // 파일 이름과 계정은 가지 않는다
  await send([pics[1]]);
  assert.equal((await at("feedbackLimit/img")).k.integerValue, "2");
  await send([]);
  assert.deepEqual([(await at("feedbackLimit/img")).k.integerValue, (await at("feedbackLimit/all")).k.integerValue], ["2", "3"]); // 글만 보낸 것은 세지 않는다
}
const on = { restrictFrom: "2020-01-01" }, asB = () => as("google-b", "friend@gmail.com", on), asC = () => as("google-c", "other@gmail.com", on);
as("google-b", "friend@gmail.com");
out.restrictEarly = [await no(core.restrict(C, { rename: true, why: 2 })), await account.restriction()]; // 켜는 날 전의 화면
asB();
await account.request(`영표#${newTagC}`); // C 가 받은 요청
out.restrictBad = [await no(core.restrict(C, { days: 7, why: 7 })), await no(core.restrict(C, { days: 3, why: 2 })), await no(core.restrict(C, { why: 2 })), await no(core.restrict("nobody", { days: 7, why: 2 })), await no(core.free(C))];
asC();
const phoneC = store();
out.restrictNone = [await account.restriction({ store: phoneC }), phoneC.keys()];
asB();
out.rename = await core.restrict(C, { rename: true, why: 2 });
out.renameTwice = await no(core.restrict(C, { rename: true, why: 2 }));
out.renameServer = [await peek(`profiles/${C}`), await peek(`handles/영표#${newTagC}`), await peek(`handles/임시닉네임#${newTagC}`), await peek(`restrictions/${C}`)];
asC();
out.renameSeen = [await account.restriction({ store: phoneC, fresh: true }), phoneC.keys(), await account.profile()]; // 프로필을 읽기 전에도 안다
out.tempKept = await account.setNick("임시 닉네임", { showSchool: false }); // 닉네임을 그대로 두고 다른 것만
out.tempStill = (await account.restriction()).rename;
out.tempChosen = (await account.setNick("새이름")).nick;
out.tempOver = [await account.restriction(), await no(account.setNick("임시 닉네임")), await no(account.setNick("임시닉네임"))]; // 새로 정하면 알림이 없어지고, 임시 닉네임을 스스로 고를 수는 없다(띄어쓰기만 다른 것도)
asB();
out.hold = await core.restrict(C, { days: 7, why: 5 });
asC();
out.heldStops = [await no(account.accept(B)), await no(account.request(`새판#${tagS}`)), await no(account.setNick("다른이름")), await no(account.report({ uid: B, nick: "친구", tag: tagB }, "nick"))];
out.heldWhy = await account.setNick("다른이름").catch((e) => [e.code, e.why, e.until]);
out.heldSeen = await account.restriction();
out.heldKeeps = [await no(account.setNick("새이름", { showSchool: true })), await no(account.sync(store({ "timetables@2026-2": [t1] }))), (await account.friends()).incoming.length];
asB();
out.holdRename = await core.restrict(C, { rename: true, why: 2 }); // 정지된 사람의 닉네임만 바꾸면 정지는 그대로 간다
await core.free(C);
out.freeTwice = await no(core.free(C));
// 앱을 켜 둔 사이에 바뀐 것: 화면이 옛 닉네임을 든 채 학교 계정 표시만 바꾸면 옛 닉네임이 되살아나지 않는다. 새로 정하는 것은 된다
as("google-s", "s@gmail.com", on);
await account.profile();
await owner(`handles/임시닉네임#${tagS}`, { uid: str(S) });
await owner(`profiles/${S}`, { nick: str("임시 닉네임"), tag: str(tagS), handle: str(`임시닉네임#${tagS}`), showSchool: { booleanValue: true }, school: { booleanValue: false } });
await owner(`restrictions/${S}`, { rename: { booleanValue: true }, why: int(2), days: int(0), from: { timestampValue: new Date().toISOString() } });
out.staleNick = [(await account.setNick("새판", { showSchool: false })).nick, (await account.restriction({ fresh: true })).rename, (await account.setNick("새판 둘")).nick, await account.restriction()];
asC();
out.freed = [await account.restriction({ fresh: true }), await no(account.accept(B)), (await account.setNick("다른이름")).nick];
asB();
// 옛 판 앱에서 '임시닉네임'을 고른 사람은 이미 임시 닉네임인 것으로 본다
await owner(`handles/임시닉네임#${tagS}`, { uid: str(S) });
await owner(`profiles/${S}`, { nick: str("임시닉네임"), tag: str(tagS), handle: str(`임시닉네임#${tagS}`), showSchool: { booleanValue: true }, school: { booleanValue: false } });
out.sameKey = await no(core.restrict(S, { rename: true, why: 1 }));
out.both = await core.restrict(C, { rename: true, days: 30, why: 1 });
asC();
out.bothSeen = await account.restriction({ fresh: true });
await account.deleteAccount(); // 정지된 동안에도 계정은 지울 수 있고 제한 문서도 같이 지운다(법무 12/17)
out.leftC = [await peek(`restrictions/${C}`), await peek(`profiles/${C}`), await peek(`handles/임시닉네임#${newTagC}`), await peek(`numbers/${newTagC}`)];
await owner("restrictions/ghost-uid", { rename: { booleanValue: false }, why: int(2), days: int(7), from: { timestampValue: "2026-01-01T00:00:00Z" } }); // 옛 판 앱으로 계정을 지우면 남는다
asB();
out.limitOrphans = await core.orphans();
out.limitCleaned = [await core.cleanOrphans(out.limitOrphans), await peek("restrictions/ghost-uid")];
out.limitLogs = (await core.logs()).rows.slice(0, 7).reverse().map((r) => [r.act, r.who, r.n, r.why]);
// 친구 초대 링크(update278, 법무 12/27): 링크를 만든 사람이 미리 수락한 것이라, 링크로 온 사람이 누르면 만든 사람이 다시 수락하지 않아도 친구가 된다
{
  const DAY = 86400e3, who = async (k, more) => { as(`google-${k}`, `${k}@gmail.com`, more); return (await account.ready()).uid; };
  const codeOf = (link) => new URLSearchParams(new URL(link).hash.slice(1)).get("k"), near = (iso, ms) => Math.abs(Date.parse(iso) - Date.now() - ms) < 600e3;
  const old = (uid, code, days, left = 10) => owner(`invites/${code}`, { uid: str(uid), left: int(left), created: { timestampValue: new Date(Date.now() - days * DAY).toISOString() } }); // 만든 때를 앞으로 옮긴다
  const H = await who("host"), host = await account.setNick("초대한이"), at = `초대한이#${host.tag}`, first = await account.openInvite(host), code = codeOf(first.link);
  assert.match(code, /^[0-9A-Za-z]{16}$/);
  assert.equal(first.link, `${account.inviteLink(host)}&k=${code}`);
  assert.ok(first.left === 10 && near(first.until, 7 * DAY));
  assert.deepEqual([await peek(`invites/${code}`), await peek(`inviteOf/${H}`)], [{ uid: H, created: "time", left: 10 }, { code }]);
  assert.deepEqual([await account.invitation(at, code), await no(account.request(at, { code }))], [null, "SELF"]); // 내 링크를 내가 열었다
  // 온 사람: 살아 있는 링크인지 알고, 누르면 바로 친구다. 닉네임이 지금 것과 다르거나 모르는 값이면 링크가 없는 것과 같다
  const G1 = await who("guest1"), shown = await account.invitation(at, code);
  assert.ok(shown.left === 10 && near(shown.until, 7 * DAY));
  for (const [text, k] of [[`딴이름#${host.tag}`, code], [at, "A".repeat(16)], [at, "짧은 값"], [at, ""], ["", code]]) assert.equal(await account.invitation(text, k), null);
  await account.setNick("온사람");
  await account.block(H); // 막아 둔 사람이어도 스스로 친구가 되면 풀린다
  assert.deepEqual(await account.request(at, { code }), { uid: H, accepted: true });
  const mine = await account.friends();
  assert.deepEqual([mine.friends.map((x) => x.nick), mine.joined, mine.blocked, mine.invite], [["초대한이"], [], [], null]);
  assert.equal(await no(account.request(at, { code })), "ALREADY");
  const G2 = await who("guest2"); // 요청을 먼저 보내 둔 사람
  await account.setNick("먼저보냄");
  assert.deepEqual([await account.request(at), await account.request(at, { code: "B".repeat(16) }), await account.request(at, { code })], [{ uid: H, accepted: false }, { uid: H, accepted: false }, { uid: H, accepted: true }]);
  assert.equal((await peek(`invites/${code}`)).left, 8);
  assert.equal(await no(account.request(`딴이름#${host.tag}`, { code })), "NOT_FOUND");
  // 여럿이 한꺼번에 누르면 자리가 그사이 줄어든 사람도 다시 해서 친구가 된다: 읽은 뒤에 한 자리가 줄게 한다
  const G3 = await who("guest3");
  await account.setNick("늦은사람");
  {
    const { runTransaction } = fsM;
    let raced = 0;
    const slow = { ...fsM, runTransaction: (db, run, o) => runTransaction(db, async (tx) => { const r = await run(tx); if (!raced++) await old(H, code, 0, 7); return r; }, o) };
    account.configure({ sdk: { app: appM, auth: authM, firestore: slow }, config: { apiKey: "demo-key", projectId: "demo-ttw", authDomain: "demo-ttw.firebaseapp.com" }, connect: async ({ auth, db }) => {
      authM.connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
      fsM.connectFirestoreEmulator(db, "127.0.0.1", 8085);
      await authM.signInWithCredential(auth, authM.GoogleAuthProvider.credential(JSON.stringify({ sub: "google-guest3", email: "guest3@gmail.com", email_verified: true })));
    } });
    await account.ready();
    assert.deepEqual(await account.request(at, { code }), { uid: H, accepted: true });
    assert.ok(raced >= 2 && (await peek(`invites/${code}`)).left === 6);
  }
  // 만든 사람: 켤 때 누가 왔는지 알고, 알리면 표시가 없어진다. 다시 누르면 같은 링크가 다시 10명
  await who("host");
  const news = await account.friendNews(), list = await account.friends();
  assert.deepEqual([news.incoming, news.joined.map((x) => x.nick).sort(), list.joined.map((x) => x.uid)], [0, ["늦은사람", "먼저보냄", "온사람"], [G3, G2, G1]]);
  assert.deepEqual([list.friends.length, list.incoming.length, list.invite.code, list.invite.left], [3, 0, code, 6]);
  await account.seenJoined([G1, G2, "gone"]);
  assert.deepEqual([(await account.friendNews()).joined.map((x) => x.uid), (await peek(`requests/${G1}_${H}`)).link, (await account.friends()).friends.length], [[G3], undefined, 3]);
  assert.equal(codeOf((await account.openInvite(host)).link), code);
  assert.equal((await peek(`invites/${code}`)).left, 10);
  // 누구를 끊으면 링크도 거둔다: 끊은 사람이 같은 링크로 다시 들어오지 않고 요청만 보낸다
  await account.unfriend(G1);
  assert.deepEqual([await peek(`invites/${code}`), await peek(`inviteOf/${H}`)], [null, null]);
  await who("guest1");
  assert.deepEqual([await account.invitation(at, code), await account.request(at, { code })], [null, { uid: H, accepted: false }]);
  // 기한이 지난 링크: 친구가 되지 못하고, 다시 누르면 새 값이다(기기 시계가 늦어 아직 산 줄 알아도). 만든 사람이 다시 켤 때 지운다
  await who("host");
  await account.closeInvite(); // 없으면 그대로
  const two = codeOf((await account.openInvite(host)).link);
  assert.notEqual(two, code);
  await old(H, two, 7.01);
  await who("guest1");
  assert.deepEqual([await account.invitation(at, two), await account.request(at, { code: two })], [null, { uid: H, accepted: false }]);
  await who("host");
  const { now } = Date;
  Date.now = () => now() - DAY;
  const three = codeOf((await account.openInvite(host)).link);
  Date.now = now;
  assert.notEqual(three, two);
  assert.deepEqual([await peek(`invites/${two}`), (await peek(`invites/${three}`)).left], [null, 10]);
  const phone = store();
  await account.sync(phone);
  assert.ok(phone.get("inviteLook").uid === H && near(new Date(phone.get("inviteLook").at).toISOString(), 7 * DAY));
  await old(H, three, 8);
  await account.sync(phone); // 아직 볼 때가 아니다
  assert.equal((await peek(`invites/${three}`)).left, 10);
  phone.set("inviteLook", { uid: H, at: Date.now() - 1 });
  await account.sync(phone);
  assert.deepEqual([await peek(`invites/${three}`), await peek(`inviteOf/${H}`)], [null, null]);
  await old(H, codeOf((await account.openInvite(host)).link), 8); // 볼 때가 너무 멀게 적혀 있으면(기기 시계가 틀렸을 때 적은 것) 믿지 않고 본다
  phone.set("inviteLook", { uid: H, at: Date.now() + 400 * DAY });
  await account.sync(phone);
  assert.equal(await peek(`inviteOf/${H}`), null);
  await old(H, codeOf((await account.openInvite(host)).link), 8); // 친구 화면도 기한이 지난 링크를 보이지 않고, 기다리지 않고 지운다
  assert.equal((await account.friends()).invite, null);
  for (let i = 0; i < 50 && (await peek(`inviteOf/${H}`)); i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(await peek(`inviteOf/${H}`), null);
  await account.openInvite(host); // 두 기기에서 한꺼번에 거둬도 둘 다 된다
  assert.deepEqual([await Promise.all([no(account.closeInvite()), no(account.closeInvite())]), await peek(`inviteOf/${H}`)], [["ok", "ok"], null]);
  // 마지막 자리를 쓰면 링크가 없어진다
  const last = codeOf((await account.openInvite(host)).link);
  await old(H, last, 1, 1);
  await who("guest1");
  assert.deepEqual([await account.request(at, { code: last }), await peek(`invites/${last}`), await peek(`inviteOf/${H}`)], [{ uid: H, accepted: true }, null, null]);
  // 정지된 사람은 링크를 못 만들고(요청만 보내는 링크를 준다), 전에 만들어 둔 링크로도 바로 친구가 되지 않는다
  await who("host");
  const held = codeOf((await account.openInvite(host)).link);
  await owner(`restrictions/${H}`, { rename: { booleanValue: false }, why: int(2), days: int(7), from: { timestampValue: new Date().toISOString() } });
  assert.deepEqual(await account.openInvite(host), { link: account.inviteLink(host), until: null, left: 0 });
  const G4 = await who("guest4");
  await account.setNick("정지중에");
  assert.deepEqual([await account.request(at, { code: held }), (await peek(`invites/${held}`)).left], [{ uid: H, accepted: false }, 10]);
  // 막으면 거두고, 계정을 지우면 같이 지운다
  await who("host", on);
  await account.block(G4);
  assert.equal(await peek(`invites/${held}`), null);
  await owner(`restrictions/${H}`, { rename: { booleanValue: false }, why: int(2), days: int(7), from: { timestampValue: "2026-01-01T00:00:00Z" } });
  const end = codeOf((await account.openInvite(host)).link);
  assert.equal((await peek(`invites/${end}`)).left, 10);
  await account.deleteAccount();
  assert.deepEqual([await peek(`invites/${end}`), await peek(`inviteOf/${H}`), await peek(`requests/${G1}_${H}`)], [null, null, null]);
  // 관리자 화면을 열면 기한이 지난 링크가 없어진다: 앱을 다시 켜지 않는 사람의 것과, 링크를 모르는 옛 판 앱(1.0.9 까지)으로 계정을 지운 사람의 것. 살아 있는 링크는 그대로다
  const gone = [..."abcdefghi"].map((c, i) => [`gone${i}`, c.repeat(16)]);
  for (const [uid, k] of gone) { await old(uid, k, 8); await owner(`inviteOf/${uid}`, { code: str(k) }); }
  await who("guest1");
  const alive = codeOf((await account.openInvite(await account.profile())).link);
  assert.equal(await no(core.cleanInvites()), "LOCKED"); // 관리자가 아니다
  asB();
  assert.deepEqual([await core.cleanInvites(), await core.cleanInvites()], [9, 0]);
  for (const [uid, k] of gone) assert.deepEqual([await peek(`invites/${k}`), await peek(`inviteOf/${uid}`)], [null, null]);
  assert.deepEqual([(await peek(`invites/${alive}`)).left, await peek(`inviteOf/${G1}`)], [10, { code: alive }]);
  assert.deepEqual((await logsIn()).filter((r) => r.act === "links").map((r) => [r.who, r.n, r.by]), [["", 4, B], ["", 4, B], ["", 1, B]]);
}
as("google-b", "friend@gmail.com");
await account.ready();
// 로그아웃하면 관리자 시간도 닫힌다(같은 기기의 다음 사람이 쓰지 못하게)
await account.signOut();
as("google-b", "friend@gmail.com");
out.afterSignOut = [(await core.state()).until, await no(core.reports())];
out.lastLog = (await logsIn()).at(-1);
process.stdout.write(JSON.stringify(out) + "\n");

// 결과 확인(CI 가 여기서 멈추면 실패)
assert.equal(out.userA.school, true);
assert.equal(out.syncA.uploaded, 1);
assert.match(tagA, /^\d{6}$/);
assert.notEqual(tagA, tagB);
assert.deepEqual(out.serverA.slice(0, 2), [{ uid: A }, { uid: A }]);
assert.equal(out.serverA[2].handle, `영표#${tagA}`);
assert.ok(!("oldHandle" in out.serverA[2]));
assert.deepEqual(out.found, { uid: A, nick: "영표", tag: tagA, school: true });
assert.deepEqual(out.request, { uid: A, accepted: false });
assert.deepEqual(out.again, { uid: A, accepted: false });
assert.equal(out.limitB, null); // 하루 요청 수는 쓰지 않는다(update139)
assert.equal(out.notFriendYet, "NOT_FRIEND");
assert.equal(out.self, "SELF");
assert.deepEqual(out.missing, Array(6).fill("NOT_FOUND"));
assert.deepEqual(out.missingFind, ["NOT_FOUND", "NOT_FOUND"]);
assert.deepEqual(out.beforeA.incoming.map((x) => x.nick), ["친구"]);
assert.deepEqual(out.newsA.map((x) => [x.profile.nick, x.incoming]), [["영표", 1], ["영표", 0]]);
assert.deepEqual(out.afterA.friends.map((x) => x.nick), ["친구"]);
const view = out.friendView.find((t) => t.sem === "2026-2");
assert.ok(view, "친구 사본");
assert.deepEqual(view.items.map((x) => x.name || x.title || (x.hidden && "숨김")), ["유전학", "숨김", "동아리"]);
assert.deepEqual(view.items[1], { hidden: true, meetings: [{ day: 2, start: 600, end: 660 }] }); // 숨긴 '병원'은 시간만(회색 칸, update112)
const seen = JSON.stringify(out.friendView);
assert.ok(!seen.includes("병원") && !seen.includes("회비") && !seen.includes("김교수") && !seen.includes("919"));
assert.deepEqual(view.items[2].meetings, [{ day: 4, start: 1080, end: 1200, building: "", room: "" }]); // 일정 장소는 안 보인다
assert.equal(out.alreadyFriend, "ALREADY");
assert.deepEqual(out.statusBefore, { state: "idle", last: null });
assert.equal(out.statusAfter.state, "idle");
assert.ok(out.statusAfter.last && out.lastSaved.at === out.statusAfter.last && out.lastSaved.uid === A);
assert.deepEqual(out.profileA, { nick: "영표", tag: tagA, showSchool: true });
assert.deepEqual(out.friendsOfB.friends.map((x) => [x.nick, x.school]), [["영표", true]]);
assert.deepEqual(out.sameNick, { nick: "영표", tag: tagA, showSchool: false });
assert.deepEqual(out.renamed, { nick: "영표바꿈", tag: tagA, showSchool: false });
assert.deepEqual(out.renamedKeys, [null, { uid: A }]);
assert.deepEqual(out.friendsOfB2.friends.map((x) => [x.nick, x.tag, x.school]), [["영표바꿈", tagA, false]]);
assert.deepEqual(out.afterRename, ["NOT_FOUND", A]);
assert.deepEqual(out.forgotKeys, []);
assert.deepEqual(out.afterForgetList, ["t1"]); // 지움 표시를 올리지 않고 서버 것을 받았다
assert.equal(out.laptopList.length, 1);
assert.equal(out.laptopList[0].from, undefined); // 출발 지점은 서버에 없다
assert.deepEqual(out.laptopAfter, []);
assert.match(tagD, /^\d{6}$/);
assert.deepEqual(out.migrated, { nick: "옛사람", tag: tagD, showSchool: true });
assert.deepEqual(out.migratedAgain, out.migrated);
assert.equal(out.migratedDoc.handle, `옛사람#${tagD}`);
assert.equal(out.migratedDoc.oldHandle, "옛사람#0420");
assert.deepEqual(out.oldLink, { uid: D, accepted: false });
assert.deepEqual(out.newKeyD, { uid: D, nick: "옛사람", tag: tagD, school: false });
assert.equal(out.numberOnlyD, "NOT_FOUND");
assert.deepEqual(out.renamedD, { nick: "옛사람2", tag: tagD, showSchool: true });
assert.deepEqual(out.renamedDKeys, [null, null, { uid: D }]);
assert.equal(out.renamedDDoc.handle, `옛사람2#${tagD}`);
assert.ok(!("oldHandle" in out.renamedDDoc));
assert.equal(out.oldLinkAfterRename, "NOT_FOUND");
assert.deepEqual(out.fixedR, { nick: "옛판", tag: tagR, showSchool: true });
assert.equal(out.fixedDocR.handle, `옛판#${tagR}`);
assert.equal(out.fixedDocR.oldHandle, "옛판#0101");
assert.deepEqual(out.fixedS, { nick: "새판", tag: tagS, showSchool: true });
assert.equal(out.fixedDocS.handle, `새판#${tagS}`);
assert.ok(!("oldHandle" in out.fixedDocS));
assert.deepEqual(out.foundR, [R, R]);
assert.equal(out.foundS, S);
assert.deepEqual(out.afterCap, [{ uid: A, accepted: false }, { uid: B, accepted: false }]);
assert.deepEqual(out.limitE, { day: today, sent: 20 });
assert.deepEqual(out.caseFree, { uid: E, nick: "Tt_Lim", tag: tagE, school: false });
assert.deepEqual(out.notAdmin, [false, null, "LOCKED", "LOCKED", "NOT_ALLOWED"]);
assert.notEqual(tagC, tagA);
assert.equal(out.isAdminB, true);
assert.deepEqual(out.stateB0, { role: "owner", key: "none", until: null });
assert.equal(out.lockedRetag, "LOCKED");
assert.equal(out.shortPw, "SHORT");
assert.equal(out.setPw, "string");
assert.equal(out.stateB1.key, "set");
assert.ok(out.stateB1.until && new Date(out.stateB1.until) > new Date());
assert.equal(out.setAgain, "NOT_ALLOWED");
assert.equal(out.stateB2, null);
assert.equal(out.lockedReports, "LOCKED");
assert.equal(out.wrongPw, "WRONG_PASSWORD");
assert.equal(out.unlocked, "string");
assert.equal(out.taken, "TAKEN");
assert.deepEqual(out.retag, { nick: "영표", tag: newTag, from: tagA });
assert.match(newTag, /^0/);
assert.deepEqual(out.retagByNumber, { nick: "영표", tag: newTagC, from: tagC });
assert.deepEqual(out.retagServer, [{ retired: true }, { uid: A }, null, { uid: A }]);
assert.deepEqual(out.retagMissing, ["NOT_FOUND", "NOT_FOUND"]);
assert.deepEqual(out.retagBad, ["BAD_HANDLE", "BAD_TAG", "BAD_TAG"]);
assert.equal(out.oldHandle, "NOT_FOUND");
assert.equal(out.reuseRetired, "TAKEN");
assert.deepEqual(out.profileRetag, { nick: "영표", tag: newTag, showSchool: false });
assert.deepEqual(out.keepTag, { nick: "영표", tag: newTag, showSchool: true });
assert.deepEqual(out.profileC, { nick: "영표", tag: newTagC, showSchool: true });
assert.deepEqual(out.report, { id: `${A}_${C}_${today}` });
assert.equal(out.reportAgain, "ALREADY");
assert.deepEqual(out.reportBad, ["BAD_REASON", "SELF", "NOT_FOUND"]);
assert.equal(out.reportList, "LOCKED");
assert.deepEqual(out.report2, { id: `${D}_${C}_${today}` });
assert.deepEqual(out.open.map((r) => r.id), [out.report2.id, out.report.id]); // 새것 먼저
const r1 = out.open[1];
assert.deepEqual({ ...r1, created: typeof r1.created }, { id: out.report.id, reporter: A, target: C, handle: `영표#${newTagC}`, reason: "impersonation",
  note: "저랑 같은 닉네임이에요", state: "open", created: "string", closed: null });
assert.equal(out.open[0].note, "가".repeat(200));
assert.deepEqual(out.openAfter, [out.report2.id]);
assert.deepEqual(out.all.map((r) => [r.id, r.state, typeof r.closed]), [[out.report2.id, "open", "object"], [out.report.id, "closed", "string"]]);
assert.equal(out.closeNotAdmin, "LOCKED");
assert.deepEqual(out.addBad, ["BAD_HANDLE", "NOT_FOUND", "SELF"]);
assert.deepEqual(out.addC, { uid: C, nick: "영표", tag: newTagC });
assert.equal(out.addAgain, "ALREADY");
assert.deepEqual(out.adminList, [[B, "owner", "친구", tagB, true], [C, "admin", "영표", newTagC, false]]);
assert.deepEqual(out.stateC0, { role: "admin", key: "none", until: null });
assert.equal(out.setC, "string");
assert.equal(out.cReports, 2);
assert.deepEqual(out.cNotOwner, ["LOCKED", "LOCKED", "LOCKED", "LOCKED"]);
assert.deepEqual(out.stateC1, { role: "admin", key: "none", until: null });
assert.equal(out.removeSelf, "SELF");
assert.deepEqual(out.stateC2, [false, null]);
assert.equal(out.oldPw, "WRONG_PASSWORD");
assert.equal(out.newPw, "string");
assert.deepEqual(out.tries, ["WRONG_PASSWORD", "WRONG_PASSWORD", "WRONG_PASSWORD", "WRONG_PASSWORD", "WRONG_PASSWORD"]);
assert.deepEqual(out.tooMany, ["TOO_MANY", true]); // 열한 번째는 맞는 비밀번호여도 넣어 보지 못한다
assert.equal(out.blockedB.friends.length, 0);
assert.equal(out.blockedB.blocked.length, 1);
assert.equal(out.blockedRequest, "BLOCKED");
assert.equal(out.limitA, null);
assert.equal(out.cantSee, "NOT_FRIEND");
assert.equal(out.afterDelete, "denied");
assert.equal(out.handleGone, "NOT_FOUND");
assert.deepEqual(out.leftA, [{ retired: true }, null, null]);
assert.deepEqual(out.oldLinkGone, ["NOT_FOUND", "NOT_FOUND"]);
assert.deepEqual(out.leftD, [{ retired: true }, null, null, null]);
assert.deepEqual(out.leftE, [null, null, null]);
assert.equal(out.orphanNotAdmin, "LOCKED");
assert.deepEqual(out.orphans, { numbers: [ghostNum], handles: ["유령#0777"], limits: [] });
assert.deepEqual(out.cleaned, { numbers: 1, handles: 1, limits: 0 });
assert.deepEqual(out.orphanLeft, [{ retired: true }, null]);
assert.deepEqual(out.orphansAfter, { numbers: [], handles: [], limits: [] });
assert.deepEqual(out.afterSignOut, [null, "LOCKED"]);
if (core.membersOpen()) {
  assert.equal(out.members.total, out.members.rows.length);
  assert.equal(out.members.next, null);
  assert.deepEqual(Object.keys(out.members.rows[0]).sort(), ["limit", "nick", "school", "tag", "uid"]);
  assert.ok(out.members.rows.every((r) => r.limit === null));
  assert.ok(out.members.rows.some((r) => r.nick === "친구" && r.tag === tagB && r.school === false) && !out.members.rows.some((r) => r.uid === A)); // 지운 계정은 없다
  const [nick, both, number, sharp, none, all] = out.searched.map((r) => [r.rows.map((x) => `${x.nick}#${x.tag}`), r.more]);
  assert.ok(nick[0].includes(`친구#${tagB}`) && nick[0].every((x) => x.startsWith("친")) && nick[1] === false);
  assert.deepEqual([both, number, sharp], [[[`친구#${tagB}`], false], [[`친구#${tagB}`], false], [[`친구#${tagB}`], false]]);
  assert.deepEqual([none, all], [[[], false], [[], false]]);
  assert.deepEqual(out.logs.filter((r) => r.act === "members").map((r) => [r.who, r.n > 0]), [["", true], ["", true], ["", true], ["", true], ["all", true]]); // 무엇을 찾았는지는 없다
} else assert.deepEqual([out.members, out.searched], ["NOT_YET", "NOT_YET"]);
assert.deepEqual(out.received, [["closed", "open"], []]);
assert.equal(out.receivedNotAdmin, "LOCKED");
assert.deepEqual([out.chores, out.choresEmpty, out.choresNotOwner], [{ old: 0, due: false }, true, "LOCKED"]);
assert.equal(out.feedbackUse.max, account.FEEDBACK_HOURLY);
assert.ok(Number.isInteger(out.feedbackUse.n) && out.feedbackUse.n >= 0);
// 새것 먼저 온 것을 남은 차례대로 돌려서 본다. 실패한 일(잠김, 이미 쓰는 번호, 없는 사람)은 남지 않고, 틀린 비밀번호는 남는다
assert.deepEqual(out.logs.map((r) => r.act).reverse().filter((a) => a !== "members"), [
  "password", "try", "open", "lock", "try", "try", "open", "retag", "retag", "reports", "close", "reports", "reports", "reports", "add", // 주인 B
  "password", "try", "open", "reports", // 더한 관리자 C
  "reset", "remove", "password", "lock", "try", "try", "open", "try", "try", "try", "try", "try", "orphans", "clean", "orphans"]);
const logOf = (act) => out.logs.filter((r) => r.act === act).reverse();
assert.deepEqual(logOf("retag").map((r) => [r.who, r.n]), [[`${tagA},${newTag}`, 1], [`${tagC},${newTagC}`, 1]]);
assert.deepEqual([logOf("reports")[0], logOf("close")[0], logOf("add")[0], logOf("reset")[0], logOf("remove")[0]].map((r) => [r.who, r.n]),
  [["all", 2], [newTagC, 1], [newTagC, 1], [newTagC, 1], [newTagC, 1]]);
assert.deepEqual(logOf("reports").map((r) => [r.who, r.n])[3], [newTagC, 2]); // 한 사람이 받은 신고
assert.deepEqual([logOf("clean")[0].who.split(",").sort(), logOf("clean")[0].n], [[ghostNum, "0777"].sort(), 2]);
assert.deepEqual(logOf("password").map((r) => [r.by, r.me]), [[`친구#${tagB}`, true], [`영표#${newTagC}`, false], [`친구#${tagB}`, true]]);
assert.ok(out.logs.every((r) => /^(all|[0-9,]*)$/.test(r.who) && r.at && r.device)); // 닉네임은 적지 않는다
assert.equal(out.logsNotAdmin, "LOCKED");
assert.deepEqual([out.lastLog.act, out.lastLog.by], ["lock", B]); // 로그아웃하면서 잠근 것
// 이용 제한(update216)
const limitOf = (l) => [l.rename, l.hold, l.why, l.days, Math.round((Date.parse(l.until) - Date.parse(l.from)) / 86400e3)], T = "임시 닉네임";
assert.deepEqual(out.restrictEarly, ["NOT_YET", null]);
assert.deepEqual(out.restrictBad, ["BAD_REASON", "FAILED", "FAILED", "NOT_FOUND", "NOT_FOUND"]);
assert.deepEqual(out.restrictNone, [null, ["restrictSeen"]]); // 제한이 없는 계정은 언제 봤는지만 기기에 남는다
assert.deepEqual([out.rename.nick, out.rename.tag, limitOf(out.rename.limit)], [T, newTagC, [true, false, 2, 0, 0]]);
assert.equal(out.renameTwice, "ALREADY");
assert.deepEqual([out.renameServer[0].nick, out.renameServer[0].handle, out.renameServer[1], out.renameServer[2], out.renameServer[3]],
  [T, `임시닉네임#${newTagC}`, null, { uid: C }, { rename: true, why: 2, from: "time", days: 0 }]); // 옛 닉네임이 든 열쇠는 없다
assert.deepEqual(out.renameSeen, [{ rename: true, hold: false, why: 2, until: null }, [], { nick: T, tag: newTagC, showSchool: true }]);
assert.deepEqual([out.tempKept.nick, out.tempStill, out.tempChosen, out.tempOver], [T, true, "새이름", [null, "BAD_NICK", "BAD_NICK"]]);
assert.equal(out.sameKey, "ALREADY");
assert.deepEqual([out.hold.nick, limitOf(out.hold.limit)], ["새이름", [false, true, 5, 7, 7]]);
assert.deepEqual(out.heldStops, Array(4).fill("HELD"));
assert.deepEqual(out.heldWhy, ["HELD", 5, out.heldSeen.until]);
assert.deepEqual([out.heldSeen.rename, out.heldSeen.hold, out.heldSeen.why], [false, true, 5]);
assert.ok(Math.abs(Date.parse(out.heldSeen.until) - Date.now() - 7 * 86400e3) < 600e3);
assert.deepEqual(out.heldKeeps, ["ok", "ok", 1]); // 시간표, 학교 계정 표시, 친구 목록은 그대로 된다
assert.deepEqual(limitOf(out.holdRename.limit), [true, true, 2, 7, 7]);
assert.equal(out.holdRename.limit.until, out.heldSeen.until);
assert.equal(out.freeTwice, "NOT_FOUND");
assert.deepEqual(out.freed, [null, "ok", "다른이름"]);
assert.deepEqual(out.staleNick, [T, true, "새판 둘", null]);
assert.deepEqual(limitOf(out.both.limit), [true, true, 1, 30, 30]);
assert.deepEqual([out.bothSeen.rename, out.bothSeen.hold, out.bothSeen.why], [true, true, 1]);
assert.deepEqual(out.leftC, [null, null, null, { retired: true }]);
assert.deepEqual(out.limitOrphans, { numbers: [], handles: [], limits: ["ghost-uid"] });
assert.deepEqual(out.limitCleaned, [{ numbers: 0, handles: 0, limits: 1 }, null]);
assert.deepEqual(out.limitLogs.slice(0, 5), [["rename", newTagC, 0, 2], ["hold", newTagC, 7, 5], ["rename", newTagC, 0, 2], ["free", newTagC, 1, 0], ["both", newTagC, 30, 1]]);
assert.deepEqual(out.limitLogs.slice(5).map((r) => [r[0], r[1]]), [["orphans", "all"], ["clean", ""]]);
process.stdout.write("account e2e ok\n");
process.exit(0);
