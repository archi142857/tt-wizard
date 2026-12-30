// 로그인·기기 간 동기화·친구 시간표의 순수 함수 — 백엔드 update110(사용자 11/14 '로그인이랑 친구 시간표도 지금 작업 시작하라고', 16일 데모데이).
// 서버(Firebase)를 부르지 않는다: 합치기·올릴 꼴·친구에게 보이는 사본·닉네임. Firebase 연결은 account.js. 설계는 공유 폴더 `계정_동기화_설계안.md` 5~7절, docs/account.md.
//
// 기기 자료가 먼저다(로컬 우선). 서버는 사본이고, 합치는 단위는 시간표 하나(같은 id 면 updated 가 늦은 쪽).
// 지운 시간표는 서버에 '지움 표시'(deleted, 내용 없음)로 남겨 다른 기기에서도 지운다. 지난번 맞출 때 서버에 있던 id(known)로
// '이 기기에서 지운 것'과 '다른 기기에서 새로 만든 것'을 가른다.
// 서버에 올리지 않는 것: 강좌 항목의 교수 이름(instructor, 기기에서 편람으로 채운다: 화면은 timetables.reconcile 이 지금 편람의 이름을 쓴다), 출발 지점 설정(from: 사는 곳을 짐작할 수 있다).
// 친구에게 보이는 것: 학기마다 대표 시간표의 강좌(과목명·시간·강의실)와 직접 넣은 일정의 제목·시간. 메모·장소는 안 보인다.
// '친구에게 숨기기'(hidden) 항목은 시간만 간다(이름·과목 번호·강의실·색 없이 { hidden: true, meetings: [{ day, start, end }] }, 친구 화면의 회색 칸.
// 디자인 130판·사용자 11/14 '숨길 과목은 회색 박스로', update112). '친구에게 보이기'를 끈 학기(대표 시간표의 shareOff)는 아무것도 안 간다.

import { parseList, uniqueTitle, keepShare, shareTime, laterShare, justAfter } from "./timetables.js";

export const NICK_MIN = 2;
export const NICK_MAX = 12;
/** 닉네임에 쓰는 글자: 한글·영문·숫자·밑줄(가운데 공백 하나까지) */
const NICK_RE = /^[0-9A-Za-z가-힣_]+(?: [0-9A-Za-z가-힣_]+)?$/;
/** 남에게 보이는 글이라 거르는 말(작게 시작한다. 신고가 오면 늘린다) */
export const BANNED = ["관리자", "운영자", "admin", "서울대", "snu", "ttwizard", "tt wizard", "씨발", "시발", "병신", "개새", "좆", "섹스", "sex", "fuck", "shit"];

/** 닉네임 문제(없으면 null): "short" | "long" | "chars" | "banned" */
export function nickProblem(nick) {
  const s = String(nick ?? "").trim();
  if ([...s].length < NICK_MIN) return "short";
  if ([...s].length > NICK_MAX) return "long";
  if (!NICK_RE.test(s)) return "chars";
  const low = s.toLowerCase().replace(/[\s_]/g, "");
  if (BANNED.some((w) => low.includes(w.replace(/\s/g, "")))) return "banned";
  return null;
}

// ---------------------------------------------------------------- 계정 번호
// 계정마다 숫자 여섯 자리 번호(000000~999999, 0으로 시작해도 된다. 사용자 11/18) 하나. 닉네임을 바꿔도 번호는 그대로다.
// 친구는 '닉네임#번호'로 찾는다. 닉네임이 지금 닉네임과 같아야 하고 번호만으로는 찾지 못한다(사용자 11/17 법무 채팅 '닉네임 + 번호로 친구추가
// 되게 하고, 현재 닉네임과 다르면 초대 발송이 안되는 걸로'). 2026-11-17 전의 '닉네임#네 자리'도 그때 만든 초대 링크가 열리도록 읽는다.

/** 번호 꼴: 숫자 여섯 자리(예전 네 자리와는 길이로 가른다) */
export const NUMBER_RE = /^[0-9]{6}$/;
export const isNumber = (tag) => NUMBER_RE.test(String(tag ?? ""));

/**
 * 친구 찾기 칸·초대 링크의 글 → { nick, tag }. 꼴이 아니면 null.
 *   '영표#482193', ' 영표 # 482193 ' → { nick: '영표', tag: '482193' }
 *   '영표#0420'                    → { nick: '영표', tag: '0420' }(예전 초대 링크)
 *   '482193'·'#482193'(닉네임 없음) → null
 */
export function parseHandle(text) {
  const m = /^\s*(.+?)\s*#\s*([0-9]{6}|[0-9]{4})\s*$/.exec(String(text ?? ""));
  if (!m) return null;
  const bad = nickProblem(m[1]);
  if (bad === "chars" || bad === "short" || bad === "long") return null;
  if (m[2].length === 6 && !isNumber(m[2])) return null;
  return { nick: m[1], tag: m[2] };
}

/** 찾는 열쇠(대소문자·공백 차이 없이): 'TT Wizard#482193' → 'ttwizard#482193'. 서버 handles 문서 이름이고 규칙의 keyOf 와 같다 */
export function handleKey(nick, tag) {
  return `${String(nick).toLowerCase().replace(/\s/g, "")}#${tag}`;
}

