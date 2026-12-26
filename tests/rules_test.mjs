// Firestore 규칙 시험: 에뮬레이터에서 firebase/firestore.rules 가 남의 자료를 막는지 본다.
//   cd firebase && npx firebase emulators:exec --only firestore --project demo-ttw "node ../tests/rules_test.mjs"
// (@firebase/rules-unit-testing, firebase 가 깔린 곳에서. 저장소의 시험(pytest)은 이 둘이 없으면 건너뛴다)
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc, deleteDoc, getDocs, collection, query, where, and, or, orderBy, limit, writeBatch, Timestamp, Bytes, serverTimestamp, deleteField, getCountFromServer } from "firebase/firestore";

// 의견 보내기 켜는 날(feedbackOpen)은 시험이 도는 날보다 뒤일 수 있어 해만 2020 으로 바꿔 넣는다(식은 그대로 돌려 본다. 날이 account.js 와 같은지는 test_account.py 가 글로 본다)
const rulesFile = readFileSync(new URL("../firebase/firestore.rules", import.meta.url), "utf8");
const openSince2020 = (text, name) => {
  const out = text.replace(new RegExp(`(function ${name}\\(\\) \\{\\s*return request\\.time >= timestamp\\.date\\()\\d{4}`), (m, head) => `${head}2020`);
  if (out === text) throw new Error(`규칙에서 ${name} 의 날을 못 찾았다`);
  return out;
};
const rules = ["feedbackOpen", "feedbackImagesOpen", "membersOpen", "restrictOpen"].reduce(openSince2020, rulesFile); // 회원 명단을 여는 날(admin-core.js MEMBERS_FROM)과 이용 제한을 켜는 날(account.js RESTRICT_FROM)도 같다
const env = await initializeTestEnvironment({
  projectId: "demo-ttw",
  firestore: { rules, host: "127.0.0.1", port: 8085 },
});
await env.clearFirestore();
const db = (uid, token = {}) => env.authenticatedContext(uid, token).firestore();
const anon = env.unauthenticatedContext().firestore();
const owner = (f) => env.withSecurityRulesDisabled((ctx) => f(ctx.firestore()));
const results = [];
const check = async (name, p) => { try { await p; results.push([name, "ok"]); } catch (e) { results.push([name, "FAIL " + (e && e.message)]); } };
const today = Math.floor(Date.now() / 86400000); // 규칙의 today()(세계 표준시 날짜)
const key = (nick, tag) => `${nick.toLowerCase().replace(/\s/g, "")}#${tag}`; // sync.js handleKey

// 지금 방식: 번호·찾는 열쇠·프로필을 한 번에(account.js claimNumber)
const claim = (uid, nick, n, extra = {}) => {
  const d = db(uid), b = writeBatch(d);
  b.set(doc(d, "numbers", n), { uid });
  b.set(doc(d, "handles", key(nick, n)), { uid });
  b.set(doc(d, "profiles", uid), { nick, tag: n, handle: key(nick, n), updated: new Date(), ...extra });
  return b.commit();
};
// 옛 판 앱: 닉네임#네 자리 열쇠와 프로필
const legacy = (uid, nick, tag) => {
  const d = db(uid), b = writeBatch(d);
  b.set(doc(d, "handles", key(nick, tag)), { uid });
  b.set(doc(d, "profiles", uid), { nick, tag, handle: key(nick, tag), updated: new Date() });
  return b.commit();
};
const prof = (nick, tag, extra) => ({ nick, tag, handle: key(nick, tag), updated: new Date(), ...extra });
// 친구 요청(account.js request). 하루 요청 수는 update139 에서 없앴다
const send = (from, to, over = {}) => setDoc(doc(db(from), "requests", `${from}_${to}`), { from, to, state: "pending", created: serverTimestamp(), updated: serverTimestamp(), ...over });
const tt = { id: "t1", sem: "2026-2", title: "시간표", updated: "2026-11-14T00:00:00.000Z", items: [] };

// 내 시간표
await check("내 시간표 쓰기", assertSucceeds(setDoc(doc(db("A"), "users", "A", "timetables", "t1"), tt)));
await check("남의 시간표 읽기 막음", assertFails(getDoc(doc(db("B"), "users", "A", "timetables", "t1"))));
await check("로그인 안 하면 막음", assertFails(getDoc(doc(anon, "profiles", "A"))));
await check("id 다른 문서 막음", assertFails(setDoc(doc(db("A"), "users", "A", "timetables", "t2"), tt)));

// 가입 확인 기록(update174, 법무 12/1): terms 와 agreed(서버 시각)는 같이 한 번만, 그 뒤에는 바꾸거나 떼지 못함. 다른 칸과 계정 삭제는 그대로
const userDoc = (uid) => doc(db(uid), "users", uid);
await check("가입 확인 기록 처음 쓰기(finishSignUp)", assertSucceeds(setDoc(userDoc("U"), { updated: serverTimestamp(), terms: "2026-12-10", agreed: serverTimestamp() }, { merge: true })));
await check("가입 확인 시행일 바꾸기 막음", assertFails(setDoc(userDoc("U"), { terms: "2026-12-11" }, { merge: true })));
await check("가입 확인 시각 바꾸기 막음", assertFails(setDoc(userDoc("U"), { agreed: serverTimestamp() }, { merge: true })));
await check("가입 확인 기록 떼기 막음", assertFails(updateDoc(userDoc("U"), { terms: deleteField() })));
await check("가입 확인 기록 둔 채 문서 통째로 쓰기 막음", assertFails(setDoc(userDoc("U"), { updated: serverTimestamp() })));
await check("기록 둔 채 졸업 요건 칸 쓰기", assertSucceeds(setDoc(userDoc("U"), { grad: { grad: {}, dept: {}, rev: "r1" }, updated: serverTimestamp() }, { mergeFields: ["grad", "updated"] })));
await check("기록 둔 채 친구 이름 칸 쓰기", assertSucceeds(setDoc(userDoc("U"), { names: { f1: { name: "철수형", base: "철수", at: "2026-12-10T00:00:00Z" } }, updated: serverTimestamp() }, { mergeFields: ["names", "updated"] })));
await check("남의 가입 확인 기록 쓰기 막음", assertFails(setDoc(doc(db("A"), "users", "V"), { terms: "2026-12-10", agreed: serverTimestamp() })));
await check("기기 시각으로 가입 확인 막음", assertFails(setDoc(userDoc("V"), { updated: serverTimestamp(), terms: "2026-12-10", agreed: Timestamp.fromDate(new Date()) })));
await check("꼴 아닌 시행일 막음", assertFails(setDoc(userDoc("V"), { terms: "12월 10일", agreed: serverTimestamp() })));
await check("시행일만 쓰기 막음", assertFails(setDoc(userDoc("V"), { terms: "2026-12-10" })));
await check("기록 없는 계정 문서(있는 계정)", assertSucceeds(setDoc(userDoc("V"), { updated: serverTimestamp() })));
await check("기록 없는 문서 고치기", assertSucceeds(setDoc(userDoc("V"), { updated: serverTimestamp() }, { merge: true })));
await check("계정 삭제는 기록째 지움", assertSucceeds(deleteDoc(userDoc("U"))));

// 계정 번호와 찾는 열쇠
await check("번호 받기 A", assertSucceeds(claim("A", "영표", "482193")));
await check("번호 받기 B", assertSucceeds(claim("B", "친구", "123456")));
await check("번호 받기 C", assertSucceeds(claim("C", "남남", "300000")));
await check("한 글자 닉네임 막음", assertFails(claim("D", "남", "200000")));
// 닉네임 글자와 거르는 말은 서버도 본다(update143 보안 점검: 앱을 고쳐 보내도 '관리자'·'TT Wizard' 같은 이름은 못 쓴다. sync.js NICK_RE·BANNED 와 같다)
await check("닉네임 거르는 말 막음(관리자)", assertFails(claim("D", "관리자", "200001")));
await check("닉네임 거르는 말 막음(띄어 쓴 TT Wizard)", assertFails(claim("D", "TT Wizard", "200002")));
await check("닉네임 거르는 말 막음(밑줄 섞은 Ad_min)", assertFails(claim("D", "Ad_min", "200003")));
await check("닉네임 거르는 말 막음(말 속에 든 snu)", assertFails(claim("D", "나는SNU생", "200004")));
await check("닉네임 글자 아님 막음(꺾쇠)", assertFails(claim("D", "영표<b>", "200005")));
await check("닉네임 글자 아님 막음(보이지 않는 글자)", assertFails(claim("D", "영\u200b표", "200006")));
await check("닉네임 공백 둘 막음", assertFails(claim("D", "가  나", "200007")));
await check("닉네임 앞 공백 막음", assertFails(claim("D", " 가나", "200008")));
await check("닉네임 가운데 공백 하나 받음", assertSucceeds(claim("Y", "가 나", "200009")));
// 고친 때(updated)는 1.0.2 까지 적던 칸이다(claim 은 그대로 적는다): 없이 써도 되고 본인만 뗄 수 있다(account.js trimProfile, 법무 12/17)
await check("고친 때 없이 닉네임 바꾸기", assertSucceeds((async () => {
  const d = db("Y"), b = writeBatch(d);
  b.set(doc(d, "handles", key("나 다", "200009")), { uid: "Y" });
  b.delete(doc(d, "handles", key("가 나", "200009")));
  b.set(doc(d, "profiles", "Y"), { nick: "나 다", tag: "200009", handle: key("나 다", "200009"), showSchool: true, school: false });
  await b.commit();
})()));
await check("남의 고친 때 떼기 막음", assertFails(updateDoc(doc(db("A"), "profiles", "C"), { updated: deleteField() })));
await check("내 고친 때 떼기", assertSucceeds(updateDoc(doc(db("C"), "profiles", "C"), { updated: deleteField() })));
await check("남의 번호 뺏기 막음", assertFails(claim("D", "도둑", "482193")));
await check("0으로 시작하는 번호도 받기", assertSucceeds(claim("Z", "영번", "012345")));
await check("다섯 자리 번호 막음", assertFails(claim("D", "도둑", "12345")));
await check("일곱 자리 번호 막음", assertFails(claim("D", "도둑", "1234567")));
await check("닉네임과 다른 열쇠 막음", assertFails((async () => {
  const d = db("D"), b = writeBatch(d);
  b.set(doc(d, "numbers", "400002"), { uid: "D" });
  b.set(doc(d, "handles", "딴이름#400002"), { uid: "D" });
  b.set(doc(d, "profiles", "D"), { nick: "도둑", tag: "400002", handle: "딴이름#400002", updated: new Date() });
  await b.commit();
})()));
await check("남 몫의 번호 만들기 막음", assertFails(setDoc(doc(db("D"), "numbers", "400000"), { uid: "A" })));
await check("프로필 없이 번호만 만들기 막음", assertFails(setDoc(doc(db("D"), "numbers", "400001"), { uid: "D" })));
await check("내 번호 바꾸기 막음", assertFails(claim("A", "영표", "482194")));
await check("남의 번호 문서 읽기 막음(번호만으로 누구인지 모르게)", assertFails(getDoc(doc(db("B"), "numbers", "482193"))));
await check("내 번호 문서 읽기", assertSucceeds(getDoc(doc(db("A"), "numbers", "482193"))));
await check("빈 번호인지 보기", assertSucceeds(getDoc(doc(db("B"), "numbers", "777777"))));
await check("번호 표 목록 막음", assertFails(getDocs(collection(db("B"), "numbers"))));
await check("닉네임#번호로 찾기", (async () => {
  const s = await getDoc(doc(db("B"), "handles", "영표#482193"));
  if (!s.exists() || s.data().uid !== "A") throw new Error("열쇠");
})());
await check("열쇠 목록 막음", assertFails(getDocs(collection(db("B"), "handles"))));
await check("남 이름으로 열쇠 만들기 막음", assertFails(setDoc(doc(db("D"), "handles", "영표#999999"), { uid: "A" })));
await check("프로필 없이 열쇠 만들기 막음", assertFails(setDoc(doc(db("D"), "handles", "도둑#999999"), { uid: "D" })));

// 닉네임 바꾸기: 번호 그대로, 열쇠는 새 닉네임으로(예전 '닉네임#번호'로는 못 찾는다)
const rename = (uid, from, to, n, extra = {}) => {
  const d = db(uid), b = writeBatch(d);
  b.set(doc(d, "handles", key(to, n)), { uid });
  b.delete(doc(d, "handles", key(from, n)));
  b.set(doc(d, "profiles", uid), prof(to, n, extra));
  return b.commit();
};
await check("닉네임 바꾸기(번호 그대로)", assertSucceeds(rename("A", "영표", "영표2", "482193")));
await check("예전 닉네임#번호로는 못 찾음", (async () => {
  if ((await getDoc(doc(db("B"), "handles", "영표#482193"))).exists()) throw new Error("예전 열쇠 남음");
})());
await check("열쇠 안 바꾸고 닉네임만 바꾸기 막음", assertFails(setDoc(doc(db("A"), "profiles", "A"), { ...prof("영표3", "482193"), handle: "영표2#482193" })));
await check("쓰는 열쇠 지우기 막음", assertFails(deleteDoc(doc(db("A"), "handles", "영표2#482193"))));
await check("남의 열쇠 지우기 막음", assertFails(deleteDoc(doc(db("B"), "handles", "영표2#482193"))));
await check("다시 원래 닉네임", assertSucceeds(rename("A", "영표2", "영표", "482193")));
await check("프로필 하나 읽기", assertSucceeds(getDoc(doc(db("B"), "profiles", "A"))));
// 목록째 읽기는 막는다: 로그인한 사람이 닉네임·학교 계정 표시를 모두 받아 가지 못하게
await check("프로필 목록 막음", assertFails(getDocs(collection(db("B"), "profiles"))));
await check("프로필 찾기(조건) 막음", assertFails(getDocs(query(collection(db("B"), "profiles"), where("nick", "==", "영표")))));

