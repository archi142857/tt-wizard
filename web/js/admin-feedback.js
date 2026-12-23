// TT Wizard 관리자 화면의 열린 의견(웹만, 주인만. update206, update227). 스토어 앱 묶음에는 넣지 않는다(scripts/build_app.py).
// 보낸 의견은 자동 작업이 비공개 저장소의 이슈로 옮긴다(docs/feedback.md 2절). update227(사용자 12/21 '이건 뭐 어쩌라는 거임? 둘 다 자동으로 연동 되어있도록 해줘'):
// 주인이 GitHub 토큰을 만들어 넣지 않는다. 옮기는 작업(scripts/feedback_mover.py inbox)이 한 시간마다 열린 이슈의 수와 새것의 번호, 종류, 연 때만
// Firestore feedbackInbox/open 에 적고, 화면은 그것을 읽는다(admin-core.js feedbackOpen. 서버 규칙: 주인만 읽는다).
// 제목과 글은 거기 없다(법무 12/17 '제목은 어디에도 저장하지 않는다'). 줄을 누르면 GitHub 에서 열린다(주인은 GitHub 에 로그인해 있다).
// 스토어 평점(update229, 사용자 12/21 '구글 플레이 리뷰나 앱스토어 평점도 연결 ㄱㄴ?'): 같은 문서의 stores 칸에 스토어마다 평균 별점과 평가 수만 있다. 리뷰의 글은 없다(법무 12/23)
//   rowsOf(d) → { rows: [{ number, kind: 'bug'|'idea'|'source'|'', at, url }], open, more, at, stores }   feedbackInbox/open 의 값을 화면의 꼴로
//     stores: { play, ios } 둘 다 { url, count, stars }. count 는 못 받았으면 null(전에 받은 적이 있으면 late 가 참), stars 는 평균이 아직 없으면 null, url 은 아직 안 열린 앱이면 빈 글. 문서에 칸이 없으면 stores 가 null
// 시험 tests/test_account.py test_admin_feedback

const REPO = "archi142857/tt-wizard-feedback", KINDS = new Set(["bug", "idea", "source"]); // 옮길 때 이름표에서 정한 종류(feedback_mover.py LABEL_KIND)
export const PAGE = `https://github.com/${REPO}/issues`;

try { localStorage.removeItem("ttw.adminGithub"); } catch { /* 12/17~12/21 에 잠가 둔 토큰은 이제 쓰지 않는다 */ }

const PLAY = "https://play.google.com/store/apps/details?id=com.ttwizard.app", APPLE = "https://apps.apple.com/kr/app/id";
const rating = (x, url) => (x && Number.isInteger(x.count) && x.count >= 0 ? { url, count: x.count, stars: typeof x.stars === "number" && x.stars >= 1 && x.stars <= 5 ? x.stars : null } : { url, count: null, stars: null, late: !!(x && x.at) });
const storesOf = (s) => (s && typeof s === "object" ? { play: rating(s.play, PLAY), ios: rating(s.ios, s.ios && Number.isInteger(s.ios.id) && s.ios.id > 0 ? APPLE + s.ios.id : "") } : null);

const iso = (t) => (t && typeof t.toDate === "function" ? t.toDate().toISOString() : typeof t === "string" ? t : "");

export function rowsOf(d) {
  const rows = (Array.isArray(d.rows) ? d.rows : []).filter((x) => x && Number.isInteger(x.n) && x.n > 0)
    .map((x) => ({ number: x.n, kind: KINDS.has(x.kind) ? x.kind : "", at: iso(x.at), url: `${PAGE}/${x.n}` }));
  return { rows, open: Number.isInteger(d.open) && d.open >= 0 ? d.open : rows.length, more: d.more === true, at: iso(d.at), stores: storesOf(d.stores) };
}