/** 새 번호 하나(겹치는지는 서버가 본다). 기기의 암호 난수가 있으면 그것으로 */
export function randomNumber(rand = null) {
  let x;
  if (rand) x = rand();
  else if (globalThis.crypto && globalThis.crypto.getRandomValues) x = globalThis.crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
  else x = Math.random();
  return String(Math.min(999999, Math.floor(x * 1000000))).padStart(6, "0");
}

// ---------------------------------------------------------------- 서버에 올릴 꼴

// Firestore 는 배열 안의 배열을 못 둔다: 수업 [요일, 시작, 끝, 동, 호]는 서버에서 { day, start, end, building, room } 으로
const toObj = (ms) => (Array.isArray(ms) ? ms.map((m) => (Array.isArray(m) ? { day: m[0], start: m[1], end: m[2], building: m[3] || "", room: m[4] || "" } : m)) : ms);
const toTuple = (ms) => (Array.isArray(ms) ? ms.map((m) => (m && !Array.isArray(m) && typeof m === "object" ? [m.day, m.start, m.end, m.building || "", m.room || ""] : m)) : ms);
const MEETING_KEYS = ["base", "own", "meetings"];
const mapMeetings = (it, f) => { const x = { ...it }; for (const k of MEETING_KEYS) if (k in x) x[k] = f(x[k]); return x; };

/** 시간표 → 서버 문서: 교수 이름과 출발 지점 설정을 뺀다. 새 판이 적은 것(_newer)은 그 원본 그대로 */
export function toServer(t) {
  if (t._newer) return { ...t._raw, items: (t._raw.items || []).map((it) => mapMeetings(it, toObj)) };
  const { from, primary, ...rest } = t;
  const doc = { ...rest, primary: !!primary, items: (t.items || []).map((it) => { const { instructor, ...x } = it; return mapMeetings(x, toObj); }) };
  return doc;
}

/** 서버 문서 → 시간표(parseList 로 꼴을 고른다). 기기의 같은 시간표가 있으면 그 출발 지점 설정과 교수 이름을 이어 쓴다 */
export function fromServer(doc, local = null) {
  const raw = { ...doc, items: (doc.items || []).map((it) => mapMeetings(it, toTuple)) };
  if (!raw.primary) delete raw.primary;
  delete raw.deleted;
  const [t] = parseList([raw], doc.sem);
  if (!t) return null;
  if (local && local.from) t.from = { ...local.from };
  if (local && !t._newer) {
    const names = new Map((local.items || []).filter((it) => !it.custom).map((it) => [`${it.course}-${it.no}`, it.instructor]));
    t.items = t.items.map((it) => (it.custom || it.instructor ? it : { ...it, instructor: names.get(`${it.course}-${it.no}`) || "" }));
  }
  return t;
}

const newer = (a, b) => String(a || "") > String(b || "");
const latest = (list) => list.reduce((a, b) => (newer(b.updated, a.updated) ? b : a));

/** 서버 문서(지움 표시도)에 적힌 '친구에게 보이기' { shareOff?, shareAt }. 고른 적이 없으면 null */
const shareIn = (r) => (shareTime(r) ? { ...(r.shareOff ? { shareOff: true } : {}), shareAt: shareTime(r) } : null);
/** 서버 문서들에서 그 학기의 '친구에게 보이기'를 마지막으로 고른 것 { shareOff?, shareAt, updated }. 없으면 null */
const shareOnServer = (remote, sem) => (remote || []).filter((r) => r && r.sem === sem && shareTime(r)).map((r) => ({ ...shareIn(r), updated: r.updated }))
  .reduce((a, b) => (a && !laterShare(a, b) ? a : b), null);

/**
 * shareAt 을 모르는 옛 앱(0.12.5 까지)에서 켰나: 꺼 둔 것이 서버에 올라간 뒤(last) 그 대표(t)가 서버(r)에서 값 없이 새것이 됐다. 값이 그 학기의 다른 시간표에 있으면(left)
 * 켠 것이 아니라 대표가 바뀐 것이다. 옛 앱은 열 때 먼저 맞추므로 끈 것을 모른 채 고쳐 올린 경우는 드물어 켠 것으로 본다
 */
const openedByOldApp = (t, r, left, last) => !!t && !!t.shareOff && !!r && !r.deleted && !!r.primary && !shareTime(r) && newer(r.updated, t.updated)
  && !!last && !newer(shareTime(t), last) && !(left && !newer(shareTime(t), left.shareAt));

