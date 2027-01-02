// tests/test_roadmap.py 가 부른다: 로드맵(web/js/requirements.js planRoadmap, update171)을 손으로 만든 요건 줄과 편람으로 돌려 JSON 으로 낸다.
// 사례 1~3 은 가짜 자료, 사례 4 는 레포 자료(동물생명공학전공 가상의 3학년, 2026-1, 2026-2 편람, data/requirements/offers.json)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as R from "../web/js/requirements.js";
import { parseCourses, feasible } from "../web/js/engine.js";
import { past } from "./past.mjs";

const [, , root, part = "0", parts = "1"] = process.argv; // 레포의 모든 과정을 도는 묶음(11-5, 12-12)은 여럿이 나눠 돈다. 9 는 첫 몫, 15 는 둘째 몫, 14 는 끝 몫만 하고, 나머지는 몫마다 똑같다(test_roadmap.py 가 합친다)
const share = (xs) => xs.filter((_, i) => i % Number(parts) === Number(part));
const read = (p) => JSON.parse(readFileSync(join(root, p), "utf8"));
const fits = (cs) => feasible(cs); // 시간 제한이 없는 것으로 본다: countFeasible 은 PC 가 바쁘면 맞는 과목도 안 맞는다고 할 때가 있다(update193)
const out = {};

// 0. 작은 함수: 열린 해 읽기, 격년, 정규 학기 목록, 처음 목표 학기
const offers = R.offerTable({ years: [2021, 2026], courses: {
  A: [3, "111111", "000000", "전필"], B: [3, "000000", "001111", "전필"], C: [2, "111111", "111111", "전필"], D: [4, "000111", "000000", "전필"],
  E: [2, "000000", "111111", "전선"], F: [3, "000000", "111111", "전선"], G: [1, "000000", "111111", "전선"], H: [2, "110000", "000000", "전필"],
  J: [3, "000101", "000000", "전필"], K: [3, "111111", "000000", "전필"], X1: [3, "000000", "111111", "전선"], X2: [3, "000000", "111111", "전선"],
} });
out.offer = [R.offeredIn(offers("A"), 2027, 1), R.offeredIn(offers("A"), 2027, 2), R.offeredIn(offers("H"), 2027, 1),
  R.offeredIn(offers("J"), 2027, 1), R.offeredIn(offers("J"), 2028, 1), offers("B").years, offers("A").cls, offers("nope")];
// 새 해에는 1학기 편람만 먼저 들어온다(update250): years 는 2학기까지 든 해(2026)이고 1학기 비트는 2027 까지. 1학기는 2025~2027, 2학기는 2024~2026 으로 본다
const offersN = R.offerTable({ years: [2021, 2026], terms: ["2021-1", "2021-2", "2026-1", "2026-2", "2026-W", "2027-1"], courses: {
  O: [1, "0001000", "0001000", "전선"], N: [1, "0000001", "0000000", "전선"], G: [1, "0000101", "0000000", "전선"], L: [1, "0000010", "0000000", "전선"],
  P: [1, "0000010", "0000010", "전선"] } });
out.newYear = { spring: ["O", "N", "G"].map((c) => R.offeredIn(offersN(c), 2028, 1)), fall: R.offeredIn(offersN("O"), 2028, 2), odd: R.offeredIn(offersN("G"), 2029, 1), years: offersN.years,
  // 학과가 새 번호로 바꾼 과목(update254): 옛 번호 P 가 지난 학기까지 열렸어도 now 가 있으면 새 번호 N 으로, 새 번호가 아직 안 열렸으면(U) 옛 번호로
  replaced: ["N", "U", null].map((to) => R.planRoadmap([{ program: { id: "p", depts: ["가학과"] }, version: { requirements: [{ id: "core", type: "major_required", courses: [{ code: "P" }] }] }, role: "single",
    rows: [{ id: "core", type: "major_required", kind: "all", state: "remaining", missing: [{ code: "P", name: "옛 이름", credits: 3 }] }] }],
  { from: "2028-1", to: "2028-2", entryYear: 2025, offers: offersN, basis: {}, fits: () => true, cap: 18, earned: 120,
    sameCourse: to && R.buildSameCourse({ rows: [], same: [{ codes: ["P", to] }], now: { P: { code: to, name: "새 이름" } } }, []) }).terms.flatMap((t) => t.courses.map((c) => c.code))),
  // 번호가 2027-1 에 바뀐 과목(L → N)은 요건에 옛 번호가 적혀 있어도 새 번호로 놓는다
  moved: R.planRoadmap([{ program: { id: "p", depts: ["가학과"] }, version: { requirements: [{ id: "core", type: "major_required", courses: [{ code: "L", alt_codes: ["N"] }] }] }, role: "single",
    rows: [{ id: "core", type: "major_required", kind: "all", state: "remaining", missing: [{ code: "L", name: "바뀐 과목", credits: 3 }] }] }],
  { from: "2028-1", to: "2028-2", entryYear: 2025, offers: offersN, basis: {}, fits: () => true, cap: 18, earned: 120 }).terms.map((t) => t.courses.map((c) => c.code)) };
out.terms = [R.regularTerms("2026-2", "2028-1"), R.regularTerms("2026-W", "2027-2"), R.regularTerms("2028-1", "2027-2")];
out.target = [R.defaultRoadmapTarget(2025, "2027-1"), R.defaultRoadmapTarget(2020, "2027-1"), R.defaultRoadmapTarget(null, "2027-1")];
out.targets = [R.roadmapTargets(2025, "2027-1"), R.roadmapTargets(null, "2027-1").length];

// 1. 가짜 과정: 전필 줄(A 1학기만 3학년, B 2학기만, C 둘 다 2학년, D 1학기만 4학년이고 A 가 선이수, H 는 2022 뒤로 안 열림),
//    몇 중 몇 줄(E, F, G 가운데 2과목), 교양 영역(지성의 열쇠 6학점 = 영역 2), 전공 학점 30(전선 X1, X2 로 채움), 남은 줄 하나는 알림
const sec = (id, name, credit, cls, dept, meetings) => [id, name, dept, credit, cls, "학사", [["001", "", "", meetings]]];
const b1 = { courses: [sec("A", "가과목", 3, "전필", "가학과", [[0, 540, 615, "1", ""]]), sec("C", "다과목", 3, "전필", "가학과", [[1, 540, 615, "1", ""]]),
  sec("D", "라과목", 3, "전필", "가학과", [[2, 540, 615, "1", ""]]), sec("K", "카과목", 3, "전필", "가학과", [[0, 540, 615, "1", ""]])] };
const b2 = { courses: [sec("B", "나과목", 3, "전필", "가학과", [[0, 600, 675, "1", ""]]), sec("C", "다과목", 3, "전필", "가학과", [[1, 600, 675, "1", ""]]),
  sec("E", "마과목", 3, "전선", "가학과", [[3, 600, 675, "1", ""]]), sec("F", "바과목", 3, "전선", "가학과", [[4, 600, 675, "1", ""]]),
  sec("G", "사과목", 3, "전선", "가학과", [[2, 600, 675, "1", ""]]), sec("X1", "엑스1", 3, "전선", "가학과", [[0, 780, 855, "1", ""]]),
  sec("X2", "엑스2", 3, "전선", "가학과", [[1, 780, 855, "1", ""]]), sec("Y", "남의과목", 3, "전선", "나학과", [[2, 780, 855, "1", ""]])] };
const basis = { 1: parseCourses(b1), 2: parseCourses(b2) };
const program = { id: "p", depts: ["가학과"], code_prefixes: [] };
const version = { credits: { grad: 130 }, requirements: [{ id: "core", type: "major_required", courses: [] }, { id: "total", type: "other", sum: { of: "major" } },
  { id: "ge-all", type: "ge", sum: { of: "ge" } }] };
const m = (code, credits = 3) => ({ code, name: code, credits });
const rows = [
  { id: "core", type: "major_required", name: "전공필수", state: "remaining", need: { count: 5, credits: 15 }, have: { count: 0, credits: 0 }, missing: ["A", "B", "C", "D", "H"].map((c) => m(c)) },
  { id: "pick", type: "major_elective", name: "선택필수", state: "remaining", need: { count: 2, credits: null }, have: { count: 0, credits: 0 }, missing: ["F", "E", "G"].map((c) => m(c)), short: { unit: "과목", left: 2 } },
  { id: "total", type: "other", name: "전공 학점", state: "remaining", need: { count: null, credits: 30 }, have: { count: 0, credits: 0 }, short: { unit: "학점", left: 30 } },
  { id: "keys", type: "ge", name: "지성의 열쇠", state: "remaining", need: { count: null, credits: 6 }, have: { count: 0, credits: 0 }, short: { unit: "영역", left: 2 }, missing: [] },
  { id: "ge-all", type: "ge", name: "교양 학점", state: "remaining", need: { count: null, credits: 12 }, have: { count: 0, credits: 0 }, short: { unit: "학점", left: 12 } },
  { id: "eng", type: "other", name: "영어 진행 강좌", state: "check", reason: "강의 언어 자료가 없는 조건" },
  { id: "thesis", type: "thesis", name: "졸업논문", state: "remaining", need: { count: 1 }, have: { count: 0 } },
  { id: "done", type: "major_required", name: "끝난 줄", state: "met" },
];
const prereqs = new Map([["D", [{ code: "A", kind: "required" }]]]);
const plan = (o = {}) => R.planRoadmap([{ program, version, role: "single", rows }], { from: "2027-1", to: "2028-2", entryYear: 2025, offers, basis, fits,
  cap: 18, earned: 70, prereqs, ...o });
const brief = (p) => ({ terms: p.terms.map((t) => [t.term, t.grade, t.half, t.credits, t.courses.map((c) => c.code), t.slots.map((s) => `${s.kind}:${s.name}:${s.credits}x${s.count}`)]),
  left: p.left.map((x) => [x.code, x.reason, x.kind]), notes: p.notes.map((x) => [x.row, x.reason]), slotsLeft: p.slotsLeft, target: p.target });
const p1 = plan();
out.basic = brief(p1);
out.tags = Object.fromEntries(p1.terms.flatMap((t) => t.courses).map((c) => [c.code, [c.only, c.biennial, c.timeUnknown, c.after, c.kind, c.cls, c.why.map((w) => w.row)]]));
out.labels = Object.fromEntries(p1.terms.flatMap((t) => t.courses).map((c) => [c.code, [c.label, c.tags]]));
out.leftText = p1.left.map((x) => [x.code, x.reasonText, x.label]);
out.counts = p1.counts;

// 2. 선이수가 남은 학기에 안 들어가면(A 를 넣을 1학기가 목표 학기 안에 하나뿐이고 D 도 1학기만) D 는 'prereq'. 학기 상한이 작으면 'full'
out.prereq = brief(plan({ from: "2027-2", to: "2028-1" }));
out.full = brief(plan({ cap: 3, earned: 120 }));
// 3. 1학기에만 열리는 A 와 K 가 같은 시각이면 한 학기에 같이 못 넣는다: 남은 1학기가 하나면 하나는 'clash'
const rowsK = rows.map((r) => (r.id === "core" ? { ...r, need: { count: 6, credits: 18 }, missing: [...r.missing, m("K")] } : r));
const pk = R.planRoadmap([{ program, version, role: "single", rows: rowsK }], { from: "2027-1", to: "2027-2", entryYear: 2025, offers, basis, fits, cap: 30, earned: 100 });
out.clash = brief(pk);
out.clashText = pk.left.map((x) => [x.code, x.with, x.reasonText]);
// 다른 과정 줄이면 label 에 과정 이름(디자인 179판 ①): 같은 줄을 둘째 과정으로 넘긴다
const other = { id: "q", program: "나학과", depts: ["가학과"], code_prefixes: [] };
const p2 = R.planRoadmap([{ program: { id: "main", program: "주전공", depts: [] }, version: { requirements: [] }, role: "single", rows: [] },
  { program: other, version, role: "double", rows: rows.filter((r) => r.id === "core") }], { from: "2027-1", to: "2028-2", entryYear: 2025, offers, basis, fits, cap: 18, earned: 120, prereqs });
out.otherLabel = p2.terms.flatMap((t) => t.courses).map((c) => [c.code, c.label, c.tags]);
// 들은 과목은 다시 넣지 않는다(taken), 상한 밖 과목은 학점을 세지 않는다(exempt)
out.taken = brief(plan({ taken: ["A", "C"], exempt: ["B"] }));

// 3-1. 이수표준형태(tracks): C 가 2학년 2학기 칸이면 2학기에(학년이 지났으면 그 학기 칸만 맞는 첫 학기). 번호가 이어지는 과목은 앞 번호 다음 학기 뒤로
out.track = brief(plan({ tracks: { p: { C: ["2-2"], X2: ["3-2"] } } }));
const S = { courses: [sec("S1", "유기화학 1", 3, "전필", "가학과", [[0, 540, 615, "1", ""]]), sec("S2", "유기화학 2", 3, "전필", "가학과", [[1, 540, 615, "1", ""]])] };
const offersS = R.offerTable({ years: [2021, 2026], courses: { S1: [2, "111111", "111111", "전필"], S2: [2, "111111", "111111", "전필"] } });
const rowsS = [{ id: "core", type: "major_required", name: "전공필수", state: "remaining", need: { count: 2, credits: 6 }, have: { count: 0, credits: 0 }, missing: [m("S2"), m("S1")] }];
const planS = (o) => brief(R.planRoadmap([{ program, version, role: "single", rows: rowsS }], { from: "2027-1", to: "2027-2", entryYear: 2025, offers: offersS,
  basis: { 1: parseCourses(S), 2: parseCourses(S) }, fits, cap: 18, earned: 124, ...o }));
out.series = [planS({}), planS({ taken: ["S1"] }), planS({ to: "2027-1" })];

// 3-2. 디자인 180판: 격년과 시간 미정 태그, 이미 나온 학기 편람(actual)
const offersB = R.offerTable({ years: [2021, 2026], courses: { J: [3, "000101", "000000", "전필"], N: [3, "111111", "000000", "전필"], C: [2, "111111", "111111", "전필"] } });
const rowsB = [{ id: "core", type: "major_required", name: "전공필수", state: "remaining", need: { count: 3, credits: 9 }, have: { count: 0, credits: 0 }, missing: [m("J"), m("N"), m("C")] }];
const planB = (o) => R.planRoadmap([{ program, version, role: "single", rows: rowsB }], { from: "2027-1", to: "2028-2", entryYear: 2025, offers: offersB,
  basis: { 1: parseCourses(b1), 2: parseCourses(b2) }, fits, cap: 18, earned: 121, ...o });
const pb = planB({});
out.tags180 = Object.fromEntries(pb.terms.flatMap((t) => t.courses.map((c) => [c.code, [t.term, c.tags, c.biennial, c.timeUnknown]])));
// 2027-1 편람이 이미 나왔고 거기 C 만 있으면 N 은 2027-1 에 못 넣고(다음 1학기로), 시간도 그 편람으로 본다
const book = parseCourses({ courses: [sec("C", "다과목", 3, "전필", "가학과", [[3, 540, 615, "1", ""]])] });
const pa = planB({ actual: { "2027-1": book } });
out.actual = Object.fromEntries(pa.terms.flatMap((t) => t.courses.map((c) => [c.code, [t.term, c.timeUnknown]])));
out.slotsLeft = [plan().slotsLeft, plan({ cap: 3, earned: 120 }).slotsLeft];

// 3-3. 과목도 학기 목표 학점으로 고르게(update172, 프론트엔드 12/3 ④ '목표를 늦추면 과목은 앞 장에 몰리고'): 1학년 과목 넷(두 학기 다 열림)이 첫 학기에 몰리지 않는다.
// 목표 학점 = 넣을 것 모두 ÷ 학기 수. 권장 학기에는 2학점까지 더(update187), 목표 안에 자리가 없으면 상한 안에서
const P = { courses: ["P1", "P2", "P3", "P4"].map((id, k) => sec(id, `피과목${"가나다라"[k]}`, 3, "전필", "가학과", [[k, 540, 615, "1", ""]])) };
const offersP = R.offerTable({ years: [2021, 2026], courses: Object.fromEntries(["P1", "P2", "P3", "P4"].map((id) => [id, [1, "111111", "111111", "전필"]])) });
const rowsP = [{ id: "core", type: "major_required", name: "전공필수", state: "remaining", need: { count: 4, credits: 12 }, have: { count: 0, credits: 0 }, missing: ["P1", "P2", "P3", "P4"].map((c) => m(c)) }];
const planP = (to, total) => R.planRoadmap([{ program, version, role: "single", rows: rowsP }], { from: "2027-1", to, entryYear: 2025, offers: offersP,
  basis: { 1: parseCourses(P), 2: parseCourses(P) }, fits, cap: 18, earned: 0, total });
out.spread = [planP("2028-2", 12), planP("2027-2", 12), planP("2028-2", 32)].map((p) => [p.target, p.terms.map((t) => t.courses.map((c) => c.code).join("+")),
  p.terms.map((t) => t.credits)]);

// 4. 레포 자료: 동물생명공학전공 가상의 25학번이 2학년까지 들었다(교양 몇 과목, 전필 여섯). 2027-1 부터 4학년 2학기까지
const W = (p) => join("web", "data", p);
const courseMap = read(W("requirements/course_map.json"));
let geAreas = null;
try { geAreas = read(W("requirements/ge_areas.json")); } catch { geAreas = null; }
const ab = read(W("requirements/programs/animal-biotech.json"));
const same = R.buildSameCourse(courseMap, [ab]);
const recs = [["F11.101", "2025-1", 2, "교양"], ["F35.103", "2025-1", 3, "교양"], ["F35.103L", "2025-1", 1, "교양"], ["F34.103", "2025-1", 3, "교양"],
  ["F34.103L", "2025-1", 1, "교양"], ["F31.111", "2025-1", 3, "교양"], ["F31.112", "2025-2", 3, "교양"], ["519.002", "2026-1", 3, "전필"],
  ["M1702.001000", "2026-1", 3, "전필"], ["500.301A", "2026-1", 3, "전필"], ["5252.201A", "2026-1", 3, "전필"], ["M1702.001100", "2026-2", 3, "전필"],
  ["5252.202A", "2026-2", 3, "전필"]].map(([code, term, credits, cls]) => ({ code, term, credits, grade: "A0", name: code, cls }));
