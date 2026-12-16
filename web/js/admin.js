// TT Wizard 관리자 화면(웹만, update140. 대시보드는 update204). 사용자 11/18 '웹에서 내 구글계정으로 로그인한 상황이면 개발자 화면으로 진입하는 버튼을 띄우고,
// 비밀번호를 입력했을 때만 … 나중에 관리자를 추가할 수 있도록 인원추가가 쉽게', 12/15 '거의 화면 크기 만큼의 팝업을 띄우는 걸로 하자. 대시보드의 형태로 하고,
// 거의 관리할 수 있는 모든 항목을 다 관리자 화면에서 볼 수 있도록'. 계정 화면의 '관리자 화면' 줄(관리자 문서가 있는 계정, 웹만)을 누르면 app.js 가 이 파일을 불러
// open(api, opener) 를 부른다. 서버 일은 admin-core.js, GitHub 와 웹 자료는 admin-status.js, 비공개 저장소의 열린 의견은 admin-feedback.js, 지키는 것은 서버 규칙(firebase/firestore.rules '관리자')이 한다.
// 스토어 앱 묶음에는 넣지 않는다(scripts/build_app.py).
//   잠금: 작은 시트. 처음이면 비밀번호 정하기(두 번), 그다음부터 비밀번호 넣기 → 30분 열림(잠그기·로그아웃하면 바로 잠김). 잠근 까닭은 비밀번호 칸 위 한 줄
//   열린 판(.is-board, 글과 꼴은 디자인 202판. 사용자 12/16 '이대로'): 맨 위 띠 '지금 볼 것'과 카드들. 틀을 먼저 그리고 카드마다 따로 채워서 하나가 늦거나 못 불러와도 나머지는 뜬다
//     회원과 지운 계정이 남긴 것 | 신고, 의견, 공개 저장소 이슈, 바로 가기 | 자동 작업, 버전, 자료 | 관리자 기록(주인만) | 관리자(주인만), 내 설정(개발자 메뉴, 비밀번호)
//   스낵바는 쓰지 않는다(시트 뒤에 가린다): 결과와 오류는 누른 카드의 맨 아래 한 줄로 낸다
//   회원 명단과 관리자 기록(update195, 법무 12/15): 명단은 닉네임#번호와 학교 계정 표시, 인원 수까지만. 파일로 받거나 통째로 복사하는 버튼은 두지 않고, 잠그거나 닫으면 화면에서 지운다
//   개발자 메뉴(js/dev.js)는 update140 부터 여기로만 연다(11/18 사용자 '원래 있던 개발자 루트는 지워야겠지?')

let api = null, core = null, pub = null, inbox = null; // app.js 의 devApi(), admin-core.js, admin-status.js, admin-feedback.js(받은 의견)
let sheet = null, small = null, title = null, body = null; // 시트, 작은 시트의 머리와 제목과 안
let st = null, timer = 0, turn = 0; // 잠금 상태, 저절로 잠글 때, 물은 차례(늦게 온 답은 버린다)
let board = null; // 열린 판(paint). 잠그거나 닫으면 버린다
let serial = 0, typing = 0;

