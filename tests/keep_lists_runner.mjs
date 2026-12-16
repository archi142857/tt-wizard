// tests/test_account.py 가 부른다: 맞추는 사이에 화면에서 고쳐도 시간표가 사라지지 않나(web/js/account.js syncNow, sync.js keepEdits, update201). 가짜 Firebase(fake_firebase.mjs)로 돌려 JSON 으로 찍는다.
// 화면은 app.js 처럼 보던 학기의 목록을 들고 있다가 고칠 때마다 통째로 적고, sync 가 끝나 그 학기가 바뀌었다고 할 때만 다시 읽는다.
// 한 번 맞추는 동안 서버에 닿는 자리마다(몇 번째인지 at) 그 바로 앞에 화면의 일, 끊김, 앱 꺼짐, 로그아웃을 끼워 본다
import * as there from "../web/js/account.js?other"; // 다른 기기
import * as T from "../web/js/timetables.js";
import { keepEdits } from "../web/js/sync.js";
import { fakeFirebase, memStore } from "./fake_firebase.mjs";

let opened = 0;
const newApp = () => import(`../web/js/account.js?${++opened}`); // 앱을 새로 켠 것
let here = await newApp(); // 이 기기

const SEM = "2026-2", KEY = `timetables@${SEM}`;
const day = (n) => new Date(Date.UTC(2026, 10, n)).toISOString();
const tt = (id, title, more = {}) => ({ v: 1, id, sem: SEM, title, created: day(1), updated: day(2), source: "manual", items: [], ...more });
const J = (v) => JSON.stringify(v), sorted = (o) => Object.fromEntries(Object.entries(o).sort());

class Device {
  constructor(acct, store) { this.acct = acct; this.store = store; this.read(); }
  stored() { return T.parseList(this.store.get(KEY) || [], SEM); }
  read() { this.list = this.stored(); }
  write(list) { this.list = list; if (list.length) this.store.set(KEY, T.serialize(list)); else this.store.remove(KEY); }
  rename(id, title) { this.write(this.list.map((t) => (t.id === id ? { ...t, title, updated: new Date().toISOString() } : t))); }
  add(id, title) { this.write([...this.list, tt(id, title, { updated: new Date().toISOString() })]); }
  drop(id) { this.was = this.list; this.write(T.deleteTimetable(this.list, id)); }
  undo() { this.write(this.was); }
  async sync() {
    try { const r = await this.acct.sync(this.store); if (r.changed.includes(SEM)) this.read(); return "ok"; } catch (e) { return e.code || String(e); }
  }
  titles() { return sorted(Object.fromEntries(this.stored().map((t) => [t.id, t.title]))); }
  same() { return J(T.serialize(this.list)) === J(T.serialize(this.stored())); }
}

const open = async (m, fake) => {
  m.configure({ sdk: fake.sdk, config: { apiKey: "k", projectId: "p" }, connect: async () => {}, gradSyncFrom: "2020-01-01", namesSyncFrom: "2020-01-01" });
  fake.user.next = { uid: "me", email: "me@example.com", displayName: "나" };
  await m.signIn();
};
/** 두 기기가 a, b, c, d 를 맞춰 두고, 다른 기기가 새 시간표 x 를 만들고 b 의 이름을 바꾸고 c 를 지워 올린 뒤. 이 기기(A)는 아직 모른다 */
async function ready() {
  const fake = fakeFirebase();
  fake.docs.set("users/me", { updated: { seconds: 0, nanoseconds: 1 } });
  for (const m of [here, there]) await open(m, fake);
  await here.setNick("영표");
  const A = new Device(here, memStore({ [KEY]: ["a", "b", "c", "d"].map((id, i) => tt(id, id, i ? {} : { primary: true })) })), B = new Device(there, memStore({}));
  await A.sync(); await B.sync();
  B.add("x", "다른 기기에서 만든 것"); B.rename("b", "다른 기기에서 고친 것"); B.drop("c");
  await B.sync();
  return { fake, A, B };
}
const alive = (docs) => sorted(Object.fromEntries([...docs].filter(([k, d]) => k.startsWith("users/me/timetables/") && !d.deleted).map(([k, d]) => [k.split("/").pop(), d.title])));

/**
 * first 를 하고 맞추는 동안 at 번째로 서버에 닿기 바로 앞에 act 를 한다. 그 자리에서 cut: 끊긴다, die: 앱이 꺼진다(그 맞추기는 거기서 멈추고 새로 켠 앱이 이어 쓴다), out: 로그아웃한다.
 * after: 끝나거나 멈춘 뒤에 할 일. → 다 맞춘 뒤의 두 기기와 서버. n: 서버에 닿은 수
 */