const t = R.tidyRecords(recs, same);
const { version: abv } = R.pickVersion(ab, 2025);
const abRows = R.evaluateProgram(ab, abv, t.courses, { role: "single", sameCourse: same, areas: geAreas, entryYear: 2025 });
const real = R.planRoadmap([{ program: ab, version: abv, role: "single", rows: abRows }], {
  from: "2027-1", to: R.defaultRoadmapTarget(2025, "2027-1"), entryYear: 2025, offers: R.offerTable(past(read(join("data", "requirements", "offers.json")))),
  basis: { 1: parseCourses(read(W("semesters/2026-1.json"))), 2: parseCourses(read(W("semesters/2026-2.json"))) }, fits, cap: 18,
  earned: R.creditSummary(t.courses, [{ program: ab, version: abv, role: "single" }], { sameCourse: same }).total, taken: t.courses.map((c) => c.code), sameCourse: same });
out.real = { terms: real.terms.map((x) => [x.term, x.half, x.credits, x.courses.map((c) => c.code)]), left: real.left.map((x) => [x.code, x.reason]),
  slots: real.terms.reduce((s, x) => s + x.slots.length, 0), slotsLeft: real.slotsLeft };
// 5. 영어(update172): 2025학번 동물생명공학전공 외국어 줄, New TEPS 200(기초영어 구간)은 기초영어 다음 학기 뒤에 대학영어 1, 270 은 대학영어 1 만
const engPlan = (score, took) => {
  const tt = R.tidyRecords(took.map(([code, term]) => ({ code, term, credits: 3, grade: "A0", name: code, cls: "교양" })), same);
  const band = R.tepsBand(score, "new", 2025);
  const rs = R.evaluateProgram(ab, abv, tt.courses, { role: "single", sameCourse: same, areas: geAreas, entryYear: 2025, teps: band });
  const pl = R.planRoadmap([{ program: ab, version: abv, role: "single", rows: rs }], { from: "2026-1", to: "2028-2", entryYear: 2025,
    offers: R.offerTable(past(read(join("data", "requirements", "offers.json")))), basis: { 1: parseCourses(read(W("semesters/2026-1.json"))), 2: parseCourses(read(W("semesters/2026-2.json"))) },
    fits, cap: 18, earned: 0, taken: tt.courses.map((c) => c.code), sameCourse: same });
  const row = rs.find((r) => (r.groups || []).some((g) => g.english));
  return { courses: pl.terms.flatMap((t) => t.courses.filter((c) => c.why.some((w) => w.row === row.id)).map((c) => [t.term, c.code])),
    slots: pl.terms.flatMap((t) => t.slots.filter((x) => x.row === row.id).map((x) => x.count)).reduce((a, b) => a + b, 0) };
};
out.engPlan = [engPlan(200, []), engPlan(270, []), engPlan(270, [["F21.101", "2025-1"]]), engPlan(270, [["F21.202", "2025-1"]])];
// 6. 영어 수강부적격(update172, 사용자 12/3 'TEPS 270 에 대학영어 2 만 들었는데 충족'): 줄 상태, 분야 값, 수강부적격 과목과 까닭
const engEval = (score, took) => {
  const tt = R.tidyRecords(took.map(([code, term]) => ({ code, term, credits: 3, grade: "A0", name: code, cls: "교양" })), same);
  const rs = R.evaluateProgram(ab, abv, tt.courses, { role: "single", sameCourse: same, areas: geAreas, entryYear: 2025, teps: R.tepsBand(score, "new", 2025) });
  const row = rs.find((r) => (r.groups || []).some((g) => g.english));
  const eg = row.groups.find((g) => g.english);
  return [row.state, eg.value.text, (eg.ineligible || []).map((x) => `${x.code}:${x.why}`), eg.courses.filter((c) => c.ineligible).map((c) => `${c.code}:${c.ineligible}`),
    row.groups.find((g) => !g.english).value.text];
};
out.engEval = {
  only2: engEval(270, [["F21.202", "2025-1"]]), order: engEval(270, [["F21.101", "2025-1"], ["F21.202", "2025-2"]]),
  same: engEval(270, [["F21.101", "2025-1"], ["F21.202", "2025-1"]]), direct2: engEval(400, [["F21.202", "2025-1"]]),
  basicFirst: engEval(200, [["F21.101", "2025-1"]]), basicThen: engEval(200, [["F21.100", "2025-1"], ["F21.101", "2025-2"]]),
  lower: engEval(500, [["F21.101", "2025-1"]]), noTerm: engEval(270, [["F21.202", null]]),
};
const got = new Map([["F21.101", { code: "F21.101", term: "2025-2" }], ["F21.201", { code: "F21.201", term: "2025-2" }], ["F21.301", { code: "F21.301", term: "2026-1" }],
  ["F21.302", { code: "F21.302", term: "2026-1" }]]);
out.inel = [...R.englishIneligible(got, 1).entries()].map(([k, v]) => [k, v.why]); // 대학영어 1, 2 같은 학기: 대학영어 2 만. 고급영어 둘(같은 단계)은 대학영어 2 를 제대로 이수 못 해 둘 다 order
// 6-1. gradView 의 plan(update172, 프론트엔드 12/3 ①): 시트와 같은 셈(체크한 교양 과목은 교양으로)의 줄과 taken 을 planRoadmap 에 그대로 넘긴다
const recsV = [...recs, { code: "V30.101", term: "2026-1", credits: 3, grade: "A0", name: "V30.101", checked: true }];
const gv = R.gradView({ picks: [{ program: ab, version: abv, role: "single", entryYear: 2025, title: "동물생명공학전공" }], records: recsV, sameCourse: same, areas: geAreas });
const tv = R.tidyRecords(recsV, same);
const direct = R.evaluateProgram(ab, abv, tv.courses, { role: "single", sameCourse: same, areas: geAreas, entryYear: 2025 });
const geHave = (rows) => { const r = rows.find((x) => x.id === "ge-cals-natural"); return r && r.have ? r.have.credits : null; };
const pv = R.planRoadmap(gv.plan, { from: "2027-1", to: "2028-2", entryYear: 2025, offers: R.offerTable(past(read(join("data", "requirements", "offers.json")))),
  basis: { 1: parseCourses(read(W("semesters/2026-1.json"))), 2: parseCourses(read(W("semesters/2026-2.json"))) }, fits, cap: 18, earned: gv.total, taken: gv.taken, sameCourse: same });
out.viewPlan = { n: gv.plan.length, program: gv.plan[0].program.id, role: gv.plan[0].role, same: gv.plan[0].rows.map((r) => r.id).join() === direct.map((r) => r.id).join(),
  geView: geHave(gv.plan[0].rows), geDirect: geHave(direct), taken: gv.taken.includes("V30.101"), placed: pv.counts.placed > 0 };

// 7. 출처 줄(법무 12/3, update172): 고른 과정에 이수표준형태가 있으면 두 줄, 없으면 편람 줄만. tracks.json 그대로 넘겨도 programs 와 같다
const tracksFile = read(join("data", "requirements", "tracks.json"));
const realWith = (tracks) => R.planRoadmap([{ program: ab, version: abv, role: "single", rows: abRows }], {
  from: "2027-1", to: R.defaultRoadmapTarget(2025, "2027-1"), entryYear: 2025, offers: R.offerTable(past(read(join("data", "requirements", "offers.json")))),
  basis: { 1: parseCourses(read(W("semesters/2026-1.json"))), 2: parseCourses(read(W("semesters/2026-2.json"))) }, fits, cap: 18,
  earned: R.creditSummary(t.courses, [{ program: ab, version: abv, role: "single" }], { sameCourse: same }).total, taken: t.courses.map((c) => c.code), sameCourse: same, tracks });
const wf = realWith(tracksFile), wn = realWith({ ...tracksFile, prereqs: [] }), wp = realWith(tracksFile.programs), wo = realWith({ other: { A: ["1-1"] } });
out.sources = { file: wf.sources.map((x) => x.text), sameTerms: JSON.stringify(wn.terms) === JSON.stringify(wp.terms), programs: wp.sources.map((x) => x.key),
  none: real.sources.map((x) => x.key), otherProgram: wo.sources.map((x) => x.key), empty: R.roadmapSources(null, {}),
  bare: R.roadmapSources({ years: [2022, 2027] }, { p: { A: ["1-1"] } }).map((x) => x.text) };
// 8. update175(사용자 12/3 '졸업 목표는 최대 학년까지로 해줘. 6학년으로 제한하지 말고', '목표까지 졸업 못하면 졸업 못한다는 것도 알려줘야 해', '계절학기도 넣어줘야 함')
// 8-1. 학기 목록(계절학기), 목표(재학연한), 학년(넣은 학년으로), 학기 이름
out.u175 = {
  terms: [R.roadmapTerms("2027-1", "2028-1", { seasonal: true }), R.roadmapTerms("2027-2", "2028-1", { seasonal: true, now: "2027-1" }),
    R.roadmapTerms("2027-1", "2027-2", { seasonal: true, now: "2026-W" }), R.roadmapTerms("2027-1", "2027-2"), R.roadmapTerms("2028-1", "2027-2", { seasonal: true })],
  targets: [R.roadmapTargets(2025, "2027-1").slice(-1)[0], R.roadmapTargets(2025, "2027-1", { extend: true }).slice(-1)[0],
    R.roadmapTargets(2020, "2027-1", { grade: 3, gradeYear: 2026 }).slice(-1)[0], R.roadmapTargets(2020, "2027-1", { grade: 3, gradeYear: 2026, extend: true, years: 8 }).slice(-1)[0],
    R.roadmapTargets(2016, "2027-1").length, R.roadmapTargets(null, "2027-1").slice(-1)[0]],
  dflt: [R.defaultRoadmapTarget(2020, "2027-1", { grade: 3, gradeYear: 2026 }), R.defaultRoadmapTarget(2020, "2027-1", { grade: 5, gradeYear: 2026 }), R.defaultRoadmapTarget(2025, "2027-1", { grade: null })],
  names: [R.roadmapTermName("2027-1", { entryYear: 2025 }), R.roadmapTermName("2027-S", { entryYear: 2025 }), R.roadmapTermName("2027-W", { gradeAt: { year: 2026, grade: 2 } }),
    R.roadmapTermName("2027-1", { entryYear: 2020, gradeAt: { year: 2026, grade: 2 } }), R.roadmapTermName("2027-1", {}), R.roadmapTermName("2027-1", { entryYear: 2030 })],
};
// 8-2. 계절학기 편람 비트와 열림
const offersQ = R.offerTable({ years: [2021, 2026], courses: {
  ...Object.fromEntries(["Q1", "Q2", "Q3", "Q4", "Q5", "Q6"].map((id) => [id, [2, "111111", "111111", "전필", "111111", "111111"]])),
  SO: [2, "000000", "000000", "전필", "001111", "000000"], R1: [2, "111111", "111111", "전필"] } });
out.u175.offer = [offersQ("SO").years, R.offeredIn(offersQ("SO"), 2027, "S"), R.offeredIn(offersQ("SO"), 2027, "W"), offersQ("R1").years.S, R.offeredIn(offersQ("R1"), 2027, "S")];
// 8-3. 계절학기는 넘칠 때만: 학기당 6학점, 정규 두 학기(12학점)에 21학점. SO 는 여름에만 열린다. 여름 편람에서 Q6 은 SO 와 시간이 겹쳐 겨울로
// 이름 끝에 숫자가 있으면 번호가 이어지는 과목(앞 번호 다음 학기 뒤로)이 되니 글자로
const QN = { Q1: "큐가", Q2: "큐나", Q3: "큐다", Q4: "큐라", Q5: "큐마", Q6: "큐바", SO: "여름과목" };
const secQ = (id, day) => sec(id, QN[id], 3, "전필", "가학과", [[day, 540, 615, "1", ""]]);
const bookQ = { courses: ["Q1", "Q2", "Q3", "Q4", "Q5", "Q6"].map((id, k) => secQ(id, k % 5)) };
const bookS = { courses: [secQ("SO", 0), secQ("Q5", 1), secQ("Q6", 0)] };
const rowQ = (codes) => [{ id: "core", type: "major_required", name: "전공필수", state: "remaining", need: { count: codes.length, credits: codes.length * 3 }, have: { count: 0, credits: 0 },
  missing: codes.map((c) => m(c)) }];
const planQ = (codes, o = {}) => R.planRoadmap([{ program, version, role: "single", rows: rowQ(codes) }], { from: "2027-1", to: "2027-2", entryYear: 2025, offers: offersQ,
  basis: { 1: parseCourses(bookQ), 2: parseCourses(bookQ), S: parseCourses(bookS) }, fits, cap: 6, earned: 130 - codes.length * 3, ...o });
const briefQ = (p) => ({ terms: p.terms.map((t) => [t.term, t.half, Boolean(t.seasonal), t.credits, t.courses.map((c) => c.code).sort(), t.courses.filter((c) => c.timeUnknown).map((c) => c.code)]),
  left: p.left.map((x) => [x.code, x.reason]), ok: p.ok, short: p.short });
const all7 = ["Q1", "Q2", "Q3", "Q4", "Q5", "Q6", "SO"];
out.u175.season = [briefQ(planQ(all7, { seasonal: true })), briefQ(planQ(all7)), briefQ(planQ(["Q1", "Q2", "Q3", "Q4"], { seasonal: true }))];
// 넘치는 자리도 계절학기로(일반선택 자리: 졸업 학점까지 12학점 남았는데 정규 두 학기 6학점씩에 과목이 다 찼으면)
out.u175.slots = briefQ(planQ(["Q1", "Q2", "Q3", "Q4"], { seasonal: true, earned: 106 }));
out.u175.slotsTerms = planQ(["Q1", "Q2", "Q3", "Q4"], { seasonal: true, earned: 106 }).terms.map((t) => [t.term, t.slots.map((x) => `${x.kind}:${x.credits}x${x.count}`)]);
// 8-4. 가장 이른 목표: 계절학기 없이 6과목(18학점)을 학기당 6학점이면 정규 세 학기(2028-1). 여름에만 열리는 SO 는 계절학기를 안 쓰면 언제까지 늦춰도 못 넣는다(null)
const targetsQ = R.roadmapTargets(2025, "2027-1");
let runs = 0;
const countingFits = (cs) => { runs++; return fits(cs); };
const optsQ = (codes, o = {}) => ({ from: "2027-1", to: "2027-2", entryYear: 2025, offers: offersQ, basis: { 1: parseCourses(bookQ), 2: parseCourses(bookQ), S: parseCourses(bookS) },
  fits: countingFits, cap: 6, earned: 130 - codes.length * 3, ...o });
const pick6 = [{ program, version, role: "single", rows: rowQ(["Q1", "Q2", "Q3", "Q4", "Q5", "Q6"]) }];
const e6 = R.earliestRoadmapTarget(pick6, optsQ(["Q1", "Q2", "Q3", "Q4", "Q5", "Q6"]), targetsQ);
const eSO = R.earliestRoadmapTarget([{ program, version, role: "single", rows: rowQ(all7) }], optsQ(all7), targetsQ);
const eLast = R.earliestRoadmapTarget(pick6, optsQ(["Q1", "Q2", "Q3", "Q4", "Q5", "Q6"], { to: targetsQ[targetsQ.length - 1] }), targetsQ);
// 둘로 나눠 찾은 것이 하나씩 늦춰 본 것과 같은지
const linear = targetsQ.find((t) => R.planRoadmap(pick6, { ...optsQ(["Q1", "Q2", "Q3", "Q4", "Q5", "Q6"]), to: t }).ok);
out.u175.earliest = { six: e6 && [e6.to, e6.plan.ok, e6.plan.terms.length], so: eSO, last: eLast, linear, runs: runs > 0 };
// 8-5. 넣은 학년(gradeAt): 2020학번이 2026년에 2학년이면 2027-1 은 3학년(학번으로는 8학년). 권장 학년도 그 학년으로 맞춘다
const pg = (o) => R.planRoadmap([{ program, version, role: "single", rows }], { from: "2027-1", to: "2028-2", entryYear: 2020, offers, basis, fits, cap: 18, earned: 70, prereqs, ...o });
out.u175.gradeAt = [pg({ gradeAt: { year: 2026, grade: 2 } }).terms.map((t) => [t.term, t.grade, t.nth]), pg({}).terms.map((t) => [t.term, t.grade])];
// 8-6. 레포 자료(사례 4 의 가상의 25학번)에 계절학기를 켜면: 계절학기는 9학점 안, 정규 학기로 다 넣으면 계절학기는 없다
const realOpts = (o) => ({ from: "2027-1", to: R.defaultRoadmapTarget(2025, "2027-1"), entryYear: 2025, offers: R.offerTable(past(read(join("data", "requirements", "offers.json")))),
  basis: { 1: parseCourses(read(W("semesters/2026-1.json"))), 2: parseCourses(read(W("semesters/2026-2.json"))), S: parseCourses(read(W("semesters/2026-S.json"))),
    W: parseCourses(read(W("semesters/2025-W.json"))) }, fits, cap: 18,
  earned: R.creditSummary(t.courses, [{ program: ab, version: abv, role: "single" }], { sameCourse: same }).total, taken: t.courses.map((c) => c.code), sameCourse: same, ...o });
