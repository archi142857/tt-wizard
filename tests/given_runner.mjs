// 학생이 전공에 넣고 뺀 과목(gradView 와 majorTests 의 given, update286)을 본다: node given_runner.mjs <레포> <문제 json> → [답 …]
// 문제 하나는 학생 하나 { picks: [[과정이나 과정 id, 역할] …], entryYear?, records, given?, taps?: [[과정 id, 과목 번호] …](과정이 null 이면 직접 넣은 그 줄을 지운다), data?: { areas, lectureLang } } → { looks: [처음, 한 번 누른 뒤, …], given: 다 누른 뒤의 given, sum: 수강한 과목 보기의 학점, once: {번호: 메타}(거기서 시간표에도 있어서 빠진 것) }
//   모습 하나: { total, ge, teaching, general, majors: {과정: 학점}, shared: 겹쳐 인정한 과목 수, list: {과정: {번호: "on"|"off"[ mine][ 까닭]}}(학과에서 인정받은 과목), put: {과정: 넣은 학점}, twice: view.twice, metas: {과정: {번호: 메타}},
//     rules: {과정: {규칙 줄: [학점, 센 과목들, {세지 않은 과목: 까닭}]}}(직접 넣은 것은 번호 뒤에 "+"), own: {과정: {번호: "on"|"off"[ mine]}}(제 학과 과목 가운데 누를 수 있는 것), rows: {"묶음|줄": 값}, seats: ["묶음|줄"](목록을 두는 줄),
//     lines: {"묶음|줄": ["번호[ 까닭]"]}(시트의 과목. 학생이 넣었거나 다른 곳에서 수강한 것은 번호 뒤에 "+". 분야의 것은 맨 앞에 모인 것만), marked: {줄: ["번호 까닭"]}(view.ge), gpa: {과정: 전공 평점에 드는 번호들} }
// 또는 아무 학생 { random: 학생 수, seed, main?: 과정 id, withs?: [과정 id …] }: 레포 자료로 아무 과목이나 넣고 뺀다 → { students, words, taps, bad: { 어긴 것: [수, 보기] } }
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as R from "../web/js/requirements.js";

const [, , root, asks] = process.argv;
const read = (...p) => JSON.parse(readFileSync(join(root, ...p), "utf8")), web = (f) => read("web", "data", "requirements", f);
const map = web("course_map.json"), areas = web("ge_areas.json"), common = web("common.json"), lectureLang = web("lecture_lang.json"), programs = new Map();
const program = (x) => (typeof x === "string" ? programs.get(x) || programs.set(x, web(`programs/${x}.json`)).get(x) : x);
const press = (given, set) => { const next = { ...given }; for (const [k, v] of Object.entries(set)) if (v === null) delete next[k]; else next[k] = v; return next; };

/** 한 학생: look(given) 은 그때의 화면 자료와 전공인지의 답 */
function student(picks, records, entryYear, data = {}) {
  const all = R.fitPicks(picks.map(([x, role], i) => { const p = program(x); return { program: p, role, entryYear, selectionTerm: i ? `${entryYear + 1}-1` : null, version: R.pickVersionFor(p, { entryYear, selectionYear: entryYear + 1 }).version }; }).filter((p) => p.version));
  const o = { sameCourse: R.buildSameCourse(map, all.map((p) => p.program)), lectureLang, ...(data.lectureLang ? { lectureLang: data.lectureLang } : {}) };
  return { all, same: o.sameCourse, look: (given) => ({ given, view: R.gradView({ picks: all, records, areas: data.areas || areas, common, currentTerm: "2026-2", given, ...o }), tests: R.majorTests(records, all, { rules: common, given, ...o }) }) };
}
/** 누를 수 있는 줄: [자리, 과목 번호, 학기, give] */
function boxes(view, i) {
  const b = view.bundles.filter((x) => x.kind === "program")[i], own = new Map(b.rows.flatMap((r) => (r.sheet.courses || []).filter((c) => c.give).map((c) => [c.code, c.give])));
  return [...(b.given ? b.given.courses : []).map((c) => ["list", c.code, c.term, c.give]), ...[...(view.plan[i].accepted || new Map()).values()].flatMap((r) => [...r.taken.map((c) => ["taken", c]), ...r.over.map((c) => ["over", c])]).filter(([, c]) => c.give).map(([k, c]) => [k, c.code, c.term, c.give]),
    ...[...own].map(([code, give]) => ["own", code, null, give])];
}

