// tests/test_account.py 가 부른다: 로그인 두 가지(구글, 아이폰 앱의 애플, update209)를 가짜 Firebase 와 가짜 앱(TTW_APP)으로 돌려 JSON 으로 찍는다.
// 무엇이 어떤 차례로 일어났는지를 log 에 적는다: 로그인 창(apple·google), Firebase 에 들어가기(in)·다시 확인(again), 애플과의 연결 끊기(revoke)와 끊겼는지 묻기(state), 계정 지우기(delete)
import * as account from "../web/js/account.js";

const CONFIG = { apiKey: "k", projectId: "p", googleClientId: "web-id", googleIosClientId: "ios-id" };
const docs = new Map(); // 'users/u1' → 자료
const stored = new Map(); // 기기 저장소(localStorage)
let log = [];
let options = null; // Firebase 에 넘긴 설정
let person = null; // 다음에 로그인하는 사람
let age = 0; // 로그인한 지(ms)
let wrong = {}; // 일부러 낼 잘못 { window, firebase, revoke, recent, state }
let cut = false; // 아이폰 설정에서 애플 연결을 끊었나
let codes = 0;

const auth = { currentUser: null };
const listeners = new Set();
const setUser = (u) => { auth.currentUser = u; for (const cb of listeners) cb(u); };
const bad = (code) => Object.assign(new Error(code), { code });
const user = (p) => ({ ...p, refreshToken: `keep-${p.uid}`, getIdToken: async () => `id-${p.uid}`, getIdTokenResult: async () => ({ authTime: new Date(Date.now() - age).toUTCString() }) });
const authM = {
  getAuth: () => auth,
  GoogleAuthProvider: class { static credential(t) { return { "google.com": t }; } setCustomParameters(o) { this.asked = o; } },
  OAuthProvider: class { constructor(id) { this.id = id; } credential(o) { return { [this.id]: o }; } },
  signInWithCredential: async (a, cred) => { log.push(["in", cred]); if (wrong.firebase) throw bad(wrong.firebase); setUser(user(person)); return { user: auth.currentUser }; },
  reauthenticateWithCredential: async (u, cred) => { log.push(["again", cred]); return { user: u }; },
  signInWithPopup: async (a, p) => { log.push(["popup", p.asked]); if (wrong.window) throw bad(wrong.window); setUser(user(person)); return { user: auth.currentUser }; },
  reauthenticateWithPopup: async (u) => { log.push(["popup again"]); if (wrong.window) throw bad(wrong.window); return { user: u }; },
  onAuthStateChanged: (a, cb) => { listeners.add(cb); cb(auth.currentUser); return () => listeners.delete(cb); },
  signOut: async () => setUser(null),
  deleteUser: async (u) => {
    if (wrong.recent) { wrong.recent = false; log.push(["old login"]); throw bad("auth/requires-recent-login"); }
    log.push(["delete", u.uid]);
    setUser(null);
  },
};
const rows = (path, test = () => true) => ({ docs: [...docs.entries()].filter(([k, v]) => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes("/") && test(v))
  .map(([k, v]) => ({ id: k.split("/").pop(), data: () => v, ref: { path: k } })) });
const fsM = {
  getFirestore: () => ({}),
  doc: (db, ...p) => ({ path: p.join("/") }),
  collection: (db, ...p) => ({ path: p.join("/") }),
  where: (field, op, value) => (d) => d[field] === value,
  query: (col, test) => ({ ...col, test }),
  getDocFromServer: async (ref) => { const d = docs.get(ref.path); return { exists: () => d !== undefined, data: () => d }; },
  getDocsFromServer: async (q) => rows(q.path, q.test),
  setDoc: async (ref, data, opts) => { docs.set(ref.path, opts && opts.merge ? { ...(docs.get(ref.path) || {}), ...data } : data); },
  writeBatch: () => { const ops = []; return { set: (r, d, o) => ops.push(() => fsM.setDoc(r, d, o)), delete: (r) => ops.push(() => docs.delete(r.path)), commit: async () => { for (const f of ops) await f(); } }; },
  serverTimestamp: () => ({ ts: true }),
};

