// tests/test_account.py 가 부른다: 졸업 요건 자료 맞추기(web/js/account.js sync 의 grad, update168)를 가짜 Firebase(메모리 안의 인증·문서)로 돌려 JSON 으로 찍는다.
// 기기 둘(A, B)은 저장소 둘이고 계정은 하나다. 켜는 날(GRAD_SYNC_FROM)은 시험에서 configure 로 준다. 규칙은 따로 시험한다(rules_test.mjs)
import * as account from "../web/js/account.js";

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
const fsM = {
  getFirestore: () => ({}),
  doc: (first, ...p) => ({ path: pathOf(first, p) }),
  collection: (first, ...p) => ({ path: pathOf(first, p) }),
  where: (field, op, value) => ({ field, op, value }),
  query: (col, ...conds) => ({ path: col.path, conds }),
  getDoc: async (ref) => { const d = docs.get(ref.path); return { exists: () => d !== undefined, data: () => (d === undefined ? undefined : JSON.parse(JSON.stringify(d))), id: ref.path.split("/").pop() }; },
  getDocs: async (q) => ({
    docs: [...docs.entries()]
      .filter(([k, v]) => k.startsWith(`${q.path}/`) && !k.slice(q.path.length + 1).includes("/") && (q.conds || []).every((c) => v[c.field] === c.value))
      .map(([k, v]) => ({ id: k.split("/").pop(), data: () => v, ref: { path: k } })),
  }),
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
const serverGrad = () => { const u = docs.get("users/me"); return u && u.grad ? u.grad : null; };
const grades = (st) => (st.get("grad") || {}).grades || {};

const GRAD_A = { v: 1, view: "taken", grades: { "2025-1|M1": "A+", "2025-1|M2": "B0" }, dropped: {}, manual: [{ id: "m1", name: "교환 과목", credits: 3, cls: "교양", term: "2025-S" }],
  versions: {}, target: 4.0, checks: {}, gpaOk: { all: false, major: false }, rowOk: {}, teps: { scale: "new", score: "412" } };
const DEPT_A = { v: 1, major: { id: "p-animal", entry: null }, others: [], year: 2025, grade: 1, gradeYear: 2026, name: "동물생명공학전공", names: [] };

// 1. 켜는 날이 없으면(지금) 서버에 아무것도 안 간다
account.configure({ sdk: { app: { initializeApp: () => ({}) }, auth: authM, firestore: fsM }, config: { apiKey: "k", projectId: "p" }, connect: async () => {}, gradSyncFrom: null });
nextUser = { uid: "me", email: "me@example.com", displayName: "나" };
await account.signIn();
const A = memStore({ grad: GRAD_A, dept: DEPT_A });
const off = await account.sync(A);
out.off = { grad: off.grad, server: serverGrad(), key: A.get("gradSync") };

// 2. 켠 뒤: A 는 이미 넣은 자료가 있어 처음 올리기 전에 묻는다(gradAsk, 그동안 서버에 안 감, 법무 12/2 ②). [맞추기]를 고르면 올린다
// (마지막으로 본 화면 view 와 판 v 는 안 감, grad 칸만 통째로)
account.configure({ sdk: { app: { initializeApp: () => ({}) }, auth: authM, firestore: fsM }, config: { apiKey: "k", projectId: "p" }, connect: async () => {}, gradSyncFrom: "2020-01-01" });
await account.signIn();
const ask = await account.sync(A);
out.ask = { gradAsk: ask.gradAsk, grad: ask.grad, server: serverGrad(), choice: await account.gradSyncChoice(A) };
out.setSync = await account.setGradSync(A, "sync");
const up = await account.sync(A);
out.upload0 = { gradAsk: up.gradAsk, choice: await account.gradSyncChoice(A) };
const s1 = serverGrad();
out.upload = { grad: up.grad, keys: Object.keys(s1).sort(), gradKeys: Object.keys(s1.grad).sort(), dept: s1.dept.name, view: "view" in s1.grad, v: "v" in s1.grad,
  write: writes.filter((w) => w.path === "users/me").pop() };

// 3. 새 기기 B(아무것도 없음): 서버 것을 받는다(학과와 학번도)
const B = memStore({});
const down = await account.sync(B);
out.download = { gradAsk: down.gradAsk, choice: await account.gradSyncChoice(B), grad: down.grad, grades: grades(B), dept: (B.get("dept") || {}).name, view: (B.get("grad") || {}).view, v: (B.get("grad") || {}).v, teps: (B.get("grad") || {}).teps };

// 4. B 에서 성적 하나를 지우고 하나를 넣으면(서버는 그대로) B 것이 올라가고, 지운 것도 서버에서 빠진다
const gB = B.get("grad"); delete gB.grades["2025-1|M2"]; gB.grades["2025-2|M3"] = "A0"; B.set("grad", gB);
const upB = await account.sync(B);
out.bUpload = { grad: upB.grad, server: Object.keys(serverGrad().grad.grades).sort() };

// 5. A(그동안 안 바꿈)는 B 것을 받는다: 지운 성적이 A 에서도 빠진다. view 는 A 의 것 그대로
const downA = await account.sync(A);
out.aDownload = { grad: downA.grad, grades: Object.keys(grades(A)).sort(), view: A.get("grad").view };

// 6. 둘 다 바꾸면(A 는 X, B 는 Y) 먼저 맞춘 A 가 올리고, 나중 B 는 칸마다 합친다(겹치는 열쇠는 이 기기 것). 다시 A 가 받으면 같아진다
const gA = A.get("grad"); gA.grades["2026-1|X"] = "B+"; gA.grades["2025-1|M1"] = "A0"; A.set("grad", gA);
const gB2 = B.get("grad"); gB2.grades["2026-1|Y"] = "C+"; B.set("grad", gB2);
await account.sync(A);
const mB = await account.sync(B);
const mA = await account.sync(A);
out.merge = { b: mB.grad, a: mA.grad, server: serverGrad().grad.grades, same: JSON.stringify(grades(A)) === JSON.stringify(grades(B)) };

// 6-1. 처음 맞추는 기기 C(자기 성적이 있음): 지난번 맞춘 값이 없으니 둘을 다 남기고, 겹치면 C 것
const C = memStore({ grad: { v: 1, view: "req", grades: { "2024-2|Z": "B+", "2025-1|M1": "F" } } });
const firstAsk = await account.sync(C);
await account.setGradSync(C, "sync");
const first = await account.sync(C);
out.firstAsk = firstAsk.gradAsk;
out.firstDevice = { grad: first.grad, grades: grades(C), dept: (C.get("dept") || {}).name, server: serverGrad().grad.grades };
await account.sync(A);
await account.sync(B);

// 7. 그대로면 다시 쓰지 않는다
const before = writes.length;
const again = await account.sync(A);
out.noop = { grad: again.grad, wrote: writes.slice(before).filter((w) => w.keys.includes("grad")).length };

// 7-1. [이 기기에만]을 고른 기기 D 는 묻지도, 올리지도, 받지도 않는다
const D = memStore({ grad: { v: 1, view: "req", grades: { "2023-1|Q": "A+" } } });
await account.sync(D);
await account.setGradSync(D, "local");
const dSync = await account.sync(D);
out.local = { gradAsk: dSync.gradAsk, grad: dSync.grad, server: "2023-1|Q" in serverGrad().grad.grades, grades: Object.keys(grades(D)) };
// 7-2. 나중에 A 가 [이 기기에만]으로 바꾸며 서버 것도 지우면 서버의 grad 칸이 없어지고 A 의 맞추기 기록도 지운다
await account.setGradSync(A, "local", { removeServer: true });
out.removed = { server: serverGrad(), key: A.get("gradSync"), choice: await account.gradSyncChoice(A), users: docs.has("users/me") };
await account.setGradSync(A, "sync");

// 8. forget 은 맞추기 기록(gradSync)도 지운다. 계정을 지우면 users 문서와 같이 서버의 졸업 요건 자료도 없다
account.forget(A);
out.forgot = A.get("gradSync");
await account.deleteAccount({ store: A });
out.deleted = docs.has("users/me");
console.log(JSON.stringify(out));
