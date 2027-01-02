// 로드맵의 교양 자리에서 과목을 고른 모습(update281)을 레포 자료로 본다: node ge_picks_runner.mjs <레포> <문제 json> → { 이름: 답 }
// 문제: { 이름: { id, year, teps?, took?: [수강한 교양 번호], picks?: [고른 차례대로 과목 번호나 [번호, 누른 자리의 학기]], moves?, to?, cap?, seasonal?, role?: 그 과정의 역할(single. 복수전공이나 부전공이 있으면 parallel), second?: { id, role, term }, lists?: true, ahead?: [옮겨 볼 과목 번호] } }, 또는 { 이름: { random: 학생 수, seed } }
// 답: slots [[줄 이름, 학점, 자리 수, { 영역: 고를 과목 수 }]], spots { 줄 이름: { 학기: 자리 수 } }, picked { 과목 이름: { term, row, area, out: 뺄 수 있나, left: 그 과목 대신 고를 수 있는 과목 수 } }, came: 고르지 않았는데 처음 로드맵에 없던 교양 과목,
//     spoken: 외국어 진행 강좌로 센 교양 과목, marked: 외국어 진행 강좌로 표시한 자리의 학점 합, stuck: 옮길 수 없는 과목, warned { 과목 이름: [옮긴 과목에 붙은 까닭] },
//     parted: { 과목 이름: [다른 학기에 놓인 짝, 그 학기] }, early: 보기 전에 만들어진 목록 수, moved { 과목 이름: [원래 학기, 옮긴 학기, 되돌아갈 학기(moveTo 의 home. 없으면 null)] }, not [[이름, 까닭]], lost: 못 넣은 과목, at: { 과목 이름: 학기 }, credits: 로드맵의 학점 합, ge: 교양 과목과 자리의 학점 합, lists?: { 줄 이름: [[영역, 과목 이름, 번호]] },
//     ahead?: { 과목 이름: { 옮길 수 있는 학기: [옮기기 전에 알려 주는 까닭이나 [parted, 짝의 이름]] } }, seats: [[학기, 줄 이름, 자리 하나의 학점들]], after: { 과목 이름: [이어진 선이수의 이름] },
//     tags: { 과목 이름: [태그] }, half?: 계절학기의 것. 과목과 고를 과목 가운데 열리는 때의 태그(1학기만, 2학기와 겨울학기만, 격년)가 붙은 것 { open: [그 학기에 열리는 과목의 이름], shut: 안 열리는 과목의 수 }와
//     empty: [고를 과목이 하나도 안 열리는 자리의 학기와 이름], here: [고를 과목마다 그 학기에 열리는지가 적힌 과목과 자리의 이름], plain: [적히지 않은 것의 이름], wrong: 적힌 것 가운데 틀렸거나 정규 학기에 있는 것의 수
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { past } from "./past.mjs";

const [, , root, asks] = process.argv;
const load = (f) => import(pathToFileURL(join(root, "web", "js", f)).href);
const R = await load("requirements.js"), { parseCourses, feasible } = await load("engine.js");
const read = (...p) => JSON.parse(readFileSync(join(root, ...p), "utf8")), web = (f) => read("web", "data", f), data = (f) => read("data", "requirements", f);
const map = web("requirements/course_map.json"), areas = web("requirements/ge_areas.json"), common = web("requirements/common.json"), lectureLang = past(data("lecture_lang.json"));
const raw = new Map(["2025-1", "2025-2", "2026-1", "2026-2"].map((t) => [t, web(`semesters/${t}.json`)])), book = (t) => parseCourses(raw.get(t) || web(`semesters/${t}.json`));
const base = { offers: R.offerTable(past(data("offers.json"))), basis: { 1: book("2026-1"), 2: book("2026-2"), S: book("2026-S"), W: book("2025-W") }, tracks: data("tracks.json"), fits: (cs) => feasible(cs), lectureLang, now: "2026-W", from: "2027-1" };
const courses = new Map([...raw.values()].flatMap((b) => b.courses).filter((c) => c[5] === "학사").map((c) => [c[0], c])), programs = new Map();
const program = (id) => programs.get(id) || programs.set(id, web(`requirements/programs/${id}.json`)).get(id);
const flat = (p) => p.terms.flatMap((t) => t.courses.map((c) => ({ ...c, term: t.term })));
const made = (p) => p.terms.flatMap((t) => [...t.courses, ...t.slots]).filter((x) => x.alts && "value" in Object.getOwnPropertyDescriptor(x.alts, "list")).length;
const slotsOf = (p) => p.terms.flatMap((t) => t.slots).filter((s) => s.kind === "ge");
const TWIN = { "F33.108": "F33.106L", "F33.109": "F33.107L", "F34.106": "F34.103L" }, twins = (a, b) => [[a, b], [b, a]].some(([t, l]) => l === `${t}L` || TWIN[t] === l); // 이론과 그 실험, 연습(update283)

