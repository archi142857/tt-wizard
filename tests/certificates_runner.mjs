// tests/test_certificates.py 가 부른다: 교과인증과정(web/js/requirements.js certsOf, update287)의 셈을 JSON 으로 낸다.
//   node certificates_runner.mjs <레포> <문제 json>
// 문제 { 이름: { picks: [[과정이나 과정 id, 역할] …], entryYear, records, data?(없으면 레포의 certificates.json), chosen?, open?, road?(로드맵에 주는 것까지), today?, grade?, gradeYear?, graded?(전공 평점까지), given?(전공에 넣고 뺀 과목) } } 나
// { 이름: { random: 학생 수, seed } }: 레포 자료의 아무 학생이 과정을 하나나 둘 골랐을 때 지켜야 할 것을 어긴 것(bad)을 낸다
// { 이름: { best: 학생 수, seed, picks, entryYear, pool: [기록 …], sums: [학점의 합인 줄 …], data, words? } }: 지어낸 전공에서 아무 과정이나 만들어, 엔진이 고른 것이 모든 나눔 가운데 가장 나은지 본다. words: 아무 과목이나 전공에 넣고 뺀다
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { buildSameCourse, fitPicks, gpa, gradView, majorTests, pickVersionFor } from "../web/js/requirements.js";

const [, , root, casesPath] = process.argv, read = (p) => JSON.parse(readFileSync(p, "utf8")), D = (p) => read(join(root, "data/requirements", p));
const common = D("common.json"), courseMap = D("course_map.json"), areas = D("ge_areas.json"), lectureLang = D("lecture_lang.json"), real = D("certificates.json");
const program = (p) => (typeof p === "string" ? D(`programs/${p}.json`) : p), ready = (list, who) => fitPicks(list.map(([p, role]) => { const x = program(p); return { program: x, role, ...who, version: pickVersionFor(x, { ...who, role }).version }; }));

/** 과정 하나의 줄을 견주기 쉬운 꼴로 */
const told = (r) => {
  const s = r.sheet, all = s.groups.flatMap((g) => g.courses.map((c) => [g, c]));
  return { text: r.value.text, kind: r.value.kind, have: r.progress.have, need: r.progress.need, summary: s.summary, list: s.list,
    used: Object.fromEntries(all.filter(([g, c]) => g.codes.includes(c.code)).map(([, c]) => [c.code, c.also ? `겹침 ${c.also}` : c.moved ? `옮김 ${c.moved}` : "그대로"])),
    why: Object.fromEntries(all.filter(([, c]) => c.why).map(([, c]) => [c.code, c.by ? `${c.why} ${c.by}` : c.why])), groups: s.groups.map((g) => [g.name, g.need, g.value && g.value.text]), order: all.map(([, c]) => c.code),
    ...(s.gpa ? { gpa: s.gpa.value } : {}), mineOnly: s.mineOnly, shut: s.shut, barred: s.barred, known: Object.fromEntries(all.map(([, c]) => [c.code, [c.last === undefined ? "열림" : c.last, c.via ? `${c.via.names.join("/")}${c.via.own ? " 도" : ""}` : null, c.credits]])), later: s.later, move: s.move, lack: s.lack.map((l) => [l.name, l.credits]), apply: s.apply || null, sources: s.sources.map((x) => [x.text, x.url]), host: s.meta, notes: s.notes };
};

