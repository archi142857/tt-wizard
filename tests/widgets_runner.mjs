// tests/test_widgets.py 가 부른다: 홈 화면 위젯 자료(web/js/timetables.js 의 widgetData)를 만들고 결과를 JSON 으로 출력한다.
//   node tests/widgets_runner.mjs <campus.json> <위젯 자료를 쓸 파일>
// 쓴 파일은 앱의 WidgetData(자바)가 같은 자료를 읽는지 볼 때 쓴다(tests/widget_java/WidgetCheck.java).
import { readFileSync, writeFileSync } from "node:fs";
import { TravelMatrix, checkRoute } from "../web/js/engine.js";
import * as T from "../web/js/timetables.js";

const [, , campusPath, outPath] = process.argv;
const campus = JSON.parse(readFileSync(campusPath, "utf8"));
const out = {};
const noon = (s) => new Date(`${s}T12:00:00`); // 기기 시각의 날짜(시간대와 상관없이 그날)
const NOW = new Date("2026-10-30T03:00:00Z");

// 1) 학기의 날들과 이름, 넘길 학기 고르기(끝나지 않은 학기를 시작 차례로 셋까지)
out.terms = {
  dates: ["2026-1", "2026-S", "2026-2", "2026-W", "2027-W", "2026-X", ""].map((s) => T.termDates(s)),
  labels: ["2026-1", "2026-S", "2026-2", "2026-W", "nope"].map(T.termLabel),
  pick: T.widgetSemesters(["2027-S", "2025-2", "2026-1", "2026-2", "2026-S", "2026-W", "2027-1", "2026-2"], noon("2026-10-30")),
  pickWinter: T.widgetSemesters(["2026-2", "2026-W", "2027-1"], noon("2026-12-22")),
  pickLastDay: T.widgetSemesters(["2026-2", "2026-W"], noon("2026-12-21")),
};

// 학사 일정(update208). 2026-2 는 개천절 대신 월요일 하루(10/26)를 쉬고 12/14 종강, 2026-S 는 어림보다 먼저 열고 늦게 닫는 꼴, 2027-1 은 아직 없다
const calendar = { terms: { "2026-2": { start: "2026-09-01", end: "2026-12-14", makeup: ["2026-12-15", "2026-12-21"], no_class: [{ date: "2026-10-26", name: "쉬는 날" }] },
  "2026-S": { start: "2026-06-21", end: "2026-09-02" } } };

// 2) 자바 시험에 넘길 자료: 걷는 시간은 가짜 표(집 → A 12분, A → B 20분: 쉬는 15분이라 5분 늦음)
const fake = { "HOME|A": 12, "A|B": 20, "HOME|B": 15, "B|A": 20 };
const minutes = (a, b) => (a === b ? 0 : fake[`${a}|${b}`] ?? 30);
const custom = (title, meetings, color) => ({ ...T.customItem({ title,
  meetings: meetings.map(([day, start, end, building, room]) => ({ day, start, end, building, room })) }), color });
let a = T.createTimetable([], "2026-2", { title: "시간표 1", now: NOW });
a = { ...a, items: [
  custom("생명과학 1", [[0, 570, 645, "A", "104"], [2, 570, 645, "A", "104"]], 1),
  custom("대학 글쓰기 1", [[0, 660, 735, "B", "303"], [2, 660, 735, "B", "303"]], 2),
  custom("통계학", [[4, 780, 855, "A", "104"]], 9),
  custom("시간 미정", [], 3),
] };
let b = T.createTimetable([], "2027-1", { title: "봄", now: NOW });
b = { ...b, items: [custom("물리학 1", [[1, 600, 675, "A", ""]], 0)] };
const entries = (t) => T.reconcile(t, new Map());
const data = T.widgetData([{ t: a, entries: entries(a) }, { t: b, entries: entries(b) }], { minutes, home: "HOME" });
writeFileSync(outPath, JSON.stringify(data));
const dated = T.widgetData([{ t: a, entries: entries(a) }, { t: b, entries: entries(b) }], { minutes, home: "HOME", calendar });
writeFileSync(outPath.replace(/\.json$/, "-dated.json"), JSON.stringify(dated)); // 학사 일정이 든 자료(자바 시험의 휴일·종강)
const dates = (t) => [t.sem, t.from, t.to, t.start ?? null, t.end ?? null, t.skip ?? null];
out.dated = { terms: dated.terms.map(dates), plain: data.terms.map(dates),
  wide: dates(T.widgetData([{ t: { ...a, sem: "2026-S" }, entries: [] }], { calendar }).terms[0]),
  rest: JSON.stringify(dated.terms.map(({ start, end, skip, ...t }) => t)) === JSON.stringify(data.terms) }; // 나머지 칸은 그대로