/**
 * 기기 시간표들과 서버 문서들을 합친다.
 *   local  = { sem: [시간표, ...] }(parseList 결과), remote = [서버 문서(지움 표시 { id, sem, deleted: true, updated, shareOff?, shareAt? } 포함)],
 *   known  = 지난번 맞춘 뒤 서버에 있던 시간표 id 들(처음이면 빈 것), now = 지움 표시에 적을 때(ISO), first = 이 기기가 이 계정과 처음 맞추나,
 *   last   = 이 때까지 이 기기에서 고른 것은 서버에 올라갔다(지난번 맞춘 때, ISO. 모르면 "")
 * → { local: { sem: 새 목록 }(바뀐 학기만), upload: [올릴 문서], known: [이제 서버에 있는 id] }
 * 학기마다 대표는 하나: 둘 이상이면 늦게 고친 쪽, 없으면 가장 늦게 고친 시간표(지운 뒤 deleteTimetable 과 같다). 서버에서 새로 온 시간표의 이름이 기기 것과 겹치면 '이름 (2)'.
 * 처음 맞추는 기기(first)는 계정 것을 지킨다(디자인 12/14, update179): 계정의 대표에 든 것이 있으면 그대로 대표이고, 이름이 겹치면 로그인 전에 만든 이 기기 것에 '(2)'.
 * '친구에게 보이기'는 학기의 값이라 시간표 내용과 따로 합친다(timetables.keepShare): 이 기기와 서버의 그 학기 문서(지움 표시도)를 통틀어 가장 나중에 고른 것을 대표에 둔다.
 * 그래서 한 기기에서 끈 것이 그것을 모르는 다른 기기의 고침에 덮이거나, 대표를 바꾸고 지워서 다시 보이지 않는다.
 */
export function mergeTimetables(local, remote, known = [], now = new Date().toISOString(), { first = false, last = "" } = {}) {
  const wasKnown = new Set(known);
  const remoteById = new Map((remote || []).filter((d) => d && typeof d.id === "string").map((d) => [d.id, d]));
  const out = {}, changed = new Set(), send = new Set(), marks = [], nowKnown = new Set();
  const shares = {}; // 학기마다 이 기기와 서버에 적힌 '친구에게 보이기'(가장 나중에 고른 것을 대표가 이어받는다)
  const localIds = new Set();
  for (const sem of Object.keys(local || {})) out[sem] = [];
  for (const [sem, list] of Object.entries(local || {})) {
    for (const t of list || []) {
      localIds.add(t.id);
      const r = remoteById.get(t.id);
      if (!r) { // 서버에 없다: 올린다
        out[sem].push(t);
        send.add(t.id);
        nowKnown.add(t.id);
      } else if (r.deleted) { // 지운 것이다. 그 뒤에 이 기기에서 고쳤거나, 지운 것을 맞춘 뒤에 되돌렸으면(known 에는 없는데 목록에 있다) 살린다
        if (newer(t.updated, r.updated) || (!first && !wasKnown.has(t.id))) {
          out[sem].push(t);
          send.add(t.id);
          nowKnown.add(t.id);
        } else changed.add(sem);
      } else if (newer(r.updated, t.updated)) { // 서버가 새것
        const x = fromServer(r, t);
        if (x && x.sem === sem) out[sem].push(x);
        else if (x) { (out[x.sem] ||= []).push(x); changed.add(x.sem); }
        changed.add(sem);
        nowKnown.add(t.id);
      } else {
        out[sem].push(t);
        if (newer(t.updated, r.updated) || r.sem !== t.sem) send.add(t.id);
        nowKnown.add(t.id);
      }
    }
    const mine = (list || []).filter((t) => !t._newer), top = mine.find((t) => t.primary), r = top && remoteById.get(top.id);
    shares[sem] = openedByOldApp(top, r, shareOnServer((remote || []).filter((d) => d && !d.deleted), sem), last) ? [...mine, { shareAt: r.updated }] : mine;
  }
  if (first) { // 이름이 겹치면 이 기기 것에 번호를 붙여 올린다(계정 것은 다른 기기에서 보던 이름 그대로)
    for (const [sem, list] of Object.entries(out)) {
      const theirs = [...remoteById.values()].filter((r) => !r.deleted && r.sem === sem).map((r) => r.title);
      list.forEach((t, i) => {
        if (t._newer || remoteById.has(t.id) || !theirs.includes(t.title)) return;
        list[i] = { ...t, title: uniqueTitle(t.title, [...theirs, ...list.map((y) => y.title)]) };
        changed.add(sem);
      });
    }
  }
  for (const r of remoteById.values()) {
    if (nowKnown.has(r.id)) continue;
    if (!r.deleted && !localIds.has(r.id) && !wasKnown.has(r.id)) { // 다른 기기에서 만든 것
      const x = fromServer(r, null);
      if (!x) continue;
      const list = (out[x.sem] ||= []);
      x.title = uniqueTitle(x.title, list.map((y) => y.title));
      list.push(x);
      changed.add(x.sem);
      nowKnown.add(x.id);
      continue;
    }
    if (!r.deleted) marks.push({ id: r.id, sem: r.sem, deleted: true, updated: now, ...shareIn(r) }); // 이 기기에서 지웠다 → 서버에도 지움 표시
  }
  // 학기마다 대표 하나, '친구에게 보이기' 하나
  for (const [sem, list] of Object.entries(out)) {
    const primaries = list.filter((t) => t.primary);
    const pool = (primaries.length ? primaries : list).filter((t) => !t._newer);
    if (!pool.length) continue;
    // 계정의 대표: 대표를 바꿔도 전 대표의 서버 문서에는 primary 가 남으니 그 가운데 가장 늦게 고친 것이다(update188, QA 12/15: 든 것이 있는 것만 먼저 추려서,
    // 빈 시간표를 대표로 정한 계정은 새 기기에서 전 대표가 대표가 됐다). 그것이 비어 있으면 늦게 고친 쪽
    const theirs = first ? pool.filter((t) => (remoteById.get(t.id) || {}).primary) : [], acct = theirs.length ? latest(theirs) : null;
    const keep = acct && acct.items.length ? acct : latest(pool);
    if (primaries.length !== 1 || primaries[0] !== keep) {
      out[sem] = list.map((t) => {
        if (t === keep) return t.primary ? t : { ...t, primary: true, updated: justAfter(t.updated) };
        if (!t.primary) return t;
        const { primary, ...rest } = t;
        return rest;
      });
      if (!keep.primary) send.add(keep.id); // 대표가 지워져 새로 골랐다: 다른 기기도 같은 것을 대표로 하게 올린다
      changed.add(sem);
    }
    const left = shareOnServer(remote, sem), shared = keepShare(out[sem], [...(shares[sem] || []), ...(left ? [left] : [])]);
    if (shared !== out[sem]) {
      shared.forEach((t, i) => { if (t !== out[sem][i]) send.add(t.id); });
      out[sem] = shared;
      changed.add(sem);
    }
  }
  const result = {};
  for (const sem of changed) result[sem] = out[sem] || [];
  const upload = [...Object.values(out).flat().filter((t) => send.has(t.id)).map(toServer), ...marks];
  return { local: result, upload, known: [...nowKnown] };
}

