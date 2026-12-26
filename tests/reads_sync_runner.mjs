// tests/test_account.py 가 부른다: 서버에서 덜 읽기(web/js/account.js syncNow, update200)를 가짜 Firebase(fake_firebase.mjs)로 돌려 JSON 으로 찍는다.
// 무엇을 할 때 문서를 몇 번 읽고 쓰는지, 덜 읽어도 다른 기기와 옛 앱이 고친 것을 놓치지 않는지, 읽고 쓰는 사이에 다른 기기나 탭, 로그아웃이 끼어들어도 되는지 본다
import * as account from "../web/js/account.js";
import * as other from "../web/js/account.js?other"; // 다른 기기나 탭의 화면: 모듈이 따로다(한 화면 안에서는 맞추기를 하나씩 차례로 한다)
import { serialize } from "../web/js/timetables.js";
import { toServer } from "../web/js/sync.js";
import { fakeFirebase, memStore } from "./fake_firebase.mjs";

const { docs, count, net, user, auth, sdk } = fakeFirebase();
const realNow = Date.now;
let skew = 0;
Date.now = () => realNow() + skew; // 하루나 1분이 지난 것으로 볼 때
const out = {};
const LIST = (sem) => `timetables@${sem}`;
const day = (n) => new Date(Date.UTC(2026, 11, n)).toISOString();
const item = (course) => ({ course, no: "001", name: `과목 ${course}`, instructor: "", base: [[0, 540, 615, "500", "101"]], color: 1 });
const tt = (id, sem, title, updated, more = {}) => ({ v: 1, id, sem, title, created: day(1), updated, source: "manual", items: [item(`M.${id}`)], ...more });
const put = (st, sem, list) => st.set(LIST(sem), serialize(list));
const edit = (st, sem, id, change) => put(st, sem, st.get(LIST(sem)).map((t) => (t.id === id ? { ...t, ...change } : t)));
const titles = (st) => Object.fromEntries(st.keys().filter((k) => k.startsWith("timetables@")).flatMap((k) => st.get(k).map((t) => [t.id, t.title])));
const onServer = () => Object.fromEntries([...docs].filter(([k]) => k.startsWith("users/me/timetables/")).map(([k, d]) => [k.split("/").pop(), d.deleted ? null : d.title]));
const copies = () => [...docs.keys()].filter((k) => k.startsWith("shared/me/terms/")).map((k) => k.split("/").pop()).sort();
/** 일 하나를 하는 동안 읽고 쓴 수 [읽기, 쓰기] */
const bill = async (f) => { const r = count.reads, w = count.writes; await f(); return [count.reads - r, count.writes - w]; };
/** f 를 하는 동안 처음 쓰기 바로 앞에 other 를 끼운다(다른 기기가 그 사이에 맞춘다) */
const between = async (f, other) => {
  net.before = async (op) => { if (op === "commit") { net.before = null; await other(); } };
  const r = await f();
  net.before = null;
  return r;
};
const code = (p) => p.then(() => "ok", (e) => e.code || String(e));
const start = async (opts = {}) => {
  user.next = { uid: "me", email: "me@example.com", displayName: "나" };
  for (const m of [account, other]) {
    m.configure({ sdk, config: { apiKey: "k", projectId: "p" }, connect: async () => {}, ...opts });
    await m.signIn();
  }
};
await start();

