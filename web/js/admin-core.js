// TT Wizard 관리자 화면의 서버 일(웹만). 화면은 admin.js, 로그인과 Firestore 는 account.js 의 것을 같이 쓴다(firestore()).
// 스토어 앱 묶음에는 넣지 않는다(scripts/build_app.py. 사용자 11/18 '앱에까지 넣으면 앱이 나 하나 때문에 무거워질테니 웹에서만').
// 사용자 11/18: '웹에서 내 구글계정으로 로그인한 상황이면 개발자 화면으로 진입하는 버튼을 띄우고, 비밀번호를 입력했을 때만 진입할 수 있도록 …
// 나중에 관리자를 추가할 수 있도록 … 보안을 아주 빡세게 잡아서 앱을 뜯어본다거나 웹을 뜯어보는 방식으로는 절대 알 수 없도록'.
//
// 어떻게 지키나(서버 규칙 firebase/firestore.rules 가 모두 본다. 이 파일을 고쳐 돌려도 서버는 속지 않는다)
//   1. 관리자 문서 admins/{uid}: 콘솔에서 만든 사람(주인)과 주인이 더한 사람만. 남은 누가 관리자인지 못 읽는다.
//   2. 비밀번호: 그 사람 기기에서 PBKDF2-SHA256(21만 번, 소금은 uid)로 섞은 값 h 만 adminKeys/{uid} 에 둔다. 이 문서는 아무 앱도 못 읽는다(규칙 안에서만 읽힌다).
//      비밀번호도 h 도 코드·저장소·앱 어디에도 없다.
//   3. 잠금 풀기: 끝나는 때 until(지금부터 SESSION_MINUTES 분)과 차례 n 으로 sha256(h|until|n) 을 만들어 adminSessions/{uid} 에 쓰면, 규칙이 같은 셈으로 맞춰 본다.
//      until 은 60분 안이어야 하고 n 은 하나씩만 올라서, 지난 증명을 다시 보내도 열리지 않는다. 관리자 일은 모두 이 시간 안에만 된다.
//   4. 넣어 보기(update143 보안 점검: 무차별 대입 막기): 틀린 잠금 풀기는 아무것도 남기지 않아서, 풀기 전에 넣어 본 값 sha256(h|차례)를 adminTries/{uid} 에
//      먼저 남긴다. 규칙은 맞든 틀리든 받되(맞는지 알려 주지 않는다) 한 시간에 TRIES_PER_HOUR 번까지만 받고, 잠금 풀기는 2분 안에 남긴 값이 맞을 때만 된다.
//      그래서 관리자 구글 계정을 가진 사람도 한 시간에 열 번 넘게 넣어 보지 못한다. 그래도 비밀번호는 길게 정한다(MIN_PASSWORD 자 이상, 문장처럼).
//   5. 관리자 기록(update195, 법무 12/15): 한 일을 adminLog 에 남긴다. 누가(uid), 언제(서버 시각), 어느 기기(브라우저와 운영체제 이름), 무엇을, 누구 것(계정 번호), 몇 사람이나 몇 건.
//      닉네임과 신고 글은 적지 않는다. 바꾸는 일은 같은 쓰기에 기록이 들어 있을 때만 규칙이 받고, 목록을 보는 일은 여기서 기록을 먼저 남긴 뒤에 읽는다(남기지 못하면 읽지 않는다).
//      아무도 고치거나 지우지 못하고, 1년이 지나면 콘솔에서 지운다(처리방침 제4조).
//
//   state()                        → { role: 'owner'|'admin'|null, key: 'set'|'none', until: ISO|null }   관리자인가·비밀번호를 정했나·언제까지 열려 있나
//   setPassword(pw)                → { until }   처음 한 번(비밀번호가 없을 때). 정하면 바로 연다. 짧으면 SHORT, 관리자가 아니거나 이미 정했으면 NOT_ALLOWED
//   unlock(pw)                     → { until }   SESSION_MINUTES 분 동안 연다. 틀리면 WRONG_PASSWORD(기기 시계가 많이 틀려도 같다),
//                                  한 시간에 TRIES_PER_HOUR 번을 넘으면 TOO_MANY({ retry: 다시 넣을 수 있는 때 ISO })
//   lock()                         바로 잠근다(로그아웃할 때 account.signOut 도 잠근다). 잠근 뒤 연결을 한 번 끊었다 잇는다(reconnect)
//   reconnect()                    열린 시간이 끝났을 때 관리자 화면이 부른다
//   changePassword(pw)             열려 있을 때 내 비밀번호를 바꾼다(지금 열린 시간은 그대로). 잠겼으면 LOCKED
//   retag(text, tag)               → { nick, tag, from }   번호 바꿔 주기(닉네임#번호·번호만·옛 닉네임#네 자리). BAD_HANDLE·BAD_TAG·NOT_FOUND·TAKEN·LOCKED
//   reports({ all }?)              → [{ id, reporter, target, handle, reason, note, state, created, closed }]   닉네임 신고(새것 먼저, 처음엔 처리 안 한 것만)
//   reportsOf(uid, tag)            → 같은 꼴   그 사람이 받은 신고(끝낸 것까지). 기록에는 그 사람 번호를 남긴다
//   closeReport(id)                처리 표시
//   members({ after }?)            → { rows: [{ uid, nick, tag, school, limit }], total, next }   회원 명단(닉네임을 정한 계정만, 닉네임 차례로 MEMBERS_PAGE 명씩). 더 있으면 next 를
//                                  다음 after 로 준다. MEMBERS_FROM(처리방침 12/24 판 시행일) 전에는 NOT_YET. limit 은 그 사람의 이용 제한(아래), 없으면 null
//   findMembers(글)                → { rows, more }   닉네임이나 번호의 앞부분으로 찾기(명단을 덜 불러왔을 때만). more: FIND_MAX 명을 채워 더 있을 수 있다. 찾은 글은 기록에 없다
//   member(uid)                    → 명단의 줄 하나   신고 줄에서 그 회원을 고를 때. 번호가 바뀌었어도 찾는다. 계정을 지웠으면 null
//   restrict(uid, { rename, days, why })  → { nick, tag, limit }   이용 제한(update216, RESTRICT_FROM 부터. 그 전에는 NOT_YET). rename: 닉네임을 임시 닉네임으로 바꾼다, days: 이용 정지 7일이나 30일(0이면 안 함).
//                                  둘 가운데 하나는 있어야 하고 같이 할 수도 있다. why: 이용약관 제6조의 호 1~6(BAD_REASON). 정지된 사람을 임시 닉네임으로만 바꾸면 정지는 그대로 간다.
//                                  limit: { rename, hold, why, from, until, days }. rename 은 지금 임시 닉네임인가, hold 는 지금 정지된 동안인가. 둘 다 아니면 끝난 제한이다
//                                  NOT_FOUND(닉네임이 없는 계정)·ALREADY(이미 임시 닉네임)·NEED_NUMBER(옛 네 자리 번호. 번호부터 바꿔 준다)
//   free(uid)                      제한을 풀고 그 사람의 제한 문서를 지운다(끝난 제한도. 법무 12/17). 바뀐 닉네임은 본인이 다시 정한다. 제한이 없으면 NOT_FOUND
//   logs({ after }?)               → { rows: [{ id, at, act, who, n, why, device, by, me }], next }   관리자 기록(새것 먼저, LOGS_PAGE 줄씩). 주인만. by 는 '닉네임#번호'(없으면 빈 글)
//   chores(첫 쪽)                  → { old, due }   주인만. 콘솔에서 지울 기록(1년이 지난 것)의 수와, 지운 계정이 남긴 것을 찾은 지 FIND_DAYS 일이 넘었나. 첫 쪽은 logs() 의 답
//   feedbackUse()                  → { n, max }   의견 보내기가 이번 한 시간에 받은 수와 한도(수만 있고 글은 없다)
//   feedbackOpen()                 → { rows, open, more, at } | { rows: null }   주인만. 열린 의견의 수와 새것의 번호, 종류, 연 때(update227, 아직 안 적혔으면 rows: null)
//   orphans()                      → { numbers, handles, limits }   지운 계정이 남긴 번호·찾는 열쇠·이용 제한(그 uid 의 프로필이 없는 것)
//   cleanOrphans(found)            → { numbers, handles, limits }(정리한 수)   번호는 '안 씀', 열쇠와 이용 제한은 지운다
//   cleanInvites()                 → 지운 수   기한이 지난 친구 초대 링크를 지운다(update278). 화면을 열 때 저절로 부른다. 없으면 기록도 남지 않는다
//   admins()                       → [{ uid, role, nick, tag, added, me }]   주인만. 주인 먼저
//   addAdmin('닉네임#번호')         → { uid, nick, tag }   주인만. 그 사람은 처음 들어올 때 자기 비밀번호를 정한다. BAD_HANDLE·NOT_FOUND·SELF·ALREADY
//   removeAdmin(uid)               주인만, 나는 못 뺀다. 그 사람의 비밀번호·열린 시간도 같이 지운다
//   resetPassword(uid)             주인만. 그 사람 비밀번호를 처음으로(다음에 들어올 때 새로 정한다)
// 잠겼거나(시간이 지났거나) 그 일을 할 수 없는 계정이면 LOCKED
// 시험(tests/rules_test.mjs, account_e2e.mjs)은 에뮬레이터의 지어낸 계정으로만 돌린다. 실제 명단은 주인만 연다(법무 12/15: 다른 곳에서 열면 회원 정보가 밖으로 나간다)

