// 아이폰 '동선 지도' 위젯의 그림 — 백엔드(update207).
//
// 아이폰의 위젯은 메모리를 30MB 남짓만 쓸 수 있는 따로 도는 프로그램이라 바탕 지도를 스스로 풀어 그리지 않는다. 앱이 켜져 있는 동안 이 파일이 그려서
// 앱과 위젯이 같이 보는 폴더에 둔다(app/src/native.js → TTWWidget.putMap). 안드로이드는 위젯이 스스로 그린다.
// 안드로이드의 RouteMap.java(그날 지도의 짜임)와 DayMapBitmap.java(그리는 차례, 굵기, 색)를 그대로 옮긴 것이다. 한쪽을 고치면 다른 쪽도 고친다:
// 짜임의 숫자와 색은 tests/test_ios_map.py 가 그 자바와 견준다. 다른 점은 둘뿐이다: 모서리를 둥글게 지우지 않고(위젯이 자른다), 색을 글로 적는다.
//
// build_app.py 가 js/widget-map.js 로 넣고, native.js 가 글을 읽어 작업자(Worker)로 돌린다(화면이 버벅이지 않게). 작업자를 못 쓰면 화면 쪽에서 render 를
// 바로 부른다. 작업자와 주고받는 것:
//   { data: { basemap, campus, routes } }      자료 셋의 글(data/*.json). 처음 한 번
//   { id, home, stops, w, h, scale, ink }      그릴 것: 출발·도착 자리, 그날 수업마다의 건물 id(강의실 미정이면 ""), 크기(pt)와 배율, 색 한 벌(light | dark | xmas)
//   → { id, png }                              PNG 의 base64. 지도에 놓을 자리가 하나도 없으면 "". 못 그렸으면 null
(function (root) {
  "use strict";

  // ------------------------------------------------------------ 자료(RouteMap.java)

  // 세계 좌표: 웹 메르카토르 0~1(북서가 0, 0)
  const worldX = (lon) => (lon + 180) / 360;
  const worldY = (lat) => (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2;
  const latOf = (y) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

  /** Google polyline(소수 prec 자리) → [x0, y0, x1, y1, …] 세계 좌표. 깨진 끝은 거기까지만 */
  function decode(s, prec) {
    const f = 10 ** prec, out = [];
    let i = 0, lat = 0, lon = 0;
    while (i < s.length) {
      const d = [0, 0];
      for (let k = 0; k < 2; k++) {
        let sh = 0, r = 0, b;
        do {
          if (i >= s.length) return out;
          b = s.charCodeAt(i++) - 63;
          r |= (b & 31) << sh;
          sh += 5;
        } while (b >= 32);
        d[k] = r & 1 ? ~(r >> 1) : r >> 1;
      }
      lat += d[0];
      lon += d[1];
      out.push(worldX(lon / f), worldY(lat / f));
    }
    return out;
  }

  /** 바탕의 도형 하나: 면(고리 여럿, 첫 고리가 바깥)이나 선(고리 하나). bb = [x0, y0, x1, y1] */
  function shape(rings, kind) {
    const bb = [1, 1, 0, 0];
    for (const r of rings) {
      for (let i = 0; i + 1 < r.length; i += 2) {
        bb[0] = Math.min(bb[0], r[i]);
        bb[1] = Math.min(bb[1], r[i + 1]);
        bb[2] = Math.max(bb[2], r[i]);
        bb[3] = Math.max(bb[3], r[i + 1]);
      }
    }
    return { rings, kind, bb };
  }

  const json = (text) => {
    try { return JSON.parse(text); } catch (e) { return null; }
  };

  /** 자료 셋의 글 → { areas, lines, where, paths }. 없거나 깨진 것은 그 부분만 빠진다(바탕이 없으면 길과 핀만) */
  function parse({ basemap, campus, routes } = {}) {
    const m = { areas: {}, lines: {}, where: {}, paths: {} };
    const base = json(basemap) || {}, places = (json(campus) || {}).buildings || {};
    try {
      for (const [k, list] of Object.entries(base.area || {})) m.areas[k] = list.map(([prec, ...rings]) => shape(rings.map((r) => decode(r, prec)), ""));
      for (const [k, list] of Object.entries(base.line || {})) m.lines[k] = list.map(([kind, s]) => shape([decode(s, 5)], kind));
    } catch (e) {
      m.areas = {};
      m.lines = {};
    }
    for (const [id, v] of Object.entries(places)) {
      if (Array.isArray(v) && typeof v[1] === "number" && typeof v[2] === "number") m.where[id] = [worldX(v[2]), worldY(v[1])];
    }
    m.paths = (json(routes) || {}).paths || {};
    return m;
  }

  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const placeOf = (m, b) => (b && has(m.where, b) ? m.where[b] : null);

  /** a → b 걷는 길. 자료에 없으면 두 건물을 곧게 잇고, 자리도 모르면 null */
  function pathOf(m, a, b) {
    if (has(m.paths, `${a}|${b}`)) return decode(m.paths[`${a}|${b}`], 5);
    if (has(m.paths, `${b}|${a}`)) {
      const back = decode(m.paths[`${b}|${a}`], 5), out = [];
      for (let i = back.length - 2; i >= 0; i -= 2) out.push(back[i], back[i + 1]);
      return out;
    }
    const p = placeOf(m, a), q = placeOf(m, b);
    return p && q ? [...p, ...q] : null;
  }

  // ------------------------------------------------------------ 그날 지도의 짜임

  /** 그날 걷는 구간: 출발 자리 → 강의실이 정해진 수업들 → 출발 자리. num 은 도착하는 수업의 그날 차례(1…), 돌아가는 길은 0 */
  function legsOf(stops, home) {
    const out = [];
    let at = home || "";
    stops.forEach((b, i) => {
      if (!b) return;
      if (at && at !== b) out.push({ from: at, to: b, num: i + 1 });
      at = b;
    });
    if (home && at && at !== home) out.push({ from: at, to: home, num: 0 });
    return out;
  }

  /** 수업 핀: 같은 건물의 수업은 한 핀에 번호를 모은다. 출발 자리와 같은 건물은 집 핀만 */
  function pinsOf(stops, home) {
    const out = [];
    stops.forEach((b, i) => {
      if (!b || b === home) return;
      let s = out.find((x) => x.b === b);
      if (!s) out.push(s = { b, nums: [] });
      s.nums.push(i + 1);
    });
    return out;
  }

  const MAX_ZOOM = 17, ONE_ZOOM = 16; // 그날 경로에 맞추되 17 까지, 핀이 하나뿐이면 16
  const RETURN_OFFSET = 7, STUB_MIN = 2, STUB_NEAR = 10;

  /** 범위 bb 를 w×h 그림에 맞춘다(가장자리 pad = [왼, 위, 오른, 아래]). → [scale, ox, oy]: 화소 = 세계 × scale − o */
  function fit(bb, w, h, pad, maxScale) {
    const bw = Math.max(bb[2] - bb[0], 1e-12), bh = Math.max(bb[3] - bb[1], 1e-12);
    const iw = Math.max(1, w - pad[0] - pad[2]), ih = Math.max(1, h - pad[1] - pad[3]);
    const scale = Math.min(maxScale, iw / bw, ih / bh);
    return [scale, ((bb[0] + bb[2]) / 2) * scale - (pad[0] + iw / 2), ((bb[1] + bb[3]) / 2) * scale - (pad[1] + ih / 2)];
  }

  /** a → b 의 오른쪽 단위 법선(y 가 아래로) */
  function normal(ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy);
    return [-dy / d, dx / d];
  }

  /** 선을 진행 방향 오른쪽으로 d 만큼 평행하게 옮긴 점들. minGap 안으로 붙은 점은 하나로 친다 */
  function offset(pts, d, minGap) {
    const q = [];
    for (let i = 0; i + 1 < pts.length; i += 2) {
      const n = q.length;
      if (n && Math.hypot(pts[i] - q[n - 2], pts[i + 1] - q[n - 1]) <= minGap) continue;
      q.push(pts[i], pts[i + 1]);
    }
    if (q.length < 4) return pts.slice();
    const out = [];
    for (let i = 0; i < q.length; i += 2) {
      const n1 = i > 0 ? normal(q[i - 2], q[i - 1], q[i], q[i + 1]) : null;
      const n2 = i + 2 < q.length ? normal(q[i], q[i + 1], q[i + 2], q[i + 3]) : null;
      let ox, oy;
      if (n1 && n2) {
        const sx = n1[0] + n2[0], sy = n1[1] + n2[1], s = Math.hypot(sx, sy);
        if (s < 1) { // 거의 되돌아가는 꺾임: 다음 변 쪽으로
          ox = n2[0] * d;
          oy = n2[1] * d;
        } else {
          const k = (2 * d) / s;
          ox = (sx / s) * k;
          oy = (sy / s) * k;
        }
      } else {
        const k = n1 || n2;
        ox = k[0] * d;
        oy = k[1] * d;
      }
      out.push(q[i] + ox, q[i + 1] + oy);
    }
    return out;
  }

  /**
   * 그날 지도에 그릴 것과 자리. w×h 화소, dp = 화소 / pt. 그릴 것이 없으면 null
   *   legs   구간마다 { back: 돌아가는 길, ends: [from, to], px: 그리는 선(화소), stubs: 선 끝과 핀을 잇는 점선 [[x0, y0, x1, y1], …] }
   *   home   출발 자리(화소, 모르면 null), spots 핀 { x, y, label }, scale·ox·oy 세계 → 화소, metersPerPx 는 pt 하나가 몇 m
   */
  function plan(m, stops, home, w, h, dp) {
    const bb = [1, 1, 0, 0];
    const grow = (x, y) => {
      bb[0] = Math.min(bb[0], x);
      bb[1] = Math.min(bb[1], y);
      bb[2] = Math.max(bb[2], x);
      bb[3] = Math.max(bb[3], y);
    };
    const legs = [];
    for (const lg of legsOf(stops, home)) {
      const world = pathOf(m, lg.from, lg.to);
      if (!world || world.length < 4) continue;
      legs.push({ back: lg.num === 0, ends: [lg.from, lg.to], world, stubs: [] });
      for (let i = 0; i + 1 < world.length; i += 2) grow(world[i], world[i + 1]);
    }
    const pins = pinsOf(stops, home).filter((s) => placeOf(m, s.b)), at = placeOf(m, home);
    for (const s of pins) grow(...placeOf(m, s.b));
    if (at) grow(...at);
    if (bb[2] < bb[0]) return null;
    const one = 256 * dp; // 세계 1 = 256 × 2^배율 pt
    const single = !legs.length && pins.length + (at ? 1 : 0) <= 1;
    const [scale, ox, oy] = fit(bb, w, h, [18 * dp, 18 * dp, 18 * dp, 26 * dp], one * 2 ** (single ? ONE_ZOOM : MAX_ZOOM));
    const X = (x) => x * scale - ox, Y = (y) => y * scale - oy;
    const zoom = Math.log2(scale / one);
    const metersPerPx = (156543.034 * Math.cos((latOf((bb[1] + bb[3]) / 2) * Math.PI) / 180)) / 2 ** zoom;
    // 핀: 가운데끼리 24 보다 가까우면 앞 번호 자리에 묶는다
    const r = 12 * dp, spots = [], pinAt = {};
    for (const s of pins) {
      const [wx, wy] = placeOf(m, s.b), x = X(wx), y = Y(wy);
      let into = spots.find((g) => Math.hypot(g.x - x, g.y - y) < 2 * r);
      if (into) into.nums.push(...s.nums);
      else spots.push(into = { x, y, nums: s.nums.slice() });
      pinAt[s.b] = into;
    }
    for (const g of spots) g.label = g.nums.sort((a, b) => a - b).join(", ");
    const homeAt = at ? { x: X(at[0]), y: Y(at[1]) } : null;
    if (homeAt && !has(pinAt, home)) pinAt[home] = homeAt;
    // 그리는 선: 돌아가는 길은 오른쪽으로 비켜서 같은 길을 되짚어도 가려지지 않는다
    for (const lg of legs) {
      const px = lg.world.map((v, i) => (i % 2 ? Y(v) : X(v)));
      lg.px = lg.back ? offset(px, RETURN_OFFSET * dp, 0.5 * dp) : px;
      delete lg.world;
    }
    // 선 끝과 핀을 잇는 점선: 수업 가는 길 먼저. 한 핀에 닿는 선 끝이 가까우면 하나만
    const kept = [];
    for (const back of [false, true]) {
      for (const lg of legs) {
        if (lg.back !== back || lg.px.length < 2) continue;
        const L = lg.px;
        [[L[0], L[1]], [L[L.length - 2], L[L.length - 1]]].forEach(([ex, ey], side) => {
          const pin = pinAt[lg.ends[side]];
          if (!pin || Math.hypot(ex - pin.x, ey - pin.y) < STUB_MIN * dp) return;
          if (kept.some((k) => k.pin === pin && Math.hypot(k.x - ex, k.y - ey) <= STUB_NEAR * dp)) return;
          kept.push({ pin, x: ex, y: ey });
          lg.stubs.push([ex, ey, pin.x, pin.y]);
        });
      }
    }
    return { legs, home: homeAt, spots, scale, ox, oy, metersPerPx };
  }

  // ------------------------------------------------------------ 그리기(DayMapBitmap.java)

  const TOKENS = ["land", "campus", "campus-line", "green", "park", "grass", "pitch", "water", "walk-area", "road", "road-line",
    "road-secondary", "road-secondary-line", "road-primary", "road-primary-line", "road-trunk", "road-trunk-line", "ped", "ped-line",
    "building", "building-line", "route", "route-home", "card", "accent", "on-color", "home", "on-home"];
  const inkOf = (s) => Object.fromEntries(s.trim().split(/\s+/).map((v, i) => [TOKENS[i], `#${v}`]));
  const BASE = `F2EFE9 F5F6FF D7DCFA C9E2C2 D3EACB D7EDCF BFE4D2 AFC9F2 FBFBFE FFFFFF C3C0D0
    F2F1C4 C2C08A F9D9AF D2AE78 F7BBA8 D99683 E3E4F4 B3B6D2 D3C8BE AE9F91`; // 크리스마스도 바탕은 라이트 그대로
  const INKS = {
    light: inkOf(`${BASE} 4F70FF 1D2A78 FFFFFF 415FEC FFFFFF 1D2A78 EEF0FF`),
    dark: inkOf(`17171B 1C1D25 2B2E40 1B261F 1E2A21 1F2B22 1B2D27 1C2B45 22222A 3B3C45 0D0D10
      5E5E3E 3B3B27 7A6142 4A3B28 7D4E43 4C2F28 35364A 121218 463F39 605750 758BE7 CED1D9 1E2026 4D6CE0 FFFFFF CED1D9 16171B`),
    xmas: inkOf(`${BASE} 148753 0B3A23 FFFFFF 0D6F44 FFFFFF 0B3A23 FFFFFF`),
  };
  // 캠퍼스 안 찻길 폭(m, OSM highway 값)
  const ROAD_M = { service: 4.5, residential: 6, living_street: 5, unclassified: 6, tertiary: 7, tertiary_link: 6 };
  const FONT = "-apple-system, BlinkMacSystemFont, system-ui, sans-serif";

  function drawBase(ctx, m, p, w, h, ink, dp) {
    const { scale, ox, oy, metersPerPx } = p, pad = 12 / scale;
    const x0 = ox / scale - pad, y0 = oy / scale - pad, x1 = (ox + w) / scale + pad, y1 = (oy + h) / scale + pad;
    const seen = (f) => f.bb[2] >= x0 && f.bb[0] <= x1 && f.bb[3] >= y0 && f.bb[1] <= y1;
    const trace = (pts, close) => {
      if (pts.length < 2) return;
      ctx.moveTo(pts[0] * scale - ox, pts[1] * scale - oy);
      for (let i = 2; i + 1 < pts.length; i += 2) ctx.lineTo(pts[i] * scale - ox, pts[i + 1] * scale - oy);
      if (close) ctx.closePath();
    };
    const fill = (k, color, line, width) => {
      for (const f of m.areas[k] || []) {
        if (!seen(f)) continue;
        ctx.beginPath();
        for (const r of f.rings) trace(r, true);
        ctx.fillStyle = ink[color];
        ctx.fill("evenodd");
        if (!line) continue;
        ctx.strokeStyle = ink[line];
        ctx.lineWidth = width * dp;
        ctx.stroke();
      }
    };
    const width = (meters, min, extra) => (Math.max(min, meters / metersPerPx) + extra) * dp;
    const roads = (k, color, min, extra) => {
      ctx.strokeStyle = ink[color];
      for (const f of m.lines[k] || []) {
        if (!seen(f)) continue;
        ctx.lineWidth = width(k === "road" && has(ROAD_M, f.kind) ? ROAD_M[f.kind] : 5, min, extra);
        ctx.beginPath();
        trace(f.rings[0], false);
        ctx.stroke();
      }
    };
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    fill("green", "green");
    fill("park", "park");
    fill("grass", "grass");
    fill("campus", "campus", "campus-line", 1.2);
    fill("pitch", "pitch");
    fill("water", "water");
    fill("walk", "walk-area");
    fill("road", "road", "road-line", 0.9);
    for (const t of ["secondary", "primary", "trunk"]) fill(`road_${t}`, `road-${t}`, `road-${t}-line`, 0.9);
    roads("road", "road-line", 2.6, 2);
    roads("pedestrian", "ped-line", 2.6, 2);
    roads("road", "road", 1.6, 0);
    roads("pedestrian", "ped", 1.6, 0);
    fill("building", "building", "building-line", 0.8);
  }

  /** 그날 지도를 그린다. 길의 층: 점선의 테두리 → 돌아가는 길(파선)과 그 점선 → 수업 가는 길과 그 점선 → 출발 자리 핀 → 수업 핀 */
  function draw(ctx, m, p, w, h, ink, dp) {
    ctx.setLineDash([]);
    ctx.fillStyle = ink.land;
    ctx.fillRect(0, 0, w, h);
    drawBase(ctx, m, p, w, h, ink, dp);
    const line = (pts) => {
      ctx.beginPath();
      ctx.moveTo(pts[0], pts[1]);
      for (let i = 2; i + 1 < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
      ctx.stroke();
    };
    const stubs = (lg, color, edge) => { // 그 선 색의 둥근 점(수업 가는 길 굵기 4 간격 7, 돌아가는 길 3 과 6)
      ctx.lineCap = "round";
      ctx.strokeStyle = color;
      ctx.lineWidth = ((lg.back ? 3 : 4) + edge) * dp;
      ctx.setLineDash([0.1 * dp, (lg.back ? 6 : 7) * dp]);
      for (const s of lg.stubs) line(s);
      ctx.setLineDash([]);
    };
    const going = p.legs.filter((lg) => !lg.back), back = p.legs.filter((lg) => lg.back);
    ctx.lineJoin = "round";
    for (const lg of p.legs) stubs(lg, ink.card, 2);
    for (const lg of back) {
      ctx.lineCap = "butt";
      ctx.setLineDash([8 * dp, 6 * dp]);
      for (const [color, width] of [[ink.card, 7], [ink["route-home"], 3]]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width * dp;
        line(lg.px);
      }
      ctx.setLineDash([]);
    }
    for (const lg of back) stubs(lg, ink["route-home"], 0);
    ctx.lineCap = "round";
    for (const [color, width] of [[ink.card, 8], [ink.route, 4]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width * dp;
      for (const lg of going) line(lg.px);
    }
    for (const lg of going) stubs(lg, ink.route, 0);

    const r = 12 * dp;
    const pin = (x, y, half, color) => { // 원이나 알약 + card 2 테두리
      ctx.beginPath();
      ctx.roundRect(x - half, y - r, 2 * half, 2 * r, r);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(x - half + dp, y - r + dp, 2 * (half - dp), 2 * (r - dp), r - dp);
      ctx.strokeStyle = ink.card;
      ctx.lineWidth = 2 * dp;
      ctx.stroke();
    };
    if (p.home) {
      pin(p.home.x, p.home.y, r, ink.home);
      const u = (12 * dp) / 24, left = p.home.x - 6 * dp, top = p.home.y - 6 * dp; // 집: 24 격자의 'M4 11l8-7 8 7v9H4z', 선 3
      ctx.beginPath();
      [[4, 11], [12, 4], [20, 11], [20, 20], [4, 20]].forEach(([x, y], i) => ctx[i ? "lineTo" : "moveTo"](left + x * u, top + y * u));
      ctx.closePath();
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.strokeStyle = ink["on-home"];
      ctx.lineWidth = 3 * u;
      ctx.stroke();
    }
    ctx.font = `bold ${12 * dp}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    const digit = ctx.measureText("0"), drop = (digit.actualBoundingBoxAscent - digit.actualBoundingBoxDescent) / 2;
    for (const s of p.spots) {
      pin(s.x, s.y, Math.max(r, ctx.measureText(s.label).width / 2 + 5 * dp), ink.accent); // 글이 길면('2, 3') 알약으로
      ctx.fillStyle = ink["on-color"];
      ctx.fillText(s.label, s.x, s.y + drop);
    }
  }

  /** 그림 하나 → PNG 의 base64. 지도에 놓을 자리가 하나도 없으면 "". 작업자에서는 OffscreenCanvas 에, 작업자를 못 쓰면 화면 쪽의 <canvas> 에 그린다 */
  async function render(m, job, canvasOf = canvas) {
    const dp = job.scale, w = Math.max(1, Math.round(job.w * dp)), h = Math.max(1, Math.round(job.h * dp));
    const p = plan(m, job.stops, job.home, w, h, dp);
    if (!p) return "";
    const c = canvasOf(w, h);
    draw(c.getContext("2d"), m, p, w, h, INKS[job.ink] || INKS.light, dp);
    const blob = await (c.convertToBlob ? c.convertToBlob({ type: "image/png" }) : new Promise((done) => c.toBlob(done, "image/png")));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }

  const canvas = (w, h) => (typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h)
    : Object.assign(document.createElement("canvas"), { width: w, height: h }));

  root.TTWWidgetMap = { parse, plan, draw, render, legsOf, pinsOf, INKS, TOKENS };

  // 작업자로 돌 때
  if (typeof WorkerGlobalScope !== "undefined" && root instanceof WorkerGlobalScope) {
    let map = null;
    root.onmessage = (ev) => {
      const job = ev.data || {};
      if (job.data) {
        map = parse(job.data);
        return;
      }
      Promise.resolve().then(() => render(map, job))
        .then((png) => root.postMessage({ id: job.id, png }), () => root.postMessage({ id: job.id, png: null }));
    };
  }
})(globalThis);
