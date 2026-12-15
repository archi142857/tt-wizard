// 로드맵 가로 판의 셈(디자인 194판, 컴포넌트 RoadmapMap). 화면(app.js rmMapPaint)과 저장하는 그림(rmPicMake)이 같은 줄 배치를 쓴다. DOM 을 모른다.
//   rmLay   어느 과목을 몇째 줄에 두고 선이수 선이 어디로 지나가나
//   rmGeo   칸 크기를 받아 칸의 자리와 선의 꺾이는 점(px)
//   rmPath, rmTip   그 선과 화살촉(SVG 길 글. 캔버스는 new Path2D 로 그대로 쓴다)

/** 줄 배치와 선의 길. cols: [{ items: [{ id, ring }], season: { items } | null }](왼쪽부터 정규 학기), links: [{ s: 앞 과목 번호, z: 뒤 과목 번호, must: 필수인가 }]
 *  → { rows: 정규 학기 줄 수, sea: 계절학기 줄 수, at: 번호 → { c 칸, r 줄(계절학기는 rows 부터) }, links: 선마다 { s, z, must, a, b: at 의 값, g, hook, round, aside, show } }
 *  g: 꺾는 칸 사이(g 번째 칸 바로 뒤), 곧게 가면 -1. hook: 1학기 과목 → 그 여름학기(칸 오른쪽으로 나와 되돌아 들어간다). round: 빈칸으로 갈 수 없어 줄 사이로 돌아간다. aside: 남남인 필수와 겹쳐 조금 비켜 긋는다(1 위로, 그 자리도 찼으면 -1 아래로). show: 평소에 긋는가
 *  ① 필수는 모두 긋는다 ② 권장은 필수와 겹치거나 엇갈리지 않고, 남남인 권장과 겹치지 않고, 다른 과목을 거쳐 이어지지 않을 때만 긋는다 ③ 선은 빈칸과 칸 사이로만 지난다
 *  줄 바꾸기를 해 보며(이웃한 칸 여러 개를 한꺼번에) 꺾임과 길이가 가장 작은 배치를 고른다. 무작위가 없어 같은 로드맵은 늘 같은 그림이다 */