const CSS = `
/* ---------- 관리자 화면(202판, 웹만. 사용자 12/15 '거의 화면 크기 만큼의 팝업', '대시보드의 형태로')
   admin.js 의 CSS 를 통째로 대신한다(bundle.css 에는 넣지 않는다). 잠금은 지금의 작은 시트 그대로이고, 열리면 같은 시트에 .is-board 를 달아 화면을 거의 채운다. 바탕은 bg, 카드는 card */
/* 잠금: 칸 이름, 칸, 오류 줄, 버튼을 세로로(지금 꼴 그대로). 잠근 까닭은 맨 위 한 줄(.adm-msg) */
.adm-gate { display: grid; gap: var(--space-2); }
.adm-gate .field-label { margin: var(--space-2) 0 0; }
.adm-gate > .field-label:first-child { margin-top: 0; }
.adm-gate > button { justify-self: start; width: auto; }
.adm-gate :is(.adm-msg, .adm-help, .error-line) { margin: 0; font-size: 0.875rem; line-height: 1.25rem; }
.adm-gate .adm-help { color: var(--text3); }
.adm-sheet .error-line { font-size: 0.875rem; line-height: 1.25rem; color: var(--danger); }   /* .sheet-body p 보다 세게: 그대로 두면 잠금의 오류 줄이 16 회색이다 */
.adm-sheet :is(.btn-secondary, .btn-text) .spinner { margin-right: var(--space-2); }
/* 열린 판 */
dialog.sheet.adm-sheet.is-board { width: 100%; max-width: 100%; height: 100dvh; max-height: 100dvh; margin: 0; padding: 0; border-radius: 0; background: var(--bg); overflow: hidden; }
dialog.sheet.adm-sheet.is-board[open] { display: flex; flex-direction: column; }
.adm-top { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 0 var(--space-3); box-sizing: border-box; min-height: 4rem; padding: var(--space-2) var(--space-2) var(--space-2) var(--space-4); }
.adm-top h2 { margin: 0; font-size: 1.25rem; line-height: 1.75rem; font-weight: 700; letter-spacing: -0.01em; color: var(--on-bg-heading); white-space: nowrap; }
.adm-top h2:focus { outline: none; }
.adm-top p { margin: 0; font-size: 0.875rem; line-height: 1.25rem; color: var(--on-bg-text3); font-variant-numeric: tabular-nums; }
.adm-top .error-line { margin: 0; color: var(--on-bg-danger); }   /* 잠그지 못했을 때: 앞의 글을 숨기고 그 자리에 */
.adm-top .acts { display: flex; margin-left: auto; }
.adm-top .btn-text { color: var(--on-bg-link); }
.is-board.is-scrolled .adm-top { box-shadow: 0 1px 0 var(--line); }
.adm-main { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 0 var(--space-4) calc(var(--space-4) + env(safe-area-inset-bottom, 0px)); }
/* 지금 볼 것: 손을 대야 하는 것만. 누르면 그 카드로 가거나(꺾쇠) 그 실행을 새 탭으로 연다(밖으로 나가는 화살표) */
.adm-now { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-4); box-sizing: border-box; min-height: 4rem; margin: 0 0 var(--space-4); padding: var(--space-2) var(--space-2) var(--space-2) var(--space-4); border-radius: var(--radius-lg); background: var(--card); }
.adm-now h3 { margin: 0; font-size: 1rem; line-height: 1.375rem; font-weight: 700; color: var(--heading); }
.adm-now ul { display: flex; flex-wrap: wrap; gap: var(--space-2); margin: 0; padding: 0; list-style: none; }
.adm-todo { display: flex; align-items: center; gap: var(--space-2); box-sizing: border-box; min-height: var(--touch); padding: 0 var(--space-3); border: 0; border-radius: var(--radius-sm); background: var(--warning-weak); color: var(--text); font: inherit; font-size: 1rem; line-height: 1.5rem; font-weight: 500; text-align: left; text-decoration: none; cursor: pointer; }
.adm-todo svg { flex: none; }
.adm-todo svg:first-child { color: var(--warning); }
.adm-todo.is-bad { background: var(--danger-weak); }
.adm-todo.is-bad svg:first-child { color: var(--danger); }
.adm-todo svg:last-child { color: var(--text3); }
.adm-todo:active { box-shadow: var(--shadow-press); }
.adm-clear { display: flex; align-items: center; gap: var(--space-2); margin: 0; font-size: 1rem; line-height: 1.5rem; color: var(--text2); }
.adm-clear svg { color: var(--success); }
:is(.adm-clear, .adm-none) .spinner { color: var(--text3); }
/* 단: 사람, 받은 것, 돌아가는 것, 기록(.adm-wide), 관리자와 내 설정(.adm-me). 나란한 단의 아래 끝은 .adm-grow(안에서 스크롤)나 .adm-fill 카드가 맞춘다 */
.adm-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-4); }
.adm-col { display: flex; flex-direction: column; gap: var(--space-4); min-width: 0; }
.adm-card { overflow: hidden; border-radius: var(--radius-lg); background: var(--card); }
.adm-grow { flex: 1 1 0px; display: flex; flex-direction: column; min-height: 24rem; }
.adm-fill { flex: 1 1 auto; }
.adm-scroll { flex: 1 1 0px; min-height: 0; overflow: auto; border-top: 1px solid var(--line); }
.adm-mem { border-bottom: 1px solid var(--line); }
.adm-mem > .adm-row { border-top: 0; }
.adm-h { display: flex; align-items: center; gap: var(--space-2); box-sizing: border-box; min-height: 3.25rem; padding: var(--space-1) var(--space-2) var(--space-1) var(--space-4); }
.adm-h h3:focus { outline: none; }
.adm-h h3 { margin: 0; font-size: 1rem; line-height: 1.375rem; font-weight: 700; color: var(--heading); word-break: keep-all; }
.adm-h .count { margin-left: 0.375rem; font-weight: 500; color: var(--text3); font-variant-numeric: tabular-nums; }
.adm-h .btn-text { margin-left: auto; }
.adm-h > small { margin: 0 var(--space-2) 0 auto; font-size: 0.8125rem; line-height: 1.125rem; color: var(--text3); white-space: nowrap; }
.adm-card .btn-text { white-space: nowrap; text-decoration: none; }
.adm-card .btn-text svg { flex: none; }
.adm-note { margin: 0; padding: 0 var(--space-4) var(--space-4); font-size: 0.875rem; line-height: 1.25rem; color: var(--text2); word-break: keep-all; text-wrap: balance; font-variant-numeric: tabular-nums; }
.adm-none { display: flex; align-items: center; gap: var(--space-2); margin: 0; padding: var(--space-3) var(--space-4) var(--space-4); border-top: 1px solid var(--line); font-size: 1rem; line-height: 1.5rem; color: var(--text3); }
.adm-scroll > .adm-none { border-top: 0; }
.adm-more { display: flex; justify-content: center; margin: 0; padding: var(--space-2); }
.adm-list { margin: 0; padding: 0; list-style: none; }
.adm-row { display: flex; align-items: center; gap: var(--space-3); box-sizing: border-box; min-height: var(--touch); padding: var(--space-2) var(--space-4); border-top: 1px solid var(--line); color: var(--text); font-size: 1rem; line-height: 1.5rem; text-decoration: none; }
.adm-row .w { display: grid; flex: 1; min-width: 0; overflow-wrap: anywhere; }
.adm-row small { font-size: 0.8125rem; line-height: 1.125rem; color: var(--text3); font-variant-numeric: tabular-nums; }
.adm-row .m { font-size: 0.875rem; line-height: 1.25rem; color: var(--text2); }
.adm-row .v { flex: none; font-size: 0.875rem; line-height: 1.25rem; color: var(--text2); font-variant-numeric: tabular-nums; }
.adm-row > svg { flex: none; color: var(--muted); }
.adm-row .acts { display: flex; flex: none; margin-right: calc(var(--space-2) * -1); }
.adm-id i { margin-left: 0.25em; font-size: 0.875em; font-style: normal; color: var(--text3); font-variant-numeric: tabular-nums; }
.adm-card .searchbox { min-height: var(--touch); margin: 0 var(--space-4) var(--space-3); padding-left: var(--space-3); border-radius: var(--radius-sm); }
/* 회원 줄: 누르면 그 자리에서 펴진다(시트 위에 시트를 띄우지 않는다). 한 번에 하나 */
.adm-mem > summary { list-style: none; cursor: pointer; }
.adm-mem > summary::-webkit-details-marker { display: none; }
.adm-mem > summary > svg { transition: transform var(--dur-move) var(--ease-standard); }
.adm-mem[open] > summary > svg { transform: rotate(180deg); }
.adm-mem > .in { padding: 0 var(--space-4) var(--space-4); }
.adm-mem .in > p:first-child { margin: 0 0 var(--space-3); font-size: 0.875rem; line-height: 1.25rem; color: var(--text2); }
.adm-mem .in > .adm-list { margin: 0 calc(var(--space-4) * -1) var(--space-3); }   /* 받은 신고(202판 본보기에 없던 줄): 다른 줄처럼 카드 폭으로 */
.adm-form { padding: 0 var(--space-4) var(--space-4); }
.adm-form h4 { margin: 0 0 var(--space-3); font-size: 0.875rem; line-height: 1.25rem; font-weight: 700; color: var(--heading); }
.adm-form > .adm-note { padding: var(--space-2) 0 0; }
.adm-inline { display: flex; align-items: flex-end; gap: var(--space-2); }
.adm-inline > div, .adm-two > div { flex: 1; min-width: 0; }
.adm-two { display: flex; flex-wrap: wrap; gap: var(--space-3) var(--space-2); }
.adm-two > div { min-width: 8rem; }
.adm-form > .btn-secondary { margin-top: var(--space-3); }
.adm-col .field-label { margin-bottom: var(--space-1); }
.adm-col .btn-secondary { flex: none; width: auto; }
/* 결과 줄과 오류 줄: 누른 카드(또는 폼, 펴진 줄) 안의 맨 아래. 빈 줄은 자리를 차지하지 않는다 */
.adm-col .error-line { margin: var(--space-2) 0 0; }
.adm-msg { margin: var(--space-2) 0 0; font-size: 0.875rem; line-height: 1.25rem; color: var(--text2); }
.adm-msg:empty { display: none; }
.adm-card > :is(.error-line, .adm-msg) { margin: 0; padding: var(--space-2) var(--space-4) var(--space-3); border-top: 1px solid var(--line); }
.adm-note + :is(.error-line, .adm-msg) { margin-top: calc(var(--space-3) * -1); border-top: 0; }
.adm-fail { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); margin: calc(var(--space-2) * -1) 0 0; padding: 0 var(--space-2) var(--space-2) var(--space-4); }
.adm-fail > .error-line { margin: 0; }
.adm-fail > span { font-size: 0.875rem; line-height: 1.25rem; color: var(--text2); }
.adm-note b { font-weight: 500; white-space: nowrap; }   /* 저장소 이름: 붙임표에서 줄이 갈리지 않게 */
/* 이용약관의 조치(처리방침을 고친 다음): 신고 줄과 펴진 회원 줄의 아래 */
.adm-later { display: flex; flex-wrap: wrap; margin: var(--space-1) 0 0 calc(var(--space-2) * -1); }
/* 자동 작업: 이름 아래에 결과와 때. 칸마다 그 실행을 새 탭으로 연다 */
.adm-jobs { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(12rem, 100%), 1fr)); margin: 0 -1px 0 0; padding: 0; list-style: none; }
.adm-jobs li { min-width: 0; border-top: 1px solid var(--line); border-right: 1px solid var(--line); }
.adm-job { display: flex; align-items: flex-start; gap: var(--space-2); box-sizing: border-box; height: 100%; min-height: 3.75rem; padding: 0.625rem var(--space-2) 0.625rem var(--space-4); color: var(--text); text-decoration: none; }
.adm-job .w { display: grid; min-width: 0; }
.adm-job b { font-size: 0.9375rem; line-height: 1.375rem; font-weight: 500; }
.adm-job small { font-size: 0.8125rem; line-height: 1.125rem; color: var(--text3); font-variant-numeric: tabular-nums; }
.adm-job svg { flex: none; margin-top: 1px; color: var(--success); }
.adm-job.is-bad :is(svg, small) { color: var(--danger); }
.adm-job.is-run svg { color: var(--accent-text); }
.adm-job.is-none svg { color: var(--muted); }
.adm-links { display: flex; flex-wrap: wrap; margin: 0; padding: 0 var(--space-2) var(--space-2); list-style: none; }
.adm-links .btn-text { font-size: 0.875rem; min-height: 2.75rem; }
/* 계정 수(처리방침을 고친 다음): 첫 단 맨 위 카드 */
.adm-nums { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); margin: 0; padding: 0 var(--space-4) var(--space-3); }
.adm-nums dt { font-size: 0.8125rem; line-height: 1.125rem; color: var(--text3); }
.adm-nums dd { margin: 0; font-size: 1.25rem; line-height: 1.75rem; font-weight: 700; color: var(--heading); font-variant-numeric: tabular-nums; }
/* 관리자 기록 */
.adm-log { width: 100%; border-collapse: collapse; font-size: 0.875rem; line-height: 1.25rem; font-variant-numeric: tabular-nums; }
.adm-log th { position: sticky; top: 0; padding: var(--space-2); background: var(--card); box-shadow: inset 0 -1px 0 var(--line); font-size: 0.8125rem; line-height: 1.125rem; font-weight: 500; text-align: left; color: var(--text3); white-space: nowrap; }
.adm-log td { padding: 0.625rem var(--space-2); border-bottom: 1px solid var(--line); color: var(--text2); white-space: nowrap; }
.adm-log :is(th, td):first-child { padding-left: var(--space-4); }
.adm-log :is(th, td):last-child { padding-right: var(--space-4); }
.adm-log td.act { color: var(--text); }
/* 표가 다 안 들어가는 폭에서는 두 줄짜리 목록: 한 일과 내용 / 언제, 누가, 기기 */
.adm-wide { container: adm-wide / inline-size; }
@container adm-wide (max-width: 44rem) {
  .adm-log, .adm-log tbody { display: block; }
  .adm-log thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .adm-log tr { display: flex; flex-wrap: wrap; column-gap: var(--space-2); padding: var(--space-2) var(--space-4); border-bottom: 1px solid var(--line); }
  .adm-log tr::before { content: ""; order: 3; flex: 0 0 100%; }
  .adm-log td:is(td, :first-child, :last-child) { order: 4; padding: 0; border: 0; white-space: normal; font-size: 0.8125rem; line-height: 1.125rem; color: var(--text3); }
  .adm-log td:is(.act, .of) { order: 1; font-size: 1rem; line-height: 1.5rem; color: var(--text); }
  .adm-log td.of { order: 2; color: var(--text2); }
}
.adm-row:is(a, summary):active, .adm-job:active { background: var(--surface-hover); }
/* 지금 볼 것에서 온 카드: 이미 보이는 자리라도 어디인지 알게 테두리가 잠깐 보인다 */
.adm-card.is-hit { animation: adm-hit 1.2s var(--ease-standard); }
@keyframes adm-hit { 0%, 60% { box-shadow: 0 0 0 2px var(--focus); } 100% { box-shadow: 0 0 0 2px transparent; } }
@media (hover: hover) { .adm-row:is(a, summary):hover, .adm-job:hover { background: var(--surface-hover); } }
:is(.adm-row, .adm-job):focus-visible { outline-offset: -2px; }
@media (min-width: 42.5em) {
  dialog.sheet.adm-sheet.is-board { width: calc(100% - var(--space-6) * 2); max-width: 105rem; height: calc(100dvh - var(--space-6) * 2); margin: auto; border-radius: var(--radius-xl); }
  .adm-top { padding: var(--space-2) var(--space-4) var(--space-2) var(--space-6); }
  .adm-main { padding: 0 var(--space-6) var(--space-6); }
  .adm-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .adm-run, .adm-wide, .adm-me { grid-column: span 2; }
  .adm-run, .adm-me { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .adm-run > :first-child { grid-row: span 2; }
}
@media (min-width: 68.75em) {
  .adm-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .adm-run, .adm-me { display: flex; grid-column: auto; }
}
/* 고대비: 카드와 바탕이 같은 기기 색이라 테두리로 가른다. 그림자로 긋던 머리 아래 선도 테두리로 */
@media (forced-colors: active) {
  .adm-card, .adm-now, .adm-todo { border: 1px solid CanvasText; }
  .is-board.is-scrolled .adm-top, .adm-log th { border-bottom: 1px solid CanvasText; }
  .adm-card.is-hit { outline: 2px solid Highlight; }
}
@media (prefers-reduced-motion: reduce) { .adm-card.is-hit { animation: none; box-shadow: 0 0 0 2px var(--focus); } .adm-mem > summary > svg { transition: none; } }
`;