// 1. 읽고 쓰는 수. 시간표 셋(두 학기)
const A = memStore({});
put(A, "2026-2", [tt("a1", "2026-2", "시간표 1", day(2), { primary: true }), tt("a2", "2026-2", "시간표 2", day(2))]);
put(A, "2026-1", [tt("a3", "2026-1", "지난 학기", day(2), { primary: true })]);
out.first = await bill(() => account.sync(A));
out.again = await bill(() => account.sync(A));
out.edit = await bill(() => { edit(A, "2026-2", "a1", { title: "고침", updated: day(3) }); return account.sync(A); });
out.afterEdit = await bill(() => account.sync(A));
out.nick = await bill(() => account.setNick("영표"));
out.friendOn = await bill(() => account.sync(A)); // 닉네임을 처음 정했다: 다 읽고 친구 사본을 올린다
out.copies = copies();
out.friendAgain = await bill(() => account.sync(A));
out.friendEdit = await bill(() => { edit(A, "2026-2", "a1", { items: [item("M.새것")], updated: day(4) }); return account.sync(A); });
out.copyNow = docs.get("shared/me/terms/2026-2").items.map((x) => x.course);
out.otherEdit = await bill(() => { edit(A, "2026-2", "a2", { title: "대표가 아닌 것", updated: day(4) }); return account.sync(A); }); // 친구에게 안 보이는 시간표: 사본은 그대로
out.open = await bill(async () => { await account.signUpPending(A); await account.sync(A); await account.friendNews(); }); // 앱을 켤 때
// 받은 요청과 초대 링크로 온 사람(update278)은 한 번에 묻는다. 서버가 그 물음에 색인을 따로 만들라고 하면 둘로 나눠 묻고 답은 같다
{
  const asks = (to, from, more) => { docs.set(`profiles/${from}`, { nick: `닉${from}`, tag: "100001", handle: `닉${from}#100001` }); docs.set(`requests/${from}_${to}`, { from, to, ...more }); };
  asks("me", "p1", { state: "pending" });
  asks("me", "p2", { state: "accepted", link: true });
  asks("me", "p3", { state: "accepted" });
  asks("x", "p4", { state: "pending" });
  const real = sdk.firestore.getDocsFromServer, seen = async () => { const r = await account.friendNews(); return [r.incoming, r.joined.map((x) => [x.uid, x.nick])]; };
  out.news = [await seen()];
  out.newsBill = await bill(() => account.friendNews());
  sdk.firestore.getDocsFromServer = async (q) => { if ((q.conds || []).some((c) => c.and)) throw Object.assign(new Error("index"), { code: "failed-precondition" }); return real(q); };
  out.news.push(await seen());
  sdk.firestore.getDocsFromServer = real;
  for (const k of [...docs.keys()]) if (/^(requests\/|profiles\/p\d)/.test(k)) docs.delete(k);
}
docs.set("profiles/me", { ...docs.get("profiles/me"), updated: { seconds: 1, nanoseconds: 0 } }); // 1.0.2 까지는 닉네임에 고친 때도 적었다: 한 번 뗀다
out.trim = await bill(async () => { await account.friendNews(); await new Promise((r) => setTimeout(r, 0)); await account.friendNews(); await new Promise((r) => setTimeout(r, 0)); });
out.profile = docs.get("profiles/me");
skew += 86400e3;
out.nextDay = await bill(() => account.sync(A)); // 하루에 한 번은 다 읽는다
out.nextDayAgain = await bill(() => account.sync(A));
globalThis.document = { documentElement: { dataset: { scheme: "dark" } } }; // 테마를 바꾸면 사본만 다시
out.theme = await bill(() => account.sync(A));
out.look = docs.get("shared/me/terms/2026-1").look;
delete globalThis.document;
await account.sync(A);

// 2. 다른 기기 B 가 고친 것, 만든 것, 지운 것이 온다. 그 뒤로는 다시 하나만 읽는다
const B = memStore({});
await other.sync(B);
out.toB = titles(B);
edit(B, "2026-2", "a1", { title: "B 에서 고침", updated: day(5) });
put(B, "2026-2", [...B.get(LIST("2026-2")).filter((t) => t.id !== "a2"), tt("b1", "2026-2", "B 에서 만듦", day(5))]);
await other.sync(B);
out.fromB = await bill(() => account.sync(A));
out.inA = titles(A);
out.fromBAgain = await bill(() => account.sync(A));

// 3. 옛 앱은 시간표와 updated 만 쓴다(rev 는 그대로): 그래도 알아본다
const oldApp = (t) => { docs.set(`users/me/timetables/${t.id}`, toServer(t)); docs.set("users/me", { ...docs.get("users/me"), updated: { seconds: 5e6 + docs.size, nanoseconds: 0 } }); };
oldApp(tt("a3", "2026-1", "옛 앱에서 고침", day(6), { primary: true }));
await account.sync(A);
out.oldApp = titles(A).a3;

