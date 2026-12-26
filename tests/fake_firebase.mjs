// 맞추기 시험이 같이 쓰는 가짜 Firebase: 기억 안의 인증과 문서. 규칙은 보지 않는다(rules_test.mjs, account_e2e.mjs).
// 서버 시각은 쓸 때마다 커지고 한 번에 쓴 것끼리는 같다. 트랜잭션은 읽은 문서가 그사이 바뀌었거나 서버에 안 닿으면 처음부터 다시 하고, maxAttempts 번 안 되면 그 오류다(Firestore SDK 와 같게)
//   docs    'users/me' → 자료. 시험이 바로 보고, 고칠 때는 set 으로 새 것을 넣는다(그래야 그사이 바뀐 것으로 안다)
//   count   { reads, writes }  요금으로 세는 수: 문서마다 하나, 빈 목록도 읽기 하나
//   writes  쓴 차례대로 { path, keys, opts }
//   net     { offline, before, lost }  offline 이면 서버에 안 닿는다. before(op, path) 는 get, list, commit 바로 앞에 부른다(그 사이에 다른 기기의 일을 끼울 때).
//           lost() 가 참이면 쓴 것은 서버에 남고 답만 못 받는다
//   user    다음에 로그인할 사람(user.next = { uid, email, displayName })

const NOW = { now: true }, GONE = { gone: true }; // serverTimestamp(), deleteField()
const isMap = (v) => v && typeof v === "object" && !Array.isArray(v) && !("seconds" in v) && v !== NOW;
const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const fill = (v, at) => (v === NOW ? { seconds: at, nanoseconds: 0 } : Array.isArray(v) ? v.map((x) => fill(x, at)) : isMap(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x, at)])) : v);
const mergeInto = (a, b) => { const out = { ...a }; for (const [k, v] of Object.entries(b)) out[k] = isMap(v) && isMap(out[k]) ? mergeInto(out[k], v) : v; return out; };
const fail = (code) => Object.assign(new Error(code), { code, name: "FirebaseError" });

