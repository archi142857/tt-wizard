// tests/test_account.py 가 부른다: 졸업 요건 자료 맞추기(web/js/account.js sync 의 grad, update168)를 가짜 Firebase(fake_firebase.mjs)로 돌려 JSON 으로 찍는다.
// 기기 둘(A, B)은 저장소 둘이고 계정은 하나다. 켜는 날(GRAD_SYNC_FROM)은 시험에서 configure 로 준다. 규칙은 따로 시험한다(rules_test.mjs)
import * as account from "../web/js/account.js";
import { mergeGrad } from "../web/js/sync.js";
import { fakeFirebase, memStore } from "./fake_firebase.mjs";

const { docs, writes, user, sdk } = fakeFirebase();
const out = {};
const serverGrad = () => { const u = docs.get("users/me"); return u && u.grad ? u.grad : null; };
const grades = (st) => (st.get("grad") || {}).grades || {};

const GRAD_A = { v: 1, view: "taken", grades: { "2025-1|M1": "A+", "2025-1|M2": "B0" }, dropped: {}, manual: [{ id: "m1", name: "교환 과목", credits: 3, cls: "교양", term: "2025-S" }],
  versions: {}, target: 4.0, checks: {}, gpaOk: { all: false, major: false }, rowOk: {}, teps: { scale: "new", score: "412" } };
const DEPT_A = { v: 1, major: { id: "p-animal", entry: null }, others: [], year: 2025, grade: 1, gradeYear: 2026, name: "동물생명공학전공", names: [] };

// 1. 켜는 날이 없으면(지금) 서버에 아무것도 안 간다
account.configure({ sdk, config: { apiKey: "k", projectId: "p" }, connect: async () => {}, gradSyncFrom: null });
user.next = { uid: "me", email: "me@example.com", displayName: "나" };
await account.signIn();
const A = memStore({ grad: GRAD_A, dept: DEPT_A });
const off = await account.sync(A);
out.off = { grad: off.grad, server: serverGrad(), key: A.get("gradSync") };

// 2. 켠 뒤: A 는 이미 넣은 자료가 있어 처음 올리기 전에 묻는다(gradAsk, 그동안 서버에 안 감, 법무 12/2 ②). [맞추기]를 고르면 올린다
// (마지막으로 본 화면 view 와 판 v 는 안 감, grad 칸만 통째로)
account.configure({ sdk, config: { apiKey: "k", projectId: "p" }, connect: async () => {}, gradSyncFrom: "2020-01-01" });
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
out.bUpload = { grad: upB.grad, server: Object.keys(serverGrad().grad.grades).sort(), write: writes.filter((w) => w.path === "users/me").pop() };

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

// 6-2. 졸업 학점에 넣을지 고른 대학원 과목(bachelor, update274). 이 칸을 모르는 나간 앱(1.0.9 까지)이 성적을 고쳐 올리면 그 칸이 서버에서 없어진다: 다음에 맞추는 기기가 되살리고, 나간 앱은 다시 쓰지 않는다.
// old: 나간 앱처럼 아는 칸만 올린다(fields 없이)
const old = (edit) => { const u = docs.get("users/me"), g = structuredClone(u.grad), { bachelor, ...known } = g.grad; edit(known); delete g.fields; docs.set("users/me", { ...u, grad: { ...g, grad: known, rev: `${g.rev}-old` } }); };
const chosen = (st) => (st.get("grad") || {}).bachelor || null, pick = (st, k, v) => { const g = st.get("grad"); g.bachelor = { ...(g.bachelor || {}), [k]: v }; st.set("grad", g); };
const onServer = () => ({ bachelor: serverGrad().grad.bachelor || null, fields: serverGrad().fields ?? null });
pick(A, "2026-1|G1", true); pick(A, "2026-1|G2", false);
await account.sync(A); await account.sync(B);
out.box = { b: chosen(B), server: onServer() };
old((g) => { g.grades["2026-1|O"] = "B-"; });
const lost = onServer(); await account.sync(B);
out.boxBack = { lost, b: chosen(B), server: onServer(), grade: grades(B)["2026-1|O"] }; // 성적은 받고 고른 것은 되살린다
await account.sync(A); await account.sync(C);
out.boxAll = { a: chosen(A), c: chosen(C) };
old((g) => { g.grades["2026-1|O"] = "B0"; }); pick(A, "2026-1|G2", true); // 나간 앱이 올린 사이에 이 기기에서 바꾼 것
await account.sync(A);
out.boxBoth = { a: chosen(A), server: onServer(), grade: grades(A)["2026-1|O"] };
{ const g = A.get("grad"); delete g.bachelor["2026-1|G1"]; A.set("grad", g); } // 지운 것(과목을 시간표에서 뺐다)은 되살아나지 않는다
await account.sync(A); await account.sync(B); await account.sync(C);
out.boxGone = { b: chosen(B), server: onServer() };
// 6-3. 나간 앱이던 기기가 새 앱이 되면: 지난번 맞춘 값(base)이 그 칸을 모르던 때의 것이라, 성적을 고친 뒤 맞춰도 서버에 있던 고른 것을 지우지 않는다
{ const { bachelor, ...g } = C.get("grad"), k = C.get("gradSync"), { bachelor: _, ...base } = k.base.grad; delete k.fields;
  C.set("grad", { ...g, grades: { ...g.grades, "2026-1|N": "A-" } }); C.set("gradSync", { ...k, base: { ...k.base, grad: base } }); }