// 4. 읽고 쓰는 사이에 다른 기기가 올렸다: 아무것도 덮지 않고 둘 다 남는다
await other.sync(B);
edit(A, "2026-2", "a1", { title: "A 의 고침", updated: day(7) });
edit(B, "2026-1", "a3", { title: "B 의 고침", updated: day(7) });
await between(() => account.sync(A), () => other.sync(B));
out.race = { a: titles(A), server: onServer() };
await other.sync(B);
out.raceB = titles(B);

// 5. A 가 시간표를 고쳐 올리는 사이에 B 에서 '친구에게 보이기'를 껐다: 사본이 다시 올라가지 않는다
edit(A, "2026-2", "a1", { items: [item("M.또")], updated: day(8) });
edit(B, "2026-2", "a1", { shareOff: true, shareAt: day(9), updated: day(7).replace("000Z", "001Z") });
await between(() => account.sync(A), () => other.sync(B));
out.shareOff = { copies: copies(), a: !!A.get(LIST("2026-2")).find((t) => t.id === "a1").shareOff, course: docs.get("users/me/timetables/a1").items[0].course };
await other.sync(B);

// 6. 지우고 맞춘 것을 되돌려 올리는 사이에 다른 기기가 올렸다: 되돌린 것이 남는다(고친 때가 지움 표시보다 옛것이어도)
const keepB1 = A.get(LIST("2026-2")).find((t) => t.id === "b1");
put(A, "2026-2", A.get(LIST("2026-2")).filter((t) => t.id !== "b1"));
await account.sync(A);
await other.sync(B);
out.deleted = { server: onServer().b1, b: "b1" in titles(B) };
put(A, "2026-2", [...A.get(LIST("2026-2")), keepB1]);
edit(B, "2026-1", "a3", { title: "그 사이에", updated: day(10) });
await between(() => account.sync(A), () => other.sync(B));
await other.sync(B);
out.undone = { a: titles(A), b: titles(B), server: onServer() };

// 7. 기기 시간표가 서버보다 옛것이 됐다(적어 둔 목록에는 강좌가 없다): 다 읽어 서버 것을 받는다
edit(A, "2026-1", "a3", { title: "옛것으로", updated: day(1) });
out.older = await bill(() => account.sync(A));
out.olderTitle = titles(A).a3;

// 8. 잇달아 겹치면 다 읽어 다시 해 보고, 끝내 안 되면 덮어쓰지 않고 FAILED(다음에 올라간다)
const busy = async (times, title, at) => {
  let n = 0;
  net.before = async (op) => { if (op === "commit" && n < times) { n += 1; docs.set("users/me", { ...docs.get("users/me"), updated: { seconds: 6e6 + skew + n, nanoseconds: 0 } }); } };
  edit(A, "2026-2", "a1", { title, updated: day(at) });
  const r = await code(account.sync(A));
  net.before = null;
  skew += 1000;
  return [r, onServer().a1];
};
out.busy = [await busy(3, "겹쳐도", 11), await busy(99, "자꾸 겹침", 12), await account.sync(A).then(() => onServer().a1), await bill(() => account.sync(A))];

// 9. 서버에 안 닿거나 쓰다가 끊기면 OFFLINE 이고, 다음에 올라간다
edit(A, "2026-2", "a1", { title: "끊김", updated: day(13) });
net.before = async (op) => { net.offline = op === "commit"; };
out.offline = [await code(account.sync(A)), account.syncStatus().state, onServer().a1];
net.before = null;
net.offline = false;
await account.sync(A);
out.backOnline = onServer().a1;

// 10. 기록이 어긋나면 믿지 않고 다 읽는다: 옛 판이 syncKnown 만 고쳤다, 다른 계정의 기록이다
const seen = A.get("syncSeen"), known = A.get("syncKnown");
A.set("syncKnown", { ...known, ids: known.ids.slice(1) });
A.set("syncSeen", seen);
out.misfit = (await bill(() => account.sync(A)))[0] > 1;
A.set("syncSeen", { ...A.get("syncSeen"), uid: "other" });
out.otherUser = (await bill(() => account.sync(A)))[0] > 1;
out.forget = (() => { const st = memStore({ syncSeen: seen, syncKnown: known }); account.forget(st); return st.keys(); })();

