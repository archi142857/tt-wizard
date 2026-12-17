// tests/test_account.py 가 부른다: 친구 이름(web/js/account.js 의 friends({ store }), setFriendName, unfriend·block·deleteAccount 의 store, update166)을
// 가짜 Firebase(메모리 안의 인증·문서)로 돌려 JSON 으로 찍는다. 규칙은 따로 시험한다(rules_test.mjs). 에뮬레이터는 쓰지 않는다
import * as account from "../web/js/account.js";
import { cleanFriendName, applyFriendNames, FRIEND_NAME_MAX } from "../web/js/sync.js";

const docs = new Map(); // 'profiles/f1' → 자료
const auth = { currentUser: null };
const listeners = new Set();
let nextUser = null;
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
  deleteUser: async () => { if (tooOld) throw Object.assign(new Error("old"), { code: "auth/requires-recent-login" }); setUser(null); },
  reauthenticateWithPopup: async () => {
    asked.push(docs.has(`users/${auth.currentUser.uid}`)); // 물을 때 서버 자료가 아직 있나
    if (closes) throw Object.assign(new Error("closed"), { code: "auth/popup-closed-by-user" });
    tooOld = false;
    return { user: auth.currentUser };
  },
};
let tooOld = false, closes = false, asked = []; // 다시 로그인(update202): 지우기를 막나, 창을 닫나, 물은 자리
const loggedIn = (minutes) => { auth.currentUser.getIdTokenResult = async () => ({ authTime: new Date(Date.now() - minutes * 60e3).toUTCString() }); };
const TS = { ts: true };
// 서버에 안 닿을 때(update194)는 진짜 SDK 와 같게: getDocs 는 오류 없이 빈 목록(fromCache)을 주고, 나머지 읽기는 unavailable. account.js 는 …FromServer 만 쓴다
let offline = false;
const online = () => { if (offline) throw Object.assign(new Error("offline"), { code: "unavailable" }); };
let refuse = null; // 서버에 닿았는데 받아 주지 않는 문서(주소의 정규식 → 오류 코드, update198)
const allowed = (ref) => { if (refuse && refuse.re.test(ref.path)) throw Object.assign(new Error(refuse.code), { code: refuse.code }); };
const one = (ref) => { const d = docs.get(ref.path); return { exists: () => d !== undefined, data: () => d, id: ref.path.split("/").pop() }; };
const many = (q) => ({
  docs: [...docs.entries()]
    .filter(([k, v]) => k.startsWith(`${q.path}/`) && !k.slice(q.path.length + 1).includes("/") && (q.conds || []).every((c) => v[c.field] === c.value))
    .map(([k, v]) => ({ id: k.split("/").pop(), data: () => v, ref: { path: k } })),
});
const fsM = {
  getFirestore: () => ({}),
  doc: (db, ...p) => ({ path: p.join("/") }),
  collection: (db, ...p) => ({ path: p.join("/") }),
  where: (field, op, value) => ({ field, op, value }),
  query: (col, ...conds) => ({ path: col.path, conds }),
  getDoc: async (ref) => { online(); return one(ref); },
  getDocs: async (q) => (offline ? { docs: [], metadata: { fromCache: true } } : many(q)),
  getDocFromServer: async (ref) => { online(); allowed(ref); return one(ref); },
  getDocsFromServer: async (q) => { online(); return many(q); },
  setDoc: async (ref, data, opts) => { docs.set(ref.path, opts && opts.merge ? { ...(docs.get(ref.path) || {}), ...data } : data); },
  updateDoc: async (ref, data) => { docs.set(ref.path, { ...(docs.get(ref.path) || {}), ...data }); },
  deleteDoc: async (ref) => { docs.delete(ref.path); },
  writeBatch: () => {
    const ops = [];
    return {
      set: (r, d, o) => ops.push(() => fsM.setDoc(r, d, o)),
      update: (r, d) => ops.push(() => fsM.updateDoc(r, d)),
      delete: (r) => ops.push(() => docs.delete(r.path)),
      commit: async () => { for (const f of ops) await f(); },
    };
  },
  runTransaction: async (db, run) => { // 여기서는 겹치는 쓰기가 없다: 읽고 나서 모은 것을 한 번에 쓴다(겹치는 것은 reads_sync_runner.mjs)
    const b = fsM.writeBatch(), r = await run({ get: fsM.getDocFromServer, set: b.set, delete: b.delete });
    await b.commit();
    return r;
  },
  serverTimestamp: () => TS,
};
account.configure({ sdk: { app: { initializeApp: () => ({}) }, auth: authM, firestore: fsM }, config: { apiKey: "k", projectId: "p" }, connect: async () => {} });
const realNow = Date.now;
let skew = 0;
Date.now = () => realNow() + skew;
const minute = () => { skew += 61e3; }; // 남의 프로필은 1분 동안 다시 읽지 않는다(update200): 친구가 바꾼 것을 보려면 1분이 지나야 한다
const memStore = () => { const m = new Map(); return { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => m.set(k, v), keys: () => [...m.keys()], remove: (k) => m.delete(k), raw: m }; };
const code = (p) => p.then(() => "ok", (e) => e.code || String(e));
const out = {};

