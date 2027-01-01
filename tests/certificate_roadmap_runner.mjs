// tests/test_certificate_roadmap.py 가 부른다: 고른 교과인증과정을 로드맵에 넣은 모습(web/js/requirements.js planRoadmap 의 certs, update289)을 JSON 으로 낸다.
//   node certificate_roadmap_runner.mjs <레포> <문제 json>
// 문제 { 이름: { picks: [[과정이나 과정 id, 역할] …], entryYear, records, data(교과인증과정 자료), chosen: [과정 id …], books: { 1, 2, S, W, old: ['번호[:학과[:교과구분[:학점[:요일@시작 분[/둘째 분반의 요일@시작 분][:학사나 대학원]]]]]' …] }(old 는 세 해 전부터 안 열린 과목, rare 는 지난해 1학기에 열렸고 올해 책에는 없는 과목이라 학점을 모른다), from?, to?, cap?, seasonal?, swaps?, moves?, spoken?: [첫 분반을 외국어로 진행하는 번호 …], names?: { 번호: 이름 }(없으면 번호가 이름), grades?: { 번호: 편람 학년 }, prereqs?: [[뒤 과목, 앞 과목, required | recommended | order] …] } } 나
// { 이름: { kept: true } }: 처음 짠 로드맵을 다시 쓰나(update293)
// { 이름: { random: 학생 수, seed } }: 레포 자료의 아무 학생이 과정을 하나나 둘 골랐을 때 지켜야 할 것을 어긴 것(bad)을 낸다
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as R from "../web/js/requirements.js";
import { feasible, parseCourses } from "../web/js/engine.js";
import { past } from "./past.mjs";

const [, , root, casesPath] = process.argv, read = (p) => JSON.parse(readFileSync(p, "utf8")), D = (p) => read(join(root, "data/requirements", p)), WD = (p) => read(join(root, "web/data", p));
const common = D("common.json"), courseMap = D("course_map.json"), HALVES = [1, 2, "S", "W"];
const ready = (list, entryYear) => R.fitPicks(list.map(([program, role]) => ({ program, role, entryYear, version: R.pickVersionFor(program, { entryYear, role }).version })));
const flat = (p) => p.terms.flatMap((t) => t.courses.map((c) => ({ ...c, term: t.term }))), slotsOf = (p) => p.terms.flatMap((t) => t.slots.map((s) => ({ ...s, term: t.term })));

