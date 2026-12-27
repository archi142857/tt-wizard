// tests/test_app.py 가 부른다: 앱 연결 스크립트(app/src/native.js)를 가짜 Capacitor·브라우저 위에서 돌리고 결과를 JSON으로 출력한다.
// 자료 받기(네트워크 → 받아 둔 것 → 앱에 넣은 것, 늦은 응답 저장), 바탕 지도(앱에 넣은 것만), 자료가 아닌 요청, 안드로이드 뒤로 가기,
// 안드로이드 상태 바 글자색(기기 테마가 바뀔 때), 기기 브라우저로 여는 링크(에브리타임), 시간표 이미지(공유·저장·거절 code),
// 앱으로 연 주소(launchUrl·'ttw:open-url'), 링크 공유·앱 설정(TTWShell), 공유 카드의 바로 보내기(TTWShare), 홈 화면 위젯 자료(TTWWidget, 기기에 둔 값으로),
// 아이폰 동선 지도 위젯의 그림 넘기기(update207), 앱 안 업데이트(TTWUpdate·'ttw:app-update', update118), 기기 글자 크기(TTWDevice, update194), 이용 제한의 폰 알림에 로그인 맡기기(TTWNotify, update219), 웹에서는 아무것도 안 함.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const SRC = readFileSync(new URL("../app/src/native.js", import.meta.url), "utf8")
  .replace("__BUILD__", "B1").replace("__REMOTE__", "https://remote.example/tt/");
// 앱 묶음에서 native.js 는 js/ 에 들어가 './timetables.js'·'./engine.js' 를 부른다: 같은 자리(web/js/)에 있는 것처럼 돌린다
const script = (map) => new vm.Script(SRC.replace("__MAP__", map), { filename: fileURLToPath(new URL("../web/js/native.js", import.meta.url)),
  importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER });
const SCRIPT = script("app"), NO_MAP = script("web"); // 지도 자료를 넣은 묶음과 넣지 않은 묶음(아이폰, update213)

/** 아주 작은 localStorage(ttw. 열쇠들) */
function fakeStorage(init = {}) {
  const rows = new Map(Object.entries(init).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    rows,
    get length() { return rows.size; },
    key: (i) => [...rows.keys()][i] ?? null,
    getItem: (k) => (rows.has(k) ? rows.get(k) : null),
    setItem: (k, v) => { rows.set(k, String(v)); },
    removeItem: (k) => { rows.delete(k); },
    clear: () => { rows.clear(); },
  };
}

/** 아주 작은 IndexedDB: open → onupgradeneeded/onsuccess, transaction().objectStore().get/put */
function fakeIndexedDB() {
  const rows = new Map();
  const later = (fn) => setTimeout(fn, 0);
  const store = {
    get(key) { const req = {}; later(() => { req.result = rows.get(key); req.onsuccess && req.onsuccess(); }); return req; },
    put(value, key) { rows.set(key, structuredClone(value)); return {}; },
  };
  const db = { createObjectStore() { return store; }, transaction() { return { objectStore: () => store }; } };
  return {
    rows,
    open() { const req = { result: db }; later(() => { req.onupgradeneeded && req.onupgradeneeded(); req.onsuccess && req.onsuccess(); }); return req; },
  };
}