function one(q) {
  const data = q.data || real, picks = ready(q.picks, { entryYear: q.entryYear }), same = buildSameCourse(courseMap, picks.map((p) => p.program)), who = { grade: q.grade ?? null, gradeYear: q.gradeYear ?? null };
  const given = q.given || null, base = { picks, records: q.records, common, sameCourse: same, areas: q.data ? null : areas, lectureLang, currentTerm: "2026-2", given, ...who };
  const average = (moved) => gpa(q.records, { sameCourse: same, isMajor: majorTests(q.records, picks, { sameCourse: same, rules: common, lectureLang, given, moved, ...who })[0], finalTerms: true });
  const v = gradView({ ...base, ...(q.graded ? { grades: average } : {}), ...(q.none ? {} : { certs: { data, chosen: q.chosen || [], today: q.today || "2026-10-01" } }) }), c = v.certs, bundles = v.bundles.filter((b) => b.kind === "program");
  return { total: v.total, majors: v.credits.majors, ge: v.credits.ge, teaching: v.credits.teaching, general: v.credits.general, rows: Object.fromEntries(v.bundles.flatMap((b) => b.rows.map((r) => [`${b.id}|${r.id}`, r.value.text]))),
    why: Object.fromEntries(v.bundles.flatMap((b) => b.rows.map((r) => [`${b.id}|${r.id}`, [...r.sheet.courses, ...(r.sheet.groups || []).flatMap((g) => g.courses || [])].filter((x) => x.why).map((x) => [x.code, x.why, ...(x.by ? [x.by] : [])].join(" "))])).filter(([, xs]) => xs.length)),
    groups: Object.fromEntries(v.bundles.flatMap((b) => b.rows.filter((r) => (r.sheet.groups || []).some((g) => g.codes)).map((r) => [`${b.id}|${r.id}`, r.sheet.groups.map((g) => [g.name, g.value.text, g.codes])]))),
    over: Object.fromEntries(v.bundles.flatMap((b) => (b.rules || []).filter((r) => r.accepted && r.accepted.over.length).map((r) => [`${b.id}|${r.id}`, r.accepted.over.map((x) => `${x.code} ${x.why}`)]))),
    plan: v.plan.map((p) => p.rows.map((r) => [r.id, r.state, r.have, (r.missing || []).map((m) => m.code)])), taken: v.taken, bundles: bundles.length, average: v.grades && v.grades.major ? v.grades.major.gpa : null,
    hands: Object.fromEntries(bundles.map((b) => [b.id, Object.fromEntries((b.given ? b.given.courses : []).map((x) => [x.code, [x.give.on ? "on" : "off", x.give.mine ? "mine" : null, x.why].filter(Boolean).join(" ")]))])), twice: v.twice,
    marked: Object.fromEntries((v.ge ? v.ge.requirements : []).map((r) => [r.id, (r.courses || []).filter((x) => x.why).map((x) => `${x.code} ${x.why}`)]).filter(([, xs]) => xs.length)),
    ...(c ? { moved: [...c.moved], most: c.most, near: c.near.map((n) => [n.name, n.value.text, n.left]), apply: c.apply, chosen: c.rows.map(told), open: Object.fromEntries((q.open || []).map((id) => [id, c.open(id) && told(c.open(id))])),
      ...(q.road ? { road: Object.fromEntries((c.road || []).map((x) => [x.name, [x.barred, x.groups.map((g) => (g.prior ? g.prior.text : null))]])) } : {}), list: Object.fromEntries(c.list().map((x) => [x.name, [x.have, x.need, x.value.text, x.took, ...(x.aka.length ? [x.aka.map((k) => `${k.name}→${k.as}`)] : [])]])) } : { certs: null }) };
}