globalThis.localStorage = { getItem: (k) => (stored.has(k) ? stored.get(k) : null), setItem: (k, v) => stored.set(k, String(v)), removeItem: (k) => stored.delete(k) };
globalThis.fetch = async (url, o) => {
  log.push(["revoke", url, JSON.parse(o.body)]);
  if (wrong.ask) { cut = true; log.push(["cut", await account.appleCut()]); } // 지우는 사이에 화면이 물었다
  if (wrong.revoke === "offline") throw new TypeError("Failed to fetch");
  return { ok: wrong.revoke !== "refused" };
};
/** 이 기기: 'web' | 'android' | 'ios' */
function device(platform, config = CONFIG, more = {}) {
  delete globalThis.Capacitor;
  delete globalThis.TTW_APP;
  if (platform !== "web") {
    globalThis.Capacitor = { isNativePlatform: () => true, getPlatform: () => platform };
    globalThis.TTW_APP = { googleSignOut: async () => true,
      googleSignIn: async ({ clientId }) => { log.push(["google", clientId]); if (wrong.window === "closed") return null; if (wrong.window) throw bad(wrong.window); return { idToken: "G" }; } };
    if (platform === "ios") {
      globalThis.TTW_APP.appleSignIn = async () => {
        log.push(["apple"]);
        if (wrong.window === "closed") return null;
        if (wrong.window) throw bad(wrong.window);
        codes += 1;
        return { idToken: "A", nonce: "raw", code: `code${codes}` };
      };
      globalThis.TTW_APP.appleCut = async (user) => { log.push(["state", user]); if (wrong.state) throw bad("OFFLINE"); return cut; };
    }
  }
  log = [];
  wrong = {};
  cut = false;
  age = 0;
  setUser(null);
  account.configure({ config, connect: async () => {}, ...more, sdk: { app: { initializeApp: (o) => { options = o; return {}; } }, auth: authM, firestore: fsM } });
}
const code = (p) => p.then((v) => (v === null ? null : "ok"), (e) => e.code || String(e));
const steps = () => { const r = log.map((x) => x[0]); log = []; return r; };
const ANNA = { uid: "a1", email: "", displayName: null, providerData: [{ providerId: "apple.com", uid: "001.anna" }] };
const GIL = { uid: "g1", email: "a@snu.ac.kr", displayName: null, providerData: [{ providerId: "google.com" }] };
/** 서버에 자료가 있는 계정으로 */
const known = (uid) => { docs.set(`users/${uid}`, { updated: 1 }); docs.set(`users/${uid}/timetables/t1`, { name: "시간표" }); docs.set(`requests/${uid}_x`, { from: uid, to: "x" }); };
const left = () => [...docs.keys()].sort();
const out = {};

// 1. 어디서 무엇으로 로그인하나
out.ways = {};
for (const p of ["web", "android", "ios"]) { device(p); out.ways[p] = account.loginWays(); }
device("ios", { ...CONFIG, googleIosClientId: undefined });
out.ways.iosNoId = account.loginWays();
out.noId = [await code(account.signIn()), steps()];
out.appleElsewhere = [];
for (const p of ["web", "android"]) { device(p); out.appleElsewhere.push(await code(account.signIn("apple"))); }

// 2. 구글: 안드로이드는 웹 클라이언트 ID, 아이폰은 iOS 클라이언트 ID
out.google = {};
for (const p of ["android", "ios"]) { device(p); person = GIL; out.google[p] = [await account.signIn("google"), log]; }
out.options = Object.keys(options).sort(); // 클라이언트 ID 는 Firebase 설정에 넣지 않는다

// 3. 애플: 이메일과 이름이 없는 계정. 이메일이 온다 해도(옛 로그인) 학교 계정으로 보지 않는다
device("ios");
person = ANNA;
out.apple = [await account.signIn("apple"), log];
out.keptOnDevice = [...stored.entries()];
device("ios");
person = { ...ANNA, email: "a@snu.ac.kr", emailVerified: true };
out.appleSchool = (await account.signIn("apple")).school;
out.failures = [];
for (const w of [{ window: "closed" }, { window: "FAILED" }, { firebase: "auth/network-request-failed" }, { firebase: "auth/invalid-credential" }]) {
  device("ios");
  wrong = w;
  out.failures.push(await code(account.signIn("apple")));
}
device("ios");
wrong = { window: "OFFLINE" }; // 구글의 코드를 토큰으로 바꾸다 연결이 끊겼다
out.googleOffline = await code(account.signIn("google"));

