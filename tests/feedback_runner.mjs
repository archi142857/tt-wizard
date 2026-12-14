// tests/test_account.py 가 부른다: 의견 보내기(web/js/account.js sendFeedback, update176)를 가짜 Firestore(메모리, 트랜잭션)로 돌려 JSON 으로 찍는다.
// 가짜는 규칙의 한 시간 칸(feedbackLimit/all)을 서버 시각(now + skew)으로 다시 본다. 규칙 자체는 rules_test.mjs 가 에뮬레이터로 본다
import * as account from "../web/js/account.js";

const docs = new Map();
let skew = 0, offline = false, ids = 0;
const now = () => Date.now() + skew; // 서버 시각
const TS = { ts: true };
const stamp = (ms) => ({ toMillis: () => ms, ms });
const fsM = {
  getFirestore: () => ({}),
  collection: (db, name) => ({ path: name }),
  doc: (first, ...p) => (first && first.path && !p.length ? { path: `${first.path}/auto${++ids}`, id: `auto${ids}` } : { path: p.join("/"), id: p[p.length - 1] }),
  serverTimestamp: () => TS,
  runTransaction: async (db, fn) => {
    if (offline) throw Object.assign(new Error("unavailable"), { code: "unavailable" });
    const sets = [];
    const tx = {
      get: async (ref) => { const d = docs.get(ref.path); return { exists: () => d !== undefined, data: () => d }; },
      set: (ref, data) => sets.push([ref, data]),
    };
    await fn(tx);
    const t = now(), fix = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v === TS ? stamp(t) : v]));
    // 규칙의 칸 검사(feedbackWindowOk): 지난 칸의 60분 안이면 같은 w 에 k+1(30 까지), 아니면 지금 시각 w 에 k 1
    const gate = sets.find(([r]) => r.path === "feedbackLimit/all");
    if (gate) {
      const cur = docs.get("feedbackLimit/all"), d = gate[1];
      const ok = cur && t < cur.w.ms + 3600e3 ? d.w === cur.w && d.k === cur.k + 1 && d.k <= 30 : d.w === TS && d.k === 1;
      if (!ok) throw Object.assign(new Error("permission-denied"), { code: "permission-denied" });
    }
    for (const [r, d] of sets) docs.set(r.path, fix(d));
  },
};
const authM = { getAuth: () => ({ currentUser: null }), initializeAuth: () => ({ currentUser: null }), indexedDBLocalPersistence: {} };
const sdk = { app: { initializeApp: () => ({}) }, auth: authM, firestore: fsM };
const cfg = (feedbackFrom) => account.configure({ sdk, config: { apiKey: "k", projectId: "p" }, connect: async () => {}, feedbackFrom });
const tryCode = async (f) => { try { return await f(); } catch (e) { return { code: e.code }; } };
const out = {};
const msg = { kind: "bug", title: "[버그] 시간표가 안 보여요", what: "  내 시간표 탭이 비어 있어요  ", app: "0.12.4 · Android 14 · 앱 · 2026년 2학기" };

// 1. 켜는 날 전(null)에는 OFF, 켠 뒤에는 보낸다(계정, uid 없이 네 칸과 서버 시각)
cfg(null);
out.off = [account.feedbackOn(), await tryCode(() => account.sendFeedback(msg))];
cfg("2000-01-01");
const sent = await account.sendFeedback(msg);
const saved = docs.get(`feedback/${sent.id}`), gate = docs.get("feedbackLimit/all");
out.sent = { on: account.feedbackOn(), keys: Object.keys(saved).sort(), what: saved.what, at: saved.at.ms > 0, gate: [gate.k, gate.last === sent.id] };
// 2. 고르기: 모르는 종류, 빈 내용, 길이 자르기
out.bad = [await tryCode(() => account.sendFeedback({ ...msg, kind: "praise" })), await tryCode(() => account.sendFeedback({ ...msg, what: "   " }))];
const long = await account.sendFeedback({ kind: "idea", title: "가".repeat(80), what: "나".repeat(700), app: "다".repeat(200) });
const l = docs.get(`feedback/${long.id}`);
out.cut = [l.title.length, l.what.length, l.app.length, docs.get("feedbackLimit/all").k];
// 2-1. 출처 알려 주기(update180): 첫 줄이 문서 주소여야 하고, 나머지는 같은 길
const src = { kind: "source", title: "[출처] 동물생명공학전공 · 졸업논문", what: "https://animalbiotech.snu.ac.kr/졸업요건.pdf\n\n3쪽 표에 논문 과목이 적혀 있어요", app: msg.app };
docs.delete("feedbackLimit/all");
const s1 = docs.get(`feedback/${(await account.sendFeedback(src)).id}`);
out.source = [s1.kind, s1.title, s1.what === src.what, (await account.sendFeedback({ ...src, what: "http://a.snu.ac.kr" })).id !== undefined,
  ...(await Promise.all(["3쪽 표를 봐 주세요 https://a.snu.ac.kr", "a.snu.ac.kr/b", "https://", "javascript://a.b"].map((what) => tryCode(() => account.sendFeedback({ ...src, what }))))).map((x) => x.code)];
// 3. 한 시간 칸이 차면 LIMIT, 칸이 지나면 새 칸
docs.set("feedbackLimit/all", { w: stamp(now() - 10 * 60e3), k: 30, last: "x" });
out.limit = await tryCode(() => account.sendFeedback(msg));
docs.set("feedbackLimit/all", { w: stamp(now() - 61 * 60e3), k: 30, last: "x" });
await account.sendFeedback(msg);
out.newWindow = docs.get("feedbackLimit/all").k;
// 4. 기기 시계가 틀려도: 기기는 칸이 지났다고 보는데 서버는 아직 칸 안(첫 시도가 막히면 다른 쪽으로 한 번 더)
docs.set("feedbackLimit/all", { w: stamp(now() - 50 * 60e3), k: 5, last: "x" });
skew = -20 * 60e3; // 서버가 기기보다 20분 늦다: 기기 기준 70분 지났지만 서버 기준 50분
await account.sendFeedback(msg);
out.skew = docs.get("feedbackLimit/all").k;
skew = 0;
// 5. 연결이 없으면 OFFLINE
offline = true;
out.offline = await tryCode(() => account.sendFeedback(msg));
offline = false;
Object.defineProperty(globalThis, "navigator", { value: { onLine: false }, configurable: true }); // 노드 22 의 navigator 는 읽기만 되는 속성이라 바꿔 끼운다
out.navOffline = await tryCode(() => account.sendFeedback(msg));
console.log(JSON.stringify(out));
