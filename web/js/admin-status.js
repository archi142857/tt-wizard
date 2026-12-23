// TT Wizard 관리자 화면이 보이는 공개 정보(웹만, update204): GitHub 의 자동 작업과 공개 이슈, 웹이 이미 내보내는 자료 파일. 화면은 admin.js, 서버 일은 admin-core.js.
// 스토어 앱 묶음에는 넣지 않는다(scripts/build_app.py). 로그인도 토큰도 쓰지 않고 누구나 볼 수 있는 것만 읽는다. 회원, 신고, 의견은 여기서 다루지 않는다.
// GitHub 는 한 인터넷 주소에서 한 시간에 60번까지만 답한다: 열 때 네댓 번 묻고, 같은 것은 2분 동안 다시 묻지 않는다(새로고침을 이어 눌러도).
//
//   runs()      → { jobs: [{ file, name, state: 'ok'|'bad'|'run'|'none', at, url }], old: 편람 갱신이 하루 넘게 멈췄나, web, main: { title, at, url } | null }
//                 web 은 마지막으로 나간 웹 배포, main 은 아직 안 나간 커밋(다 나갔으면 null). main 가지의 것만 본다(출시용 앱 빌드는 태그에서 돌아 가지를 보지 않는다)
//   blank()     → 아직 모르는 작업 여섯(모두 'none'). 불러오는 동안과 못 받았을 때 이름을 남긴다
//   issues()    → { count, rows: [{ number, title, at, url }] }   열린 이슈(합치기 요청은 뺀다): 모두의 수와 새것 ROWS 개
//   facts()     → { terms: [{ id, name, rooms, at }], policy: { on, next } | null }   편람 둘(새것이 뒤)과 개인정보 처리방침. 웹 자료 data/*.json 에서
//   when(iso)   → 오늘이면 '20:41', 아니면 '12월 27일 22:10'. day(iso) → '12월 27일'
//   memberKey(글), memberHit(회원, 열쇠)   회원 찾기: 불러온 줄에서 거를 때와 서버에 물을 때(admin-core findMembers)가 같은 꼴
// 시험 tests/admin_status_runner.mjs 는 지어낸 답으로만 본다(GitHub 에 묻지 않는다)

import { handleKey } from "./sync.js";

export const REPO = "archi142857/tt-wizard";
export const PAGE = `https://github.com/${REPO}`;
const API = `https://api.github.com/repos/${REPO}`;
const KEEP = 120000, WAIT = 15000, DAY = 86400000, ROWS = 3;
const SYNC = "sync.yml", WEB = "pages.yml", RELEASE = "release.yml", IOS = "ios-release.yml";
const JOBS = [[SYNC, "편람 갱신"], [WEB, "웹 배포"], ["cleanup-signups.yml", "가입 정리"], ["firebase.yml", "규칙 시험"], ["app.yml", "앱 빌드 확인"], [RELEASE, "출시용 앱 빌드"]];
const TERM = { 1: "1학기", S: "여름학기", 2: "2학기", W: "겨울학기" };

const kept = new Map();   // 주소 → { at, got }: KEEP 동안 다시 묻지 않는다
const before = new Map(); // 작업 파일 → 실행들: 새것 100개 안에 없는 작업은 따로 묻고, 더 새것이 100개 안에 나올 때까지 그대로 쓴다
const titles = new Map(); // 합치기 커밋 → 보일 제목(커밋은 바뀌지 않는다)

function ask(path) {
  const had = kept.get(path);
  if (had && Date.now() - had.at < KEEP) return had.got;
  const got = fetch(`${API}${path}`, { referrerPolicy: "no-referrer", credentials: "omit", signal: AbortSignal.timeout ? AbortSignal.timeout(WAIT) : null }).then((r) => {
    if (!r.ok) throw new Error(`GitHub ${r.status}`); // 403 과 429 는 한 시간 한도를 넘은 것
    return r.json();
  });
  kept.set(path, { at: Date.now(), got });
  got.catch(() => kept.delete(path)); // 못 받은 것은 남기지 않는다: '다시 시도'가 정말 다시 묻게
  return got;
}

