// tests/test_roadmap_unsure.py 가 부른다: 자료가 '부분'이나 '충돌'인 전공 줄의 과목을 로드맵에 넣는 것과 전공 학점을 채운 전선을 바꾸는 것(web/js/requirements.js planRoadmap, update231), 확인되지 않은 전공 학점(update234)을
// 손으로 만든 과정과 레포 자료로 돌려 JSON 으로 낸다. QA 12/24: 경제학부 로드맵에 미시경제이론 같은 전공필수 다섯이 하나도 없고, 전공 21과목을 하나도 못 바꿨다.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as R from "../web/js/requirements.js";
import { parseCourses, feasible } from "../web/js/engine.js";
import { past } from "./past.mjs";

const [, , root] = process.argv;
const read = (p) => JSON.parse(readFileSync(join(root, p), "utf8"));
const fits = (cs) => feasible(cs), out = {};
const flat = (p) => p.terms.flatMap((t) => t.courses.map((c) => ({ ...c, term: t.term })));
const open = (x) => Boolean(x.alts && x.alts.list.length); // 바꿀 과목이 있나. alts 는 목록이 비어도 있다(update281)

// 1. 가짜 과정. A, B 전필(B 는 2학기만이고 K 가 필수 선이수), C 는 이제 안 열리는 전필, D, E, F 는 고르는 과목, S 는 확실한 줄에도 있는 과목, U 는 미확인 줄, V 는 문장형 조건이 붙은 줄,
// X1~X8 은 전공 학점을 채우는 전선(X3, X4 는 1학점, X7 은 X1 이 필수 선이수)
const ON = "111111", NO = "000000";
const COURSES = { A: ["전필", 2, ON, NO], B: ["전필", 2, NO, ON], C: ["전필", 2, "110000", NO], K: ["전필", 1, ON, ON], S: ["전필", 1, ON, ON], U: ["전필", 2, ON, ON], V: ["전필", 2, ON, ON],
  D: ["전선", 2, ON, ON], E: ["전선", 3, ON, ON], F: ["전선", 3, ON, ON], X1: ["전선", 2, ON, ON], X2: ["전선", 2, ON, ON], X3: ["전선", 2, ON, ON], X4: ["전선", 3, ON, ON], X5: ["전선", 3, ON, ON],
  X6: ["전선", 3, ON, NO], X7: ["전선", 3, ON, ON], X8: ["전선", 4, ON, ON] };
const credit = (code) => (["X3", "X4"].includes(code) ? 1 : 3), name = (code) => `${code} 과목`;
const offers = R.offerTable({ years: [2021, 2026], courses: Object.fromEntries(Object.entries(COURSES).map(([k, [cls, grade, one, two]]) => [k, [grade, one, two, cls]])) });
const book = (half) => parseCourses({ courses: Object.entries(COURSES).map(([k, v], i) => [k, v, i]).filter(([, v]) => v[1 + half].endsWith("1"))
  .map(([k, [cls], i]) => [k, name(k), "가학과", credit(k), cls, "학사", [["001", "", "", [[i % 5, 540 + 90 * Math.floor(i / 5), 615 + 90 * Math.floor(i / 5), "1", ""]]]]]) });
const basis = { 1: book(1), 2: book(2) }, listOf = (...codes) => codes.map((code) => ({ code, name: name(code), credits: credit(code) }));
const program = { id: "p", program: "가학과", depts: ["가학과"], code_prefixes: [] };
const row = (id, type, status, n, codes, more = {}) => ({ id, type, text: `${id} 줄`, name: id, min_count: n, courses: listOf(...codes), status, ...more });
const major = { id: "major-total", type: "other", text: "전공 학점", name: "전공 학점", min_credits: 24, sum: { of: "major" }, courses: [], status: "확인" };
const version = (...rows) => ({ entry_years: [2021, 2026], credits: { grad: 130 }, requirements: rows });
const prereqs = new Map([["B", [{ code: "K", kind: "required" }]], ["X7", [{ code: "X1", kind: "required" }]]]);
const plan = (v, o = {}, had = []) => {
  const rows = R.evaluateProgram(program, v, had.map((code) => ({ code, key: code, name: name(code), credits: credit(code), earned: credit(code), term: "2026-2", cls: COURSES[code][0], dept: "가학과", grade: "A0" })), { role: "single", entryYear: 2025 });
  return R.planRoadmap([{ program, version: v, role: "single", rows }], { from: "2027-1", to: "2029-2", entryYear: 2025, offers, basis, fits, cap: 18, earned: 70 + 3 * had.length, taken: had, prereqs, ...o });
};
const got = (p) => ({ at: Object.fromEntries(flat(p).map((c) => [c.code, c.term])), kind: Object.fromEntries(flat(p).map((c) => [c.code, c.kind])), check: flat(p).filter((c) => c.check).map((c) => c.code).sort(), tagged: flat(p).filter((c) => c.tags.at(-1) === "확인 필요").map((c) => c.code).sort(),
  slots: flat({ terms: p.terms.map((t) => ({ courses: t.slots })) }).filter((s) => s.kind === "major").map((s) => [s.row, s.credits, Boolean(s.check)]),
  notes: p.notes.map((n) => [n.row, n.reason]), left: p.left.map((x) => [x.code, x.reason, Boolean(x.check)]), ok: p.ok, swapped: p.swapped, not: p.notSwapped.map((x) => [x.code, x.from, x.reason]),
  alts: Object.fromEntries(flat(p).filter(open).map((c) => [c.code, [c.alts.row, c.alts.list.map((x) => x.code)]])) });

