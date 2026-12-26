// TT Wizard 관리자 화면(웹만, update140. 대시보드는 update204, 탭 넷은 update214, 이용 제한 카드는 update218). 사용자 11/18 '웹에서 내 구글계정으로 로그인한 상황이면 개발자 화면으로 진입하는 버튼을 띄우고,
// 비밀번호를 입력했을 때만 … 나중에 관리자를 추가할 수 있도록 인원추가가 쉽게', 12/15 '거의 화면 크기 만큼의 팝업을 띄우는 걸로 하자. 대시보드의 형태로 하고,
// 거의 관리할 수 있는 모든 항목을 다 관리자 화면에서 볼 수 있도록', 12/17 '대시보드는 기본적으로 위아래 스크롤을 자제하고, 필요한 경우에는 탭을 나누는 방식으로, 그니까 한 화면에 다 보이도록'.
// 계정 화면의 '관리자 화면' 줄(관리자 문서가 있는 계정, 웹만)을 누르면 app.js 가 이 파일을 불러 open(api, opener) 를 부른다. 서버 일은 admin-core.js, GitHub 와 웹 자료는 admin-status.js,
// 비공개 저장소의 열린 의견은 admin-feedback.js, 개발자 메뉴는 dev.js(그 탭을 처음 열 때 받는다), 지키는 것은 서버 규칙(firebase/firestore.rules '관리자')이 한다.
// 스토어 앱 묶음에는 넣지 않는다(scripts/build_app.py).
//   잠금: 작은 시트. 처음이면 비밀번호 정하기(두 번), 그다음부터 비밀번호 넣기 → 30분 열림(잠그기·로그아웃하면 바로 잠김). 잠근 까닭은 비밀번호 칸 위 한 줄
//   열린 판(.is-board, 글과 꼴은 디자인 207판. 사용자 12/17 '이대로'): 탭 넷을 한 번에 그려 두고 hidden 으로만 바꾼다(고른 회원, 찾는 글, 보던 쪽이 남는다). 폭 1100, 높이 680부터는 한 탭이 한 화면에 다 든다
//     현황: 맨 위 띠 '지금 볼 것', 의견, 공개 저장소 이슈, 자동 작업, 버전, 자료, 바로 가기 | 회원: 명단, 고른 회원의 카드 셋(번호 바꿔 주기, 받은 신고, 이용 제한), 닉네임 신고, 지운 계정이 남긴 것
//     관리자: 관리자 기록과 관리자(주인만), 내 비밀번호 | 개발자 메뉴(update140 부터 여기로만 연다. 11/18 사용자 '원래 있던 개발자 루트는 지워야겠지?')
//     틀을 먼저 그리고 카드마다 따로 채워서 하나가 늦거나 못 불러와도 나머지는 뜬다. 길어지는 목록은 스크롤하지 않고 꺾쇠로 넘긴다: 한 쪽의 줄 수는 카드에 드는 만큼(rowsOfList, rowsOfTable)
//     새 탭을 여는 줄(의견, 이슈, 버전)의 제목은 남이 적은 글이라 h() 에 글자로만 넘기고, 길면 두 줄(낮은 창은 한 줄)에서 말줄임한다
//   읽는 때(법무 12/15, 12/16): 열 때는 현황의 것과 신고, 기록만 읽고 명단은 회원 탭을, 관리자 목록은 관리자 탭을 처음 열 때 읽는다. 여는 것만으로는 '회원 명단 보기'가 기록에 남지 않는다.
//     그래서 탭은 화살표로 지나가기만 해서는 열리지 않는다(누르거나 Enter)
//   시험(개발자 메뉴)은 대시보드를 숨기고 앱 화면에 진짜로 띄운다. 끝나면 누른 버튼으로 돌아오고 아무것도 다시 읽지 않는다(trial)
//   스낵바는 쓰지 않는다(시트 뒤에 가린다): 결과와 오류는 누른 카드의 맨 아래 한 줄로 낸다
//   회원 명단과 관리자 기록(update195, 법무 12/15): 명단은 닉네임#번호와 학교 계정 표시, 인원 수까지만. 파일로 받거나 통째로 복사하는 버튼은 두지 않고, 잠그거나 닫으면 화면에서 지운다

let api = null, core = null, pub = null, inbox = null; // app.js 의 devApi(), admin-core.js, admin-status.js, admin-feedback.js(받은 의견)
let sheet = null, small = null, title = null, body = null; // 시트, 작은 시트의 머리와 제목과 안
let st = null, timer = 0, turn = 0; // 잠금 상태, 저절로 잠글 때, 물은 차례(늦게 온 답은 버린다)
let board = null; // 열린 판(paint). 잠그거나 닫으면 버린다
let trip = null; // 시험을 보는 동안(trial): 시트는 닫혔고 판은 문서에서 떼어 두었다
let typing = 0, devMiss = 0; // 찾는 글을 멈췄는지 재는 때, dev.js 를 못 받은 횟수