const mon = data.terms[0].days[0];
out.data = {
  keys: Object.keys(data), v: data.v, same: JSON.stringify(data) === JSON.stringify(T.widgetData([{ t: a, entries: entries(a) }, { t: b, entries: entries(b) }], { minutes, home: "HOME" })), colors: data.colors, terms: data.terms.map((t) => [t.sem, t.label, t.title, t.from, t.to, t.untimed, t.days.map((d) => d.length)]),
  monday: mon.map((l) => [l.name, l.place, l.start, l.end, l.color, l.cls, l.walk, l.from, l.late]), home: data.home, buildings: mon.map((l) => l.b), back: mon.map((l) => l.back ?? null),
  friday: data.terms[0].days[4].map((l) => [l.color, l.walk, l.from]), // 색 번호는 0~7 로
  noMinutes: T.widgetData([{ t: a, entries: entries(a) }], {}).terms[0].days[0].map((l) => [l.walk, l.late]),
  cls: T.widgetData([{ t: a, entries: entries(a) }], { colors: "cls" }).colors,
  odd: T.widgetData([{ t: { ...a, sem: "2026-X" }, entries: [] }, null], { colors: "?" }),
  names: T.widgetData([{ t: a, entries: entries(a) }], { name: (e) => `[${e.item.title}]`, place: (m) => `${m.building}-${m.room}` }).terms[0].days[0].map((l) => [l.name, l.place]),
  // 수업을 누르면 여는 항목 시트(update77): 학기마다 대표 시간표 id, 수업마다 항목 열쇠(T.itemKey)
  ids: data.terms.map((t, i) => t.id === [a, b][i].id && t.id.length > 0), ttId: data.terms[0].id,
  itemKeys: mon.map((l) => l.k),
  keysMatch: mon.map((l) => a.items.filter((it) => T.itemKey(it) === l.k).map((it) => it.title)),
  // 앱 테마(update78): 고른 라이트·다크와 그 해에 끈 이벤트 테마. 모르는 값은 기본(기기 설정)·""
  theme: [data.scheme, data.themeOff],
  themes: [["light", "xmas-2026"], ["dark", "xmas-test"], ["system", ""], ["auto", "xmas"], [null, 2026], [undefined, "XMAS-2026"], ["dark", "xmas-2026-1"]]
    .map(([scheme, themeOff]) => { const d = T.widgetData([], { scheme, themeOff }); return [d.scheme, d.themeOff]; }),
};

// 2-1) 시간이 정해지지 않은 항목(update277): 요일이 없는 강의, 때를 안 적은 일정, 지금 편람에서 시간이 사라진 강의. 넣은 차례로 이름과 열쇠와 색을 넘긴다
{
  const course = (id, name, cls, no, meetings) => ({ id, name, cls, credit: 3, sections: [{ no, meetings, instructor: "" }] });
  const seminar = course("M2199.002100", "세미나", "전선", "008", []);
  const service = course("F43.101", "사회봉사 1", "교양", "001", [{ day: 2, start: 600, end: 650, building: "A", room: "104" }]);
  const t = { ...T.createTimetable([], "2026-W", { title: "겨울", now: NOW }),
    items: [{ ...T.sectionItem(seminar, seminar.sections[0]), color: 4 }, custom("동아리", [], 1), { ...T.sectionItem(service, service.sections[0]), color: 13 }] };
  const live = new Map([[seminar.id, seminar], [service.id, course("F43.101", "사회봉사 1", "교양", "001", [])]]);
  const only = T.widgetData([{ t, entries: T.reconcile(t, live) }]).terms[0];
  const before = T.widgetData([{ t, entries: T.reconcile(t, new Map()) }]).terms[0]; // 편람이 없으면 적어 둔 시간 그대로
  out.loose = { count: only.untimed, days: only.days.map((d) => d.length), items: only.untimedItems, keys: t.items.map(T.itemKey),
    before: [before.untimed, before.days.map((d) => d.length), before.untimedItems.map((x) => x.name)],
    mixed: data.terms.map((x) => [x.untimed, x.untimedItems.map((y) => [y.name, y.color, y.cls, y.tree])]) };
}