function dice(seed) { // mulberry32
  const rnd = () => ((seed = (seed + 0x6d2b79f5) | 0), ((t) => ((t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t), ((t ^ (t >>> 14)) >>> 0) / 4294967296))(Math.imul(seed ^ (seed >>> 15), 1 | seed)));
  return { rnd, pick: (xs) => xs[Math.floor(rnd() * xs.length)] };
}
/** 줄의 값이 얼마나 모자란가 [충족 0, 확인 필요 1, 남음 2, 남은 양] */
const lackOf = (r) => [{ met: 0, check: 1, left: 2 }[r.value.kind] ?? 0, r.value.left || 0], over = (a, b) => (a.map((v, i) => v - b[i]).find((v) => v) ?? 0);
const rowsIn = (v) => new Map(v.bundles.flatMap((b) => b.rows.map((r) => [`${b.id}|${r.id}`, r])));
const at = (r) => `${r.term}|${r.code}`;
/** 과정에 일반선택으로 쓴 과목(gone)을 어디에도 안 드는 일반선택 과목으로 바꾼 기록: 이 기록의 셈이 엔진의 셈과 같아야 한다 */
const swapped = (records, gone) => records.map((r, i) => (gone.has(at(r)) ? { ...r, code: `Q9${i}.001`, dept: "", cls: "일선" } : r));
/** 전공으로 셀 수 있는데 지금은 어느 전공도 세지 않는 과목인가(인정 한도를 넘었거나 비슷한 과목을 인정했다): 센 과목이 빠지면 그 자리에 들어온다 */
const waiter = (records, picks, same, given) => {
  const tests = (list) => majorTests(list, picks, { sameCourse: same, rules: common, given }), now = tests(records);
  return (r) => r.cls !== "교양" && !now.some((f) => f(r)) && tests([r]).some((f) => f(r));
};

/** 학생이 아무 과목이나 전공에 넣고 뺀 것(gradView 의 given) */
const sayings = (picks, records, rnd, share) => Object.fromEntries(records.filter(() => rnd() < share).map((r) => [`${picks[Math.floor(rnd() * picks.length)].program.id}|${at(r)}`, rnd() < 0.65]));