/**
 * 맞추는 사이에 화면에서 고친 것을 지킨다(백엔드 update201). 한 학기의 목록 셋: before(합치기 전에 읽은 기기 것), merged(합친 것), now(지금 기기 것) → 기기에 적을 목록.
 * 그사이 고치거나 만들거나 되돌린 것은 지금 것 그대로, 그사이 지운 것은 지운 채로 두고(다음 맞추기에서 올라간다) 나머지는 합친 것대로 한다
 */
export function keepEdits(before, merged, now) {
  const byId = (list) => new Map(list.map((t) => [t.id, t]));
  const was = byId(before), next = byId(merged), cur = byId(now);
  const touched = (t) => !was.has(t.id) || stableJson(was.get(t.id)) !== stableJson(t);
  return [...now.map((t) => (touched(t) ? t : next.get(t.id))).filter(Boolean), ...merged.filter((t) => !was.has(t.id) && !cur.has(t.id))];
}

// ---------------------------------------------------------------- 서버에서 덜 읽기(백엔드 update200)
// 무료 요금제는 하루 읽기 5만이라, 맞출 때마다 시간표와 친구 사본을 다 읽으면 하루 몇백 명이면 찬다. 그래서 users/{uid} 하나만 읽어 지난번 맞춘 뒤 아무도 시간표를
// 올리지 않았는지 보고(syncToken), 그대로면 그때 기기에 적어 둔 목록(remoteIndex)과 합친다. 적어 두는 것은 합치기가 보는 칸뿐이고 이름과 강좌는 넣지 않는다.

const tsText = (t) => (t && Number.isInteger(t.seconds) ? `${t.seconds}.${t.nanoseconds || 0}` : "");

/**
 * users/{uid} 문서 → 서버의 시간표가 어느 때 것인지 알려 주는 글. 이 글이 같으면 그사이 올라온 시간표가 없다. 모르면 ""(다 읽어야 한다).
 * 시간표를 올리는 쓰기는 늘 updated(서버 시각)를 같이 바꾼다(update110 부터 모든 판). 이 판부터는 rev { id, at(같은 서버 시각) } 도 같이 써서, 올린 기기가 제가 쓴 것인지
 * 다시 읽어 보지 않고 안다. 옛 판이 그 뒤에 올리면 updated 만 바뀌어 rev.at 과 어긋나니 updated 로 본다
 */
export function syncToken(doc) {
  const at = tsText(doc && doc.updated);
  if (!at) return "";
  const rev = doc.rev;
  return rev && typeof rev.id === "string" && rev.id && tsText(rev.at) === at ? `r:${rev.id}` : `t:${at}`;
}

const INDEX_FIELDS = ["id", "sem", "updated", "deleted", "primary", "shareOff", "shareAt"]; // mergeTimetables 가 서버 문서에서 보는 칸(강좌는 서버 것이 새것일 때만)
const indexRow = (d) => Object.fromEntries(INDEX_FIELDS.filter((k) => d[k]).map((k) => [k, d[k]]));

/** 서버 문서들 → 기기에 적어 둘 목록: 지움 표시와, 맞춘 뒤 이 기기에도 있는 것(known). 꼴을 몰라 받지 못한 문서는 빼서 다음에도 받지 않은 채로 둔다 */
export function remoteIndex(remote, known) {
  const ids = new Set(known);
  return (remote || []).filter((d) => d && typeof d.id === "string" && (d.deleted || ids.has(d.id))).map(indexRow);
}