await account.sync(C);
out.boxNewApp = { c: chosen(C), server: onServer(), grade: serverGrad().grad.grades["2026-1|N"] };
await account.sync(A); await account.sync(B);
{ const x = A.get("grad"); for (const k of ["2026-1|O", "2026-1|N"]) delete x.grades[k]; x.bachelor = {}; A.set("grad", x); }
await account.sync(A); await account.sync(B); await account.sync(C);
out.boxClean = { server: onServer(), b: chosen(B), known: A.get("gradSync").fields }; // 새 앱끼리는 칸을 비운 것도 옮겨 간다(되살리지 않는다)
// 6-4. 학생이 전공에 넣고 뺀 과목(given, update286)도 같다. 10칸까지 아는 나간 앱(1.0.10~1.0.12)이 올리면 되살리고, 열어 둔 옛 화면이 이 기기에서 그 칸을 빼고 저장한 것도(app.js setGrad 는 아는 칸만 적는다) 되살려 기기에 다시 둔다
const put = (st, g, more = {}) => { const x = st.get("grad"); st.set("grad", { ...x, given: g, grades: { ...x.grades, ...more } }); }, given = (st) => (st.get("grad") || {}).given ?? null, there = () => ({ given: serverGrad().grad.given ?? null, fields: serverGrad().fields });
put(A, { "a|2026-1|X": true, "a|2026-1|Y": false }); await account.sync(A); await account.sync(B);
out.given = { b: given(B), server: there() };
{ const u = docs.get("users/me"), g = structuredClone(u.grad); delete g.grad.given; g.grad.grades["2026-1|O"] = "C0"; docs.set("users/me", { ...u, grad: { ...g, fields: 10, rev: `${g.rev}-ten` } }); }
await account.sync(B);
out.givenBack = { b: given(B), server: there(), grade: grades(B)["2026-1|O"] };
{ const { given: _, ...g } = B.get("grad"); B.set("grad", { ...g, view: "taken" }); } // 고친 것 없이 보기만 바꿔도
await account.sync(B);
out.givenSame = given(B);
{ const { given: _, ...g } = B.get("grad"); B.set("grad", { ...g, grades: { ...g.grades, "2026-1|O": "B+" } }); }
await account.sync(B); await account.sync(A);
out.givenStale = { a: given(A), b: given(B), server: there(), grade: grades(A)["2026-1|O"] };
// 두 기기가 다른 과목을 고르면 둘 다 남는다
put(A, { ...given(A), "b|2026-1|Z": true }); put(B, { "a|2026-1|X": true }); await account.sync(A); await account.sync(B); await account.sync(A);
out.givenBoth = { a: given(A), b: given(B) };
// 이 기기의 값이 통째로 없어졌으면(브라우저가 지웠거나 깨졌거나) 칸을 채우지 않고 서버 것을 다 받는다. 채운 칸만 있는 값을 올리면 서버의 성적이 지워진다
B.set("grad", null); B.set("dept", null); await account.sync(B);
out.givenLost = { b: given(B), server: there(), grade: [(grades(B) || {})["2026-1|O"], serverGrad().grad.grades["2026-1|O"]], dept: [Boolean((B.get("dept") || {}).major), Boolean(serverGrad().dept.major)] };
{ const x = A.get("grad"); delete x.grades["2026-1|O"]; x.given = {}; A.set("grad", x); }
await account.sync(A); await account.sync(B); await account.sync(C);
out.givenGone = { b: given(B), c: given(C), server: there() };
// 그 칸을 아는 앱이 칸 없이 올렸으면 지운 것이다(되살리지 않는다)
put(B, { "a|2026-1|X": true }); await account.sync(B);
{ const u = docs.get("users/me"), g = structuredClone(u.grad); delete g.grad.given; docs.set("users/me", { ...u, grad: { ...g, rev: `${g.rev}-new` } }); }
await account.sync(B); await account.sync(A); await account.sync(C);
out.givenNew = { a: given(A), b: given(B), server: there() };