const CSS = `
/* ---------- 관리자 화면(207판, 웹만. 사용자 12/15 '거의 화면 크기 만큼의 팝업', '대시보드의 형태로', 12/17 '대시보드는 기본적으로 위아래 스크롤을 자제하고, 필요한 경우에는 탭을 나누는 방식으로, 그니까 한 화면에 다 보이도록')
   admin.js 의 CSS 를 통째로 대신한다(bundle.css 에는 넣지 않는다). 잠금은 지금의 작은 시트 그대로이고, 열리면 같은 시트에 .is-board 를 달아 화면을 거의 채운다. 바탕은 bg, 카드는 card.
   탭 넷(현황, 회원, 관리자, 개발자 메뉴). 폭 1100, 높이 680부터는 한 탭이 한 화면에 다 들고(사용자 12/17 '이대로'), 그보다 작은 창과 폰과 큰 글자에서는 그 탭 안에서 스크롤한다.
   폭은 셋이다: 680 아래 한 단, 680~1099 두 단, 1100부터 세 단 */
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
/* 머리: 제목, 탭, 기준 시각, 버튼 셋. 넓으면 한 줄이고(아래 1100), 좁으면 제목과 버튼 / 기준 시각 / 탭으로 접힌다. 탭은 늘 맨 아래라 밑줄이 머리의 아래 선에 놓인다(졸업 요건의 세 탭과 같은 꼴) */
.adm-top { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 0 var(--space-3); box-sizing: border-box; padding: calc(var(--space-2) + var(--safe-top, 0px)) var(--space-2) 0 var(--space-4); border-bottom: 1px solid color-mix(in srgb, var(--on-bg-text3) 40%, transparent); }
.adm-top h2 { margin: 0; font-size: 1.25rem; line-height: 1.75rem; font-weight: 700; letter-spacing: -0.01em; color: var(--on-bg-heading); white-space: nowrap; }
.adm-top h2:focus { outline: none; }
.adm-top > p { order: 2; flex: 1 0 100%; margin: 0; font-size: 0.875rem; line-height: 1.25rem; color: var(--on-bg-text3); font-variant-numeric: tabular-nums; }
.adm-top > .error-line { color: var(--on-bg-danger); }   /* 잠그지 못했을 때: 앞의 글을 숨기고 그 자리에 */
.adm-top .acts { order: 1; display: flex; margin-left: auto; }
.adm-top .btn-text { color: var(--on-bg-link); }
.adm-tabs { order: 3; flex: 1 0 100%; display: flex; min-width: 0; margin: 0 0 -1px calc(var(--space-3) * -1); overflow-x: auto; scrollbar-width: none; }
.adm-tabs > button { position: relative; flex: none; display: flex; align-items: center; box-sizing: border-box; min-height: var(--touch); padding: 0 var(--space-3); border: 0; background: none; font: inherit; font-size: 1rem; line-height: 1.5rem; font-weight: 500; color: var(--on-bg-text2); white-space: nowrap; cursor: pointer; }
.adm-tabs > button[aria-selected="true"] { color: var(--on-bg-heading); }
.adm-tabs > button[aria-selected="true"]::after { content: ""; position: absolute; left: var(--space-3); right: var(--space-3); bottom: 0; border-bottom: 3px solid var(--on-bg-link); border-radius: 2px 2px 0 0; }   /* 테두리라 강제 색에서도 남는다 */
.adm-tabs > button:focus-visible { outline-offset: -4px; }
.adm-tabs > .has-dot > span { position: relative; }
.adm-tabs > .has-dot > span::after { content: ""; position: absolute; top: 0; right: -8px; width: 8px; height: 8px; border-radius: 4px; background: var(--on-bg-danger); }   /* 그 탭에 볼 것이 있다(지금 볼 것이 가리키는 탭) */
.adm-main { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: var(--space-4) var(--space-4) calc(var(--space-4) + env(safe-area-inset-bottom, 0px)); }
/* 지금 볼 것: 손을 대야 하는 것만. 한 줄로 이어 놓고 넘치면 목록 안에서 가로로 스크롤한다(사용자 12/17). 누르면 그 카드가 있는 탭으로 가거나(꺾쇠) 그 실행을 새 탭으로 연다(밖으로 나가는 화살표) */
.adm-now { display: flex; align-items: center; gap: var(--space-3); box-sizing: border-box; min-height: 4rem; padding: var(--space-2) var(--space-2) var(--space-2) var(--space-4); border-radius: var(--radius-lg); background: var(--card); }
.adm-now h3 { flex: none; margin: 0; font-size: 1rem; line-height: 1.375rem; font-weight: 700; color: var(--heading); }
.adm-now ul { display: flex; flex: 1 1 0; min-width: 0; gap: var(--space-2); margin: -4px 0; padding: 4px; overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: thin; list-style: none; }   /* 안 여백 4는 초점 테두리 자리 */
.adm-now li { flex: none; }
.adm-todo { display: flex; align-items: center; gap: var(--space-2); box-sizing: border-box; min-height: var(--touch); padding: 0 var(--space-3); border: 0; border-radius: var(--radius-sm); background: var(--warning-weak); color: var(--text); font: inherit; font-size: 1rem; line-height: 1.5rem; font-weight: 500; text-align: left; white-space: nowrap; text-decoration: none; cursor: pointer; }
.adm-todo svg { flex: none; }
.adm-todo svg:first-child { color: var(--warning); }
.adm-todo.is-bad { background: var(--danger-weak); }
.adm-todo.is-bad svg:first-child { color: var(--danger); }
.adm-todo svg:last-child { color: var(--text3); }
.adm-todo:active { box-shadow: var(--shadow-press); }
.adm-clear { display: flex; align-items: center; gap: var(--space-2); margin: 0; font-size: 1rem; line-height: 1.5rem; color: var(--text2); }
.adm-clear svg { color: var(--success); }
:is(.adm-clear, .adm-none) .spinner { color: var(--text3); }
/* 탭 하나의 안: 카드 격자. 세 단이면 창의 남는 높이를 카드가 나눠 갖는다(.adm-fill) */
.adm-pane { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-4); }
.adm-col { display: flex; flex-direction: column; gap: var(--space-4); min-width: 0; }
.adm-card { container: adm-card / inline-size; scroll-margin: var(--space-4); display: flex; flex-direction: column; min-width: 0; overflow: hidden; border-radius: var(--radius-lg); background: var(--card); }
.adm-fill { flex: 1 1 0px; min-height: min-content; }
.adm-col:not(:only-child, :has(> .adm-fill)) > .adm-card:last-child { flex: 1 0 auto; }   /* 채울 카드가 없는 단은 맨 아래 카드가 옆 단과 끝을 맞춘다(12월 24일 전의 회원 탭). 혼자인 단은 그대로(주인이 아닌 관리자의 관리자 탭) */
.adm-fill.is-4 { flex-grow: 4; } .adm-fill.is-3 { flex-grow: 3; }   /* 줄 수만큼 나눈다: 두 카드의 줄 높이가 같다 */
.adm-h { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 0 var(--space-2); box-sizing: border-box; min-height: 3.25rem; padding: var(--space-1) var(--space-2) var(--space-1) var(--space-4); }
.adm-h h3:focus { outline: none; }
.adm-h h3 { margin: 0; font-size: 1rem; line-height: 1.375rem; font-weight: 700; color: var(--heading); word-break: keep-all; }
.adm-h .count { margin-left: 0.375rem; font-weight: 500; color: var(--text3); font-variant-numeric: tabular-nums; }
.adm-h > .btn-text { margin-left: auto; }
.adm-h > small { font-size: 0.8125rem; line-height: 1.125rem; color: var(--text3); font-variant-numeric: tabular-nums; }
.adm-h > small:last-child { margin: 0 var(--space-2) 0 auto; }
@container adm-card (max-width: 21.5rem) { .adm-h > small:not(:last-child) { order: 1; flex: 1 0 100%; margin-top: calc(var(--space-1) * -1); padding-bottom: var(--space-2); } }   /* 좁은 카드에서는 작은 글이 제목 아래 줄로(의견의 '이번 한 시간에 …') */
.adm-card .btn-text { white-space: nowrap; text-decoration: none; }
.adm-card .btn-text svg { flex: none; }
/* 길어지는 목록은 스크롤하지 않고 제목 줄의 꺾쇠로 넘긴다(회원, 관리자 기록, 다섯을 넘긴 신고, 셋을 넘긴 받은 신고). 끝에서는 그쪽만 흐리게(학기 넘기기와 같다) */
.adm-pg { display: flex; align-items: center; margin-left: auto; font-size: 0.875rem; line-height: 1.25rem; color: var(--text2); white-space: nowrap; font-variant-numeric: tabular-nums; }
.adm-h > .btn-text + .adm-pg { margin-left: 0; }
.adm-pg .icon-btn { width: 2.75rem; height: 2.75rem; color: var(--text2); }
.adm-pg .icon-btn:disabled { opacity: 0.38; cursor: default; }
.adm-note { margin: 0; padding: 0 var(--space-4) var(--space-4); font-size: 0.875rem; line-height: 1.25rem; color: var(--text2); word-break: keep-all; text-wrap: balance; font-variant-numeric: tabular-nums; }
.adm-none { display: flex; align-items: center; gap: var(--space-2); margin: 0; padding: var(--space-3) var(--space-4) var(--space-4); border-top: 1px solid var(--line); font-size: 1rem; line-height: 1.5rem; color: var(--text3); word-break: keep-all; }
/* 줄: 이름과 작은 글, 오른쪽 값이나 버튼 */
.adm-list { margin: 0; padding: 0; list-style: none; }
.adm-list > li { display: grid; }
.adm-row { display: flex; align-items: center; gap: var(--space-3); box-sizing: border-box; width: 100%; min-height: var(--touch); padding: var(--space-2) var(--space-4); border: 0; border-top: 1px solid var(--line); background: none; color: var(--text); font: inherit; font-size: 1rem; line-height: 1.5rem; text-align: left; text-decoration: none; }
.adm-list > li.adm-row { display: flex; }
.adm-row:has(> :is(.acts, .btn-add)) { flex-wrap: wrap; }
.adm-row .w { display: grid; flex: 1 1 8rem; min-width: 0; overflow-wrap: anywhere; }
.adm-row small { font-size: 0.8125rem; line-height: 1.125rem; color: var(--text3); font-variant-numeric: tabular-nums; }
.adm-row .m { font-size: 0.875rem; line-height: 1.25rem; color: var(--text2); }
.adm-row .v { flex: none; font-size: 0.875rem; line-height: 1.25rem; color: var(--text2); font-variant-numeric: tabular-nums; }
.adm-row > svg { flex: none; color: var(--muted); }
.adm-row > :is(.acts, .btn-add) { margin-left: auto; }
.adm-row .acts { display: flex; flex: 0 1 auto; flex-wrap: wrap; justify-content: flex-end; margin-right: calc(var(--space-2) * -1); }
.adm-id i { margin-left: 0.25em; font-size: 0.875em; font-style: normal; color: var(--text3); font-variant-numeric: tabular-nums; }
/* 칸: 자동 작업, 바로 가기, 시험, 이 기기. 줄 사이와 칸 사이에 선 */
.adm-cells { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(12rem, 100%), 1fr)); margin: 0 -1px 0 0; padding: 0; list-style: none; }
.adm-cells > li { display: grid; min-width: 0; border-top: 1px solid var(--line); border-right: 1px solid var(--line); }
.adm-cell { display: flex; align-items: center; gap: var(--space-2); box-sizing: border-box; width: 100%; min-width: 0; min-height: 3.25rem; padding: var(--space-2) var(--space-3) var(--space-2) var(--space-4); border: 0; background: none; color: var(--text); font: inherit; font-size: 1rem; line-height: 1.5rem; text-align: left; text-decoration: none; }
button.adm-cell { cursor: pointer; }
.adm-cell .w { display: grid; flex: 1; min-width: 0; overflow-wrap: anywhere; }
.adm-cell small { font-size: 0.8125rem; line-height: 1.125rem; color: var(--text3); font-variant-numeric: tabular-nums; }
.adm-cell > svg { flex: none; color: var(--muted); }
.adm-job { align-items: flex-start; align-content: center; padding-right: var(--space-2); }
.adm-job .w { align-self: center; }
.adm-job b { font-size: 0.9375rem; line-height: 1.375rem; font-weight: 500; }
.adm-job > svg { align-self: center; margin-top: -1.125rem; color: var(--success); }   /* 아이콘은 이름 줄에 */
.adm-job.is-bad :is(svg, small) { color: var(--danger); }
.adm-job.is-run > svg { color: var(--accent-text); }
.adm-job.is-none > svg { color: var(--muted); }
/* 의견 카드의 맨 아랫줄: 스토어 둘의 별점(update229, 디자인 225판). 폰에서도 두 칸이고 늘 카드의 바닥에 붙는다. 끝 칸의 아이콘은 위 줄의 아이콘과 같은 세로줄에 */
.adm-cells.adm-stores { grid-template-columns: repeat(2, minmax(0, 1fr)); margin-top: auto; }
.adm-stores > li:last-child > .adm-cell { padding-right: var(--space-4); }
@container adm-card (max-width: 21.5rem) { .adm-stores svg { display: none; } }   /* 좁은 카드에서는 평가가 1,000개를 넘어도 한 줄에 들게 링크 아이콘을 뺀다 */
/* Google Play 리뷰(update259, 디자인 262판. 2027년 1월 3일부터 주인에게만): 리뷰가 있을 때만 의견의 둘째 줄이 된다(.adm-rv, 한두 줄 미리 보기). 누르면 카드 안이 목록(.adm-reviews)으로 바뀐다. 목록의 글은 자르지 않는다: 여기에만 있는 글이다 */
button.adm-row { cursor: pointer; }
.adm-rv .w > small { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
.adm-reviews { border-top: 1px solid var(--line); }
.adm-reviews > .adm-row:first-child { border-top: 0; }
.adm-reviews b { font-weight: 500; }
.adm-reviews:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; border-radius: 0 0 var(--radius-lg) var(--radius-lg); }
/* 회원 명단: 한 쪽에 카드에 드는 만큼(--n). 고른 줄은 친구 탭에서 고른 줄과 같은 꼴이고 오른쪽 두 카드가 그 사람 것이 된다 */
.adm-card .searchbox { flex: none; min-height: var(--touch); margin: 0 var(--space-4) var(--space-3); padding-left: var(--space-3); border-radius: var(--radius-sm); }
.adm-pick { position: relative; display: grid; grid-template-rows: repeat(var(--n, 10), minmax(var(--touch), auto)); margin: 0; padding: 0; list-style: none; }
.adm-pick > li { display: grid; }
.adm-pick .adm-row { cursor: pointer; }
/* 신고 줄의 닉네임#번호(211판): 누르면 명단에서 그 회원을 고른다. 누르는 자리는 줄의 글 전체 */
.adm-row .w:has(> .adm-who) { position: relative; }
.adm-who { justify-self: start; padding: 0; border: 0; background: none; font: inherit; color: var(--accent-text); text-align: left; cursor: pointer; }
.adm-who::after { content: ""; position: absolute; inset: calc(var(--space-2) * -1) 0; border-radius: var(--radius-sm); }
.adm-who .adm-id i { color: inherit; }
.adm-who:focus-visible { outline: none; } .adm-who:focus-visible::after { outline: 2px solid var(--focus); outline-offset: -2px; }
.adm-pick .adm-row[aria-current="true"] { background: var(--fill); }
.adm-pick .adm-row[aria-current="true"] .adm-id { font-weight: 700; color: var(--heading); }
.adm-pick .adm-row[aria-current="true"] :is(small, .adm-id i) { font-weight: 400; color: var(--text2); }
.adm-form { padding: 0 var(--space-4) var(--space-4); }
/* 이용 제한(211판): 고른 회원에게 할 일 둘(임시 닉네임, 정지)과 사유. 이미 제한된 회원이면 폼 대신 무엇이 언제까지인지와 풀기 한 줄(.adm-row 와 .adm-note.is-line) */
.adm-limit { display: flex; flex-wrap: wrap; align-items: center; gap: 0 var(--space-3); }
.adm-limit > :is(.adm-hold, .adm-note, .select) { flex: 1 0 100%; }
.adm-limit > .check { margin: calc(var(--space-2) * -1) 0 0; }
.adm-limit > p.check { color: var(--text3); cursor: default; }
.adm-hold { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1) var(--space-3); min-width: 0; }
.adm-hold > .seg { flex: 1 1 10rem; min-width: 0; }   /* 글자를 크게 하면 이름 아래 줄로 내려간다 */
.adm-hold > .seg label { padding: 0 var(--space-1); white-space: nowrap; }
.adm-form.adm-limit > .adm-note { padding: var(--space-1) 0 var(--space-2); }
.adm-limit > .adm-note > span { display: inline-block; }   /* 문장마다 한 덩이: 좁으면 문장 사이에서 줄을 바꾼다 */
.adm-limit > .select { box-sizing: border-box; width: 100%; margin: 0; }
/* 맨 아래 줄: 왼쪽에 글 하나(무엇이 보이는지, 한 번 더 물을 때는 무엇을 하는지, 오류), 오른쪽에 버튼 */
.adm-limit > :is(.adm-why, .adm-msg, .error-line) { flex: 1 1 9rem; min-width: 0; margin: var(--space-2) 0 0; font-size: 0.875rem; line-height: 1.25rem; word-break: keep-all; text-wrap: pretty; }
.adm-limit > .adm-why { color: var(--text3); }
.adm-limit > :is(.error-line:not([hidden]), .adm-msg:not(:empty)) ~ .adm-why { display: none; }
.adm-limit > .btn-secondary { align-self: flex-end; margin: var(--space-2) 0 0 auto; }   /* 글이 길어져도 버튼은 제자리: 두 번 누르는 동안 움직이지 않는다 */
.adm-limit > .btn-secondary[data-armed] { border-color: var(--danger); color: var(--danger); }
.adm-note.is-line { padding-top: var(--space-3); border-top: 1px solid var(--line); }
.adm-form.is-foot { margin-top: auto; padding-top: var(--space-3); border-top: 1px solid var(--line); }   /* 카드의 맨 아래에 붙은 폼(관리자 더하기) */
.adm-form > .adm-note { padding: var(--space-2) 0 0; }
.adm-inline { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--space-2); }
.adm-inline > div { flex: 1 1 6rem; min-width: 0; }
.adm-form > .adm-inline + .btn-secondary { margin-top: var(--space-3); }
.adm-card .field-label { margin-bottom: var(--space-1); }
.adm-card .btn-secondary { flex: none; width: auto; }
/* 결과 줄과 오류 줄: 누른 카드(또는 폼) 안의 맨 아래. 빈 줄은 자리를 차지하지 않는다 */
.adm-card .error-line { margin: var(--space-2) 0 0; }
.adm-msg { margin: var(--space-2) 0 0; font-size: 0.875rem; line-height: 1.25rem; color: var(--text2); }
.adm-msg:empty { display: none; }
.adm-card > :is(.error-line, .adm-msg) { margin: 0; padding: var(--space-2) var(--space-4) var(--space-3); border-top: 1px solid var(--line); }
.adm-note + :is(.error-line, .adm-msg) { margin-top: calc(var(--space-3) * -1); border-top: 0; }
.adm-fail { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); margin: calc(var(--space-2) * -1) 0 0; padding: 0 var(--space-2) var(--space-2) var(--space-4); }
.adm-fail > .error-line { margin: 0; }
.adm-fail > span { font-size: 0.875rem; line-height: 1.25rem; color: var(--text2); }
.adm-note b { font-weight: 500; white-space: nowrap; }   /* 저장소 이름: 붙임표에서 줄이 갈리지 않게 */
.adm-later { display: flex; flex-wrap: wrap; margin: var(--space-1) 0 0 calc(var(--space-2) * -1); }
/* 관리자 기록. 한 쪽의 줄 수(--n)와 줄 높이(--rh)는 카드의 남는 높이(.adm-rows)를 재서 정한다 */
.adm-rows { flex: 1; }
.adm-log { width: 100%; border-collapse: collapse; font-size: 0.875rem; line-height: 1.25rem; font-variant-numeric: tabular-nums; }
.adm-log th { padding: var(--space-2); border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); font-size: 0.8125rem; line-height: 1.125rem; font-weight: 500; text-align: left; color: var(--text3); white-space: nowrap; }
.adm-log td { height: var(--rh, auto); box-sizing: border-box; padding: 0.5625rem var(--space-2); border-bottom: 1px solid var(--line); color: var(--text2); white-space: nowrap; }
.adm-log tr:last-child > td { border-bottom-color: transparent; }
.adm-log :is(th, td):first-child { padding-left: var(--space-4); }
.adm-log :is(th, td):last-child { padding-right: var(--space-4); }
.adm-log td.act { color: var(--text); }
/* 표가 다 안 들어가는 폭에서는 두 줄짜리 목록: 한 일과 내용 / 언제, 누가, 기기 */
@container adm-card (max-width: 44rem) {
  .adm-log, .adm-log tbody { display: block; }
  .adm-log thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .adm-log tr { display: flex; flex-wrap: wrap; align-content: center; column-gap: var(--space-2); box-sizing: border-box; min-height: var(--rh, auto); padding: var(--space-2) var(--space-4); border-top: 1px solid var(--line); }
  .adm-log tr::before { content: ""; order: 3; flex: 0 0 100%; }
  .adm-log td:is(td, :first-child, :last-child) { order: 4; height: auto; padding: 0; border: 0; white-space: normal; font-size: 0.8125rem; line-height: 1.125rem; color: var(--text3); }
  .adm-log td:is(.act, .of) { order: 1; font-size: 1rem; line-height: 1.5rem; color: var(--text); }
  .adm-log td.of { order: 2; color: var(--text2); }
}
/* 개발자 메뉴: 테마와 이동시간은 세그먼트, 시간표 이미지는 카드 안에서 보고 누르면 새 탭에서 크게 */
.adm-card > .seg { margin: 0 var(--space-4) var(--space-4); }
.adm-card > .seg label { padding: 0 var(--space-1); white-space: nowrap; }
@container adm-card (max-width: 25rem) { .adm-card > .seg { flex-wrap: wrap; } .adm-card > .seg label { flex: 1 1 auto; } }   /* 좁은 카드에서는 칸이 글 길이를 따르고, 그래도 넘치면 줄을 바꾼다. '크리스마스'가 갈리지 않게 */
.adm-shot { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--space-2); min-height: 0; margin: 0; padding: 0 var(--space-4) var(--space-3); }
.adm-shot > a { display: block; flex: 0 0 auto; height: 15rem; border-radius: var(--radius-sm); box-shadow: 0 0 0 1px var(--line); overflow: hidden; }
.adm-shot img { display: block; width: auto; height: 100%; }
.adm-shot figcaption { flex: none; font-size: 0.8125rem; line-height: 1.125rem; color: var(--text3); font-variant-numeric: tabular-nums; }
.adm-shot > p { margin: 0; font-size: 0.875rem; line-height: 1.25rem; color: var(--text3); text-align: center; word-break: keep-all; text-wrap: balance; }
.adm-cell dt, .adm-cell dd { margin: 0; }
.adm-me .adm-cell { align-content: center; display: grid; gap: 0; }
/* 올림과 누름, 온 자리 */
:is(a, button).adm-row:active, :is(a, button).adm-cell:active { background: var(--surface-hover); }
@media (hover: hover) { :is(a, button).adm-row:not([aria-current="true"]):hover, :is(a, button).adm-cell:hover { background: var(--surface-hover); } }
:is(.adm-row, .adm-cell):focus-visible { outline-offset: -2px; }
.adm-card.is-hit { animation: adm-hit 1.2s var(--ease-standard); }   /* 지금 볼 것에서 온 카드: 어디인지 알게 테두리가 잠깐 보인다 */
@keyframes adm-hit { 0%, 60% { box-shadow: 0 0 0 2px var(--focus); } 100% { box-shadow: 0 0 0 2px transparent; } }
@media (min-width: 42.5em) {
  dialog.sheet.adm-sheet.is-board { width: calc(100% - var(--space-4) * 2); max-width: 105rem; height: calc(100dvh - var(--space-4) * 2); max-height: none; margin: auto; border-radius: var(--radius-xl); }
  .adm-top { padding: var(--space-2) var(--space-4) 0 var(--space-6); }
  .adm-top > p { order: 0; flex: 1 1 0; text-align: right; }
  .adm-main { padding: var(--space-4) var(--space-6) var(--space-4); }
  .adm-pane { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .adm-pane > :is(.adm-now, .adm-wide) { grid-column: 1 / -1; }
}
/* 두 단: 혼자 남는 단이 창의 반을 비우지 않게 한다. 회원의 명단은 옆의 두 단 곁에 서고(번호 바꿔 주기가 명단 바로 아래에 있게 늘리지 않는다, 211판), 현황과 관리자의 끝 단은 온 폭에 둘씩 눕는다 */
@media (min-width: 42.5em) and (max-width: 68.6875em) {
  .adm-pane.is-people > .adm-col:first-child { grid-row: span 2; align-self: start; }
  .adm-pane:is(.is-now, .is-admin) > .adm-col:last-child { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .adm-pane.is-admin > .adm-col:last-child { align-items: start; }
  .adm-pane.is-dev { align-items: start; }   /* 시간표 이미지 카드가 옆 단만큼 늘어나지 않게 */
}
@media (min-width: 68.75em) {
  dialog.sheet.adm-sheet.is-board { max-height: 52rem; }
  .adm-top { flex-wrap: nowrap; min-height: 4rem; padding-top: 0; }
  .adm-tabs { order: 0; flex: 0 1 auto; align-self: stretch; margin: 0 0 -1px var(--space-2); }
  .adm-tabs > button { min-height: 4rem; }
  .adm-top > p { flex: 0 1 auto; margin-left: auto; }
  .adm-top .acts { order: 0; margin-left: 0; }
  .adm-pane { grid-template-columns: repeat(3, minmax(0, 1fr)); grid-template-rows: minmax(min-content, 1fr); align-items: stretch; box-sizing: border-box; min-height: 100%; }
  .adm-pane.is-now { grid-template-rows: auto minmax(min-content, 1fr); }
  .adm-pane > .is-2 { grid-column: span 2; }
  .adm-cells.is-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .adm-cells.is-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .adm-fill > .adm-pick { flex: 1; grid-template-rows: repeat(var(--n, 10), minmax(min-content, 1fr)); }
  .adm-fill > .adm-pick .adm-row { min-height: 2.5rem; }   /* 줄 수는 48로 세고(쪽 세기.js), 아래 카드에 결과나 오류 줄이 생기면 여기까지 줄어든다(211판) */
  .adm-fill > .is-even { flex: 1; display: grid; grid-template-rows: repeat(var(--k, 3), minmax(min-content, 1fr)); }   /* 카드의 남는 높이를 줄 셋(시험은 넷)이 똑같이 나눈다. 줄이 모자라면 그만큼 아래가 빈다 */
  .is-even :is(.adm-row, .adm-cell) { min-height: 3.125rem; padding-block: 0.125rem; }   /* 창이 낮거나 글이 두 줄이면 여기까지 줄어든다 */
  .adm-fill > :has(+ .adm-stores) { flex-grow: 2; }   /* 의견 둘에 별점 한 줄: 의견이 하나거나 없어도 별점은 셋째 줄 자리 그대로다 */
  .is-even > .adm-none { align-self: start; }
  .adm-fill > .adm-reviews { flex: 1 1 0px; min-height: 9.375rem; overflow-y: auto; overscroll-behavior: contain; }   /* 카드의 높이는 의견일 때 그대로이고, 리뷰가 넘치면 목록 안에서만 스크롤한다(막대는 보이지 않는다) */
  /* 새 탭을 여는 줄(의견, 이슈, 버전)의 제목은 길이를 모른다: 한 줄만 보이고 넘치면 말줄임한다. 누르면 전체가 있다. 창 높이 744부터는 두 줄까지(아래). 신고의 덧붙인 글처럼 여기에만 있는 글은 자르지 않는다 */
  a.adm-row .w > :is(span, small) { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 1; overflow: hidden; }
  a.adm-row .w > span { line-height: 1.375rem; }
  .adm-shot > a { flex: 1 1 0px; height: auto; min-height: 11rem; }
}
@media (min-width: 68.75em) and (min-height: 46.5em) { a.adm-row .w > :is(span, small) { -webkit-line-clamp: 2; } }
/* 창 높이 743까지: 리뷰 미리 보기를 한 줄로(위의 새 탭 줄과 같은 높이에서 갈린다) */
@media (min-width: 68.75em) and (max-height: 46.4375em) { .adm-rv .w > small { -webkit-line-clamp: 1; } }
/* 창 높이 711까지(211판): 이용 제한을 한 번 더 물을 때는 안내의 둘째 문장을 뺀다(토큰 칸은 update227 에 뺐다) */
@media (min-width: 68.75em) and (max-height: 44.4375em) {
  .adm-limit:has([data-armed]) > .adm-note > span + span { display: none; }
}
/* 고대비: 카드와 바탕이 같은 기기 색이라 테두리로 가른다 */
@media (forced-colors: active) {
  .adm-card, .adm-now, .adm-todo { border: 1px solid CanvasText; }
  .adm-card.is-hit { outline: 2px solid Highlight; }
  .adm-pick .adm-row[aria-current="true"] { outline: 2px solid Highlight; outline-offset: -2px; }
  .adm-tabs > .has-dot > span::after { background: CanvasText; forced-color-adjust: none; }
}
@media (prefers-reduced-motion: reduce) { .adm-card.is-hit { animation: none; box-shadow: 0 0 0 2px var(--focus); } }
`;