// 11. 졸업 요건 자료와 친구 이름도 같은 한 번 읽기를 쓴다. 성적만 고치면 시간표를 다시 읽지 않는다
await start({ gradSyncFrom: "2020-01-01", namesSyncFrom: "2020-01-01" });
A.set("grad", { v: 1, grades: { "2025-1|M1": "A+" } });
await account.setGradSync(A, "sync");
await account.sync(A);
await other.sync(B);
const updated = JSON.stringify(docs.get("users/me").updated);
A.set("grad", { v: 1, grades: { "2025-1|M1": "B0" } });
A.set("friendNames@me", { f1: { name: "형", base: "철수", at: day(1) } });
out.gradUp = await bill(() => account.sync(A));
out.gradDown = await bill(() => other.sync(B));
out.grad = { b: B.get("grad").grades["2025-1|M1"], name: B.get("friendNames@me").f1.name, sameUpdated: JSON.stringify(docs.get("users/me").updated) === updated };

// 12. 다른 기기에서 계정을 지웠다: 이 기기 것을 다시 올리지 않고 가입 단계로(JOINING)
account.useSignUp(true);
const me = auth.currentUser;
await other.deleteAccount({ store: B });
out.bSeen = B.get("syncSeen");
auth.currentUser = me; // A 는 아직 로그인돼 있다
out.gonePendingBefore = await account.signUpPending(A); // 켤 때는 서버에 묻지 않아 모른다
out.gone = [await code(account.sync(A)), account.syncStatus().state, [...docs.keys()].filter((k) => /(^|\/)me(\/|$)/.test(k))];
out.gonePending = await account.signUpPending(A);
await account.finishSignUp();
await account.sync(A);
out.rejoined = Object.keys(onServer()).length === Object.keys(titles(A)).length;
account.useSignUp(false);

// 13. 올라갔는데 답을 못 받았다. 연결이 돌아오면 SDK 가 다시 해 보고 제가 쓴 것을 본다. 끊긴 채면 OFFLINE 이고, 그 뒤에 이 기기에서 지운 것이 '다른 기기에서 만든 것'으로 되살아나지 않는다
await start();
const lose = (cut) => { net.lost = () => { net.lost = null; net.offline = cut; return true; }; };
const without = (id) => put(A, "2026-2", A.get(LIST("2026-2")).filter((t) => t.id !== id));
put(A, "2026-2", [...A.get(LIST("2026-2")), tt("c0", "2026-2", "답을 늦게 받음", day(14))]);
lose(false);
out.lost = [await code(account.sync(A)), onServer().c0];
put(A, "2026-2", [...A.get(LIST("2026-2")), tt("c1", "2026-2", "답을 못 받음", day(14))]);
lose(true);
out.lost.push(await code(account.sync(A)), onServer().c1);
net.offline = false;
without("c0");
without("c1");
await account.sync(A);
out.lost.push(onServer().c0, onServer().c1, Object.keys(titles(A)).filter((id) => id.startsWith("c")));

// 14. 같은 브라우저의 탭 둘은 기기 저장소를 같이 쓴다: 차례로 맞춰서 한 번만 올라간다. 자물쇠를 못 얻으면(멈춘 탭이 쥐고 있다) 그냥 하고, 하다가 난 오류는 그대로 낸다
let line = Promise.resolve();
const locks = { request: (name, opts, f) => { const job = line.then(f); line = job.catch(() => {}); return job; } };
const at = (title, n) => edit(A, "2026-2", "a1", { title, updated: day(n) });
const tabs = (m) => bill(() => Promise.all([account.sync(A), m.sync(A)]));
await start({ locks });
await account.sync(A);
at("탭에서", 15);
out.tabs = [await tabs(other), onServer().a1];
at("한 화면에서 두 번", 16);
out.tabs.push(await tabs(account), onServer().a1);
await start({ locks: { request: () => Promise.reject(Object.assign(new Error("기다리다 그만둠"), { name: "AbortError" })) } });
at("자물쇠 없이", 17);
await account.sync(A);
out.tabs.push(onServer().a1);
await start({ locks });
let asked = 0;
net.before = () => { asked += 1; };
net.offline = true;
out.tabs.push(await code(account.sync(A)), asked);
net.before = null;
net.offline = false;

