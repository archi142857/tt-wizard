// tests/test_similar_courses.py 가 부른다: 비슷한 과목을 모두 수강해도 몇 과목만 전공으로 인정하는 과정(줄의 similar, 인정 규칙의 twins, update267)의 셈과 로드맵(web/js/requirements.js)을 돌려 JSON 으로 낸다.
// 1 은 손으로 만든 과정, 2 는 레포 자료(그런 과정마다 로드맵을 짜고, 로드맵의 과목을 다 들은 것으로 넣어 요건이 차는지 본다)
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as R from "../web/js/requirements.js";
import { parseCourses, feasible } from "../web/js/engine.js";
import { past } from "./past.mjs";

const [, , root] = process.argv;
const read = (p) => JSON.parse(readFileSync(join(root, p), "utf8")), fits = (cs) => feasible(cs), out = { count: {}, plan: {}, repo: [] };
const flat = (p) => p.terms.flatMap((t) => t.courses.map((c) => ({ ...c, term: t.term })));

// ---------------------------------------------------------------- 1. 손으로 만든 과정(가학과). F 로 시작하는 과목은 4학점, 나머지는 3학점. K 는 나학과, 나머지는 가학과의 전선. H 는 이제 안 열린다
const CODES = ["S", "A1", "A2", "A3", "T", "B1", "B2", "B3", "B4", "F1", "X1", "X2", "X3", "X4", "K1", "K2", "K3", "H"];
const credit = (code) => (code[0] === "F" ? 4 : 3), dept = (code) => (code[0] === "K" ? "나학과" : "가학과"), listOf = (codes) => codes.split(" ").map((code) => ({ code, name: `${code} 과목`, credits: credit(code) }));
const program = { id: "p", program: "가학과", depts: ["가학과"], code_prefixes: [] }, second = { id: "q", program: "나학과", depts: ["나학과"], code_prefixes: [] };
const similar = (...sets) => ({ id: "one", type: "rule", text: "비슷한 과목", courses: [], status: "확인", similar: sets.map(([codes, most]) => ({ codes: codes.split(" "), ...(most ? { most } : {}) })) });
const choose = (id, n, codes) => ({ id, type: "major_choose", text: id, min_count: n, courses: listOf(codes), status: "확인" });
const need = (code) => ({ id: "must", type: "major_required", text: "전공필수", min_count: 1, courses: listOf(code), status: "확인" });
const total = (n, sum = {}) => ({ id: "total", type: "other", text: "전공 학점", min_credits: n, sum: { of: "major", ...sum }, courses: [], status: "확인" });
const accept = (twins, more = {}) => ({ id: "guest", type: "rule", text: "인정", courses: [], status: "확인", accept: { parts: [{ depts: ["나학과"] }], twins, ...more } });
const version = (...rows) => ({ entry_years: [2021, 2026], credits: { grad: 130, single: 60 }, requirements: rows });
const rec = (x, i) => { const [code, grade = "A0", term] = x.split(":"); return { code, name: `${code} 과목`, credits: credit(code), cls: "전선", dept: dept(code), level: "학사", term: term || `202${2 + Math.floor(i / 6)}-${1 + (Math.floor(i / 3) % 2)}`, no: "001", grade }; };
const view = (v, had, { role = "single", also = [] } = {}) => R.gradView({ picks: [{ program, version: v, role, entryYear: 2022 }, ...also], records: (had ? had.split(" ") : []).map(rec), sameCourse: (c) => c });
/** 줄마다 [상태, 과목 수, 학점], 학점 줄이 까닭과 함께 보이는 것, 시트가 읽는 판의 표시 */
const see = (v, had, o) => {
  const w = view(v, had, o), p = w.plan[0], marks = p.version.requirements.flatMap((r) => [...(r.courses || []), ...(((r.extra || {}).groups || []).flatMap((g) => g.courses || []))].filter((c) => c.why).map((c) => `${r.id} ${c.code} ${c.why}`));
  return { rows: Object.fromEntries(p.rows.map((r) => [r.id, [r.state, r.have.count, r.have.credits]])), marks, why: p.rows.flatMap((r) => (r.all || []).filter((c) => c.why).map((c) => `${r.id} ${c.code} ${c.why}`)),
    left: Object.fromEntries(p.rows.filter((r) => r.missing || r.left).map((r) => [r.id, (r.missing || r.left).map((c) => c.code)])), general: w.credits.general, total: w.total };
};
const two = version(similar(["S T"]), choose("a", 3, "S A1 A2 A3"), choose("b", 4, "T B1 B2 B3 B4"), total(60));
Object.assign(out.count, {
  earlier: see(two, "S A1 A2 T B1 B2 B3"), later: see(two, "T A1 A2 S B1 B2 B3"), // 어느 쪽을 빼도 1과목이 남으면 먼저 들은 것을 인정한다
  spareA: see(two, "S A1 A2 A3 T B1 B2 B3"), spareB: see(two, "T A1 A2 S B1 B2 B3 B4"), // 과목이 남는 줄에서 뺀다
  one: see(two, "S A1 B1"), failed: see(two, "S:F A1 A2 T B1 B2 B3"), none: see(version(...two.requirements.slice(1)), "S A1 A2 T B1 B2 B3"),
  credits: see(version(similar(["X1 F1"]), total(60)), "X1 F1 X2"), // 학점이 많은 쪽을 인정한다
  most: see(version(similar(["X1 X2 X3", 2]), choose("c", 2, "X1 X2 X3 X4"), total(60)), "X1 X2 X3"), full: see(version(similar(["X1 X2 X3", 2]), choose("c", 3, "X1 X2 X3 X4"), total(60)), "X1 X2"),
  role: see(version({ ...similar(["S T"]), applies_to: ["double"] }, total(60)), "S T"),
  groups: see(version(similar(["S T"]), { id: "g", type: "distribution", text: "분야", min_count: 7, courses: [], status: "확인", extra: { groups: [{ name: "가", min_count: 3, courses: listOf("S A1 A2 A3") }, { name: "나", min_count: 4, courses: listOf("T B1 B2 B3 B4") }] } }), "S A1 A2 A3 T B1 B2 B3"),
  // 인정에서 뺀 과목은 그 과정의 인정 규칙으로 되돌아오지 않지만, 다른 전공은 인정할 수 있다
  back: see(version(similar(["S T"]), accept([], { parts: [{ depts: ["가학과"] }] }), total(60)), "S T"),
  other: view(version(similar(["S T"]), total(60)), "S T", { role: "parallel", also: [{ program: second, version: version(accept([], { parts: [{ depts: ["가학과"], not: ["S"] }] }), total(39)), role: "double", entryYear: 2022 }] }).plan.map((p) => p.rows.at(-1).have.credits),
});