// 학교 계정 표시: 확인된 snu.ac.kr 메일이고 본인이 보이게 둔 때만 school: true
const snu = { email: "yp@snu.ac.kr", email_verified: true };
await check("학교 계정 표시(snu.ac.kr)", assertSucceeds(setDoc(doc(db("A", snu), "profiles", "A"), prof("영표", "482193", { showSchool: true, school: true }))));
await check("학교 계정 숨기기", assertSucceeds(setDoc(doc(db("A", snu), "profiles", "A"), prof("영표", "482193", { showSchool: false, school: false }))));
await check("숨겼는데 학교 표시 막음", assertFails(setDoc(doc(db("A", snu), "profiles", "A"), prof("영표", "482193", { showSchool: false, school: true }))));
await check("gmail 이 학교 표시 막음", assertFails(setDoc(doc(db("B", { email: "x@gmail.com", email_verified: true }), "profiles", "B"), prof("친구", "123456", { showSchool: true, school: true }))));
await check("확인 안 된 메일 학교 표시 막음", assertFails(setDoc(doc(db("B", { email: "x@snu.ac.kr", email_verified: false }), "profiles", "B"), prof("친구", "123456", { showSchool: true, school: true }))));
await check("비슷한 도메인 막음", assertFails(setDoc(doc(db("B", { email: "x@snu.ac.kr.evil.com", email_verified: true }), "profiles", "B"), prof("친구", "123456", { showSchool: true, school: true }))));
await check("모르는 칸 막음", assertFails(setDoc(doc(db("B"), "profiles", "B"), prof("친구", "123456", { email: "x@gmail.com" }))));
await check("예전 열쇠 새로 달기 막음", assertFails(setDoc(doc(db("A"), "profiles", "A"), prof("영표", "482193", { oldHandle: "영표#0001" }))));

// 옛 판 앱(닉네임#네 자리): 번호를 받기 전에는 예전처럼, 받은 뒤에는 네 자리로 되돌리지 못한다
await check("옛 앱 닉네임", assertSucceeds(legacy("E", "옛사람", "0420")));
await check("옛 앱 닉네임 바꾸기(번호 받기 전)", assertSucceeds((async () => {
  const d = db("E"), b = writeBatch(d);
  b.delete(doc(d, "handles", "옛사람#0420"));
  b.set(doc(d, "handles", "새이름#0777"), { uid: "E" });
  b.set(doc(d, "profiles", "E"), { nick: "새이름", tag: "0777", handle: "새이름#0777", updated: new Date() });
  await b.commit();
})()));
await check("옛 앱 학교 계정 보이기만", assertSucceeds(setDoc(doc(db("E"), "profiles", "E"), { nick: "새이름", tag: "0777", handle: "새이름#0777", updated: new Date(), showSchool: false, school: false })));
await check("번호 받은 사람의 네 자리 열쇠 막음", assertFails((async () => {
  const d = db("A"), b = writeBatch(d);
  b.set(doc(d, "handles", "영표#1111"), { uid: "A" });
  b.set(doc(d, "profiles", "A"), { nick: "영표", tag: "1111", handle: "영표#1111", updated: new Date() });
  await b.commit();
})()));
await check("예전 열쇠로 찾기(옛 초대 링크)", assertSucceeds(getDoc(doc(db("B"), "handles", "새이름#0777"))));
await check("네 자리에서 새 번호로 한 번(예전 열쇠는 oldHandle 로)", assertSucceeds(claim("E", "새이름", "555555", { oldHandle: "새이름#0777" })));
await check("새 번호를 네 자리로 되돌리기 막음", assertFails(setDoc(doc(db("E"), "profiles", "E"), { nick: "새이름", tag: "0777", handle: "새이름#0777", updated: new Date() })));
await check("넘어온 뒤에도 예전 열쇠로 찾기", (async () => {
  const s = await getDoc(doc(db("B"), "handles", "새이름#0777"));
  if (!s.exists() || s.data().uid !== "E") throw new Error("예전 열쇠 없음");
})());
await check("예전 열쇠를 다른 것으로 바꾸기 막음", assertFails(setDoc(doc(db("E"), "profiles", "E"), prof("새이름", "555555", { oldHandle: "가짜#0001" }))));
await check("예전 열쇠 문서를 두고 떼기 막음", assertFails(setDoc(doc(db("E"), "profiles", "E"), prof("새이름", "555555"))));
await check("쓰는 예전 열쇠 지우기 막음", assertFails(deleteDoc(doc(db("E"), "handles", "새이름#0777"))));
// update136 때 꼴(번호는 있고 handle 칸에 예전 열쇠): 지금 열쇠를 만들고 예전 열쇠를 oldHandle 로 옮긴다(account.js fixHandle)
await owner(async (d) => {
  await setDoc(doc(d, "numbers", "600000"), { uid: "R" });
  await setDoc(doc(d, "handles", "고칠사람#0101"), { uid: "R" });
  await setDoc(doc(d, "profiles", "R"), { nick: "고칠사람", tag: "600000", handle: "고칠사람#0101", updated: new Date() });
});
await check("update136 꼴 프로필 고치기", assertSucceeds((async () => {
  const d = db("R"), b = writeBatch(d);
  b.set(doc(d, "handles", "고칠사람#600000"), { uid: "R" });
  b.set(doc(d, "profiles", "R"), prof("고칠사람", "600000", { oldHandle: "고칠사람#0101" }));
  await b.commit();
})()));

// 친구 요청·사본·차단
await check("기기 시각으로 요청 막음(update143)", assertFails(send("A", "B", { created: new Date() })));
await check("때 자리에 긴 글 막음", assertFails(send("A", "B", { updated: "가".repeat(5000) })));
await check("요청의 이름과 두 사람이 다르면 막음", (async () => {
  const now = { state: "pending", created: serverTimestamp(), updated: serverTimestamp() };
  await assertFails(setDoc(doc(db("A"), "requests", "A_B"), { from: "C", to: "B", ...now }));
  await assertFails(setDoc(doc(db("A"), "requests", "A_C"), { from: "A", to: "B", ...now }));
})());
await check("나에게나 닉네임 없는 계정에 요청 막음", (async () => { await assertFails(send("A", "A")); await assertFails(send("A", "NOPROFILE")); })());
await check("A→B 요청", assertSucceeds(send("A", "B")));
await check("C→A 요청(하루 요청 수 없이)", assertSucceeds(send("C", "A")));
// update138 때 잠깐 센 하루 요청 수: 새로 쓰지 못하고 본인이 지우기만
await check("하루 요청 수 새로 쓰기 막음", assertFails(setDoc(doc(db("C"), "limits", "C"), { day: today, sent: 1 })));
await owner((d) => setDoc(doc(d, "limits", "C"), { day: today, sent: 3 }));
await check("남은 하루 요청 수 읽기 막음(본인도)", assertFails(getDoc(doc(db("C"), "limits", "C"))));
await check("남의 하루 요청 수 지우기 막음", assertFails(deleteDoc(doc(db("B"), "limits", "C"))));
await check("남은 하루 요청 수 본인이 지우기", assertSucceeds(deleteDoc(doc(db("C"), "limits", "C"))));
await check("남 이름으로 요청 막음", assertFails(setDoc(doc(db("C"), "requests", "B_C"), { from: "B", to: "C", state: "pending", created: serverTimestamp(), updated: serverTimestamp() })));
await check("보낸 사람이 수락 막음", assertFails(updateDoc(doc(db("A"), "requests", "A_B"), { state: "accepted", updated: serverTimestamp() })));
await check("남의 요청 읽기 막음", assertFails(getDoc(doc(db("C"), "requests", "A_B"))));
await check("받은 요청 목록", assertSucceeds(getDocs(query(collection(db("B"), "requests"), where("to", "==", "B")))));
await check("친구 되기 전 사본 읽기 막음", (async () => {
  await assertSucceeds(setDoc(doc(db("B"), "shared", "B", "terms", "2026-2"), { sem: "2026-2", title: "대표", items: [], updated: "x" }));
  await assertFails(getDoc(doc(db("A"), "shared", "B", "terms", "2026-2")));
})());
await check("기기 시각으로 수락 막음", assertFails(updateDoc(doc(db("B"), "requests", "A_B"), { state: "accepted", updated: new Date() })));
await check("받은 사람이 모르는 상태로 바꾸기 막음", assertFails(updateDoc(doc(db("B"), "requests", "A_B"), { state: "friend", updated: serverTimestamp() })));
await check("받은 사람이 수락", assertSucceeds(updateDoc(doc(db("B"), "requests", "A_B"), { state: "accepted", updated: serverTimestamp() })));
await check("친구는 사본 읽음", assertSucceeds(getDocs(collection(db("A"), "shared", "B", "terms"))));
await check("친구 아니면 사본 막음", assertFails(getDocs(collection(db("C"), "shared", "B", "terms"))));
await check("남의 사본 쓰기 막음", assertFails(setDoc(doc(db("A"), "shared", "B", "terms", "2026-2"), { sem: "2026-2", title: "x", items: [], updated: "x" })));
await check("C 를 B 가 막음", assertSucceeds(setDoc(doc(db("B"), "blocks", "B", "list", "C"), { at: new Date() })));
await check("막힌 사람의 요청 막음", assertFails(send("C", "B")));
await check("남의 차단 목록 읽기 막음", assertFails(getDocs(collection(db("C"), "blocks", "B", "list"))));
await check("끊기(지우기)", assertSucceeds(deleteDoc(doc(db("A"), "requests", "A_B"))));
await check("끊은 뒤 사본 막음", assertFails(getDocs(collection(db("A"), "shared", "B", "terms"))));

