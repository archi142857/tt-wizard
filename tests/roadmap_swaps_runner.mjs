// tests/test_roadmap_swaps.py 가 부른다: 로드맵의 과목 바꾸기(web/js/requirements.js planRoadmap 의 swaps, update228)를 손으로 만든 과정과 레포 자료로 돌려 JSON 으로 낸다.
// 사용자 12/21 '졸업 요건 중에 과목 묶음 중에 몇 개의 과목을 선택하는 방식의 요건은 로드맵에서 수정이 안되는 것 같더라?'
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as R from "../web/js/requirements.js";
import { parseCourses, feasible } from "../web/js/engine.js";
import { past } from "./past.mjs";

const [, , root] = process.argv;
const read = (p) => JSON.parse(readFileSync(join(root, p), "utf8"));
const fits = (cs) => feasible(cs), out = {}, text = (x) => JSON.stringify(x);
const flat = (p) => p.terms.flatMap((t) => t.courses.map((c) => ({ ...c, term: t.term })));
const open = (x) => Boolean(x.alts && x.alts.list.length); // 바꿀 과목이 있나. alts 는 목록이 비어도 있다(update281)

// 1. 가짜 과정: 전필 A, C, 선택필수 E, F, G, H, J 가운데 2과목(H 는 이제 안 열리고 F 는 C 가 필수 선이수), 분야마다 1과목(P1, P2 | Q1, Q2), 고르는 교양 GA, GB, GC, GD 가운데 2과목(GD 는 안 열림)
const COURSES = { A: ["전필", 3, "111111", "000000"], C: ["전필", 2, "111111", "111111"], E: ["전선", 2, "000000", "111111"], F: ["전선", 3, "111111", "111111"], G: ["전선", 2, "000000", "111111"], H: ["전선", 1, "110000", "000000"],
  J: ["전선", 3, "111111", "000000"], P1: ["전선", 2, "111111", "111111"], P2: ["전선", 3, "111111", "111111"], Q1: ["전선", 2, "111111", "111111"], Q2: ["전선", 3, "111111", "111111"],
  GA: ["교양", 1, "111111", "111111"], GB: ["교양", 1, "111111", "111111"], GC: ["교양", 1, "111111", "111111"], GD: ["교양", 1, "110000", "000000"],
  S1: ["교양", 1, "111111", "111111"], L1: ["교양", 1, "111111", "111111"], S2: ["교양", 1, "111111", "111111"], L2: ["교양", 1, "111111", "111111"], S3: ["교양", 1, "111111", "111111"],
  TA: ["교양", 1, "111111", "111111"], TB: ["교양", 1, "000000", "111111"], TC: ["교양", 1, "111111", "000000"], TD: ["교양", 1, "111111", "111111"], TE: ["교양", 1, "111111", "111111"], TF: ["교양", 1, "111111", "111111"], GX: ["교양", 1, "110000", "000000"] };
const offers = R.offerTable({ years: [2021, 2026], courses: Object.fromEntries(Object.entries(COURSES).map(([k, [cls, grade, one, two]]) => [k, [grade, one, two, cls]])) });
const credit = (code) => (code === "GC" ? 2 : code[0] === "L" ? 1 : 3), name = (code) => `${code} 과목`;
const book = (half) => parseCourses({ courses: Object.entries(COURSES).map(([k, v], i) => [k, v, i]).filter(([, v]) => v[1 + half].endsWith("1"))
  .map(([k, [cls], i]) => [k, name(k), cls === "교양" ? "교양학과" : "가학과", credit(k), cls, "학사", [["001", "", "", [[i % 5, 540 + 90 * Math.floor(i / 5), 615 + 90 * Math.floor(i / 5), "1", ""]]]]]) });
const basis = { 1: book(1), 2: book(2) }, listOf = (...codes) => codes.map((code) => ({ code, name: name(code), credits: credit(code) }));
const program = { id: "p", program: "가학과", depts: ["가학과"], code_prefixes: [] };
const major = { id: "major-total", type: "other", text: "전공 학점", min_credits: 24, sum: { of: "major" }, courses: [], status: "확인" };
const version = (...more) => ({ entry_years: [2021, 2026], credits: { grad: 130 }, requirements: [
  { id: "core", type: "major_required", text: "전공필수", min_count: 2, courses: listOf("A", "C"), status: "확인" },
  { id: "pick", type: "major_choose", text: "선택필수", min_count: 2, courses: listOf("E", "F", "G", "H", "J"), status: "확인" },
  { id: "areas", type: "distribution", text: "분야마다 1과목", min_count: 2, courses: [], status: "확인", extra: { groups: [{ name: "해석", min_count: 1, courses: listOf("P1", "P2") }, { name: "대수", min_count: 1, courses: listOf("Q1", "Q2") }] } },
  { id: "geopt", type: "ge", text: "고르는 교양", min_count: 2, courses: listOf("GA", "GB", "GC", "GD"), status: "확인" }, ...more] });