const ICON = {
  prev: '<path d="M15 6l-6 6 6 6"/>', next: '<path d="M9 6l6 6-6 6"/>',
  ext: '<path d="M14 5h5v5"/><path d="M19 5l-8.5 8.5"/><path d="M17.5 13.5v4a1.5 1.5 0 0 1-1.5 1.5H6.5a1.5 1.5 0 0 1-1.5-1.5V8a1.5 1.5 0 0 1 1.5-1.5h4"/>',
  ok: '<circle cx="12" cy="12" r="9"/><path d="M8 12.3l2.7 2.7L16 9.5"/>', bad: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.2M12 16.2v.1"/>',
  old: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.2l3.2 2"/>', run: '<circle cx="12" cy="12" r="9"/><path d="M10 8.7l5 3.3-5 3.3z"/>',
  none: '<circle cx="12" cy="12" r="9" stroke-dasharray="3 3.28"/>', search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  flag: '<path d="M5.5 21V4.5"/><path d="M5.5 5c4-2.2 7 1.8 12.5 0v9c-5.5 1.8-8.5-2.2-12.5 0"/>', key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l2.5 2.5"/>',
};
const ERR = { BAD_HANDLE: "닉네임#번호로 넣어 주세요", BAD_TAG: "새 번호는 숫자 여섯 자리예요", NOT_FOUND: "그 닉네임#번호를 쓰는 계정이 없어요",
  TAKEN: "다른 사람이 쓰거나 거둔 번호예요", LOCKED: "잠겼어요. 비밀번호를 다시 넣어 주세요", SIGNED_OUT: "로그인해 주세요", OFFLINE: "인터넷에 연결되면 다시 해 주세요",
  SHORT: "", WRONG_PASSWORD: "비밀번호가 맞지 않아요(기기 시계가 많이 틀려도 그래요)", NOT_ALLOWED: "비밀번호를 정할 수 없어요. 계정 화면을 새로 열어 주세요",
  NOT_YET: "명단은 12월 24일부터 볼 수 있어요", SELF: "나는 여기서 바꿀 수 없어요", ALREADY: "이미 관리자예요",
  NO_CRYPTO: "이 브라우저에서는 열 수 없어요(https 주소로 열어 주세요)" };
// 오류 code 가 어느 칸(name) 탓인지: 그 칸에 aria-invalid
const FIELD = { set: { SHORT: "pw", WRONG_PASSWORD: "pw" }, unlock: { SHORT: "pw", WRONG_PASSWORD: "pw", TOO_MANY: "pw" },
  retag: { BAD_TAG: "to", TAKEN: "to" }, add: { BAD_HANDLE: "who", NOT_FOUND: "who", SELF: "who", ALREADY: "who" }, change: { SHORT: "new" } };
// 버튼 안 진행 글(디자인 154판). 줄 안 버튼(끝내기, 비밀번호 처음으로, 빼기)은 글을 바꾸지 않는다
const PROGRESS = { set: "여는 중", unlock: "여는 중", retag: "바꾸는 중", add: "더하는 중", change: "바꾸는 중", link: "연결하는 중", limit: "제한하는 중", free: "푸는 중", forget: "지우는 중", refresh: "새로고침", lock: "잠그는 중",
  closed: "불러오는 중", orphans: "찾는 중", clean: "정리하는 중", image: "만드는 중" };
// 관리자 기록의 일 이름(admin-core note 의 act). 버튼에 쓴 말에 맞추되 기록만 봐도 무엇을 했는지 알게(라이팅 12/15)
const ACT = { try: "비밀번호 넣기", open: "관리자 화면 열기", lock: "관리자 화면 잠그기", password: "새 비밀번호 정하기", members: "회원 명단 보기", reports: "신고 보기", close: "신고 끝내기",
  retag: "번호 바꾸기", orphans: "남은 번호와 열쇠 찾기", clean: "남은 번호와 열쇠 정리", add: "관리자 더하기", reset: "비밀번호 처음으로", remove: "관리자 빼기",
  rename: "임시 닉네임으로 바꾸기", hold: "이용 정지", both: "임시 닉네임과 이용 정지", free: "이용 제한 풀기", // 이용 제한(update216)
  links: "기한이 지난 초대 링크 자동 정리" }; // 화면을 열 때 저절로 한다(update278)
const REASON = { nick: "부적절한 닉네임", impersonation: "다른 사람 사칭", stranger: "모르는 사람의 친구 요청", other: "기타" }; // 신고 시트와 같은 이름(라이팅 11/23 B14)
const CANT = { set: "비밀번호를 정하지 못했어요", unlock: "관리자 화면을 열지 못했어요", retag: "번호를 바꾸지 못했어요", add: "관리자를 더하지 못했어요", change: "비밀번호를 바꾸지 못했어요", link: "연결하지 못했어요" };
const JOB = { ok: "성공", bad: "실패", run: "실행 중" };
const KIND = { bug: "버그 제보", idea: "기능 제안", source: "요건 출처" }; // 의견 보내기의 종류와 같은 이름
const CONSOLE = "https://console.firebase.google.com/";
const GITHUB = "GitHub에서 불러오지 못했어요", ORPHANS = "이전 버전 앱으로 계정을 지우면 남아요. 5일 안에 한 번씩 찾아 정리해 주세요";
const UNKNOWN = { order: 7, icon: "bad", text: "자동 작업 결과 모름", go: "jobs" };
// 탭의 이름과, '지금 볼 것'의 칸(go)이 찾아가는 카드가 있는 탭
const TABS = [["now", "현황"], ["people", "회원"], ["admin", "관리자"], ["dev", "개발자 메뉴"]], TAB_OF = { jobs: "now", reports: "people", orphans: "people" };
const SURE = { reset: "정말 처음으로", remove: "정말 빼기", wipe: "정말 지우기", free: "정말 풀기", forget: "정말 지우기" }; // 두 번 눌러야 하는 것
// 버튼의 글이나 줄이 바뀐 지 0.7초 안에 또 누른 것은 세지 않고 그때부터 다시 잰다: 더블클릭하거나 Enter 를 누르고 있으면 읽기도 전에 다음 것이 눌린다(QA 12/18). x.drawn: 바뀐 때
const QUICK = 700;
const hasty = (x) => { const now = Date.now(), soon = now - (x.drawn || 0) < QUICK; if (soon) x.drawn = now; return soon; };
// 세 단이 되는 폭과 두 단이 되는 폭(CSS 와 같게), 재지 않을 때의 줄 수와 가장 적은 줄 수, 한 쪽의 신고와 받은 신고
const WIDE = matchMedia("(min-width: 68.75em)"), TWO = matchMedia("(min-width: 42.5em)"), ROWS = 10, LEAST = 5, REPORTS = 5, GOT = 3;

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
const dayOf = (d) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`; // 'YYYY-MM-DD'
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
const none = (...text) => h("p", { class: "adm-none" }, ...text);
const WAITING = "불러오는 중";
const waiting = () => none(spinner(), WAITING);
/** 카드 안에서 못 불러왔을 때. '다시 시도'는 그 카드만 다시 부른다(다 부르면 명단과 신고를 본 기록이 또 남는다) */
const failed = (text, only) => h("p", { class: "adm-fail" }, h("span", { class: "error-line" }, text), btn("refresh", "다시 시도", { "data-only": only }));
const who = (nick, tag) => h("span", { class: "adm-id" }, nick, h("i", {}, `#${tag}`));
const handleOf = (r) => `${r.nick}#${r.tag}`;
/** '닉네임#번호' 한 글 → 번호를 옅게 */
const person = (handle) => { const i = String(handle).lastIndexOf("#"); return i < 0 ? h("span", { class: "adm-id" }, handle) : who(handle.slice(0, i), handle.slice(i + 1)); };
const lines = () => [h("p", { class: "error-line", hidden: true }), h("p", { class: "adm-msg" })];
const field = (id, name, label, attrs = {}, cls = null) => h("div", { class: cls }, h("label", { class: "field-label", for: id }, label),
  h("input", { class: "text-input", id, name, autocomplete: "off", spellcheck: "false", ...attrs }));
const inline = (...kids) => h("div", { class: "adm-inline" }, ...kids);
/** 긴 목록을 넘기는 꺾쇠 둘과 사이의 '1~10'(name 은 카드 이름). 한 쪽에 다 들면 숨긴다 */
const chevron = (name, d, icon, label) => h("button", { type: "button", class: "icon-btn", "aria-label": label, "data-pg": name, "data-d": d }, svg(icon));
const pager = (name) => h("span", { class: "adm-pg", hidden: true }, chevron(name, "-1", "prev", "이전"), h("span", {}), chevron(name, "1", "next", "다음"));
/** 카드 하나. name 은 [data-box] 이자 '지금 볼 것'이 찾아가는 이름. small 은 제목 옆 작은 글(비면 숨겨 둔다), side 는 제목 오른쪽 버튼, pages 는 꺾쇠 */
const card = (name, label, { cls = "", count = false, small: aside = null, side = null, pages = false } = {}, ...kids) => h("section", { class: `adm-card${cls}`, "data-box": name, "aria-labelledby": `adm-${name}` },
  h("div", { class: "adm-h" }, h("h3", { id: `adm-${name}`, tabindex: "-1" }, label, count ? h("span", { class: "count" }) : null), aside === null ? null : h("small", { hidden: !aside }, aside), side, pages ? pager(name) : null), ...kids);