const realS = R.planRoadmap([{ program: ab, version: abv, role: "single", rows: abRows }], realOpts({ seasonal: true, now: "2026-W" }));
const realOff = R.planRoadmap([{ program: ab, version: abv, role: "single", rows: abRows }], realOpts({}));
const realLate = R.planRoadmap([{ program: ab, version: abv, role: "single", rows: abRows }], realOpts({ seasonal: true, now: "2026-W", to: "2030-2" }));
out.u175.real = { off: [realOff.ok, realOff.short], on: [realS.ok, realS.short, realS.terms.filter((x) => x.seasonal).map((x) => [x.term, x.credits])],
  regularSame: JSON.stringify(realS.terms.filter((x) => !x.seasonal).map((x) => x.term)) === JSON.stringify(realOff.terms.map((x) => x.term)),
  late: [realLate.ok, realLate.terms.filter((x) => x.seasonal).length] };
// 8-7. 외국어 진행 강좌(사용자 12/3 '이건 수강하는 과목 중에 외국어 강좌가 있으면 채워지는 건데 왜 확인을 못하냐. 이것도 되게 해줘'): 강의 언어(lecture_lang)로
// 넣은 과목의 외국어 분반을 고른다. 전공 조건부터(A 는 전필), 그다음 아무 과목(X1 은 전선), 모자라면 일반선택 자리를 그 줄의 자리로
const fl = (left, majorLeft, lang = "any") => ({ id: "fl", type: "other", name: "외국어 진행 강좌", state: "remaining", short: { unit: "과목", left },
  foreignLeft: { left, unit: "과목", majorLeft, majorUnit: "과목", lang, exclude: ["카과목"] } });
const versionF = { ...version, requirements: [...version.requirements, { id: "fl", type: "other", foreign: { lang: "any", min_count: 3, major_count: 1 } }] };
const planF = (row, lectureLang, o = {}) => R.planRoadmap([{ program, version: versionF, role: "single", rows: [...rows, row] }], { from: "2027-1", to: "2028-2", entryYear: 2025,
  offers, basis, fits, cap: 18, earned: 70, prereqs, lectureLang, ...o });
const LLF = { terms: { "2026-1": { A: "001", K: "001" }, "2026-2": { X1: "001", Y: "001" } } };
const briefF = (p) => ({ marked: p.terms.flatMap((t) => t.courses.filter((c) => c.foreign).map((c) => [t.term, c.code, c.tags.filter((x) => /진행/.test(x)), c.foreign.secs, c.kind])),
  slots: p.terms.flatMap((t) => t.slots.filter((x) => x.foreign).map((x) => [t.term, x.name, x.foreign, x.count, x.credits])), foreignLeft: p.foreignLeft,
  noted: p.notes.some((n) => n.row === "fl"), credits: p.terms.map((t) => t.credits) });