// 관리자 화면(update140): admins/{uid} 문서가 있고 비밀번호로 잠금을 푼 동안만 관리자. 비밀번호는 기기에서 섞은 값 h 만 adminKeys 에(아무도 못 읽음),
// 잠금 풀기는 sha256(h|끝나는 때|차례) 증명(admin-core.js unlock 과 같은 셈)
const sha = (t) => createHash("sha256").update(t, "utf8").digest("hex");
const H1 = "a".repeat(64), H2 = "b".repeat(64), H3 = "c".repeat(64);
// 관리자 기록(update195): 관리자의 쓰기는 같은 묶음에 기록(adminLog)과 그 이름표(adminLast: 기록의 이름과 같은 내용)가 있어야 한다(admin-core.js note 와 같은 꼴)
const logOf = (uid, act, who = "", n = 1, over = {}) => ({ by: uid, at: serverTimestamp(), device: "Chrome · Windows", act, who, n, ...over });
const logInto = (b, d, uid, act, who, over, last = {}) => {
  const ref = doc(collection(d, "adminLog"));
  b.set(ref, logOf(uid, act, who, 1, over));
  b.set(doc(d, "adminLast", uid), { id: ref.id, at: serverTimestamp(), act, who, ...last });
  return ref.id;
};
/** 기록과 같이 쓴다: put(b, d) 가 그 일의 쓰기를 넣는다 */
const logged = (uid, act, who, put = () => {}, over = {}, last = {}) => {
  const d = db(uid), b = writeBatch(d);
  put(b, d);
  logInto(b, d, uid, act, who, over, last);
  return b.commit();
};
const setKey = (uid, owner, h) => logged(uid, "password", "", (b, d) => b.set(doc(d, "adminKeys", owner), { h }));
// 넣어 보기(update143 보안 점검): 잠금 풀기 전에 sha256(h|차례)를 adminTries 에 남긴다(admin-core.js leaveTry 와 같은 셈). 한 시간 칸에 열 번까지
const tryOf = async (uid) => { let t = null; await owner(async (d) => { const s = await getDoc(doc(d, "adminTries", uid)); t = s.exists() ? s.data() : null; }); return t; };
const leave = async (uid, h, over = {}) => {
  const t = await tryOf(uid), n = over.n ?? ((t && t.n) || 0) + 1;
  const same = t && t.w && Date.now() < t.w.toMillis() + 3600000;
  return logged(uid, "try", "", (b, d) => b.set(doc(d, "adminTries", uid),
    { n, at: serverTimestamp(), guess: sha(`${h}|${n}`), w: same ? t.w : serverTimestamp(), k: same ? t.k + 1 : 1, ...over }));
};
// 잠금 풀기 쓰기만(넣어 보기 없이)
const open = (uid, h, n, minutes = 30, proof = null) => {
  const until = Timestamp.fromMillis(Date.now() + minutes * 60000);
  return logged(uid, "open", "", (b, d) => b.set(doc(d, "adminSessions", uid), { until, proof: proof ?? sha(`${h}|${until.toMillis()}|${n}`), n }));
};
// 앱이 하는 대로: 넣어 보고 연다(넣어 본 값과 증명은 같은 h)
const session = async (uid, h, n, minutes = 30, proof = null) => { await leave(uid, h); return open(uid, h, n, minutes, proof); };
await owner(async (d) => {
  await setDoc(doc(d, "admins", "OWN"), { on: true }); // 콘솔에서 만든 주인(role 칸 없음)
  await setDoc(doc(d, "admins", "AD2"), { role: "admin", added: new Date(), by: "OWN" }); // 주인이 더한 관리자
});
await check("관리자 아닌 사람 비밀번호 정하기 막음", assertFails(setKey("B", "B", H1)));
await check("남의 비밀번호 정하기 막음", assertFails(setKey("AD2", "OWN", H1)));
await check("비밀번호 꼴 아님 막음", assertFails(setKey("OWN", "OWN", "1234")));
await check("기록 없이 비밀번호 정하기 막음", assertFails(setDoc(doc(db("OWN"), "adminKeys", "OWN"), { h: H1 })));
await check("다른 일의 기록으로 비밀번호 정하기 막음", assertFails(logged("OWN", "lock", "", (b, d) => b.set(doc(d, "adminKeys", "OWN"), { h: H1 }))));
await check("아직 없는 비밀번호는 본인이 '없음'으로 읽음", assertSucceeds(getDoc(doc(db("OWN"), "adminKeys", "OWN"))));
await check("주인 비밀번호 처음 정하기", assertSucceeds(setKey("OWN", "OWN", H1)));
await check("관리자 비밀번호 처음 정하기", assertSucceeds(setKey("AD2", "AD2", H2)));
await check("정한 비밀번호 읽기 막음(본인도)", assertFails(getDoc(doc(db("OWN"), "adminKeys", "OWN"))));
await check("잠긴 동안 비밀번호 바꾸기 막음", assertFails(setKey("OWN", "OWN", H2)));
await check("잠긴 관리자는 번호 문서 못 읽음", assertFails(getDoc(doc(db("OWN"), "numbers", "123456"))));
await check("틀린 증명 막음", assertFails(session("OWN", H2, 1)));
await check("차례 건너뛰기 막음", assertFails(session("OWN", H1, 2)));
await check("60분 넘게 열기 막음", assertFails(session("OWN", H1, 1, 90)));
await check("지난 때로 열기 막음", assertFails(session("OWN", H1, 1, -1)));
await check("관리자 아닌 사람 열기 막음", assertFails(session("B", H1, 1)));
const first = Timestamp.fromMillis(Date.now() + 20 * 60000), firstProof = sha(`${H1}|${first.toMillis()}|1`);
const openWith = (uid, data) => logged(uid, "open", "", (b, d) => b.set(doc(d, "adminSessions", uid), data));
await check("기록 없이 열기 막음(맞는 비밀번호라도)", assertFails((async () => { await leave("OWN", H1); await setDoc(doc(db("OWN"), "adminSessions", "OWN"), { until: first, proof: firstProof, n: 1 }); })()));
await check("넣어 본 값은 맞고 증명이 틀리면 막음", assertFails((async () => { await leave("OWN", H1); await openWith("OWN", { until: first, proof: sha(`${H2}|${first.toMillis()}|1`), n: 1 }); })()));
await check("여는 문서에 아는 칸만", assertFails((async () => { await leave("OWN", H1); await openWith("OWN", { until: first, proof: firstProof, n: 1, x: 1 }); })()));
await check("관리자 아닌 사람의 잠그기 막음", assertFails(setDoc(doc(db("B"), "adminSessions", "B"), { until: serverTimestamp(), proof: "", n: 1 })));
await check("맞는 비밀번호로 열기", assertSucceeds((async () => { await leave("OWN", H1); await openWith("OWN", { until: first, proof: firstProof, n: 1 }); })()));
await check("열린 관리자는 번호 문서 읽음", assertSucceeds(getDoc(doc(db("OWN"), "numbers", "123456"))));
await check("잠그기", assertSucceeds(logged("OWN", "lock", "", (b, d) => b.set(doc(d, "adminSessions", "OWN"), { until: serverTimestamp(), proof: "", n: 2 }))));
await check("잠근 뒤 번호 문서 막음", assertFails(getDoc(doc(db("OWN"), "numbers", "123456"))));
await check("지난 증명 다시 쓰기 막음", assertFails(openWith("OWN", { until: first, proof: firstProof, n: 1 })));
await check("다시 열기", assertSucceeds(session("OWN", H1, 3)));
await check("열린 동안 비밀번호 바꾸기", assertSucceeds(setKey("OWN", "OWN", H1)));
await check("기록 없이 비밀번호 바꾸기 막음", assertFails(setDoc(doc(db("OWN"), "adminKeys", "OWN"), { h: H1 })));
await check("남의 열린 시간 읽기 막음", assertFails(getDoc(doc(db("B"), "adminSessions", "OWN"))));
await check("관리자(주인 아님) 열기", assertSucceeds(session("AD2", H2, 1)));
await check("주인 아닌 관리자는 관리자 목록 막음", assertFails(getDocs(collection(db("AD2"), "admins"))));
await check("주인은 관리자 목록", assertSucceeds(getDocs(collection(db("OWN"), "admins"))));
const addAs = (by, uid, who, role = "admin", over = {}) => logged(by, "add", who, (b, d) => b.set(doc(d, "admins", uid), { role, added: serverTimestamp(), by, ...over }));
const tagNow = async (uid) => { let v = ""; await owner(async (d) => { v = (await getDoc(doc(d, "profiles", uid))).data().tag; }); return v; };
const tagC = await tagNow("C");
await check("주인 아닌 관리자는 관리자 더하기 막음", assertFails(addAs("AD2", "C", tagC)));
await check("주인으로 더하기 막음", assertFails(addAs("OWN", "C", tagC, "owner")));
await check("닉네임 없는 계정 더하기 막음", assertFails(addAs("OWN", "NOPROFILE", "")));
await check("기록 없이 관리자 더하기 막음", assertFails(setDoc(doc(db("OWN"), "admins", "C"), { role: "admin", added: serverTimestamp(), by: "OWN" })));
await check("다른 번호를 적고 관리자 더하기 막음", assertFails(addAs("OWN", "C", "999999")));
await check("남의 이름이나 기기 시각으로 관리자 더하기 막음", (async () => {
  await assertFails(addAs("OWN", "C", tagC, "admin", { by: "AD2" }));
  await assertFails(addAs("OWN", "C", tagC, "admin", { added: Timestamp.fromMillis(Date.now()) }));
})());
await check("관리자 문서에 아는 칸만", assertFails(addAs("OWN", "C", tagC, "admin", { memo: "글" })));
await check("주인이 관리자 더하기", assertSucceeds(addAs("OWN", "C", tagC)));
await check("관리자 문서 고치기 막음", assertFails(addAs("OWN", "C", tagC, "owner")));
await check("주인 아닌 관리자는 남의 비밀번호 처음으로 막음", assertFails(logged("AD2", "reset", "", (b, d) => b.delete(doc(d, "adminKeys", "OWN")))));
await check("나를 빼기 막음", assertFails(logged("OWN", "remove", "", (b, d) => b.delete(doc(d, "admins", "OWN")))));
await check("기록 없이 비밀번호 처음으로 막음", (async () => { for (const c of ["adminKeys", "adminTries", "adminSessions"]) await assertFails(deleteDoc(doc(db("OWN"), c, "AD2"))); })());
await check("주인이 비밀번호 처음으로 돌리고 잠금", assertSucceeds(logged("OWN", "reset", "", (b, d) => {
  b.delete(doc(d, "adminSessions", "AD2"));
  b.delete(doc(d, "adminKeys", "AD2"));
})));
await check("처음으로 돌린 관리자는 못 읽음", assertFails(getDocs(query(collection(db("AD2"), "reports"), where("state", "==", "open")))));
await check("기록 없이 관리자 빼기 막음", assertFails(deleteDoc(doc(db("OWN"), "admins", "C"))));
await check("주인이 관리자 빼기", assertSucceeds(logged("OWN", "remove", tagC, (b, d) => { for (const c of ["adminSessions", "adminKeys", "admins"]) b.delete(doc(d, c, "C")); })));

// 넣어 보기(update143 보안 점검: 무차별 대입 막기): 맞든 틀리든 남고(맞는지 알리지 않는다) 한 시간 칸에 열 번까지, 잠금 풀기는 2분 안에 남긴 맞는 값이 있어야
await owner(async (d) => {
  await setDoc(doc(d, "admins", "AD3"), { role: "admin", added: new Date(), by: "OWN" });
  await setDoc(doc(d, "adminKeys", "AD3"), { h: H3 });
});
const tryDoc = (n, extra = {}) => ({ n, at: serverTimestamp(), guess: H1, w: serverTimestamp(), k: 1, ...extra });
await check("넣어 보기 없이 맞는 증명으로 열기 막음", assertFails(open("AD3", H3, 1)));
const putTry = (by, uid, data) => logged(by, "try", "", (b, d) => b.set(doc(d, "adminTries", uid), data));
await check("관리자 아닌 사람 넣어 보기 막음", assertFails(putTry("B", "B", tryDoc(1))));
await check("남의 넣어 보기 쓰기 막음", assertFails(putTry("OWN", "AD3", tryDoc(1))));
await check("넣어 보기 꼴 아님 막음", assertFails(putTry("AD3", "AD3", tryDoc(1, { guess: "1234" }))));
await check("넣어 보기 때가 서버 시각이 아니면 막음", assertFails(putTry("AD3", "AD3", tryDoc(1, { at: Timestamp.fromMillis(Date.now()) }))));
await check("넣어 보기 아는 칸만", assertFails(putTry("AD3", "AD3", tryDoc(1, { ok: true }))));
await check("기록 없이 넣어 보기 막음", assertFails(setDoc(doc(db("AD3"), "adminTries", "AD3"), tryDoc(1))));
await check("틀린 값도 넣어 보기는 받음(맞는지 알리지 않음)", assertSucceeds(leave("AD3", H1)));
await check("틀린 값을 넣어 본 뒤 맞는 증명으로 열기 막음", assertFails(open("AD3", H3, 1)));
await check("넣어 본 값 본인은 읽음", assertSucceeds(getDoc(doc(db("AD3"), "adminTries", "AD3"))));
await check("남의 넣어 본 값 읽기 막음", assertFails(getDoc(doc(db("OWN"), "adminTries", "AD3"))));
await check("넣어 보기 차례 건너뛰기 막음", assertFails(leave("AD3", H3, { n: 5 })));
await check("한 시간 칸 수 건너뛰기 막음", assertFails(leave("AD3", H3, { k: 5 })));
await check("한 시간 칸을 일찍 새로 시작하기 막음", assertFails(leave("AD3", H3, { w: serverTimestamp(), k: 1 })));
await check("맞는 값을 넣어 보고 열기", assertSucceeds(session("AD3", H3, 1)));
for (let i = 0; i < 8; i++) await leave("AD3", H1); // 이 칸에서 열 번째까지
await check("한 칸 열 번까지 넣어 봄", assertSucceeds((async () => { const t = await tryOf("AD3"); if (t.k !== 10) throw new Error(`k ${t.k}`); })()));
await check("한 시간에 열 번 넘게 넣어 보기 막음", assertFails(leave("AD3", H3)));
await check("열 번을 넘으면 맞는 비밀번호로도 못 엶(넣어 볼 수 없음)", assertFails(session("AD3", H3, 2)));
await owner(async (d) => { // 한 시간이 지난 것처럼(칸 시작을 61분 전으로)
  const s = await getDoc(doc(d, "adminTries", "AD3"));
  await setDoc(doc(d, "adminTries", "AD3"), { ...s.data(), w: Timestamp.fromMillis(Date.now() - 61 * 60000) });
});
await check("한 시간 지나면 새 칸으로 넣어 보고 열기", assertSucceeds(session("AD3", H3, 2)));
await owner(async (d) => { // 넣어 본 지 3분 지난 것처럼
  const s = await getDoc(doc(d, "adminTries", "AD3"));
  await setDoc(doc(d, "adminTries", "AD3"), { ...s.data(), at: Timestamp.fromMillis(Date.now() - 3 * 60000) });
});
await check("2분 지난 넣어 보기로 열기 막음", assertFails(open("AD3", H3, 3)));
const dropTry = (by, uid) => logged(by, "reset", "", (b, d) => b.delete(doc(d, "adminTries", uid)));
await check("주인 아닌 관리자는 남의 넣어 보기 지우기 막음", assertFails(dropTry("AD2", "AD3")));
await check("나의 넣어 보기 지우기 막음", assertFails(dropTry("AD3", "AD3")));
await check("주인이 관리자의 넣어 보기 지움", assertSucceeds(dropTry("OWN", "AD3")));