const even = (n) => (n > 3 ? { "--k": String(n) } : null); // .is-even 은 카드의 높이를 세 줄로 나눈다. 더 많으면 줄 수를 준다
const boxOf = (name) => board.main.querySelector(`[data-box="${name}"]`);
/** 카드의 내용만 갈아 끼운다: 제목 줄과 폼, 오류와 결과 두 줄은 그대로 */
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
/** 못 불러온 카드: 그 글만 남기고 수와 꺾쇠를 지운다 */
function empty(name, line) {
  fill(name, line);
  countIn(name, 0);
  const pg = boxOf(name).querySelector(".adm-pg");
  if (pg) pg.hidden = true;
}
/** 누르면 새 탭으로 여는 줄: 이름과 작은 글, 오른쪽 값 */
const rowLink = (href, label, sub, value) => h("li", {}, h("a", { class: "adm-row", href, ...away }, h("span", { class: "w" }, h("span", {}, label), sub ? h("small", {}, sub) : null),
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
  trip = null; // 시험이 끝났다는 말 없이 다시 열었다: 떼어 둔 판은 버리고(plain) 처음부터 그린다
  plain(h("p", { class: "adm-msg", role: "status" }, "확인하는 중"));
  api.openSheet(sheet, opener);
  await enter();
}

function build() {
  document.head.append(h("style", {}, CSS));
  title = h("h2", { class: "sheet-title", id: "admin-title" }, "관리자 화면");
  small = h("div", { class: "sheet-head" }, h("div", { class: "h" }, title), h("button", { type: "button", class: "btn-text", "data-close": true }, "닫기"));
  body = h("div", { class: "sheet-body" });
  // 모달 시트가 열려 있으면 화면의 알림 영역은 읽히지 않는다: 시트 안에 알림 영역 둘(app.js announce 도 열린 시트의 [data-live] 를 쓴다)
  sheet = h("dialog", { class: "sheet adm-sheet", id: "admin-sheet", "aria-labelledby": "admin-title" }, small, body,
    h("p", { class: "sr-only", "data-live": "status", role: "status" }),
    h("p", { class: "sr-only", "data-live": "alert", role: "alert" }));
  document.body.append(sheet);
  api.wireSheet(sheet); // 작은 시트의 머리를 끌고 재는 일이 이때 묶인다: 열린 판에서도 떼어 내지 않고 숨기기만 한다
  sheet.addEventListener("submit", (e) => { e.preventDefault(); submit(e.target); });
  sheet.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.adm) act(b.dataset.adm, b);
    else if (b.dataset.go) goTo(b.dataset.go);
    else if (b.dataset.pg) turnPage(b);
    else if (b.member) pick(b.member);
    else if (b.matches('[role="tab"]')) openTab(b.id.slice(6));
  });
  sheet.addEventListener("keydown", tabKeys);
  sheet.addEventListener("input", (e) => {
    if (e.target.type === "search") search();
    else if (e.target.closest('[data-form="limit"]')) wipe(); // 고른 것이 바뀌었다: 한 번 누른 '제한하기'를 풀고 오류를 지운다
  });
  sheet.addEventListener("close", () => {
    if (trip || sheet.open) return; // 시험을 보러 닫았거나 그사이 다시 열었다: 판을 남긴다
    turn += 1;
    plain(); // 비밀번호 칸과 명단을 남기지 않는다(열 때 새로 그린다). 끝나는 때의 잠금은 그대로 건다
  });
}

// 창 크기가 바뀌면 한 쪽의 줄 수와 '이 기기'의 값을 다시 잰다
const watch = new ResizeObserver(() => {
  if (!board || trip) return;
  fit();
  if (board.tab === "dev" && board.dev) board.dev.measure();
});

