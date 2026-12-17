// tests/test_account.py 가 부른다: web/js/sync.js(로그인·동기화·친구의 순수 함수, update110)를 정한 경우마다 돌려 JSON 으로 찍는다.
import { nickProblem, parseHandle, handleKey, randomNumber, isNumber, toServer, fromServer, mergeTimetables, friendItems, friendCopies, semOrder, newerSemFirst,
  syncToken, remoteIndex, indexAfter, indexFits, needsRemote, copyMark, copyChanges } from "../web/js/sync.js";
import * as T from "../web/js/timetables.js";

const item = (course, no, extra = {}) => ({ course, no, name: course + " 과목", instructor: "김교수", credit: 3, cls: "전필", base: [[0, 540, 615, "83", "201"]], ...extra });
const tt = (id, sem, title, updated, extra = {}) => ({ v: 1, id, sem, title, created: "2026-11-01T00:00:00.000Z", updated, source: "manual", items: [], ...extra });

const out = {};
out.nick = ["가", "영표", "TT Wizard", "a_b", "한글영문12자까지인닉네임이", "관리자님", "hi!", " 공백 "].map((n) => nickProblem(n));
out.handle = [parseHandle("영표#0420"), parseHandle(" TT Wizard # 0042 "), parseHandle("영표#42"), parseHandle("#0420")];
out.key = handleKey("TT Wizard", "0042");
// 계정 번호(여섯 자리, 2026-11-17): 닉네임#번호만 읽는다. 번호만·#번호, 다섯 자리면 아님(0으로 시작해도 된다, 11/18). 열쇠는 닉네임(소문자, 띄어쓰기 없이)#번호
out.number = ["영표#482193", "482193", " #482193 ", "# 482193", "012345", "영표#012345", "48219", "영표 #482193"].map((t) => parseHandle(t));
out.numberKey = [handleKey("영표", "482193"), handleKey("TT_Wizard", "482193"), handleKey("다른이름", "482193")];
out.random = [randomNumber(() => 0), randomNumber(() => 0.9999999), randomNumber(() => 0.5)];
out.isNumber = ["100000", "999999", "099999", "000000", "1000000", "12345", "0420", 482193].map(isNumber);

const mine = tt("t1", "2026-2", "시간표 1", "2026-11-10T00:00:00.000Z", { primary: true, from: { home: "919", mode: "slope" },
  items: [item("881.007", "001"), { custom: "c1", title: "동아리", meetings: [[2, 1080, 1200, "63", ""]], memo: "회비", color: 3 }] });
out.server = toServer(mine);
out.back = fromServer({ ...out.server, items: out.server.items }, mine);

// 처음 로그인: 다른 기기에서 만든 같은 이름 시간표(대표, 더 늦게 고침)가 온다
const other = toServer(tt("t2", "2026-2", "시간표 1", "2026-11-12T00:00:00.000Z", { primary: true, items: [item("034.001", "002")] }));
out.first = mergeTimetables({ "2026-2": [mine] }, [other], []);
// 다른 기기의 시간표는 그 이름 그대로 온다(끝에 ' (n)' 이 있어도, QA 12/17). 겹칠 때만 번호가 붙는다
const named = ["시간표 1 (2)", "물리 (1)", "시간표 1"].map((t, i) => toServer(tt("k" + i, "2026-2", t, "2026-11-12T00:00:00.000Z")));
out.named = [[], [mine]].map((list) => mergeTimetables({ "2026-2": list }, named, []).local["2026-2"].map((t) => t.title));
// 이 기기에서 t3 을 지웠다(지난번 서버에 있었음) → 지움 표시를 올린다
out.deleted = mergeTimetables({ "2026-2": [mine] }, [toServer(mine), toServer(tt("t3", "2026-2", "옛 것", "2026-11-01T00:00:00.000Z"))], ["t1", "t3"],
  "2026-11-14T03:00:00.000Z");
