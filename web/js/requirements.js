// 졸업 요건 미리 보기 · 성적 계산 · 학기 학점 상한 — 폰 안에서만 계산한다(서버 없음).
// 자료 꼴은 docs/requirements.md (web/data/requirements/: index.json, common.json, course_map.json, programs/<id>.json).
// 원칙: 확인된 줄만 '충족/남음'으로 단정하고, 나머지는 '확인 필요'와 까닭을 낸다. 학교 졸업 사정을 대신하지 않는다.
// tests/test_requirements.py 가 node 로 확인한다.

import { fitRank } from "./engine.js"; // 덜 걷는 순(디자인 128판)

export const ROLES = ["single", "parallel", "double", "minor"]; // 단일 · 다른 전공과 병행 · 복수전공 · 부전공
/**
 * 함께 이수하는 과정의 종류(update190): 무엇과 함께 이수하는지에 따라 학점이 다른 주전공 줄(sum.partner)이 쓴다.
 * double 복수전공 · joint 연합전공 · linked 연계전공 · designed 학생설계전공 · minor 부전공. 연합·연계·학생설계는 학생이 고른 종류가 아니라 과정으로 안다.
 * main(이 과정을 함께 이수하는 주전공)을 주면 다른 단과대학 전공의 복수전공은 outside(update244, 피아노과). 표에 outside 가 없으면 double 로 본다(byPartner)
 */
export function partnerKind(program, role, main = null) {
  const p = program || {};
  if (String(p.program || "").startsWith("학생설계전공")) return "designed";
  if (p.unit === "연합전공") return "joint";
  if (p.unit === "연계전공") return "linked";
  if (role === "minor") return "minor";
  return main && main.college && p.college && main.college !== p.college ? "outside" : "double";
}
const byPartner = (table, kind) => table[kind] ?? (kind === "outside" ? table.double : null) ?? null;
export const GRADE_POINTS = {
  "A+": 4.3, "A0": 4.0, "A-": 3.7, "B+": 3.3, "B0": 3.0, "B-": 2.7,
  "C+": 2.3, "C0": 2.0, "C-": 1.7, "D+": 1.3, "D0": 1.0, "D-": 0.7, "F": 0.0,
};
const NO_CREDIT = new Set(["F", "U"]);
const MAJOR_CLS = new Set(["전필", "전선"]);
const OUTSIDE = new Set(["exchange", "domestic", "transfer"]); // 다른 학교에서 얻은 학점(평점에 넣지 않음)

// ---------------------------------------------------------------- 학기·판

/** "2025-1" < "2025-S"(여름) < "2025-2" < "2025-W"(겨울) < "2026-1" 차례의 수 */
export function termOrder(term) {
  const m = /^(\d{4})-(1|S|2|W)$/.exec(String(term || ""));
  if (!m) return -1;
  return Number(m[1]) * 4 + { 1: 0, S: 1, 2: 2, W: 3 }[m[2]];
}

export const isRegularTerm = (term) => /-(1|2)$/.test(String(term || ""));

// ---------------------------------------------------------------- 여러 학기 수강하는 과목(update244)
//
// 전공실기, 연주, 합창처럼 같은 과목을 학기마다 다시 수강해 학점을 또 얻는 과목. 어디서나 '한 학기 = 한 과목'으로 본다: 첫 학기는 과목 번호 그대로이고 둘째 학기부터는 번호 뒤에 .n2, .n3 …을 붙인
// 칸(6531.2220.n3)이라서, 요건 줄의 여덟 학기는 과목 여덟이고 들은 기록도 로드맵도 칸마다 하나다. 요건 줄이 세는 학기 수는 과목의 times 에 있고(perSemester 가 칸으로 편다),
// 학점을 얻는 가장 많은 학기 수는 course_map.json 의 repeat 에 있다(번호 → 학기 수. data/requirements/repeat_courses.json). 편람과 개설 자료는 본디 번호(plainCode)로 찾는다

/** 몇째 학기 칸인가(첫 학기와 보통 과목은 1). 과목 번호에는 '.n' 이 없다 */
const nthOf = (code) => (typeof code === "string" && code.charAt(code.length - 3) === "." && code.charAt(code.length - 2) === "n" ? Number(code.slice(-1)) || 1 : 1);
/** 칸의 번호 → 본디 과목 번호 */
export const plainCode = (code) => (nthOf(code) > 1 ? code.slice(0, -3) : code);
const nthCode = (code, n) => (n > 1 ? `${code}.n${n}` : code);
/** 들은 과목을 화면에 넘길 번호: 들은 번호에 몇째 학기인지(대표 번호 key 의 칸)를 붙인다. 붙이지 않으면 같은 과목의 여러 학기가 모두 첫 학기로 보인다 */
const turnCode = (c, key) => nthCode(plainCode(c.code), nthOf(key));
/** 본디 번호로 적은 지도. 칸의 번호로 찾아도 그 과목이 나온다 */
class CodeMap extends Map {
  get(code) { return super.get(plainCode(code)); }
  has(code) { return super.has(plainCode(code)); }
}

/** 줄의 지금 값(아래 perSemester 의 latest 와 from107) */
const current = ({ latest, from107, ...r }) => ({ ...r, ...latest, ...from107 });
const spreadOut = new WeakMap(); // 판 → 편 판
/**
 * 판의 요건 줄에서 여러 학기를 세는 과목(times)을 학기마다 한 과목으로 편 판. 편 과목에는 nth(몇째 학기), of(그 줄이 세는 학기 수)가 있다. 그런 과목이 없으면 그 판 그대로이고, 편 판을 넣어도 그대로다.
 * 판을 고르는 함수(pickVersionFor, versionChoices)가 이미 편 판을 돌려주니 화면은 줄의 과목을 그대로 그리면 된다.
 * 줄의 latest 와 from107 은 그 칸들의 지금 값이다: 웹의 자료는 나간 앱(1.0.4 까지, from107 은 1.0.6 까지)도 읽어서, 옛 코드가 틀리게 계산할 칸에는 옛 코드로도 틀리지 않는 값을 두었다
 * (scripts/requirement_released.py)
 */
export function perSemester(version) {
  if (!version) return version;
  if (!spreadOut.has(version)) {
    const again = (c) => c.times > 1, term = ({ times, ...c }, n) => ({ ...c, code: nthCode(c.code, n), nth: n, of: times,
      ...(c.alt_codes ? { alt_codes: c.alt_codes.map((a) => nthCode(a, n)) } : {}), ...(c.or_codes ? { or_codes: c.or_codes.map((a) => nthCode(a, n)) } : {}) });
    const each = (n, make) => Array.from({ length: n }, (_, i) => make(i + 1)), open = (list) => list.flatMap((c) => (again(c) ? each(c.times, (n) => term(c, n)) : [c]));
    const row = (raw) => {
      const r = current(raw), times = new Map((r.courses || []).filter(again).map((c) => [c.code, c.times]));
      const part = (g) => ({ ...g, ...(g.courses ? { courses: open(g.courses) } : {}), ...(g.codes ? { codes: g.codes.flatMap((c) => each(times.get(c) || 1, (n) => nthCode(c, n))) } : {}) });
      const e = r.extra || {};
      return { ...r, ...(r.courses ? { courses: open(r.courses) } : {}),
        ...(r.extra ? { extra: { ...e, ...(e.groups ? { groups: e.groups.map(part) } : {}), ...(e.paths ? { paths: e.paths.map(part) } : {}) } } : {}) };
    };
    const rows = version.requirements || [], mine = (r) => r.latest || r.from107 || rowCourses(r).some(again), out = rows.some(mine) ? { ...version, requirements: rows.map((r) => (mine(r) ? row(r) : r)) } : version;
    spreadOut.set(version, out);
    spreadOut.set(out, out);
  }
  return spreadOut.get(version);
}

/**
 * 여러 학기 수강하는 과목과 대신 인정되는 다른 과목(or_codes)을 섞어 들은 학생의 판(update270): 대신 들은 학기를 원래 과목의 빈 칸에 차례로 맞춘다. 칸마다 같은 차례의 학기끼리만 짝이라, 선택실기를 세 학기 듣고
 * 지휘자를 위한 피아노를 한 학기 들으면 둘 다 첫 칸에 들어가 네 학기를 세 학기로 셌다(작곡과 지휘전공 2020학번은 2021년 1학기까지 선택실기로 들었고, 전자음악실기는 안 열리는 학기가 있어 작곡실기와 섞인다).
 * 섞어 듣지 않았으면 받은 판 그대로다
 */
function mixTurns(version, courses, sameCourse) {
  const passed = new Set(courses.filter((c) => !c.failed).map((c) => c.key || sameCourse(c.code))), has = (code) => passed.has(sameCourse(code));
  const turns = (code, of) => Array.from({ length: Math.max(of, sameCourse.times ? sameCourse.times(code) : 1) }, (_, i) => nthCode(code, i + 1)).sort((a, b) => Number(has(b)) - Number(has(a)) || nthOf(a) - nthOf(b)); // 들은 학기부터
  let mixed = false;
  const rows = (version.requirements || []).map((r) => {
    const other = new Map((r.courses || []).filter((c) => c.nth === 1 && c.or_codes).map((c) => [c.code, c.or_codes.map((code) => turns(code, c.of))])); // 본디 번호 → 대신 인정되는 과목마다 그 학기들
    if (![...other].some(([code, lists]) => has(turns(code, 1)[0]) && lists.some((l) => has(l[0])))) return r;
    mixed = true;
    return { ...r, courses: r.courses.map((c) => {
      const lists = c.nth && other.get(plainCode(c.code));
      if (!lists) return c;
      const or = has(c.code) ? [] : lists.map((l) => l.shift()).filter(Boolean);
      return { ...c, alt_codes: [...(c.alt_codes || []).filter((a) => !c.or_codes.includes(a)), ...or], or_codes: or };
    }) };
  });
  return mixed ? { ...version, requirements: rows } : version;
}

/** 입학 연도에 맞는 판. 없으면 { version: null, reason } */
const dist = (v, y) => (y < v.entry_years[0] ? v.entry_years[0] - y : y > v.entry_years[1] ? y - v.entry_years[1] : 0);

export function pickVersion(program, entryYear) {
  const y = Number(entryYear);
  const [lo, hi] = program.exists_for || [2019, 2026];
  if (!Number.isFinite(y) || y < lo || y > hi) return { version: null, reason: "no_data" };
  const v = (program.versions || []).find((x) => x.entry_years[0] <= y && y <= x.entry_years[1]);
  return v ? { version: perSemester(v), reason: null } : { version: null, reason: "no_data" };
}

/**
 * 판 고르기(화면이 학번·전공 진입·선발 학기를 받은 뒤): version_key 가 selection 이면 다전공 선발 연도로,
 * 전공 진입 연도로 갈리는 판(basis '전공 진입 …')이면 전공 진입 연도로, 그 밖은 입학 연도로. 모르는 값은 입학 연도로 대신한다.
 */
export function pickVersionFor(program, { entryYear, majorEntryYear = null, selectionYear = null } = {}) {
  if (program.version_key === "selection") {
    // 연합·연계전공은 조사 자료에 2025~2026 선발 판뿐이라(1차 조사) 그 전 선발 학생은 판이 없었다(사용자 11/16 '아예 없는 것도 있냐'). 있던 학번을 모르는 과정(exists_for null)만
    // 가장 가까운 판으로 보고 reason "nearest"(판 이름이 '… 선발 · 2025~2026년 선발 규정'으로 알린다, update128)
    const got = pickVersion(program, selectionYear ?? entryYear);
    if (got.version || program.exists_for || !(program.versions || []).length) return got;
    const y = Number(selectionYear ?? entryYear);
    const near = (program.versions || []).slice().sort((a, b) => dist(a, y) - dist(b, y) || b.entry_years[0] - a.entry_years[0])[0];
    return near && Number.isFinite(y) ? { version: perSemester(near), reason: "nearest" } : got;
  }
  if (majorEntryYear != null) {
    // 전공 진입 칸을 없애서(프론트엔드 ui121b) 화면은 학번+1 을 준다. 본과 진입(예과 2년 뒤)으로 갈리는 과정(수의학과 본과)은 학번+2 로 고친다(백엔드 update117)
    const y = Number(entryYear), m = Number(majorEntryYear);
    const late = (program.versions || []).some((v) => /본과 진입/.test(v.basis || ""));
    const byMajor = pickVersion(program, late && Number.isFinite(y) && m === y + 1 ? y + 2 : majorEntryYear);
    if (byMajor.version && /^전공 진입/.test(byMajor.version.basis || "")) return byMajor;
  }
  return pickVersion(program, entryYear);
}

/**
 * 판의 요건 줄 가운데 이 학번에 걸리는 것만 둔 판(update128). 전공 진입·교과 개편·졸업 시기로 고르는 판은 2025 앞뒤 학번이 같이 걸려서
 * 교양 줄을 입학 연도로 나눠 둔다(줄의 entry_years: 새 교양 [2025, …] · 옛 학번 [2019, 2024], 교양은 늘 입학 연도 규정).
 * 학번을 모르면 가장 새 학번 줄. 나눈 줄이 없으면 그 판 그대로
 */
export function rowsForEntry(version, entryYear) {
  const rows = (version && version.requirements) || [];
  if (!rows.some((r) => r.entry_years)) return version;
  const y = Number(entryYear);
  const top = Math.max(...rows.filter((r) => r.entry_years).map((r) => r.entry_years[1]));
  const ok = (r) => !r.entry_years || (Number.isFinite(y) && y > 0 ? r.entry_years[0] <= y && y <= r.entry_years[1] : r.entry_years[1] === top);
  return { ...version, requirements: rows.filter(ok) };
}

/**
 * 선발된 학기로 갈리는 줄(update235): 줄의 selected: [첫 학기, 끝 학기](끝이 없으면 null). 항공우주공학과의 복수전공은 2021~2023학번이라도 2025년 1학기 선발자부터 기준이 다르다.
 * 선발 학기를 모르면 둘 다 둔다(이름이 가른다: '복수전공 필수(이전 선발)')
 */
export function rowsForTerm(version, selectionTerm) {
  const rows = (version && version.requirements) || [];
  if (!selectionTerm || !rows.some((r) => r.selected)) return version;
  const t = termOrder(selectionTerm);
  const ok = ({ selected: s }) => !s || ((!s[0] || t >= termOrder(s[0])) && (!s[1] || t <= termOrder(s[1])));
  return { ...version, requirements: rows.filter(ok) };
}

const fitted = new WeakMap(), unfit = new WeakMap(); // 판 → 종류 → 그 학생이 보는 줄만 둔 판, 그렇게 둔 판 → 본디 판(이미 거친 것을 또 넣어도 결과가 같다)
const plainVersion = (version) => unfit.get(version) || version;
const schoolOf = (p) => (String(p.college).includes("·") ? p.unit : p.college); // 자유전공학부, 첨단융합학부, 연합전공은 자료에서 한 단과대학 이름을 같이 쓴다
const tonguesOf = (version) => ((version && version.requirements) || []).flatMap((r) => ((r.extra && r.extra.groups) || []).flatMap((g) => g.maybe || []));
/**
 * 고른 과정들(첫째가 주전공)에서 저마다 그 학생에게 걸리는 줄만 둔 것(update263). 첫째의 줄은 빼지 않는다. gradView 가 스스로 하고, 줄만 따로 계산하는 화면도 이것을 거친다.
 * - 자유전공학부 학생이 고른 주전공(둘째부터의 single, parallel): 교양은 자유전공학부 규정을 따르므로 학과의 교양 줄과 그 단과대학에 입학한 학생의 줄(college "in")을 뺀다. 학과가 이 학생에게도
 *   요구하는 줄은 applies_to 에 chosen 이 있고(인문대학의 고전원전읽기와 제2외국어 1과목, 생명과학부의 생물학 1, 2), 다른 단과대학의 복수전공생에게도 걸리는 교양 줄은 이 학생에게도 걸린다(국사학과의 역사와 철학 12학점).
 *   주전공을 둘 이상 고르면 전공마다 다른 전공과 함께 이수하는 학점(parallel)이다. 하나면 단일전공의 학점이다
 * - 복수전공과 부전공: college "in" 은 주전공이 같은 단과대학인 학생, "out" 은 다른 단과대학인 학생의 줄이다(인문대학 학생이 지는 고전원전읽기, 제2외국어, 외국어 진행 강좌는 주전공 줄에 이미 있다).
 *   학과가 다른 단과대학 가운데 자유전공학부 학생만 다르게 보면 "free"(자유전공학부 학생. 주전공으로 고르지 않고 복수전공해도)와 "rest"(그 밖의 단과대학)로 가른다(아시아언어문명학부의 제2외국어)
 * 분야의 maybe(외국어문계열 전공생의 제 언어)는 함께 고른 전공의 것까지 모은다: 국어국문학과 학생이 중어중문학과를 복수전공하면 중국어 과목도 그 전공에 진입하기 전에 수강한 것만 제2외국어다.
 * 선발된 학기(selectionTerm: 전공을 시작한 학기)를 넣었으면 before 로 붙여서 evaluateGroups 가 스스로 판정하게 한다. 첫째 과정은 그 학기를 받지 않는다
 * 주전공끼리 전공학점을 겹쳐 인정하지 않는 단과대학(첫째 과정의 줄에 apart: ["공과대학"])의 주전공에는 그 이름을 apart 로 붙인다(majorCourses 와 planRoadmap 이 본다)
 */
const asMajor = (p) => !p.role || p.role === "single" || p.role === "parallel"; // 주전공으로 이수하는가(둘째부터면 자유전공학부 학생이 고른 주전공)
const HOLDS = { in: ["in"], out: ["out", "rest"], free: ["out", "free"] }; // 복수전공생과 부전공생의 주전공이 어디인가 → 걸리는 줄의 college
export function fitPicks(picks) {
  const main = (picks || [])[0], home = main && main.program && schoolOf(main.program);
  const tongues = [...new Map((picks || []).filter((p) => p.role !== "minor").flatMap((p) => tonguesOf(plainVersion(p.version)).map((m) => (p.selectionTerm ? { ...m, before: p.selectionTerm } : m)))
    .map((m) => [m.codes.join(" "), m])).values()], said = tongues.map((m) => `${m.codes.join(" ")} ${m.before || ""}`).join("|"), dated = tongues.some((m) => m.before);
  const speak = (r) => (!((r.extra && r.extra.groups) || []).some((g) => g.maybe && (dated || g.maybe.length !== tongues.length)) ? r
    : { ...r, extra: { ...r.extra, groups: r.extra.groups.map((g) => (g.maybe ? { ...g, maybe: tongues } : g)) } });
  const asked = (r) => (r.applies_to || []).includes("chosen"), many = (picks || []).filter(asMajor).length > 2;
  const fit = (given, kind) => {
    if (!given) return given;
    const version = plainVersion(given);
    if (!fitted.has(version)) fitted.set(version, new Map());
    const made = fitted.get(version), key = `${kind}|${said}`;
    if (!made.has(key)) {
      const rows = version.requirements || [];
      const mine = (kind === "main" ? rows : kind === "chosen" ? rows.filter((r) => asked(r) || ((!r.college || HOLDS.free.includes(r.college)) && (r.type !== "ge" || (r.applies_to || []).includes("double")))).map((r) => (asked(r) ? { ...r, applies_to: [...r.applies_to, "single", "parallel"] } : r))
        : rows.filter((r) => !r.college || HOLDS[kind].includes(r.college)).map((r) => (r.college === "free" ? { ...r, applies_to: [...r.applies_to, "double"] } : r))).map(speak);
      const own = mine.length === rows.length && mine.every((r, i) => r === rows[i]) ? version : { ...version, requirements: mine };
      if (own !== version) unfit.set(own, version);
      made.set(key, own);
    }
    return made.get(key);
  };
  const alone = new Set(((main && main.version && main.version.requirements) || []).flatMap((r) => r.apart || []));
  return (picks || []).map((p) => {
    const kind = p === main ? "main" : asMajor(p) ? "chosen" : home && home === schoolOf(p.program) ? "in" : home && home.startsWith("자유전공학부") ? "free" : "out";
    return { ...p, ...(many && asMajor(p) ? { role: "parallel" } : {}), version: fit(p.version, kind), ...(p.own ? { own: fit(p.own, kind) } : {}), ...(kind === "chosen" && alone.has(schoolOf(p.program)) ? { apart: schoolOf(p.program) } : {}) };
  });
}

// ---------------------------------------------------------------- 같은 과목

/** 같은 과목으로 볼 번호 묶음: 학교 교양 대응표(2024 → 2025 → 2026), 이름·번호가 바뀐 과목(course_map.same, 백엔드 update131 scripts/same_courses.py)과
 *  요건의 alt_codes. 번호 → 대표 번호. 돌려주는 함수에 now(번호 → 지금 열리는 {code, name})·ended(번호 → 마지막 개설 학기) 지도를 붙인다(rowView 의 과목 메타).
 *  group(번호) 는 같은 과목으로 보는 번호 모두(로드맵이 지금 열리는 번호를 찾는다, update178). times(번호) 는 학점을 얻는 가장 많은 학기 수(보통 과목은 1, update244).
 *  여러 학기 수강하는 과목의 칸(6531.2220.n3)은 본디 과목의 대표 번호에 같은 끝을 붙인 것이다(update244)
 *  named 는 이 과정들의 요건 줄이나 인정 규칙(accept)이 번호로 적은 과목의 대표 번호들이다(update269. 대학원 과목이어도 학생이 고르기 전부터 졸업 학점에 넣는 과목, skipped)
 *  numbers(번호) 는 영역(번호 앞자리)을 볼 번호들, forEntry(학번) 은 그 학번의 눈으로 본 같은 지도다: 2026학년도에 영역이 바뀐 과목은 입학한 해의 번호로만 본다(update282).
 *  학번과 상관없이 한 해의 교양 표를 쓰는 판(융합학습과학전공)은 학번 대신 그해(ge_year)로 본다
 *  잇지 않는 것(update190): 그 자리에 인정될 뿐 다른 과목인 번호(or_codes: 재료물리화학1 대신 세라믹재료개론), 옛 과목 하나가 둘로 나뉜 것의 둘째(학생자율세미나) */
export function buildSameCourse(courseMap, programs = []) {
  const parent = new Map();
  const find = (a) => {
    while (parent.has(a) && parent.get(a) !== a) a = parent.get(a);
    return a;
  };
  const join = (a, b) => {
    if (!a || !b) return;
    for (const x of [a, b]) if (!parent.has(x)) parent.set(x, x);
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };
  const firstNew = new Map(); // 2024 번호 → 처음 만난 2025 번호
  for (const row of (courseMap && courseMap.rows) || []) {
    let codes = ["2024", "2025", "2026"].map((y) => row[y] && row[y].code).filter(Boolean);
    const [was, now] = ["2024", "2025"].map((y) => row[y] && row[y].code);
    if (was && now) {
      if (!firstNew.has(was)) firstNew.set(was, now);
      else if (firstNew.get(was) !== now) codes = codes.slice(1);
    }
    for (let i = 1; i < codes.length; i++) join(codes[0], codes[i]);
  }
  // 이름·번호가 바뀐 과목(사용자 11/17 '통계 인공지능 개론 및 실습은 통계학개론 및 실습에서 이름이 바뀐 거라'): 학과 자료의 짝 + 편람에서 번호만 바뀐 짝
  for (const x of (courseMap && courseMap.same) || []) for (let i = 1; i < (x.codes || []).length; i++) join(x.codes[0], x.codes[i]);
  for (const p of programs) {
    for (const v of p.versions || []) {
      for (const r of v.requirements || []) {
        for (const c of rowCourses(current(r))) for (const a of c.alt_codes || []) if (!(c.or_codes || []).includes(a)) join(c.code, a);
      }
    }
  }
  const plain = (code) => (parent.has(code) ? find(code) : code);
  const same = (code) => { const n = nthOf(code); return n > 1 ? nthCode(plain(plainCode(code)), n) : plain(code); };
  const members = new Map(); // 대표 번호 → 번호들
  for (const c of parent.keys()) members.set(find(c), [...(members.get(find(c)) || []), c]);
  same.group = (code) => { const n = nthOf(code), list = members.get(plain(plainCode(code))); return !list ? [code] : n > 1 ? list.map((c) => nthCode(c, n)) : list; };
  // 2026학년도에 영역이 바뀐 교양(공공행정의 이해: C30.102 지성의 열쇠 → E11.213 지성의 확장). 영역은 입학 연도 규정으로 판정한다(2026-2 기초교양 수강편람): 번호 → 그 번호의 영역으로 보는 [첫 학번, 마지막 학번]
  const years = new Map(), areaOf = (code) => String(code).split(".")[0], views = new Map();
  for (const { 2025: a, 2026: b } of (courseMap && courseMap.rows) || []) if (a && b && areaOf(a.code) !== areaOf(b.code)) years.set(a.code, [0, 2025]).set(b.code, [2026, Infinity]);
  const numbersFor = (y) => {
    const seen = new Map(), fits = (c) => !y || !years.has(c) || (years.get(c)[0] <= y && y <= years.get(c)[1]);
    return (code) => { if (!seen.has(code)) seen.set(code, [...new Set([code, same(code), ...same.group(code)])].filter(fits)); return seen.get(code); };
  };
  same.numbers = numbersFor(0);
  same.forEntry = (entryYear) => {
    const y = Number(entryYear) || 0;
    if (!y) return same;
    if (!views.has(y)) { const at = Object.assign((code) => same(code), same, { numbers: numbersFor(y) }); views.set(y, Object.assign(at, { forEntry: (e) => (Number(e) ? same.forEntry(e) : at) })); }
    return views.get(y);
  };
  same.now = new NowMap(Object.entries((courseMap && courseMap.now) || {}));
  same.ended = new CodeMap(Object.entries((courseMap && courseMap.ended) || {}));
  const most = new Map(), rows = programs.flatMap((p) => p.versions || []).flatMap((v) => v.requirements || []).map(current); // 대표 번호 → 학기 수
  for (const [code, n] of [...Object.entries((courseMap && courseMap.repeat) || {}), ...rows.flatMap(rowCourses).filter((c) => c.times > 1).map((c) => [c.code, c.times])]) most.set(plain(code), Math.max(most.get(plain(code)) || 1, n));
  same.times = (code) => most.get(plain(plainCode(code))) || 1;
  same.named = new Set(rows.flatMap((r) => [...rowCourses(r), ...((r.accept && r.accept.parts) || []).flatMap((x) => x.courses || [])]).flatMap((c) => [c.code, ...(c.alt_codes || [])]).map((c) => plain(plainCode(c))));
  return same;
}
const atEntry = (same, entryYear) => (same && same.forEntry ? same.forEntry(entryYear) : same || ((c) => c));
/** 번호 → 지금 열리는 { code, name }. 칸의 번호로 찾으면 그 과목의 같은 칸 */
class NowMap extends CodeMap {
  get(code) { const x = super.get(code), n = nthOf(code); return x && n > 1 ? { ...x, code: nthCode(x.code, n) } : x; }
}

/** 이름 맞대기(띄어쓰기·가운뎃점·쌍점·괄호는 빼고) */
const plainName = (s) => String(s || "").replace(/[\s·:()\-]/g, "");
/** 목록 과목 c 를 다른 이름의 과목(hit, 이름·번호가 바뀐 과목·대체 번호)으로 들었으면 그 이름 */
const tookName = (c, hit) => (hit && (hit.code !== c.code || hit.joined) && hit.name && plainName(hit.name) !== plainName(c.name) ? hit.name : null);
/** '…으로'·'…로': 끝 글자 받침(ㄹ 받침과 받침 없음은 '로'). 숫자는 읽는 소리로(0·3·6 '으로') */
export function josaRo(word) {
  const s = String(word || "").replace(/[\s)\]>」』"'.]+$/u, "");
  const ch = s.charAt(s.length - 1);
  const k = ch.charCodeAt(0) - 0xac00;
  if (k >= 0 && k < 11172) return k % 28 === 0 || k % 28 === 8 ? "로" : "으로";
  return /[036]/.test(ch) ? "으로" : "로";
}

// ---------------------------------------------------------------- 들은 과목 정리

/** 학점을 못 받은 기록인가(F·U) */
const noCredit = (r) => r.status === "failed" || NO_CREDIT.has(r.grade);

/**
 * 들은 과목 기록 → 셀 과목. 디자인 124판(사용자 11/13 "드랍 여부만 받을 수 있으면 되고"): 학생은 드랍만 고른다.
 * 기록: { code, name, credits, cls, dept, level, term, dropped?, grade?, source?, toBachelor?, manual? }
 *   dropped: 드랍(안 들음). 옛 꼴 status "dropped" 와 성적 W 도 같다
 *   grade: "A+"…"F" | "S" | "U"(성적 계산기). F·U 면 학점 못 받음(옛 꼴 status "failed" 도 같다)
 *   같은 과목(번호가 같거나 대응표·대체 번호로 이어진 과목)을 다시 들었으면 앞 것은 저절로 재수강으로 뺀다(묻지 않는다).
 *   번호가 다른 대체 과목을 둘 다 들었으면 substituted 에 남겨 그 과목이 걸린 요건 줄을 '확인 필요'로 한다(evaluateProgram)
 *   source: "snu"(기본) | "exchange" | "domestic" | "transfer", toBachelor: 대학원 과목을 학사 졸업학점에 넣을지(true, false. 없으면 고른 과정의 규정이 번호로 적은 과목만 넣는다, skipped)
 *   checked: true(졸업 요건 시트에서 체크한 과목, 학기·성적 없음)는 같은 과목의 다른 기록이 있으면 세지 않는다
 *   여러 학기 수강하는 과목(sameCourse.times, update244)은 학기마다 센다(semesters). 체크한 학기와 시간표의 학기를 가르는 데 학번(entryYear)과 지금 학기(currentTerm)를 쓴다
 * 결과: courses(셀 것, key 는 대표 번호나 칸의 번호, earned 학점, index = 기록 차례, 재수강했으면 since 처음 수강한 학기) · replaced(재수강으로 빠진 앞 수강, by = 다시 들은 학기)
 *       · substituted([{key, codes}]) · dropped(why: dropped)
 *       · duplicates('다른 곳에서 수강한 과목'에 넣었는데 시간표나 체크한 과목에도 있는 것, by = 그 학기. 이름이 같은 과목이고, 여러 학기 수강하는 과목은 학기도 같은 것이다. 남는 과목에는 전공으로 또 넣었으면 twice: true 가 붙는다, update286)
 *   졸업 학점과 요건에 넣지 않는 대학원 과목도 courses 에 있고 skip 이 붙는다("early" 1, 2학년 때 수강, "choice" 학생이 넣지 않음. skipped): 수강한 학점과 평점에는 들어간다.
 *   재수강했으면 마지막 수강으로 정한다. 1, 2학년 때인지는 학번(entryYear)과 학년(gradeYear 해에 grade 학년)으로 안다
 */
export function tidyRecords(records, sameCourse = (c) => c, { entryYear = null, currentTerm = null, grade = null, gradeYear = null } = {}) {
  const dropped = [], groups = new Map(), skipOf = (r) => skipped(r, sameCourse, { entryYear, grade, gradeYear });
  (records || []).forEach((r0, index) => {
    const r = { ...r0, index, key: sameCourse(r0.code) };
    if (r.dropped || r.status === "dropped" || r.grade === "W") { dropped.push({ ...r, why: "dropped" }); return; }
    const home = plainCode(r.key);
    if (!groups.has(home)) groups.set(home, []);
    groups.get(home).push(r);
  });
  const courses = [], replaced = [], substituted = [], timesOf = sameCourse.times || (() => 1);
  const elapsed = elapsedTerms(entryYear, currentTerm);
  for (const [key, list0] of groups) {
    if (timesOf(key) > 1) {
      const out = new Set(list0.filter(skipOf));
      courses.push(...semesters(key, list0.filter((x) => !out.has(x)), timesOf(key), replaced, elapsed), ...[...out].map((x) => ({ ...x, key, earned: noCredit(x) ? 0 : Number(x.credits) || 0, failed: noCredit(x), substituted: false, skip: skipOf(x) })));
      continue;
    }
    // 졸업 요건 시트에서 체크한 기록(checked: 학기·성적 모름, 11/16)은 같은 과목을 시간표·직접 넣은 기록으로 들었으면 세지 않는다
    // (재수강·대체 과목으로 잘못 보지 않게). 체크만 있으면 하나만 센다
    const real = list0.filter((x) => !x.checked);
    const list = real.length ? real : list0.slice(-1);
    list.sort((a, b) => termOrder(a.term) - termOrder(b.term) || a.index - b.index);
    const grads = list.filter(isGraduate), skip = grads.length ? skipOf(grads[grads.length - 1]) : null;
    // 졸업 학점에 넣지 않는 대학원 과목은 같은 과목으로 보는 학사 과목을 대신하지 않는다(지금 자료에는 그런 짝이 없다)
    for (const part of skip ? [list.filter((x) => !isGraduate(x)), grads] : [list]) {
      if (!part.length) continue;
      const last = part[part.length - 1], earlier = part.slice(0, -1), codes = [...new Set(part.map((x) => x.code))], failed = noCredit(last);
      if (earlier.length) replaced.push(...earlier.map((x) => ({ ...x, by: last.term, byCode: last.code })));
      if (codes.length > 1) substituted.push({ key, codes });
      courses.push({ ...last, key, earned: failed ? 0 : Number(last.credits) || 0, failed, substituted: codes.length > 1, ...(earlier.length ? { since: part[0].term } : {}), ...(part === grads ? { skip } : {}) });
    }
  }
  // 학과가 인정한 과목을 전공 학점에 더하려고 시간표에 있는 과목을 또 넣은 학생이 있다(QA 12/28). 졸업 학점에는 한 번만 들고, 남기는 것은 학점과 성적과 학과를 아는 쪽이다
  const byName = new Map(), duplicates = [], counts = (c) => !c.manual && !c.skip && c.earned > 0;
  if (courses.some((c) => c.manual)) for (const c of courses) if (counts(c) && plainName(c.name)) byName.set(plainName(c.name), [...(byName.get(plainName(c.name)) || []), c]);
  const once = courses.filter((c) => {
    const alike = (c.manual && byName.get(plainName(c.name))) || [], kept = alike.find((x) => x.term === c.term) || alike.find((x) => timesOf(plainCode(x.key)) === 1);
    if (!kept) return true;
    if (MAJOR_CLS.has(c.cls) && !kept.checked) kept.twice = true;
    duplicates.push({ ...c, by: kept.term, byCode: kept.code, byKey: kept.key });
    return false;
  });
  return { courses: once, replaced, substituted, dropped, duplicates };
}

/**
 * 여러 학기 수강하는 과목 하나의 기록들 → 학기마다 한 과목(key: 첫 학기는 대표 번호, 둘째부터 칸의 번호). 학점은 max 학기까지 얻는다(update244). 번호가 바뀐 과목은 학기마다 번호가 달라도 된다.
 * 재수강으로 빠지는 것(replaced): 뒤에 다시 수강한 F 와 U, 한 학기에 둘이면 하나(학점을 받은 것이 남는다), 학점을 얻은 학기가 max 를 넘으면 C+ 이하(재수강할 수 있는 성적)부터, 없으면 먼저 수강한 것부터.
 * 체크한 칸(checked)은 어느 학기인지 모른다. 시간표의 학기는 체크하지 않은 칸에 앞에서부터 넣어서, 지난 학기들을 체크해 둔 학생이 다음 학기를 시간표로 넣으면 한 학기가 는다.
 * 둘을 더해 입학한 뒤 지난 정규 학기 수(elapsed)나 max 를 넘으면 체크해 둔 학기의 시간표를 나중에 넣은 것이라 넘는 만큼 앞의 체크를 시간표의 학기로 바꾼다.
 * elapsed 를 모르면(지금 학기를 안 준 옛 화면) 시간표의 학기를 앞 칸부터 넣고 그 뒤의 체크만 센다
 */
function semesters(key, list, max, replaced, elapsed = null) {
  const real = list.filter((x) => !x.checked).sort((a, b) => termOrder(a.term) - termOrder(b.term) || Number(noCredit(b)) - Number(noCredit(a)) || a.index - b.index);
  const drop = (i) => { const [x] = real.splice(i, 1); replaced.push({ ...x, by: real[i].term, byCode: real[i].code }); };
  for (let i = real.length - 2; i >= 0; i--) if (noCredit(real[i]) || (real[i].term && real[i].term === real[i + 1].term)) drop(i);
  const passed = () => real.filter((x) => !noCredit(x)).length;
  while (passed() > max) drop(Math.max(0, real.slice(0, -1).findIndex((x) => GRADE_POINTS[x.grade] <= GRADE_POINTS["C+"])));
  const n = passed(), ticks = new Map(list.filter((x) => x.checked && nthOf(x.key) <= max).map((x) => [nthOf(x.key), x])), ticked = [...ticks.keys()].sort((a, b) => a - b);
  const over = elapsed == null ? ticked.filter((k) => k <= n) : ticked.slice(0, Math.max(0, Math.min(n, n + ticked.length - Math.min(max, elapsed))));
  for (const k of over) ticks.delete(k);
  // 시간표의 학기가 들어갈 칸: 체크하지 않은 칸의 앞에서부터(바꾼 체크의 칸도 빈 칸이다). 줄이 세는 학기가 max 보다 적어도 그 앞 칸들이 먼저 찬다. 마지막에 F 를 받았으면 그다음 빈 칸
  const slots = Array.from({ length: max + 1 }, (_, i) => i + 1).filter((k) => !ticks.has(k));
  return [...real.map((x, i) => ({ ...x, key: nthCode(key, slots[i]) })), ...ticked.filter((k) => ticks.has(k)).map((k) => ticks.get(k))].map((x) => {
    const failed = noCredit(x);
    return { ...x, earned: failed ? 0 : Number(x.credits) || 0, failed, substituted: false };
  });
}

/** 입학한 뒤 지금 학기까지의 정규 학기 수(지금 학기를 모르면 null, 학번을 모르면 끝이 없다) */
const elapsedTerms = (entryYear, currentTerm) => (!currentTerm ? null : entryYear ? regularTerms(`${entryYear}-1`, currentTerm).length : Infinity);

/** 대학원 과목(편람 이수과정이 학사가 아닌 것). 학사 졸업학점에 넣을지는 학생이 고른다(toBachelor) */
export const isGraduate = (r) => Boolean(r.level) && r.level !== "학사";
const GRADUATE = "대학원 과목"; // 수강한 과목의 메타와 인정 묶음의 이름(라이팅 12/26)
/**
 * 졸업 학점과 요건에 넣지 않는 대학원 과목인가(update274, 디자인 269판). 학점은 학사 졸업 학점과 석사 수료 학점 가운데 하나에만 넣을 수 있어 학생이 고른다(수강한 과목의 칸 '졸업 학점에 포함', toBachelor).
 *  "early": 1, 2학년 때 수강해서 학교가 졸업 학점에 넣지 않는다(2026학년도 2학기 수강신청 안내 5쪽 '학사 졸업사정 시 유효 이수학점수 계산에 미포함'). 고를 것이 없다
 *  "choice": 학생이 넣지 않았다. 고른 적이 없으면 고른 과정의 요건 줄이나 인정 규칙이 번호로 적은 과목(sameCourse.named, update269)만 넣는다: 연합전공과 연계전공의 교과목(금융수학의 확률론 1),
 *            화학생물공학부와 인공지능이 인정하는 과목(반도체화학공정, 기계학습), 산업공학과의 대학원 세미나
 * 넣는 과목과 학사 과목은 null
 */
const skipped = (r, sameCourse, who) => (!isGraduate(r) ? null : earlyTerm(r.term, who) ? "early"
  : (r.toBachelor ?? (sameCourse.named || new Set()).has(plainCode(r.key || sameCourse(r.code)))) ? null : "choice");
/** 1, 2학년 때인 것이 확실한 학기인가: 그해에 2학년을 넘을 수 없었거나(학년은 해마다 하나씩만 오른다) 입학한 해와 그다음 해다. 휴학했으면 그 뒤도 2학년일 수 있지만 알 수 없어서 학생이 고른다.
 *  편입생(입학한 해로 셈한 학년보다 높은 학년)은 입학한 해로 보지 않는다 */
function earlyTerm(term, { entryYear, grade, gradeYear }) {
  const year = Number(String(term || "").slice(0, 4)), entry = Number(entryYear), told = grade && gradeYear ? Number(gradeYear) : null;
  if (!year) return false;
  if (told && Number(grade) + Math.max(0, year - told) <= 2) return true;
  return Boolean(entry) && !(told && Number(grade) > told - entry + 1) && year <= entry + 1;
}

// ---------------------------------------------------------------- 묶음

/** 요건 줄 하나에 적힌 과목(줄의 courses, 분야 extra.groups·갈래 extra.paths 의 courses) */
function rowCourses(r) {
  const e = r.extra || {};
  return [...(r.courses || []), ...[...(e.groups || []).filter((g) => !g.off), ...(e.paths || [])].flatMap((g) => g.courses || [])]; // off: TEPS 로 빠진 분야(withTeps)
}

/** 들으면 전공 학점이 되지 않는 줄(자료 credit: "general"). 첨단융합학부의 교과인증과정 과목처럼 요건은 채우지만 일반선택 학점이 되는 것(update178)과
 * 사범대의 교직 과목(교직이론, 교직소양, 교육실습. 교직 22학점은 전공 학점과 따로 센다. update190) */
const generalRow = (r) => r.credit === "general";
/** 과목 목록 없이 영역만 적힌 줄인가(교양 줄, 의예과의 예체능 3학점): 어느 과목을 들을지 알 수 없어 로드맵에는 자리로 둔다(update280) */
const areaRow = ({ extra }) => Boolean(extra && extra.groups && extra.groups.length && extra.groups.every((g) => g.area));

/** 요건 줄에 적힌 과목의 대표 번호들(대체 번호도) */
const rowKeys = (r, same) => new Set(rowCourses(r).flatMap((c) => [c.code, ...(c.alt_codes || [])].map(same)));
const inside = (a, b) => [...a].every((k) => b.has(k));

/** 적힌 과목을 다 들어야 하는 줄인가(분야·갈래 없이 기준이 목록 전부, update190): '전공필수 8과목 27학점'처럼 과목 수가 목록만큼이거나 학점이 목록의 합 이상 */
function wholeRow(r) {
  const list = r.courses || [], left = list.reduce((s, c) => s + Number(c.credits), 0);
  if (!list.length || r.extra) return false;
  return r.min_count != null ? r.min_count >= list.length : r.min_credits != null && list.every((c) => c.credits != null) && r.min_credits >= left;
}

/**
 * 같은 과정의 두 줄에 한 과목을 함께 셀 수 있다고 정해진 사이인가: 자료가 그렇게 적었거나(shares, update178. '핵공학기초실험 포함'처럼 줄 글에 있는 것과 사범대 기본이수·교과교육은
 * scripts/requirements_counts.py SHARES), 두 줄이 다 목록 전부를 들어야 하는 줄일 때(지리교육론이 전공필수와 교과교육에 다 있다. 달리 채울 길이 없다. update190)
 */
const counting = (a, b) => (a.shares || []).includes(b.id) || (b.shares || []).includes(a.id) || (wholeRow(a) && wholeRow(b));

/** 두 줄이 함께 센 과목(keys)을 한 줄에 하나씩 나눠 줘도 두 줄이 지금 상태 그대로인가: 충족인 줄은 넘겨준 과목 없이도 차고, 남은 줄은 하나도 넘겨주지 않는다 */
function canSplit(a, b, keys) {
  const both = (a.taken || []).filter((m) => keys.has(m.key));
  if (both.length > 10) return false;
  const holds = (row, lost) => {
    if (!lost.length) return true;
    if (row.state !== "met") return false;
    const kept = row.taken.filter((m) => !lost.some((x) => x.key === m.key));
    return (row.need.count == null || kept.length >= row.need.count) && (row.need.credits == null || sumCredits(kept) >= row.need.credits);
  };
  for (let bits = 0; bits < 1 << both.length; bits++) {
    const mine = both.filter((_, i) => bits & (1 << i));
    if (holds(a, both.filter((m) => !mine.includes(m))) && holds(b, mine)) return true;
  }
  return false;
}

/** 요건 줄(교양 줄이면 ge = true, 아니면 전공 쪽)에 적힌 과목 번호. 전공 쪽은 전공 학점이 되는 줄만(general 이면 generalRow 도) */
function requirementCodes(version, ge = false, general = false) {
  const s = new Set();
  for (const r of (version && version.requirements) || []) {
    if ((r.type === "ge") !== ge || (!ge && !general && generalRow(r))) continue;
    for (const c of rowCourses(r)) {
      s.add(c.code);
      for (const a of c.alt_codes || []) s.add(a);
    }
  }
  return s;
}

/** 학과가 다른 학과 학생을 위해 연 과목(for_others)을 그 학과의 주전공이나 복수전공 학생이 들었나 */
const forGuests = (course, program, role) => role !== "minor" && (program.for_others || []).some((p) => String(course.code).startsWith(p));

/**
 * 이 과목이 이 과정의 전공 과목인가: 교양이 아니고, 전공 요건 목록에 있거나 개설 학과가 같고 교과구분이 전필·전선(번호 앞자리가 정해진 과정은 그것까지).
 * 앞자리는 과정에 하나(code_prefixes)이고, 다른 과정과 나눠 쓰는 이름에는 그 이름의 것(dept_prefixes, update232)이 먼저다(역사학부로 합쳐진 국사학과, 수의과대학 하나로 여는 예과와 본과)
 * 판의 accept_prefixes(update230)로 시작하는 번호는 여는 학과와 교과구분이 달라도 전공이다(공과대학 공통 과목을 모두 전공선택으로 인정하는 에너지자원공학과)
 * for_others(update233)는 학과가 다른 학과 학생을 위해 여는 과목이다(단학기 전자기학). 그 학과를 부전공으로 하는 학생(role "minor")에게만 전공이고, 주전공과 복수전공이 들으면 일반선택이다
 * (부전공 줄에만 적힌 것도 그렇다. 주전공이나 복수전공 줄에 적힌 과목은 목록이 먼저다)
 * joint_prefixes(update238)는 학과가 주관하는 연합전공, 연계전공의 과목이다. 편람이 학과 이름으로 열어도 요건 줄에 적힌 것만 전공이다
 * 졸업 학점으로도 인정하지 않는 과목(아래 uncounted, update242)은 목록에 있어도 아니다. 한도를 두고 인정하는 다른 학과 과목(accept, update238)은 아니다. 다른 줄 목록에 적혀 있어도(공과대학 공통 과목 3학점 줄) 한도에 드는 과목이면(claim) 그렇다
 */
function ownCourse(course, program, version, sameCourse = (c) => c, role = null) {
  if (course.cls === "교양" || course.track || course.gave) return false; // track: 교과인증과정 트랙에 센 과목(countMajors, update246), gave: 학생이 전공 하나에 넣은 교양과 교직 과목(update286)
  const key = course.key || sameCourse(course.code);
  if (uncountedRow(course, key, version, role, sameCourse)) return false;
  if (acceptRules(version, role, sameCourse).some((a) => a.parts.some((p) => p.claim && p.has(course, key)))) return false;
  const guest = forGuests(course, program, role);
  if (version && listedKeys(version, guest, sameCourse).has(plainCode(key))) return true;
  if (isGraduate(course)) return false; // 대학원 과목은 그 과정의 줄에 적힌 것만(update269). 통계학과가 연 확률론 1 은 금융수학의 과목이고 통계학과의 전공은 아니다
  const roles = (version && version.accept_roles) || null; // 주전공에서만 인정하는 과정(미술대학, update235)
  if ((!roles || !role || roles.includes(role)) && ((version && version.accept_prefixes) || []).some((p) => String(course.code).startsWith(p))) return true;
  if (guest || !MAJOR_CLS.has(course.cls) || (program.joint_prefixes || []).some((p) => String(course.code).startsWith(p))) return false;
  return (program.depts || []).includes(course.dept) && ownNumber(program, course.dept, course.code);
}
/** '다른 곳에서 수강한 과목'에 전필이나 전선으로 직접 넣은 것(update286). 어느 전공의 것인지는 적지 않으므로 주전공의 과목으로 본다. 자유전공학부 학생은 고른 주전공 가운데 첫째다(shareMajors) */
const byHand = (c) => Boolean(c.manual) && !c.gave && MAJOR_CLS.has(c.cls);

const termKey = (c) => c.term ?? "";
/** 과정마다 학생이 넣거나(true) 뺀(false) 과목을 붙인 것(update286): p.words = Map(대표 번호 → { on, at: 적어 둔 열쇠들 }). given: {'과정 id|학기|과목 번호': true | false}(gradView), courses: 정리한 기록.
 *  적어 둔 학기에 그 과목이 없으면(재수강했거나 직접 넣은 과목의 학기를 고쳤다) 같은 과목의 다른 학기 기록에 새 학기부터 쓰고, 그러고도 남은 열쇠는 누를 때 같이 지운다. 시트에서 체크한 과목에는 쓰지 않는다.
 *  p.twice: 시간표의 과목을 '다른 곳에서 수강한 과목'에 전필이나 전선으로 또 넣은 것(twice). 직접 넣은 과목처럼 주전공(homeOf)에 넣은 것으로 보고, 시트에서 고른 것이 먼저다. 공과대학 전공을 여럿 고른 자유전공학부 학생은 어느 전공인지 몰라 보지 않는다 */
function withWords(picks, given, courses, sameCourse) {
  const home = homeOf(picks), twice = new Set(courses.filter((c) => c.twice).map((c) => c.key));
  return picks.map((p) => {
    const words = wordsFor(p, given, courses, sameCourse), more = p === home && twice.size > 0 && !picks.some((q) => neverBoth(p, q));
    return words.size || more ? { ...p, ...(words.size ? { words } : {}), ...(more ? { twice } : {}) } : p;
  });
}
function wordsFor(p, given, courses, sameCourse) {
  const head = `${p.program.id}|`, said = new Map(), words = new Map(), late = (a, b) => termOrder(b.term) - termOrder(a.term);
  for (const [k, on] of Object.entries(given || {})) {
    if (!k.startsWith(head) || typeof on !== "boolean") continue;
    const cut = k.indexOf("|", head.length), code = k.slice(cut + 1), key = sameCourse(code);
    said.set(key, [...(said.get(key) || []), { term: k.slice(head.length, cut), code, on, at: [k] }]);
  }
  for (const [key, list] of said) {
    const mine = courses.filter((c) => !c.checked && plainCode(c.key) === key).sort(late), exact = (c) => list.find((x) => x.term === termKey(c) && x.code === c.code);
    const there = new Set(mine.map(exact)), loose = list.filter((x) => !there.has(x)).sort(late);
    const hits = mine.map((c) => [c.key, exact(c) || loose.shift()]).filter(([, x]) => x);
    for (const [k, x] of hits) words.set(k, { on: x.on, at: [...x.at, ...loose.flatMap((y) => y.at)] });
  }
  return words;
}
const saidOf = (p, key) => (p.words && p.words.get(key)) || null;
/** 학생이 과정 p 에 넣었나(true) 뺐나(false). 고른 적이 없으면 null */
const wordOf = (p, key) => (saidOf(p, key) ? saidOf(p, key).on : p.twice && p.twice.has(key) ? true : null);
/** 시간표에도 있어서 빠진 직접 넣은 과목(tidyRecords 의 duplicates)을 지울 때 given 에 함께 적을 것: {'manual:…': {'과정 id|학기|과목 번호': true}}. 적지 않고 지우면 그 과목이 주전공에서도 말없이 빠진다 */
function twiceWords(picks, duplicates) {
  const p = picks.find((q) => q.twice);
  return Object.fromEntries((p ? duplicates : []).filter((c) => p.twice.has(c.byKey) && !saidOf(p, c.byKey)).map((c) => [c.code, { [`${p.program.id}|${c.by ?? ""}|${c.byCode}`]: true }]));
}
/** 학과 dept 가 연 과목 가운데 이 과정의 번호인가. 번호를 나눠 적지 않은 학과는 모두 그렇다 */
function ownNumber(program, dept, code) {
  const pre = (program.dept_prefixes || {})[dept] || program.code_prefixes || [];
  return !pre.length || pre.some((p) => String(code).startsWith(p));
}

/** 전공 요건 줄에 적힌 과목의 대표 번호들. noMinor: 부전공만의 줄은 빼고 */
const listedKeys = perVersion((version, noMinor, sameCourse) => {
  const forMajors = (r) => !(r.applies_to || []).length || r.applies_to.some((x) => x !== "minor");
  return new Set([...requirementCodes(noMinor ? { requirements: (version.requirements || []).filter(forMajors) } : version)].map((c) => sameCourse(plainCode(c))));
});

/** 과목 하나만 보고 이 과정의 전공이 될 수 있나: 제 과목이거나, 학과가 번호로 정해 둔 다른 학과의 인정 과목. 인정 한도는 보지 않는다(한도까지 본 답은 majorCourses) */
export function isMajorCourse(course, program, version, sameCourse = (c) => c, role = null) {
  if (ownCourse(course, program, version, sameCourse, role)) return true;
  const key = course.key || sameCourse(course.code);
  return course.cls !== "교양" && !uncountedRow(course, key, version, role, sameCourse) && acceptRules(version, role, sameCourse).some((a) => a.parts.some((p) => (p.claim || p.lists(key)) && p.has(course, key)));
}

// ---------------------------------------------------------------- 졸업 학점으로도 인정하지 않는 과목(update242)

/**
 * 이 과정이 졸업 학점으로도 인정하지 않는 과목: Map(대표 번호 → 규칙이 적힌 줄). 줄의 uncounted(scripts/requirement_accepts.py UNCOUNTED):
 *  { courses: 과목 목록, prefixes: 번호 앞자리, depts: 앞자리가 맞아도 이 학과가 연 과목만(학과를 모르는 기록은 번호로만 본다), not: 빼는 번호 }
 * 이 과정의 요건 줄과 전공에 세지 않고, 주전공이면 졸업 학점에서도 뺀다. 다른 전공의 줄은 그대로다(전기·정보공학부가 인정하지 않는 과목도 복수전공 학과에서는 셀 수 있다)
 */
function uncountedCourses(courses, version, role, sameCourse = (c) => c) {
  const out = new Map();
  for (const c of courses) {
    const key = c.key || sameCourse(c.code), row = uncountedRow(c, key, version, role, sameCourse);
    if (row) out.set(key, row);
  }
  return out;
}
const uncountedRow = (c, key, version, role, sameCourse) => (uncountedRules(version, role, sameCourse).find((x) => x.has(c, key)) || { row: null }).row;
const uncountedRules = perVersion((version, role, sameCourse) => (version.requirements || []).filter((r) => r.uncounted && (!role || !(r.applies_to || []).length || r.applies_to.includes(role))).map((row) => {
  const u = row.uncounted, keys = new Set((u.courses || []).flatMap((c) => [c.code, ...(c.alt_codes || [])]).map(sameCourse)), not = new Set((u.not || []).map(sameCourse));
  return { row, has: (c, key) => !not.has(plainCode(key)) && (keys.has(plainCode(key)) || ((u.prefixes || []).some((p) => String(c.code).startsWith(p)) && (!u.depts || !c.dept || u.depts.includes(c.dept)))) };
}));

/** 판, 같은 과목 함수, 역할마다 한 번만 만드는 목록(과목마다 다시 만들지 않는다). 판이 없으면 빈 목록 */
function perVersion(make) {
  const store = new WeakMap(), at = (map, k, fresh) => map.get(k) || map.set(k, fresh()).get(k);
  return (version, role, sameCourse) => {
    if (!version) return [];
    const byRole = at(at(store, version, () => new WeakMap()), sameCourse, () => new Map());
    if (!byRole.has(role)) byRole.set(role, make(version, role, sameCourse));
    return byRole.get(role);
  };
}

// ---------------------------------------------------------------- 전공으로 인정하는 다른 학과 과목(update238)

const roleValue = (x, role) => (x != null && typeof x === "object" ? x[role] ?? null : x ?? null);

/**
 * 비슷한 과목을 모두 수강해도 몇 과목만 전공으로 인정하는 묶음들(update267): [{ keys: 대표 번호들, most: 인정하는 과목 수 }]. 줄(이수 규칙 줄도)의 similar(scripts/requirement_accepts.py SIMILAR)
 * [{ codes: [번호 …], most?: 2 }] 에서 온다. 체육교육과의 스포츠심리학과 운동학습 및 제어, 연합전공의 논리설계와 논리설계 및 실험. 모두 그 과정의 과목인 묶음이다: 한도를 두고 인정하는 다른 학과 과목끼리나 그것과
 * 제 학과 과목은 accept 의 twins 다. 나간 앱은 similar 를 몰라서 다 인정한다
 */
const similarSets = perVersion((version, role, sameCourse) => (version.requirements || []).filter((r) => r.similar && (!role || !(r.applies_to || []).length || r.applies_to.includes(role)))
  .flatMap((r) => r.similar.map((s) => ({ keys: [...new Set(s.codes.map(sameCourse))], most: s.most || 1 }))));

/**
 * 과정 p 의 전공 과목(own: 대표 번호들) 가운데 비슷한 과목이라 인정하지 않는 것(대표 번호들). list: 학점을 받은 과목(먼저 들은 것부터).
 * 어느 것을 인정할지는 학과가 정해 두지 않아서, 남는 요건이 가장 적은 쪽으로 본다. 같으면 인정하는 학점이 많은 쪽, 그다음 먼저 들은 쪽
 */
function surplus(list, own, p, sameCourse) {
  const out = new Set(), keyOf = (c) => c.key || sameCourse(c.code);
  for (const { keys, most } of similarSets(p.version, p.role, sameCourse)) {
    const got = list.filter((c) => own.has(keyOf(c)) && keys.includes(keyOf(c)));
    if (got.length <= most) continue;
    // 이 과목들이 목록에 있는 줄만 다시 센다(p.version 은 그 학번의 줄만 남긴 것이다). 묶음이 적힌 줄은 규칙으로 남긴다
    const version = { ...p.version, requirements: p.version.requirements.filter((r) => r.similar || (!r.sum && [...rowKeys(r, sameCourse)].some((k) => keys.includes(k))))
      .map(({ entry_years, selected, ...r }) => (r.sum ? { ...r, type: "rule" } : r)) };
    let best = null;
    for (let bits = 1; bits < 1 << got.length; bits++) { // 뒤에 들은 것(got 의 뒤)부터 빼 본다
      const lost = got.filter((_, i) => bits & (1 << (got.length - 1 - i)));
      if (lost.length !== got.length - most) continue;
      const twins = new Set([...out, ...lost.map(keyOf)]), counted = { own, accepted: new Map(), rules: new Map(), off: new Map(), away: new Set(), twins, given: new Map(), byWord: new Set() };
      const left = evaluateRows(p.program, version, list, { role: p.role, sameCourse, counted }).filter((r) => r.state === "remaining").map(lackOf).reduce((n, x) => n + x.count * RM_SLOT + x.credits, 0);
      const cost = [left, lost.reduce((n, c) => n + (Number(c.earned) || 0), 0)];
      if (!best || (cost.map((v, i) => v - best.cost[i]).find((v) => v) ?? 0) < 0) best = { cost, lost };
    }
    for (const c of best.lost) out.add(keyOf(c));
  }
  return out;
}

/** 줄 r 의 목록에서 대표 번호가 keys 에 드는 과목을 뺀 것(그런 과목이 없으면 r 그대로) */
function leftOut(r, keys, sameCourse) {
  if (!keys.size || ![...rowKeys(r, sameCourse)].some((k) => keys.has(k))) return r;
  const e = r.extra, cut = (x) => ({ ...x, ...(x.courses ? { courses: x.courses.filter((c) => !keys.has(sameCourse(c.code))) } : {}), ...(x.codes ? { codes: x.codes.filter((c) => !keys.has(sameCourse(c))) } : {}) });
  return { ...cut(r), ...(e ? { extra: { ...e, ...(e.groups ? { groups: e.groups.map(cut) } : {}), ...(e.paths ? { paths: e.paths.map(cut) } : {}) } } : {}) };
}

/**
 * 판에 적힌 인정 규칙을 셀 수 있는 꼴로. 줄의 accept(scripts/requirement_accepts.py):
 *  { name: 규칙이 둘인 과정에서 화면이 가르는 이름(update242), roles: 인정하는 역할(없으면 그 줄의 applies_to), max: 학점 한도, count: 과목 수 한도(숫자 하나거나 역할마다 {single: 15, parallel: 12}. 없으면 한도 없음),
 *    letter: 참이면 S/U 로 들은 과목은 인정하지 않음(학기를 적으면 그 학기 수강분부터), alone: 함께 이수하는 다른 전공에 센 과목은 인정하지 않음(참이거나 그런 역할들),
 *    twins: [[인정 과목, 제 학과 과목 …]] 내용이 같은 제 학과 과목을 들었으면 인정하지 않음,
 *    parts: [{ courses: 과목 목록, prefixes: 번호 앞자리, depts: 개설학과(전필과 전선만. every 면 교과구분을 보지 않음), any: 모든 학과의 전필과 전선(넷 가운데 하나에만 맞으면 된다),
 *              not: 빼는 번호나 앞자리, from·until: 인정하는 수강 학기, max·count: 이 부분의 한도, by_main: [주전공 학과의 과목 한도, 그 밖의 과목 한도],
 *              claim: 다른 줄 목록에 적힌 과목이어도 이 한도에 넣음 }] }
 * 줄의 graduate { depts: 개설학과 | prefixes: 번호 앞자리, levels?: 이수과정(없으면 모두), max?, roles? }(update274): 3학년부터 수강한 대학원 과목을 번호를 적지 않고 전공선택으로 인정하는 학과(생명과학부, 물리학전공, 수리과학부, 지리학과). 규칙 id 는
 * '줄 id#graduate' 이고 학생이 졸업 학점에 넣은 과목만 온다. 나간 앱은 accept.parts 의 모르는 값을 무시하고 넓게 인정하게 되어 따로 적는다
 */
const acceptRules = perVersion((version, role, sameCourse) => {
  const out = [], majors = requirementCodes(version);
  const general = new Set([...requirementCodes(version, false, true)].filter((c) => !majors.has(c)).map(sameCourse)); // 들어도 일반선택 학점인 줄(generalRow)의 과목은 학과가 맞아도 전공이 아니다
  for (const r of (version.requirements || []).filter((x) => x.accept)) {
    const a = r.accept, roles = a.roles || r.applies_to || [];
    if (role && roles.length && !roles.includes(role)) continue;
    const parts = (a.parts || []).flatMap((p) => {
      const keys = p.courses ? new Set(p.courses.flatMap((c) => [c.code, ...(c.alt_codes || [])]).map(sameCourse)) : null, depts = p.depts ? new Set(p.depts) : null;
      const no = (p.not || []).map((x) => [x, sameCourse(x)]), begins = (code, list) => list.some((x) => code.startsWith(x));
      const has = (c, slot) => {
        const code = String(c.code), key = plainCode(slot), at = termOrder(c.term); // slot: 여러 학기 수강하는 과목이면 칸의 번호(update244)
        if (c.cls === "교양" || c.cls === "교직" || c.track || c.gave || no.some(([x, k]) => code.startsWith(x) || k === key)) return false;
        if (at >= 0 && ((p.from && at < termOrder(p.from)) || (p.until && at > termOrder(p.until)))) return false;
        if (keys && keys.has(key)) return true;
        if (isGraduate(c) || general.has(key)) return false; // 대학원 과목은 목록에 적은 것만
        if (p.prefixes && begins(code, p.prefixes)) return true;
        return Boolean(p.any || depts) && (p.every || MAJOR_CLS.has(c.cls)) && Boolean(c.dept) && (Boolean(p.any) || depts.has(c.dept));
      };
      const base = { has, claim: Boolean(p.claim), lists: (key) => Boolean(keys && keys.has(plainCode(key))), max: roleValue(p.max, role), count: roleValue(p.count, role), main: null };
      return p.by_main ? p.by_main.map((max, i) => ({ ...base, max, main: i === 0 })) : [base];
    });
    out.push({ id: r.id, name: a.name || null, max: roleValue(a.max, role), count: roleValue(a.count, role), letter: a.letter || null, alone: a.alone === true || (Array.isArray(a.alone) && a.alone.includes(role)), parts,
      twins: new Map((a.twins || []).map(([x, ...ys]) => [sameCourse(x), ys.map(sameCourse)])) });
  }
  for (const r of (version.requirements || []).filter((x) => x.graduate)) {
    const g = r.graduate, roles = g.roles || r.applies_to || [];
    if (role && roles.length && !roles.includes(role)) continue;
    const has = (c) => isGraduate(c) && c.cls !== "교양" && c.cls !== "교직" && !c.track && !c.gave && (!g.levels || g.levels.includes(c.level)) && (g.prefixes ? g.prefixes.some((x) => String(c.code).startsWith(x)) : g.depts.includes(c.dept));
    out.push({ id: `${r.id}#graduate`, name: GRADUATE, max: g.max ?? null, count: null, letter: null, alone: false, parts: [{ has, claim: false, lists: () => false, max: null, count: null, main: null }], twins: new Map() });
  }
  return out;
});

/**
 * 한도 안에서 학점이 가장 많아지는 과목들(accept 하나). list: [{c, key, part, credits, dup}](먼저 들은 것부터), limits: {max, count, dups}. part 는 parts 의 하나(그 부분의 한도 max·count).
 * 과목을 쪼개 세지 않는다(한도 12학점에 4, 4, 3, 3학점이면 11학점). 학점이 같으면 다른 전공과 겹치지 않는 쪽, 그다음 먼저 들은 쪽
 */
function fitAccepted(list, { max, count, dups }) {
  const capped = [...new Set(list.map((x) => x.part))].filter((p) => p.max != null || p.count != null);
  let states = new Map([["", { credits: 0, n: 0, dup: 0, part: capped.map(() => [0, 0]), prev: null, x: null }]]);
  for (const x of list) {
    const next = new Map(states), i = capped.indexOf(x.part);
    for (const s of states.values()) {
      const t = { credits: s.credits + x.credits, n: s.n + 1, dup: s.dup + (x.dup ? 1 : 0), part: s.part, prev: s, x };
      if ((max != null && t.credits > max) || (count != null && t.n > count) || t.dup > dups) continue;
      if (i >= 0) {
        const [cr, n] = [s.part[i][0] + x.credits, s.part[i][1] + 1];
        if ((x.part.max != null && cr > x.part.max) || (x.part.count != null && n > x.part.count)) continue;
        t.part = s.part.map((v, j) => (j === i ? [cr, n] : v));
      }
      const id = `${t.credits}|${count != null ? t.n : ""}|${t.dup}|${t.part.join("|")}`;
      if (!next.has(id)) next.set(id, t);
    }
    states = next;
  }
  let best = [...states.values()].reduce((a, b) => (b.credits > a.credits || (b.credits === a.credits && b.dup < a.dup) ? b : a));
  const out = [];
  for (; best.x; best = best.prev) out.unshift(best.x);
  return out;
}

/** 전공 과목을 겹쳐 셀 수 없는 과정: 부전공, 연계전공, 학생설계전공(2026학년도 1학기 다전공 중복 인정 기준. 주전공, 복수전공, 연합전공끼리만 함께 센다) */
const sharesNone = (p) => p.role === "minor" || ["linked", "designed"].includes(partnerKind(p.program, p.role));
/** 함께 고른 전공끼리 전공학점을 겹쳐 인정하지 않는 짝(update263): 자유전공학부 학생이 고른 공과대학 전공들. fitPicks 가 그 단과대학 이름을 apart 로 붙인다 */
const neverBoth = (p, q) => p !== q && Boolean(p.apart) && p.apart === q.apart;

/**
 * 과정마다 전공으로 세는 과목(update238): [{ own: Set(대표 번호), accepted: Map(대표 번호 → 규칙 줄 id), rules: Map(규칙 줄 id → {name?, max, count, credits, taken, over}), off: uncountedCourses 의 답,
 *  away: Set(제 과목이지만 겹쳐 인정하지 않는 다른 전공에 둔 것), twins: Set(제 과목이지만 비슷한 과목을 인정해서 뺀 것, surplus),
 *  given: Map(대표 번호 → 줄)(목록 '학과에서 인정받은 과목'에서 이 전공에 든 것: 다른 곳에서 수강해 전필이나 전선으로 넣은 과목과 학생이 넣은 과목), byWord: Set(학생이 넣은 것, update286) }](picks 와 같은 차례).
 * own 은 그 과정이 연 전공 과목과 요건 줄에 적힌 과목(주전공이면 다른 곳에서 수강해 전필이나 전선으로 넣은 과목도, byHand), accepted 는 인정 규칙(accept)의 한도 안에서 고른 다른 학과 과목(전공선택으로 센다). over 는 규칙에는 맞지만 세지 않은 것(다른 규칙으로 인정한 것은 빼고)이고
 * 까닭(why, update241)이 붙는다: limit 학점이나 과목 수 한도, shared 다른 전공에 이미 셈, twin 내용이 같은 제 학과 과목을 들음, letter S/U 로 들음, general 교과인증과정에 일반선택으로 씀(update287).
 * 다른 전공에 이미 센 과목은 겹쳐 셀 수 있는 과목 수(common.json multi_overlap, 3과목)가 남은 만큼만, 주전공부터 인정한다. 부전공, 연계전공, 학생설계전공과는 겹쳐 세지 않는다
 * 겹쳐 인정하지 않는 전공끼리(apart, update263)는 둘 다의 전공인 과목을 한쪽에만 둔다. 어느 쪽인지는 학생이 정하므로 전공 학점이 더 모자란 쪽에 두어, 두 전공을 다 채울 수 있으면 채운 것으로 본다
 * 다른 학과에서 인정한 과목이 그 전공에 없어도 되면 모자라는 전공이 쓰게 한다(handOver, update268)
 * picks 의 words(withWords)는 학생이 전공에 넣고 뺀 과목이다(update286): 뺀 것은 over 에 까닭 없이(why null) 남고, 넣은 것은 다 정한 뒤에 더한다(규칙에 맞는 것은 그 규칙의 taken 에 word: true 로)
 */
export function majorCourses(courses, picks, { sameCourse = (c) => c, rules = null, lectureLang = null } = {}) {
  const both = shareMajors(courses, picks, { sameCourse, rules });
  if (!picks.some((p) => picks.some((q) => neverBoth(p, q)))) return handOver(courses, picks, both, { sameCourse, rules, lectureLang });
  const keyOf = (c) => c.key || sameCourse(c.code), holds = (i, k) => both[i].own.has(k) || both[i].accepted.has(k);
  const list = courses.filter((c) => !c.failed && c.cls !== "교양"), heldBy = (k) => picks.map((_, i) => i).filter((i) => holds(i, k) && picks.some((q, j) => holds(j, k) && neverBoth(picks[i], q)));
  const left = picks.map((p, i) => (Number(((p.version && p.version.credits) || {})[p.role]) || 0)
    - list.filter((c) => holds(i, keyOf(c)) && !heldBy(keyOf(c)).includes(i)).reduce((s, c) => s + (Number(c.earned) || 0), 0));
  const away = picks.map((p, i) => new Set(list.map(keyOf).filter((k) => !holds(i, k) && picks.some((q, j) => holds(j, k) && neverBoth(p, q))))); // 한도에 자리가 나도 다른 전공이 이미 인정한 과목은 가져오지 않는다
  for (const c of list) {
    const k = keyOf(c), homes = heldBy(k), asked = homes.filter((i) => wordOf(picks[i], k) === true); // 학생이 넣은 전공이 먼저다(update286)
    if (!homes.length) continue;
    const home = (asked.length ? asked : homes).reduce((a, b) => (left[b] > left[a] ? b : a));
    left[home] -= Number(c.earned) || 0;
    for (const i of homes) if (i !== home) away[i].add(k); // 두 전공에 다 넣었어도(기기 둘에서 따로 골랐다) 한쪽만이다
  }
  return handOver(courses, picks, shareMajors(courses, picks, { sameCourse, rules, away }), { sameCourse, rules, lectureLang, away });
}

/** 다른 학과 과목을 어느 전공에 두는지에 따라 값이 바뀌는 줄만 둔 판: 전공 학점의 합, 인정 과목을 세는 줄, 전공에서 외국어진행강좌 몇 과목. 합이 가리키는 줄(but)과 졸업 학점으로도 인정하지 않는 과목의 규칙은 셀 때 쓴다 */
const majorSums = perVersion((version) => {
  const rows = version.requirements || [], but = new Set(rows.flatMap((r) => (r.sum && r.sum.but) || []));
  return { ...version, requirements: rows.filter((r) => (r.sum && r.sum.of === "major") || r.accept || (r.foreign && (r.foreign.major_count || r.foreign.major_credits)) || r.uncounted || r.similar || but.has(r.id)) };
});
/** 전공끼리 겹쳐 인정하는 과목 수의 한도 */
const shareMax = (rules) => (rules && rules.multi_overlap && rules.multi_overlap.max_courses) || 3;
/** 교양 줄을 뺀 판(update290) */
const majorRows = perVersion((version) => ({ ...version, requirements: (version.requirements || []).filter((r) => r.type !== "ge") }));
/**
 * 한 번 나눈 것(got)을 모자라는 전공에 맞게 고친다(update268). 어느 전공으로 인정받을지는 학생이 정하니, 다른 학과에서 인정한 과목(accepted)이 그 전공에 없어도 되면 내놓는다:
 *  - 모자라는 전공도 인정하는 과목이면 거기에 둔다. 통계학과는 다른 학과의 전공 과목을 한도 없이 인정해서, 인공지능 연합전공을 함께 이수하는 학생의 컴퓨터공학부 과목이 모두 통계학과로 가고
 *    인공지능에는 겹쳐 인정하는 3과목만 들어갔다
 *  - 겹쳐 인정하는 과목이면 그 자리(3과목 가운데 하나)를 모자라는 전공이 쓴다. 경제학부가 인류학과 과목 하나를 겹쳐 인정하면, 인류학과는 경제학부 과목을 둘밖에 인정하지 못했다
 * 그 전공의 어느 줄이 덜 모자라게 되고, 어느 전공의 어느 줄도 더 모자라지 않고, 내놓은 과목을 다른 전공이 세고 있을 때만 고친다. 제 학과 과목은 내놓지 않는다
 * 그래도 모자라면 제 요건 줄에 적힌 다른 학과의 과목도 내놓는다(update290). 사회학과와 함께 이수하는 경영학과는 학점이 남아도 제 목록에 적힌 산업조직론을 내놓지 않아서, 겹쳐 인정하는 3과목이 다 찬 학생의
 * 사회학과가 3학점 모자랐다. 이런 과목은 전공필수나 몇 중 몇 줄에도 적혀 있으니, 내놓은 과목이 없다고 보고도 전공 줄(majorRows)이 하나도 더 모자라거나 확인 필요가 되지 않을 때만이다.
 * 하나를 내놓아서 자리가 나지 않으면 여럿을 함께 내놓는다: 경제학부와 경영학과가 둘 다 목록에 적은 과목을 여섯 들은 학생은 넷을 내놓아야 세 자리 가운데 하나가 빈다
 */
function handOver(courses, picks, got, { sameCourse, rules, lectureLang, away = picks.map(() => new Set()) }) {
  const passed = (i) => [...got[i].rules.values()].flatMap((r) => r.over.filter((x) => x.why === "shared").map((x) => x.key)); // 다른 전공에 두어서 인정하지 못한 과목
  if (!picks.some((_, i) => passed(i).length)) return got;
  const partners = picks.map((p) => partnersOf(p, picks)), held = (major, k, but = null) => major.some((m, n) => n !== but && (m.own.has(k) || m.accepted.has(k)));
  const keyOf = (c) => c.key || sameCourse(c.code), rec = new Map(courses.map((c) => [keyOf(c), c])), worse = (now, was) => now.some((l, m) => l.some((n, r) => n > was[m][r]));
  const rowsOf = (major, table, list) => picks.map((p, i) => (!p.version ? [] : evaluateRows(p.program, relieved(table(p.version, p.role, sameCourse), p.role, partners[i]), list(major[i]), { role: p.role, partners: partners[i], sameCourse, lectureLang, counted: major[i] })));
  const lack = (major) => rowsOf(major, majorSums, () => courses).map((rows) => rows.map((r) => r.leftAll ?? (r.state === "remaining" ? lackOf(r).count * RM_SLOT + lackOf(r).credits : 0))); // 줄마다 모자란 양
  const bare = (major) => rowsOf(major, majorRows, (m) => courses.filter((c) => !m.away.has(keyOf(c)))).map((rows) => rows.map((r) => (r.state === "remaining" ? 1 + lackOf(r).count * RM_SLOT + lackOf(r).credits : Number(r.state === "check")))); // 내놓은 과목 없이 본 전공 줄
  /** 과정 j 의 요건 줄에 적혀 있지만 다른 학과가 연 과목들 */
  const guests = (j) => [...got[j].own].filter((k) => { const c = rec.get(k); return c && c.dept && !c.manual && !(picks[j].program.depts || []).includes(c.dept); });
  const firm = away, stays = (j, k) => got[j].byWord.has(k) || (wordOf(picks[j], k) === true && picks.some((q) => neverBoth(picks[j], q))); // 겹쳐 인정하지 않는 전공에 학생이 넣은 과목은 그 전공에만 있다
  /** 겹쳐 인정해서 한도의 자리를 쓰는 과목들 */
  const seats = (major) => new Set(major.flatMap((m, n) => (sharesNone(picks[n]) ? [] : [...m.own, ...m.accepted.keys()].filter((k) => major.some((o, q) => q !== n && !sharesNone(picks[q]) && (o.own.has(k) || o.accepted.has(k))))).map(plainCode)));
  let left = lack(got), given = [], stood = null; // stood: 내놓기 전의 bare
  for (const more of [false, true]) picks.forEach((_, i) => {
    for (let moved = true; moved && left[i].some((n) => n > 0);) {
      const want = new Set(passed(i));
      const spare = picks.flatMap((_, j) => (j === i ? [] : [...got[j].accepted.keys(), ...(more ? guests(j) : [])].filter((k) => !stays(j, k) && (want.has(k) || held(got, k, j))).map((k) => [j, k]))).sort((a, b) => Number(want.has(b[1])) - Number(want.has(a[1]))); // 그대로 둘 수 있는 과목부터
      /** 과목들(turns: [내놓는 과정, 과목])을 내놓고 다시 나눈 것. 어느 줄이든 더 모자라게 되면 null */
      const hand = (turns) => {
        const keys = turns.map(([, k]) => k), next = away.map((old, n) => new Set(n === i ? [...old].filter((x) => !keys.includes(x)) : [...old, ...turns.flatMap(([j, k]) => (j === n ? [k, ...passed(j)] : []))])); // 내놓은 전공이 그 자리에 다른 과목을 다시 넣지 않게
        const then = shareMajors(courses, picks, { sameCourse, rules, away: next, firm }), now = lack(then);
        return worse(now, left) || [...given, ...keys].some((x) => !held(then, x)) || (more && worse(bare(then), (stood ||= bare(got)))) ? null : { then, now, next, turns, keys };
      };
      const helps = (x) => Boolean(x) && x.now[i].some((n, r) => n < left[i][r]), able = [];
      const used = more ? seats(got) : new Set(), size = used.size - shareMax(rules) + 1; // 자리 하나가 비려면 내놓아야 하는 과목 수
      let best = null;
      for (const turn of want.size ? spare : []) {
        const x = size > 1 && !want.has(turn[1]) ? null : hand([turn]);
        if (helps(x)) { best = x; break; }
        if (used.has(plainCode(turn[1]))) able.push(turn);
      }
      if (!best && size > 1 && able.length >= size) {
        const first = hand(able.slice(0, size));
        if (helps(first)) best = first;
        let turns = [];
        for (const turn of best ? [] : able) { // 내놓을 수 없는 것이 섞여 있다: 하나씩 더해 본다
          const x = hand([...turns, turn]);
          if (helps(x)) { best = x; break; }
          if (x) turns = x.turns;
        }
      }
      moved = Boolean(best);
      if (best) [got, left, away, given] = [best.then, best.now, best.next, [...given, ...best.keys]];
    }
  });
  return got;
}
/** 과정 p 와 함께 이수하는 과정의 종류들(update190). 자유전공학부 학생이 고른 다른 주전공도 복수전공처럼 본다(update263): 부전공, 연계전공, 학생설계전공과만 병행하는 학점이 아니다 */
const partnersOf = (p, picks) => picks.filter((q) => q !== p && (!asMajor(q) || (p !== picks[0] && asMajor(p) && q !== picks[0]))).map((q) => partnerKind(q.program, q.role, p.program));
/** 직접 넣은 전공 과목이 드는 전공(byHand): 주전공. 자유전공학부 학생은 고른 주전공 가운데 첫째다 */
const mainOf = (picks) => (picks[0] && ["single", "parallel"].includes(picks[0].role) ? picks[0] : null), homeOf = (picks) => mainOf(picks) && (picks.find((p) => p !== picks[0] && asMajor(p)) || picks[0]);
/** majorCourses 한 번. away: 과정마다 다른 전공에 둔 과목(대표 번호). 없으면 겹쳐 인정하지 않는 짝도 저마다 센다. firm: 그 가운데 학생이 넣어도 들어오지 않는 것. 모자라는 전공에 내놓은 과목(handOver)은
 *  학생이 다시 넣으면 두 전공에 다 든다(update290) */
function shareMajors(courses, picks, { sameCourse, rules, away = null, firm = away }) {
  const lim = shareMax(rules), keyOf = (c) => c.key || sameCourse(c.code);
  const list = courses.filter((c) => !c.failed && c.cls !== "교양")
    .map((c, i) => [c, i]).sort((a, b) => termOrder(a[0].term) - termOrder(b[0].term) || a[1] - b[1]).map(([c]) => c);
  const line = (c) => ({ code: turnCode(c, keyOf(c)), name: c.name || c.code, credits: Number(c.earned) || 0, term: c.term ?? null, key: keyOf(c), checked: Boolean(c.checked), given: true });
  const main = mainOf(picks), home = homeOf(picks);
  const spent = new Set(list.filter((c) => c.general).map(keyOf)); // 교과인증과정에 일반선택으로 쓴 과목(certsOf, update287): 전공에 자리가 나도 들어오지 않는다
  const out = picks.map((p, i) => {
    const off = uncountedCourses(courses, p.version, p.role, sameCourse), mine = list.filter((c) => ownCourse(c, p.program, p.version, sameCourse, p.role) || (p === home && byHand(c) && wordOf(p, keyOf(c)) !== false)).map(keyOf), gone = (k) => Boolean(away) && away[i].has(k);
    const own = new Set(mine.filter((k) => !gone(k) && !spent.has(k))), twins = surplus(spent.size ? list.filter((c) => !c.general) : list, own, p, sameCourse);
    for (const k of twins) own.delete(k);
    for (const k of mine) if (spent.has(k) && !gone(k)) twins.add(k); // 제 과목인데 어느 전공도 세지 않던 것은 비슷한 과목을 인정해서 뺀 것뿐이다
    return { own, accepted: new Map(), rules: new Map(), off, away: new Set(mine.filter(gone)), twins, given: new Map(list.filter((c) => c.manual && own.has(keyOf(c))).map((c) => [keyOf(c), line(c)])), byWord: new Set() };
  });
  const holders = (k) => picks.filter((_, i) => out[i].own.has(k) || out[i].accepted.has(k));
  let shared = new Set(list.filter((c) => c.cls !== "교직").map(keyOf).filter((k) => { const h = holders(k); return h.length > 1 && !h.some(sharesNone); }).map(plainCode)).size; // 여러 학기 수강하는 과목도 한 과목(update244)
  const taken = new Set(list.map(keyOf)), place = new Map(list.map((c, i) => [keyOf(c), i]));
  picks.forEach((p, i) => {
    const mainDepts = main && main !== p ? new Set(main.program.depts || []) : null;
    for (const a of acceptRules(p.version, p.role, sameCourse)) {
      const fits = [], out1 = [], lone = [];
      for (const c of list) {
        const key = keyOf(c);
        if (out[i].own.has(key) || out[i].away.has(key) || out[i].twins.has(key) || out[i].accepted.has(key) || out[i].off.has(key) || forGuests(c, p.program, p.role)) continue; // 다른 학과 학생을 위해 연 제 학과 과목은 '자연과학대학 전공 과목'에도 들지 않는다
        const part = a.parts.find((x) => x.has(c, key) && (x.main == null || x.main === Boolean(mainDepts && (mainDepts.has(c.dept) || out[picks.indexOf(main)].own.has(key)))));
        if (!part) continue;
        const others = holders(key), x = { c, key, part, credits: Number(c.earned) || 0, dup: others.length > 0 };
        if (wordOf(p, key) === false) { out1.push({ ...x, why: null }); continue; } // 학생이 뺐다(update286)
        const why = a.letter && c.grade === "S" && (a.letter === true || termOrder(c.term) >= termOrder(a.letter)) ? "letter"
          : (a.twins.get(plainCode(key)) || []).some((k) => taken.has(k)) ? "twin" : x.dup && (a.alone || sharesNone(p) || others.some((q) => sharesNone(q) || (away && neverBoth(p, q)))) || (away && away[i].has(key)) ? "shared" : null;
        if (why) out1.push({ ...x, why });
        else (c.general ? lone : fits).push(x);
      }
      const got = fitAccepted(fits, { max: a.max, count: a.count, dups: Math.max(0, lim - shared) });
      const past = (max, count, l, x) => (max != null && l.reduce((s, y) => s + y.credits, x.credits) > max) || (count != null && l.length >= count);
      const full = (x) => past(a.max, a.count, got, x) || past(x.part.max, x.part.count, got.filter((y) => y.part === x.part), x);
      for (const x of fits) if (!got.includes(x)) out1.push({ ...x, why: !x.dup || full(x) ? "limit" : "shared" }); // 고르지 못한 것의 까닭. 한도에 걸리지 않으면 전공끼리 겹쳐 셀 수 있는 과목 수가 다 찬 것이다
      for (const x of lone) out1.push({ ...x, why: full(x) ? "limit" : "general" });
      for (const x of got) out[i].accepted.set(x.key, a.id);
      shared += got.filter((x) => x.dup).length;
      const show = (x) => ({ code: turnCode(x.c, x.key), name: x.c.name || x.c.code, credits: x.credits, term: x.c.term ?? null, key: x.key, checked: Boolean(x.c.checked), part: a.parts.indexOf(x.part) });
      out[i].rules.set(a.id, { ...(a.name ? { name: a.name } : {}), max: a.max, count: a.count, credits: got.reduce((s, x) => s + x.credits, 0), taken: got.map(show), over: out1.map((x) => ({ ...show(x), why: x.why })) });
    }
    for (const r of out[i].rules.values()) r.over = r.over.filter((x) => !out[i].accepted.has(x.key)); // 한 규칙의 한도를 넘었어도 다른 규칙으로 인정한 과목이면 빠진 것이 아니다
  });
  // 학생이 넣은 과목(update286)은 맨 끝에 더한다: 인정 한도도 겹쳐 인정하는 과목 수도 쓰지 않아서, 앱이 정한 나머지는 이 전공에서도 다른 전공에서도 그대로다
  picks.forEach((p, i) => {
    const m = out[i];
    for (const c of list) {
      const key = keyOf(c);
      if (wordOf(p, key) !== true || c.track || m.own.has(key) || m.accepted.has(key) || m.off.has(key) || (firm && firm[i].has(key))) continue;
      m.byWord.add(key);
      if (m.twins.delete(key) || m.away.delete(key)) { m.own.add(key); continue; }
      const [id, rule] = [...m.rules].find(([, r]) => r.over.some((x) => x.key === key)) || ["given", null];
      m.accepted.set(key, id);
      if (!rule) { m.given.set(key, line(c)); continue; }
      const { why, ...x } = rule.over.find((y) => y.key === key);
      rule.taken.push({ ...x, word: true });
      rule.credits += x.credits;
      for (const r of m.rules.values()) r.over = r.over.filter((y) => y.key !== key);
    }
    for (const r of m.rules.values()) for (const l of [r.taken, r.over]) l.sort((a, b) => place.get(a.key) - place.get(b.key)); // 넣고 빼도 줄의 차례는 그대로
  });
  return out;
}

/** 들은 과목 기록(tidyRecords 앞의 것)과 고른 과정들 → 과정마다 '이 과목은 전공인가'(인정 한도와 겹침까지 본 답). 전공 평점(gpa 의 isMajor)에 쓴다.
 *  picks: [{program, version, role, entryYear?, selectionTerm?}](첫째가 주전공).
 *  학점을 못 받은 과목은 majorCourses 가 세지 않지만 F 는 평점에 들어가서, 제 학과 과목인지로 답한다(update241, 프론트엔드 12/25). 다른 학과의 인정 과목은 학점을 받아야 전공이 된다.
 *  요건에 넣지 않은 대학원 과목은 전체 평점에만 든다(update274). grade, gradeYear, given, lectureLang 은 gradView 와 같다: 학생이 전공에 넣은 과목은 전공 평점에도 든다(update286).
 *  moved: 교과인증과정에 쓰느라 일반선택으로 옮긴 과목(gradView 의 certs.moved)은 전공이 아니다(update287) */
export function majorTests(records, picks, { sameCourse = (c) => c, rules = null, grade = null, gradeYear = null, given = null, lectureLang = null, moved = null } = {}) {
  const at = (c) => `${c.term}|${c.code}`; // gpa 에는 체크한 과목을 뺀 목록이 와서 기록 차례(index)로 견주지 않는다
  const all = tidyRecords(records, sameCourse, { entryYear: picks[0] ? picks[0].entryYear : null, grade, gradeYear }).courses, out = new Set(all.filter((c) => c.skip).map(at));
  const mine = all.filter((c) => !c.skip), seen = withWords(picks.map(seenPick), given, mine, sameCourse), got = countMajors(mine, seen, { sameCourse, rules, lectureLang }).major;
  return got.map((m, i) => (c) => {
    if (out.has(at(c)) || (moved && moved.has(at(c)))) return false;
    const key = c.key || sameCourse(c.code), p = seen[i];
    return noCredit(c) ? ownCourse(c, p.program, p.version, sameCourse, p.role) : m.own.has(key) || m.accepted.has(key);
  });
}
const seenPick = (p) => ({ program: p.program, version: rowsForTerm(rowsForEntry(perSemester(p.version), p.entryYear), p.selectionTerm), role: roleIn(p.version, p.role || "single"), ...(p.apart ? { apart: p.apart } : {}) });

/**
 * 학점 합: 교양 · 전공(과정마다) · 교직 · 일반선택 · 전체. 한 과목은 전체 학점에 한 번만. 주전공이 졸업 학점으로도 인정하지 않는 과목은 그 과목을 세는 다른 전공의 학점에만 든다(update242).
 * picks: [{ program, version, role }] (첫째가 주전공). 겹쳐 인정은 주전공·복수전공 사이 공통 과목 수를 센다. counted: majorCourses 의 답(없으면 여기서 구한다)
 */
export function creditSummary(courses, picks, { sameCourse = (c) => c, rules = null, counted = null } = {}) {
  const major = counted || majorCourses(courses, picks, { sameCourse, rules });
  const out = { total: 0, ge: 0, teaching: 0, general: 0, outside: 0, majors: {}, shared: [], minorShared: [] }, both = new Set();
  for (const p of picks) out.majors[p.program.id] = 0;
  for (const c of courses) {
    const n = Number(c.earned) || 0, key = c.key || sameCourse(c.code), lost = Boolean(major[0] && major[0].off.has(key));
    if (!lost) out.total += n;
    if (!lost && OUTSIDE.has(c.source)) out.outside += n;
    if (c.cls === "교양") { if (!lost) out.ge += n; continue; }
    if (c.cls === "교직") { if (!lost) out.teaching += n; continue; }
    const hits = picks.filter((_, i) => major[i].own.has(key) || major[i].accepted.has(key));
    if (!hits.length) { if (!lost) out.general += n; continue; }
    for (const p of hits) out.majors[p.program.id] += n;
    const firm = hits.filter((p) => !major[picks.indexOf(p)].byWord.has(key)); // 학생이 넣은 것은 겹쳐 인정하는 과목 수에 넣지 않는다(update286)
    if (firm.length > 1 && !both.has(plainCode(key))) { // 여러 학기 수강하는 과목도 한 과목으로(update244)
      both.add(plainCode(key));
      const minor = firm.some((p) => p.role === "minor");
      (minor ? out.minorShared : out.shared).push(c.code);
    }
  }
  const lim = shareMax(rules);
  out.overlap = { count: out.shared.length, limit: lim, over: out.shared.length > lim, minor: out.minorShared.length > 0 };
  const grad = (picks[0] && picks[0].version && picks[0].version.credits && picks[0].version.credits.grad) || 130;
  const ratio = (rules && rules.transfer_credit_ratio_max) || 0.5;
  out.outsideOver = out.outside > ratio * grad;
  return out;
}

// ---------------------------------------------------------------- 요건 줄

function autoReason(r) {
  if (r.status !== "확인") return `자료 ${r.status}`;
  if (!(r.courses || []).length) return "과목 목록이 없는 조건";
  if (r.min_count == null && r.min_credits == null) return "기준 수가 없는 조건";
  if (r.extra) return "여러 갈래·문장형 조건";
  return null;
}

export const SUBSTITUTED = "대체 과목을 둘 다 들음";
export const SHARED_COURSE = "여러 요건에 걸린 과목";
export const MERGED_COURSE = "이론과 실험을 합친 과목을 들음"; // 이 학번에도 인정되는지 학과가 밝히지 않았다(update254)
const TYPE_NAME = { major_required: "전공필수", major_elective: "전공선택", major_choose: "지정 과목", double: "복수전공", minor: "부전공",
  thesis: "졸업논문", distribution: "분배 이수", ge: "교양", other: "기타 조건", rule: "이수 규칙" };

const ROW_STOP = new Set(["표", "총", "합"]); // 줄 이름이 될 수 없는 앞말 → 종류 이름
const ROW_MAP = { "등록": "등록 학기", "학기당": "학기당 수강 학점", "유형별": "유형별 과목군", "생명존중": "생명존중 교육", // 너무 짧은 앞말
  "수학 짝": "수학" }; // 학교 문서에 없는 말(라이팅 11/23 B15, 자연과학대학 공통 '수학 짝 (1)·(2)·(3) 중 택 1')
/**
 * 요건 줄 이름(짧게). 자료에 이름(name)이 있으면 그것(requirements_import.py ROW_NAMES), 없으면 자료 글의 앞부분
 * ('전공필수 15과목 46학점' → '전공필수', '외국어진행강좌(…) 3과목' → '외국어진행강좌'), 길거나 숫자로 시작하면 종류 이름.
 * update117(프론트엔드 11/15 '줄 이름 정리'): '표 1 …'의 표 번호, 낱말에 붙은 숫자('제2외국어')는 살리고 띄어 쓴 숫자부터 자름, 따옴표·끝 마침표·물음표,
 * 끝 토씨(' 중'·'…에서'·'전공은'), 줄임말(전선 → 전공선택, 전필 → 전공필수), 졸업논문 줄의 학과 이름 앞말, 복수전공·부전공 전체 줄은 '… 전체 학점'.
 * 외국어진행강좌는 과정마다 띄어 쓴 한 이름 '외국어 진행 강좌'(영어만이면 '영어 진행 강좌', 디자인 153판, update137)
 */
export function rowName(req) {
  const name = rowNameRaw(req), m = /^(외국어|영어)\s*진행(?:\s*강좌)?$/.exec(name);
  return m ? `${m[1]} 진행 강좌` : name;
}

function rowNameRaw(req) {
  if (req && typeof req.name === "string" && req.name.trim()) return req.name.trim();
  const text = String((req && req.text) || ""), type = req && req.type;
  const head = text.replace(/^\[\d-\d\]\s*/, "").replace(/^표\s*\d+\s*/, "").replace(/^\[([^\]]{1,8})\]\s*/, "$1 ").split(/[:：(（—]/)[0];
  let t = head.replace(/[A-Z]?\d{3,4}\.[0-9A-Z]+/g, " ").replace(/(^|\s)[\d?？].*$/, "").replace(/[?？].*$/, "");
  t = t.replace(/^['"‘’“”\s]+/, "").replace(/[\s,·→.'"‘’“”]+$/, "").trim(); // 「」는 짝이라 그대로
  t = t.replace(/^(.+?(?:과목|전공|학점))(?:은|는)\s.+$/, "$1"); // '교양 체육 과목은 졸업학점' → '교양 체육 과목'
  for (let i = 0; i < 2; i++) t = t.replace(/\s+(?:는|은|이|가|을|를|의|와|과|및|중|에서|에)$/, "").trim();
  t = t.replace(/(\S)에서$/, "$1").replace(/(전공|과목|교과목|영역|학점)(?:은|는)$/, "$1");
  t = t.replace(/(^|\s)전선(?=\s|$)/g, "$1전공선택").replace(/(^|\s)전필(?=\s|$)/g, "$1전공필수").replace(/\s+/g, " ").trim();
  if (type === "thesis") t = t.replace(/^\S.*?(학위논문연구|학사논문연구)$/, "$1"); // '생명과학학위논문연구' → '학위논문연구'
  const whole = type === "double" ? "복수전공" : type === "minor" ? "부전공" : null;
  if (whole && /[:：]/.test(text) && text.split(/[:：]/)[0].includes(whole) && (t === whole || t.length > 14 || /^(타|다른)\s/.test(t))) return `${whole} 전체 학점`;
  if (ROW_MAP[t]) return ROW_MAP[t];
  if (!t || t.length > 14 || ROW_STOP.has(t)) return TYPE_NAME[type] || "요건";
  return t;
}

/** 판의 과목 목록에서 수강했지만 요건에 넣지 않은 과목(why: 대표 번호 → 까닭)에 why 를 붙인 것: "twin" 비슷한 과목을 인정했다, "early"와 "choice" 졸업 학점에 넣지 않은 대학원 과목(skipped). 없으면 판 그대로 */
function marked(version, why, sameCourse) {
  if (!why.size) return version;
  const mark = (x) => (x.courses ? { ...x, courses: x.courses.map((c) => { const k = [c.code, ...(c.alt_codes || [])].map(sameCourse).find((y) => why.has(y)); return k === undefined ? c : { ...c, why: why.get(k) }; }) } : x);
  return { ...version, requirements: version.requirements.map((r) => ({ ...mark(r), ...(r.extra && r.extra.groups ? { extra: { ...r.extra, groups: r.extra.groups.map(mark) } } : {}) })) };
}

/** 이 판에서 볼 역할. 단일전공으로는 졸업할 수 없는 과정(아시아언어문명학부) 하나만 고른 학생에게는 다른 전공과 함께 이수할 때의 줄을 보인다(update235).
 * 전에는 전공 학점도, 전공필수도, '단일전공 불가'라는 규칙도 나오지 않았다 */
const roleIn = (version, role) => {
  const need = (version && version.credits) || {};
  return role === "single" && need.single == null && need.parallel ? "parallel" : role;
};

/**
 * 요건 줄마다 충족(met) · 남음(remaining) · 확인 필요(check, reason).
 * 디자인 124판: 대체 관계 과목을 둘 다 들었거나(tidyRecords 의 substituted) 들은 과목 하나가 셀 수 있는 줄 여럿에 걸리면 그 줄은 확인 필요. 그 과목을 한 줄에만 세어도 두 줄이
 * 다 차면 그대로 둔다(canSplit, update235).
 * 다만 한 줄의 과목 목록이 다른 줄 목록 안에 다 들면(큰 요건 안의 작은 요건: '과학 16학점' 안의 '생물학 1·2') 두 줄에 같이 세는 것이 규정이라 그대로 둔다.
 * 자료가 함께 세어도 된다고 적은 줄(shares: [줄 id], update178. 첨단융합학부 '나의 미래 1: 탐색 및 개척' 하나가 '1'과 '3'을 다 채움)과 둘 다 목록을 모두 들어야 하는 줄(update190)도
 * 그대로 둔다(counting).
 * partners: 함께 이수하는 다른 과정의 종류들(partnerKind, gradView 가 넣는다. 없으면 모르는 것). sum.partner 가 있는 줄의 기준을 정한다
 * counted: 이 과정의 전공으로 세는 과목(majorCourses 의 답 하나, gradView 가 넣는다. 없으면 이 과정만 이수하는 것으로 보고 구한다, update238)
 * claimed: 전공이나 교양으로 센 과목(claimsOf 의 답, gradView 가 넣는다). 교과인증과정 트랙 줄이 그 과목을 다시 세지 않는다(update246)
 * 합친 과목(물리학 및 실험 1)을 이론과 실험으로 풀어서 계산한 줄에는 halves 가 붙는다: 그 이론과 실험의 기록들(update254)
 * 비슷한 과목 가운데 몇 과목만 인정하는 과정(similarSets, update267): 인정하지 않는 것(counted.twins)은 이 과정의 어느 줄에도 세지 않고 row.all 에 why "twin" 으로 남긴다. 인정한 과목과 비슷한 과목은
 * 아직 수강하지 않았어도 남은 과목으로 권하지 않는다(들어도 인정되지 않는다)
 * skips: 수강했지만 졸업 학점에 넣지 않은 대학원 과목(대표 번호 → "early" | "choice", update274). courses 에는 없다. 목록에 있어도 채우지 않고 다시 권하지도 않으며 row.all 에 why 로 남는다.
 * 교과인증과정에 쓰느라 일반선택으로 옮긴 과목(대표 번호 → "general", update287)도 같다. 이것은 courses 에 cert 가 붙어 있고, 분야로 나뉜 줄에서는 목록에 까닭과 함께 남는다
 */
export function evaluateProgram(program, version, courses, opts = {}) {
  const rows = evaluateRows(program, version, courses, opts), { areas, sameCourse = (c) => c, entryYear, selectionTerm } = opts, whole = wholeCourses(courses, areas, entryYear);
  if (!whole.size) return rows;
  const defs = new Map(rowsForTerm(rowsForEntry(perSemester(version), entryYear), selectionTerm).requirements.map((d) => [d.id, d]));
  return rows.map((row) => {
    // 합친 과목이 이론과 실험으로 인정되면 이 줄이 어떻게 되나(update254). 이론이 이 줄에 드는 것만 본다: 물리학 1 과 물리학실험 1 을 들어야 하는 줄을 '물리의 기본 및 실험 1'로 채우지 않는다
    const d = defs.get(row.id), keys = rowKeys(d, sameCourse), areaOf = ((d.extra && d.extra.groups) || []).flatMap((g) => g.prefixes || []);
    for (const c of areaList(areasFor(areas, version.ge_year || entryYear), areaOf)) keys.add(sameCourse(c.code)); // 영역은 과목 표로도 센다: 2024학번까지의 과학 영역에는 번호가 다른 과목(010.137 지구시스템과학)이 있다
    const mine = new Map([...whole].filter(([c, { of: [th] }]) => !(c.gave && d.type === "ge") && (keys.has(sameCourse(th)) || areaOf.some((p) => th.startsWith(p) || String(sameCourse(th)).startsWith(p)))));
    if (!mine.size) return row;
    const split = inHalves(courses, mine, areas, sameCourse), halves = split.filter((c) => c.joined), r = { ...evaluateRows(program, { ...version, requirements: [d] }, split, opts)[0], halves };
    // both: 이론과 연습(실험)을 하나도 수강하지 않은 학생에게만 인정하는 학과(재료공학부). F 를 받은 것도 수강한 것이다
    const sure = d.joined === "both" ? halves.length === 2 * mine.size && split.length === courses.length + mine.size : d.joined;
    if (sure || (row.state === "check" && r.state === "check")) return r; // 인정한다고 밝힌 학과의 줄. 다른 까닭으로 이미 확인 필요인 줄은 까닭은 그대로고 합친 과목도 수강한 과목에 보인다
    if (row.state !== "remaining" || lackText(r) === lackText(row)) return asWhole(row, r.halves, sameCourse); // 번호 앞자리로 세는 영역은 합친 과목도 벌써 셌다
    const { missing, left, ...rest } = r;
    return { ...rest, state: "check", reason: MERGED_COURSE, left: missing || left || [], open: r.state === "remaining" }; // open: 인정되어도 더 들어야 한다(로드맵이 그만큼 넣는다)
  });
}
/** 합친 과목이 제 이름으로 보이는 영역 목록에서 그 이론과 실험을 뺀 줄: 다른 줄이 둘로 인정하면 시트에 같은 과목이 세 줄이 된다 */
const asWhole = (row, halves, sameCourse) => (!row.groups ? row : { ...row, groups: row.groups.map((g) => {
  const own = new Set((g.courses || []).map((c) => c.code)), cut = new Set(halves.filter((c) => own.has(c.joined)).map((c) => c.key));
  return cut.size ? { ...g, courses: g.courses.filter((c) => !cut.has(sameCourse(c.code))) } : g;
}) });
/** 채우는 데 남은 것: 줄의 값과 기준이 있는 분야, 갈래의 값 */
const lackText = (r) => JSON.stringify([rowValue(r), [...(r.groups || []), ...(r.paths || [])].map((g) => (g.value.kind === "count" ? null : g.value))]);

/** 합친 과목(물리학 및 실험 1)을 들은 2026학번까지의 학생의 그 과목들: Map(과목 → { of: [이론, 연습이나 실험] }). 영역 표(ge_areas.json, scripts/merged_courses.py)의 합친 과목에 since(첫 학번)와 of 가 있다 */
const wholeCourses = (courses, areas, entryYear) => new Map(!(areas && areas.areas) || !(Number(entryYear) > 0) ? [] : courses.map((c) => [c, areaCourse(areas, c.code)]).filter(([c, a]) => a && a.of && a.since > Number(entryYear) && !c.failed));
/** 합친 과목을 옛 이론과 실험을 하나씩 들은 것으로 풀어 놓은 과목들. 푼 것에는 joined(합친 과목의 번호)를 단다. 이미 학점을 받은 쪽은 더하지 않고, F 를 받은 쪽은 합친 과목으로 다시 들은 것이라 그 기록을 뺀다 */
function inHalves(courses, whole, areas, sameCourse) {
  const keyOf = (c) => c.key || sameCourse(c.code), had = new Set(courses.filter((c) => !whole.has(c) && !c.failed).map(keyOf));
  const out = courses.flatMap((c) => {
    if (!whole.has(c)) return [c];
    const [theory, lab] = whole.get(c).of, earned = Number(c.earned) || 0, main = Math.min(earned, Number((areaCourse(areas, theory) || {}).credits) || earned);
    return [[theory, main], [lab, earned - main]].map(([code, n]) => ({ ...c, code, credits: n, earned: n, key: sameCourse(code), joined: c.code })).filter((x) => !had.has(x.key));
  });
  const again = new Set(out.filter((c) => c.joined).map((c) => c.key));
  return out.filter((c) => c.joined || !again.has(keyOf(c)));
}

function evaluateRows(program, version, courses, { role = "single", partners = null, sameCourse = (c) => c, areas = null, entryYear = null, selectionTerm = null, lectureLang = null, teps = null, counted = null, claimed = null, skips = new Map() } = {}) {
  version = rowsForTerm(rowsForEntry(perSemester(version), entryYear), selectionTerm); // 입학 연도로 나눈 교양 줄(update128), 선발 학기로 나눈 다전공 줄(update235)
  areas = areasFor(areas, version.ge_year || entryYear);
  sameCourse = atEntry(sameCourse, version.ge_year || entryYear);
  role = roleIn(version, role);
  if (!counted && trackRow(version, role)) {
    const all = countMajors(courses, [{ program, version, role }], { sameCourse });
    [courses, counted] = [all.courses, all.major[0]];
  }
  const majors = () => (counted = counted || majorCourses(courses, [{ program, version, role }], { sameCourse })[0]);
  const off = uncountedCourses(courses, version, role, sameCourse);
  if (off.size) courses = courses.filter((c) => !off.has(c.key || sameCourse(c.code)));
  const passed = new Map([...skips].filter(([, why]) => why === "general")), graduates = [...skips.keys()].filter((k) => !passed.has(k)); // passed: 교과인증과정으로 옮긴 과목(update287)
  const sets = similarSets(version, role, sameCourse), twins = sets.length ? majors().twins : new Set(); // 비슷한 과목(update267)
  const got = new Map(); // 대표 번호 → 과목
  for (const c of courses) if (!c.failed && !c.track && !twins.has(c.key || sameCourse(c.code))) got.set(c.key || sameCourse(c.code), c); // 트랙에 센 과목은 그 줄(evaluateTracks)만 센다
  const spent = new Set(sets.flatMap(({ keys, most }) => (keys.filter((k) => got.has(k)).length >= most ? keys.filter((k) => !got.has(k)) : []))); // 더 들어도 인정되지 않는 것
  const inel = englishIneligible(got, teps); // 수강부적격 영어 과목(update172): 영어 분야가 있는 줄에서는 세지 않는다
  const gave = new Map([...got].filter(([, c]) => c.gave)); // 학생이 전공에 넣은 교양 과목(update286): 교양 줄에는 세지 않고 다시 권하지도 않으며 까닭 "major" 를 남긴다
  const gotGe = gave.size ? new Map([...got].filter(([k]) => !gave.has(k))) : got, skipsGe = gave.size ? new Map([...skips, ...[...gave.keys()].map((k) => [k, "major"])]) : skips;
  const rows = [], hitsOf = new Map(); // 대표 번호 → 그 과목을 센 줄들(셀 수 있는 줄만)
  const keysOf = new Map(), rawOf = new Map(); // 줄 → 목록 과목의 대표 번호들, 줄 → 자료의 줄
  const later = []; // 분야·갈래 줄: 다른 줄을 다 센 뒤 센다(다른 줄이 센 과목을 알아야 해서)
  for (const given of version.requirements || []) {
    if ((given.applies_to || []).length && !given.applies_to.includes(role)) continue;
    if (given.type === "rule") continue; // 규칙 설명(요건 아님, update135): gradView 의 rules 로 따로
    const [had, gone] = given.type === "ge" ? [gotGe, skipsGe] : [got, skips];
    const hide = structuredKind(given) ? [...gone.keys()].filter((k) => !passed.has(k)) : []; // 옮긴 과목(passed)은 목록에 까닭과 함께 남는다
    const r0 = leftOut(given, hide.length ? new Set([...spent, ...hide]) : spent, sameCourse);
    const r = withTeps(r0, teps); // 입학 때 TEPS 구간(teps)으로 조건부 영어 분야를 푼 줄(update148)
    const row = { id: r.id, type: r.type, name: rowName(r), text: r.text, status: r.status, note: r.note || null, src: r.src || [], ...(r.notice ? { notice: true } : {}) };
    if (r !== r0) row.teps = tepsInfo(r, teps);
    if (r.same_as) { // 공통 '졸업 평점'과 같은 줄(update127, 학과의 '전체·전공 평점 2.0 이상'): gradView 가 그 줄 값을 그대로 쓴다
      Object.assign(row, { state: "check", reason: SAME_GPA, sameAs: r.same_as, have: { count: 0, credits: 0, codes: [] }, need: { count: null, credits: null },
        taken: [], all: [] });
      rows.push(row);
      continue;
    }
    const kind = structuredKind(r);
    if (kind) {
      later.push([row, r, kind]);
      rows.push(row);
      continue;
    }
    const why = autoReason(r);
    const matched = [], missing = [];
    let kept = 0; // 목록에 있지만 졸업 학점에 넣지 않은 대학원 과목 수
    const used = new Set(), keyOf = (x) => x.key || sameCourse(x.code); // 들은 과목 하나는 이 줄에서 한 번만 센다(update190: 옛 번호와 새 번호가 목록에 따로 있으면 둘로 세던 것)
    for (const c of r.courses || []) {
      const keys = [c.code, ...(c.alt_codes || [])].map(sameCourse);
      const hits = keys.map((k) => had.get(k)).filter(Boolean), hit = hits.find((x) => !used.has(keyOf(x)));
      if (hit) {
        used.add(keyOf(hit));
        matched.push({ code: c.code, name: c.name, credits: Number(hit.earned) || 0, term: hit.term, key: keyOf(hit),
          substituted: Boolean(hit.substituted), checked: Boolean(hit.checked), took: tookName(c, hit) });
      } else if (!hits.length && keys.some((k) => gone.has(k))) {
        kept++;
      } else if (!hits.length && !missing.some((m) => sameCourse(m.code) === keys[0])) {
        missing.push({ code: c.code, name: c.name, credits: c.credits ?? null, ...(c.closed ? { closed: true } : {}) }); // closed: 다시 안 열리는 과목(로드맵이 다른 과목부터 고른다)
      }
    }
    // 목록이 있는 전공 학점 줄(연합전공)이 다른 학과의 인정 과목도 세면(accept) 한도 안에서 고른 것을 더한다(update238)
    // 목록이 곧 전공 학점인 줄은 학생이 넣은 과목도(update286)
    const others = [...(r.accept ? (majors().rules.get(r.id) || { taken: [] }).taken : []), ...(takesGiven(r, version, role) ? majors().given.values() : [])].filter((x) => !used.has(x.key));
    for (const x of others) matched.push({ ...x, substituted: false, took: null, accepted: true });
    row.have = { count: matched.length, credits: matched.reduce((s, x) => s + x.credits, 0), codes: matched.map((x) => x.code) };
    // 학점으로만 적었지만 목록을 다 들어야 하는 줄('필수전선 6학점: 이론 1·2, 국악분석')은 과목 수도 기준으로: '2과목 남음'(update129)
    // 여러 학기 수강하는 과목이 있는 줄은 학점으로만(update244): 전공실기 여덟 학기를 '8과목'이라고 하지 않는다
    const list = r.courses || [], again = list.some((c) => c.of > 1);
    const allOf = !again && r.min_count == null && r.min_credits != null && list.length > 0 && list.every((c) => c.credits != null)
      && list.reduce((s, c) => s + Number(c.credits), 0) === r.min_credits;
    row.need = { count: allOf ? list.length : r.min_count, credits: r.min_credits };
    row.taken = matched;
    const whyOff = (c) => (twins.has(sameCourse(c.code)) ? "twin" : [c.code, ...(c.alt_codes || [])].map((k) => gone.get(sameCourse(k))).find(Boolean));
    row.all = [...(given.courses || []), ...others].map((c) => ({ code: c.code, name: c.name, credits: c.credits ?? null, ...(whyOff(c) ? { why: whyOff(c) } : {}), ...(c.given ? { given: true } : {}) }));
    keysOf.set(row, rowKeys(r, sameCourse));
    rawOf.set(row, r);
    const okCount = r.min_count == null || row.have.count >= r.min_count;
    const okCredits = r.min_credits == null || row.have.credits >= r.min_credits;
    if (why && !(r.either && okCount && okCredits)) { // either(update263): 전공필수인지 자료끼리 다른 과목(융합데이터과학전공의 캡스톤 프로젝트)도 이수했으면 채운 것이다
      row.state = "check";
      row.reason = why;
      if (missing.length) row.left = missing; // 확인 필요 줄이지만 목록에서 아직 안 들은 과목(추천의 '아마 필요')
    } else {
      row.state = okCount && okCredits ? "met" : "remaining";
      if (row.state === "remaining" && !missing.length && !kept) {
        // 목록을 다 들었는데 기준에 안 닿는다(update190). 과목의 학점이 줄어서면(컴퓨터공학부 전공필수 27학점의 논리설계가 4 → 3학점) 과목 수로 채운 것이고 모자란 학점은 전공 학점 줄이 센다.
        // 목록 밖 과목까지 세는 줄('학과장이 인정하는 과목')은 앱이 끝까지 셀 수 없어 학생이 확인한다(전에는 늘 '남음'이라 채울 길이 없었다)
        const full = wholeRow(r) && matched.length >= list.length && (r.min_credits == null || list.reduce((s, c) => s + Number(c.credits), 0) >= r.min_credits);
        if (full) Object.assign(row, { state: "met", need: again ? { count: null, credits: row.have.credits } : { count: list.length, credits: null } });
        else Object.assign(row, { state: "check", reason: BEYOND });
      }
      const spare = r.spare && (!r.spare.roles || r.spare.roles.includes(role)) ? new Set(r.spare.codes.map(sameCourse)) : null;
      if (row.state === "remaining" && spare && missing.length && missing.every((m) => spare.has(sameCourse(m.code)))) {
        // 남은 것이 학생이 아는 조건에 따라 듣지 않아도 되는 과목뿐이면 확인 필요(update244): 현악전공의 베이스와 하프는 실내악앙상블이 필수가 아니다. 줄의 spare {codes, cond, roles?}
        Object.assign(row, { state: "check", reason: COND, because: r.spare.cond, left: missing });
      }
      if (row.state === "remaining") row.missing = missing; // 몇 중 몇이면 고를 수 있는 남은 과목들
      for (const m of matched) if (!m.given) hitsOf.set(m.key, [...(hitsOf.get(m.key) || []), row]);
    }
    rows.push(row);
  }
  const toCheck = (row, reason) => {
    if (row.state === "check") return;
    row.left = row.missing || (row.all || []).filter((c) => !row.have.codes.includes(c.code) && !spent.has(sameCourse(c.code)));
    delete row.missing;
    row.state = "check";
    row.reason = reason;
  };
  for (const row of rows) if ((row.taken || []).some((m) => m.substituted)) toCheck(row, SUBSTITUTED);
  const pairs = new Map(), partOf = new Map(); // 과목을 함께 세면 안 되는 줄 둘 → 그 과목들, 줄 → 그런 짝의 수
  for (const [key, list] of hitsOf) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const [a, b] = [keysOf.get(list[i]), keysOf.get(list[j])];
        if (inside(a, b) || inside(b, a) || counting(rawOf.get(list[i]), rawOf.get(list[j]))) continue;
        const id = `${list[i].id} ${list[j].id}`;
        if (!pairs.has(id)) {
          pairs.set(id, { rows: [list[i], list[j]], keys: new Set() });
          for (const row of [list[i], list[j]]) partOf.set(row, (partOf.get(row) || 0) + 1);
        }
        pairs.get(id).keys.add(key);
      }
    }
  }
  for (const { rows: [a, b], keys } of pairs.values()) {
    if (partOf.get(a) === 1 && partOf.get(b) === 1 && canSplit(a, b, keys)) continue; // 과목마다 한 줄에만 세어도 둘 다 그대로다(통계학 말고 수학 1과 물리학 1도 들음)
    toCheck(a, SHARED_COURSE);
    toCheck(b, SHARED_COURSE);
  }
  for (const [row, r, kind] of later) {
    const mine = rowKeys(r, sameCourse), had = r.type === "ge" ? gotGe : got;
    // 이 줄과 다른 줄이 함께 센 과목 가운데 다시 세도 되는지 모르는 것: 종류가 다른 줄(전필로 쓴 과목을 분야 전선에서 다시 세는지 같은 것.
    // bio-dist 'note: 전필로 쓴 4과목은 다시 세지 않는다')이나, 한쪽 목록이 다른 쪽을 다 품지 않는 줄이 센 과목
    const apart = (o) => !counting(rawOf.get(o), r) && (KIND[o.type] !== KIND[r.type] || (!inside(mine, keysOf.get(o)) && !inside(keysOf.get(o), mine)));
    const shared = new Set([...hitsOf].filter(([, list]) => list.some(apart)).map(([k]) => k));
    if (kind === "groups") evaluateGroups(r, row, had, shared, sameCourse, areas, r.extra.groups.some((g) => g.english) ? inel : null, r.type === "ge" ? gave : undefined, passed);
    else if (kind === "sum") evaluateSum(r, row, courses, { role, partners, sameCourse, majors, version });
    else if (kind === "foreign") evaluateForeign(r, row, courses, { sameCourse, lectureLang, majors });
    else if (kind === "accept") evaluateAccepted(r, row, majors());
    else if (kind === "tracks") evaluateTracks(r, row, courses, claimed || claimsOf(courses, [majors()], sameCourse), sameCourse);
    else evaluatePaths(r, row, had, sameCourse);
    if (r.either && row.state !== "met") { // 채우지 않았으면 들어야 하는지부터 자료끼리 다르다(아시아언어문명학부 복수전공생의 제2외국어)
      for (const k of ["short", "summaryText", "because", "missing"]) delete row[k];
      Object.assign(row, { state: "check", reason: autoReason(r), groups: (row.groups || []).map((g) => ({ ...g, value: { kind: "check", text: "확인 필요" } })) });
    }
    if (row.state !== "check" && (row.taken || []).some((m) => m.substituted)) {
      row.left = row.missing || [];
      delete row.missing;
      Object.assign(row, { state: "check", reason: SUBSTITUTED });
    }
  }
  return rows;
}

// ---------------------------------------------------------------- 분야·갈래 줄(11/16 졸업 요건 체크박스, 프론트엔드 요청)

const GROUP_KEYS = new Set(["groups", "not_counted", "min_groups", "min_areas", "min_in_one_group", "floor", "floor_areas", "cond"]);
// 줄 종류의 갈래: 같은 갈래끼리는 목록이 품고 품기면 함께 센다(전선 총학점과 분야별 전선). 갈래가 다르면 함께 센 과목을 '겹침'으로 본다
const KIND = { major_required: "required", major_elective: "elective", distribution: "elective", major_choose: "elective", ge: "ge",
  double: "double", minor: "minor", thesis: "thesis", other: "other" };
const NO_LIST = "과목 목록이 없는 조건";
export const BEYOND = "목록을 다 들어도 모자란 조건"; // 학과가 따로 인정하는 과목까지 세는 줄(update190). 목록이 있어도 학생이 채웠다고 할 수 있다
export const COND = "조건부 요건"; // 기준은 채웠지만 학생이 아는 조건(입학 때 TEPS 점수, 진단평가 면제 등)에 따라 더 필요할 수 있다(update127)

// ---------------------------------------------------------------- 입학 때 TEPS (update148, update162)
//
// 영어 수강 기준(2026학년도 1학기 기초교양 수강편람 105~109쪽, 2026학년도 학부 신입생 특별시험 안내): 입학 때 TEPS 로 들을 단계가 정해진다.
// New TEPS 267 이하(2014~2023학번은 297 이하) 기초영어를 이수한 뒤 대학영어 1, ~386 대학영어 1, ~452 대학영어 2(글쓰기·말하기), 453 이상 고급영어(7과목).
// 예전 TEPS(990점 만점)는 550·700·800 이 같은 경계. 자기 점수보다 낮은 단계는 들을 수 없고(수강부적격, 성적이 안 나온다) 기초영어는 공통교육 학점이지만
// 외국어 영역·영어 요건에는 안 든다(자료 not_counted). 그래서 영어 분야(자료 english)는 점수를 알면 그 단계 위 과목만 센다(update162, 사용자 12/1
// '텝스 점수에 따라 들을 수 있는 과목 자체가 차이날 거야. 단순히 1과목 들으면 되는 게 아니고').
// 몇 과목이 필요한지는 단과대학·학번마다 자료(scripts/english_rules.py): 대부분 New TEPS 525(TEPS 900) 이하 1과목, 생활과학대 2025학번까지·사회과학대
// 2022학번까지 452 이하 1과목, 인문대 늘 1과목·452 이하 2과목, 수의대 늘 1과목·453 이상이면 '고급영어: 발표'(teps_min).
// 기준 점수는 입학일 전 2년의 정기 TEPS 와 신입생 특별시험 가운데 가장 높은 것(입학 때 성적이 없으면 마이스누 '수강자격검사'로 등록한 것).
// 점수는 화면이 이 폰에만 두고 여기서는 셈만 한다.
export const TEPS_EDGES = { new: [267, 386, 452, 525], old: [550, 700, 800, 900] }; // 구간 0~3 의 위 끝(구간 4 는 그 위). 2024학번부터
export const TEPS_EDGES_2023 = { new: [297, 386, 452, 525], old: [550, 700, 800, 900] }; // 2014~2023학번(기초영어 경계만 다르다, 수강편람 106~107쪽)
export const TEPS_RANGE = { new: [0, 600], old: [10, 990] };
export const ENGLISH_LEVELS = ["대학영어 1", "대학영어 2", "고급영어"]; // 기초영어는 영어 요건에 세지 않는다(not_counted)
/** 영어 교과목: [단계(0 기초영어 · 1 대학영어 1 · 2 대학영어 2 · 3 고급영어), 2025학년도부터 번호, 2024학년도까지 번호, 이름](교양 대응표 course_map.json) */
export const ENGLISH_COURSES = [
  [0, "F21.100", "L0441.000400", "기초영어"],
  [1, "F21.101", "L0441.000600", "대학영어 1"],
  [2, "F21.201", "L0441.000700", "대학영어 2: 글쓰기"], [2, "F21.202", "L0441.000800", "대학영어 2: 말하기"],
  [3, "F21.301", "L0441.001500", "고급영어: 문학"], [3, "F21.302", "L0441.001300", "고급영어: 문화와 사회"], [3, "F21.303", "L0441.001400", "고급영어: 발표"],
  [3, "F21.304", "L0441.000900", "고급영어: 산문"], [3, "F21.305", "L0441.001200", "고급영어: 연극"], [3, "F21.306", "L0441.001100", "고급영어: 영화"],
  [3, "F21.307", "L0441.001000", "고급영어: 학술작문"],
];
/** 2020학년도까지의 번호(같은 이름, 2학점, update264) → 단계. 번호는 same 이 이어 주지만 들은 번호도 대표 번호도 이 번호일 수 있다 */
const ENGLISH_TO_2020 = [["032.017", 1], ["032.018", 2], ["032.019", 2], ...["032.020", "032.021", "032.022", "032.023", "032.024", "032.025", "032.026"].map((c) => [c, 3])];
const LEVEL_OF = new Map([...ENGLISH_COURSES.flatMap(([lv, a, b]) => [[a, lv], [b, lv]]), ...ENGLISH_TO_2020]);
const FROM_LEVEL = [1, 1, 2, 3, 3]; // 구간 → 영어 요건에 드는 가장 낮은 단계(기초영어 구간도 대학영어 1부터 센다)

/**
 * TEPS 점수 → 구간 0~4(0: 기초영어 … 3: 고급영어 453~525 · 4: 526 이상). scale "new"(New TEPS) | "old"(예전 TEPS).
 * entryYear(학번)가 2023 이하이면 기초영어 경계가 New TEPS 297(2024학번부터 267). 정수가 아니거나 범위 밖이면 null
 */
export function tepsBand(score, scale = "new", entryYear = null) {
  const y = Number(entryYear);
  const edges = (Number.isInteger(y) && y > 0 && y <= 2023 ? TEPS_EDGES_2023 : TEPS_EDGES)[scale], range = TEPS_RANGE[scale];
  const n = typeof score === "string" && /^\s*\d+\s*$/.test(score) ? Number(score) : score;
  if (!edges || !Number.isInteger(n) || n < range[0] || n > range[1]) return null;
  const i = edges.findIndex((e) => n <= e);
  return i < 0 ? edges.length : i;
}

/**
 * 구간과 들어야 하는 영어 과목 수 → { basic: 기초영어를 먼저 들어야 하는지(학점은 영어 요건에 안 셈), path: 차례대로 들을 과목 이름 }.
 * 첫 과목은 구간대로(0·1 대학영어 1, 2 대학영어 2, 3·4 고급영어), 다음은 그 위 단계. 고급영어는 여러 과목이라 모자라면 고급영어를 되풀이한다
 * (대학영어 2 는 글쓰기·말하기 두 과목이라 2과목을 대학영어 2 로 채워도 된다: 영어 분야 목록이 그 단계 위 과목이다)
 */
export function englishPath(band, count = 1) {
  if (!Number.isInteger(band) || band < 0 || band > 4) return null;
  const from = [0, 0, 1, 2, 2][band], n = Math.max(0, Number(count) || 0);
  const path = Array.from({ length: n }, (_, i) => ENGLISH_LEVELS[Math.min(from + i, ENGLISH_LEVELS.length - 1)]);
  return { basic: band === 0 && n > 0, path };
}

/** 영어 과목 번호(새·옛) → 단계 0~3. 영어 과목이 아니면 null */
export function englishLevel(code) {
  return LEVEL_OF.get(String(code)) ?? null;
}

/**
 * 수강부적격 영어 과목(update172, 사용자 12/3 'TEPS 270 에 대학영어 2 만 들었는데 충족', 프론트엔드와 디자인 12/3).
 * 기초교양 수강편람(2025학년도 2학기 137~141쪽, 2026학년도 1학기 108~109쪽): 점수 단계보다 낮은 단계는 수강부적격, 이전 단계 과목을 이수한 적이 없으면 수강부적격,
 * 한 학기에 단계가 다른 영어 과목을 둘 이상 들으면 학점을 받을 수 없다(대학영어 2 두 과목, 고급영어 일곱 과목은 같은 학기에 함께 들어도 된다).
 * 입학 때 TEPS 구간(band)의 단계(0 기초영어, 1 대학영어 1, 2 대학영어 2, 3과 4 고급영어)는 바로 되고, 그보다 높은 단계는 바로 아래 단계를 앞 학기에 이수했을 때만.
 * 학기를 모르는 기록(시트에서 체크만 한 과목)은 따지지 않는다. 같은 학기에 두 단계면 높은 쪽만 표시한다.
 * got: 대표 번호 → 들은 과목(F 는 이미 빠짐). → Map(대표 번호 → { code, name, credits, term, why: 'lower' | 'order' | 'same_term' })
 */
export function englishIneligible(got, band) {
  const out = new Map();
  if (!Number.isInteger(band) || band < 0 || band > 4) return out;
  const start = [0, 1, 2, 3, 3][band];
  const takes = [];
  for (const [key, hit] of got || []) {
    const lv = LEVEL_OF.get(String(hit.code)) ?? LEVEL_OF.get(String(key));
    if (lv != null) takes.push({ key, hit, lv, t: termOrder(hit.term) });
  }
  takes.sort((a, b) => a.t - b.t);
  const done = new Map(); // 단계 → 그 단계를 처음 제대로 이수한 학기 차례(-1 은 학기 모름)
  for (const x of takes) {
    let why = null;
    if (x.lv < start) why = "lower";
    else if (x.lv > start && x.t >= 0) {
      const prev = done.get(x.lv - 1);
      if (prev == null) why = takes.some((y) => y.lv === x.lv - 1 && y.t === x.t) ? "same_term" : "order";
      else if (prev === x.t) why = "same_term";
    }
    if (why) out.set(x.key, { code: x.hit.code, name: x.hit.name || null, credits: Number(x.hit.earned) || 0, term: x.hit.term ?? null, why });
    else if (!done.has(x.lv) || x.t < done.get(x.lv)) done.set(x.lv, x.t);
  }
  return out;
}

/** 자료의 teps_max(New TEPS 경계) → 그 구간까지(이 구간 이하이면 조건이 걸린다). 경계 값이 아니면 null(셈하지 않고 조건부 그대로) */
const bandMax = (max) => {
  const i = TEPS_EDGES.new.indexOf(Number(max));
  return i < 0 ? null : i;
};
/** 자료의 teps_min(New TEPS 아래 끝, 수의대 453) → 그 구간부터(이 구간 이상이면 조건이 걸린다). 경계 바로 위 값이 아니면 null */
const bandMin = (min) => {
  const i = TEPS_EDGES.new.indexOf(Number(min) - 1);
  return i < 0 ? null : i + 1;
};

/** 점수로 풀 수 있는 TEPS 조건 분야인가(자료의 cond + 경계 값 teps_max 또는 teps_min) */
const tepsGroup = (g) => Boolean(g && g.cond) && (bandMax(g.teps_max) != null || bandMin(g.teps_min) != null);
const tepsOn = (g, band) => (g.teps_max != null ? band <= bandMax(g.teps_max) : band >= bandMin(g.teps_min));

/**
 * 영어 분야(자료 english)를 구간으로 들을 수 있는 단계 위 과목만 남긴 분야(update162): 번호 앞자리(F21.)는 그 단계 과목 번호로, 번호·과목 목록은 그 단계만.
 * 낮은 단계는 수강부적격이라 영어 요건에 들지 않는다. 같은 과목 표(sameCourse)가 새·옛 번호를 잇는다
 */
function levelGroup(g, band) {
  const from = FROM_LEVEL[band];
  const ok = (code) => (LEVEL_OF.get(String(code)) ?? -1) >= from;
  if (Array.isArray(g.courses)) return { ...g, courses: g.courses.filter((c) => ok(c.code)) };
  if (Array.isArray(g.codes)) return { ...g, codes: g.codes.filter(ok) };
  if ((g.prefixes || []).includes("F21.")) {
    const { prefixes, ...rest } = g;
    return { ...rest, codes: ENGLISH_COURSES.filter(([lv]) => lv >= from).map(([, code]) => code) };
  }
  return g;
}

/**
 * 입학 때 TEPS 구간으로 영어 분야를 푼 줄(받은 줄은 고치지 않는다): TEPS 조건 분야는 걸리면 덧붙은 조건(also: 다른 분야와 겹쳐 세고 못 채우면 남음),
 * 안 걸리면 off(셈에서 빼되 시트에는 '필수 아님'으로 남긴다: 분야 차례가 자료와 같고 TEPS 칸이 그 분야 밑에 남게, update151).
 * 셈에 드는 영어 분야는 그 구간에서 들을 수 있는 단계 위 과목만(levelGroup, update162). 점수를 모르면 그대로(확인 필요 · 조건부 요건)
 */
function withTeps(r, band) {
  const groups = r.extra && r.extra.groups;
  if (band == null || !Array.isArray(groups) || !groups.some((g) => tepsGroup(g) || g.english)) return r;
  const out = groups.map((g) => {
    let x = g;
    if (tepsGroup(g)) {
      const { cond, ...rest } = g;
      x = tepsOn(g, band) ? { ...rest, also: true, teps: true } : { ...rest, teps: true, off: true };
    }
    return x.english && !x.off ? levelGroup(x, band) : x;
  });
  return { ...r, extra: { ...r.extra, groups: out } };
}

/** TEPS 로 푼 줄의 영어: { band, english: 들어야 하는 영어 과목 수(0 이면 필수 아님), basic, path }(시트에 '대학영어 1부터' 같은 글을 쓰려고) */
function tepsInfo(r, band) {
  const counts = r.extra.groups.filter((g) => g.english && !g.off).map((g) => Number(g.min_count) || 1);
  const english = counts.length ? Math.max(...counts) : 0;
  return { band, english, ...englishPath(band, english) };
}
export const SAME_GPA = "졸업 평점과 같은 조건";

/** 전공 학점이 적혀 있지만 이 학번의 자료로 확인되지 않은 줄인가(update234. 2025, 2026학번은 절반 가까운 과정이 그렇다). 전에는 줄이 아예 없어서 전공을 몇 학점 들어야 하는지 앱에 안 나왔다.
 *  들은 학점은 세어 보이지만 기준이 맞는지 몰라 충족이나 남음이라고 하지 않는다: 늘 '확인 필요'이고 학생이 '이 요건을 채웠어요'를 켤 수 있다 */
const unsureTotal = (r) => Boolean(r.sum && r.sum.of === "major" && PLAN_UNSURE.has(r.status));

/** 분야(extra.groups)·갈래(extra.paths)로 셀 수 있는 줄인가: 자료가 '확인'이고 extra 에 그 둘과 셈에 쓰는 값만 있다(다른 문장형 조건이 섞이면 그대로 '확인 필요'). 확인되지 않은 줄은 전공 학점 줄(unsureTotal)과
 *  공식 자료끼리 달라도 채웠으면 어느 자료로 봐도 채운 줄(either, update263)만 */
function structuredKind(r) {
  const sum = r.sum && typeof r.sum === "object" && (r.min_credits != null || Object.keys(r.sum.by_role || {}).length);
  if (r.status !== "확인" && !r.either) return sum && unsureTotal(r) ? "sum" : null;
  if (sum) return "sum"; // 학점 합 줄(update127)
  if (r.foreign && typeof r.foreign === "object" && (r.foreign.min_count != null || r.foreign.min_credits != null)) return "foreign"; // 외국어진행강좌(update135)
  if (r.accept && !(r.courses || []).length && r.min_count != null) return "accept"; // 인정하는 다른 전공의 과목을 몇 과목 이상(update238)
  const e = r.extra;
  if (!e) return null;
  const keys = Object.keys(e);
  if (Array.isArray(e.groups) && e.groups.length && e.track) return "tracks"; // 교과인증과정 트랙(update246)
  if (Array.isArray(e.groups) && e.groups.length && keys.every((k) => GROUP_KEYS.has(k))) return "groups";
  if (Array.isArray(e.paths) && e.paths.length && keys.length === 1 && r.min_count != null) return "paths";
  return null;
}

/** 분야·갈래의 과목: courses, 없으면 codes(줄의 과목에서 이름·학점을 찾고 없으면 번호만). 목록이 없으면(번호 앞자리·이름만) null */
function listOf(g, own, areas = null) {
  if (Array.isArray(g.courses)) return g.courses;
  if (Array.isArray(g.codes)) return g.codes.map((code) => own.get(code) || areaCourse(areas, code) || { code, name: null, credits: null });
  // 번호 앞자리가 곧 영역인 교양(update127): 앞자리로 센다(prefixHits). 영역 과목 표(ge_areas.json, update128)가 있으면 그 영역의 과목을 목록으로(시트에 영역마다 과목)
  if (Array.isArray(g.prefixes) && g.prefixes.length) return areaList(areas, g.prefixes);
  return null;
}

/** 영역 과목 표(data/requirements/ge_areas.json `{areas: {'C10.': {name, courses}}}`)에서 앞자리들의 과목(번호 한 번씩). 표가 없으면 빈 목록 */
export function areaList(areas, prefixes) {
  const out = [], seen = new Set();
  for (const p of prefixes || []) {
    for (const c of ((areas && areas.areas && areas.areas[p]) || {}).courses || []) {
      if (seen.has(c.code)) continue;
      seen.add(c.code);
      out.push(c);
    }
  }
  return out;
}
/** 이 학번이 보는 영역 과목 표(update254): 2027학번부터는 이론과 연습(실험)을 합친 과목(since: 첫 학번)이 옛 과목(until: 마지막 학번) 자리에 온다.
 *  세는 것은 번호 앞자리라 그대로고, 시트에 보이는 목록만 다르다. 학번을 모르거나 그런 과목이 없으면 표 그대로.
 *  2026학년도에 영역이 바뀐 과목(공공행정의 이해)의 옛 번호는 until 2025, 새 번호는 since 2026 이다(update282. 셀 때는 buildSameCourse 의 forEntry) */
const areaYears = new WeakMap(); // 표 → 학번 → 그 학번의 표
function areasFor(areas, entryYear) {
  const y = Number(entryYear), all = areas && areas.areas;
  if (!all || !(y > 0)) return areas;
  if (!areaYears.has(areas)) areaYears.set(areas, new Map());
  const made = areaYears.get(areas), mine = (c) => (c.since == null || c.since <= y) && (c.until == null || y <= c.until);
  if (!made.has(y)) made.set(y, { ...areas, areas: Object.fromEntries(Object.entries(all).map(([k, a]) => [k, (a.courses || []).every(mine) ? a : { ...a, courses: a.courses.filter(mine) }])) });
  return made.get(y);
}
function areaCourse(areas, code) {
  const a = areas && areas.areas && areas.areas[`${String(code).split(".")[0]}.`];
  return (a && (a.courses || []).find((c) => c.code === code)) || null;
}

/**
 * 번호 앞자리 분야(g.prefixes, update127)에 드는 들은 과목. 같은 과목의 번호 가운데 하나가 앞자리로 시작하면 든다: 2025 새 교양(C10·F21·V10…)은 번호로,
 * 옛 교양(041·L0545…)은 옛 번호(교양 대응표의 2024 번호)로도 봐서 옛 학번이 새 번호로 들은 같은·대체 과목은 옛 영역에 든다(학부대학 '입학년도 이수규정 기준',
 * 인문대학 공지 2026-08-07). 대응이 없는 새 과목은 옛 영역에 들지 않고 교양 학점으로만 센다. skip(셀 수 없는 대표 번호)·have(이미 센 것)는 뺀다.
 * same(evaluateRows 가 학번으로 맞춘 지도): 영역이 바뀐 과목은 입학한 해의 번호로만(2025학번이 들은 E11.213 은 지성의 열쇠, 지성의 확장에는 세지 않는다. update282)
 */
function prefixHits(g, got, skip, have, same) {
  const pre = g.prefixes || [];
  const out = [];
  if (!pre.length) return out;
  for (const [key, hit] of got) {
    if (have.has(key) || (skip && skip.has(key))) continue;
    if (!(same.numbers ? same.numbers(hit.code) : [hit.code, key]).some((c) => pre.some((p) => String(c).startsWith(p)))) continue;
    out.push({ code: hit.code, name: hit.name || null, credits: Number(hit.earned) || 0, term: hit.term ?? null, key,
      substituted: Boolean(hit.substituted), checked: Boolean(hit.checked) });
  }
  return out;
}

/** 목록에서 들은 과목(대표 번호 한 번씩). skip: 세지 않는 대표 번호 */
function takenIn(list, got, sameCourse, skip = null) {
  const out = [], seen = new Set();
  for (const c of list) {
    const keys = [c.code, ...(c.alt_codes || [])].map(sameCourse);
    if (skip && keys.some((k) => skip.has(k))) continue;
    const k = keys.find((x) => got.has(x));
    if (!k) continue;
    const hit = got.get(k);
    const key = hit.key || sameCourse(hit.code);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ code: c.code, name: c.name, credits: Number(hit.earned) || 0, term: hit.term ?? null, key,
      substituted: Boolean(hit.substituted), checked: Boolean(hit.checked), took: tookName(c, hit) });
  }
  return out;
}

const sumCredits = (xs) => xs.reduce((s, x) => s + x.credits, 0);
const notTaken = (list, taken) => (list || []).filter((c) => !taken.some((x) => x.code === c.code))
  .map((c) => ({ code: c.code, name: c.name, credits: c.credits ?? null }));

/** 분야 기준 글: '1과목 이상'·'3학점 이상'·'2과목·6학점 이상'. 기준이 없으면 null */
function needText(g) {
  const parts = [g.min_count != null ? `${g.min_count}과목` : null, g.min_credits != null ? `${g.min_credits}학점` : null].filter(Boolean);
  return parts.length ? `${parts.join(", ")} 이상` : null; // '2과목, 6학점 이상'(라이팅 11/23 B9: 낱말을 잇는 가운뎃점은 쉼표로)
}

/** 기준(min_count·min_credits)에 모자란 것: 학점 먼저. 다 찼으면 null */
function shortOf(min, xs, per = 3) {
  return leftOf({ credits: min.min_credits ?? null, count: min.min_count ?? null }, { credits: sumCredits(xs), count: xs.length }, per);
}

/**
 * 기준 need {credits, count}에 모자란 것 {unit, left}. 다 찼으면 null. 둘 다 모자라면 남은 과목 수가 남은 학점을 채우는 데 드는 과목 수
 * (한 과목 per 학점으로 쳐서 올림)보다 적지 않을 때 과목으로 센다(update129, 사용자 11/17 '3학점이면 강의 하나로 착각할 수 있으니까': '6학점 남음'보다 '2과목 남음')
 */
function leftOf(need, have, per = 3) {
  const credits = need.credits != null ? Math.max(0, need.credits - have.credits) : 0;
  const count = need.count != null ? Math.max(0, need.count - have.count) : 0;
  if (count > 0 && count >= Math.ceil(credits / per)) return { unit: "과목", left: count };
  if (credits > 0) return { unit: "학점", left: credits };
  return null;
}

/** 아직 안 들은 과목 한 과목의 학점(가장 큰 것, 모르면 3). 남은 학점이 적어도 몇 과목인지 셀 때 */
function perCourse(list) {
  const xs = (list || []).map((c) => Number(c.credits) || 0).filter((x) => x > 0);
  return xs.length ? Math.max(...xs) : 3;
}

/**
 * 분야 줄(extra.groups). got: 대표 번호 → 들은 과목, shared: 다른 줄과 함께 센 과목(그 줄 목록이 이 줄을 다 품지 않는 것).
 * 분야마다 엄격(shared 와 두 분야에 함께 든 과목을 빼고)·느슨(다 넣고)으로 센다. 과목 목록이 없는 분야(번호 앞자리·이름만)는
 * 엄격엔 못 채움, 느슨엔 채움으로 본다. 조건: 줄의 min_count·min_credits(분야 과목을 한 번씩 모아), 분야마다 제 기준
 * (min_groups·min_areas 가 없으면 기준이 있는 분야 모두), min_groups·min_areas(채운 분야 수, 기준이 없는 분야는 1과목 이상),
 * min_in_one_group(한 분야에서 그만큼). not_counted 는 세지 않는다.
 * 엄격으로 다 채우면 met, 느슨으로도 모자라면 remaining, 그 사이는 확인 필요(목록 없는 분야가 있으면 그 까닭, 아니면 SHARED_COURSE).
 * update127(사용자 11/16 '조사 안 된 것들 다 목록으로'): 분야의 prefixes(번호 앞자리가 곧 영역인 교양)는 prefixHits 로 센다.
 * area(교양 영역 분야)는 추천 과목에 넣지 않고(수백 과목) 줄 기준이 목록을 넘는지 보지 않는다. cond(조건부 분야: '입학 때 TEPS 900점 이하이면 영어 1과목')는
 * 기준·겹침에 넣지 않고, 다른 기준을 다 채웠는데 그 분야를 못 채웠으면 확인 필요(COND, because = cond 글).
 * also(덧붙은 조건 분야: '그중 중급 이상 1과목'·'권장과목(★) 1과목')는 다른 분야와 겹쳐도 되는 부분 조건이라 겹침·합에 넣지 않고, 못 채우면 남음
 * 줄의 floor(학점)·floor_areas(영역 수)·cond(그 까닭 글): 학생이 아는 것이나 학과 글에 따라 기준이 낮아지는 줄(update236). 진단평가로 면제받은 자연과학대학 학생의
 * '수학·과학·컴퓨팅 24학점'(최소 8), 교양 이수규정은 4개 영역인데 졸업기준은 3개인 경영대학. 낮은 기준은 채우고 본디 기준은 못 채웠으면 확인 필요
 * off(입학 때 TEPS 로 필요 없어진 영어 분야, withTeps)는 어디에도 세지 않고 시트에만 '필수 아님'으로 남긴다.
 * row.groups = [{name, need, value: {kind: met|left|check|count|off, text}, codes}](시트의 분야 소제목 값. count 는 기준 없는 분야의 들은 수).
 * maybe [{codes, cond, before?}](update263): 외국어문계열 전공생의 제 전공 언어. 전공에 진입하기 전에 수강한 것만 제2외국어로 인정한다. 전공을 시작한 학기(before, fitPicks)를 알면 그 전에 처음 수강한 것은
 * 세고, 그때부터 수강한 것은 세지 않고 목록에 까닭(why "entered")을 붙인다. 모르거나 시트에서 체크한 과목(학기가 없다)이면 느슨하게만 세고, 그 과목이 있어야 차면 확인 필요(COND, because = cond).
 * 나간 앱은 maybe 를 몰라서 그냥 센다. min_grade: 성적이 그보다 낮은 과목은 그 분야에 세지 않는다(C- 이상)
 * passed: 교과인증과정에 쓰느라 일반선택으로 옮긴 과목(대표 번호 → "general", update287). 세지 않고 목록에 까닭을 붙인다
 * 점수로 풀 수 있는 TEPS 조건 분야에는 teps: "ask"(점수 모름: 조건부 그대로) | "on"(점수로 필요: 덧붙은 조건) | "off"(점수로 필요 없음: need '필수 아님',
 * 값 글 ""). 시트가 TEPS 칸을 그 분야 머리와 조건 글 아래 둔다(디자인 162판, update151). 경계가 없는 조건에는 teps 가 없다
 * (update162 부터 자료의 TEPS 조건은 모두 경계가 있다: 인문대 2019~2024학번도 452)
 */
function evaluateGroups(r, row, got, shared, sameCourse, areas = null, inel = null, gave = new Map(), passed = new Map()) {
  const e = r.extra;
  const own = new Map((r.courses || []).map((c) => [c.code, c]));
  const doubt = new Map(), late = new Map(passed); // 제 전공 언어(maybe, update263): 언제 수강했는지 모르는 것과, 전공에 진입한 뒤에 처음 수강해서 세지 않는 것. late 에는 다른 까닭(passed, update287)으로 세지 않는 것도 있다
  for (const m of e.groups.flatMap((g) => g.maybe || [])) for (const k of m.codes.map(sameCourse)) {
    const x = got.get(k), since = x && (x.since || x.term);
    if (!m.before || !since) doubt.set(k, m.cond);
    else if (termOrder(since) >= termOrder(m.before)) late.set(k, "entered");
  }
  const never = new Set((e.not_counted || []).flatMap((c) => [c.code, ...(c.alt_codes || [])].map(sameCourse))), skip = new Set(never);
  // 수강부적격 영어 과목은 이 줄의 어느 분야에서도 세지 않는다(학교는 F 로 처리하거나 학점을 주지 않는다, update172)
  for (const k of [...(inel || new Map()).keys(), ...late.keys()]) skip.add(k);
  if (inel && inel.size) row.ineligible = [...inel.values()];
  const minGroups = e.min_groups ?? e.min_areas ?? null;
  const oneGroup = e.min_in_one_group ?? null;
  // 영역의 목록에서 세지 않는 과목은 뺀다(update263. 전에는 '제2외국어 9학점' 시트가 고를 과목으로 영어 과목도 보여 주었다)
  const lists = e.groups.map((g) => { const l = listOf(g, own, areas); return l && never.size && !g.courses && !g.codes ? l.filter((c) => !never.has(sameCourse(c.code))) : l; });
  const low = (g, x) => { const n = g.min_grade ? GRADE_POINTS[(got.get(x.key) || {}).grade] : null; return n != null && n < GRADE_POINTS[g.min_grade]; };
  const hits = e.groups.map((g, i) => {
    const listed = lists[i] ? takenIn(lists[i], got, sameCourse, skip) : [];
    return listed.concat(prefixHits(g, got, skip, new Set(listed.map((x) => x.key)), sameCourse)).filter((x) => !low(g, x));
  });
  // 대표 번호 → 그 과목이 든 분야 수. 조건부 분야와, 채울 기준이 없어 줄의 합에만 더하는 분야는 뺀다(update235): 겹쳐도 어느 쪽 과목인지 정할 것이 없다
  // (고른 트랙 하나에서 몇 과목 이상, '수학·과학·컴퓨팅 20학점 가운데 수학 1과목과 컴퓨팅 1과목 이상')
  const inGroups = new Map();
  e.groups.forEach((g, i) => {
    if (g.cond || g.also || g.off || (minGroups == null && g.min_count == null && g.min_credits == null)) return;
    for (const k of new Set(hits[i].map((x) => x.key))) inGroups.set(k, (inGroups.get(k) || 0) + 1);
  });
  const every = e.groups.map((g, i) => {
    const list = lists[i];
    const taken = hits[i];
    const strict = taken.filter((x) => !shared.has(x.key) && (inGroups.get(x.key) || 0) < 2);
    const hasMin = g.min_count != null || g.min_credits != null;
    const okStrict = list ? (hasMin ? !shortOf(g, strict) : strict.length > 0) : false;
    const okLoose = list ? (hasMin ? !shortOf(g, taken) : taken.length > 0) : true;
    return { g, list, taken, strict, hasMin, okStrict, okLoose };
  });
  const groups = every.filter((G) => !G.g.cond && !G.g.also && !G.g.off), conds = every.filter((G) => G.g.cond), alsos = every.filter((G) => G.g.also);
  const wide = (G) => Boolean(G.g.area) || (G.g.prefixes || []).length > 0; // 교양 영역: 추천에 안 넣고 목록 끝을 따지지 않는다
  // 교양 영역을 세는 줄(min_areas, 분야가 모두 교양 영역)은 '영역'으로 센다: '1영역 남음'·'1 / 3영역'·'3영역 중 2영역'(프론트엔드 11/17, 디자인 s1-screens)
  const word = e.min_areas != null || (groups.length > 0 && groups.every((G) => G.g.area)) ? "영역" : "분야";
  const perOf = (G) => perCourse(notTaken(G.list, G.taken)); // 그 분야에서 아직 안 들은 과목 한 과목의 학점
  const union = (pick) => {
    const m = new Map();
    for (const G of groups) for (const x of pick(G)) m.set(x.key, x);
    return [...m.values()];
  };
  const loose = union((G) => G.taken), strict = union((G) => G.strict);
  const unlisted = groups.some((G) => !G.list);
  // 줄 기준(학점·과목 수)이 분야 목록을 다 들어도 닿지 않으면 목록 밖 과목까지 세는 기준이다(부전공 21학점 가운데 물리화학 1 같은 것): 셀 수 없다
  const capacity = union((G) => (G.list || []).map((c) => ({ key: sameCourse(c.code), credits: Number(c.credits) || 0 })));
  const beyond = !groups.some(wide) && ((r.min_credits != null && sumCredits(capacity) < r.min_credits) || (r.min_count != null && capacity.length < r.min_count));
  const totalUnknown = unlisted || beyond;
  const counted = groups.filter((G) => G.hasMin || !G.list); // min_groups 가 없을 때 저마다 채워야 하는 분야
  const fields = (ok) => (minGroups != null ? groups.filter(ok).length : counted.filter(ok).length);
  const fieldsNeed = minGroups != null ? minGroups : counted.length;
  const most = (pick) => Math.max(0, ...groups.filter((G) => G.list).map((G) => pick(G).length));
  const pass = (isLoose) => {
    const all = isLoose ? loose : strict;
    if (totalUnknown ? !isLoose && (r.min_credits != null || r.min_count != null) : shortOf(r, all)) return false;
    if (fields((G) => (isLoose ? G.okLoose : G.okStrict)) < fieldsNeed) return false;
    if (oneGroup != null && !(isLoose && unlisted) && most((G) => (isLoose ? G.taken : G.strict)) < oneGroup) return false;
    return true;
  };
  const strictOk = pass(false), looseOk = pass(true);
  row.state = strictOk ? "met" : looseOk ? "check" : "remaining";
  if (row.state === "check") row.reason = totalUnknown && !groups.some((G) => G.list && G.okLoose && !G.okStrict) ? NO_LIST : SHARED_COURSE;
  // 인정되는지 학생만 아는 과목(maybe)을 빼면 모자란다(update263)
  const sure = (xs) => xs.filter((x) => !doubt.has(x.key)), leans = (min, xs) => !shortOf(min, xs) && Boolean(shortOf(min, sure(xs)));
  if (doubt.size && row.state !== "remaining" && (leans(r, loose) || [...groups, ...alsos].some((G) => G.list && G.hasMin && leans(G.g, G.taken)))) {
    Object.assign(row, { state: "check", reason: COND, because: [...new Set(loose.filter((x) => doubt.has(x.key)).map((x) => doubt.get(x.key)))].join(" ") });
  }
  const condMiss = conds.find((G) => !G.list || !G.okLoose); // 목록 없는 조건부 분야는 늘 학생이 확인
  if (row.state === "met" && condMiss) Object.assign(row, { state: "check", reason: COND, because: condMiss.g.cond });
  // 기준이 낮아질 수 있는 줄(update236): 낮은 기준(학점 floor, 영역 수 floor_areas)까지 채웠으면 확인 필요
  if (row.state === "remaining" && e.cond && !totalUnknown && !shortOf({ ...r, min_credits: e.floor ?? r.min_credits }, loose)
    && fields((G) => G.okLoose) >= (e.floor_areas ?? fieldsNeed)) Object.assign(row, { state: "check", reason: COND, because: e.cond });
  const alsoMiss = alsos.filter((G) => G.list && !G.okLoose);
  if (alsoMiss.length && row.state !== "remaining") { // 덧붙은 조건을 못 채우면 나머지가 다 찼어도 남음
    const sh = shortOf(alsoMiss[0].g, alsoMiss[0].taken, perOf(alsoMiss[0])) || { unit: "과목", left: 1 };
    Object.assign(row, { state: "remaining", alsoShort: { ...sh, name: alsoMiss[0].g.name || "" } });
    delete row.reason;
    delete row.because;
  }
  const shown = row.state === "met" ? strict : loose;
  row.have = { count: shown.length, credits: sumCredits(shown), codes: shown.map((x) => x.code) };
  row.need = { count: r.min_count ?? null, credits: r.min_credits ?? null };
  row.taken = loose;
  row.all = [];
  row.groups = every.map((G) => {
    let value;
    if (G.g.off) value = { kind: "off", text: "" };
    else if (G.g.cond) value = G.list && G.okLoose ? { kind: "met", text: "충족" } : { kind: "check", text: "확인 필요" };
    else if (G.g.also && !G.list) value = { kind: "check", text: "확인 필요" };
    else if (!G.list) value = { kind: "check", text: "확인 필요" };
    else if (!G.hasMin) value = { kind: "count", text: `${G.taken.length}과목` };
    else if (G.okStrict) value = { kind: "met", text: "충족" };
    else if (!G.okLoose) {
      const sh = shortOf(G.g, G.taken, perOf(G));
      value = { kind: "left", unit: sh.unit, left: sh.left, text: `${sh.left}${sh.unit} 남음` };
    } else value = { kind: "check", text: "확인 필요" };
    // 시트의 분야(update128, 사용자 11/16 '영역이 나뉘면 영역 다 나눠줘야지… 최대한 정보를 다 넣어'): 영역 과목 목록(들은 것 먼저), 조건부·덧붙은 조건 글
    // 수강부적격 영어 과목(update172): 과목 줄에 ineligible(까닭), 분야에 ineligible 목록. 영어 분야는 그 줄의 수강부적격 과목을 모두(목록 밖 낮은 단계도),
    // 다른 분야는 그 분야 목록에 있는 것만. 시트는 들은 과목 줄 그대로 두고 동그라미를 비우니(디자인 180판) 차례는 들은 과목 다음
    const inList = (k) => (G.list || []).some((c) => sameCourse(c.code) === k);
    const badHere = inel ? [...inel.entries()].filter(([k]) => G.g.english || inList(k)) : [];
    const badKeys = new Set(badHere.map(([k]) => k));
    const took = new Set(G.taken.map((x) => x.key));
    const rank = (c) => (took.has(sameCourse(c.code)) ? 2 : badKeys.has(sameCourse(c.code)) || late.has(sameCourse(c.code)) || gave.has(sameCourse(c.code)) ? 1 : 0);
    const list = (G.list || []).slice().sort((a, b) => rank(b) - rank(a));
    const extra = G.taken.filter((x) => !list.some((c) => sameCourse(c.code) === x.key)).map((x) => ({ code: x.code, name: x.name, credits: x.credits }));
    const badExtra = badHere.filter(([k]) => !inList(k)).map(([, v]) => ({ code: v.code, name: v.name, credits: v.credits }));
    if (gave.size) badExtra.push(...prefixHits(G.g, gave, never, new Set(), sameCourse).filter((x) => !inList(x.key)).map((x) => ({ code: x.code, name: x.name, credits: x.credits })));
    const badList = badHere.map(([, v]) => v);
    const mark = (c) => { const b = inel && inel.get(sameCourse(c.code)); return b ? { ...c, ineligible: b.why } : late.has(sameCourse(c.code)) ? { ...c, why: late.get(sameCourse(c.code)) } : gave.has(sameCourse(c.code)) ? { ...c, why: "major" } : c; };
    // 이름이 바뀐 과목(천문학, 천문학 1)이 영역 목록에 둘 다 있으면 수강한 번호의 줄 하나만. 수강했지만 인정되지 않은 과목도 그렇다(대학영어 2: 032.018 과 L0441.000700)
    const one = new Map();
    for (const c of list) { const k = sameCourse(c.code); if (rank(c) && (!one.has(k) || c.code === (got.get(k) || gave.get(k))?.code)) one.set(k, c); }
    const head = list.filter((c) => rank(c) === 2 && one.get(sameCourse(c.code)) === c), bad = list.filter((c) => rank(c) === 1 && one.get(sameCourse(c.code)) === c);
    // 이름은 그대로고 번호만 바뀐 과목(대학영어 1: 032.017 과 L0441.000600)은 새 번호의 줄 하나만(update264). 목록은 이름과 번호 차례라 새 번호가 뒤에 있다
    const same = (c) => `${sameCourse(c.code)} ${plainName(c.name)}`, newest = new Map(list.map((c) => [same(c), c]));
    const rest = list.filter((c) => rank(c) === 0 && newest.get(same(c)) === c);
    const teps = G.g.off ? "off" : G.g.teps ? "on" : tepsGroup(G.g) ? "ask" : null; // TEPS 칸을 둘 분야(update151)
    return { name: G.g.name || G.g.field || "", need: G.g.off ? "필수 아님" : needText(G.g), value, codes: G.taken.map((x) => x.code),
      courses: [...extra, ...head, ...badExtra, ...bad, ...rest].map(mark),
      ...(G.g.cond ? { cond: G.g.cond } : {}), ...(G.g.also ? { also: true } : {}), ...(G.g.area ? { area: true } : {}), ...(teps ? { teps } : {}),
      ...(G.g.english ? { english: true } : {}), ...(badList.length ? { ineligible: badList } : {}) }; // english: 영어 분야(update162. 점수를 알면 courses 가 그 단계 위 과목만)
  });
  // 남은 과목(추천): 줄 기준이 모자라면 모든 분야의, 아니면 못 채운 분야의 안 들은 과목(교양 영역 분야는 빼고). 못 채운 분야만 채워도 줄 기준이 차면 그 분야만
  // (update190. 물리학 8학점과 그 밖의 과학 4학점으로 12학점인 줄에서 물리학을 다 들었으면 물리학은 더 들어도 소용없다)
  const rowShort = totalUnknown ? null : shortOf(r, loose);
  const unmet = groups.filter((G) => G.list && !G.okLoose && !wide(G));
  const gain = minGroups != null ? { count: 0, credits: 0 } : unmet.filter((G) => G.hasMin).reduce((s, G) => {
    const xs = notTaken(G.list, G.taken).map((c) => Number(c.credits) || 3);
    const n = Math.max(0, (G.g.min_count || 0) - G.taken.length), c = Math.max(0, (G.g.min_credits || 0) - sumCredits(G.taken));
    return xs.length ? { count: s.count + Math.max(n, Math.ceil(c / Math.max(...xs))), credits: s.credits + Math.max(c, n * Math.min(...xs)) } : s;
  }, { count: 0, credits: 0 });
  const enough = loose.length + gain.count >= (r.min_count || 0) && sumCredits(loose) + gain.credits >= (r.min_credits || 0);
  const open = rowShort && !enough ? groups.filter((G) => G.list && !wide(G)) : unmet;
  const left = [];
  for (const G of open) for (const c of notTaken(G.list, G.taken)) if (!left.some((x) => x.code === c.code)) left.push(c);
  // 센 값 {have, need, unit}(줄 앞 동그라미·시트 상태 칸, 프론트엔드 141판). 충족은 엄격, 그 밖은 느슨하게 센 것으로
  const met = row.state === "met";
  const inG = (G) => (met ? G.strict : G.taken), okG = (G) => (met ? G.okStrict : G.okLoose), all = met ? strict : loose;
  const totals = (unit) => {
    if (totalUnknown) return null;
    if (unit === "학점" && r.min_credits != null) return { have: sumCredits(all), need: r.min_credits, unit };
    if (unit === "과목" && r.min_count != null) return { have: all.length, need: r.min_count, unit };
    return null;
  };
  // 분야마다 기준: 모두 과목 수뿐(또는 모두 학점뿐)이면 분야마다 기준까지만 더하고(생물다양성 1과목 남음 → 2 / 3과목), 아니면 채운 분야 수
  const byFields = () => {
    if (minGroups != null) return { have: fields(okG), need: minGroups, unit: word };
    if (!counted.length) return null;
    const only = (a, b) => counted.every((G) => G.list && G.g[a] != null && G.g[b] == null);
    if (only("min_count", "min_credits")) {
      return { have: counted.reduce((s, G) => s + Math.min(inG(G).length, G.g.min_count), 0), need: counted.reduce((s, G) => s + G.g.min_count, 0), unit: "과목" };
    }
    if (only("min_credits", "min_count")) {
      return { have: counted.reduce((s, G) => s + Math.min(sumCredits(inG(G)), G.g.min_credits), 0), need: counted.reduce((s, G) => s + G.g.min_credits, 0), unit: "학점" };
    }
    return { have: counted.filter(okG).length, need: counted.length, unit: word };
  };
  const inOne = () => (oneGroup != null ? { have: most(inG), need: oneGroup, unit: "과목" } : null);
  // TEPS 로 필요해진 영어 분야의 센 값(그 분야 과목 수. 줄 학점이 다 찼어도 '6 / 6학점 · 1과목 남음'이 되지 않게, update151)
  const tepsProgress = (G) => (G.g.teps && G.g.min_count != null ? { have: Math.min(G.taken.length, G.g.min_count), need: G.g.min_count, unit: "과목" } : null);
  if (row.state === "remaining") {
    // 남은 것(update129, 사용자 11/17 '4분야 중 3분야를 수강해야 하는데 1분야만 수강했잖아… 3학점이면 강의 하나로 착각할 수 있으니까').
    // 줄 학점·과목 수만 보면 과목 수를 적게 짐작하는 조건(영역·분야 수, 분야마다 기준, 덧붙은 조건, 한 분야에서 몇 과목)이 남았으면 그 조건을 보인다.
    // 그 조건을 채우는 데 드는 과목 수보다 줄 학점·과목 수가 더 많은 과목을 요구하면 둘 다 보인다('1영역 · 5학점 남음')
    const onlyAlso = Boolean(row.alsoShort);
    row.missing = onlyAlso ? [] : left;
    delete row.alsoShort;
    const per = perCourse(groups.flatMap((G) => notTaken(G.list, G.taken)));
    const courses = (sh) => (sh.unit === "학점" ? Math.ceil(sh.left / per) : sh.left); // 적어도 몇 과목
    const tot = totalUnknown ? null : shortOf(r, loose, per);
    const totCourses = tot ? Math.max(r.min_count != null ? Math.max(0, r.min_count - loose.length) : 0,
      r.min_credits != null ? Math.ceil(Math.max(0, r.min_credits - sumCredits(loose)) / per) : 0) : 0;
    const lacking = counted.filter((G) => G.list && !G.okLoose);
    const shorts = lacking.map((G) => shortOf(G.g, G.taken, perOf(G))).filter(Boolean);
    const also = alsos.find((G) => G.list && !G.okLoose);
    const done = fields((G) => G.okLoose);
    let s = null; // 남은 조건 {unit, left, text?, courses(적어도 몇 과목), summary, progress}
    if (minGroups != null && done < minGroups) {
      const k = minGroups - done;
      s = { unit: word, left: k, courses: k, summary: `${minGroups}${word} 중 ${done}${word} · ${k}${word} 남음`, progress: byFields() };
    } else if (minGroups == null && shorts.length) {
      // 분야마다 모자란 것: 단위가 같으면 더하고(생물다양성 1과목 → '1과목 남음'), 다르면 분야 수로
      // 교양 영역마다 한 과목씩 남았으면 영역 수로('문화 해석과 상상 3 · 역사적 탐구 3'에서 하나만 들으면 '6학점' 말고 '2영역 남음')
      // 영역 하나만 남았으면 그 분야 값처럼 과목·학점으로(미술사학전공 '영어' 줄이 '1영역 남음'인데 센 값은 '0 / 1과목'이던 것, 프론트엔드 11/23. update151)
      const oneEach = word === "영역" && lacking.length > 1 && lacking.every((G) => !G.taken.length) && shorts.every((x) => courses(x) === 1);
      const unit = oneEach ? word : shorts.every((x) => x.unit === shorts[0].unit) ? shorts[0].unit : null;
      const k = unit && !oneEach ? shorts.reduce((t, x) => t + x.left, 0) : lacking.length, u = unit || word;
      s = { unit: u, left: k, courses: shorts.reduce((t, x) => t + courses(x), 0),
        summary: `${lacking.map((G) => G.g.name || G.g.field).filter(Boolean).join(" · ")} · ${k}${u} 남음`, progress: byFields() };
    } else if (also) {
      const sh = shortOf(also.g, also.taken, perOf(also)) || { unit: "과목", left: 1 };
      s = { ...sh, courses: courses(sh), summary: `${also.g.name || ""} · ${sh.left}${sh.unit} 남음`, progress: tepsProgress(also) };
    } else if (oneGroup != null && most((G) => G.taken) < oneGroup) {
      const k = oneGroup - most((G) => G.taken);
      s = { unit: "과목", left: k, text: `한 분야에서 ${k}과목 남음`, courses: k, summary: null, progress: inOne() };
    }
    // 입학 때 TEPS 로 필요해진 영어 분야(withTeps 의 on)는 부분 조건이 아니라 늘어난 기준이라, 다른 조건보다 과목이 더 남으면 값과 센 값을 그 분야로
    // (인문대 2025~ 452점 이하: '영어 1과목 남음 · 영어 2과목 2과목 포함' 말고 '영어 2과목 · 2과목 남음', 센 값 '0 / 2과목'. update151)
    if (s && also && also.g.teps) {
      const sh = shortOf(also.g, also.taken, perOf(also)) || { unit: "과목", left: 1 };
      if (courses(sh) > s.courses) s = { ...sh, courses: courses(sh), summary: `${also.g.name || ""} · ${sh.left}${sh.unit} 남음`, progress: tepsProgress(also) };
    }
    if (s && also && !s.summary?.startsWith(`${also.g.name || ""} · `)) { // 덧붙은 조건도 남았으면 합 글에(전에는 빠졌다): '… · 중급 이상 1과목 포함'
      const sh = shortOf(also.g, also.taken, perOf(also)) || { unit: "과목", left: 1 };
      s.summary = `${s.summary || s.text || `${s.left}${s.unit} 남음`} · ${also.g.name || "덧붙은 조건"} ${sh.left}${sh.unit} 포함`;
    }
    // 둘 다 학점으로 모자라면 큰 쪽(예술과 체육 2학점에 '체육 1학점 이상 포함'이 '1학점 남음'으로 나오던 것, update236)
    const more = Boolean(s && tot && s.unit === "학점" && tot.unit === "학점" && tot.left > s.left);
    if (s && !more && (!tot || s.courses >= totCourses)) {
      row.short = { unit: s.unit, left: s.left, ...(s.text ? { text: s.text } : {}) };
      if (s.summary) row.summaryText = s.summary;
      row.progress = s.progress || totals(r.min_credits != null ? "학점" : "과목") || byFields();
    } else if (s) { // 줄 학점(과목 수)이 더 많은 과목을 요구: 값은 그것으로, 남은 조건은 합 글에
      const head = s.text ? s.text.replace(/ 남음$/, "") : `${s.left}${s.unit}`;
      const [need, have] = tot.unit === "학점" ? [r.min_credits, sumCredits(loose)] : [r.min_count, loose.length];
      // 어느 영역·분야에서 들을지가 남았으면 값에도 함께('1영역 · 5학점 남음'). 분야 과목 수·덧붙은 조건은 줄 학점을 채우다 같이 채워져 값에서는 뺀다('1과목 · 4학점' 말고 '4학점')
      const spread = s.unit === "영역" || s.unit === "분야";
      row.short = { unit: tot.unit, left: tot.left, ...(spread ? { text: `${head} · ${tot.left}${tot.unit} 남음` } : {}) };
      row.summaryText = `${s.summary || head} · ${need}${tot.unit} 중 ${have}${tot.unit}`;
      row.progress = totals(tot.unit);
    } else if (tot) {
      row.short = tot;
      row.progress = totals(tot.unit);
    } else {
      const k = Math.max(1, (oneGroup || 1) - most((G) => G.taken));
      row.short = { unit: "과목", left: k, text: `한 분야에서 ${k}과목 남음` };
      row.progress = inOne();
    }
    if (onlyAlso && !row.progress) row.progress = byFields();
  } else {
    if (row.state === "check" && left.length) row.left = left;
    row.progress = totals(r.min_credits != null ? "학점" : "과목") || byFields() || inOne();
  }
}

/**
 * 학점 합 줄(r.sum, update127): 교양 N학점 이상(of: "ge", 교과구분 교양), 전공 학점·전공선택 학점(of: "major", 이 과정의 전공 과목, cls 로 전필·전선을 가름),
 * 교직 22학점(of: "cls", cls: ["교직"]). after: 그만큼 뺀 나머지(자유 선택 = 교양 합 − 영역 학점). by_role: 단일·병행·복수 기준이 다를 때.
 * floor·cond: 학생이 아는 조건에 따라 기준이 낮아지면(진단평가 면제 46 → 최소 36) floor 이상 기준 미만은 확인 필요(because = cond).
 * partner: 함께 이수하는 과정의 종류마다 주전공 학점이 다른 줄(복수·연합 45, 부·연계 48. update190). 종류를 알면(partners) 그 가운데 적은 학점 하나로 세고
 * (복수전공에 부전공을 더해도 복수전공의 기준), 모르거나 자료에 없는 종류면 min_credits·floor·cond 대로 센다.
 * not: 전공 과목이어도 그 합에 안 세는 과목 번호(컴퓨터공학부 복수전공 39학점의 '공대 공통 제외', update196).
 * own: 학과가 연 과목만 세는 합(산업공학과 '학과 개설 전공선택 21학점'). 인정된 다른 학과 과목(update238)과 다른 곳에서 수강한 과목(update286)은 들지 않는다.
 * but: 이 줄들의 목록에 든 과목은 빼는 합(피아노과 전공선택 = 전공필수 줄에 든 것 말고 모두. 그 줄이 세는 학기를 넘겨 들은 것은 든다, update244).
 * 과목 목록은 없다(row.all·taken 빈 목록). 센 값은 학점. 확인되지 않은 전공 학점 줄(unsureTotal)은 센 값을 두고 '확인 필요'(update234)
 */
/** 학생이 넣은 과목과 다른 곳에서 수강한 과목(majorCourses 의 given)이 드는 줄인가(update286): 전공 학점과 전공선택 학점의 합, 합 줄이 없는 과정에서 목록이 곧 전공 학점인 줄(원자핵공학과 부전공).
 *  시트에 '학과에서 인정받은 과목'을 두는 줄이기도 하다. 학과가 연 과목만 세는 합(own)과 목록을 다 들어야 하는 줄은 아니다 */
const takesGiven = (r, version, role) => (r.sum ? r.sum.of === "major" && !r.sum.own && (!r.sum.cls || r.sum.cls.includes("전선"))
  : ["major_elective", "double", "minor"].includes(r.type) && !r.extra && r.min_credits != null && r.min_credits === ((version && version.credits) || {})[role] && !wholeRow(r));

function evaluateSum(r, row, courses, { role, partners, sameCourse, majors, version }) {
  const s = r.sum;
  const each = s.partner ? (partners || []).map((k) => byPartner(s.partner, k)) : [], low = Math.min(...each.filter((n) => n != null));
  const known = each.length > 0 && Number.isFinite(low) && (low === s.floor || !each.includes(null)) ? low : null;
  const off = new Set((s.not || []).map(sameCourse)), but = besides(r, version, sameCourse);
  const isGiven = (k) => s.of === "major" && majors().given.has(k); // 학과가 인정한 것이라 합에서 빼는 번호도 보지 않는다
  const skip = (c) => { const k = c.key || sameCourse(c.code); return c.failed || ((off.has(plainCode(k)) || but.has(k)) && !isGiven(k)); };
  // 다른 곳에서 전필로 수강한 과목은 전공필수의 목록에 없어서, 전필만의 합이 따로 없으면 전공선택 학점이다
  const apart = s.of === "major" && ((version && version.requirements) || []).some((x) => x.sum && x.sum.of === "major" && (x.sum.cls || []).includes("전필") && !x.sum.cls.includes("전선"));
  const pick = (c) => {
    if (skip(c)) return false;
    if (s.of === "ge") return c.cls === "교양";
    if (s.of === "cls") return (s.cls || []).includes(c.cls);
    if (s.of === "major") { // 인정된 다른 학과 과목은 전공선택으로 센다(update238)
      const k = c.key || sameCourse(c.code), m = majors();
      if (m.given.has(k)) return !s.own && (!s.cls || s.cls.includes(m.own.has(k) && (c.cls !== "전필" || apart) ? c.cls : "전선"));
      return m.own.has(k) ? !s.cls || s.cls.includes(c.cls) : !s.own && m.accepted.has(k) && (!s.cls || s.cls.includes("전선"));
    }
    return true;
  };
  const xs = courses.filter(pick);
  const have = Math.max(0, xs.reduce((t, c) => t + (Number(c.earned) || 0), 0) - (Number(s.after) || 0));
  const need = known ?? (s.by_role && s.by_role[role] != null ? s.by_role[role] : r.min_credits);
  row.have = { count: xs.length, credits: have, codes: [] };
  row.need = { count: null, credits: need ?? null };
  if (need != null) row.leftAll = Math.max(0, need + (Number(s.after) || 0) - xs.reduce((t, c) => t + (Number(c.earned) || 0), 0)); // after 몫까지 합해 아직 모자란 학점(로드맵, update186)
  // 센 과목을 시트에 보인다(update128 '최대한 정보를'): 교양 학점·전공 학점의 과목들. 자유 선택(after)은 영역 몫을 뺀 나머지라 과목을 가르지 않는다
  const shown = s.after ? [] : xs.map((c) => ({ code: turnCode(c, c.key || sameCourse(c.code)), name: c.name || c.code, credits: Number(c.earned) || 0, term: c.term ?? null, key: c.key || sameCourse(c.code),
    checked: Boolean(c.checked), ...(s.of === "major" && majors().accepted.has(c.key || sameCourse(c.code)) ? { accepted: true } : {}) }));
  const giveOf = (k) => { const g = s.of === "major" && majors().gives && majors().gives.get(k); return g ? { give: g } : {}; }; // 학생이 넣고 뺄 수 있는 제 학과 과목(handPicks, update286)
  row.taken = shown;
  row.all = shown.map((c) => ({ code: c.code, name: c.name, credits: c.credits, ...giveOf(c.key), ...(isGiven(c.key) ? { given: true } : {}) }));
  // 학생이 전공에 넣은 교양과 교직 과목은 그 학점의 합에 까닭과 함께
  if (!s.after) for (const c of courses) if (c.gave && !skip(c) && (s.of === "ge" ? c.gave === "교양" : s.of === "cls" && (s.cls || []).includes(c.gave)))
    row.all.push({ code: turnCode(c, c.key || sameCourse(c.code)), name: c.name || c.code, credits: Number(c.earned) || 0, why: "major" });
  // 겹쳐 인정하지 않는 다른 전공에 둔 과목(majorCourses 의 away, update263)과 비슷한 과목을 인정해서 뺀 과목(twins, update267)은 세지 않고 까닭과 함께 보인다
  const whyOff = (c) => { const k = c.key || sameCourse(c.code), m = majors(); return m.away.has(k) ? "shared" : m.twins.has(k) ? "twin" : null; };
  // 교과인증과정에 쓰느라 일반선택으로 옮긴 과목 가운데 옮기기 전에 이 합에 들던 것(update287)
  const passed = (c) => { const at = s.of === "major" && (majors().gone || new Map()).get(c.key); return s.of === "ge" ? !s.after && c.was === "교양" : s.of === "cls" ? (s.cls || []).includes(c.was)
    : at === "own" ? (!s.cls || s.cls.includes(c.was)) && !(s.own && c.manual) : at === "accepted" && !s.own && (!s.cls || s.cls.includes("전선")); };
  const away = courses.filter((c) => !skip(c) && (c.was !== undefined ? passed(c) : s.of === "major" && whyOff(c) && (!s.cls || s.cls.includes(c.cls))));
  for (const c of away) row.all.push({ code: turnCode(c, c.key || sameCourse(c.code)), name: c.name || c.code, credits: Number(c.earned) || 0, ...(c.was !== undefined ? { why: "general" } : { why: whyOff(c), ...giveOf(c.key || sameCourse(c.code)) }) });
  if (need == null) {
    Object.assign(row, { state: "check", reason: "기준 수가 없는 조건", progress: null });
    return;
  }
  row.progress = { have, need, unit: "학점" };
  if (r.status !== "확인") Object.assign(row, { state: "check", reason: autoReason(r) });
  else if (have >= need) row.state = "met";
  else if (known == null && s.floor != null && have >= s.floor) Object.assign(row, { state: "check", reason: COND, because: s.cond || null });
  else Object.assign(row, { state: "remaining", short: { unit: "학점", left: need - have } });
}

/**
 * 무엇과 함께 이수하는지로 정해지는 과목(spare.partner: {종류: 참이면 듣지 않아도 된다})을 줄에서 푼 판(update244). 피아노과는 다른 단과대학 전공을 복수전공하면 전공필수가 47학점에서
 * 39학점으로 준다: 그 과목들을 목록과 학점에서 빼고 글은 spare.text 로. 아닌 것을 알면 spare 만 뗀다(모두 필수). 표에 없는 종류면 그대로 두어 evaluateProgram 이 확인 필요로 둔다
 */
function relieved(version, role, partners) {
  version = perSemester(version);
  const by = (r) => r.spare && r.spare.partner && (!r.spare.roles || r.spare.roles.includes(role)) ? partners.map((k) => byPartner(r.spare.partner, k)) : [];
  if (!(version.requirements || []).some((r) => by(r).some((x) => x != null))) return version;
  return { ...version, requirements: version.requirements.map((r) => {
    const says = by(r), { spare, ...rest } = r;
    if (says.includes(true)) {
      const off = new Set(spare.codes), courses = r.courses.filter((c) => !off.has(c.code));
      return { ...rest, courses, text: spare.text || r.text, min_credits: r.min_credits - r.courses.filter((c) => off.has(c.code)).reduce((n, c) => n + Number(c.credits), 0) };
    }
    return says.length && !says.includes(null) ? rest : r;
  }) };
}

/** 합 줄의 but 이 가리키는 줄들의 목록에 든 과목의 대표 번호 */
const besides = (r, version, sameCourse) => new Set(((version && version.requirements) || []).filter((x) => ((r.sum && r.sum.but) || []).includes(x.id)).flatMap((x) => [...rowKeys(x, sameCourse)]));

/** 인정하는 다른 전공의 과목을 몇 과목 이상 들어야 하는 줄(update238, 아시아언어문명학부 '다른 세부전공 개설 과목 1과목 필수, 2과목까지 인정'). 목록은 없고 센 과목만 보인다 */
function evaluateAccepted(r, row, majors) {
  const got = (majors.rules.get(r.id) || { taken: [] }).taken;
  row.have = { count: got.length, credits: sumCredits(got), codes: got.map((x) => x.code) };
  row.need = { count: r.min_count, credits: null };
  row.taken = got;
  row.all = got.map((x) => ({ code: x.code, name: x.name, credits: x.credits }));
  row.state = got.length >= r.min_count ? "met" : "remaining";
}

export const FOREIGN_DATA = "강의 언어 자료가 없는 조건";
export const FOREIGN_UNKNOWN = "강의 언어를 모르는 과목";

/** 그 학기 그 분반이 외국어(lang '영어'면 영어)로 진행됐나. lecture_lang.json terms: {학기: {번호: '001 002' | '003:중국어'}}(한국어가 아닌 분반만) */
function foreignTaught(lectureLang, c, lang = "any") {
  const t = lectureLang.terms[c.term];
  const secs = t && t[c.code];
  if (!secs) return false;
  const no = String(c.no).padStart(3, "0");
  const hit = String(secs).split(" ").find((s) => s.split(":")[0] === no);
  return Boolean(hit) && (lang !== "영어" || !hit.includes(":"));
}

/**
 * 외국어진행강좌 줄(update135, r.foreign = {min_count | min_credits, major_count | major_credits, lang, exclude}): 들은 분반이 그 학기에
 * 외국어로 진행됐는지(lecture_lang.json, 지난 편람의 강의언어 칸)로 센다. 서울대 개설 과목만(다른 곳에서 들은 과목은 빼고), exclude 이름(대학영어 등)은 뺀다.
 * 분반을 모르는 기록(시트에서 체크한 과목)은 셀 수 없어, 기준에 모자라고 그런 과목이 있으면 확인 필요
 */
function evaluateForeign(r, row, courses, { sameCourse, lectureLang, majors: counted }) {
  const f = r.foreign;
  const need = f.min_credits != null ? { credits: Number(f.min_credits), count: null } : { count: Number(f.min_count), credits: null };
  const majorNeed = f.major_credits != null ? { credits: Number(f.major_credits) } : f.major_count != null ? { count: Number(f.major_count) } : null;
  row.need = need;
  if (!lectureLang || !lectureLang.terms) {
    Object.assign(row, { state: "check", reason: FOREIGN_DATA, have: { count: 0, credits: 0, codes: [] }, taken: [], all: [], progress: null });
    return;
  }
  const skip = (c) => (f.exclude || []).some((w) => String(c.name || "").includes(w));
  const xs = [], unknown = [];
  for (const c of courses) {
    if (c.failed || c.manual || skip(c)) continue;
    if (c.no == null || !c.term) { if (c.checked) unknown.push(c); continue; }
    if (foreignTaught(lectureLang, c, f.lang)) xs.push(c);
  }
  const sum = (list) => list.reduce((t, c) => t + (Number(c.earned) || 0), 0);
  const majors = xs.filter((c) => { const k = c.key || sameCourse(c.code), m = counted(); return m.own.has(k) || m.accepted.has(k); });
  const have = need.credits != null ? sum(xs) : xs.length;
  const want = need.credits != null ? need.credits : need.count;
  const unit = need.credits != null ? "학점" : "과목";
  const majorHave = majorNeed ? (majorNeed.credits != null ? sum(majors) : majors.length) : 0;
  const majorWant = majorNeed ? (majorNeed.credits != null ? majorNeed.credits : majorNeed.count) : 0;
  const majorUnit = majorNeed && majorNeed.credits != null ? "학점" : "과목";
  row.have = { count: xs.length, credits: sum(xs), codes: xs.map((c) => c.code) };
  row.taken = xs.map((c) => ({ code: turnCode(c, c.key || sameCourse(c.code)), name: c.name || c.code, credits: Number(c.earned) || 0, term: c.term ?? null, key: c.key || sameCourse(c.code), checked: false }));
  row.all = row.taken.map((c) => ({ code: c.code, name: c.name, credits: c.credits }));
  row.progress = { have: Math.min(have, want), need: want, unit };
  if (have >= want && majorHave >= majorWant) { row.state = "met"; return; }
  if (unknown.length) {
    Object.assign(row, { state: "check", reason: FOREIGN_UNKNOWN, because: `분반을 모르는 과목 ${unknown.length}개는 외국어로 진행됐는지 알 수 없어요.` });
    return;
  }
  const left = Math.max(0, want - have), majorLeft = Math.max(0, majorWant - majorHave);
  row.state = "remaining";
  // 로드맵이 넣을 과목에서 외국어로 진행하는 분반을 고르는 데 쓴다(update175)
  row.foreignLeft = { left, unit, majorLeft, majorUnit, lang: f.lang || "any", exclude: [...(f.exclude || [])] };
  // 값은 과목 수가 남으면 'N과목 남음'(전공 조건이 같이 남아도), 과목 수는 찼고 전공만 남으면 '전공 N과목 남음'. 같이 남은 전공 조건은
  // 시트 상태 칸 끝에 '· 전공 N과목 포함'(디자인 153판, update137. '· 중급 이상 1과목 포함'과 같은 자리)
  const of = `${want}${unit} 중 ${have}${unit}`;
  if (left > 0) {
    row.short = { unit, left };
    if (majorLeft > 0) row.summaryText = `${of} · ${left}${unit} 남음 · 전공 ${majorLeft}${majorUnit} 포함`;
  } else {
    row.short = { unit: majorUnit, left: majorLeft, text: `전공 ${majorLeft}${majorUnit} 남음` };
    row.summaryText = `${of} · 전공 ${majorLeft}${majorUnit} 남음`;
  }
}

/**
 * 갈래 줄(extra.paths, '(1)·(2)·(3) 중 택 1'): 한 갈래의 과목을 다 들으면 그 갈래를 채운다. 채운 갈래가 min_count 이상이면 met.
 * 아니면 remaining(남은 과목이 가장 적은 갈래로 'N과목 남음'). 대신 들을 수 있는 갈래(alt, update190: 생명과학부 '생명과학을 위한 수학 1·2로 대체 가능')는
 * 다 들으면 똑같이 채우지만, 과목이 적다고 먼저 권하지 않게 그 갈래에만 있는 과목을 들었을 때만 남은 것으로 보인다. row.paths = [{name, value}](시트의 갈래 소제목 값)
 * 갈래끼리 과목을 나눠 쓰면(update190. 화학과 고급화학이 같은 화학실험을 쓴다) 한 과목을 두 갈래에 세지 않고, 이미 채운 갈래의 과목이 드는 갈래는 권하지 않는다.
 * 나눠 쓰는 과목만 들은 갈래도 뒤로 둔다(전에는 화학과 화학실험을 들은 학생에게 '고급화학 1과목 남음'이라 하고, 고급화학까지 들으면 두 가지를 다 채운 것으로 셌다)
 * row.missing 은 아직 고를 수 있는 갈래들의 남은 과목(가까운 갈래부터), row.nearest 는 그 가운데 가장 가까운 갈래(min_count 만큼)의 것이고, 고를 갈래가 남았으면
 * row.choice = true(update190. 전에는 가장 가까운 갈래만 남은 과목으로 보여서 의예과 수학이 '생명과학을 위한 수학 1'을 꼭 들어야 하는 줄처럼 보였다)
 */
function evaluatePaths(r, row, got, sameCourse) {
  const own = new Map((r.courses || []).map((c) => [c.code, c]));
  const paths = r.extra.paths.map((p) => { // keys: 들은 과목, every: 그 갈래에 드는 과목(대체 번호도)
    const list = listOf(p, own) || [], taken = takenIn(list, got, sameCourse), missing = notTaken(list, taken);
    return { p, list, taken, missing, full: list.length > 0 && missing.length === 0, keys: new Set(taken.map((m) => m.key)),
      every: new Set(list.flatMap((c) => [c.code, ...(c.alt_codes || [])].map(sameCourse))) };
  });
  const clash = (a, b) => [...a].some((k) => b.has(k));
  /** 다 들은 갈래 가운데 과목이 겹치지 않게 가장 많이 고른 것 */
  const distinct = (xs) => xs.reduce((best, x, i) => {
    const mine = [x, ...distinct(xs.slice(i + 1).filter((y) => !clash(x.keys, y.keys)))];
    return mine.length > best.length ? mine : best;
  }, []);
  const done = distinct(paths.filter((x) => x.full));
  const all = new Map();
  for (const x of paths) for (const m of x.taken) all.set(m.key, m);
  row.taken = [...all.values()];
  row.all = [];
  row.need = { count: r.min_count, credits: null };
  row.have = { count: row.taken.length, credits: sumCredits(row.taken), codes: row.taken.map((x) => x.code) };
  row.paths = paths.map((x) => ({ name: x.p.name, value: done.includes(x) ? { kind: "met", text: "충족" } : x.full ? { kind: "off", text: "" }
    : { kind: "left", unit: "과목", left: x.missing.length, text: `${x.missing.length}과목 남음` }, codes: x.taken.map((m) => m.code) }));
  const used = new Set(done.flatMap((x) => [...x.keys])), normal = new Set(paths.filter((x) => !x.p.alt).flatMap((x) => [...x.every]));
  const rest = paths.filter((x) => x.list.length && !x.full && (!x.p.alt || x.taken.some((m) => !normal.has(m.key)))), free = rest.filter((x) => !clash(x.every, used));
  const open = free.length ? free : rest;
  /** 들은 과목이 모두 다른 갈래에도 들고 그 갈래에서는 더 들었나 */
  const behind = new Set(open.filter((x) => x.keys.size && open.some((y) => y.keys.size > x.keys.size && inside(x.keys, y.keys))));
  const byNear = (a, b) => Number(behind.has(a)) - Number(behind.has(b)) || a.missing.length - b.missing.length || b.taken.length - a.taken.length;
  const todo = open.slice().sort(byNear), near = todo[0];
  // 센 값(줄 앞 동그라미·시트 상태 칸): 다 들은 갈래, 아니면 남은 과목이 가장 적은 갈래의 과목 수
  const shown = done[0] || near;
  row.progress = shown ? { have: shown.taken.length, need: shown.list.length, unit: "과목" } : null;
  if (done.length >= r.min_count) {
    row.state = "met";
    row.summaryText = done.map((x) => x.p.name).join(" · ");
    return;
  }
  if (!near) {
    Object.assign(row, { state: "check", reason: "여러 갈래·문장형 조건" });
    return;
  }
  row.state = "remaining";
  const want = r.min_count - done.length, nearest = [];
  for (const x of todo) if (nearest.length < want && !nearest.some((y) => clash(x.every, y.every))) nearest.push(x);
  for (const x of todo) if (nearest.length < want && !nearest.includes(x)) nearest.push(x);
  const last = nearest[nearest.length - 1];
  const union = (xs) => [...new Map(xs.flatMap((x) => x.missing).map((c) => [c.code, c])).values()];
  // 아직 고를 수 있는 갈래: 시작한 갈래로 모자란 수가 차면 그 갈래들(똑같이 가까운 것까지), 아니면 모두
  const ways = nearest.every((x) => x.taken.length) ? todo.filter((x) => byNear(x, last) <= 0) : todo;
  Object.assign(row, { missing: union(ways), nearest: union(nearest), choice: ways.length > want });
  if (r.min_count > 1) { // 갈래를 둘 이상 채워야 하면(과학 '이론+실험 중 2과목', update127) 아직 못 채운 갈래 가운데 가까운 것부터 모자란 수만큼 더한다
    const miss = row.nearest;
    row.short = { unit: "과목", left: miss.length };
    row.summaryText = `${nearest.map((x) => x.p.name).join(" · ")} · ${miss.length}과목 남음`;
    const sizes = (xs) => xs.reduce((t, x) => t + x.list.length, 0);
    row.progress = { have: sizes(done) + nearest.reduce((t, x) => t + x.taken.length, 0), need: sizes(done) + sizes(nearest), unit: "과목" };
    return;
  }
  row.short = { unit: "과목", left: near.missing.length };
  row.summaryText = `${near.p.name} · ${near.missing.length}과목 남음`;
}

// ---------------------------------------------------------------- 교과인증과정 트랙(update246)
//
// 첨단융합학부는 졸업 전에 세 트랙 가운데 하나를 채운다: 트랙의 과목으로 10학점 이상, 그 가운데 이름이 정해진 과목(needs: 묶음마다 하나). 자료는 줄의
// extra { track: 1, groups: [{ name, cond, min_credits, courses, needs: [[번호 …] …] }] }(scripts/sti_rules.py).
// 트랙 과목은 교과구분이 일반선택이라 전공이나 교양 학점과 겹쳐 세지 않는다. 제 전공의 심화연구나 교양 학생자율연구처럼 전공이나 교양인 과목은 교과구분변경신청으로 일반선택이 되면
// 트랙에 들고, 그만큼 전공이나 교양 학점이 준다. 앱은 신청했는지 모르니 그 과목은 전공이나 교양으로 두고, 옮기면 트랙 하나가 다 찰 때만 옮긴 것으로 본다(lendTracks. 가장 적게 옮긴다).
// 전에는 세 트랙이 저마다 '확인 필요' 줄이었고, 로드맵은 '따로 확인할 요건'으로만 알렸다

const trackRow = (version, role) => ((version && version.requirements) || []).find((r) => r.extra && r.extra.track && (!(r.applies_to || []).length || r.applies_to.includes(role))) || null;

/** 트랙 하나의 지금 모습. got: 이 트랙에 셀 수 있는 과목(대표 번호 → 과목). lacks: 아직 하나도 안 들은 이름이 정해진 묶음, left: 모자란 학점, seats: 적어도 더 들을 과목 수 */
function trackState(g, got, sameCourse) {
  const taken = takenIn(g.courses, got, sameCourse), credits = sumCredits(taken), left = Math.max(0, g.min_credits - credits);
  const lacks = (g.needs || []).filter((xs) => !taken.some((m) => xs.includes(m.code)));
  return { g, taken, credits, left, lacks, seats: Math.max(lacks.length, Math.ceil(left / RM_SLOT)), met: !left && !lacks.length };
}
const nearTrack = (a, b) => a.seats - b.seats || a.left - b.left;
/** 트랙에 쓸 수 있는 수강한 과목. 다른 교과인증과정에 쓴 과목(cert, update287)은 뺀다: 한 과목은 한 과정에만 쓴다 */
const passedMap = (courses, sameCourse) => new Map(courses.filter((c) => !c.failed && !c.cert).map((c) => [c.key || sameCourse(c.code), c]));

/** 전공이나 교양으로 센 과목: Map(대표 번호 → "major" | "ge"). major: majorCourses 의 답 */
const claimsOf = (courses, major, sameCourse) => new Map(courses.map((c) => [c.key || sameCourse(c.code), c]).flatMap(([k, c]) => (c.cls === "교양" ? [[k, "ge"]]
  : major.some((m) => m.own.has(k) || m.accepted.has(k)) ? [[k, "major"]] : [])));

/** 전공이나 교양에서 트랙으로 옮긴 것으로 볼 과목: Map(대표 번호 → 있던 곳 "major" | "ge"). 옮기지 않고도 찬 트랙이 있거나, 다 옮겨도 차는 트랙이 없으면 비어 있다.
 *  다 들어야 하는 줄의 과목(복수전공의 전공필수 같은 것)은 옮기지 않고, 다른 줄의 목록에 없는 것, 학점이 적은 것부터 옮긴다 */
function lendTracks(courses, picks, major, sameCourse) {
  const moved = new Map(), got = passedMap(courses, sameCourse);
  for (const p of picks) {
    const r = trackRow(p.version, p.role);
    if (!r) continue;
    const claimed = claimsOf(courses, major, sameCourse), free = new Map([...got].filter(([k]) => !claimed.has(k)));
    if (r.extra.groups.some((g) => trackState(g, free, sameCourse).met)) continue;
    const must = new Set(), listed = new Set();
    for (const q of picks) for (const x of (q.version && q.version.requirements) || []) {
      if (generalRow(x) || ((x.applies_to || []).length && !x.applies_to.includes(q.role))) continue;
      for (const k of rowKeys(x, sameCourse)) (x.type === "major_required" || wholeRow(x) ? must : listed).add(k);
    }
    let best = null;
    for (const g of r.extra.groups) {
      const can = takenIn(g.courses, got, sameCourse).filter((m) => claimed.has(m.key) && !must.has(m.key) && !picks.some((q) => wordOf(q, m.key) === true)).slice(0, 10); // 학생이 전공에 넣은 과목도 옮기지 않는다(update286)
      for (let bits = 1; bits < 1 << can.length; bits++) {
        const use = can.filter((_, i) => bits & (1 << i)), cost = [use.filter((m) => listed.has(m.key)).length, sumCredits(use), use.length];
        if (best && (cost.map((v, i) => v - best.cost[i]).find((v) => v) ?? 0) >= 0) continue;
        if (trackState(g, new Map([...free, ...use.map((m) => [m.key, got.get(m.key)])]), sameCourse).met) best = { cost, use };
      }
    }
    for (const m of best ? best.use : []) moved.set(m.key, claimed.get(m.key));
  }
  return moved;
}

/** majorCourses 에 트랙까지 → { courses, major }. 트랙으로 옮긴 과목은 일반선택(cls "일선")이 되고 track 에 있던 곳을 적는다. 전공으로는 세지 않는다(ownCourse, acceptRules) */
function countMajors(courses, picks, { sameCourse = (c) => c, rules = null, lectureLang = null } = {}) {
  // 학생이 전공에 넣은 교양과 교직 과목은 그 전공의 전공선택이다(update286): 넣은 전공에만 들고(ownCourse 와 acceptRules 가 gave 를 보지 않는다) 교양과 교직 학점에서는 빠진다
  const gave = (c) => (c.cls === "교양" || c.cls === "교직") && picks.some((p) => wordOf(p, c.key || sameCourse(c.code)) === true);
  if (courses.some(gave)) courses = courses.map((c) => (gave(c) ? { ...c, cls: "전선", gave: c.cls } : c));
  const how = { sameCourse, rules, lectureLang }, major = majorCourses(courses, picks, how), moved = lendTracks(courses, picks, major, sameCourse);
  if (!moved.size) return { courses, major };
  const all = courses.map((c) => { const from = moved.get(c.key || sameCourse(c.code)); return from ? { ...c, cls: "일선", track: from } : c; });
  return { courses: all, major: majorCourses(all, picks, how) };
}

/** 트랙마다 지금 모습(states)과 가장 가까운 트랙(near. 똑같이 가까운 것들은 tied). got: 수강한 과목, gone: 다른 교과인증과정에 쓴 과목(대표 번호 → 그 과정의 이름, update287) */
function tracksNow(r, courses, claimed, sameCourse) {
  const got = passedMap(courses, sameCourse), free = new Map([...got].filter(([k]) => !claimed.has(k))), gone = new Map(courses.filter((c) => c.cert).map((c) => [c.key, c.cert]));
  const states = r.extra.groups.map((g, at) => {
    const st = trackState(g, free, sameCourse), busy = takenIn(g.courses, got, sameCourse).filter((m) => claimed.has(m.key) && !st.taken.some((x) => x.code === m.code));
    const open = notTaken(g.courses, [...st.taken, ...busy]).filter((c) => !gone.has(sameCourse(c.code))), named = new Set(st.lacks.flat());
    return { ...st, at, busy, wide: sumCredits(busy), open, want: st.seats <= st.lacks.length ? open.filter((c) => named.has(c.code)) : open,
      short: leftOf({ credits: g.min_credits, count: st.lacks.length }, { credits: st.credits, count: 0 }, perCourse(open)) };
  });
  const near = [...states].sort((a, b) => Number(b.met) - Number(a.met) || nearTrack(a, b) || b.wide - a.wide || a.at - b.at)[0];
  return { got, gone, states, near, tied: states.filter((x) => x.met === near.met && !nearTrack(x, near) && x.wide === near.wide) };
}

/**
 * 전공마다 학생이 넣고 뺄 수 있는 과목(update286, 디자인 281판 '학과에서 인정받은 과목을 넣고 빼기'). 인정 목록에 없는 과목을 학과가 인정하기도 하고, 목록에 있는 과목을 인정하지 않기도 한다.
 * courses: 졸업 학점에 넣은 기록(countMajors 앞의 것), picks: withWords 를 거친 과정들, counted: countMajors 의 답
 * 인정 묶음(major 의 rules)의 줄과, 제 학과 과목 가운데 다른 전공에 두었거나(away) 비슷한 과목을 인정해서 뺀 것(twins)과 학생이 넣은 것(major[i].gives)에는 give 를 붙인다. 앱이 넣은 제 학과 과목은 빼지 않는다.
 * 나머지는 과정마다 목록으로 준다: { courses: [{ give, code, name, credits, term, meta, why? }], credits: 넣은 학점 }. 다른 학과의 과목과 직접 넣은 과목, 교양과 교직, 함께 이수하는 전공에 든 것(why "shared") 차례고
 * 저마다 새 학기부터다. 시트에서 체크한 과목, 학점이 없는 과목, 졸업 학점으로도 인정하지 않는 과목, 트랙에 센 과목은 없다
 * give: { on: 지금 이 전공에 들었나, mine?: 앱은 넣지 않는데 학생이 넣었다(까닭 자리에 '직접 체크'), set: 누르면 given 에 넣을 것 {'과정 id|학기|과목 번호': true | false | null(지운다)} }.
 * 두 번 누르면 처음으로 돌아간다: 앱이 스스로 정하는 것과 같아지면 적지 않고 지운다. 겹쳐 인정하지 않는 전공끼리(neverBoth)는 한쪽에 넣으면 다른 쪽에 넣었던 것을 지운다
 */
function handPicks(courses, picks, counted, how) {
  const keyOf = (c) => c.key || how.sameCourse(c.code), holds = (m, k) => m.own.has(k) || m.accepted.has(k), { major } = counted;
  const can = courses.filter((c) => !c.failed && !c.checked && c.earned > 0).sort((a, b) => termOrder(b.term) - termOrder(a.term));
  const byKey = new Map(can.map((c) => [keyOf(c), c])), lent = new Set(counted.courses.filter((c) => c.track).map(keyOf));
  return picks.map((p, i) => {
    const m = major[i], alone = new Map();
    const rivals = (k) => (holds(m, k) ? [] : picks.filter((q) => neverBoth(p, q) && wordOf(q, k) === true)); // 겹쳐 인정하지 않는 전공에 넣은 것: 이 전공에 넣으면 지운다
    /** 이 과목에 학생의 말이 없을 때의 전공 */
    const without = (k) => {
      const said = [p, ...rivals(k)].filter((q) => saidOf(q, k));
      if (!said.length) return m;
      if (!alone.has(k)) alone.set(k, countMajors(courses, picks.map((q) => (said.includes(q) ? { ...q, words: new Map([...q.words].filter(([x]) => x !== k)) } : q)), how).major[i]);
      return alone.get(k);
    };
    const give = (k) => {
      const c = byKey.get(k), on = holds(m, k), auto = holds(without(k), k);
      const olds = [p, ...rivals(k)].flatMap((q) => (saidOf(q, k) || { at: [] }).at);
      return { on, ...(on && !auto ? { mine: true } : {}), set: { ...Object.fromEntries(olds.map((x) => [x, null])), [`${p.program.id}|${termKey(c)}|${c.code}`]: !on === auto ? null : !on } };
    };
    const ruled = new Set();
    for (const r of m.rules.values()) for (const x of [...r.taken, ...r.over]) {
      ruled.add(x.key);
      if (!byKey.has(x.key)) continue;
      x.give = give(x.key);
      if (x.why === null) x.why = ([...without(x.key).rules.values()].flatMap((z) => z.over).find((z) => z.key === x.key) || x).why; // 학생이 뺐어도 앱도 넣지 않을 과목이면 그 까닭
    }
    m.gives = new Map([...m.twins, ...m.away, ...[...(p.words || new Map()).keys()].filter((k) => m.own.has(k) && !m.given.has(k))].filter((k) => byKey.has(k)).map((k) => [k, give(k)]).filter(([, g]) => !g.on || g.mine));
    const rank = (c) => (major.some((o, j) => j !== i && holds(o, keyOf(c))) ? 2 : !c.manual && (c.cls === "교양" || c.cls === "교직") ? 1 : 0);
    const list = can.filter((c) => { const k = keyOf(c); return m.given.has(k) || !(m.own.has(k) || m.twins.has(k) || m.away.has(k) || m.off.has(k) || ruled.has(k) || lent.has(k)); })
      .map((c) => ({ c, at: rank(c) })).sort((a, b) => a.at - b.at)
      .map(({ c, at }) => ({ give: give(keyOf(c)), code: turnCode(c, keyOf(c)), name: c.name || c.code, credits: Number(c.earned) || 0, term: c.term ?? null,
        meta: [c.manual ? "직접 추가" : at !== 0 && (c.cls === "교양" || c.cls === "교직") ? c.cls : c.dept, takenMeta({ credits: Number(c.earned) || 0, term: c.term })].filter(Boolean).join(" · "), ...(at === 2 ? { why: "shared" } : {}) }));
    return { courses: list, credits: list.reduce((n, x) => n + (x.give.on ? x.credits : 0), 0) };
  });
}

/**
 * 트랙 줄: 세 트랙 가운데 하나를 채우면 met, 아니면 가장 가까운 트랙(더 들을 과목 수, 모자란 학점, 전공이나 교양으로 센 트랙 과목이 많은 것)의 남은 양. 똑같이 가까운 트랙이 여럿이면
 * 어느 트랙인지 정하지 않는다(undecided). claimed: 전공이나 교양으로 센 과목(claimsOf)
 * row.groups = [{ name, need, value, codes, courses, cond }](시트의 트랙마다). courses 는 자료의 과목 차례 그대로이고 표시가 붙는다: why 는 트랙에 세지 않은 까닭("major" 전공 학점, "ge" 교양 학점으로 셈, "cert" 다른 교과인증과정에 씀(by 그 과정의 이름)),
 * moved 는 트랙으로 옮긴 것으로 본 과목의 있던 곳
 * row.missing 은 가장 가까운 트랙(들)에서 고를 과목이다. 이름이 정해진 과목만 남았으면 그것만
 */
function evaluateTracks(r, row, courses, claimed, sameCourse) {
  const { got, gone, states, near, tied } = tracksNow(r, courses, claimed, sameCourse);
  const leftText = (x) => `${x.short.unit === "과목" ? "필수 " : ""}${x.short.left}${x.short.unit} 남음`; // 과목으로 남는 것은 이름이 정해진 과목뿐이다. 센 값은 늘 학점이다(라이팅 12/25)
  row.tracks = true;
  row.taken = [...new Map(states.flatMap((x) => x.taken).map((m) => [m.key, m])).values()];
  row.all = [];
  row.have = { count: near.taken.length, credits: near.credits, codes: row.taken.map((m) => m.code) };
  row.need = { count: null, credits: near.g.min_credits };
  row.groups = states.map((x) => {
    const marks = new Map([...x.taken.filter((m) => got.get(m.key).track).map((m) => [m.code, { moved: got.get(m.key).track }]), ...x.busy.map((m) => [m.code, { why: claimed.get(m.key) }]),
      ...x.g.courses.filter((c) => gone.has(sameCourse(c.code))).map((c) => [c.code, { why: "cert", by: gone.get(sameCourse(c.code)) }])]);
    return { name: x.g.name, need: needText(x.g), codes: x.taken.map((m) => m.code), cond: x.g.cond || null,
      value: x.met ? { kind: "met", text: "충족" } : near.met ? { kind: "off", text: "" } : { kind: "left", ...x.short, text: leftText(x) },
      courses: x.g.courses.map((c) => ({ ...c, ...marks.get(c.code) })) };
  });
  row.progress = { have: near.met ? near.credits : Math.min(near.credits, near.g.min_credits), need: near.g.min_credits, unit: "학점" };
  if (near.met) {
    row.state = "met";
    row.summaryText = states.filter((x) => x.met).map((x) => x.g.name).join(", ");
    return;
  }
  row.state = "remaining";
  row.short = { ...near.short, text: leftText(near) };
  row.undecided = tied.length > 1;
  if (!row.undecided) row.summaryText = `${near.g.name} · ${leftText(near)}`;
  else if (near.short.unit === "과목") row.summaryText = leftText(near);
  row.missing = [...new Map(tied.flatMap((x) => x.want).map((c) => [c.code, c])).values()];
  row.choice = row.missing.length > near.seats;
}

// ---------------------------------------------------------------- 다음 학기 추천

const STRENGTH = { need: 0, choose: 1, maybe: 2, cert: 3 };

/** 남은 줄의 과목이 하나하나 다 필요한가(남은 과목을 다 들어야 기준에 닿으면 need, 몇 중 몇이면 choose) */
function rowStrength(r, same = (c) => c) {
  if (r.choice != null) return r.choice ? "choose" : "need"; // 갈래 줄(evaluatePaths): 고를 갈래가 남았나
  // 옛 번호와 새 번호를 같이 적은 줄도 과목은 하나다(update187. 전에는 2024학번까지의 '컴퓨터의 개념 및 실습'이 둘 중 하나로 보여 로드맵에 과목이 아니라 자리로 놓였다)
  const left = [...new Map((r.missing || []).map((m) => [same(m.code), m])).values()];
  if (r.need && r.need.count != null) return r.need.count >= (r.have ? r.have.count : 0) + left.length ? "need" : "choose";
  if (r.need && r.need.credits != null && left.every((m) => m.credits != null)) {
    const sum = left.reduce((x, m) => x + Number(m.credits), 0);
    return r.need.credits >= (r.have ? r.have.credits : 0) + sum ? "need" : "choose";
  }
  return "choose";
}

/**
 * 몇 중 몇 줄에서 더 골라야 하는 과목 수와 학점 { count, credits }(둘 다 찰 때까지 고른다). 갈래 줄은 줄에 적힌 남은 양(row.short)이고,
 * 목록에서 고르는 줄에는 short 가 없어 기준(need)에서 들은 것(have)을 뺀다(update178: 로드맵이 '6과목 중 4과목' 줄에도 한 과목만 넣던 것).
 * 분야로 나뉜 줄(extra.groups)은 분야마다 기준이 있어 groupPicks 가 고른다(update190)
 */
function lackOf(r) {
  if (r.short && r.short.left > 0) return r.short.unit === "학점" ? { count: 0, credits: r.short.left } : { count: r.short.left, credits: 0 };
  const n = r.need || {}, h = r.have || {}, less = (a, b) => (a == null ? 0 : Math.max(0, a - (b || 0)));
  const count = less(n.count, h.count), credits = less(n.credits, h.credits);
  return { count: count || credits ? count : 1, credits };
}

/**
 * 남은 요건을 채우는 다음 학기 과목. picks = [{ program, rows }](화면은 gradView 의 plan), courses = 다음 학기 편람(engine parseCourses).
 * 강도: need(남은 과목을 다 들어야 하는 줄), choose(몇 중 몇 줄의 후보), maybe('확인 필요' 줄이지만 과목 목록이 있는 것), cert(고른 교과인증과정에 보탬이 되는 과목. certs = gradView 의 certs.road, update289.
 *   전공 때문에 다 채울 수 없는 과정과, 먼저 수강할 조건이 남은 묶음의 과목은 빼고).
 * 들은 과목은 줄의 남은 과목에 없으니 저절로 빠진다. 같은 과목이 여러 줄에 걸리면 이유를 모으고 가장 센 강도를 쓴다.
 * 여러 학기 수강하는 과목은 남은 학기가 여럿이어도 다음 학기에 하나다(update244)
 */
export function suggestCourses(picks, courses, { sameCourse = (c) => c, certs = null } = {}) {
  const offered = new Map();
  for (const c of courses || []) offered.set(sameCourse(c.id), c);
  const out = new Map();
  for (const { program, rows, version, role } of picks || []) {
    const sets = similarSets(version, role, sameCourse);
    for (const r of rows || []) {
      let list, strength;
      if (r.state === "remaining") [list, strength] = [r.missing || [], rowStrength(r, sameCourse)];
      else if (r.state === "check" && r.left) [list, strength] = [r.left, "maybe"];
      else continue;
      for (const m of list) {
        const c = offered.get(sameCourse(plainCode(m.code)));
        if (!c) continue;
        const k = sameCourse(c.id);
        const s = out.get(k) || { course: c, strength, reasons: [] };
        if (STRENGTH[strength] < STRENGTH[s.strength]) s.strength = strength;
        const twin = sets.find((x) => x.keys.includes(k)); // 비슷한 과목의 묶음(update267): planTerm 이 한 학기에 함께 담지 않는다
        if (!s.reasons.some((x) => x.program === program.id && x.row === r.id)) s.reasons.push({ program: program.id, row: r.id, name: r.name || r.text, text: r.text, strength, ...(twin ? { twin } : {}) });
        out.set(k, s);
      }
    }
  }
  for (const c of (certs || []).filter((x) => !x.barred)) {
    const now = certAdd(c, c, []), all = c.groups.flatMap((g, at) => g.courses.filter((x) => !c.took.has(x.code)).map((x) => {
      const o = x.keys.map((k) => offered.get(k)).find(Boolean) || null, own = Boolean(o) && (picks || []).some((p) => p.version && ownCourse({ code: o.id, cls: o.cls, dept: o.dept, key: sameCourse(o.id) }, p.program, p.version, sameCourse, p.role));
      return { at, x, o, own, credits: Number(o ? o.credit : x.credits) || RM_SLOT };
    })), sure = all.filter((m) => !m.x.later); // 입학한 뒤 목록에 들어온 과목은 없으면 못 채울 때만
    for (const m of certCan(c, now, sure) ? sure : all) {
      if (!m.o || c.groups[m.at].prior || certSize(certAdd(c, now, [m])) >= certSize(now)) continue;
      const k = sameCourse(m.o.id), s = out.get(k) || { course: m.o, strength: "cert", reasons: [] };
      s.reasons.push({ program: c.id, row: null, name: c.name, text: c.name, strength: "cert" });
      out.set(k, s);
    }
  }
  return [...out.values()].sort((a, b) => STRENGTH[a.strength] - STRENGTH[b.strength] || String(a.course.id).localeCompare(String(b.course.id)));
}

/**
 * 추천 차례(엔진의 추천 점수). order "req"(요건 순, 기본): 강도 → 내 시간표에 들어가는지 → 늘어나는 비용(걷는 분 + 지각, 학교 오는 요일).
 * order "walk"(덜 걷는 순, 디자인 124판): 들어가는지 → 늘어나는 비용 → 강도. 둘 다 '아마 필요'(확인 필요 줄의 과목)는 아래, 졸업 요건이 아닌 교과인증과정의 과목은 맨 아래.
 * fit = engine gapFit(대표 시간표, 추천 과목들) 결과. 없으면 강도만으로.
 */
export function rankSuggestions(suggestions, fit = null, { order = "req" } = {}) {
  const byId = new Map(((fit && fit.fits) || []).map((f) => [f.course.id, f]));
  const late = (x) => ({ maybe: 1, cert: 2 })[x.strength] || 0;
  // 덜 걷는 순(디자인 128판): 걷기 주 +n분 → 등교 +n일 → 강의실 미정 → 줄 없음(engine.fitRank 와 같다)
  const cost = (a, b) => { const x = fitRank(a.fit), y = fitRank(b.fit); return x[0] - y[0] || x[1] - y[1]; };
  return (suggestions || []).map((s) => ({ ...s, fit: byId.get(s.course.id) || null }))
    .sort((a, b) => late(a) - late(b) || (order === "walk"
      ? cost(a, b) || STRENGTH[a.strength] - STRENGTH[b.strength]
      : STRENGTH[a.strength] - STRENGTH[b.strength] || cost(a, b))
      || String(a.course.id).localeCompare(String(b.course.id)));
}

/**
 * 작년 편람으로 짜기(앱 previewExplore, 11/17 사용자 '동선 탐색의 결과화면으로')에 담을 과목. suggestions = suggestCourses 결과, picks = 거기 준 [{ program, rows }].
 * 요건 순(rankSuggestions: need → choose → maybe)으로 보며 담는다:
 *  - 그 과목이 채우는 줄 가운데 아직 남은 줄이 있을 때만(줄의 기준 need 에서 들은 것 have 를 뺀 과목 수·학점을 담을 때마다 줄인다.
 *    기준이 없으면 줄의 남은 양 row.short, 그것도 없으면 목록을 다)
 *  - 학기 학점 상한(cap)을 넘지 않게(exempt: 상한 밖 과목 번호 term_limit.exempt_codes 는 학점을 세지 않는다)
 *  - 담은 과목끼리 시간표가 하나라도 나오게(fits(courses): 앱은 engine.countFeasible. 겹쳐서 안 되는 과목은 건너뛴다)
 *  - 비슷한 과목이라 함께 인정되지 않는 것은 인정하는 수만큼만(reasons 의 twin, update267)
 *  - 교과인증과정에만 보탬이 되는 과목은 담지 않는다(update289)
 * 돌려주는 것: 담을 과목(편람 과목 그대로) 차례대로
 */
export function planTerm(suggestions, picks, { cap = 18, exempt = [], fits = () => true } = {}) {
  const left = new Map(); // 'program|row' → { count, credits }(null 은 그 단위의 기준 없음)
  for (const { program, rows } of picks || []) {
    for (const r of rows || []) {
      const n = r.need || {}, h = r.have || {};
      let a = n.count != null || n.credits != null
        ? { count: n.count != null ? n.count - (h.count || 0) : null, credits: n.credits != null ? n.credits - (h.credits || 0) : null } : null;
      if ((!a || r.tracks) && r.short && r.short.left > 0) a = r.short.unit === "학점" ? { count: null, credits: r.short.left } : { count: r.short.left, credits: null };
      if (r.undecided) a = { count: 0, credits: 0 }; // 어느 트랙을 할지는 학생이 정한다(update246)
      if (a) left.set(`${program.id}|${r.id}`, a);
    }
  }
  const open = (k) => { const a = left.get(k); return !a || (a.count != null && a.count > 0) || (a.credits != null && a.credits > 0); };
  const free = new Set(exempt || []), out = [], twins = new Map(); // twins: 비슷한 과목의 묶음 → 담은 수
  let credits = 0;
  for (const s of rankSuggestions(suggestions)) {
    const c = s.course, cr = Number(c.credit) || 0, counted = free.has(c.id) ? 0 : cr, why = (s.reasons || []).filter((r) => r.strength !== "cert").filter((r) => !r.twin || (twins.get(r.twin) || 0) < r.twin.most);
    const keys = [...new Set(why.map((r) => `${r.program}|${r.row}`))];
    if (!keys.some(open)) continue; // 채우는 줄이 다 찼다
    if (credits + counted > cap || !fits([...out, c])) continue;
    out.push(c);
    credits += counted;
    for (const x of new Set(why.map((r) => r.twin).filter(Boolean))) twins.set(x, (twins.get(x) || 0) + 1);
    for (const k of keys) {
      const a = left.get(k);
      if (!a) continue;
      if (a.count != null) a.count -= 1;
      if (a.credits != null) a.credits -= cr;
    }
  }
  return out;
}

// ---------------------------------------------------------------- 로드맵 (update171)
// 사용자 12/2: '졸업 목표 시기를 정하면 정해진 조건들을 만족하면서 시간이 겹치지 않도록 로드맵을 짜주는'(졸업 요건 탭의 '다음 학기' 자리).
// 남은 요건 줄을 목표 학기까지의 정규 학기에 나눈다. 전공은 과목으로(전선 학점도 그 과정 학과의 전선 과목으로 채움), 교양 영역은 자리로
// (사용자 12/2 '전선은 과목, 교양은 자리'). 열리는 학기와 권장 학년은 수강편람(offers.json, scripts/roadmap_offers.py), 시간 겹침은
// 작년 같은 학기 편람으로 본다(다음 학기 이후 편람은 아직 없다). 기기 안에서만 계산한다(서버 없음).

/** offers.json → 과목 번호 → { grade(편람 학년, 모르면 null), years: { 1: [열린 해…], 2: [...], S: [...], W: [...] }, last(자료 끝 해: 2학기까지 든 해), lastBy(학기마다 끝 해), cls(편람 교과구분) } | null.
 *  S, W 는 여름학기와 겨울학기(update175, 과목 칸의 다섯째와 여섯째 비트. 없으면 빈 목록).
 *  돌려준 함수에 years([첫 해, 끝 해])와 source(출처 글)도 붙는다(roadmapSources) */
export function offerTable(offers) {
  const y0 = offers && offers.years ? Number(offers.years[0]) : 0, last = offers && offers.years ? Number(offers.years[1]) : 0;
  const lastBy = { 1: last, 2: last, S: last, W: last }; // 학기마다 자료가 있는 끝 해(update250): 새 해에는 1학기 편람만 먼저 들어온다. terms 는 차례대로라 마지막 것이 남는다
  for (const t of (offers && offers.terms) || []) if (/^\d{4}-[12SW]$/.test(t)) lastBy[t.slice(5)] = Number(t.slice(0, 4));
  const map = new Map(Object.entries((offers && offers.courses) || {}));
  const memo = new Map();
  const get = (code) => {
    if (memo.has(code)) return memo.get(code);
    const v = map.get(code);
    let out = null;
    if (v) {
      const years = { 1: [], 2: [], S: [], W: [] };
      for (const [h, bits] of [[1, v[1]], [2, v[2]], ["S", v[4]], ["W", v[5]]]) [...String(bits || "")].forEach((b, i) => { if (b === "1") years[h].push(y0 + i); });
      out = { grade: Number(v[0]) || null, years, last, lastBy, cls: v[3] || null };
    }
    memo.set(code, out);
    return out;
  };
  return Object.assign(get, { years: offers && offers.years ? [y0, last] : null, source: (offers && offers.source) || null });
}

const TRACKS_SOURCE = "서울대학교 교과과정(2024학년도 기준) 전공별 교과목(학사)의 이수표준형태"; // tracks.json 에 source 가 없을 때(법무 12/3)

/**
 * tracks.json → [{ source, programs }]. 앞은 교과과정 책자의 이수표준형태(source, programs), 뒤는 책자에 없는 학과의 안내(more: [{ source, programs }],
 * update178. 첨단융합학부). programs 만 넘겨도 된다. more 를 모르는 옛 앱은 앞의 것만 쓴다
 */
function trackLists(tracks) {
  if (!tracks || typeof tracks !== "object") return [];
  const more = tracks.programs ? tracks.more || [] : [];
  return [{ source: tracks.source || TRACKS_SOURCE, programs: tracks.programs || tracks }, ...more]
    .filter((x) => x && x.programs && typeof x.programs === "object" && Object.keys(x.programs).length);
}

/**
 * tracks.json 의 선이수(prereqs: [{ source, programs: { 과정 id: { 뒤 과목: [{ code, kind, … }] } }, links: { 뒤 과목: [...] } }], update178, 187, scripts/roadmap_tracks.py)
 * → Map(뒤 과목 → [{ code, kind, from, any, with, … }]). programs 는 고른 과정(pids)의 것만, links 는 과목에 걸린 조건이라 어느 과정에나 쓴다. 열쇠는 sameCourse 로 맞춘 번호다.
 *  - kind: "required" 필수, "recommended" 권장, "order" 앞 과목을 건너뛰어도 되지만 거꾸로는 못 듣는 짝(제2외국어 초급 → 중급, 어기면 F. 필수 선이수가 아니다)
 *  - from: '2028-1' 이면 그 학기부터 필수. with: 같은 학기에 들어도 된다. any: 이 값이 같은 줄 가운데 하나만 들으면 된다(물리학 2 나 고급물리학 2)
 *  - entry_min, entry_max: 그 학번에만(entryYear 를 모르면 다 쓴다)
 * 같은 짝이 여러 안내에 있으면 센 쪽: 필수 → order → 권장
 */
const LINK_RANK = { required: 0, order: 1, recommended: 2 };
export function trackPrereqs(tracks, pids, sameCourse = (c) => c, entryYear = null) {
  const out = new Map(), year = Number(entryYear) || null;
  ((tracks && tracks.prereqs) || []).forEach(({ links, programs }, n) => {
    for (const table of [links, ...[...new Set(pids || [])].map((pid) => (programs || {})[pid])]) {
      for (const [code, list] of Object.entries(table || {})) {
        const k = sameCourse(code), have = out.get(k) || [];
        for (const x of list) {
          if (year && !inYears(x, year)) continue;
          const p = x.any != null ? { ...x, any: `${n}|${x.any}` } : x; // 묶음 번호는 안내마다 따로다
          const at = have.findIndex((y) => sameCourse(y.code) === sameCourse(p.code));
          if (at < 0) have.push(p); else if (LINK_RANK[p.kind] < LINK_RANK[have[at].kind]) have[at] = p;
        }
        if (have.length) out.set(k, have);
      }
    }
  });
  return out;
}

/**
 * 로드맵 자료 출처 줄(법무 12/3: 로드맵 맨 아래 출처 줄, 정보 화면 자료 출처, data/README 에 둘 다. update172).
 * offers: offers.json 이나 offerTable 결과, tracks: tracks.json(또는 그 programs. 없거나 비면 그 줄 없음).
 * pids: 고른 과정 id 들이면 그 과정이 든 권장 학기 자료만(없으면 다). 권장 학기 자료가 여럿이면 줄도 여럿(update178).
 * 선이수를 옮긴 학과 안내(tracks.prereqs)가 있으면 그 줄도, 권장 학기와 같은 문서면 한 줄로(update178, 라이팅 12/15).
 * 과목에 걸린 조건(id: "rules", update187)은 codes(로드맵에 넣었거나 들은 과목 번호들)를 주면 그 안에 앞뒤 과목이 다 있을 때만. 안 주면(정보 화면) 다
 * → [{ key: "tracks", text: "권장 이수 학기: 서울대학교 교과과정(2024학년도 기준) 전공별 교과목(학사)의 이수표준형태" },
 *    { key: "tracks", text: "권장 이수 학기와 선이수: 서울대학교 화학생물공학부 홈페이지 교과과정 이수체계도(2026)" },
 *    { key: "prereqs", text: "선이수: 서울대학교 농업생명과학대학 학생회 전공로드맵(각 전공 사무실 검토, 2025년 1월)" },
 *    { key: "offers", text: "개설 학기와 권장 학년: 서울대학교 수강편람(2021~2026학년도)" }]
 */
export function roadmapSources(offers, tracks, pids = null, { codes = null, sameCourse = (c) => c } = {}) {
  const out = [], has = codes && new Set([...codes].map(sameCourse));
  const used = (table) => Object.entries(table).some(([b, ps]) => has.has(sameCourse(b)) && ps.some((p) => has.has(sameCourse(p.code))));
  const mine = (t) => {
    const tables = [t.links, ...(pids || []).map((p) => (t.programs || {})[p])].filter(Boolean);
    return !pids || (t.id === "rules" && has ? tables.some(used) : tables.length > 0);
  };
  const pre = new Set(((tracks && tracks.prereqs) || []).filter((t) => t.source && mine(t)).map((t) => t.source));
  for (const t of trackLists(tracks).filter(mine)) {
    const source = t.source || TRACKS_SOURCE;
    out.push({ key: "tracks", text: `권장 이수 학기${pre.delete(source) ? "와 선이수" : ""}: ${source}` });
  }
  for (const source of pre) out.push({ key: "prereqs", text: `선이수: ${source}` });
  if (offers) {
    const ys = Array.isArray(offers.years) ? offers.years : null;
    const src = offers.source || `서울대학교 수강편람${ys ? `(${ys[0]}~${ys[1]}학년도)` : ""}`;
    out.push({ key: "offers", text: `개설 학기와 권장 학년: ${src}` });
  }
  return out;
}

/**
 * 그 해 그 학기(half 1, 2, 계절학기 'S', 'W')에 열릴 것 같은가. 그 학기 자료의 끝 해까지 3해(2026 이면 2024~2026) 안에 그 학기에 열린 적이 있으면 열린다고 본다.
 * 그 3해 안에 해를 걸러 열렸으면(열린 해가 둘 이상이고 사이가 모두 2) 같은 홀짝 해에만(격년).
 * 돌려주는 것: { open, biennial }
 */
const lastYearOf = (offer, half) => (offer.lastBy ? offer.lastBy[half] : offer.last);
const recentYears = (offer, half) => (offer ? (offer.years[half] || []).filter((y) => y >= lastYearOf(offer, half) - 2) : []);
export function offeredIn(offer, year, half) {
  if (!offer) return { open: false, biennial: false };
  const recent = recentYears(offer, half);
  if (!recent.length) return { open: false, biennial: false };
  const gaps = recent.slice(1).map((y, i) => y - recent[i]);
  const biennial = recent.length >= 2 && gaps.every((g) => g === 2);
  return { open: biennial ? (year - recent[recent.length - 1]) % 2 === 0 : true, biennial };
}

/** from 부터 to 까지 정규 학기(둘 다 넣음). to 가 from 보다 앞이면 [] */
export function regularTerms(from, to) {
  const out = [];
  let t = isRegularTerm(from) ? from : nextRegularTerm(from);
  for (let i = 0; t && termOrder(t) <= termOrder(to) && i < 40; i++) {
    out.push(t);
    t = nextRegularTerm(t);
  }
  return out;
}

/** 계절학기(update175): 정규 학기 바로 뒤의 계절학기(1학기 → 여름, 2학기 → 겨울)와 바로 앞의 계절학기 */
const seasonAfter = (t) => `${String(t).slice(0, 4)}-${String(t).endsWith("-1") ? "S" : "W"}`;
const seasonBefore = (t) => (String(t).endsWith("-1") ? `${Number(String(t).slice(0, 4)) - 1}-W` : `${String(t).slice(0, 4)}-S`);

/**
 * 계절학기 수강신청이 아직 안 끝났나(update177, 프론트엔드 12/3 '수강신청이 끝난 2026-W 가 첫 장이 된다'). today = 한국 날짜 'YYYY-MM-DD'.
 * 끝나는 날은 calendar(calendar.json)의 registration.seasonal[학기] = [시작, 끝]. 없으면 그 해 usual_end(여름 05-13, 겨울 11-03: 2026 하계 5/6~5/13,
 * 2025 동계 10/28~11/4, 2026 동계 10/27~11/3 수강신청 안내)
 */
export function seasonOpen(term, today, calendar = null) {
  const m = /^(\d{4})-(S|W)$/.exec(String(term || ""));
  if (!m || !today) return Boolean(m);
  const reg = (calendar && calendar.registration) || {};
  const known = reg.seasonal && reg.seasonal[term];
  const usual = { S: "05-13", W: "11-03", ...(reg.usual_end || {}) };
  const end = Array.isArray(known) && known[1] ? known[1] : `${m[1]}-${usual[m[2]]}`;
  return String(today) <= end;
}

/**
 * 로드맵 학기(update175, 사용자 12/3 '계절학기도 넣어줘야 함'): from 부터 to 까지 정규 학기. seasonal 이면 정규 학기마다 바로 뒤 계절학기를 넣는다(to 바로 뒤도:
 * 졸업하려는 학기에 등록했으면 바로 뒤 계절수업도 그 졸업을 목적으로 들을 수 있다. 8월 졸업은 여름, 2월 졸업은 겨울. 2024 하계 수강편람, 2026 동계 운영 계획).
 * now(지금 학기)를 주면 from 바로 앞 계절학기도 now 뒤면 넣는다(지금이 1학기면 그 여름학기). today(한국 날짜)를 주면 그 계절학기의 수강신청이 끝났으면 빼고(seasonOpen,
 * calendar 는 calendar.json), → ['2027-1', '2027-S', '2027-2', '2027-W', …]
 */
export function roadmapTerms(from, to, { now = null, seasonal = false, today = null, calendar = null } = {}) {
  const regs = regularTerms(from, to);
  if (!seasonal || !regs.length) return regs;
  const out = [];
  const before = seasonBefore(regs[0]);
  if (now && termOrder(before) > termOrder(now) && (!today || seasonOpen(before, today, calendar))) out.push(before);
  for (const t of regs) out.push(t, seasonAfter(t));
  return out;
}

/** 과정의 학년 수와 재학연한 { years, max }(update186, QA 12/15). years: 과정 파일의 years(건축학전공 5, 약학과와 제약학과 6, 예과 2, 치의학과 학사과정 3), 없으면 4.
 *  max: 과정 파일의 max_years(예과 4년, 학칙 제53조①), 없으면 common.json enrollment.years(학사 8년) */
export function roadmapYears(program, common = null) {
  return { years: Number(program && program.years) || 4, max: Number(program && program.max_years) || Number(common && common.enrollment && common.enrollment.years) || 8 };
}

/** 처음 고르는 목표 학기: 그 과정 마지막 학년의 2학기(years 는 roadmapYears 의 years, 처음 값 4학년). 학년(grade, 그 학년인 해 gradeYear. 학과와 학번에 넣은 값)을 알면
 *  그 학년으로, 모르면 학번(입학 연도 + years - 1 의 2학기)으로 센다. 그 학기가 이미 지났으면 첫 학기 */
const yearOf = (y) => (y == null || y === "" || !Number.isFinite(Number(y)) ? null : Number(y));
const gradeYearOf = (grade, gradeYear) => (Number.isInteger(Number(grade)) && Number(grade) >= 1 && yearOf(gradeYear) != null ? [Number(grade), yearOf(gradeYear)] : null);
export function defaultRoadmapTarget(entryYear, from, { grade = null, gradeYear = null, years = 4 } = {}) {
  const gy = gradeYearOf(grade, gradeYear), n = Number(years) || 4;
  const y = gy ? gy[1] + (n - gy[0]) : yearOf(entryYear) != null ? yearOf(entryYear) + n - 1 : null;
  const t = y != null ? `${y}-2` : null;
  return t && termOrder(t) >= termOrder(from) ? t : from;
}

/**
 * 졸업 목표로 고를 수 있는 학기(update175, 사용자 12/3 '졸업 목표는 최대 학년까지로 해줘. 6학년으로 제한하지 말고'): 첫 학기부터 재학연한 마지막 학년의 2학기까지.
 * 재학연한은 학사 8년(years, common.json enrollment.years), 복수전공이나 연합전공이 있으면(extend) 1년 더(학칙 제53조①③). 학년(grade, 그 학년인 해 gradeYear)을
 * 알면 그 학년으로 센다(휴학, 병역으로 쉰 해는 재학연한에 들지 않는다). 모르면 학번으로, 학번도 모르면 첫 학기 해부터. 이미 지났으면 []
 */
export function roadmapTargets(entryYear, from, { grade = null, gradeYear = null, extend = false, years = 8 } = {}) {
  const n = (Number(years) || 8) + (extend ? 1 : 0);
  const gy = gradeYearOf(grade, gradeYear);
  const last = gy ? gy[1] + (n - gy[0]) : (yearOf(entryYear) ?? Number(String(from).slice(0, 4))) + n - 1;
  return regularTerms(from, `${last}-2`);
}

/**
 * 로드맵 학기의 학년(update175): gradeAt { year, grade }(그 해의 학년, 학과와 학번에 넣은 값)가 있으면 그 학년에 해 차이를 더하고(앞으로는 쉬지 않는다고 본다),
 * 없으면 학번으로 센다(nthRegularTerm). 계절학기는 그 해 학년(여름학기는 1학기, 겨울학기는 2학기 차례). → { grade, nth } (모르면 null)
 */
export function roadmapTermGrade(term, { entryYear = null, gradeAt = null } = {}) {
  const m = /^(\d{4})-(1|S|2|W)$/.exec(String(term || ""));
  if (!m) return { grade: null, nth: null };
  const gy = gradeAt ? gradeYearOf(gradeAt.grade, gradeAt.year) : null;
  if (gy) {
    const g = gy[0] + Number(m[1]) - gy[1];
    return g >= 1 ? { grade: g, nth: (g - 1) * 2 + (m[2] === "1" || m[2] === "S" ? 1 : 2) } : { grade: null, nth: null };
  }
  const nth = yearOf(entryYear) != null ? nthRegularTerm(yearOf(entryYear), term) : null;
  return { grade: nth ? Math.ceil(nth / 2) : null, nth };
}

/** 로드맵 학기 이름 '3학년 1학기', '3학년 여름학기'(update175, roadmapTermGrade 의 학년). 학년을 모르면 '2027년 1학기' */
export function roadmapTermName(term, opts = {}) {
  const m = /^(\d{4})-(1|S|2|W)$/.exec(String(term || ""));
  const { grade } = roadmapTermGrade(term, opts);
  return m && grade ? `${grade}학년 ${SEASON_NAME[m[2]]}` : termName(term);
}

// 못 넣은 까닭 글(디자인 179판 ②, 글은 라이팅 검수). clash 는 겹치는 과목 이름을 넣는다
const RM_REASON = {
  not_offered: () => "남은 학기에 열리지 않아요", no_term: () => "남은 학기에 열리지 않아요",
  prereq: () => "선이수 과목을 먼저 수강할 학기가 모자라요", full: () => "학기당 최대 학점까지 다 찼어요", // 라이팅 12/3 '들을' → '수강할', '넣을 자리'는 자리 이름과 겹쳐 읽혀서
  clash: (w) => (w ? `${w} 수업과 시간이 겹쳐요` : "다른 과목과 시간이 겹쳐요"), // '유전학과 시간이 겹쳐요'는 학과 이름으로 읽힌다(라이팅 12/15)
  times: () => "한 학기에 한 번씩 수강할 학기가 모자라요", // 여러 학기 수강하는 과목(update244)
  few: () => "남은 학기에 열리는 과목이 모자라요", shared: () => "다른 요건을 채우고 나면 과목이 모자라요", own: () => "내 전공 과목만으로는 신청할 수 없어요", // 교과인증과정(update289, 라이팅 12/31)
};
/** 로드맵에 다 넣지 못한 교과인증과정 c(certsOf 의 road)를 못 넣은 과목(left)의 꼴로(update289). 이름만으로는 12학점짜리 과목으로 읽혀서 뒤에 '과정'을 붙인다(라이팅 12/31). of: 그 과정의 과목 하나 때문이면 그 과목의 left. 전공 때문에 못 채우는 과정(barred)은 그 글이 까닭이다 */
const certMissed = (c, reason, credits = Math.max(RM_SLOT, c.credits - c.have), of = null) => ({ code: c.id, name: /(과정|트랙)$/.test(c.name) ? c.name : `${c.name} 과정`, credits, cls: "일선", why: [{ program: c.id, row: null, name: c.name }], label: c.name, kind: "cert", cert: true, reason, reasonText: c.barred || (of ? `${of.name}: ${of.reasonText}` : RM_REASON[reason]()), with: of ? of.with : null });

/**
 * 로드맵에 넣을 영어 과목 차례(update172): 줄의 TEPS 구간(row.teps)과 영어 분야 남은 과목 수로.
 * 이미 제대로 들은(수강부적격이 아닌) 가장 높은 단계 다음부터, 처음이면 구간의 첫 단계(영어 요건은 FROM_LEVEL 부터 센다). 기초영어 구간에서 기초영어를 안 들었으면 기초영어 먼저(counted false).
 * 같은 단계 과목이 여럿(대학영어 2 둘, 고급영어 일곱)이면 아직 안 들은 첫 과목(prefer 가 참인 열쇠가 있으면 그 과목. 사용자가 바꾼 것, update228)을 넣고 options 에 고를 수 있는 것.
 * → [{ code, name, credits, level, options, counted, group, below }]. below(첫 과목만): 이미 들은 바로 아래 단계. 구간을 모르거나 영어 분야가 다 찼으면 []
 */
function englishSteps(r, taken, same, prefer = null) {
  const band = r.teps && r.teps.band;
  const egs = (r.groups || []).filter((g) => g.english && g.value && g.value.kind !== "off"), many = (g) => (g.value.kind === "left" ? Number(g.value.left) || 0 : 0);
  const eg = [...egs].sort((a, b) => many(b) - many(a))[0]; // 가장 많이 남은 것(update281): '영어 1과목'에 TEPS 구간의 '영어 2과목'이 덧붙으면 둘
  if (!Number.isInteger(band) || !eg || eg.value.kind !== "left") return [];
  const need = eg.value.unit === "과목" ? Number(eg.value.left) || 0 : 1;
  if (need <= 0) return [];
  const bad = new Set((r.ineligible || []).map((x) => same(x.code)));
  const done = ENGLISH_COURSES.filter(([, a, b]) => [a, b].some((c) => taken.has(same(c)) && !bad.has(same(c))));
  const top = done.length ? Math.max(...done.map(([lv]) => lv)) : -1;
  const out = [], wants = egs.filter((g) => g.value.kind === "left").map((g) => new Set((g.courses || []).map((c) => same(c.code)))), fills = ([, a, b]) => wants.filter((w) => w.has(same(a)) || w.has(same(b))).length; // 과목이 채우는 영어 기준의 수: 수의예과의 높은 구간은 고급영어 가운데 발표를 꼭 들어야 한다(update281)
  const pick = (lv, counted) => {
    const all = ENGLISH_COURSES.filter(([l]) => l === lv);
    const free = all.filter(([, a, b]) => !taken.has(same(a)) && !taken.has(same(b)) && !out.some((x) => x.code === a)), most = Math.max(0, ...free.map(fills)), open = free.filter((x) => fills(x) === most);
    const [l, code, , name] = (prefer && open.find(([, a, b]) => prefer(same(a)) || prefer(same(b)))) || open[0] || all[0];
    out.push({ code, name, credits: l === 0 ? 2 : 3, level: l, options: open.map(([, c]) => c), counted, group: egs[0].name || "영어" });
  };
  if (band === 0 && top < 0) pick(0, false);
  let lv = Math.max(FROM_LEVEL[band], top + 1);
  for (let i = 0; i < need; i++) pick(Math.min(lv++, 3), true);
  if (out.length && top >= 0 && top < out[0].level) out[0].below = done.find(([l]) => l === top).slice(1, 3).find((c) => taken.has(same(c)));
  return out;
}

const RM_SLOT = 3; // 교양 자리, 일반선택 자리 한 칸 학점
const TONGUES = { F21: "영어", F22: "독일어", F23: "러시아어", F24: "스페인어", F25: "중국어", F26: "프랑스어", F27: "한국어", F28: "한문" }, TONGUE_ELSE = "그 밖의 외국어"; // 교양 외국어 번호의 앞자리마다의 말(update281, 디자인 12/27)
const headOf = (code) => { const s = String(code), i = s.indexOf("."); return i < 0 ? `${s}.` : s.slice(0, i + 1); }, HEADS = new WeakMap(); // 과목 번호의 앞자리('F31.'), 편람 → 그 앞자리들
const headsIn = (book) => HEADS.get(book) || HEADS.set(book, new Set(book.map((c) => headOf(c.id)))).get(book); // 편람 하나에 한 번만 모은다(update281)
const RM_CHAIN = 5; // 빠진 과목이 이보다 많으면 과목을 이어 옮겨 보지 않는다(update271): 남은 학기가 모자란 것이라 짜는 시간만 는다
const RM_OVER = 2; // 권장 학기에 놓는 과목은 학기 목표 학점을 이만큼 넘겨도 된다
/** 연습·실험 과목과 그 이론 과목을 묶는 이름: '물리학실험 2', '물리학 2' → '물리학2' */
const theoryOf = (name) => String(name || "").replace(/\s/g, "").replace(/연습|실험/, "");
const LAB_OF = { "F33.108": "F33.106L", "F33.109": "F33.107L", "F34.106": "F34.103L" }; // 제 번호의 실험이 없는 이론: '고급물리학 1,2는 물리학실험 1,2를, 고급화학은 화학실험을 동시 수강'(기초교양 이수규정 2026, update283)
const theoriesOf = (lab) => [lab.slice(0, -1), ...Object.keys(LAB_OF).filter((k) => LAB_OF[k] === lab)]; // 실험이나 연습(번호 끝의 L)과 같이 수강하는 이론
/** 이름 끝 번호: '유기화학 2', '대학 글쓰기 2: 인문학글쓰기' → ['유기화학', 2], ['대학 글쓰기', 2]. 약학대학의 '생약학(핵심)'과 '생약학(심화)', '의약화학 2 (심화)'도 이렇게 이어진다(update254) */
const series = (name) => {
  const t = String(name || "").trim(), step = /^(.*?)\s*\d?\s*\((핵심|심화)\)$/.exec(t), m = step || /^(.*?\S)\s*(\d)(?:\s*:.*)?$/.exec(t);
  return m ? [m[1], step ? (m[2] === "핵심" ? 1 : 2) : Number(m[2])] : null;
};

/**
 * 남은 교양 줄 하나에 둘 자리들의 학점(update186, QA 12/15 '교양 자리를 요건보다 많이 잡아'). 합이 줄에서 모자란 학점과 같게 한다.
 *  - 갈래 줄(paths): 가장 가까운 갈래의 남은 과목 학점 그대로. 이론과 그 연습, 실험은 같은 학기에 들어서 한 자리다(수학 1, 수학연습 1 → 3. update187)
 *  - 과목 수와 학점이 같이 모자라면 과목 수만큼 나눈다(6과목 20학점 → 4, 4, 3, 3, 3, 3). 실험도 과목 수에 들면(이론 셋과 실험 셋으로 6과목 12학점) 학점만일 때처럼(4, 4, 4. update301)
 *  - 학점만이면 목록 첫 과목과 제 실험이나 연습의 학점(목록 없이 영역만 있으면 그 영역의 과목 하나가 주는 가장 많은 학점, seatOf)씩, 끝 자리는 남은 만큼(과학 8학점 → 4, 4, 수학 12학점 → 3 넷, 체육 2학점 → 1, 1). 이론과 실험은 같은 학기에 들어서
 *    한 자리다(update301. 전에는 이론만의 학점으로 나눠 과학 4학점이 3, 1 이고 수학 12학점이 2학점 여섯이라, 실험 몫의 자리가 다른 학기로 갔다). 첫 과목은 아무것도 안 들은 때의 목록에서 본다(per, update232):
 *    남은 목록에서 보면 통계학을 고른 뒤 1학점짜리 통계학실험이 첫 과목이 되어, 과학 16학점 여섯 자리가 13학점 열세 자리로 늘었다(디자인 12/24)
 *  - 과목 수만이면 고를 과목들의 평균 학점. 덧붙은 조건으로 과목이 더 남았으면(영어 1과목 3학점 줄에서 TEPS 로 2과목) 늘어난 과목만큼 학점도 는다
 *  - 영역 수로 남은 줄은 영역마다 한 과목(3학점)은 되게(지성의 열쇠 3영역 → 9)
 * 전에는 목록 첫 과목의 학점을 모든 자리에 써서 과학 16학점이 24학점이 됐다
 */
function geSlotCredits(r, [per, lab]) {
  const left = r.nearest || r.missing || [], opts = left.map((m) => Number(m.credits) || RM_SLOT), need = r.need || {}, have = r.have || {};
  if (r.paths && opts.length) {
    const pairs = new Map();
    left.forEach((m, i) => { const k = theoryOf(m.name) || m.code; pairs.set(k, (pairs.get(k) || 0) + opts[i]); });
    return [...pairs.values()];
  }
  const less = (a, b) => (a == null ? 0 : Math.max(0, a - (b || 0)));
  const credits = less(need.credits, have.credits), unit = r.short ? r.short.unit : null;
  const count = r.short ? (unit === "학점" ? 0 : r.short.left) : less(need.count, have.count);
  if (!count || (lab && credits && need.count && need.credits * 2 <= per * need.count && Math.ceil(credits / per) * 2 >= count)) { // 학점만 남았거나, 실험도 과목 수에 든다
    const out = [];
    for (let c = unit === "학점" ? r.short.left : credits; c > 0; c -= per) out.push(Math.min(per, c));
    return out;
  }
  const avg = need.count && need.credits ? need.credits / need.count : opts.length ? opts.reduce((s, x) => s + x, 0) / opts.length : per;
  const more = need.count != null ? Math.max(0, count - less(need.count, have.count)) : credits ? 0 : count; // 줄의 기준보다 더 남은 과목
  const sum = unit && unit !== "과목" ? Math.max(credits, count * RM_SLOT) : need.credits == null ? Math.round(count * avg)
    : need.count != null && more === count ? Math.max(credits, Math.round(more * avg)) : credits + Math.round(more * avg); // 과목 수는 찼고 빈 영역만 남았으면(학문의 기초 2학점과 컴퓨터 1과목, update281) 그 과목이 학점도 채운다
  const n = Math.max(count, Math.ceil(sum / Math.max(4, ...opts)));
  return Array.from({ length: n }, (_, i) => Math.max(1, Math.floor(sum / n) + (i < sum % n ? 1 : 0))); // 학점은 찼고 과목만 남았어도(물리학 1 과 고급물리학 1 을 다 들은 '과학 12학점') 한 자리는 1학점부터(update281)
}

/** 그 줄에 셀 수 있는 과목(update186): 번호(대체 번호도)와 번호 앞자리, 세지 않는 과목(not_counted, maybe). 조건부와 덧붙은 분야(cond, also)는 빼고. own: 대신 인정될 뿐인 다른 과목(or_codes)도 빼고 */
function rowPool(d, same, own = false) {
  const e = d.extra || {}, sets = [], prefixes = [], put = (c) => sets.push([c.code, ...(c.alt_codes || []).filter((a) => !own || !(c.or_codes || []).includes(a))]);
  const parts = [...(e.groups || []).filter((g) => !g.cond && !g.also && !g.off), ...(e.paths || [])];
  for (const g of parts) { (g.courses || []).forEach(put); (g.codes || []).forEach((code) => put({ code })); prefixes.push(...(g.prefixes || [])); }
  if (!parts.length) (d.courses || []).forEach(put);
  const codes = sets.flat(); // sets: 과목마다의 번호들
  return { sets: [...new Map(sets.map((x) => [same(x[0]), x])).values()], codes: [...new Set(codes)], keys: new Set(codes.map(same)), prefixes: [...new Set(prefixes)],
    off: new Set([...(e.not_counted || []).flatMap((c) => [c.code, ...(c.alt_codes || [])]), ...(e.groups || []).flatMap((g) => g.maybe || []).flatMap((m) => m.codes)].map(same)) }; // maybe: 이제 수강하면 인정되지 않는다(update263)
}
/** 그 과목의 번호들(옛 번호와 새 번호) 가운데 줄의 앞자리에 드는 것. 로드맵은 요즘 번호로 과목을 넣는데 옛 교양 영역의 앞자리는 옛 번호다(생물학 1: F35.104 와 034.027. update236) */
const numberIn = (P, code, same) => (P.prefixes.length ? (same.numbers ? same.numbers(code) : [code, same(code)]).find((c) => P.prefixes.some((p) => String(c).startsWith(p))) : undefined);
const poolHas = (P, code, same) => !P.off.has(same(code)) && (P.keys.has(same(code)) || numberIn(P, code, same) !== undefined);
/** 줄 A 가 줄 B 안의 작은 요건인가: A 의 번호 앞자리가 모두, 과목은 절반 넘게 B 에도 든다(첨단융합학부 2024학번의 '과학 1과목'은 2025년에 새로 생긴 과목만 '학문의 기초 20학점'에 안 든다).
 *  번호가 아니라 과목으로 센다: 한 과목의 새 번호와 옛 번호 가운데 B 의 체계에 맞는 것은 하나라, 번호로 세면 절반을 못 넘는다(자연대 '수학·과학·컴퓨팅 24학점' 안의 수학과 과학, update236) */
const poolInside = (A, B, same) => A.sets.length + A.prefixes.length > 0 && A.prefixes.every((p) => B.prefixes.some((q) => p.startsWith(q)))
  && (!A.sets.length || A.sets.filter((cs) => cs.some((c) => poolHas(B, c, same))).length * 2 > A.sets.length);

/**
 * 분야로 나뉜 교양 줄에서 고를 것 없이 다 들어야 하는 과목들(update190): 저마다 기준이 있는 분야 가운데 남은 과목이 그 기준만큼뿐인 것
 * (대학 글쓰기 1, 건축학과의 수학 1과 공학수학 2). 로드맵이 자리가 아니라 과목으로 넣는다
 */
function forcedOf(r, d, taken, same) {
  const e = d.extra || {};
  if (e.min_groups != null || e.min_areas != null) return [];
  return (r.groups || []).flatMap((G, i) => {
    const g = (e.groups || [])[i];
    if (!g || g.off || g.cond || g.area || (g.prefixes || []).length || (g.codes || []).length || G.value.kind !== "left") return [];
    const left = [...new Map(G.courses.filter((c) => !c.ineligible && !taken.has(same(c.code))).map((c) => [same(c.code), c])).values()];
    return (G.value.unit === "과목" ? left.length : left.reduce((s, c) => s + (Number(c.credits) || RM_SLOT), 0)) <= G.value.left ? left : [];
  });
}

/**
 * 분야로 나뉜 전공 줄(extra.groups)에 더 넣을 과목들(update190): 넣은 것을 다 들으면 줄이 차게 고른다. 차례는 덧붙은 조건(also) → 분야마다 기준(min_groups, min_areas 이면
 * 그 수만큼, 들은 과목이 많은 분야부터) → 한 분야 기준(min_in_one_group) → 다른 분야를 품는 덧붙은 조건 → 줄 기준. list: 안 들은 과목을 고를 차례로 늘어놓은 것.
 * 전에는 분야를 보지 않고 앞에서부터 골라, 넣은 과목을 다 들어도 '트랙 하나에서 14학점' 같은 줄이 안 찼다
 * → { picked: 넣을 과목들, short: 다 들어도 안 차나(고를 과목이 남지 않은 분야가 있다, update288) }
 */
function groupPicks(r, d, list, same) {
  const e = d.extra || {}, got = (r.taken || []).map((x) => ({ code: x.code, credits: Number(x.credits) || 0 })), picked = [];
  const parts = (e.groups || []).filter((g) => !g.cond && !g.off).map((g) => ({ g, pool: rowPool({ extra: { ...e, groups: [{ ...g, also: false }] } }, same) }));
  const normal = parts.filter((G) => !G.g.also), has = (G, x) => poolHas(G.pool, x.code, same), creditsOf = (m) => Number(m.credits) || RM_SLOT;
  const inAny = (Gs) => (x) => Gs.some((G) => has(G, x));
  const minOf = (G) => (G.g.min_count != null || G.g.min_credits != null ? G.g : { min_count: 1 });
  const lack = (Gs, min) => {
    const xs = [...got, ...picked].filter(inAny(Gs));
    return { count: Math.max(0, (min.min_count || 0) - xs.length), credits: Math.max(0, (min.min_credits || 0) - xs.reduce((s, x) => s + x.credits, 0)) };
  };
  const line = [false, true].flatMap((two) => list.filter((m) => (normal.filter((G) => has(G, m)).length > 1) === two)); // 두 분야에 걸린 과목은 어느 쪽인지 몰라 뒤로
  /** 분야들 Gs 의 과목을 min 이 찰 때까지 더한다(over: 기준을 재는 분야들) */
  const fill = (Gs, min, over = Gs) => {
    for (const m of line) {
      const l = lack(over, min);
      if (!l.count && !l.credits) return;
      if (inAny(Gs)(m) && !picked.some((x) => x.m === m)) picked.push({ code: m.code, credits: creditsOf(m), m });
    }
  };
  /** 기준을 목록으로 채울 수 있는 분야 가운데 들은(넣은) 과목이 많은 분야부터 */
  const best = (min) => normal.map((G) => {
    const l = lack([G], min(G)), ms = list.filter((m) => has(G, m) && !picked.some((x) => x.m === m));
    return { G, can: ms.length >= l.count && ms.reduce((s, m) => s + creditsOf(m), 0) >= l.credits, took: [...got, ...picked].filter((x) => has(G, x)).length };
  }).sort((a, b) => Number(b.can) - Number(a.can) || b.took - a.took).map((x) => x.G);
  // 덧붙은 조건이 다른 분야를 통째로 품으면(역사학부의 '제 전공이 아닌 과목군'은 남은 두 과목군) 분야마다 기준을 채운 뒤에 모자란 만큼만 더한다. 먼저 넣으면 같은 몫을 두 번 넣는다(update235)
  const alsos = parts.filter((x) => x.g.also), wraps = (A) => normal.some((G) => G.pool.codes.length > 0 && G.pool.codes.every((c) => poolHas(A.pool, c, same)));
  for (const G of alsos.filter((A) => !wraps(A))) fill([G], minOf(G));
  const groups = e.min_groups ?? e.min_areas ?? null, use = groups == null ? normal : best(minOf).slice(0, groups);
  for (const G of use) if (groups != null || minOf(G) === G.g) fill([G], minOf(G));
  if (e.min_in_one_group != null) { const min = { min_count: e.min_in_one_group }; for (const G of best(() => min).slice(0, 1)) fill([G], min); }
  for (const G of alsos.filter(wraps)) fill([G], minOf(G));
  const whole = { min_count: r.need && r.need.count, min_credits: r.need && r.need.credits }, lacks = (Gs, min) => { const l = lack(Gs, min); return l.count > 0 || l.credits > 0; };
  fill(use, whole, normal);
  fill(normal, whole);
  const short = lacks(normal, whole) || alsos.some((G) => lacks([G], minOf(G))) || use.some((G) => (groups != null || minOf(G) === G.g) && lacks([G], minOf(G)))
    || (e.min_in_one_group != null && normal.every((G) => lacks([G], { min_count: e.min_in_one_group })));
  return { picked: picked.map((x) => x.m), short };
}

/**
 * 로드맵. picks = [{ program, version, role, rows, accepted }](rows = evaluateProgram 결과, accepted = majorCourses 의 rules(update238. 없어도 된다). 첫째가 주전공).
 * opts:
 *  - from, to: 첫 학기와 목표 학기('2027-1', '2028-2'). 정규 학기만
 *  - seasonal: 계절학기도 쓴다(update175, 사용자 12/3 '계절학기도 넣어줘야 함'). 정규 학기에 못 넣는 과목과 자리만 계절학기에(학기당 seasonCap, 기본 9.
 *    common.json seasonal). 학기 목록은 roadmapTerms(목표 학기 바로 뒤 계절학기까지, now 를 주면 첫 학기 바로 앞 계절학기도). 과목도 자리도 없는 계절학기는 돌려주지 않는다
 *  - now: 지금 학기(seasonal 일 때 첫 학기 앞 계절학기를 넣을지), today: 한국 날짜와 calendar(calendar.json): 그 계절학기 수강신청이 끝났으면 넣지 않는다(seasonOpen, update177)
 *  - entryYear: 학번(몇 학년 몇 학기). 없으면 학년을 모른다. gradeAt { year, grade }(그 해의 학년, 학과와 학번에 넣은 값)가 있으면 학년은 그것으로 센다(roadmapTermGrade)
 *  - offers: offerTable(offers.json) 결과
 *  - basis: { 1: 편람 과목(parseCourses), 2: ..., S: ..., W: ... } 작년 같은 학기 편람. 과목 이름, 학점, 교과구분, 전선 후보(1, 2학기만), 시간 겹침에 쓴다
 *  - fits(courses, half): 그 학기 과목들(편람 과목)로 시간표가 하나라도 나오나(engine.feasible. countFeasible 은 시간 제한이 있어 기기가 바쁘면 맞는 과목도 안 맞는다고 할 때가 있다: 짤 때마다 로드맵이 달라진다, update193)
 *  - cap: 학기 최대 학점(기본 18), exempt: 상한 밖 과목 번호(term_limit.exempt_codes)
 *  - earned: 지금까지 얻은 학점(creditSummary total), total: 졸업 학점(없으면 주전공 판 credits.grad, 그것도 없으면 130)
 *  - tracks: tracks.json({ source, programs: { 과정 id: { 과목 번호: ['2-1', '2-2' …] } }, more, prereqs }) 이나 그 programs. 교과과정 이수표준형태와
 *    학과 안내(more, update178)의 권장 학년과 학기(scripts/roadmap_tracks.py). 있으면 편람 학년보다 먼저 쓴다. 선이수(prereqs)도 여기 들어 있다
 *  - prereqs: Map(과목 → [{ code, kind: "required" | "order" | "recommended", from, any, with }]) 선이수. 없으면 tracks 의 것(trackPrereqs). 필수는 앞 과목 다음 학기 뒤에만
 *    넣고(못 넣으면 left 의 'prereq'), 권장과 아직 시행 전인 필수(from 앞 학기)는 되도록 뒤에 넣되 자리가 없으면 어긴다(update178)
 *  - actual: { 학기: 편람 과목 } 이미 나온 그 학기 편람(다음 학기 편람이 나왔을 때). 그 학기는 그 편람에 있는 과목만 열리고 시간도 그 편람으로
 *  - taken: 들은 과목 번호(같은 과목 묶음 기준. 선이수 확인)
 *  - certs: 고른 교과인증과정 가운데 더 수강할 것이 남은 것(gradView 의 certs.road, update289). 안 주면 졸업 요건만 짠다
 *  - sameCourse
 * 선이수(update187, 사용자 12/15 '필수가 훨씬 중요해'):
 *  - 로드맵에 든 과목의 필수 선이수가 로드맵에 없고 듣지도 않았으면 같이 넣는다. 남은 교양 줄에 드는 과목이면 그 줄의 과목으로, 아니면 label 이 '필수 선이수로 넣은 과목'(why 의 row 는 null)
 *  - 교양 자리도 지킨다: 대학 글쓰기 2 의 자리는 대학 글쓰기 1 의 자리나 과목 다음 학기부터, 2학기에만 열리는 과목의 자리는 2학기에
 *  - 이름 번호(유기화학 1 → 2)는 권장이라 자리가 없으면 어긴다. 학년도 열리는 학기도 같은 짝(약학실습 1, 2)과 tracks.json 의 apart 는 잇지 않는다
 * 못 넣은 과목은 막은 과목을 다른 학기로 옮겨 보고, 고른 과목(choice, elective)이면 다른 과목으로 바꿔 다시 짠다(update187)
 * 과목 옮기기(update193, 사용자 12/15 '로드맵에서 과목 꾹 눌러서 옮길 수 있도록', '나. 놓게 하고 경고만 보이기'): opts.moves = { 과목 번호: 학기 }
 *  - 옮기지 않은 로드맵을 먼저 짜고 옮긴 과목만 그 학기로 보낸다. 나머지 과목과 자리는 제자리다. 최대 학점을 넘게 된 학기의 자리만 다른 학기로 가고, 자리가 나면 못 넣었던 과목이 들어온다
 *  - 안 열리는 학기, 선이수 순서가 어긋나는 학기, 시간이 겹치는 학기, 최대 학점을 넘는 학기에도 놓는다. 그 까닭은 막는 데 쓰지 않고 moved 와 moveTo 로 돌려준다(넣은 과목으로 센다)
 *  - 로드맵에 없는 학기(지난 학기, 졸업 목표보다 뒤)로 옮긴 것은 원래 학기에 둔다
 * 과목 바꾸기(update228, 사용자 12/21 '몇 개의 과목을 선택하는 방식의 요건은 로드맵에서 수정이 안되는 것 같더라?'): opts.swaps = { 새 과목: 그 과목이 대신한 과목 | 자리에서 고른 것이면 누른 자리의 학기(update281. 모르면 null) }
 *  - 몇 중 몇 줄은 새 과목을 맨 앞, 옛 과목을 맨 뒤(다시 짤 때 미룬 avoid 보다도 뒤)에 두고 고른다. 목록이 있는 교양 줄은 새 과목을 과목으로 넣고 그만큼 자리를 줄인다(줄이 더 필요한 만큼만).
 *    같은 단계 영어는 새 과목을 그 단계의 과목으로. 다 들어야 하는 줄과 수강한 과목에는 쓰지 않는다
 *  - 바꾸지 않은 로드맵을 먼저 짜고 나머지 과목과 자리는 제자리에 둔다. 새 과목은 옛 과목(교양이면 그 줄의 자리)이 있던 학기에, 제 권장 학기보다 앞이거나 안 되면 보통 차례로 놓는다.
 *    누른 자리의 학기를 알면 그 학기에, 거기 안 되면 가까운 학기에(거리가 같으면 그 줄의 자리가 있는 학기, 그다음 뒤 학기) 놓는다(update281)
 *  - 새 과목을 못 넣으면 그 짝은 없는 것으로 보고 다시 짠다(옛 과목이 보통 차례로 돌아온다. 까닭은 notSwapped). 바꾼 옛 과목은 전공 학점을 채우는 전선으로도 돌아오지 않는다. 새 과목을 이미 수강했으면 옛 과목만 뒤로 미룬다(한 학기가 지나도 로드맵이 그대로이게)
 *  - 이어 바꾼 것(B 를 A 대신, C 를 B 대신)은 C 를 A 대신 넣은 것으로 본다. moves 와 같이 쓴다(바꾼 뒤에 옮긴다)
 *  - 바꾼 뒤에 옛 과목이나 그 줄의 다른 과목을 수강해서 옛 과목이 로드맵에 없으면, 새 과목은 남고 로드맵이 고른 다른 과목이 하나 빠진다(update284). 그 줄이 다 찼으면 새 과목도 넣지 않는다
 *  - 전공 학점을 채운 전선도 바꾼다(update231). 새 과목의 학점이 달라도 그 줄이 고른 나머지 과목은 빼지 않고, 모자라면 하나를 더 넣는다
 * 교양 자리에서 고르기(update281, 디자인 12/27): 목록이 있는 자리뿐 아니라 영역만 적힌 자리(지성의 열쇠 9학점, 3개 영역)와 교양 총 학점을 채울 자리(교양 학점)에서도 고른다. 일반선택 자리는 아니다
 *  - 영역만 적힌 자리에는 고르고 나서도 나머지 자리로 줄이 다 차는 과목만 나온다(useful): 이미 다 채운 영역의 과목은 없고, 권장과목 하나만 남은 자리에는 권장과목만 있다
 *  - 고른 과목은 보탬이 되는 줄 가운데 가장 좁은 줄에 든다. 교양 학점 자리에서 골랐어도 다른 교양 줄을 채우면 그 줄의 자리가 준다
 *  - 갈래가 있는 줄(수학 1 과 그 연습, 또는 고급수학 1 과 그 연습)에서 고르면 같은 갈래의 나머지도 들어온다(along). 그 나머지가 들어갈 학기가 없으면 고른 과목도 못 넣은 것이다
 *  - 먼저 고른 과목이 이긴다. 나중에 고른 과목 때문에 먼저 고른 과목이 자리를 잃으면 나중 것이 notSwapped 에 든다
 * 여러 학기 수강하는 과목(update244): 요건 줄의 칸(6531.2220.n3)마다 과목 하나로 넣고 한 학기에 하나씩 둔다. 권장 칸이 여럿이면 차례대로 하나씩 맞춘다. 남은 학기보다 칸이 많으면 남는 칸은 left 의 "times".
 *  칸끼리는 바뀌어도 같은 과목이라 선이수로 보지 않는다(after, must 와 태그에 없다). 같은 과목이 있는 학기로 옮기면 "clash". 대신 넣을 과목(alts)에는 다음 칸 하나만 나온다
 *  앞 칸까지 수강했거나 권장 칸이 앞 칸의 바로 다음 학기면 권장 칸을 기다리지 않고 다음 정규 학기에 이어 둔다(update248. 한 학기를 쉬었거나 F 를 받으면 다음 학기가 비던 것).
 *  전공 학점을 채우는 전선도 칸마다 고른다: 그 과목이 열리는 남은 정규 학기 수까지이고, 앞 칸보다 뒤 칸을 먼저 고르지 않는다(update248, 선택실기)
 * 전공 학점을 채우는 전선의 차례(update248): 교과교육 과목은 맨 뒤(사범대학은 빼고. TEACHING) → 이수표준형태에 있는 과목 → 그 전공의 번호(shared_majors) → 같은 학과의 다른 전공 → 다른 학과 →
 *  다른 요건 목록에 없는 과목 → 권장 칸이 없는 과목의 둘째 학기부터는 뒤로 → 남은 학기 학년 안의 권장 학년 → 번호
 * 권장 학년보다 두 학년 넘게 이른 학기에는 다른 길이 없을 때만 둔다(tooSoon, update248). 그렇게 놓인 과목이 고른 과목이면 그 과목을 뒤로 미루고 다시 짜 본다. 필수 선이수라서 당긴 과목은 그대로다
 * 확인 필요 줄(update231, QA 12/24): 자료가 부분이나 충돌이어도 무엇을 몇 과목 들을지 적혀 있는 전공 줄은 과목을 넣고, 그런 줄만 부른 과목은 check: true 와 태그 '확인 필요'(unsureRow). 확인되지 않은
 *  전공 학점도 그만큼 전선을 넣는다(update234). 나머지 확인 필요 줄은 notes 로만
 * 채울 과목이 남지 않은 전공 줄(update288): 들을 수 있는 과목은 넣고, 다 들어도 안 차는 줄은 notes 에. 뒤 과목을 먼저 들어 이제 들을 수 없는 과목(kind "order")은 다 들어야 하는 줄이라도 넣지 않는다
 * 교과인증과정(update289): 졸업 요건만으로 가장 나은 로드맵을 먼저 짜고, 고른 과정을 차례대로 하나씩 더해 다시 짠다
 *  - 그 과정을 끝까지 채울 수 있고 졸업 요건 쪽이 조금도 나빠지지 않을 때만 넣는다. 아니면 그 과정의 것은 하나도 넣지 않고 left 에 과정마다 한 줄만 적는다(cert: true, code 는 과정 id, credits 는 더 들을 학점 모두)
 *  - 빠지면 과정을 못 채우는 과목은 과목으로(kind "cert"), 나머지는 과정 이름의 자리로 넣는다. 자리마다 그 학기에 열리고 시간도 맞는 서로 다른 과목이 하나씩 있다(certFit). 입학한 뒤 목록에 들어온 과목은 그것 없이 못 채울 때만 쓴다
 *  - 먼저 수강할 조건(묶음의 prior)이 남은 과목은 조건이 되는 묶음의 과목과 자리를 모두 앞 학기에 두고, 되도록 늦게(목표 학기까지의 마지막 학기나 방학) 둔다. 다른 과목으로 채우는 조건(그린리더십 인턴십)은 알려만 준다(first).
 *    그 전공의 학생만 수강할 수 있는 묶음(only) 때문에 다 채울 수 없는 과정(barred)은 넣지 않는다
 *  - 자리가 없으면 과정의 자리를 졸업 요건의 자리보다 먼저 두고(ahead), 그래도 없으면 그 학기에 있던 졸업 요건의 과목을 다른 정규 학기로 비켜(vacate) 다시 짜 본다
 *  - 일반선택 학점이다. 전공 과목은 겹쳐서 인정하는 만큼만 같이 세고, 학부대학의 과정은 교양 줄의 자리를 같이 쓴다(kind "ge"). 전공이 과목을 고를 때는 과정에도 쓸 과목을 되도록 남겨 둔다(certLean)
 *  - 과정의 자리에서도 과목을 고르고(swaps) 과정의 과목도 옮긴다(moves). 거기에 밀려 과정의 자리가 빠지면 과정의 자리를 먼저 두고(ahead), 그래도 안 되면 자리들을 처음부터 다시 놓아 보고(relay),
 *    그것도 안 되면 그 과정의 자리가 있던 학기에 앉은 고른 과목을 다른 학기로 비켜 본다(shun). 거꾸로 과정 때문에 졸업 요건의 자리가 빠지면 과정이 비킨다(cede, update295)
 *  - ok, short, counts, slotsLeft 는 졸업 요건만 센다
 * 돌려주는 것:
 *  { terms: [{ term, nth, grade, half(1, 2, 계절학기는 'S', 'W'), seasonal(계절학기면 true), courses: [{ code, name, credits, cls, why: [{ program, row, name }], label, tags, kind, only, biennial, timeUnknown, after, must, check(확인 필요 줄 때문에 넣은 과목이면 true) }],
 *              slots: [{ kind: "ge" | "major" | "free", program, row, name, credits, count, options, check(확인되지 않은 전공 학점을 채울 자리면 true, update234) }], credits }],
 *    (kind "free" 인데 options 가 있으면 교과인증과정 트랙 자리다. name 은 그 줄 이름, 학점은 일반선택 학점이다. update246)
 *    (cert 가 true 이면 고른 교과인증과정의 자리다: program 은 과정 id, name 은 과정 이름, kind 는 "free" 나 "ge". 과정의 과목은 courses 에 kind "cert", cert: true, label 은 과정 이름. update289)
 *    left: [{ code, name, credits, why: [...], label, kind, check, reason: "not_offered" | "no_term" | "prereq" | "full" | "clash" | "times", reasonText, with }],
 *    (kind: required 다 들어야 하는 줄, choice 몇 중 몇 줄에서 고름, elective 전공 학점을 채우려 고른 전선. 화면은 elective 를 '전선 n학점'처럼 묶어도 된다)
 *    (cert 가 true 이면 못 넣은 교과인증과정이다. reason 은 "few" 남은 학기에 열리는 과목이 모자람 | "shared" 다른 요건에 과목을 쓰고 나면 모자람 | "own" 내 전공 과목뿐임 | "barred" 다른 전공의 학생만 수강할 수 있는 과목이 있음 | "not_offered" 꼭 들을 과목이 안 열림 | "prereq" 먼저 수강할 조건을 채울 학기가 모자람 | "clash" 다른 과목과 시간이 겹침 | "full" 자리가 없음, 과목 하나가 막았으면 그 과목의 reason 이고 reasonText 가 그 과목 이름으로 시작한다. update289)
 *    slotsLeft: { ge, major, free } 넣지 못한 자리 학점, notes: [{ program, row, name, reason }], target: 학기 목표 학점, counts: { total, placed } (과목 줄 수),
 *    sources: roadmapSources 줄(고른 과정에 이수표준형태가 없으면 편람 줄만),
 *    ok: 목표 학기(와 바로 뒤 계절학기)까지 다 넣었나(넣지 못한 과목도 자리도 없다. update175, 사용자 12/3 '목표까지 졸업 못하면 졸업 못한다는 것도 알려줘야 해'),
 *    short: { courses: 넣지 못한 과목 수, credits: 넣지 못한 과목과 자리 학점 },
 *    moved: [{ code, from: 원래 학기(로드맵이 못 넣던 과목이면 null), to, reason, with, reasons }] 옮긴 과목(원래 학기로 옮긴 것은 빼고. 없으면 빈 배열),
 *    parted: [{ code, with: 짝의 이름, term: 짝이 놓인 학기 }] 같은 학기에 수강해야 하는데 다른 학기에 놓인 교양의 이론과 실험, 연습(둘 다 한 줄씩. 없으면 빈 배열, update297).
 *      계절학기에 이론만 열려서 떨어진 짝과, 안 열리는 학기에 놓인 과목의 줄은 없다(update299),
 *    swapped: [{ code, from }] 실제로 넣은 짝(opts.swaps. 없으면 빈 배열. from 은 이번에 빠진 과목이라 기록된 옛 과목과 다를 수 있고, 돌아올 옛 과목이 없으면 null 이다, update284), notSwapped: [{ code, from, reason, reasonText, with }] 못 넣은 짝과 까닭(left 와 같은 꼴. 그 줄이 이제 필요 없으면 reason 이 null),
 *    courses[].alts, slots[].alts(update228): 그 과목이나 자리(options 가 있는 자리와 모든 교양 자리) 대신 넣을 수 있는 과목 { program, row, group: 분야 이름이나 null, list: [{ code, name, credits, cls, tags, area }], out }.
 *      몇 중 몇 줄에서 고른 과목, 사용자가 교양 자리에서 고른 과목, 같은 단계 과목이 여럿인 영어, 전공 학점을 채운 전선(update231. 한도가 남은 다른 학과의 인정 과목도 accepted: true 로 뒤에 붙는다, update238)에만 있다. 다른 과목이 꼭 먼저 들어야 하는 과목에는 없다. list 는 수강하지 않았고 로드맵에 없고 남은 학기에 열리는 것(분야 줄은 같은 분야만)이고,
 *      차례는 바꾼 것을 빼고 본 고르는 차례다. tags 는 열리는 때와 아직 수강하지 않은 필수 선이수('선이수 OO'). 넣을 것이 없으면 list 가 비어 있다(update281)
 *      out: 교양 자리에서 고른 과목에만 있다. 빼고 나중에 고를 수 있으면 true. list 가 비어도 뺄 수는 있다. 빼도 도로 들어오는 과목(다른 과목이 꼭 먼저 들어야 한다)은 false 이고 list 도 비어 있다(update281)
 *      area: 교양 과목이 드는 영역의 이름(요건 보기의 이름). 자리에서 고른 과목에도 courses[].area 로 있다. 그런 list 는 영역 차례로 모여 있고 영역 안은 가나다(한글 다음에 영문)다. 처음부터 영역이 하나뿐인 자리에는 없다(update281)
 *      here: 사용자가 계절학기에 둔 것(계절학기의 자리, 거기서 고른 과목, 거기로 옮긴 과목)의 list 에만 있다. 그 과목이 그 계절학기에 열리면 true, 아니면 false(update303)
 *      list 와 out 은 읽을 때 알아본다. 교양 학점 자리의 목록은 오백 과목이 넘어서, 화면은 그릴 때 읽지 않고 과목이나 자리를 눌렀을 때 읽는다(update281)
 *    moveTo(과목 번호): 그 과목을 옮길 수 있는 학기 [{ term, seasonal, here: 지금 있는 학기, home: 원래 학기, reason, with, reasons }]. 로드맵이 넣은 과목이 아니면 null(다른 과목을 옮긴 탓에
 *      외국어 진행 강좌가 모자라 새로 넣은 것도. 옮긴 것을 되돌리면 없어질 과목이다) }
 *  reasons: 과목을 그 학기에 두면 생기는 문제 [{ reason, with: 걸리는 과목 이름이나 null }], reason 과 with 는 그 첫째 것(없으면 null). 차례는 not_offered(그 학기에 안 열림) → prereq(필수 선이수가
 *    먼저 안 끝남) → next(이 과목이 필수 선이수인 과목이 먼저 있음) → parted(moveTo 에만. 짝이 따라오지 못해 with 와 다른 학기에 놓인다, update299) → clash(시간 겹침) → full(자리를 뺀 과목만으로 최대 학점을 넘음).
 *    prereq 와 next 는 걸리는 과목마다 하나씩이다. moveTo 는 짝이 따라오는 학기에 둘의 것을 합쳐서 준다(moved 는 과목마다)
 *    권장 선이수와 이름 번호 차례는 문제로 보지 않는다
 *  목표를 늦추면 되는지는 earliestRoadmapTarget
 *  opts.keep(update293): 바꾸거나 옮길 때마다 아무것도 바꾸지 않은 로드맵부터 짜는데, 교과인증과정을 고르면 그게 오래 걸린다. 빈 객체를 하나 넘기면 그 로드맵을 거기에 남기고, 같은 객체를 다시 넘기면 짜지 않고 쓴다.
 *    moves 와 swaps 말고 하나라도 바뀌면(picks, 목표, 최대 학점, 편람, 고른 과정, 날짜) 새 객체를 넘긴다. 돌려주는 것은 넘기지 않았을 때와 같다
 *  after: 로드맵에서 이 과목보다 앞 학기에 있거나 이미 수강한 선이수 과목 번호(권장도. 이미지의 화살표. update178 부터 뒤에 놓인 것은 뺀다). 앞에 있던 것이 과목을 옮겨 같은 학기나 뒤로
 *    간 것은 남긴다(update193: 화면이 어느 선이수와 어긋났는지 짚어 보인다)
 *  must: after 가운데 필수만(update183, 사용자 12/15 '필수 선이수랑 권장 선이수는 꼭!!! 구분해야 함. 필수가 훨씬 중요해'): 안내에 필수로 적힌 것(from 이 있으면
 *    이 과목이 그 학기부터 놓였을 때)과 영어 단계. 번호 차례로만 이은 것(유기화학 1 → 유기화학 2)과 거꾸로만 안 되는 짝(order)은 여기에 없다
 *  label: 채우는 요건 이름(주전공 줄이면 줄 이름만, 다른 과정이면 '과정 이름 줄 이름'), tags: '1학기만', '2학기만'(최근 세 해에 계절학기에도 열렸으면 '1학기와 여름학기만', '2학기와 겨울학기만', '1학기와 계절학기만', update303.
 *    격년이면 '격년 1학기', '격년 2학기', 두 학기 다 격년이면 '격년'. 계절학기에 열려서 거기 놓인 과목에는 없다, update302), '선이수 OO'(로드맵 안의 필수만), 그 뒤에 '시간 미정'(그 학기 시간을 보는 편람에 없는 과목)(디자인 179, 180판, 글은 라이팅 12/3), 맨 끝에 '확인 필요'(update231). options: 같은 단계 영어처럼 고를 수 있는 과목
 *  first: 교과인증과정의 과목에 먼저 수강할 조건이 있고 아직 못 채웠으면 그 글('간호대학 과목 6학점을 먼저 수강해야 해요', update289). 조건이 과목 수이면 tags 에도 '필수 선이수 n과목'. 아니면 이 키가 없다
 *  also: 전공이나 교양 요건 때문에 넣은 과목이 고른 교과인증과정에도 쓰이면 그 과정 { program, name }(update289). 아니면 이 키가 없다
 *  with: clash 일 때 그 학기에 먼저 넣은 과목 가운데 이 과목과 둘만으로도 시간표가 안 나오는 과목 이름(없으면 null)
 */
export function planRoadmap(picks, opts = {}) {
  const { moves = null, swaps = null, certs = null, keep = null, ...plain } = opts, { live, back } = swapPairs(swaps, opts);
  const kept = keep && keep.back === back.join() ? keep : null; // back: 새 과목을 이미 수강한 짝의 옛 과목. 바꾸지 않은 로드맵도 이것을 본다
  picks = kept ? kept.picks : (picks || []).map((p) => ({ ...p, version: perSemester(p.version) }));
  const rest = kept ? kept.rest : { ...plain, ...(back.length ? { back } : {}), memo: new WeakMap() }; // memo: 여러 번 짜는 동안 나눠 쓰는 셈(update281)
  const degree = (xs) => xs.filter((x) => !x.cert), missed = (p) => degree(p.left).length + p.foreignLeft.length; // 교과인증과정에 못 넣은 것(cert)은 졸업과 상관없다(update289)
  const score = (x) => [missed(x.plan), x.early.length, x.plan.short.credits, x.plan.left.length - degree(x.plan.left).length]; // 못 넣은 것 → 권장 학년보다 많이 이르게 놓은 고른 과목(update248) → 못 넣은 학점 → 교과인증과정에 못 넣은 것
  const better = (a, b) => { const [x, y] = [score(a), score(b)], i = x.findIndex((v, k) => v !== y[k]); return i >= 0 && x[i] < y[i]; };
  /** a 가 b 보다 교양이나 전공 자리를 더 못 넣었나(update294). 과정의 학점은 일반선택으로도 세어진다: 목표까지 졸업 요건을 다 못 넣는 로드맵에서는 과정이 교양이나 전공 자리를 밀어내도
   *  못 넣은 일반선택이 그만큼 줄어서 못 넣은 학점의 합(score)은 그대로다 */
  const crowds = (a, b) => ["ge", "major"].some((k) => a.plan.slotsLeft[k] > b.plan.slotsLeft[k]);
  /** 조건 how 로 짠 로드맵 p 에 계절학기에서 채울 수 없는 자리가 갈 데 없이 남았으면(barren, update303) 그 자리를 과목들과 함께 놓아 본다. 그러느라 밀려난 다른 자리가 또 그렇게 되면 그것까지.
   *  더 빠지는 것이 없어도 이론의 자리와 떨어진 실험(solo)이 줄면 나은 로드맵이다. → [나은 로드맵, 그 로드맵을 짠 조건] */
  const inRegular = (p, how) => {
    let got = [p, how], barren = how.barren || [];
    const unseen = (x) => x.barren.filter((k) => !barren.includes(k));
    for (let pass = 0, more = unseen(p); pass < 3 && more.length; pass++) {
      barren = [...barren, ...more];
      const how1 = { ...how, barren }, other = planOnce(picks, { ...rest, ...how1 });
      more = unseen(other);
      if (better(other, got[0]) || (!better(got[0], other) && !crowds(other, got[0]) && other.solo < got[0].solo)) got = [other, how1];
    }
    return got;
  };
  /** 조건 how 로 짜고, 빠진 것이 있으면 몇 가지로 다시 짜 본다 → [가장 나은 로드맵, 그 로드맵을 짠 조건] */
  const search = ({ labAt, stubs, ...how }) => {
    let [best, used] = inRegular(planOnce(picks, { ...rest, ...how }), how), avoid = how.avoid || [];
    const tried = best;
    how = used;
    if (best.withSeat && score(best).some((v) => v > 0)) { // 실험이 이론의 자리까지 차지해서(update301) 빠지는 것이 생겼으면 그 자리는 다른 자리들처럼 나중에 둔다
      const other = planOnce(picks, { ...rest, ...how, apart: true });
      if (better(other, best)) { best = other; used = how = { ...how, apart: true }; }
    }
    // 고른 과목(몇 중 몇 줄, 전선)이 시간이 겹치거나 해서 빠졌으면 다른 과목을 골라 다시 짠다(update187). 몇 번 바꿔도 안 되면 그대로
    for (let i = 0; i < 4; i++) {
      const lost = [...degree(best.plan.left).filter((x) => x.kind !== "required").map((x) => x.code), ...best.early].filter((code) => !avoid.includes(code));
      if (!lost.length) break;
      avoid = [...avoid, ...lost];
      const other = planOnce(picks, { ...rest, ...how, avoid });
      if (!better(other, best)) break;
      best = other;
      used = { ...how, avoid };
    }
    // 권장 선이수 때문에 빠지는 과목이 생기면 권장은 따르지 않는다(update178): 권장 없이 다시 짜서 덜 빠지는 쪽
    if (best.soft && (missed(best.plan) || best.plan.short.credits)) {
      const other = planOnce(picks, { ...rest, ...how, avoid, softPrereqs: false });
      if (better(other, best)) { best = other; used = { ...how, avoid, softPrereqs: false }; }
    }
    // 그래도 시간이 겹치거나 자리가 없어 빠진 과목이 있으면 두 과목까지 차례로 옮겨 본다(update271). 처음부터 그렇게 짜면 위에서 다른 과목을 골라 보는 길이 달라져 오히려 더 빠지는 학생이 있다
    if (best.plan.left.length <= RM_CHAIN && best.plan.left.some((x) => ["clash", "full"].includes(x.reason))) {
      const other = planOnce(picks, { ...rest, ...used, deep: 1 });
      if (better(other, best)) { best = other; used = { ...used, deep: 1 }; }
    }
    if (best !== tried) [best, used] = inRegular(best, used); // 다시 짠 로드맵에 생긴 것도
    // 실험을 지난해에 안 열린 계절학기에는 두지 않느라 빠지는 것이 있으면 거기에도 두어 본다(update303. 시간 미정으로 보인다)
    if (best.labs && score(best).some((v) => v > 0)) {
      const how1 = { ...used, apart: false, anyLab: true }, [other, how2] = inRegular(planOnce(picks, { ...rest, ...how1 }), how1);
      if (better(other, best)) [best, used] = [other, how2];
    }
    // 여기부터는 더 빠지는 것이 없을 때만(update302, QA 1/2)
    const fine = (x) => !better(best, x) && !crowds(x, best) && x.strays.size <= best.strays.size && x.solo <= best.solo && x.unled <= best.unled;
    // 과목으로 넣은 실험과 그 이론을 고를 자리가 다른 학기에 놓였으면(위에서 자리를 나중에 둔 것, update301) 그 자리의 학기에 실험을 놓아 본다
    if (best.strays.size) {
      const at = best.strays, how1 = { ...used, labAt: at }, [other, how2] = inRegular(planOnce(picks, { ...rest, ...how1 }), how1);
      if (fine(other) && other.strays.size < at.size) [best, used] = [other, how2];
    }
    // 앞 과목(공학수학 2)을 고를 자리가 뒤 과목(공학수학 3)과 같은 학기나 그 뒤에 놓였으면 그 자리를 과목들과 함께 놓아 본다
    if (best.unled) {
      const how1 = { ...used, stubs: true }, [other, how2] = inRegular(planOnce(picks, { ...rest, ...how1 }), how1);
      if (fine(other) && other.unled < best.unled) [best, used] = [other, how2];
    }
    return [best, best.certMust ? { ...used, certMust: best.certMust } : used];
  };
  let [best, used] = kept ? kept.found : search({}); // used: 고른 로드맵을 짠 조건
  const alone = kept ? kept.alone : [best, used]; // 교과인증과정 없이 짠 것
  // 고른 교과인증과정(update289)은 졸업 요건을 다 넣은 다음에, 고른 차례대로 하나씩: 과정까지 넣은 로드맵에서 졸업 요건이 덜 들어가거나 그 과정을 다 넣지 못하면 그 과정은 넣지 않고 left 에만 적는다.
  // 자리가 없으면 과정의 자리를 졸업 요건의 자리보다 먼저 두고(ahead: 교양은 계절학기에도 많이 열리는데 과정의 과목은 거의 안 열린다), 그래도 없으면 그 학기의 과목을 비켜(vacate) 다시 짜 본다
  const apart = kept ? kept.apart : [];
  for (const c of kept ? [] : certs || []) {
    if (c.barred) { apart.push(certMissed(c, "barred")); continue; }
    let lost = null;
    for (const more of [{}, ...(used.ahead ? [] : [{ ahead: true }]), ...(used.vacate ? [] : [{ ahead: true, vacate: true }])]) {
      const [run, how] = search({ ...used, ...more, certs: [...(used.certs || []), c] }), was = score(best), left = run.plan.left.filter((x) => x.cert);
      if (run.plan.notes.length <= best.plan.notes.length && !score(run).some((v, i) => v > was[i]) && !crowds(run, best)) { [best, used, lost] = [run, how, null]; break; }
      lost = lost || left.filter((x) => x.why.some((w) => w.program === c.id));
      if (left.length && !left.some((x) => ["full", "prereq", "clash"].includes(x.reason))) break;
    }
    if (!lost) continue;
    const [x] = lost.sort((a, b) => Number(a.code !== c.id) - Number(b.code !== c.id)), line = certMissed(c, x ? x.reason : "full", undefined, x && x.code !== c.id ? x : null); // 과정마다 한 줄. 이 과정은 하나도 안 넣었으니 더 들을 학점 모두다
    apart.push(x && x.code === c.id ? { ...line, reasonText: x.reasonText } : line);
  }
  if (keep && !kept) Object.assign(keep, { back: back.join(), picks, rest, found: [best, used], alone, apart });
  // 바꾼 과목이 있으면 같은 조건으로 다시 짜면서 그 과목만 바꾼다(update228). 못 넣은 짝은 빼고 다시 짠다
  let pairs = live, run = null;
  const failed = [];
  const same = opts.sameCourse || ((c) => c), nameIn = (plan, key) => (plan.terms.flatMap((t) => t.courses).find((c) => same(c.code) === key) || {}).name || null;
  /** 자리에서 고른 과목 key 를 빼고 다시 짜도 도로 들어오나(update281): 다른 과목이 꼭 먼저 들어야 하는 과목 */
  const stays = (key) => (planOnce(picks, { ...rest, ...used, moves, swaps: pairs.filter((x) => x.key !== key), trace: best.trace }) || best).plan.terms.some((t) => t.courses.some((c) => same(c.code) === key)); // 남은 짝도 옮길 것도 없으면 null
  // 외국어 진행 강좌를 채우려고 엔진이 교양 자리에 넣은 과목을 바꿨으면 그 자리에서 고른 것과 같다(update281). 그 과목이 이제 로드맵에 없어도 고른 과목은 남긴다
  const termOf = (plan, key) => (plan.terms.find((t) => t.courses.some((c) => same(c.code) === key)) || {}).term || null;
  const lent = new Map(best.trace.foreign.filter((r) => r.act === "add" && (r.slot || "").startsWith("ge|")).map((r) => [r.key, termOf(best.plan, r.key)]));
  const planned = best.plan.terms.flatMap((t) => t.courses), known = new Set([...planned, ...best.plan.left].map((c) => same(c.code))), ranks = new Map([...best.trace.home.keys()].map((k, i) => [k, i]));
  /** 옛 과목이 이제 로드맵에 없으면(그 과목이나 그 줄의 다른 과목을 수강했다) 바꾼 과목 x 는 로드맵이 고른 다른 과목을 대신한다(update284, 라이팅 12/28 '사용자가 직접 고른 것이 먼저'): x 로 바꿀 수 있는 것 가운데
   *  옛 과목이 있던 줄의 것부터, 맨 나중에 고른 것. 없으면(그 줄이 다 찼다) null. was: 기록된 옛 과목 */
  const turned = (x) => {
    const could = planned.filter((c) => c.alts && ranks.has(same(c.code)) && !pairs.some((y) => y.key === same(c.code) || y.fromKey === same(c.code)) && c.alts.list.some((m) => same(m.code) === x.key));
    const had = ({ program, row }) => picks.some((p) => p.program.id === program && p.version.requirements.some((d) => d.id === row && rowKeys(d, same).has(x.fromKey))), home = could.filter((c) => had(c.alts));
    const [c] = (home.length ? home : could).sort((a, b) => ranks.get(same(b.code)) - ranks.get(same(a.code)));
    return c ? { ...x, was: x.from, from: c.code, fromKey: same(c.code), olds: [...x.olds, same(c.code)] } : null;
  };
  const turn = (x, y) => { pairs = pairs.map((z) => (z === x ? y : z)); };
  /** plan 에서 학기 at 들에 앉은 고른 과목 하나를 다른 학기로 비키게 한(shun) 짝들(update289). 나중에 고른 것부터 */
  const aside = (xs, plan, at) => xs.map((y) => [y, termOf(plan, y.key)]).filter(([, t]) => at.includes(t)).reverse().map(([y, shun]) => xs.map((z) => (z === y ? { ...y, shun } : z)));
  /** 짝 xs 로 짠다 → { pairs, run }. 넣은 교과인증과정이 있으면(update289) 고른 과목이 누른 학기에 못 앉을 때 거기 먼저 앉은 고른 과목을 비켜 본다: 아래 roomy 가 비켜 둔 로드맵에서 그 자리를 눌렀을 수 있다.
   *  앞에서 비킨 것(shun)은 되돌리고 시작한다: 그때 있던 과목을 뺐으면 비킬 까닭도 없다.
   *  거절되는 것이 있으면 둘을 더 해 본다. 바꾼 과목의 옛 과목이 제 차례까지 자리를 지키고 있었으면(ghosts, update302) 처음부터 비워서(emptied), 실험을 둘 계절학기를 좁혔으면(labs, update303) 넓혀서(anyLab) */
  const fit = (given) => {
    const xs = given.map(({ shun, emptied, anyLab, ...x }) => x), go = (swaps) => ({ pairs: swaps, run: planOnce(picks, { ...rest, ...used, moves, swaps, trace: best.trace, stays }) }), all = [go(xs)], few = (x) => x.run.dropped.length;
    for (const more of [...(xs.slice(1).some((x) => x.fromKey) ? [{ emptied: true }] : []), ...(all[0].run.labs ? [{ anyLab: true }] : [])]) if (few(all[0])) {
      const other = go(xs.map((x) => ({ ...x, ...more })));
      if (few(other) < few(all[0])) all[0] = other;
    }
    const held = used.certs ? all[0].run.dropped.filter((x) => ["full", "clash"].includes(x.reason)).map((x) => x.pair.near).filter(Boolean) : [];
    for (const swaps of aside(all[0].pairs, all[0].run.plan, held)) if (few(all.at(-1))) all.push(go(swaps));
    return all.reduce((a, b) => (few(b) < few(a) ? b : a));
  };
  for (const x of live) {
    if (!x.fromKey || (known.has(x.fromKey) && !lent.has(x.fromKey))) continue;
    if (lent.has(x.fromKey)) turn(x, { ...x, fromKey: null, near: lent.get(x.fromKey) });
    else turn(x, turned(x) || ((opts.taken || []).some((k) => same(k) === x.fromKey) ? x : { ...x, was: x.from, from: null, fromKey: null, near: null })); // 돌아올 옛 과목이 없으니 자리에서 고른 것과 같다
  }
  while (pairs.length) {
    if (!run) ({ pairs, run } = fit(pairs));
    if (!run.dropped.length) break;
    // 옛 과목이 로드맵에 있지만 이제 다른 줄이 골랐다(update284). 다 들어야 하는 과목이 됐으면 바꿀 것이 없다
    const again = run.dropped.filter(({ pair: x, reason }) => !reason && x.fromKey && !x.was && planned.some((c) => c.alts && same(c.code) === x.fromKey)).map(({ pair: x }) => [x, turned(x)]).find(([, y]) => y);
    if (again) { turn(...again); run = null; continue; }
    // 자리에서 고른 과목은 먼저 고른 것이 이긴다(update281): 나중에 고른 과목 때문에 먼저 고른 것이 자리를 잃었으면 나중 것을 못 넣은 것으로 한다
    const last = pairs.filter((x) => !x.fromKey).pop(), out = run.dropped.some((x) => x.pair === last) ? null : run.dropped.find((x) => !x.pair.fromKey && ["full", "clash"].includes(x.reason));
    const less = out ? fit(pairs.filter((x) => x !== last)) : null;
    if (less && less.run.dropped.length < run.dropped.length) {
      const w = out.reason === "clash" ? nameIn(less.run.plan, out.pair.key) : null;
      failed.push({ pair: last, reason: out.reason, reasonText: RM_REASON[out.reason](w), with: w });
      ({ pairs, run } = less);
      continue;
    }
    failed.push(...run.dropped);
    pairs = pairs.filter((x) => !run.dropped.some((y) => y.pair === x));
    run = null;
  }
  const done = (p, out = []) => ({ ...p, left: [...p.left, ...apart, ...out.map((c) => certMissed(c, "full"))], notSwapped: failed.map(({ pair, ...x }) => ({ code: pair.code, from: pair.was ?? pair.from, ...x })) });
  // 바꾸고 나서 다른 고른 과목이 빠졌으면 그 과목도 다른 것으로(위와 같은 방법)
  const lostAt = new Set(best.plan.left.map((x) => x.code));
  const mend = (x, swaps, off = used.avoid || []) => {
    for (let i = 0; i < 3; i++) {
      const lost = degree(x.plan.left).filter((y) => y.kind !== "required" && !lostAt.has(y.code) && !off.includes(y.code)).map((y) => y.code);
      if (!lost.length) break;
      const next = [...off, ...lost], other = planOnce(picks, { ...rest, ...used, avoid: next, moves, swaps, trace: best.trace, stays });
      if (other.dropped.length || !better(other, x)) break;
      [x, off] = [other, next];
    }
    return { run: x, off, swaps };
  };
  let mended = run && mend(run, pairs);
  // 옛 과목이 자리를 지켜서(ghosts) 빠지는 것이 있을 때도 처음부터 비운 것과 견주어 덜 빠지는 쪽으로 한다
  if (mended && score(mended.run).some((v) => v > 0) && pairs.slice(1).some((x) => x.fromKey && !x.emptied)) {
    const swaps = pairs.map((x) => ({ ...x, emptied: true })), x = planOnce(picks, { ...rest, ...used, moves, swaps, trace: best.trace, stays });
    const was = mended.run, other = x.dropped.length ? mended : mend(x, swaps);
    if (!better(was, other.run) && !crowds(other.run, was) && (better(other.run, was) || crowds(was, other.run))) mended = other;
  }
  /** 고르거나 옮긴 과목에 밀려 교양이나 전공 자리가 빠졌으면(update295) 과목이 아닌 자리들을 제자리에 두지 않고 다시 놓아 본다(relay). 교양과 전공을 더한 학점이 덜 빠지면(update301. 전에는 두 쪽 다 늘지 않아야 했다) 그것을, 아니면 x 를 돌려준다.
   *  x: 짠 로드맵, how: 그 조건, [was, by]: 바꾸기 전의 로드맵과 그것을 짠 조건 */
  const respread = (x, how, [was, by] = [best, used]) => {
    if (!crowds(x, was)) return x;
    const y = planOnce(picks, { ...rest, ...by, ...how, moves, trace: was.trace, relay: true });
    const less = (r) => r.plan.slotsLeft.ge + r.plan.slotsLeft.major;
    return less(y) < less(x) && !score(y).some((v, i) => v > score(x)[i]) ? y : x;
  };
  /** 고르거나 옮긴 다음에 교과인증과정 때문에 교양이나 전공 자리가 더 빠졌으면(update295, 과정 없이 똑같이 바꾼 로드맵과 견준다) 과정이 비킨다: 자리들을 졸업 요건의 것부터 다시 놓고(relay),
   *  그래도 안 되면 과정 하나를(나중에 고른 것부터), 마지막에는 다 뺀다. 고르거나 옮긴 과목이 빠지면 그렇게 하지 않는다. 비킬 것이 없으면 null. x: 짠 로드맵, how: 그 조건 */
  const cede = (x, how) => {
    const all = used.certs;
    if (!all || !crowds(x, best)) return null;
    const plain = respread(planOnce(picks, { ...rest, ...alone[1], ...how, moves, trace: alone[0].trace }) || alone[0], how, alone); // 옮긴 것이 과정의 과목뿐이면 planOnce 가 null
    for (const certs of crowds(x, plain) ? [all, ...(all.length > 1 ? all.map((c) => all.filter((y) => y !== c)).reverse() : []), []] : []) {
      const y = planOnce(picks, { ...rest, ...used, ...how, moves, trace: best.trace, certs, ahead: false, relay: true });
      if (y && !(y.dropped || []).length && y.plan.moved.length === x.plan.moved.length && !y.plan.left.some((z) => z.cert) && !crowds(y, plain)) return done(y.plan, all.filter((c) => !certs.includes(c)));
    }
    return null;
  };
  /** 고르거나 옮긴 과목에 밀려 교과인증과정의 자리가 빠졌으면(update289) 다시 짜 본다: 그 자리를 졸업 요건의 자리보다 먼저, 그래도 없으면 과목이 아닌 자리들을 제자리에 두지 않고 다시 놓는다(relay),
   *  그래도 없으면 고른 과목 하나를 그 과정의 자리가 있던 학기에서 비킨다(aside). x: 짠 로드맵, how: 그 조건 */
  const roomy = (x, how) => {
    const freed = cede(x, how);
    if (freed) return freed;
    x = respread(x, how);
    const lost = new Set(x.plan.left.filter((y) => y.cert && ["full", "prereq", "clash"].includes(y.reason)).flatMap((y) => y.why.map((w) => w.program)));
    const stood = best.plan.terms.filter((t) => t.slots.some((s) => s.cert && lost.has(s.program))).map((t) => t.term), tries = [...(used.ahead ? [] : [{ ahead: true }]), { ahead: true, relay: true }];
    for (const more of lost.size ? [...tries, ...aside(how.swaps || [], x.plan, stood).flatMap((swaps) => [{ ahead: true, swaps }, { ahead: true, relay: true, swaps }])] : []) {
      const other = planOnce(picks, { ...rest, ...used, ...how, moves, trace: best.trace, ...more });
      if (other && !(other.dropped || []).length && better(other, x) && !crowds(other, x)) return done(other.plan);
    }
    return done(x.plan);
  };
  if (mended) return roomy(mended.run, { avoid: mended.off, swaps: mended.swaps, stays });
  // 옮긴 과목이 있으면 같은 조건으로 다시 짜면서 그 과목만 옮긴다(update193)
  const again = moves && Object.keys(moves).length ? planOnce(picks, { ...rest, ...used, moves, trace: best.trace }) : null;
  return again ? roomy(again, {}) : done(best.plan);
}

/** opts.swaps 를 짝으로(update228) → { live: [{ code, key, from: 옛 과목 번호나 null, fromKey, olds: 뒤로 미룰 열쇠, near: 누른 자리의 학기나 null(update281) }] 새 과목을 아직 수강하지 않은 짝, back: 새 과목을 수강한 짝의 옛 과목 열쇠 }.
 *  이어 바꾼 것(B 를 A 대신, C 를 B 대신)은 맨 끝 과목이 맨 처음 과목을 대신한 것 하나로 본다. 적힌 차례를 본다(update283): B 를 C 로 바꾼 다음에 다른 자리에서 B 를 고른 것이면 둘 다 넣는다 */
function swapPairs(swaps, opts) {
  const same = opts.sameCourse || ((c) => c), taken = new Set([...(opts.taken || [])].map(same));
  const all = Object.entries(swaps || {}).map(([code, v]) => ({ code, key: same(code), ...(/^\d{4}-[12SW]$/.test(v || "") ? { from: null, near: v } : { from: v || null, near: null }) })).filter((x) => !x.from || same(x.from) !== x.key);
  const at = new Map(all.map((x, n) => [x.key, { ...x, n }])), live = [], back = [];
  const before = (x) => { const y = x.from && at.get(same(x.from)); return y && y.n < at.get(x.key).n ? y : null; }; // x 가 대신한 과목도 앞에서 고르거나 바꾼 것이면 그 기록
  const replaced = new Set(all.map(before).filter(Boolean).map((y) => y.key));
  for (const x of all) {
    if (replaced.has(x.key)) continue; // 또 바뀐 과목
    const olds = [];
    let y = x, { from, near } = x;
    while (from && !olds.includes(same(from))) { olds.push(same(from)); y = before(y); if (!y) break; ({ from, near } = y); }
    if (from && same(from) === x.key) continue; // 제자리로 돌아왔다
    if (taken.has(x.key)) back.push(...olds); else live.push({ code: x.code, key: x.key, from, fromKey: from ? same(from) : null, olds, near });
  }
  return { live, back };
}

const TEACHING = /교육론$|교재 ?연구|논리 및 논술$/; // 교과교육 과목의 이름(update248)
const RM_GUESTS = 80; // 다른 학과의 인정 과목을 바꾸기 목록에 모두 내놓는 수(update238)
const PLAN_UNSURE = new Set(["부분", "충돌"]);
/** 로드맵이 과목을 넣는 '확인 필요' 줄이면 남은 줄의 꼴로, 아니면 null(update231, QA 12/24: 경제학부 로드맵에 미시경제이론 같은 전공필수 다섯이 하나도 없었다).
 *  자료가 부분(학번 적용이나 세부가 남음)이거나 충돌(공식 자료끼리 다름)이어도 무엇을 몇 과목이나 몇 학점 들을지는 적혀 있는 전공 줄이다. 넣은 과목에는 '확인 필요'를 단다(tags).
 *  필수인지부터 모르는 줄(미확인), 교양과 기타 조건, 문장형 조건이 붙은 줄, 목록을 다 들어도 기준에 안 닿는 줄, 이미 기준만큼 들은 줄은 전처럼 알림(notes)으로만.
 *  확인되지 않은 전공 학점 줄(unsureTotal, update234)은 아직 모자란 학점만큼 전선을 고르게 한다.
 *  조건에 따라 듣지 않아도 되는 과목(spare)만 남은 줄은 그 과목을 넣는다(update244): 대부분의 학생에게는 필수다.
 *  합친 과목이 이 학번에도 인정되는지 모르는 줄(update254)은 인정되어도 남는 만큼 넣는다 */
function unsureRow(r, d) {
  if (r.reason === MERGED_COURSE) return r.open ? { ...r, state: "remaining", missing: r.left } : null;
  if (unsureTotal(d)) return r.reason === `자료 ${d.status}` && r.leftAll > 0 ? { ...r, state: "remaining" } : null;
  if (d.spare && r.reason === COND) return { ...r, state: "remaining", missing: r.left || [] };
  const n = r.need || {}, h = r.have || {}, left = r.left || [], more = left.reduce((s, m) => s + (Number(m.credits) || RM_SLOT), 0);
  if (!PLAN_UNSURE.has(d.status) || r.reason !== `자료 ${d.status}` || !left.length || ["ge", "other", "rule"].includes(r.type)) return null;
  if (d.sum || d.foreign || d.extra) return null;
  if (n.count == null && n.credits == null) return null;
  const count = (n.count ?? 0) - (h.count || 0), credits = (n.credits ?? 0) - (h.credits || 0);
  return (count > 0 || credits > 0) && count <= left.length && credits <= more ? { ...r, state: "remaining", missing: left } : null;
}

/** 로드맵을 한 번 짠다 → { plan: planRoadmap 이 돌려주는 것, soft: 권장 선이수로 이어진 과목이 있나, trace, dropped: 못 넣은 짝(opts.swaps)과 까닭 [{ pair, reason, reasonText, with }] }. opts.avoid(고를 때 뒤로 미룰 과목)와 softPrereqs(false 면 권장을 안 본다)는 다시 짤 때만 쓴다.
 *  certMust: 교과인증과정에서 자리로 두면 고를 것이 없어서 과목으로 넣은 것 [[과정 id, 과목 열쇠] …](update289). 다시 짤 때 opts.certMust 로 넘긴다
 *  trace(update193): { slotAt: 자리 열쇠 → { at: 학기 차례, fine: 먼저 들을 과목의 차례에 맞나 }, foreign: 외국어 진행 강좌를 채운 차례 [{ act, … }], seats: 학기마다 놓은 과목 열쇠, left: 못 넣은 과목 열쇠, unlaid: 못 둔 자리 학점(update228) }.
 *  과목을 옮기거나 바꿔 다시 짤 때(opts.moves, opts.swaps 와 옮기지 않은 로드맵의 opts.trace) 자리와 그 과목들을 제자리에 두려고 쓴다. opts.swaps 는 swapPairs 의 live(shun 이 있으면 새 과목을 두지 않을 학기, update289), opts.back 은 그 back. moves 에 옮길 것이 없으면 null 을 돌려준다 */
function planOnce(picks, opts) {
  const same = atEntry(opts.sameCourse, (picks || []).map((p) => p.version && p.version.ge_year).find(Boolean) || opts.entryYear);
  const offerOf = Object.assign((code) => (opts.offers ? opts.offers(plainCode(code)) : null), { years: opts.offers && opts.offers.years });
  const cap = Number(opts.cap) || 18;
  const free = new Set(opts.exempt || []);
  const prereqs = opts.prereqs || trackPrereqs(opts.tracks, (picks || []).map((p) => p.program && p.program.id), same, opts.entryYear);
  const taken = new Set([...(opts.taken || [])].map(same));
  const preOf = (code) => (nthOf(code) > 1 ? [] : (prereqs.get(code) || prereqs.get(same(code)) || []).filter((p) => same(p.code) !== same(code))); // 둘째 학기부터는 첫 학기의 선이수로 됐다(update244)
  /** 앞 과목 줄들 → 묶음들: any 가 같은 줄은 그 가운데 하나만 들으면 되는 한 묶음, 나머지는 하나씩(update187) */
  const linkGroups = (pre) => {
    const out = new Map();
    pre.forEach((p, i) => { const k = p.any != null ? `any ${p.any}` : i; out.set(k, [...(out.get(k) || []), p]); });
    return [...out.values()];
  };
  // 뒤 과목을 이미 들어서 이제 들으면 F 가 되는 과목(order: 중급중국어 1 을 들었으면 초급중국어 1, 2)은 고를 과목에서 뺀다(update187)
  const barred = new Set([...prereqs].filter(([code]) => taken.has(same(code))).flatMap(([, ps]) => ps.filter((p) => p.kind === "order").map((p) => same(p.code))).filter((k) => !taken.has(k)));
  const avoid = new Set((opts.avoid || []).map(same)); // 앞서 짰을 때 못 넣은 고른 과목: 다른 것부터 고른다(update187)
  // 비슷한 과목(similarSets, update267): 과정 pid 에서 비슷한 과목을 벌써 인정하는 만큼 수강했거나 넣어서(has) 이 과목은 들어도 인정되지 않나. out: 빼고 볼 과목(그 과목 대신 넣을 때)
  const twinSets = new Map((picks || []).map((p) => [p.program.id, similarSets(p.version, p.role, same)])), chosen = (k) => taken.has(k) || items.has(k);
  const crowded = (pid, code, out = null, has = chosen) => (twinSets.get(pid) || []).some(({ keys, most }) => keys.includes(same(code)) && keys.filter((k) => k !== same(code) && k !== out && has(k)).length >= most);
  // 넣으면 벌써 인정한 다른 학과 과목이 인정에서 빠지는 과목(accept 의 twins, update267): '과정|과목' → 빠지는 과목들. 컴퓨터공학부의 논리설계를 수강한 전기·정보공학부 학생이 논리설계 및 실험을 들으면 논리설계는 빠진다
  const rivals = new Map(), ousts = (pid, code) => rivals.has(`${pid}|${same(code)}`);
  for (const p of picks || []) for (const a of acceptRules(p.version, p.role, same)) for (const x of ((p.accepted && p.accepted.get(a.id)) || { taken: [] }).taken.filter((y) => !y.word)) // word: 학생이 넣어서 빠지지 않는다(update286)
    for (const y of a.twins.get(plainCode(x.key)) || []) rivals.set(`${p.program.id}|${y}`, [...(rivals.get(`${p.program.id}|${y}`) || []), x]);
  /** 과목의 칸 k 와 그 앞 칸들의 열쇠(여러 학기 수강하는 과목, update244. 보통 과목은 그 열쇠 하나) */
  const upTo = (code) => Array.from({ length: nthOf(code) }, (_, i) => same(nthCode(plainCode(code), i + 1)));
  // 바꾼 과목(update228). news: 새 과목 열쇠 → 짝, olds: 맨 뒤로 미룰 옛 과목, took: 새 과목 가운데 이번에 그 줄이 고른 것 → { program, row }(교양 자리에서 고른 것은 그 줄), altSrc: 과목 열쇠나 교양 줄 → 대신 고를 수 있는 과목들
  const news = new Map((opts.swaps || []).map((x) => [x.key, x])), olds = new Set([...(opts.back || []), ...(opts.swaps || []).flatMap((x) => x.olds)].filter((k) => !news.has(k)));
  const took = new Map(), altSrc = new Map(), homeOfKey = (k) => (opts.trace ? opts.trace.home.get(k) ?? null : null); // homeOfKey: 바꾸지 않은 로드맵에서 그 과목을 고른 줄('과정|줄')
  /** 바꿔 다시 짤 때 그대로 두는 과목(update231): 바꾸지 않은 로드맵에서 이 줄(id)이 고른 것. 새 과목의 학점이 커서 이제 남아도 빼지 않는다(하나를 바꿨는데 다른 과목이 사라지지 않게) */
  const keeps = (k, id) => news.size > 0 && homeOfKey(k) === id && !olds.has(k) && !avoid.has(k);
  // 이름의 번호가 이어져도 차례가 아닌 과목들(update187: 사회봉사 1, 2, 3 은 2026년에 선이수제가 없어졌다)
  const apart = ((opts.tracks && opts.tracks.prereqs) || []).flatMap((x) => x.apart || []).map((xs) => new Set(xs.map(same)));
  const basis = opts.basis || {};
  const fits = opts.fits || (() => true);
  const tracks = new Map(); // 과정 id → 과목 → ['2-1', …]. tracks.json 그대로나 그 programs
  for (const { programs } of trackLists(opts.tracks)) for (const [pid, t] of Object.entries(programs)) {
    const m = tracks.get(pid) || new Map();
    for (const [code, ks] of Object.entries(t || {})) m.set(same(code), ks);
    tracks.set(pid, m);
  }
  /** 이 과목의 권장 칸 [{ g, h }]: 그 과목을 쓰는 과정들의 이수표준형태(없으면 고른 과정 모두에서 찾는다) */
  const trackOf = (code, pids) => {
    const out = [];
    for (const pid of pids.length ? pids : [...tracks.keys()]) for (const k of (tracks.get(pid) || new Map()).get(plainCode(same(code))) || []) {
      const m = /^(\d)-(1|2)$/.exec(k);
      if (m && !out.some((x) => x.g === Number(m[1]) && x.h === Number(m[2]))) out.push({ g: Number(m[1]), h: Number(m[2]) });
    }
    out.sort((a, b) => a.g - b.g || a.h - b.h);
    return same.times && same.times(code) > 1 ? out.slice(nthOf(code) - 1, nthOf(code)) : out; // 여러 학기 수강하는 과목은 칸마다 하나씩(update244)
  };
  // 그 학기 편람이 이미 나왔으면(actual: { 학기: 편람 과목 }, 디자인 180판) 그 학기는 그 편람으로: 거기 없는 과목은 그 학기에 안 열린다
  const actual = new Map(Object.entries(opts.actual || {}).map(([term, cs]) => [term, new CodeMap((cs || []).map((c) => [same(c.id), c]))]));
  const seasonCap = Number(opts.seasonCap) || 9; // 계절수업 신청 학점(하계, 동계 모두 9. update175)
  const terms = roadmapTerms(opts.from, opts.to, { now: opts.now || null, seasonal: Boolean(opts.seasonal), today: opts.today || null, calendar: opts.calendar || null }).map((term) => {
    const h = term.slice(5), seasonal = h === "S" || h === "W";
    const { nth, grade } = roadmapTermGrade(term, { entryYear: opts.entryYear, gradeAt: opts.gradeAt || null });
    return { term, year: Number(term.slice(0, 4)), half: seasonal ? h : Number(h), seasonal, cap: seasonal ? seasonCap : cap, nth, grade,
      courses: [], slots: [], credits: 0, book: actual.get(term) || null, put: [], extra: [] }; // put: 넣은 과목(list 차례 번호), extra: 외국어 진행 강좌를 채우려고 넣은 과목(extraOf)
  });
  const regIdx = terms.map((t, i) => i).filter((i) => !terms[i].seasonal), seaIdx = terms.map((t, i) => i).filter((i) => terms[i].seasonal);
  const byCode = { 1: new CodeMap(), 2: new CodeMap(), S: new CodeMap(), W: new CodeMap() };
  for (const h of [1, 2, "S", "W"]) for (const c of basis[h] || []) byCode[h].set(same(c.id), c);
  const bookOf = (t) => t.book || byCode[t.half]; // 그 학기 시간을 보는 편람
  const pad = (x) => String(x).padStart(3, "0");
  const restrict = new Map(); // 학기 → (과목 열쇠 → 외국어 진행 강좌로 고른 분반)
  const limit = (t, key, secs) => { const m = restrict.get(t.term) || new Map(); m.set(key, secs); restrict.set(t.term, m); };
  const unlimit = (t, key) => { if (restrict.has(t.term)) restrict.get(t.term).delete(key); };
  /** 그 학기 편람의 과목(외국어 진행 강좌로 고른 분반이 있으면 그 분반만) */
  const asBook = (t, code) => {
    const c = bookOf(t).get(same(code)), r = restrict.get(t.term) && restrict.get(t.term).get(same(code));
    return c && r ? onlySecs(c, r) : c;
  };
  const onlySecs = (c, secs) => ({ ...c, sections: c.sections.filter((x) => secs.includes(pad(x.no))) });
  // 강의 언어(opts.lectureLang, lecture_lang.json): 그 학기 자료, 없으면 같은 학기(1, 2, S, W)의 가장 최근 자료
  const LL = opts.lectureLang && opts.lectureLang.terms ? opts.lectureLang.terms : null, llHalf = {};
  for (const k of Object.keys(LL || {})) {
    const mm = /^(\d{4})-(1|2|S|W)$/.exec(k);
    if (mm && (!llHalf[mm[2]] || termOrder(k) > termOrder(llHalf[mm[2]]))) llHalf[mm[2]] = k;
  }
  /** 과목 code 의 그 학기 분반 가운데 외국어 줄 f 의 언어로 진행하는 것 */
  const secsOf = (code, t, f) => {
    const v = (LL[t.term] || LL[llHalf[String(t.half)]] || {})[plainCode(code)];
    return v ? String(v).split(" ").filter((x) => f.lang !== "영어" || !x.includes(":")).map((x) => pad(x.split(":")[0])) : [];
  };
  const info = (code, fallback = {}) => {
    const fromBook = [...actual.values()].map((m) => m.get(same(code))).find(Boolean);
    const c = fromBook || [1, 2, "S", "W"].map((h) => byCode[h].get(same(code))).find(Boolean), o = offerOf(code);
    return { name: (c && c.name) || fallback.name || code, credits: Number((c && c.credit) ?? fallback.credits) || 0, cls: (c && c.cls) || fallback.cls || (o && o.cls) || null };
  };

  // 요건에 적힌 번호 → 지금 열리는 번호(update178). 적힌 번호가 편람 자료의 끝 해에 안 열렸으면 그 줄의 대체 번호(alt_codes), 그다음 번호가 바뀐 짝에서 찾는다.
  // 옛 번호로 보면 안 열리는 과목이 되거나(역학 1, 양자물리 1: 2024년에 번호가 바뀜) 옛 과목의 학기에 놓인다(물질 및 에너지 수지는 1학기, 대신 듣는 화학생물공학의 이해는 2학기).
  // 학과가 새 번호로 바꾼 과목(course_map 의 now)은 옛 번호가 지난 학기까지 열렸어도 새 번호로 본다(update254)
  const opens = (o) => [1, 2, ...(opts.seasonal ? ["S", "W"] : [])].some((h) => recentYears(o, h).length); // 요즘(자료 끝 해까지 3해) 열린 적이 있나
  const openIn = (code, t) => (t.book ? t.book.has(same(code)) : offeredIn(offerOf(code), t.year, t.half).open); // 그 학기에 열리나
  const within = (code) => terms.some((t) => openIn(code, t)); // 남은 학기에 열리나(update187)
  const alive = (code) => { const o = offerOf(code); return Boolean(o) && [1, 2, "S", "W"].some((h) => (o.years[h] || []).includes(lastYearOf(o, h))); };
  const liveCode = (code, row) => {
    const now = same.now && same.now.get(code);
    if (alive(code)) return now && alive(now.code) ? now.code : code;
    const own = (rowCourses(row).find((c) => c.code === code) || {}).alt_codes || [], group = same.group || (() => []);
    return [...own, ...own.flatMap((c) => group(c)), now && now.code, ...group(code)].find((c) => c && alive(c)) || code;
  };

  // 편람에 아직 한 번도 없는 과목(update186, QA 12/15): 새 전공의 위 학년 과목(디지털헬스케어 설계 및 실습, 캡스톤 프로젝트)이나 약학과 실무실습 3, 4 는 열릴 차례가 안 왔을 뿐이라
  // 안 열리는 과목으로 보지 않는다. 지금도 있는 과정의 가장 새 판에 있는 과목만이다(옛 판에만 있는 번호는 없어진 과목). → 그 과정의 학년 수(roadmapYears), 아니면 null
  const lastYear = offerOf.years ? Number(offerOf.years[1]) : null;
  const newest = new Map((picks || []).map(({ program }) => {
    const vs = program.versions || [], top = Math.max(0, ...vs.map((v) => v.entry_years[1]));
    const now = lastYear && (!program.exists_for || program.exists_for[1] >= lastYear - 1) ? vs.filter((v) => v.entry_years[1] === top) : []; // 요건 자료가 편람보다 한 해 늦을 수 있다
    return [program.id, { years: roadmapYears(program).years, keys: new Set(now.flatMap((v) => v.requirements || []).flatMap((d) => [...rowCourses(d).map((c) => same(c.code)), ...rowPool(d, same).keys])) }];
  }));
  const upcomingOf = (it) => {
    if (offerOf(it.code) || (same.group ? same.group(it.code) : []).some((c) => offerOf(c))) return null;
    const w = it.why.find((x) => newest.has(x.program) && newest.get(x.program).keys.has(plainCode(same(it.code))));
    return w ? newest.get(w.program).years : null;
  };

  // 1) 남은 줄 → 과목(items), 고를 것(choices), 자리(slots), 알림(notes)
  const items = new Map(); // 같은 과목 열쇠 → { code, name, credits, cls, why, major: Set(과정 id) }
  // tier: 0 다 들어야 하는 줄의 과목, 1 몇 중 몇 줄에서 고른 과목, 2 전공 학점을 채우는 전선. 넣을 자리가 모자라면 0 부터
  // unsure: 확인 필요 줄 때문에 넣는 과목(update231). 확실한 줄도 부르면 아니다
  const add = (code, why, fallback, majorOf = null, tier = 0, unsure = false) => {
    const k = same(code);
    if (taken.has(k)) return;
    const it = items.get(k) || { code, ...info(code, fallback), why: [], major: new Set(), tier, unsure };
    it.unsure = it.unsure && unsure;
    if (!it.why.some((w) => w.program === why.program && w.row === why.row)) it.why.push(why);
    // 전공 쪽 줄에 적힌 교양 과목(포르투갈어입문 1, 사회봉사 1)은 전공 학점이 아니다(isMajorCourse, update190). 겹쳐 인정하지 않는 전공끼리는 먼저 넣은 쪽의 학점이다(update263)
    if (majorOf && it.cls !== "교양" && ![...it.major].some((id) => neverBoth(picks.find((p) => p.program.id === id) || {}, picks.find((p) => p.program.id === majorOf) || {}))) it.major.add(majorOf);
    it.tier = Math.min(it.tier, tier);
    items.set(k, it);
  };
  /** 필수 선이수인데 들은 적도 없고 로드맵에도 없는 묶음들(update187) */
  const lacking = (code) => linkGroups(preOf(code)).filter((g) => g[0].kind === "required" && !(g[0].from && termOrder(g[0].from) > termOrder(opts.to))
    && !g.some((p) => taken.has(same(p.code)) || items.has(same(p.code))));
  // 교양 줄 g 를 다시 세어 본다: 이미 센 과목(heard)과 넣을 과목(asHeard)만 들은 것으로
  const heard = (g) => (g.r.taken || []).map((x) => ({ code: x.code, name: x.name, credits: x.credits, earned: x.credits, term: x.term, key: x.key, cls: "교양" }));
  const asHeard = (m) => { const c = info(m.code, m); return { code: m.code, name: c.name, credits: c.credits, earned: c.credits, term: null, key: same(m.code), cls: "교양" }; };
  /** 줄이나 분야의 정의 d(편람이면 basis)에서 찾은 것 what 을 기억한다. 로드맵은 여러 번 짜 보지만(planRoadmap) 수강한 과목과 편람은 그대로라 한 번만 찾는다 */
  const memo = opts.memo || new WeakMap(), recall = (d, what, find) => { const m = memo.get(d) || memo.set(d, new Map()).get(d); if (!m.has(what)) m.set(what, find()); return m.get(what); };
  const generals = () => recall(basis, "교양", () => [1, 2].flatMap((h) => (basis[h] || []).filter((c) => c.cls === "교양" && !(h === 2 && byCode[1].has(same(c.id)))))); // 작년 편람의 교양 과목
  const recount = (g, xs) => recall(g.d, `과목 ${xs.map((x) => `${x.key}:${x.credits}`).join()}`, () => evaluateProgram(g.program, { ...g.version, requirements: [g.d] }, xs, { role: g.role || "single", sameCourse: same, teps: g.r.teps ? g.r.teps.band : null })[0]);
  const slots = [], notes = [], fills = [], foreignRows = [], geRows = [], chooses = [], sums = []; // geRows: 자리로 채울 교양 줄(update186), chooses: 몇 중 몇 전공 줄, sums: 교직 학점 합(update190)
  const geKeys = new Set(); // 교양 줄이 부른 과목(과목 하나하나가 다 필요한 교양 줄과 영어 단계)
  /** 남은 과목을 다 넣어도 안 차는 전공 줄을 알린다(update288): 미시경제이론을 들으면 경제원론 1 을 수강할 수 없어, 정치-경제-철학 연계전공의 '경제학부에서 1과목'을 채울 과목이 없을 수 있다 */
  const tell = (why) => { if (!notes.some((n) => n.program === why.program && n.row === why.row)) notes.push({ ...why, reason: null }); };
  const trackRows = []; // 교과인증과정 트랙 줄 { r, d, why, picked: 사용자가 자리에서 고른 과목 열쇠 }(update246)
  /** 목록 없이 영역만 적힌 줄에서 과목 하나로 얻는 가장 많은 학점(3까지, update280, 라이팅 12/27): 체육은 1학점이라 체육 2학점은 두 과목이다. 제 기준이 남은 영역이 있으면 그 영역의 것으로(예술과 체육 2학점 가운데 체육 1학점).
   *  작년 편람의 교양 과목에서 두 번째로 큰 값을 쓴다: 그런 과목이 하나뿐이면(체육 번호를 쓰는 조소과의 2학점 과목) 보통이 아니다. 과목이 없으면 보통 교양 한 과목 */
  const seatOf = (g, r) => {
    const { need = {}, have = {} } = r, full = (need.credits || 0) <= (have.credits || 0) && (need.count || 0) <= (have.count || 0);
    const gs = (g.d.extra && g.d.extra.groups) || [], own = gs.filter((x, i) => (x.min_credits != null || x.min_count != null) && (r.groups || [])[i] && r.groups[i].value.kind === "left" && (full || (x.prefixes || []).length)); // 번호로 적힌 조건(건축학과의 물리학실험 1, 인문대학의 소그룹 고전원전읽기)은 줄의 학점을 다 채우고 그것만 남았을 때(update281)
    const most = (d, find) => recall(d, "most", () => { // d: 그 줄이나 분야(recall 의 열쇠)
      const pool = find();
      let a = 0, b = 0; // 가장 큰 것, 그다음
      if (pool.prefixes.length) for (const c of generals()) {
        const n = Number(c.credit) || 0;
        if (n > b && poolHas(pool, c.id, same)) [a, b] = n > a ? [n, a] : [a, n];
      }
      else a = Math.max(0, ...pool.sets.map(([c]) => info(c).credits)); // 번호로 적힌 분야(소그룹 고전원전읽기 1학점, update281)
      return Math.min(b || a || RM_SLOT, RM_SLOT);
    });
    return own.length ? Math.min(...own.map((x) => most(x, () => rowPool({ extra: { groups: [{ ...x, also: false }] } }, same)))) : most(g.d, () => g.pool); // also: 덧붙은 조건(그 가운데 체육 1학점)
  };
  /** 줄 g 의 자리 하나에 둘 학점 [모두, 그 가운데 실험이나 연습]: 아무것도 안 들은 때의 첫 과목과 제 실험의 학점(물리학 1 과 물리학실험 1 → 4, 1. update301), 목록 없이 영역만 있으면 seatOf.
   *  남은 목록(r)에 실험이 없으면(물리학실험 1, 2 는 과목으로 넣은 줄) 이론만 */
  const perOf = (g, r) => {
    const list = (x) => x.nearest || x.missing || [], xs = list(recount(g, []) || r), [one] = xs, cr = (m) => Number(m.credits) || RM_SLOT;
    const lab = one && list(r).some((m) => /연습|실험/.test(m.name)) && xs.find((m) => m.name !== one.name && theoryOf(m.name) === theoryOf(one.name));
    return !one ? [seatOf(g, r), 0] : lab ? [cr(one) + cr(lab), Math.min(cr(one), cr(lab))] : [cr(one), 0];
  };
  // ---- 교양 자리에서 고르기(update228. 영역만 적힌 줄의 자리와 총 학점 자리는 update281)
  const sumOf = (xs) => xs.reduce((s, n) => s + n, 0);
  /** 교양 줄 g 의 조건들: bare 덧붙은 조건을 뺀 줄(기준이 낮아질 수 있는 줄은 높은 기준으로), asks 따로 채워야 하는 것 [{ at: 몇째 분야, pool }](덧붙은 조건 '권장과목 1과목', 기준이 저마다 있는 영역 '배분의 인문 6학점'), parts 영역마다의 과목 */
  const partsOf = (g) => recall(g.d, "parts", () => {
    const e = g.d.extra || {}, gs = (e.groups || []).filter((x) => !x.cond && !x.off), pool = (x) => rowPool({ extra: { ...e, paths: null, groups: [{ ...x, also: false }] } }, same), each = e.min_groups == null && e.min_areas == null;
    return { parts: gs.map(pool), bare: gs.some((x) => x.also) || e.cond ? { ...g, d: { ...g.d, extra: { ...e, floor: null, floor_areas: null, cond: null, groups: (e.groups || []).filter((x) => !gs.includes(x) || !x.also) } } } : g,
      asks: gs.filter((x) => x.also || (each && (x.min_count != null || x.min_credits != null))).map((x) => ({ at: e.groups.indexOf(x), pool: pool(x) })) };
  });
  /** 교양 줄 g 가 과목 xs 를 들었을 때 남는 자리들의 학점(덧붙은 조건은 빼고) */
  const seatsLeft = (g, xs) => { const h = partsOf(g).bare, r = recount(h, xs); return r && r.state === "remaining" ? geSlotCredits(r, perOf(h, r)) : []; };
  /** 그때 아직 안 찬 '따로 채워야 하는 것' [{ at, pool, need: 남은 학점(과목 수로 채우는 것이면 0) }] */
  const asksLeft = (g, xs) => {
    const { asks } = partsOf(g), G = asks.length ? (recount(g, xs) || {}).groups || [] : [];
    return asks.map((a) => ({ ...a, value: (G[a.at] || {}).value || {} })).filter((a) => a.value.kind === "left").map(({ value, ...a }) => ({ ...a, need: value.unit === "학점" ? value.left : 0 }));
  };
  /** 과목 m 을 xs 에 더한다. 같은 번호가 이미 있으면(다른 줄의 자리를 대신 적은 과목, coverFor) 다른 과목으로 */
  const plus = (xs, m) => { const c = asHeard(m); while (xs.some((x) => x.key === c.key)) c.key += "+"; return [...xs, c]; };
  /** 과목 m 이 줄 g 에 조금이라도 보탬이 되나(자리나 학점이 줄거나 덧붙은 조건이 찬다) */
  const helps = (g, xs, m) => { const ys = plus(xs, m), was = seatsLeft(g, xs), now = seatsLeft(g, ys); return now.length < was.length || sumOf(now) < sumOf(was) || asksLeft(g, ys).length < asksLeft(g, xs).length; };
  /** 교양 줄 g 의 자리에서 고를 수 있는 과목: 목록이 있는 줄은 남은 과목(g.cands), 영역만 적힌 줄은 그 영역의 과목 모두. 학점은 지금 편람의 것(옛 번호로 2학점이던 식생활과 환경은 3학점) */
  const candsOf = (g) => {
    if (!g.cands) g.cands = recall(g.d, "cands", () => {
      const open = ((g.d.extra && g.d.extra.groups) || []).map((x, i) => [x, (g.r.groups || [])[i]]).filter(([x, G]) => G && x.area && !x.cond && !x.also && !x.off).map(([, G]) => G), out = new Map();
      for (const G of open) for (const c of G.courses || []) {
        const code = liveCode(c.code, {}), k = same(code);
        if (!c.ineligible && !taken.has(k) && !barred.has(k) && !out.has(k) && poolHas(g.pool, code, same)) out.set(k, { code, name: c.name, credits: info(code, c).credits, cls: "교양" });
      }
      return [...out.values()];
    });
    return g.cands;
  };
  const areaTable = ((picks || []).find((p) => p.areas) || {}).areas, prefixesOf = (code) => (same.numbers ? same.numbers(code) : [code, same(code)]).map(headOf); // 번호의 앞자리(다른 번호의 것도. 영역이 바뀐 과목은 이 학번의 번호만, update282)
  /** 과목 번호의 영역 이름. 옛 번호(033.)는 지금 번호(F31.)의 영역으로, 지금의 영역으로 요건을 보지 않는 2024학번까지는 편람에 있는 번호 그대로. '예술과 체육'(E41, E42)에는 체육 과목이 없고 바로 아래에 '체육'(E43)이 또 있어 '예술'이라고 쓴다(라이팅 12/27) */
  const frontOf = (code) => { const all = [...(opts.entryYear < 2025 ? [headOf(code)] : []), ...prefixesOf(code)]; return all.find((x) => /^[FCVE]\d\d\.$/.test(x)) || all[0]; };
  const named = (code) => { const f = frontOf(code); return /^E4[12]/.test(f) ? "예술" : (((areaTable && areaTable.areas) || {})[f] || {}).name || null; };
  const tongueOf = (code) => { const f = prefixesOf(code).find((x) => /^F2\d\.$/.test(x)); return f ? TONGUES[f.slice(0, 3)] || TONGUE_ELSE : Object.values(TONGUES).find((x) => info(code).name.includes(x)) || TONGUE_ELSE; };
  /** 과목들을 영역 차례로 모으고 영역 안은 가나다로(한글 다음에 영문) 늘어놓으며 area 를 단다. how: { of: 번호 → 영역 이름, at: (이름, 번호) → 차례 } 나 null(그대로) */
  const arrange = (how, list) => {
    if (!how) return list;
    const turn = new Map();
    for (const m of list) { const a = how.of(m.code), n = how.at(a, m.code); if (!turn.has(a) || n < turn.get(a)) turn.set(a, n); }
    const rows = list.map((m) => { const area = how.of(m.code), { name } = info(m.code, m); return { m: { ...m, area }, by: [turn.get(area), area || "", Number(!/^[가-힣]/.test(name)), name] }; }); // name: 화면에 보이는 지금 이름(전통과 일상의 한국문화 → 현대 한국의 민속문화)
    return rows.sort((a, b) => { const i = a.by.findIndex((x, k) => x !== b.by[k]); return i < 0 ? 0 : a.by[i] < b.by[i] ? -1 : 1; }).map((x) => x.m);
  };
  const living = (head) => [1, 2, "S", "W"].some((h) => basis[h] && headsIn(basis[h]).has(head)); // 작년 편람에 있는 앞자리인가. 없어진 번호 체계의 과목(융합주제강좌 L0655.)은 다시 열리지 않는다
  const byNumber = (_, code) => { const f = frontOf(code); return `${"FCVE".indexOf(f[0]) + 1 || 9}${f}`; }; // 학교의 영역 차례: 학문의 토대, 지성의 열쇠, 베리타스, 지성의 확장
  /** 교양 줄 g 의 과목이 드는 영역(alts 의 area. 디자인 12/27): 외국어뿐인 줄은 언어마다, 영역이 둘 이상인 줄은 요건 보기의 이름과 차례, 아니면(한 영역이 나머지를 다 품는 '수학·과학·컴퓨팅, 그 안에 수학과 컴퓨팅'도)
   *  과목 번호의 영역 이름(베리타스 줄의 '베리타스 강좌 1'은 '강좌 1'). 처음부터 하나뿐이거나 교양이 아닌 과목이 섞였으면 null */
  const areasOf = (g) => {
    if (g.areas === undefined) {
      const codes = [...candsOf(g).map((m) => m.code), ...(g.r.taken || []).map((x) => x.code)], names = codes.map(named), gs = ((g.d.extra && g.d.extra.groups) || []).filter((x) => x.area && !x.cond && !x.also && !x.off).map((x) => ({ name: x.name || "", pre: x.prefixes || [], pool: rowPool({ extra: { groups: [x] } }, same) })), title = `${rowName(g.d)} `;
      const apart = gs.length > 1 && !gs.some((x) => gs.every((y) => y === x || (y.pre.length > 0 && y.pre.every((p) => x.pre.includes(p)))));
      const how = names.length && names.every((x) => x === "영어" || x === "외국어") ? { of: tongueOf, at: byNumber }
        : apart ? { of: (code) => (gs.find((x) => poolHas(x.pool, code, same)) || { name: "" }).name, at: (name) => String(gs.findIndex((x) => x.name === name)).padStart(3, "0"), all: true }
          : { of: (code) => { const name = named(code) || ""; return name.startsWith(title) ? name.slice(title.length) : name; }, at: byNumber };
      g.areas = how.all || (names.every(Boolean) && new Set(codes.map(how.of)).size > 1) ? how : null;
    }
    return g.areas;
  };
  const band = (picks || []).flatMap((p) => p.rows || []).map((r) => r.teps && r.teps.band).find((b) => Number.isInteger(b)) ?? null; // TEPS 구간(넣었으면)
  const levels = new Map(ENGLISH_COURSES.flatMap(([lv, a, b]) => [[same(a), lv], [same(b), lv]]));
  /** 영어 과목이면 그때 들을 수 있는 단계인가: 구간의 첫 단계부터, 수강했거나 로드맵에 넣은(but 은 빼고) 가장 높은 단계의 다음까지. 영어가 아니거나 구간을 모르면 참 */
  const speaks = (code, but = null) => {
    const lv = band == null ? null : levels.get(same(code)) ?? null;
    if (lv == null) return true;
    const top = Math.max(-1, ...ENGLISH_COURSES.filter(([, a]) => taken.has(same(a)) || (items.has(same(a)) && same(a) !== but)).map(([l]) => l));
    return lv >= FROM_LEVEL[band] && lv <= Math.max(FROM_LEVEL[band], Math.min(3, top + 1));
  };
  /** 갈래로 고르는 줄(extra.paths)에서 과목 xs 를 모두 담는 갈래 고르기들: 더 채울 수만큼의 갈래 묶음 [{ p, pool }]. 과목을 나눠 쓰는 갈래(화학과 고급화학의 화학실험)는 함께 고르지 않는다. 갈래 줄이 아니면 null */
  const waysOf = (g, xs) => {
    if (!g.r.paths) return null;
    if (!g.ways) {
      const can = new Set(candsOf(g).map((m) => same(m.code))), kinds = g.r.paths.map((x) => x.value.kind), every = (n, ws) => (n ? ws.flatMap((w, i) => every(n - 1, ws.slice(i + 1)).map((x) => [w, ...x])) : [[]]);
      const open = g.d.extra.paths.map((p) => ({ p, pool: rowPool({ extra: { groups: [p] } }, same) })).filter((w, i) => kinds[i] === "left" && w.pool.sets.every(([c]) => taken.has(same(c)) || can.has(same(c))));
      const sets = every(Math.max(1, g.d.min_count - kinds.filter((k) => k === "met").length), open), clear = sets.filter((ws) => ws.every((a, i) => ws.slice(i + 1).every((b) => ![...a.pool.keys].some((k) => b.pool.keys.has(k)))));
      g.ways = clear.length ? clear : sets;
    }
    return g.ways.filter((ws) => xs.every((m) => ws.some((w) => poolHas(w.pool, m.code, same))));
  };
  /** 갈래 줄 g 에서 과목 mine 을 고르면: d 그 과목들을 담는 갈래만 남긴 줄, more 그래서 꼭 듣게 되는 과목(고급수학 1 을 고르면 그 연습과 고급수학 2) */
  const along = (g, mine) => {
    const ways = waysOf(g, mine), paths = (g.whole || g.d).extra.paths, keep = new Set(ways.flat().map((w) => w.p));
    const begun = ways.map((ws) => new Set(ws.filter((w) => mine.some((m) => poolHas(w.pool, m.code, same))).flatMap((w) => w.pool.sets.map(([c]) => same(c)))));
    return { d: { ...g.d, extra: { ...g.d.extra, paths: paths.filter((p, i) => keep.has(p) || g.r.paths[i].value.kind !== "left") } }, more: candsOf(g).filter((m) => begun.every((ks) => ks.has(same(m.code))) && !mine.some((x) => same(x.code) === same(m.code))) };
  };
  /** 줄 g 의 후보 가운데 이제 고를 수 있는 과목: 로드맵에 없고, 영어면 들을 수 있는 단계이고, 작년 편람에 있는 번호 체계인 것 */
  const freshOf = (g, but = null) => recall(g.d, "fresh", () => candsOf(g).filter((m) => prefixesOf(m.code).some(living))).filter((m) => !items.has(same(m.code)) && speaks(m.code, but));
  /** 줄들을 함께 채우는 데 드는 것을 센다. rows: [[줄, 그 줄이 센 과목]]. toFill(ms): 과목 ms 까지 넣은 다음에 더 들을 [자리 수, 자리마다의 학점], once(f): 드는 영역과 학점이 같은 과목은 한 번만 세는 f.
   *  pairs: 더 들을 이론은 그 실험이나 연습과 함께 한 자리다(update301). 고를 과목의 목록은 과목 하나씩 센다 */
  const fillOf = (rows, but = null, pairs = false) => {
    const duos = new Map(), duo = (m) => duos.get(m) || duos.set(m, [m, pairs ? twinOf(m.code) : null].filter(Boolean)).get(m), sizeIn = (m) => sumOf(duo(m).map((x) => x.credits));
    const kindOf = (m) => duo(m).map((x) => `${x.credits}|${rows.map(([h]) => recall(h.d, `영역 ${x.code}`, () => partsOf(h).parts.map((P) => Number(poolHas(P, x.code, same))).join(""))).join("|")}`).join("+"), once = (f) => { const seen = new Map(); return (m) => { const k = kindOf(m); if (!seen.has(k)) seen.set(k, f(m)); return seen.get(k); }; };
    const kinds = new Map(); // 드는 영역과 학점이 같은 과목끼리. 셈은 그 가운데 하나로만 한다
    for (const m of new Map(rows.flatMap(([h]) => freshOf(h, but)).map((x) => [same(x.code), x])).values()) if (recall(basis, `열림 ${m.code}`, () => within(m.code))) kinds.set(kindOf(m), [...(kinds.get(kindOf(m)) || []), m]);
    const having = (ms) => rows.map(([h, xs]) => [h, ms.flatMap(duo).reduce(plus, xs)]), turn = ({ need }, ms) => { const c = sizeIn(ms[0]); return c >= need ? c : 100 - c; }; // 1학점이 남은 것에는 1학점 과목부터
    /** 따로 채워야 하는 것을 하나씩 골라 넣으며 자리 수 안에 드는지 본다 */
    const toFill = (ms = []) => {
      for (const m of ms) duos.set(m, [m]);
      let sizes = [], tries = 0, n = Math.max(...having(ms).map(([h, xs]) => seatsLeft(h, xs).length));
      const can = (zs, k) => {
        const got = having(zs), seats = got.map(([h, xs]) => seatsLeft(h, xs));
        if (seats.some((x) => x.length > k)) return false;
        const ask = got.flatMap(([h, xs]) => asksLeft(h, xs))[0];
        if (!ask || (tries += 1) > 150) { sizes = [...zs.slice(ms.length).map(sizeIn), ...seats.reduce((x, y) => (sumOf(y) > sumOf(x) ? y : x), [])]; return true; }
        const had = new Set(pairs ? zs.flatMap(duo).map((x) => same(x.code)) : []);
        return k > 0 && [...kinds.values()].filter((xs) => poolHas(ask.pool, xs[0].code, same)).sort((x, y) => turn(ask, x) - turn(ask, y)).some((xs) => ((m) => m && can([...zs, m], k - 1))(xs.find((x) => !zs.includes(x) && !duo(x).some((y) => had.has(same(y.code))))));
      };
      while (n < 20 && !can(ms, n)) n += 1;
      return [n, sizes];
    };
    return { toFill, once };
  };
  /** 넓은 줄 h 가 센 과목 가운데 줄 g 의 자리와 과목 but 을 뺀 것 */
  const gotBut = (h, g, but) => [...heard(h), ...coverFor(h, h.cover.filter((x) => x.row !== g && (x.row || stayWith(but, same(x.choices[0]))))), ...h.english.filter((st) => st.counted).map(asHeard)];
  /** 교양 줄 g 의 자리에서 고르면 자리가 주는 과목. xs: 이 줄이 들은 것으로 볼 과목, mine: 그 가운데 사용자가 고른 것. 갈래 줄이면 고른 과목과 함께 갈 수 있는 갈래의 과목이다.
   *  아니면 고르고 나서도 나머지 자리로 줄이 다 차는 과목이다: '학문의 세계 12학점, 3개 영역'에서 더 들어도 자리가 줄지 않는 영역의 과목은 없고, 남은 한 자리에서는 아직 안 고른 권장과목만 나온다.
   *  g 를 품는 줄(인문대학의 학문의 세계 배분)이 제 자리 없이 g 의 자리로 채워지면 그 줄도 같이 본다. 그런 과목이 없으면 조금이라도 보탬이 되는 것 */
  const useful = (g, mine, xs, but = null) => {
    const list = freshOf(g, but);
    if (waysOf(g, [])) {
      const can = list.filter((m) => waysOf(g, [...mine, m]).length), left = (ys) => { const { d, more } = along(g, ys); return sumOf(seatsLeft({ ...g, d }, [...ys, ...more].filter((m) => !xs.some((c) => c.key === same(m.code))).reduce(plus, xs))); };
      const now = left(mine), less = but ? can : can.filter((m) => left([...mine, m]) < now); // 화학실험만 먼저 고르면 화학과 고급화학 가운데 어느 것과 갈지 몰라 자리가 커진다. 화학을 고르면 실험이 따라온다
      return less.length ? less : can;
    }
    const wide = geRows.filter((h) => insideOf(g, h) && !(h.slots || []).length).map((h) => [h, gotBut(h, g, but)]).filter(([h, ys]) => seatsLeft(h, ys).length || asksLeft(h, ys).length);
    const { toFill, once } = fillOf([[g, xs], ...wide], but), most = toFill(), good = once((m) => { const [n, sizes] = toFill([m]); return n < most[0] || (n === most[0] && sumOf(sizes) <= sumOf(most[1]) - m.credits); }), strong = list.filter(good);
    return strong.some((m) => within(m.code)) ? strong : list.filter(once((m) => helps(g, xs, m)));
  };
  /** 볼 때 한 번만 찾는 과목 목록(altSrc 의 cands): 로드맵은 여러 번 짜 보지만 화면이 여는 목록은 하나다 */
  const lazily = (src, find) => { let got = null; return Object.defineProperty(src, "cands", { enumerable: true, get: () => (got = got || find()) }); };
  const broughtBy = new Map(); // 자리에서 고른 갈래 과목 → 그래서 꼭 듣게 된 과목들의 열쇠
  /** 교양 과목 code 와 이론과 실험(연습)으로 짝이 되는 번호들: 이론이면 그 실험이나 연습 하나, 실험이나 연습(번호 끝의 L)이면 제 이론과 그것을 같이 쓰는 고급 과목 */
  const kinOf = (code) => { const c = liveCode(code, {}); return /L$/.test(c) ? theoriesOf(c) : [LAB_OF[c] || `${c}L`]; };
  /** 교양 과목 a, b({ code, name })가 그런 짝인가. 번호가 이어져도 이름이 다르면 아니다 */
  const paired = (a, b) => kinOf(a.code).some((k) => same(k) === same(b.code)) && ([a, b].some((x) => LAB_OF[liveCode(x.code, {})]) || theoryOf(a.name) === theoryOf(b.name));
  /** 과목 code 와 같은 학기에 꼭 같이 수강하는 교양 과목(update283): 이론이면 그 실험이나 연습(번호 끝의 L), 실험이나 연습이면 그 이론. 학교 규정이 '이론과 실험을 동시에 수강해야 함'이다(기초교양 이수규정 2025, 2026).
   *  수강했거나 로드맵에 있거나(실험은 고급 과목이 있어도) 남은 학기에 안 열리면 null */
  const twinOf = (code) => {
    const c = liveCode(code, {}), kin = kinOf(c), [x] = kin;
    if (kin.some((k) => taken.has(same(k)) || items.has(same(k))) || barred.has(same(x)) || !within(x)) return null;
    const b = [1, 2, "S", "W"].map((h) => byCode[h].get(same(x))).find(Boolean);
    return b && b.cls === "교양" && (LAB_OF[c] || theoryOf(b.name) === theoryOf(info(c).name)) ? { code: x, name: b.name, credits: Number(b.credit) || 0, cls: "교양" } : null;
  };
  const hadIn = (g) => [...heard(g), ...[...geKeys].filter((x) => items.has(x) && poolHas(g.pool, items.get(x).code, same)).map((x) => asHeard(items.get(x)))]; // 줄 g 가 들은 과목, 로드맵에 과목으로 넣은 교양까지
  /** 자리에서 고른 과목 k 의 짝(twinOf)도 넣는다. 보탬이 되는 가장 좁은 줄에, 없으면 교양 총 학점에. 넣은 학점을 준다.
   *  둘 다 고른 기록이 있어도 먼저 고른 것이 데려온 것으로 본다(notSwapped 에 까닭 없이): 화면이 그 기록을 지운다. 둘 다 고른 것이면 어느 쪽을 빼도 다른 쪽이 도로 데려온다 */
  const bringTwin = (k, why) => {
    const m = twinOf(items.get(k).code), g = m && narrow.find((x) => poolHas(x.pool, m.code, same) && !waysOf(x, []) && helps(x, hadIn(x), m));
    if (!m) return 0;
    add(m.code, g ? g.why : geTotal ? { program: geTotal.program, row: geTotal.row, name: geTotal.name } : why, m, null, 1);
    geKeys.add(same(m.code));
    broughtBy.set(k, [...(broughtBy.get(k) || []), same(m.code)]);
    return m.credits;
  };
  /** 과목 key 가 고른 과목 but 이나 but 이 데려온 과목이 아닌가: but 을 바꿀 때는 데려온 것도 같이 빠진다 */
  const stayWith = (but, key) => key !== but && !(broughtBy.get(but) || []).includes(key);
  /** 사용자가 교양 자리에서 고른 과목 k 를 줄 g 에 넣는다(조금이라도 보탬이 되면). 갈래 줄은 고른 과목을 담는 갈래만 남기고, 그래서 꼭 듣게 된 과목(고급수학 1 을 고르면 그 연습과 고급수학 2)도 넣는다 */
  const takeIn = (g, k) => {
    const m = candsOf(g).find((x) => same(x.code) === k), mine = g.mine || (g.mine = []), src = { program: g.why.program, row: g.why.row };
    if (!m || !speaks(m.code)) return false;
    const ways = waysOf(g, []);
    if (ways ? !waysOf(g, [...mine, m]).length : !helps(g, hadIn(g), m)) return false;
    mine.push(m);
    add(m.code, g.why, m, null, 1);
    geKeys.add(k);
    took.set(k, src);
    altSrc.set(k, lazily({ ...src, group: null, area: () => (areasOf(g) ? areasOf(g).of(m.code) : null) }, () => arrange(areasOf(g), useful(g, mine.filter((x) => x !== m), g.got.filter((c) => stayWith(k, c.key)), k)))); // 바꿀 과목: 그 과목과 데려온 짝만 빼고 본다
    if (ways) {
      const { d, more } = along(g, mine);
      for (const x of more) if (!items.has(same(x.code))) { add(x.code, g.why, x, null, 1); geKeys.add(same(x.code)); }
      broughtBy.set(k, more.map((x) => same(x.code)));
      Object.assign(g, { d, whole: g.whole || g.d });
    }
    bringTwin(k, g.why);
    return true;
  };
  /** 교양 자리에서 고른 과목들을 고른 차례대로, 보탬이 되는 가장 좁은 줄에. 뒤에 고른 과목이 줄을 마저 채워도 먼저 고른 과목은 남는다 */
  const takePicks = () => { for (const [k, pair] of news) if (!pair.fromKey && !items.has(k)) narrow.some((g) => takeIn(g, k)); };
  let geTotal = null;
  for (const { program, version, rows, role } of picks || []) {
    const defs = new Map(((version && version.requirements) || []).map((r) => [r.id, r]));
    for (const r0 of rows || []) {
      const d = defs.get(r0.id) || {}, why = { program: program.id, row: r0.id, name: rowName(r0) };
      const unsure = r0.state === "check" ? unsureRow(r0, d) : null, r = unsure || r0;
      if (r.state === "check") { notes.push({ ...why, reason: r.reason || null }); continue; }
      if (r.state !== "remaining") continue;
      if (r.tracks) { trackRows.push({ r, d, why, picked: new Set() }); continue; }
      // 외국어 진행 강좌(update175): 넣을 과목 가운데 외국어로 진행하는 분반이 있는 과목으로 채운다(5). 강의 언어 자료가 없으면 지금처럼 따로 확인할 요건
      if (d.foreign && typeof d.foreign === "object" && r.foreignLeft) {
        foreignRows.push({ ...why, ...r.foreignLeft, pick: picks.find((p) => p.program === program) || null });
        continue;
      }
      const major = r.type !== "ge", listed = ((major && r.nearest) || r.missing || []).map((m) => ({ ...m, code: liveCode(m.code, d) })); // 전공 갈래 줄은 가장 가까운 갈래의 과목을 넣는다
      // 확인 필요 줄의 과목 가운데 남은 학기에 안 열리는 것(없어진 금속공예사)은 못 넣은 과목으로 치지 않고, 그 줄을 알림으로도 남긴다(update231)
      const left = unsure ? listed.filter((m) => within(m.code) || upcomingOf({ code: m.code, why: [why] })) : listed;
      const merged = r0.reason === MERGED_COURSE; // 인정되는지는 넣은 과목과 상관없이 확인해야 한다(교양 자리에는 '확인 필요'가 붙지 않는다)
      if (unsure && (merged || !unsureRow({ ...r0, left }, d))) notes.push({ ...why, reason: r0.reason || null });
      if (unsure && !merged && !left.length && !unsureTotal(d)) continue;
      const majorOf = major && !generalRow(d) ? program.id : null; // majorOf: 넣은 과목의 학점이 전공 학점이 되는 과정(generalRow 는 아님)
      // 교양 학점 합. '자유 선택 N학점'(after) 줄만 있는 과정은 영역 몫까지 더한 만큼이다(update186. 전에는 N학점만 봐서 나머지 교양이 일반선택 자리가 됐다)
      if (d.sum && d.sum.of === "ge") {
        const n = r.leftAll ?? Math.max(0, ((r.need && r.need.credits) || 0) - ((r.have && r.have.credits) || 0));
        if (!geTotal || n > geTotal.left) geTotal = { ...why, left: n };
        continue;
      }
      if (d.sum && d.sum.of === "cls") { // 교직 22학점: 교직 줄들의 과목을 다 넣고도 모자랄 때만 알린다(update190)
        sums.push({ why, cls: d.sum.cls || [], left: Math.max(0, ((r.need && r.need.credits) || 0) - ((r.have && r.have.credits) || 0)) });
        continue;
      }
      if ((d.sum && d.sum.of === "major") || ((r.type === "double" || r.type === "minor") && !left.length && r.need && r.need.credits != null)) {
        fills.push({ ...why, unsure: Boolean(unsure), pick: picks.find((p) => p.program === program), cls: (d.sum && d.sum.cls) || null, own: Boolean(d.sum && d.sum.own), not: new Set(((d.sum && d.sum.not) || []).map(same)), but: besides(d, version, same),
          need: Math.max(0, r.need.credits - ((r.have && r.have.credits) || 0)) });
        continue;
      }
      // 분야로 나뉜 전공 줄은 줄의 남은 과목(r.missing: 못 채운 분야만, 덧붙은 조건만 남으면 없음) 말고 모든 분야의 안 들은 과목에서 고른다(update190)
      const gs = (d.extra && d.extra.groups) || [], parts = major && r.groups ? r.groups.filter((G, i) => gs[i] && !gs[i].off && !gs[i].cond && !gs[i].area && !(gs[i].prefixes || []).length).flatMap((G) => G.courses) : [];
      const open = [...new Map(parts.map((m) => ({ ...m, code: liveCode(m.code, { courses: parts }) })).filter((m) => ![m.code, ...(m.alt_codes || [])].some((c) => taken.has(same(c)))).map((m) => [same(m.code), m])).values()];
      const need = left.length > 0 && rowStrength(r, same) === "need", mixed = need && !major && (r.groups || []).some((G, i) => gs[i] && gs[i].area && !gs[i].cond && !gs[i].also && G.value && G.value.kind === "left"); // mixed: 다 들어야 하는 과목과 영역이 섞인 교양 줄(치의학과의 체육 2과목과 사회봉사 1, update281). 과목은 여기서 넣고 영역은 아래에서 자리로
      if (left.length || open.length) {
        if (need) {
          for (const m of left) {
            if (major && barred.has(same(m.code))) { tell(why); continue; } // 포르투갈어입문 2 를 들은 학생의 포르투갈어입문 1(update288)
            add(m.code, why, m, majorOf, 0, Boolean(unsure));
            const it = items.get(same(m.code));
            if (it && !it.cls && r.type === "major_required") it.cls = "전필"; // 아직 열린 적이 없어 편람에 교과구분이 없는 과목(디지털헬스케어 설계 및 실습, update248)
            if (!major) geKeys.add(same(m.code));
          }
          if (!mixed) continue;
        }
        // 몇 중 몇: 전공은 과목을 고르고, 교양은 자리(사용자 12/2). 교양 줄이라도 한 분야의 과목을 다 들어야 하면 그 과목은 과목으로(update190)
        if (!major && !mixed) {
          const forced = forcedOf(r, d, taken, same).map((m) => ({ ...m, code: liveCode(m.code, d) }));
          for (const m of forced) { add(m.code, why, m, null); geKeys.add(same(m.code)); }
          const g = { r, d, why, program, version, role, english: [], pool: rowPool(d, same),
            cands: [...new Map(left.filter((m) => !taken.has(same(m.code)) && !barred.has(same(m.code))).map((m) => [same(m.code), { ...m, cls: m.cls || "교양" }])).values()] };
          geRows.push(g);
          continue;
        }
        if (!mixed) {
          chooses.push({ r, d, why, majorOf, defs, left: open.length ? open : left, grouped: open.length > 0, unsure: Boolean(unsure) });
          continue;
        }
      }
      if (r.type === "ge" || areaRow(d)) {
        // 영어(update172, 프론트엔드 12/3 '로드맵이 영어를 넣을 때도 같은 차례인지'): 입학 때 TEPS 구간을 알고 영어 분야가 남았으면
        // 그 단계부터 한 단계씩 과목으로 넣는다(기초영어 구간은 기초영어 먼저). 앞 단계 다음 학기 뒤로(englishIneligible 과 같은 차례). 영어 과목은 외국어 자리 수에서 뺀다
        const g = { r, d, why, program, version, role, english: [], pool: rowPool(d, same), area: true }, steps = (all) => englishSteps(r, taken, same, (k) => news.has(k) && (all || Boolean(news.get(k).fromKey)));
        // 자리에서 고른 영어 과목(update281)은 이 단계의 과목과 따로 자리에 든다. 남는 자리가 없으면 이 단계의 과목으로
        const eng = steps(news.size > 0 && !seatsLeft(g, [...heard(g), ...steps(false).filter((st) => st.counted).map(asHeard)]).length);
        let prev = null;
        for (const st of eng) {
          add(st.code, { program: program.id, row: r.id, name: st.group }, { name: st.name, credits: st.credits, cls: "교양" }, null, 0);
          geKeys.add(same(st.code));
          if (news.has(same(st.code))) took.set(same(st.code), { program: program.id, row: r.id });
          if (st.options.length > 1) altSrc.set(same(st.code), { program: program.id, row: r.id, group: st.group, cands: st.options.map((c) => ({ code: c, name: (ENGLISH_COURSES.find(([, a]) => a === c) || [])[3], credits: st.credits, cls: "교양" })) });
          const it = items.get(same(st.code));
          if (it) {
            if (st.options.length > 1) it.options = st.options;
            const low = prev && prev.level < st.level ? prev.code : st.below;
            if (low) it.chain = [...new Set([...(it.chain || []), low])];
          }
          prev = st;
        }
        geRows.push(Object.assign(g, { english: eng }));
        continue;
      }
      notes.push({ ...why, reason: r.type === "thesis" ? "thesis" : null }); // 과목 목록이 없는 남은 줄(졸업논문 심사 같은 것)
    }
  }
  // 교과인증과정 트랙(update246): 어느 트랙의 무엇을 들을지는 학생이 정해서 과목이 아니라 자리로 둔다. 사용자가 자리에서 고른 과목은 일반선택 과목으로 넣고 그 트랙의 남은 만큼만 자리로 둔다
  /** 트랙마다 들은 것에 로드맵에 넣은 일반선택 과목(나의 미래 1, 자리에서 고른 과목)까지 센 모습. 다 찬 것, 고른 과목이 많은 것, 가까운 것 차례 */
  const trackNow = (x) => {
    const got = new Map((x.r.taken || []).map((m) => [m.key, { ...m, earned: m.credits }]));
    for (const [k, it] of items) if (!it.major.size && it.cls !== "교양" && !got.has(k)) got.set(k, { code: it.code, name: it.name, earned: it.credits, key: k });
    return x.d.extra.groups.map((g) => ({ ...trackState(g, got, same), picks: g.courses.filter((c) => x.picked.has(same(c.code))).length }))
      .sort((a, b) => Number(b.met) - Number(a.met) || b.picks - a.picks || nearTrack(a, b));
  };
  /** 트랙들에서 더 고를 수 있는 과목(이름이 정해진 것부터. only 면 그것만). tag: 트랙 이름(한 트랙만 볼 때와 여러 트랙에 드는 과목은 없다) */
  const trackCands = (tracks, d, only = false) => {
    const out = new Map();
    for (const x of tracks) {
      const named = new Set(x.lacks.flat()), rest = x.g.courses.filter((c) => !x.taken.some((m) => m.code === c.code) && (!only || named.has(c.code)));
      for (const c of rest.sort((a, b) => Number(!named.has(a.code)) - Number(!named.has(b.code)))) {
        const code = liveCode(c.code, d), k = same(code), tag = tracks.length > 1 && !out.has(k) ? x.g.name : null;
        if (!taken.has(k) && !barred.has(k)) out.set(k, { code, name: c.name, credits: c.credits, cls: "일선", tag });
      }
    }
    return [...out.values()];
  };
  for (const x of trackRows) {
    const all = trackCands(trackNow(x), x.d), src = { program: x.why.program, row: x.why.row, group: null, cands: all };
    for (const [k, pair] of news) {
      const m = all.find((y) => same(y.code) === k);
      if (!m || pair.fromKey || items.has(k) || trackNow(x)[0].met) continue;
      add(m.code, x.why, m, null, 1);
      items.get(k).cls = "일선"; // 전공의 심화연구나 교양 학생자율연구도 트랙에 세면 일반선택이다
      x.picked.add(k);
      took.set(k, { program: x.why.program, row: x.why.row });
      altSrc.set(k, src);
    }
  }

  // ---- 고른 교과인증과정(opts.certs = certsOf 의 road, update289). 졸업 요건이 아니라서 요건에 넣을 과목을 먼저 정한다. 그때 이 과정의 과목은 되도록 남겨 두고(certLean), 그다음에 빠지면 그 과정을 못 채우는
  // 과목은 과목으로(tier 3), 나머지는 과정 이름의 자리로 넣는다. 전공과 겹칠 수 있는 만큼만 전공 과목을 같이 세고 나머지는 일반선택이다. 학부대학의 과정은 교양 자리를 같이 쓴다
  // 목록의 학점은 지금 편람의 것으로 본다: 연 적이 없어 학점을 모르던 과목이 열리면 어림한 학점(RM_SLOT)과 다를 수 있다
  const certs = (opts.certs || []).map((c) => recall(c, "편람 학점", () => ({ ...c, groups: c.groups.map((g) => ({ ...g, courses: g.courses.map((x) => ({ ...x, credits: info(liveCode(x.code, { courses: g.courses }), x).credits })) })) })));
  const certKeys = new Set(), certFew = new Map(); // certKeys: 사용자가 과정의 자리에서 고른 과목, certFew: 남은 과목으로는 못 채우는 과정 → 까닭(certWhy 의 답)
  /** 과정 c 의 목록에서 아직 쓰지 않은 과목 [{ at: 몇째 묶음, x: 목록의 과목, key, code, name, credits, general: 교양인가, own: 내 전공 과목인가, no: 로드맵에 넣지 못하는 까닭 }].
   *  no: "" 넣을 수 있다, "used" 이미 수강해서 전공이나 교양, 다른 과정에 썼다, "closed" 남은 학기에 안 열린다, "other" 그 밖(대학원 과목, 이미 수강했는데 인정되지 않는 과목) */
  const certList = (c) => recall(c, "목록", () => {
    const out = new Map(), had = new Set(c.groups.flatMap((g, at) => g.courses.filter((x) => c.sums[at].codes.has(x.code)).flatMap((x) => x.keys)));
    c.groups.forEach((g, at) => { for (const x of g.courses) {
      const code = liveCode(x.code, { courses: g.courses }), key = same(code), b = [1, 2, "S", "W"].map((h) => byCode[h].get(key)).find(Boolean), { name, credits, cls } = info(code, x);
      if (x.keys.some((k) => had.has(k)) || (out.has(key) && !out.get(key).no)) continue;
      const no = [key, ...x.keys].some((k) => taken.has(k)) ? (c.busy.has(x.code) ? "used" : "other") : !within(code) ? "closed" : barred.has(key) || (b && b.program && b.program !== "학사") ? "other" : "";
      out.set(key, { at, x, key, code, name, credits: credits || RM_SLOT, general: cls === "교양", own: Boolean(b) && picks.some((p) => ownCourse({ code, cls, dept: b.dept, key }, p.program, p.version, same, p.role)), no });
    } });
    return [...out.values()];
  });
  /** 그 가운데 로드맵에 넣을 수 있는 것: 열쇠 → 과목. 입학한 뒤 목록에 들어온 과목은 없으면 못 채울 때만 넣는다(인정되는지 학교에 확인해야 한다) */
  const certPool = (c) => recall(c, "과목", () => {
    const all = certList(c).filter((m) => !m.no), sure = all.filter((m) => !m.x.later);
    return new Map((sure.length < all.length && certCan(c, certAdd(c, c, []), sure) ? sure : all).map((m) => [m.key, m]));
  });
  /** 먼저 수강할 조건이 남은 묶음 [{ c: 과정, at: 몇째 묶음, group: 먼저 수강할 묶음(다른 과목으로 채우는 조건이면 없다), count, text }](certificates.json 의 prior, 디자인 290판) */
  const certPrior = certs.flatMap((c) => c.groups.flatMap((g, at) => (g.prior ? [{ ...g.prior, c, at }] : [])));
  let certSat = []; // 학기가 정해진 과정의 과목 [{ c: 과정, m: certPool 의 과목, at: 학기 차례 }]. 그런 조건이 있을 때만 쓴다
  /** 과정 하나의 과목 m 을 학기 i 에, y 를 학기 k 에 두면 먼저 수강할 조건의 차례에 어긋나나 */
  const certCross = (c, m, i, y, k) => certPrior.some((p) => p.c === c && ((m.at === p.at && y.at === p.group && i <= k) || (y.at === p.at && m.at === p.group && k <= i)));
  /** 먼저 수강할 조건이 남은 묶음에서만 고르는 자리 x(certFit 의 꼴)인가. 조건이 되는 자리들 다음에 둔다 */
  const certLate = (x) => certPrior.some((p) => p.c === x.c && p.group != null && x.ms.every((m) => m.at === p.at));
  /** 그런 자리를 둘 수 있는(credits 학점이 남은) 마지막 학기 차례, 없거나 그런 자리가 아니면 null. 조건이 되는 자리를 둘 때 이 학기를 남긴다 */
  const certLast = (x, credits = 0) => (certLate(x) ? terms.reduce((last, t, i) => (t.credits + credits <= t.cap && certFit([{ ...x, at: i }]) ? i : last), null) : null);
  /** 남은 과목으로 과정 c 를 못 채우는 까닭 [certMissed 의 reason, of?](라이팅 12/31): 이 과정만 넣으면 찬다(다른 요건에 쓴다) → 내 전공이 아닌 과목이 없다 → 꼭 들을 과목이 안 열린다 → 이미 수강한 과목을 다른 데 썼다 → 그 밖 */
  const certWhy = (c) => {
    const now = certAdd(c, c, []), any = { ...now, own: false }, pool = [...certPool(c).values()], used = certList(c).filter((m) => m.no === "used");
    const [must, ...more] = certList(c).filter((m) => m.no === "closed" && c.groups[m.at].each && !m.x.later);
    if (certCan(c, now, pool)) return ["shared"];
    if (certCan(c, any, pool)) return ["own"];
    if (must && certCan(c, any, [...pool, ...used, must, ...more])) return ["not_offered", { name: `${must.name}${more.length ? ` 외 ${more.length}과목` : ""}`, reasonText: RM_REASON.not_offered(), with: null }];
    return [certCan(c, now, [...pool, ...used]) ? "shared" : certCan(c, any, [...pool, ...used]) ? "own" : "few"];
  };
  /** 과정마다 지금까지 쓴 것에 로드맵에 넣은 과목(but 은 빼고)까지 센 모습 → Map(과정 → certAdd 의 답과 laps: 전공과 더 겹칠 수 있는 학점, used: 센 로드맵 과목의 열쇠).
   *  한 과목은 한 과정에만 센다. 그 과정 때문에 넣은 것 → 전공도 교양도 아닌 것 → 교양(학부대학의 과정만) → 전공과 겹치는 것 차례다 */
  const certNow = (but = null) => {
    const busy = new Set(trackRows.flatMap((x) => [...x.picked])), out = new Map();
    for (const c of certs) {
      const pool = certPool(c), used = new Set(), mine = (id) => (w) => w.program === id;
      const rank = (it) => (it.why.some(mine(c.id)) ? 0 : it.cls === "교직" || certs.some((x) => it.why.some(mine(x.id))) ? -1 : it.major.size ? 3 : it.cls !== "교양" ? 1 : c.ge ? 2 : -1);
      let now = certAdd(c, c, []), { laps } = c;
      for (const { m, it, r } of [...items].filter(([k]) => pool.has(k) && !busy.has(k) && !(but && but.has(k))).map(([k, it]) => ({ m: pool.get(k), it, r: rank(it) })).filter((x) => x.r >= 0).sort((a, b) => a.r - b.r)) {
        const next = certAdd(c, now, [m]);
        if (certSize(next) >= certSize(now) || (r === 3 && (m.credits > laps || picks.some((p) => it.major.has(p.program.id) && sharesNone(p))))) continue;
        now = next;
        busy.add(m.key);
        used.add(m.key);
        if (r === 3) laps -= m.credits;
      }
      out.set(c, { ...now, laps, used });
    }
    return out;
  };
  const certRest = (c) => [...certPool(c).values()].filter((m) => !items.has(m.key)); // 아직 로드맵에 없는 것
  const certSrc = (c, ms) => ms.map((m) => ({ code: m.code, name: m.name, credits: m.credits, cls: m.general && c.ge ? "교양" : "일선" }));
  const certPut = (c, m) => {
    add(m.code, { program: c.id, row: String(m.at), name: c.name }, m.x, null, 3, Boolean(m.x.later));
    const it = items.get(m.key);
    it.credits = it.credits || m.credits; // 연 적이 없어 학점을 모르는 과목은 자리의 학점으로 본다
    if (m.general && c.ge) geKeys.add(m.key); else it.cls = "일선";
  };
  /** 사용자가 누른 학기에 있던 과정 c 의 자리 → { kind, row }, 없으면 null */
  const certTap = (c, m, { near }) => {
    const hits = near && opts.trace ? [...opts.trace.slotAt].filter(([, v]) => terms[v.at].term === near).map(([k]) => k.split("|")).filter((k) => k[1] === c.id) : [];
    const hit = hits.find((k) => parseInt(k[2], 10) === m.at) || hits.find((k) => (k[2] === "own") === !m.own) || hits[0];
    return hit ? { kind: hit[0], row: hit[2] } : null;
  };
  /** 사용자가 자리에서 고른 과목 m 을 과정 c 에 넣는다(보탬이 되면). 나중에 고른 과목은 없는 것으로 보고 잰다(update295): 먼저 고른 1학점 과목이 나중에 고른 3학점 과목 때문에 빠지지 않게 */
  const certTake = ({ c, m, tap }) => {
    const turn = [...news.keys()], now = certNow(new Set(turn.slice(turn.indexOf(m.key) + 1))).get(c), row = tap ? tap.row : String(m.at);
    if (certSize(certAdd(c, now, [m])) >= certSize(now)) return false;
    certPut(c, m);
    certKeys.add(m.key);
    took.set(m.key, { program: c.id, row });
    altSrc.set(m.key, lazily({ program: c.id, row, group: null }, () => { const rest = certNow(new Set([m.key])).get(c); return certSrc(c, [...certPool(c).values()].filter((x) => certSize(certAdd(c, rest, [x])) < certSize(rest))); })); // 바꿀 과목: 그 과목만 빼고 본다
    return true;
  };
  /** 자리에서 고른 과목들을 과정에. 누른 자리의 과정이 먼저다. 교양 과목은 교양 자리에서 골랐을 수 있어, 과정의 일반선택 자리를 눌렀을 때와 교양 줄들이 쓰지 않은 다음(all)에만 */
  const certPicks = (all) => {
    for (const [k, pair] of news) if (!pair.fromKey && !items.has(k)) certs.filter((c) => certPool(c).has(k)).map((c) => ({ c, m: certPool(c).get(k) })).map((x) => ({ ...x, tap: certTap(x.c, x.m, pair) }))
      .filter(({ m, tap }) => all || !m.general || (tap && tap.kind === "free")).sort((a, b) => Number(!a.tap) - Number(!b.tap)).some(certTake);
  };
  certPicks(false);
  /** 전공 p 가 고를 과목들(열쇠, 고르는 차례)에서 과정에도 쓸 과목의 차례: 전공과 겹칠 수 있는 만큼은 맨 앞(-1), 나머지는 일반선택으로 쓰게 맨 뒤(1). 자리에서 과목을 골라도 전공이 고르는 것이 바뀌지 않게 고른 과목은 빼고 센다 */
  const certLean = (p, keys) => {
    const out = new Map();
    for (const [c, now] of certs.length ? certNow(certKeys) : []) if (certSize(now)) {
      let laps = sharesNone(p) ? 0 : now.laps;
      for (const k of keys) {
        const m = certPool(c).get(k);
        if (!m || out.has(k)) continue;
        const lap = m.credits <= laps;
        out.set(k, lap ? -1 : 1);
        if (lap) laps -= m.credits;
      }
    }
    return out;
  };
  /** 학기 i 의 과목들 → { key, sits(편람 과목들): 그 과목들까지 함께 시간이 맞나 }. more: 외국어 진행 강좌로 더 넣어 볼 과목 { at: 학기 차례, key, c: 편람 과목 }. 같은 것을 여러 번 물어서 기억해 둔다 */
  const certAt = (i, more) => {
    const t = terms[i], add = more && more.at === i ? more : null, cs = [...company(i, add && add.key).fit, ...(add ? [add.c] : [])];
    const key = [t.term, ...cs.map((c) => (bookOf(t).get(same(c.id)) === c ? c.id : `${c.id}:${c.sections.map((x) => x.no)}`)).sort()].join("|");
    return { key, sits: (xs) => recall(basis, `${key}+${xs.map((c) => c.id).sort()}`, () => fits([...cs, ...xs], t.half)) };
  };
  /** 자리들 xs([{ c: 과정, now: 자리를 두기 전 모습, ms: 고를 수 있는 과목, need: 채워야 할 학점, at: 둔 학기 차례나 null }])에 서로 다른 과목을 하나씩 댈 수 있나(그 학기에 열리고, 거기 있는 과목들과 시간이 맞고, 학점이 모자라지 않고,
   *  묶음의 상한 안에서, 먼저 수강할 조건의 차례대로). but: 보지 않을 조건("prereq" 차례, "clash" 시간), more: certAt 의 것 */
  const certFit = (xs, but = "", more = null) => {
    const rooms = new Map(xs.map(({ c, now }) => [c, c.groups.map((g, i) => ({ n: (g.max_count ?? Infinity) - now.sums[i].n, credits: (g.max_credits ?? Infinity) - now.sums[i].credits }))])), used = new Set(terms.flatMap((t) => t.extra.map((x) => x.key))), sat = [...certSat];
    const near = new Map(), looks = new Map(), look = (i) => looks.get(i) || looks.set(i, certAt(i, more)).get(i); // near: 학기 차례 → 그 학기의 자리들에 댄 편람 과목
    const timed = (m, i) => (i == null || but === "clash" || (more && more.key === m.key) ? null : bookOf(terms[i]).get(m.key)); // 편람에 없어 시간을 모르는 과목은 막지 않는다
    const able = (ms, i) => (i == null ? ms : but === "clash" ? ms.filter((m) => openIn(m.code, terms[i])) : recall(ms, look(i).key, () => ms.filter((m) => openIn(m.code, terms[i]) && (!timed(m, i) || look(i).sits([timed(m, i)])))));
    const can = xs.map((x) => ({ c: x.c, at: x.at ?? null, room: rooms.get(x.c), ms: able(x.ms, x.at ?? null).filter((m) => m.credits >= x.need) })).sort((a, b) => a.ms.length - b.ms.length);
    const put = (i) => i === can.length || can[i].ms.some((m) => {
      const { c, at, room } = can[i], cap = room[m.at], was = { ...cap }, beside = near.get(at) || [], book = timed(m, at);
      if (used.has(m.key) || cap.n < 1 || cap.credits < m.credits || (but !== "prereq" && at != null && sat.some((y) => y.c === c && y.at != null && certCross(c, m, at, y.m, y.at))) || (book && beside.length && !look(at).sits([...beside, book]))) return false;
      used.add(m.key);
      sat.push({ c, m, at });
      if (book) near.set(at, [...beside, book]);
      cap.n -= 1;
      cap.credits -= m.credits;
      if (put(i + 1)) return true;
      used.delete(m.key);
      sat.pop();
      near.set(at, beside);
      Object.assign(cap, was);
      return false;
    });
    return put(0);
  };
  const certHeld = []; // 앞 과정들의 자리(certFit 의 꼴). 과목 하나는 한 과정에만 쓰니 함께 본다
  /** 과정 c 에 더 들을 만큼의 자리 [{ c, now, row, group: 묶음 이름이나 null, ms: 고를 수 있는 과목, need: 채워야 할 학점, nth: 그 줄의 몇째 자리 }], 못 채우면 null. 모자란 묶음의 것부터 두고, 나머지 학점은
   *  더 셀 수 있는 묶음 모두에서 고른다. 학점이 큰 과목부터 고르는 것으로 본다. 내 전공 과목만으로 채우게 되면 자리 하나는 내 전공이 아닌 과목만 */
  const certSeats = (c, now, ms) => {
    const out = [], others = (xs) => xs.filter((m) => !m.own);
    let ok = true;
    const cut = (row, group, xs, n, credits) => {
      const sizes = xs.map((m) => m.credits).sort((a, b) => b - a), least = sizes[sizes.length - 1];
      let k = 0, rest = credits;
      for (let sum = 0; k < sizes.length && (k < n || sum < credits); k++) sum += sizes[k];
      for (let i = 0; i < k; i++) {
        const need = Math.min(sizes[i], rest - (k - 1 - i) * least);
        out.push({ c, now, row, group, ms: xs, need, nth: i });
        rest -= need;
      }
      ok = ok && k >= n && rest <= 0;
    };
    now.lacks.forEach(([n, credits], i) => cut(String(i), c.groups[i].name || null, ms.filter((m) => m.at === i), n, credits));
    const wide = ms.filter((m) => { const g = c.groups[m.at], s = now.sums[m.at], [n, credits] = now.lacks[m.at]; return s.n + n < (g.max_count ?? Infinity) && s.credits + credits + m.credits <= (g.max_credits ?? Infinity); });
    const rest = now.left - now.lacks.reduce((n, x) => n + x[1], 0);
    if (rest > 0) cut("all", null, wide, 0, rest);
    if (now.own && out.every((s) => s.ms.some((m) => m.own))) {
      const s = [...out].reverse().find((x) => others(x.ms).some((m) => m.credits >= x.need)), own = { row: "own", group: "내 전공이 아닌 과목", nth: 0 };
      if (s) Object.assign(s, own, { ms: others(s.ms) }); else cut(own.row, own.group, others(wide), 1, 0);
    }
    return ok && certFit([...certHeld, ...out]) ? out : null;
  };
  /** 교양 줄 g 의 자리 s 를 과목 m 으로 채우면 g 는 남은 자리로 다 차고, g 의 자리를 세던 더 넓은 줄들도 모자라지 않나 */
  const certFills = (g, s, m) => {
    const down = (xs) => xs.sort((a, b) => b - a), rest = down(g.slots.filter((x) => x !== s && !x.cert).map((x) => x.credits)), [, sizes] = fillOf([[g, g.got]], null, true).toFill([m]); // 이론과 실험이 한 자리라 과목 수가 아니라 자리의 수로 견준다(update301)
    if (sizes.length > rest.length || down([...sizes]).some((x, i) => x > rest[i])) return false;
    return geRows.every((h) => {
      if (h === g || !(h.cover || []).some((x) => x.slot === s)) return true;
      const [was, now] = [h.cover, h.cover.map((x) => (x.slot === s ? { choices: [m.code], credits: m.credits, row: null } : x))].map((xs) => [...heard(h), ...coverFor(h, xs), ...h.english.filter((st) => st.counted).map(asHeard)]);
      return seatsLeft(h, now).length <= seatsLeft(h, was).length && sumOf(seatsLeft(h, now)) <= sumOf(seatsLeft(h, was)) && asksLeft(h, now).length <= asksLeft(h, was).length;
    });
  };
  /** 자리들을 둔다. 학부대학의 과정은 교양과 겹치니 그 과목이 드는 교양 줄의 자리를 이 과정의 자리로 바꾸고, 그런 자리가 없으면 교양 총 학점의 자리로, 그것도 없으면 일반선택 자리로 둔다 */
  const certLay = (c, seats) => {
    for (const seat of seats) {
      const lay = (s, mark) => {
        const row = `${seat.row}${mark}`, xs = seat.ms, nth = Math.min(seat.nth, xs.length - 1), grades = xs.map((m) => gradeOf(m.code)).sort((a, b) => a - b);
        const key = `${c.id}|${row}`, src = altSrc.get(key) || { program: c.id, row, group: seat.group, cands: [], codes: [] };
        for (const m of certSrc(c, xs)) if (!src.codes.includes(m.code)) { src.codes.push(m.code); src.cands.push(m); } // 한 줄의 자리들은 화면에서 하나로 합쳐진다
        altSrc.set(key, src);
        const credits = Math.max(seat.need, Math.min(...xs.map((m) => m.credits))); // 고를 과목의 학점이다(디자인 287판). 남은 교양 학점보다 크면 넘는 만큼 일반선택을 쓴다
        lead.set(Object.assign(s, { program: c.id, row, name: c.name, credits, options: src.codes, cert: true }), { code: "", name: "", grade: grades[nth], any: src.codes, seat });
        return s;
      };
      const narrow = (keep) => { const xs = c.ge ? seat.ms.filter((m) => m.general && keep(m)) : []; return xs.length && certFit([...certHeld, ...seats.map((x) => (x === seat ? { ...x, ms: xs } : x))]) ? xs : null; }; // 다른 자리에 댈 과목이 남나까지 본다
      const [fit] = (c.ge ? geRows : []).flatMap((g, i) => (waysOf(g, []) ? [] : [...new Map((g.slots || []).filter((x) => !x.cert).map((x) => [x.credits, x])).values()]).flatMap((s) => { // 갈래로 고르는 줄은 바꾸지 않는다. 학점이 같은 자리는 하나만 본다
        const xs = narrow((m) => poolHas(g.pool, m.code, same) && certFills(g, s, m));
        return xs ? [{ g, i, s, xs }] : [];
      })).sort((a, b) => b.xs.length - a.xs.length);
      const room = geTotal && !fit ? geTotal.left - sumOf(slots.filter((s) => s.kind === "ge").map((s) => s.credits)) - sumOf([...items.values()].filter((it) => it.cls === "교양").map((it) => it.credits)) : 0, wide = room > 0 ? narrow(() => true) : null;
      if (fit) {
        const [m] = seat.ms = fit.xs; // 첫 과목을 고른 셈으로 다음 자리를 본다
        fit.g.got = plus(fit.g.got, m);
        Object.assign(laid.find((x) => x.slot === fit.s), { choices: [m.code], credits: m.credits, row: null });
        lay(fit.s, `*${fit.i}`);
      } else if (wide) {
        seat.ms = wide;
        slots.push(lay({ kind: "ge" }, "*"));
      } else slots.push(lay({ kind: "free" }, ""));
    }
    certHeld.push(...seats);
  };
  // 몇 중 몇 전공 줄은 다 들어야 하는 과목을 모두 넣은 뒤에, 목록이 짧은 줄부터 고른다(update190): '통계학 1과목'이 든 '전공선택 18학점'처럼 한 줄이 다른 줄 안에 들면 이미 넣은
  // 과목을 두 줄에 같이 세고, 함께 셀 수 없는 줄이 쓴 과목은 되도록 고르지 않는다(evaluateProgram 이 그 과목을 두 줄에서 다 '확인 필요'로 본다)
  const both = (a, b) => { // 두 줄(같은 과정)에 한 과목을 함께 셀 수 있나
    if (counting(a, b)) return true;
    const A = rowKeys(a, same), B = rowKeys(b, same);
    return (inside(A, B) || inside(B, A)) && (!(a.extra || b.extra) || KIND[a.type] === KIND[b.type]);
  };
  for (const x of chooses) x.size = rowKeys(x.d, same).size;
  const tracked = new Set([...trackRows.flatMap((x) => [...x.picked]), ...certKeys]); // 트랙과 교과인증과정에 고른 과목은 일반선택이라 전공 줄이 다시 쓰지 않는다(지속가능기술전공의 창의연구, update246)
  for (const [at, { r, d, why, majorOf, defs, left, grouped, unsure }] of chooses.sort((a, b) => a.size - b.size).entries()) {
    /** 비슷한 과목이 있어야 차는 줄이 뒤에 있나(update267): 이 과목을 넣으면 그 줄이 못 찬다. 체육교육과 이론 전공필수의 두 줄에 스포츠심리학과 운동학습 및 제어가 하나씩 있다 */
    const robs = (m) => (twinSets.get(why.program) || []).some(({ keys, most }) => keys.includes(same(m.code)) && most === 1 && chooses.slice(at + 1).some((y) => y.why.program === why.program && !y.grouped
      && y.left.some((x) => keys.includes(same(x.code))) && !y.left.some((x) => same(x.code) === same(m.code)) && y.left.filter((x) => !keys.includes(same(x.code)) && !taken.has(same(x.code)) && !barred.has(same(x.code)) && !avoid.has(same(x.code)) && within(x.code)).length < lackOf(y.r).count));
    /** 이미 넣은 과목: 이 줄에도 같이 세면 -1, 함께 셀 수 없는 줄이 쓴 것이면 1 */
    const usedBy = (m) => {
      const others = ((items.get(same(m.code)) || {}).why || []).filter((w) => w.program === why.program && w.row !== d.id).map((w) => defs.get(w.row)).filter(Boolean);
      return !others.length ? 0 : others.every((o) => both(o, d)) ? -1 : 1;
    };
    const inRow = new Set(left.map((m) => same(m.code)));
    /** 바꾼 과목의 자리(update228): 새 과목은 맨 앞(옛 과목이 이 줄에 있을 때만. 옛 과목이 다른 줄 때문에 어차피 들어 있으면 바꿀 것이 없다), 옛 과목은 맨 뒤 */
    const id = `${why.program}|${why.row}`, mine = (x) => (homeOfKey(x.fromKey) ?? id) === id; // 옛 과목을 고른 줄이 따로 있으면(전공 학점을 채운 전선이 이 줄 목록에도 있다) 그 줄에서 바꾼다(update231)
    const swapOf = (k, used) => { const x = news.get(k); return x && x.fromKey && inRow.has(x.fromKey) && mine(x) && !items.has(x.fromKey) && used <= 0 ? -1 : olds.has(k) ? 1 : 0; };
    const entries = left.filter((m) => !taken.has(same(m.code)) && !barred.has(same(m.code)) && !tracked.has(same(m.code)))
      .map((m) => ({ m, o: offerOf(m.code), pre: lacking(m.code).length, no: upTo(m.code).some((k) => avoid.has(k)) || robs(m) || ousts(why.program, m.code), out: !within(m.code), used: usedBy(m) })); // 다시 안 열리는 것(closed)과 요즘 열린 적이 없는 것(update186), 남은 학기에 안 열리는 것과 필수 선이수를 새로 들어야 하는 것(update187)은 뒤로
    let lean = new Map(); // 교과인증과정에도 쓸 과목(certLean, update289)
    const leanOf = (x) => lean.get(same(x.m.code)) || 0;
    const byNature = (a, b) => Number(a.no) - Number(b.no) || Number(b.used < 0) - Number(a.used < 0) || Number(Boolean(a.m.closed)) - Number(Boolean(b.m.closed)) || Number(a.out) - Number(b.out) || Number(!opens(a.o)) - Number(!opens(b.o)) || Number(!a.o) - Number(!b.o)
        || leanOf(a) - leanOf(b) || Number(a.used > 0) - Number(b.used > 0) || Number(a.pre > 0) - Number(b.pre > 0) || nthOf(a.m.code) - nthOf(b.m.code) || (a.o && b.o ? (a.o.grade || 9) - (b.o.grade || 9) : 0) || String(a.m.code).localeCompare(String(b.m.code));
    if (certs.length) lean = certLean(picks.find((p) => p.program.id === why.program), [...entries].sort(byNature).map((x) => same(x.m.code)));
    const natural = [...entries].sort(byNature), swapped = new Map(entries.map((x) => [x.m, swapOf(same(x.m.code), x.used)]));
    const list = [...entries].sort((a, b) => swapped.get(a.m) - swapped.get(b.m) || byNature(a, b)).map((x) => x.m);
    const parts = grouped ? ((d.extra && d.extra.groups) || []).filter((g) => !g.cond && !g.also && !g.off).map((g) => ({ name: g.name || g.field || null, pool: rowPool({ extra: { groups: [g] } }, same) })) : [];
    const lack = lackOf(r), alone = list.filter((m, i) => !crowded(why.program, m.code, null, (k) => chosen(k) || list.slice(0, i).some((x) => same(x.code) === k))); // 비슷한 과목은 인정하는 만큼만, 앞의 것부터(update267)
    const { picked, short } = grouped ? groupPicks(r, d, alone, same) : { picked: alone, short: false };
    // 덧붙은 분야(also) 가운데 이 과목이 빠지면 모자라는 것: 대신 넣을 과목도 그 분야에서만 고른다
    const extras = grouped ? ((d.extra && d.extra.groups) || []).filter((g) => g.also && !g.cond && !g.off).map((g) => ({ g, pool: rowPool({ extra: { groups: [{ ...g, also: false }] } }, same) })) : [];
    const needs = (m) => extras.filter(({ g, pool }) => {
      if (!poolHas(pool, m.code, same)) return false;
      const xs = [...(r.taken || []), ...picked.filter((x) => x !== m)].filter((x) => poolHas(pool, x.code, same));
      return xs.length < (g.min_count ?? (g.min_credits == null ? 1 : 0)) || xs.reduce((n, x) => n + (Number(x.credits) || RM_SLOT), 0) < (g.min_credits || 0);
    });
    for (const m of picked) {
      if (!grouped && lack.count <= 0 && lack.credits <= 0 && !keeps(same(m.code), id)) break;
      const k = same(m.code), G = parts.find((x) => poolHas(x.pool, m.code, same)), only = needs(m);
      if (swapped.get(m) < 0) took.set(k, { program: why.program, row: why.row });
      if (!altSrc.has(k)) altSrc.set(k, { program: why.program, row: why.row, group: G ? G.name : null, cands: natural.map((x) => x.m).filter((x) => (!G || poolHas(G.pool, x.code, same)) && only.every((y) => poolHas(y.pool, x.code, same))) });
      add(m.code, why, m, majorOf, 1, unsure);
      lack.count -= 1;
      lack.credits -= Number(m.credits) || RM_SLOT;
    }
    if (short || (!grouped && (lack.count > 0 || lack.credits > 0))) tell(why);
  }
  // 교양 총 학점 줄이 없는 주전공(식품영양학과, 의류학과, 자유전공학부 같은 것)은 판에 적힌 교양 이수 학점에서 얻은 교양을 뺀 만큼(gradView 의 geLeft, update186)
  if (!geTotal && picks && picks[0] && picks[0].geLeft > 0) geTotal = { program: picks[0].program.id, row: null, name: "교양", left: picks[0].geLeft };
  // 교양 줄의 자리(update186): 좁은 줄부터 자리를 두고, 이미 넣은 교양 과목과 안에 든 좁은 줄의 자리는 넓은 줄에서 다시 세지 않는다. 요건 셈에서도 한 줄의 목록이 다른 줄에
  // 다 들면 두 줄에 같이 센다(evaluateProgram). 첨단융합학부 '수학·과학·컴퓨팅 20학점' 안의 과학 두 분야와 컴퓨팅, 자연대 '과학 16학점' 안의 통계학과 실험이 그렇다
  // 과정이 달라도 한 과목이 두 줄을 다 채운다(update263: 인문대학 전공 둘의 제2외국어와 소그룹 고전원전읽기, 주전공의 외국어). 과정이 다르면 넓은 줄이 세지 않는 과목이 좁은 줄에 들지 않을 때만
  const insideOf = (a, g) => a !== g && poolInside(a.pool, g.pool, same) && (a.program === g.program || [...g.pool.off].every((k) => !poolHas(a.pool, k, same)));
  for (const g of geRows) g.in = geRows.filter((x) => insideOf(x, g)).length;
  const narrow = geRows.map((x, i) => [x, i]).sort((a, b) => a[0].in - b[0].in || a[1] - b[1]).map(([x]) => x); // 좁은 줄부터
  takePicks(); // 트랙 자리에서 고른 것(학생자율연구)은 위에서 먼저 넣었다
  // 필수 선이수가 로드맵에 없으면 같이 넣는다(update187): 그 과목을 안 들으면 뒤 과목을 수강 신청할 수 없다(전기·정보공학부 기초회로이론 및 실험 ← 물리학 2).
  // 남은 교양 줄에 드는 과목이면 그 줄을 채우는 과목으로(갈래로 고르는 줄이면 그 과목이 든 갈래를 다, 아니면 그 과목과 실험·연습), 아니면 이름이 '필수 선이수로 넣은 과목'인 과목으로.
  // 넣은 과목의 선이수도 따라간다(items 를 도는 동안 더한 과목도 돈다)
  const listedNames = new Map((picks || []).flatMap((x) => (x.version && x.version.requirements) || []).flatMap(rowCourses).map((c) => [same(c.code), c]));
  const tied = new Set(); // 필수 선이수와 그때 같이 넣은 연습, 실험, 갈래의 과목(update233), 외국어 진행 강좌의 전공 조건을 채울 하나뿐인 과목(update234): 다른 과목으로 바꿔도 도로 들어온다
  const addNeeds = () => {
    for (const it of items.values()) for (const g of lacking(it.code)) {
      if (g[0].any != null && g.length === 1) continue; // '이에 준하는 과목'도 되는 것이라 없다고 넣지는 않는다
      const held = (w) => w.codes.filter((c) => taken.has(same(c))).length;
      const ways = g.map((p) => ({ code: liveCode(p.code, {}), p })).filter(({ code, p }) => !barred.has(same(p.code)) && opens(offerOf(code)) && info(code, listedNames.get(same(p.code))).name !== code).map(({ code, p }) => {
        const row = geRows.filter((x) => poolHas(x.pool, p.code, same)).sort((a, b) => a.in - b.in)[0] || null;
        const way = row && ((row.d.extra && row.d.extra.paths) || []).filter((w) => w.codes.some((c) => same(c) === same(p.code))).sort((a, b) => held(b) - held(a))[0];
        return { code, row, way: way || null, held: way ? held(way) : 0 };
      }).sort((a, b) => Number(!within(a.code)) - Number(!within(b.code)) || Number(!alive(a.code)) - Number(!alive(b.code)) || Number(!a.row) - Number(!b.row) || b.held - a.held);
      if (!ways.length) continue;
      const { code, row, way } = ways[0], from = it.why[0] || {}, pick = (picks || []).find((x) => x.program.id === from.program), name = info(code, listedNames.get(same(code))).name;
      const lab = row && !way ? (row.r.missing || []).filter((m) => same(m.code) !== same(code) && theoryOf(m.name) === theoryOf(name)) : [];
      for (const c of way ? way.courses : [{ code }, ...lab]) {
        const live = liveCode(c.code, row ? row.d : {}), known = listedNames.get(same(live)) || {};
        const b = [1, 2, "S", "W"].map((h) => byCode[h].get(same(live))).find(Boolean);
        const own = !row && b && pick && ownCourse({ code: live, cls: b.cls, dept: b.dept, key: same(live) }, pick.program, pick.version, same, pick.role);
        add(live, row ? row.why : { program: from.program, row: null, name: "필수 선이수로 넣은 과목" }, { name: c.name || known.name, credits: c.credits ?? known.credits, cls: row ? "교양" : null }, own ? pick.program.id : null, it.tier, it.unsure && !row);
        if (row) geKeys.add(same(live));
        tied.add(same(live));
      }
    }
  };
  addNeeds();
  if ([...news].some(([k, pair]) => !pair.fromKey && !items.has(k))) { // 필수 선이수로 들어온 과목(컴퓨터의 개념 및 실습)까지 세어야 자리에 드는 과목이 있다(update281)
    takePicks();
    addNeeds();
  }
  // 한도를 두고 인정하는 다른 학과 과목(accept, update238)은 로드맵이 먼저 고르지 않는다. 학과의 전선 대신 넣을 과목으로, 한도가 남은 만큼만 내놓는다
  const guests = new Map(); // '과정|열쇠' → { a: 규칙, part: 그 부분, c: 편람의 과목 }. 인정 과목이 아니거나, 고른 과정 가운데 하나가 제 과목으로 세거나 졸업 학점으로도 인정하지 않으면(uncounted) null
  const guestOf = (p, k) => {
    const id = `${p.program.id}|${k}`;
    if (!guests.has(id)) {
      const c = [1, 2, "S", "W"].map((h) => byCode[h].get(k)).find(Boolean), x = c && { code: c.id, cls: c.cls, dept: c.dept, key: k, term: opts.from };
      const hit = c && acceptRules(p.version, p.role, same).flatMap((a) => a.parts.filter((part) => part.main !== true).map((part) => ({ a, part, c }))).find(({ part }) => part.has(x, k));
      guests.set(id, hit && !forGuests(x, p.program, p.role) && !picks.some((q) => ownCourse(x, q.program, q.version, same, q.role) || uncountedRow(x, k, q.version, q.role, same)) ? hit : null);
    }
    return guests.get(id);
  };
  /** 과정 p 의 인정 과목 g 가 한도에 드나: 이미 들은 것과 로드맵에 넣은 것(out 은 빼고)까지 더해서. 내용이 같은 과목(twins)을 들었거나 넣었으면 안 된다 */
  const roomFor = (p, g, out = null) => {
    const had = ((p.accepted && p.accepted.get(g.a.id)) || { taken: [] }).taken.filter((x) => !x.word).map((x) => [g.a.parts[x.part], x.credits]);
    const put = [...items].filter(([k, it]) => k !== out && it.major.has(p.program.id)).map(([k, it]) => [guestOf(p, k), it.credits]).filter(([x]) => x && x.a === g.a).map(([x, n]) => [x.part, n]);
    const all = [...had, ...put, [g.part, Number(g.c.credit) || 0]], fits = (xs, { max, count }) => (max == null || xs.reduce((n, x) => n + x[1], 0) <= max) && (count == null || xs.length <= count);
    return fits(all, g.a) && fits(all.filter(([x]) => x === g.part), g.part) && !(g.a.twins.get(same(g.c.id)) || []).some((k) => taken.has(k) || (k !== out && items.has(k)))
      && !ousts(p.program.id, g.c.id) && ![...g.a.twins].some(([k, ys]) => ys.includes(same(g.c.id)) && k !== out && items.has(k) && items.get(k).major.has(p.program.id)); // 짝의 뒤 과목이어도: 넣으면 앞 과목이 빠진다
  };
  /** 전공 학점 줄 f 에 넣을 수 있는 인정 과목들(권장 학년, 번호 차례). 한 부분이 RM_GUESTS 과목을 넘게 인정하면(자연과학대학 전공 과목 전체) 번호로 적힌 것만 */
  const guestsFor = (f) => {
    if (f.own || (f.cls && !f.cls.includes("전선"))) return [];
    const book = new Map([1, 2].flatMap((h) => basis[h] || []).filter((c) => c.cls !== "교양" && (!c.program || c.program === "학사")).map((c) => [same(c.id), c])), found = new Map();
    for (const a of acceptRules(f.pick.version, f.pick.role, same)) for (const part of a.parts) {
      const hits = [...book].filter(([k, c]) => part.has({ code: c.id, cls: c.cls, dept: c.dept, key: k, term: opts.from }, k));
      for (const [k, c] of hits) if ((hits.length <= RM_GUESTS || part.lists(k)) && !taken.has(k) && !f.not.has(k) && !f.but.has(k) && !barred.has(k) && guestOf(f.pick, k)) found.set(k, c);
    }
    const grade = (c) => (offerOf(c.id) || {}).grade || 9;
    return [...found.values()].sort((a, b) => grade(a) - grade(b) || String(a.id).localeCompare(String(b.id)));
  };
  // 전공 학점 채우기: 그 과정 학과의 전선(작년 편람 두 학기)을 권장 학년 차례로(사용자 12/2 '전선은 과목'). 확실한 줄이 먼저다: 그 줄이 고른 과목에는 '확인 필요'를 달지 않는다(update234)
  for (const f of [...fills].sort((a, b) => Number(a.unsure) - Number(b.unsure))) {
    // 전선만 세는 줄(전공선택 30학점)은 넣은 전선만 뺀다(update190. 전에는 전필까지 빼서 전선이 거의 안 들어갔다)
    const planned = [...items.entries()].filter(([k, it]) => it.major.has(f.program) && !f.not.has(plainCode(k)) && !f.but.has(k) && (!f.cls || f.cls.includes(it.cls))).map(([, it]) => it).reduce((s, it) => s + it.credits, 0);
    // 넣은 과목 때문에 인정에서 빠지는 다른 학과 과목(ousts)의 학점은 다시 채운다(update267)
    const lost = () => (f.own || (f.cls && !f.cls.includes("전선")) ? 0 : [...new Set([...items].flatMap(([k, it]) => (it.major.has(f.program) && rivals.get(`${f.program}|${k}`)) || []))].reduce((s, x) => s + x.credits, 0));
    let need = f.need - planned + lost();
    if (need <= 0 || !f.pick) continue;
    const pool = new Map();
    for (const h of [1, 2]) for (const c of basis[h] || []) {
      const key = same(c.id), ks = Array.from({ length: same.times ? same.times(c.id) : 1 }, (_, i) => same(nthCode(c.id, i + 1)));
      if (c.cls !== "전선" || ks.some((k) => pool.has(k)) || f.not.has(key) || barred.has(key) || (c.program && c.program !== "학사")) continue;
      if (!ownCourse({ code: c.id, cls: c.cls, dept: c.dept, key }, f.pick.program, f.pick.version, same, f.pick.role)) continue;
      // 여러 학기 수강하는 전선은 칸마다 하나씩(update248, QA 12/25 '선택실기'). 이미 넣은 칸까지 더해 그 과목이 열리는 남은 정규 학기 수만큼만
      let room = ks.length < 2 ? 1 : terms.filter((t) => !t.seasonal && openIn(c.id, t)).length - ks.filter((k) => items.has(k)).length;
      ks.forEach((k, i) => {
        if (taken.has(k) || items.has(k) || f.but.has(k) || (i && room <= 0)) return;
        pool.set(k, i ? { ...c, id: nthCode(c.id, i + 1) } : c);
        room -= 1;
      });
    }
    // 차례: 그 전공의 번호 → 같은 학과의 다른 전공(현악전공에게 관악합주, update248) → 다른 학과 → 남은 학기 학년 안의 권장 학년(낮은 것부터) → 그 밖 → 번호. 다른 줄 목록에 걸린 과목(공학개론 같은 것)은 뒤로.
    // 문장으로 된 규칙 줄에 이름만 나오는 과목은 걸린 것이 아니다
    const mine = f.pick.program, listed = new Set([...requirementCodes({ requirements: f.pick.version.requirements.filter((r) => r.type !== "rule") }, false, true)].map(plainCode));
    const near = (c) => (!(mine.depts || []).includes(c.dept) ? 2 : ownNumber(mine, c.dept, c.id) ? 0 : 1);
    const teaching = (c) => mine.college !== "사범대학" && TEACHING.test(c.name); // 교직을 이수하는 학생이 수강하는 과목이라 다른 전선이 모자랄 때만(중어중문학과의 중국어교육론)
    const lo = terms.length && terms[0].grade ? terms[0].grade : 1, hi = terms.length && terms[terms.length - 1].grade ? terms[terms.length - 1].grade : 4;
    // 이수표준형태에 있는 과목이 맨 앞(그 칸의 학년이 남은 학기 안이면 더 앞)
    const rank = (x) => {
      const tr = trackOf(x.c.id, [f.program]), g = tr.length ? tr[0].g : (x.o && x.o.grade) || 9;
      return [avoid.has(same(x.c.id)) ? 1 : 0, teaching(x.c) ? 1 : 0, tr.length ? 0 : 1, near(x.c), listed.has(plainCode(x.c.id)) ? 1 : 0, !tr.length && nthOf(x.c.id) > 1 ? 1 : 0, g >= lo && g <= hi ? 0 : 1, g];
    };
    const byRank = (a, b) => a.map((v, i) => v - b[i]).find((v) => v) || 0;
    const ranks = [...pool.values()].map((c) => ({ c, o: offerOf(c.id) })).map((x) => ({ ...x, r: rank(x) })), rankOf = new Map(ranks.map((x) => [same(x.c.id), x]));
    for (const x of ranks) { // 뒤 칸은 앞 칸보다 먼저 고르지 않는다(pool 은 앞 칸부터 들어 있다)
      const before = nthOf(x.c.id) > 1 ? rankOf.get(same(nthCode(plainCode(x.c.id), nthOf(x.c.id) - 1))) : null;
      if (before && byRank(before.r, x.r) > 0) x.r = before.r;
    }
    const ranked = ranks.sort((a, b) => byRank(a.r, b.r) || String(a.c.id).localeCompare(String(b.c.id))), lean = certLean(f.pick, ranked.map((x) => same(x.c.id))), leanOf = (x) => lean.get(same(x.c.id)) || 0;
    if (lean.size) ranked.sort((a, b) => a.r[0] - b.r[0] || leanOf(a) - leanOf(b)); // 교과인증과정에도 쓸 과목(update289). r[0]: 못 넣었던 과목은 그래도 맨 뒤
    // 대신 넣을 수 있는 과목은 이 줄을 채울 수 있는 전선 모두다(update231, QA 12/24: 경제학부는 전공 21과목을 하나도 못 바꿨다). 뒤에 다른 학과의 인정 과목(update238)
    const others = guestsFor(f), src = { program: f.program, row: f.row, group: null, cands: [...ranked.map(({ c }) => ({ code: c.id, name: c.name, credits: c.credit, cls: c.cls })),
      ...others.map((c) => ({ code: c.id, name: c.name, credits: c.credit, cls: "전선", guest: true }))] }, id = `${f.program}|${f.row}`;
    const idle = (c) => crowded(f.program, c.id) || ousts(f.program, c.id); // 넣어도 전공 학점이 늘지 않는 과목(update267)
    const take = (c) => {
      const before = lost();
      add(c.id, { program: f.program, row: f.row, name: f.name }, { name: c.name, credits: c.credit, cls: c.cls }, f.program, 2, f.unsure);
      if (others.includes(c)) items.get(same(c.id)).cls = "전선"; // 여는 학과의 전필이어도 전공선택으로 인정된다
      if (!altSrc.has(same(c.id))) altSrc.set(same(c.id), src);
      need += lost() - before - (Number(c.credit) || 0);
    };
    // 바꾼 과목이 먼저: 옛 과목이 이 줄에서 고른 것일 때만(다른 줄 때문에 어차피 들어 있으면 바꿀 것이 없다). 옛 과목(olds)은 다시 고르지 않는다
    for (const c of [...ranked.map((x) => x.c), ...others]) {
      const k = same(c.id), x = news.get(k);
      if (need <= 0 || !x || !x.fromKey || !pool.has(x.fromKey) || items.has(x.fromKey) || (homeOfKey(x.fromKey) ?? id) !== id || crowded(f.program, c.id)) continue;
      if (others.includes(c) && (items.has(k) || !roomFor(f.pick, guestOf(f.pick, k)))) continue;
      take(c);
      took.set(k, { program: f.program, row: f.row });
    }
    for (const { c } of ranked) if (keeps(same(c.id), id) && !items.has(same(c.id)) && !idle(c)) take(c);
    const rest = ranked.filter((x) => !upTo(x.c.id).some((k) => olds.has(k)) && !items.has(same(x.c.id))); // 한 학기를 다른 과목으로 바꿨으면 그 과목의 뒤 칸을 새로 넣지도 않는다
    const wait = []; // 필수 선이수를 새로 들어야 하는 과목(update187): 그 선이수가 로드맵에 들어오면 제 차례에, 아니면 뒤에
    for (const { c } of rest.filter((x) => within(x.c.id))) {
      if (need <= 0) break;
      if (idle(c)) continue;
      if (lacking(c.id).length) { wait.push(c); continue; }
      take(c);
      for (let i = 0; need > 0 && i < wait.length; i++) if (!lacking(wait[i].id).length && !idle(wait[i])) { take(wait.splice(i, 1)[0]); i = -1; }
    }
    for (const c of [...wait, ...rest.filter((x) => !within(x.c.id)).map((x) => x.c)]) if (need > 0 && !idle(c)) take(c); // 맨 뒤는 남은 학기에 안 열리는 과목
    if (need > 0) for (let c = need; c > 0; c -= RM_SLOT) slots.push({ kind: "major", program: f.program, row: f.row, name: f.name, credits: Math.min(RM_SLOT, c), options: null, ...(f.unsure ? { check: true } : {}) });
  }
  addNeeds(); // 고른 전선의 필수 선이수
  // 교과인증과정(update289)에 자리로 두면 고를 것이 없는 과목(아래 certHeld 다음에서 찾았다)
  for (const [id, k] of opts.certMust || []) for (const c of certs) {
    const m = c.id === id && !items.has(k) ? certPool(c).get(k) : null, now = m ? certNow().get(c) : null;
    if (m && certSize(certAdd(c, now, [m])) < certSize(now)) certPut(c, m);
  }
  if (opts.certMust) addNeeds();
  // 빠지면 그 과정을 못 채우는 과목. 한 과정이 쓴 과목은 다른 과정에 못 쓰니 더 나오지 않을 때까지 본다
  for (let more = true; more;) {
    more = false;
    for (const c of certs) {
      const now = certNow().get(c), ms = certRest(c);
      if (!certSize(now) || certFew.has(c)) continue;
      if (!certCan(c, now, ms)) { certFew.set(c, certWhy(c)); continue; }
      for (const m of ms) if (!certCan(c, now, ms.filter((x) => x !== m))) { certPut(c, m); more = true; }
    }
    if (more) addNeeds();
  }
  for (const { why, cls, left } of sums) if ([...items.values()].filter((it) => cls.includes(it.cls)).reduce((s, it) => s + it.credits, 0) < left) notes.push({ ...why, reason: null });
  // laid: 넣은 교양 과목(choices 하나)과 둔 자리(choices: 고를 수 있는 과목, 영역 자리는 영역마다 번호 하나)
  const laid = [...geKeys].filter((k) => items.has(k)).map((k) => ({ choices: [items.get(k).code], credits: items.get(k).credits, row: null }));
  /** 넓은 줄 g 를 덮는 자리들이 어느 과목인 셈인지: g 의 남은 분야 기준부터 맞추고(인문대 '학문의 세계 배분'), 한 줄의 자리끼리는 되도록 다른 영역 */
  const coverFor = (g, cover) => {
    const used = new Map(), keys = new Set(), gs = (g.d.extra && g.d.extra.groups) || [];
    // 남은 분야: 제 기준이 모자란 분야, 기준 없이 채운 분야 수만 세는 줄(과학 두 분야)은 아직 들은 과목이 없는 분야마다 하나
    const open = (g.r.groups || []).map((y, i) => ({ y, pool: rowPool({ extra: { groups: [gs[i]] } }, same), unit: y.value.unit || "과목", left: y.value.kind === "count" && !y.codes.length ? 1 : y.value.left || 0 }));
    return cover.map((x) => {
      const mine = used.get(x.row) || used.set(x.row, new Set()).get(x.row), ok = x.choices.filter((c) => poolHas(g.pool, c, same));
      const fresh = ok.filter((c) => !mine.has(c)), from = fresh.length ? fresh : ok;
      const hit = open.filter((y) => y.left > 0).map((y) => [y, from.find((c) => poolHas(y.pool, c, same))]).find(([, c]) => c);
      if (hit) hit[0].left -= hit[0].unit === "학점" ? x.credits : 1;
      const code = hit ? hit[1] : from[0];
      let key = same(code); // 같은 영역의 자리가 둘이면 다른 과목으로
      while (keys.has(key)) key += "+";
      mine.add(code);
      keys.add(key);
      return { code: numberIn(g.pool, code, same) ?? code, key, credits: x.credits, earned: x.credits, cls: "교양" };
    });
  };
  // 자리도 선이수와 번호 차례를 지킨다(update187. 대학 글쓰기 2 는 대학 글쓰기 1 이 필수 선이수인데 두 자리가 다 1학년 1학기에 놓였다): 줄의 자리마다 목록에서 먼저 들을
  // 과목을 하나씩 대어 놓고(lead), 4)에서 그 과목이 열리고 앞 과목이 끝난 학기에 둔다. 목록은 그대로라 무엇을 들을지는 여전히 고른다
  const lead = new Map(); // 자리 → { code, name }
  const aheadOf = (x) => linkGroups(preOf(x.code)).filter((g) => g[0].kind !== "recommended" && !g[0].from && !g.some((p) => taken.has(same(p.code))));
  const numberOf = (x) => { const sr = series(x.name); return sr && sr[1] > 1 && !apart.some((s) => s.has(same(x.code))) ? `${sr[0]}|${sr[1] - 1}` : null; };
  const gradeOf = (code) => (offerOf(code) || {}).grade || 1;
  const leadsOf = (missing, d) => {
    const heads = []; // 연습·실험은 제 이론과 한 과목으로(mate)
    for (const m of missing) {
      const h = heads.find((x) => theoryOf(x.name) === theoryOf(m.name)), x = { code: liveCode(m.code, d), name: m.name, credits: Number(m.credits) || 0, deep: 0 };
      if (!h) heads.push(x); else if (!h.mate) h.mate = x;
    }
    for (let pass = 0; pass < heads.length; pass++) {
      let changed = false;
      for (const x of heads) for (const y of heads) {
        if (x === y || x.deep > y.deep || !(aheadOf(x).some((g) => g.some((p) => same(p.code) === same(y.code))) || (series(y.name) && numberOf(x) === series(y.name).join("|")))) continue;
        x.deep = y.deep + 1;
        changed = true;
      }
      if (!changed) break;
    }
    return heads.sort((a, b) => a.deep - b.deep || gradeOf(a.code) - gradeOf(b.code));
  };
  /** 과목 it 이 앞에 두는 과목들(필수와 권장 선이수 묶음마다, 이름의 앞 번호) 가운데 수강하지도 넣지도 않은 것의 열쇠들(번호는 '이름|번호'). 한 묶음에서는 하나만 수강하면 된다(update302) */
  const leansOn = (it) => [...linkGroups(preOf(it.code)).filter((g) => g[0].kind !== "order" && !g.some((p) => taken.has(same(p.code)) || items.has(same(p.code)))).map((g) => g.map((p) => same(p.code))), ...(numberOf(it) ? [[numberOf(it)]] : [])];
  const leadKeys = (x) => [same(x.code), ...(series(x.name) ? [series(x.name).join("|")] : [])];
  /** 자리마다 대어 볼 과목의 차례(update301): 제 기준이 모자란 묶음(물리학 1 에서 하나, 물리학 2 에서 하나)의 몫부터, 그 안에서는 넣은 과목이 앞 과목으로 두는 것(update302: 기초회로 이론 및 실습이 있으면
   *  물리학이 아니라 물리학 1 과 물리학 2), 수강했거나 넣었거나 앞자리에 댄 과목의 다음 번호부터. count: 그 줄의 자리 수. 그만큼 고른 다음의 차례는 앞 과목이 되는지와 상관없다(수학 1, 수학 2, 공학수학 1).
   *  전에는 물리학 1 다음 자리에도 물리의 기본 1 을 대어서, 2학기에만 열리는 물리학 2 의 자리까지 1학년 1학기에 놓였다 */
  const inTurn = (heads, r, d, count) => {
    const listed = rowCourses(d), twins = new Map(), stemOf = (name) => { const s = (series(name) || [])[0]; return twins.get(s) ?? s; }; // twins: 둘 가운데 하나만 수강하는 이름(고급수학 → 수학). 뒤 과목의 선이수 한 묶음에 같이 든 것들이다
    for (const c of listed) for (const g of linkGroups(preOf(c.code))) { const names = g.map((p) => series(info(p.code).name)).filter((s) => s && s[1] === 1).map(([s]) => s); const rep = names.map((s) => twins.get(s)).find(Boolean) ?? names[0]; for (const s of names) twins.set(s, rep); }
    const stepOf = (x) => (series(x.name) ? `${stemOf(x.name)}|${series(x.name)[1]}` : x.name), ahead = (x) => (numberOf(x) ? `${stemOf(x.name)}|${series(x.name)[1] - 1}` : null), had = listed.filter((c) => taken.has(same(c.code)) || items.has(same(c.code))).map(stepOf);
    const byKey = new Map(), wanted = new Map(), aheadIn = (it) => leansOn(it).map((ks) => heads.filter((x) => x !== it && ks.some((k) => (byKey.get(k) || []).includes(x)))).filter((xs) => xs.length); // wanted: 넣은 과목이 앞에 두는 과목 → 그 과목의 tier
    for (const x of heads) for (const k of leadKeys(x)) byKey.set(k, [...(byKey.get(k) || []), x]);
    for (const it of [...items.values()].sort((a, b) => a.tier - b.tier)) for (const xs of aheadIn(it)) { // 필수인 과목의 것부터
      if (xs.some((x) => wanted.has(x))) continue;
      const all = [xs[0]];
      for (const x of all) for (const ys of aheadIn(x)) if (!ys.some((y) => all.includes(y) || wanted.has(y))) all.push(ys[0]); // 그 앞 과목의 앞 과목도(물리학 2 앞의 물리학 1)
      for (const x of wanted.size + all.length <= count ? all : wanted.size < count ? xs.slice(0, 1) : []) wanted.set(x, it.tier); // 다 댈 자리가 없으면 그 과목만
    }
    const lineUp = (from, first) => { // from 의 차례. first: 앞 과목이 되는 것부터
      const out = [], seen = new Set(had), pull = (ok) => {
        const can = from.filter((x) => !out.includes(x) && ok(x)), left = can.filter((x) => !seen.has(stepOf(x))), next = (y) => seen.has(ahead(y)), top = first ? left.filter((y) => wanted.has(y)).sort((a, b) => Number(next(b)) - Number(next(a)) || wanted.get(a) - wanted.get(b)) : [];
        const x = top[0] || left.find(next) || left[0] || can[0];
        if (x) { out.push(x); seen.add(stepOf(x)); }
        return x;
      };
      (r.groups || []).forEach((y, i) => {
        const own = ((d.extra || {}).groups || [])[i], pool = own && y.value.kind === "left" ? rowPool({ extra: { groups: [own] } }, same) : null, size = (x) => (r.missing || []).reduce((n, m) => n + (theoryOf(m.name) === theoryOf(x.name) ? Number(m.credits) || 0 : 0), 0);
        for (let left = pool ? y.value.left : 0; left > 0;) { const x = pull((c) => poolHas(pool, c.code, same)); left -= !x ? left : y.value.unit === "학점" ? size(x) || RM_SLOT : 1; }
      });
      while (pull(() => true));
      return out;
    };
    const out = lineUp(heads, wanted.size > 0), pick = out.slice(0, count);
    return wanted.size ? [...lineUp(heads.filter((x) => pick.includes(x)), false), ...out.slice(count)] : out;
  };
  // 전공 줄이 넣은 과목이 교양 줄도 채우면(건축학과 2020~2024학번은 전공필수 건축디자인이론 2 로 대학 글쓰기 2 를 대신한다) 그 몫의 자리를 또 두지 않는다(update190).
  // 대신 들어도 되는 것일 뿐이면(사범대의 논술 과목, or_codes) 원래 과목의 자리를 그대로 둔다
  const lent = (g) => [...items.values()].filter((it) => !geKeys.has(same(it.code)) && poolHas(rowPool(g.d, same, true), it.code, same)
    && it.why.every((w) => w.program === g.program.id && both((g.version.requirements || []).find((d) => d.id === w.row) || {}, g.d)));
  for (const g of narrow) {
    const own = new Set(g.english.map((st) => same(st.code)));
    const cover = [...laid.filter((x) => (x.row ? insideOf(x.row, g) : !own.has(same(x.choices[0])) && poolHas(g.pool, x.choices[0], same))),
      ...lent(g).map((it) => ({ choices: [it.code], credits: it.credits, row: null }))];
    let r = g.r;
    g.cover = cover;
    const got = [...heard(g), ...(cover.length ? coverFor(g, cover) : [])];
    g.got = [...got, ...g.english.filter((st) => st.counted).map(asHeard)];
    if (cover.length) { // 이 줄만 들은 것 + 넣은 것으로 다시 센다
      r = recount(g, got);
      if (!r || r.state !== "remaining") continue;
    }
    altSrc.set(`${g.why.program}|${g.why.row}`, lazily({ program: g.why.program, row: g.why.row, group: null }, () => arrange(areasOf(g), useful(g, g.mine || [], g.got))));
    let credits = geSlotCredits(r, perOf(g, r));
    // 자리 하나로 못 채우는 조건 둘이 남았으면(권장과목 1과목과, 그 과목이 없는 네 번째 영역) 자리도 둘이다. 자리가 많이 남은 줄은 그 안에서 채운다
    const asks = asksLeft(g, g.got);
    if (credits.length && credits.length <= 2 && asks.length) { const [, sizes] = fillOf([[g, g.got]], null, true).toFill(); if (sizes.length > credits.length) credits = sizes; }
    for (const st of g.english) if (st.counted && r.short && r.short.unit === "과목") credits = credits.slice(0, -1); // 과목으로 넣은 영어만큼 자리를 뺀다
    const listed = (r.missing || []).map((m) => m.code).filter((c) => !barred.has(same(c))), gs = ((g.d.extra && g.d.extra.groups) || []).filter((x) => (x.prefixes || []).length && !x.cond && !x.also && !x.off);
    const byArea = gs.filter((x) => (r.groups || []).some((y) => y.name === (x.name || x.field || "") && y.value && y.value.kind !== "met"));
    const heads = inTurn(leadsOf((r.nearest || r.missing || []).filter((m) => !barred.has(same(m.code))), g.d), r, g.d, credits.length);
    const whole = (x) => x.credits + (x.mate ? x.mate.credits : 0);
    g.slots = credits.map((c) => {
      const s = { kind: "ge", ...g.why, credits: c, options: listed.length ? listed : null }, x = heads.find((h) => whole(h) === c) || heads.find((h) => whole(h) < c) || heads[0]; // 학점이 맞는 과목부터(남은 1학점 자리에는 실험)
      if (x) { heads.splice(heads.indexOf(x), 1); lead.set(s, x); }
      return s;
    });
    // 덧붙은 조건에 묶인 자리는 그 조건의 과목만이다(update281): 권장과목 하나만 남은 '학문의 세계' 자리가 그 배분 줄의 '정치와 경제'까지 채운 셈이 되면 자리 하나가 모자란다
    credits.forEach((c, i) => laid.push({ choices: asks.length <= credits.length && asks[i] ? [...asks[i].pool.sets.map(([x]) => x), ...asks[i].pool.prefixes.map((x) => `${x}자리`)]
      : listed.length ? listed : (byArea.length ? byArea : gs).map((x) => `${x.prefixes[0]}자리`), credits: c, row: g, slot: g.slots[i] }));
  }
  for (const g of geRows) slots.push(...(g.slots || [])); // 자리 차례는 요건 차례
  // 교양 총 학점을 채울 자리(update281)에서는 편람에 있는 교양 과목이면 무엇이든 고른다. 고른 과목은 그 자리의 학점만큼만 넣고, 그 과목의 필수 선이수도 같이 넣는다.
  // 그 학점은 아무것도 안 골랐을 때의 것(trace.geFree)이다. 다른 자리에서 교양이 아닌 과목(공학통계)이나 학점이 적은 과목을 골라 자리가 늘었으면 지금 것
  if (geTotal) {
    const how = { of: (code) => { const name = named(code) || ""; return name === "외국어" ? "제2외국어" : name; }, at: byNumber }, why = { program: geTotal.program, row: geTotal.row, name: geTotal.name }, src = lazily({ program: why.program, row: why.row, group: null }, () => {
      const out = new Map(), lost = (c, k) => (picks || []).some((p) => uncountedRow(c, k, p.version, p.role, same)); // 졸업 학점으로도 인정하지 않는 과목은 뺀다
      for (const book of [...actual.values(), ...[1, 2, "S", "W"].map((h) => byCode[h])]) for (const [k, c] of book)
        if (c.cls === "교양" && Number(c.credit) > 0 && !out.has(k) && !taken.has(k) && !barred.has(k) && !lost({ code: c.id, dept: c.dept }, k)) out.set(k, { code: c.id, name: c.name, credits: Number(c.credit), cls: "교양" });
      return arrange(how, [...out.values()].filter((m) => speaks(m.code)));
    });
    altSrc.set(`${why.program}|${why.row}`, src);
    const extra = [...news].filter(([k, pair]) => !pair.fromKey && !items.has(k)).map(([k]) => src.cands.find((m) => same(m.code) === k)).filter(Boolean);
    let room = Math.max((opts.trace && opts.trace.geFree) || 0, geTotal.left - sumOf(slots.filter((s) => s.kind === "ge").map((s) => s.credits)) - sumOf([...items.values()].filter((it) => it.cls === "교양").map((it) => it.credits)));
    const beyond = (k) => { // 과목 k 뒤에 고른 과목들이 저희가 대신한 자리보다 더 쓴 학점: 생물학 1 에 딸려 온 실험이 총 학점을 마저 채워도 먼저 고른 k 는 남는다(update301)
      const ks = [...news.keys()], later = ks.slice(ks.indexOf(k) + 1).filter((x) => took.has(x));
      return sumOf(geRows.map((g) => {
        const mine = later.filter((x) => took.get(x).program === g.why.program && took.get(x).row === g.why.row).flatMap((x) => [x, ...(broughtBy.get(x) || [])]).filter((x) => items.has(x));
        return !mine.length ? 0 : sumOf(mine.map((x) => items.get(x).credits)) + sumOf(seatsLeft(g, g.got)) - sumOf(seatsLeft(g, g.got.filter((c) => !mine.includes(c.key))));
      }));
    };
    for (const m of extra) {
      if (room + beyond(same(m.code)) <= 0) continue;
      add(m.code, why, m, null, 1);
      geKeys.add(same(m.code));
      took.set(same(m.code), { program: why.program, row: why.row });
      altSrc.set(same(m.code), lazily({ program: why.program, row: why.row, group: null, area: () => how.of(m.code) }, () => src.cands));
      room -= m.credits + bringTwin(same(m.code), why);
    }
    if (extra.length) addNeeds();
  }
  // 교과인증과정의 자리(update289)
  if (certs.length) {
    certPicks(true);
    for (const [k, pair] of news) for (const c of certs) { // 과정의 자리로 바꾼 교양 자리에서 고른 과목: 교양 줄이 썼어도 없어지는 자리는 누른 자리다
      const m = certPool(c).get(k), tap = m && took.has(k) && !pair.fromKey ? certTap(c, m, pair) : null;
      if (tap && tap.kind === "ge") took.set(k, { program: c.id, row: tap.row });
    }
    addNeeds();
  }
  for (const c of certs) {
    const now = certNow().get(c), ms = certRest(c);
    if (!certSize(now) || certFew.has(c)) continue;
    const seats = certCan(c, now, ms) ? certSeats(c, now, ms) : null;
    if (seats) certLay(c, seats); else certFew.set(c, ["shared"]);
  }
  // 목록의 과목을 다 들어야 하는 자리는 고를 것이 없으니 그 과목으로 넣는다(디자인 287판): 그 과목이 빠지면 모든 자리에 서로 다른 과목을 댈 수 없는 것. 자리보다 작은 과목도 고를 수 있으니 학점은 보지 않는다(need: 0).
  // 교양 줄의 자리와 바꾸면 고를 과목이 그 줄의 것만 남아서 생긴다. 그 과목을 넣으면 요건들에 남은 것이 달라지니 처음부터 다시 짠다. 넣어 봤는데 보탬이 안 된 것(편람의 학점이 목록과 다르면 있을 수 있다)은 그대로 자리로 둔다
  const certAll = certs.flatMap((c) => [...new Set(certHeld.filter((x) => x.c === c).flatMap((x) => x.ms))].filter((m) => !(opts.certMust || []).some(([id, k]) => id === c.id && k === m.key) && !certFit(certHeld.map((x) => ({ ...x, need: 0, ms: x.c === c ? x.ms.filter((y) => y !== m) : x.ms })))).map((m) => [c.id, m.key]));
  if (certAll.length) return planOnce(picks, { ...opts, certMust: [...(opts.certMust || []), ...certAll] });
  const certAlso = new Map([...(certs.length ? certNow() : [])].flatMap(([c, now]) => (certFew.has(c) ? [] : [...now.used].filter((k) => items.get(k).tier < 3).map((k) => [k, { program: c.id, name: c.name }])))); // 요건 때문에 넣은 과목을 쓰는 과정(디자인 287판 '전공 학점, 저널리즘 심화')
  // 트랙 자리(update246): 가장 가까운 트랙(똑같이 가까우면 모두)에서 더 들을 만큼. 인턴십, 캡스톤, 심화연구처럼 높은 학년 과목이 많아 3학년부터 둔다
  for (const x of trackRows) {
    const now = trackNow(x), first = now[0], near = now.filter((y) => y.picks === first.picks && !nearTrack(y, first));
    if (first.met) continue;
    const cands = trackCands(near, x.d, first.seats <= first.lacks.length), least = Math.min(...cands.map((m) => Number(m.credits) || RM_SLOT));
    if (!cands.length) { notes.push({ ...x.why, reason: null }); continue; }
    altSrc.set(`${x.why.program}|${x.why.row}`, { program: x.why.program, row: x.why.row, group: near.length > 1 ? null : first.g.name, cands });
    for (let i = 0; i < first.seats; i++) {
      const slot = { kind: "free", ...x.why, credits: Math.max(least, Math.floor(first.left / first.seats) + (i < first.left % first.seats ? 1 : 0)), options: cands.map((m) => m.code) };
      slots.push(slot);
      lead.set(slot, { code: "", name: "", grade: 3, any: cands.map((m) => m.code), nth: i });
    }
  }

  // 2) 과목마다 넣을 수 있는 학기(열리는 학기와 해), 권장 학년, 선이수
  const list = [...items.values()];
  const keyOf = (it) => same(it.code);
  const roots = list.map((it) => theoryOf(it.name)), labOf = list.map((it) => (LAB_OF[it.code] ? same(LAB_OF[it.code]) : null));
  /** 과목 a 와 b(list 차례 번호)가 이론과 그 실험이나 연습인가 */
  const kin = (a, b) => list[a].name !== list[b].name && (roots[a] === roots[b] || (labOf[a] != null && labOf[a] === keyOf(list[b])) || (labOf[b] != null && labOf[b] === keyOf(list[a])));
  const index = new Map(list.map((it, i) => [keyOf(it), i]));
  /** 과목 it({ code, why })에 열리는 때를 채운다: offer, track, upcoming, grade, allowed(넣을 수 있는 학기 차례), only, biennial */
  const facts = (it) => {
    const o = offerOf(it.code);
    it.offer = o;
    it.track = trackOf(it.code, [...new Set(it.why.map((w) => w.program))]);
    const often = (turns.get(plainCode(keyOf(it))) || []).length; // 여러 학기 수강하는 과목은 그 학기 수가 들어갈 학년부터(update244)
    it.upcoming = upcomingOf(it);
    if (it.upcoming && often > 1) it.upcoming = Math.max(1, it.upcoming + 1 - Math.ceil(often / 2));
    it.grade = it.track.length ? it.track[0].g : o ? o.grade : it.upcoming;
    // 아직 한 번도 안 열린 과목은 권장 칸(그 학년부터 그 학기), 권장 칸을 모르면 마지막 학년부터 정규 학기(시간은 모르니 '시간 미정')
    const due = (t) => !t.seasonal && (it.track.length ? it.track : [{ g: it.upcoming, h: t.half }]).some((x) => x.h === t.half && (t.grade == null || t.grade >= x.g));
    it.allowed = terms.map((t, i) => ({ i, open: !t.book && it.upcoming ? due(t) : openIn(it.code, t) })).filter((x) => x.open).map((x) => x.i);
    const halves = new Set([1, 2].filter((h) => recentYears(o, h).length));
    it.only = halves.size === 1 ? [...halves][0] : null;
    const bi = (h) => { const ys = recentYears(o, h); return ys.length >= 2 && ys.slice(1).every((y, k) => y - ys[k] === 2); };
    it.biennial = it.only ? bi(it.only) : halves.size === 2 && bi(1) && bi(2); // 한 학기는 해마다 열리면 격년이 아니다
    return it;
  };
  // 여러 학기 수강하는 과목의 칸들(update244): 과목 차례 번호 → 같은 과목의 칸들(그 과목의 차례 번호. 앞 칸부터), 하나뿐이면 null. 한 학기에 하나씩만 둔다
  const turns = new Map();
  list.forEach((it, i) => { const k = plainCode(keyOf(it)); turns.set(k, [...(turns.get(k) || []), i]); });
  for (const ns of turns.values()) ns.sort((a, b) => nthOf(list[a].code) - nthOf(list[b].code));
  const turnsOf = list.map((it) => { const ns = turns.get(plainCode(keyOf(it))); return ns.length > 1 ? ns : null; });
  /** 열리는 때의 태그에 덧붙이는 계절학기: 최근 세 해에 열린 적이 있으면 '1학기와 여름학기만'(update303, 디자인 299판. 전에는 `1학기만` 이라면서 옮길 수 있는 학기에는 여름학기가 나왔다) */
  const alsoIn = (it) => { const [s, w] = ["S", "W"].map((h) => recentYears(it.offer, h).length > 0); return s && w ? "와 계절학기" : s ? "와 여름학기" : w ? "와 겨울학기" : ""; };
  /** 열리는 때의 태그. at: 놓인 학기. 계절학기에 열려서 거기 놓인 과목에는 달지 않는다(update302, QA 1/2. 여름학기에 둔 물리학 2 에 '2학기만' 이 붙었다) */
  const whenOf = (it, at = -1) => (at >= 0 && terms[at].seasonal && it.allowed.includes(at) ? null : it.biennial ? (it.only ? `격년 ${it.only}학기` : "격년") : it.only ? `${it.only}학기${alsoIn(it)}만` : null);
  for (const it of list) facts(it);
  // 이론은 고르는 자리로, 그 실험은 과목으로 넣은 것(물리학 1 이나 고급물리학 1 에서 하나와, 물리학실험 1)은 한 학기에 둔다(update301): 과목을 놓는 동안 실험이 이론의 자리(seat)까지 차지하고, 다 놓으면 그 학기에 그 자리를 둔다.
  // 자리는 맨 나중에 두어서, 전에는 물리학실험 1 은 첫 학기에 물리학 1 의 자리는 마지막 학년에 놓였다. labAt(update302): 자리를 나중에 둔 로드맵에서 그 자리가 놓인 학기(실험의 열쇠 → 학기 차례). 거기에 함께 둔다
  const homed = new Map(); // 이론이 과목으로 들어 있지 않은 실험 → { s: 이론의 자리(없으면 undefined), open: 실험이 열리는 학기, sure: 그 가운데 둘 수 있는 학기 }
  let labs = false; // 실험을 둘 학기를 좁혔나
  for (const [n, it] of list.entries()) {
    if (it.cls !== "교양" || !/L$/.test(it.code) || (opts.swaps || []).some((y) => y.key === keyOf(it)) || list.some((_, j) => j !== n && kin(j, n))) continue;
    const [s, x] = [...lead].find(([y, c]) => y.kind === "ge" && c.code && paired(c, it)) || [];
    // 계절학기에는 가장 새 편람의 그 계절학기에 열린 실험만 둔다(update303, QA 1/2): 세 해에 한 번 열린 물리학실험 1 이 여름학기에서 시간 미정이 되었다.
    // 그러면 모자라거나 거절되는 것이 있을 때만(anyLab) 최근 세 해에 열린 계절학기 모두에 둔다
    const open = it.allowed;
    if (!opts.anyLab && !(opts.swaps || []).some((y) => y.anyLab)) it.allowed = open.filter((i) => !terms[i].seasonal || bookOf(terms[i]).has(keyOf(it)));
    homed.set(it, { s, open, sure: it.allowed });
    if (it.allowed.length < open.length) labs = true;
    if (!s || (opts.swaps || []).length) continue; // 과목을 바꾼 로드맵은 실험도 자리도 처음 로드맵의 학기에 그대로 둔다
    const both = it.allowed.filter((i) => (opts.labAt ? i === opts.labAt.get(keyOf(it)) : !opts.apart) && (!offerOf(x.code) || openIn(x.code, terms[i])));
    if (both.length) Object.assign(it, { seat: s, allowed: both });
  }
  // stubs(update302, QA 1/2): 넣은 과목의 앞 과목(선이수, 이름의 앞 번호)이 고르는 자리로만 있으면(공학수학 3 과, 공학수학 1 과 2 를 고를 수학 자리) 그 자리도 과목들과 함께 놓는다. 학점 없이 자리만 차지하는
  // 것(stub)을 목록 끝에 넣어 두었다가, 다 놓으면 들어내고 그 학기에 자리를 둔다. 자리는 맨 나중에 두어서, 전에는 공학수학 3 은 2학년 2학기에 그 자리 둘은 3, 4학년에 놓였다
  // barren(update303): 계절학기에 놓였는데 거기서는 채울 수 없고 맞바꿀 자리도 없던 자리들(자리 열쇠). 이런 자리도 stub 으로 정규 학기에, 졸업 요건의 과목을 다 놓은 다음에 놓는다: 계절학기에도 열리는 과목이 비켜 준다
  const stubsFrom = list.length, stand = new Map(list.flatMap((it, n) => (it.seat ? [[same(lead.get(it.seat).code), n]] : []))); // stand: 자리에 댄 과목의 열쇠 → 그 자리를 차지한 것(그 실험이나 stub)의 차례 번호
  const standIn = (s, x, tier, open) => { // 자리 s 를 거기 댄 과목 x 로 목록에 넣는다(댄 과목이 없는 자리면 null). open: 둘 수 있는 학기 가운데 쓸 것
    const stub = facts({ code: x ? x.code : `자리|${list.length}`, name: x ? x.name : "", credits: 0, cls: "교양", tier, why: [{ program: s.program, row: s.row, name: s.name }], seat: s, stub: true });
    Object.assign(stub, { allowed: open(stub.allowed) }, x ? {} : { grade: null, upcoming: null });
    if (!stub.allowed.length) return;
    if (x) stand.set(same(x.code), list.length);
    list.push(stub);
    roots.push(x ? theoryOf(x.name) : null);
    labOf.push(null);
    turnsOf.push(null);
  };
  if (opts.barren && !(opts.swaps || []).length) for (const s of slots) {
    const k = `${s.kind}|${s.program}|${s.row}`, nth = slots.filter((y) => `${y.kind}|${y.program}|${y.row}` === k).indexOf(s) + 1, x = lead.get(s) || null;
    if (opts.barren.includes(`${k}|${nth}`) && !(x && (!x.code || stand.has(same(x.code))))) standIn(s, x, 2.5, () => regIdx);
  }
  if (opts.stubs && !(opts.swaps || []).length) for (let n = 0; n < list.length; n++) { // 넣은 stub 의 앞 자리도 이어서 본다
    const it = list[n], mine = it.stub ? it.seat : null, seats = [...lead].filter(([s, x]) => s.kind === "ge" && !s.cert && x.code && s !== mine && !index.has(same(x.code)));
    const links = linkGroups(preOf(it.code)).filter((g) => g[0].kind !== "order" && !g.some((p) => taken.has(same(p.code)) || index.has(same(p.code)))), prev = numberOf(it);
    for (const [s, x] of seats) {
      const k = same(x.code);
      if (stand.has(k)) continue;
      // 한 줄의 자리끼리는 편람 학년이 낮은 과목의 것부터(수학 2 다음에 공학수학 1)
      if (!links.some((g) => g.some((p) => same(p.code) === k)) && !(prev && series(x.name) && series(x.name).join("|") === prev) && !(mine && s.program === mine.program && s.row === mine.row && gradeOf(x.code) < gradeOf(it.code))) continue;
      const lab = x.mate && s.credits > x.credits ? x.mate : null;
      standIn(s, x, 2, (at) => (lab ? at.filter((i) => !offerOf(lab.code) || openIn(lab.code, terms[i])) : at));
    }
  }
  // ghosts(update302): 이어 바꿀 때 뒤에 고른 과목이 대신한 옛 과목. 그 차례가 올 때까지 제자리에 두어서, 먼저 고른 과목이 그 빈자리로 옮겨 가지 않는다: 고를 때마다 그때의 로드맵에서 하나만 바뀐다.
  // 이름을 비워 두어서 이름 번호나 짝(이론과 실험)으로는 잇지 않고, 다 앉히면 stub 처럼 들어낸다. emptied: 그러느라 거절되거나 빠지는 것이 생겨 처음부터 비워 보는 짝(planRoadmap)
  const ghosts = new Map(); // 새 과목의 열쇠 → 옛 과목의 차례 번호
  for (const [k, { from, fromKey, emptied }] of [...news].slice(1)) if (fromKey && !emptied && index.has(k) && !index.has(fromKey) && ![...ghosts.values()].some((n) => keyOf(list[n]) === fromKey)) {
    ghosts.set(k, list.length);
    list.push(facts({ code: from, name: "", credits: Number(info(from).credits) || 0, cls: "", tier: 2, why: [], ghost: true }));
    roots.push(null);
    labOf.push(null);
    turnsOf.push(null);
  }
  // req: 꼭 지키는 앞 과목 [{ j, gap: 1 다음 학기부터 | 0 같은 학기도, show: 필수(태그와 must), js: 그 가운데 하나만 들으면 되는 과목들(j 가 첫째) }](필수, 영어 단계, 거꾸로 못 듣는 짝), later: 그 학기(from)부터 필수,
  // soft: 권장, seq: 이름 번호가 앞인 과목
  for (const it of list) {
    it.req = []; it.later = []; it.soft = []; it.seq = null; it.after = []; it.must = [];
    for (const g of linkGroups(preOf(it.code))) {
      const must = g[0].kind === "required", from = g[0].from || null, done = g.find((p) => taken.has(same(p.code)));
      it.after.push(...g.map((p) => p.code));
      if (done) { if (must) it.must.push({ code: done.code, from }); continue; } // 이미 들었으면 그것으로 됐다
      // 여럿 중 하나면 로드맵에 든 것 가운데 이른 학기에 놓일 하나만 앞에 두면 된다(update187)
      const among = (at) => g.map((p) => at.get(same(p.code))).filter((x) => x != null && list[x] !== it).sort((x, y) => (list[x].allowed[0] ?? 99) - (list[y].allowed[0] ?? 99) || (list[x].grade || 9) - (list[y].grade || 9));
      const here = among(index), js = here.length ? here : among(stand), j = js[0], stub = here.length ? {} : { stub: true }; // 로드맵에 든 것이 없으면 그것을 고를 자리(update302)
      if (j == null) continue;
      const gap = g[0].with ? 0 : 1;
      if (g[0].kind === "recommended" || from) { if (opts.softPrereqs !== false) it.soft.push(j); } else it.req.push({ j, gap, show: must && !stub.stub, js, ...stub });
      if (must && from) it.later.push({ j, gap, from, js, ...stub });
      if (must && !stub.stub) it.must.push({ code: list[j].code, from });
    }
    if (it.stub && opts.softPrereqs !== false) for (const [s, x] of lead) { // 한 줄의 자리끼리
      const j = s !== it.seat && s.program === it.seat.program && s.row === it.seat.row && x.code && gradeOf(x.code) < gradeOf(it.code) ? stand.get(same(x.code)) : null;
      if (j != null) it.soft.push(j);
    }
    for (const code of it.chain || []) { // 영어 단계 차례: 아래 단계를 앞 학기에 들어야 세니 필수
      const j = index.get(same(code)), had = it.req.find((x) => x.j === j);
      if (j != null && had) had.show = true; else if (j != null) it.req.push({ j, gap: 1, show: true, js: [j] });
      it.after.push(code);
      it.must.push({ code });
    }
  }
  // 번호가 이어지는 과목(유기화학 1 → 유기화학 2, 생화학 1: … → 생화학 2: …)은 앞 번호 다음 학기 뒤로. 앞 번호를 이미 들었으면 묶지 않는다.
  // 학과 안내에 필수로 적힌 것이 아니면 권장으로 보이고(must 와 '선이수 OO' 태그에 없다. update183), 이 차례 때문에 과목을 빼지는 않는다(update187: 자리가 없으면 같은 학기나 앞 학기에도).
  // 편람 학년이 같고 같은 학기에만 열리는 짝(약학실습 1, 2 는 둘 다 3학년 1학기)은 한 학기에 듣게 짠 과목이라 잇지 않는다
  const bySeries = new Map(), leadSeries = new Map(); // leadSeries: 실험이 자리를 차지한 이론(물리학 1)의 이름과 번호 → 그 실험
  list.forEach((it, i) => { const sr = series(it.name), own = it.seat && !it.stub ? series(lead.get(it.seat).name) : null; if (sr) bySeries.set(`${sr[0]}|${sr[1]}`, i); if (own) leadSeries.set(own.join("|"), i); });
  list.forEach((it) => {
    const sr = series(it.name), prevKey = sr ? `${sr[0]}|${sr[1] - 1}` : null, j = bySeries.get(prevKey) ?? leadSeries.get(prevKey);
    if (j == null || it.req.some((x) => x.j === j)) return;
    const prev = list[j], together = it.only && it.only === prev.only && it.offer && prev.offer && it.offer.grade && it.offer.grade === prev.offer.grade;
    if (together || apart.some((s) => s.has(keyOf(it)) && s.has(keyOf(prev)))) return;
    it.seq = j;
    if (nthOf(it.code) < 2 && bySeries.has(prevKey)) it.after.push(prev.code); // 여러 학기 수강하는 과목은 첫 학기만 잇는다(update244)
  });
  for (const it of list) it.after = [...new Set(it.after)];
  // 교과인증과정의 먼저 수강할 조건(update289): 그 묶음의 과목(lastly)은 조건이 되는 묶음의 과목(heirs 의 열쇠)들 다음 학기부터. 조건은 그 과목이 아니라 학점이라서 '선이수 OO' 태그는 달지 않는다(show)
  const lastly = new Map(), heirs = list.map(() => []);
  for (const p of certPrior) {
    const of = (at) => [...certNow().get(p.c).used].filter((k) => certPool(p.c).get(k).at === at).map((k) => index.get(k));
    for (const n of of(p.at)) {
      lastly.set(n, p);
      for (const j of of(p.group)) { list[n].req.push({ j, gap: 1, show: false, js: [j] }); heirs[j].push(n); }
    }
  }
  const gapOf = (n, j) => Number(j < stubsFrom || n >= stubsFrom); // 과목 n 과 앞 과목 j 의 사이. j 가 자리만 차지한 것(stub)이면 한 학기일 수도 있다(pastOf). 자리끼리는 다른 학기다
  const firm = list.map((it, n) => [...it.req, ...(it.seq != null ? [{ j: it.seq, gap: gapOf(n, it.seq) }] : [])]); // 차례를 세울 때 보는 앞 과목(번호 차례도)
  // 늦어도 넣어야 하는 학기(선이수로 뒤에 올 과목이 있으면 그보다 앞): 뒤에서부터
  const latestBy = (links) => {
    const out = list.map((it) => (it.allowed.length ? it.allowed[it.allowed.length - 1] : -1));
    for (let pass = 0; pass < list.length; pass++) {
      let changed = false;
      list.forEach((it, i) => {
        for (const { j, gap } of links[i]) {
          const v = list[j].allowed.filter((x) => x <= out[i] - gap).pop() ?? -1;
          if (v >= 0 && v < out[j]) { out[j] = v; changed = true; } // 못 맞추면 선이수 과목은 그대로 두고 뒤 과목이 'prereq' 가 된다
        }
      });
      if (!changed) break;
    }
    return out;
  };
  // chain: 여러 학기 수강하는 과목은 뒤 칸이 들어갈 학기를 남기고 앞 칸부터 채운다(넣을 수 있는 학기 수까지만. 넘는 칸은 어차피 못 넣는다)
  const chain = list.map((it, i) => { const ns = turnsOf[i] || [], k = ns.indexOf(i); return k > 0 && k < it.allowed.length ? [{ j: ns[k - 1], gap: 1 }] : []; });
  const latest = latestBy(firm.map((x, i) => [...x, ...chain[i]])), latestHard = latestBy(list.map((it) => it.req)); // latestHard: 번호 차례는 빼고 꼭 지킬 것만
  // 권장 선이수까지 지키려면(update178): 뒤 과목이 들어갈 자리를 남기는 늦은 끝(softLatest)과, 앞 과목이 먼저 들어갈 자리를 남기는 이른 끝(softFirst)
  const softLatest = latest.slice(), softFirst = list.map((it) => it.allowed[0] ?? -1);
  const softEdges = list.flatMap((it, i) => [...firm[i], ...chain[i], ...it.soft.filter((j) => !firm[i].some((x) => x.j === j)).map((j) => ({ j, gap: gapOf(i, j) }))].map(({ j, gap }) => [j, i, gap])); // [앞, 뒤, 사이]
  for (let pass = 0; pass < list.length; pass++) {
    let changed = false;
    for (const [j, i, gap] of softEdges) {
      const back = list[j].allowed.filter((x) => x <= softLatest[i] - gap).pop(), next = list[i].allowed.find((x) => x >= softFirst[j] + gap);
      if (back != null && back < softLatest[j]) { softLatest[j] = back; changed = true; }
      if (next != null && next > softFirst[i]) { softFirst[i] = next; changed = true; }
    }
    if (!changed) break;
  }
  const followers = list.map(() => []);
  list.forEach((it, i) => { for (const j of it.soft) followers[j].push(i); });
  // 권장 학기: 편람 학년이 그 학기 학년과 같은 첫 학기(이미 지났으면 첫 넣을 수 있는 학기)
  // 이수표준형태가 있으면 그 학년과 학기 칸이 같은 첫 학기(학년이 지났으면 그 학기 칸만 맞는 첫 학기)
  // 계절학기는 넘칠 때만 쓰니 권장 학기는 정규 학기에서 고른다(정규 학기에 안 열리는 과목은 첫 계절학기)
  const prefer = (it) => {
    const reg = it.allowed.filter((i) => !terms[i].seasonal), often = same.times ? same.times(it.code) > 1 : false;
    if (!reg.length) return it.allowed[0] ?? -1;
    if (it.track.length) {
      const exact = reg.find((i) => it.track.some((x) => terms[i].grade === x.g && terms[i].half === x.h));
      if (exact != null) return exact;
      const later = reg.find((i) => terms[i].grade != null && it.track.some((x) => terms[i].grade >= x.g && (often || terms[i].half === x.h))); // 학기마다 수강하는 과목은 지난 권장 칸의 학기를 기다리지 않는다
      if (later != null) return later;
    }
    if (!it.grade) return reg[0];
    const at = reg.find((i) => terms[i].grade != null && terms[i].grade >= it.grade);
    return at ?? (terms[reg[0]].grade == null ? reg[0] : reg[reg.length - 1]); // 그 학년 뒤로 열리는 학기가 없으면(격년) 가장 가까운 앞 학기(update187)
  };

  // 필수 선이수는 뒤 과목이 제 권장 학기에 들어갈 수 있게 그보다 앞 학기로 당긴다(update187: 공학수학 1 은 편람에 2학년 과목이지만 2-1 의 기초회로이론 및 실험보다 앞이라 1-2)
  const want = list.map(prefer), pulled = list.map(() => false);
  /** 권장 칸이 바로 앞 칸의 다음 학기인 칸(2-2 다음 3-1) */
  const follows = (it) => {
    const n = nthOf(it.code), [b] = it.track, [a] = n > 1 && b ? trackOf(nthCode(plainCode(it.code), n - 1), [...new Set(it.why.map((w) => w.program))]) : [];
    return Boolean(a) && b.g * 2 + b.h - (a.g * 2 + a.h) === 1;
  };
  // 칸마다 앞 칸 다음 학기부터(update244). 이어 수강하는 칸은 바로 다음 학기에, 앞 칸까지 수강한 학생은 첫 학기부터(update248, QA 12/25: 한 학기를 쉬었거나 F 를 받으면 권장 칸을 기다리느라 다음 학기가 비었다)
  for (const ns of turns.values()) ns.forEach((n, k) => {
    const next = follows(list[n]), after = list[n].allowed.filter((i) => !terms[i].seasonal && (!k || i > want[ns[k - 1]]));
    if (k || next) want[n] = (next ? null : after.find((i) => i >= want[n])) ?? after[0] ?? want[n];
  });
  for (const n of lastly.keys()) { // 되도록 늦게, 거기 못 앉으면 앞으로(pulled). 목표 학기 다음의 방학은 다른 때가 없을 때만
    const xs = list[n].allowed, last = xs.filter((i) => i <= regIdx[regIdx.length - 1]).pop();
    if (last != null) { want[n] = last; pulled[n] = true; }
  }
  for (let pass = 0; pass < list.length; pass++) {
    let changed = false;
    list.forEach((it, i) => { for (const { j, gap } of it.req) {
      const v = list[j].allowed.filter((x) => !terms[x].seasonal && x <= want[i] - gap).pop();
      if (v != null && v < want[j]) { want[j] = v; pulled[j] = changed = true; }
    } });
    if (!changed) break;
  }

  // 3) 넣기: 선이수가 앞인 차례 → 넣을 수 있는 학기가 적은 것 → 늦어도 학기가 이른 것 → 권장 학년
  const depth = list.map(() => 0);
  for (let pass = 0; pass < list.length; pass++) {
    let changed = false;
    list.forEach((it, i) => { for (const { j } of [...firm[i], ...it.later]) if (depth[i] < depth[j] + 1) { depth[i] = depth[j] + 1; changed = true; } });
    if (!changed) break;
  }
  const tier = list.map((it) => it.tier); // 선이수 과목은 그 과목을 쓰는 과목의 차례를 따른다
  for (let pass = 0; pass < list.length; pass++) {
    let changed = false;
    list.forEach((it, i) => { for (const { j } of [...firm[i], ...it.later, ...it.soft.filter((k) => k >= stubsFrom).map((k) => ({ j: k }))]) if (tier[j] > tier[i]) { tier[j] = tier[i]; changed = true; } });
    if (!changed) break;
  }
  const softDepth = list.map(() => 0); // 권장 선이수까지 넣은 차례(같은 tier 안에서, update178)
  for (let pass = 0; pass < list.length; pass++) {
    let changed = false;
    for (const [j, i] of softEdges) if (tier[i] === tier[j] && softDepth[i] < softDepth[j] + 1) { softDepth[i] = softDepth[j] + 1; changed = true; }
    if (!changed) break;
  }
  const main = picks && picks[0] ? picks[0].program.id : null, side = (it) => (it.why.some((w) => w.program === main) ? 0 : 1); // 같은 차례면 주전공 과목부터
  const regular = list.map((it) => it.allowed.filter((i) => !terms[i].seasonal).length); // 계절학기는 넘칠 때만이라 차례는 정규 학기 수로
  const regCount = regular.map((x, n) => (turnsOf[n] ? Math.max(1, x - turnsOf[n].length + 1) : x)); // 여덟 학기에 여덟 번 수강하는 과목은 고를 학기가 하나뿐인 셈이다(update244)
  const extra = list.map((it, n) => Number(Boolean(turnsOf[n]) && turnsOf[n].indexOf(n) >= it.allowed.length)); // 남은 학기보다 많은 칸은 앞 칸을 다 놓은 뒤에
  // 자리만 차지하는 것(stub)은 그 뒤에 올 과목과 같은 tier 에서 맨 먼저: 무엇을 고르든 시간이 겹치지 않으니 앞 학기에 자리만 있으면 되는데, 권장 선이수는 차례(depth)에 들지 않아서 나중에 놓으면 그 학기가 이미 찼다
  const order = list.map((it, i) => i).sort((a, b) => extra[a] - extra[b] || tier[a] - tier[b] || Number(a < stubsFrom) - Number(b < stubsFrom) || (a < stubsFrom ? 0 : softDepth[a] - softDepth[b]) || depth[a] - depth[b] || regCount[a] - regCount[b] || softDepth[a] - softDepth[b]
    || latest[a] - latest[b] || side(list[a]) - side(list[b]) || (list[a].grade || 9) - (list[b].grade || 9) || String(list[a].code).localeCompare(String(list[b].code)));
  const seated = new Set(news.size ? opts.trace.seats.flat() : []), newly = (it) => news.size > 0 && !seated.has(keyOf(it)); // newly: 고르거나 바꾼 과목과 그것을 따라 들어온 과목(update281). 이런 과목끼리의 짝은 권장 학기가 달라도 한 학기에
  const mates = list.map((it, n) => list.flatMap((x, k) => (k !== n && kin(k, n) && (want[k] === want[n] || (newly(it) && newly(x)) || (it.cls === "교양" && x.cls === "교양" && paired(it, x))) ? [k] : []))); // 교양의 이론과 실험은 권장 학기가 달라도 한 학기에 수강해야 한다(update299)
  const tapped = [...news.keys()].flatMap((k) => [k, ...(broughtBy.get(k) || [])]), handOf = (n) => tapped.indexOf(keyOf(list[n])); // 사용자가 고른 과목과 따라 들어온 짝(열쇠, 고른 차례). handOf: 그 차례, 아니면 -1
  if (news.size) { // 고른 과목끼리는 고른 차례대로 자리를 잡는다(update281): 나중에 고른 과목이 먼저 고른 과목을 밀어내지 않는다
    const mine = [], seen = new Set(); // 같이 들어온 과목(수학연습 1)은 고른 과목 뒤에 앉아 그 학기로 따라간다
    const sit = (n) => { // 꼭 먼저 수강할 과목만 앞에 앉힌다(update302. 전에는 번호 차례로도 세워서, 미적분학 2 다음에 미적분학 1 을 고르면 먼저 고른 것이 밀렸다). 그 과목 때문에 새로 들어온 선이수(고급수학 2 의 고급수학 1)와 그 연습도
      if (seen.has(n)) return;
      seen.add(n);
      for (const { j } of [...list[n].req, ...list[n].later]) if (handOf(j) >= 0) sit(j); else if (newly(list[j])) [j, ...mates[j].filter((k) => handOf(k) < 0 && newly(list[k]))].forEach(sit);
      mine.push(n);
    };
    order.filter((n) => handOf(n) >= 0).sort((a, b) => handOf(a) - handOf(b)).forEach(sit);
    const at = order.flatMap((n, i) => (seen.has(n) ? [i] : []));
    for (const n of mine.filter((k) => !news.has(keyOf(list[k])))) { // 고른 이론이 제 선이수 뒤로 밀렸으면(수학 1 다음의 고급수학 2) 따라 들어온 그 연습도 그 뒤에
      const from = mine.indexOf(n), to = Math.max(...mine.map((k, i) => (news.has(keyOf(list[k])) && kin(k, n) ? i : -1)));
      if (to > from && !mine.slice(from, to).some((k) => [...firm[k], ...list[k].later].some((p) => p.j === n))) mine.splice(to, 0, ...mine.splice(from, 1));
    }
    mine.forEach((n, k) => { order[at[k]] = n; });
  }
  const placed = list.map(() => -1);
  const counted = (it) => (free.has(it.code) ? 0 : it.credits), sizeOf = (it) => counted(it) + (it.seat ? it.seat.credits : 0); // sizeOf: 함께 차지한 이론의 자리까지
  const left = [];
  const moves = new Map(), late = new Set(); // 옮긴 과목(opts.moves. list 차례 번호 → 학기 차례)과 그러고 나서 새로 들어온 과목(update193). 옮기기 전까지는 비어 있다
  let redo = false; // 과목을 옮겨 다시 짜는 중인가
  let clashWith = null; // 마지막 clash 에서 둘만으로도 안 되는 과목 이름
  const tryAt = (it, i, lim = cap) => {
    const t = terms[i];
    if (t.credits + sizeOf(it) > lim) return "full";
    const c = it.stub ? null : bookOf(t).get(keyOf(it)); // 자리만 차지한 것은 무엇을 고를지 모르니 시간을 보지 않는다
    if (c) {
      const others = redo ? company(i).fit : t.put.map((x) => (list[x].stub ? null : bookOf(t).get(keyOf(list[x])))).filter(Boolean);
      if (!fits([...others, c], t.half)) {
        const o = others.find((x) => !fits([x, c], t.half));
        if (o && !clashWith) clashWith = o.name;
        return "clash";
      }
    }
    return null;
  };
  const progName = new Map((picks || []).map((p) => [p.program.id, p.program.program || p.program.name || p.program.id]));
  const labelOf = (why) => {
    const w = why.find((x) => x.program === main) || why[0], cert = w && certs.find((c) => c.id === w.program);
    if (!w) return null;
    if (cert) return w.row == null ? `${cert.name} ${w.name}` : cert.name; // row 가 없으면 그 과정의 과목에 필요한 선이수
    return w.program === main || !w.program ? w.name : `${progName.get(w.program)} ${w.name}`;
  };
  // 과목도 학기 목표 학점 안의 학기부터(update172, 프론트엔드 12/3 '목표를 늦추면 과목은 앞 장에 몰리고 6학년 2학기는 0학점'): 목표 학점은 넣을 것 모두
  // (과목, 자리, 교양 총 학점에 모자란 교양 자리, 졸업 학점까지의 일반선택 자리) ÷ 학기 수(상한 안). 목표 안에 넣을 학기가 없으면 상한 안에서 찾는다
  const gradCredits = Number(opts.total) || (picks && picks[0] && picks[0].version && picks[0].version.credits && picks[0].version.credits.grad) || 130;
  const slotSum0 = slots.reduce((s, x) => s + x.credits, 0);
  const geSlots0 = slots.filter((x) => x.kind === "ge").reduce((s, x) => s + x.credits, 0);
  const never = (it) => !it.allowed.length && !it.upcoming && !recentYears(it.offer, 1).length && !recentYears(it.offer, 2).length; // 이제 안 열리는 과목
  const geItems = list.filter((it) => it.cls === "교양" && !never(it)).reduce((s, it) => s + it.credits, 0); // 이제 안 열리는 과목의 학점은 다른 교양으로 채운다(update281)
  const geExtra0 = geTotal && geTotal.left > geSlots0 + geItems ? geTotal.left - geSlots0 - geItems : 0;
  const allCredits = list.reduce((s, it) => s + it.credits, 0);
  const free0 = Math.max(0, gradCredits - (Number(opts.earned) || 0) - allCredits - slotSum0 - geExtra0);
  const load = list.reduce((s, it) => s + counted(it), 0) + slotSum0 + geExtra0 + free0;
  const goal = regIdx.length ? Math.min(cap, Math.max(1, Math.ceil(load / regIdx.length))) : cap; // 계절학기는 넘칠 때만이라 정규 학기 수로 나눈다
  const since = (it, i) => it.later.filter((p) => termOrder(terms[i].term) >= termOrder(p.from)); // 그 학기에 이미 필수가 된 선이수
  /** 여러 학기 수강하는 과목 n 의 다른 칸이 학기 i 에 있나(update244) */
  const twinAt = (n, i) => (turnsOf[n] || []).some((k) => k !== n && placed[k] === i);
  const shuns = list.map((it) => (news.get(keyOf(it)) || {}).shun);
  /** 꼭 지킬 앞 과목이 다 앞에 있는 학기들(어느 것이 로드맵에 못 들어갔으면 없다) */
  const hardOf = (n) => {
    const it = list[n], fine = (i) => it.req.every((p) => i >= placed[p.j] + p.gap) && since(it, i).every((p) => placed[p.j] >= 0 && i >= placed[p.j] + p.gap);
    return it.req.some((p) => placed[p.j] < 0) ? [] : it.allowed.filter((i) => terms[i].term !== shuns[n] && i <= latestHard[n] && !twinAt(n, i) && fine(i) && heirs[n].every((k) => placed[k] < 0 || i < placed[k]));
  };
  /** 과목 n 을 앞 과목 j 의 어느 학기 다음부터 두나: j 가 놓인 학기. 자리만 차지한 것(stub)이 n 의 권장 학기에 있으면 그 학기에도 둔다(update303, QA 1/2: 학과가 2학년 2학기에 권하는 공학수학 3 이 공학수학 2 를 고를 자리와
   *  한 학기라고 4학년 2학기까지 밀렸다. 학과의 표도 둘을 한 학기에 둔다) */
  const pastOf = (n, j) => placed[j] - Number(!gapOf(n, j) && placed[j] === want[n]);
  const seqOf = (n) => (list[n].seq != null ? pastOf(n, list[n].seq) : -1);
  /** 권장 학기가 같은 이론과 그 연습·실험은 한 학기에(양자물리와 양자물리 연습, update187): 짝이 놓인 학기, 없으면 -1 */
  const mateAt = (n) => Math.max(-1, ...mates[n].map((k) => placed[k]));
  /** 번호 차례 때문에 못 넣는 과목이 갈 수 있는 학기: 앞 번호와 같은 학기나 뒤, 그것도 안 되면 그 앞(제 권장 학기보다 앞은 아니다. 대기역학 2 를 1학년에 두지 않는다. update187) */
  const looseOf = (n, hard) => { const s = seqOf(n); return hard.filter((i) => i >= s || i >= want[n]).sort((a, b) => Number(a < s) - Number(b < s) || Number(terms[a].seasonal) - Number(terms[b].seasonal) || (a < s ? b - a : a - b)); };
  /** 권장 학년보다 두 학년 넘게 이른 학기인가(4학년의 세계사교재연구 및 지도법을 1학년에). 뒤 과목 때문에 당긴 선이수는 아니다(update248) */
  const tooSoon = (n, i) => !pulled[n] && list[n].grade != null && terms[i].grade != null && list[n].grade - terms[i].grade >= 2;
  /** 과목 n 의 자리 → { at: 학기 차례, 없으면 -1, why, w: 시간이 겹치는 과목 이름 }. 너무 이른 학기(tooSoon)는 last 일 때만. near: { ok: 이 학기에 둘까, by: 권장 학기 대신 쓸 차례 }(update281) */
  const seat = (n, last = false, near = null) => {
    const it = list[n];
    if (!it.allowed.length) return { at: -1, why: never(it) ? "not_offered" : "no_term" };
    const can = hardOf(n), hard = last ? can : can.filter((i) => !tooSoon(n, i) && (!near || near.ok(i)));
    if (!hard.length && can.length) return { at: -1, why: "full" };
    if (!hard.length) return { at: -1, why: turnsOf[n] && it.allowed.every((i) => twinAt(n, i)) ? "times" : "prereq" };
    const seqAt = seqOf(n), after = Math.max(seqAt, ...it.req.map((p) => placed[p.j] + p.gap - 1));
    const open = hard.filter((i) => i > seqAt && i <= latest[n]);
    // 권장 선이수를 지키는 학기부터(앞 과목 뒤, 먼저 넣은 뒤 과목 앞), 없으면 나머지(update178)
    const lo = Math.max(after, ...it.soft.map((j) => pastOf(n, j))), hi = Math.min(softLatest[n], ...followers[n].map((k) => (placed[k] < 0 ? terms.length : placed[k] - 1)));
    const nice = (i) => i > lo && i <= hi && i >= softFirst[n];
    // 권장 학기부터 뒤로, 그다음 그 앞으로. 뒤 과목 때문에 당긴 필수 선이수는 당긴 학기부터 앞으로, 그다음 뒤로
    const rank = (idx, from) => {
      if (near && near.by) return idx.sort(near.by);
      const at = Math.max(want[n], from + 1), first = (i) => (pulled[n] ? i <= at : i >= at);
      return idx.sort((a, b) => Number(!first(a)) - Number(!first(b)) || (pulled[n] === first(a) ? b - a : a - b));
    };
    const groups = [rank(open.filter(nice), lo), rank(open.filter((i) => !nice(i)), after)].filter((g) => g.length), ranked = groups.flat();
    let why = null;
    clashWith = null;
    const beside = mateAt(n);
    if (ranked.includes(beside) && !tryAt(it, beside, terms[beside].cap)) return { at: beside };
    for (const g of groups) for (const lim of goal < cap && !(near && near.by) && !lastly.has(n) ? [goal, cap] : [cap]) for (const i of g.filter((x) => !terms[x].seasonal)) {
      // 권장 학기에는 목표보다 조금 더 담아도 된다(update187: 수의학과 기초수의학통합실습 3 이 2학점 때문에 2년 뒤로 밀렸다)
      const r = tryAt(it, i, lim === goal && i === want[n] && it.grade ? Math.min(cap, goal + RM_OVER) : lim);
      if (!r) return { at: i };
      if (lim === cap) why = why === "clash" ? why : r;
    }
    // 정규 학기에 못 넣으면 계절학기(update175, 학기당 seasonCap), 그것도 안 되면 번호 차례를 어기고
    for (const i of [...ranked.filter((x) => terms[x].seasonal), ...looseOf(n, hard.filter((x) => !ranked.includes(x)))]) {
      const r = tryAt(it, i, terms[i].cap);
      if (!r) return { at: i };
      why = why === "clash" ? why : r;
    }
    return { at: -1, why: why || "full", w: why === "clash" ? clashWith : null };
  };
  const put = (n, i, at = terms[i].put.length) => { placed[n] = i; terms[i].put.splice(at, 0, n); terms[i].credits += sizeOf(list[n]); };
  /** 놓인 과목 n 이 지금 지키고 있는 차례(권장 선이수와 이름 번호, 앞과 뒤 모두)를 그대로 지키는 학기인가(update279). 앞에 둘 필수 선이수는 hardOf 가 본다. must 면 n 이 필수 선이수인 과목보다 앞인지만(update283) */
  const keepsLinks = (n, must = false) => {
    const at = placed[n], it = list[n], fore = must ? [] : [...it.soft, ...(it.seq != null ? [it.seq] : [])].filter((j) => placed[j] >= 0 && placed[j] < at);
    const aft = list.flatMap((x, k) => (placed[k] < 0 ? [] : [...[...x.req, ...since(x, placed[k])].filter((p) => p.j === n).map((p) => placed[k] - p.gap), ...(!must && (x.seq === n || x.soft.includes(n)) ? [placed[k] - 1] : [])])).filter((i) => i >= at);
    return (i) => fore.every((j) => placed[j] < i) && aft.every((k) => i <= k);
  };
  const lift = (n) => { const t = terms[placed[n]], at = t.put.indexOf(n); t.put.splice(at, 1); t.credits -= sizeOf(list[n]); placed[n] = -1; return at; };
  /** 과목 n 과, 따라 들어와서 이제 자리를 잡을 그 짝까지 다 들어가는 학기인가(update281). 그런 짝이 없으면 null */
  const pairFits = (n) => {
    const pair = mates[n].filter((k) => placed[k] < 0 && newly(list[k]));
    return !pair.length ? null : (i) => {
      if (tryAt(list[n], i, terms[i].cap)) return false;
      put(n, i);
      const fine = pair.every((k) => hardOf(k).includes(i) && !tryAt(list[k], i, terms[i].cap));
      lift(n);
      return fine;
    };
  };
  /** 과목 n 을 막은 과목 하나를 다른 학기로 옮기고 그 자리에 넣는다(update187: 양자물리 및 교육 2 는 격년이라 그 학기뿐인데 해마다 열리는 물리교육론이 먼저 들어가 겹쳤다).
   *  옮기는 과목도 선이수와 번호 차례를 지키는 학기로만 간다. deep 이 1 이면 그 과목이 갈 자리가 없을 때 그 자리를 막은 과목을 하나 더 옮긴다(update271. 더 깊이는 하지 않는다:
   *  처음에 놓은 n 을 도로 옮기게 된다). room: 옮기는 과목이 갈 수 있는 학기인가.
   *  calm 이면 비켜 주는 과목이 권장 선이수도 어기지 않고 계절학기로도 가지 않게 한다(update279) */
  const swap = (n, deep = opts.deep || 0, room = () => true, calm = false, hand = true) => {
    const back = (m) => list.flatMap((x, k) => (placed[k] < 0 ? [] : [...x.req, ...since(x, placed[k]), ...(x.seq != null ? [{ j: x.seq, gap: 1 }] : [])].filter((p) => p.j === m).map((p) => placed[k] - p.gap)));
    const near = (k) => (a, b) => Number(terms[a].seasonal) - Number(terms[b].seasonal) || Math.abs(a - want[k]) - Math.abs(b - want[k]);
    // 사용자가 고른 과목은 다른 과목을 어디서 비켜도 안 될 때만 비킨다(update302, QA 1/2)
    for (const last of tapped.length && hand ? [false, true] : [false]) for (const i of looseOf(n, hardOf(n).filter((x) => !tooSoon(n, x) && room(x))).sort(near(n))) {
      for (const m of terms[i].put.filter((k) => mateAt(k) !== i && handOf(k) >= 0 === last).reverse()) {
        const keeps1 = calm ? keepsLinks(m) : null, at = lift(m);
        if (!tryAt(list[n], i, terms[i].cap)) {
          put(n, i);
          const end = Math.min(terms.length, ...back(m)), other = (k) => k !== i && k <= end && k > seqOf(m) && (!calm || (keeps1(k) && !terms[k].seasonal)); // n 을 놓고 나서 잰다: m 이 n 과 같은 학기에 들어도 되는 선이수면 n 보다 뒤로 가지 않게
          const to = hardOf(m).filter((k) => other(k) && !tooSoon(m, k)).sort(near(m)).find((k) => !tryAt(list[m], k, terms[k].cap));
          if (to != null) { put(m, to); return true; }
          if (deep > 0 && swap(m, deep - 1, other, false, last)) return true;
          lift(n);
        }
        put(m, i, at);
      }
    }
    return false;
  };
  /** 학기 i 의 과목들(편람 과목) → { fit: 함께 들을 수 있는 것, off: 시간이 겹쳐 빠진 것 }(update193). 옮기지 않은 과목은 늘 fit 이고, 옮긴 과목은 시간이 맞는 것만 fit 이다(안 열리는 학기로 옮긴 것은
   *  시간이 없어 뺀다). skip: 빼고 볼 과목 열쇠, soft: 옮기고 나서 새로 들어온 과목도 본다(다시 짜면 비켜 가는 과목이라 까닭을 볼 때는 뺀다) */
  const company = (i, skip = null, soft = true) => {
    const t = terms[i], fit = [], off = [];
    const push = (key, sure) => { const c = key === skip ? null : asBook(t, key); if (c) (sure || fits([...fit, c], t.half) ? fit : off).push(c); };
    for (const n of t.put) if (!moves.has(n) && (soft || !late.has(n))) push(keyOf(list[n]), true);
    for (const x of t.extra) if (x.from === i && (soft || !x.soft)) push(x.key, true);
    for (const n of t.put) if (moves.has(n) && list[n].allowed.includes(i)) push(keyOf(list[n]), false);
    for (const x of t.extra) if (x.from !== i && x.secsAt(t).length) push(x.key, false);
    return { fit, off };
  };
  /** 외국어 진행 강좌 줄 f 를 채우려고 넣은 과목 c(편람 과목. f 가 없으면 그 과목의 짝, update283): from 은 처음 넣은 학기 차례, home 은 원래 학기로 보일 차례(짝을 따라가면 그 학기), soft 는 과목을 옮기고 나서
   *  새로 넣었나(다시 짜면 바뀌는 과목이라 옮기지 못한다). secsAt(t) 는 그 학기에 수강할 수 있는 분반(안 열리면 빈 목록)이다. 전공 조건을 채우려고 넣은 과목(major)은 그 언어로 진행하는 분반만이고,
   *  교양 자리에 넣은 과목은 다른 학기에서는 아무 분반이나 된다(update298): 학생은 수학 2 를 여름학기에 들으려는 것이지 외국어로 들으려는 것이 아니다 */
  const extraOf = (c, f, from, soft, major = false) => ({ key: same(c.id), credits: Number(c.credit) || 0, from, home: from, soft, secsAt: (t) => {
    const b = bookOf(t).get(same(c.id)) || c;
    return !openIn(c.id, t) ? [] : f && (major || t === terms[from]) ? secsOf(b.id, t, f) : b.sections.map((x) => pad(x.no));
  } });
  /** 과목(열쇠 key, 그 학기 편람의 과목 c)을 학기 i 에 두면 시간이 겹치는 과목의 이름. 안 겹치면 undefined, 둘만으로는 안 겹치면 null */
  const clashAt = (i, key, c) => {
    const { half } = terms[i], { fit, off } = company(i, key, false), hit = [...fit, ...off].find((x) => !fits([x, c], half));
    return hit ? hit.name : fits([...fit, c], half) ? undefined : null;
  };
  /** 학기 i 에서 그 과목과 자리를 뺀 학점 */
  const loadAt = (i, key) => terms[i].put.filter((k) => keyOf(list[k]) !== key && !late.has(k)).reduce((s, k) => s + counted(list[k]), 0)
    + terms[i].extra.filter((x) => x.key !== key && !x.soft).reduce((s, x) => s + x.credits, 0);
  const asBars = (reasons) => ({ reason: reasons.length ? reasons[0].reason : null, with: reasons.length ? reasons[0].with : null, reasons });
  /** 과목 n 을 학기 i 에 두면 생기는 문제들 → { reason, with, reasons: [{ reason, with }] }(첫째 것과 모두, 머리 글의 차례. update193). 나머지 과목은 지금 자리 그대로로 본다 */
  const barsOf = (n, i) => {
    const it = list[n], t = terms[i], open = it.allowed.includes(i), at = (k) => (k === n ? i : placed[k]), reasons = [];
    const bar = (reason, who = null) => reasons.push({ reason, with: who });
    // 앞 과목 묶음 p(하나만 먼저 들으면 된다)를 here 학기까지 못 끝내나. 로드맵에 하나도 없으면 필수일 때만(거꾸로 못 듣는 짝은 없으면 그만이다)
    const inPlan = (p) => p.js.filter((k) => at(k) >= 0).sort((a, b) => at(a) - at(b));
    const lacks = (p, here) => { const ks = inPlan(p); return ks.length ? ks.every((k) => here < at(k) + p.gap) : p.show !== false; };
    if (!open) bar("not_offered");
    const names = (ks) => [...new Set(ks.map((k) => list[k].name))];
    for (const name of names([...it.req, ...since(it, i)].filter((p) => lacks(p, i)).map((p) => inPlan(p)[0] ?? p.j))) bar("prereq", name);
    const next = order.filter((k) => k !== n && placed[k] >= 0 && !late.has(k) && [...list[k].req, ...since(list[k], placed[k])].some((p) => p.js.includes(n) && lacks(p, placed[k]))).sort((a, b) => placed[a] - placed[b]);
    for (const name of names(next)) bar("next", name);
    const c = open ? bookOf(t).get(keyOf(it)) : null, hit = twinAt(n, i) ? it.name : c ? clashAt(i, keyOf(it), c) : undefined; // 한 학기에 같은 과목을 둘은 못 듣는다
    if (hit !== undefined) bar("clash", hit);
    if (counted(it) && loadAt(i, keyOf(it)) + counted(it) > t.cap) bar("full");
    return asBars(reasons);
  };
  /** 외국어 진행 강좌를 채우려고 넣은 과목 x 를 학기 i 에 두면 생기는 문제들. 수강할 수 있는 분반(secsAt)이 없는 학기는 안 열리는 학기다 */
  const barsOfExtra = (x, i) => {
    const t = terms[i], secs = x.secsAt(t), c = secs.length ? bookOf(t).get(x.key) : null, hit = c ? clashAt(i, x.key, onlySecs(c, secs)) : undefined;
    return asBars([...(secs.length ? [] : [{ reason: "not_offered", with: null }]), ...(hit !== undefined ? [{ reason: "clash", with: hit }] : []),
      ...(loadAt(i, x.key) + x.credits > t.cap ? [{ reason: "full", with: null }] : [])]);
  };
  const missed = new Map(); // 못 넣은 과목 → 까닭
  const trace = opts.trace || { slotAt: new Map(), foreign: [], seats: [], left: [], unlaid: 0, home: new Map() };
  const asked = new Map(Object.entries(opts.moves || {}).map(([code, term]) => [same(code), terms.findIndex((t) => t.term === term)]).filter(([, i]) => i >= 0)); // 과목 열쇠 → 학기 차례
  // 외국어 진행 강좌를 채우려고 넣었던 과목도 제자리에 둔다(그 과목을 옮겼으면 그 학기에). secs: 그 학기에 들을 분반(없는 학기면 처음 고른 것). 사용자가 바꿔 넣은 과목이면 그 과목이 채운다(update228)
  // 교양 자리에 넣었던 것은 바꾸지 않았고, 고른 과목을 넣고도 그 줄의 자리에 들 때만 둔다(update281): '생명과학을 위한 수학 1'을 고르면 넣어 둔 수학 1 은 빠지고 외국어 진행 강좌는 아래에서 다시 찾는다
  const rooms = slots.map((s) => ({ s, left: s.credits })), sits = (r) => {
    if (!news.size || !(r.slot || "").startsWith("ge|")) return true;
    const x = olds.has(r.key) ? null : rooms.find(({ s, left }) => left > 0 && r.slot.startsWith(`${s.kind}|${s.program}|${s.row}|`) && (s.options || []).some((c) => same(c) === r.key));
    if (x) x.left -= r.credits;
    return Boolean(x);
  };
  const pinned = new Set(); // 제자리에 둘 과목. 짝(mate, update283)은 그 강좌(of)를 둘 때만
  /** 외국어 진행 강좌로 넣은 과목(trace.foreign 의 r)과 한 학기에 있던 짝의 열쇠들: 같이 넣은 과목이나 목록의 과목 */
  const besideOf = (r) => [...trace.foreign.filter((y) => y !== r && y.c && y.at === r.at && pinned.has(y.key)).map((y) => ({ code: y.c.id, name: y.c.name })), ...trace.seats[r.at].filter((k) => index.has(k)).map((k) => list[index.get(k)]).filter((y) => y.cls === "교양")]
    .filter((y) => paired({ code: r.c.id, name: r.c.name }, y)).map((y) => same(y.code));
  const pins = new Map(trace.foreign.filter((r) => (r.act === "add" || (r.act === "mate" && pinned.has(r.of))) && !(news.size && index.has(r.key)) && sits(r) && pinned.add(r.key)).map((r) => {
    const to = besideOf(r).map((k) => asked.get(k)).find((i) => i != null && i !== r.at) ?? null, alone = asked.get(r.key); // 짝을 옮겼으면 따라간다(update283. 둘 다 외국어 진행 강좌로 센 것도, update298)
    const own = extraOf(r.c, foreignRows[r.f], r.at, false, r.kind === "foreign"), led = to != null && own.secsAt(terms[to]).length > 0, x = !led ? own : alone == null ? { ...own, home: to } : { ...own, apart: true };
    const at = alone ?? (led ? to : r.at), there = x.secsAt(terms[at]), again = at !== r.at && there.length > 0; // again: 열리는 학기로 옮겼다. 교양 자리에 넣은 과목의 분반은 아래에서 다시 고른다
    return [r.key, { ...r, x, at, from: r.at, again, first: r.secs, secs: !again || !r.secs ? r.secs : r.kind === "foreign" ? there : null }];
  }));
  const pinAt = (r, i, secs) => { terms[i].extra.push(r.x); terms[i].credits += r.credits; if (secs) limit(terms[i], r.key, secs); };
  const pinDown = () => { // 그 과목들과, 외국어 진행 강좌로 센 과목의 분반을 제자리에. 과목을 바꿀 때는 옮긴 것도 먼저 옮기기 전 학기에 둔다: 고른 과목이 옮긴 과목을 피해 다른 학기로 가지 않는다(update298)
    for (const r of pins.values()) if (news.size) pinAt(r, r.from, r.first); else pinAt(r, r.at, r.secs);
    for (const r of trace.foreign) if (r.act === "mark" && !moves.has(index.get(r.key)) && !pins.has(r.key) && (!news.size || placed[index.get(r.key)] === r.at)) limit(terms[r.at], r.key, r.secs);
  };
  // 바꾼 과목이 있으면(update228) 나머지는 바꾸지 않은 로드맵의 학기에 먼저 앉히고 새로 든 과목만 자리를 찾는다. gone: 새 교양 과목이 대신한 자리(slotKey), wished: 자리에서 고른 과목 → 누른 학기
  const gone = new Set(), wished = new Map(), rowSlots = (w) => [...trace.slotAt].filter(([k]) => ["ge", "free"].some((kind) => k.startsWith(`${kind}|${w.program}|${w.row}|`))); // free: 트랙 자리(update246)
  /** 바꿔 들어온 과목의 자리: 옛 과목이 있던 학기(제 권장 학기보다 앞이면 null). 자리에서 고른 것이면 누른 자리의 학기나 거기서 가까운 학기(update281), 그 학기를 모르면 그 줄의 자리가 있던 학기(권장 학기에 가까운 것).
   *  null 이면 보통 차례로 찾는다 */
  const swapSeat = (n, now = -1) => { // now: 옛 과목이 비켜 가 있던 학기(ghosts)
    const key = keyOf(list[n]), x = news.get(key), w = took.get(key);
    if (!x || !w) return null;
    const hard = hardOf(n), ok = (i) => i >= want[n] && hard.includes(i) && !tryAt(list[n], i, terms[i].cap);
    if (x.fromKey) {
      const i = now >= 0 ? now : trace.seats.findIndex((ks) => ks.includes(x.fromKey));
      return i >= 0 && ok(i) ? { at: i, order: trace.seats[i].slice(0, trace.seats[i].indexOf(x.fromKey)).filter((k) => placed[index.get(k)] === i).length } : null;
    }
    const held = new Set([...pins.values()].map((r) => r.slot)); // 외국어 진행 강좌로 넣은 과목이 쓴 자리는 나중에
    const beside = mateAt(n), mate = beside >= 0 && ok(beside) ? beside : null; // 함께 고른 이론과 그 연습(수학 1 과 수학연습 1)은 한 학기에(update281)
    const wish = mate == null ? terms.findIndex((t) => t.term === x.near) : -1, near = mate ?? (wish < 0 ? want[n] : wish), far = (i) => Math.abs(i - near); // wish: 누른 자리의 학기(update281)
    const spots = rowSlots(w).filter(([k, v]) => !gone.has(k) && (mate != null || wish >= 0 || ok(v.at))).sort((a, b) => Number(held.has(a[0])) - Number(held.has(b[0])) || far(a[1].at) - far(b[1].at) || a[1].at - b[1].at);
    let [spot] = spots, at = mate ?? (spot && spot[1].at);
    if (wish >= 0) {
      wished.set(n, wish);
      const none = (i) => Number(!spots.some(([, v]) => v.at === i)), by = (a, b) => far(a) - far(b) || none(a) - none(b) || b - a;
      const both = pairFits(n), go = (fine) => (hard.includes(wish) && !tooSoon(n, wish) && fine(wish) ? wish : seat(n, false, { ok: fine, by }).at);
      const then = list.flatMap((x, k) => (placed[k] >= 0 && handOf(k) >= 0 && (x.seq === n || x.soft.includes(n)) ? [placed[k]] : [])); // 먼저 고른 뒤 과목의 학기: 미적분학 2 를 고른 다음의 미적분학 1 은 그보다 앞에(update302)
      at = -1;
      for (const fine of [...(both ? [both] : []), (i) => !tryAt(list[n], i, terms[i].cap)]) for (const ok of [...(then.length ? [(i) => fine(i) && then.every((k) => i < k)] : []), fine]) if (at < 0) at = go(ok);
      if (at < 0) return null;
      spot = spots.find(([k, v]) => v.at === at && !held.has(k)) || spot; // 그 학기에 그 줄의 자리가 없으면 누른 자리가 없어진다
    }
    if (spot) gone.add(spot[0]);
    return at == null ? null : { at };
  };
  if (news.size) {
    redo = true;
    trace.seats.forEach((ks, i) => { for (const k of ks) { const n = index.get(k); if (n != null && placed[n] < 0 && list[n].allowed.includes(i)) put(n, i); } });
    for (const [k, g] of ghosts) { const i = trace.seats.findIndex((ks) => ks.includes(news.get(k).fromKey)); if (i >= 0) put(g, i); }
    pinDown();
  }
  /** 따라 들어온 과목 n 의 자리: 그 짝까지 다 들어가는 학기, 없으면 null */
  const pairSeat = (n) => { const both = newly(list[n]) && pairFits(n), s = both ? seat(n, false, { ok: both }) : null; return s && s.at >= 0 ? s : null; };
  const unseated = (n) => { const k = keyOf(list[n]); return Number(news.size > 0 && !news.has(k) && trace.left.includes(k)); }; // 바꾸기 전부터 자리가 없던 과목은 맨 뒤로: 옛 과목이 나간 자리는 바꾼 과목의 것이다(update295)
  /** 못 넣은 과목 n 을 다시: 앞 과목이 그새 들어갔거나, 막은 과목을 옮기면 되는 것. 과목을 바꿀 때는 나머지가 제자리에 있는 것이 먼저라 많이 이른 학기도 본다(update248) */
  const retry = (n) => {
    const s = seat(n, news.size > 0);
    if (s.at >= 0) put(n, s.at);
    if (s.at >= 0 || (["clash", "full"].includes(s.why) && (!news.size || !trace.left.includes(keyOf(list[n]))) && swap(n))) missed.delete(n); else missed.set(n, s); // 바꿀 때는 새로 든 과목만 다른 과목을 밀어낸다(update228)
  };
  for (const n of [...order].sort((a, b) => unseated(a) - unseated(b))) if (placed[n] < 0 && !list[n].ghost) {
    const g = ghosts.get(keyOf(list[n])), now = g == null ? -1 : placed[g];
    if (now >= 0) lift(g);
    const s = swapSeat(n, now) || pairSeat(n) || seat(n);
    if (s.at >= 0) put(n, s.at, s.order); else if (handOf(n) >= 0) retry(n); else missed.set(n, s); // 고른 과목은 바로 다시(update302): 뒤에 고른 과목이 먼저 앉으면 이 과목의 자리가 달라진다
  }
  for (const g of ghosts.values()) if (placed[g] >= 0) lift(g);
  for (const n of [...missed.keys()]) retry(n);
  for (const n of [...missed.keys()]) { const s = seat(n, true); if (s.at >= 0) { put(n, s.at); missed.delete(n); } else missed.set(n, s); } // 그래도 안 되면 많이 이른 학기에라도
  // 교양 이론과 그 실험이나 연습이 다른 학기에 앉았으면 한 학기로 모은다(update283). 과목을 바꿀 때는 고르거나 따라온 과목의 짝만: 나머지는 움직이지 않는다
  const eased = (m) => newly(list[m]) || (list[m].cls === "교양" && /연습|실험/.test(list[m].name)); // 이름 번호 차례를 어겨도 되나. 실험과 연습은 제 이론을 따라간다: 물리학 1 을 고르면 물리학실험 2 보다 앞에 있던 물리학실험 1 도 온다
  /** 과목 n 의 학기부터, 둘 다 앉을 수 있는 가까운 정규 학기로. 없으면 그대로 둔다. summer 면 계절학기로 */
  const join = (n, k, summer = false) => {
    const [a, b] = [n, k].map((m) => ({ m, from: placed[m], keeps1: keepsLinks(m, eased(m)) })), was = [a, b].map(({ m }) => lift(m));
    const goes = ({ m, keeps1 }, i) => hardOf(m).includes(i) && keeps1(i) && !tooSoon(m, i) && !tryAt(list[m], i, terms[i].cap);
    for (const i of terms.map((_, i) => i).filter((i) => (!summer && i === a.from) || Boolean(terms[i].seasonal) === summer).sort((x, y) => Math.abs(x - a.from) - Math.abs(y - a.from))) {
      if (!goes(a, i)) continue;
      put(n, i, i === a.from ? was[0] : undefined);
      if (goes(b, i)) { put(k, i); return; }
      lift(n);
    }
    put(k, b.from, was[1]);
    put(n, a.from, was[0]);
  };
  const torn = (n, k) => placed[n] >= 0 && placed[k] >= 0 && placed[k] !== placed[n];
  for (const n of order) if (news.size ? newly(list[n]) : list[n].cls === "교양") for (const k of mates[n]) if (torn(n, k)) join(n, k);
  // 누른 자리의 학기가 차서 다른 학기에 앉은 고른 과목은, 거기 먼저 앉았던 과목이 제 짝을 따라 나갔으면 이제 누른 학기로(update301). 한 학기에 있는 짝도 함께
  for (const [n, wish] of wished) {
    const from = placed[n], xs = [n, ...mates[n].filter((k) => placed[k] === from)];
    if (from < 0 || from === wish || !xs.every((m) => newly(list[m]))) continue;
    const keeps1 = xs.map((m) => keepsLinks(m, true)), was = xs.map((m) => lift(m)), done = xs.filter((m, j) => {
      const fine = hardOf(m).includes(wish) && keeps1[j](wish) && !tooSoon(m, wish) && !tryAt(list[m], wish, terms[wish].cap);
      if (fine) put(m, wish);
      return fine;
    });
    if (done.length < xs.length) { done.forEach((m) => lift(m)); xs.map((m, j) => [m, was[j]]).reverse().forEach(([m, at]) => put(m, from, at)); }
  }
  /** 놓인 과목 n 을 room 인 정규 학기로 옮긴다(update279). 지금 지키고 있는 차례는 어기지 않고, 그 학기를 막은 과목이 있으면 하나까지 비키게 한다. 안 되면 제자리에 두고 false */
  const settle = (n, room) => {
    const from = placed[n], keeps1 = keepsLinks(n), ok = (i) => !terms[i].seasonal && room(i) && keeps1(i), at = lift(n);
    const can = hardOf(n).filter((i) => ok(i) && !tooSoon(n, i)).sort((a, b) => Math.abs(a - want[n]) - Math.abs(b - want[n]));
    const to = can.find((i) => !tryAt(list[n], i, terms[i].cap));
    if (to != null) { put(n, to); return true; }
    if (swap(n, 0, ok, true)) return true;
    put(n, from, at);
    return false;
  };
  // 그래도 떨어진 교양의 짝(update299): 한 학기에 있는 과목 하나를 비키게 하거나, 정규 학기가 다 찼으면 둘 다 계절학기로. 아무것도 안 한 학생에게 떨어졌다는 경고가 보이지 않게
  if (!news.size) for (const n of order) if (list[n].cls === "교양") for (const k of mates[n]) if (torn(n, k) && !settle(k, (i) => i === placed[n]) && !settle(n, (i) => i === placed[k])) join(n, k, true);
  // 자리가 없어서 이름 2 를 이름 1 과 같은 학기나 그 앞에 둔 짝(looseOf)을 바로잡아 본다(update279): 이름 2 를 뒤로, 안 되면 이름 1 을 앞으로, 그것도 안 되면 1 을 당기고 2 를 그 뒤로.
  // 이론과 한 학기에 둔 연습이 있는 과목은 떼지 않는다
  if (!news.size) for (const n of order) {
    const j = list[n].seq, at = placed[n], was = placed[j];
    if (j == null || at < 0 || was < 0 || at > pastOf(n, j)) continue;
    const free = mateAt(n) !== at;
    if ((free && settle(n, (i) => i > was)) || mateAt(j) === was || settle(j, (i) => i < at) || !free) continue;
    const seats = placed.slice(), held = terms.map((t) => [t.put.slice(), t.credits]);
    if (!settle(j, (i) => i < was) || settle(n, (i) => i > placed[j])) continue;
    seats.forEach((i, k) => { placed[k] = i; });
    terms.forEach((t, i) => { [t.put, t.credits] = held[i]; });
  }
  // 교과인증과정의 자리(update289)마다 둘 학기를 먼저 잡는다(opts.vacate): 고를 과목이 열리는 학기가 다 찼거나 시간이 겹치면 거기 있는 졸업 요건의 과목 하나를 다른 정규 학기로 비킨다(고른 전선부터).
  // 지금 지키고 있는 차례(settle)와 한 학기에 둔 이론과 연습은 그대로 둔다
  const saved = new Map(), satNow = () => [...certNow()].flatMap(([c, now]) => [...now.used].map((k) => ({ c, m: certPool(c).get(k), at: placed[index.get(k)] })).filter((x) => x.at >= 0)); // saved: 자리 → 잡아 둔 학기 차례
  if (opts.vacate && !news.size) {
    const rows = [...lead].filter(([, x]) => x.seat).map(([s, { seat: x }]) => ({ s, x, late: certLate(x), open: terms.filter((t) => x.ms.some((m) => openIn(m.code, t))).length })).sort((a, b) => Number(a.late) - Number(b.late) || a.open - b.open);
    const room = (i) => terms[i].cap - terms[i].credits - sumOf([...saved].filter(([, k]) => k === i).map(([s]) => s.credits));
    const evict = (i, need, fine) => terms[i].put.filter((n) => list[n].tier < 3 && !turnsOf[n] && mateAt(n) !== i && room(i) + sizeOf(list[n]) >= need).sort((a, b) => list[b].tier - list[a].tier).some((n) => {
      const seats = placed.slice(), was = terms.map((t) => [t.put.slice(), t.credits]), size = sizeOf(list[n]);
      if (settle(n, (k) => k !== i && (room(k) >= size || terms[k].credits + size > terms[k].cap)) && room(i) >= need && terms.every((t, k) => room(k) >= 0) && fine(i)) return true;
      seats.forEach((k, m) => { placed[m] = k; });
      terms.forEach((t, k) => { [t.put, t.credits] = was[k]; });
      return false;
    });
    for (const { s, x } of rows) {
      if (certPrior.length) certSat = satNow();
      const can = (but) => (i) => certFit(rows.map((y) => ({ ...y.x, at: y.s === s ? i : saved.get(y.s) ?? certLast(y.x) })), but), fine = can("");
      const [free] = [...regIdx, ...seaIdx].filter((i) => room(i) >= s.credits && fine(i)).sort((a, b) => Number(terms[a].seasonal) - Number(terms[b].seasonal) || room(b) - room(a) || a - b), at = free ?? regIdx.filter(can("clash")).reverse().find((i) => evict(i, s.credits, fine));
      if (at != null) saved.set(s, at);
    }
  }
  const byLab = new Map(), withSeat = list.some((it) => it.seat && !it.stub); // byLab: 실험이나 stub 이 차지해 둔 자리 → 그 학기 차례(update301, 302)
  list.forEach((it, n) => {
    if (it.seat && placed[n] >= 0) { byLab.set(it.seat, placed[n]); terms[placed[n]].credits -= it.seat.credits; }
    it.seat = null;
    if (homed.has(it)) it.allowed = homed.get(it).open; // 옮길 때는 실험이 열리는 학기 모두
  });
  for (let n = stubsFrom; n < list.length; n++) { if (placed[n] >= 0) lift(n); missed.delete(n); } // 자리만 차지했던 것은 들어낸다
  list.length = stubsFrom;
  for (const it of list) { // 자리로 이은 것은 과목을 놓을 때만 본다: 옮긴 과목의 까닭에는 로드맵의 과목만 나온다
    for (const k of ["req", "later"]) it[k] = it[k].filter((p) => !p.stub);
    it.soft = it.soft.filter((j) => j < stubsFrom);
    if (it.seq >= stubsFrom) it.seq = null;
  }
  const early = list.filter((it, n) => it.tier > 0 && it.tier < 3 && placed[n] >= 0 && tooSoon(n, placed[n])).map((it) => it.code); // 고른 과목이면 planRoadmap 이 다른 과목을 골라 다시 짜 본다
  // 여기까지가 옮기지 않은 로드맵이다. 옮긴 과목(opts.moves, update193)을 모두 들어낸 뒤 그 학기에 놓는다(옮긴 차례와 상관없이 같은 로드맵이 나온다). 나머지 과목은 그대로 둔다.
  // 문제가 있는 학기에도 놓는다(사용자 12/15 '나. 놓게 하고 경고만 보이기'). 까닭은 다 짠 뒤에 barsOf 로 본다
  const homeOf = placed.slice();
  if (certPrior.length) certSat = satNow();
  list.forEach((it, n) => { const i = asked.get(keyOf(it)); if (i != null && i !== placed[n] && !pins.has(keyOf(it))) moves.set(n, i); });
  // 옮긴 교양 과목과 한 학기에 있던 이론이나 실험, 연습도 따라 옮긴다(update283): 따로 옮긴 짝과, 그 학기에 안 열리는 짝은 그대로 둔다
  const led = new Map(); // 따라간 학기. 스스로도 옮긴 짝은 -1: 옮김을 지우면 따라가 버리니 원래 학기가 없는 것으로 둔다
  for (const [n, i] of [...moves]) list.forEach((x, k) => {
    if (placed[n] >= 0 && placed[k] === placed[n] && k !== n && list[n].cls === "교양" && x.cls === "교양" && kin(k, n) && !pins.has(keyOf(x)) && x.allowed.includes(i)) { led.set(k, asked.has(keyOf(x)) ? -1 : i); if (!asked.has(keyOf(x))) moves.set(k, i); }
  });
  for (const r of pins.values()) if (asked.has(r.key) && r.again) list.forEach((x, k) => { // 외국어 진행 강좌로 넣은 과목을 옮기면 목록에 있는 짝도(update298)
    if (placed[k] !== r.from || x.cls !== "교양" || pins.has(keyOf(x)) || !x.allowed.includes(r.at) || !paired({ code: r.c.id, name: r.c.name }, x)) return;
    led.set(k, asked.has(keyOf(x)) ? -1 : r.at);
    if (!asked.has(keyOf(x))) moves.set(k, r.at);
  });
  if (!news.size) redo = moves.size > 0 || [...pins.values()].some((r) => r.at !== r.from);
  if (opts.moves && !redo) return null;
  const shifted = news.size ? [...pins.values()].filter((r) => r.at !== r.from) : [];
  if (redo && (moves.size || !news.size || shifted.length)) {
    if (!news.size) pinDown(); else for (const n of moves.keys()) if (placed[n] >= 0) unlimit(terms[placed[n]], keyOf(list[n])); // 옮기는 과목의 분반은 새 학기에서 다시 본다
    for (const r of shifted) { const t = terms[r.from]; t.extra.splice(t.extra.indexOf(r.x), 1); t.credits -= r.credits; unlimit(t, r.key); }
    for (const r of shifted) pinAt(r, r.at, r.secs);
    for (const n of moves.keys()) if (placed[n] >= 0) lift(n); else missed.delete(n);
    for (const [n, i] of moves) put(n, i);
    for (const n of [...missed.keys()]) { // 자리가 났으면 못 넣었던 과목도 넣는다
      if (pins.has(keyOf(list[n]))) continue;
      const s = seat(n);
      if (s.at >= 0) { put(n, s.at); missed.delete(n); late.add(n); } else missed.set(n, s);
    }
  }
  const baseOf = (it) => ({ code: it.code, name: it.name, credits: it.credits, cls: it.cls, why: it.why, label: labelOf(it.why), kind: ["required", "choice", "elective", "cert"][it.tier], ...(it.tier === 3 ? { cert: true } : {}), ...(it.unsure ? { check: true } : {}) });
  for (const [n, { why, w = null }] of missed) left.push({ ...baseOf(list[n]), reason: why, reasonText: RM_REASON[why](w), with: w });
  terms.forEach((t, at) => { for (const n of t.put) {
    const it = list[n];
    // 태그(디자인 179, 180판): 열리는 때 → 필수 선이수(로드맵 안에서 앞에 둔 것만) → 시간. 글은 라이팅 12/3(명사구: '1학기만', '격년 1학기', '격년', '시간 미정'), 1/2('1학기와 여름학기만')
    const timeUnknown = it.allowed.includes(at) && !bookOf(t).has(keyOf(it)); // 안 열리는 학기로 옮긴 과목은 시간이 아니라 학기가 문제다(update193)
    const when = whenOf(it, at);
    const needs = [...it.req.filter((p) => p.show), ...since(it, at)].filter((p) => placed[p.j] >= 0 && placed[p.j] < at); // 같은 학기에 들어도 되는 것이 같은 학기에 놓였으면 뺀다
    const cond = lastly.get(n) || null; // 먼저 수강할 조건(디자인 290판)
    const tags = [...(when ? [when] : []), ...needs.map((p) => `선이수 ${list[p.j].name}`), ...(cond && cond.count ? [`필수 선이수 ${cond.count}과목`] : []), ...(timeUnknown ? ["시간 미정"] : []), ...(it.unsure ? ["확인 필요"] : [])];
    const must = it.must.filter((p) => !p.from || termOrder(t.term) >= termOrder(p.from)).map((p) => p.code);
    t.courses.push({ ...baseOf(it), ...(certAlso.has(keyOf(it)) ? { also: certAlso.get(keyOf(it)) } : {}), ...(cond ? { first: cond.text } : {}), tags, only: it.only, biennial: it.biennial, timeUnknown, after: it.after, must, ...(it.options ? { options: it.options } : {}) });
  } });
  // after(화살표)와 must(그 가운데 필수): 다 넣은 뒤에 앞 학기에 놓인 것과 이미 수강한 것만. 로드맵 안의 과목은 로드맵에 적힌 번호로(옛 번호와 새 번호가 섞여도 짝을 찾게)
  // 과목을 옮겨 앞뒤가 뒤집힌 것도 둔다(옮기지 않은 로드맵에서 앞이던 것. update193): 화면이 어느 선이수와 어긋났는지 짚어 보인다. 고른 과목과 따라온 짝이 선이수와 한 학기나 그 앞에 놓인 것도(update301, QA 1/2)
  const termOf = new Map(terms.flatMap((t, i) => t.courses.map((c) => [same(c.code), { i, code: c.code }]))), wasAt = new Map(list.map((it, n) => [keyOf(it), homeOf[n]]));
  const before = (c, i, xs) => [...new Set(xs.map((x) => {
    const k = same(x), now = termOf.get(k), was = wasAt.get(k);
    return taken.has(k) ? x : now && (now.i < i || [k, same(c.code)].some((y) => index.has(y) && newly(list[index.get(y)])) || (was >= 0 && was < wasAt.get(same(c.code)))) ? now.code : null;
  }).filter(Boolean))];
  terms.forEach((t, i) => { for (const c of t.courses) { c.after = before(c, i, c.after); c.must = before(c, i, c.must); } });

  // 4) 자리: 교양 총 학점이 영역 자리보다 많으면 남는 만큼 교양 자리, 졸업 학점까지 남는 만큼 일반선택 자리. 학기마다 고르게(목표 학점까지), 교양은 앞 학기부터
  const planned = terms.reduce((s, t) => s + t.courses.reduce((x, c) => x + c.credits, 0), 0);
  const demanded = list.reduce((s, it, n) => s + (it.tier === 3 && placed[n] < 0 ? 0 : it.credits), 0); // 못 넣은 과목도 센다(그 자리를 일반선택으로 메우지 않는다). 교과인증과정의 과목은 아니다
  const geSlots = slots.filter((s) => s.kind === "ge").reduce((s, x) => s + x.credits, 0);
  if (geTotal && geTotal.left > geSlots + geItems) { // geItems 에는 자리가 없어 못 넣은 교양 과목도 있다(update281): 그 학점을 교양 자리로 또 세지 않는다
    for (let c = geTotal.left - geSlots - geItems; c > 0; c -= RM_SLOT) slots.push({ kind: "ge", program: geTotal.program, row: geTotal.row, name: geTotal.name, credits: Math.min(RM_SLOT, c), options: null });
  }
  const grad = Number(opts.total) || (picks && picks[0] && picks[0].version && picks[0].version.credits && picks[0].version.credits.grad) || 130;
  const slotSum = slots.reduce((s, x) => s + x.credits, 0);
  const rest = grad - (Number(opts.earned) || 0) - demanded - slotSum;
  const certSum = (cls, kind) => list.reduce((s, it, n) => s + (it.tier === 3 && placed[n] >= 0 && it.cls === cls ? it.credits : 0), 0) + slots.reduce((s, x) => s + (x.cert && x.kind === kind ? x.credits : 0), 0);
  const lentFree = certSum("일선", "free") + Math.min(certSum("교양", "ge"), Math.max(0, geSlots + geItems - (geTotal ? geTotal.left : 0))); // 교과인증과정이 쓴 일반선택 학점. 교양 총 학점을 넘긴 교양도 일반선택을 쓴 것이다
  let spare = Math.ceil(Math.max(0, Math.min(lentFree, rest + lentFree)) / RM_SLOT); // 그만큼 줄어든 일반선택 자리의 수
  for (let c = rest; c > 0; c -= RM_SLOT) slots.push({ kind: "free", program: null, row: null, name: null, credits: Math.min(RM_SLOT, c), options: null });
  const all = planned + slots.reduce((s, x) => s + x.credits, 0);
  const target = regIdx.length ? Math.min(cap, Math.ceil(all / regIdx.length)) : 0;
  const slotsLeft = { ge: 0, major: 0, free: 0 }; // 못 넣은 자리 학점(종류마다, 디자인 180판 ④)
  const kindOrder = { ge: 0, major: 1, free: 2 };
  const leadAt = new Map(list.flatMap((it, i) => (placed[i] < 0 ? [] : [[keyOf(it), placed[i]], ...(series(it.name) ? [[series(it.name).join("|"), placed[i]]] : [])]))); // 과목 열쇠와 '이름|번호' → 놓인 학기(과목, 먼저 둔 자리)
  const firstAfter = (x) => Math.max(0, ...aheadOf(x).map((g) => [g[0].with ? 0 : 1, g.map((p) => leadAt.get(same(p.code))).filter((v) => v != null)]).filter(([, at]) => at.length).map(([gap, at]) => Math.min(...at) + gap),
    ...(leadAt.has(numberOf(x)) ? [leadAt.get(numberOf(x)) + 1] : []));
  // 자리 열쇠(종류, 과정, 줄, 그 줄의 몇째 자리): 과목을 옮겨 다시 짜도 같은 자리를 찾아 제자리에 둔다(update193)
  const slotKey = new Map(), seen = new Map();
  for (const s of slots) { const k = `${s.kind}|${s.program}|${s.row}`; let i = (seen.get(k) || 0) + 1; while (gone.has(`${k}|${i}`)) i += 1; seen.set(k, i); slotKey.set(s, `${k}|${i}`); }
  for (const r of pins.values()) { // 외국어 진행 강좌로 넣은 과목이 들어간 자리는 그 과목의 학점만큼 뺀다
    const inRow = r.slot && news.size ? r.slot.slice(0, r.slot.lastIndexOf("|") + 1) : null; // 바꾼 과목이 그 자리를 채웠으면(update228) 그 줄의 다른 자리, 없으면 일반선택 자리
    const s = r.slot && (slots.find((x) => slotKey.get(x) === r.slot) || (inRow && (slots.find((x) => slotKey.get(x).startsWith(inRow)) || slots.find((x) => x.kind === "free" && !x.options))));
    if (s && s.credits > r.credits) s.credits -= r.credits; else if (s) slots.splice(slots.indexOf(s), 1);
  }
  const shown = [...slots].sort((a, b) => kindOrder[a.kind] - kindOrder[b.kind]); // 한 학기 안의 자리 차례. 두는 차례는 먼저 들을 과목이 있는 자리(수학, 과학)부터(update187)
  // 트랙 자리가 맨 먼저다(update248): 정규 학기가 모자라면 계절학기로 넘치는데, 트랙의 과목은 계절학기에 거의 안 열리고 교양은 열린다
  // 교과인증과정의 자리는 졸업 요건의 자리들 다음, 아무 과목이나 되는 일반선택 자리(lead 가 없다) 앞이다(update289)
  const behind = (s) => (s.cert ? (opts.ahead ? 1 : 2) : (lead.get(s) || {}).any ? 0 : 2);
  const ways = new Map(shown.filter((s) => s.cert).map((s) => [s, terms.filter((t, i) => t.credits + s.credits <= t.cap && certFit([{ ...lead.get(s).seat, at: i }])).length])), waysOfSeat = (s) => ways.get(s) || 0; // 그 가운데서는 둘 수 있는 학기가 적은 것부터
  const lateSeat = (s) => Number(Boolean(s.cert) && certLate(lead.get(s).seat));
  const queue = [...shown].sort((a, b) => Number(!byLab.has(a)) - Number(!byLab.has(b)) || behind(a) - behind(b) || lateSeat(a) - lateSeat(b) || kindOrder[a.kind] - kindOrder[b.kind] || Number(!lead.has(a)) - Number(!lead.has(b)) || waysOfSeat(a) - waysOfSeat(b));
  const slotAt = new Map(); // 둔 자리 → { at: 학기 차례, fine: 먼저 들을 과목이 그 학기에 맞나 }
  /** 자리에 댄 과목(lead)이 열리고 그 앞 과목이 끝난 학기인가. 트랙 자리(any)는 고를 과목이 그 줄의 자리 수만큼 열리는 학기인가(연 적이 없는 과목은 정규 학기에 열릴 것으로 본다, update246). but 은 certFit 의 것 */
  const suits = (s, but = "") => {
    const x = lead.get(s), min = x ? firstAfter(x) : 0, may = (c, t) => (offerOf(c) ? openIn(c, t) : !t.seasonal);
    if (x && x.seat) { // 교과인증과정의 자리(update289): 이미 둔 자리들과 함께 본다
      const mates = [...slotAt].filter(([y, v]) => y !== s && y.cert && v.fine).map(([y, v]) => ({ ...lead.get(y).seat, at: v.at }));
      for (const [y, { seat: z }] of certPrior.length ? lead : []) { // 조건이 되는 자리는 그 뒤에 올 자리가 들어갈 학기를 남긴다
        const at = y !== s && z && !slotAt.has(y) ? certLast(z, y.credits) : null;
        if (at != null) mates.push({ ...z, at });
      }
      return (i) => certFit([...mates, { ...x.seat, at: i }], but);
    }
    const all = x && x.code ? [x, ...(x.mate && s.credits > x.credits ? [x.mate] : [])] : []; // 실험까지 든 자리는 실험도 열리는 학기에(물리학 2 는 여름학기에 실험 없이 열린다, update301)
    return (i) => !x || (x.any ? x.any.filter((c) => may(c, terms[i])).length > x.nth : i >= min && all.every((c) => !offerOf(c.code) || openIn(c.code, terms[i])));
  };
  let strict = false; // 이제부터는 채울 수 있는 학기에만 둔다(아래에서 다 두고 난 뒤)
  /** 학기 i 에 둔 교양 자리 s 에서 고를 과목이 그 학기에 하나라도 열리나(update303, 디자인 299판: 베리타스는 계절학기에 열린 적이 없는데 그 자리가 계절학기에 놓였다). 정규 학기는 늘 참이고, 교과인증과정의 자리는 certFit 이 본다 */
  const fillable = new Map(), canFill = (s, i) => {
    const g = s.kind === "ge" && !s.cert && terms[i].seasonal ? geRows.find((x) => x.why.program === s.program && x.why.row === s.row) : null;
    if (g && !fillable.has(g)) { const xs = useful(g, g.mine || [], g.got); fillable.set(g, terms.map((t) => !xs.length || xs.some((m) => openIn(m.code, t)))); }
    return !g || fillable.get(g)[i];
  };
  /** 자리 s 를 둘 학기, 없으면 -1 */
  const spotOf = (s) => {
    const held = byLab.get(s) ?? saved.get(s);
    if (held != null && suits(s)(held) && terms[held].credits + s.credits <= terms[held].cap) return held;
    const fit = (idx, lim = null) => idx.filter((i) => terms[i].credits + s.credits <= (lim ?? terms[i].cap));
    const roomIn = (ok) => [[regIdx, target], [regIdx, cap], [seaIdx, null]].map(([idx, lim]) => fit(idx.filter(ok), lim)).find((xs) => xs.length) || []; // 정규 학기에 자리가 없으면 계절학기(update175)
    const x = lead.get(s), good = suits(s), late = (i) => terms[i].grade == null || terms[i].grade >= (x.grade ?? gradeOf(x.code)), due = (i) => good(i) && late(i); // due: 그 과목의 편람 학년부터(공학수학 1 은 2학년)
    const room = (x ? [due, good, ...(x.any && !s.cert ? [late] : [])] : []).concat(s.cert && s.kind === "free" ? [] : [(i) => !strict || canFill(s, i)]).map(roomIn).find((xs) => xs.length) || []; // 교과인증과정의 자리(update289)는 고를 과목이 열리는 학기에만
    return !room.length ? -1 : s.kind === "ge" ? room[0] : room.sort((a, b) => terms[a].credits - terms[b].credits || a - b)[0];
  };
  const lay = (s, i) => {
    const x = lead.get(s);
    slotAt.set(s, { at: i, fine: suits(s)(i) });
    terms[i].slots.push(s);
    terms[i].credits += s.credits;
    if (x && x.code) { leadAt.set(same(x.code), i); if (series(x.name)) leadAt.set(series(x.name).join("|"), i); }
  };
  /** 과목을 옮겼을 때: 전에 있던 학기에 그대로 둔다. 최대 학점을 넘게 됐거나 앞 과목이 그 뒤로 갔으면 거짓 */
  const stays = (s) => {
    const was = trace.slotAt.get(slotKey.get(s));
    if (!was || terms[was.at].credits + s.credits > terms[was.at].cap || (was.fine && !suits(s)(was.at))) return false;
    lay(s, was.at);
    return true;
  };
  /** 남은 학기가 모자라거나(처음 짤 때도, update301) 바꾼 과목이 옛 과목이나 자리보다 크거나(update228) 옮긴 과목이 학기를 채워서(update295) 못 둔 자리(out)를 줄인다: 줄이 정해진 자리는 아무 과목이나 되는 자리(일반선택, 교양 총 학점)를
   *  밀어내고, 그래도 처음보다 많이 남으면 아무 과목이나 되는 자리를 학기마다 남은 학점대로 나눠 둔다(3학점이 통째로 들어갈 학기가 없어도 2학점과 1학점은 들을 수 있다) */
  const loose = (s) => (s.kind === "free" && !s.options) || (s.kind === "ge" && !s.options && geTotal != null && s.program === geTotal.program && s.row === geTotal.row), sum = (xs) => xs.reduce((n, x) => n + x.credits, 0);
  const refit = (out) => {
    const idx = [...regIdx, ...seaIdx], room = (i) => terms[i].cap - terms[i].credits;
    for (const s of out.filter((x) => !loose(x))) {
      const can = idx.filter((i) => canFill(s, i) && room(i) + sum(terms[i].slots.filter(loose)) >= s.credits), i = can.find(suits(s)) ?? (s.cert && s.kind === "free" ? null : can[0]);
      if (i == null) continue;
      for (const x of terms[i].slots.filter(loose).sort((a, b) => kindOrder[b.kind] - kindOrder[a.kind] || a.credits - b.credits)) {
        if (room(i) >= s.credits) break;
        terms[i].slots.splice(terms[i].slots.indexOf(x), 1);
        terms[i].credits -= x.credits;
        slotAt.delete(x);
        out.push(x);
      }
      lay(s, i);
      out.splice(out.indexOf(s), 1);
    }
    out.sort((a, b) => kindOrder[a.kind] - kindOrder[b.kind]); // 남는 자리는 교양이 먼저 쓴다(update295)
    for (const s of [...out]) { const i = spotOf(s); if (i >= 0) { lay(s, i); out.splice(out.indexOf(s), 1); } }
    let over = sum(out.filter((s) => !s.cert || s.kind !== "free")) - trace.unlaid;
    for (const s of out.filter(loose)) for (const i of idx) {
      const n = Math.min(over, s.credits, room(i));
      if (n <= 0) continue;
      const part = { ...s, credits: n };
      slotKey.set(part, slotKey.get(s));
      shown.splice(shown.indexOf(s), 0, part);
      lay(part, i);
      s.credits -= n;
      over -= n;
    }
  };
  /** 자리들을 그 차례로 둔다 → 못 둔 자리 */
  const layAll = (order) => {
    const out = order.filter((s) => { const i = spotOf(s); if (i >= 0) lay(s, i); return i < 0; });
    if (out.length) refit(out);
    return out;
  };
  const atFirst = { full: terms.map((t) => t.credits), leads: [...leadAt], sizes: queue.map((s) => s.credits), shown: [...shown] };
  let unlaid = layAll(redo && !opts.relay ? queue.filter((x) => !stays(x)) : queue);
  // 학점은 남았는데 교양이나 전공 자리를 못 두었으면 처음으로 돌려 큰 자리부터 다시 두어 보고 덜 빠지는 쪽을 쓴다(update301: 이론과 실험이 한 자리라 4학점이 통째로 들어갈 학기가 있어야 한다)
  const lostIn = (out) => [(s) => s.kind !== "free", (s) => s.cert, () => true].map((ok) => sum(out.filter(ok))), was = lostIn(unlaid); // [교양과 전공, 교과인증과정, 모두]
  if ((!redo || opts.relay) && was[0] && terms.some((t) => t.credits < t.cap)) {
    const again = (order) => {
      terms.forEach((t, i) => { t.slots = []; t.credits = atFirst.full[i]; });
      slotAt.clear();
      leadAt.clear();
      for (const [k, i] of atFirst.leads) leadAt.set(k, i);
      queue.forEach((s, i) => { s.credits = atFirst.sizes[i]; });
      shown.splice(0, shown.length, ...atFirst.shown);
      return layAll(order);
    };
    unlaid = again([...queue].sort((a, b) => Number(!byLab.has(a)) - Number(!byLab.has(b)) || behind(a) - behind(b) || lateSeat(a) - lateSeat(b) || Number(a.kind === "free") - Number(b.kind === "free") || Number(loose(a)) - Number(loose(b)) || b.credits - a.credits));
    const now = lostIn(unlaid);
    if (now.some((v, i) => v > was[i]) || now[0] >= was[0]) unlaid = again(queue);
  }
  /** 앞 과목을 고를 자리가 그 과목과 같은 학기나 뒤에 놓인 것의 수(update302). 권장 학기에 같이 있는 것은 그대로 둔다(pastOf) */
  const unledNow = () => list.reduce((n0, it, n) => n0 + (placed[n] < 0 ? 0 : leansOn(it).filter((ks) => {
    const ats = [...lead].filter(([s, x]) => x.code && slotAt.has(s) && leadKeys(x).some((k) => ks.includes(k))).map(([s]) => slotAt.get(s).at);
    return ats.length && Math.min(...ats) >= placed[n] + Number(placed[n] === want[n]);
  }).length), 0);
  // 계절학기에 놓였는데 거기서는 채울 수 없는 자리(canFill)는 다른 학기의 자리 하나와 맞바꾸고, 그럴 자리가 없으면 못 둔 자리로 센다(update303). 처음부터 정규 학기에 먼저 두지는 않는다: 그 뒤에 두는 수학 자리가 2학년에서 4학년으로 밀리는
  // 학생이 있다(디자인 1/2). 댄 과목이 열리는 학기 → 옮기기만 해도 되는 학기 → 아무 과목이나 되는 자리와 → 학점이 비슷한 자리와 → 이른 학기. 그러느라 다른 과목이나 자리의 앞뒤가 뒤집히면 다음 것을 본다
  // 실험을 과목으로 넣은 이론의 자리와 바꾸면 실험만 정규 학기에 남을 때가 많다(여름과 겨울에는 이론만 열리곤 한다). 그래서 그렇게 바꾼 자리도 과목들과 함께 놓아 보게 알린다(inRegular)
  const stuck = [], dear = []; // stuck: 갈 데가 없는 것, dear: 그런 이론의 자리와 바꾼 것
  strict = true;
  for (const s of [...slotAt.keys()].filter((y) => !canFill(y, slotAt.get(y).at))) {
    const { at } = slotAt.get(s), room = (i) => terms[i].cap - terms[i].credits, out = (x) => { const t = terms[slotAt.get(x).at]; t.slots.splice(t.slots.indexOf(x), 1); t.credits -= x.credits; slotAt.delete(x); };
    const wrong = () => [...slotAt].filter(([y, v]) => v.fine && !suits(y)(v.at)).length + unledNow(), atMost = wrong();
    out(s);
    const trades = [...regIdx, ...seaIdx].filter((i) => i !== at && canFill(s, i)).flatMap((i) => [null, ...terms[i].slots.filter((x) => !x.cert && canFill(x, at) && suits(x)(at) && room(at) >= x.credits)].filter((x) => room(i) + (x ? x.credits : 0) >= s.credits)
      .map((x) => ({ x, i, by: [Number(!suits(s)(i)), Number(Boolean(x)), Number(lead.has(x)), x ? Math.abs(x.credits - s.credits) : 0, i] }))).sort((a, b) => { const k = a.by.findIndex((v, j) => v !== b.by[j]); return k < 0 ? 0 : a.by[k] - b.by[k]; });
    const done = trades.find(({ x, i }) => {
      if (x) out(x);
      lay(s, i);
      if (x) lay(x, at);
      if (wrong() <= atMost) return true;
      out(s);
      if (x) { out(x); lay(x, i); }
      return false;
    });
    if (!done) { unlaid.push(s); stuck.push(s); } else if ([...homed.values()].some((h) => h.s === done.x)) dear.push(s);
  }
  if (stuck.length) refit(unlaid); // 들어낸 학점은 못 둔 다른 자리가 쓴다
  const barren = [...unlaid.filter((s) => stuck.includes(s)), ...dear].map((s) => slotKey.get(s)), solo = [...homed].filter(([it, { s }]) => slotAt.has(s) && slotAt.get(s).at !== placed[list.indexOf(it)]).length;
  for (const c of certs) { // 교과인증과정에 못 넣은 것은 자리의 학점이 아니라 과정마다 한 줄로(update289)
    const out = [...unlaid, ...slots.filter((s) => s.kind === "ge" && slotAt.has(s) && !slotAt.get(s).fine)].filter((s) => s.cert && s.program === c.id); // 교양 자리는 두되(졸업 요건이라서) 그 학기에 고를 과목이 없으면 과정은 못 채운다
    const lost = out.filter((s) => s.kind === "free" || slotAt.has(s)).reduce((n, s) => n + s.credits, 0);
    const but = (why) => out.some((s) => terms.some((t, i) => t.credits + (slotAt.has(s) && slotAt.get(s).at === i ? 0 : s.credits) <= t.cap && suits(s, why)(i))); // 그 까닭만 아니면 둘 학기가 있나
    const [reason, of] = certFew.get(c) || [["prereq", "clash"].find(but) || "full"];
    if (certFew.has(c) || lost) left.push(certMissed(c, reason, lost || undefined, of));
  }
  const bare = unlaid.filter((s) => s.cert && s.kind === "free").reduce((n, s) => n + s.credits, 0);
  for (let c = Math.max(0, rest + bare) - Math.max(0, rest); c > 0; c -= RM_SLOT) { // 교과인증과정의 자리를 못 두면(고르거나 옮긴 뒤) 그것으로 채우려던 졸업 학점은 아무 과목이나 되는 일반선택 자리로 둔다
    const s = { kind: "free", program: null, row: null, name: null, credits: Math.min(RM_SLOT, c), options: null }, i = spotOf(s);
    shown.push(s);
    if (i >= 0) lay(s, i); else unlaid.push(s);
  }
  for (const s of unlaid) if (!s.cert || s.kind !== "free") slotsLeft[s.kind] += s.credits;
  for (let pass = 0; redo && pass < 4; pass++) { // 먼저 들을 자리가 밀렸으면 그 뒤 자리도 다시 둔다(대학 글쓰기 1 의 자리가 다음 학기로 가면 대학 글쓰기 2 의 자리도)
    const bad = queue.filter((s) => slotAt.has(s) && slotAt.get(s).fine && !suits(s)(slotAt.get(s).at));
    if (!bad.length) break;
    for (const s of bad) {
      const { at } = slotAt.get(s), t = terms[at];
      t.slots.splice(t.slots.indexOf(s), 1);
      t.credits -= s.credits;
      const i = spotOf(s);
      lay(s, i < 0 ? at : i);
    }
  }
  const unled = redo ? 0 : unledNow();
  // 과목으로 넣은 실험이 그 이론의 자리와 다른 학기에 놓인 것(update302): 실험의 열쇠 → 자리의 학기 차례. 실험을 둘 수 없는 계절학기의 자리는 그대로 둔다(update303, QA 1/2): 그때는 실험만 정규 학기에 따로 수강한다(디자인 297판)
  const strays = new Map(redo ? [] : list.flatMap((it, n) => {
    const { s, sure } = homed.get(it) || {}, v = s ? slotAt.get(s) : null;
    return v && v.fine && placed[n] >= 0 && placed[n] !== v.at && sure.includes(v.at) ? [[keyOf(it), v.at]] : [];
  }));
  const laidAt = new Map([...slotAt].map(([s, v]) => [slotKey.get(s), v])), steps = []; // 과목을 옮겨 다시 짤 때 쓸 것(trace). steps: 아래에서 외국어 진행 강좌를 채운 차례
  for (const t of terms) t.slots.sort((a, b) => shown.indexOf(a) - shown.indexOf(b));
  const counts0 = { total: list.filter((it) => it.tier < 3).length, placed: list.filter((it, n) => it.tier < 3 && placed[n] >= 0).length }; // 졸업 요건의 과목만
  // 5) 외국어 진행 강좌(update175, 사용자 12/3 '이건 수강하는 과목 중에 외국어 강좌가 있으면 채워지는 건데 왜 확인을 못하냐. 이것도 되게 해줘'):
  // 강의 언어(opts.lectureLang, lecture_lang.json)로 그 학기(없으면 같은 학기의 가장 최근 편람)에 외국어로 진행한 분반이 있는 과목을 고른다.
  // 전공 조건(major_count)부터: ① 넣은 과목 가운데 그 과정 전공 ② 모자라면 그 과정 전공 과목을 새로 넣는다(전공 자리나 일반선택 자리를 바꾸고, 없으면 학기 상한 안에서 더함,
  // kind 'foreign'). 그다음 남은 수: ③ 넣은 과목 아무거나 ④ 고를 목록이 있는 교양 자리를 그 목록의 외국어 분반 과목으로(kind 'choice') ⑤ 일반선택 자리를 이 줄의 자리로
  // 표시(slot.foreign 'any' | '영어', name 은 줄 이름. 과목을 옮기거나 바꾼 뒤에는 ④보다 먼저, update298). 과목은 그 분반만으로 시간표가 나와야 하고, tags 에 '외국어 진행'(영어만 세는 줄은 '영어 진행'),
  // foreign: { secs: 분반 번호, lang }. 다 못 채우면 foreignLeft 와 notes(지금처럼 따로 확인할 요건)
  const foreignLeft = [];
  if (foreignRows.length && !LL) for (const f of foreignRows) notes.push({ program: f.program, row: f.row, name: f.name, reason: null });
  if (foreignRows.length && LL) {
    /** 그 학기에 그 과목(열쇠 key, 편람 과목 c)을 넣거나 그 분반만 들어도 교과인증과정의 자리들에 댈 과목이 남나(update289). sl: 그 과목으로 바꿀 자리 */
    const certStays = (t, key, c, sl) => {
      const at = terms.indexOf(t), xs = [...slotAt].filter(([y, v]) => y.cert && v.fine && terms[v.at].slots.includes(y)).map(([y, v]) => ({ ...lead.get(y).seat, at: v.at, ms: lead.get(y).seat.ms.filter((m) => (m.key === key) === (y === sl)) }));
      return !xs.length || certFit(xs, "", { at, key, c });
    };
    // 그 학기에 그 분반만으로 시간표가 나오나(시간을 모르는 과목은 막지 않는다). moved: 옮긴 과목이 어느 분반으로도 시간이 안 맞으면 분반 탓이 아니다(겹친다는 까닭이 따로 보인다, update193)
    const okIn = (t, code, secs, moved = false, sl = null) => {
      const c = bookOf(t).get(same(code));
      if (!c) return true;
      const only = onlySecs(c, secs);
      if (!only.sections.length) return false;
      const others = redo ? company(terms.indexOf(t), same(code)).fit : t.courses.filter((x) => same(x.code) !== same(code)).map((x) => asBook(t, x.code)).filter(Boolean);
      return (fits([...others, only], t.half) && certStays(t, same(code), only, sl)) || (moved && !fits([...others, c], t.half));
    };
    const deptOf = (code) => {
      for (const m of [...actual.values(), byCode[1], byCode[2], byCode.S, byCode.W]) { const c = m.get(same(code)); if (c) return c.dept; }
      return null;
    };
    const majorOf = (f, c) => Boolean(f.pick) && ownCourse({ code: c.code, cls: c.cls, dept: deptOf(c.code), key: same(c.code) }, f.pick.program, f.pick.version, same, f.pick.role);
    const skip = (f, name) => (f.exclude || []).some((w) => String(name || "").includes(w));
    const use = (f, c) => {
      f.left -= f.unit === "학점" ? Number(c.credits) || 0 : 1;
      if (f.majorLeft > 0 && majorOf(f, c)) f.majorLeft -= f.majorUnit === "학점" ? Number(c.credits) || 0 : 1;
    };
    const mark = (t, c, f, secs) => {
      limit(t, same(c.code), secs);
      c.foreign = { secs, lang: f.lang };
      const tag = f.lang === "영어" ? "영어 진행" : "외국어 진행";
      if (!c.tags.includes(tag)) c.tags = [...c.tags.filter((x) => x !== "시간 미정"), tag, ...(c.timeUnknown ? ["시간 미정"] : [])];
      if (!c.why.some((w) => w.program === f.program && w.row === f.row)) c.why = [...c.why, { program: f.program, row: f.row, name: f.name }];
      use(f, c);
    };
    const usedBy = new Map(); // 줄 → 이 줄에 센 과목 열쇠
    // 남은 수를 채울 때 전공 조건이 아직 남았으면 그만큼은 남겨 둔다(전공 과목으로만 채울 수 있어서. 단위가 같을 때)
    const enough = (f) => f.left <= (f.majorUnit === f.unit ? Math.max(0, f.majorLeft) : 0);
    const usedOf = (f) => usedBy.get(f) || usedBy.set(f, new Set()).get(f);
    /** 넣은 과목 c 에 이 줄의 언어로 진행하는 분반이 있으면 이 줄에 센다 */
    const claim = (t, c, f, moved = false) => {
      const k = same(c.code), had = restrict.get(t.term) && restrict.get(t.term).get(k); // 다른 줄이 이미 고른 분반이면(이 줄의 언어에도 맞으면) 그대로 센다
      const mine = secsOf(c.code, t, f), secs = had ? (had.every((x) => mine.includes(x)) ? had : []) : mine;
      if (!secs.length || (!had && !okIn(t, c.code, secs, moved))) return;
      usedOf(f).add(k);
      steps.push({ act: "mark", f: foreignRows.indexOf(f), at: terms.indexOf(t), key: k, secs, again: Boolean(had) });
      if (had) use(f, c); else mark(t, c, f, secs);
    };
    const tryPlaced = (f, wantMajor) => {
      for (const t of terms) for (const c of t.courses) {
        if (wantMajor ? f.majorLeft <= 0 : enough(f)) return;
        if (!usedOf(f).has(same(c.code)) && !skip(f, c.name) && (!wantMajor || majorOf(f, c))) claim(t, c, f);
      }
    };
    let added = 0;
    const termsInOrder = () => [...regIdx, ...seaIdx].map((i) => terms[i]);
    const plannedKeys = () => new Set(terms.flatMap((x) => x.courses.map((c) => same(c.code))));
    const fresh = (t, c, f, have) => !taken.has(same(c.id)) && !have.has(same(c.id)) && (!c.program || c.program === "학사") && Number(c.credit) > 0 && !skip(f, c.name)
      && (t.book || offeredIn(offerOf(c.id), t.year, t.half).open);
    /** 과목 c(편람 과목)를 학기 t 에 넣고 이 줄에 센다(학점은 부르는 쪽이). f 가 없으면 넣기만 한다: 외국어 진행 강좌의 짝(update283) */
    const addCourse = (t, c, f, secs, why2, kind) => {
      const o = offerOf(c.id), halves = [1, 2].filter((h) => recentYears(o, h).length);
      const entry = { code: c.id, name: c.name, credits: Number(c.credit) || 0, cls: c.cls, why: why2, ...(kind === "cert" ? { label: why2[0].name, kind, cert: true } : { label: labelOf(why2), kind }), tags: [],
        only: halves.length === 1 ? halves[0] : null, biennial: false, timeUnknown: false, after: [], must: [] };
      t.courses.push(entry);
      added += 1;
      if (!f) return;
      usedOf(f).add(same(c.id));
      mark(t, entry, f, secs);
    };
    /** 자리 j(없으면 -1: 상한 안에서 더함)를 과목 c(편람 과목)로 바꾸고 이 줄에 센다. of: c 가 외국어 진행 강좌의 짝이면 그 강좌(f 와 secs 는 null) */
    const putCourse = (t, j, c, f, secs, why2, kind, of = null) => {
      const cr = Number(c.credit) || 0, sl = j >= 0 ? t.slots[j] : null;
      steps.push({ act: of ? "mate" : "add", of, f: foreignRows.indexOf(f), at: terms.indexOf(t), key: same(c.id), slot: sl ? slotKey.get(sl) : null, credits: cr, c, secs, why: why2, kind });
      if (sl) { // 자리가 더 크면 남는 학점은 자리로 둔다
        t.credits -= sl.credits;
        if (sl.credits > cr) { t.slots[j] = { ...sl, credits: sl.credits - cr }; slotKey.set(t.slots[j], slotKey.get(sl)); t.credits += sl.credits - cr; } else t.slots.splice(j, 1);
      }
      t.extra.push(extraOf(c, f, terms.indexOf(t), redo, kind === "foreign"));
      t.credits += cr;
      addCourse(t, c, f, secs, why2, kind);
    };
    // (가) 전공 조건: 그 과정 전공 과목 가운데 외국어 분반이 있는 것으로 전공 자리나 일반선택 자리를 바꾼다(자리가 없으면 학기 상한 안에서 더한다).
    // 그 과정 학과 → 편람 학년이 그 학기 학년 안 → 번호 차례. 바꿔서 뺀 과목(olds)은 다른 과목으로 안 될 때만(back, update234). 권장 학년보다 두 학년 넘게 이른 학기는 다른 학기에 없을 때만(update248)
    const newMajor = (f, back = false) => {
      const own = new Set((f.pick && f.pick.program.depts) || []);
      const far = (c, t) => { const [x] = trackOf(c.id, [f.program]), g = x ? x.g : (offerOf(c.id) || {}).grade; return g != null && t.grade != null && g - t.grade >= 2; };
      for (const any of [false, true]) for (const t of termsInOrder()) {
        if (f.majorLeft <= 0) return;
        const have = plannedKeys();
        // 분반의 언어부터 본다: 편람의 과목이 학기마다 수천 개라, 외국어로 진행하지 않는 과목까지 나머지를 다 보면 로드맵 짜는 시간의 반이 넘게 든다(update273)
        const cand = [...bookOf(t).values()].filter((c) => secsOf(c.id, t, f).length && fresh(t, c, f, have) && (any || !far(c, t)) && (back || !olds.has(same(c.id))) && majorOf(f, { code: c.id, cls: c.cls })
          && !crowded(f.program, c.id, null, (k) => taken.has(k) || have.has(k)) && !ousts(f.program, c.id))
          .sort((a, b) => Number(!own.has(a.dept)) - Number(!own.has(b.dept)) || Math.abs(((offerOf(a.id) || {}).grade || 9) - (t.grade || 4))
            - Math.abs(((offerOf(b.id) || {}).grade || 9) - (t.grade || 4)) || String(a.id).localeCompare(String(b.id)));
        for (const c of cand) {
          const secs = secsOf(c.id, t, f), cr = Number(c.credit) || 0;
          if (!secs.length) continue;
          const j = t.slots.findIndex((x) => (x.kind === "major" || x.kind === "free") && !x.foreign && !x.options);
          if ((j >= 0 ? t.credits - t.slots[j].credits + cr : t.credits + cr) > t.cap || !okIn(t, c.id, secs)) continue;
          putCourse(t, j, c, f, secs, [{ program: f.program, row: f.row, name: f.name }], "foreign");
          break;
        }
      }
    };
    /** 실험이나 연습 code 를 학기 t 에 혼자 넣게 되나: 그 이론을 수강하지 않았고 이 학기에 없다(update283) */
    const lonely = (t, code) => { const c = liveCode(code, {}); return /L$/.test(c) && !theoriesOf(c).some((k) => taken.has(same(k)) || t.courses.some((x) => same(x.code) === same(k))); };
    // (나) 고를 목록이 있는 교양 자리(몇 중 몇 교양 줄): 그 목록에서 외국어 분반이 있는 과목으로 그 자리를 바꾼다(교양 줄과 이 줄을 같이 채운다)
    const newFromGe = (f) => {
      for (const t of termsInOrder()) for (let j = 0; j < t.slots.length; j++) {
        if (enough(f)) return;
        const sl = t.slots[j];
        if (sl.kind !== "ge" || !(sl.options || []).length) continue;
        const have = plannedKeys();
        for (const code of sl.options) {
          const c = bookOf(t).get(same(code));
          if (!c || olds.has(same(c.id)) || !fresh(t, c, f, have) || lonely(t, c.id)) continue;
          const secs = secsOf(c.id, t, f), cr = Number(c.credit) || 0;
          if (!secs.length || t.credits - sl.credits + cr > t.cap || !okIn(t, c.id, secs, false, sl)) continue;
          putCourse(t, j, c, f, secs, [{ program: sl.program, row: sl.row, name: sl.name }, { program: f.program, row: f.row, name: f.name }], sl.cert ? "cert" : "choice");
          j -= 1; // 자리가 빠졌으니 같은 자리 번호를 다시 본다
          break;
        }
      }
    };
    // (다) 그래도 남으면 일반선택 자리를 이 줄의 자리로 표시한다(slot.foreign: 외국어로 진행하는 아무 과목. 학점은 그대로 일반선택). 3학점 자리부터.
    // 다른 줄이 이미 그렇게 표시한 자리의 과목은 이 줄도 채운다(update263: 주전공 학과의 줄과 복수전공하는 인문대학의 줄)
    const lendFree = (t, j, f) => {
      const sl = t.slots[j];
      t.slots[j] = { ...sl, program: f.program, row: f.row, name: f.name, foreign: f.lang === "영어" ? "영어" : "any" };
      slotKey.set(t.slots[j], slotKey.get(sl));
      steps.push({ act: "free", f: foreignRows.indexOf(f), slot: slotKey.get(sl) });
      f.left -= f.unit === "학점" ? sl.credits : 1;
    };
    const lentTo = new Set(); // 다른 줄이 표시한 자리를 이미 센 줄
    const markFree = (f, more = true) => { // more: 자리를 더 둘 수도 있나
      if (!lentTo.has(f) && lentTo.add(f)) for (const t of termsInOrder()) for (const sl of t.slots) {
        if (enough(f)) return;
        if (sl.foreign && (f.lang !== "영어" || sl.foreign === "영어") && (sl.program !== f.program || sl.row !== f.row)) f.left -= f.unit === "학점" ? sl.credits : 1;
      }
      for (const t of termsInOrder()) {
        const js = t.slots.map((x, j) => j).filter((j) => t.slots[j].kind === "free" && !t.slots[j].foreign && !t.slots[j].options).sort((a, b) => t.slots[b].credits - t.slots[a].credits);
        for (const j of js) {
          if (enough(f)) return;
          lendFree(t, j, f);
        }
      }
      // 교과인증과정이 일반선택 자리를 써서 모자라면(update289) 줄어든 만큼까지 자리를 더 둔다(학기 상한 안에서)
      for (const t of more ? termsInOrder() : []) for (; !t.seasonal && spare > 0 && t.credits + RM_SLOT <= t.cap; spare -= 1) {
        if (enough(f)) return;
        t.slots.push({ kind: "free", program: null, row: null, name: null, credits: RM_SLOT, options: null });
        slotKey.set(t.slots[t.slots.length - 1], `free|null|null|+${spare}`);
        t.credits += RM_SLOT;
        lendFree(t, t.slots.length - 1, f);
      }
    };
    /** 그래도 남은 수를 목록이 없는 교양 자리(지성의 열쇠 같은 영역, 외국어)에서 이 줄의 언어로 진행하는 과목을 골라 채울 수 있나(update263: 교양 자리만 남는 미술대학, 사범대학 학생의
     *  인문대학 복수전공). 어느 과목을 언제 들을지는 학생이 고르니 자리에 표시하지 않고 따로 확인할 요건(notes)에 둔다. 못 채우는 요건(foreignLeft)은 아니다 */
    const geCanFill = (f) => {
      const have = plannedKeys(), able = new Map();
      for (const t of terms) for (const c of bookOf(t).values()) if (c.cls === "교양" && !able.has(same(c.id)) && secsOf(c.id, t, f).length && fresh(t, c, f, have)) able.set(same(c.id), c);
      // 고를 것이 적은 자리부터 과목을 하나씩 댄다
      const seats = terms.flatMap((t) => t.slots).filter((s) => s.kind === "ge" && !(s.options || []).length).map((s) => {
        const g = geRows.find((x) => x.why.program === s.program && x.why.row === s.row);
        return [...able].filter(([, c]) => !g || poolHas(g.pool, c.id, same)).map(([k]) => k);
      }).sort((x, y) => x.length - y.length);
      let need = f.left;
      for (const seat of seats) {
        const k = seat.find((x) => able.has(x));
        if (!k || need <= 0) continue;
        need -= f.unit === "학점" ? Number(able.get(k).credit) || 0 : 1;
        able.delete(k);
      }
      return need <= 0;
    };
    /** 전공 조건을 채울 과목이 꼭 그만큼뿐이면(산업인력개발학전공은 산업교육교재론 하나) 다른 과목으로 바꿔도 이 줄 때문에 도로 들어온다: 바꿀 수 없는 과목으로 둔다(tied, update234) */
    const tieOnly = (f) => {
      const able = new Set(), none = new Set();
      let sum = 0;
      for (const t of termsInOrder()) for (const c of bookOf(t).values()) {
        if (able.has(same(c.id)) || !secsOf(c.id, t, f).length || !fresh(t, c, f, none) || !majorOf(f, { code: c.id, cls: c.cls })) continue;
        able.add(same(c.id));
        sum += f.majorUnit === "학점" ? Number(c.credit) || 0 : 1;
        if (sum > f.majorLeft) return;
      }
      for (const k of able) tied.add(k);
    };
    for (const f of foreignRows) if (f.majorLeft > 0) tieOnly(f);
    // 과목을 옮겨 다시 짤 때(update193)는 옮기지 않은 로드맵에서 채운 차례 그대로 먼저 채운다. 처음부터 다시 고르면 옮기지 않은 과목이 다른 과목으로 바뀐다(프론트엔드 12/15).
    // 옮긴 과목은 새 학기에 그 언어로 진행하는 분반이 있을 때만 센다. 안 열리는 학기로 옮긴 것은 학기가 문제라 전처럼 센다. 그러고도 모자란 것만 아래에서 새로 찾는다
    for (const r of redo ? trace.foreign : []) {
      const f = foreignRows[r.f], n = index.get(r.key), pin = pins.get(r.key);
      if (r.act === "add" || r.act === "mate") {
        if (!pin) continue;
        const t = terms[pin.at], recount = pin.again && f && r.kind !== "foreign"; // 교양 자리에 넣은 과목을 옮겼다(update298): 그 언어로 진행하는 분반이 새 학기의 시간표에 맞을 때만 센다
        addCourse(t, r.c, recount ? null : f, pin.secs, recount ? r.why.filter((w) => w.program !== f.program || w.row !== f.row) : r.why, r.kind);
        if (recount) claim(t, t.courses[t.courses.length - 1], f, true);
        continue;
      }
      if (r.act === "free") {
        const at = (t) => t.slots.findIndex((s) => slotKey.get(s) === r.slot), t = terms.find((x) => at(x) >= 0);
        if (t) lendFree(t, at(t), f);
        continue;
      }
      const at = pin ? pin.at : moves.get(n) ?? r.at, t = terms[at], c = t.courses.find((x) => same(x.code) === r.key);
      if (!c) continue;
      if (pin ? pin.again : moves.has(n) && list[n].allowed.includes(at)) { claim(t, c, f, true); continue; }
      usedOf(f).add(r.key);
      if (r.again) use(f, c); else mark(t, c, f, r.secs);
    }
    for (const f of foreignRows) { // 전공 조건 먼저(넣은 과목, 그다음 새 과목), 그다음 남은 수(넣은 과목, 교양 자리, 일반선택 자리)
      tryPlaced(f, true);
      if (f.majorLeft > 0) newMajor(f);
      if (f.majorLeft > 0 && olds.size) newMajor(f, true);
      tryPlaced(f, false);
      if (!enough(f) && redo) markFree(f, false); // 옮기거나 바꾼 뒤에는 일반선택 자리 먼저(update298): 사용자가 건드리지 않은 교양 자리에 옮길 수 없는 새 과목(soft)이 들어오지 않는다
      if (!enough(f)) newFromGe(f);
      if (!enough(f)) markFree(f);
      if (f.left > 0 || f.majorLeft > 0) {
        if (f.majorLeft > 0 || !geCanFill(f)) foreignLeft.push({ program: f.program, row: f.row, name: f.name, left: Math.max(0, f.left), unit: f.unit, majorLeft: Math.max(0, f.majorLeft), majorUnit: f.majorUnit });
        notes.push({ program: f.program, row: f.row, name: f.name, reason: null });
      }
    }
    // (라) 교양 자리에 넣은 외국어 진행 강좌에 꼭 같이 수강하는 과목이 있으면(수학 1 의 수학연습 1) 그 줄의 남은 자리에 같이 넣는다(update283)
    for (const t of terms) for (const c of t.courses.filter((x) => x.kind === "choice" && x.foreign && !index.has(same(x.code)))) {
      const m = twinOf(c.code), b = m && !plannedKeys().has(same(m.code)) && openIn(m.code, t) ? bookOf(t).get(same(m.code)) : null, [w] = c.why;
      const j = b ? t.slots.findIndex((x) => x.kind === "ge" && x.program === w.program && x.row === w.row && x.credits >= m.credits && (x.options || []).some((o) => same(o) === same(m.code))) : -1;
      if (j >= 0 && okIn(t, m.code, b.sections.map((x) => pad(x.no)))) putCourse(t, j, b, null, null, [w], "required", same(c.code));
    }
    counts0.total += added;
    counts0.placed += added;
  }
  // 한 학기의 같은 요건 자리(kind, program, row)는 하나로: credits 합과 count(고를 과목 수)(디자인 180판 ③). 이론과 그 실험이 함께 든 자리는 두 과목이다: 4학점짜리 과학 과목은 없다(update301)
  const merge = (ss) => {
    const out = [], coursesIn = (s) => { const x = lead.get(s); return x && x.mate && s.credits > x.credits ? 2 : 1; };
    for (const x of ss) {
      const m = out.find((y) => y.kind === x.kind && y.program === x.program && y.row === x.row);
      if (m) { m.credits += x.credits; m.count += coursesIn(x); } else out.push({ ...x, count: coursesIn(x) });
    }
    return out;
  };
  const must = left.filter((x) => !x.cert), shortCredits = must.reduce((x, it) => x + (Number(it.credits) || 0), 0) + slotsLeft.ge + slotsLeft.major + slotsLeft.free;
  // 바꿀 수 있는 과목(update228): 로드맵에도 못 넣은 과목에도 없고 남은 학기에 열리는 것만. 같은 줄의 과목은 목록을 같이 쓴다
  const inPlan = new Set([...index.keys(), ...terms.flatMap((t) => t.courses.map((c) => same(c.code)))]), altDone = new Map(), altNeeds = new Map(), altWhen = new Map(); // altNeeds: 대신 넣을 과목 → 꼭 먼저 들어야 하는 과목 열쇠, altWhen: 대신 넣을 과목 → [열리는 때의 태그, 넣을 수 있는 학기 차례]
  /** 과목 m 을 대신 넣을 과목의 꼴로. 남은 학기에 안 열리면 null */
  const altCourse = (m, program) => {
    const key = `${program}|${same(m.code)}|${m.guest ? "guest" : ""}|${m.cls === "일선" ? "track" : ""}|${m.tag || ""}|${m.area || ""}`;
    if (!altDone.has(key)) {
      const it = facts({ code: m.code, ...info(m.code, m), why: [{ program }] }), when = whenOf(it);
      const needs = linkGroups(preOf(it.code)).filter((g) => g[0].kind === "required" && !(g[0].from && termOrder(g[0].from) > termOrder(opts.to)) && !g.some((p) => taken.has(same(p.code))));
      const tags = needs.map((g) => g.find((x) => inPlan.has(same(x.code))) || g[0]).map((p) => `선이수 ${info(p.code, listedNames.get(same(p.code))).name}`);
      altDone.set(key, it.allowed.length ? { code: it.code, name: it.name, credits: it.credits, cls: m.guest || m.cls === "일선" ? m.cls : it.cls, ...(m.area ? { area: m.area } : {}), tags: [...(m.tag ? [m.tag] : []), ...(when ? [when] : []), ...tags], ...(m.guest ? { accepted: true } : {}) } : null);
      if (altDone.get(key)) { altNeeds.set(altDone.get(key), new Set(needs.filter((g) => g.length === 1).map((g) => same(g[0].code)))); altWhen.set(altDone.get(key), [when, it.allowed]); }
    }
    return altDone.get(key);
  };
  const fitsIn = (program, m, key) => { const p = picks.find((x) => x.program.id === program); return roomFor(p, guestOf(p, same(m.code)), key); }; // 과목 key 를 빼고 m 을 넣어도 한도에 드나
  const altsBy = new Map(); // 같은 후보를 쓰는 과목들(전선 21과목)은 한 번만 찾는다(update231)
  /** 과목 key(자리면 null) 대신 넣을 수 있는 과목들. 그 과목이 필수 선이수인 과목은 뺀다(넣으면 그 과목도 도로 들어온다. update231) */
  const altOf = (src, key) => {
    if (!altsBy.has(src)) altsBy.set(src, src.cands.filter((m) => !m.closed && !inPlan.has(same(m.code))).map((m) => altCourse(m, src.program)).filter(Boolean));
    const turnOk = (m) => { const ks = upTo(m.code); return ks.length < 2 || taken.has(ks[ks.length - 2]) || inPlan.has(ks[ks.length - 2]); }; // 앞 칸을 수강했거나 로드맵에 넣은 다음 칸만(update244)
    return altsBy.get(src).filter((m) => !altNeeds.get(m).has(key) && turnOk(m) && !crowded(src.program, m.code, key, (k) => taken.has(k) || inPlan.has(k)) && (key == null || plainCode(same(m.code)) !== plainCode(key)) && (!m.accepted || fitsIn(src.program, m, key)));
  };
  /** 로드맵의 다른 과목이 꼭 먼저 들어야 하는 과목들과 그 과목에 딸려 넣은 연습(update233): 바꿔도 필수 선이수로 도로 들어오니 바꾸지 않는다(update231) */
  const held = new Set([...tied, ...list.flatMap((it) => linkGroups(preOf(it.code)).filter((g) => g[0].kind === "required" && !(g[0].from && termOrder(g[0].from) > termOrder(opts.to)) && !g.some((p) => taken.has(same(p.code))))
    .map((g) => g.map((p) => same(p.code)).filter((k) => index.has(k))).filter((ks) => ks.length === 1).flat())]);
  // 갈래로 고르는 줄에서 고른 과목도(update281): 고급수학 2 를 고르면 고급수학 1 이 꼭 있어야 하니, 전에 고른 고급수학연습 1 을 빼도 그 갈래가 도로 들어온다
  for (const g of geRows) if (g.whole) for (const { codes } of g.d.extra.paths) if (codes.every((c) => taken.has(same(c)) || inPlan.has(same(c))) && codes.some((c) => held.has(same(c)))) for (const c of codes) held.add(same(c));
  /** 과목이나 자리 x 에 alts 를 단다. 목록(list)과 뺄 수 있나(out)는 볼 때 알아본다(update281): 화면은 alts 를 모두 들고 그리지만 목록은 누른 것 하나만 연다.
   *  자리에서 고른 과목(mine)은 빼고 다시 짜도 도로 들어올 때만(opts.stays) 못 바꾼다. 바꿀 것이 없어도(뒤에 고른 과목이 넘쳐서 이제 없어도 되는 과목) 뺄 수는 있다.
   *  at: x 가 놓인 학기. 계절학기면 그 학기에 열리는 후보에도 열리는 때의 태그를 달지 않는다(whenOf 와 같다). 사용자가 그 계절학기에 둔 것(자리, 거기서 고른 과목, 거기로 옮긴 과목)이면 후보마다 그 학기에 열리는지(here)도 준다
   *  (update303, 디자인 299판): 화면이 열리는 과목을 앞에 모은다. 엔진이 계절학기에 놓은 과목은 바꾸면 그 학기에 남지 않을 때가 많아서 주지 않는다 */
  const withAlts = (x, src, at) => {
    const k = x.code ? same(x.code) : null, mine = k != null && news.has(k) && !news.get(k).fromKey;
    if (!src || (held.has(k) && !mine)) return x;
    let rows = null, stuck = null;
    const fixed = () => (stuck === null ? (stuck = held.has(k) && (!opts.stays || opts.stays(k))) : stuck);
    const theirs = k == null || mine || asked.has(k), asThere = (m) => {
      const [when, open] = altWhen.get(m), here = open.includes(at);
      return terms[at].seasonal && (theirs || (here && when)) ? { ...m, ...(here && when ? { tags: m.tags.filter((s) => s !== when) } : {}), ...(theirs ? { here } : {}) } : m;
    };
    const alts = { program: src.program, row: src.row, group: src.group, get list() { return rows || (rows = fixed() ? [] : altOf(src, k).map(asThere)); } }, y = { ...x, alts };
    if (mine) Object.defineProperty(alts, "out", { enumerable: true, get: () => !fixed() });
    return src.area ? Object.defineProperty(y, "area", { enumerable: true, get: src.area }) : y;
  };
  /** 외국어 진행 강좌를 채우려고 엔진이 교양 자리에 넣은 과목 c 대신 고를 과목(update281): 그 자리에서 고를 수 있는 것(교과인증과정의 자리였으면 그 자리의 목록, update289). 고르면 c 가 도로 들어오는 같은 갈래의 과목(수학 1 대신 수학연습 1)은 뺀다 */
  const lentSrc = (c) => {
    const k = same(c.code);
    if (c.cert && !index.has(k)) return altSrc.get(`${c.why[0].program}|${c.why[0].row}`) || null;
    const g = c.kind === "choice" && !index.has(k) ? geRows.find((x) => x.why.program === c.why[0].program && x.why.row === c.why[0].row) : null;
    if (!g) return null;
    const mine = g.mine || [], back = (m) => same((twinOf(m.code) || m).code) === k || (waysOf(g, []) && along(g, [...mine, m]).more.some((x) => same(x.code) === k)); // 제 짝(수학연습 1)도(update283)
    return lazily({ program: g.why.program, row: g.why.row, group: null, area: () => (areasOf(g) ? areasOf(g).of(c.code) : null) }, () => arrange(areasOf(g), useful(g, mine, g.got).filter((m) => !back(m))));
  };
  /** 같은 학기에 수강해야 하는데 다른 학기에 놓인 이론과 실험, 연습(update297): 둘 다 한 줄씩. 고르거나 옮긴 과목의 학기에 짝이 들어갈 틈이 없거나 짝이 안 열릴 때 생긴다. 놓게 하고 경고만 보인다(사용자 12/15) */
  const spread = new Map(terms.flatMap((t, i) => t.courses.filter((c) => c.cls === "교양").map((c) => [same(c.code), { key: same(c.code), c, i }]))); // 로드맵의 교양 과목 → 놓인 학기 차례
  const palsOf = (a) => kinOf(a.c.code).map((k) => spread.get(same(k))).filter((m) => m && paired(a.c, m.c));
  /** 과목 a 를 학기 i 에, 짝 xs 를 [[짝, 학기 차례], …]에 두면 떨어지나(디자인 297판). 안 열리는 학기에 놓인 과목은 그것이 먼저라 아니고, 계절학기에 이론만 열리면 실험이나 연습은 다른 학기에 수강할 수밖에 없어서 둘 다 아니다 */
  const apartAt = (a, i, xs) => {
    const alright = ([m, j]) => { const [th, lab, k] = /L$/.test(liveCode(a.c.code, {})) ? [m, a, j] : [a, m, i]; return terms[k].seasonal && openIn(th.c.code, terms[k]) && !openIn(lab.c.code, terms[k]); };
    return xs.length > 0 && openIn(a.c.code, terms[i]) && xs.every(([, j]) => j !== i) && !xs.some(alright);
  };
  const partedNow = () => [...spread.values()].flatMap((a) => {
    const xs = palsOf(a).map((m) => [m, m.i]);
    return apartAt(a, a.i, xs) ? [{ code: a.c.code, with: xs[0][0].c.name, term: terms[xs[0][1]].term }] : [];
  });
  /** 과목들([열쇠, 학기 차례])을 그 학기에 두었다고 치고 look 으로 본다. 보고 나면 제자리로 */
  const asIf = (spots, look) => {
    const was = [placed.slice(), terms.map((t) => [t.put.slice(), t.extra.slice()]), [...moves]];
    for (const [key, i] of spots) {
      const j = terms.findIndex((t) => t.extra.some((x) => x.key === key)), n = index.get(key);
      if (j >= 0) terms[i].extra.push(...terms[j].extra.splice(terms[j].extra.findIndex((x) => x.key === key), 1));
      else { terms[placed[n]].put = terms[placed[n]].put.filter((k) => k !== n); terms[i].put.push(n); placed[n] = i; if (i !== homeOf[n]) moves.set(n, i); else moves.delete(n); }
    }
    const got = look();
    was[0].forEach((i, n) => { placed[n] = i; });
    terms.forEach((t, i) => { [t.put, t.extra] = was[1][i]; });
    moves.clear();
    for (const [n, i] of was[2]) moves.set(n, i);
    return got;
  };
  /** 과목(열쇠 key)을 학기 k 로 옮기면 생기는 문제들. 한 학기에 있던 짝이 따라오는 학기는 둘을 같이 놓고 둘의 것을 합친다(같은 것은 한 번). 따라오지 못해 떨어지면 parted(update299) */
  const barsAt = (key, k) => {
    const extra = (y) => terms.flatMap((t) => t.extra).find((x) => x.key === y), bars = (y, i) => (extra(y) ? barsOfExtra(extra(y), i) : barsOf(index.get(y), i)).reasons;
    const a = spread.get(key), pals = a ? palsOf(a) : [];
    if (!pals.length) return asBars(bars(key, k));
    const from = (m) => (extra(m.key) ? extra(m.key).from : homeOf[index.get(m.key)]), open = (m) => { const x = extra(m.key); return x ? !x.soft && x.secsAt(terms[k]).length > 0 : list[index.get(m.key)].allowed.includes(k); };
    const xs = pals.map((m) => [m, asked.has(m.key) || from(m) < 0 ? m.i : from(m) === from(a) && k !== from(a) && open(m) ? k : from(m)]), by = xs.filter(([m, i]) => i === k && m.i !== k).map(([m]) => m); // 따로 옮긴 짝은 거기 있고, 나머지는 원래 학기에서 따라오거나 거기로 돌아간다. by: 이번에 따라오는 짝
    const all = asIf([[key, k], ...xs.map(([m, i]) => [m.key, i])], () => [...bars(key, k), ...by.flatMap((m) => bars(m.key, k).filter((r) => !(r.reason === "clash" && r.with === a.c.name)))]);
    if (apartAt(a, k, xs)) all.push({ reason: "parted", with: xs[0][0].c.name });
    const rank = ["not_offered", "prereq", "next", "parted", "clash", "full"];
    return asBars([...new Map(all.map((r) => [`${r.reason}|${r.with}`, r])).values()].sort((p, q) => rank.indexOf(p.reason) - rank.indexOf(q.reason)));
  };
  const out = {
    // 계절학기는 과목이나 자리를 넣은 것만(update175)
    terms: terms.map((t, at) => [t, at]).filter(([t]) => !t.seasonal || t.courses.length || t.slots.length)
      .map(([{ term, nth, grade, half, seasonal, courses, slots: ss, credits }, at]) => ({ term, nth, grade, half, ...(seasonal ? { seasonal: true } : {}), courses: courses.map((c) => withAlts(c, c.kind !== "required" || c.options ? altSrc.get(same(c.code)) || lentSrc(c) : null, at)),
        slots: merge(ss).map((x) => withAlts(x, altSrc.get(`${x.program}|${x.row}`), at)), credits })),
    left, slotsLeft, notes, target, counts: counts0, foreignLeft,
    swapped: [...took.keys()].filter((k) => news.has(k) && placed[index.get(k)] >= 0).map((k) => ({ code: list[index.get(k)].code, from: news.get(k).from })),
    // 옮긴 과목과 옮길 수 있는 학기(update193). 까닭은 다 짠 뒤의 모습으로 본다: 막던 과목도 옮기면 까닭이 없어진다
    moved: [...[...moves].map(([n, i]) => ({ code: list[n].code, from: homeOf[n] < 0 ? null : terms[homeOf[n]].term, to: terms[i].term, ...barsOf(n, i) })),
      ...[...pins.values()].filter((r) => r.at !== r.from).map((r) => ({ code: r.c.id, from: terms[r.from].term, to: terms[r.at].term, ...barsOfExtra(r.x, r.at) }))],
    moveTo: (code) => {
      const key = same(code), n = index.get(key), i = terms.findIndex((t) => t.extra.some((x) => x.key === key)), x = i < 0 ? null : terms[i].extra.find((y) => y.key === key);
      if (x ? x.soft : n == null || placed[n] < 0) return null;
      return terms.map((t, k) => ({ term: t.term, seasonal: t.seasonal, here: (x ? i : placed[n]) === k, home: (x ? (x.apart ? -1 : x.home) : led.get(n) ?? homeOf[n]) === k, ...barsAt(key, k) })); // 짝을 따라 옮겨진 과목(led)은 거기가 원래 학기다: 처음 학기로 끌면 따로 옮긴 것이 된다
    },
    parted: partedNow(),
    ok: !must.length && !(slotsLeft.ge + slotsLeft.major + slotsLeft.free) && !foreignLeft.length, short: { courses: must.length, credits: shortCredits },
    // 출처 줄(법무 12/3): 고른 과정에 이수표준형태가 있을 때만 그 줄(update172)
    sources: roadmapSources(opts.offers || null, opts.tracks, (picks || []).map((p) => p.program && p.program.id), { codes: [...taken, ...terms.flatMap((t) => t.courses.map((c) => c.code))], sameCourse: same }),
  };
  const outOf = (k) => [k, ...(broughtBy.get(k) || [])].filter((x) => index.has(x) && !(placed[index.get(x)] >= 0)); // 바꾼 과목 k 와 꼭 같이 듣는 과목 가운데 못 넣은 것(update281)
  return { plan: out, certMust: opts.certMust, early, withSeat, strays, unled, barren, solo, labs, soft: list.some((it) => it.soft.length), trace: { slotAt: laidAt, foreign: steps, seats: terms.map((t) => t.put.map((n) => keyOf(list[n]))), left: [...missed.keys()].map((n) => keyOf(list[n])), unlaid: slotsLeft.ge + slotsLeft.major + slotsLeft.free, geFree: geExtra0,
    home: new Map([...altSrc].map(([k, x]) => [k, `${x.program}|${x.row}`])) },
    dropped: [...news.values()].filter((x) => !took.has(x.key) || outOf(x.key).length).map((pair) => {
      const m = took.has(pair.key) ? missed.get(index.get(outOf(pair.key)[0])) : null;
      return { pair, reason: m ? m.why : null, reasonText: m ? RM_REASON[m.why](m.w ?? null) : null, with: (m && m.w) ?? null };
    }) };
}

/**
 * 목표까지 다 못 넣을 때(plan.ok 가 아닐 때) 다 넣을 수 있는 가장 이른 목표(update175, 사용자 12/3 '목표까지 졸업 못하면 졸업 못한다는 것도 알려줘야 해.
 * 그냥 졸업 목표 시기까지 로드맵 채워버리지 말고'). targets(roadmapTargets) 가운데 opts.to 뒤의 것만 본다. 맨 끝 목표로도 못 넣으면 null(목표를 늦춰도 안 된다:
 * 열리지 않는 과목 같은 것), 아니면 둘로 나눠 찾는다(학기가 늘면 넣을 자리도 는다고 본다. 짜기는 1 + log2(목표 수) 번). opts 는 planRoadmap 과 같다.
 * → { to, plan } | null
 */
export function earliestRoadmapTarget(picks, opts, targets) {
  const later = (targets || []).filter((t) => termOrder(t) > termOrder(opts.to));
  if (!later.length) return null;
  const run = (to) => planRoadmap(picks, { ...opts, to, certs: null, keep: null }); // 교과인증과정은 졸업과 상관없다(update289)
  let lo = 0, hi = later.length - 1, best = run(later[hi]);
  if (!best.ok) return null;
  while (lo < hi) {
    const mid = (lo + hi) >> 1, p = run(later[mid]);
    if (p.ok) { hi = mid; best = p; } else lo = mid + 1;
  }
  return { to: later[hi], plan: best };
}

/** 과목 추가 행의 요건 태그: 채우는 요건 이름(가장 센 줄), 확인 필요 줄의 과목이면 '확인 필요'(디자인 124판, 라이팅 11/23 B5: 요건 줄 값과 같은 말) */
export function suggestionTag(s) {
  if (!s) return null;
  if (s.strength === "maybe") return "확인 필요";
  const best = (s.reasons || []).filter((r) => r.strength === s.strength)[0] || (s.reasons || [])[0];
  return best ? best.name : null;
}

// ---------------------------------------------------------------- 성적 계산

function average(list) {
  let pts = 0, cr = 0;
  for (const x of list) {
    const n = Number(x.credits) || 0;
    pts += GRADE_POINTS[x.grade] * n;
    cr += n;
  }
  return { gpa: cr ? Math.round((pts / cr) * 100) / 100 : null, credits: cr, points: Math.round(pts * 100) / 100 };
}

const graded = (x) => Object.prototype.hasOwnProperty.call(GRADE_POINTS, x.grade) && !OUTSIDE.has(x.source) && x.status !== "dropped";

/**
 * 평점평균. 학교 규칙: A+ 4.3 … F 0, S·U·W 는 빼고, 재수강은 나중 성적, 다른 학교 학점은 평점에 넣지 않음.
 * 대학원 과목은 졸업 학점에 넣지 않아도 평점에 들어간다(update274): 학업성적 처리 규정은 성적표의 과목을 모두 넣고 다른 학교에서 얻은 학점만 뺀다. 수리과학부 규정도 1, 2학년 때 수강한 대학원 과목을 평점에는 넣는다고 적었다.
 * 학기 평점(byTerm)은 재이수로 조정되기 전 그 학기 성적이고 계절은 뺀다. finalTerms 면 재수강으로 빠진 앞 수강을 학기 평점에서 뺀다
 * (11/16 사용자 '평점 계산도 재수강한 과목은 반영하지 말고').
 * 직전 두 학기(lastTwoRegular, 다음 학기 21학점 판단)는 finalTerms 와 상관없이 학사 규정대로 재수강으로 무효가 된 성적도 넣는다
 * (2026학년도 2학기 수강신청 안내 '직전 2개 학기 성적 중 재수강으로 무효가 된 성적도 평점계산에 합산', 계절·S/U 제외). retakes = 그런 성적 수.
 * isMajor(course) 를 주면 전공 평점도 낸다. 졸업은 전체·전공 모두 2.0 이상.
 */
export function gpa(records, { sameCourse = (c) => c, isMajor = null, finalTerms = false } = {}) {
  const tidy = tidyRecords(records, sameCourse);
  const final = tidy.courses.filter(graded);
  const all = average(final);
  const major = isMajor ? average(final.filter(isMajor)) : null;
  const gone = new Set(tidy.replaced.map((x) => x.index)); // 재수강으로 빠진 앞 수강(기록 차례)
  const terms = {}, shown = {}, voided = {};
  (records || []).forEach((r, i) => {
    if (!graded(r)) return;
    (terms[r.term] = terms[r.term] || []).push(r);
    if (gone.has(i)) voided[r.term] = (voided[r.term] || 0) + 1;
    if (!finalTerms || !gone.has(i)) (shown[r.term] = shown[r.term] || []).push(r);
  });
  const sorted = (o) => Object.entries(o).sort((a, b) => termOrder(a[0]) - termOrder(b[0]));
  const byTerm = Object.fromEntries(sorted(shown).map(([t, l]) => [t, average(l)]));
  const regular = sorted(terms).map(([t]) => t).filter(isRegularTerm);
  const lastTwo = regular.slice(-2);
  const lastTwoRegular = lastTwo.length
    ? { terms: lastTwo, ...average(lastTwo.flatMap((t) => terms[t])), retakes: lastTwo.reduce((s, t) => s + (voided[t] || 0), 0) }
    : { terms: [], gpa: null, credits: 0, retakes: 0 };
  const ungraded = tidy.courses.filter((c) => !OUTSIDE.has(c.source) && !graded(c) && c.grade !== "S" && c.grade !== "U").length;
  const okAll = all.gpa == null ? null : all.gpa >= 2.0;
  const okMajor = major == null || major.gpa == null ? null : major.gpa >= 2.0;
  return { all, major, byTerm, lastTwoRegular, ungraded,
    graduation: { all: okAll, major: okMajor, complete: ungraded === 0 } };
}

/** 목표 전체 평점에 닿으려면 앞으로 들을 학점에서 평균 몇이 필요한가(4.3 을 넘으면 닿지 못함) */
export function gradeNeeded(current, plannedCredits, target) {
  const cr = Number(current.credits) || 0, pts = Number(current.points) || 0, n = Number(plannedCredits) || 0;
  if (n <= 0) return { need: null, reachable: (cr ? pts / cr : 0) >= target };
  const need = (target * (cr + n) - pts) / n;
  return { need: Math.round(need * 100) / 100, reachable: need <= 4.3 };
}

// ---------------------------------------------------------------- 학기당 수강 학점 상한

const matches = (rule, who) => (rule.match || []).some((m) => who.some((w) => String(w || "").startsWith(m)));
const inYears = (rule, year) => (rule.entry_min == null || year >= rule.entry_min) && (rule.entry_max == null || year <= rule.entry_max);

/**
 * 학기당 취득학점 상한. who = { college, unit, program, entryYear, programYear?, term (입학 뒤 몇 번째 정규학기, 1부터),
 * gpaLastTwo?(직전 2개 정규학기 평점), warning?(직전 학기 학사경고) }.
 * 2026-2 기초교양 수강편람 표. 의학과·수의학과(본과)는 본과 진입 연도(programYear, 없으면 입학 + 2)로 본다.
 */
export function termCreditLimit(limits, who) {
  const names = [who.program, who.unit, who.college];
  const entry = Number(who.entryYear);
  let base = limits.default, why = "기본";
  for (const r of limits.units || []) {
    const y = r.year === "program" ? Number(who.programYear || entry + 2) : entry;
    if (matches(r, names) && inYears(r, y)) { base = r.limit; why = r.match.join(", "); break; }
  }
  let limit = base;
  for (const r of limits.first_terms || []) {
    if (matches(r, names) && inYears(r, entry) && Number(who.term) >= 1 && Number(who.term) <= r.terms) {
      if (r.limit > limit) { limit = r.limit; why = `${r.match.join(", ")} 입학 뒤 첫 ${r.terms}학기`; } // 라이팅 11/23 B10
      break;
    }
  }
  const plus = limits.plus;
  if (plus && base <= plus.base_max && who.gpaLastTwo != null && who.gpaLastTwo >= plus.gpa_min && limit < plus.limit) {
    limit = plus.limit; why = `직전 2개 학기 평점 ${plus.gpa_min} 이상`;
  }
  if (who.warning && limits.warning_limit != null && limit > limits.warning_limit) {
    limit = limits.warning_limit; why = "직전 학기 학사경고";
  }
  return { limit, base, why, exempt: new Set(limits.exempt_codes || []) };
}

/** 고른 과목들의 학점 합(상한 밖 과목은 뺀다)과 상한 안인지 */
export function withinLimit(courses, lim) {
  const sum = courses.filter((c) => !lim.exempt.has(c.code)).reduce((s, c) => s + (Number(c.credits) || 0), 0);
  return { credits: sum, ok: sum <= lim.limit };
}

// ---------------------------------------------------------------- 졸업 요건 탭 값 (디자인 124판, update106)
// 화면은 아래 함수가 주는 글을 그대로 그린다(글을 짓지 않는다). 계산은 위 함수들, 여기는 그 결과를 화면 꼴로 묶는다.

const SEASON_NAME = { 1: "1학기", S: "여름학기", 2: "2학기", W: "겨울학기" };
const monthDay = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  return m ? `${Number(m[2])}월 ${Number(m[3])}일` : null;
};

/** "2026-2" → "2026년 2학기", "2026-S" → "2026년 여름학기" */
export function termName(term) {
  const m = /^(\d{4})-(1|S|2|W)$/.exec(String(term || ""));
  return m ? `${m[1]}년 ${SEASON_NAME[m[2]]}` : String(term || "");
}

/** 다음 정규 학기: 2026-1·2026-S → 2026-2, 2026-2·2026-W → 2027-1(요건 보기의 '다음 학기 추천') */
export function nextRegularTerm(term) {
  const m = /^(\d{4})-(1|S|2|W)$/.exec(String(term || ""));
  if (!m) return null;
  return m[2] === "1" || m[2] === "S" ? `${m[1]}-2` : `${Number(m[1]) + 1}-1`;
}

/** 그 학기 편람이 웹 자료에 있는지(semesters.json 의 list) */
/** 그 학기 편람이 있나(semesters.json 의 list). 앱이 작년 편람으로 미리 짜려고 넣은 [학기, 파일, 작년 학기] 칸(셋째 칸)은 편람이 아니다 */
export const hasCoursebook = (semesters, term) => Boolean(semesters && (semesters.list || []).some((x) => x[0] === term && !x[2]));

/** 입학 뒤 몇 번째 정규 학기인가(봄 입학으로 본다): 2025학번의 2027-1 은 5. termCreditLimit 의 who.term */
export function nthRegularTerm(entryYear, term) {
  const m = /^(\d{4})-(1|S|2|W)$/.exec(String(term || ""));
  if (!m || !Number.isFinite(Number(entryYear))) return null;
  const n = (Number(m[1]) - Number(entryYear)) * 2 + (m[2] === "1" || m[2] === "S" ? 1 : 2);
  return n >= 1 ? n : null;
}

/**
 * 묶음 제목 옆 판 이름: '2025~2026학번 규정', 전공 진입 연도로 고르는 판은 '2024~2026년 진입 규정',
 * 복수·부전공과 선발 연도로 고르는 과정은 선발 학기 '2026년 1학기 선발'(모르면 '2025~2026년 선발 규정').
 * 규정이 아직 없는 새 학번의 판(known, scripts/next_entry.py)은 그 판이 정해진 학번으로 적는다: 27학번에게도 '2025~2026학번 규정'(update252)
 */
export function versionLabel(program, version, { role = "single", selectionTerm = null } = {}) {
  if (!version) return null;
  const selected = role === "double" || role === "minor" || (program && program.version_key === "selection");
  const [a, b] = version.known || version.entry_years || [];
  const range = a === b ? `${a}` : `${a}~${b}`;
  if (selected && selectionTerm) {
    // 선발 연도의 판이 없어 가까운 판으로 본 것(pickVersionFor reason nearest)은 그 판을 붙인다: '2023년 1학기 선발 · 2025~2026년 선발 규정'
    const y = Number(String(selectionTerm).slice(0, 4));
    const off = program && program.version_key === "selection" && Number.isFinite(y) && (y < a || y > b);
    return off ? `${termName(selectionTerm)} 선발 · ${range}년 선발 규정` : `${termName(selectionTerm)} 선발`;
  }
  if (program && program.version_key === "selection") return `${range}년 선발 규정`;
  return /진입/.test(version.basis || "") ? `${range}년 진입 규정` : `${range}학번 규정`;
}

/**
 * 고를 수 있는 판: 자기 판 + (학과가 허락하면) 더 새 판. newer = catalog.json programs[id].newer
 * ({mode: "any"|"latest", entry_max, roles}). 둘 이상이면 판 이름이 선택칸(디자인 124판)
 */
export function versionChoices(program, version, { newer = null, entryYear = null, role = "single", selectionTerm = null } = {}) {
  if (!version) return [];
  const own = { version, label: versionLabel(program, version, { role, selectionTerm }) };
  if (!newer || (newer.roles && !newer.roles.includes(role)) || (newer.entry_max != null && Number(entryYear) > newer.entry_max)) return [own];
  const later = (program.versions || []).filter((v) => v.entry_years[0] > version.entry_years[1])
    .sort((x, y) => x.entry_years[0] - y.entry_years[0]);
  const pick = newer.mode === "latest" ? later.slice(-1) : later;
  return [own, ...pick.map((v) => ({ version: perSemester(v), label: versionLabel(program, v, { role: "single" }) }))];
}

/**
 * 들은 과목 보기: 학기마다(새 학기 먼저) 제목·센 학점('18학점', 이번 학기는 '18학점 · 수강 중', 라이팅 11/23 B4)과 과목 줄.
 * 줄: {index(기록 차례), code, name, credits, counted, why(null|dropped|failed|retake|twice), cls, meta}. cls 는 메타의 교과구분이다(대학원 과목은 편람의 '전선' 대신 '대학원 과목').
 * 대학원 과목이고 학점을 받은 마지막 수강이면 bachelor(true|false)가 있다: 그 줄에 칸 '졸업 학점에 포함'을 둔다(기록의 toBachelor). 1, 2학년 때 수강한 것은 고를 것이 없어 bachelor 가 없고
 * gradView 의 졸업 학점 줄 sheet.uncounted 에 나온다. 졸업 학점에 넣지 않아도 학점과 total 에는 들어간다(update274). entryYear, grade, gradeYear 는 tidyRecords 와 같다.
 * meta 는 '전필 · 3학점', 직접 넣은 과목은 '직접 추가 · 교양 · 1학점', 재수강으로 빠진 앞 수강은 끝에 '2026년 2학기에 재수강해서 빠짐', 시간표에도 있는 직접 넣은 과목은 '이미 시간표에 있음'이나 '이미 2025년 2학기 시간표에 있음'(twice, update286).
 * total 은 머리의 '들은 학점'(드랍·F·U·재수강 앞 것을 뺀 값)
 */
export function takenTerms(records, { sameCourse = (c) => c, currentTerm = null, entryYear = null, grade = null, gradeYear = null } = {}) {
  const tidy = tidyRecords(records, sameCourse, { entryYear, grade, gradeYear });
  const why = new Map(), box = new Map(tidy.courses.filter((c) => isGraduate(c) && !c.failed && c.skip !== "early").map((c) => [c.index, !c.skip]));
  for (const d of tidy.dropped) why.set(d.index, { why: "dropped" });
  for (const r of tidy.replaced) why.set(r.index, { why: "retake", by: r.by });
  for (const c of tidy.courses) if (c.failed) why.set(c.index, { why: "failed" });
  for (const c of tidy.duplicates) why.set(c.index, { why: "twice", by: c.by });
  const terms = new Map();
  (records || []).forEach((r, index) => {
    const w = why.get(index) || null;
    const credits = Number(r.credits) || 0, cls = isGraduate(r) ? GRADUATE : r.cls || null;
    let meta = `${cls ? cls + " · " : ""}${credits}학점`;
    if (r.manual) meta = `직접 추가 · ${meta}`;
    if (w && w.why === "retake") meta += ` · ${termName(w.by)}에 재수강해서 빠짐`;
    if (w && w.why === "twice") meta += ` · 이미 ${w.by === r.term ? "" : `${termName(w.by)} `}시간표에 있음`;
    if (!terms.has(r.term)) terms.set(r.term, []);
    terms.get(r.term).push({ index, code: r.code, name: r.name || r.code, credits, counted: !w, why: w ? w.why : null, cls, meta, ...(box.has(index) ? { bachelor: box.get(index) } : {}) });
  });
  const list = [...terms.entries()].sort((a, b) => termOrder(b[0]) - termOrder(a[0])).map(([term, rows]) => {
    const sum = rows.filter((x) => x.counted).reduce((s, x) => s + x.credits, 0);
    const current = term === currentTerm;
    return { term, label: termName(term), credits: sum, current, text: `${sum}학점${current ? " · 수강 중" : ""}`, rows };
  });
  return { total: tidy.courses.reduce((s, c) => s + (Number(c.earned) || 0), 0), terms: list, tidy };
}

/** 확인 필요 줄의 까닭 한 줄(시트 본문). entryYear 를 주면 '2025학번 내규가 공개되지 않았어요.' 처럼 학번을 넣는다 */
export function reasonText(row, { entryYear = null } = {}) {
  const y = entryYear ? `${entryYear}학번 ` : "";
  switch (row && row.reason) {
    case "자료 미확인": return `${y}내규가 공개되지 않았어요.`;
    case "자료 부분": return `${y}세부 규정이 공개 자료에 다 나오지 않았어요.`;
    case "자료 충돌": return "공개된 자료끼리 내용이 달라요.";
    case "과목 목록이 없는 조건": return "정해진 과목 목록이 없는 요건이라 계산하지 않았어요.";
    case BEYOND: return "목록에 있는 과목을 모두 수강했지만 기준에 모자라요. 학과에서 인정한 과목으로 채웠다면 목록 아래에서 체크해 주세요.";
    case "기준 수가 없는 조건": return "과목 수나 학점이 정해지지 않은 요건이에요.";
    case "여러 갈래·문장형 조건": return "채우는 방법이 여러 가지인 조건이라 계산하지 않았어요.";
    case SUBSTITUTED: return "대체 관계인 과목을 둘 다 수강했어요. 어느 과목으로 인정되는지 학과에 확인해 주세요.";
    case SHARED_COURSE: return "수강한 과목 하나가 여러 요건에 해당해요. 어느 요건으로 인정되는지 학과에 확인해 주세요.";
    case MERGED_COURSE: return `이론과 연습(실험)을 합친 새 과목을 수강했어요. ${entryYear ? `${entryYear}학번` : "이 학번"}에도 인정되는지 학과에 확인해 주세요.`;
    case COND: return (row && row.because) || "조건에 따라 더 수강해야 할 수 있어요.";
    case FOREIGN_DATA: return "강의 언어 정보를 불러오지 못해 외국어 진행 강좌를 계산하지 못했어요.";
    case FOREIGN_UNKNOWN: return (row && row.because) || "외국어로 진행됐는지 모르는 과목이 있어요.";
    case SAME_GPA: return "공통의 졸업 평점과 같은 조건이에요.";
    default: return (row && row.because) || null;
  }
}

/** 확인 필요인 줄의 목록에 더 체크할 과목이 없나(디자인 250판): 센 값이 기준에 닿았거나 목록의 과목을 모두 수강했다. 합 줄과 분야 줄(progress 를 따로 정한 줄)은 센 값으로만 본다: 합 줄의 목록은 센 과목뿐이다 */
function listDone({ progress, need, have, all = [], left = [] }) {
  if (progress !== undefined) return Boolean(progress) && progress.have >= progress.need;
  if (!all.length || !left.length) return all.length > 0;
  const enough = (k) => need[k] == null || have[k] >= need[k];
  return (need.count != null || need.credits != null) && enough("count") && enough("credits");
}

/**
 * 시트의 까닭(상태 칸 아래 글). '이 요건을 채웠어요'를 켠 줄에도 켜기 전의 글을 준다: 빠지면 시트의 높이가 달라져 체크 줄이 손가락 밑에서 움직인다.
 * 목록에 더 체크할 과목이 없으면 목록 아래의 그 체크를 알린다(긴 목록에서는 첫 화면에 안 보인다). 그 말이 이미 있는 까닭(BEYOND)과 조건부 요건에는 붙이지 않는다(디자인 250판, update249).
 * 자료 때문에 모르는 줄은 학과에 확인하라고 하고, 나머지는 까닭이 벌써 그렇게 말하거나 학생이 아는 것이다(라이팅 12/25)
 */
function sheetReason(row, value, entryYear) {
  const why = value.kind === "check" || row.ask ? reasonText(row, { entryYear }) : null;
  if (!why || !row.ask || row.reason === BEYOND || row.reason === COND || !listDone(row)) return why;
  return `${why} ${String(row.reason).startsWith("자료 ") ? "채웠는지 학과에 확인하고" : "이 요건을 채웠다면"} 목록 아래에서 체크해 주세요.`;
}

/**
 * 출처 위치를 짧게(디자인 127판): 자료의 locator(조사 메모) 가운데 쪽과 표만 → '3쪽'·'표 2'·'9쪽 표 1'. 없으면 ''.
 * 쪽은 인쇄 쪽('p.17', '31쪽')을 먼저, 없으면 PDF 쪽('PDF 21–22쪽'). 표는 첫 '표 N'·'[표N]'
 */
export function shortLocator(locator) {
  const s = String(locator || "");
  const range = (a, b) => (b && b !== a ? `${a}–${b}쪽` : `${a}쪽`);
  const printed = s.replace(/PDF\s*\d+(?:\s*[–~-]\s*\d+)?\s*쪽/g, " ");
  let page = null, m;
  if ((m = /p\.\s*(\d+)(?:\s*[–~-]\s*(\d+))?/.exec(printed))) page = range(m[1], m[2]);
  else if ((m = /(\d+)(?:\s*[–~-]\s*(\d+))?\s*쪽/.exec(printed))) page = range(m[1], m[2]);
  else if ((m = /PDF\s*(\d+)(?:\s*[–~-]\s*(\d+))?\s*쪽/.exec(s))) page = range(m[1], m[2]);
  // 첫 '표 N'('표 035.001' 같은 과목 번호와 '별표 15과목'의 별표는 빼고. 뒤 보기 정규식은 옛 사파리가 못 읽어 쓰지 않는다)
  const tables = [...s.matchAll(/(.?)표\s*(\d{1,2})(?![\d.])/g)].filter((x) => x[1] !== "별");
  return [page, tables.length ? `표 ${tables[0][2]}` : null].filter(Boolean).join(" ");
}

/** 이수 규칙 시트의 글. 시트는 글만 보이니, 과목 목록이 따로 있고 글에 그 이름이 절반도 없으면 이름을 잇는다('타 학과 전공 인정 교과목 최대 12학점'처럼 목록만 있던 규칙) */
function ruleText(r) {
  const flat = (t) => String(t || "").replace(/\s/g, ""), text = String(r.text || "");
  const names = [...new Set([...(r.courses || []), ...((r.accept && r.accept.parts) || []).flatMap((p) => p.courses || [])].map((c) => c.name).filter(Boolean))];
  if (names.filter((n) => flat(text).includes(flat(n))).length * 2 >= names.length) return text;
  return `${text}. 과목: ${names.join(", ")}`;
}

/**
 * 요건 시트의 출처 줄(디자인 127판): [{text: '출처: 〈문서 이름〉 · 〈쪽·표〉', url, locator(짧은 위치, 없으면 ''), detail(조사 메모 그대로)}].
 * 쪽·표를 모르면 '출처: 〈문서 이름〉' 만. 같은 문서·같은 위치는 한 번
 */
export function sourceTexts(program, src = []) {
  const out = [], seen = new Set();
  for (const k of src || []) {
    const s = ((program && program.sources) || {})[k];
    if (!s) continue;
    const title = String(s.title).replace(/\s+—\s+/g, " ");
    const locator = shortLocator(s.locator);
    const text = `출처: ${title}${locator ? ` · ${locator}` : ""}`;
    if (seen.has(text)) continue;
    seen.add(text);
    out.push({ text, url: s.url || null, locator, detail: s.locator || null });
  }
  return out;
}

/** '학과 졸업요건' 링크: 과정마다 손으로 고른 학과 쪽(scripts/dept_pages.py, update253). 아직 요건이 없는 새 학과는 null */
export function deptLink(program) {
  return (program && program.page) || null;
}

function rowValue(row) {
  if (row.state === "met") return { kind: "met", text: "충족" };
  if (row.state === "remaining" && row.short) {
    const { unit, left, text } = row.short;
    return { kind: "left", unit, left, text: text || `${left}${unit} 남음` };
  }
  if (row.state === "remaining") {
    // 학점과 과목 수가 다 모자라면 과목 수로 채워지는 줄은 과목으로('미대 공통 전필 2과목(6학점)'에서 1과목 들으면 '1과목 남음', update129)
    const sh = leftOf(row.need, row.have, perCourse(row.missing));
    if (sh) return { kind: "left", unit: sh.unit, left: sh.left, text: `${sh.left}${sh.unit} 남음` };
  }
  return { kind: "check", text: "확인 필요" };
}

function rowSummary(row, value) {
  if (row.summaryText != null) return { summary: row.summaryText, strong: value.kind === "left" ? value.text : null };
  const { need, have } = row;
  if (value.kind === "left") {
    const [total, got] = value.unit === "학점" ? [need.credits, have.credits] : [need.count, have.count];
    return { summary: `${total}${value.unit} 중 ${got}${value.unit} · ${value.text}`, strong: value.text };
  }
  if (value.kind === "met") {
    if (need.credits != null) return { summary: `${need.credits}학점 중 ${have.credits}학점`, strong: null };
    if (need.count != null) return { summary: `${need.count}과목 중 ${have.count}과목`, strong: null };
  }
  return { summary: null, strong: null };
}

/** 들은 과목 줄의 메타: '3학점 · 2025년 1학기', 학기를 모르면(요건 시트에서 체크한 과목) '3학점 · 체크' */
function takenMeta(t) {
  const base = t.term ? `${t.credits}학점 · ${termName(t.term)}` : t.checked ? `${t.credits}학점 · 체크` : `${t.credits}학점`;
  return t.took ? `${base} · ${t.took}${josaRo(t.took)} 수강` : base; // 이름이 바뀐 과목으로 들었으면(update131. 11/17 사용자 '들음 말고 수강으로')
}

/** 안 들은 목록 과목의 메타: 학점, 지금 다른 이름으로 열리면 '지금은 …', 더 안 열리면 '마지막 개설 …'(update131, sameCourse.now·ended).
 *  지금 이름은 이 학생의 셈에서 두 번호가 정말 이어질 때만(과정의 alt_codes 로만 이어진 짝은 그 과정을 골랐을 때) */
function courseMeta(c, same) {
  const credits = c.credits != null ? `${c.credits}학점` : null;
  const n = same && same.now && same.now.get(c.code);
  if (n && same(n.code) === same(c.code)) return { meta: [credits, `지금은 ${n.name}`].filter(Boolean).join(" · "), now: n };
  const last = same && same.ended && same.ended.get(c.code);
  if (last) return { meta: [credits, `마지막 개설 ${termName(last)}`].filter(Boolean).join(" · "), ended: last };
  return { meta: credits };
}

/**
 * 센 값과 기준 {have, need, unit}(줄 앞 동그라미의 호 = have ÷ need, 시트 상태 칸 '12 / 18학점'. 프론트엔드 141판, update121).
 * 과목 목록 줄은 남은 단위(값 글과 같은 것), 아니면 학점 → 과목. 분야·갈래 줄은 그 셈이 정한 값(evaluateGroups·evaluatePaths).
 * 기준 수가 없는 줄, 과목 목록이 없는 확인 필요 줄(센 것이 늘 0), 학생이 '이 요건을 채웠어요'로 채운 줄(byChecks)은 null
 */
function rowProgress(row, value) {
  if (row.byChecks) return null;
  if (row.progress !== undefined) return row.progress;
  if (row.state === "check" && !(row.all || []).length) return null;
  const { need, have } = row;
  if (!need || !have) return null;
  const unit = value.kind === "left" && value.unit ? value.unit : need.credits != null ? "학점" : need.count != null ? "과목" : null;
  if (unit === "학점" && need.credits > 0) return { have: have.credits, need: need.credits, unit };
  if (unit === "과목" && need.count > 0) return { have: have.count, need: need.count, unit };
  return null;
}

/**
 * 요건 줄 하나 → 화면 값. {id, name, value: {kind: left|met|check, text}, aria, progress, byChecks?, notice?(요건이 아니라 새 학번의 규정이 아직 없다는 줄, scripts/next_entry.py), sheet: {title, meta, summary, strong,
 * courses: [{code, name, credits, taken, meta, took?, accepted?, now?, ended?}], groups, paths, because, link, sources, checked, detail}}.
 * took: 다른 이름의 같은 과목으로 들었으면 그 이름(메타 '… · 통계 인공지능 개론 및 실습으로 수강'), accepted: 인정 규칙으로 센 다른 학과 과목(update238), now: 안 들은 과목이 지금은 다른 이름으로 열리면 {code, name}
 * (메타 '3학점 · 지금은 …'), ended: 더 안 열리면 마지막 개설 학기(메타 '3학점 · 마지막 개설 2025년 1학기'). 지금 이름·안 열림은 opts.sameCourse 가 있을 때만(update131)
 * 남음·충족은 summary·courses·sources, 확인 필요는 because(sheetReason. 학생이 채웠다고 한 줄에도)·link(학과 졸업요건)·checked 를 쓴다.
 * groups: 분야 줄(extra.groups)의 분야마다 [{name, need, value, codes, teps?}](자료 분야와 같은 차례. teps 는 evaluateGroups. 트랙 줄이면 courses 도 있다: 과목마다 why, moved. evaluateTracks), paths: 갈래 줄(extra.paths)의 갈래마다 [{name, value, codes}](아니면 null)
 * progress: rowProgress. byChecks: 확인 필요 줄을 학생이 '이 요건을 채웠어요'로 체크해서 충족으로 본 줄(gradView rowChecks). sheet.cond: 그 체크 줄을 두는 줄(row.ask)
 */
export function rowView(row, { program, title = null, label = null, entryYear = null, sameCourse = null } = {}) {
  const value = rowValue(row);
  const { summary, strong } = row.byChecks ? { summary: null, strong: null } : rowSummary(row, value);
  const courses = (row.all || []).map((c) => {
    const t = (row.taken || []).find((x) => x.code === c.code);
    return t ? { code: c.code, name: c.name, credits: t.credits, taken: true, meta: takenMeta(t), ...(t.took ? { took: t.took } : {}), ...(t.accepted ? { accepted: true } : {}), ...(c.given ? { given: true } : {}), ...(c.give ? { give: c.give } : {}) }
      : { code: c.code, name: c.name, credits: c.credits, taken: false, ...courseMeta(c, sameCourse), ...(c.why ? { why: c.why } : {}), ...(c.give ? { give: c.give } : {}) };
  });
  const checked = program && program.checked_on ? `${monthDay(program.checked_on)} 기준` : null;
  return {
    id: row.id, name: row.name || rowName(row), value, aria: `${row.name || rowName(row)}, ${value.text}`, progress: rowProgress(row, value),
    ...(row.byChecks ? { byChecks: true } : {}), ...(row.notice ? { notice: true } : {}),
    sheet: { title: row.name || rowName(row), meta: [title || (program && program.program), label].filter(Boolean).join(" · "),
      summary, strong, courses, groups: row.groups || null, paths: row.paths || null,
      because: sheetReason(row, value, entryYear), ...(row.give ? { give: true } : {}), ...(row.ask ? { cond: true } : {}), ...(row.teps ? { teps: row.teps } : {}),
      link: deptLink(program), sources: sourceTexts(program, row.src), checked, detail: row.text || null },
  };
}

// ---------------------------------------------------------------- 교과인증과정(마이크로 디그리, update287)
//
// 정해진 과목을 9~13학점 수강하고 졸업하는 학기에 신청하면 졸업증명서에 적히는 과정. 자료는 certificates.json(scripts/certificates.py)이고 화면은 디자인 282판이다. 졸업 요건이 아니라서 요건 줄과 섞지 않는다.
// 규칙(이수 신청 안내 2026-12-07 붙임 1, 운영 가이드라인 2026-07-03):
//  - 한 사람이 max 개까지이고 한 과목은 한 과정에만 쓴다. 쓴 과목이 모두 자기 전공(다른 전공과 부전공도) 과목이면 신청할 수 없다
//  - 쓴 과목은 일반선택이어야 해서 전공이나 교양이던 과목은 교과구분을 바꾼다. overlap.from 학점 이상인 과정은 주전공, 복수전공, 연합전공과 overlap.credits 학점까지 겹치고(부전공, 연계전공과는 안 겹친다),
//    학부대학의 과정(ge)은 교양 과목과 모두 겹친다
// 고르면 그 자리에서 옮긴 것으로 계산하고 빼면 되돌린다. 옮겨서 더 모자라게 되어도 되는 것은 학점의 합(전공, 전공선택, 교양 학점)뿐이다. 다른 요건이 더 모자라게 되는 과목(겹치지 못한 전공필수, 영역을 채운 교양)은
// 옮기지 않고 그 과정에 쓰지 않는다. 그런 과목은 옮긴 셈을 실제로 해 보고 찾는다(clashIn)
// 다른 곳에서 수강해 직접 넣은 과목은 번호가 없어서 쓰지 않는다. 학생이 과정 시트에서 체크하면 쓴다

const certName = (s) => plainName(String(s || "").replace(/^\(공유\)/, "")); // 같은 과목의 이름인가 볼 때: 공유 과목의 '(공유)'와 띄어쓰기는 보지 않는다
/** 목록의 과목 c 를 그 학생에게 인정되는 번호들 ns(목록의 번호부터)가 열린 학기로 채운다(update289). offered: 열린 적이 있는 번호 → { name, credits, last? }(certificates.py with_terms)
 *  last: 마지막으로 열린 학기, 열린 적이 없으면 null, 지난 1년에 열렸으면 이 키가 없다. credits 는 지금 열리는 번호의 것.
 *  aka: 목록과 이름이 다른 과목의 이름들(ns 차례, 이제 안 열리는 것도. 이미 수강한 학생이 찾는다, update292). via: 그 가운데 지난 1년에 열린 것이 있으면 { names, own: 목록의 이름으로도 열리나 } */
function certOpened({ last, ...c }, ns, offered) {
  const seen = ns.filter((n) => offered[n]).map((n) => ({ ...offered[n], n })), fresh = seen.filter((x) => x.last === undefined), named = fresh.find((x) => x.n === c.code || certName(x.name) === certName(c.name));
  const apart = (xs) => xs.filter((x, i) => x.name && certName(x.name) !== certName(c.name) && xs.findIndex((y) => certName(y.name) === certName(x.name)) === i), others = apart(fresh), aka = apart(seen).map((x) => x.name);
  const [old] = fresh.length ? [] : seen.sort((a, b) => termOrder(b.last) - termOrder(a.last)), live = named || others[0], credits = live && live.n !== c.code ? live.credits ?? c.credits : c.credits ?? (old && old.credits);
  return { ...c, ...(credits != null ? { credits } : {}), ...(fresh.length ? {} : { last: old ? old.last : null }), ...(aka.length ? { aka } : {}), ...(others.length ? { via: { names: others.map((x) => x.name), own: Boolean(named) } } : {}) };
}

/** 과정 p 를 이 학번의 목록으로. list: 입학한 학기의 목록(공개되지 않았거나 그때 없던 과정이면 그 뒤의 첫 목록). 과목마다 keys(인정되는 번호들의 대표 번호), later(입학한 뒤 목록에 들어왔다), 인정되는 번호들로 본 last, credits, aka, via(certOpened).
 *  첨단융합학부의 트랙에는 via 가 없다: 그 이름은 학부의 종전 과목이라 이미 수강한 학생 말고는 쓸 수 없다(라이팅 12/31) */
function certFor(data, p, entryYear, sameCourse) {
  const from = Math.max(termOrder(p.first), termOrder(`${entryYear}-1`)), list = data.terms.find((t) => termOrder(t) >= from) || data.terms[data.terms.length - 1];
  const at = termOrder(list), till = (t) => t == null || at <= termOrder(t);
  return { p, list, groups: p.groups.map((g) => ({ ...g, courses: g.courses.filter((c) => till(c.until)).map(({ since, until, alt_until: ends = {}, alt_codes: alts = [], offered, ...c }) => {
    const more = alts.filter((a) => till(ends[a]));
    return { ...(offered ? certOpened(c, [c.code, ...more], offered) : c), ...(p.track ? { via: undefined } : {}), ...(more.length ? { alt_codes: more } : {}), later: since != null && termOrder(since) > at, keys: [...new Set([c.code, ...more].map(sameCourse))] };
  }) })) };
}

/** 줄이 학점의 합인가: 옮긴 과목 때문에 모자라게 되어도 된다. 전공필수만의 합과 교직의 합은 아니다 */
const certTotal = (d) => (d.sum ? d.sum.of === "ge" || (d.sum.of === "major" && (!d.sum.cls || d.sum.cls.includes("전선")))
  : ["major_elective", "double", "minor"].includes(d.type) && !d.extra && d.min_credits != null && d.min_count == null && !wholeRow(d));

/** 줄이 얼마나 모자란가(두 셈을 견주는 값): 충족 [0, 0], 확인 필요 [1, 기준까지 모자란 양. 기준을 모르면 센 것이 적을수록 크고, 졸업논문은 대신하는 과목이 하나라도 있으면 같다], 남음 [2, 남은 양과 분야마다 남은 양] */
function certShort(r, d) {
  const n = r.need || {}, h = r.have || {}, miss = (a, b) => (a == null ? 0 : Math.max(0, a - (b || 0))), many = (count, credits) => count * RM_SLOT + credits;
  if (r.state === "met") return [0, 0];
  if (r.state === "check") return [1, n.count == null && n.credits == null ? (d.type === "thesis" ? Number(!h.count) : -(h.count || 0)) : many(miss(n.count, h.count), miss(n.credits, h.credits))];
  const { count, credits } = lackOf(r), each = d.extra && d.extra.min_groups == null && d.extra.min_areas == null ? r.groups || [] : [];
  return [2, many(count, credits) + each.reduce((s, { value: v }) => s + (v.kind !== "left" ? 0 : v.unit === "학점" ? v.left : many(v.left, 0)), 0) + (r.foreignLeft ? r.foreignLeft.majorLeft : 0)];
}

/** 묶음의 조건에 모자란 것 [과목 수, 학점]. used: 그 묶음에서 쓴 과목 { n, credits, codes } */
function certLack(g, { n, credits, codes }) {
  const open = g.courses.filter((c) => !codes.has(c.code)).map((c) => Number(c.credits) || RM_SLOT).sort((a, b) => a - b), sum = (xs) => xs.reduce((s, x) => s + x, 0);
  if (g.each) { const must = g.courses.filter((c) => !c.later && !codes.has(c.code)); return [must.length, sum(must.map((c) => Number(c.credits) || RM_SLOT))]; }
  const k = Math.max(0, (g.min_count || 0) - n), cr = Math.max(0, (g.min_credits || 0) - credits);
  return [Math.max(k, Math.ceil(cr / (open[open.length - 1] || RM_SLOT))), Math.max(cr, sum(open.slice(0, k)))];
}

/** 과정 c 에 쓴 것 now({ sums, have, own })에 과목 ms([{ at: 몇째 묶음, x: 목록의 과목, credits, own: 내 전공 과목인가 }])를 더한 모습(update289).
 *  left: 모자란 학점, count: 묶음들에 모자란 과목 수, lacks: 묶음마다 [과목 수, 학점], own: 쓴 것이 모두 내 전공 과목인가(그러면 신청할 수 없다) */
function certAdd(c, now, ms) {
  const sums = now.sums.map((s) => ({ ...s, codes: new Set(s.codes) }));
  let { have, own } = now;
  for (const m of ms) {
    const g = c.groups[m.at], s = sums[m.at];
    if (s.n >= (g.max_count ?? Infinity) || s.credits + m.credits > (g.max_credits ?? Infinity)) continue;
    [s.n, s.credits, have, own] = [s.n + 1, s.credits + m.credits, have + m.credits, own && m.own];
    s.codes.add(m.x.code);
  }
  const lacks = c.groups.map((g, i) => certLack(g, sums[i])), sum = (k) => lacks.reduce((n, x) => n + x[k], 0);
  return { sums, have, own, lacks, count: sum(0), left: Math.max(0, c.credits - have, sum(1)) };
}
const certSize = (now) => now.left + now.count * RM_SLOT + Number(now.own); // 과정에 더 들을 양(certAdd 의 답으로). 0 이면 다 찼다
/** 과목 ms 를 다 들으면 과정이 차나 */
const certCan = (c, now, ms) => certSize(certAdd(c, now, [...ms].sort((a, b) => Number(a.own) - Number(b.own) || b.credits - a.credits))) === 0;

/**
 * 과정 하나에 쓸 과목을 고른다. cands: 수강한 지정 과목 [{ c, at: 묶음, key, hit: 기록, credits, claim: "major" | "ge" | "teaching" | null(일반선택), lap: 겹칠 수 있나, own: 자기 전공인가, letter: S/U 한도에 드나, must, hot }].
 * 과목마다 쓰지 않거나, 그대로 쓰거나(free), 겹치거나(also), 옮긴다(move). 고르는 차례: 남은 학점이 적은 것, 묶음의 남은 과목이 적은 것, 자기 전공 과목뿐이 아닌 것, 평점 조건을 채우는 것(모르는 것이 그다음),
 * 학점의 합이 덜 모자라게 되는 것, 전공필수를 덜 옮기는 것, 옮긴 학점이 적은 것, 쓴 학점이 많은 것
 * out: 다른 과정에 쓴 과목, before: 다른 과정이 옮기거나(전공의 자리를 기다리는 과목이면) 그대로 쓴 과목 [{ key, credits }], clashes: 함께 쓸 수 없는 과목 묶음들(옮기는 것과 전공의 자리를 기다리는 것),
 * totals: 학점의 합 줄들 [{ keys: 센 과목, over: 기준을 넘는 학점, fill: [{ got, next }](센 과목 got 을 옮기면 인정 한도에 걸렸거나 비슷한 과목이라 기다리던 next 가 그 자리에 들어온다) }]
 */
function certPick({ p, groups, cands }, { overlap, out = new Set(), before = [], clashes = [], totals = [] }) {
  const had = new Set(before.map((m) => m.key)), left = clashes.map((s) => s.filter((k) => !had.has(k))), alone = new Set(left.filter((s) => s.length === 1).map(([k]) => k)), pairs = left.filter((s) => s.length > 1);
  const capped = (g) => g.max_count != null || g.max_credits != null, sum = (xs) => xs.reduce((s, m) => s + m.credits, 0), first = (xs, ys) => xs.map((v, i) => v - ys[i]).find((v) => v) ?? 0;
  // 그대로 쓰는 과목, 겹칠 수 있는 과목, 옮겨야 하는 과목 차례로: 앞에서 다 차면 뒤의 과목은 옮겨 보지 않는다
  const list = cands.filter((m) => !out.has(m.key)).map((m) => ({ ...m, ways: !m.claim ? (alone.has(m.key) ? [] : ["free"]) : m.claim === "ge" && m.lap ? ["also"] : [...(m.lap ? ["also"] : []), ...(alone.has(m.key) ? [] : ["move"])] }))
    .filter((m) => m.ways.length).sort((x, y) => ["free", "also", "move"].indexOf(x.ways[0]) - ["free", "also", "move"].indexOf(y.ways[0]));
  // 줄마다: 이 과목들(gone)을 옮기고 busy 를 과정에 쓰면 모자라게 되는 학점, 다른 과정 때문에 이미 모자라게 된 것, 아직 옮겨도 모자라지 않는 가장 많은 학점
  const loss = (t, gone, busy) => Math.max(0, sum(gone.filter((m) => t.keys.has(m.key))) - Math.max(0, t.over) - t.fill.reduce((s, f) => s + Math.min(sum(gone.filter((m) => f.got.has(m.key))), sum(f.next.filter((m) => !busy.some((x) => x.key === m.key)))), 0));
  const was = totals.map((t) => loss(t, before, before)), spare = totals.map((t, i) => Math.max(0, t.over) + t.fill.reduce((s, f) => s + sum(f.next), 0) + was[i] - sum(before.filter((m) => t.keys.has(m.key))));
  const sums = groups.map(() => ({ n: 0, credits: 0, codes: new Set() })), used = [], moved = [];
  let laps = 0, letters = 0, best = null;
  const pass = (gpa) => !p.gpa || (gpa != null && (p.gpa.over ? gpa > p.gpa.min : gpa >= p.gpa.min));
  const state = (xs, tally) => { // 남은 것: [학점, 묶음의 과목 수, 자기 전공 과목뿐인가, 평점(0 채움, 1 모름, 2 모자람)]
    const have = sum(xs), lacks = groups.map((g, i) => certLack(g, tally[i])), count = lacks.reduce((s, [n]) => s + n, 0), need = Math.max(0, p.credits - have, lacks.reduce((s, [, n]) => s + n, 0));
    const gpa = p.gpa ? certGpa(xs) : null, onlyOwn = !need && !count && xs.every((m) => m.own);
    return { have, left: need, count, onlyOwn, gpa, ok: pass(gpa), cost: [need, count, onlyOwn ? 1 : 0, pass(gpa) ? 0 : gpa == null ? 1 : 2] };
  };
  // 옮긴 것의 값: 학점의 합이 모자라게 되는 양, 전공필수의 수, 학점, 다른 줄이 센 과목의 수. 더 옮기면 줄지 않는다
  const price = () => {
    const gone = [...before, ...moved], busy = [...before, ...used.filter((m) => m.how !== "also")];
    return [totals.reduce((s, t, i) => s + loss(t, gone, busy) - was[i], 0), moved.filter((m) => m.must).length, sum(moved), moved.filter((m) => m.hot).length];
  };
  // i 번째부터 남은 과목을 어떻게 나눠도 이보다 덜 남지는 않는다 → [값 넷, 옮기지 않고 쓸 수 있는 가장 많은 학점]
  const hope = (i) => {
    const rest = list.slice(i), tight = rest.filter((m) => m.ways.length === 1 && m.ways[0] === "also" && m.claim === "major"), slack = Math.max(0, sum(tight) - (overlap.credits - laps)); // 겹치기만 하는 과목은 한도까지
    const tally = groups.map((g, k) => { const xs = rest.filter((m) => m.at === k), s = sums[k]; return { n: Math.min(g.max_count ?? Infinity, s.n + xs.length), credits: Math.min(g.max_credits ?? Infinity, s.credits + sum(xs)), codes: new Set([...s.codes, ...xs.map((m) => m.c.code)]) }; });
    const have = Math.min(sum(used) + sum(rest) - slack, tally.reduce((s, x) => s + x.credits, 0)), lacks = groups.map((g, k) => certLack(g, tally[k])), count = lacks.reduce((s, [n]) => s + n, 0), need = Math.max(0, p.credits - have, lacks.reduce((s, [, n]) => s + n, 0));
    const laid = rest.filter((m) => m.ways[0] === "also" && m.claim === "major"), still = sum(used) + sum(rest.filter((m) => m.ways[0] !== "move" && !laid.includes(m))) + Math.min(overlap.credits - laps, sum(laid));
    return [[need, count, !need && !count && used.every((m) => m.own) && rest.every((m) => m.own) ? 1 : 0, p.gpa ? likely(rest) : 0], still];
  };
  // need 학점만 남기려면 옮기지 않고 쓸 수 있는 still 학점 말고도 이만큼은 더 옮겨야 한다. 그때의 값(price 의 아래 한도)
  const least = (i, paid, need, still) => {
    const more = Math.max(0, p.credits - need - still), rest = list.slice(i).filter((m) => m.ways.includes("move"));
    return !more ? paid : [Math.max(paid[0], totals.reduce((s, t, k) => s + Math.max(0, sum(moved.filter((m) => t.keys.has(m.key))) + Math.max(0, more - sum(rest.filter((m) => !t.keys.has(m.key)))) - spare[k]), 0)), paid[1], paid[2] + more, paid[3]];
  };
  const mark = (m) => ({ credits: m.credits, grade: m.hit.grade }), blank = (m) => m.hit.grade !== "S" && !graded(m.hit);
  const likely = (rest) => { // 평점의 가장 나은 값(0 채움, 1 모름, 2 모자람)
    if (used.some(blank)) return 1;
    const now = used.filter((m) => m.hit.grade !== "S").map(mark), more = rest.filter((m) => m.hit.grade !== "S" && !blank(m)).map(mark), top = (xs) => average(xs).gpa;
    let high = now.length ? top(now) : -1;
    for (const x of more.sort((x, y) => top([y]) - top([x]))) if (!now.length || top([x]) > high) { now.push(x); high = top(now); }
    return now.length && pass(high) ? 0 : !now.length || rest.some(blank) || used.every((m) => m.hit.grade === "S") ? 1 : 2;
  };
  const walk = (i) => {
    const paid = price();
    if (best) {
      const [low, still] = hope(i), d = first([...low, ...(low[0] === best.left ? least(i, paid, low[0], still) : paid)], best.cost);
      if (d > 0 || (d === 0 && still <= best.have)) return;
    }
    if (i === list.length) {
      const s = state(used, sums), cost = [...s.cost, ...paid, -s.have];
      if (!best || first(cost, best.cost) < 0) best = { ...s, used: used.slice(), cost, sums: sums.map((x) => ({ ...x, codes: new Set(x.codes) })) };
      return;
    }
    const m = list[i], g = groups[m.at], s = sums[m.at], room = (g.max_count == null || s.n < g.max_count) && (g.max_credits == null || s.credits + m.credits <= g.max_credits) && (!m.letter || letters + m.credits <= p.su.max);
    if (room) for (const how of m.ways) {
      const lap = how === "also" && m.claim === "major" ? m.credits : 0, letter = m.letter ? m.credits : 0, goes = how === "move" ? 1 : 0;
      if (laps + lap > overlap.credits) continue;
      if (goes) { const [need, count, own, gpa] = state(used, sums).cost; if (!need && !count && (!own || m.own) && !gpa) continue; } // 이미 다 찼다
      [laps, letters, s.n, s.credits] = [laps + lap, letters + letter, s.n + 1, s.credits + m.credits];
      s.codes.add(m.c.code);
      used.push({ ...m, how });
      if (goes) moved.push(m);
      if (how === "also" || !pairs.some((ks) => ks.every((k) => used.some((x) => x.key === k && x.how !== "also")))) walk(i + 1);
      if (goes) moved.pop();
      used.pop();
      s.codes.delete(m.c.code);
      [laps, letters, s.n, s.credits] = [laps - lap, letters - letter, s.n - 1, s.credits - m.credits];
    }
    if (!(room && !p.gpa && !m.letter && !capped(g) && !m.waits && m.ways.length === 1 && (m.ways[0] === "free" || (m.ways[0] === "also" && m.claim === "ge")))) walk(i + 1); // 그대로 쓸 수 있는 과목은 늘 쓴다
  };
  walk(0);
  return best;
}
/** 과정에 쓴 과목만의 평점. 성적을 모르는 과목이 있으면 null(S 는 평점에 넣지 않는다) */
function certGpa(used) {
  const list = used.filter((m) => m.hit.grade !== "S");
  return list.length && list.every((m) => graded(m.hit)) ? average(list.map((m) => ({ credits: m.credits, grade: m.hit.grade }))).gpa : null;
}

/**
 * 교과인증과정의 셈(gradView 의 certs). data: certificates.json(웹에 낸 것), chosen: 고른 과정의 id(고른 차례), today: 한국 날짜 "2027-01-05"(신청 기간을 보일지)
 * who: gradView 가 주는 것. entryYear 학번, seen 과정들(seenPick), titles 과정의 이름, inside 와 kept 는 졸업 학점에 넣은 과목과 넣지 않은 대학원 과목, judge 와 rowsFor 는 옮긴 과목을 넣은 셈
 * → { now: 고른 과정까지 넣은 셈(judge 의 답. 과정에 쓴 과목이 없으면 null), moved: 일반선택으로 옮긴 과목의 '학기|번호'들, view: bundles 를 받아 화면 값을 준다 }
 */
function certsOf({ data, chosen: asked = [], today = null }, { entryYear, seen, titles, inside, kept, base, judge, rowsFor, sameCourse }) {
  const make = (gone, before, by) => { const s = judge(gone, before, by); return { ...s, lines: rowsFor(s) }; };
  // 줄마다 견줄 값: 학점의 합이면 모자란 학점(left)과 기준을 넘는 학점(over)
  const measure = (lines) => lines.map(({ version, ownGe, rows }) => {
    const defs = new Map([...(version.requirements || []), ...ownGe].map((d) => [d.id, d]));
    return new Map(rows.filter((r) => !r.sameAs && !r.notice).map((r) => {
      const d = defs.get(r.id), total = certTotal(d), need = r.need && r.need.credits, have = r.have ? r.have.credits : 0;
      return [r.id, { r, d, total, short: total ? null : certShort(r, d), left: total && need != null ? r.leftAll ?? Math.max(0, need - have) : 0, over: need != null ? have - need : Infinity }];
    }));
  });
  const marks = new Map([["", measure(base.lines)]]), waiting = (x, i) => x.why === "limit" && wordOf(seen[i], x.key) !== false; // 학생이 뺀 과목은 자리가 나도 안 들어온다(update286)
  // 전공의 자리를 기다리는 과목: 인정 한도에 걸렸거나 비슷한 과목을 인정해서 세지 않았다. 센 과목을 옮기면 그 자리에 들어오는데, 과정에 일반선택으로 쓰면 들어오지 못한다
  const waits = new Set(base.major.flatMap((m, i) => [...m.twins, ...[...m.rules.values()].flatMap((r) => r.over.filter((x) => waiting(x, i)).map((x) => x.key))]).filter((k) => !base.claimed.has(k)));
  const at = (gone) => { // 이 과목들을 옮긴(기다리는 과목은 그대로 쓴) 셈의 견줄 값
    const some = new Map([...gone].filter(([k, from]) => from || waits.has(k))), id = [...some.values()].some(Boolean) ? [...some.keys()].sort().join("|") : "";
    if (!marks.has(id)) marks.set(id, measure(make(some, base.major).lines));
    return marks.get(id);
  };
  const first = marks.get(""), rowsOfBase = first.flatMap((m) => [...m.values()]);
  const hot = new Set(rowsOfBase.filter((x) => !x.total).flatMap((x) => (x.r.taken || []).map((m) => m.key))); // 합이 아닌 줄이 센 과목: 옮기면 그 줄이 더 모자라게 될 수 있다
  const must = new Set(rowsOfBase.filter((x) => x.d.type === "major_required" || wholeRow(x.d)).flatMap((x) => (x.r.taken || []).map((m) => m.key)));
  const totals = first.flatMap((rows, i) => [...rows.values()].filter((x) => x.total && Number.isFinite(x.over)).map((x) => {
    const keys = new Set((x.r.taken || []).map((m) => m.key)), { rules, twins } = base.major[i], fill = [...rules.values()].map((r) => [r.taken.filter((m) => !m.word).map((m) => m.key), r.over.filter((m) => waiting(m, i))]); // 학생이 넣은 과목(word)은 한도를 쓰지 않아서 옮겨도 자리가 안 난다
    for (const s of twins.size ? similarSets(seen[i].version, seen[i].role, sameCourse) : []) fill.push([s.keys, inside.filter((c) => twins.has(c.key) && s.keys.includes(c.key)).map((c) => ({ key: c.key, credits: Number(c.earned) || 0 }))]);
    return { keys, over: x.over, fill: fill.map(([ks, next]) => ({ got: new Set(ks.filter((k) => keys.has(k))), next })).filter((f) => f.got.size && f.next.length) };
  }));
  // 첨단융합학부의 교과인증과정 트랙은 이미 한 과정이다: 가장 가까운 트랙이 쓰는 과목은 다른 과정에 쓰지 않고, 한 과정만 더 고른다
  const track = seen.map((p) => trackRow(p.version, p.role)).find(Boolean) || null, busy = new Map();
  if (track) for (const x of tracksNow(track, base.courses, base.claimed, sameCourse).tied) for (const m of x.taken) busy.set(m.key, x.g.name);
  const most = Math.max(1, data.max - (track ? 1 : 0)), shown = data.programs.filter((p) => !(track && p.track));

  const put = new Set(base.courses.filter((c) => c.gave).map((c) => c.key)); // 전공에 넣은 교양과 교직 과목(update286)
  const pool = new Map(inside.filter((c) => !c.failed && !c.manual).map((c) => [c.key, c])), graduates = new Map(kept.filter((c) => !c.failed).map((c) => [c.key, c.skip]));
  const mine = (c) => seen.some((p) => ownCourse(c, p.program, p.version, sameCourse, p.role)), holders = (k) => seen.filter((_, i) => base.major[i].own.has(k) || base.major[i].accepted.has(k));
  const progs = new Map(shown.map((p) => {
    const x = certFor(data, p, entryYear, sameCourse), taken = new Set(), cands = [], marked = new Map(); // marked: 지정 과목의 번호 → 이 과정에 쓸 수 없는 까닭
    x.groups.forEach((g, i) => g.courses.forEach((c) => {
      const key = c.keys.find((k) => pool.has(k) && !taken.has(k));
      if (key == null) { const grad = c.keys.map((k) => graduates.get(k)).find(Boolean); if (grad) marked.set(c.code, { why: grad }); return; }
      taken.add(key);
      const hit = pool.get(key), credits = Number(hit.earned) || (hit.checked ? Number(c.credits) || RM_SLOT : 0), but = p.su && p.su.but && [hit.code, ...c.keys, c.code].map((k) => p.su.but[k]).find(Boolean);
      const letter = Boolean(p.su) && hit.grade === "S" && !(but && termOrder(hit.term) >= termOrder(but));
      if (busy.has(key)) { marked.set(c.code, { why: "cert", by: busy.get(key) }); return; }
      if (!credits || (letter && !p.su.max)) { marked.set(c.code, { why: "letter" }); return; }
      const claim = hit.cls === "교직" && !put.has(key) ? "teaching" : base.claimed.get(key) || null;
      cands.push({ c, at: i, key, hit, credits, claim, letter, own: mine(hit), must: must.has(key), hot: hot.has(key), waits: waits.has(key), later: c.later,
        lap: claim === "ge" ? Boolean(p.ge) : claim === "major" && p.credits >= data.overlap.from && credits <= data.overlap.credits && !holders(key).some(sharesNone) });
    }));
    const lock = x.groups.find((g, i) => { // 다른 전공의 학생만 수강할 수 있는 묶음(update289, 디자인 290판). 이미 채웠으면 막지 않는다
      const ms = cands.filter((m) => m.at === i);
      return g.only && !seen.some((s) => g.only.programs.includes(s.program.id)) && certLack(g, { n: ms.length, credits: ms.reduce((n, m) => n + m.credits, 0), codes: new Set(ms.map((m) => m.c.code)) })[0] > 0;
    });
    return [p.id, { ...x, cands, marked, barred: lock ? lock.only : null }];
  }));
  const chosen = [...new Set(asked)].filter((id) => progs.has(id)).slice(0, most);

  const clashes = []; // 함께 옮기면(기다리는 과목은 그대로 쓰면) 다른 요건이 더 모자라게 되는 과목들
  const worse = (gone) => at(gone).some((rows, i) => [...rows].some(([id, { total, short: b }]) => { const a = (first[i].get(id) || {}).short; return !total && a && (b[0] - a[0] || b[1] - a[1]) > 0; }));
  const clashIn = (gone) => {
    let set = new Map([...gone].filter(([k, from]) => from || waits.has(k)));
    if (![...set.keys()].some((k) => hot.has(k)) || !worse(set)) return null; // 줄이 센 과목을 하나도 안 옮기면 그대로다
    for (const k of [...set.keys()]) {
      const less = new Map([...set].filter(([x]) => x !== k));
      if (less.size && worse(less)) set = less;
    }
    return [...set.keys()];
  };
  const goneOf = (sols) => new Map(sols.flatMap((s) => s.used.map((m) => [m.key, m.how === "move" ? m.claim : null])));
  const pick = (x, sols = [], out = []) => certPick(x, { overlap: data.overlap, clashes, totals, out: new Set([...out, ...sols.flatMap((s) => s.used.map((m) => m.key))]), before: sols.flatMap((s) => s.used.filter((m) => m.how === "move" || m.waits)) });
  /** 과정들에 과목을 나눈다. 두 과정에 다 있는 과목은 두 과정이 다 차는 쪽, 남은 학점이 적은 쪽, 먼저 고른 과정에 */
  const split = ([x, y]) => {
    if (!y) return [pick(x)];
    const both = x.cands.filter((m) => y.cands.some((n) => n.key === m.key)).map((m) => m.key).slice(0, 8);
    const tried = [], open = (s) => (s.left || s.count || s.onlyOwn || !s.ok ? 1 : 0);
    let best = null;
    for (let bits = 0; bits < 1 << both.length; bits++) { // bits: x 에 쓰지 않을 과목들
      const kept = both.filter((_, i) => bits & (1 << i));
      if (tried.some((t) => (t.bits & bits) === t.bits && !t.a.used.some((m) => kept.includes(m.key)))) continue; // 앞에서 고른 것이 이 과목들을 안 썼으니 답이 같다
      const a = pick(x, [], kept), b = pick(y, [a]);
      tried.push({ bits, a });
      const cost = [open(a) + open(b), a.left + b.left, ...a.cost, ...b.cost];
      if (!best || (cost.map((v, i) => v - best.cost[i]).find((v) => v) ?? 0) < 0) best = { cost, sols: [a, b] };
    }
    return best.sols;
  };
  const solved = new Map();
  const solve = (ids) => {
    const id = ids.join("|");
    while (!solved.has(id)) {
      const xs = ids.map((k) => progs.get(k)), front = xs.length > 2 ? solve(ids.slice(0, -1)).sols : null;
      const sols = front ? [...front, pick(xs[xs.length - 1], front)] : ids.length ? split(xs) : [], gone = goneOf(sols), bad = clashIn(gone);
      if (bad) clashes.push(bad); else solved.set(id, { ids, sols, gone });
    }
    return solved.get(id);
  };
  const done = solve(chosen), into = new Map(done.sols.flatMap((s, i) => s.used.map((m) => [m.key, progs.get(done.ids[i]).p.name]))); // into: 쓴 과목 → 그 과정의 이름(트랙 시트의 까닭)
  const now = done.gone.size ? judge(done.gone, base.major, into) : null, moved = new Set(inside.filter((c) => done.gone.get(c.key)).map((c) => `${c.term}|${c.code}`));
  /** 먼저 수강할 조건을 수강한 과목으로 채웠나: 정해진 과목 codes 가운데 count 과목, 또는 묶음 group 과 학과 depts 의 과목으로 credits 학점 */
  const prepared = ({ count, codes, credits, group, depts }, groups) => {
    if (count != null) return new Set(codes.map(sameCourse).filter((k) => pool.has(k))).size >= count;
    const keys = new Set(groups[group].courses.flatMap((c) => c.keys));
    return [...pool.values()].filter((c) => keys.has(c.key) || depts.includes(c.dept)).reduce((n, c) => n + (Number(c.earned) || (c.checked ? RM_SLOT : 0)), 0) >= credits;
  };
  /** 로드맵이 과목을 더 넣을 과정들(planRoadmap 의 certs, update289): 고른 과정 가운데 학점이나 과목이 모자란 것. have 와 sums 는 지금까지 쓴 것, laps 는 전공과 더 겹칠 수 있는 학점, own 은 지금까지 쓴 과목이 모두 자기 전공인가(하나도 없어도 참), took 은 이미 수강한 지정 과목(쓰지 않은 것도), busy 는 전공이나 교양, 교직, 다른 과정이 쓴 지정 과목,
   *  barred 는 전공 때문에 다 채울 수 없는 과정이면 그 까닭(글). 묶음의 prior(먼저 수강할 조건)는 수강한 과목으로 이미 채웠으면 없다 */
  const road = () => chosen.flatMap((id, i) => {
    const { p, groups, cands, marked, barred } = progs.get(id), s = done.sols[i], lapped = s.used.filter((m) => m.how === "also" && m.claim === "major").reduce((n, m) => n + m.credits, 0);
    return s.left || s.count || s.onlyOwn ? [{ id, name: p.name, credits: p.credits, ge: Boolean(p.ge), barred: barred && barred.text, groups: groups.map((g) => (g.prior && prepared(g.prior, groups) ? { ...g, prior: null } : g)), have: s.have, sums: s.sums, laps: p.credits >= data.overlap.from ? data.overlap.credits - lapped : 0, own: s.used.every((m) => m.own), took: new Set([...cands.map((m) => m.c.code), ...marked.keys()]),
      busy: new Set([...cands.filter((m) => m.claim || into.has(m.key)).map((m) => m.c.code), ...[...marked].filter(([, m]) => m.why === "cert").map(([code]) => code)]) }] : [];
  });
  const withOne = (id) => { const s = solve(chosen.includes(id) ? chosen : [...chosen, id]), i = s.ids.indexOf(id); return { sol: s.sols[i], others: s.sols.map((o, j) => ({ o, id: s.ids[j] })).filter((_, j) => j !== i), gone: s.gone }; };

  /** 입학한 뒤 목록에 들어온 과목을 빼면 다 차지 않는가 */
  const unsure = (x, sol, others) => sol.used.some((m) => m.later) && (() => { const s = pick(x, others.map(({ o }) => o), x.cands.filter((m) => m.later).map((m) => m.key)); return s.left > 0 || s.count > 0 || s.onlyOwn; })();
  const valueOf = (x, sol, others) => {
    const { p } = x, short = (left, unit) => ({ kind: "left", unit, left, text: `${left}${unit} 남음` });
    if (sol.have < p.credits) return short(sol.left, "학점");
    if (sol.count || sol.onlyOwn) return short(Math.max(1, sol.count), "과목");
    if (p.gpa && sol.gpa != null && !sol.ok) return { kind: "left", text: `평점 ${p.gpa.min.toFixed(1)} ${p.gpa.over ? "이하" : "미만"}` };
    return (p.gpa && sol.gpa == null) || p.unknown || unsure(x, sol, others) ? { kind: "check", text: "확인 필요" } : { kind: "met", text: "충족" };
  };
  const recently = (t) => t === undefined || (t !== null && Number(t.slice(0, 4)) >= ((data.recent || {})[t.slice(5)] ?? Infinity)); // 지난 3년에 열렸나(recent: 학기마다 그 첫 해). 로드맵이 남은 학기에 열릴 것으로 보는 기간과 같다(offeredIn)
  /** 지난 3년에 열린 과목과 수강한 과목만으로는 다 채울 수 없는가. 그런 과정은 로드맵도 넣지 못한다(디자인 290판) */
  const shut = (x) => {
    const can = x.groups.map((g) => { const l = g.courses.filter((c) => recently(c.last) || x.cands.some((m) => m.c === c)), xs = l.map((c) => Number(c.credits) || RM_SLOT).sort((a, b) => b - a).slice(0, g.max_count ?? l.length);
      return { n: l.length, codes: new Set(l.map((c) => c.code)), credits: Math.min(g.max_credits ?? Infinity, xs.reduce((s, n) => s + n, 0)) }; });
    return can.reduce((s, c) => s + c.credits, 0) < x.p.credits || x.groups.some((g, i) => certLack(g, can[i]).some((n) => n > 0));
  };
  const day = (iso, n = 0) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const open = Boolean(today) && data.apply && day(data.apply.from, -30) <= today && today <= data.apply.to ? { from: data.apply.from, to: data.apply.to } : null; // 신청이 시작하기 30일 전부터 끝나는 날까지

  const rowOf = (id) => {
    const x = progs.get(id), { p } = x, { sol, others, gone } = withOne(id), value = valueOf(x, sol, others), used = new Map(sol.used.map((m) => [m.c.code, m]));
    const elsewhere = new Map(others.flatMap(({ o, id: other }) => o.used.map((m) => [m.key, progs.get(other).p.name]))), cand = new Map(x.cands.map((m) => [m.c.code, m]));
    const mark = (g, c) => { // 쓴 과목은 also(겹쳐서 인정)나 moved(일반선택으로 옮김), 수강했지만 쓰지 않은 과목은 why
      const u = used.get(c.code), m = cand.get(c.code);
      if (u) return u.how === "also" ? { also: u.claim } : u.how === "move" ? { moved: u.claim } : {};
      if (!m) return x.marked.get(c.code) || {};
      if (elsewhere.has(m.key)) return { why: "cert", by: elsewhere.get(m.key) };
      const s = sol.sums[m.at], full = (g.max_count != null && s.n >= g.max_count) || (g.max_credits != null && s.credits + m.credits > g.max_credits);
      return { why: full ? "limit" : m.letter ? "letter" : m.claim || (m.waits && at(gone).some((rows) => [...rows.values()].some((y) => (y.r.taken || []).some((z) => z.key === m.key))) ? "major" : "gpa") }; // 기다리던 과목이 전공에 들어왔다
    };
    const rank = (c) => (used.has(c.code) ? 0 : cand.has(c.code) || x.marked.has(c.code) ? 1 : 2);
    const groups = x.groups.map((g, i) => {
      const [n, cr] = certLack(g, sol.sums[i]), has = g.each || g.min_count != null || g.min_credits != null, unit = g.min_credits != null && g.min_count == null ? "학점" : "과목", less = unit === "학점" ? cr : n;
      return { name: g.name || null, need: g.need || null, value: !g.name ? null : !has ? { kind: "count", text: `${sol.sums[i].n}과목` } : n ? { kind: "left", unit, left: less, text: `${less}${unit} 남음` } : { kind: "met", text: "충족" },
        codes: g.courses.filter((c) => used.has(c.code)).map((c) => c.code), courses: g.courses.slice().sort((a, b) => rank(a) - rank(b)).map(({ keys, later, ...c }) => ({ ...c, credits: c.credits ?? null, ...mark(g, c) })) };
    });
    const moved = sol.used.filter((m) => m.how === "move"), left = value.kind === "left", late = left || unsure(x, sol, others) ? x.groups.flatMap((g) => g.courses).filter((c) => c.later) : [];
    const { have } = sol, summary = left && value.unit ? `${p.credits}학점 중 ${have}학점 · ${value.text}` : `${p.credits}학점 중 ${have}학점`;
    return { id, name: p.name, value, aria: `${p.name}, ${value.text}`, progress: { have, need: p.credits, unit: "학점" },
      sheet: { title: p.name, meta: p.host, summary, strong: left ? value.text : null, groups, paths: null, courses: [], because: null, link: null, list: x.list,
        ...(p.gpa ? { gpa: { min: p.gpa.min, over: Boolean(p.gpa.over), value: sol.gpa } } : {}), mineOnly: sol.onlyOwn, shut: left && shut(x), barred: left && x.barred ? x.barred.text : null, notes: (p.notes || []).filter((_, i) => !(left && x.barred && x.barred.note === i)), later: late.map((c) => c.name), elsewhere: Boolean(p.partners),
        move: { names: moved.map((m) => m.hit.name || m.c.name), ge: moved.some((m) => m.claim === "ge") }, lack: chosen.includes(id) ? [] : [...lackAt(gone), ...lentBy(others)], ...(open && !left ? { apply: open } : {}),
        sources: sourceTexts({ sources: { list: data.lists[x.list], rules: data.rules, page: p.page } }, ["list", "rules", "page"]), checked: `${monthDay(data.checked_on)} 기준`, detail: null } };
  };
  /** 고르면 더 모자라게 되는 학점의 합. 과정마다 가장 큰 것 하나와 교양 하나: 같은 과목이 전공 학점과 전공선택에서 함께 빠진다 */
  const lackAt = (gone) => {
    const was = at(done.gone), out = [];
    at(gone).forEach((rows, i) => {
      const grown = [...rows].map(([id, { r, d, total, left }]) => ({ name: r.name, credits: total ? left - ((was[i].get(id) || {}).left || 0) : 0, ge: d.type === "ge", part: d.sum && d.sum.cls ? 1 : 0, title: titles[i] })).filter((x) => x.credits > 0).sort((a, b) => b.credits - a.credits || a.part - b.part);
      for (const ge of [false, true]) { const x = grown.find((y) => y.ge === ge); if (x) out.push({ name: x.name, credits: x.credits, title: x.title }); }
    });
    return out;
  };
  /** 고르면 먼저 고른 과정이 더 모자라게 되는 학점: 두 과정에 다 있는 과목을 이 과정에 쓴다(split) */
  const lentBy = (others) => others.map(({ o, id }) => ({ name: progs.get(id).p.name, credits: o.left - done.sols[done.ids.indexOf(id)].left, title: null })).filter((l) => l.credits > 0);
  const list = () => shown.map((p) => {
    const x = progs.get(p.id), any = x.cands.length > 0, one = any ? withOne(p.id) : null, have = any ? one.sol.have : 0;
    return { id: p.id, name: p.name, host: p.host, need: p.credits, have, took: any ? one.sol.used.map((m) => m.hit.name || m.c.name) : [], value: any ? valueOf(x, one.sol, one.others) : { kind: "left", unit: "학점", left: p.credits, text: `${p.credits}학점 남음` },
      names: x.groups.flatMap((g) => g.courses.map((c) => c.name)), aka: x.groups.flatMap((g) => g.courses.flatMap((c) => (c.aka || []).map((name) => ({ name, as: c.name })))) };
  });
  // 고르지 않아도 알려 줄 과정: 이미 찼거나 3학점만 더 수강하면 되는 것. 고르면 전공이나 교양, 먼저 고른 과정에서 모자라게 되는 학점까지 더한다
  const near = () => (chosen.length >= most ? [] : shown.filter((p) => !chosen.includes(p.id) && !p.unknown && progs.get(p.id).cands.reduce((s, m) => s + m.credits, 0) >= p.credits - RM_SLOT)).flatMap((p) => {
    const x = progs.get(p.id), { sol, others, gone } = withOne(p.id), value = valueOf(x, sol, others), known = !p.gpa || sol.gpa == null || sol.ok;
    if (sol.left > RM_SLOT || sol.onlyOwn || !known || (value.kind === "left" && (x.barred || shut(x)))) return [];
    const lost = [...lackAt(gone), ...lentBy(others)].reduce((s, l) => s + l.credits, 0), left = sol.left + lost;
    return left > RM_SLOT ? [] : [{ id: p.id, name: p.name, left, value: lost ? { kind: "left", unit: "학점", left, text: `${left}학점 남음` } : value }];
  }).sort((a, b) => a.left - b.left || Number(a.value.kind === "check") - Number(b.value.kind === "check")).slice(0, 2);

  const view = (bundles) => { // rows, near, apply 는 읽을 때 셈한다: 추천과 로드맵은 plan 만 쓴다
    const once = (f) => { let v; return () => (v === undefined ? (v = f()) : v); }, rows = once(() => chosen.map(rowOf)), close = once(near), more = once(road);
    const soon = once(() => {
      const all = open ? bundles.flatMap((b) => b.rows) : [], full = open && (rows().some((r) => r.value.kind !== "left") || (track && all.some((r) => r.id === track.id && r.value.kind === "met")));
      return full && !all.some((r) => r.value.kind === "left") ? open : null;
    });
    return { get rows() { return rows(); }, most, get near() { return close(); }, hosts: data.hosts, get apply() { return soon(); }, list, open: (id) => (progs.has(id) ? rowOf(id) : null), moved, get road() { return more(); } };
  };
  return { now, moved, view };
}

/**
 * 요건 보기 전체(디자인 124판 '졸업 요건 탭').
 * picks: [{program, version, role, title?, entryYear?, selectionTerm?, newer?, own?, geOnly?}](첫째가 주전공. version 은 화면이 고른 판, 없으면 pickVersionFor.
 *   own 은 학번으로 고른 자기 판: 더 새 판을 고른 주전공의 교양 줄은 own 에서(update128). geOnly 는 전공을 아직 안 정함: 공통 묶음만)
 * records: 들은 과목 기록(tidyRecords 꼴. 요건 시트에서 체크한 과목은 checked: true, 교양 줄 과목이면 이수 구분을 교양으로 본다),
 * grades: gpa(records, {isMajor}) 결과(성적을 안 넣었으면 null), common: common.json,
 * gpaChecks: {all, major}(시트에서 켠 '전체·전공 평점 2.0 이상'. 성적을 다 넣지 않았을 때 둘 다 켜면 졸업 평점 충족, byChecks)
 * rowChecks: {'묶음 id|요건 id': true}(시트의 '이 요건을 채웠어요', 141판 ⑥. 공통 묶음은 'common|…'). 확인 필요인 줄만 충족으로 보고 byChecks(update249 부터 과목 목록이 있어도).
 *   남음·충족인 줄, 졸업 학점·졸업 평점 줄은 그대로
 * teps: 입학 때 TEPS 구간(tepsBand(점수, 시험, 학번) 결과 0~4, 모르면 null. update148). 자료의 teps_max·teps_min 이 있는 조건부 영어 분야를 풀고,
 *   영어 분야(english)는 그 구간에서 들을 수 있는 단계 위 과목만 센다(update162). 푼 줄의 시트에 teps({band, english, basic, path}).
 *   점수와 상관없이 그런 분야의 sheet.groups[i].teps 가 'ask'|'on'|'off'라 시트가 TEPS 칸을 그 분야 밑에 둔다(update151. 자료의 TEPS 조건은 모두 분야 조건),
 *   영어 분야는 sheet.groups[i].english
 * currentTerm: 지금 학기(update244). 여러 학기 수강하는 과목에서 체크한 학기와 시간표의 학기를 가른다(tidyRecords)
 * grade, gradeYear: 학생이 고른 학년과 그해(update274). 1, 2학년 때 수강한 대학원 과목을 가른다(earlyTerm). 모르면 학번으로만 본다
 * twice: 시간표에도 있어서 빠진 직접 넣은 과목을 지울 때 given 에 함께 적을 것(twiceWords).
 * given: 학생이 전공에 넣고 뺀 과목 {'과정 id|학기|과목 번호': true | false}(update286). 과정 묶음의 given(handPicks)이 '학과에서 인정받은 과목'이고 그 목록을 두는 줄은 sheet.give 가 참이다.
 *   누르는 줄에는 give {on, mine?, set} 이 있다: 그 목록, 인정 묶음(plan[].accepted 의 taken 과 over), 시트의 과목 가운데 제 학과 과목인데 앱이 뺀 것과 학생이 넣은 것. 누르면 set 을 given 에 옮긴다(null 은 그 열쇠를 지운다).
 *   over 의 줄에 why 가 없으면 학생이 뺀 것이다. sheet.courses[] 의 given 은 그 목록에도 있는 과목이라 시트가 한 번만 그린다
 * certs: { data: certificates.json, chosen: [고른 교과인증과정의 id], today: 한국 날짜 "2027-01-05" }(update287). 고른 과정에 쓰느라 일반선택으로 옮긴 과목까지 넣어 센다. 그러면 전공 평점의 과목도 달라져서
 *   grades 에 함수를 줄 수 있다: 옮긴 과목(certs.moved, majorTests 의 moved)을 받아 gpa(…) 결과를 돌려주는 것. 그 결과는 답의 grades 로 나온다
 * → {total(졸업 학점으로 인정되는 학점), bundles: [{kind: "common"|"program", id, title, label, choices, rows: [rowView]}], missing: [자료가 없는 과정 id], credits: creditSummary,
 *    plan: [{program, version, role, rows, accepted}](로드맵 planRoadmap 의 picks. 시트와 같은 셈: 체크한 교양 과목, 자기 판 교양 줄, '이 요건을 채웠어요', 졸업 평점 같은 줄.
 *    update172. version 의 과목 목록에서 비슷한 과목을 인정해서 뺀 과목에는 why "twin" 이 붙는다: 시트가 까닭을 보인다, update267), taken: 센 과목 번호(planRoadmap 의 taken), ineligible: 수강부적격 영어 과목 [{code, name, credits, term, why}](줄마다의 것을 모은 것. 수강한 과목 보기의 표시),
 *    fixed: Map(과목이나 칸의 대표 번호 → 시간표나 직접 넣은 과목으로 학점을 받은 기록). 시트에서 체크로 바꿀 수 없는 과목이다(update244).
 *    합친 과목을 이론과 실험으로 인정한 줄이 있으면 그 이론과 실험의 번호로도 나온다(기록의 번호와 이름은 합친 과목의 것이고 학점은 나눈 것이다, update254),
 *    ticked: 직접 체크한 과목 가운데 계산한 것 [{code: 체크한 번호, name, credits}](시간표에도 있는 과목과 시간표의 학기로 바뀐 칸은 없다. 화면의 '체크한 과목', update248),
 *    elapsed: 입학한 뒤 지난 정규 학기 수(semesterLines 와 tickSemesters 가 쓴다, update248),
 *    ge: 공통 묶음의 시트가 그릴 주전공 판(own 이나 version). 전공에 넣은 교양 과목에 why "major" 가 붙는다(update286). 과정에 쓰느라 옮긴 교양 과목에는 "general"(update287),
 *    certs: 교과인증과정(자료를 안 줬거나 학과를 모르면 null, update287) { rows: 고른 과정의 줄(rowView 의 꼴, 고른 차례), most: 고를 수 있는 수, near: 고르지 않았지만 거의 채운 과정 [{ id, name, left, value }](둘까지),
 *      hosts: 주관하는 곳(차례대로), apply: { from, to }(신청 기간을 제목 옆에 보일 때만. 아니면 null), list(): 과정 모두 [{ id, name, host, need, have, took: [쓴 과목 이름], value, names: 목록의 과목 이름들, aka: 인정되는 다른 과목 [{ name, as: 목록의 어느 과목으로 인정되나 }](찾을 때만 쓴다, update292) }], open(id): 과정 하나의 줄(고른 것으로 보고 센 것),
 *      moved: 일반선택으로 옮긴 과목의 '학기|번호'들, road: 고른 과정 가운데 더 수강할 것이 남은 것(planRoadmap 과 suggestCourses 의 certs, update289) }. 줄의 sheet 에는 groups [{ name, need, value, codes, courses }](이름이 없으면 묶음이 하나뿐이다)와 list(어느 학기의 목록인지), gpa?: { min, over(초과면 true), value(모르면 null) },
 *      mineOnly(학점은 찼는데 모두 자기 전공 과목), shut(지난 3년에 열린 과목만으로는 다 채울 수 없음), barred(다른 전공의 학생만 수강할 수 있는 과목 때문에 다 채울 수 없으면 그 글), notes, later(입학한 뒤 목록에 들어온 과목. 그것 없이 다 찼으면 빈 배열), elsewhere(다른 대학 과목도 인정),
 *      move: { names, ge }, lack: [{ name, credits, title }](고르면 더 모자라게 되는 학점의 합. 먼저 고른 과정에서 과목을 가져오면 그 과정도 나오고 title 은 null), apply?. 과목에는 also("major" | "ge", 겹쳐서 인정)나 moved(옮기기 전에 있던 곳 "major" | "ge" | "teaching"), 수강했지만 쓰지 않은 과목에는
 *      why("major" | "ge" | "teaching", "cert" 다른 과정에 씀(by 그 과정의 이름), "limit" 묶음의 한도, "letter" S/U, "gpa" 평점 조건, "choice"와 "early" 졸업 학점에 넣지 않은 대학원 과목), 지난 1년에 안 열린 과목에는 last(마지막 개설 학기나 null), 지난 1년에 다른 이름으로도 열린 과목에는 via(certOpened)}.
 * 공통: 졸업 학점 · 졸업 평점 · 주전공 판의 교양 줄. 주전공 묶음에는 교양 줄을 다시 넣지 않는다. 다른 과정의 줄은 그 학생에게 걸리는 것만 센다(fitPicks, update263).
 * 주전공이 졸업 학점으로도 인정하지 않는 과목을 수강했으면 졸업 학점 줄의 sheet.uncounted 에 [{code, name, credits, term, meta, rule: 규칙이 적힌 줄 id}](update242). 1, 2학년 때 수강한 대학원 과목도 여기에 나온다(rule 은 null, update274).
 * 학생이 졸업 학점에 넣지 않은 대학원 과목은 sheet.excluded 에 같은 꼴로. 그런 과목이 요건 줄의 목록에 있으면 plan 의 version 에서 why "early" 나 "choice" 가 붙는다(twin 과 같은 자리)
 */
export function gradView({ picks = [], records = [], grades = null, common = null, sameCourse = (c) => c, gpaChecks = null, rowChecks = null, areas = null, lectureLang = null,
  teps = null, currentTerm = null, grade = null, gradeYear = null, given = null, certs = null } = {}) {
  const geCodes = new Set(picks.flatMap((p) => [...requirementCodes(p.version || pickVersionFor(p.program, { entryYear: p.entryYear }).version, true),
    ...requirementCodes(p.own || null, true)]));
  // 교양 줄에 적힌 전공 과목(사범대의 논술, 건축학과의 건축디자인이론 2)은 교양이 아니다: 교양 번호인지는 영역 표의 앞자리로 안다(update190)
  const pre = Object.keys((areas && areas.areas) || {});
  if (pre.length) for (const c of [...geCodes]) if (!pre.some((p) => c.startsWith(p))) geCodes.delete(c);
  for (const a of Object.values((areas && areas.areas) || {})) for (const c of a.courses || []) geCodes.add(c.code); // 영역 목록에서 체크한 교양 과목(update128)
  const geKeys = new Set([...geCodes].map(sameCourse));
  const ready = fitPicks(picks.map((p) => ({ ...p, own: perSemester(p.own || null), version: perSemester(p.version || pickVersionFor(p.program, {
    entryYear: p.entryYear, selectionYear: p.selectionTerm ? Number(String(p.selectionTerm).slice(0, 4)) : null }).version) })));
  const missing = ready.filter((p) => !p.version).map((p) => p.program.id);
  const counted = ready.filter((p) => p.version);
  // 트랙 줄의 목록에 있는 과목(학생자율연구)을 체크한 것은 그 트랙의 시트에서 한 것이라 교양으로 보지 않는다(update246)
  const seen = counted.map(seenPick), trackKeys = new Set(seen.map((p) => trackRow(p.version, p.role)).filter(Boolean).flatMap((r) => [...rowKeys(r, sameCourse)]));
  const ticks = (records || []).map((r) => (r.checked && !r.cls && geKeys.has(sameCourse(r.code)) && !trackKeys.has(sameCourse(r.code)) ? { ...r, cls: "교양" } : r));
  const { courses: all, duplicates } = tidyRecords(ticks, sameCourse, { entryYear: picks[0] ? picks[0].entryYear : null, currentTerm, grade, gradeYear });
  const inside = all.filter((c) => !c.skip), kept = all.filter((c) => c.skip), have = new Set(inside.map((c) => c.key)); // kept: 졸업 학점과 요건에 넣지 않은 대학원 과목(update274)
  const skips = new Map(kept.filter((c) => !c.failed && !have.has(c.key)).map((c) => [c.key, c.skip]));
  // 과정마다 전공으로 세는 과목(update238). courses: 교과인증과정 트랙에 센 과목을 일반선택으로 바꾼 것(update246)
  // gone: 고른 교과인증과정에 쓴 과목(대표 번호 → 일반선택으로 옮기기 전에 있던 곳. 옮기지 않았으면 null. certsOf, update287), by: 대표 번호 → 그 과정의 이름. major[i].gone 은 그 가운데 이 과정이 전공으로 세던 것(→ "own" | "accepted")
  const asked = withWords(seen, given, inside, sameCourse), how = { sameCourse, rules: common, lectureLang }; // asked: 학생이 전공에 넣고 뺀 과목(update286)
  const summed = counted.map((p) => ({ program: p.program, version: p.version, role: roleIn(p.version, p.role || "single") }));
  const judge = (gone, before = null, by = new Map()) => {
    const into = (k) => by.get(k) || true, held = (k) => before.some((m) => m.own.has(k) || m.accepted.has(k)); // general: 일반선택으로 쓴 과목이라 전공에 자리가 나도 들어오지 않는다(shareMajors)
    const list = gone.size ? inside.map((c) => (!gone.has(c.key) ? c : gone.get(c.key) ? { ...c, cls: "일선", track: gone.get(c.key), cert: into(c.key), was: c.cls } : { ...c, cert: into(c.key), ...(held(c.key) ? {} : { general: true }) })) : inside;
    const { courses, major } = countMajors(list, asked, how);
    if (gone.size) major.forEach((m, i) => { m.gone = new Map([...gone].filter(([, from]) => from).flatMap(([k]) => (before[i].own.has(k) ? [[k, "own"]] : before[i].accepted.has(k) ? [[k, "accepted"]] : []))); });
    return { gone, list, courses, major, claimed: claimsOf(courses, major, sameCourse), sums: creditSummary(courses, summed, { sameCourse, rules: common, counted: major }), skips: gone.size ? new Map([...skips, ...[...gone].filter(([, from]) => from).map(([k]) => [k, "general"])]) : skips };
  };
  // 과정마다 센 줄. 더 새 판을 고른 주전공(versionChoices. 화면이 own 으로 자기 판을 준다): 교양은 늘 입학 연도 규정이라 교양 줄은 자기 판에서 센다(update128)
  const rowsFor = ({ courses, major, claimed, skips }) => counted.map((p, i) => {
    const role = roleIn(p.version, p.role || "single"), partners = partnersOf(p, ready), version = mixTurns(relieved(p.version, role, partners), courses, sameCourse);
    const rows = evaluateProgram(p.program, version, courses, { role, partners, sameCourse, areas, entryYear: p.entryYear, selectionTerm: p.selectionTerm, lectureLang, teps, counted: major[i], claimed, skips });
    const own = i === 0 && p.own && p.own !== p.version ? p.own : null, ownGe = own ? (own.requirements || []).filter((x) => x.type === "ge") : [];
    if (!own) return { role, version, own, ownGe, rows };
    const off = uncountedCourses(inside, rowsForEntry(own, p.entryYear), role, sameCourse), passed = new Map([...skips].filter(([, why]) => why === "general")); // off: 규칙 설명 줄에 적힌 것도(update242)
    const ge = evaluateProgram(p.program, { ...own, requirements: ownGe }, courses.filter((c) => !off.has(c.key)), { role, sameCourse, areas, entryYear: p.entryYear, lectureLang, teps, skips: passed });
    return { role, version, own, ownGe, rows: [...rows.filter((r) => r.type !== "ge"), ...ge] };
  });
  // 넣고 뺄 과목(handPicks, update286)은 줄을 세기 전에: 줄의 과목에 give 를 붙인다. 과정에 쓰느라 옮긴 과목이 있으면 옮긴 셈으로 다시 한다
  const settle = (s) => { const hand = handPicks(s.list, asked, s, how); return { ...s, hand, lines: rowsFor(s) }; }, base = settle(judge(new Map()));
  const cert = certs && certs.data && counted.length ? certsOf(certs, { entryYear: picks[0].entryYear, seen: asked, titles: counted.map((p) => p.title || p.program.program), inside, kept, base, judge, rowsFor, sameCourse }) : null;
  const now = cert && cert.now ? settle(cert.now) : base, { major, sums, hand, lines } = now;
  if (typeof grades === "function") grades = grades(cert ? cert.moved : new Set());
  const geWhy = new Map([...[...now.skips].filter(([, why]) => why === "general"), ...now.courses.filter((c) => c.gave).map((c) => [c.key, "major"])]); // 전공에 넣은 교양 과목과 교과인증과정에 쓰느라 옮긴 과목의 까닭
  const geMarked = (v) => (geWhy.size && v ? { ...v, requirements: v.requirements.map((r) => (r.type === "ge" ? marked({ requirements: [r] }, geWhy, sameCourse).requirements[0] : r)) } : v);
  const total = sums.total, main = counted[0] || null;
  // 졸업 학점으로도 인정하지 않는 과목 가운데 학점을 받은 것(update242): 과정마다 그 규칙 줄에, 주전공의 것은 졸업 학점 줄에도
  const told = (c, rule) => ({ code: turnCode(c, c.key), name: c.name || c.code, credits: c.earned, term: c.term ?? null, meta: takenMeta({ credits: c.earned, term: c.term, checked: c.checked }), rule });
  const lost = major.map((m) => inside.filter((c) => m.off.has(c.key) && c.earned > 0).map((c) => told(c, m.off.get(c.key).id))), of = (why) => kept.filter((c) => c.skip === why && c.earned > 0).map((c) => told(c, null));
  const commonRows = [];
  const grad = (main && main.version.credits && main.version.credits.grad) || (common && common.graduation && common.graduation.credits_min) || 130;
  const credit = { id: "grad-credits", name: "졸업 학점", state: total >= grad ? "met" : "remaining", need: { credits: grad, count: null },
    have: { credits: total, count: null, codes: [] }, src: (main && main.version.credits && main.version.credits.src) || [], all: [], taken: [] };
  if (sums.outsideOver) Object.assign(credit, { state: "check", because: "다른 학교에서 얻은 학점이 졸업 학점의 절반을 넘어요." });
  commonRows.push(rowView(credit, { program: main && main.program, title: "공통" }));
  const uncounted = [...(main ? lost[0] : []), ...of("early")], excluded = of("choice");
  if (uncounted.length) commonRows[0].sheet.uncounted = uncounted;
  if (excluded.length) commonRows[0].sheet.excluded = excluded;
  const gpaMin = (common && common.graduation && common.graduation.gpa_min) || 2.0;
  const gpaRow = { id: "grad-gpa", name: "졸업 평점", need: { credits: null, count: null }, have: { credits: 0, count: 0, codes: [] }, src: [], all: [], taken: [] };
  let byChecks = false;
  if (!grades || !grades.all || grades.all.gpa == null || !(grades.graduation && grades.graduation.complete)) {
    if (gpaChecks && gpaChecks.all && gpaChecks.major) [gpaRow.state, byChecks] = ["met", true]; // 시트의 '전체·전공 평점 2.0 이상' 둘 다(11/16)
    else Object.assign(gpaRow, { state: "check", because: "성적을 다 넣지 않았어요." });
  } else if (grades.all.gpa < gpaMin) {
    Object.assign(gpaRow, { state: "check", because: `전체 평점이 ${gpaMin.toFixed(1)}보다 낮아요.` });
  } else if (grades.major && grades.major.gpa != null && grades.major.gpa < gpaMin) {
    Object.assign(gpaRow, { state: "check", because: `전공 평점이 ${gpaMin.toFixed(1)}보다 낮아요.` });
  } else {
    gpaRow.state = "met";
  }
  const gv = rowView(gpaRow, { title: "공통" });
  gv.byChecks = byChecks;
  if (gpaRow.state === "met" && !byChecks) gv.sheet.summary = `전체 ${grades.all.gpa.toFixed(2)}${grades.major && grades.major.gpa != null ? ` · 전공 ${grades.major.gpa.toFixed(2)}` : ""}`;
  commonRows.push(gv);
  const bundles = [{ kind: "common", id: "common", title: "공통", label: null, choices: [], rows: commonRows }];
  const plan = []; // 로드맵에 넘길 과정마다 센 줄(update172, 프론트엔드 12/3 ①): planRoadmap(view.plan, …)
  const halved = new Map(); // 합친 과목을 이론과 실험으로 인정한 줄의 그 기록(update254)
  const ineligible = new Map(); // 수강부적격 영어 과목(update172): 수강한 과목 보기에도 '(수강부적격)'(디자인 180판)
  counted.forEach((p, i) => {
    const { role, version, own, ownGe, rows } = lines[i];
    const label = versionLabel(p.program, p.version, { role, selectionTerm: p.selectionTerm });
    const title = p.title || p.program.program;
    const opts = { program: p.program, title, label, entryYear: p.entryYear, sameCourse };
    const raw = new Map([...(version.requirements || []), ...ownGe].map((x) => [x.id, x]));
    // 교양 줄 시트의 규정 이름은 그 줄의 학번으로(update236): 한 판 안에서 학번마다 다른 줄(entry_years)과 더 새 판을 고른 주전공이 자기 판에서 보는 줄은 판의 학번과 다르다
    const geLabel = (r) => ((raw.get(r.id) || {}).entry_years ? versionLabel(null, raw.get(r.id)) : own ? versionLabel(p.program, own) : label);
    const mine = [];
    for (const r of rows) {
      const toCommon = i === 0 && (r.type === "ge" || r.notice);
      // '이 요건을 채웠어요'(rowChecks): 앱이 끝까지 정할 수 없는 확인 필요 줄은 모두 학생이 채웠다고 할 수 있다(update249. 전에는 목록이 없는 줄과 조건부 요건만이라,
      // 자료가 '부분'인 전공필수는 다 수강하고 학과에 확인해도 확인 필요로 남았다). 자료가 갖춰져 앱이 계산하게 된 줄의 옛 체크는 쓰지 않는다. 졸업 평점과 같은 조건의 줄만 뺀다: 졸업 평점 시트에서 묻는다
      r.ask = r.state === "check" && r.reason !== SAME_GPA;
      r.give = hand[i].courses.length > 0 && Boolean(raw.get(r.id)) && takesGiven(raw.get(r.id), version, role); // 시트에 '학과에서 인정받은 과목'(update286)
      if (r.ask && rowChecks && rowChecks[`${toCommon ? "common" : p.program.id}|${r.id}`] === true) Object.assign(r, { state: "met", byChecks: true });
      if (r.sameAs === "grad-gpa") { // 학과의 '전체·전공 평점 2.0 이상' 줄은 공통 졸업 평점 값을 그대로(update127)
        Object.assign(r, { state: gpaRow.state, because: gpaRow.because || null, byChecks: byChecks || undefined });
        delete r.reason;
      }
      if (toCommon) commonRows.push(rowView(r, { ...opts, title: "공통", label: geLabel(r) }));
      else mine.push(rowView(r, opts));
    }
    const choices = versionChoices(p.program, p.version, { newer: p.newer, entryYear: p.entryYear, role, selectionTerm: p.selectionTerm })
      .map((c) => ({ label: c.label, entry_years: c.version.entry_years }));
    // 규칙 설명(요건 아님, type 'rule', update135): 요건 줄·요건 수·확인 필요에 넣지 않고 '이수 규칙 N개' 시트용으로 자료 글·출처를 그대로(디자인 update127 ⑧)
    const rules = (rowsForTerm(rowsForEntry(p.version, p.entryYear), p.selectionTerm).requirements || []).filter((x) => x.type === "rule" && (!(x.applies_to || []).length || x.applies_to.includes(role)))
      .map((x) => ({ id: x.id, name: rowName(x), text: ruleText(x), status: x.status, sources: sourceTexts(p.program, x.src || []),
        ...(major[i].rules.has(x.id) ? { accepted: major[i].rules.get(x.id) } : {}), // accepted: 이 규칙으로 센 다른 학과 과목 {name?, max, count, credits, taken, over}(update238)
        ...(lost[i].some((c) => c.rule === x.id) ? { uncounted: lost[i].filter((c) => c.rule === x.id) } : {}) })); // uncounted: 이 규칙 때문에 세지 않은 과목(update242)
    if (!p.geOnly) bundles.push({ kind: "program", id: p.program.id, title, label, choices, rows: mine, rules, ...(hand[i].courses.length ? { given: hand[i] } : {}) }); // 전공을 아직 안 정했으면(geOnly) 공통만(update128)
    // 자기 판 교양 줄을 쓴 주전공은 그 줄 정의(교양 총 학점 sum 같은 것)도 같이. 전공을 아직 안 정했으면 교양 줄만
    // geLeft: 주전공 판에 적힌 교양 이수 학점(credits.ge)에서 아직 모자란 학점(update186. 교양 총 학점 줄이 없는 과정의 로드맵)
    const geNeed = i === 0 ? Number(((own || p.version).credits || {}).ge) || 0 : 0;
    const seenAs = geMarked(marked(version, new Map([...now.skips, ...[...major[i].twins].map((k) => [k, "twin"])]), sameCourse)); // 시트가 이 판의 목록을 그린다
    plan.push({ program: p.program, ...(areas ? { areas } : {}), version: ownGe.length ? { ...seenAs, requirements: [...(seenAs.requirements || []), ...geMarked({ requirements: ownGe }).requirements] } : seenAs, role,
      ...(p.apart ? { apart: p.apart } : {}), rows: rows.filter((r) => !r.notice && (!p.geOnly || r.type === "ge")), ...(major[i].rules.size ? { accepted: major[i].rules } : {}), ...(geNeed ? { geLeft: Math.max(0, geNeed - sums.ge) } : {}) });
    for (const r of rows) for (const x of r.ineligible || []) if (!ineligible.has(x.code)) ineligible.set(x.code, x);
    for (const r of rows) for (const c of r.halves || []) halved.set(c.key, { ...c, code: c.joined });
  });
  // 학점을 못 받은 과목(F, U)은 다시 들어야 해서 taken 에 없다(update244. 전에는 F 를 받은 전공필수가 로드맵에서 빠졌다). 졸업 학점에 넣지 않은 대학원 과목은 있다: 다시 수강하지 않는다(update274)
  const halves = inHalves(inside, wholeCourses(inside, areas, picks[0] && picks[0].entryYear), areas, sameCourse).filter((c) => c.joined); // 합친 과목을 들었으면 물리학 2 의 선이수 물리학 1 도 들은 것이다(update254)
  return { certs: cert ? cert.view(bundles) : null, grades, total, bundles, missing, credits: sums, plan, ...(main ? { ge: geMarked(main.own || main.version) } : {}), twice: twiceWords(asked, duplicates), taken: [...all, ...halves].filter((c) => !c.failed).map((c) => turnCode(c, c.key)), ineligible: [...ineligible.values()],
    fixed: new Map([...kept, ...inside, ...halved.values()].filter((c) => !c.failed && !c.checked).map((c) => [c.key, c])), ticked: inside.filter((c) => c.checked).map(({ code, name, credits }) => ({ code, name, credits })), elapsed: elapsedTerms(picks[0] && picks[0].entryYear, currentTerm) };
}

// ---------------------------------------------------------------- 여러 학기 수강하는 과목의 줄(디자인 247판, update248)

/** 수강한 학기들의 글. 보이는 글은 해마다 묶고(text '2025년 1~2학기, 2026년 1학기') 읽는 글은 푼다(said '2025년 1학기와 2학기, 2026년 1학기') */
export function termsText(terms) {
  const list = [...new Set(terms.filter((t) => termOrder(t) >= 0))].sort((a, b) => termOrder(a) - termOrder(b)), text = [], said = [];
  for (const t of list) {
    const [year, half] = t.split("-"), both = isRegularTerm(t) && list.includes(`${year}-1`) && list.includes(`${year}-2`);
    if (both && half === "2") continue;
    text.push(both ? `${year}년 1~2학기` : termName(t));
    said.push(both ? `${year}년 1학기와 2학기` : termName(t));
  }
  return { text: text.join(", "), said: said.join(", ") };
}

const creditsOf = (xs) => xs.reduce((n, x) => n + (Number(x.credits) || 0), 0);
/** 줄의 과목(대체 번호도)의 본디 대표 번호들 */
const homesOf = (xs, same) => new Set(xs.flatMap((x) => [x.code, ...(x.alt_codes || [])]).map((c) => plainCode(same(c))));
/** 그 과목을 시간표나 직접 넣은 과목으로 수강한 학기들(학기 차례) */
const fixedTerms = (homes, view) => [...view.fixed].filter(([k]) => homes.has(plainCode(k))).map(([, r]) => r).sort((a, b) => termOrder(a.term) - termOrder(b.term));

/**
 * 과목 목록에서 여러 학기 수강하는 과목의 칸(번호, 번호.n2 …)을 과목마다 한 줄로 묶은 목록. 보통 과목은 넣은 그대로이고, 묶은 줄은 그 과목이 처음 나온 자리에 온다.
 * 묶은 줄은 첫 칸의 값에 code 가 본디 번호이고, turns 가 붙는다:
 *   of     이 목록이 인정하는 학기 수(같이 이수하는 전공 때문에 줄었으면 줄어든 수)
 *   every  모두 수강해야 하는 과목인가: 이 과목 없이 목록의 나머지로는 기준을 채우지 못한다. false 면 골라서 채우는 목록이라 한 학기부터 충족이다. null 이면 수강한 과목만 모은 목록이다
 *   taken  시간표에 있는 학기의 기록(학기 차례), ticked: 직접 체크한 학기 수, count: 둘을 더한 수(요건 줄이 계산한 수와 같다)
 *   most   고를 수 있는 가장 많은 학기 수. 시간표에 있는 과목은 입학한 뒤 지난 학기보다 더 체크해도 학점이 되지 않는다(semesters)
 *   text   '2학점씩 8개 학기', 골라서 채우면 '3학점씩 4개 학기까지'
 *   when   시간표에 있는 학기와 그 뒤에 이을 직접 체크 { text: '2026년 1~2학기, 직접 체크 4개 학기', said: '2026년 1학기와 2학기, 직접 체크 4개 학기' }. 시간표에 없으면 null
 * need: 그 목록의 기준 { count, credits }(다 수강하는 갈래는 { count: 목록 길이 }). 수강한 과목만 모은 목록(전공 학점 시트, 체크한 과목)이면 주지 않는다. view: gradView 의 결과, same: buildSameCourse
 */
export function semesterLines(list, { view, same, need = null }) {
  const got = new Set(view.taken.map(same)), groups = new Map(), keysOf = (c) => [c.code, ...(c.alt_codes || [])].map(same);
  for (const c of list) {
    // 수강한 과목만 모은 목록에서는 학점이나 표시(인정되지 않은 까닭)가 다른 학기를 한 줄로 묶지 않는다
    const home = plainCode(same(c.code)), key = !need ? [home, c.credits, c.why, c.off, c.moved, c.ineligible].join("|") : c.of > 1 ? home : c;
    groups.set(key, [...(groups.get(key) || []), c]);
  }
  return [...groups.values()].map((xs) => {
    const { nth, of: _, ...c } = xs[0], of = xs.length;
    if (of < 2) return xs[0];
    const all = need ? fixedTerms(homesOf(xs, same), view) : xs.map((x) => keysOf(x).map((k) => view.fixed.get(k)).find(Boolean)).filter(Boolean).sort((a, b) => termOrder(a.term) - termOrder(b.term));
    const taken = all.slice(0, of), count = need ? xs.filter((x) => keysOf(x).some((k) => got.has(k))).length : of, ticked = Math.max(0, count - taken.length);
    const every = !need ? null : (need.count != null && list.length - of < need.count) || (need.credits != null && creditsOf(list) - creditsOf(xs) < need.credits);
    const most = !need ? count : all.length ? Math.min(of, Math.max(all.length, count, mostTerms(c.code, view, same))) : of;
    const when = termsText(taken.map((r) => r.term)), also = ticked ? `, 직접 체크 ${ticked}개 학기` : "";
    return { ...c, code: plainCode(c.code), ...(c.alt_codes ? { alt_codes: [...new Set(xs.flatMap((x) => x.alt_codes).map(plainCode))] } : {}), // 칸마다 다를 수 있다(mixTurns)
      turns: { of, every, taken, ticked, count, most, text: `${c.credits != null ? `${c.credits}학점씩 ` : ""}${of}개 학기${every === false ? "까지" : ""}`,
        when: when.text ? { text: when.text + also, said: when.said + also } : null } };
  });
}
/** 시간표에 있는 과목이 체크까지 더해 학점을 얻는 가장 많은 학기 수 */
const mostTerms = (code, view, same) => Math.min(same.times(code), view.elapsed ?? Infinity);

/**
 * 묶은 줄(semesterLines)의 과목을 모두 n 개 학기 수강한 것으로 고쳐 체크한 과목(checks: {번호: {name, credits}}). 시간표에 있는 학기를 뺀 만큼 앞 칸부터 체크하고 그 과목의 다른 체크는 모두 푼다. n 이 0 이면 풀기만 한다
 */
export function tickSemesters(checks, line, n, { view, same }) {
  const homes = homesOf([line], same), real = fixedTerms(homes, view).length, code = plainCode(line.code);
  const out = Object.fromEntries(Object.entries(checks).filter(([k]) => !homes.has(plainCode(same(k)))));
  // 지난 학기 수보다 많이 고르면 시간표의 학기는 체크한 학기 가운데 하나로 계산된다(semesters 의 over)
  const ticks = n > Math.max(real, mostTerms(code, view, same)) || view.elapsed == null ? n : Math.max(0, n - real);
  for (let i = 1; i <= ticks; i++) out[nthCode(code, i)] = { name: line.name, credits: line.credits ?? null };
  return out;
}

/** 졸업 요건 탭 맨 아래 기준 줄: '2026학년도 자료 · 12월 25일 기준'(index.json 의 data_year·checked_on) */
export function basisText(index) {
  if (!index) return null;
  const day = monthDay(index.checked_on);
  return [index.data_year ? `${index.data_year}학년도 자료` : null, day ? `${day} 기준` : null].filter(Boolean).join(" · ") || null;
}

/**
 * 과목 추가의 학기 학점 줄(디자인 124판): '18학점까지 ▾ · 12학점 남음', 넘으면 '3학점 넘음'(over).
 * 정규 학기는 termCreditLimit 의 상한을 처음 값으로 고를 수 있는 값(choices: 기본·학기 예외·평점 3.3 이상 21), 계절학기는 common.json seasonal 값 글자만(하계, 동계 모두 9).
 * credits = 그 학기 시간표의 학점(상한 밖 과목은 뺀 withinLimit 의 credits), chosen = 사용자가 고른 값(없으면 처음 값)
 */
export function limitLine({ common, who = {}, term, credits = 0, chosen = null }) {
  const m = /-(S|W)$/.exec(String(term || ""));
  const line = (cap, choices) => ({ value: cap, label: `${cap}학점까지`, choices: choices.map((c) => ({ value: c, label: `${c}학점까지` })),
    rest: credits > cap ? `${credits - cap}학점 넘음` : `${cap - credits}학점 남음`, over: credits > cap });
  if (m) {
    const s = (common && common.seasonal) || { summer: 9, winter: 9 }; // 동계도 9학점(update175, 2024 하계부터 2026 동계까지의 계절수업 안내)
    return { ...line(m[1] === "S" ? s.summer : s.winter, []), why: "계절학기" };
  }
  const limits = common.term_limit;
  const lim = termCreditLimit(limits, { ...who, term: who.term ?? nthRegularTerm(who.entryYear, term) });
  const plus = limits.plus && lim.base <= limits.plus.base_max ? [limits.plus.limit] : [];
  const choices = [...new Set([lim.base, lim.limit, ...plus])].filter((x) => x != null).sort((a, b) => a - b);
  const value = chosen != null && choices.includes(Number(chosen)) ? Number(chosen) : lim.limit;
  return { ...line(value, choices), why: lim.why };
}