// ---------------------------------------------------------------- 자동 작업

const listOf = (x) => (x && Array.isArray(x.workflow_runs) ? x.workflow_runs : []);
const fileOf = (r) => (/([\w.-]+\.ya?ml)(@|$)/.exec(String(r.path || "")) || ["", ""])[1];
const runPage = (r) => `${PAGE}/actions/runs/${Number(r.id)}`;
const passed = (r) => r.status === "completed" && r.conclusion === "success";
/** 실행 하나의 결과와 때. 취소하거나 건너뛴 실행은 null(그 앞의 실행을 본다) */
function look(r) {
  if (r.status !== "completed") return { state: "run", at: r.run_started_at || r.created_at };
  if (passed(r)) return { state: "ok", at: r.updated_at };
  return ["cancelled", "skipped", "neutral", "stale"].includes(r.conclusion) ? null : { state: "bad", at: r.updated_at };
}

const unknown = ([file, name]) => ({ file, name, state: "none", at: null, url: `${PAGE}/actions/workflows/${file}` });
export const blank = () => JOBS.map(unknown);

export async function runs(now = Date.now()) {
  const page = listOf(await ask("/actions/runs?per_page=100")), lists = {};
  await Promise.all([...JOBS.map(([file]) => file), IOS].map(async (file) => {
    const here = page.filter((r) => fileOf(r) === file && (file === RELEASE || r.head_branch === "main"));
    lists[file] = here.some(look) ? here : [...here, ...await earlier(file)];
  }));
  const jobs = blank().map((j) => {
    const r = j.file === RELEASE ? last([lists[RELEASE].find(look), lists[IOS].find(look)]) : lists[j.file].find(look);
    return r ? { ...j, ...look(r), url: runPage(r) } : j;
  });
  const { web, main } = liveOf(lists[WEB]);
  return { jobs, old: stopped(lists[SYNC], now), web: await named(web), main: await named(main) };
}

/** 출시용 앱 빌드는 안드로이드(release)와 아이폰(ios-release)이 따로 돈다. 칸은 하나라 실패한 것, 도는 것, 나중에 끝난 것의 차례로 하나를 보인다 */
const last = (two) => two.filter(Boolean).map((r) => [["bad", "run", "ok"].indexOf(look(r).state), -Date.parse(look(r).at), r]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2])[0];

async function earlier(file) {
  if (before.has(file)) return before.get(file);
  try {
    const list = listOf(await ask(`/actions/workflows/${file}/runs?per_page=5${file === RELEASE ? "" : "&branch=main"}`));
    if (list.length && list.every((r) => r.status === "completed")) before.set(file, list);
    return list;
  } catch {
    return []; // 이 작업만 '결과 모름'
  }
}

/** 마지막 성공이 하루보다 오래됐나. 받은 것 가운데 성공이 없으면 그 가운데 가장 오래된 실행부터 센다. 실행이 하나도 없으면 모르는 것이라 false */
function stopped(list, now) {
  const ok = list.find(passed), last = list[list.length - 1];
  return !!last && now - Date.parse(ok ? ok.updated_at : last.created_at) > DAY;
}

/** 웹에 나가 있는 것과 아직 안 나간 커밋: main 에 커밋이 올라올 때마다 웹 배포가 도니, 가장 새 배포의 커밋이 마지막으로 나간 것과 다르면 그 커밋이 아직이다 */
function liveOf(list) {
  const done = list.find(passed), top = list[0];
  const row = (r, at) => ({ sha: String(r.head_sha || ""), title: headline(r.head_commit && r.head_commit.message), at, url: runPage(r) });
  return { web: done ? row(done, done.updated_at) : null,
    main: top && !(done && done.head_sha === top.head_sha) ? row(top, (top.head_commit && top.head_commit.timestamp) || top.created_at) : null };
}

/** 커밋 제목의 한국어 쪽('한글 / English') */
const headline = (message) => String(message || "").split("\n")[0].split(" / ")[0].trim();