// 관리자가 번호 바꿔 주기: 번호와 열쇠만 바꾸고 닉네임은 그대로, 옛 번호는 거두고 옛 열쇠는 지운다(아래 ADM 은 열린 주인)
await owner(async (d) => {
  await setDoc(doc(d, "admins", "ADM"), { on: true });
  await setDoc(doc(d, "adminKeys", "ADM"), { h: H1 });
  await setDoc(doc(d, "adminSessions", "ADM"), { until: Timestamp.fromMillis(Date.now() + 30 * 60000), proof: "x", n: 1 });
});
const retagPuts = (uid, nick, from, to, extra = {}) => (b, d) => {
  if (from) b.set(doc(d, "numbers", from), { retired: true });
  b.set(doc(d, "numbers", to), { uid });
  b.set(doc(d, "handles", key(nick, to)), { uid });
  if (from) b.delete(doc(d, "handles", key(nick, from)));
  b.update(doc(d, "profiles", uid), { tag: to, handle: key(nick, to), ...extra });
};
const retag = (by, uid, nick, from, to, extra = {}, who = `${from},${to}`) => logged(by, "retag", who, retagPuts(uid, nick, from, to, extra));
await check("관리자 문서 스스로 만들기 막음", assertFails(setDoc(doc(db("A"), "admins", "A"), { role: "admin", added: serverTimestamp(), by: "A" })));
await check("내 관리자 문서 읽기", assertSucceeds(getDoc(doc(db("ADM"), "admins", "ADM"))));
await check("남의 관리자 문서 읽기 막음", assertFails(getDoc(doc(db("A"), "admins", "ADM"))));
await check("관리자는 번호 문서 읽음", assertSucceeds(getDoc(doc(db("ADM"), "numbers", "123456"))));
// 지운 계정이 남긴 번호·열쇠 정리(옛 판 앱으로 계정을 지우면 남는다, 법무 11/17): 목록은 관리자만, 프로필 없는 uid 의 것만 거두고 지운다
await check("번호 목록 막음(관리자 아님)", assertFails(getDocs(collection(db("B"), "numbers"))));
await check("열쇠 목록 막음(관리자 아님)", assertFails(getDocs(collection(db("B"), "handles"))));
await check("관리자 번호·열쇠 목록", assertSucceeds(Promise.all([getDocs(collection(db("ADM"), "numbers")), getDocs(collection(db("ADM"), "handles"))])));
await owner(async (d) => {
  await setDoc(doc(d, "numbers", "777777"), { uid: "GONE" });
  await setDoc(doc(d, "handles", "유령#0777"), { uid: "GONE" });
});
await check("남은 번호·열쇠 남이 정리 막음", assertFails((async () => {
  const d = db("B"), b = writeBatch(d);
  b.set(doc(d, "numbers", "777777"), { retired: true });
  b.delete(doc(d, "handles", "유령#0777"));
  await b.commit();
})()));
await check("관리자도 쓰는 열쇠 지우기 막음", assertFails(logged("ADM", "clean", "123456", (b, d) => b.delete(doc(d, "handles", "친구#123456")))));
const cleanGone = (b, d) => { b.set(doc(d, "numbers", "777777"), { retired: true }); b.delete(doc(d, "handles", "유령#0777")); };
await check("기록 없이 정리 막음", assertFails((async () => { const d = db("ADM"), b = writeBatch(d); cleanGone(b, d); await b.commit(); })()));
await check("정리한 번호를 다 적지 않으면 막음", assertFails(logged("ADM", "clean", "777777", cleanGone)));
await check("관리자가 지운 계정의 번호·열쇠 정리", assertSucceeds(logged("ADM", "clean", "777777,0777", cleanGone)));
// 한 묶음에 여섯까지(admin-core.js CLEAN_STEP): 규칙은 묶음 하나에서 다른 문서를 20개까지 볼 수 있고, 하나마다 이름표와 그 계정의 프로필을 본다
await owner(async (d) => { for (let i = 0; i < 6; i++) await setDoc(doc(d, "numbers", `77770${i}`), { uid: `GONE${i}` }); });
const six = [...Array(6)].map((_, i) => `77770${i}`);
await check("한 번에 여섯 정리", assertSucceeds(logged("ADM", "clean", six.join(","), (b, d) => { for (const n of six) b.set(doc(d, "numbers", n), { retired: true }); })));
await check("관리자 아니면 남의 번호 바꾸기 막음", assertFails(retag("C", "B", "친구", "123456", "100007")));
await check("프로필과 다른 열쇠 만들기 막음", assertFails(setDoc(doc(db("B"), "handles", "딴이름#123456"), { uid: "B" })));
await check("관리자가 프로필만 바꾸기 막음(번호와 열쇠 없이)", assertFails(logged("ADM", "retag", "123456,100007", (b, d) => b.update(doc(d, "profiles", "B"), { tag: "100007", handle: "친구#100007", updated: new Date() }))));
await check("관리자가 딴 닉네임의 열쇠 달기 막음", assertFails(logged("ADM", "retag", "123456,100007", (b, d) => {
  b.set(doc(d, "numbers", "123456"), { retired: true });
  b.set(doc(d, "numbers", "100007"), { uid: "B" });
  b.set(doc(d, "handles", "딴이름#100007"), { uid: "B" });
  b.delete(doc(d, "handles", "친구#123456"));
  b.update(doc(d, "profiles", "B"), { tag: "100007", handle: "딴이름#100007", updated: new Date() });
})));
await check("관리자도 닉네임은 못 바꿈", assertFails(retag("ADM", "B", "친구", "123456", "100007", { nick: "딴이름" })));
await check("관리자도 번호 표만 바꾸기 막음", assertFails(logged("ADM", "retag", "100008", (b, d) => b.set(doc(d, "numbers", "100008"), { uid: "B" }))));
await check("관리자도 쓰는 번호 거두기 막음", assertFails(logged("ADM", "clean", "123456", (b, d) => b.set(doc(d, "numbers", "123456"), { retired: true }))));
await check("번호 지우기는 아무도 못 함", assertFails(logged("ADM", "clean", "123456", (b, d) => b.delete(doc(d, "numbers", "123456")))));
await check("기록 없이 번호 바꿔 주기 막음", assertFails((async () => { const d = db("ADM"), b = writeBatch(d); retagPuts("B", "친구", "123456", "100007")(b, d); await b.commit(); })()));
await check("옛 번호를 안 적고 번호 바꿔 주기 막음", assertFails(retag("ADM", "B", "친구", "123456", "100007", {}, "100007")));
await check("잠긴 관리자가 번호 바꿔 주기 막음", assertFails(retag("AD2", "B", "친구", "123456", "100007")));
await check("잠긴 관리자가 잠그기로 적고 번호 바꿔 주기 막음", assertFails(logged("AD2", "lock", "", retagPuts("B", "친구", "123456", "100007"))));
await check("관리자가 번호 바꿔 주기", assertSucceeds(retag("ADM", "B", "친구", "123456", "100007")));
await check("바뀐 번호로 찾기", (async () => {
  const s = await getDoc(doc(db("A"), "handles", "친구#100007"));
  if (!s.exists() || s.data().uid !== "B") throw new Error("새 열쇠 없음");
  if ((await getDoc(doc(db("A"), "handles", "친구#123456"))).exists()) throw new Error("옛 열쇠 남음");
  const old = await getDoc(doc(db("ADM"), "numbers", "123456"));
  if (!old.exists() || old.data().uid || old.data().retired !== true) throw new Error("옛 번호가 '안 씀'이 아님");
  if ((await getDoc(doc(db("A"), "profiles", "B"))).data().tag !== "100007") throw new Error("프로필 번호 그대로");
})());
await check("거둔 번호 다시 받기 막음", assertFails(claim("D", "도둑", "123456")));
await check("관리자도 거둔 번호 다시 주기 막음", assertFails(retag("ADM", "B", "친구", "100007", "123456")));
await check("바뀐 뒤 본인은 그대로 쓴다", assertSucceeds(setDoc(doc(db("B"), "profiles", "B"), prof("친구", "100007", { showSchool: false, school: false }))));
await check("관리자가 옛 네 자리 사람에게 번호", assertSucceeds((async () => {
  await legacy("F", "옛친구", "0001");
  await logged("ADM", "retag", "0001,100009", (b, d) => {
    b.set(doc(d, "numbers", "100009"), { uid: "F" });
    b.set(doc(d, "handles", "옛친구#100009"), { uid: "F" });
    b.delete(doc(d, "handles", "옛친구#0001"));
    b.update(doc(d, "profiles", "F"), { tag: "100009", handle: "옛친구#100009", updated: new Date() });
  });
})()));

// 닉네임 신고: 본인 이름으로 만들기만, 같은 사람은 하루 한 번. 읽기와 처리 표시는 관리자만, 지우기는 콘솔에서만(update195)
const rep = (by, target, extra = {}, day = today) => setDoc(doc(db(by), "reports", `${by}_${target}_${day}`),
  { reporter: by, target, handle: "친구#100007", reason: "nick", note: "", created: serverTimestamp(), state: "open", ...extra });
await check("기기 시각으로 신고 막음(update143)", assertFails(rep("A", "B", { created: new Date(Date.now() + 86400000 * 365) })));
await check("신고하기", assertSucceeds(rep("A", "B")));
await check("같은 사람 하루 두 번 막음", assertFails(rep("A", "B", { reason: "other" })));
await check("다른 날 이름 막음", assertFails(rep("A", "C", {}, today + 1)));
await check("남 이름으로 신고 막음", assertFails(setDoc(doc(db("A"), "reports", `B_C_${today}`), { reporter: "B", target: "C", handle: "남남#300000", reason: "nick", note: "", created: serverTimestamp(), state: "open" })));
await check("모르는 까닭 막음", assertFails(rep("C", "A", { reason: "spam" })));
await check("긴 덧붙임 글 막음", assertFails(rep("C", "A", { note: "가".repeat(201) })));
await check("처리된 것으로 만들기 막음", assertFails(rep("C", "A", { state: "closed" })));
await check("나를 신고 막음", assertFails(rep("A", "A")));
await check("신고 읽기 막음(신고한 사람도)", assertFails(getDoc(doc(db("A"), "reports", `A_B_${today}`))));
await check("신고 목록 막음", assertFails(getDocs(collection(db("B"), "reports"))));
await check("관리자는 신고 목록 읽음", assertSucceeds(getDocs(query(collection(db("ADM"), "reports"), where("state", "==", "open")))));
await check("신고 고치기·지우기 막음(신고한 사람도)", (async () => {
  await assertFails(updateDoc(doc(db("A"), "reports", `A_B_${today}`), { note: "고침" }));
  await assertFails(deleteDoc(doc(db("A"), "reports", `A_B_${today}`)));
})());
const closeAs = (data, act = "close") => logged("ADM", act, "100007", (b, d) => b.update(doc(d, "reports", `A_B_${today}`), data));
await check("관리자도 신고 내용 고치기 막음", assertFails(closeAs({ note: "고침" })));
await check("관리자도 기기 시각으로 처리 표시 막음", assertFails(closeAs({ state: "closed", closed: new Date() })));
await check("기록 없이 처리 표시 막음", assertFails(updateDoc(doc(db("ADM"), "reports", `A_B_${today}`), { state: "closed", closed: serverTimestamp() })));
await check("관리자 처리 표시", assertSucceeds(closeAs({ state: "closed", closed: serverTimestamp() })));
await check("관리자도 신고 지우기 막음(콘솔에서만)", assertFails(logged("ADM", "clean", "100007", (b, d) => b.delete(doc(d, "reports", `A_B_${today}`)))));

// 회원 명단(update195, 법무 12/15): 닉네임을 정한 계정의 목록은 여는 날부터 잠금을 푼 관리자만. 여기서는 여는 날의 해를 2020 으로 바꿔 넣었다
const list50 = (uid) => getDocs(query(collection(db(uid), "profiles"), orderBy("nick"), limit(50)));
await check("회원 명단 막음(관리자 아님)", assertFails(list50("B")));
await check("회원 수 세기 막음(관리자 아님)", assertFails(getCountFromServer(collection(db("B"), "profiles"))));
await check("회원 명단 막음(잠긴 관리자)", assertFails(list50("AD2")));
await check("회원 명단은 연 관리자만", assertSucceeds(list50("ADM")));
await check("회원 수 세기는 연 관리자만", assertSucceeds(getCountFromServer(collection(db("ADM"), "profiles"))));
await check("연 관리자도 남의 계정 문서(성적, 학과) 막음", assertFails(getDoc(doc(db("ADM"), "users", "B"))));

