// 졸업 요건 미리 보기 · 성적 계산 · 학기 학점 상한 — 폰 안에서만 계산한다(서버 없음).
// 자료 꼴은 docs/requirements.md (web/data/requirements/: index.json, common.json, course_map.json, programs/<id>.json).
// 원칙: 확인된 줄만 '충족/남음'으로 단정하고, 나머지는 '확인 필요'와 까닭을 낸다. 학교 졸업 사정을 대신하지 않는다.
// tests/test_requirements.py 가 node 로 확인한다.

import { fitRank } from "./engine.js"; // 덜 걷는 순(디자인 128판)

export const ROLES = ["single", "parallel", "double", "minor"]; // 단일 · 다른 전공과 병행 · 복수전공 · 부전공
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

/** 입학 연도에 맞는 판. 없으면 { version: null, reason } */
const dist = (v, y) => (y < v.entry_years[0] ? v.entry_years[0] - y : y > v.entry_years[1] ? y - v.entry_years[1] : 0);

export function pickVersion(program, entryYear) {
  const y = Number(entryYear);
  const [lo, hi] = program.exists_for || [2019, 2026];
  if (!Number.isFinite(y) || y < lo || y > hi) return { version: null, reason: "no_data" };
  const v = (program.versions || []).find((x) => x.entry_years[0] <= y && y <= x.entry_years[1]);
  return v ? { version: v, reason: null } : { version: null, reason: "no_data" };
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
    return near && Number.isFinite(y) ? { version: near, reason: "nearest" } : got;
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

// ---------------------------------------------------------------- 같은 과목

/** 같은 과목으로 볼 번호 묶음: 학교 교양 대응표(2024 → 2025 → 2026), 이름·번호가 바뀐 과목(course_map.same, 백엔드 update131 scripts/same_courses.py)과
 *  요건의 alt_codes. 번호 → 대표 번호. 돌려주는 함수에 now(번호 → 지금 열리는 {code, name})·ended(번호 → 마지막 개설 학기) 지도를 붙인다(rowView 의 과목 메타).
 *  group(번호) 는 같은 과목으로 보는 번호 모두(로드맵이 지금 열리는 번호를 찾는다, update178) */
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
  for (const row of (courseMap && courseMap.rows) || []) {
    const codes = ["2024", "2025", "2026"].map((y) => row[y] && row[y].code).filter(Boolean);
    for (let i = 1; i < codes.length; i++) join(codes[0], codes[i]);
  }
  // 이름·번호가 바뀐 과목(사용자 11/17 '통계 인공지능 개론 및 실습은 통계학개론 및 실습에서 이름이 바뀐 거라'): 학과 자료의 짝 + 편람에서 번호만 바뀐 짝
  for (const x of (courseMap && courseMap.same) || []) for (let i = 1; i < (x.codes || []).length; i++) join(x.codes[0], x.codes[i]);
  for (const p of programs) {
    for (const v of p.versions || []) {
      for (const r of v.requirements || []) {
        for (const c of r.courses || []) for (const a of c.alt_codes || []) join(c.code, a);
      }
    }
  }
  const same = (code) => (parent.has(code) ? find(code) : code);
  const members = new Map(); // 대표 번호 → 번호들
  for (const c of parent.keys()) members.set(find(c), [...(members.get(find(c)) || []), c]);
  same.group = (code) => members.get(same(code)) || [code];
  same.now = new Map(Object.entries((courseMap && courseMap.now) || {}));
  same.ended = new Map(Object.entries((courseMap && courseMap.ended) || {}));
  return same;
}

/** 이름 맞대기(띄어쓰기·가운뎃점·쌍점·괄호는 빼고) */
const plainName = (s) => String(s || "").replace(/[\s·:()\-]/g, "");
/** 목록 과목 c 를 다른 이름의 과목(hit, 이름·번호가 바뀐 과목·대체 번호)으로 들었으면 그 이름 */
const tookName = (c, hit) => (hit && hit.code !== c.code && hit.name && plainName(hit.name) !== plainName(c.name) ? hit.name : null);
/** '…으로'·'…로': 끝 글자 받침(ㄹ 받침과 받침 없음은 '로'). 숫자는 읽는 소리로(0·3·6 '으로') */
export function josaRo(word) {
  const s = String(word || "").replace(/[\s)\]>」』"'.]+$/u, "");
  const ch = s.charAt(s.length - 1);
  const k = ch.charCodeAt(0) - 0xac00;
  if (k >= 0 && k < 11172) return k % 28 === 0 || k % 28 === 8 ? "로" : "으로";
  return /[036]/.test(ch) ? "으로" : "로";
}

// ---------------------------------------------------------------- 들은 과목 정리

/**
 * 들은 과목 기록 → 셀 과목. 디자인 124판(사용자 11/13 "드랍 여부만 받을 수 있으면 되고"): 학생은 드랍만 고른다.
 * 기록: { code, name, credits, cls, dept, level, term, dropped?, grade?, source?, toBachelor?, manual? }
 *   dropped: 드랍(안 들음). 옛 꼴 status "dropped" 와 성적 W 도 같다
 *   grade: "A+"…"F" | "S" | "U"(성적 계산기). F·U 면 학점 못 받음(옛 꼴 status "failed" 도 같다)
 *   같은 과목(번호가 같거나 대응표·대체 번호로 이어진 과목)을 다시 들었으면 앞 것은 저절로 재수강으로 뺀다(묻지 않는다).
 *   번호가 다른 대체 과목을 둘 다 들었으면 substituted 에 남겨 그 과목이 걸린 요건 줄을 '확인 필요'로 한다(evaluateProgram)
 *   source: "snu"(기본) | "exchange" | "domestic" | "transfer", toBachelor: 대학원 과목을 학사 졸업학점에 넣을지
 *   checked: true(졸업 요건 시트에서 체크한 과목, 학기·성적 없음)는 같은 과목의 다른 기록이 있으면 세지 않는다
 * 결과: courses(셀 것, earned 학점, index = 기록 차례) · replaced(재수강으로 빠진 앞 수강, by = 다시 들은 학기)
 *       · substituted([{key, codes}]) · dropped(why: dropped | graduate_not_counted) · duplicates(옛 꼴, 늘 빈 목록)
 */
export function tidyRecords(records, sameCourse = (c) => c) {
  const dropped = [], groups = new Map();
  (records || []).forEach((r0, index) => {
    const r = { ...r0, index, key: sameCourse(r0.code) };
    if (r.dropped || r.status === "dropped" || r.grade === "W") { dropped.push({ ...r, why: "dropped" }); return; }
    if (isGraduate(r) && !r.toBachelor) { dropped.push({ ...r, why: "graduate_not_counted" }); return; }
    if (!groups.has(r.key)) groups.set(r.key, []);
    groups.get(r.key).push(r);
  });
  const courses = [], replaced = [], substituted = [];
  for (const [key, list0] of groups) {
    // 졸업 요건 시트에서 체크한 기록(checked: 학기·성적 모름, 11/16)은 같은 과목을 시간표·직접 넣은 기록으로 들었으면 세지 않는다
    // (재수강·대체 과목으로 잘못 보지 않게). 체크만 있으면 하나만 센다
    const real = list0.filter((x) => !x.checked);
    const list = real.length ? real : list0.slice(-1);
    list.sort((a, b) => termOrder(a.term) - termOrder(b.term) || a.index - b.index);
    const last = list[list.length - 1];
    const earlier = list.slice(0, -1);
    const codes = [...new Set(list.map((x) => x.code))];
    if (earlier.length) replaced.push(...earlier.map((x) => ({ ...x, by: last.term, byCode: last.code })));
    if (codes.length > 1) substituted.push({ key, codes });
    const failed = last.status === "failed" || NO_CREDIT.has(last.grade);
    courses.push({ ...last, earned: failed ? 0 : Number(last.credits) || 0, failed, substituted: codes.length > 1 });
  }
  return { courses, replaced, substituted, dropped, duplicates: [] };
}

/** 대학원 과목(편람 이수과정이 학사가 아닌 것). 학사 졸업학점에 넣을지는 학생이 고른다(toBachelor) */
export const isGraduate = (r) => Boolean(r.level) && r.level !== "학사";

// ---------------------------------------------------------------- 묶음

/** 요건 줄 하나에 적힌 과목(줄의 courses, 분야 extra.groups·갈래 extra.paths 의 courses) */
function rowCourses(r) {
  const e = r.extra || {};
  return [...(r.courses || []), ...[...(e.groups || []).filter((g) => !g.off), ...(e.paths || [])].flatMap((g) => g.courses || [])]; // off: TEPS 로 빠진 분야(withTeps)
}

/** 들으면 전공이 아니라 일반선택 학점이 되는 줄(자료 credit: "general"). 첨단융합학부의 교과인증과정 과목처럼 요건은 채우지만 전공 학점에는 안 드는 것(update178) */
const generalRow = (r) => r.credit === "general";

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

/** 이 과목이 이 과정의 전공 과목인가: 교양이 아니고, 전공 요건 목록에 있거나 개설 학과가 같고 교과구분이 전필·전선(번호 앞자리가 정해진 과정은 그것까지) */
export function isMajorCourse(course, program, version, sameCourse = (c) => c) {
  if (course.cls === "교양") return false;
  const key = course.key || sameCourse(course.code);
  const codes = requirementCodes(version);
  if (codes.has(course.code) || [...codes].some((c) => sameCourse(c) === key)) return true;
  if (!MAJOR_CLS.has(course.cls)) return false;
  if (!(program.depts || []).includes(course.dept)) return false;
  const pre = program.code_prefixes || [];
  return pre.length === 0 || pre.some((p) => String(course.code).startsWith(p));
}

/**
 * 학점 합: 교양 · 전공(과정마다) · 교직 · 일반선택 · 전체. 한 과목은 전체 학점에 한 번만.
 * picks: [{ program, version, role }] (첫째가 주전공). 겹쳐 인정은 주전공·복수전공 사이 공통 과목 수를 센다.
 */