// 3) 걷는 시간·늦음이 동선 확인(engine.checkRoute)과 같다: 실제 건물·이동 행렬, 강의실 미정 수업이 사이에 낀 날
{
  const travel = TravelMatrix.fromCampus(campus, "slope");
  const ids = campus.ids.filter((x) => !(campus.dorms || []).some(([d]) => d === x));
  const home = (campus.homes && campus.homes[0] && campus.homes[0][0]) || ids[0];
  const [p, q, r] = [ids[1], ids[Math.floor(ids.length / 2)], ids[ids.length - 1]];
  let t = T.createTimetable([], "2026-2", { now: NOW });
  t = { ...t, items: [
    custom("첫", [[1, 540, 615, p, ""]], 0),
    custom("미정", [[1, 630, 680, "", ""]], 1),
    custom("둘", [[1, 690, 765, q, ""]], 2),
    custom("셋", [[1, 770, 845, r, ""], [3, 600, 650, r, ""]], 3),
  ] };
  const w = T.widgetData([{ t, entries: entries(t) }], { minutes: (x, y) => travel.minutes(x, y), home }).terms[0];
  const ev = checkRoute(T.toSections(t, new Map()), travel, home);
  const legs = ev.legs.filter((l) => l.meeting);
  const fromEngine = legs.map((l) => [l.day, l.meeting.start, l.meeting.building ? Math.round(l.minutes) : null,
    l.slack !== null && l.slack < 0 ? Math.max(0, Math.round(-l.slack)) : 0]);
  const fromWidget = [1, 3].flatMap((d) => w.days[d].map((l) => [d, l.start, l.walk, l.late]));
  // 돌아가는 길(마지막 위치 확정 수업 → 출발·도착 지점)도 같다: 그날 마지막 위치 확정 수업의 back
  const backEngine = ev.legs.filter((l) => !l.meeting).map((l) => [l.day, Math.round(l.minutes)]);
  const backWidget = [1, 3].map((d) => [d, w.days[d].filter((l) => l.back !== undefined).map((l) => l.back)[0]]);
  out.engine = { same: JSON.stringify(fromEngine) === JSON.stringify(fromWidget), fromEngine, fromWidget, buildings: [p, q, r].every(Boolean),
    back: [backEngine, backWidget] };
}

// 4) 기기에 둔 값만으로(앱 연결이 부르는 widgetDataFromStore): 대표 시간표만, 끝난 학기는 빼고, 모르는 출발 지점은 자료의 첫 출발 후보, 이동 기준 flat
{
  const travel = (c, mode) => TravelMatrix.fromCampus(c, mode);
  const ids = campus.ids;
  const t = { ...T.createTimetable([], "2099-2", { title: "대표", now: NOW }),
    items: [custom("첫", [[0, 540, 615, ids[1], ""]], 0), custom("둘", [[0, 630, 700, ids[2], ""]], 1)] };
  const other = { ...T.createTimetable([t], "2099-2", { title: "다른", now: NOW }), items: [custom("셋", [[1, 600, 650, ids[1], ""]], 2)] };
  const old = { ...T.createTimetable([], "2020-1", { title: "옛", now: NOW }), items: [custom("넷", [[2, 600, 650, ids[1], ""]], 3)] };
  const rows = { "timetables@2099-2": [t, other], "timetables@2020-1": [old], home: "없는 동", mode: "flat", timetableColor: "cls", "picks@2099-2": [],
    scheme: "dark", themeOff: "xmas-2099" };
  const got = T.widgetDataFromStore({ get: (k) => rows[k], keys: Object.keys(rows), campus, travel });
  out.storeDated = dates(T.widgetDataFromStore({ get: (k) => rows[k], keys: Object.keys(rows), campus, travel,
    calendar: { terms: { "2099-2": { start: "2099-09-02", end: "2099-12-15", no_class: [{ date: "2099-10-09", name: "한글날" }] } } } }).terms[0]);
  const first = (campus.homes && campus.homes[0] && campus.homes[0][0]) || ids[0];
  const want = T.widgetData([{ t, entries: T.reconcile(t, new Map()) }], { minutes: (a, b) => travel(campus, "flat").minutes(a, b), home: first, colors: "cls",
    scheme: "dark", themeOff: "xmas-2099" });
  out.store = { same: JSON.stringify(got) === JSON.stringify(want), sems: got.terms.map((x) => [x.sem, x.title]),
    walks: got.terms[0].days[0].map((l) => l.walk), noCampus: T.widgetDataFromStore({ get: (k) => rows[k], keys: Object.keys(rows) }).terms[0].days[0].map((l) => l.walk),
    nothing: T.widgetDataFromStore({ get: () => undefined, keys: [] }), theme: [got.scheme, got.themeOff] };
}