function random({ random: n, seed }) {
  const { rnd, pick } = dice(seed);
  const programs = readdirSync(join(root, "data/requirements/programs")).map((f) => D(`programs/${f}`)), majors = programs.filter((p) => p.kind === "major"), names = new Map(real.programs.map((p) => [p.id, p]));
  const books = new Map(); for (const t of ["2024-1", "2024-2", "2025-1", "2025-2", "2026-1", "2026-2"]) for (const c of read(join(root, `data/history/${t}.json`)).courses) books.set(c[0], [t, c]);
  const out = { students: 0, choices: 0, moved: 0, waits: 0, overlap: 0, full: 0, words: 0, bad: [] };
  for (let i = 0; i < n; i++) { // 한 학생
    const main = pick(majors), entryYear = 2022 + Math.floor(rnd() * 4), side = rnd() < 0.3 ? pick(majors.filter((p) => p !== main)) : null, picks = ready([[main, side ? "parallel" : "single"], ...(side ? [[side, rnd() < 0.5 ? "double" : "minor"]] : [])], { entryYear });
    if (picks.some((p) => !p.version)) continue;
    const same = buildSameCourse(courseMap, picks.map((p) => p.program)), depts = new Set(picks.flatMap((p) => p.program.depts || [])), records = [], had = new Set(), put = (code) => { const x = books.get(code), k = same(code); if (!x || had.has(k)) return; had.add(k); const [term, c] = x; records.push({ code, name: c[1], dept: c[2], credits: Number(c[3]) || 0, cls: c[4], level: c[5] || "학사", term, grade: pick(["A+", "A0", "B0", "C0", "F", "S", null]), status: "taken" }); };
    const kin = real.programs.filter((p) => p.groups.flatMap((g) => g.courses).filter((c) => (books.get(c.code) || [0, []])[1][2] && depts.has(books.get(c.code)[1][2])).length >= 2), wish = [pick(kin.length ? kin : real.programs), pick(real.programs)]; // 자기 전공 과목이 많은 과정이 있으면 그것을
    for (const p of wish) for (const c of p.groups.flatMap((g) => g.courses)) if (rnd() < 0.8) put(c.code);
    const own = picks.flatMap((p) => (p.version.requirements || []).flatMap((r) => (r.courses || []).map((c) => c.code))); for (let k = 0; k < 24 && own.length; k++) put(pick(own));
    const given = rnd() < 0.5 ? sayings(picks, records, rnd, 0.15) : null; out.words += Object.keys(given || {}).length;
    const see = (chosen) => gradView({ picks, records, common, sameCourse: same, areas, lectureLang, currentTerm: "2026-2", given, certs: { data: real, chosen, today: "2027-01-06" } });
    out.students += 1; const who = `${main.program} ${entryYear}${side ? ` + ${side.program}` : ""}`, bad = (why, ...more) => out.bad.push([why, who, ...more]);
    let before = see([]); const ids = [], plain = gradView({ picks, records, common, sameCourse: same, areas, lectureLang, currentTerm: "2026-2", given });
    if (JSON.stringify([plain.total, plain.credits, plain.bundles]) !== JSON.stringify([before.total, before.credits, before.bundles])) bad("고르지 않았는데 요건이 달라짐");
    for (const p of [...new Set(wish)]) {
      if (ids.length >= before.certs.most || !before.certs.list().some((x) => x.id === p.id)) continue;
      const shown = before.certs.open(p.id), v = see([...ids, p.id]), row = v.certs.rows[ids.length], lack = shown.sheet.lack; ids.push(p.id); out.choices += 1; out.moved += v.certs.moved.size;
      if (v.total !== before.total) bad("졸업 학점이 달라짐", p.name);
      if (JSON.stringify([shown.value, shown.sheet.groups]) !== JSON.stringify([row.value, row.sheet.groups])) bad("고르기 전에 보인 것과 다름", p.name);
      const old = rowsIn(before);
      for (const [k, r] of rowsIn(v)) { const o = old.get(k), more = over(lackOf(r), lackOf(o)) > 0; if (more && !lack.some((l) => l.name === r.name || (l.credits >= r.value.left - (o.value.left || 0) && /학점/.test(r.value.text)))) bad("더 모자라게 된 요건을 말하지 않음", p.name, k, o.value.text, r.value.text); }
      const used = v.certs.rows.flatMap((x) => x.sheet.groups.flatMap((g) => g.courses.filter((c) => g.codes.includes(c.code)).map((c) => ({ c, r: v.fixed.get([c.code, ...(c.alt_codes || [])].map(same).find((y) => v.fixed.has(y))) })))), waits = waiter(records, picks, same, given);
      const counts = majorTests(records, picks, { sameCourse: same, rules: common, given }), rest = used.filter(({ c, r }) => r && !c.also && !c.moved && waits(records.find((x) => at(x) === at(r)))).map(({ r }) => at(r)); out.waits += rest.length;
      if (used.some(({ c, r }) => r && !c.also && !c.moved && counts.some((f) => f(records.find((x) => at(x) === at(r)))))) bad("전공으로 센 과목을 그대로 썼다고 함", p.name);
      const alone = gradView({ picks, records: swapped(records, new Set([...v.certs.moved, ...rest])), common, sameCourse: same, areas, lectureLang, currentTerm: "2026-2", given }), told = (x) => [...rowsIn(x)].filter(([, r]) => !/외국어/.test(r.name)).map(([k, r]) => [k, r.value.text]);
      if (v.certs.moved.size && !v.plan.some((p) => p.version.requirements.some((r) => r.extra && r.extra.track)) && JSON.stringify([alone.total, alone.credits.majors, alone.credits.ge, alone.credits.general, told(alone)]) !== JSON.stringify([v.total, v.credits.majors, v.credits.ge, v.credits.general, told(v)])) bad("옮긴 셈이 다름", p.name, told(v).filter(([k, x], j) => x !== (told(alone)[j] || [])[1]).slice(0, 3));
      const short = (x) => (x.value.kind === "left" && x.value.unit === "학점" ? x.value.left : 0);
      before.certs.rows.forEach((x, j) => { const y = v.certs.rows[j]; if (short(y) > short(x) && !lack.some((l) => l.name === y.name)) bad("먼저 고른 과정에서 빠지는 것을 말하지 않음", p.name, y.name, x.value.text, y.value.text); });
      const keys = v.certs.rows.flatMap((x) => x.sheet.groups.flatMap((g) => g.codes.map((code) => { const c = g.courses.find((y) => y.code === code); return [code, ...(c.alt_codes || [])].map(same).find((y) => v.fixed.has(y)); })));
      if (keys.some((k) => !k) || new Set(keys).size !== keys.length) bad("수강하지 않은 과목이나 한 과목을 두 번 씀", p.name);
      for (const x of v.certs.rows) { const d = names.get(x.id), laps = x.sheet.groups.flatMap((g) => g.courses).filter((c) => c.also === "major").reduce((s, c) => s + (Number(c.credits) || 3), 0); if (laps) out.overlap += 1; if (laps > 3 || (laps && d.credits < 12)) bad("전공과 너무 많이 겹침", x.name); if (x.value.kind !== "left") { out.full += 1; if (x.progress.have < d.credits) bad("학점이 모자란데 다 채움", x.name); } }
      before = v;
    }
  }
  return out;
}

