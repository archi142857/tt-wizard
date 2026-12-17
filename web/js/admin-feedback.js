// TT Wizard 관리자 화면의 열린 의견(웹만, 주인만. update206). 사용자 12/17 '앱에서 의견 보내면 비공개 저장소 그 feedback레포의 이슈로 쌓이잖아. 거기랑 연결되어야 하는 거 아님?'
// 보낸 의견은 자동 작업이 비공개 저장소의 이슈로 옮긴다(docs/feedback.md 2절). 열린 이슈는 주인의 브라우저가 GitHub 에서 바로 읽는다: 옮기는 작업에 서버에 쓰는 권한을
// 더 주지 않아도 되고, 의견에 관한 것을 서버에 새로 두지도 않는다. 스토어 앱 묶음에는 넣지 않는다(scripts/build_app.py).
//   토큰      주인이 GitHub 에서 만들어(NEW_TOKEN: 이름과 기간 1년, 권한 'Issues 읽기'를 미리 채운 화면. 저장소는 손으로 하나만 고른다) 화면에 한 번 넣는다.
//             고른 저장소에서만 되는 것(github_pat_)만 받는다. 모든 저장소를 고칠 수 있는 예전 토큰(ghp_)은 여기에 두지 않는다
//   두는 곳   이 브라우저의 localStorage 에만, 관리자 비밀번호에서 만든 열쇠로 잠가서(AES-GCM). 열쇠는 비밀번호를 넣을 때 admin-core.js 가 만들게 하고(hold) 메모리에만
//             있다가 잠그면 없어진다(drop). 브라우저에 남은 것만으로는 토큰을 알 수 없고, 화면을 새로 불러왔으면 비밀번호를 다시 넣어야 읽힌다
//   보이는 것 제목(머리말은 떼고), 종류, 번호, 옮긴 날. 제목은 보낸 사람이 적은 것이라 화면은 글자로만 넣고, 주인에게만 보이고, 어디에도 저장하지 않는다(법무 12/17. 디자인 209판).
//             글(body)은 GitHub 의 답에 같이 오지만 쓰지 않고 버린다(줄을 누르면 GitHub 에서 열린다)
//
//   hold(h)       열쇠를 만든다. h 는 비밀번호를 섞은 값(admin-core.js derive)
//   rekey(h)      비밀번호를 바꿨을 때: 둔 토큰을 새 열쇠로 다시 잠근다
//   drop()        열쇠를 버린다(잠글 때, 로그아웃할 때, 열린 시간이 끝났을 때)
//   list()        → { shut: true }            열쇠가 없다(화면을 새로 불러왔다)
//                 | { why }                   토큰을 안 넣었거나('') 못 쓴다: BAD_TOKEN(맞지 않거나 끝남), NO_ACCESS(그 저장소나 권한이 없음)
//                 | { rows: [{ number, title, kind: 'bug'|'idea'|'source'|'', at, url }] }   열린 의견(새것 먼저, 100개까지)
//   link(토큰)    정말 읽히는지 보고 잠가 둔다. NOT_TOKEN(꼴이 다름), BAD_TOKEN, NO_ACCESS, OFFLINE, FAILED
// 시험 tests/admin_feedback_runner.mjs 는 지어낸 토큰과 답으로만 본다(GitHub 에 묻지 않는다)

const REPO = "archi142857/tt-wizard-feedback", STORE = "ttw.adminGithub", WAIT = 15000;
export const PAGE = `https://github.com/${REPO}/issues`;
export const NEW_TOKEN = "https://github.com/settings/personal-access-tokens/new?name=TT%20Wizard%20admin&expires_in=366&issues=read";
const SHAPE = /^github_pat_\w{20,300}$/;
const KIND = { bug: "bug", enhancement: "idea", documentation: "source" }; // 옮길 때 붙는 이름표(scripts/feedback_mover.py KINDS)
const HEAD = /^\[(?:버그|제안|출처)\]\s*/; // 옮길 때 제목 앞에 붙는 머리말(같은 곳). 종류는 이름표로 아니 뗀다

let key = null;

const fault = (code, cause) => Object.assign(new Error(code), { code, cause });
const raw = (text) => new TextEncoder().encode(text);
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const bytes = (text) => Uint8Array.from(text.match(/../g), (x) => parseInt(x, 16));

export async function hold(h) {
  const c = crypto.subtle;
  key = await c.importKey("raw", await c.digest("SHA-256", raw(`ttw-github|${h}`)), "AES-GCM", false, ["encrypt", "decrypt"]);
}
export function drop() { key = null; }
export async function rekey(h) {
  const token = key ? await read() : "";
  await hold(h);
  if (token) await write(token);
}

/** 잠가 둔 토큰. 없거나, 다른 브라우저에서 비밀번호를 바꿔 지금 열쇠로 안 열리면 빈 글 */
async function read() {
  try {
    const { iv, box } = JSON.parse(localStorage.getItem(STORE));
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(iv) }, key, bytes(box)));
  } catch {
    return "";
  }
}
async function write(token) {
  const iv = crypto.getRandomValues(new Uint8Array(12)); // 잠글 때마다 새로
  localStorage.setItem(STORE, JSON.stringify({ iv: hex(iv), box: hex(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, raw(token))) }));
}

/** 보낸 사람이 적은 제목. 머리말만 있는 것은 그대로 둔다 */
const plain = (title) => { const t = String(title ?? "").trim(); return t.replace(HEAD, "") || t; };

/** 열린 이슈(합치기 요청은 뺀다). 글이 든 답이라 브라우저의 저장소(HTTP 캐시)에도 남기지 않는다 */
async function ask(token) {
  let r;
  try {
    r = await fetch(`https://api.github.com/repos/${REPO}/issues?state=open&per_page=100`, { headers: { Authorization: `Bearer ${token}` },
      cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout ? AbortSignal.timeout(WAIT) : null });
  } catch (e) {
    throw fault("OFFLINE", e);
  }
  if (r.status === 401) throw fault("BAD_TOKEN");
  // 고르지 않은 저장소는 404, 권한이 빠진 것은 403 'Resource not accessible …'. 그 밖의 403 은 너무 자주 물은 것이라 토큰 탓이 아니다
  if (r.status === 404 || (r.status === 403 && /not accessible/i.test((await r.json().catch(() => ({}))).message))) throw fault("NO_ACCESS");
  if (!r.ok) throw fault("FAILED");
  return (await r.json()).filter((x) => !x.pull_request).map((x) => ({ number: Number(x.number), title: plain(x.title), at: x.created_at, url: `${PAGE}/${Number(x.number)}`,
    kind: (x.labels || []).map((l) => KIND[l.name]).find(Boolean) || "" }));
}

export async function list() {
  if (!key) return { shut: true };
  const token = await read();
  if (!token) return { why: "" };
  try {
    return { rows: await ask(token) };
  } catch (e) {
    if (!["BAD_TOKEN", "NO_ACCESS"].includes(e.code)) throw e;
    return { why: e.code }; // 둔 것은 지우지 않는다: 새로 넣으면 덮어쓰고, GitHub 가 잠깐 잘못 답한 것이면 다음에 다시 된다
  }
}

export async function link(token) {
  const t = String(token ?? "").trim();
  if (!SHAPE.test(t)) throw fault("NOT_TOKEN");
  if (!key) throw fault("FAILED"); // 열쇠가 없으면 화면이 넣는 칸을 보이지 않는다(list 의 shut)
  await ask(t);
  await write(t);
}