const ICON = {
  next: '<path d="M9 6l6 6-6 6"/>', down: '<path d="M6 9l6 6 6-6"/>',
  ext: '<path d="M14 5h5v5"/><path d="M19 5l-8.5 8.5"/><path d="M17.5 13.5v4a1.5 1.5 0 0 1-1.5 1.5H6.5a1.5 1.5 0 0 1-1.5-1.5V8a1.5 1.5 0 0 1 1.5-1.5h4"/>',
  ok: '<circle cx="12" cy="12" r="9"/><path d="M8 12.3l2.7 2.7L16 9.5"/>', bad: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.2M12 16.2v.1"/>',
  old: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.2l3.2 2"/>', run: '<circle cx="12" cy="12" r="9"/><path d="M10 8.7l5 3.3-5 3.3z"/>',
  none: '<circle cx="12" cy="12" r="9" stroke-dasharray="3 3.28"/>', search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  flag: '<path d="M5.5 21V4.5"/><path d="M5.5 5c4-2.2 7 1.8 12.5 0v9c-5.5 1.8-8.5-2.2-12.5 0"/>', key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l2.5 2.5"/>',
};
const ERR = { BAD_HANDLE: "닉네임#번호로 넣어 주세요", BAD_TAG: "새 번호는 숫자 여섯 자리예요", NOT_FOUND: "그 닉네임#번호를 쓰는 계정이 없어요",
  TAKEN: "다른 사람이 쓰거나 거둔 번호예요", LOCKED: "잠겼어요. 비밀번호를 다시 넣어 주세요", SIGNED_OUT: "로그인해 주세요", OFFLINE: "인터넷에 연결되면 다시 해 주세요",
  SHORT: "", WRONG_PASSWORD: "비밀번호가 맞지 않아요(기기 시계가 많이 틀려도 그래요)", NOT_ALLOWED: "비밀번호를 정할 수 없어요. 계정 화면을 새로 열어 주세요",
  NOT_YET: "명단은 12월 24일부터 볼 수 있어요", SELF: "나는 여기서 바꿀 수 없어요", ALREADY: "이미 관리자예요", NOT_TOKEN: "github_pat_으로 시작하는 토큰을 넣어 주세요",
  BAD_TOKEN: "토큰이 맞지 않거나 기간이 끝났어요. 새로 만들어 넣어 주세요", NO_ACCESS: "이 토큰으로는 의견을 볼 수 없어요. 고른 저장소와 Issues 권한을 확인해 주세요", NO_CRYPTO: "이 브라우저에서는 열 수 없어요(https 주소로 열어 주세요)" };
// 오류 code 가 어느 칸(name) 탓인지: 그 칸에 aria-invalid
const FIELD = { set: { SHORT: "pw", WRONG_PASSWORD: "pw" }, unlock: { SHORT: "pw", WRONG_PASSWORD: "pw", TOO_MANY: "pw" },
  retag: { BAD_HANDLE: "from", NOT_FOUND: "from", BAD_TAG: "to", TAKEN: "to" }, add: { BAD_HANDLE: "who", NOT_FOUND: "who", SELF: "who", ALREADY: "who" }, change: { SHORT: "new" },
  link: { NOT_TOKEN: "token", BAD_TOKEN: "token", NO_ACCESS: "token" } };
// 버튼 안 진행 글(디자인 154판). 줄 안 버튼(끝내기, 비밀번호 처음으로, 빼기)은 글을 바꾸지 않는다
const PROGRESS = { set: "여는 중", unlock: "여는 중", retag: "바꾸는 중", add: "더하는 중", change: "바꾸는 중", link: "연결하는 중", dev: "여는 중", refresh: "새로고침", lock: "잠그는 중",
  members: "불러오는 중", logs: "불러오는 중", closed: "불러오는 중", orphans: "찾는 중", clean: "정리하는 중" };
// 관리자 기록의 일 이름(admin-core note 의 act). 버튼에 쓴 말에 맞추되 기록만 봐도 무엇을 했는지 알게(라이팅 12/15)
const ACT = { try: "비밀번호 넣기", open: "관리자 화면 열기", lock: "관리자 화면 잠그기", password: "새 비밀번호 정하기", members: "회원 명단 보기", reports: "신고 보기", close: "신고 끝내기",
  retag: "번호 바꾸기", orphans: "남은 번호와 열쇠 찾기", clean: "남은 번호와 열쇠 정리", add: "관리자 더하기", reset: "비밀번호 처음으로", remove: "관리자 빼기" };
const REASON = { nick: "부적절한 닉네임", impersonation: "다른 사람 사칭", stranger: "모르는 사람의 친구 요청", other: "기타" }; // 신고 시트와 같은 이름(라이팅 11/23 B14)
const CANT = { set: "비밀번호를 정하지 못했어요", unlock: "관리자 화면을 열지 못했어요", retag: "번호를 바꾸지 못했어요", add: "관리자를 더하지 못했어요", change: "비밀번호를 바꾸지 못했어요", link: "연결하지 못했어요" };
const JOB = { ok: "성공", bad: "실패", run: "실행 중" };
const KIND = { bug: "버그 제보", idea: "기능 제안", source: "요건 출처" }; // 의견 보내기의 종류와 같은 이름
const CONSOLE = "https://console.firebase.google.com/";
const GITHUB = "GitHub에서 불러오지 못했어요", ORPHANS = "이전 버전 앱으로 계정을 지우면 남아요. 5일 안에 한 번씩 찾아 정리해 주세요";
const UNKNOWN = { order: 7, icon: "bad", text: "자동 작업 결과 모름", go: "jobs" };

const two = (n) => String(n).padStart(2, "0");
/** 한 시간에 열 번을 넘게 넣어 보면(update143 보안 점검, admin-core TOO_MANY) 다시 넣을 때를 알린다. 글은 디자인 159판(몇 번인지 적고, '~ㄹ 수 있어요' 꼴은 화면 글에 쓰지 않는다) */
const TOO_MANY_HEAD = "비밀번호를 한 시간에 열 번 넘게 넣었어요";
const tooMany = (e) => {
  const d = e && e.retry ? new Date(e.retry) : null;
  return d && !Number.isNaN(d.getTime()) ? `${TOO_MANY_HEAD}. ${two(d.getHours())}:${two(d.getMinutes())}부터 다시 넣어 주세요` : `${TOO_MANY_HEAD}. 한 시간 뒤에 다시 넣어 주세요`;
};
const say = (e, fallback) => (e && e.code === "SHORT" ? `${core.MIN_PASSWORD}자 이상 정해 주세요` : e && e.code === "TOO_MANY" ? tooMany(e) : ERR[e && e.code] || fallback);
const clock = (t) => { const d = new Date(t); return `${two(d.getHours())}:${two(d.getMinutes())}`; };
const comma = (n) => n.toLocaleString("ko-KR");
/** '…으로'·'…로': 끝 글자에 받침이 있으면 '으로'(ㄹ 받침과 받침 없는 글자는 '로'). 숫자는 읽는 소리로(0 영·3 삼·6 육만 받침, 1 일·7 칠·8 팔은 ㄹ) */
function ro(s) {
  const c = String(s).slice(-1);
  if (/[0-9]/.test(c)) return "036".includes(c) ? "으로" : "로";
  const code = c.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return "로";
  const jong = code % 28;
  return jong === 0 || jong === 8 ? "로" : "으로";
}

// ---------------------------------------------------------------- 조각

const h = (...x) => api.h(...x);
const svg = (name, size = 20) => api.icon(ICON[name], size);
const btn = (adm, label, more = {}) => h("button", { type: "button", class: "btn-text small", "data-adm": adm, ...more }, label);
const submitBtn = (label) => h("button", { type: "submit", class: "btn-secondary" }, label);
const away = { target: "_blank", rel: "noopener" };
const link = (href, label) => h("a", { class: "btn-text small", href, ...away }, label, svg("ext", 16));
const spinner = () => h("span", { class: "spinner", "aria-hidden": "true" });
const none = (text) => h("p", { class: "adm-none" }, text);
const WAITING = "불러오는 중";
const waiting = () => h("p", { class: "adm-none" }, spinner(), WAITING);
/** 카드 안에서 못 불러왔을 때. '다시 시도'는 그 카드만 다시 부른다(다 부르면 명단과 신고를 본 기록이 또 남는다) */
const failed = (text, only) => h("p", { class: "adm-fail" }, h("span", { class: "error-line" }, text), btn("refresh", "다시 시도", { "data-only": only }));
const moreBtn = (adm) => h("p", { class: "adm-more" }, btn(adm, "더 보기", { "data-more": true }));
const who = (nick, tag) => h("span", { class: "adm-id" }, nick, h("i", {}, `#${tag}`));
/** '닉네임#번호' 한 글 → 번호를 옅게 */
const person = (handle) => { const i = String(handle).lastIndexOf("#"); return i < 0 ? h("span", { class: "adm-id" }, handle) : who(handle.slice(0, i), handle.slice(i + 1)); };
const lines = () => [h("p", { class: "error-line", hidden: true }), h("p", { class: "adm-msg" })];
const field = (id, name, label, attrs = {}) => h("div", {}, h("label", { class: "field-label", for: id }, label), h("input", { class: "text-input", id, name, autocomplete: "off", spellcheck: "false", ...attrs }));
const NEW_TAG = { inputmode: "numeric", maxlength: "6", placeholder: "000000", enterkeyhint: "done" };
/** 카드 하나. name 은 [data-box] 이자 '지금 볼 것'이 찾아가는 이름, side 는 제목 오른쪽(버튼 하나나 짧은 글) */
const card = (name, label, { cls = "", count = false, side = null } = {}, ...kids) => h("section", { class: `adm-card${cls}`, "data-box": name, "aria-labelledby": `adm-${name}` },
  h("div", { class: "adm-h" }, h("h3", { id: `adm-${name}`, tabindex: "-1" }, label, count ? h("span", { class: "count" }) : null), side), ...kids);