export function creditSummary(courses, picks, { sameCourse = (c) => c, rules = null } = {}) {
  const out = { total: 0, ge: 0, teaching: 0, general: 0, outside: 0, majors: {}, shared: [], minorShared: [] };
  for (const p of picks) out.majors[p.program.id] = 0;
  for (const c of courses) {
    const n = Number(c.earned) || 0;
    out.total += n;
    if (OUTSIDE.has(c.source)) out.outside += n;
    if (c.cls === "교양") { out.ge += n; continue; }
    if (c.cls === "교직") { out.teaching += n; continue; }
    const hits = picks.filter((p) => isMajorCourse(c, p.program, p.version, sameCourse));
    if (!hits.length) { out.general += n; continue; }
    for (const p of hits) out.majors[p.program.id] += n;
    if (hits.length > 1) {
      const minor = hits.some((p) => p.role === "minor");
      (minor ? out.minorShared : out.shared).push(c.code);
    }
  }
  const lim = (rules && rules.multi_overlap && rules.multi_overlap.max_courses) || 3;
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
const TYPE_NAME = { major_required: "전공필수", major_elective: "전공선택", major_choose: "지정 과목", double: "복수전공", minor: "부전공",
  thesis: "졸업 논문", distribution: "분배 이수", ge: "교양", other: "기타 조건", rule: "이수 규칙" };

const ROW_STOP = new Set(["표", "총", "합"]); // 줄 이름이 될 수 없는 앞말 → 종류 이름
const ROW_MAP = { "등록": "등록 학기", "학기당": "학기당 수강 학점", "유형별": "유형별 과목군", // 너무 짧은 앞말
  "수학 짝": "수학" }; // 학교 문서에 없는 말(라이팅 11/23 B15, 자연과학대학 공통 '수학 짝 (1)·(2)·(3) 중 택 1')
/**
 * 요건 줄 이름(짧게). 자료에 이름(name)이 있으면 그것(requirements_import.py ROW_NAMES), 없으면 자료 글의 앞부분
 * ('전공필수 15과목 46학점' → '전공필수', '외국어진행강좌(…) 3과목' → '외국어진행강좌'), 길거나 숫자로 시작하면 종류 이름.
 * update117(프론트엔드 11/15 '줄 이름 정리'): '표 1 …'의 표 번호, 낱말에 붙은 숫자('제2외국어')는 살리고 띄어 쓴 숫자부터 자름, 따옴표·끝 마침표·물음표,
 * 끝 토씨(' 중'·'…에서'·'전공은'), 줄임말(전선 → 전공선택, 전필 → 전공필수), 졸업 논문 줄의 학과 이름 앞말, 복수전공·부전공 전체 줄은 '… 전체 학점'.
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

/**
 * 요건 줄마다 충족(met) · 남음(remaining) · 확인 필요(check, reason).
 * 디자인 124판: 대체 관계 과목을 둘 다 들었거나(tidyRecords 의 substituted) 들은 과목 하나가 셀 수 있는 줄 여럿에 걸리면 그 줄은 확인 필요.
 * 다만 한 줄의 과목 목록이 다른 줄 목록 안에 다 들면(큰 요건 안의 작은 요건: '과학 16학점' 안의 '생물학 1·2') 두 줄에 같이 세는 것이 규정이라 그대로 둔다.
 * 자료가 함께 세어도 된다고 적은 줄(shares: [줄 id], update178. 첨단융합학부 '나의 미래 1: 탐색 및 개척' 하나가 '1'과 '3'을 다 채움)도 그대로 둔다.
 */
export function evaluateProgram(program, version, courses, { role = "single", sameCourse = (c) => c, areas = null, entryYear = null, lectureLang = null, teps = null } = {}) {
  version = rowsForEntry(version, entryYear); // 입학 연도로 나눈 교양 줄(update128)
  const got = new Map(); // 대표 번호 → 과목
  for (const c of courses) if (!c.failed) got.set(c.key || sameCourse(c.code), c);
  const inel = englishIneligible(got, teps); // 수강부적격 영어 과목(update172): 영어 분야가 있는 줄에서는 세지 않는다
  const rows = [], hitsOf = new Map(); // 대표 번호 → 그 과목을 센 줄들(셀 수 있는 줄만)
  const keysOf = new Map(); // 줄 → 목록 과목의 대표 번호들
  const later = []; // 분야·갈래 줄: 다른 줄을 다 센 뒤 센다(다른 줄이 센 과목을 알아야 해서)
  for (const r0 of version.requirements || []) {
    if ((r0.applies_to || []).length && !r0.applies_to.includes(role)) continue;
    if (r0.type === "rule") continue; // 규칙 설명(요건 아님, update135): gradView 의 rules 로 따로
    const r = withTeps(r0, teps); // 입학 때 TEPS 구간(teps)으로 조건부 영어 분야를 푼 줄(update148)
    const row = { id: r.id, type: r.type, name: rowName(r), text: r.text, status: r.status, note: r.note || null, src: r.src || [] };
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
    for (const c of r.courses || []) {
      const keys = [c.code, ...(c.alt_codes || [])].map(sameCourse);
      const hit = keys.map((k) => got.get(k)).find(Boolean);
      if (hit) {
        matched.push({ code: c.code, name: c.name, credits: Number(hit.earned) || 0, term: hit.term, key: hit.key || sameCourse(hit.code),
          substituted: Boolean(hit.substituted), checked: Boolean(hit.checked), took: tookName(c, hit) });
      } else {
        missing.push({ code: c.code, name: c.name, credits: c.credits ?? null, ...(c.closed ? { closed: true } : {}) }); // closed: 다시 안 열리는 과목(로드맵이 다른 과목부터 고른다)
      }
    }
    row.have = { count: matched.length, credits: matched.reduce((s, x) => s + x.credits, 0), codes: matched.map((x) => x.code) };
    // 학점으로만 적었지만 목록을 다 들어야 하는 줄('필수전선 6학점: 이론 1·2, 국악분석')은 과목 수도 기준으로: '2과목 남음'(update129)
    const list = r.courses || [];
    const allOf = r.min_count == null && r.min_credits != null && list.length > 0 && list.every((c) => c.credits != null)
      && list.reduce((s, c) => s + Number(c.credits), 0) === r.min_credits;
    row.need = { count: allOf ? list.length : r.min_count, credits: r.min_credits };
    row.taken = matched;
    row.all = (r.courses || []).map((c) => ({ code: c.code, name: c.name, credits: c.credits ?? null }));
    keysOf.set(row, new Set((r.courses || []).flatMap((c) => [c.code, ...(c.alt_codes || [])].map(sameCourse))));
    if (why) {
      row.state = "check";
      row.reason = why;
      if (missing.length) row.left = missing; // 확인 필요 줄이지만 목록에서 아직 안 들은 과목(추천의 '아마 필요')
    } else {
      const okCount = r.min_count == null || row.have.count >= r.min_count;
      const okCredits = r.min_credits == null || row.have.credits >= r.min_credits;
      row.state = okCount && okCredits ? "met" : "remaining";
      if (row.state === "remaining") row.missing = missing; // 몇 중 몇이면 고를 수 있는 남은 과목들
      for (const m of matched) hitsOf.set(m.key, [...(hitsOf.get(m.key) || []), row]);
    }
    rows.push(row);
  }
  const toCheck = (row, reason) => {
    if (row.state === "check") return;
    row.left = row.missing || (row.all || []).filter((c) => !row.have.codes.includes(c.code));
    delete row.missing;
    row.state = "check";
    row.reason = reason;
  };
  for (const row of rows) if ((row.taken || []).some((m) => m.substituted)) toCheck(row, SUBSTITUTED);
  const inside = (a, b) => [...a].every((k) => b.has(k));
  const sharesOf = new Map((version.requirements || []).filter((r) => r.shares).map((r) => [r.id, r.shares]));
  const together = (a, b) => (sharesOf.get(a.id) || []).includes(b.id) || (sharesOf.get(b.id) || []).includes(a.id);
  for (const list of hitsOf.values()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const [a, b] = [keysOf.get(list[i]), keysOf.get(list[j])];
        if (!inside(a, b) && !inside(b, a) && !together(list[i], list[j])) { toCheck(list[i], SHARED_COURSE); toCheck(list[j], SHARED_COURSE); }
      }
    }
  }
  for (const [row, r, kind] of later) {
    const mine = new Set(rowCourses(r).flatMap((c) => [c.code, ...(c.alt_codes || [])].map(sameCourse)));
    // 이 줄과 다른 줄이 함께 센 과목 가운데 다시 세도 되는지 모르는 것: 종류가 다른 줄(전필로 쓴 과목을 분야 전선에서 다시 세는지 같은 것.
    // bio-dist 'note: 전필로 쓴 4과목은 다시 세지 않는다')이나, 한쪽 목록이 다른 쪽을 다 품지 않는 줄이 센 과목
    const apart = (o) => KIND[o.type] !== KIND[r.type] || (!inside(mine, keysOf.get(o)) && !inside(keysOf.get(o), mine));
    const shared = new Set([...hitsOf].filter(([, list]) => list.some(apart)).map(([k]) => k));
    if (kind === "groups") evaluateGroups(r, row, got, shared, sameCourse, areas, r.extra.groups.some((g) => g.english) ? inel : null);
    else if (kind === "sum") evaluateSum(r, row, courses, { program, version, role, sameCourse });
    else if (kind === "foreign") evaluateForeign(r, row, courses, { program, version, sameCourse, lectureLang });
    else evaluatePaths(r, row, got, sameCourse, version);
    if (row.state !== "check" && (row.taken || []).some((m) => m.substituted)) {
      row.left = row.missing || [];
      delete row.missing;
      Object.assign(row, { state: "check", reason: SUBSTITUTED });
    }
  }
  return rows;
}

// ---------------------------------------------------------------- 분야·갈래 줄(11/16 졸업 요건 체크박스, 프론트엔드 요청)

const GROUP_KEYS = new Set(["groups", "not_counted", "min_groups", "min_areas", "min_in_one_group", "group"]);
// 줄 종류의 갈래: 같은 갈래끼리는 목록이 품고 품기면 함께 센다(전선 총학점과 분야별 전선). 갈래가 다르면 함께 센 과목을 '겹침'으로 본다
const KIND = { major_required: "required", major_elective: "elective", distribution: "elective", major_choose: "elective", ge: "ge",
  double: "double", minor: "minor", thesis: "thesis", other: "other" };
const NO_LIST = "과목 목록이 없는 조건";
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
const LEVEL_OF = new Map(ENGLISH_COURSES.flatMap(([lv, a, b]) => [[a, lv], [b, lv]]));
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