// 5) 크리스마스 트리 자리(디자인 157판, update142): 별 = 시작이 가장 이른 칸, 줄기 = 끝이 가장 늦은 칸, 잎 = 나머지를 위에서 아래로 여섯 칸에 나눔
{
  const e = (key, ...ms) => ({ key, meetings: ms.map(([day, start, end]) => ({ day, start, end })) });
  const slots = (list, opts) => Object.fromEntries(T.treeSlots(list, opts));
  out.tree = {
    names: T.TREE_SLOTS,
    // 위젯 자료: 생명과학 1(월·수 9:30)이 별, 통계학(금 14:15에 끝남)이 줄기, 대학 글쓰기 1 이 잎 하나 → leaf-1. 시간 미정은 칸이 없어 세지 않는다
    widget: data.terms[0].days.map((d) => d.map((l) => [l.name, l.tree])),
    spring: data.terms[1].days.flat().map((l) => l.tree), // 항목 하나면 별만
    none: slots([]), untimed: slots([e("a"), e("b", [7, 600, 650]), e("c", [1, 600, 600])]),
    one: slots([e("a", [0, 540, 600])]),
    two: slots([e("late", [2, 900, 990]), e("early", [0, 540, 600])]),
    // 같은 시작이면 앞 요일이 별, 같은 끝이면 뒤 요일이 줄기. 요일까지 같으면 별은 먼저 넣은 것, 줄기는 나중에 넣은 것
    tieDay: slots([e("tue", [1, 540, 600]), e("mon", [0, 540, 600]), e("thu", [3, 900, 960]), e("fri", [4, 900, 960])]),
    tieSame: slots([e("a", [0, 540, 600]), e("b", [0, 540, 600]), e("c", [2, 900, 960]), e("d", [2, 900, 960])]),
    // 별이 가장 늦게도 끝나면 줄기는 그 밖에서 가장 늦게 끝나는 것
    starLast: slots([e("long", [0, 540, 1200]), e("mid", [1, 600, 700]), e("end", [2, 700, 1000])]),
    // 한 항목은 요일이 달라도 한 자리, 같은 열쇠는 하나로 센다
    merged: slots([e("x", [0, 600, 650]), e("y", [1, 540, 590]), e("x", [4, 1000, 1100])]),
    // 잎이 n개면 i번째는 ⌊i × 6 ÷ n⌋ + 1번 잎(위는 옅고 아래는 짙다)
    leaves: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => {
      const list = [e("s", [0, 400, 450]), ...Array.from({ length: n }, (_, i) => e(`l${i}`, [i % 5, 500 + i * 10, 540 + i * 10])), e("t", [4, 1300, 1400])];
      const got = T.treeSlots(list);
      return Array.from({ length: n }, (_, i) => got.get(`l${i}`));
    }),
    // 다른 꼴의 항목(친구 사본 등)은 key·meetings 로 읽는다
    custom: slots([{ id: "p", ms: [{ day: 0, start: 600, end: 700 }] }, { id: "q", ms: [{ day: 0, start: 500, end: 550 }] }], { key: (x) => x.id, meetings: (x) => x.ms }),
  };
}

console.log(JSON.stringify(out));