// 관리자 기록(update195): 본인 이름과 서버 시각으로 만들기만, 읽기는 주인만, 고치기와 지우기는 아무도 못 함
await check("기록만 남기기(명단 열람)", assertSucceeds(logged("ADM", "members", "all")));
await check("관리자 아닌 사람 기록 막음", assertFails(logged("B", "lock", "")));
await check("남의 이름으로 기록 막음", assertFails(logged("ADM", "members", "all", undefined, { by: "OWN" })));
await check("기기 시각으로 기록 막음", assertFails(logged("ADM", "members", "all", undefined, { at: Timestamp.fromMillis(Date.now() - 5000) })));
await check("모르는 일 기록 막음", assertFails(logged("ADM", "peek", "all")));
await check("기록에 닉네임 막음", assertFails(logged("ADM", "members", "친구#100007")));
await check("기록에 아는 칸만", assertFails(logged("ADM", "members", "all", undefined, { note: "글" })));
await check("긴 기기 이름 막음", assertFails(logged("ADM", "members", "all", undefined, { device: "가".repeat(41) })));
await check("잠긴 관리자는 명단 기록 막음", assertFails(logged("AD2", "members", "all")));
await check("잠긴 관리자도 넣어 보기 기록은 받음", assertSucceeds(logged("AD2", "try", "")));
await check("이름표(adminLast) 없이 기록 막음", assertFails(setDoc(doc(collection(db("ADM"), "adminLog")), logOf("ADM", "members", "all"))));
await check("기록 없이 이름표만 막음", assertFails(setDoc(doc(db("ADM"), "adminLast", "ADM"), { id: "none", at: serverTimestamp(), act: "members", who: "all" })));
await check("이름표와 기록의 일이 다르면 막음", assertFails(logged("ADM", "members", "all", undefined, {}, { act: "close" })));
await check("이름표와 기록의 번호가 다르면 막음", assertFails(logged("ADM", "close", "100007", undefined, {}, { who: "100008" })));
await check("이름표를 기기 시각으로 막음", assertFails(logged("ADM", "members", "all", undefined, {}, { at: Timestamp.fromMillis(Date.now() - 5000) })));
await check("이름표에 아는 칸만", assertFails(logged("ADM", "members", "all", undefined, {}, { note: "글" })));
await check("내 기록을 남기면서 남의 이름표까지 바꾸기 막음", assertFails((async () => {
  const d = db("ADM"), b = writeBatch(d), id = logInto(b, d, "ADM", "members", "all");
  b.set(doc(d, "adminLast", "OWN"), { id, at: serverTimestamp(), act: "members", who: "all" });
  await b.commit();
})()));
await check("한 묶음에 기록 둘 막음", assertFails((async () => {
  const d = db("ADM"), b = writeBatch(d);
  logInto(b, d, "ADM", "members", "all");
  logInto(b, d, "ADM", "members", "all");
  await b.commit();
})()));
await check("기록의 번호가 너무 많으면 막음", assertFails(logged("ADM", "clean", Array(30).fill("100007").join(","))));
await check("기록의 수는 0 이상 정수만", (async () => {
  await assertFails(logged("ADM", "members", "all", undefined, { n: -1 }));
  await assertFails(logged("ADM", "members", "all", undefined, { n: "3" }));
})());
let oldLog = "";
await owner(async (d) => { oldLog = (await getDoc(doc(d, "adminLast", "ADM"))).data().id; });
await check("지난 이름표에 기대어 비밀번호 바꾸기 막음", assertFails((async () => {
  await setKey("ADM", "ADM", H1); // 마지막 이름표가 '비밀번호'가 되게
  await setDoc(doc(db("ADM"), "adminKeys", "ADM"), { h: H2 });
})()));
await owner(async (d) => { oldLog = (await getDoc(doc(d, "adminLast", "ADM"))).data().id; }); // 비밀번호를 바꾼 기록
await check("지난 기록을 다시 가리키는 이름표 막음", assertFails((async () => {
  const d = db("ADM"), b = writeBatch(d);
  b.set(doc(d, "adminKeys", "ADM"), { h: H2 });
  b.set(doc(d, "adminLast", "ADM"), { id: oldLog, at: serverTimestamp(), act: "password", who: "" });
  await b.commit();
})()));
await check("기록 고치기 막음(주인도)", assertFails(updateDoc(doc(db("ADM"), "adminLog", oldLog), { act: "lock" })));
await check("기록 지우기 막음(주인도)", assertFails(deleteDoc(doc(db("ADM"), "adminLog", oldLog))));
await check("기록 읽기는 주인만", assertSucceeds(getDocs(query(collection(db("ADM"), "adminLog"), orderBy("at", "desc"), limit(50)))));
// 관리자 화면의 열린 의견(update227): 주인만 읽고, 쓰기는 주인도 못 한다(옮기는 작업의 서비스 계정만)
await check("열린 의견 목록은 주인이 읽음", assertSucceeds(getDoc(doc(db("ADM"), "feedbackInbox", "open"))));
await check("열린 의견 목록 쓰기 막음(주인도)", assertFails(setDoc(doc(db("ADM"), "feedbackInbox", "open"), { open: 1 })));
await check("열린 의견 목록 다른 문서 막음(주인도)", assertFails(getDoc(doc(db("ADM"), "feedbackInbox", "x"))));
await check("열린 의견 목록은 회원이 못 읽음", assertFails(getDoc(doc(db("A"), "feedbackInbox", "open"))));
await owner(async (d) => { // AD2 를 열어 둔 관리자(주인 아님)로
  await setDoc(doc(d, "adminKeys", "AD2"), { h: H2 });
  await setDoc(doc(d, "adminSessions", "AD2"), { until: Timestamp.fromMillis(Date.now() + 30 * 60000), proof: "x", n: 1 });
});
await check("주인 아닌 관리자는 기록 읽기 막음", assertFails(getDocs(collection(db("AD2"), "adminLog"))));
await check("관리자 아닌 사람 기록 읽기 막음", assertFails(getDocs(collection(db("B"), "adminLog"))));
await check("이름표 읽기 막음", assertFails(getDoc(doc(db("ADM"), "adminLast", "ADM"))));
await check("기록이 없어도 잠그기는 됨", assertSucceeds(setDoc(doc(db("AD2"), "adminSessions", "AD2"), { until: serverTimestamp(), proof: "", n: 2 })));

// ---------- 이용 제한(update216, 이용약관 제8조②): 임시 닉네임과 이용 정지(7일, 30일). 관리자만 남기고 풀며, 정지된 동안 넷만 막는다. 켜는 날의 해는 2020 으로 바꿔 넣었다
const TEMP = "임시 닉네임"; // 규칙 tempNick, account.js TEMP_NICK
await check("제한 시험의 세 사람", assertSucceeds((async () => { await claim("P1", "못된이름", "700001"); await claim("P2", "이웃집", "700002"); await legacy("P3", "옛이름", "0703"); })()));
await owner(async (d) => { // P3: 네 자리에서 넘어와 예전 열쇠가 하나 더 있는 사람
  await setDoc(doc(d, "numbers", "700003"), { uid: "P3" });
  await setDoc(doc(d, "handles", "옛이름#700003"), { uid: "P3" });
  await setDoc(doc(d, "profiles", "P3"), { nick: "옛이름", tag: "700003", handle: "옛이름#700003", oldHandle: "옛이름#0703" });
});
const limitAt = (d, uid) => doc(d, "restrictions", uid);
const holdPut = (uid, over = {}) => (b, d) => b.set(limitAt(d, uid), { rename: false, why: 2, from: serverTimestamp(), days: 7, ...over });
const renamePut = (uid, nick, tag, { old = null, to = TEMP, over = {}, keep = false } = {}) => (b, d) => {
  b.set(doc(d, "handles", key(to, tag)), { uid });
  if (!keep) b.delete(doc(d, "handles", key(nick, tag)));
  if (old) b.delete(doc(d, "handles", old));
  b.update(doc(d, "profiles", uid), { nick: to, handle: key(to, tag), oldHandle: deleteField(), ...over });
};
const limitBy = (act, who, puts, over = { why: 2 }, by = "ADM") => logged(by, act, who, (b, d) => { for (const p of puts) p(b, d); }, over);
const limitNow = async (uid) => { let v = null; await owner(async (d) => { const s = await getDoc(limitAt(d, uid)); v = s.exists() ? s.data() : null; }); return v; };
const renick = (uid, from, to, tag, extra = {}) => { // 본인이 닉네임 바꾸기(account.js setNick)
  const d = db(uid), b = writeBatch(d);
  b.set(doc(d, "handles", key(to, tag)), { uid });
  b.delete(doc(d, "handles", key(from, tag)));
  b.set(doc(d, "profiles", uid), { nick: to, tag, handle: key(to, tag), showSchool: true, school: false, ...extra });
  return b.commit();
};
await check("본인 제한은 없어도 읽음", assertSucceeds(getDoc(limitAt(db("P1"), "P1"))));
await check("남의 제한 읽기 막음", assertFails(getDoc(limitAt(db("P2"), "P1"))));
await check("제한 목록은 관리자만", (async () => { await assertFails(getDocs(collection(db("P1"), "restrictions"))); await assertFails(getDocs(collection(db("AD2"), "restrictions"))); await assertSucceeds(getDocs(collection(db("ADM"), "restrictions"))); })());
await check("본인이나 남이 제한 만들기 막음", (async () => { for (const who of ["P1", "P2"]) await assertFails(setDoc(limitAt(db(who), "P1"), { rename: false, why: 2, from: serverTimestamp(), days: 7 })); })());
await check("기록 없이 정지 막음", assertFails(setDoc(limitAt(db("ADM"), "P1"), { rename: false, why: 2, from: serverTimestamp(), days: 7 })));
await check("잠긴 관리자의 정지 막음", assertFails(limitBy("hold", "700001", [holdPut("P1")], { why: 2 }, "AD2")));
await check("기록에 사유가 없는 정지 막음", (async () => { await assertFails(limitBy("hold", "700001", [holdPut("P1")], {})); await assertFails(limitBy("hold", "700001", [holdPut("P1")], { why: 7 })); })());
await check("다른 일의 기록에 사유 적기 막음", assertFails(logged("ADM", "orphans", "all", () => {}, { why: 2 })));
await check("다른 번호나 다른 일로 적은 정지 막음", (async () => { await assertFails(limitBy("hold", "700002", [holdPut("P1")])); await assertFails(limitBy("rename", "700001", [holdPut("P1")])); await assertFails(limitBy("both", "700001", [holdPut("P1")])); })());
await check("사유는 여섯 호 가운데 하나", (async () => { for (const why of [0, 7, "2", 1.5]) await assertFails(limitBy("hold", "700001", [holdPut("P1", { why })])); })());
await check("정지는 7일이나 30일", (async () => { for (const days of [0, 8, 365, "7"]) await assertFails(limitBy("hold", "700001", [holdPut("P1", { days })])); })());
await check("기기 시각으로 정지 막음", assertFails(limitBy("hold", "700001", [holdPut("P1", { from: Timestamp.fromMillis(Date.now() + 86400e3) })])));
await check("제한 문서에 아는 칸만(글은 적지 않는다)", assertFails(limitBy("hold", "700001", [holdPut("P1", { memo: "글" })])));
await check("임시 닉네임으로 바꾸지 않고 바꿨다고 적기 막음", assertFails(limitBy("hold", "700001", [holdPut("P1", { rename: true })])));
await check("닉네임 없는 계정은 제한 못 함", assertFails(limitBy("hold", "", [holdPut("NOPROFILE")])));
await check("정지(7일)", assertSucceeds(limitBy("hold", "700001", [holdPut("P1")], { why: 2, n: 7 })));
await check("본인은 사유와 날수를 읽음", (async () => { const s = (await getDoc(limitAt(db("P1"), "P1"))).data(); if (s.why !== 2 || s.days !== 7 || s.rename !== false || !s.from) throw new Error(JSON.stringify(s)); })());
await check("정지된 동안 친구 요청 막음", assertFails(send("P1", "P2")));
await check("정지된 사람에게 보내는 요청은 됨", assertSucceeds(send("P2", "P1")));
const acceptP = () => updateDoc(doc(db("P1"), "requests", "P2_P1"), { state: "accepted", updated: serverTimestamp() });
await check("정지된 동안 수락 막음", assertFails(acceptP()));
await check("정지된 동안 닉네임 바꾸기 막음", assertFails(renick("P1", "못된이름", "새이름", "700001")));
await check("닉네임은 두고 다른 칸을 고치는 것은 됨", assertSucceeds(setDoc(doc(db("P1"), "profiles", "P1"), { nick: "못된이름", tag: "700001", handle: "못된이름#700001", showSchool: false, school: false })));
await check("프로필을 지웠다 새로 만들어도 막음", (async () => {
  const was = { nick: "못된이름", tag: "700001", handle: "못된이름#700001", showSchool: false, school: false };
  await assertSucceeds(deleteDoc(doc(db("P1"), "profiles", "P1")));
  await assertFails(setDoc(doc(db("P1"), "profiles", "P1"), was));
  await owner((d) => setDoc(doc(d, "profiles", "P1"), was));
})());
await check("정지된 동안 신고 막음", assertFails(rep("P1", "P2", { handle: "이웃집#700002" })));
await check("정지된 동안에도 시간표, 거절, 차단은 됨", (async () => {
  await assertSucceeds(setDoc(doc(db("P1"), "users", "P1", "timetables", "t1"), tt));
  await assertSucceeds(setDoc(doc(db("P1"), "blocks", "P1", "list", "P2"), { at: serverTimestamp() }));
  await assertSucceeds(deleteDoc(doc(db("P1"), "blocks", "P1", "list", "P2")));
  await assertSucceeds(deleteDoc(doc(db("P1"), "requests", "P2_P1")));
  await assertSucceeds(send("P2", "P1"));
})());
await check("본인이 제한을 고치거나 지우기 막음", (async () => { await assertFails(updateDoc(limitAt(db("P1"), "P1"), { days: 0 })); await assertFails(deleteDoc(limitAt(db("P1"), "P1"))); })());
const going = await limitNow("P1");
await check("정지된 사람을 임시 닉네임으로만 바꾸며 정지를 없애기 막음", assertFails(limitBy("rename", "700001", [renamePut("P1", "못된이름", "700001"), holdPut("P1", { rename: true, days: 0 })])));
await check("정지된 사람을 임시 닉네임으로만 바꾸며 정지의 시작이나 날수 고치기 막음", (async () => {
  for (const over of [{ from: going.from, days: 30 }, { days: 7 }]) await assertFails(limitBy("rename", "700001", [renamePut("P1", "못된이름", "700001"), holdPut("P1", { rename: true, ...over })]));
})());
await check("제한 문서를 그대로 두고 닉네임만 바꾸기 막음", (async () => { for (const to of [TEMP, "딴이름"]) await assertFails(limitBy("rename", "700001", [renamePut("P1", "못된이름", "700001", { to })])); })());
await check("옛 열쇠를 남긴 채 임시 닉네임 막음", assertFails(limitBy("rename", "700001", [renamePut("P1", "못된이름", "700001", { keep: true }), holdPut("P1", { rename: true, from: going.from })])));
await check("임시 닉네임이 아닌 닉네임으로 바꾸기 막음", assertFails(limitBy("rename", "700001", [renamePut("P1", "못된이름", "700001", { to: "관리가정함" }), holdPut("P1", { rename: true, from: going.from })])));
await check("닉네임을 바꾸며 다른 칸 고치기 막음", (async () => { for (const over of [{ showSchool: true }, { school: true }, { tag: "700009" }]) await assertFails(limitBy("rename", "700001", [renamePut("P1", "못된이름", "700001", { over }), holdPut("P1", { rename: true, from: going.from })])); })());
await check("정지된 사람을 임시 닉네임으로(정지는 그대로)", assertSucceeds(limitBy("rename", "700001", [renamePut("P1", "못된이름", "700001"), holdPut("P1", { rename: true, from: going.from })])));
await check("옛 닉네임으로는 못 찾고 번호는 그대로", (async () => {
  if ((await getDoc(doc(db("P2"), "handles", "못된이름#700001"))).exists()) throw new Error("옛 열쇠 남음");
  if ((await getDoc(doc(db("P2"), "handles", "임시닉네임#700001"))).data().uid !== "P1") throw new Error("새 열쇠 없음");
  const p = (await getDoc(doc(db("P2"), "profiles", "P1"))).data();
  if (p.nick !== TEMP || p.tag !== "700001") throw new Error(JSON.stringify(p));
})());
const temp2 = (over = {}, put = {}) => [renamePut("P2", "이웃집", "700002", put), holdPut("P2", { rename: true, days: 0, ...over })];
await check("닉네임은 두고 임시 닉네임으로 바꿨다고 적기 막음", assertFails(limitBy("rename", "700002", [holdPut("P2", { rename: true, days: 0 })])));
await check("임시 닉네임으로 바꾸고 안 바꿨다고 적기 막음", assertFails(limitBy("rename", "700002", temp2({ rename: false }))));
await check("임시 닉네임만이라고 적고 정지하기, 기기 시각으로 바꾸기 막음", (async () => {
  await assertFails(limitBy("rename", "700002", temp2({ days: 7 })));
  await assertFails(limitBy("rename", "700002", temp2({ from: Timestamp.fromMillis(Date.now() - 86400e3) })));
})());
await check("둘 다라고 적고 임시 닉네임만 하기 막음", assertFails(limitBy("both", "700002", temp2())));
await check("임시 닉네임의 찾는 열쇠가 없거나 다르면 막음", (async () => {
  const half = (handle, make) => (b, d) => {
    if (make) b.set(doc(d, "handles", handle), { uid: "P2" });
    b.delete(doc(d, "handles", "이웃집#700002"));
    b.update(doc(d, "profiles", "P2"), { nick: TEMP, handle });
  };
  await assertFails(limitBy("rename", "700002", [half("임시닉네임#700002", false), holdPut("P2", { rename: true, days: 0 })]));
  await assertFails(limitBy("rename", "700002", [half("딴이름#700002", true), holdPut("P2", { rename: true, days: 0 })]));
})());
await check("까닭을 남기지 않고 임시 닉네임으로 바꾸기 막음", assertFails(limitBy("rename", "700002", [renamePut("P2", "이웃집", "700002")])));
await check("정지된 동안에는 임시 닉네임도 못 바꿈", assertFails(renick("P1", TEMP, "새이름", "700001")));
await owner((d) => setDoc(limitAt(d, "P1"), { ...going, rename: true, from: Timestamp.fromMillis(Date.now() - 7 * 86400e3 - 60e3) })); // 7일이 지났다
await check("날이 지나면 저절로 풀림", (async () => { await assertSucceeds(acceptP()); await assertSucceeds(rep("P1", "P2", { handle: "이웃집#700002" })); await assertSucceeds(deleteDoc(doc(db("P1"), "requests", "P2_P1"))); await assertSucceeds(send("P1", "P2")); })());
await check("임시 닉네임인 채 다른 칸 고치기", assertSucceeds(setDoc(doc(db("P1"), "profiles", "P1"), { nick: TEMP, tag: "700001", handle: "임시닉네임#700001", showSchool: true, school: false })));
await check("앞서 임시 닉네임을 받은 사람의 정지: 그 표시를 지우지 못함", assertFails(limitBy("hold", "700001", [holdPut("P1", { days: 30 })])));
await check("앞서 임시 닉네임을 받은 사람의 정지(30일)", assertSucceeds(limitBy("hold", "700001", [holdPut("P1", { rename: true, days: 30, why: 5 })], { why: 5, n: 30 })));
await check("다시 정지되면 막음", assertFails(rep("P1", "B")));
await check("기록 없이 풀기 막음", assertFails(deleteDoc(limitAt(db("ADM"), "P1"))));
await check("다른 번호로 적고 풀기 막음", assertFails(logged("ADM", "free", "700002", (b, d) => b.delete(limitAt(d, "P1")))));
await check("쓰는 사람의 제한을 정리로 지우기 막음", assertFails(logged("ADM", "clean", "700001", (b, d) => b.delete(limitAt(d, "P1")))));
await check("풀기", assertSucceeds(logged("ADM", "free", "700001", (b, d) => b.delete(limitAt(d, "P1")))));
await check("풀면 바로 새 닉네임을 정함", assertSucceeds(renick("P1", TEMP, "새이름", "700001")));
await check("옛 네 자리 번호인 사람도 정지된 동안 닉네임 못 바꿈", (async () => {
  await assertSucceeds(legacy("P5", "옛사람", "0505"));
  await assertSucceeds(limitBy("hold", "0505", [holdPut("P5")]));
  const d = db("P5"), b = writeBatch(d);
  b.set(doc(d, "handles", "새사람#0505"), { uid: "P5" });
  b.delete(doc(d, "handles", "옛사람#0505"));
  b.set(doc(d, "profiles", "P5"), prof("새사람", "0505"));
  await assertFails(b.commit());
})());
await check("임시 닉네임은 스스로 못 고름", (async () => { await assertFails(renick("P2", "이웃집", TEMP, "700002")); await assertFails(claim("P4", TEMP, "700004")); })());
await check("띄어쓰기만 다른 임시 닉네임도 못 고름(찾는 열쇠가 같다)", (async () => { await assertFails(renick("P2", "이웃집", "임시닉네임", "700002")); await assertFails(claim("P4", "임시닉네임", "700004")); })());
await check("예전 열쇠를 남긴 채 임시 닉네임 막음", assertFails(limitBy("both", "700003,0703", [renamePut("P3", "옛이름", "700003"), holdPut("P3", { rename: true })])));
await check("임시 닉네임과 정지를 한 번에(예전 열쇠도 지움)", assertSucceeds(limitBy("both", "700003,0703", [renamePut("P3", "옛이름", "700003", { old: "옛이름#0703" }), holdPut("P3", { rename: true })], { why: 2, n: 7 })));
await check("예전 초대 링크로도 못 찾음", (async () => { for (const k of ["옛이름#700003", "옛이름#0703"]) if ((await getDoc(doc(db("P2"), "handles", k))).exists()) throw new Error(k); })());
await check("계정을 두고 제한만 지우기 막음", assertFails(deleteDoc(limitAt(db("P3"), "P3"))));
await check("계정을 지울 때 제한도 같이 지움", assertSucceeds((async () => {
  const d = db("P3"), b = writeBatch(d);
  b.set(doc(d, "numbers", "700003"), { retired: true });
  b.delete(doc(d, "handles", "임시닉네임#700003"));
  b.delete(doc(d, "limits", "P3"));
  b.delete(limitAt(d, "P3"));
  b.delete(doc(d, "profiles", "P3"));
  b.delete(doc(d, "users", "P3"));
  await b.commit();
})()));
await owner((d) => setDoc(limitAt(d, "GONE9"), { rename: false, why: 1, from: Timestamp.now(), days: 30 })); // 옛 판 앱으로 계정을 지우면 제한이 남는다
await check("지운 계정이 남긴 제한 정리", (async () => { await assertFails(deleteDoc(limitAt(db("ADM"), "GONE9"))); await assertSucceeds(logged("ADM", "clean", "", (b, d) => b.delete(limitAt(d, "GONE9")))); })());