const boxOf = (name) => board.main.querySelector(`[data-box="${name}"]`);
/** 카드의 내용만 갈아 끼운다: 제목 줄과 폼, 맨 아래 오류와 결과 두 줄은 그대로 */
function fill(name, ...kids) {
  const box = boxOf(name), end = box.querySelector(":scope > .error-line");
  for (const x of [...box.children]) if (!x.matches(".adm-h, .adm-form, .error-line, .adm-msg")) x.remove();
  for (const x of kids.flat()) if (x) box.insertBefore(x, end);
}
/** 제목 옆 수(0이면 비운다. 수를 적지 않는 카드도 있다) */
function countIn(name, n) {
  const el = boxOf(name).querySelector(".adm-h .count");
  if (el) el.textContent = n ? comma(n) : "";
}
/** 누르면 새 탭으로 여는 줄: 이름과 작은 글, 오른쪽 값 */
const rowLink = (href, label, sub, value) => h("li", {}, h("a", { class: "adm-row", href, ...away }, h("span", { class: "w" }, label, sub ? h("small", {}, sub) : null),
  value === null ? null : h("span", { class: "v" }, value), svg("ext", 16)));
const row = (label, sub, value) => h("li", { class: "adm-row" }, h("span", { class: "w" }, label, sub ? h("small", {}, sub) : null), value ? h("span", { class: "v" }, value) : null);

// ---------------------------------------------------------------- 시트

/** 관리자 화면을 연다. a: app.js 의 devApi()(그리기·시트·앱 버전), opener: 연 버튼(닫으면 초점이 돌아간다) */
export async function open(a, opener) {
  api = a;
  core = core || await import("./admin-core.js");
  pub = pub || await import("./admin-status.js");
  inbox = inbox || await import("./admin-feedback.js");
  if (!sheet) build();
  plain(h("p", { class: "adm-msg", role: "status" }, "확인하는 중"));
  api.openSheet(sheet, opener);
  await enter();
}

function build() {
  document.head.append(h("style", {}, CSS));
  title = h("h2", { class: "sheet-title", id: "admin-title" }, "관리자 화면");
  small = h("div", { class: "sheet-head" }, h("div", { class: "h" }, title), h("button", { type: "button", class: "btn-text small", "data-close": true }, "닫기"));
  body = h("div", { class: "sheet-body" });
  // 모달 시트가 열려 있으면 화면의 알림 영역은 읽히지 않는다: 시트 안에 알림 영역 둘(app.js announce 도 열린 시트의 [data-live] 를 쓴다)
  sheet = h("dialog", { class: "sheet adm-sheet", id: "admin-sheet", "aria-labelledby": "admin-title" }, small, body,
    h("p", { class: "sr-only", "data-live": "status", role: "status" }),
    h("p", { class: "sr-only", "data-live": "alert", role: "alert" }));
  document.body.append(sheet);
  api.wireSheet(sheet); // 작은 시트의 머리를 끌고 재는 일이 이때 묶인다: 열린 판에서도 떼어 내지 않고 숨기기만 한다
  sheet.addEventListener("submit", (e) => { e.preventDefault(); submit(e.target); });
  sheet.addEventListener("click", (e) => {
    const b = e.target.closest("[data-adm]"), go = e.target.closest("[data-go]");
    if (b) act(b.dataset.adm, b); else if (go) goTo(go.dataset.go);
  });
  sheet.addEventListener("input", (e) => { if (e.target.type === "search") search(); });
  sheet.addEventListener("toggle", (e) => { if (e.target.open && e.target.matches(".adm-mem")) unfold(e.target); }, true); // toggle 은 위로 올라오지 않아서 내려갈 때 받는다
  sheet.addEventListener("close", () => { turn += 1; plain(); }); // 비밀번호 칸과 명단을 남기지 않는다(열 때 새로 그린다). 끝나는 때의 잠금은 그대로 건다
}

/** 작은 시트로(잠금과 안내). 열린 판은 걷어 낸다: 명단과 신고를 화면에 남기지 않는다 */
function plain(...kids) {
  if (board) { board.top.remove(); board.main.remove(); board = null; }
  clearTimeout(typing);
  sheet.classList.remove("is-board", "is-scrolled");
  small.hidden = body.hidden = false;
  title.id = "admin-title";
  body.replaceChildren(...kids);
}

/** 시트 안 알림 영역에 읽힐 글(지웠다가 조금 뒤에 넣어 같은 글도 다시 읽힌다) */
function tell(kind, text) {
  const el = sheet.querySelector(`[data-live="${kind}"]`);
  el.textContent = "";
  setTimeout(() => { el.textContent = text; }, 60);
}
/** 오류 한 줄(그 카드나 폼의 .error-line, 알림은 alert). name 이 있으면 그 칸에 aria-invalid */
function fail(scope, text, name) {
  const line = scope.querySelector(":scope > .error-line");
  if (name) scope.querySelector(`[name="${name}"]`)?.setAttribute("aria-invalid", "true");
  if (line) { line.textContent = text; line.hidden = false; }
  tell("alert", text);
}
/** 결과 한 줄(.adm-msg). 비면 자리를 차지하지 않아서(:empty) 읽어 주는 것은 시트의 알림 영역(status)이 한다 */
function note(scope, text) {
  scope.querySelector(":scope > .adm-msg").textContent = text;
  if (text) tell("status", text);
}
/** 새로 누르면 앞의 결과와 오류를 모두 지운다: 한 번에 한 카드만 말한다. 못 불러온 카드의 줄과 잠근 까닭은 그대로 */
function wipe() {
  for (const m of sheet.querySelectorAll(".adm-main .adm-msg")) m.textContent = "";
  for (const l of sheet.querySelectorAll(".error-line:not(.adm-fail > *)")) { l.hidden = true; l.textContent = ""; }
  for (const i of sheet.querySelectorAll("[aria-invalid]")) i.removeAttribute("aria-invalid");
  if (board) paintTop();
}

/** 버튼 안 진행(디자인 규칙 '상태와 피드백'): aria-busy 를 걸고, text 가 있으면 500ms 뒤 작은 스피너와 그 글(한번 뜨면 200ms 이상).
 *  이미 하는 중이면 null, 아니면 끝낼 때 부를 함수 */
function busyOn(b, text) {
  if (b.getAttribute("aria-busy") === "true") return null;
  b.setAttribute("aria-busy", "true");
  const label = b.textContent;
  let shown = 0;
  const t = text ? setTimeout(() => { shown = performance.now(); b.replaceChildren(h("span", { class: "spinner small", "aria-hidden": "true" }), text); }, 500) : 0;
  return async () => {
    clearTimeout(t);
    if (shown) {
      const left = 200 - (performance.now() - shown);
      if (left > 0) await new Promise((r) => setTimeout(r, left));
      b.textContent = label;
    }
    b.removeAttribute("aria-busy");
  };
}

/** 서버에 묻고 그에 맞는 화면(정하기, 열기, 열린 판)을 그린다. why: 비밀번호 칸 위에 적을 까닭 */
async function enter(why = "") {
  clearTimeout(timer);
  const mine = turn += 1, line = (text) => plain(h("p", { class: "adm-msg", role: "status" }, text));
  let got;
  try {
    got = await core.state();
  } catch (e) {
    if (mine === turn) line(say(e, "확인하지 못했어요"));
    return;
  }
  if (mine !== turn || !sheet.open) return;
  st = got;
  if (!st.role) line("관리자 계정이 아니에요");
  else if (st.key === "none") gate(true);
  else if (!st.until) gate(false, why);
  else paint();
}

/** 잠금: 처음이면 비밀번호 정하기(두 번 넣기), 아니면 비밀번호 넣기. 오류는 칸 아래 오류 줄 */
function gate(first, why = "") {
  const pw = (id, name, label, auto, help) => [h("label", { class: "field-label", for: id }, label),
    h("input", { class: "text-input", id, name, type: "password", autocomplete: auto, spellcheck: "false", required: true, "aria-describedby": help ? "adm-gate-help adm-gate-err" : "adm-gate-err" })];
  plain(h("form", { class: "adm-gate", "data-form": first ? "set" : "unlock", novalidate: true },
    why ? h("p", { class: "adm-msg" }, why) : null,
    first ? h("p", { class: "adm-help", id: "adm-gate-help" },
      `처음이라 비밀번호를 정해요. ${core.MIN_PASSWORD}자 이상, 문장처럼 길게 정해 주세요. 비밀번호는 어디에도 저장되지 않아서 잊으면 주인이 처음으로 돌려야 해요`) : null,
    ...pw("adm-pw", "pw", "비밀번호", first ? "new-password" : "current-password", first),
    ...(first ? pw("adm-pw2", "pw2", "한 번 더", "new-password") : []),
    h("p", { class: "error-line", id: "adm-gate-err", hidden: true }),
    submitBtn(first ? "정하고 열기" : "열기")));
  body.querySelector("#adm-pw").focus();
  if (why) tell("status", why);
}