/** 작은 시트로(잠금과 안내). 열린 판은 걷어 낸다: 명단과 신고를 화면에 남기지 않는다 */
function plain(...kids) {
  if (board) {
    watch.disconnect();
    if (board.dev) board.dev.drop();
    board.top.remove();
    board.main.remove();
    board = null;
  }
  clearTimeout(typing);
  sheet.classList.remove("is-board");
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
  if (scope.matches(PAGES)) fit(); // 줄이 하나 늘어 목록에 남는 높이가 줄었다
}
/** 결과 한 줄(.adm-msg). 비면 자리를 차지하지 않아서(:empty) 읽어 주는 것은 시트의 알림 영역(status)이 한다 */
function note(scope, text) {
  scope.querySelector(":scope > .adm-msg").textContent = text;
  if (text) tell("status", text);
}
/** 새로 누르면 앞의 결과와 오류를 모두 지운다: 한 번에 한 카드만 말한다. 못 불러온 카드의 줄과 잠근 까닭은 그대로 */
function wipe() {
  disarm();
  const had = [...sheet.querySelectorAll(`:is(${PAGES}) > .error-line`)].some((l) => !l.hidden);
  for (const m of sheet.querySelectorAll(".adm-main .adm-msg")) m.textContent = "";
  for (const l of sheet.querySelectorAll(".error-line:not(.adm-fail > *)")) { l.hidden = true; l.textContent = ""; }
  for (const i of sheet.querySelectorAll("[aria-invalid]")) i.removeAttribute("aria-invalid");
  if (board) paintTop();
  if (had) fit();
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

// ---------------------------------------------------------------- 열린 판과 탭

/** 열린 시간이 끝났거나 서버가 잠겼다고 했다: 잠금 화면으로. 시험을 보는 동안이면 떼어 둔 판만 버린다(돌아올 때 잠금 화면이다) */
async function shut() {
  if (trip) plain();
  else if (sheet.open) await enter(ERR.LOCKED);
}

function paint() {
  const owner = st.role === "owner";
  const col = (cls, ...kids) => h("div", { class: `adm-col${cls}` }, ...kids), fills = { cls: " adm-fill" };
  const pane = (k, ...kids) => h("div", { class: `adm-pane is-${k}`, id: `adm-p-${k}`, role: "tabpanel", "aria-labelledby": `adm-t-${k}`, hidden: k !== "now" }, ...kids);
  plain();
  small.hidden = body.hidden = true;
  title.removeAttribute("id"); // 시트의 이름은 판의 제목이 잇는다
  board = { owner, at: new Date(), tab: "now", x: 0, left: 0, asks: {}, // x: 띠를 옆으로 민 자리, left: 서버에 기록이 남는 일을 한 수, asks: 카드마다 부른 차례
    todo: new Map(), told: false, check: null, found: null, dev: null, // dev: 개발자 메뉴(dev.js draw)
    feedback: { got: null, reviews: false }, // got: 받은 의견, reviews: 의견 대신 리뷰 목록을 보는 중인가, drawn: 둘을 오간 때(hasty)
    members: { state: "", rows: [], extra: [], asked: [], next: null, total: 0, find: "", pick: null, got: new Map(), ...page(ROWS) }, // pick: 고른 회원, got: 읽어 둔 받은 신고
    got: page(GOT), limit: "", reports: { open: [], done: null, shown: false, ...page(REPORTS) }, logs: { rows: [], next: null, seen: -1, ...page(ROWS) }, // limit: '이용 제한'에 그려 둔 것, seen: 읽을 때의 left
    top: h("div", { class: "adm-top" }, h("h2", { id: "admin-title", tabindex: "-1" }, "관리자 화면"),
      h("div", { class: "adm-tabs", role: "tablist", "aria-labelledby": "admin-title" }, TABS.map(([k, label]) => h("button", { type: "button", role: "tab", id: `adm-t-${k}`, "aria-controls": `adm-p-${k}`,
        "aria-selected": String(k === "now"), tabindex: k === "now" ? null : "-1" }, h("span", {}, label)))),
      h("p", {}), h("p", { class: "error-line", hidden: true }),
      h("span", { class: "acts" }, btn("refresh", "새로고침"), btn("lock", "잠그기"), h("button", { type: "button", class: "btn-text small", "data-close": true }, "닫기"))),
    main: h("div", { class: "adm-main" },
      pane("now", h("section", { class: "adm-now", "aria-label": "지금 볼 것" }),
        col("", card("feedback", "의견", { ...fills, count: true, small: "", side: link(inbox.PAGE, "모두 보기") }, waiting(), ...lines()),
          card("issues", "공개 저장소 이슈", { ...fills, count: true, side: link(`${pub.PAGE}/issues`, "모두 보기") }, waiting())),
        col("", card("jobs", "자동 작업", fills, jobList(pub.blank(), WAITING)), card("live", "버전", fills, liveList(null, WAITING))),
        col("", card("data", "자료", fills, waiting()), card("links", "바로 가기", fills, h("ul", { class: "adm-cells is-2 is-even" }, [["Firebase 콘솔", CONSOLE], ["Google Cloud", "https://console.cloud.google.com/"],
          ["Play Console", "https://play.google.com/console/"], ["GitHub Actions", `${pub.PAGE}/actions`], ["공개 저장소", pub.PAGE], ["비공개 저장소", inbox.PAGE]]
          .map(([label, href]) => h("li", {}, h("a", { class: "adm-cell", href, ...away }, h("span", { class: "w" }, label), svg("ext", 16)))))))),
      pane("people", col("", membersCard(), retagCard()),
        col("", card("got", "받은 신고", { ...fills, count: true, small: "" }, none(PICK), ...lines()), card("limit", "이용 제한", { small: "" }, ...lines())),
        col("", reportsCard(), orphansCard())),
      pane("admin", owner ? col(" is-2 adm-wide", card("logs", "관리자 기록", { ...fills, small: "1년 동안 보관해요", pages: true }, waiting(), ...lines())) : null,
        col("", owner ? card("admins", "관리자", { ...fills, count: true }, waiting(), ...lines(), h("form", { class: "adm-form is-foot", "data-form": "add", novalidate: true },
          inline(field("adm-add", "who", "닉네임#번호", { placeholder: "닉네임#482193", enterkeyhint: "done" }), submitBtn("더하기")), ...lines(),
          h("p", { class: "adm-note" }, "더한 사람은 처음 들어올 때 자기 비밀번호를 정해요"))) : null,
        card("password", "내 비밀번호", {}, h("form", { class: "adm-form", "data-form": "change", novalidate: true }, inline(
          field("adm-new", "new", "새 비밀번호", { type: "password", autocomplete: "new-password" }),
          field("adm-new2", "new2", "한 번 더", { type: "password", autocomplete: "new-password" }), submitBtn("바꾸기")), ...lines())))),
      pane("dev")) };
  sheet.classList.add("is-board");
  sheet.prepend(board.top, board.main);
  watch.observe(board.main);
  paintPicked();
  board.top.querySelector("h2").focus();
  paintNow();
  loadSet(["jobs", "issues", "data", "feedback", "reports"]);
  tidyLinks(board);
  // 열린 시간이 끝나면 연결을 새로 잇고(그동안 맺은 읽기 연결을 버린다) 잠금 화면으로. 서버는 그때부터 받지 않는다
  timer = setTimeout(() => { core.reconnect().catch(() => null).then(shut); }, Math.max(1000, new Date(st.until).getTime() - Date.now() + 500));
}

/** 판의 머리: 자료를 받은 때와 저절로 잠기는 때. error 가 있으면 그 자리에 오류를(잠그지 못했을 때) */
function paintTop(error = "") {
  const [p, line] = board.top.querySelectorAll(":scope > p");
  p.textContent = `${clock(board.at)} 기준 · ${clock(st.until)}까지 열려 있어요`;
  line.textContent = error;
  line.hidden = !error;
  p.hidden = !!error;
}

/** 탭을 연다. 회원과 관리자는 처음 열 때 읽고, 관리자 기록은 그사이 새로 남은 것이 있으면 첫 쪽부터 다시 읽는다 */
function openTab(k) {
  const mine = board;
  if (k === mine.tab) return;
  keepStrip();
  mine.tab = k;
  for (const t of mine.top.querySelectorAll('[role="tab"]')) {
    const on = t.id === `adm-t-${k}`;
    t.setAttribute("aria-selected", String(on));
    t.tabIndex = on ? 0 : -1;
  }
  for (const p of mine.main.children) p.hidden = p.id !== `adm-p-${k}`;
  mine.main.scrollTop = 0;
  dots();
  if (k === "now") moveStrip();
  if (k === "people" && !mine.asks.members) { LOAD.members.wait(); load("members"); }
  if (k === "admin" && mine.owner) {
    if (!mine.asks.admins) load("admins");
    if (mine.logs.seen >= 0 && mine.logs.seen !== mine.left) newLogs();
  }
  if (k === "dev") { if (mine.dev) mine.dev.measure(); else loadDev(); }
  fit();
}
/** 화살표, Home, End 는 초점만 옮긴다(회원 탭은 열면 명단을 본 기록이 남는다). 누르거나 Enter 로 연다 */
function tabKeys(e) {
  if (!e.target.matches('[role="tab"]')) return;
  const all = [...board.top.querySelectorAll('[role="tab"]')], i = all.indexOf(e.target);
  const to = { ArrowRight: (i + 1) % all.length, ArrowLeft: (i + all.length - 1) % all.length, Home: 0, End: all.length - 1 }[e.key];
  if (to === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
  e.preventDefault();
  all[to].focus();
}
/** 볼 것이 있는 탭에 점을 단다. 지금 보고 있는 탭과 현황에는 달지 않는다 */
function dots() {
  const need = new Set([...board.todo.values()].flatMap((x) => x || []).map((x) => TAB_OF[x.go]));
  for (const t of board.top.querySelectorAll('[role="tab"]')) {
    const k = t.id.slice(6), on = k !== "now" && k !== board.tab && need.has(k);
    t.classList.toggle("has-dot", on);
    if (on) t.setAttribute("aria-label", `${t.textContent}, 볼 것 있음`); else t.removeAttribute("aria-label");
  }
}

/** 서버에 기록이 남는 일. 관리자 탭을 열 때 관리자 기록을 다시 읽을지 이 수로 안다 */
const leaves = (b, p) => p.finally(() => { b.left += 1; });

/** 기한이 지난 친구 초대 링크를 지운다(update278). 누를 것도 볼 것도 없는 일이라 조용히 한다: 못 했으면 다음에 열 때 다시 한다 */
const tidyLinks = (b) => core.cleanInvites().then((n) => { if (n) b.left += 1; }, () => null);

/** 카드마다 부르는 일: get 으로 받아 put 으로 그린다. 못 받으면 그 카드에 text 와 '다시 시도'. 제목 아래를 통째로 바꾸면 안 되는 카드는 wait(다시 부르는 동안)와 miss(못 받음)가 따로 있다 */
const LOAD = {
  jobs: { get: () => pub.runs(), put: putRuns, text: GITHUB, wait: () => noRuns(WAITING, WAITING), miss: (line) => noRuns("결과 모름", "배포 시각 모름", line) },
  issues: { get: () => pub.issues(), put: putIssues, text: GITHUB },
  data: { get: () => pub.facts(), put: putFacts, text: "자료를 불러오지 못했어요" },
  feedback: { get: () => Promise.all([core.feedbackUse(), board.owner ? core.feedbackOpen() : {}]), put: putFeedback, text: "의견을 불러오지 못했어요", miss: noFeedback },
  members: { get: (b) => leaves(b, core.members()), put: putMembers, text: "명단을 불러오지 못했어요", wait: () => noMembers("wait", waiting()), miss: (line) => noMembers("fail", line) },
  reports: { get: (b) => readReports(b, b.reports.shown), put: putReports, text: "신고를 불러오지 못했어요" },
  logs: { get: (b) => { b.logs.seen = b.left; return core.logs(); }, put: putLogs, text: "기록을 불러오지 못했어요" },
  admins: { get: () => core.admins(), put: putAdmins, text: "관리자 목록을 불러오지 못했어요" },
};
/** 카드 하나를 부른다. 그사이 또 불렀으면 마지막 답만 그린다 */
async function load(name) {
  const mine = board, n = mine.asks[name] = (mine.asks[name] || 0) + 1, last = () => board === mine && mine.asks[name] === n;
  const { get, put, text, miss = (line) => empty(name, line) } = LOAD[name];
  try {
    const got = await get(mine);
    if (last()) await put(got);
  } catch (e) {
    if (board !== mine || await gone(e) || !last()) return;
    mine.todo.set(name, name === "jobs" ? [UNKNOWN] : null); // null 은 확인하지 못한 것: '지금 볼 것이 없어요'라고 하지 않게
    miss(failed(text, name));
  }
  if (board === mine) paintNow();
}
/** 여럿을 함께 부른다(열 때와 새로고침). 관리자 기록은 명단과 신고를 본 기록이 남은 다음에 읽는다(그 줄까지 보이게) */
async function loadSet(names) {
  const mine = board, marks = ["reports", "members", "got"], one = (n) => (n === "got" ? readGot() : load(n));
  mine.at = new Date();
  paintTop();
  await Promise.all([...names.filter((n) => !marks.includes(n)).map(one),
    Promise.all(names.filter((n) => marks.includes(n)).map(one)).then(() => (mine.owner && board === mine ? load("logs") : null))]);
}

/** 서버가 잠겼다고 하면 한 번 더 묻는다(카드 여럿이 한꺼번에 막혀도 한 번). 정말 잠겼으면 잠금 화면으로 가고 true. 아직 열린 시간이면 그 카드만 못 불러온 것으로 둔다(false) */
async function gone(e) {
  if (!e || !["LOCKED", "SIGNED_OUT"].includes(e.code)) return false;
  const mine = board;
  if (!mine) return true;
  mine.check = mine.check || core.state().then((s) => !s.until, () => true).finally(() => { mine.check = null; });
  const out = await mine.check;
  if (out && board === mine) await shut();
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
  keepStrip();
  box.replaceChildren(...(items.length ? [h("h3", {}, "지금 볼 것"), h("ul", {}, items.map((t) => h("li", {}, t.href
    ? h("a", { class: `adm-todo${t.bad ? " is-bad" : ""}`, href: t.href, ...away, "data-key": t.text }, svg(t.icon), t.text, svg("ext", 16))
    : h("button", { class: `adm-todo${t.bad ? " is-bad" : ""}`, type: "button", "data-go": t.go, "data-key": t.text }, svg(t.icon), t.text, svg("next", 16)))))]
    : [h("p", { class: "adm-clear" }, ...(!done ? [spinner(), "확인하는 중"] : sure ? [svg("ok"), "지금 볼 것이 없어요"] : ["지금 볼 것을 확인하지 못했어요"]))]));
  moveStrip();
  if (on) [...box.querySelectorAll("[data-key]")].find((x) => x.dataset.key === on)?.focus({ preventScroll: true }); // 다시 그려도 초점은 그 칸에
  dots();
  if (done && !board.told) { // 처음 다 확인했을 때 한 번 읽힌다
    board.told = true;
    tell("status", items.length ? `지금 볼 것. ${items.map((t) => t.text).join(", ")}` : box.textContent);
  }
}
/** 띠를 옆으로 민 자리를 적어 두고 되돌린다: 다시 그리거나 다른 탭에 다녀와도 그대로. 안 보이는 동안에는 늘 0이라 재지 않는다 */
function keepStrip() {
  const ul = board.main.querySelector(".adm-now ul");
  if (ul && ul.clientWidth) board.x = ul.scrollLeft;
}
function moveStrip() {
  const ul = board.main.querySelector(".adm-now ul");
  if (ul) ul.scrollLeft = board.x;
}
/** 띠에서 고른 카드로: 그 탭을 열고 보이게 내린 뒤 제목에 초점, 어디인지 알게 테두리가 잠깐 */
function goTo(name) {
  openTab(TAB_OF[name]);
  const c = boxOf(name);
  c.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  c.classList.remove("is-hit");
  void c.offsetWidth; // 이어서 또 눌러도 처음부터 보이게
  c.classList.add("is-hit");
  setTimeout(() => c.classList.remove("is-hit"), 1200);
  c.querySelector("h3").focus({ preventScroll: true });
}

// ---------------------------------------------------------------- 쪽 넘기기(명단, 기록, 신고, 받은 신고)

const PAGES = '[data-box="members"], [data-box="logs"]'; // 줄 수를 재는 카드
/** 보던 자리: first 는 첫 줄, size 는 한 쪽의 줄 수, n 은 넘긴 차례(그사이 또 찾거나 넘겼으면 앞의 것은 버린다) */
const page = (size) => ({ first: 0, size, n: 0 });

/** 회원 명단(ul.adm-pick)의 한 쪽에 드는 줄 수. one 은 줄 하나(li). 목록을 비우고 남는 높이를 줄의 제 높이로 나눈다. 줄은 남는 높이를 똑같이 나눠 갖는다(--n)
 *  (아래 카드에 결과나 오류 줄이 생기면 40까지 줄어들 수 있지만 셀 때는 48로 센다, 디자인 211판).
 *  세 단일 때만 잰다. 그보다 좁으면 탭의 안이 스크롤하니 열 줄이다. 재는 동안의 모습은 화면에 나오지 않는다(한 번에 끝난다) */
function rowsOfList(ul, one) {
  if (!WIDE.matches) { ul.style.setProperty("--n", ROWS); return ROWS; }
  ul.style.setProperty("--n", 1);
  ul.replaceChildren(one);
  const room = ul.clientHeight;
  one.style.cssText = "position: absolute; visibility: hidden; inset-inline: 0";
  one.firstElementChild.style.minHeight = "var(--touch)";
  const n = Math.max(LEAST, Math.floor(room / one.getBoundingClientRect().height));
  ul.replaceChildren();
  ul.style.setProperty("--n", n);
  return n;
}
/** 관리자 기록(div.adm-rows 안의 표)의 한 쪽에 드는 줄 수. one 은 줄 하나(tr). 남는 높이는 줄 높이(--rh)로 나눠 갖는다 */
function rowsOfTable(box, one) {
  const table = box.querySelector("table"), rows = table.tBodies[0];
  table.style.removeProperty("--rh");
  if (!WIDE.matches) return ROWS;
  rows.replaceChildren(one);
  const room = box.clientHeight - table.tHead.offsetHeight, n = Math.max(LEAST, Math.floor(room / one.getBoundingClientRect().height));
  rows.replaceChildren();
  table.style.setProperty("--rh", `${Math.floor(room / n)}px`);
  return n;
}
/** 보일 쪽의 첫 줄: 줄 수가 바뀌어도 보던 첫 줄이 든 쪽이고, 줄(n개)이 줄었으면 마지막 쪽이다 */
function firstOf(x, n) {
  const at = (i) => Math.floor(i / x.size) * x.size;
  return Math.min(at(x.first), at(Math.max(0, n - 1)));
}
/** 보이는 탭의 명단이나 기록을 다시 재고 그린다: 탭을 열 때, 창 크기가 바뀔 때, 카드에 오류 줄이 생기거나 사라질 때. 숨은 탭은 높이가 0이라 재지 않는다(그리는 쪽이 가린다) */
function fit() {
  if (!board || trip) return;
  if (board.tab === "people" && board.members.state === "ok") paintMembers();
  if (board.tab === "admin") paintLogs();
}
/** 꺾쇠와 '1~10'. n 은 받아 둔 줄, total 은 모두의 줄(모르면 n 보다 하나 많게), more 는 서버에 더 있는지. 끝에 닿아 못 누르게 된 꺾쇠에 초점이 있었으면 다른 꺾쇠로 옮긴다 */
function paintPager(name, first, size, n, total, more) {
  const box = boxOf(name), pg = box.querySelector(".adm-pg"), [prev, next] = pg.querySelectorAll("button"), on = document.activeElement;
  const short = more && first + size > n; // 마지막으로 받은 쪽이 덜 찼다(창을 키웠다): '다음'이 이 쪽부터 채운다
  pg.querySelector("span").textContent = n ? `${comma(first + 1)}~${comma(Math.min(first + size, n))}` : "";
  prev.disabled = first === 0;
  next.disabled = !short && first + size >= total;
  pg.hidden = !short && total <= size;
  if (pg.hidden) { if (pg.contains(on)) box.querySelector("h3").focus({ preventScroll: true }); } else if (on === prev && prev.disabled) next.focus(); else if (on === next && next.disabled) prev.focus();
}
// 넘기는 카드 넷: rows 는 받아 둔 줄, next 는 서버에 더 있는지, more 는 이어서 받기
const PAGED = {
  members: { rows: memberRows, paint: paintMembers, next: () => !askedKey() && board.members.next, more: moreMembers },
  logs: { rows: () => board.logs.rows, paint: paintLogs, next: () => board.logs.next, more: moreLogs },
  reports: { rows: reportRows, paint: paintReports, next: () => null },
  got: { rows: gotRows, paint: paintGot, next: () => null },
};
/** 줄이 until 개가 될 때까지 이어서 받는다. 명단은 받을 때마다 본 기록이 남으니 다음 쪽이 모자랄 때만 부른다 */
async function gather(name, until) {
  const mine = board, p = PAGED[name];
  while (board === mine && p.next() && p.rows().length < until) await p.more();
}
async function turnPage(b) {
  const mine = board, name = b.dataset.pg, x = mine[name], p = PAGED[name], d = Number(b.dataset.d);
  if (b.getAttribute("aria-busy") === "true") return;
  wipe();
  const n = p.rows().length, first = firstOf(x, n), at = d > 0 && p.next() && first + x.size > n ? first : first + d * x.size, k = x.n += 1;
  if (p.next() && n < at + x.size) {
    const stop = busyOn(b);
    try { await gather(name, at + x.size); } catch (e) { await oops(e, boxOf(name), LOAD[name].text); return; } finally { await stop(); }
    if (board !== mine || x.n !== k) return;
  }
  if (at >= 0 && at < p.rows().length) x.first = at;
  p.paint();
  tell("status", boxOf(name).querySelector(".adm-pg > span").textContent);
}

// ---------------------------------------------------------------- 회원

const PICK = "명단에서 회원을 고르면 나와요";
const membersCard = () => card("members", "닉네임을 정한 회원", { cls: " adm-fill", count: true, pages: true }, h("label", { class: "searchbox" }, svg("search"),
  h("input", { type: "search", placeholder: "닉네임이나 번호로 찾기", "aria-label": "회원 찾기", autocomplete: "off", spellcheck: "false", enterkeyhint: "search" })), h("ul", { class: "adm-pick", hidden: true }), ...lines());
/** 번호 바꿔 주기: 명단에서 고른 회원의 번호 */
const retagCard = () => card("retag", "번호 바꿔 주기", { small: "" }, h("form", { class: "adm-form", "data-form": "retag", novalidate: true }, inline(
  field("adm-retag-to", "to", "새 번호", { inputmode: "numeric", maxlength: "6", placeholder: "000000", enterkeyhint: "done" }), submitBtn("바꾸기")), ...lines()));
const reportsCard = () => card("reports", "닉네임 신고", { cls: " adm-fill", count: true, side: btn("closed", "끝낸 신고도 보기"), pages: true }, waiting(), ...lines());
const orphansCard = () => card("orphans", "지운 계정이 남긴 번호와 열쇠", { side: btn("orphans", "찾기") }, h("p", { class: "adm-note" }, ORPHANS), ...lines());
const askedKey = () => pub.memberKey(boxOf("members").querySelector('input[type="search"]').value);
/** 보일 줄: 찾는 글이 있으면 받아 둔 줄과 찾아서 받은 줄 가운데 맞는 것만 */
function memberRows() {
  const m = board.members, key = askedKey();
  return key ? [...m.rows, ...m.extra].filter((r) => pub.memberHit(r, key)) : m.rows;
}

/** 명단의 첫 쪽(50줄). 명단은 볼 때마다 서버에 기록이 남는다(admin-core members). 새로고침이면 보던 쪽과 고른 회원은 그대로 둔다 */
async function putMembers(r) {
  const mine = board, m = mine.members;
  Object.assign(m, { state: "ok", rows: r.rows, next: r.next, total: r.total, extra: [], asked: [] });
  m.pick = r.rows.find((x) => m.pick && x.uid === m.pick.uid) || m.pick;
  countIn("members", r.total);
  paintPicked();
  if (!askedKey()) await gather("members", m.first + m.size);
  if (board === mine) search(true); // 명단이 오기 전에 찾는 글을 적어 두었으면 그 글로
}
/** 명단을 부르는 동안(wait)과 못 불러왔을 때(fail): 목록 자리에 그 줄 */
function noMembers(state, line) {
  const box = boxOf("members"), ul = box.querySelector(".adm-pick");
  board.members.state = state;
  for (const x of box.querySelectorAll(":scope > :is(.adm-none, .adm-fail)")) x.remove();
  ul.replaceChildren();
  ul.hidden = true;
  ul.after(line);
  countIn("members", 0);
  box.querySelector(".adm-pg").hidden = true;
}
async function moreMembers() {
  const mine = board, m = mine.members, from = m.next, r = await leaves(mine, core.members({ after: from }));
  if (board !== mine || m.next !== from) return; // 그사이 새로 불렀다
  for (const x of r.rows) { // 찾아서 먼저 받아 둔 줄이면 그 줄을 그대로 쓴다
    const i = m.extra.findIndex((y) => y.uid === x.uid);
    m.rows.push(i < 0 ? x : m.extra.splice(i, 1)[0]);
  }
  Object.assign(m, { next: r.next, total: r.total });
  countIn("members", r.total);
}

/** 회원 한 줄: 닉네임#번호, 학교 계정(본인이 보이게 둔 사람만. 이용이 정지된 동안에는 그것 대신 정지 중). 누르면 카드 셋이 그 사람 것이 된다(pick) */
function memberRow(r) {
  const p = board.members.pick;
  const b = h("button", { type: "button", class: "adm-row", "aria-current": p && p.uid === r.uid ? "true" : null }, h("span", { class: "w" }, who(r.nick, r.tag)),
    r.limit && r.limit.hold ? h("small", {}, "정지 중") : r.school ? h("small", {}, "학교 계정") : null);
  b.member = r;
  return h("li", {}, b);
}
/** 명단의 한 쪽을 그린다. 더 찾는 동안과 못 찾았을 때도 받아 둔 줄은 보인다 */
function paintMembers() {
  const m = board.members, box = boxOf("members"), ul = box.querySelector(".adm-pick"), on = ul.contains(document.activeElement) ? document.activeElement.member : null;
  for (const x of box.querySelectorAll(":scope > :is(.adm-none, .adm-fail)")) x.remove();
  if (m.find === "fail") ul.after(failed(LOAD.members.text, "find"));
  ul.hidden = false;
  if (board.tab === "people" && !trip) m.size = rowsOfList(ul, memberRow({ nick: "닉네임", tag: "000000", school: true }));
  const rows = memberRows(), n = rows.length, first = firstOf(m, n), seen = rows.slice(first, first + m.size);
  ul.replaceChildren(...seen.map(memberRow));
  if (!n) {
    ul.hidden = true;
    if (m.find !== "fail") ul.after(m.find ? waiting() : none(askedKey() ? "검색 결과가 없어요" : "닉네임을 정한 회원이 없어요"));
  } else if (m.find === "wait" && seen.length < m.size) ul.append(h("li", {}, waiting()));
  const more = !!PAGED.members.next();
  paintPager("members", first, m.size, n, more ? Math.max(m.total, n + 1) : n, more);
  if (on) ([...ul.querySelectorAll("button")].find((b) => b.member.uid === on.uid) || box.querySelector("h3")).focus({ preventScroll: true });
}

/** 찾기: 불러온 줄에서 바로 거르고, 명단을 덜 불러왔으면 잠깐 멈췄을 때 서버에 앞글자로 묻는다. 찾는 글이 바뀌면 첫 쪽으로(keep 이면 보던 쪽 그대로).
 *  다 받은 답의 앞글자에 이어 적은 것은 다시 묻지 않는다(물을 때마다 명단을 본 기록이 남는다. 적은 닉네임은 기록에 넣지 않는다) */
function search(keep = false) {
  clearTimeout(typing);
  const mine = board, m = mine.members, key = askedKey();
  m.n += 1; // 넘기던 쪽은 버린다
  if (!keep) m.first = 0;
  if (m.state !== "ok") return; // 명단이 아직 오지 않았거나 못 불러왔다
  const known = !key || key === "#" || !m.next || m.asked.some((a) => (a.all ? key.startsWith(a.key) : a.key === key));
  m.find = known ? "" : "wait";
  paintMembers();
  if (known) return;
  typing = setTimeout(async () => {
    try {
      const r = await leaves(mine, core.findMembers(key));
      if (board !== mine) return;
      m.asked.push({ key, all: !r.more });
      m.extra.push(...r.rows.filter((x) => ![...m.rows, ...m.extra].some((y) => y.uid === x.uid)));
      if (askedKey() !== key) return; // 그사이 더 적었다: 그 글로 다시 묻는 중이다
      m.find = "";
      paintMembers();
      const n = memberRows().length;
      tell("status", n ? `결과 ${comma(n)}명` : "검색 결과가 없어요");
    } catch (e) {
      if (board !== mine || await gone(e) || askedKey() !== key) return;
      m.find = "fail";
      paintMembers();
    }
  }, 600);
}

/** 고른 회원에게 하는 일(번호 바꾸기, 제한하기, 풀기)이 끝나지 않았나. 그사이에 사람을 바꾸면 그 답이 다른 사람의 카드에 적힌다 */
const working = () => !!board.main.querySelector('[data-box="retag"] [aria-busy="true"], [data-box="limit"] [aria-busy="true"]');
/** 회원을 골랐다: 카드 셋이 그 사람 것이 되고 '받은 신고'를 읽는다. 두 단부터는 카드가 명단 옆에 있고, 한 단에서는 화면 밖이라 그리로 내린다 */
function pick(r) {
  const m = board.members, at = boxOf("retag");
  if (working()) return;
  wipe();
  if (!m.pick || m.pick.uid !== r.uid) board.got.first = 0;
  m.pick = r;
  for (const b of boxOf("members").querySelectorAll(".adm-pick button")) if (b.member.uid === r.uid) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
  at.querySelector("form").elements.to.value = "";
  paintPicked();
  readGot();
  if (TWO.matches) return;
  at.scrollIntoView({ block: "start" });
  at.querySelector("h3").focus({ preventScroll: true });
}
/** 고른 회원의 카드 셋: 단이 나뉘어 있어서 누구 것인지 카드마다 제목 줄에 적는다(디자인 211판) */
function paintPicked() {
  const p = board.members.pick;
  for (const name of ["retag", "got", "limit"]) {
    const aside = boxOf(name).querySelector(".adm-h small");
    aside.hidden = !p;
    aside.replaceChildren(...(p ? [who(p.nick, p.tag)] : []));
  }
  paintLimit();
}
/** 회원 하나가 바뀌었다(번호, 닉네임, 이용 제한): 명단의 줄과 카드 셋을 같이 고친다 */
function changed(uid, now) {
  const m = board.members;
  for (const x of new Set([...m.rows, ...m.extra, m.pick])) if (x && x.uid === uid) Object.assign(x, now);
  if (m.state === "ok") paintMembers();
  paintPicked();
}
/** 신고 줄의 닉네임#번호: 명단에서 그 회원을 찾아 고른다. 신고한 뒤에 번호를 바꿔 준 사람도 찾게 계정으로 알아본다. 그사이 계정을 지웠으면 고른 사람 없이 '검색 결과가 없어요'다 */
async function findReported(b) {
  const mine = board, m = mine.members, r = reportRows().find((x) => x.id === b.dataset.id), all = () => [...m.rows, ...m.extra], input = boxOf("members").querySelector('input[type="search"]');
  if (working()) return;
  let row = all().find((x) => x.uid === r.target);
  if (!row) {
    try { row = await leaves(mine, core.member(r.target)); } catch (e) { await oops(e, boxOf("reports"), LOAD.members.text); return; }
    if (board !== mine) return;
    if (row && !all().some((x) => x.uid === row.uid)) m.extra.push(row);
  }
  input.value = row ? `#${row.tag}` : r.handle;
  m.asked.push({ key: askedKey(), all: false }); // 누구인지 이미 안다: 찾기가 서버에 또 묻지 않게
  search();
  if (row) {
    pick(row);
    if (TWO.matches) [...boxOf("members").querySelectorAll(".adm-pick button")].find((x) => x.member.uid === row.uid)?.focus();
    return;
  }
  m.pick = null;
  paintPicked();
  paintGot();
  input.focus();
  tell("status", "검색 결과가 없어요");
}
/** 고른 회원이 받은 신고(끝낸 것까지). 한 번 읽은 사람은 다시 골라도 다시 읽지 않는다(읽을 때마다 서버에 '신고 보기' 기록이 남는다) */
async function readGot() {
  const mine = board, m = mine.members, r = m.pick;
  if (!r) return;
  if (!m.got.has(r.uid)) m.got.set(r.uid, leaves(mine, core.reportsOf(r.uid, r.tag)).then((rows) => { m.got.set(r.uid, rows); }));
  paintGot();
  const read = m.got.get(r.uid);
  if (Array.isArray(read)) return;
  try {
    await read;
  } catch (e) {
    if (m.got.get(r.uid) === read) m.got.delete(r.uid); // 다시 고르거나 '다시 시도'를 누르면 다시 묻는다
    if (board !== mine || await gone(e)) return;
  }
  if (board === mine && m.pick && m.pick.uid === r.uid) paintGot(); // 그사이 다른 사람을 골랐으면 버린다
}
/** 받은 신고 하나. 누구 것인지는 제목 옆에 있으니 까닭이 먼저다. 이름을 첫머리에 두면 신고한 사람으로 읽혀서, 무엇인지 밝혀 아래에 둔다(라이팅 12/17) */
const gotRow = (r) => h("li", { class: "adm-row" }, h("span", { class: "w" }, REASON[r.reason] || r.reason, h("small", {}, [pub.when(r.created), `신고 당시 ${r.handle}`].filter(Boolean).join(" · ")),
  r.note ? h("span", { class: "m" }, r.note) : null), r.state === "closed" ? h("small", {}, "끝냄") : null);
/** 고른 회원의 읽어 둔 신고(아직 못 읽었으면 빈 줄) */
function gotRows() {
  const { pick: p, got } = board.members, read = p && got.get(p.uid);
  return Array.isArray(read) ? read : [];
}
/** 신고를 여러 번 받은 사람이면 여기도 쪽으로 넘긴다(한 화면에 들게). 꺾쇠는 넘칠 때만 둔다: 없으면 이름이 제목 줄의 오른쪽 끝에 온다 */
function paintGot() {
  const { pick: p, got } = board.members, read = p && got.get(p.uid), rows = gotRows(), n = rows.length, x = board.got, head = boxOf("got").querySelector(".adm-h"), first = firstOf(x, n);
  countIn("got", n);
  fill("got", !p ? none(PICK) : !read ? failed(LOAD.reports.text, "got") : read !== rows ? waiting() : n ? h("ul", { class: "adm-list" }, rows.slice(first, first + x.size).map(gotRow)) : none("받은 신고가 없어요"));
  if (n > x.size && !head.querySelector(".adm-pg")) head.append(pager("got"));
  const pg = head.querySelector(".adm-pg");
  if (pg) paintPager("got", first, x.size, n, n, false);
  if (pg && pg.hidden) pg.remove();
}

// ---------------------------------------------------------------- 이용 제한(서버 일은 update216, 카드는 디자인 211판. 이용약관 제8조②. 12월 31일부터)

const RARE = "정지는 위반이 반복되거나 심할 때만 써 주세요"; // 정지 옆에 꼭 둔다(법무 12/17)
const TOLD = "본인에게 사유와 문의 주소가 보여요"; // 알림이 든 안드로이드 판(1.0.3)은 12/18 에 모두에게 나갔다. 아이폰은 첫 판부터 들어 있다
const LIMIT_ERR = { NOT_YET: "이용 제한은 12월 31일부터 쓸 수 있어요", BAD_REASON: "사유를 골라 주세요", ALREADY: "이미 임시 닉네임이에요", NEED_NUMBER: "네 자리 번호를 쓰는 회원이에요. 번호부터 바꿔 주세요" };
let arm = 0; // 한 번 누른 '제한하기'가 풀리는 때

const limited = (r) => !!r.limit && (r.limit.rename || r.limit.hold); // 지금 제한 중인가(아니면 지난 제한이거나 없다)
/** 제한 중이 아닌 회원의 폼. 임시 닉네임은 켠 채로 시작한다: 처음이면 이것만으로 된다(법무 12/17). 정지는 되풀이될 때 쓰는 것이라 지난 제한이 있으면 그 옆에 적는다 */
function limitForm({ nick, limit: l }) {
  const temp = nick === core.TEMP_NICK;
  const about = l ? [`지난 제한: ${l.days ? `${pub.day(l.until)}까지 이용 정지` : `${pub.day(l.from)}에 임시 닉네임으로 바꿈`}(${l.why}호).`, RARE] : temp ? [RARE] : [`${RARE}.`, "처음이면 임시 닉네임부터예요"];
  return h("form", { class: "adm-form adm-limit", "data-form": "limit", novalidate: true },
    temp ? h("p", { class: "check" }, LIMIT_ERR.ALREADY) : h("label", { class: "check" }, h("input", { type: "checkbox", name: "ren", checked: true }), "임시 닉네임으로 바꾸기"),
    h("div", { class: "adm-hold" }, h("span", { id: "adm-hold-t" }, "이용 정지"), h("div", { class: "seg", role: "radiogroup", "aria-labelledby": "adm-hold-t", "aria-describedby": "adm-hold-n" },
      [0, ...core.HOLD_DAYS].map((n) => h("label", {}, h("input", { type: "radio", name: "hold", value: String(n), checked: n === 0 }), n ? `${n}일` : "안 함")))),
    h("p", { class: "adm-note", id: "adm-hold-n" }, about.flatMap((t) => [h("span", {}, t), " "])),
    h("select", { class: "select", name: "why", "aria-label": "사유" }, h("option", { value: "" }, "사유 고르기"), core.RESTRICT_WHY.map((t, i) => h("option", { value: String(i + 1) }, `${i + 1}호 ${t}`))),
    ...lines(), h("p", { class: "adm-why" }, TOLD), submitBtn("제한하기"));
}
/** 고른 회원의 이용 제한: 제한 중이면 무엇이 언제까지인지와 풀기, 아니면 폼. 값은 명단의 줄에 같이 온다(limit). 새로고침해도 그대로면 고르던 것을 지우지 않는다 */
function paintLimit() {
  const box = boxOf("limit"), head = box.querySelector(".adm-h"), p = board.members.pick, l = p && p.limit, on = core.limitsOn(), now = JSON.stringify([on, p && [p.uid, p.nick, l]]);
  if (board.limit === now) return;
  board.limit = now;
  for (const x of [box.querySelector(":scope > form"), head.querySelector(".btn-text")]) if (x) x.remove();
  if (!on || !p) { fill("limit", none(on ? "명단에서 회원을 고르면 쓸 수 있어요" : LIMIT_ERR.NOT_YET)); return; }
  if (limited(p)) {
    fill("limit", h("ul", { class: "adm-list" }, h("li", { class: "adm-row" }, h("span", { class: "w" }, [l.rename ? core.TEMP_NICK : "", l.hold ? `${pub.when(l.until)}까지 이용 정지` : ""].filter(Boolean).join(", "),
      h("small", {}, `${pub.when(l.from)} · ${l.why}호 ${core.RESTRICT_WHY[l.why - 1]}`)), btn("free", "풀기"))),
    h("p", { class: "adm-note is-line" }, `풀면 본인에게 보이는 알림도 사라져요${l.rename ? ". 닉네임은 돌아오지 않고 본인이 새로 정해요" : ""}`));
    return;
  }
  fill("limit");
  box.insertBefore(limitForm(p), box.querySelector(":scope > .error-line"));
  if (l) head.append(btn("forget", "지난 제한 지우기"));
}
/** 한 번 누른 '제한하기'를 처음으로: 8초가 지났거나, 고른 것을 바꿨거나, 다른 것을 눌렀을 때. 버튼의 글만 남고 설명이 사라지면 무엇을 하는지 모르고 누른다 */
function disarm() {
  clearTimeout(arm);
  const b = board && board.main.querySelector('[data-form="limit"] [data-armed]');
  if (!b || b.getAttribute("aria-busy") === "true") return;
  delete b.dataset.armed;
  b.textContent = "제한하기";
  b.form.querySelector(":scope > .adm-msg").textContent = "";
}
/** 제한하기: 한 번 누르면 누구에게 무엇을 하는지 적고, 8초 안에 한 번 더 누르면 한다(읽을 것이 두 줄이라 다른 두 번 누르기보다 길다) */
async function restrict(form) {
  const mine = board, p = mine.members.pick, b = form.querySelector('button[type="submit"]'), { ren, hold, why } = form.elements;
  const want = { rename: !!ren && ren.checked, days: Number(hold.value), why: Number(why.value) };
  if (b.getAttribute("aria-busy") === "true") return;
  if (!b.dataset.armed) {
    wipe();
    if (!want.rename && !want.days) {
      fail(form, ren ? "임시 닉네임이나 이용 정지를 골라 주세요" : "이용 정지 기간을 골라 주세요", ren ? "ren" : null);
      if (!ren) form.querySelector(".seg").setAttribute("aria-invalid", "true");
      (ren || form.querySelector('[name="hold"]:checked')).focus();
    } else if (!want.why) {
      fail(form, LIMIT_ERR.BAD_REASON, "why");
      why.focus();
    } else {
      b.dataset.armed = "1";
      b.drawn = Date.now();
      b.textContent = "정말 제한하기";
      note(form, `${handleOf(p)}의 ${!want.rename ? `이용을 ${want.days}일 동안 정지해요` : `닉네임을 임시 닉네임으로 ${want.days ? `바꾸고 ${want.days}일 동안 이용을 정지해요` : "바꿔요"}`}(${want.why}호). 한 번 더 눌러 주세요`);
      arm = setTimeout(disarm, 8000);
    }
    return;
  }
  if (hasty(b)) return;
  clearTimeout(arm);
  const stop = busyOn(b, PROGRESS.limit), box = boxOf("limit");
  let r = null, bad = null;
  try { r = await leaves(mine, core.restrict(p.uid, want)); } catch (e) { bad = e; }
  await stop();
  if (bad) {
    disarm();
    if (LIMIT_ERR[bad.code] && form.isConnected) fail(form, LIMIT_ERR[bad.code]); else await oops(bad, form, "이용을 제한하지 못했어요");
  } else if (board === mine) {
    changed(p.uid, r);
    note(box, want.days ? `${want.rename ? "임시 닉네임으로 바꾸고 " : ""}${pub.when(r.limit.until)}까지 정지했어요` : "임시 닉네임으로 바꿨어요");
    box.querySelector("h3").focus();
  }
}
/** 풀기와 '지난 제한 지우기'는 같은 일이다: 그 사람의 제한 문서를 지운다(법무 12/17). 결과는 다시 나온 폼에 */
async function freeOne(past) {
  const mine = board, p = mine.members.pick, box = boxOf("limit"), at = () => box.querySelector(":scope > form") || box;
  try {
    await leaves(mine, core.free(p.uid));
    if (board !== mine) return;
    changed(p.uid, { limit: null });
    note(at(), past ? "지난 제한을 지웠어요" : "이용 제한을 풀었어요");
    box.querySelector("h3").focus();
  } catch (e) { await oops(e && e.code === "NOT_FOUND" ? null : e, at(), "이용 제한을 풀지 못했어요"); } // NOT_FOUND: 다른 관리자가 먼저 풀었다
}

// ---------------------------------------------------------------- 지운 계정이 남긴 번호와 열쇠

/** 수만 보인다(닉네임이 든 열쇠 이름은 보이지 않는다). 계정마다 하나씩 읽는 일이라 열 때 저절로 찾지 않는다 */
async function orphanStep(b, clean) {
  const mine = board, box = boxOf("orphans"), text = (t) => { box.querySelector(".adm-note").textContent = t; tell("status", t); };
  try {
    const got = await leaves(mine, clean ? core.cleanOrphans(mine.found) : core.orphans());
    if (board !== mine) return null;
    const left = clean ? 0 : got.numbers.length + got.handles.length + got.limits.length, count = (n) => `번호 ${n(got.numbers)}개 · 열쇠 ${n(got.handles)}개${n(got.limits) ? ` · 이용 제한 ${n(got.limits)}개` : ""}`;
    if (clean) text(`정리했어요 · ${count((x) => x)}`);
    else text(left ? count((x) => x.length) : "남은 것이 없어요");
    mine.found = left ? got : null;
    mine.todo.set("due", []);
    mine.todo.set("orphans", left ? [{ order: 4, icon: "key", text: `지운 계정이 남긴 것 ${left}개`, go: "orphans" }] : []);
    paintNow();
    return () => { b.textContent = left ? "정리" : "찾기"; b.dataset.adm = left ? "clean" : "orphans"; };
  } catch (e) {
    await oops(e, box, clean ? "정리하지 못했어요" : "찾지 못했어요");
    return null;
  }
}

// ---------------------------------------------------------------- 신고

/** 신고 한 줄: 그때 닉네임#번호(누르면 그 회원을 고른다), 까닭과 보낸 때, 덧붙인 말. 신고한 사람은 보이지 않는다(법무 11/17) */
const reportRow = (r) => h("li", { class: "adm-row" }, h("span", { class: "w" }, h("button", { type: "button", class: "adm-who", "data-adm": "find", "data-id": r.id }, person(r.handle)), h("small", {}, [REASON[r.reason] || r.reason, pub.when(r.created)].filter(Boolean).join(" · ")),
  r.note ? h("span", { class: "m" }, r.note) : null),
r.state === "closed" ? h("small", {}, "끝냄") : h("button", { type: "button", class: "btn-add", "data-adm": "close", "data-id": r.id }, "끝내기"));
/** 남은 신고(all 이면 끝낸 것까지)를 읽는다. 무엇을 물었는지 답에 같이 둔다: 그사이 '끝낸 신고도 보기'를 눌렀을 수 있다 */
const readReports = (b, all) => leaves(b, core.reports({ all })).then((rows) => ({ rows, all }));

function putReports({ rows, all }) {
  const r = board.reports;
  r.open = rows.filter((x) => x.state !== "closed");
  r.done = all ? rows.filter((x) => x.state === "closed") : r.shown ? r.done : null; // 접어 둔 것은 다시 펼 때 새로 읽는다
  paintReports();
}
/** 보일 줄: 남은 신고, '끝낸 신고도 보기'면 그 아래에 끝낸 것 */
function reportRows() {
  const r = board.reports;
  return r.shown && r.done ? [...r.open, ...r.done] : r.open;
}
function paintReports() {
  const r = board.reports, n = r.open.length, rows = reportRows(), first = firstOf(r, rows.length);
  countIn("reports", n);
  fill("reports", rows.length ? h("ul", { class: "adm-list" }, rows.slice(first, first + r.size).map(reportRow)) : none("남은 신고가 없어요"));
  paintPager("reports", first, r.size, rows.length, rows.length, false);
  board.todo.set("reports", n ? [{ order: 1, icon: "flag", bad: true, text: `닉네임 신고 ${comma(n)}건`, go: "reports" }] : []);
}

/** 신고 하나를 끝낸다. 초점은 그 자리에 온 줄(없으면 앞 줄, 그것도 없으면 제목) */
async function closeReport(b) {
  const mine = board, box = boxOf("reports"), r = mine.reports, { id } = b.dataset, buttons = () => [...box.querySelectorAll('[data-adm="close"]')], at = buttons().indexOf(b);
  try {
    await leaves(mine, core.closeReport(id));
    if (board !== mine) return;
    const i = r.open.findIndex((x) => x.id === id), [x] = i < 0 ? [] : r.open.splice(i, 1);
    if (x && r.done) r.done.unshift({ ...x, state: "closed" });
    for (const rows of mine.members.got.values()) if (Array.isArray(rows)) for (const y of rows) if (y.id === id) y.state = "closed"; // 고른 회원의 '받은 신고'에서도 끝냄
    paintReports();
    r.drawn = Date.now(); // 다음 신고의 '끝내기'가 같은 자리로 올라왔다
    paintGot();
    paintNow();
    const left = r.open.length, rest = buttons();
    note(box, left ? `끝냈어요 · 남은 신고 ${comma(left)}건` : "끝냈어요");
    (rest[Math.min(Math.max(at, 0), rest.length - 1)] || box.querySelector("h3")).focus();
  } catch (e) { await oops(e, box, "끝내지 못했어요"); }
}

/** 끝낸 신고를 아래에 잇거나 도로 접는다. 처음 펼 때만 서버에서 읽는다 */
async function toggleClosed(b) {
  const mine = board, box = boxOf("reports"), r = mine.reports;
  try {
    const got = r.shown || r.done ? null : await readReports(mine, true);
    if (board !== mine) return null;
    r.shown = !r.shown;
    r.first = 0;
    if (got) putReports(got); else paintReports();
    paintNow();
    if (r.shown && !r.done.length) note(box, "끝낸 신고가 없어요");
    return () => { b.textContent = r.shown ? "남은 신고만 보기" : "끝낸 신고도 보기"; };
  } catch (e) {
    await oops(e, box, LOAD.reports.text);
    return null;
  }
}

// ---------------------------------------------------------------- 의견(비공개 저장소의 열린 이슈)

/** 이번 한 시간에 받은 수(제목 옆)와 열린 의견의 수, 새것 셋: 종류, 번호와 연 날. 제목과 글은 여기 없고 줄을 누르면 GitHub 에서 열린다
 *  (update227: 옮기는 작업이 적은 feedbackInbox/open 을 읽는다. 토큰을 넣지 않는다. 법무 12/17 '제목은 어디에도 저장하지 않는다'). 주인만 본다.
 *  옮기는 작업은 한 시간마다인데 GitHub 가 예약을 몇 시간씩 빼먹는다(12/24 에는 네 시간 가까이): 목록이 LIST_OLD 보다 오래됐고 새로 받은 것도 없으면 제목 옆에 목록의 때를 적는다.
 *  Google Play 리뷰가 있으면(update259, 디자인 262판) 의견은 새것 하나만 두고 둘째 줄이 리뷰다. 누르면 카드 안이 리뷰 목록으로 바뀌고, 새로고침해도 보던 목록 그대로다. 남은 리뷰가 없으면 의견으로 돌아온다 */
const LIST_OLD = 2 * 3600e3;
function putFeedback(got) {
  board.feedback.got = got;
  paintFeedback();
}
function paintFeedback() {
  const [use, got] = board.feedback.got, rows = got.rows || [], rv = (got.stores && got.stores.reviews) || { rows: [], late: false };
  const box = boxOf("feedback"), seen = box.querySelector(".adm-reviews");
  box.classList.add("adm-fill");
  if (!rv.rows.length) board.feedback.reviews = false;
  if (board.feedback.reviews) {
    const y = seen ? seen.scrollTop : 0, list = h("ul", { class: "adm-list adm-reviews", tabindex: "0", "aria-label": PLAY_REVIEWS }, rv.rows.map(reviewRow));
    feedbackHead(true, rv.rows.length, "최근 7일");
    fill("feedback", list);
    list.scrollTop = y; // 새로고침해도 읽던 자리
    return;
  }
  const old = !use.n && Date.now() - Date.parse(got.at) > LIST_OLD; // got.at 이 없으면(주인이 아니거나 아직 안 적힘) 거짓
  feedbackHead(false, got.open ?? rows.length, old ? `${pub.when(got.at)} 기준` : `이번 한 시간에 ${comma(use.n)}개 받음(${use.max}개까지)`);
  const stars = got.stores ? starRow(got.stores) : null, review = rv.rows.length ? reviewsLine(rv.rows) : rv.late && got.stores.play.count !== null ? row(PLAY_REVIEWS, "확인한 지 3일 넘음", "") : null;
  const n = review ? 1 : stars ? 2 : 3; // 카드는 세 줄이다: 별점이 맨 아랫줄을 쓰면 의견은 새것 둘, 리뷰의 줄도 있으면 하나
  const two = stars && { "--k": "2" }, line = !got.rows ? "열린 의견은 자동 작업이 목록을 만들면 나와요" : !rows.length ? "열린 의견이 없어요" : "";
  fill("feedback", !board.owner ? none("열린 의견은 주인 계정에만 나와요")
    : [line && !review ? (stars ? h("div", { class: "is-even", style: two }, none(line)) : none(line)) // 의견이 없어도 별점은 셋째 줄 자리에
      : h("ul", { class: "adm-list is-even", style: two }, line ? h("li", {}, none(line)) : rows.slice(0, n).map((x) => rowLink(x.url, KIND[x.kind] || "의견", [`#${x.number}`, pub.day(x.at)].join(" · "), null)), review), stars]);
}
/** 의견 카드의 제목 줄. reviews 면 리뷰 목록의 것(오른쪽은 '의견 보기'), 아니면 의견의 것(비공개 저장소를 여는 '모두 보기') */
function feedbackHead(reviews, n, aside) {
  const head = boxOf("feedback").querySelector(".adm-h"), at = head.querySelector("small"), side = head.lastElementChild;
  head.querySelector("h3").firstChild.data = reviews ? PLAY_REVIEWS : "의견";
  countIn("feedback", n);
  at.textContent = aside;
  at.hidden = !aside;
  if (reviews === (side.dataset.adm === "opinions")) return;
  const all = link(inbox.PAGE, "모두 보기");
  all.addEventListener("click", (e) => { if (hasty(board.feedback)) e.preventDefault(); }); // '의견 보기'를 더블클릭하면 둘째 누름이 같은 자리에 온 이 링크에 떨어진다
  side.replaceWith(reviews ? btn("opinions", "의견 보기") : all);
}
/** 의견과 리뷰 목록을 오간다. 누른 것이 사라지니 초점은 카드의 제목, 돌아올 때는 리뷰의 줄 */
function showReviews(on) {
  Object.assign(board.feedback, { reviews: on, drawn: Date.now() });
  paintFeedback();
  const box = boxOf("feedback");
  (on ? box.querySelector("h3") : box.querySelector(".adm-rv") || box.querySelector("h3")).focus();
}
const PLAY_REVIEWS = "Google Play 리뷰";
/** 리뷰의 줄: 수와, 새 리뷰 하나의 별점과 글(넘치면 말줄임). '최근 7일'이 없으면 바로 아래의 평가 수와 견줘 리뷰가 모두 그만큼인 것으로 읽힌다(라이팅 12/26) */
const reviewsLine = (rows) => h("li", {}, h("button", { type: "button", class: "adm-row adm-rv", "data-adm": "reviews" }, h("span", { class: "w" }, h("span", {}, `최근 7일 ${PLAY_REVIEWS} ${rows.length}개`),
  h("small", {}, `별점 ${rows[0].stars} · ${[rows[0].title, rows[0].text].filter(Boolean).join(" ")}`)), svg("next", 16)));
/** 목록의 리뷰 하나. 제목은 옛 리뷰에만 있다. 남이 쓴 글이라 글자로만 넣고 자르지 않는다 */
const reviewRow = (x) => h("li", { class: "adm-row" }, h("span", { class: "w" }, x.title ? h("b", {}, x.title) : null, x.text ? h("span", {}, x.text) : null, h("small", {}, `별점 ${x.stars} · ${dayOf(x.day)}`)));
/** 스토어 별점 한 줄(update229): Google Play 와 App Store 의 평균 별점과 평가 수. 누르면 그 스토어의 앱 페이지가 열린다(아직 안 열린 앱은 누를 곳이 없다).
 *  이름(aria-label)이 있어야 'App Store, 공개 전'만 들려도 무슨 칸인지 안다(디자인 12/23) */
const starRow = (s) => h("ul", { class: "adm-cells is-2 is-even adm-stores", style: { "--k": "1" }, "aria-label": "스토어 별점" }, [["Google Play", s.play], ["App Store", s.ios]].map(([name, x]) => {
  const say = h("span", { class: "w" }, h("span", {}, name), h("small", {}, x.count === null ? (x.late ? "확인한 지 3일 넘음" : "확인하지 못했어요") : !x.url ? "공개 전" : x.stars === null ? "별점 나오기 전" : `별점 ${x.stars.toFixed(1)}, 평가 ${comma(x.count)}개`));
  return h("li", {}, x.url ? h("a", { class: "adm-cell", href: x.url, ...away }, say, svg("ext", 16)) : h("div", { class: "adm-cell" }, say));
}));
function noFeedback(line) {
  board.feedback.reviews = false;
  feedbackHead(false, 0, "");
  boxOf("feedback").classList.add("adm-fill");
  empty("feedback", line);
}

// ---------------------------------------------------------------- 자동 작업, 버전, 자료, 공개 저장소 이슈

/** 작업 여섯 칸. 모르는 것(none)은 점선 아이콘과 unknown */
const jobList = (jobs, unknown) => h("ul", { class: "adm-cells is-2 is-even", style: even(Math.ceil(jobs.length / 2)) }, jobs.map((j) => h("li", {}, h("a", { class: `adm-cell adm-job is-${j.state}`, href: j.url, ...away }, svg(j.state),
  h("span", { class: "w" }, h("b", {}, j.name), h("small", {}, j.state === "none" ? unknown : `${JOB[j.state]} · ${pub.when(j.at)}`))))));
/** 웹에 나가 있는 것과 아직 안 나간 커밋, 이 웹 코드의 앱 버전(스토어 심사 중이면 아직 나가지 않은 버전이다). 웹이 언제 나갔는지 모르면 unknown */
const liveList = (r, unknown) => h("ul", { class: "adm-list is-even" }, r && r.main ? rowLink(r.main.url, "main(배포 전)", r.main.title, pub.when(r.main.at)) : null,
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
  fill("issues", r.count ? h("ul", { class: "adm-list is-even" }, r.rows.map((x) => rowLink(x.url, x.title, `#${x.number} · ${pub.day(x.at)}`, null))) : none("열린 이슈가 없어요"));
}
function putFacts(r) {
  fill("data", h("ul", { class: "adm-list is-even", style: even(r.terms.length + (r.policy ? 1 : 0)) },
    r.terms.map((t) => row(t.name, t.rooms === null ? "" : t.rooms ? `최근 30일에 강의실이 바뀐 분반 ${comma(t.rooms)}개` : "최근 30일에 바뀐 강의실 없음", t.at ? `${pub.when(t.at)} 기준` : "")),
    r.policy ? row("개인정보 처리방침", r.policy.next ? `다음 버전 ${dayOf(r.policy.next)}` : "다음 버전 없음", r.policy.on ? `${dayOf(r.policy.on)} 시행` : "") : null));
}

// ---------------------------------------------------------------- 관리자 기록(주인만)

/** 기록 한 줄: 언제, 누가, 한 일, 내용(계정 번호. 명단과 남은 것 찾기는 본 것의 수. 이용 제한은 정지한 날수와 이용약관의 호도), 기기 */
function logRow(r) {
  const n = comma(r.n), tags = r.who.split(",").filter((x) => x && x !== "all").map((x) => `#${x}`);
  const of = r.act === "members" ? (r.who === "all" ? `전체 ${n}명` : `${n}명`) : r.act === "orphans" ? `${n}개 확인` : ["clean", "links"].includes(r.act) ? `${n}개` : r.act === "reports" && !tags.length ? `${n}건`
    : r.act === "retag" && tags.length === 2 ? `${tags[0]}에서 ${tags[1]}${ro(tags[1])}` : [...tags, ...(r.why ? [...(r.n ? [`${n}일`] : []), `제6조 ${r.why}호`] : [])].join(", ");
  return h("tr", {}, h("td", {}, pub.when(r.at)), h("td", {}, r.me ? "나" : r.by ? person(r.by) : "지운 계정"), h("td", { class: "act" }, ACT[r.act] || r.act), h("td", { class: "of" }, of), h("td", {}, r.device));
}
/** 기록의 첫 쪽(50줄). 새로고침이면 보던 쪽까지 이어서 받는다 */
async function putLogs(r) {
  const mine = board, l = mine.logs;
  Object.assign(l, { rows: r.rows, next: r.next });
  fill("logs", h("div", { class: "adm-rows" }, h("table", { class: "adm-log" }, h("thead", {}, h("tr", {}, ["언제", "누가", "한 일", "내용", "기기"].map((x) => h("th", { scope: "col" }, x)))), h("tbody", {}))));
  paintLogs();
  if (l.first && l.next) { await gather("logs", l.first + l.size); if (board !== mine) return; paintLogs(); }
  const c = await core.chores(r).catch(() => null); // 기록은 보인다: 띠만 모른다고 한다
  if (board !== mine) return;
  mine.todo.set("due", c && c.due ? [{ order: 5, icon: "key", text: "남은 번호와 열쇠 찾은 지 5일 넘음", go: "orphans" }] : []);
  mine.todo.set("logs", c && (c.old ? [{ order: 6, icon: "old", text: `콘솔에서 지울 관리자 기록 ${comma(c.old)}개`, href: `${CONSOLE}project/_/firestore` }] : []));
}
function paintLogs() {
  const l = board.logs, box = board.owner && boxOf("logs").querySelector(".adm-rows");
  if (!box) return;
  if (board.tab === "admin" && !trip) l.size = rowsOfTable(box, logRow({ at: board.at, me: true, act: "open", who: "", n: 0, device: "Chrome · Windows" }));
  const n = l.rows.length, first = firstOf(l, n);
  box.querySelector("tbody").replaceChildren(...l.rows.slice(first, first + l.size).map(logRow));
  paintPager("logs", first, l.size, n, n + (l.next ? 1 : 0), !!l.next);
}
async function moreLogs() {
  const mine = board, l = mine.logs, from = l.next, r = await core.logs({ after: from });
  if (board !== mine || l.next !== from) return;
  l.rows.push(...r.rows);
  l.next = r.next;
}
/** 새 기록이 남았다: 첫 쪽부터 다시 */
function newLogs() {
  board.logs.first = 0;
  load("logs");
}

// ---------------------------------------------------------------- 관리자(주인만)와 잠그기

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
    newLogs();
    await load("admins");
    if (board !== mine) return;
    note(box, remove ? "관리자에서 뺐어요" : "비밀번호를 처음으로 돌렸어요. 다음에 들어올 때 새로 정해요");
    (box.querySelector(`[data-adm="reset"][data-uid="${uid}"]`) || box.querySelector("ul [data-adm]") || box.querySelector("h3")).focus(); // 다시 그려서 누른 버튼이 사라졌다
  } catch (e) { await oops(e, box, remove ? "관리자에서 빼지 못했어요" : "비밀번호를 처음으로 돌리지 못했어요"); }
}