const core = row("core", "major_required", "부분", 3, ["A", "B", "S"]), sure = row("sure", "major_required", "확인", 1, ["S"]), pick = row("pick", "major_choose", "충돌", 2, ["D", "E", "F"]);
const quiet = [row("unknown", "major_required", "미확인", 1, ["U"]), row("words", "major_required", "부분", 1, ["V"], { extra: { note: "학과장이 정한 과목" } }), row("other", "other", "부분", 1, ["V"]),
  row("over", "major_choose", "부분", 4, ["U", "V"]), row("free", "major_choose", "부분", null, ["U", "V"])];
Object.assign(out, { unsure: got(plan(version(core, sure, pick, ...quiet))), certain: got(plan(version({ ...core, status: "확인" }, sure, { ...pick, status: "확인" }))),
  closed: got(plan(version(row("history", "major_required", "부분", 2, ["A", "C"])))), closedSure: got(plan(version(row("history", "major_required", "확인", 2, ["A", "C"])))), onlyClosed: got(plan(version(row("history", "major_required", "부분", 1, ["C"])))),
  half: got(plan(version(core, pick), {}, ["A", "D"])), done: got(plan(version(core, pick), {}, ["A", "B", "S", "D", "E"])), credits: got(plan(version(row("nine", "major_required", "부분", null, ["A", "B", "S"], { min_credits: 9 })))),
  full: got(plan(version(core), { from: "2029-2", to: "2029-2", cap: 5 })) });

// 전공 학점을 채운 전선 바꾸기: 확실한 줄(A, S 와 D, E, F 가운데 1과목)과 전공 24학점. 나머지 15학점을 X4(1학점), X5, X6, X8, X1, X7 로 채운다
const one = row("pick", "major_choose", "확인", 1, ["D", "E", "F"]), must = row("must", "major_required", "확인", 2, ["A", "S"]), fillV = version(must, one, major), run = (swaps, o = {}) => got(plan(fillV, { ...o, swaps }));
Object.assign(out, { fill: got(plan(fillV)), fillOne: run({ X2: "X5" }), fillMore: run({ X2: "X4" }), fillLess: run({ X3: "X5" }), fillListed: run({ E: "X5" }), fillBoth: run({ X2: "X5", F: "D" }), fillChain: run({ X2: "X5", E: "X2" }),
  fillMoved: run({ X2: "X5" }, { moves: { X2: "2029-1" } }), fillFew: got(plan(version(must, one, { ...major, min_credits: 20 }))) });

// 이 학번의 자료로 확인되지 않은 전공 학점(update234): 확실한 줄일 때와 같은 전선을 넣되 표시를 단다. 확실한 학점 줄이 함께 있으면 그 줄이 고른 것에는 달지 않는다
const loose = { ...major, id: "loose", status: "부분" }, looseV = version(must, one, loose);
Object.assign(out, { loose: got(plan(looseV)), looseSwap: got(plan(looseV, { swaps: { X2: "X5" } })), looseMany: got(plan(version(must, one, { ...loose, min_credits: 40 }))),
  looseBoth: got(plan(version(must, one, loose, { ...major, min_credits: 16 }))), looseSome: got(plan(looseV, {}, ["A", "S", "X5"])), looseDone: got(plan(looseV, {}, ["A", "S", "D", "X1", "X2", "X5", "X6", "X8"])) });