// 다른 기기에서 지운 것: 이 기기 것이 더 옛것이면 지우고, 그 뒤에 고쳤으면 살린다
const old = tt("t4", "2026-2", "지운 것", "2026-11-01T00:00:00.000Z");
const tomb = { id: "t4", sem: "2026-2", deleted: true, updated: "2026-11-05T00:00:00.000Z" };
out.gone = mergeTimetables({ "2026-2": [mine, old] }, [toServer(mine), tomb], ["t1", "t4"]);
out.revived = mergeTimetables({ "2026-2": [mine, { ...old, updated: "2026-11-06T00:00:00.000Z" }] }, [toServer(mine), tomb], ["t1", "t4"]);
// 서버가 새것: 바꿔 쓰되 이 기기의 출발 지점과 교수 이름은 남긴다
out.newer = mergeTimetables({ "2026-2": [mine] }, [{ ...toServer(mine), title: "고친 이름", updated: "2026-11-13T00:00:00.000Z" }], ["t1"]);
// 친구 사본
const shown = tt("t5", "2026-2", "대표", "2026-11-10T00:00:00.000Z", { primary: true, items: [item("881.007", "001", { own: [[1, 600, 675, "25", "102"]], color: 2 }),
  item("034.001", "002", { hidden: true }), { custom: "c2", title: "알바", meetings: [[4, 1080, 1200, "63", "1층"]], memo: "사장님 번호" }] });
out.items = friendItems(shown);
out.copies = friendCopies({ "2026-2": [shown], "2027-1": [tt("t6", "2027-1", "끔", "2026-11-10T00:00:00.000Z", { primary: true, shareOff: true })], "2026-W": [] });
// 친구 사본의 테마(update141): 낱말이면 학기마다 같은 look, 아니면 넣지 않는다
out.looks = ["xmas", "dark", "", "Dark!", 3].map((lk) => friendCopies({ "2026-2": [shown] }, lk)["2026-2"].look ?? null);
// 친구 시간표 학기 차례(update142): 새 학기가 앞, 같은 해는 겨울 > 2학기 > 여름 > 1학기, 모르는 꼴은 뒤
out.semOrder = ["2026-1", "2026-S", "2026-2", "2026-W", "2025-W", "2026-3", "", null].map((s) => semOrder(s));
out.friendOrder = ["2026-1", "2026-S", "x", "2025-W", "2026-2", "2026-W", "2027-1"].map((sem) => ({ sem })).sort(newerSemFirst).map((t) => t.sem);