function setup({ native = true, http = null, online = true, platform = "android", bars = true, image = true, oldImage = false, sdk = 34, imageInfo = null,
  saveError = null, shell = true, shellError = null, firstRun = false, launchMethod = true, launchError = null, share = platform === "android", shareError = null, targets = null, launch, launchFails = false, appUrl = true, widget = platform === "android", widgetError = null,
  loading = false, maps = null, worker = "ok", store = {}, campus = null, auth = null, update = platform === "android" ? { status: "none", versionCode: 0, staleDays: -1, progress: -1 } : null, updateError = null, device = null, mapInside = true, idb = fakeIndexedDB(), calendar = false, notify = null, pick = null, keep = null,
  still = !!maps, age = null } = {}) {
  const calls = { local: [], remote: [], back: 0, minimized: 0, bars: [], image: [], shell: [], auth: [], share: [], opened: [], widget: [], maps: [], marks: [], workers: [], update: [], notify: [], keep: [], age: [] };
  const scheme = []; // 기기 테마(prefers-color-scheme)가 바뀔 때 부를 것들
  const visible = []; // 앱으로 돌아올 때(visibilitychange) 부를 것들
  const timers = []; // setInterval 로 부탁한 것들 [{fn, ms}]. 스스로 돌지 않고 시험이 부른다
  const own = still ? [1500, 2500, 4000] : []; // 켠 뒤나 돌아온 뒤 앱이 스스로 위젯을 맞추는 때(ms). still 이면 하지 않는다: 바쁜 PC 에서는 시험이 부른 것과 섞인다
  const ready = []; // 문서를 다 읽었을 때(DOMContentLoaded) 부를 것들
  const clicks = []; // 문서의 click 을 듣는 것들 [{fn, capture}]
  const listeners = {};
  const dialogs = [];
  const localFetch = async (input) => {
    const url = typeof input === "string" ? input : input.url;
    calls.local.push(url);
    if (campus && /(^|\/)data\/campus\.json$/.test(url)) return new Response(JSON.stringify(campus), { status: 200 });
    return new Response(JSON.stringify({ from: "bundle", url }), { status: 200 });
  };
  const localStorage = fakeStorage(store);
  const reject = (code) => { const e = new Error(code.toLowerCase()); e.code = code; return Promise.reject(e); };
  const win = Object.assign(new EventTarget(), {
    fetch: localFetch,
    Capacitor: native ? {
      isNativePlatform: () => true,
      getPlatform: () => platform,
      Plugins: {
        App: {
          addListener: (ev, fn) => { if (ev !== "appUrlOpen" || appUrl) listeners[ev] = fn; return Promise.resolve({ remove() {} }); },
          minimizeApp: () => { calls.minimized += 1; },
          getLaunchUrl: () => (launchFails ? reject("UNIMPLEMENTED") : Promise.resolve(launch === undefined ? undefined : { url: launch })),
        },
        ...(bars ? { SystemBars: { setStyle: (opts) => { calls.bars.push(opts.style); return Promise.resolve(); } } } : {}),
        ...(http ? { CapacitorHttp: { get: (opts) => { calls.remote.push(opts.url); return http(opts.url); } } } : {}),
        ...(image ? { TTWImage: {
          share: (opts) => { calls.image.push(["share", opts]); return Promise.resolve(); },
          save: (opts) => { calls.image.push(["save", opts]); return saveError ? reject(saveError) : Promise.resolve({ uri: "content://media/1" }); },
          info: () => Promise.resolve(imageInfo || { save: true, sdk }),
          ...(pick ? { pick: (opts) => { calls.image.push(["pick", opts]); return Array.isArray(pick) ? Promise.resolve({ images: pick }) : reject(pick); } } : {}), // 아이폰 판
          ...(calendar ? { openCalendar: (opts) => { calls.image.push(["openCalendar", opts]); return saveError ? reject(saveError) : Promise.resolve(); } } : {}), // 아이폰 판
          ...(oldImage ? {} : { shareFile: (opts) => { calls.image.push(["shareFile", opts]); return Promise.resolve(); },
            saveFile: (opts) => { calls.image.push(["saveFile", opts]); return Promise.resolve({ uri: "content://media/downloads/1" }); } }),
        } } : {}),
        ...(widget ? { TTWWidget: {
          update: (opts) => { calls.widget.push(opts.data); return widgetError ? reject(widgetError) : Promise.resolve({ placed: 2, changed: true }); },
          info: () => (widgetError ? reject(widgetError) : Promise.resolve({ placed: 2 })),
          ...(maps ? { maps: (opts) => { calls.maps.push("maps"); calls.marks.push(opts.map); return Promise.resolve({ need: maps.shift() || [] }); },
            putMap: (opts) => { calls.maps.push([opts.id, opts.data]); return opts.id === "full" ? reject("FAILED") : Promise.resolve(); },
            mapsDone: () => { calls.maps.push("done"); return Promise.resolve(); } } : {}),
        } } : {}),
        ...(shell ? { TTWShell: {
          shareText: (opts) => { calls.shell.push(["shareText", opts]); return shellError ? reject(shellError) : Promise.resolve(); },
          openSettings: (opts) => { calls.shell.push(["openSettings", opts]); return shellError ? reject(shellError) : Promise.resolve(); },
          ...(launchMethod ? { launch: (opts) => { calls.shell.push(["launch", opts]); return launchError ? reject(launchError) : Promise.resolve({ firstRun }); } } : {}),
        } } : {}),
        ...(auth ? { TTWAuth: Object.fromEntries(["signIn", "signInApple", "appleState", "signOut"].map((m) => [m, (opts) => {
          calls.auth.push([m, opts]);
          const a = auth[m];
          return typeof a === "string" ? reject(a) : Promise.resolve(a);
        }])) } : {}),
        ...(notify ? { TTWNotify: Object.fromEntries(Object.keys(notify).map((m) => [m, (opts) => {
          calls.notify.push([m, opts]);
          return typeof notify[m] === "string" ? reject(notify[m]) : Promise.resolve(notify[m]);
        }])) } : {}),
        ...(keep ? { TTWKeep: { // 아이폰의 사본 파일. keep.text 가 파일의 글이다
          write: (opts) => { calls.keep.push(opts.data); if (keep.full) return reject("FAILED"); keep.text = opts.data; return Promise.resolve(); },
          read: () => { calls.keep.push("read"); return keep.locked ? reject("FAILED") : keep.mute ? new Promise(() => {}) : Promise.resolve({ data: keep.text || "" }); },
        } } : {}),
        ...(age ? { TTWAge: Object.fromEntries(["due", "ask"].map((m) => [m, () => { // 아이폰의 나이대. 글이면 오류, null 이면 답이 오지 않는다
          calls.age.push(m);
          return typeof age[m] === "string" ? reject(age[m]) : age[m] ? Promise.resolve(age[m]) : new Promise(() => {});
        }])) } : {}),
        ...(update ? { TTWUpdate: {
          state: () => { calls.update.push("state"); return Promise.resolve({ ...update }); },
          start: () => { calls.update.push("start"); return Promise.resolve({ ...update, status: "pending", result: "accepted" }); },
          shown: () => { calls.update.push("shown"); return Promise.resolve({ ...update, ask: false }); },
          later: () => { calls.update.push("later"); return updateError ? reject(updateError) : Promise.resolve({ ...update, ask: false }); },
          openStore: () => { calls.update.push("openStore"); return updateError ? reject(updateError) : Promise.resolve({ opened: update.store || "store" }); },
          complete: () => { calls.update.push("complete"); return updateError ? reject(updateError) : Promise.resolve(); },
          addListener: (ev, fn) => { if (ev === "state") listeners.updateState = fn; return Promise.resolve({ remove() {} }); },
        } } : {}),
        ...(share ? { TTWShare: {
          targets: () => (shareError ? reject(shareError) : Promise.resolve(targets === null ? { targets: [] } : targets)),
          send: (opts) => { calls.share.push(opts); return shareError ? reject(shareError) : Promise.resolve(); },
          calendarApps: () => (shareError ? reject(shareError) : Promise.resolve({ targets: [
            { id: "com.samsung.android.calendar", app: "캘린더", icon: "QUJD" }, { id: "", app: "빈 것" },
            { id: "a", app: "A" }, { id: "b", app: "B" }, { id: "c", app: "C" }] })),
          openCalendar: (opts) => { calls.share.push(["openCalendar", opts]); return shareError ? reject(shareError) : Promise.resolve(); },
        } } : {}),
      },
    } : undefined,
    matchMedia: (query) => ({ matches: false, addEventListener: (ev, fn) => { if (ev === "change" && /prefers-color-scheme/.test(query)) scheme.push(fn); } }),
    ...(device ? { TTWDevice: device } : {}),
  });
  win.addEventListener("ttw:open-url", (e) => calls.opened.push(e.detail && e.detail.url));
  const attrs = {};
  const rootStyle = {}; // html 에 직접 넣은 스타일
  const context = {
    window: win,
    document: {
      baseURI: "https://localhost/",
      documentElement: { setAttribute: (k, v) => { attrs[k] = v; }, hasAttribute: (k) => k in attrs, style: rootStyle },
      visibilityState: "visible",
      readyState: loading ? "loading" : "complete",
      addEventListener: (ev, fn, opts) => {
        if (ev === "visibilitychange") visible.push(fn);
        if (ev === "DOMContentLoaded") ready.push(fn);
        if (ev === "click") clicks.push({ fn, capture: opts === true || Boolean(opts && opts.capture) });
      },
      querySelectorAll: (sel) => (sel === "dialog[open]" ? dialogs.filter((d) => d.open) : []),
    },
    location: { origin: "https://localhost" },
    navigator: { onLine: online },
    indexedDB: idb,
    localStorage,
    history: { back: () => { calls.back += 1; } },
    ...(worker ? { Worker: class { // 그림을 그리는 작업자: 자료를 받아 두고, 일마다 'P:<id>'(건물이 없으면 ""). broken 이면 오류만 낸다
      constructor(url) { calls.workers.push([String(url).slice(0, 5), 0]); this.row = calls.workers.at(-1); }
      postMessage(m) {
        if (m.data) { this.row.push(Object.keys(m.data).join()); return; }
        setTimeout(() => (worker === "broken" ? this.onerror({}) : this.onmessage({ data: { id: m.id, png: m.stops.join("") ? `P:${m.id}` : "" } })), 0);
      }
      terminate() { this.row[1] += 1; }
    } } : {}),
    Event, CustomEvent, Response, URL, JSON, Promise, setTimeout: (fn, ms) => (own.includes(ms) ? 0 : setTimeout(fn, ms)), clearTimeout, setInterval: (fn, ms) => timers.push({ fn, ms }), String, structuredClone, Uint8Array, ArrayBuffer, Blob, File, btoa, atob,
    DataTransfer: class { constructor() { this.files = []; this.items = { add: (f) => this.files.push(f) }; } },
  };
  vm.createContext(context);
  (mapInside ? SCRIPT : NO_MAP).runInContext(context);
  return { win, calls, listeners, dialogs, idb, attrs, rootStyle, scheme, visible, ready, clicks, timers, context, localStorage };
}

const read = async (res) => ({ source: res.headers.get("X-TTW-Source"), body: await res.json() });
const out = {};

// 1) 웹(Capacitor 없음): fetch 를 건드리지 않는다
{
  const s = setup({ native: false });
  out.webUntouched = s.win.TTW_APP === undefined && s.attrs["data-platform"] === undefined;
}

// 2) 네트워크로 받으면 그것을 쓰고 저장한다. 자료가 아닌 요청은 그대로
{
  const s = setup({ http: async (url) => ({ status: 200, data: JSON.stringify({ from: "remote", url }) }) });
  const r = await read(await s.win.fetch("data/campus.json"));
  await new Promise((r2) => setTimeout(r2, 10));
  const other = await read(await s.win.fetch("vendor/leaflet/leaflet.css"));
  const post = await read(await s.win.fetch("data/campus.json", { method: "POST" }));
  out.network = { source: r.source, from: r.body.from, url: r.body.url, saved: s.idb.rows.has("data/campus.json"),
    savedBuild: s.idb.rows.get("data/campus.json")?.build, other: other.body.from, post: post.body.from,
    platform: s.attrs["data-platform"] };
}