// ---------------------------------------------------------------- 열린 판

function paint() {
  const owner = st.role === "owner", col = (cls, ...kids) => h("div", { class: `adm-col${cls}` }, ...kids);
  const mine = card("mine", "내 설정", {}, h("ul", { class: "adm-list" },
    h("li", { class: "adm-row" }, h("span", { class: "w" }, "개발자 메뉴", h("small", {}, "테마와 시험 기능, 기기 정보예요. 이 기기에서만 바뀌어요")), h("span", { class: "acts" }, btn("dev", "열기"))),
    h("li", { class: "adm-row" }, h("span", { class: "w" }, "내 비밀번호"), h("span", { class: "acts" }, btn("pw-open", "바꾸기", { "aria-expanded": "false" })))),
  h("form", { class: "adm-form", "data-form": "change", novalidate: true, hidden: true }, h("div", { class: "adm-two" },
    field("adm-new", "new", "새 비밀번호", { type: "password", autocomplete: "new-password" }), field("adm-new2", "new2", "한 번 더", { type: "password", autocomplete: "new-password" })), ...lines(), submitBtn("바꾸기")), ...lines());
  plain();
  small.hidden = body.hidden = true;
  title.removeAttribute("id"); // 시트의 이름은 판의 제목이 잇는다
  const list = core.membersOpen(); // 한 번만 정한다: 열어 둔 채 12월 24일이 되어도 그린 카드와 부르는 것이 어긋나지 않게
  board = { owner, list, at: new Date(), todo: new Map(), told: false, check: null, found: null, next: null, // next: 기록의 다음 쪽
    members: { rows: [], extra: [], asked: [], el: new Map(), next: null, tail: waiting }, reports: { open: [], done: null, shown: false },
    top: h("div", { class: "adm-top" }, h("h2", { id: "admin-title", tabindex: "-1" }, "관리자 화면"), h("p", {}), h("p", { class: "error-line", hidden: true }),
      h("span", { class: "acts" }, btn("refresh", "새로고침"), btn("lock", "잠그기"), h("button", { type: "button", class: "btn-text small", "data-close": true }, "닫기"))),
    main: h("div", { class: "adm-main" }, h("section", { class: "adm-now", "aria-label": "지금 볼 것" }), h("div", { class: "adm-grid" },
      col("", membersCard(list), card("orphans", "지운 계정이 남긴 번호와 열쇠", { side: btn("orphans", "찾기") }, h("p", { class: "adm-note" }, ORPHANS), ...lines()), owner ? null : mine),
      col("", card("reports", "닉네임 신고", { cls: " adm-fill", count: true, side: btn("closed", "끝낸 신고도 보기") }, waiting(), ...lines()),
        card("feedback", "의견", { count: true, side: link(inbox.PAGE, "모두 보기") }, owner ? tokenForm() : null, waiting(), ...lines()),
        card("issues", "공개 저장소 이슈", { count: true, side: link(`${pub.PAGE}/issues`, "모두 보기") }, waiting()),
        card("links", "바로 가기", {}, h("ul", { class: "adm-links" }, [["Firebase 콘솔", CONSOLE], ["Google Cloud", "https://console.cloud.google.com/"],
          ["Play Console", "https://play.google.com/console/"], ["GitHub Actions", `${pub.PAGE}/actions`], ["비공개 저장소", inbox.PAGE]].map(([label, href]) => h("li", {}, link(href, label)))))),
      col(" adm-run", card("jobs", "자동 작업", {}, jobList(pub.blank(), WAITING)), card("live", "버전", {}, liveList(null, WAITING)), card("data", "자료", { cls: " adm-fill" }, waiting())),
      owner ? col(" adm-wide", card("logs", "관리자 기록", { cls: " adm-grow", side: h("small", {}, "1년 동안 보관해요") }, waiting(), ...lines())) : null,
      owner ? col(" adm-me", card("admins", "관리자", { cls: " adm-fill", count: true, side: btn("add-open", "더하기", { "aria-expanded": "false" }) },
        h("form", { class: "adm-form", "data-form": "add", novalidate: true, hidden: true }, h("div", { class: "adm-inline" }, field("adm-add", "who", "닉네임#번호", { placeholder: "닉네임#482193", enterkeyhint: "done" }), submitBtn("더하기")),
          ...lines(), h("p", { class: "adm-note" }, "더한 사람은 처음 들어올 때 자기 비밀번호를 정해요")), waiting(), ...lines()), mine) : null)) };
  sheet.classList.add("is-board");
  sheet.prepend(board.top, board.main);
  board.main.addEventListener("scroll", () => sheet.classList.toggle("is-scrolled", board !== null && board.main.scrollTop > 0), { passive: true });
  board.top.querySelector("h2").focus();
  paintNow();
  loadAll();
  // 열린 시간이 끝나면 연결을 새로 잇고(그동안 맺은 읽기 연결을 버린다) 잠금 화면으로. 서버는 그때부터 받지 않는다
  timer = setTimeout(() => { core.reconnect().catch(() => null).then(() => { if (sheet.open) enter(ERR.LOCKED); }); }, Math.max(1000, new Date(st.until).getTime() - Date.now() + 500));
}

/** 판의 머리: 자료를 받은 때와 저절로 잠기는 때. error 가 있으면 그 자리에 오류를(잠그지 못했을 때) */
function paintTop(error = "") {
  const [p, line] = board.top.querySelectorAll(":scope > p");
  p.textContent = `${clock(board.at)} 기준 · ${clock(st.until)}까지 열려 있어요`;
  line.textContent = error;
  line.hidden = !error;
  p.hidden = !!error;
}

/** 카드마다 부르는 일: get 으로 받아 put 으로 그린다. 못 받으면 그 카드에 text 와 '다시 시도'. 제목 아래를 통째로 바꾸면 안 되는 카드는 wait(다시 부르는 동안)와 miss(못 받음)가 따로 있다 */
const LOAD = {
  jobs: { get: () => pub.runs(), put: putRuns, text: GITHUB, wait: () => noRuns(WAITING, WAITING), miss: (line) => noRuns("결과 모름", "배포 시각 모름", line) },
  issues: { get: () => pub.issues(), put: putIssues, text: GITHUB },
  data: { get: () => pub.facts(), put: putFacts, text: "자료를 불러오지 못했어요" },
  feedback: { get: () => Promise.all([core.feedbackUse(), board.owner ? inbox.list() : {}]), put: putFeedback, text: "의견을 불러오지 못했어요" },
  members: { get: () => core.members(), put: putMembers, text: "명단을 불러오지 못했어요", wait: () => noMembers(waiting), miss: (line) => noMembers(() => line) },
  reports: { get: () => core.reports({ all: board.reports.shown }), put: putReports, text: "신고를 불러오지 못했어요" },
  logs: { get: () => core.logs(), put: putLogs, text: "기록을 불러오지 못했어요" },
  admins: { get: () => core.admins(), put: putAdmins, text: "관리자 목록을 불러오지 못했어요" },
};
async function load(name) {
  const mine = board, { get, put, text, miss = (line) => { fill(name, line); countIn(name, 0); } } = LOAD[name];
  try {
    const got = await get();
    if (board === mine) await put(got);
  } catch (e) {
    if (board !== mine || await gone(e)) return;
    mine.todo.set(name, name === "jobs" ? [UNKNOWN] : null); // null 은 확인하지 못한 것: '지금 볼 것이 없어요'라고 하지 않게
    miss(failed(text, name));
  }
  if (board === mine) paintNow();
}
/** 관리자 기록은 명단과 신고를 본 기록이 남은 다음에 읽는다(그 줄까지 보이게) */
async function loadAll() {
  const mine = board;
  mine.at = new Date();
  paintTop();
  await Promise.all([load("jobs"), load("issues"), load("data"), load("feedback"), mine.owner ? load("admins") : null,
    Promise.all([load("reports"), mine.list ? load("members") : null]).then(() => (mine.owner && board === mine ? load("logs") : null))]);
}

/** 서버가 잠겼다고 하면 한 번 더 묻는다(카드 여럿이 한꺼번에 막혀도 한 번). 정말 잠겼으면 잠금 화면으로 가고 true. 아직 열린 시간이면 그 카드만 못 불러온 것으로 둔다(false) */
async function gone(e) {
  if (!e || !["LOCKED", "SIGNED_OUT"].includes(e.code)) return false;
  const mine = board;
  if (!mine) return true;
  mine.check = mine.check || core.state().then((s) => !s.until, () => true).finally(() => { mine.check = null; });
  const out = await mine.check;
  if (out && board === mine) await enter(ERR.LOCKED);
  return board !== mine;
}
/** 누른 것이 안 됐을 때: 잠겼으면 잠금 화면으로, 아니면 그 카드나 폼의 오류 줄에 */
async function oops(e, scope, fallback, name) {
  if (await gone(e)) return;
  if (scope.isConnected) fail(scope, e && e.code === "LOCKED" ? fallback : say(e, fallback), name);
}

// ---------------------------------------------------------------- 지금 볼 것