import { firestore, readDoc, readDocs, limitsOn, TEMP_NICK, RESTRICT_WHY, FEEDBACK_HOURLY, INVITE } from "./account.js";
import { memberKey } from "./admin-status.js";
import { rowsOf } from "./admin-feedback.js"; // 열린 의견 목록의 꼴(update227)
import { parseHandle, handleKey, isNumber } from "./sync.js";
export { limitsOn, TEMP_NICK, RESTRICT_WHY }; // 관리자 화면의 이용 제한 카드가 쓴다

export const SESSION_MINUTES = 30;
export const MIN_PASSWORD = 10;
export const TRIES_PER_HOUR = 10; // 서버 규칙(adminTries)과 같다
export const MEMBERS_FROM = "2026-12-24"; // 회원 명단을 여는 날(한국 날짜, 처리방침 12/24 판 시행일). 서버 규칙 membersOpen 과 같은 날
export const MEMBERS_PAGE = 50;
export const FIND_MAX = 20;
export const LOGS_PAGE = 50;
export const HOLD_DAYS = [7, 30]; // 이용 정지의 날수. 서버 규칙과 같다
const FIND_DAYS = 5, LOG_DAYS = 365; // 지운 계정이 남긴 것을 찾아 지우는 날 수(법무 11/17), 기록을 두는 날 수(처리방침 제4조)
const CLEAN_STEP = 6; // 한 번에 정리하는 문서 수: 규칙은 쓰기 묶음 하나에서 다른 문서를 20개까지만 볼 수 있고, 하나 정리할 때마다 둘(adminLast, 그 계정의 프로필)을 본다
const LINK_STEP = 4, LINK_TURNS = 25; // 한 번에 지우는 초대 링크 수(하나에 문서 셋을 본다)와, 화면을 한 번 열 때 되풀이하는 수
const ROUNDS = 210000;
const HOUR = 3600000, DAY = 24 * HOUR;