// 3) 네트워크 실패 → 받아 둔 것, 그것도 없으면 앱에 넣은 것. 빌드가 다른 저장본은 쓰지 않는다
{
  let fail = false;
  const s = setup({ http: async () => { if (fail) throw new Error("offline"); return { status: 200, data: '{"from":"remote"}' }; } });
  await s.win.fetch("data/courses.json");
  await new Promise((r) => setTimeout(r, 10));
  fail = true;
  const saved = await read(await s.win.fetch("data/courses.json"));
  const bundled = await read(await s.win.fetch("data/routes.json"));
  s.idb.rows.set("data/routes.json", { build: "OLD", text: '{"from":"old"}' });
  const oldBuild = await read(await s.win.fetch("data/routes.json"));
  const notOk = setup({ http: async () => ({ status: 404, data: "<html>" }) });
  const html = await read(await notOk.win.fetch("data/semesters/2025-1.json"));
  out.fallback = { saved: [saved.source, saved.body.from], bundled: [bundled.source, bundled.body.from],
    oldBuild: oldBuild.body.from, notFound: html.body.from };
}

// 4) 오프라인이면 네트워크를 부르지 않는다
{
  const s = setup({ online: false, http: async () => ({ status: 200, data: '{"from":"remote"}' }) });
  const r = await read(await s.win.fetch("data/campus.json"));
  out.offline = { from: r.body.from, remoteCalls: s.calls.remote.length };
}

// 5) 늦으면(3초) 먼저 앱에 넣은 것으로 답하고, 늦게 온 응답은 저장해 다음에 쓴다. 늦은 응답은 답을 받은 뒤에 보낸다(시계로 보내면 PC 가 바쁠 때 차례가 뒤집힌다)
{
  const waiting = [];
  const s = setup({ http: () => new Promise((resolve) => waiting.push(() => resolve({ status: 200, data: '{"from":"late"}' }))) });
  const t0 = Date.now();
  const first = await read(await s.win.fetch("data/campus.json"));
  const waited = Date.now() - t0;
  waiting.forEach((send) => send());
  for (let i = 0; i < 500 && !s.idb.rows.get("data/campus.json"); i++) await new Promise((r) => setTimeout(r, 10));
  out.slow = { first: first.body.from, waitedMs: Math.round(waited / 100) * 100, savedLate: s.idb.rows.get("data/campus.json")?.text };
}

// 6) 안드로이드 뒤로 가기: 열린 시트 → 이전 화면 → 앱 내리기. 시트가 cancel 을 막으면 닫지 않는다
{
  const s = setup({ http: async () => ({ status: 200, data: "{}" }) });
  const mk = (prevent) => {
    const d = new EventTarget();
    d.open = true;
    d.close = () => { d.open = false; };
    if (prevent) d.addEventListener("cancel", (e) => e.preventDefault());
    s.dialogs.push(d);
    return d;
  };
  const sheet = mk(false);
  s.listeners.backButton({ canGoBack: true });
  const closed = !sheet.open && s.calls.back === 0;
  const guarded = mk(true);
  s.listeners.backButton({ canGoBack: true });
  const kept = guarded.open;
  guarded.open = false;
  s.listeners.backButton({ canGoBack: true });
  s.listeners.backButton({ canGoBack: false });
  out.back = { closed, kept, historyBack: s.calls.back, minimized: s.calls.minimized };
}

// 7) 바탕 지도는 앱에 넣은 것만(네트워크로 받지 않는다)
{
  const s = setup({ http: async () => ({ status: 200, data: '{"from":"remote"}' }) });
  const r = await read(await s.win.fetch("data/basemap.json"));
  out.basemap = { from: r.body.from, remoteCalls: s.calls.remote.length };
}

// 7-1) 지도 자료(바탕 지도, 길)를 넣지 않은 묶음(아이폰, update213): 켤 때마다 웹에서 새로 받고, 못 받으면 받아 둔 것을 쓰고, 그것도 없으면 연결될 때까지 기다린다.
//      위젯 그림도 지도를 받은 다음에 그리고, 어느 지도인지 짧은 표시를 넘긴다(지도가 바뀌면 플러그인이 다시 그리게 한다)
{
  const site = { v: 1 };
  let on = false;
  const http = async (url) => { if (!on) throw new Error("offline"); return { status: 200, data: JSON.stringify({ from: "remote", v: site.v, url }) }; };
  const need = [{ id: "a", home: "GATE", stops: ["301"], w: 338, h: 116, scale: 3, ink: "light" }];
  const phone = (o) => setup({ mapInside: false, platform: "ios", widget: true, maps: [need, need], http, ...o });
  const files = ["data/basemap.json", "data/routes.json"];
  const ask = (s) => files.map(async (f) => { const r = await read(await s.win.fetch(f)); return [r.source, r.body.from, r.body.v]; });
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));

  // 처음 켰는데 연결이 없다: 앱에 없는 것을 찾지 않고 기다렸다가, 연결되면 한 번씩만 받는다(화면과 위젯이 같이 불러도)
  const first = phone();
  const asked = [...ask(first), ...ask(first), first.win.TTW_APP.drawWidgetMaps()];
  const early = await Promise.race([Promise.any(asked), pause(60).then(() => "기다림")]);
  on = true;
  const before = first.calls.remote.length;
  first.win.dispatchEvent(new Event("online"));
  const got = await Promise.all(asked);
  const fetched = first.calls.remote.slice(before);
  await pause(10);

  // 다음에 켰을 때 연결이 없으면 받아 둔 것(다른 빌드가 받은 것이라도). 보통 자료는 다른 빌드의 것을 쓰지 않는다(위 3)
  on = false;
  for (const row of first.idb.rows.values()) row.build = "OLD";
  const offline = await Promise.all(ask(phone({ idb: first.idb })));
  // 늦으면(3초) 받아 둔 것
  const slow = await Promise.all(ask(phone({ idb: first.idb, http: () => new Promise(() => {}) })));
  // 사이트의 지도가 바뀌었으면 새것을 쓰고 위젯에 넘기는 표시도 달라진다
  on = true;
  site.v = 2;
  const later = phone({ idb: first.idb });
  const fresh = await Promise.all(ask(later));
  const drawn = await later.win.TTW_APP.drawWidgetMaps();
  await later.win.TTW_APP.drawWidgetMaps();
  const inside = setup({ platform: "ios", widget: true, maps: [need], http });
  await inside.win.TTW_APP.drawWidgetMaps();
  out.mapWeb = { early, got, fetched, offline, slow, fresh, drawn, marks: [first.calls.marks.length, later.calls.marks.length, later.calls.marks[0] === later.calls.marks[1],
    first.calls.marks[0] !== later.calls.marks[0], /^[0-9a-f]{1,8}$/.test(first.calls.marks[0]), inside.calls.marks[0]],
    local: [first, later].flatMap((s) => s.calls.local).filter((u) => /basemap|routes/.test(u)), other: (await read(await later.win.fetch("data/campus.json"))).source };
}

// 8) 안드로이드 상태 바 글자색: 기기 테마가 바뀌거나 앱으로 돌아오면 'DEFAULT' 를 다시 요청한다. 이벤트 테마가 켜져 있으면(<html data-theme>)
//    건드리지 않는다. iOS 에서는 듣지 않고, 플러그인이 없거나 던져도 멈추지 않는다
{
  const s = setup({ widget: false }); // 위젯도 visibilitychange 를 들어서 여기서는 빼고 센다
  const start = s.calls.bars.length; // 켤 때는 부르지 않는다(처음 값은 capacitor.config.json 의 style)
  s.scheme.forEach((fn) => fn({ matches: true }));
  const afterChange = [...s.calls.bars];
  s.attrs["data-theme"] = "xmas";
  s.scheme.forEach((fn) => fn({ matches: false }));
  s.visible.forEach((fn) => fn());
  const withTheme = s.calls.bars.length;
  delete s.attrs["data-theme"];
  s.visible.forEach((fn) => fn());
  const ios = setup({ platform: "ios" });
  const none = setup({ bars: false, widget: false });
  const throwing = setup({ widget: false });
  throwing.win.Capacitor.Plugins.SystemBars.setStyle = () => { throw new Error("no"); };
  let threw = false;
  try { throwing.scheme.forEach((fn) => fn({ matches: true })); } catch { threw = true; }
  out.bars = { listening: [s.scheme.length, s.visible.length], start, afterChange, withTheme, afterThemeOff: [...s.calls.bars],
    ios: ios.scheme.length + ios.visible.length, noPlugin: none.scheme.length + none.visible.length, threw };
}