async function run(at, { first = null, act = null, cut = false, die = false, out = false, after = null } = {}) {
  const { fake, A, B } = await ready();
  if (first) first(A);
  let n = 0, dead = null;
  const died = new Promise((r) => { dead = r; });
  fake.net.before = async () => {
    if (++n !== at) return;
    if (act) act(A);
    if (cut) fake.net.offline = true;
    if (out) await here.signOut();
    if (die) { dead("꺼짐"); await new Promise(() => {}); }
  };
  const code = await Promise.race([A.sync(), died]);
  fake.net.before = null; fake.net.offline = false;
  const told = A.same(); // 맞추기가 끝났으면 화면과 기기가 같아야 한다(끊겼을 때도)
  if (die) { here = A.acct = await newApp(); await open(here, fake); A.read(); }
  if (out) await open(here, fake);
  if (after) after(A);
  for (const d of [A, B, A]) await d.sync();
  return { code, n, told, same: A.same() && B.same(), A: A.titles(), B: B.titles(), server: alive(fake.docs) };
}
/** 서버에 닿는 자리마다 해 보고, 바라는 것과 다른 자리만 모은다 */
async function everywhere(opts, want) {
  const bad = []; let at = 1;
  for (; at < 30; at++) {
    const r = await run(at, opts);
    if (r.n < at) break;
    if (!(r.told && r.same && [r.A, r.B, r.server].every((x) => J(x) === J(sorted(want))))) bad.push({ at, ...r });
  }
  return { places: at - 1, bad };
}

const out = {};
const base = { a: "a", b: "다른 기기에서 고친 것", d: "d", x: "다른 기기에서 만든 것" };
const { d: gone, ...without } = base;
out.plain = await everywhere({}, base);
// 맞추는 사이에 고치기, 만들기, 지우기
out.edit = await everywhere({ act: (A) => A.rename("a", "맞추는 사이에 고침") }, { ...base, a: "맞추는 사이에 고침" });
out.make = await everywhere({ act: (A) => A.add("n", "맞추는 사이에 만듦") }, { ...base, n: "맞추는 사이에 만듦" });
out.drop = await everywhere({ act: (A) => A.drop("d") }, without);
// 지운 것이 올라가는 사이에 되돌리기, 만든 것이 올라가는 사이에 지우기
out.undo = await everywhere({ first: (A) => A.drop("d"), act: (A) => A.undo() }, base);
out.unmake = await everywhere({ first: (A) => A.add("n", "곧 지울 것"), act: (A) => A.drop("n") }, base);
// 끊긴 뒤에 고치기(화면은 받은 것을 아직 모른다)
out.cut = await everywhere({ cut: true }, base);
out.cutEdit = await everywhere({ cut: true, after: (A) => A.rename("a", "끊긴 뒤에 고침") }, { ...base, a: "끊긴 뒤에 고침" });
out.cutMake = await everywhere({ cut: true, after: (A) => A.add("n", "끊긴 뒤에 만듦") }, { ...base, n: "끊긴 뒤에 만듦" });
// 되돌리거나 지운 뒤에 앱이 꺼진다
out.dieUndo = await everywhere({ first: (A) => A.drop("d"), act: (A) => A.undo(), die: true }, base);
out.dieUnmake = await everywhere({ first: (A) => A.add("n", "곧 지울 것"), act: (A) => A.drop("n"), die: true }, base);
// 되돌린 뒤에 로그아웃한다(이 기기의 시간표는 남긴다)
out.outUndo = await everywhere({ first: (A) => A.drop("d"), act: (A) => A.undo(), out: true }, base);

/** 맞추는 사이에 로그아웃하고 이 기기의 시간표도 지운다: 기기는 빈 채로 남고, 다시 로그인하면 다 돌아온다 */
out.leave = { places: 0, bad: [] };
for (let at = 1; at < 30; at++) {
  const { fake, A, B } = await ready();
  A.rename("a", "올릴 것");
  let n = 0;
  fake.net.before = async () => { if (++n !== at) return; await here.signOut(); A.store.remove(KEY); here.forget(A.store); A.read(); };
  const code = await A.sync();
  fake.net.before = null;
  if (n < at) break;
  const empty = !A.store.keys().some((k) => k.startsWith("timetables@") || k === "syncKnown"), state = here.syncStatus().state;
  const want = { ...base, a: alive(fake.docs).a }; // 떠나기 전에 이미 올라갔을 수 있다
  await open(here, fake);
  for (const d of [A, B, A]) await d.sync();
  out.leave.places = at;
  if (code !== "SIGNED_OUT" || !empty || state !== "signedOut" || ![A.titles(), B.titles(), alive(fake.docs)].every((x) => J(x) === J(sorted(want)))) out.leave.bad.push({ at, code, empty, state, A: A.titles(), server: alive(fake.docs) });
}

