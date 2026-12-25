// tests/test_requirement_repeats.py 가 부른다: 여러 학기 수강하는 과목(update244)의 졸업 요건, 성적, 로드맵을 사례마다 돌려 JSON 으로 낸다.
// 사례: { picks: [{ program(과정이나 그 id), role, entryYear }], records, repeat(번호 → 학기 수. 없으면 레포 자료), offers(지어낸 개설 자료), now(지금 학기), to, moves, swaps }
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as R from "../web/js/requirements.js";

const [, , root, casesPath] = process.argv;
const read = (...p) => JSON.parse(readFileSync(join(...p), "utf8"));
const web = read(root, "web/data/requirements/course_map.json"), areas = read(root, "data/requirements/ge_areas.json"), common = read(root, "data/requirements/common.json");
const real = { offers: R.offerTable(read(root, "data/requirements/offers.json")), tracks: read(root, "data/requirements/tracks.json"), seasonal: true };

console.log(JSON.stringify(read(casesPath).map((c) => {
  const picks = c.picks.map((x) => {
    const program = typeof x.program === "string" ? read(root, "data/requirements/programs", `${x.program}.json`) : x.program;
    return { role: "single", ...x, program, version: R.pickVersionFor(program, x).version };
  });
  const same = R.buildSameCourse(c.repeat ? { repeat: c.repeat } : web, picks.map((x) => x.program)), records = c.records || [];
  const now = { entryYear: c.picks[0].entryYear, currentTerm: c.now || null }, tidy = R.tidyRecords(records, same, now), view = R.gradView({ picks, records, common, sameCourse: same, areas, currentTerm: now.currentTerm });
  const rows = Object.fromEntries(view.bundles.filter((b) => b.kind === "program").flatMap((b) => b.rows.map((r) => [r.id, {
    value: r.value.text, summary: r.sheet.summary, strong: r.sheet.strong, because: r.sheet.because, text: r.sheet.detail, courses: r.sheet.courses.map((x) => [x.code, x.taken, x.meta]) }])));
  const entryYear = c.picks[0].entryYear, out = {
    lists: Object.fromEntries(picks[0].version.requirements.map((r) => [r.id, (r.courses || []).map((x) => x.code)])),
    keys: tidy.courses.map((x) => [x.key, x.term, x.earned]), replaced: tidy.replaced.map((x) => [x.code, x.term, x.by]),
    credits: view.credits.majors, total: view.total, taken: view.taken, fixed: [...view.fixed.keys()], rows, gpa: R.gpa(records, { sameCourse: same, isMajor: R.majorTests(records, picks, { sameCourse: same, rules: common })[0] }),
  };
  if (c.to) {
    const opts = { ...(c.offers ? { offers: R.offerTable(c.offers) } : real), basis: {}, fits: () => true, from: "2027-1", to: c.to, entryYear, gradeAt: { grade: 1, year: 2027 }, cap: 18, sameCourse: same, taken: view.taken,
      earned: view.total, exempt: common.term_limit.exempt_codes, ...(c.moves ? { moves: c.moves } : {}), ...(c.swaps ? { swaps: c.swaps } : {}) };
    const plan = R.planRoadmap(view.plan, opts), flat = plan.terms.flatMap((t) => t.courses.map((x) => ({ ...x, term: t.term })));
    out.plan = { ok: plan.ok, credits: plan.terms.reduce((s, t) => s + t.credits, 0), terms: Object.fromEntries(plan.terms.map((t) => [t.term, t.courses.map((x) => x.code)])), left: plan.left.map((x) => [x.code, x.reason, x.reasonText]),
      moved: plan.moved, tags: Object.fromEntries(flat.map((x) => [x.code, x.tags])), kinds: Object.fromEntries(flat.map((x) => [x.code, x.kind])), after: Object.fromEntries(flat.filter((x) => x.after.length).map((x) => [x.code, x.after])),
      alts: Object.fromEntries(flat.filter((x) => x.alts).map((x) => [x.code, x.alts.list.map((y) => y.code)])) };
  }
  return out;
})));
