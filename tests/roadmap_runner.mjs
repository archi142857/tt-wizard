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
// 목표 학점 = 넣을 것 모두 ÷ 학기 수. 목표 안에 자리가 없으면 상한 안에서
const P = { courses: ["P1", "P2", "P3", "P4"].map((id, k) => sec(id, `피과목${"가나다라"[k]}`, 3, "전필", "가학과", [[k, 540, 615, "1", ""]])) };
const offersP = R.offerTable({ years: [2021, 2026], courses: Object.fromEntries(["P1", "P2", "P3", "P4"].map((id) => [id, [1, "111111", "111111", "전필"]])) });
const rowsP = [{ id: "core", type: "major_required", name: "전공필수", state: "remaining", need: { count: 4, credits: 12 }, have: { count: 0, credits: 0 }, missing: ["P1", "P2", "P3", "P4"].map((c) => m(c)) }];
const planP = (to, total) => R.planRoadmap([{ program, version, role: "single", rows: rowsP }], { from: "2027-1", to, entryYear: 2025, offers: offersP,
  basis: { 1: parseCourses(P), 2: parseCourses(P) }, fits, cap: 18, earned: 0, total });
out.spread = [planP("2028-2", 12), planP("2027-2", 12), planP("2028-2", 40)].map((p) => [p.target, p.terms.map((t) => t.courses.map((c) => c.code).join("+")),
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
  from: "2027-1", to: R.defaultRoadmapTarget(2025, "2027-1"), entryYear: 2025, offers: R.offerTable(read(join("data", "requirements", "offers.json"))),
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
    offers: R.offerTable(read(join("data", "requirements", "offers.json"))), basis: { 1: parseCourses(read(W("semesters/2026-1.json"))), 2: parseCourses(read(W("semesters/2026-2.json"))) },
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
const pv = R.planRoadmap(gv.plan, { from: "2027-1", to: "2028-2", entryYear: 2025, offers: R.offerTable(read(join("data", "requirements", "offers.json"))),
  basis: { 1: parseCourses(read(W("semesters/2026-1.json"))), 2: parseCourses(read(W("semesters/2026-2.json"))) }, fits, cap: 18, earned: gv.total, taken: gv.taken, sameCourse: same });
out.viewPlan = { n: gv.plan.length, program: gv.plan[0].program.id, role: gv.plan[0].role, same: gv.plan[0].rows.map((r) => r.id).join() === direct.map((r) => r.id).join(),
  geView: geHave(gv.plan[0].rows), geDirect: geHave(direct), taken: gv.taken.includes("V30.101"), placed: pv.counts.placed > 0 };

// 7. 출처 줄(법무 12/3, update172): 고른 과정에 이수표준형태가 있으면 두 줄, 없으면 편람 줄만. tracks.json 그대로 넘겨도 programs 와 같다
const tracksFile = read(join("data", "requirements", "tracks.json"));
const realWith = (tracks) => R.planRoadmap([{ program: ab, version: abv, role: "single", rows: abRows }], {
  from: "2027-1", to: R.defaultRoadmapTarget(2025, "2027-1"), entryYear: 2025, offers: R.offerTable(read(join("data", "requirements", "offers.json"))),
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
const realOpts = (o) => ({ from: "2027-1", to: R.defaultRoadmapTarget(2025, "2027-1"), entryYear: 2025, offers: R.offerTable(read(join("data", "requirements", "offers.json"))),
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
  none: briefF(planF(fl(2, 1), null)), // 강의 언어 자료가 없으면 지금처럼 과목이 아닌 요건
  majorMiss: briefF(planF(fl(2, 1), { terms: {} })), // 전공 과목으로 채울 수 없으면 그 한 과목은 남겨 두고(일반선택 자리 하나만) 과목이 아닌 요건에도
  base: plan().terms.map((t) => t.credits),
};
// 레포 자료: 동물생명공학전공 25학번(사례 4)의 외국어진행강좌 줄(3과목, 전공 1과목)은 evaluateProgram 이 남은 값(foreignLeft)을 주고, 로드맵이 강의 언어로 채운다
{
  const lectureLang = read(join("data", "requirements", "lecture_lang.json"));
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
{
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
  u.outside = pair([{ code: "P4", kind: "required" }]); // 로드맵에 없고 듣지도 않은 앞 과목: 막지 않고 화살표도 없다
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
      offers: R.offerTable(read(join("data", "requirements", "offers.json"))), basis: { 1: parseCourses(read(W("semesters/2026-1.json"))), 2: parseCourses(read(W("semesters/2026-2.json"))) },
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
  // 9-8. 과목 수와 학점을 같이 적은 교양 줄(6과목 20학점): 자리 학점은 정수이고 합은 줄의 학점. 다 못 넣어도 남은 자리 학점에 소수가 없다
  const mixed = (count, credits, left, o = {}) => {
    const p = R.planRoadmap([{ program, version: { credits: { grad: 130 }, requirements: [{ id: "mix", type: "ge" }] }, role: "single",
      rows: [{ id: "mix", type: "ge", name: "교양", state: "remaining", need: { count, credits }, have: { count: count - left, credits: 0 }, short: { unit: "과목", left }, missing: [] }] }],
    { from: "2027-1", to: "2028-2", entryYear: 2025, offers: offersP, basis: { 1: [], 2: [] }, fits, cap: 18, earned: 130 - credits, ...o });
    return [p.terms.flatMap((t) => t.slots.filter((x) => x.kind === "ge").map((x) => [x.credits, x.count])), p.slotsLeft.ge, p.terms.map((t) => t.credits)];
  };
  u.mixed = [mixed(6, 20, 6), mixed(2, 5, 2), mixed(6, 20, 1), mixed(6, 20, 6, { cap: 3 })];
}
console.log(JSON.stringify(out));