// '친구에게 보이기'는 학기의 값(update179, 디자인 188판): 같은 계정을 쓰는 기기 둘을 차례대로 해 본다. 끝에 [친구에게 보이나, 기기마다 시간표(* 대표, - 끔, + 켬)]
const SEM = "2026-2", plain = (x) => JSON.parse(JSON.stringify(x));
let clock = Date.parse("2026-12-01T00:00:00.000Z");
const tick = () => new Date((clock += 60000));
class Device {
  constructor(server) { this.server = server; this.list = []; this.known = null; this.at = null; } // at: 지난번 맞춘 때(account.js 는 1분 앞을 last 로 준다)
  put(list) { this.list = T.parseList(plain(T.serialize(list)), SEM); return this; }
  sync() {
    const now = tick(), last = this.at ? new Date(this.at - 60e3).toISOString() : "";
    const r = mergeTimetables({ [SEM]: this.list }, [...this.server.docs.values()].map(plain), this.known || [], now.toISOString(), { first: !this.known, last });
    this.at = now;
    if (r.local[SEM]) this.put(r.local[SEM]);
    for (const d of r.upload) this.server.docs.set(d.id, plain(d));
    this.known = r.known;
    this.server.shown = !!friendCopies({ [SEM]: this.list })[SEM];
    return r;
  }
  act(list) { this.put(list).sync(); return this; }
  make(id, title = "") { const t = T.createTimetable(this.list, SEM, { title, now: tick(), items: [item("881.007", "001")] }); return this.act([...this.list, { ...t, id }]); }
  main(id) { return this.act(T.setPrimary(this.list, id, tick())); }
  del(id) { return this.act(T.deleteTimetable(this.list, id)); }
  share(on, sync = true) { const l = this.list.map((t) => (t.primary ? T.setShare(t, on, tick()) : t)); return sync ? this.act(l) : this.put(l); }
  name(id, title) { return this.act(this.list.map((t) => (t.id === id ? { ...t, title, updated: tick().toISOString() } : t))); }
  show() { return this.list.map((t) => `${t.title}${t.primary ? "*" : ""}${t.shareOff ? "-" : t.shareAt ? "+" : ""}`).join(", "); }
}
// shareAt 을 모르는 옛 앱이 대표의 스위치를 켜서 올린 문서
const oldAppOn = (server) => { for (const [id, { shareAt, shareOff, ...d }] of server.docs) if (d.primary) server.docs.set(id, { ...d, updated: tick().toISOString() }); };
const two = (go) => {
  const server = { docs: new Map(), shown: false }, a = new Device(server), b = new Device(server);
  a.sync(); b.sync();
  go(a, b);
  b.sync(); a.sync();
  const quiet = [b, a].every((d) => { const r = d.sync(); return !r.upload.length && !Object.keys(r.local).length; }); // 더 주고받을 것이 없다
  return [server.shown, a.show(), b.show(), quiet];
};
out.share = {
  primary: two((a, b) => { a.make("A").make("B"); b.sync(); a.share(false).main("B"); }),
  deleted: two((a, b) => { a.make("A").make("B"); b.sync(); a.share(false).del("A"); }),
  last: two((a) => { a.make("A").share(false).del("A").make("C"); }), // 하나뿐인 것을 지우고 새로 만들어도
  on: two((a, b) => { a.make("A").make("B"); b.sync(); a.share(false); b.sync(); a.main("B").share(true); }), // 새 대표에서 다시 켰다: 꺼진 것만 보던 기기도 따른다
  onLast: two((a, b) => { a.make("A").share(false); b.sync(); a.del("A").make("C").share(true).del("C").make("D"); }),
  oldApp: two((a, b) => { a.make("A").share(false).del("A").make("C"); b.sync(); oldAppOn(a.server); }), // 옛 앱에서 켠 것도 켠 것이다
  // 끈 것을 모르는 기기가 같은 시간표를 고쳐도(맞춘 뒤, 맞추기 전) 꺼져 있고 고친 내용은 남는다. 대표를 바꾸며 값이 옮겨 간 것은 켠 것이 아니다
  stale: two((a, b) => { a.make("A"); b.sync(); a.share(false); b.name("A", "고침"); }),
  late: two((a, b) => { a.make("A"); b.sync(); a.share(false, false); b.name("A", "고침"); a.sync(); }),
  moved: two((a, b) => { a.make("A").make("B"); b.sync(); a.share(false); b.sync(); b.main("B"); a.name("A", "고침"); }),
  onStale: two((a, b) => { a.make("A").share(false); b.sync(); a.share(true); b.name("A", "고침"); }),
};
// update178 까지 옮기지 않아 대표가 아닌 시간표에 남은 값: 처음 맞출 때 대표가 이어받는다
out.share.left = two((a) => { a.make("A").make("B"); a.act(a.list.map((t) => (t.id === "A" ? (({ primary, ...x }) => ({ ...x, shareOff: true, updated: tick().toISOString() }))(t) : { ...t, primary: true, updated: tick().toISOString() }))); });
out.share.copy = friendCopies({ [SEM]: [tt("x", SEM, "새 대표", "2026-12-02T00:00:00.000Z", { primary: true }), tt("y", SEM, "전 대표", "2026-12-01T00:00:00.000Z", { shareOff: true })] })[SEM];
{ // 이 계정과 처음 맞추는 기기: 계정의 대표와 이름을 지킨다(디자인 12/14). 계정의 대표가 비어 있으면 늦게 고친 쪽
  const account = (items) => [toServer(tt("acc", SEM, "시간표 1", "2026-11-01T00:00:00.000Z", { primary: true, items }))];
  const phone = [tt("new", SEM, "시간표 1", "2026-12-01T00:00:00.000Z", { primary: true, items: [item("034.001", "002")] })];
  const go = (items, first) => { const r = mergeTimetables({ [SEM]: phone }, account(items), [], undefined, { first }); return [r.local[SEM].map((t) => [t.id, t.title, !!t.primary]), r.upload.map((d) => [d.id, d.title, d.primary])]; };
  out.share.first = [go([item("881.007", "001")], true), go([], true), go([item("881.007", "001")], false)];
}
{ // 대표를 바꿔도 전 대표의 서버 문서에는 primary 가 남는다. 빈 시간표를 대표로 정한 계정도 새 기기에서 같은 대표다(update188, QA 12/15).
  // 새 기기에 로그인 전에 만든 것이 있으면(own) 빈 대표보다 늦게 고친 쪽
  const go = (own) => {
    const server = { docs: new Map(), shown: false }, a = new Device(server), b = new Device(server);
    a.sync();
    a.make("A").act([...a.list, { ...T.createTimetable(a.list, SEM, { title: "빈 것", now: tick() }), id: "B" }]).main("B");
    if (own) b.put([tt("C", SEM, "새 폰", own, { primary: true, items: [item("034.001", "002")] })]);
    b.sync(); a.sync(); b.sync();
    return [[...server.docs.values()].filter((d) => d.primary).length, a.show(), b.show()];
  };
  out.share.emptyMain = [go(), go("2026-11-01T00:00:00.000Z"), go("2026-12-31T00:00:00.000Z")];
}
{ // 지우고 맞춘 뒤(스낵바 5초, 맞추기 3초)에 되돌리기: 다음에 맞춰도 남는다. 다른 기기에서 지운 것은 지운다
  const server = { docs: new Map(), shown: false }, a = new Device(server), b = new Device(server);
  a.sync(); b.sync();
  a.make("A").make("B"); b.sync();
  const gone = a.list.find((t) => t.id === "B");
  a.del("B").act([...a.list, gone]);
  b.sync();
  const back = [a.show(), b.show()];
  a.del("B"); b.sync(); a.sync();
  out.share.undo = [back, [a.show(), b.show()]];
}
{ // 서버에서 덜 읽기(update200): 서버가 그대로인지 아는 글, 기기에 적어 둘 목록, 친구 사본에서 바뀐 것
  const at = (seconds, nanoseconds = 0) => ({ seconds, nanoseconds }), doc = { updated: at(10, 5), rev: { id: "x1", at: at(10, 5) } };
  const server = [toServer(tt("t1", SEM, "이름", "2026-12-02", { primary: true, shareOff: true, shareAt: "2026-12-01", items: [item("881.007", "001")] })),
    toServer(tt("t2", SEM, "둘", "2026-12-03")), { id: "t3", sem: SEM, deleted: true, updated: "2026-12-04" }, toServer(tt("t4", SEM, "못 받은 것", "2026-12-05"))];
  const index = remoteIndex(server, ["t1", "t2"]), one = { sem: "2026-1", items: [{ title: "가" }] }, two = { sem: SEM, items: [] };
  out.lean = {
    token: [null, {}, { updated: "글" }, { updated: at(10, 5) }, doc, { ...doc, updated: at(11) }, { ...doc, rev: { id: "", at: at(10, 5) } }].map(syncToken),
    index, after: indexAfter(index, [{ id: "t2", sem: SEM, deleted: true, updated: "2026-12-06" }, toServer(tt("t5", SEM, "새것", "2026-12-06"))]),
    fits: [["t1", "t2"], ["t2", "t1"], ["t1"], ["t1", "t3"], ["t1", "t2", "t5"]].map((known) => indexFits(index, known)),
    needs: ["2026-12-01", "2026-12-02", "2026-12-03"].map((updated) => needsRemote({ [SEM]: [tt("t1", SEM, "이름", updated)] }, index)),
    mark: [copyMark({ a: 1, b: [1, 2] }) === copyMark({ b: [1, 2], a: 1 }), copyMark({ a: "가" }) === copyMark({ a: "각" }), copyMark(one) === copyMark(two)],
    changes: [copyChanges({ "2026-1": one, [SEM]: two }, {}), copyChanges({ "2026-1": one, [SEM]: null }, { "2026-1": copyMark(one), [SEM]: "옛것", "2025-2": "남은 것" })]
      .map((c) => [c.set.map((x) => x.sem), c.drop, Object.keys(c.marks).sort()]),
  };
}
process.stdout.write(JSON.stringify(out));