/** 한 학생: plan(고른 과목들[, 옮긴 과목들]) 은 그 학생의 로드맵 */
function student({ id, year, teps = null, took = [], to = null, cap = 18, seasonal = false, role = "single", second = null }) {
  const all = [{ id, role }, ...(second ? [second] : [])], same = R.buildSameCourse(map, all.map((x) => program(x.id)));
  const records = took.map((code) => { const c = courses.get(code); return { code, name: c[1], dept: c[2], credits: Number(c[3]) || 0, cls: c[4], level: "학사", term: year >= 2026 ? "2026-1" : "2025-1", grade: "A0" }; });
  const picks = R.fitPicks(all.map(({ id: pid, role, term = null }) => ({ program: program(pid), role, title: program(pid).program, entryYear: year, selectionTerm: term,
    version: R.pickVersionFor(program(pid), { entryYear: year, majorEntryYear: null, selectionYear: term ? Number(term.slice(0, 4)) : null }).version })));
  const view = R.gradView({ picks, records, common, areas, lectureLang, sameCourse: same, currentTerm: "2026-W", teps });
  const o = { ...base, to: to || `${Math.max(2029, year + 4)}-2`, entryYear: year, cap, seasonal, earned: view.total, taken: view.taken, sameCourse: same };
  return { same, records, view, picks, plan: (codes, moves = null) => R.planRoadmap(view.plan, { ...o, moves, swaps: Object.fromEntries(codes.map((c) => (Array.isArray(c) ? c : [c, null]))) }) };
}

const HALF = /^(격년|[12]학기(와 (여름|겨울|계절)학기)?만)/, opened = (t, code, same) => base.basis[t.term[5]].some((c) => same(c.id) === same(code)); // 그 학기의 편람에 있나
const opens = (t, code) => R.offeredIn(base.offers(code), Number(t.term.slice(0, 4)), t.term[5]).open; // 최근 세 해의 그 학기에 열렸나
function half(p, same) {
  const season = p.terms.filter((t) => /[SW]$/.test(t.term)), told = p.terms.flatMap((t) => [...t.courses, ...t.slots].filter((x) => x.alts && x.alts.list.some((c) => "here" in c)).map((x) => [t, x]));
  const xs = season.flatMap((t) => [...t.courses, ...t.slots].flatMap((x) => [...(x.tags ? [x] : []), ...(x.alts ? x.alts.list : [])]).filter((c) => c.tags.some((s) => HALF.test(s))).map((c) => [opened(t, c.code, same), c.name]));
  return { open: [...new Set(xs.filter(([open]) => open).map(([, n]) => n))], shut: xs.filter(([open]) => !open).length,
    empty: season.flatMap((t) => t.slots.filter((s) => s.kind === "ge" && s.alts && s.alts.list.length && !s.alts.list.some((c) => opens(t, c.code))).map((s) => `${t.term} ${s.name}`)),
    here: [...new Set(told.map(([, x]) => x.name))], plain: [...new Set(season.flatMap((t) => [...t.courses, ...t.slots]).filter((x) => x.alts && x.alts.list.length && !x.alts.list.some((c) => "here" in c)).map((x) => x.name))], wrong: told.filter(([t, x]) => !season.includes(t) || x.alts.list.some((c) => c.here !== opens(t, c.code))).length };
}