// 9) 기기 브라우저로 여는 링크: 에브리타임(과 그 하위 주소), data-browser="system" 을 붙인 링크는 화면의 처리(앱 안 브라우저)가 받기 전에
//    전파만 끊는다(기본 동작은 막지 않는다: 웹뷰의 이동을 Capacitor 가 기기 브라우저로 돌린다). 다른 링크와 링크가 아닌 곳은 건드리지 않는다
{
  const press = (s, href, attrs = {}, inside = true) => {
    const a = href === null ? null : { getAttribute: (k) => (k === "href" ? href : k in attrs ? attrs[k] : null) };
    const ev = { stopped: false, prevented: false, target: inside ? { closest: (sel) => (sel === "a[href]" ? a : null) } : {},
      stopImmediatePropagation() { this.stopped = true; }, stopPropagation() { this.stopped = true; }, preventDefault() { this.prevented = true; } };
    s.clicks.forEach((c) => c.fn(ev));
    return ev.stopped && !ev.prevented ? "system" : ev.prevented ? "prevented" : "app";
  };
  const s = setup();
  const ios = setup({ platform: "ios" });
  const web = setup({ native: false });
  out.links = {
    capture: s.clicks.map((c) => c.capture),
    everytime: [press(s, "https://everytime.kr/lecture/search?keyword=%EC%A1%B0%EC%88%98%EB%82%A8&condition=professor"), press(ios, "https://everytime.kr/lecture/view/1")],
    subdomain: press(s, "https://snu.everytime.kr/"),
    marked: press(s, "https://example.com/login", { "data-browser": "system" }),
    others: [press(s, "https://github.com/Archi142857/tt-wizard"), press(s, "https://www.openstreetmap.org/copyright"), press(s, "https://everytime.kr.example.com/"),
      press(s, "https://noteverytime.kr/"), press(s, "#top"), press(s, "mailto:someone@everytime.kr", { "data-browser": "system" })],
    notLink: [press(s, null), press(s, "https://everytime.kr/", {}, false)],
    web: web.clicks.length,
  };
}

// 시간표 이미지: 바이트를 base64 로 바꿔 앱 안 플러그인에 넘긴다(Uint8Array·ArrayBuffer·Blob). 플러그인이 없으면 UNSUPPORTED
{
  const s = setup();
  await s.win.TTW_APP.shareImage({ bytes: new Uint8Array([137, 80, 78, 71, 0, 255]), name: "시간표 1", title: "시간표 보내기" });
  const saved = await s.win.TTW_APP.saveImage({ bytes: new Blob([new Uint8Array([1, 2, 3])]).slice(0), name: "a.png" });
  await s.win.TTW_APP.shareImage({ bytes: new Uint8Array(70000).fill(7).buffer });
  const none = setup({ image: false });
  const err = await none.win.TTW_APP.shareImage({ bytes: new Uint8Array([1]) }).then(() => null, (e) => e.code);
  const bad = await s.win.TTW_APP.saveImage({ bytes: "글자" }).then(() => null, (e) => e.message);
  out.image = {
    calls: s.calls.image.slice(0, 2).map(([m, o]) => [m, o.data, o.name, o.title]),
    big: Buffer.from(s.calls.image[2][1].data, "base64").equals(Buffer.alloc(70000, 7)),
    saved, unsupported: err, bad, count: s.calls.image.length,
  };
  // 캘린더 파일(update102): 글은 UTF-8 바이트를 base64 로, mime·이름·제목은 그대로. shareFile 이 없는 옛 플러그인·플러그인 없음은 UNSUPPORTED
  const f = setup();
  await f.win.TTW_APP.shareFile({ text: "BEGIN:VCALENDAR\r\n가", name: "TT Wizard 2026-2.ics", mime: "text/calendar", title: "캘린더에 넣기" });
  const oldFile = await setup({ oldImage: true }).win.TTW_APP.shareFile({ text: "x", mime: "text/calendar" }).then(() => null, (e) => e.code);
  const gone = await setup({ image: false }).win.TTW_APP.shareFile({ text: "x", mime: "text/calendar" }).then(() => null, (e) => e.code);
  const [fm, fo] = f.calls.image[0];
  out.file = { method: fm, text: Buffer.from(fo.data, "base64").toString("utf8"), name: fo.name, mime: fo.mime, title: fo.title, old: oldFile, gone };
  // 캘린더(update104): 다운로드에 저장(되는 기기인지는 info 의 saveFile), 캘린더 앱 셋까지와 그 앱으로 열기
  const g = setup({ imageInfo: { save: true, saveFile: true, sdk: 34 } });
  await g.win.TTW_APP.imageInfo;
  await g.win.TTW_APP.saveFile({ text: "BEGIN:VCALENDAR", name: "2026년 2학기 시간표 1.ics", mime: "text/calendar" });
  const apps = await g.win.TTW_APP.calendarApps();
  await g.win.TTW_APP.openCalendar({ target: apps[0].id, text: "BEGIN:VCALENDAR\r\n나", name: "2026년 2학기 시간표 1.ics" });
  const [sm, so] = g.calls.image.find((x) => x[0] === "saveFile");
  const oc = g.calls.share.find((x) => Array.isArray(x) && x[0] === "openCalendar")[1];
  const old9 = setup({ imageInfo: { save: true, sdk: 28 } });
  await old9.win.TTW_APP.imageInfo;
  const failedApps = await setup({ shareError: "boom" }).win.TTW_APP.calendarApps();
  out.calendar = { canSave: g.win.TTW_APP.canSaveFile, canSave9: old9.win.TTW_APP.canSaveFile, save: [sm, Buffer.from(so.data, "base64").toString("utf8"), so.name, so.mime],
    apps, open: [oc.target, Buffer.from(oc.data, "base64").toString("utf8"), oc.name], failedApps };
  // 아이폰(update215): 캘린더 하나, 앱 안 Safari 로 연다. 안드로이드에는 이 길이 없고, 못 열면 그 code 그대로(화면은 공유 시트로)
  const phone = setup({ platform: "ios", share: false, calendar: true }), P = phone.win.TTW_APP, named = { target: "ios", text: "BEGIN:VCALENDAR\r\n다", name: "a.ics" };
  const shown = await P.calendarApps();
  await P.openCalendar(named);
  const [pm, po] = phone.calls.image.at(-1);
  const shut = await setup({ platform: "ios", share: false, calendar: true, saveError: "FAILED" }).win.TTW_APP.openCalendar(named).then(() => "ok", (e) => e.code);
  out.calendarIos = { shown, open: [pm, Buffer.from(po.data, "base64").toString("utf8"), po.name, po.mime], shut,
    none: [typeof setup({ platform: "ios", share: false }).win.TTW_APP.calendarApps, typeof setup({ share: false, calendar: true }).win.TTW_APP.calendarApps] };
  // 사진에 저장되는 기기인지: 켤 때 한 번 묻고(처음엔 false) 답이 오면 바뀐다. 플러그인이 없으면(옛 iOS 앱) 둘 다 false.
  // 10/30 부터 모든 기기가 저장한다(안드로이드 9 이하·iOS 는 권한을 물어서). 저장하지 않는다고 답하는 옛 앱 연결(9 이하)은 false 그대로
  const fresh = setup();
  const before = [fresh.win.TTW_APP.canSaveImage, fresh.win.TTW_APP.canShareImage];
  const info = await fresh.win.TTW_APP.imageInfo;
  const ios = setup({ platform: "ios", imageInfo: { save: true, share: true } });
  const iosInfo = await ios.win.TTW_APP.imageInfo;
  const old = setup({ imageInfo: { save: false, sdk: 28 } });
  const oldInfo = await old.win.TTW_APP.imageInfo;
  const noneInfo = await none.win.TTW_APP.imageInfo;
  out.imageInfo = { before, info, after: [fresh.win.TTW_APP.canSaveImage, fresh.win.TTW_APP.canShareImage], ios: [iosInfo, ios.win.TTW_APP.canSaveImage],
    old: [oldInfo, old.win.TTW_APP.canSaveImage, old.win.TTW_APP.canShareImage], none: [noneInfo, none.win.TTW_APP.canSaveImage] };
  // 저장 거절: 플러그인의 code 를 그대로(DENIED: 사진 접근 거절, FAILED: 그 밖), 그 메서드가 없는 옛 플러그인(UNIMPLEMENTED)은 UNSUPPORTED
  const codeOf = (opts) => setup(opts).win.TTW_APP.saveImage({ bytes: new Uint8Array([1]), name: "a" }).then(() => "ok", (e) => e.code);
  out.saveCodes = [await codeOf({ saveError: "DENIED" }), await codeOf({ saveError: "FAILED" }), await codeOf({ saveError: "UNIMPLEMENTED" }), await codeOf({})];
}