// 나(me)와 친구 셋(f1 내가 보냄, f2 친구가 보냄, f3), 받기만 한 요청 하나(x)
docs.set("users/me", { updated: TS });
docs.set("profiles/me", { nick: "영표", tag: "000001" });
docs.set("profiles/f1", { nick: "철수", tag: "111111" });
docs.set("profiles/f2", { nick: "민수", tag: "222222" });
docs.set("profiles/f3", { nick: "수진", tag: "333333" });
docs.set("profiles/x", { nick: "모르는", tag: "444444" });
docs.set("requests/me_f1", { from: "me", to: "f1", state: "accepted" });
docs.set("requests/f2_me", { from: "f2", to: "me", state: "accepted" });
docs.set("requests/me_f3", { from: "me", to: "f3", state: "accepted" });
docs.set("requests/x_me", { from: "x", to: "me", state: "pending" });
nextUser = { uid: "me", email: "me@example.com", displayName: "나" };
await account.signIn();
const store = memStore();

// 1. 순수 함수: 다듬기(보이지 않는 글자, 공백, 12자), 붙이기(닉네임이 바뀌면 버림, 친구가 아니면 버림, 닉네임을 못 읽으면 그대로)
const zw = String.fromCharCode(0x200b), rlo = String.fromCharCode(0x202e), nl = String.fromCharCode(10), bell = String.fromCharCode(7);
out.clean = [cleanFriendName(`  김${zw}철수 ${nl}  형 `), cleanFriendName(`${rlo}철수${bell}`), cleanFriendName("가".repeat(25)).length, cleanFriendName(""), cleanFriendName(null), FRIEND_NAME_MAX];
out.apply = applyFriendNames([{ uid: "a", nick: "영" }, { uid: "b", nick: "새" }, { uid: "c", nick: "" }],
  { a: { name: "A", base: "영" }, b: { name: "B", base: "옛" }, c: { name: "C", base: "?" }, d: { name: "D", base: "끊음" }, e: { name: "" } });

// 2. store 없이 부르면 그대로(옛 화면): alias 가 없다
const plain = await account.friends();
out.plainKeys = plain.friends.map((r) => Object.keys(r).sort().join(","));

// 3. 이름 붙이기: 다듬은 이름, 닉네임과 같으면 지움, 12자, 친구가 아니면 NOT_FRIEND, 나는 SELF, 계정마다 따로 둔 열쇠
out.set1 = await account.setFriendName(store, "f1", `  김철수${zw} 형  `);
out.setSame = await account.setFriendName(store, "f2", "민수");
out.setLong = await account.setFriendName(store, "f3", "가".repeat(25));
out.notFriend = await code(account.setFriendName(store, "x", "남"));
out.self = await code(account.setFriendName(store, "me", "나"));
out.nobody = await code(account.setFriendName(store, "zz", "없음"));
out.keys = store.keys();
out.saved = Object.fromEntries(Object.entries(store.get("friendNames@me")).map(([k, v]) => [k, { name: v.name, base: v.base, at: typeof v.at }]));

// 4. 목록: 친구 줄마다 alias, 보이는 이름 차례(가가… < 김철수 형 < 민수), nick 은 친구가 정한 그대로. 요청 줄에는 alias 가 없다
const named = await account.friends({ store });
out.named = named.friends.map((r) => [r.uid, r.nick, r.alias]);
out.incoming = named.incoming.map((r) => [r.uid, "alias" in r]);
out.serverNames = [...docs.values()].some((d) => d && typeof d === "object" && "names" in d); // 서버에는 아직 두지 않는다(법무 12/2)

// 5. 친구가 닉네임을 바꾸면 붙인 이름을 버리고 친구 닉네임으로(사용자 12/2), 기기에서도 지운다
docs.set("profiles/f1", { nick: "철수2", tag: "111111" });
out.remembered = (await account.friends({ store })).friends.find((r) => r.uid === "f1").nick; // 방금 읽은 것은 1분 동안 그대로
store.set("friendNames@me", { ...store.get("friendNames@me"), f1: { name: "다른 기기에서 붙임", base: "철수2", at: "2026-12-16T00:00:00Z" } });
out.freshName = (await account.friends({ store })).friends.find((r) => r.uid === "f1"); // 기억한 닉네임과 안 맞는 이름은 다시 읽어 보고 정한다(지우지 않는다)
store.set("friendNames@me", { ...store.get("friendNames@me"), f1: { name: "김철수 형", base: "철수", at: "2026-12-16T00:00:00Z" } });
const renamed = await account.friends({ store });
out.renamed = renamed.friends.map((r) => [r.uid, r.nick, r.alias]);
out.afterRename = Object.keys(store.get("friendNames@me") || {}).sort();