function one(q) {
  const rows = Object.fromEntries(HALVES.map((h) => [h, ((q.books || {})[h] || []).map((x) => { const [code, dept, cls, credits, at, level] = [...x.split(":"), "", "", "", "", ""]; return { code, level: level || "학사", dept: dept || "나", cls: cls || "전선", credits: Number(credits) || 3, at: at ? at.split("/").map((y) => y.split("@").map(Number)) : [null] }; })]));
  const basis = Object.fromEntries(HALVES.map((h) => [h, parseCourses({ courses: rows[h].map((c) => [c.code, (q.names || {})[c.code] || c.code, c.dept, c.credits, c.cls, c.level, c.at.map((y, i) => [`00${i + 1}`, "", "", y ? [[y[0], y[1], y[1] + 75, "1", ""]] : []])]) })]));
  const [old, rare] = ["old", "rare"].map((k) => ((q.books || {})[k] || []).map((x) => x.split(":")));
  const open = (code) => HALVES.map((h) => (rows[h].some((c) => c.code === code) ? "111111" : "000000")), all = new Map(HALVES.flatMap((h) => rows[h]).map((c) => [c.code, c]));
  const offers = R.offerTable({ years: [2021, 2026], courses: Object.fromEntries([...all].map(([code, c]) => { const [a, b, s, w] = open(code); return [code, [(q.grades || {})[code] || null, a, b, c.cls, s, w]]; }).concat(old.map(([code]) => [code, [null, "110000", "000000", "전선"]]), rare.map(([code, , cls]) => [code, [null, "000010", "000000", cls || "전선"]]))) });
  const lectureLang = q.spoken ? { terms: Object.fromEntries(["2026-1", "2026-2"].map((t) => [t, Object.fromEntries(q.spoken.map((code) => [code, "001"]))])) } : null;
  const prereqs = new Map(); for (const [code, before, kind] of q.prereqs || []) prereqs.set(code, [...(prereqs.get(code) || []), { code: before, kind }]);
  const picks = ready(q.picks, q.entryYear), same = R.buildSameCourse(courseMap, picks.map((p) => p.program));
  const view = (records) => R.gradView({ picks, records, common, sameCourse: same, areas: null, lectureLang, currentTerm: "2026-2", certs: { data: q.data, chosen: q.chosen, today: "2026-12-26" } });
  const v = view(q.records), road = v.certs.road, o = { from: "2027-1", to: "2028-2", entryYear: q.entryYear, offers, basis, fits: feasible, cap: q.cap || 18, seasonal: true, now: "2026-2", today: "2026-12-26", lectureLang, earned: v.total, taken: v.taken, sameCourse: same,
    ...(prereqs.size ? { prereqs } : {}), ...(q.from ? { from: q.from } : {}), ...(q.to ? { to: q.to } : {}), ...("seasonal" in q ? { seasonal: q.seasonal } : {}) };
  const plain = R.planRoadmap(v.plan, o), p = R.planRoadmap(v.plan, { ...o, certs: road, swaps: q.swaps || null, moves: q.moves || null }), book = basis[2].filter((c) => c.program === "학사"); // 화면처럼 학사 과목만 추천한다
  const lists = (x) => (x.alts ? { group: x.alts.group, at: x.alts.row, list: x.alts.list.map((c) => c.code), general: x.alts.list.filter((c) => c.cls === "교양").map((c) => c.code), ...("out" in x.alts ? { out: x.alts.out } : {}) } : null), degree = (y) => [y.left.filter((x) => !x.cert).length, y.short.credits, y.notes.length];
  const rest = (y) => JSON.stringify([y.terms, y.ok, y.counts, y.short, y.notes, y.slotsLeft, y.left.filter((x) => !x.cert)], (k, x) => (k === "also" ? undefined : x)); // 과정의 줄과 표시만 뺀 나머지
  // 로드맵대로 다 수강한 뒤: 과정의 자리에는 목록의 과목을 하나씩(그 학기에 열리는 것 가운데 첫째)
  const gone = new Set(flat(p).map((c) => c.code)), later = flat(p).map((c) => ({ code: c.code, name: c.name, credits: c.credits, dept: (all.get(c.code) || {}).dept || "", cls: c.cls, grade: "A0", term: c.term }));
  for (const s of slotsOf(p).filter((x) => x.cert)) for (let left = s.credits; left > 0;) {
    const h = s.term.slice(5), code = s.options.find((x) => !gone.has(x) && rows[h].some((c) => c.code === x));
    if (!code) { later.push({ code: `없음 ${s.name}`, name: "", credits: 0, cls: "일선", grade: "A0", term: s.term }); break; }
    gone.add(code);
    later.push({ code, name: code, credits: all.get(code).credits, dept: all.get(code).dept, cls: s.kind === "ge" ? "교양" : "일선", grade: "A0", term: s.term });
    left -= all.get(code).credits;
  }
  const sugg = (certs) => R.suggestCourses(v.plan, book, { sameCourse: same, certs }), ranked = R.rankSuggestions(sugg(road));
  return { road: road.map((c) => [c.name, c.have, c.laps, c.own, [...c.took]]), terms: Object.fromEntries(p.terms.map((t) => [t.term, t.credits])),
    courses: Object.fromEntries(flat(p).map((c) => [c.code, { term: c.term, kind: c.kind, label: c.label, cls: c.cls, credits: c.credits, tags: c.tags, ...(c.cert ? { cert: true } : {}), ...(c.check ? { check: true } : {}), ...(c.foreign ? { foreign: true } : {}), ...(c.also ? { also: c.also.name } : {}), ...(c.first ? { first: c.first } : {}), ...(lists(c) || {}) }])),
    seats: slotsOf(p).map((s) => ({ term: s.term, kind: s.kind, name: s.name, row: s.row, program: s.program, credits: s.credits, count: s.count, options: s.options, ...(s.cert ? { cert: true } : {}), ...(s.foreign ? { foreign: true } : {}), ...(lists(s) || {}) })),
    left: p.left.map((x) => [x.name, x.credits, x.reasonText, Boolean(x.cert)]), notes: p.notes.map((x) => x.row), slotsLeft: p.slotsLeft, ok: p.ok, short: p.short, counts: p.counts, not: p.notSwapped.map((x) => [x.code, x.reasonText]), moved: p.moved.map((x) => [x.code, x.from, x.to, x.reason]),
    degree: [degree(plain), degree(p)], same: JSON.stringify(p) === JSON.stringify(plain), rest: rest(p) === rest(plain), base: { courses: Object.fromEntries(flat(plain).map((c) => [c.code, c.term])), ok: plain.ok, counts: plain.counts, free: slotsOf(plain).filter((s) => s.kind === "free").reduce((n, s) => n + s.credits, 0), ge: slotsOf(plain).filter((s) => s.kind === "ge").reduce((n, s) => n + s.credits, 0) },
    credits: p.terms.reduce((n, t) => n + t.credits, 0), after: Object.fromEntries(view([...q.records, ...later]).certs.rows.map((r) => [r.name, r.value.text])),
    later: [null, road].map((certs) => (R.earliestRoadmapTarget(v.plan, { ...o, certs }, ["2029-1", "2029-2"]) || {}).to || null),
    sugg: ranked.map((x) => [x.course.id, x.strength, R.suggestionTag(x), x.reasons.map((r) => r.name)]), term: R.planTerm(sugg(road), v.plan, { cap: 18 }).map((c) => c.id), termPlain: R.planTerm(sugg(null), v.plan, { cap: 18 }).map((c) => c.id) };
}

