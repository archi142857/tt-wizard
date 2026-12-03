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
const wf = realWith(tracksFile), wp = realWith(tracksFile.programs), wo = realWith({ other: { A: ["1-1"] } });
out.sources = { file: wf.sources.map((x) => x.text), sameTerms: JSON.stringify(wf.terms) === JSON.stringify(wp.terms), programs: wp.sources.map((x) => x.key),
  none: real.sources.map((x) => x.key), otherProgram: wo.sources.map((x) => x.key), empty: R.roadmapSources(null, {}),
  bare: R.roadmapSources({ years: [2022, 2027] }, { p: { A: ["1-1"] } }).map((x) => x.text) };
console.log(JSON.stringify(out));