// 아이폰의 이미지 고르기(update257): 이미지를 받는 <input type="file"> 을 누르면 웹뷰의 고르기를 막고 앱의 것을 부른다. 고른 것은 그 칸에 넣고 change 를 보낸다
{
  const tap = async (opts, field) => {
    const s = setup({ platform: "ios", imageInfo: { save: true, share: true, pick: true }, ...opts });
    await s.win.TTW_APP.imageInfo;
    const { limit = null, ...more } = field;
    const input = { tagName: "INPUT", type: "file", accept: "image/*", multiple: true, files: [], changed: 0, getAttribute: (k) => (k === "data-limit" ? limit : null),
      dispatchEvent(e) { if (e.type === "change" && e.bubbles) this.changed += 1; }, ...more };
    let stopped = false;
    for (const c of s.clicks) if (c.capture) c.fn({ target: input, preventDefault: () => { stopped = true; }, stopImmediatePropagation() {} });
    await new Promise((r) => setTimeout(r, 5));
    const files = await Promise.all(input.files.map(async (f) => [f.name, f.type, Buffer.from(await f.arrayBuffer()).toString("latin1")]));
    return { can: s.win.TTW_APP.canPickImages, stopped, asked: s.calls.image.map(([m, o]) => [m, o.original, o.limit]), files, changed: input.changed };
  };
  const two = [btoa("\xff\xd8"), ""]; // 둘째는 앱이 읽지 못한 사진
  out.pick = {
    photos: await tap({ pick: two }, {}),
    left: (await tap({ pick: two }, { limit: "2" })).asked,
    table: await tap({ pick: [btoa("\x89PNG")] }, { accept: "image/png", multiple: false }),
    closed: await tap({ pick: [] }, {}),
    failed: await tap({ pick: "FAILED" }, {}),
    old: await tap({ pick: two, imageInfo: { save: true, share: true } }, {}), // 앱이 맡지 않는 판
    others: [await tap({ pick: two }, { accept: "text/calendar" }), await tap({ pick: two }, { type: "checkbox" }), await tap({ pick: two, platform: "android" }, {})].map((x) => [x.stopped, x.asked.length]),
  };
}

// 앱으로 연 주소: 켤 때 연 주소는 launchUrl(Promise, 없으면 null), 켜 둔 동안 열린 주소는 window 의 'ttw:open-url'(detail.url)
{
  const link = "https://archi142857.github.io/tt-wizard/#t=jWzEsIjIwMjYtMiJd";
  const s = setup({ launch: link });
  const plain = setup();
  const failing = setup({ launchFails: true });
  const web = setup({ native: false });
  const launched = [await s.win.TTW_APP.launchUrl, await plain.win.TTW_APP.launchUrl, await failing.win.TTW_APP.launchUrl];
  s.listeners.appUrlOpen({ url: link + "x" });
  s.listeners.appUrlOpen({});
  s.listeners.appUrlOpen({ url: "" });
  const ios = setup({ platform: "ios" });
  ios.listeners.appUrlOpen({ url: link });
  // head 에서 도는 동안에는 듣지 않는다(화면이 아직 'ttw:open-url' 을 안 듣는다. App 플러그인이 들고 있다가 듣기 시작하면 준다)
  const head = setup({ loading: true }), early = "appUrlOpen" in head.listeners;
  for (const fn of head.ready) fn();
  head.listeners.appUrlOpen({ url: link });
  out.launch = { launched, opened: s.calls.opened, ios: ios.calls.opened, web: web.win.TTW_APP === undefined, head: [early, head.calls.opened] };
}

// 링크 공유·앱 설정(TTWShell): 링크를 글 공유로 넘긴다. 링크가 아니면 거절, 플러그인이 없는 옛 앱에는 함수가 없다, 메서드가 없으면 UNSUPPORTED
{
  const s = setup();
  await s.win.TTW_APP.shareLink({ url: "https://archi142857.github.io/tt-wizard/#t=jAA", title: "2026년 2학기 시간표 1" });
  const notLink = await s.win.TTW_APP.shareLink({ url: "javascript:alert(1)" }).then(() => "ok", (e) => e.message);
  await s.win.TTW_APP.openSettings();
  const none = setup({ shell: false });
  const old = setup({ shellError: "UNIMPLEMENTED" });
  const failed = setup({ shellError: "FAILED" });
  out.shell = {
    calls: s.calls.shell.map(([m, o]) => [m, o.text || "", o.title || ""]),
    notLink,
    none: [typeof none.win.TTW_APP.shareLink, typeof none.win.TTW_APP.openSettings],
    old: await old.win.TTW_APP.shareLink({ url: "https://a.example/" }).then(() => "ok", (e) => e.code),
    oldSettings: await old.win.TTW_APP.openSettings().then(() => "ok", (e) => e.code),
    failed: await failed.win.TTW_APP.shareLink({ url: "https://a.example/" }).then(() => "ok", (e) => e.code),
  };
}

// 로그인(TTWAuth, update111·209): 구글은 두 앱, 애플은 아이폰에만. 닫으면 null, 실패는 code 그대로(모르는 것은 FAILED), 플러그인이 없으면 함수가 없다
{
  const done = { signIn: { idToken: "G" }, signInApple: { idToken: "A", nonce: "n", code: "c" }, signOut: {} };
  const fails = (p) => p.then(() => "ok", (e) => e.code);
  const android = setup({ auth: { ...done, signIn: { idToken: "G", email: "a@b.c", name: "A" } } }), A = android.win.TTW_APP;
  const ios = setup({ platform: "ios", auth: done }), I = ios.win.TTW_APP;
  const google = await A.googleSignIn({ clientId: "ID" });
  await A.googleSignOut();
  out.auth = {
    android: [google, typeof A.appleSignIn, typeof A.appleCut, android.calls.auth],
    ios: [await I.googleSignIn({ clientId: "ID" }), await I.appleSignIn(), ios.calls.auth],
    failed: [],
  };
  const closed = setup({ platform: "ios", auth: { signIn: { cancelled: true }, signInApple: { cancelled: true } } }).win.TTW_APP;
  out.auth.closed = [await closed.googleSignIn({ clientId: "ID" }), await closed.appleSignIn()];
  for (const code of ["OFFLINE", "NO_CONFIG", "SOMETHING"]) {
    const T = setup({ platform: "ios", auth: { signIn: code, signInApple: code } }).win.TTW_APP;
    out.auth.failed.push([await fails(T.googleSignIn({ clientId: "ID" })), await fails(T.appleSignIn())]);
  }
  out.auth.cut = []; // 아이폰 설정에서 연결을 끊었나: 모르면 아니라고 본다
  for (const appleState of [{ cut: true }, { cut: false }, {}, "FAILED"]) {
    const T = setup({ platform: "ios", auth: { appleState } });
    out.auth.cut.push([await T.win.TTW_APP.appleCut("001.a"), T.calls.auth]);
  }
  const none = setup({ platform: "ios" }).win.TTW_APP;
  out.auth.none = [typeof none.googleSignIn, typeof none.appleSignIn, typeof none.appleCut, typeof none.googleSignOut];
}