// 4. 가입을 그만두면 방금 생긴 계정을 지우며 애플과의 연결도 끊는다
device("ios");
account.useSignUp(true);
person = { ...ANNA, uid: "a2" };
await account.signIn("apple");
out.cancel = [await account.cancelSignUp(), log];
account.useSignUp(false);

// 5. 애플 계정 지우기: 방금 로그인했어도 다시 묻고, 닫으면 아무것도 지우지 않는다. 연결을 끊지 못해도 계정은 지운다
device("ios");
person = ANNA;
known("a1");
await account.signIn("apple");
steps();
wrong = { window: "closed" };
out.deleteClosed = [await code(account.deleteAccount()), steps(), left()];
wrong = {};
out.deleteApple = [await code(account.deleteAccount()), log, left()];
out.deleteNoRevoke = [];
for (const revoke of ["refused", "offline"]) {
  device("ios");
  known("a1");
  await account.signIn("apple");
  steps();
  wrong = { revoke };
  out.deleteNoRevoke.push([await code(account.deleteAccount()), steps(), left()]);
}
// 서버 자료를 지우는 데 오래 걸려 Firebase 가 다시 로그인하라고 하면 새 코드로 한 번 더 끊는다
device("ios");
known("a1");
await account.signIn("apple");
steps();
wrong = { recent: true };
out.deleteSlow = [await code(account.deleteAccount()), steps()];

// 6. 구글 계정은 아이폰에서도 지금과 같다: 방금 로그인했으면 묻지 않고, 오래됐으면 구글 창. 앞 사람의 애플 코드는 쓰지 않는다
device("ios");
person = ANNA;
await account.signIn("apple");
await account.signOut();
person = GIL;
known("g1");
await account.signIn("google");
steps();
out.deleteGoogle = [await code(account.deleteAccount()), steps(), left()];
known("g1");
await account.signIn("google");
steps();
age = 10 * 60e3;
out.deleteGoogleOld = [await code(account.deleteAccount()), steps()];

// 7. 아이폰 설정에서 애플 연결을 끊은 사람: 로그아웃만 하고 서버 자료는 둔다. 안 끊었거나 모르면(연결 없음) 그대로 두고, 구글 계정과 다른 기기에서는 묻지 않는다.
//    계정을 지우며 우리가 끊은 것은 설정에서 끊은 것으로 보지 않는다
out.cut = [];
for (const [who, state] of [[ANNA, "cut"], [ANNA, "fine"], [ANNA, "unknown"], [GIL, "cut"]]) {
  device("ios");
  person = who;
  known(who.uid);
  await account.signIn(account.loginWays()[who === GIL ? 0 : 1]);
  steps();
  cut = state === "cut";
  wrong = { state: state === "unknown" };
  out.cut.push([await account.appleCut(), log, !!auth.currentUser, stored.has("ttw.signedIn"), docs.has(`users/${who.uid}`)]);
}
await account.signOut();
out.cutSignedOut = [await account.appleCut()];
for (const p of ["web", "android"]) { device(p); setUser(user(ANNA)); out.cutSignedOut.push(await account.appleCut()); }
docs.clear();
device("ios");
person = ANNA;
known("a1");
await account.signIn("apple");
steps();
wrong = { ask: true };
out.cutWhileDeleting = [await code(account.deleteAccount()), log.map((x) => (x[0] === "cut" ? x : x[0])), left()];