const offers = R.offerTable({ years: [2021, 2026], courses: Object.fromEntries(CODES.map((k) => [k, [k[0] === "X" ? 4 : 2, ...(k === "H" ? ["110000", "000000"] : ["111111", "111111"]), "전선"]])) });
const book = parseCourses({ courses: CODES.filter((k) => k !== "H").map((k, i) => [k, `${k} 과목`, dept(k), credit(k), "전선", "학사", [["001", "", "", [[i % 5, 540 + 90 * Math.floor(i / 5), 615 + 90 * Math.floor(i / 5), "1", ""]]]]]) }), basis = { 1: book, 2: book };
const plan = (v, had = "", o = {}) => {
  const w = view(v, had);
  return R.planRoadmap(w.plan, { from: "2027-1", to: "2028-2", entryYear: 2025, offers, basis, fits, cap: 18, earned: 100, taken: w.taken, ...o });
};
/** 로드맵과, 그 과목을 다 들은 것으로 넣어 다시 센 줄 */
const go = (v, had = "", o = {}) => {
  const p = plan(v, had, o), courses = flat(p), codes = courses.map((c) => c.code).sort(), after = see(v, [had, ...courses.map((c) => `${c.code}:A0:${c.term}`)].filter(Boolean).join(" ")).rows;
  return { ok: p.ok, codes, slots: p.terms.flatMap((t) => t.slots.filter((s) => s.kind === "major")).reduce((n, s) => n + s.credits, 0), after, alts: Object.fromEntries(courses.filter((c) => c.alts && c.alts.list.length).map((c) => [c.code, c.alts.list.map((x) => x.code).sort()])), not: p.notSwapped.map((x) => x.code) };
};
const tight = version(similar(["A1 T"]), choose("a", 3, "A1 A2 A3 B4"), choose("b", 3, "T B1 B2 H")); // H 가 안 열려서 줄 b 는 T 가 있어야 찬다. 줄 a 가 먼저 고르고 A1 이 맨 앞이다
Object.assign(out.plan, {
  fresh: go(two), tight: go(tight), inside: go(version(similar(["A1 A2"]), choose("c", 2, "A1 A2 B1"))), had: go(two, "S"), swap: go(two, "", { swaps: { T: "S" } }), // S 를 고른 자리를 T 로
  fill: go(version(similar(["X1 X2"]), total(12)), "", {}), most: go(version(similar(["A1 A2 A3 B1 B2 B3 B4 S T F1 X1 X2 X3 X4", 2]), total(9))), // 모두 비슷하면 2과목까지만 넣고 나머지는 자리로
  // 나학과의 K1 을 벌써 인정했고 전공필수 X1 이 내용이 같다: K1 이 빠질 몫까지 채운다. 전공필수가 아니면 X1 을 고르지 않는다
  oust: go(version(need("X1"), accept([["K1", "X1"]]), total(9)), "K1"), idle: go(version(accept([["K1", "X1", "A1"]]), total(9)), "K1"),
  // 둘 다 나학과 과목인 짝(K1 은 K2 를 들으면 인정하지 않는다): K1 을 들었거나 넣었으면 K2 도, K2 를 들었으면 K1 도 내놓지 않는다
  guests: [go(version(accept([["K1", "K2"]]), total(9))), go(version(accept([["K1", "K2"]]), total(9)), "K1"), go(version(accept([["K1", "K2"]]), total(9)), "K2"),
    go(version(accept([["K1", "K2"]]), total(9)), "", { swaps: { K1: "X1" } }), go(version(accept([["K1", "K2"]]), total(9)), "", { swaps: { K2: "X1" } })],
});
{ // 다음 학기 추천: 비슷한 과목 둘을 한 학기에 함께 담지 않는다
  const run = (v) => { const w = view(v, ""), sug = R.suggestCourses(w.plan, book); return R.planTerm(sug, w.plan, { cap: 30, fits: (cs) => fits(cs) }).map((c) => c.id).sort(); };
  const each = version(similar(["S T"]), choose("a", 1, "S"), choose("b", 1, "T"));
  out.plan.term = [run(each), run(version(...each.requirements.slice(1)))];
}

