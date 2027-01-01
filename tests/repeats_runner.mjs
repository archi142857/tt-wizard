// tests/test_requirement_repeats.py 가 부른다: 여러 학기 수강하는 과목(update244)의 졸업 요건, 성적, 로드맵을 사례마다 돌려 JSON 으로 낸다.
// 사례: { picks: [{ program(과정이나 그 id), role, entryYear }], records, repeat(번호 → 학기 수. 없으면 레포 자료), offers, tracks(지어낸 개설 자료와 권장 학기), now(지금 학기), from, to, moves, swaps,
//         tick: [줄 id, 과목, 학기 수](묶은 줄에서 학기 수를 고른다), every: true(줄마다 고를 수 있는 학기 수를 모두 골라 본다) }
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as R from "../web/js/requirements.js";
import { past } from "./past.mjs";

const [, , root, casesPath] = process.argv;
const read = (...p) => JSON.parse(readFileSync(join(...p), "utf8"));
const web = read(root, "web/data/requirements/course_map.json"), areas = read(root, "data/requirements/ge_areas.json"), common = read(root, "data/requirements/common.json");
const real = { offers: R.offerTable(past(read(root, "data/requirements/offers.json"))), tracks: read(root, "data/requirements/tracks.json"), seasonal: true };

console.log(JSON.stringify(read(casesPath).map((c) => {
  const picks = c.picks.map((x) => {
    const program = typeof x.program === "string" ? read(root, "data/requirements/programs", `${x.program}.json`) : x.program;
    return { role: "single", ...x, program, version: R.pickVersionFor(program, x).version };
  });
  const same = R.buildSameCourse(c.repeat ? { repeat: c.repeat } : web, picks.map((x) => x.program)), records = c.records || [];
  const now = { entryYear: c.picks[0].entryYear, currentTerm: c.now || null }, tidy = R.tidyRecords(records, same, now), viewOf = (xs) => R.gradView({ picks, records: xs, common, sameCourse: same, areas, currentTerm: now.currentTerm }), view = viewOf(records);
  // 여러 학기 수강하는 과목을 한 줄로 묶은 것(update248): 줄마다 요건 줄의 목록, 합 줄은 수강한 과목만 모은 목록
  const linesOf = (v) => Object.fromEntries(v.plan.flatMap((p) => p.rows.flatMap((row) => {
    const r = p.version.requirements.find((x) => x.id === row.id), list = (r && r.courses) || [], sheet = v.bundles.flatMap((b) => b.rows).find((x) => x.id === row.id).sheet;
    return [[row.id, list.length ? R.semesterLines(list, { view: v, same, need: { count: r.min_count, credits: r.min_credits } }) : R.semesterLines(sheet.courses, { view: v, same })]];
  })));
  const checks = Object.fromEntries(records.filter((x) => x.checked).map((x) => [x.code, { name: x.name, credits: x.credits }]));
  const ticked = (line, n) => { const all = R.tickSemesters(checks, line, n, { view, same }); return [all, viewOf([...records.filter((x) => !x.checked), ...Object.entries(all).map(([code, x]) => ({ code, ...x, dept: "", cls: "", term: null, grade: null, checked: true }))])]; };
  const lines = linesOf(view), line = (x) => (x.turns ? { code: x.code, ...x.turns, taken: x.turns.taken.map((y) => y.term) } : x.code);
  const rows = Object.fromEntries(view.bundles.filter((b) => b.kind === "program").flatMap((b) => b.rows.map((r) => [r.id, {
    value: r.value.text, summary: r.sheet.summary, strong: r.sheet.strong, because: r.sheet.because, text: r.sheet.detail, courses: r.sheet.courses.map((x) => [x.code, x.taken, x.meta]) }])));
  const entryYear = c.picks[0].entryYear, out = {
    lists: Object.fromEntries(picks[0].version.requirements.map((r) => [r.id, (r.courses || []).map((x) => x.code)])),
    keys: tidy.courses.map((x) => [x.key, x.term, x.earned]), replaced: tidy.replaced.map((x) => [x.code, x.term, x.by]),
    credits: view.credits.majors, total: view.total, taken: view.taken, fixed: [...view.fixed.keys()], ticks: view.ticked.map((x) => x.code), elapsed: view.elapsed, lines: Object.fromEntries(Object.entries(lines).map(([k, xs]) => [k, xs.map(line)])), rows, gpa: R.gpa(records, { sameCourse: same, isMajor: R.majorTests(records, picks, { sameCourse: same, rules: common })[0] }),
  };
  if (c.tick) {
    const [id, code, n] = c.tick, [all, after] = ticked(lines[id].find((x) => x.code === code), n);
    out.ticked = { checks: Object.keys(all), line: line(linesOf(after)[id].find((x) => x.code === code)) };
  }
  if (c.every) {
    // 묶은 줄의 학기 수는 줄이 계산한 과목 수와 같고, 고를 수 있는 수를 고르면 그 수가 된다
    out.every = { lines: 0, picks: 0, wrong: [] };
    for (const [id, xs] of Object.entries(lines)) {
      const row = view.plan.flatMap((p) => p.rows).find((x) => x.id === id), listed = new Set(xs.flatMap((x) => [x.code, ...(x.alt_codes || [])]).map(same)), taken = (row.taken || []).filter((x) => listed.has(R.plainCode(same(x.code))));
      const count = xs.reduce((s, x) => s + (x.turns ? x.turns.count : taken.some((y) => [x.code, ...(x.alt_codes || [])].map(same).includes(same(y.code))) ? 1 : 0), 0);
      if (count !== taken.length) out.every.wrong.push([id, count, taken.length]); // 합 줄의 목록 밖 과목은 뺀다
      for (const x of xs.filter((y) => y.turns && y.turns.every != null)) {
        out.every.lines += 1;
        for (let n = x.turns.taken.length; n <= x.turns.most; n++) {
          out.every.picks += 1;
          const got = linesOf(ticked(x, n)[1])[id].find((y) => y.code === x.code).turns;
          if (got.count !== n || got.taken.length !== x.turns.taken.length) out.every.wrong.push([id, x.code, n, got.count]);
        }
      }
    }
  }
  if (c.to) {
    const opts = { ...(c.offers ? { offers: R.offerTable(c.offers), ...(c.tracks ? { tracks: c.tracks } : {}) } : real), basis: {}, fits: () => true, from: c.from || "2027-1", to: c.to, entryYear, gradeAt: { grade: 1, year: 2027 }, cap: 18, sameCourse: same, taken: view.taken,
      earned: view.total, exempt: common.term_limit.exempt_codes, ...(c.moves ? { moves: c.moves } : {}), ...(c.swaps ? { swaps: c.swaps } : {}) };
    const plan = R.planRoadmap(view.plan, opts), flat = plan.terms.flatMap((t) => t.courses.map((x) => ({ ...x, term: t.term })));
    out.plan = { ok: plan.ok, credits: plan.terms.reduce((s, t) => s + t.credits, 0), terms: Object.fromEntries(plan.terms.map((t) => [t.term, t.courses.map((x) => x.code)])), left: plan.left.map((x) => [x.code, x.reason, x.reasonText]),
      moved: plan.moved, tags: Object.fromEntries(flat.map((x) => [x.code, x.tags])), kinds: Object.fromEntries(flat.map((x) => [x.code, x.kind])), after: Object.fromEntries(flat.filter((x) => x.after.length).map((x) => [x.code, x.after])),
      alts: Object.fromEntries(flat.filter((x) => x.alts && x.alts.list.length).map((x) => [x.code, x.alts.list.map((y) => y.code)])) };
  }
  return out;
})));
