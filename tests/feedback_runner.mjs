// tests/test_account.py 가 부른다: 의견 보내기(web/js/account.js sendFeedback, update176)를 가짜 Firestore(메모리, 트랜잭션)로 돌려 JSON 으로 찍는다.
// 가짜는 규칙의 한 시간 칸(feedbackLimit/all)을 서버 시각(now + skew)으로, 이미지 의견의 수(feedbackLimit/img, update256)를 하나씩 느는지로 다시 본다. 규칙 자체는 rules_test.mjs 가 에뮬레이터로 본다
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
  Bytes: { fromUint8Array: (u) => ({ raw: [...u] }) },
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
    const room = sets.find(([r]) => r.path === "feedbackLimit/img"), msg = sets.find(([r]) => r.path.startsWith("feedback/"))[1]; // 규칙의 imagesOk 와 match feedbackLimit/img
    const kept = docs.get("feedbackLimit/img");
    if (Boolean(room) !== Boolean(msg.imgs) || (room && !(room[1].k === (kept ? kept.k + 1 : 1) && room[1].k <= 10 && room[1].last === gate[1].last))) {
      throw Object.assign(new Error("permission-denied"), { code: "permission-denied" });
    }
    for (const [r, d] of sets) docs.set(r.path, fix(d));
  },
};
const authM = { getAuth: () => ({ currentUser: null }), initializeAuth: () => ({ currentUser: null }), indexedDBLocalPersistence: {} };
const sdk = { app: { initializeApp: () => ({}) }, auth: authM, firestore: fsM };
const cfg = (feedbackFrom, feedbackImagesFrom) => account.configure({ sdk, config: { apiKey: "k", projectId: "p" }, connect: async () => {}, feedbackFrom, feedbackImagesFrom });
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
// 4-1. 이미지(update256): 켜는 날 전에는 못 붙인다. 켜면 의견 문서에 바이트로 같이 두고 아직 안 옮긴 수를 하나 늘린다
const jpeg = (n, type = "image/jpeg") => new Blob([new Uint8Array(n).fill(7)], { type });
const withPics = (images, over = {}) => account.sendFeedback({ ...msg, ...over, images });
docs.delete("feedbackLimit/all");
out.imagesOff = [account.feedbackImagesOn(), await tryCode(() => withPics([jpeg(3)]))];
cfg("2000-01-01", "2999-01-01");
out.imagesLater = [account.feedbackImagesOn(), await tryCode(() => withPics([jpeg(3)]))];
cfg("2999-01-01", "2000-01-01"); // 의견 보내기보다 먼저 켜지지 않는다
out.imagesAlone = account.feedbackImagesOn();
cfg("2000-01-01", "2000-01-01");
const p1 = await withPics([jpeg(3), jpeg(200000)]), d1 = docs.get(`feedback/${p1.id}`), r1 = { ...docs.get("feedbackLimit/img") };
const p2 = await withPics([jpeg(1)], { kind: "idea" }), r2 = { ...docs.get("feedbackLimit/img") };
const plain = docs.get(`feedback/${(await account.sendFeedback(msg)).id}`);
out.images = { on: ["bug", "idea", "source", "praise"].map((k) => account.feedbackImagesOn(k)), sizes: d1.imgs.map((x) => x.raw.length), first: d1.imgs[0].raw, room: [r1.k, r1.last === p1.id, r2.k, r2.last === p2.id, docs.get("feedbackLimit/img").k],
  hour: docs.get("feedbackLimit/all").k, plain: "imgs" in plain };
