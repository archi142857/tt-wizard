// tests/test_inapp.py 가 부른다: 앱 안 브라우저에서 링크를 밖으로 넘기는 네 곳(web/index.html, web/f/, web/t/ 의 머리 스크립트와 js/app.js 의 hostGo)을 지어낸 브라우저에서 돌린다.
// 머리 스크립트는 모듈을 부를 수 없어 js/inapp.js 의 조건을 따로 적었다. 그래서 같은 앱을 같은 길로 내보내는지 여기서 견준다.
// 표준 입력으로 [{ page: ""|"f/"|"t/", ua, hash, sent?, storage?, hidden? } | { app, ua, url }] 를 받아 답을 JSON 으로 찍는다:
//   머리 스크립트 { out: 밖으로 넘긴 주소, how: "meta"|"href"|"", at: 웹 앱으로 간 때(0 = 바로, 2000, "back" = 돌아왔을 때, null = 안 갔다), to: 그 주소, kept: 적어 둔 링크 }
//   hostGo { out, how: "href"|"open"|"" }
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = (path) => readFileSync(new URL(`../web/${path}`, import.meta.url), "utf8");
const codes = new Map();
const once = (key, make) => (codes.has(key) ? codes : codes.set(key, make())).get(key); // 큰 파일이라 한 번만 읽는다
const HOME = "https://archi142857.github.io";

/** 머리 스크립트 하나를 돌린다. sent = 이 창에서 이미 넘긴 링크, storage: false = 저장 공간을 못 쓰는 창, hidden = 밖으로 나가 이 페이지가 가려졌다 */
function head({ page, ua, hash, sent, storage = true, hidden = false }) {
  const key = page ? "ttw.hostOut" : "ttw.kakaoOut";
  const code = once(page, () => [...read(`${page}index.html`).matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((x) => x.includes(key)));
  const got = { out: "", how: "", at: null, to: "", kept: sent || null }, waits = [], heard = {};
  const hear = (type, f) => (heard[type] ||= []).push(f), fire = (type) => (heard[type] || []).splice(0).forEach((f) => f());
  let clock = 0;
  const leave = (how, a) => { got.out = a; got.how = how; };
  const document = { visibilityState: "visible", addEventListener: hear, write: (x) => leave("meta", /^<meta http-equiv="refresh" content="0;url=([^"<>]*)">$/.exec(x)?.[1] ?? `글이 깨졌다: ${x}`) };
  const location = {
    origin: HOME, pathname: `/tt-wizard/${page}`, hash,
    get href() { return HOME + this.pathname + hash; },
    set href(a) { leave("href", a); },
    replace(a) { got.at = clock; got.to = a; },
  };
  const box = { navigator: { userAgent: ua }, location, document, addEventListener: hear, setTimeout: (f, ms) => waits.push([ms, f]) };
  Object.defineProperty(box, "sessionStorage", { get() {
    if (!storage) throw new Error("저장 공간을 못 쓴다");
    return { getItem: () => got.kept, setItem: (k, x) => { if (k !== key) throw new Error(k); got.kept = x; } };
  } });
  vm.runInNewContext(code, box);
  fire("DOMContentLoaded");
  fire("load");
  if (hidden) document.visibilityState = "hidden";
  for (const [ms, f] of waits.sort((a, b) => a[0] - b[0])) { clock = ms; f(); }
  if (hidden) { clock = "back"; document.visibilityState = "visible"; fire("visibilitychange"); }
  return got;
}

/** 로그인 버튼을 눌렀을 때 밖에서 여는 길(js/app.js 의 hostGo). 길을 모르는 앱이면 빈 글 */
function press({ app, ua, url }) {
  const code = once("app", () => /\nconst hostGo = ([\s\S]*?\n\});\n/.exec(read("js/app.js")));
  if (!code) throw new Error("js/app.js 에서 hostGo 를 못 찾았다. 꼴이 바뀌었으면 이 줄도 고친다");
  const got = { out: "", how: "" };
  const go = new Function("HOST", "HOST_IOS", "location", "window", `return ${code[1]}`)(app, /\b(?:iPhone|iPad|iPod)\b/.test(ua),
    { set href(a) { got.out = a; got.how = "href"; } }, { open(a) { got.out = a; got.how = "open"; } });
  if (go) go(url);
  return got;
}

console.log(JSON.stringify(JSON.parse(readFileSync(0, "utf8")).map((x) => ("page" in x ? head(x) : press(x)))));