// 설치 뒤 첫 실행(TTWShell.launch, update167): 켤 때 한 번 묻고 플러그인 답 그대로. 메서드가 없는 옛 앱, 못 물음, 플러그인 없음(iOS 옛 앱)은 false
{
  const yes = setup({ firstRun: true });
  const no = setup({ firstRun: false });
  const old = setup({ launchMethod: false });
  const fail = setup({ launchError: "FAILED" });
  const none = setup({ shell: false });
  const web = setup({ native: false });
  out.firstRun = {
    answers: [await yes.win.TTW_APP.firstRun, await no.win.TTW_APP.firstRun, await old.win.TTW_APP.firstRun, await fail.win.TTW_APP.firstRun, await none.win.TTW_APP.firstRun],
    asked: yes.calls.shell.filter(([m]) => m === "launch").length,
    web: web.win.TTW_APP === undefined,
  };
}

// 공유 카드의 바로 보내기(TTWShare): 곳 목록의 아이콘은 data URL 로, 이상한 줄은 뺀다. 못 물으면 [](거절하지 않는다).
// 링크는 글로, 이미지는 base64 로 넘긴다. 빈 글은 거절, 플러그인이 없는 곳(iOS·옛 앱)에는 함수가 없다, 메서드가 없으면 UNSUPPORTED
{
  const s = setup({ targets: { targets: [
    { id: "kakao", app: "카카오톡", icon: "iVBO", text: true, image: true },
    { id: "instagram-story", app: "Instagram", icon: "", text: false, image: true },
    { id: "", app: "x" }, null, { app: "no id" },
    { id: "sms", app: "메시지", text: 1, image: "yes" },
  ] } });
  const list = await s.win.TTW_APP.shareTargets();
  await s.win.TTW_APP.shareTo({ target: "kakao", text: "https://archi142857.github.io/tt-wizard/#t=jAA" });
  await s.win.TTW_APP.shareTo({ target: "instagram-story", bytes: new Uint8Array([137, 80, 78, 71]), name: "시간표 1" });
  const empty = await s.win.TTW_APP.shareTo({ target: "sms", text: "" }).then(() => "ok", (e) => e.message);
  const none = setup({ share: false });
  const ios = setup({ platform: "ios" });
  const old = setup({ shareError: "UNIMPLEMENTED" });
  const missing = setup({ shareError: "MISSING" });
  const odd = setup({ targets: { targets: "x" } });
  out.share = {
    list,
    calls: s.calls.share,
    empty,
    none: [typeof none.win.TTW_APP.shareTargets, typeof none.win.TTW_APP.shareTo, typeof ios.win.TTW_APP.shareTargets],
    old: [await old.win.TTW_APP.shareTargets(), await old.win.TTW_APP.shareTo({ target: "kakao", text: "a" }).then(() => "ok", (e) => e.code)],
    missing: [await missing.win.TTW_APP.shareTargets(), await missing.win.TTW_APP.shareTo({ target: "kakao", text: "a" }).then(() => "ok", (e) => e.code)],
    odd: await odd.win.TTW_APP.shareTargets(),
  };
}

// 홈 화면 위젯(TTWWidget): 자료를 JSON 글로 넘기고, 이번에 켠 뒤 넘긴 것과 같으면 다시 부르지 않는다. 못 넘기면 false(거절하지 않는다).
// 플러그인이 없는 곳(iOS·옛 앱)에는 함수가 없다
{
  const s = setup();
  const data = { v: 1, colors: "item", terms: [{ sem: "2026-2", days: [[], [], [], [], [], [], []] }] };
  const sent = [await s.win.TTW_APP.updateWidgets(data), await s.win.TTW_APP.updateWidgets(JSON.parse(JSON.stringify(data))),
    await s.win.TTW_APP.updateWidgets({ ...data, colors: "cls" })];
  const cyclic = {};
  cyclic.self = cyclic;
  const failing = setup({ widgetError: "BAD_DATA" });
  const none = setup({ widget: false });
  out.widgets = {
    sent, calls: s.calls.widget.map((x) => JSON.parse(x).colors), text: typeof s.calls.widget[0],
    cyclic: await s.win.TTW_APP.updateWidgets(cyclic), failed: [await failing.win.TTW_APP.updateWidgets(data), failing.calls.widget.length],
    retry: [await failing.win.TTW_APP.updateWidgets(data), failing.calls.widget.length], // 못 넘긴 것은 다음에 다시 부른다
    info: [await s.win.TTW_APP.widgetInfo(), await failing.win.TTW_APP.widgetInfo()],
    none: [typeof none.win.TTW_APP.updateWidgets, typeof none.win.TTW_APP.widgetInfo],
  };
}

// 홈 화면 위젯 자료를 앱 연결이 직접 만든다: 기기에 둔 대표 시간표·출발 지점·이동 기준으로(web/js/timetables.js widgetDataFromStore).
// 켤 때 조금 뒤·앱을 내릴 때 넘기고, 같으면 다시 부르지 않고, 화면이 updateWidgets 를 부르면 그 뒤로는 넘기지 않는다
{
  const campus = { ids: ["HOME", "A", "B"], homes: [["HOME", "정문"]], dorms: [], estimate: {},
    buildings: { HOME: ["정문", 37.46, 126.95], A: ["가", 37.461, 126.951], B: ["나", 37.462, 126.952] },
    slope: [[0, 12, 15], [12, 0, 20], [15, 20, 0]], flat: [[0, 10, 13], [10, 0, 17], [13, 17, 0]] };
  const timetable = { v: 1, id: "t1", sem: "2099-1", title: "시간표 1", primary: true, source: "manual", created: "", updated: "",
    items: [
      { custom: "c1", title: "생명과학 1", color: 1, meetings: [[0, 570, 645, "A", "104"]] },
      { course: "X1", no: "001", name: "대학 글쓰기 1", instructor: "", credit: 3, cls: "교양", base: [[0, 660, 735, "B", "303"]], color: 2 },
    ] };
  const s = setup({ campus, store: { "ttw.timetables@2099-1": [timetable], "ttw.home": "HOME", "ttw.mode": "slope", "ttw.timetableColor": "cls" } });
  await s.win.TTW_APP.refreshWidgets();
  const first = JSON.parse(s.calls.widget[0]);
  s.context.document.visibilityState = "hidden";
  await Promise.all(s.visible.map((fn) => fn())); // 앱을 내린다: 같은 자료라 다시 부르지 않는다
  await s.win.TTW_APP.refreshWidgets();
  const same = s.calls.widget.length;
  s.localStorage.setItem("ttw.mode", JSON.stringify("flat")); // 이동 기준을 바꾸고 내리면 새 자료
  await s.win.TTW_APP.refreshWidgets();
  const flat = JSON.parse(s.calls.widget[s.calls.widget.length - 1]).terms[0].days[0].map((l) => l.walk);
  s.localStorage.setItem("ttw.scheme", JSON.stringify("dark")); // 테마 탭에서 다크를 고르고(그 해 크리스마스는 끄고) 내리면 새 자료(update78: 위젯이 앱 테마로)
  s.localStorage.setItem("ttw.themeOff", JSON.stringify("xmas-2099"));
  await s.win.TTW_APP.refreshWidgets();
  const themed = JSON.parse(s.calls.widget[s.calls.widget.length - 1]);
  const before = s.calls.widget.length;
  await s.win.TTW_APP.updateWidgets({ v: 1, colors: "item", terms: [] }); // 화면이 직접 넘기면
  s.localStorage.setItem("ttw.mode", JSON.stringify("slope"));
  await s.win.TTW_APP.refreshWidgets(); // 앱 연결은 더 넘기지 않는다
  const empty = setup({ campus });
  await empty.win.TTW_APP.refreshWidgets();
  const noCampus = setup({ store: { "ttw.timetables@2099-1": [timetable] } });
  await noCampus.win.TTW_APP.refreshWidgets();
  out.widgetStore = {
    colors: first.colors, terms: first.terms.map((t) => [t.sem, t.title, t.from]),
    monday: first.terms[0].days[0].map((l) => [l.name, l.place, l.walk, l.from, l.late, l.cls]),
    same, flat, afterScreen: [before + 1, s.calls.widget.length], theme: [first.scheme, first.themeOff, themed.scheme, themed.themeOff],
    empty: JSON.parse(empty.calls.widget[0]), noCampus: JSON.parse(noCampus.calls.widget[0]).terms[0].days[0].map((l) => l.walk),
    listening: [s.visible.length, setup({ platform: "ios" }).visible.length], // 안드로이드: 상태 바 + 위젯, 위젯 플러그인이 없는 iOS: 없음
  };
}