/** 올린 문서들을 적어 둔 목록에 더한 것 */
export function indexAfter(index, upload) {
  const out = new Map(index.map((r) => [r.id, r]));
  for (const d of upload) out.set(d.id, indexRow(d));
  return [...out.values()];
}

/** 적어 둔 목록이 known(지난번 서버에 있던 id)과 맞나. 다른 판이나 다른 탭이 known 만 고쳤으면 어긋난다 */
export function indexFits(index, known) {
  const ids = new Set(known), alive = index.filter((r) => !r.deleted);
  return alive.length === ids.size && alive.every((r) => ids.has(r.id));
}

/** 적어 둔 목록만으로는 못 합치나: 서버 것이 이 기기 것보다 새것이면(기기 시간표가 옛것으로 돌아갔다) 강좌까지 읽어야 한다 */
export function needsRemote(lists, index) {
  const local = new Map(Object.values(lists).flat().map((t) => [t.id, t.updated]));
  return index.some((r) => !r.deleted && local.has(r.id) && newer(r.updated, local.get(r.id)));
}

/** 친구 사본 하나의 지문. 서버에 있는 것과 같은지 볼 때 사본 대신 이것을 적어 둔다(비밀을 지키는 값이 아니다) */
export function copyMark(copy) {
  const s = stableJson(copy);
  let a = 0x811c9dc5, b = 0x9e3779b9;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul((b << 5) ^ (b >>> 2) ^ c, 0x5bd1e995);
  }
  return [s.length, a >>> 0, b >>> 0].map((n) => n.toString(36)).join(".");
}

/** 친구 사본(friendCopies)에서 서버에 있는 것(have = { 학기: copyMark })과 다른 것 → { set: [올릴 사본], drop: [지울 학기], marks: 올린 뒤 서버에 있을 지문 } */
export function copyChanges(copies, have) {
  const set = [], drop = [], marks = {};
  for (const sem of new Set([...Object.keys(copies), ...Object.keys(have)])) {
    const copy = copies[sem];
    if (copy) marks[sem] = copyMark(copy);
    if (marks[sem] === have[sem]) continue;
    if (copy) set.push(copy); else drop.push(sem);
  }
  return { set, drop, marks };
}

// ---------------------------------------------------------------- 친구에게 보이는 사본

const plain = (ms) => (ms || []).map((m) => ({ day: m[0], start: m[1], end: m[2], building: String(m[3] || ""), room: String(m[4] || "") }));

/**
 * 시간표 → 친구에게 보이는 항목: 강좌 {course, no, name, meetings(정한 수업, 없으면 편람 수업), color}, 직접 넣은 일정 {title, meetings(시간만), color},
 * 숨긴 항목 {hidden: true, meetings: [{ day, start, end }]}(무엇인지 알 수 있는 것은 없이 시간만, 회색 칸).
 * meetings = [{ day, start, end, building, room }](Firestore 에 그대로 둘 수 있는 꼴. 일정은 building·room 이 "")
 */
export function friendItems(t) {
  const out = [];
  for (const it of (t && t.items) || []) {
    if (it.hidden) {
      const ms = plain(it.custom ? it.meetings : it.own || it.base).map(({ day, start, end }) => ({ day, start, end }));
      if (ms.length) out.push({ hidden: true, meetings: ms });
      continue;
    }
    const color = Number.isInteger(it.color) ? { color: it.color } : {};
    if (it.custom) out.push({ title: it.title, meetings: plain(it.meetings).map((m) => ({ ...m, building: "", room: "" })), ...color });
    else out.push({ course: it.course, no: it.no, name: it.name, meetings: plain(it.own || it.base), ...color });
  }
  return out;
}

/** 학기 차례 값(새 학기일수록 크다): 해 × 4 + 1학기 0 · 여름학기 1 · 2학기 2 · 겨울학기 3(app.js semRank 와 같다). 모르는 꼴은 -1 */
export function semOrder(sem) {
  const m = /^(\d{4})-([12SW])$/.exec(String(sem ?? ""));
  return m ? Number(m[1]) * 4 + { 1: 0, S: 1, 2: 2, W: 3 }[m[2]] : -1;
}

/** 친구 시간표 차례(account.friendTimetables): 새 학기가 앞(2026-W > 2026-2 > 2026-S > 2026-1 > 2025-W …), 모르는 꼴은 뒤.
 *  11/20 사용자 '이거 순서 왜 이럼'(글자 차례라 2026-S 가 2026-2 앞에 왔다, 프론트엔드 ui153 이 화면에서 먼저 맞춤) */
export const newerSemFirst = (a, b) => semOrder(b && b.sem) - semOrder(a && a.sem) || String(b && b.sem).localeCompare(String(a && a.sem));

/** 학기마다 올릴 친구 사본: { sem: { sem, items, look? } 또는 null(지운다) }. lists = { sem: [시간표] }.
 *  시간표 이름(title, update157, 법무 11/28)과 고친 때(updated, update181, 법무 12/15)는 올리지 않는다: 친구 화면이 쓰지 않고 처리방침과 '친구에게 보이는 것'에도 없는 값이라
 *  필요한 것만 보낸다.
 *  look: 올리는 기기에서 보이는 테마('light'·'dark'·이벤트 테마 id 'xmas' 등, update141. 11/20 사용자 '친구 시간표는 친구의 테마로 보여줘야 함. 내 테마로 적용하지 말고').
 *  친구 화면이 이 테마의 칸 색으로 격자를 그린다. 낱말이 아니면 넣지 않는다(옛 판 사본처럼 보는 사람의 테마) */
