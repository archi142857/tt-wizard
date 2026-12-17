// tests/test_account.py 가 부른다: web/js/admin-feedback.js(관리자 화면의 열린 의견, update206)를 지어낸 토큰과 GitHub 답으로 돌려 JSON 으로 찍는다.
// GitHub 에 묻지 않는다: fetch 와 localStorage 를 바꿔 끼운다. 모듈을 새로 부르는 것이 화면을 새로 불러온 것이다(열쇠는 메모리에만 있다).
const ISSUES = "https://api.github.com/repos/archi142857/tt-wizard-feedback/issues?state=open&per_page=100";
const token = (c) => ["github", "pat", c.repeat(40)].join("_"); // 지어낸 것
const H1 = "a1".repeat(32), H2 = "b2".repeat(32); // 비밀번호를 섞은 값 자리
const box = new Map();
globalThis.localStorage = { getItem: (k) => (box.has(k) ? box.get(k) : null), setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k) };

const issue = (number, label, title, extra = {}) => ({ number, title, body: `글 ${number}`, created_at: `2026-12-${number}T03:00:00Z`, labels: label ? [{ name: label }] : [], ...extra });
const GOOD = { status: 200, body: [issue(17, "bug", "[버그] <img src=x onerror=alert(1)> 검색이 안 돼요"), issue(16, "", "합치기 요청", { pull_request: {} }), issue(15, "enhancement", "[제안]  [제안] 두 번 적음"),
  issue(14, "documentation", "[출처] "), issue(13, "", "[의견] 이름표 없음"), issue(12, "", null)] };
let answer = GOOD, calls = [];
globalThis.fetch = async (url, o = {}) => {
  calls.push([String(url), (o.headers || {}).Authorization, o.cache, o.credentials, o.referrerPolicy]);
  if (answer === "offline") throw new TypeError("Failed to fetch");
  return { ok: answer.status === 200, status: answer.status, json: async () => structuredClone(answer.body ?? {}) };
};
let copy = 0;
const fresh = () => import(`../web/js/admin-feedback.js?copy=${copy += 1}`);
const code = (p) => p.then(() => "됨", (e) => e.code);
const out = {};

// 처음: 비밀번호를 넣기 전에는 닫힘, 넣으면 토큰을 묻는다. 꼴이 다른 것은 GitHub 에 묻지도 않는다
let m = await fresh();
out.before = [await m.list(), (await m.hold(H1), await m.list())];
out.shape = [await code(m.link("")), await code(m.link(`ghp_${"x".repeat(36)}`)), await code(m.link("github_pat_짧음")), calls.length];

// 못 쓰는 토큰은 두지 않는다
for (const [name, a] of [["bad", { status: 401 }], ["other", { status: 404 }], ["scope", { status: 403, body: { message: "Resource not accessible by personal access token" } }],
  ["often", { status: 403, body: { message: "API rate limit exceeded" } }], ["down", { status: 502 }], ["offline", "offline"]]) {
  answer = a;
  out[name] = await code(m.link(token("n")));
}
out.kept = box.size;

// 넣으면 잠가서 두고, 제목(머리말은 떼고)과 번호와 종류와 날을 넘긴다(글은 넘기지 않는다)
answer = GOOD;
calls = [];
out.link = await code(m.link(`  ${token("k")}\n`));
out.call = calls[0][1] === `Bearer ${token("k")}` && calls[0][0] === ISSUES && calls[0].slice(2).join() === "no-store,omit,no-referrer";
out.stored = [[...box.keys()], [...box.values()].some((v) => v.includes(token("k")) || v.includes("k".repeat(8)) || v.includes(H1))];
out.list = await m.list();
out.left = /onerror|두 번 적음|이름표 없음|글 1/.test([...box.entries()].flat().join(" "));

// 화면을 새로 불러오면 닫혀 있다가 같은 비밀번호로 열린다. 다른 비밀번호로는 안 열린다
m = await fresh();
out.again = [await m.list(), (await m.hold(H2), await m.list()), (await m.hold(H1), (await m.list()).rows.length)];
// 비밀번호를 바꾸면 새 열쇠로 다시 잠근다
const was = [...box.values()][0];
await m.rekey(H2);
out.rekey = [[...box.values()][0] !== was, (await m.list()).rows.length];
m = await fresh();
await m.hold(H2);
out.rekey.push((await m.list()).rows.length);
// 잠그면 열쇠가 없다. 열쇠가 없을 때 비밀번호만 바꾸면 둔 것은 안 열린다(토큰을 다시 묻는다)
m.drop();
out.drop = [await m.list(), await code(m.link(token("k"))), (await m.rekey(H1), await m.list())];
await m.hold(H2);

// 두었던 토큰이 끝났거나 권한이 바뀌면 까닭을 알리고, 잠깐 안 되는 것은 못 불러온 것이다
for (const [name, a] of [["ended", { status: 401 }], ["narrowed", { status: 404 }], ["cut", "offline"], ["error", { status: 500 }]]) {
  answer = a;
  out[name] = await m.list().catch((e) => e.code);
}
answer = { status: 200, body: [] };
out.empty = await m.list(); // GitHub 가 다시 되면 둔 토큰으로 그대로 된다
out.page = [m.PAGE, m.NEW_TOKEN];
console.log(JSON.stringify(out));