// 6-5. 고른 교과인증과정(certs, update287): 고른 차례의 목록이고 두 개까지다. 두 기기에서 따로 고르고 뺀 것이 다 남고, 이 칸을 모르는 앱(1.0.13 까지, 아는 칸 11개)이 올려도 되살아난다
const certs = (st, v) => { if (v) { const g = st.get("grad"); g.certs = v; st.set("grad", g); } return (st.get("grad") || {}).certs ?? null; }, certsUp = () => serverGrad().grad.certs ?? null;
certs(A, ["c-1"]); await account.sync(A); await account.sync(B);
out.certs = { b: certs(B), server: certsUp() };
certs(A, []); certs(B, ["c-1", "c-2"]); await account.sync(A); await account.sync(B); await account.sync(A); // A 는 c-1 을 빼고 B 는 c-2 를 더했다
out.certsBoth = { a: certs(A), b: certs(B), server: certsUp() };
certs(A, ["c-2", "c-3"]); certs(B, ["c-2", "c-4"]); await account.sync(A); await account.sync(B); await account.sync(A); // 둘이 하나씩 더해 셋이 되었다
out.certsMany = { a: certs(A), b: certs(B), server: certsUp() };
{ const u = docs.get("users/me"), g = structuredClone(u.grad); delete g.grad.certs; g.grad.grades["2026-1|O"] = "A0"; docs.set("users/me", { ...u, grad: { ...g, fields: 11, rev: `${g.rev}-1013` } }); }
{ const lost = certsUp(); await account.sync(B); out.certsBack = { lost, b: certs(B), server: certsUp(), fields: serverGrad().fields, grade: grades(B)["2026-1|O"] }; }
{ const { certs: _, ...g } = B.get("grad"); B.set("grad", { ...g, grades: { ...g.grades, "2026-1|O": "B+" } }); } // 새 판이 나오기 전에 열어 둔 화면은 이 칸을 빼고 저장한다
await account.sync(B); await account.sync(A);
out.certsStale = { b: certs(B), server: certsUp(), grade: grades(A)["2026-1|O"] };
{ const x = A.get("grad"); x.certs = []; delete x.grades["2026-1|O"]; A.set("grad", x); }
await account.sync(A); await account.sync(B); await account.sync(C);
out.certsClean = { b: certs(B), c: certs(C), server: certsUp() };
// 이 기기, 다른 기기, 지난번 맞춘 값(없으면 처음 맞추는 기기) → 합친 값
out.certsMerge = [[["a"], ["b"], null], [["a", "b"], ["b", "c"], null], [["a"], undefined, null], [[7, "a"], ["b", null], null], [["b"], ["a", "c"], ["a"]], [["a", "b"], ["b"], []], [["a"], ["a", "b"], ["a", "b"]], [[], ["a"], ["a"]], [["a"], ["a"], null], [undefined, undefined, []]]
  .map(([l, r, b]) => mergeGrad({ grad: { certs: l } }, { grad: { certs: r } }, b && { grad: { certs: b } }).grad.certs ?? null);
{ const E1 = memStore({ grad: { v: 1, certs: ["c-9"] } }); out.certsAsk = (await account.sync(E1)).gradAsk; } // 고른 과정만 있어도 넣은 자료가 있는 기기다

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
// 7-2. 나중에 A 가 [지우기](update172, 디자인 178판)를 고르면 서버의 grad 칸이 자료 대신 꺼짐 표시가 되고 A 의 맞추기 기록도 지운다.
// 그 전에 맞춰 둔 기기 G(자료 없이 시작해서 받음)는 그 뒤로 꺼짐 표시를 못 본 채 있다
const G = memStore({});
await account.sync(G);
const gBefore = Object.keys(grades(G)).sort();
await account.setGradSync(A, "local", { removeServer: true });
const offMark = serverGrad();
out.removed = { keys: Object.keys(offMark).sort(), off: offMark.off, sameRev: offMark.rev === offMark.epoch, key: A.get("gradSync"), choice: await account.gradSyncChoice(A),
  users: docs.has("users/me"), aGrades: Object.keys(grades(A)).length > 0 };