function answer({ picks = [], moves = null, lists = false, ahead = [], ...who }) {
  const { same, plan } = student(who), first = plan([]), p = picks.length || moves ? plan(picks, moves) : first;
  const early = made(p), mine = new Set(picks.map((c) => same([c].flat()[0]))), was = new Set(flat(first).map((c) => same(c.code))), rows = new Map(), seen = {};
  for (const s of slotsOf(p)) {
    const r = rows.get(s.name) || rows.set(s.name, [s.name, 0, 0, null]).get(s.name), by = {};
    r[1] += s.credits;
    r[2] += s.count;
    for (const c of s.alts.list) by[c.area || ""] = (by[c.area || ""] || 0) + 1;
    r[3] = by;
    if (lists) seen[s.name] = s.alts.list.map((c) => [c.area || null, c.name, c.code]);
  }
  const all = flat(p), ge = (q) => flat(q).filter((c) => c.cls === "교양").reduce((n, c) => n + c.credits, 0) + slotsOf(q).reduce((n, s) => n + s.credits, 0) + q.slotsLeft.ge;
  const spots = {}, lent = (c) => c.kind === "choice" && c.foreign && c.cls === "교양"; // lent: 외국어 진행 강좌를 채우려고 로드맵이 교양 자리에 넣은 과목
  for (const t of p.terms) for (const s of t.slots) if (s.kind === "ge") (spots[s.name] = spots[s.name] || {})[t.term] = s.count;
  return { slots: [...rows.values()], spots, picked: Object.fromEntries(all.filter((c) => mine.has(same(c.code))).map((c) => [c.name, { term: c.term, row: c.why[0].name, area: c.area || null, out: c.alts ? c.alts.out : null, left: c.alts ? c.alts.list.length : null }])),
    came: all.filter((c) => c.cls === "교양" && !mine.has(same(c.code)) && !was.has(same(c.code))).map((c) => c.name), not: p.notSwapped.map((x) => [(courses.get(x.code) || [])[1] || x.code, x.reasonText]),
    taught: Object.fromEntries(all.filter((c) => lent(c) && !mine.has(same(c.code))).map((c) => [c.name, { term: c.term, why: c.why.map((w) => w.name), area: c.area || null, list: c.alts.list.map((y) => [y.area || null, y.name]) }])), from: p.swapped.map((x) => x.from),
    moved: Object.fromEntries(p.moved.map((x) => [all.find((c) => same(c.code) === same(x.code)).name, [x.from, x.to, (p.moveTo(x.code).find((w) => w.home) || { term: null }).term]])),
    spoken: all.filter((c) => c.foreign && c.cls === "교양").map((c) => c.name), marked: p.terms.flatMap((t) => t.slots.filter((s) => s.foreign)).reduce((n, s) => n + s.credits, 0), stuck: all.filter((c) => !p.moveTo(c.code)).map((c) => c.name),
    warned: Object.fromEntries(p.moved.filter((x) => x.reasons.length).map((x) => [all.find((c) => same(c.code) === same(x.code)).name, x.reasons.map((r) => r.reason)])),
    parted: Object.fromEntries(p.parted.map((x) => [all.find((c) => c.code === x.code).name, [x.with, x.term]])),
    seats: p.terms.flatMap((t) => t.slots.filter((s) => s.kind === "ge").map((s) => [t.term, s.name, s.credits, s.count])), after: Object.fromEntries(all.filter((c) => c.after.length).map((c) => [c.name, c.after.map((k) => (all.find((x) => x.code === k) || { name: k }).name)])),
    lost: p.left.map((x) => x.name), at: Object.fromEntries(all.map((c) => [c.name, c.term])), credits: p.terms.reduce((n, t) => n + t.credits, 0), ge: ge(p), early, tags: Object.fromEntries(all.map((c) => [c.name, c.tags])), ...(lists ? { lists: seen, half: half(p, same) } : {}),
    ahead: Object.fromEntries(ahead.map((code) => [all.find((c) => same(c.code) === same(code)).name, Object.fromEntries(p.moveTo(code).map((t) => [t.term, t.reasons.map((r) => (r.reason === "parted" ? [r.reason, r.with] : r.reason))]))])) };
}

