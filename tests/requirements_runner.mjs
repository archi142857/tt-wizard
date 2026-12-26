// tests/test_requirements.py 가 부른다: 졸업 요건·성적·학기 학점 계산(web/js/requirements.js)을 사례마다 돌려 JSON 으로 낸다.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  pickVersion, pickVersionFor, rowsForEntry, buildSameCourse, tidyRecords, evaluateProgram, creditSummary, gpa, gradeNeeded,
  termCreditLimit, withinLimit, isMajorCourse, suggestCourses, rankSuggestions, planTerm,
  suggestionTag, rowName, termName, nextRegularTerm, nthRegularTerm, hasCoursebook, versionLabel, versionChoices,
  takenTerms, fitPicks, gradView, basisText, limitLine, deptLink, sourceTexts, shortLocator, rowView, josaRo, tepsBand, englishPath, englishLevel, majorTests,
} from "../web/js/requirements.js";
import { gapFit, parseCourses, TravelMatrix, fitLabel, countFeasible } from "../web/js/engine.js";

const [, , dataDir, casesPath] = process.argv;
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const common = read(join(dataDir, "common.json"));
const courseMap = read(join(dataDir, "course_map.json"));
let geAreas = null; // 교양 영역 과목 표(update128)
try { geAreas = read(join(dataDir, "ge_areas.json")); } catch { geAreas = null; }
const program = (p) => (typeof p === "string" ? read(join(dataDir, "programs", `${p}.json`)) : p);
const sameOf = (c) => (c.programs ? { sameCourse: buildSameCourse(courseMap, c.programs.map(program)) } : {}); // 고른 과정들(수강한 과목과 평점은 과정 없이도 본다)

const matrix = (c) => new TravelMatrix({ table: new Map(Object.entries(c.table || {})), buildings: {}, defaultMinutes: c.defaultMinutes ?? 10 });
const sections = (json) => parseCourses({ courses: json || [] }).flatMap((x) => x.sections);

