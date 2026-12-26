// tests/test_account.py 가 부른다: 관리자 화면의 줄에 남이 적은 글(공개 이슈의 제목, Google Play 리뷰의 제목과 글)이 글자로만 들어가는지(법무 12/17, update214, update259).
// 화면 코드의 h(app.js)와 rowLink(admin.js)를 그대로 꺼내, HTML 로 읽는 길이 막힌 작은 문서에 그려서 나온 나무를 JSON 으로 찍는다.
import { readFileSync } from "node:fs";
const source = (name) => readFileSync(new URL(`../web/js/${name}`, import.meta.url), "utf-8").replaceAll("\r\n", "\n");
const cut = (text, from, to) => { const i = text.indexOf(from), j = text.indexOf(to, i); if (i < 0 || j < 0) throw new Error(`없음: ${from}`); return text.slice(i, j + to.length); };

class El {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.kids = []; this.nodeType = 1; }
  set className(v) { this.attrs.class = v; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  get style() { return { setProperty: (k, v) => { (this.attrs.style ??= {})[k] = String(v); } }; }
  append(...xs) { for (const x of xs) this.kids.push(typeof x === "string" ? x : x.tree ?? x); }
  get tree() { return [this.tag, this.attrs, ...this.kids]; }
}
for (const name of ["innerHTML", "outerHTML"]) Object.defineProperty(El.prototype, name, { set() { throw new Error(`${name} 에 넣음`); } });
for (const name of ["insertAdjacentHTML", "setHTML", "setHTMLUnsafe"]) El.prototype[name] = () => { throw new Error(`${name} 를 부름`); };

const app = source("app.js"), ui = source("admin.js");
const make = new Function("document", "svg", `${cut(app, "function h(tag", "\n}\n")}
${cut(ui, "const away = ", "\n")}
${cut(ui, "const comma = ", "\n")}
${cut(ui, "const dayOf = ", "\n")}
${cut(ui, "const rowLink = ", ";\n")}
${cut(ui, "const PLAY_REVIEWS = ", "\n")}
${cut(ui, "const reviewsLine = ", "svg(\"next\", 16)));\n")}
${cut(ui, "const reviewRow = ", "\n")}
${cut(ui, "const starRow = ", "}));\n")}
return { rowLink, starRow, reviewsLine, reviewRow };`);
const { rowLink, starRow, reviewsLine, reviewRow } = make({ createElement: (tag) => new El(tag) }, (name) => `(${name})`);
const { titles, reviews } = JSON.parse(process.argv[2]);
// 스토어 별점 한 줄(update229): 받은 때, 평균이 아직 없거나 안 열린 때, 못 받은 때
const play = "https://play.google.com/store/apps/details?id=com.ttwizard.app", apple = "https://apps.apple.com/kr/app/id6700000000";
const stars = [[{ url: play, count: 1204, stars: 4.67 }, { url: apple, count: 3, stars: 5 }], [{ url: play, count: 0, stars: null }, { url: "", count: 0, stars: null }],
  [{ url: play, count: null, stars: null, late: true }, { url: "", count: null, stars: null, late: false }]].map(([p, i]) => starRow({ play: p, ios: i }).tree);
console.log(JSON.stringify({ rows: titles.map((t) => rowLink("https://github.com/x/y/issues/1", t, "버그 제보 · #1 · 12월 28일", null).tree), stars,
  line: reviewsLine(reviews).tree, reviews: reviews.map((x) => reviewRow(x).tree) }));