function best({ best: n, seed, picks: who, entryYear, pool, sums, data, words = false }) {
  const { rnd, pick } = dice(seed), picks = ready(who, { entryYear }), same = buildSameCourse(courseMap, picks.map((p) => p.program)), out = { students: 0, moved: 0, waits: 0, overlap: 0, full: 0, short: 0, put: 0, bad: [] };
  let given = null;
  const see = (records, more) => gradView({ picks, records, common, sameCourse: same, currentTerm: "2026-2", given, ...more }), total = (xs) => xs.reduce((s, x) => s + x.r.credits, 0);
  for (let i = 0; i < n; i++) {
    const records = pool.filter(() => rnd() < 0.75).map((r) => ({ ...r, grade: pick(["A0", "A0", "B0", "C0", "S"]) })), had = new Map(records.map((r) => [r.code, r])), codes = pool.map((r) => [rnd(), r.code]).sort(([a], [b]) => a - b).map(([, x]) => x).slice(0, pick([5, 6, 7])), k = pick([1, 2]);
    const shape = pick([[{}], [{ name: "필수", each: true }, { name: "그 밖의 과목" }], [{ name: "고르기", min_count: 1, max_count: 1 }, { name: "그 밖의 과목" }], [{ name: "학점", min_credits: 6 }, { name: "그 밖의 과목" }], [{ name: "까지", max_credits: 3 }, { name: "그 밖의 과목" }]]);
    const p = { id: "c", no: 1, name: "c", host: "가", first: data.terms[0], credits: pick([9, 12]), ...(rnd() < 0.3 ? { ge: true } : {}), ...(rnd() < 0.4 ? { gpa: { min: 3.2 } } : {}), ...(rnd() < 0.5 ? { su: { max: pick([0, 3]) } } : {}),
      groups: shape.map((g, j) => ({ ...g, courses: (shape.length === 1 ? codes : j ? codes.slice(k) : codes.slice(0, g.min_credits || g.max_credits || g.max_count ? k + 1 : k)).filter((x, m, xs) => xs.indexOf(x) === m && !(j && codes.indexOf(x) < (shape[0].each ? k : k + 1))).map((code) => ({ code, name: code, credits: 3 })) })) };
    if (p.groups.some((g) => !g.courses.length)) continue;
    if (words) given = sayings(picks, records, rnd, 0.25);
    const plain = rowsIn(see(records)), views = new Map(), counts = majorTests(records, picks, { sameCourse: same, rules: common, given }), waits = waiter(records, picks, same, given);
    const claim = (r) => (counts.some((f) => f(r)) ? "major" : r.cls === "교양" ? "ge" : null), lone = (r) => picks.some((x, j) => x.role === "minor" && counts[j](r)), later = new Set(records.filter(waits).map(at));
    const home = (r) => r.cls !== "교양" && picks.some((x) => x.program.depts.includes(r.dept)); // 자기 전공이 연 과목인가. 인정받은 다른 학과 과목은 아니다
    const after = (xs) => { const gone = new Set(xs.filter((x) => x.how === "move" || (x.how === "free" && later.has(at(x.r)))).map((x) => at(x.r))), id = [...gone].sort().join(); if (!views.has(id)) views.set(id, gone.size ? rowsIn(see(swapped(records, gone))) : plain); return [...views.get(id)].map(([key, r]) => [sums.includes(key), over(lackOf(r), lackOf(plain.get(key))), (r.value.left || 0) - (plain.get(key).value.left || 0)]); };
    const mean = (xs) => { const ys = xs.filter((x) => x.r.grade !== "S"); return ys.length ? ys.reduce((s, x) => s + { A0: 4, B0: 3, C0: 2 }[x.r.grade], 0) / ys.length : null; };
    /** 나눔 하나의 값. 어기는 것이 있으면 null */
    const score = (xs) => {
      const inside = (g) => xs.filter((x) => x.g === g), letters = total(xs.filter((x) => x.r.grade === "S")), rows = after(xs), gpa = mean(xs);
      if (p.groups.some((g) => inside(g).length > (g.max_count ?? 99) || total(inside(g)) > (g.max_credits ?? 99)) || (p.su && letters > p.su.max) || total(xs.filter((x) => x.how === "also" && claim(x.r) === "major")) > 3 || rows.some(([sum, worse]) => !sum && worse > 0)) return null;
      const lacks = p.groups.map((g) => (g.each ? g.courses.length - inside(g).length : Math.max(0, (g.min_count || 0) - inside(g).length, ((g.min_credits || 0) - total(inside(g))) / 3))), count = lacks.reduce((s, x) => s + x, 0), left = Math.max(0, p.credits - total(xs), count * 3);
      const moved = xs.filter((x) => x.how === "move"), must = moved.filter((x) => x.r.cls === "전필").length;
      return [left, count, !left && !count && xs.every((x) => home(x.r)) ? 1 : 0, !p.gpa ? 0 : gpa == null ? 1 : gpa >= p.gpa.min ? 0 : 2, rows.reduce((s, [sum, , more]) => s + (sum ? more : 0), 0), must, total(moved)];
    };
    const ways = p.groups.flatMap((g) => g.courses.map((c) => [g, had.get(c.code)])).filter(([, r]) => r).map(([g, r]) => [null, ...(claim(r) === "major" ? [...(p.credits >= 12 && !lone(r) ? ["also"] : []), "move"] : claim(r) === "ge" ? [p.ge ? "also" : "move"] : ["free"])].map((how) => how && { g, r, how }));
    let top = null;
    (function walk(j, xs) { if (j === ways.length) { const s = score(xs); if (s && (!top || over(s, top) < 0)) top = s; } else for (const w of ways[j]) walk(j + 1, w ? [...xs, w] : xs); })(0, []);
    const v = see(records, { certs: { data: { ...data, programs: [p] }, chosen: ["c"] } }), row = v.certs.rows[0], mine = row.sheet.groups.flatMap((g, j) => g.courses.filter((c) => g.codes.includes(c.code)).map((c) => ({ g: p.groups[j], r: had.get(c.code), how: c.also ? "also" : c.moved ? "move" : "free" }))), s = score(mine);
    out.students += 1; out.moved += v.certs.moved.size; out.waits += mine.filter((x) => x.how === "free" && later.has(at(x.r))).length; out.overlap += mine.some((x) => x.how === "also") ? 1 : 0; out.full += row.value.kind === "met" ? 1 : 0; out.put += mine.filter((x) => claim(x.r) === "major" && Object.entries(given || {}).some(([key, on]) => on && key.endsWith(`|${at(x.r)}`))).length; out.short += s && s[4] ? 1 : 0;
    if (!s || over(s, top)) out.bad.push([s, top, p, records.map((r) => `${r.code} ${r.grade}`), given]);
  }
  return out;
}

console.log(JSON.stringify(Object.fromEntries(Object.entries(read(casesPath)).map(([k, q]) => [k, q.random ? random(q) : q.best ? best(q) : one(q)]))));