function random({ random: n, seed }) {
  const book = (t) => parseCourses(WD(`semesters/${t}.json`)), data = WD("requirements/certificates.json"), byCert = new Map(data.programs.map((p) => [p.id, p])), areas = WD("requirements/ge_areas.json"), lectureLang = past(D("lecture_lang.json"));
  const real = { offers: R.offerTable(past(D("offers.json"))), basis: { 1: book("2026-1"), 2: book("2026-2"), S: book("2026-S"), W: book("2025-W") }, tracks: D("tracks.json"), fits: feasible, cap: 18, lectureLang, seasonal: true, now: "2026-2", today: "2026-12-26" };
  // 로드맵에서 화면이 읽는 것(목록은 수만). 처음 짠 로드맵을 남겨 두고 다시 쓴 것(opts.keep, update293)을 새로 짠 것과 견준다
  const face = (q) => JSON.stringify([q.terms.map((t) => [t.term, t.credits, t.courses.map((c) => [c.code, c.kind, c.label, c.tags, c.first, c.also, c.alts ? [c.alts.list.length, c.alts.out] : null, q.moveTo(c.code)]), t.slots.map((y) => [y.kind, y.program, y.row, y.credits, y.alts ? y.alts.list.length : null])]),
    q.left, q.notes, q.slotsLeft, q.foreignLeft, q.swapped, q.notSwapped, q.moved, q.ok, q.short, q.counts, q.sources]);
  const progs = readdirSync(join(root, "web/data/requirements/programs")).sort().map((f) => WD(`requirements/programs/${f}`)).filter((p) => p.kind === "major"), info = new Map(), books = {};
  for (const t of ["2024-1", "2024-2", "2025-1", "2025-2", "2026-1", "2026-2"]) { books[t] = read(join(root, `data/history/${t}.json`)).courses.filter((c) => c[5] === "학사"); for (const c of books[t]) info.set(c[0], c); }
  const rec = (c, term) => ({ code: c[0], name: c[1], dept: c[2], credits: Number(c[3]) || 0, cls: c[4], level: "학사", term, no: "001", grade: "A0" }), out = { students: 0, chosen: 0, planned: 0, short: 0, shortPlanned: 0, picked: 0, refused: 0, filled: 0, kept: 0, bad: [] };
  for (let s = 0; out.students < n; s += 1) {
    let x = seed * 7907 + s * 104729; const rnd = () => ((x = (x + 0x6d2b79f5) | 0), ((t) => ((t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t), ((t ^ (t >>> 14)) >>> 0) / 4294967296))(Math.imul(x ^ (x >>> 15), 1 | x))), any = (xs) => xs[Math.floor(rnd() * xs.length)];
    const late = s % 3 === 2, goal = any(progs), role = any(["single", "single", "double"]), entryYear = 2024, picks = ready(role === "single" ? [[goal, "single"]] : [[any(progs), "parallel"], [goal, "double"]], entryYear), ids = new Set(picks.map((p) => p.program.id));
    if (ids.size < picks.length || picks.some((p) => !p.version || !p.version.requirements.some((r) => r.applies_to.includes(p.role)))) continue;
    // 세 해를 수강한 학생: 학과 과목과 교양을 학기마다 다섯 과목, 과정의 과목도 조금. 셋에 하나는 마지막 해에만 수강하고 한 해 뒤에 졸업하려는 학생이라 졸업 요건을 다 못 넣는다(update294)
    const same = R.buildSameCourse(courseMap, picks.map((p) => p.program)), depts = new Set(picks.flatMap((p) => p.program.depts || [])), recs = [], had = new Set(), take = (c, t) => { if (c && !had.has(same(c[0]))) { had.add(same(c[0])); recs.push(rec(c, t)); } };
    const near = data.programs.filter((p) => p.groups.flatMap((g) => g.courses).filter((c) => depts.has((info.get(c.code) || [])[2])).length > 1), chosen = [...new Set([any(near.length && rnd() < 0.6 ? near : data.programs).id, ...(rnd() < 0.5 ? [any(data.programs).id] : [])])];
    for (const t of ["2024-1", "2024-2", "2025-1", "2025-2", "2026-1", "2026-2"].slice(late ? 4 : 0)) { const mine = books[t].filter((c) => depts.has(c[2])), ge = books[t].filter((c) => c[4] === "교양"), listed = books[t].filter((c) => chosen.some((id) => byCert.get(id).groups.some((g) => g.courses.some((y) => y.code === c[0])))); for (let i = 0; i < 5; i += 1) take(any(rnd() < 0.55 && mine.length ? mine : ge), t); if (listed.length && rnd() < 0.3) take(any(listed), t); }
    const view = (records) => R.gradView({ picks, records, sameCourse: same, areas, common, lectureLang, teps: 4, currentTerm: "2026-2", certs: { data, chosen, today: "2026-12-26" } }), v = view(recs), road = v.certs.road; if (!road.length) continue;
    const plan = (more) => R.planRoadmap(v.plan, { ...real, from: "2027-1", to: late ? "2027-2" : "2028-2", entryYear, sameCourse: same, taken: v.taken, earned: v.total, total: v.bundles[0].rows.find((r) => r.kind === "total") || null, ...more });
    const p0 = plan({}); const keep = {}; let p = plan({ certs: road, keep }), swaps = {}; const no = new Set(); const lostOf = (q) => q.left.filter((y) => y.cert).map((y) => y.why[0].program), lost = lostOf(p), alive = road.map((c) => c.id).filter((id) => !lost.includes(id)), who = `${s} ${picks.map((q) => `${q.program.program}/${q.role}`).join("+")} [${chosen.map((id) => byCert.get(id).name)}]`;
    const bad = (...xs) => out.bad.push([who, ...xs]), worse = (q, than) => [q.left.filter((y) => !y.cert).length > than.left.filter((y) => !y.cert).length, q.short.credits > than.short.credits, q.notes.length > than.notes.length, ...["ge", "major"].map((k) => q.slotsLeft[k] > than.slotsLeft[k])].some(Boolean), has = (q, code) => flat(q).some((c) => same(c.code) === same(code));
    out.students += 1; out.chosen += road.length; out.planned += alive.length; if (!p0.ok) { out.short += 1; out.shortPlanned += alive.length; }
    if (worse(p, p0)) bad("졸업 요건이 나빠짐"); if (new Set(lost).size !== lost.length) bad("못 넣은 과정이 두 줄", lost);
    if (new Set(flat(p).map((c) => same(c.code))).size !== flat(p).length || flat(p).some((c) => c.cert && had.has(same(c.code)))) bad("같은 과목이 두 번"); if (p.terms.some((t) => !t.seasonal && t.credits > 18)) bad("학기 학점");
    for (const id of lost) if (slotsOf(p).some((y) => y.cert && y.program === id) || flat(p).some((c) => c.cert && c.why.some((w) => w.program === id))) bad("못 넣은 과정의 자리가 있음", id);
    if (!alive.length && JSON.stringify([p.terms, p.ok, p.counts]) !== JSON.stringify([p0.terms, p0.ok, p0.counts])) bad("안 넣은 과정이 로드맵을 바꿈");
    // 과정의 자리를 하나씩 눌러 과목을 고른다
    for (let i = 0; i < 20; i += 1) { const free = (y) => y.alts.list.filter((c) => !no.has(c.code)), seat = slotsOf(p).find((y) => y.cert && y.alts && free(y).length); if (!seat) break;
      const c = any(free(seat)), next = plan({ certs: road, keep, swaps: { ...swaps, [c.code]: seat.term } }); out.picked += 1;
      const why = next.notSwapped.find((y) => y.code === c.code); if (why && why.reasonText) { out.refused += 1; no.add(c.code); continue; } // 꽉 찬 학기에만 열리는 과목은 까닭을 말하고 안 넣는다(update281)
      if (!has(next, c.code)) { bad("고른 과목이 말없이 빠짐", c.code, seat.name, seat.term); break; } swaps = { ...swaps, [c.code]: seat.term };
      const gone = Object.keys(swaps).filter((k) => !has(next, k)), out2 = lostOf(next).filter((id) => alive.includes(id)); if (gone.length || out2.length || worse(next, p)) { bad("고른 뒤에 빠지거나 나빠짐", c.code, gone, out2); break; } p = next; }
    // 셋에 한 학생은 남겨 둔 것과 새로 짠 것을 견준다: 고른 과목을 모두, 하나만 빼고, 하나를 옮겨서, 이미 수강한 과목으로 바꾼 짝과 같이, 모두 되돌려서
    const [last, first] = [Object.keys(swaps).at(-1), flat(p)[0]], ways = first ? (p.moveTo(first.code) || []).filter((y) => !y.here) : [];
    const trials = [{ swaps }, { swaps: Object.fromEntries(Object.entries(swaps).filter(([k]) => k !== last)) }, ...(ways.length ? [{ swaps, moves: { [first.code]: any(ways).term } }] : []), ...(first ? [{ swaps: { ...swaps, [recs[0].code]: first.code } }] : []), {}];
    for (const more of out.students % 3 ? [] : trials) { out.kept += 1; if (face(plan({ certs: road, ...more, keep })) !== face(plan({ certs: road, ...more }))) bad("남겨 둔 로드맵으로 짠 것이 다름", more); }
    if (slotsOf(p).some((y) => y.cert)) { bad("과정의 자리가 남음", slotsOf(p).filter((y) => y.cert).map((y) => [y.term, y.name, y.row, y.credits])); continue; }
    // 로드맵대로 다 수강하면 넣은 과정은 모두 찬다. 교양 자리에는 고를 수 있는 과목을, 전공과 일반선택 자리에는 지어낸 과목을 넣는다(교양이 덜 찬 학생은 건너뛴다)
    if (!p.ok) continue; const named = new Set(chosen.flatMap((id) => byCert.get(id).groups.flatMap((g) => g.courses.map((c) => same(c.code))))), used = new Set([...had, ...flat(p).map((c) => same(c.code))]); let k = 0;
    const fill = (y) => { if (y.kind !== "ge") return [rec([`Z.${(k += 1)}`, `지어낸 ${k}`, y.kind === "major" ? ((picks.find((q) => q.program.id === y.program) || picks[0]).program.depts || [""])[0] : "없는 학과", y.credits, y.kind === "major" ? "전선" : "일선"], y.term)];
      const got = [], seen = new Set(); for (let left = y.credits; left > 0;) { const can = ((y.alts || {}).list || []).filter((c) => !used.has(same(c.code)) && !named.has(same(c.code))), c = can.find((z) => !seen.has(z.area)) || can[0]; if (!c) break; used.add(same(c.code)); seen.add(c.area); got.push(rec(info.get(c.code) || [c.code, c.name, "", c.credits, "교양"], y.term)); left -= Number(c.credits) || 3; } return got; };
    const after = view([...recs, ...flat(p).map((c) => ({ ...rec(info.get(c.code) || [c.code, c.name, "", c.credits, c.cls], c.term), credits: Number(c.credits) || 0 })), ...slotsOf(p).flatMap(fill)]);
    if (after.plan.some((q) => q.rows.some((r) => r.state === "remaining" && r.type === "ge"))) continue;
    for (const id of alive) { const r = after.certs.rows.find((y) => y.id === id); out.filled += 1; if (r.value.kind === "left") bad("다 수강해도 과정이 안 참", r.name, r.value.text); }
  }
  return out;
}

