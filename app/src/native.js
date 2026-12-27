// TT Wizard 앱(Capacitor) 연결 — 백엔드 세션.
// scripts/build_app.py 가 www/js/native.js 로 넣고, index.html <head> 에서 app.js(모듈)보다 먼저 부른다.
// 웹(브라우저·설치한 PWA)에서는 아무것도 하지 않는다. 화면 코드(web/js/app.js)는 그대로 두고 앱에서만 다른 것을 여기서 맞춘다.
//
// 1) 자료(data/*.json): 웹 서버(GitHub Pages)에서 새로 받는다(네이티브 HTTP, 없으면 fetch). 3초 안에 안 오거나 끊겼으면 지난번에 받아 둔 것,
//    그것도 없으면 앱에 넣은 것(빌드 때의 스냅샷)을 쓴다. 늦게 온 응답은 다음 실행을 위해 저장한다.
//    받아 둔 것은 앱 빌드(BUILD)마다 따로 둔다: 앱을 새로 내면 새 스냅샷이 옛 저장본보다 먼저다.
//    바탕 지도(data/basemap.json)는 거의 안 바뀌어서 앱에 넣은 것만 쓴다(새 판은 앱 업데이트로 온다). 아이폰 앱에는 바탕 지도와 길(data/routes.json)을 넣지 않고
//    (build_app.py --no-map) 웹에서 받는다(아래 fetchMap, update213).
//    화면이 부르는 data 폴더의 JSON 은 모두 이 길을 탄다: 학기 기간(캘린더 파일)·학과 목록·수강 제한 알림(학기 일정표가 같이 든다)
//    자료도 앱을 켜고 화면이 처음 부를 때 웹에서 새로 받는다(update105. 따로 적을 목록은 없다. 파일 이름을 여기 적으면
//    build_app.py 의 UNTIL_USED 가 '부른다'로 셈해 묶음에 넣으니 적지 않는다).
// 2) 안드로이드 뒤로 가기: 열린 시트(<dialog>)를 닫고(cancel 이벤트), 아니면 이전 화면, 첫 화면이면 앱을 내린다.
// 3) <html data-platform="android|ios">
// 4) 안드로이드 상태 바 글자색: 앱을 켜 둔 채 기기가 라이트·다크로 바뀌면 다시 맞춘다(아래 '상태 바 글자색').
// 5) 로그인해 둔 브라우저에서 열려야 하는 바깥 링크(에브리타임 강의평)는 앱 안 브라우저가 아니라 기기의 기본 브라우저로 보낸다(아래 '기기 브라우저로 여는 링크').
// 6) 시간표 이미지 공유·저장: TTW_APP.shareImage·saveImage(앱 안 플러그인 TTWImage. 아래 '시간표 이미지'),
//    캘린더 파일 공유: TTW_APP.shareFile(같은 플러그인, update102), 아이폰의 이미지 고르기(같은 플러그인, update257. 아래 '이미지 고르기')
// 7) 시간표 링크로 앱 열기: TTW_APP.launchUrl·'ttw:open-url' 이벤트(아래 '앱으로 연 주소').
// 8) 링크 공유·앱 설정 열기: TTW_APP.shareLink·openSettings(앱 안 플러그인 TTWShell. 아래 '링크 공유·앱 설정').
//    설치 뒤 첫 실행: TTW_APP.firstRun(같은 플러그인, update167)
// 9) 홈 화면 위젯: TTW_APP.updateWidgets(앱 안 플러그인 TTWWidget. 아래 '홈 화면 위젯'). 아이폰의 동선 지도 그림은 여기서 그려 넘긴다(widget-map.js, update207)
// 10) 폰 알림: TTW_APP.notify(앱 안 플러그인 TTWNotify. 아래 '폰 알림', update109).
// 10) 공유 카드의 바로 보내기(안드로이드): TTW_APP.shareTargets·shareTo(앱 안 플러그인 TTWShare. 아래 '바로 보내기').
// 11) 앱 안 로그인: TTW_APP.googleSignIn·googleSignOut, 아이폰은 appleSignIn·appleCut 도(앱 안 플러그인 TTWAuth. 아래 '로그인', update111·209). web/js/account.js 가 부른다.
// 12) 앱 안 업데이트(안드로이드): TTW_APP.appUpdate·'ttw:app-update' 이벤트(앱 안 플러그인 TTWUpdate. 아래 '앱 안 업데이트', update118).
//     새 판을 묻는 것은 화면의 우리 팝업이다(상태의 ask, shown·later·openStore. update154). 앱이 스스로 Play 의 창을 띄우지 않는다.
// 13) 기기 글자 크기(안드로이드): 첫 화면을 그리기 전에 html 글자 크기로 넣는다(아래 '기기 글자 크기', update194).
// 14) 기기에 둔 값의 사본(아이폰): 웹뷰가 지운 화면의 기록을 되살린다. TTW_APP.restored(앱 안 플러그인 TTWKeep. 아래 '기기에 둔 값의 사본', update265).
// 15) 나이대(아이폰): 미국 몇 개 주에서 쓰는 사람이 로그인할 수 있는 나이인지. TTW_APP.tooYoung(앱 안 플러그인 TTWAge. 아래 '나이대', update285). web/js/account.js 가 부른다.
(function () {
  "use strict";
  var cap = window.Capacitor;
  if (!cap || typeof cap.isNativePlatform !== "function" || !cap.isNativePlatform()) return;

  var BUILD = "__BUILD__"; // build_app.py 가 바꾼다
  var REMOTE = "__REMOTE__"; // 자료를 새로 받을 곳 (끝에 /)
  var WAIT_MS = 3000;
  var BUNDLED_ONLY = /^data\/basemap\.json$/; // 네트워크로 새로 받지 않는 자료
  var MAP_DATA = /^data\/(basemap|routes)\.json$/; // 수치지형도에서 온 지도 자료: 앱에 든 채로 애플에 올리면 국외반출이라 아이폰 앱에는 넣지 않는다(법무 12/17)
  var MAP_INSIDE = "__MAP__" !== "web"; // build_app.py 가 바꾼다: 그 자료가 묶음에 있으면 app, 웹에서 받아야 하면 web
  var DB_NAME = "ttw-app";
  var STORE = "data";
  var platform = typeof cap.getPlatform === "function" ? cap.getPlatform() : "";
  var plugins = cap.Plugins || {};
  document.documentElement.setAttribute("data-platform", platform);

  // ------------------------------------------------------------ 기기 글자 크기 (안드로이드, update194)
  // 앱이 웹뷰의 글자 확대를 100% 로 묶고 배율만 준다(ShellPlugin.load: 확대가 시간표 이미지와 로드맵 이미지의 글자까지 키워 깨졌다).
  // 화면 글자는 모두 rem 이라 html 글자 크기만 넣으면 전처럼 커진다. 꼭 px 로 넣는다: %로 넣으면 웹뷰가 index.html 의
  // <meta name="text-scale"> 를 따르기 시작할 때 두 번 커진다. 기본 크기(1)이거나 못 읽으면 건드리지 않는다
  try {
    var scale = window.TTWDevice ? Number(window.TTWDevice.fontScale()) : 1;
    if (scale > 0 && scale !== 1) document.documentElement.style.fontSize = Math.round(1600 * scale) / 100 + "px";
  } catch (e) { /* 기본 크기로 */ }

  var nativeFetch = window.fetch.bind(window);

  // ------------------------------------------------------------ 받아 둔 자료 (IndexedDB, 안 되면 저장 없이)

  var dbPromise = null;
  function db() {
    if (!dbPromise) {
      dbPromise = new Promise(function (resolve) {
        try {
          var req = indexedDB.open(DB_NAME, 1);
          req.onupgradeneeded = function () { req.result.createObjectStore(STORE); };
          req.onsuccess = function () { resolve(req.result); };
          req.onerror = function () { resolve(null); };
          req.onblocked = function () { resolve(null); };
        } catch (e) {
          resolve(null);
        }
      });
    }
    return dbPromise;
  }
  function get(path, any) { // any: 다른 빌드가 받아 둔 것도(묶음에 없는 지도 자료는 더 새 것이 앱 안에 없다)
    return db().then(function (d) {
      if (!d) return null;
      return new Promise(function (resolve) {
        try {
          var req = d.transaction(STORE, "readonly").objectStore(STORE).get(path);
          req.onsuccess = function () {
            var v = req.result;
            resolve(v && (any || v.build === BUILD) && typeof v.text === "string" ? v.text : null);
          };
          req.onerror = function () { resolve(null); };
        } catch (e) {
          resolve(null);
        }
      });
    });
  }
  function put(path, text) {
    return db().then(function (d) {
      if (!d) return;
      try {
        d.transaction(STORE, "readwrite").objectStore(STORE).put({ build: BUILD, time: Date.now(), text: text }, path);
      } catch (e) { /* 저장이 안 돼도 화면은 돈다 */ }
    });
  }

  // ------------------------------------------------------------ 자료 받기

  function isJson(text) {
    try { JSON.parse(text); return true; } catch (e) { return false; }
  }
  function respond(text, source) {
    return new Response(text, {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8", "X-TTW-Source": source },
    });
  }
  function dataPath(input) {
    var url;
    try { url = new URL(typeof input === "string" ? input : input.url, document.baseURI); } catch (e) { return null; }
    if (url.origin !== location.origin || !/^\/data\/[^/][^?#]*\.json$/.test(url.pathname)) return null;
    return { path: url.pathname.slice(1), search: url.search, local: url.href };
  }
  /** 웹 서버에서 글자 그대로 받기. 네이티브 HTTP(CapacitorHttp)는 웹뷰의 CORS 를 타지 않는다 */
  function remoteText(url) {
    var http = plugins.CapacitorHttp;
    if (http && typeof http.get === "function") {
      return http.get({ url: url, responseType: "text", headers: { "Cache-Control": "no-cache" } }).then(function (res) {
        if (!res || res.status < 200 || res.status >= 300) return null;
        return typeof res.data === "string" ? res.data : JSON.stringify(res.data);
      });
    }
    return nativeFetch(url, { cache: "no-cache", credentials: "omit" }).then(function (res) { return res.ok ? res.text() : null; });
  }
  function fromNetwork(d) {
    if (navigator.onLine === false) return Promise.resolve(null);
    return remoteText(REMOTE + d.path + d.search)
      .then(function (text) {
        if (text === null || !isJson(text)) return null;
        put(d.path, text);
        return text;
      })
      .catch(function () { return null; });
  }
  function late() {
    return new Promise(function (resolve) { setTimeout(function () { resolve(undefined); }, WAIT_MS); });
  }
  function fetchData(d, init) {
    var net = fromNetwork(d);
    return Promise.race([net, late()]).then(function (text) {
      if (typeof text === "string") return respond(text, "network");
      // 늦거나(undefined) 실패(null): 받아 둔 것 → 앱에 넣은 것. 늦은 응답은 fromNetwork 가 저장해 둔다
      return get(d.path).then(function (saved) {
        if (saved !== null) return respond(saved, "saved");
        return nativeFetch(d.local, init);
      });
    });
  }

  /**
   * 묶음에 없는 지도 자료(바탕 지도, 길): 다른 자료처럼 켤 때마다 웹에서 새로 받고(사이트의 지도가 바뀌면 폰도 바뀐다, 법무 12/17), 3초 안에 안 오면 지난번에 받아 둔 것을 쓴다.
   * 그것도 없으면 올 때까지 기다린다: 연결이 돌아올 때와 10초마다 다시 받아 본다. 그동안 화면은 바탕 없이 그리고 길은 곧게 잇는다(app.js).
   * 앱을 켜 둔 동안 한 번만 받아 화면과 위젯 그림이 같이 쓴다
   */
  var mapWait = {};
  function fetchMap(d) {
    if (!mapWait[d.path]) mapWait[d.path] = mapText(d);
    return mapWait[d.path].then(function (text) { return respond(text, "web"); });
  }
  function mapText(d) {
    var net = fromNetwork(d);
    return Promise.race([net, late()]).then(function (text) {
      if (typeof text === "string") return text;
      return get(d.path, true).then(function (saved) {
        if (saved !== null) return saved;
        return net.then(function (text) { return text !== null ? text : connected().then(function () { return mapText(d); }); });
      });
    });
  }
  /** 연결이 돌아왔거나 10초가 지났다 */
  function connected() {
    return new Promise(function (resolve) {
      var timer = setTimeout(go, 10000);
      function go() {
        clearTimeout(timer);
        window.removeEventListener("online", go);
        resolve();
      }
      window.addEventListener("online", go);
    });
  }

  window.fetch = function (input, init) {
    var method = (init && init.method) || (input && typeof input === "object" && input.method) || "GET";
    var d = String(method).toUpperCase() === "GET" ? dataPath(input) : null;
    if (d && !MAP_INSIDE && MAP_DATA.test(d.path)) return fetchMap(d);
    if (d && BUNDLED_ONLY.test(d.path)) return nativeFetch(input, init);
    return d ? fetchData(d, init) : nativeFetch(input, init);
  };

  // ------------------------------------------------------------ 안드로이드 뒤로 가기

  var App = plugins.App;
  if (platform === "android" && App && typeof App.addListener === "function") {
    App.addListener("backButton", function (ev) {
      var open = document.querySelectorAll("dialog[open]");
      if (open.length) {
        var dialog = open[open.length - 1];
        var cancel = new Event("cancel", { cancelable: true });
        if (dialog.dispatchEvent(cancel)) dialog.close();
        return;
      }
      if (ev && ev.canGoBack) {
        history.back();
        return;
      }
      if (typeof App.minimizeApp === "function") App.minimizeApp();
      else if (typeof App.exitApp === "function") App.exitApp();
    });
  }

  // ------------------------------------------------------------ 상태 바 글자색 (안드로이드)

  // SystemBars 플러그인(Capacitor 8.5.2)은 'DEFAULT' 를 받은 순간의 기기 테마로 바꿔(LIGHT·DARK) 기억하고, 기기 설정이 바뀔 때는 그 기억한 값을
  // 다시 입힌다. 그래서 앱을 켜 둔 채 기기가 다크로 바뀌면 화면은 어두워지는데 시계·아이콘은 어두운 글자로 남는다(반대도 같다).
  // 기기 테마가 바뀔 때와 앱으로 돌아올 때 'DEFAULT' 를 다시 요청해 그때의 테마로 맞춘다. 이벤트 테마가 켜져 있으면(<html data-theme>)
  // 화면(app.js)이 정한 글자색이 기억돼 있으니 건드리지 않는다. iOS 는 기본값이 기기 테마를 스스로 따라가서 필요 없다.
  var bars = plugins.SystemBars;
  var scheme = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  if (platform === "android" && bars && typeof bars.setStyle === "function" && scheme) {
    var syncBars = function () {
      if (document.documentElement.hasAttribute("data-theme")) return;
      try {
        var done = bars.setStyle({ style: "DEFAULT" });
        if (done && typeof done.catch === "function") done.catch(function () {});
      } catch (e) {
        // 플러그인이 던지면 그대로 둔다
      }
    };
    if (typeof scheme.addEventListener === "function") scheme.addEventListener("change", syncBars);
    else if (typeof scheme.addListener === "function") scheme.addListener(syncBars);
    // 다른 앱에 가 있는 동안 바뀐 것은 돌아올 때 맞춘다(app.js 보다 먼저 듣는다: 그사이 이벤트 테마가 시작됐으면 app.js 가 이어서 제 글자색을 요청한다)
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") syncBars();
    });
  }

  // ------------------------------------------------------------ 기기 브라우저로 여는 링크

  // 화면(app.js)은 바깥 링크(<a target="_blank">)를 앱 안 브라우저로 연다(Capacitor Browser: 안드로이드 Custom Tab, iOS 인앱 Safari).
  // 그런데 iOS 인앱 Safari 는 Safari 의 로그인을 이어받지 않아서, 로그인해야 보이는 곳(에브리타임 강의평)은 거기서 열면 다시 로그인해야 한다.
  // 그런 링크는 기기의 기본 브라우저로 보낸다(디자인 규칙 '강의평', '스토어 출시'의 링크 표). 처리방침·문의·출처 링크는 그대로 앱 안 브라우저다.
  //   대상: 주소의 호스트가 SYSTEM_HOSTS 이거나, 화면이 data-browser="system" 을 붙인 http(s) 링크.
  //   방법: 화면의 처리(문서의 click)보다 먼저(capture 단계) 전파만 끊고 기본 동작은 그대로 둔다. 웹뷰가 앱 밖 주소로 가려 하면 Capacitor 가
  //   기기에 넘긴다(안드로이드 Bridge.launchIntent 의 ACTION_VIEW, iOS WebViewDelegationHandler 의 UIApplication.open). 그 주소를 맡은 앱이
  //   기기에 있으면 그 앱이 열릴 수 있다.
  var SYSTEM_HOSTS = /(^|\.)everytime\.kr$/i;
  document.addEventListener("click", function (e) {
    var el = e.target;
    var a = el && typeof el.closest === "function" ? el.closest("a[href]") : null;
    if (!a) return;
    var url;
    try { url = new URL(a.getAttribute("href"), document.baseURI); } catch (err) { return; }
    if (url.protocol !== "https:" && url.protocol !== "http:") return;
    if (a.getAttribute("data-browser") !== "system" && !SYSTEM_HOSTS.test(url.hostname)) return;
    e.stopImmediatePropagation(); // preventDefault 는 하지 않는다: 웹뷰의 기본 이동을 Capacitor 가 기기 브라우저로 돌린다
  }, true);

  // ------------------------------------------------------------ 시간표 이미지 (공유·저장)

  // 화면(app.js)은 시간표 그림에 시간표 자료를 넣은 PNG(web/js/timetables.js 의 addTimetableToPng)를 넘긴다.
  //   TTW_APP.shareImage({ bytes, name, title })  공유 시트(카카오톡·드라이브·파일 …). title 은 시트 제목
  //   TTW_APP.saveImage({ bytes, name })          사진에 저장(안드로이드 Pictures/TT Wizard, iOS 사진 앱). → { uri? }
  //   TTW_APP.canSaveImage / canShareImage        이 기기에서 되는지(true/false). 켤 때 플러그인에 한 번 묻고 답이 오면 바뀐다(처음엔 false).
  //   TTW_APP.imageInfo                           그 답을 기다리는 Promise({ save, share }). 메뉴를 그리기 전에 기다릴 때(보통은 켠 지 몇 ms 안에 온다)
  //   bytes: Uint8Array | ArrayBuffer | Blob, name: 파일 이름(.png 는 붙여 준다). 둘 다 Promise.
  // 저장은 모든 기기(10/30, 디자인 79판 '모든 기기에 둔다'): 안드로이드 10 이상은 권한 없이, 9 이하와 iOS 는 처음 저장할 때 사진(저장소) 권한을 묻는다.
  // 거절하는 code(디자인 79판 '문구', 화면의 saveFailed):
  //   "DENIED"       사진 접근을 허락하지 않았다(이번에 거절, 전에 거절해 다시 묻지 않음, iOS 제한). 화면: '사진 접근이 꺼져 있어요' [설정](TTW_APP.openSettings)
  //   "UNSUPPORTED"  이 앱 연결이 못 한다(플러그인이 없는 옛 앱). 화면은 웹과 같은 길(공유 시트가 있으면 그것, 없으면 내려받기)
  //   "FAILED"·그 밖  저장하지 못했다. 화면: '사진에 저장하지 못했어요' [다시 시도]
  function unsupported() {
    var e = new Error("unsupported");
    e.code = "UNSUPPORTED";
    return Promise.reject(e);
  }
  /** 플러그인 호출: 플러그인이 없거나 그 메서드가 없는 판(Capacitor 의 UNIMPLEMENTED)이면 UNSUPPORTED 로 거절한다 */
  function pluginCall(name, method, args) {
    var p = (cap.Plugins || {})[name];
    if (!p || typeof p[method] !== "function") return unsupported();
    return Promise.resolve().then(function () { return p[method](args); }).catch(function (e) {
      if (e && e.code === "UNIMPLEMENTED") return unsupported();
      throw e;
    });
  }
  function imageBytes(data) {
    if (data instanceof Uint8Array) return Promise.resolve(data);
    if (data instanceof ArrayBuffer) return Promise.resolve(new Uint8Array(data));
    if (data && typeof data.arrayBuffer === "function") return data.arrayBuffer().then(function (b) { return new Uint8Array(b); });
    return Promise.reject(new Error("no image data"));
  }
  function base64(bytes) {
    var s = "";
    for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function imageCall(method, opts) {
    var p = (cap.Plugins || {}).TTWImage;
    if (!p || typeof p[method] !== "function") return unsupported();
    opts = opts || {};
    return imageBytes(opts.bytes).then(function (b) {
      return pluginCall("TTWImage", method, { data: base64(b), name: String(opts.name || ""), title: String(opts.title || "") });
    });
  }

  // 캘린더 파일(.ics) 같은 다른 파일(update102): TTW_APP.shareFile({ text | bytes, name, mime, title }) → 공유 시트.
  //   mime 은 플러그인이 받는 것만("text/calendar"). 플러그인에 shareFile 이 없는 옛 앱은 UNSUPPORTED → 화면은 웹처럼 내려받기(iOS 는 update207 부터 있다).
  function utf8(text) { // 글 → UTF-8 바이트(TextEncoder 없이도)
    var s = unescape(encodeURIComponent(text)), b = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b;
  }
  function fileCall(opts, method) {
    method = method || "shareFile";
    var p = (cap.Plugins || {}).TTWImage;
    if (!p || typeof p[method] !== "function") return unsupported();
    opts = opts || {};
    var data = typeof opts.text === "string" ? Promise.resolve(utf8(opts.text)) : imageBytes(opts.bytes);
    return data.then(function (b) {
      return pluginCall("TTWImage", method, { data: base64(b), name: String(opts.name || ""), mime: String(opts.mime || ""),
        title: String(opts.title || "") });
    });
  }

  var app = {
    build: BUILD, remote: REMOTE, platform: platform,
    shareImage: function (opts) { return imageCall("share", opts); },
    saveImage: function (opts) { return imageCall("save", opts); },
    shareFile: function (opts) { return fileCall(opts, "shareFile"); },
    // 캘린더 파일을 기기 다운로드에(update104, 디자인 122판 '파일로 저장'): TTW_APP.saveFile({ text, name, mime: "text/calendar" }).
    //   되는 기기(안드로이드 10 이상)인지는 canSaveFile(켤 때 한 번 묻고 답이 오면 바뀐다, 처음엔 false). 안 되면 UNSUPPORTED
    saveFile: function (opts) { return fileCall(opts, "saveFile"); },
    canSaveImage: false,
    canShareImage: false,
    canSaveFile: false,
    canPickImages: false, // 이미지 고르기를 앱이 맡나(아이폰, 아래 '이미지 고르기'). account.js 의 feedbackImagesOn 이 본다
  };
  app.imageInfo = (function () {
    var p = (cap.Plugins || {}).TTWImage;
    if (!p || typeof p.info !== "function") return Promise.resolve({ save: false, share: false });
    return Promise.resolve().then(function () { return p.info(); }).then(function (r) {
      app.canSaveImage = !!(r && r.save);
      app.canShareImage = true;
      app.canSaveFile = !!(r && r.saveFile);
      app.canPickImages = !!(r && r.pick);
      return { save: app.canSaveImage, share: true };
    }, function () {
      return { save: false, share: false };
    });
  })();

  // ------------------------------------------------------------ 이미지 고르기 (아이폰, update257)

  // 화면은 웹과 같은 <input type="file" accept="image/…"> 을 누른다(문서 안에 있는 칸이어야 한다). 아이폰 웹뷰의 고르기에는 카메라가 있는데 앱에 카메라 권한 글이 없어서,
  // 그것을 누르면 앱이 꺼진다. 그래서 누르는 것을 여기서 받아 앱이 고르기를 띄우고(ImagePlugin.swift 의 pick. 사진 접근 권한을 묻지 않는다), 고른 것을 그 칸에 넣어 change 를 보낸다.
  //   accept="image/png"  시간표 이미지. PNG 안의 시간표 자료를 읽으니 파일 그대로 하나. 사진 보관함과 파일 가운데 고른다
  //   그 밖의 image/…      의견 보내기의 이미지. 사진 보관함에서 줄인 JPEG 로(위치와 찍은 때가 없다), multiple 이면 data-limit(없으면 3)장까지. 읽지 못한 것은 빈 파일이다
  // 안드로이드 웹뷰의 고르기는 capture 가 없으면 카메라를 보이지 않아서 그대로 쓴다.
  if (platform === "ios") document.addEventListener("click", function (e) {
    var input = e.target;
    if (!app.canPickImages || !input || input.tagName !== "INPUT" || input.type !== "file" || !/^image\//.test(input.accept || "")) return;
    e.preventDefault();
    var original = input.accept === "image/png";
    pluginCall("TTWImage", "pick", { original: original, limit: input.multiple ? Number(input.getAttribute("data-limit")) || 3 : 1 }).then(function (r) {
      var images = (r && r.images) || [];
      if (!images.length) return; // 그냥 닫았다
      var chosen = new DataTransfer();
      images.forEach(function (text, n) {
        var raw = atob(text), b = new Uint8Array(raw.length);
        for (var i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i);
        chosen.items.add(new File([b], "image-" + (n + 1) + (original ? ".png" : ".jpg"), { type: original ? "image/png" : "image/jpeg" }));
      });
      input.files = chosen.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }).catch(function () {}); // 창을 못 띄웠다: 다시 누르면 된다
  }, true);

  // ------------------------------------------------------------ 앱으로 연 주소 (시간표 링크)

  // 앱이 깔린 폰에서 시간표 링크(https://archi142857.github.io/tt-wizard/#t=…)를 누르면 이 앱이 열린다(안드로이드 App Links: AndroidManifest.xml
  // 의 intent-filter, iOS Universal Links: App.entitlements. 확인 파일은 docs/app.md '시간표 링크로 앱 열기'). 연 주소를 화면(app.js)에 넘긴다:
  //   TTW_APP.launchUrl  켤 때 연 주소(글) 또는 null 로 풀리는 Promise(App.getLaunchUrl). 그냥 켰으면 null. 늦게 풀려도 된다(화면이 학기 목록을 기다린다)
  //   'ttw:open-url'     켜 둔 동안 링크로 다시 열리면 window 에 보내는 CustomEvent, detail.url = 주소(App 'appUrlOpen')
  // 켤 때의 주소는 둘로 온다: 안드로이드는 BridgeActivity.load 가 켤 때의 intent 를 onNewIntent 로 한 번 더 넘겨 'appUrlOpen' 도 오고
  // (8.5.2 소스), iOS 도 그럴 수 있다. 화면(app.js receiveLink)이 같은 링크를 10초 안에 두 번 넣지 않는다.
  app.launchUrl = App && typeof App.getLaunchUrl === "function"
    ? Promise.resolve().then(function () { return App.getLaunchUrl(); }).then(function (r) {
      return r && typeof r.url === "string" && r.url ? r.url : null;
    }, function () { return null; })
    : Promise.resolve(null);
  // 듣기는 화면(모듈 app.js)이 돈 뒤인 DOMContentLoaded 에 시작한다(update208, QA 12/17). 시스템이 뒤에서 정리한 앱을 링크, 위젯, 알림으로 열면 주소가 'appUrlOpen' 으로만
  // 오는데, 여기(head)서 바로 들으면 'ttw:open-url' 을 듣는 곳이 아직 없어 버려졌다. 그 전에 온 주소는 App 플러그인이 듣는 곳이 생길 때까지 들고 있다가 준다.
  function listenUrl() {
    try {
      var listening = App.addListener("appUrlOpen", function (ev) {
        var url = ev && typeof ev.url === "string" ? ev.url : "";
        if (url) window.dispatchEvent(new CustomEvent("ttw:open-url", { detail: { url: url } }));
      });
      if (listening && typeof listening.catch === "function") listening.catch(function () {});
    } catch (e) {
      // 듣지 못해도 켤 때의 주소(launchUrl)는 그대로다
    }
  }
  if (App && typeof App.addListener === "function") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", listenUrl);
    else listenUrl();
  }

  // ------------------------------------------------------------ 링크 공유·앱 설정 (TTWShell)

  //   TTW_APP.shareLink({ url, title })  기기의 공유 시트로 링크를 보낸다(안드로이드 웹뷰에는 navigator.share 가 없다). title 은 시트 제목.
  //                                      못 하면 code "UNSUPPORTED"(화면은 복사로), 실패는 "FAILED"
  //   TTW_APP.openSettings()             이 앱의 설정 화면(사진 접근을 다시 켤 곳). 거절 스낵바의 [설정]
  // 앱 안 플러그인(ShellPlugin.java·ShellPlugin.swift)이 없는 옛 앱에는 두 함수가 없다(화면은 없으면 웹과 같은 길·버튼 없이).
  //   TTW_APP.setBackdrop("#RRGGBB")     키보드가 올라오는 동안 그 자리에 보이는 창의 바탕색(안드로이드). 화면이 테마를 걸 때마다 SystemBars.setStyle 뒤에 부른다.
  //                                      거절하지 않는다(색 꼴이 아니거나 못 바꾸면 null). 이 함수가 없는 옛 앱도 있다
  //   TTW_APP.firstRun                   Promise → true | false. 이 설치로 처음 켰다(update167, 프론트엔드 12/2 ⓐ): 새로 깐 폰과, 지웠다 다시 깔아 안드로이드 백업이
  //                                      예전 기록을 되살린 폰(기록이 있어도 처음 안내부터 보일 수 있게). 앱을 켜 둔 동안(다시 연 화면 포함) 같은 답이고,
  //                                      업데이트한 사람, iOS, 이 메서드가 없는 옛 앱, 못 물으면 false. 웹에는 TTW_APP 이 없다
  if (plugins.TTWShell) {
    app.shareLink = function (opts) {
      opts = opts || {};
      var url = String(opts.url || "");
      if (!/^https?:\/\//i.test(url)) return Promise.reject(new Error("no link"));
      return pluginCall("TTWShell", "shareText", { text: url, title: String(opts.title || "") });
    };
    app.openSettings = function () { return pluginCall("TTWShell", "openSettings", {}); };
    app.setBackdrop = function (color) { return pluginCall("TTWShell", "setBackdrop", { color: String(color || "") }).catch(function () { return null; }); };
  }
  app.firstRun = plugins.TTWShell
    ? pluginCall("TTWShell", "launch", {}).then(function (r) { return !!(r && r.firstRun === true); }, function () { return false; })
    : Promise.resolve(false);

  // ------------------------------------------------------------ 기기에 둔 값의 사본 (아이폰, TTWKeep, update265)

  // 아이폰의 웹뷰는 추적 방지 기능으로 이 앱의 저장 공간(localStorage, IndexedDB)을 통째로 지울 수 있다: 마지막으로 누르거나 글자를 친 뒤 앱을 켠 날이 서른 날이
  // 되면(iOS 17 까지는 이레), 앱을 켜고 몇 초 뒤에(법무 12/26. 읽은 소스는 docs/app.md '기기에 둔 값의 사본'). 켜면 시간표가 바로 보여서 아무것도 누르지 않고 닫는
  // 사람이 걸리고, 로그인하지 않았으면 시간표를 잃는다. 그래서 화면의 기록('ttw.' 열쇠들)을 앱 폴더의 파일에 한 벌 더 둔다(KeepPlugin.swift. 기기 밖으로 보내지 않는다).
  // 표시(KEPT)가 없으면 지워진 것이다. 켜 둔 동안 지워지면 화면이 빈 것을 읽기 전에 마지막으로 본 기록을 그대로 다시 적는다: 2초마다, 누르거나 글자를 치는 순간,
  // 앱으로 돌아올 때와 내릴 때. 화면(app.js)보다 먼저 듣도록 여기서 붙인다. 웹뷰는 지웠다고 알려 주지 않아서 스스로 살펴야 하고, 그사이 화면이 빈 것을 읽었을 수 있어
  // 되살린 뒤에 storage 를 알린다(app.js 의 elsewhere 가 달라진 것을 다시 읽는다). 지워진 채로 꺼졌으면 다음에 켤 때 파일에서 되살린다.
  // 로그인은 되살리지 않는다(토큰은 사본에 없다): 다시 로그인하면 된다.
  //   TTW_APP.restored   Promise → { keys: [켤 때 파일에서 되살린 열쇠('ttw.' 를 뗀 것)] }. 거절하지 않는다. 하나라도 있으면 화면이 한 번 새로 연다.
  //                      안드로이드와 플러그인이 없는 옛 앱에는 없다
  if (platform === "ios" && plugins.TTWKeep) (function () {
    var KEPT = "ttw-kept"; // 'ttw.' 로 시작하지 않아 화면의 기록에 들지 않는다
    var LONGEST = 5e6; // 이보다 긴 글은 파일에 적지 않는다(localStorage 의 한도쯤)
    var rows = null; // 마지막으로 본 기록(열쇠 → 글). 파일을 읽기 전과 못 읽은 동안은 null: 그동안은 적지도 되살리지도 않는다
    var onFile = null; // 파일에 있는 글
    var recorded = function () {
      var out = {};
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf("ttw.") === 0) out[k] = localStorage.getItem(k);
      }
      return out;
    };
    var wiped = function () { return localStorage.getItem(KEPT) === null; };
    /** from 가운데 now 에 없는 것을 적고 표시를 둔다. → 적은 열쇠들 */
    var putBack = function (from, now) {
      var back = Object.keys(from).filter(function (k) { return k.indexOf("ttw.") === 0 && typeof from[k] === "string" && !(k in now); });
      back.forEach(function (k) { localStorage.setItem(k, from[k]); });
      localStorage.setItem(KEPT, "1");
      return back.map(function (k) { return k.slice(4); });
    };
    /** 지워졌으면 마지막으로 본 기록을 다시 적는다. 그사이 화면이 새로 적은 열쇠는 그대로 둔다 */
    var heal = function () {
      try {
        if (!rows || !wiped()) return;
        putBack(rows, recorded());
        if (!wiped()) window.dispatchEvent(new Event("storage")); // 적히지 않았으면 알리지 않는다: 이 함수도 storage 를 들어서 끝없이 돈다
      } catch (e) { /* 다음에 다시 */ }
    };
    /** 지금 기록을 파일에 적는다(바뀌었을 때만) */
    var save = function () {
      var now;
      heal();
      try { now = recorded(); if (!rows || wiped()) return; } catch (e) { return; }
      rows = now;
      var text = JSON.stringify(rows, Object.keys(rows).sort());
      if (text === onFile || text.length > LONGEST) return;
      onFile = text;
      pluginCall("TTWKeep", "write", { data: text }).catch(function () { if (onFile === text) onFile = null; });
    };
    var first, gone;
    try { first = recorded(); gone = wiped(); } catch (e) { return; } // 저장 공간을 못 쓰는 화면
    if (!gone) rows = first;
    app.restored = !gone ? Promise.resolve({ keys: [] }) : Promise.race([
      pluginCall("TTWKeep", "read", {}),
      new Promise(function (resolve, reject) { setTimeout(reject, WAIT_MS); }),
    ]).then(function (r) {
      var from = null;
      try { from = JSON.parse(r.data); } catch (e) { /* 아직 적은 것이 없다(처음 켰다) */ }
      var back = putBack(from || {}, first); // 기다리는 동안 화면이 적은 값은 빈 기록으로 시작한 것이라 되살린 값으로 덮는다
      rows = recorded();
      return { keys: back };
    }).catch(function () { return { keys: [] }; }); // 파일을 못 읽었다: 표시도 사본도 그대로 두고 다음에 켤 때 다시 본다
    setInterval(heal, 2000);
    setInterval(save, 10000);
    ["pointerdown", "click", "keydown", "storage"].forEach(function (ev) { window.addEventListener(ev, heal, true); });
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") save(); else heal(); });
    window.addEventListener("pagehide", save);
  })();

  // ------------------------------------------------------------ 바로 보내기 (안드로이드, TTWShare)

  // 공유 카드(11/3 사용자: 구글 공유 창 꼴로 링크 칸·링크 복사, 아래 동그란 앱 단추. "카카오톡, 인스타(스토리, DM), 메세지 등등")의 앱 단추.
  //   TTW_APP.shareTargets()  Promise → [{ id, app, icon, text, image }] 이 폰에서 바로 보낼 수 있는 곳(깔린 앱만). 거절하지 않는다(못 물으면 []).
  //                           id: "kakao"(카카오톡) · "instagram-story"(인스타 스토리) · "instagram-dm"(인스타 DM) · "sms"(기본 문자 앱), 이 순서.
  //                           app: 그 앱이 기기에 알리는 이름(카카오톡, Instagram, 메시지 …. 단추 이름은 화면이 정한다)
  //                           icon: 그 앱 아이콘(PNG data URL, 144px. 기기 공유 창처럼 기기가 주는 그대로) 또는 ""(못 받음)
  //                           text·image: 링크·시간표 이미지를 받는지. 인스타 스토리는 이미지만(링크를 붙여 보낼 길이 없다)
  //   TTW_APP.shareTo({ target, text })         링크(글)를 그 앱의 공유 화면으로 바로. 문자는 받는 사람 없이 글만 채운 새 메시지
  //   TTW_APP.shareTo({ target, bytes, name })  시간표 이미지(PNG). bytes·name 은 shareImage 와 같다
  //                           거절 code: "UNSUPPORTED"(앱 연결에 없음), "MISSING"(그 앱이 없어졌거나 그 내용을 받지 않음), "FAILED"(그 밖)
  // 플러그인(SharePlugin.java)이 없는 곳(iOS·옛 앱)에는 두 함수가 없다. 화면은 그때 앱 단추 없이 링크 복사와 기기 공유 시트(shareLink·shareImage)만 둔다.
  if (plugins.TTWShare) {
    app.shareTargets = function () {
      return pluginCall("TTWShare", "targets", {}).then(function (r) {
        var list = r && Array.isArray(r.targets) ? r.targets : [];
        return list.filter(function (t) { return t && typeof t.id === "string" && t.id; }).map(function (t) {
          return {
            id: t.id, app: String(t.app || ""), icon: typeof t.icon === "string" && t.icon ? "data:image/png;base64," + t.icon : "",
            text: t.text === true, image: t.image === true,
          };
        });
      }, function () { return []; });
    };
    // 캘린더 앱(update104, 디자인 122판 공유 시트 '캘린더'의 단추 줄): TTW_APP.calendarApps() → [{ id, app, icon }] 셋까지(못 물으면 []),
    //   TTW_APP.openCalendar({ target, text, name }) 그 앱으로 .ics 를 연다. 못 열면 code MISSING → 화면은 TTW_APP.shareFile(기기 공유 창)
    app.calendarApps = function () {
      return pluginCall("TTWShare", "calendarApps", {}).then(function (r) {
        var list = r && Array.isArray(r.targets) ? r.targets : [];
        return list.filter(function (t) { return t && typeof t.id === "string" && t.id; }).slice(0, 3).map(function (t) {
          return { id: t.id, app: String(t.app || ""), icon: typeof t.icon === "string" && t.icon ? "data:image/png;base64," + t.icon : "" };
        });
      }, function () { return []; });
    };
    app.openCalendar = function (opts) {
      opts = opts || {};
      return pluginCall("TTWShare", "openCalendar", { target: String(opts.target || ""), data: base64(utf8(String(opts.text || ""))),
        name: String(opts.name || "") });
    };
    app.shareTo = function (opts) {
      opts = opts || {};
      var target = String(opts.target || "");
      if (opts.bytes != null) {
        return imageBytes(opts.bytes).then(function (b) {
          return pluginCall("TTWShare", "send", { target: target, data: base64(b), name: String(opts.name || "") });
        });
      }
      var text = String(opts.text || "");
      if (!text) return Promise.reject(new Error("nothing to share"));
      return pluginCall("TTWShare", "send", { target: target, text: text });
    };
  }
  // 아이폰은 앱을 고르지 않는다(update215): 캘린더 하나다. 앱 안 Safari 가 파일을 열고 거기서 뜨는 창의 '모두 추가'로 넣는다(CalendarPage.swift).
  //   아이콘은 비운다(화면이 그린다). 못 열면 FAILED → 화면은 TTW_APP.shareFile(공유 시트)
  if (platform === "ios" && plugins.TTWImage && typeof plugins.TTWImage.openCalendar === "function") {
    app.calendarApps = function () { return Promise.resolve([{ id: "ios", app: "캘린더", icon: "" }]); };
    app.openCalendar = function (opts) {
      opts = opts || {};
      return fileCall({ text: String(opts.text || ""), name: opts.name, mime: "text/calendar" }, "openCalendar");
    };
  }

  // ------------------------------------------------------------ 홈 화면 위젯 (TTWWidget)

  // 위젯(다음 수업·오늘 수업·주간 시간표)은 앱이 꺼져 있어도 그려서, 대표 시간표를 위젯 자료로 넘겨 기기 안에 둔다(docs/app.md '홈 화면 위젯').
  // 앱 연결이 직접 넘긴다(10/30): 앱을 켜고 조금 뒤와 앱을 내릴 때(visibilitychange 가 hidden, pagehide) 기기에 둔 값(localStorage 'ttw.')으로
  // web/js/timetables.js 의 widgetDataFromStore 를 돌린다(대표 시간표는 적어 둔 수업, 걷는 분은 engine.js 의 이동 행렬과 앱에 넣은 data/campus.json,
  // 개강·종강·수업 없는 날은 data/calendar.json). 수업 알림(아래 '폰 알림')도 이 자료로 셈한다.
  //   TTW_APP.updateWidgets(data)  화면이 직접 넘길 때(widgetData(...) 결과, 편람과 맞춘 값). 한 번이라도 부르면 그 뒤로는 앱 연결이 넘기지 않는다.
  //                                Promise → true(넘겼다)·false(못 넘겼다). 거절하지 않는다. 이번에 켠 뒤 넘긴 것과 같으면 플러그인을 부르지 않는다
  //   TTW_APP.widgetInfo()         Promise → { placed: 홈 화면에 놓인 위젯 수 } 또는 null
  // 플러그인이 없는 곳(옛 앱)에는 두 함수가 없고 아무것도 넘기지 않는다.
  if (plugins.TTWWidget) {
    var sentWidgets = null, screenSends = false, widgetTools = null, travelCache = {};
    var sendWidgets = function (data) {
      var json;
      try { json = JSON.stringify(data); } catch (e) { return Promise.resolve(false); }
      if (typeof json !== "string") return Promise.resolve(false);
      if (json === sentWidgets) return Promise.resolve(true);
      return pluginCall("TTWWidget", "update", { data: json }).then(function () {
        sentWidgets = json;
        return true;
      }, function () { return false; });
    };
    app.updateWidgets = function (data) {
      screenSends = true;
      return sendWidgets(data);
    };
    app.widgetInfo = function () {
      return pluginCall("TTWWidget", "info", {}).then(function (r) { return r && typeof r.placed === "number" ? { placed: r.placed } : null; }, function () { return null; });
    };
    // 기기에 둔 값('ttw.' 를 뗀 열쇠)
    var storeKeys = function () {
      var out = [];
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (k && k.indexOf("ttw.") === 0) out.push(k.slice(4));
        }
      } catch (e) { /* 못 읽으면 없는 것으로 */ }
      return out;
    };
    var storeGet = function (k) {
      try {
        var v = localStorage.getItem("ttw." + k);
        return v === null ? undefined : JSON.parse(v);
      } catch (e) {
        return undefined;
      }
    };
    // 모듈 둘과 자료 둘은 한 번만 부른다(실패하면 다음에 다시). 캠퍼스 자료는 앱에 넣은 것을, 학사 일정은 웹의 새것을 쓴다(못 받으면 받아 둔 것이나
    // 앱에 넣은 것. 전에는 앱에 넣은 것만 읽어서 새 학기 날짜가 앱을 업데이트해야 들어왔다. update208)
    var loadWidgetTools = function () {
      if (!widgetTools) {
        widgetTools = Promise.all([
          import("./timetables.js"),
          import("./engine.js"),
          nativeFetch("data/campus.json").then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
          window.fetch("data/calendar.json").then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
        ]);
        widgetTools.catch(function () { widgetTools = null; });
      }
      return widgetTools;
    };
    var refreshWidgets = function () {
      if (screenSends) return Promise.resolve(false);
      return loadWidgetTools().then(function (m) {
        if (screenSends) return false;
        var data = m[0].widgetDataFromStore({
          get: storeGet, keys: storeKeys(), campus: m[2], calendar: m[3],
          travel: function (campus, mode) { return travelCache[mode] || (travelCache[mode] = m[1].TravelMatrix.fromCampus(campus, mode)); },
        });
        return sendWidgets(data);
      }).catch(function () { return false; });
    };
    app.refreshWidgets = refreshWidgets; // 시험·개발용(화면은 부르지 않아도 된다)
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") refreshWidgets();
    });
    window.addEventListener("pagehide", function () { refreshWidgets(); });
    setTimeout(refreshWidgets, 2500); // 켤 때: 화면이 뜬 뒤(앱을 새로 깔았거나 업데이트한 뒤 첫 자료)

    // 동선 지도 위젯의 그림(아이폰, update207). 아이폰의 위젯은 메모리를 30MB 남짓만 쓸 수 있어 바탕 지도를 스스로 그리지 못한다. 그래서 앱이 켜져 있는 동안
    // 플러그인에 어떤 그림이 필요한지 묻고(maps: 요일마다 같은 길은 한 번, 놓인 위젯과 오늘 것 먼저) 하나씩 그려 넘긴다(putMap). 다 넘기면 mapsDone.
    // 앱을 내리면 아이폰이 화면 쪽 코드를 곧 멈추므로, 켜져 있는 동안 20초마다 시간표가 바뀌었는지 보고 바뀐 만큼 그려 둔다. 내릴 때도 한 번 하는데
    // (플러그인이 8초쯤 앱을 깨워 둔다) 못 마친 그림은 다음에 열 때 그린다.
    if (platform === "ios") {
      var MAP_FILES = ["js/widget-map.js", "data/basemap.json", "data/campus.json", "data/routes.json"];
      var mapWork = null;
      var textOf = function (url) { // 앱에 넣은 파일로 그린다. 묶음에 없는 지도 자료는 웹에서 받은 것으로(받을 때까지 기다린다)
        return (!MAP_INSIDE && MAP_DATA.test(url) ? window.fetch(url) : nativeFetch(url)).then(function (r) {
          if (!r.ok) throw new Error(url);
          return r.text();
        });
      };
      // 사이트의 지도가 바뀌면 위젯 그림도 다시 그린다: 받은 지도 자료의 짧은 표시(FNV-1a)를 같이 넘기면 플러그인이 다른 지도로 그린 그림을 지운다.
      // 지도가 앱에 들어 있으면 빈 글이다(앱 판이 바뀔 때 다시 그린다)
      var mapMark = null;
      var markMaps = function () {
        if (MAP_INSIDE) return Promise.resolve("");
        if (!mapMark) {
          mapMark = Promise.all([textOf(MAP_FILES[1]), textOf(MAP_FILES[3])]).then(function (texts) {
            var all = texts.join(""), h = 0x811c9dc5;
            for (var i = 0; i < all.length; i++) h = Math.imul(h ^ all.charCodeAt(i), 0x01000193);
            return (h >>> 0).toString(16);
          });
          mapMark.catch(function () { mapMark = null; });
        }
        return mapMark;
      };
      // 그리는 쪽: 화면이 버벅이지 않게 작업자로 돌린다. 앱의 주소(capacitor://)에서 작업자 파일을 바로 열 수 있는지 확실하지 않아 글을 읽어 blob 으로 연다.
      // 작업자가 안 되면(null) 그때부터 화면 쪽에서 그린다
      var mapPainter = function (files) {
        var data = { basemap: files[1], campus: files[2], routes: files[3] }, worker = null, waiting = null, here = null;
        var answer = function (png) {
          var f = waiting;
          waiting = null;
          if (f) f(png);
        };
        try {
          worker = new Worker(URL.createObjectURL(new Blob([files[0]], { type: "text/javascript" })));
          worker.onmessage = function (e) { answer(e.data && typeof e.data.png === "string" ? e.data.png : null); };
          worker.onerror = function () { answer(null); };
          worker.postMessage({ data: data });
        } catch (e) {
          worker = null;
        }
        var drawHere = function (job) {
          if (!here) here = import("./widget-map.js").then(function () { return { kit: window.TTWWidgetMap, map: window.TTWWidgetMap.parse(data) }; });
          return here.then(function (h) { return h.kit.render(h.map, job); }).catch(function () { return null; });
        };
        return {
          draw: function (job) {
            if (!worker) return drawHere(job);
            return new Promise(function (resolve) {
              waiting = resolve;
              worker.postMessage(job);
            }).then(function (png) {
              if (png !== null) return png;
              worker.terminate();
              worker = null;
              return drawHere(job);
            });
          },
          stop: function () { if (worker) worker.terminate(); },
        };
      };
      var drawMaps = function () {
        if (mapWork) return mapWork;
        var painter = null;
        mapWork = markMaps().then(function (mark) {
          return pluginCall("TTWWidget", "maps", { map: mark });
        }).then(function (r) {
          var need = (r && r.need) || [];
          if (!need.length) return 0;
          return Promise.all(MAP_FILES.map(textOf)).then(function (files) {
            painter = mapPainter(files);
            return need.reduce(function (before, job) { // 한 번에 하나씩
              return before.then(function (n) {
                return painter.draw(job).then(function (png) {
                  if (png === null) return n;
                  return pluginCall("TTWWidget", "putMap", { id: job.id, data: png }).then(function () { return n + 1; }, function () { return n; });
                });
              });
            }, Promise.resolve(0));
          }).then(function (n) {
            return pluginCall("TTWWidget", "mapsDone", {}).then(function () { return n; });
          });
        }).catch(function () { return -1; }).then(function (n) {
          if (painter) painter.stop();
          mapWork = null;
          return n;
        });
        return mapWork;
      };
      app.drawWidgetMaps = drawMaps; // 시험·개발용. Promise → 새로 넘긴 그림 수(못 하면 -1)
      var refreshAll = function () { return refreshWidgets().then(drawMaps); };
      setTimeout(refreshAll, 4000); // 처음 자료를 넘긴 뒤(2.5초) 이어서
      setInterval(function () { if (document.visibilityState !== "hidden") refreshAll(); }, 20000);
      document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "hidden") refreshAll();
        else setTimeout(refreshAll, 1500); // 다음 날 다시 열었을 때
      });
    }
  }

  // ------------------------------------------------------------ 폰 알림 (TTWNotify, update109)

  // 수업 알림(대표 시간표 수업의 출발 시각 몇 분 전)·편람 알림(새 학기 수강편람, 담은 과목의 시간·강의실 바뀜). 서버 없이 앱이 기기 안에서 알린다:
  // 수업 알림은 위 '홈 화면 위젯'이 넘기는 위젯 자료(대표 시간표, 걷는 분)로 앱이 셈하고, 편람 알림은 앱이 하루 두 번 data/notify.json 을 받아 본다.
  // 아이폰은 앞으로의 수업 알림을 미리 예약해 두고, 편람은 시스템이 앱을 깨워 줄 때와 앱을 열 때 본다(docs/app.md '폰 알림 (iOS)', update207).
  // 켜고 끈 값은 앱 안(기기)에 있고 화면은 state 로 읽어 그린다(디자인 '폰 알림' 01, docs/app.md '폰 알림'). 처리방침 11/27 판이 시행된 뒤에 보이게 한다.
  //   TTW_APP.notify.state()     Promise → { permission: "granted"|"denied"|"prompt", classOn, lead, bookOn, channels: { class, book }, exact?, sleep? } 또는 null.
  //                              exact(안드로이드 12 이상, update212)는 폰 설정의 '알람 및 리마인더'가 켜졌나: true 면 수업 알림이 제때 오고, false 면 몇 분 어긋나고
  //                              앱을 며칠 안 열면 빠질 수 있다. 그런 설정이 없는 폰(안드로이드 11 이하, 아이폰)과 앞 판에는 이 값이 없다.
  //                              sleep(update255)은 '절전 예외 앱' 목록을 열 수 있는 갤럭시에서만 true 고 그 밖에는 없다. 앱이 그 목록에 들어 있는지는 알 수 없다
  //   TTW_APP.notify.request()   Promise → state. 아직 묻지 않았으면 폰이 묻는다(안드로이드는 13 이상에서만. 부르는 때는 화면이 정한다: 과목이 든 시간표가 처음 보일 때 한 번,
  //                              그 뒤에는 권한이 없는 채로 알림 화면의 스위치를 켤 때)
  //   TTW_APP.notify.settings(kind)  Promise. 폰의 이 앱 알림 설정을 연다('폰 알림 권한 꺼짐 ↗'). kind 는 "class"(수업 알림)나 "book"(편람 알림): 폰에서 그 종류만
  //                              꺼 뒀으면 그 종류의 화면을 바로 연다(update208, 안드로이드. 안 주거나 앞 판이면 늘 앱 알림 설정).
  //                              "exact" 면 폰 설정의 '알람 및 리마인더'를 연다(update212. state 의 exact 가 있을 때만 쓴다). 켜고 돌아오면 앱이 알람을 다시 건다.
  //                              "sleep" 이면 갤럭시의 '절전 예외 앱' 목록을 연다(update255. state 의 sleep 이 true 일 때만 쓴다)
  //   TTW_APP.notify.set({ classOn, lead, bookOn })  Promise → state. 준 값만 바꾼다. lead 는 0·5·10·15·30(출발할 때·출발 n분 전, 처음 10)
  //   TTW_APP.notify.LEADS       [0, 5, 10, 15, 30]
  // 공휴일과 종강 뒤에 울리지 않게 하는 날짜(개강·종강·수업 없는 날)는 위젯 자료에 들어 있다.
  // 이용 제한을 앱이 꺼져 있을 때도 알리는 것(update219)은 web/js/account.js 가 부른다(화면은 직접 부르지 않는다):
  //   TTW_APP.limit.watch(login)  로그인한 계정 { uid, token, key, project } 을 맡긴다. 앱이 하루에 한 번 본인의 제한 문서를 읽는다. null 이면 맡긴 것을 지운다
  //   TTW_APP.limit.seen(at)      앱에서 본 제한(걸린 때, ms). 그 제한은 폰 알림으로 알리지 않는다
  //   TTW_APP.limit.told()        Promise → 폰 알림으로 마지막에 알린 때(ms). 없으면 0
  // 플러그인이 없는 곳(웹·옛 앱)에는 TTW_APP.notify 와 TTW_APP.limit 이 없다.
  if (plugins.TTWNotify) {
    var notifyCall = function (method, args) {
      return pluginCall("TTWNotify", method, args || {}).then(function (r) { return r || null; }, function () { return null; });
    };
    app.notify = {
      LEADS: [0, 5, 10, 15, 30],
      state: function () { return notifyCall("state"); },
      request: function () { return notifyCall("request"); },
      settings: function (kind) {
        return pluginCall("TTWNotify", "settings", ["class", "book", "exact", "sleep"].indexOf(kind) >= 0 ? { kind: kind } : {}).then(function () { return true; }, function () { return false; });
      },
      set: function (v) {
        var args = {};
        if (v && typeof v.classOn === "boolean") args.classOn = v.classOn;
        if (v && typeof v.bookOn === "boolean") args.bookOn = v.bookOn;
        if (v && typeof v.lead === "number") args.lead = v.lead;
        return notifyCall("update", args);
      },
    };
    app.limit = {
      watch: function (v) { return notifyCall("limitWatch", v ? { uid: v.uid, token: v.token, key: v.key, project: v.project } : {}); },
      seen: function (at) { return notifyCall("limitSeen", { at: at }); },
      told: function () { return notifyCall("limitTold").then(function (r) { return (r && r.at) || 0; }); },
    };
  }

  // ------------------------------------------------------------ 로그인 (TTWAuth, update111·209)

  // 웹뷰는 구글 로그인 창을 띄울 수 없어서(구글이 막는다) 폰의 구글 계정 고르기(안드로이드)나 시스템의 로그인 창(아이폰)으로 id 토큰을 받는다.
  // web/js/account.js 의 signIn 이 부르고 그 토큰으로 Firebase 에 들어간다(화면은 직접 부르지 않는다. docs/account.md '앱 안 로그인').
  //   TTW_APP.googleSignIn({ clientId })  Promise → { idToken, email, name } · 닫으면 null. 아이폰은 email·name 이 빈 글이다
  //                                       실패는 Error(code: NO_CONFIG 클라이언트 ID 없음 · NO_ACCOUNT 폰에 구글 계정이 없거나 이 앱 서명이 Firebase 에 없음 · OFFLINE · FAILED)
  //   TTW_APP.googleSignOut()             Promise → true. 다음 로그인 때 계정을 다시 고르게
  //   TTW_APP.appleSignIn()               아이폰만. Promise → { idToken, nonce, code } · 닫으면 null · 실패는 Error(code: FAILED)
  //   TTW_APP.appleCut(애플의 사용자 번호)  아이폰만. Promise → 아이폰 설정에서 이 앱과의 연결을 끊었나(true). 모르면 false
  // 플러그인이 없는 곳(웹·옛 앱)에는 다 없다(account.js 는 APP_LOGIN 으로 알린다).
  if (plugins.TTWAuth) {
    app.googleSignIn = function (o) {
      return pluginCall("TTWAuth", "signIn", { clientId: (o && o.clientId) || "" }).then(function (r) {
        if (!r || r.cancelled || !r.idToken) return null;
        return { idToken: r.idToken, email: r.email || "", name: r.name || "" };
      }, function (e) {
        var err = new Error((e && e.message) || "google sign-in failed");
        err.code = e && ["NO_CONFIG", "NO_ACCOUNT", "OFFLINE"].indexOf(e.code) >= 0 ? e.code : "FAILED";
        throw err;
      });
    };
    if (platform === "ios") {
      app.appleSignIn = function () {
        return pluginCall("TTWAuth", "signInApple", {}).then(function (r) {
          if (!r || r.cancelled || !r.idToken) return null;
          return { idToken: r.idToken, nonce: r.nonce || "", code: r.code || "" };
        }, function (e) {
          var err = new Error((e && e.message) || "apple sign-in failed");
          err.code = "FAILED";
          throw err;
        });
      };
      app.appleCut = function (user) {
        return pluginCall("TTWAuth", "appleState", { user: String(user || "") }).then(function (r) { return !!(r && r.cut); }, function () { return false; });
      };
    }
    app.googleSignOut = function () {
      return pluginCall("TTWAuth", "signOut", {}).then(function () { return true; }, function () { return true; });
    };
  }

  // ------------------------------------------------------------ 나이대 (아이폰, TTWAge, update285)

  // 미국 몇 개 주의 법 때문에 나이대를 물어야 하는 사람이 있다. 누구인지는 애플이 답하고, 한국에서 쓰는 사람에게는 아무것도 뜨지 않는다(AgePlugin.swift).
  // 받은 나이대는 앱이 버리고 여기에는 로그인할 수 없는 나이인지만 온다. 그것도 적어 두지 않는다(법무 12/28, 꼭)
  //   TTW_APP.tooYoung()  Promise → true(로그인을 열지 않는다. web/js/account.js 의 signIn 이 묻는다) | false. 거절하지 않는다.
  //                       묻지 않아도 되는 사람, 나이대를 알려 주지 않은 사람, 못 물은 때는 false
  if (platform === "ios" && plugins.TTWAge) (function () {
    var ASKED = "ttw-age"; // 처음 켰을 때 물었다는 표시. 'ttw.' 로 시작하지 않아 화면의 기록에 들지 않는다
    var answer = function (method, key) {
      return pluginCall("TTWAge", method, {}).then(function (r) { return !!(r && r[key] === true); }, function () { return false; });
    };
    var due = function () { // 애플이 답하지 않아도 로그인을 막지 않는다
      return Promise.race([answer("due", "due"), new Promise(function (resolve) { setTimeout(function () { resolve(false); }, WAIT_MS); })]);
    };
    app.tooYoung = function () { return due().then(function (yes) { return yes && answer("ask", "young"); }); };
    // 앱을 받아 처음 켰을 때도 한 번 묻는다(로그인하지 않는 사람도 묻게 되어 있다). 답은 쓰지 않는다
    window.addEventListener("load", function () {
      try { if (localStorage.getItem(ASKED)) return; } catch (e) { return; }
      due().then(function (yes) {
        if (yes) answer("ask", "young").then(function () { localStorage.setItem(ASKED, "1"); });
      });
    });
  })();

  // ------------------------------------------------------------ 앱 안 업데이트 (안드로이드, TTWUpdate, update118)

  // Play 스토어에 새 판이 있고 물어도 되면(같은 판은 하루 한 번, '나중에' 뒤 3일 쉼) 상태의 ask 가 true 가 되고, 화면이 우리 모양의 묻는 팝업을 띄운다
  // (update154, 프론트엔드 ui164. 앱이 스스로 Play 의 업데이트 창을 띄우지 않는다). 팝업의 [업데이트]는 Play 스토어의 이 앱 페이지를 연다(UpdatePlugin.java).
  //   TTW_APP.appUpdate.state()     Promise → { status, versionCode, staleDays, progress, ask } · 플러그인이 답하지 않으면 null
  //                                 status: none · available(새 판 있음, 아직 안 받음) · pending · downloading · downloaded · installing · failed
  //                                 versionCode: Play 의 새 판(없으면 0) · staleDays: 새 판이 나온 지 며칠(모르면 -1) · progress: 받은 몫 0~1(모르면 -1)
  //                                 ask: 지금 묻는 팝업을 띄워도 된다(새 판이 있고 받는 중이 아니며 묻는 규칙을 통과했다)
  //   TTW_APP.appUpdate.last        마지막으로 받은 상태(아직 없으면 null)
  //   TTW_APP.appUpdate.shown()     Promise → 상태. 팝업을 띄웠을 때(그 판은 하루 뒤에 다시 묻는다) · later() 는 [닫기]·뒤로 가기(3일 쉰다)
  //   TTW_APP.appUpdate.openStore() Promise → "store"(Play 스토어 앱) | "web"(Play 웹 페이지) | null(못 열었다). 팝업의 [업데이트]
  //   TTW_APP.appUpdate.start()     Promise → 상태 + { result: accepted | declined | failed | none }. 지금 Play 의 창을 띄운다(물음 규칙을 타지 않는다)
  //   TTW_APP.appUpdate.complete()  Promise → true · 받은 것이 없으면 false. 받은 업데이트를 지금 깐다(Play 가 화면을 덮고 깐 뒤 앱을 다시 연다)
  //   'ttw:app-update'              상태가 바뀔 때마다 window 에 보내는 CustomEvent, detail = 상태.
  //                                 detail.status === "downloaded" 이면 '업데이트를 받았어요 · 다시 시작' 같은 알림에서 complete() 를 부른다
  // Play 스토어에서 받지 않은 앱(디버그·직접 깐 APK)은 늘 none 이다. 플러그인이 없는 곳(웹·iOS·옛 앱)에는 TTW_APP.appUpdate 가 없다.
  if (plugins.TTWUpdate) {
    var updateSent = "";
    var updateSeen = function (s) {
      if (!s || typeof s.status !== "string") return null;
      var v = {
        status: s.status,
        versionCode: Number(s.versionCode) || 0,
        staleDays: typeof s.staleDays === "number" ? s.staleDays : -1,
        progress: typeof s.progress === "number" ? s.progress : -1,
        ask: s.ask === true,
      };
      var json = JSON.stringify(v);
      app.appUpdate.last = v;
      if (json !== updateSent) {
        updateSent = json;
        try {
          window.dispatchEvent(new CustomEvent("ttw:app-update", { detail: { status: v.status, versionCode: v.versionCode, staleDays: v.staleDays, progress: v.progress, ask: v.ask } }));
        } catch (e) {
          // 옛 웹뷰: 이벤트 없이 last·state() 로만
        }
      }
      return { status: v.status, versionCode: v.versionCode, staleDays: v.staleDays, progress: v.progress, ask: v.ask };
    };
    app.appUpdate = {
      last: null,
      state: function () { return pluginCall("TTWUpdate", "state", {}).then(updateSeen, function () { return null; }); },
      shown: function () { return pluginCall("TTWUpdate", "shown", {}).then(updateSeen, function () { return null; }); },
      later: function () { return pluginCall("TTWUpdate", "later", {}).then(updateSeen, function () { return null; }); },
      openStore: function () {
        return pluginCall("TTWUpdate", "openStore", {}).then(function (r) {
          return r && (r.opened === "store" || r.opened === "web") ? r.opened : null;
        }, function () { return null; });
      },
      start: function () {
        return pluginCall("TTWUpdate", "start", {}).then(function (r) {
          var v = updateSeen(r) || {};
          v.result = r && typeof r.result === "string" ? r.result : "none";
          return v;
        }, function () { return { result: "failed" }; });
      },
      complete: function () { return pluginCall("TTWUpdate", "complete", {}).then(function () { return true; }, function () { return false; }); },
    };
    try {
      var updateListening = plugins.TTWUpdate.addListener("state", updateSeen);
      if (updateListening && typeof updateListening.catch === "function") updateListening.catch(function () {});
    } catch (e) {
      // 듣지 못해도 state() 로 읽는다
    }
  }

  window.TTW_APP = app;
})();
