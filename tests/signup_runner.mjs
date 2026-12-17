// tests/test_account.py 가 부른다: 가입 단계(web/js/account.js signIn 의 isNew·useSignUp·signUpPending·finishSignUp·cancelSignUp, update163)를
// 가짜 Firebase(메모리 안의 인증·문서)로 돌려 JSON 으로 찍는다. 규칙은 따로 시험한다(rules_test.mjs). 에뮬레이터는 쓰지 않는다
import * as account from "../web/js/account.js";

const docs = new Map(); // 'users/u1' → 자료
const deleted = [];
let nextUser = null; // 다음 Google 로그인 사용자
const auth = { currentUser: null };
const listeners = new Set();
const setUser = (u) => { auth.currentUser = u; for (const cb of listeners) cb(u); };
const authM = {
  getAuth: () => auth,
  initializeAuth: () => auth,
  indexedDBLocalPersistence: {},
  GoogleAuthProvider: class { setCustomParameters() {} static credential(t) { return { t }; } },
  signInWithPopup: async () => { const u = { ...nextUser }; setUser(u); return { user: u }; },
  signInWithCredential: async () => { const u = { ...nextUser }; setUser(u); return { user: u }; },
  onAuthStateChanged: (a, cb) => { listeners.add(cb); cb(auth.currentUser); return () => listeners.delete(cb); },
  signOut: async () => setUser(null),
  deleteUser: async (u) => { if (u.failDelete) throw Object.assign(new Error("x"), { code: "auth/network-request-failed" }); deleted.push(u.uid); setUser(null); },
};
const TS = { ts: true };
const fsM = {
  getFirestore: () => ({}),
  doc: (db, ...p) => ({ path: p.join("/") }),
  collection: (db, ...p) => ({ path: p.join("/") }),
  getDocFromServer: async (ref) => { if (globalThis.offline) throw Object.assign(new Error("offline"), { code: "unavailable" }); const d = docs.get(ref.path); return { exists: () => d !== undefined, data: () => d }; },
  getDocsFromServer: async (col) => ({ docs: [...docs.entries()].filter(([k]) => k.startsWith(`${col.path}/`) && !k.slice(col.path.length + 1).includes("/"))
    .map(([k, v]) => ({ id: k.split("/").pop(), data: () => v, ref: { path: k } })) }),
  setDoc: async (ref, data, opts) => { docs.set(ref.path, opts && opts.merge ? { ...(docs.get(ref.path) || {}), ...data } : data); },
  writeBatch: () => { const ops = []; return { set: (r, d, o) => ops.push(() => fsM.setDoc(r, d, o)), delete: (r) => ops.push(() => docs.delete(r.path)), commit: async () => { for (const f of ops) await f(); } }; },
  runTransaction: async (db, run) => { // 여기서는 겹치는 쓰기가 없다: 읽고 나서 모은 것을 한 번에 쓴다(겹치는 것은 reads_sync_runner.mjs)
    const b = fsM.writeBatch(), r = await run({ get: fsM.getDocFromServer, set: b.set, delete: b.delete });
    await b.commit();
    return r;
  },
  serverTimestamp: () => TS,
};
// 동의 기록을 남기기 시작하는 날(CONSENT_FROM)은 시험에서 준다: 앞은 그날 전(update173 부터 CONSENT_FROM 에 날이 들어가 날짜에 따라 달라지지 않게)
const sdkM = { app: { initializeApp: () => ({}) }, auth: authM, firestore: fsM };
account.configure({ sdk: sdkM, config: { apiKey: "k", projectId: "p" }, connect: async () => {}, consentFrom: "2999-01-01" });
const store = () => { const m = new Map(); return { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => m.set(k, v), keys: () => [...m.keys()], remove: (k) => m.delete(k) }; };
const code = (p) => p.then(() => "ok", (e) => e.code || String(e));
const out = {};

// 1. 가입 단계를 쓰지 않는 화면(옛 판): 새 계정이어도 isNew 만 알려 주고 그대로 맞춘다
nextUser = { uid: "u1", email: "a@snu.ac.kr", displayName: "A" };
out.first = await account.signIn();
out.syncOld = await code(account.sync(store()));
out.u1After = docs.has("users/u1");
await account.signOut();

// 2. 가입 단계를 켠 화면: 새 계정은 가입하기 전까지 서버에 쓰지 않는다
account.useSignUp(true);
nextUser = { uid: "u2", email: "b@gmail.com", displayName: "B" };
out.second = await account.signIn();
out.pending = await account.signUpPending();
out.syncJoining = await code(account.sync(store()));
out.nickJoining = await code(account.setNick("영표"));
out.u2Before = docs.has("users/u2");
out.finish = await account.finishSignUp({ terms: "2026-11-30" });
out.u2Doc = docs.get("users/u2");
out.pendingAfter = await account.signUpPending();
out.syncAfter = await code(account.sync(store()));
await account.signOut();

// 3. 있는 계정(서버 자료가 있음): 다시 로그인하면 isNew 가 아니고, 취소해도 지우지 않는다(로그아웃만)
nextUser = { uid: "u2", email: "b@gmail.com", displayName: "B" };
out.again = await account.signIn();
out.cancelExisting = await account.cancelSignUp();
out.afterCancelExisting = auth.currentUser;

// 4. 새 계정을 취소: 방금 생긴 계정을 지우고 로그아웃
nextUser = { uid: "u3", email: "c@gmail.com", displayName: "C" };
out.third = await account.signIn();
out.cancelNew = await account.cancelSignUp();
out.deleted = [...deleted];
out.afterCancelNew = auth.currentUser;

// 5. 앱이 가입 도중 꺼졌다: 다음에 켤 때 로그인돼 있는데 서버 자료가 없으면 다시 가입 단계(signUpPending)
nextUser = { uid: "u4", email: "d@gmail.com", displayName: "D" };
await account.signIn();
await account.signOut(); // 가입 단계 기록을 지운 것과 같다(앱을 다시 켬)
setUser({ uid: "u4", email: "d@gmail.com" });
out.resume = await account.signUpPending();
// 지우기가 실패하면 removed false(정해진 작업이 지운다), 서버 자료를 못 보면 지우지 않는다
setUser({ uid: "u5", email: "e@gmail.com", failDelete: true });
out.failDelete = await account.cancelSignUp();
setUser({ uid: "u6", email: "f@gmail.com" });
globalThis.offline = true;
out.offlineCancel = await account.cancelSignUp();
out.offlinePending = await (async () => { setUser({ uid: "u7", email: "g@gmail.com" }); return account.signUpPending(); })();
out.offlineSync = [await code(account.sync(store())), account.syncStatus().state]; // 화면은 '오프라인'으로 보인다(update194 전에는 FAILED 처럼 보였다)
globalThis.offline = false;
out.deletedEnd = [...deleted];
out.invite = account.inviteLink({ nick: "영표", tag: "482193" });

// 6. 처리방침 그다음 판 시행일(CONSENT_FROM, update173)부터는 가입하기가 동의 기록(동의한 이용약관의 시행일 terms, 서버 시각 agreed)을 남긴다
account.configure({ sdk: sdkM, config: { apiKey: "k", projectId: "p" }, connect: async () => {}, consentFrom: "2000-01-01" });
account.useSignUp(true);
nextUser = { uid: "u8", email: "h@gmail.com", displayName: "H" };
await account.signIn();
await account.finishSignUp({ terms: "2026-12-10" });
out.consentDoc = docs.get("users/u8");
await account.signOut();
console.log(JSON.stringify(out));