// 7-3. 맞추던 B 는 다음 sync 에서 꺼짐 표시를 보고 제 맞추기를 끈다(gradOff). B 자료는 그대로, 서버에 다시 올리지 않는다
const bKeep = Object.keys(grades(B)).sort();
const bOff = await account.sync(B);
out.bOff = { gradOff: bOff.gradOff, grad: bOff.grad, choice: await account.gradSyncChoice(B), key: B.get("gradSync"), same: JSON.stringify(Object.keys(grades(B)).sort()) === JSON.stringify(bKeep),
  server: JSON.stringify(serverGrad()) === JSON.stringify(offMark) };
const bAgain = await account.sync(B);
out.bAgain = { gradOff: bAgain.gradOff, gradAsk: bAgain.gradAsk };
// 7-4. 꺼진 계정에 새 기기 E(자료 없음): 묻지도 받지도 않고 끈다
const E = memStore({});
const eOff = await account.sync(E);
out.eOff = { gradOff: eOff.gradOff, gradAsk: eOff.gradAsk, choice: await account.gradSyncChoice(E), grades: grades(E) };
// 7-5. 꺼진 동안 B 에 성적 하나를 더 넣고, A 에서 다시 켠다: A 자료가 올라가 꺼짐 표시가 풀린다(epoch, offAt 은 그대로)
const gB3 = B.get("grad"); gB3.grades["2027-1|W"] = "A-"; B.set("grad", gB3);
await account.setGradSync(A, "sync");
const aOn = await account.sync(A);
const onA = serverGrad();
out.aOn = { gradOff: aOn.gradOff, gradAsk: aOn.gradAsk, off: "off" in onA, epoch: onA.epoch === offMark.epoch, offAt: onA.offAt === offMark.offAt, grades: Object.keys(onA.grad.grades).sort(),
  keyEpoch: A.get("gradSync").epoch === offMark.epoch, resume: "resume" in A.get("gradSync") };
// 7-6. B 도 다시 켜면 지난번 맞춘 값 없이 합친다: B 의 W 와 A 자료가 다 남는다(지운 것으로 보지 않는다)
await account.setGradSync(B, "sync");
const bOn = await account.sync(B);
out.bOn = { gradOff: bOn.gradOff, server: Object.keys(serverGrad().grad.grades).sort(), b: Object.keys(grades(B)).sort() };
// 7-7. 꺼짐 표시를 못 본 G 는 그사이 다시 켜졌어도(epoch 가 다름) 끈다. G 자료는 그대로
const gOff = await account.sync(G);
out.gOff = { gradOff: gOff.gradOff, choice: await account.gradSyncChoice(G), same: JSON.stringify(Object.keys(grades(G)).sort()) === JSON.stringify(gBefore), hadData: gBefore.length > 0 };
// 7-8. 다시 켜진 계정의 새 기기 H 는 지금처럼 받는다
const H = memStore({});
const hOn = await account.sync(H);
out.hOn = { gradOff: hOn.gradOff, grad: hOn.grad, choice: await account.gradSyncChoice(H), w: "2027-1|W" in grades(H) };
// 7-9. 이미 켠 기기에서 다시 'sync' 를 골라도 합치기 기록(base)은 그대로(resume 을 새로 두지 않는다)
await account.setGradSync(A, "sync");
out.resumeKept = "resume" in A.get("gradSync");

// 8. forget 은 맞추기 기록(gradSync)도 지운다. 계정을 지우면 users 문서와 같이 서버의 졸업 요건 자료도 없다
account.forget(A);
out.forgot = A.get("gradSync");
await account.deleteAccount({ store: A });
out.deleted = docs.has("users/me");
console.log(JSON.stringify(out));
