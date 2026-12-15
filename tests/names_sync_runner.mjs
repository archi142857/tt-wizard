// tests/test_account.py 가 부른다: 친구에게 붙인 이름 맞추기(web/js/account.js sync 의 names, update174)를 가짜 Firebase(메모리 안의 인증, 문서)로 돌려 JSON 으로 찍는다.
// 기기 셋(A, B, C)은 저장소 셋이고 계정은 하나다. 켜는 날(NAMES_SYNC_FROM)은 시험에서 configure 로 준다. 규칙은 따로 시험한다(rules_test.mjs)
import * as account from "../web/js/account.js";
import { serialize } from "../web/js/timetables.js";
import { toServer } from "../web/js/sync.js";

const docs = new Map();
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
  deleteUser: async () => setUser(null),
};
const TS = { ts: true };
const pathOf = (first, rest) => [first && first.path ? first.path : null, ...rest].filter((x) => x !== null).join("/");
const writes = [];
let offline = false; // 서버에 안 닿을 때(update194): 진짜 SDK 의 getDocs 는 오류 없이 빈 목록을 준다. account.js 는 …FromServer 만 쓴다
const online = () => { if (offline) throw Object.assign(new Error("offline"), { code: "unavailable" }); };
const fsM = {
  getFirestore: () => ({}),
  doc: (first, ...p) => ({ path: pathOf(first, p) }),
  collection: (first, ...p) => ({ path: pathOf(first, p) }),
  where: (field, op, value) => ({ field, op, value }),
  query: (col, ...conds) => ({ path: col.path, conds }),
  getDocFromServer: async (ref) => { online(); const d = docs.get(ref.path); return { exists: () => d !== undefined, data: () => (d === undefined ? undefined : JSON.parse(JSON.stringify(d))), id: ref.path.split("/").pop() }; },
  getDocs: async (q) => (offline ? { docs: [], metadata: { fromCache: true } } : fsM.getDocsFromServer(q)),
  getDocsFromServer: async (q) => {
    online();
    return { docs: [...docs.entries()]
      .filter(([k, v]) => k.startsWith(`${q.path}/`) && !k.slice(q.path.length + 1).includes("/") && (q.conds || []).every((c) => v[c.field] === c.value))
      .map(([k, v]) => ({ id: k.split("/").pop(), data: () => v, ref: { path: k } })) };
  },
  setDoc: async (ref, data, opts) => {
    writes.push({ path: ref.path, keys: Object.keys(data).sort(), opts: opts ? Object.keys(opts) : [] });
    const cur = docs.get(ref.path) || {};
    if (opts && Array.isArray(opts.mergeFields)) { const next = { ...cur }; for (const f of opts.mergeFields) next[f] = JSON.parse(JSON.stringify(data[f])); docs.set(ref.path, next); }
    else docs.set(ref.path, opts && opts.merge ? { ...cur, ...data } : data);
  },
  updateDoc: async (ref, data) => {
    if (!docs.has(ref.path)) throw Object.assign(new Error("not-found"), { code: "not-found" });
    const next = { ...docs.get(ref.path) };
    for (const [k, v] of Object.entries(data)) { if (v && v.deleteField) delete next[k]; else next[k] = v; }
    docs.set(ref.path, next);
  },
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
  serverTimestamp: () => TS,
  deleteField: () => ({ deleteField: true }),
};
const memStore = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { get: (k) => (m.has(k) ? JSON.parse(JSON.stringify(m.get(k))) : null), set: (k, v) => m.set(k, JSON.parse(JSON.stringify(v))), keys: () => [...m.keys()], remove: (k) => m.delete(k) };
};
const out = {};
const sdk = { app: { initializeApp: () => ({}) }, auth: authM, firestore: fsM };
const cfg = (namesSyncFrom) => account.configure({ sdk, config: { apiKey: "k", projectId: "p" }, connect: async () => {}, namesSyncFrom });
const serverNames = () => { const u = docs.get("users/me"); return u && "names" in u ? u.names : null; };
const KEY = "friendNames@me", SKEY = "friendNamesSync@me";
const n = (name, base, at) => ({ name, base, at });
docs.set("users/me", { updated: TS });

// 1. 켜는 날 전(지금 null)에는 기기에만
cfg(null);
nextUser = { uid: "me", email: "me@example.com", displayName: "나" };
await account.signIn();
const A = memStore({ [KEY]: { f1: n("철수형", "철수", "2026-12-10T01:00:00Z"), f2: n("민수", "민수2", "2026-12-10T01:00:00Z") } });
const off = await account.sync(A);
out.off = { names: off.names, server: serverNames(), key: A.get(SKEY) };

// 2. 켠 뒤: A 의 이름이 서버 names 칸으로(그 칸과 updated 만 쓴다)
cfg("2000-01-01");
await account.signIn();
writes.length = 0;
const up = await account.sync(A);
out.up = { names: up.names, server: serverNames(), base: A.get(SKEY), writes: writes.filter((w) => w.path === "users/me") };
const again = await account.sync(A);
out.again = { names: again.names, writes: writes.filter((w) => w.path === "users/me").length }; // 같으면 다시 안 씀