export function rmLay(cols, links) {
  const N = [], index = new Map();
  cols.forEach((col, c) => [col.items, col.season ? col.season.items : []].forEach((xs, t) => xs.forEach((x, k) => { index.set(x.id, N.length); N.push({ id: x.id, c, k, slot: !!x.ring, sea: !!t }); })));
  const C = cols.length, most = Math.max(1, ...cols.map((q) => q.items.length)), sea = Math.max(0, ...cols.map((q) => (q.season ? q.season.items.length : 0)));
  const L = links.map((l) => ({ s: index.get(l.s), z: index.get(l.z), must: !!l.must, g: -1, hook: false, round: false, aside: 0, show: false })).filter((l) => l.s != null && l.z != null);
  const next = new Map(), pairs = [new Set(), new Set()], tied = new Set(), strong = new Set(); // tied: 이어지는 과목, strong: 필수로 이어지는 과목
  for (const l of L) { next.set(l.s, [...(next.get(l.s) || []), l.z]); pairs[+l.must].add(`${l.s}|${l.z}`); tied.add(l.s).add(l.z); if (l.must) strong.add(l.s).add(l.z); }
  const past = (a, z) => { const seen = new Set(), go = next.get(a).filter((x) => x !== z); while (go.length) { const x = go.pop(); if (x === z) return true; if (!seen.has(x)) { seen.add(x); go.push(...(next.get(x) || [])); } } return false; };
  const W = [...L.filter((l) => l.must), ...L.filter((l) => !l.must && !past(l.s, l.z)).sort((a, b) => N[a.z].c - N[a.s].c - (N[b.z].c - N[b.s].c))];
  const R = most + (W.length ? 3 : 0), row = new Int16Array(N.length), cell = new Int16Array(C * (R + sea)).fill(-1);
  const put = () => { cell.fill(-1); N.forEach((n, i) => { if (n.sea) row[i] = R + n.k; cell[n.c * (R + sea) + row[i]] = i; }); };
  const free = (c, r) => cell[c * (R + sea) + r] < 0;
  // 길: 한 줄이면 곧게, 아니면 한 번 꺾는다. 앞 과목 줄로 되도록 멀리 가서 뒤 과목 가까이에서 꺾는다. upto: 그보다 앞에서 꺾는 길을 찾을 때
  const way = (l, upto = C) => {
    const a = N[l.s], b = N[l.z], ra = row[l.s], rb = row[l.z];
    if (a.c === b.c) return upto === C ? a.c : null;
    if (ra === rb) { for (let c = a.c + 1; c < b.c; c++) if (!free(c, ra)) return null; return upto === C ? -1 : null; }
    let from = b.c, to = a.c;
    while (from > a.c + 1 && free(from - 1, rb)) from--;
    while (to < b.c - 1 && free(to + 1, ra)) to++;
    const g = Math.min(b.c - 1, to, upto - 1);
    return g >= Math.max(a.c, from - 1) ? g : null;
  };
  // 선이 지나는 가로 토막 [줄, 왼쪽, 오른쪽](칸 사이가 홀수 2g + 1, 칸이 짝수)과 세로 토막 [칸 사이, 위 줄, 아래 줄]. 계절학기로 들어가는 끝은 조금 비켜 그려서(rmGeo) 세지 않는다
  const flat = (l, g) => { const a = 2 * N[l.s].c + 1, b = 2 * N[l.z].c - 1, m = 2 * g + 1; return N[l.s].c === N[l.z].c ? [[row[l.s], a, a]] : g < 0 ? [[row[l.s], a, b]] : [[row[l.s], a, m], [row[l.z], m, b]]; };
  const kin = (a, b) => a.s === b.s || a.z === b.z || (a.must === b.must && pairs[+a.must].has(`${a.s}|${b.z}`) && pairs[+a.must].has(`${b.s}|${a.z}`)); // 겹쳐도 되는 짝: 앞이나 뒤가 같거나, 엇갈려 읽어도 맞을 때
  let runs = [], ups = [], left = 4e5; // left: 놓아 볼 선의 수(과목과 선이 아주 많을 때 멈춘다. 시간이 아니라 수로 세어 어느 기기에서나 같은 배치다)
  const meets = (l, g) => { // 이미 그은 선과 어긋나는가. 필수는 남남인 필수와 겹칠 때만, 권장은 필수와 닿거나 엇갈릴 때와 남남인 권장과 겹칠 때
    const sp = flat(l, g), lo = Math.min(row[l.s], row[l.z]), hi = Math.max(row[l.s], row[l.z]), m = 2 * g + 1;
    if (runs.some(([o, r, p, q]) => (l.must || !o.must ? !kin(o, l) : true) && sp.some(([r2, a, b]) => r2 === r && a <= q && p <= b))) return true;
    if (l.must || g < 0) return !l.must && ups.some(([o, k, a, b]) => o.must && sp.some(([r, p, q]) => r >= a && r <= b && p <= 2 * k + 1 && 2 * k + 1 <= q));
    return runs.some(([o, r, p, q]) => o.must && r >= lo && r <= hi && p <= m && m <= q) || ups.some(([o, k, a, b]) => (k === g && a <= hi && lo <= b && (o.must || !kin(o, l))) || (o.must && sp.some(([r, p, q]) => r >= a && r <= b && p <= 2 * k + 1 && 2 * k + 1 <= q)));
  };
  const MISS = 36; // 그을 수 없는 권장 하나의 값(필수는 5000, 남남인 필수와 겹치면 900)
  const trace = (limit = Infinity) => { // 줄 배치의 값(작을수록 좋다). limit 를 넘으면 그만 셈한다
    let v = 0, deep = 0;
    // 모양: 쓴 줄 수, 필수로 이어지는 과목이 위, 이어지지 않은 과목은 받은 차례로 위부터, 자리는 과목 아래로
    for (let c = 0; c < C; c++) for (let r = 0, gap = 0, slots = 0, last = -1; r < R; r++) {
      const i = cell[c * (R + sea) + r], n = N[i];
      if (!n) { gap++; continue; }
      deep = Math.max(deep, r);
      if (n.slot) { slots++; v += gap * 0.4; continue; }
      v += slots * 7 + (strong.has(i) ? r * 1.1 : tied.has(i) ? r * 0.35 : gap * 0.9);
      if (!tied.has(i)) { if (n.k < last) v += 0.4; last = n.k; }
    }
    v += (deep + 1 - most) * 16;
    runs = []; ups = [];
    for (const l of W) {
      if (v >= limit) return v;
      left--;
      let g = way(l);
      l.show = false; l.aside = 0; l.round = g == null; l.hook = N[l.s].c === N[l.z].c;
      if (g == null) { v += l.must ? 5000 : MISS; if (!l.must) continue; l.show = true; continue; }
      if (meets(l, g)) { let k = way(l, g); while (k != null && meets(l, k)) k = way(l, k); if (k != null) g = k; else { v += l.must ? 900 : MISS; if (!l.must) { l.g = g; continue; } l.aside = flat(l, g).some(([r2, a, b]) => runs.some(([o, r, p, q]) => o.aside === 1 && !kin(o, l) && r2 === r && a <= q && p <= b)) ? -1 : 1; } }
      l.g = g; l.show = true;
      const lo = Math.min(row[l.s], row[l.z]), hi = Math.max(row[l.s], row[l.z]);
      for (const [r, p, q] of flat(l, g)) {
        for (const [o, k, a, b] of ups) if (r > a && r < b && p <= 2 * k + 1 && 2 * k + 1 <= q && !kin(o, l)) v += l.must ? 24 : 9;
        runs.push([l, r, p, q]);
      }
      if (g >= 0) {
        v += (l.must ? 26 : 13) + (hi - lo) * (l.must ? 5 : 2.5);
        for (const [o, r, p, q] of runs) if (o !== l && r > lo && r < hi && p <= 2 * g + 1 && 2 * g + 1 <= q && !kin(o, l)) v += l.must ? 24 : 9;
        ups.push([l, g, lo, hi]);
      }
      v += (N[l.z].c - N[l.s].c) * 0.5;
    }
    return v;
  };
  const deg = (i) => L.filter((l) => l.must && (l.s === i || l.z === i)).length, idx = N.map((n, i) => i);
  let best = null;
  for (let t = 0; t < 8 && left > 0 && (t < 2 || best.v >= 900); t++) { // 처음 놓는 차례 둘(이어지는 과목부터, 필수가 많은 과목부터)에서 저마다 좋아지는 데까지. 그래도 필수가 겹치거나 돌아가면 차례를 바꿔 몇 번 더
    const by = t === 0 ? () => 0 : t === 1 ? (a, b) => deg(b) - deg(a) : (a, b) => ((a * 7919 + t * 104729) % 1009) - ((b * 7919 + t * 104729) % 1009);
    for (let c = 0; c < C; c++) idx.filter((i) => N[i].c === c && !N[i].sea).sort((a, b) => N[a].slot - N[b].slot || by(a, b) || tied.has(b) - tied.has(a) || N[a].k - N[b].k).forEach((i, r) => { row[i] = r; });
    put();
    let now = trace();
    for (let go = W.length > 0; go && left > 0;) {
      go = false;
      for (let len = 1; len <= C; len++) for (let c = 0; c + len <= C; c++) for (let p = 0; p < R; p++) for (let q = p + 1; q < R && left > 0; q++) {
        let any = false;
        const swap = () => { for (let k = c; k < c + len; k++) { const o = k * (R + sea), a = cell[o + p], b = cell[o + q]; cell[o + p] = b; cell[o + q] = a; if (a >= 0) { row[a] = q; any = true; } if (b >= 0) { row[b] = p; any = true; } } };
        swap();
        if (!any) continue;
        const v = trace(now);
        if (v < now - 1e-6) { now = v; go = true; } else swap();
      }
    }
    if (!best || now < best.v - 1e-6) best = { v: now, row: row.slice() };
  }
  row.set(best.row); put(); trace();
  // 그은 선이 없는 과목과 자리를 위로 모은다(선이 지나는 칸은 비워 둔 채, 과목 다음 자리). 선이 줄거나 나빠지면 그 칸은 그대로
  const good = () => { trace(); return W.reduce((v, l) => v + (l.show ? 1 : 0) - (l.must && (l.round || l.aside) ? 100 : 0), 0); };
  for (let c = 0; c < C; c++) {
    const was = row.slice(), v = good(), live = new Set(W.filter((l) => l.show).flatMap((l) => [l.s, l.z])), here = idx.filter((i) => N[i].c === c && !N[i].sea);
    const full = new Set([...here.filter((i) => live.has(i)).map((i) => row[i]), ...runs.filter(([, , p, q]) => p < 2 * c && 2 * c < q).map(([, r]) => r)]);
    let r = 0;
    for (const i of here.filter((k) => !live.has(k)).sort((a, b) => N[a].slot - N[b].slot || N[a].k - N[b].k)) { while (full.has(r)) r++; row[i] = r++; }
    put();
    if (good() < v) { row.set(was); put(); trace(); }
  }
  for (const l of L) if (!W.includes(l)) { const g = way(l); l.round = g == null; l.g = g ?? -1; l.hook = N[l.s].c === N[l.z].c; } // 거쳐서 이어지는 권장: 누를 때만 긋는다
  const used = [...new Set(idx.filter((i) => !N[i].sea).map((i) => row[i]))].sort((a, b) => a - b), rows = used.length || 1;
  const spot = N.map((n, i) => ({ c: n.c, r: n.sea ? rows + n.k : used.indexOf(row[i]) }));
  return { rows, sea, at: new Map(N.map((n, i) => [n.id, spot[i]])), links: L.map(({ s, z, ...l }) => ({ ...l, s: N[s].id, z: N[z].id, a: spot[s], b: spot[z] })) };
}
/** 칸과 선의 px. o: { w 칸 폭, gap 칸 사이, h 칸 높이, lane 줄 사이, tier 계절학기 이름 위 사이, sub 그 이름 높이, in·out: 칸 사이에서 세로줄이 설 수 있는 왼쪽·오른쪽 여백, low: 권장이 필수와 나란히 갈 때 내려가는 길이 }
 *  lines: 그을 선(평소는 show 인 것, 과목을 눌렀을 때는 app.js rmBack 이 고른 것) → { width, height, box(번호), x(칸), y(줄), paths: [{ must, pts }] } */