// 계정 지우기: 번호는 프로필을 같이 지울 때만 거둔다('안 씀'으로 남김). 닉네임이 든 열쇠는 지운다
await check("프로필 두고 내 번호 거두기 막음", assertFails(setDoc(doc(db("A"), "numbers", "482193"), { retired: true })));
await check("남의 번호 거두기 막음", assertFails(setDoc(doc(db("B"), "numbers", "100009"), { retired: true })));
await check("계정 지울 때 번호 거두고 열쇠·하루 요청 수·프로필 지우기", assertSucceeds((async () => {
  const d = db("A"), b = writeBatch(d);
  b.set(doc(d, "numbers", "482193"), { retired: true });
  b.delete(doc(d, "handles", "영표#482193"));
  b.delete(doc(d, "limits", "A"));
  b.delete(doc(d, "profiles", "A"));
  await b.commit();
})()));
await check("지운 계정: 번호는 '안 씀', 열쇠는 없음", (async () => {
  const n = await getDoc(doc(db("ADM"), "numbers", "482193"));
  if (!n.exists() || n.data().uid || n.data().retired !== true) throw new Error("거둔 번호");
  if ((await getDoc(doc(db("B"), "handles", "영표#482193"))).exists()) throw new Error("열쇠 남음");
})());
await check("거둔 번호 남이 받기 막음", assertFails(claim("D", "도둑", "482193")));
await check("예전 열쇠 있는 사람 지우기(예전 열쇠도 지움)", assertSucceeds((async () => {
  const d = db("E"), b = writeBatch(d);
  b.set(doc(d, "numbers", "555555"), { retired: true });
  b.delete(doc(d, "handles", "새이름#555555"));
  b.delete(doc(d, "handles", "새이름#0777"));
  b.delete(doc(d, "profiles", "E"));
  await b.commit();
  if ((await getDoc(doc(db("B"), "handles", "새이름#0777"))).exists()) throw new Error("예전 열쇠 남음");
})()));
await check("옛 판 앱의 계정 지우기(번호 받기 전)", assertSucceeds((async () => {
  await legacy("H", "지울사람", "0042");
  const d = db("H"), b = writeBatch(d);
  b.delete(doc(d, "handles", "지울사람#0042"));
  b.delete(doc(d, "profiles", "H"));
  await b.commit();
})()));
await check("옛 판 앱의 계정 지우기(번호 받은 뒤)", assertSucceeds((async () => { // 옛 앱은 '닉네임#번호' 열쇠와 프로필만 지운다
  const d = db("R"), b = writeBatch(d);
  b.delete(doc(d, "handles", "고칠사람#600000"));
  b.delete(doc(d, "profiles", "R"));
  await b.commit();
})()));
// ---------- 의견 보내기(update176): 로그인 없이 의견 하나와 한 시간 칸(feedbackLimit/all)을 같이 쓴다. 읽기, 고치기, 지우기는 아무도(서비스 계정만)
const fb = (id, over = {}) => ({ kind: "bug", title: "[버그] 시간표가 안 보여요", what: "내 시간표 탭이 비어 있어요", app: "0.12.4 · Android 14 · 앱 · 2026년 2학기", at: serverTimestamp(), ...over });
const sendFb = (d, id, gate, over = {}) => { const b = writeBatch(d); b.set(doc(d, "feedback", id), fb(id, over)); b.set(doc(d, "feedbackLimit", "all"), { ...gate, last: id }); return b.commit(); };
await check("로그인 없이 의견 보내기(새 칸)", assertSucceeds(sendFb(anon, "fb1", { w: serverTimestamp(), k: 1 })));
const gateNow = async () => { let g = null; await owner(async (o) => { g = (await getDoc(doc(o, "feedbackLimit", "all"))).data(); }); return g; };
const g1 = await gateNow();
await check("같은 칸에서 하나 더(로그인한 사람도 uid 없이)", assertSucceeds(sendFb(db("A"), "fb2", { w: g1.w, k: 2 })));
await check("받은 수는 누구나 읽음", assertSucceeds(getDoc(doc(anon, "feedbackLimit", "all"))));
await check("의견 읽기 막음", assertFails(getDoc(doc(anon, "feedback", "fb1"))));
await check("의견 읽기 막음(로그인)", assertFails(getDoc(doc(db("A"), "feedback", "fb1"))));
await check("의견 목록 막음", assertFails(getDocs(collection(anon, "feedback"))));
await check("의견 고치기 막음", assertFails(updateDoc(doc(anon, "feedback", "fb1"), { what: "바꿈" })));
await check("의견 지우기 막음", assertFails(deleteDoc(doc(anon, "feedback", "fb1"))));
await check("칸 없이 의견만 막음", assertFails(setDoc(doc(anon, "feedback", "fb3"), fb("fb3"))));
await check("칸 수를 건너뛰기 막음", assertFails(sendFb(anon, "fb3", { w: g1.w, k: 4 })));
await check("이어지는 칸에서 새 칸 막음", assertFails(sendFb(anon, "fb3", { w: serverTimestamp(), k: 1 })));
await check("있는 의견을 가리키는 칸 막음", assertFails(setDoc(doc(anon, "feedbackLimit", "all"), { w: g1.w, k: 3, last: "fb1" })));
await check("의견 없이 칸만 늘리기 막음", assertFails(setDoc(doc(anon, "feedbackLimit", "all"), { w: g1.w, k: 3, last: "fb3" })));
await check("한 시간 칸에 모르는 칸 막음", assertFails(sendFb(anon, "fb3", { w: g1.w, k: 3, note: "x" })));
await check("모르는 종류 막음", assertFails(sendFb(anon, "fb3", { w: g1.w, k: 3 }, { kind: "praise" })));
await check("빈 내용 막음", assertFails(sendFb(anon, "fb3", { w: g1.w, k: 3 }, { what: "" })));
await check("500자 넘는 내용 막음", assertFails(sendFb(anon, "fb3", { w: g1.w, k: 3 }, { what: "가".repeat(501) })));
await check("60자 넘는 제목 막음", assertFails(sendFb(anon, "fb3", { w: g1.w, k: 3 }, { title: "가".repeat(61) })));
await check("160자 넘는 앱 정보 막음", assertFails(sendFb(anon, "fb3", { w: g1.w, k: 3 }, { app: "가".repeat(161) })));
await check("모르는 칸 막음(uid)", assertFails(sendFb(anon, "fb3", { w: g1.w, k: 3 }, { uid: "A" })));
await check("기기 시각 막음", assertFails(sendFb(anon, "fb3", { w: g1.w, k: 3 }, { at: Timestamp.fromDate(new Date()) })));
await check("500자 내용은 받음(졸업 요건 출처)", assertSucceeds(sendFb(anon, "fb3", { w: g1.w, k: 3 }, { kind: "source", what: "가".repeat(500), title: "" })));
await owner((o) => setDoc(doc(o, "feedbackLimit", "all"), { w: g1.w, k: 30, last: "fb3" }));
await check("한 시간 칸이 차면(30개) 막음", assertFails(sendFb(anon, "fb4", { w: g1.w, k: 31 })));
await owner((o) => setDoc(doc(o, "feedbackLimit", "all"), { w: Timestamp.fromMillis(Date.now() - 61 * 60e3), k: 30, last: "fb3" }));
await check("칸이 지나면 새 칸으로 받음", assertSucceeds(sendFb(anon, "fb4", { w: serverTimestamp(), k: 1 })));
await check("다른 이름의 칸 문서 막음", assertFails((async () => { const b = writeBatch(anon); b.set(doc(anon, "feedback", "fb5"), fb("fb5")); b.set(doc(anon, "feedbackLimit", "x"), { w: serverTimestamp(), k: 1, last: "fb5" }); await b.commit(); })()));