/** 손을 대야 하는 것만 모은 띠. 카드를 다 확인하기 전에는 '없어요'라고 하지 않는다 */
function paintNow() {
  const box = board.main.querySelector(".adm-now"), need = ["reports", "jobs", ...(board.owner ? ["logs"] : [])];
  const items = [...board.todo.values()].flatMap((x) => x || []).sort((a, b) => a.order - b.order);
  const on = box.contains(document.activeElement) ? document.activeElement.dataset.key : "";
  const done = need.every((k) => board.todo.has(k)), sure = need.every((k) => board.todo.get(k) !== null);
  box.replaceChildren(...(items.length ? [h("h3", {}, "지금 볼 것"), h("ul", {}, items.map((t) => h("li", {}, t.href
    ? h("a", { class: `adm-todo${t.bad ? " is-bad" : ""}`, href: t.href, ...away, "data-key": t.text }, svg(t.icon), t.text, svg("ext", 16))
    : h("button", { class: `adm-todo${t.bad ? " is-bad" : ""}`, type: "button", "data-go": t.go, "data-key": t.text }, svg(t.icon), t.text, svg("next", 16)))))]
    : [h("p", { class: "adm-clear" }, ...(!done ? [spinner(), "확인하는 중"] : sure ? [svg("ok"), "지금 볼 것이 없어요"] : ["지금 볼 것을 확인하지 못했어요"]))]));
  if (on) [...box.querySelectorAll("[data-key]")].find((x) => x.dataset.key === on)?.focus(); // 다시 그려도 초점은 그 칸에
  if (done && !board.told) { // 처음 다 확인했을 때 한 번 읽힌다
    board.told = true;
    tell("status", items.length ? `지금 볼 것. ${items.map((t) => t.text).join(", ")}` : box.textContent);
  }
}
/** 띠에서 고른 카드로: 보이게 내리고 제목에 초점, 어디인지 알게 테두리가 잠깐 */
function goTo(name) {
  const c = boxOf(name);
  c.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  c.classList.remove("is-hit");
  void c.offsetWidth; // 이어서 또 눌러도 처음부터 보이게
  c.classList.add("is-hit");
  setTimeout(() => c.classList.remove("is-hit"), 1200);
  c.querySelector("h3").focus({ preventScroll: true });
}

// ---------------------------------------------------------------- 회원

function membersCard(list) {
  if (list) {
    return card("members", "닉네임을 정한 회원", { cls: " adm-grow", count: true },
      h("label", { class: "searchbox" }, svg("search"), h("input", { type: "search", placeholder: "닉네임이나 번호로 찾기", "aria-label": "회원 찾기", autocomplete: "off", spellcheck: "false", enterkeyhint: "search" })),
      h("div", { class: "adm-scroll" }, waiting()), ...lines());
  }
  return card("members", "닉네임을 정한 회원", { cls: " adm-grow" }, h("p", { class: "adm-note" }, ERR.NOT_YET),
    h("form", { class: "adm-form", "data-form": "retag", novalidate: true }, h("h4", {}, "번호 바꿔 주기"),
      h("div", { class: "adm-two" }, field("adm-retag-from", "from", "닉네임#번호", { placeholder: "닉네임#482193", enterkeyhint: "next" }), field("adm-retag-to", "to", "새 번호", NEW_TAG)),
      ...lines(), submitBtn("바꾸기")));
}
const askedKey = () => pub.memberKey(boxOf("members").querySelector('input[type="search"]').value);

/** 명단의 첫 쪽(새로고침이면 편 줄과 찾은 것도 버린다). 명단은 볼 때마다 서버에 기록이 남는다(admin-core members) */
function putMembers(r) {
  Object.assign(board.members, { rows: r.rows, next: r.next, extra: [], asked: [], el: new Map(), tail: null });
  countIn("members", r.total);
  search(); // 명단이 오기 전에 찾는 글을 적어 두었으면 그 글로
}

/** 명단을 부르는 동안과 못 불러왔을 때: 줄 아래(tail)에 그 글 */
function noMembers(tail) {
  board.members.tail = tail;
  paintMembers();
}

/** 찾는 글에 맞는 줄만 그린다. 찾지 않을 때 맨 아래는 '더 보기' */
function paintMembers() {
  const m = board.members, key = askedKey(), list = boxOf("members").querySelector(".adm-scroll");
  const rows = key ? [...m.rows, ...m.extra].filter((r) => pub.memberHit(r, key)) : m.rows;
  for (const [r, d] of m.el) if (!rows.includes(r)) d.open = false;
  const end = m.tail ? m.tail() : key ? (rows.length ? null : none("검색 결과가 없어요")) : m.next ? moreBtn("members") : rows.length ? null : none("닉네임을 정한 회원이 없어요");
  list.replaceChildren(...rows.map(memberRow), ...(end ? [end] : []));
  return rows.length;
}

/** 찾기: 불러온 줄에서 바로 거르고, 명단을 덜 불러왔으면 잠깐 멈췄을 때 서버에 앞글자로 묻는다.
 *  다 받은 답의 앞글자에 이어 적은 것은 다시 묻지 않는다(물을 때마다 명단을 본 기록이 남는다) */
function search() {
  clearTimeout(typing);
  const mine = board, m = mine.members, key = askedKey();
  if (m.tail && !m.rows.length) return; // 명단이 아직 오지 않았거나 못 불러왔다
  const known = !key || key === "#" || !m.next || m.asked.some((a) => (a.all ? key.startsWith(a.key) : a.key === key));
  m.tail = known ? null : waiting;
  paintMembers();
  if (known) return;
  typing = setTimeout(async () => {
    try {
      const r = await core.findMembers(key);
      if (board !== mine) return;
      m.asked.push({ key, all: !r.more });
      m.extra.push(...r.rows.filter((x) => ![...m.rows, ...m.extra].some((y) => y.uid === x.uid)));
      if (askedKey() !== key) return; // 그사이 더 적었다: 그 글로 다시 묻는 중이다
      m.tail = null;
      const n = paintMembers();
      tell("status", n ? `결과 ${comma(n)}명` : "검색 결과가 없어요");
    } catch (e) {
      if (board !== mine || await gone(e) || askedKey() !== key) return;
      m.tail = () => failed(LOAD.members.text, "find");
      paintMembers();
    }
  }, 600);
}

async function moreMembers() {
  const mine = board, m = mine.members;
  try {
    const r = await core.members({ after: m.next }), from = m.rows.length;
    if (board !== mine) return;
    for (const x of r.rows) { // 찾아서 먼저 받아 둔 줄이면 그 줄을 그대로 쓴다(편 자리가 남게)
      const i = m.extra.findIndex((y) => y.uid === x.uid);
      m.rows.push(i < 0 ? x : m.extra.splice(i, 1)[0]);
    }
    m.next = r.next;
    countIn("members", r.total);
    paintMembers();
    if (m.rows[from]) m.el.get(m.rows[from])?.querySelector("summary").focus(); // 누른 '더 보기'는 새로 그려진다
    tell("status", `${comma(r.rows.length)}줄을 더 불러왔어요`);
  } catch (e) { await oops(e, boxOf("members"), LOAD.members.text); }
}

/** 회원 한 줄: 닉네임#번호, 학교 계정(본인이 보이게 둔 사람만). 누르면 그 자리에서 펴진다(한 번에 하나) */
function memberRow(r) {
  const { el } = board.members;
  if (!el.has(r)) {
    const d = h("details", { class: "adm-mem", name: "adm-mem" },
      h("summary", { class: "adm-row" }, h("span", { class: "w" }, who(r.nick, r.tag)), r.school ? h("small", {}, "학교 계정") : null, svg("down")),
      h("div", { class: "in" }, h("p", {}), h("form", { class: "adm-inline", "data-form": "retag", novalidate: true }, field(`adm-to-${serial += 1}`, "to", "새 번호", NEW_TAG), submitBtn("바꾸기")), ...lines()));
    d.member = r;
    el.set(r, d);
  }
  return el.get(r);
}

/** 편 줄의 신고 하나. 누구 것인지는 줄에 있으니 까닭이 먼저다. 이름을 첫머리에 두면 신고한 사람으로 읽혀서, 무엇인지 밝혀 아래에 둔다(라이팅 12/17) */
const gotRow = (r) => h("li", { class: "adm-row" }, h("span", { class: "w" }, REASON[r.reason] || r.reason, h("small", {}, [pub.when(r.created), `신고 당시 ${r.handle}`].filter(Boolean).join(" · ")),
  r.note ? h("span", { class: "m" }, r.note) : null), r.state === "closed" ? h("small", {}, "끝냄") : null);
/** 편 줄: 그 사람이 받은 신고(끝낸 것까지). 처음 펼 때 한 번 읽고, 있으면 서버에 '신고 보기' 기록이 남는다 */
async function unfold(d) {
  if (d.dataset.asked) return;
  d.dataset.asked = "1";
  const mine = board, p = d.querySelector(".in > p");
  p.hidden = false;
  p.textContent = "불러오는 중";
  try {
    const got = await core.reportsOf(d.member.uid, d.member.tag);
    if (board !== mine) return;
    p.textContent = got.length ? `받은 신고 ${comma(got.length)}건` : "받은 신고가 없어요";
    if (got.length) p.after(h("ul", { class: "adm-list" }, got.map(gotRow)));
  } catch (e) {
    delete d.dataset.asked; // 접었다 펴면 다시 묻는다
    p.hidden = true;
    if (board === mine) await oops(e, d.querySelector(".in"), LOAD.reports.text);
  }
}

// ---------------------------------------------------------------- 지운 계정이 남긴 번호와 열쇠

/** 수만 보인다(닉네임이 든 열쇠 이름은 보이지 않는다). 계정마다 하나씩 읽는 일이라 열 때 저절로 찾지 않는다 */
async function orphanStep(b, clean) {
  const mine = board, box = boxOf("orphans"), text = (t) => { box.querySelector(".adm-note").textContent = t; tell("status", t); };
  try {
    const got = await (clean ? core.cleanOrphans(mine.found) : core.orphans());
    if (board !== mine) return null;
    const left = clean ? 0 : got.numbers.length + got.handles.length;
    if (clean) text(`정리했어요 · 번호 ${got.numbers}개 · 열쇠 ${got.handles}개`);
    else text(left ? `번호 ${got.numbers.length}개 · 열쇠 ${got.handles.length}개` : "남은 것이 없어요");
    mine.found = left ? got : null;
    mine.todo.set("due", []);
    mine.todo.set("orphans", left ? [{ order: 4, icon: "key", text: `남은 번호와 열쇠 ${left}개`, go: "orphans" }] : []);
    paintNow();
    return () => { b.textContent = left ? "정리" : "찾기"; b.dataset.adm = left ? "clean" : "orphans"; };
  } catch (e) {
    await oops(e, box, clean ? "정리하지 못했어요" : "찾지 못했어요");
    return null;
  }
}