export function rmGeo(lay, C, lines, o) {
  const x = (c) => c * (o.w + o.gap), y = (r) => r * (o.h + o.lane) + (r < lay.rows ? 0 : o.tier + o.sub - o.lane), mid = (r) => y(r) + o.h / 2;
  const real = new Set(lines.map((l) => `${l.s}|${l.z}|${l.must}`)), kin = (a, b) => a.must === b.must && (a.s === b.s || a.z === b.z || (real.has(`${a.s}|${b.z}|${a.must}`) && real.has(`${b.s}|${a.z}|${a.must}`)));
  // 세로줄: 칸 사이마다 서로 묶을 수 있는 선은 한 줄로, 나머지는 나란히. 차례는 덜 엇갈리는 쪽. 돌아가는 선은 앞과 뒤에 하나씩 선다
  const lanes = new Map(), side = (l) => l.b.r + (l.a.r < l.b.r ? -0.5 : 0.5);
  for (let g = 0; g < C; g++) {
    const packs = [];
    for (const l of lines) {
      const cut = l.round ? (g === l.a.c ? [0, l.a.r, side(l)] : g === l.b.c - 1 ? [1, side(l), l.b.r] : null) : l.g === g && l.a.r !== l.b.r ? [0, l.a.r, l.b.r] : null;
      if (!cut) continue;
      const p = packs.find((q) => q.every((m) => kin(l, m.l)));
      (p || packs[packs.push([]) - 1]).push({ l, end: cut[0], from: l.hook ? [cut[1], cut[2] - 0.1] : [cut[1]], to: l.hook ? [] : [cut[2]] }); // 왼쪽과 오른쪽으로 이어지는 줄
    }
    const ends = packs.map((p) => { const from = p.flatMap((m) => m.from), to = p.flatMap((m) => m.to); return { p, from: new Set(from), to: new Set(to), lo: Math.min(...from, ...to), hi: Math.max(...from, ...to) }; });
    const cross = (list) => { let v = 0; list.forEach((A, i) => list.slice(i + 1).forEach((B) => { for (const r of A.to) if (r >= B.lo && r <= B.hi) v++; for (const r of B.from) if (r >= A.lo && r <= A.hi) v++; })); return v; };
    let order = ends;
    if (ends.length > 1 && ends.length < 6) { const all = (xs) => (xs.length < 2 ? [xs] : xs.flatMap((q, i) => all(xs.filter((_, k) => k !== i)).map((r) => [q, ...r]))); order = all(ends).reduce((a, b) => (cross(b) < cross(a) ? b : a)); }
    const room = o.gap - o.in - o.out, n = order.length;
    order.forEach((q, i) => { for (const m of q.p) lanes.set(m.l, { ...lanes.get(m.l), [m.end]: x(g) + o.w + o.in + (n < 2 ? room * 0.5 : (room * i) / (n - 1)) }); });
  }
  const runs = lines.filter((l) => l.must && !l.hook).flatMap(({ a, b, g, round }) => (round ? [[a.r, a.c, a.c + 1], [b.r, b.c - 1, b.c]] : g < 0 ? [[a.r, a.c, b.c]] : [[a.r, a.c, g + 1], [b.r, g, b.c]])), over = (r, p, q) => runs.some(([k, a, b]) => k === r && a < q && b > p); // 그 줄의 칸 p 뒤부터 칸 q 앞까지 필수가 지나는가
  const paths = lines.map((l) => {
    const { a, b, must } = l, x1 = x(a.c) + o.w, x2 = x(b.c), y1 = mid(a.r), y2 = mid(b.r), [m, m2] = [0, 1].map((k) => lanes.get(l)?.[k]), by = -o.low * l.aside, off = (r, p, q) => (must ? by : over(r, p, q) ? o.low : 0);
    if (l.hook) { const e = y2 + (!must && lines.some((q) => q.hook && q.must && q.z === l.z) ? o.low : -o.low); return { must, pts: [[x1, y1], [m, y1], [m, e], [x1, e]] }; } // 조금 비켜 들어간다(그 과목에서 나가는 선과 한 선으로 보이지 않게)
    if (l.round) { // 줄 사이로: 앞 과목 오른쪽 → 뒤 과목 줄의 앞 과목 쪽 줄 사이 → 뒤 과목 왼쪽
      const yg = (a.r < b.r ? y(b.r) - o.lane / 2 : y(b.r) + o.h + o.lane / 2) + (must ? -1 : 1) * Math.min(2, o.lane / 5), d1 = off(a.r, a.c, a.c + 1), d2 = off(b.r, b.c - 1, b.c);
      return { must, pts: [[x1, y1 + d1], [m, y1 + d1], [m, yg], [m2, yg], [m2, y2 + d2], [x2, y2 + d2]] };
    }
    const d1 = off(a.r, a.c, m == null ? b.c : l.g + 1), d2 = m == null ? d1 : off(b.r, l.g, b.c);
    return { must, pts: m == null ? [[x1, y1 + d1], [x2, y2 + d1]] : [[x1, y1 + d1], [m, y1 + d1], [m, y2 + d2], [x2, y2 + d2]] };
  });
  const box = (id) => { const p = lay.at.get(id); return { x: x(p.c), y: y(p.r), w: o.w, h: o.h }; };
  return { width: x(C - 1) + o.w, height: y(lay.rows + lay.sea - 1) + o.h, x, y, box, paths, busy: Math.max(0, ...Array.from({ length: C }, (_, g) => new Set([...lanes.values()].flatMap((v) => Object.values(v)).filter((v) => v > x(g) + o.w && v < x(g) + o.w + o.gap)).size)) };
}
/** 꺾는 곳을 둥글린 선(SVG 길 글. 캔버스는 Path2D 로 그대로 쓴다). cut: 화살촉이 덮는 끝 */
export function rmPath(pts, r, cut = 0) {
  const n = pts.length, p = pts.map(([a, b]) => [a, b]), [ex, ey] = p[n - 1], [fx, fy] = p[n - 2], len = Math.hypot(ex - fx, ey - fy) || 1, f = (v) => Math.round(v * 100) / 100;
  p[n - 1] = [ex - ((ex - fx) / len) * cut, ey - ((ey - fy) / len) * cut];
  let d = `M${f(p[0][0])} ${f(p[0][1])}`;
  for (let i = 1; i < n - 1; i++) {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]], u = Math.hypot(b[0] - a[0], b[1] - a[1]), v = Math.hypot(c[0] - b[0], c[1] - b[1]), k = Math.min(r, i === 1 ? u : u / 2, i === n - 2 ? v : v / 2);
    if (k < 0.5) { d += `L${f(b[0])} ${f(b[1])}`; continue; }
    d += `L${f(b[0] - ((b[0] - a[0]) / u) * k)} ${f(b[1] - ((b[1] - a[1]) / u) * k)}Q${f(b[0])} ${f(b[1])} ${f(b[0] + ((c[0] - b[0]) / v) * k)} ${f(b[1] + ((c[1] - b[1]) / v) * k)}`;
  }
  return `${d}L${f(p[n - 1][0])} ${f(p[n - 1][1])}`;
}
/** 화살촉(선 끝의 세모) */
export function rmTip(pts, long, wide) {
  const [x, y] = pts[pts.length - 1], [a] = pts[pts.length - 2], back = x - Math.sign(x - a || 1) * long;
  return `M${x} ${y}L${back} ${y - wide / 2}L${back} ${y + wide / 2}Z`;
}
