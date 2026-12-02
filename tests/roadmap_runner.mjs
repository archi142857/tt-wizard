// tests/test_roadmap.py 가 부른다: 로드맵(web/js/requirements.js planRoadmap, update171)을 손으로 만든 요건 줄과 편람으로 돌려 JSON 으로 낸다.
// 사례 1~3 은 가짜 자료, 사례 4 는 레포 자료(동물생명공학전공 가상의 3학년, 2026-1, 2026-2 편람, data/requirements/offers.json)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as R from "../web/js/requirements.js";
import { parseCourses, countFeasible } from "../web/js/engine.js";

const [, , root] = process.argv;
const read = (p) => JSON.parse(readFileSync(join(root, p), "utf8"));
const fits = (cs) => countFeasible(cs, { limit: 1 }).count > 0;
const out = {};

// 0. 작은 함수: 열린 해 읽기, 격년, 정규 학기 목록, 처음 목표 학기
const offers = R.offerTable({ years: [2021, 2026], courses: {
  A: [3, "111111", "000000", "전필"], B: [3, "000000", "001111", "전필"], C: [2, "111111", "111111", "전필"], D: [4, "000111", "000000", "전필"],
  E: [2, "000000", "111111", "전선"], F: [3, "000000", "111111", "전선"], G: [1, "000000", "111111", "전선"], H: [2, "110000", "000000", "전필"],
  J: [3, "000101", "000000", "전필"], K: [3, "111111", "000000", "전필"], X1: [3, "000000", "111111", "전선"], X2: [3, "000000", "111111", "전선"],
} });
out.offer = [R.offeredIn(offers("A"), 2027, 1), R.offeredIn(offers("A"), 2027, 2), R.offeredIn(offers("H"), 2027, 1),
  R.offeredIn(offers("J"), 2027, 1), R.offeredIn(offers("J"), 2028, 1), offers("B").years, offers("A").cls, offers("nope")];
out.terms = [R.regularTerms("2026-2", "2028-1"), R.regularTerms("2026-W", "2027-2"), R.regularTerms("2028-1", "2027-2")];
out.target = [R.defaultRoadmapTarget(2025, "2027-1"), R.defaultRoadmapTarget(2020, "2027-1"), R.defaultRoadmapTarget(null, "2027-1")];
out.targets = [R.roadmapTargets(2025, "2027-1"), R.roadmapTargets(null, "2027-1").length];
out.josa = ["유기화학 1", "물리화학 2", "동물생화학", "세포생물학", "반응공학", "화공열역학 3", "A"].map((w) => R.josaGwa(w));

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
const brief = (p) => ({ terms: p.terms.map((t) => [t.term, t.grade, t.half, t.credits, t.courses.map((c) => c.code), t.slots.map((s) => `${s.kind}:${s.name}:${s.credits}`)]),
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
  from: "2027-1", to: R.defaultRoadmapTarget(2025, "2027-1"), entryYear: 2025, offers: R.offerTable(read(join("data", "requirements", "offers.json"))),
  basis: { 1: parseCourses(read(W("semesters/2026-1.json"))), 2: parseCourses(read(W("semesters/2026-2.json"))) }, fits, cap: 18,
  earned: R.creditSummary(t.courses, [{ program: ab, version: abv, role: "single" }], { sameCourse: same }).total, taken: t.courses.map((c) => c.code), sameCourse: same });
out.real = { terms: real.terms.map((x) => [x.term, x.half, x.credits, x.courses.map((c) => c.code)]), left: real.left.map((x) => [x.code, x.reason]),
  slots: real.terms.reduce((s, x) => s + x.slots.length, 0), slotsLeft: real.slotsLeft };
console.log(JSON.stringify(out));