/** 합치기 커밋의 제목('Merge branch …')은 무엇이 나갔는지 말해 주지 않는다: 그 안의 가장 새 커밋 제목으로 바꾼다 */
async function named(row) {
  if (!row || !/^Merge /.test(row.title) || !/^[0-9a-f]{40}$/.test(row.sha)) return row;
  if (!titles.has(row.sha)) {
    const list = await ask(`/commits?sha=${row.sha}&per_page=10`).catch(() => null);
    if (!Array.isArray(list)) return row;
    const own = list.find((c) => (c.parents || []).length < 2);
    titles.set(row.sha, (own && headline(own.commit && own.commit.message)) || row.title);
  }
  return { ...row, title: titles.get(row.sha) };
}

// ---------------------------------------------------------------- 공개 이슈

export async function issues() {
  const got = await ask("/issues?state=open&per_page=100");
  const rows = (Array.isArray(got) ? got : []).filter((x) => !x.pull_request);
  return { count: rows.length, rows: rows.slice(0, ROWS).map((x) => ({ number: Number(x.number), title: String(x.title || ""), at: x.created_at, url: `${PAGE}/issues/${Number(x.number)}` })) };
}

// ---------------------------------------------------------------- 자료

export async function facts(now = Date.now()) {
  const [sem, notify, policy] = await Promise.all(["semesters", "notify", "policy"].map((f) => fetch(`data/${f}.json`, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)));
  if (!sem) throw new Error("data/semesters.json");
  return factsOf(sem, notify, policy, new Date(now + 9 * 3600000).toISOString().slice(0, 10));
}

/** 편람: semesters.json 의 새 학기 둘(셋째 칸이 있는 것은 편람이 아직 없는 학기). 바뀐 강의실: 최근 30일 것만 든 notify.json 에서 분반마다 한 번씩. today: 한국 날짜 */
export function factsOf(sem, notify, policy, today) {
  const terms = (sem.list || []).filter((x) => x.length < 3).slice(0, 2).reverse().map(([id]) => {
    const rooms = new Set();
    for (const c of (notify && notify.changes) || []) {
      if (c.term === id) for (const [section, v] of Object.entries(c.sections || {})) if (String(v.what).includes("강의실")) rooms.add(section);
    }
    return { id, name: `${id.slice(0, 4)}년 ${TERM[id.slice(5)] || id.slice(5)} 편람`, rooms: notify ? rooms.size : null, at: (sem.updated && sem.updated[id]) || "" };
  });
  const days = (policy ? [policy, ...(policy.past || [])] : []).filter((p) => p.next && (!p.docs || p.docs.includes("privacy"))).map((p) => p.next).sort();
  return { terms, policy: days.length ? { on: days.filter((d) => d <= today).pop() || "", next: days.find((d) => d > today) || "" } : null };
}

// ---------------------------------------------------------------- 때와 찾기

const two = (n) => String(n).padStart(2, "0");
export const day = (iso) => { const d = new Date(iso); return iso && !Number.isNaN(d.getTime()) ? `${d.getMonth() + 1}월 ${d.getDate()}일` : ""; };
export function when(iso, now = new Date()) {
  const d = new Date(iso), on = day(iso);
  if (!on) return "";
  const time = `${two(d.getHours())}:${two(d.getMinutes())}`;
  return d.toDateString() === now.toDateString() ? time : `${on} ${time}`;
}

/** 찾는 글 → 열쇠 꼴(sync.js handleKey 와 같게 소문자로, 띄어쓰기 없이) */
export const memberKey = (text) => String(text ?? "").toLowerCase().replace(/\s/g, "");
/** '닉네임#번호'의 앞부분이거나 번호의 앞부분이면 맞다. '영표#48'처럼 닉네임과 번호를 같이 적어도 된다 */
export const memberHit = ({ nick, tag }, key) => handleKey(nick, tag).startsWith(key) || String(tag).startsWith(key.replace(/^#/, ""));