async function lockNow() {
  try {
    await core.lock();
  } catch (e) {
    if (!board) return;
    const text = `잠그지 못했어요. ${e && e.code === "OFFLINE" ? "연결되면 다시 해 주세요" : "다시 해 주세요"}`;
    paintTop(text);
    tell("alert", text);
    return;
  }
  if (sheet.open) await enter("잠갔어요");
}

// ---------------------------------------------------------------- 개발자 메뉴와 시험

/** 개발자 메뉴(js/dev.js, 이 기기 도구)를 받아 탭 안에 그린다. 못 받은 주소는 브라우저가 다시 묻지 않아서 다시 시도할 때는 주소를 바꾼다 */
async function loadDev() {
  const mine = board, at = mine.main.querySelector(".adm-pane.is-dev"), one = (x) => at.replaceChildren(h("div", { class: "adm-col" }, card("dev", "개발자 메뉴", { cls: " adm-fill" }, x)));
  one(waiting());
  try {
    const dev = devMiss ? await import(`./dev.js?again=${devMiss}`) : await import("./dev.js");
    if (board === mine) mine.dev = dev.draw(at, api, { card, btn, lines, svg, note, fail, tell, wipe, trial });
  } catch {
    devMiss += 1;
    if (board === mine) one(failed("개발자 메뉴를 불러오지 못했어요", "dev"));
  }
}