const prereqs = new Map([["F", [{ code: "C", kind: "required" }]]]);
const plan = (o = {}, had = [], v = version()) => {
  const rows = R.evaluateProgram(program, v, had.map((code) => ({ code, key: code, name: name(code), credits: credit(code), earned: credit(code), term: "2026-2", cls: COURSES[code][0], grade: "A0" })), { role: "single", entryYear: 2025, lectureLang: o.lectureLang || null });
  return R.planRoadmap([{ program, version: v, role: "single", rows }], { from: "2027-1", to: "2028-2", entryYear: 2025, offers, basis, fits, cap: 18, earned: 90 + 3 * had.length, taken: had, prereqs, ...o });
};
const got = (p) => ({ at: Object.fromEntries(flat(p).map((c) => [c.code, c.term])), swapped: p.swapped, not: p.notSwapped.map((x) => [x.code, x.from, x.reason, x.reasonText]), left: p.left.map((x) => x.code),
  alts: Object.fromEntries(flat(p).filter(open).map((c) => [c.code, [c.alts.program, c.alts.row, c.alts.group, c.alts.list.map((x) => x.code)]])),
  ge: p.terms.flatMap((t) => t.slots.filter((s) => s.kind === "ge").map((s) => [t.term, s.row, s.credits, s.count, open(s) ? s.alts.list.map((x) => x.code) : null])),
  major: p.terms.flatMap((t) => t.slots.filter((s) => s.kind === "major")).reduce((n, s) => n + s.credits, 0), sum: p.terms.reduce((n, t) => n + t.credits, 0) + Object.values(p.slotsLeft).reduce((a, b) => a + b, 0) });
const base = plan(), sw = (swaps, o = {}, had = [], v = version()) => got(plan({ ...o, swaps }, had, v));
Object.assign(out, { base: got(base), list: flat(base).find((c) => c.code === "G").alts.list, same: [{}, null, { ZZZ: "YYY" }, { G: "G" }].map((x) => text(plan({ swaps: x }).terms) === text(base.terms)),
  one: sw({ F: "G" }), required: sw({ J: "A" }), area: sw({ P2: "P1" }), wrong: sw({ Q2: "P1" }), ge: sw({ GC: null }), geTwo: sw({ GC: null, GB: null }), geMore: sw({ GA: null, GB: null, GC: null }), geBack: sw({ GC: null, GB: "GC" }), geAgain: sw({ GB: "GC", GC: null }), round: sw({ F: "G", G: "F" }), again: sw({ F: "G", G: "2027-1" }),
  many: sw({ F: "G", P2: "P1", GC: null }), chain: sw({ F: "G", J: "F" }), fail: sw({ H: "G" }), late: sw({ J: "G" }, { from: "2028-2" }),
  taken: [got(plan({}, ["F"])), sw({ F: "E" }, {}, ["F"])], moved: sw({ F: "G" }, { moves: { F: "2028-1" } }), other: sw({ F: "G" }, { moves: { C: "2027-2" } }), ways: plan({ swaps: { F: "G" } }).moveTo("F").map((x) => [x.term, x.here, x.home]),
  elective: [got(plan({}, [], version(major))), sw({ F: "G" }, {}, [], version(major))] });

// 바꾼 뒤에 그 줄의 과목을 수강해서 원래 과목이 로드맵에서 없어진 때(update284, 라이팅 12/28): 바꾼 과목은 남고 로드맵이 고른 과목 하나가 빠진다. 답은 [로드맵의 전선, 바꾼 짝, 못 넣은 짝, 학점 합이 바꾸지 않은 로드맵과 같나]
{
  const row = (id, min_count, ...codes) => ({ id, type: "major_choose", text: "고르는 전공", min_count, courses: listOf(...codes), status: "확인" }), of = (...requirements) => ({ entry_years: [2021, 2026], credits: { grad: 130 }, requirements });
  const see = (swaps, had, v) => { const p = sw(swaps, {}, had, v); return [Object.keys(p.at).filter((k) => COURSES[k][0] === "전선").sort().join(" "), p.swapped.map((x) => `${x.from} → ${x.code}`), p.not, p.sum === got(plan({}, had, v)).sum]; };
  out.kept = { other: see({ J: "G" }, ["F"]), own: see({ J: "G" }, ["G"]), full: see({ J: "G" }, ["E", "F"]), elective: see({ Q2: "J" }, ["J"], version(major)), two: see({ P2: "E", Q2: "G" }, ["E", "G"], of(row("many", 4, "E", "F", "G", "J", "P1", "P2", "Q1", "Q2"))),
    row: see({ Q2: "G" }, ["F"], of(row("one", 2, "E", "F", "G", "Q2"), { ...major, min_credits: 12 })) };
}

// 외국어 진행 강좌 1과목, 그것도 전공이어야 하는 줄(update234). 외국어 분반은 전선으로 넣은 J 와 아직 안 넣은 Q2 에만, 또는 J 에만 있다. J 를 P2 로 바꾸면 Q2 가 그 줄을 채우고, J 뿐이면 J 는 바꿀 수 없다
{
  const v = version(major, { id: "fl", type: "other", text: "외국어 진행 강좌", courses: [], status: "확인", foreign: { lang: "any", min_count: 1, major_count: 1, exclude: [] } });
  const lang = (...codes) => ({ terms: Object.fromEntries(["2026-1", "2026-2"].map((t) => [t, Object.fromEntries(codes.map((c) => [c, "001"]))])) });
  const see = (codes, swaps) => { const p = plan({ lectureLang: lang(...codes), swaps }, [], v); return { ...got(p), foreign: flat(p).filter((c) => c.foreign).map((c) => c.code), kinds: Object.fromEntries(flat(p).map((c) => [c.code, c.kind])), lack: p.foreignLeft.length }; };
  out.foreign = { two: see(["J", "Q2"]), swap: see(["J", "Q2"], { P2: "J" }), only: see(["J"]) };
}