// 아이폰 동선 지도 위젯의 그림(update207): 플러그인이 달라는 것을 하나씩 그려 넘기고 끝을 알린다. 안드로이드에는 없다(위젯이 스스로 그린다)
{
  const job = (id, ...stops) => ({ id, home: "GATE", stops, w: 338, h: 116, scale: 3, ink: "light" });
  const s = setup({ platform: "ios", widget: true, maps: [[job("a", "301"), job("none", ""), job("full", "26"), job("b", "26")]] });
  const both = [s.win.TTW_APP.drawWidgetMaps(), s.win.TTW_APP.drawWidgetMaps()]; // 도는 동안 다시 불러도 한 번만
  const sent = await Promise.all(both);
  const files = s.calls.local.slice();
  const again = await s.win.TTW_APP.drawWidgetMaps(); // 필요한 것이 없으면 아무것도 읽지 않는다
  const broken = setup({ platform: "ios", widget: true, worker: "broken", maps: [[job("a", "301"), job("b", "26")]] });
  const old = setup({ platform: "ios", widget: true }); // 그림을 모르는 플러그인
  out.widgetMaps = { sent, calls: s.calls.maps, workers: s.calls.workers, files, again: [again, s.calls.local.length - files.length],
    broken: [await broken.win.TTW_APP.drawWidgetMaps(), broken.calls.maps, broken.calls.workers], old: await old.win.TTW_APP.drawWidgetMaps(),
    android: typeof setup().win.TTW_APP.drawWidgetMaps, listening: s.visible.length };
}

// 앱 안 업데이트(TTWUpdate, update118): 상태를 고르게 넘기고, 바뀔 때만 'ttw:app-update', start 의 result, complete 는 참·거짓. iOS·웹에는 없다
{
  const s = setup({ update: { status: "available", versionCode: 119, staleDays: 0, progress: -1, extra: "x" } });
  const events = [];
  s.win.addEventListener("ttw:app-update", (e) => events.push([e.detail.status, e.detail.progress]));
  const st = await s.win.TTW_APP.appUpdate.state();
  await s.win.TTW_APP.appUpdate.state(); // 같은 상태: 이벤트는 한 번
  s.listeners.updateState({ status: "downloading", versionCode: 119, staleDays: 0, progress: 0.42 });
  s.listeners.updateState({ status: "downloaded", versionCode: 119, staleDays: 0, progress: 1 });
  s.listeners.updateState({ bad: true }); // 모양이 다르면 버린다
  const last = s.win.TTW_APP.appUpdate.last;
  const started = await s.win.TTW_APP.appUpdate.start();
  const done = await s.win.TTW_APP.appUpdate.complete();
  const notReady = await setup({ updateError: "NOT_READY" }).win.TTW_APP.appUpdate.complete();
  // 우리 묻는 팝업(update154): ask 를 그대로 넘기고(true 만 참), shown·later 는 상태, openStore 는 store·web·null
  const a = setup({ update: { status: "available", versionCode: 120, staleDays: 1, progress: -1, ask: true } });
  const askEvents = [];
  a.win.addEventListener("ttw:app-update", (e) => askEvents.push(e.detail.ask));
  const asked = await a.win.TTW_APP.appUpdate.state();
  const shownSt = await a.win.TTW_APP.appUpdate.shown();
  const laterSt = await a.win.TTW_APP.appUpdate.later();
  const store = await a.win.TTW_APP.appUpdate.openStore();
  a.listeners.updateState({ status: "available", versionCode: 120, staleDays: 1, progress: -1, ask: "yes" }); // true 가 아니면 묻지 않는다
  const web = await setup({ update: { status: "available", versionCode: 120, staleDays: 1, progress: -1, store: "web" } }).win.TTW_APP.appUpdate.openStore();
  const odd = await setup({ update: { status: "available", versionCode: 120, staleDays: 1, progress: -1, store: "elsewhere" } }).win.TTW_APP.appUpdate.openStore();
  const failing = setup({ update: { status: "available", versionCode: 120, staleDays: 1, progress: -1 }, updateError: "FAILED" });
  const noStore = [await failing.win.TTW_APP.appUpdate.openStore(), await failing.win.TTW_APP.appUpdate.later()];
  out.appUpdate = {
    st, events, last, started, done, notReady, calls: s.calls.update,
    ask: { asked, shownSt, laterSt, store, web, odd, noStore, events: askEvents, calls: a.calls.update },
    ios: setup({ platform: "ios" }).win.TTW_APP.appUpdate === undefined, old: setup({ update: null }).win.TTW_APP.appUpdate === undefined,
  };
}

// 기기 글자 크기(TTWDevice.fontScale, update194): 스크립트가 도는 그 자리에서(기다리지 않고) html 글자 크기를 px 로 넣는다.
// 기본 크기, 못 읽음, 0 이나 숫자가 아닌 답, 값이 없는 앱(iOS), 웹에서는 건드리지 않는다
{
  const size = (opts) => setup(opts).rootStyle.fontSize ?? null;
  const scaled = (v) => size({ device: { fontScale: () => v } });
  out.fontScale = {
    big: [scaled(Math.fround(1.15)), scaled(Math.fround(1.3)), scaled(2), scaled(Math.fround(0.85))], // 자바의 float 는 1.149999976… 으로 온다
    asIs: [scaled(1), scaled(0), scaled(undefined), size({ device: { fontScale: () => { throw new Error("gone"); } } }), size({ platform: "ios" }),
      size({ native: false, device: { fontScale: () => 1.3 } })],
  };
}

// 이용 제한의 폰 알림(update219): 로그인한 계정 맡기기와 지우기, 앱에서 본 제한, 마지막에 알린 때. 그 방법이 없는 앱이나 실패에서는 조용히 넘어간다
{
  const s = setup({ notify: { limitWatch: undefined, limitSeen: undefined, limitTold: { at: 7 } } });
  const limit = s.win.TTW_APP.limit;
  await limit.watch({ uid: "u", token: "t", key: "k", project: "p", email: "a@snu.ac.kr" });
  await limit.watch(null);
  await limit.seen(5);
  const told = await limit.told();
  const quiet = async (notify) => { const l = setup({ notify }).win.TTW_APP.limit; return [await l.watch(null), await l.seen(1), await l.told()]; };
  out.limit = { calls: s.calls.notify, told, failed: await quiet({ limitWatch: "FAILED", limitSeen: "FAILED", limitTold: "FAILED" }), old: await quiet({}), none: typeof setup().win.TTW_APP.limit };
}