export function friendCopies(lists, look = "") {
  const out = {}, lk = typeof look === "string" && /^[a-z]{1,16}$/.test(look) ? { look } : {};
  for (const [sem, list] of Object.entries(lists || {})) {
    const t = keepShare(list || []).find((x) => x.primary && !x._newer);
    out[sem] = t && !t.shareOff ? { sem, items: friendItems(t), ...lk } : null;
  }
  return out;
}

// ---- 친구 이름(백엔드 update166). 사용자 12/2 '친구 닉네임도 내가 보는 것만으로는 바꿀 수 있도록. 카카오톡처럼. 만약 친구가 닉네임을 업데이트 했으면
// 내가 이름을 바꿨더라도 친구가 설정한 이름으로 보이게'. 내가 친구에게 붙인 이름은 나만 본다. 법무 12/2: 친구 사본, 초대와 시간표 링크, 이미지, 닉네임 신고처럼
// 남에게 가는 곳에는 넣지 않는다(신고는 친구가 정한 닉네임으로). 이름마다 그때 친구 닉네임(base)을 같이 두고, 친구가 닉네임을 바꾸면 붙인 이름을 버린다.
// names = { [친구 uid]: { name, base, at } }. 어디에 두는지는 account.js(기기, 처리방침 그다음 판 시행일부터 서버의 users/{uid}.names 와 맞춤: update174)
export const FRIEND_NAME_MAX = 12; // 닉네임과 같은 12자(디자인 177판: 목록 행 이름과 친구 시간표 제목, 닉네임 자리에 들어간다. update166 의 20 에서)

// 이름에 넣지 않는 글자: 제어 문자, 폭 없는 글자와 글 방향 바꾸는 글자(보이지 않게 섞어 다른 이름처럼 보이게 하지 못하게)
const NAME_HIDDEN = /[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;

/** 붙일 이름 다듬기: 보이지 않는 글자를 빼고, 앞뒤 공백을 떼고, 가운데 공백은 하나로. 12자(글자 단위)까지. 빈 글이면 "" */
export function cleanFriendName(name) {
  const s = String(name ?? "").replace(NAME_HIDDEN, "").replace(/\s+/g, " ").trim();
  return [...s].slice(0, FRIEND_NAME_MAX).join("").trim();
}

/**
 * 친구 줄(account.friends 의 friends)에 붙인 이름을 단다 → { rows, names, changed }. rows 의 줄마다 alias(붙인 이름, 없으면 null).
 * 친구가 아닌 uid(끊었거나 막았거나 상대가 끊음)와 친구 닉네임이 base 와 달라진 이름(친구가 닉네임을 바꿈)은 names 에서 뺀다(changed: 뺀 것이 있다).
 * 친구 닉네임을 못 읽었으면(nick 이 빈 글) 그대로 둔다
 */
export function applyFriendNames(rows, names) {
  const src = names && typeof names === "object" && !Array.isArray(names) ? names : {}, keep = {};
  const out = (rows || []).map((r) => {
    const n = src[r.uid];
    if (!n || typeof n !== "object" || typeof n.name !== "string" || !n.name) return { ...r, alias: null };
    if (r.nick && n.base !== r.nick) return { ...r, alias: null }; // 친구가 닉네임을 바꿨다: 친구가 정한 이름으로
    keep[r.uid] = n;
    return { ...r, alias: n.name };
  });
  return { rows: out, names: keep, changed: Object.keys(src).some((k) => !(k in keep)) };
}

/**
 * 친구 이름 맞추기(update174): 기기 것(local), 서버 것(remote), 지난번 맞춘 것(base, 처음이면 null) → 합친 names.
 * 친구마다 한쪽만 바뀌었으면 그쪽(지운 것도 옮겨 간다), 둘 다 바뀌었으면 at 이 나중인 것(한쪽이 지웠으면 남긴 쪽). base 가 없으면 둘 다 남기고 겹치면 at 이 나중인 것.
 * 이름은 cleanFriendName 으로 다시 다듬고 { name, base, at } 만 남긴다(빈 이름은 버림)
 */
export function mergeFriendNames(local, remote, base) {
  const obj = (o) => (o && typeof o === "object" && !Array.isArray(o) ? o : {});
  const ok = (v) => {
    if (!v || typeof v !== "object") return null;
    const name = cleanFriendName(v.name);
    return name ? { name, base: String(v.base ?? ""), at: String(v.at ?? "") } : null;
  };
  const key = (v) => (v ? `${v.name}\u0000${v.base}\u0000${v.at}` : "");
  const later = (a, b) => (!a ? b : !b ? a : a.at >= b.at ? a : b);
  const L = obj(local), R = obj(remote), B = base && typeof base === "object" ? obj(base) : null;
  const out = {};
  for (const k of new Set([...Object.keys(L), ...Object.keys(R), ...(B ? Object.keys(B) : [])])) {
    const l = ok(L[k]), r = ok(R[k]);
    let v;
    if (key(l) === key(r)) v = l;
    else if (!B) v = later(l, r);
    else {
      const b = ok(B[k]);
      v = key(l) === key(b) ? r : key(r) === key(b) ? l : later(l, r);
    }
    if (v) out[k] = v;
  }
  return out;
}

// ---- 졸업 요건 자료 맞추기(백엔드 update168). 사용자 12/2 '성적도 동기화해야지 고치자'.
// 기기의 ttw.grad(성적, 드랍, 다른 곳에서 들은 과목, 체크한 과목, 고른 판, 목표 평점, 졸업 평점 체크, 채운 요건 줄, 입학 때 TEPS, 졸업 학점에 넣을지 고른 대학원 과목, 전공에 넣고 뺀 과목, 고른 교과인증과정)와 ttw.dept(내 학과와 학번)를
// 서버 users/{uid} 의 grad 칸으로 맞춘다(account.js). 마지막으로 본 화면(view)과 판 숫자(v)는 보내지 않는다. 남에게 가는 곳(친구 사본, 링크, 이미지, 신고)에는 넣지 않는다.
// 합치는 단위는 통째다: 한쪽만 바뀌었으면 그쪽, 둘 다 바뀌었으면 칸마다 합친다(맵은 열쇠를 합치고 겹치면 이 기기 것, 다른 곳에서 들은 과목은 id 로, 하나짜리 값은 이 기기에 있으면 이 기기 것)
// 새 칸은 늘 끝에 더한다: 올린 앱이 앞에서 몇 칸까지 아는지(서버 grad 칸의 fields)로 모르는 칸을 가린다(withNewer). bachelor: '학기|과목' → 졸업 학점에 넣을지(true, false, update274),
// given: '과정 id|학기|과목' → 그 전공에 넣었나(true) 뺐나(false)(update286), certs: 고른 교과인증과정의 id 들(고른 차례, 두 개까지, update287)
export const GRAD_FIELDS = ["dropped", "grades", "manual", "versions", "target", "checks", "gpaOk", "rowOk", "teps", "bachelor", "given", "certs"];
const GRAD_FIELDS_FIRST = 9; // fields 를 적지 않는 나간 앱(1.0.9 까지)이 아는 칸 수
export const DEPT_FIELDS = ["major", "others", "year", "grade", "gradeYear", "name", "names"];
const GRAD_MAPS = ["dropped", "grades", "versions", "checks", "rowOk", "bachelor", "given"];
const CERTS_MAX = 2; // 한 사람이 고를 수 있는 교과인증과정(certificates.json 의 max)

const isMap = (o) => !!o && typeof o === "object" && !Array.isArray(o);
const pickOf = (o, keys) => (isMap(o) ? Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]])) : {});