// 외국어 진행 강좌를 채우려고 로드맵이 교양 자리에 넣은 과목(update281). 답은 [로드맵의 T 과목, 바꿀 과목]. again, late 는 자리가 셋일 때 바꾸기 전과 뒤의 학기: TA 를 바꾸면 남은 자리에 도로 넣지 않고, 2학기에만 열리는 TB 를 바꾸면 그 학기에 놓는다
{
  const tap = (n, ...codes) => ({ id: "tap", type: "ge", text: "누르는 교양", min_count: n, courses: listOf(...codes), status: "확인" }), fl = (n) => ({ id: "fl", type: "other", text: "외국어 진행 강좌", courses: [], status: "확인", foreign: { lang: "any", min_count: n, exclude: [] } });
  const go = (v, codes, swaps, had = []) => { const p = plan({ lectureLang: { terms: Object.fromEntries(["2026-1", "2026-2"].map((t) => [t, Object.fromEntries(codes.map((c) => [c, "001"]))])) }, swaps }, had, v); return [p, flat(p).filter((c) => c.code[0] === "T")]; };
  const two = version(tap(2, "TA", "TD", "TE", "TF"), fl(2)), three = version(tap(3, "TA", "TB", "TE", "TF"), fl(1)), when = (code, ...more) => more.map((swaps) => go(three, [code], swaps)[1].map((c) => `${c.code} ${c.term}`).join(", "));
  const see = (swaps, had) => { const [p, xs] = go(two, ["TA", "TD"], swaps, had); return [xs.map((c) => c.code).sort().join(" "), Object.fromEntries(xs.filter(open).map((c) => [c.code, c.alts.list.map((x) => x.code).join(" ")])), p.swapped.map((x) => x.from)]; };
  out.taught = { first: see({}), one: see({ TE: "TA" }), both: see({ TE: "TA", TF: "TD" }), slot: see({ TE: "2027-1" }), gone: see({ TE: "ZZ" }), done: see({ TE: "TA" }, ["TA"]), again: when("TA", {}, { TE: "TA" }), late: when("TB", {}, { TE: "TB" }) };
}

// 학점만 남은 교양 줄의 자리 [수, 학점](update232, 디자인 12/24 '하나를 고르면 남은 과목 수가 늘어'): 첫 과목 S1(3학점)을 고르거나 들으면 남은 목록의 첫 과목이 1학점짜리 L1 이 된다
const seats = (p, row) => p.terms.flatMap((t) => t.slots.filter((s) => s.row === row)).reduce(([n, c], s) => [n + s.count, c + s.credits], [0, 0]);
{
  const v = version({ id: "sci", type: "ge", text: "과학 8학점", min_credits: 8, courses: listOf("S1", "L1", "S2", "L2", "S3"), status: "확인" });
  out.seats = { made: [plan({}, [], v), plan({ swaps: { S1: null } }, [], v), plan({}, ["S1"], v), plan({ swaps: { L1: null } }, [], v), plan({ swaps: { S1: null } }, ["S2"], v)].map((p) => seats(p, "sci")) };
  const two = version({ id: "two", type: "ge", text: "기초 2과목 6학점", min_count: 2, min_credits: 6, courses: [], status: "확인", extra: { groups: [{ name: "가", min_count: 1, courses: listOf("S3", "L1", "L2") }, { name: "나", min_count: 1, courses: listOf("S1", "S2") }] } });
  out.seats.area = [plan({}, [], two), plan({}, ["S3", "L1"], two)].map((p) => seats(p, "two")); // 과목 수는 찼고 나 영역만 비었다
  const total = (code) => version({ id: "must", type: "ge", text: "꼭 듣는 교양", min_count: 1, courses: listOf(code), status: "확인" }, { id: "total", type: "ge", text: "교양 학점", min_credits: 12, sum: { of: "ge" }, courses: [], status: "확인" });
  out.seats.total = [["TC", { from: "2028-2", cap: 60 }], ["GX", {}]].map(([code, o]) => { const p = plan(o, [], total(code)); return [p.left.find((x) => x.code === code).reason, ...["geopt", "total"].map((row) => seats(p, row))]; });
}

// 자리에서 고른 과목의 값은 누른 자리의 학기다(update281). TB 는 2학기에만, TC 는 1학기에만 열린다. 답은 [고른 과목의 학기, 그 줄의 자리가 있는 학기와 수]
{
  const v = version({ id: "tap", type: "ge", text: "누르는 교양", min_count: 3, courses: listOf("TA", "TD", "TE", "TF", "TB", "TC"), status: "확인" });
  const tap = (swaps) => { const p = plan({ swaps }, [], v); return [Object.fromEntries(flat(p).filter((c) => c.code[0] === "T").map((c) => [c.code, c.term])), Object.fromEntries(p.terms.flatMap((t) => t.slots.filter((s) => s.row === "tap").map((s) => [t.term, s.count])))]; };
  out.near = { first: tap({}), null: tap({ TA: null }), here: tap({ TA: "2028-2" }), both: tap({ TA: "2028-1", TD: "2028-1" }), slot: tap({ TB: "2028-1" }), close: tap({ TB: "2027-1" }), back: tap({ TC: "2028-2" }),
    later: tap({ TA: "2028-2", TB: "2028-1" }), past: tap({ TA: "2026-2" }), chain: tap({ TA: "2028-2", TD: "TA" }) };
}