const out = read(casesPath).map((c) => {
  switch (c.kind) {
    case "pick": {
      const { version, reason } = pickVersion(program(c.program), c.entryYear);
      return version ? version.entry_years : reason;
    }
    case "rowsfor": {
      const p = program(c.program);
      return rowsForEntry(p.versions[c.version], c.entryYear ?? null).requirements.map((r) => r.id);
    }
    case "names": {
      // 한 묶음에서 이름이 같은 줄(update235): 학번과 역할마다. 복수전공과 부전공은 선발 학기를 모를 때와 옛 학기, 새 학기에
      const p = program(c.program), same = buildSameCourse(courseMap, [p]), twice = [];
      for (const entryYear of c.years) for (const role of p.kind === "multi" ? ["double", "minor"] : ["single", "parallel", "double", "minor"]) {
        for (const selectionTerm of role === "double" || role === "minor" ? c.terms : [null]) {
          const v = gradView({ picks: [{ program: p, role, entryYear, selectionTerm }], common, sameCourse: same, areas: geAreas });
          for (const b of v.bundles) {
            const names = b.rows.map((r) => r.name), again = names.filter((n, i) => names.indexOf(n) !== i);
            if (again.length) twice.push([entryYear, role, selectionTerm, b.kind, again]);
          }
        }
      }
      return twice;
    }
    case "pickfor": {
      const { version, reason } = pickVersionFor(program(c.program), c.who);
      return version ? version.entry_years : reason;
    }
    case "same": {
      const same = buildSameCourse(courseMap, []);
      return c.codes.map(same);
    }
    case "tidy": {
      const t = tidyRecords(c.records);
      return { courses: t.courses.map((x) => [x.code, x.term, x.earned]), replaced: t.replaced.map((x) => [x.code, x.term, x.by]),
        duplicates: t.duplicates, substituted: t.substituted.map((x) => x.codes), dropped: t.dropped.map((x) => [x.code, x.why]) };
    }
    case "evaluate": {
      const p = program(c.program);
      const { version } = pickVersion(p, c.entryYear);
      const same = buildSameCourse(courseMap, [p]);
      const t = tidyRecords(c.records, same);
      const rows = evaluateProgram(p, version, t.courses, { role: c.role, sameCourse: same });
      return Object.fromEntries(rows.map((r) => [r.id, { state: r.state, reason: r.reason || null, have: r.have.count,
        missing: (r.missing || []).map((m) => m.code) }]));
    }
    case "rows": {
      // 분야·갈래 줄(11/16 졸업 요건 체크박스): 줄 값·시트의 분야·갈래 값·들은 과목 메타·남은 과목
      const p = program(c.program);
      const { version } = pickVersion(p, c.entryYear);
      const same = buildSameCourse(courseMap, [p]);
      const t = tidyRecords(c.records, same);
      const rows = evaluateProgram(p, version, t.courses, { role: c.role || "single", sameCourse: same });
      return Object.fromEntries(rows.filter((r) => c.ids.includes(r.id)).map((r) => {
        const v = rowView(r, { program: p });
        return [r.id, { state: r.state, reason: r.reason || null, value: v.value.text, summary: v.sheet.summary, strong: v.sheet.strong, progress: v.progress,
          groups: v.sheet.groups && v.sheet.groups.map((g) => [g.name, g.need, g.value.kind, g.value.text]),
          paths: v.sheet.paths && v.sheet.paths.map((x) => [x.name, x.value.text]),
          courses: v.sheet.courses.filter((x) => x.taken).map((x) => [x.code, x.meta]), missing: (r.missing || r.left || []).map((m) => m.code) }];
      }));
    }
    case "sheet": {
      // 요건 시트의 과목 목록(update131): 이름·번호가 바뀐 과목으로 들었는지, 안 들은 과목의 지금 이름·마지막 개설
      const p = program(c.program);
      const { version } = pickVersion(p, c.entryYear);
      const same = buildSameCourse(courseMap, [p]);
      const t = tidyRecords(c.records, same);
      const rows = evaluateProgram(p, version, t.courses, { role: c.role || "single", sameCourse: same });
      return Object.fromEntries(rows.filter((r) => c.ids.includes(r.id)).map((r) => {
        const v = rowView(r, { program: p, sameCourse: same });
        return [r.id, { state: r.state, courses: v.sheet.courses.filter((x) => !c.codes || c.codes.includes(x.code)).map((x) => [x.code, x.taken, x.meta]) }];
      }));
    }
    case "josa":
      return c.words.map((w) => josaRo(w));
    case "credits": {
      const picks = c.picks.map((x) => {
        const p = program(x.program);
        return { program: p, version: pickVersion(p, x.entryYear).version, role: x.role };
      });
      const t = tidyRecords(c.records);
      const s = creditSummary(t.courses, picks, { rules: common });
      return { total: s.total, ge: s.ge, teaching: s.teaching, general: s.general, majors: s.majors, shared: s.shared,
        minorShared: s.minorShared, overlap: s.overlap, outsideOver: s.outsideOver };
    }
    case "major": {
      const p = program(c.program);
      const { version } = pickVersion(p, c.entryYear);
      return c.courses.map((x) => isMajorCourse(x, p, version));
    }
    case "accepted": {
      // 전공으로 인정하는 다른 학과 과목(update238): 과정마다 전공 학점, 인정 규칙이 센 과목과 세지 않은 과목(까닭은 why, update241), 줄의 값, 줄이 '인정'으로 센 과목, 전공 평점에 드는 과목과 전공 평점
      const picks = fitPicks(c.picks.map((x) => { const p = program(x.program); return { role: "single", ...x, program: p, version: pickVersionFor(p, x).version }; })); // 앱처럼
      const same = buildSameCourse(courseMap, picks.map((x) => x.program)), v = gradView({ picks, records: c.records, common, sameCourse: same, areas: geAreas });
      const tests = majorTests(c.records, picks, { sameCourse: same, rules: common });
      return v.bundles.filter((b) => b.kind === "program").map((b, i) => ({ credits: v.credits.majors[b.id],
        rules: Object.fromEntries(b.rules.filter((r) => r.accepted).map((r) => [r.id, { max: r.accepted.max, count: r.accepted.count, credits: r.accepted.credits,
          taken: r.accepted.taken.map((x) => x.code), over: r.accepted.over.map((x) => x.code) }])),
        why: Object.assign({}, ...b.rules.filter((r) => r.accepted).flatMap((r) => r.accepted.over.map((x) => ({ [x.code]: x.why })))),
        rows: Object.fromEntries(b.rows.map((r) => [r.id, r.value.text])), marked: Object.fromEntries(b.rows.map((r) => [r.id, r.sheet.courses.filter((x) => x.accepted).map((x) => x.code)]).filter(([, xs]) => xs.length)),
        gpa: c.records.filter(tests[i]).map((x) => x.code), average: gpa(c.records, { sameCourse: same, isMajor: tests[i], finalTerms: true }).major.gpa }));
    }
    case "graduate": {
      // 대학원 과목(update274): 졸업 학점과 수강한 학점, 졸업 학점 줄에서 뺀 과목(lost)과 학생이 넣지 않은 과목(left), 줄마다의 칸(box), 과정마다 전공 학점과 '대학원 과목' 묶음과 줄의 값, 판의 과목(why)과 시트의 과목(sheet)에 붙은 까닭, 남은 줄이 권하는 과목(missing), 평점과 학기마다의 평점 학점
      const picks = fitPicks(c.picks.map((x) => { const p = program(x.program); return { role: "single", ...x, program: p, version: pickVersionFor(p, x).version }; })), who = { grade: c.grade ?? null, gradeYear: c.gradeYear ?? null };
      const same = buildSameCourse(courseMap, picks.map((x) => x.program)), v = gradView({ picks, records: c.records, common, sameCourse: same, areas: geAreas, currentTerm: "2026-2", ...who }), credit = v.bundles[0].rows[0];
      const shown = c.records.filter((x) => !x.checked); // 앱처럼 수강한 과목과 평점에는 체크한 과목을 빼고 준다
      const t = takenTerms(shown, { sameCourse: same, currentTerm: "2026-2", entryYear: picks[0].entryYear, ...who });
      const g = gpa(shown, { sameCourse: same, isMajor: majorTests(c.records, picks, { sameCourse: same, rules: common, ...who })[0], finalTerms: true }), tell = (xs) => (xs || []).map((x) => `${x.code} ${x.meta}${x.rule ? ` ${x.rule}` : ""}`);
      return { total: v.total, have: credit.progress.have, lost: tell(credit.sheet.uncounted), left: tell(credit.sheet.excluded), taken: t.total, terms: Object.fromEntries(t.terms.map((x) => [x.term, x.text])),
        meta: Object.fromEntries(t.terms.flatMap((x) => x.rows.map((r) => [`${r.code} ${x.term}`, r.why ? `${r.meta} ${r.why}` : r.meta]))), box: Object.fromEntries(t.terms.flatMap((x) => x.rows.filter((r) => "bachelor" in r).map((r) => [`${r.code} ${x.term}`, r.bachelor]))),
        general: v.credits.general, average: [g.all.gpa, g.all.credits, g.major.gpa, g.major.credits], byTerm: Object.fromEntries(Object.entries(g.byTerm).map(([k, x]) => [k, x.credits])), fixed: [...v.fixed.keys()],
        programs: v.plan.map((p) => ({ credits: v.credits.majors[p.program.id], accepted: Object.fromEntries([...(p.accepted || [])].filter(([id]) => id.endsWith("#graduate")).map(([id, a]) => [id, [a.name, a.max, a.credits, a.taken.map((x) => x.code), a.over.map((x) => `${x.code}:${x.why}`)]])),
          rows: Object.fromEntries(v.bundles.flatMap((b) => (b.id === p.program.id ? b.rows : [])).map((r) => [r.id, r.value.text])), missing: Object.fromEntries(p.rows.map((r) => [r.id, [...(r.missing || []), ...(r.left || [])].map((x) => x.code)]).filter(([, xs]) => xs.length)),
          sheet: Object.fromEntries(v.bundles.flatMap((b) => (b.id === p.program.id ? b.rows : [])).map((r) => [r.id, r.sheet.courses.filter((x) => x.why).map((x) => `${x.code}:${x.why}`)]).filter(([, xs]) => xs.length)),
          why: Object.fromEntries(p.version.requirements.map((r) => [r.id, [...(r.courses || []), ...((r.extra || {}).groups || []).flatMap((x) => x.courses || [])].filter((x) => x.why).map((x) => `${x.code}:${x.why}`)]).filter(([, xs]) => xs.length)) })) };
    }
    case "uncounted": {
      // 졸업 학점으로도 인정하지 않는 과목(update242): 졸업 학점, 교양 학점, 졸업 학점 줄에서 뺀 과목, 과정마다 전공 학점과 규칙이 뺀 과목과 줄의 값
      const picks = c.picks.map((x) => { const p = program(x.program); return { role: "single", ...x, program: p, version: pickVersionFor(p, x).version }; });
      const v = gradView({ picks, records: c.records, common, sameCourse: buildSameCourse(courseMap, picks.map((x) => x.program)), areas: geAreas }), credit = v.bundles[0].rows[0];
      const values = (rows) => Object.fromEntries(rows.map((r) => [r.id, r.value.text]));
      return { total: v.total, ge: v.credits.ge, general: v.credits.general, have: credit.progress.have, lost: (credit.sheet.uncounted || []).map((x) => `${x.code} ${x.meta}`), common: values(v.bundles[0].rows),
        programs: v.bundles.filter((b) => b.kind === "program").map((b) => ({ credits: v.credits.majors[b.id], rules: Object.fromEntries(b.rules.filter((r) => r.uncounted).map((r) => [r.id, r.uncounted.map((x) => x.code)])), rows: values(b.rows) })) };
    }
    case "gpa": {
      const g = gpa(c.records, { ...sameOf(c), ...(c.majorCodes ? { isMajor: (x) => c.majorCodes.includes(x.code) } : {}), finalTerms: Boolean(c.finalTerms) });
      return { all: g.all, major: g.major, byTerm: g.byTerm, lastTwoRegular: g.lastTwoRegular, ungraded: g.ungraded,
        graduation: g.graduation };
    }
    case "need":
      return gradeNeeded(c.current, c.planned, c.target);
    case "limit": {
      const lim = termCreditLimit(common.term_limit, c.who);
      const res = { limit: lim.limit, base: lim.base };
      if (c.courses) res.within = withinLimit(c.courses, lim);
      return res;
    }
    case "gapfit": {
      const g = gapFit(sections(c.base), parseCourses({ courses: c.courses }), matrix(c), c.home || "H", { rules: c.rules || null });
      return { base: g.base, blocked: g.blocked, fits: g.fits.map((f) => [f.course.id, f.section.no, f.add, f.unknownRoom, f.atRisk]) };
    }
    case "suggest": {
      const p = program(c.program);
      const { version } = pickVersion(p, c.entryYear);
      const same = buildSameCourse(courseMap, [p]);
      const t = tidyRecords(c.records, same);
      const rows = evaluateProgram(p, version, t.courses, { role: c.role, sameCourse: same });
      const next = parseCourses({ courses: c.courses });
      const sug = suggestCourses([{ program: p, rows }], next, { sameCourse: same });
      const fit = c.fit ? gapFit(sections(c.base), sug.map((x) => x.course), matrix(c), "H") : null;
      return { suggestions: sug.map((x) => [x.course.id, x.strength, x.reasons.map((r) => r.row)]),
        ranked: rankSuggestions(sug, fit).map((x) => [x.course.id, x.strength, x.fit ? x.fit.add.cost : null]),
        walk: rankSuggestions(sug, fit, { order: "walk" }).map((x) => x.course.id),
        tags: Object.fromEntries(sug.map((x) => [x.course.id, suggestionTag(x)])),
        ...(c.plan ? { plan: planTerm(sug, [{ program: p, rows }], { cap: c.plan.cap, exempt: c.plan.exempt || [],
          fits: (cs) => countFeasible(cs, { limit: 1 }).count > 0 }).map((x) => x.id) } : {}) };
    }
    case "rank":
      return { req: rankSuggestions(c.suggestions, c.fit).map((x) => x.course.id),
        walk: rankSuggestions(c.suggestions, c.fit, { order: "walk" }).map((x) => x.course.id),
        tags: c.suggestions.map(suggestionTag) };
    case "rowname":
      return c.texts.map((t) => rowName({ text: t[0], type: t[1], name: t[2] }));
    case "locator":
      return c.texts.map(shortLocator);
    case "labels": {
      const p = c.program ? program(c.program) : null;
      return {
        terms: (c.terms || []).map((t) => [termName(t), nextRegularTerm(t), nthRegularTerm(c.entryYear, t)]),
        version: p && c.entryYear ? versionLabel(p, pickVersion(p, c.entryYear).version, c.opts || {}) : null,
        choices: p && c.entryYear ? versionChoices(p, pickVersion(p, c.entryYear).version, { ...(c.opts || {}), entryYear: c.entryYear }).map((x) => x.label) : null,
        link: p ? deptLink(p) : null,
        sources: p && c.src ? sourceTexts(p, c.src).map((x) => x.text) : null,
        basis: c.index ? basisText(c.index) : null,
        coursebook: c.semesters ? c.ask.map((t) => hasCoursebook(c.semesters, t)) : null,
      };
    }
    case "taken": {
      const v = takenTerms(c.records, { ...sameOf(c), currentTerm: c.currentTerm });
      return { total: v.total, terms: v.terms.map((t) => [t.term, t.label, t.text, t.rows.map((r) => [r.code, r.counted, r.why, r.meta])]) };
    }
    case "view": {
      // version·own 은 과정 판의 차례(고른 더 새 판·학번으로 고른 자기 판, update128)
      const picks = c.picks.map((x) => {
        const prog = program(x.program), pick = { ...x, program: prog, newer: x.newer || null };
        if (x.version != null) pick.version = prog.versions[x.version]; else delete pick.version;
        if (x.own != null) pick.own = prog.versions[x.own]; else delete pick.own;
        return pick;
      });
      const same = buildSameCourse(courseMap, picks.map((x) => x.program));
      const grades = c.grades ? gpa(c.records, { sameCourse: same }) : null;
      const v = gradView({ picks, records: c.records, grades, common, sameCourse: same, gpaChecks: c.gpaChecks || null, rowChecks: c.rowChecks || null,
        areas: c.areas === false ? null : geAreas, lectureLang: c.lectureLang || null, teps: c.teps ?? null });
      return { total: v.total, missing: v.missing, ge: v.credits.ge, general: v.credits.general, byChecks: v.bundles[0].rows.find((r) => r.id === "grad-gpa").byChecks,
        ineligible: (v.ineligible || []).map((x) => `${x.code}:${x.why}:${x.term}`),
        bundles: v.bundles.map((b) => ({ kind: b.kind, id: b.id, title: b.title, label: b.label, choices: b.choices.map((x) => x.label),
          rules: (b.rules || []).map((x) => [x.id, x.name, x.sources.map((y) => y.text), x.text]),
          rows: Object.fromEntries(b.rows.map((r) => [r.id, { name: r.name, value: r.value.text, aria: r.aria, summary: r.sheet.summary, progress: r.progress,
            byChecks: Boolean(r.byChecks), groups: r.sheet.groups ? r.sheet.groups.map((g) => [g.name, g.value.text]) : null, cond: Boolean(r.sheet.cond),
            teps: r.sheet.teps || null, tepsGroups: r.sheet.groups ? r.sheet.groups.map((g) => [g.name, g.teps || null, g.need]) : null,
            english: r.sheet.groups ? r.sheet.groups.map((g) => Boolean(g.english)) : null,
            groupCourses: r.sheet.groups ? r.sheet.groups.map((g) => (g.courses || []).map((x) => x.code)) : null,
            ineligible: r.sheet.groups ? r.sheet.groups.map((g) => [(g.ineligible || []).map((x) => `${x.code}:${x.why}`),
              (g.courses || []).filter((x) => x.ineligible).map((x) => `${x.code}:${x.ineligible}`)]) : null,
            notes: r.sheet.groups ? r.sheet.groups.map((g) => (g.courses || []).filter((x) => x.why).map((x) => `${x.code}:${x.why}`)) : null,
            strong: r.sheet.strong, because: r.sheet.because, meta: r.sheet.meta, link: r.sheet.link, checked: r.sheet.checked,
            courses: r.sheet.courses.map((x) => [x.code, x.taken, x.meta]), sources: r.sheet.sources.map((x) => x.text) }])) })) };
    }
    case "ticks": {
      // 확인 필요인 줄과 시트의 '이 요건을 채웠어요'(update249): 과정의 모든 줄에 체크를 켜 둔다. 판과 역할마다 목록의 과목을 다 들었을 때, 주전공은 아무것도 듣지 않았을 때도.
      // ticked 는 체크로 채운 줄 수, open 은 체크를 켜도 확인 필요로 남는 줄, odd 는 체크로 채웠는데 충족이 아니거나 시트에 체크나 까닭이 없는 줄
      const p = program(c.program), same = buildSameCourse(courseMap, [p]), lectureLang = read(join(dataDir, "lecture_lang.json")), seen = { ticked: 0, open: new Set(), odd: new Set() };
      const rowChecks = Object.fromEntries(p.versions.flatMap((v) => v.requirements.flatMap((r) => [[`common|${r.id}`, true], [`${p.id}|${r.id}`, true]])));
      for (const v of p.versions) for (const role of p.kind === "multi" ? ["double", "minor"] : ["single", "parallel", "double", "minor"]) {
        const all = new Map(v.requirements.flatMap((r) => r.courses || []).map((x) => [same(x.code), { code: x.code, name: x.name, credits: x.credits || 3, earned: x.credits || 3, cls: "전선", dept: "", term: "2025-1", grade: "A0" }]));
        for (const records of role === "single" ? [[], [...all.values()]] : [[...all.values()]]) {
          const { bundles } = gradView({ picks: [{ program: p, version: v, role, entryYear: v.entry_years[0] }], records, common, sameCourse: same, areas: geAreas, lectureLang, rowChecks });
          for (const b of bundles) for (const r of b.rows) {
            if (r.value.kind === "check") seen.open.add(r.id); else if (r.byChecks) { seen.ticked += 1; if (r.value.kind !== "met" || !r.sheet.cond || !r.sheet.because) seen.odd.add(r.id); }
          }
        }
      }
      return { ticked: seen.ticked, open: [...seen.open], odd: [...seen.odd] };
    }
    case "teps": // 입학 때 TEPS(update148): 점수(·시험·학번, update162) → 구간, 구간·과목 수 → 영어 차례, 번호 → 영어 단계
      return { bands: c.scores.map(([s, scale, year]) => (year === undefined ? tepsBand(s, scale) : tepsBand(s, scale, year))),
        paths: c.paths.map(([b, n]) => englishPath(b, n)), levels: (c.codes || []).map(englishLevel) };
    case "limitline":
      return limitLine({ common, who: c.who, term: c.term, credits: c.credits, chosen: c.chosen ?? null });
    case "fitlabel":
      return c.fits.map(fitLabel);
    default:
      return { error: `모르는 사례 ${c.kind}` };
  }
});
console.log(JSON.stringify(out));
