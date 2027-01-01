// 레포 자료의 요건 줄을 앱처럼 계산한 값과 그 학생의 로드맵: node computed_rows_runner.mjs <레포> <문제 json> → 답의 목록(json)
// 문제: { picks: [{ id, role, selectionTerm? }], entryYear, records, rows: [보일 줄 id], plan?: { from, to, both?, set? } }. 과정은 앱(app.js gradPicks)처럼 고른다.
// 지어낸 경우: both 는 한 학기에만 열린 과목을 두 정규 학기에 다 연 것으로, set 은 { 줄 id: 바꿀 값 }으로 요건을 바꿔 본다
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { past } from "./past.mjs";

const [, , root, asks] = process.argv;
const load = (f) => import(pathToFileURL(join(root, "web", "js", f)).href);
const R = await load("requirements.js"), { parseCourses, feasible } = await load("engine.js");
const read = (...p) => JSON.parse(readFileSync(join(root, ...p), "utf8")), web = (f) => read("web", "data", f), data = (f) => read("data", "requirements", f);
const map = web("requirements/course_map.json"), areas = web("requirements/ge_areas.json"), common = web("requirements/common.json"), lectureLang = past(data("lecture_lang.json"));
const book = (x) => parseCourses(web(`semesters/${x}.json`));
const base = { offers: R.offerTable(past(data("offers.json"))), basis: { 1: book("2026-1"), 2: book("2026-2"), S: book("2026-S"), W: book("2025-W") }, tracks: data("tracks.json"), fits: (cs) => feasible(cs), cap: 18, seasonal: true, lectureLang };

const opened = (both) => { const books = [base.basis[1], base.basis[2]], more = books.map((xs, i) => books[1 - i].filter((c) => both.includes(c.id) && !xs.some((x) => x.id === c.id))); return { ...base.basis, 1: [...books[0], ...more[0]], 2: [...books[1], ...more[1]] }; };
const changed = (program, set) => { for (const v of program.versions) for (const r of v.requirements) Object.assign(r, set[r.id]); return program; };

const out = JSON.parse(readFileSync(asks, "utf8")).map(({ picks: asked, entryYear, records, rows, plan: { both = [], set = {}, ...plan } = {} }) => {
  const programs = asked.map((x) => changed(web(`requirements/programs/${x.id}.json`), set)), same = R.buildSameCourse(map, programs);
  const picks = R.fitPicks(asked.map(({ role, selectionTerm }, i) => ({ program: programs[i], role, entryYear, selectionTerm: selectionTerm || null,
    version: R.pickVersionFor(programs[i], { entryYear, majorEntryYear: null, selectionYear: selectionTerm ? Number(selectionTerm.slice(0, 4)) : null }).version })));
  const v = R.gradView({ picks, records, sameCourse: same, areas, common, lectureLang, teps: null, currentTerm: "2026-2" });
  const seen = Object.fromEntries(v.bundles.flatMap((b) => b.rows).filter((r) => rows.includes(r.id)).map((r) => [r.id, { name: r.name, value: r.value.text, groups: (r.sheet.groups || []).map((g) => [g.name, g.value.text, (g.courses || []).map((c) => c.code)]),
    courses: r.sheet.courses.map((c) => c.code), taken: r.sheet.courses.filter((c) => c.taken).length }]));
  if (!plan.to) return { rows: seen, majors: v.credits.majors };
  const p = R.planRoadmap(v.plan, { ...base, basis: opened(both), ...plan, entryYear, sameCourse: same, taken: v.taken, earned: v.total });
  const mine = p.terms.flatMap((t) => t.courses);
  return { rows: seen, majors: v.credits.majors, ok: p.ok, credits: p.terms.reduce((n, t) => n + t.credits, 0), notes: p.notes.map((n) => n.row), slots: p.terms.flatMap((t) => t.slots.map((s) => [s.kind, s.row, s.credits, s.count])),
    courses: Object.fromEntries(rows.map((id) => [id, mine.filter((c) => c.why.some((w) => w.row === id)).map((c) => c.code)])) };
});
console.log(JSON.stringify(out));