/** 시험을 앱 화면에 진짜로 띄운다. 대시보드 위에 겹치면 사용자가 보는 모습이 아니라서, 판을 문서에서 떼어 두고 시트를 닫는다(build 의 close 는 trip 이 있으면 판을 버리지 않는다).
 *  start(연 버튼, 끝났을 때 부를 것). popup 은 앱이 끝난 것을 알려 주지 않는 팝업이다: 열린 dialog 가 닫히는 것으로 안다. 끝났다는 말이 끝내 없으면 계정 화면에서 다시 열 때 처음부터 그린다(open) */
function trial(b, start, popup) {
  const { top, main } = board, opener = sheet.returnTo, run = { b, y: main.scrollTop, x: top.querySelector(".adm-tabs").scrollLeft };
  trip = run;
  sheet.returnTo = null; // 초점은 띄운 것이 받는다
  top.remove();
  main.remove();
  sheet.close();
  try { start(opener, () => back(run)); } catch { back(run); return; }
  if (popup) follow(run);
}
function follow(run) {
  if (trip !== run) return;
  const d = [...document.querySelectorAll("dialog[open]")].pop();
  if (d) d.addEventListener("close", () => follow(run), { once: true }); else back(run);
}
/** 시험이 끝났다: 떼어 둔 판을 되붙이고 누른 버튼으로. 아무것도 다시 읽지 않는다. 그사이 열린 시간이 끝났거나 로그아웃했으면 잠금 화면이다 */
function back(run) {
  if (trip !== run) return; // 그사이 계정 화면에서 다시 열었다
  trip = null;
  const opener = document.querySelector('[data-acct="admin"]'); // 열 때 받은 버튼은 처음 화면(로그인, 학과와 학번, 처음 안내)에서 돌아오면 새로 그려져 문서에 없다
  if (board && new Date(st.until).getTime() <= Date.now()) plain();
  if (!board) {
    plain(h("p", { class: "adm-msg", role: "status" }, "확인하는 중"));
    api.openSheet(sheet, opener);
    enter(ERR.LOCKED);
    return;
  }
  sheet.prepend(board.top, board.main);
  api.openSheet(sheet, opener);
  board.main.scrollTop = run.y; // 떼었다 붙이면 밀어 둔 자리가 처음으로 간다
  board.top.querySelector(".adm-tabs").scrollLeft = run.x;
  run.b.focus({ preventScroll: true });
  if (board.dev) board.dev.measure();
  if (!opener) gone({ code: "LOCKED" }); // 계정 화면에 '관리자 화면' 줄이 없다: 새 버전 알림이 떠 있는 동안 로그아웃했을 수 있다. 아직 열려 있는지 서버에 한 번 묻는다
}