// ---------------------------------------------------------------- 2. 레포 자료
const W = (p) => read(join("web", "data", p)), D = (p) => read(join("data", "requirements", p)), b = (x) => parseCourses(W(`semesters/${x}.json`));
const courseMap = W("requirements/course_map.json"), areas = W("requirements/ge_areas.json"), common = D("common.json"), lectureLang = past(D("lecture_lang.json"));
const real = { offers: R.offerTable(past(D("offers.json"))), basis: { 1: b("2026-1"), 2: b("2026-2"), S: b("2026-S"), W: b("2025-W") }, tracks: D("tracks.json"), fits, cap: 18, lectureLang,
  seasonal: true, now: "2026-2", today: "2026-12-26", calendar: W("calendar.json"), seasonCap: 9 };
const progs = readdirSync(join(root, "data/requirements/programs")).map((f) => D(`programs/${f}`)), host = progs.find((p) => p.id === "p-26c40934"); // 경제학부: 연합전공과 부전공의 주전공으로
for (const p of progs) for (const v of p.versions) {
  const sets = v.requirements.flatMap((r) => (r.similar || []).map((s) => [r.applies_to || [], s.codes, s.most || 1])), twins = v.requirements.flatMap((r) => ((r.accept || {}).twins || []).map((codes) => [r.accept.roles || r.applies_to || [], codes]));
  if (!sets.length && !twins.length) continue;
  const entryYear = v.entry_years[1];
  for (const role of ["single", "parallel", "double", "minor"].filter((x) => [...sets, ...twins].some(([roles]) => roles.includes(x)))) {
    const list = ["single", "parallel"].includes(role) ? [[p, role]] : [[host, "parallel"], [p, role]], as = R.buildSameCourse(courseMap, list.map(([x]) => x));
    const picks = list.map(([x, r]) => ({ program: x, role: r, entryYear, version: x === p ? v : R.pickVersionFor(x, { entryYear }).version }));
    const look = (records) => R.gradView({ picks, records, sameCourse: as, areas, common, lectureLang, teps: 4 });
    const w = look([]), q = R.planRoadmap(w.plan, { ...real, from: "2027-1", to: "2030-2", entryYear, gradeAt: { grade: 1, year: 2027 }, sameCourse: as, taken: w.taken, total: (picks[0].version.credits || {}).grad || 130 });
    const put = flat(q), keys = new Set(put.map((c) => as(c.code)));
    const known = new Map([1, 2, "S", "W"].flatMap((h) => real.basis[h].map((c) => [c.id, c])));
    const end = look(put.map((c) => { const x = known.get(c.code) || {}; return { code: c.code, name: c.name, credits: c.credits, cls: x.cls || c.cls || "전선", dept: x.dept || "", level: "학사", term: c.term, no: "001", grade: "A0" }; })).plan.at(-1);
    const held = q.terms.flatMap((t) => t.slots.filter((s) => s.kind === "major" && s.program === p.id)).reduce((n, s) => n + s.credits, 0);
    out.repo.push({ id: p.id, year: entryYear, role, ok: q.ok, over: [...sets.filter(([roles, codes, most]) => roles.includes(role) && new Set(codes.map(as).filter((k) => keys.has(k))).size > most),
      ...twins.filter(([roles, [first, ...rest]]) => roles.includes(role) && keys.has(as(first)) && rest.some((k) => keys.has(as(k))))].map(([, codes]) => codes), slots: held,
      short: end.rows.filter((r) => r.state === "remaining" && r.type !== "ge" && !(v.requirements.find((x) => x.id === r.id) || {}).foreign).map((r) => [r.id, r.short ? r.short.left : (r.missing || []).length, r.short ? r.short.unit : "과목"]) });
  }
}
process.stdout.write(JSON.stringify(out));