/** { kept: true }: 처음 짠 로드맵을 남겨 두면(opts.keep, update293) 과목을 고를 때 다시 짜지 않나. 시간표가 되는지 물어본 수(fits)로 본다. 남긴 것은 이미 수강한 과목으로 바꾼 짝이 달라지면 쓰지 않는다 */
function kept() {
  const book = (t) => parseCourses(WD(`semesters/${t}.json`)), data = WD("requirements/certificates.json"), picks = ready([[WD("requirements/programs/p-26c40934.json"), "single"]], 2026), same = R.buildSameCourse(courseMap, picks.map((p) => p.program));
  const v = R.gradView({ picks, records: [], sameCourse: same, areas: WD("requirements/ge_areas.json"), common, lectureLang: past(D("lecture_lang.json")), currentTerm: "2026-2", certs: { data, chosen: ["c-0976ff50", "c-e7488b01"], today: "2026-12-26" } }); // 경제학부 학생의 저널리즘 심화와 파이버융합소재과학(의류학과만 신청할 수 있어 못 넣는다)
  let asked = 0; const o = { offers: R.offerTable(past(D("offers.json"))), basis: { 1: book("2026-1"), 2: book("2026-2"), S: book("2026-S"), W: book("2025-W") }, tracks: D("tracks.json"), fits: (xs) => { asked += 1; return feasible(xs); }, cap: 18, seasonal: true, now: "2026-2", today: "2026-12-26",
    from: "2027-1", to: "2029-2", entryYear: 2026, sameCourse: same, taken: v.taken, certs: v.certs.road }, count = (more) => { asked = 0; const p = R.planRoadmap(v.plan, { ...o, ...more }); return [asked, p]; };
  const keep = {}, [first, p] = count({ keep }), seat = slotsOf(p).find((y) => y.alts && y.alts.list.length), swaps = { [seat.alts.list[0].code]: seat.term }, [again] = count({ keep }), [fresh] = count({ swaps }), [reused] = count({ swaps, keep });
  const early = [keep, null].map((k) => (R.earliestRoadmapTarget(v.plan, { ...o, to: "2027-2", keep: k }, ["2028-1", "2028-2", "2029-1", "2029-2"]) || {}).to || null);
  return { early, first: first > 0, again, less: reused < fresh / 2, left: [p, count({ keep })[1]].map((q) => q.left.length), other: count({ keep, swaps: { [flat(p)[0].code]: flat(p)[1].code }, taken: [...v.taken, flat(p)[0].code] })[0] > 0 };
}

const out = {};
for (const [k, q] of Object.entries(read(casesPath))) out[k] = q.random ? random(q) : q.kept ? kept() : one(q);
console.log(JSON.stringify(out));