/** 무작위 학생들이 교양 자리나 로드맵이 넣은 외국어 진행 강좌를 하나씩 눌러 아무 과목이나 고른다. 자리가 다 없어질 때까지. bad: 어긋난 것들 */
function tryOut({ random, seed }) {
  let x = seed;
  const rnd = () => { x = (x + 0x6d2b79f5) | 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, one = (xs) => xs[Math.floor(rnd() * xs.length)];
  const majors = web("requirements/index.json").programs.filter((p) => p.kind === "major").map((p) => p.id), ge = [...courses.values()].filter((c) => c[4] === "교양").map((c) => c[0]), out = { students: 0, picks: 0, refused: 0, still: 0, open: 0, torn: 0, moved: 0, along: 0, apart: 0, bad: [] };
  while (out.students < random) {
    const id = one(majors), year = one([2021, 2022, 2023, 2024, 2025, 2026]), found = R.pickVersionFor(program(id), { entryYear: year }).version;
    if (!found || !found.requirements.some((r) => (r.applies_to || []).includes("single"))) continue;
    const who = { id, year, teps: one([null, 1, 3]), took: rnd() < 0.5 ? [...new Set([one(ge), one(ge), one(ge)])] : [] }, { same, plan } = student(who), first = plan([]), refused = new Set();
    let p = first, picks = [];
    out.students += 1;
    const say = (what, c) => out.bad.push([what, c.name, id, year, who.teps, who.took.join(), picks.map((k) => k.join("@")).join()]), sum = (q) => slotsOf(q).reduce((n, s) => n + s.credits, 0) + q.slotsLeft.ge;
    for (let i = 0; i < 30; i++) {
      const open = p.terms.flatMap((t) => t.slots.filter((s) => s.kind === "ge").map((s) => ({ term: t.term, list: s.alts.list }))).concat(flat(p).filter((c) => c.kind === "choice" && c.foreign && c.cls === "교양" && c.alts && !picks.some(([k]) => same(k) === same(c.code))).map((c) => ({ term: c.code, list: c.alts.list })))
        .map((s) => ({ ...s, list: s.list.filter((c) => !refused.has(c.code)) })).filter((s) => s.list.length);
      if (!open.length) { out.open += slotsOf(p).length; break; }
      const { term, list } = one(open), c = one(list), next = plan([...picks, [c.code, term]]), at = flat(next).find((y) => same(y.code) === same(c.code));
      out.picks += 1;
      if (!at || next.notSwapped.length) {
        out.refused += 1;
        refused.add(c.code);
        if (!next.notSwapped.some((y) => y.code === c.code && y.reasonText)) say("까닭 없이 못 넣음", c);
        continue;
      }
      if (!at.alts.out && !next.swapped.find((y) => same(y.code) === same(c.code)).from) say("뺄 수 없음", c); // 요건 줄이 고른 과목을 바꾼 것이면 빼는 대신 되돌린다
      if (flat(next).some((y) => same(y.code) === same(term))) say("바꾼 과목이 그대로 있음", c);
      const mate = flat(next).find((y) => y.term === at.term && twins(y.code, c.code)), free = (code) => next.moveTo(code).some((y) => y.term === term && !y.reason), room = (k) => { const t = next.terms.find((y) => y.term === term); return (t ? t.credits : 0) + k <= 18; };
      if (at.term !== term && free(c.code) && !(mate && !(free(mate.code) && room(c.credits + mate.credits)))) say("누른 학기에 놓을 수 있었음", c); // 짝과 같이 들어온 과목은 둘이 함께 앉을 수 있을 때만(update283)
      if (picks.some(([k]) => !flat(next).some((y) => same(y.code) === same(k)))) say("먼저 고른 것이 빠짐", c);
      if (new Set(flat(next).map((y) => same(y.code))).size !== flat(next).length) say("두 번", c);
      const torn = flat(next).filter((y) => y.cls === "교양" && flat(next).some((z) => z.cls === "교양" && z.term !== y.term && twins(z.code, y.code))); // 떨어진 짝은 빠짐없이 알린다(update297)
      if (torn.map((y) => y.code).sort().join() !== next.parted.map((y) => y.code).sort().join() || next.parted.some((y) => !flat(next).some((z) => z.name === y.with && z.term === y.term))) say("떨어진 짝을 잘못 알림", c);
      out.torn += torn.length > 0;
      if (sum(next) >= sum(p)) out.still += 1; // 자동으로 넣은 필수 선이수(고급물리학 1)를 고른 과목(물리학 1)이 대신하면 자리는 그대로일 수 있다
      picks = [...picks, [c.code, term]];
      p = next;
    }
    if (JSON.stringify(plan([]).terms) !== JSON.stringify(first.terms)) say("다 빼도 처음 로드맵이 아님", { name: "" });
    // 짝이 있는 과목을 아무 학기로나 옮긴다. 옮기기 전에 알려 준 까닭이 옮긴 뒤에 그 과목과 따라온 짝에 붙은 것을 모두 합친 것과 같아야 한다(update299)
    for (let i = 0, moves = {}; i < 4; i++) {
      const paired = flat(p).filter((y) => y.cls === "교양" && p.moveTo(y.code) && flat(p).some((z) => z.cls === "교양" && twins(z.code, y.code)));
      if (!paired.length) break;
      const c = one(paired), t = one(p.moveTo(c.code).filter((y) => !y.here && !y.home)), mate = flat(p).find((y) => y.cls === "교양" && twins(y.code, c.code));
      if (!t) continue;
      moves = { ...moves, [same(c.code)]: t.term };
      const next = plan(picks, moves), came = mate.term !== t.term && flat(next).some((y) => y.code === mate.code && y.term === t.term), why = (code) => (next.moved.find((y) => same(y.code) === same(code)) || { reasons: [] }).reasons, torn = next.parted.find((y) => y.code === c.code);
      const now = new Set([...why(c.code), ...(came ? why(mate.code).filter((r) => !(r.reason === "clash" && r.with === c.name)) : []), ...(torn ? [{ reason: "parted", with: torn.with }] : [])].map((r) => `${r.reason} ${r.with}`));
      out.moved += 1;
      out.along += came;
      out.apart += Boolean(torn);
      if (next.moved.some((y) => same(y.code) === same(c.code)) && [...now].sort().join() !== t.reasons.map((r) => `${r.reason} ${r.with}`).sort().join()) say(`${t.term} 의 까닭이 옮긴 뒤와 다름`, c);
      const ranks = t.reasons.map((r) => ["not_offered", "prereq", "next", "parted", "clash", "full"].indexOf(r.reason)); // 화면은 첫째 까닭을 짧게 보인다
      if (ranks.some((k, j) => k < 0 || (j && k < ranks[j - 1]))) say(`${t.term} 의 까닭이 차례대로가 아님`, c);
      p = next;
    }
  }
  return out;
}

console.log(JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(readFileSync(asks, "utf8"))).map(([k, x]) => [k, x.random ? tryOut(x) : answer(x)]))));