// 8. 이용 제한을 폰 알림으로도 알리기(update219): 로그인한 계정을 앱에 맡기고, 로그아웃과 계정 삭제에서 지운다. 켜는 날 전에는 맡기지 않는다.
//    앱에서 본 제한은 앱에 알려 주고, 폰 알림이 먼저 알았으면 하루가 안 지났어도 서버에 다시 묻는다
const ON = { restrictFrom: "2020-01-01" };
let told = 0; // 폰 알림으로 마지막에 알린 때
const phone = { watch: async (v) => { log.push(["watch", v]); }, seen: async (at) => { log.push(["seen", at]); }, told: async () => told };
const watched = () => { const r = log.filter((x) => x[0] === "watch" || x[0] === "seen"); log = []; return r; };
out.phone = {};
for (const [name, platform, more] of [["on", "ios", ON], ["early", "android", {}], ["future", "android", { restrictFrom: "2999-01-01" }]]) {
  device(platform, CONFIG, more);
  docs.clear();
  globalThis.TTW_APP.limit = phone;
  person = GIL;
  known("g1");
  const rows = out.phone[name] = {};
  const off = account.onUser(() => {});
  await new Promise((r) => setTimeout(r));
  rows.before = watched();
  await account.signIn();
  rows.signedIn = watched();
  await account.ready(); // 앱을 다시 켰다
  rows.again = watched();
  await account.signOut();
  rows.signedOut = watched();
  await account.signIn();
  watched();
  await account.deleteAccount();
  rows.deleted = watched();
  off();
}
const shelf = new Map(), store = { get: (k) => shelf.get(k), set: (k, v) => shelf.set(k, v), remove: (k) => shelf.delete(k) };
device("ios", CONFIG, ON);
globalThis.TTW_APP.limit = phone;
known("g1");
await account.signIn();
watched();
const rule = { rename: false, why: 2, from: { toMillis: () => Date.now() - 1000.25 }, days: 7 };
out.phone.none = [await account.restriction({ store }), watched()];
docs.set("restrictions/g1", rule);
out.phone.sameDay = [await account.restriction({ store }), watched()]; // 하루 안에는 다시 묻지 않는다
told = Date.now() + 1;
const shownAt = Date.now() - 1000.25;
rule.from = { toMillis: () => shownAt };
const found = await account.restriction({ store });
out.phone.told = [found && { hold: found.hold, rename: found.rename, why: found.why }, watched().map(([k, at]) => [k, at === Math.floor(shownAt)])];
for (const platform of ["web", "android"]) { // 웹과 옛 앱(limit 이 없다)에서도 지금처럼 된다
  device(platform, CONFIG, ON);
  if (platform === "web") setUser(user(GIL)); else await account.signIn();
  out.phone[platform] = [(await account.restriction()).hold, watched()];
  await account.signOut();
}

// 9. 웹의 구글 창(update276): 앱 안 브라우저에서는 창을 띄우지 않고 어느 앱인지 알린다. Firebase 도 받지 않는다. 계정 지우기도 거기서 멈추고 아무것도 지우지 않는다
const at = (ua) => Object.defineProperty(globalThis, "navigator", { value: { userAgent: ua }, configurable: true, writable: true });
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const failed = (p) => p.then(() => null, (e) => [e.code, e.app]);
docs.clear();
device("web");
at(`${PHONE} Version/18.5 Mobile/15E148 Safari/604.1`);
person = GIL;
out.popup = [(await account.signIn()).uid, log];
out.popupFailures = [];
for (const window of ["auth/popup-closed-by-user", "auth/network-request-failed", "auth/popup-blocked"]) { device("web"); wrong = { window }; out.popupFailures.push(await code(account.signIn())); }
device("web");
options = null;
at(`${PHONE} Mobile/22F76 Instagram 409.0.0.25.79 (iPhone15,2; iOS 18_5; ko_KR)`);
out.inApp = [await failed(account.signIn()), log, options];
setUser(user(GIL)); // 앱 안 브라우저에 로그인이 남아 있던 사람
known("g1");
age = 10 * 60e3;
out.inAppDelete = [await failed(account.deleteAccount()), steps(), left()];
device("android"); // 우리 앱의 웹뷰는 앱 안 브라우저가 아니다
at("Mozilla/5.0 (Linux; Android 16; Pixel 9 Build/BP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/145.0.7632.45 Mobile Safari/537.36");
out.ownApp = [(await account.signIn()).uid, steps()];

// 10. 애플이 로그인할 수 없는 나이라고 답한 사람(아이폰 앱, update285): 로그인 창을 열지 않는다. 쓰던 계정을 지우는 것은 된다. 웹과 안드로이드에서는 묻지 않는다
out.young = [];
for (const [platform, answer] of [["ios", true], ["ios", false], ["android", true]]) {
  device(platform);
  docs.clear();
  person = GIL;
  globalThis.TTW_APP.tooYoung = async () => { log.push(["age"]); return answer; };
  out.young.push([await code(account.signIn()), platform === "ios" ? await code(account.signIn("apple")) : null, steps()]);
}
device("ios");
person = ANNA;
known("a1");
await account.signIn("apple");
globalThis.TTW_APP.tooYoung = async () => { log.push(["age"]); return true; };
steps();
out.youngDelete = [await code(account.deleteAccount()), steps(), left()];
console.log(JSON.stringify(out));