function answer({ picks, entryYear = 2024, records, given = null, taps = [], data }) {
  let who = student(picks, records, entryYear, data), say = (g, why) => [g.on ? "on" : "off", g.mine ? "mine" : null, why].filter(Boolean).join(" "), looks = [];
  let now = who.look(given);
  const tell = ({ view, tests }) => {
    const mine = view.bundles.filter((b) => b.kind === "program"), each = (f) => Object.fromEntries(mine.map((b, i) => [b.id, f(b, i)])), rows = view.bundles.flatMap((b) => b.rows.map((r) => [`${b.id}|${r.id}`, r]));
    const told = (c) => c.taken || c.why, front = (xs) => xs.slice(0, [...xs, {}].findIndex((c) => !told(c)));
    const lines = (r) => [...(r.sheet.courses || []).filter(told), ...(r.sheet.groups || []).flatMap((g) => front((g.courses || []).map((c) => ({ ...c, taken: (g.codes || []).includes(c.code) }))))].map((c) => [c.code + (c.given ? "+" : ""), c.why].filter(Boolean).join(" "));
    looks.push({ total: view.total, ge: view.credits.ge, teaching: view.credits.teaching, general: view.credits.general, majors: view.credits.majors, shared: view.credits.overlap.count,
      list: each((b) => Object.fromEntries((b.given ? b.given.courses : []).map((c) => [c.code, say(c.give, c.why)]))), put: each((b) => (b.given ? b.given.credits : null)), metas: each((b) => Object.fromEntries((b.given ? b.given.courses : []).map((c) => [c.code, c.meta]))),
      rules: each((_, i) => Object.fromEntries([...(view.plan[i].accepted || [])].map(([id, r]) => [id, [r.credits, r.taken.map((c) => c.code + (c.word ? "+" : "")), Object.fromEntries(r.over.map((c) => [c.code, c.why]))]]))),
      own: each((_, i) => Object.fromEntries(boxes(view, i).filter(([k]) => k === "own").map(([, code, , g]) => [code, say(g)]))), twice: view.twice, rows: Object.fromEntries(rows.map(([k, r]) => [k, r.value.text])), seats: rows.filter(([, r]) => r.sheet.give).map(([k]) => k),
      lines: Object.fromEntries(rows.map(([k, r]) => [k, lines(r)]).filter(([, xs]) => xs.length)),
      marked: Object.fromEntries((view.ge ? view.ge.requirements : []).map((r) => [r.id, [...(r.courses || []), ...((r.extra || {}).groups || []).flatMap((g) => g.courses || [])].filter((c) => c.why).map((c) => `${c.code} ${c.why}`)]).filter(([, xs]) => xs.length)),
      gpa: each((_, i) => records.filter(tests[i]).map((c) => c.code)) });
  };
  tell(now);
  for (const [pid, code] of taps) {
    if (!pid) { // 화면은 view.twice 를 given 에 함께 적는다
      const kept = press(now.given, now.view.twice[code] || {});
      records = records.filter((r) => r.code !== code);
      who = student(picks, records, entryYear, data);
      now = who.look(kept);
      tell(now);
      continue;
    }
    const i = who.all.findIndex((p) => p.program.id === pid), hit = boxes(now.view, i).find((x) => x[1] === code);
    if (!hit) throw new Error(`누를 칸이 없다: ${pid} ${code}`);
    now = who.look(press(now.given, hit[3].set));
    tell(now);
  }
  const seen = R.takenTerms(records.filter((r) => !r.checked), { sameCourse: who.same, currentTerm: "2026-2", entryYear }); // 화면은 체크한 과목을 빼고 준다
  return { looks, given: now.given, sum: seen.total, once: Object.fromEntries(seen.terms.flatMap((t) => t.rows).filter((x) => x.why === "twice" && !x.counted).map((x) => [x.code, x.meta])) };
}