// 누른 학기에 못 놓을 때(update281). [학년, 요일, 열리는 학기]: U1 과 U2 는 시간이 겹치고, U5 는 4학년 과목이고, U6 은 2학기에만 열리고, U8 은 U7 의 연습인데 2학년 과목이다. 전공필수 M1~M4 는 해마다 1학기에. 자리는 2027-2, 2028-2, 2029-2 에 하나씩이다
{
  const see = { U1: [1, 0, "12"], U2: [1, 0, "12"], U3: [1, 1, "12"], U4: [1, 2, "12"], U5: [4, 3, "12"], U6: [1, 4, "2"], U7: [1, 2, "12"], U8: [2, 3, "12"], M1: [1, 0, "1"], M2: [2, 1, "1"], M3: [3, 2, "1"], M4: [4, 3, "1"] }, cls = (k) => (k[0] === "U" ? "교양" : "전필");
  const books = (h) => parseCourses({ courses: Object.entries(see).filter(([, x]) => x[2].includes(h)).map(([k, x]) => [k, k === "U8" ? "U7 과목 연습" : name(k), "가학과", 3, cls(k), "학사", [["001", "", "", [[x[1], k[0] === "U" ? 540 : 700, k[0] === "U" ? 615 : 775, "1", ""]]]]]) });
  const o = { from: "2027-1", to: "2030-2", entryYear: 2027, basis: { 1: books("1"), 2: books("2") }, earned: 100, offers: R.offerTable({ years: [2021, 2026], courses: Object.fromEntries(Object.entries(see).map(([k, x]) => [k, [x[0], ...["1", "2"].map((h) => (x[2].includes(h) ? "111111" : "000000")), cls(k)]])) }) };
  const v = { entry_years: [2021, 2027], credits: { grad: 130 }, requirements: [{ id: "core", type: "major_required", text: "전공필수", min_count: 4, courses: listOf("M1", "M2", "M3", "M4"), status: "확인" },
    { id: "tap", type: "ge", text: "누르는 교양", min_count: 3, courses: listOf("U1", "U2", "U3", "U4", "U5", "U6", "U7", "U8"), status: "확인" }] };
  const way = { ...v, requirements: [v.requirements[0], { id: "way", type: "ge", text: "갈래 교양", min_count: 1, courses: [], status: "확인", extra: { paths: [["U1", "U2"], ["U3", "U4"]].map((codes) => ({ codes, courses: listOf(...codes) })) } }] };
  const tap = (swaps, more = {}, ver = v) => Object.fromEntries(flat(plan({ ...o, ...more, swaps }, [], ver)).filter((c) => c.code[0] === "U").map((c) => [c.code, c.term]));
  out.tight = { slots: plan(o, [], v).terms.flatMap((t) => t.slots.filter((s) => s.row === "tap").map((s) => [t.term, s.count])), clash: [tap({ U1: "2028-2", U2: "2028-2" }), tap({ U2: "2028-2", U1: "2028-2" })], full: tap({ U3: "2029-2", U4: "2029-2", U1: "2029-2" }, { cap: 6 }),
    pair: [tap({ U7: "2028-2", U8: "2027-2" }), tap({ U8: "2027-2", U7: "2028-2" })], way: tap({ U1: "2027-1" }, {}, way), soon: tap({ U5: "2027-2" }), tie: tap({ U6: "2030-1" }), goal: tap({ U3: "2027-2", U4: "2027-2", U6: "2027-1" }),
    first: tap({ U1: "2030-2", U2: "2030-2" }, { from: "2030-1", cap: 12, prereqs: new Map([["U1", [{ code: "M1", kind: "required" }]]]) }) };
}

// 이론과 그 실험(update283). [이름, 학점, 열리는 학기]. 답은 [과목마다의 학기, 줄마다 남은 자리 수, 못 넣은 과목]. narrow: V1 이 데려온 V1L 은 두 줄 가운데 좁은 줄의 과목이다(맨 뒤는 V1L 의 줄). shut: V2L 은 2학기에만 열려 1학기뿐인 로드맵에는 오지 않는다.
// order: 한 학기에 6학점까지. 2028-2 에서 수리연습 1 을 골라도 수리 2 보다 앞에 있는 수리 1 은 그대로 있다
{
  const see = { V1: ["가 과목", 3, "12"], V1L: ["가 과목 실험", 1, "12"], V2: ["나 과목", 3, "12"], V2L: ["나 과목 실험", 1, "2"], V3: ["다 과목", 3, "12"], V4: ["라 과목", 3, "12"], W1: ["수리 1", 3, "12"], W2: ["수리 2", 3, "12"], W1L: ["수리연습 1", 1, "12"], M1: ["마 과목", 3, "1"], M2: ["바 과목", 3, "2"] };
  const cls = (k) => (k[0] === "M" ? "전필" : "교양"), ofs = (...codes) => codes.map((code) => ({ code, name: see[code][0], credits: see[code][1] })), row = (id, type, n, ...codes) => ({ id, type, text: id, min_count: n, courses: ofs(...codes), status: "확인" });
  const books = (h) => parseCourses({ courses: Object.entries(see).map(([k, x], i) => [k, x, i]).filter(([, x]) => x[2].includes(h)).map(([k, [n, cr]], i) => [k, n, "가학과", cr, cls(k), "학사", [["001", "", "", [[i % 5, 540 + 90 * Math.floor(i / 5), 615 + 90 * Math.floor(i / 5), "1", ""]]]]]) });
  const o = { from: "2028-1", basis: { 1: books("1"), 2: books("2") }, earned: 130, offers: R.offerTable({ years: [2021, 2026], courses: Object.fromEntries(Object.entries(see).map(([k, x]) => [k, [1, ...["1", "2"].map((h) => (x[2].includes(h) ? "111111" : "000000")), cls(k)]])) }) };
  const go = (rows, swaps, more = {}) => { const p = plan({ ...o, ...more, swaps }, [], { entry_years: [2021, 2026], credits: { grad: 130 }, requirements: rows }); return [Object.fromEntries(flat(p).map((c) => [c.code, c.term])), p.terms.flatMap((t) => t.slots).reduce((m, s) => ({ ...m, [s.row]: (m[s.row] || 0) + s.count }), {}), p.left.map((x) => x.code), ...flat(p).filter((c) => c.code === "V1L").map((c) => c.why[0].row)]; };
  const wide = row("wide", "ge", 3, "V1", "V1L", "V2", "V2L", "V3", "V4"), must = [row("must", "ge", 2, "W1", "W2"), row("late", "ge", 1, "W1L", "V3"), row("core", "major_required", 2, "M1", "M2")], tight = { from: "2027-1", cap: 6 };
  out.labs = { narrow: go([row("lab", "ge", 1, "V1L", "V3"), wide], { V1: "2028-1" }), shut: go([wide], { V2: "2028-1" }, { to: "2028-1" }), order: [{}, { W1L: "2028-2" }].map((swaps) => go(must, swaps, tight)) };
}