/** 시간표는 맞췄는데 나머지(친구에게 붙인 이름을 올릴 때)에서 끊겼다: 받은 시간표를 화면에 알리고, 끊긴 것은 상태로 알린다. 다음 맞추기에서 이어 올린다 */
{
  const { fake, A } = await ready(), names = () => Object.keys(fake.docs.get("users/me").names || {});
  A.store.set("friendNames@me", { f1: { name: "형", base: "닉", at: day(3) } });
  fake.net.before = async (op, path) => { if (op === "commit" && path === "users/me") fake.net.offline = true; };
  const code = await A.sync();
  out.part = { code, state: here.syncStatus().state, titles: A.titles(), told: A.same(), names: names() };
  fake.net.before = null; fake.net.offline = false;
  await A.sync();
  out.partNext = [here.syncStatus().state, names()];
}

/** 저장 공간이 차서 받은 시간표가 안 적혔다: 맞췄다고 하지 않고, 자리가 나면 다시 받는다 */
{
  const { fake, A } = await ready();
  const set = A.store.set;
  A.store.set = (k, v) => { if (k !== KEY) set(k, v); };
  out.full = [await A.sync(), here.syncStatus().state];
  A.store.set = set;
  out.full.push(await A.sync(), J(A.titles()) === J(base) && J(alive(fake.docs)) === J(base));
}

/** 성적과 친구 이름: 다른 기기에서 고친 것을 받는 사이에 이 기기에서 넣은 것도 남는다 */
out.grades = []; out.names = [];
for (let at = 1; at <= 12; at++) {
  const { fake, A, B } = await ready();
  for (const [d, k] of [[A, "처음"], [B, "처음"]]) { d.store.set("grad", { v: 1, grades: { [k]: "A0" } }); await d.acct.setGradSync(d.store, "sync"); await d.sync(); }
  B.store.set("grad", { v: 1, grades: { 처음: "A0", "다른 기기": "B0" } }); B.store.set("friendNames@me", { f1: { name: "다른 기기", base: "닉", at: day(3) } });
  await B.sync();
  let n = 0;
  fake.net.before = async () => {
    if (++n !== at) return;
    const g = A.store.get("grad"); A.store.set("grad", { ...g, grades: { ...g.grades, "맞추는 사이": "C0" } });
    A.store.set("friendNames@me", { ...(A.store.get("friendNames@me") || {}), f2: { name: "맞추는 사이", base: "닉", at: day(4) } });
  };
  await A.sync();
  fake.net.before = null;
  if (n < at) break;
  for (const d of [A, B, A]) await d.sync();
  for (const d of [A, B]) { out.grades.push(Object.keys(d.store.get("grad").grades).sort().join()); out.names.push(Object.keys(d.store.get("friendNames@me") || {}).sort().join()); }
}
out.grades = [...new Set(out.grades)]; out.names = [...new Set(out.names)];

/** keepEdits: 그사이 고치거나 만든 것은 지금 것, 지운 것은 빼고, 나머지는 합친 것대로. 받은 것은 맨 뒤에 */
{
  const l = (...xs) => xs.map(([id, title]) => ({ id, title })), show = (list) => list.map((t) => `${t.id}${t.title}`).join(" ");
  const before = l(["a", 1], ["b", 1], ["c", 1], ["d", 1]), merged = l(["a", 2], ["b", 2], ["d", 1], ["x", 1]); // a, b 를 다른 기기가 고치고 c 를 지우고 x 를 만들었다
  out.keep = [before, l(["a", 9], ["b", 1], ["c", 1], ["d", 1]), l(["a", 1], ["b", 1], ["c", 9], ["d", 1]), l(["b", 1], ["c", 1], ["d", 1]), l(["a", 1], ["b", 1], ["c", 1], ["d", 1], ["n", 1]), []].map((now) => show(keepEdits(before, merged, now)));
}
process.stdout.write(JSON.stringify(out));