/** 아무 학생. 지킬 것: 말이 없으면 옛 셈 그대로고, 졸업 학점은 늘 그대로다. 교양과 교직 학점은 전공에 넣은 만큼만 빠진다. 넣은 과목은 그 전공에 들고(겹쳐 인정하지 않는 두 전공에 다 넣은 것은 한쪽), 뺀 과목은 제 학과
 *  과목이 아니면 빠진다. 넣기만 했으면 고르지 않은 과목은 모든 전공에서 그대로다. 전공에 넣은 교양 과목은 교양 줄에 없다. 학점을 받은 과목은 모두 한 번씩 누를 수 있거나 이미 전공이고, on 은 전공인지와 같으며, 두 번 누르면 처음과 같다 */
function anyone({ random, seed, main = null, withs = null }) {
  let state = seed * 7919 + 11; const bad = {}, stat = { students: 0, words: 0, taps: 0 };
  const rnd = () => { state = (state + 0x6d2b79f5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, one = (xs) => xs[Math.floor(rnd() * xs.length)], sum = (xs) => xs.reduce((n, c) => n + c.earned, 0);
  const fail = (what, ...eg) => { const x = (bad[what] ||= [0, eg]); x[0] += 1; }, ids = readdirSync(join(root, "web", "data", "requirements", "programs")).map((f) => f.slice(0, -5)).sort(), majors = ids.filter((id) => program(id).kind === "major");
  const terms = ["2021-1", "2021-2", "2022-1", "2022-2", "2023-1", "2023-2", "2024-1", "2024-2", "2025-1", "2025-2", "2026-1"], books = Object.fromEntries(terms.map((t) => [t, read("data", "history", `${t}.json`).courses]));
  const plain = (x) => JSON.stringify(x, (_, v) => (v instanceof Map ? [...v] : v instanceof Set ? [...v] : v)); // 두 번 누른 뒤의 화면 자료를 통째로 견준다
  for (let n = 0; n < random; n++) {
    const first = main || one(majors), rest = withs ? [one(withs), one(withs)] : rnd() < 0.4 ? [] : [one(ids)], year = 2019 + Math.floor(rnd() * 7), records = [], given = {}, said = new Map();
    const role = (id) => (withs ? "parallel" : program(id).kind === "multi" ? (program(id).unit === "연합전공" ? "double" : "minor") : one(["double", "minor"])), picks = [[first, rest.length ? "parallel" : "single"], ...[...new Set(rest)].filter((id) => id !== first).map((id) => [id, role(id)])];
    const depts = new Set(picks.flatMap(([id]) => program(id).depts || [])), later = terms.filter((t) => Number(t.slice(0, 4)) >= year);
    for (const term of later) for (const c of [0, 1, 2].flatMap(() => { const mine = books[term].filter((x) => depts.has(x[2])); return [rnd() < 0.65 && mine.length ? one(mine) : one(books[term]), one(books[term].filter((x) => x[4] === "교양"))]; }))
      records.push({ code: c[0], name: c[1], dept: c[2], credits: Number(c[3]) || 0, cls: c[4], level: c[5] || "학사", term, no: "001", grade: one(["A+", "B0", "C-", "D+", "F", "S", "U", undefined]), toBachelor: one([true, false, undefined]) });
    for (let i = Math.floor(rnd() * 3); i > 0; i--) records.push({ code: `manual:${i}`, name: `직접 넣은 과목 ${i}`, dept: "", credits: one([1, 2, 3]), cls: one(["교양", "전필", "전선", "일선", "교직"]), level: "학사", term: one(later), manual: true, source: "domestic" });
    const who = student(picks, records, year); if (!who.all.length || who.all[0].program.id !== first) continue;
    const base = who.look(null), can = R.tidyRecords(records, who.same, { entryYear: year, currentTerm: "2026-2" }).courses.filter((c) => !c.skip && !c.failed && c.earned > 0), only = rnd() < 0.5; // only: 넣기만
    for (let i = 1 + Math.floor(rnd() * 5); i > 0 && can.length; i--) { const k = Math.floor(rnd() * who.all.length), c = one(can), on = only || rnd() < 0.6; if (said.has(`${k}|${c.key}`)) continue; said.set(`${k}|${c.key}`, on); given[`${who.all[k].program.id}|${c.term}|${c.code}`] = on; stat.words += 1; }
    const now = who.look(given), eg = [picks, year, given], apart = who.all.some((p) => p.apart), put = (cls) => can.filter((c) => c.cls === cls && who.all.some((_, i) => said.get(`${i}|${c.key}`) === true)), sheet = base.view.bundles[0].rows[0].sheet;
    const lost = new Set([...(sheet.uncounted || []), ...now.view.bundles.flatMap((b) => (b.rules || []).flatMap((r) => r.uncounted || []))].map((c) => c.code)), track = who.all.some((p) => p.version.requirements.some((r) => (r.extra || {}).track)); // 졸업 학점으로도 인정하지 않는 과목, 첨단융합학부의 트랙
    stat.students += 1;
    if (plain(who.look({}).view) !== plain(base.view)) fail("빈 given 이 다름", ...eg);
    if (now.view.total !== base.view.total) fail("졸업 학점이 달라짐", ...eg);
    if (!lost.size && (base.view.credits.ge - now.view.credits.ge !== sum(put("교양")) || base.view.credits.teaching - now.view.credits.teaching !== sum(put("교직")))) fail("교양이나 교직 학점이 다름", ...eg);
    const into = new Set(put("교양").map((c) => c.key));
    if (now.view.plan[0].rows.some((r) => r.type === "ge" && (r.taken || []).some((c) => into.has(c.key || who.same(c.code))))) fail("교양 줄이 전공에 넣은 과목을 셈", ...eg);
    who.all.forEach((p, i) => {
      const b = now.view.bundles.filter((x) => x.kind === "program")[i], list = boxes(now.view, i), at = (code, term) => can.find((c) => (c.code === code || who.same(code) === c.key) && (term == null || c.term === term));
      const both = (c) => who.all.some((q, j) => j !== i && p.apart && p.apart === q.apart && said.get(`${j}|${c.key}`) === true), seat = b.rows.some((r) => r.sheet.give), except = new Set(p.version.requirements.flatMap((r) => ((r.sum || {}).not || []).map(who.same)));
      if (!track) for (const c of can) {
        const on = said.get(`${i}|${c.key}`), was = base.tests[i](c), is = now.tests[i](c), shown = list.filter((x) => at(x[1], x[2]) === c);
        if (on === true && !is && !lost.has(c.code) && !both(c)) fail("넣었는데 들지 않음", p.program.id, c.code, ...eg);
        if (on === false && is && !shown.length && !(p.program.depts || []).includes(c.dept) && !R.isMajorCourse(c, p.program, p.version, who.same)) fail("뺐는데 듦", p.program.id, c.code, ...eg);
        if (only && !apart && on === undefined && was !== is) fail("고르지 않은 과목이 달라짐", p.program.id, c.code, ...eg);
        if (shown.length > 1) fail("같은 과목이 두 번", p.program.id, c.code, ...eg);
        if (seat && !is && !shown.length && !lost.has(c.code) && !except.has(R.plainCode(c.key))) fail("넣을 길이 없음", p.program.id, c.code, ...eg);
      }
      if (b.given && b.given.credits !== b.given.courses.filter((c) => c.give.on).reduce((x, c) => x + c.credits, 0)) fail("넣은 학점의 합이 다름", p.program.id, ...eg);
      for (const [where, code, term, give] of list) {
        const c = at(code, term);
        if (!c || now.tests[i](c) !== give.on || (where === "taken" && !give.on) || (where === "over" && give.on) || (give.mine && !give.on)) { fail("칸이 전공인지와 다름", p.program.id, where, code, ...eg); continue; }
        if (rnd() > 0.05) continue;
        stat.taps += 1;
        const once = who.look(press(given, give.set)), again = boxes(once.view, i).find((x) => x[1] === code && (term == null || x[2] == null || x[2] === term));
        if (once.tests[i](c) === give.on) fail("눌러도 그대로", p.program.id, code, ...eg);
        else if (again && !Object.keys(give.set).some((k) => !k.startsWith(`${p.program.id}|`)) && plain(who.look(press(once.given, again[3].set)).view) !== plain(now.view)) fail("두 번 눌러도 처음이 아님", p.program.id, code, ...eg);
      }
    });
  }
  return { ...stat, bad };
}
console.log(JSON.stringify(JSON.parse(readFileSync(asks, "utf8")).map((q) => (q.random ? anyone(q) : answer(q)))));