export function fakeFirebase() {
  const docs = new Map(), writes = [], count = { reads: 0, writes: 0 }, net = { offline: false, before: null, lost: null }, user = { next: null };
  const auth = { currentUser: null }, listeners = new Set();
  let clock = 0;

  const setUser = (u) => { auth.currentUser = u; for (const cb of listeners) cb(u); };
  const signIn = async () => { const u = { ...user.next }; setUser(u); return { user: u }; };
  const authM = {
    getAuth: () => auth, initializeAuth: () => auth, indexedDBLocalPersistence: {},
    GoogleAuthProvider: class { setCustomParameters() {} static credential(t) { return { t }; } },
    signInWithPopup: signIn, signInWithCredential: signIn,
    onAuthStateChanged: (a, cb) => { listeners.add(cb); cb(auth.currentUser); return () => listeners.delete(cb); },
    signOut: async () => setUser(null), deleteUser: async () => setUser(null),
  };

  const online = async (op, path) => {
    if (net.before) await net.before(op, path);
    if (net.offline) throw fail("unavailable");
  };
  const snap = (path, d = docs.get(path)) => ({ id: path.split("/").pop(), ref: { path }, exists: () => d !== undefined, data: () => copy(d) });
  const put = (path, data, opts, at) => {
    const v = copy(fill(data, at)), cur = docs.get(path) || {};
    if (opts && opts.mergeFields) docs.set(path, { ...cur, ...Object.fromEntries(opts.mergeFields.map((f) => [f, v[f]])) });
    else docs.set(path, opts && opts.merge ? mergeInto(cur, v) : v);
    writes.push({ path, keys: Object.keys(data).sort(), opts: Object.keys(opts || {}) });
  };
  const bag = () => { // 한 번에 쓸 것
    const ops = [];
    return { ops, set: (r, d, o) => { ops.push((at) => put(r.path, d, o, at)); }, delete: (r) => { ops.push(() => docs.delete(r.path)); } };
  };
  const apply = (ops) => {
    clock += 1;
    count.writes += ops.length;
    for (const f of ops) f(clock);
    if (net.lost && net.lost()) throw fail("unavailable");
  };
  const fits = (v, c) => (c.and ? c.and.every((x) => fits(v, x)) : c.or ? c.or.some((x) => fits(v, x)) : v[c.field] === c.value);
  const list = (q) => [...docs.entries()].filter(([k, v]) => k.startsWith(`${q.path}/`) && !k.slice(q.path.length + 1).includes("/") && (q.conds || []).every((c) => fits(v, c)));
  const at = (first, rest) => ({ path: [first && first.path, ...rest].filter(Boolean).join("/") });

  const fsM = {
    getFirestore: () => ({}), doc: (first, ...p) => at(first, p), collection: (first, ...p) => at(first, p),
    where: (field, op, value) => ({ field, op, value }), and: (...and) => ({ and }), or: (...or) => ({ or }), query: (col, ...conds) => ({ path: col.path, conds }),
    serverTimestamp: () => NOW, deleteField: () => GONE,
    getDocFromServer: async (ref) => { await online("get", ref.path); count.reads += 1; return snap(ref.path); },
    getDocsFromServer: async (q) => { await online("list", q.path); const rows = list(q); count.reads += Math.max(1, rows.length); return { docs: rows.map(([k]) => snap(k)) }; },
    getDocs: async (q) => (net.offline ? { docs: [], metadata: { fromCache: true } } : fsM.getDocsFromServer(q)), // 진짜 SDK 는 안 닿으면 오류 없이 빈 목록을 준다(account.js 는 …FromServer 만 쓴다)
    setDoc: async (ref, data, opts) => { await online("commit", ref.path); apply([(t) => put(ref.path, data, opts, t)]); },
    updateDoc: async (ref, data) => { // 적은 칸만 바꾸고, deleteField() 는 그 칸을 뗀다. 없는 문서는 만들지 않는다
      await online("commit", ref.path);
      if (!docs.has(ref.path)) throw fail("not-found");
      const gone = Object.keys(data).filter((k) => data[k] === GONE), kept = Object.fromEntries(Object.entries(data).filter(([k]) => !gone.includes(k)));
      apply([(t) => { put(ref.path, { ...docs.get(ref.path), ...fill(kept, t) }, null, t); for (const k of gone) delete docs.get(ref.path)[k]; }]);
    },
    deleteDoc: async (ref) => { await online("commit", ref.path); apply([() => docs.delete(ref.path)]); },
    writeBatch: () => { const b = bag(); return { ...b, commit: async () => { await online("commit", ""); apply(b.ops); } }; },
    runTransaction: async (db, run, { maxAttempts = 5 } = {}) => {
      for (let i = 1; ; i++) {
        const b = bag(), read = new Map();
        try {
          const r = await run({ ...b, get: async ({ path }) => { await online("get", path); count.reads += 1; read.set(path, docs.get(path)); return snap(path); } });
          await online("commit", "");
          if ([...read].some(([k, d]) => docs.get(k) !== d)) throw fail("aborted");
          apply(b.ops);
          return r;
        } catch (e) {
          if (e.name !== "FirebaseError" || !["aborted", "unavailable"].includes(e.code) || i >= maxAttempts) throw e; // run 이 던진 것(account.js 의 STALE 등)은 다시 하지 않는다
        }
      }
    },
  };
  return { docs, writes, count, net, user, auth, sdk: { app: { initializeApp: () => ({}) }, auth: authM, firestore: fsM } };
}

/** 기기 저장소(화면의 store 처럼 JSON 으로 둔다) */
export const memStore = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { get: (k) => (m.has(k) ? copy(m.get(k)) : null), set: (k, v) => m.set(k, copy(v)), keys: () => [...m.keys()], remove: (k) => m.delete(k) };
};