// 바꾼 과목이 제 학년의 학기마다 시간이 겹칠 때(update248): W(3학년), Y, Z(4학년)는 모두 월요일 9시이고 1학기에만 열린다. X(1학년)를 Z 로 바꾼다
{
  const grades = { X: 1, W: 3, Y: 4, Z: 4 }, codes = Object.keys(grades), books = parseCourses({ courses: codes.map((k) => [k, name(k), "가학과", 3, "전선", "학사", [["001", "", "", [[k === "X" ? 1 : 0, 540, 615, "1", ""]]]]]) });
  const o = { from: "2027-1", to: "2030-2", entryYear: 2027, basis: { 1: books, 2: [] }, offers: R.offerTable({ years: [2021, 2026], courses: Object.fromEntries(codes.map((k) => [k, [grades[k], "111111", "000000", "전선"]])) }), earned: 100 };
  const v = { entry_years: [2021, 2027], credits: { grad: 130 }, requirements: [{ id: "three", type: "major_choose", text: "선택필수", min_count: 3, courses: listOf(...codes), status: "확인" }] };
  out.stay = [plan(o, [], v), plan({ ...o, swaps: { Z: "X" } }, [], v)].map((p) => got(p).at);
}

// 자리가 없던 과목(update295): 한 학기에 6학점까지인데 고르는 전공 셋이 남아서 P2 는 못 넣는다. 넣은 과목을 바꿔도 P2 가 새 과목 대신 들어오지 않는다. P2 를 직접 골랐으면 그 자리는 P2 의 것이다
{
  const three = { entry_years: [2021, 2026], credits: { grad: 130 }, requirements: [{ id: "three", type: "major_choose", text: "고르는 전공", min_count: 3, courses: listOf("J", "P2", "Q2", "Q1"), status: "확인" }] };
  out.seatless = [{}, { Q2: "J" }, { Q2: "Q1" }, { P2: "J" }].map((swaps) => { const p = plan({ from: "2028-1", to: "2028-1", cap: 6, earned: 121, swaps }, [], three); return [flat(p).map((c) => c.code).sort().join(" "), p.left.map((x) => x.code).join(" "), p.notSwapped.map((x) => x.code)]; });
}

// 과목을 이어 바꾼다(update302). { 번호: [학점, 열리는 학기, 요일, 시작] } 가운데 count 과목을 두 학기에 6학점까지씩. 답은 바꿀 때마다 [과목마다의 학기, 못 넣은 과목, 거절된 과목]
// stay: N, P 는 D 와 시간이 같다. turn: N 이 들어오느라 비켜 간 G 를 바꾼다. again: 바꿔서 나갔던 D 를 E 대신 다시 고른다. tight, whole: 옛 과목이 자리를 지키면 거절되거나(D) 빠지는(D) 것이 생긴다
{
  const go = (see, count, ...pairs) => {
    const books = (h) => parseCourses({ courses: Object.entries(see).filter(([, x]) => x[1].includes(h)).map(([k, x]) => [k, name(k), "가학과", x[0], "전선", "학사", [["001", "", "", [[x[2], x[3], x[3] + 75, "1", ""]]]]]) });
    const o = { from: "2027-1", to: "2027-2", cap: 6, earned: 130, prereqs: new Map(), basis: { 1: books("1"), 2: books("2") }, offers: R.offerTable({ years: [2021, 2026], courses: Object.fromEntries(Object.entries(see).map(([k, x]) => [k, [1, ...["1", "2"].map((h) => (x[1].includes(h) ? "111111" : "000000")), "전선"]])) }) };
    const v = { entry_years: [2021, 2026], credits: { grad: 130 }, requirements: [{ id: "many", type: "major_choose", text: "고르는 전공", min_count: count, courses: Object.entries(see).map(([code, x]) => ({ code, name: name(code), credits: x[0] })), status: "확인" }] };
    return pairs.map((_, i) => { const p = plan({ ...o, swaps: Object.fromEntries(pairs.slice(0, i).map(([from, to]) => [to, from])) }, [], v); return [Object.fromEntries(flat(p).map((c) => [c.code, c.term.at(-1)]).sort()), p.left.map((x) => x.code), p.notSwapped.map((x) => x.code)]; });
  };
  out.inTurn = {
    stay: go({ A: [3, "1", 1, 540], D: [3, "1", 0, 540], E: [3, "2", 2, 540], N: [3, "12", 0, 540], P: [3, "12", 0, 540] }, 3, ["A", "N"], ["D", "P"], []),
    turn: go({ A: [1, "1", 0, 540], E: [4, "2", 1, 540], F: [2, "1", 2, 540], G: [2, "12", 3, 540], N: [3, "1", 4, 540], P: [1, "12", 4, 630] }, 4, ["A", "N"], ["G", "P"], []),
    again: go({ A: [1, "12", 0, 630], B: [3, "12", 3, 630], D: [1, "1", 0, 630], E: [3, "1", 0, 540], F: [1, "12", 2, 630], G: [3, "12", 0, 540] }, 4, ["D", "G"], ["E", "D"], ["A", "F"], []),
    tight: go({ A: [3, "12", 0, 630], B: [3, "1", 3, 630], D: [3, "1", 3, 630], E: [3, "12", 2, 540], F: [2, "12", 0, 540], G: [2, "12", 3, 540], H: [2, "12", 3, 540] }, 5, ["A", "H"], ["B", "A"], ["F", "D"], []),
    whole: go({ A: [3, "12", 0, 630], B: [2, "12", 1, 540], D: [3, "12", 1, 540], E: [3, "12", 0, 630], F: [3, "1", 1, 630], G: [3, "12", 2, 630], H: [1, "1", 3, 540], J: [2, "1", 1, 540], K: [3, "12", 1, 630] }, 5, ["E", "J"], ["F", "G"], ["A", "E"], ["B", "H"], []),
  };
}