// 2. 레포 자료: 전공마다 1학년이 아무것도 듣지 않았을 때, 다 들어야 하는 전공 줄은 자료가 부분이나 충돌이어도 남은 학기에 열리는 과목이 모두 로드맵에 있다(못 넣은 과목이면 그 까닭과 함께)
{
  const W = (p) => read(join("web", "data", p)), D = (p) => read(join("data", "requirements", p)), b = (x) => parseCourses(W(`semesters/${x}.json`));
  const courseMap = W("requirements/course_map.json"), areas = W("requirements/ge_areas.json"), common = D("common.json"), lectureLang = past(D("lecture_lang.json"));
  const real = { offers: R.offerTable(past(D("offers.json"))), basis: { 1: b("2026-1"), 2: b("2026-2"), S: b("2026-S"), W: b("2025-W") }, tracks: D("tracks.json"), fits, lectureLang, seasonal: true };
  const r = out.repo = { programs: 0, rows: 0, missing: [], closed: [], untagged: [], electives: 0, fixed: 0, swaps: 0, bad: [], totals: {} };
  for (const f of readdirSync(join(root, "web", "data", "requirements", "programs"))) for (const year of [2024, 2026]) {
    const p = W(`requirements/programs/${f}`);
    if (p.kind !== "major" || (p.exists_for && (year < p.exists_for[0] || year > p.exists_for[1]))) continue;
    const ver = R.pickVersionFor(p, { entryYear: year }).version;
    if (!ver) continue;
    const as = R.buildSameCourse(courseMap, [p]), view = R.gradView({ picks: [{ program: p, version: ver, role: "single", entryYear: year }], records: [], sameCourse: as, areas, common, lectureLang, teps: null });
    const defs = new Map(ver.requirements.map((x) => [x.id, x])), mine = view.plan[0].rows.filter((x) => x.state === "check" && ["major_required", "major_choose", "major_elective", "thesis"].includes(x.type) && ["부분", "충돌"].includes(x.status)
      && (x.left || []).length && x.need.count === x.left.length && !(defs.get(x.id) || {}).extra);
    const econ = p.id === "p-26c40934" && year === 2024; // 경제학부: 전선 바꾸기도 여기서
    const total = year === 2026 && view.plan[0].rows.find((x) => x.id === "major-total-unsure"); // 2026학번의 전공 학점이 확인되지 않은 과정
    if (!mine.length && !econ && !total) continue;
    const from = "2027-1", to = R.defaultRoadmapTarget(year, from, { grade: 1, gradeYear: 2027, years: R.roadmapYears(p, common).years });
    const go = (o = {}) => R.planRoadmap(view.plan, { ...real, cap: 21, from, to, entryYear: year, gradeAt: { year: 2027, grade: 1 }, earned: view.total, total: (ver.credits && ver.credits.grad) || 130, taken: view.taken, sameCourse: as, ...o });
    const first = go(), all = flat(first), has = new Map([...all, ...first.left].map((c) => [as(c.code), c])), group = as.group || (() => []);
    r.programs += 1;
    for (const x of mine) {
      r.rows += 1;
      for (const c of x.left) {
        const hit = [c.code, ...(c.alt_codes || []), ...group(c.code)].map((k) => has.get(as(k))).find(Boolean) || all.find((y) => y.name === c.name && y.why.some((w) => w.row === x.id));
        if (!hit) r[first.notes.some((n) => n.row === x.id) ? "closed" : "missing"].push([p.program, year, x.id, c.name]); // closed: 이제 안 열리는 과목이라 알림으로 남긴 줄
        else if (hit.why.every((w) => mine.some((y) => y.id === w.row)) && !(hit.check && (!hit.tags || hit.tags.includes("확인 필요")))) r.untagged.push([p.program, c.name]);
      }
    }
    if (total) { // 전공 학점까지 채웠나: 넣은 전공 과목과 자리의 학점, 그 줄이 넣은 과목 가운데 표시가 없는 것
      const own = [...all.filter((c) => c.why.some((w) => w.row === total.id)), ...first.terms.flatMap((t) => t.slots).filter((s) => s.row === total.id)];
      r.totals[p.program] = [total.need.credits, own.length, own.filter((x) => !x.check).length, first.notes.some((n) => n.row === total.id)];
    }
    if (!econ) continue;
    const was = new Map(all.map((c) => [c.code, c.term])), picks = all.filter((c) => c.kind === "elective");
    r.electives = picks.length; r.fixed = picks.filter((c) => !open(c)).length; r.core = all.filter((c) => c.why.some((w) => w.row === "econ-core")).length;
    picks.filter(open).slice(0, 6).forEach((c, i) => {
      const alt = c.alts.list[(i * 7 + 1) % c.alts.list.length], q = go({ swaps: { [alt.code]: c.code } }), now = new Map(flat(q).map((x) => [x.code, x])), pair = `${c.name} → ${alt.name}`;
      if (q.notSwapped.length || !now.has(alt.code) || now.has(c.code)) return r.bad.push(["바꾸기", pair]);
      r.swaps += 1;
      if (![...was].every(([code, t]) => code === c.code || (now.has(code) && now.get(code).term === t))) r.bad.push(["다른 과목", pair]);
      if (!now.get(alt.code).alts.list.some((x) => x.code === c.code)) r.bad.push(["되돌리기", pair]);
    });
  }
}
console.log(JSON.stringify(out));