function err(code, extra = {}) {
  const e = new Error(code);
  e.code = code;
  return Object.assign(e, extra);
}
const denied = (e) => err(e && e.code === "permission-denied" ? "LOCKED" : e && ["OFFLINE", "unavailable"].includes(e.code) ? "OFFLINE" : "FAILED", { cause: e }); // OFFLINE 은 readDoc, readDocs 가 준다
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
function subtle() {
  const c = globalThis.crypto;
  if (!c || !c.subtle) throw err("NO_CRYPTO"); // https 가 아닌 곳(웹 개발 서버의 http 등)
  return c.subtle;
}
const isoOf = (t) => (t && typeof t.toDate === "function" ? t.toDate().toISOString() : null);

/** 비밀번호 → h(PBKDF2-SHA256, 21만 번, 소금 'ttw-admin:'+uid, 64자 16진수). 비밀번호 자체는 어디에도 보내거나 두지 않는다 */
async function derive(uid, password) {
  const enc = new TextEncoder();
  const key = await subtle().importKey("raw", enc.encode(String(password)), "PBKDF2", false, ["deriveBits"]);
  return hex(await subtle().deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(`ttw-admin:${uid}`), iterations: ROUNDS }, key, 256));
}
const sha256 = async (text) => hex(await subtle().digest("SHA-256", new TextEncoder().encode(text)));

async function sessionOf(db, F, uid) {
  try {
    const s = await readDoc(F, F.doc(db, "adminSessions", uid));
    return s.exists() ? s.data() : null;
  } catch {
    return null;
  }
}
const untilOf = (s) => (s && s.until && typeof s.until.toMillis === "function" && s.until.toMillis() > Date.now() ? new Date(s.until.toMillis()).toISOString() : null);

// ---------------------------------------------------------------- 관리자 기록(머리말 5)