// ---------- 의견 보내기의 이미지(update256): 의견 문서의 imgs 칸과 아직 안 옮긴 수(feedbackLimit/img)를 같이 쓴다. 여기서는 켜는 날(feedbackImagesOpen)을 2020 으로 바꿔 본다
await owner(async (o) => { await setDoc(doc(o, "feedbackLimit", "all"), { w: Timestamp.fromMillis(Date.now() - 61 * 60e3), k: 1, last: "fb4" }); });
let hour = null;
const pic = (n) => Bytes.fromUint8Array(new Uint8Array(n).fill(255));
const sendPic = async (d, id, imgs, k, over = {}, room = {}) => { // 앞의 의견이 연 칸에 이어서
  hour = (await gateNow()) || hour;
  const b = writeBatch(d), old = Date.now() - hour.w.toMillis() > 3600e3;
  b.set(doc(d, "feedbackLimit", "all"), old ? { w: serverTimestamp(), k: 1, last: id } : { w: hour.w, k: hour.k + 1, last: id });
  if (k !== null) b.set(doc(d, "feedbackLimit", "img"), { k, last: id, ...room });
  b.set(doc(d, "feedback", id), fb(id, { ...(imgs ? { imgs } : {}), ...over }));
  return b.commit();
};
await check("로그인 없이 이미지 세 장까지(한 장 200,000바이트)", assertSucceeds(sendPic(anon, "im1", [pic(200000), pic(200000), pic(200000)], 1)));
await check("기능 제안에도, 이어서 하나 더", assertSucceeds(sendPic(anon, "im2", [pic(10)], 2, { kind: "idea" })));
await check("이미지 의견의 수는 누구나 읽음", assertSucceeds(getDoc(doc(anon, "feedbackLimit", "img"))));
await check("이미지가 든 의견 읽기 막음", assertFails(getDoc(doc(anon, "feedback", "im1"))));
await check("네 장 막음", assertFails(sendPic(anon, "im3", [pic(1), pic(1), pic(1), pic(1)], 3)));
await check("빈 목록 막음", assertFails(sendPic(anon, "im3", [], 3)));
await check("200,000바이트 넘는 장 막음(차례마다)", (async () => { for (const at of [0, 1, 2]) await assertFails(sendPic(anon, "im3", [0, 1, 2].map((i) => pic(i === at ? 200001 : 9)), 3)); })());
await check("빈 장, 바이트가 아닌 장 막음", (async () => { for (const x of [pic(0), "글", 7, { a: pic(1) }]) await assertFails(sendPic(anon, "im3", [pic(1), x], 3)); })());
await check("목록이 아닌 이미지 막음", (async () => { for (const x of [pic(9), "글", { 0: pic(1) }]) await assertFails(sendPic(anon, "im3", x, 3)); })());
await check("출처 알려 주기에는 이미지 막음", assertFails(sendPic(anon, "im3", [pic(9)], 3, { kind: "source" })));
await check("이미지 의견의 수 없이 보내기 막음", assertFails(sendPic(anon, "im3", [pic(9)], null)));
await check("이미지 의견의 수를 건너뛰거나 되돌리기 막음", (async () => { for (const k of [1, 2, 4, "3", 2.5]) await assertFails(sendPic(anon, "im3", [pic(9)], k)); })());
await check("이미지 의견의 수에 모르는 칸 막음", assertFails(sendPic(anon, "im3", [pic(9)], 3, {}, { uid: "A" })));
await check("이미지가 없는 의견으로 수를 늘리기 막음", assertFails(sendPic(anon, "im3", null, 3)));
await check("있는 의견을 가리키며 수를 늘리기 막음", assertFails(setDoc(doc(anon, "feedbackLimit", "img"), { k: 3, last: "im1" })));
await check("이미지 의견의 수 지우기 막음", assertFails(deleteDoc(doc(anon, "feedbackLimit", "img"))));
await check("이미지가 없는 의견은 그대로 받음", assertSucceeds(sendPic(anon, "tx1", null, null)));
await owner((o) => setDoc(doc(o, "feedbackLimit", "img"), { k: 9, last: "im2" }));
await check("열 개째까지 받음", assertSucceeds(sendPic(anon, "im3", [pic(9)], 10)));
await check("안 옮긴 것이 열 개면 이미지는 막고 글은 받음", (async () => { await assertFails(sendPic(anon, "im4", [pic(9)], 11)); await assertFails(sendPic(anon, "im4", [pic(9)], 1)); await assertSucceeds(sendPic(anon, "tx2", null, null)); })());
await owner((o) => deleteDoc(doc(o, "feedbackLimit", "img")));
await check("다 옮기면(수를 지우면) 1부터 다시 받음", (async () => { await assertFails(sendPic(anon, "im4", [pic(9)], 11)); await assertSucceeds(sendPic(db("A"), "im4", [pic(9)], 1)); })());