// ---------------------------------------------------------------- 신고

/** 신고 한 줄: 그때 닉네임#번호, 까닭과 보낸 때, 덧붙인 말. 신고한 사람은 보이지 않는다(법무 11/17) */
const reportRow = (r) => h("li", { class: "adm-row" }, h("span", { class: "w" }, person(r.handle), h("small", {}, [REASON[r.reason] || r.reason, pub.when(r.created)].filter(Boolean).join(" · ")),
  r.note ? h("span", { class: "m" }, r.note) : null),
r.state === "closed" ? h("small", {}, "끝냄") : h("button", { type: "button", class: "btn-add", "data-adm": "close", "data-id": r.id }, "끝내기"));

function putReports(list) {
  const r = board.reports;
  r.open = list.filter((x) => x.state !== "closed");
  r.done = r.shown ? list.filter((x) => x.state === "closed") : null; // 접어 둔 것은 다시 펼 때 새로 읽는다
  paintReports();
}
function paintReports() {
  const r = board.reports, n = r.open.length;
  countIn("reports", n);
  fill("reports", n ? h("ul", { class: "adm-list" }, r.open.map(reportRow)) : none("남은 신고가 없어요"),
    r.shown && r.done.length ? h("ul", { class: "adm-list adm-done" }, r.done.map(reportRow)) : null);
  board.todo.set("reports", n ? [{ order: 1, icon: "flag", bad: true, text: `닉네임 신고 ${comma(n)}건`, go: "reports" }] : []);
}

/** 신고 하나를 끝낸다. 초점은 다음 줄(없으면 앞 줄, 그것도 없으면 제목) */
async function closeReport(b) {
  const mine = board, box = boxOf("reports"), r = mine.reports;
  try {
    await core.closeReport(b.dataset.id);
    if (board !== mine) return;
    const i = r.open.findIndex((x) => x.id === b.dataset.id), [x] = i < 0 ? [] : r.open.splice(i, 1);
    if (x && r.done) r.done.unshift({ ...x, state: "closed" });
    paintReports();
    paintNow();
    const left = r.open.length, rest = box.querySelectorAll('[data-adm="close"]');
    note(box, left ? `끝냈어요 · 남은 신고 ${comma(left)}건` : "끝냈어요");
    (rest[Math.min(Math.max(i, 0), rest.length - 1)] || box.querySelector("h3")).focus();
  } catch (e) { await oops(e, box, "끝내지 못했어요"); }
}

/** 끝낸 신고를 아래에 잇거나 도로 접는다. 처음 펼 때만 서버에서 읽는다 */
async function toggleClosed(b) {
  const mine = board, box = boxOf("reports"), r = mine.reports;
  try {
    const list = r.shown || r.done ? null : await core.reports({ all: true });
    if (board !== mine) return null;
    r.shown = !r.shown;
    if (list) putReports(list); else paintReports();
    paintNow();
    if (r.shown && !r.done.length) note(box, "끝낸 신고가 없어요");
    return () => { b.textContent = r.shown ? "남은 신고만 보기" : "끝낸 신고도 보기"; };
  } catch (e) {
    await oops(e, box, LOAD.reports.text);
    return null;
  }
}

// ---------------------------------------------------------------- 의견(비공개 저장소의 열린 이슈)

/** 토큰을 넣는 칸(주인만, 아직 안 넣었거나 못 쓸 때만 보인다). 비밀번호 칸으로 만들지 않는다: 브라우저가 저장해 둔 다른 비밀번호를 채우거나 토큰을 저장하겠다고 묻는다 */
const tokenForm = () => h("form", { class: "adm-form", "data-form": "link", novalidate: true, hidden: true },
  h("div", { class: "adm-inline" }, field("adm-token", "token", "GitHub 토큰", { placeholder: "github_pat_", enterkeyhint: "done" }), submitBtn("연결")), ...lines(),
  h("p", { class: "adm-note" }, "토큰을 넣으면 열린 의견이 여기에 나와요. 만들 때 저장소는 ", h("b", {}, "tt-wizard-feedback"), " 하나만 골라 주세요. 토큰은 관리자 비밀번호로 잠가 이 브라우저에만 저장해요"),
  h("p", { class: "adm-later" }, link(inbox.NEW_TOKEN, "토큰 만들기")));

/** 이번 한 시간에 받은 수와 열린 의견(번호, 종류, 옮긴 날). 글은 여기 없고 줄을 누르면 GitHub 에서 열린다 */
function putFeedback([use, got]) {
  const form = boxOf("feedback").querySelector("form"), rows = got.rows || [];
  if (form) form.hidden = got.why === undefined;
  if (got.why) Object.assign(form.querySelector(".error-line"), { textContent: ERR[got.why], hidden: false });
  countIn("feedback", rows.length);
  fill("feedback", h("p", { class: "adm-note" }, `이번 한 시간에 받은 의견 ${comma(use.n)}개 · 한 시간에 ${use.max}개까지`),
    got.shut ? h("p", { class: "adm-fail" }, h("span", {}, "열린 의견은 비밀번호를 다시 넣으면 나와요"), btn("again", "비밀번호 넣기")) : null,
    !got.rows ? null : rows.length ? h("ul", { class: "adm-list" }, rows.slice(0, 5).map((x) => rowLink(x.url, KIND[x.kind] || "의견", `#${x.number} · ${pub.day(x.at)}`, null))) : none("열린 의견이 없어요"));
}

// ---------------------------------------------------------------- 자동 작업, 버전, 자료, 공개 저장소 이슈

/** 작업 여섯 줄. 모르는 것(none)은 점선 아이콘과 unknown */
const jobList = (jobs, unknown) => h("ul", { class: "adm-jobs" }, jobs.map((j) => h("li", {}, h("a", { class: `adm-job is-${j.state}`, href: j.url, ...away }, svg(j.state),
  h("span", { class: "w" }, h("b", {}, j.name), h("small", {}, j.state === "none" ? unknown : `${JOB[j.state]} · ${pub.when(j.at)}`))))));
/** 웹에 나가 있는 것과 아직 안 나간 커밋, 이 웹 코드의 앱 버전(스토어 심사 중이면 아직 나가지 않은 버전이다). 웹이 언제 나갔는지 모르면 unknown */
const liveList = (r, unknown) => h("ul", { class: "adm-list" }, r && r.main ? rowLink(r.main.url, "main(배포 전)", r.main.title, pub.when(r.main.at)) : null,
  r && r.web ? rowLink(r.web.url, "웹", r.web.title, pub.when(r.web.at)) : rowLink(`${pub.PAGE}/actions/workflows/pages.yml`, "웹", unknown, ""),
  row("앱", "", api.info().version));
/** 아직 모르는 동안(불러오는 중, 못 받음)에도 작업 이름과 앱 버전은 남긴다 */
function noRuns(job, web, line = null) {
  fill("jobs", line, jobList(pub.blank(), job));
  fill("live", liveList(null, web));
}
function putRuns(r) {
  fill("jobs", jobList(r.jobs, "결과 모름"));
  fill("live", liveList(r, "배포 시각 모름"));
  board.todo.set("jobs", [...r.jobs.filter((j) => j.state === "bad").map((j) => ({ order: 2, icon: "bad", bad: true, text: `${j.name} 실패`, href: j.url })),
    ...(r.old ? [{ order: 3, icon: "old", text: "편람 갱신한 지 하루 넘음", href: `${pub.PAGE}/actions/workflows/sync.yml` }] : []),
    ...(r.jobs.some((j) => j.state === "none") ? [UNKNOWN] : [])]);
}
function putIssues(r) {
  countIn("issues", r.count);
  fill("issues", r.count ? h("ul", { class: "adm-list" }, r.rows.map((x) => rowLink(x.url, x.title, `#${x.number} · ${pub.day(x.at)}`, null))) : none("열린 이슈가 없어요"));
}
function putFacts(r) {
  const date = (d) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
  fill("data", h("ul", { class: "adm-list" }, r.terms.map((t) => row(t.name, t.rooms === null ? "" : t.rooms ? `최근 30일에 강의실이 바뀐 분반 ${comma(t.rooms)}개` : "최근 30일에 바뀐 강의실 없음", t.at ? `${pub.when(t.at)} 기준` : "")),
    r.policy ? row("개인정보 처리방침", r.policy.next ? `다음 버전 ${date(r.policy.next)}` : "다음 버전 없음", r.policy.on ? `${date(r.policy.on)} 시행` : "") : null));
}

// ---------------------------------------------------------------- 관리자 기록(주인만)