/** 브라우저와 운영체제 이름만(예: 'Chrome · Windows'). 판 번호나 기기 이름은 적지 않는다. 둘 다 모르면 '기기 모름'(저장한 뒤에는 못 고친다) */
export function deviceName(ua = (globalThis.navigator && globalThis.navigator.userAgent) || "") {
  const pick = (list) => (list.find(([re]) => re.test(ua)) || [null, ""])[1];
  const browser = pick([[/Edg(e|A|iOS)?\//, "Edge"], [/OPR\//, "Opera"], [/Whale\//, "Whale"], [/SamsungBrowser\//, "Samsung Internet"],
    [/Firefox\/|FxiOS\//, "Firefox"], [/Chrome\/|CriOS\//, "Chrome"], [/Safari\//, "Safari"]]); // Edge 와 Whale 의 글에도 Chrome 이, Chrome 의 글에도 Safari 가 있다
  const os = pick([[/Windows/, "Windows"], [/Android/, "Android"], [/iPhone|iPad|iPod/, "iOS"], [/Mac OS X|Macintosh/, "macOS"], [/CrOS/, "ChromeOS"], [/Linux/, "Linux"]]);
  return [browser, os].filter(Boolean).join(" · ") || "기기 모름";
}

/** '닉네임#번호'의 번호만(없거나 꼴이 다르면 빈 글) */
const numberIn = (handle) => (/#([0-9]{4}|[0-9]{6})$/.exec(String(handle || "")) || ["", ""])[1];

/** 기록 하나를 쓰기 묶음 b(writeBatch 나 transaction)에 넣는다. who: 계정 번호(여럿이면 배열)나 'all'. why: 이용 제한의 사유(제한할 때만).
 *  adminLast 에는 같은 내용을 한 번 더 적는다: 규칙이 이 문서 하나만 보고 기록이 같이 남는지 안다(firestore.rules '관리자 기록') */
function note(b, { uid, db, F }, act, who = "", n = 0, why = 0) {
  const ref = F.doc(F.collection(db, "adminLog")), whose = [...new Set([who].flat().filter(Boolean))].join(",");
  b.set(ref, { by: uid, at: F.serverTimestamp(), device: deviceName(), act, who: whose, n, ...(why ? { why } : {}) });
  b.set(F.doc(db, "adminLast", uid), { id: ref.id, at: F.serverTimestamp(), act, who: whose });
}

/** 목록을 읽기 전에 남기는 기록. 남기지 못하면 오류가 나서 읽지 않는다 */
async function noteFirst(ctx, act, who, n) {
  const b = ctx.F.writeBatch(ctx.db);
  note(b, ctx, act, who, n);
  await b.commit();
}
const countOf = async (F, q) => (await F.getCountFromServer(q)).data().count;

// ---------------------------------------------------------------- 잠금

export async function state() {
  const { uid, db, F } = await firestore();
  let a = null;
  try {
    a = await readDoc(F, F.doc(db, "admins", uid));
  } catch (e) {
    if (e && e.code === "OFFLINE") throw e;
  }
  if (!a || !a.exists()) return { role: null, key: "none", until: null };
  let key = "set";
  try {
    key = (await readDoc(F, F.doc(db, "adminKeys", uid))).exists() ? "set" : "none";
  } catch {
    key = "set"; // 정해 둔 비밀번호 문서는 아무도 못 읽는다(없을 때만 '없음'으로 읽힌다)
  }
  const until = untilOf(await sessionOf(db, F, uid));
  return { role: a.data().role === "admin" ? "admin" : "owner", key, until };
}

export async function setPassword(password) {
  if (String(password ?? "").length < MIN_PASSWORD) throw err("SHORT");
  const ctx = await firestore(), { uid, db, F } = ctx;
  let had = true;
  try {
    had = (await readDoc(F, F.doc(db, "adminKeys", uid))).exists();
  } catch {
    had = true; // 정해 둔 비밀번호는 못 읽는다: 이미 있다(바꾸기는 열린 동안 changePassword 로만)
  }
  if (had) throw err("NOT_ALLOWED");
  const h = await derive(uid, password);
  try {
    await setKey(ctx, h);
  } catch (e) {
    throw err(e && e.code === "permission-denied" ? "NOT_ALLOWED" : "FAILED", { cause: e }); // 관리자가 아니거나 이미 정했다
  }
  return unlock(password);
}

function setKey(ctx, h) {
  const { uid, db, F } = ctx, b = F.writeBatch(db);
  b.set(F.doc(db, "adminKeys", uid), { h });
  note(b, ctx, "password");
  return b.commit();
}

/** 넣어 본 값을 먼저 남긴다(규칙 adminTries: 한 시간 칸에 TRIES_PER_HOUR 번까지, 맞는지는 알려 주지 않는다). 넘으면 TOO_MANY */
async function leaveTry(db, F, uid, h) {
  let t = null;
  try {
    const s = await readDoc(F, F.doc(db, "adminTries", uid));
    t = s.exists() ? s.data() : null;
  } catch (e) {
    throw err(e && e.code === "OFFLINE" ? "OFFLINE" : "FAILED", { cause: e });
  }
  const n = ((t && Number.isInteger(t.n) && t.n) || 0) + 1, guess = await sha256(`${h}|${n}`);
  const start = t && t.w && typeof t.w.toMillis === "function" ? t.w.toMillis() : null;
  const retry = start === null ? null : new Date(start + HOUR).toISOString();
  const same = start !== null ? { w: t.w, k: (Number.isInteger(t.k) ? t.k : 0) + 1 } : null, fresh = { w: F.serverTimestamp(), k: 1 };
  const inWindow = start !== null && Date.now() < start + HOUR;
  if (inWindow && same.k > TRIES_PER_HOUR) throw err("TOO_MANY", { retry });
  const write = (win) => {
    const b = F.writeBatch(db);
    b.set(F.doc(db, "adminTries", uid), { n, at: F.serverTimestamp(), guess, ...win });
    note(b, { uid, db, F }, "try");
    return b.commit();
  };
  try {
    await write(inWindow ? same : fresh);
  } catch (e) {
    if (!(e && e.code === "permission-denied")) throw err(e && e.code === "unavailable" ? "OFFLINE" : "FAILED", { cause: e });
    // 기기 시계가 서버와 달라 한 시간 칸을 잘못 골랐을 수 있다: 다른 쪽으로 한 번 더(서버가 다시 본다)
    const other = inWindow ? fresh : same;
    if (!other || other.k > TRIES_PER_HOUR) throw err("TOO_MANY", { retry, cause: e });
    try {
      await write(other);
    } catch (e2) {
      throw err(e2 && e2.code === "permission-denied" ? "TOO_MANY" : "FAILED", { retry, cause: e2 });
    }
  }
}

export async function unlock(password) {
  const ctx = await firestore(), { uid, db, F } = ctx;
  const h = await derive(uid, String(password ?? ""));
  await leaveTry(db, F, uid, h); // 넣어 보기를 먼저 남긴다(틀려도 남아서 한 시간에 열 번까지)
  const s = await sessionOf(db, F, uid), n = ((s && s.n) || 0) + 1;
  const until = Date.now() + SESSION_MINUTES * 60000;
  const proof = await sha256(`${h}|${until}|${n}`);
  try {
    const b = F.writeBatch(db);
    b.set(F.doc(db, "adminSessions", uid), { until: F.Timestamp.fromMillis(until), proof, n });
    note(b, ctx, "open");
    await b.commit();
  } catch (e) {
    throw err(e && e.code === "permission-denied" ? "WRONG_PASSWORD" : "FAILED", { cause: e });
  }
  return { until: new Date(until).toISOString() };
}

export async function lock() {
  const ctx = await firestore(), { uid, db, F } = ctx;
  try {
    const s = await readDoc(F, F.doc(db, "adminSessions", uid)); // 읽지 못하면 OFFLINE: 잠그지 않은 것을 잠갔다고 하지 않는다
    if (s.exists()) await endSession(ctx, s.data().n);
  } catch (e) {
    throw denied(e);
  }
  await reconnect(db, F);
}

/** 열린 시간을 지금으로 끝낸다(n: 지금 차례). 기록과 같이 쓰되, 기록이 막히는 때에도 잠그기는 한다(규칙도 잠그기만은 기록 없이 받는다).
 *  로그아웃할 때 account.js 의 lockAdmin 도 부른다 */
export async function endSession(ctx, n) {
  const { uid, db, F } = ctx, ref = F.doc(db, "adminSessions", uid), end = { until: F.serverTimestamp(), proof: "", n: (n || 0) + 1 };
  const b = F.writeBatch(db);
  b.set(ref, end);
  note(b, ctx, "lock");
  await b.commit().catch((e) => {
    if (!(e && e.code === "permission-denied")) throw e;
    return F.setDoc(ref, end);
  });
}

/** 연결을 한 번 끊었다 잇는다: 열려 있던 동안 맺은 읽기 연결이 잠근 뒤에도 남아 읽히는 일이 없게(에뮬레이터에서 본 것, 쓰기는 바로 막힌다).
 *  앱의 다른 연결(시간표 맞추기·친구)은 저절로 다시 잇는다. 열린 시간이 끝났을 때 관리자 화면도 부른다 */
export async function reconnect(db = null, F = null) {
  if (!db || !F) ({ db, F } = await firestore());
  try {
    await F.disableNetwork(db);
  } finally {
    await F.enableNetwork(db);
  }
}

export async function changePassword(password) {
  if (String(password ?? "").length < MIN_PASSWORD) throw err("SHORT");
  const ctx = await firestore(), h = await derive(ctx.uid, password);
  try {
    await setKey(ctx, h);
  } catch (e) {
    throw denied(e);
  }
}

// ---------------------------------------------------------------- 번호 바꿔 주기
// 사용자 11/17 '태그 번호는 아무나 원하는 걸 할 수 없고 원하는 사람에 한해서 내가 바꿔줄 수 있는 번호로'. 규칙이 번호·열쇠만 바꾸게 하고 닉네임은 못 바꾼다.
// 법무 11/17: 옛 번호는 적어도 1년 남에게 주지 않는다 → 지우지 않고 { retired: true } 로 남긴다. 부탁은 아는 사람에게서, 무료로만(돈·선물 받지 않기)

export async function retag(text, tag) {
  const only = /^\s*#?\s*([0-9]{6})\s*$/.exec(String(text ?? "")); // 관리자는 번호만으로도 찾는다(번호 문서를 읽을 수 있다)
  const h = only ? null : parseHandle(text), next = String(tag ?? "").trim();
  if (!only && !h) throw err("BAD_HANDLE");
  if (!isNumber(next)) throw err("BAD_TAG");
  const ctx = await firestore(), { db, F } = ctx;
  const from = only ? F.doc(db, "numbers", only[1]) : F.doc(db, "handles", handleKey(h.nick, h.tag));
  try {
    return await F.runTransaction(db, async (tx) => {
      const hs = await tx.get(from);
      if (!hs.exists() || !hs.data().uid) throw err("NOT_FOUND");
      const uid = hs.data().uid, ps = await tx.get(F.doc(db, "profiles", uid));
      if (!ps.exists()) throw err("NOT_FOUND");
      const p = ps.data();
      if (p.tag === next) return { nick: p.nick, tag: next, from: p.tag };
      if ((await tx.get(F.doc(db, "numbers", next))).exists()) throw err("TAKEN"); // 거둔 번호도 다시 주지 않는다
      const key = handleKey(p.nick, next);
      if (isNumber(p.tag)) tx.set(F.doc(db, "numbers", p.tag), { retired: true }); // 옛 번호는 '안 씀'으로(옛 초대 링크가 남에게 가지 않게)
      tx.set(F.doc(db, "numbers", next), { uid });
      tx.set(F.doc(db, "handles", key), { uid });
      if (p.handle && p.handle !== key && p.handle !== p.oldHandle) tx.delete(F.doc(db, "handles", p.handle)); // 옛 번호의 열쇠는 지운다
      tx.update(F.doc(db, "profiles", uid), { tag: next, handle: key });
      note(tx, ctx, "retag", [p.tag, next], 1); // 옛 번호, 새 번호 차례
      return { nick: p.nick, tag: next, from: p.tag };
    });
  } catch (e) {
    if (e && ["NOT_FOUND", "TAKEN"].includes(e.code)) throw e;
    throw denied(e);
  }
}

// ---------------------------------------------------------------- 닉네임 신고(법무 11/17: 읽기·처리는 관리자만, 신고한 사람은 알리지 않는다)

export async function reports({ all = false } = {}) {
  const ctx = await firestore(), { db, F } = ctx, col = F.collection(db, "reports");
  return readReports(ctx, all ? col : F.query(col, F.where("state", "==", "open")), "all");
}

/** 그 사람이 받은 신고(법무 12/16: 새로 읽으면 '신고 보기'로 남기고 그 사람 번호를 적는다) */
export async function reportsOf(uid, tag) {
  const ctx = await firestore(), { db, F } = ctx;
  return readReports(ctx, F.query(F.collection(db, "reports"), F.where("target", "==", String(uid))), String(tag));
}

async function readReports(ctx, q, who) {
  const { F } = ctx;
  try {
    const n = await countOf(F, q);
    if (!n) return []; // 볼 것이 없으면 기록도 없다
    await noteFirst(ctx, "reports", who, n);
    const snap = await readDocs(F, q);
    return snap.docs.map((d) => { const x = d.data(); return { id: d.id, ...x, created: isoOf(x.created), closed: isoOf(x.closed) }; })
      .sort((a, b) => String(b.created || "").localeCompare(String(a.created || "")));
  } catch (e) {
    throw denied(e);
  }
}

export async function closeReport(id) {
  const ctx = await firestore(), { db, F } = ctx, ref = F.doc(db, "reports", String(id));
  try {
    const s = await readDoc(F, ref);
    if (!s.exists()) throw err("NOT_FOUND");
    const b = F.writeBatch(db);
    b.update(ref, { state: "closed", closed: F.serverTimestamp() });
    note(b, ctx, "close", numberIn(s.data().handle), 1);
    await b.commit();
  } catch (e) {
    throw e && ["NOT_FOUND", "not-found"].includes(e.code) ? err("NOT_FOUND", { cause: e }) : denied(e);
  }
}

// ---------------------------------------------------------------- 회원 명단(법무 12/15: 닉네임#번호, 학교 계정 표시, 인원 수까지. 친구 기능을 켜고 닉네임을 정한 계정만 나온다)
// 가입한 날과 마지막으로 쓴 날은 성적과 학과가 든 문서에 있어 열지 않고, 메일과 이름도 여기 없다. 파일로 받거나 통째로 복사하는 길은 두지 않는다

/** 명단을 열 수 있는 날이 됐나(한국 날짜). 서버도 따로 막는다 */
export const membersOpen = () => new Date(Date.now() + 9 * HOUR).toISOString().slice(0, 10) >= MEMBERS_FROM;

export async function members({ after = null } = {}) {
  if (!membersOpen()) throw err("NOT_YET");
  const ctx = await firestore(), { db, F } = ctx, col = F.collection(db, "profiles");
  try {
    const total = await countOf(F, col);
    if (!total) return { rows: [], total, next: null };
    await noteFirst(ctx, "members", "all", total);
    const [snap, limits] = await Promise.all([readDocs(F, F.query(col, F.orderBy("nick"), ...(after ? [F.startAfter(after)] : []), F.limit(MEMBERS_PAGE))), readLimits(ctx)]);
    const rows = snap.docs.map((d) => memberOf(d, limits));
    return { rows, total, next: rows.length === MEMBERS_PAGE ? snap.docs[rows.length - 1] : null };
  } catch (e) {
    throw denied(e);
  }
}
const memberOf = (d, limits) => { const p = d.data(); return { uid: d.id, nick: p.nick, tag: p.tag, school: p.school === true && p.showSchool !== false, limit: limitOf(limits.get(d.id), p.nick) }; };

/** 찾기: 찾는 열쇠 '닉네임#번호'의 앞부분으로, 숫자만이면 번호의 앞부분으로도. 명단을 본 것이라 기록을 먼저 남기되 무엇을 찾았는지는 적지 않는다(법무 12/16) */
export async function findMembers(text) {
  if (!membersOpen()) throw err("NOT_YET");
  const key = memberKey(text), number = (/^#?([0-9]{1,6})$/.exec(key) || [])[1];
  const ctx = await firestore(), { db, F } = ctx, col = F.collection(db, "profiles");
  const from = (field, v) => F.query(col, F.where(field, ">=", v), F.where(field, "<", `${v}\uf8ff`), F.limit(FIND_MAX));
  const asks = [...(number ? [from("tag", number)] : []), ...(key && !key.startsWith("#") ? [from("handle", key)] : [])];
  try {
    const n = await Promise.all(asks.map((q) => countOf(F, q))), sum = n.reduce((a, b) => a + b, 0);
    if (!sum) return { rows: [], more: false };
    await noteFirst(ctx, "members", "", sum);
    const found = new Map(), limits = await readLimits(ctx);
    for (const snap of await Promise.all(asks.map((q) => readDocs(F, q)))) for (const d of snap.docs) found.set(d.id, memberOf(d, limits));
    return { rows: [...found.values()], more: n.includes(FIND_MAX) };
  } catch (e) {
    throw denied(e);
  }
}

/** 회원 하나(update218): 명단을 다 부르지 않고 신고된 계정으로 찾는다. 이것도 명단을 본 것이라 기록을 먼저 남긴다 */
export async function member(uid) {
  if (!membersOpen()) throw err("NOT_YET");
  const ctx = await firestore(), { db, F } = ctx, at = (c) => F.doc(db, c, String(uid));
  try {
    await noteFirst(ctx, "members", "", 1);
    const [d, l] = await Promise.all([readDoc(F, at("profiles")), readDoc(F, at("restrictions")).catch(unpublished)]);
    return d.exists() ? memberOf(d, new Map(l && l.exists() ? [[d.id, l.data()]] : [])) : null;
  } catch (e) {
    throw denied(e);
  }
}

// ---------------------------------------------------------------- 이용 제한(update216. 뜻과 글은 docs/account.md '이용 제한', 날은 account.js RESTRICT_FROM)

const unpublished = (e) => { if (e && e.code === "permission-denied") return null; throw e; }; // 규칙이 아직 게시되지 않아 못 읽으면 없는 것으로 본다
/** 모든 사람의 이용 제한(uid → 문서). 몇 안 돼서 통째로 읽고, 명단을 본 기록을 남긴 뒤에만 부른다 */
async function readLimits({ db, F }) {
  const snap = await readDocs(F, F.collection(db, "restrictions")).catch(unpublished);
  return new Map(snap ? snap.docs.map((d) => [d.id, d.data()]) : []);
}
const endOf = (d) => (d.from && typeof d.from.toMillis === "function" ? d.from.toMillis() : Date.now()) + d.days * DAY; // 방금 쓴 서버 시각은 아직 값이 없다
const limitOf = (d, nick) => (d ? { rename: d.rename === true && nick === TEMP_NICK, hold: endOf(d) > Date.now(), why: d.why, days: d.days,
  from: new Date(endOf(d) - d.days * DAY).toISOString(), until: new Date(endOf(d)).toISOString() } : null);

export async function restrict(uid, { rename = false, days = 0, why = 0 } = {}) {
  if (!limitsOn()) throw err("NOT_YET");
  if (!Number.isInteger(why) || why < 1 || why > 6) throw err("BAD_REASON");
  if ((!rename && !days) || (days && !HOLD_DAYS.includes(days))) throw err("FAILED");
  const ctx = await firestore(), { db, F } = ctx, at = F.doc(db, "restrictions", String(uid)), who = F.doc(db, "profiles", String(uid));
  try {
    return await F.runTransaction(db, async (tx) => {
      const ps = await tx.get(who), old = await tx.get(at);
      if (!ps.exists()) throw err("NOT_FOUND");
      const p = ps.data(), before = old.exists() ? old.data() : null, going = !!before && endOf(before) > Date.now();
      if (rename && handleKey(p.nick, "") === handleKey(TEMP_NICK, "")) throw err("ALREADY"); // 1.0.2 까지는 '임시닉네임'을 고를 수 있었다. 찾는 열쇠가 같아서 규칙이 받지 않는다
      if (rename && !isNumber(p.tag)) throw err("NEED_NUMBER");
      const next = days ? { rename: rename || !!(before && before.rename), why, from: F.serverTimestamp(), days }
        : { rename: true, why, from: going ? before.from : F.serverTimestamp(), days: going ? before.days : 0 };
      const keys = rename ? [...new Set([p.handle, p.oldHandle].filter(Boolean))] : []; // 옛 닉네임이 든 찾는 열쇠
      if (rename) {
        const key = handleKey(TEMP_NICK, p.tag);
        tx.set(F.doc(db, "handles", key), { uid: String(uid) });
        for (const k of keys) tx.delete(F.doc(db, "handles", k));
        tx.update(who, { nick: TEMP_NICK, handle: key, oldHandle: F.deleteField() });
      }
      tx.set(at, next);
      note(tx, ctx, rename && days ? "both" : rename ? "rename" : "hold", [p.tag, ...keys.map(numberIn)], days, why);
      const nick = rename ? TEMP_NICK : p.nick;
      return { nick, tag: p.tag, limit: limitOf(next, nick) };
    });
  } catch (e) {
    if (e && ["NOT_FOUND", "ALREADY", "NEED_NUMBER"].includes(e.code)) throw e;
    throw denied(e);
  }
}

export async function free(uid) {
  const ctx = await firestore(), { db, F } = ctx, at = F.doc(db, "restrictions", String(uid));
  try {
    const p = await readDoc(F, F.doc(db, "profiles", String(uid)));
    if (!p.exists() || !(await readDoc(F, at)).exists()) throw err("NOT_FOUND");
    const b = F.writeBatch(db);
    b.delete(at);
    note(b, ctx, "free", p.data().tag, 1);
    await b.commit();
  } catch (e) {
    if (e && e.code === "NOT_FOUND") throw e;
    throw denied(e);
  }
}

// ---------------------------------------------------------------- 지운 계정이 남긴 번호·열쇠
// 옛 판 앱(번호를 받기 전 판)으로 계정을 지우면 그 앱이 모르는 번호 문서와 예전 열쇠가 uid 를 단 채 남는다. 지운 계정의 것이라 늦어도 5일 안에 지운다
// (법무 11/17, 개인정보 보호법 제21조). 옛 판이 남아 있는 동안 며칠에 한 번 본다

export async function orphans() {
  const ctx = await firestore(), { db, F } = ctx, cols = [F.collection(db, "numbers"), F.collection(db, "handles")];
  let nums, keys, limits;
  try {
    const n = await Promise.all(cols.map((c) => countOf(F, c)));
    if (n[0] + n[1] === 0) return { numbers: [], handles: [], limits: [] };
    await noteFirst(ctx, "orphans", "all", n[0] + n[1]); // 열쇠에는 닉네임이 들어 있어 모두 보는 것과 같다
    [nums, keys, limits] = await Promise.all([...cols.map((c) => readDocs(F, c)), readLimits(ctx)]);
  } catch (e) {
    throw denied(e);
  }
  const owner = (d) => String((d.data() || {}).uid || "");
  const uids = [...new Set([...[...nums.docs, ...keys.docs].map(owner).filter(Boolean), ...limits.keys()])];
  const gone = new Set();
  for (const u of uids) if (!(await readDoc(F, F.doc(db, "profiles", u))).exists()) gone.add(u);
  return { numbers: nums.docs.filter((d) => gone.has(owner(d))).map((d) => d.id), handles: keys.docs.filter((d) => gone.has(owner(d))).map((d) => d.id), limits: [...limits.keys()].filter((u) => gone.has(u)) };
}

export async function cleanOrphans(found) {
  const ctx = await firestore(), { db, F } = ctx;
  const numbers = [...((found && found.numbers) || [])], handles = [...((found && found.handles) || [])], limits = [...((found && found.limits) || [])];
  const writes = [...numbers.map((n) => ({ tag: n, put: (b) => b.set(F.doc(db, "numbers", n), { retired: true }) })),
    ...handles.map((k) => ({ tag: numberIn(k), put: (b) => b.delete(F.doc(db, "handles", k)) })),
    ...limits.map((u) => ({ tag: "", put: (b) => b.delete(F.doc(db, "restrictions", u)) }))];
  try {
    for (let i = 0; i < writes.length; i += CLEAN_STEP) {
      const b = F.writeBatch(db), part = writes.slice(i, i + CLEAN_STEP);
      for (const w of part) w.put(b);
      note(b, ctx, "clean", part.map((w) => w.tag), part.length);
      await b.commit();
    }
  } catch (e) {
    throw denied(e);
  }
  return { numbers: numbers.length, handles: handles.length, limits: limits.length };
}

// ---------------------------------------------------------------- 기한이 지난 초대 링크(update278)
// 만든 사람의 앱이 지우지만, 앱을 다시 켜지 않는 사람의 것과 링크를 모르는 옛 판 앱(1.0.9 까지)으로 계정을 지운 사람의 것은 남는다. 지운 계정의 것도 남기지 않으려고 여기서 지운다
// (법무 12/27, 개인정보 보호법 제21조). 규칙은 기한이 지난 것만 목록으로 보여 준다: 살아 있는 링크의 값을 알면 그 사람의 친구가 되어 시간표를 볼 수 있다

export async function cleanInvites() {
  const ctx = await firestore(), { db, F } = ctx;
  const past = F.Timestamp.fromMillis(Date.now() - INVITE.days * DAY - HOUR); // 한 시간 더 지난 것부터: 기기 시계가 조금 빨라도 살아 있는 것을 묻지 않게(그러면 규칙이 통째로 막는다)
  let n = 0;
  try {
    for (let i = 0; i < LINK_TURNS; i++) {
      const { docs } = await readDocs(F, F.query(F.collection(db, "invites"), F.where("created", "<", past), F.limit(LINK_STEP)));
      if (!docs.length) break;
      const b = F.writeBatch(db);
      for (const d of docs) {
        b.delete(d.ref);
        b.delete(F.doc(db, "inviteOf", d.data().uid));
      }
      note(b, ctx, "links", "", docs.length);
      await b.commit();
      n += docs.length;
      if (docs.length < LINK_STEP) break;
    }
  } catch (e) {
    throw denied(e);
  }
  return n;
}

// ---------------------------------------------------------------- 관리자 더하기·빼기(주인만)

export async function admins() {
  const { uid, db, F } = await firestore();
  let snap;
  try {
    snap = await readDocs(F, F.collection(db, "admins"));
  } catch (e) {
    throw denied(e);
  }
  const rows = [];
  for (const d of snap.docs) {
    const a = d.data(), p = await readDoc(F, F.doc(db, "profiles", d.id)).then((x) => (x.exists() ? x.data() : null), () => null);
    rows.push({ uid: d.id, role: a.role === "admin" ? "admin" : "owner", nick: p ? p.nick : "", tag: p ? p.tag : "", added: isoOf(a.added), me: d.id === uid });
  }
  return rows.sort((x, y) => (x.role === y.role ? String(x.added || "").localeCompare(String(y.added || "")) : x.role === "owner" ? -1 : 1));
}

export async function addAdmin(text) {
  const h = parseHandle(text);
  if (!h) throw err("BAD_HANDLE");
  const ctx = await firestore(), { uid, db, F } = ctx;
  let other = null, p = null;
  try {
    const k = await readDoc(F, F.doc(db, "handles", handleKey(h.nick, h.tag)));
    other = k.exists() ? k.data().uid || null : null;
    const ps = other ? await readDoc(F, F.doc(db, "profiles", other)) : null;
    p = ps && ps.exists() ? ps.data() : null;
  } catch (e) {
    throw denied(e);
  }
  if (!p) throw err("NOT_FOUND");
  if (other === uid) throw err("SELF");
  try {
    if ((await readDoc(F, F.doc(db, "admins", other))).exists()) throw err("ALREADY");
    const b = F.writeBatch(db);
    b.set(F.doc(db, "admins", other), { role: "admin", added: F.serverTimestamp(), by: uid });
    note(b, ctx, "add", p.tag, 1); // 예전 '닉네임#네 자리'로 찾았어도 지금 번호를 적는다(규칙이 프로필과 맞춰 본다)
    await b.commit();
  } catch (e) {
    if (e && e.code === "ALREADY") throw e;
    throw denied(e);
  }
  return { uid: other, nick: p.nick, tag: p.tag };
}

async function dropAdmin(other, act, collections) {
  const ctx = await firestore(), { uid, db, F } = ctx;
  if (!other || other === uid) throw err("SELF");
  try {
    const p = await readDoc(F, F.doc(db, "profiles", other)); // 계정을 지운 사람은 프로필이 없다: 번호 없이 남긴다
    const b = F.writeBatch(db);
    for (const c of collections) b.delete(F.doc(db, c, other));
    note(b, ctx, act, p.exists() ? p.data().tag : "", 1);
    await b.commit();
  } catch (e) {
    throw denied(e);
  }
}
export const removeAdmin = (other) => dropAdmin(other, "remove", ["adminSessions", "adminKeys", "adminTries", "admins"]);
export const resetPassword = (other) => dropAdmin(other, "reset", ["adminSessions", "adminKeys", "adminTries"]);

// ---------------------------------------------------------------- 관리자 기록 보기(주인만. 법무 11/18: 달마다 한 번 본다)

export async function logs({ after = null } = {}) {
  const { uid, db, F } = await firestore();
  try {
    const snap = await readDocs(F, F.query(F.collection(db, "adminLog"), F.orderBy("at", "desc"), ...(after ? [F.startAfter(after)] : []), F.limit(LOGS_PAGE)));
    const names = new Map();
    for (const by of new Set(snap.docs.map((d) => d.data().by))) {
      const p = await readDoc(F, F.doc(db, "profiles", by)).then((x) => (x.exists() ? x.data() : null), () => null);
      names.set(by, p ? `${p.nick}#${p.tag}` : "");
    }
    const rows = snap.docs.map((d) => { const x = d.data(); return { id: d.id, at: isoOf(x.at), act: x.act, who: x.who, n: x.n, why: x.why || 0, device: x.device, by: names.get(x.by), me: x.by === uid }; });
    return { rows, next: rows.length === LOGS_PAGE ? snap.docs[rows.length - 1] : null };
  } catch (e) {
    throw denied(e);
  }
}

/** 주인이 손댈 때가 됐나(관리자 화면의 '지금 볼 것'). 찾은 때는 기록에서 본다. 한 일과 때를 같이 물으면 서버에 색인을 따로 만들어야 해서, 새것부터 FIND_DAYS 일 앞까지만 이어 읽는다 */
export async function chores(first) {
  const { db, F } = await firestore(), since = Date.now() - FIND_DAYS * DAY;
  let old, page = first;
  try {
    old = await countOf(F, F.query(F.collection(db, "adminLog"), F.where("at", "<", F.Timestamp.fromMillis(Date.now() - LOG_DAYS * DAY))));
  } catch (e) {
    throw denied(e);
  }
  for (;;) {
    const hit = page.rows.find((r) => r.act === "orphans"), last = page.rows[page.rows.length - 1];
    if (hit) return { old, due: Date.parse(hit.at) < since };
    if (!page.next || Date.parse(last.at) < since) return { old, due: true };
    page = await logs({ after: page.next });
  }
}

// ---------------------------------------------------------------- 의견 보내기

/** 한 시간 칸(feedbackLimit/all)의 수. 칸이 시작한 지 한 시간이 지났으면 다음 의견이 새 칸을 여니 0이다 */
export async function feedbackUse() {
  const { db, F } = await firestore();
  try {
    const s = await readDoc(F, F.doc(db, "feedbackLimit", "all")), d = s.exists() ? s.data() : {};
    const now = d.w && typeof d.w.toMillis === "function" && Date.now() < d.w.toMillis() + HOUR;
    return { n: now ? Number(d.k) || 0 : 0, max: FEEDBACK_HOURLY };
  } catch (e) {
    throw denied(e);
  }
}

/** 열린 의견(update227): 의견을 옮기는 작업이 한 시간마다 통째로 바꿔 쓰는 feedbackInbox/open. 제목과 글은 없다(admin-feedback.js) */
export async function feedbackOpen() {
  const { db, F } = await firestore();
  try {
    const s = await readDoc(F, F.doc(db, "feedbackInbox", "open"));
    return s.exists() ? rowsOf(s.data()) : { rows: null };
  } catch (e) {
    throw denied(e);
  }
}