// 한도를 두고 인정하는 다른 학과 과목(update238): 나학과 K1~K5 는 6학점까지(K4 는 A 와 내용이 같다), 다학과의 81과목은 너무 많아 번호로 적은 Z7 만. 전공 27학점이라 전선 셋이 들어간다
{
  const others = { ...Object.fromEntries([1, 2, 3, 4, 5].map((i) => [`K${i}`, ["나학과", i === 1 ? "전필" : "전선"]])), ...Object.fromEntries(Array.from({ length: 81 }, (_, i) => [`Z${i}`, ["다학과", "전선"]])) };
  const more = parseCourses({ courses: Object.entries(others).map(([k, [dept, cls]], i) => [k, name(k), dept, 3, cls, "학사", [["001", "", "", [[5, 480 + 10 * i, 485 + 10 * i, "1", ""]]]]]) });
  const o = { basis: { 1: [...basis[1], ...more], 2: [...basis[2], ...more] },
    offers: R.offerTable({ years: [2021, 2026], courses: Object.fromEntries([...Object.entries(COURSES).map(([k, [cls, grade, one, two]]) => [k, [grade, one, two, cls]]), ...Object.entries(others).map(([k, [, cls]]) => [k, [3, "111111", "111111", cls]])]) }) };
  const see = (swaps, had = [], { accept = {}, sum = {}, role = "single", also = [], credits = 27, grade = "A0", given = null } = {}) => { // given: 학생이 전공에 넣고 뺀 과목(update286)
    const rule = { id: "rec", type: "rule", text: "인정", courses: [], status: "확인", accept: { max: 6, parts: [{ depts: ["나학과"] }, { depts: ["다학과"], courses: listOf("Z7") }], twins: [["K4", "A"]], ...accept } };
    const v = version({ ...major, min_credits: credits, sum: { of: "major", ...sum } }, rule), picks = [{ program, version: v, role }, ...also];
    const recs = had.map((code) => ({ code, key: code, name: name(code), credits: 3, earned: 3, term: "2026-2", cls: others[code][1], dept: others[code][0], grade })), counted = R.majorCourses(recs, picks);
    const rows = R.evaluateProgram(program, v, recs, { role, entryYear: 2025, counted: counted[0] });
    const mine = given ? R.gradView({ picks: picks.map((x) => ({ ...x, entryYear: 2025 })), records: recs, given }).plan[0] : { ...picks[0], rows, accepted: counted[0].rules };
    const q = R.planRoadmap([mine, ...also.map((x) => ({ ...x, rows: [] }))], { from: "2027-1", to: "2028-2", entryYear: 2025, fits, cap: 18, earned: 90 + 3 * had.length, taken: had, prereqs, ...o, swaps });
    const fill = flat(q).filter((c) => c.why.some((w) => w.row === "major-total"));
    return { fill: Object.fromEntries(fill.map((c) => [c.code, [c.cls, open(c) ? c.alts.list.filter((x) => others[x.code]).map((x) => x.code) : null]])), all: flat(q).map((c) => c.code), not: q.notSwapped.map((x) => [x.code, x.reason]),
      marks: [...new Set(fill.flatMap((c) => (c.alts ? c.alts.list : []).map((x) => `${Boolean(others[x.code])} ${Boolean(x.accepted)} ${x.cls}`)))].sort() };
  };
  const first = see({}), [a, b, c] = Object.keys(first.fill), other = { program: { id: "q", program: "나학과", depts: ["나학과"], code_prefixes: [] }, version: { entry_years: [2021, 2026], requirements: [] }, role: "double" };
  out.guests = { first, spots: [a, b, c], one: see({ K1: a }), two: see({ K1: a, Z7: b }), three: see({ K1: a, K2: b, K3: c }), had: see({}, ["K5"]), full: see({}, ["K5", "K3"]), count: see({ K2: a }, [], { accept: { max: null, count: 1 } }), crowd: see({ K1: a, K2: b }, ["K5"], { credits: 30 }), word: see({ K1: a, K2: b }, ["K5"], { credits: 30, accept: { letter: true }, grade: "S", given: { "p|2026-2|K5": true } }),
    twin: see({}, ["K4"]), kept: see({}, ["K4"], { accept: { letter: true }, grade: "S", given: { "p|2026-2|K4": true } }),
    part: see({ K1: a }, [], { accept: { parts: [{ depts: ["나학과"], max: 3 }, { courses: listOf("Z7", "Z8") }] } }), own: see({}, [], { sum: { own: true } }), minor: see({}, [], { accept: { roles: ["single"] }, role: "parallel" }), both: see({}, [], { role: "parallel", also: [other] }) };
}