// 친구 초대 링크(update278): 링크를 만든 사람이 미리 수락한 것이라, 링크로 온 사람은 만든 사람이 다시 수락하지 않아도 친구가 된다(이용약관 제7조①).
// 살아 있는 링크의 한 자리를 같은 쓰기에서 쓸 때만이고, 기한(7일), 자리(10명), 차단, 정지는 규칙이 막는다(법무 12/27)
const CODE = (c) => c.repeat(16);
const linkAt = (d, code) => doc(d, "invites", code), toLink = (d, uid) => doc(d, "inviteOf", uid);
const ago = (days, sec = 0) => Timestamp.fromMillis(Date.now() - days * 86400e3 - sec * 1e3);
const openLink = (uid, code, { over = {}, points = code, old = null, by = uid } = {}) => { // account.js openInvite. old: 같이 지우는 옛 링크
  const d = db(by), b = writeBatch(d);
  b.set(linkAt(d, code), { uid, created: serverTimestamp(), left: 10, ...over });
  if (points) b.set(toLink(d, uid), { code: points });
  if (old) b.delete(linkAt(d, old));
  return b.commit();
};
const joinBy = (who, code, left, { to = "L1", over = {}, asked = false, seat = left - 1, point = true, more = {} } = {}) => { // account.js join. left: 지금 남은 자리, asked: 먼저 보내 둔 요청이 있다
  const d = db(who), b = writeBatch(d), ref = doc(d, "requests", `${who}_${to}`);
  if (asked) b.update(ref, { state: "accepted", link: true, updated: serverTimestamp(), ...over });
  else b.set(ref, { from: who, to, state: "accepted", link: true, created: serverTimestamp(), updated: serverTimestamp(), ...over });
  if (seat === 0) { b.delete(linkAt(d, code)); if (point) b.delete(toLink(d, to)); } else if (seat !== null) b.update(linkAt(d, code), { left: seat, ...more });
  return b.commit();
};
const linkNow = (uid, code, over = {}) => owner(async (d) => { await setDoc(linkAt(d, code), { uid, created: serverTimestamp(), left: 10, ...over }); await setDoc(toLink(d, uid), { code }); });
const dropReq = (...ids) => owner(async (d) => { for (const id of ids) await deleteDoc(doc(d, "requests", id)); });
await owner(async (d) => { for (const [uid, n] of [["L1", "710001"], ["L2", "710002"], ["L3", "710003"], ["L4", "710004"], ["L5", "710005"]]) await setDoc(doc(d, "profiles", uid), { nick: "초대" + n[5], tag: n, handle: `초대${n[5]}#${n}`, showSchool: true, school: false }); });
await owner((d) => setDoc(doc(d, "shared", "L1", "terms", "2026-2"), { sem: "2026-2", items: [] }));
await check("초대 링크 만들기 막음: 남의 이름, 가리키는 문서 없이, 다른 링크를 가리키며", (async () => {
  await assertFails(openLink("L1", CODE("a"), { by: "L2" }));
  await assertFails(openLink("L1", CODE("a"), { points: null }));
  await assertFails(openLink("L1", CODE("a"), { points: CODE("b") }));
  await assertFails(setDoc(toLink(db("L1"), "L1"), { code: CODE("a") }));
  const d = db("L1"), b = writeBatch(d); // 가리키는 문서에 모르는 칸
  b.set(linkAt(d, CODE("a")), { uid: "L1", created: serverTimestamp(), left: 10 });
  b.set(toLink(d, "L1"), { code: CODE("a"), memo: "글" });
  await assertFails(b.commit());
})());
await check("초대 링크 만들기 막음: 기기 시각, 다른 사람 수, 모르는 칸", (async () => {
  for (const over of [{ created: ago(-1) }, { created: Timestamp.fromMillis(Date.now()) }, { left: 11 }, { left: 1 }, { left: "10" }, { memo: "글" }]) await assertFails(openLink("L1", CODE("a"), { over }));
})());
await check("초대 링크 만들기 막음: 맞히기 쉬운 값", (async () => { for (const code of ["a", "a".repeat(15), "a".repeat(17), "a".repeat(15) + "-", "가".repeat(16)]) await assertFails(openLink("L1", code)); })());
await check("닉네임 없는 계정은 초대 링크를 못 만듦", assertFails(openLink("NOPROFILE", CODE("a"))));
await check("초대 링크 만들기", assertSucceeds(openLink("L1", CODE("a"))));
await check("링크를 받은 사람은 그 링크를 읽고, 로그인하지 않으면 못 읽음", (async () => { await assertSucceeds(getDoc(linkAt(db("L2"), CODE("a")))); await assertFails(getDoc(linkAt(anon, CODE("a")))); })());
await check("초대 링크의 목록은 내 것만", (async () => {
  await assertSucceeds(getDocs(query(collection(db("L1"), "invites"), where("uid", "==", "L1"))));
  await assertFails(getDocs(query(collection(db("L2"), "invites"), where("uid", "==", "L1"))));
  await assertFails(getDocs(collection(db("L2"), "invites")));
})());
await check("어느 링크인지 가리키는 문서는 본인만 읽음", (async () => { await assertSucceeds(getDoc(toLink(db("L1"), "L1"))); await assertFails(getDoc(toLink(db("L2"), "L1"))); })());
await check("초대 링크로 바로 친구 막음: 자리를 안 쓰거나 둘 쓰거나 늘리며", (async () => { for (const seat of [null, 8, 10, 11, 0]) await assertFails(joinBy("L2", CODE("a"), 10, { seat })); })());
await check("친구가 되면서 링크의 다른 칸 고치기 막음(기한 늘리기, 제 것으로 만들기)", (async () => {
  for (const more of [{ created: serverTimestamp() }, { uid: "L2" }, { memo: "글" }]) await assertFails(joinBy("L2", CODE("a"), 10, { more }));
})());
await check("초대 링크로 바로 친구 막음: 링크 표시가 없거나 거짓이거나 아직 수락 전으로", (async () => {
  for (const over of [{ link: false }, { link: "a" }, { state: "pending" }, { created: Timestamp.fromMillis(Date.now()) }, { memo: "글" }]) await assertFails(joinBy("L2", CODE("a"), 10, { over }));
  const d = db("L2"), b = writeBatch(d);
  b.set(doc(d, "requests", "L2_L1"), { from: "L2", to: "L1", state: "accepted", created: serverTimestamp(), updated: serverTimestamp() });
  b.update(linkAt(d, CODE("a")), { left: 9 });
  await assertFails(b.commit());
})());
await check("친구가 되지 않고 자리만 쓰기 막음", (async () => { await assertFails(updateDoc(linkAt(db("L2"), CODE("a")), { left: 9 })); await assertFails(deleteDoc(linkAt(db("L2"), CODE("a")))); })());
await check("다른 사람의 링크로 친구 막음", (async () => {
  await assertSucceeds(openLink("L5", CODE("e")));
  await assertFails(joinBy("L2", CODE("e"), 10)); // L5 의 링크로 L1 과
  const d = db("L1"), b = writeBatch(d); // L5 의 링크를 제 링크인 것처럼
  b.set(toLink(d, "L1"), { code: CODE("e") });
  b.delete(linkAt(d, CODE("a")));
  await assertFails(b.commit());
})());
await check("초대 링크로 바로 친구", assertSucceeds(joinBy("L2", CODE("a"), 10)));
await check("바로 서로 시간표를 읽음", (async () => { await assertSucceeds(getDocs(collection(db("L2"), "shared", "L1", "terms"))); await assertSucceeds(getDocs(collection(db("L1"), "shared", "L2", "terms"))); })());
await check("이미 친구면 자리를 또 못 씀", (async () => { await assertFails(joinBy("L2", CODE("a"), 9)); await assertFails(joinBy("L2", CODE("a"), 9, { asked: true })); await assertFails(updateDoc(linkAt(db("L2"), CODE("a")), { left: 8 })); })());
await check("켤 때 묻는 것: 받은 요청이거나 링크로 온 사람(본인 것만)", (async () => {
  const news = (who) => getDocs(query(collection(db(who), "requests"), and(where("to", "==", "L1"), or(where("state", "==", "pending"), where("link", "==", true)))));
  await assertSucceeds(send("L3", "L1"));
  const got = (await news("L1")).docs.map((x) => x.id).sort().join();
  if (got !== "L2_L1,L3_L1") throw new Error(got);
  await assertFails(news("L2"));
})());
await check("온 사람 표시는 링크를 만든 사람만 떼고 다시 붙이지 못함", (async () => {
  await assertFails(updateDoc(doc(db("L2"), "requests", "L2_L1"), { link: deleteField() }));
  await assertFails(updateDoc(doc(db("L1"), "requests", "L2_L1"), { link: false }));
  await assertFails(updateDoc(doc(db("L1"), "requests", "L2_L1"), { link: deleteField(), state: "pending" }));
  await assertFails(updateDoc(doc(db("L1"), "requests", "L2_L1"), { link: deleteField(), updated: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(db("L1"), "requests", "L2_L1"), { link: deleteField() }));
  for (const who of ["L1", "L2"]) await assertFails(updateDoc(doc(db(who), "requests", "L2_L1"), { link: true }));
})());
await check("먼저 보내 둔 요청은 링크로 다시 오면 바로 친구", (async () => {
  await assertFails(joinBy("L3", CODE("a"), 9, { asked: true, seat: null }));
  await assertFails(joinBy("L3", CODE("a"), 9, { asked: true, over: { created: serverTimestamp() } }));
  await assertFails(joinBy("L3", CODE("a"), 9, { asked: true, over: { updated: Timestamp.fromMillis(Date.now()) } }));
  await assertFails(updateDoc(doc(db("L1"), "requests", "L3_L1"), { state: "accepted", link: true, updated: serverTimestamp() }));
  await assertSucceeds(joinBy("L3", CODE("a"), 9, { asked: true }));
})());
await check("상대가 먼저 보낸 요청이 있으면 링크를 쓰지 않고 그걸 수락", (async () => {
  await assertSucceeds(send("L1", "L4"));
  await assertFails(joinBy("L4", CODE("a"), 8));
  await assertSucceeds(updateDoc(doc(db("L4"), "requests", "L1_L4"), { state: "accepted", updated: serverTimestamp() }));
  await dropReq("L1_L4");
})());
await check("막힌 사람은 링크로도 막음", (async () => {
  await assertSucceeds(setDoc(doc(db("L1"), "blocks", "L1", "list", "L4"), { at: serverTimestamp() }));
  await assertFails(joinBy("L4", CODE("a"), 8));
  await owner((d) => setDoc(doc(d, "requests", "L4_L1"), { from: "L4", to: "L1", state: "pending", created: serverTimestamp(), updated: serverTimestamp() }));
  await assertFails(joinBy("L4", CODE("a"), 8, { asked: true }));
  await dropReq("L4_L1");
  await assertSucceeds(deleteDoc(doc(db("L1"), "blocks", "L1", "list", "L4")));
})());
await check("어느 쪽이 정지돼도 링크로 친구가 못 되고, 정지된 동안에는 링크를 못 만듦(update216)", (async () => {
  for (const who of ["L1", "L4"]) {
    await owner((d) => setDoc(limitAt(d, who), { rename: false, why: 2, from: serverTimestamp(), days: 7 }));
    await assertFails(joinBy("L4", CODE("a"), 8));
    await owner((d) => setDoc(doc(d, "requests", "L4_L1"), { from: "L4", to: "L1", state: "pending", created: serverTimestamp(), updated: serverTimestamp() }));
    await assertFails(joinBy("L4", CODE("a"), 8, { asked: true })); // 정지되기 전에 보내 둔 요청으로도
    await dropReq("L4_L1");
    if (who === "L1") await assertFails(openLink("L1", CODE("a")));
    await owner((d) => setDoc(limitAt(d, who), { rename: false, why: 2, from: ago(7, 60), days: 7 }));
  }
  await assertSucceeds(joinBy("L4", CODE("a"), 8));
  await owner(async (d) => { for (const who of ["L1", "L4"]) await deleteDoc(limitAt(d, who)); });
  await dropReq("L4_L1");
})());
await check("기한 안에 다시 누르면 같은 링크가 다시 10명", (async () => {
  await linkNow("L1", CODE("a"), { created: ago(7, -60), left: 3 });
  await assertSucceeds(openLink("L1", CODE("a"), { points: null }));
  const s = (await getDoc(linkAt(db("L1"), CODE("a")))).data();
  if (s.left !== 10 || Date.now() - s.created.toMillis() > 60e3) throw new Error(JSON.stringify(s));
})());
await check("7일이 지나기 바로 전까지 친구가 되고, 지나면 막음", (async () => {
  await linkNow("L1", CODE("a"), { created: ago(7, -60) });
  await assertSucceeds(joinBy("L4", CODE("a"), 10));
  await dropReq("L4_L1");
  await linkNow("L1", CODE("a"), { created: ago(7, 60) });
  await assertFails(joinBy("L4", CODE("a"), 10));
})());
await check("기한이 지난 링크는 되살리지 못하고, 옛 링크를 지우며 새 값으로만(법무 12/27)", (async () => {
  await assertFails(openLink("L1", CODE("a")));
  await assertFails(openLink("L1", CODE("b")));
  await assertSucceeds(openLink("L1", CODE("b"), { old: CODE("a") }));
  if ((await getDoc(linkAt(db("L4"), CODE("a")))).exists()) throw new Error("옛 링크 남음");
})());
await check("남의 링크 지우기 막음", (async () => {
  const both = (who, more = () => {}) => { const d = db(who), b = writeBatch(d); b.delete(linkAt(d, CODE("b"))); b.delete(toLink(d, "L1")); more(b, d); return b.commit(); };
  await assertFails(both("L4"));
  await assertFails(deleteDoc(toLink(db("L4"), "L1")));
  await linkNow("L1", CODE("b"), { left: 1 });
  await assertFails(both("L4"));
  await assertFails(both("L4", (b, d) => b.set(doc(d, "requests", "L4_L1"), { from: "L4", to: "L1", state: "pending", created: serverTimestamp(), updated: serverTimestamp() })));
})());
await check("마지막 자리로 친구가 되면 링크가 없어짐", (async () => {
  await assertFails(joinBy("L4", CODE("b"), 1, { point: false }));
  await assertFails(joinBy("L4", CODE("b"), 1, { seat: null }));
  await assertSucceeds(joinBy("L4", CODE("b"), 1));
  await owner(async (d) => { for (const ref of [linkAt(d, CODE("b")), toLink(d, "L1")]) if ((await getDoc(ref)).exists()) throw new Error("남음 " + ref.path); });
  await dropReq("L4_L1");
  await assertFails(setDoc(doc(db("L4"), "requests", "L4_L1"), { from: "L4", to: "L1", state: "accepted", link: true, created: serverTimestamp(), updated: serverTimestamp() }));
  await assertSucceeds(send("L4", "L1"));
})());
await check("만든 사람은 링크를 언제든 거둠(두 문서를 같이)", (async () => {
  await assertSucceeds(openLink("L1", CODE("c")));
  await assertFails(deleteDoc(linkAt(db("L1"), CODE("c"))));
  await assertFails(deleteDoc(toLink(db("L1"), "L1")));
  const d = db("L1"), b = writeBatch(d);
  b.delete(linkAt(d, CODE("c"))); b.delete(toLink(d, "L1"));
  await assertSucceeds(b.commit());
  await assertFails(setDoc(doc(db("L5"), "requests", "L5_L1"), { from: "L5", to: "L1", state: "accepted", link: true, created: serverTimestamp(), updated: serverTimestamp() }));
})());
// 기한이 지난 링크는 관리자가 지운다(admin-core.js cleanInvites, 법무 12/27): 앱을 다시 켜지 않는 사람의 것과, 링크를 모르는 옛 판 앱으로 계정을 지운 사람의 것이 남는다.
// 살아 있는 링크는 관리자도 목록으로 못 본다: 값을 알면 그 사람의 친구가 되어 시간표를 볼 수 있다. 한 묶음에 넷까지(LINK_STEP): 하나마다 규칙이 문서 셋을 본다
const PAST = [["p", ago(8)], ["q", ago(7, 60)], ["r", ago(30)], ["s", ago(400)]].map(([c, created], i) => [CODE(c), `PAST${i}`, created]);
const linksBefore = (who, days, sec = 0) => getDocs(query(collection(db(who), "invites"), where("created", "<", ago(days, sec)), limit(4)));
const clearLinks = (who, links, act = "links", put = (b, d, code, uid) => { b.delete(linkAt(d, code)); b.delete(toLink(d, uid)); }) => logged(who, act, "", (b, d) => { for (const [code, uid] of links) put(b, d, code, uid); });
for (const [code, uid, created] of PAST) await linkNow(uid, code, { created });
await linkNow("L1", CODE("t"), { created: ago(7, -60) });
await check("기한이 지난 초대 링크의 목록은 열린 관리자만", (async () => {
  const got = (await linksBefore("ADM", 7, 30)).docs.map((x) => x.id).sort().join();
  if (got !== PAST.map(([code]) => code).join()) throw new Error(got);
  await assertFails(linksBefore("L5", 7, 30));
  await assertFails(linksBefore("AD2", 7, 30)); // 잠긴 관리자
})());
await check("살아 있는 초대 링크는 관리자도 목록으로 못 봄", (async () => {
  const all = collection(db("ADM"), "invites");
  await assertFails(linksBefore("ADM", 7, -30)); // 산 것이 섞일 수 있는 범위
  for (const cons of [[], [where("uid", "==", "L1")], [where("created", ">", ago(30))]]) await assertFails(getDocs(query(all, ...cons)));
})());
await check("초대 링크 정리 막음: 살아 있는 것, 기록 없이, 다른 일의 기록으로, 한쪽만, 관리자가 아니거나 잠긴 관리자", (async () => {
  const one = PAST.slice(0, 1), d = db("ADM"), b = writeBatch(d);
  await assertFails(clearLinks("ADM", [[CODE("t"), "L1"]]));
  b.delete(linkAt(d, one[0][0])); b.delete(toLink(d, one[0][1]));
  await assertFails(b.commit());
  await assertFails(clearLinks("ADM", one, "clean"));
  await assertFails(clearLinks("ADM", one, "links", (b, d, code) => b.delete(linkAt(d, code))));
  await assertFails(clearLinks("ADM", one, "links", (b, d, code, uid) => b.delete(toLink(d, uid))));
  for (const who of ["L5", "AD2"]) await assertFails(clearLinks(who, one));
})());
await check("관리자가 기한이 지난 초대 링크를 한 번에 넷 정리", (async () => {
  await assertSucceeds(clearLinks("ADM", PAST));
  await owner(async (d) => { for (const ref of PAST.flatMap(([code, uid]) => [linkAt(d, code), toLink(d, uid)])) if ((await getDoc(ref)).exists()) throw new Error("남음 " + ref.path); });
  if (!(await getDoc(linkAt(db("L1"), CODE("t")))).exists()) throw new Error("산 링크가 없어짐");
})());

await env.cleanup();
process.stdout.write(JSON.stringify(results));
process.exitCode = results.every(([, r]) => r === "ok") ? 0 : 1;