/** 기기 값 둘(store 의 grad, dept) → 맞출 꼴 { grad, dept }(없으면 빈 칸) */
export const gradPart = (grad, dept) => ({ grad: pickOf(grad, GRAD_FIELDS), dept: pickOf(dept, DEPT_FIELDS) });

/** 올리거나 맞춘 앱이 아는 칸 수(적지 않았으면 나간 앱이다) */
export const knownFields = (rec) => (rec && Number.isInteger(rec.fields) ? rec.fields : GRAD_FIELDS_FIRST);

/** 서버 값 part 를 올린 앱이 모르는 칸을 지난번 맞춘 값(base)에서 채운 것(update274). 나간 앱은 아는 칸만 올려서 그대로 받으면 다른 기기에서 고른 것이 지워진다. 채울 것이 없으면 그대로.
 *  이 기기의 값도 같다(update286): 화면은 저장할 때 아는 칸을 비었어도 다 적으니(app.js gradStore), 없는 칸은 지운 것이 아니라 열어 둔 옛 화면이 모르고 뺀 것이다 */
export function withNewer(part, known, base) {
  const lost = GRAD_FIELDS.slice(known).filter((k) => part.grad[k] === undefined && base && base.grad[k] !== undefined);
  return lost.length ? { ...part, grad: { ...part.grad, ...Object.fromEntries(lost.map((k) => [k, base.grad[k]])) } } : part;
}