// 2. 레포 자료: 바꿀 수 있는 자리마다 하나씩 바꿔 보고, 바꾼 과목을 다른 학기로 옮겨 본다. 분야가 나뉜 줄(수학교육과), 덧붙은 조건과 계절학기(전기·정보공학부), 전선이 모자란 과정(국사학과),
// 외국어 진행 강좌로 넣은 과목이 쓴 교양 자리(p-ff402de1), 영어(TEPS 를 넣은 것)
{
  const W = (p) => read(join("web", "data", p)), D = (p) => read(join("data", "requirements", p)), b = (x) => parseCourses(W(`semesters/${x}.json`));
  const courseMap = W("requirements/course_map.json"), areas = W("requirements/ge_areas.json"), common = D("common.json"), lectureLang = past(D("lecture_lang.json"));
  const real = { offers: R.offerTable(past(D("offers.json"))), basis: { 1: b("2026-1"), 2: b("2026-2"), S: b("2026-S"), W: b("2025-W") }, tracks: D("tracks.json"), fits, cap: 18, lectureLang };
  // 학점만 남은 교양 줄에서 첫 과목을 고르고, 듣는다: 물리학전공의 과학 16학점(통계학), 기계공학부의 수학 12학점(수학 1)과 과학 12학점(물리학 1)
  out.seats.repo = [["p-76162784", "phys-ge-science"], ["p-d8bff34e", "me-ge-math"], ["p-d8bff34e", "me-ge-science"]].map(([id, row]) => {
    const p = W(`requirements/programs/${id}.json`), ver = R.pickVersionFor(p, { entryYear: 2025 }).version, as = R.buildSameCourse(courseMap, [p]);
    const run = (records, swaps) => { const view = R.gradView({ picks: [{ program: p, version: ver, role: "single", entryYear: 2025 }], records, sameCourse: as, areas, common, lectureLang, teps: null });
      return R.planRoadmap(view.plan, { ...real, from: "2027-1", to: "2030-2", entryYear: 2025, earned: view.total, taken: view.taken, sameCourse: as, swaps }); };
    const first = run([], null), c = first.terms.flatMap((t) => t.slots).find((s) => s.row === row).alts.list[0], one = run([], { [c.code]: null }), had = (x) => ({ code: x.code, name: x.name, credits: x.credits, earned: x.credits, term: "2026-1", cls: "교양", grade: "A0" });
    const came = flat(one).filter((x) => x.cls === "교양" && x.code !== c.code && !flat(first).some((y) => y.code === x.code)); // 같이 들어온 실험(update283)
    return [c.name, seats(first, row), seats(one, row), seats(run([c, ...came].map(had), null), row), came.map((x) => x.name)];
  });
  // 필수 선이수에 딸려 들어온 연습(update233, 프론트엔드 12/24): 조선해양공학과의 교양 자리에 고급수학연습 1 만 고를 때와 고급수학 2 도 고를 때(고급수학 1 과 그 연습이 같이 들어온다)
  {
    const p = W("requirements/programs/p-c91f696e.json"), ver = R.pickVersionFor(p, { entryYear: 2024 }).version, as = R.buildSameCourse(courseMap, [p]);
    const view = R.gradView({ picks: [{ program: p, version: ver, role: "single", entryYear: 2024 }], records: [], sameCourse: as, areas, common, lectureLang, teps: null });
    out.tied = [{ "F31.106L": null }, { "F31.106L": null, "F31.107": null }].map((swaps) => {
      const has = new Map(flat(R.planRoadmap(view.plan, { ...real, from: "2027-1", to: "2030-2", entryYear: 2024, earned: view.total, taken: view.taken, sameCourse: as, swaps })).map((c) => [c.name, open(c)]));
      return Object.fromEntries(["고급수학 1", "고급수학연습 1", "고급수학 2"].filter((n) => has.has(n)).map((n) => [n, has.get(n)]));
    });
  }
  // 외국어로 진행하는 전공 과목이 하나뿐인 과정(update234): 산업인력개발학전공의 산업교육교재론. 전선 → [외국어 분반으로 셌나, 바꿀 수 있나]
  {
    const p = W("requirements/programs/p-ff402de1.json"), ver = R.pickVersionFor(p, { entryYear: 2025 }).version, as = R.buildSameCourse(courseMap, [p]);
    const view = R.gradView({ picks: [{ program: p, version: ver, role: "single", entryYear: 2025 }], records: [], sameCourse: as, areas, common, lectureLang, teps: null });
    out.foreign.repo = Object.fromEntries(flat(R.planRoadmap(view.plan, { ...real, from: "2027-1", to: "2030-2", entryYear: 2025, earned: view.total, taken: view.taken, sameCourse: as })).filter((c) => c.kind === "elective").map((c) => [c.name, [Boolean(c.foreign), open(c)]]));
  }
  // 바꾼 뒤에 같은 요건의 과목을 수강한 학생들(update284): 생물교육과의 교직이론, 역사교육과의 전공 셋, 외교학전공(중국외교정책론이 이제 분야가 아니라 전공 학점을 채운다). [로드맵에 없는 바꾼 과목, 바꾸지 않은 로드맵에 없는 원래 과목, 전공 과목 수의 차이]
  out.kept.repo = [["p-3b9c97b2", 2024, ["700.022"], { "700.023": "700.006" }], ["p-d569f217", 2023, ["712.316", "M1858.000700"], { "M1858.001500": "M1858.001600", "M1858.001300": "712.215", "712.332A": "712.233B" }],
    ["p-bbf86688", 2022, ["M1320.001600", "216B.341"], { "216B.342": "216B.214", "216A.403": "M1319.000800" }]].map(([id, year, took, swaps]) => {
    const p = W(`requirements/programs/${id}.json`), ver = R.pickVersionFor(p, { entryYear: year }).version, as = R.buildSameCourse(courseMap, [p]), books = [...real.basis[1], ...real.basis[2]];
    const records = took.map((code) => { const c = books.find((x) => x.id === code); return { code, name: c.name, dept: c.dept, credits: Number(c.credit), cls: c.cls, level: "학사", term: "2025-2", grade: "A0" }; });
    const view = R.gradView({ picks: [{ program: p, version: ver, role: "single", entryYear: year }], records, sameCourse: as, areas, common, lectureLang, teps: null });
    const [was, now] = [{}, swaps].map((x) => flat(R.planRoadmap(view.plan, { ...real, from: "2027-1", to: "2029-2", entryYear: year, earned: view.total, taken: view.taken, sameCourse: as, swaps: x }))), has = (xs, code) => xs.some((c) => as(c.code) === as(code)), majors = (xs) => xs.filter((c) => c.cls !== "교양").length;
    return [Object.keys(swaps).filter((k) => !has(now, k)), Object.values(swaps).filter((k) => !has(was, k)), majors(now) - majors(was)];
  });
  const r = out.repo = { courses: 0, slots: 0, english: 0, moves: 0, led: 0, not: {}, kept: 0, shifted: 0, bad: [] };
  const TWIN = { "F33.108": "F33.106L", "F33.109": "F33.107L", "F34.106": "F34.103L" }, twins = (a, b) => [[a, b], [b, a]].some(([t, l]) => l === `${t}L` || TWIN[t] === l); // 교양 이론과 그 실험, 연습(update283)
  for (const [id, year, seasonal, teps] of [["animal-biotech", 2025, false, 400], ["p-ddda9e11", 2025, false, null], ["p-121aa7bb", 2024, true, null], ["p-b1cc35e9", 2025, true, 500], ["chem-bio-eng", 2026, false, null], ["p-ff402de1", 2025, false, null], ["p-825e63cf", 2023, true, null]]) {
    const p = W(`requirements/programs/${id}.json`), ver = R.pickVersionFor(p, { entryYear: year }).version, as = R.buildSameCourse(courseMap, [p]);
    const view = R.gradView({ picks: [{ program: p, version: ver, role: "single", entryYear: year }], records: [], sameCourse: as, areas, common, lectureLang, teps: teps == null ? null : R.tepsBand(teps, "new", year) });
    const run = (o = {}) => R.planRoadmap(view.plan, { ...real, seasonal, from: "2027-1", to: "2030-2", entryYear: year, earned: view.total, taken: view.taken, sameCourse: as, ...o });
    const first = run(), was = new Map(flat(first).map((c) => [c.code, c.term])), say = (what, more) => r.bad.push([p.program, what, more]);
    // 같은 분야에서 하나만 들으면 되는 두 과목(물리학 2 와 고급물리학 2): 하나를 고르면 다른 하나는 빠지는 것이 맞다
    const either = (a, b) => ver.requirements.some((d) => ((d.extra && d.extra.groups) || []).some((g) => g.min_count === 1 && [a, b].every((x) => (g.courses || []).some((c) => as(c.code) === as(x)))));
    // 외국어 진행 강좌로 교양 자리에 들어온 과목(수학 1)은 같은 줄에서 다른 것을 고르면 빠질 수 있다(update281)
    const lent = new Map(flat(first).filter((c) => c.kind === "choice").map((c) => [c.code, c.why[0].row]));
    const spots = [...flat(first).filter(open).map((c) => ({ from: c.code, english: Boolean(c.options), alts: c.alts })), ...first.terms.flatMap((t) => t.slots.filter(open).map((x) => ({ from: null, alts: x.alts })))];
    if (text(run({ swaps: {} })) !== text(first)) say("빈 짝");
    spots.slice(0, 14).forEach(({ from, english, alts }, k) => {
      const { code } = alts.list[(k * 5 + 1) % alts.list.length], swaps = { [code]: from }, q = run({ swaps }), all = flat(q), now = new Map(all.map((c) => [c.code, c.term])), pair = `${from} → ${code}`;
      if (alts.list.some((x) => was.has(x.code))) say("로드맵에 있는 과목", pair);
      if (new Set(all.map((c) => as(c.code))).size !== all.length) say("두 번", pair);
      if (q.notSwapped.length) { r.not[q.notSwapped[0].reason] = (r.not[q.notSwapped[0].reason] || 0) + 1; if (q.swapped.length || text(q.terms) !== text(first.terms)) say("못 넣은 짝", pair); return; }
      r[from == null ? "slots" : english ? "english" : "courses"] += 1;
      if (text(q.swapped) !== text([{ code, from }]) || !now.has(code) || (from && now.has(from))) say("바꾸기", pair);
      const mine = all.find((c) => c.code === code);
      if (from && !(mine.alts && mine.alts.list.some((x) => x.code === from))) say("되돌리기", pair); // 옛 과목이 목록에 있다
      for (const [c, t] of was) if (c !== from) { if (now.get(c) === t) r.kept += 1; else { r.shifted += 1; if (!now.has(c) && !either(c, code) && !(lent.has(c) && mine.why.some((w) => w.row === lent.get(c)))) say("없어진 과목", [pair, c]); } }
      for (const t of q.terms) if (t.credits > (t.seasonal ? 9 : 18)) say("최대 학점", [pair, t.term, t.credits]);
      if (first.ok && !q.ok) say("졸업 목표", pair);
      const to = q.moveTo(code).find((x) => !x.here), z = to && run({ swaps, moves: { [code]: to.term } }); // 바꾼 과목을 옮긴다: 그 과목과, 한 학기에 있던 그 과목의 실험이나 연습만 간다(update283)
      if (z) { r.moves += 1; const then = new Map(flat(z).map((c) => [c.code, c.term])); const led = z.moved.filter((x) => x.code !== code && x.to === to.term && twins(x.code, code) && now.get(x.code) === now.get(code)).map((x) => x.code); r.led += led.length;
        if (then.get(code) !== to.term || z.moved.length !== 1 + led.length || z.swapped.length !== 1 || [...now].some(([c, t]) => c !== code && then.get(c) !== (led.includes(c) ? to.term : t))) say("바꾸고 옮기기", [pair, to.term]); }
    });
  }
}
console.log(JSON.stringify(out));
