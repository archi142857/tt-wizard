// 시뮬레이터 순회(scripts/ios_tour.py)의 화면 쪽 — 백엔드 update215. 시험하려고 지은 앱에만 넣는다(올리는 앱에 들어 있으면 scripts/ios_archive.sh 가 멈춘다).
// 맥의 스크립트가 일감 파일을 두면 읽어서 앱 화면 안에서 돌리고, 답을 console.log 로 내보낸다: Capacitor 가 앱의 표준 출력에 적고 simctl launch --console-pty 가 그것을 넘긴다.
//   일감  첫 줄은 "// 이름", 그 아래는 async 함수의 몸이다. T 의 손들을 쓰고, return 한 값이 답이다
//   답    TOUR <hello|got|done|fail|error> <이름> <몇째>/<모두> <JSON 조각>
// 화면이 부르는 오류(window 의 error, 처리하지 않은 거절)와 작업자(Worker)가 정말 도는지도 여기서 적는다.
(function () {
  "use strict";
  var JOB = "__JOB__"; // ios_tour.py put 이 일감 파일의 절대 경로로 바꾼다
  var PART = 3000; // Capacitor 는 기록 한 줄을 4068자에서 자른다
  var say = console.log.bind(console);
  var get = window.fetch.bind(window);

  function out(kind, name, value) {
    var text = JSON.stringify(value === undefined ? null : value);
    var n = Math.max(1, Math.ceil(text.length / PART));
    for (var i = 0; i < n; i++) say("TOUR " + kind + " " + name + " " + (i + 1) + "/" + n + " " + text.slice(i * PART, (i + 1) * PART));
  }

  // ------------------------------------------------------------ 오류와 작업자
  function bad(kind, text) { out("error", kind, String(text).slice(0, 600)); }
  window.addEventListener("error", function (e) {
    var from = e.target && e.target !== window ? e.target.src || e.target.href || e.target.tagName : e.filename + ":" + e.lineno;
    bad("error", (e.message || "못 받음") + " " + from);
  }, true);
  window.addEventListener("unhandledrejection", function (e) {
    var r = e.reason;
    bad("rejection", (r && (r.stack || r.message)) || r);
  });
  var workers = [];
  if (window.Worker) {
    var Real = window.Worker;
    var Seen = function (url, opts) {
      var row = { url: String(url).slice(0, 80), got: 0, error: "" };
      workers.push(row);
      var w;
      try {
        w = opts === undefined ? new Real(url) : new Real(url, opts);
      } catch (e) {
        row.error = String(e);
        throw e;
      }
      w.addEventListener("message", function () { row.got += 1; });
      w.addEventListener("error", function (e) { row.error = e.message || "error"; });
      return w;
    };
    Seen.prototype = Real.prototype;
    window.Worker = Seen;
  }

  // ------------------------------------------------------------ 일감이 쓰는 손
  function seen(e) { return e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden"; }
  function front() { // 맨 위에 뜬 시트나 팝업, 없으면 화면
    var all = document.querySelectorAll("dialog[open]");
    return all[all.length - 1] || document;
  }
  function label(e) { return ((e.getAttribute("aria-label") || "") + " " + (e.innerText || "")).replace(/\s+/g, " ").trim(); }
  function find(sel, text) {
    return Array.prototype.filter.call(front().querySelectorAll(sel), function (e) { return seen(e) && (!text || label(e).indexOf(text) >= 0); })[0] || null;
  }
  var slow = window.tourSlow || 1; // 인텔 맥이면 2(scripts/ios_tour.py put): 쉬는 시간과 기다리는 한도
  function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms * slow); }); }
  var T = {
    sleep: sleep, find: find, label: label, front: front, workers: workers,
    /** 지금 보이는 것의 이름: 맨 위 시트의 id, 없으면 화면의 id */
    name: function () {
      var top = front();
      if (top !== document) return top.id || top.className;
      var pane = document.querySelector("#mine-add");
      if (pane && seen(pane)) return "mine-add";
      var view = Array.prototype.filter.call(document.querySelectorAll("[id^=view-]"), seen)[0];
      return view ? view.id : "";
    },
    until: async function (test, ms, what) {
      var end = Date.now() + (ms || 8000) * slow;
      for (;;) {
        var v = await test();
        if (v) return v;
        if (Date.now() > end) throw new Error("기다려도 안 됨: " + (what || String(test).slice(0, 120)));
        await sleep(100);
      }
    },
    click: async function (sel, text, wait) {
      var e = find(sel, text);
      if (!e) return false;
      e.scrollIntoView({ block: "center" });
      e.click();
      await sleep(wait === undefined ? 450 : wait);
      return true;
    },
    fill: async function (sel, text, wait) {
      var e = find(sel);
      if (!e) return false;
      e.value = text;
      e.dispatchEvent(new Event("input", { bubbles: true }));
      await sleep(wait === undefined ? 900 : wait);
      return true;
    },
    pick: async function (sel, text, wait) { // 고르기 상자에서 글이 든 것을 고른다
      var e = find(sel);
      var o = e && Array.prototype.filter.call(e.options, function (x) { return x.text.indexOf(text) >= 0; })[0];
      if (!o) return false;
      e.value = o.value;
      e.dispatchEvent(new Event("change", { bubbles: true }));
      await sleep(wait === undefined ? 400 : wait);
      return true;
    },
    close: async function () { // 떠 있는 시트를 다 닫는다
      for (var i = 0; i < 6; i++) {
        var top = front();
        if (top === document) return true;
        var b = Array.prototype.filter.call(top.querySelectorAll("[data-close], [data-back]"), seen)[0];
        if (b) b.click(); else if (top.close) top.close();
        await sleep(400);
      }
      return front() === document;
    },
    tab: async function (name) {
      await T.close();
      var pick = function () { return Array.prototype.filter.call(document.querySelectorAll("[data-tab='" + name + "']"), seen)[0]; };
      for (var i = 0; i < 4 && !pick(); i++) { // 큰 지도처럼 탭이 없는 화면에서는 뒤로
        var back = Array.prototype.filter.call(document.querySelectorAll("[data-back]"), seen)[0];
        if (!back) break;
        back.click();
        await sleep(500);
      }
      for (var k = 0; k < 2 && pick(); k++) { pick().click(); await sleep(400); } // 두 번: 그 탭의 첫 화면으로
      return T.name();
    },
    box: function (sel, text) { // 손가락으로 누를 자리(화면의 점)
      var e = find(sel, text);
      if (!e) return null;
      e.scrollIntoView({ block: "center" });
      var r = e.getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), text: label(e).slice(0, 60) };
    },
    /** 그리는 프레임: run 을 부르고 ms 동안 [프레임 수, 가장 길게 멈춘 시간(ms)] */
    frames: function (ms, run) {
      return new Promise(function (resolve) {
        var start = performance.now(), last = start, longest = 0, count = 0;
        requestAnimationFrame(function tick() {
          var now = performance.now();
          count++;
          longest = Math.max(longest, now - last);
          last = now;
          if (now - start < ms) requestAnimationFrame(tick); else resolve([count, Math.round(longest)]);
        });
        if (run) run();
      });
    },
    /** 지도 바탕의 타일: [모두, 무엇이든 그려진 것] */
    tiles: function (sel) {
      var all = document.querySelectorAll(sel + " canvas.leaflet-tile"), drawn = 0;
      Array.prototype.forEach.call(all, function (c) {
        if (!c.width) return;
        var d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
        for (var i = 4; i < d.length; i += 404) if (d[i] !== d[0] || d[i + 1] !== d[1] || d[i + 2] !== d[2]) { drawn++; return; }
      });
      return [all.length, drawn];
    },
    /** 노치와 홈 막대의 여백(env) */
    inset: function () {
      var d = document.createElement("div");
      d.style.cssText = "position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)";
      document.body.appendChild(d);
      var s = getComputedStyle(d), n = ["Top", "Right", "Bottom", "Left"].map(function (k) { return parseFloat(s["padding" + k]) || 0; });
      d.remove();
      return n;
    },
    /** 화면의 크기와 눈에 띄는 흠: 옆으로 넘침, 상태 막대나 홈 막대에 걸린 단추, 말줄임으로 잘린 글 */
    look: function () {
      var de = document.documentElement, inset = T.inset(), vv = window.visualViewport, top = front();
      var out = { name: T.name(), size: [innerWidth, innerHeight], view: vv ? [Math.round(vv.width), Math.round(vv.height), Math.round(vv.offsetTop)] : null, inset: inset, theme: de.dataset.theme || "", flaws: [] };
      if (de.scrollWidth > innerWidth + 1) out.flaws.push("옆으로 넘침 " + de.scrollWidth + " > " + innerWidth);
      Array.prototype.forEach.call(top.querySelectorAll("button, a[href], input, select, [role=button]"), function (e) {
        if (!seen(e)) return;
        var r = e.getBoundingClientRect();
        if (r.width < 2 || r.bottom <= 0 || r.top >= innerHeight) return;
        var p = e, fixed = false;
        for (; p && p !== document.body; p = p.parentElement) { if (/fixed|sticky/.test(getComputedStyle(p).position) || p.tagName === "DIALOG") { fixed = true; break; } }
        if (!fixed) return; // 같이 스크롤되는 것은 지나가는 자리다
        if (r.top < inset[0] - 1 && r.height < innerHeight / 2) out.flaws.push("상태 막대에 걸림: " + label(e).slice(0, 30) + " " + Math.round(r.top));
        if (r.bottom > innerHeight - inset[2] + 12 && r.height < 80 && !e.closest(".tabbar")) out.flaws.push("홈 막대에 걸림: " + label(e).slice(0, 30) + " " + Math.round(innerHeight - r.bottom));
      });
      Array.prototype.forEach.call(top.querySelectorAll("*"), function (e) {
        if (out.flaws.length > 24 || !e.childNodes.length || e.scrollWidth <= e.clientWidth + 1 || !seen(e)) return;
        if (getComputedStyle(e).textOverflow === "ellipsis" && e.getBoundingClientRect().top < innerHeight) out.flaws.push("글이 잘림: " + label(e).slice(0, 40));
      });
      out.flaws = out.flaws.slice(0, 24);
      return out;
    },
  };

  // ------------------------------------------------------------ 일감을 기다린다
  var Job = Object.getPrototypeOf(async function () {}).constructor;
  var KEY = "tour.last"; // 화면을 새로 읽어도 같은 일을 또 하지 않는다
  async function turn() {
    var text = "";
    try {
      var r = await get("/_capacitor_file_" + JOB + "?" + Date.now(), { cache: "no-store" });
      if (r.ok) text = await r.text();
    } catch (e) { /* 일감이 없다 */ }
    var m = /^\/\/ (\S+)\n/.exec(text);
    if (m && m[1] !== sessionStorage.getItem(KEY)) {
      sessionStorage.setItem(KEY, m[1]);
      out("got", m[1]);
      try {
        out("done", m[1], await new Job("T", text)(T));
      } catch (e) {
        out("fail", m[1], String((e && e.message) || e));
      }
    }
    setTimeout(turn, 200);
  }
  window.TOUR = T;
  out("hello", "page", { url: location.href, agent: navigator.userAgent });
  turn();
})();