/** 열쇠 차례와 상관없는 JSON(같은 값인지 견줄 때) */
export function stableJson(v) {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(",")}]`;
  if (isMap(v)) return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stableJson(v[k])}`).join(",")}}`;
  return JSON.stringify(v === undefined ? null : v);
}

/** 넣은 것이 있나(아무것도 넣지 않은 새 기기는 서버 것을 그대로 받는다) */
export function gradHasData(part) {
  const g = (part && part.grad) || {}, d = (part && part.dept) || {};
  if (GRAD_MAPS.some((k) => isMap(g[k]) && Object.keys(g[k]).length)) return true;
  if (["manual", "certs"].some((k) => Array.isArray(g[k]) && g[k].length)) return true;
  if (Number.isFinite(g.target)) return true;
  if (isMap(g.gpaOk) && (g.gpaOk.all === true || g.gpaOk.major === true)) return true;
  if (isMap(g.teps) && (g.teps.score || g.teps.scale)) return true;
  return !!(isMap(d.major) && d.major.id);
}

/** 열쇠마다 세 갈래로 합치기: 이 기기가 지난번 맞춘 값(base) 그대로면 서버 것(지운 것도), 서버가 그대로면 이 기기 것, 둘 다 바뀌었으면 이 기기 것 */
function merge3(l, r, b) {
  const ls = stableJson(l), rs = stableJson(r), bs = stableJson(b);
  return ls === bs ? r : rs === bs ? l : l;
}
function merge3Map(l, r, b) {
  const L = isMap(l) ? l : {}, R = isMap(r) ? r : {}, B = isMap(b) ? b : {}, out = {};
  for (const k of new Set([...Object.keys(L), ...Object.keys(R), ...Object.keys(B)])) {
    const v = merge3(L[k], R[k], B[k]);
    if (v !== undefined) out[k] = v;
  }
  return out;
}
/** 고른 교과인증과정 합치기: 어느 쪽에서든 고른 것은 남고 뺀 것은 빠진다(지난번 맞춘 값 b 에 있었는데 한쪽에 없으면 뺀 것이다). 이 기기에서 고른 것이 먼저이고 넘치면 뒤의 것을 버린다 */
function mergeCerts(l, r, b) {
  const [L, R, B] = [l, r, b].map((x) => (Array.isArray(x) ? x.filter((id) => typeof id === "string") : []));
  return [...L.filter((id) => R.includes(id) || !B.includes(id)), ...R.filter((id) => !L.includes(id) && !B.includes(id))].slice(0, CERTS_MAX);
}
const byIdMap = (list) => Object.fromEntries((Array.isArray(list) ? list : []).filter((m) => isMap(m) && typeof m.id === "string").map((m) => [m.id, m]));

/**
 * 둘 다 바뀌었을 때 합친 값 { grad, dept }. base(지난번 맞춘 값)가 있으면 열쇠마다 세 갈래로(한쪽만 고친 것은 그쪽, 지운 것도 옮겨 간다, 둘 다 고친 것은 이 기기 것),
 * 없으면(처음 맞추는 기기) 둘을 다 남기고 겹치면 이 기기 것. 하나짜리 값(목표 평점, 졸업 평점 체크, TEPS, 학과와 학번)도 같은 셈이다
 */
export function mergeGrad(local, remote, base = null) {
  const L = (local && local.grad) || {}, R = (remote && remote.grad) || {}, grad = {};
  const dl = (local && local.dept) || {}, dr = (remote && remote.dept) || {};
  if (base) {
    const B = base.grad || {};
    for (const k of GRAD_MAPS) { const m = merge3Map(L[k], R[k], B[k]); if (Object.keys(m).length || isMap(L[k]) || isMap(R[k])) grad[k] = m; }
    const lm = byIdMap(L.manual), rm = byIdMap(R.manual), bm = byIdMap(B.manual), mm = merge3Map(lm, rm, bm);
    if (Array.isArray(L.manual) || Array.isArray(R.manual)) grad.manual = [...Object.keys(lm), ...Object.keys(rm)].filter((id, i, a) => a.indexOf(id) === i && mm[id]).map((id) => mm[id]);
    if (Array.isArray(L.certs) || Array.isArray(R.certs)) grad.certs = mergeCerts(L.certs, R.certs, B.certs);
    for (const k of ["target", "gpaOk", "teps"]) { const v = merge3(L[k], R[k], B[k]); if (v !== undefined) grad[k] = v; }
    const dept = merge3(dl, dr, base.dept || {});
    return { grad, dept: isMap(dept) ? { ...dept } : {} };
  }
  for (const k of GRAD_MAPS) if (isMap(L[k]) || isMap(R[k])) grad[k] = { ...(isMap(R[k]) ? R[k] : {}), ...(isMap(L[k]) ? L[k] : {}) };
  if (Array.isArray(L.manual) || Array.isArray(R.manual)) grad.manual = Object.values({ ...byIdMap(R.manual), ...byIdMap(L.manual) });
  if (Array.isArray(L.certs) || Array.isArray(R.certs)) grad.certs = mergeCerts(L.certs, R.certs, null);
  const target = Number.isFinite(L.target) ? L.target : Number.isFinite(R.target) ? R.target : undefined;
  if (target !== undefined) grad.target = target;
  if (isMap(L.gpaOk) || isMap(R.gpaOk)) {
    const a = isMap(L.gpaOk) ? L.gpaOk : {}, b = isMap(R.gpaOk) ? R.gpaOk : {};
    grad.gpaOk = { all: a.all === true || b.all === true, major: a.major === true || b.major === true };
  }
  const tl = isMap(L.teps) && (L.teps.score || L.teps.scale) ? L.teps : null;
  if (tl || isMap(R.teps)) grad.teps = tl || R.teps;
  const dept = isMap(dl.major) && dl.major.id ? dl : isMap(dr.major) && dr.major.id ? dr : dl;
  return { grad, dept: { ...dept } };
}