// 3. 새 기기 B 는 받는다
const B = memStore({});
const down = await account.sync(B);
out.down = { names: down.names, b: B.get(KEY) };

// 4. A 에서 이름을 바꾸고(f1), B 에서 지우면(f2) 서로 옮겨 간다
A.set(KEY, { ...A.get(KEY), f1: n("철수 선배", "철수", "2026-12-10T02:00:00Z") });
await account.sync(A);
const bGet = await account.sync(B);
const bNow = B.get(KEY); delete bNow.f2; B.set(KEY, bNow);
await account.sync(B);
const aGet = await account.sync(A);
out.move = { b: bGet.names, a: aGet.names, aNames: A.get(KEY), server: serverNames() };

// 5. 둘 다 같은 친구 이름을 고치면 at 이 나중인 것
A.set(KEY, { ...A.get(KEY), f1: n("에이 이름", "철수", "2026-12-10T03:00:00Z") });
B.set(KEY, { ...B.get(KEY), f1: n("비 이름", "철수", "2026-12-10T04:00:00Z") });
await account.sync(A);
await account.sync(B);
await account.sync(A);
out.both = { a: A.get(KEY).f1.name, b: B.get(KEY).f1.name, server: serverNames().f1.name };

// 6. 처음 맞추는 기기 C(옛 이름이 남아 있음): 둘 다 남기고 겹치면 at 이 나중인 것
const C = memStore({ [KEY]: { f1: n("옛 이름", "철수", "2026-12-01T00:00:00Z"), f3: n("수진이", "수진", "2026-12-02T00:00:00Z") } });
const first = await account.sync(C);
out.first = { names: first.names, c: C.get(KEY), server: Object.keys(serverNames()).sort() };

// 7. 서버 값이 이상해도 다듬어 받는다(보이지 않는 글자, 12자 넘음, 빈 이름, 꼴이 아닌 것)
docs.set("users/me", { ...docs.get("users/me"), names: { f1: n("\u200b긴긴긴긴긴긴긴긴긴긴긴긴긴긴", "철수", "2026-12-11T00:00:00Z"), f4: n("   ", "x", "2026-12-11T00:00:00Z"), f5: "글" } });
const D = memStore({});
await account.sync(D);
out.clean = D.get(KEY);

out.cleanServer = serverNames(); // 다듬은 것으로 다시 씀

// 8. 친구가 아니게 된 이름(f3)과 친구가 닉네임을 바꾼 이름(f6)은 friends({ store }) 가 기기에서 빼고 다음 sync 에서 서버에서도 빠진다
// (처리방침 제4조 '친구가 닉네임을 변경하거나 친구 관계가 끊어진 것이 확인되면 삭제')
docs.set("profiles/f1", { nick: "철수", tag: "111111" });
docs.set("profiles/f3", { nick: "수진", tag: "333333" });
docs.set("profiles/f6", { nick: "새 닉네임", tag: "666666" });
docs.set("requests/me_f1", { from: "me", to: "f1", state: "accepted" });
docs.set("requests/f6_me", { from: "f6", to: "me", state: "accepted" });
docs.set("users/me", { ...docs.get("users/me"), names: { f1: n("철수형", "철수", "2026-12-12T00:00:00Z"), f3: n("수진이", "수진", "2026-12-12T00:00:00Z"),
  f6: n("육이", "옛 닉네임", "2026-12-12T00:00:00Z") } });
const E = memStore({});
await account.sync(E);
const before = Object.keys(E.get(KEY)).sort();
const fr = await account.friends({ store: E });
await account.sync(E);
out.prune = { before, aliases: fr.friends.map((f) => [f.uid, f.alias]), e: Object.keys(E.get(KEY) || {}).sort(), server: Object.keys(serverNames()).sort() };

// 9. 서버에 안 닿을 때(update194, QA 12/15): 빈 목록을 믿고 이 기기 시간표를 모두 다시 올리면, 다시 이어졌을 때 다른 기기에서 고친 것을 덮어쓴다. 아무것도 쓰지 않고 OFFLINE
const tt = (title, updated) => ({ v: 1, id: "t1", sem: "2026-2", title, created: "2026-12-12T00:00:00.000Z", updated, source: "manual", items: [], primary: true });
const F9 = memStore({ "timetables@2026-2": serialize([tt("처음 이름", "2026-12-12T00:00:00.000Z")]) });
await account.sync(F9);
docs.set("users/me/timetables/t1", toServer(tt("다른 기기에서 고친 이름", "2026-12-13T00:00:00.000Z")));
offline = true;
writes.length = 0;
const off9 = await account.sync(F9).then(() => "ok", (e) => e.code);
out.offline = { code: off9, state: account.syncStatus().state, writes: writes.length, title: F9.get("timetables@2026-2")[0].title };
offline = false;
await account.sync(F9);
out.backOnline = { title: F9.get("timetables@2026-2")[0].title, server: docs.get("users/me/timetables/t1").title, state: account.syncStatus().state };
console.log(JSON.stringify(out));