out.u175.foreign = {
  two: briefF(planF(fl(2, 1), LLF)), // A(전공)와 X1
  eng: briefF(planF(fl(2, 1, "영어"), { terms: { "2026-1": { A: "001:중국어" }, "2026-2": { X1: "001" } } })), // 영어만: A 는 중국어라 안 되고 전공 과목이 없다
  free: briefF(planF(fl(3, 0), { terms: {} })), // 외국어 분반이 있는 과목이 없으면 일반선택 자리 셋을 그 줄의 자리로
  none: briefF(planF(fl(2, 1), null)), // 강의 언어 자료가 없으면 지금처럼 따로 확인할 요건
  majorMiss: briefF(planF(fl(2, 1), { terms: {} })), // 전공 과목으로 채울 수 없으면 그 한 과목은 남겨 두고(일반선택 자리 하나만) 따로 확인할 요건에도
  base: plan().terms.map((t) => t.credits),
};
// 레포 자료: 동물생명공학전공 25학번(사례 4)의 외국어진행강좌 줄(3과목, 전공 1과목)은 evaluateProgram 이 남은 값(foreignLeft)을 주고, 로드맵이 강의 언어로 채운다
{
  const lectureLang = past(read(join("data", "requirements", "lecture_lang.json")));
  const rowsL = R.evaluateProgram(ab, abv, t.courses, { role: "single", sameCourse: same, areas: geAreas, entryYear: 2025, lectureLang });
  const frow = rowsL.find((r) => r.id === "cals-foreign-lang-lectures");
  const pl = R.planRoadmap([{ program: ab, version: abv, role: "single", rows: rowsL }], realOpts({ seasonal: true, now: "2026-W", lectureLang }));
  out.u175.realForeign = { left: frow.foreignLeft, foreignLeft: pl.foreignLeft, noted: pl.notes.some((n) => n.row === frow.id),
    marked: pl.terms.flatMap((x) => x.courses.filter((c) => c.foreign).map((c) => c.code)).length + pl.terms.flatMap((x) => x.slots.filter((y) => y.foreign)).reduce((n, y) => n + y.count, 0),
    major: pl.terms.flatMap((x) => x.courses.filter((c) => c.foreign && c.kind !== "foreign" && c.cls !== "교양").map((c) => c.code)) };
}
// 8-8. update177(프론트엔드 12/3 ① 'why.find is not a function'): 외국어 분반 과목을 새로 넣는 두 길. 전공 조건은 그 과정 전공 과목(M9, 전공 자리를 바꿈, kind foreign),
// 남은 수는 고를 목록이 있는 교양 자리(GA, GB 가운데 GB 가 외국어 분반, kind choice). 넣은 과목에는 '외국어 진행'과 고른 분반
{
  const secF = (id, name, cls, dept, secs) => [id, name, dept, 3, cls, "학사", secs.map(([no, day]) => [no, "", "", [[day, 540, 615, "1", ""]]])];
  const bF1 = { courses: [secF("A", "가과목", "전필", "가학과", [["001", 0]]), secF("GA", "교양가", "교양", "교양학과", [["001", 1]]), secF("GB", "교양나", "교양", "교양학과", [["001", 2], ["002", 3]])] };
  const bF2 = { courses: [secF("M9", "엠구", "전선", "가학과", [["001", 4], ["002", 0]])] };
  const offersF = R.offerTable({ years: [2021, 2026], courses: { A: [3, "111111", "000000", "전필"], GA: [1, "111111", "111111", "교양"], GB: [1, "111111", "111111", "교양"], M9: [3, "000000", "111111", "전선"] } });
  const versionG = { credits: { grad: 130 }, requirements: [{ id: "core", type: "major_required", courses: [] }, { id: "total", type: "other", sum: { of: "major" } },
    { id: "geopt", type: "ge" }, { id: "fl", type: "other", foreign: { lang: "any", min_count: 2, major_count: 1 } }] };
  const rowsG = [
    { id: "core", type: "major_required", name: "전공필수", state: "remaining", need: { count: 1, credits: 3 }, have: { count: 0, credits: 0 }, missing: [m("A")] },
    { id: "total", type: "other", name: "전공 학점", state: "remaining", need: { count: null, credits: 9 }, have: { count: 0, credits: 0 }, short: { unit: "학점", left: 9 } },
    { id: "geopt", type: "ge", name: "고르는 교양", state: "remaining", need: { count: 1, credits: 3 }, have: { count: 0, credits: 0 }, missing: [m("GA"), m("GB")], short: { unit: "과목", left: 1 } },
    { id: "fl", type: "other", name: "외국어 진행 강좌", state: "remaining", short: { unit: "과목", left: 2 }, foreignLeft: { left: 2, unit: "과목", majorLeft: 1, majorUnit: "과목", lang: "any", exclude: [] } },
  ];
  const LLG = { terms: { "2026-1": { GB: "002" }, "2026-2": { M9: "002" } } };
  const pg2 = R.planRoadmap([{ program, version: versionG, role: "single", rows: rowsG }], { from: "2027-1", to: "2027-2", entryYear: 2025, offers: offersF,
    basis: { 1: parseCourses(bF1), 2: parseCourses(bF2) }, fits, cap: 18, earned: 115, lectureLang: LLG });
  out.u177 = {
    added: pg2.terms.flatMap((t) => t.courses.filter((c) => c.foreign).map((c) => [t.term, c.code, c.kind, c.foreign.secs, c.tags.filter((x) => /진행/.test(x)), c.why.map((w) => w.row)])),
    foreignLeft: pg2.foreignLeft, noted: pg2.notes.some((n) => n.row === "fl"), ok: pg2.ok,
    geSlots: pg2.terms.flatMap((t) => t.slots.filter((x) => x.row === "geopt").map((x) => x.count)),
  };
  // 전공 학점 줄이 없으면 M9 는 넣은 과목이 아니라서 새로 넣는다(2학기 일반선택 자리를 바꿈, kind foreign)
  const pg3 = R.planRoadmap([{ program, version: versionG, role: "single", rows: rowsG.filter((r) => r.id !== "total") }], { from: "2027-1", to: "2027-2", entryYear: 2025,
    offers: offersF, basis: { 1: parseCourses(bF1), 2: parseCourses(bF2) }, fits, cap: 18, earned: 115, lectureLang: LLG });
  out.u177.newMajor = { added: pg3.terms.flatMap((t) => t.courses.filter((c) => c.kind === "foreign").map((c) => [t.term, c.code, c.foreign.secs, c.label])),
    credits: pg3.terms.map((t) => t.credits), free: pg3.terms.map((t) => t.slots.filter((x) => x.kind === "free").reduce((n, x) => n + x.credits, 0)), ok: pg3.ok };
    // 첫 학기 앞 계절학기(프론트엔드 12/3 ②): 지금이 2026-2 이고 12/3 이면 2026-W 수강신청(10/27~11/3)이 끝나 빼고, 10/1 이면 넣는다. 학기 자료가 없으면 그 해 보통 끝나는 날
  const cal = read(join("data", "calendar", "terms.json"));
  out.u177.season = [R.roadmapTerms("2027-1", "2027-1", { seasonal: true, now: "2026-2", today: "2026-12-03", calendar: cal }),
    R.roadmapTerms("2027-1", "2027-1", { seasonal: true, now: "2026-2", today: "2026-10-01", calendar: cal }),
    R.roadmapTerms("2027-2", "2027-2", { seasonal: true, now: "2027-1", today: "2027-05-20" }), R.roadmapTerms("2027-2", "2027-2", { seasonal: true, now: "2027-1", today: "2027-05-13" }),
    [R.seasonOpen("2026-W", "2026-11-03", cal), R.seasonOpen("2026-W", "2026-11-04", cal), R.seasonOpen("2025-W", "2025-11-04", cal), R.seasonOpen("2027-1", "2026-01-01")]];
}
// 9. update178(사용자 12/14 '시작', 자료 조사 12/14): 학과 안내의 권장 학기와 선이수(tracks.json 의 more, prereqs), 몇 중 몇 줄, 일반선택이 되는 줄, 번호가 바뀐 과목
if (part === "0") {
  const u = (out.u178 = {});
  const chart = { source: "책자", programs: { p: { P1: ["4-2"] } }, more: [{ source: "가학과 홈페이지", programs: { p: { P1: ["4-1"] } } }], prereqs: [
    { source: "가학과 홈페이지", programs: { p: { D: [{ code: "A", kind: "recommended" }], F: [{ code: "E", kind: "required", from: "2028-1" }] } } },
    { source: "나학과 홈페이지", programs: { q: { D: [{ code: "A0", kind: "required" }, { code: "C", kind: "recommended" }] } } }] };
  // 9-1. 고른 과정의 화살표만. 같은 화살표가 둘이면 필수 쪽이고, 번호는 같은 과목으로 맞춘다
  const links = (pids, as) => Object.fromEntries([...R.trackPrereqs(chart, pids, as)].map(([k, v]) => [k, v.map((x) => [x.code, x.kind, x.from || null].filter(Boolean).join(" "))]));
  u.links = [links(["p"]), links(["p", "q"], (c) => (c === "A0" ? "A" : c)), links(["z"]), R.trackPrereqs(null, ["p"]).size];
  // 9-2. 출처 줄: 권장 학기와 선이수가 같은 문서면 한 줄, 고른 과정 것만
  const src = (pids) => R.roadmapSources(null, chart, pids).map((x) => x.text);
  u.sources = [src(null), src(["p"]), src(["q"]), src(["z"])];
  // 9-3. P1 의 앞 과목이 P2: 필수는 한 학기에 같이 못 넣고, 권장은 되도록 앞에, from 이 있으면 그 학기부터 필수. 화살표(after)는 앞 학기에 놓였거나 이미 들은 과목만
  const two = [{ ...rowsP[0], need: { count: 2, credits: 6 }, missing: [m("P1"), m("P2")] }];
  const pair = (link, o = {}) => {
    const p = R.planRoadmap([{ program, version, role: "single", rows: two }], { from: "2027-1", to: "2027-2", entryYear: 2025, offers: offersP,
      basis: { 1: parseCourses(P), 2: parseCourses(P) }, fits, cap: 18, earned: 124, tracks: { programs: {}, prereqs: [{ source: "가", programs: { p: { P1: link } } }] }, ...o });
    return [p.terms.map((t) => t.courses.map((c) => [c.code, ...c.after.map((x) => `<${x}`), ...c.tags.filter((x) => /^선이수/.test(x))].join(" ")).sort()), p.left.map((x) => `${x.code} ${x.reason}`)];
  };
  const must = [{ code: "P2", kind: "required" }], soft = [{ code: "P2", kind: "recommended" }], later = [{ code: "P2", kind: "required", from: "2028-1" }];
  u.required = [pair(must), pair(must, { to: "2027-1" }), pair(must, { to: "2027-1", taken: ["P2"] })];
  u.recommended = [pair(soft), pair(soft, { to: "2027-1" })];
  u.later = [pair(later, { to: "2027-1" }), pair(later, { from: "2028-1", to: "2028-1" })];
  u.outside = [pair([{ code: "P4", kind: "required" }]), pair([{ code: "P4", kind: "recommended" }]), pair([{ code: "Z9", kind: "required" }])]; // 로드맵에 없고 듣지도 않은 앞 과목: 필수면 같이 넣는다(update187). 안 열리는 과목은 못 넣고 막지도 않는다
  u.cycle = pair(soft, { tracks: { programs: {}, prereqs: [{ source: "가", programs: { p: { P1: soft, P2: [{ code: "P1", kind: "recommended" }] } } }] }, to: "2027-1" }); // 돌고 도는 화살표에도 멈추지 않는다
  // 9-4. 몇 중 몇 줄: 모자란 과목 수와 학점이 다 찰 때까지 고른다(전에는 한 과목만). 다시 안 열리는 과목(closed)은 뒤로
  const pick = (need, have, missing = ["P1", "P2", "P3", "P4"].map((c) => m(c))) => R.planRoadmap([{ program, version, role: "single",
    rows: [{ id: "core", type: "major_elective", name: "선택필수", state: "remaining", need, have, missing }] }], { from: "2027-1", to: "2028-2", entryYear: 2025, offers: offersP,
    basis: { 1: parseCourses(P), 2: parseCourses(P) }, fits, cap: 18, earned: 120 }).terms.flatMap((t) => t.courses.map((c) => c.code)).sort();
  u.choose = [pick({ count: 3, credits: null }, { count: 1, credits: 3 }), pick({ count: null, credits: 9 }, { count: 1, credits: 3 }), pick({ count: 1, credits: 9 }, { count: 0, credits: 0 }),
    pick({ count: 1, credits: 3 }, { count: 0, credits: 0 }, [{ ...m("P1"), closed: true }, m("P2")])];
  // 9-5. 일반선택이 되는 줄(credit: general): 요건은 채우지만 전공 학점은 다른 과목으로 채운다
  const general = (credit) => R.planRoadmap([{ program, version: { credits: { grad: 130 }, requirements: [{ id: "core", type: "major_required", courses: [], ...(credit ? { credit } : {}) },
    { id: "total", type: "other", sum: { of: "major" } }] }, role: "single", rows: [{ ...rows[0], need: { count: 1, credits: 3 }, missing: [m("A")] }, { ...rows[2], need: { count: null, credits: 3 } }] }],
  { from: "2027-1", to: "2028-2", entryYear: 2025, offers, basis, fits, cap: 18, earned: 124 }).terms.flatMap((t) => t.courses.map((c) => c.code)).length;
  u.general = [general(null), general("general")];
  // 9-6. 번호가 바뀌거나 없어진 과목은 지금 열리는 번호와 그 학기로: 그 줄의 대체 번호(alt_codes), 번호가 바뀐 짝(course_map.same, now). 대체가 없으면 못 넣는다
  const offersN = R.offerTable({ years: [2021, 2026], courses: { OLD: [2, "111110", "000000", "전필"], NEW: [1, "000000", "000111", "전필"], WAS: [2, "111000", "000000", "전필"],
    NOW: [2, "000111", "000000", "전필"], GONE: [2, "111000", "000000", "전필"] } });
  const versionN = { credits: { grad: 130 }, requirements: [{ id: "core", type: "major_required", courses: [{ code: "OLD", alt_codes: ["NEW"] }, { code: "WAS" }, { code: "GONE" }] }] };
  const sameN = R.buildSameCourse({ rows: [], same: [{ codes: ["WAS", "NOW"] }], now: { WAS: { code: "NOW", name: "지금 이름" } } }, [{ versions: [versionN] }]);
  const pn = R.planRoadmap([{ program, version: versionN, role: "single", rows: [{ ...rows[0], need: { count: 3, credits: 9 }, missing: [m("OLD"), m("WAS"), m("GONE")] }] }],
    { from: "2027-1", to: "2027-2", entryYear: 2025, offers: offersN, basis: { 1: [], 2: [] }, fits, cap: 18, earned: 121, sameCourse: sameN });
  u.renumbered = [pn.terms.map((t) => t.courses.map((c) => c.code)), pn.left.map((x) => `${x.code} ${x.reason}`), sameN.group("NEW"), sameN.group("Z")];
  // 9-7. 레포 자료: 폐지된 물질 및 에너지 수지(1학기)는 화학생물공학의 이해(2학기)로, 2024년에 번호가 바뀐 물리학전공 전필은 새 번호로
  const repo = (id, year, role, o = {}) => {
    const p = read(W(`requirements/programs/${id}.json`)), v = R.pickVersionFor(p, { entryYear: year }).version, as = R.buildSameCourse(courseMap, [p]);
    return R.planRoadmap([{ program: p, version: v, role, rows: R.evaluateProgram(p, v, [], { role, sameCourse: as, areas: geAreas, entryYear: year }) }], { from: "2027-1", to: "2030-2", entryYear: 2026,
      offers: R.offerTable(past(read(join("data", "requirements", "offers.json")))), basis: { 1: parseCourses(read(W("semesters/2026-1.json"))), 2: parseCourses(read(W("semesters/2026-2.json"))) },
      fits, cap: 18, earned: 0, taken: [], sameCourse: as, tracks: tracksFile, ...o });
  };
  const at = (p, codes) => p.terms.flatMap((t) => t.courses.filter((c) => codes.includes(c.code)).map((c) => [c.code, t.half]));
  const cbe = repo("chem-bio-eng", 2021, "double"), cbe26 = repo("chem-bio-eng", 2026, "single"), physId = read(W("requirements/index.json")).programs.find((x) => x.program === "물리학전공").id;
  const phys = repo(physId, 2022, "single");
  u.repo = { closed: at(cbe, ["M1587.000300", "M1587.001500"]), inorganic: at(cbe26, ["458.311A"]), phys: at(phys, ["M2173.004300", "M1419.001300", "300.211", "884.303"]).sort(),
    physLeft: phys.left.filter((x) => x.reason === "not_offered").map((x) => x.code) };
  // 화살표는 늘 앞 학기(또는 들은 과목)에서 온다. 필수 선이수를 어긴 것도 없다
  const ab26 = repo("chem-bio-eng", 2025, "single"), where = new Map(ab26.terms.flatMap((t, i) => t.courses.map((c) => [c.code, i])));
  const arrows = ab26.terms.flatMap((t, i) => t.courses.flatMap((c) => c.after.map((x) => [x, c.code, where.get(x) < i])));
  u.repo.arrows = [arrows.length > 5, arrows.every((x) => x[2])];
  // 역사학부의 과목군 줄: '한국사학이 아닌 과목군'은 다른 과목군들을 품는다. 과목군마다의 기준을 채운 것도 세고 모자란 만큼만 넣는다(update235. 전에는 13과목이면 되는데 17과목을 넣었다)
  const idOf = (name) => read(W("requirements/index.json")).programs.find((x) => x.program === name).id;
  u.repo.history = ["한국사학전공", "동양사학전공", "서양사학전공"].map((name) => repo(idOf(name), 2026, "double").terms.flatMap((t) => t.courses).filter((c) => c.why.some((w) => w.row === "hist-groups")).length);
  // 9-8. 과목 수와 학점을 같이 적은 교양 줄(6과목 20학점): 자리 학점은 정수이고 합은 줄의 학점. 다 못 넣어도 남은 자리 학점에 소수가 없다
  const mixed = (count, credits, left, o = {}) => {
    const p = R.planRoadmap([{ program, version: { credits: { grad: 130 }, requirements: [{ id: "mix", type: "ge" }] }, role: "single",
      rows: [{ id: "mix", type: "ge", name: "교양", state: "remaining", need: { count, credits }, have: { count: count - left, credits: Math.round(credits * (count - left) / count) }, short: { unit: "과목", left }, missing: [] }] }],
    { from: "2027-1", to: "2028-2", entryYear: 2025, offers: offersP, basis: { 1: [], 2: [] }, fits, cap: 18, earned: 130 - credits, ...o });
    return [p.terms.flatMap((t) => t.slots.filter((x) => x.kind === "ge").map((x) => [x.credits, x.count])), p.slotsLeft.ge, p.terms.map((t) => t.credits)];
  };
  u.mixed = [mixed(6, 20, 6), mixed(2, 5, 2), mixed(6, 20, 1), mixed(6, 20, 6, { cap: 3 })];
  // 10. 필수 선이수만 담은 must(update183, 사용자 12/15 '필수 선이수랑 권장 선이수는 꼭!!! 구분해야 함. 필수가 훨씬 중요해'): 뒤 과목마다 [after, must, 선이수 태그]
  const marks = (p, code) => { const c = p.terms.flatMap((t) => t.courses).find((x) => x.code === code); return c && [c.after, c.must, c.tags.filter((x) => /^선이수/.test(x))]; };
  const drawn = (link, o = {}) => marks(R.planRoadmap([{ program, version, role: "single", rows: two }], { from: "2027-1", to: "2027-2", entryYear: 2025, offers: offersP,
    basis: { 1: parseCourses(P), 2: parseCourses(P) }, fits, cap: 18, earned: 124, tracks: { programs: {}, prereqs: [{ source: "가", programs: { p: { P1: link } } }] }, ...o }), "P1");
  const numbered = (link, o = {}) => marks(R.planRoadmap([{ program, version, role: "single", rows: rowsS }], { from: "2027-1", to: "2027-2", entryYear: 2025, offers: offersS,
    basis: { 1: parseCourses(S), 2: parseCourses(S) }, fits, cap: 18, earned: 124, ...(link ? { tracks: { programs: {}, prereqs: [{ source: "가", programs: { p: { S2: link } } }] } } : {}), ...o }), "S2");
  const english = (score, took, code) => {
    const tt = R.tidyRecords(took.map((c) => ({ code: c, term: "2025-1", credits: 3, grade: "A0", name: c, cls: "교양" })), same);
    const rs = R.evaluateProgram(ab, abv, tt.courses, { role: "single", sameCourse: same, areas: geAreas, entryYear: 2025, teps: R.tepsBand(score, "new", 2025) });
    return marks(R.planRoadmap([{ program: ab, version: abv, role: "single", rows: rs }], { from: "2026-1", to: "2028-2", entryYear: 2025, offers: R.offerTable(past(read(join("data", "requirements", "offers.json")))),
      basis: { 1: [], 2: [] }, fits, cap: 18, earned: 0, taken: tt.courses.map((c) => c.code), sameCourse: same }), code);
  };
  const life = repo("life-sciences", 2026, "single"), all = [life, ab26].flatMap((p) => p.terms.flatMap((t) => t.courses));
  const official = new Set(tracksFile.prereqs.flatMap((x) => [x.links || {}, ...Object.values(x.programs)].flatMap((m) => Object.entries(m).flatMap(([b, ps]) => ps.filter((p) => p.kind === "required").map((p) => `${p.code} ${b}`)))));
  out.must = {
    links: [drawn(must), drawn(soft), drawn(must, { taken: ["P2"] }), drawn(soft, { taken: ["P2"] })],
    later: [drawn(later), drawn(later, { from: "2028-1", to: "2028-2" })], // 2028-1 부터 필수: 그 전에 놓이면 권장
    numbered: [numbered(null), numbered([{ code: "S1", kind: "recommended" }]), numbered([{ code: "S1", kind: "required" }])],
    english: [english(200, [], "F21.101"), english(200, ["F21.100"], "F21.101"), english(270, [], "F21.101")],
    repo: [all.every((c) => Array.isArray(c.must) && c.must.every((x) => c.after.includes(x))), all.reduce((s, c) => s + c.must.length, 0), all.reduce((s, c) => s + c.after.length, 0),
      all.flatMap((c) => c.must.map((x) => `${x} ${c.code}`)).filter((x) => !official.has(x))],
  };
}
// 11. update186(QA 12/15): 교양 자리 학점의 합, 편람에 아직 없는 필수 과목, 과정의 학년 수
{
  const u = (out.u186 = {}), fake = (reqs, o = {}) => {
    const p = { id: "g", program: "가짜", depts: [], code_prefixes: [], versions: [] }, v = { credits: { grad: 60, ...(o.ge ? { ge: o.ge } : {}) }, entry_years: [2019, 2026], requirements: reqs.map((r) => ({ type: "ge", status: "확인", courses: [], text: r.id, name: r.id, ...r })) };
    p.versions = [v];
    const records = (o.took || []).map(([code, credits]) => ({ code, name: code, credits, cls: "교양", term: "2025-1", grade: "A0" }));
    const view = R.gradView({ picks: [{ program: p, version: v, role: "single", entryYear: 2025 }], records, sameCourse: (c) => c, common: null });
    const plan = R.planRoadmap(view.plan, { from: "2027-1", to: "2028-2", entryYear: 2025, offers, basis: { 1: [], 2: [] }, fits, cap: 18, earned: view.total, taken: view.taken });
    const sum = {};
    for (const s of plan.terms.flatMap((t) => t.slots)) { const e = (sum[s.name || s.kind] ||= [0, 0]); e[0] += s.credits; e[1] += s.count; }
    return sum;
  };
  const co = (code, credits, alt) => ({ code, name: code, credits, ...(alt ? { alt_codes: alt } : {}) }), area = (name, prefixes, o = {}) => ({ name, prefixes, area: true, ...o });
  // 11-1. 목록에서 고르는 줄: 첫 과목의 학점(3)이 아니라 줄의 학점. 과목 수만 적힌 줄은 평균, 학점만 적힌 줄은 끝 자리가 남은 만큼
  const lab = [co("S1", 3), co("L1", 1), co("S2", 3), co("L2", 1)];
  u.listed = [fake([{ id: "과학", min_count: 4, min_credits: 8, courses: [...lab, co("S3", 3), co("L3", 1)] }]), fake([{ id: "글쓰기", min_count: 2, courses: [co("W1", 2), co("W2", 2), co("W3", 2)] }]),
    fake([{ id: "과학", min_credits: 4, courses: lab }])];
  // 11-2. 큰 줄 안의 작은 줄은 두 번 세지 않는다: 수학·과학·컴퓨팅 20학점 안의 과학 두 분야와 컴퓨팅 1과목. 들은 과목도 두 줄에 같이 센다
  const msc = [{ id: "합", min_credits: 20, extra: { groups: [area("수학", ["M."]), area("과학", ["P.", "C."]), area("컴퓨팅", ["K."])] } },
    { id: "과학", extra: { groups: [area("물리", ["P."]), area("화학", ["C."])], min_groups: 2 } }, { id: "컴퓨팅", min_count: 1, courses: [co("K.1", 3), co("K.2", 3), co("Z.9", 3)] }];
  u.nested = [fake(msc), fake(msc, { took: [["P.1", 3]] }), fake([...msc].reverse())];
  // 11-3. 영역 자리는 큰 줄이 바라는 분야에 놓인 셈으로: 5개 영역 15학점 = 배분 6 + 3 + 3
  const world = { id: "학문의 세계", min_credits: 15, extra: { groups: ["1", "2", "3", "4", "5", "6", "7"].map((k) => area(`영역 ${k}`, [`${k}.`])), min_areas: 4 } };
  u.split = fake([world, { id: "배분", extra: { groups: [area("인문", ["1.", "2.", "3."], { min_credits: 6 }), area("사회", ["4.", "5."], { min_credits: 3 }), area("자연", ["6.", "7.", "M."], { min_credits: 3 })] } }]);
  // 11-4. 교양 총 학점: '자유 선택 N학점'(after) 줄만 있어도, 그런 줄이 없고 판에 교양 학점만 적혀 있어도 모자란 만큼 교양 자리
  const keys = { id: "열쇠", min_credits: 9, extra: { groups: ["1", "2", "3"].map((k) => area(`영역 ${k}`, [`${k}.`])), min_areas: 3 } };
  u.total = [fake([keys, { id: "자유 선택", min_credits: 3, sum: { of: "ge", after: 33 } }]), fake([keys], { ge: 15 }), fake([keys], { ge: 15, took: [["1.1", 3], ["Q.1", 3]] }), fake([keys])];
  // 11-5. 레포 자료 모두: 로드맵의 교양 학점이 판에 적힌 교양 학점과 같다(전공 줄이 부르는 교양 과목만큼만 더 많다)
  const W = (f) => join("web", "data", f), map = read(W("requirements/course_map.json")), areas = read(W("requirements/ge_areas.json")), common = read(join("data", "requirements", "common.json"));
  const real = { offers: R.offerTable(past(read(join("data", "requirements", "offers.json")))), basis: { 1: parseCourses(read(W("semesters/2026-1.json"))), 2: parseCourses(read(W("semesters/2026-2.json"))) }, tracks: read(join("data", "requirements", "tracks.json")) };
  const planOf = (id, year, o = {}) => {
    const p = read(W(`requirements/programs/${id}.json`)), v = R.pickVersionFor(p, { entryYear: year }).version;
    if (!v) return null;
    const same = R.buildSameCourse(map, [p]), view = R.gradView({ picks: [{ program: p, version: v, role: "single", entryYear: year }], records: [], sameCourse: same, areas, common });
    return { p, v, plan: R.planRoadmap(view.plan, { from: `${year}-1`, to: `${year + 3}-2`, entryYear: year, ...real, fits: () => true, cap: 30, earned: 0, taken: [], sameCourse: same, ...o }) };
  };
  u.ge = { n: 0, off: [] };
  for (const x of share(read(W("requirements/index.json")).programs.filter((x) => x.kind === "major"))) for (const year of [2019, 2022, 2024, 2026]) {
    const got = planOf(x.id, year);
    if (!got || !(got.v.credits && got.v.credits.ge) || !got.v.requirements.some((d) => d.type === "ge")) continue;
    const cs = got.plan.terms.flatMap((t) => t.courses).filter((c) => c.cls === "교양"), types = new Map(got.v.requirements.map((d) => [d.id, d.type]));
    const ge = got.plan.terms.flatMap((t) => t.slots).filter((s) => s.kind === "ge").reduce((s, y) => s + y.credits, 0) + got.plan.slotsLeft.ge + cs.reduce((s, c) => s + c.credits, 0);
    const major = cs.filter((c) => c.why.every((w) => types.get(w.row) !== "ge")).reduce((s, c) => s + c.credits, 0);
    u.ge.n += 1;
    if (ge < got.v.credits.ge || ge > got.v.credits.ge + major) u.ge.off.push([x.program, year, got.v.credits.ge, ge]);
  }
  // 11-6. 편람에 한 번도 없는 필수 과목: 가장 새 판에 있으면 권장 칸(없으면 마지막 학년부터)에 '시간 미정'으로, 옛 판에만 있거나 전에 열렸던 과목은 그대로 안 열리는 과목
  const req = (codes, years) => ({ entry_years: years, credits: { grad: 30 }, requirements: [{ id: "core", type: "major_required", status: "확인", text: "전공필수", min_count: codes.length, courses: codes.map((c) => co(c, 3)) }] });
  const fresh = (o = {}, version = 1, more = {}) => {
    const p = { id: "n", program: "새 전공", depts: [], code_prefixes: [], exists_for: [2019, 2026], versions: [req(["OLD1", "A"], [2019, 2023]), req(["NEW1", "H"], [2024, 2026])], ...more }, v = p.versions[version];
    const plan = R.planRoadmap([{ program: p, version: v, role: "single", rows: R.evaluateProgram(p, v, []) }], { from: "2027-1", to: "2030-2", entryYear: 2027, offers, basis, fits, cap: 18, earned: 24, ...o });
    return [plan.terms.flatMap((t) => t.courses.filter((c) => /1$/.test(c.code)).map((c) => [c.code, t.term, c.tags])), plan.left.map((x) => `${x.code} ${x.reason}`), plan.ok];
  };
  u.fresh = { plain: fresh(), track: fresh({ tracks: { n: { NEW1: ["3-2"] } } }), early: fresh({ to: "2029-2" }), old: fresh({}, 0), six: fresh({ to: "2032-2" }, 1, { years: 6 }), gone: fresh({}, 1, { exists_for: [2019, 2024] }),
    actual: fresh({ actual: { "2030-1": [] } }) };
  const left = (name, year, o) => { const { p, plan } = planOf(read(W("requirements/index.json")).programs.find((x) => x.program === name).id, year, o); return [plan.left.map((x) => x.code), plan.terms.flatMap((t) => t.courses.filter((c) => !real.offers(c.code)).map((c) => `${c.name} ${t.grade}-${t.half} ${c.tags.join()}`)), p.program]; };
  u.newMajors = [left("디지털헬스케어전공", 2026), left("융합데이터과학전공", 2026), left("약학과(6년제)", 2026, { to: "2031-2" }), left("건축학전공(5년제)", 2026, { to: "2030-2", fits })];
  // 11-7. 몇 중 몇 줄: 요즘 열리는 과목부터(H 는 2022 뒤로 안 열린다)
  u.opens = R.planRoadmap([{ program, version: { credits: { grad: 130 }, requirements: [{ id: "pick", type: "major_elective" }] }, role: "single", rows: [{ id: "pick", type: "major_elective", name: "선택", state: "remaining",
    need: { count: 1, credits: null }, have: { count: 0, credits: 0 }, missing: [m("H"), m("F")] }] }], { from: "2027-1", to: "2028-2", entryYear: 2025, offers, basis, fits, cap: 18, earned: 127 }).terms.flatMap((t) => t.courses.map((c) => c.code));
  // 11-8. 처음 목표: 과정의 마지막 학년 2학기
  const Y = (years, o = {}) => R.defaultRoadmapTarget(2026, "2027-1", { years, ...o });
  u.years = { target: [Y(4), Y(5), Y(6), Y(2), Y(3), Y(6, { grade: 2, gradeYear: 2026 })], of: [R.roadmapYears({}, common), R.roadmapYears({ years: 6 }, common), R.roadmapYears({ years: 2, max_years: 4 }, common), R.roadmapYears(null)],
    data: Object.fromEntries(read(W("requirements/index.json")).programs.map((x) => read(W(`requirements/programs/${x.id}.json`))).filter((p) => p.years || p.max_years).map((p) => [p.program, [p.years, p.max_years ?? null]])) };
}
// 12. update187(자료 조사 12/15 선이수 표, 사용자 12/15 '필수가 훨씬 중요해'): 과목에 걸린 조건과 그 종류, 로드맵에 없는 필수 선이수 넣기, 교양 자리의 차례, 못 넣은 과목 다시 넣기
{
  const u = (out.u187 = {});
  /** 과목 [번호, 이름, 학년, 열리는 학기 '12', 요일, 교과구분, 학점]과 줄(gradView 를 거친다)로 짠 로드맵. took: 들은 과목, pre: 선이수 안내 하나, table: 개설 줄을 바꿀 과목 */
  const run = (courses, reqs, { took = [], pre = {}, table = {}, as = (c) => c, grad = 30, areas = null, o = {} } = {}) => {
    const basis = {}, of = {};
    for (const h of [1, 2]) basis[h] = parseCourses({ courses: courses.filter((c) => c[3].includes(String(h))).map(([id, name, , , d, cls = "전필", credit = 3]) => sec(id, name, credit, cls, "가학과", [[d, 540, 615, "1", ""]])) });
    for (const [id, , g, h, , cls = "전필"] of courses) of[id] = table[id] || [g, h.includes("1") ? "111111" : "000000", h.includes("2") ? "111111" : "000000", cls];
    const name = new Map(courses.map((c) => [c[0], c]));
    const co = (c) => (typeof c === "string" ? { code: c, name: name.get(c)[1], credits: name.get(c)[6] || 3 } : c);
    const rs = reqs.map((r) => ({ type: "major_required", status: "확인", text: r.id, name: r.id, courses: [], ...r, ...(r.courses ? { courses: r.courses.map(co) } : {}) }));
    const v = { entry_years: [2019, 2026], credits: { grad }, requirements: rs }, p = { id: "w", program: "가짜", depts: ["가학과"], code_prefixes: [], versions: [v] };
    const records = took.map((c) => ({ ...co(c), grade: "A0", term: "2025-1", cls: name.get(c)[5] || "전필" }));
    const view = R.gradView({ picks: [{ program: p, version: v, role: "single", entryYear: 2025 }], records, sameCourse: as, common: null, ...(areas ? { areas } : {}) });
    return R.planRoadmap(view.plan, { from: "2025-1", to: "2028-2", entryYear: 2025, offers: R.offerTable({ years: [2021, 2026], courses: of }), basis, fits, cap: 18, earned: view.total, taken: view.taken, sameCourse: as,
      tracks: { programs: {}, prereqs: [{ id: "rules", source: "가", programs: {}, ...pre }] }, ...o });
  };
  const place = (t) => `${t.grade}-${t.half}`;
  const at = (p) => Object.fromEntries(p.terms.flatMap((t) => t.courses.map((c) => [c.code, place(t)])));
  const made = (p, code) => { const c = p.terms.flatMap((t) => t.courses).find((x) => x.code === code); return c && [c.must, c.after, c.tags.filter((x) => /^선이수/.test(x)), c.label]; };
  const seats = (p, name) => p.terms.flatMap((t) => t.slots.filter((s) => s.name === name).map((s) => `${place(t)} ${s.credits}x${s.count}`));
  const lost = (p) => p.left.map((x) => `${x.code} ${x.reason}`);
  // 12-1. 종류: 필수, 같은 학기도 되는 필수(with), 거꾸로만 안 되는 짝(order), 학번이 맞지 않는 조건. 2학년 과목 둘인데 앞 과목은 1-2 로 당긴다
  const XA = [["X", "엑스", 2, "12", 0], ["A", "에이", 2, "12", 1], ["B", "비", 2, "12", 2]], core = (...cs) => [{ id: "전공필수", min_count: cs.length, courses: cs }];
  const link = (o) => ({ links: { X: [{ code: "A", kind: "required", ...o }] } });
  u.kinds = [{}, { with: true }, { kind: "order" }, { kind: "recommended" }, { entry_min: 2026 }, { entry_max: 2025 }].map((o) => { const p = run(XA, core("X", "A"), { pre: link(o) }); return [at(p), made(p, "X")]; });
  // 12-2. 로드맵에 없는 필수 선이수: 넣는다. 여럿 중 하나(any)면 앞의 것 하나만(이미 있거나 들었으면 그것으로), '이에 준하는 과목'도 되는 것(혼자인 any)과 권장은 넣지 않는다. 넣은 과목의 선이수도 넣는다
  const any = { links: { X: [{ code: "A", kind: "required", any: 1 }, { code: "B", kind: "required", any: 1 }] } };
  const need = [[core("X"), link({})], [core("X"), any], [core("X", "B"), any], [core("X"), any, ["B"]], [core("X"), link({ any: 1 })], [core("X"), link({ kind: "recommended" })],
    [core("X"), { links: { X: [{ code: "A", kind: "required" }], A: [{ code: "B", kind: "required" }] } }]].map(([rs, pre, took]) => run(XA, rs, { pre, took }));
  u.added = need.map((p) => [at(p), p.ok]);
  u.addedLabel = made(need[0], "A").concat(need[0].terms.flatMap((t) => t.courses).find((c) => c.code === "A").why[0].row);
  // 12-3. 그 선이수가 남은 교양 줄에 들면 그 줄을 채운다: 실험도 같이 넣고 자리는 그만큼 준다. 갈래로 고르는 줄이면 그 갈래를 다
  const SCI = [["X", "엑스", 2, "12", 0], ["G1", "물리학 1", 1, "1", 1, "교양"], ["G1L", "물리학실험 1", 1, "1", 2, "교양", 1], ["G2", "물리학 2", 1, "2", 1, "교양"], ["G2L", "물리학실험 2", 1, "2", 2, "교양", 1],
    ["C1", "화학 1", 1, "1", 3, "교양"], ["C1L", "화학실험 1", 1, "1", 4, "교양", 1], ["C2", "화학 2", 1, "2", 3, "교양"], ["C2L", "화학실험 2", 1, "2", 4, "교양", 1]];
  const path = (...cs) => ({ name: cs[0], codes: cs, courses: cs.map((c) => { const x = SCI.find((y) => y[0] === c); return { code: c, name: x[1], credits: x[6] || 3 }; }) });
  const wants = (c) => ({ links: { X: [{ code: c, kind: "required" }] } }), science = { id: "과학", type: "ge", min_credits: 8, courses: SCI.slice(1).map((c) => c[0]) };
  const two = { id: "과학", type: "ge", min_count: 1, courses: SCI.slice(1).map((c) => c[0]), extra: { paths: [path("C1", "C1L", "C2", "C2L"), path("G1", "G1L", "G2", "G2L")] } };
  u.inRow = [run(SCI, [...core("X"), science], { pre: wants("G2") }), run(SCI, [...core("X"), two], { pre: wants("G2") }), run(SCI, [...core("X"), two])].map((p) => [at(p), seats(p, "과학"), (made(p, "G2") || []).slice(-1)]);
  // 12-3-2. 이론은 고르는 자리이고 그 실험은 과목으로 넣는 줄(update301): 둘을 한 학기에 둔다. 4학점이 들어갈 학기가 없으면 떼어서라도 다 넣는다
  const LAB = [["G1", "물리학 1", 1, "12", 1, "교양"], ["H1", "고급물리학 1", 1, "12", 2, "교양"], ["G1L", "물리학실험 1", 1, "12", 3, "교양", 1], ["P3", "피", 2, "1", 0], ["P2", "비", 2, "1", 4, "전필", 2], ["Q2", "큐", 2, "2", 0, "전필", 2], ["Q3", "알", 2, "2", 0]];
  const lecture = { id: "물리학", type: "ge", min_count: 1, courses: ["G1", "H1"] }, lab = { id: "실험", type: "ge", min_count: 1, courses: ["G1L"] }, year = { from: "2026-1", to: "2026-2", cap: 6 };
  u.labSeat = [[["P3", "P2", "Q2"], 11], [["P3", "P2", "Q3"], 12], [["P3", "Q2"], 9]].map(([cs, grad]) => { const p = run(LAB, [...core(...cs), lecture, lab], { grad, o: year }); return [at(p).G1L, seats(p, "물리학"), p.ok]; });
  // 실험까지 고르는 자리는 실험도 열리는 학기에 둔다: 이론은 두 학기 다, 실험은 2학기에만 열린다
  const LATE = [["G1", "물리학 1", 1, "12", 1, "교양"], ["G1L", "물리학실험 1", 1, "2", 3, "교양", 1], ["C1", "화학 1", 1, "12", 2, "교양"], ["C1L", "화학실험 1", 1, "2", 4, "교양", 1]];
  u.lateLab = seats(run(LATE, [{ id: "과학", type: "ge", min_credits: 4, courses: LATE.map((c) => c[0]) }], { grad: 4, o: year }), "과학");
  // 12-3-3. 자유 선택 자리는 학기마다 남은 1, 2학점에도 나눠 든다: 두 학기에 2학점씩 비었고 3학점이 남았다
  const gaps = run(LAB, core("P3", "Q3"), { grad: 9, o: { ...year, cap: 5 } });
  u.gaps = [gaps.terms.map((t) => t.slots.map((s) => `${s.kind} ${s.credits}x${s.count}`)), gaps.ok];
  // 12-3-4. 학기마다 7학점, 3학점 자리 둘과 이론과 실험(4학점) 둘: 차례대로 두면 3학점 둘이 한 학기에 모여 4학점이 하나 남는다. 그러면 큰 자리부터 다시 둔다
  const BIG = [["A1", "가", 1, "12", 0, "교양"], ["A2", "나", 1, "12", 1, "교양"], ["B1", "다", 1, "12", 2, "교양"], ["B2", "라", 1, "12", 3, "교양"], ...LATE.map((c) => c.with(3, "12")), ["D1", "생물학 1", 1, "12", 0, "교양"], ["D1L", "생물학실험 1", 1, "12", 1, "교양", 1]];
  const big = run(BIG, [{ id: "하나", type: "ge", min_count: 1, courses: ["A1", "A2"] }, { id: "둘", type: "ge", min_count: 1, courses: ["B1", "B2"] }, { id: "과학", type: "ge", min_credits: 8, courses: BIG.slice(4).map((c) => c[0]) }], { grad: 14, o: { ...year, cap: 7 } });
  u.bigFirst = [big.terms.map((t) => t.slots.map((s) => `${s.name} ${s.credits}x${s.count}`)), big.slotsLeft.ge, big.ok];
  // 12-3-5. 넣은 과목의 앞 과목을 고를 자리(update302): 그 과목보다 앞 학기에 두고, 고를 것 가운데 그 앞 과목을 대어 본다. 권장 선이수, 이름의 앞 번호, 앞 과목의 앞 과목까지.
  // 건너뛰어도 되는 짝(order)은 앞 과목으로 보지 않아서 목록의 첫 과목(2학기에만 열리는 논리)을 대어 본다. 그 과목이 첫 학기에만 열리면 과목을 그대로 두고 자리를 나중에 둔다
  const FIRST = [["N1", "논리", 1, "12", 1, "교양"], ["M1", "수량 1", 1, "12", 0, "교양"], ["M2", "수량 2", 1, "12", 2, "교양"], ["X", "엑스", 2, "12", 3], ["Y", "수량 2", 2, "12", 3], ["P", "피", 2, "12", 4], ["Q", "큐", 2, "12", 0], ["R", "알", 2, "12", 1]];
  const row = (n, ...cs) => ({ id: "수량", type: "ge", min_count: n, courses: cs }), only = FIRST.map((c) => (c[0] === "X" ? c.with(3, "1") : c)), skip = FIRST.map((c) => (c[0] === "N1" ? c.with(3, "2") : c[0] === "M1" ? c.with(3, "1") : c)), links = (kind) => ({ pre: { links: { X: [{ code: "M1", kind }] } }, grad: 12, o: year });
  u.seatFirst = [run(FIRST, [...core("X", "P", "Q"), row(1, "N1", "M1")], links("recommended")), run(FIRST, [...core("Y", "P", "Q"), row(1, "N1", "M1")], { grad: 12, o: year }),
    run(FIRST, [...core("X", "P", "Q", "R"), row(2, "N1", "M1", "M2")], { pre: { links: { X: [{ code: "M2", kind: "recommended" }] } }, grad: 18, o: { ...year, to: "2027-1" } }),
    run(skip, [...core("X", "P"), row(1, "N1", "M1")], { ...links("order"), grad: 9, o: { ...year, cap: 9 } }), run(only, [...core("X", "P", "Q"), row(1, "N1", "M1")], links("recommended"))].map((p) => [at(p).X || at(p).Y, seats(p, "수량"), p.ok]);
  // 그러느라 권장 학기를 떠나지는 않는다(update303, QA 1/2): 한 학기 9학점, 첫 학기에는 자리 둘과 과목 하나만 들어간다. 엑스는 권장 선이수, 와이(논술 2)는 이름의 앞 번호가 자리로 있다
  const NEXT = [...FIRST.filter((c) => "N1 M1 X".includes(c[0])), ["E1", "논술 1", 1, "12", 1, "교양"], ["E2", "논술 하나", 1, "12", 2, "교양"], ["Y", "논술 2", 2, "12", 4], ["Q", "큐", 2, "2", 0], ["R", "알", 2, "2", 1]];
  u.besideSeat = ((p) => [at(p), seats(p, "수량"), seats(p, "논술"), p.ok])(run(NEXT, [...core("X", "Y", "Q", "R"), row(1, "M1", "N1"), { ...row(1, "E1", "E2"), id: "논술" }], { ...links("recommended"), grad: 18, o: { ...year, cap: 9 } }));
  // 12-3-6. 계절학기에 둔 교양 자리는 거기서 고를 과목이 하나는 열린다(update303, 디자인 1/2): 한 학기 6학점, '베리'는 계절학기에 안 열리고 '지성'은 여름에 열린다. 차례로: 정규 학기의 지성 자리와 맞바꾸고,
  // 맞바꿀 자리가 없으면 여름에도 열리는 과목 A 가 비켜 주고, 그것도 없으면 못 둔 자리다. 그때 비운 계절학기는 못 둔 일반선택이 쓴다
  const HOT = [["A", "가", 1, "1", 0], ["B", "나", 1, "1", 1], ["C", "다", 1, "2", 0], ["D", "라", 1, "2", 1], ["V1", "베리 하나", 1, "12", 2, "교양"], ["V2", "베리 둘", 1, "12", 3, "교양"], ["V3", "베리 셋", 1, "12", 4, "교양"], ["Z1", "지성 하나", 1, "12", 2, "교양"], ["Z2", "지성 둘", 1, "12", 3, "교양"]];
  const often = (cls, s = "111111", w = "000000", a = "111111", b = "111111") => [1, a, b, cls, s, w], wits = { id: "지성", type: "ge", min_count: 1, courses: ["Z1", "Z2"] }, deep = (n) => ({ id: "베리", type: "ge", min_count: n, courses: ["V1", "V2", "V3"] });
  const hot = (reqs, grad, table = {}) => run(HOT, reqs, { grad, table: { Z1: often("교양"), Z2: often("교양"), ...table }, o: { ...year, cap: 6, seasonal: true, seasonCap: 3 } });
  u.season = [hot([...core("A", "C"), wits, deep(2)], 15), hot([...core("A", "B", "C", "D"), deep(1)], 15, { A: often("전필", "111111", "000000", "111111", "000000") }), hot([...core("A", "B", "C", "D"), deep(1)], 15), hot([...core("A", "B", "C", "D"), deep(1)], 21)]
    .map((p) => [at(p), seats(p, "베리"), seats(p, "지성"), p.terms.flatMap((t) => t.slots.filter((s) => s.kind === "free").map((s) => `${place(t)} ${s.credits}`)), p.slotsLeft, p.ok]);
  // 맞바꾸다가 앞뒤가 뒤집히면 다음 것을 본다: 지성 자리는 C 의 권장 선이수라 C 가 있는 2학기 뒤로 못 가고, 두 계절학기에 다 열리는 공감 자리가 겨울로 간다
  const MILD = [...HOT, ["H", "하계", 1, "", 2], ["K1", "공감 하나", 1, "12", 2, "교양"], ["K2", "공감 둘", 1, "12", 3, "교양"]], cold = (cls) => often(cls, "000000", "111111"), warm = { id: "공감", type: "ge", min_count: 1, courses: ["K1", "K2"] };
  u.seasonOrder = ((p) => [at(p), seats(p, "베리"), seats(p, "지성"), seats(p, "공감"), p.slotsLeft, p.ok])(run(MILD, [...core("A", "C", "H"), wits, warm, deep(1)], { grad: 18, pre: { links: { C: [{ code: "Z1", kind: "recommended" }] } },
    table: { Z1: cold("교양"), Z2: cold("교양"), K1: cold("교양"), K2: cold("교양"), H: often("전필", "111111", "000000", "000000", "000000") }, o: { ...year, cap: 6, seasonal: true, seasonCap: 3 } }));
  // 계절학기에도 열리는 과목의 태그(update303, 디자인 299판, 라이팅 1/2): 최근 세 해에 열렸으면 그 계절학기까지 적는다. 네 해 전이면 아니고, 두 학기 다 열리거나 격년이면 그대로다
  const yes = "111111", no = "000000", kinds = { 가: [yes, no, yes, no], 나: [no, yes, no, yes], 다: [yes, no, yes, yes], 라: [yes, no, "001000", no], 마: [yes, yes, yes, yes], 바: ["010101", no, yes, no] };
  u.also = Object.fromEntries(run(Object.keys(kinds).map((k, i) => [k, k, 1, "12", i % 5]), core(...Object.keys(kinds)), { table: Object.fromEntries(Object.entries(kinds).map(([k, [a, b, s, w]]) => [k, [1, a, b, "전필", s, w]])), grad: 18, o: { ...year, to: "2028-2" } })
    .terms.flatMap((t) => t.courses.map((c) => [c.name, c.tags.filter((x) => x !== "시간 미정")])));
  // 12-4. 거꾸로 금지: 중급을 들었으면 초급은 고르지 않는다(들으면 F)
  const LANG = [["M0", "초급 가어", 1, "12", 0], ["M1", "중급 가어", 2, "12", 1], ["M2", "고급 가어", 3, "12", 2]], lang = { links: { M1: [{ code: "M0", kind: "order" }] } };
  const choose = [{ id: "택일", type: "major_elective", min_count: 1, courses: ["M0", "M2"] }];
  u.barred = [at(run(LANG, choose, { pre: lang })), at(run(LANG, choose, { pre: lang, took: ["M1"] }))];
  // 12-5. 교양 자리: 글쓰기 1 자리와 글쓰기 2 자리는 다른 학기, 2학기에만 열리는 과목의 자리는 2학기, 2학년 과목의 자리는 2학년. 목록은 줄의 것 그대로
  const GE = [["W1", "글쓰기 1", 1, "12", 0, "교양", 2], ["W2", "글쓰기 2: 가", 1, "12", 1, "교양", 2], ["W3", "글쓰기 2: 나", 1, "12", 2, "교양", 2], ["N1", "수학", 1, "2", 3, "교양"], ["N2", "공학수학", 2, "1", 4, "교양"], ["N3", "공학수학 다", 2, "1", 4, "교양"], ["N4", "수학 다", 1, "2", 4, "교양"]];
  const ge = (id, n, ...cs) => ({ id, type: "ge", min_count: n, courses: cs });
  const pg = run(GE, [ge("글쓰기", 2, "W1", "W2", "W3"), ge("수학", 1, "N1", "N4"), ge("공학수학", 1, "N2", "N3")], { grad: 64, pre: { links: { W2: [{ code: "W1", kind: "required" }], W3: [{ code: "W1", kind: "required" }] } } });
  u.slots = [seats(pg, "글쓰기"), seats(pg, "수학"), seats(pg, "공학수학"), pg.terms[0].slots.find((s) => s.name === "글쓰기").options];
  // 12-5-1. 영역 자리에 조건이 남았을 때(update281): 권장과목이 남았으면 목록에는 그 과목만, 1학점짜리면 자리가 둘, 남은 학기에 열리지 않으면 조건은 못 채워도 자리는 그대로
  const PICK = [["N.1", "가", 1, "12", 0, "교양"], ["N.2", "나", 1, "12", 1, "교양"], ["N.3", "다", 1, "12", 2, "교양"], ["B.1", "라", 1, "12", 3, "교양", 1]], heads = ["N.", "B."];
  const table1 = { areas: Object.fromEntries(heads.map((h) => [h, { name: h, courses: PICK.filter((c) => c[0].startsWith(h)).map(([code, name, , , , , credits = 3]) => ({ code, name, credits })) }])) };
  u.asked = ["N.2", "B.1", "Z.9"].map((code) => {
    const groups = [...heads.map((h) => ({ name: h, prefixes: [h], area: true })), { name: "권장과목 1과목", codes: [code], min_count: 1, also: true }], p = run(PICK, [{ id: "영역", type: "ge", min_credits: 3, extra: { groups } }], { areas: table1 });
    return [seats(p, "영역"), p.terms[0].slots.find((s) => s.name === "영역").alts.list.map((c) => c.name)];
  });
  // 12-6. 옛 번호와 새 번호를 같이 적은 줄도 과목은 하나라 과목으로 넣는다(전에는 둘 중 하나를 고르는 자리)
  const both = R.buildSameCourse({ rows: [], same: [{ codes: ["OLD", "NEW"] }], now: { OLD: { code: "NEW", name: "새 이름" } } }, []);
  const po = run([["NEW", "컴퓨터의 개념", 1, "12", 0, "교양"]], [{ id: "컴퓨터", type: "ge", min_count: 1, courses: [{ code: "OLD", name: "컴퓨터의 개념", credits: 3 }, { code: "NEW", name: "컴퓨터의 개념", credits: 3 }] }], { as: both });
  u.renumbered = [at(po), seats(po, "컴퓨터")];
  // 12-7. 번호 차례가 아닌 짝: 학년도 열리는 학기도 같은 실습 1, 2 와 apart 에 적힌 과목은 한 학기에 두어도 된다. 나머지는 앞 번호 다음 학기
  const SET = (h1, h2, g2 = 3) => [["L1", "실습 1", 3, h1, 0], ["L2", "실습 2", g2, h2, 1]];
  u.series = [at(run(SET("1", "1"), core("L1", "L2"))), at(run(SET("1", "1", 4), core("L1", "L2"))), at(run(SET("12", "12"), core("L1", "L2"))), at(run(SET("12", "12"), core("L1", "L2"), { pre: { apart: [["L1", "L2"]] } }))];
  // (핵심)과 (심화)로 나뉜 과목(약학대학, update254)도 핵심 다음 학기에 심화. 번호가 같이 적혀 있어도 같다
  u.deeper = [["생약학(심화)", "생약학(핵심)"], ["의약화학 2 (심화)", "의약화학 1 (핵심)"], ["생약학(심화)", "약물학(핵심)"]].map(([a, b]) => at(run([["L1", a, 3, "12", 0], ["L2", b, 3, "12", 1]], core("L1", "L2"))));
  // 12-8. 시간이 겹치면: 막은 과목을 다른 학기로 옮겨 넣고(N 은 격년이라 2-1 뿐, M 은 늘 열린다), 옮길 수 없으면 고른 과목을 다른 것으로 바꾼다. 고를 때는 남은 학기에 열리는 과목부터
  const short = { from: "2026-1", to: "2026-2" }, one = (...cs) => ({ id: "택일", type: "major_elective", min_count: 1, courses: cs });
  const CL = [["M", "엠", 2, "12", 0], ["R", "알", 2, "1", 0], ["N", "엔", 2, "1", 0], ["O", "오", 3, "2", 1], ["Q", "큐", 2, "1", 2]];
  const pm = run(CL, [...core("M"), one("N")], { o: short }), pr = run(CL, [...core("R"), one("N", "O")], { o: short }), pq = run(CL, [one("O", "Q")], { grad: 3, o: { from: "2026-1", to: "2026-1" } });
  u.again = [pm, pr, pq].map((p) => [at(p), lost(p), p.ok]);
  // 12-8-2. 막은 과목 M 도 갈 자리(2-2)가 없으면 그 자리를 막은 K 까지 옮긴다(update271). 옮길 과목의 차례는 지킨다: K 가 L 의, M 이 D 의 필수 선이수면 못 옮기고 모두 제자리다.
  // E 는 두 학기 다 열려 M 이 2-2 로 갈 수도 있는 과목이지만, 2-2 에 이미 놓여 있으면 M 은 그 앞에 남는다
  // M 이 N 과 같은 학기에 들어도 되는 필수 선이수여도 N 보다 뒤로 가지 않는다(전에는 N 을 2-1 에 넣고 M 을 2-2 로 보냈다). 끝은 이렇게 짠 로드맵에서 K 를 도로 옮긴 것
  const CH = [["M", "엠", 2, "12", 0], ["K", "케이", 2, "12", 0], ["N", "엔", 2, "1", 0], ["O", "오", 2, "1", 3], ["L", "엘", 3, "1", 1], ["D", "디", 2, "2", 2], ["P", "피", 3, "1", 0], ["E", "이", 2, "12", 2], ["Q", "큐", 3, "12", 1], ["Y", "와이", 3, "1", 1, "전필", 4], ["Z", "제트", 1, "1", 3]], till = { from: "2026-1", to: "2027-1" };
  const rare = { M: [2, "010101", "111111", "전필"], N: [2, "010101", "000000", "전필"], O: [2, "110000", "000000", "전필"] }, first = (o) => Object.fromEntries(Object.entries(o).map(([by, [code, more]]) => [by, [{ code, kind: "required", ...more }]]));
  const chain = (codes, links = {}, table = rare, o = {}) => run(CH, [...core(...codes), one("N", "O")], { table, pre: { links: first(links) }, o: { ...till, ...o } });
  const back = chain(["M", "K"], {}, rare, { moves: { K: "2026-2" } });
  u.chain = [chain(["M", "K"]), chain(["M", "K", "L"], { L: ["K"] }), chain(["M", "K", "D"], { D: ["M"] }), chain(["M", "K", "E"], { E: ["M"] }), chain(["M", "D", "P"], { N: ["M", { with: true }], P: ["D"] }, { ...rare, N: [2, "111111", "000000", "전필"] })].map((p) => [at(p), lost(p), p.ok]);
  u.chainMoved = [at(back), back.moved.map((x) => [x.code, x.from, x.to, x.reason, x.with])];
  // 옮겨서 N(3학점)을 넣으면 한 학기 6학점에 걸려 Y(4학점)가 빠진다. 나아지지 않으면 처음 로드맵을 쓴다
  u.chainWorse = ((p) => [at(p), lost(p)])(run(CH, [...core("M", "K", "Q"), one("N", "O"), { ...one("Y", "Z"), id: "택일 2" }], { table: { ...rare, Z: rare.O }, o: { ...till, cap: 6 } }));
  // 빠진 과목이 다섯까지일 때만 해 본다: 안 열리는 과목 넷이나 다섯이 함께 빠지는 학생
  u.chainMany = [4, 5].map((n) => { const gone = ["G1", "G2", "G3", "G4", "G5"].slice(0, n), p = run([...CH, ...gone.map((c) => [c, c, 2, "1", 4])], [...core("M", "K", ...gone), one("N", "O")], { table: { ...rare, ...Object.fromEntries(gone.map((c) => [c, rare.O])) }, o: till }); return [at(p).N || null, p.left.length]; });
  // 12-8-3. 이름 2 가 이름 1 과 같은 학기나 그 앞에 놓였을 때(update279): 1 은 2-2 에만 열리고, 2 가 갈 3-1 은 M 이 막고 있다. M 을 비키게 하고 2 를 뒤로 보낸다.
  // M 이 권장 선이수 S 의 뒤에 있으면 비키지 않고, 2 에 연습이 딸려 있으면 떼지 않는다. 끝의 둘은 2 가 2-2 에만 열려 1 을 앞으로 옮기는 학생: 2-1 을 막은 M 이 3-1 로 간다(2 에 연습이 딸려 있어도)
  const NO = [["A1", "가어 1", 2, "2", 0], ["A2", "가어 2", 2, "12", 1], ["A2L", "가어 2 연습", 2, "12", 4, "전필", 1], ["M", "엠", 3, "12", 1], ["S", "에스", 2, "2", 3]], hint = { links: { M: [{ code: "S", kind: "recommended" }] } };
  const FR = [["B1", "나어 1", 2, "12", 0], ["B2", "나어 2", 2, "2", 2], ["M", "엠", 2, "1", 0]];
  u.numbers = [run(NO, core("A1", "A2", "M"), { o: till }), run(NO, core("A1", "A2", "M", "S"), { pre: hint, o: till }), run(NO, core("A1", "A2", "A2L", "M"), { o: { ...till, from: "2026-2" } }), run(FR, core("B1", "B2", "M"), { o: till }),
    run([...FR, ["B2L", "나어 2 연습", 2, "2", 3, "전필", 1]], core("B1", "B2", "B2L", "M"), { o: till })].map(at);
  // 12-8-4. 바로잡으면서 지키던 차례는 어기지 않는다(update279). 차례로: 2 의 뒤 과목 T(권장, 필수), 뒤 번호 3, 3 을 못 옮길 때의 2(1 의 뒤에 남는다), 이미 2 와 같은 학기인 T(막지 않는다), 1 에 딸린 연습
  const after2 = (kind) => ({ links: { T: [{ code: "A2", kind }] } }), KEEP = [...NO, ["T", "티", 3, "12", 2], ["A3", "가어 3", 3, "1", 3], ["Z", "제트", 3, "2", 2]], DD = [["D1", "다어 1", 1, "12", 0], ["D2", "다어 2", 2, "12", 1], ["D3", "다어 3", 2, "2", 2], ["K", "케이", 2, "1", 1]];
  u.numbersKeep = [run(KEEP, core("A1", "A2", "M", "T"), { pre: after2("recommended"), o: till }), run(KEEP, core("A1", "A2", "M", "T", "Z"), { pre: after2("required"), o: { ...till, to: "2027-2" } }), run(KEEP, core("A1", "A2", "M", "A3"), { o: till }),
    run(DD, core("D1", "D2", "D3", "K"), { o: till }), run([...NO, ["T", "티", 2, "2", 2]], core("A1", "A2", "M", "T"), { pre: after2("recommended"), o: till }), run([...FR, ["B1L", "나어 1 연습", 2, "12", 3, "전필", 1]], core("B1", "B1L", "B2", "M"), { o: till })].map(at);
  // 비키는 과목은 계절학기로 보내지 않는다(2-1 은 격년 과목 H1 이 막고 있어서 U 가 갈 곳은 여름뿐이다)
  const odd = [2, "010101", "000000", "전필"], SU = [["A1", "가어 1", 2, "2", 0], ["A2", "가어 2", 2, "12", 1], ["U", "유", 3, "1", 1], ["H1", "에이치", 2, "1", 1]];
  u.numbersStay = at(run(SU, core("A1", "A2", "U", "H1"), { table: { H1: odd, U: [3, "111111", "000000", "전필", "111111", "000000"] }, o: { ...till, seasonal: true, now: "2025-2" } }));
  // 갈 학기가 그사이 비었으면 바로 간다: 2-2 를 막은 X(6학점)는 N 을 넣느라 이미 1-1 로 갔다. 이름 1 은 이름 2 의 바로 앞이 아니어도 그 앞으로 간다(2 는 격년이라 2-2 뿐이다)
  const FF = [["F1", "바어 1", 2, "1", 0], ["F2", "바어 2", 1, "2", 1], ["X", "엑스", 2, "12", 1, "전필", 6], ["N", "엔", 2, "2", 3], ["O", "오", 2, "1", 3]], even = [2, "000000", "010101", "전필"], track = (at) => ({ programs: { w: at } });
  u.numbersFree = [run(FF, [...core("F1", "F2", "X"), one("N", "O")], { table: { N: even }, o: { to: "2026-2", cap: 6, tracks: track({ X: ["2-2"] }) } }),
    run(FR, core("B1", "B2", "M"), { table: { B2: even }, o: { from: "2026-1", to: "2028-1", tracks: track({ B1: ["3-2"] }) } })].map(at);
  // 둘을 같이 옮겨야 하는 짝(4학년부터 짠다): 2 는 4-2 를 막은 K 때문에 5-2 로, 3 은 1 과 같은 4-1 로 갔다. 2 를 당기고 3 을 그 뒤 5-1 로. 5-1 을 막은 L 이 권장 선이수 S 의 뒤라 못 비키면 2 와 K 도 도로 제자리다
  const GG = [["G1", "사어 1", 2, "1", 0], ["G2", "사어 2", 2, "2", 1], ["K", "케이", 1, "2", 1, "전필", 5], ["L", "엘", 3, "1", 2], ["S", "에스", 2, "2", 3], ["G3", "사어 3", 3, "1", 2]], four = { from: "2028-1", to: "2029-2" };
  u.numbersBoth = [run(GG, core("G1", "K", "G2", "L", "G3"), { o: { ...four, tracks: track({ L: ["5-1"] }) } }), run(GG, core("G1", "K", "G2", "L", "S", "G3"), { pre: { links: { L: [{ code: "S", kind: "recommended" }] } }, o: four }),
    run([...GG, ["G3L", "사어 3 연습", 3, "1", 4, "전필", 1]], core("G1", "K", "G2", "L", "G3", "G3L"), { o: { ...four, tracks: track({ L: ["5-1"] }) } })].map((p) => [at(p), p.moveTo("G2").find((x) => x.here).term, p.terms.map((t) => t.credits)]);
  // 과목을 바꿀 때는 나머지가 제자리에 있는 것이 먼저라 바로잡지 않는다(A0 을 A2 로 바꾼다)
  const PX = [["A0", "에이", 2, "12", 4], ...NO];
  u.numbersSwap = [{}, { A2: "A0" }].map((swaps) => at(run(PX, [...core("A1", "M"), one("A0", "A2")], { o: { ...till, swaps } })));
  // 12-9. 전공 학점을 채우는 전선: 남은 학기에 열리는 것부터, 새로 들을 필수 선이수가 있는 것은 맨 뒤(그래도 쓰면 그 선이수도 넣는다)
  const EL = [["E1", "이일", 2, "12", 0, "전선"], ["E2", "이이", 3, "12", 1, "전선"], ["E3", "이삼", 3, "2", 2, "전선"], ["Z", "제트", 1, "12", 3, "전필"]], fill = (n) => [{ id: "전공 학점", type: "other", min_credits: n, sum: { of: "major" } }];
  const hard = { links: { E1: [{ code: "Z", kind: "required" }] } };
  u.electives = [run(EL, fill(3), { pre: hard }), run(EL, fill(9), { pre: hard }), run(EL, fill(3), { pre: hard, took: ["Z"], o: { from: "2025-2" } }), run(EL, fill(6), { pre: hard, o: { from: "2028-1", to: "2028-1" } })].map((p) => [Object.keys(at(p)).sort(), lost(p)]);
  // 12-10. 권장 학년 뒤로 열리는 학기가 없으면(격년) 가장 가까운 앞 학기. 이론과 그 연습은 목표 학점을 넘겨도 한 학기에. 교양의 이론과 실험은 권장 학기가 달라도(update299), 전공은 권장 학기대로
  const BI = [["J4", "제이", 4, "1", 0]], TH = [["T", "양자", 3, "1", 0], ["TL", "양자 연습", 3, "1", 1], ["U", "유", 3, "1", 2]];
  u.near = [at(run(BI, core("J4"), { table: { J4: [4, "010101", "000000", "전필"] }, o: { from: "2026-1", to: "2029-2", entryYear: 2026 } })), at(run(TH, core("T", "TL", "U"), { grad: 24 })),
    ...["교양", "전필"].map((cls) => at(run([["P", "물리학 1", 1, "12", 0, cls], ["PL", "물리학실험 1", 1, "12", 1, cls, 1]], core("P", "PL"), { o: { tracks: { programs: { w: { P: ["2-1"], PL: ["3-2"] } } } } })))];
  // 12-11. 출처 줄: 과목에 걸린 조건은 로드맵에 그 앞뒤 과목이 다 있을 때만, 정보 화면(과정 없음)은 다
  const book = { programs: {}, prereqs: [{ id: "rules", source: "가 편람", links: { X: [{ code: "A", kind: "required" }] }, programs: { q: { Y: [{ code: "B", kind: "recommended" }] } } }, { source: "나 안내", programs: { w: { X: [{ code: "B", kind: "recommended" }] } } }] };
  const lines = (pids, o) => R.roadmapSources(null, book, pids, o).map((x) => x.text);
  u.sources = [lines(null), lines(["w"], { codes: ["X", "A"] }), lines(["w"], { codes: ["X", "B"] }), lines(["q"], { codes: ["Y", "B"] }), run(XA, core("X", "A"), { pre: link({}) }).sources.map((x) => x.text), run(XA, core("X", "B"), { pre: link({ kind: "recommended" }) }).sources.map((x) => x.text)];
  // 13. update190(백엔드 12/15 전수 확인): 넣은 과목을 다 들으면 줄이 차게 고른다
  const w = (out.u190 = {});
  {
    const EX = ["A1", "A2", "A3", "B1", "B2", "B3", "C1", "C2"].map((c, i) => [c, c, 2 + (i % 3), "12", i % 5, "전선"]), cs = (...codes) => codes.map((c) => ({ code: c, name: c, credits: 3 }));
    const G = (name, codes, o = {}) => ({ name, courses: cs(...codes), ...o }), grouped = (groups, o = {}, e = {}) => ({ id: "분야", type: "distribution", courses: [...new Set(groups.flatMap((g) => g.courses.map((c) => c.code)))], extra: { groups, ...e }, ...o });
    const picked = (reqs, o = {}, courses = EX) => Object.keys(at(run(courses, reqs, { grad: 3, ...o }))).sort().join(" "), AB = [G("가", ["A1", "A2", "A3"]), G("나", ["B1", "B2", "B3"])];
    // 13-1. 분야로 나뉜 전공 줄: 트랙 하나에서 6학점, 분야마다 하나, 덧붙은 조건(also), 한 분야에서 둘 이상. 들은 과목이 있는 분야부터
    w.groups = [picked([grouped(AB.map((g) => ({ ...g, min_credits: 6 })), {}, { min_groups: 1 })]), picked([grouped(AB.map((g) => ({ ...g, min_credits: 6 })), {}, { min_groups: 1 })], { took: ["B3"] }),
      picked([grouped(AB.map((g) => ({ ...g, min_count: 1 })), { min_count: 2 })]), picked([grouped([G("목록", ["A1", "A2", "A3", "B1", "B2", "B3"]), G("꼭", ["B3"], { min_count: 1, also: true })], { min_credits: 6 })]),
      picked([grouped(AB, { min_count: 3 }, { min_in_one_group: 2 })])];
    // 13-1-1. 채울 과목이 남지 않은 전공 줄(update288): L 을 들었으면 이제 B1, B2, B3 을 들을 수 없다. 들을 수 있는 과목은 넣고 그 줄을 알린다. 다 채울 수 있으면 알리지 않는다
    const EXL = [...EX, ["L", "엘", 2, "12", 0, "전선"], ["Z", "제트", 2, "", 0, "전선"]], no = (...codes) => ({ links: { L: codes.map((code) => ({ code, kind: "order" })) } });
    const told = (reqs, gone = ["B1", "B2", "B3"], took = ["L"]) => { const p = run(EXL, reqs, { grad: 3, took, pre: no(...gone) }); return [Object.keys(at(p)).sort().join(" "), ...p.notes.map((x) => x.row)]; };
    const each = grouped(AB.map((g) => ({ ...g, min_count: 1 })), { min_count: 3 }), some = (n, ...codes) => ({ id: "목록", type: "major_elective", min_count: n, courses: codes }), half = (r) => ({ ...r, status: "부분" });
    w.told = {
      each: [told([each], ["B1", "B2", "B3"], []), told([each], ["B1", "B2"]), told([each])],
      tracks: [told([grouped(AB.map((g) => ({ ...g, min_credits: 6 })), {}, { min_groups: 1 })]), told([grouped(AB.map((g) => ({ ...g, min_credits: 6 })), {}, { min_groups: 2 })])],
      together: [told([grouped([G("가", ["A1"]), AB[1]], { min_count: 1 }, { min_in_one_group: 2 })], ["B1"]), told([grouped([G("가", ["A1"]), AB[1]], { min_count: 1 }, { min_in_one_group: 2 })])],
      also: [told([grouped([G("목록", ["A1", "A2", "B1"]), G("꼭", ["B3"], { min_count: 1, also: true })], { min_credits: 6 })], ["B1"]), told([grouped([G("목록", ["A1", "A2", "B1"]), G("꼭", ["B3"], { min_count: 1, also: true })], { min_credits: 6 })])],
      list: [told([some(2, "B1", "B2", "A1")], ["B1"]), told([some(2, "B1", "B2", "A1")]), told([{ ...some(1, "B1", "A1"), min_count: undefined, min_credits: 6 }])],
      must: [told(core("A1", "B1"), []), told(core("A1", "B1")), told(core("B1", "B2"))],
      unsure: [told([half(some(2, "B1", "B2", "A1"))]), told([half(some(2, "A1", "Z"))]), told([half(some(3, "A1", "B1", "Z"))])],
    };
    // 13-2. 겹치는 줄: 작은 줄이 큰 줄 안에 들면 같은 과목으로 둘을 채우고, 함께 셀 수 없는 두 줄에는 다른 과목을 고른다
    const one2 = (id, n, ...codes) => ({ id, type: "major_elective", min_count: n, courses: codes });
    w.rows = [picked([one2("큰 줄", 3, "A1", "A2", "A3", "B1", "C2"), one2("작은 줄", 1, "B1", "C2")]), picked([one2("가", 1, "A1", "A2"), one2("나", 1, "A1", "B2")])];
    // 13-3. 전선만 세는 합(전공선택 6학점)은 넣은 전필을 빼지 않는다
    const CORE = [["K1", "K1", 1, "12", 0], ["K2", "K2", 1, "12", 1], ["K3", "K3", 1, "12", 2]], only = { id: "전공선택", type: "major_elective", min_credits: 6, sum: { of: "major", cls: ["전선"] } };
    const el = run([...CORE, ...EX], [...core("K1", "K2", "K3"), only], { grad: 15 });
    w.electives = el.terms.flatMap((t) => t.courses).filter((c) => c.cls === "전선").length;
    // 13-4. 교양: 한 분야의 과목을 다 들어야 하면 그 과목은 과목으로, 나머지는 자리로. 갈래를 고르는 줄은 자리, 갈래가 하나뿐이면 과목. 전공 줄이 대신 채운 교양은 자리를 두지 않는다(그 자리에 인정될 뿐인 or_codes 는 둔다)
    const GE = [["W1", "글쓰기 1", 1, "12", 0, "교양", 2], ["W2", "글쓰기 2 가", 1, "12", 1, "교양", 2], ["W3", "글쓰기 2 나", 1, "12", 2, "교양", 2], ["D1", "건축이론", 2, "12", 3, "전필"]];
    const g2 = (name, ...codes) => ({ name, min_count: 1, courses: codes.map((c) => ({ code: c, name: GE.find((x) => x[0] === c)[1], credits: GE.find((x) => x[0] === c)[6] || 3 })) });
    const write = (...more) => ({ id: "글쓰기", type: "ge", min_count: 2, courses: ["W1", "W2", "W3", ...more], extra: { groups: [g2("글쓰기 1", "W1"), g2("글쓰기 2", "W2", "W3", ...more)] } });
    const way = (...codes) => ({ name: codes.join("+"), codes, courses: cs(...codes) }), ways = (...ps) => ({ id: "수학", type: "ge", min_count: 1, courses: ["W1", "W2", "W3"], extra: { paths: ps } });
    const also = write(); // 사범대: 대학 글쓰기 2 는 학과의 논술 과목으로 대신할 수 있다
    Object.assign(also.extra.groups[1].courses[0], { alt_codes: ["D1"], or_codes: ["D1"] });
    w.ge = [run(GE, [write()]), run(GE, [ways(way("W1", "W2"), way("W3"))]), run(GE, [ways(way("W1", "W2"))]), run(GE, [{ ...write("D1"), shares: ["전공필수"] }, ...core("D1")]), run(GE, [{ ...also, shares: ["전공필수"] }, ...core("D1")])]
      .map((p) => [Object.keys(at(p)).sort().join(" "), p.terms.flatMap((t) => t.slots.filter((s) => s.kind === "ge")).map((s) => s.credits)]);
    // 13-5. 교직 학점 합: 교직 줄의 과목을 다 넣으면 차면 알리지 않고, 모자라면 알린다
    const TE = [["T1", "교육심리", 2, "12", 0, "교직", 2], ["T2", "교육사회", 2, "12", 1, "교직", 2]], teach = (n) => [{ id: "교직이론", type: "other", credit: "general", min_count: 2, courses: ["T1", "T2"] }, { id: "교직", type: "other", min_credits: n, sum: { of: "cls", cls: ["교직"] } }];
    w.teaching = [4, 6].map((n) => run(TE, teach(n)).notes.map((x) => x.row));
  }
  // 12-12. 레포 자료 모두: 로드맵에 넣은 과목의 필수 선이수는 다 앞에 있고(없으면 넣었다), 거꾸로 금지도 지킨다. 글쓰기 1, 2 를 고르는 자리는 한 학기에 하나
  const W = (f) => join("web", "data", f), map = read(W("requirements/course_map.json")), areas = read(W("requirements/ge_areas.json")), common = read(join("data", "requirements", "common.json")), tracks = read(join("data", "requirements", "tracks.json"));
  const real = { offers: R.offerTable(past(read(join("data", "requirements", "offers.json")))), basis: { 1: parseCourses(read(W("semesters/2026-1.json"))), 2: parseCourses(read(W("semesters/2026-2.json"))) }, tracks };
  { // 13-1-2. 정치-경제-철학 연계전공(update288): 미시경제이론과 거시경제이론을 들으면 경제원론 1, 2 를 들을 수 없어 핵심 교과목의 경제학부 과목이 남지 않는다
    const list = [["p-b13fbed6", "parallel"], ["p-6861092c", "minor"]].map(([id, role]) => { const program = read(W(`requirements/programs/${id}.json`)); return { program, role, entryYear: 2024, version: R.pickVersionFor(program, { entryYear: 2024 }).version }; });
    const as = R.buildSameCourse(map, list.map((x) => x.program)), ECON = { 200.105: "경제원론 1", 200.106: "경제원론 2", 212.201: "미시경제이론", 212.202: "거시경제이론" };
    w.ppe = [[], ["212.201"], ["212.201", "212.202"], ["200.105", "212.201", "212.202"]].map((codes) => {
      const view = R.gradView({ picks: list, records: codes.map((code) => ({ code, name: ECON[code], credits: 3, cls: "전선", dept: "경제학부", level: "학사", grade: "A0", term: "2026-1" })), sameCourse: as, areas, common });
      return R.planRoadmap(view.plan, { from: "2027-1", to: "2028-2", entryYear: 2024, ...real, fits, cap: 21, earned: view.total, total: 130, taken: view.taken, sameCourse: as }).notes.some((x) => x.row === "ppe-l-core");
    });
  }
  u.repo = { plans: 0, links: 0, broken: [], writing: [], named: [], early: [] };
  Object.assign(w, { still: [], asked: [] }); // 13-6. 레포 자료 모두: 로드맵대로 다 들은 학생의 전공 쪽 줄. 학점이 모자라면 전공 자리로 채울 만큼인지 본다
  for (const x of share(read(W("requirements/index.json")).programs.filter((y) => y.kind === "major"))) for (const year of [2022, 2026]) {
    const p = read(W(`requirements/programs/${x.id}.json`)), v = R.pickVersionFor(p, { entryYear: year }).version;
    if (!v) continue;
    const as = R.buildSameCourse(map, [p]), years = R.roadmapYears(p, common).years, from = `${year}-1`;
    const view = R.gradView({ picks: [{ program: p, version: v, role: "single", entryYear: year }], records: [], sameCourse: as, areas, common });
    const got = R.planRoadmap(view.plan, { from, to: R.defaultRoadmapTarget(year, from, { years }), entryYear: year, ...real, fits, cap: 21, earned: 0, taken: [], sameCourse: as });
    const where = new Map(got.terms.flatMap((t, i) => t.courses.map((c) => [as(c.code), i])));
    u.repo.plans += 1;
    const last = got.terms[got.terms.length - 1].term, deptOf = new Map([...real.basis[1], ...real.basis[2]].map((c) => [as(c.id), c.dept]));
    const records = [...got.terms.flatMap((t) => t.courses.map((c) => ({ ...c, term: t.term }))), ...got.left.map((c) => ({ ...c, term: last }))].map((c) => ({ code: c.code, name: c.name, credits: c.credits, grade: "A0", term: c.term, cls: c.cls, dept: deptOf.get(as(R.plainCode(c.code))) || "" }));
    const then = R.gradView({ picks: [{ program: p, version: v, role: "single", entryYear: year }], records, sameCourse: as, areas, common }).plan[0].rows, was = new Map(view.plan[0].rows.map((r) => [r.id, r.state]));
    const room = got.slotsLeft.major + got.terms.flatMap((t) => t.slots).filter((s) => s.kind === "major").reduce((s, y) => s + y.credits, 0);
    const picks = (id) => got.terms.flatMap((t) => t.slots).filter((s) => s.row === id && (s.kind === "ge" || (s.kind === "free" && s.options))).reduce((s, y) => s + y.credits, 0); // 교과인증과정 트랙의 자리(update246), 의예과의 예체능 자리(update280)
    for (const r of then) {
      if (r.type === "ge" || was.get(r.id) !== "remaining" || r.state === "met" || got.notes.some((n) => n.row === r.id) || (r.short && r.short.unit === "학점" && (room >= r.short.left || picks(r.id) >= r.short.left))) continue;
      (r.state === "check" ? w.asked : w.still).push([x.program, year, r.id, r.reason || null]);
    }
    for (const c of got.terms.flatMap((t) => t.courses)) if (c.name === c.code || !c.credits) u.repo.named.push(`${x.program} ${year} ${c.code}`);
    // 15-5. 권장 학년(이수표준형태, 없으면 편람 학년)보다 두 학년 넘게 이른 과목
    const table = Object.fromEntries([tracks, ...(tracks.more || [])].flatMap((y) => Object.entries(y.programs[x.id] || {})).map(([k, ks]) => [as(k), ks]));
    for (const t of got.terms) for (const c of t.courses) {
      const k = as(R.plainCode(c.code)), nth = c.code === R.plainCode(c.code) ? 0 : Number(c.code.slice(-1)) - 1, at = (table[k] || [])[nth], grade = at ? Number(at[0]) : table[k] ? null : (real.offers(R.plainCode(c.code)) || {}).grade;
      if (grade && c.cls !== "교양" && grade - t.grade >= 2) u.repo.early.push(`${x.program} ${c.name}`);
    }
    for (const [b, ps] of R.trackPrereqs(tracks, [x.id], as, year)) {
      if (!where.has(b)) continue;
      const groups = new Map();
      ps.forEach((q, i) => groups.set(q.any ?? i, [...(groups.get(q.any ?? i) || []), q]));
      for (const g of groups.values()) {
        if (g[0].kind === "recommended" || (g[0].from && got.terms[where.get(b)].term < g[0].from)) continue;
        const here = g.map((q) => where.get(as(q.code))).filter((i) => i != null);
        if (!here.length && (g[0].kind === "order" || (g[0].any != null && g.length === 1))) continue;
        u.repo.links += 1;
        if (!here.some((i) => i < where.get(b) || (g[0].with && i === where.get(b)))) u.repo.broken.push(`${x.program} ${year} ${b} ← ${g.map((q) => q.code).join("/")}`);
      }
    }
    const titled = (c) => (real.basis[1].find((y) => as(y.id) === as(c)) || { name: "" }).name;
    for (const t of got.terms) for (const s of t.slots) if (s.count > 1 && (s.options || []).includes("F11.101") && s.options.every((c) => !titled(c) || titled(c).startsWith("대학 글쓰기"))) u.repo.writing.push(`${x.program} ${year} ${t.term}`);
  }
}
// 14. 과목 옮기기(update193, 사용자 12/15 '로드맵에서 과목 꾹 눌러서 옮길 수 있도록', '나. 놓게 하고 경고만 보이기')
if (Number(part) === Number(parts) - 1) {
  const got = (p) => ({ terms: p.terms.map((t) => [t.term, t.courses.map((c) => c.code), t.slots.map((s) => `${s.kind}${s.credits}`), t.credits]), moved: p.moved, left: p.left.map((x) => x.code), ok: p.ok });
  const mv = (moves, o = {}) => got(plan({ ...o, moves })), small = { cap: 12, earned: 82 };
  const planK = (o) => R.planRoadmap([{ program, version, role: "single", rows: rowsK }], { from: "2027-1", to: "2028-2", entryYear: 2025, offers, basis, fits, cap: 18, earned: 70, prereqs, ...o });
  const ways = (p, code) => { const w = p.moveTo(code); return w && w.map((x) => [x.term, x.here, x.home, x.reasons.map((r) => [r.reason, r.with])]); };
  const v = out.moves = { base: got(p1), empty: mv({}), ghost: mv({ ZZZ: "2027-1", A: "2026-2", B: "2030-1", C: "2027-1" }), // 모르는 과목, 지난 학기, 목표보다 뒤, 원래 학기
    closed: mv({ A: "2027-2" }), both: [mv({ A: "2028-2", D: "2027-1" }), mv({ D: "2027-1", A: "2028-2" })], small: got(plan(small)), room: mv({ C: "2028-1" }, small), full: mv({ X1: "2027-2" }, small),
    clash: got(planK({ moves: { K: "2027-1" } })), lost: mv({ H: "2027-2" }), ways: { A: ways(p1, "A"), D: ways(p1, "D"), H: ways(p1, "H"), ZZZ: ways(p1, "ZZZ"), then: ways(plan({ moves: { A: "2027-2" } }), "A") } };
  // 14-1. 이어진 과목: 까닭은 걸리는 과목마다 하나씩이고, 옮겨서 앞뒤가 뒤집힌 선이수도 after 와 must 에 남는다('선이수 OO' 태그는 앞 학기 것만)
  const two = new Map([["D", [{ code: "A", kind: "required" }, { code: "C", kind: "required" }]], ["X1", [{ code: "A", kind: "required" }, { code: "B", kind: "recommended" }]]]);
  v.tied = [{}, { D: "2027-1" }, { A: "2028-2" }, { B: "2028-2" }].map((moves) => {
    const p = plan({ prereqs: two, moves }), c = Object.fromEntries(p.terms.flatMap((t) => t.courses.map((x) => [x.code, [t.term, x.after, x.must, x.tags]])));
    return { D: c.D, X1: c.X1, reasons: p.moved.map((x) => [x.code, x.reasons.map((r) => [r.reason, r.with])]) };
  });
  // 14-2. 외국어 진행 강좌: 안 열리는 학기로 옮긴 과목도 전처럼 세고(A), 줄을 채우려고 넣은 과목(GB)도 옮길 수 있다. 열리지만 외국어 분반이 없는 학기로 옮기면(C) 그만큼 새로 채우고, 그때 들어온 과목(M9)은 옮길 수 없다.
  // 교양 자리에 넣은 과목은 외국어 분반이 없는 학기로도 옮긴다(both 는 1학기에 한국어 분반만 있는 GB, update298)
  const cF = (id, name, cls, day) => [id, name, cls === "교양" ? "교양학과" : "가학과", 3, cls, "학사", [["001", "", "", [[day, 540, 615, "1", ""]]]]], books = (...xs) => parseCourses({ courses: xs });
  const rowsF = [{ id: "core", type: "major_required", name: "전공필수", state: "remaining", need: { count: 1, credits: 3 }, have: { count: 0, credits: 0 }, missing: [m("C")] },
    { id: "geopt", type: "ge", name: "고르는 교양", state: "remaining", need: { count: 1, credits: 3 }, have: { count: 0, credits: 0 }, missing: [m("GA"), m("GB")], short: { unit: "과목", left: 1 } }, { ...fl(2, 1), foreignLeft: { ...fl(2, 1).foreignLeft, exclude: [] } }];
  const versionM = { ...versionF, requirements: [...versionF.requirements, { id: "geopt", type: "ge" }] };
  const planM = (moves, both = false) => R.planRoadmap([{ program, version: versionM, role: "single", rows: rowsF }], { from: "2027-1", to: "2028-2", entryYear: 2025, fits, cap: 18, earned: 115, moves,
    offers: R.offerTable({ years: [2021, 2026], courses: { C: [3, "111111", "111111", "전필"], GA: [1, "111111", "111111", "교양"], GB: [1, both ? "111111" : "000000", "111111", "교양"], M9: [3, "000000", "111111", "전선"] } }),
    basis: { 1: books(cF("C", "다과목", "전필", 0), cF("GA", "교양가", "교양", 1), ...(both ? [cF("GB", "교양나", "교양", 2)] : [])), 2: books(cF("C", "다과목", "전필", 0), cF("GA", "교양가", "교양", 1), cF("GB", "교양나", "교양", 2), cF("M9", "엠구", "전선", 3)) },
    lectureLang: { terms: { "2026-1": { C: "001" }, "2026-2": { GB: "001", M9: "001" } } } });
  const seen = (p) => ({ at: Object.fromEntries(p.terms.flatMap((t) => t.courses.map((c) => [c.code, [t.term, Boolean(c.foreign)]]))), left: p.foreignLeft.length, marked: p.terms.flatMap((t) => t.slots.filter((s) => s.foreign).map((s) => s.credits)), moved: p.moved.map((x) => [x.code, x.from, x.to, x.reasons.map((r) => r.reason)]),
    can: ["C", "GB", "M9"].map((c) => { const w = p.moveTo(c); return w && w.map((x) => x.reasons.map((r) => r.reason).join()); }) });
  v.foreign = { listed: [planF(fl(2, 1), LLF), planF(fl(2, 1), LLF, { moves: { A: "2027-2" } })].map(seen), base: seen(planM({})), open: seen(planM({ GB: "2028-2" })), closed: seen(planM({ GB: "2027-1" })), lost: seen(planM({ C: "2027-2" })),
    both: seen(planM({}, true)), plain: seen(planM({ GB: "2027-1" }, true)),
    // 외국어 진행 강좌 줄이 둘이고 일반선택 자리는 하나: 한 줄이 표시한 자리를 다른 줄은 한 번만 센다. 과목을 옮겨도 남은 수가 같다
    shared: [{}, { A: "2027-2" }].map((moves) => R.planRoadmap([{ program, version: { ...versionF, requirements: [...versionF.requirements, { ...versionF.requirements.at(-1), id: "fl2" }] }, role: "single", rows: [...rows, fl(3, 0), { ...fl(3, 0), id: "fl2" }] }],
      { from: "2027-1", to: "2028-2", entryYear: 2025, offers, basis, fits, cap: 18, earned: 85, prereqs, lectureLang: { terms: {} }, moves }).foreignLeft.map((x) => [x.row, x.left])) };
  // 14-3. 레포 자료: 앞 학기를 들은 학생과 신입생의 과목을 여섯 번씩 이어서 옮긴다
  const common = read(join("data", "requirements", "common.json")), lectureLang = past(read(join("data", "requirements", "lecture_lang.json"))), book = (s) => parseCourses(read(W(`semesters/${s}.json`)));
  const real = { offers: R.offerTable(past(read(join("data", "requirements", "offers.json")))), basis: { 1: book("2026-1"), 2: book("2026-2"), S: book("2026-S"), W: book("2025-W") }, tracks: read(join("data", "requirements", "tracks.json")), seasonal: true, lectureLang, fits, cap: 18 };
  const r = v.repo = { moves: 0, reasons: {}, foreign: 0, led: 0, bad: [] };
  const TWIN = { "F33.108": "F33.106L", "F33.109": "F33.107L", "F34.106": "F34.103L" }, twins = (a, b) => [[a, b], [b, a]].some(([t, l]) => l === `${t}L` || TWIN[t] === l); // 교양 이론과 그 실험, 연습(update283)
  for (const [id, year, done] of [["p-d65d42a1", 2025, 3], ["p-18cd75ef", 2025, 0], ["life-sciences", 2024, 0], ["chem-bio-eng", 2026, 2]]) {
    const p = read(W(`requirements/programs/${id}.json`)), ver = R.pickVersionFor(p, { entryYear: year }).version, as = R.buildSameCourse(courseMap, [p]), years = R.roadmapYears(p, common).years;
    const make = (from, records) => {
      const view = R.gradView({ picks: [{ program: p, version: ver, role: "single", entryYear: year }], records, sameCourse: as, areas: geAreas, common, lectureLang });
      return (moves) => R.planRoadmap(view.plan, { ...real, from, to: R.defaultRoadmapTarget(year, from, { years }), entryYear: year, earned: view.total, taken: view.taken, sameCourse: as, ...(moves ? { moves } : {}) });
    };
    let run = make(`${year}-1`, []), base = run();
    const reg = base.terms.filter((t) => !t.seasonal);
    if (done) { run = make(reg[done].term, reg.slice(0, done).flatMap((t) => t.courses.map((c) => ({ code: c.code, name: c.name, credits: c.credits, grade: "A0", term: t.term, cls: c.cls })))); base = run(); }
    const at = (q) => new Map(q.terms.flatMap((t) => t.courses.map((c) => [as(c.code), t.term]))), sum = (q) => q.terms.reduce((s, t) => s + t.credits, 0) + q.left.reduce((s, c) => s + (c.credits || 0), 0) + Object.values(q.slotsLeft).reduce((s, n) => s + n, 0);
    const home = at(base), keys = [...home.keys()].filter((k) => base.moveTo(k)), moves = {}, say = (what, more) => r.bad.push([p.program, what, more]);
    r.foreign += base.terms.flatMap((t) => t.courses).filter((c) => c.foreign).length;
    let now = base;
    for (let k = 0; k < 6; k++) {
      const key = keys[(k * 7 + 3) % keys.length], all = now.moveTo(key).filter((w) => !w.here), to = all[(k * 5 + 1) % all.length];
      if (to.home) delete moves[key]; else moves[key] = to.term;
      now = run(moves);
      r.moves += 1;
      const here = at(now), m = now.moved.find((x) => as(x.code) === key), led = new Map(now.moved.filter((x) => !(as(x.code) in moves)).map((x) => [as(x.code), x.to])), code = (c) => base.terms.flatMap((t) => t.courses).find((x) => as(x.code) === c).code;
      for (const [c, t] of home) if (here.get(c) !== (moves[c] || led.get(c) || t)) say("자리", [c, moves[c] || t, here.get(c)]); // 옮긴 과목은 그 학기에, 나머지는 원래 학기에
      for (const [c, t] of led) if (!Object.entries(moves).some(([k, to]) => to === t && twins(code(k), code(c)) && home.get(k) === home.get(c))) say("따라온 과목", [c, t]); // 한 학기에 있던 이론과 실험, 연습만 따라온다(update283)
      r.led += led.size;
      for (const t of now.terms) { const s = t.slots.reduce((n, x) => n + x.credits, 0); if (s && t.credits > (t.seasonal ? 9 : 18)) say("최대 학점", [t.term, t.credits, s]); } // 자리 때문에 최대 학점을 넘는 학기는 없다
      if (sum(now) !== sum(base)) say("학점 합", [sum(base), sum(now)]);
      const mates = now.moved.filter((x) => led.has(as(x.code)) && x.to === to.term && twins(x.code, code(key))), torn = now.parted.find((x) => as(x.code) === key), told = (xs) => [...new Set(xs.map((x) => `${x.reason} ${x.with}`))].sort().join();
      if (now.moved.length - led.size !== Object.keys(moves).length || (to.home ? m : told([...m.reasons, ...mates.flatMap((x) => x.reasons), ...(torn ? [{ reason: "parted", with: torn.with }] : [])]) !== told(to.reasons))) say("까닭", [key, to, m]); // 옮기기 전에 알려 준 까닭은 그 과목과 따라온 짝의 것을 합친 것이고, 떨어지면 그것도(update299)
      if (JSON.stringify(run(Object.fromEntries(Object.entries(moves).reverse()))) !== JSON.stringify(now)) say("차례", moves);
      for (const x of (m && m.reasons) || []) r.reasons[x.reason] = (r.reasons[x.reason] || 0) + 1;
    }
    if (JSON.stringify(run({})) !== JSON.stringify(base)) say("되돌리기");
  }
}
// 15. 전공선택 고르기와 여러 학기 수강하는 과목의 이어짐(update248)
if (Number(part) === 1 % Number(parts)) {
  const v = out.picks = {}, own = (id, name, credit = 3) => [id, name, "가학과", credit, "전선", "학사", [["001", "", "", [[0, 540, 615, "1", ""]]]]], codes = (p) => p.terms.flatMap((t) => t.courses.map((c) => c.code)).sort();
  // 15-1. 지어낸 학과: 두 전공이 학과 하나를 나눠 쓴다. 제 번호(S.)가 이웃 전공의 번호(W.)보다 먼저이고, 여러 학기 수강하는 S.R 은 학기마다 하나다. 사범대학이 아니면 교육론은 맨 뒤다
  const b15 = parseCourses({ courses: [own("S.1", "가과목"), own("S.2", "가교육론"), own("S.3", "다과목"), own("S.R", "실기", 1), own("W.1", "라과목"), own("W.2", "마과목")] });
  const o15 = R.offerTable({ years: [2021, 2026], courses: Object.fromEntries(["S.1", "S.2", "S.3", "S.R", "W.1", "W.2"].map((c) => [c, [3, "111111", "111111", "전선"]])) }), s15 = R.buildSameCourse({ repeat: { "S.R": 3 } });
  const v15 = { credits: { grad: 130 }, accept_prefixes: ["S.", "W."], requirements: [{ id: "total", type: "other", sum: { of: "major" } }] };
  const plan15 = (need, o = {}) => R.planRoadmap([{ program: { id: "s", program: "가전공", unit: "가학과", college: "가대학", depts: ["가학과"], code_prefixes: ["S."], ...o.program }, version: v15, role: "single",
    rows: [{ id: "total", type: "other", name: "전공 학점", state: "remaining", need: { count: null, credits: need }, have: { count: 0, credits: 0 }, short: { unit: "학점", left: need } }] }],
  { from: "2027-1", to: "2028-2", entryYear: 2025, offers: o15, basis: { 1: b15, 2: b15 }, fits: () => true, cap: 18, earned: 100, sameCourse: s15, taken: [], ...o });
  v.own = codes(plan15(12));
  v.teacher = codes(plan15(12, { program: { college: "사범대학" } }));
  const next = plan15(3, { taken: ["S.R"] }), alts = next.terms.flatMap((t) => t.courses.flatMap((c) => (c.alts ? c.alts.list.map((x) => x.code) : [])));
  v.next = [codes(next), [...new Set(alts)].sort()];
  // 15-2. 레포 자료: 앞 학기들을 로드맵대로 수강한 학생의 남은 로드맵(QA 12/25). rest: 그 뒤 쉰 학기 수
  const W = (f) => join("web", "data", f), book = (x) => parseCourses(read(W(`semesters/${x}.json`))), map = read(W("requirements/course_map.json")), areas = read(W("requirements/ge_areas.json")), common = read(join("data", "requirements", "common.json"));
  const base = { offers: R.offerTable(past(read(join("data", "requirements", "offers.json")))), basis: { 1: book("2026-1"), 2: book("2026-2"), S: book("2026-S"), W: book("2025-W") }, tracks: read(join("data", "requirements", "tracks.json")), fits, cap: 18, seasonal: true };
  const all = new Map([...base.basis[1], ...base.basis[2]].map((c) => [c.id, c]));
  const walk = (id, year, done, to, fail = null, o = {}) => {
    const program = read(W(`requirements/programs/${id}.json`)), picks = [{ program, version: R.pickVersionFor(program, { entryYear: year }).version, role: "single", entryYear: year }], same = R.buildSameCourse(map, [program]);
    const run = (records, from, goal, grade) => {
      const view = R.gradView({ picks, records, sameCourse: same, areas, common, teps: 4, currentTerm: "2026-2" });
      return R.planRoadmap(view.plan, { ...base, ...o, from, to: goal, entryYear: year, gradeAt: { grade, year: Number(from.slice(0, 4)) }, sameCourse: same, taken: view.taken, earned: view.total });
    };
    const past = run([], `${year}-1`, `${year + 3}-2`, 1).terms.filter((t) => !t.seasonal).slice(0, done);
    const records = past.flatMap((t) => t.courses.map((c) => { const code = R.plainCode(c.code), k = all.get(code); return { code, name: c.name, credits: c.credits, cls: c.cls || (k && k.cls) || "전선", dept: k ? k.dept : "", level: "학사", term: t.term, grade: c.name === fail && t === past[past.length - 1] ? "F" : "A0" }; }));
    return run(records, "2027-1", to, Math.floor(done / 2) + 1);
  };
  const names = (p) => p.terms.flatMap((t) => t.courses.map((c) => c.name)), termsOf = (p, name) => p.terms.filter((t) => t.courses.some((c) => c.name === name)).map((t) => t.term);
  const strings = [[2025, 4, "2028-2"], [2026, 2, "2029-2"], [2023, 6, "2027-2"]].flatMap(([year, done, to]) => [walk("p-63dea661", year, done, to), walk("p-63dea661", year, done, to, null, { tracks: null })]); // 권장 학기 자료가 없어도
  v.strings = strings.map((p) => names(p).filter((n) => /관악|호흡법/.test(n)));
  v.solo = [...new Set(strings.flatMap((p) => p.terms.flatMap((t) => t.courses.flatMap((c) => (c.alts ? c.alts.list.map((x) => x.code) : []))))) ].filter((c) => c.startsWith("M2183.000100")).length > 0;
  v.piano = [walk("p-085d9249", 2025, 3, "2029-2"), walk("p-085d9249", 2025, 3, "2029-1"), walk("p-085d9249", 2025, 4, "2029-2", "피아노실기")].map((p) => termsOf(p, "피아노실기"));
}
console.log(JSON.stringify(out));
