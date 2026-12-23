// tests/test_account.py 가 부른다: web/js/admin-status.js(관리자 화면이 보이는 공개 정보, update204)를 지어낸 GitHub 답과 웹 자료로 돌려 JSON 으로 찍는다.
// GitHub 에 묻지 않는다: fetch 를 바꿔 끼우고, 표에 없는 주소는 403 으로 답한다. 장면마다 모듈을 새로 불러 남은 답이 섞이지 않게 한다.
const API = "https://api.github.com/repos/archi142857/tt-wizard";
const local = (...d) => new Date(...d).toISOString(); // 어느 시간대에서 돌려도 같은 글이 나오게 이 기기의 시각으로 만든다
const NOW = new Date(2026, 11, 28, 20, 41).getTime();
const sha = (c) => c.repeat(40);

let table = {}, calls = [];
globalThis.fetch = async (url, options = {}) => {
  calls.push([String(url).replace(API, ""), Object.keys(options.headers || {}).length, options.referrerPolicy || "", options.credentials || ""]);
  const got = table[String(url).replace(API, "")];
  return got === undefined ? { ok: false, status: 403, json: async () => ({}) } : { ok: true, status: 200, json: async () => structuredClone(got) };
};
let copy = 0;
async function fresh(next) {
  table = next;
  calls = [];
  return import(`../web/js/admin-status.js?copy=${copy += 1}`);
}
let id = 100;
const run = (file, at, extra = {}) => ({ id: id += 1, path: `.github/workflows/${file}`, head_branch: "main", head_sha: sha("a"), status: "completed", conclusion: "success",
  created_at: at, run_started_at: at, updated_at: at, head_commit: { message: "로드맵을 넓은 화면에 맞춤 / Fit the roadmap to wide screens\n\n본문", timestamp: at }, ...extra });
const PAGE = "/actions/runs?per_page=100";
const brief = (s, r) => ({ jobs: r.jobs.map((j) => [j.file, j.name, j.state, s.when(j.at, new Date(NOW)), j.url.replace("https://github.com/archi142857/tt-wizard", "")]), old: r.old,
  web: r.web && [r.web.title, s.when(r.web.at, new Date(NOW))], main: r.main && [r.main.title, s.when(r.main.at, new Date(NOW))] });
const out = {};

// 보통 때: 취소한 실행은 건너뛰고 그 앞의 것, 다른 가지의 규칙 시험은 보지 않고, 100개 안에 없는 출시용 앱 빌드 둘만 따로 묻는다(안드로이드는 태그에서 돈 것)
{
  const t = (h, m, d = 28) => local(2026, 11, d, h, m);
  const s = await fresh({
    [PAGE]: { workflow_runs: [run("pages.yml", t(20, 40), { status: "in_progress", conclusion: null, head_sha: sha("b"), head_commit: { message: "관리자 화면을 대시보드로 바꿈 / Turn", timestamp: t(20, 39) } }),
      run("sync.yml", t(20, 30), { conclusion: "cancelled" }), run("sync.yml", t(20, 10)), run("pages.yml", t(19, 32)), run("firebase.yml", t(19, 0), { head_branch: "backend-x", conclusion: "failure" }),
      run("cleanup-signups.yml", t(4, 0)), run("app.yml", t(22, 15, 27), { conclusion: "failure" }), run("firebase.yml", t(22, 14, 27))] },
    "/actions/workflows/release.yml/runs?per_page=5": { workflow_runs: [run("release.yml", t(18, 2, 16), { head_branch: "v1.0.0" })] },
    "/actions/workflows/ios-release.yml/runs?per_page=5&branch=main": { workflow_runs: [run("ios-release.yml", t(1, 10, 24))] },
  });
  out.usual = brief(s, await s.runs(NOW));
  out.usualCalls = calls.map(([u]) => u);
  out.headers = calls.every(([, n, ref, cred]) => n === 0 && ref === "no-referrer" && cred === "omit"); // 로그인도 토큰도 어디서 왔는지도 보내지 않는다
  await s.runs(NOW);
  out.again = calls.length; // 2분 안에는 다시 묻지 않는다
  out.atToday = [s.when(t(20, 10), new Date(NOW)), s.when(t(22, 15, 27), new Date(NOW)), s.day(t(22, 15, 27)), s.when(null), s.when("그냥 글")];
}

// 출시용 앱 빌드 한 칸에 안드로이드와 아이폰 가운데 무엇을 보이나(id 1 이 안드로이드, 2 가 아이폰)
{
  const t = (d) => local(2026, 11, d, 12, 0), bad = { conclusion: "failure" }, busy = { status: "in_progress", conclusion: null };
  out.stores = {};
  for (const [name, a, i] of [["둘 다 성공", [18, {}], [24, {}]], ["아이폰 실패", [25, {}], [24, bad]], ["안드로이드 실패", [18, bad], [24, {}]], ["도는 중", [25, busy], [24, {}]], ["아이폰만", null, [24, {}]], ["안드로이드만", [18, {}], null], ["없음", null, null]]) {
    const list = (file, n, x) => x && { workflow_runs: [{ ...run(file, t(x[0]), x[1]), id: n }] };
    const s = await fresh({ [PAGE]: { workflow_runs: [] }, ...(a ? { "/actions/workflows/release.yml/runs?per_page=5": list("release.yml", 1, a) } : {}),
      ...(i ? { "/actions/workflows/ios-release.yml/runs?per_page=5&branch=main": list("ios-release.yml", 2, i) } : {}) });
    const j = (await s.runs(NOW)).jobs[5];
    out.stores[name] = [j.state, j.state === "none" ? null : Number(j.url.split("/").pop())];
  }
}