// ---------------------------------------------------------------- 누르기

async function submit(form) {
  const b = form.querySelector('button[type="submit"]'), kind = form.dataset.form, mine = board;
  const val = (name) => (form.elements[name] ? form.elements[name].value : "");
  if (kind === "limit") { await restrict(form); return; }
  if (b.getAttribute("aria-busy") === "true") return;
  wipe();
  const p = mine ? mine.members.pick : null; // 번호를 바꿔 줄 사람
  if (kind === "retag" && !p) { fail(form, "명단에서 회원을 골라 주세요", "to"); return; }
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
      const r = await leaves(mine, core.retag(/^\d{6}$/.test(p.tag) ? p.tag : handleOf(p), val("to")));
      if (board !== mine) return;
      changed(p.uid, { nick: r.nick, tag: r.tag }); // 번호로 찾았으니 그사이 본인이 바꾼 닉네임도 온다
      form.elements.to.value = "";
      note(form, r.from === r.tag ? "이미 그 번호예요" : `${handleOf(r)}${ro(r.tag)} 바꿨어요`);
    } else if (kind === "add") {
      const r = await core.addAdmin(val("who"));
      if (board !== mine) return;
      form.reset();
      note(form, `관리자로 더했어요 · ${handleOf(r)}`);
      load("admins");
      newLogs();
    } else if (kind === "change") {
      await core.changePassword(val("new"));
      if (board !== mine) return;
      form.reset();
      note(form, "비밀번호를 바꿨어요");
      if (mine.owner) newLogs();
    }
  } catch (e) {
    missed = true;
    const name = FIELD[kind][e && e.code];
    if (!gated) await oops(e, form, CANT[kind], name); else if (form.isConnected) fail(form, say(e, CANT[kind]), name);
  } finally {
    await stop();
    if (gated) {
      for (const i of form.querySelectorAll('input[type="password"]')) i.value = "";
      if (missed && form.isConnected) form.querySelector("#adm-pw").focus(); // 틀렸으면 다시 넣을 칸으로
    }
  }
}

/** 새로고침: 보는 탭의 것과 '지금 볼 것'의 것(자동 작업, 신고, 기록)만 다시 읽는다. 고른 회원과 보던 쪽은 그대로 */
async function refresh(b) {
  const mine = board, { only } = b.dataset, { tab, members } = mine;
  if (only) { // 카드의 '다시 시도'. 누른 버튼이 사라져서 초점은 제목(개발자 메뉴는 탭)으로
    (only === "dev" ? mine.top.querySelector("#adm-t-dev") : boxOf(only === "find" ? "members" : only).querySelector("h3")).focus({ preventScroll: true });
    if (only === "dev") await loadDev();
    else if (only === "find") search(true);
    else if (only === "got") await readGot();
    else { (LOAD[only].wait || (() => fill(only, waiting())))(); await load(only); }
    return;
  }
  if (tab === "people") members.got.clear();
  if (tab === "dev" && mine.dev) mine.dev.measure();
  await loadSet(["jobs", "reports", ...{ now: ["issues", "data", "feedback"], people: ["members", "got"], admin: mine.owner ? ["admins"] : [], dev: [] }[tab]]);
  if (board === mine) tell("status", `${clock(mine.at)} 기준`);
}

const DO = { refresh, lock: lockNow, reviews: () => hasty(board.feedback) || showReviews(true), opinions: () => showReviews(false), close: closeReport, closed: toggleClosed, orphans: (b) => orphanStep(b, false), clean: (b) => orphanStep(b, true),
  find: findReported, free: () => freeOne(false), forget: () => freeOne(true),
  reset: (b) => changeAdmin(b, false), remove: (b) => changeAdmin(b, true), image: (b) => board.dev.image(b), wipe: () => api.wipe() };
async function act(k, b) {
  if (k === "close" && hasty(board.reports)) return;
  if (SURE[k]) { // 두 번 눌러야 한다(4초 안에)
    if (!b.dataset.armed) {
      disarm();
      const text = b.textContent, t = setTimeout(() => b.back(), 4000);
      b.back = () => { clearTimeout(t); delete b.dataset.armed; b.textContent = text; };
      b.dataset.armed = "1";
      b.drawn = Date.now();
      b.textContent = SURE[k];
      return;
    }
    if (hasty(b)) return;
    b.back(); // 하는 동안에는 제 글로(길어지면 진행 글이 된다)
  }
  const stop = busyOn(b, b.dataset.only ? WAITING : PROGRESS[k]);
  if (!stop) return;
  wipe();
  let after = null;
  try { after = await DO[k](b); } finally { await stop(); }
  if (typeof after === "function") after(); // 하는 일에 따라 버튼의 글이 바뀐다(진행 글을 걷은 다음에)
}