/** 기록 한 줄: 언제, 누가, 한 일, 내용(계정 번호. 명단과 남은 것 찾기는 본 것의 수), 기기 */
function logRow(r) {
  const n = comma(r.n), tags = r.who.split(",").filter((x) => x && x !== "all").map((x) => `#${x}`);
  const of = r.act === "members" ? (r.who === "all" ? `전체 ${n}명` : `${n}명`) : r.act === "orphans" ? `${n}개 확인` : r.act === "clean" ? `${n}개` : r.act === "reports" && !tags.length ? `${n}건`
    : r.act === "retag" && tags.length === 2 ? `${tags[0]}에서 ${tags[1]}${ro(tags[1])}` : tags.join(", ");
  return h("tr", {}, h("td", {}, pub.when(r.at)), h("td", {}, r.me ? "나" : r.by ? person(r.by) : "지운 계정"), h("td", { class: "act" }, ACT[r.act] || r.act), h("td", { class: "of" }, of), h("td", {}, r.device));
}
async function putLogs(r) {
  const mine = board;
  mine.next = r.next;
  fill("logs", h("div", { class: "adm-scroll", tabindex: "0", role: "group", "aria-labelledby": "adm-logs" }, h("table", { class: "adm-log" },
    h("thead", {}, h("tr", {}, ["언제", "누가", "한 일", "내용", "기기"].map((x) => h("th", { scope: "col" }, x)))), h("tbody", {}, r.rows.map(logRow))), r.next ? moreBtn("logs") : null));
  const c = await core.chores(r).catch(() => null); // 기록은 보인다: 띠만 모른다고 한다
  if (board !== mine) return;
  mine.todo.set("due", c && c.due ? [{ order: 5, icon: "key", text: "남은 번호와 열쇠 찾은 지 5일 넘음", go: "orphans" }] : []);
  mine.todo.set("logs", c && (c.old ? [{ order: 6, icon: "old", text: `콘솔에서 지울 관리자 기록 ${comma(c.old)}개`, href: `${CONSOLE}project/_/firestore` }] : []));
}
async function moreLogs() {
  const mine = board, box = boxOf("logs");
  try {
    const r = await core.logs({ after: mine.next });
    if (board !== mine) return;
    mine.next = r.next;
    box.querySelector("tbody").append(...r.rows.map(logRow));
    if (!r.next) { box.querySelector(".adm-more").remove(); box.querySelector(".adm-scroll").focus({ preventScroll: true }); } // 누른 '더 보기'가 사라진다
    tell("status", `${comma(r.rows.length)}줄을 더 불러왔어요`);
  } catch (e) { await oops(e, box, LOAD.logs.text); }
}

// ---------------------------------------------------------------- 관리자(주인만)와 내 설정

function putAdmins(rows) {
  countIn("admins", rows.length);
  fill("admins", h("ul", { class: "adm-list" }, rows.map((r) => h("li", { class: "adm-row" },
    h("span", { class: "w" }, r.nick ? who(r.nick, r.tag) : "닉네임 없음", h("small", {}, [r.role === "owner" ? "주인" : "관리자", r.me ? "나" : "", pub.when(r.added)].filter(Boolean).join(" · "))),
    r.me ? null : h("span", { class: "acts" }, btn("reset", "비밀번호 처음으로", { "data-uid": r.uid }), btn("remove", "빼기", { class: "btn-text small danger", "data-uid": r.uid }))))));
}
async function changeAdmin(b, remove) {
  const mine = board, box = boxOf("admins"), { uid } = b.dataset;
  try {
    await (remove ? core.removeAdmin(uid) : core.resetPassword(uid));
    if (board !== mine) return;
    await load("admins");
    if (board !== mine) return;
    note(box, remove ? "관리자에서 뺐어요" : "비밀번호를 처음으로 돌렸어요. 다음에 들어올 때 새로 정해요");
    (box.querySelector(`[data-adm="reset"][data-uid="${uid}"]`) || box.querySelector("ul [data-adm]") || box.querySelector("h3")).focus(); // 다시 그려서 누른 버튼이 사라졌다
  } catch (e) { await oops(e, box, remove ? "관리자에서 빼지 못했어요" : "비밀번호를 처음으로 돌리지 못했어요"); }
}

/** 접어 둔 폼을 펴고 접는다(더하기, 내 비밀번호). 편 동안 버튼은 '닫기' */
function fold(b, kind, label) {
  const f = b.closest(".adm-card").querySelector(`[data-form="${kind}"]`);
  f.hidden = !f.hidden;
  b.textContent = f.hidden ? label : "닫기";
  b.setAttribute("aria-expanded", String(!f.hidden));
  if (f.hidden) f.reset(); else f.querySelector("input").focus();
}

/** 개발자 메뉴(js/dev.js, 이 기기 도구): 열린 동안만. 서버에 한 번 더 물어 잠겼으면 잠금 화면으로 간다.
 *  관리자 화면은 닫히고(시트 위에 시트를 띄우지 않는다) 개발자 메뉴를 닫으면 계정 화면의 '관리자 화면' 줄로 초점이 돌아간다 */
async function openDev() {
  const box = boxOf("mine");
  let now;
  try { now = await core.state(); } catch (e) { if (box.isConnected) fail(box, say(e, "확인하지 못했어요")); return; }
  if (!box.isConnected) return;
  if (!now.until) { await enter(ERR.LOCKED); return; }
  let dev;
  try { dev = await import("./dev.js"); } catch { fail(box, "개발자 메뉴를 불러오지 못했어요"); return; }
  if (box.isConnected) dev.open(api, sheet.returnTo);
}

async function lockNow() {
  try {
    await core.lock();
  } catch (e) {
    if (!board) return;
    const text = `잠그지 못했어요. ${ERR[e && e.code === "OFFLINE" ? "OFFLINE" : ""] || "다시 해 주세요"}`;
    paintTop(text);
    tell("alert", text);
    return;
  }
  if (sheet.open) await enter("잠갔어요");
}

// ---------------------------------------------------------------- 누르기

async function submit(form) {
  const b = form.querySelector('button[type="submit"]'), kind = form.dataset.form, scope = form.closest(".in") || form;
  const val = (name) => (form.elements[name] ? form.elements[name].value : "");
  if (b.getAttribute("aria-busy") === "true") return;
  wipe();
  if (kind === "set" && val("pw") !== val("pw2")) { fail(form, "두 비밀번호가 달라요", "pw2"); return; }
  if (kind === "change" && val("new") !== val("new2")) { fail(form, "두 비밀번호가 달라요", "new2"); return; }
  const stop = busyOn(b, PROGRESS[kind]), gated = kind === "set" || kind === "unlock";
  if (!stop) return;
  let missed = false;
  try {
    if (gated) {
      await (kind === "set" ? core.setPassword(val("pw")) : core.unlock(val("pw")));
      if (sheet.open) await enter();
    } else if (kind === "retag") {
      const d = form.closest("details"), r = await core.retag(d ? `${d.member.nick}#${d.member.tag}` : val("from"), val("to"));
      if (d) { d.member.tag = r.tag; d.querySelector(".adm-id i").textContent = `#${r.tag}`; }
      form.reset();
      note(scope, r.from === r.tag ? "이미 그 번호예요" : `${r.nick}#${r.tag}${ro(r.tag)} 바꿨어요`);
    } else if (kind === "add") {
      const r = await core.addAdmin(val("who"));
      form.reset();
      note(form, `관리자로 더했어요 · ${r.nick}#${r.tag}`);
      if (board) load("admins");
    } else if (kind === "change") {
      await core.changePassword(val("new"));
      form.reset();
      note(form, "비밀번호를 바꿨어요");
    } else if (kind === "link") {
      const mine = board;
      await inbox.link(val("token"));
      form.reset();
      await load("feedback");
      if (board === mine) { // 넣는 칸이 사라진다
        note(boxOf("feedback"), "연결했어요");
        boxOf("feedback").querySelector("h3").focus();
      }
    }
  } catch (e) {
    missed = true;
    const name = FIELD[kind][e && e.code];
    if (!gated) await oops(e, scope, CANT[kind], name); else if (form.isConnected) fail(form, say(e, CANT[kind]), name);
  } finally {
    await stop();
    if (gated) {
      for (const i of form.querySelectorAll('input[type="password"]')) i.value = "";
      if (missed && form.isConnected) form.querySelector("#adm-pw").focus(); // 틀렸으면 다시 넣을 칸으로
    }
  }
}

const DO = {
  async refresh(b) {
    const mine = board, { only } = b.dataset;
    if (!only) {
      await loadAll();
      if (board === mine) tell("status", `${clock(mine.at)} 기준`);
      return;
    }
    boxOf(only === "find" ? "members" : only).querySelector("h3").focus({ preventScroll: true }); // 누른 '다시 시도'가 사라진다
    if (only === "find") { search(); return; }
    (LOAD[only].wait || (() => fill(only, waiting())))();
    await load(only);
  },
  lock: lockNow, dev: openDev, members: moreMembers, logs: moreLogs, close: closeReport, closed: toggleClosed,
  again: () => gate(false, "비밀번호를 다시 넣으면 열린 의견이 나와요"), orphans: (b) => orphanStep(b, false), clean: (b) => orphanStep(b, true), reset: (b) => changeAdmin(b, false), remove: (b) => changeAdmin(b, true),
};
async function act(k, b) {
  if (k === "add-open") { wipe(); fold(b, "add", "더하기"); return; }
  if (k === "pw-open") { wipe(); fold(b, "change", "바꾸기"); return; }
  if ((k === "reset" || k === "remove") && !b.dataset.armed) { // 두 번 눌러야 한다(4초 안에. 개발자 메뉴의 '기록 모두 지우기'와 같다)
    b.dataset.armed = "1";
    const text = b.textContent;
    b.textContent = k === "reset" ? "정말 처음으로" : "정말 빼기";
    setTimeout(() => { delete b.dataset.armed; b.textContent = text; }, 4000);
    return;
  }
  const stop = busyOn(b, b.dataset.only ? WAITING : PROGRESS[k]);
  if (!stop) return;
  wipe();
  let after = null;
  try { after = await DO[k](b); } finally { await stop(); }
  if (typeof after === "function") after(); // 하는 일에 따라 버튼의 글이 바뀐다(진행 글을 걷은 다음에)
}