// 합치기 커밋이 나갔을 때: 그 안의 가장 새 커밋 제목으로. 편람 갱신은 하루 넘게 실패뿐이라 멈춘 것, 물어도 없는 작업은 결과 모름
{
  const t = (h, m, d = 28) => local(2026, 11, d, h, m);
  const s = await fresh({
    [PAGE]: { workflow_runs: [run("sync.yml", t(20, 0), { conclusion: "failure" }), run("pages.yml", t(19, 0), { head_commit: { message: "Merge branch 'backend-x'", timestamp: t(18, 59) } }),
      run("sync.yml", t(19, 0, 27)), run("cleanup-signups.yml", t(4, 0)), run("firebase.yml", t(1, 0)), run("app.yml", t(1, 0))] },
    [`/commits?sha=${sha("a")}&per_page=10`]: [{ parents: [{}, {}], commit: { message: "Merge branch 'backend-x'" } }, { parents: [{}], commit: { message: "서버 읽기를 줄임 / Read less" } }],
  });
  out.merge = brief(s, await s.runs(NOW));
}

// 못 받으면 실패로 알리고, 다시 부르면 정말 다시 묻는다
{
  const s = await fresh({});
  const miss = [await s.runs(NOW).catch((e) => e.message), await s.issues().catch((e) => e.message)];
  table = { [PAGE]: { workflow_runs: [run("pages.yml", local(2026, 11, 28, 19, 0))] } };
  const later = await s.runs(NOW);
  out.miss = [miss, later.web.title, later.jobs.map((j) => j.state)];
}

// 공개 이슈: 합치기 요청은 빼고 모두의 수와 새것 셋. 주소는 번호로 만든다(받은 주소를 그대로 쓰지 않는다)
{
  const s = await fresh({ "/issues?state=open&per_page=100": [{ number: 15, title: "합치기 요청", pull_request: {}, created_at: local(2026, 11, 27) },
    ...[14, 12, 11, 9, 8, 3].map((number) => ({ number, title: `이슈 <b>${number}</b>`, html_url: "javascript:alert(1)", created_at: local(2026, 11, 26) }))] });
  const r = await s.issues();
  out.issues = [r.count, r.rows.length, { ...r.rows[0], at: s.day(r.rows[0].at) }];
}

// 자료: 새 학기 둘(편람이 아직 없는 학기는 뺀다), 바뀐 강의실은 분반마다 한 번, 처리방침은 시행 중인 것과 다음 것
{
  const s = await fresh({});
  const sem = { current: "2026-W", list: [["2027-1", "semesters/2026-1.json", "2026-1"], ["2026-W", "courses.json"], ["2026-2", "semesters/2026-2.json"], ["2026-S", "semesters/2026-S.json"]],
    updated: { "2026-W": "2026-12-28T18:00+09:00", "2026-2": "2026-11-16T23:01+09:00" } };
  const notify = { changes: [{ term: "2026-W", sections: { "a-001": { what: "강의실" }, "b-001": { what: "시간과 강의실" }, "c-001": { what: "시간" } } }, { term: "2026-W", sections: { "a-001": { what: "강의실" } } }] };
  const policy = { next: "2026-12-24", docs: ["privacy"], past: [{ next: "2026-12-10", docs: ["privacy", "terms"] }, { next: "2026-12-15", docs: ["privacy"] }, { next: "2026-12-20", docs: ["terms"] }] };
  out.facts = [s.factsOf(sem, notify, policy, "2026-12-17"), s.factsOf(sem, null, policy, "2026-12-24").policy, s.factsOf(sem, null, null, "2026-12-24")];
  table = { "data/semesters.json": sem, "data/policy.json": policy };
  out.fetched = [await s.facts(Date.parse("2026-12-23T15:30:00Z")), calls.map(([u]) => u)]; // 한국은 12월 24일 0시 반. notify.json 은 못 받았다
  table = {};
  out.noFacts = await s.facts().catch((e) => e.message);
}

// 회원 찾기: 닉네임#번호의 앞부분이나 번호의 앞부분. 띄어쓰기와 대소문자는 보지 않는다
{
  const { memberKey, memberHit } = await fresh({});
  const r = { nick: "TT Wizard", tag: "482193" };
  out.hits = ["tt", "TT W", "ttwizard#48", "48", "#4821", "wizard", "#93", "tt#", "#"].map((q) => memberHit(r, memberKey(q)));
}

process.stdout.write(JSON.stringify(out));
