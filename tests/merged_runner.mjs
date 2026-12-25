// test_merged_courses.py 가 부른다. 이론과 연습(실험)을 나눠 들은 끝 학번(옛 줄)과 합친 과목을 들은 새 학번(합친 줄)의 요건 줄을 견주고, 새 학번의 로드맵을 만든다.
// 표준 입력: { pairs, olds, table, areas, offers, tracks, common, courseMap, seed, last, but, accepting }
//   pairs: [{ program, before(옛 줄의 판), after(합친 줄의 판) }], olds: [{ program, version, year }](앞 학번의 판), table: [[새 번호, 이름, 학점, 이론, 실험, 이론 학점]], areas·offers·tracks: { before, after }, but: { 과정: [견주지 않을 이론] },
//   accepting: { 과정: [합친 과목도 인정한다고 밝힌 줄] }
import { readFileSync } from "node:fs";
import { gradView, evaluateProgram, planRoadmap, offerTable, buildSameCourse, roadmapYears, reasonText, MERGED_COURSE } from "../web/js/requirements.js";

const { pairs, olds, table, areas, offers, tracks, common, courseMap, seed, last, but, accepting } = JSON.parse(readFileSync(0, "utf8")), next = last + 1;
let s = seed;
const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
const text = JSON.stringify, out = { students: 0, rows: 0, met: 0, wrong: [] };
const record = (code, name, credits, i) => ({ code, name, credits, cls: "교양", dept: "", level: "학사", term: `${next}-1`, grade: "A0", no: String(i) });
const view = (program, version, year, records, table) => gradView({ common, areas: table, records, picks: [{ program, version, role: "single", entryYear: year }] });
const say = (v) => new Map(v.bundles.flatMap((b) => b.rows.map((r) => [`${b.kind} ${r.id}`, r])));
for (const { program, before, after } of pairs) {
  const listed = text(before), mine = table.filter((t) => listed.includes(`"${t[3]}"`) && !(but[program.id] || []).includes(t[3]));
  for (let n = 0; n < 14; n++) {
    // 실험 하나가 두 이론의 짝인 것(물리학 1, 고급물리학 1, 물리의 기본 1)은 한 학생이 하나만 듣는다
    const labs = new Set(), took = [], many = Math.floor(rnd() * 7);
    for (const t of [...mine].sort(() => rnd() - 0.5)) if (took.length < many && !labs.has(t[4])) { labs.add(t[4]); took.push(t); }
    const a = say(view(program, before, last, took.flatMap(([, name, credits, th, lab, own], i) => [record(th, name, own, 2 * i), record(lab, name, credits - own, 2 * i + 1)]), areas.before));
    const b = say(view(program, after, next, took.map(([code, name, credits], i) => record(code, name, credits, i)), areas.after));
    out.students++;
    if (text([...a.keys()]) !== text([...b.keys()])) out.wrong.push([program.program, "줄이 다름"]);
    for (const [id, x] of a) {
      const y = b.get(id), credits = x.value.unit === "학점" && y.value.unit === "학점";
      out.rows++;
      if (x.value.kind === "met") out.met++;
      // 과목 수로 알리는 줄은 남은 과목 수가 준다(이론과 실험 2과목 → 1과목)
      if (x.value.kind !== y.value.kind || (credits ? x.value.text !== y.value.text : (x.value.left || 0) < (y.value.left || 0))) out.wrong.push([program.program, id, took.map((t) => t[1]), x.value, y.value]);
    }
  }
}
// 영역 줄의 시트에 보일 과목: 옛 학번은 옛 과목, 새 학번은 합친 과목, 학번을 모르면 둘 다
const row = { id: "a", type: "ge", text: "물리 3학점", status: "확인", courses: [], min_credits: 3, extra: { groups: [{ name: "물리", prefixes: ["F33."], min_credits: 3 }] } };
out.area = [last, next, null].map((y) => evaluateProgram({ id: "p" }, { requirements: [row] }, [], { areas: areas.after, entryYear: y })[0].groups[0].courses.map((c) => c.code));
// 로드맵: 끝 학번의 옛 줄과 새 학번의 합친 줄
const plan = (program, version, year, k) => {
  const same = buildSameCourse(courseMap, [program]), v = gradView({ common, areas: areas[k], records: [], sameCourse: same, picks: [{ program, version, role: "single", entryYear: year }] });
  const made = planRoadmap(v.plan, { offers: offerTable(offers[k]), tracks: tracks[k], basis: {}, from: `${next}-1`, to: `${next + roadmapYears(program, common).years - 1}-2`, entryYear: year,
    gradeAt: { year: next, grade: 1 }, earned: 0, total: (version.credits && version.credits.grad) || 130, taken: v.taken, sameCourse: same, cap: 18 });
  const credits = made.terms.flatMap((t) => [...t.courses, ...(t.slots || [])]).reduce((n, c) => n + (Number(c.credits) || 0), 0);
  return { terms: made.terms.map((t) => [t.term, t.courses.map((c) => c.code)]), left: made.left.map((c) => c.code), credits };
};
out.plans = pairs.map(({ program, before, after }) => [program.program, plan(program, before, last, "before"), plan(program, after, next, "after")]);
// 끝 학번의 학생이 합친 과목을 들었을 때(b). a: 이론과 실험을 나눠 들음, c: 안 들음. 네 과목까지
const older = (out.older = { students: 0, asked: 0, accepted: 0, again: 0, plans: 0, marks: 0, wrong: [] });
// 합친 과목인 줄 모르는 영역 표: 들은 그대로 계산한 답(w)을 본다. 채우는 데 남은 것이 나눠 들은 것과 같은 줄은 묻지 않아야 한다
const plainAreas = { areas: Object.fromEntries(Object.entries(areas.after.areas).map(([k, x]) => [k, { ...x, courses: x.courses.map(({ of, since, ...c }) => c) }])) };
const lack = (r) => text([r.value, [...(r.sheet.groups || []), ...(r.sheet.paths || [])].map((g) => (g.value.kind === "count" ? null : g.value))]);
// 시트에 수강한 것으로 보이는 과목(app.js 의 rqRaw, paintRq, rqCk 와 같은 셈): 자료의 목록과 엔진의 영역 목록 가운데 fixed 에 있는 것. 합친 과목이 제 이름으로 보이면 이론과 실험 두 줄로 친다
const marks = (v, version, b, r, same) => {
  const raw = ((b.kind === "common" ? version : v.plan.find((x) => x.program.id === b.id).version).requirements || []).find((x) => x.id === r.id) || {}, ex = raw.extra || {}, out = [];
  const add = (name, xs) => xs.forEach((c) => {
    if (![c.code, ...(c.alt_codes || [])].some((x) => v.fixed.has(same(x)))) return;
    const t = table.find((x) => x[0] === c.code);
    out.push(...(t ? [t[3], t[4]] : [c.code]).map((x) => `${name}|${same(x)}`));
  });
  const listed = new Set((raw.courses || []).flatMap((c) => [c.code, ...(c.alt_codes || [])]).map(same));
  add("", [...(raw.courses || []), ...r.sheet.courses.filter((c) => !listed.has(same(c.code)))]);
  (ex.groups || []).forEach((g, i) => add(g.name, (g.courses || []).length ? g.courses : r.sheet.groups[i].courses));
  (ex.paths || []).forEach((p) => add(p.name, p.courses || []));
  return out.sort();
};
const codesOf = (r, same) => new Set([...text([r.courses, r.extra]).matchAll(/"([0-9A-Z]+\.[0-9A-Z]+)"/g)].map((m) => same(m[1]))); // 줄에 적힌 과목의 대표 번호
for (const { program, version: before, year } of [...pairs.map(({ program, before }) => ({ program, version: before, year: last })), ...olds]) {
  const same = buildSameCourse(courseMap, [program]), known = codesOf({ courses: before.requirements }, same), yes = new Set(year === last ? accepting[program.id] || [] : before.requirements.filter((r) => r.joined).map((r) => r.id)), both = new Set(before.requirements.filter((r) => r.joined === "both").map((r) => r.id));
  const mine = table.filter((t) => (known.has(same(t[3])) || (year < last && rnd() < 0.3)) && !(but[program.id] || []).includes(t[3])), row = new Map(before.requirements.map((r) => [r.id, codesOf(r, same)]));
  for (let n = 0; n < (year === last ? 4 : 2); n++) {
    const labs = new Set(), took = [], many = 1 + Math.floor(rnd() * 4);
    for (const t of [...mine].sort(() => rnd() - 0.5)) if (took.length < many && !labs.has(t[4])) { labs.add(t[4]); took.push(t); }
    // 넷에 하나는 앞 해에 이론이나 실험에서 F 를 받고 다시 듣는 학생이다
    const failed = took.length && rnd() < 0.25 ? [{ ...record(took[0][rnd() < 0.7 ? 3 : 4], took[0][1], 1, 90), term: `${last}-1`, grade: "F" }] : [];
    const halves = [...failed, ...took.flatMap(([, name, credits, th, lab, own], i) => [record(th, name, own, 2 * i), record(lab, name, credits - own, 2 * i + 1)])], whole = [...failed, ...took.map(([code, name, credits], i) => record(code, name, credits, i))];
    const see = (records, table = areas.after) => gradView({ common, areas: table, records, sameCourse: same, currentTerm: `${next}-2`, picks: [{ program, version: before, role: "single", entryYear: year }] }), why = reasonText({ reason: MERGED_COURSE }, { entryYear: year });
    const views = [see(halves), see(whole), see(whole, plainAreas)], [a, b, w] = views.map(say), asked = new Set();
    for (const [id, y] of b) {
      const x = a.get(id), z = w.get(id), key = id.split(" ")[1], ask = y.value.kind === "check" && y.sheet.because && y.sheet.because.startsWith(why);
      if (ask) { older.asked++; asked.add(key); }
      if (failed.length) older.again++;
      const sure = yes.has(key) && !(failed.length && both.has(key) && row.get(key).has(same(failed[0].code))); // 하나도 수강하지 않은 학생만 인정하는 학과에서 F 를 받은 적이 있으면 묻는다
      if (sure && !ask) older.accepted++;
      if (row.has(key) && took.some((t) => row.get(key).has(same(t[4])) && !row.get(key).has(same(t[3])))) continue; // 실험만 이 줄에 있는 과목(고급물리학 1 과 물리학실험 1 을 들어야 하는 줄의 '물리학 및 실험 1')
      // 나눠 들은 것과 같거나(번호 앞자리로 세는 영역, 인정하는 학과), 합친 과목 그대로는 나눠 들은 것보다 덜 채워지는 줄이라 확인 필요
      const ok = sure ? text(x.value) === text(y.value) : ask ? lack(x) !== lack(z) : text(x.value) === text(y.value);
      if (!ok) older.wrong.push([program.program, year, id, took.map((t) => t[1]), x.value, y.value, z.value]);
      const bundle = (v) => v.bundles.find((q) => q.rows.some((r) => r.id === key)), [shown, now] = [[views[0], x], [views[1], y]].map(([v, r]) => marks(v, before, bundle(v), r, same));
      older.marks += now.length;
      if (text(shown) !== text(now)) older.wrong.push([program.program, year, id, "시트", took.map((t) => t[1]), shown, now]);
    }
    older.students++;
    if (n > 1 || year < last) continue;
    const [p, q] = views.map((v) => planRoadmap(v.plan, { offers: offerTable(offers.after), tracks: tracks.after, basis: {}, from: `${next + 1}-1`, to: `${last + roadmapYears(program, common).years}-2`, entryYear: last,
      gradeAt: { year: next + 1, grade: 3 }, earned: v.total, total: (before.credits && before.credits.grad) || 130, taken: v.taken, sameCourse: same, cap: 18 }));
    const laid = (m) => text([m.terms.map((t) => [t.term, t.courses.map((x) => x.code).sort(), (t.slots || []).map((x) => [x.kind, x.credits, x.row || null])]), m.left.map((x) => x.code), m.slotsLeft]);
    const told = new Set(q.notes.map((x) => String(x.row)));
    older.plans++;
    if (laid(p) !== laid(q)) older.wrong.push([program.program, "로드맵", took.map((t) => t[1]), laid(p).slice(0, 300), laid(q).slice(0, 300)]);
    if ([...asked].some((k) => !told.has(k))) older.wrong.push([program.program, "알림", [...asked], [...told]]);
  }
}
older.wrongs = older.wrong.length; older.wrong = older.wrong.slice(0, 12);
// 줄 하나로: 물리학 1 과 물리학실험 1 을 들어야 하는 끝 학번의 줄. [상태, 까닭, 수강한 과목의 글, 남은 과목, 더 들어야 하나]
const list = (xs) => xs.map(([code, name, credits]) => ({ code, name, credits })), two = list([["F33.106", "물리학 1", 3], ["F33.106L", "물리학실험 1", 1]]);
const phys = { id: "p", type: "ge", text: "물리학 4학점", status: "확인", courses: two, min_count: 2, min_credits: 4 };
older.rows = [[phys, ["F33.118"]], [phys, ["F33.118"], ["F33.118"]], [phys, ["F33.115"]], [phys, ["F33.106", "F33.118"]], [{ ...phys, joined: true }, ["F33.118"]], [{ ...phys, joined: "both" }, ["F33.118"]], [{ ...phys, joined: "both" }, ["F33.106", "F33.118"]], [{ ...phys, status: "부분" }, ["F33.118"]],
  [{ ...phys, min_count: 4, min_credits: 8, courses: [...two, ...list([["F33.107", "물리학 2", 3], ["F33.107L", "물리학실험 2", 1]])] }, ["F33.118"]],
  [phys, ["F33.106", "F33.118"], ["F33.106"]], [{ ...phys, joined: "both" }, ["F33.106", "F33.118"], ["F33.106"]]].map(([row, codes, bad = []]) => {
  const known = new Map(Object.values(areas.after.areas).flatMap((a) => a.courses).map((c) => [c.code, c])), had = codes.map((code, i) => ({ ...record(code, known.get(code).name, known.get(code).credits, i), earned: bad.includes(code) ? 0 : known.get(code).credits, failed: bad.includes(code), key: code }));
  const r = evaluateProgram({ id: "p" }, { requirements: [row] }, had, { areas: areas.after, entryYear: last })[0];
  return [r.state, r.reason || null, r.taken.map((x) => [x.code, x.credits, x.took]), (r.left || r.missing || []).map((x) => x.code), r.open ?? null];
});
// 시트에서 체크로 바꿀 수 없는 과목(fixed): 이론과 실험으로 인정한 줄이 있을 때만 그 둘도. [찾는 번호, 들은 번호, 이름, 학점]
older.fixed = [["F33.118"], ["F33.115"], ["F33.106", "F33.118"]].map((codes, n) => {
  const known = new Map(Object.values(areas.after.areas).flatMap((a) => a.courses).map((c) => [c.code, c])), records = codes.map((code, i) => record(code, known.get(code).name, known.get(code).credits, i));
  const v = gradView({ common, areas: areas.after, records, picks: [{ program: { id: "p" }, version: { requirements: [phys] }, role: "single", entryYear: last }] });
  if (!n) older.because = v.bundles[0].rows.find((r) => r.id === "p").sheet.because;
  return [...v.fixed].map(([k, c]) => [k, c.code, c.name, c.credits]);
});
out.wrongs = out.wrong.length; out.wrong = out.wrong.slice(0, 12);
console.log(JSON.stringify(out));