/** 분야(extra.groups)·갈래(extra.paths)로 셀 수 있는 줄인가: 자료가 '확인'이고 extra 에 그 둘과 셈에 쓰는 값만 있다(다른 문장형 조건이 섞이면 그대로 '확인 필요') */
function structuredKind(r) {
  if (r.status !== "확인") return null;
  if (r.sum && typeof r.sum === "object" && (r.min_credits != null || Object.keys(r.sum.by_role || {}).length)) return "sum"; // 학점 합 줄(update127)
  if (r.foreign && typeof r.foreign === "object" && (r.foreign.min_count != null || r.foreign.min_credits != null)) return "foreign"; // 외국어진행강좌(update135)
  const e = r.extra;
  if (!e) return null;
  const keys = Object.keys(e);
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
function areaCourse(areas, code) {
  const a = areas && areas.areas && areas.areas[`${String(code).split(".")[0]}.`];
  return (a && (a.courses || []).find((c) => c.code === code)) || null;
}

/**
 * 번호 앞자리 분야(g.prefixes, update127)에 드는 들은 과목. 번호나 대표 번호가 앞자리로 시작하면 든다: 2025 새 교양(C10·F21·V10…)은 번호로,
 * 옛 교양(041·L0545…)은 대표 번호(교양 대응표의 2024 번호)로도 봐서 옛 학번이 새 번호로 들은 같은·대체 과목은 옛 영역에 든다(학부대학 '입학년도 이수규정 기준',
 * 인문대학 공지 2026-08-07). 대응이 없는 새 과목은 옛 영역에 들지 않고 교양 학점으로만 센다. skip(셀 수 없는 대표 번호)·have(이미 센 것)는 뺀다
 */
function prefixHits(g, got, skip, have) {
  const pre = g.prefixes || [];
  const out = [];
  if (!pre.length) return out;
  for (const [key, hit] of got) {
    if (have.has(key) || (skip && skip.has(key))) continue;
    if (!pre.some((p) => String(hit.code).startsWith(p) || String(key).startsWith(p))) continue;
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
 * off(입학 때 TEPS 로 필요 없어진 영어 분야, withTeps)는 어디에도 세지 않고 시트에만 '필수 아님'으로 남긴다.
 * row.groups = [{name, need, value: {kind: met|left|check|count|off, text}, codes}](시트의 분야 소제목 값. count 는 기준 없는 분야의 들은 수).
 * 점수로 풀 수 있는 TEPS 조건 분야에는 teps: "ask"(점수 모름: 조건부 그대로) | "on"(점수로 필요: 덧붙은 조건) | "off"(점수로 필요 없음: need '필수 아님',
 * 값 글 ""). 시트가 TEPS 칸을 그 분야 머리와 조건 글 아래 둔다(디자인 162판, update151). 경계가 없는 조건에는 teps 가 없다
 * (update162 부터 자료의 TEPS 조건은 모두 경계가 있다: 인문대 2019~2024학번도 452)
 */
function evaluateGroups(r, row, got, shared, sameCourse, areas = null, inel = null) {
  const e = r.extra;
  const own = new Map((r.courses || []).map((c) => [c.code, c]));
  const skip = new Set((e.not_counted || []).flatMap((c) => [c.code, ...(c.alt_codes || [])].map(sameCourse)));
  // 수강부적격 영어 과목은 이 줄의 어느 분야에서도 세지 않는다(학교는 F 로 처리하거나 학점을 주지 않는다, update172)
  for (const k of (inel || new Map()).keys()) skip.add(k);
  if (inel && inel.size) row.ineligible = [...inel.values()];
  const minGroups = e.min_groups ?? e.min_areas ?? null;
  const oneGroup = e.min_in_one_group ?? null;
  const lists = e.groups.map((g) => listOf(g, own, areas));
  const hits = e.groups.map((g, i) => {
    const listed = lists[i] ? takenIn(lists[i], got, sameCourse, skip) : [];
    return listed.concat(prefixHits(g, got, skip, new Set(listed.map((x) => x.key))));
  });
  const inGroups = new Map(); // 대표 번호 → 그 과목이 든 분야 수(조건부 분야는 빼고)
  e.groups.forEach((g, i) => {
    if (g.cond || g.also || g.off) return;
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
  const condMiss = conds.find((G) => !G.list || !G.okLoose); // 목록 없는 조건부 분야는 늘 학생이 확인
  if (row.state === "met" && condMiss) Object.assign(row, { state: "check", reason: COND, because: condMiss.g.cond });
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
    const rank = (c) => (took.has(sameCourse(c.code)) ? 2 : badKeys.has(sameCourse(c.code)) ? 1 : 0);
    const list = (G.list || []).slice().sort((a, b) => rank(b) - rank(a));
    const extra = G.taken.filter((x) => !list.some((c) => sameCourse(c.code) === x.key)).map((x) => ({ code: x.code, name: x.name, credits: x.credits }));
    const badExtra = badHere.filter(([k]) => !inList(k)).map(([, v]) => ({ code: v.code, name: v.name, credits: v.credits }));
    const badList = badHere.map(([, v]) => v);
    const mark = (c) => { const b = inel && inel.get(sameCourse(c.code)); return b ? { ...c, ineligible: b.why } : c; };
    const head = list.filter((c) => rank(c) === 2), bad = list.filter((c) => rank(c) === 1), rest = list.filter((c) => rank(c) === 0);
    const teps = G.g.off ? "off" : G.g.teps ? "on" : tepsGroup(G.g) ? "ask" : null; // TEPS 칸을 둘 분야(update151)
    return { name: G.g.name || G.g.field || "", need: G.g.off ? "필수 아님" : needText(G.g), value, codes: G.taken.map((x) => x.code),
      courses: [...extra, ...head, ...badExtra, ...bad, ...rest].map(mark),
      ...(G.g.cond ? { cond: G.g.cond } : {}), ...(G.g.also ? { also: true } : {}), ...(G.g.area ? { area: true } : {}), ...(teps ? { teps } : {}),
      ...(G.g.english ? { english: true } : {}), ...(badList.length ? { ineligible: badList } : {}) }; // english: 영어 분야(update162. 점수를 알면 courses 가 그 단계 위 과목만)
  });
  // 남은 과목(추천): 줄 기준이 모자라면 모든 분야의, 아니면 못 채운 분야의 안 들은 과목(교양 영역 분야는 빼고)
  const rowShort = totalUnknown ? null : shortOf(r, loose);
  const open = rowShort ? groups.filter((G) => G.list && !wide(G)) : groups.filter((G) => G.list && !G.okLoose && !wide(G));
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
    if (s && (!tot || s.courses >= totCourses)) {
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
 * 과목 목록은 없다(row.all·taken 빈 목록). 센 값은 학점
 */
function evaluateSum(r, row, courses, { program, version, role, sameCourse }) {
  const s = r.sum;
  const pick = (c) => {
    if (c.failed) return false;
    if (s.of === "ge") return c.cls === "교양";
    if (s.of === "cls") return (s.cls || []).includes(c.cls);
    if (s.of === "major") return isMajorCourse(c, program, version, sameCourse) && (!s.cls || s.cls.includes(c.cls));
    return true;
  };
  const xs = courses.filter(pick);
  const have = Math.max(0, xs.reduce((t, c) => t + (Number(c.earned) || 0), 0) - (Number(s.after) || 0));
  const need = s.by_role && s.by_role[role] != null ? s.by_role[role] : r.min_credits;
  row.have = { count: xs.length, credits: have, codes: [] };
  row.need = { count: null, credits: need ?? null };
  // 센 과목을 시트에 보인다(update128 '최대한 정보를'): 교양 학점·전공 학점의 과목들. 자유 선택(after)은 영역 몫을 뺀 나머지라 과목을 가르지 않는다
  const shown = s.after ? [] : xs.map((c) => ({ code: c.code, name: c.name || c.code, credits: Number(c.earned) || 0, term: c.term ?? null, key: c.key || sameCourse(c.code),
    checked: Boolean(c.checked) }));
  row.taken = shown;
  row.all = shown.map((c) => ({ code: c.code, name: c.name, credits: c.credits }));
  if (need == null) {
    Object.assign(row, { state: "check", reason: "기준 수가 없는 조건", progress: null });
    return;
  }
  row.progress = { have, need, unit: "학점" };
  if (have >= need) row.state = "met";
  else if (s.floor != null && have >= s.floor) Object.assign(row, { state: "check", reason: COND, because: s.cond || null });
  else Object.assign(row, { state: "remaining", short: { unit: "학점", left: need - have } });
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
function evaluateForeign(r, row, courses, { program, version, sameCourse, lectureLang }) {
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
  const majors = xs.filter((c) => isMajorCourse(c, program, version, sameCourse));
  const have = need.credits != null ? sum(xs) : xs.length;
  const want = need.credits != null ? need.credits : need.count;
  const unit = need.credits != null ? "학점" : "과목";
  const majorHave = majorNeed ? (majorNeed.credits != null ? sum(majors) : majors.length) : 0;
  const majorWant = majorNeed ? (majorNeed.credits != null ? majorNeed.credits : majorNeed.count) : 0;
  const majorUnit = majorNeed && majorNeed.credits != null ? "학점" : "과목";
  row.have = { count: xs.length, credits: sum(xs), codes: xs.map((c) => c.code) };
  row.taken = xs.map((c) => ({ code: c.code, name: c.name || c.code, credits: Number(c.earned) || 0, term: c.term ?? null, key: c.key || sameCourse(c.code), checked: false }));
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
 * 아니면 remaining(남은 과목이 가장 적은 갈래로 'N과목 남음'). 같은 판에 기준 없는 갈래 줄(대체 허용, bio-ge-alt)이 있고
 * 그 갈래를 다 들었으면 확인 필요. row.paths = [{name, value}](시트의 갈래 소제목 값)
 */
function evaluatePaths(r, row, got, sameCourse, version) {
  const own = new Map((r.courses || []).map((c) => [c.code, c]));
  const paths = r.extra.paths.map((p) => {
    const list = listOf(p, own) || [];
    const taken = takenIn(list, got, sameCourse);
    const missing = notTaken(list, taken);
    return { p, list, taken, missing, done: list.length > 0 && missing.length === 0 };
  });
  const done = paths.filter((x) => x.done);
  const all = new Map();
  for (const x of paths) for (const m of x.taken) all.set(m.key, m);
  row.taken = [...all.values()];
  row.all = [];
  row.need = { count: r.min_count, credits: null };
  row.have = { count: row.taken.length, credits: sumCredits(row.taken), codes: row.taken.map((x) => x.code) };
  row.paths = paths.map((x) => ({ name: x.p.name, value: x.done ? { kind: "met", text: "충족" }
    : { kind: "left", unit: "과목", left: x.missing.length, text: `${x.missing.length}과목 남음` }, codes: x.taken.map((m) => m.code) }));
  const near = paths.filter((x) => x.list.length).sort((a, b) => a.missing.length - b.missing.length || b.taken.length - a.taken.length)[0];
  // 센 값(줄 앞 동그라미·시트 상태 칸): 다 들은 갈래, 아니면 남은 과목이 가장 적은 갈래의 과목 수
  const shown = done[0] || near;
  row.progress = shown ? { have: shown.taken.length, need: shown.list.length, unit: "과목" } : null;
  if (done.length >= r.min_count) {
    row.state = "met";
    row.summaryText = done.map((x) => x.p.name).join(" · ");
    return;
  }
  const altDone = (version.requirements || []).some((o) => o !== r && o.extra && Array.isArray(o.extra.paths) && o.min_count == null
    && o.extra.paths.some((p) => { const list = listOf(p, new Map()) || []; return list.length > 0 && takenIn(list, got, sameCourse).length === list.length; }));
  if (altDone || !near) {
    row.state = "check";
    row.reason = "여러 갈래·문장형 조건";
    if (near) row.left = near.missing;
    return;
  }
  row.state = "remaining";
  if (r.min_count > 1) { // 갈래를 둘 이상 채워야 하면(과학 '이론+실험 중 2과목', update127) 아직 못 채운 갈래 가운데 가까운 것부터 모자란 수만큼 더한다
    const want = r.min_count - done.length;
    const nearest = paths.filter((x) => !x.done && x.list.length)
      .sort((a, b) => a.missing.length - b.missing.length || b.taken.length - a.taken.length).slice(0, want);
    const miss = [];
    for (const x of nearest) for (const c of x.missing) if (!miss.some((m) => m.code === c.code)) miss.push(c);
    row.missing = miss;
    row.short = { unit: "과목", left: miss.length };
    row.summaryText = `${nearest.map((x) => x.p.name).join(" · ")} · ${miss.length}과목 남음`;
    const sizes = (xs) => xs.reduce((t, x) => t + x.list.length, 0);
    row.progress = { have: sizes(done) + nearest.reduce((t, x) => t + x.taken.length, 0), need: sizes(done) + sizes(nearest), unit: "과목" };
    return;
  }
  row.missing = near.missing;
  row.short = { unit: "과목", left: near.missing.length };
  row.summaryText = `${near.p.name} · ${near.missing.length}과목 남음`;
}

// ---------------------------------------------------------------- 다음 학기 추천

const STRENGTH = { need: 0, choose: 1, maybe: 2 };

/** 남은 줄의 과목이 하나하나 다 필요한가(남은 과목을 다 들어야 기준에 닿으면 need, 몇 중 몇이면 choose) */
function rowStrength(r) {
  const left = r.missing || [];
  if (r.need && r.need.count != null) return r.need.count >= (r.have ? r.have.count : 0) + left.length ? "need" : "choose";
  if (r.need && r.need.credits != null && left.every((m) => m.credits != null)) {
    const sum = left.reduce((x, m) => x + Number(m.credits), 0);
    return r.need.credits >= (r.have ? r.have.credits : 0) + sum ? "need" : "choose";
  }
  return "choose";
}

/**
 * 몇 중 몇 줄에서 더 골라야 하는 과목 수와 학점 { count, credits }(둘 다 찰 때까지 고른다). 분야·갈래 줄은 줄에 적힌 남은 양(row.short)이고,
 * 목록에서 고르는 줄에는 short 가 없어 기준(need)에서 들은 것(have)을 뺀다(update178: 로드맵이 '6과목 중 4과목' 줄에도 한 과목만 넣던 것)
 */
function lackOf(r) {
  if (r.short && r.short.left > 0) return r.short.unit === "학점" ? { count: 0, credits: r.short.left } : { count: r.short.left, credits: 0 };
  const n = r.need || {}, h = r.have || {}, less = (a, b) => (a == null ? 0 : Math.max(0, a - (b || 0)));
  const count = less(n.count, h.count), credits = less(n.credits, h.credits);
  return { count: count || credits ? count : 1, credits };
}

/**
 * 남은 요건을 채우는 다음 학기 과목. picks = [{ program, rows }](rows 는 evaluateProgram 결과), courses = 다음 학기 편람(engine parseCourses).
 * 강도: need(남은 과목을 다 들어야 하는 줄), choose(몇 중 몇 줄의 후보), maybe('확인 필요' 줄이지만 과목 목록이 있는 것).
 * 들은 과목은 줄의 남은 과목에 없으니 저절로 빠진다. 같은 과목이 여러 줄에 걸리면 이유를 모으고 가장 센 강도를 쓴다.
 */
export function suggestCourses(picks, courses, { sameCourse = (c) => c } = {}) {
  const offered = new Map();
  for (const c of courses || []) offered.set(sameCourse(c.id), c);
  const out = new Map();
  for (const { program, rows } of picks || []) {
    for (const r of rows || []) {
      let list, strength;
      if (r.state === "remaining") [list, strength] = [r.missing || [], rowStrength(r)];
      else if (r.state === "check" && r.left) [list, strength] = [r.left, "maybe"];
      else continue;
      for (const m of list) {
        const c = offered.get(sameCourse(m.code));
        if (!c) continue;
        const k = sameCourse(c.id);
        const s = out.get(k) || { course: c, strength, reasons: [] };
        if (STRENGTH[strength] < STRENGTH[s.strength]) s.strength = strength;
        s.reasons.push({ program: program.id, row: r.id, name: r.name || r.text, text: r.text, strength });
        out.set(k, s);
      }
    }
  }
  return [...out.values()].sort((a, b) => STRENGTH[a.strength] - STRENGTH[b.strength] || String(a.course.id).localeCompare(String(b.course.id)));
}

/**
 * 추천 차례(엔진의 추천 점수). order "req"(요건 순, 기본): 강도 → 내 시간표에 들어가는지 → 늘어나는 비용(걷는 분 + 지각, 학교 오는 요일).
 * order "walk"(덜 걷는 순, 디자인 124판): 들어가는지 → 늘어나는 비용 → 강도. 둘 다 '아마 필요'(확인 필요 줄의 과목)는 맨 아래.
 * fit = engine gapFit(대표 시간표, 추천 과목들) 결과. 없으면 강도만으로.
 */
export function rankSuggestions(suggestions, fit = null, { order = "req" } = {}) {
  const byId = new Map(((fit && fit.fits) || []).map((f) => [f.course.id, f]));
  const maybe = (x) => (x.strength === "maybe" ? 1 : 0);
  // 덜 걷는 순(디자인 128판): 걷기 주 +n분 → 등교 +n일 → 강의실 미정 → 줄 없음(engine.fitRank 와 같다)
  const cost = (a, b) => { const x = fitRank(a.fit), y = fitRank(b.fit); return x[0] - y[0] || x[1] - y[1]; };
  return (suggestions || []).map((s) => ({ ...s, fit: byId.get(s.course.id) || null }))
    .sort((a, b) => maybe(a) - maybe(b) || (order === "walk"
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
 * 돌려주는 것: 담을 과목(편람 과목 그대로) 차례대로
 */
export function planTerm(suggestions, picks, { cap = 18, exempt = [], fits = () => true } = {}) {
  const left = new Map(); // 'program|row' → { count, credits }(null 은 그 단위의 기준 없음)
  for (const { program, rows } of picks || []) {
    for (const r of rows || []) {
      const n = r.need || {}, h = r.have || {};
      let a = n.count != null || n.credits != null
        ? { count: n.count != null ? n.count - (h.count || 0) : null, credits: n.credits != null ? n.credits - (h.credits || 0) : null } : null;
      if (!a && r.short && r.short.left > 0) a = r.short.unit === "학점" ? { count: null, credits: r.short.left } : { count: r.short.left, credits: null };
      if (a) left.set(`${program.id}|${r.id}`, a);
    }
  }
  const open = (k) => { const a = left.get(k); return !a || (a.count != null && a.count > 0) || (a.credits != null && a.credits > 0); };
  const free = new Set(exempt || []), out = [];
  let credits = 0;
  for (const s of rankSuggestions(suggestions)) {
    const c = s.course, cr = Number(c.credit) || 0, counted = free.has(c.id) ? 0 : cr;
    const keys = [...new Set((s.reasons || []).map((r) => `${r.program}|${r.row}`))];
    if (!keys.some(open)) continue; // 채우는 줄이 다 찼다
    if (credits + counted > cap || !fits([...out, c])) continue;
    out.push(c);
    credits += counted;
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

/** offers.json → 과목 번호 → { grade(편람 학년, 모르면 null), years: { 1: [열린 해…], 2: [...], S: [...], W: [...] }, last(자료 끝 해), cls(편람 교과구분) } | null.
 *  S, W 는 여름학기와 겨울학기(update175, 과목 칸의 다섯째와 여섯째 비트. 없으면 빈 목록).
 *  돌려준 함수에 years([첫 해, 끝 해])와 source(출처 글)도 붙는다(roadmapSources) */
export function offerTable(offers) {
  const y0 = offers && offers.years ? Number(offers.years[0]) : 0, last = offers && offers.years ? Number(offers.years[1]) : 0;
  const map = new Map(Object.entries((offers && offers.courses) || {}));
  const memo = new Map();
  const get = (code) => {
    if (memo.has(code)) return memo.get(code);
    const v = map.get(code);
    let out = null;
    if (v) {
      const years = { 1: [], 2: [], S: [], W: [] };
      for (const [h, bits] of [[1, v[1]], [2, v[2]], ["S", v[4]], ["W", v[5]]]) [...String(bits || "")].forEach((b, i) => { if (b === "1") years[h].push(y0 + i); });
      out = { grade: Number(v[0]) || null, years, last, cls: v[3] || null };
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
 * tracks.json 의 선이수(prereqs: [{ source, programs: { 과정 id: { 뒤 과목: [{ code, kind, from }] } } }], update178. 학과 이수체계도의 화살표, scripts/roadmap_tracks.py)
 * → 고른 과정(pids)들의 Map(뒤 과목 → [{ code, kind: "required" | "recommended", from }]). 열쇠는 sameCourse 로 맞춘 번호다. from('2028-1')은 그 학기부터 필수라는 뜻.
 * 같은 화살표가 두 과정에 있으면 필수 쪽
 */
export function trackPrereqs(tracks, pids, sameCourse = (c) => c) {
  const out = new Map();
  for (const { programs } of (tracks && tracks.prereqs) || []) for (const pid of new Set(pids || [])) {
    for (const [code, list] of Object.entries((programs && programs[pid]) || {})) {
      const k = sameCourse(code), have = out.get(k) || [];
      for (const p of list) {
        const at = have.findIndex((x) => sameCourse(x.code) === sameCourse(p.code));
        if (at < 0) have.push(p); else if (p.kind === "required" && have[at].kind !== "required") have[at] = p;
      }
      out.set(k, have);
    }
  }
  return out;
}

/**
 * 로드맵 자료 출처 줄(법무 12/3: 로드맵 맨 아래 출처 줄, 정보 화면 자료 출처, data/README 에 둘 다. update172).
 * offers: offers.json 이나 offerTable 결과, tracks: tracks.json(또는 그 programs. 없거나 비면 그 줄 없음).
 * pids: 고른 과정 id 들이면 그 과정이 든 권장 학기 자료만(없으면 다). 권장 학기 자료가 여럿이면 줄도 여럿(update178).
 * 선이수를 옮긴 학과 안내(tracks.prereqs)가 있으면 그 줄도, 권장 학기와 같은 문서면 한 줄로(update178, 라이팅 12/15).
 * → [{ key: "tracks", text: "권장 이수 학기: 서울대학교 교과과정(2024학년도 기준) 전공별 교과목(학사)의 이수표준형태" },
 *    { key: "tracks", text: "권장 이수 학기와 선이수: 서울대학교 화학생물공학부 홈페이지 교과과정 이수체계도(2026)" },
 *    { key: "prereqs", text: "선이수: 서울대학교 농업생명과학대학 학생회 전공로드맵(각 전공 사무실 검토, 2025년 1월)" },
 *    { key: "offers", text: "개설 학기와 권장 학년: 서울대학교 수강편람(2021~2026학년도)" }]
 */
export function roadmapSources(offers, tracks, pids = null) {
  const out = [], mine = (t) => !pids || pids.some((p) => (t.programs || {})[p]);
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
 * 그 해 그 학기(half 1, 2, 계절학기 'S', 'W')에 열릴 것 같은가. 자료 끝 해까지 3해(2026 이면 2024~2026) 안에 그 학기에 열린 적이 있으면 열린다고 본다.
 * 그 3해 안에 해를 걸러 열렸으면(열린 해가 둘 이상이고 사이가 모두 2) 같은 홀짝 해에만(격년).
 * 돌려주는 것: { open, biennial }
 */
const recentYears = (offer, half) => (offer ? (offer.years[half] || []).filter((y) => y >= offer.last - 2) : []);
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

/** 처음 고르는 목표 학기: 4학년 2학기. 학년(grade, 그 학년인 해 gradeYear. 학과와 학번에 넣은 값)을 알면 그 학년으로, 모르면 학번(입학 연도 + 3 의 2학기)으로 센다.
 *  그 학기가 이미 지났으면 첫 학기 */
const yearOf = (y) => (y == null || y === "" || !Number.isFinite(Number(y)) ? null : Number(y));
const gradeYearOf = (grade, gradeYear) => (Number.isInteger(Number(grade)) && Number(grade) >= 1 && yearOf(gradeYear) != null ? [Number(grade), yearOf(gradeYear)] : null);
export function defaultRoadmapTarget(entryYear, from, { grade = null, gradeYear = null } = {}) {
  const gy = gradeYearOf(grade, gradeYear);
  const y = gy ? gy[1] + (4 - gy[0]) : yearOf(entryYear) != null ? yearOf(entryYear) + 3 : null;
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

/** 과/와: 끝 글자 받침(숫자는 읽는 소리로 2, 4, 5, 9 는 받침 없음. 로마자는 L, M, N, R 만 받침) */
export function josaGwa(word) {
  const s = String(word || "").replace(/[\s)\]>」』"'.]+$/u, "");
  const ch = s.charAt(s.length - 1);
  const k = ch.charCodeAt(0) - 0xac00;
  if (k >= 0 && k < 11172) return k % 28 === 0 ? "와" : "과";
  if (/[0-9]/.test(ch)) return /[2459]/.test(ch) ? "와" : "과";
  return /[lmnrLMNR]/.test(ch) ? "과" : "와";
}

// 못 넣은 까닭 글(디자인 179판 ②, 글은 라이팅 검수). clash 는 겹치는 과목 이름을 넣는다
const RM_REASON = {
  not_offered: () => "남은 학기에 열리지 않아요", no_term: () => "남은 학기에 열리지 않아요",
  prereq: () => "선이수 과목을 먼저 수강할 학기가 모자라요", full: () => "학기당 최대 학점까지 다 찼어요", // 라이팅 12/3 '들을' → '수강할', '넣을 자리'는 자리 이름과 겹쳐 읽혀서
  clash: (w) => (w ? `${w}${josaGwa(w)} 시간이 겹쳐요` : "다른 과목과 시간이 겹쳐요"),
};

/**
 * 로드맵에 넣을 영어 과목 차례(update172): 줄의 TEPS 구간(row.teps)과 영어 분야 남은 과목 수로.
 * 이미 제대로 들은(수강부적격이 아닌) 가장 높은 단계 다음부터, 처음이면 구간의 첫 단계(영어 요건은 FROM_LEVEL 부터 센다). 기초영어 구간에서 기초영어를 안 들었으면 기초영어 먼저(counted false).
 * 같은 단계 과목이 여럿(대학영어 2 둘, 고급영어 일곱)이면 아직 안 들은 첫 과목을 넣고 options 에 고를 수 있는 것.
 * → [{ code, name, credits, level, options, counted, group }]. 구간을 모르거나 영어 분야가 다 찼으면 []
 */
function englishSteps(r, taken, same) {
  const band = r.teps && r.teps.band;
  const eg = (r.groups || []).find((g) => g.english && g.value && g.value.kind !== "off");
  if (!Number.isInteger(band) || !eg || eg.value.kind !== "left") return [];
  const need = eg.value.unit === "과목" ? Number(eg.value.left) || 0 : 1;
  if (need <= 0) return [];
  const bad = new Set((r.ineligible || []).map((x) => same(x.code)));
  const done = ENGLISH_COURSES.filter(([lv, a, b]) => [a, b].some((c) => taken.has(same(c)) && !bad.has(same(c)))).map(([lv]) => lv);
  const top = done.length ? Math.max(...done) : -1;
  const out = [];
  const pick = (lv, counted) => {
    const all = ENGLISH_COURSES.filter(([l]) => l === lv);
    const open = all.filter(([, a, b]) => !taken.has(same(a)) && !taken.has(same(b)) && !out.some((x) => x.code === a));
    const [l, code, , name] = open[0] || all[0];
    out.push({ code, name, credits: l === 0 ? 2 : 3, level: l, options: open.map(([, c]) => c), counted, group: eg.name || "영어" });
  };
  if (band === 0 && top < 0) pick(0, false);
  let lv = Math.max(FROM_LEVEL[band], top + 1);
  for (let i = 0; i < need; i++) pick(Math.min(lv++, 3), true);
  return out;
}

const RM_SLOT = 3; // 교양 자리, 일반선택 자리 한 칸 학점

/**
 * 로드맵. picks = [{ program, version, role, rows }](rows = evaluateProgram 결과, 첫째가 주전공).
 * opts:
 *  - from, to: 첫 학기와 목표 학기('2027-1', '2028-2'). 정규 학기만
 *  - seasonal: 계절학기도 쓴다(update175, 사용자 12/3 '계절학기도 넣어줘야 함'). 정규 학기에 못 넣는 과목과 자리만 계절학기에(학기당 seasonCap, 기본 9.
 *    common.json seasonal). 학기 목록은 roadmapTerms(목표 학기 바로 뒤 계절학기까지, now 를 주면 첫 학기 바로 앞 계절학기도). 과목도 자리도 없는 계절학기는 돌려주지 않는다
 *  - now: 지금 학기(seasonal 일 때 첫 학기 앞 계절학기를 넣을지), today: 한국 날짜와 calendar(calendar.json): 그 계절학기 수강신청이 끝났으면 넣지 않는다(seasonOpen, update177)
 *  - entryYear: 학번(몇 학년 몇 학기). 없으면 학년을 모른다. gradeAt { year, grade }(그 해의 학년, 학과와 학번에 넣은 값)가 있으면 학년은 그것으로 센다(roadmapTermGrade)
 *  - offers: offerTable(offers.json) 결과
 *  - basis: { 1: 편람 과목(parseCourses), 2: ..., S: ..., W: ... } 작년 같은 학기 편람. 과목 이름, 학점, 교과구분, 전선 후보(1, 2학기만), 시간 겹침에 쓴다
 *  - fits(courses, half): 그 학기 과목들(편람 과목)로 시간표가 하나라도 나오나(앱: engine.countFeasible(cs, { limit: 1 }).count > 0)
 *  - cap: 학기 최대 학점(기본 18), exempt: 상한 밖 과목 번호(term_limit.exempt_codes)
 *  - earned: 지금까지 얻은 학점(creditSummary total), total: 졸업 학점(없으면 주전공 판 credits.grad, 그것도 없으면 130)
 *  - tracks: tracks.json({ source, programs: { 과정 id: { 과목 번호: ['2-1', '2-2' …] } }, more, prereqs }) 이나 그 programs. 교과과정 이수표준형태와
 *    학과 안내(more, update178)의 권장 학년과 학기(scripts/roadmap_tracks.py). 있으면 편람 학년보다 먼저 쓴다. 선이수(prereqs)도 여기 들어 있다
 *  - prereqs: Map(과목 → [{ code, kind: "required" | "recommended", from }]) 선이수. 없으면 tracks 의 것(trackPrereqs). 필수는 앞 과목 다음 학기 뒤에만 넣고(못 넣으면
 *    left 의 'prereq'), 권장과 아직 시행 전인 필수(from 앞 학기)는 되도록 뒤에 넣되 자리가 없으면 어긴다(update178)
 *  - actual: { 학기: 편람 과목 } 이미 나온 그 학기 편람(다음 학기 편람이 나왔을 때). 그 학기는 그 편람에 있는 과목만 열리고 시간도 그 편람으로
 *  - taken: 들은 과목 번호(같은 과목 묶음 기준. 선이수 확인)
 *  - sameCourse
 * 돌려주는 것:
 *  { terms: [{ term, nth, grade, half(1, 2, 계절학기는 'S', 'W'), seasonal(계절학기면 true), courses: [{ code, name, credits, cls, why: [{ program, row, name }], label, tags, kind, only, biennial, timeUnknown, after }],
 *              slots: [{ kind: "ge" | "major" | "free", program, row, name, credits, count, options }], credits }],
 *    left: [{ code, name, credits, why: [...], label, kind, reason: "not_offered" | "no_term" | "prereq" | "full" | "clash", reasonText, with }],
 *    (kind: required 다 들어야 하는 줄, choice 몇 중 몇 줄에서 고름, elective 전공 학점을 채우려 고른 전선. 화면은 elective 를 '전선 n학점'처럼 묶어도 된다)
 *    slotsLeft: { ge, major, free } 넣지 못한 자리 학점, notes: [{ program, row, name, reason }], target: 학기 목표 학점, counts: { total, placed } (과목 줄 수),
 *    sources: roadmapSources 줄(고른 과정에 이수표준형태가 없으면 편람 줄만),
 *    ok: 목표 학기(와 바로 뒤 계절학기)까지 다 넣었나(넣지 못한 과목도 자리도 없다. update175, 사용자 12/3 '목표까지 졸업 못하면 졸업 못한다는 것도 알려줘야 해'),
 *    short: { courses: 넣지 못한 과목 수, credits: 넣지 못한 과목과 자리 학점 } }. 목표를 늦추면 되는지는 earliestRoadmapTarget
 *  after: 로드맵에서 이 과목보다 앞 학기에 있거나 이미 수강한 선이수 과목 번호(권장도. 이미지의 화살표. update178 부터 뒤에 놓인 것은 뺀다)
 *  label: 채우는 요건 이름(주전공 줄이면 줄 이름만, 다른 과정이면 '과정 이름 줄 이름'), tags: '1학기만', '2학기만'(격년이면 '격년 1학기', '격년 2학기',
 *    두 학기 다 격년이면 '격년'), '선이수 OO', 끝에 '시간 미정'(그 학기 시간을 보는 편람에 없는 과목)(디자인 179, 180판, 글은 라이팅 12/3). options: 같은 단계 영어처럼 고를 수 있는 과목
 *  with: clash 일 때 그 학기에 먼저 넣은 과목 가운데 이 과목과 둘만으로도 시간표가 안 나오는 과목 이름(없으면 null)
 */
export function planRoadmap(picks, opts = {}) {
  const same = opts.sameCourse || ((c) => c);
  const offerOf = opts.offers || (() => null);
  const cap = Number(opts.cap) || 18;
  const free = new Set(opts.exempt || []);
  const prereqs = opts.prereqs || trackPrereqs(opts.tracks, (picks || []).map((p) => p.program && p.program.id), same);
  const taken = new Set([...(opts.taken || [])].map(same));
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
    for (const pid of pids.length ? pids : [...tracks.keys()]) for (const k of (tracks.get(pid) || new Map()).get(same(code)) || []) {
      const m = /^(\d)-(1|2)$/.exec(k);
      if (m && !out.some((x) => x.g === Number(m[1]) && x.h === Number(m[2]))) out.push({ g: Number(m[1]), h: Number(m[2]) });
    }
    return out.sort((a, b) => a.g - b.g || a.h - b.h);
  };
  // 그 학기 편람이 이미 나왔으면(actual: { 학기: 편람 과목 }, 디자인 180판) 그 학기는 그 편람으로: 거기 없는 과목은 그 학기에 안 열린다
  const actual = new Map(Object.entries(opts.actual || {}).map(([term, cs]) => [term, new Map((cs || []).map((c) => [same(c.id), c]))]));
  const seasonCap = Number(opts.seasonCap) || 9; // 계절수업 신청 학점(하계, 동계 모두 9. update175)
  const terms = roadmapTerms(opts.from, opts.to, { now: opts.now || null, seasonal: Boolean(opts.seasonal), today: opts.today || null, calendar: opts.calendar || null }).map((term) => {
    const h = term.slice(5), seasonal = h === "S" || h === "W";
    const { nth, grade } = roadmapTermGrade(term, { entryYear: opts.entryYear, gradeAt: opts.gradeAt || null });
    return { term, year: Number(term.slice(0, 4)), half: seasonal ? h : Number(h), seasonal, cap: seasonal ? seasonCap : cap, nth, grade,
      courses: [], slots: [], credits: 0, book: actual.get(term) || null };
  });
  const regIdx = terms.map((t, i) => i).filter((i) => !terms[i].seasonal), seaIdx = terms.map((t, i) => i).filter((i) => terms[i].seasonal);
  const byCode = { 1: new Map(), 2: new Map(), S: new Map(), W: new Map() };
  for (const h of [1, 2, "S", "W"]) for (const c of basis[h] || []) byCode[h].set(same(c.id), c);
  const bookOf = (t) => t.book || byCode[t.half]; // 그 학기 시간을 보는 편람
  const info = (code, fallback = {}) => {
    const fromBook = [...actual.values()].map((m) => m.get(same(code))).find(Boolean);
    const c = fromBook || [1, 2, "S", "W"].map((h) => byCode[h].get(same(code))).find(Boolean), o = offerOf(code);
    return { name: (c && c.name) || fallback.name || code, credits: Number((c && c.credit) ?? fallback.credits) || 0, cls: (c && c.cls) || fallback.cls || (o && o.cls) || null };
  };

  // 요건에 적힌 번호 → 지금 열리는 번호(update178). 적힌 번호가 편람 자료의 끝 해에 안 열렸으면 그 줄의 대체 번호(alt_codes), 그다음 번호가 바뀐 짝에서 찾는다.
  // 옛 번호로 보면 안 열리는 과목이 되거나(역학 1, 양자물리 1: 2024년에 번호가 바뀜) 옛 과목의 학기에 놓인다(물질 및 에너지 수지는 1학기, 대신 듣는 화학생물공학의 이해는 2학기)
  const alive = (code) => { const o = offerOf(code); return Boolean(o) && [1, 2, "S", "W"].some((h) => (o.years[h] || []).includes(o.last)); };
  const liveCode = (code, row) => {
    if (alive(code)) return code;
    const own = ((row.courses || []).find((c) => c.code === code) || {}).alt_codes || [], now = same.now && same.now.get(code);
    return [...own, now && now.code, ...(same.group ? same.group(code) : [])].find((c) => c && alive(c)) || code;
  };

  // 1) 남은 줄 → 과목(items), 고를 것(choices), 자리(slots), 알림(notes)
  const items = new Map(); // 같은 과목 열쇠 → { code, name, credits, cls, why, major: Set(과정 id) }
  // tier: 0 다 들어야 하는 줄의 과목, 1 몇 중 몇 줄에서 고른 과목, 2 전공 학점을 채우는 전선. 넣을 자리가 모자라면 0 부터
  const add = (code, why, fallback, majorOf = null, tier = 0) => {
    const k = same(code);
    if (taken.has(k)) return;
    const it = items.get(k) || { code, ...info(code, fallback), why: [], major: new Set(), tier };
    if (!it.why.some((w) => w.program === why.program && w.row === why.row)) it.why.push(why);
    if (majorOf) it.major.add(majorOf);
    it.tier = Math.min(it.tier, tier);
    items.set(k, it);
  };
  const slots = [], notes = [], fills = [], foreignRows = [];
  let geTotal = null;
  for (const { program, version, rows } of picks || []) {
    const defs = new Map(((version && version.requirements) || []).map((r) => [r.id, r]));
    for (const r of rows || []) {
      const d = defs.get(r.id) || {}, why = { program: program.id, row: r.id, name: rowName(r) };
      if (r.state === "check") { notes.push({ ...why, reason: r.reason || null }); continue; }
      if (r.state !== "remaining") continue;
      // 외국어 진행 강좌(update175): 넣을 과목 가운데 외국어로 진행하는 분반이 있는 과목으로 채운다(5). 강의 언어 자료가 없으면 지금처럼 과목이 아닌 요건
      if (d.foreign && typeof d.foreign === "object" && r.foreignLeft) {
        foreignRows.push({ ...why, ...r.foreignLeft, pick: picks.find((p) => p.program === program) || null });
        continue;
      }
      const left = (r.missing || []).map((m) => ({ ...m, code: liveCode(m.code, d) }));
      const major = r.type !== "ge", majorOf = major && !generalRow(d) ? program.id : null; // majorOf: 넣은 과목의 학점이 전공 학점이 되는 과정(generalRow 는 아님)
      if (d.sum && d.sum.of === "ge") { geTotal = { ...why, left: Math.max(0, ((r.need && r.need.credits) || 0) - ((r.have && r.have.credits) || 0)) }; continue; }
      if ((d.sum && d.sum.of === "major") || ((r.type === "double" || r.type === "minor") && !left.length && r.need && r.need.credits != null)) {
        fills.push({ ...why, pick: picks.find((p) => p.program === program), need: Math.max(0, r.need.credits - ((r.have && r.have.credits) || 0)) });
        continue;
      }
      if (left.length) {
        const strength = rowStrength(r);
        if (strength === "need") { for (const m of left) add(m.code, why, m, majorOf); continue; }
        // 몇 중 몇: 전공은 과목을 고르고, 교양은 자리(사용자 12/2)
        const lack = lackOf(r);
        if (!major) {
          const per = Number(left[0].credits) || RM_SLOT, k = Math.max(lack.count, Math.ceil(lack.credits / per));
          for (let i = 0; i < k; i++) slots.push({ kind: "ge", ...why, credits: per, options: left.map((m) => m.code) });
          continue;
        }
        const pickable = left.filter((m) => !taken.has(same(m.code)))
          .map((m) => ({ m, o: offerOf(m.code) }))
          .sort((a, b) => Number(Boolean(a.m.closed)) - Number(Boolean(b.m.closed)) || Number(!a.o) - Number(!b.o) || (a.o && b.o ? (a.o.grade || 9) - (b.o.grade || 9) : 0) || String(a.m.code).localeCompare(String(b.m.code)));
        for (const { m } of pickable) {
          if (lack.count <= 0 && lack.credits <= 0) break;
          add(m.code, why, m, majorOf, 1);
          lack.count -= 1;
          lack.credits -= Number(m.credits) || RM_SLOT;
        }
        continue;
      }
      if (r.type === "ge") {
        const unit = r.short ? r.short.unit : "학점";
        let n = r.short ? r.short.left : 0;
        // 영어(update172, 프론트엔드 12/3 '로드맵이 영어를 넣을 때도 같은 차례인지'): 입학 때 TEPS 구간을 알고 영어 분야가 남았으면
        // 그 단계부터 한 단계씩 과목으로 넣는다(기초영어 구간은 기초영어 먼저). 앞 단계 다음 학기 뒤로(englishIneligible 과 같은 차례). 영어 과목은 외국어 자리 수에서 뺀다
        const eng = englishSteps(r, taken, same);
        let prev = null;
        for (const st of eng) {
          add(st.code, { program: program.id, row: r.id, name: st.group }, { name: st.name, credits: st.credits, cls: "교양" }, null, 0);
          const it = items.get(same(st.code));
          if (it) {
            if (st.options.length > 1) it.options = st.options;
            if (prev && prev.level < st.level) it.chain = [...new Set([...(it.chain || []), same(prev.code)])];
          }
          prev = st;
          if (st.counted && unit === "과목") n -= 1;
        }
        n = Math.max(0, n);
        if (unit === "학점") for (let c = n; c > 0; c -= RM_SLOT) slots.push({ kind: "ge", ...why, credits: Math.min(RM_SLOT, c), options: null });
        else { // 과목 수와 학점을 같이 적은 줄(6과목 20학점)은 학점을 정수로 나눈다: 4, 4, 3, 3, 3, 3(update178. 전에는 3.33…학점씩이라 남은 자리가 '21.333…학점'으로 나왔다)
          const sum = Math.round(n * (r.need && r.need.credits && r.need.count ? r.need.credits / r.need.count : RM_SLOT));
          for (let i = 0; i < n; i++) slots.push({ kind: "ge", ...why, credits: Math.floor(sum / n) + (i < sum % n ? 1 : 0), options: null });
        }
        continue;
      }
      notes.push({ ...why, reason: r.type === "thesis" ? "thesis" : null }); // 과목 목록이 없는 남은 줄(졸업논문 심사 같은 것)
    }
  }
  // 전공 학점 채우기: 그 과정 학과의 전선(작년 편람 두 학기)을 권장 학년 차례로(사용자 12/2 '전선은 과목')
  for (const f of fills) {
    const planned = [...items.values()].filter((it) => it.major.has(f.program)).reduce((s, it) => s + it.credits, 0);
    let need = f.need - planned;
    if (need <= 0 || !f.pick) continue;
    const pool = new Map();
    for (const h of [1, 2]) for (const c of basis[h] || []) {
      const k = same(c.id);
      if (c.cls !== "전선" || taken.has(k) || items.has(k) || pool.has(k) || (c.program && c.program !== "학사")) continue;
      if (!isMajorCourse({ code: c.id, cls: c.cls, dept: c.dept, key: k }, f.pick.program, f.pick.version, same)) continue;
      pool.set(k, c);
    }
    // 차례: 그 과정 학과가 연 과목 → 남은 학기 학년 안의 권장 학년(낮은 것부터) → 그 밖 → 번호. 다른 줄 목록에 걸린 과목(공학개론 같은 것)은 뒤로
    const own = new Set(f.pick.program.depts || []), listed = requirementCodes(f.pick.version, false, true);
    const lo = terms.length && terms[0].grade ? terms[0].grade : 1, hi = terms.length && terms[terms.length - 1].grade ? terms[terms.length - 1].grade : 4;
    // 이수표준형태에 있는 과목이 맨 앞(그 칸의 학년이 남은 학기 안이면 더 앞)
    const rank = (x) => {
      const tr = trackOf(x.c.id, [f.program]), g = tr.length ? tr[0].g : (x.o && x.o.grade) || 9;
      return [tr.length ? 0 : 1, own.has(x.c.dept) ? 0 : 1, listed.has(x.c.id) ? 1 : 0, g >= lo && g <= hi ? 0 : 1, g];
    };
    const ranked = [...pool.values()].map((c) => ({ c, o: offerOf(c.id) })).map((x) => ({ ...x, r: rank(x) }))
      .sort((a, b) => a.r[0] - b.r[0] || a.r[1] - b.r[1] || a.r[2] - b.r[2] || a.r[3] - b.r[3] || a.r[4] - b.r[4] || String(a.c.id).localeCompare(String(b.c.id)));
    for (const { c } of ranked) {
      if (need <= 0) break;
      add(c.id, { program: f.program, row: f.row, name: f.name }, { name: c.name, credits: c.credit, cls: c.cls }, f.program, 2);
      need -= Number(c.credit) || 0;
    }
    if (need > 0) for (let c = need; c > 0; c -= RM_SLOT) slots.push({ kind: "major", program: f.program, row: f.row, name: f.name, credits: Math.min(RM_SLOT, c), options: null });
  }

  // 2) 과목마다 넣을 수 있는 학기(열리는 학기와 해), 권장 학년, 선이수
  const list = [...items.values()];
  const keyOf = (it) => same(it.code);
  const index = new Map(list.map((it, i) => [keyOf(it), i]));
  for (const it of list) {
    const o = offerOf(it.code);
    it.offer = o;
    it.track = trackOf(it.code, [...new Set(it.why.map((w) => w.program))]);
    it.grade = it.track.length ? it.track[0].g : o ? o.grade : null;
    it.allowed = terms.map((t, i) => ({ i, open: t.book ? t.book.has(keyOf(it)) : offeredIn(o, t.year, t.half).open })).filter((x) => x.open).map((x) => x.i);
    const halves = new Set([1, 2].filter((h) => recentYears(o, h).length));
    it.only = halves.size === 1 ? [...halves][0] : null;
    const bi = (h) => { const ys = recentYears(o, h); return ys.length >= 2 && ys.slice(1).every((y, k) => y - ys[k] === 2); };
    it.biennial = it.only ? bi(it.only) : halves.size === 2 && bi(1) && bi(2); // 한 학기는 해마다 열리면 격년이 아니다
    const pre = (prereqs.get(it.code) || prereqs.get(keyOf(it)) || []).filter((p) => same(p.code) !== keyOf(it));
    const inPlan = pre.filter((p) => !taken.has(same(p.code)) && index.has(same(p.code))).map((p) => ({ j: index.get(same(p.code)), must: p.kind === "required", from: p.from || null }));
    it.req = inPlan.filter((p) => p.must && !p.from).map((p) => p.j); // 앞 과목 다음 학기 뒤에만
    it.later = inPlan.filter((p) => p.must && p.from); // 그 학기(from)부터 필수
    it.soft = opts.softPrereqs === false ? [] : inPlan.filter((p) => !p.must || p.from).map((p) => p.j); // 되도록 앞 과목 다음 학기 뒤에
    for (const k of it.chain || []) if (index.has(k) && !it.req.includes(index.get(k))) it.req.push(index.get(k)); // 영어 단계 차례
    it.after = pre.map((p) => p.code);
  }
  // 번호가 이어지는 과목(유기화학 1 → 유기화학 2, 생화학 1: … → 생화학 2: …)은 앞 번호 다음 학기 뒤로. 앞 번호를 이미 들었으면 묶지 않는다
  const series = (name) => { const m = /^(.*?\S)\s*(\d)(?:\s*:.*)?$/.exec(String(name || "").trim()); return m ? [m[1], Number(m[2])] : null; };
  const bySeries = new Map();
  list.forEach((it, i) => { const sr = series(it.name); if (sr) bySeries.set(`${sr[0]}|${sr[1]}`, i); });
  list.forEach((it) => {
    const sr = series(it.name), j = sr && bySeries.get(`${sr[0]}|${sr[1] - 1}`);
    if (j != null && !it.req.includes(j)) { it.req.push(j); it.after = [...new Set([...it.after, list[j].code])]; }
  });
  // 늦어도 넣어야 하는 학기(선이수로 뒤에 올 과목이 있으면 그보다 앞): 뒤에서부터
  const latest = list.map((it) => (it.allowed.length ? it.allowed[it.allowed.length - 1] : -1));
  for (let pass = 0; pass < list.length; pass++) {
    let changed = false;
    list.forEach((it, i) => {
      for (const j of it.req) {
        const lim = latest[i] - 1, ok = list[j].allowed.filter((x) => x <= lim);
        const v = ok.length ? ok[ok.length - 1] : -1;
        if (v >= 0 && v < latest[j]) { latest[j] = v; changed = true; } // 못 맞추면 선이수 과목은 그대로 두고 뒤 과목이 'prereq' 가 된다
      }
    });
    if (!changed) break;
  }
  // 권장 선이수까지 지키려면(update178): 뒤 과목이 들어갈 자리를 남기는 늦은 끝(softLatest)과, 앞 과목이 먼저 들어갈 자리를 남기는 이른 끝(softFirst)
  const softLatest = latest.slice(), softFirst = list.map((it) => it.allowed[0] ?? -1);
  const softEdges = list.flatMap((it, i) => [...new Set([...it.req, ...it.soft])].map((j) => [j, i])); // [앞, 뒤]
  for (let pass = 0; pass < list.length; pass++) {
    let changed = false;
    for (const [j, i] of softEdges) {
      const back = list[j].allowed.filter((x) => x < softLatest[i]).pop(), next = list[i].allowed.find((x) => x > softFirst[j]);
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
    const reg = it.allowed.filter((i) => !terms[i].seasonal);
    if (!reg.length) return it.allowed[0] ?? -1;
    if (it.track.length) {
      const exact = reg.find((i) => it.track.some((x) => terms[i].grade === x.g && terms[i].half === x.h));
      if (exact != null) return exact;
      const later = reg.find((i) => terms[i].grade != null && it.track.some((x) => terms[i].grade >= x.g && terms[i].half === x.h));
      if (later != null) return later;
    }
    if (!it.grade) return reg[0];
    const at = reg.find((i) => terms[i].grade != null && terms[i].grade >= it.grade);
    return at ?? reg[0];
  };

  // 3) 넣기: 선이수가 앞인 차례 → 넣을 수 있는 학기가 적은 것 → 늦어도 학기가 이른 것 → 권장 학년
  const depth = list.map(() => 0);
  for (let pass = 0; pass < list.length; pass++) {
    let changed = false;
    list.forEach((it, i) => { for (const j of [...it.req, ...it.later.map((p) => p.j)]) if (depth[i] < depth[j] + 1) { depth[i] = depth[j] + 1; changed = true; } });
    if (!changed) break;
  }
  const tier = list.map((it) => it.tier); // 선이수 과목은 그 과목을 쓰는 과목의 차례를 따른다
  for (let pass = 0; pass < list.length; pass++) {
    let changed = false;
    list.forEach((it, i) => { for (const j of [...it.req, ...it.later.map((p) => p.j)]) if (tier[j] > tier[i]) { tier[j] = tier[i]; changed = true; } });
    if (!changed) break;
  }
  const softDepth = list.map(() => 0); // 권장 선이수까지 넣은 차례(같은 tier 안에서, update178)
  for (let pass = 0; pass < list.length; pass++) {
    let changed = false;
    for (const [j, i] of softEdges) if (tier[i] === tier[j] && softDepth[i] < softDepth[j] + 1) { softDepth[i] = softDepth[j] + 1; changed = true; }
    if (!changed) break;
  }
  const main = picks && picks[0] ? picks[0].program.id : null, side = (it) => (it.why.some((w) => w.program === main) ? 0 : 1); // 같은 차례면 주전공 과목부터
  const regCount = list.map((it) => it.allowed.filter((i) => !terms[i].seasonal).length); // 계절학기는 넘칠 때만이라 차례는 정규 학기 수로
  const order = list.map((it, i) => i).sort((a, b) => tier[a] - tier[b] || depth[a] - depth[b] || regCount[a] - regCount[b] || softDepth[a] - softDepth[b]
    || latest[a] - latest[b] || side(list[a]) - side(list[b]) || (list[a].grade || 9) - (list[b].grade || 9) || String(list[a].code).localeCompare(String(list[b].code)));
  const placed = list.map(() => -1);
  const counted = (it) => (free.has(it.code) ? 0 : it.credits);
  const left = [];
  let clashWith = null; // 마지막 clash 에서 둘만으로도 안 되는 과목 이름
  const tryAt = (it, i, lim = cap) => {
    const t = terms[i];
    if (t.credits + counted(it) > lim) return "full";
    const c = bookOf(t).get(keyOf(it));
    if (c) {
      const others = t.courses.map((x) => bookOf(t).get(same(x.code))).filter(Boolean);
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
    const w = why.find((x) => x.program === main) || why[0];
    if (!w) return null;
    return w.program === main || !w.program ? w.name : `${progName.get(w.program)} ${w.name}`;
  };
  // 과목도 학기 목표 학점 안의 학기부터(update172, 프론트엔드 12/3 '목표를 늦추면 과목은 앞 장에 몰리고 6학년 2학기는 0학점'): 목표 학점은 넣을 것 모두
  // (과목, 자리, 교양 총 학점에 모자란 교양 자리, 졸업 학점까지의 일반선택 자리) ÷ 학기 수(상한 안). 목표 안에 넣을 학기가 없으면 상한 안에서 찾는다
  const gradCredits = Number(opts.total) || (picks && picks[0] && picks[0].version && picks[0].version.credits && picks[0].version.credits.grad) || 130;
  const slotSum0 = slots.reduce((s, x) => s + x.credits, 0);
  const geSlots0 = slots.filter((x) => x.kind === "ge").reduce((s, x) => s + x.credits, 0);
  const geItems = list.filter((it) => it.cls === "교양").reduce((s, it) => s + it.credits, 0);
  const geExtra0 = geTotal && geTotal.left > geSlots0 + geItems ? geTotal.left - geSlots0 - geItems : 0;
  const allCredits = list.reduce((s, it) => s + it.credits, 0);
  const free0 = Math.max(0, gradCredits - (Number(opts.earned) || 0) - allCredits - slotSum0 - geExtra0);
  const load = list.reduce((s, it) => s + counted(it), 0) + slotSum0 + geExtra0 + free0;
  const goal = regIdx.length ? Math.min(cap, Math.max(1, Math.ceil(load / regIdx.length))) : cap; // 계절학기는 넘칠 때만이라 정규 학기 수로 나눈다
  for (const n of order) {
    const it = list[n];
    const base = { code: it.code, name: it.name, credits: it.credits, cls: it.cls, why: it.why, label: labelOf(it.why), kind: ["required", "choice", "elective"][it.tier] };
    const miss = (reason, w = null) => left.push({ ...base, reason, reasonText: RM_REASON[reason](w), with: w });
    if (!it.allowed.length) { miss(!recentYears(it.offer, 1).length && !recentYears(it.offer, 2).length ? "not_offered" : "no_term"); continue; }
    const after = Math.max(-1, ...it.req.map((j) => placed[j]));
    const since = (i) => it.later.filter((p) => termOrder(terms[i].term) >= termOrder(p.from)); // 그 학기에 이미 필수가 된 선이수
    const open = it.allowed.filter((i) => i > after && i <= latest[n] && since(i).every((p) => placed[p.j] >= 0 && placed[p.j] < i));
    if (it.req.some((j) => placed[j] < 0) || latest[n] < 0 || !open.length) { miss("prereq"); continue; }
    // 권장 선이수를 지키는 학기부터(앞 과목 뒤, 먼저 넣은 뒤 과목 앞), 없으면 나머지(update178)
    const lo = Math.max(after, ...it.soft.map((j) => placed[j])), hi = Math.min(softLatest[n], ...followers[n].map((k) => (placed[k] < 0 ? terms.length : placed[k] - 1)));
    const nice = (i) => i > lo && i <= hi && i >= softFirst[n];
    const rank = (idx, from) => { const want = Math.max(prefer(it), from + 1); return idx.sort((a, b) => (a >= want ? 0 : 1) - (b >= want ? 0 : 1) || (a >= want ? a - b : b - a)); };
    const groups = [rank(open.filter(nice), lo), rank(open.filter((i) => !nice(i)), after)].filter((g) => g.length), ranked = groups.flat();
    let why = null, at = -1;
    clashWith = null;
    for (const g of groups) {
      for (const lim of goal < cap ? [goal, cap] : [cap]) {
        for (const i of g.filter((x) => !terms[x].seasonal)) {
          const r = tryAt(it, i, lim);
          if (!r) { at = i; break; }
          if (lim === cap) why = why === "clash" ? why : r;
        }
        if (at >= 0) break;
      }
      if (at >= 0) break;
    }
    // 정규 학기에 못 넣으면 계절학기(update175, 학기당 seasonCap)
    if (at < 0) for (const i of ranked.filter((x) => terms[x].seasonal)) {
      const r = tryAt(it, i, terms[i].cap);
      if (!r) { at = i; break; }
      why = why === "clash" ? why : r;
    }
    if (at < 0) { miss(why || "full", why === "clash" ? clashWith : null); continue; }
    placed[n] = at;
    const t = terms[at];
    // 태그(디자인 179, 180판): 열리는 때 → 선이수(로드맵 안에서 앞에 둔 것만) → 시간. 글은 라이팅 12/3(명사구, 6자 안: '1학기만', '격년 1학기', '격년', '시간 미정')
    const timeUnknown = !bookOf(t).has(keyOf(it));
    const when = it.biennial ? (it.only ? `격년 ${it.only}학기` : "격년") : it.only ? `${it.only}학기만` : null;
    const tags = [...(when ? [when] : []), ...[...it.req, ...since(at).map((p) => p.j)].map((j) => `선이수 ${list[j].name}`), ...(timeUnknown ? ["시간 미정"] : [])];
    t.courses.push({ ...base, tags, only: it.only, biennial: it.biennial, timeUnknown, after: it.after, ...(it.options ? { options: it.options } : {}) });
    t.credits += counted(it);
  }
  // after(화살표): 다 넣은 뒤에 앞 학기에 놓인 것과 이미 수강한 것만. 로드맵 안의 과목은 로드맵에 적힌 번호로(옛 번호와 새 번호가 섞여도 짝을 찾게)
  const termOf = new Map(terms.flatMap((t, i) => t.courses.map((c) => [same(c.code), { i, code: c.code }])));
  terms.forEach((t, i) => { for (const c of t.courses) {
    c.after = [...new Set((c.after || []).map((x) => (taken.has(same(x)) ? x : (termOf.get(same(x)) || { i }).i < i ? termOf.get(same(x)).code : null)).filter(Boolean))];
  } });

  // 4) 자리: 교양 총 학점이 영역 자리보다 많으면 남는 만큼 교양 자리, 졸업 학점까지 남는 만큼 일반선택 자리. 학기마다 고르게(목표 학점까지), 교양은 앞 학기부터
  const planned = terms.reduce((s, t) => s + t.courses.reduce((x, c) => x + c.credits, 0), 0);
  const demanded = list.reduce((s, it) => s + it.credits, 0); // 못 넣은 과목도 센다(그 자리를 일반선택으로 메우지 않는다)
  const geSlots = slots.filter((s) => s.kind === "ge").reduce((s, x) => s + x.credits, 0);
  const geCourses = terms.reduce((s, t) => s + t.courses.filter((c) => c.cls === "교양").reduce((x, c) => x + c.credits, 0), 0);
  if (geTotal && geTotal.left > geSlots + geCourses) {
    for (let c = geTotal.left - geSlots - geCourses; c > 0; c -= RM_SLOT) slots.push({ kind: "ge", program: geTotal.program, row: geTotal.row, name: geTotal.name, credits: Math.min(RM_SLOT, c), options: null });
  }
  const grad = Number(opts.total) || (picks && picks[0] && picks[0].version && picks[0].version.credits && picks[0].version.credits.grad) || 130;
  const slotSum = slots.reduce((s, x) => s + x.credits, 0);
  const rest = grad - (Number(opts.earned) || 0) - demanded - slotSum;
  for (let c = rest; c > 0; c -= RM_SLOT) slots.push({ kind: "free", program: null, row: null, name: null, credits: Math.min(RM_SLOT, c), options: null });
  const all = planned + slots.reduce((s, x) => s + x.credits, 0);
  const target = regIdx.length ? Math.min(cap, Math.ceil(all / regIdx.length)) : 0;
  const slotsLeft = { ge: 0, major: 0, free: 0 }; // 못 넣은 자리 학점(종류마다, 디자인 180판 ④)
  const kindOrder = { ge: 0, major: 1, free: 2 };
  for (const s of [...slots].sort((a, b) => kindOrder[a.kind] - kindOrder[b.kind])) {
    const fit = (idx, lim = null) => idx.filter((i) => terms[i].credits + s.credits <= (lim ?? terms[i].cap));
    const under = fit(regIdx, target), regRoom = under.length ? under : fit(regIdx, cap);
    const room = regRoom.length ? regRoom : fit(seaIdx); // 정규 학기에 자리가 없으면 계절학기(update175)
    if (!room.length) { slotsLeft[s.kind] += s.credits; continue; }
    const i = s.kind === "ge" ? room[0] : room.sort((a, b) => terms[a].credits - terms[b].credits || a - b)[0];
    terms[i].slots.push(s);
    terms[i].credits += s.credits;
  }
  const counts0 = { total: list.length, placed: placed.filter((x) => x >= 0).length };
  // 5) 외국어 진행 강좌(update175, 사용자 12/3 '이건 수강하는 과목 중에 외국어 강좌가 있으면 채워지는 건데 왜 확인을 못하냐. 이것도 되게 해줘'):
  // 강의 언어(opts.lectureLang, lecture_lang.json)로 그 학기(없으면 같은 학기의 가장 최근 편람)에 외국어로 진행한 분반이 있는 과목을 고른다.
  // 전공 조건(major_count)부터: ① 넣은 과목 가운데 그 과정 전공 ② 모자라면 그 과정 전공 과목을 새로 넣는다(전공 자리나 일반선택 자리를 바꾸고, 없으면 학기 상한 안에서 더함,
  // kind 'foreign'). 그다음 남은 수: ③ 넣은 과목 아무거나 ④ 고를 목록이 있는 교양 자리를 그 목록의 외국어 분반 과목으로(kind 'choice') ⑤ 일반선택 자리를 이 줄의 자리로
  // 표시(slot.foreign 'any' | '영어', name 은 줄 이름). 과목은 그 분반만으로 시간표가 나와야 하고, tags 에 '외국어 진행'(영어만 세는 줄은 '영어 진행'),
  // foreign: { secs: 분반 번호, lang }. 다 못 채우면 foreignLeft 와 notes(지금처럼 과목이 아닌 요건)
  const foreignLeft = [];
  const LL = opts.lectureLang && opts.lectureLang.terms ? opts.lectureLang.terms : null;
  if (foreignRows.length && !LL) for (const f of foreignRows) notes.push({ program: f.program, row: f.row, name: f.name, reason: null });
  if (foreignRows.length && LL) {
    const llHalf = {};
    for (const k of Object.keys(LL)) {
      const mm = /^(\d{4})-(1|2|S|W)$/.exec(k);
      if (mm && (!llHalf[mm[2]] || termOrder(k) > termOrder(llHalf[mm[2]]))) llHalf[mm[2]] = k;
    }
    const pad = (x) => String(x).padStart(3, "0");
    const secsOf = (code, t, f) => {
      const v = (LL[t.term] || LL[llHalf[String(t.half)]] || {})[code];
      return v ? String(v).split(" ").filter((x) => f.lang !== "영어" || !x.includes(":")).map((x) => pad(x.split(":")[0])) : [];
    };
    const restrict = new Map(); // 학기 → (과목 열쇠 → 고른 분반)
    const asBook = (t, code) => {
      const c = bookOf(t).get(same(code)), r = restrict.get(t.term) && restrict.get(t.term).get(same(code));
      return c && r ? { ...c, sections: c.sections.filter((x) => r.includes(pad(x.no))) } : c;
    };
    // 그 학기에 그 분반만으로 시간표가 나오나(시간을 모르는 과목은 막지 않는다)
    const okIn = (t, code, secs) => {
      const c = bookOf(t).get(same(code));
      if (!c) return true;
      const only = { ...c, sections: c.sections.filter((x) => secs.includes(pad(x.no))) };
      if (!only.sections.length) return false;
      return fits([...t.courses.filter((x) => same(x.code) !== same(code)).map((x) => asBook(t, x.code)).filter(Boolean), only], t.half);
    };
    const deptOf = (code) => {
      for (const m of [...actual.values(), byCode[1], byCode[2], byCode.S, byCode.W]) { const c = m.get(same(code)); if (c) return c.dept; }
      return null;
    };
    const majorOf = (f, c) => Boolean(f.pick) && isMajorCourse({ code: c.code, cls: c.cls, dept: deptOf(c.code), key: same(c.code) }, f.pick.program, f.pick.version, same);
    const skip = (f, name) => (f.exclude || []).some((w) => String(name || "").includes(w));
    const use = (f, c) => {
      f.left -= f.unit === "학점" ? Number(c.credits) || 0 : 1;
      if (f.majorLeft > 0 && majorOf(f, c)) f.majorLeft -= f.majorUnit === "학점" ? Number(c.credits) || 0 : 1;
    };
    const mark = (t, c, f, secs) => {
      const m = restrict.get(t.term) || new Map();
      m.set(same(c.code), secs);
      restrict.set(t.term, m);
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
    const tryPlaced = (f, wantMajor) => {
      const used = usedOf(f);
      for (const t of terms) for (const c of t.courses) {
        if (wantMajor ? f.majorLeft <= 0 : enough(f)) return;
        const k = same(c.code);
        if (used.has(k) || skip(f, c.name) || (wantMajor && !majorOf(f, c))) continue;
        const had = restrict.get(t.term) && restrict.get(t.term).get(k); // 다른 줄이 이미 고른 분반이면(이 줄의 언어에도 맞으면) 그대로 센다
        const mine = secsOf(c.code, t, f), secs = had ? (had.every((x) => mine.includes(x)) ? had : []) : mine;
        if (!secs.length || (!had && !okIn(t, c.code, secs))) continue;
        used.add(k);
        if (had) use(f, c); else mark(t, c, f, secs);
      }
    };
    let added = 0;
    const termsInOrder = () => [...regIdx, ...seaIdx].map((i) => terms[i]);
    const plannedKeys = () => new Set(terms.flatMap((x) => x.courses.map((c) => same(c.code))));
    const fresh = (t, c, f, have) => !taken.has(same(c.id)) && !have.has(same(c.id)) && (!c.program || c.program === "학사") && Number(c.credit) > 0 && !skip(f, c.name)
      && (t.book || offeredIn(offerOf(c.id), t.year, t.half).open);
    /** 자리 j(없으면 -1: 상한 안에서 더함)를 과목 c(편람 과목)로 바꾸고 이 줄에 센다 */
    const putCourse = (t, j, c, f, secs, why2, kind) => {
      const cr = Number(c.credit) || 0;
      const o = offerOf(c.id), halves = [1, 2].filter((h) => recentYears(o, h).length);
      const entry = { code: c.id, name: c.name, credits: cr, cls: c.cls, why: why2, label: labelOf(why2), kind, tags: [],
        only: halves.length === 1 ? halves[0] : null, biennial: false, timeUnknown: false, after: [] };
      if (j >= 0) { // 자리가 더 크면 남는 학점은 자리로 둔다
        const sl = t.slots[j];
        t.credits -= sl.credits;
        if (sl.credits > cr) { t.slots[j] = { ...sl, credits: sl.credits - cr }; t.credits += sl.credits - cr; } else t.slots.splice(j, 1);
      }
      t.courses.push(entry);
      t.credits += cr;
      added += 1;
      usedOf(f).add(same(c.id));
      mark(t, entry, f, secs);
    };
    // (가) 전공 조건: 그 과정 전공 과목 가운데 외국어 분반이 있는 것으로 전공 자리나 일반선택 자리를 바꾼다(자리가 없으면 학기 상한 안에서 더한다).
    // 그 과정 학과 → 편람 학년이 그 학기 학년 안 → 번호 차례
    const newMajor = (f) => {
      const own = new Set((f.pick && f.pick.program.depts) || []);
      for (const t of termsInOrder()) {
        if (f.majorLeft <= 0) return;
        const have = plannedKeys();
        const cand = [...bookOf(t).values()].filter((c) => fresh(t, c, f, have) && majorOf(f, { code: c.id, cls: c.cls }))
          .sort((a, b) => Number(!own.has(a.dept)) - Number(!own.has(b.dept)) || Math.abs(((offerOf(a.id) || {}).grade || 9) - (t.grade || 4))
            - Math.abs(((offerOf(b.id) || {}).grade || 9) - (t.grade || 4)) || String(a.id).localeCompare(String(b.id)));
        for (const c of cand) {
          const secs = secsOf(c.id, t, f), cr = Number(c.credit) || 0;
          if (!secs.length) continue;
          const j = t.slots.findIndex((x) => (x.kind === "major" || x.kind === "free") && !x.foreign);
          if ((j >= 0 ? t.credits - t.slots[j].credits + cr : t.credits + cr) > t.cap || !okIn(t, c.id, secs)) continue;
          putCourse(t, j, c, f, secs, [{ program: f.program, row: f.row, name: f.name }], "foreign");
          break;
        }
      }
    };
    // (나) 고를 목록이 있는 교양 자리(몇 중 몇 교양 줄): 그 목록에서 외국어 분반이 있는 과목으로 그 자리를 바꾼다(교양 줄과 이 줄을 같이 채운다)
    const newFromGe = (f) => {
      for (const t of termsInOrder()) for (let j = 0; j < t.slots.length; j++) {
        if (enough(f)) return;
        const sl = t.slots[j];
        if (sl.kind !== "ge" || !(sl.options || []).length) continue;
        const have = plannedKeys();
        for (const code of sl.options) {
          const c = bookOf(t).get(same(code));
          if (!c || !fresh(t, c, f, have)) continue;
          const secs = secsOf(c.id, t, f), cr = Number(c.credit) || 0;
          if (!secs.length || t.credits - sl.credits + cr > t.cap || !okIn(t, c.id, secs)) continue;
          putCourse(t, j, c, f, secs, [{ program: sl.program, row: sl.row, name: sl.name }, { program: f.program, row: f.row, name: f.name }], "choice");
          j -= 1; // 자리가 빠졌으니 같은 자리 번호를 다시 본다
          break;
        }
      }
    };
    // (다) 그래도 남으면 일반선택 자리를 이 줄의 자리로 표시한다(slot.foreign: 외국어로 진행하는 아무 과목. 학점은 그대로 일반선택). 3학점 자리부터
    const markFree = (f) => {
      for (const t of termsInOrder()) {
        const js = t.slots.map((x, j) => j).filter((j) => t.slots[j].kind === "free" && !t.slots[j].foreign).sort((a, b) => t.slots[b].credits - t.slots[a].credits);
        for (const j of js) {
          if (enough(f)) return;
          t.slots[j] = { ...t.slots[j], program: f.program, row: f.row, name: f.name, foreign: f.lang === "영어" ? "영어" : "any" };
          f.left -= f.unit === "학점" ? t.slots[j].credits : 1;
        }
      }
    };
    for (const f of foreignRows) { // 전공 조건 먼저(넣은 과목, 그다음 새 과목), 그다음 남은 수(넣은 과목, 교양 자리, 일반선택 자리)
      tryPlaced(f, true);
      if (f.majorLeft > 0) newMajor(f);
      tryPlaced(f, false);
      if (!enough(f)) newFromGe(f);
      if (!enough(f)) markFree(f);
      if (f.left > 0 || f.majorLeft > 0) {
        foreignLeft.push({ program: f.program, row: f.row, name: f.name, left: Math.max(0, f.left), unit: f.unit, majorLeft: Math.max(0, f.majorLeft), majorUnit: f.majorUnit });
        notes.push({ program: f.program, row: f.row, name: f.name, reason: null });
      }
    }
    counts0.total += added;
    counts0.placed += added;
  }
  // 한 학기의 같은 요건 자리(kind, program, row)는 하나로: credits 합과 count(자리 수)(디자인 180판 ③)
  const merge = (ss) => {
    const out = [];
    for (const x of ss) {
      const m = out.find((y) => y.kind === x.kind && y.program === x.program && y.row === x.row);
      if (m) { m.credits += x.credits; m.count += 1; } else out.push({ ...x, count: 1 });
    }
    return out;
  };
  const shortCredits = left.reduce((x, it) => x + (Number(it.credits) || 0), 0) + slotsLeft.ge + slotsLeft.major + slotsLeft.free;
  const out = {
    // 계절학기는 과목이나 자리를 넣은 것만(update175)
    terms: terms.filter((t) => !t.seasonal || t.courses.length || t.slots.length)
      .map(({ term, nth, grade, half, seasonal, courses, slots: ss, credits }) => ({ term, nth, grade, half, ...(seasonal ? { seasonal: true } : {}), courses, slots: merge(ss), credits })),
    left, slotsLeft, notes, target, counts: counts0, foreignLeft,
    ok: !left.length && !(slotsLeft.ge + slotsLeft.major + slotsLeft.free) && !foreignLeft.length, short: { courses: left.length, credits: shortCredits },
    // 출처 줄(법무 12/3): 고른 과정에 이수표준형태가 있을 때만 그 줄(update172)
    sources: roadmapSources(opts.offers || null, opts.tracks, (picks || []).map((p) => p.program && p.program.id)),
  };
  // 권장 선이수 때문에 빠지는 과목이 생기면 권장은 따르지 않는다(update178): 권장 없이 다시 짜서 덜 빠지는 쪽
  const missed = (p) => p.left.length + p.foreignLeft.length;
  if ((missed(out) || out.short.credits) && list.some((it) => it.soft.length)) {
    const plain = planRoadmap(picks, { ...opts, softPrereqs: false });
    if (missed(plain) < missed(out) || (missed(plain) === missed(out) && plain.short.credits < out.short.credits)) return plain;
  }
  return out;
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
  const run = (to) => planRoadmap(picks, { ...opts, to });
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
    if (!graded(r) || (isGraduate(r) && !r.toBachelor)) return;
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
 * 복수·부전공과 선발 연도로 고르는 과정은 선발 학기 '2026년 1학기 선발'(모르면 '2025~2026년 선발 규정')
 */
export function versionLabel(program, version, { role = "single", selectionTerm = null } = {}) {
  if (!version) return null;
  const selected = role === "double" || role === "minor" || (program && program.version_key === "selection");
  const [a, b] = version.entry_years || [];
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
  return [own, ...pick.map((v) => ({ version: v, label: versionLabel(program, v, { role: "single" }) }))];
}

/**
 * 들은 과목 보기: 학기마다(새 학기 먼저) 제목·센 학점('18학점', 이번 학기는 '18학점 · 수강 중', 라이팅 11/23 B4)과 과목 줄.
 * 줄: {index(기록 차례), code, name, credits, counted, why(null|dropped|failed|retake|graduate), meta}.
 * meta 는 '전필 · 3학점', 직접 넣은 과목은 '직접 추가 · 교양 · 1학점', 재수강으로 빠진 앞 수강은 끝에 '2026년 2학기에 재수강해서 빠짐'.
 * total 은 머리의 '들은 학점'(드랍·F·U·재수강 앞 것을 뺀 값)
 */
export function takenTerms(records, { sameCourse = (c) => c, currentTerm = null } = {}) {
  const tidy = tidyRecords(records, sameCourse);
  const why = new Map();
  for (const d of tidy.dropped) why.set(d.index, { why: d.why === "dropped" ? "dropped" : "graduate" });
  for (const r of tidy.replaced) why.set(r.index, { why: "retake", by: r.by });
  for (const c of tidy.courses) if (c.failed) why.set(c.index, { why: "failed" });
  const terms = new Map();
  (records || []).forEach((r, index) => {
    const w = why.get(index) || null;
    const credits = Number(r.credits) || 0;
    let meta = `${r.cls ? r.cls + " · " : ""}${credits}학점`;
    if (r.manual) meta = `직접 추가 · ${meta}`;
    if (w && w.why === "retake") meta += ` · ${termName(w.by)}에 재수강해서 빠짐`;
    if (!terms.has(r.term)) terms.set(r.term, []);
    terms.get(r.term).push({ index, code: r.code, name: r.name || r.code, credits, counted: !w, why: w ? w.why : null, meta });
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
    case "기준 수가 없는 조건": return "과목 수나 학점이 정해지지 않은 요건이에요.";
    case "여러 갈래·문장형 조건": return "채우는 방법이 여러 가지인 조건이라 계산하지 않았어요.";
    case SUBSTITUTED: return "대체 관계인 과목을 둘 다 수강했어요. 어느 과목으로 인정되는지 학과에 확인해 주세요.";
    case SHARED_COURSE: return "수강한 과목 하나가 여러 요건에 해당해요. 어느 요건으로 인정되는지 학과에 확인해 주세요.";
    case COND: return (row && row.because) || "조건에 따라 더 수강해야 할 수 있어요.";
    case FOREIGN_DATA: return "강의 언어 정보를 불러오지 못해 외국어 진행 강좌를 계산하지 못했어요.";
    case FOREIGN_UNKNOWN: return (row && row.because) || "외국어로 진행됐는지 모르는 과목이 있어요.";
    case SAME_GPA: return "공통의 졸업 평점과 같은 조건이에요.";
    default: return (row && row.because) || null;
  }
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

const CENTRAL = /^https?:\/\/(?:www\.)?snu\.ac\.kr\/|^https?:\/\/sugang\.snu\.ac\.kr/;
/** '학과 졸업요건' 링크: 과정 출처 가운데 학과 누리집의 졸업요건·내규 페이지(없으면 교과과정 페이지, 그것도 없으면 null) */
export function deptLink(program) {
  const all = Object.values((program && program.sources) || {}).filter((s) => s.url && !CENTRAL.test(s.url));
  const best = all.find((s) => /졸업|내규|이수규정|요건/.test(s.title)) || all.find((s) => /교과과정|교육과정|커리큘럼/.test(s.title)) || all[0];
  return best ? best.url : null;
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
 * 요건 줄 하나 → 화면 값. {id, name, value: {kind: left|met|check, text}, aria, progress, byChecks?, sheet: {title, meta, summary, strong,
 * courses: [{code, name, credits, taken, meta, took?, now?, ended?}], groups, paths, because, link, sources, checked, detail}}.
 * took: 다른 이름의 같은 과목으로 들었으면 그 이름(메타 '… · 통계 인공지능 개론 및 실습으로 수강'), now: 안 들은 과목이 지금은 다른 이름으로 열리면 {code, name}
 * (메타 '3학점 · 지금은 …'), ended: 더 안 열리면 마지막 개설 학기(메타 '3학점 · 마지막 개설 2025년 1학기'). 지금 이름·안 열림은 opts.sameCourse 가 있을 때만(update131)
 * 남음·충족은 summary·courses·sources, 확인 필요는 because·link(학과 졸업요건)·checked 를 쓴다.
 * groups: 분야 줄(extra.groups)의 분야마다 [{name, need, value, codes, teps?}](자료 분야와 같은 차례. teps 는 evaluateGroups), paths: 갈래 줄(extra.paths)의 갈래마다 [{name, value, codes}](아니면 null)
 * progress: rowProgress. byChecks: 과목 목록이 없는 확인 필요 줄을 학생이 체크해서 충족으로 본 줄(gradView rowChecks)
 */
export function rowView(row, { program, title = null, label = null, entryYear = null, sameCourse = null } = {}) {
  const value = rowValue(row);
  const { summary, strong } = row.byChecks ? { summary: null, strong: null } : rowSummary(row, value);
  const courses = (row.all || []).map((c) => {
    const t = (row.taken || []).find((x) => x.code === c.code);
    return t ? { code: c.code, name: c.name, credits: t.credits, taken: true, meta: takenMeta(t), ...(t.took ? { took: t.took } : {}) }
      : { code: c.code, name: c.name, credits: c.credits, taken: false, ...courseMeta(c, sameCourse) };
  });
  const checked = program && program.checked_on ? `${monthDay(program.checked_on)} 기준` : null;
  return {
    id: row.id, name: row.name || rowName(row), value, aria: `${row.name || rowName(row)}, ${value.text}`, progress: rowProgress(row, value),
    ...(row.byChecks ? { byChecks: true } : {}),
    sheet: { title: row.name || rowName(row), meta: [title || (program && program.program), label].filter(Boolean).join(" · "),
      summary, strong, courses, groups: row.groups || null, paths: row.paths || null,
      because: value.kind === "check" ? reasonText(row, { entryYear }) : null, ...(row.reason === COND ? { cond: true } : {}), ...(row.teps ? { teps: row.teps } : {}),
      link: deptLink(program), sources: sourceTexts(program, row.src), checked, detail: row.text || null },
  };
}

/**
 * 요건 보기 전체(디자인 124판 '졸업 요건 탭').
 * picks: [{program, version, role, title?, entryYear?, selectionTerm?, newer?, own?, geOnly?}](첫째가 주전공. version 은 화면이 고른 판, 없으면 pickVersionFor.
 *   own 은 학번으로 고른 자기 판: 더 새 판을 고른 주전공의 교양 줄은 own 에서(update128). geOnly 는 전공을 아직 안 정함: 공통 묶음만)
 * records: 들은 과목 기록(tidyRecords 꼴. 요건 시트에서 체크한 과목은 checked: true, 교양 줄 과목이면 이수 구분을 교양으로 본다),
 * grades: gpa(records, {isMajor}) 결과(성적을 안 넣었으면 null), common: common.json,
 * gpaChecks: {all, major}(시트에서 켠 '전체·전공 평점 2.0 이상'. 성적을 다 넣지 않았을 때 둘 다 켜면 졸업 평점 충족, byChecks)
 * rowChecks: {'묶음 id|요건 id': true}(시트의 '이 요건을 채웠어요', 141판 ⑥. 공통 묶음은 'common|…'). 과목 목록이 없어 확인 필요인 줄만 충족으로 보고 byChecks.
 *   목록이 있는 줄(분야·갈래 포함)은 과목 체크로 세니 그대로, 졸업 학점·졸업 평점 줄도 그대로
 * teps: 입학 때 TEPS 구간(tepsBand(점수, 시험, 학번) 결과 0~4, 모르면 null. update148). 자료의 teps_max·teps_min 이 있는 조건부 영어 분야를 풀고,
 *   영어 분야(english)는 그 구간에서 들을 수 있는 단계 위 과목만 센다(update162). 푼 줄의 시트에 teps({band, english, basic, path}).
 *   점수와 상관없이 그런 분야의 sheet.groups[i].teps 가 'ask'|'on'|'off'라 시트가 TEPS 칸을 그 분야 밑에 둔다(update151. 자료의 TEPS 조건은 모두 분야 조건),
 *   영어 분야는 sheet.groups[i].english
 * → {total, bundles: [{kind: "common"|"program", id, title, label, choices, rows: [rowView]}], missing: [자료가 없는 과정 id], credits: creditSummary,
 *    plan: [{program, version, role, rows}](로드맵 planRoadmap 의 picks. 시트와 같은 셈: 체크한 교양 과목, 자기 판 교양 줄, '이 요건을 채웠어요', 졸업 평점 같은 줄.
 *    update172), taken: 센 과목 번호(planRoadmap 의 taken), ineligible: 수강부적격 영어 과목 [{code, name, credits, term, why}](줄마다의 것을 모은 것. 수강한 과목 보기의 표시)}.
 * 공통: 졸업 학점 · 졸업 평점 · 주전공 판의 교양 줄. 주전공 묶음에는 교양 줄을 다시 넣지 않는다
 */
export function gradView({ picks = [], records = [], grades = null, common = null, sameCourse = (c) => c, gpaChecks = null, rowChecks = null, areas = null, lectureLang = null,
  teps = null } = {}) {
  const geCodes = new Set(picks.flatMap((p) => [...requirementCodes(p.version || pickVersionFor(p.program, { entryYear: p.entryYear }).version, true),
    ...requirementCodes(p.own || null, true)]));
  for (const a of Object.values((areas && areas.areas) || {})) for (const c of a.courses || []) geCodes.add(c.code); // 영역 목록에서 체크한 교양 과목(update128)
  const geKeys = new Set([...geCodes].map(sameCourse));
  const marked = (records || []).map((r) => (r.checked && !r.cls && geKeys.has(sameCourse(r.code)) ? { ...r, cls: "교양" } : r));
  const tidy = tidyRecords(marked, sameCourse);
  const total = tidy.courses.reduce((s, c) => s + (Number(c.earned) || 0), 0);
  const ready = picks.map((p) => ({ ...p, version: p.version || pickVersionFor(p.program, {
    entryYear: p.entryYear, selectionYear: p.selectionTerm ? Number(String(p.selectionTerm).slice(0, 4)) : null }).version }));
  const missing = ready.filter((p) => !p.version).map((p) => p.program.id);
  const counted = ready.filter((p) => p.version);
  const sums = creditSummary(tidy.courses, counted.map((p) => ({ program: p.program, version: p.version, role: p.role || "single" })),
    { sameCourse, rules: common });
  const main = counted[0] || null;
  const commonRows = [];
  const grad = (main && main.version.credits && main.version.credits.grad) || (common && common.graduation && common.graduation.credits_min) || 130;
  const credit = { id: "grad-credits", name: "졸업 학점", state: total >= grad ? "met" : "remaining", need: { credits: grad, count: null },
    have: { credits: total, count: null, codes: [] }, src: (main && main.version.credits && main.version.credits.src) || [], all: [], taken: [] };
  if (sums.outsideOver) Object.assign(credit, { state: "check", because: "다른 학교에서 얻은 학점이 졸업 학점의 절반을 넘어요." });
  commonRows.push(rowView(credit, { program: main && main.program, title: "공통" }));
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
  const ineligible = new Map(); // 수강부적격 영어 과목(update172): 수강한 과목 보기에도 '(수강부적격)'(디자인 180판)
  counted.forEach((p, i) => {
    const role = p.role || "single";
    const label = versionLabel(p.program, p.version, { role, selectionTerm: p.selectionTerm });
    const title = p.title || p.program.program;
    let rows = evaluateProgram(p.program, p.version, tidy.courses, { role, sameCourse, areas, entryYear: p.entryYear, lectureLang, teps });
    // 더 새 판을 고른 주전공(versionChoices. 화면이 own 으로 자기 판을 준다): 교양은 늘 입학 연도 규정이라 교양 줄은 자기 판에서 센다(update128)
    const own = i === 0 && p.own && p.own !== p.version ? p.own : null;
    const ownGe = own ? (own.requirements || []).filter((x) => x.type === "ge") : [];
    if (own) {
      const ge = evaluateProgram(p.program, { ...own, requirements: ownGe }, tidy.courses, { role, sameCourse, areas, entryYear: p.entryYear, lectureLang, teps });
      rows = [...rows.filter((r) => r.type !== "ge"), ...ge];
    }
    const opts = { program: p.program, title, label, entryYear: p.entryYear, sameCourse };
    const raw = new Map([...(p.version.requirements || []), ...ownGe].map((x) => [x.id, x]));
    const mine = [];
    for (const r of rows) {
      const toCommon = i === 0 && r.type === "ge";
      // '이 요건을 채웠어요'(rowChecks): 과목 목록이 없어 앱이 셀 수 없는 확인 필요 줄만(목록이 생긴 줄의 옛 체크는 쓰지 않는다)
      // 조건부 요건(COND: 입학 TEPS 같은 학생이 아는 조건)은 목록이 있어도 학생이 채웠다고 할 수 있다(update128)
      if (rowChecks && rowChecks[`${toCommon ? "common" : p.program.id}|${r.id}`] === true && r.state === "check"
        && (r.reason === COND || !rowCourses(raw.get(r.id) || {}).length)) {
        Object.assign(r, { state: "met", byChecks: true });
      }
      if (r.sameAs === "grad-gpa") { // 학과의 '전체·전공 평점 2.0 이상' 줄은 공통 졸업 평점 값을 그대로(update127)
        Object.assign(r, { state: gpaRow.state, because: gpaRow.because || null, byChecks: byChecks || undefined });
        delete r.reason;
      }
      if (toCommon) commonRows.push(rowView(r, { ...opts, title: "공통" }));
      else mine.push(rowView(r, opts));
    }
    const choices = versionChoices(p.program, p.version, { newer: p.newer, entryYear: p.entryYear, role, selectionTerm: p.selectionTerm })
      .map((c) => ({ label: c.label, entry_years: c.version.entry_years }));
    // 규칙 설명(요건 아님, type 'rule', update135): 요건 줄·요건 수·확인 필요에 넣지 않고 '이수 규칙 N개' 시트용으로 자료 글·출처를 그대로(디자인 update127 ⑧)
    const rules = (p.version.requirements || []).filter((x) => x.type === "rule" && (!(x.applies_to || []).length || x.applies_to.includes(role)))
      .map((x) => ({ id: x.id, name: rowName(x), text: x.text, status: x.status, sources: sourceTexts(p.program, x.src || []) }));
    if (!p.geOnly) bundles.push({ kind: "program", id: p.program.id, title, label, choices, rows: mine, rules }); // 전공을 아직 안 정했으면(geOnly) 공통만(update128)
    // 자기 판 교양 줄을 쓴 주전공은 그 줄 정의(교양 총 학점 sum 같은 것)도 같이. 전공을 아직 안 정했으면 교양 줄만
    plan.push({ program: p.program, version: ownGe.length ? { ...p.version, requirements: [...(p.version.requirements || []), ...ownGe] } : p.version, role,
      rows: p.geOnly ? rows.filter((r) => r.type === "ge") : rows });
    for (const r of rows) for (const x of r.ineligible || []) if (!ineligible.has(x.code)) ineligible.set(x.code, x);
  });
  return { total, bundles, missing, credits: sums, plan, taken: tidy.courses.map((c) => c.code), ineligible: [...ineligible.values()] };
}

/** 졸업 요건 탭 맨 아래 기준 줄: '2025학년도 자료 · 11월 12일 기준'(index.json 의 data_year·checked_on) */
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
