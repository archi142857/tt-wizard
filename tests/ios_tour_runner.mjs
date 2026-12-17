// 시뮬레이터 순회의 화면 쪽(tests/ios_tour.js)을 가짜 화면에서 돌려 본다: 일감을 읽어 한 번만 하고, 긴 답은 나눠 보내고, 못 한 일과 오류를 적나(test_ios_tour.py)
import { readFileSync } from "node:fs";
import vm from "node:vm";

const lines = [], kept = new Map(), heard = {};
let job = "", asked = [];
const screen = {
  console: { log: (text) => lines.push(text) },
  setTimeout, performance, navigator: { userAgent: "시험" }, location: { href: "capacitor://localhost/" },
  sessionStorage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) },
  document: { querySelectorAll: () => [], querySelector: () => null },
  addEventListener: (name, run) => { heard[name] = run; },
  fetch: async (url) => {
    asked.push(url);
    if (!job) throw new TypeError("Load failed"); // 앱은 없는 파일을 거절로 답한다
    return { ok: true, text: async () => job };
  },
};
screen.window = screen;
const page = vm.createContext(screen);
const source = readFileSync(new URL("ios_tour.js", import.meta.url), "utf8");
vm.runInContext(source.replace("__JOB__", "/tmp/job.js"), page);

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
async function give(name, code) {
  const from = lines.length;
  job = `// ${name}\n${code}\n`;
  for (let i = 0; i < 60 && !lines.slice(from).some((l) => /TOUR (done|fail)/.test(l)); i++) await wait(50);
  await wait(450); // 파일이 남아 있어도 또 하지 않는다
  return lines.slice(from);
}

const out = { hello: lines.slice(), empty: asked.length > 0 };
out.sum = await give("a1", "return 1 + (await T.until(() => 2, 100));");
out.long = await give("a2", "return 'ㄱ'.repeat(7000);");
out.nothing = await give("a3", "await T.sleep(1);");
out.fail = await give("a4", "throw new Error('못 했다');");
out.wrong = await give("a5", "return (;");
out.late = await give("a6", "return await T.until(() => false, 150, '오지 않는 것');");
job = "";
const from = lines.length;
heard.error({ message: "x is not defined", filename: "app.js", lineno: 3 });
heard.unhandledrejection({ reason: new Error("거절") });
out.trouble = lines.slice(from).map((l) => l.split("\n")[0].slice(0, 80));
out.path = asked[0].split("?")[0];
// 인텔 맥이면 두 배로 쉰다(window.tourSlow 는 ios_tour.py put 이 조각 앞에 적는다)
const pauses = [];
const lazy = { ...screen, tourSlow: 2, setTimeout: (run, ms) => { pauses.push(ms); return setTimeout(run, Math.min(ms, 5)); },
  fetch: async () => ({ ok: true, text: async () => "// b1\nawait T.sleep(33);\n" }) };
lazy.window = lazy;
vm.runInContext(source.replace("__JOB__", "/tmp/job.js"), vm.createContext(lazy));
await wait(300);
out.slow = pauses.includes(66) && !pauses.includes(33);
console.log(JSON.stringify(out));
process.exit(0);
