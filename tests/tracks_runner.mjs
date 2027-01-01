// tests/test_requirement_tracks.py 가 부른다: 첨단융합학부의 교과인증과정 트랙(web/js/requirements.js, update246)을 사례마다 계산해 JSON 으로 낸다.
// 사례: { picks: [[과정, 학번, 역할]], records: [과목], plan?: { grade: 2027년의 학년, swaps?, seasonal? } }. plan 이 있으면 로드맵의 트랙 자리와 과목도
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as R from "../web/js/requirements.js";
import { parseCourses, feasible } from "../web/js/engine.js";
import { past } from "./past.mjs";

const [, , root, casesPath] = process.argv;
const read = (p) => JSON.parse(readFileSync(join(root, p), "utf8")), W = (p) => read(join("web", "data", p)), D = (p) => read(join("data", "requirements", p)), book = (x) => parseCourses(W(`semesters/${x}.json`));
const common = D("common.json"), lectureLang = past(D("lecture_lang.json")), courseMap = W("requirements/course_map.json"), areas = W("requirements/ge_areas.json"), ID = "sti-track";
const real = { offers: R.offerTable(past(D("offers.json"))), basis: { 1: book("2026-1"), 2: book("2026-2"), S: book("2026-S"), W: book("2025-W") }, tracks: D("tracks.json"), fits: (cs) => feasible(cs), cap: 18, lectureLang };
const map = (xs, f) => Object.fromEntries(xs.map(f).filter(([, v]) => v !== undefined));
const open = (x) => Boolean(x.alts && x.alts.list.length); // 바꿀 과목이 있나. alts 는 목록이 비어도 있다(update281)

const cases = JSON.parse(readFileSync(casesPath, "utf8")).map((c) => {
  const picks = c.picks.map(([id, entryYear, role]) => { const program = W(`requirements/programs/${id}.json`); return { program, entryYear, role, version: R.pickVersionFor(program, { entryYear }).version }; });
  const sameCourse = R.buildSameCourse(courseMap, picks.map((p) => p.program)), view = R.gradView({ picks, records: c.records, sameCourse, areas, common, lectureLang, teps: 4 });
  const row = view.bundles.flatMap((b) => b.rows).find((r) => r.id === ID), plain = view.plan[0].rows.find((r) => r.id === ID);
  const tests = R.majorTests(c.records, picks, { sameCourse, rules: common });
  const alone = R.evaluateProgram(picks[0].program, picks[0].version, R.tidyRecords(c.records, sameCourse).courses, { role: picks[0].role, sameCourse, entryYear: picks[0].entryYear }).find((r) => r.id === ID);
  const got = { value: row.value.text, state: plain.state, summary: row.sheet.summary, progress: row.progress, missing: (plain.missing || []).map((m) => m.code), undecided: Boolean(plain.undecided),
    groups: map(row.sheet.groups, (g) => [g.name, { need: g.need, value: g.value.text, counted: g.codes, order: g.courses.map((x) => x.code), why: map(g.courses, (x) => [x.code, x.why]), moved: map(g.courses, (x) => [x.code, x.moved]) }]),
    credits: { total: view.total, ge: view.credits.ge, general: view.credits.general, majors: picks.map((p) => view.credits.majors[p.program.id]) }, gpa: tests.map((t) => c.records.filter((x) => t(x)).map((x) => x.code)),
    rows: map(view.bundles.flatMap((b) => b.rows).filter((r) => /^sti-future/.test(r.id)), (r) => [r.id, r.value.text]), alone: JSON.stringify([alone.state, alone.groups]) === JSON.stringify([plain.state, plain.groups]) };
  if (!c.plan) return got;
  const entryYear = picks[0].entryYear, to = R.defaultRoadmapTarget(entryYear, "2027-1", { grade: c.plan.grade, gradeYear: 2027, years: R.roadmapYears(picks[0].program, common).years });
  const p = R.planRoadmap(view.plan, { ...real, from: "2027-1", to, entryYear, gradeAt: { grade: c.plan.grade, year: 2027 }, sameCourse, taken: view.taken, earned: view.total, seasonal: Boolean(c.plan.seasonal), swaps: c.plan.swaps || null });
  const courses = p.terms.flatMap((t) => t.courses.map((x) => ({ ...x, term: t.term }))), slots = p.terms.flatMap((t) => t.slots.map((x) => ({ ...x, term: t.term, grade: t.grade }))), mine = slots.filter((x) => x.row === ID);
  return { ...got, plan: { ok: p.ok, notes: p.notes.map((x) => x.row), swapped: p.swapped, not: p.notSwapped.map((x) => x.code), sum: view.total + p.terms.reduce((n, t) => n + t.credits, 0) + Object.values(p.slotsLeft).reduce((a, b) => a + b, 0),
    at: map(courses, (x) => [x.code, x.term]), cls: map(courses, (x) => [x.code, x.cls]), rows: map(courses.filter((x) => x.why.some((w) => w.row === ID)), (x) => [x.code, { cls: x.cls, term: x.term, alts: open(x) ? x.alts.list.map((y) => y.code) : null }]),
    chosen: map(courses, (x) => [x.code, x.why.map((w) => w.row)]),
    major: [...courses.filter((x) => !["교양", "일선"].includes(x.cls) && !x.why.every((w) => /^sti-future[13]$/.test(w.row))), ...slots.filter((x) => x.kind === "major")].reduce((n, x) => n + x.credits, 0), // 로드맵의 전공 학점(나의 미래 1, 3 은 일반선택)
    slots: mine.map((x) => ({ kind: x.kind, name: x.name, term: x.term, grade: x.grade, credits: x.credits, count: x.count, group: x.alts ? x.alts.group : null, alts: open(x) ? x.alts.list.map((y) => y.code) : null, tags: x.alts ? [...new Set(x.alts.list.flatMap((y) => y.tags || []))] : [] })) } };
});
console.log(JSON.stringify(cases));