// 기기에 둔 값의 사본(아이폰, update265): 웹뷰가 저장 공간을 통째로 지워도(표시 열쇠까지 없다) 화면의 기록이 남는다
{
  const tick = () => new Promise((r) => setTimeout(r, 5));
  const phone = (store, keep, more = {}) => {
    const s = setup({ platform: "ios", widget: false, store, keep, ...more });
    const every = (ms) => s.timers.filter((t) => t.ms === ms).forEach((t) => t.fn());
    const ls = s.localStorage, turn = (state) => { s.context.document.visibilityState = state; s.visible.forEach((fn) => fn()); };
    return { ...s, ls, heal: () => every(2000), save: () => every(10000), turn, get: (k) => ls.getItem(k), rows: () => Object.fromEntries([...ls.rows].sort()) };
  };
  const MARK = { "ttw-kept": 1 }, text = (o) => JSON.stringify(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, JSON.stringify(v)])));
  // 처음 켰다(표시도 파일도 없다): 되살린 것이 없고, 표시를 두고, 그때부터 적는다
  const file = {}, a = phone({ "ttw.a": 1, other: "x" }, file);
  const first = await a.win.TTW_APP.restored;
  a.save(); await tick();
  const wrote = file.text;
  a.save(); a.turn("hidden"); // 바뀐 것이 없으면 다시 적지 않는다
  a.ls.setItem("ttw.b", "2"); a.ls.removeItem("ttw.a"); a.win.dispatchEvent(new Event("pagehide")); await tick();
  // 켜 둔 동안 지워졌다: 화면이 읽기 전에 그대로 다시 적는다. 그사이 화면이 새로 적은 열쇠는 둔다. 화면이 스스로 지운 열쇠는 돌아오지 않는다
  const b = phone({ ...MARK, "ttw.list": ["시간표"], "ttw.tab": "mine", "ttw.old": 1 }, {}), seen = [];
  const quiet = await b.win.TTW_APP.restored;
  let told = 0; // 화면에 알린 storage 의 수. '다른 화면이 지움'은 온 것까지 둘
  b.win.addEventListener("storage", () => { told += 1; });
  b.ls.removeItem("ttw.old"); b.save();
  for (const [how, go] of [["2초", b.heal], ["누르기", () => b.win.dispatchEvent(new Event("pointerdown"))], ["글자", () => b.win.dispatchEvent(new Event("keydown"))],
    ["다른 화면이 지움", () => b.win.dispatchEvent(new Event("storage"))], ["돌아오기", () => b.turn("visible")], ["내리기", () => b.turn("hidden")]]) {
    b.ls.clear(); b.ls.setItem("ttw.tab", '"grad"'); told = 0; go(); b.heal();
    seen.push([how, b.get("ttw.list"), b.get("ttw.tab"), b.get("ttw.old"), b.get("ttw-kept"), told]);
    b.ls.setItem("ttw.tab", '"mine"');
  }
  await tick();
  const during = { quiet, seen, wrote: [...new Set(b.calls.keep)] };
  // 지워진 채로 꺼졌다가 켰다: 파일에서 되살린다. 켤 때 있던 열쇠는 두고, 기다리는 동안 화면이 적은 것은 되살린 값으로 덮는다. 'ttw.' 가 아닌 것과 글이 아닌 것은 적지 않는다
  const c = phone({ "ttw.own": "새것" }, { text: JSON.stringify({ "ttw.list": '["시간표"]', "ttw.sem": '"2026-W"', "ttw.own": '"옛것"', evil: '"x"', "ttw.n": 3 }) });
  c.ls.setItem("ttw.sem", '"2026-2"');
  const back = await c.win.TTW_APP.restored, after = c.rows();
  c.ls.clear(); c.heal();
  const again = c.rows();
  // 파일을 못 읽거나(잠김) 답이 없으면 되살리지도 적지도 않는다: 빈 기록으로 덮지 않고 다음에 켤 때 다시 본다. 깨진 글은 없는 것으로
  const late = phone({}, { text: text({ "ttw.a": 1 }), mute: true }), locked = phone({}, { text: text({ "ttw.a": 1 }), locked: true }), broken = phone({}, { text: "{" });
  const shut = [];
  for (const s of [locked, late, broken]) { shut.push([(await s.win.TTW_APP.restored).keys, (s.save(), s.heal(), await tick(), s.calls.keep), s.get("ttw-kept")]); }
  // 못 적으면 다음에 다시 적는다
  const full = { full: true }, d = phone({ ...MARK, "ttw.a": 1 }, full);
  d.save(); await tick(); full.full = false; d.save(); await tick(); d.save();
  // 저장 공간에 아무것도 적히지 않으면(막힘) 그만둔다: 되살리기와 알림이 서로를 부르며 돌지 않는다
  const dead = phone({ ...MARK, "ttw.a": 1 }, {}), heard = [];
  await dead.win.TTW_APP.restored;
  dead.win.addEventListener("storage", () => heard.push("storage"));
  dead.ls.clear(); dead.ls.setItem = () => {}; dead.heal(); dead.save(); dead.win.dispatchEvent(new Event("pointerdown")); await tick();
  // 지워진 직후 앱을 내려도 홈 화면 위젯에는 빈 시간표가 가지 않는다
  const tt = { v: 1, id: "t1", sem: "2099-1", title: "시간표 1", primary: true, source: "manual", created: "", updated: "", items: [{ custom: "c1", title: "생명과학 1", color: 1, meetings: [[0, 570, 645, "A", "104"]] }] };
  const w = phone({ ...MARK, "ttw.timetables@2099-1": [tt] }, {}, { widget: true });
  w.ls.clear(); w.turn("hidden"); await w.win.TTW_APP.refreshWidgets();
  out.keep = { dead: [heard, dead.calls.keep, dead.rows()], widget: [...new Set(w.calls.widget.map((x) => JSON.parse(x).terms.map((t) => t.title).join()))], first: [first.keys, a.calls.keep, a.get("ttw-kept")], wrote, during, back: [back.keys.sort(), after, again], shut, retry: d.calls.keep,
    none: [phone({}, null), setup({ keep: {} }), setup({ native: false })].map((s) => typeof s.win.TTW_APP?.restored) };
}

// 나이대(아이폰, update285): 애플이 물어야 한다고 답한 사람에게만 묻고, 로그인할 수 없는 나이인지만 돌려준다. 앱을 받아 처음 켰을 때도 한 번 묻는다
{
  const due = { due: true }, old = { young: true }, phone = (age, store) => setup({ platform: "ios", widget: false, age, store });
  const asked = async (age) => { const s = phone(age); return [await s.win.TTW_APP.tooYoung(), s.calls.age]; };
  const opened = async (s) => { s.win.dispatchEvent(new Event("load")); await new Promise((r) => setTimeout(r, 5)); return [s.calls.age.splice(0), [...s.localStorage.rows]]; };
  const first = phone({ due, ask: old });
  out.age = {
    login: await Promise.all([{ due, ask: old }, { due, ask: { young: false } }, { due: { due: false }, ask: old }].map(asked)),
    failed: await Promise.all([{ due: "FAILED", ask: old }, { due: null, ask: old }, { due, ask: "FAILED" }].map(asked)),
    first: [await opened(first), await opened(first)], elsewhere: await opened(phone({ due: { due: false }, ask: old })),
    none: [phone(null), setup({ age: { due, ask: old } }), setup({ native: false })].map((s) => typeof s.win.TTW_APP?.tooYoung),
  };
}

console.log(JSON.stringify(out));