// 6. 끊기와 막기에 store 를 주면 그 이름도 지운다. 상대가 끊어 친구 목록에서 빠져도 다음 목록에서 지운다
await account.setFriendName(store, "f2", "민수야");
await account.unfriend("f3", { store });
out.afterUnfriend = Object.keys(store.get("friendNames@me") || {}).sort();
await account.block("f2", { store });
out.afterBlock = store.get("friendNames@me");
docs.set("requests/me_f1", { from: "me", to: "f1", state: "accepted" });
await account.setFriendName(store, "f1", "철수형");
docs.delete("requests/me_f1"); // 친구가 끊었다
await account.friends({ store });
out.afterTheyLeft = store.get("friendNames@me");

// 6-1. 서버에 안 닿을 때(update194, QA 12/15): 모르는 것을 '없음'으로 믿어 붙인 이름을 지우거나, 끊었다거나 계정을 지웠다고 하지 않는다. 모두 OFFLINE
docs.set("requests/me_f1", { from: "me", to: "f1", state: "accepted" });
await account.setFriendName(store, "f1", "철수형");
offline = true;
out.offline = {
  friends: await code(account.friends({ store })), terms: await code(account.friendTimetables("f1")), profile: await code(account.profile()),
  find: await code(account.find("철수2#111111")), request: await code(account.request("철수2#111111")), name: await code(account.setFriendName(store, "f1", "다른 이름")),
  unfriend: await code(account.unfriend("f1", { store })), remove: await code(account.deleteAccount({ store })),
  names: Object.entries(store.get("friendNames@me") || {}).map(([k, v]) => [k, v.name]), kept: docs.has("requests/me_f1") && docs.has("users/me"), user: auth.currentUser && auth.currentUser.uid,
};
offline = false;
out.backOnline = (await account.friends({ store })).friends.map((r) => [r.uid, r.alias]);

// 6-2. 서버에 닿았는데 받아 주지 않을 때(하루 한도 resource-exhausted 같은 것, update198): '없음'으로 읽지 않는다. 규칙이 막은 것(permission-denied)만 '없음'이다
docs.set("profiles/me", { nick: "영표", tag: "000001", handle: "영표#000001" });
docs.set("numbers/000001", { uid: "me" });
docs.set("handles/영표#000001", { uid: "me" });
docs.set("handles/철수2#111111", { uid: "f1" });
docs.set("users/me/timetables/t1", { id: "t1" });
const refused = async (re, f, why = "resource-exhausted") => { minute(); refuse = { re, code: why }; const r = await code(f()); refuse = null; return r; };
const before = JSON.stringify([...docs]);
out.refused = {
  find: await refused(/^profiles\/f1$/, () => account.find("철수2#111111")), friends: await refused(/^profiles\/f1$/, () => account.friends({ store })),
  unfriend: await refused(/^requests\//, () => account.unfriend("f1", { store })),
  number: await refused(/^numbers\//, () => account.deleteAccount({ store })), handle: await refused(/^handles\//, () => account.deleteAccount({ store })),
};
out.refusedKept = { docs: JSON.stringify([...docs]) === before, names: Object.keys(store.get("friendNames@me") || {}), user: auth.currentUser && auth.currentUser.uid };
out.denied = await refused(/^profiles\/f1$/, () => account.find("철수2#111111"), "permission-denied");
minute();
refuse = { re: /^profiles\/f1$/, code: "permission-denied" };
out.deniedRow = (await account.friends({ store })).friends.map((r) => [r.uid, r.nick, r.alias]);
refuse = null;

// 6-3. 로그인한 지 오래됐으면 지우기 전에 먼저 다시 로그인한다(update202, QA 12/16). 그 창을 닫으면 아무것도 지우지 않는다
loggedIn(4); closes = true;
out.askClosed = { code: await code(account.deleteAccount({ store })), asked, kept: JSON.stringify([...docs]) === before && "f1" in store.get("friendNames@me"), user: auth.currentUser && auth.currentUser.uid };
closes = false; asked = [];

// 7. 계정을 지우면(store 를 주면) 이 기기의 친구 이름도 지운다
out.beforeDelete = Object.keys(store.get("friendNames@me") || {});
await account.deleteAccount({ store });
out.askFirst = asked; asked = [];
out.afterDelete = store.get("friendNames@me");
out.signedOut = auth.currentUser;
out.left = { number: docs.get("numbers/000001"), mine: [...docs.keys()].filter((k) => /(^|[/_])me($|[/_])|영표/.test(k)) };

// 8. 방금 로그인했으면 묻지 않는다. 지우는 사이에 때가 지나 막히면 그때 묻고, 그 창을 닫으면 알린다(서버 자료는 이미 없다). 다시 누르면 이어서 지운다
nextUser = { uid: "late", email: "late@example.com", displayName: "늦음" };
await account.signIn();
docs.set("users/late", { updated: TS });
loggedIn(2); tooOld = true; closes = true;
out.late = [await code(account.deleteAccount()), docs.has("users/late")];
closes = false;
out.late.push(await code(account.deleteAccount()), auth.currentUser, asked);
console.log(JSON.stringify(out));
