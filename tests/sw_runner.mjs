// 서비스 워커의 설치를 가짜 캐시로 돌린다. node tests/sw_runner.mjs <web/sw.js> <semesters.json 글 | -> → 설치 때 저장한 주소들(JSON)
import { readFileSync } from "node:fs";
import vm from "node:vm";

const [path, list] = process.argv.slice(2), base = "https://example.org/app/", on = {}, saved = new Map();
class Request { constructor(url, init = {}) { this.url = new URL(url, base).href; this.cache = init.cache; } }
const cache = {
  add: async (r) => {
    if (r.url.endsWith("data/semesters.json") && list === "-") throw new Error("404");
    saved.set(r.url, r.cache);
  },
  match: async (url) => (saved.has(url) && url.endsWith("data/semesters.json") ? { json: async () => JSON.parse(list) } : undefined),
};
let skipped = 0;
const self = { location: { href: `${base}sw.js`, origin: "https://example.org" }, addEventListener: (name, f) => { on[name] = f; }, skipWaiting: () => { skipped += 1; } };
vm.runInNewContext(readFileSync(path, "utf8"), { self, URL, Request, caches: { open: async () => cache }, setTimeout, console });
let done;
on.install({ waitUntil: (p) => { done = p; } });
await done;
console.log(JSON.stringify({ skipped, files: [...saved.keys()].map((u) => u.slice(base.length)) }));