out.imagesBad = [];
for (const [pics, over] of [[[jpeg(1), jpeg(1), jpeg(1), jpeg(1)]], [[jpeg(200001)]], [[jpeg(0)]], [[jpeg(3, "image/png")]], [["글"]], [[null]], [[jpeg(3)], { kind: "source", what: "https://a.snu.ac.kr" }]]) {
  out.imagesBad.push((await tryCode(() => withPics(pics, over))).code);
}
docs.set("feedbackLimit/img", { k: 10, last: "x" });
out.imagesFull = [(await tryCode(() => withPics([jpeg(3)]))).code, Boolean((await account.sendFeedback(msg)).id)]; // 글만은 보낼 수 있다
docs.delete("feedbackLimit/img"); // 옮기는 작업이 다 옮겼다
await withPics([jpeg(3)]);
docs.set("feedbackLimit/all", { w: stamp(now() - 50 * 60e3), k: 5, last: "x" });
skew = -20 * 60e3; // 기기 시계가 틀려 한 번 더 할 때도 수는 하나만 는다
await withPics([jpeg(3)]);
skew = 0;
out.imagesAgain = [docs.get("feedbackLimit/img").k, docs.get("feedbackLimit/all").k];
// 4-2. 아이폰 앱은 사진 고르기가 든 판부터, 안드로이드 앱은 바로
const inShell = (platform, app) => { globalThis.Capacitor = { isNativePlatform: () => true, getPlatform: () => platform }; globalThis.TTW_APP = app; const on = account.feedbackImagesOn(); delete globalThis.Capacitor; delete globalThis.TTW_APP; return on; };
out.imagesShell = [inShell("ios", undefined), inShell("ios", { canPickImages: false }), inShell("ios", { canPickImages: true }), inShell("android", {})];
// 4-3. 그림 줄이기: 앞의 크기부터 해 보고 한 장의 바이트 안에 드는 첫 것. 화면 대신 가짜 그림과 캔버스로 본다(진짜 브라우저로는 따로 봤다, docs/feedback.md 2-4절)
const real = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
let shot = {}, urls = 0, drawn = [], canvas = null;
URL.createObjectURL = () => { urls += 1; return "blob:x"; };
URL.revokeObjectURL = () => { urls -= 1; };
globalThis.Image = class { get complete() { return !shot.loading; } get naturalWidth() { return shot.w; } get naturalHeight() { return shot.h; } async decode() { if (shot.broken) throw new Error("EncodingError"); } };
globalThis.document = { createElement: () => (canvas = { getContext: () => ({ fillRect() { drawn.push(`${this.fillStyle}`); }, drawImage() { drawn.push(`${canvas.width}x${canvas.height}`); }, getImageData: () => ({ data: Uint8ClampedArray.of(255, 255, 255, 255, shot.white ? 255 : 90, 255, 255, 255) }) }),
  // toBlob 은 없다: 안드로이드 앱에서 4초씩 걸린다(update266)
  toDataURL(type, q) { return shot.blank ? "data:," : `data:${type};base64,${Buffer.alloc(Math.round(this.width * this.height * shot.perPixel * q), 231).toString("base64")}`; } }) };
const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());
const shrink = async (s) => {
  shot = s; drawn = [];
  const r = await tryCode(() => account.feedbackImage(jpeg(5, "image/png")));
  return r.code ? [r.code, urls, canvas.width] : [r.width, r.height, r.blob.size, r.blob.type, [...new Set(await bytesOf(r.blob))].join(), drawn.length / 2, new Set(drawn.filter((x) => x.startsWith("#"))).size, urls, canvas.width];
};
out.shrink = { phone: await shrink({ w: 1080, h: 2340, perPixel: 0.07 }), photo: await shrink({ w: 4000, h: 3000, perPixel: 0.3 }), small: await shrink({ w: 300, h: 200, perPixel: 0.5 }),
  long: await shrink({ w: 1080, h: 60000, perPixel: 0.05 }), noise: await shrink({ w: 4000, h: 3000, perPixel: 3 }), broken: await shrink({ w: 0, h: 0, perPixel: 1, broken: true }),
  refused: await shrink({ w: 1080, h: 2340, perPixel: 0.07, broken: true }), half: await shrink({ w: 1080, h: 2340, perPixel: 0.07, broken: true, loading: true }), // 다 불러왔는데 decode() 만 실패하면 그려 본다(update272)
  white: await shrink({ w: 1080, h: 2340, perPixel: 0.07, broken: true, white: true }), paper: await shrink({ w: 1080, h: 2340, perPixel: 0.07, white: true }), // 그려 보니 비었으면 막는다. decode() 가 된 하얀 그림은 그대로 보낸다
  empty: await shrink({ w: 0, h: 0, perPixel: 1 }),
  full: await shrink({ w: 1000, h: 1000, perPixel: 0.25 }), over: await shrink({ w: 1000, h: 1000, perPixel: 0.25000125 }), blank: await shrink({ w: 1080, h: 2340, blank: true }) }; // blank: 캔버스를 그리지 못했다(기기의 메모리가 모자랄 때)
Object.assign(URL, { createObjectURL: real.create, revokeObjectURL: real.revoke });
delete globalThis.Image;
delete globalThis.document;
// 5. 연결이 없으면 OFFLINE
offline = true;
out.offline = await tryCode(() => account.sendFeedback(msg));
out.imagesOffline = await tryCode(() => withPics([jpeg(3)]));
offline = false;
Object.defineProperty(globalThis, "navigator", { value: { onLine: false }, configurable: true }); // 노드 22 의 navigator 는 읽기만 되는 속성이라 바꿔 끼운다
out.navOffline = await tryCode(() => account.sendFeedback(msg));
console.log(JSON.stringify(out));