// 15. 맞추는 사이에 로그아웃하고 이 기기의 시간표를 지웠다(app.js acctLeave): 서버에 닿는 어느 때였든 빈 기기를 '다 지웠다'로 적지 않고, 다시 로그인하면 서버 것이 다 온다
await start();
await account.setNick("영표");
const leave = async (make, wipe = true) => {
  const said = new Set(), kept = new Set();
  let same = true, times = 0;
  for (let n = 1; ; n++) { // n 번째로 서버에 닿을 때 떠난다. 닿는 수보다 커지면 끝
    const st = make(n);
    let i = 0, ids = null;
    net.before = async () => {
      if (++i !== n) return;
      net.before = null;
      ids = Object.entries(onServer()).filter(([, t]) => t !== null).map(([id]) => id);
      await account.signOut();
      if (!wipe) return;
      for (const k of st.keys()) if (k.startsWith("timetables@")) st.remove(k);
      account.forget(st);
    };
    const r = await code(account.sync(st));
    net.before = null;
    if (!ids) return { times, said: [...said], kept: [...kept].sort(), same };
    times += 1;
    said.add(`${r} ${account.syncStatus().state}`);
    for (const k of st.keys()) kept.add(k);
    await account.signIn();
    await account.sync(st);
    const now = onServer(), mine = titles(st);
    same = same && ids.every((id) => now[id] !== null && mine[id] === now[id]) && Object.keys(mine).length === ids.length;
  }
};
const full = memStore({});
await account.sync(full);
const same = (change = () => {}) => (n) => { const st = memStore(Object.fromEntries(full.keys().map((k) => [k, full.get(k)]))); change(st, n); return st; };
const changed = (from) => (st, n) => edit(st, "2026-2", "a1", { title: `고치고 떠남 ${from + n}`, updated: day(from + n) });
out.leave = {
  first: await leave(() => memStore({})), // 처음 맞추는 기기
  same: await leave(same()), // 바뀐 것이 없다
  full: await leave(same((st, n) => { changed(20)(st, n); st.set("syncSeen", null); })), // 다 읽고 올린다
};
await account.sync(full);
out.leave.edit = await leave(same(changed(40))); // 하나만 읽고 올린다
out.leave.keep = await leave(same(changed(60)), false); // 로그아웃만: 고친 것은 기기에 남았다가 다시 로그인하면 올라간다
out.leave.title = onServer().a1;

// 16. 맞추는 사이에 계정을 지운다: 맞추기가 끝난 뒤에 지워서 서버에 남는 것이 없다. 그 뒤에 온 맞추기는 하지 않는다
await account.sync(A);
at("지우기 바로 앞", 90);
const gone = [];
net.before = async (op) => {
  if (op !== "commit") return;
  net.before = null;
  gone.push(code(account.deleteAccount({ store: A })));
  await new Promise((r) => setImmediate(r)); // 지우기가 줄을 선 뒤에
  gone.push(code(account.sync(A)));
};
out.goneWhile = [await code(account.sync(A)), ...(await Promise.all(gone)), [...docs.keys()].filter((k) => /(^|\/)me(\/|$)/.test(k)), account.syncStatus().state];

// 17. 로그아웃: 관리자 시간을 닫으려고 읽는 것에 서버가 답하지 않는다. 기다리는 시간은 줄여서 본다
await start();
net.before = (op, path) => (path.startsWith("adminSessions/") ? new Promise(() => {}) : null);
const timeout = globalThis.setTimeout, waits = [];
globalThis.setTimeout = (f, ms, ...a) => { waits.push(ms); return timeout(f, Math.min(ms, 5), ...a); };
out.stuckLeave = [await code(account.signOut()), auth.currentUser, waits];
globalThis.setTimeout = timeout;
net.before = null;
console.log(JSON.stringify(out));
