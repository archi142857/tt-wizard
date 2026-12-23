// TT Wizard 관리자 화면의 열린 의견(웹만, 주인만. update206, update227). 스토어 앱 묶음에는 넣지 않는다(scripts/build_app.py).
// 보낸 의견은 자동 작업이 비공개 저장소의 이슈로 옮긴다(docs/feedback.md 2절). update227(사용자 12/21 '이건 뭐 어쩌라는 거임? 둘 다 자동으로 연동 되어있도록 해줘'):
// 주인이 GitHub 토큰을 만들어 넣지 않는다. 옮기는 작업(scripts/feedback_mover.py inbox)이 한 시간마다 열린 이슈의 수와 새것의 번호, 종류, 연 때만
// Firestore feedbackInbox/open 에 적고, 화면은 그것을 읽는다(admin-core.js feedbackOpen. 서버 규칙: 주인만 읽는다).
// 제목과 글은 거기 없다(법무 12/17 '제목은 어디에도 저장하지 않는다'). 줄을 누르면 GitHub 에서 열린다(주인은 GitHub 에 로그인해 있다).
//   rowsOf(d) → { rows: [{ number, kind: 'bug'|'idea'|'source'|'', at, url }], open, more, at }   feedbackInbox/open 의 값을 화면의 꼴로
// 시험 tests/test_account.py test_admin_feedback

const REPO = "archi142857/tt-wizard-feedback", KINDS = new Set(["bug", "idea", "source"]); // 옮길 때 이름표에서 정한 종류(feedback_mover.py LABEL_KIND)
export const PAGE = `https://github.com/${REPO}/issues`;

try { localStorage.removeItem("ttw.adminGithub"); } catch { /* 12/17~12/21 에 잠가 둔 토큰은 이제 쓰지 않는다 */ }

const iso = (t) => (t && typeof t.toDate === "function" ? t.toDate().toISOString() : typeof t === "string" ? t : "");

export function rowsOf(d) {
  const rows = (Array.isArray(d.rows) ? d.rows : []).filter((x) => x && Number.isInteger(x.n) && x.n > 0)
    .map((x) => ({ number: x.n, kind: KINDS.has(x.kind) ? x.kind : "", at: iso(x.at), url: `${PAGE}/${x.n}` }));
  return { rows, open: Number.isInteger(d.open) && d.open >= 0 ? d.open : rows.length, more: d.more === true, at: iso(d.at) };
}
