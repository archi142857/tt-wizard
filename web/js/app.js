// TT Wizard 화면(디자인 규칙 v3.5). 자료(data/*.json)는 scripts/export_web.py 가 만들고, 탐색은 engine.js 가 브라우저에서 한다.
// 앱은 아래 탭 셋이다(10/22, 테마는 10/23 오후): 내 시간표(저장한 시간표, 과목 추가), 탐색(입력, 결과), 테마(테마 고르기). 정보(정보 → 자료 출처·
// 의견 보내기·개발자 정보·오픈소스 라이선스)는 탭과 같은 층의 따로 된 묶음이고(10/23) 전체 화면 지도가 그 위에 뜬다. 화면만 방문 기록(pushState)을 남기고 탭 바꾸기와 시트(<dialog>)는 남기지 않는다.
// 화면 문구는 디자인 규칙 '문구'를 따른다(문장은 해요체 한 줄, 그 밖에는 명사구).
import { DAY_KO, parseCourses, TravelMatrix, search, countFeasible, feasible, routeLine, whyNone, meetsRules, gapFit, fitLabel, byWalk } from "./engine.js";
import { indexCourses as indexSearch, searchCourses, splitMarks, normKey, placesOf } from "./search.js";
import * as T from "./timetables.js";
import { termInfo, buildIcs, termRangeLabel, MIME as ICS_MIME } from "./ics.js"; // 캘린더 파일(.ics, 백엔드 update102·104. docs/calendar.md)
import { studentFrom, limitOf, sectionTag, courseTag, noticeFor, sourceText, scheduleSourceText } from "./limits.js"; // 수강 제한 알림(백엔드 update105. docs/limits.md)
import * as R from "./requirements.js"; // 졸업 요건 탭(백엔드 update100·101·106·107·108. docs/requirements.md 2·2-1절)
import { rmLay, rmGeo, rmPath, rmTip } from "./roadmap.js"; // 로드맵 가로 판의 배치와 선(디자인 194판)
import { baseTiles } from "./basemap.js"; // 바탕 지도 타일 층(백엔드 update156, 사용자 11/28 '지도 최적화'. 그림은 아래 drawBasemap. docs/basemap.md '타일로 그리기')
import { inAppBrowser } from "./inapp.js"; // 앱 안 브라우저 가려내기(백엔드 update276)

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- 어디서 도는지: 웹, 설치한 PWA, 스토어 앱(Capacitor 의 android·ios)
// 앱마다 다른 것(설치 안내, 서비스 워커와 새 버전 알림, 외부 링크, 햅틱)은 이 값으로만 가른다. CSS 는 html[data-shell] 을 본다.
// 스토어 앱은 안드로이드·iOS 모두 Capacitor 다(10/1 update34, TWA 는 쓰지 않는다). 앱 연결 스크립트(js/native.js, 백엔드 몫)가
// 이 파일보다 먼저 돌며 자료 받기, 안드로이드 뒤로 가기(열린 시트 닫기 → 이전 화면 → 앱 내리기), <html data-platform> 을 맡는다
const capacitor = window.Capacitor;
const SHELL = capacitor?.isNativePlatform?.() ? (capacitor.getPlatform?.() === "android" ? "android" : "ios")
  : (matchMedia("(display-mode: standalone)").matches || navigator.standalone) ? "pwa" : "web";
const IN_APP = SHELL === "android" || SHELL === "ios"; // 스토어 앱: 서비스 워커·설치 안내·새 버전 알림 없음, 외부 링크는 Capacitor Browser
document.documentElement.dataset.shell = SHELL;
const HOST = IN_APP ? "" : inAppBrowser(); // 앱 안 브라우저(인스타그램이나 카카오톡이 링크를 여는 제 웹뷰)로 연 웹이면 그 앱(이름을 모르는 앱은 other), 아니면 빈 글. 밖에서 여는 것은 아래 hostGo

// ---------------------------------------------------------------- 처음 설치한 사람처럼 보기(웹 개발자 메뉴의 두 줄, 디자인 177판 ④, 백엔드 12/2 ⓑ)
// 사용자 12/2 '재설치뿐만 아니라 처음 설치한 사람의 입장에서도 시뮬레이션 해볼 수 있는 방법이 있으면 좋겠음'. 개발자 메뉴가 새 탭으로 이 웹 앱을
// '?sim=fresh'(처음 깐 사람: 빈 저장소) 또는 '?sim=again'(다시 깐 사람: 이 기기 기록의 사본, 앱 연결의 firstRun 이 true 인 것처럼)로 연다. 그 탭은 기기 저장소 대신
// 메모리 속 저장소(localStorage, sessionStorage)를 써서 내 기록을 건드리지 않고 새로 고치면 처음부터다. 로그인 모듈 대신 로그아웃한 꼴의 흉내(SIM_ACCOUNT)라
// 로그인과 맞추기를 하지 않는다(Google 버튼은 '지금은 로그인을 쓸 수 없어요'). 웹 앱에는 앱 연결이 없어 기록을 넘기지 않는다. 스토어 앱에서는 켜지지 않는다.
// 저장소를 바꾸지 못한 브라우저는 내 기록에 쓰지 않게 여기서 멈추고 보통 주소로 다시 연다
const SIM = IN_APP ? null : /^(fresh|again)$/.exec(new URLSearchParams(location.search).get("sim") || "")?.[0] || null;
if (SIM) {
  const memStorage = (copy) => {
    const data = new Map(copy);
    const api = { getItem: (k) => (data.has(String(k)) ? data.get(String(k)) : null), setItem: (k, v) => { data.set(String(k), String(v)); },
      removeItem: (k) => { data.delete(String(k)); }, clear: () => data.clear(), key: (i) => [...data.keys()][i] ?? null };
    return new Proxy(api, { // Object.keys(localStorage) 와 length 도 메모리 속 열쇠로
      get: (t, n) => (n === "length" ? data.size : n in t ? t[n] : data.get(n)),
      ownKeys: () => [...data.keys()],
      getOwnPropertyDescriptor: (t, n) => (data.has(n) ? { value: data.get(n), enumerable: true, configurable: true, writable: true } : undefined),
      has: (t, n) => n in t || data.has(n),
    });
  };
  let copy = [];
  if (SIM === "again") { try { copy = Object.keys(localStorage).filter((k) => k.startsWith("ttw.")).map((k) => [k, localStorage.getItem(k)]); } catch { copy = []; } }
  const mem = memStorage(copy), memS = memStorage([]);
  try { Object.defineProperty(window, "localStorage", { value: mem, configurable: true }); Object.defineProperty(window, "sessionStorage", { value: memS, configurable: true }); } catch { /* 아래 */ }
  if (window.localStorage !== mem || window.sessionStorage !== memS) { location.replace(location.pathname); throw new Error("sim storage"); }
  document.documentElement.dataset.sim = SIM;
}

// ---------------------------------------------------------------- 설정

const APP_VERSION = "1.0.10";
// 정보 화면 링크. 주소가 정해지면 넣는다(비어 있으면 그 행을 보이지 않는다)
// 개인정보 처리방침 공개 페이지(스토어에 적는 주소와 같게). 백엔드 update74 가 docs/legal/privacy.md 로 만든 web/privacy/(GitHub Pages). 앱 묶음에는 넣지 않아 늘 이 주소를 연다
const PRIVACY_URL = "https://archi142857.github.io/tt-wizard/privacy/";
// 이용 규칙(134판, 법무 11/15 ②: 계정이 생겨 처리방침 새 판과 같은 날 올린다. 백엔드가 web/terms/ 로 올린다, 문서 11/15). 로그인을 열 때만 보인다(accountWanted)
const TERMS_URL = "https://archi142857.github.io/tt-wizard/terms/";
// 처리방침·이용 규칙 다음 판(앱 안 닉네임 신고, 학교 계정 늘 표시)의 시행일, 새 판을 사이트에 올린 날, 정보 두 줄 값을 둘 끝 날(한국 시각 날짜).
// 사용자 11/23 02:00 '앞당겨'(12/4 → 11/30, 문서·백엔드 11/23). 디자인 160판: 바뀜 알림은 올린 날부터 시행일 전날까지, 값 '11월 30일 바뀜'은 시행일 뒤 7일까지
// (12/1 부터 정보 두 줄 값은 늘 보이는 '2026년 11월 30일 시행'이라 끝 날 markTo 는 policy.json 꼴을 보는 데만 쓴다. renderInfo).
// 신고 시트(reportOn)는 시행일부터, 학교 계정 표시 알림의 날짜도 이것(launchNotices). 바뀜 알림과 정보 두 줄 값은 웹 자료 data/policy.json 이 오면 그 판으로(policyNotes)
const POLICY_NEXT = "2026-11-30", POLICY_POSTED = "2026-11-23", POLICY_MARK_TO = "2026-12-07";
// 개발자 정보(10/23 사용자가 정한 글. 처리방침의 개인정보 보호책임자·스토어 연락처와 같다). 메일은 누르면 메일 앱이 제목을 채워 연다
const DEV_NAME = "동물생명공학전공 25학번 이영표";
const DEV_MAIL = "sanger.lee138@gmail.com";
const DEV_MAIL_HREF = `mailto:${DEV_MAIL}?subject=${encodeURIComponent("TT Wizard 문의")}`;
// Google Play 앱 페이지: 안드로이드 앱의 '리뷰 남기기'와 안드로이드 웹의 '설치'
const PLAY_URL = "https://play.google.com/store/apps/details?id=com.ttwizard.app";
// App Store 앱 페이지(아이폰 앱): 아이폰 앱의 '리뷰 남기기'와 아이폰 웹의 '설치'
const APPSTORE_URL = "https://apps.apple.com/kr/app/id6848249397";
// 그 페이지가 누구에게나 열렸는가(index.html 맨 위 html 의 data-play="open", data-appstore="open"). 날짜로 켜지 않고,
// 열린 것을 확인한 뒤 그 값 하나를 바꿔 올린다(백엔드 12/16). 웹 소개 페이지의 스토어 배지도 같은 값을 본다
const PLAY_OPEN = document.documentElement.dataset.play === "open";
const APPSTORE_OPEN = document.documentElement.dataset.appstore === "open";
// 스토어 앱의 '리뷰 남기기'가 가는 곳. 애플은 앱 페이지 주소 끝에 action=write-review 를 붙이면 리뷰 쓰는 화면을 바로 연다(RequestReviewAction 문서)
const REVIEW_URL = { android: PLAY_URL, ios: `${APPSTORE_URL}?action=write-review` };
// 바탕 지도의 간행심사 표시(법무 12/16: 심사받은 지도에는 간행연도, 심사기관, 심사한 날짜, 심사번호를 적는다). 통지서의 값은 자료로 온다(data/campus.json 의 map_review.
// 저장소의 data/map_review.json, docs/basemap.md): 앱을 새로 내지 않고도 넣을 수 있다. 없으면 null 이고 두 곳 모두 안 보인다.
// { year: "2026", by: 심사기관, on: "2026년 0월 0일", no: "2026 심사필(000호)" }. 자료 출처의 '지도' 셋째 줄에 다 적고, 크게 보는 지도의 출처에는 번호만 더한다
const mapReview = () => state.campus?.map_review || null;
const CATALOG_URL = "https://sugang.snu.ac.kr/"; // 수강편람 누리집(자료 출처, 시트의 '수강편람' 링크)
const RESULTS_STEP = 8; // 폰 검색 결과: 처음 개수이자 '더 보기' 한 번에 더 보이는 개수
// 넓은 화면 결과 카드(검색 결과, 과목 둘러보기)는 더 보기 없이 다 보인다(10/2 사용자). 처음엔 FEED_STEP 개를 그리고 끝의 FEED_LEAD 개 행
// 가운데 하나가 보이면 다음 FEED_STEP 개를 이어 붙인다(결과 2천 개를 한 번에 그리지 않게, 한 글자 칠 때 16개만. 카드 안 스크롤은 style.css)
const FEED_STEP = 16, FEED_LEAD = 6;
// 후보 카드: 처음 목록에 올리는 수이자 '더 보기' 한 번에 붙는 수(넓은 화면의 2·3열이 꽉 차는 수). 목록 제목의 찾은 수도 이만큼씩 는다
// (10/4 사용자: 더 보기와 더 찾기를 하나로, 개수도 하나로)
const RANKS_STEP = 6;
// 처음 찾는 조합 수(24). 6개만 목록에 올리고 나머지는 찾아 둔다(아래 '순위'). RANKS_STEP 의 배수라 찾아 둔 것이 늘 한 번 누를 몫으로 떨어진다
const TOP_K = RANKS_STEP * 4;
// 워커를 못 쓰는 브라우저에서 화면 스레드로 계산할 때: 조합 수 어림(과목마다 분반 묶음 수를 곱한 것)이 이보다 크면
// 스피너를 먼저 띄우고 계산한다(계산하는 동안에는 500ms 뒤에 스피너를 그릴 수 없다)
const HEAVY = 100000;
const LONG_MS = 10000; // 계산이 이보다 길어질 것 같으면 진행 정도와 '취소'를 보인다
const TERMS = { 1: "1학기", S: "여름학기", 2: "2학기", W: "겨울학기" };
const TERM_ORDER = ["1", "S", "2", "W"]; // 한 해 안의 학기 순서(학기 선택칸)
// 추가 설정의 점심시간(아래 '추가 설정'): 길이는 30·60·90분, 시간대는 시작 10:00~14:00 · 끝 11:00~15:00 을 30분 단위로, 처음 값 11:00~14:00
const LUNCH_MINS = [30, 60, 90];
const LUNCH_FROM = 600, LUNCH_TO = 900, LUNCH_STEP = 30;
const LUNCH_WIN = { start: 660, end: 840 };
// 조합이 없는 까닭(엔진의 cause)마다 오류 줄과 태그. 추가 설정 때문일 때도 시간 겹침과 같은 자리, 같은 모양이고 말만 까닭을 따른다
const NONE_TEXT = { overlap: "겹치지 않는 조합이 없어요", freeDays: "공강 요일에 맞는 조합이 없어요", lunch: "점심시간에 맞는 조합이 없어요", rules: "추가 설정에 맞는 조합이 없어요" };
const NONE_TAG = { overlap: "시간 겹침", freeDays: "공강 요일", lunch: "점심시간", rules: "추가 설정" };
// 교과구분 색 묶음. 색은 style.css 의 cls-* 토큰, 메타 줄에는 원래 이름(일선, 교직)을 쓰고 색 묶음만 '기타'
const CLS_GROUPS = [["전필", "req"], ["전선", "elec"], ["교양", "gen"], ["기타", "etc"]];
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const coarsePointer = matchMedia("(pointer: coarse)");
const finePointer = matchMedia("(hover: hover) and (pointer: fine)"); // 마우스: 지도 확대·축소 버튼, 휠, 끌기
const phoneWide = matchMedia("(max-width: 37.4375em)"); // 폭 600px 아래(폰): 탭이 넷이면 탭 막대의 아이콘을 이름 위에

const state = {
  campus: null, routes: null, routesLoading: null, travel: {},
  current: "", semesters: [], semester: "", semesterMeta: {}, cache: new Map(), loading: false, loaded: false,
  courses: [], byId: new Map(),
  // 담은 과목 [{id, excluded: Set<분반 키>, name, cls, credit, dept}]. 이름 등은 자료에서 사라진 과목을 보이려고 함께 저장한다
  picks: [],
  overrides: {}, // 분반 키 → {rooms, meet, base} 직접 넣은 강의실·시간(아래 '직접 넣은 강의실·시간')
  home: "", homeOther: "", homeDorm: "", mode: "slope", // 출발·도착의 처음 값은 자료(campus.homes)의 첫 항목이다(지금은 정문. 12/1 부터 다른 건물 선택칸의 정문)
  rules: { freeDays: [], lunch: null, win: { ...LUNCH_WIN } }, // 추가 설정: 공강 요일, 점심시간(없음이면 null), 점심을 껐다 켜도 남는 시간대
  // 오류: noSections 는 주요 버튼을 누른 뒤, overlap·general 은 조합이 없을 때(담을 때 바로, 또는 주요 버튼을 누른 뒤). cause = 조합이 없는 까닭(overlap·freeDays·lunch·rules)
  errors: { noSections: new Set(), overlap: new Set(), cause: "overlap", general: null },
  result: null, rank: 0, day: 0, reveal: false,
};

// ---------------------------------------------------------------- 작은 도구

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style") for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : String(c));
  return el;
}

function svg(markup) {
  const t = document.createElement("template");
  t.innerHTML = markup.trim();
  return t.content.firstChild;
}

// 아이콘: 2px 선, 둥근 끝, 채움 없음(디자인 규칙 '아이콘')
const I = {
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  right: '<path d="M9 6l6 6-6 6"/>',
  left: '<path d="M15 6l-6 6 6 6"/>',
  big: '<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>', // 로드맵 크게 보기(198판)
  out: '<path d="M8 16L16 8M9.5 8H16v6.5"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  more: '<path d="M5.5 12h.01M12 12h.01M18.5 12h.01" stroke-width="3.2"/>',
  share: '<circle cx="17.5" cy="5.5" r="2.5"/><circle cx="6.5" cy="12" r="2.5"/><circle cx="17.5" cy="18.5" r="2.5"/><path d="M8.65 10.73l6.7-3.96M8.65 13.27l6.7 3.96"/>', // 공유(index.html 의 #tt-share 와 같다. 로드맵 머리 줄)
  msg: '<path d="M20.5 11.5c0 4.1-3.8 7.4-8.5 7.4-1.2 0-2.3-.2-3.3-.6L4 19.5l1.2-3.6c-1.1-1.2-1.7-2.8-1.7-4.4 0-4.1 3.8-7.4 8.5-7.4s8.5 3.3 8.5 7.4z"/>', // 말풍선(공유 카드의 메시지: 웹·iOS)
  edit: '<path d="M4.5 19.5l.9-4.1L15.7 5.1a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.6 18.6z"/><path d="M13.6 7.2l3.2 3.2"/>', // 연필(시간표 목록 시트의 이름 입력칸. 누르는 것이 아니라 고칠 수 있다는 표시)
  cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>', // 달력(공유 카드 캘린더에서 아이폰 앱의 캘린더, 디자인 212판)
  calOut: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M10 13.5l3 2.25-3 2.25"/>', // 달력에 오른쪽 화살표(공유 카드 캘린더의 Tachyon, 디자인 122판)
};
const icon = (paths, size = 24) => svg(`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`);
const HOME_PIN = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11l8-7 8 7v9H4z"></path></svg>';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const uid = (s) => String(s).replace(/[^A-Za-z0-9_-]/g, "_");
const pad2 = (n) => String(n).padStart(2, "0");
const hm = (m) => `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
const range = (a, b, step = 1) => { const out = []; for (let x = a; x <= b; x += step) out.push(x); return out; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const nextPaint = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

// 되살린 저장소로 새로 여는 중(아래 '스토어 앱의 저장소 되살리기'): 켤 때 읽은 빈 값으로 되살린 값을 덮지 않게 그 뒤로는 쓰지 않는다
let reopening = false;
const store = {
  get(k, d) { try { const v = localStorage.getItem("ttw." + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { if (reopening) return; try { localStorage.setItem("ttw." + k, JSON.stringify(v)); } catch { /* 저장이 안 돼도 화면은 돈다(알리지 않는다) */ } },
  del(k) { if (reopening) return; try { localStorage.removeItem("ttw." + k); } catch { /* 무시 */ } },
};
// 이 기기에서 처음 켰다: 켤 때 ttw.* 기록이 하나도 없다(아래 '처음 안내'. 이 줄보다 앞에서는 기록을 쓰지 않는다)
const FRESH = (() => { try { return !Object.keys(localStorage).some((k) => k.startsWith("ttw.")); } catch { return false; } })();
// 담은 과목·직접 넣은 강의실과 시간은 학기마다 따로 둔다(같은 교과목번호·분반 번호라도 학기마다 다른 강좌다)
const semKey = (k, sem = state.semester) => `${k}@${sem}`;

/** 알림 영역(role=status, role=alert)에 읽을 문구. 같은 문구도 다시 읽히게 비웠다가 채운다. 3초 뒤에는 비운다: 남겨 두면 시트를 닫을 때마다 톡백이 또 읽는다(QA 12/15).
 *  wait: 몇 ms 뒤에 채우나. 초점을 옮기며 알릴 때 늦춘다(RM_LATE). 그사이 다른 알림이 오면 그것만 읽는다 */
const liveTimers = {};
function announce(text, kind = "status", wait = 60) {
  // 시트(모달 dialog)가 열려 있으면 그 밖은 inert 라 화면의 알림 영역은 읽히지 않는다. 열린 시트 안에 알림 영역이 있으면 그것을 쓴다(과목 시트, 추가 설정 시트)
  const sheet = topSheet(); // 시트 위에 띄운 팝업(시간표 목록 위의 메뉴·새 시간표)이 있으면 맨 위 것
  const el = (sheet && sheet.querySelector(`[data-live="${kind}"]`)) || $(kind);
  el.textContent = "";
  clearTimeout(liveTimers[kind]);
  liveTimers[kind] = setTimeout(() => {
    el.textContent = text;
    liveTimers[kind] = setTimeout(() => { el.textContent = ""; }, 3000);
  }, wait);
}

// ---------------------------------------------------------------- 표기 (디자인 규칙 '형식')

const fmtCredit = (x) => (x === null || x === undefined || x === "" ? "" : `${+x}학점`);
function dateParts(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso || "");
  return m ? { mo: +m[2], d: +m[3], t: `${m[4]}:${m[5]}` } : null;
}
const asofShort = (iso) => { const p = dateParts(iso); return p ? `${p.mo}월 ${p.d}일 기준` : ""; };
const asofLong = (iso) => { const p = dateParts(iso); return p ? `${p.mo}월 ${p.d}일 ${p.t} 기준` : ""; };

function buildingLabel(b) {
  if (!b) return "강의실 미정";
  return hubName(b) || `${b}동`; // 정문, 행정관 정류장 같은 거점은 이름
}
// 기숙사 동(update40 자료): campus.json 의 dorms = [[동, 종류]]. ids 에 없는 동은 이동시간 지점이 아니라 고를 수도, 지도 번호로 쓸 수도 없다:
// 10/3(update44)부터 919 가 그렇다(919A~D 네 동으로 나뉘었고, 919 는 화면이 건물 번호로 그리지 않게 dorms 에만 남는다)
const DORM_NAME = { 학부: "학부생활관", 대학원: "대학원생활관", 글로벌: "글로벌생활관", 가족: "가족생활관", BK: "BK국제관" }; // 지도에 쓰는 이름(자료의 건물 이름 대신 종류로)
const dormKind = (b) => ((state.campus?.dorms || []).find(([id]) => id === b) || [])[1] || "";
const isDorm = (b) => !!dormKind(b);
/** 출발 후보 거점의 이름(건물 번호가 없는 곳: 정문, 행정관 정류장. campus.json homes 에서 기숙사 동을 뺀 것). 거점이 아니면 "".
 *  지도 번호 자리, 핀 글, 출발·도착 글에 번호(GATE, STOP60) 대신 쓴다(행정관 정류장 STOP60 은 백엔드 update160, 사용자 11/30) */
const hubName = (b) => (b === "GATE" ? "정문" : !b || isDorm(b) ? "" : ((state.campus?.homes || []).find(([id]) => id === b) || [])[1] || "");
/** 지도에 쓰는 건물 이름(많이 확대했을 때 번호 아래). */
const buildingName = (b) => DORM_NAME[dormKind(b)] || ((state.campus?.buildings || {})[b] || [])[0] || "";
/** 출발·도착 이름: 기숙사 동은 어느 동이든 '기숙사'(어느 동인지는 입력 화면 선택칸과 결과 화면 조건 줄만 밝힌다), 정문, 그 밖은 건물. */
function placeLabel(b) {
  if (isDorm(b)) return "기숙사";
  const home = (state.campus?.homes || []).find(([id]) => id === b);
  return home ? home[1] : buildingLabel(b);
}
/** 강의실: 301동 118호, 호수가 글자면 301동 강당, 건물만 알면 301동, 직접 넣은 건물은 301동 (직접 입력).
 *  '호'는 호실 번호(T.ROOM_NO: 118, B102, 101-1)에만 붙인다. 일정의 장소 글(백엔드 update148, 디자인 162판)은 건물 뒤에 이어 '301동 3층 라운지',
 *  건물 없이 적은 글은 그대로('학생회관 4층 동아리방'). 강좌는 건물이 없으면 호실도 없어 '강의실 미정' */
function roomLabel(m) {
  if (!m.building) return m.room ? T.cleanPlace(m.room) : "강의실 미정";
  if (m.manual) return `${m.building}동 (직접 입력)`;
  if (!m.room) return `${m.building}동`;
  return T.ROOM_NO.test(m.room) ? `${m.building}동 ${m.room}호` : `${m.building}동 ${m.room}`;
}
/** 좁은 격자 칸의 강의실(폰 내 시간표, 11/15 사용자가 SNUTT 와 견줌): 수강편람 표기 '200-4213'. 호수가 글자면 '301동 강당', 건물만 알면 '301동'.
 *  여러 곳이면 '2-104-1, 3-107', '61-320, 102~107'(아래 spotsOf) */
function roomShort(m) {
  if (!m.building || m.manual || !m.room) return roomLabel(m).replace(" (직접 입력)", "");
  if (manySpots(m.room)) return spotsOf(roomLabel(m), true).map((s) => s.join("")).join(", ");
  return T.ROOM_NO.test(m.room) ? `${m.building}-${m.room}` : `${m.building}동 ${m.room}`;
}
/** 일정의 장소(디자인 162판): 건물과 장소 글을 한 칸 띄어 잇는다('301동 3층 라운지', 건물만 '301동', 글만 '학생회관 4층 동아리방').
 *  글이 호실 번호면 과목 강의실과 같은 꼴('301동 118호', 좁은 칸 '301-118'). 둘 다 없으면 "" */
const customPlace = (m) => (m.building || m.room ? roomLabel(m) : "");
/** 일정의 장소가 호실 번호 아닌 글인가(칸에서 과목 강의실처럼 늘 다 보이게 하지 않고 남는 줄만큼, 끝은 말줄임. 162판) */
const freePlace = (m) => !!m.room && !(m.building && T.ROOM_NO.test(m.room));
/** 좁은 격자 칸의 강의실 조각과 줄 수(디자인 140판): '200-4213'은 건물 '200-'과 호 '4213'을 줄을 바꾸지 않는 덩이(.r-part) 둘로 두고 그 사이(<wbr>)에서만
 *  줄을 바꾼다. 크롬은 붙임표 뒤마다 끊을 수 있어 덩이 없이는 겹친 반 칸에서 '200-' / '421' / '3', '43-' / '1-' / '304'가 됐다. 덩이가 줄보다 길면 칸 안
 *  여백까지 쓰고 칸 끝에서 잘린다(style.css .wk.is-dense .b-room). 그 밖의 글('강의실 미정', '43-1동')은 과목명처럼 줄보다 긴 낱말에만 글자 사이 줄바꿈 */
function denseRoom(m, text, width, font) {
  const widthOf = canvasWidth(font);
  if (text !== roomShort(m) || !m.building || !m.room || m.manual || !T.ROOM_NO.test(m.room)) return { kids: [breakLong(text, width, widthOf)], lines: textLines(text, font, width) };
  const a = `${m.building}-`, b = String(m.room);
  return { kids: [h("span", { class: "r-part" }, a), h("wbr"), h("span", { class: "r-part" }, b)], lines: widthOf(a + b) <= width ? 1 : 2 };
}
/** 강의실에서 건물만 적을 때: '61동'. 두 건물에서 여는 수업(백엔드 update237 의 '2동 104-1호, 3동 107호')은 '2동, 3동': 첫 건물만 적으면 다른 건물로 가야 하는
 *  학생이 잘못 안다(라이팅 12/24) */
const buildingsLabel = (m) => [...new Set(placesOf(m).map(([b]) => b))].map(buildingLabel).join(", ");
/** 여러 곳을 적은 강의실 글인가: '61동 320, 102~107호'(백엔드 update237). 일정의 장소는 사람이 적은 글이라 여기에 넣지 않는다 */
const manySpots = (text) => /[,~]/.test(text);
/** 여러 곳을 적은 강의실 글 → 곳마다 [동, 번호, 시각]: '61동 321호, 105~107호(15:30~16:45)' → ['61동 ', '321호', ''], ['', '105~107호', '(15:30~16:45)'].
 *  dense(좁은 격자)는 수강편람 표기 '61-321, 105~107(15:30~16:45)'. 같은 동이 이어지면 번호만 적되 번호에 붙임표가 있으면 동을 다시 적는다('5-101-1, 5-101-2':
 *  그냥 '101-2'는 101동 2호로 읽힌다. 디자인 237판) */
function spotsOf(text, dense = false) {
  let at = "";
  return text.split(", ").map((spot) => {
    const [, b, name, time = ""] = /^(?:(\d+(?:-\d+)?)동(?: |(?=\()|$))?(.*?)(\([\d:~]+\))?$/.exec(spot);
    const no = dense ? name.replace(/호$/, "") : name, moved = !!b && b !== at;
    if (b) at = b;
    if (dense && T.ROOM_NO.test(no.split("~")[0])) return [moved || no.includes("-") ? `${at}-` : "", no, time];
    return [b && (moved || !dense || !no) ? `${b}동${no ? " " : ""}` : "", no, time];
  });
}
/** 그 곳들을 칸에 넣을 조각(kids)과 줄 수. 줄은 쉼표 뒤에서 먼저 바꾸고('2동 104-1호,' / '3동 107호'), 한 곳이 줄보다 길 때만 그 안에서 시각의 괄호 앞, 건물과 호 사이, '~' 뒤 차례로
 *  바꾼다(디자인 237판). 한 곳은 .r-spot, 그 안의 줄을 바꾸지 않는 조각은 .r-part, 시각과 이어진 번호('105~107')는 안에 .r-spot 을 한 번 더. 그냥 두면 '102~107' / '호',
 *  '(15:30~16:4' / '5)'처럼 번호와 시각의 가운데가 끊겼다. 조각은 줄 + spare(칸 안 여백)까지 쓰고, wide 는 그래도 길어 잘리는 조각이 있다는 뜻. track 은 자간(px) */
function spotLines(spots, font, width, { spare = 0, track = 0 } = {}) {
  const inked = canvasWidth(font), widthOf = (s) => inked(s) + s.length * track, space = widthOf(" ");
  let wide = false;
  const box = (items) => { // 한 줄에 이어 놓다가 넘치면 다음 줄로. 두 줄이 된 덩이는 줄 폭을 다 쓴다
    let lines = 1, x = 0;
    for (const { w, lines: own, gap } of items) {
      const from = x && gap ? x + space : x;
      if (x && from + w > width - 0.5) { lines += 1; x = w; } else x = from + w;
      lines += own - 1;
    }
    return { w: lines > 1 ? width : x, lines, kids: items.flatMap(({ el, gap }, k) => (k ? [gap ? " " : h("wbr"), el] : [el])) };
  };
  const wrap = (items) => {
    if (items.length === 1) return items[0];
    const { w, lines, kids } = box(items);
    return { el: h("span", { class: "r-spot" }, ...kids), w, lines };
  };
  const piece = (text) => wrap(text.match(/[^~]+~?/g).map((s) => {
    const w = widthOf(s);
    wide ||= w > width + spare;
    return { el: h("span", { class: "r-part" }, s), w, lines: 1 };
  }));
  const { kids, lines } = box(spots.map((spot, k) => {
    const texts = spot.filter(Boolean);
    if (k < spots.length - 1) texts.push(`${texts.pop()},`);
    return { ...wrap(texts.map((s, i) => ({ ...piece(s.trimEnd()), gap: i > 0 && texts[i - 1].endsWith(" ") }))), gap: true };
  }));
  return { kids, lines, wide };
}
const daysLabel = (days) => days.map((d) => DAY_KO[d]).join("·");

/** 분반 표기는 어디서나 061(나민애). 교수가 없으면 061(교수 미정). 번호와 교수를 따로 칠할 때는 sectionParts(이어 붙이면 같다). */
function instructorOf(s) {
  return String(s.instructor || "").trim() || "교수 미정";
}
function sectionParts(s) {
  return [String(s.no), `(${instructorOf(s)})`];
}
function sectionLabel(s) {
  return sectionParts(s).join("");
}

/** 시간표 칸처럼 좁은 곳에 쓰는 과목명: 끝의 부제 괄호를 뺀다. '글로벌 공학기술 교류 특강 2 (국제 물류)' → '… 특강 2' */
function shortName(name) {
  const s = String(name || "").replace(/\s*\([^()]*\)\s*$/, "");
  return s || name;
}

function clsKey(cls) {
  const g = CLS_GROUPS.find(([n]) => n === cls);
  return g ? g[1] : "etc";
}
const clsColor = (cls) => `var(--cls-${clsKey(cls)})`;
const clsFill = (cls) => `var(--cls-${clsKey(cls)}-bg)`;
/** 결과 화면 칸(.tt-block)의 글자색: 그 교과구분 칸 색의 글자색(디자인 80판. 기본 테마는 text·text2, 크리스마스의 짙은 칸(전필·전선)은 흰 과목명과 옅은 같은 색 강의실) */
const clsInk = (cls) => ({ "--fill-fg": `var(--cls-${clsKey(cls)}-fg)`, "--fill-fg2": `var(--cls-${clsKey(cls)}-fg2)` });

// ---------------------------------------------------------------- 직접 넣은 강의실·시간
// state.overrides[분반 키] = { rooms, meet, base }
//   rooms: {수업 번호: 건물}            편람의 강의실이 미정인 수업에 고른 건물(값 자리의 선택칸)
//   meet:  [[요일, 시작, 끝, 건물, 호]]  직접 넣은 수업 전체: 편람에 시간이 없는 분반에 넣은 시간이거나, 편람에 있는 시간·장소를 바꾼 것(10/5 사용자).
//          호는 편람의 건물을 그대로 둔 수업에 남고, 10/23 부터는 직접 넣을 수도 있다(입력 줄의 호실. 걷는 시간은 건물로 계산한다)
//   base:  meet 를 넣을 때의 편람 값(sigOf). 편람에 시간이 없던 분반이면 ""
// 예전에 저장한 times: [[요일, 시작, 끝, 건물]](시간 미정 분반에 넣은 시간)는 읽을 때 meet(base "")로 옮긴다

/** 수업 목록을 견주는 글(요일·시각·건물·호. 차례는 상관없다) */
const sigOf = (ms) => ms.map((m) => `${m.day},${m.start},${m.end},${m.building || ""},${m.room || ""}`).sort().join(";");
const meetOf = ([day, start, end, building, room]) => ({ day, start, end, building: building || "", room: room || "" });

/** 저장해 둔 직접 입력. 모양이 어긋난 것은 버린다 */
function readOverrides(sem) {
  const raw = store.get(semKey("overrides", sem), {});
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  const ok = (t) => Array.isArray(t) && Number.isInteger(t[0]) && t[0] >= 0 && t[0] < 7 && Number.isFinite(t[1]) && Number.isFinite(t[2]) && t[2] > t[1];
  for (const [key, o] of Object.entries(raw)) {
    if (!o || typeof o !== "object") continue;
    const v = {};
    if (o.rooms && typeof o.rooms === "object" && Object.keys(o.rooms).length) v.rooms = { ...o.rooms };
    const list = Array.isArray(o.meet) ? o.meet : Array.isArray(o.times) ? o.times : null;
    if (list) {
      v.meet = list.filter(ok).map(([d, a, b, bd, room]) => [d, a, b, String(bd || ""), bd ? String(room || "") : ""]);
      v.base = Array.isArray(o.meet) && typeof o.base === "string" ? o.base : "";
      if (!v.meet.length && !v.base) { delete v.meet; delete v.base; } // 넣은 시간이 하나도 없다
    }
    if (v.rooms || v.meet) out[key] = v;
  }
  return out;
}

/**
 * 이 분반에 지금 쓰는 직접 입력(수업 목록). 없으면 null.
 * 편람에 시간이 없을 때 넣어 둔 시간(base "")은 편람에 시간이 생기면 쓰지 않는다(전부터 그랬다: 모르던 것을 채운 값이라 편람을 따른다. 저장해 둔 값은 남는다).
 * 편람에 있던 시간·장소를 바꾼 것은 편람이 달라져도 그대로 쓰고 '편람 바뀜'을 단다(catalogMoved).
 */
function ownMeetings(s) {
  const o = state.overrides[s.key];
  if (!o || !o.meet || (!o.base && s.meetings.length)) return null;
  return o.meet.map((t) => { const m = meetOf(t); m.manual = !!m.building && !m.room; return m; });
}

/** 직접 넣은 강의실·시간을 반영한 수업 목록. */
function effMeetings(s) {
  const own = ownMeetings(s);
  if (own) return own;
  const o = state.overrides[s.key];
  return s.meetings.map((m, i) => (!m.building && o && o.rooms && o.rooms[i] ? { ...m, building: o.rooms[i], room: "", manual: true } : m));
}

/** 편람에 있는 시간·장소를 바꿔 둔 분반인가(편람에 시간이 없는 분반에 넣은 시간은 '바꾼 것'이 아니다). */
const isChanged = (s) => s.meetings.length > 0 && !!ownMeetings(s);
/** 바꿔 둔 뒤에 편람 값이 달라졌나(바꿀 때의 편람 값과 지금 편람 값이 다르다). 과목 시트를 닫으면 본 것으로 친다(courseSheetClosed). */
const catalogMoved = (s) => isChanged(s) && state.overrides[s.key].base !== sigOf(s.meetings);

/** 직접 넣은 수업이 편람 값과 같은가. 내 쪽 호가 비어 있으면 건물까지만 견준다(편람의 호를 그대로 쓴다). 호를 적었으면 호까지 같아야 같다 */
function sameAsCatalog(mine, cat) {
  const loose = (ms) => ms.map((m) => `${m.day},${m.start},${m.end},${m.building || ""}`).sort().join(";");
  return loose(mine) === loose(cat)
    && mine.every((m) => !m.room || cat.some((c) => c.day === m.day && c.start === m.start && c.end === m.end && c.building === m.building && c.room === m.room));
}

/**
 * 분반의 수업을 groups([{days, start, end, building, room}])로 바꿔 둔다. 같은 수업을 두 번 넣었으면 하나로.
 * 편람 값과 같아졌으면(편람에 시간이 없는 분반이면 넣은 시간을 다 뺐으면) 직접 입력이 아니다: 지운다.
 */
function setOwn(s, groups) {
  const prev = state.overrides[s.key];
  const base = ownMeetings(s) ? prev.base || "" : sigOf(s.meetings);
  const seen = new Set(), meet = [];
  for (const g of groups) {
    for (const day of g.days) {
      const t = [day, g.start, g.end, g.building || "", g.building ? g.room || "" : ""];
      if (seen.has(t.join(","))) continue;
      seen.add(t.join(","));
      meet.push(t);
    }
  }
  meet.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  if (sameAsCatalog(meet.map(meetOf), s.meetings)) delete state.overrides[s.key];
  else state.overrides[s.key] = { meet, base };
}

/**
 * 편람을 새로 받은 뒤: 바꿔 둔 값이 새 편람 값과 같아졌으면 직접 입력을 조용히 지운다(알리지 않는다).
 * 다르면 그대로 두고 과목 행과 분반에 '편람 바뀜'을 단다(catalogMoved).
 */
function pruneOverrides() {
  let any = false;
  for (const p of state.picks) {
    for (const s of (state.byId.get(p.id) || { sections: [] }).sections) {
      const o = state.overrides[s.key];
      if (!o || !o.meet || !s.meetings.length || !sameAsCatalog(o.meet.map(meetOf), s.meetings)) continue;
      delete o.meet;
      delete o.base;
      if (!o.rooms) delete state.overrides[s.key];
      any = true;
    }
  }
  if (any) saveOverrides();
}

/** 강의실이나 시간이 아직 미정인 분반(직접 넣은 것까지 본다). */
function isUndecided(s) {
  const ms = effMeetings(s);
  return !ms.length || ms.some((m) => !m.building);
}

/** 같은 시각·장소 수업을 한 줄로: [{days, start, end, building, room, indices}] */
function meetingGroups(meetings) {
  const groups = new Map();
  meetings.forEach((m, i) => {
    const k = `${m.start}|${m.end}|${m.building}|${m.room}`;
    if (!groups.has(k)) groups.set(k, { days: [], start: m.start, end: m.end, building: m.building, room: m.room, indices: [] });
    const g = groups.get(k);
    g.days.push(m.day);
    g.indices.push(i);
  });
  return [...groups.values()].sort((a, b) => a.days[0] - b.days[0] || a.start - b.start);
}

const natKey = (b) => b.split(/(\d+)/).map((x) => (/^\d+$/.test(x) ? x.padStart(5, "0") : x)).join("");
let buildingOpts = null, dormOpts = null;
/** 고를 수 있는 기숙사 동: 이동시간 지점(ids)인 동을 번호순으로, 번호만(사는 사람은 번호로 찾는다). [[동, '919A동']]
 *  919동은 919A~D 네 동이 따로다(10/3 자료). 옛 자료(dorms 없음)면 빈 목록이라 예전처럼 기숙사 = 919 하나이고 선택칸이 없다. */
function dormOptions() {
  if (!dormOpts) {
    const ids = new Set(state.campus.ids);
    dormOpts = (state.campus.dorms || []).filter(([b]) => ids.has(b))
      .sort(([a], [b]) => natKey(a).localeCompare(natKey(b)))
      .map(([b]) => [b, buildingLabel(b)]);
  }
  return dormOpts;
}
/** 고를 수 있는 건물: 이동시간 자료(경로·경사)가 있는 강의 건물. 출발 후보(기숙사·정문)와 기숙사 동은 뺀다(기숙사는 '기숙사'에서 고른다). [[건물, '301동 제1공학관']] */
function buildingOptions() {
  if (!buildingOpts) {
    const skip = new Set((state.campus.homes || []).map(([id]) => id).concat("GATE"));
    buildingOpts = state.campus.ids
      .filter((b) => !skip.has(b) && !isDorm(b))
      .sort((a, b) => natKey(a).localeCompare(natKey(b)))
      .map((b) => { const name = (state.campus.buildings[b] || [""])[0]; return [b, `${b}동${name ? " " + name : ""}`]; });
  }
  return buildingOpts;
}

/** 선택칸의 이름: 숨긴 글을 앞에 두고 그것을 가리킨다. aria-label 로 이름을 주면 톡백이 시트를 열며 읽을 때 고른 값 말고 보기를 모두 읽고(시각의 09, 06, 07, 08…. QA 12/24), 어느 화면에서나
 *  칸을 읽은 뒤 '선택됨. 성적. 17개 중 1번째'에서 한 번 더 멈춘다(QA 12/25). 안 보이는 label 로 주면 하나씩 넘길 때 이름표와 칸에서 두 번 멈춘다 */
const srName = (text, el) => { el.setAttribute("aria-labelledby", `${el.id}-l`); return [h("span", { hidden: true, id: `${el.id}-l` }, text), el]; };
/** 목록의 한 줄을 읽는 글(디자인 245판): 줄마다 하나이고 보이는 글은 aria-hidden 으로 숨긴다. 그대로 두면 톡백이 이름, 작은 글, 값에서 따로 멈추고 굵은 글자에서도 갈린다(QA 12/25).
 *  보이는 글을 보이는 차례대로 쉼표로 잇고, 버튼의 말('담기', '추가', '바꾸기')만 맨 끝에 둔다(srLine. 라이팅 12/25). 버튼 하나인 줄은 버튼 이름(aria-label)이, 체크 칸이 있는 줄은 그 칸의 이름(srName. label 로 주면 칸에서 읽은 글을 옆에서 또 읽는다)이
 *  읽는 글이고, 누르지 않는 줄과 선택칸이나 펼침 버튼이 따로 있는 줄은 글 자리를 덮는 글 하나(srRow)를 둔다. srRow 는 문단이어야 한다: span 그대로면 톡백이 그 자리를 줄이 아니라
 *  글자 크기로 잡아서, 다른 버튼이 있는 줄에서는 둘째 줄이나 글 오른쪽을 짚어도 조용하다(QA 12/25) */
const srLine = (...x) => x.flat().filter(Boolean).join(", ").replace(/ · /g, ", ");
const srRow = (...x) => h("span", { class: "sr-row", role: "paragraph" }, srLine(...x));
/** 틀린 칸을 오류 줄(id)에 잇고, id 가 없으면 푼다. 글자를 치는 칸은 aria-errormessage 로도 잇는다: 톡백은 글이 들어 있는 칸의 설명을 읽지 않는다. 선택칸은 설명을 읽어서, 둘 다 이으면 까닭을 두 번
 *  읽는다(QA 12/25). aria-errormessage 는 aria-invalid 일 때만 쓰인다 */
const tieError = (el, id) => { for (const [k, v] of [["aria-invalid", "true"], ["aria-describedby", id], ["aria-errormessage", el.matches("select") ? null : id]]) if (id && v) el.setAttribute(k, v); else el.removeAttribute(k); };
/** 빗금으로 적은 수는 말로 읽는다(디자인 246판. '2/4'는 분수나 날짜로 들린다): 보이는 글과 그것을 덮는 읽는 글 */
const srSlash = (shown, read) => [h("span", { "aria-hidden": "true" }, shown), srRow(read)];
/** 칸의 글자 수 '83/500'('500자 중 83자'). maxlength 와 같은 UTF-16 단위. 사파리는 maxlength 를 글자 묶음(이모지 하나 = 1)으로 세어 조금 넘게 들어올 수 있어 한도에서 멈춰 보인다 */
const charCount = (text, max) => { const n = Math.min(text.length, max); return srSlash(`${n}/${max}`, `${max}자 중 ${n}자`); };
function buildingSelect(value, attrs) {
  const opts = buildingOptions();
  // 전에 넣어 둔 건물이 목록에서 빠졌어도(기숙사 동) 고른 값은 그대로 보인다
  const kept = value && !opts.some(([b]) => b === value) ? [[value, buildingLabel(value)]] : [];
  const el = h("select", attrs, h("option", { value: "" }, "미정"), kept.concat(opts).map(([b, text]) => h("option", { value: b }, text)));
  el.value = value || "";
  return el;
}

// ---------------------------------------------------------------- 불러오기

async function getJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  return r.json();
}

// 학기 목록(semesters.json)을 받았다: 공유받은 시간표 링크가 기다린다(못 받으면 다시 시도해 받을 때까지)
let semKnown = null;
const semReady = new Promise((res) => { semKnown = res; });

async function startApp() {
  hideBanner();
  state.loading = true;
  renderLoadState();
  try {
    const [campus, index, cal] = await Promise.all([getJson("data/campus.json"), semIndex().catch(() => null), calendarData().catch(() => null)]);
    state.campus = campus;
    if (cal) calNow = cal;
    buildingOpts = dormOpts = null;
    setSemesters(index && index.list && index.list.length ? index : { list: [[(index && index.current) || (campus.meta || {}).semester || "", "courses.json"]] });
    semKnown(); // 받은 시간표 링크가 그 학기 편람을 받을 수 있다(coursesFor)
    // 졸업 요건 기본 자료·고른 과정 파일은 조금 뒤 미리 받아 둔다(탭을 열 때 바로 그리게, 사용자 11/17 '졸업 요건 로딩이 너무 오래걸림'). 학과·학번을 넣은 기기만
    setTimeout(() => { const v = deptOn() ? deptSaved() : null; if (v) gradWarm(v); }, 2000);
    migrateStore(state.current);
    // 출발·도착: 지난번 값, 처음에는 자료의 첫 출발 후보(정문. 차례와 처음 값을 여기에 따로 적지 않는다. 세그먼트는 정문을 뺀 차례라 처음에는 다른 건물의 정문)
    const homes = (campus.homes || []).map(([b]) => b);
    const known = (b) => homes.includes(b) || campus.ids.includes(b);
    const saved = store.get("home", ""), savedDorm = store.get("homeDorm", "");
    // 저장된 값이 지금 자료에 없는 기숙사 동이면(919 → 919A~D, 10/3 update44) 기숙사를 고른 채 처음 동(homes 의 기숙사 동, 919A)으로 옮긴다.
    // 정문으로 떨어뜨리면 그 사람의 걷는 시간이 다 달라진다. 묻지도 않는다(10/3 디자인: 선택칸에 동이 보여 한 번에 바꾼다).
    // 없는 기숙사 동 = 기숙사 동 목록(dorms)에는 남아 있거나(919) 기숙사 동으로 골라 두었던 값인데 이동시간 지점(ids)이 아닌 것
    const dormHome = homes.find(isDorm) || "";
    const lostDorm = (b) => !!b && !!dormHome && !known(b) && (isDorm(b) || b === savedDorm);
    state.homeOther = store.get("homeOther", "");
    state.homeDorm = lostDorm(savedDorm) ? dormHome : savedDorm;
    state.home = known(saved) ? saved : lostDorm(saved) ? dormHome : homes[0] || campus.ids[0];
    if (lostDorm(saved)) store.set("home", state.home);
    if (lostDorm(savedDorm)) store.set("homeDorm", state.homeDorm);
    // 이동시간은 늘 경사 반영(11/16 사용자: 조건의 '경사 반영·평지'를 빼고 평지는 내부 시험으로만). 평지는 웹 개발자 메뉴에서 이 탭만(devFlat).
    // 예전에 고른 평지(ttw.mode)는 지운다
    state.mode = campus.slope && !devFlat ? "slope" : "flat";
    store.del("mode");
    renderSettings();
    const sem = navSem && semListed(navSem) ? navSem : semAtLaunch(semListed, state.current); // 위젯, 폰 알림, 바로가기 주소로 켰으면 그 학기부터(다른 학기를 받았다가 바꾸지 않게)
    if (index) bookNews(sem);
    if (!(await loadSemester(sem))) return;
  } catch {
    state.loading = false;
    renderLoadState();
    showBanner("과목 정보를 불러오지 못했어요", startApp);
    return;
  }
  const y = store.get("scroll", 0);
  if (y > 0 && screen === "input") requestAnimationFrame(() => window.scrollTo(0, y));
  loadRoutes();
}

// 작년 편람으로 짜기(11/17 사용자: 졸업 요건 '다음 학기'의 '수강편람이 없어요' 밑에 '작년 기준으로 미리짜보기 뭐 이런 옵션'):
// 다음 학기 편람이 아직 없을 때 그 학기 시간표를 작년 같은 학기 편람으로 짠다. 기기에 {학기: 작년 학기}(ttw.preview)를 두고 학기 목록 맨 앞에
// [학기, 작년 편람 파일, 작년 학기]로 넣는다(셋째 칸이 있으면 미리 보기). 짠 시간표는 그 학기 열쇠(timetables@학기)라 새 편람이 올라오면
// 진짜 학기 목록에 있는 그 학기로 그대로 보이고(분반·시간은 새 편람과 견줘 '편람 바뀜'·'없는 과목'), 그때 기록은 지운다.
// 버튼은 동선 탐색 결과 화면으로 간다(previewExplore. 같은 날 사용자 '시간표로 넘어가면 … 같은 창에서 서로 다른 역할 … 헷갈림. 걍 동선 탐색의 결과화면으로')
const PREVIEW = "preview";
const lastYearTerm = (sem) => { const [y, k] = String(sem).split("-"); return `${Number(y) - 1}-${k}`; };
/** 미리 보는 학기면 그 편람의 학기(작년 같은 학기), 아니면 null */
const previewBase = (sem) => { const e = state.semesters.find(([x]) => x === sem); return (e && e[2]) || null; };
function addPreviews() {
  const want = { ...(store.get(PREVIEW, {}) || {}) };
  let changed = false;
  for (const [sem, base] of Object.entries(want)) {
    const real = state.semesters.some(([x, , b]) => x === sem && !b), from = state.semesters.find(([x, , b]) => x === base && !b);
    if (!SEM_ID.test(sem) || real || !from) { // 새 편람이 나왔거나(그대로 쓴다) 작년 편람이 목록에서 빠졌다
      if (real || !SEM_ID.test(sem)) { delete want[sem]; changed = true; }
      continue;
    }
    if (!previewBase(sem)) state.semesters = [[sem, from[1], base], ...state.semesters];
  }
  if (changed) store.set(PREVIEW, want);
}
/** 다음 학기를 작년 편람으로 미리 짜기 시작한다. 작년 같은 학기 편람이 없으면 false */
function startPreview(sem) {
  const base = lastYearTerm(sem);
  if (!state.semesters.some(([x, , b]) => x === base && !b)) return false;
  store.set(PREVIEW, { ...(store.get(PREVIEW, {}) || {}), [sem]: base });
  addPreviews();
  return true;
}
/** 작년 편람으로 짜기: 그 학기를 작년 같은 학기 편람으로 열고(startPreview), 남은 요건 과목(previewPicks)을 동선 탐색에 담아
 *  입력 화면을 연다(동선 확인하기 routeTt 와 같은 길. 11/30 사용자 '출발 도착 지점도 골라야 하니까'로 시간표 만들기는 사용자가 누른다. 그 전에는 결과 화면까지 돌렸다).
 *  입력 화면에 '남은 요건 과목 N개를 담았어요', 전에 담아 둔 과목이 달랐으면 '남은 요건 과목 N개로 바꿨어요' + 되돌리기. 담을 과목이 없으면 탐색 입력 화면에서
 *  그 학기를 연 채로 알린다(직접 찾아 담는다) */
let previewing = false;
function previewExplore(sem) {
  if (previewing || busy) return;
  if (!startPreview(sem)) { renderGrad(); return; }
  renderTerm();
  dropExplore(); // 쌓인 결과·지도 화면은 거두고 입력 화면 맨 위로(과목을 바꿔 넣고 시간표 만들기는 사용자가 누른다)
  scrollOf["explore:input"] = 0;
  switchTab("explore", async () => {
    if (previewing) return;
    previewing = true;
    try {
      keepSem(sem);
      if (state.semester !== sem || !(state.loaded || state.loading)) await switchSemester(sem);
      if (state.semester !== sem || !state.loaded) return; // 못 불러왔으면 배너(다시 시도), 그사이 다른 학기를 골랐으면 그대로
      // 담을 과목은 로드맵 첫 장 과목(자리는 빼고, 181판). 로드맵을 아직 못 짰으면 전처럼 남은 요건 과목(R.planTerm)
      const first = rmPreviewPicks(sem);
      const req = !first && deptOn() && deptSaved() ? await reqCompute(reqSig()).catch(() => null) : null;
      if (state.semester !== sem || busy) return;
      const picks = first || (req ? previewPicks(req) : []);
      if (!picks.length) { showSnackbar("담을 남은 요건 과목이 이 편람에 없어요"); return; }
      const sig = (ps) => ps.map((p) => p.id).sort().join("|");
      const before = state.picks.map((p) => ({ ...p, excluded: new Set(p.excluded) }));
      const same = before.length > 0 && sig(before) === sig(picks); // 이미 그 과목들이면 끈 분반까지 그대로
      const replaced = before.length > 0 && !same;
      if (!same) { state.picks = picks; changed(); renderPicked(); }
      const undo = () => { state.picks = before; changed(); renderPicked(); if (screen === "result") back(); };
      if (replaced) showSnackbar(`남은 요건 과목 ${picks.length}개로 바꿨어요`, "되돌리기", undo);
      else if (!same) showSnackbar(`남은 요건 과목 ${picks.length}개를 담았어요`);
    } finally {
      previewing = false;
    }
  });
}
/** 작년 편람으로 짜기에 담을 로드맵 첫 장 과목(디자인 181판 '작년 편람으로 짜기도 로드맵 첫 장의 과목(자리는 빼고)'): 미리 보는 편람(작년 같은 학기)에 있는 과목만,
 *  로드맵 차례. 그 학기 로드맵을 아직 안 짰으면 null */
function rmPreviewPicks(sem) {
  if (!rmFirst || rmFirst.term !== sem) return null;
  const byKey = new Map(state.courses.filter((c) => c.program === "학사" && c.sections.length).map((c) => [rmFirst.same(c.id), c]));
  return [...rmFirst.keys.entries()].sort((a, b) => a[1] - b[1]).map(([k]) => byKey.get(k)).filter(Boolean)
    .map((c) => ({ id: c.id, excluded: new Set(), ...snapshot(c) }));
}
/** 미리 짜기에 담을 과목(백엔드 R.planTerm): 남은 요건 과목을 요건 순으로 줄마다 남은 만큼, 학기 학점 상한(성적 기준대로의 기본. 고르는 칸은 11/17 사용자
 *  '학점 상한은 그냥 빼버려'로 없앴다) 안에서, 추가 설정(공강 요일·점심시간)을 지키는 시간표가 하나라도 나오게. 상한 밖 과목(term_limit.exempt_codes)은 학점을 세지 않는다 */
function previewPicks(req) {
  const rules = activeRules();
  const cap = R.limitLine({ common: req.common, who: req.who, term: req.sem, chosen: null }).value;
  const fits = (cs) => countFeasible(cs, { limit: 1, budgetMs: 80, rules }).count > 0;
  return R.planTerm(req.sugg, req.evald, { cap, exempt: (req.common.term_limit && req.common.term_limit.exempt_codes) || [], fits })
    .map((c) => ({ id: c.id, excluded: new Set(), ...snapshot(c) }));
}

/** 학기 선택 전에 저장한 담은 과목·직접 입력을 지금 학기 몫으로 옮긴다. */
function migrateStore(cur) {
  for (const k of ["picks", "overrides"]) {
    const old = store.get(k, null);
    if (old !== null && store.get(`${k}@${cur}`, null) === null) store.set(`${k}@${cur}`, old);
    if (old !== null) store.del(k);
  }
}

function readPicks(sem) {
  const raw = store.get(semKey("picks", sem), []);
  return (Array.isArray(raw) ? raw : []).filter((p) => p && p.id).map((p) => ({
    id: p.id, excluded: new Set(p.excluded || []), name: p.name || "", cls: p.cls || "", credit: p.credit ?? null, dept: p.dept || "",
  }));
}
const snapshot = (c) => ({ name: c.name, cls: c.cls, credit: c.credit, dept: c.dept });

function savePicks() {
  store.set(semKey("picks"), state.picks.map((p) => ({ id: p.id, excluded: [...p.excluded], name: p.name, cls: p.cls, credit: p.credit, dept: p.dept })));
  keptSeen("picks");
}
function saveOverrides() {
  store.set(semKey("overrides"), state.overrides);
  keptSeen("overrides");
}
// 담은 과목, 직접 입력, 추가 설정도 시간표 목록처럼 이 화면이 들고 있다가 통째로 적는다. 다른 탭에서 바뀌었으면 다시 읽어야 다음에 적을 때 그것을 지우지 않는다(아래 keptElsewhere)
const KEPT = ["picks", "overrides", "rules"], keptRaw = {}; // keptRaw: 이 화면이 마지막으로 읽거나 적은 글 그대로
const keptStored = (k) => { try { return localStorage.getItem(`ttw.${semKey(k)}`); } catch { return keptRaw[k]; } };
const keptSeen = (k) => { keptRaw[k] = keptStored(k); };
const keptMoved = () => KEPT.some((k) => keptStored(k) !== keptRaw[k]);
function readKept() {
  state.picks = readPicks(state.semester);
  state.overrides = readOverrides(state.semester);
  state.rules = readRules(state.semester);
  KEPT.forEach(keptSeen);
}
/** 다른 탭에서 바꾼 담은 과목, 직접 입력, 추가 설정을 다시 읽어 그린다. 보고 있는 결과는 그대로 둔다(만들 때 담겨 있던 과목의 것이다) */
function keptElsewhere() {
  if (!state.semester || !keptMoved()) return;
  readKept();
  if (tab !== "explore" || screen === "input") { cancelCompute(); dropExplore(); }
  clearErrors();
  checkOverlap();
  syncRules();
  renderPicked();
  const cs = $("course-sheet");
  if (cs.open && sheetPick()) refillCourseSecs(); else if (cs.open) closeSheet(cs); // 다른 탭에서 뺀 과목의 시트는 닫는다
  if ($("rules-sheet").open) renderRulesSheet();
}

/** 학기 편람을 불러와 검색·담은 과목을 그 학기로 바꾼다. 그사이 다른 학기를 고르면 늦게 온 쪽은 버린다. */
let loadSeq = 0;
async function loadSemester(sem) {
  const seq = ++loadSeq;
  const entry = state.semesters.find(([x]) => x === sem) || state.semesters[0];
  sem = entry[0];
  state.semester = sem;
  store.set(T.STORE_KEYS.open, sem);
  bookSeen(sem);
  readMine(sem);
  state.loaded = false;
  state.loading = true;
  state.courses = [];
  state.byId = new Map();
  state.semesterMeta = {};
  readKept();
  dropExplore();
  clearErrors();
  state.errors.noSections = new Set();
  syncRules();
  renderTerm();
  renderLoadState();
  renderResults();
  renderPicked();
  mineChanged();
  if (addActive()) renderAdd(); // 넓은 화면 과목 추가에서 시간표 목록 시트로 학기를 바꿨다(그 학기 편람을 받는 동안 '불러오는 중')
  let cj;
  try {
    cj = await bookJson(sem);
  } finally {
    if (seq === loadSeq) state.loading = false;
  }
  if (seq !== loadSeq) return false;
  useBook(cj);
  if (addActive()) renderAdd(); // 편람이 들어왔다(폰의 과목 추가 시트를 연 채로 기다렸을 수도 있다)
  return true;
}
/** 받은 편람을 보는 학기의 것으로 쓴다: 학기를 열 때(loadSemester)와 켜 둔 채 편람이 바뀌었을 때(renewBook). 과목 추가는 부르는 쪽이 그린다 */
function useBook(cj) {
  state.semesterMeta = cj.meta || {};
  state.courses = parseCourses(cj);
  indexCourses();
  state.loaded = true;
  for (const p of state.picks) { const c = state.byId.get(p.id); if (c) Object.assign(p, snapshot(c)); }
  savePicks();
  pruneOverrides();
  clearErrors();
  checkOverlap(); // 지난번에 담아 둔 과목끼리 겹치거나 추가 설정에 맞는 조합이 없으면 열자마자 보인다
  syncRules();
  renderTerm();
  renderLoadState();
  renderResults();
  renderPicked();
  mineChanged(); // 편람과 견줘 다시 그린다(편람 바뀜, 없는 과목)
  if ($("item-sheet").open) refreshItemSheet(); // 편람보다 먼저 연 항목 시트(위젯에서 수업을 눌렀다, 백엔드 update77 의 itemNav): 학과·다른 분반을 채운다
  fitSig = ""; // 과목 추가의 빈 자리(rowFits)는 새 편람으로 다시 잰다. 같은 분반이라도 시간과 강의실이 다르다
}

async function switchSemester(sem) {
  if (!state.semesters.some(([x]) => x === sem)) { renderTerm(); return; }
  if (sem === state.semester && (state.loaded || state.loading)) return;
  cancelCompute();
  hideBanner();
  try {
    await loadSemester(sem);
  } catch {
    if (state.semester !== sem) return; // 그사이 다른 학기를 골랐다
    renderLoadState();
    showBanner("이 학기 정보를 불러오지 못했어요", () => switchSemester(sem));
  }
}

// ---------------------------------------------------------------- 학기 목록과 편람 받기, 켜 둔 채 돌아왔을 때 다시 받기

// 앱이 뒤에 살아 있거나 웹 탭을 켜 둔 채 며칠 뒤에 돌아오면 켤 때 받은 것 그대로라 새 편람도 바뀐 강의실도 알 수 없었다(QA 12/26). 이제 돌아올 때 학기 목록(2KB)을 받아 보고
// 편람이 바뀐 학기만 새로 받는다. 보던 학기와 화면은 그대로다(디자인 259판)
const BOOK_GAP = 10 * 60e3; // 목록을 받아 본 지 이만큼 지났으면 다시 본다(GitHub Pages 는 같은 파일을 10분까지 그대로 준다)
let bookAt = 0; // 목록을 서버에서 받은 때. 저장해 둔 것으로 때웠으면 0이라 다음에 바로 다시 본다
let bookUp = {}; // 목록에 적힌 편람의 때 { 학기: updated }(가장 새 두 학기만 있다). 받아 둔 편람의 것보다 늦으면 그 편람이 바뀌었다
let bookJob = null; // 다시 받는 중(freshBooks)
async function semIndex() {
  const at = Date.now(), r = await fetch("data/semesters.json");
  if (!r.ok) throw new Error(`data/semesters.json ${r.status}`);
  const index = await r.json(), from = r.headers.get("X-TTW-Source"); // 앱 연결(native.js)만 적는다. 웹의 서비스 워커는 걸린 시간으로 안다(둘 다 3초가 지나면 저장해 둔 것을 준다)
  if (navigator.onLine !== false && (from ? from === "network" : Date.now() - at < 2900)) {
    bookAt = Date.now();
    clearTimeout(bookTimer);
  } else bookAgain();
  return index;
}
let bookTimer = 0, bookTries = 0; // 조금 뒤에 다시 보기를 기다리는 중 / 돌아온 뒤에 다시 본 횟수
/** 저장해 둔 옛것이 왔다. 3초가 지나 늦게 온 새것은 저장만 되므로(native.js, sw.js), 5초 뒤에 다시 보면 그것이 온다(QA 12/26). 목록과 편람이 둘 다 늦을 수 있어 두 번까지다:
 *  GitHub Pages 의 캐시가 옛것이면 몇 번을 봐도 같다. 그사이 앱을 떠났으면 돌아올 때 바로 본다 */
function bookAgain() {
  bookAt = 0;
  clearTimeout(bookTimer);
  if (bookTries < 2 && navigator.onLine !== false) bookTimer = setTimeout(() => { if (!document.hidden) { bookTries++; freshBooks(0); } }, 5e3);
}
function setSemesters({ list, updated }) {
  state.semesters = list;
  state.current = newestSem(R.isRegularTerm) || list[0][0];
  bookUp = updated || {};
  addPreviews(); // 작년 편람으로 미리 짜는 학기(위의 PREVIEW)
}
/** 받아 둔 편람(meta)이 옛것인가: 목록에 적힌 때가 더 늦다, 또는 작년 편람으로 미리 짜던 학기의 편람이 나왔다 */
function bookMoved(sem, meta = {}) {
  const e = state.semesters.find(([x]) => x === sem), base = e && (e[2] || sem);
  return !!e && ((!!meta.semester && meta.semester !== base) || (!!meta.updated && (bookUp[base] || "") > meta.updated));
}
const bookP = new Map(); // 받는 중인 편람(같은 것을 두 번 받지 않게)
/** 그 학기의 편람. 한 번 받은 것은 state.cache 에 두고 모든 탭이 같이 쓴다 */
function bookJson(sem) {
  if (!bookP.has(sem)) bookP.set(sem, loadBook(sem).finally(() => bookP.delete(sem)));
  return bookP.get(sem);
}
/** 새 편람이 나오면 courses.json 은 새 학기의 것이 되고 앞 학기는 semesters/ 로 옮겨 가서, 켤 때 받은 목록대로 받으면 다른 학기의 과목이 온다: 학기가 다르면 목록부터 다시 받아
 *  한 번 더 받고, 그래도 다르면 못 받은 것으로 친다 */
async function loadBook(sem) {
  for (let again = false; ; again = true) {
    const had = state.cache.get(sem), e = state.semesters.find(([x]) => x === sem);
    if (had) return had;
    const cj = e ? await getJson(`data/${e[1]}`) : null, is = cj && cj.meta && cj.meta.semester;
    if (cj && (!sem || !is || is === (e[2] || sem))) {
      state.cache.set(sem, cj);
      if (bookMoved(sem, cj.meta)) bookAgain(); // 목록보다 옛것이 왔다(늦어서 저장해 둔 것, GitHub Pages 의 캐시)
      return cj;
    }
    if (again) throw new Error(`${sem} 편람이 아니다`);
    await freshBooks(0)?.list;
  }
}
/** 목록을 받아 본 지 gap(ms)이 지났으면 다시 받는다 → { list: 보는 학기의 편람이 바뀌었나, done: 그것까지 갈아 끼웠다 }(둘 다 Promise). 볼 때가 아니면 null */
function freshBooks(gap = BOOK_GAP) {
  if (bookJob || !state.semesters.length || Math.abs(Date.now() - bookAt) < gap) return bookJob;
  const list = semIndex().then(useIndex).catch(() => false);
  return (bookJob = { list, done: list.then((moved) => moved && renewBook()).catch(bookAgain).finally(() => { bookJob = null; }) });
}
// 앱을 다시 앞으로, 탭이나 창을 다시 봄, 연결이 돌아옴
for (const [on, type] of [[document, "visibilitychange"], [window, "pageshow"], [window, "focus"], [window, "online"]]) on.addEventListener(type, () => { if (!document.hidden) { bookTries = 0; freshBooks(); } });
/** 켜 둔 앱에 위젯, 폰 알림, 바로가기 주소(navOf)가 왔다: 그 학기를 열기 전에 목록부터 본다(본 지 1분, 목록에 없는 학기면 5초가 지났으면. 켤 때는 방금 받았으니 저장해 둔 옛 목록으로 떴을 때만).
 *  1초까지(지도는 바로 떠야 하니 0.4초까지), 목록에 없는 학기면(방금 나온 편람의 알림) 4초까지 기다리고, 보던 학기의 편람이 바뀌었으면 갈아 끼울 때까지 2초 더. 그보다 늦으면 지금 것으로 먼저
 *  열고, 받는 대로 그 자리에서 바뀐다 */
async function freshFor({ sem, route }) {
  const had = semListed(sem), till = (p, ms) => Promise.race([p, sleep(ms)]);
  if (!sem || (had && state.loading)) return;
  const job = freshBooks(had ? 60e3 : 5e3);
  if (job && await till(job.list, !had ? 4000 : route === null ? 1000 : 400) && sem === state.semester) await till(job.done, 2000);
}
/** 새로 받은 목록을 쓴다 → 보는 학기의 편람이 바뀌었나. 편람이 바뀐 학기는 받아 둔 과목을 버려 다음에 쓸 때 새로 받고, 새 학기는 학기 선택칸에 넣고 켤 때처럼 알린다(bookNews) */
async function useIndex(index) {
  const ids = ((index && index.list) || []).map(([id]) => id), was = bookSems(), added = ids.some((id) => !was.includes(id));
  if (!ids.length || was.some((id) => !ids.includes(id))) return false; // 있던 학기가 없다: 옛 목록이 왔다(GitHub Pages 의 캐시)
  if (added) { // 새 학기의 기간도
    calP = null;
    calNow = (await Promise.race([calendarData().catch(() => null), sleep(1500)])) || calNow;
  }
  setSemesters(index);
  const moved = state.loaded && bookMoved(state.semester, state.semesterMeta), old = [...state.cache].filter(([sem, cj]) => bookMoved(sem, cj.meta)).map(([sem]) => sem);
  if (!added && !moved && !old.length) return false;
  for (const sem of old) for (const kept of [state.cache, gradCourses, rmBookP, frBooks]) kept.delete(sem);
  rmRenew(old);
  limP = null;
  loadLimits(); // 수강 제한도 편람을 따라 바뀐다
  inPlace(renderTerm); // 열린 시간표 목록 시트도 같이 그린다
  if (added) bookNews(state.semester);
  return moved;
}
let feedKeep = null; // 보던 목록을 새 편람으로 다시 그리는 중(inPlace)이면 Map: 이어 붙인 행 수를 지키고(feedList), 결과 수를 다시 읽지 않고, 있던 요소를 고쳐 쓴다(setKids). 담긴 것은 drawIn 의 뒷일
/** 보는 학기의 편람이 바뀌었다: 새로 받아 그 자리에서 갈아 끼운다. 학기, 시간표, 화면, 스크롤, 초점, 치던 글은 그대로다. 시간표를 만드는 중이면 끝난 뒤에 */
async function renewBook() {
  const sem = state.semester, seq = loadSeq, here = () => seq === loadSeq && state.loaded, cj = await bookJson(sem);
  if (bookMoved(sem, cj.meta)) return; // 옛것이 왔다: 조금 뒤에, 아니면 다음에 돌아올 때 다시(bookAgain)
  while (busy && here()) await sleep(100);
  if (!here()) return; // 그사이 학기를 바꿨다
  const picked = () => JSON.stringify(state.picks.map((p) => state.byId.get(p.id))), was = picked();
  inPlace(() => {
    useBook(cj);
    if ($("course-sheet").open) renderCourseSheet();
  });
  if (addActive()) { // 남은 요건 과목은 새 편람으로 다시 고를 때까지 앞의 목록을 둔다(비었다 다시 차면 보던 자리를 잃는다)
    const sig = reqSig(), data = reqMemo.data && !addQ.value.trim() ? await reqCompute(sig).catch(() => null) : null;
    if (!here()) return;
    if (data) reqMemo = { sig, data: data.sugg.length ? data : null };
    if (addActive()) inPlace(() => { renderAdd(); setAddPreview(null, { hover: true }); });
  }
  if (!state.result || picked() === was) return;
  if (tab === "explore" && screen !== "input") redoResult(); else dropExplore(); // 담은 과목이 바뀌었다
}
/** 다시 그리는 것(fn)을 보던 자리에서: 목록은 보이던 만큼 그리고, 있던 요소를 고쳐 쓰고(setKids), 스크롤을 두고(그리는 사이에 쪽이 짧아지면 브라우저가 위로 당긴다), 초점은 그 요소나 같은 차례의 같은 요소에 둔다 */
function inPlace(fn) {
  const a = document.activeElement, box = a && a.closest("dialog, .view"), all = () => [...box.querySelectorAll(a.localName)], at = box ? all().indexOf(a) : -1, y = window.scrollY;
  const jobs = (feedKeep = new Map());
  try { fn(); } finally {
    feedKeep = null;
    for (const done of jobs.values()) done();
  }
  if (window.scrollY < y) window.scrollTo(0, y);
  if (at >= 0 && document.activeElement === document.body) focusTo(a.isConnected ? a : all()[at]);
}
/** el 의 속을 kids 로 바꾼다. 보던 자리에서 다시 그릴 때(inPlace)는 있던 요소를 떼지 않고 달라진 글과 속성만 고친다: 톡백은 짚고 있던 줄이 없어지면 듣던 자리를 잃는데(QA 12/26),
 *  어디를 짚고 있는지는 여기서 알 수 없어 나중에 돌려주지도 못한다 */
function setKids(el, kids) {
  if (feedKeep) mergeKids(el, kids); else el.replaceChildren(...kids);
}
/** setKids 와 같되, 넣은 뒤에 크기를 재며 이어 그리는 칸(시간표 격자)에: 다 그릴 때까지 새것을 앞에 두고 있던 것은 자리를 차지하지 않게 감춰 두었다가 inPlace 끝에서 맞춘다 */
function drawIn(box, kids) {
  feedKeep?.get(box)?.();
  if (!feedKeep) { box.replaceChildren(...kids); return; }
  const kinds = new Set(kids.map(kindOf));
  for (const x of [...box.children]) if (kinds.has(kindOf(x))) x.style.cssText += "; position: absolute; visibility: hidden"; else x.remove();
  box.prepend(...kids);
  feedKeep.set(box, () => { for (const x of kids) x.remove(); mergeKids(box, kids); });
}
/** el 의 자식을 kids 와 같게. 고쳐 쓰는 것은 같은 과목이나 분반의 것, 없으면 같은 꼴의 다음 것이다(kindOf). 떼었다 붙이면 그것도 없어진 것이라 차례가 바뀐 것만 옮긴다 */
function mergeKids(el, kids) {
  const old = [...el.childNodes].map((o) => [kindOf(o), o]);
  const next = kids.map((k) => {
    const n = k.nodeType ? k : document.createTextNode(k), kind = kindOf(n), same = old.findIndex(([x, o]) => x === kind && o.isEqualNode(n));
    const i = same < 0 ? old.findIndex(([x]) => x === kind) : same;
    if (i < 0) return n;
    const [[, o]] = old.splice(i, 1);
    mergeInto(o, n);
    return o;
  });
  for (const [, o] of old) o.remove();
  next.forEach((n, i) => {
    const at = el.childNodes[i];
    if (at === n) return;
    if (at && at.nextSibling === n) el.insertBefore(at, next.slice(next.indexOf(at) + 1).find((x) => x.parentNode === el) || null); // 하나가 뒤로 갔다: 다른 것은 두고 그것만 옮긴다
    else el.insertBefore(n, at || null);
  });
}
/** 고쳐 쓸 짝을 찾는 말: 요소의 이름과 첫 클래스, 과목이나 분반(행은 그 안의 버튼에 적힌 것도) */
function kindOf(n) {
  if (n.nodeType !== 1) return "";
  const keyed = "[data-key], [data-id]", k = n.matches(keyed) ? n : n.localName === "li" ? n.querySelector(keyed) : null;
  return `${n.localName}.${n.classList[0] || ""} ${k ? k.dataset.key || k.dataset.id : ""}`;
}
/** 있던 a 를 새로 만든 b 와 같게(글, 속성, 고른 값) */
function mergeInto(a, b) {
  if (a.nodeType !== 1) { if (a.data !== b.data) a.data = b.data; return; }
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  const { checked, value } = b; // 선택칸의 값은 속을 옮기기 전에 읽는다
  mergeKids(a, [...b.childNodes]);
  if (a.checked !== checked) a.checked = checked;
  if (a.value !== value) a.value = value;
}

// ---------------------------------------------------------------- 켤 때 여는 학기, 새 수강편람 알리기

// 디자인 253판(백엔드 12/25): 252판까지는 새 편람이 올라오면 다음에 켤 때 말없이 그 학기로 넘어갔다. 계절학기 편람은 학기 중에 나와서(2026년 겨울학기는 10월 14일) 그 뒤로는
// 수업을 듣는 사람이 켤 때마다 빈 시간표를 봤다. 이제 보던 학기가 끝날 때까지 그 학기로 열고(semAtLaunch), 새 편람은 스낵바로 한 번 알린다(tellBook)
const BOOKS = "books"; // 기기에 두는 편람 기록 { told: 이 학기의 편람까지 알렸다, last: 편람이 나온 가장 새 학기, terms: 학기 기간, seen: 개강 전에 연 학기들 }. last 와 terms 로 자료를 받기 전에 첫 화면의 학기를 정한다
const newestOf = (ids) => ids.reduce((a, b) => (R.termOrder(b) > R.termOrder(a) ? b : a), "");
/** 편람이 나온 학기(작년 편람으로 미리 짜는 학기는 뺀다) */
const bookSems = () => state.semesters.filter(([id, , base]) => !base && SEM_ID.test(id)).map(([id]) => id);
const newestSem = (only = () => true) => newestOf(bookSems().filter((id) => only(id)));
const regularOf = (sem) => String(sem || "").replace("W", "2").replace("S", "1"); // 이 학기의 편람이 가장 새것일 때 가장 새 1학기나 2학기
/** 사람이 고른 학기를 적어 둔다: 학기 선택칸, 시간표 목록, 새 시간표, 로드맵의 시간표 짜기처럼 그 학기로 가는 버튼. top: 고를 때 가장 새 1학기나 2학기, past: 고를 때 이미 끝난 학기였다.
 *  위젯, 폰 알림, 링크로 연 학기와 시간표를 지워서 옮긴 학기는 적지 않는다 */
function keepSem(sem) {
  if (state.semesters.some(([x]) => x === sem)) store.set("semester", { id: sem, top: state.current, past: semEnded(sem) });
}
function pickSemester(sem) {
  keepSem(sem);
  return switchSemester(sem);
}
/** 적어 둔 학기. 252판까지의 꼴({ id, current: 그때의 지금 학기 })은 한 번 옮겨 적는다. 그 뒤에 나온 편람 때문에 다른 학기로 열렸던 것(마지막에 연 학기가 다르다)은 지운다 */
function semKept() {
  const r = store.get("semester", null);
  if (!r || r.top) return r;
  const top = regularOf(r.current), v = top && r.id === store.get(T.STORE_KEYS.open, "") ? { id: r.id, top, past: R.termOrder(r.id) < R.termOrder(top) } : null;
  if (v) store.set("semester", v); else store.del("semester");
  return v;
}
/** 과목이나 일정이 든 시간표가 있는 학기. 넣었다가 모두 빼면 남는 빈 '시간표 1'은 치지 않는다(258판: 그것만 있는 겨울학기가 켤 때마다 열렸다) */
const semMade = (sem) => T.parseList(store.get(semKey(T.STORE_KEYS.list, sem), []), sem).some((t) => t.items.length > 0);
/** 비어 있지 않은 학기: 시간표가 있거나 동선 탐색에 담은 과목이 있다 */
const semUsed = (sem) => semMade(sem) || readPicks(sem).length > 0;
const semListed = (sem) => state.semesters.some(([x]) => x === sem);
/** 켤 때 여는 학기: ① 고른 학기가 안 끝났으면 그 학기 ② 지금 수업 기간이고 시간표가 있는 계절학기 ③ 편람이 나온 가장 새 1학기나 2학기(top).
 *  이미 끝난 학기를 고른 것은 다음 1학기나 2학기 편람이 나올 때까지 둔다(지난 시간표를 채우는 사람이 켤 때마다 다른 학기로 가지 않게).
 *  빈 계절학기는 골랐던 것이라도 열지 않는다(궁금해서 눌러 본 사람). ③이 비어 있으면 아직 안 끝난 계절학기 가운데 시간표가 있는 것을 연다(258판: 겨울학기 시간표만 있는 사람이
 *  11월이나 보강 기간에 빈 2학기를 보지 않게). listed: 그 학기를 열 수 있나 */
function semAtLaunch(listed, top) {
  const kept = semKept();
  if (kept && listed(kept.id) && (R.isRegularTerm(kept.id) || semUsed(kept.id)) && (!semEnded(kept.id) || (kept.past && kept.top === top))) return kept.id;
  const season = storedSems().filter((id) => !R.isRegularTerm(id) && !semEnded(id) && listed(id) && semMade(id)).sort((a, b) => R.termOrder(a) - R.termOrder(b))[0];
  return season && (season === termNow(calNow) || !semUsed(top)) ? season : top;
}
/** 빈 기기: 어느 학기에도 시간표나 담은 과목이 없고 학기를 고른 적도 없다 */
const semBlank = () => !semKept() && !syncStore.keys().some((k) => k.includes("@") && semUsed(k.split("@")[1]));
/** 빈 기기에서 로그인해 계정의 시간표를 처음 받은 뒤에 열 학기(258판): 켤 때의 차례로 한 번 더 정한다. 받는 동안 학기를 고르거나, 과목을 담거나 넣거나, 과목 추가나 직접 추가(259판)를
 *  열었으면 보던 학기 그대로다. 위젯이나 폰 알림이 연 학기도 그대로 둔다(navSem). 학기 목록을 아직 못 받았으면 켤 때 정한다(startApp) */
function semArrived() {
  const stay = !state.semesters.length || semKept() || state.semester === navSem || addActive() || $("custom-sheet").open || state.picks.length || curTt().items.length;
  return stay ? state.semester : semAtLaunch(semListed, state.current);
}
/** 자료를 받기 전에 첫 화면을 그릴 학기: 주소가 가리킨 학기(navSem), 아니면 지난번에 켰을 때의 편람과 학기 기간으로 같은 셈을 한다(다른 학기가 번쩍 보였다 바뀌지 않게). 그 기록이 없으면
 *  마지막에 연 학기 */
function semFirst() {
  if (navSem) return navSem;
  const { last } = store.get(BOOKS, null) || {};
  if (!last) return String(store.get(T.STORE_KEYS.open, "") || store.get("semester", null)?.id || "");
  const preview = store.get(PREVIEW, null) || {};
  return semAtLaunch((id) => R.termOrder(id) <= R.termOrder(last) || id in preview, regularOf(last));
}
/** 아직 개강하지 않은 학기인가. 학기 기간 자료에 없으면 날짜로 셈한다 */
function semAhead(sem) {
  const info = calNow && calNow.terms && calNow.terms[sem];
  return info && info.start ? kstToday() < info.start : R.termOrder(sem) > R.termOrder(termNow(calNow));
}
let bookTell = null; // 알릴 새 편람 { id: 학기, at: 켤 때 연 학기, moved: 편람이 나와서 그 학기로 옮겨 열었다 }
/** 알릴 편람을 찾는다(켤 때, 켜 둔 채 목록이 바뀌었을 때). sem: 지금 여는 학기나 보는 학기. 지난번에 알린 뒤로(told) 나온 편람 가운데 개강 전인 학기이고 여럿이면 가장 새 1학기나 2학기.
 *  그런 것이 없어도 이 기기에서 연 적이 없는(seen) 개강 전 학기로 처음 열리면 옮긴 것을 알린다(259판: 편람은 1월에 알았어도 겨울학기가 끝난 날부터 빈 1학기가 말없이 열렸다).
 *  기록이 없으면(처음 켰거나 이 기록을 두는 판을 처음 켰다) 알리지 않는다 */
function bookNews(sem) {
  const b = store.get(BOOKS, null) || {}, { told = "", seen = [] } = b, last = newestSem();
  const fresh = told ? bookSems().filter((id) => R.termOrder(id) > R.termOrder(told) && semAhead(id)) : [];
  const id = newestOf(fresh.filter((x) => R.isRegularTerm(x))) || newestOf(fresh);
  const first = !!told && bookSems().includes(sem) && semAhead(sem) && !seen.includes(sem) && store.get(T.STORE_KEYS.open, "") !== sem;
  bookTell = id ? { id, at: sem, moved: sem === id && first } : first ? { id: sem, at: sem, moved: true } : null;
  const terms = Object.fromEntries(Object.entries((calNow && calNow.terms) || {}).map(([k, { start, end, makeup }]) => [k, { start, end, makeup }]));
  store.set(BOOKS, { ...b, told: id ? told : newestOf([told, last]), last, terms });
  if (bookTell && launchBegun) setTimeout(launchNotices, 400); // 자료가 늦게 왔거나 켜 둔 채 돌아왔다. 그 학기를 연 뒤에
}
/** 개강 전인 학기를 이 기기에서 열었다(loadSemester) */
function bookSeen(sem) {
  const b = store.get(BOOKS, null), seen = (b && b.seen) || [];
  if (b && semAhead(sem) && !seen.includes(sem)) store.set(BOOKS, { ...b, seen: [...seen.filter(semAhead), sem] });
}
/** 알렸거나 알리지 않아도 된다(폰 알림으로 그 학기에 들어왔다): 다음에 켤 때 다시 알리지 않는다 */
function bookTold() {
  const b = store.get(BOOKS, null);
  bookTell = null;
  if (b) store.set(BOOKS, { ...b, told: b.last });
}
/** 새 편람을 스낵바로 알린다(255판). 켤 때 차례의 맨 끝이라 알림 카드를 다 닫은 뒤에 launchNotices 가 부른다. 켜 둔 채 돌아왔을 때도 같다(259판). 보던 학기로 열렸으면
 *  [시간표 짜기](로드맵의 시간표 짜기와 같은 일), 그 학기로 열렸으면 글만. 켠 뒤에 그 학기로 갔으면 이미 아니 알리지 않고, 그 학기에서 나왔으면(다시 전 학기로 갔거나 위젯이 다른 학기를
 *  열었다) 보던 학기로 열린 것처럼 알린다. 그 학기에 한 번뿐이라 화면을 처음 누를 때까지 남아 있다(showSnackbar 의 news) */
function tellBook() {
  if (!bookTell) return;
  if (!launchFree() || ntAsking || !$("snackbar").hidden || document.visibilityState !== "visible") { launchTimer = setTimeout(launchNotices, 1500); return; }
  const { id, at, moved } = bookTell, here = state.semester === id;
  bookTold();
  if (here && at !== id) return;
  const label = semesterLabel(id), joined = label.replace(" ", "\u00a0"); // 붙임 빈칸: 버튼이 없는 글은 폭 320 에서 학기 이름이 줄 사이에서 나뉘지 않게. 버튼이 있는 글은 이으면 버튼이 밀려난다
  const text = !here ? `${label} 수강편람이 나왔어요` : moved ? `수강편람이 나와서 ${joined}로 이동했어요` : `${joined} 수강편람이 나왔어요`;
  const go = () => {
    if (tab === "mine") $("mine-title").focus({ preventScroll: true }); // 로드맵에서 올 때처럼 제목에 초점을 둔다: 과목 추가를 닫으면 여기로 돌아온다
    gradToTt(id, true);
  };
  showSnackbar(text, here ? "" : "시간표 짜기", here ? null : go, null, true);
  announce(text, "status", RM_LATE);
}

function loadRoutes() {
  if (!state.routesLoading) {
    state.routesLoading = fetch("data/routes.json").then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((j) => {
        state.routes = j;
        if (j && state.result) { if (screen === "result") renderDay(); if (screen === "map") renderFullMap(); }
        return j;
      });
  }
  return state.routesLoading;
}

// ---------------------------------------------------------------- 학기 줄, 배너, 불러오는 중

// '지난 학기' 꼬리표는 그 학기가 종강한 뒤에만 붙인다(12/1 사용자 '지금 동선 탐색에서 26년 2학기가 지난 학기로 뜨는데 이거 수정 필요. 종강 기준으로 바꾸자':
// 겨울 계절 편람이 올라와 자료의 지금 학기가 2026-W 가 되자 아직 수업 중인 2학기에 붙었다. 전에는 자료의 지금 학기가 아니면 다 붙였다).
// 학기 기간 자료(data/calendar.json)에 그 학기가 있으면 종강일(end, 보강 기간 전) 다음 날부터, 없으면 날짜로 셈한 지금 학기(termNow)보다 앞인 학기.
// 학기 기간 자료는 처음 그릴 때 받기 시작하고, 받기 전에는 날짜로만 셈했다가 받으면 다시 그린다
let calNow = store.get(BOOKS, null), calAsked = false; // 받기 전에는 지난번에 켰을 때의 학기 기간(terms)
function semEnded(sem) {
  const info = calNow && calNow.terms && calNow.terms[sem];
  if (info && info.end) return kstToday() > info.end;
  return R.termOrder(sem) < R.termOrder(termNow(calNow));
}
/** 연도·학기를 따로 고른다(편람이 있는 학기만). 연도는 목록 순서(최근 먼저), 학기는 한 해 안의 순서. */
function renderTerm() {
  fillTerm($("year"), $("term"));
  const base = previewBase(state.semester); // 작년 편람으로 미리 짜는 학기: '미리 보기' · '2026년 1학기 편람'
  $("past-tag").textContent = base ? "미리 보기" : "지난 학기";
  $("past-tag").hidden = !state.current || (!base && !semEnded(state.semester));
  if (!calNow && !calAsked) {
    calAsked = true;
    calendarData().then((c) => { calNow = c; renderTerm(); }, () => { calAsked = false; }); // 못 받으면 다음에 그릴 때 다시
  }
  $("asof").textContent = base ? `${semesterLabel(base)} 편람` : state.loaded ? asofShort(state.semesterMeta.updated) : "";
  if ($("tt-list-sheet").open) refillTtList();
}
/** 연도 선택칸에 보일 해(149판): 지난 편람이 2013년부터 늘어(백엔드 update128) 학번을 넣었으면 그 해부터, 아니면 2019년부터.
 *  그보다 앞이라도 시간표가 있는 해와 지금 고른 해는 남긴다(학기 목록 semesters.json 은 그대로). 접은 해는 칸 맨 아래 '이전 해 보기'로 편다
 *  (11/17 사용자 '25년부터 띄우되, 접어둔 걸 펼칠 수 있는 방식'). 편 것은 그 칸을 쓰는 동안만: 해를 고르거나 칸을 떠나면 다시 접어 다음에 누를 때 또 '이전 해 보기'가 있다
 *  (같은 날 사용자 '이전 해 보기 이건 항상 다시 연도를 누를 때마다 뜨게'). → { years, more: 접은 해가 있다 } */
let termMore = null, termMoreAt = 0; // 편 연도 칸(그 칸만 편다)과 편 때
function termYears(ids, sem, ySel = null) {
  const v = deptSaved(), from = v ? v.year : 2019, cur = String(sem).slice(0, 4);
  const kept = new Set(ids.filter((id) => Number(id.slice(0, 4)) < from && T.hasTimetables(store.get(semKey(T.STORE_KEYS.list, id), []))).map((id) => id.slice(0, 4)));
  const all = [...new Set(ids.map((id) => id.slice(0, 4)))];
  const years = ySel && termMore === ySel ? all : all.filter((y) => Number(y) >= from || y === cur || kept.has(y));
  return { years, more: years.length < all.length };
}
const MORE_YEARS = "more"; // 연도 칸의 '이전 해 보기' 값
const termSem = (ySel, tSel) => (ySel === $("year") ? state.semester : `${ySel.dataset.y}-${tSel.value}`); // 칸이 보이는 학기(고른 해 그대로)
/** 연도 칸에서 '이전 해 보기'를 골랐으면 접은 해를 다 펴고(고른 해·학기는 그대로) 선택 창을 다시 연다. 골랐으면 true */
function moreYears(ySel, tSel) {
  if (ySel.value !== MORE_YEARS) return false;
  termMore = ySel;
  termMoreAt = performance.now();
  fillTerm(ySel, tSel, termSem(ySel, tSel));
  try { ySel.showPicker(); } catch { /* 안 되는 브라우저(사용자 활성 없음 포함)는 다시 누르면 다 보인다 */ }
  return true;
}
/** 편 연도 칸을 다시 접는다(해를 고른 뒤, 칸 밖을 누르거나 키보드로 떠날 때) */
function foldYears() {
  const ySel = termMore;
  if (!ySel) return;
  termMore = null;
  fillTerm(ySel, ySel === $("year") ? $("term") : $("tn-term"), termSem(ySel, ySel === $("year") ? $("term") : $("tn-term")));
}
// 칸 밖을 누르면 접는다(편 칸을 다시 누르는 것은 그대로: iOS 처럼 선택 창을 다시 열 수 없는 곳은 다시 눌러 편 목록을 본다)
document.addEventListener("pointerdown", (e) => { if (termMore && e.target !== termMore) foldYears(); }, true);
// 키보드로 떠나면 접는다. '이전 해 보기'를 고른 바로 뒤의 blur(iOS 는 선택 창의 '완료'와 함께 온다)는 두고, 그 뒤에 떠날 때
for (const id of ["year", "tn-year"]) $(id).addEventListener("blur", (e) => { if (termMore === e.target && performance.now() - termMoreAt > 1000) foldYears(); });
/** 연도·학기 선택칸 둘(탐색 학기 줄, 내 시간표의 시간표 목록 시트)을 지금 학기로 채운다. 고를 수 없는 학기(자료를 받기 전)면 숨긴다. */
function fillTerm(ySel, tSel, sem = state.semester) {
  const ids = state.semesters.map(([id]) => id).filter((id) => /^\d{4}-[12SW]$/.test(id));
  const ok = ids.includes(sem);
  ySel.hidden = tSel.hidden = !ok;
  if (ok) {
    const [y, t] = sem.split("-");
    const { years, more } = termYears(ids, sem, ySel), key = `${years.join()}${more ? "+" : ""}`;
    if (ySel.dataset.key !== key) {
      ySel.replaceChildren(...years.map((v) => h("option", { value: v }, `${v}년`)), ...(more ? [h("hr"), h("option", { value: MORE_YEARS }, "이전 해 보기")] : []));
      ySel.dataset.key = key;
    }
    ySel.dataset.y = y; // '이전 해 보기'를 고른 뒤 돌아올 해
    const terms = TERM_ORDER.filter((k) => ids.includes(`${y}-${k}`));
    if (tSel.dataset.key !== `${y}:${terms.join()}`) {
      tSel.replaceChildren(...terms.map((k) => h("option", { value: k }, TERMS[k])));
      tSel.dataset.key = `${y}:${terms.join()}`;
    }
    ySel.value = y;
    tSel.value = t;
    fitSelect(ySel);
    fitSelect(tSel);
  }
}

/** 연도를 바꾸면 같은 학기로, 그해에 그 학기가 없으면 그해의 가장 늦은 학기로. */
function onYearChange(ySel) {
  const term = termInYear(ySel.value, state.semester);
  if (term) pickSemester(`${ySel.value}-${term}`); else renderTerm();
}
const termInYear = (y, from) => {
  const t = String(from || "").split("-")[1], has = (k) => state.semesters.some(([x]) => x === `${y}-${k}`);
  return has(t) ? t : [...TERM_ORDER].reverse().find(has);
};

/** 선택칸 폭을 고른 항목 글자에 맞춘다(화살표가 글자 바로 뒤에 오게). CSS field-sizing 은 글자 폭을 모자라게 잡아서 직접 잰다. */
const canvas = document.createElement("canvas").getContext("2d");
function fitSelect(sel) {
  if (sel.hidden) return;
  const cs = getComputedStyle(sel);
  canvas.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const text = sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex].text : "";
  sel.style.width = `${Math.ceil(canvas.measureText(text).width + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + 2)}px`;
}
const fitTerm = () => { for (const id of ["year", "term", "browse-select", "add-browse-select", "add-browse-order", "add-order", "friend-sem", "frpv-sem"]) fitSelect($(id)); };
if (document.fonts) document.fonts.addEventListener("loadingdone", fitTerm);
window.addEventListener("resize", fitTerm);

function renderLoadState() {
  const q = $("q");
  q.disabled = !state.loaded;
  q.placeholder = state.loading ? "불러오는 중" : "과목명, 교과목번호, 교수";
  $("q-spinner").hidden = !state.loading;
  updateRun();
}

let bannerRetry = null;
function showBanner(text, retry) {
  $("banner-text").textContent = text;
  bannerRetry = retry;
  $("banner").hidden = false;
  announce(text, "alert");
}
function hideBanner() {
  $("banner").hidden = true;
  bannerRetry = null;
}

// ---------------------------------------------------------------- 수강 제한 알림
// 디자인 121판 CourseLimit(태그와 분반 행 글), 123판(시트 안내 .limit-note, 자료 출처 '수강신청' 줄), 법무 11/13·11/14. 고르기는 백엔드 update105 limits.js
// (순수 함수, docs/limits.md): 분반 규칙(data/limits.json, 지금 학기만) + 내 학과·학번(ttw.dept → studentFrom, 학과 목록 catalog.json) + 오늘(한국 시각) +
// 그 학기 수강신청 일정표. 알리기만 한다(분반을 끄거나 흐리게 하지 않고 조합에서도 빼지 않는다). 학과·학번을 넣지 않았으면(나중에) 없고, 지난 학기는 자료 학기가 달라
// limitOf 가 null 이다. 결과 화면·내 시간표 격자·위젯·시간표 이미지에는 두지 않는다. 화면은 받은 글만 그린다(태그 글·대상 글·비고 원문. 비고 속 주소는 글자 그대로,
// 누를 때만 기기 브라우저로). 학과·학번 화면과 같이 켜진다(deptOn, DEPT_FROM)
let lim = null; // { data, student }: 학과·학번을 넣었고 지금 학기 자료를 받았을 때만
let limP = null; // data/limits.json 받기(자료 출처 '수강신청' 줄은 학과·학번이 없어도 쓴다)
let limSrc = null; // 자료 출처 '수강신청' 줄 글 '서울대학교 수강신청 사이트(8월 1일 기준)': null = 아직 안 받음, "" = 일정표 없음
let limSite = null; // 그 줄의 이름과 주소 { name, url }
const limMemo = new Map(); // `${학기}|${분반 키}` → sectionTag 답(오늘이 바뀌면 비운다)
let limDay = "";
const LIM_KIND = { limit: "danger", year: "danger", date: "warning", mark: "" };
const LIM_ROW = new Set(["limit", "year", "date"]); // 과목 행·결과 행에 다는 것(수강반 제한과 글은 분반 행에만)
const limitsJson = () => (limP ||= getJson("data/limits.json").catch(() => { limP = null; return null; }));
/** 학과·학번을 넣었으면 자료와 학과 목록을 받아 태그를 켠다(값을 바꾸면 다시 부른다). 넣지 않았거나 못 받으면 끈다 */
function loadLimits() {
  if (!deptOn() || !deptSaved()) { setLim(null); return; }
  Promise.all([limitsJson(), catalogData().catch(() => null)]).then(([data, c]) => {
    const v = deptOn() ? deptSaved() : null; // 받는 사이 바뀌었으면 그 값으로
    const student = data && c && v ? studentFrom({ ...v, grade: deptGrade(v) }, c) : null;
    setLim(student ? { data, student } : null);
  });
}
function setLim(next) {
  if (!next && !lim) return;
  lim = next;
  limMemo.clear();
  inPlace(limitsChanged);
}
/** 분반 하나의 답(limits.js sectionTag: { tag, label, text, note }). 그 학기 규칙이 없거나 학과·학번을 넣지 않았으면 null */
function secLimit(courseId, no, term) {
  if (!lim || !courseId) return null;
  const today = kstToday();
  if (today !== limDay) { limMemo.clear(); limDay = today; }
  const k = `${term}|${courseId}-${no}`;
  if (!limMemo.has(k)) {
    const rule = limitOf(lim.data, courseId, no, term);
    limMemo.set(k, rule ? sectionTag(rule, lim.student, { today, schedule: lim.data.schedule }) : null);
  }
  return limMemo.get(k);
}
/** 과목 행·결과 행의 태그 { tag, label } 하나: 따질 분반(secs, 담은 과목은 켠 분반)이 모두 막혔거나 모두 뒤에 열릴 때만(limits.js courseTag, 날짜는 가장 이른 날) */
const courseLimit = (secs, term) => (lim && secs.length ? courseTag(secs.map((s) => secLimit(s.courseId, s.no, term))) : null);
/** 결과 행·항목 행에 다는 태그 [종류, 글] 하나(수강 제한·학번 제한·날짜), 없으면 null */
const rowLimit = (r) => (r && LIM_ROW.has(r.tag) ? [LIM_KIND[r.tag], r.label] : null);
/** 분반 행의 태그 [종류, 글]과 글: 수강 제한·학번 제한·날짜 태그 옆에는 그 단계의 대상 글, 수강반 제한에는 글이 없고, 태그를 못 다는 제한은 비고 원문만 */
function secLimitParts(r) {
  if (!r) return { tag: null, note: null };
  if (r.tag) return { tag: [LIM_KIND[r.tag], r.label], note: r.tag === "mark" ? null : r.text || null };
  return { tag: null, note: r.note || null };
}
// 글 속 주소: http(s) 로 시작해 띄어쓰기·한글 앞까지. 끝의 문장 부호와 짝 없는 닫는 괄호는 뺀다
const NOTE_URL = /https?:\/\/[^\s<>"\u0080-\uffff]+/g;
/** 비고 원문·대상 글. 주소는 글자 그대로 보이는 링크(누를 때만 기기 브라우저로. 법무 11/13: 미리 불러오기·앱 안 웹뷰 없이, 짧은 주소도 그대로). 글은 글자 노드로만 넣는다 */
function noteNodes(raw) {
  const text = String(raw), out = [];
  let at = 0;
  for (const m of text.matchAll(NOTE_URL)) {
    let url = m[0];
    for (;;) {
      const last = url.slice(-1), open = (url.match(/\(/g) || []).length, close = (url.match(/\)/g) || []).length;
      if (/[.,;:!?'\]]/.test(last) || (last === ")" && close > open)) url = url.slice(0, -1);
      else break;
    }
    if (!/^https?:\/\/./.test(url)) continue;
    if (m.index > at) out.push(text.slice(at, m.index));
    out.push(h("a", { href: url, target: "_blank", rel: "noopener", "data-browser": "system" }, url));
    at = m.index + url.length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
/** 분반 행의 태그 줄: 고른 차례대로 두 개까지의 태그와 그 오른쪽에 잇는 글(.sec-note, 두 줄에서 말줄임). 태그는 행을 읽는 글의 끝에 들어 있고 글은 그 행의 체크 칸이나 버튼이 설명으로 읽으므로
 *  둘 다 따로 멈추지 않게 숨긴다. 글에 주소가 있으면 눌러야 하니 그 글은 드러내 둔다(noteLink). tick(체크 칸의 id)을 주면 그 칸의 label 이라 짚으면 체크 칸이 읽힌다 */
const noteLink = (text) => noteNodes(text).some((x) => typeof x !== "string");
function secTags(tags, note, id = null, tick = null) {
  if (!tags.length && !note) return null;
  const hid = (attrs, ...x) => h(tick ? "label" : "span", { ...attrs, for: tick, "aria-hidden": "true" }, ...x), noteAttrs = { class: "sec-note", id };
  return h("div", { class: "tags" }, tags.map(([k, t]) => hid({ class: k ? `tag ${k}` : "tag" }, t)),
    note ? (noteLink(note) ? h("span", noteAttrs, noteNodes(note)) : hid(noteAttrs, noteNodes(note))) : null);
}
/** 과목·항목 시트의 분반 목록 위 안내(123판 .limit-note): 보이는 분반 행에 태그나 비고 원문이 하나라도 있을 때만. 첫 줄의 '수강신청 사이트'는 글 속 링크 */
function limitNote(results) {
  if (!lim || !results.some((r) => r && (r.tag || r.note))) return null;
  const text = noticeFor(results), word = "수강신청 사이트", at = text.indexOf(word);
  const site = h("a", { href: lim.data.schedule_url || lim.data.site || CATALOG_URL, target: "_blank", rel: "noopener", "data-browser": "system" }, word);
  return h("div", { class: "limit-note" },
    h("p", {}, at < 0 ? text : [text.slice(0, at), site, text.slice(at + word.length)]),
    h("p", {}, sourceText(lim.data)));
}
/** 자료 출처 '수강신청' 줄: 이름은 수강신청 사이트 링크(link 는 자료 출처의 글 속 링크), 뒤는 기준일 '(8월 1일 기준)' */
function sugangSource(link) {
  const name = limSite ? limSite.name : "";
  return name && limSrc.startsWith(name) ? [link(limSite.url, name), limSrc.slice(name.length)] : limSrc;
}
/** 태그를 켜거나 껐다(자료를 받았거나 학과·학번을 바꿨다): 보이는 곳만 다시 칠한다 */
function limitsChanged() {
  syncAddButtons();
  if (state.picks.length) renderPicked();
  if (sheetId && $("course-sheet").open) refillCourseSecs();
  if (mineShown()) renderMine();
  markAddRows();
  if ($("item-sheet").open) refreshItemSheet();
}

// ---------------------------------------------------------------- 검색

// 찾는 규칙과 줄 세우기는 search.js(백엔드, docs/search.md): 줄임말·초성 섞기·치는 중인 글자·영문 자판·학과 줄임·특별 낱말
let searchIndex = [];
function indexCourses() {
  state.byId = new Map(state.courses.map((c) => [c.id, c]));
  searchIndex = indexSearch(state.courses);
}

/** 검색창 값 그대로(끝의 띄어쓰기로 다 친 낱말을 안다) → { hits: [{ c, score, kind, marks }] } 좋은 순 */
function findCourses(raw) {
  return searchCourses(searchIndex, raw);
}

/** 강조 범위([[시작, 끝), ...])를 굵게 */
function marked(text, ranges) {
  return splitMarks(text, ranges).map((p) => (p.mark ? h("b", {}, p.text) : p.text));
}

const isPicked = (id) => state.picks.some((p) => p.id === id);

/** 담기 버튼과 그 행. 누르는 영역은 행 전체(style.css), 담은 과목의 행은 어두운 바탕에 '✓ 담음'.
 *  담은 과목이 조합을 막으면 버튼 앞에 그 까닭을 단다: 시간이 겹치면 '시간 겹침', 추가 설정 때문이면 '공강 요일'·'점심시간'·'추가 설정'.
 *  학과·학번을 넣었으면 같은 자리에 수강 제한 태그 하나(과목의 모든 분반이 막혔거나 모두 뒤에 열릴 때, 디자인 121판. 조합을 막는 까닭이 먼저). */
function setAddButton(b, picked) {
  const clash = picked && state.errors.overlap.has(b.dataset.id) ? NONE_TAG[state.errors.cause] : "";
  const c = clash || !lim ? null : state.byId.get(b.dataset.id);
  const lt = c ? courseLimit(c.sections, state.semester) : null;
  const why = clash ? ["danger r-clash", clash] : lt ? [`${LIM_KIND[lt.tag]} r-limit`, lt.label] : null;
  b.classList.toggle("is-on", picked);
  const row = b.closest(".result"), text = (q) => row.querySelector(q).textContent;
  row.classList.toggle("is-picked", picked);
  const tag = row.querySelector(".r-clash, .r-limit");
  if (why && !tag) b.before(h("span", { class: `tag ${why[0]}`, "aria-hidden": "true" }, why[1]));
  else if (why) { tag.className = `tag ${why[0]}`; tag.textContent = why[1]; }
  else if (tag) tag.remove();
  // 이름이 행의 글 전부다: '생화학 1, 응용생물화학부, 전필, 3학점, 수강 제한, 담기'
  b.setAttribute("aria-label", srLine(text(".r-title"), text(".r-meta"), why && why[1], picked ? "담음" : "담기"));
  b.replaceChildren(...(picked ? [icon(I.check, 16), "담음"] : ["담기"]));
}

function resultRow({ c, marks }) {
  const title = marked(c.name, marks.name);
  // 메타: 학과 · 교과구분 · 학점. 교수·교과목번호로 찾았으면 학과 자리에 그것을 보인다. 길면 자르지 않고 가운뎃점 앞에서 줄을 바꾼다(디자인 246판)
  const first = marks.prof ? marked(marks.prof.name, marks.prof.ranges) : marks.id ? marked(c.id, marks.id) : c.dept ? marked(c.dept, marks.dept) : null;
  const btn = h("button", { type: "button", class: "btn-add", "data-id": c.id });
  const row = h("li", { class: "result" },
    h("div", { class: "r-body", "aria-hidden": "true" }, h("span", { class: "r-title" }, title), h("span", { class: "r-meta" }, dotted([first, c.cls, fmtCredit(c.credit)].filter(Boolean)))),
    btn);
  setAddButton(btn, isPicked(c.id));
  return row;
}

// 넓은 화면 두 칸(style.css 의 같은 조건): 오른쪽 칸 폭의 스낵바, 자료를 받은 뒤 늘 있는 결과 카드(검색 전에는 최근 검색어와 과목 둘러보기)
const twoPane = matchMedia("(min-width: 42.5em), (horizontal-viewport-segments: 2)");
// 폰의 과목 추가 시트(넓은 화면은 화면 'add' 인 내 시간표의 오른쪽 칸. 아래 '과목 추가'). 과목 추가가 열려 있다 = 그 칸이거나 이 시트
const addSheet = $("add-sheet");
const addActive = () => screen === "add" || addSheet.open;

/** 넓은 화면 목록: items 를 FEED_STEP 개씩 이어 붙인다(끝의 FEED_LEAD 개 행 가운데 하나라도 보이면 다음). 다시 부르면 앞의 것은 멈춘다.
 *  보이는지는 화면 기준으로 보되 카드 안 스크롤에 가려진 행은 안 보이는 것으로 친다(IntersectionObserver 가 조상의 잘림을 따진다).
 *  끝의 여러 행을 보는 것은 스크롤 막대를 끌거나 End 로 한 번에 끝까지 가도(그 사이 행을 건너뛰어도) 멈추지 않게 하려고. */
const feeds = new Map();
function feedList(list, items, row) {
  const keep = feedKeep ? list.children.length : 0; // 새 편람으로 다시 그릴 때는 이어 붙여 둔 만큼(스크롤 자리가 그대로다)
  stopFeed(list);
  let shown = 0;
  const io = new IntersectionObserver((es) => { if (feeds.get(list) === io && es.some((e) => e.isIntersecting)) more(); });
  feeds.set(list, io);
  const more = () => {
    io.disconnect();
    const next = items.slice(shown, Math.max(keep, shown + FEED_STEP)).map(row);
    if (shown) list.append(...next); else setKids(list, next);
    shown += next.length;
    if (shown < items.length) for (const el of [...list.children].slice(-FEED_LEAD)) io.observe(el);
  };
  more();
}
function stopFeed(list) {
  feeds.get(list)?.disconnect();
  feeds.delete(list);
}

// 넓은 화면 검색 전 왼쪽: 과목 둘러보기(10/2 디자인, 최근 검색어로 카드를 채우던 것 대신). 목록 머리의 선택칸(교양 전체·학과)이 곧 목록
// 제목이고, 행은 검색 결과 행과 같다(강조 없이 학과 · 교과구분 · 학점). 학사 과목만(대학원 과목은 검색으로). 전체 과목·교양 전체는 가나다,
// 학과는 전필 → 전선 → 교양 → 그 밖이고 같은 묶음은 가나다. 고른 목록은 이 기기에 기억하고, 처음과 그 학기에 없는 학과면 전체 과목
// (11/17 사용자 '남은 요건 과목 / 교양 전체면 전체 과목이 뜨는 게 없잖아. 기본을 거기다 넣고': 선택칸의 '전체 과목' 값 '*', 전에는 처음이 교양 전체)
const collator = new Intl.Collator("ko");
const CLS_ORDER = { 전필: 0, 전선: 1, 교양: 2 };
const clsRank = (c) => CLS_ORDER[c.cls] ?? 3;
const NO_MARKS = {};
// 넓은 화면 과목 추가 칸의 검색 전 자리에도 같은 둘러보기를 둔다(10/23 사용자가 시안 가를 골랐다. 아래 renderAddBrowse): 선택칸과 고른 목록(browseKey)은 탐색과 같고
// 행은 분반 행이다
const ALL_COURSES = "*"; // 둘러보기 '전체 과목'
let browseKey = String(store.get("browse", ALL_COURSES) || ALL_COURSES), browseData = null, browseDepts = [], browseDeptsOf = null, browseDrawn = "";
function browseCourses() {
  const flat = browseKey === "교양" || browseKey === ALL_COURSES; // 가나다만
  const list = state.courses.filter((c) => c.program === "학사" && (browseKey === ALL_COURSES || (browseKey === "교양" ? c.cls === "교양" : c.dept === browseKey)));
  // 가나다는 이름 앞 괄호 머리('(공유)경제동물과 반려동물학')를 빼고 견준다(전체 과목 맨 위가 '(공유)…'로 차지 않게)
  const key = (c) => String(c.name || "").replace(/^\s*\([^)]*\)\s*/, "");
  return list.sort((a, b) => (flat ? 0 : clsRank(a) - clsRank(b)) || collator.compare(key(a), key(b)) || collator.compare(a.name, b.name) || collator.compare(a.id, b.id));
}
/** 둘러보기 선택칸(탐색, 넓은 화면 과목 추가 칸): fresh 면(그 칸이 이 학기 자료로 처음 그린다) 목록을 새로 만들고, 고른 값을 맞춘다 */
function fillBrowseSelect(sel, fresh) {
  if (browseDeptsOf !== state.courses) {
    browseDeptsOf = state.courses;
    browseDepts = [...new Set(state.courses.filter((c) => c.program === "학사").map((c) => c.dept).filter(Boolean))].sort(collator.compare);
  }
  if (fresh) {
    sel.replaceChildren(h("option", { value: ALL_COURSES }, "전체 과목"), h("option", { value: "교양" }, "교양 전체"),
      h("optgroup", { label: "학과" }, browseDepts.map((d) => h("option", { value: d }, d))));
  }
  if (browseKey !== ALL_COURSES && browseKey !== "교양" && !browseDepts.includes(browseKey)) browseKey = ALL_COURSES; // 학기를 바꿔 그 학과가 없으면(기억은 그대로 둔다)
  sel.value = browseKey;
  fitSelect(sel);
}
/** 둘러보기를 보이거나 숨긴다. 학기(자료)나 고른 목록이 바뀌었을 때만 목록을 새로 그리고 true(그대로면 행과 스크롤 자리를 둔다). */
function renderBrowse(show) {
  $("browse").hidden = !show;
  if (!show) return false;
  const fresh = browseData !== state.courses;
  if (fresh) { browseData = state.courses; browseDrawn = ""; }
  fillBrowseSelect($("browse-select"), fresh);
  if (browseDrawn === browseKey) return false;
  browseDrawn = browseKey;
  feedList($("browse-list"), browseCourses(), (c) => resultRow({ c, marks: NO_MARKS }));
  return true;
}

// 최근 검색어: 담기로 이어졌거나 Enter 로 낸(결과가 있는) 검색어. 학기와 상관없이 이 기기에 10개까지, 같은 말(띄어쓰기·대소문자 무시)은 하나로
const RECENT_MAX = 10;
let recent = (() => {
  const v = store.get("recent", []);
  return Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()).slice(0, RECENT_MAX) : [];
})();
function saveRecent(raw) {
  const text = String(raw || "").trim().replace(/\s+/g, " ").slice(0, 60);
  if (!text) return;
  const k = normKey(text);
  recent = [text, ...recent.filter((x) => normKey(x) !== k)].slice(0, RECENT_MAX);
  store.set("recent", recent);
}
function setRecent(list) {
  recent = list;
  if (recent.length) store.set("recent", recent); else store.del("recent");
}

/** 검색 전 카드: 최근 검색어 칩(누르면 그 말로 검색, ×로 하나 지우기). 하나도 없으면 두지 않는다(빈 상태 문장 없음, 10/2 디자인).
 *  목록이 그대로면 다시 만들지 않는다(키보드 초점이 칩에 있을 때 다시 그려 초점을 잃지 않게). */
let drawnRecent = "";
function renderIdle(show) {
  const has = show && recent.length > 0;
  $("recent").hidden = !has;
  const key = has ? JSON.stringify(recent) : "";
  if (key === drawnRecent) return;
  drawnRecent = key;
  $("recent-list").replaceChildren(...(has ? recent : []).map((text) => h("li", { class: "chip" },
    h("button", { type: "button", class: "chip-q", "data-q": text }, h("span", {}, text)),
    h("button", { type: "button", class: "chip-x", "data-del": text, "aria-label": `${text} 삭제` }, icon(I.x, 16)))));
}
/** 검색창이나 그 아래 카드(최근 검색어·결과)에 초점이 있다. */
const searchFocused = () => document.activeElement === $("q") || $("results").contains(document.activeElement);

// 넓은 화면은 결과 카드가 스크롤 칸이다(style.css). 새 검색은 맨 위부터, 검색을 지우면 둘러보던 자리로 돌아간다
let resultsShown = RESULTS_STEP, lastQuery = "", countTimer = null, browseTop = 0;
function renderResults({ more = false } = {}) {
  const raw = $("q").value;
  const box = $("results"), list = $("results-list");
  const wide = twoPane.matches;
  // 카드 스크롤 자리는 화면을 바꾸기 전에 읽고 쓴다(바꾼 뒤에 하면 그 자리에서 레이아웃을 다시 계산해 타자가 느려진다)
  if (raw.trim() && state.loaded) {
    if (!lastQuery && !$("browse").hidden) browseTop = box.scrollTop;
    if (wide && raw !== lastQuery && box.scrollTop) box.scrollTop = 0;
  }
  $("q-clear").hidden = !raw;
  if (!raw.trim() || !state.loaded) {
    const fromSearch = lastQuery !== "";
    lastQuery = "";
    clearTimeout(countTimer);
    stopFeed(list);
    list.replaceChildren();
    $("results-empty").hidden = $("results-more").hidden = true;
    // 넓은 화면은 자료를 받은 뒤 카드를 늘 둔다(최근 검색어 + 과목 둘러보기). 폰은 빈 검색창에 초점이 있고 최근 검색어가 있을 때만.
    // 불러오는 중에는 두지 않는다(검색창의 '불러오는 중'과 스피너)
    const idle = state.loaded && (wide || (searchFocused() && recent.length > 0));
    box.hidden = !idle;
    renderIdle(idle);
    const redrawn = renderBrowse(wide && state.loaded);
    if (fromSearch) box.scrollTop = redrawn ? 0 : browseTop;
    return;
  }
  renderIdle(false);
  renderBrowse(false);
  const fresh = raw !== lastQuery;
  if (fresh) { resultsShown = RESULTS_STEP; lastQuery = raw; }
  const found = findCourses(raw);
  box.hidden = false;
  $("results-empty").hidden = found.hits.length > 0;
  if (wide) {
    feedList(list, found.hits, resultRow);
    $("results-more").hidden = true;
  } else {
    const before = more ? list.children.length : 0;
    stopFeed(list);
    setKids(list, found.hits.slice(0, resultsShown).map((hit) => resultRow(hit)));
    $("results-more").hidden = found.hits.length <= resultsShown;
    if (more) { list.children[before]?.querySelector("button")?.focus(); return; }
  }
  if (feedKeep) return;
  clearTimeout(countTimer);
  countTimer = setTimeout(() => announce(found.hits.length ? `결과 ${found.hits.length}개` : "검색 결과 없음"), 500);
}

function syncAddButtons() {
  for (const b of document.querySelectorAll("#results-list .btn-add, #browse-list .btn-add")) {
    const c = state.byId.get(b.dataset.id);
    if (c) setAddButton(b, isPicked(c.id));
  }
}

// ---------------------------------------------------------------- 담은 과목

/** 담은 과목·분반·직접 입력이 바뀐 뒤: 저장하고, 그 조합에 대한 오류와 결과를 비운 뒤 겹침을 다시 본다. 새로 겹치게 됐으면 true. */
function changed() {
  const had = state.errors.overlap.size > 0;
  cancelCompute();
  savePicks();
  saveOverrides();
  clearErrors();
  dropExplore();
  return checkOverlap() && !had;
}

function clearErrors() {
  state.errors.overlap = new Set();
  state.errors.cause = "overlap";
  state.errors.general = null;
}

/** 조합이 없다: 막는 과목(가장 작은 묶음)과 까닭을 적어 둔다. 추가 설정 때문이면(rules) 오류 줄 옆에 '추가 설정' 버튼이 붙는다. */
function setNone(cause, courseIds) {
  state.errors.overlap = new Set(courseIds);
  state.errors.cause = cause;
  state.errors.general = { text: NONE_TEXT[cause], rules: cause !== "overlap" };
}

/**
 * 켠 분반으로 겹치지 않는 조합이 하나도 없으면 시간표 만들기를 누르기 전에, 담을 때 바로 알린다(10/1 사용자).
 * 서로 막는 과목(가장 작은 묶음)에 '시간 겹침'(담은 과목 행과 검색 결과 행), 담은 과목 제목 아래 '겹치지 않는 조합이 없어요'.
 * 추가 설정(공강 요일·점심시간) 때문에 없을 때도 같은 자리, 같은 모양이고 말만 까닭을 따른다(NONE_TEXT·NONE_TAG). 추가 설정을 바꿀 때도 본다.
 * 50ms 안에 판단이 안 서면(분반이 아주 많을 때) 넘어가고, 그때는 시간표 만들기에서 워커가 알린다. 조합이 없으면 true.
 */
function checkOverlap() {
  if (!state.loaded) return false;
  const live = collectCourses().courses;
  const rules = activeRules();
  if (!live.length || (live.length < 2 && !rules)) return false; // 과목이 하나면 겹칠 것이 없다. 조건이 걸려 있으면 하나여도 본다
  const r = countFeasible(live, { limit: 1, budgetMs: 50, rules });
  if (r.count > 0 || !r.exact) return false;
  const why = whyNone(live, rules);
  if (!why) return false;
  setNone(why.cause, why.courseIds);
  return true;
}

function addCourse(id) {
  const c = state.byId.get(id);
  if (!c || isPicked(id)) return;
  state.picks.push({ id, excluded: new Set(), ...snapshot(c) });
  const clash = changed();
  renderPicked({ added: id });
  if (clash) announce(`${c.name} 담았어요. ${state.errors.general.text}`, "alert");
  else announce(`${c.name} 담았어요`);
}

function removeCourse(id, { fromList = false } = {}) {
  const i = state.picks.findIndex((p) => p.id === id);
  if (i < 0) return;
  const p = state.picks[i];
  const c = state.byId.get(id);
  const saved = {}; // 되돌리면 분반 선택과 직접 넣은 강의실·시간까지 돌아온다
  for (const s of c ? c.sections : []) {
    if (state.overrides[s.key]) { saved[s.key] = state.overrides[s.key]; delete state.overrides[s.key]; }
  }
  const row = $("picked-list").querySelector(`li[data-id="${CSS.escape(id)}"]`);
  const keyboard = Boolean(row && row.querySelector(":focus-visible"));
  const sib = row && (row.nextElementSibling || row.previousElementSibling);
  const nextId = sib ? sib.dataset.id : null;
  state.picks.splice(i, 1);
  changed();
  renderPickedHead();
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    renderPicked();
    if (fromList && keyboard && !focusRow(nextId, ".remove")) $("q").focus();
  };
  // 뺀 행은 150ms 동안 사라지고, 숫자는 바로 바뀐다
  if (row && !reduceMotion.matches) {
    row.classList.add("is-leaving");
    row.addEventListener("animationend", finish, { once: true });
    setTimeout(finish, 250);
  } else finish();
  syncAddButtons();
  const name = p.name || (c && c.name) || id;
  announce(`${name} 뺐어요`);
  showSnackbar("과목을 뺐어요", "되돌리기", () => {
    if (isPicked(id)) return;
    state.picks.splice(Math.min(i, state.picks.length), 0, p);
    Object.assign(state.overrides, saved);
    changed();
    renderPicked();
    syncAddButtons();
    focusRow(id, ".course-hit");
  });
}

function focusRow(id, sel) {
  if (!id) return false;
  const el = $("picked-list").querySelector(`li[data-id="${CSS.escape(id)}"] ${sel}`);
  if (el) el.focus({ preventScroll: false });
  return Boolean(el);
}

/** 태그는 한 행에 두 개까지, 위험(조합이 없는 까닭, 수강 제한·학번 제한) → 주의(편람 바뀜, 날짜 태그, 폐강 대상) → 중립(미정) 순. [[종류, 글]].
 *  수강 제한 태그는 켠 분반이 모두 막혔거나 모두 뒤에 열릴 때(디자인 121판) */
function courseTags(p, c) {
  const on = c.sections.filter((s) => !p.excluded.has(s.key));
  const lt = courseLimit(on, state.semester), lk = lt && LIM_KIND[lt.tag];
  const tags = [];
  if (state.errors.overlap.has(c.id)) tags.push(["danger", NONE_TAG[state.errors.cause]]);
  if (lk === "danger") tags.push(["danger", lt.label]);
  if (c.sections.some(catalogMoved)) tags.push(["warning", "편람 바뀜"]); // 과목 시트를 닫으면 사라지는 태그라 폐강 대상보다 앞에 둔다
  if (lk === "warning") tags.push(["warning", lt.label]);
  if (on.some((s) => s.status === "폐강대상")) tags.push(["warning", "폐강 대상"]);
  if (on.some(isUndecided)) tags.push(["", "미정"]);
  return tags.slice(0, 2);
}

function courseRow(p, isNew) {
  const c = state.loaded ? state.byId.get(p.id) : null;
  const name = c ? c.name : p.name || p.id;
  const cls = c ? c.cls : p.cls;
  let meta, said, tags = [], error = ""; // said: 버튼 이름에 쓰는 meta
  if (c) {
    const on = c.sections.filter((s) => !p.excluded.has(s.key)).length, all = c.sections.length;
    const line = (count) => [c.cls, fmtCredit(c.credit), count].filter(Boolean).join(" · ");
    meta = line(`분반 ${on}/${all}`);
    said = line(`분반 ${all}개 중 ${on}개`); // '2/4'는 분수나 날짜로 들릴 수 있다(라이팅 12/25)
    tags = courseTags(p, c);
    if (!on && state.errors.noSections.has(c.id)) error = "켠 분반이 없어요";
  } else {
    // 자료를 불러오기 전이거나, 이번 자료에서 사라진 과목(지우지 않고 '없는 과목', 계산에서는 빠진다)
    said = meta = [cls, fmtCredit(p.credit)].filter(Boolean).join(" · ") || p.id;
    if (state.loaded) tags = [["danger", "없는 과목"]];
  }
  const errId = error ? `err-${uid(p.id)}` : null;
  const hit = h("button", {
    type: "button", class: "course-hit", "data-open": p.id, "aria-describedby": errId, "aria-disabled": state.loaded ? null : "true",
    "aria-label": srLine(name, said, tags.map(([, t]) => t)),
  },
  h("span", { class: "dot", "aria-hidden": "true", style: { background: clsColor(cls) } }),
  h("span", { class: "c-body" },
    h("span", { class: "c-title" }, name),
    h("span", { class: "c-meta" }, meta),
    error ? h("span", { class: "c-error", id: errId }, error) : null));
  return h("li", { class: `course${isNew ? " is-new" : ""}`, "data-id": p.id },
    hit,
    tags.length ? h("span", { class: "tags", "aria-hidden": "true" }, tags.map(([k, t]) => h("span", { class: k ? `tag ${k}` : "tag" }, t))) : null,
    h("button", { type: "button", class: "icon-btn remove", "data-remove": p.id, "aria-label": `${name} 빼기` }, icon(I.x, 20)));
}

/** 담은 과목 제목 옆: 과목 수와 총 학점(이번 자료에 없는 과목은 빼고 센다). */
function renderPickedHead() {
  const n = state.picks.length;
  $("picked-count").textContent = n ? String(n) : "";
  let sum = 0;
  for (const p of state.picks) {
    const c = state.loaded ? state.byId.get(p.id) : null;
    if (state.loaded && !c) continue;
    sum += Number((c ? c.credit : p.credit) || 0);
  }
  sum = Math.round(sum * 10) / 10;
  $("picked-credits").textContent = n && sum ? `총 ${sum}학점` : "";
}

function renderPicked({ added = "" } = {}) {
  const n = state.picks.length;
  renderPickedHead();
  $("picked-empty").hidden = n > 0;
  $("picked-legend").hidden = n === 0; // 점 색 풀이는 담은 과목이 있을 때만
  setKids($("picked-list"), state.picks.map((p) => courseRow(p, p.id === added)));
  renderPickedError();
  syncAddButtons(); // 검색 결과 행의 '시간 겹침'도 같이
  updateRun();
  if (sheetId && $("course-sheet").open) refreshSheetHead();
}

function renderPickedError() {
  const g = state.errors.general;
  $("picked-error").hidden = !g;
  $("picked-error-text").textContent = g ? g.text : "";
  $("picked-retry").hidden = !(g && g.retry);
  $("picked-rules").hidden = !(g && g.rules); // 추가 설정 때문에 조합이 없으면 그 시트를 여는 버튼
  if (g) $("run").setAttribute("aria-describedby", "picked-error-text");
  else $("run").removeAttribute("aria-describedby");
}

// ---------------------------------------------------------------- 과목 시트

let sheetId = null;
// 분반 키 → 그 분반의 펼침과 입력 줄: wide = 편람에 시간이 있는 분반을 펼쳤다(수업 칩이 보인다), open = 입력 줄이 열려 있다,
// at = 고치는 칩 번호(더할 때는 -1), days·sh·sm·eh·em·b·room = 입력 줄의 값(요일은 하나), b0·room0 = 고치는 수업의 원래 건물과 호, error = "" | "time"
const edits = new Map();

function editState(key) {
  if (!edits.has(key)) edits.set(key, { wide: false, open: false, at: -1, days: [], sh: 9, sm: 0, eh: 10, em: 15, b: "", room: "", b0: "", room0: "", error: "" });
  return edits.get(key);
}

function openCourseSheet(id, opener) {
  sheetId = id;
  renderCourseSheet();
  openSheet($("course-sheet"), opener);
}

const sheetPick = () => state.picks.find((p) => p.id === sheetId);

/** 편람의 교과목명만: 우리 자료는 부제를 끝에 ' (부제)'로 붙여 둔다(ttwizard/parse_sugang.py). 부제 안에 괄호가 있어도 짝을 맞춰 뗀다.
 *  교과목명에 든 괄호('수영 1(평영)', 앞에 띄어쓰기가 없다)와 쌍점('대학 글쓰기 2: 과학기술글쓰기')은 이름의 일부라 그대로 둔다. */
function catalogName(name) {
  const s = String(name || "").trim();
  if (!s.endsWith(")")) return s;
  let depth = 0;
  for (let i = s.length - 1; i > 0; i--) {
    if (s[i] === ")") depth += 1;
    else if (s[i] === "(" && --depth === 0) return s[i - 1] === " " ? s.slice(0, i).trim() || s : s;
  }
  return s;
}

/**
 * 에브리타임에서 찾을 과목명: 우리가 붙인 부제 괄호를 빼고(catalogName), 쌍점이 있으면 그 앞까지만('대학 글쓰기 2: 과학기술글쓰기' → '대학 글쓰기 2').
 * 앞부분만 넣으면 찾아진다는 것은 사용자가 확인했다(10/5: '대학글쓰기 2' → '대학 글쓰기 2: …'. 띄어쓰기가 달라도 된다). 쌍점 뒤까지 넣은 긴 이름이 그대로
 * 찾아지는지는 확인하지 못했다(에브리타임은 프로그램으로 열지 않는다). 앞부분이 같은 강의가 여럿이면 결과가 길어지지만('고급영어: 산문'·'고급영어: 발표' …) 빈 화면보다 낫다
 */
function searchName(name) {
  const s = catalogName(name);
  const i = s.search(/[:：]/);
  const head = i > 0 ? s.slice(0, i).trim() : "";
  return head.length >= 2 ? head : s;
}

/**
 * 강의평(10/5 사용자: "강의 후기 보기 누르면 에브리타임 내에 수강평으로 넘어가게"): 에브리타임 강의실 검색 화면의 주소. 강의평은 거기서 강의를 한 번 더 눌러야 나온다
 * (에브리타임의 강의 번호를 편람에서 알 수 없어 바로 가지 못한다). 별점·후기는 가져오지 않는다(에브리타임 약관. 바깥 링크만 건다).
 * 주소에는 검색어 하나와 찾을 칸 하나만 넣을 수 있다. 늘 과목명으로 찾는다(10/22 밤 사용자: "그 강의평 연결은 과목 이름으로 통일하자". 교수가 여럿이면
 * 한 화면에서 견줄 수 있다. 교수가 한 사람이고 과목명으로 찾으면 결과가 긴 과목을 교수명으로 찾던 것은 뺐다)
 */
function reviewUrl(name) {
  return `https://everytime.kr/lecture/search?keyword=${encodeURIComponent(searchName(name))}&condition=name`;
}

function renderCourseSheet() {
  const p = sheetPick();
  if (!p) return;
  const c = state.byId.get(p.id);
  $("cs-title").textContent = c ? c.name : p.name || p.id;
  $("cs-meta").textContent = [p.id, c ? c.dept : p.dept, fmtCredit(c ? c.credit : p.credit)].filter(Boolean).join(" · ");
  $("cs-review").href = reviewUrl(c ? c.name : p.name || p.id); // 이번 자료에 없는 과목에도 둔다(과목명은 남아 있다)
  setCatalogLink($("cs-catalog"), p.id, "");
  const body = $("cs-body");
  if (!c) {
    body.replaceChildren(h("p", {}, "이번 학기 수강편람에 없는 과목이에요"));
    return;
  }
  setKids(body, [
    // 수강 제한 안내(123판): 분반 목록 머리 위, 보이는 분반 행에 태그나 비고 원문이 있을 때만
    limitNote(c.sections.map((s) => secLimit(s.courseId, s.no, state.semester))),
    h("div", { class: "list-head" },
      h("span", { id: "cs-count" }, secsOn(p, c)[1]),
      h("label", { class: "check" }, h("input", { type: "checkbox", id: "cs-all", "data-act": "all" }), "전체 선택")),
    h("ul", { class: "list secs" }, c.sections.map((s) => { const li = h("li", { class: "sec", "data-key": s.key }); fillSec(li, p, s); return li; })),
  ].filter(Boolean));
  refreshSheetHead();
}
/** 연 과목 시트의 분반 행과 수강 제한 안내만 다시(수강 제한 자료가 늦게 들어왔다. 목록과 스크롤 자리는 그대로) */
function refillCourseSecs() {
  const p = sheetPick(), c = p && state.byId.get(p.id), body = $("cs-body");
  if (!c || !body.querySelector(".list-head")) return;
  for (const li of body.querySelectorAll(".sec[data-key]")) {
    const s = c.sections.find((x) => x.key === li.dataset.key);
    if (s) fillSec(li, p, s);
  }
  const had = body.querySelector(".limit-note"), note = limitNote(c.sections.map((s) => secLimit(s.courseId, s.no, state.semester)));
  if (had && note) mergeInto(had, note); else if (had) had.remove(); else if (note) body.querySelector(".list-head").before(note);
}

/** 켠 분반 수와 목록 머리의 글 '분반 2/4' */
function secsOn(p, c) {
  const on = c.sections.filter((s) => !p.excluded.has(s.key)).length;
  return [on, srSlash(`분반 ${on}/${c.sections.length}`, `분반 ${c.sections.length}개 중 ${on}개`)];
}
function refreshSheetHead() {
  const p = sheetPick();
  const c = p && state.byId.get(p.id);
  if (!c || !$("cs-count")) return;
  const [on, count] = secsOn(p, c);
  setKids($("cs-count"), count);
  const all = $("cs-all");
  all.checked = on === c.sections.length;
  all.indeterminate = on > 0 && on < c.sections.length;
}

/** 수업 칩과 편람 값 줄의 글: '화·목 11:00~12:15 · 28동 303호'(같은 시각·장소의 요일은 한 묶음). 직접 고른 건물은 건물만('301동'). */
const groupText = (g) => `${daysLabel(g.days)} ${hm(g.start)}~${hm(g.end)} · ${roomLabel({ building: g.building, room: g.room })}`;

/**
 * 분반 행 하나: 체크박스와 001(이주훈) / 요일·시각 · 강의실 / 태그.
 * - 편람에 시간이 있는 분반은 행 끝의 펼침 화살표를 누르면 둘째 줄 대신 수업이 칩으로 놓인다(10/5 사용자: "이미 강의 시간이랑 강의 장소 지정되어 있어도
 *   바꿀 수 있게"). 칩을 누르면 그 수업을 고치는 입력 줄, ×는 빼기, 시간 추가는 더하기. 바꾼 분반은 접으면 '직접 입력', 펼치면 편람 값과 되돌리기.
 *   행의 다른 곳을 누르면 전처럼 분반이 켜지고 꺼진다(값 자리를 버튼으로 만들지 않았다: 켜고 끄기가 훨씬 잦다)
 * - 편람의 강의실이 미정인 수업은 전처럼 값 자리의 선택칸으로 건물을 고른다
 * - 편람에 시간이 없는 분반은 '시간 미정'과 시간 추가. 넣은 시간은 칩으로 늘 보인다(화살표 없음)
 * 입력 줄은 연 것 바로 아래에 둔다: 칩을 고칠 때는 칩 아래(시간 추가보다 위), 더할 때는 시간 추가 아래.
 */
function fillSec(li, p, s) {
  const on = !p.excluded.has(s.key);
  const st = editState(s.key);
  const hasCat = s.meetings.length > 0;
  const altered = isChanged(s); // 편람의 시간·장소를 바꿔 둔 분반
  const eff = effMeetings(s);
  const groups = meetingGroups(eff);
  const wide = hasCat && st.wide;
  // 추가 설정(공강 요일·점심시간) 때문에 쓰지 않는 분반: 체크는 켠 그대로 두고 끈 분반처럼 흐리게 한다(켠 것과 조건이 막은 것을 섞지 않는다)
  const rules = on ? activeRules() : null;
  const unit = [{ meetings: eff }];
  const out = !!rules && !meetsRules(unit, rules);
  li.className = on && !out ? "sec" : "sec off";
  const editId = `edit-${uid(s.key)}`;
  const adding = st.open && st.at < 0;
  const addButton = () => h("button", { type: "button", class: "btn-text small", "data-act": "add-time", "aria-expanded": String(adding), "aria-controls": adding ? editId : null },
    icon(I.plus, 16), "시간 추가");
  const when = (g) => `${daysLabel(g.days)} ${hm(g.start)}~${hm(g.end)}`;
  // 체크 칸의 이름이 행의 글 전부다: '001(교수), 월·수 11:00~12:15, 2동 110호', 태그는 맨 끝(srLine). 보이는 글은 숨기고, 시각도 그 칸의 label 로 두어 짚으면 체크 칸이 읽힌다
  const tick = `sc-${uid(s.key)}`, said = [];
  const pickOn = (cls, ...x) => h("label", { class: cls, for: tick, "aria-hidden": "true" }, ...x);

  // 태그는 둘까지: 추가 설정 때문에 쓰지 않는 까닭(흐린데 까닭이 안 보이면 안 되니 맨 앞) → 위험(수강 제한·학번 제한) → 주의(편람 바뀜은 시트를 닫으면 사라지니
  // 날짜 태그·폐강 대상보다 앞) → 중립(직접 입력, 수강반 제한). 수강 제한 태그 옆에는 그 단계의 대상 글, 태그를 못 단 제한은 비고 원문(디자인 121판)
  const lp = secLimitParts(secLimit(s.courseId, s.no, state.semester));
  const tags = [];
  if (out) {
    const byDay = !meetsRules(unit, { freeDays: rules.freeDays }), byLunch = !meetsRules(unit, { lunch: rules.lunch });
    tags.push(["", byDay && byLunch ? NONE_TAG.rules : byDay ? NONE_TAG.freeDays : NONE_TAG.lunch]);
  }
  if (lp.tag && lp.tag[0] === "danger") tags.push(lp.tag);
  if (catalogMoved(s)) tags.push(["warning", "편람 바뀜"]);
  if (lp.tag && lp.tag[0] === "warning") tags.push(lp.tag);
  if (s.status === "폐강대상") tags.push(["warning", "폐강 대상"]);

  const rows = [], extra = [];
  if (hasCat && !wide) {
    // 접힌 분반: 수업마다 한 줄. 편람의 강의실이 미정인 수업은 값 자리를 눌러 건물을 고른다(바꿔 둔 분반은 바꾼 값 그대로)
    const unknown = (g) => g.indices.filter((i) => !s.meetings[i].building);
    const pending = altered ? [] : groups.filter((g) => unknown(g).length);
    let manual = altered;
    for (const g of groups) {
      const pick = pending.includes(g), room = !pick ? roomLabel({ building: g.building, room: g.room }) : buildingLabel(g.building);
      said.push(when(g), room);
      if (!pick) {
        rows.push(pickOn("sec-when", h("span", {}, when(g)), h("span", {}, "·"), h("span", {}, room)));
        continue;
      }
      if (g.building) manual = true;
      rows.push(h("div", { class: "sec-when" }, pickOn(null, when(g)), pickOn(null, "·"),
        h("span", { class: "sec-value" }, h("span", { "aria-hidden": "true" }, room), icon(I.down, 16),
          srName(pending.length > 1 ? `${s.no} ${daysLabel(g.days)} 강의실` : `${s.no} 강의실`,
            buildingSelect(g.building, { id: `sv-${uid(s.key)}-${unknown(g)[0]}`, "data-act": "room", "data-idx": unknown(g).join(",") })))));
    }
    if (!groups.length) { said.push("시간 미정"); rows.push(pickOn("sec-when", h("span", {}, "시간 미정"))); } // 수업을 다 뺐다
    if (manual) tags.push(["", "직접 입력"]);
  } else {
    if (!groups.length && !hasCat) { said.push("시간 미정"); rows.push(h("div", { class: "sec-when" }, pickOn(null, "시간 미정"), addButton())); }
    if (groups.length) {
      extra.push(meetingChips(chipMeetings(eff), st, editId));
      if (st.open && st.at >= 0) extra.push(timeEditor(st, editId));
    }
    if (groups.length || hasCat) extra.push(h("div", { class: "sec-tools" }, addButton()));
    if (adding) extra.push(timeEditor(st, editId));
    // 바꾼 분반을 펼치면 맨 아래에 편람 값과 되돌리기(펼친 동안에는 직접 입력 태그 대신 이 줄이 알린다)
    if (altered) {
      extra.push(h("div", { class: "sec-orig" },
        h("span", {}, `편람 ${meetingGroups(s.meetings).map(groupText).join(", ")}`),
        h("button", { type: "button", class: "btn-text small", "data-act": "revert" }, "되돌리기")));
    }
  }
  if (lp.tag && !lp.tag[0]) tags.push(lp.tag);
  const shown = tags.slice(0, 2), note = lp.note && (!lp.tag || shown.includes(lp.tag)) ? lp.note : null;
  const noteId = note ? `st-${uid(s.key)}` : null; // 태그 옆 글은 체크 칸의 설명으로 잇는다
  setKids(li, [
    h("label", { class: "sec-pick" },
      srName(srLine(sectionLabel(s), said, shown.map(([, t]) => t)), h("input", { type: "checkbox", id: tick, checked: on, "data-act": "toggle", "aria-describedby": noteId })),
      h("span", { class: "sec-title", "aria-hidden": "true" }, s.no, h("span", { class: "prof" }, `(${instructorOf(s)})`))),
    hasCat ? h("button", { type: "button", class: "icon-btn sec-more", "data-act": "more", "aria-expanded": String(wide), "aria-label": `${sectionLabel(s)} 시간과 장소 바꾸기` }, icon(I.down, 20)) : null,
    ...rows, secTags(shown, note, noteId, tick), ...extra].filter(Boolean));
}

/** 수업 칩(10/23 사용자: 넣은 분반의 칩도 "요일별로 따로"): 수업 하나가 칩 하나다. 요일·시각 차례. 접힌 줄(sec-when)은 전처럼 같은 시각·장소를 한 줄로 묶는다 */
const chipMeetings = (ms) => ms.map((m) => ({ day: m.day, start: m.start, end: m.end, building: m.building || "", room: m.building ? m.room || "" : "" }))
  .sort((a, b) => a.day - b.day || a.start - b.start || a.end - b.end);
const chipText = (m) => `${DAY_KO[m.day]} ${hm(m.start)}~${hm(m.end)} · ${roomLabel({ building: m.building, room: m.room })}`;
const toGroups = (list) => list.map((m) => ({ days: [m.day], start: m.start, end: m.end, building: m.building, room: m.room }));
const sameMeeting = (a, b) => a.day === b.day && a.start === b.start && a.end === b.end && a.building === b.building && a.room === b.room;
function meetingChips(list, st, editId) {
  return h("div", { class: "chips" }, list.map((m, i) => {
    const text = chipText(m), editing = st.open && st.at === i;
    return h("span", { class: editing ? "chip is-editing" : "chip" },
      h("button", { type: "button", class: "chip-q", "data-act": "edit-chip", "data-i": String(i), "aria-expanded": String(editing), "aria-controls": editing ? editId : null,
        "aria-label": srLine(text, "바꾸기") }, h("span", {}, text)),
      h("button", { type: "button", class: "chip-x", "data-act": "del-chip", "data-i": String(i), "aria-label": srLine(text, "빼기") }, icon(I.x, 16)));
  }));
}

const TIME_BAD = "끝 시각이 시작보다 빨라요"; // 분반의 입력 줄과 직접 추가의 오류
/** 수업을 더하거나 고치는 입력 줄: 요일(월–토 가운데 하나), 시작·끝(시·분 선택, 24시간, 5분 단위), 건물(기본 미정)과 호실.
 *  누름 버튼 없이 고르는 대로 바로 들어간다(10/23 사용자: '바꾸기'를 눌러야 하는 줄 몰라 세 번 놓쳤다 → "걍 빼버려"). 더할 때는 요일을 고르는 순간 그 수업이 생기고
 *  그 칩을 고치는 줄이 된다. 호실은 건물을 고르면 나온다(10/23 사용자: 고른 건물의 호실이 안 보인다). type="time" 은 쓰지 않는다(AM/PM).
 *  끝 시각이 시작보다 빠르면 시각 줄 아래 '끝 시각이 시작보다 빨라요'이고 그동안은 반영하지 않는다 */
function timeEditor(st, id) {
  const errId = `${id}-err`;
  const sel = (key, from, to, step, label) => {
    const values = range(from, to, step);
    if (!values.includes(st[key])) values.push(st[key]); // 눈금 밖의 편람 값도 그대로 보인다
    const el = h("select", { class: "select", id: `${id}-${key}`, "data-edit": key }, values.sort((a, b) => a - b).map((v) => h("option", { value: String(v) }, pad2(v))));
    el.value = String(st[key]);
    if (st.error === "time" && (key === "eh" || key === "em")) tieError(el, errId);
    return srName(label, el);
  };
  const picker = buildingSelect(st.b, { class: "select", id: `${id}-b`, "data-edit": "b" });
  const room = st.b ? h("input", { class: "text-input room-input", type: "text", "data-edit": "room", value: st.room || "", maxlength: "12", autocomplete: "off",
    autocapitalize: "off", spellcheck: "false", enterkeyhint: "done", placeholder: "호실", "aria-label": "호실" }) : null;
  const error = (kind, text) => (st.error === kind ? h("p", { class: "error-line", id: errId }, text) : null);
  const colon = () => h("span", { "aria-hidden": "true" }, ":");
  return h("div", { class: "sec-edit", id },
    h("fieldset", {}, h("legend", { class: "sr-only" }, "요일"),
      h("div", { class: "days" }, range(0, st.days.includes(6) ? 6 : 5).map((d) => h("label", {},
        h("input", { type: "radio", name: `${id}-day`, value: String(d), checked: st.days.includes(d), "data-edit": "day", "aria-label": `${DAY_KO[d]}요일` }), DAY_KO[d])))),
    // 좁아서 한 줄에 안 들어가면 시작과 끝 사이에서만 줄을 바꾼다(09:00 ~ / 10:15)
    h("div", { class: "time-row" },
      h("span", { class: "time-part" }, sel("sh", 6, 23, 1, "시작 시"), colon(), sel("sm", 0, 55, 5, "시작 분"), h("span", { "aria-hidden": "true" }, "~")),
      h("span", { class: "time-part" }, sel("eh", 6, 23, 1, "끝 시"), colon(), sel("em", 0, 55, 5, "끝 분"))),
    error("time", TIME_BAD),
    h("div", { class: "place-row" }, srName("건물", picker), room));
}
/**
 * 입력 줄에서 바꾼 칸을 상태에 넣고, 반영할 수업 목록을 돌려준다(아직 반영할 수 없으면 null: 시각이 거꾸로이거나 더하는 중에 요일을 아직 안 골랐다).
 * 건물을 바꾸면 호실은 비운다(편람의 건물로 돌아오면 편람의 호실)
 */
function editedList(st, list, x) {
  const k = x.dataset.edit;
  if (k === "day") st.days = [Number(x.value)];
  else if (k === "b") { st.b = x.value; st.room = st.b && st.b === st.b0 ? st.room0 : ""; }
  else if (k === "room") st.room = x.value.trim().slice(0, 12);
  else st[k] = Number(x.value);
  const a = st.sh * 60 + st.sm, b = st.eh * 60 + st.em, had = st.error;
  st.error = b <= a ? "time" : "";
  if (st.error !== had) announce(st.error && TIME_BAD, "alert", RM_LATE); // 오류 줄은 끝 시각의 칸에만 이어져서, 시작 시각을 늦춰 생긴 오류는 이것이 읽는다. 풀리면 아직 읽지 않은 글을 거둔다
  if (st.error || !st.days.length) return null;
  const m = { day: st.days[0], start: a, end: b, building: st.b, room: st.b ? st.room || "" : "" };
  const next = list.slice();
  if (st.at >= 0) next[st.at] = m; else next.push(m);
  return { next, m };
}
/**
 * 반영한 뒤 입력 줄이 고칠 칩(st.at): 반영한 수업, 없으면 호실만 다른 수업(고친 값이 편람과 같아져 저장하지 않고 편람의 호실이 붙었다. 그 호실을 입력 줄에도).
 * 둘 다 없으면(같은 수업이 이미 있어 하나로 합쳐졌다 말고는 없다) 입력 줄을 닫는다
 */
function followChip(st, list, m) {
  let i = list.findIndex((x) => sameMeeting(x, m));
  if (i < 0) {
    i = list.findIndex((x) => x.day === m.day && x.start === m.start && x.end === m.end && x.building === m.building);
    if (i >= 0) Object.assign(st, { room: list[i].room, b0: list[i].building, room0: list[i].room });
  }
  st.at = i;
  if (i < 0) st.open = false;
}
/** 바꾼 칸에 다시 초점을 줄 선택자(입력 줄을 다시 그린 뒤) */
const editFocus = (x) => `[data-edit="${x.dataset.edit}"]${x.dataset.edit === "day" ? `[value="${x.value}"]` : ""}`;

function refillSec(li, focusSel) {
  const p = sheetPick();
  const c = p && state.byId.get(p.id);
  const s = c && c.sections.find((x) => x.key === li.dataset.key);
  if (!s) return;
  fillSec(li, p, s);
  if (focusSel) li.querySelector(focusSel)?.focus();
}

function sectionsChanged() {
  changed();
  refreshSheetHead();
  renderPicked();
}

$("cs-body").addEventListener("change", (e) => {
  const t = e.target;
  const p = sheetPick();
  const c = p && state.byId.get(p.id);
  if (!c) return;
  const li = t.closest(".sec");
  if (t.dataset.act === "all") {
    p.excluded = t.checked ? new Set() : new Set(c.sections.map((s) => s.key));
    sectionsChanged();
    for (const row of $("cs-body").querySelectorAll(".sec")) refillSec(row); // 흐림과 태그가 추가 설정에도 달려 있어 행을 다시 그린다
  } else if (t.dataset.act === "toggle") {
    if (t.checked) p.excluded.delete(li.dataset.key); else p.excluded.add(li.dataset.key);
    const had = li.contains(document.activeElement); // 체크박스를 눌렀거나 키보드로 바꿨으면 다시 그린 뒤에도 초점이 그 칸에 남는다
    sectionsChanged();
    refillSec(li, had ? 'input[data-act="toggle"]' : null);
  } else if (t.dataset.act === "room") {
    const key = li.dataset.key;
    const o = { ...(state.overrides[key] || {}) };
    const rooms = { ...(o.rooms || {}) };
    for (const i of t.dataset.idx.split(",")) { if (t.value) rooms[i] = t.value; else delete rooms[i]; }
    if (Object.keys(rooms).length) o.rooms = rooms; else delete o.rooms;
    if (o.rooms || o.meet) state.overrides[key] = o; else delete state.overrides[key];
    changed();
    renderPicked();
    refillSec(li, `select[data-idx="${t.dataset.idx}"]`);
  } else if (t.dataset.edit && t.dataset.edit !== "room") { // 호실은 아래 input 에서(치는 대로)
    const s = c.sections.find((x) => x.key === li.dataset.key);
    if (s) applySecEdit(li, s, t);
  }
});
/** 과목 시트의 입력 줄을 바로 반영한다(editedList). 반영하면 칩이 바뀐 자리를 찾아 그 칩의 입력 줄로 둔다 */
function applySecEdit(li, s, x, { light = false } = {}) {
  const st = editState(s.key);
  const r = editedList(st, chipMeetings(effMeetings(s)), x);
  if (r) {
    setOwn(s, toGroups(r.next));
    changed();
    renderPicked();
    followChip(st, chipMeetings(effMeetings(s)), r.m);
  }
  if (light && r && st.at >= 0) { relabelChip(li, st.at, chipMeetings(effMeetings(s))[st.at]); return; } // 호실을 치는 중: 다시 그리지 않는다(화상 키보드가 닫히지 않게)
  refillSec(li, editFocus(x));
}
/** 칩 하나의 글만 고친다(호실을 치는 동안) */
function relabelChip(li, i, m) {
  const b = li.querySelector(`.chip-q[data-i="${i}"]`), x = li.querySelector(`.chip-x[data-i="${i}"]`);
  if (!b || !m) return;
  const text = chipText(m);
  b.firstElementChild.textContent = text;
  b.setAttribute("aria-label", srLine(text, "바꾸기"));
  x?.setAttribute("aria-label", srLine(text, "빼기"));
}
$("cs-body").addEventListener("input", (e) => {
  const t = e.target;
  if (t.dataset.edit !== "room" || e.isComposing) return;
  const p = sheetPick(), c = p && state.byId.get(p.id), li = t.closest(".sec");
  const s = c && li && c.sections.find((x) => x.key === li.dataset.key);
  if (s) applySecEdit(li, s, t, { light: true });
});

$("cs-body").addEventListener("click", (e) => {
  const actEl = e.target.closest("[data-act]");
  const act = actEl && actEl.dataset.act;
  const li = e.target.closest(".sec");
  const p = sheetPick();
  const c = p && state.byId.get(p.id);
  const s = c && li && c.sections.find((x) => x.key === li.dataset.key);
  if (!s) return;
  const st = editState(s.key);
  const applied = () => { changed(); renderPicked(); };
  if (act === "more") {
    st.wide = !st.wide;
    if (!st.wide) { st.open = false; st.error = ""; }
    refillSec(li, '[data-act="more"]');
  } else if (act === "add-time") {
    // 더할 때는 요일을 비워 둔다(시각과 건물은 지난번 값, 호실은 빈칸). 요일을 고르면 생긴다
    Object.assign(st, { open: !(st.open && st.at < 0), at: -1, days: [], b0: "", room0: "", room: "", error: "" });
    refillSec(li, '[data-act="add-time"]');
  } else if (act === "edit-chip") {
    const i = Number(actEl.dataset.i), m = chipMeetings(effMeetings(s))[i];
    if (!m) return;
    if (st.open && st.at === i) Object.assign(st, { open: false, error: "" });
    else {
      Object.assign(st, { open: true, at: i, days: [m.day], sh: Math.floor(m.start / 60), sm: m.start % 60, eh: Math.floor(m.end / 60), em: m.end % 60,
        b: m.building, room: m.room, b0: m.building, room0: m.room, error: "" });
    }
    refillSec(li, `[data-act="edit-chip"][data-i="${i}"]`);
  } else if (act === "del-chip") {
    const list = chipMeetings(effMeetings(s));
    list.splice(Number(actEl.dataset.i), 1);
    setOwn(s, toGroups(list));
    Object.assign(st, { open: false, error: "" });
    applied();
    refillSec(li, '[data-act="add-time"]');
  } else if (act === "revert") { // 묻지 않고 편람 값으로(다시 바꾸면 된다)
    delete state.overrides[s.key];
    Object.assign(st, { open: false, error: "" });
    applied();
    refillSec(li, '[data-act="more"]');
  } else if (!e.target.closest("label, select, button, input, a, .sec-edit, .chips, .sec-tools, .sec-orig")) {
    // 행 어디를 눌러도 분반이 켜지고 꺼진다(강의실·시간을 넣는 자리와 펼침 화살표는 빼고)
    li.querySelector('input[data-act="toggle"]')?.click();
  }
});

/** 과목 시트를 닫았다: 편람 값이 달라진 것은 본 것으로 치고(그 뒤로는 '편람 바뀜'을 달지 않는다. 또 달라지면 다시 단다), 펼친 분반과 입력 줄은 접는다. */
function courseSheetClosed() {
  for (const st of edits.values()) Object.assign(st, { wide: false, open: false, error: "" });
  const p = sheetPick();
  const c = p && state.byId.get(p.id);
  if (!c) return;
  let seen = false;
  for (const s of c.sections) {
    if (!catalogMoved(s)) continue;
    state.overrides[s.key].base = sigOf(s.meetings);
    seen = true;
  }
  if (seen) { saveOverrides(); renderPicked(); }
}

// ---------------------------------------------------------------- 시트 (과목, 추가 설정, 이동시간 계산 방법, 홈 화면에 추가, 묻는 시트)

/** 열린 시트 가운데 맨 위 것(시트 위에 띄운 팝업은 index.html 에서 그 시트보다 뒤에 있다) */
function topSheet() {
  const open = document.querySelectorAll("dialog[open]");
  return open[open.length - 1] || null;
}
/** 시트·팝업을 연다. 다른 시트는 닫는다(시트 위에 시트를 띄우지 않는다). over 면 연 시트를 그대로 두고 그 위에 띄운다: 시간표 목록 위의 시간표 메뉴·새 시간표 팝업
 *  (10/30 오후 사용자: "첫번째 창이 두번째 창 위로 올라오게 만들어줘. … 두번째 창 없애고 첫번째 창만 남기지 말고") */
function openSheet(d, opener, { over = false } = {}) {
  if (!over) for (const x of document.querySelectorAll("dialog[open]")) x.close();
  d.returnTo = opener || document.activeElement;
  d.style.transform = d.style.margin = "";
  d.showModal();
  // 처음 초점은 제목이다(index.html 의 autofocus. 첫 버튼에 두면 톡백이 긴 시트에서 제목을 건너뛰고 [닫기]부터 읽는다. QA 12/25). 제목에는 테두리가 없고(style.css), 제목이 아닌 것도 글쇠로
  // 열지 않았으면 그리지 않는다. 그대로 두면 사파리는 손가락으로 연 시트마다, 크롬은 아직 누른 적이 없는 화면(위젯, 알림, 주소로 열었다)에서 그린다
  const at = document.activeElement;
  if (!byKeys && at !== d && d.contains(at) && at.matches(":focus-visible") && !typingField(at)) focusTo(at);
  d.scrollTop = 0;
  d.classList.remove("is-scrolled");
  // 추가 설정 시트는 조합이 없어지면 머리에 오류 줄이 생긴다. 가운데 대화상자(폭 600px부터)는 높이가 달라지면 위아래로 반씩 움직이므로,
  // 열 때의 아래 끝을 붙잡아 둔다: 폰의 아래 시트처럼 위쪽만 늘어나고 누르던 칸은 제자리다
  if (d.id === "rules-sheet" && matchMedia("(min-width: 37.5em)").matches) {
    d.style.margin = `auto auto max(5dvh, calc(50dvh - ${d.getBoundingClientRect().height / 2}px))`;
  }
}

/** 마지막에 쓴 것이 글쇠인가(손가락이나 마우스로 누르면 아니다). 글자 칸에서는 Tab 과 Esc 만 센다: 폰의 화면 키보드로 글자를 치거나 완료를 눌러도 글쇠로 온다. Alt+Tab 같은 것은 세지 않는다 */
let byKeys = false;
document.addEventListener("pointerdown", () => { byKeys = false; }, true);
document.addEventListener("keydown", (e) => {
  if (!e.altKey && !e.ctrlKey && !e.metaKey && (!typingField(e.target) || e.key === "Tab" || e.key === "Escape")) byKeys = true;
}, true);
/** 초점을 준다. 글쇠로 쓰는 중이 아니면 테두리 없이(글자 칸에 줄 때는 그대로): 글자 칸은 늘 :focus-visible 이라, 화면 키보드의 완료로 창을 닫거나 글자를 치다가 뒤로 가면
 *  돌려주는 초점에도 테두리가 따라온다(QA 12/18). 브라우저가 먼저 테두리와 함께 준 것은 다시 줘도 그대로라 뗐다가 준다 */
function focusTo(el) {
  if (!el) return false;
  const ring = byKeys || typingField(el);
  if (!ring && el.matches(":focus-visible")) el.blur();
  el.focus(ring ? { preventScroll: true } : { preventScroll: true, focusVisible: false });
  return true;
}

/** 완료·닫기, 바깥 누르기, 아래로 끌기: 200ms 에 내려가며 닫힌다. Esc·Android 뒤로 가기(cancel)는 브라우저가 바로 닫는다. */
function closeSheet(d) {
  if (!d || !d.open || d.closing) return; // d 가 없으면(스낵바 [다시 시도]로 다시 저장할 때) 닫을 시트가 없다
  if (reduceMotion.matches || !d.animate) { d.close(); return; }
  d.closing = true;
  // 묻는 팝업은 어느 폭에서나 가운데, 폰의 과목 추가 시트는 600~679px 에서도 아래 시트
  const bottom = d === addSheet || (!d.classList.contains("ask") && !matchMedia("(min-width: 37.5em)").matches);
  const opts = { duration: 200, easing: "cubic-bezier(0.3, 0, 0.8, 0.15)", fill: "forwards" }; // dur-exit, ease-exit
  const from = d.style.transform || "translateY(0)";
  const anims = [d.animate([{ transform: from, opacity: 1 }, { transform: bottom ? "translateY(100%)" : "translateY(16px)", opacity: bottom ? 1 : 0 }], opts)];
  try { anims.push(d.animate([{ opacity: 1 }, { opacity: 0 }], { ...opts, pseudoElement: "::backdrop" })); } catch { /* 안 되는 브라우저는 바탕이 바로 사라진다 */ }
  anims[0].finished.catch(() => null).then(() => {
    d.close();
    for (const a of anims) a.cancel();
    d.style.transform = "";
    d.closing = false;
  });
}

function enableSheetDrag(d) {
  const head = d.querySelector(".sheet-head");
  let y0 = null, t0 = 0, dy = 0, dragging = false, pid = null;
  head.addEventListener("pointerdown", (e) => {
    if ((e.pointerType === "mouse" && e.button !== 0) || matchMedia("(min-width: 37.5em)").matches || d.classList.contains("ask")) return; // 가운데 대화상자·팝업은 끌지 않는다
    y0 = e.clientY; t0 = e.timeStamp; dy = 0; dragging = false; pid = e.pointerId;
  });
  head.addEventListener("pointermove", (e) => {
    if (y0 === null || e.pointerId !== pid) return;
    dy = Math.max(0, e.clientY - y0);
    if (!dragging && dy > 8) { dragging = true; head.setPointerCapture(pid); }
    if (dragging) d.style.transform = `translateY(${dy}px)`;
  });
  const end = (e) => {
    if (y0 === null || e.pointerId !== pid) return;
    y0 = null;
    if (!dragging) return;
    const speed = dy / Math.max(1, e.timeStamp - t0);
    if (dy > 96 || (dy > 32 && speed > 0.5)) closeSheet(d);
    else if (d.animate && !reduceMotion.matches) {
      d.animate([{ transform: d.style.transform }, { transform: "translateY(0)" }], { duration: 200, easing: "cubic-bezier(0.2, 0, 0, 1)" });
      d.style.transform = "";
    } else d.style.transform = "";
  };
  head.addEventListener("pointerup", end);
  head.addEventListener("pointercancel", end);
}

// 시트 머리는 위에 붙어 있다(sticky). 키보드로 거슬러 올라올 때 초점 받은 것이 그 밑에 가리지 않게 머리 높이 + 8px(초점 테두리 몫)만큼 스크롤 여백을 둔다
// (WCAG 2.2 SC 2.4.11, 기법 C43). 머리 높이는 과목명 줄 수, 글자 크기, 추가 설정 시트의 오류 줄에 따라 달라서 재어서 넣는다(아래쪽 8px 은 style.css).
// 영역이 나뉜 과목 고르기 시트(274판)는 편 영역의 머리(.rm-ah)도 그 아래에 붙어서 그 높이까지 더하고, 붙을 자리를 --sheet-head 로 준다
const sheetHeads = new ResizeObserver((entries) => {
  for (const { target } of entries) {
    const d = target.parentElement, high = target.getBoundingClientRect().height;
    d.style.setProperty("--sheet-head", `${high}px`);
    d.style.scrollPaddingTop = `${Math.ceil(high) + Math.max(0, ...Array.from(d.querySelectorAll(".rm-ah"), (b) => b.offsetHeight)) + 8}px`;
  }
});
/** 시트 하나에 닫기·바깥 누르기·닫힐 때 초점 돌리기·붙은 머리 선·끌어 닫기를 붙인다(index.html 의 시트들과, 나중에 만드는 개발자 메뉴 시트) */
function wireSheet(d) {
  d.addEventListener("click", (e) => { if (d.closing) e.stopImmediatePropagation(); }, true); // 닫히는 0.2초 동안의 누름은 세지 않는다: 추가를 빨리 두 번 누르면 둘이 들어갔다
  d.addEventListener("click", (e) => {
    if (e.target.closest("[data-close]")) { closeSheet(d); return; }
    if (e.target === d && d !== addSheet && d.getAttribute("closedby") !== "none") { // 바깥(::backdrop) 누르기. 폰의 과목 추가 시트는 바깥이 시간표를 보는 자리라 닫지 않는다
      const r = d.getBoundingClientRect();
      if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) closeSheet(d);
    }
  });
  d.addEventListener("close", () => {
    if (d.open || (d === addSheet && addConverting)) return; // 닫힌 뒤 바로 다시 열었다, 과목 추가 시트가 넓은 화면의 칸으로 옮겨 갔다(초점은 그 칸에)
    const opener = d.returnTo;
    d.returnTo = null;
    if (opener) opener.getClientRects(); // 배치를 새로 잰다: 사파리 엔진은 방금 새로 그린 단추면 닫힌 시트가 아직 뒤를 막고 있다고 보고 초점을 주지 않는다(아무것도 초점이 없을 때 뜬 켤 때 알림에서 온 길)
    const live = d.querySelector("[data-live]");
    if (live) live.textContent = ""; // 다음에 열 때 지난 알림이 다시 읽히지 않게
    const id = sheetId;
    if (d.id === "course-sheet") { courseSheetClosed(); sheetId = null; }
    if (d.id === "item-sheet") itemSheetClosed();
    // 연 요소로 초점을 돌린다. 그사이 사라졌으면(다시 그린 과목 행, 원인이 풀려 숨은 오류 줄 옆 '추가 설정') 그 자리를 잇는 것으로
    const key = d.id === "item-sheet" ? itemSheet.key : d.id === "custom-sheet" ? custom.key : "";
    // 내 시간표의 항목 시트는 연 행(또는 격자의 칸)을 다시 그렸으면 같은 항목의 것으로, 항목을 뺐으면 '과목 추가'로
    const sel = !key ? "" : opener && opener.dataset.key ? `#wk [data-key="${CSS.escape(key)}"]` : `#items [data-item="${CSS.escape(key)}"]`;
    const again = (...sels) => sels.some((x) => x && focusTo(document.querySelector(x)));
    if (opener && opener.isConnected && !opener.closest("[hidden]")) focusTo(opener);
    else if (d.id === "course-sheet") { if (focusRow(id, ".course-hit")) focusTo(document.activeElement); }
    else if (d.id === "rules-sheet") focusTo($("open-rules"));
    else if (d.id === "item-sheet" || d.id === "custom-sheet") again(sel, '#items [data-add="course"]');
    else if (d === addSheet) again('#items [data-add="course"]'); // 넣고 빼는 동안 항목 목록을 다시 그렸다
    // 보는 동안 졸업 요건 탭을 다시 그렸다(gradRefresh, 요건 시트의 체크): 로드맵의 공유, 학기 이름, 자리 칸(체크해서 그 자리가 없어졌으면 그 학기 이름으로). 로드맵을 크게 보는 중이면 판은 #view-rmap 에 있다
    else if (opener && opener.dataset.gk) again(`:is(#grad-body, #view-rmap) [data-gk="${CSS.escape(opener.dataset.gk)}"]`, opener.dataset.rmid ? `.rm-heads [data-rmterm="${opener.dataset.gk.split(":")[1]}"]` : "");
  });
  // 내용이 붙어 있는 머리 밑으로 올라가 있는 동안 머리 아래에 선을 긋는다(잘린 글자가 머리의 글자에 붙어 보이지 않게). 맨 위에서는 없다
  d.addEventListener("scroll", () => d.classList.toggle("is-scrolled", d.scrollTop > 0), { passive: true });
  if (d !== addSheet) enableSheetDrag(d); // 과목 추가 시트는 55%·90% 두 높이라 따로(아래 '폰의 과목 추가 시트')
  const head = d.querySelector(":scope > .sheet-head");
  if (head) sheetHeads.observe(head);
}
for (const d of document.querySelectorAll("dialog.sheet")) wireSheet(d);

// ---------------------------------------------------------------- 조건

const segItem = (name, value, label, checked) => h("label", {}, h("input", { type: "radio", name, value, checked }), label);

// 출발과 도착 세그먼트(12/1 사용자 '이거 너무 빽빽한데'(정문, 기숙사, 행정관 정류장, 다른 건물 넷), '그냥 행정관이 60동이니까 행정관만 남겨놔도 될 듯', '정문을 빼버리자',
// '정문은 다른 건물에서 보이도록'): 세그먼트는 출발 후보(campus.json homes) 차례에서 정문을 뺀 것(기숙사, 행정관) + 다른 건물이고, 정문은 다른 건물 선택칸의 맨 위.
// 세그먼트 이름만 짧게 쓴다(SEG_NAME: 행정관 정류장 → 행정관). 지도, 핀 글, 출발·도착 글은 자료 이름 그대로(hubName, placeLabel)
const SEG_OFF = new Set(["GATE"]), SEG_NAME = { STOP60: "행정관" };
const segHomes = () => (state.campus.homes || []).filter(([b]) => !SEG_OFF.has(b));
/** 다른 건물 선택칸: 세그먼트에서 뺀 출발 후보(정문)가 맨 위, 그 아래 강의 건물(buildingOptions). [[건물, 이름]] */
const otherOptions = () => [...(state.campus.homes || []).filter(([b]) => SEG_OFF.has(b)).map(([b]) => [b, placeLabel(b)]), ...buildingOptions()];

/** 출발·도착이 어느 세그먼트인지: 기숙사 동이면 'dorm'(동은 아래 선택칸에서), 세그먼트에 있는 출발 후보(행정관 정류장)면 그 건물, 나머지(정문 포함)는 'other'. */
function homeSeg(b) {
  if (isDorm(b)) return "dorm";
  return segHomes().some(([x]) => x === b) ? b : "other";
}

/** 세그먼트 아래 선택칸은 한 자리다(10/2 디자인): '기숙사'면 동(이름 '기숙사 동'), '다른 건물'이면 정문과 건물(이름 '건물'), '행정관'이면 없다.
 *  세그먼트 라디오는 다시 그리지 않아서, 선택칸이 나타나거나 바뀌어도 초점은 고른 라디오에 남는다. */
function syncHomeSelect() {
  const seg = homeSeg(state.home), sel = $("home-select");
  const kind = seg === "dorm" ? (dormOptions().length > 1 ? "dorm" : "") : seg === "other" ? "other" : "";
  if (kind && sel.dataset.kind !== kind) {
    sel.replaceChildren(...(kind === "dorm" ? dormOptions() : otherOptions()).map(([b, text]) => h("option", { value: b }, text)));
    $("home-select-l").textContent = kind === "dorm" ? "기숙사 동" : "건물";
    sel.dataset.kind = kind;
  }
  sel.hidden = !kind;
  if (kind) sel.value = state.home;
}

function renderSettings() {
  const seg = homeSeg(state.home);
  // 세그먼트는 자료의 출발 후보 차례에서 정문을 뺀 것(기숙사 | 행정관) + 다른 건물(위 SEG_OFF). 출발 후보의 기숙사(919A)가 기숙사 동 묶음의 세그먼트다
  $("home-seg").replaceChildren(
    ...segHomes().map(([b, label]) => { const v = isDorm(b) ? "dorm" : b; return segItem("home", v, SEG_NAME[b] || label, v === seg); }),
    segItem("home", "other", "다른 건물", seg === "other"));
  $("home-seg").hidden = false;
  delete $("home-select").dataset.kind; // 자료를 새로 받았으면 목록도 새로
  syncHomeSelect();
}

/** 출발·도착을 바꾼다. 기숙사 동과 다른 건물은 마지막에 고른 것을 따로 기억해, 세그먼트를 오가도 그대로다. */
function setHome(b) {
  cancelCompute();
  state.home = b;
  store.set("home", b);
  const seg = homeSeg(b);
  if (seg === "dorm") { state.homeDorm = b; store.set("homeDorm", b); }
  else if (seg === "other") { state.homeOther = b; store.set("homeOther", b); }
  dropExplore();
  syncHomeSelect();
}

$("home-seg").addEventListener("change", (e) => {
  const v = e.target.value;
  if (v === "dorm") {
    const first = (state.campus.homes || []).map(([b]) => b).find(isDorm); // 처음에는 자료의 기숙사 출발 후보(919A동)
    setHome(dormOptions().some(([b]) => b === state.homeDorm) ? state.homeDorm : first);
  } else if (v === "other") {
    const opts = otherOptions().map(([b]) => b); // 처음에는 맨 위 정문
    setHome(opts.includes(state.homeOther) ? state.homeOther : opts[0]);
  } else setHome(v);
});
$("home-select").addEventListener("change", (e) => setHome(e.target.value));
// 웹 개발자 메뉴의 이동시간(내부 시험, 이 탭만): 평지면 경사 없이 초속 1.1m. 스토어 앱에는 개발자 메뉴가 없다
let devFlat = (() => { try { return sessionStorage.getItem("ttw.devFlat") === "1"; } catch { return false; } })();
function pickDevMode(v) {
  devFlat = v === "flat";
  try { if (devFlat) sessionStorage.setItem("ttw.devFlat", "1"); else sessionStorage.removeItem("ttw.devFlat"); } catch { /* 이 탭에서만 */ }
  if (!state.campus) return;
  cancelCompute();
  state.mode = state.campus.slope && !devFlat ? "slope" : "flat";
  dropExplore();
}

// ---------------------------------------------------------------- 추가 설정 (공강 요일·점심시간)
// 조건 카드 맨 아래의 '추가 설정' 행을 누르면 시트가 열린다(10/5 사용자: "추가 설정 탭 하나 만들어서 공강 요일 고르는 옵션이랑 점심시간 지정하는
// 옵션도 넣어줘". 자리는 디자인의 세 안을 그림으로 보고 골랐다). 건 조건은 행 오른쪽과 결과 화면 조건 줄에 짧게 쓴다('금 공강 · 점심 60분').
// 엔진에는 rules = {freeDays: [요일(0 = 월)], lunch: {start, end, minutes}} 로 넘긴다(engine.js '조건'). 둘 다 꼭 지키는 조건이라 어기는 조합은 아예 빠진다.
// state.rules = {freeDays, lunch(없음이면 null), win(점심을 껐다 켜도 남는 시간대)}. 담은 과목처럼 학기마다 따로 기억한다
// (공강 요일은 그 학기 과목에 달린 것이라, 새 학기에 남아 있으면 까닭 모르게 조합이 준다)

function readRules(sem) {
  const r = store.get(semKey("rules", sem), null) || {};
  const win = (w) => !!w && [w.start, w.end].every((x) => Number.isInteger(x) && x % LUNCH_STEP === 0)
    && w.start >= LUNCH_FROM && w.start <= LUNCH_TO - 60 && w.end >= LUNCH_FROM + 60 && w.end <= LUNCH_TO && w.end > w.start;
  const lunch = win(r.lunch) && LUNCH_MINS.includes(r.lunch.minutes) && r.lunch.end - r.lunch.start >= r.lunch.minutes
    ? { start: r.lunch.start, end: r.lunch.end, minutes: r.lunch.minutes } : null;
  return {
    freeDays: Array.isArray(r.freeDays) ? [...new Set(r.freeDays.filter((d) => Number.isInteger(d) && d >= 0 && d < 7))].sort((a, b) => a - b) : [],
    lunch,
    win: lunch ? { start: lunch.start, end: lunch.end } : win(r.win) ? { start: r.win.start, end: r.win.end } : { ...LUNCH_WIN },
  };
}
function saveRules() {
  const r = state.rules;
  if (r.freeDays.length || r.lunch || r.win.start !== LUNCH_WIN.start || r.win.end !== LUNCH_WIN.end) store.set(semKey("rules"), r);
  else store.del(semKey("rules")); // 건 것이 없고 시간대도 처음 값이면 남기지 않는다
  keptSeen("rules");
}

/** 엔진에 넘기는 조건. 건 것이 없으면 null(결과는 조건이 없을 때와 같다). */
function activeRules(r = state.rules) {
  if (!r.freeDays.length && !r.lunch) return null;
  return { freeDays: [...r.freeDays], lunch: r.lunch ? { ...r.lunch } : null };
}

/** 건 조건을 짧게: ['금 공강', '점심 60분']. 요일은 붙여 쓰고('월금 공강', '월화수목 등교'와 짝), 시간대를 통째로 비우면 '점심 12:00~13:00'. */
function rulesParts(rules) {
  const out = [];
  if (!rules) return out;
  if (rules.freeDays && rules.freeDays.length) out.push(`${[...rules.freeDays].sort((a, b) => a - b).map((d) => DAY_KO[d]).join("")} 공강`);
  const l = rules.lunch;
  if (l) out.push(l.minutes >= l.end - l.start ? `점심 ${hm(l.start)}~${hm(l.end)}` : `점심 ${l.minutes}분`);
  return out;
}

/** 덩이(글이나, 굵은 글자가 섞인 것)를 ' · '로 잇되 줄은 덩이 사이, 가운뎃점 앞에서만 바꾼다(줄 끝에 점이 남지 않게 점을 뒤 덩이에 붙인다. 덩이 하나가 줄보다 길 때만 그 안에서 바뀐다: style.css 의 .nw). */
const dotted = (parts) => parts.flatMap((t, i) => (i ? [" ", h("span", { class: "nw" }, typeof t === "string" ? `· ${t}` : ["· ", t])] : [h("span", { class: "nw" }, t)]));

/** 고를 수 있는 공강 요일: 월–금, 그리고 켠 분반에 토·일 수업이 있거나 이미 골라 둔 요일(결과 화면 요일 탭과 같은 기준). */
function ruleDays() {
  const days = new Set([0, 1, 2, 3, 4, ...state.rules.freeDays]);
  for (const p of state.picks) {
    for (const s of (state.byId.get(p.id) || { sections: [] }).sections) {
      if (!p.excluded.has(s.key)) for (const m of effMeetings(s)) days.add(m.day);
    }
  }
  return [...days].sort((a, b) => a - b);
}

/** 추가 설정 때문에 조합이 없으면 그 까닭(freeDays·lunch·rules), 아니면 "". */
const rulesCause = () => (state.errors.general && state.errors.general.rules ? state.errors.cause : "");

/** 시트의 칸을 만든다(열 때 한 번). 그 뒤로는 값만 맞춘다(syncRules): 칸을 다시 만들지 않아 초점과 자리가 그대로다. */
function renderRulesSheet() {
  const r = state.rules;
  const opts = (from, to) => range(from, to, LUNCH_STEP).map((m) => h("option", { value: String(m) }, hm(m)));
  const mins = r.lunch ? r.lunch.minutes : 0;
  $("rules-body").replaceChildren(
    h("fieldset", { id: "rules-days" }, h("legend", { class: "field-label" }, "공강 요일"),
      h("div", { class: "days" }, ruleDays().map((d) => h("label", {},
        h("input", { type: "checkbox", value: String(d), checked: r.freeDays.includes(d), "data-rule": "day", "aria-label": `${DAY_KO[d]}요일` }), DAY_KO[d])))),
    h("fieldset", { id: "rules-lunch" }, h("legend", { class: "field-label" }, "점심시간"),
      h("div", { class: "seg" }, [0, ...LUNCH_MINS].map((v) => h("label", {},
        h("input", { type: "radio", name: "lunch", value: String(v), checked: v === mins, "data-rule": "lunch" }), v ? `${v}분` : "없음"))),
      // 시간대 줄: 없음일 때도 자리는 남긴다(아래에서 올라온 시트라 줄이 생기면 누르던 세그먼트가 손가락 밑에서 밀린다). 좁으면 시작과 끝 사이에서만 줄을 바꾼다
      h("div", { class: "time-row lunch-win", id: "lunch-win" },
        h("span", { class: "time-part" }, srName("점심시간대 시작", h("select", { class: "select", id: "lunch-start", "data-rule": "start" }, opts(LUNCH_FROM, LUNCH_TO - 60))), h("span", { "aria-hidden": "true" }, "~")),
        h("span", { class: "time-part" }, srName("점심시간대 끝", h("select", { class: "select", id: "lunch-end", "data-rule": "end" }, opts(LUNCH_FROM + 60, LUNCH_TO))), h("span", {}, "사이")))));
  syncRules();
}

/** 건 조건을 화면에 맞춘다: 조건 카드의 행, 열려 있는 시트의 시간대 줄과 머리의 오류 줄. */
function syncRules() {
  const r = state.rules;
  // 조건은 학기 몫이라 학기를 알기 전(처음 자료를 받는 중, 받지 못했을 때)에는 행을 두지 않는다: 눌러도 열 수 없는 행이 보이지 않게
  $("open-rules").hidden = !state.semester;
  const ruleParts = rulesParts(activeRules());
  $("rules-sum").replaceChildren(...dotted(ruleParts));
  $("rules-hint").hidden = ruleParts.length > 0; // 정한 것이 없을 때만 '공강 · 점심시간'(무엇을 정하는 곳인지)
  $("open-rules").setAttribute("aria-label", srLine("추가 설정", ruleParts.length ? ruleParts : $("rules-hint").textContent)); // 버튼 이름에는 가운뎃점을 두지 않는다(디자인 247판)
  // 조합이 없는 까닭이 추가 설정이면 시트 머리(제목 아래)에도 같은 오류 줄을 두고 까닭인 칸에 잇는다. 머리에 두면 줄이 생겨도 그 아래의 칸은 제자리다.
  // 시간이 겹쳐서 없을 때는 두지 않는다(까닭이 이 시트에 없다)
  const cause = rulesCause(), err = $("rules-error");
  err.textContent = cause ? state.errors.general.text : "";
  err.hidden = !cause;
  const win = $("lunch-win");
  if (!win) return; // 시트를 아직 연 적이 없다
  const tie = (id, on) => { if (on) $(id).setAttribute("aria-describedby", "rules-error"); else $(id).removeAttribute("aria-describedby"); };
  tie("rules-days", cause === "freeDays" || cause === "rules");
  tie("rules-lunch", cause === "lunch" || cause === "rules");
  win.classList.toggle("is-off", !r.lunch);
  const w = r.lunch || r.win;
  $("lunch-start").value = String(w.start);
  $("lunch-end").value = String(w.end);
}

/** 조건이 바뀌었다: 저장하고, 만들어 둔 결과를 지우고, 조합이 있는지 그 자리에서 다시 본다. 새로 막히게 됐거나 까닭이 달라졌으면 시트 안의 알림 영역으로 읽는다. */
function rulesChanged() {
  const before = rulesCause() ? state.errors.general.text : "";
  saveRules();
  cancelCompute();
  clearErrors();
  dropExplore();
  checkOverlap();
  syncRules();
  renderPicked();
  const now = rulesCause() ? state.errors.general.text : "";
  if (now && now !== before) announce(now, "alert");
}

$("rules-body").addEventListener("change", (e) => {
  const t = e.target, k = t.dataset.rule, r = state.rules;
  if (!k) return;
  if (k === "day") {
    const d = Number(t.value);
    r.freeDays = t.checked ? [...new Set([...r.freeDays, d])].sort((a, b) => a - b) : r.freeDays.filter((x) => x !== d);
  } else if (k === "lunch") {
    const m = Number(t.value);
    if (!m) r.lunch = null; // 시간대(r.win)는 남는다
    else {
      let { start, end } = r.win;
      if (end - start < m) { end = Math.min(LUNCH_TO, start + m); start = end - m; } // 시간대가 고른 길이보다 짧으면 끝을 늘린다(끝이 15:00 에 걸리면 시작을 당긴다)
      r.win = { start, end };
      r.lunch = { start, end, minutes: m };
    }
  } else if (r.lunch) { // 시간대의 시작·끝. 고른 길이보다 짧아지면 다른 쪽 끝을 밀어 맞춘다(오류 줄 없이)
    const m = r.lunch.minutes;
    let start = k === "start" ? Number(t.value) : r.lunch.start, end = k === "end" ? Number(t.value) : r.lunch.end;
    if (end - start < m) {
      if (k === "start") { end = Math.min(LUNCH_TO, start + m); start = end - m; }
      else { start = Math.max(LUNCH_FROM, end - m); end = start + m; }
    }
    r.win = { start, end };
    r.lunch = { start, end, minutes: m };
  }
  rulesChanged();
});

// 열 때 칸을 새로 만든다: 닫혀 있는 동안 과목·분반이 바뀌어 요일 칸(토·일)과 오류 줄이 달라졌을 수 있다
function openRules(e) {
  if (!state.semester) return; // 학기를 아직 모른다(행은 감춰 둔다: syncRules)
  renderRulesSheet();
  openSheet($("rules-sheet"), e.currentTarget);
}
$("open-rules").addEventListener("click", openRules);
$("picked-rules").addEventListener("click", openRules); // 오류 줄 옆의 '추가 설정'

// ---------------------------------------------------------------- 시간표 만들기

function travelFor(mode) {
  if (!state.travel[mode]) state.travel[mode] = TravelMatrix.fromCampus(state.campus, mode);
  return state.travel[mode];
}

/** 시간·건물이 모두 같은 분반은 동선이 같으므로 하나로 묶어 탐색하고, 나머지는 '같은 시간·건물' 분반으로 보여 준다. */
function groupSections(sections) {
  const groups = new Map();
  for (const s of sections) {
    const sig = s.meetings.map((m) => `${m.day},${m.start},${m.end},${m.building}`).sort().join(";");
    if (!groups.has(sig)) groups.set(sig, { ...s, twins: [] });
    else groups.get(sig).twins.push(s);
  }
  return [...groups.values()];
}

/** 계산할 과목(켠 분반, 직접 넣은 강의실·시간 반영). 자료에 없는 과목은 빠진다. */
function collectCourses() {
  const courses = [], noSections = [];
  for (const p of state.picks) {
    const c = state.byId.get(p.id);
    if (!c) continue;
    const chosen = c.sections.filter((s) => !p.excluded.has(s.key)).map((s) => ({ ...s, meetings: effMeetings(s) }));
    if (!chosen.length) { noSections.push(c.id); continue; }
    courses.push({ ...c, sections: groupSections(chosen) });
  }
  return { courses, noSections };
}

const estimate = (courses) => courses.reduce((n, c) => n * c.sections.length, 1);

// ---------------------------------------------------------------- 탐색 워커
// 계산은 Web Worker(js/search-worker.js, 백엔드 몫)에서 돌려 화면이 멈추지 않게 한다. 워커를 못 쓰면 화면 스레드에서 돈다.
// 워커 → 화면: progress(0.2초마다), result, conflict(조합을 막는 과목과 까닭 cause), error. 취소는 terminate 후 새 워커
let worker = null, workerHasCampus = false, workerBroken = false, searchId = 0, pending = null;
class Cancelled extends Error {}

function stopWorker() {
  if (worker) worker.terminate();
  worker = null;
  workerHasCampus = false;
}

function startWorker() {
  if (worker || workerBroken || typeof Worker === "undefined") return worker;
  try {
    worker = new Worker(new URL("./search-worker.js", import.meta.url), { type: "module" });
  } catch {
    workerBroken = true;
    return null;
  }
  workerHasCampus = false;
  worker.onmessage = (e) => {
    const m = e.data || {};
    if (!pending || m.id !== pending.id) return;
    if (m.type === "progress") pending.onProgress(m.done, m.ms);
    else if (m.type === "result") settle({ ranked: m.ranked, stats: m.stats, total: m.total || null });
    else if (m.type === "conflict") settle({ ranked: [], conflict: m.courseIds || [], cause: m.cause || "overlap" });
    else if (m.type === "error") settle(null, new Error(m.message));
  };
  worker.onerror = (e) => { // 워커 파일을 못 읽었거나 모듈 워커를 모르는 브라우저: 화면 스레드에서 다시
    e.preventDefault();
    workerBroken = true;
    stopWorker();
    const p = pending;
    pending = null;
    if (!p) return;
    if (p.opts.spare) p.reject(new Error("worker")); // 미리 찾던 것은 버린다(화면 스레드에서 돌리면 누르지도 않았는데 화면이 멈춘다)
    else runHere(p.courses, p.opts).then(p.resolve, p.reject);
  };
  return worker;
}

function settle(value, error) {
  const p = pending;
  pending = null;
  if (!p) return;
  if (error) p.reject(error); else p.resolve(value);
}

/** 화면 스레드에서 탐색(워커를 못 쓸 때). 전체 조합 수도 워커와 같게: 찾은 게 topK 보다 적으면 그게 전부다. count: false 면 다시 세지 않는다. */
async function runHere(courses, { topK = TOP_K, home = state.home, mode = state.mode, rules = activeRules(), count = true } = {}) {
  const res = search(courses, travelFor(mode), home, { topK, rules });
  if (!res.ranked.length) {
    const why = whyNone(courses, rules) || { cause: "overlap", courseIds: [] };
    return { ranked: [], conflict: why.courseIds, cause: why.cause };
  }
  res.total = res.ranked.length < topK ? { count: res.ranked.length, exact: true } : count ? countFeasible(courses, { rules }) : null;
  return res;
}

/**
 * 탐색: {ranked, stats, total} 또는 조합이 없으면 {ranked: [], conflict: [과목 id], cause}. total = {count, exact}(전체 조합 수).
 * opts = {topK, home, mode, rules, count, spare}. rules 는 추가 설정(공강 요일·점심시간): 조건을 지키는 조합만 찾고 센다.
 * 이어 찾기는 결과를 만든 조건(home·mode·rules) 그대로 topK 만 키워 다시 부르고 전체 수는 다시 세지 않는다
 * (count: false. 달라는 것보다 적게 왔을 때만 total 이 온다). spare: 누르기 전에 미리 찾아 두는 탐색이라 워커가 없으면 하지 않는다.
 */
function compute(courses, onProgress, opts = {}) {
  const w = startWorker();
  if (!w) return opts.spare ? Promise.reject(new Error("worker")) : runHere(courses, opts);
  const { topK = TOP_K, home = state.home, mode = state.mode, rules = activeRules(), count = true } = opts;
  return new Promise((resolve, reject) => {
    const id = ++searchId;
    pending = { id, courses, opts, resolve, reject, onProgress };
    const msg = { type: "search", id, courses, home, mode, topK, rules };
    if (!count) msg.total = false;
    if (!workerHasCampus) { msg.campus = state.campus; workerHasCampus = true; }
    w.postMessage(msg);
  });
}

/** 계산 중이면 멈춘다(취소 버튼, 담은 과목·조건이 바뀜, 다른 화면으로 감). */
function cancelCompute() {
  const p = pending;
  if (!p) return;
  pending = null;
  stopWorker();
  p.reject(new Cancelled());
}

function updateRun() {
  if (!busy) $("run").disabled = !state.loaded || !state.picks.length;
}

/** 오류 줄을 띄운 뒤: 첫 오류로 스크롤하고 알림 영역으로 읽는다. */
function reportError(text) {
  const first = $("picked-list").querySelector(".c-error") || ($("picked-error").hidden ? null : $("picked-error"));
  if (first) first.scrollIntoView({ block: "center", behavior: reduceMotion.matches ? "auto" : "smooth" });
  announce(text, "alert");
}

/**
 * 버튼 안의 기다림(시간표 만들기, 후보 목록의 더 보기. 디자인 규칙 '상태와 피드백'): 500ms 가 지나도 안 끝나면 스피너와 글(text),
 * 10초를 넘을 것 같으면(누른 때부터 기다린 시간 + 남은 어림) 'text 42%'와 옆의 취소. 한번 뜬 스피너는 200ms 이상 둔다.
 * begin(heavy): heavy 면 화면 스레드에서 오래 계산할 것이라 스피너를 먼저 그린다(계산하는 동안에는 500ms 뒤에 그릴 수 없다).
 * end(keep): 기다림을 거둔다. keep 이면 한번 뜬 스피너를 200ms 채운 뒤에(취소했으면 바로)
 */
function busyButton(btn, cancel, { text, said, small = false }) {
  const t0 = performance.now();
  let shownAt = 0, long = false, timer = 0;
  const label = (s) => btn.replaceChildren(h("span", { class: small ? "spinner small" : "spinner", "aria-hidden": "true" }), s);
  const show = () => {
    if (shownAt) return;
    shownAt = performance.now();
    label(text);
    announce(said);
  };
  return {
    async begin(heavy) {
      if (heavy) { show(); await nextPaint(); } else timer = setTimeout(show, 500);
    },
    progress(done, ms) {
      if (!shownAt) return;
      const waited = performance.now() - t0, left = done > 0 ? ms / done - ms : Infinity;
      if (!long && (waited > 5000 || (ms > 1000 && waited + left > LONG_MS))) {
        long = true;
        cancel.hidden = false;
      }
      const pct = Math.min(99, Math.floor(done * 100));
      if (long && pct >= 1) label(`${text} ${pct}%`);
    },
    async end(keep) {
      clearTimeout(timer);
      const rest = shownAt && keep ? 200 - (performance.now() - shownAt) : 0;
      if (rest > 0) await sleep(rest);
    },
  };
}

let busy = false;
async function run() {
  if (busy || !state.loaded || !state.picks.length) return;
  clearErrors();
  const { courses: full, noSections } = collectCourses();
  state.errors.noSections = new Set(noSections);
  if (noSections.length) { renderPicked(); reportError("켠 분반이 없어요"); return; }
  if (!full.length) {
    state.errors.general = { text: "시간표를 만들 과목이 없어요" };
    renderPicked();
    reportError(state.errors.general.text);
    return;
  }
  renderPicked();
  // 워커에 보내는 것만 추린다(과목 id·이름·교과구분과 켠 분반)
  const courses = full.map((c) => ({ id: c.id, name: c.name, cls: c.cls, sections: c.sections }));
  busy = true;
  const btn = $("run"), cancel = $("cancel");
  btn.setAttribute("aria-disabled", "true"); // disabled 는 초점을 잃게 해서 쓰지 않는다. 두 번째 누름은 busy 로 무시한다
  const wait = busyButton(btn, cancel, { text: "만드는 중", said: "시간표 만드는 중" });
  await wait.begin(!startWorker() && estimate(courses) > HEAVY);
  loadRoutes();
  let res = null, cancelled = false;
  const rules = activeRules(); // 결과를 만든 조건. 더 보기도 이 조건 그대로 찾는다(그사이 조건을 바꾸면 계산이 취소된다)
  try {
    res = await compute(courses, wait.progress, { rules });
  } catch (e) {
    if (e instanceof Cancelled) cancelled = true;
    else console.error(e);
  }
  await wait.end(!cancelled);
  const hadFocus = cancel.contains(document.activeElement);
  cancel.hidden = true;
  btn.replaceChildren("시간표 만들기");
  btn.removeAttribute("aria-disabled");
  busy = false;
  updateRun();
  if (hadFocus) btn.focus({ preventScroll: true });
  if (cancelled) return;
  if (!res) {
    state.errors.general = { text: "시간표를 만들지 못했어요", retry: true };
    renderPicked();
    reportError(state.errors.general.text);
    return;
  }
  if (!res.ranked.length) {
    setNone(res.cause || "overlap", res.conflict || []);
    renderPicked();
    syncRules(); // 추가 설정 시트를 열어 둔 채 기다렸으면 그 머리의 오류 줄도
    reportError(state.errors.general.text);
    return;
  }
  showResult(res, full, rules);
}

/** 조합 안의 분반을 담은 과목 차례로 놓는다(고른 카드의 분반 목록 순서). */
function sortSections(ranked, courses) {
  const order = new Map(courses.map((c, i) => [c.id, i]));
  for (const ev of ranked) ev.sections.sort((a, b) => order.get(a.courseId) - order.get(b.courseId));
}

/** 찾은 것(res)을 결과로 둔다. home·mode·rules: 찾은 조건, topK: 찾아 달라고 한 수, shown: 목록에 올릴 수 */
function setResult(res, courses, { home, mode, rules, topK = TOP_K, shown = RANKS_STEP }) {
  sortSections(res.ranked, courses);
  // ranked: 목록에 올린 조합(제목의 찾은 수). 처음에는 RANKS_STEP 개다. ahead: 찾아 뒀지만 아직 목록에 올리지 않은 다음 순위('더 보기'를 누를 때마다
  // RANKS_STEP 개씩 올린다). full: 마지막 탐색이 달라는 만큼 다 왔다(그 뒤 순위가 더 있을 수 있다). 더 보기는 아래 '순위'의 showMore.
  // days·axis: 요일 탭과 시간 축은 처음 찾은 것 전체(TOP_K 개)로 잡는다. 목록에 올린 것만으로 잡으면 더 보기를 누를 때마다 시간표가 움직인다
  state.result = { ranked: res.ranked.slice(0, shown), ahead: res.ranked.slice(shown), full: res.ranked.length >= topK, total: res.total || null,
    courses, home, mode, rules, days: weekDays(res.ranked), axis: hourRange(res.ranked) };
  rankMore.failed = rankMore.held = false;
}
/** 켜 둔 채 편람이 바뀌었다(renewBook): 보고 있는 결과와 지도를 새 시간과 강의실로 다시 만든다. 찾은 조건과 목록에 올린 수는 그대로 두고, 고른 조합은 같은 분반이 든 것을 찾아 이어 고른다.
 *  맞는 조합이 없어졌으면 입력 화면으로 돌아간다(담은 과목 아래에 까닭이 있다) */
async function redoResult() {
  const R = state.result, { home, mode, rules } = R, { courses, noSections } = collectCourses(), onIt = () => screen === "result" || screen === "map";
  const topK = Math.max(TOP_K, R.ranked.length + R.ahead.length), was = currentEv().sections.map((s) => s.key);
  cancelCompute();
  await sleep(0); // '더 보기'가 기다리고 있었으면 먼저 거둔다
  if (state.result !== R) return;
  rankMore.waiting = true; // 다시 찾는 동안 '더 보기'는 눌리지 않는다
  const some = courses.length > 0 && !noSections.length;
  const res = some ? await compute(courses.map(({ id, name, cls, sections }) => ({ id, name, cls, sections })), () => null, { home, mode, rules, topK }).catch((e) => e) : null;
  rankMore.waiting = false;
  if (state.result !== R) return;
  if (res instanceof Cancelled) { // 그사이 결과와 지도 사이를 옮겼다(showView 가 계산을 멈춘다): 다 옮긴 뒤에 다시
    await viewDone;
    if (state.result === R) { if (onIt()) redoResult(); else dropExplore(); }
    return;
  }
  if (!res || res instanceof Error || !res.ranked.length) { dropExplore(); if (onIt()) toFirst(); return; }
  const at = Math.max(0, res.ranked.findIndex((ev) => was.every((k) => ev.sections.some((s) => s.key === k || (s.twins || []).some((x) => x.key === k)))));
  setResult(res, courses, { home, mode, rules, topK, shown: Math.max(R.ranked.length, RANKS_STEP * Math.ceil((at + 1) / RANKS_STEP)) });
  state.rank = at;
  if (!state.result.days.includes(state.day)) state.day = firstDay(currentEv());
  if (onIt()) inPlace(() => (screen === "map" ? renderFullMap() : renderResult()));
}

function showResult(res, courses, rules) {
  setResult(res, courses, { home: state.home, mode: state.mode, rules });
  state.rank = 0;
  state.day = firstDay(res.ranked[0]);
  state.reveal = true;
  // 이벤트 테마 기간에 처음 시간표를 만든 사람에게는 그 해에 묻지 않는다(10/3 밤 디자인: 기본 테마를 써 본 적이 없어 '돌아갈' 곳이 없다.
  // 정보 화면의 '테마' 행으로는 바꿀 수 있고 다음 해에는 묻는다)
  if (themeOn() && !store.get("made", false)) store.set("themeAsked", season.event);
  store.set("made", true);
  updateInstall();
  go("result");
  // 성공 햅틱은 iOS 앱에서만(디자인 규칙 '햅틱': 안드로이드는 아직 없음. 정하면 조건만 넓힌다)
  if (SHELL === "ios") capacitor?.Plugins?.Haptics?.notification?.({ type: "SUCCESS" })?.catch?.(() => null);
}

// ---------------------------------------------------------------- 결과 화면

const currentEv = () => state.result.ranked[state.rank];

/** 찾아 둔 것(목록에 올린 것 + ahead) 뒤로 조합이 더 있나. 전체 수를 알면 그 수와 견주고, 다 못 센 큰 묶음이거나 수를 모르면(예전 워커)
 *  마지막 탐색이 달라는 만큼 다 왔을 때다. */
const moreBeyond = (R) => (R.total && R.total.exact ? R.total.count > R.ranked.length + R.ahead.length : R.full);
/** 목록에 올리지 않은 조합이 남았나(목록 아래의 '더 보기', 제목의 '걷는 시간이 짧은 …'). */
const hasMore = (R) => R.ahead.length > 0 || moreBeyond(R);
/** 목록 제목의 큰 덩이(더 보기로 카드가 붙은 뒤에는 알림 영역도 이 문장을 읽는다). 찾은 수는 목록에 올린 수이고 쉼표만 찍는다('1,020개'). */
const foundText = (R) => `${hasMore(R) ? "걷는 시간이 짧은" : "전체 조합"} ${R.ranked.length.toLocaleString("ko-KR")}개를 찾았어요`;

function firstDay(ev) {
  const days = ev ? Object.keys(ev.days).map(Number) : [];
  return days.length ? Math.min(...days) : 0;
}

/** 요일 탭: 월–금, 토·일 수업이 있으면 그날까지. */
function weekDays(ranked) {
  const used = new Set([0, 1, 2, 3, 4]);
  for (const ev of ranked) for (const d of Object.keys(ev.days)) used.add(Number(d));
  return [...used].sort((a, b) => a - b);
}

/** 시간 축: 조합들의 한 주 전체에서 가장 이른 정시부터 가장 늦은 정시까지(요일·순위를 바꿔도 움직이지 않는다). 너무 좁으면 네 시간. */
function hourRange(ranked) {
  let lo = Infinity, hi = -Infinity;
  for (const ev of ranked) for (const ms of Object.values(ev.days)) for (const m of ms) { lo = Math.min(lo, m.start); hi = Math.max(hi, m.end); }
  if (!Number.isFinite(lo)) return [9, 18];
  let h0 = Math.floor(lo / 60), h1 = Math.ceil(hi / 60);
  if (h1 - h0 < 4) { h1 = Math.min(24, h0 + 4); h0 = Math.max(0, h1 - 4); }
  return [h0, h1];
}

const lateOf = (l) => (l.slack !== null && l.slack < 0 ? Math.max(0, Math.round(-l.slack)) : 0); // 수치는 반올림한 정수 분

/**
 * 늦는 수업 요약(가이드 형식 '분 + 지각'. 11/2 사용자가 위젯처럼 '늦음' 대신 '지각'으로: 백엔드가 "앱 화면의 `2분 늦음`도 위젯처럼 `지각`으로 바꿀까?" 묻자 "ㅇㅇ").
 * 늦는 분을 더한 합은 뜻이 없어 쓰지 않고(10/1 사용자) 수업마다의 분을 쓴다(10/1 밤 사용자 결정).
 * 한 주(후보 카드)는 같은 분끼리 요일을 묶어 '월수 2분, 목 5분 지각'(요일 글자는 '월화수목 등교'처럼 붙여 쓴다). 같은 요일들에서 늦는
 * 분이 둘이면 요일을 한 번만: '화목 11분과 17분 지각'. 하루(하루 요약 태그)는 그날 늦는 분을 시각 순서로 '2분과 5분 지각'.
 * 한 묶음 안은 '과'로 잇고(셋이어도 '11분과 17분과 20분') 묶음 사이는 쉼표(라이팅 11/24 N1: '화목 11분과 17분, 금 5분 지각')
 * 늦는 수업이 없으면 ''.
 */
function lateText(legs, withDays) {
  const mins = new Map(); // 분 → 요일(처음 나온 순서). legs 는 요일·시각 순서
  for (const l of legs) {
    const m = lateOf(l);
    if (!m) continue;
    if (!mins.has(m)) mins.set(m, []);
    if (!mins.get(m).includes(l.day)) mins.get(m).push(l.day);
  }
  if (!mins.size) return "";
  if (!withDays) return `${[...mins.keys()].map((m) => `${m}분`).join("과 ")} 지각`;
  const byDays = new Map(); // '화목' → [11, 17]
  for (const [m, ds] of mins) {
    const k = ds.map((d) => DAY_KO[d]).join("");
    if (!byDays.has(k)) byDays.set(k, []);
    byDays.get(k).push(m);
  }
  return `${[...byDays].map(([k, ms]) => `${k} ${ms.map((m) => `${m}분`).join("과 ")}`).join(", ")} 지각`;
}

// 조합 수의 단위: 만 → 억 → 조 → 경(수는 Number 라 9천조쯤부터는 어림값이다)
const COUNT_UNITS = [[1e4, "만"], [1e8, "억"], [1e12, "조"], [1e16, "경"]];

/** 전체 조합 수: 1만 아래는 쉼표('1,234개'), 1만부터는 만 단위 소수 한 자리('2.4만 개', '5.3만 개'), 딱 떨어지면 소수 없이('2만 개').
 *  단위 앞 수가 100 이상이면 소수 없이('142만 개', '1,421만 개'. '1,421.3만 개'는 자리가 넘친다). 1억부터는 억, 1조부터는 조('1.2억 개').
 *  반올림한다(10/3 사용자: 만이 넘어가는 순간부터 2.4만, 5.3만처럼. 딱 떨어지면 2만 개). */
function countLabel(n) {
  if (n < 10000) return `${n.toLocaleString("ko-KR")}개`;
  const num = (x) => x.toLocaleString("ko-KR", { maximumFractionDigits: 1 }); // 2.4 → '2.4', 2 → '2', 1421 → '1,421'
  for (let i = 0; i < COUNT_UNITS.length; i++) {
    const [u, name] = COUNT_UNITS[i];
    const one = Math.round(n / (u / 10)) / 10; // 소수 한 자리
    if (one < 100) return `${num(one)}${name} 개`;
    const whole = Math.round(n / u);
    if (whole < 10000 || i === COUNT_UNITS.length - 1) return `${num(whole)}${name} 개`; // 반올림해 1만이 되면 다음 단위로('1억 개')
  }
  return "";
}

/** 앞자리 하나만 남기고 내린 수(100 아래는 그대로): 456 → 400, 345678 → 300000. */
function roughFloor(n) {
  if (n < 100) return n;
  let lead = 1;
  while (lead * 10 <= n) lead *= 10;
  return Math.floor(n / lead) * lead;
}

/** 다 못 센 조합 수(실제는 그보다 많다)의 어림수: 앞자리 하나만 남기고 내린다(뒤에 '가 넘는'이 붙으니 올리면 틀린 말이 된다).
 *  456 → '400개', 3456 → '3천 개', 10000 → '1만 개', 345678 → '30만 개', 1900000 → '100만 개', 23000000 → '2천만 개', 120000000 → '1억 개',
 *  3.4조 → '3조 개'. 어디까지 세었는지는 기기 속도에 따라 달라서(시간 제한) 소수 자리까지 쓰지 않는다. */
function roughCount(n) {
  const v = roughFloor(n);
  if (v < 1000) return `${v}개`;
  if (v < 10000) return `${v / 1000}천 개`;
  let [u, name] = COUNT_UNITS[0];
  for (const [u2, name2] of COUNT_UNITS) if (v >= u2) [u, name] = [u2, name2];
  const k = Math.round(v / u); // 1~9000(경은 그 위로도)
  return `${k < 1000 ? k : k < 10000 ? `${k / 1000}천` : k.toLocaleString("ko-KR")}${name} 개`;
}

/**
 * 목록 제목: 희미한 '(전체 조합 1,234개 중)' + '걷는 시간이 짧은 6개를 찾았어요'. 찾은 수는 목록에 올린 수라 '더 보기'를 누를 때마다 는다('12개').
 * 목록에 올린 것이 전부면(처음부터든 더 보기로든) '전체 조합 4개를 찾았어요' 하나.
 * total 은 워커가 센 겹치지 않는 조합 수(같은 시간·건물 분반은 하나라 찾은 수와 단위가 같다). 1만부터는 '(전체 조합 2.4만 개 중)'.
 * exact=false 면 그보다 많다는 뜻이라 어림수로 '(1만 개가 넘는 조합 중)'. total 이 없으면(예전 워커) 희미한 부분 없이.
 */
function rankTitle(R) {
  const m = R.ranked.length, t = R.total;
  if (!hasMore(R)) return [foundText(R)];
  const found = h("span", { class: "rank-found" }, foundText(R));
  if (!t || (!t.exact && roughFloor(t.count) <= m)) return [found]; // 다 못 센 수의 어림수가 찾은 수보다 크지 않으면 알려 주는 것이 없다
  const n = Math.max(t.count, m);
  const all = t.exact ? `전체 조합 ${countLabel(n)}` : `${roughCount(n)}가 넘는 조합`;
  return [h("span", { class: "rank-total" }, `(${all} 중)`), " ", found];
}

/** 결과 화면의 조건 줄. 결과 화면에서 기숙사 동을 밝히는 곳은 이 줄뿐이다: '출발·도착 기숙사 906동'
 *  (번호표·파선 견본·핀 이름은 어느 동이든 '기숙사'). 이동시간은 늘 경사 반영이라 적지 않고, 개발자 메뉴로 평지로 잰 결과만 ' · 평지'(11/16 사용자).
 *  추가 설정을 걸었으면 끝에 붙인다: '… · 금 공강 · 점심 60분'(목록 제목의 두 수는 그 조건을 지키는 조합만 센 것이다) */
const condText = (R) => dotted([`출발과 도착 ${isDorm(R.home) ? `기숙사 ${buildingLabel(R.home)}` : placeLabel(R.home)}`,
  ...(R.mode === "flat" ? ["평지"] : []), ...rulesParts(R.rules)]);

/** 한 주 요약: '걷기 주 187분 · 월화수목 등교'(늦으면 빨간 ' · 화목 3분 지각'). 덩이 사이(가운뎃점 앞)에서만 줄을 바꾼다. 시간이 모두 미정이면 등교 요일이 없다 */
function weekSum(ev, days) {
  const nw = (t) => h("span", { class: "nw" }, t);
  const walk = Math.round(ev.travel), late = lateText(ev.legs, true);
  const on = days.filter((d) => (ev.days[d] || []).length).map((d) => DAY_KO[d]).join("");
  return { walk, on, late, nodes: [nw(`걷기 주 ${walk}분`), on ? [" ·\u00a0", nw(`${on} 등교`)] : null, late ? h("span", { class: "late" }, " ·\u00a0", nw(late)) : null] };
}

function renderResult() {
  const R = state.result;
  if (!R) return;
  setKids($("rank-count"), rankTitle(R));
  setKids($("rank-cond"), condText(R));
  // 추정 고지(디자인 142판): 결과를 만든 켠 분반에 시간이나 강의실이 미정인 수업이 있으면(동선 확인하기는 그 시간표 과목) 둘째 문장
  const tba = R.courses.some((c) => c.sections.some((s) => !(s.meetings || []).length || s.meetings.some((m) => !m.building)));
  $("result-est").textContent = tba ? "추정값이라 실제로 걸리는 시간과 다를 수 있어요. 시간이나 강의실이 미정인 수업은 걷는 시간 계산에서 빠져요."
    : "추정값이라 실제로 걸리는 시간과 다를 수 있어요";
  setKids($("daytabs"), R.days.map((d) => h("button", { type: "button", role: "tab", id: `tab-${d}`, "data-day": String(d), "aria-controls": "day-panel" }, DAY_KO[d])));
  updateTabs();
  renderDay({ reveal: state.reveal });
  state.reveal = false;
  renderRanks();
}

function updateTabs() {
  const ev = currentEv();
  for (const b of $("daytabs").children) {
    const d = Number(b.dataset.day);
    const on = d === state.day;
    b.setAttribute("aria-selected", String(on));
    b.tabIndex = on ? 0 : -1;
    b.setAttribute("aria-label", ev.days[d] ? `${DAY_KO[d]}요일` : `${DAY_KO[d]}요일, 수업 없음`);
  }
  $("day-panel").setAttribute("aria-labelledby", `tab-${state.day}`);
}

function selectDay(d) {
  if (d === state.day) return;
  state.day = d;
  updateTabs();
  renderDay({ fade: true });
}

$("daytabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-day]");
  if (b) selectDay(Number(b.dataset.day));
});
$("daytabs").addEventListener("keydown", (e) => {
  const tabs = [...$("daytabs").children];
  const i = tabs.findIndex((b) => Number(b.dataset.day) === state.day);
  const j = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key];
  if (j === undefined) return;
  e.preventDefault();
  selectDay(Number(tabs[j].dataset.day));
  tabs[j].focus();
});

const drawnSize = new WeakMap(); // 요소 → 그릴 때의 [폭, 높이]
function remember(el) {
  const r = el.getBoundingClientRect();
  drawnSize.set(el, [r.width, r.height]);
}

function renderDay({ reveal = false, fade = false } = {}) {
  const gridPx = sizeTimetable(); // 칸 높이를 먼저 정하고 그 크기를 기억한다(그린 뒤에 길어지면 ResizeObserver 가 다시 그려 첫 결과의 경로 그리기를 끊는다)
  remember($("panes"));
  const ev = currentEv();
  renderTimetable(ev, state.day, gridPx);
  if (!maps.small) maps.small = makeMap($("map"), false);
  if (maps.small) renderMap(maps.small, ev, state.day, { reveal, fade });
  renderSummary(ev, state.day);
  if (fade && !reduceMotion.matches) { // 시간표와 경로는 150ms 교차 페이드
    const p = $("panes");
    p.classList.remove("is-fading");
    void p.offsetWidth;
    p.classList.add("is-fading");
  }
}

const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

/** 시간표 높이(px). 한 시간은 tt-hour-min(32px, 글자 크기 설정만큼 더) 이상이다(10/2 사용자: "75분 수업에서 폰트 줄이는 건 용납을
 *  못하겠다. 통일성이 떨어지는 것 같음"): 75분 칸(40px - 사이 2px)에 과목명 한 줄(14px)과 강의실 줄이 늘 들어가고, 50분 칸(약 25px)에도
 *  과목명이 14px 그대로 한 줄 들어간다. 기본 높이(--tt-h: 폰 19.75rem = 316px, 840px부터 26.25rem = 420px)로 모자라면(저녁 수업으로 축이 긴 결과)
 *  시간표가 그만큼 길어지고, 늘어난 만큼을 .panes 의 --tt-extra 로 주어 옆의 지도 칸도 같이 길어진다(style.css).
 *  기본 높이도 글자 크기를 따라간다(10/3 디자인: --tt-h 는 rem. px 로 두면 글자를 키울 때 번호표·출처만 커져 지도가 줄어든다).
 *  축은 결과 전체(hourRange)라서 요일·후보를 바꿔도 높이가 그대로다. */
function sizeTimetable() {
  const cs = getComputedStyle(document.documentElement);
  const rem = remPx();
  const tth = cs.getPropertyValue("--tt-h").trim(); // '19.75rem'
  const base = Math.round(parseFloat(tth) * (tth.endsWith("rem") ? rem : 1) * 100) / 100 || 316;
  const hourMin = parseFloat(cs.getPropertyValue("--tt-hour-min")) || 32;
  const [h0, h1] = state.result.axis;
  const px = Math.max(base, Math.ceil((h1 - h0) * hourMin * (rem / 16)));
  $("panes").style.setProperty("--tt-extra", `${px - base}px`);
  return px;
}

/** 늦는 까닭: 걷는 시간과 쉬는 시간(강의실 미정 수업 앞뒤 쉬는 시간 포함). */
function lateWhy(l) {
  return `${placeLabel(l.from)}에서 ${buildingLabel(l.to)}까지 걷기 ${Math.round(l.minutes)}분, 쉬는 시간 ${Math.round(l.slack + l.minutes)}분`;
}

/** 칸 하나: 교과구분 연한 색 바탕에 과목명(부제 괄호 뺀 것)과 강의실, 늦으면 빨간 'N분 지각'. */
function renderTimetable(ev, day, gridPx) {
  const box = $("tt");
  if (!(ev.days[day] || []).length) { drawIn(box, [h("p", { class: "tt-empty" }, "수업 없음")]); return; }
  const [h0, h1] = state.result.axis;
  const span = (h1 - h0) * 60;
  const k = remPx() / 16; // 글자 크기 설정만큼 줄 높이도 커진다
  const top = (m) => `${((m - h0 * 60) / span) * 100}%`;
  const hours = h("div", { class: "tt-hours", "aria-hidden": "true" });
  const grid = h("ol", { class: "tt-grid" });
  const step = h1 - h0 > 10 ? 2 : 1;
  for (let x = h0; x <= h1; x++) {
    grid.append(h("li", { class: "tt-line", "aria-hidden": "true", style: { top: top(x * 60) } }));
    if ((x - h0) % step === 0) hours.append(h("span", { style: { top: top(x * 60) } }, String(x)));
  }
  drawIn(box, [hours, grid]);
  const fullW = grid.clientWidth - 16; // 칸 안 글자 폭(좌우 여백 8)
  const family = getComputedStyle(grid).fontFamily;
  const titleFont = `500 ${14 * k}px ${family}`, labelFont = `500 ${12 * k}px ${family}`, pillFont = `700 ${12 * k}px ${family}`; // t-block, t-label, 지각 알약
  const widthOf = (text, font = labelFont) => { canvas.font = font; return canvas.measureText(text).width; };
  const legs = ev.legs.filter((l) => l.day === day);
  let n = 0;
  legs.forEach((l, i) => {
    const m = l.meeting;
    if (!m) return;
    n += 1; // 지도 번호와 같은 순서
    const textW = fullW;
    const late = lateOf(l);
    const heightPct = ((m.end - m.start) / span) * 100;
    const px = (heightPct / 100) * gridPx;
    // 강의실은 늘 보이고(10/2 사용자: '동이 왜 안 뜨지? 공간이 없으면 나란히 배치해서라도') 과목명은 어느 칸이나 14px 다(10/2 사용자:
    // 75분 칸만 글자가 작아지면 통일성이 떨어진다. 그래서 한 시간이 32px 이상, sizeTimetable).
    // 쌓는 칸(38px 이상, 75분 이상 수업): 강의실 줄을 늘 두고 과목명은 남는 줄 수만큼(1–3줄, 넘치면 마지막 줄에 말줄임). 과목명 한 줄 +
    // 강의실 줄(34)이 겨우 들어가는 칸(38–40px)은 위아래 여백을 줄여 쓴다.
    // 낮은 칸(38px 미만, 50분 수업): 한 줄에 과목명과 강의실을 나란히(사이 8px, 가운뎃점 없이 크기·색으로 가른다). 넘치면 과목명이 먼저
    // 세 글자 + … 까지 줄고, 그래도 안 들어가면 호수를 빼고 건물만 '43-1동'
    const short = px < 38 * k;
    const raw = shortName(m.section.name), title = glueTail(raw, textW, canvasWidth(titleFont)); // 끝 번호는 앞 낱말에(위 glueTail. 줄 어림도 그 덩이로)
    const need = Math.min(3, textLines(title, titleFont, textW));
    const place = roomLabel(m), bld = m.building ? buildingsLabel(m) : "";
    const rooms = place ? [place] : [];
    if (place && bld && place !== bld) rooms.push(bld);
    // 쌓는 칸의 강의실은 한 줄이다. 여러 곳을 적은 글('61동 320, 102~107호', 백엔드 update237)은 과목명 한 줄이 남으면 한 곳씩 줄을 바꿔 다 적고, 안 남으면 건물만
    const titleRows = (avail, n) => Math.floor((avail + (n > 1 ? 0 : 2) - n * 16 * k) / (18 * k)); // 강의실이 n 줄일 때 과목명에 남는 줄 수
    const stacked = (avail) => {
      if (!m.building || !manySpots(place)) return { text: place, lines: 1 };
      const tries = rooms.map((text) => ({ text, ...spotLines(spotsOf(text), labelFont, textW) }));
      return tries.find((r) => !r.wide && titleRows(avail, r.lines) >= 1) || { text: bld, lines: 1 };
    };
    const fit = (avail) => {
      const spot = stacked(avail), lines = Math.max(1, Math.min(3, titleRows(avail, spot.lines)));
      return { lines, used: Math.min(lines, need) * 18 * k + spot.lines * 16 * k, room: spot.text, kids: spot.lines > 1 ? spot.kids : null };
    };
    // 지각 알약은 오른쪽 위. 과목명 첫 줄 옆에 들어가거나(넓은 칸) 가운데 놓인 글이 알약 아래에서 시작하면(높은 칸) 그대로 두고,
    // 둘 다 아니면 과목명 위에 알약 줄을 따로 둔다(과목명이 한 줄 밀린다). 낮은 칸은 한 줄의 오른쪽 끝(글은 알약 앞에서 끝난다)
    let lateRow = 0, pillW = 0;
    if (late) pillW = widthOf(`${late}분 지각`.replace(/\d/g, "0"), pillFont) + 12; // 알약의 숫자는 폭이 모두 0 과 같다(tabular-nums). 캔버스는 그 꼴로 재지 못한다
    if (late && !short) {
      const at = fit(px - 6), dots = at.lines < 2 && need > 1 ? widthOf("…", titleFont) : 0; // 과목명이 한 줄로 잘리는 칸은 첫 줄 끝에 말줄임이 붙는다
      const beside = firstLineWidth(title, titleFont, textW) + dots + pillW + 4 <= textW;
      const below = (px - 6 - at.used) / 2 >= 16 * k + 2;
      if (!beside && !below) lateRow = 18 * k;
    }
    // 글 자리(10/2 디자인 '시간표'의 순서). 한 줄에 나란히 둘 때는 캔버스로 잰 폭에 1px 여유를 둔다: 강의실은 줄이지 않으므로(flex: none)
    // 0.1px 만 모자라도 과목명 끝 글자가 … 로 바뀐다
    let room = rooms[0], kids = null, roomTop = false, pillRow = false, low = false, tight = false, noTitle = false, lines = 1, lateW = pillW + 6; // lateW: 알약과 같은 줄의 글이 비우는 폭
    const gap = 8 * k + 1, tW = widthOf(raw, titleFont); // 한 줄로 둘 때의 폭은 붙이기 전 글로(낮은 칸은 줄을 바꾸지 않는다)
    const cutTo = (n) => {
      let head = "", count = 0;
      for (const ch of raw) { head += ch; if (ch.trim() && ++count >= n) break; }
      return Math.min(tW, widthOf(`${head}…`, titleFont));
    };
    // 과목명은 세 글자 + … 까지 줄인다(그 아래로 자르면 읽기 어렵다). 그래도 건물까지 안 들어갈 때만 두 글자까지(240판): 폭 360 폰의 50분 칸에 '2동, 3동'이나 '43-2동'이 남게
    const minT = cutTo(3), cuts = [tW, minT, cutTo(2)];
    const roomBeside = (rowW, names = cuts) => names.reduce((found, w) => found || rooms.find((r) => w + gap + widthOf(r) <= rowW) || "", "");
    if (short) {
      // 낮은 칸: 과목명(14px 그대로) 옆에 강의실, 늦으면 줄 끝에 알약(글은 알약 앞에서 끝난다). 과목명 세 글자와 강의실과 알약이 한 줄에 다 안 들어가면(240판)
      // 34px 이상인 칸은 알약을 위 줄로 올리고 아래 줄에 과목명과 강의실을 나란히(늦지 않는 칸처럼). 더 낮은 칸은 강의실만(이때만 알약 앞 사이를 10px 에서 4px 까지
      // 줄인다: 폭 360 에서 '302동'이 '8분 지각' 옆에 남는다) → 여백을 줄인 칸(.is-tight, 좌우로 10px 가 더 난다)에 건물만('43-2동'이 '16분 지각' 옆에) →
      // 과목명만(세 글자까지) → 알약만(디자인 243판)
      const rowW = textW - (late ? lateW : 0), twoRows = !!late && px - 2 >= 34 * k;
      room = roomBeside(rowW, twoRows ? [tW, minT] : cuts);
      if (!room && twoRows) {
        pillRow = low = true;
        room = roomBeside(textW);
      } else if (!room) {
        room = rooms.find((r) => widthOf(r) <= textW - pillW) || ""; // 말줄임이 될 글이 없으니 1px 여유는 두지 않는다
        tight = !room && !!late && !!bld && widthOf(bld) <= textW - pillW + 10;
        if (tight) room = bld;
        if (room || minT > rowW) {
          if (late) lateW = Math.floor(pillW) - (tight ? 6 : 0);
          noTitle = !!room || !!late;
        }
      }
    } else if (lateRow && px - 4 - lateRow < 34 * k) {
      // 알약 줄 밑에 과목명과 강의실 줄이 다 안 들어가는 75분 칸: 강의실을 알약 줄 왼쪽에(비어 있던 자리), 과목명은 그 아래
      room = rooms.find((r) => widthOf(r) + 1 <= textW - pillW - 6) || "";
      if (room) {
        roomTop = true;
        lines = Math.max(1, Math.min(3, Math.floor((px - 6 - lateRow) / (18 * k))));
      } else {
        // 좁은 칸(폰 360)은 알약 옆에 건물 이름도 안 들어간다: 알약 줄은 알약만, 그 아래 줄에 과목명과 강의실을 나란히(낮은 칸처럼)
        pillRow = true;
        room = roomBeside(textW);
      }
    } else ({ lines, room, kids } = fit(px - 6 - lateRow));
    const kind = state.byId.get(m.section.courseId)?.cls || "", fill = clsFill(kind);
    const nx = legs[i + 1];
    let next = "";
    if (m.building && nx) {
      if (nx.meeting && nx.meeting.building) next = `다음 수업까지 걷기 ${Math.round(nx.minutes)}분`;
      else if (!nx.meeting) next = `${placeLabel(state.result.home)}까지 걷기 ${Math.round(nx.minutes)}분`;
    }
    const said = [`${n}. ${hm(m.start)}~${hm(m.end)} ${m.section.name}`, place, late ? `${late}분 지각(${lateWhy(l)})` : "", next].filter(Boolean).join(", ");
    grid.append(h("li", {
      class: `tt-block${low ? " is-low" : short ? " short" : ""}${tight ? " is-tight" : ""}${roomTop ? " room-top" : pillRow ? " is-late pill-row" : lateRow ? " is-late" : ""}`,
      style: { top: top(m.start), height: `calc(${heightPct}% - 2px)`, background: fill, ...clsInk(kind), "--lines": String(lines),
        ...(late && (short || roomTop) ? { "--late-w": `${Math.ceil(lateW)}px` } : {}) }, // 알약과 같은 줄의 글은 알약 앞에서 끝난다
    },
    h("span", { class: "sr-only" }, said),
    // 마우스를 올리면 뜨는 말. 칸(li)에 title 을 두면 톡백이 그 글만 읽고 위의 숨긴 글(지각, 다음 수업까지 걷기)을 건너뛴다(QA 12/25). 칸을 덮는 빈 자리에 둔다
    h("span", { class: "b-tip", "aria-hidden": "true", title: `${m.section.name} ${hm(m.start)}~${hm(m.end)}${place ? ` ${place}` : ""}` }),
    late ? h("span", { class: "tt-late", "aria-hidden": "true", title: lateWhy(l) }, `${late}분 지각`) : null,
    ...(pillRow ? [h("span", { class: "b-line", "aria-hidden": "true" }, h("span", { class: "b-title" }, title), room ? h("span", { class: "b-room" }, room) : null)]
      : [noTitle ? null : h("span", { class: "b-title", "aria-hidden": "true" }, title), room ? h("span", { class: kids ? "b-room is-spots" : "b-room", "aria-hidden": "true" }, ...(kids || [room])) : null])));
  });
}

// ---- 과목명 끝 번호 붙이기(디자인 84판 '주간 시간표', 10/30 디자인: "과목명 끝의 짧은 번호(숫자 한두 자리, II 같은 로마 숫자, 영문 한 글자)는 앞 낱말에 붙여 줄을 같이 바꿔
// 줘. 둘이 한 줄에 안 들어갈 때(앞 낱말이 한 줄을 다 쓸 때)만 지금처럼 번호 혼자 다음 줄이고, 번호를 붙이려고 낱말 안에서 끊지는 않아"): `대학 글쓰기` / `1` 이 될 폭이면
// `대학` / `글쓰기 1`. 앞 낱말과 번호가 한 줄 폭에 들어갈 때만 사이 띄어쓰기를 줄을 바꾸지 않는 띄어쓰기(U+00A0)로 바꾼다. 안 들어가면 그대로 둔다: 붙여 두면 둘이 다음 줄로
// 넘어간 뒤 거기서도 넘쳐 낱말 안에서 끊기거나 번호가 한 줄 더 밀린다. (띄어쓰기 뒤에 WORD JOINER 를 넣는 방법은 크롬이 keep-all 에서 띄어쓰기 뒤를 늘 끊어 듣지 않았다.)
// 내 시간표·공유받은 시간표 격자(넣을 분반 미리 보기 포함), 결과 화면 시간표 칸, 시간표 이미지가 쓴다(일정 이름도 같은 칸이라 같이)
const NBSP = "\u00a0";
const TAIL_NO = /^(.*\S) (\d{1,2}|[IVX]{1,4}|[\u2160-\u216B]|[A-Za-z])$/;
/** 끝 번호를 앞 낱말에 붙인 글(붙일 것이 없거나 둘이 width 에 안 들어가면 그대로). widthOf(글) → px */
function glueTail(text, width, widthOf) {
  const s = String(text ?? ""), m = TAIL_NO.exec(s);
  if (!m || !(width > 0)) return s;
  return widthOf(`${m[1].split(/\s+/).pop()} ${m[2]}`) <= width - 1 ? `${m[1]}${NBSP}${m[2]}` : s; // 캔버스와 화면의 글자 폭 차이에 1px 여유
}
/** 줄보다 긴 낱말에만 글자 사이 줄바꿈 자리(U+200B)를 넣는다. 칸 글자는 keep-all 이라 긴 낱말을 통째로 다음 줄로 넘긴 뒤에야 쪼개서 앞 줄이 비고
 *  끝 한두 글자가 따로 섰다('2:' / '과학기술글쓰' / '기'). 넣으면 '2: 과학기술글' / '쓰기'처럼 줄을 채운다(11/15 사용자가 SNUTT 와 견줌). 줄에 드는 낱말은 통째 */
const ZWSP = "​";
function breakLong(text, width, widthOf) {
  const s = String(text ?? "");
  if (!(width > 0)) return s;
  return s.split(/([^\S ]+)/).map((w) => (!w || /^\s+$/.test(w) || widthOf(w) <= width - 1 ? w : [...w].join(ZWSP))).join("");
}
/** 줄을 바꿀 수 있는 낱말들(띄어쓰기에서 나눈다. glueTail 이 붙인 끝 번호(U+00A0)는 앞 낱말과 한 덩이) */
const lineWords = (text) => String(text).split(/[^\S\u00a0]+/).filter(Boolean);
const canvasWidth = (font) => (s) => { canvas.font = font; return canvas.measureText(s).width; };
/** 잰 폭을 기억하는 canvasWidth. 로드맵은 같은 낱말을 자리와 크기마다 여러 번 잰다. 글꼴이 들어오면 폭이 달라지니 한 번 맞추는 동안만 쓴다 */
const canvasRuler = (font) => { const widthOf = canvasWidth(font), seen = new Map(); return (s) => { if (!seen.has(s)) seen.set(s, widthOf(s)); return seen.get(s); }; };

/** 첫 줄의 폭 어림(textLines 와 같은 방식으로 줄을 바꾼다). */
function firstLineWidth(text, font, width) {
  canvas.font = font;
  const space = canvas.measureText(" ").width;
  let cur = 0;
  for (const word of lineWords(text)) {
    const w = canvas.measureText(word).width;
    if (!cur) { if (w >= width) return width; cur = w; continue; }
    if (cur + space + w > width) break;
    cur += space + w;
  }
  return cur;
}

/** 글자가 폭 안에서 몇 줄이 되는지 어림한다(띄어쓰기에서 줄을 바꾸고, 폭보다 긴 낱말은 쪼갠다). */
function textLines(text, font, width) {
  if (!(width > 0)) return 1;
  canvas.font = font;
  const space = canvas.measureText(" ").width;
  let lines = 1, cur = 0;
  for (const word of lineWords(text)) {
    const w = canvas.measureText(word).width;
    if (cur && cur + space + w <= width) { cur += space + w; continue; }
    if (cur) lines += 1;
    lines += Math.floor(w / width);
    cur = w % width;
  }
  return lines;
}

function renderSummary(ev, day) {
  const box = $("day-summary");
  if (!ev.days[day]) { box.replaceChildren(); return; }
  const legs = ev.legs.filter((l) => l.day === day);
  const walk = Math.round(legs.reduce((s, l) => s + l.minutes, 0));
  const late = lateText(legs, false); // '2분 지각', 그날 둘이면 '2분과 5분 지각'(더한 값은 쓰지 않는다)
  const tag = (text) => h("span", { class: "tag danger" }, h("span", { class: "sr-only" }, ", "), text);
  setKids(box, [h("span", {}, "걷기 ", h("b", {}, `${walk}분`)), late ? tag(late) : null].filter(Boolean));
}

// ---------------------------------------------------------------- 지도

const maps = { small: null, full: null };
let campusBounds = null;

function coordOf(b) {
  const v = state.campus.buildings[b];
  return v && v[1] !== null && v[1] !== undefined ? [v[1], v[2]] : null;
}

// ---------------------------------------------------------------- 바탕 지도
// 10/1 사용자 결정: OSM 타일 대신 우리 자료(data/basemap.json: 수치지형도 1:5,000 건물·도로·물 + OSM 숲·길. 등고선은 11/3 뺐다)로 직접 그린다
// (자료 형식은 레포 docs/basemap.md, 그리는 법은 이 절이 기준). 타일 서버를 안 써서 오프라인에서도 바탕이 있고, 다크 모드는 필터가 아니라
// 지도 색(--map-*)으로 그린다. 면·선은 처음 한 번 메르카토르 좌표(0~1)로 풀어 두고, 캔버스 하나에 화면에 걸리는 것만 그린다

let basemap = null, basemapWait = null, dataBounds = null;

/** Google polyline(소수 prec 자리) → [u, v, u, v, …] 메르카토르 좌표(0~1, Leaflet 화소 좌표 = 값 × 256 × 2^배율). */
function decodeWorld(s, prec) {
  const f = 10 ** prec, out = [];
  let i = 0, lat = 0, lon = 0;
  while (i < s.length) {
    for (let k = 0; k < 2; k++) {
      let sh = 0, r = 0, b;
      do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32);
      const d = r & 1 ? ~(r >> 1) : r >> 1;
      if (k === 0) lat += d; else lon += d;
    }
    const phi = ((lat / f) * Math.PI) / 180;
    out.push((lon / f + 180) / 360, (1 - Math.log(Math.tan(Math.PI / 4 + phi / 2)) / Math.PI) / 2);
  }
  return Float64Array.from(out);
}

function boxOf(arrays) {
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
  for (const a of arrays) {
    for (let i = 0; i < a.length; i += 2) {
      if (a[i] < x0) x0 = a[i];
      if (a[i] > x1) x1 = a[i];
      if (a[i + 1] < y0) y0 = a[i + 1];
      if (a[i + 1] > y1) y1 = a[i + 1];
    }
  }
  return [x0, y0, x1, y1];
}

/** 자료 v1: 면 = [소수 자리, 바깥 고리, 구멍…], 선 = [OSM highway, polyline]. 높이 정보(등고선)는 11/3 자료에서 뺐다(백엔드 update82, 디자인 117판) */
function prepareBasemap(B) {
  const areas = {}, lines = {};
  for (const [k, list] of Object.entries(B.area || {})) {
    areas[k] = list.map(([prec, ...rings]) => { const rs = rings.map((r) => decodeWorld(r, prec)); return { rings: rs, bb: boxOf(rs) }; });
  }
  for (const [k, list] of Object.entries(B.line || {})) lines[k] = list.map(([kind, s]) => { const p = decodeWorld(s, 5); return { kind, pts: p, bb: boxOf([p]) }; });
  // 보행로는 캠퍼스 안 길(footway 등)과 산길(path·track, 거의 다 캠퍼스 밖)로 나눠 보이는 배율을 다르게 한다
  const trail = (f) => f.kind === "path" || f.kind === "track";
  lines.trail = (lines.walk || []).filter(trail);
  lines.foot = (lines.walk || []).filter((f) => !trail(f));
  const [south, west, north, east] = B.bounds;
  return { areas, lines, bounds: L.latLngBounds([south, west], [north, east]) };
}

/** 처음 지도를 만들 때 한 번 받는다(웹은 서비스 워커가 저장, 앱은 앱에 넣은 것). 실패하면 다음에 다시. */
function loadBasemap() {
  if (!basemapWait) {
    basemapWait = getJson("data/basemap.json").then((B) => {
      basemap = prepareBasemap(B);
      dataBounds = basemap.bounds;
      for (const mp of [maps.small, maps.full]) {
        if (!mp) continue;
        mp.map.setMaxBounds(dataBounds);
        applyMinZoom(mp.map);
        mp.base.setDataBounds(dataBounds).refresh();
      }
    }).catch(() => { basemapWait = null; });
  }
  return basemapWait;
}

/** 빈 땅이 보이지 않게(사용자 결정): 캠퍼스가 다 들어오는 배율과, 화면이 자료 범위 안에 드는 배율 중 큰 쪽보다 덜 축소하지 않는다.
 *  캠퍼스는 가장자리 MIN_ZOOM_EDGE 를 비우고 들어와야 한다(핀 자리): 폰의 좁고 긴 지도에서 캠퍼스 끝에서 끝까지 걷는 날도 핀이 잘리지 않게 맞출 수 있다. */
const MIN_ZOOM_EDGE = 20;
/** 돌린 지도(167판)는 그 각도로 화면을 둘러싼 상자가 자료 범위 안에 들어야 한다(돌린 모서리에 빈 땅이 보이지 않게). deg 는 지도 각도(기본은 지금 각도) */
function mapMinZoom(map, deg = map._rotDeg || 0) {
  const keep = map.options.minZoom; // getBoundsZoom 은 지금 최소 배율보다 낮게 답하지 않는다(각도마다 따로 셈하려고 잠시 푼다)
  map.options.minZoom = 0;
  const fit = map.getBoundsZoom(campusBounds, false, L.point(2 * MIN_ZOOM_EDGE, 2 * MIN_ZOOM_EDGE));
  map.options.minZoom = keep;
  return dataBounds ? Math.max(fit, insideZoom(map, dataBounds, deg ? spinHalf(map.getSize(), deg).multiplyBy(2) : map.getSize())) : Math.max(12, fit);
}
/** 크기 size 인 화면이 bounds 안에 드는 가장 낮은 배율(Leaflet getBoundsZoom(bounds, true)와 같은 셈에 화면 크기만 바꿔서) */
function insideZoom(map, bounds, size) {
  const z = map.getZoom() || 0, bs = L.bounds(map.project(bounds.getSouthEast(), z), map.project(bounds.getNorthWest(), z)).getSize();
  let zoom = map.getScaleZoom(Math.max(size.x / bs.x, size.y / bs.y), z);
  const snap = L.Browser.any3d ? map.options.zoomSnap : 1;
  if (snap) zoom = Math.ceil(Math.round(zoom / (snap / 100)) * (snap / 100) / snap) * snap;
  return Math.min(map.getMaxZoom(), zoom);
}
/** 최소 배율을 바꾼다. setMinZoom 은 지금 배율이 더 낮으면 애니메이션으로 확대하는데, 그사이 setView 로 옮겨도
 *  애니메이션이 끝나는 순간 그 자리로 되돌아간다(전체 화면 지도가 경로 대신 최소 배율로 열렸다). 그래서 애니메이션 없이 */
function applyMinZoom(map) {
  // getBoundsZoom 은 지금 최소 배율보다 낮게 답하지 않는다. 지도 칸이 낮아진 날(번호표가 길거나 시간표가 짧은 날)에 앞 요일의 값에 묶이지 않게 먼저 푼다
  map.options.minZoom = 0;
  const mz = mapMinZoom(map);
  map.options.minZoom = mz;
  if (map.getZoom() < mz) map.setZoom(mz, { animate: false });
  map.fire("zoomlevelschange");
}

// 지도 색은 디자인 토큰 map-*(style.css)에서 읽는다. 기기 테마가 바뀌면 다시 읽고 다시 그린다.
// 10/2 토큰을 정하며 찻길·보행자 길 양옆 테두리(예전 road-case·ped-case)는 road-line·ped-line 으로 합쳤다
const MAP_COLORS = ["land", "green", "park", "grass", "pitch", "campus", "campus-line", "water", "walk-area",
  "road", "road-line", "road-secondary", "road-secondary-line", "road-primary", "road-primary-line", "road-trunk", "road-trunk-line",
  "ped", "ped-line", "foot", "steps", "building", "building-line", "halo"];
let mapColorCache = null;
function mapColors() {
  if (!mapColorCache) {
    const cs = getComputedStyle(document.documentElement);
    mapColorCache = Object.fromEntries(MAP_COLORS.map((k) => [k, cs.getPropertyValue(`--map-${k}`).trim()]));
    mapColorCache.font = getComputedStyle(document.body).fontFamily; // 지도 글자 폭(mapTextW)
  }
  return mapColorCache;
}
// 기기의 라이트·다크가 바뀌면 지도 색도 바뀐다: 아래 '라이트·다크'의 applyTheme 이 data-scheme 과 함께 지도를 다시 그린다(기본(기기 설정)일 때만)

// 선 폭은 미터로 정하고 배율마다 화소로 바꾼다(최소 화소 아래로는 가늘어지지 않는다). 캠퍼스 안 찻길 폭(m)은 OSM highway 값으로
const ROAD_M = { service: 4.5, residential: 6, living_street: 5, unclassified: 6, tertiary: 7, tertiary_link: 6 };

/** 바탕을 그린다. b = 캔버스가 덮는 범위(layer 좌표), m = 화소 배수. 순서: 땅 → 물 → 도로면 → 길(선) → 건물(높이 정보는 그리지 않는다: 디자인 117판).
 *  보행로·계단은 처음 시안의 주황 점선 대신 옅은 회색 점·사다리로, 확대했을 때만(10/1 사용자: 주황 점선이 너무 많아 시선을 빼앗는다).
 *  산길은 15부터, 캠퍼스 안 보행로는 15.5부터, 계단은 16.25부터. 경로선(파랑)이 지도에서 가장 눈에 띄게 */
function drawBasemap(ctx, map, b, m) {
  const size = b.getSize(), C = mapColors();
  ctx.setTransform(m, 0, 0, m, 0, 0);
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  ctx.fillStyle = C.land;
  ctx.fillRect(0, 0, size.x, size.y);
  if (!basemap) return;
  const z = map.getZoom(), S = 256 * 2 ** z, o = map.getPixelOrigin();
  const ox = o.x + b.min.x, oy = o.y + b.min.y;
  const k = (156543.034 * Math.cos((map.getCenter().lat * Math.PI) / 180)) / 2 ** z; // 화소 하나가 몇 m
  const pad = 12 / S;
  const x0 = ox / S - pad, y0 = oy / S - pad, x1 = (ox + size.x) / S + pad, y1 = (oy + size.y) / S + pad;
  const seen = (f) => f.bb[2] >= x0 && f.bb[0] <= x1 && f.bb[3] >= y0 && f.bb[1] <= y1;
  const trace = (p, close) => {
    ctx.moveTo(p[0] * S - ox, p[1] * S - oy);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i] * S - ox, p[i + 1] * S - oy);
    if (close) ctx.closePath();
  };
  const fill = (list, color, line, width) => {
    if (!list) return;
    ctx.fillStyle = color;
    if (line) { ctx.strokeStyle = line; ctx.lineWidth = width; ctx.lineJoin = "round"; }
    for (const f of list) {
      if (!seen(f)) continue;
      ctx.beginPath();
      for (const r of f.rings) trace(r, true);
      ctx.fill("evenodd");
      if (line) ctx.stroke();
    }
  };
  // 폭이 같은 선끼리 한 번에 긋는다(점선은 선마다 처음부터)
  const stroke = (list, color, width, { dash = null, cap = "round", alpha = 1 } = {}) => {
    if (!list || !(alpha > 0)) return;
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineCap = cap;
    ctx.lineJoin = "round";
    ctx.setLineDash(dash || []);
    let cur = -1;
    for (const f of list) {
      if (!seen(f)) continue;
      const w = typeof width === "function" ? width(f) : width;
      if (w !== cur) {
        if (cur >= 0) ctx.stroke();
        ctx.beginPath();
        ctx.lineWidth = cur = w;
      }
      trace(f.pts, false);
    }
    if (cur >= 0) ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
  };
  const px = (meters, min, extra = 0) => Math.max(min, meters / k) + extra;
  const { areas: A, lines: Ln } = basemap;
  fill(A.green, C.green);
  fill(A.park, C.park);
  fill(A.grass, C.grass);
  fill(A.campus, C.campus, C["campus-line"], 1.2);
  fill(A.pitch, C.pitch);
  fill(A.water, C.water);
  fill(A.walk, C["walk-area"]);
  fill(A.road, C.road, C["road-line"], 0.9);
  for (const t of ["secondary", "primary", "trunk"]) fill(A[`road_${t}`], C[`road-${t}`], C[`road-${t}-line`], 0.9);
  const roadW = (f) => ROAD_M[f.kind] || 5;
  stroke(Ln.road, C["road-line"], (f) => px(roadW(f), 2.6, 2));
  stroke(Ln.pedestrian, C["ped-line"], px(5, 2.6, 2));
  stroke(Ln.road, C.road, (f) => px(roadW(f), 1.6));
  stroke(Ln.pedestrian, C.ped, px(5, 1.6));
  const dots = [0.1, Math.max(3.5, 1.9 / k)]; // 둥근 끝 + 아주 짧은 선 = 점
  if (z >= 15) stroke(Ln.trail, C.foot, px(0.8, 1.4), { dash: dots });
  if (z >= 15.5) stroke(Ln.foot, C.foot, px(0.8, 1.6), { dash: dots });
  if (z >= 16.25) stroke(Ln.steps, C.steps, px(2.2, 3), { dash: [Math.max(1.2, 0.35 / k), Math.max(1.2, 0.35 / k)], cap: "butt" });
  fill(A.building, C.building, C["building-line"], 0.8);
}

/** 건물 번호 목록(번호만인 건물 먼저, 짧은 번호 먼저): 수업이 없는 날 모든 건물 번호를 겹치지 않게 놓을 때 이 순서로.
 *  기숙사(10/3 디자인·자료): 919동은 네 동을 따로 쓴다(919A·919B·919C·919D, 이동시간 지점). 이동시간 지점이 아닌 기숙사 동(919 한 점)은
 *  번호로 쓰지 않는다. 붙어 있는 동이라 낮은 배율에서는 겹치는 번호가 숨고 확대하면 다 보인다.
 *  기숙사 동의 이름은 자료의 건물 이름('(관악사)학부 생활관') 대신 종류로 쓴다(학부생활관). */
let buildingMarks = null;
function allBuildingMarks() {
  if (!buildingMarks) {
    const ids = new Set(state.campus.ids);
    buildingMarks = Object.entries(state.campus.buildings || {})
      .filter(([id, v]) => v && v[1] !== null && v[1] !== undefined && !(isDorm(id) && !ids.has(id)))
      .map(([id, v]) => ({ id, text: hubName(id) || id, name: hubName(id) ? "" : buildingName(id), at: L.latLng(v[1], v[2]), pri: /^\d+$/.test(id) ? 0 : 1 })) // 거점은 번호 자리에 이름
      .sort((a, b) => a.pri - b.pri || a.id.length - b.id.length);
  }
  return buildingMarks;
}

/** 지도 건물 이름의 줄(117판): 폭 120px(열 자 남짓)까지 한 줄, 넘으면 두 줄. 가운데에 가장 가까운 띄어쓰기에서 나누고,
 *  띄어쓰기가 없는 이름은 자료의 나눌 자리(campus.json buildings 의 넷째 값, "\n")에서 나눈다. 말줄임·짧게 지은 이름은 쓰지 않는다
 *  (말줄임은 '…강의동 1'과 '…강의동 2'가 같아지고, 짧은 이름은 건물 안내판·캠퍼스맵 이름과 달라진다). */
const NAME_MAX = 120;
function nameLines(id, name) {
  if (!name) return [];
  if (mapTextW(500, name) <= NAME_MAX) return [name];
  const split = ((state.campus.buildings || {})[id] || [])[3];
  if (typeof split === "string" && split.replace("\n", "") === name) return split.split("\n");
  const sp = [...name.matchAll(/ /g)].map((m) => m.index);
  if (!sp.length) return [name];
  const mid = name.length / 2, k = sp.reduce((a, b) => (Math.abs(b - mid) <= Math.abs(a - mid) ? b : a));
  return [name.slice(0, k), name.slice(k + 1)];
}

/** 핀 옆 이름의 줄: 한 건물이면 nameLines, 묶인 핀이면 이름을 `·`로 잇고 120px 를 넘으면 `·` 자리에서 줄을 바꾼다. */
function tagLines(bs) {
  const ns = bs.map((b) => [b, buildingName(b)]).filter(([b, n]) => n && !hubName(b)); // 정문, 행정관 정류장은 번호 줄이 그 이름이라 이름 줄을 두지 않는다(117판)
  if (ns.length === 1) return nameLines(...ns[0]);
  const out = [];
  for (const [, n] of ns) {
    const k = out.length - 1;
    if (k >= 0 && mapTextW(500, `${out[k]}·${n}`) <= NAME_MAX) out[k] += `·${n}`;
    else out.push(n);
  }
  return out;
}

/** 수업이 있는 날 확대하면 두는 다른 건물 이름의 차례(117판): 강의 건물(이동시간 지점)이 먼저, 그다음 짧은 이름부터. */
let otherMarks = null;
function allOtherMarks() {
  if (!otherMarks) {
    const ids = new Set(state.campus.ids);
    otherMarks = allBuildingMarks().map((lb) => ({ ...lb, name: hubName(lb.id) || lb.name, lect: ids.has(lb.id) ? 0 : 1 }))
      .filter((lb) => lb.name)
      .sort((a, b) => a.lect - b.lect || a.name.length - b.name.length || a.id.localeCompare(b.id, "en", { numeric: true }));
  }
  return otherMarks;
}

/** 그날 경로선의 토막(화면 좌표): 구간 선(출발·도착 자리로 가는 길은 그려진 대로 비킨 선)과 선 끝과 핀을 잇는 점선. 다른 건물 이름이 피한다. */
function routeSegs(mp) {
  const { map, data } = mp, out = [];
  for (const lg of data.legs) {
    const pts = legScreen(map, lg);
    for (let k = 1; k < pts.length; k++) out.push([pts[k - 1], pts[k]]);
  }
  for (const st of dayStubs(mp)) for (const [a, b] of st) out.push([map.latLngToContainerPoint(a), map.latLngToContainerPoint(b)]);
  return out;
}
/** 구간 선의 화면 좌표(지도 칸 왼쪽 위가 0, 0). 라벨과 건물 이름은 화면 기준으로 피한다: 지도를 돌려도(167판) 화면에서 겹치지 않게.
 *  출발·도착 자리로 가는 길은 그려진 대로 옆으로 비킨 선(비키기는 layer 좌표에서 하고 화면으로 옮긴다. 돌리기는 거리와 직각을 그대로 둔다) */
function legScreen(map, lg) {
  return lg.home ? offsetPoints(map, lg.line, RETURN_OFFSET).map((p) => map.layerPointToContainerPoint(p)) : lg.line.map((ll) => map.latLngToContainerPoint(ll));
}

/** 지도 둘 다 확대·축소된다. 마우스: 확대·축소 버튼, 휠, 끌기. 터치: 한 손가락 끌기, 두 손가락으로 확대·이동·돌리기(167판), 두 번 눌러 확대.
 *  작은 지도도 전체 화면 지도처럼 한 손가락으로 끈다(11/24 사용자). 확대·축소 버튼은 전체 화면 지도와 마우스에서만(167판: 터치의 작은 지도에는 두지 않는다). */
function makeMap(el, full) {
  if (typeof L === "undefined" || !state.campus) return null;
  if (!campusBounds) campusBounds = L.latLngBounds(state.campus.ids.map(coordOf).filter(Boolean)).pad(0.1);
  turnPatch(); // Leaflet 을 돌린 지도를 알게 고친다(끌기 처리기가 만들어지기 전에)
  const still = reduceMotion.matches;
  const mouse = finePointer.matches;
  const map = L.map(el, {
    zoomControl: false, attributionControl: false, // 저작권 표기는 지도 밖 .map-attr(늘 보이고, 스크린리더가 읽는다)
    // 한 손가락 끌기는 작은 지도도 전체 화면 지도처럼 켠다(11/24 사용자 '모바일에서 동선 탐색 누르면 하루 일정, 지도, 시간표 목록 이렇게 나오잖아. 여기서 지도 움직일
    // 때도 지도 눌러서 들어갔을 때랑 동작 똑같이 맞춰줘. 한 손가락 드래그로 움직일 수 있고 등등'. 전에는 페이지 스크롤이 지도에 걸리지 않게 터치에서 껐다).
    // 지도 위에서 시작한 밀기는 페이지 대신 지도를 옮기고, 페이지는 지도 밖에서 민다. 두 손가락은 Leaflet touchZoom 대신 PinchTurn(확대·이동·돌리기)
    dragging: true, touchZoom: false, pinchTurn: true, doubleClickZoom: true, scrollWheelZoom: full || mouse, boxZoom: mouse,
    keyboard: true, inertia: !still, zoomAnimation: !still, fadeAnimation: !still, markerZoomAnimation: !still,
    // 끌 수 있는 범위는 바탕 지도 자료 범위(loadBasemap 이 받으면 건다). 받기 전에 캠퍼스 범위로 묶으면 첫 요일을 맞출 때 가운데가 캠퍼스에 묶여 핀이 잘린다
    zoomSnap: 0.25, zoomDelta: 0.5, maxZoom: 19.5, maxBounds: dataBounds || undefined, maxBoundsViscosity: 1.0,
  });
  map.addHandler("pinchTurn", PinchTurn);
  // 미끄러지는 지도는 손을 대면 그 자리에 선다. Leaflet 은 끌기 시작할 때에야 멈춰서, 대고 바로 끌면 그사이 미끄러진 만큼 되튀었다(QA 12/24)
  map.dragging._draggable.on("down", () => map._stop());
  const buttons = full || mouse;
  if (buttons) L.control.zoom({ position: "topright", zoomInTitle: "확대", zoomOutTitle: "축소" }).addTo(map);
  el.setAttribute("role", "region");
  el.setAttribute("aria-label", "지도");
  // 바탕 지도(타일 자리 200), 수업 뒤 출발·도착 자리로 가는 길은 경로선(overlayPane, 400) 아래 칸: 겹치는 길에서 경로를 덮지 않게.
  // 선 끝과 핀을 잇는 점선의 테두리는 그보다도 아래 칸(어느 선도 덮지 않게)
  const basePane = map.createPane("ttw-base");
  basePane.style.zIndex = "200";
  basePane.style.pointerEvents = "none";
  map.createPane("ttw-stub").style.zIndex = "385";
  map.createPane("ttw-back").style.zIndex = "390";
  // 바탕은 256px 타일(백엔드 update156): 한 번 그린 타일은 다시 쓰고, 끄는 동안은 새로 보이는 타일만 프레임 사이에 그린다. 선 폭은 위도 하나로(타일 이음매에서 같게)
  const base = baseTiles(L, { draw: (ctx, v) => drawBasemap(ctx, v.map, v.bounds, v.m), lat: 37.46 });
  if (dataBounds) base.setDataBounds(dataBounds);
  base.addTo(map);
  map.setView(campusBounds.getCenter(), 15, { animate: false });
  const legend = el.closest(".mapcard").querySelector(".legend");
  const mp = { map, el, base, full, buttons, legend, back: L.layerGroup().addTo(map), lines: L.layerGroup().addTo(map), stubs: L.layerGroup().addTo(map),
    marks: L.layerGroup().addTo(map), legLabels: L.layerGroup().addTo(map), names: L.layerGroup().addTo(map), data: null, moving: false, held: new Set() };
  turnInit(mp);
  backInit(mp);
  // 배율이 바뀌면 붙어 보이는 번호를 다시 묶고, 옆으로 비킨 선을 그 배율의 화소 간격으로 다시 그린다(선 끝과 핀을 잇는 점선도 그 자리로).
  // 구간 라벨과 건물 번호는 옮길 때마다(화면 가장자리·버튼에 걸리지 않게). 배율이 바뀌면 zoomend 다음에 moveend 가 온다
  map.on("zoomend", () => { if (mp.data) { placeMarks(mp); drawReturn(mp); drawStubs(mp); } });
  map.on("moveend", () => { mp.moving = false; if (mp.data) { backCheck(mp); placeLegLabels(mp); placeLabels(mp); } });
  loadBasemap();
  return mp;
}

// ---------------------------------------------------------------- 지도 돌리기
// 167판(11/24 사용자 '두 손가락으로 회전도 되게 해줘'): 작은 지도와 전체 화면 지도 모두 터치에서 두 손가락을 비틀어 돌린다. 마우스와 키보드로는 돌리지 않는다.
// 법무 11/24: leaflet-rotate(GPL-3)는 넣지 않고 직접 만든다(그 코드를 옮기거나 옆에 펴 놓고 고쳐 쓰지 않는다). 아래는 Leaflet 1.9.4(BSD-2)의 짜임 위에 우리가 쓴 것이다.
//  - 지도 칸(mapPane) 안에 도는 칸(.ttw-rot)을 두고 층(바탕 타일, 선 SVG, 핀과 라벨)을 그 안으로 옮겨 CSS rotate 로 돌린다. 도는 중심(transform-origin)은 layer 좌표
//    map._rotO 이고 지도 칸과 함께 움직여서, 한 손가락 끌기와 관성은 Leaflet 그대로 손가락을 따른다. Leaflet 은 화면 가운데의 layer 좌표를 C - T(지도 칸 자리 T)로
//    셈하므로 배율을 바꾸기 전(zoomstart)과 돌리기 전에는 중심을 화면 가운데로 다시 잡는다(rePivot: 지도 칸 자리를 같이 옮겨 그림은 그대로).
//  - Leaflet 이 화면과 layer 좌표를 오가는 곳, 보이는 범위와 빈 땅 막기(_limitCenter, 끌기 범위, 관성), 바탕과 선을 그리는 범위를 각도를 알게 고친다(turnPatch).
//    각도가 0 이면 모두 Leaflet 그대로다.
//  - 핀, 번호, 구간 라벨, 건물 번호와 이름은 지도 요소의 --map-unrot 만큼 거꾸로 돌아 똑바로 선다(style.css). 도는 동안은 제자리에서 똑바로 따라가고, 돌기를 마치면
//    화면 기준으로 다시 놓는다(placeLegLabels, placeLabels 는 화면 좌표로 셈한다). 겹치는 핀 묶음도 그때 다시 본다.
//  - 두 손가락 처리기 PinchTurn 이 Leaflet 의 touchZoom 을 대신한다(확대·이동·돌리기. 빈 땅이 보이지 않게 배율과 가운데를 손가락을 따라가는 동안에도 묶는다).
const ROT_START = 15, ROT_SNAP = 8, RAD = Math.PI / 180; // 각도가 15° 넘게 바뀌어야 돌기 시작(핀치하다가 돌지 않게), 놓을 때 북쪽 ±8°면 북쪽으로 붙인다
/** 점(벡터) p 를 deg 만큼 돌린 것(화면 좌표, CSS rotate 와 같은 쪽: 양수면 시계 방향) */
function spin(p, deg) {
  const a = deg * RAD, c = Math.cos(a), s = Math.sin(a);
  return L.point(p.x * c - p.y * s, p.x * s + p.y * c);
}
/** deg 만큼 돈 화면(size)을 둘러싼 상자의 반(돌지 않은 좌표) */
function spinHalf(size, deg) {
  const a = deg * RAD, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  return L.point((size.x * c + size.y * s) / 2, (size.x * s + size.y * c) / 2);
}
const norm180 = (d) => { const r = ((((d + 180) % 360) + 360) % 360) - 180; return r === -180 ? 180 : r; };
const angleOf = (a, b) => Math.atan2(b.y - a.y, b.x - a.x) / RAD;
/** CSS cubic-bezier(x1, y1, x2, y2) 의 값(움직임 토큰과 같은 곡선으로 JS 애니메이션을 돌린다) */
function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (t) => ((ax * t + bx) * t + cx) * t, dX = (t) => (3 * ax * t + 2 * bx) * t + cx, Y = (t) => ((ay * t + by) * t + cy) * t;
  return (x) => {
    let t = x;
    for (let i = 0; i < 8; i++) { const e = X(t) - x, d = dX(t); if (Math.abs(e) < 1e-6 || !d) break; t -= e / d; }
    return Y(Math.max(0, Math.min(1, t)));
  };
}
const easeStandard = cubicBezier(0.2, 0, 0, 1); // --ease-standard

let turnPatched = false;
/** Leaflet 을 돌린 지도를 알게 고친다(한 번). 각도(map._rotDeg)가 0 이면 모두 Leaflet 그대로 */
function turnPatch() {
  if (turnPatched || typeof L === "undefined") return;
  turnPatched = true;
  const M = L.Map.prototype, D = L.Map.Drag.prototype, R = L.Renderer.prototype;
  const was = { c2l: M.containerPointToLayerPoint, l2c: M.layerPointToContainerPoint, off: M._getCenterOffset, pb: M.getPixelBounds, lc: M._limitCenter,
    lo: M._limitOffset, panBy: M.panBy, ds: D._onDragStart, dl: D._onPreDragLimit, ru: R._update, rt: R._updateTransform };
  // 화면(container) ↔ layer: 화면 = T + O + R(layer - O). T 지도 칸 자리, O 도는 중심, R 각도만큼 돌리기
  M.layerPointToContainerPoint = function (point) {
    if (!this._rotDeg) return was.l2c.call(this, point);
    const o = this._rotO;
    return spin(L.point(point).subtract(o), this._rotDeg).add(o).add(this._getMapPanePos());
  };
  M.containerPointToLayerPoint = function (point) {
    if (!this._rotDeg) return was.c2l.call(this, point);
    const o = this._rotO;
    return spin(L.point(point).subtract(this._getMapPanePos()).subtract(o), -this._rotDeg).add(o);
  };
  // 지금 가운데에서 그 자리까지(화면 화소): 옮기는 애니메이션(panBy)은 화면에서 옮긴다
  M._getCenterOffset = function (latlng) {
    const v = was.off.call(this, latlng);
    return this._rotDeg ? spin(v, this._rotDeg) : v;
  };
  // 보이는 범위(projected 화소): 돈 화면을 둘러싼 상자
  M.getPixelBounds = function (center, zoom) {
    if (!this._rotDeg) return was.pb.call(this, center, zoom);
    const c = this.project(center || this.getCenter(), zoom === undefined ? this._zoom : zoom), h = spinHalf(this.getSize(), this._rotDeg);
    return L.bounds(c.subtract(h), c.add(h));
  };
  // 빈 땅 막기: 가운데를 옮겨 돈 화면을 둘러싼 상자가 자료 범위 안에 들게(setView, panInsideBounds)
  M._limitCenter = function (center, zoom, bounds) {
    if (!this._rotDeg || !bounds) return was.lc.call(this, center, zoom, bounds);
    return limitAt(this, center, zoom, this._rotDeg, bounds);
  };
  // 관성·키보드로 옮기는 만큼(화면 화소)을 자료 범위 안으로
  M._limitOffset = function (offset, bounds) {
    if (!this._rotDeg || !bounds) return was.lo.call(this, offset, bounds);
    const u = spin(offset, -this._rotDeg), vb = this.getPixelBounds();
    return offset.add(spin(this._getBoundsOffset(L.bounds(vb.min.add(u), vb.max.add(u)), bounds), this._rotDeg));
  };
  // 한 화면보다 멀리 옮기면 Leaflet 은 그 만큼을 돌지 않은 좌표로 보고 다시 그린다: 돌린 지도는 화면에서 옮긴 만큼으로
  M.panBy = function (offset, options) {
    if (this._rotDeg && !(options && options.animate === true)) {
      const o = L.point(offset).round();
      if (!this.getSize().contains(o)) {
        this._resetView(this.unproject(this.project(this.getCenter()).add(spin(o, -this._rotDeg))), this.getZoom());
        return this;
      }
    }
    return was.panBy.call(this, offset, options);
  };
  // 한 손가락 끌기의 범위(maxBoundsViscosity 1): 끈 만큼 o(화면) 옮기면 보이는 상자는 돌지 않은 좌표에서 -R(-각도)o 만큼 간다. 그 상자가 자료 범위 밖으로 나가지 않게
  D._onDragStart = function () {
    was.ds.call(this);
    const map = this._map, deg = map._rotDeg;
    this._turnLimit = null;
    if (deg && this._offsetLimit) {
      const vb = map.getPixelBounds(), b = L.latLngBounds(map.options.maxBounds);
      const pb = L.bounds(map.project(b.getNorthWest()), map.project(b.getSouthEast()));
      this._turnLimit = { deg, lo: pb.min.subtract(vb.min), hi: pb.max.subtract(vb.max) };
    }
  };
  D._onPreDragLimit = function () {
    const t = this._turnLimit;
    if (!t) { was.dl.call(this); return; }
    const dr = this._draggable, v = spin(dr._newPos.subtract(dr._startPos), -t.deg).multiplyBy(-1);
    const fit = (x, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, x)));
    dr._newPos = dr._startPos.add(spin(L.point(-fit(v.x, t.lo.x, t.hi.x), -fit(v.y, t.lo.y, t.hi.y)), t.deg));
  };
  // 바탕(캔버스)과 선(SVG)을 그리는 범위: 돌 수 있는 동안(map._rotOn)은 화면 가운데를 둘러싼 원(대각선)을 덮는 정사각형. 어느 각도로 돌아도 모서리가 비지 않는다
  R._update = function () {
    const map = this._map, pt = map.pinchTurn;
    // 두 손가락으로 배율과 자리를 바꾸는 중(PinchTurn)에 다시 그리면 선을 지금 배율과 자리로 다시 셈한 뒤 그린다. Leaflet 은 손을 뗀 뒤(zoomend)에야 다시 셈해서,
    // 그사이 다시 그리면(돌기 시작할 때, 끌던 관성을 멈춘 moveend) 지난 배율로 셈한 선이 지금 범위에 그려져 손을 뗄 때까지 어긋났다
    if (pt && pt._on && pt._moved) for (const id in this._layers) this._layers[id]._project();
    if (!map._rotOn) { this._half = null; was.ru.call(this); return; }
    const size = map.getSize(), r = Math.hypot(size.x, size.y) * (0.5 + this.options.padding), half = L.point(r, r);
    const min = map.containerPointToLayerPoint(size.divideBy(2)).subtract(half).round();
    this._bounds = L.bounds(min, min.add(half.multiplyBy(2)).round());
    this._half = half;
    this._center = map.getCenter();
    this._zoom = map.getZoom();
  };
  // 확대·축소 애니메이션과 핀치 동안 그려 둔 그림을 늘이고 줄이는 자리(그린 범위의 반이 화면 반이 아니다)
  R._updateTransform = function (center, zoom) {
    if (!this._half) { was.rt.call(this, center, zoom); return; }
    const map = this._map, scale = map.getZoomScale(zoom, this._zoom);
    const tl = this._half.multiplyBy(-scale).add(map.project(this._center, zoom)).subtract(map._getNewPixelOrigin(center, zoom));
    if (L.Browser.any3d) L.DomUtil.setTransform(this._container, tl, scale);
    else L.DomUtil.setPosition(this._container, tl);
  };
}

/** 가운데를 옮겨 각도 deg 로 돈 화면을 둘러싼 상자가 자료 범위(bounds) 안에 들게(Leaflet _limitCenter 의 셈에 화면 반만 바꿔서) */
function limitAt(map, center, zoom, deg, bounds = map.options.maxBounds) {
  if (!bounds) return center;
  const cp = map.project(center, zoom), h = deg ? spinHalf(map.getSize(), deg) : map.getSize().divideBy(2);
  const off = map._getBoundsOffset(L.bounds(cp.subtract(h), cp.add(h)), L.latLngBounds(bounds), zoom);
  if (Math.abs(off.x) <= 1 && Math.abs(off.y) <= 1) return center;
  return map.unproject(cp.add(off), zoom);
}

/** 지도 하나를 돌릴 수 있게(makeMap 에서 한 번): 도는 칸을 만들어 층을 옮기고, 북쪽 맞추기 버튼을 잇는다 */
function turnInit(mp) {
  const { map } = mp;
  const pane = L.DomUtil.create("div", "leaflet-pane ttw-rot");
  for (const el of [...map._mapPane.children]) if (!el.classList.contains("leaflet-proxy")) pane.appendChild(el); // proxy 는 확대 애니메이션 끝을 잡는 빈 요소
  map._mapPane.appendChild(pane);
  map._rotPane = pane;
  map._rotDeg = 0;
  map._rotO = map.getSize().divideBy(2).subtract(map._getMapPanePos());
  map._mp = mp;
  mp.north = mp.el.parentElement.querySelector(".map-north");
  // setView 처럼 새로 그리면 지도 칸이 (0, 0)으로 돌아온다: 중심은 화면 가운데. 배율을 바꾸기 전에도 가운데로(Leaflet 이 새 배율의 가운데를 C - T 로 셈한다)
  map.on("viewprereset", () => { map._rotO = map.getSize().divideBy(2); spinPane(map); });
  map.on("zoomstart", () => rePivot(map));
  if (mp.north) mp.north.addEventListener("click", () => northUp(mp));
}

/** 각도와 도는 중심을 그림에 옮긴다: 도는 칸, 핀과 라벨의 거꾸로 돌기(--map-unrot), 북쪽 맞추기 바늘 */
function spinPane(map) {
  const pane = map._rotPane, deg = map._rotDeg || 0;
  if (!pane) return;
  pane.style.transformOrigin = deg ? `${map._rotO.x}px ${map._rotO.y}px` : "";
  pane.style.transform = deg ? `rotate(${deg}deg)` : "";
  if (deg) map._container.style.setProperty("--map-unrot", `${-deg}deg`);
  else map._container.style.removeProperty("--map-unrot");
  const needle = map._mp && map._mp.north && map._mp.north.querySelector(".needle");
  if (needle) needle.style.transform = deg ? `rotate(${deg}deg)` : ""; // 바늘은 지도의 북쪽을 가리킨다
}

/** 도는 중심을 화면 가운데(C - T)로 다시 잡는다. 돌린 지도는 지도 칸 자리 T 를 같이 옮겨 그림을 그대로 둔다:
 *  T' + O' + R(p - O') = T + O + R(p - O) 이고 O' = C - T' 이면 T' = R⁻¹(T + (I - R)(O - C)) */
function rePivot(map) {
  if (!map._rotPane) return;
  const C = map.getSize().divideBy(2), T = map._getMapPanePos(), deg = map._rotDeg || 0;
  let Tn = T;
  if (deg && map._rotO) {
    const v = map._rotO.subtract(C);
    Tn = spin(T.add(v).subtract(spin(v, deg)), -deg);
    if (Tn.distanceTo(T) > 0.01) {
      L.DomUtil.setPosition(map._mapPane, Tn);
      map._lastCenter = null; // getCenter 가 지난 가운데를 돌려주지 않게(지도 칸이 우연히 (0, 0)에 와도)
    }
  }
  map._rotO = C.subtract(Tn);
  spinPane(map);
}
const pivotOff = (map) => map.getSize().divideBy(2).subtract(map._getMapPanePos()).distanceTo(map._rotO) > 0.01;

/** 각도를 deg 로(ms 동안, 0 이면 바로). 화면 가운데를 중심으로 돈다. 끝나면 turnSettle */
function turnTo(map, deg, ms) {
  turnStop(map);
  rePivot(map);
  const from = map._rotDeg || 0, d = norm180(deg - from);
  if (!ms || !d) { map._rotDeg = deg; spinPane(map); turnSettle(map); return; }
  const t0 = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - t0) / ms);
    map._rotDeg = t < 1 ? norm180(from + d * easeStandard(t)) : deg;
    spinPane(map);
    if (t < 1) map._rotAnim = requestAnimationFrame(step);
    else { map._rotAnim = 0; turnSettle(map); }
  };
  map._rotAnim = requestAnimationFrame(step);
}
function turnStop(map) {
  if (map._rotAnim) { cancelAnimationFrame(map._rotAnim); map._rotAnim = 0; }
}

/** 돌기를 마쳤다: 북쪽 맞추기 버튼(돌렸을 때만), 그 각도의 최소 배율, 화면 기준으로 핀 묶음과 라벨을 다시 놓기(확대 애니메이션 중이면 끝난 뒤 zoomend·moveend 가 놓는다) */
function turnSettle(map) {
  const mp = map._mp, deg = map._rotDeg || 0;
  if (!deg) map._rotOn = false; // 다음에 다시 그릴 때부터 화면 크기 그대로 그린다
  if (mp) mapBtnShow(mp, mp.north, deg !== 0, deg === 0);
  map.options.minZoom = mapMinZoom(map);
  map.fire("zoomlevelschange");
  if (mp && mp.data && !map._animatingZoom) { placeMarks(mp); drawStubs(mp); backCheck(mp); placeLegLabels(mp); placeLabels(mp); }
}

/** 요일이나 후보를 바꾸면 북쪽이 위(renderMap). 돌리던 손가락과 애니메이션도 멈춘다 */
function turnReset(mp) {
  const { map } = mp;
  if (map.pinchTurn) map.pinchTurn.cancel();
  turnStop(map);
  map._rotDeg = 0;
  map._rotOn = false;
  rePivot(map);
  mapBtnShow(mp, mp.north, false);
}

/** 있다가 없다가 하는 지도 버튼(북쪽 맞추기, 원래 위치로)을 보이거나 숨긴다. fade 면 dur-fade 로 나타나고 사라진다(동작 줄이기면 바로) */
function mapBtnShow(mp, btn, on, fade = false) {
  if (!btn) return;
  const soft = fade && !reduceMotion.matches;
  clearTimeout(btn.outTimer);
  if (on) {
    if (soft && btn.hidden) { btn.classList.add("is-out"); btn.hidden = false; void btn.offsetWidth; }
    btn.hidden = false;
    btn.classList.remove("is-out");
    return;
  }
  if (btn.hidden) return;
  if (btn.contains(document.activeElement)) mp.el.focus({ preventScroll: true }); // 사라지는 버튼에 있던 초점은 지도로(167판)
  const gone = () => { btn.hidden = true; btn.classList.remove("is-out"); };
  if (!soft) { gone(); return; }
  btn.classList.add("is-out");
  btn.outTimer = setTimeout(gone, 150);
}

/** '북쪽 위로': 북쪽이 위로 돌아온다(200ms, 동작 줄이기면 바로) */
function northUp(mp) {
  if (!mp.map._rotDeg) return;
  turnTo(mp.map, 0, reduceMotion.matches ? 0 : 200);
}

/** 그 지도의 그림 층(바탕 타일 층, 칸마다의 선 SVG): 돌기 시작하면 어느 각도에도 모서리가 비지 않게 다시 맞춘다(타일 층은 대각선 원을 덮는 타일을 더 만든다) */
const turnRenderers = (map) => [map._renderer, ...Object.values(map._paneRenderers || {}), map._mp && map._mp.base].filter((r) => r && r._map);

/** 두 손가락: 확대·이동, 각도가 ROT_START 넘게 바뀌면 돌기도(Leaflet touchZoom 을 대신한다. 손가락 사이 가운데 자리가 손가락을 따라간다).
 *  빈 땅이 보이지 않게 따라가는 동안에도 그 각도의 최소 배율과 가운데 범위로 묶는다. 놓을 때 북쪽 ±ROT_SNAP 이면 북쪽으로 붙인다(150ms) */
const PinchTurn = typeof L === "undefined" ? null : L.Handler.extend({
  addHooks() {
    L.DomUtil.addClass(this._map._container, "leaflet-touch-zoom"); // touch-action: none(브라우저가 페이지를 확대하지 않게)
    L.DomEvent.on(this._map._container, "touchstart", this._start, this);
  },
  removeHooks() {
    L.DomUtil.removeClass(this._map._container, "leaflet-touch-zoom");
    L.DomEvent.off(this._map._container, "touchstart", this._start, this);
    this.cancel();
  },
  cancel() {
    if (!this._on) return;
    this._on = false;
    L.Util.cancelAnimFrame(this._raf);
    L.DomEvent.off(document, "touchmove", this._move, this);
    L.DomEvent.off(document, "touchend touchcancel", this._end, this);
  },
  /** 처음 두 손가락의 자리(identifier 로 따라간다: touches 의 차례가 바뀌어도 각도가 180° 튀지 않게) */
  _pts(e) {
    const map = this._map, t = [...e.touches], ids = this._ids || [];
    const a = t.find((x) => x.identifier === ids[0]) || t[0], b = t.find((x) => x.identifier === ids[1] && x !== a) || t.find((x) => x !== a);
    return [map.mouseEventToContainerPoint(a), map.mouseEventToContainerPoint(b)];
  },
  _start(e) {
    const map = this._map;
    if (!e.touches || e.touches.length !== 2 || map._animatingZoom || this._on) return;
    this._ids = [e.touches[0].identifier, e.touches[1].identifier];
    const [p1, p2] = this._pts(e);
    map._stop();
    turnStop(map); // 북쪽으로 돌아가던 중이면 그 자리에서 잡는다
    rePivot(map);
    this._mid = map.getSize().divideBy(2);
    this._ll = map.containerPointToLatLng(p1.add(p2).divideBy(2)); // 손가락 사이 가운데의 자리
    this._d0 = p1.distanceTo(p2) || 1;
    this._a0 = angleOf(p1, p2);
    this._z0 = this._zoom = map.getZoom();
    this._deg = map._rotDeg || 0;
    this._center = map.getCenter();
    this._turning = this._moved = false;
    this._on = true;
    L.DomEvent.on(document, "touchmove", this._move, this);
    L.DomEvent.on(document, "touchend touchcancel", this._end, this);
    L.DomEvent.preventDefault(e);
  },
  _move(e) {
    if (!this._on || !e.touches || e.touches.length !== 2) return;
    const map = this._map, [p1, p2] = this._pts(e), a = angleOf(p1, p2);
    if (!this._turning && Math.abs(norm180(a - this._a0)) > ROT_START) {
      // 여기서부터 돈다(그때까지 비튼 15°는 버린다: 돌기 시작에 그림이 튀지 않게). 바탕과 선은 어느 각도에도 모서리가 비지 않게 다시 그린다
      this._turning = true;
      this._aRef = a;
      this._degRef = this._deg;
      map._rotOn = true;
      for (const r of turnRenderers(map)) r._update();
    }
    const deg = this._turning ? norm180(this._degRef + norm180(a - this._aRef)) : this._deg;
    const zoom = Math.min(map.getMaxZoom(), Math.max(mapMinZoom(map, deg), map.getScaleZoom(p1.distanceTo(p2) / this._d0, this._z0)));
    // 손가락 사이 가운데(mid)에 처음 그 자리가 오게: 화면 = C + R(각도)(그 자리 - 가운데) 에서 가운데를 푼다
    const c = map.unproject(map.project(this._ll, zoom).subtract(spin(p1.add(p2).divideBy(2).subtract(this._mid), -deg)), zoom);
    this._center = limitAt(map, c, zoom, deg);
    this._zoom = zoom;
    this._deg = deg;
    if (!this._moved) { map._moveStart(true, false); this._moved = true; }
    L.Util.cancelAnimFrame(this._raf);
    this._raf = L.Util.requestAnimFrame(this._frame, this, true);
    L.DomEvent.preventDefault(e);
  },
  _frame() {
    const map = this._map;
    map._stop(); // 한 손가락 끌기의 관성이 두 손가락 사이에 시작됐으면 멈춘다
    if (pivotOff(map)) rePivot(map); // 지난 각도로 중심을 가운데에(그림 그대로) 잡은 뒤 새 각도로
    map._rotDeg = this._deg;
    spinPane(map);
    if (this._deg && map._mp) mapBtnShow(map._mp, map._mp.north, true);
    map._move(this._center, this._zoom, { pinch: true, round: false });
  },
  _end(e) {
    if (!this._on || (e && e.touches && e.touches.length >= 2)) return;
    if (!this._moved) { this.cancel(); return; }
    const map = this._map;
    L.Util.cancelAnimFrame(this._raf);
    this._frame(); // 마지막 자리를 바로 그린다(그사이 다시 그리면 선을 다시 셈하게 아직 손가락을 따라가는 중으로 둔다)
    this.cancel();
    const deg = map._rotDeg || 0, snap = deg !== 0 && Math.abs(deg) <= ROT_SNAP;
    map.options.minZoom = mapMinZoom(map, snap ? 0 : deg);
    map.fire("zoomlevelschange");
    const z = map._limitZoom(this._zoom);
    if (map.options.zoomAnimation) map._animateZoom(this._center, z, true, map.options.zoomSnap);
    else map._resetView(this._center, z);
    if (snap) turnTo(map, 0, map.options.zoomAnimation ? 150 : 0); // 관성으로 더 돌지 않는다
    else turnSettle(map);
  },
});

// ---------------------------------------------------------------- 원래 위치로
// 231판(QA 12/24): 같은 쪽으로 두 번만 밀어도 그날 핀과 선이 다 화면 밖으로 나가고, 돌아오려면 화면을 나갔다 오거나 요일을 바꿔야 했다.
// 동선이 지도에서 사라졌을 때만 뜨는 버튼이고, 누르면 그 요일을 열 때의 맞춤을 그대로 다시 한다(북쪽도 위로).
const GONE_EDGE = 12; // 지도 칸 가장자리에서 이만큼 안쪽까지 들어온 것만 보이는 것으로 친다(조금 걸친 핀만 남은 지도에서도 뜨게)

/** 버튼을 잇고, 지도에 댄 손가락과 지도가 움직이는 중인지를 센다(makeMap 에서 한 번).
 *  손가락을 대고 있는 동안에는 뜨지도 사라지지도 않는다: 미끄러지는 지도를 손으로 잡을 때와 두 손가락 가운데 하나만 뗄 때도 moveend 가 온다.
 *  다 뗐을 때 지도가 서 있으면 바로 보고, 아직 움직이면 멈출 때의 moveend 가 본다(끌다가 놓으면 pointerup 이 dragend 보다 먼저 온다) */
function backInit(mp) {
  const { map, el } = mp;
  mp.backBtn = el.parentElement.querySelector(".map-back");
  mp.backBtn.addEventListener("click", () => { if (state.result) renderMap(mp, currentEv(), state.day, { fade: true }); });
  map.on("movestart", () => { mp.moving = true; });
  el.addEventListener("pointerdown", (e) => { if (e.isPrimary) mp.held.clear(); mp.held.add(e.pointerId); });
  for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, (e) => {
    if (mp.held.delete(e.pointerId) && !mp.moving && mp.data && backCheck(mp)) { placeLegLabels(mp); placeLabels(mp); }
  }, true);
}

/** 그날 핀(⌂, 묶인 핀)과 선(⌂ 가는 파선, 핀과 잇는 점선)이 지도에서 다 사라졌나 */
function dayGone(mp) {
  const { map, data } = mp, size = map.getSize(), view = [GONE_EDGE, GONE_EDGE, size.x - GONE_EDGE, size.y - GONE_EDGE];
  const pins = (mp.pins || []).map((pin) => [pin.at, pin.w / 2]).concat(data.homeAt ? [[data.homeAt, 12]] : []);
  const seen = ([at, hw]) => { const p = map.latLngToContainerPoint(at); return boxHit([p.x - hw, p.y - 12, p.x + hw, p.y + 12], view); };
  return pins.length > 0 && !pins.some(seen) && !routeSegs(mp).some(([a, b]) => boxSegDist(view, a, b) === 0);
}

/** 동선이 사라졌으면 버튼을 보이고, 다시 보이면 숨긴다. 이름표가 버튼을 피하니 placeLegLabels, placeLabels 보다 먼저 부른다. → 버튼이 바뀌었으면 true */
function backCheck(mp) {
  if (mp.held.size) return false;
  const btn = mp.backBtn, box = mp.el.parentElement, on = dayGone(mp), was = !btn.hidden && !btn.classList.contains("is-out");
  // 출처의 위 끝까지: 지도 폭, 글자 크기, 간행심사 번호에 따라 한 줄에서 세 줄이고, 전체 화면 지도에서 번호표가 비면 안전 영역만큼 올라가 있다
  if (on) box.style.setProperty("--attr-h", `${box.getBoundingClientRect().bottom - box.querySelector(".map-attr").getBoundingClientRect().top}px`);
  if (on !== was) mapBtnShow(mp, btn, on, true);
  return on !== was;
}

// 수업 뒤 출발·도착 자리로 가는 길: ⌂ 핀과 같은 색(home) 파선 + 흰 테두리, 경로선 옆으로 7px 비켜서(같은 길을 되짚어도 경로선이 가려지지 않게)
const RETURN_OFFSET = 7, RETURN_DASH = "8 6";
const RETURN_KEY = '<svg class="line-key" width="20" height="8" viewBox="0 0 20 8" aria-hidden="true"><path d="M1 4H19" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="4 3"/></svg>';

/** 선을 진행 방향 오른쪽으로 px 만큼 평행하게 옮긴 점들(지금 배율의 layer 좌표). 모서리는 두 변 법선의 이등분선, 뾰족하면 2px 배까지만. */
function offsetPoints(map, line, px) {
  const pts = [];
  for (const ll of line) {
    const p = map.latLngToLayerPoint(ll);
    const q = pts[pts.length - 1];
    if (!q || Math.hypot(p.x - q.x, p.y - q.y) > 0.5) pts.push(p);
  }
  if (pts.length < 2) return pts;
  const normal = (a, b) => { const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy); return [-dy / d, dx / d]; };
  return pts.map((p, i) => {
    const n1 = i > 0 ? normal(pts[i - 1], p) : null;
    const n2 = i < pts.length - 1 ? normal(p, pts[i + 1]) : null;
    let ox, oy;
    if (n1 && n2) {
      const sx = n1[0] + n2[0], sy = n1[1] + n2[1], s = Math.hypot(sx, sy);
      if (s < 1) { ox = n2[0] * px; oy = n2[1] * px; } // 거의 되돌아가는 꺾임: 이음매 없이 다음 변 쪽으로
      else { const m = (2 * px) / s; ox = (sx / s) * m; oy = (sy / s) * m; }
    } else { const n = n1 || n2; ox = n[0] * px; oy = n[1] * px; }
    return L.point(p.x + ox, p.y + oy);
  });
}

function offsetLine(map, line, px) {
  const pts = offsetPoints(map, line, px);
  return pts.length < 2 ? line : pts.map((p) => map.layerPointToLatLng(p));
}

function drawReturn(mp) {
  mp.back.clearLayers();
  for (const lg of mp.data.legs) {
    if (!lg.home) continue;
    const off = offsetLine(mp.map, lg.line, RETURN_OFFSET);
    L.polyline(off, { pane: "ttw-back", className: "map-route-home-case", weight: 7, dashArray: RETURN_DASH, lineCap: "butt", lineJoin: "round", interactive: false }).addTo(mp.back);
    L.polyline(off, { pane: "ttw-back", className: "map-route-home", weight: 3, dashArray: RETURN_DASH, lineCap: "butt", lineJoin: "round", interactive: false }).addTo(mp.back);
  }
}

// 선 끝과 핀을 잇는 점선(10/3 사용자: 경로와 번호가 떨어져 있어 이상하다). 경로 자료는 건물 문 앞에서 끝나고 핀은 건물 자리(번호를 쓰는 자리)에
// 서서, 둘 사이가 보통 20~50m(가장 먼 301동은 100m) 벌어진다. 그 사이를 구간 선과 같은 색 점선으로 잇는다(지도 앱의 '길 끝에서 목적지까지').
// 실선을 핀까지 늘이지 않는 것은 건물을 가로지르는 길처럼 읽혀서고(일곱에 하나는 핀이 선 건물 면 밖을 많이 지난다), 핀을 문 앞으로 옮기지 않는 것은
// 들어간 문과 나오는 문이 다른 건물(16동은 문 사이 155m)에서 다음 구간이 다시 핀과 떨어지고 번호가 건물 밖 길 위에 서서다
// 점은 그 선의 굵기 그대로(수업 가는 길 4px, 출발·도착 자리로 가는 길 3px), 점 사이 3px. 테두리는 card 1px: 건물 위에서 route 점이
// 2.5:1(라이트)이라 3:1 에 못 미치는데, 선처럼 2px 를 두르면 흰 띠가 이어져 구슬 꿴 줄처럼 무거워진다. 테두리는 맨 아래 칸에 그려 어느 선도 덮지 않는다
// 한 핀에 닿는 점선은 선 끝이 서로 10px 안이면 하나만 긋는다(수업 가는 길 먼저. 10/3 디자인): 같은 문으로 들어가고 나오는 건물에서는 실선의 끝과
// 7px 비킨 파선의 시작이 나란해서, 둘 다 그으면 두 색 점이 겹친 채 핀까지 간다. 문이 다르면 둘 다 긋는다
const STUB = { route: { weight: 4, dashArray: "0.1 7" }, home: { weight: 3, dashArray: "0.1 6" } }, STUB_CASE = 1, STUB_NEAR = 10;

/** 건물 b 의 핀이 지금 서 있는 자리: 다른 수업 핀과 묶였으면 그 묶음 자리(placeMarks), 출발·도착 건물이면 ⌂. 핀이 없으면 null */
function pinSpot(mp, b) {
  const pin = (mp.pins || []).find((q) => q.bs.includes(b));
  return pin ? pin.at : b === mp.data.home ? mp.data.homeAt : null;
}

/** 구간 lg 의 그려진 선 양 끝에서 핀까지: [[선 끝, 핀 자리], …]. 출발·도착 자리로 가는 길은 옆으로 비킨 선의 끝에서. 2px 안쪽이면 없다 */
function legStubs(mp, lg) {
  const { map } = mp;
  const line = lg.home ? offsetLine(map, lg.line, RETURN_OFFSET) : lg.line, out = [];
  for (const [end, b] of [[line[0], lg.ends[0]], [line[line.length - 1], lg.ends[1]]]) {
    const pin = pinSpot(mp, b);
    if (!pin) continue;
    const p = map.latLngToLayerPoint(end), q = map.latLngToLayerPoint(pin);
    if (Math.hypot(p.x - q.x, p.y - q.y) >= 2) out.push([end, pin]); // 선 끝에서 시작해야 점 간격이 선 끝에 맞는다
  }
  return out;
}

/** 그릴 점선을 구간 순서대로: [구간 0 의 [[선 끝, 핀 자리], …], 구간 1 의 …]. 같은 핀에 닿고 선 끝이 STUB_NEAR 안인 것은 하나만 남긴다
 *  (수업 가는 길이 먼저, 그다음은 앞 구간) */
function dayStubs(mp) {
  const { map } = mp, legs = mp.data.legs, out = legs.map(() => []), kept = [];
  const order = legs.map((_, i) => i).sort((a, b) => Number(legs[a].home) - Number(legs[b].home)); // 안정 정렬: 같은 갈래는 구간 순서 그대로
  for (const i of order) {
    for (const s of legStubs(mp, legs[i])) {
      const p = map.latLngToLayerPoint(s[0]), pin = s[1];
      if (kept.some((k) => (k.pin === pin || (k.pin[0] === pin[0] && k.pin[1] === pin[1])) && Math.hypot(k.p.x - p.x, k.p.y - p.y) <= STUB_NEAR)) continue;
      kept.push({ pin, p });
      out[i].push(s);
    }
  }
  return out;
}

function drawStubs(mp) {
  mp.stubs.clearLayers();
  dayStubs(mp).forEach((stubs, i) => {
    const home = mp.data.legs[i].home, dots = home ? STUB.home : STUB.route;
    for (const seg of stubs) {
      const opt = { ...dots, lineCap: "round", interactive: false, ofHome: home };
      L.polyline(seg, { ...opt, weight: dots.weight + 2 * STUB_CASE, pane: "ttw-stub", className: "map-stub-case" }).addTo(mp.stubs);
      L.polyline(seg, { ...opt, pane: home ? "ttw-back" : "overlayPane", className: home ? "map-stub-home" : "map-stub" }).addTo(mp.stubs);
    }
  });
}

/** 지도 아래 번호표: 수업 순서 번호와 건물, 출발·도착, 점선(마지막 수업 뒤 출발·도착 자리로 가는 길)이 있으면 그 견본.
 *  '기숙사 가는 길'. '돌아가는 길'은 '빙 돌아가는 길(우회로)'로도 읽혀서, '수업 뒤 기숙사로'는 말이 어색해서 쓰지 않는다 */
function renderLegend(mp, legs, hasReturn) {
  const items = [];
  let n = 0;
  for (const l of legs) {
    if (!l.meeting) continue;
    n += 1;
    const where = l.meeting.building ? buildingLabel(l.meeting.building) : "미정"; // 장소 없음은 한 낱말(디자인 67판: 두 열에서 '강의실 미정'이 잘렸다)
    items.push(h("li", {}, srRow(String(n), where), h("span", { class: "num", "aria-hidden": "true" }, String(n)), h("span", { "aria-hidden": "true" }, where)));
  }
  if (items.length) items.push(h("li", {}, h("span", { class: "num home", "aria-hidden": "true" }, svg(HOME_PIN.replace('width="12" height="12"', 'width="10" height="10"'))), h("span", {}, placeLabel(state.result.home))));
  if (items.length && hasReturn) items.push(h("li", { class: "line" }, svg(RETURN_KEY), h("span", {}, `${placeLabel(state.result.home)} 가는 길`)));
  setKids(mp.legend, items);
}

function renderMap(mp, ev, day, { reveal = false, fade = false } = {}) {
  const { map } = mp;
  const R = state.result;
  turnReset(mp); // 요일이나 후보를 바꾸면 북쪽이 위(167판). 전체 화면 지도도 북쪽이 위인 채 연다
  mapBtnShow(mp, mp.backBtn, false, fade); // 맞추고 나면 동선이 다 보인다. 화면을 새로 열 때는 흐려지는 것도 안 보이게 바로
  mp.data = null; // 아래에서 배율을 맞추는 동안(zoomend·moveend) 앞 요일의 핀·라벨을 다시 놓지 않게
  const legs = ev.days[day] ? ev.legs.filter((l) => l.day === day) : [];
  // 선: 수업 가는 길(번호가 붙은 수업으로)은 실선, 마지막 수업 뒤 출발·도착 자리로 가는 길은 점선
  const homeLines = [], classLines = [], legLines = [];
  let num = 0; // 도착하는 수업의 번호(핀 번호와 같다)
  for (const l of legs) {
    if (l.meeting) num += 1;
    if (l.from === l.to) continue;
    let line = routeLine(state.routes, l.from, l.to);
    if (!line) {
      const a = coordOf(l.from), b = coordOf(l.to);
      if (!a || !b) continue;
      line = [a, b];
    }
    (l.meeting ? classLines : homeLines).push(line);
    const mins = Math.round(l.minutes);
    // 걷는 시간 라벨(출발·도착 자리로 가는 구간은 ⌂ 를 붙인다). 라벨 자리는 placeLegLabels 가 배율마다 고른다
    legLines.push({ line, home: !l.meeting, text: mins > 0 ? `${mins}분` : "", num: l.meeting ? num : 0, ends: [l.from, l.to] });
  }
  // 같은 길을 오가는 두 구간(301동 → 83동 → 301동)은 두 라벨이 한 길에 나란히 서서 어느 쪽이 어느 쪽인지 모른다. 이 라벨들에만 앞에
  // 도착하는 수업 번호를 붙인다(10/2 디자인: '2 26분', '3 32분'. ⌂ 19분의 ⌂ 처럼 '그 수업으로 가는 길'). ⌂ 구간은 ⌂ 가 이미 말한다
  const sameRoad = (a, b) => (a.ends[0] === b.ends[0] && a.ends[1] === b.ends[1]) || (a.ends[0] === b.ends[1] && a.ends[1] === b.ends[0]);
  for (const lg of legLines) lg.tag = !lg.home && lg.text && legLines.some((o) => o !== lg && !o.home && o.text && sameRoad(lg, o)) ? lg.num : 0;
  renderLegend(mp, legs, homeLines.length > 0); // 번호표를 먼저 채워야 지도 칸 높이가 정해진다
  mp.el.setAttribute("aria-label", `${DAY_KO[day]}요일 지도`);
  // 맞추는 동안 끌 수 있는 범위(maxBounds)를 풀었다가 맞춘 뒤 다시 건다(10/3 디자인 세션이 찾은 것). 걸어 둔 채 칸 크기나 최소 배율이 바뀌면
  // Leaflet 이 moveend 마다 0.25초 애니메이션으로 범위 안에 옮기는데(_panInsideMaxBounds), 그 애니메이션이 뒤이은 setView·fitBounds 와 엉킨다:
  // 남은 만큼 밀리거나(수업 없는 날 ⌂ 가 가운데에서 11~39px 벗어났다), 최소 배율이 올라간 날은 맞춘 뒤에 최소 배율로 되돌아간다
  // (폰 320·태블릿 768 에서 수업 없는 날이 캠퍼스 전체로 열려 ⌂ 가 위에서 잘렸다). 그래서 같은 요일은 어디서 넘어와도 같은 자리·같은 배율이다
  const limit = map.options.maxBounds;
  if (limit) map.setMaxBounds(null);
  map.invalidateSize();
  applyMinZoom(map);
  mp.lines.clearLayers();
  const homeAt = coordOf(R.home);
  const stops = [], pts = homeAt ? [homeAt] : [];
  let n = 0;
  for (const l of legs) {
    if (!l.meeting) continue;
    n += 1;
    const at = l.meeting.building ? coordOf(l.meeting.building) : null;
    if (at && l.meeting.building !== R.home) stops.push({ at, nums: [n], names: [l.meeting.section.name], b: l.meeting.building });
  }
  for (const line of [...classLines, ...homeLines]) pts.push(...line);
  // 선 모양: 수업 가는 길은 route 4px 실선 + card 2px 테두리. 출발·도착 자리로 가는 길은 경로선 아래 칸에 ⌂ 색 파선(drawReturn, 배율이 정해진 뒤)
  const drawn = [];
  for (const line of classLines) drawn.push(L.polyline(line, { className: "map-route-case", weight: 8, lineCap: "round", lineJoin: "round", interactive: false }).addTo(mp.lines));
  for (const line of classLines) drawn.push(L.polyline(line, { className: "map-route", weight: 4, lineCap: "round", lineJoin: "round", interactive: false }).addTo(mp.lines));
  for (const st of stops) pts.push(st.at);
  // 요일·순위를 바꾸면 그날 경로 전체가 들어오게(애니메이션 없이). 핀이 오른쪽 위 버튼(크게 보기, 확대·축소), 오른쪽 아래 저작권 표기와
  // 핀 오른쪽 건물 번호에 가리지 않게 가장자리를 비운다. 폰의 작은 지도는 폭이 좁아 위쪽을 비운다
  const k = remPx() / 16; // 글자를 키우면 저작권 표기도 커진다
  const attr = mp.el.parentElement.querySelector(".map-attr"); // 좁은 지도에서는 저작권 표기가 두 줄이 된다
  const top = Math.max(mp.full || mp.buttons ? 40 : 56, Math.round(24 + 16 * k)), bottom = Math.max(32, Math.round(16 + 16 * k), (attr ? attr.offsetHeight : 0) + 8);
  const pad = mp.full ? { paddingTopLeft: [24, top], paddingBottomRight: [68, bottom] }
    : mp.buttons ? { paddingTopLeft: [20, top], paddingBottomRight: [56, bottom] } : { paddingTopLeft: [20, top], paddingBottomRight: [20, bottom] };
  if (pts.length > 1) {
    const bounds = L.latLngBounds(pts), fit = { ...pad, maxZoom: 17, animate: false };
    map.fitBounds(bounds, fit);
    // 묶인 핀(2·3·4·5·6)은 한 핀보다 넓다. 가장자리 밖으로 잘리면 그만큼 더 비우고 다시 맞춘다(묶음은 배율마다 달라서 몇 번 본다).
    // 맨 아래 핀이 오른쪽 아래 저작권 표기 밑에 걸려도 그만큼 아래를 더 비운다(아래 여백은 선 끝 기준이라 핀 반지름만큼 모자랄 수 있다).
    // 배율이 그대로면 더 비운 폭의 반만큼만 옮겨지므로 둘째부터는 두 배로 비운다
    for (let i = 0; i < 4; i++) {
      const w = map.getSize().x;
      const host = mp.el.getBoundingClientRect(), ar = attr ? attr.getBoundingClientRect() : null;
      const attrLeft = ar && ar.width ? ar.left - host.left : Infinity, attrTop = ar && ar.width ? ar.top - host.top : Infinity;
      let l = 0, r = 0, under = 0;
      const pins = groupStops(map, stops).map((pin) => [map.latLngToContainerPoint(pin.at), pin.w]);
      if (homeAt) pins.push([map.latLngToContainerPoint(homeAt), 24]);
      for (const [pt, pw] of pins) {
        l = Math.max(l, 4 + pw / 2 - pt.x);
        r = Math.max(r, pt.x + pw / 2 + 4 - w);
        if (pt.x + pw / 2 > attrLeft && pt.y + 12 - attrTop > 0.5) under = Math.max(under, pt.y + 12 + 2 - attrTop); // 걸렸을 때만, 2px 띄운다
      }
      if (l < 1 && r < 1 && under < 1) break;
      const more = (v) => (v < 1 ? 0 : Math.ceil(v) * (i ? 2 : 1));
      fit.paddingTopLeft = [fit.paddingTopLeft[0] + more(l), fit.paddingTopLeft[1]];
      fit.paddingBottomRight = [fit.paddingBottomRight[0] + more(r), fit.paddingBottomRight[1] + more(under)];
      map.fitBounds(bounds, fit);
    }
  } else if (pts.length) map.setView(pts[0], 16, { animate: false }); // 수업 없는 날: 출발·도착 자리를 가운데에, 배율 16
  if (limit) { map.panInsideBounds(limit, { animate: false }); map.setMaxBounds(limit); } // 범위 밖이면 애니메이션 없이 안으로 옮긴 뒤 다시 건다
  mp.data = { stops, legs: legLines, homeAt, home: R.home }; // home: 결과가 지워진 뒤(입력 화면에서 과목을 바꾼 뒤)에도 지도가 옮겨지면 다시 그린다
  drawReturn(mp);
  placeMarks(mp);
  drawStubs(mp); // 핀 자리(묶음)가 정해진 뒤에
  placeLegLabels(mp);
  placeLabels(mp);
  if (reveal && !reduceMotion.matches) revealRoute(mp, drawn);
}

/** 지금 배율에서 겹치는 수업 핀을 묶는다: [{at, nums, names, bs, label '2·3', w 핀 폭}] */
function groupStops(map, stops) {
  const merged = [];
  for (const st of stops) {
    const pt = map.latLngToContainerPoint(st.at);
    const near = merged.find((m) => Math.abs(m.pt.x - pt.x) < 24 && Math.abs(m.pt.y - pt.y) < 24);
    if (near) {
      near.nums.push(...st.nums);
      near.names.push(...st.names);
      if (!near.bs.includes(st.b)) near.bs.push(st.b);
    } else merged.push({ at: st.at, pt, nums: [...st.nums], names: [...st.names], bs: [st.b] });
  }
  for (const st of merged) {
    st.label = st.nums.join("·");
    st.w = st.label.length > 1 ? 12 + 7 * st.label.length : 24;
  }
  return merged;
}

/** 핀. 화면에서 겹치는 수업 핀은 1·2 로 묶는다(배율이 바뀔 때마다 다시). 구간 라벨은 placeLegLabels. */
function placeMarks(mp) {
  const { map, marks, data } = mp;
  marks.clearLayers();
  const merged = groupStops(map, data.stops);
  if (data.homeAt) {
    L.marker(data.homeAt, { keyboard: false, interactive: false,
      icon: L.divIcon({ className: "", html: `<div class="pin home" role="img" aria-label="${esc(placeLabel(data.home))}">${HOME_PIN}</div>`, iconSize: [24, 24], iconAnchor: [12, 12] }) }).addTo(marks);
  }
  for (const st of merged) {
    const name = [st.label, ...new Set(st.names), st.bs.map(buildingLabel).join("·")].join(", "); // 1, 동물생화학 2, 26동
    L.marker(st.at, { keyboard: false, interactive: false, zIndexOffset: 100,
      icon: L.divIcon({ className: "", html: `<div class="pin" role="img" aria-label="${esc(name)}">${st.label}</div>`, iconSize: [st.w, 24], iconAnchor: [st.w / 2, 12] }) }).addTo(marks);
  }
  mp.pins = merged;
}

/** 지도 글자 폭(px). 굵기 w 의 12px(지도 그림 글자는 px 고정). 그 글의 글자가 다 든 글꼴로 잰 폭은 그대로 두고, 아직 받지 못한 글꼴 조각이 있던 폭만
 *  글꼴을 더 받은 뒤(loadingdone) 다시 잰다. 전에는 loadingdone 마다 다 비워서 글꼴 조각을 받을 때마다 지도 글을 모두 다시 쟀다(백엔드 11/28 '지도 버벅임' ②) */
const mapTextW = (() => {
  const cache = new Map();
  let round = 0; // loadingdone 차례
  if (document.fonts) document.fonts.addEventListener("loadingdone", () => { round++; });
  return (w, text) => {
    const k = `${w} ${text}`;
    let v = cache.get(k);
    if (v === undefined || (v.round >= 0 && v.round !== round)) {
      const font = `${w} 12px ${mapColors().font}`;
      canvas.font = font;
      let done = true;
      try { done = !document.fonts || document.fonts.check(font, text); } catch { done = true; }
      v = { w: canvas.measureText(text).width, round: done ? -1 : round };
      cache.set(k, v);
    }
    return v.w;
  };
})();
/** 지도 위에 떠 있는 것(오른쪽 위의 크게 보기, 마우스·전체 화면 지도의 확대·축소, 돌렸을 때의 북쪽 맞추기, 아래쪽의 원래 위치로와 저작권 표기)의 상자, 지도 칸 좌표 [x0, y0, x1, y1]. */
function mapOverBoxes(mp) {
  const host = mp.el.getBoundingClientRect(), out = [];
  for (const el of mp.el.parentElement.querySelectorAll(".map-expand > span, .leaflet-control-zoom, .map-north:not([hidden]) > span, .map-back:not([hidden]):not(.is-out), .map-attr")) {
    const r = el.getBoundingClientRect();
    if (r.width) out.push([r.left - host.left - 2, r.top - host.top - 2, r.right - host.left + 2, r.bottom - host.top + 2]);
  }
  return out;
}

/** 수업이 있는 날 핀 옆 건물 번호 [{ pin, text, lines(많이 확대하면 이름), side, dx, box }]. 핀 오른쪽, 왼쪽, 아래, 위 가운데 걸리는 것이 없는 첫 자리에 두고, 다 걸리면
 *  적지 않는다(지도 아래 번호표에 같은 동이 있다). 걸리는 것: 지도 끝, 떠 있는 버튼과 저작권 표기, 다른 핀(⌂ 도), 먼저 놓은 번호. 전에는 오른쪽에 다른 핀이 있는지 보지 않아서
 *  번호가 그 핀 밑에 깔렸다(QA 12/25, 디자인 241판). dx: 위아래에 둔 번호가 끝에 걸리지 않게 옆으로 민 만큼. box: 구간 라벨과 다른 건물 이름이 비킬 상자(화면 좌표) */
function pinTags(mp, withName) {
  const { map, data } = mp, { x: W, y: H } = map.getSize(), spots = mp.pins || [], out = [];
  const dot = (at, w) => { const p = map.latLngToContainerPoint(at); return [p.x - w / 2 - 1, p.y - 12, p.x + w / 2 + 1, p.y + 12]; };
  const pins = spots.map((pin) => dot(pin.at, pin.w)), over = mapOverBoxes(mp).concat(data.homeAt ? [dot(data.homeAt, 24)] : []);
  spots.forEach((pin, i) => {
    const { x, y } = map.latLngToContainerPoint(pin.at), hw = pin.w / 2;
    const text = pin.bs.map((b) => hubName(b) || b).join("·"), lines = withName ? tagLines(pin.bs) : [];
    const w = Math.max(mapTextW(700, text), ...lines.map((s) => mapTextW(500, s))) + 4, h = 14 * (1 + lines.length); // 줄 높이 14
    const dx = Math.max(4 + w / 2 - x, Math.min(0, W - 4 - w / 2 - x));
    const wall = [...over, ...pins.filter((_, k) => k !== i), ...out.map((t) => t.box)];
    const free = (b) => b[0] >= 4 && b[1] >= 4 && b[2] <= W - 4 && b[3] <= H - 4 && !wall.some((q) => boxHit(b, q));
    const at = { right: [x + hw + 3, y - h / 2, x + hw + 3 + w, y + h / 2], left: [x - hw - 3 - w, y - h / 2, x - hw - 3, y + h / 2] };
    if (x >= hw && x <= W - hw && y >= 12 && y <= H - 12) { // 위아래는 핀이 다 보일 때만(지도를 끌거나 키워서 핀이 나가면 번호도 따라 나간다)
      at.below = [x + dx - w / 2, y + 14, x + dx + w / 2, y + 14 + h];
      at.above = [x + dx - w / 2, y - 14 - h, x + dx + w / 2, y - 14];
    }
    const side = Object.keys(at).find((k) => free(at[k]));
    if (side) out.push({ pin, text, lines, side, dx, box: at[side].map((v, k) => (k < 2 ? v - 2 : v + 2)) });
  });
  return out;
}

// ---- 구간 라벨 자리
// 10/1 밤 사용자 제보: 두 구간이 함께 지나는 길에 놓인 '12분'이 어느 구간 것인지 한눈에 안 들어왔다(구간 길이의 가운데에 두던 때).
// 이제 라벨은 그 구간만 지나는 자리(다른 구간 선에서 LABEL_SEP 넘게 떨어진 자리) 가운데 가장 긴 토막의 가운데에 둔다. 그런 자리가
// 없으면(다른 구간과 같은 길만 지나면) 다른 선에서 가장 먼 자리. 목표는 선 모양으로만 정해서 지도를 옮겨도 그대로이고, 목표가 핀·핀 옆
// 건물 번호·다른 라벨·지도 버튼·저작권 표기에 걸리거나 화면 밖이면 목표에서 가까운 자리를 고른다(그 구간만 지나는 자리부터).
// 둘 데가 없으면 숨긴다(가이드: 다른 라벨·핀과 겹치면 숨긴다). 그 구간만 지나는 자리가 짧은 라벨부터 자리를 잡는다
const LABEL_SEP = 8; // 다른 구간 선의 가운데에서 라벨 상자까지: 경로선 테두리 반폭 4px + 틈 4px
const LABEL_H = 18; // .leg-label: 줄 16px + 위아래 1px

const boxHit = (a, b) => !(a[2] <= b[0] || a[0] >= b[2] || a[3] <= b[1] || a[1] >= b[3]);

/** 축에 맞춘 상자 r = [x0, y0, x1, y1] 과 선분 ab 사이 거리(겹치면 0). */
function boxSegDist(r, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  let t0 = 0, t1 = 1; // Liang–Barsky: 선분이 상자를 지나는지
  const clip = (p, q) => {
    if (p === 0) return q >= 0;
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
    return true;
  };
  if (clip(-dx, a.x - r[0]) && clip(dx, r[2] - a.x) && clip(-dy, a.y - r[1]) && clip(dy, r[3] - a.y)) return 0;
  const toBox = (p) => Math.hypot(Math.max(r[0] - p.x, 0, p.x - r[2]), Math.max(r[1] - p.y, 0, p.y - r[3]));
  const l2 = dx * dx + dy * dy;
  const toSeg = (x, y) => { const t = l2 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2)) : 0; return Math.hypot(x - a.x - t * dx, y - a.y - t * dy); };
  return Math.min(toBox(a), toBox(b), toSeg(r[0], r[1]), toSeg(r[2], r[1]), toSeg(r[0], r[3]), toSeg(r[2], r[3]));
}

function placeLegLabels(mp) {
  const { map, data } = mp;
  mp.legLabels.clearLayers();
  mp.boxes = [];
  mp.tags = [];
  if (!data) return;
  const size = map.getSize(), at = (ll) => map.latLngToContainerPoint(ll); // 화면 좌표(지도 칸 왼쪽 위가 0, 0. 돌린 지도도 화면 기준으로 피한다, 167판)
  const withName = map.getZoom() >= 17.25;
  // 피할 상자(화면 좌표): 핀과 핀 옆 건물 번호, 지도 위 버튼(크게 보기, 확대·축소, 북쪽 맞추기, 원래 위치로)과 저작권 표기
  const pins = [];
  if (data.homeAt) { const p = at(data.homeAt); pins.push([p.x - 14, p.y - 14, p.x + 14, p.y + 14]); }
  for (const pin of mp.pins || []) {
    const p = at(pin.at), hw = pin.w / 2;
    pins.push([p.x - hw - 2, p.y - 14, p.x + hw + 2, p.y + 14]);
  }
  mp.tags = pinTags(mp, withName); // 뒤이어 부르는 placeLabels 가 이 자리에 적는다
  const avoid = mp.tags.map((t) => t.box);
  const ui = [];
  const host = mp.el.getBoundingClientRect();
  for (const el of mp.el.parentElement.querySelectorAll(".map-expand, .leaflet-control-zoom, .map-attr, .map-north:not([hidden]), .map-back:not([hidden]):not(.is-out)")) {
    const r = el.getBoundingClientRect();
    if (r.width) ui.push([r.left - host.left - 4, r.top - host.top - 4, r.right - host.left + 4, r.bottom - host.top + 4]);
  }
  avoid.push(...pins, ...ui);
  const view = [4, 4, size.x - 4, size.y - 4];
  // 구간 선(화면 좌표). 출발·도착 자리로 가는 길은 그려진 대로 오른쪽으로 비킨 선
  const lines = data.legs.map((lg) => legScreen(map, lg));
  const seg = (a, b) => [a, b, Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)];
  // 선 끝과 핀을 잇는 점선(그려진 것만)도 그 구간의 선으로 친다(다른 구간 라벨이 그 위에 서지 않게). 라벨 후보 자리는 길 위(lines)에서만 고른다
  const stubs = dayStubs(mp);
  const segs = lines.map((pts, i) => pts.slice(1).map((b, k) => seg(pts[k], b))
    .concat(stubs[i].map(([a, b]) => seg(at(a), at(b)))));
  const isHome = data.legs.map((lg) => lg.home);
  const CAP = 32; // 이보다 먼 선은 볼 필요가 없다
  /** 상자 r 에서 i 아닌 구간 선까지 가장 가까운 거리: [모든 선, 수업 가는 길(실선)만]. */
  const sepOf = (i, r) => {
    let all = CAP, cls = CAP;
    for (let j = 0; j < segs.length; j++) {
      if (j === i) continue;
      for (const [a, b, x0, y0, x1, y1] of segs[j]) {
        const d0 = isHome[j] ? all : cls; // 이 선이 줄일 수 있는 값
        if (x0 > r[2] + d0 || x1 < r[0] - d0 || y0 > r[3] + d0 || y1 < r[1] - d0) continue;
        const d = boxSegDist(r, a, b);
        all = Math.min(all, d);
        if (!isHome[j]) cls = Math.min(cls, d);
        if (!cls) return [0, 0];
      }
    }
    return [all, cls];
  };
  /** 구간 i 의 선이 다른 수업 구간 선과 3px 안에 겹치는 길이 비율. 거의 1 이면 같은 길을 되짚는 구간(301 → 83 → 301). */
  const overlap = (i) => {
    const pts = lines[i];
    let tot = 0, hit = 0;
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1], b = pts[k], len = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.ceil(len / 4));
      for (let m = 0; m < n; m++) {
        const t = (m + 0.5) / n, p = L.point(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
        tot += len / n;
        if (segs.some((sg, j) => j !== i && !isHome[j] && sg.some(([c, d, x0, y0, x1, y1]) => p.x >= x0 - 3 && p.x <= x1 + 3 && p.y >= y0 - 3 && p.y <= y1 + 3
          && L.LineUtil.pointToSegmentDistance(p, c, d) <= 3))) hit += len / n;
      }
    }
    return tot ? hit / tot : 1;
  };
  // 후보 자리마다 다른 선까지의 거리, 목표, 아무 데나 둘 수 있는지는 선 모양으로만 정해진다: 배율과 각도가 같으면(지도를 옮기기만 했으면) 앞서 셈한 것을
  // 지금 자리로 옮겨 쓴다(손을 뗄 때마다 sepOf 를 다시 셈하지 않는다. 백엔드 11/28 '지도 버벅임' ②). 라벨 폭이 바뀌면(글꼴을 받아서) 그 구간만 다시 셈한다
  const memoKey = `${map.getZoom()} ${map._rotDeg || 0}`;
  if (!mp.legMemo || mp.legMemo.data !== data || mp.legMemo.key !== memoKey) mp.legMemo = { data, key: memoKey, legs: [] };
  const memo = mp.legMemo.legs;
  const items = [];
  data.legs.forEach((lg, i) => {
    const pts = lines[i];
    if (!lg.text || pts.length < 2) return;
    // 상자: 좌우 6px, ⌂ 10px + 2px, 수업 번호(.num 16px 원, 왼쪽 -4px·오른쪽 4px 여백)
    const numW = lg.tag ? Math.max(16, Math.ceil(mapTextW(700, String(lg.tag))) + 8) : 0;
    const hw = (Math.ceil(mapTextW(500, lg.text)) + 12 + (lg.home ? 12 : 0) + numW) / 2 + 1, hh = LABEL_H / 2 + 1;
    const o = pts[0]; // 후보 자리는 구간 첫 점에서 떨어진 만큼으로 적어 둔다
    let mm = memo[i];
    if (!mm || mm.hw !== hw) {
      const cum = [0];
      for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y));
      const len = cum[cum.length - 1];
      const step = Math.max(3, len / 160), end = Math.min(12, len / 2);
      const cands = [];
      for (let s = end, k = 1; s <= len - end + 1e-6; s += step) {
        while (k < cum.length - 1 && cum[k] < s) k++;
        const segLen = cum[k] - cum[k - 1], t = segLen ? (s - cum[k - 1]) / segLen : 0;
        const x = pts[k - 1].x + (pts[k].x - pts[k - 1].x) * t, y = pts[k - 1].y + (pts[k].y - pts[k - 1].y) * t;
        const [sep, cls] = sepOf(i, [x - hw, y - hh, x + hw, y + hh]);
        cands.push({ s, dx: x - o.x, dy: y - o.y, sep, cls });
      }
      // 목표: 그 구간만 지나는 토막(이어진 후보) 가운데 가장 긴 것의 가운데. 없으면 다른 선에서 가장 먼 자리(같으면 구간 가운데에 가까운 쪽)
      const runs = [];
      let first = -1;
      cands.forEach((c, n) => {
        const own = c.sep >= LABEL_SEP;
        if (own && first < 0) first = n;
        if (first >= 0 && (!own || n === cands.length - 1)) { runs.push([cands[first].s, cands[own ? n : n - 1].s]); first = -1; }
      });
      const longest = runs.reduce((a, r) => (!a || r[1] - r[0] > a[1] - a[0] ? r : a), null);
      const mid = (c) => Math.abs(c.s - len / 2);
      const target = longest ? (longest[0] + longest[1]) / 2 : cands.reduce((a, c) => (c.sep > a.sep || (c.sep === a.sep && mid(c) < mid(a)) ? c : a)).s;
      // 다른 수업 실선이 지나가는 자리에도 둘 수 있는 라벨: ⌂ 라벨(⌂ 가 어느 선인지 말한다), 같은 길을 되짚는 구간(어디 두어도 그 길뿐)
      const anywhere = lg.home || (!longest && overlap(i) >= 0.9);
      mm = memo[i] = { hw, cands, target, anywhere, own: runs.reduce((t, r) => t + r[1] - r[0] + step, 0) };
    }
    const cands = mm.cands.map((c) => {
      const x = o.x + c.dx, y = o.y + c.dy;
      return { s: c.s, x, y, box: [x - hw, y - hh, x + hw, y + hh], sep: c.sep, cls: c.cls };
    });
    items.push({ i, lg, cands, target: mm.target, anywhere: mm.anywhere, own: mm.own });
  });
  const placed = [];
  const free = (bx) => bx[0] >= view[0] && bx[1] >= view[1] && bx[2] <= view[2] && bx[3] <= view[3]
    && !avoid.some((q) => boxHit(bx, q)) && !placed.some((q) => boxHit(bx, q));
  items.sort((a, b) => a.own - b.own || a.i - b.i);
  for (const it of items) {
    const near = (a, b) => Math.abs(a.s - it.target) - Math.abs(b.s - it.target);
    const loose = (a, b) => b.sep - a.sep || near(a, b);
    // 1) 그 구간만 지나는 자리, 2) 다른 수업 실선이 라벨 밑으로 지나가지는 않는 자리, 3) (anywhere 일 때만) 아무 자리
    const c = it.cands.filter((x) => x.sep >= LABEL_SEP).sort(near).find((x) => free(x.box))
      || it.cands.filter((x) => x.sep < LABEL_SEP && x.cls > 0).sort(loose).find((x) => free(x.box))
      || (it.anywhere ? it.cands.filter((x) => x.sep < LABEL_SEP && !x.cls).sort(loose).find((x) => free(x.box)) : null);
    if (!c) continue; // 둘 데가 없거나 어느 구간 것인지 헷갈리는 자리뿐이면 숨긴다(크게 보기에서 확대하면 보인다)
    placed.push([c.box[0] - 2, c.box[1] - 2, c.box[2] + 2, c.box[3] + 2]);
    L.marker(map.containerPointToLatLng([c.x, c.y]), { interactive: false, keyboard: false,
      icon: L.divIcon({ className: "", html: `<span class="leg-label${it.lg.home ? " to-home" : ""}" aria-hidden="true">${it.lg.home ? HOME_PIN.replace('width="12" height="12"', 'width="10" height="10"') : ""}${it.lg.tag ? `<span class="num">${it.lg.tag}</span>` : ""}${it.lg.text}</span>`, iconSize: [0, 0] }) }).addTo(mp.legLabels);
  }
  mp.boxes = pins.concat(ui, placed); // 수업이 없는 날 건물 번호가 피할 자리(placeLabels): 핀, 지도 버튼·저작권 표기, 구간 라벨
}

/**
 * 지도 건물 번호·이름(10/1 사용자 결정, 117판). 꾸밈이라 스크린리더는 읽지 않는다(핀 이름과 아래 번호표가 같은 것을 말한다).
 * 수업이 있는 날: 그날 수업 건물 번호를 핀 옆에(자리는 pinTags. 배율 17.25 이상이면 이름도). 확대해서 핀이 칸 밖으로 나가 가장자리에 걸리면 숨긴다(이름 끝만 걸려 보였다).
 *   배율 17.25 이상이면 그날 가지 않는 건물의 이름도 번호 없이 둔다(11/3 사용자 "글씨가 보일정도로 화면을 확대하는 경우 건물 이름 다 뜨게").
 *   핀·핀 옆 번호·구간 라벨·지도 버튼·저작권 표기와 서로를 비키고, 경로선(선 끝 점선 포함)이 가까이 지나거나 가장자리에 걸리면 숨긴다.
 *   강의 건물이 먼저, 그다음 짧은 이름부터. 이름끼리는 위아래 10px·옆 12px 를 띄운다(붙으면 두 이름이 한 이름의 두 줄로 읽혔다).
 * 수업이 없는 날: 배율 15.5 이상에서 모든 건물 번호, 화면에서 겹치거나(핀·구간 라벨 자리도) 가장자리에 걸리면 숨긴다. 배율 17.25 이상이면 이름도.
 * 긴 이름(120px 넘게)은 두 줄(nameLines).
 */
function placeLabels(mp) {
  const { map, names, data } = mp;
  names.clearLayers();
  if (!data || !state.campus) return;
  const z = map.getZoom(), withName = z >= 17.25;
  const labelIcon = (html) => L.divIcon({ className: "", html, iconSize: [0, 0] });
  const size = map.getSize(), at = (ll) => map.latLngToContainerPoint(ll); // 화면 좌표(돌린 지도도 화면 기준으로, 167판)
  const inView = (box) => !(box[0] < 2 || box[1] < 2 || box[2] > size.x - 2 || box[3] > size.y - 2);
  const spans = (lines) => lines.map((s) => `<span>${esc(s)}</span>`).join("");
  if (data.stops.length) {
    const placed = (mp.boxes || []).slice(), dayB = new Set((mp.pins || []).flatMap((pin) => pin.bs));
    for (const { pin, text, lines, side, dx, box } of mp.tags) { // 자리는 바로 앞의 placeLegLabels 가 골라 두었다(pinTags)
      placed.push(box);
      L.marker(pin.at, { interactive: false, keyboard: false, zIndexOffset: 50,
        icon: labelIcon(`<div class="blabel day${side === "right" ? "" : " " + side}" style="--pin-half:${pin.w / 2}px;--dx:${dx}px" aria-hidden="true"><b>${esc(text)}</b>${spans(lines)}</div>`) }).addTo(names);
    }
    if (!withName) return;
    const segs = routeSegs(mp);
    for (const lb of allOtherMarks()) {
      if (dayB.has(lb.id)) continue;
      const lines = nameLines(lb.id, lb.name);
      const p = at(lb.at);
      const w = Math.max(...lines.map((s) => mapTextW(500, s))) + 4, hh = 14 * lines.length;
      const box = [p.x - w / 2 - 4, p.y - hh / 2 - 5, p.x + w / 2 + 4, p.y + hh / 2 + 5]; // 글자에서 옆 6·위아래 5(줄 상자에서): 이름끼리 옆 12·위아래 10
      if (!inView(box) || placed.some((q) => boxHit(box, q)) || segs.some(([a, b]) => boxSegDist(box, a, b) < 4)) continue;
      placed.push(box);
      L.marker(lb.at, { interactive: false, keyboard: false,
        icon: labelIcon(`<div class="blabel" aria-hidden="true">${spans(lines)}</div>`) }).addTo(names);
    }
    return;
  }
  if (z < 15.5) return;
  const placed = (mp.boxes || []).slice();
  for (const lb of allBuildingMarks()) {
    const p = at(lb.at);
    const lines = withName ? nameLines(lb.id, lb.name) : [];
    const w = Math.max(mapTextW(700, lb.text), ...lines.map((s) => mapTextW(500, s))) + 4, hh = 14 * (1 + lines.length) + 1;
    const box = [p.x - w / 2 - 2, p.y - hh / 2 - 1, p.x + w / 2 + 2, p.y + hh / 2 + 1];
    if (!inView(box)) continue;
    if (placed.some((q) => !(box[2] < q[0] || box[0] > q[2] || box[3] < q[1] || box[1] > q[3]))) continue;
    placed.push(box);
    L.marker(lb.at, { interactive: false, keyboard: false,
      icon: labelIcon(`<div class="blabel" aria-hidden="true"><b>${esc(lb.text)}</b>${spans(lines)}</div>`) }).addTo(names);
  }
}

/** 첫 결과에서 한 번: 1위 경로 실선을 400ms 동안 그리고, 핀은 번호 순서로 나타난다. */
function revealRoute(mp, drawn) {
  const easing = "cubic-bezier(0.2, 0, 0, 1)";
  for (const pl of drawn) {
    const path = pl.getElement && pl.getElement();
    if (!path || !path.animate || !path.getTotalLength) continue;
    const len = path.getTotalLength();
    if (!len) continue;
    path.style.strokeDasharray = String(len);
    path.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: 400, easing })
      .finished.then(() => { path.style.strokeDasharray = ""; }, () => null);
  }
  const pins = [...mp.el.querySelectorAll(".pin:not(.home)")];
  pins.forEach((p, i) => p.animate([{ opacity: 0, transform: "scale(.6)" }, { opacity: 1, transform: "none" }],
    { duration: 200, delay: (i * 400) / Math.max(1, pins.length), easing, fill: "backwards" }));
  // 실선 끝과 핀을 잇는 점선은 실선이 다 그려진 뒤에 나타난다(파선 쪽 점선은 파선처럼 처음부터 있다)
  mp.stubs.eachLayer((pl) => {
    const path = !pl.options.ofHome && pl.getElement && pl.getElement();
    if (path && path.animate) path.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, delay: 400, easing, fill: "backwards" });
  });
}

function renderFullMap() {
  if (!state.result) return;
  $("map-title").textContent = `${DAY_KO[state.day]}요일 지도`;
  if (!maps.full) {
    const attr = $("view-map").querySelector(".map-attr"), rv = mapReview(); // 간행심사 번호. 핀과 글이 피하는 크기라 그리기 전에
    if (rv && !attr.querySelector(".rv")) attr.append(h("span", { class: "sep rv", "aria-hidden": "true" }, " · "), h("span", { class: "u rv" }, rv.no));
    maps.full = makeMap($("map-full"), true);
  }
  if (maps.full) renderMap(maps.full, currentEv(), state.day);
  remember($("map-full")); // 번호표가 들어간 뒤의 크기(크기가 같으면 다시 그리지 않는다)
}

// ---------------------------------------------------------------- 순위

function twinText(twins) {
  const shown = twins.slice(0, 3).map(sectionLabel).join(", ");
  return twins.length > 3 ? `${shown} 외 ${twins.length - 3}개` : shown;
}

/** 후보 카드: 순위, 한 주 걷는 시간·등교 요일(늦는 수업이 있으면 빨간 ' · 월수 2분 지각'), 요일별 미리보기. 고른 카드는 테두리와 담은 분반 목록, 저장하기.
 *  늦는 분을 한 주치 더한 값(예전 ' · 10분 늦음')은 뜻이 없어서 쓰지 않는다(10/1 사용자). 그 뒤 '늦을 수 있음'(앱 말투에 안 맞음),
 *  '늦음'(가이드 형식 '분 + 늦음'·원칙 '늦음은 분으로'에 안 맞음)을 거쳐 늦는 요일과 그 분으로(10/1 밤 사용자 결정, lateText). 11/2 부터 낱말은 '지각' */
function rankItem(ev, i) {
  const R = state.result;
  const [h0, h1] = R.axis;
  const span = (h1 - h0) * 60;
  const pct = (x) => `${(x / span) * 100}%`;
  const cur = i === state.rank;
  const { walk, on: days, late, nodes } = weekSum(ev, R.days);
  const clsOf = (courseId) => state.byId.get(courseId)?.cls || "";
  const week = h("span", { class: "week", "aria-hidden": "true", style: { "--days": String(R.days.length) } },
    R.days.map((d) => h("span", { class: "wd" }, DAY_KO[d])),
    R.days.map((d) => h("span", { class: "wc" }, (ev.days[d] || []).map((m) => h("span", {
      class: "wb", style: { top: pct(m.start - h0 * 60), height: pct(m.end - m.start), background: clsColor(clsOf(m.section.courseId)) },
    })))));
  const btn = h("button", {
    type: "button", class: "rank-hit", "data-rank": String(i), "aria-current": cur ? "true" : null,
    "aria-label": [`${i + 1}위`, `걷기 주 ${walk}분`, days ? `${days} 등교` : "", late].filter(Boolean).join(", "),
  },
  h("span", { class: "rank-head" }, h("span", { class: "rank-no" }, `${i + 1}위`), h("span", { class: "rank-sum" }, nodes)),
  week);
  // 저장하기는 고른 카드에만 둔다(10/23 저녁 사용자: "선택한 거 아니면 저장하기 버튼 안 뜨게 하셈"). 다른 후보는 카드를 눌러 고른 뒤 저장한다
  let saveBox = null;
  if (cur) {
    const save = h("button", { type: "button", class: "btn-save", "data-save": String(i) });
    setSaveButton(save, ev, i);
    saveBox = h("div", { class: "rank-save" }, save);
  }
  return h("li", { class: cur ? "rank selected" : "rank" }, btn, cur ? rankPicks(ev) : null, saveBox);
}

/**
 * 고른 카드의 분반 목록: 과목명 | 분반 두 열(수강신청 때 분반 열만 내려 읽게). 분반은 번호만 진하게, 교수는 흐리게.
 * 같은 시간·건물의 다른 분반은 아래 줄에 '같은 시간·건물'(과목명 열)과 그 분반(분반 열). 좁은 카드·큰 글자면 분반이 과목명 아래로 간다(CSS).
 */
function rankPicks(ev) {
  return h("ul", { class: "rank-picks" }, ev.sections.map((s) => {
    const c = state.byId.get(s.courseId);
    const [no, prof] = sectionParts(s);
    const twins = s.twins && s.twins.length ? s.twins : null;
    return h("li", {}, srRow(s.name, no + prof, twins && ["같은 시간과 건물", twinText(twins)]),
      h("span", { class: "swatch", "aria-hidden": "true", style: { background: clsColor(c ? c.cls : "") } }),
      h("span", { class: "p-name", "aria-hidden": "true" }, s.name), " ",
      h("span", { class: "p-sec", "aria-hidden": "true" }, h("span", { class: "no" }, no), h("wbr"), h("span", { class: "pf" }, prof)),
      twins ? [" ", h("span", { class: "p-twins", "aria-hidden": "true" }, h("span", { class: "p-tl" }, "같은 시간과 건물"), " ", h("span", { class: "p-tw" }, twinText(twins)))] : null);
  }));
}

function renderRanks() {
  setKids($("ranks"), state.result.ranked.map((ev, i) => rankItem(ev, i)));
  renderMore();
}

// ---- 더 보기(10/4 사용자: "지금 더 보기랑 더 찾기가 나눠져 있는데 이거 하나로 통일", 6개씩, 버튼 이름은 '더 보기'. 그 앞은 10/3 밤 사용자:
// "개수 상관없이 더 찾기 누르면 다음 순위 이어서 찾아줘")
// 목록 아래 버튼 하나. 처음에는 RANKS_STEP 개를 목록에 올리고, 누를 때마다 다음 순위 RANKS_STEP 개를 붙인다(한도 없음). 목록 제목의 찾은 수는
// 목록에 올린 수다('6개' → '12개' → '18개' …). 다 올리면 자리를 숨기고 제목이 '전체 조합 N개를 찾았어요'가 된다.
// 엔진은 이어서 찾지 못하고 topK 를 키워 처음부터 다시 찾는다(순위는 topK 와 상관없이 정해져 있어 앞쪽은 그대로이고 그 뒤 순위가 이어 붙는다).
// 걸리는 시간은 topK 가 커져도 거의 같아서(10/3 잼, 분반이 많은 과목 일곱: 20개 2.0초, 60개 2.2초, 1,000개 2.8초) 찾을 때는 넉넉히 찾아 두고
// (찾아 둔 수 24 → 72 → 168 → 360 …. 모두 RANKS_STEP 의 배수) RANKS_STEP 개씩 목록에 올린다. 찾아 둔 것이 한 번 누를 몫 이하로 남으면 다음 몫을
// 미리 찾는다: 그러면 대개 누르자마자 붙는다. 찾아 둔 것(R.ahead)은 누르기 전까지 목록에도 제목의 수에도 넣지 않는다.
const rankMore = {
  job: null, // 돌고 있는 탐색 {opts, onProgress, done: Promise<"ok" | "cancelled" | "failed">}
  waiting: false, // 눌러 놓고 탐색을 기다리는 중(버튼은 aria-disabled, 500ms 뒤 '찾는 중')
  failed: false, // 눌렀는데 찾지 못했다(오류 줄 + '다시 시도')
  held: false, // 취소했거나 찾지 못했거나 다른 화면으로 가서 멈춘 뒤에는 다시 누를 때까지 미리 찾지 않는다
};

function renderMore() {
  const R = state.result;
  const more = hasMore(R);
  $("ranks-more").hidden = !more;
  if (rankMore.waiting) return; // 기다리는 동안의 라벨은 waitMore 가 그린다
  const failed = more && rankMore.failed;
  $("ranks-error").hidden = !failed;
  const btn = $("ranks-more-btn");
  btn.classList.toggle("small", failed); // 오류 줄 옆의 '다시 시도'는 다른 곳처럼 작은 텍스트 버튼
  btn.replaceChildren(failed ? "다시 시도" : "더 보기");
  if (failed) btn.setAttribute("aria-describedby", "ranks-error"); else btn.removeAttribute("aria-describedby");
  // 찾아 둔 것이 한 번 누를 몫 이하로 남았고 그 뒤로 조합이 더 있으면 다음 몫을 미리 찾는다(다음다음 누름이 기다리지 않게).
  // 워커에서만(화면 스레드에서 돌리면 누르지도 않았는데 화면이 멈춘다)
  if (R.ahead.length <= RANKS_STEP && moreBeyond(R) && !rankMore.job && !rankMore.held && !rankMore.failed && startWorker()) seekMore(R, true);
}

/** 찾아 둔 것 뒤의 순위를 찾기 시작한다(결과를 만든 과목·조건(출발·도착, 이동시간, 추가 설정) 그대로 topK 만 키워서). 찾은 것은 R.ahead 에 둔다. spare = 누르기 전에 미리 찾는 것. */
function seekMore(R, spare) {
  const have = R.ranked.length + R.ahead.length;
  let want = have * 2 + TOP_K; // 찾아 둔 수가 24 → 72 → 168 → 360 …
  if (R.total && R.total.exact) want = Math.min(want, R.total.count);
  const courses = R.courses.map((c) => ({ id: c.id, name: c.name, cls: c.cls, sections: c.sections }));
  const job = { opts: { topK: want, home: R.home, mode: R.mode, rules: R.rules, count: false, spare }, onProgress: null, done: null };
  job.done = compute(courses, (done, ms) => { if (job.onProgress) job.onProgress(done, ms); }, job.opts).then((res) => {
    if (state.result !== R || res.ranked.length < have) return "failed"; // 앞쪽은 지난번과 같다는 약속이 깨졌다(올 수 없는 일)
    const tail = res.ranked.slice(have);
    sortSections(tail, R.courses);
    R.ahead = R.ahead.concat(tail);
    R.full = res.ranked.length >= want;
    if (res.total) R.total = res.total; // 달라는 것보다 적게 왔다: 그게 전부다
    return "ok";
  }, (e) => {
    if (e instanceof Cancelled) return "cancelled";
    console.error(e);
    return "failed";
  }).then((how) => {
    if (rankMore.job === job) rankMore.job = null;
    if (how !== "ok" && state.result === R) rankMore.held = true;
    return how;
  });
  rankMore.job = job;
  return job;
}

/**
 * 탐색을 기다리는 동안의 버튼. '시간표 만들기'와 같다(busyButton: 500ms 뒤 작은 스피너 + '찾는 중', 10초를 넘을 수 있으면 '찾는 중 42%'와 '취소').
 * 미리 찾던 탐색이 돌고 있으면 그것을 기다린다. 그동안에도 카드를 고르고 요일을 바꿀 수 있다.
 */
async function waitMore(R) {
  const btn = $("ranks-more-btn"), cancel = $("ranks-cancel");
  rankMore.waiting = true;
  $("ranks-error").hidden = true;
  btn.classList.remove("small");
  btn.removeAttribute("aria-describedby");
  btn.replaceChildren("더 보기");
  btn.setAttribute("aria-disabled", "true"); // disabled 는 초점을 잃게 해서 쓰지 않는다. 두 번째 누름은 rankMore.waiting 으로 무시한다
  // 기다린 시간은 누른 때부터 잰다(미리 찾던 탐색은 누르기 전부터 돌고 있었다)
  const wait = busyButton(btn, cancel, { text: "찾는 중", said: "시간표 찾는 중", small: true });
  let how = "ok";
  await wait.begin(!rankMore.job && !startWorker() && estimate(R.courses) > HEAVY);
  if (state.result !== R || screen !== "result") how = "cancelled"; // 스피너를 그리는 사이 다른 화면으로 갔다
  else {
    const job = rankMore.job || seekMore(R, false);
    job.opts.spare = false; // 이제 누른 것이다(워커가 죽으면 화면 스레드에서라도 찾는다)
    job.onProgress = wait.progress;
    how = await job.done;
  }
  await wait.end(how !== "cancelled");
  rankMore.waiting = false;
  if (cancel.contains(document.activeElement)) btn.focus({ preventScroll: true }); // 숨기면 초점을 잃는다
  cancel.hidden = true;
  btn.removeAttribute("aria-disabled");
  return how;
}

/**
 * '더 보기'(찾지 못한 뒤에는 '다시 시도')를 눌렀다. 다음 순위 RANKS_STEP 개를 목록에 붙인다: 찾아 둔 것이 있으면 바로, 없으면 찾는 동안 기다렸다가.
 * 이미 보이던 카드의 차례와 고른 카드는 그대로이고, 새 카드는 애니메이션 없이 붙고, 화면은 스크롤하지 않는다(버튼이 있던 자리에 새 카드의 첫 장).
 * 남은 것이 RANKS_STEP 개보다 적으면 그만큼만 붙고, 다 올리면 버튼 자리가 없어지고 제목이 '전체 조합 N개를 찾았어요'가 된다.
 */
async function showMore() {
  const R = state.result;
  if (rankMore.waiting || !R) return;
  rankMore.failed = rankMore.held = false;
  const box = $("ranks-more"), btn = $("ranks-more-btn");
  const at = document.activeElement; // 누를 때의 초점
  // 찾아 둔 것이 한 번 누를 몫에 못 미치고 그 뒤로 조합이 더 있으면 찾는 동안 기다린다(미리 찾기가 아직 안 끝났거나, 워커가 없어 미리 찾지 못했다)
  let how = R.ahead.length < RANKS_STEP && moreBeyond(R) ? await waitMore(R) : "ok";
  if (state.result !== R) return; // 그사이 새 결과가 왔다
  if (how === "ok" && screen !== "result") how = "cancelled"; // 탐색이 막 끝났을 때 다른 화면으로 갔다: 찾은 것은 찾아 둔 채로 두고 목록은 그대로
  // 기다리는 동안 초점이 다른 데로 갔으면(카드를 골랐거나 Tab 으로 떠났다) 옮기지 않는다
  const stay = document.activeElement !== at && !box.contains(document.activeElement);
  if (how !== "ok") { // 취소했거나(다른 화면으로 간 것 포함) 찾지 못했다: 목록은 그대로
    rankMore.failed = how === "failed";
    renderMore();
    if (!stay && screen === "result") btn.focus({ preventScroll: true });
    if (rankMore.failed) announce("더 찾지 못했어요", "alert");
    return;
  }
  const from = R.ranked.length;
  R.ranked.push(...R.ahead.splice(0, RANKS_STEP));
  // 요일 탭과 시간 축은 처음 찾은 TOP_K 개로 잡아 뒀다(showResult). 목록이 그 뒤 순위까지 가면, 새로 올린 조합에 더 이르거나 늦은 수업·주말 수업이
  // 있을 때 넓어진다(줄지는 않는다)
  let grew = false;
  if (R.ranked.length > TOP_K) {
    const days = weekDays(R.ranked), axis = hourRange(R.ranked);
    axis[0] = Math.min(axis[0], R.axis[0]);
    axis[1] = Math.max(axis[1], R.axis[1]);
    grew = days.length !== R.days.length || axis[0] !== R.axis[0] || axis[1] !== R.axis[1];
    R.days = days;
    R.axis = axis;
  }
  // 목록 위쪽의 높이가 달라져도(시간 축이 넓어져 칸이 길어진다, 다 올려서 제목의 희미한 줄이 없어진다) 보던 목록 자리가 밀리지 않게 달라진 만큼 스크롤을 맞춘다.
  // 목록을 보고 있을 때만이다(목록 머리가 상단 바 위로 지나갔을 때). 기다리는 동안 위로 올라가 시간표를 보고 있으면 그 자리가 그대로여야 한다.
  // (스크롤 붙잡기가 없는 Safari 26 까지에서 목록이 그만큼 밀렸다. 크롬과 Safari 27 부터는 붙잡기가 대신 맞춰 준다)
  const top = $("ranks").getBoundingClientRect().top;
  const inList = top < document.querySelector("#view-result .topbar").getBoundingClientRect().bottom;
  let refocus = "";
  if (grew) { // 시간표와 미리보기 막대를 새 축으로 다시 그린다
    // 기다리는 동안 요일 탭이나 카드로 간 초점은 다시 그린 뒤 같은 탭·카드로 돌려준다
    const d = (stay && document.activeElement && document.activeElement.dataset) || {};
    refocus = d.rank ? `#ranks [data-rank="${d.rank}"]` : d.day ? `#daytabs [data-day="${d.day}"]` : "";
    renderResult();
  } else {
    $("rank-count").replaceChildren(...rankTitle(R));
    $("ranks").append(...R.ranked.slice(from).map((ev, i) => rankItem(ev, from + i)));
    renderMore();
  }
  if (inList) window.scrollBy(0, $("ranks").getBoundingClientRect().top - top);
  if (refocus) document.querySelector(refocus)?.focus({ preventScroll: true });
  // 초점은 새 카드의 첫 장으로(버튼은 새 카드 뒤에 있어서, 버튼에 두면 붙은 카드를 거슬러 올라가야 한다). 새 카드가 없으면(다 올렸다) 마지막 카드로
  if (!stay) $("ranks").querySelector(`[data-rank="${Math.min(from, R.ranked.length - 1)}"]`)?.focus({ preventScroll: true });
  announce(foundText(R)); // 초점이 카드로 가도 목록 제목의 수가 바뀐 것은 읽히지 않는다
}

function selectRank(i) {
  if (i !== state.rank) {
    const was = state.rank, list = $("ranks");
    state.rank = i;
    updateTabs();
    renderDay({ fade: true });
    // 바뀌는 두 장만 다시 그린다(더 보기로 목록이 수백 장이 되면 다 다시 그리는 데만 0.1~0.4초가 걸린다. 폰은 그 서너 배)
    for (const k of [was, i]) list.children[k]?.replaceWith(rankItem(state.result.ranked[k], k));
    list.children[i]?.querySelector(".rank-hit").focus({ preventScroll: true });
    announce(`${i + 1}위 시간표`);
  }
  // 두 칸이 화면 밖이면 칸이 보이게 스크롤한다
  const bar = document.querySelector("#view-result .topbar").getBoundingClientRect().bottom;
  const panes = $("panes").getBoundingClientRect();
  if (panes.top < bar || panes.bottom > window.innerHeight) $("daytabs").scrollIntoView({ block: "start", behavior: reduceMotion.matches ? "auto" : "smooth" });
}

$("ranks").addEventListener("click", (e) => {
  const sv = e.target.closest("[data-save]");
  if (sv) { toggleSave(Number(sv.dataset.save), sv); return; }
  const b = e.target.closest("[data-rank]");
  if (b) selectRank(Number(b.dataset.rank));
});
$("ranks-more-btn").addEventListener("click", () => showMore());
$("ranks-cancel").addEventListener("click", () => cancelCompute());

// ---------------------------------------------------------------- 내 시간표(디자인 규칙 '내 시간표', 10/22 사용자: "SNU TT 참고해서 시간표 만들고 저장하는 기능
// 만들어", "같은 학기마다도 시간표 여러 개 만들 수 있어야 함")
// 자료 형식과 함수는 백엔드 timetables.js(T, docs/timetables.md). 기기에는 학기마다 시간표 목록(timetables@학기)과 지금 보는 시간표 id(timetable@학기)를 둔다.
// 보는 학기는 앱 전체의 학기다(탐색 학기 줄과 같은 값). 학기에 시간표가 없으면 빈 '시간표 1'을 보이고 처음 넣거나 이름을 바꿀 때 만든다
// (빈 시간표를 저절로 쌓지 않는다). 칸과 목록은 지금 편람 값을 따르고(T.reconcile: 내가 바꾼 시간·장소는 그대로), 편람을 받기 전에는 적어 둔 값으로 그린다.
// 시간이 겹치게 넣으면 묻지 않고 겹치는 항목을 뺀 뒤 되돌리기를 준다(묻는 창은 되돌릴 수 없는 일에만 쓴다)

const COLOR_NAMES = ["파랑", "초록", "주황", "보라", "노랑", "분홍", "청록", "회색"]; // 칸 색 item-0~7 의 이름(색 고르기의 스크린리더 이름. 화면에는 쓰지 않는다)
// 이벤트 테마의 칸 색 이름: 테마마다 팔레트가 따로라 이름도 그 테마의 것이다(디자인 80판. 크리스마스 값은 81판 '선명하게')
const THEME_COLOR_NAMES = { xmas: ["초록", "연초록", "금색", "청록", "빨강", "크림", "연두", "은색"] };
const colorNames = () => THEME_COLOR_NAMES[document.documentElement.dataset.theme] || COLOR_NAMES;
// 색 고르기의 원 차례(디자인 163판, 11/23 사용자 '무지개 순서로 배치하자. 회색은 가장 뒤에'): 분홍, 주황, 노랑, 초록, 청록, 파랑, 보라, 회색.
// 보이는 차례만이다: 라디오 값과 이름은 그 색 그대로(item-N), 새 항목에 주는 색의 차례(T.addItem)도 그대로
const SWATCH_ORDER = [5, 2, 4, 1, 6, 0, 3, 7];
/** 색 고르기(과목의 항목 시트, 직접 추가 시트와 일정의 시트. 162·163판): fieldset + legend '색' + 라디오 여덟(이름 name, 고른 번호 cur). 원은 본문 폭을 나눠 줄을 채운다 */
function colorField(name, cur, cls) {
  const names = colorNames();
  return h("fieldset", { class: cls }, h("legend", { class: "field-label" }, "색"),
    h("div", { class: "swatches" }, SWATCH_ORDER.map((i) => h("label", {},
      h("input", { type: "radio", name, value: String(i), checked: cur === i, "aria-label": names[i] }),
      // 체크는 그 색의 글자색(크리스마스의 짙은 원 위에서는 흰색)
      h("span", { class: "sw", style: { background: `var(--item-${i})`, color: `var(--item-${i}-fg)` } }, icon(I.check, 20))))));
}
/** 색 고르기를 두는가: 과목별 칸 색일 때만. 크리스마스는 자리가 색을 정해(트리, 157판) 두지 않는다(고른 번호는 남아 테마를 끄면 그대로) */
const colorPickable = () => ttColor === "item" && !xmasShown();
// 시간표 칸 색: 과목별(item) | 교과구분별(cls). 이 기기 하나, 학기와 상관없다. 기기에 두는 열쇠는 다 백엔드 timetables.js 의 STORE_KEYS
let ttColor = T.colorMode(store.get(T.STORE_KEYS.color, "item"));
const mine = { sem: "", list: [], id: "" }; // 보는 학기, 그 학기 시간표 목록(T.parseList), 지금 보는 시간표 id
let savedIndex = null; // 저장한 시간표의 '항목 열쇠=수업' 묶음 → 시간표(후보 카드의 저장됨. T.findSaved 와 같은 견줌을 카드마다 다시 하지 않게)

/** '2026년 2학기' */
function semesterLabel(sem) {
  const [y, k] = String(sem || "").split("-");
  return TERMS[k] ? `${y}년 ${TERMS[k]}` : "";
}

let mineRaw = null; // 이 화면이 마지막으로 읽거나 적은 목록의 글 그대로(아래 mineFresh)
const mineStored = () => { try { return localStorage.getItem(`ttw.${semKey(T.STORE_KEYS.list, mine.sem)}`); } catch { return mineRaw; } };
function readMine(sem) {
  mine.sem = sem || "";
  mine.list = sem ? T.parseList(store.get(semKey(T.STORE_KEYS.list, sem), []), sem) : [];
  mine.id = sem ? String(store.get(semKey(T.STORE_KEYS.current, sem), "") || "") : "";
  mineRaw = mineStored();
  savedIndex = null;
}
/** 같은 학기를 다시 읽는다. 보던 시간표가 남아 있으면 그대로 본다(다른 탭에서 고른 것으로 넘어가지 않게) */
function rereadMine() {
  const id = mine.id;
  readMine(mine.sem);
  if (mine.list.some((t) => t.id === id)) mine.id = id;
}
/** 다른 탭이나 맞추기가 그사이 이 학기의 목록을 고쳤으면 다시 읽는다(읽었으면 true). 저장은 들고 있는 목록을 통째로 적어서, 옛 목록에 이어 고치면
 *  다른 탭에서 만든 시간표가 사라진다(백엔드 12/16). 목록을 고치는 함수는 모두 이것부터 부른다 */
function mineFresh() {
  if (!mine.sem || mineStored() === mineRaw) return false;
  rereadMine();
  return true;
}
/** 저장한다. 실패해도 알리지 않는다(디자인 규칙 '상태와 피드백': 다음에 켤 때 복원되지 않을 뿐) */
function saveMine() {
  savedIndex = null;
  if (!mine.sem) return;
  const listKey = semKey(T.STORE_KEYS.list, mine.sem), curKey = semKey(T.STORE_KEYS.current, mine.sem);
  if (mine.list.length) store.set(listKey, T.serialize(mine.list)); else store.del(listKey);
  if (mine.id) store.set(curKey, mine.id); else store.del(curKey);
  mineRaw = mineStored();
  syncSoon(); // 로그인돼 있으면 다른 기기와 맞춘다(조금 모아서)
}
/** 이 판이 읽을 수 있는 시간표(새 판이 적은 것은 목록에 남겨 두기만 한다: T.parseList 의 _newer) */
const shownTts = () => mine.list.filter((t) => !t._newer);
/** 지금 보는 시간표: 기억한 것, 없으면 대표, 그것도 없으면 목록 맨 위. 학기에 하나도 없으면 아직 만들지 않은 빈 '시간표 1' */
function curTt() {
  const list = shownTts();
  return list.find((t) => t.id === mine.id) || list.find((t) => t.primary) || list[0] || { id: "", title: T.nextTitle(mine.list), items: [], virtual: true };
}
/** 시간표를 목록에 넣거나 바꿔 넣고 저장한다. select 면 그 시간표를 보는 시간표로 */
function putTt(t, { select = true } = {}) {
  mineFresh();
  const i = mine.list.findIndex((x) => x.id === t.id);
  if (i >= 0) mine.list[i] = t; else mine.list.push(t);
  if (select) mine.id = t.id;
  saveMine();
}
/** 지금 시간표를 fn(t) → 새 t 로 바꾼다. 아직 없는 빈 시간표 1이면 이때 만든다. 바꾼 시간표(fn 이 null 이면 null) */
function editTt(fn) {
  mineFresh();
  let t = curTt();
  if (t.virtual) t = T.createTimetable(mine.list, mine.sem); // 이름을 안 주면 '시간표 n'(백엔드)
  const next = t && fn(t);
  if (!next) return null;
  putTt(next);
  return next;
}
/** 이름 바꾸기: 같은 학기에 같은 이름이 있으면 '이름 (2)'부터 비는 번호(T.uniqueTitle 과 같은 꼴. 겹치지 않으면 친 그대로: uniqueTitle 은 끝의 ' (n)'을 떼고 본다) */
function renamed(title, selfId) {
  const used = mine.list.filter((t) => t.id !== selfId).map((t) => t.title);
  return used.includes(title) ? T.uniqueTitle(title, used) : title;
}
/** 지금 시간표가 바뀌었다(다른 시간표로 바꿨거나 학기가 바뀌었다). 보이지 않는 내 시간표 탭에 쌓인 과목 추가 화면은 그 시간표의 것이라 거둔다 */
function selectTt(id) {
  if (id === mine.id) return;
  mineFresh();
  mine.id = id;
  saveMine();
  if (tab !== "mine") stacks.mine.length = 1;
}

/** 그 시간표를 견줄 지금 편람(교과목번호 → 과목). 아직 받지 않았거나 다른 학기의 시간표면(공유받은 시간표, 학기별 목록) null */
const ttBook = (t) => (state.loaded && state.semester === (t.sem || mine.sem) ? state.byId : null);
/** 시간표의 학점 합: 편람에서 바뀐 학점으로 더한다. 견줄 편람이 없으면 넣을 때의 학점으로 */
const ttSum = (t) => Math.round(T.credits(t, ttBook(t)) * 10) / 10;
/** 항목마다 그릴 것 [{key, item, meetings, state, live}]: 지금 편람과 견준 것(T.reconcile). 편람을 받기 전에는 적어 둔 수업 그대로 */
function ttEntries(t) {
  const book = ttBook(t);
  if (book) return T.reconcile(t, book);
  return t.items.map((it) => ({ key: T.itemKey(it), item: it, meetings: (it.custom ? it.meetings : it.own || it.base).map(meetOf), state: it.custom ? "custom" : "same", live: null }));
}
const meetsOverlap = (a, b) => a.day === b.day && a.start < b.end && b.start < a.end;
/** 시간이 겹치는 항목들의 열쇠 */
function clashKeys(entries) {
  const out = new Set();
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      if (entries[i].meetings.some((a) => entries[j].meetings.some((b) => meetsOverlap(a, b)))) { out.add(entries[i].key); out.add(entries[j].key); }
    }
  }
  return out;
}
const courseName = (e) => (e.item.custom ? e.item.title : (state.loaded && state.byId.get(e.item.course)?.name) || e.item.name);
const colorNo = (it) => (Number.isInteger(it.color) ? it.color : 0) % COLOR_NAMES.length;
/** 칸 색과 점 색: 과목별이면 item-N, 교과구분별이면 탐색과 같은 교과구분 색(일정은 기타). 칸 색은 테마마다 따로다(디자인 80판) */
const itemFill = (it, mode = ttColor) => (mode === "cls" ? clsFill(it.custom ? "" : it.cls) : `var(--item-${colorNo(it)})`);
const itemDot = (it, mode = ttColor) => (mode === "cls" ? clsColor(it.custom ? "" : it.cls) : `var(--item-${colorNo(it)}-dot)`);
/** 칸 위 글자색: 그 칸 색의 글자색(--block-fg 과목명·--block-fg2 강의실. 내 시간표·공유받은 시간표 격자·시간표 이미지. 크리스마스의 짙은 칸은 흰 과목명과 옅은 같은 색 강의실) */
const itemInk = (it, mode = ttColor) => {
  const k = mode === "cls" ? `cls-${clsKey(it.custom ? "" : it.cls)}` : `item-${colorNo(it)}`;
  return { "--block-fg": `var(--${k}-fg)`, "--block-fg2": `var(--${k}-fg2)` };
};
// 크리스마스 트리 자리(디자인 157판 '크리스마스의 트리'. 11/20 사용자 '크리스마스 테마에서 시간표 색 칠하는 규칙을 좀 바꾸자. 맨 밑의 강의를 갈색, 맨 위의 강의를
// 노란색, 나머지를 여러 초록색을 이용해서 칠하자', 시안 나와 '일정도 센다'): 크리스마스 테마의 과목별은 색 번호 대신 칸 자리로 칠한다. 자리는 위젯 자료와 한곳인
// T.treeSlots(timetables.js, 백엔드 update142): entries [{ key, meetings }](넣은 차례) → Map(key → 'star' | 'leaf-1'…'leaf-6' | 'trunk'), 칸이 없는 것은 Map 에 없다(점은 leaf-6).
// 화면은 격자·목록 점·시간표 이미지·공유받은 시간표·친구 시간표·테마 미리보기에서 그 자리를 --tree-* 토큰으로 칠한다
/** 지금 화면이 크리스마스 테마다(문서의 테마. 친구 격자는 그 카드의 테마 .look-* 를 본다) */
const xmasShown = () => document.documentElement.dataset.theme === "xmas";
/** 트리 자리의 칸 색·글자색·점 색(style.css 크리스마스 토큰 블록의 --tree-*) */
const treeFill = (slot) => `var(--tree-${slot})`;
const treeInk = (slot) => ({ "--block-fg": `var(--tree-${slot}-fg)`, "--block-fg2": `var(--tree-${slot}-fg2)` });
const treeDot = (slot) => `var(--tree-${slot || "leaf-6"}-dot)`;
/** 일정의 메타·칸: '금 16:00~18:00 · 63동'(장소가 없으면 시각까지) */
const customWhen = (meetings) => meetingGroups(meetings).map((g) => [`${daysLabel(g.days)} ${hm(g.start)}~${hm(g.end)}`, customPlace(g)].filter(Boolean).join(" · ")).join(", ");

/** 태그는 두 개까지, 위험 → 주의 → 중립. 없는 과목은 편람에서 과목이 사라진 것(탐색과 같은 말), 없는 분반은 과목은 있고 분반만 사라진 것 */
function itemTags(e, clash) {
  const lt = e.item.custom ? null : rowLimit(secLimit(e.item.course, e.item.no, mine.sem)); // 넣은 분반의 수강 제한 태그(디자인 121판, 글은 두지 않는다)
  const tags = [];
  if (clash.has(e.key)) tags.push(["danger", "시간 겹침"]);
  if (e.state === "gone") tags.push(["danger", e.missing === "section" ? "없는 분반" : "없는 과목"]);
  if (lt && lt[0] === "danger") tags.push(lt);
  if (e.state === "changed") tags.push(["warning", "편람 바뀜"]);
  if (lt && lt[0] === "warning") tags.push(lt);
  if (e.live && e.live.status === "폐강대상") tags.push(["warning", "폐강 대상"]);
  if (!e.item.custom && (!e.meetings.length || e.meetings.some((m) => !m.building))) tags.push(["", "미정"]);
  if (e.item.own) tags.push(["", "직접 입력"]);
  return tags.slice(0, 2);
}

/** 내 시간표가 바뀌었다: 보이는 곳만 다시 그린다(목록 시트, 내 시간표 화면, 과목 추가의 넣은 과목 표시) */
function mineChanged() {
  if ($("tt-list-sheet").open) refillTtList(); // 학기를 바꾼 뒤 편람을 받으면 다시 그린다: 목록 안의 초점은 같은 일을 하는 요소로
  if (mineShown()) renderMine();
}

/** 내 시간표 화면이 보인다: 내 시간표, 그리고 과목 추가(넓은 화면은 그 화면의 오른쪽 칸, 폰은 그 화면 위의 시트다) */
function mineShown() {
  return screen === "mine" || screen === "add";
}

function renderMine() {
  if (!mineShown()) return;
  const t = curTt();
  const entries = ttEntries(t);
  const clash = clashKeys(entries);
  if (itemsErrFor && itemsErrFor !== `${mine.sem}|${t.id}`) itemsError(null); // 이미지로 추가 오류 줄은 다른 시간표·학기로 바뀌면 거둔다
  renderMineHead(t);
  renderItems(entries, clash); // 격자보다 먼저: 격자 높이가 색 풀이(wkFillHour)와 빈 시간표의 추가 줄(wkPhoneHour) 자리를 잰다
  renderWeek(t, entries, clash);
  $("route-run").disabled = !canRoute(t); // 동선 탐색에 보낼 과목이 없으면 꺼진다(비었으면 빈 격자가 까닭을 보인다)
  if (addActive()) markAddRows(); // 과목 추가: 격자·목록에서 빼거나 되돌리거나 다른 시간표로 바꾸면 결과 행의 넣음 표시도
  maybeAskNotify(); // 폰 알림 권한(129판): 과목이 든 내 시간표가 시트·팝업 없이 처음 보일 때 한 번
}
/** 격자만 다시(과목 추가의 미리 보기가 바뀌었다, 높이를 다시 맞춘다). 초점은 그 칸에 둔다 */
function renderWeekNow() {
  if (!mineShown()) return;
  const cells = () => [...$("wk").querySelectorAll("[data-key]")], at = cells().indexOf(document.activeElement);
  const t = curTt(), entries = ttEntries(t);
  renderWeek(t, entries, clashKeys(entries));
  if (at >= 0) focusTo(cells()[at]);
}
/**
 * 넓은 화면 과목 추가에서 미리 보는 분반(addPreview): {meetings: 넣으면 생길 수업, name, out: 넣으면 빠질 항목 열쇠, own: 이미 넣은 분반이면 그 항목 열쇠}.
 * 빠질 항목은 같은 과목의 다른 분반과 시간이 겹치는 항목(T.addItem 의 removed. 넣기 전의 t 는 그대로다)
 */
function previewOf(t) {
  if (!addPreview || screen !== "add" || !splitAdd() || !state.loaded) return null;
  const { c, s } = addPreview, it = t.items.find((x) => x.course === c.id);
  if (it && it.no === s.no) return { meetings: [], name: c.name, out: new Set(), own: T.itemKey(it) };
  const r = T.addItem(t, T.sectionItem(c, s), { force: true, byId: state.byId });
  return { meetings: s.meetings.map((m) => ({ ...m })), name: c.name, out: new Set(r.removed.map(T.itemKey)), own: null };
}

/** 머리 줄: '2026년 2학기 · 총 18학점' / '시간표 1 ▾' + 대표. 학점이 없으면(빈 시간표, 일정만) 학기만 */
function renderMineHead(t) {
  const sum = ttSum(t), sem = `${semesterLabel(mine.sem)}${previewBase(mine.sem) ? " 미리 보기" : ""}`;
  $("tt-sem").textContent = sum ? `${sem} · 총 ${sum}학점` : sem;
  $("tt-name").textContent = t.title;
  $("tt-primary").hidden = !t.primary;
  $("tt-switch").setAttribute("aria-label", [sum ? `${sem} 총 ${sum}학점` : sem, t.title, t.primary ? "대표" : ""].filter(Boolean).join(", "));
  $("tt-share").hidden = !t.items.length; // 비어 있는 시간표는 나눌 것이 없다(이미지 줄과 같다)
  sleighSoon(); // 크리스마스 썰매 그림: 학기·학점 줄, 이름, 공유가 바뀌었을 수 있다
}

/**
 * 주간 격자: 월–금(토·일 항목이 있으면 그 요일까지), 9~18시(항목이 더 이르거나 늦으면 정시로 넓힌다). 한 시간 = max(mine-hour-min, 30rem ÷ 시간 수),
 * 두 칸 화면(태블릿과 컴퓨터)은 창에 맞춘 높이(아래 wkFillHour, mine-hour-fit 3rem ~ mine-hour-max 8rem), 폰의 빈 시간표는 추가 줄이 다 보이는 높이(wkPhoneHour).
 * 칸은 요일·시각 순 <ol> 이고 자리만 절대 배치다. 칸 글자는 t-label: 강의실은 늘 보이고(좁으면 건물과 호 사이에서 줄을 바꾼다) 과목명은 남는 줄만큼,
 * 칸이 낮아 과목명 한 줄도 못 두면 강의실을 건물만('43-1동'). 시간이 겹치는 칸은 반씩 나란히.
 * 시간이 없는 강의는 표 바로 아래에 한 줄씩 둔다(.wk-untimed, 234판. 12/24 사용자: "시간이나 장소 정보 없는 저런 강의들은 시간표 밑에 뜨도록 해줘. 친구가 보는 시간표에도")
 */
let wkWidth = 0, wkFill = 0, wkGeom = null; // 내 시간표 격자의 첫 시각·한 시간 높이(폰 과목 추가 시트의 넣은 자리로 스크롤이 시각 → 자리로 쓴다)
// 두 칸 화면(태블릿과 컴퓨터, 680px부터)은 격자 카드가 화면 아래 끝(space-6 위, 색 풀이가 있으면 그 아래 끝)까지 오게 한 시간 높이를 늘린다(10/23 사용자: "뭔가 균형이 안 맞음.
// 배치 가이드 같은 거 찾아보고 반영해봐". 안드로이드 큰 화면 '보조 칸' 배치처럼 두 칸이 창의 본문 높이를 채우면 위 끝은 사이드바 탭, 아래 끝은 사이드바의 정보와
// 같은 줄에 선다. 전에는 격자가 내용만큼이라 화면 아래 5분의 1이 비었다). 높이가 25em 보다 낮은 창은 하지 않고, 한 시간은 8rem 까지.
// 낮은 창에서도 페이지가 스크롤하지 않게 한 시간을 mine-hour-min(3.75rem)보다 낮게 mine-hour-fit(3rem)까지 줄인다(11/11 사용자: "여기서 스크롤 안되도록? 딱 화면에 맞아서
// 한 번에 보이도록, 필요하다면 과목 부분만 스크롤 되도록". 그보다 낮아야 하는 창은 전처럼 페이지가 스크롤한다). 합이 창을 넘지 않게 0.1px 아래로 자른다.
// 3rem 이면 50분 칸이 38px(칸 사이 2px 빼고)라 과목명 한 줄과 강의실 한 줄이 들어간다(디자인 120판. 처음 넣은 2.5rem 은 31px 라 과목명이 빠졌다)
// 태블릿(두 칸, 680~1099px)도 같다(12/1 사용자가 태블릿 세로 화면을 보내며 '태블릿에서 세로로 봤을 때 이따군데': 격자가 내용만큼이라 화면 아래 반이 비었다).
// 태블릿은 아래 탭 막대가 있어 격자 카드와 오른쪽 칸이 막대 위(space-6 위)에서 끝난다
const MINE_HOUR_MIN = 3.75, MINE_HOUR_FIT = 3, MINE_HOUR_LOW = 2.5, MINE_HOUR_MAX = 8; // rem. 디자인 토큰 mine-hour-min·mine-hour-fit·mine-hour-low·mine-hour-max
const wkFillWide = matchMedia("(min-width: 42.5em) and (min-height: 25em)");
function wkFillHour(box, body, hours, rem) {
  if (!wkFillWide.matches || !mineShown()) return 0;
  const card = box.getBoundingClientRect(), chrome = card.height - body.getBoundingClientRect().height; // 카드 위아래 여백 + 요일 줄
  if (!card.height) return 0; // 아직 그려지지 않았다(숨은 화면). 보이면 폭이 바뀌어 다시 그린다
  const top = card.top + window.scrollY; // 오른쪽 칸도 이 높이에 붙고 창 아래 끝까지 간다(style.css --mine-top)
  $("view-mine").style.setProperty("--mine-top", `${Math.round(top)}px`);
  const legend = $("tt-legend"), below = legend.hidden ? 0 : legend.getBoundingClientRect().height + parseFloat(getComputedStyle(legend).marginTop);
  const bar = $("tabbar"), barH = bar && getComputedStyle(bar).display !== "none" ? bar.getBoundingClientRect().height : 0; // 태블릿의 아래 탭 막대(컴퓨터는 0)
  const room = window.innerHeight - top - chrome - below - 24 - barH; // 24 = space-6(사이드바 아래 여백과 같다)
  return Math.min(MINE_HOUR_MAX * rem, Math.floor((room / hours) * 10) / 10);
}
// 친구 시간표(친구 탭의 친구 화면)는 스크롤 없이 한 화면에 들어오게 한 시간 높이를 창에 맞춘다(11/20 사용자 '친구 시간표들도 스크롤 안해도 한 화면에 보이게').
// 위 끝은 카드 자리, 아래 끝은 화면 아래 여백(친구 화면의 padding-bottom: 폰은 탭 막대 + space-8, 컴퓨터는 space-8)까지 와서 페이지 높이가 창과 같다.
// 한 시간은 FR_HOUR_MIN(1.5rem: 50분 칸 20px 에 과목명 한 줄)부터 mine-hour-max(8rem)까지이고 그보다 낮아야 하는 창만 페이지가 스크롤한다.
// 아직 그려지지 않았으면(숨은 화면) 0(mine-hour-min 으로 그리고, 보이면 다시 그린다)
const FR_HOUR_MIN = 1.5; // rem
// 넓은 화면의 오른쪽 칸(199판)은 창 아래(태블릿은 탭 막대 위) space-6 에서 끝난다. 붙어 있는 칸이라 스크롤하지 않았을 때의 자리로 잰다.
// 그 칸의 '친구에게 보이는 내 시간표'는 격자 아래에 스위치가 더 있어서 꽉 채우지 않는다(204판): 제목과 첫 스위치 줄의 반이 창 아래 끝에 걸치게 낮추되
// FR_HOUR_PEEK(75분 칸에 이름과 강의실 두 줄)까지만이고, 채웠을 때 이미 그보다 낮은 창은 그대로 둔다
const FR_HOUR_PEEK = 2; // rem
function frFillHour(box, body, hours, rem) {
  const card = box.getBoundingClientRect(), chrome = card.height - body.getBoundingClientRect().height; // 카드 위아래 여백 + 요일 줄
  if (!card.height) return 0;
  const side = frPane.contains(box), num = (el, k) => parseFloat(getComputedStyle(el)[k]) || 0;
  const pad = side ? num($("view-friends"), "paddingBottom") + num(frTwo, "marginBottom") : num($("view-friend"), "paddingBottom");
  const top = side ? Math.max(frTwo.getBoundingClientRect().top + window.scrollY, num(frPane, "top")) + card.top - frPane.getBoundingClientRect().top : card.top + window.scrollY;
  const room = window.innerHeight - top - chrome - pad, per = (px) => Math.floor((px / hours) * 10) / 10;
  const full = Math.max(FR_HOUR_MIN * rem, Math.min(MINE_HOUR_MAX * rem, per(room)));
  const row = side && frPane.dataset.what === "preview" ? $("frpv-items").querySelector(".switch-row") : null;
  if (!row || full <= FR_HOUR_PEEK * rem) return full;
  const r = row.getBoundingClientRect(), next = r.top + r.height / 2 - card.bottom; // 격자 카드 아래 끝에서 첫 스위치 줄의 가운데까지
  return Math.min(full, Math.max(FR_HOUR_PEEK * rem, per(room + 24 - next))); // 24 = 카드 아래에 비우던 space-6
}
// 빈 내 시간표(항목이 하나도 없다)는 한 칸 화면(폰)에서 격자를 낮춘다(디자인 188판. 12/14 사용자가 QA 에 전한 의견 "처음 들어왔을 때 기능이 많아서 어디부터 손대야
// 할지 살짝 막막하고"): 추가 줄(과목 추가 | 직접 추가 | 이미지로 추가)의 아래 끝이 동선 확인하기 12px(space-3) 위에 온다. 그전에는 390×844 까지의 폰에서 그 줄이 꺼진
// 동선 확인하기에 가리거나 화면 밖이라 누를 것이 보이지 않았다. 한 시간은 FR_HOUR_MIN(1.5rem)부터 mine-hour-min 까지이고 그래도 안 들어가면 페이지가 스크롤한다.
// 시간이 없는 강의의 줄이 있을 때도 같다(234판): 격자 카드(색 풀이가 있으면 색 풀이)의 아래 끝이 그 자리에 오게, 한 시간은 wkLateLeast 까지.
// 두 칸 화면이거나 아직 그려지지 않았으면 0(보통 높이)
let wkAgain = false;
function wkPhoneHour(el, least) {
  if (twoPane.matches || !mineShown() || !el || !el.getBoundingClientRect().height) return 0;
  const cta = $("route-run").getBoundingClientRect();
  if (!cta.height) { wkAgain = true; return wkFill; } // 화상 키보드가 떠서 하단 바를 숨겼다(is-typing): 지난 높이 그대로 두고 키보드가 내려가면 다시 맞춘다(updateTyping)
  return wkHourTo($("wk"), el, cta.top - window.scrollY, 12, least);
}
/** 시간이 없는 강의의 줄이 보이게 한 시간을 어디까지 낮추나(rem, 235판. 앱에서는 상태 막대와 홈 표시줄이 48~93px 을 더 써서 3rem 으로는 줄이 버튼 뒤로 갔다): 좁은 격자는 mine-hour-low
 *  (50분 칸에도 과목명과 강의실 한 줄씩, .tight), 넓은 격자는 mine-hour-fit. 그런 강의뿐이면(timed 가 아니면) 칸이 없어 잃는 글이 없으니 빈 시간표처럼 FR_HOUR_MIN */
const wkLateLeast = (box, timed) => (!timed ? FR_HOUR_MIN : box.classList.contains("is-dense") ? MINE_HOUR_LOW : MINE_HOUR_FIT);
/** 격자 box 아래에 있는 el 의 아래 끝이 버튼 위 끝(top)보다 gap 위에 오는 한 시간 높이: least(rem)부터 mine-hour-min 까지. 거기까지 낮춰도 시간이 없는 강의의 첫 줄이
 *  버튼 뒤로 가면(밤 수업, 주소창이 있는 낮은 폰, 큰 글자) 0: 낮추지 않고 스크롤해서 본다(234판) */
function wkHourTo(box, el, top, gap, least) {
  const rem = remPx(), hours = Number(box.style.getPropertyValue("--hours")), bodyH = box.querySelector(".wk-body").getBoundingClientRect().height;
  const px = Math.max(least * rem, Math.min(MINE_HOUR_MIN * rem, Math.floor(((top - gap - el.getBoundingClientRect().bottom + bodyH) / hours) * 10) / 10));
  const row = box.querySelector(".wk-untimed > li");
  return row && row.getBoundingClientRect().bottom - bodyH + hours * px > top + 0.5 ? 0 : px;
}
// 창 높이가 바뀌면(두 칸 화면, 폰의 빈 시간표와 시간이 없는 강의가 있는 시간표) 격자를 다시 채운다. 폰의 브라우저는 스크롤하면 주소창이 접혀 창이 높아진다:
// 그때 고치면 보던 목록이 밀리니 맨 위에 있을 때만(anywhere 면 어디서나)
let wkFillRaf = 0, typingOff = -Infinity; // typingOff: 화상 키보드가 내려간 때(updateTyping)
window.addEventListener("resize", () => {
  cancelAnimationFrame(wkFillRaf);
  wkFillRaf = requestAnimationFrame(() => wkRefit());
});
function wkRefit(anywhere = false) {
  if (!mineShown()) return;
  const late = !twoPane.matches && !!$("wk").querySelector(".wk-untimed");
  if (late ? anywhere || window.scrollY < 1 : wkFillWide.matches || wkFill > 0) renderWeekNow(); // 채우는 폭이거나, 채우던 것을 풀어야 할 때만
}
/** opts.box: 그릴 상자(내보내는 그림의 격자 카드. 없으면 내 시간표의 #wk), opts.hourPx: 한 시간 높이를 정해 그린다(미리 보기·화면 채우기 없음),
 *  opts.blank: 요일과 시각의 줄만 그린다(항목은 그 폭을 정하는 데만 쓴다. 친구 시간표를 받는 동안과 글만 있을 때), opts.gap: 그때 시간이 없는 강의의 줄이 있던 자리를 비워 둘 높이(px) */
function renderWeek(t, entries, clash, opts = {}) {
  const own = !opts.box, box = opts.box || $("wk");
  const blocks = [];
  for (const e of entries) for (const m of e.meetings) blocks.push({ e, m, half: "" });
  const pv = own ? previewOf(t) : null, ghosts = pv ? pv.meetings : [];
  const days = [0, 1, 2, 3, 4];
  for (const m of [...blocks.map((x) => x.m), ...ghosts]) if (!days.includes(m.day)) days.push(m.day);
  days.sort((a, b) => a - b);
  let h0 = 9, h1 = 18;
  for (const m of [...blocks.map((x) => x.m), ...ghosts]) { h0 = Math.min(h0, Math.floor(m.start / 60)); h1 = Math.max(h1, Math.ceil(m.end / 60)); }
  const hours = h1 - h0, rem = remPx(), n = days.length;
  // 칸이 좁은 격자(폰: 카드 폭 ÷ 요일 수가 84px 아래): 칸 글자 11/14·안 여백 3·시각 칸 18px·강의실 '200-4213'(style.css .wk.is-dense. 11/15 16:41 사용자가
  // 기본 글자 크기에서 SNUTT 와 견줘 '개선해줘'). 아직 폭이 없으면(숨은 화면) 좁은 쪽으로 그리고, 보이면 폭이 바뀌어 다시 그린다
  const dense = box.clientWidth / n < 84;
  box.classList.toggle("is-dense", dense);
  const fs = (dense ? 0.6875 : 0.75) * rem, lh = (dense ? 0.875 : 1) * rem, padX = dense ? 6 : 8, hoursW = (dense ? 1.125 : 1.375) * rem;
  const font = `500 ${fs}px ${getComputedStyle(box).fontFamily}`;
  box.style.setProperty("--days", String(days.length));
  box.style.setProperty("--hours", String(hours));
  const body = h("div", { class: "wk-body" });
  // 크리스마스(그 격자의 테마: 친구 격자는 친구 테마 .look-*, 그 밖은 화면 테마)의 과목별은 트리 자리로 칠한다(157판)
  const xmasGrid = box.classList.contains("look-xmas") || (!box.classList.contains("look-light") && !box.classList.contains("look-dark") && xmasShown());
  const colors = opts.colors || ttColor, treed = colors === "item" && xmasGrid;
  const presses = (e) => !opts.still || (opts.tapCourses && !e.item.custom); // 누르나: 공유받은 시간표와 미리 보기는 글이고 스크린리더도 그 글로 읽는다. 친구 시간표는 과목만(과목 정보 팝업, 173판)
  const markOf = (e) => (pv && pv.out.has(e.key) ? " is-out" : pv && pv.own === e.key ? " is-hl" : ""); // 과목 추가의 미리 보기: 빠질 항목은 흐리게, 이미 넣은 분반은 테두리
  const late = opts.blank ? [] : entries.filter((e) => !e.meetings.length); // 시간이 없는 강의: 표 아래에 넣은 차례로 한 줄씩
  const lateRow = (e) => { // 읽는 글은 칸처럼 한 덩이로 둔다: 나눠 두면 톡백이 누르지 않는 줄을 '시간 미정SNU …'로 붙여 읽는다(QA 12/24)
    const press = presses(e), name = courseName(e), said = `시간 미정 ${name}`;
    return h("li", {}, h(press ? "button" : "span", { class: `wk-un${markOf(e)}`, ...(press ? { type: "button", "data-key": e.key, "aria-haspopup": "dialog", "aria-label": said } : {}) },
      h("span", { class: "dot", "aria-hidden": "true", style: { background: treed ? treeDot() : itemDot(e.item, colors) } }), press ? null : h("span", { class: "sr-only" }, said), h("span", { class: "u-name", "aria-hidden": "true" }, name)));
  };
  const under = late.length ? [h("ul", { class: "wk-untimed" }, late.map(lateRow))] : opts.gap ? [h("div", { class: "wk-untimed", style: { height: `${opts.gap}px` } })] : [];
  drawIn(box, [h("div", { class: "wk-head", "aria-hidden": "true" }, h("span"), days.map((d) => h("span", {}, DAY_KO[d]))), body, ...under]); // 격자 높이를 재기 전에 넣는다(줄까지 창에 들어오게)
  const fill = opts.fit ? frFillHour(box, body, hours, rem) : opts.hourPx ? 0 : wkFillHour(box, body, hours, rem);
  const low = !own ? 0 : !t.items.length ? wkPhoneHour($("items").querySelector(".add-trio"), FR_HOUR_MIN) // 폰의 빈 시간표
    : late.length ? wkPhoneHour($("tt-legend").hidden ? box : $("tt-legend"), wkLateLeast(box, blocks.length > 0)) : 0;
  const hourPx = opts.fit ? fill || MINE_HOUR_MIN * rem
    : opts.hourPx || low || (fill ? Math.max(MINE_HOUR_FIT * rem, fill) : Math.max(MINE_HOUR_MIN * rem, (30 * rem) / hours));
  box.style.setProperty("--hour-h", `${hourPx}px`);
  for (let i = 0; i <= hours; i++) {
    body.append(h("div", { class: "wk-line", "aria-hidden": "true", style: { top: `${i * hourPx}px` } }));
    if (i < hours) body.append(h("span", { class: "wk-hour", "aria-hidden": "true", style: { top: `${i * hourPx}px` } }, String(h0 + i)));
  }
  if (opts.blank) return;
  if (own) {
    wkWidth = box.clientWidth;
    wkFill = wkFillWide.matches || low ? hourPx : 0;
    wkGeom = { h0, hourPx };
  }
  const at = (m) => ({ top: `${((m.start - h0 * 60) / 60) * hourPx}px`, height: `${((m.end - m.start) / 60) * hourPx - 2}px`,
    left: `calc(${days.indexOf(m.day)} * (100% + 2px) / ${n})`, width: `calc((100% + 2px) / ${n} - 2px)` });
  // 미리 보기: 넣으면 생길 칸(점선, 글자는 과목명과 강의실. 칸들 위에 얹는다). 마우스를 받지 않는다
  const addGhosts = () => {
    if (!ghosts.length) return;
    // 끝 번호 붙이기(glueTail)의 폭: 칸 폭(.wk-ghosts 는 시각 칸 --wk-hours + 2px 오른쪽) − 안쪽 여백 3·3 − 점선 2·2
    const gw = (body.clientWidth - hoursW) / n - 2 - 10, gName = breakLong(glueTail(shortName(pv.name), gw, canvasWidth(font)), gw, canvasWidth(font));
    const gRoom = (text) => (manySpots(text) ? spotLines(spotsOf(text), font, gw).kids : [text]);
    body.append(h("ol", { class: "wk-ghosts", "aria-hidden": "true" }, ghosts.map((m) => h("li", { style: at(m) },
      h("span", { class: "wk-ghost" }, h("span", { class: "b-title" }, gName), h("span", { class: "b-room" }, ...gRoom(roomLabel(m))))))));
  };
  if (!t.items.length) { if (ghosts.length) addGhosts(); else body.append(h("p", { class: "wk-empty" }, "시간표가 비어 있어요")); return; }
  if (!blocks.length) { addGhosts(); return; }
  blocks.sort((a, b) => a.m.day - b.m.day || a.m.start - b.m.start || a.m.end - b.m.end);
  for (let i = 0; i < blocks.length; i++) {
    for (let j = 0; j < i; j++) {
      const a = blocks[j], b = blocks[i];
      if (a.e !== b.e && meetsOverlap(a.m, b.m)) { if (!a.half) a.half = "half"; b.half = "half right"; }
    }
  }
  const list = h("ol", { class: "wk-blocks" });
  body.append(list);
  const colW = (list.clientWidth + 2) / n - 2;
  const tree = treed ? T.treeSlots(entries.filter((e) => !(opts.grayHidden && e.item.hidden))) : null; // 친구가 숨긴 회색 칸은 세지 않는다
  for (const { e, m, half } of blocks) {
    const top = ((m.start - h0 * 60) / 60) * hourPx, height = ((m.end - m.start) / 60) * hourPx - 2;
    const textW = (half ? (colW - 2) / 2 : colW) - padX;
    // 끝 번호는 앞 낱말에(glueTail), 줄보다 긴 낱말은 글자 사이에서도 줄을 바꾼다(breakLong)
    const glued = glueTail(e.item.custom ? e.item.title : shortName(courseName(e)), textW, canvasWidth(font));
    const name = breakLong(glued, textW, canvasWidth(font));
    const spoken = e.item.custom ? customPlace(m) : roomLabel(m); // 스크린리더는 늘 '200동 4213호'(일정은 건물과 장소 글 '301동 3층 라운지', 162판)
    const free = e.item.custom && freePlace(m); // 일정의 장소 글(호실 번호가 아닌 글): 과목 강의실처럼 늘 다 보이게 하지 않는다(아래)
    const full = dense && spoken && !free ? roomShort(m) : spoken;
    // 강의실 글과 줄 수(여러 곳을 적은 글은 한 곳씩, spotLines. 좁은 격자는 건물·호 덩이 또는 긴 낱말만 글자 사이, denseRoom). 낮아서 과목명 한 줄도 못 두면 건물만('43-1동')
    let room = "", roomKids = [], roomLines = 0, roomWide = false;
    const setRoom = (text) => {
      room = text; roomWide = false;
      if (!text) { roomKids = []; roomLines = 0; }
      else if (!e.item.custom && manySpots(text)) ({ kids: roomKids, lines: roomLines, wide: roomWide } = spotLines(spotsOf(text === full ? spoken : text, dense), font, textW, dense ? { spare: 3, track: -0.01 * fs } : {}));
      else if (dense) ({ kids: roomKids, lines: roomLines } = denseRoom(m, text, textW, font));
      else { roomKids = [text]; roomLines = textLines(text, font, textW); }
    };
    setRoom(full);
    // 낮은 칸: 과목명 한 줄 + 강의실 한 줄(강의실이 없으면 과목명 한 줄)이 위아래 여백 3·3 안에 들어가지 않는 칸이다. 두 줄보다 2px 이상 높으면(pair) 여백을 빼고 두 줄을 세로 가운데에(235판 .tight.
    // 강의실이 두 줄로 꺾이면 건물만(토요일까지 있는 폰의 '200-4213' → '200동'), 일정의 장소 글은 한 줄로 자른다). 건물만 적어도 꺾이거나(겹친 반 칸) 그보다 낮으면 한 줄에 나란히(156판 .short, 사이 space-1).
    // 나란히 둘 때 강의실은 과목명이 세 글자 + … 까지 줄어도 들어가는 것만(그대로 → 건물만 '26동' → 없음). 한 줄 높이보다 낮은 칸은 글 없이(칸 이름·읽는 글은 그대로)
    const bld = !m.building ? "" : e.item.custom ? buildingLabel(m.building) : buildingsLabel(m);
    const bare = height < lh, squat = height - 6 < (room ? 2 : 1) * lh, pair = squat && !!room && height >= 2 * lh + 2;
    if (pair && roomLines > 1 && !free && bld) setRoom(bld);
    const tight = pair && (roomLines === 1 || free), short = squat && !bare && !tight;
    const inner = height - 5.5; // 줄 수를 셀 자리(위아래 여백 3·3). 딱 맞는 칸(한 시간 40 의 75분 칸 = 3 + 14×3 + 3)이 끝수로 한 줄을 잃지 않게 0.5 여유
    let oneLine = "";
    if (short) {
      const w = canvasWidth(font);
      oneLine = e.item.custom ? e.item.title : shortName(courseName(e));
      const chars = [...oneLine], least = w(chars.length > 3 ? `${chars.slice(0, 3).join("")}…` : oneLine);
      room =[full, bld].find((s) => s && least + 4 + w(s) <= textW) || "";
      roomKids = room ? [room] : [];
    } else if (tight) roomLines = 1;
    else if (free && room) { // 162판: 이름 줄이 먼저(칸에 한 줄은 장소에 남긴다), 장소는 낱말 사이에서 줄을 바꾸며 남는 줄만큼, 마지막 줄 말줄임
      const total = Math.floor(inner / lh);
      roomLines = Math.max(1, Math.min(roomLines, total - Math.max(1, Math.min(textLines(glued, font, textW), total - 1))));
    } else { // 과목명 한 줄도 안 남거나 강의실 조각이 칸보다 길면 건물만, 그것도 안 되면(시간이 겹쳐 폭이 반인 칸) 강의실 없이. 그대로 두면 과목명이 눌려 안 보인다
      const crushed = () => !!room && (roomWide || inner - roomLines * lh < lh);
      if (crushed() && bld) setRoom(bld);
      if (crushed()) setRoom("");
    }
    const lines = Math.max(1, Math.floor((inner - roomLines * lh) / lh));
    const said = [`${DAY_KO[m.day]} ${hm(m.start)}~${hm(m.end)} ${e.item.custom ? e.item.title : courseName(e)}`, spoken, clash.has(e.key) ? "시간 겹침" : ""].filter(Boolean).join(", ");
    const place = { top: `${top}px`, height: `${height}px`, left: `calc(${days.indexOf(m.day)} * (100% + 2px) / ${n})`, width: `calc((100% + 2px) / ${n} - 2px)` };
    if (opts.grayHidden && e.item.hidden) { // 친구가 숨긴 과목·일정(130판): 이름·강의실 없이 그 시간만 회색 칸(fill, line-strong 점선)
      list.append(h("li", { style: place }, h("span", { class: `wk-block is-hidden${half ? ` ${half}` : ""}` },
        h("span", { class: "sr-only" }, `숨긴 항목, ${DAY_KO[m.day]} ${hm(m.start)}~${hm(m.end)}`))));
      continue;
    }
    const slot = tree && tree.get(e.key);
    const cls = `wk-block${half ? ` ${half}` : ""}${short ? " short" : tight ? " tight" : ""}${markOf(e)}`;
    const style = { background: slot ? treeFill(slot) : itemFill(e.item, colors), ...(slot ? treeInk(slot) : itemInk(e.item, colors)), "--lines": String(short ? 1 : lines) };
    const clip = free && !short; // 장소 글은 남는 줄(roomLines)까지 그리고 끝을 말줄임(.b-place)
    const parts = bare ? [] : [h("span", { class: "b-title", "aria-hidden": "true" }, short ? oneLine : name),
      room ? h("span", { class: clip ? "b-room b-place" : "b-room", "aria-hidden": "true", style: clip ? { "--place-lines": String(roomLines) } : null }, ...roomKids) : null];
    list.append(h("li", { style: place },
      presses(e) ? h("button", { type: "button", class: cls, "data-key": e.key, "aria-haspopup": "dialog", "aria-label": said, style }, ...parts)
        : h("span", { class: cls, style }, ...parts, h("span", { class: "sr-only" }, said))));
  }
  addGhosts();
}

/** 항목 목록: 첫 수업의 요일·시각 순(시간이 없는 것은 맨 뒤), 맨 아래 셋으로 나눈 '과목 추가' | '직접 추가' | '이미지로 추가'(10/23 저녁 사용자:
 *  "이미지로 추가는 과목추가, 직접 추가, 이 옆에 이미지로 추가 이렇게 3개로 구성하자". 칸이 좁아 아이콘 아래에 이름) */
function renderItems(entries, clash) {
  const first = (e) => (e.meetings.length ? Math.min(...e.meetings.map((m) => m.day * 1440 + m.start)) : Infinity);
  const sorted = [...entries].sort((a, b) => first(a) - first(b));
  const add = (kind, paths, text) => h("button", { type: "button", class: "add-row", "data-add": kind,
    "aria-describedby": kind === "image" && !$("items-error").hidden ? "items-error" : null }, icon(paths, 20), h("span", {}, text));
  const tree = ttColor === "item" && xmasShown() ? T.treeSlots(entries) : null; // 크리스마스의 점은 격자 칸과 같은 트리 자리(157판, 칸이 없으면 leaf-6)
  setKids($("items"), [...sorted.map((e) => itemRow(e, clash, tree)),
    h("li", { class: "add-trio" }, add("course", I.plus, "과목 추가"), add("custom", I.plus, "직접 추가"), add("image", IMAGE_ICON, "이미지로 추가"))]);
  $("tt-legend").hidden = ttColor !== "cls" || !entries.length;
}

/** 행: 색 점, 이름, 메타('001(홍승윤) · 전선 · 3학점', 일정은 '금 16:00~18:00 · 63동'), 태그, 빼기 ×. 행 어디든 눌린다(×만 따로) */
function itemRow(e, clash, tree = null) {
  const it = e.item;
  const name = courseName(e);
  const meta = it.custom ? customWhen(e.meetings) : [sectionLabel({ no: it.no, instructor: it.instructor }), it.cls, fmtCredit(state.byId.get(it.course)?.credit ?? it.credit)].filter(Boolean).join(" · "); // 학점은 머리의 합(ttSum)처럼 지금 편람의 것
  const tags = itemTags(e, clash);
  return h("li", { class: "course", "data-key": e.key },
    h("button", { type: "button", class: "course-hit", "data-item": e.key, "aria-haspopup": "dialog", "aria-label": srLine(name, meta, tags.map(([, x]) => x)) },
      h("span", { class: "dot", "aria-hidden": "true", style: { background: tree ? treeDot(tree.get(e.key)) : itemDot(it) } }),
      h("span", { class: "c-body" }, h("span", { class: "c-title" }, name), h("span", { class: "c-meta" }, meta))),
    tags.length ? h("span", { class: "tags", "aria-hidden": "true" }, tags.map(([k, x]) => h("span", { class: k ? `tag ${k}` : "tag" }, x))) : null,
    h("button", { type: "button", class: "icon-btn remove", "data-drop": e.key, "aria-label": `${name} 빼기` }, icon(I.x, 20)));
}

/** 항목 빼기: 확인 없이 빼고 스낵바 '과목을 뺐어요'·'일정을 뺐어요' [되돌리기]. 되돌리면 같은 시간표의 같은 자리로 */
function dropItem(key, { fromList = false } = {}) {
  const t = curTt();
  const at = t.items.findIndex((x) => T.itemKey(x) === key);
  if (at < 0) return;
  const it = t.items[at];
  const row = $("items").querySelector(`li[data-key="${CSS.escape(key)}"]`);
  const keyboard = Boolean(fromList && row && row.querySelector(":focus-visible"));
  const sib = row && (row.nextElementSibling?.dataset.key ? row.nextElementSibling : row.previousElementSibling);
  const nextKey = sib && sib.dataset.key;
  putTt(T.removeItem(t, key));
  renderMine();
  if (keyboard) ($("items").querySelector(`li[data-key="${CSS.escape(nextKey || "")}"] .remove`) || $("items").querySelector('[data-add="course"]'))?.focus();
  const name = it.custom ? it.title : it.name;
  announce(`${name} 뺐어요`);
  showSnackbar(it.custom ? "일정을 뺐어요" : "과목을 뺐어요", "되돌리기", () => {
    const cur = mine.list.find((x) => x.id === t.id);
    if (!cur || cur.items.some((x) => T.itemKey(x) === key)) return;
    const items = cur.items.slice();
    items.splice(Math.min(at, items.length), 0, it);
    putTt({ ...cur, items, updated: new Date().toISOString() }, { select: false });
    renderMine();
    $("items").querySelector(`li[data-key="${CSS.escape(key)}"] .course-hit`)?.focus();
  });
}

/** 겹치는 항목을 빼고 넣은 것을 되돌린다: 넣은 항목을 빼고, 뺀 항목과 바꾸기 전 분반(restore)을 돌려놓는다 */
function undoReplace(tid, addedKey, restore) {
  const cur = mine.list.find((x) => x.id === tid);
  if (!cur) return;
  const again = new Set(restore.map(T.itemKey));
  const items = cur.items.filter((x) => T.itemKey(x) !== addedKey && !again.has(T.itemKey(x)));
  putTt({ ...cur, items: [...items, ...restore], updated: new Date().toISOString() }, { select: false });
  mineChanged();
}

/**
 * 시간표에 항목을 넣는다(과목 추가 화면의 추가·바꾸기, 항목 시트의 바꾸기, 직접 추가). 같은 과목의 다른 분반은 바꿔 넣는다(색은 그대로).
 * 시간이 겹치는 항목이 있으면 묻지 않고 빼고 넣는다(T.addItem force). → {tid, added: 넣은 항목 열쇠, restore: 되돌릴 때 돌려놓을 항목들(T.addItem 의 removed),
 * removed: 겹쳐서 뺀 항목 수(바꿔 넣느라 뺀 같은 과목의 분반은 세지 않는다)}
 */
function placeItem(item, color = null) {
  let out = null;
  editTt((t) => {
    const r = T.addItem(t, item, { force: true, byId: state.byId });
    const swapped = (x) => T.itemKey(x) === T.itemKey(item) || (!!item.course && x.course === item.course);
    out = { tid: t.id, added: T.itemKey(item), restore: r.removed, removed: r.removed.filter((x) => !swapped(x)).length };
    const spread = spreadColors(r.t);
    return color === null ? spread : T.updateItem(spread, T.itemKey(item), { color }); // 직접 추가 시트에서 고른 색(162판. 퍼뜨리기 뒤에)
  });
  return out;
}
/** 같은 색이 둘 이상인데 아무도 안 쓰는 색이 있으면, 같은 색의 나중에 넣은 항목부터 안 쓴 색으로 옮긴다(11/16 사용자 "과목 추가할 때 색은 최대한 안 겹치는
 *  방향으로 해줘"). 새 항목은 T.addItem 이 이미 안 쓴 색(다 쓰면 가장 덜 쓴 색)을 준다. 겹친 색은 과목이 여덟 개를 넘었다가 빠지면 남는다(예: 0·1·…·7·0·1 에서 넷을 빼면 0·1 이 둘씩) */
function spreadColors(t) {
  const used = new Set(t.items.map((it) => it.color));
  const free = range(0, T.COLORS - 1).filter((c) => !used.has(c));
  if (!free.length || used.size === t.items.length) return t;
  const seen = new Set();
  const items = t.items.map((it) => {
    if (!seen.has(it.color)) { seen.add(it.color); return it; }
    return free.length ? { ...it, color: free.shift() } : it;
  });
  return { ...t, items };
}

$("tt-switch").addEventListener("click", (e) => openTtList(e.currentTarget));
$("route-run").addEventListener("click", () => routeTt(curTt()));
$("items").addEventListener("click", (e) => {
  const drop = e.target.closest("[data-drop]");
  if (drop) { dropItem(drop.dataset.drop, { fromList: true }); return; }
  const hit = e.target.closest("[data-item]");
  if (hit) { openItem(hit.dataset.item, hit); return; }
  const add = e.target.closest("[data-add]");
  if (!add) return;
  itemsError(null); // 지난 이미지로 추가 오류 줄은 다음 추가에서 거둔다
  if (add.dataset.add === "course") openAdd(add);
  else if (add.dataset.add === "image") $("tt-file").click();
  else openCustom(null, add);
});
$("tt-share").addEventListener("click", (e) => openShare(e.currentTarget));
$("wk").addEventListener("click", (e) => {
  const b = e.target.closest("[data-key]");
  if (b) openItem(b.dataset.key, b);
});
// 격자 폭이 바뀌면(화면 회전, 폭 구간) 칸 글자를 다시 맞춘다
new ResizeObserver(() => {
  const w = $("wk").clientWidth;
  if (mineShown() && w && Math.abs(w - wkWidth) >= 1) renderMine();
}).observe($("wk"));

// ---- 시간표 목록 시트: 학기 묶음(접고 편다. 다른 학기를 고르면 앱 전체의 학기가 바뀐다), 시간표 행과 행마다 ⋯(시간표 메뉴 팝업), 맨 아래 '+ 새 시간표'(50개까지), 칸 색.
// 시간표를 통째로 바꾸는 일은 그 시간표 행의 ⋯ 가 여는 시간표 메뉴 팝업에서 한다(10/30 오후 사용자: "시간표 옵션은 그냥 창으로 띄우고". 그 전에는 행 아래에 펼쳤고
// 10/23 까지는 머리 줄 ⋯ 의 메뉴 시트가 보는 시간표 하나에만 걸었다. 아래 '시간표 메뉴 팝업').
// '동선 탐색에 담기'는 10/23 오후 사용자가 없앴다("동선 탐색에 넣기는 없애버리고 걍 동선 확인하기를 분반 정보 포함해서 동선탐색으로 보내": 아래 routeTt)
// 학기는 접고 펴는 목록(10/30 사용자, SNUTT 의 시간표 목록 그림과 함께: "시간표 목록도 그 학기 선택하는 거 SNUTT처럼 저런 형식의 목록으로 정리하는 게 나을 듯").
// 그 전에는 맨 위 연도·학기 선택칸 둘과 그 학기 시간표 목록이었다. 펼친 학기(tlSems)는 시트를 열 때 지금 학기 하나.
// 새 시간표는 목록 맨 아래 '+ 새 시간표' 하나가 학기와 이름을 고르는 팝업을 띄운다(10/30 사용자: "다른 학기의 시간표를 만들 수가 없음", 이어 "걍 새 시간표 추가할 때
// 학기랑 시간표 이름 선택하는 창을 하나 띄워주자". 아래 '새 시간표 팝업')
let tlSems = new Set();
function openTtList(opener) {
  tlSems = new Set([mine.sem]);
  renderTtList();
  openSheet($("tt-list-sheet"), opener);
}
// 이미지로 저장(10/23 디자인 75판): 사진 저장이 안 되는 앱(canSaveImage)과 비어 있는 시간표에는 없다. '이미지 보내기'는 10/23 저녁 사용자가 없애고
// 머리 줄의 공유 버튼으로 옮겼다("'이미지 보내기' 이거 없애버리고 오른쪽 위에 공유 … 버튼")
const TT_ACTS = [["copy", "복사하기"], ["primary", "대표 시간표로 설정하기"], ["save-image", "이미지로 저장"], ["delete", "삭제"]];
/** 목록의 학기(최근 먼저): 시간표가 있는 학기와 지금 보는 학기(비어 있으면 아직 만들지 않은 빈 시간표 1). 다른 학기에는 + 새 시간표 팝업에서 만든다 */
function tlSemesters() {
  const ids = state.semesters.map(([id]) => id).filter((id) => /^\d{4}-[12SW]$/.test(id));
  const shown = ids.filter((id) => id === mine.sem || T.hasTimetables(store.get(semKey(T.STORE_KEYS.list, id), [])));
  if (mine.sem && !shown.includes(mine.sem)) shown.unshift(mine.sem);
  return shown;
}
/** 시간표의 메타: '총 9학점 · 과목 3 · 일정 1'. unit: 읽는 글에서 수 뒤에 붙이는 '개' */
function ttMeta(t, unit = "") {
  const n = t.items.filter((it) => !it.custom).length, m = t.items.length - n, sum = ttSum(t);
  return t.items.length ? [n ? `총 ${sum}학점` : "", n ? `과목 ${n}${unit}` : "", m ? `일정 ${m}${unit}` : ""].filter(Boolean).join(" · ") : "비어 있음";
}
function renderTtList() {
  const cur = curTt();
  // 시간표 행: 이름(태그 대표)과 메타, 행 끝 ⋯ 가 시간표 메뉴 팝업을 연다(10/30 오후 사용자: "시간표 옵션은 그냥 창으로 띄우고". 그 전에는 행 아래에 펼쳤고 단추는
  // 학기 머리와 같은 펼침 꺾쇠였다: "시간표 메뉴도 ... 위아래 꺾쇠로 동일하게". 펼치지 않으니 꺾쇠 대신 ⋯). 지금 보는 시간표에는 체크를 두지 않는다(10/30 오후 사용자:
  // "체크표시랑 아래 꺾쇠 같이 있으니까 별로임. 걍 체크는 빼는 게 나아 보임". 머리 줄이 지금 시간표를 보인다. 스크린리더는 aria-current).
  // 다른 학기의 행(sem): 누르면 그 학기로 바꾸고 그 시간표를 보인다. ⋯ 는 그 학기로 바꾼 뒤 메뉴를 연다(시간표를 바꾸는 일은 지금 학기 것만 한다)
  // 칠하는 것은 지금 보는 시간표 행만이다(11/5 사용자: "이거 현재 보고있는 시간표만 색칠하는 게 좋을 듯. 대표 시간표를 칠하지 말고". 11/2 부터는 대표 시간표 행만
  // 칠했다: "이것도 대표 시간표만 색깔 칠해줘". style.css .tl-item.is-current. 대표는 이름 옆 태그로 보인다)
  const ttRow = (t, sem) => {
    const on = !sem && t.id === cur.id, tag = t.primary ? h("span", { class: "tag" }, "대표") : null;
    return h("li", { class: on ? "tl-item is-current" : "tl-item" }, h("div", { class: "tl-line" },
      h("button", { type: "button", class: "tt-row", "data-tt": t.id, "data-sem": sem || null, "aria-current": on ? "true" : null,
        "aria-label": srLine(t.title, t.primary && "대표", ttMeta(t, "개")) },
        h("span", { class: "it" }, h("span", { class: "nm" }, h("span", {}, t.title), tag), h("span", { class: "mt" }, ttMeta(t)))),
      h("button", { type: "button", class: "icon-btn tl-more", "data-tt-more": t.id, "data-sem": sem || null, "aria-label": `${t.title} 메뉴`, "aria-haspopup": "dialog" },
        icon(I.more, 24))));
  };
  const group = (sem) => {
    const open = tlSems.has(sem), here = sem === mine.sem, gid = `tl-sem-${uid(sem)}`;
    const head = h("button", { type: "button", class: "tl-sem-head", "data-sem-toggle": sem, "aria-expanded": String(open), "aria-controls": open ? gid : null },
      h("span", {}, semesterLabel(sem)), icon(I.down, 20));
    if (!open) return h("li", { class: "tl-sem" }, head);
    const list = here ? (shownTts().length ? shownTts() : [cur]) : T.parseList(store.get(semKey(T.STORE_KEYS.list, sem), []), sem).filter((t) => !t._newer);
    return h("li", { class: "tl-sem is-open" }, head, h("ul", { class: "tl-tts", id: gid, "aria-label": semesterLabel(sem) }, list.map((t) => ttRow(t, here ? null : sem))));
  };
  const groups = tlSemesters().map(group);
  // 목록 맨 아래 + 새 시간표 하나(10/23 저녁 사용자가 옆의 '이미지 불러오기'를 항목 목록의 '이미지로 추가'로 옮겼다: "그 시간표 거기서는 빼버리고"):
  // 학기와 이름을 고르는 팝업(아래 openNewTt)
  groups.push(h("li", { class: "tl-new" }, h("button", { type: "button", class: "menu-row add", "data-tt-new": "", "aria-haspopup": "dialog" }, icon(I.plus, 20), "새 시간표")));
  setKids($("tl-rows"), groups);
  for (const r of document.querySelectorAll('input[name="tt-color"]')) r.checked = r.value === ttColor;
}
/** 목록을 다시 그린 뒤 초점을 같은 자리에(selector 는 #tl-rows 안. 주지 않으면 그리기 전에 초점이 있던 것과 같은 일을 하는 요소) */
function refillTtList(focusSel) {
  const a = document.activeElement, keep = !focusSel && a && $("tl-rows").contains(a) ? ttListSel(a) : null;
  renderTtList();
  const sel = focusSel || keep;
  if (sel) focusTo($("tl-rows").querySelector(sel));
}
const ttListSel = (el) => (["ttMore", "tt", "ttNew", "semToggle"].map((k) => [k, el.dataset[k]]).filter(([, v]) => v !== undefined)
  .map(([k, v]) => `[data-${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}="${CSS.escape(v)}"]`)[0] || null);
const ttById = (id) => (id ? mine.list.find((x) => x.id === id) : curTt().virtual ? curTt() : null) || null;
/** 이름 바꾸기: 비우거나 그대로면 바꾸지 않는다. 같은 학기에 같은 이름이 있으면 '이름 (2)'부터(renamed). 빈 시간표 1이면 이때 만든다 */
function renameTt(id, raw) {
  const v = T.cleanTitle(raw);
  let t = ttById(id);
  if (!t || !v || v === t.title) return null;
  if (t.virtual) { t = T.createTimetable(mine.list, mine.sem); if (!t) return null; mine.list.push(t); mine.id = t.id; }
  const next = { ...t, title: renamed(v, t.id), updated: new Date().toISOString() };
  putTt(next, { select: false });
  renderMine();
  return next;
}
/** 목록에서 다른 학기의 것을 누르면 그 학기로 바꾼다(앱 전체의 학기. 탐색 학기 줄과 같다). 내 시간표는 바로 그 학기 것이 된다(편람은 이어서 받는다) */
function tlGoSem(sem) {
  if (!sem) return;
  keepSem(sem); // 보는 학기의 것을 골라도 적는다(위젯이나 폰 알림으로 연 학기일 수 있다)
  if (sem === mine.sem) return;
  switchSemester(sem);
  tlSems.add(sem);
}
$("tl-rows").addEventListener("click", (e) => {
  const d = $("tt-list-sheet");
  const semHead = e.target.closest("[data-sem-toggle]");
  if (semHead) { // 학기 머리: 접고 편다(여럿을 펴 둘 수 있다)
    const sem = semHead.dataset.semToggle;
    if (tlSems.has(sem)) tlSems.delete(sem); else tlSems.add(sem);
    refillTtList(`[data-sem-toggle="${CSS.escape(sem)}"]`);
    return;
  }
  const more = e.target.closest("[data-tt-more]");
  if (more) {
    tlGoSem(more.dataset.sem);
    openTtOpts(more.dataset.ttMore, more);
    return;
  }
  const row = e.target.closest("[data-tt]");
  if (row) {
    tlGoSem(row.dataset.sem);
    if (row.dataset.tt) selectTt(row.dataset.tt);
    renderMine();
    closeSheet(d);
    return;
  }
  const make = e.target.closest("[data-tt-new]");
  if (make) openNewTt(make);
});
// ---- 새 시간표 팝업(10/30 사용자: "다른 학기의 시간표를 만들 수가 없음", 이어 "걍 새 시간표 추가할 때 학기랑 시간표 이름 선택하는 창을 하나 띄워주자").
// 시간표 목록 맨 아래 + 새 시간표가 연다. 묻는 팝업과 같은 가운데 팝업이고 목록 시트 위에 뜬다(10/30 오후 사용자가 시간표 메뉴 팝업을 보고 "첫번째 창이 두번째 창 위로
// 올라오게". 닫으면 목록 그대로, 초점은 + 새 시간표. 만들면 둘 다 닫고 새 시간표를 보인다).
// 학기(연도·학기 선택칸, 처음은 지금 학기. 편람이 있는 모든 학기)와 이름(처음은 그 학기의 '시간표 n', 고치지 않았으면 학기를 바꿀 때 따라 바뀐다. 비우면 '시간표 n'),
// [닫기] [만들기]. 만들면 그 학기(다르면 앱 전체의 학기를 바꾼다)에 만들어 바로 보인다. 같은 이름이 있으면 뒤에 ' (2)'부터(T.createTimetable). 50개면 만들지 않고 팝업 안 오류 줄
let tnEdited = false;
const tnSem = () => ($("tn-year").hidden ? mine.sem : `${$("tn-year").value}-${$("tn-term").value}`);
const tnList = (sem) => (sem === mine.sem ? mine.list : T.parseList(store.get(semKey(T.STORE_KEYS.list, sem), []), sem));
function tnError(text) {
  $("tn-error").hidden = !text;
  $("tn-error").textContent = text || "";
  if (text) $("tn-make").setAttribute("aria-describedby", "tn-error"); else $("tn-make").removeAttribute("aria-describedby");
}
function tnSemChanged() {
  tnError(null);
  if (!tnEdited) $("tn-name").value = T.nextTitle(tnList(tnSem()));
}
function openNewTt(opener) {
  fillTerm($("tn-year"), $("tn-term"), mine.sem || state.semester);
  tnEdited = false;
  tnSemChanged();
  openSheet($("tt-new"), opener, { over: true });
}
$("tn-year").addEventListener("change", () => {
  if (moreYears($("tn-year"), $("tn-term"))) return;
  if (termMore === $("tn-year")) termMore = null; // 해를 골랐으면 다시 접는다(고른 해는 남는다)
  const term = termInYear($("tn-year").value, tnSem());
  fillTerm($("tn-year"), $("tn-term"), `${$("tn-year").value}-${term || $("tn-term").value}`);
  tnSemChanged();
});
$("tn-term").addEventListener("change", tnSemChanged);
$("tn-name").addEventListener("input", () => { tnEdited = true; tnError(null); });
$("tn-name").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  makeNewTt();
});
$("tn-make").addEventListener("click", makeNewTt);
function makeNewTt() {
  const sem = tnSem(), title = $("tn-name").value;
  if (!T.createTimetable(tnList(sem), sem, { title })) { // 50개: 학기를 바꾸지 않고 팝업 안에서 알린다
    tnError(FULL_TEXT);
    announce(FULL_TEXT, "alert");
    return;
  }
  keepSem(sem);
  if (sem !== mine.sem) switchSemester(sem); // 내 시간표는 바로 그 학기 것이 된다(편람은 이어서 받는다)
  const t = T.createTimetable(mine.list, mine.sem, { title });
  if (!t) return;
  putTt(t);
  renderMine();
  closeSheet($("tt-new"));
  closeSheet($("tt-list-sheet")); // 만들었으면 목록도 닫고 새 시간표를 보인다
}
// ---- 시간표 메뉴 팝업(10/30 오후 사용자: "시간표 옵션은 그냥 창으로 띄우고". 그 전에는 목록의 행 아래에 펼쳤다): 목록 시트 행마다 ⋯ 가 연다. 묻는 팝업과 같은 가운데 팝업이고
// 목록 시트 위에 뜬다(이어서 "첫번째 창이 두번째 창 위로 올라오게 만들어줘. 없애고 두번째 창 없애고 첫번째 창만 남기지 말고". 처음 넣은 것은 목록을 닫았다가 팝업을 닫으면
// 다시 열었다). 이름·복사·대표를 바꾸면 밑의 목록도 바로 다시 그린다. 닫기·바깥 누르기·Esc·뒤로 가기는 팝업만 닫고 초점은 목록의 그 시간표 ⋯.
// 앱의 사진 저장은 목록까지 닫고 스낵바를 보인다(스낵바의 다시 시도를 누를 수 있게). 지우기는 팝업만 닫고 목록에 남는다(11/16 사용자 "시간표 지우기 눌렀을 때
// 아예 나가버리지 말고 시간표 목록으로 나가도록": 스낵바는 목록 시트 안으로 옮겨 되돌리기를 누를 수 있다, snackHome).
// 머리는 태그(대표)·학기·메타와 이름 입력칸(이름이 곧 입력칸이다. 10/30 사용자: 행의 이름과 입력칸을 "하나로 합치는 게 좋을 것 같고, 이름 수정하는 란이라는 게 좀 더
// 잘 드러났으면", "대표나 과목 수 같은 건 제목 위로". Enter·다른 곳을 누르면 바꾸고, Esc 는 고치던 것을 원래 이름으로), 그 아래 복사하기·대표 시간표로 설정하기(대표가
// 아닌 시간표에만. 10/23 사용자: "'대표에서 빼기' 이거 없애고, 걍 대표 시간표가 아닌 시간표 메뉴에 '대표 시간표로 설정하기' 이거 넣어". 대표는 학기마다 늘 하나:
// 처음 만든 시간표가 대표이고 대표를 지우면 남은 것 중 하나가 대표다)·이미지로 저장·지우기, [닫기]. 복사하면 팝업은 사본을 가리킨다(이어서 이름을 바꿀 수 있게).
// 아직 만들지 않은 빈 시간표 1은 이름 칸만(이름을 바꾸면 만들어진다)
let toId = null; // 팝업이 가리키는 시간표 id(아직 만들지 않은 빈 시간표 1은 "")
const ttOpts = $("tt-opts");
$("to-name").after(icon(I.edit, 20)); // 연필: 누르는 것이 아니라 고칠 수 있다는 표시(입력 중에는 숨긴다)
function toError(text) {
  $("to-error").hidden = !text;
  $("to-error").textContent = text || "";
}
/** 팝업 내용(태그·학기·메타, 이름, 메뉴 줄). focusSel 이 있으면 다시 그린 뒤 그 메뉴 줄에 초점 */
function renderTtOpts(focusSel) {
  const t = ttById(toId);
  if (!t) return;
  $("to-title").textContent = `${t.title} 메뉴`;
  $("to-meta").replaceChildren(srRow(t.primary && "대표", semesterLabel(mine.sem), ttMeta(t, "개")), // 태그와 글이 '대표2026년'으로 붙어 읽혔다(QA 12/25)
    ...(t.primary ? [h("span", { class: "tag", "aria-hidden": "true" }, "대표")] : []), h("span", { "aria-hidden": "true" }, `${semesterLabel(mine.sem)} · ${ttMeta(t)}`));
  if (document.activeElement !== $("to-name")) $("to-name").value = t.title;
  const acts = TT_ACTS.filter(([k]) => !t.virtual && (k !== "primary" || !t.primary) && (k !== "save-image" || (t.items.length && canSaveImage())));
  if (acts.some(([k]) => k === "save-image")) preparedImage(t).catch(() => null); // 열 때 미리 그려 둔다(누르면 바로 저장한다)
  // '친구에게 보이기'는 친구 탭의 '친구에게 보이는 내 시간표'로 옮겼다(11/15 사용자)
  $("to-acts").replaceChildren(...acts.map(([k, text]) => h("li", {}, h("button", { type: "button", class: k === "delete" ? "menu-row danger" : "menu-row", "data-tt-act": k,
    "aria-describedby": k === "copy" && !$("to-error").hidden ? "to-error" : null }, text))));
  $("to-acts").hidden = !acts.length;
  if (focusSel) $("to-acts").querySelector(focusSel)?.focus({ preventScroll: true });
}
function openTtOpts(id, opener) {
  toId = id;
  toError(null);
  renderTtOpts();
  openSheet(ttOpts, opener, { over: true }); // 목록 시트 위에
}
/** 메뉴 줄의 일. 복사하기·대표는 팝업을 그대로 두고 팝업과 밑의 목록을 다시 그린다. 지우기는 팝업만 닫고 다시 그린 목록으로(스낵바의 되돌리기) */
function ttOptsAct(k) {
  const t = ttById(toId);
  if (!t) return;
  if (k === "copy") { // '시간표 1 (2)'처럼 번호를 붙인 사본(T.copyTimetable). 사본이 보는 시간표가 되고 팝업도 사본을 가리킨다
    const c = T.copyTimetable(t, mine.list);
    if (!c) {
      toError(FULL_TEXT);
      renderTtOpts('[data-tt-act="copy"]');
      announce(FULL_TEXT, "alert");
      return;
    }
    putTt(c);
    renderMine();
    renderTtList();
    toId = c.id;
    toError(null);
    renderTtOpts('[data-tt-act="copy"]');
    announce("복사했어요");
  } else if (k === "primary") { // 학기에 대표는 하나다: 이 시간표가 대표가 되고 전 대표는 대표가 아니다. 그 줄은 사라지므로 초점은 바로 아래 줄로
    mineFresh();
    mine.list = T.setPrimary(mine.list, t.id);
    saveMine();
    renderMine();
    renderTtList();
    renderTtOpts($("to-acts").querySelector('[data-tt-act="save-image"]') ? '[data-tt-act="save-image"]' : '[data-tt-act="delete"]');
    announce("대표 시간표로 설정했어요");
  } else if (k === "delete") {
    // 목록에 남는다(11/16 사용자). 초점은 그 자리에 온 시간표의 ⋯, 맨 끝이었으면 앞 것. 학기에 하나 남은 것을 지워 다른 학기로 옮겼으면(deleteTt leave)
    // 그 학기에서 보는 시간표의 ⋯(그 학기 묶음을 편다), 옮길 학기가 없으면 빈 시간표 1 행의 ⋯
    const at = mine.list.findIndex((x) => x.id === t.id), sem = mine.sem;
    deleteTt(t, { leave: true }); // 목록을 다시 그린다(mineChanged, 옮기면 loadSemester)
    const next = (mine.sem === sem && mine.list[Math.min(Math.max(at, 0), mine.list.length - 1)]) || curTt();
    toId = next.id || ""; // 팝업이 닫히면 목록을 다시 그리고 이 시간표의 ⋯ 에 초점(아래 ttOpts close)
    ttOpts.returnTo = null;
    closeSheet(ttOpts);
  }
  else if (k === "save-image") { // 웹은 내려받고 팝업 그대로. 앱이 저장하거나 공유 시트를 띄워 팝업을 닫았으면 목록도 닫는다(스낵바)
    imageAct(k, t, ttOpts).then(() => { if (!ttOpts.open || ttOpts.closing) closeSheet($("tt-list-sheet")); });
  }
}
$("to-acts").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tt-act]");
  if (b) ttOptsAct(b.dataset.ttAct);
});
// 이름 입력칸: Enter 나 다른 곳을 누르면(change) 바꾼다. 비우면 원래 이름. Esc 는 고치던 것을 원래 이름으로 되돌리고(팝업은 닫지 않는다), 고친 것이 없으면 팝업을 닫는다
function commitToName() {
  const input = $("to-name"), t = ttById(toId);
  const done = renameTt(toId, input.value);
  if (!done) { if (t) input.value = t.title; return null; }
  toId = done.id; // 빈 시간표 1이면 이때 만들어져 id 가 생긴다
  input.value = done.title;
  renderTtList();
  renderTtOpts();
  announce("이름을 바꿨어요");
  return done;
}
$("to-name").addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    const t = ttById(toId);
    if (t && e.target.value !== t.title) { e.preventDefault(); e.stopPropagation(); e.target.value = t.title; e.target.select(); }
    return;
  }
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  commitToName();
});
$("to-name").addEventListener("change", commitToName);
// 닫으면 밑의 목록(열려 있고 닫히는 중이 아니면)을 다시 그리고 초점은 그 시간표의 ⋯(이름을 바꾸거나 복사해 목록을 다시 그렸으면 연 ⋯ 는 없어졌다)
ttOpts.addEventListener("close", () => {
  const list = $("tt-list-sheet");
  if (ttOpts.open || !list.open || list.closing) return;
  refillTtList(`[data-tt-more="${CSS.escape(toId || "")}"]`);
});

// ---------------------------------------------------------------- 시간표 이미지(디자인 75판 '시간표 이미지', 컴포넌트 TimetableImage. 10/23 사용자: "시간표 이미지로 내보내는
// 기능도 만들어 줘", "그 이미지에 … 시간표 정보를 지문처럼 … 파일 자체에"). 목록 시트 ⋯ 의 이미지로 저장, 머리 줄 공유(공유 카드의 이미지),
// 항목 목록 맨 아래 이미지로 추가(10/23 저녁 사용자가 '이미지 보내기'·'이미지 불러오기'를 옮겼다).
// 자료는 그림에 보이지 않고 PNG 파일 안의 글 조각(iTXt)에 들어간다(백엔드 timetables.js 의 addTimetableToPng·readTimetableImage·timetableFromImage. 메모는 빠진다).
// 그림(디자인 79판, 10/23 저녁 사용자: "비율 이상함 … 어느 플랫폼에서나 항상 같은 이미지", "디자인 형태는 지금 괜찮음 … 비율이랑 글자 크기만 잘 조절해봐", 비율은 "9:16"):
// 늘 1080×1920 한 장. 화면 밖(.tt-export)에 그림 px 그대로(화면 폭·기기 배율·글자 크기와 상관없이) 판을 짜고(layoutExport) 칸 글자 단계를 고른 뒤(fitExport)
// 그 자리·색·글자를 캔버스로 옮겨 그린다(paintExport). 브라우저가 줄을 바꾼 그대로라 판과 같다.
// DOM 을 그림으로 바꾸는 SVG foreignObject 는 사파리에서 캔버스를 막아(내보낼 수 없게 된다) 쓰지 않는다
const EXPORT_W = 1080, EXPORT_H = 1920;
// 판의 수치(그림 px, 디자인 79판 '시간표 이미지'): 판 여백 위·좌우·아래, 학기 줄, 이름(두 줄까지), 격자 카드 안 여백, 요일 줄, 시간 축, 칸 사이, 시간이 없는 강의의 줄(234판: 위, 줄, 아래, 많아야 열 줄), 색 풀이, 워드마크
const EX = { top: 60, side: 44, bottom: 44, semLh: 46, semGap: 4, nameLh: 80, nameGap: 32, padT: 22, padR: 14, padB: 28, padL: 6,
  dayH: 36, dayGap: 10, axis: 44, gap: 4, unT: 12, unLh: 56, unB: 20, unMax: 10, noteGap: 18, noteLh: 38, markGap: 40, mark: 60 };
// 칸 글자 단계 [과목명, 강의실, 칸 안 여백](줄 높이는 과목명 × 1.27, 강의실 × 1.3 을 반올림: 38·33, 34·30, 30·27, 28·25). 큰 것부터 맞는 단계 하나를 그림 전체에 쓴다
const EX_LEVELS = [[30, 25, 9], [27, 23, 9], [24, 21, 8], [22, 19, 6]];
const IMAGE_ICON = '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="9.8" r="1.6"/><path d="M20.5 15.5l-4.6-4.6-9.4 8.6"/>';
const FULL_TEXT = "시간표는 학기마다 50개까지 만들 수 있어요"; // 10/30 사용자: "50개까지 에요도 50개까지 만들 수 있어요로 바꿔줘"(그 전 "시간표는 학기마다 50개까지예요")
// 못 불러올 때의 오류 줄(readTimetableImage 의 problem)
const IMPORT_PROBLEM = {
  jpeg: "사진으로 전송된 이미지에는 시간표 정보가 없어요. 파일로 받은 이미지를 선택해 주세요.",
  "no-data": "시간표 정보가 없는 이미지예요. 화면 캡처 말고 공유에서 이미지로 저장한 파일을 선택해 주세요.",
  broken: "이미지 파일이 깨졌어요",
  "not-png": "PNG 이미지가 아니에요. 공유에서 이미지로 저장한 파일을 선택해 주세요.",
  newer: "새 버전 앱에서 만든 이미지예요",
};
/** 사진 저장이 되는 곳: 웹(파일로 내려받기)과 앱 연결이 된다고 알린 앱(사진). 앱은 앱 연결이 켤 때 플러그인에 물어 둔 값(TTW_APP.canSaveImage.
 *  백엔드 update63: 답이 오기 전에는 false, 보통 몇 ms 안에 온다. 디자인 79판 '모든 기기에 둔다': iOS·안드로이드 9 이하도 사진에 저장하게 백엔드에 요청했고
 *  그 앱 연결은 true 를 알린다. 그 전 앱 연결에서 그 기기들은 줄이 없다(공유 시트 안에 저장이 있다)). 그 값이 없는 옛 앱 연결이면 웹뷰 사용자 에이전트로
 *  안드로이드 10 이상인지 본다. 그래도 저장이 거절되면(UNSUPPORTED) 공유 시트로 간다 */
function canSaveImage() {
  if (!IN_APP) return true; // 웹·설치한 웹 앱
  const app = window.TTW_APP;
  if (app && "canSaveImage" in app) return !!app.canSaveImage;
  if (SHELL !== "android") return false;
  const v = /Android (\d+)/.exec(navigator.userAgent);
  return !v || Number(v[1]) >= 10;
}
/** 앱 연결의 공유 시트(TTW_APP.shareImage)를 쓸 수 있다: 앱 연결이 알려 준 값(canShareImage, update63), 그 값이 없는 옛 앱 연결은 shareImage 가 있으면 */
const appShares = () => { const app = IN_APP && window.TTW_APP; return !!app && ("canShareImage" in app ? !!app.canShareImage : !!app.shareImage); };
/** '2026년 2학기 시간표 1'(공유 제목), 파일 이름은 거기에 .png(파일 이름에 못 쓰는 글자는 _) */
const imageTitle = (t) => `${semesterLabel(t.sem)} ${t.title}`;
const pngName = (title) => `${title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_")}.png`;
const imageFile = (t) => pngName(imageTitle(t));
// 미리 그린 그림(시간표·테마·다크·칸 색·편람이 같으면 다시 쓴다. 켜 둔 채 편람이 바뀌면 강의실과 학점이 달라진다)
let imageCache = null;
function preparedImage(t) {
  const key = [t.id, t.updated, t.title, document.documentElement.dataset.theme || "", darkNow(), ttColor].join("|"), book = ttBook(t);
  if (!imageCache || imageCache.key !== key || imageCache.book !== book) imageCache = { key, book, png: timetablePng(t) };
  return imageCache.png;
}
/** 저장하고 공유할 그림 하나 { png: PNG 바이트의 Promise 를 주는 함수, name: 파일 이름, title: 공유 제목, again: 저장하지 못해 다시 할 때의 것 }.
 *  시간표는 여기서 바꾸고(다시 할 때 그사이 이름을 바꿨으면 바뀐 것으로), 로드맵 이미지(openRmImage)는 그림을 그대로 넘긴다 */
const picOf = (t) => (typeof t.png === "function" ? t
  : { png: () => preparedImage(t), name: imageFile(t), title: imageTitle(t), again: () => mine.list.find((x) => x.id === t.id) || t });
/** 워드마크: 이벤트 테마는 흰 단색, 그 밖에는 보는 화면의 라이트·다크 판(화면의 .wordmark 와 같다. 테마 탭에서 고른 라이트·다크도 따른다) */
function exportWordmark() {
  if (document.documentElement.dataset.theme) return "icons/wordmark-white.svg";
  return darkNow() ? "icons/wordmark-dark.svg" : "icons/wordmark.svg";
}
/** 시간표 하나 → 자료를 넣은 PNG 바이트(Uint8Array). 1080×1920: 학기·학점 줄, 이름(두 줄까지), 격자 카드(남는 높이를 채운다. 시간이 없는 강의는 표 아래에 한 줄씩), 교과구분별이면 색 풀이, 워드마크 */
async function timetablePng(t) {
  const entries = ttEntries(t), untimed = entries.filter((e) => !e.meetings.length), treed = ttColor === "item" && xmasShown();
  const sum = ttSum(t), sem = semesterLabel(t.sem);
  const legend = ttColor === "cls" && entries.length
    ? h("div", { class: "ex-legend" }, CLS_GROUPS.map(([name, key]) => h("span", {}, h("span", { class: "dot", style: { background: `var(--cls-${key})` } }), name))) : null;
  const rows = untimed.length > EX.unMax ? untimed.slice(0, EX.unMax - 1) : untimed, more = untimed.length - rows.length; // 열 줄을 넘으면 아홉 줄과 '외 3개'
  const late = rows.length ? h("ul", { class: "ex-un" }, rows.map((e) => h("li", {}, h("span", { class: "dot", style: { background: treed ? treeDot() : itemDot(e.item) } }), h("span", { class: "nm" }, courseName(e)))),
    more ? h("li", { class: "more" }, `외 ${more}개`) : null) : null;
  const name = h("p", { class: "ex-name" }, t.title), card = h("div", { class: "ex-card" });
  const mark = h("img", { class: "ex-mark", alt: "", src: exportWordmark() });
  const art = document.documentElement.dataset.theme === "xmas" && !lowArt.matches ? h("img", { alt: "", src: SLEIGH_SRC }) : null; // 크리스마스 썰매 그림
  const root = h("div", { class: "tt-export", "aria-hidden": "true", inert: true },
    h("p", { class: "ex-sem" }, sum ? `${sem} · ${sum}학점` : sem), name, card, legend ? h("div", { class: "ex-notes" }, legend) : null, mark);
  document.body.append(root);
  try {
    await Promise.all([document.fonts ? document.fonts.ready : null, ...[mark, art].map((im) => (im && im.decode ? im.decode().catch(() => null) : null))]);
    layoutExport(root, entries, { name, card, legend: !!legend, late });
    root.dataset.level = String(fitExport(root));
    const pic = paintExport(root, art && art.complete && art.naturalWidth && exportSleighFits(root) ? art : null);
    const blob = await new Promise((res) => pic.toBlob(res, "image/png"));
    return blob ? T.addTimetableToPng(new Uint8Array(await blob.arrayBuffer()), t) : null;
  } finally {
    root.remove();
  }
}
/** 판 짜기(디자인 79판): 이름 줄 수에 따라 카드 위 끝, 색 풀이가 있는지에 따라 카드 아래 끝이 정해지고 격자가 카드를 채운다(표 아래의 줄은 빼고.한 시간 = 격자 높이 ÷ 시간 수. 9~18시·이름 한 줄이면 162).
 *  요일과 시간 범위는 내 시간표와 같다(월–금, 토·일 항목이 있으면 그 요일. 9~18시, 더 이르거나 늦으면 정시로). 칸은 요일 칸 안에 위아래 2씩 띄우고, 겹치는 칸은 반씩 */
function layoutExport(root, entries, { name, card, legend, late }) {
  const lines = Math.min(2, Math.max(1, Math.round(name.getBoundingClientRect().height / EX.nameLh)));
  const head = EX.top + EX.semLh + EX.semGap + EX.nameLh * lines + EX.nameGap;
  const notes = legend ? EX.noteGap + EX.noteLh : 0;
  const cardH = EXPORT_H - head - (EX.markGap + EX.mark + EX.bottom) - notes;
  const bodyH = cardH - EX.padT - EX.dayH - EX.dayGap - (late ? EX.unT + EX.unLh * late.childElementCount + EX.unB : EX.padB); // 시간이 없는 강의의 줄은 카드 안 맨 아래(.ex-un)
  const blocks = [];
  for (const e of entries) for (const m of e.meetings) blocks.push({ e, m, half: "" });
  const days = [0, 1, 2, 3, 4];
  for (const { m } of blocks) if (!days.includes(m.day)) days.push(m.day);
  days.sort((a, b) => a - b);
  let h0 = 9, h1 = 18;
  for (const { m } of blocks) { h0 = Math.min(h0, Math.floor(m.start / 60)); h1 = Math.max(h1, Math.ceil(m.end / 60)); }
  const hours = h1 - h0, hp = bodyH / hours, n = days.length;
  const gridW = EXPORT_W - 2 * EX.side - EX.padL - EX.padR - EX.axis, cw = (gridW - (n - 1) * EX.gap) / n;
  card.style.top = `${head}px`;
  card.style.height = `${cardH}px`;
  const notesEl = root.querySelector(".ex-notes");
  if (notesEl) notesEl.style.top = `${head + cardH}px`;
  const body = h("div", { class: "ex-body", style: { height: `${bodyH}px` } });
  card.replaceChildren(h("div", { class: "ex-days", style: { "--days": String(n) } }, days.map((d) => h("span", {}, DAY_KO[d]))), body, ...(late ? [late] : []));
  for (let i = 0; i <= hours; i++) {
    body.append(h("div", { class: "ex-line", style: { top: `${i * hp - 1}px` } }));
    if (i < hours) body.append(h("span", { class: "ex-hour", style: { top: `${i * hp}px` } }, String(h0 + i)));
  }
  blocks.sort((a, b) => a.m.day - b.m.day || a.m.start - b.m.start || a.m.end - b.m.end);
  for (let i = 0; i < blocks.length; i++) {
    for (let j = 0; j < i; j++) {
      const a = blocks[j], b = blocks[i];
      if (a.e !== b.e && meetsOverlap(a.m, b.m)) { if (!a.half) a.half = "left"; b.half = "right"; }
    }
  }
  const tree = ttColor === "item" && xmasShown() ? T.treeSlots(entries) : null; // 크리스마스의 과목별은 격자와 같은 트리 자리(157판)
  for (const { e, m, half } of blocks) {
    const w = half ? (cw - EX.gap) / 2 : cw;
    const x = EX.axis + days.indexOf(m.day) * (cw + EX.gap) + (half === "right" ? w + EX.gap : 0);
    const room = e.item.custom ? customPlace(m) : roomLabel(m); // 일정은 건물과 장소 글(162판)
    const bld = !m.building ? room : e.item.custom ? buildingLabel(m.building) : buildingsLabel(m);
    const free = e.item.custom && freePlace(m); // 장소 글은 이름 다음에 남는 줄만큼(fitExportBlock)
    const slot = tree && tree.get(e.key);
    body.append(h("div", { class: "ex-block", "data-min": String(m.end - m.start), style: {
      left: `${x}px`, top: `${((m.start - h0 * 60) / 60) * hp + EX.gap / 2}px`, width: `${w}px`, height: `${((m.end - m.start) / 60) * hp - EX.gap}px`,
      background: slot ? treeFill(slot) : itemFill(e.item), ...(slot ? treeInk(slot) : itemInk(e.item)) } },
    h("b", { "data-raw": e.item.custom ? e.item.title : shortName(courseName(e)) }), // 글은 단계마다 fitExportBlock 이 넣는다(끝 번호 붙이기가 글자 크기를 따른다)
    room ? h("i", { class: free ? "is-place" : null, "data-full": room, "data-bld": bld }, room) : null));
  }
}
/** 칸 글자 단계 고르기(디자인 79판): 큰 단계부터 그려 보고 한 칸이라도 걸리면 한 단계 줄인다(22 에서도 걸리면 22). 걸리는 것: 어느 칸이든 과목명의 낱말 하나가 한 줄보다 길다,
 *  75분 이상인 칸에 과목명이 다 들어가지 않거나 강의실이 한 줄로 들어가지 않는다(위아래 여백을 4로 줄여 들어가면 들어간 것).
 *  75분보다 짧은 칸은 단계를 고르는 데 넣지 않는다. 여러 곳을 적은 강의실('61동 320, 102~107호', 백엔드 update237)은 건물만 적은 글로 재고 단계를 고른 뒤에 다시 넣는다(디자인 237판):
 *  다 적은 글을 한 줄로 두려고 하면 그런 수업 하나 때문에 그림 전체가 가장 작은 글자가 됐다. → 고른 단계 번호 */
function fitExport(root) {
  const blocks = [...root.querySelectorAll(".ex-block")];
  const measure = document.createElement("canvas").getContext("2d");
  for (let k = 0; k < EX_LEVELS.length; k++) {
    const [ns, rs, bp] = EX_LEVELS[k], last = k === EX_LEVELS.length - 1;
    root.style.setProperty("--ns", `${ns}px`);
    root.style.setProperty("--nlh", `${Math.round(ns * 1.27)}px`);
    root.style.setProperty("--rs", `${rs}px`);
    root.style.setProperty("--rlh", `${Math.round(rs * 1.3)}px`);
    root.style.setProperty("--bp", `${bp}px`);
    let ok = true;
    for (const bk of blocks) {
      const r = fitExportBlock(bk, measure, true);
      if (r.broken || (!r.full && Number(bk.dataset.min) >= 75)) { ok = false; if (!last) break; }
    }
    if (!ok && !last) continue;
    for (const bk of blocks) if (exportSpots(bk)) fitExportBlock(bk, measure);
    return k;
  }
  return EX_LEVELS.length - 1;
}
/** 이미지 칸의 강의실이 여러 곳을 적은 글인가(일정의 장소 글은 빼고) */
const exportSpots = (bk) => { const i = bk.querySelector("i"); return !!i && !i.classList.contains("is-place") && manySpots(i.dataset.full); };
/** 칸 하나를 그 단계 글자로 맞춘다. 다 들어가지 않으면 이 차례로 줄인다: 위아래 여백 4 → 과목명 줄 수(마지막 줄 말줄임) → 강의실 건물만과 과목명 한 줄 → 과목명 한 줄만.
 *  여러 곳을 적은 강의실은 한 곳씩 줄을 바꿔 다 적어 보고(spotLines), 75분 이상인 칸은 과목명과 함께 다 들어가지 않으면 과목명을 줄이지 않고 건물만 적는다(디자인 237판).
 *  picking(단계를 고르는 동안)이면 처음부터 건물만 적은 글로 잰다.
 *  → { full: 과목명이 다 들어가고 강의실이 한 줄, broken: 과목명의 낱말 하나가 한 줄보다 길다 } */
function fitExportBlock(bk, measure, picking = false) {
  const b = bk.querySelector("b"), i = bk.querySelector("i");
  const fits = () => bk.scrollHeight <= bk.clientHeight + 0.5;
  const clamp = (n) => b.style.setProperty("-webkit-line-clamp", String(n));
  bk.classList.remove("is-tight");
  if (i) { i.style.display = ""; i.textContent = i.dataset.full; i.style.removeProperty("--pl"); }
  b.style.setProperty("-webkit-line-clamp", "unset");
  b.style.display = "block";
  const bs = getComputedStyle(b), raw = b.dataset.raw ?? "";
  measure.font = `${bs.fontWeight} ${bs.fontSize} ${bs.fontFamily}`;
  // 끝 번호는 이 단계 글자 크기로 앞 낱말에 붙인다(glueTail). '낱말 하나가 한 줄보다 길다'는 붙이기 전 낱말로 잰다(디자인 84판: 번호 하나 때문에 그림 전체 글자가 작아지지 않게)
  b.textContent = glueTail(raw, b.clientWidth, (t) => measure.measureText(t).width);
  const need = Math.max(1, Math.round(b.scrollHeight / parseFloat(bs.lineHeight)));
  b.style.display = "";
  const broken = raw.split(" ").some((w) => measure.measureText(w).width > b.clientWidth + 0.5);
  if (i && i.classList.contains("is-place")) { // 일정의 장소 글(162판): 이름이 먼저 줄을 받고 장소는 남는 줄만큼(--pl, 끝 말줄임). 장소가 잘려도 단계를 낮추지 않는다
    const want = Math.max(1, Math.round(i.getBoundingClientRect().height / parseFloat(getComputedStyle(i).lineHeight)));
    const rooms = i.dataset.bld !== i.dataset.full ? ["full", "bld"] : ["full"];
    for (const room of rooms) {
      i.textContent = i.dataset[room];
      for (let n = room === "full" ? need : 1; n >= 1; n--) for (const tight of [false, true]) for (let p = room === "full" ? want : 1; p >= 1; p--) {
        bk.classList.toggle("is-tight", tight);
        clamp(n);
        i.style.setProperty("--pl", String(p));
        if (fits()) return { full: n === need, broken };
      }
    }
    bk.classList.add("is-tight");
    clamp(1);
    i.style.display = "none";
    return { full: false, broken };
  }
  const many = exportSpots(bk), is = many && getComputedStyle(i);
  let wide = false;
  const put = (room) => {
    if (!many) { if (i) i.textContent = i.dataset[room]; return; }
    const r = spotLines(spotsOf(i.dataset[room]), `${is.fontWeight} ${is.fontSize} ${is.fontFamily}`, i.clientWidth);
    wide = r.wide;
    i.replaceChildren(...r.kids);
  };
  const tries = [], add = (room, from, to) => { for (let n = from; n >= to; n--) tries.push([false, room, n], [true, room, n]); };
  if (!many) {
    add("full", need, 1);
    if (i) add("bld", 1, 1);
  } else {
    if (!picking) {
      add("full", need, need);
      if (Number(bk.dataset.min) >= 75) add("bld", need, need);
      add("full", need - 1, 1);
    }
    add("bld", need, 1);
  }
  for (const [tight, room, n] of tries) {
    bk.classList.toggle("is-tight", tight);
    put(room);
    clamp(n);
    if (!wide && fits()) {
      const roomLines = i && !many ? Math.round(i.getBoundingClientRect().height / parseFloat(getComputedStyle(i).lineHeight)) : 1;
      return { full: n === need && (many || room === "full") && roomLines <= 1, broken };
    }
  }
  bk.classList.add("is-tight");
  clamp(1);
  if (i) i.style.display = "none";
  return { full: false, broken };
}
const clearColor = (c) => !c || c === "transparent" || /^rgba\(.*,\s*0\)$/.test(c);
function roundPath(g, x, y, w, hh, r) {
  r = Math.max(0, Math.min(r, w / 2, hh / 2));
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + hh, r);
  g.arcTo(x + w, y + hh, x, y + hh, r);
  g.arcTo(x, y + hh, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
const cornerOf = (cs, r) => { const v = cs.borderTopLeftRadius; return v.endsWith("%") ? (Math.min(r.width, r.height) * parseFloat(v)) / 100 : parseFloat(v) || 0; };
// 크리스마스 썰매 그림(디자인 88판 '시간표 이미지'·'썰매 그림'): 이름 오른쪽, 가운데 (760, 125), 돌리기 전 폭 415, 시계 방향 3°(그림 px)
const EX_SLEIGH = { x: 760, y: 125, w: 415, deg: 3 };
/** 썰매 그림이 학기 줄·이름의 글자와 8 넘게 떨어진다(이름이 길면 빠진다) */
function exportSleighFits(root) {
  const R = root.getBoundingClientRect(), box = sleighBox(R.left + EX_SLEIGH.x, R.top + EX_SLEIGH.y, EX_SLEIGH.w, EX_SLEIGH.deg), span = document.createRange();
  return ![".ex-sem", ".ex-name"].some((sel) => {
    span.selectNodeContents(root.querySelector(sel));
    return [...span.getClientRects()].some((q) => nearBox(box, q));
  });
}
/** 화면 밖 판(그림 px 그대로. 시간표 1080×1920, 로드맵 1920×1440)을 캔버스로: 바탕(이벤트 테마는 무늬 점까지), 썰매 그림(art, 크리스마스),
 *  요소마다 바탕색·둥근 모서리·테두리·잘림, 그림(워드마크), 글자(한 글자씩 판의 그 자리에). over(g, R)는 다 그린 위에 더 그린다(로드맵의 선이수 화살표. 좌표는 화면 자리).
 *  px: 그림 px 하나를 몇 화소로 그리나, w0: 판의 폭(로드맵은 1920 을 1.5배로) */
function paintExport(root, art = null, over = null, px = 1, w0 = EXPORT_W) {
  const R = root.getBoundingClientRect(), k = (w0 / R.width) * px;
  const pic = h("canvas", { width: Math.round(w0 * px), height: Math.round(R.height * k) });
  // GPU 를 쓰지 않고 메모리에 그린다(willReadFrequently). GPU 로 그린 큰 캔버스를 한 번이라도 PNG 로 내보내면 안드로이드 앱은 끌 때까지
  // 과목을 누르거나 시트를 열 때마다 0.3~0.9초씩 멈칫한다(QA 12/24). 불투명 캔버스(alpha: false)로 바꾸지 않는다: 메모리에서는 알파 채널이
  // 그대로 붙고, 크롬이 글자를 LCD 방식(색 번짐)으로 그려 기기마다 그림이 달라진다. 바탕을 다 칠하므로 투명한 점은 없다
  const g = pic.getContext("2d", { willReadFrequently: true });
  g.scale(k, k);
  g.translate(-R.left, -R.top);
  g.fillStyle = getComputedStyle(root).backgroundColor;
  g.fillRect(R.left, R.top, R.width, R.height);
  // 이벤트 테마의 땡땡이: 앱 무늬(style.css --bg-pattern: 16×28 칸 가운데 점과 (8, 14) 옮긴 점, 지름 5)의 3배(48×84 칸, 지름 15. 디자인 79판). 대비를 높인 기기는 무늬가 없다
  const doc = getComputedStyle(document.documentElement);
  if (document.documentElement.dataset.theme && doc.getPropertyValue("--bg-pattern").trim() !== "none") {
    g.fillStyle = doc.getPropertyValue("--bg-tone").trim();
    for (let m = 0; m * 42 <= R.height + 42; m++) {
      for (let x = m % 2 ? 24 : 0; x <= R.width + 48; x += 48) { g.beginPath(); g.arc(R.left + x, R.top + m * 42, 7.5, 0, Math.PI * 2); g.fill(); }
    }
  }
  if (art) {
    const w = EX_SLEIGH.w, hh = (w * 92) / 286;
    g.save();
    g.translate(R.left + EX_SLEIGH.x, R.top + EX_SLEIGH.y);
    g.rotate((EX_SLEIGH.deg * Math.PI) / 180);
    g.drawImage(art, -w / 2, -hh / 2, w, hh);
    g.restore();
  }
  paintKids(g, root);
  if (over) over(g, R);
  return pic;
}
function paintKids(g, el) {
  for (const n of el.childNodes) {
    if (n.nodeType === Node.TEXT_NODE) { paintText(g, n); continue; }
    if (n.nodeType !== Node.ELEMENT_NODE) continue;
    const cs = getComputedStyle(n);
    if (cs.display === "none" || cs.visibility === "hidden") continue;
    const r = n.getBoundingClientRect(), rad = cornerOf(cs, r);
    g.save();
    if (Number(cs.opacity) < 1) g.globalAlpha *= Number(cs.opacity);
    // 이벤트 테마의 색 풀이 판: 둘레 3px 를 바탕색으로(box-shadow 0 0 0 3px)
    const plate = /^(rgba?\([^)]*\)) 0px 0px 0px ([\d.]+)px$/.exec(cs.boxShadow);
    if (plate) { const sp = Number(plate[2]); g.fillStyle = plate[1]; roundPath(g, r.left - sp, r.top - sp, r.width + sp * 2, r.height + sp * 2, rad + sp); g.fill(); }
    if (!clearColor(cs.backgroundColor)) { g.fillStyle = cs.backgroundColor; roundPath(g, r.left, r.top, r.width, r.height, rad); g.fill(); }
    if (parseFloat(cs.borderTopWidth) > 0) paintBorder(g, cs, r, rad);
    if (n instanceof HTMLImageElement && n.complete && n.naturalWidth) g.drawImage(n, r.left, r.top, r.width, r.height);
    if (cs.overflowX !== "visible" || cs.overflowY !== "visible") { roundPath(g, r.left, r.top, r.width, r.height, rad); g.clip(); }
    paintKids(g, n);
    g.restore();
  }
}
/** 테두리(로드맵 이미지): 위에만 있으면 그 선, 네 변이면 둥근 모서리를 따라 한 선으로. 점선은 크롬이 2px 점선을 그리는 6과 4를 둘레에 딱 떨어지게 맞춘다(이은 자리가 겹치지 않게) */
function paintBorder(g, cs, r, rad) {
  const w = parseFloat(cs.borderTopWidth);
  if (!(parseFloat(cs.borderLeftWidth) > 0)) { g.fillStyle = cs.borderTopColor; g.fillRect(r.left, r.top, r.width, w); return; }
  const bw = r.width - w, bh = r.height - w, q = Math.max(0, Math.min(rad - w / 2, bw / 2, bh / 2));
  g.strokeStyle = cs.borderTopColor;
  g.lineWidth = w;
  if (cs.borderTopStyle === "dashed") {
    const round = 2 * (bw + bh - 4 * q) + 2 * Math.PI * q, unit = round / Math.max(1, Math.round(round / 10));
    g.setLineDash([unit * 0.6, unit * 0.4]);
  }
  roundPath(g, r.left + w / 2, r.top + w / 2, bw, bh, q);
  g.stroke();
  g.setLineDash([]);
}
/** 글자: 글자마다 화면의 자리(Range)에 그린다. 줄 수를 넘어 감춘 과목명(-webkit-line-clamp)은 마지막 줄 끝에 말줄임 */
function paintText(g, node) {
  const text = node.data, el = node.parentElement;
  if (!el || !text.trim()) return;
  const cs = getComputedStyle(el);
  g.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  g.fillStyle = cs.color;
  g.textBaseline = "alphabetic";
  const fm = g.measureText("가");
  const ascent = fm.fontBoundingBoxAscent ?? fm.actualBoundingBoxAscent;
  const span = document.createRange(), box = el.getBoundingClientRect();
  const clamp = cs.webkitLineClamp && cs.webkitLineClamp !== "none" ? box.bottom - parseFloat(cs.paddingBottom) : Infinity;
  const glyphs = [];
  for (let i = 0; i < text.length;) {
    const len = text.codePointAt(i) > 0xffff ? 2 : 1, ch = text.slice(i, i + len);
    if (ch.trim()) {
      span.setStart(node, i);
      span.setEnd(node, i + len);
      const rc = span.getClientRects()[0];
      if (rc && rc.width) glyphs.push({ ch, x: rc.left, top: rc.top, right: rc.right, bottom: rc.bottom });
    }
    i += len;
  }
  let shown = glyphs.filter((q) => q.bottom <= clamp + 0.5);
  if (shown.length && shown.length < glyphs.length) {
    const lastTop = shown[shown.length - 1].top, ell = g.measureText("…").width, right = box.right - parseFloat(cs.paddingRight);
    while (shown.length > 1 && shown[shown.length - 1].top === lastTop && shown[shown.length - 1].right + ell > right + 0.5) shown.pop();
    const last = shown[shown.length - 1];
    shown = [...shown, { ch: "…", x: last.right, top: last.top }];
  }
  for (const q of shown) g.fillText(q.ch, q.x, q.top + ascent);
}
/** 이미지로 저장(목록 시트 ⋯, 공유 카드의 이미지 칸)·이미지 공유(공유 카드의 더 보기, 앱 단추를 바로 못 보낼 때). 앱: 사진에 저장(스낵바 '사진에 저장했어요'. 스낵바가 보이게 시트는 닫는다)·공유 시트.
 *  저장하지 못하면(디자인 79판, 앱 연결과 맞춘 꼴은 saveFailed) 시트를 닫고 스낵바, 앱 연결이 못 한다고 하면(UNSUPPORTED: 옛 앱 연결) 공유 시트로.
 *  웹: 파일로 내려받기(브라우저가 알린다)·공유 시트(navigator.share. 파일을 못 보내는 브라우저는 내려받기). 공유를 마치면(앱은 공유 시트를 띄우면)
 *  누른 시트(sheet)를 닫는다. 기기의 공유 시트를 그냥 닫았으면 그대로 둔다. t 는 시간표나 그림 하나(picOf) */
async function imageAct(k, t, sheet) {
  const pic = picOf(t);
  let bytes = null;
  try { bytes = await pic.png(); } catch { bytes = null; }
  if (!bytes) { announce("이미지를 만들지 못했어요", "alert"); return; }
  const { name, title } = pic, app = window.TTW_APP;
  if (k === "save-image" && !IN_APP) { downloadPng(bytes, name); return; }
  if (k === "save-image" && app && app.saveImage) {
    try {
      await app.saveImage({ bytes, name });
      closeSheet(sheet);
      showSnackbar("사진에 저장했어요");
      return;
    } catch (e) {
      if (!e || e.code !== "UNSUPPORTED") { closeSheet(sheet); saveFailed(e, pic); return; }
    }
  }
  if (appShares() && app.shareImage) {
    try { await app.shareImage({ bytes, name, title }); closeSheet(sheet); return; } catch (e) { if (!e || e.code !== "UNSUPPORTED") return; }
  }
  const file = new File([bytes], name, { type: "image/png" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title }); closeSheet(sheet); } catch { /* 닫았다 */ }
    return;
  }
  downloadPng(bytes, name);
  if (k !== "save-image") closeSheet(sheet);
}
/** 앱이 사진에 저장하지 못했다(디자인 79판 '문구'). 앱 연결 TTW_APP.saveImage 의 거절 code: "DENIED"(사진 접근을 허락하지 않았다. 다시 묻지 않는 것도)는
 *  `사진 접근이 꺼져 있어요` [설정](TTW_APP.openSettings 가 앱의 설정 화면을 연다. 없는 앱 연결이면 버튼 없이), 그 밖은 `사진에 저장하지 못했어요` [다시 시도](그 그림을 다시 저장) */
function saveFailed(e, pic) {
  const app = window.TTW_APP;
  if (e && e.code === "DENIED") {
    const open = app && typeof app.openSettings === "function" ? () => Promise.resolve().then(() => app.openSettings()).catch(() => null) : null;
    showSnackbar("사진 접근이 꺼져 있어요", open ? "설정" : "", open);
    return;
  }
  showSnackbar("사진에 저장하지 못했어요", "다시 시도", () => imageAct("save-image", pic.again(), null));
}
function downloadPng(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
  const a = h("a", { href: url, download: name, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// ---------------------------------------------------------------- 받은 시간표 넣기(이미지로 추가, 시간표 링크)
// 10/23 저녁 사용자: 이미지로 추가는 "해당 시간표의 학기에 새로운 시간표로 추가. 알림창으로 ~~학년도 ~~학기로 이동하였어요. 이런 느낌."
// 그 학기에 새 시간표로 넣고(이름이 겹치면 ' (2)'부터) 내 시간표 탭에서 그것을 보인다. 다른 학기면 그 학기로 옮기고 스낵바 '2026년 1학기로 이동했어요',
// 같은 학기면 '시간표를 추가했어요'. 받은 이름·과목명·일정 이름은 남이 만든 파일·링크의 글이라 화면에 글로만 넣는다(h() 는 텍스트 노드로 넣는다. 10/23 법무)
const SEM_ID = /^\d{4}-[12SW]$/;
let itemsErrFor = ""; // 항목 목록 아래 오류 줄을 띄운 때의 '학기|시간표'(다른 시간표로 바뀌면 거둔다)
/** 항목 목록 아래 오류 줄(이미지로 추가를 못 했다)을 띄우거나(글) 거둔다(null). 이미지로 추가 버튼이 그 줄을 가리킨다 */
function itemsError(text) {
  const p = $("items-error");
  p.hidden = !text;
  if (text) p.textContent = text;
  itemsErrFor = text ? `${mine.sem}|${curTt().id}` : "";
  const b = $("items").querySelector('[data-add="image"]');
  if (b && text) b.setAttribute("aria-describedby", "items-error");
  else if (b) b.removeAttribute("aria-describedby");
  // 폰은 목록 끝이 하단 바 바로 위라 새 줄이 바 밑에 생긴다: 보이게 올린다(html 의 scroll-padding-bottom 이 바 높이)
  if (text) p.scrollIntoView({ block: "nearest", behavior: reduceMotion.matches ? "auto" : "smooth" });
}
/** 받은 자료(이미지에 넣는 꼴: T.imagePayload)를 그 학기에 새 시간표로 넣는다. → { t, sem, same } 또는 null(그 학기가 꽉 찼다) */
function addReceived(payload) {
  const sem = payload.sem, same = sem === mine.sem;
  const list = same ? mine.list : T.parseList(store.get(semKey(T.STORE_KEYS.list, sem), []), sem);
  const t = T.timetableFromImage(payload, list);
  if (!t) return null;
  if (same) putTt(t);
  else {
    store.set(semKey(T.STORE_KEYS.list, sem), T.serialize([...list, t]));
    store.set(semKey(T.STORE_KEYS.current, sem), t.id); // 그 학기를 열면 이 시간표가 보인다
  }
  return { t, sem, same };
}
let afterPop = null; // 정보에서 내 시간표 탭으로 기록을 되돌린 뒤 할 일(popstate)
/** 내 시간표 탭으로 가서(이미 거기면 그대로) then 을 부른다. 다른 탭에 쌓아 둔 과목 추가 화면은 거두고 첫 화면으로 */
function goMine(then) {
  if (tab === "mine") { then(); return; }
  stacks.mine.length = 1;
  if (tab === "info" && infoFrom === "mine") { afterPop = then; history.go(-(depth - infoBase + 1)); return; }
  switchTab("mine", then);
}
/** 넣은 시간표를 보인다(위 머리): 내 시간표 탭, 다른 학기면 그 학기로 옮긴다. 편람이 없는 학기(학기 목록에 없다)는 옮기지 못해 '…에 추가했어요'만 */
function showReceived({ sem, same }) {
  goMine(() => {
    if (same) { renderMine(); showSnackbar("시간표를 추가했어요"); return; }
    if (!state.semesters.some(([x]) => x === sem)) { showSnackbar(`${semesterLabel(sem)}에 추가했어요`); return; }
    switchSemester(sem);
    showSnackbar(`${semesterLabel(sem)}로 이동했어요`);
  });
}
/** 이미지로 추가(항목 목록 맨 아래): PNG 안의 시간표 자료(T.readTimetableImage)를 그 학기에 새 시간표로. 못 하면 항목 목록 아래 오류 줄 */
$("tt-file").addEventListener("change", async () => {
  const input = $("tt-file"), f = input.files && input.files[0];
  input.value = ""; // 같은 파일을 다시 골라도 알게
  if (!f) return;
  const fail = (text) => { itemsError(text); announce(text, "alert"); };
  let bytes;
  try { bytes = new Uint8Array(await f.arrayBuffer()); } catch { fail(IMPORT_PROBLEM.broken); return; }
  const r = T.readTimetableImage(bytes);
  if (r.problem) { fail(IMPORT_PROBLEM[r.problem] || IMPORT_PROBLEM.broken); return; }
  if (!SEM_ID.test(r.payload.sem)) { fail(IMPORT_PROBLEM.broken); return; }
  const got = addReceived(r.payload);
  if (!got) { fail(FULL_TEXT); return; }
  itemsError(null);
  showReceived(got);
});

// ---------------------------------------------------------------- 공유(10/23 저녁 사용자: "오른쪽 위에 공유(그 삼각형 느낌 일반적인 공유 버튼) 버튼 만들어서 누르면 카톡, 인스타
// 등등으로 공유할 수 있는 기능", "공유 옵션은 링크로 공유, 이미지로 공유 두 가지 기능", "링크로 공유 했을 때 어플이 있으면 어플 켜서 시간표 추가, 어플 없으면 웹으로
// 시간표 띄우는 기능"). 머리 줄 오른쪽 공유 버튼 → 공유 시트. 11/3 부터 공유 카드(아래 openShare): 링크 | 이미지를 고르고 링크 복사·이미지로 저장, 앱 단추
// (안드로이드 앱은 카카오톡·인스타그램·메시지에 바로, 웹·iOS 는 메시지·더 보기). 받는 쪽: 웹과 앱(앱 연결이 열린 주소를 알려 준다) 모두 '공유받은 시간표' 시트로
// 보여 주고 '내 시간표에 넣기'(11/4 사용자: 앱도 미리 보기. 그 전에는 앱은 바로 넣었다).
//
// 시간표 링크: <웹 앱 주소>#t=<글>. '#' 뒤는 서버로 가지 않는다(웹 서버 기록·링크 미리 보기를 만드는 메신저 서버에 시간표가 가지 않는다).
// 글: 'z' + base64url(deflate-raw(JSON)) 와 'j' + base64url(JSON) 가운데 짧은 것(압축을 못 하는 브라우저는 'j').
// 판 2(12/2 사용자 '이게 링크 공유가 카톡은 짧게 잘 되는데 DM은 저렇게 길게 뜨네 너무 더러워', '어떻게 줄일 수 있는 방법이 없음?'. 인스타그램 DM 은 미리보기 카드 위에
// 주소 글을 따로 띄운다. 백엔드 12/2: 서버 없이 꼴만 줄이기): JSON [2, 학기, 항목 글, 이름?, 덧붙임?]. 여섯 과목이 387자에서 137자쯤, 여덟 과목이 461자에서 152자쯤.
//   항목 글: 항목 차례대로 쉼표로 잇는다. 편람 강좌는 '교과목번호:강좌번호' 또는 '교과목번호:강좌번호:색'. 강좌번호의 앞 0 은 뺀다('001' → '1', 받는 쪽이 세 자리로).
//     색은 차례 색(앞 항목들이 덜 쓴 색 가운데 작은 번호. 과목을 차례로 넣을 때 앱이 주는 색과 같다: linkColor)과 다를 때만 적는다.
//     과목명·교수·학점·구분·편람 수업은 받는 쪽이 그 학기 편람에서 채우고, 편람에 없으면 교과목번호를 이름으로 둔다.
//     '~' 는 덧붙임의 다음 것이 그 자리에 온다: 바꾼 수업이 있는 강좌 [교과목번호, 강좌번호, 색, 바꾼 수업], 보내는 쪽 편람에 없는 강좌와 직접 넣은 일정은
//     이미지에 넣는 항목 꼴의 객체(직접 넣은 일정의 id 는 'c' 로 줄인다. 받는 쪽이 새 id 를 준다)
//   이름: 기본 이름('시간표 2' 꼴)이면 빈 글이고(받는 쪽이 자기 목록의 다음 번호로), 뒤에 아무것도 없으면 칸째 뺀다.
//   판 1([1, 학기, 이름, 항목들], 강좌 항목 [교과목번호, 강좌번호, 색, 과목명, 바꾼 수업?])로 만든 링크도 그대로 읽는다. 옛 앱은 판 2 를 '새 버전 앱에서 만든 링크예요'로 알린다.
// 메모와 친구에게 숨기기는 넣지 않는다(이미지와 같다). 판을 바꾸면 Tachyon 세션에 알린다(요청_Tachyon.md)
const LINK_VERSION = 2;
/** 차례 색: 앞 항목들의 색 가운데 가장 덜 쓴 것(같으면 작은 번호. timetables.js freeColor 와 같은 셈). 판 2 링크의 만드는 쪽과 받는 쪽이 같이 쓴다 */
function linkColor(cols) {
  const n = Array(T.COLORS).fill(0);
  for (const c of cols) n[c]++;
  return n.indexOf(Math.min(...n));
}
const linkColorOf = (c) => (Number.isInteger(c) && c >= 0 ? c % T.COLORS : 0); // 색이 없는 항목은 0 으로 그려서(colorNo) 그 색으로 센다
const LINK_DEFAULT_TITLE = new RegExp(`^${T.DEFAULT_TITLE} \\d+$`); // 기본 이름 '시간표 2'
const LINK_BASE = "https://archi142857.github.io/tt-wizard/"; // 앱이 만드는 링크의 주소(웹 앱. 앱 연결의 TTW_APP.remote 가 있으면 그것)
const LINK_MAX = 64 * 1024; // 받은 글이 이보다 길면 읽지 않는다
const LINK_PROBLEM = {
  broken: "시간표 링크가 깨졌어요",
  newer: "새 버전 앱에서 만든 링크예요",
  old: "이 브라우저에서는 열 수 없는 링크예요",
};
const b64url = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0));
/** 바이트를 압축·풀기 스트림에 통과시킨다. max 를 넘게 나오면 멈추고 던진다(받은 링크의 압축 폭탄) */
async function pipeBytes(bytes, stream, max = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > max) { reader.cancel().catch(() => null); throw new Error("too big"); }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
/** 링크에 넣을 자료(위 머리의 판 2 JSON). 그 학기 편람으로 강좌를 줄인다(지금 보는 학기가 아니면 그 학기 편람을 받는다. 못 받으면 다 덧붙임으로) */
async function linkPayload(t) {
  const live = await coursesFor(t.sem).catch(() => null);
  const toks = [], extra = [], cols = [];
  for (const raw of t.items) {
    const color = linkColorOf(raw.color), c = !raw.custom && live ? live.get(raw.course) : null;
    if (c && c.sections.some((s) => s.no === raw.no)) {
      if (raw.own) { toks.push("~"); extra.push([raw.course, raw.no, color, raw.own]); }
      else {
        const no = /^\d{3}$/.test(raw.no) ? String(Number(raw.no)) : raw.no;
        toks.push(color === linkColor(cols) ? `${raw.course}:${no}` : `${raw.course}:${no}:${color}`);
      }
    } else { // 직접 넣은 일정, 그 학기 편람에 없는 강좌(또는 편람을 받지 못함): 이미지에 넣는 항목 꼴
      const { memo, hidden, alts, ...it } = raw;
      if (it.custom) it.custom = "c";
      toks.push("~");
      extra.push(it);
    }
    cols.push(color);
  }
  const out = [LINK_VERSION, t.sem, toks.join(",")], title = LINK_DEFAULT_TITLE.test(t.title) ? "" : t.title;
  if (title || extra.length) out.push(title);
  if (extra.length) out.push(extra);
  return out;
}
/** 시간표 → 링크의 '#t=' 뒤 글(압축한 것과 안 한 것 가운데 짧은 것) */
async function linkCode(t) {
  const bytes = new TextEncoder().encode(JSON.stringify(await linkPayload(t))), plain = `j${b64url(bytes)}`;
  if (typeof CompressionStream === "function") {
    try { const z = `z${b64url(await pipeBytes(bytes, new CompressionStream("deflate-raw")))}`; return z.length < plain.length ? z : plain; } catch { /* 압축 없이 */ }
  }
  return plain;
}
/** 판 2 의 항목 글과 덧붙임 → 판 1 꼴의 항목들([교과목번호, 강좌번호, 색, 과목명, 바꾼 수업?]과 객체). 어긋난 항목은 건너뛴다. 덧붙임이 배열이 아니면 null */
function linkItemsV2(list, extra) {
  if (extra !== undefined && !Array.isArray(extra)) return null;
  const items = [], cols = [];
  let k = 0;
  for (const tok of list ? list.split(",") : []) {
    if (tok === "~") {
      const x = extra ? extra[k++] : null;
      if (Array.isArray(x)) { const [course, no, color, own] = x; items.push([course, no, color, null, own]); cols.push(linkColorOf(color)); }
      else if (x && typeof x === "object") { items.push(x); cols.push(linkColorOf(x.color)); }
      continue;
    }
    const [course, no, color] = tok.split(":");
    if (!course || !no) continue;
    const c = color !== undefined && /^\d+$/.test(color) ? Number(color) % T.COLORS : linkColor(cols);
    items.push([course, /^\d{1,2}$/.test(no) ? no.padStart(3, "0") : no, c]);
    cols.push(c);
  }
  return items;
}
/** 링크의 주소: 웹은 지금 연 주소의 폴더(설치한 웹 앱도 같다. index.html 로 열었어도 그 폴더), 앱은 웹 앱 주소(앱 안의 주소는 기기 안이라 남이 못 연다).
 *  시간표 링크는 그 아래 미리보기 페이지 t/ 다(12/1 사용자 '링크마다 이미지랑 글귀 다 적어주면 좋을 듯': # 뒤는 메신저 서버가 못 봐서 링크 종류마다 주소를 나눈다.
 *  t/ 는 og 태그로 카드를 만들고 사람이 열면 # 뒤를 그대로 웹 앱으로 넘긴다. 백엔드 update163. 친구 초대는 account.js inviteLink 의 f/) */
function linkBase() {
  if (!IN_APP) return location.origin + location.pathname.replace(/[^/]*$/, "");
  const r = window.TTW_APP && window.TTW_APP.remote;
  return typeof r === "string" && /^https:\/\/[^/]+\/(.*\/)?$/.test(r) ? r : LINK_BASE;
}
/** 받은 글 → { link: {sem, title, items} } 또는 { problem } (LINK_PROBLEM 의 열쇠) */
async function readLinkCode(code) {
  if (typeof code !== "string" || code.length > LINK_MAX || !/^[zj][A-Za-z0-9_-]+$/.test(code)) return { problem: "broken" };
  if (code[0] === "z" && typeof DecompressionStream !== "function") return { problem: "old" };
  let data;
  try {
    let bytes = unb64url(code.slice(1));
    if (code[0] === "z") bytes = await pipeBytes(bytes, new DecompressionStream("deflate-raw"), 256 * 1024);
    data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return { problem: "broken" };
  }
  if (!Array.isArray(data) || !Number.isInteger(data[0]) || data[0] < 1) return { problem: "broken" };
  if (data[0] > LINK_VERSION) return { problem: "newer" };
  const [v, sem] = data, title = data[v === 1 ? 2 : 3];
  const items = v === 1 ? data[3] : typeof data[2] === "string" ? linkItemsV2(data[2], data[4]) : null;
  if (typeof sem !== "string" || !SEM_ID.test(sem) || !Array.isArray(items)) return { problem: "broken" };
  return { link: { sem, title: typeof title === "string" ? title : "", items } };
}
/** 그 학기의 강좌(id → 강좌). 지금 학기면 받아 둔 것, 아니면 그 학기 편람을 받는다(학기를 바꾸지 않는다). 학기 목록에 없으면(켜 둔 사이에 나왔을 수 있어 목록을 한 번 더 본 뒤에) null */
async function coursesFor(sem) {
  await semReady;
  if (state.loaded && state.semester === sem) return state.byId;
  if (!semListed(sem)) await freshBooks(60e3)?.list;
  return semListed(sem) ? new Map(parseCourses(await bookJson(sem)).map((c) => [c.id, c])) : null;
}
/** 받은 링크 → 이미지에 넣는 꼴의 자료(T.timetableFromImage 가 읽는다). 강좌 항목은 그 학기 편람으로 채우고, 편람에 없으면 과목명만 든 항목(없는 과목) */
async function linkToPayload(link) {
  const byId = link.items.some(Array.isArray) ? await coursesFor(link.sem).catch(() => null) : null;
  const items = [];
  for (const x of link.items) {
    if (!Array.isArray(x)) { if (x && typeof x === "object") items.push(x); continue; }
    const [course, no, color, name, own] = x;
    if (typeof course !== "string" || typeof no !== "string") continue;
    const c = byId && byId.get(course), s = c && c.sections.find((y) => y.no === no);
    // 받는 쪽 편람에 그 분반이 없으면 없는 과목으로: 이름은 편람의 과목명, 판 1 링크의 과목명, 교과목번호 차례(판 2 는 과목명을 싣지 않는다)
    const it = s ? T.sectionItem(c, s) : { course, no, name: (c && c.name) || (typeof name === "string" && name ? name : course), instructor: "", credit: 0, cls: "", base: [] };
    if (Array.isArray(own)) it.own = own;
    if (Number.isInteger(color)) it.color = color;
    items.push(it);
  }
  return { app: "ttwizard", v: T.IMAGE_VERSION, sem: link.sem, title: link.title, items };
}

// 공유 카드(디자인 115판. 11/3 사용자가 구글 공유 창 캡처를 보내며 "공유 탭은 이런 형태로 바꿔줘. 카카오톡, 인스타(스토리, DM), 메세지 등등 넣어주고"):
// 고르는 칸 링크 | 이미지(이 기기에 둔다, 처음은 링크) → 보내는 것(링크 칸과 링크 복사·고지, 또는 썸네일·파일 이름과 이미지로 저장) → 앱 단추 줄.
// 앱 단추: 안드로이드 앱은 앱 연결 update80 의 TTW_APP.shareTargets() 가운데 고른 것을 받는 앱(카카오톡 · 인스타그램 스토리 · 인스타그램 DM · 메시지 차례)을
// TTW_APP.shareTo 로 그 앱의 받는 화면에 바로 보낸다. 아이콘·이름은 기기가 준 그대로다(11/3 법무: 모양·색을 바꾸지 않고 로고를 그리지 않는다).
// 웹·iOS 앱은 카카오톡·인스타그램 단추가 없고(SDK·앱 등록이 있어야 한다) 메시지(폰의 링크만, sms:)와 더 보기(기기 공유 창)
// 셋째 종류 캘린더(디자인 122판, 11/13 사용자가 자리 그림을 보고 "그림대로"): 공유 시트를 연 그 시간표(대표가 아니어도)의 수업과 시간이 있는 일정을 학기 첫날~끝날 매주
// 되풀이한 .ics(백엔드 update102 ics.js, 공휴일 뺌). 칸에 학기 기간 '9월 1일~12월 15일 매주'와 파일로 저장(웹은 내려받기. 앱은 다운로드에 넣을 수 있다고 앱 연결이 알릴 때만),
// 칸 아래 고지 '휴강, 보강, 임시공휴일은 빠질 수 있어요'(법무 11/13. 출처는 자료 출처의 '학기 일정'), 단추 줄은 Tachyon(같은 사용자의 다른 앱. Tachyon 처리방침이 생기기
// 전에는 없다, 법무 11/13) · 캘린더 앱(안드로이드 앱: 폰에서 .ics 를 여는 앱 셋까지, 백엔드 update104. 아이폰 앱: 캘린더 하나, update215) · 더 보기(기기 공유 창에 파일). 학기 기간 자료가 없으면
// '이 학기 기간이 아직 없어요'만
let shareTt = null, shareUrl = null; // 공유 시트를 연 시간표, 그 링크(Promise. 열 때 만들어 둔다: 웹의 공유는 누른 바로 그때만 된다)
// 친구 초대(11/15 사용자 "친구 초대 링크 보내기도 시간표 공유랑 마찬가지로 공유 방식 맞춰줘 … 그 앱 밑에 뜨고 그런거", 백엔드 전달): 같은 공유 시트를 링크 꼴로만 연다(openInviteShare).
// 그동안 shareTt 는 null 이고 shareInvite 가 { url, title }
let shareInvite = null;
const INVITE_TITLE = "TT Wizard 친구 초대"; // 기기 공유 창·앱에 넘기는 제목(백엔드 11/15)
let shareThumb = ""; // 이미지 칸 썸네일의 blob 주소(다시 열 때 놓는다)
let shareTargets = null; // 안드로이드 앱: 바로 보낼 수 있는 앱(shareTargets() 의 지난 답. 시트를 열 때마다 다시 묻는다)
let calApps = null; // 안드로이드 앱: 캘린더 파일을 여는 앱 셋까지(calendarApps() 의 지난 답, 백엔드 update104. 시트를 열 때마다 다시 묻는다)
const SHARE_KIND = "shareKind"; // 고른 공유 방식(이 기기에 둔다)
const SHARE_KINDS = ["link", "image", "cal"];
const shareKind = () => { const v = document.querySelector('input[name="share-kind"]:checked')?.value; return SHARE_KINDS.includes(v) ? v : "link"; };
// Tachyon(디자인 122판): 시간표 링크의 #t= 뒤 글을 #ttw= 로 넘겨 연다(앱은 바깥 브라우저, 웹은 새 탭). Tachyon 이 로그인 뒤 그 학기 수업을 달력에 넣는다.
// 켜기 전에(법무 11/13, 법무_검토 7절·13절 26): Tachyon 쪽 처리방침 페이지가 먼저 있고, Tachyon 이 # 뒤를 서버·분석 도구로 보내지 않고 읽은 뒤 주소에서 지우며,
// 단추나 처음 누를 때 'Tachyon(같은 개발자의 다른 앱)으로 시간표를 보내요' 한 줄(디자인). 성적·학과·학번은 넘기지 않는다. 그때까지 단추를 두지 않는다.
// 링크 꼴(LINK_VERSION)이 바뀌면 Tachyon 세션에 알린다(요청_프론트엔드.md 의 Tachyon 줄)
const TACHYON_ON = false;
const TACHYON_URL = "https://tachyon.tachyon-project.workers.dev/";
let shareIcs = null; // 캘린더 파일 { info, text, name } 의 Promise(시트를 열 때 만들어 둔다. info 가 null 이면 그 학기 기간 자료가 없다)
let shareIcsNow = null; // 그 답(다 만들기 전에는 null)
let calP = null, calChecked = ""; // 학기 기간·수업 없는 날(data/calendar.json, 백엔드 update102)과 그 자료를 확인한 날(자료 출처의 기준일)
const calendarData = () => (calP ||= getJson("data/calendar.json").catch((e) => { calP = null; throw e; }));
const icsFile = (t) => imageFile(t).replace(/\.png$/, ".ics"); // '2026년 2학기 시간표 1.ics'(이미지 파일 이름과 같은 꼴. 디자인 122판)
const monthDay = (iso) => { const [, m, d] = String(iso).split("-").map(Number); return `${m}월 ${d}일`; };
const fullDay = (iso) => { const [y, m, d] = String(iso).split("-").map(Number); return `${y}년 ${m}월 ${d}일`; }; // 정보 화면 처리방침, 이용약관 줄의 시행일
/** 캘린더 파일에 넣을 것: 화면과 같은 이름·장소(과목은 '28동 301호', 일정은 건물과 장소 글 '301동 3층 라운지')로, 시간이 있는 수업과 일정. 메모는 넣지 않는다 */
function icsItems(t) {
  return ttEntries(t).filter((e) => e.meetings.length).map((e) => ({
    key: e.key, title: courseName(e),
    detail: e.item.custom ? "" : [`교과목번호 ${e.item.course}`, e.item.no ? `강좌번호 ${e.item.no}` : ""].filter(Boolean).join(" · "), // 편람의 말(분반 표기는 화면의 061(교수)만)
    meetings: e.meetings.map((m) => ({ day: m.day, start: m.start, end: m.end, place: e.item.custom ? customPlace(m) : m.building ? roomLabel(m) : "" })), // 강의실 미정이면 장소 없이(일정은 장소 글까지, 162판)
  }));
}
async function makeIcs(t) {
  const info = termInfo(await calendarData(), t.sem);
  if (!info) return { info: null };
  return { info, text: buildIcs(icsItems(t), info, { name: imageTitle(t) }).text, name: icsFile(t) };
}
const SHARE_SUB = { "instagram-story": "스토리", "instagram-dm": "DM" }; // 인스타그램 둘은 아이콘·이름이 같아 둘째 줄(사용자의 말)
const SHARE_NAME = { kakao: "카카오톡", "instagram-story": "Instagram", "instagram-dm": "Instagram", sms: "메시지" }; // 기기가 이름을 주지 않았을 때만
function openShare(opener) {
  const t = curTt();
  if (!t.items.length) return;
  shareTt = t;
  shareInvite = null;
  shareSheetMode();
  shareUrl = linkCode(t).then((code) => `${linkBase()}t/#t=${code}`);
  shareUrl.catch(() => null);
  const png = preparedImage(t); // 이미지도 미리 그려 둔다
  png.catch(() => null);
  $("sh-meta").textContent = `${semesterLabel(t.sem)} · ${t.title}`;
  const want = store.get(SHARE_KIND, "link"), kind = SHARE_KINDS.includes(want) ? want : "link";
  for (const r of document.querySelectorAll('input[name="share-kind"]')) r.checked = r.value === kind;
  shareIcsNow = null;
  shareIcs = makeIcs(t).catch(() => ({ info: null, failed: true }));
  shareIcs.then((r) => { if (shareTt !== t) return; shareIcsNow = r; renderShareCal(); if ($("share-sheet").open && shareKind() === "cal") renderShareApps(); });
  renderShareCal();
  $("sh-url").textContent = ""; // 링크를 만들지 못하면 비어 있다
  shareUrl.then((url) => { if (shareTt === t) $("sh-url").textContent = url.replace(/^https:\/\//, ""); }, () => null);
  $("sh-file").textContent = imageFile(t);
  $("sh-image-field").querySelector('[data-share="save"]').hidden = !canSaveImage(); // 사진에 저장하지 못하는 앱에는 없다
  setShareThumb(null);
  png.then((bytes) => { if (shareTt === t && bytes) setShareThumb(bytes); }, () => null);
  renderShareKind();
  openSheet($("share-sheet"), opener);
  refreshShareTargets();
  refreshCalApps();
}
/** 친구 초대 링크 보내기: 공유 시트를 '친구 초대'(메타 내 닉네임#번호)로, 고르는 칸·이미지·캘린더 없이 링크 칸(주소·링크 복사)과 앱 단추(스토리는 이미지만 받아 뺀다).
 *  링크 고지(시간표가 주소에 든다)는 초대에 맞지 않아 두지 않는다. 앱 단추로 바로 보내는 길은 시간표 링크와 같다(TTW_APP.shareTo text, 백엔드 11/15) */
function openInviteShare(opener, url) {
  shareTt = null;
  shareInvite = { url, title: INVITE_TITLE };
  shareUrl = Promise.resolve(url);
  shareSheetMode();
  $("sh-meta").textContent = handleText(fr.profile);
  $("sh-url").textContent = url.replace(/^https:\/\//, "");
  renderShareKind();
  openSheet($("share-sheet"), opener);
  refreshShareTargets();
}
/** 시트의 머리·고르는 칸을 시간표 공유와 친구 초대에 맞춘다 */
function shareSheetMode() {
  const invite = !!shareInvite;
  $("sh-title").textContent = invite ? "친구 초대" : "공유";
  $("share-sheet").querySelector(".share-kind").hidden = invite;
}
function setShareThumb(bytes) {
  if (shareThumb) URL.revokeObjectURL(shareThumb);
  shareThumb = bytes ? URL.createObjectURL(new Blob([bytes], { type: "image/png" })) : "";
  if (shareThumb) $("sh-thumb").src = shareThumb; else $("sh-thumb").removeAttribute("src");
}
/** 링크 | 이미지 | 캘린더: 보내는 것의 칸(늘 78 높이라 바꿔도 단추 줄이 움직이지 않는다)과 앱 단추 */
function renderShareKind() {
  const k = shareInvite ? "link" : shareKind();
  $("sh-link-field").hidden = k !== "link";
  $("sh-image-field").hidden = k !== "image";
  $("sh-cal-field").hidden = k !== "cal";
  $("sh-cal-note").hidden = k !== "cal" || !(shareIcsNow && shareIcsNow.info);
  renderShareApps();
}
/** 캘린더 칸: 학기 기간 '9월 1일~12월 15일 매주'(만드는 동안은 비어 있다), 그 학기 기간이 없으면 '이 학기 기간이 아직 없어요'만(칸 안 단추 없음) */
function renderShareCal() {
  const r = shareIcsNow, v = $("sh-cal");
  v.textContent = !r || r.failed ? "" : r.info ? `${termRangeLabel(r.info)} 매주` : "이 학기 기간이 아직 없어요"; // 디자인 123판: termRangeLabel + ' 매주'
  v.classList.toggle("is-none", !!r && !r.info && !r.failed);
  $("sh-cal-field").querySelector('[data-share="cal-save"]').hidden = !(r && r.info) || !calSaveOk();
  $("sh-cal-note").hidden = shareKind() !== "cal" || !(r && r.info);
  // 고지는 캘린더 라디오와 파일로 저장의 설명으로도 잇는다(디자인 123판). 학기 기간이 없어 고지가 없으면 라디오 설명도 뺀다(숨긴 것도 이름 붙여 읽히므로)
  const radio = document.querySelector('input[name="share-kind"][value="cal"]');
  if (r && !r.info) radio.removeAttribute("aria-describedby"); else radio.setAttribute("aria-describedby", "sh-cal-note");
}
/** 파일로 저장: 웹은 내려받기. 앱은 앱 연결이 권한 없이 다운로드에 넣을 수 있다고 알릴 때만(canSaveFile·saveFile. 백엔드에 부탁한 이름, 디자인 122판) */
function calSaveOk() {
  const app = IN_APP && window.TTW_APP;
  return app ? app.canSaveFile === true && typeof app.saveFile === "function" : true;
}
/** 더 보기(캘린더): 기기 공유 창에 파일. 앱은 앱 연결 shareFile, 웹은 파일을 받는 navigator.share 일 때만 */
function calMoreOk() {
  const app = IN_APP && window.TTW_APP;
  if (app) return typeof app.shareFile === "function";
  try { return !!navigator.share && !!navigator.canShare && navigator.canShare({ files: [new File(["x"], "a.ics", { type: ICS_MIME })] }); } catch { return false; }
}
$("sh-kind").addEventListener("change", () => { store.set(SHARE_KIND, shareKind()); renderShareKind(); });
/** 문자 앱에 링크를 넣어 여는 '메시지'(sms:): 폰 브라우저(디자인 115판. 태블릿·컴퓨터는 더 보기만)와 iOS 앱. 안드로이드 앱은 shareTargets 의 sms 가 맡는다 */
const smsOk = () => SHELL === "ios" || (!IN_APP && /iPhone|iPod|Android.+Mobile/.test(navigator.userAgent));
/** 기기 공유 창(더 보기): 앱은 앱 연결의 shareLink·shareImage, 웹은 navigator.share(이미지는 파일을 받을 때). 없으면 그 단추가 없다 */
function moreOk(link) {
  const app = IN_APP && window.TTW_APP;
  if (app) return link ? typeof app.shareLink === "function" : appShares();
  if (!navigator.share) return false;
  if (link) return true;
  try { return !!navigator.canShare && navigator.canShare({ files: [new File([new Uint8Array(1)], "a.png", { type: "image/png" })] }); } catch { return false; }
}
/** 앱 단추 줄(다섯 칸 격자에 왼쪽부터, 맨 끝은 더 보기). 안드로이드 앱은 깔린 앱 가운데 고른 것을 받는 것(스토리는 링크일 때도 둔다: 이미지를 보낸다),
 *  웹·iOS 는 메시지(링크일 때)·더 보기. 단추가 없으면 줄을 두지 않는다(링크 복사·이미지로 저장만) */
function renderShareApps() {
  const kind = shareInvite ? "link" : shareKind(), app = IN_APP && window.TTW_APP;
  if (kind !== "cal") { fillShareApps($("sh-apps"), shareAppRows(kind === "link")); return; }
  const rows = []; // Tachyon · 캘린더 앱(스토어 앱) · 더 보기. 학기 기간이 없으면 Tachyon 만
  if (TACHYON_ON) rows.push(shareBtn("tachyon", I.calOut, "Tachyon", "Tachyon으로 보내기"));
  if (shareIcsNow && shareIcsNow.info) {
    // 안드로이드 앱은 아이콘·이름이 기기가 준 그대로다(법무 11/3. 주지 않으면 빈 동그라미). 아이폰 앱은 앱을 고르지 않고 캘린더 하나를 아이콘 없이 넘긴다(백엔드 update215): 남의 앱 아이콘이 아니라서 우리 달력을 그린다
    for (const g of app && typeof app.openCalendar === "function" ? (calApps || []).slice(0, 3) : []) {
      const ic = g.icon ? h("img", { src: g.icon, alt: "", width: "36", height: "36" }) : SHELL === "ios" ? icon(I.cal, 24) : null;
      rows.push(h("button", { type: "button", class: "share-app", "data-cal": g.id }, h("span", { class: "ic" }, ic), h("span", { class: "nm" }, g.app || "캘린더")));
    }
    if (calMoreOk()) rows.push(shareBtn("more", I.more, "더 보기"));
  }
  fillShareApps($("sh-apps"), rows);
}
const shareBtn = (k, path, name, label = null) => h("button", { type: "button", class: "share-app", "data-share": k, "aria-label": label },
  h("span", { class: "ic" }, icon(path, 24)), h("span", { class: "nm" }, name));
/** 링크(link)나 이미지를 보내는 단추들: 안드로이드 앱이 알려 준 받는 앱 · 메시지(링크일 때) · 더 보기. 로드맵 이미지 시트도 쓴다 */
function shareAppRows(link) {
  const app = IN_APP && window.TTW_APP, rows = [];
  for (const g of app && typeof app.shareTo === "function" ? shareTargets || [] : []) {
    if (!(link ? g.text || (g.id === "instagram-story" && !shareInvite) : g.image)) continue; // 초대에는 이미지가 없어 스토리를 뺀다
    const name = g.app || SHARE_NAME[g.id] || g.id, sub = SHARE_SUB[g.id] || "";
    rows.push(h("button", { type: "button", class: "share-app", "data-target": g.id, "aria-label": sub ? `${name} ${sub}` : null },
      h("span", { class: "ic" }, g.icon ? h("img", { src: g.icon, alt: "", width: "36", height: "36" }) : null),
      h("span", { class: "nm" }, name), sub ? h("span", { class: "sub" }, sub) : null));
  }
  if (link && smsOk()) rows.push(shareBtn("sms", I.msg, "메시지"));
  if (moreOk(link)) rows.push(shareBtn("more", I.more, "더 보기"));
  return rows;
}
/** 단추 줄을 채운다. 다시 그려도 초점은 같은 단추에, 그 단추가 없어졌으면 시트의 닫기에 */
function fillShareApps(list, rows) {
  const had = list.contains(document.activeElement) ? document.activeElement : null;
  list.replaceChildren(...rows.map((b) => h("li", {}, b)));
  list.hidden = !rows.length;
  const same = had && (had.dataset.target ? `[data-target="${CSS.escape(had.dataset.target)}"]` : had.dataset.cal ? `[data-cal="${CSS.escape(had.dataset.cal)}"]` : `[data-share="${CSS.escape(had.dataset.share || "")}"]`);
  if (had) (list.querySelector(same) || list.closest("dialog").querySelector("[data-close]")).focus({ preventScroll: true });
}
/** 받는 앱이 달라졌다: 열려 있는 시트(공유 카드, 로드맵 이미지)의 단추 줄을 다시 그린다 */
function shareAppsChanged() {
  if ($("share-sheet").open) renderShareApps();
  if ($("rm-image").open) rmPicApps();
}
/** 그 앱이 지워졌거나 받지 않는다(MISSING): 단추를 빼고 목록을 다시 묻는다 */
function dropShareTarget(id) {
  shareTargets = (shareTargets || []).filter((g) => g.id !== id);
  shareAppsChanged();
  refreshShareTargets();
}
/** 안드로이드 앱: 바로 보낼 수 있는 앱을 다시 묻는다(켤 때 조금 뒤와 시트를 열 때. 지난 답으로 먼저 그리고 달라졌으면 다시 그린다). 기기 안에서만 본다(법무 11/3) */
function refreshShareTargets() {
  const app = IN_APP && window.TTW_APP;
  if (!app || typeof app.shareTargets !== "function") return;
  Promise.resolve().then(() => app.shareTargets()).then((got) => {
    const next = Array.isArray(got) ? got : [];
    const same = JSON.stringify(next) === JSON.stringify(shareTargets);
    shareTargets = next;
    if (!same) shareAppsChanged();
  }, () => null);
}
/** 안드로이드 앱: 캘린더 파일을 여는 앱을 다시 묻는다(시트를 열 때. 지난 답으로 먼저 그리고 달라졌으면 다시 그린다). 기기 안에서만 본다 */
function refreshCalApps() {
  const app = IN_APP && window.TTW_APP;
  if (!app || typeof app.calendarApps !== "function") return;
  Promise.resolve().then(() => app.calendarApps()).then((got) => {
    const next = Array.isArray(got) ? got.slice(0, 3) : [];
    const same = JSON.stringify(next) === JSON.stringify(calApps);
    calApps = next;
    if (!same && $("share-sheet").open && shareKind() === "cal") renderShareApps();
  }, () => null);
}
if (IN_APP) setTimeout(() => { refreshShareTargets(); refreshCalApps(); }, 3000); // 처음 여는 시트도 단추가 한 번에 그려지게
$("share-sheet").addEventListener("click", (e) => {
  const b = e.target.closest("[data-share], [data-target], [data-cal]");
  if (!b || (!shareTt && !shareInvite)) return;
  if (b.dataset.target) shareToApp(b.dataset.target);
  else if (b.dataset.cal) calOpen(b.dataset.cal);
  else if (b.dataset.share === "copy") copyShareLink();
  else if (b.dataset.share === "save") imageAct("save-image", shareTt, $("share-sheet")); // 목록 ⋯ 의 이미지로 저장과 같다
  else if (b.dataset.share === "cal-save") calSave();
  else if (b.dataset.share === "tachyon") tachyonSend();
  else if (b.dataset.share === "sms") smsShare();
  else if (b.dataset.share === "more") moreShare();
});
/** QR 코드(ISO/IEC 18004) 만들기: 바이트 모드(UTF-8 글), 판 1~40. 바깥 라이브러리 없이(11/17 사용자 '모든 공유 기능에 QR 코드 기능 넣어줘').
 *  QR.make(글, { ecl, mask, boost }) → { size, ver, ecl, mask, dark(x, y) } 또는 null(판 40 에도 안 들어간다).
 *  ecl 은 0~3(L·M·Q·H, 처음 L), boost 면 가장 작은 판 그대로 오류 정정을 올릴 수 있는 만큼 올린다(처음 켬), mask 를 주지 않으면 여덟 가운데 벌점이 가장 낮은 것 */
const QR = (() => {
  // 판마다 블록 하나의 오류 정정 글자 수와 블록 수(표준의 표 9, L·M·Q·H 차례. 0번 칸은 비움)
  const ECC = [
    [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    [0, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [0, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  ];
  const BLOCKS = [
    [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    [0, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    [0, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
  ];
  const ECL_BITS = [1, 0, 3, 2]; // 형식 정보의 오류 정정 두 비트: L 01, M 00, Q 11, H 10
  // GF(256): 원시 다항식 x⁸+x⁴+x³+x²+1(0x11D), 지수·로그 표
  const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
  for (let i = 0, x = 1; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
  const gens = new Map(); // 오류 정정 글자 수 → 생성 다항식 (x−α⁰)…(x−α^(n−1)) 의 계수(맨 앞 1 을 뺀, 높은 차수부터)
  const gen = (n) => {
    if (gens.has(n)) return gens.get(n);
    let g = [1];
    for (let i = 0; i < n; i++) {
      const next = new Array(g.length + 1).fill(0);
      for (let j = 0; j < g.length; j++) {
        next[j] ^= g[j];
        next[j + 1] ^= mul(g[j], EXP[i]);
      }
      g = next;
    }
    gens.set(n, g.slice(1));
    return gens.get(n);
  };
  /** 리드-솔로몬 나머지(데이터 글자 × x^n 을 생성 다항식으로 나눈 나머지 n 글자) */
  const remainder = (data, n) => {
    const g = gen(n), r = new Array(n).fill(0);
    for (const b of data) {
      const f = b ^ r.shift();
      r.push(0);
      if (f) for (let i = 0; i < n; i++) r[i] ^= mul(g[i], f);
    }
    return r;
  };
  /** 정렬 무늬 가운데 자리(판 2 부터: 6 과 끝에서 7, 그 사이를 같은 짝수 간격으로. 판 32 만 간격 26) */
  const alignAt = (ver) => {
    if (ver < 2) return [];
    const size = ver * 4 + 17, n = Math.floor(ver / 7) + 2;
    const step = ver === 32 ? 26 : Math.ceil((size - 13) / (n * 2 - 2)) * 2, out = [6];
    for (let p = size - 7; out.length < n; p -= step) out.splice(1, 0, p);
    return out;
  };
  const bch = (value, poly, deg) => { // value 뒤에 붙는 BCH 나머지(deg 비트)
    let r = value << deg;
    const top = Math.floor(Math.log2(poly));
    for (let b = Math.floor(Math.log2(r || 1)); b >= top; b--) if (r >> b & 1) r ^= poly << (b - top);
    return (value << deg) | r;
  };
  /** 판의 고정 무늬: 칸 값(dark)과 고정 칸 표시(fn). 형식·판 정보 자리는 고정 칸으로 비워 둔다 */
  const base = (ver) => {
    const size = ver * 4 + 17, dark = new Uint8Array(size * size), fn = new Uint8Array(size * size);
    const set = (x, y, v) => { dark[y * size + x] = v ? 1 : 0; fn[y * size + x] = 1; };
    for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); } // 타이밍
    for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) { // 찾기 무늬 7×7 과 둘레의 흰 띠
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
        if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
      }
    }
    const al = alignAt(ver), last = al.length - 1;
    al.forEach((cy, i) => al.forEach((cx, j) => { // 정렬 무늬 5×5(찾기 무늬와 겹치는 세 모서리는 뺀다)
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
    for (let i = 0; i < 9; i++) { // 형식 정보 자리(값은 마스크를 고른 뒤)
      if (!fn[8 * size + i]) set(i, 8, 0);
      if (!fn[i * size + 8]) set(8, i, 0);
    }
    for (let i = 0; i < 8; i++) { set(size - 1 - i, 8, 0); set(8, size - 1 - i, 0); }
    set(8, size - 8, 1); // 늘 검은 칸
    if (ver >= 7) { // 판 정보 18비트(두 자리)
      const bits = bch(ver, 0x1f25, 12);
      for (let i = 0; i < 18; i++) {
        const v = bits >> i & 1, a = size - 11 + i % 3, b = Math.floor(i / 3);
        set(a, b, v);
        set(b, a, v);
      }
    }
    let free = 0;
    for (const f of fn) if (!f) free++;
    return { size, dark, fn, codewords: free >> 3 };
  };
  const bases = new Map();
  const baseOf = (ver) => { if (!bases.has(ver)) bases.set(ver, base(ver)); return bases.get(ver); };
  const dataBytes = (ver, ecl) => baseOf(ver).codewords - ECC[ecl][ver] * BLOCKS[ecl][ver];
  const bitsNeeded = (len, ver) => 4 + (ver < 10 ? 8 : 16) + len * 8;
  const fits = (len, ver, ecl) => bitsNeeded(len, ver) <= dataBytes(ver, ecl) * 8 && len < (ver < 10 ? 256 : 65536);
  /** 데이터 글자: 모드 0100, 글자 수, 바이트, 끝 표시, 0xEC·0x11 채움 */
  const dataCodewords = (bytes, ver, ecl) => {
    const cap = dataBytes(ver, ecl) * 8, bits = [];
    const put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push(v >> i & 1); };
    put(4, 4);
    put(bytes.length, ver < 10 ? 8 : 16);
    for (const b of bytes) put(b, 8);
    put(0, Math.min(4, cap - bits.length));
    put(0, (8 - bits.length % 8) % 8);
    for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) put(pad, 8);
    const out = [];
    for (let i = 0; i < bits.length; i += 8) out.push(bits.slice(i, i + 8).reduce((a, b) => a << 1 | b, 0));
    return out;
  };
  /** 블록으로 나눠 오류 정정을 붙이고 엇갈려 늘어놓는다 */
  const interleave = (data, ver, ecl) => {
    const nb = BLOCKS[ecl][ver], n = ECC[ecl][ver], total = baseOf(ver).codewords;
    const shortLen = Math.floor(total / nb) - n, shorts = nb - total % nb, blocks = [];
    for (let i = 0, at = 0; i < nb; i++) {
      const len = shortLen + (i < shorts ? 0 : 1), d = data.slice(at, at + len);
      at += len;
      blocks.push({ d, e: remainder(d, n) });
    }
    const out = [];
    for (let i = 0; i <= shortLen; i++) for (const b of blocks) if (i < b.d.length) out.push(b.d[i]);
    for (let i = 0; i < n; i++) for (const b of blocks) out.push(b.e[i]);
    return out;
  };
  const MASKS = [
    (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
    (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0,
  ];
  /** 형식 정보 15비트를 두 자리에 */
  const drawFormat = (m, size, ecl, mask) => {
    const bits = bch(ECL_BITS[ecl] << 3 | mask, 0x537, 10) ^ 0x5412, bit = (i) => bits >> i & 1;
    for (let i = 0; i <= 5; i++) m[i * size + 8] = bit(i);
    m[7 * size + 8] = bit(6);
    m[8 * size + 8] = bit(7);
    m[8 * size + 7] = bit(8);
    for (let i = 9; i < 15; i++) m[8 * size + 14 - i] = bit(i);
    for (let i = 0; i < 8; i++) m[8 * size + size - 1 - i] = bit(i);
    for (let i = 8; i < 15; i++) m[(size - 15 + i) * size + 8] = bit(i);
  };
  /** 마스크 벌점(표준 8.8.2): 같은 색 줄 5칸 넘게, 2×2 같은 색, 찾기 무늬 꼴 1:1:3:1:1 과 흰 4칸, 검은 칸 비율 */
  const penalty = (m, size) => {
    let p = 0, dark = 0;
    const line = (get) => {
      let run = 1;
      for (let i = 1; i <= size; i++) {
        if (i < size && get(i) === get(i - 1)) { run++; continue; }
        if (run >= 5) p += run - 2;
        run = 1;
      }
      const s = new Array(size + 8).fill(0); // 둘레 흰 4칸을 붙인 줄
      for (let i = 0; i < size; i++) s[i + 4] = get(i);
      for (let i = 0; i + 7 <= s.length; i++) {
        if (!(s[i] && !s[i + 1] && s[i + 2] && s[i + 3] && s[i + 4] && !s[i + 5] && s[i + 6])) continue;
        if (i >= 4 && !s[i - 1] && !s[i - 2] && !s[i - 3] && !s[i - 4]) p += 40;
        if (i + 11 <= s.length && !s[i + 7] && !s[i + 8] && !s[i + 9] && !s[i + 10]) p += 40;
      }
    };
    for (let y = 0; y < size; y++) line((x) => m[y * size + x]);
    for (let x = 0; x < size; x++) line((y) => m[y * size + x]);
    for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) {
      const c = m[y * size + x];
      if (c === m[y * size + x + 1] && c === m[(y + 1) * size + x] && c === m[(y + 1) * size + x + 1]) p += 3;
    }
    for (const v of m) dark += v;
    const total = size * size;
    return p + (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
  };
  function make(text, { ecl = 0, mask = null, boost = true } = {}) {
    const bytes = new TextEncoder().encode(String(text));
    let ver = 1;
    while (ver <= 40 && !fits(bytes.length, ver, ecl)) ver++;
    if (ver > 40) return null;
    if (boost) while (ecl < 3 && fits(bytes.length, ver, ecl + 1)) ecl++;
    const b = baseOf(ver), size = b.size, words = interleave(dataCodewords(bytes, ver, ecl), ver, ecl);
    const raw = b.dark.slice();
    // 지그재그: 오른쪽 아래부터 두 칸 폭으로 위·아래를 번갈아(세로 타이밍 줄 6 은 건너뛴다)
    let k = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      const up = ((right + 1) & 2) === 0;
      for (let v = 0; v < size; v++) {
        const y = up ? size - 1 - v : v;
        for (let j = 0; j < 2; j++) {
          const i = y * size + right - j;
          if (b.fn[i]) continue;
          raw[i] = k < words.length * 8 ? words[k >> 3] >> (7 - (k & 7)) & 1 : 0;
          k++;
        }
      }
    }
    const masked = (mk) => {
      const m = raw.slice(), f = MASKS[mk];
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!b.fn[y * size + x] && f(x, y)) m[y * size + x] ^= 1;
      drawFormat(m, size, ecl, mk);
      return m;
    };
    let best = null;
    for (const mk of mask == null ? [0, 1, 2, 3, 4, 5, 6, 7] : [mask]) {
      const m = masked(mk), p = mask == null ? penalty(m, size) : 0;
      if (!best || p < best.p) best = { m, p, mk };
    }
    const m = best.m;
    return { size, ver, ecl, mask: best.mk, dark: (x, y) => m[y * size + x] === 1 };
  }
  return { make };
})();
/** 가운데 앱 심볼(icons/favicon.svg 와 같은 모양, 186×156)을 누끼로(11/17 사용자 'qr은 중간에 우리 앱 로고 넣어줘', 흰 네모 칸을 보고 '로고는 누끼로 해야지',
 *  칸 단위로 비운 테를 보고 '외곽선 라인 그냥 둥글게 따 봐. 해상도도 낮아보이긴 함', 굵기 넷을 보고 '외곽선을 더 두껍게'·2칸): QR 칸은 다 그리고, 심볼 모양을 흰 선(둥근 이음·끝, 반지름 QR_HALO 칸)으로
 *  한 번 그려 매끈한 흰 테를 두르고 그 위에 심볼. 그림 파일이 아니라 같은 모양의 벡터라 어느 해상도에서나 또렷하다. 폭은 QR 칸 수의 27%,
 *  오류 정정 Q(글자의 25% 남짓을 되살린다)부터 써서 심볼과 테가 가리는 칸(10% 아래)을 되살린다 */
const QR_LOGO = 0.27, QR_HALO = 2;
const QR_MARK = {
  w: 186, h: 156, at: [-58.5, -432.5], dot: [227.22, 488.49, 17.25],
  hat: "M65.841 505.975C76.604 499.423 87.446 493.644 98.422 487.484C112.534 474.044 128.214 450.524 146.582 437.756C153.526 432.94 162.486 431.932 170.326 433.724C183.99 437.756 194.966 451.868 199.894 468.22C193.846 461.948 181.75 459.484 175.03 465.084C172.79 472.476 181.078 495.548 194.294 505.404C195.19 507.42 193.846 509.1 191.382 508.988C162.217 506.356 108.166 506.468 67.689 511.071C64.721 511.407 63.288 507.521 65.841 505.975Z",
  tt: "M86.564 519.4H136.244A12.695 12.695 0 0 1 136.244 544.792H128.7A2.944 2.944 0 0 0 125.756 547.736V574.14A14.35 14.35 0 0 1 97.052 574.14V547.736A2.944 2.944 0 0 0 94.108 544.792H86.564A12.695 12.695 0 0 1 86.564 519.4ZM167.156 519.4H216.836A12.695 12.695 0 0 1 216.836 544.792H209.292A2.944 2.944 0 0 0 206.348 547.736V574.14A14.351 14.351 0 0 1 177.644 574.14V547.736A2.944 2.944 0 0 0 174.7 544.792H167.156A12.695 12.695 0 0 1 167.156 519.4Z",
  grad: { // 심볼의 두 그러데이션(userSpaceOnUse 좌표)
    hat: [71.51, 528.11, 183.46, 416.17, [[0, "#3C62F2"], [0.6, "#4F70FF"], [1, "#7E95FF"]]],
    tt: [95.51, 610.13, 207.89, 497.76, [[0, "#4F70FF"], [0.2, "#4F70FF"], [0.8, "#A98BFF"], [1, "#A98BFF"]]],
  },
};
let qrSeq = 0; // 그러데이션 id 를 겹치지 않게
/** 링크 → QR 그림(svg): 흰 바탕·검은 칸(테마와 상관없이. 뒤집힌 QR 을 못 읽는 카메라가 있다), 둘레 흰 4칸, 가운데 누끼 심볼과 둥근 흰 테.
 *  Q 로 판 40 에도 안 들어가면 심볼 없이 L, 그래도 안 되면 null. 칸 그림은 숫자로 만든 path 하나, 심볼은 고정된 모양(글을 마크업으로 넣지 않는다) */
function qrSvg(text, label) {
  let q = QR.make(text, { ecl: 2 });
  const logo = !!q;
  if (!q) q = QR.make(text, { ecl: 0 });
  if (!q) return null;
  const n = q.size, pad = 4, w = n + pad * 2;
  let d = "";
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n;) {
      if (!q.dark(x, y)) { x++; continue; }
      let e = x + 1;
      while (e < n && q.dark(e, y)) e++;
      d += `M${x + pad} ${y + pad}h${e - x}v1h${x - e}z`;
      x = e;
    }
  }
  const ns = "http://www.w3.org/2000/svg", el = (tag, attrs = {}, ...kids) => {
    const node = document.createElementNS(ns, tag);
    for (const [key, v] of Object.entries(attrs)) node.setAttribute(key, String(v));
    node.append(...kids);
    return node;
  };
  const out = el("svg", { viewBox: `0 0 ${w} ${w}`, width: w * 4, height: w * 4, role: "img", "aria-label": label },
    el("rect", { width: w, height: w, fill: "#fff" }), el("path", { d, fill: "#000", "shape-rendering": "crispEdges" }));
  if (logo) {
    const M = QR_MARK, s = (n * QR_LOGO) / M.w, id = `qr${++qrSeq}`;
    const at = `translate(${pad + (n - M.w * s) / 2} ${pad + (n - M.h * s) / 2}) scale(${s}) translate(${M.at[0]} ${M.at[1]})`;
    const shapes = (fills) => [el("path", { d: M.hat, fill: fills[0] }), el("path", { d: M.tt, fill: fills[1] }),
      el("circle", { cx: M.dot[0], cy: M.dot[1], r: M.dot[2], fill: fills[2] })];
    out.append(
      el("defs", {}, ...Object.entries(M.grad).map(([k, [x1, y1, x2, y2, stops]]) => el("linearGradient", { id: `${id}-${k}`, gradientUnits: "userSpaceOnUse", x1, y1, x2, y2 },
        ...stops.map(([o, c]) => el("stop", { offset: o, "stop-color": c }))))),
      el("g", { class: "qr-halo", transform: at, stroke: "#fff", "stroke-width": (QR_HALO * 2) / s, "stroke-linejoin": "round", "stroke-linecap": "round" }, ...shapes(["#fff", "#fff", "#fff"])),
      el("g", { class: "qr-mark", transform: at }, ...shapes([`url(#${id}-hat)`, `url(#${id}-tt)`, "#FDD27E"])));
  }
  out.dataset.ver = String(q.ver); // 시험이 판·오류 정정·심볼을 본다
  out.dataset.ecl = "LMQH"[q.ecl];
  out.dataset.logo = logo ? "1" : "";
  return out;
}
/** QR 그림의 화면 폭: 칸 안 가득(폰 288, 넓은 화면 360 까지)에서 칸 하나가 기기 화소로 딱 떨어지게 내린다(흐리거나 칸 폭이 들쭉날쭉하지 않게).
 *  그러면 15% 넘게 작아지는 화면(기기 화소 1 의 컴퓨터 등)은 내리지 않는다: 찍을 때는 크기가 먼저다.
 *  낮은 화면(눕힌 폰)에서는 팝업을 밀지 않아도 다 보이는 데까지 줄인다(QR_MIN 까지): 아래가 잘린 QR 코드는 찍히지 않는다(QA 12/27) */
const QR_MIN = 160;
function qrFit(pic) {
  const box = pic.parentNode, dpr = window.devicePixelRatio || 1, cells = pic.viewBox.baseVal.width, cap = twoPane.matches || matchMedia("(min-width: 37.5em)").matches ? 360 : 288;
  const put = (room) => {
    const fit = (Math.floor((room * dpr) / cells) * cells) / dpr, w = fit >= room * 0.85 ? fit : room;
    pic.style.width = `${w}px`;
    return w;
  };
  const w = put(Math.min(box.clientWidth || cap, cap)), over = $("qr-pop").scrollHeight - $("qr-pop").clientHeight;
  if (over > 0 && w > QR_MIN) put(Math.max(QR_MIN, w - over));
}
window.addEventListener("resize", () => { // 폰을 돌렸거나, 친구 추가 팝업의 키보드가 이제 내려갔다
  const pic = $("qr-pop").open && $("qr-box").querySelector("svg");
  if (pic) qrFit(pic);
});
/** QR 코드 팝업(11/17 사용자 '모든 공유 기능에 QR 코드 기능 넣어줘' → 'QR 기능은 시간표에서 빼고 친구 추가에 넣어줘'): 친구 추가 팝업의 `QR 코드`가
 *  그 위에 내 초대 링크를 QR 로 띄운다. 친구가 폰 카메라로 찍으면 초대 링크가 열린다(앱이 깔렸으면 앱). 글은 제목·메타(내 닉네임#번호)뿐('설명은 달지 마') */
function openQr(opener, url, meta, label) {
  $("qr-meta").textContent = meta;
  const pic = qrSvg(url, label);
  $("qr-box").replaceChildren(pic || h("p", { class: "qr-none" }, "링크가 길어 QR 코드를 만들지 못했어요")); // 실패 글 꼴(152판)
  openSheet($("qr-pop"), opener, { over: true });
  if (pic) qrFit(pic);
}
/** 만들어 둔 링크. 못 만들었으면 시트 안 알림 '링크를 만들지 못했어요' 하고 null */
async function shareLinkNow() {
  let url = null;
  try { url = await shareUrl; } catch { url = null; }
  if (!url) announce("링크를 만들지 못했어요", "alert");
  return url;
}
/** 링크 복사: 복사하고 시트를 닫은 뒤 스낵바(못 하면 '링크를 복사하지 못했어요') */
async function copyShareLink() {
  const url = await shareLinkNow();
  if (!url) return;
  const ok = await copyText(url), what = shareInvite ? "초대 링크를" : "링크를";
  closeSheet($("share-sheet"));
  showSnackbar(ok ? `${what} 복사했어요` : `${what} 복사하지 못했어요`);
}
/** 메시지(웹·iOS): 문자 앱에 링크를 넣어 연다(받는 사람 없이). iOS·안드로이드가 다 여는 꼴 sms:?&body= */
async function smsShare() {
  const url = await shareLinkNow();
  if (!url) return;
  closeSheet($("share-sheet"));
  location.href = `sms:?&body=${encodeURIComponent(url)}`;
}
/** 만들어 둔 캘린더 파일. 학기 기간이 없거나 못 만들었으면 null */
async function icsNow() {
  const r = await shareIcs;
  return r && r.info ? r : null;
}
function downloadText(text, name, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h("a", { href: url, download: name, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
/** 파일로 저장(캘린더): 웹은 내려받고 시트는 그대로(이미지로 저장과 같다). 앱은 다운로드에 넣고 시트를 닫은 뒤 스낵바(못 하면 [다시 시도]) */
async function calSave() {
  const f = await icsNow();
  if (!f) return;
  const app = IN_APP && window.TTW_APP;
  if (!app) { downloadText(f.text, f.name, ICS_MIME); return; }
  const sheet = $("share-sheet");
  try {
    await app.saveFile({ text: f.text, name: f.name, mime: ICS_MIME });
    closeSheet(sheet);
    showSnackbar("다운로드에 저장했어요");
  } catch {
    closeSheet(sheet);
    showSnackbar("파일을 저장하지 못했어요", "다시 시도", () => {
      Promise.resolve().then(() => app.saveFile({ text: f.text, name: f.name, mime: ICS_MIME }))
        .then(() => showSnackbar("다운로드에 저장했어요"), () => showSnackbar("파일을 저장하지 못했어요"));
    });
  }
}
/** 더 보기(캘린더): 기기 공유 창에 캘린더 파일. 앱 연결에 shareFile 이 없는 앱(UNSUPPORTED)은 웹처럼 내려받는다. 공유 창을 그냥 닫으면 시트는 그대로 */
async function calMore() {
  const f = await icsNow(), sheet = $("share-sheet"), title = imageTitle(shareTt);
  if (!f) return;
  const app = IN_APP && window.TTW_APP;
  if (app) {
    try { await app.shareFile({ text: f.text, name: f.name, mime: ICS_MIME, title }); closeSheet(sheet); return; } catch (e) { if (!e || e.code !== "UNSUPPORTED") return; }
    downloadText(f.text, f.name, ICS_MIME);
    return;
  }
  try { await navigator.share({ files: [new File([f.text], f.name, { type: ICS_MIME })], title }); closeSheet(sheet); } catch { /* 닫았다 */ }
}
/** 캘린더 앱 단추(스토어 앱): 그 앱으로(아이폰은 앱 안 사파리로) 캘린더 파일을 열고 시트를 닫는다. 그 앱이 없어졌으면(MISSING) 단추를 빼고, 못 열면 기기 공유 창(더 보기와 같다) */
async function calOpen(id) {
  const f = await icsNow(), app = window.TTW_APP;
  if (!f) return;
  try { await app.openCalendar({ target: id, text: f.text, name: f.name }); closeSheet($("share-sheet")); return; } catch (e) {
    if (e && e.code === "MISSING") { calApps = (calApps || []).filter((g) => g.id !== id); renderShareApps(); refreshCalApps(); }
  }
  calMore();
}
/** Tachyon 으로 보내기: 링크의 #t= 뒤 글 그대로 #ttw= 에 넣어 연다(# 뒤는 서버로 가지 않는다). 앱은 바깥 브라우저, 웹은 새 탭. 시트를 닫는다.
 *  처음 한 번은 공유 시트 위에서 '같은 개발자의 다른 앱으로 보낼까요?'를 묻는다(디자인 123판). 보내기면 이 기기에 물었다는 것을 두고 그다음부터는 바로 연다 */
const TACHYON_ASKED = "tachyonAsked";
async function tachyonSend(asked = store.get(TACHYON_ASKED, false)) {
  if (!asked) { openSheet($("tachyon-ask"), document.querySelector('#sh-apps [data-share="tachyon"]'), { over: true }); return; }
  const url = await shareLinkNow();
  if (!url) return;
  const code = url.slice(url.indexOf("#t=") + 3);
  openSystem(`${TACHYON_URL}#ttw=${code}`);
  closeSheet($("share-sheet"));
}
$("ty-send").addEventListener("click", () => {
  store.set(TACHYON_ASKED, true);
  const ask = $("tachyon-ask");
  ask.returnTo = $("share-sheet").returnTo; // 공유 시트도 닫으니 초점은 둘 중 나중에 닫히는 쪽이 공유 시트를 연 곳으로 돌려준다
  tachyonSend(true).finally(() => closeSheet(ask));
});
/** 바깥 브라우저로 연다: 웹은 새 탭, 앱은 기기의 기본 브라우저(native.js 가 data-browser="system" 링크를 기기에 넘긴다. 강의평·수강편람과 같다).
 *  모달 시트 밖은 inert 라 링크는 열린 시트 안에 잠깐 둔다 */
function openSystem(url) {
  const a = h("a", { href: url, target: "_blank", rel: "noopener", "data-browser": "system", hidden: true });
  (topSheet() || document.body).append(a);
  a.click();
  a.remove();
}
/** 더 보기: 기기 공유 창에 제목과 링크, 또는 이미지 파일. 공유 창을 그냥 닫으면 시트는 그대로 */
async function moreShare() {
  const sheet = $("share-sheet"), t = shareTt;
  if (!shareInvite && shareKind() === "image") { imageAct("share-image", t, sheet); return; }
  if (!shareInvite && shareKind() === "cal") { calMore(); return; }
  const url = await shareLinkNow();
  if (url && await deviceShareLink(url, shareInvite ? shareInvite.title : imageTitle(t))) closeSheet(sheet);
}
/** 링크를 기기 공유 창으로: 앱은 앱 연결(shareLink), 웹은 navigator.share. 보냈으면 true, 닫았거나 못 하면 false */
async function deviceShareLink(url, title) {
  const app = IN_APP && window.TTW_APP;
  if (app && typeof app.shareLink === "function") {
    try { await app.shareLink({ url, title }); return true; } catch (e) { if (!e || e.code !== "UNSUPPORTED") return false; }
  }
  if (!navigator.share) return false;
  try { await navigator.share({ title, url }); return true; } catch { return false; }
}
/** 앱 단추(안드로이드 앱): 그 앱의 받는 화면에 칸의 링크(주소 그대로)나 이미지를 바로 보내고 시트를 닫는다. 스토리는 이미지만 받아 링크를 골랐어도 이미지를 보내고,
 *  보내기 전에 링크를 복사해 둔다(링크 스티커에 붙일 수 있게. 앱으로 돌아오면 스낵바). 그 앱이 없어졌거나 받지 않으면(MISSING) 단추를 빼고,
 *  바로 못 보내면(UNSUPPORTED·FAILED) 같은 것을 기기 공유 창으로 */
async function shareToApp(id) {
  const sheet = $("share-sheet"), t = shareTt, app = window.TTW_APP, link = !!shareInvite || shareKind() === "link", story = id === "instagram-story" && !shareInvite;
  const asImage = !link || story;
  const url = link ? await shareLinkNow() : null;
  if (link && !url) return;
  let bytes = null;
  if (asImage) {
    try { bytes = await preparedImage(t); } catch { bytes = null; }
    if (!bytes) { announce("이미지를 만들지 못했어요", "alert"); return; }
  }
  const copied = story && link ? await copyText(url) : null;
  const note = copied === null ? null : copied ? "링크를 복사했어요" : "링크를 복사하지 못했어요";
  try {
    await app.shareTo(asImage ? { target: id, bytes, name: imageFile(t) } : { target: id, text: url });
    closeSheet(sheet);
    if (note) snackOnReturn(note);
    return;
  } catch (e) {
    if (e && e.code === "MISSING") dropShareTarget(id);
  }
  if (asImage) { await imageAct("share-image", t, sheet); if (note && !sheet.open) snackOnReturn(note); return; }
  if (await deviceShareLink(url, shareInvite ? shareInvite.title : imageTitle(t))) closeSheet(sheet);
}
/** 다른 앱에 갔다가 돌아오면 띄울 스낵바(스토리: 링크를 복사해 두었다). 1.5초가 지나도 이 앱이 보이고 있으면(다른 앱으로 가지 않았다) 그때 띄운다 */
function snackOnReturn(text) {
  let timer = 0;
  const done = () => { clearTimeout(timer); document.removeEventListener("visibilitychange", back); };
  const back = () => { if (document.visibilityState !== "visible") return; done(); setTimeout(() => showSnackbar(text), 300); };
  document.addEventListener("visibilitychange", back);
  timer = setTimeout(() => { if (document.visibilityState === "visible") { done(); showSnackbar(text); } }, 1500);
}
/** 글을 클립보드에: Clipboard API, 안 되면(앱 웹뷰 등) 잠깐 둔 입력칸을 골라 복사. 모달 시트 밖은 inert 라 그 칸은 열린 시트 안에 둔다 */
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* 아래 */ }
  const ta = h("textarea", { readonly: "", "aria-hidden": "true", style: { position: "fixed", top: "0", left: "-9999px", opacity: "0" } });
  ta.value = text;
  (topSheet() || document.body).append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  ta.remove();
  return ok;
}

// ---- 앱 안 브라우저(HOST. 인스타그램이나 카카오톡이 링크를 여는 제 웹뷰): 거기서는 Google 로그인이 막히고, 시작했다가 밖으로 옮기면 영어 오류로 끝난다(12/27 사용자 제보. 인스타그램으로 받은 친구 초대 링크).
// 그래서 'Google 계정으로 계속'을 누르면 로그인 창 대신 받은 링크를 그 앱 밖에서 연다(outGo): TT Wizard 앱이 있으면 앱이, 없으면 기본 브라우저가 받는다. 안내부터 띄우지 않는다(사용자 12/27 '자꾸
// 사용자들에게 뭘 시키지 말고 최대한 편하게'). 누른 뒤 1.5초가 지나도 이 화면이 보이거나 여는 길을 모르는 앱(네이버, 이름을 모르는 앱)일 때만 안내 카드(디자인 271판, 글은 라이팅 12/27)
const HOST_NAME = { instagram: "Instagram", threads: "Threads", facebook: "Facebook", messenger: "Messenger", kakaotalk: "카카오톡", naver: "네이버", line: "LINE" }; // 한국어로 둔 폰에 보이는 이름
const HOST_IOS = /\b(?:iPhone|iPad|iPod)\b/.test(navigator.userAgent);
/** 주소를 그 앱 밖에서 연다. 길을 모르는 앱이면 null. 모두 공식 문서에 없는 관례이고, t/ 와 f/ 머리의 스크립트와 같게 둔다. 아이폰의 페이스북은 누른 자리에서 새 창으로 부를 때만 받는다 */
const hostGo = !HOST || HOST === "naver" || HOST === "other" ? null : (a) => {
  const to = HOST === "kakaotalk" ? `kakaotalk://web/openExternal?url=${encodeURIComponent(a)}`
    : !HOST_IOS ? `intent://${a.replace(/^https?:\/\//, "")}#Intent;scheme=${a.split(":")[0]};end`
    : HOST === "instagram" ? `instagram://extbrowser/?url=${encodeURIComponent(a)}`
    : HOST === "threads" ? `barcelona://extbrowser/?url=${encodeURIComponent(a)}` : `x-safari-${a}`;
  if (HOST_IOS && HOST === "facebook") window.open(to); else location.href = to;
};
if (HOST) {
  const way = $("oa-way"), copy = $("oa-copy"), open = $("oa-open");
  $("oa-text").textContent = `${HOST_NAME[HOST] || "링크를 연 앱"} 안에서는 로그인할\u00a0수\u00a0없어요`;
  if (!hostGo) { // 눌러도 안 되는 [브라우저에서 열기] 자리에 [링크 복사]
    copy.className = open.className;
    copy.setAttribute("aria-describedby", way.id);
    open.replaceWith(copy);
    way.textContent = "다른 브라우저 주소창에 붙여\u00a0넣으면 로그인할\u00a0수\u00a0있어요";
  } else if (!HOST_IOS || HOST !== "instagram") way.textContent = "열리지 않으면 링크를 복사해 브라우저 주소창에 붙여\u00a0넣으세요"; // 메뉴를 사진으로 본 것은 아이폰의 인스타그램뿐이다(index.html 의 글)
}
/** 밖에서 열 주소: 받은 링크로 열었으면 그 링크, 아니면 로그인 카드가 있는 친구 탭 */
const outUrl = () => location.origin + location.pathname + (hostLink || "#tab=friends");
const outAsk = (opener) => openSheet($("out-ask"), opener);
let outTimer = 0;
/** 누른 그 자리에서 부른다: 사람이 누르지 않은 스크립트의 이동은 버리는 앱이 있다 */
function outGo(opener) {
  if (!hostGo) { outAsk(opener); return; }
  hostGo(outUrl());
  if (outTimer) return; // 그새 또 눌렀다
  const at = Date.now();
  let left = false;
  const seen = () => { left ||= document.visibilityState === "hidden"; };
  document.addEventListener("visibilitychange", seen);
  outTimer = setTimeout(() => {
    outTimer = 0;
    document.removeEventListener("visibilitychange", seen);
    // 밖에 나갔다 왔거나(나가 있는 동안 멈춘 타이머는 돌아온 뒤에 온다) 그새 다른 화면으로 갔으면 띄우지 않는다
    const b = [opener, ...document.querySelectorAll("[data-signin]")].find((x) => x.getClientRects().length); // 그새 카드를 다시 그렸으면 새 버튼
    if (b && !left && Date.now() - at < 5000 && !document.querySelector("dialog[open]")) outAsk(b);
  }, 1500);
}
// 카드의 단추를 눌러도 카드는 닫지 않는다: 그래도 안 열렸을 때 볼 방법이 카드에 있다
if (hostGo) $("oa-open").addEventListener("click", () => hostGo(outUrl())); // 길을 모르는 앱에서는 위에서 이 버튼을 뺐다
$("oa-copy").addEventListener("click", async (e) => {
  const b = e.currentTarget, text = await copyText(outUrl()) ? "링크를 복사했어요" : "링크를 복사하지 못했어요";
  if (!$("out-ask").contains(document.activeElement)) focusTo(b); // 입력칸으로 복사하면 초점을 잃는다
  showSnackbar(text);
  announce(text);
});

// ---- 받는 쪽: 웹은 주소의 '#t=', 앱은 앱 연결이 알려 주는 주소(TTW_APP.launchUrl: 켤 때 연 주소의 Promise, 켜 둔 동안 열면 'ttw:open-url' 이벤트의 detail.url)
let shared = null; // 공유받은 시간표 시트에 보이는 것 { payload, t }
/** 받은 주소(또는 '#t=' 뒤 글)를 연다: 웹·앱 모두 공유받은 시간표 시트이고 '내 시간표에 넣기'를 누를 때만 넣는다(11/4 사용자, 백엔드 전달: 앱도 미리 보기.
 *  카톡 링크가 앱으로 바로 열리게 되자 구경만 하려고 눌러도 시간표가 쌓였다). 시트가 떠 있을 때 다른 링크가 오면 그 시간표로 바꾼다(openShared) */
let lastLink = null; // 앱: 시트를 띄운 링크와 그때(같은 주소가 켤 때 주소와 이벤트로 두 번 와도 한 번만 띄운다)
let linkSeen = false; // 시간표 링크를 받는 중이다(앱: 켤 때 연 주소. 이벤트 테마 묻는 팝업을 띄우지 않는다)
let linkBusy = 0; // 받은 링크를 시트로 띄우거나 위젯이 여는 화면으로 가기까지 세는 수. 그동안 켤 때 알림은 기다렸다가 그 시트를 닫은 뒤에 뜬다(noticeFree)
const LAUNCH_DONE = "ttw.launchLink"; // 앱: 켤 때 연 주소를 받았다(sessionStorage. 웹뷰를 새로 열어도 launchUrl 이 같으면 시트를 다시 띄우지 않는다)
function receiveLink(code) {
  linkSeen = true;
  linkBusy += 1;
  return showLink(code).finally(() => { linkBusy -= 1; });
}
async function showLink(code) {
  const r = await readLinkCode(code);
  await semReady; // 학기 목록과 보는 학기(mine.sem)가 정해진 뒤에
  if (IN_APP) {
    if (reopening) return; // 기기 저장소를 되살려 새로 여는 중: 새로 연 뒤에 다시 받는다
    // 같은 주소가 켤 때 주소(launchUrl)와 이벤트(ttw:open-url)로 두 번 온다(안드로이드: Capacitor 가 켤 때의 intent 를 한 번 더 넘긴다. 10/30 백엔드).
    // 거르기는 기다린 뒤(위 await) 확인과 적기를 한 번에 하므로 둘이 같이 와도 하나만 띄우고(깨진 링크의 스낵바도 하나), 10초는 먼저 띄운 때부터 잰다
    if (lastLink && lastLink.code === code && Date.now() - lastLink.at < 10000) return;
    lastLink = { code, at: Date.now() };
    // 어느 길로 왔든 받은 주소를 적어 둔다: 켤 때 주소가 이벤트보다 늦게 풀리거나 웹뷰를 새로 열어도 같은 시트를 다시 띄우지 않는다(닫았으면 그대로)
    try { sessionStorage.setItem(LAUNCH_DONE, code); } catch { /* 못 적으면 다음에 새로 열 때 한 번 더 띄울 수 있다 */ }
  }
  if (firstScreen(screen)) showView(ROOT[tab], "init"); // 처음 화면 중에 링크로 켰다: 공유받은 시간표가 먼저, 그 화면은 다음에 켤 때(디자인 121판)
  if (r.problem) { showSnackbar(LINK_PROBLEM[r.problem]); return; }
  openShared(await linkToPayload(r.link));
}
/** 바로가기 주소 → { tab, sem, route, tt, item } 또는 null(10/30 백엔드: 홈 화면 위젯을 누르면 앱이 '…/tt-wizard/#tab=mine&sem=<학기>&route=<요일>' 로 열린다. 웹에서 같은 주소를
 *  열어도 같다: 나중의 홈 화면 바로가기). tab 은 탭 이름(TABS, 학과와 학번을 켰으면 grad, 로그인을 열었으면 friends 도)일 때만, sem 은 학기 꼴('2026-2')일 때만, route 는 요일(월 0 … 일 6)일 때만. 시간표 링크(#t=)는 linkCodeOf.
 *  item·tt(11/2 백엔드 update77): 위젯에서 수업을 누르면 '…&sem=<학기>&tt=<시간표 id>&item=<항목 열쇠>'(T.itemKey). 영문·숫자·'.'·'_'·'-' 64자까지일 때만 */
function navOf(url) {
  const hash = String(url || "").split("#")[1];
  if (!hash || !/(^|&)(tab|sem|route|item)=/.test(hash)) return null;
  const q = new URLSearchParams(hash), t = q.get("tab"), sem = q.get("sem") || "", day = q.get("route") || "";
  const key = (x) => (/^[A-Za-z0-9._-]{1,64}$/.test(x || "") ? x : null);
  const nav = { tab: TABS.includes(t) || (t === "grad" && deptOn()) || (t === "friends" && accountWanted()) ? t : null, sem: /^\d{4}-[12SW]$/.test(sem) ? sem : null, route: /^[0-6]$/.test(day) ? Number(day) : null,
    tt: key(q.get("tt")), item: key(q.get("item")) };
  return nav.tab || nav.sem || nav.route !== null || nav.item ? nav : null;
}
/** 바로가기를 연다: 학기 목록을 받은 뒤 그 학기(편람이 있는 학기면. 앱 전체의 학기)로 바꾸고, 요일(route)이 있으면 그 요일 동선 지도(아래 routeDay),
 *  못 열면 그 탭으로(이미 그 탭이면 그 탭의 첫 화면) */
let lastNav = null; // 앱: 켤 때 같은 위젯 주소가 launchUrl 과 'ttw:open-url' 로 거의 같이 두 번 온다. 동선 지도는 한 번만 연다
let navSem = null; // 위젯, 폰 알림, 바로가기 주소가 연 학기(semArrived)
/** 가는 동안 켤 때 알림은 기다린다: 지도와 항목 시트를 열면서 열린 팝업을 닫아서, 먼저 뜬 알림이 읽기 전에 닫히고 본 것이 된다 */
function goNav(nav) {
  linkBusy += 1;
  return openNav(nav).finally(() => { linkBusy -= 1; });
}
async function openNav(nav) {
  if (nav.sem && !state.semesters.length) { // 그 주소로 켰다(앱): 학기 목록을 받기 전의 첫 화면부터 그 학기로(다른 학기의 시간표가 잠깐 보였다 바뀌지 않게. QA 12/26). 웹은 처음부터 그렇게 그린다(semFirst)
    navSem = nav.sem;
    if (mine.sem !== nav.sem) { readMine(nav.sem); renderMine(); }
  }
  await semReady;
  await freshFor(nav);
  if (firstScreen(screen)) showView(ROOT[tab], "init"); // 위젯·바로가기로 켰다: 그 화면이 먼저(처음 화면은 다음에 켤 때)
  if (bookTell && nav.sem === bookTell.id) bookTold(); // 폰의 새 편람 알림을 눌러 그 학기로 들어왔다
  if (nav.sem) navSem = nav.sem;
  if (nav.sem && nav.sem !== state.semester && state.semesters.some(([x]) => x === nav.sem)) switchSemester(nav.sem);
  if (nav.item) { // 위젯에서 수업을 눌렀다: 그 수업의 항목 시트(아래 itemNav). 못 열면 그 탭으로
    const sig = `item|${nav.sem}|${nav.tt}|${nav.item}`;
    if (lastNav && lastNav.sig === sig && Date.now() - lastNav.at < 3000) return;
    lastNav = { sig, at: Date.now() };
    if (await itemNav(nav)) return;
  } else if (nav.route !== null && nav.route !== undefined) {
    const sig = `${nav.sem}|${nav.route}`;
    if (lastNav && lastNav.sig === sig && Date.now() - lastNav.at < 3000) return;
    lastNav = { sig, at: Date.now() };
    if (await routeDay(nav.route, nav.sem)) return;
  }
  if (nav.tab) switchTab(nav.tab);
}
/** 홈 화면 위젯에서 수업을 누르면 그 수업의 항목 시트(11/2 사용자: "위젯은 강의를 눌렀을 때 그 강의 정보가 뜨도록, 시간표에 저장해놓은 강의 정보가 뜨도록",
 *  백엔드 update77): 내 시간표에 그 시간표(tt. 없거나 못 찾으면 그 학기 대표 시간표: 위젯이 그리는 시간표)를 띄우고 그 항목 시트를 연다(과목은 넣은 분반과
 *  바꾼 시간·장소, 직접 넣은 일정은 일정 시트. openItem). 그 학기 편람을 받는 중이면 1초까지 기다려 한 번에 그리고(앱에 넣은 편람은 보통 그 안에 든다), 늦으면
 *  적어 둔 값으로 먼저 띄운 뒤 편람이 들어올 때 refreshItemSheet 가 다른 분반·학과를 채운다(11/3 백엔드: 위젯을 누르고 몇 초 기다리는 것보다 낫다. 그전에는 5초).
 *  그 학기로 옮기지 못했거나(편람이 없는 학기) 시간표에 그 항목이 없으면(위젯 자료가 옛것) false: 부르는 쪽이 내 시간표를 연다 */
async function itemNav(nav) {
  const sem = mine.sem, until = Date.now() + 1000;
  if (nav.sem && sem !== nav.sem) return false;
  while (state.loading && state.semester === sem && Date.now() < until) await new Promise((r) => setTimeout(r, 100));
  await viewDone; // 웹: 주소의 # 를 바꾸면 popstate 가 먼저 화면 전환을 시작해 둔다
  const list = shownTts(), t = list.find((x) => x.id === nav.tt) || list.find((x) => x.primary);
  if (mine.sem !== sem || !t || !t.items.some((x) => T.itemKey(x) === nav.item)) return false;
  for (const d of document.querySelectorAll("dialog[open]")) d.close(); // 열어 둔 시트·팝업 위로 띄우지 않는다
  goMine(() => {
    if (curTt().id !== t.id) { selectTt(t.id); renderMine(); }
    openItem(nav.item, null);
  });
  return true;
}
/** 홈 화면 위젯을 누르면 그 요일 동선 지도(10/30 사용자: "위젯 눌렀을 때 딱 지도 화면이 떴으면 좋겠다니깐?", 백엔드 update72): 그 학기 편람을 받은 뒤
 *  대표 시간표를 '동선 확인하기'처럼 동선 탐색으로 보내고(어느 탭에 있었든 내 시간표를 거친다: 동선 확인하기는 내 시간표에서 탐색 탭으로 간다),
 *  결과가 뜨면 그 요일을 골라 전체 화면 지도를 연다. 가는 동안 화면은 밀지 않고 바로 바꾼다(snapUntil: 지도만 '딱' 보이게).
 *  대표 시간표가 없거나, 그 학기(want)로 옮기지 못했거나, 편람에 그 시간표의 분반이 없으면(동선 확인하기가 꺼지는 경우) false: 부르는 쪽이 내 시간표를 연다.
 *  편람을 기다리는 것은 20초까지 */
async function routeDay(day, want = null) {
  const sem = mine.sem, until = Date.now() + 20000;
  if (want && sem !== want) return false;
  while ((!state.loaded || busy || state.semester !== sem) && Date.now() < until) {
    if (!state.loading && !state.loaded && state.semester === sem) return false; // 편람을 못 받았다(배너가 다시 시도를 알린다)
    await new Promise((r) => setTimeout(r, 100));
  }
  await viewDone; // 웹: 주소의 # 를 바꾸면 popstate 가 먼저 와 화면 전환을 시작해 둔다(늦게 도는 그 apply 가 아래에서 바로 바꾼 화면을 덮지 않게)
  const t = shownTts().find((x) => x.primary);
  if (!t || mine.sem !== sem || !canRoute(t) || busy) return false;
  for (const d of document.querySelectorAll("dialog[open]")) d.close(); // 열어 둔 시트·팝업 위로 지도를 띄우지 않는다
  snapUntil = Date.now() + 15000;
  jumpVeil(true);
  goMine(() => routeTt(t, { day }));
  return true;
}
/** 주소 → '#t=' 뒤 글(없으면 null). 메신저가 링크 끝에 붙여 넘긴 문장부호(')' '.' 등)는 글자 모양 밖이라 떼어 낸다 */
const linkCodeOf = (url) => { const m = /#(?:.*&)?t=([A-Za-z0-9_-]+)/.exec(String(url || "")); return m ? m[1] : null; };
/** 공유받은 시간표 시트(웹·앱): 학기·이름·학점, 격자(누르지 않는다), '내 시간표에 넣기'(디자인 118판, 11/4 사용자: 앱도 미리 보기).
 *  보던 화면 위에 띄우고 닫으면 그 화면 그대로다(탭·화면을 옮기지 않는다). 다른 시트·팝업이 열려 있으면 닫지 않고 그 위에 띄운다(닫으면 그리로 돌아간다: 쓰던 글을
 *  잃지 않게). 켤 때 알림(LAUNCH_ASKS)이 떠 있으면 그것을 닫은 뒤에 띄운다(12/14 제보: 이 시트가 처리방침 알림의 [닫기]를 덮었다). 맨 위 시트(topSheet·안드로이드
 *  뒤로 가기)는 index.html 차례로 보니 이 시트를 맨 뒤로 옮겨 띄운다. 떠 있을 때 새 링크가 오면 내용만 바꾸고(50개 오류 줄은 지운다) 초점은 다시 제목 */
function openShared(payload) {
  const t = T.timetableFromImage(payload, []); // 보이기만 한다(이름 겹침은 넣을 때 그 학기 목록으로 본다)
  if (!t) { showSnackbar(LINK_PROBLEM.broken); return; }
  const d = $("shared-sheet"), first = d.closing ? d : document.querySelector(LAUNCH_ASKS);
  if (first) { first.addEventListener("close", () => openShared(payload), { once: true }); return; } // 닫히는 중인 이 시트, 켤 때 알림: 닫힌 뒤에 다시 띄운다
  shared = { payload, t };
  const entries = ttEntries(t);
  const sum = ttSum(t);
  $("sd-meta").textContent = [semesterLabel(t.sem), t.title, sum ? `${sum}학점` : ""].filter(Boolean).join(" · ");
  $("sd-error").hidden = true;
  $("sd-add").removeAttribute("aria-describedby");
  if (d.open) { d.scrollTop = 0; $("sd-title").focus({ preventScroll: true }); }
  else {
    const below = !!document.querySelector("dialog[open]");
    document.body.append(d);
    openSheet(d, null, { over: below });
  }
  const box = $("sd-wk"), legend = $("sd-legend"), tall = MINE_HOUR_MIN * remPx();
  const draw = (hourPx) => renderWeek(t, entries, clashKeys(entries), { box, hourPx, still: true });
  legend.hidden = ttColor !== "cls" || !entries.length;
  draw(tall); // 시트가 열린 뒤 그린다(칸 폭을 잰다)
  // 시간이 없는 강의의 줄이 있으면 폰의 내 시간표처럼 그 줄까지(색 풀이가 있으면 색 풀이까지) 버튼 띠 위에 보이게 한 시간을 낮춘다(234판)
  const top = d.querySelector(".sheet-cta").getBoundingClientRect().top, gap = parseFloat(getComputedStyle(box.parentElement).paddingBottom);
  const low = box.querySelector(".wk-untimed") ? wkHourTo(box, legend.hidden ? box : legend, top, gap, wkLateLeast(box, entries.some((e) => e.meetings.length))) : 0;
  if (low && low < tall) draw(low);
}
$("sd-add").addEventListener("click", () => {
  if (!shared) return;
  const got = addReceived(shared.payload);
  if (!got) { // 그 학기가 꽉 찼다: 버튼 위 오류 줄(시트 안 알림 영역으로도 읽는다)
    $("sd-error").textContent = FULL_TEXT;
    $("sd-error").hidden = false;
    $("sd-add").setAttribute("aria-describedby", "sd-error");
    announce(FULL_TEXT, "alert");
    return;
  }
  shared = null;
  // 아래에 열려 있던 시트·팝업도 닫고 '넣으면'대로(디자인 118판). 초점은 맨 아래 시트를 연 자리로
  const d = $("shared-sheet"), below = [...document.querySelectorAll("dialog[open]")].filter((x) => x !== d);
  if (below.length) d.returnTo = below[0].returnTo || null;
  for (const x of below) x.close();
  closeSheet(d);
  showReceived(got);
});
// 칸 색(10/23 사용자: 정보 화면이 아니라 시간표 탭 안에): 고르면 바로 바뀐다
for (const r of document.querySelectorAll('input[name="tt-color"]')) {
  r.addEventListener("change", () => {
    if (!r.checked) return;
    ttColor = r.value === "cls" ? "cls" : "item";
    store.set(T.STORE_KEYS.color, ttColor);
    renderMine();
  });
}

/** 학기의 마지막 시간표를 지웠을 때 옮겨 갈 학기: 시간표가 남은 가장 최근 학기(목록 맨 위), 없으면 지금 학기. 지금 학기의 마지막 하나였고 다른 학기에도 없으면 '' */
function semAfterEmpty(sem) {
  const ids = state.semesters.map(([id]) => id).filter((id) => id !== sem && /^\d{4}-[12SW]$/.test(id));
  return ids.find((id) => T.hasTimetables(store.get(semKey(T.STORE_KEYS.list, id), [])))
    || (state.current && ids.includes(state.current) ? state.current : "");
}
/** 지우기: 확인 없이 지우고 학기의 다른 시간표(대표, 없으면 맨 위)로 바꾼 뒤 스낵바 '시간표를 삭제했어요' [되돌리기]. 마지막 하나를 지우면 빈 시간표 1 모습이 된다.
 *  leave(시간표 메뉴의 지우기): 학기의 마지막 하나를 지우면 그 학기가 목록에 남지 않게 시간표가 남은 가장 최근 학기(없으면 지금 학기)로 옮긴다(11/18 사용자
 *  '해당 학기에 하나 남아있던 시간표를 지우면 저렇게 남겨두지 말고 바로 학기까지 다 지워줘'). 옮길 학기가 없으면(지금 학기의 마지막 하나) 빈 시간표 1 그대로.
 *  되돌리면 그 학기로 돌아온다. 후보 카드의 저장됨을 다시 누른 것은 그 학기의 결과 화면이라 옮기지 않는다 */
function deleteTt(t, { leave = false } = {}) {
  mineFresh();
  const at = mine.list.findIndex((x) => x.id === t.id), sem = mine.sem, was = mine.id;
  mine.list = T.deleteTimetable(mine.list, t.id);
  if (curTt().id !== mine.id || was === t.id) mine.id = curTt().id;
  saveMine();
  if (tab !== "mine") stacks.mine.length = 1;
  const to = leave && !shownTts().length ? semAfterEmpty(sem) : "", opened = !!to && !tlSems.has(to);
  const kept = store.get("semester", null), lost = !!to && !!kept && kept.id === sem; // 골라 둔 학기의 마지막 시간표를 지웠다: 기록을 남기면 다음에 켤 때 비어 있는 그 학기로 열린다
  if (lost) store.del("semester");
  if (to) { // 옮긴 학기 묶음을 펴 둔다(초점이 갈 자리). 다시 그리기는 loadSemester 가 한다
    tlSems.delete(sem);
    tlSems.add(to);
    switchSemester(to);
  } else mineChanged();
  syncSaves();
  announce(to ? `시간표를 삭제했어요. ${semesterLabel(to)}로 이동했어요` : "시간표를 삭제했어요");
  showSnackbar("시간표를 삭제했어요", "되돌리기", () => {
    if (to) {
      if (mine.sem !== to) return; // 그사이 다른 학기로 갔다
      const key = semKey(T.STORE_KEYS.list, sem), list = T.parseList(store.get(key, []), sem);
      if (list.some((x) => x.id === t.id)) return;
      list.splice(Math.min(at, list.length), 0, t);
      store.set(key, T.serialize(t.primary ? T.setPrimary(list, t.id) : list));
      store.set(semKey(T.STORE_KEYS.current, sem), t.id);
      syncSoon();
      if (opened) tlSems.delete(to);
      tlSems.add(sem);
      if (lost) store.set("semester", kept);
      switchSemester(sem); // 그 학기의 목록을 읽어 다시 그린다(loadSemester → readMine)
    } else {
      mineFresh();
      if (mine.sem !== sem || mine.list.some((x) => x.id === t.id)) return;
      const list = mine.list.slice();
      list.splice(Math.min(at, list.length), 0, t);
      mine.list = t.primary ? T.setPrimary(list, t.id) : list;
      mine.id = was;
      saveMine();
      mineChanged();
      syncSaves();
    }
    // 시간표 목록에서 지우고 되돌렸다(스낵바가 목록 시트 안): 초점은 되살린 시간표의 ⋯
    if ($("tt-list-sheet").open) $("tl-rows").querySelector(`[data-tt-more="${CSS.escape(t.id)}"]`)?.focus({ preventScroll: true });
  });
}

// ---- 개발자 메뉴(웹만. 10/24 사용자: "차라리 개발자 루트 같은 걸 만들어놓자 … 테마라던지 이런 거 제한 없고 기능 같은 거 테스트 해볼 수 있는 메뉴로").
// 메뉴는 따로 된 파일 js/dev.js 이고 열 때만 불러온다(그리기·스타일 모두 그 파일 안). 처음에는 시간표에 과목 하나를 넣고 동선 확인하기를 누르는 길로 열었는데,
// 백엔드 update140 부터 그 길은 없앴고(11/18 사용자 '원래 있던 개발자 루트는 지워야겠지?') 비밀번호로 연 관리자 화면(js/admin.js)의 '개발자 메뉴'로만 연다.
// 두 파일 다 아래 devApi() 만 본다. 스토어 앱에는 없다(법무: 바이너리에 숨긴 기능은 Apple 2.5.19 의 앱 삭제·계정 해지 사유. 앱 묶음에서 뺀다)
/** 개발자 메뉴의 테마: 기간과 상관없이 고른다. 이벤트 테마는 시험으로 켜고(ttw.devTheme, 고른 것은 'xmas-test' 로 따로 기억해 실제 기간에 남지 않는다),
 *  기본·라이트·다크는 시험을 끄고 테마 탭에서 고를 때와 같다(실제 기간이면 돌아가기와 같다) */
function pickDevTheme(v) {
  if (THEMES.some(([id]) => id === v)) store.set("devTheme", v); else store.del("devTheme");
  const now = seasonTheme();
  if ((now ? now.event : "") !== (season ? season.event : "")) {
    if (themeOn()) applyTheme(false); // 시험 테마를 끄기 전에 그 모습부터 거둔다(아래에서 새 판단으로 다시 건다)
    season = now;
  }
  if (season && v === season.id) setTheme(true);
  else setScheme(v);
  renderThemes();
}
/** 개발자 메뉴의 '켤 때 알림 카드': 카드 아홉(여덟 가지, 이용 제한은 둘)을 뜨는 차례대로 모양만 보인다(238판). 하나를 닫으면 다음 것이 뜨고, 다 보면 done.
 *  보는 동안은 버튼이 닫기만 하고 닫을 때 하는 일(본 것으로 적기, 다음 켤 때 알림)도 하지 않는다: 두 이벤트를 그 카드보다 먼저 받아 막는다.
 *  이벤트 테마 카드는 그 테마에서 뜨니, 꺼져 있으면 그 카드만 시험으로 켠 채 보이고 되돌린다 */
function tryAsks(done) {
  const was = themeOn() ? "" : scheme, plain = (id) => () => openSheet($(id));
  const limit = (r) => () => { rsFill(r); openSheet($("rs-pop")); };
  const cards = [plain("cut-ask"), () => showAppUpdateAsk(null, true), limit({ hold: true, why: 5, until: new Date(Date.now() + 7 * 864e5).toISOString() }), limit({ rename: true, why: 2 }),
    () => showPolicyNotice(), plain("grad-ask"), () => showSchoolNotice(true), () => { if (was) pickDevTheme(THEMES[0][0]); showAsk(); }, () => { if (was) pickDevTheme(was); plain("nt-ask")(); }];
  let d = null;
  const press = (e) => {
    if (!d.contains(e.target) || !e.target.closest("button")) return;
    e.stopPropagation();
    closeSheet(d);
  };
  const next = (e) => {
    if (e) { if (e.target !== d) return; e.stopPropagation(); }
    const show = cards.shift();
    if (show) { show(); d = topSheet(); return; }
    document.removeEventListener("click", press, true);
    document.removeEventListener("close", next, true);
    done();
  };
  document.addEventListener("click", press, true);
  document.addEventListener("close", next, true);
  next();
}
/** 개발자 메뉴가 쓰는 것: 그리기·시트·스낵바와 화면이 가진 값·동작 몇 가지(js/dev.js 는 이것만 본다).
 *  시험 가운데 ask, account, dept, report, update, tour 는 done(ask 말고는 없어도 된다)을 받아, 띄운 것이 사라지고 보던 화면으로 돌아온 뒤에 한 번 부른다: 시험하는 동안 숨은 관리자
 *  대시보드가 이때 돌아온다(디자인 207판). 켤 때 알림 하나를 여는 나머지는 열린 dialog 의 close 로 안다 */
const devApi = () => ({
  h, icon, I, store, openSheet, closeSheet, wireSheet, showSnackbar,
  themes: [...SCHEMES.map(([id, name]) => [id, name]), ...THEMES.map(([id, name]) => [id, name])],
  theme: () => (themeOn() ? season.id : scheme),
  pickTheme: pickDevTheme,
  mode: () => (devFlat ? "flat" : "slope"), // 이동시간(내부 시험, 이 탭만): 경사 반영 · 평지(pickDevMode)
  pickMode: pickDevMode,
  ask(done) { tryAsks(done); }, // 켤 때 알림 카드 아홉을 차례대로
  forgetTheme() { store.del("themeOff"); store.del("themeAsked"); }, // 끈 테마·물어본 테마를 잊는다('돌아갈까요?' 카드가 켤 때 다시 뜬다)
  account(done) { tryFirst("login", done); }, // 로그인 처음 화면의 모양만: Google 버튼도 건너뛰기도 돌아가기만 하고, 로그인하거나 저장하지 않는다
  dept(done) { // 학과와 학번(시행일 전 미리 보기, 이 세션만): 정보 줄을 켜고 처음 화면을 띄운다. 넣은 값은 그대로 이 기기에 남는다
    devDept = true;
    try { sessionStorage.setItem("ttw.devDept", "1"); } catch { /* 이 세션만이라도 */ }
    renderInfo();
    tryFirst("setup", done);
  },
  // 처리방침·이용 규칙 11/30 판(160판·153판): 켤 때 알림 둘을 지금 띄워 본다(바뀜 알림은 닫으면 본 것으로 둔다. 학교 계정 표시 알림의 [확인]은 닫기만)
  policyNotice(opener) { showPolicyNotice(opener); },
  schoolNotice(opener) { showSchoolNotice(true, opener); },
  appUpdateAsk(opener) { showAppUpdateAsk(opener, true); }, // 앱 업데이트 묻는 팝업(사용자 11/26): 웹에서 모양만 본다([업데이트]도 닫기만)
  report(done) { // 닉네임 신고 시트의 모양만: 지어낸 사람이고 [신고하기]도 닫기만 한다(아무것도 보내지 않는다)
    openReport({ nick: "민지", tag: "420017", preview: true });
    if (done) $("rp-sheet").addEventListener("close", () => done(), { once: true });
  },
  update(done) { showSnackbar("새 버전이 있어요", "새로고침", null, done); announce("새 버전이 있어요"); }, // 모양만: [새로고침]도 닫기만 한다
  tour(done) { tourAt = 0; tryFirst("tour", done); }, // 처음 안내를 처음 장부터(끝내면 보던 화면으로. 이 기기에 '봤다'를 다시 적는다)
  // 처음 설치한 사람처럼(fresh), 다시 설치한 사람처럼(again): 새 탭에 메모리 속 저장소로 켠다(위 SIM. 이 탭과 내 기록은 그대로). 새 탭을 못 열면 이 탭에서
  simulate(kind) {
    const url = `${location.pathname}?sim=${kind === "again" ? "again" : "fresh"}`, w = window.open(url, "_blank");
    if (w) w.opener = null; else location.assign(url);
  },
  image: () => timetablePng(curTt()), // 지금 보는 시간표의 그림(PNG 바이트, 자료 조각까지)
  info() {
    let keys = [];
    try { keys = Object.keys(localStorage).filter((k) => k.startsWith("ttw.")); } catch { /* 못 읽으면 0 */ }
    const chars = keys.reduce((n, k) => n + k.length + (localStorage.getItem(k) || "").length, 0);
    return { version: APP_VERSION, shell: SHELL, sem: state.semester ? semesterLabel(state.semester) : "", courses: state.loaded ? state.courses.length : 0,
      updated: (state.semesterMeta && state.semesterMeta.updated) || "", sw: !!(navigator.serviceWorker && navigator.serviceWorker.controller),
      keys: keys.length, bytes: chars * 2 }; // localStorage 는 UTF-16
  },
  wipe() { // 이 기기의 기록(ttw.*)을 다 지우고 처음 켠 것처럼 다시 연다. 다시 열기 전 숨길 때 저장하는 것(담은 과목·스크롤)이 도로 쓰지 않게 막고 지운다
    reopening = true;
    for (const box of [localStorage, sessionStorage]) {
      try { for (const k of Object.keys(box)) if (k.startsWith("ttw.")) box.removeItem(k); } catch { /* 못 지운 것은 그대로 */ }
    }
    location.replace(location.pathname);
  },
});

/** 동선 확인하기(10/23 사용자: "동선 탐색에 넣기는 없애버리고 걍 동선 확인하기를 분반 정보 포함해서 동선탐색으로 보내"): 이 시간표의 과목을 그 분반만 켜서(다른 분반은 끈다)
 *  동선 탐색의 담은 과목으로 바꿔 넣고, 항목에서 바꾼 시간·장소(강의실 미정에 고른 건물 등, 항목의 own)는 탐색의 직접 입력으로 옮긴 뒤 동선 탐색 탭의 입력 화면을 연다
 *  (11/30 사용자 '시간표에서 동선 확인하기 누르면 바로 넘어가지 말고, 걍 동선 탐색 탭으로만 넘겨줘. 출발 도착 지점도 골라야 하니까.' 그 전에는 시간표 만들기까지 돌렸다.
 *  입력 화면은 조건이 보이는 자리에서 열고(188판), 시간표 만들기는 사용자가 누른다. 켠 분반이 과목마다 하나라 조합은 이 시간표 하나다. 탐색의 조건·추가 설정은 그대로 쓴다: 맞는 조합이 없으면
 *  입력 화면의 오류 줄). 전에 담아 둔 과목이 달랐으면 입력 화면에 되돌리기 스낵바. 직접 넣은 일정과 편람에서 사라진 과목·분반은 탐색에 담을 수 없어 빠진다.
 *  홈 화면 위젯(day 가 있을 때, routeDay)은 그 요일 지도를 띄워야 해서 전처럼 시간표 만들기까지 돌린다 */
const canRoute = (t) => state.loaded && state.semester === mine.sem && t.items.some((it) => !it.custom && state.byId.get(it.course)?.sections.some((s) => s.key === T.itemKey(it)));
let afterResult = null; // 결과 화면이 뜬 뒤 할 일(동선 확인하기의 되돌리기 스낵바. showView 가 결과 화면을 그린 뒤 부른다)
/** 동선 확인하기. day(요일)가 있으면 시간표 만들기를 돌려 결과가 뜬 뒤 그 요일 전체 화면 지도까지 연다(홈 화면 위젯, routeDay) */
function routeTt(t, { day = null } = {}) {
  if (!canRoute(t) || busy) return;
  const picks = [], own = [];
  for (const it of t.items) {
    if (it.custom) continue;
    const c = state.byId.get(it.course), key = T.itemKey(it), s = c && c.sections.find((x) => x.key === key);
    if (!s) continue;
    picks.push({ id: c.id, excluded: new Set(c.sections.filter((x) => x.key !== key).map((x) => x.key)), ...snapshot(c) });
    own.push([s, it.own]);
  }
  const sig = (ps) => ps.map((p) => `${p.id}:${[...p.excluded].sort().join(",")}`).sort().join("|");
  const before = { picks: state.picks.map((p) => ({ ...p, excluded: new Set(p.excluded) })), overrides: JSON.parse(JSON.stringify(state.overrides)) };
  const replaced = before.picks.length > 0 && sig(before.picks) !== sig(picks);
  state.picks = picks;
  for (const [s, o] of own) { // 이 시간표의 분반은 이 시간표의 시간·장소로(바꾼 것이 없으면 편람대로)
    if (o && o.length) setOwn(s, o.map(([day, start, end, building, room]) => ({ days: [day], start, end, building, room })));
    else delete state.overrides[s.key];
  }
  changed();
  renderPicked();
  const undo = () => {
    state.picks = before.picks;
    state.overrides = before.overrides;
    changed();
    renderPicked();
    if (screen === "result") back(); // 결과는 바꿔 넣은 과목의 것이다
  };
  const snack = replaced ? () => showSnackbar("담은 과목을 이 시간표로 바꿨어요", "되돌리기", undo) : null;
  if (day === null) { // 동선 확인하기: 입력 화면까지(출발과 도착을 고르고 시간표 만들기는 사용자가 누른다). 결과는 changed() 가 거뒀다
    scrollOf["explore:input"] = 0;
    switchTab("explore", () => {
      // 조건이 하단 버튼에 가리면 맨 아래까지 내린 채로 연다(188판. 12/14 사용자 '가. 에서 조건까지 가주면 좋을듯'): 출발과 도착이 바로 보이고 시간표 만들기를 한 번 누르면
      // 결과다(맨 위에서 열면 첫 누름은 조건까지 내리기만 한다, condHidden). 다 보이면 맨 위 그대로, 초점도 탭을 바꿀 때처럼
      if (screen === "input" && condHidden()) {
        window.scrollTo(0, document.documentElement.scrollHeight);
        $("cond-title").focus({ preventScroll: true });
      }
      if (snack) snack();
    });
    return;
  }
  // 위젯에서 왔으면: 결과 화면을 그린 뒤 그 요일을 고르고 전체 화면 지도로(그날 걷는 수업이 없으면 결과 화면의 그 요일까지).
  // 되돌리기 스낵바는 전체 화면 지도가 덮으므로 지도에서 결과 화면으로 돌아왔을 때(그 결과 그대로일 때만) 띄운다
  const toMap = () => {
    if (!state.result) { snapUntil = 0; jumpVeil(false); if (snack) snack(); return; } // 조합이 없거나 못 만들었다: 입력 화면에서 동선 확인하기와 같게
    if (state.result.days.includes(day)) selectDay(day);
    setTimeout(() => {
      const R = state.result, ok = screen === "result" && R && state.day === day && (currentEv().days[day] || []).length > 0;
      if (ok) {
        if (snack) afterResult = () => { if (state.result === R) snack(); };
        go("map");
      } else if (snack && screen === "result") snack();
      snapUntil = 0;
      jumpVeil(false);
    }, 0);
  };
  switchTab("explore", async () => {
    afterResult = day === null ? snack : toMap; // 여기서 day 는 늘 요일이다(동선 확인하기는 위에서 입력 화면으로 갔다). 백엔드 시험 test_widget_url_opens_day_map 이 이 줄을 본다
    await run();
    if (afterResult && !state.result) { const f = afterResult; afterResult = null; f(); } // 조합이 없거나 못 만들었다: 입력 화면에서
  });
}

// ---- 항목 시트(과목): 과목 시트와 같은 시트. 머리(과목명, 메타, 겹친 과목을 뺐다는 줄), 강의평·수강편람, 색, 넣은 분반(시간·장소 바꾸기), 다른 분반(바꾸기),
// 넣은 분반 바로 밑 오른쪽 삭제 알약(11/16 사용자: '시간표에서 빼기'를 오른쪽 아래 삭제 버튼으로, '둥글게 버튼으로 싸줘'. 12/2 사용자 '삭제 버튼 넣은 분반 바로 밑으로
// 오게 바꿔줘': 그전에는 시트 맨 아래라 다른 분반이 많으면 한참 내려야 했다). 바꾼 것은 바로 저장된다. 닫으면 '편람 바뀜'을 본 것으로 친다(T.acknowledge)
const itemSheet = { tid: "", key: "", undo: null };
// 넣은 분반의 펼침과 입력 줄(과목 시트의 editState 와 같은 칸)
let itemEdit = null;
const newEdit = () => ({ wide: false, open: false, at: -1, days: [], sh: 9, sm: 0, eh: 10, em: 15, b: "", room: "", b0: "", room0: "", error: "" });

function openItem(key, opener) {
  const t = curTt(), it = t.items.find((x) => T.itemKey(x) === key);
  if (!it) return;
  if (it.custom) { openCustom(key, opener); return; }
  Object.assign(itemSheet, { tid: t.id, key, undo: null });
  itemEdit = newEdit();
  $("is-note").hidden = true;
  renderItemSheet();
  openSheet($("item-sheet"), opener);
}
/** 시트가 보는 항목: [시간표, 항목, 견준 것(ttEntries 의 하나), 지금 편람의 과목] */
function itemNow() {
  const t = mine.list.find((x) => x.id === itemSheet.tid);
  const it = t && t.items.find((x) => T.itemKey(x) === itemSheet.key);
  if (!it) return [];
  const e = ttEntries(t).find((x) => x.key === itemSheet.key);
  return [t, it, e, state.loaded ? state.byId.get(it.course) || null : null];
}
function renderItemSheet() {
  const [t, it, e, c] = itemNow();
  if (!it) return;
  $("is-title").textContent = c ? c.name : it.name;
  $("is-meta").textContent = [it.course, c ? c.dept : "", fmtCredit(c ? c.credit : it.credit)].filter(Boolean).join(" · ");
  $("is-review").href = reviewUrl(c ? c.name : it.name);
  setCatalogLink($("is-catalog"), it.course, it.no);
  const others = c ? c.sections.filter((s) => s.no !== it.no) : [];
  const alts = it.alts || [];
  others.sort((a, b) => (alts.includes(a.key) ? alts.indexOf(a.key) : alts.length) - (alts.includes(b.key) ? alts.indexOf(b.key) : alts.length));
  const cur = h("div", { class: "sec is-cur" });
  fillCurSec(cur, e);
  // 수강 제한 안내(123판): 분반 목록(넣은 분반·다른 분반) 위, 보이는 분반 행에 태그나 비고 원문이 있을 때만
  const note = limitNote([secLimit(it.course, it.no, mine.sem), ...others.map((s) => secLimit(s.courseId, s.no, mine.sem))]);
  setKids($("is-body"), [
    colorPickable() ? colorField("is-color", colorNo(it), "sheet-field") : null, // 색: 과목별일 때만(colorPickable)
    note,
    h("div", { class: "sheet-field item-secs" }, h("span", { class: "field-label" }, "넣은 분반"), cur,
      h("div", { class: "sheet-foot" }, h("button", { type: "button", class: "btn-del", "data-act": "remove" }, "삭제"))),
    others.length ? h("div", { class: "sheet-field item-secs" },
      h("div", { class: "list-head" }, h("span", {}, `다른 분반 ${others.length}`)),
      h("ul", { class: "list secs" }, others.map((s) => otherSec(t, it, s)))) : null].filter(Boolean));
}

/** 연 항목 시트를 다시 그린다(편람이 늦게 들어왔다: 위젯에서 연 시트는 편람을 1초까지만 기다린다). 본문 안에 있던 초점은 같은 일을 하는 요소로
 *  (라디오는 이름·값, 버튼은 data-act 와 그 분반 행), 못 찾으면 완료 버튼으로 */
function refreshItemSheet() {
  const body = $("is-body"), a = document.activeElement, inside = !!a && body.contains(a);
  let sel = null;
  if (inside) {
    const own = a.name ? `[name="${CSS.escape(a.name)}"][value="${CSS.escape(a.value)}"]` : a.dataset.act ? `[data-act="${CSS.escape(a.dataset.act)}"]` : null;
    const sec = a.closest(".sec[data-key]");
    sel = own && sec ? `.sec[data-key="${CSS.escape(sec.dataset.key)}"] ${own}` : own;
  }
  renderItemSheet();
  if (inside && !a.isConnected) ((sel && body.querySelector(sel)) || $("item-sheet").querySelector("[data-close]")).focus({ preventScroll: true });
}

/** 다른 분반 행: 번호(교수), 둘째 줄 시각·강의실, 태그(이 시간표의 다른 항목과 겹치면 '시간 겹침'), 오른쪽 '바꾸기' */
function otherSec(t, it, s) {
  const clash = T.overlapsWith(t, s.meetings, { except: T.itemKey(it), course: it.course, byId: state.byId }).length > 0;
  return secRow(s, clash, h("button", { type: "button", class: "btn-add", "data-act": "swap" }, "바꾸기"));
}
/** 분반 행(항목 시트의 다른 분반): 번호(교수)와 오른쪽 버튼, 둘째 줄 '월·수 11:00~12:15 · 28동 103호', 태그. 버튼 이름이 행의 글 전부다: '001(정상아), 화·목 11:00~12:15, 28동 303호, 시간 겹침, 바꾸기'
 *  (srLine. '미정'은 시각과 강의실 자리에서 읽어서 뺀다). 수강 제한의 대상 글·비고 원문은 버튼의 설명으로 잇는다(디자인 121판) */
function secRow(s, clash, btn, term = mine.sem) {
  const groups = meetingGroups(s.meetings), when = groups.length ? groups.map(groupText) : ["시간 미정"];
  const lp = secLimitParts(secLimit(s.courseId, s.no, term));
  const tags = [];
  if (clash) tags.push(["danger", "시간 겹침"]);
  if (lp.tag && lp.tag[0] === "danger") tags.push(lp.tag);
  if (lp.tag && lp.tag[0] === "warning") tags.push(lp.tag);
  if (s.status === "폐강대상") tags.push(["warning", "폐강 대상"]);
  if (!s.meetings.length || s.meetings.some((m) => !m.building)) tags.push(["", "미정"]);
  if (lp.tag && !lp.tag[0]) tags.push(lp.tag);
  const shown = tags.slice(0, 2), note = lp.note && (!lp.tag || shown.includes(lp.tag)) ? lp.note : null;
  btn.setAttribute("aria-label", srLine(sectionLabel(s), when, shown.map(([, t]) => t).filter((t) => t !== "미정"), btn.textContent));
  const noteId = note ? `sn-${uid(s.key)}` : null;
  if (noteId) btn.setAttribute("aria-describedby", noteId);
  return h("li", { class: "sec", "data-key": s.key },
    h("div", { class: "sec-line" }, h("span", { class: "sec-title", "aria-hidden": "true" }, s.no, h("span", { class: "prof" }, `(${instructorOf(s)})`)), btn),
    when.map((x) => secWhen(x)), secTags(shown, note, noteId));
}
/** 분반 행의 시각·강의실 한 줄(읽는 글이 따로 있어 숨긴다). btn: 줄 끝의 버튼 */
const secWhen = (text, btn = null) => h("div", { class: "sec-when" }, h("span", { "aria-hidden": "true" }, text), btn);
/** 누르지 않는 분반(항목 시트의 넣은 분반, 친구 시간표의 과목 정보): 번호(교수), 시각·강의실, 태그 줄(tags)을 읽는 글 하나(srRow)로 덮는다: '006(한상미), 월·수 11:00~12:15, 28동 103호'.
 *  more: 태그 줄의 글(이어 읽는다), add: '시간 미정' 옆의 시간 추가(덮은 글 위에 있어 눌린다) */
const secRead = (no, prof, when, { more = [], tags = null, add = null } = {}) => h("div", { class: "sec-read" }, srRow(`${no}${prof}`, when, more),
  h("div", { class: "sec-line", "aria-hidden": "true" }, h("span", { class: "sec-title" }, no, prof ? h("span", { class: "prof" }, prof) : null)), when.map((x) => secWhen(x, add)), tags);

/**
 * 넣은 분반: 006(한상미) / 수업마다 한 줄. 편람에 시간이 있으면 행 끝 펼침 화살표로 수업 칩(누르면 고치는 입력 줄, ×는 빼기), 시간 추가, 바꿨으면 편람 값과 되돌리기.
 * 과목 시트의 '정해진 시간·장소 바꾸기'와 같다(입력 줄은 timeEditor). 바꾼 수업은 항목의 own 으로 둔다(편람과 같아지면 지운다)
 */
function fillCurSec(li, e) {
  const it = e.item, st = itemEdit;
  const s = { no: it.no, instructor: it.instructor };
  const cat = e.live ? e.live.meetings : it.base.map(meetOf); // 편람 값(편람에서 사라졌으면 넣을 때 본 값)
  const hasCat = cat.length > 0, altered = hasCat && !!it.own;
  const groups = meetingGroups(e.meetings);
  const wide = hasCat && st.wide;
  const editId = "is-edit", adding = st.open && st.at < 0;
  const addButton = () => h("button", { type: "button", class: "btn-text small", "data-act": "add-time", "aria-expanded": String(adding), "aria-controls": adding ? editId : null },
    icon(I.plus, 16), "시간 추가");
  // 태그는 과목 시트의 분반 행 차례: 위험(수강 제한·학번 제한) → 주의(편람 바뀜, 날짜 태그, 폐강 대상) → 중립(직접 입력, 수강반 제한). 옆에 대상 글이나 비고 원문
  const lp = secLimitParts(secLimit(it.course, it.no, mine.sem));
  const tags = [];
  if (lp.tag && lp.tag[0] === "danger") tags.push(lp.tag);
  if (e.state === "changed") tags.push(["warning", "편람 바뀜"]);
  if (lp.tag && lp.tag[0] === "warning") tags.push(lp.tag);
  if (e.live && e.live.status === "폐강대상") tags.push(["warning", "폐강 대상"]);
  const extra = [];
  let when = [], add = null; // 펼치면 수업이 칩이라 비운다
  if (hasCat && !wide) {
    when = groups.length ? groups.map(groupText) : ["시간 미정"];
    if (altered) tags.push(["", "직접 입력"]);
  } else {
    if (!groups.length && !hasCat) { when = ["시간 미정"]; add = addButton(); }
    if (groups.length) {
      extra.push(meetingChips(chipMeetings(e.meetings), st, editId));
      if (st.open && st.at >= 0) extra.push(timeEditor(st, editId));
    }
    if (groups.length || hasCat) extra.push(h("div", { class: "sec-tools" }, addButton()));
    if (adding) extra.push(timeEditor(st, editId));
    if (altered) {
      extra.push(h("div", { class: "sec-orig" },
        h("span", {}, `편람 ${meetingGroups(cat).map(groupText).join(", ")}`),
        h("button", { type: "button", class: "btn-text small", "data-act": "revert" }, "되돌리기")));
    }
  }
  if (lp.tag && !lp.tag[0]) tags.push(lp.tag);
  const shown = tags.slice(0, 2), note = lp.note && (!lp.tag || shown.includes(lp.tag)) ? lp.note : null;
  // 태그 줄도 읽는 글이 덮는다. 글에 눌러야 할 주소가 있으면 덮지 않게 밖에 둔다(그 글은 따로 읽힌다)
  const link = !!note && noteLink(note), tagRow = secTags(shown, note);
  setKids(li, [
    secRead(it.no, `(${instructorOf(s)})`, when, { more: [...shown.map(([, t]) => t), !link && note], tags: link ? null : tagRow, add }),
    hasCat ? h("button", { type: "button", class: "icon-btn sec-more", "data-act": "more", "aria-expanded": String(wide), "aria-label": `${sectionLabel(s)} 시간과 장소 바꾸기` }, icon(I.down, 20)) : null,
    link ? tagRow : null, ...extra].filter(Boolean));
}
function refillCur(focusSel) {
  const [, it, e] = itemNow();
  const li = $("is-body").querySelector(".sec.is-cur");
  if (!it || !li) return;
  fillCurSec(li, e);
  if (focusSel) li.querySelector(focusSel)?.focus();
}
/** 넣은 분반의 수업을 groups 로. 편람 값과 같아졌으면 사용자가 정한 수업(own)을 지운다 */
function setItemOwn(groups) {
  const [t, it, e] = itemNow();
  if (!it) return;
  const seen = new Set(), meet = [];
  for (const g of groups) {
    for (const day of g.days) {
      const x = [day, g.start, g.end, g.building || "", g.building ? g.room || "" : ""];
      if (seen.has(x.join(","))) continue;
      seen.add(x.join(","));
      meet.push(x);
    }
  }
  meet.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const cat = e.live ? e.live.meetings : it.base.map(meetOf);
  putTt(T.updateItem(t, itemSheet.key, { own: sameAsCatalog(meet.map(meetOf), cat) ? undefined : meet }), { select: false });
  renderMine();
}

$("is-body").addEventListener("change", (ev) => {
  const x = ev.target;
  if (x.name === "is-color") { // 고르면 바로 바뀐다
    const [t] = itemNow();
    if (!t) return;
    putTt(T.updateItem(t, itemSheet.key, { color: Number(x.value) }), { select: false });
    renderMine();
    return;
  }
  if (x.dataset.edit && x.dataset.edit !== "room") applyCurEdit(x); // 호실은 아래 input 에서(치는 대로)
});
$("is-body").addEventListener("input", (ev) => {
  if (ev.target.dataset.edit === "room" && !ev.isComposing) applyCurEdit(ev.target, { light: true });
});
/** 넣은 분반의 입력 줄을 바로 반영한다(과목 시트의 applySecEdit 와 같다) */
function applyCurEdit(x, { light = false } = {}) {
  const [, it, e] = itemNow();
  if (!it) return;
  const st = itemEdit;
  const r = editedList(st, chipMeetings(e.meetings), x);
  if (r) {
    setItemOwn(toGroups(r.next));
    const [, , e2] = itemNow();
    followChip(st, e2 ? chipMeetings(e2.meetings) : [], r.m);
    if (light && st.at >= 0) { relabelChip($("is-body").querySelector(".sec.is-cur"), st.at, chipMeetings(e2.meetings)[st.at]); return; }
  }
  refillCur(editFocus(x));
}
$("is-body").addEventListener("click", (ev) => {
  const actEl = ev.target.closest("[data-act]");
  const act = actEl && actEl.dataset.act;
  if (!act) return;
  const [t, it, e, c] = itemNow();
  if (!it) return;
  const st = itemEdit;
  if (act === "remove") { const key = itemSheet.key; closeSheet($("item-sheet")); dropItem(key); return; }
  if (act === "swap") { swapSection(t, it, c, actEl.closest(".sec").dataset.key); return; }
  if (act === "more") {
    st.wide = !st.wide;
    if (!st.wide) { st.open = false; st.error = ""; }
    refillCur('[data-act="more"]');
  } else if (act === "add-time") {
    Object.assign(st, { open: !(st.open && st.at < 0), at: -1, days: [], b0: "", room0: "", room: "", error: "" });
    refillCur('[data-act="add-time"]');
  } else if (act === "edit-chip") {
    const i = Number(actEl.dataset.i), m = chipMeetings(e.meetings)[i];
    if (!m) return;
    if (st.open && st.at === i) Object.assign(st, { open: false, error: "" });
    else {
      Object.assign(st, { open: true, at: i, days: [m.day], sh: Math.floor(m.start / 60), sm: m.start % 60, eh: Math.floor(m.end / 60), em: m.end % 60,
        b: m.building, room: m.room, b0: m.building, room0: m.room, error: "" });
    }
    refillCur(`[data-act="edit-chip"][data-i="${i}"]`);
  } else if (act === "del-chip") {
    const list = chipMeetings(e.meetings);
    list.splice(Number(actEl.dataset.i), 1);
    Object.assign(st, { open: false, error: "" });
    setItemOwn(toGroups(list));
    refillCur('[data-act="add-time"]');
  } else if (act === "revert") {
    Object.assign(st, { open: false, error: "" });
    putTt(T.updateItem(t, itemSheet.key, { own: undefined }), { select: false });
    renderMine();
    refillCur('[data-act="more"]');
  }
});

/**
 * 다른 분반으로 바꾸기. 이 시간표의 다른 항목과 겹치면 묻지 않고 그 항목을 빼고 넣는다: 시트 머리의 메타 아래에 '겹치는 과목을 뺐어요'와 되돌리기
 * (시트 안의 알림 영역으로도 읽는다). 되돌리면 뺀 항목과 바꾸기 전 분반이 돌아오고 초점은 바꾸기를 누른 분반 행으로. 색과 같은 시간·건물 분반 목록은 그대로
 */
function swapSection(t, it, c, secKey) {
  const s = c && c.sections.find((x) => x.key === secKey);
  if (!s) return;
  const item = T.sectionItem(c, s);
  if (it.alts && it.alts.includes(s.key)) item.alts = [...it.alts.filter((k) => k !== s.key), T.itemKey(it)]; // 같은 시간·건물 분반끼리 바꿨다
  const r = placeItem(item);
  if (!r) return;
  itemSheet.key = r.added;
  itemEdit = newEdit();
  renderMine();
  renderItemSheet();
  if (r.removed) {
    $("is-note").hidden = false;
    $("is-note-text").textContent = "";
    setTimeout(() => { $("is-note-text").textContent = "겹치는 과목을 뺐어요"; }, 60);
    itemSheet.undo = () => {
      undoReplace(r.tid, r.added, r.restore);
      itemSheet.key = T.itemKey(it);
      itemEdit = newEdit();
      $("is-note").hidden = true;
      renderItemSheet();
      $("is-body").querySelector(`.sec[data-key="${CSS.escape(s.key)}"] [data-act="swap"]`)?.focus();
    };
  } else {
    $("is-note").hidden = true;
    itemSheet.undo = null;
  }
  ($("is-body").querySelector(".sec.is-cur [data-act]") || $("item-sheet").querySelector("[data-close]")).focus();
  if (!r.removed) announce(`${sectionLabel(s)}로 바꿨어요`);
}
$("is-undo").addEventListener("click", () => { const f = itemSheet.undo; itemSheet.undo = null; if (f) f(); });

/** 항목 시트를 닫았다: 편람 값이 달라진 항목은 본 것으로 치고('편람 바뀜'을 뗀다) 겹친 과목을 뺐다는 줄을 거둔다 */
function itemSheetClosed() {
  $("is-note").hidden = true;
  itemSheet.undo = null;
  const [t, it, e] = itemNow();
  if (!it || !e || e.state !== "changed" || !state.loaded) return;
  const ack = T.acknowledge(t, state.byId, { key: itemSheet.key }); // 그 항목만(바뀐 것이 없으면 받은 t 그대로)
  if (ack === t) return;
  putTt(ack, { select: false });
  renderMine();
}

// ---- 직접 추가 시트(일정): 이름(30자), 색(162판, 과목별 칸 색일 때만), 요일(월–일, 여럿), 시각(시·분 선택), 장소(건물 선택칸, 처음 미정, 강의 건물에 기숙사 동을
// 더한 목록 + 바로 아래 장소 글 칸 30자, 162판), 메모. 넣은 일정을 누르면 같은 시트에 값이 채워져 열린다(제목은 일정 이름, 오른쪽 완료, 맨 아래 오른쪽 삭제(과목 시트와
// 같다). 바꾼 것은 바로 저장된다). 장소 글(백엔드 update148)은 수업의 room 이고 걷는 시간은 건물로만 잰다. 친구 사본에는 가지 않는다(이름과 시간만)
const custom = { key: null, title: "", color: 0, days: [], sh: 9, sm: 0, eh: 10, em: 0, b: "", place: "", memo: "", hidden: false, errors: new Set() };
/** 새 일정에 줄 색(162판: 직접 추가 시트에 처음부터 골라 둔다): T.addItem 이 줄 색 그대로(안 쓴 가장 작은 번호, 다 쓰면 가장 덜 쓴 색. T.nextColor, update151) */
const nextColor = () => T.nextColor(curTt());
/** 장소 글 칸의 자리표시이자 이름(162판): 건물이 미정이면 '장소 이름', 고르면 '자세한 위치' */
const placeHint = (b) => (b ? "자세한 위치" : "장소 이름");

function openCustom(key, opener) {
  const it = key ? curTt().items.find((x) => T.itemKey(x) === key) : null;
  if (key && !it) return;
  if (it) {
    const g = meetingGroups(it.meetings.map(meetOf))[0] || { days: [], start: 540, end: 600, building: "", room: "" };
    Object.assign(custom, { key, title: it.title, color: colorNo(it), days: [...new Set(it.meetings.map(([d]) => d))].sort((a, b) => a - b),
      sh: Math.floor(g.start / 60), sm: g.start % 60, eh: Math.floor(g.end / 60), em: g.end % 60, b: g.building || "", place: g.room || "", memo: it.memo || "", hidden: !!it.hidden, errors: new Set() });
  } else Object.assign(custom, { key: null, title: "", color: nextColor(), days: [], sh: 9, sm: 0, eh: 10, em: 0, b: "", place: "", memo: "", hidden: false, errors: new Set() });
  $("cu-title").textContent = it ? it.title : "직접 추가";
  $("cu-done").textContent = it ? "완료" : "추가";
  renderCustom();
  openSheet($("custom-sheet"), opener);
}
/** 장소 선택칸: 미정, 강의 건물, 기숙사 동 */
function placeSelect(value, attrs) {
  const el = buildingSelect(value, attrs);
  const dorms = dormOptions().filter(([b]) => b !== value);
  if (dorms.length) el.append(h("optgroup", { label: "기숙사" }, dorms.map(([b, text]) => h("option", { value: b }, text))));
  el.value = value || "";
  return el;
}
const CUSTOM_ERR = { name: "이름이 없어요", day: "고른 요일이 없어요", time: TIME_BAD };
function renderCustom() {
  const c = custom, err = (k) => h("p", { class: "error-line", id: `cu-err-${k}`, hidden: true }, CUSTOM_ERR[k]);
  const sel = (key, from, to, step, label) => {
    const el = h("select", { class: "select", id: `cu-${key}`, "data-cu": key }, range(from, to, step).map((v) => h("option", { value: String(v) }, pad2(v))));
    el.value = String(c[key]);
    return srName(label, el);
  };
  const colon = () => h("span", { "aria-hidden": "true" }, ":");
  $("cu-body").replaceChildren(...[
    h("div", { class: "cu-field" }, h("label", { class: "field-label", for: "cu-name" }, "이름"),
      h("input", { class: "text-input", id: "cu-name", type: "text", maxlength: String(T.TITLE_MAX), autocomplete: "off", enterkeyhint: "done", value: c.title, "data-cu": "title" }),
      err("name")),
    // 색(162판): 이름 바로 아래(과목의 항목 시트에서 색이 머리 바로 아래 첫 칸이라서). 새 일정은 앱이 줄 색이 골라져 있고, 일정의 시트는 고르면 바로 바뀐다
    colorPickable() ? colorField("cu-color", c.color, "cu-field") : null,
    h("fieldset", { class: "cu-field", id: "cu-days" }, h("legend", { class: "field-label" }, "요일"),
      h("div", { class: "days" }, range(0, 6).map((d) => h("label", {},
        h("input", { type: "checkbox", value: String(d), checked: c.days.includes(d), "data-cu": "day", "aria-label": `${DAY_KO[d]}요일` }), DAY_KO[d]))),
      err("day")),
    h("div", { class: "cu-field", role: "group", "aria-labelledby": "cu-time-label" }, h("span", { class: "field-label", id: "cu-time-label" }, "시각"),
      h("div", { class: "time-row" },
        h("span", { class: "time-part" }, sel("sh", 6, 23, 1, "시작 시"), colon(), sel("sm", 0, 55, 5, "시작 분"), h("span", { "aria-hidden": "true" }, "~")),
        h("span", { class: "time-part" }, sel("eh", 6, 23, 1, "끝 시"), colon(), sel("em", 0, 55, 5, "끝 분"))),
      err("time")),
    // 친구에게 숨기기는 친구 탭의 '친구에게 보이는 내 시간표'에서만 한다(11/15 사용자 "친구에게 숨기고 말고 하는 건 친구 탭에서 할 수 있도록. 메인 시간표 거기서 하지 말고").
    // 새 일정은 처음에 친구에게 보이므로 만드는 시트의 시각 바로 아래에 한 줄로 알린다(134판, 법무 11/15: 만드는 화면에서 눈에 띄게. 법무 11/15 오후: 그 시간표가 친구에게 보일 때만, frNoteOn)
    frNoteOn() ? h("p", { class: "hide-note cu-fr-note" }, frNoteText()) : null,
    // 장소(162판): 건물 선택칸 + 바로 아래 장소 글 칸(보이는 라벨 없이 자리표시가 이름. 건물 목록에 없는 곳은 건물을 미정으로 두고 글만)
    h("div", { class: "cu-field" }, h("label", { class: "field-label", for: "cu-place" }, "장소"), placeSelect(c.b, { class: "select", id: "cu-place", "data-cu": "b" }),
      h("input", { class: "text-input cu-place-text", id: "cu-place-text", type: "text", maxlength: String(T.PLACE_MAX), autocomplete: "off", enterkeyhint: "done",
        value: c.place, "data-cu": "place", placeholder: placeHint(c.b), "aria-label": placeHint(c.b) })),
    h("div", { class: "cu-field" }, h("label", { class: "field-label", for: "cu-memo" }, "메모"),
      h("input", { class: "text-input", id: "cu-memo", type: "text", maxlength: "100", autocomplete: "off", enterkeyhint: "done", value: c.memo, "data-cu": "memo" })),
    c.key ? h("div", { class: "sheet-foot" }, h("button", { type: "button", class: "btn-del", "data-act": "remove" }, "삭제")) : null].filter(Boolean));
  syncCustomErrors();
}
/** 오류 줄을 원인 아래에 보이거나 거두고, 원인인 칸에 잇는다 */
function syncCustomErrors() {
  const id = (k) => (custom.errors.has(k) ? `cu-err-${k}` : null);
  for (const k of ["name", "day", "time"]) $(`cu-err-${k}`).hidden = !id(k);
  tieError($("cu-name"), id("name"));
  for (const el of $("cu-body").querySelectorAll('[data-cu="eh"], [data-cu="em"]')) tieError(el, id("time"));
  if (id("day")) $("cu-days").setAttribute("aria-describedby", id("day")); else $("cu-days").removeAttribute("aria-describedby"); // 요일은 칸이 아니라 묶음이라 설명만
}
/** 고칠 수 없는 칸(빈 이름, 고른 요일 없음, 끝이 시작보다 이름) */
function customProblems() {
  const c = custom, out = new Set();
  if (!T.cleanTitle(c.title)) out.add("name");
  if (!c.days.length) out.add("day");
  if (c.eh * 60 + c.em <= c.sh * 60 + c.sm) out.add("time");
  return out;
}
const customMeetings = () => T.customMeetings(custom.days.map((day) => ({ day, start: custom.sh * 60 + custom.sm, end: custom.eh * 60 + custom.em, building: custom.b, room: custom.place })));
/** 넣은 일정을 고치는 중이면 바로 저장한다(고칠 수 없는 칸은 그 칸만 두고). 오류 줄은 원인 아래에, 풀리면 사라진다. 새로 생기면 시트 안 알림이 한 번 읽는다 */
function customChanged(field) {
  const bad = customProblems();
  for (const k of [...custom.errors]) if (!bad.has(k)) custom.errors.delete(k);
  if (custom.key) {
    const fresh = [...bad].find((k) => !custom.errors.has(k));
    if (fresh || !bad.size) announce(fresh ? CUSTOM_ERR[fresh] : "", "alert", field === "time" ? RM_LATE : 60); // 다 풀렸으면 아직 읽지 않은 글을 거둔다
    for (const k of bad) custom.errors.add(k);
    const t = curTt(), it = t.items.find((x) => T.itemKey(x) === custom.key);
    if (it) {
      const patch = {};
      if (field === "title" && !bad.has("name")) patch.title = T.cleanTitle(custom.title);
      if ((field === "day" || field === "time" || field === "b" || field === "place") && !bad.has("day") && !bad.has("time")) patch.meetings = customMeetings(); // 장소 글은 앞뒤 빈칸을 떼고(T.cleanPlace)
      if (field === "color") patch.color = custom.color;
      if (field === "memo") patch.memo = custom.memo.trim() || undefined;
      if (field === "hidden") patch.hidden = custom.hidden || undefined;
      if (Object.keys(patch).length) {
        putTt(T.updateItem(t, custom.key, patch), { select: false });
        renderMine();
        if (patch.title) $("cu-title").textContent = patch.title;
      }
    }
  }
  syncCustomErrors();
}
$("cu-body").addEventListener("input", (ev) => {
  const x = ev.target, k = x.dataset.cu;
  if (k === "title" || k === "memo" || k === "place") { custom[k] = x.value; customChanged(k); }
});
$("cu-body").addEventListener("change", (ev) => {
  const x = ev.target, k = x.dataset.cu;
  if (x.name === "cu-color") { custom.color = Number(x.value); if (custom.key) customChanged("color"); return; } // 일정의 시트는 고르면 바로 바뀐다
  if (!k || k === "title" || k === "memo" || k === "place") return;
  if (k === "day") {
    const d = Number(x.value);
    custom.days = x.checked ? [...new Set([...custom.days, d])].sort((a, b) => a - b) : custom.days.filter((y) => y !== d);
    customChanged("day");
  } else if (k === "b") {
    custom.b = x.value;
    const t = $("cu-place-text"); // 자리표시이자 이름을 건물에 맞춘다(다시 그리지 않아 초점과 친 글이 그대로)
    if (t) { t.placeholder = placeHint(custom.b); t.setAttribute("aria-label", placeHint(custom.b)); }
    customChanged("b");
  }
  else if (k === "hidden") { custom.hidden = x.checked; if (custom.key) customChanged("hidden"); }
  else { custom[k] = Number(x.value); customChanged("time"); }
});
$("cu-body").addEventListener("keydown", (ev) => {
  if (ev.key !== "Enter" || ev.isComposing || ev.keyCode === 229 || !ev.target.matches("input.text-input")) return;
  ev.preventDefault();
  ev.target.blur(); // 키보드만 닫는다
});
$("cu-body").addEventListener("click", (ev) => {
  if (!ev.target.closest('[data-act="remove"]')) return;
  const key = custom.key;
  closeSheet($("custom-sheet"));
  dropItem(key);
});
// 추가: 빈 칸이 있으면 원인 아래에 오류 줄(넣은 값은 지우지 않는다). 겹치는 항목이 있으면 과목처럼 빼고 넣은 뒤 스낵바
$("cu-done").addEventListener("click", () => {
  if (custom.key) { closeSheet($("custom-sheet")); return; }
  const bad = customProblems();
  if (bad.size) {
    custom.errors = bad;
    syncCustomErrors();
    const first = [...bad][0]; // 여럿이면 맨 앞(이름, 요일, 시각)
    $("cu-body").querySelector({ name: "#cu-name", day: '[data-cu="day"]', time: '[data-cu="eh"]' }[first])?.focus();
    announce(CUSTOM_ERR[first], "alert", first === "day" ? RM_LATE : 60); // 요일은 묶음이라 까닭을 이을 칸이 없다: 초점이 간 칸을 읽고 난 뒤에 알린다
    return;
  }
  const made = T.customItem({ title: custom.title, meetings: customMeetings(), memo: custom.memo.trim() });
  if (custom.hidden) made.hidden = true; // 친구에게 숨기기를 켜고 넣었다
  const r = placeItem(made, $("cu-body").querySelector('input[name="cu-color"]') ? custom.color : null); // 색 칸이 있었으면 고른 색으로(162판)
  closeSheet($("custom-sheet"));
  renderMine();
  if (!r) return;
  announce(`${T.cleanTitle(custom.title)} 넣었어요`);
  if (r.removed) showSnackbar("겹치는 과목을 뺐어요", "되돌리기", () => undoReplace(r.tid, r.added, r.restore));
});

// ---- 과목 추가: 탐색과 같은 찾기(검색어는 따로, 최근 검색어는 같이).
// 결과는 분반(강좌)마다 한 행이고 누르면 시트 없이 바로 넣는다(10/23 사용자: "과목 추가할 때의 로직만 SNUTT 참고해서"). 넣은 분반을 다시 누르면 빼고, 같은 과목의
// 다른 분반이 들어 있으면 바꿔 넣는다. 시간이 겹치면 묻지 않고 겹친 항목을 빼고 넣은 뒤 되돌리기(SNUTT 는 묻는다. 디자인 규칙 '겹치면 묻지 않고 바꿔 넣는다').
// 넣는 동안 시간표가 늘 보인다(디자인 규칙 '과목 추가'):
// - 넓은 화면(두 칸)은 내 시간표 화면의 오른쪽 칸이다(화면 'add'. 기록에 남는다. 10/22 밤 사용자: "탐색도 같은 창에 오른쪽에뜨도록"): 행에 마우스를 올리거나 키보드로
//   고르면(방향키) 그 분반이 왼쪽 격자에 미리 보인다(점선 칸, 빠질 항목은 흐리게. addPreview). 검색 전 자리에는 최근 검색어 아래 과목 둘러보기(탐색과 같은 선택칸,
//   행은 분반 행. 10/23 사용자가 시안 가를 골랐다)
// - 폰(679px까지)은 내 시간표 위에 반쯤 올라오는 시트다(#add-sheet. 10/23 사용자: "핸드폰에서는 시간표 탭에서 과목 추가할 때 기존 시간표가 안 보이는 문제", 시안 나).
//   시트라 기록에 남지 않는다. 아래 '폰의 과목 추가 시트'
// 검색창과 결과 카드는 하나이고 폭에 따라 그 칸이나 시트로 옮긴다(placeAdd)
let addShown = RESULTS_STEP, addLast = "", addBrowseFor = null, addBrowseDrawn = "", addBrowseTop = 0, addRecentDrawn = "";
const addQ = $("add-q");
const addData = new Map(); // 검색 결과: 분반 열쇠 → {c, s, marks}(그린 행과 이어 그릴 행)
const addBrowse = new Map(); // 둘러보기(넓은 화면 검색 전): 분반 열쇠 → {c, s, marks}
const addOf = (key) => addData.get(key) || addBrowse.get(key) || null;
const addLists = () => [$("add-list"), $("add-browse-list")];
let addPreview = null, addHover = null; // 격자에 미리 보는 분반, 마우스가 올라간 분반(둘 다 addOf 의 값)
function splitAdd() {
  return twoPane.matches;
}
/** 검색창과 결과 카드를 두 칸이면 내 시간표의 오른쪽 칸(#mine-add), 아니면 과목 추가 시트에 둔다. 옮기면 초점이 풀리므로 그 안에 있던 초점은 되돌린다 */
function placeAdd() {
  const wide = splitAdd(), home = wide ? $("mine-add") : $("as-body");
  const box = $("add-box"), results = $("add-results"), head = $("add-head");
  // 검색 결과 머리(128판): 폰은 카드 밖 .list-head(목록과 함께 스크롤), 넓은 화면은 카드 위에 붙는 둘러보기 머리 꼴(.browse-head, 왼쪽 .head-count)
  const headAt = wide ? $("add-list") : results;
  if (box.parentElement === home && head.nextElementSibling === headAt) return;
  const had = [box, results, head].some((x) => x.contains(document.activeElement)) ? document.activeElement : null;
  if (box.parentElement !== home) home.append(box, results);
  headAt.before(head);
  head.className = `${wide ? "browse-head" : "list-head"} add-head`;
  $("add-count").className = wide ? "head-count" : "";
  if (had && !had.closest("[hidden]") && (!addSheet.contains(had) || addSheet.open)) had.focus({ preventScroll: true });
}
/** 검색한 과목들을 분반 행으로: 교수로 찾았으면(과목명·번호·학과로는 안 맞았다) 그 교수의 분반만.
 *  과목명과 교수 이름을 함께 쳤으면('글쓰기 나민애') 그 교수의 분반을 모든 과목의 다른 분반보다 앞에(top, 사용자 11/17 '해당 분반이 제일 위로 안 뜨는 문제').
 *  과목명이 처음부터 맞은 과목이 있으면 이름의 일부만 맞은 교수는 앞세우지 않고 search.js 의 차례대로(QA 12/25: '연주' 를 찾으면 이름의 일부만 맞은 교수의 분반 열한 개가 과목 '연주' 보다 앞이었다) */
function addSections(hits) {
  const byName = hits.length > 0 && hits[0].score < 1 && !hits[0].marks.prof, top = [], rest = [];
  for (const { c, marks, kind, score } of hits) {
    const byProf = marks.prof ? c.sections.filter((s) => instructorOf(s) === marks.prof.name) : [];
    const only = byProf.length && !marks.name && !marks.id && !marks.dept;
    const first = !byName || (kind === "prof" && score < 6); // search.js 의 점수: 다 친 교수 이름(초성도) 1.5, 일부 6.8부터
    for (const s of byProf) (first ? top : rest).push({ c, s, marks, top: first });
    if (!only) for (const s of c.sections) if (!byProf.includes(s)) rest.push({ c, s, marks });
  }
  return [...top, ...rest];
}
/** 행의 지금 모습: 이 시간표에 그 분반이 있으면 넣음, 같은 과목의 다른 분반이면 바꾸기, 아니면 추가. 다른 항목과 시간이 겹치면 '시간 겹침' */
function addState({ c, s }, t = curTt()) {
  const it = t.items.find((x) => x.course === c.id);
  const kind = !it ? "add" : it.no === s.no ? "on" : "swap";
  const clash = kind !== "on" && T.overlapsWith(t, s.meetings, { course: c.id, byId: state.byId }).length > 0;
  return { kind, clash, it };
}
/** '화·목 12:30~13:45 · 12동 502호'. 수업이 둘이면 쉼표로 잇고 줄은 그 사이에서만 바꾼다(디자인 246판. 전에는 한 줄에서 잘라 폭 360에서 강의실이 안 보였다) */
const addWhen = (s) => (s.meetings.length ? meetingGroups(s.meetings).flatMap((g, i, all) => [i ? " " : null, h("span", { class: "nw" }, groupText(g) + (i < all.length - 1 ? "," : ""))]) : "시간 미정");
const ADD_WORD = { add: "추가", on: "넣음", swap: "바꾸기" };

// 빈 자리 줄(디자인 124·128판, 백엔드 update101 gapFit·update106 fitLabel): '추가' 행(겹치지 않고 아직 넣지 않은 과목, 시간이 있는 분반)의 넷째 줄에
// 이 시간표에 넣었을 때 '걷기 주 +4분'(늦는 수업 포함)·'등교 +1일'(라이팅 B11. '강의실 미정'은 셋째 줄에 있어서 적지 않는다, 246판). gapFit 은 과목마다 가장 덜 느는 분반 하나라서 분반 하나짜리 과목으로 묶어
// 분반마다 잰다. 걷기는 탐색의 이동 방식(state.mode)과 출발지(state.home). 동선 탐색의 검색·둘러보기에는 없다(넣을 시간표가 없다)
const fitMemo = new Map(); // 분반 열쇠 → gapFit 의 fits 한 칸 또는 null
let fitSig = "";
/** 지금 시간표의 분반들(gapFit 의 base): 직접 입력 일정도 시간과 장소가 걷는 길에 들어간다 */
const fitBase = (t) => ttEntries(t).map((e, i) => ({ courseId: e.item.custom ? `일정-${i}` : e.item.course, no: e.item.no, key: e.key, meetings: e.meetings }));
/** rows 의 빈 자리를 한 번에 잰다(시간표·이동 방식·출발지가 바뀌면 처음부터) */
function rowFits(rows, t = curTt()) {
  const sig = `${t.id}|${t.updated}|${t.items.length}|${state.mode}|${state.home}|${state.semester}`;
  if (sig !== fitSig) { fitMemo.clear(); fitSig = sig; }
  const need = rows.filter((d) => !fitMemo.has(d.s.key));
  if (!need.length) return fitMemo;
  for (const d of need) fitMemo.set(d.s.key, null);
  const want = need.filter((d) => { const { kind, clash } = addState(d, t); return kind === "add" && !clash && d.s.meetings.length; });
  if (!want.length || !state.campus) return fitMemo;
  const res = gapFit(fitBase(t), want.map((d) => ({ id: d.s.key, program: null, sections: [d.s] })), travelFor(state.mode), state.home, { levels: null });
  for (const f of res.fits) fitMemo.set(f.course.id, f);
  return fitMemo;
}
/** 덜 걷는 순(128판): 걷기 주 +n분이 적은 행 → 등교 +n일이 적은 행 → 강의실 미정 → 나머지(넣음·바꾸기·시간 겹침·시간 미정). 같은 값끼리는 원래 차례(engine byWalk) */
function byFit(rows, t = curTt()) {
  const fits = rowFits(rows, t), fit = (d) => fits.get(d.s.key) || null;
  return [...byWalk(rows.filter((d) => d.top), fit), ...byWalk(rows.filter((d) => !d.top), fit)]; // 찾은 교수의 분반(addSections top)은 덜 걷는 순에서도 앞에
}
// 고른 차례는 이 기기에 하나(검색 결과의 관련도 순 = 둘러보기의 기본 순). 처음은 관련도 순
let addOrder = store.get("addOrder", "rel") === "walk" ? "walk" : "rel";
/** 분반 행: 과목명 / 001(교수) · 학과(번호로 찾았으면 번호) · 교과구분 · 학점 / 요일·시각 · 강의실, 오른쪽 추가·✓ 넣음·바꾸기. 행 어디를 눌러도 그 버튼(탐색의 결과 행과 같다) */
function addRow(d) {
  const { c, s, marks } = d;
  const prof = marks.prof && marks.prof.name === instructorOf(s) ? marked(marks.prof.name, marks.prof.ranges) : instructorOf(s);
  const where = marks.id ? marked(c.id, marks.id) : c.dept ? marked(c.dept, marks.dept) : null;
  const li = h("li", { class: "result add-sec", "data-key": s.key },
    h("div", { class: "r-body", "aria-hidden": "true" },
      h("span", { class: "r-title" }, marked(c.name, marks.name)),
      h("span", { class: "r-meta" }, dotted([h("span", { class: "r-sec" }, String(s.no), "(", prof, ")"), where, c.cls, fmtCredit(c.credit)].filter(Boolean))),
      h("span", { class: "r-meta r-when" }, addWhen(s))),
    h("button", { type: "button", class: "btn-add", "data-sec": s.key }));
  paintAddRow(li, d);
  return li;
}
function paintAddRow(li, d, t = curTt()) {
  const { kind, clash } = addState(d, t), b = li.querySelector(".btn-add");
  // 버튼 앞 까닭 태그 하나: 시간 겹침이 먼저, 아니면 그 분반의 수강 제한·학번 제한·날짜 태그(디자인 121판)
  const lt = clash ? null : rowLimit(secLimit(d.s.courseId, d.s.no, mine.sem));
  const why = clash ? ["danger r-clash", "시간 겹침"] : lt ? [`${lt[0]} r-limit`, lt[1]] : null;
  li.classList.toggle("is-picked", kind === "on");
  b.classList.toggle("is-on", kind === "on");
  b.replaceChildren(...(kind === "on" ? [icon(I.check, 16), "넣음"] : [ADD_WORD[kind]]));
  // 넷째 줄(디자인 246판) '전공필수 · 걷기 주 +4분': 남은 요건 과목은 요건 이름을 모든 행에(버튼 앞 태그이던 때는 이름이 길면 강의실이 잘렸다). 엔진의 '확인 필요'는 '요건 확인 필요'로 적는다:
  // '시간 미정' 아래에 오면 시간을 확인하라는 말로 읽힌다(라이팅 12/25). 빈 자리는 '추가' 행만
  // (넣음·바꾸기, 시간 겹침, 시간 미정 분반에는 없고, 강의실이 미정이면 셋째 줄에 이미 있어서 적지 않는다)
  const fit = kind === "add" && !clash ? rowFits([d], t).get(d.s.key) : null;
  const need = d.sugg && (d.sugg.strength === "maybe" ? "요건 확인 필요" : R.suggestionTag(d.sugg));
  const notes = [need, fit && !fit.unknownRoom && fitLabel(fit)].filter(Boolean);
  let line = li.querySelector(".r-fit");
  if (notes.length && !line) li.querySelector(".r-body").append(line = h("span", { class: "r-meta r-fit" }));
  if (notes.length) line.replaceChildren(...dotted(notes)); else if (line) line.remove();
  // 이름이 행의 글 전부다: '생화학 1, 001(교수), 응용생물화학부, 전필, 3학점, 화·목 15:30~16:45, 201동 101호, 전공필수, 등교 +2일, 추가'
  const text = (q) => li.querySelector(q).textContent;
  b.setAttribute("aria-label", srLine(text(".r-title"), text(".r-meta"), text(".r-when"), notes, why && why[1], ADD_WORD[kind]));
  const tag = li.querySelector(".r-clash, .r-limit");
  if (why && !tag) b.before(h("span", { class: `tag ${why[0]}`, "aria-hidden": "true" }, why[1]));
  else if (why) { tag.className = `tag ${why[0]}`; tag.textContent = why[1]; }
  else if (tag) tag.remove();
}
/** 넣은 표시·바꾸기·시간 겹침만 고친다(검색 결과와 둘러보기). 목록을 다시 그리면 이어 붙인 결과(넓은 화면)가 처음으로 돌아가 읽던 자리를 잃는다 */
function markAddRows() {
  const t = curTt();
  rowFits([...addData.values(), ...addBrowse.values()], t); // 빈 자리는 한 번에 잰다
  for (const [list, data] of [[$("add-list"), addData], [$("add-browse-list"), addBrowse]]) {
    for (const li of list.querySelectorAll(".add-sec")) {
      const d = data.get(li.dataset.key);
      if (d) paintAddRow(li, d, t);
    }
  }
}
/** 넓은 화면 검색 전의 과목 둘러보기(디자인 규칙 '과목 추가'): 탐색 둘러보기의 과목 차례에 같은 과목 안은 분반 번호 순, 칸 안에서 이어 붙인다. 선택칸과 고른 목록은
 *  탐색과 같다(browseKey. 바꾸면 둘 다). 학기(자료)나 고른 목록이 바뀌었을 때만 새로 그리고 true(그대로면 행과 스크롤 자리를 둔다) */
const secOrder = (a, b) => String(a.no).localeCompare(String(b.no), "en", { numeric: true });
function renderAddBrowse(show) {
  $("add-browse").hidden = !show;
  if (!show) return false;
  const wide = splitAdd(), req = reqReady(), useReq = !!req && (!wide || reqOn);
  const fresh = addBrowseFor !== state.courses;
  if (fresh) { addBrowseFor = state.courses; addBrowseDrawn = ""; }
  const sel = $("add-browse-select"), ord = $("add-browse-order");
  fillBrowseSelect(sel, fresh);
  // 남은 요건 과목(124판): 넓은 화면은 둘러보기 선택칸의 '전체 과목' 바로 아래 '남은 요건 과목'(차례 전체 과목 → 남은 요건 과목 → 교양 전체 → 학과,
  // 11/20 사용자 '저기서 순서도 전체 과목 -> 남은 요건 과목 -> 교양 전체 이걸로 바꿔줘'. 전에는 맨 위), 폰은 선택칸 없이 머리 글 '남은 요건 과목 7'
  const reqOpt = sel.querySelector('option[value="@req"]');
  if (req && !reqOpt) {
    const opt = h("option", { value: "@req" }, "남은 요건 과목"), all = sel.querySelector(`option[value="${ALL_COURSES}"]`);
    if (all) all.after(opt); else sel.prepend(opt);
  }
  else if (!req && reqOpt) reqOpt.remove();
  if (useReq) sel.value = "@req";
  sel.hidden = !wide;
  fitSelect(sel);
  $("add-req-count").hidden = wide || !useReq;
  $("add-browse-head").className = wide ? "list-head browse-head" : "list-head add-head";
  // 차례(11/17 사용자 시안 '다'의 ⇅ 칸에 같은 날 '저거 그냥 위아래 순서 바꾸는 버튼인 줄 알았는데 … 저 버튼 옆에 현재 무슨 순인지 써두자'로 글을 붙임):
  // 남은 요건 과목은 기본 순(요건 순) | 덜 걷는 순(따로 기억. 같은 날 '기본순 만들어주고'), 둘러보기는 기본 순 | 덜 걷는 순(검색 결과와 한 값).
  // 학기 학점 줄은 없앴다(같은 날 '학점 상한은 그냥 빼버려')
  const kind = useReq ? "req" : "browse";
  if (ord.dataset.kind !== kind) {
    ord.dataset.kind = kind;
    ord.replaceChildren(...(useReq ? [["req", "기본 순"], ["walk", "덜 걷는 순"]] : [["rel", "기본 순"], ["walk", "덜 걷는 순"]]).map(([v, t]) => h("option", { value: v }, t)));
  }
  ord.value = useReq ? reqOrder : addOrder;
  fitSelect(ord); // 지금 차례 글 + ⇅(11/17 사용자 '저 버튼 옆에 현재 무슨 순인지 써두자')
  const key = useReq ? `@req|${reqOrder}|${req.sig}|${mine.sem}|${curTt().id}` : `${browseKey}|${addOrder}`;
  if (addBrowseDrawn === key) return false;
  addBrowseDrawn = key;
  let rows;
  if (useReq) {
    rows = reqRows(req);
    $("add-req-count").textContent = `남은 요건 과목 ${rows.length.toLocaleString("ko-KR")}`;
    rowFits(rows);
  } else {
    const base = browseCourses().flatMap((c) => [...c.sections].sort(secOrder).map((s) => ({ c, s, marks: NO_MARKS })));
    rows = addOrder === "walk" ? byFit(base) : base; // 차례는 둘러보기 전체에 건다(128판)
    if (addOrder !== "walk") rowFits(base); // 빈 자리 줄은 한 번에 잰다(행마다 재지 않게)
  }
  addBrowse.clear();
  for (const d of rows) addBrowse.set(d.s.key, d);
  feedList($("add-browse-list"), rows, addRow);
  return true;
}

// 남은 요건 과목(디자인 124판 ⑦, 11/13 사용자 "그림대로". 백엔드 update101·106 suggestCourses·rankSuggestions·suggestionTag·limitLine): 학과·학번과 요건 자료가 있으면
// 과목 추가의 검색 전 자리에 이 학기 편람에서 남은 요건을 채우는 과목을 과목마다 한 행(이 시간표에 가장 덜 느는 분반, 이미 넣었으면 그 분반). 행의 넷째 줄에 채우는
// 요건 이름(확인 필요 요건의 과목이면 '요건 확인 필요', 목록 아래쪽. 245판까지는 버튼 앞 태그였다). 계산은 졸업 요건 탭과 같은 기록이되 고치는 학기의 시간표는 계획이라
// 들은 과목에서 뺀다(넣어도 행이 그대로 남아 넣음이 된다). 학기 학점 줄(limitLine '18학점까지 ▾ · 12학점 남음')은 11/17 사용자 '학점 상한은 그냥 빼버려'로 없앴다. 학과·학번과 같이 켠다(deptOn)
let reqMemo = { sig: "", data: null }, reqBusy = "";
let rmFirst = null; // 로드맵 첫 학기({ term, keys: 같은 과목 열쇠 → 차례, same }, rmPlan): 그 학기 과목 추가의 남은 요건 과목(기본 순)은 이 과목부터(179판)
let reqOn = store.get("addReq", true) !== false; // 넓은 화면 둘러보기 선택칸에서 남은 요건 과목을 골랐다(처음은 고름. 다른 목록을 고르면 끔)
let reqOrder = store.get("reqOrder", "req") === "walk" ? "walk" : "req"; // 남은 요건 과목의 차례(기본 순 = 요건 순이 처음, 따로 기억. 11/17 사용자 '기본순 만들어주고')
// 수강한 과목은 다른 학기의 대표 시간표에서 온다(gradRecords): 지난 학기를 고치거나 가져오거나 다른 기기와 맞췄으면 다시 계산한다. 고치는 학기는 계획이라 넣지 않는다(추가할 때마다 목록이 비었다 차지 않게)
const reqTook = () => storedSems().filter((s) => s !== state.semester).sort().map((s) => `${s}:${(primaryOf(s)?.items || []).map((it) => `${it.course}.${it.no}`)}`);
const reqSig = () => [state.semester, state.courses.length, state.semesterMeta.updated || "", JSON.stringify(store.get(DEPT, null)), JSON.stringify(store.get(GRAD, null)), ...reqTook()].join("|");
/** 이 학기의 남은 요건 과목 자료(과목 목록·학기 학점 줄에 쓰는 값). 다 받았으면 바로, 아니면 받기 시작하고 null(받으면 과목 추가를 다시 그린다) */
function reqReady() {
  if (!deptOn() || !state.loaded || !deptSaved()) return null;
  const sig = reqSig();
  if (reqMemo.sig === sig) return reqMemo.data;
  if (reqBusy !== sig) {
    reqBusy = sig;
    reqCompute(sig).catch(() => null).then((data) => {
      if (reqBusy !== sig) return;
      reqBusy = "";
      reqMemo = { sig, data: data && data.sugg.length ? data : null };
      if (addActive() && !addQ.value.trim()) renderAdd();
    });
  }
  return null;
}
async function reqCompute(sig) {
  const sem = state.semester, courses = state.courses, v = deptSaved();
  const [base] = await Promise.all([gradBase(), catalogData()]);
  const [lo, hi] = base.index.cohorts || [2019, 2026];
  if (v.year < lo || v.year > hi) return null;
  const picks = await gradPicks(v, base);
  if (!picks || !picks[0].version) return null;
  const cur = termNow(await calendarData().catch(() => null));
  const own = (await gradRecords(cur)).records.filter((r) => r.term !== sem);
  const counted = picks.filter((p) => p.version);
  const same = R.buildSameCourse(base.courseMap, counted.map((p) => p.program));
  const evald = gradCount(v, base, counted, own, same, cur).plan;
  const sugg = R.suggestCourses(evald, courses.filter((c) => c.program === "학사" && c.sections.length), { sameCourse: same });
  const grades = own.some((r) => r.grade) ? R.gpa(own, { sameCourse: same, finalTerms: true }) : null; // 직전 두 학기는 학사 규정대로 재수강 전 성적도(update121)
  const main = counted[0];
  const who = { college: cat.programs[main.id].college || "", unit: main.program.unit || "", program: main.program.program || "", entryYear: v.year,
    gpaLastTwo: grades && grades.lastTwoRegular ? grades.lastTwoRegular.gpa : null };
  return { sig, sem, sugg, evald, common: base.common, who }; // evald: 줄 계산(작년 편람으로 짜기 previewPicks 가 줄마다 남은 양을 본다)
}
/** 남은 요건 과목 행: 차례는 rankSuggestions(기본 순(요건 순) | 덜 걷는 순, 이 시간표의 빈 자리 gapFit). 과목마다 이 시간표에 넣은 분반, 없으면 가장 덜 느는 분반, 없으면 첫 분반 */
function reqRows(req, t = curTt()) {
  const fit = state.campus ? gapFit(fitBase(t), req.sugg.map((x) => x.course), travelFor(state.mode), state.home, { levels: null }) : null;
  let ranked = R.rankSuggestions(req.sugg, fit, { order: reqOrder });
  // 기본 순이면 로드맵 첫 학기 과목부터(179판 '시간표 짜기로 연 과목 추가의 남은 요건 과목은 로드맵 첫 학기 과목부터'. 그 안은 로드맵 차례, 나머지는 그대로)
  const first = reqOrder === "req" && rmFirst && rmFirst.term === state.semester ? rmFirst : null;
  if (first) {
    const at = (x) => first.keys.get(first.same(x.course.id)) ?? Infinity;
    ranked = ranked.map((x, i) => [x, i]).sort((a, b) => (at(a[0]) === at(b[0]) ? a[1] - b[1] : at(a[0]) - at(b[0]))).map(([x]) => x);
  }
  return ranked.map((x) => {
    const c = x.course, it = t.items.find((y) => y.course === c.id);
    const s = (it && c.sections.find((y) => y.no === it.no)) || (x.fit && x.fit.section) || [...c.sections].sort(secOrder)[0];
    return { c, s, marks: NO_MARKS, sugg: x };
  });
}
/** 최근 검색어 칩. 목록이 그대로면 다시 만들지 않는다(키보드 초점이 칩에 있을 때 다시 그려 초점을 잃지 않게) */
function renderAddRecent(show) {
  $("add-recent").hidden = !show;
  const key = show ? JSON.stringify(recent) : "";
  if (key === addRecentDrawn) return;
  addRecentDrawn = key;
  $("add-recent-list").replaceChildren(...(show ? recent : []).map((text) => h("li", { class: "chip" },
    h("button", { type: "button", class: "chip-q", "data-q": text }, h("span", {}, text)),
    h("button", { type: "button", class: "chip-x", "data-del": text, "aria-label": `${text} 삭제` }, icon(I.x, 16)))));
}
const addFocused = () => document.activeElement === addQ || $("add-results").contains(document.activeElement);
function renderAdd({ more = false } = {}) {
  const raw = addQ.value, box = $("add-results"), list = $("add-list");
  const wide = splitAdd();
  $("add-clear").hidden = !raw;
  addQ.disabled = !state.loaded;
  addQ.placeholder = state.loading ? "불러오는 중" : "과목명, 교과목번호, 교수";
  if (!raw.trim() || !state.loaded) {
    const fromSearch = addLast !== "";
    addLast = "";
    clearTimeout(countTimer);
    stopFeed(list);
    list.replaceChildren();
    addData.clear();
    setAddPreview(null, { hover: true });
    $("add-empty").hidden = $("add-more").hidden = true;
    $("add-head").hidden = true;
    // 검색 전: 넓은 화면은 최근 검색어(있을 때만)와 과목 둘러보기(선택칸의 남은 요건 과목), 폰은 빈 검색창에 초점이 있을 때 최근 검색어와 그 아래 남은 요건 과목
    // (요건 자료가 있으면 초점이 없어도). 불러오는 중에는 두지 않는다
    const recentOn = state.loaded && recent.length > 0 && (wide || addFocused());
    const reqOnPhone = !wide && state.loaded && !!reqReady();
    box.hidden = !(recentOn || (wide && state.loaded) || reqOnPhone);
    renderAddRecent(recentOn);
    const redrawn = renderAddBrowse((wide && state.loaded) || reqOnPhone);
    if (fromSearch && wide && !box.hidden) box.scrollTop = redrawn ? 0 : addBrowseTop; // 검색을 지우면 둘러보던 자리로
    return;
  }
  const fresh = raw !== addLast;
  if (fresh && !addLast && !$("add-browse").hidden) addBrowseTop = box.scrollTop;
  renderAddRecent(false);
  renderAddBrowse(false);
  if (fresh) { addShown = RESULTS_STEP; addLast = raw; }
  const found = findCourses(raw), hits = addSections(found.hits);
  const rows = addOrder === "walk" ? byFit(hits) : hits; // 덜 걷는 순은 더 보기 전의 결과 전체에 건다(128판)
  if (addOrder !== "walk") rowFits(hits);
  addData.clear();
  for (const d of rows) addData.set(d.s.key, d);
  if (fresh) setAddPreview(null, { hover: true });
  box.hidden = false;
  $("add-empty").hidden = rows.length > 0;
  // 목록 머리: 왼쪽 '분반 23'(아직 안 보인 행까지), 오른쪽 차례
  $("add-head").hidden = !rows.length;
  $("add-count").textContent = `분반 ${rows.length.toLocaleString("ko-KR")}`;
  $("add-order").value = addOrder;
  fitSelect($("add-order"));
  if (wide) {
    if (fresh && box.scrollTop) box.scrollTop = 0;
    feedList(list, rows, addRow);
    $("add-more").hidden = true;
  } else {
    const before = more ? list.children.length : 0;
    stopFeed(list);
    setKids(list, rows.slice(0, addShown).map(addRow));
    $("add-more").hidden = rows.length <= addShown;
    if (more) { list.children[before]?.querySelector("button")?.focus(); return; }
  }
  if (feedKeep) return;
  clearTimeout(countTimer);
  countTimer = setTimeout(() => announce(rows.length ? `분반 ${rows.length.toLocaleString("ko-KR")}개` : "검색 결과 없음"), 500);
}
addQ.addEventListener("input", () => renderAdd());
addQ.addEventListener("focus", () => { if (!addQ.value.trim()) renderAdd(); });
addQ.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  if (state.loaded && addData.size) saveRecent(addQ.value);
  // 마우스 기기는 첫 행으로(이어서 방향키·Enter), 폰은 화상 키보드만 닫는다
  const first = finePointer.matches && $("add-list").querySelector(".btn-add");
  if (first) first.focus(); else addQ.blur();
});
// 폰 시트: 빈 검색창에서 초점이 나가면 최근 검색어를 내린다(누른 자리가 밀리지 않게 조금 뒤에)
for (const el of [addQ, $("add-results")]) {
  el.addEventListener("focusout", () => setTimeout(() => { if (addSheet.open && !twoPane.matches && !addQ.value.trim() && !addFocused()) renderAdd(); }, 250));
}
$("add-clear").addEventListener("click", () => { addQ.value = ""; renderAdd(); addQ.focus(); });
// 검색창에 초점이 있는 동안 결과의 버튼(추가·바꾸기·최근 검색어·지우기·더 보기)을 눌러도 초점은 검색창에 둔다: 폰에서 화상 키보드가 내려가며 시트가 움직여
// 첫 누름이 버튼에 닿지 않고 키보드만 닫혔다(11/20 사용자 '담기 눌러도 키보드 안 내려가게 유지되고 한번에 담기도록'. 탐색 검색 결과와 같은 방법)
for (const el of [$("add-results"), $("add-clear"), addSheet.querySelector("[data-close]")]) {
  el.addEventListener("mousedown", (e) => { if (document.activeElement === addQ && e.target.closest("button")) e.preventDefault(); });
}
$("add-more").addEventListener("click", () => { addShown += RESULTS_STEP; renderAdd({ more: true }); });
// 최근 검색어 모두 지우기(디자인 78판: 탐색 입력 화면과 같은 모양·자리. 탐색과 같이 쓰는 목록이라 둘 다 빈다). 키보드로 눌렀으면 초점은 검색창으로
$("add-recent-clear").addEventListener("click", (e) => {
  const had = keptFocus(e, e.currentTarget);
  setRecent([]);
  renderAdd();
  if (!$("recent").hidden) renderIdle(true); // 탐색 입력 화면에 그려 둔 최근 검색어도
  if (had) addQ.focus({ preventScroll: true });
});
$("add-recent-list").addEventListener("click", (e) => {
  const del = e.target.closest("[data-del]");
  if (del) {
    const had = keptFocus(e, del), i = recent.indexOf(del.dataset.del);
    setRecent(recent.filter((x) => x !== del.dataset.del));
    renderAdd();
    if (!$("recent").hidden) renderIdle(true);
    if (had) ($("add-recent-list").querySelectorAll(".chip-q")[Math.min(i, recent.length - 1)] || addQ).focus({ preventScroll: true });
    return;
  }
  const b = e.target.closest("[data-q]");
  if (!b) return;
  const had = keptFocus(e, b);
  addQ.value = b.dataset.q;
  saveRecent(b.dataset.q);
  renderAdd();
  if (had) addQ.focus({ preventScroll: true });
});
// 둘러보기 목록을 바꿨다: 탐색의 둘러보기도 같이 바뀐다(고른 목록을 함께 기억). 새 목록을 맨 위부터(선택칸이 위로 지나갔으면 선택칸 바로 아래부터) 보이고 분반 수를 읽는다
$("add-browse-select").addEventListener("change", (e) => {
  reqOn = e.target.value === "@req"; // 남은 요건 과목(124판)은 이 칸에만 있다
  store.set("addReq", reqOn);
  if (!reqOn) { browseKey = e.target.value; store.set("browse", browseKey); }
  renderAddBrowse(true);
  if (!reqOn && !$("browse").hidden) renderBrowse(true); // 탐색 탭에 그려 둔 둘러보기도(돌아가면 바뀐 목록. 탭을 바꿀 때는 다시 그리지 않는다)
  const box = $("add-results"), top = $("add-browse").getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
  if (box.scrollTop > top) box.scrollTop = top;
  setAddPreview(null, { hover: true });
  announce($("add-browse-order").dataset.kind === "req" ? `남은 요건 과목 ${addBrowse.size.toLocaleString("ko-KR")}개` : `분반 ${addBrowse.size.toLocaleString("ko-KR")}개`);
});
// 차례 선택칸(128판): 검색 결과와 둘러보기가 한 값. 바꾸면 그 목록을 처음부터 그 차례로
for (const id of ["add-order", "add-browse-order"]) {
  $(id).addEventListener("change", (e) => {
    if (e.target.dataset.kind === "req") { // 남은 요건 과목의 차례(기본 순 | 덜 걷는 순, 따로 기억)
      reqOrder = e.target.value === "walk" ? "walk" : "req";
      store.set("reqOrder", reqOrder);
      renderAddBrowse(true);
      const box = $("add-results"), top = $("add-browse").getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
      if (box.scrollTop > top) box.scrollTop = top;
      announce(reqOrder === "walk" ? "덜 걷는 순" : "기본 순");
      setAddPreview(null, { hover: true });
      return;
    }
    addOrder = e.target.value === "walk" ? "walk" : "rel";
    store.set("addOrder", addOrder);
    if (id === "add-order") {
      addLast = ""; // 같은 검색어도 처음부터(더 보기 수도)
      renderAdd();
      $("add-results").scrollTop = 0;
      announce(addOrder === "walk" ? "덜 걷는 순" : "관련도 순");
    } else {
      renderAddBrowse(true);
      const box = $("add-results"), top = $("add-browse").getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
      if (box.scrollTop > top) box.scrollTop = top;
      announce(addOrder === "walk" ? "덜 걷는 순" : "기본 순");
    }
    setAddPreview(null, { hover: true });
  });
}
for (const list of addLists()) {
  list.addEventListener("click", (e) => {
    const b = e.target.closest(".btn-add[data-sec]"), d = b && addOf(b.dataset.sec);
    if (d && state.byId.has(d.c.id)) toggleAddSection(d);
  });
}
/** 분반 행을 눌렀다: 넣은 분반이면 빼고(되돌리기 스낵바), 아니면 넣는다(같은 과목의 다른 분반은 바꿔 넣고, 겹친 항목은 빼고 넣은 뒤 되돌리기).
 *  폰의 시트에서 넣었으면 그 칸이 시트에 가려 있을 때 시간표를 그 시각으로 스크롤한다(revealAdded) */
function toggleAddSection(d) {
  const { c, s } = d, { kind, it } = addState(d);
  if (kind === "on") {
    dropItem(T.itemKey(it));
    return;
  }
  const r = placeItem(T.sectionItem(c, s));
  if (!r) return;
  if (addQ.value.trim()) saveRecent(addQ.value);
  mineChanged();
  revealAdded(r.added, r.restore);
  announce(`${c.name} ${kind === "swap" ? "분반을 바꿨어요" : "넣었어요"}`);
  if (r.removed) showSnackbar("겹치는 과목을 뺐어요", "되돌리기", () => undoReplace(r.tid, r.added, r.restore));
}
// 격자 미리 보기(넓은 화면): 나중에 한 쪽을 따른다. 마우스를 움직이면 그 밑의 행, 키보드로 행을 옮기면(초점) 그 행. 마우스가 멈춰 있는 동안 키보드로 목록이
// 스크롤돼 밑의 행이 바뀌어도(브라우저가 보내는 가짜 마우스 이벤트) 따라가지 않는다
let addPtr = ""; // 마지막 마우스 자리
function setAddPreview(d, { hover = false } = {}) {
  if (hover) addHover = d;
  const a = document.activeElement, focused = a && addLists().some((l) => l.contains(a)) ? addOf(a.dataset.sec || "") : null;
  const next = addHover || focused || null;
  if (next === addPreview) return;
  addPreview = next;
  if (screen === "add" && splitAdd()) requestAnimationFrame(renderWeekNow);
}
for (const list of addLists()) {
  list.addEventListener("mousemove", (e) => {
    const at = `${e.screenX},${e.screenY}`;
    if (!finePointer.matches || at === addPtr) return;
    addPtr = at;
    const li = e.target.closest(".add-sec");
    setAddPreview(li ? addOf(li.dataset.key) : null, { hover: true });
  });
  list.addEventListener("mouseleave", () => { addPtr = ""; setAddPreview(null, { hover: true }); });
  list.addEventListener("focusin", () => setAddPreview(null, { hover: true }));
  list.addEventListener("focusout", () => setTimeout(() => setAddPreview(addHover), 0));
}
listKeys(addQ, $("add-results"), ".btn-add");

// ---- 폰의 과목 추가 시트(디자인 규칙 '과목 추가'의 폰, 679px까지): 따로 화면 대신 내 시간표 위에 아래에서 반쯤(55%) 올라오는 시트. 손잡이를 끌어 올리면 90%,
// 거기서 내리면 55%, 55%에서 내리면 닫힌다. 머리는 손잡이·'과목 추가'·'닫기'(넣은 것은 바로 저장된다). 모달 dialog 라 키보드·스크린리더의 초점은 시트 안에 머물고
// 시트 밖 시간표는 누를 수 없다(::backdrop 이 받는다. 바깥 누르기로 닫지 않는다: 시트 밖은 시간표를 스크롤하는 자리). 바탕을 덮지 않고 뒤 화면 스크롤을 막지 않아서
// (style.css) 시트 밖을 끌거나 휠을 굴리면 시간표가 스크롤된다. 시트라서 기록에 남기지 않고 닫기·뒤로 가기(Esc, 안드로이드 뒤로 = cancel)·아래로 끌기로 닫힌다.
// 폭이 바뀌면 옮겨 간다: 넓은 화면에서 연 칸(화면 'add', 기록에 남는다)이 폰 폭이 되면 그 기록 그대로 이 시트를 띄우고(닫으면 그 기록을 거둔다), 폰의 시트가 넓은
// 화면이 되면 시트를 닫고 그 칸을 연다(go). 검색어와 초점은 옮겨 간다
let keepAddQ = false, addRefocus = null, addConverting = false, addReveal = null; // addReveal: 키보드가 떠 있는 동안 넣은 것(내려가면 그 자리로 스크롤)
/** 내 시간표의 '과목 추가': 넓은 화면은 오른쪽 칸(화면), 폰은 시트 */
function openAdd(opener) {
  if (splitAdd()) go("add");
  else openAddSheet(opener);
}
/** keep: 넓은 화면의 칸에서 옮겨 왔다(검색어와 스크롤 자리를 둔다) */
function openAddSheet(opener, { keep = false } = {}) {
  if (addSheet.open) return;
  if (!keep) addQ.value = ""; // 검색어는 탐색과 따로 두고 열 때 비운다
  addSheet.classList.remove("is-full", "is-kb");
  addSheet.style.height = "";
  placeAdd();
  openSheet(addSheet, opener);
  renderAdd();
  snackHome();
  if (finePointer.matches && !addQ.disabled) addQ.focus({ preventScroll: true }); // 마우스 기기는 바로 검색창(누른 까닭이 찾기라), 터치 기기는 제목(화상 키보드를 바로 올리지 않는다)
  // 시트 위로 시간표 윗부분이 보이게(항목 목록 아래의 '과목 추가'를 누를 때는 격자가 위로 지나가 있다)
  if (!keep) window.scrollTo({ top: 0, behavior: reduceMotion.matches ? "auto" : "smooth" });
}
addSheet.addEventListener("close", () => {
  if (addSheet.open) return; // 닫힌 뒤 바로 다시 열었다(기록을 오가며)
  addSheet.classList.remove("is-full", "is-kb");
  addSheet.style.height = "";
  addReveal = null;
  snackHome(); // 시트 안에 옮겨 둔 스낵바를 제자리로(보이던 것은 그대로 보인다)
  if (addConverting) { addConverting = false; return; } // 넓은 화면의 칸으로 옮겨 갔다(검색어·초점은 그 칸에서 그대로)
  addQ.value = ""; // 닫으면 검색어를 비운다
  renderAdd();
  maybeAskNotify(); // 과목을 넣고 과목 추가를 닫았다(폰 알림 권한, 129판)
  if (screen === "add" && history.state && history.state.view === "add") back(); // 넓은 화면에서 연 칸이 폰 폭이라 시트였다: 그 기록을 거둔다
});
// 손잡이(붙은 머리)를 끈다. 55%에서 올리면 90%(손가락을 따라 높이가 는다), 90%에서 내리면 55%, 55%에서 내리면 닫힌다(손가락을 따라 내려간다).
// 놓을 때 가운데(72.5%)를 넘었거나 빠르게 튕겼으면 그쪽으로. 화상 키보드가 떠 있는 동안은 내려 끌면 키보드만 내린다(시트는 연 높이로 돌아간다)
{
  const head = addSheet.querySelector(".sheet-head");
  let y0 = null, t0 = 0, dy = 0, dragging = false, pid = null, h0 = 0, half = 0, full = 0, wasFull = false, kb = false;
  head.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    kb = addSheet.classList.contains("is-kb");
    wasFull = addSheet.classList.contains("is-full");
    h0 = addSheet.getBoundingClientRect().height;
    half = (h0 / (wasFull ? 0.9 : 0.55)) * 0.55;
    full = (h0 / (wasFull ? 0.9 : 0.55)) * 0.9;
    y0 = e.clientY; t0 = e.timeStamp; dy = 0; dragging = false; pid = e.pointerId;
  });
  head.addEventListener("pointermove", (e) => {
    if (y0 === null || e.pointerId !== pid) return;
    dy = e.clientY - y0;
    if (!dragging && Math.abs(dy) > 8) { dragging = true; head.setPointerCapture(pid); }
    if (!dragging) return;
    if (kb) { addSheet.style.transform = `translateY(${Math.max(0, dy)}px)`; return; }
    const want = h0 - dy;
    addSheet.style.height = `${Math.round(Math.min(full, Math.max(half, want)))}px`;
    addSheet.style.transform = want < half ? `translateY(${Math.round(half - want)}px)` : "";
  });
  const end = (e) => {
    if (y0 === null || e.pointerId !== pid) return;
    y0 = null;
    if (!dragging) return;
    const speed = dy / Math.max(1, e.timeStamp - t0); // 아래로 +
    if (kb) {
      if (dy > 48 && typingField(document.activeElement)) document.activeElement.blur();
      settleAdd(addSheet.classList.contains("is-full"));
      return;
    }
    const want = h0 - dy, mid = (half + full) / 2;
    const to = wasFull
      ? (want < half - 96 ? "close" : want < mid || (dy > 32 && speed > 0.5) ? "half" : "full")
      : (want > mid || (dy < -32 && speed < -0.5) ? "full" : dy > 96 || (dy > 32 && speed > 0.5) ? "close" : "half");
    if (to === "close") closeSheet(addSheet);
    else settleAdd(to === "full");
  };
  head.addEventListener("pointerup", end);
  head.addEventListener("pointercancel", end);
}
/** 끌기를 놓았다: 55%나 90%로 200ms 에 자리 잡는다(ease-standard 감속. 동작 줄이기에서는 바로) */
function settleAdd(full) {
  const from = { height: `${addSheet.getBoundingClientRect().height}px`, transform: addSheet.style.transform || "translateY(0)" };
  addSheet.classList.toggle("is-full", full);
  addSheet.style.height = addSheet.style.transform = "";
  if (reduceMotion.matches || !addSheet.animate) return;
  addSheet.animate([from, { height: `${addSheet.getBoundingClientRect().height}px`, transform: "translateY(0)" }], { duration: 200, easing: "cubic-bezier(0.2, 0, 0, 1)" });
}
/** 화상 키보드: 시트 안 검색창에 초점이 있고 키보드가 떠 있으면 시트(과목 추가, 긴 과목 바꾸기 227판)가 키보드 위의 보이는 높이를 다 쓴다(결과가 보이게. 과목 추가는 그동안 시간표를
 *  가린다). 내려가면 연 높이로. 키보드는 updateTyping 과 같게 판단한다(보이는 높이가 120px 넘게 줄었다). 브라우저는 visual viewport 만 줄고(iOS 는 그 안에서 화면을 밀어 올리기도 한다)
 *  앱 껍데기는 창이 준다: 어느 쪽이든 보이는 자리(offsetTop, height)에 맞춘다 */
function fitKbSheets() {
  const a = document.activeElement;
  for (const d of [addSheet, $("rm-swap")]) {
    if (!d.open) continue;
    const kb = !!vv && coarsePointer.matches && d.contains(a) && typingField(a) && fullH - viewH() > 120;
    if (kb) {
      // 앱에서는 창이 줄 때 보이는 높이가 키보드만큼 한 번 더 줄었다가 돌아온다(914 → 242 → 578). 그대로 따르면 시트가 잠깐 짧아져 뒤의 시간표가 비친다(QA 12/17): 창이 줄었으면 창에 맞춘다
      const own = fullH - window.innerHeight > 120;
      d.style.setProperty("--kb-top", `${own ? 0 : Math.round(vv.offsetTop)}px`);
      d.style.setProperty("--kb-h", `${own ? window.innerHeight : Math.round(vv.height)}px`);
    }
    d.classList.toggle("is-kb", kb);
    // 키보드가 떠 있는 동안(시간표를 가렸다) 넣은 것은 내려간 뒤 그 자리로(iOS 는 행을 눌러도 검색창에서 초점이 떠나지 않아 키보드가 그대로다)
    if (d === addSheet && !kb && addReveal) { const r = addReveal; addReveal = null; requestAnimationFrame(() => revealAdded(r.key, r.removed)); }
  }
}
/**
 * 폰 시트에서 분반을 넣거나 바꿨다(겹쳐서 다른 항목을 뺀 때도): 그 칸이 시트에 가려 있으면(위로 지나가 있어도) 시트 위로 보이는 시간표를 그 시각으로 스크롤한다
 * (10/23 사용자: "겹치는 거 나올 때마다 시간표를 그 위치로 스크롤". 겹치지 않아도 가려 있으면 넣은 것이 안 보여서 같게 했다. 디자인 규칙 '과목 추가').
 * 넣은 칸의 위 끝(수업이 여럿이면 가장 이른 것)을 시트 위 영역의 위쪽에 두고, 뺀 칸이 있으면 그 자리도 같이 들어오게(다 못 담으면 넣은 칸 먼저).
 * 위 끝에서 한 시간(짧은 칸은 칸 전체)이 이미 보이면 움직이지 않는다. 부드럽게, 동작 줄이기에서는 바로. 시트를 거의 다 올렸으면 하지 않고, 키보드가 떠 있으면(시간표를 가렸다) 내려간 뒤에 한다
 */
function revealAdded(key, removed) {
  if (addSheet.open && addSheet.classList.contains("is-kb")) { addReveal = { key, removed }; return; }
  if (!addSheet.open || !wkGeom) return;
  const wk = $("wk"), body = wk.querySelector(".wk-body");
  const cells = [...wk.querySelectorAll("[data-key]")].filter((b) => b.dataset.key === key), rects = cells.map((b) => b.getBoundingClientRect());
  if (!body || !rects.length) return;
  const first = rects.reduce((a, b) => (b.top < a.top ? b : a));
  const need = Math.min(first.height, wkGeom.hourPx);
  const lo = Math.max(0, $("view-mine").querySelector(".topbar").getBoundingClientRect().bottom) + 8;
  const hi = addSheet.getBoundingClientRect().top - 8;
  if (hi - lo < need) return;
  const go = (by) => window.scrollTo({ top: Math.max(0, Math.round(window.scrollY + by)), behavior: reduceMotion.matches ? "auto" : "smooth" });
  if (cells[0].classList.contains("wk-un")) { // 시간이 없는 분반은 표 아래의 줄이다: 그 줄의 아래 끝을 시트 바로 위에(234판)
    if (first.top < lo || first.bottom > hi) go(first.bottom - hi);
    return;
  }
  if (first.top >= lo && first.top + need <= hi) return;
  const b = body.getBoundingClientRect();
  const yOf = (min) => Math.min(b.bottom, b.top + ((min - wkGeom.h0 * 60) / 60) * wkGeom.hourPx);
  const gone = removed.flatMap((it) => (it.custom ? it.meetings : it.own || it.base || []).map((m) => yOf(m[1])));
  const from = Math.min(first.top, ...gone), to = Math.max(first.top, ...gone) + need;
  go((to - from <= hi - lo ? from : first.top) - lo);
}

/**
 * 검색 결과를 방향키로(10/23 사용자: "검색하고 나서 방향키로 안 움직여짐"): 검색창에서 ↓ 는 첫 행, 행에서 ↓·↑ 는 다음·앞 행(첫 행에서 ↑ 는 검색창), Home·End 는 처음·끝 행,
 * Esc 는 검색창. 행에서 글자나 지우기를 누르면 검색창으로 가서 이어 친다. 넓은 화면은 행이 이어 붙으므로 끝 가까이 가면 더 그려진다(feedList).
 * 행은 그 행의 버튼(sel)이다(탐색은 담기, 과목 추가는 추가, 과목 바꾸기는 줄 전체). 검색창이 숨어 있으면(짧은 과목 바꾸기 목록) 아무것도 하지 않는다: Esc 는 시트를 닫아야 한다
 */
function listKeys(input, box, sel) {
  const rows = () => [...box.querySelectorAll(sel)].filter((el) => el.getClientRects().length);
  input.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowDown" || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
    const first = rows()[0];
    if (!first) return;
    e.preventDefault();
    first.focus();
  });
  box.addEventListener("keydown", (e) => {
    const cur = e.target.closest && e.target.closest(sel);
    if (!cur || e.altKey || e.ctrlKey || e.metaKey || !input.getClientRects().length) return;
    const all = rows(), i = all.indexOf(cur);
    let next;
    if (e.key === "ArrowDown") next = all[i + 1];
    else if (e.key === "ArrowUp") next = i > 0 ? all[i - 1] : input;
    else if (e.key === "Home") next = all[0];
    else if (e.key === "End") next = all[all.length - 1];
    else if (e.key === "Escape") next = input;
    else if ((e.key.length === 1 && e.key !== " ") || e.key === "Backspace") { input.focus(); return; }
    else return;
    e.preventDefault();
    next?.focus();
  });
}

// ---- 후보 카드의 저장하기: 이름을 묻지 않고 새 시간표 '시간표 n'으로 저장하고 '✓ 저장됨'. 다시 누르면 지우고 되돌리기 스낵바.
// 같은 시간·건물 분반은 함께 남겨 항목 시트의 다른 분반 맨 위에(T.itemsFromRanked 의 alts). 저장한 시간표가 내 시간표 탭에서 보는 시간표가 된다
const meetSig = (it) => sigOf((it.custom ? it.meetings : it.own || it.base).map(meetOf));
const itemsSig = (items) => items.map((it) => `${T.itemKey(it)}=${meetSig(it)}`).sort().join("|");
function savedFor(ev) {
  if (!savedIndex) {
    savedIndex = new Map();
    for (const t of shownTts()) if (!t.items.some((it) => it.custom) && !savedIndex.has(itemsSig(t.items))) savedIndex.set(itemsSig(t.items), t);
  }
  return savedIndex.get(itemsSig(T.itemsFromRanked(ev, state.byId))) || null;
}
function setSaveButton(b, ev, i) {
  const saved = state.loaded && !!savedFor(ev);
  const box = b.parentElement;
  if (box && mine.list.length < T.PER_SEMESTER_MAX && box.querySelector(".error-line")) { // 50개 아래가 됐다(지웠다): 오류 줄을 거둔다(디자인 67판)
    box.querySelector(".error-line").remove();
    b.removeAttribute("aria-describedby");
  }
  b.classList.toggle("is-saved", saved);
  b.setAttribute("aria-label", `${i + 1}위 시간표 ${saved ? "저장됨" : "저장하기"}`);
  b.replaceChildren(...(saved ? [icon(I.check, 20), "저장됨"] : ["저장하기"]));
}
/** 후보 카드의 저장 버튼을 지금 목록에 맞춘다(지우기·되돌리기 뒤) */
function syncSaves() {
  if (screen !== "result" || !state.result) return;
  for (const b of document.querySelectorAll("#ranks [data-save]")) setSaveButton(b, state.result.ranked[Number(b.dataset.save)], Number(b.dataset.save));
}
function toggleSave(i, b) {
  const R = state.result, ev = R && R.ranked[i];
  if (!ev || !state.loaded) return;
  const found = savedFor(ev);
  if (found) { deleteTt(found); setSaveButton(b, ev, i); return; }
  const t = T.createTimetable(mine.list, mine.sem, { source: "search", from: { home: R.home, mode: R.mode }, items: T.itemsFromRanked(ev, state.byId) });
  const box = b.parentElement;
  box.querySelector(".error-line")?.remove();
  if (!t) {
    box.prepend(h("p", { class: "error-line", id: `save-err-${i}` }, FULL_TEXT));
    b.setAttribute("aria-describedby", `save-err-${i}`);
    announce(FULL_TEXT, "alert");
    return;
  }
  b.removeAttribute("aria-describedby");
  if (mine.id !== t.id && tab !== "mine") stacks.mine.length = 1;
  putTt(t);
  setSaveButton(b, ev, i);
  announce(`${t.title}에 저장했어요`);
}

/**
 * 수강편람 링크(과목·항목·과목 추가 시트의 강의평 옆, 법무 10/22). 과목마다 여는 주소가 없어(수강신청 사이트의 강의계획서·검색 주소는 바로 열면 첫 화면으로
 * 돌아간다. 백엔드 10/22) 수강편람 누리집을 연다. 기기 브라우저로(강의평처럼 data-browser="system", 법무). 교과목번호는 시트 머리, 강좌번호는 분반 행에 있다
 */
const catalogUrl = () => CATALOG_URL;
function setCatalogLink(a, courseId, no) {
  const url = catalogUrl(courseId, no);
  a.hidden = !url;
  if (url) a.href = url; else a.removeAttribute("href");
}

// ---------------------------------------------------------------- 정보 화면, 자료 출처, 오픈소스 라이선스

/** 웹에서 '홈 화면에 추가' 를 안내할 곳인가: 아이폰과 아이패드의 브라우저 탭. navigator.standalone 은 Safari 뿐 아니라 이 두 기기의 모든 브라우저 탭에서 false 라서, 다른 앱 안에서 연 브라우저도 들어간다.
 *  정보의 줄은 아이폰 앱이 열린 뒤에도 아이폰에 둔다: 앱은 대한민국 App Store 에만 있어서 나라가 다른 Apple 계정으로는 받을 수 없다(디자인 263판) */
function isSafariTab() {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return SHELL === "web" && ios && navigator.standalone === false;
}
/** 한동안 쓰지 않으면 사이트의 저장 정보를 모두 지우는 브라우저로 열었나(디자인 264판). Mac 의 Safari 와, 아이폰과 아이패드의 모든 브라우저다: 지우는 것은 WebKit 의 추적 방지(ITP)이고
 *  (https://webkit.org/tracking-prevention/), 아이폰과 아이패드에서는 Safari 가 아닌 브라우저도 이것을 기본으로 쓴다(https://webkit.org/blog/10882/app-bound-domains/).
 *  홈 화면이나 Dock 에 추가해 연 웹은 SHELL 이 pwa 라 빠진다. 아이패드는 Mac 이름으로 오기도 해서 터치로 알고, 터치가 없는 Mac 에서는 Safari 만 이름이 'Version/… Safari/…' 로 끝난다 */
function safariWipes() {
  const ua = navigator.userAgent;
  return SHELL === "web" && (/iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && (navigator.maxTouchPoints > 1 || / Version\/[\d.]+ Safari\/[\d.]+$/.test(ua))));
}

// ---- 이벤트 테마(디자인 규칙 '이벤트 테마'): 정해 둔 기간에 저절로 켜진다. 한 벌뿐이라 기기가 다크여도 같은 모습이다.
// [값, 이름, 시작 MM-DD, 끝 MM-DD(그날까지, 기기 날짜), 상태 바 색 = style.css 의 그 테마 --bg, 스토어 앱의 시스템 바 글자("DARK" = 짙은 바탕 위 밝은 글자, "LIGHT" = 그 반대),
// 테마 탭 카드의 고를 수 있는 때]. 크리스마스는 12월 한 달(10/23 사용자: "12월 한 달". 그전에는 25일까지).
// 기간은 한 해 안에 두고(해를 넘기지 않는다) 서로 겹치지 않게 한다. index.html 머리의 스크립트가 같은 판단으로 그리기 전에 먼저 건다(테마를 더하면 거기도 고친다)
// 카드 아랫줄은 11/16 사용자: '12월 한 달' → '12월에 이용 가능한 테마예요'(이 줄은 한 줄 그대로: tests/test_widgets.py 가 정규식으로 읽는다)
const THEMES = [["xmas", "크리스마스", "12-01", "12-31", "#103924", "DARK", "12월에 이용 가능한 테마예요"]];
const BASE_BAR = ["#eef0ff", "#16171b"]; // 기본 테마의 상태 바 색(라이트, 다크)
/** 개발 서버: http 의 내 컴퓨터(localhost·127.x·[::1]·*.localhost)나 같은 와이파이의 사설 주소(192.168.x·10.x·172.16~31.x. 실제 폰으로 시험할 때).
 *  배포한 웹(https)과 스토어 앱(https://localhost, capacitor://localhost)은 아니다 */
const devHost = () => location.protocol === "http:" && /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$|\.localhost$/.test(location.hostname);
/** 지금 켤 이벤트 테마(없으면 null). event 는 돌아가기와 물어본 것을 기억하는 이름이다: 해마다 달라서('xmas-2026') 그 해 그 테마에만 남는다.
 *  시험용 주소(?theme=xmas)는 개발 서버에서만 기간 밖에서도 켜고, 그때 고른 것이 실제 기간에 남지 않게 따로 기억한다('xmas-test').
 *  배포한 웹·스토어 앱은 주소로 켜지 않는다(10/23 밤 사용자: 링크로 넣으면 날짜와 상관없이 테마가 보이는 문제. index.html 머리의 스크립트도 같다).
 *  웹의 개발자 메뉴에서 고른 테마(ttw.devTheme, 10/24 사용자: 개발자 메뉴는 "테마라던지 이런 거 제한 없고")도 시험용 주소와 같다. 스토어 앱은 보지 않는다 */
function seasonTheme(now = new Date()) {
  const test = (devHost() ? new URLSearchParams(location.search).get("theme") : null) || (IN_APP ? null : store.get("devTheme", null));
  const md = `${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const forced = THEMES.find(([id]) => id === test);
  const t = forced || THEMES.find(([, , from, to]) => md >= from && md <= to);
  return t ? { id: t[0], name: t[1], event: `${t[0]}-${forced ? "test" : now.getFullYear()}`, bar: t[4], bars: t[5] } : null;
}
let season = seasonTheme();
const themeOn = () => !!season && store.get("themeOff", "") !== season.event;
// ---- 라이트·다크(10/23 밤 사용자: "테마에서 기본(기기설정), 라이트, 다크 모두 따로 만들어줘"): 테마 탭에서 고른다. [값, 이름, 카드 아랫줄].
// 고른 것은 ttw.scheme("light"·"dark", 기본은 지운다). 그린 모습은 html 의 data-scheme(light·dark)이고 style.css 의 다크 값이 거기에 걸린다.
// index.html 머리의 스크립트가 같은 판단으로 그리기 전에 먼저 건다. 이벤트 테마가 켜져 있는 동안은 그 테마의 한 벌이고, 끄면(기간이 끝나면) 고른 것으로 돌아간다
const SCHEMES = [["system", "기본", "기기 설정"], ["light", "라이트"], ["dark", "다크"]];
const SYSTEM_DARK = matchMedia("(prefers-color-scheme: dark)");
let scheme = ((v) => (SCHEMES.some(([id]) => id === v) ? v : "system"))(store.get("scheme", "system"));
/** 이벤트 테마가 아닐 때 다크로 그리나: 다크를 골랐거나, 기본(기기 설정)이고 기기가 다크 */
const darkNow = () => scheme === "dark" || (scheme === "system" && SYSTEM_DARK.matches);
let themedBars = false; // 스토어 앱의 시스템 바 글자색을 테마·고른 라이트·다크에 맞춰 바꿔 두었는지
let pageColor = BASE_BAR[0]; // 지금 바탕색(#RRGGBB)
/** 스토어 앱의 키보드 자리 색: 키보드가 올라오는 동안 그 자리에 앱 창의 바탕이 보인다. 시작 화면 색으로 두면 크리스마스에서 그만큼만 밝게 깔린다(사용자 12/16). 내려가는 동안은 style.css 의 is-typing 바탕이 맡는다.
 *  화면 맨 아래에 닿는 면에 맞춘다: 폰의 바닥 시트가 열려 있으면 시트 색, 아니면 바탕색. setStyle 이 창 바탕을 되돌리니 늘 그 뒤에 부른다. 이 함수가 없는 옛 앱에서는 아무 일도 없다 */
function paintBackdrop() {
  const app = IN_APP && window.TTW_APP;
  if (!app || !app.setBackdrop) return;
  const low = matchMedia("(max-width: 37.4375em)").matches && document.querySelector("dialog.sheet:not(.ask)[open]");
  const rgb = low ? (getComputedStyle(low).backgroundColor.match(/^rgb\((\d+), (\d+), (\d+)\)$/) || []).slice(1) : [];
  app.setBackdrop(rgb.length ? `#${rgb.map((v) => Number(v).toString(16).padStart(2, "0")).join("")}` : pageColor);
}
function applyTheme(on) {
  const t = on ? season : null, root = document.documentElement, dark = darkNow(), forced = scheme !== "system";
  const wasXmas = root.dataset.theme === "xmas";
  if (t) root.dataset.theme = t.id; else delete root.dataset.theme;
  // 크리스마스가 켜지고 꺼지면 칸 색을 정하는 법이 바뀐다(트리 자리, 157판): 내 시간표·친구 시간표를 다시 그린다(켜는 중에는 다음 차례에)
  if (wasXmas !== (root.dataset.theme === "xmas")) setTimeout(treeRedraw, 0);
  root.dataset.scheme = dark ? "dark" : "light";
  $("ta-to").setAttribute("class", dark ? "look-dark" : "look-light"); // '돌아갈까요?' 카드의 그림(#theme-ask): 앞의 폰은 돌아갈 테마의 색(238판)
  // 상태 바 색: 이벤트 테마는 그 색, 라이트·다크를 골랐으면 그 색(meta 의 media 와 상관없이 둘 다), 기본이면 meta 의 media(기기 설정)대로
  const metas = document.querySelectorAll('meta[name="theme-color"]');
  const bar = t ? t.bar : forced ? BASE_BAR[dark ? 1 : 0] : null;
  if (metas[0]) metas[0].content = bar || BASE_BAR[0];
  if (metas[1]) metas[1].content = bar || BASE_BAR[1];
  const cs = document.querySelector('meta[name="color-scheme"]');
  if (cs) cs.content = forced ? (dark ? "dark" : "light") : "light dark";
  // 스토어 앱은 화면을 상태 바 밑까지 그린다. 상태 바의 시계·아이콘이 바탕 위에서 보이게 글자색을 맞추고(테마, 고른 라이트·다크), 기본이면 기기 설정대로 돌린다
  if (IN_APP && (t || forced || themedBars)) {
    themedBars = !!t || forced;
    try { capacitor.Plugins.SystemBars.setStyle({ style: t ? t.bars : forced ? (dark ? "DARK" : "LIGHT") : "DEFAULT" }).catch(() => null); } catch { /* 없으면 그대로 둔다 */ }
  }
  pageColor = bar || BASE_BAR[dark ? 1 : 0];
  paintBackdrop();
  mapColorCache = null; // 테마를 켜고 끄거나 라이트·다크가 바뀌면 지도 색도 바뀐다
  for (const mp of [maps.small, maps.full]) if (mp) mp.base.refresh();
  sleighSoon(); // 크리스마스 썰매 그림
  // 친구 사본에는 이 기기의 테마가 든다(update141 account.js friendLook): 보이는 테마가 바뀌면 조금 뒤에 다시 맞춰 올린다(로그인했을 때만. 켜는 중에는
  // 아래 let 들이 아직이라 다음 차례에 부른다)
  const look = t ? t.id : dark ? "dark" : "light";
  if (look !== lookShown) { const first = !lookShown; lookShown = look; if (!first) setTimeout(() => syncSoon(2000), 0); }
}
let lookShown = ""; // 친구 사본에 든 테마와 견줄 지금 테마(처음 켤 때는 로그인 뒤 맞추기가 이 값으로 올린다)
/** 크리스마스를 켜고 끈 뒤: 트리 자리를 쓰는 곳을 다시 그린다(내 시간표 격자·목록 점, 친구 시간표. 테마를 모르는 친구 사본은 내 테마) */
function treeRedraw() {
  mineChanged();
  if (frShown() && frView.terms) paintFriendTt();
}
/** 라이트·다크 고르기(테마 탭). 기간에 켜진 이벤트 테마는 끈다(돌아가기와 같다: 그 해에는 저절로 다시 켜지지 않는다) */
function setScheme(v) {
  scheme = v;
  if (v === "system") store.del("scheme"); else store.set("scheme", v);
  if (themeOn()) setTheme(false); else applyTheme(false);
}
// 기기 설정이 바뀌면 기본(기기 설정)일 때만 따라간다
SYSTEM_DARK.addEventListener("change", () => { if (scheme === "system") applyTheme(themeOn()); });
applyTheme(themeOn());
// 앱을 켜 둔 채 기간이 시작되거나 끝나도 보고 있는 동안에는 바꾸지 않는다. 다른 데 갔다가 돌아올 때(앱을 다시 열 때) 날짜를 다시 본다:
// 폰은 앱을 며칠씩 내려만 두기도 해서, 새로 켤 때만 보면 기간이 끝난 테마가 남는다
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  const now = seasonTheme();
  if ((now ? now.event : "") === (season ? season.event : "")) return;
  season = now;
  if ($("theme-ask").open) $("theme-ask").close(); // 지난 테마를 묻던 팝업은 거둔다
  applyTheme(themeOn());
  renderThemes(); // 테마 탭의 카드(기간이 바뀌면 크리스마스 카드가 켜지거나 흐려진다)
  setTimeout(launchNotices, 400); // 새 테마가 켜졌으면 켤 때처럼 차례대로 묻는다(themeDue). 기간이 끝났으면 물을 것이 없다
});
/** 켜거나 끈다(테마 탭, 묻는 팝업). 고른 것은 그 해 그 테마에만 남는다. 기간에 기본·라이트·다크를 고르면 '돌아가기'와 같다(그 해에는 저절로 다시 켜지지 않는다) */
function setTheme(on) {
  if (!season) return;
  if (on) store.del("themeOff"); else store.set("themeOff", season.event);
  store.set("themeAsked", season.event); // 스스로 골랐으면 다시 묻지 않는다
  applyTheme(on);
}
/** 이벤트 테마가 저절로 켜진 뒤 처음 들어왔을 때 한 번 묻는다: '기본 테마로 돌아갈까요?' [돌아가기] [닫기]. 첫 화면(켤 때 연 탭의 첫 화면: 입력 화면이나
 *  내 시간표) 위 가운데 팝업이다(10/23 사용자: "팝업". 디자인 75판). 시간표를 만들어 본 적이 없는 사람에게는 묻지 않는다(돌아갈 '원래'를 본 적이 없다).
 *  닫기·바깥 누르기·뒤로 가기는 그대로 둔다는 뜻이다. 테마 탭에 있으면 묻지 않는다(거기서 고른다).
 *  돌아갈 곳은 테마 탭에서 고른 것이라 제목도 그 이름이다(10/23 밤: '라이트 테마로 돌아갈까요?', '다크 테마로 돌아갈까요?') */
/** 켤 때 알림의 넷째(디자인 177판 켤 때 차례, launchNotices): 이벤트 테마 기간에 이 기기에서 그 해에 아직 안 물었고 시간표를 만든 적이 있을 때.
 *  공유받은 시간표를 열 때는 묻지 않는다(앱은 linkSeen). 시간표 탭이나 탐색 첫 화면에서만(다른 탭에 가 있으면 다음에 켤 때 묻는다).
 *  홈 화면 위젯으로 그 요일 지도나 수업의 항목 시트를 여는 중(goNav)이어도 다음에 켤 때 */
const themeDue = () => themeOn() && store.get("themeAsked", "") !== season.event && !!store.get("made", false) && !launchLink && !linkSeen
  && (screen === "input" || screen === "mine") && !(launchNav?.route != null || launchNav?.item || lastNav);
function askTheme() {
  store.set("themeAsked", season.event);
  showAsk();
}
/** 묻는 팝업을 연다(제목은 돌아갈 곳의 이름). 이벤트 테마가 켜져 있을 때만 부른다 */
function showAsk(opener) {
  $("theme-ask-title").textContent = `${SCHEMES.find(([id]) => id === scheme)[1]} 테마로 돌아갈까요?`;
  openSheet($("theme-ask"), opener);
}
$("theme-ask-yes").addEventListener("click", () => { setTheme(false); renderThemes(); closeSheet($("theme-ask")); });
$("theme-ask").addEventListener("close", () => setTimeout(launchNotices, 400)); // 다음 켤 때 알림(폰 알림 권한)

// ---- 크리스마스 썰매 그림(디자인 88~91판 '이벤트 테마'의 '썰매 그림', 컴포넌트 XmasSleigh. 10/30 사용자: "크리스마스 테마에 루돌프나 산타같은 이미지 추가되면 좋을 것 같은데",
// 디자인 시안을 보고 "순록이 산타 썰매 끌고 있는 옆모습 이미지를 만들어 줘. 그건 다 빈자리에 넣자"). 디자인 세션이 그린 그림 하나(icons/xmas-sleigh.svg, 286×92)를
// 폰 내 시간표 상단 바, 컴퓨터 사이드바 빈 곳 둘(index.html, 자리·크기는 style.css .xmas-sleigh), 시간표 이미지(EX_SLEIGH, 캔버스)에만 둔다. 크리스마스 테마에서만이고
// 대비를 높인 기기·강제 색에서는 무늬처럼 없다. 돌린 그림의 둘레 상자가 글자·아이콘(버튼은 보이는 아이콘 24)과 8px 안으로 가까워지면 그리지 않는다.
// 폰은 본문을 내리면(스크롤이 0이 아니면) 숨긴다: 내려간 시간표가 그림 밑으로 지나가지 않게. 숨기고 보일 때 움직임은 없다.
// 사이드바는 둘끼리도 8px 띄우고, 빈 곳이 낮으면 위의 작은 것부터 빠진다(원래 썰매가 빠지면 작은 것도 없다: 빈 곳 높이 230px 아래면 원래 썰매만, 175px 아래면 없다)
const SLEIGH_SRC = "icons/xmas-sleigh.svg";
const lowArt = matchMedia("(prefers-contrast: more), (forced-colors: active)");
/** 가운데 (cx, cy), 돌리기 전 폭 w 인 썰매 그림(286×92)을 deg 만큼 돌렸을 때의 둘레 상자 */
function sleighBox(cx, cy, w, deg) {
  const hh = (w * 92) / 286, a = (Math.abs(deg) * Math.PI) / 180;
  const bw = w * Math.cos(a) + hh * Math.sin(a), bh = w * Math.sin(a) + hh * Math.cos(a);
  return { left: cx - bw / 2, right: cx + bw / 2, top: cy - bh / 2, bottom: cy + bh / 2, width: bw, height: bh };
}
/** 상자 r 이 상자 b 에서 gap 안으로 가깝다(겹치면 물론). 크기가 없는 것(숨은 것)은 빼고 */
const nearBox = (b, r, gap = 8) => r.width > 0 && r.height > 0 && r.left < b.right + gap && r.right > b.left - gap && r.top < b.bottom + gap && r.bottom > b.top - gap;
const boxesOf = (el) => (el ? [...el.getClientRects()] : []);
/** 다음 그림 때 자리를 다시 본다(여러 번 불러도 한 번). 함수 선언이라 앞에서 불러도 된다(applyTheme 는 이 모듈을 읽는 중에 부른다) */
function sleighSoon() {
  cancelAnimationFrame(sleighSoon.raf);
  sleighSoon.raf = requestAnimationFrame(placeSleighs);
}
function placeSleighs() {
  const on = document.documentElement.dataset.theme === "xmas" && !lowArt.matches;
  // 폰 내 시간표(한 칸 화면): 상단 바 오른쪽 끝에서 120, 상단 바 위 끝(안전 영역 아래)에서 60, 폭 120, 10°. 워드마크·오프라인 태그·ⓘ·학기·학점 줄·이름·공유를 본다
  const top = document.querySelector("#view-mine > .topbar > .xmas-sleigh");
  if (top) {
    const bar = top.parentElement, r = bar.getBoundingClientRect();
    let show = on && !twoPane.matches && mineShown() && window.scrollY <= 0 && r.width > 0;
    if (show) {
      const box = sleighBox(r.right - 120, r.top + parseFloat(getComputedStyle(bar).paddingTop) + 60, 120, 10);
      const near = [...bar.querySelectorAll(".brand img, .offline-tag, [data-install], [data-open-info] svg"), $("tt-sem"), $("tt-switch").querySelector(".nm"), $("tt-share").querySelector("svg")]; // 설치(178판)
      show = !near.some((el) => boxesOf(el).some((q) => nearBox(box, q)));
    }
    if (top.hidden === show) top.hidden = !show;
  }
  // 컴퓨터 사이드바: 빈 곳(.sb-art) 높이의 28%에 작고 흐린 썰매(왼쪽에서 140, 폭 130, 10°), 67%에 원래 썰매(125, 폭 202, 반시계 10°). 탭 목록과 맨 아래 묶음을 본다
  const art = document.querySelector(".sidebar > .sb-art");
  if (art) {
    const [small, orig] = art.children, a = art.getBoundingClientRect();
    const near = [document.querySelector(".sidebar nav ul"), document.querySelector(".sidebar .sb-foot")].flatMap(boxesOf);
    const ob = sleighBox(a.left + 125, a.top + a.height * 0.67, 202, 10), sb = sleighBox(a.left + 140, a.top + a.height * 0.28, 130, 10);
    const showOrig = on && a.height > 0 && !near.some((q) => nearBox(ob, q));
    const showSmall = showOrig && !near.some((q) => nearBox(sb, q)) && !nearBox(sb, ob);
    if (orig.hidden === showOrig) orig.hidden = !showOrig;
    if (small.hidden === showSmall) small.hidden = !showSmall;
  }
}
// 다시 볼 때: 테마(applyTheme), 머리 줄 글(renderMineHead), 화면 바꾸기(showView), 연결 상태(renderOnline)는 그 자리에서 부른다. 그 밖은 아래
// (창 크기·안전 영역, 글꼴을 받아 글자 폭이 바뀜, 칸 크기, 대비 설정). 스크롤은 0 인지 아닌지가 바뀔 때만
window.addEventListener("resize", sleighSoon);
lowArt.addEventListener("change", sleighSoon);
if (document.fonts) document.fonts.addEventListener("loadingdone", sleighSoon);
{
  const ro = new ResizeObserver(sleighSoon);
  for (const el of [document.querySelector(".sidebar > .sb-art"), document.querySelector("#view-mine > .topbar"), $("tt-switch")]) if (el) ro.observe(el);
  let down = window.scrollY > 0;
  window.addEventListener("scroll", () => {
    if (down === window.scrollY > 0) return;
    down = !down;
    sleighSoon();
  }, { passive: true });
}

// ---- 테마 탭(디자인 75판 '테마 탭', 컴포넌트 ThemeTab): 테마마다 카드 하나(라디오. 미리보기 + 이름, 이벤트 테마는 '시즌 한정' 태그와 고를 수 있는 때).
// 카드는 기본(기기 설정) · 라이트 · 다크 · 이벤트 테마(10/23 밤 사용자: "테마에서 기본(기기설정), 라이트, 다크 모두 따로 만들어줘". 그전에는 기본과 크리스마스 둘).
// 고르면 바로 바뀐다(확인 버튼·스낵바·알림 없음: 색이 바뀐 것은 화면이 알린다). 기간 밖 테마는 흐리고 눌리지 않는다(개발 서버의 시험 주소 ?theme=xmas 는 기간 안으로 본다).
// 고른 것: 이벤트 테마가 켜져 있으면 그 테마, 아니면 고른 라이트·다크(기본). 기간에 기본·라이트·다크를 고르면 이벤트 테마는 꺼진다(돌아가기와 같다)
// 미리보기는 토큰으로 그린 작은 화면이다(style.css .mini. 칸 자리는 디자인 미리보기 그대로): 기본은 라이트 위에 다크를 대각선으로 반, 라이트·다크는 그 한 장,
// 크리스마스는 그 바탕과 흰 워드마크
const MINI_BLOCKS = [[14, 10, 15, 22, 0], [48, 10, 15, 22, 0], [31, 6, 15, 20, 1], [65, 6, 15, 20, 1], [14, 38, 15, 20, 2], [48, 38, 15, 20, 2], [31, 58, 15, 30, 3], [82, 62, 14, 24, 7], [65, 45, 15, 22, 5]];
const MINI_WORDMARK = { light: "icons/wordmark.svg", dark: "icons/wordmark-dark.svg", xmas: "icons/wordmark-white.svg" };
/** 미리보기 칸의 트리 자리(157판: 크리스마스 카드의 칸도 트리. 칸의 c 가 한 과목, 왼쪽 자리 차례가 요일, 위·아래 끝이 시작·끝) */
const MINI_TREE = (() => {
  const cols = [...new Set(MINI_BLOCKS.map(([l]) => l))].sort((a, b) => a - b), by = new Map();
  for (const [l, t, , hh, c] of MINI_BLOCKS) {
    if (!by.has(c)) by.set(c, { key: String(c), meetings: [] });
    by.get(c).meetings.push({ day: cols.indexOf(l), start: t, end: t + hh });
  }
  return T.treeSlots([...by.values()]);
})();
function miniScreen(kind) {
  const fill = (c) => (kind === "xmas" ? treeFill(MINI_TREE.get(String(c))) : `var(--item-${c})`);
  return h("span", { class: `mini is-${kind}` }, h("img", { class: "mw", src: MINI_WORDMARK[kind] || MINI_WORDMARK.light, alt: "" }),
    h("span", { class: "mh" }), h("span", { class: "mh2" }),
    h("span", { class: "mc" }, MINI_BLOCKS.map(([l, t, w, hh, c]) => h("i", { style: { left: `${l}%`, top: `${t}%`, width: `${w}%`, height: `${hh}%`, background: fill(c) } }))),
    h("span", { class: "mb" }));
}
function renderThemes() {
  const cur = themeOn() ? season.id : scheme;
  const cards = [...SCHEMES.map(([id, name, sub]) => ({ id, name, when: sub, base: true })), ...THEMES.map(([id, name, , , , , when]) => ({ id, name, when }))];
  $("themes").replaceChildren(h("legend", { class: "sr-only" }, "테마"), ...cards.map((c) => {
    const off = !c.base && !(season && season.id === c.id);
    return h("label", { class: off ? "theme-card is-off" : "theme-card" },
      h("input", { type: "radio", name: "theme", value: c.id, checked: c.id === cur, disabled: off, "aria-label": [c.name, c.base ? "" : "시즌 한정", c.when].filter(Boolean).join(", ") }),
      h("span", { class: "prev", "aria-hidden": "true" }, c.id === "system" ? [miniScreen("light"), miniScreen("dark")] : miniScreen(c.id)),
      h("span", { class: "ok", "aria-hidden": "true" }, icon('<path d="M5 12.5l4.5 4.5L19 7.5" stroke-width="2.6"/>', 16)),
      h("span", { class: "nm" }, h("span", {}, c.name), c.base ? null : h("span", { class: "tag" }, "시즌 한정")),
      c.when ? h("span", { class: "when" }, c.when) : null);
  }));
}
$("themes").addEventListener("change", (e) => {
  if (e.target.name !== "theme") return;
  const v = e.target.value;
  if (season && v === season.id) setTheme(true);
  else if (SCHEMES.some(([id]) => id === v)) setScheme(v);
});

// 함께 만든 테스터(디자인 203판, 백엔드 update198): 동의를 받은 닉네임. 정보를 열 때마다 받는다(빼 달라고 한 이름이 남지 않게). 비었거나 못 받았으면 카드를 두지 않는다
let testers = [];
/** 맨 아래 카드. 가나다순이고 로마자는 그 뒤(적은 차례로 두면 순위처럼 보인다). 사람이 적은 글이라 글자로만 넣는다(h 가 글자 노드로 붙인다) */
function testersCard() {
  if (!testers.length) return null;
  const roman = (s) => /^[A-Za-z]/.test(s), names = [...testers].sort((a, b) => roman(a) - roman(b) || a.localeCompare(b, "ko"));
  return h("section", { class: "card info-names", "aria-labelledby": "info-names" }, h("h2", { id: "info-names" }, "함께 만든 테스터"), h("ul", { role: "list" }, names.map((n) => h("li", {}, n))));
}
async function loadTesters() {
  let got = null;
  try { got = (await getJson("data/credits.json")).testers; } catch { return; }
  got = Array.isArray(got) ? got.filter((x) => typeof x === "string" && x.trim()) : [];
  if (got.join("\n") === testers.join("\n")) return; // renderInfo 가 이미 그렸다
  testers = got;
  const card = testersCard();
  $("info-list").querySelector(".info-names")?.remove();
  if (card) $("info-list").append(card);
}

/**
 * 정보 화면(10/22 디자인, 10/23 75판): 카드를 띄워 두고 묶음 제목은 두지 않는다. 자료 출처 /
 * 의견 보내기(10/31 디자인 98판)·개발자 정보·리뷰 남기기(스토어 앱)·홈 화면에 추가(웹 Safari) / 개인정보 처리방침·오픈소스 라이선스·버전 / 함께 만든 테스터(위).
 * 주소가 없는 행은 두지 않고, 줄이 다 빠진 카드도 두지 않는다.
 * '문의하기' 줄은 10/23 없앴다(메일 주소는 개발자 정보 안). 설정 카드도 10/23 없앴다(테마는 테마 탭, 시간표 칸 색은 시간표 목록 시트)
 * 이동시간 계산 방법은 10/22 밤 사용자가 뺐다(입력 화면 조건의 이동시간 ⓘ 시트로만 본다)
 */
function renderInfo() {
  const next = (key, text) => h("button", { type: "button", class: "info-row", "data-info": key }, h("span", {}, text), icon(I.right, 20));
  const out = (href, text, v = null, m = null) => h("a", { class: "info-row", href, target: "_blank", rel: "noopener" },
    m ? h("span", { class: "b" }, h("span", {}, text), m) : h("span", {}, text), v, icon(I.out, 20)); // m: 이름 아래 날짜 줄(디자인 175판)
  // 처리방침·이용약관 줄: 이름 아래 날짜 줄에 지금 시행 중인 판의 시행일 '2026년 11월 30일 시행'(늘 보인다. 12/1 사용자 '바뀜 보단 2025년 11월 25일 수정 뭐 이런식으로
  // 적어두는 게 좋아보임', 라이팅이 값이 시행일이라 '시행'을 권하고 사용자 20:57 '아 시행으로 하자', 디자인 175판: 오른쪽 값이면 폭 360 이하에서 이름이 두 줄이 되어 이름 아래 .m).
  // 160판은 오른쪽 값 '11월 30일 바뀜'을 올린 날부터 시행일 뒤 7일까지만 두었다. 새 판을 올리고 시행일 전까지는 지금 판(policyNow)의 날짜 그대로다
  // (바뀜은 켤 때 알림이 알린다). 한 링크라 스크린리더는 이름 다음에 날짜를 읽는다
  const changed = (doc) => {
    const n = policyNow(doc);
    return n ? h("span", { class: "m" }, `${fullDay(n.next)} 시행`) : null;
  };
  // 카드 안 줄 사이는 line 1px(.list. 디자인 InfoList '.card.info-list 안 .list'. 10/22 카드를 나누며 빠졌던 것을 11/1 되돌렸다)
  const card = (rows) => (rows.some(Boolean) ? h("ul", { class: "card list info-list" }, rows.filter(Boolean).map((r) => h("li", {}, r))) : null);
  const review = REVIEW_URL[SHELL] ? out(REVIEW_URL[SHELL], "리뷰 남기기") : null;
  if (review) review.dataset.browser = "system"; // 앱 안 브라우저가 아니라 기기의 스토어 앱으로
  const dv = deptOn() ? deptSaved() : null; // 내 학과·학번(디자인 121판): 계정 카드 다음 카드. 넣지 않았으면 값이 없다
  const list = $("info-list"), had = list.contains(document.activeElement) ? document.activeElement.dataset.info : null;
  list.replaceChildren(...[
    // 계정(130판. 134판: 맨 위에 따로 둔 카드): 값은 로그인한 메일(길면 말줄임), 하지 않았으면 없다. 로그인했으면 그 아래 계정 삭제(꺾쇠 없음, 같은 묻는 팝업. 법무 11/15)
    card([accountOn() ? h("button", { type: "button", class: "info-row", "data-info": "account" }, h("span", {}, "계정"),
      h("span", { class: "v v-dept" }, acctValue()), icon(I.right, 20)) : null,
    accountOn() && acctUser ? h("button", { type: "button", class: "info-row danger", "data-info": "acct-delete", "aria-haspopup": "dialog" }, h("span", {}, "계정 삭제")) : null]),
    card([deptOn() ? h("button", { type: "button", class: "info-row", "data-info": "dept", "aria-label": dv ? srLine("내 학과와 학번", deptLabel(dv)) : null }, h("span", {}, "내 학과와 학번"),
      dv ? h("span", { class: "v v-dept" }, deptLabel(dv)) : null, icon(I.right, 20)) : null,
    // 알림(129판, 스토어 앱): 값은 켠 것(앱 연결에 물어 채운다)
    notifyOn() ? h("button", { type: "button", class: "info-row", "data-info": "notify" }, h("span", {}, "알림"), h("span", { class: "v" }, ntValue(ntState)), icon(I.right, 20)) : null]),
    card([next("sources", "자료 출처")]),
    card([next("feedback", "의견 보내기"), next("developer", "개발자 정보"), review,
      isSafariTab() ? next("a2hs", "홈 화면에 추가") : null]),
    // 법적 고지: 이용 규칙은 로그인을 열 때(로그인 카드의 '보기'와 같은 페이지, 134판)
    card([PRIVACY_URL ? out(PRIVACY_URL, "개인정보 처리방침", null, changed("privacy")) : null, TERMS_URL && accountWanted() ? out(TERMS_URL, "이용약관", null, changed("terms")) : null, next("licenses", "오픈소스 라이선스"),
      h("div", { class: "info-row" }, srRow("버전", APP_VERSION), h("span", { "aria-hidden": "true" }, "버전"), h("span", { class: "v", "aria-hidden": "true" }, APP_VERSION))]),
    testersCard(),
  ].filter(Boolean));
  if (had) (list.querySelector(`[data-info="${had}"]`) || list.querySelector('[data-info="account"]'))?.focus({ preventScroll: true }); // 다시 그려도 초점은 그 줄(지운 계정 삭제 줄이면 계정)
  if (notifyOn()) ntRefresh().then(paintNotifyValue);
}

$("info-list").addEventListener("click", (e) => {
  const b = e.target.closest("[data-info]");
  if (!b) return;
  const k = b.dataset.info;
  if (k === "a2hs") openA2hs(b);
  else if (k === "feedback") go("feedback");
  else if (k === "dept") go("dept");
  else if (k === "notify") go("notify");
  else if (k === "account") go("account");
  else if (k === "acct-delete") { if (acct) askDelete(b); }
  else go("page", { page: k });
});

// ---------- 학과와 학번(디자인 121판 DeptSetup·InfoList '내 학과·학번', 11/13 사용자 "ㅇㅇ 좋다") ----------
// 앱을 처음 켤 때 한 번 시간표보다 먼저(이 판으로 처음 켜는 사람도. 지난 시간표로 주전공과 학번을 미리 채운다) + 정보 첫 줄 '내 학과·학번' 하위 화면.
// 둘은 같은 카드 셋(#view-dept)이고 꼴만 다르다: setup(탭 막대·사이드바 없이 워드마크·나중에, 제목, 시작하기) / dept(뒤로·제목, 저장하기).
// 목록은 백엔드 update103 data/requirements/catalog.json(대학 → 학과(부) → 전공, 다른 전공 묶음 셋, 편람 dept → 학과). 학번에 없던 과정(exists_for)은 숨긴다.
// 값은 이 기기에만(ttw.dept): { v, major: { id, entry }, others: [{ kind: "double"|"minor"|"major", id, term }], year, grade, gradeYear, name, names }.
// major.id 는 과정 id(나뉘지 않는 학과는 그 하나, '미정'은 학과 id u-…), entry 는 전공 진입 해(전공을 나중에 고르는 학부만. 묻지 않고 학번 + 1:
// 11/15 사용자 '전공 진입이 뭔 뜻인지 모르겠음', '굳이 필요 없으면 아예 없애는 것도 좋음'. 요건 판이 전공 진입 연도로 갈리는 과정만 쓴다). grade 는 gradeYear 학기의 학년이고
// 새 해의 학기 자료가 오면 그만큼 더한다(deptGrade). name·names 는 정보 줄 글(목록을 받지 않아도 그린다). 밖으로 보내지 않는다.
// 여는 날(DEPT_FROM, 한국 시각) 전에는 처음 화면도 정보 줄도 없고 웹 개발자 메뉴로만 미리 본다. 처음에는 처리방침 2-1절('기기 안'에 학과·학번)이 시행되는 11/27 이었고
// (법무 11/11 ②, 문서 11/13), 사용자 11/15 '지금 다 열자'로 11/15 에 연다(백엔드 update115, 법무 11/15: 값이 기기 안에만 있어 처리방침 새 판을 같은 날 올리면 된다)
const DEPT = "dept", DEPT_ASKED = "deptAsked";
const DEPT_FROM = "2026-11-15"; // 한국 시각 날짜. 사용자 11/15 03:48 '걍 지금 다 열자니까'(백엔드 update115): 처리방침 11/27 시행 전이지만 값이 기기 안에만 있어 지금 연다
const UNDECIDED = "-"; // 전공 칸의 '미정'(전공을 아직 정하지 않은 학부생. 11/16 사용자 '아직 안 정함 말고 미정으로')
const KIND_NAME = { major: "주전공", double: "복수전공", minor: "부전공" };
// 웹 개발자 메뉴의 '학과와 학번'(이 탭만, 시행일 전 미리 보기). 데모 중에 새로 고쳐도 꺼지지 않게 sessionStorage 에 둔다(11/16 데모데이)
let devDept = (() => { try { return sessionStorage.getItem("ttw.devDept") === "1"; } catch { return false; } })();
const kstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const deptOn = () => devDept || kstToday() >= DEPT_FROM;
let catP = null, cat = null;
function catalogData() {
  return (catP ||= getJson("data/requirements/catalog.json").then((c) => {
    const units = new Map(), college = new Map();
    for (const g of c.colleges) for (const u of g.units) { units.set(u.id, u); college.set(u.id, g.name); }
    for (const u of c.others) { units.set(u.id, u); college.set(u.id, u.name); }
    return (cat = { ...c, units, college });
  }).catch((e) => { catP = null; throw e; }));
}
/** 보이는 학기 중 가장 최근의 해(학년을 셈한다) */
const latestYear = () => Number(String(state.current || kstToday()).slice(0, 4)) || new Date().getFullYear();
/** 학년 끝: 재학연한(학사 8년, 복수전공이나 연합전공이 있으면 9년. 디자인 183판, 백엔드 update175: 로드맵 졸업 목표가 재학연한까지라 학년도 그만큼. 182판까지 6학년) */
const gradeTop = (others) => ((others || []).some((o) => o.kind === "double") ? 9 : 8);
const clampGrade = (g, others) => Math.min(gradeTop(others), Math.max(1, g));
function deptSaved() {
  const v = store.get(DEPT, null);
  if (!(v && v.major && v.major.id && Number.isInteger(v.year))) return null;
  // 전에 고른 전공 진입 해는 학번 + 1 로 읽는다(11/15 칸을 없애 고칠 길이 없다. 넣지 않은 과정은 그대로 null)
  return Number.isInteger(v.major.entry) && v.major.entry !== v.year + 1 ? { ...v, major: { ...v.major, entry: v.year + 1 } } : v;
}
/** 지금 학년: 저장한 해보다 새 해의 학기 자료가 왔으면 그만큼 더한다 */
const deptGrade = (v) => clampGrade((Number(v.grade) || 1) + Math.max(0, latestYear() - (Number(v.gradeYear) || latestYear())), v.others);
/** 정보 줄·졸업 요건 머리 값 '동물생명공학전공 외 · 25학번'. 다른 전공이 있으면 수 없이 '외'만(11/15 사용자: "외 2 이게 뭐임. 차라리 외 만 남겨두던지 상세하게 적던지".
 *  한 줄 값이라 다 적으면 잘린다. 다른 전공은 누르면 나오는 학과와 학번 화면에) */
function deptLabel(v) {
  return v ? `${v.name}${v.others && v.others.length ? " 외" : ""} · ${String(v.year).slice(2)}학번` : "";
}
const progName = (id) => (cat.programs[id] || {}).name || "";
const progShort = (id) => { const p = cat.programs[id] || {}; return p.short && p.short !== p.college ? p.short : p.name || ""; };
/** 학번에 있던 것만(모르면 보인다). keep 은 이미 고른 것이라 그대로 둔다 */
const forYear = (span, year, keep) => keep || !year || !span || (year >= span[0] && year <= span[1]);

let dd = null; // 고치는 값 { college, unit, prog, others, year, grade, teps: { scale, score, unk }, touched: Set }
let ddFrom = ""; // 연 때 값(저장하기를 켜는 견줌)
let deptMode = "setup";
const ddKey = (d) => JSON.stringify([d.college, d.unit, d.prog, d.others, d.year, d.grade, d.teps]);
function draftOf(v) {
  // TEPS 카드(177판)는 학과와 학번과 따로 졸업 요건의 값(ttw.grad.teps)에서 연다(넣은 학과가 없어도)
  const d = { college: "", unit: "", prog: "", others: [], year: null, grade: null, teps: { ...gradStore().teps }, touched: new Set() };
  if (!v || !cat) return d;
  const id = v.major.id, p = cat.programs[id], unit = cat.units.get(p ? p.unit : id);
  if (unit) {
    d.unit = unit.id;
    d.college = cat.college.get(unit.id) || "";
    d.prog = unit.splits ? (p ? id : UNDECIDED) : "";
  }
  d.others = (v.others || []).filter((o) => cat.programs[o.id] && KIND_NAME[o.kind]).map((o) => ({ kind: o.kind, id: o.id, term: o.term }));
  d.year = v.year;
  d.grade = deptGrade(v);
  d.touched.add("grade"); // 저장한 값은 다시 채우지 않는다
  return d;
}
const ddUnit = () => (dd && dd.unit ? cat.units.get(dd.unit) : null);
/** 전공 진입 해를 두나(화면에서는 묻지 않는다, 11/15): 전공을 나중에 고르는 학부에서 전공을 골랐거나(나뉘는 학과), 나뉘지 않고 그런 학과(수의학과 등) */
function askEntry(u = ddUnit()) {
  return !!u && u.ask_entry && (!u.splits || (dd.prog && dd.prog !== UNDECIDED));
}
const ddReady = () => { const u = ddUnit(); return !!u && (!u.splits || !!dd.prog) && !!dd.year; };
function deptValue() {
  const u = ddUnit(), entry = askEntry(u) && dd.year ? dd.year + 1 : null; // 전공 진입은 묻지 않고 학번 + 1(보통 1학년을 마치고 고른다)
  const id = u.splits ? (dd.prog === UNDECIDED ? u.id : dd.prog) : u.programs[0] || u.id;
  return {
    v: 1, major: { id, entry }, others: dd.others.map((o) => ({ ...o })), year: dd.year, grade: dd.grade || clampGrade(latestYear() - dd.year + 1, dd.others), gradeYear: latestYear(),
    name: u.splits && dd.prog && dd.prog !== UNDECIDED ? progName(dd.prog) : u.name, // 고른 가장 아래 칸의 이름, 미정이면 학과 이름
    names: dd.others.map((o) => progShort(o.id)),
  };
}
const opt = (value, text, on) => h("option", { value: String(value), selected: on || null }, text);
/** 선택칸을 채운다. 처음 줄은 '고르기'(text3), 꺼진 칸은 흐리다(style.css) */
function fillSel(sel, items, value, disabled = false) {
  const v = value == null ? "" : String(value);
  sel.replaceChildren(opt("", "고르기", !v), ...items.map(([val, text]) => opt(val, text, String(val) === v)));
  sel.value = items.some(([val]) => String(val) === v) ? v : "";
  sel.disabled = disabled;
}
function renderDeptForm() {
  const d = dd, ok = !!cat, u = ok ? ddUnit() : null;
  fillSel($("dp-college"), ok ? cat.colleges.map((g) => [g.name, g.name]) : [], d.college, !ok);
  $("dp-unit").disabled = !ok; // 학과: 고르기·치기 한 칸(대학을 고르기 전에도 칠 수 있다)
  if (!unitCombo.editing) $("dp-unit").value = u ? u.name : "";
  $("dp-prog-f").hidden = !(u && u.splits);
  if (u && u.splits) {
    const progs = u.programs.filter((id) => forYear((cat.programs[id] || {}).exists_for, d.year, id === d.prog)).map((id) => [id, progName(id)]);
    fillSel($("dp-prog"), [...progs, ...(u.undecided ? [[UNDECIDED, "미정"]] : [])], d.prog);
  }
  const list = $("dp-others"), others = ok ? d.others : [], was = list.dataset.key;
  list.dataset.key = JSON.stringify(others);
  if (list.dataset.key !== was) list.replaceChildren(...others.map((o, i) => { // 그대로면 두기: 누르고 있는 × 가 새것으로 바뀌지 않게(renderDeptAdd 의 종류와 같다)
    const name = progShort(o.id), [y, n] = String(o.term || "").split("-");
    return h("li", {},
      h("span", { class: "tag" }, KIND_NAME[o.kind]),
      h("span", { class: "m-txt" }, h("span", { class: "m-name" }, name), h("span", { class: "m-meta" }, o.term ? `${y}년 ${n}학기 선발` : "선발 학기 모름")),
      h("button", { type: "button", class: "icon-btn remove", "data-remove": String(i), "aria-label": `${name} ${KIND_NAME[o.kind]} 빼기` }, icon(I.x, 20)));
  }));
  list.hidden = !d.others.length;
  $("dp-none").hidden = !!d.others.length;
  $("dp-add").disabled = !ok;
  const top = latestYear(), years = [];
  for (let y = top; y >= top - 11; y -= 1) years.push([y, `${String(y).slice(2)}학번`]);
  fillSel($("dp-year"), years, d.year, !ok);
  // 학년 1~8학년, 복수전공이나 연합전공을 넣었으면 9학년까지(183판). 9학년을 고른 뒤 그 전공을 빼면 8학년
  const gTop = gradeTop(d.others);
  if (d.grade > gTop) d.grade = gTop;
  const grades = range(1, gTop).map((g) => [g, `${g}학년`]);
  fillSel($("dp-grade"), grades, d.year ? d.grade : "", !ok || !d.year);
  paintDeptTeps();
  $("dept-done").disabled = !(ok && ddReady() && (deptMode === "setup" || ddKey(d) !== ddFrom));
}
// 학과와 학번의 넷째 카드 '입학 때 TEPS 점수'(디자인 177·178판, 사용자 12/2 '앱 처음 시작할 때 텝스 점수 받기 -> 기억 안 날 수 있으니 몰라요도 넣기'):
// 졸업 요건 TEPS 칸과 같은 세그먼트(고르기 전에는 학번으로)와 점수 칸, 체크 '몰라요'(켜면 점수 칸이 꺼지고 값을 비운다), 고지(몰라요면 '졸업 요건 탭에서 언제든
// 입력할 수 있어요', 라이팅 12/2). 비워 둔 채 시작해도 되고(빈 칸이 모름, 졸업 요건은 지금처럼 확인 필요), 범위를 넘으면 졸업 요건 칸과 같은 오류 줄(셈은 빈 칸처럼).
// 값은 시작하기·저장하기 때 졸업 요건의 TEPS 칸 값(ttw.grad.teps)으로 둔다(나중에·뒤로는 버린다). 이미 학과와 학번을 넣은 사람에게 이 카드 때문에 다시 띄우지는 않는다
const ddScale = () => dd.teps.scale || (!dd.year || Number(dd.year) >= 2019 ? "new" : "old");
function paintDeptTeps() {
  if (!dd) return;
  const t = dd.teps, scale = ddScale(), input = $("dp-teps"), err = t.unk ? "" : tepsError(t.score, scale);
  for (const r of document.querySelectorAll('input[name="dp-teps-scale"]')) r.checked = r.value === scale;
  if (document.activeElement !== input || t.unk) input.value = t.unk ? "" : t.score;
  input.disabled = t.unk;
  input.setAttribute("aria-label", scale === "new" ? "New TEPS 점수" : "구 TEPS 점수");
  $("dp-teps-unk").checked = t.unk;
  $("dp-teps-err").textContent = err;
  $("dp-teps-err").hidden = !err;
  // 고지: 몰라요면 '졸업 요건 탭에서 언제든 입력할 수 있어요'(라이팅 12/2), 아니면 '점수는 이 기기에만 저장돼요'. 졸업 요건 정보를 맞추는 기기에서는
  // 이 기기에만 고지를 두지 않는다(법무 12/2 '처음 켤 때 TEPS 포함', 178판)
  const note = t.unk ? "졸업 요건 탭에서 언제든 입력할 수 있어요" : gradSyncing() ? "" : "점수는 이 기기에만 저장돼요";
  const desc = [err ? "dp-teps-err" : null, note ? "dp-teps-note" : null].filter(Boolean).join(" ");
  if (err) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
  if (desc) input.setAttribute("aria-describedby", desc); else input.removeAttribute("aria-describedby");
  $("dp-teps-note").textContent = note;
  $("dp-teps-note").hidden = !note;
  if (note) $("dp-teps-unk").setAttribute("aria-describedby", "dp-teps-note"); else $("dp-teps-unk").removeAttribute("aria-describedby");
}
/** 카드 값이 바뀌었다(say: 오류 줄을 읽는다) */
function deptTepsChanged(patch, say = false) {
  dd.teps = { ...dd.teps, ...patch };
  paintDeptTeps();
  $("dept-done").disabled = !(cat && ddReady() && (deptMode === "setup" || ddKey(dd) !== ddFrom));
  const err = dd.teps.unk ? "" : tepsError(dd.teps.score, ddScale());
  if (say && err) announce(err, "alert");
}
$("dp-teps-card").addEventListener("input", (e) => {
  const x = e.target;
  if (x.id !== "dp-teps" || !dd) return;
  const d = x.value.replace(/\D/g, "").slice(0, 3);
  if (d !== x.value) x.value = d;
  dd.teps = { ...dd.teps, score: d };
  if (d.length === 3) deptTepsChanged({}, true);
  else $("dept-done").disabled = !(cat && ddReady() && (deptMode === "setup" || ddKey(dd) !== ddFrom));
});
$("dp-teps-card").addEventListener("change", (e) => {
  const x = e.target;
  if (!dd) return;
  if (x.id === "dp-teps") deptTepsChanged({ score: x.value.replace(/\D/g, "").slice(0, 3) }, true);
  else if (x.name === "dp-teps-scale" && x.checked && TEPS_SCALES.includes(x.value)) deptTepsChanged({ scale: x.value }, true);
  else if (x.id === "dp-teps-unk") deptTepsChanged(x.checked ? { unk: true, score: "" } : { unk: false });
});
$("dp-teps").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229 || !dd) return;
  e.preventDefault();
  deptTepsChanged({ score: e.target.value.replace(/\D/g, "").slice(0, 3) }, true);
});
/** 시작하기·저장하기: 카드 값을 졸업 요건의 TEPS 값으로(바뀐 것이 있을 때만. 점수를 넣었으면 시험도 그대로 둔다) */
function saveDeptTeps() {
  const now = gradStore().teps, t = dd.teps, next = { scale: t.scale || (t.score ? ddScale() : now.scale), score: t.unk ? "" : t.score, unk: !!t.unk };
  if (next.scale === now.scale && next.score === now.score && next.unk === now.unk) return;
  setGrad({ teps: next });
}
/** 화면을 그 꼴로(setup | dept). 목록을 받기 전에는 칸이 꺼져 있다 */
function renderDept(mode) {
  deptMode = mode;
  const setup = mode === "setup";
  $("dept-back").hidden = $("dept-title").hidden = setup;
  $("dept-brand").hidden = $("dept-later").hidden = $("setup-title").hidden = !setup;
  $("dept-done").textContent = setup ? "시작하기" : "저장하기";
  dd = draftOf(null);
  ddFrom = ddKey(dd);
  unitCombo.close(false);
  unitCombo.editing = false;
  renderDeptForm();
  catalogData().then(() => {
    if (deptMode !== mode || !deptShown()) return;
    dd = draftOf(deptSaved());
    ddFrom = ddKey(dd);
    renderDeptForm();
    if (!deptSaved()) guessDept().then((g) => { if (deptShown() && g) { applyGuess(g); renderDeptForm(); } }, () => null);
  }, () => {
    if (deptShown()) showSnackbar("학과 목록을 불러오지 못했어요", "다시 시도", () => { if (deptShown()) renderDept(deptMode); });
  });
}
const deptShown = () => screen === "setup" || screen === "dept";
/** 지난 시간표로 주전공과 학번을 짐작한다(디자인 121판: 주전공은 저장한 시간표에서 전필·전선 과목이 가장 많은 학과, 학번은 시간표가 있는 가장 이른 학기의 해.
 *  다른 전공은 종류를 알 수 없어 채우지 않는다, 법무 11/11 ②). 기기 안에서만 본다 */
async function guessDept() {
  await semReady; // 켤 때 바로 뜨면 학기 목록을 아직 받지 않았다
  const sems = state.semesters.map(([id]) => id).filter((id) => /^\d{4}-[12SW]$/.test(id));
  const count = new Map(), codes = new Map();
  let first = 0;
  for (const sem of sems) {
    const items = T.parseList(store.get(semKey(T.STORE_KEYS.list, sem), []), sem).flatMap((t) => t.items || []).filter((it) => !it.custom && it.course);
    if (!items.length) continue;
    const y = Number(sem.slice(0, 4));
    if (!first || y < first) first = y;
    const major = items.filter((it) => it.cls === "전필" || it.cls === "전선");
    if (!major.length) continue;
    const byId = await coursesFor(sem).catch(() => null);
    for (const it of major) {
      const c = byId && byId.get(it.course), dept = c && c.dept;
      if (!dept || !cat.depts[dept]) continue;
      count.set(dept, (count.get(dept) || 0) + 1);
      codes.set(dept, [...(codes.get(dept) || []), it.course]);
    }
  }
  const best = [...count].sort((a, b) => b[1] - a[1])[0];
  if (!best && !first) return null;
  const g = { year: first || null, unit: "", prog: "" };
  if (best) {
    const d = cat.depts[best[0]], u = cat.units.get(d.units[0]);
    if (u && cat.colleges.some((c) => c.units.includes(u))) {
      g.unit = u.id;
      if (u.splits) { // 과목 번호 앞자리로 전공을 고른다. 갈리지 않으면 미정
        const score = (p) => (codes.get(best[0]) || []).filter((code) => (p.prefixes || []).some((x) => code.startsWith(x))).length;
        const ranked = (d.programs || []).filter((p) => u.programs.includes(p.id)).map((p) => [p.id, score(p)]).sort((a, b) => b[1] - a[1]);
        g.prog = ranked[0] && ranked[0][1] > 0 && (!ranked[1] || ranked[1][1] < ranked[0][1]) ? ranked[0][0] : u.undecided ? UNDECIDED : "";
      }
    }
  }
  return g;
}
/** 짐작을 사용자가 아직 고르지 않은 칸에만 넣는다 */
function applyGuess(g) {
  if (g.unit && !dd.unit) {
    dd.unit = g.unit;
    dd.college = cat.college.get(g.unit) || "";
    dd.prog = g.prog;
  }
  if (g.year && !dd.year) setDeptYear(g.year);
}
function setDeptYear(y) {
  dd.year = y || null;
  if (!dd.touched.has("grade")) dd.grade = y ? clampGrade(latestYear() - y + 1, dd.others) : null;
}
$("view-dept").addEventListener("change", (e) => {
  const t = e.target;
  if (!dd || !cat || t.tagName !== "SELECT") return;
  if (t.id === "dp-college") { dd.college = t.value; dd.unit = ""; dd.prog = ""; }
  else if (t.id === "dp-prog") dd.prog = t.value;
  else if (t.id === "dp-year") setDeptYear(Number(t.value) || null);
  else if (t.id === "dp-grade") { dd.grade = Number(t.value) || null; dd.touched.add("grade"); }
  const id = t.id;
  renderDeptForm();
  $(id).focus({ preventScroll: true }); // 다시 채워도 초점은 그 칸에
});
// 고르기와 치기를 한 칸에서(11/15 사용자 "학과 칸은 타이핑해서 입력할 수도 있게… 검색해서 나오는 거 선택하면 자동으로 나머지(농업--대학, 공과대학 등등)는 채워지고",
// "학과 찾기는 추가로 두지 말고. 한 칸에서 선택이랑 입력 동시에"): 주전공의 '학과'와 전공 추가의 '학과·전공' 칸. 선택칸 꼴의 입력칸(role=combobox)과 아래 목록(listbox).
// 누르거나 ↓ 면 고른 대학의 목록(대학을 고르지 않았으면 모두), 치면 모든 대학에서 이름 일부(앞부분이 먼저)나 글자 차례(줄임말 '동생공')로 찾는다(띄어쓰기·가운뎃점은 뺀다).
// 고르면 대학(·학과·전공)을 채운다. 초점은 입력칸에 남고 ↓↑ 가 고르는 줄(aria-activedescendant), Enter 로 고르고 Esc 는 닫는다(글자는 지금 값으로 돌린다)
const findKey = (s) => String(s || "").replace(/[\s·・()（）,]/g, "").toLowerCase();
/** 이름이 바뀐 과정의 옛 이름(catalog 의 was, 백엔드 update235): 그 이름으로 뽑힌 학번이면 옛 이름으로 쳐도 찾는다(2020학번의 기계항공공학부 → 기계공학부, 항공우주공학과).
 *  학번은 학과 다음에 고르니 고르기 전에도 찾는다 */
const oldNames = (ids) => ids.map((id) => (cat.programs[id] || {}).was).filter((w) => w && forYear(w.entry_years, dd.year)).map((w) => w.name);
/** 주전공 줄: 학과(부)와, 나뉘면 전공마다(고르면 학과와 전공을 함께 채운다). college 를 주면 그 대학만(목록), 없으면 모든 대학(메타에 대학) */
function unitItems(college) {
  const out = [];
  for (const g of cat.colleges) {
    if (college && g.name !== college) continue;
    for (const u of g.units) {
      if (!forYear(u.exists_for, dd.year, u.id === dd.unit)) continue;
      out.push({ college: g.name, unit: u.id, prog: "", name: u.name, meta: college ? "" : g.name, keys: [u.name], was: oldNames(u.programs) });
      if (!college && u.splits) for (const id of u.programs) {
        if (!cat.programs[id] || !forYear(cat.programs[id].exists_for, dd.year)) continue;
        out.push({ college: g.name, unit: u.id, prog: id, name: progName(id), meta: `${g.name} · ${u.name}`, keys: [progName(id), progShort(id)], was: oldNames([id]) });
      }
    }
  }
  return out;
}
/** 전공 추가 줄: 넣을 수 있는 과정(주전공과 이미 넣은 것 빼고). group 을 주면 그 묶음(대학·연합·연계·학생설계)만 */
function addItems(group) {
  const out = [], taken = new Set([...(ddUnit() ? [deptValue().major.id] : []), ...dd.others.map((o) => o.id)]);
  const groups = [...cat.colleges.map((g) => ({ key: g.name, name: g.name, units: g.units, other: false })), ...cat.others.map((u) => ({ key: u.id, name: u.name, units: [u], other: true }))];
  for (const g of groups) {
    if (group && g.key !== group) continue;
    for (const u of g.units) {
      if (u.wide || !forYear(u.exists_for, dd.year)) continue;
      for (const id of u.programs) {
        if (taken.has(id) || !cat.programs[id] || !forYear(cat.programs[id].exists_for, dd.year)) continue;
        const name = g.other ? progName(id) : progShort(id);
        out.push({ college: g.key, unit: u.id, prog: id, name, meta: group ? "" : g.other || u.name === name ? g.name : `${g.name} · ${u.name}`, keys: [name, progName(id), u.name], was: oldNames([id]) });
      }
    }
  }
  return out;
}
/** 맞는 정도: 0 앞부분, 1 가운데, 2 글자 차례(두 글자부터), 없으면 -1. 옛 이름(was)으로만 맞는 줄은 지금 이름이 맞는 줄 다음이다(3~5) */
function findScore(item, q) {
  const fit = (names) => {
    let best = -1;
    for (const k of names.map(findKey)) {
      const s = k.startsWith(q) ? 0 : k.includes(q) ? 1 : q.length >= 2 && [...q].every(((i) => (c) => (i = k.indexOf(c, i) + 1) > 0)(0)) ? 2 : -1;
      if (s >= 0 && (best < 0 || s < best)) best = s;
    }
    return best;
  };
  const now = fit(item.keys), old = now < 0 ? fit(item.was || []) : -1;
  return old < 0 ? now : old + 3;
}
const COMBO_FIND = 8; // 치면 이만큼까지
let mouseOn = null; // 마우스로 누르고 있는 요소(손가락은 뗀 뒤에 초점이 옮겨 가서 볼 것이 없다)
document.addEventListener("pointerdown", (e) => { mouseOn = e.pointerType === "mouse" && e.target instanceof Element ? e.target : null; }, true);
for (const t of ["pointerup", "pointercancel"]) document.addEventListener(t, () => { mouseOn = null; }, true);
/** 고르기·치기 한 칸. browse() 는 누를 때의 목록, all() 은 칠 때 찾을 거리, current() 는 지금 값의 글, pick(item) 은 고른 줄.
 *  고르지 않고 나가면 지금 값으로 돌아간다. 그 앞에 leave(친 글)이 값을 정한다: 이름을 꼭 맞게 쳤거나 비울 수 있는 칸을 비운 것(Esc 는 부르지 않는다) */
function makeCombo(input, list, { browse, all, current, pick, leave }) {
  const c = { editing: false, shown: [], active: -1, timer: 0 };
  const optId = (i) => `${input.id}-o${i}`;
  const setActive = (i) => {
    c.active = i;
    list.querySelectorAll("[role=option]").forEach((o, j) => { o.classList.toggle("is-active", j === i); o.setAttribute("aria-selected", j === i ? "true" : "false"); });
    if (i >= 0) { input.setAttribute("aria-activedescendant", optId(i)); $(optId(i))?.scrollIntoView({ block: "nearest" }); } else input.removeAttribute("aria-activedescendant");
  };
  c.close = (restore = true) => {
    clearTimeout(c.timer);
    list.hidden = true;
    list.replaceChildren();
    c.shown = [];
    c.active = -1;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    if (restore) {
      if (leave && c.editing) leave(input.value);
      c.editing = false;
      input.value = current();
    }
  };
  c.open = () => {
    const q = c.editing ? findKey(input.value) : "";
    c.shown = q ? all().map((x) => [findScore(x, q), x]).filter(([s]) => s >= 0)
      .sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length || a[1].name.localeCompare(b[1].name, "ko")).slice(0, COMBO_FIND).map(([, x]) => x) : browse();
    list.replaceChildren(...(c.shown.length ? c.shown.map((x, i) => h("li", { role: "option", id: optId(i), class: "combo-opt", "aria-selected": "false", "data-i": String(i) },
      h("span", { class: "t" }, x.name), x.meta ? h("span", { class: "m" }, x.meta) : null))
      : [h("li", { class: "combo-none", role: "presentation" }, q ? "찾는 학과나 전공이 없어요" : "선택할 항목이 없어요")]));
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
    setActive(q && c.shown.length ? 0 : -1); // 치면 첫 줄이 고르는 줄(Enter 로 바로)
    if (document.body.classList.contains("is-typing")) seeSoon(); // 키보드가 목록을 가리면 칸을 올린다
    if (q) { clearTimeout(c.timer); c.timer = setTimeout(() => announce(c.shown.length ? `결과 ${c.shown.length}개` : "검색 결과 없음"), 500); }
  };
  const choose = (i) => { const x = c.shown[i]; if (!x) return; c.close(false); c.editing = false; pick(x); input.value = current(); };
  input.addEventListener("input", () => { c.editing = true; c.open(); });
  input.addEventListener("click", () => { if (list.hidden && !input.readOnly) c.open(); });
  input.addEventListener("keydown", (e) => {
    if (e.isComposing || e.keyCode === 229 || input.readOnly) return;
    const n = c.shown.length;
    if (e.key === "ArrowDown") { e.preventDefault(); if (list.hidden) c.open(); else if (n) setActive(Math.min(c.active + 1, n - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); if (!list.hidden && n) setActive(Math.max(c.active - 1, 0)); }
    else if (e.key === "Enter" && !list.hidden) { e.preventDefault(); choose(c.active >= 0 ? c.active : n === 1 ? 0 : -1); }
    else if (e.key === "Escape" && (!list.hidden || c.editing)) { e.preventDefault(); e.stopPropagation(); c.editing = false; c.close(); } // 팝업은 닫지 않는다
    else if (e.key === "Tab" && !list.hidden) c.close();
  });
  // 벗어나면 닫는다. 마우스로 누르는 중이면 누름이 끝날 때, click 이 그 단추에 닿기 바로 전에: 목록이 자리를 차지하고 있어서 누르자마자 닫으면 아래 것이 밀려 올라와 누름이 빗나간다.
  // 선택칸은 누르자마자 제 목록을 펴고 click 이 오지 않을 수 있어 바로 닫는다
  const gone = () => { if (document.activeElement !== input && !list.hidden) c.close(); };
  input.addEventListener("blur", () => setTimeout(() => {
    if (!mouseOn || mouseOn.closest("select")) { gone(); return; }
    const end = () => { window.removeEventListener("click", end, true); gone(); };
    window.addEventListener("click", end, true);
    for (const t of ["pointerup", "pointercancel"]) document.addEventListener(t, () => setTimeout(end, 0), { once: true, capture: true });
  }, 0));
  list.addEventListener("mousedown", (e) => e.preventDefault()); // 초점은 입력칸에
  list.addEventListener("click", (e) => { const o = e.target.closest("[role=option]"); if (o) choose(Number(o.dataset.i)); });
  return c;
}
/** 고르지 않고 남긴 글과 이름이 꼭 맞는 줄(198판: 이름을 다 치고 나가면 고른 것과 같다). 같은 이름이 다른 학과에도 있으면(작곡전공은 작곡과와 국악과에) null */
function comboExact(items, typed) {
  const q = findKey(typed), hit = q ? items.filter((x) => findKey(x.name) === q) : [];
  return hit.length && hit.every((x) => x.unit === hit[0].unit) ? hit[0] : null;
}
/** 주전공을 그 줄로 바꾸고 채운 칸을 알린다 */
function setUnit(x) {
  dd.college = x.college;
  dd.unit = x.unit;
  dd.prog = x.prog;
  dd.others = dd.others.filter((o) => o.kind !== "major" || (ddUnit() && ddUnit().multi_major));
  renderDeptForm();
  announce([x.college, cat.units.get(x.unit)?.name, x.prog ? progName(x.prog) : ""].filter(Boolean).join(" · "));
}
const unitCombo = makeCombo($("dp-unit"), $("dp-unit-list"), {
  browse: () => (cat && dd ? unitItems(dd.college || null) : []),
  all: () => (cat && dd ? unitItems(null) : []),
  current: () => (dd && dd.unit && cat ? (cat.units.get(dd.unit) || {}).name || "" : ""),
  pick: (x) => {
    setUnit(x);
    const u = ddUnit();
    if (u && u.splits && !dd.prog) $("dp-prog").focus({ preventScroll: true }); // 다음에 고를 칸
    else if (!dd.year) $("dp-year").focus({ preventScroll: true });
  },
  leave: (typed) => { // 초점은 나가던 곳 그대로. 지금 학과의 이름을 다시 친 것이면 고른 전공을 그대로 둔다
    const x = cat && dd ? comboExact(unitItems(null), typed) : null;
    if (x && (x.prog ? x.prog !== dd.prog : x.unit !== dd.unit)) setUnit(x);
  },
});
let daKeep = { kind: "double", college: "", prog: "", term: "" }; // 전공 추가 팝업에서 고른 것(학과·전공은 한 칸이라 여기에 둔다)
const progCombo = makeCombo($("da-prog"), $("da-prog-list"), {
  browse: () => (cat && dd ? addItems(daKeep.college || null) : []),
  all: () => (cat && dd ? addItems(null) : []),
  current: () => (daKeep.prog && cat ? (cat.others.some((u) => u.id === daKeep.college) ? progName(daKeep.prog) : progShort(daKeep.prog)) : ""),
  pick: (x) => {
    setAddProg(x);
    $(daKeep.term ? "da-ok" : "da-term").focus({ preventScroll: true });
  },
  leave: (typed) => {
    const x = cat && dd ? comboExact(addItems(null), typed) : null;
    if (x && x.prog !== daKeep.prog) setAddProg(x);
  },
});
/** 전공 추가 팝업의 학과나 전공을 그 줄로 바꾸고 알린다 */
function setAddProg(x) {
  renderDeptAdd({ ...daKeep, kind: daSheet.querySelector('input[name="da-kind"]:checked')?.value, college: x.college, prog: x.prog, term: $("da-term").value });
  announce(x.meta ? `${x.meta} · ${x.name}` : x.name);
}
$("dp-others").addEventListener("click", (e) => {
  const b = e.target.closest("[data-remove]");
  if (!b || !dd) return;
  dd.others.splice(Number(b.dataset.remove), 1);
  renderDeptForm();
  const left = $("dp-others").querySelectorAll("[data-remove]");
  (left[Math.min(Number(b.dataset.remove), left.length - 1)] || $("dp-add")).focus({ preventScroll: true }); // 빼면 다음 행의 ×, 없으면 전공 추가
});
$("dept-done").addEventListener("click", () => {
  if (!dd || !ddReady()) return;
  store.set(DEPT, deptValue());
  gradSyncSoon(); // 학과와 학번도 졸업 요건 정보로 맞춘다(update168)
  saveDeptTeps(); // 입학 때 TEPS 점수 카드(177판)
  store.set(DEPT_ASKED, true);
  loadLimits(); // 수강 제한 알림을 새 값으로
  renderTerm(); // 연도 선택칸은 학번 해부터(149판)
  if (deptMode === "setup") leaveSetup(); else back();
});
$("dept-later").addEventListener("click", () => { store.set(DEPT_ASKED, true); leaveSetup(); });
/** 처음 화면을 닫고 시간표 탭으로(따로 알리지 않는다) */
function leaveSetup() {
  if (screen !== "setup") return;
  leaveFirst(ROOT[tab]);
}
/** 켤 때 처음 화면을 띄울지: 시행일 뒤, 아직 시작하기·나중에를 누르지 않았고 넣은 값이 없을 때. 링크로 켜면 공유받은 시간표나 친구 초대가 먼저(이 화면은 다음에 켤 때) */
const setupAtLaunch = () => deptOn() && !store.get(DEPT_ASKED, false) && !deptSaved() && !launchLink && !launchNav && !launchInvite;

// 전공 추가 팝업(새 시간표 팝업 꼴): 종류(복수전공 | 부전공, 주전공이 자유전공학부면 주전공 | 복수전공 | 부전공), 대학(끝에 연합·연계·학생설계 묶음), 학과·전공, 선발된 학기
const daSheet = $("dept-add");
function daKinds() {
  const u = ddUnit();
  return u && u.multi_major ? ["major", "double", "minor"] : ["double", "minor"];
}
function renderDeptAdd(keep = {}) {
  const kinds = daKinds(), kind = kinds.includes(keep.kind) ? keep.kind : "double", radios = [...$("da-kind").querySelectorAll("input")];
  // 종류가 그대로면 고른 것만 맞춘다: 학과 칸을 벗어나며 다시 그릴 때(leave) 마우스로 누르고 있는 칸이 새것으로 바뀌면 누름이 사라진다
  if (radios.map((r) => r.value).join() === kinds.join()) for (const r of radios) r.checked = r.value === kind;
  else $("da-kind").replaceChildren(...kinds.map((k) => h("label", {}, h("input", { type: "radio", name: "da-kind", value: k, checked: k === kind }), KIND_NAME[k])));
  const groups = [...cat.colleges.map((g) => [g.name, g.name]), ...cat.others.map((u) => [u.id, u.name])];
  fillSel($("da-college"), groups, keep.college || "");
  const college = $("da-college").value;
  // 학과·전공(고르기·치기 한 칸): 고른 것이 이 묶음에서 넣을 수 있는 과정일 때만 둔다
  const prog = keep.prog && addItems(college || null).some((x) => x.prog === keep.prog && (!college || x.college === college)) ? keep.prog : "";
  const terms = [], top = latestYear(), cur = newestSem().split("-")[1] === "1" ? 1 : 2;
  for (let y = top; y >= Math.max(dd.year || top - 8, top - 8); y -= 1) for (const n of [2, 1]) if (y < top || n <= cur) terms.push([`${y}-${n}`, `${y}년 ${n}학기`]);
  fillSel($("da-term"), [...terms, ["?", "모름"]], keep.term || ""); // 모름(11/15 사용자): 저장은 term null, 판은 학번으로 고른다
  daKeep = { kind, college, prog, term: $("da-term").value };
  if (!progCombo.editing) $("da-prog").value = progCombo ? (prog ? (cat.others.some((u) => u.id === college) ? progName(prog) : progShort(prog)) : "") : "";
  $("da-ok").disabled = !(daKeep.prog && daKeep.term);
}
$("dp-add").addEventListener("click", () => {
  if (!cat || !dd) return;
  progCombo.close(false);
  progCombo.editing = false;
  renderDeptAdd();
  openSheet(daSheet, $("dp-add"));
});
daSheet.addEventListener("change", (e) => {
  if (e.target.id === "da-prog") return; // 학과·전공 칸은 콤보가 맡는다
  const keep = { kind: daSheet.querySelector('input[name="da-kind"]:checked')?.value, college: $("da-college").value, prog: daKeep.prog, term: $("da-term").value };
  if (e.target.id === "da-college") keep.prog = "";
  const id = e.target.id || "";
  renderDeptAdd(keep);
  if (id) $(id).focus({ preventScroll: true });
  else daSheet.querySelector(`input[name="da-kind"][value="${keep.kind}"]`)?.focus({ preventScroll: true });
});
$("da-ok").addEventListener("click", () => {
  const kind = daSheet.querySelector('input[name="da-kind"]:checked')?.value || "double", id = daKeep.prog, term = $("da-term").value;
  if (!id || !term) return;
  dd.others.push({ kind, id, term: term === "?" ? null : term });
  daSheet.returnTo = null;
  closeSheet(daSheet);
  renderDeptForm();
  $("dp-add").focus({ preventScroll: true });
});

// ---------------------------------------------------------------- 졸업 요건 탭
// 디자인 124판(규칙 '졸업 요건 탭', 컴포넌트 GradReq. 11/13 밤 사용자가 시안을 보고 정했다: 세그먼트 셋, 성적은 따로 성적 계산기, 들은 과목은 "드랍 여부만")·
// 127판(요건 시트 맨 위 자료 글, 확인 필요 시트의 고지와 출처 알려 주기, 자료 출처의 성적 계산 줄)·128판(출처 여러 줄).
// 계산과 글은 백엔드 requirements.js(update100·101·106·107·108, 레포 docs/requirements.md 2·2-1절): 화면은 받은 글을 그대로 그린다(글을 짓지 않는다).
// 학과·학번·성적을 받는 기능이라 학과·학번과 같이 켠다(deptOn, DEPT_FROM. 그전에는 탭이 셋이고 웹 개발자 메뉴로만 미리 본다).
// 기기 안(ttw.grad): { v, view(마지막 보기), dropped{'학기|과목'}, grades{'학기|과목': 성적}, manual[다른 곳에서 들은 과목], versions{과정: 고른 판}, target(목표 평점),
//   checks{과목 번호: {name, credits}}(요건 시트에서 체크한 과목. 11/16 사용자 "졸업요건은 설명으로 써두지 말고 체크박스로 구성하자"),
//   bachelor{'학기|과목': true | false}(대학원 과목을 졸업 학점에 포함할지. 고른 적이 없는 과목은 없다) }.
// 계정의 졸업 요건 정보와 맞추는 것(update168. view 는 빼고) 말고는 밖으로 보내지 않는다(출처 알려 주기가 미리 채우는 것은 과정·줄 이름과 앱 정보뿐, 법무 11/14)
const GRAD = "grad";
const GRADE_OPTS = ["A+", "A0", "A-", "B+", "B0", "B-", "C+", "C0", "C-", "D+", "D0", "D-", "F", "S", "U"];
const GM_CLS = ["교양", "전필", "전선", "일선", "교직"]; // 다른 곳에서 들은 과목의 이수 구분
// 11/15 사용자: "'요건' 탭은 '졸업 요건'으로", "'들은 과목'은 '수강한 과목'으로 바꾸고, 수강한 과목 탭이랑 성적 탭이랑 합치자", "세번째 탭으로 다음 학기 시간표 추천"
// 셋째는 로드맵(179판, 12/2 사용자 '졸업 요건 탭의 다음 학기를 로드맵으로 바꾸고'. 136~178판은 '다음 학기' 추천 카드). 열쇠 next 는 기기에 둔 마지막 보기라 그대로
const GRAD_VIEWS = [["req", "졸업 요건"], ["taken", "수강한 과목"], ["next", "로드맵"]];
const gradObj = (o) => !!o && typeof o === "object" && !Array.isArray(o);
const CHECK_CODE = /^[A-Za-z0-9.]{1,32}$/; // 체크한 과목의 번호(편람 교과목번호 꼴)
const ROW_KEY = /^[A-Za-z0-9._-]{1,64}\|[A-Za-z0-9._-]{1,96}$/; // 요건 줄 열쇠 '과정 id|요건 id'
const TEPS_SCALES = ["new", "old"]; // 입학 때 TEPS 점수의 시험(New TEPS | 구 TEPS, 아래 tepsScaleOf)
function gradStore() {
  const v = store.get(GRAD, null), ok = gradObj(v);
  return {
    view: ok && GRAD_VIEWS.some(([k]) => k === v.view) ? v.view : ok && v.view === "gpa" ? "taken" : "req", // 옛 성적 보기는 수강한 과목으로
    dropped: ok && gradObj(v.dropped) ? v.dropped : {},
    grades: ok && gradObj(v.grades) ? v.grades : {},
    bachelor: ok && gradObj(v.bachelor) ? v.bachelor : {},
    manual: ok && Array.isArray(v.manual) ? v.manual.filter((m) => gradObj(m) && typeof m.id === "string" && typeof m.name === "string" && SEM_ID.test(m.term)) : [],
    versions: ok && gradObj(v.versions) ? v.versions : {},
    target: ok && Number.isFinite(v.target) ? v.target : null,
    checks: ok && gradObj(v.checks) ? Object.fromEntries(Object.entries(v.checks).filter(([k, c]) => CHECK_CODE.test(k) && gradObj(c))) : {},
    gpaOk: { all: ok && gradObj(v.gpaOk) && v.gpaOk.all === true, major: ok && gradObj(v.gpaOk) && v.gpaOk.major === true }, // 졸업 평점 시트의 두 체크(성적을 다 넣지 않았을 때)
    rowOk: ok && gradObj(v.rowOk) ? Object.fromEntries(Object.entries(v.rowOk).filter(([k, x]) => ROW_KEY.test(k) && x === true)) : {}, // 목록 없는 요건 '이 요건을 채웠어요'(141판)
    // 입학 때 TEPS 점수(162판): 고른 시험(new | old, 고르기 전에는 null 이라 학번으로)과 친 숫자(세 자리까지, 빈 글이 모름)
    // unk: 체크 '몰라요'(177판. 켜면 점수는 빈 글이고 칸이 꺼진다. 셈은 빈 칸과 같다)
    teps: { scale: ok && gradObj(v.teps) && TEPS_SCALES.includes(v.teps.scale) ? v.teps.scale : null,
      score: ok && gradObj(v.teps) && v.teps.unk !== true && typeof v.teps.score === "string" && /^\d{0,3}$/.test(v.teps.score) ? v.teps.score : "",
      unk: ok && gradObj(v.teps) && v.teps.unk === true },
  };
}
const setGrad = (patch) => {
  store.set(GRAD, { v: 1, ...gradStore(), ...patch });
  if (Object.keys(patch).some((k) => k !== "view")) gradSyncSoon(); // 고친 것을 계정에 맞춘다(마지막으로 본 보기는 맞추지 않는다, update168)
};
// 입학 때 TEPS 점수(디자인 162판, 백엔드 update148, 11/23 사용자 '텝스 점수도 받아야 한다. 이거에 따라서 영어 들어야 하는 게 달라지네'): 졸업 요건의 조건부 영어 분야
// (자료 teps_max)를 점수 구간(R.tepsBand)으로 푼다. 성적처럼 이 기기에만 둔다(ttw.grad.teps, 동기화 열쇠 timetables@ 밖. 법무 11/23: 시간표 이미지, 링크, 캘린더 파일,
// 위젯, Tachyon, 의견 보내기와 출처 알려 주기 글에도 넣지 않는다). 빈 칸이 모름(지금처럼 조건 글과 확인 필요)이고, 범위를 넘으면 오류 줄과 함께 빈 칸처럼 센다
/** 고른 시험: 고른 것, 고르기 전에는 학번으로(2019학번부터 New TEPS) */
const tepsScaleOf = (v) => gradStore().teps.scale || (Number(v && v.year) >= 2019 ? "new" : "old");
/** 점수 구간 0~4(모르거나 범위 밖이면 null). 학번도 넘긴다(백엔드 update162: 2014~2023학번은 기초영어 경계가 New TEPS 297 이라 268~297점이 기초영어부터) */
const tepsBandOf = (v) => { const t = gradStore().teps; return t.score ? R.tepsBand(t.score, tepsScaleOf(v), v && v.year) : null; };
/** 범위 밖 오류 글('600점보다 높아요', '990점보다 높아요', '10점보다 낮아요'). 비었거나 맞으면 "" */
function tepsError(score, scale) {
  const [lo, hi] = R.TEPS_RANGE[scale], n = Number(score);
  return !score ? "" : n > hi ? `${hi}점보다 높아요` : n < lo ? `${lo}점보다 낮아요` : "";
}

// 자료: index·common·course_map·ge_areas(교양 영역 과목 표, 백엔드 update128) 는 한 번, 과정 파일은 고른 과정만(programs/<id>.json). 학기 편람은 이 탭이 쓰는 칸만 학기마다 한 번 줄여 둔다
let gradP = null;
const progP = new Map(), gradCourses = new Map();
const gradBase = () => (gradP ||= Promise.all(["index", "common", "course_map"].map((n) => getJson(`data/requirements/${n}.json`))
  .concat(getJson("data/requirements/ge_areas.json").catch(() => null)) // 영역 표가 없으면 영역 목록 없이(옛 묶음)
  .concat(getJson("data/requirements/lecture_lang.json").catch(() => null))) // 학기마다 외국어로 진행된 분반(외국어진행강좌 줄, 백엔드 update135). 없으면 그 줄은 확인 필요
  .then(([index, common, courseMap, geAreas, lectureLang]) => ({ index, common, courseMap, geAreas, lectureLang })).catch((e) => { gradP = null; throw e; }));
function programJson(id) {
  if (!progP.has(id)) progP.set(id, getJson(`data/requirements/programs/${id}.json`).catch((e) => { progP.delete(id); throw e; }));
  return progP.get(id);
}
const gradCourseP = new Map(); // 받는 중인 학기(같은 학기를 두 번 받지 않게)
/** 그 학기 편람에서 이 탭이 쓰는 칸만: 분반·시간은 만들지 않고 줄([번호, 이름, 학과, 학점, 구분, 과정, 분반])에서 바로 읽는다(백엔드 11/17, 사용자 '졸업 요건 로딩이 너무 오래걸림').
 *  받은 편람은 state.cache 에 두어 시간표 탭과 같이 쓴다. 못 받았으면 null(다음에 다시) */
function gradCoursesFor(sem) {
  if (gradCourses.has(sem)) return Promise.resolve(gradCourses.get(sem));
  if (!gradCourseP.has(sem)) {
    gradCourseP.set(sem, (async () => {
      await semReady;
      if (!semListed(sem)) return null;
      const cj = await bookJson(sem), slim = new Map();
      for (const c of cj.courses || []) slim.set(c[0], { name: c[1], credit: c[3], cls: c[4], dept: c[2], level: c[5] });
      gradCourses.set(sem, slim);
      return slim;
    })().catch(() => null).finally(() => gradCourseP.delete(sem)));
  }
  return gradCourseP.get(sem);
}
/** 졸업 요건 기본 자료와 고른 과정 파일을 받기 시작한다(기다리지 않음). 탭을 열 때, 그리고 앱을 켜고 조금 뒤 미리(학과·학번을 넣은 기기만) */
function gradWarm(v) {
  gradBase().catch(() => null);
  catalogData().catch(() => null);
  for (const id of [v.major && v.major.id, ...(v.others || []).map((o) => o.id)]) {
    if (id && !/^u-/.test(String(id)) && (!cat || cat.programs[id])) programJson(id).catch(() => null);
  }
}

/** 지금 듣는 학기: 학사일정에 그 기간이 있으면 그것(보강 기간까지), 없으면 달로(3월~6월 20일 1학기, 9월~12월 21일 2학기, 그 사이는 계절학기).
 *  들은 과목은 이 학기까지의 대표 시간표에서 모은다(뒤 학기의 시간표는 계획이라 넣지 않는다) */
function termNow(calendar) {
  const today = kstToday();
  for (const [t, info] of Object.entries((calendar && calendar.terms) || {})) {
    const end = (info.makeup && info.makeup[1]) || info.end;
    if (info.start && end && info.start <= today && today <= end) return t;
  }
  const [y, m, d] = today.split("-").map(Number), md = m * 100 + d;
  return md < 301 ? `${y - 1}-W` : md < 621 ? `${y}-1` : md < 901 ? `${y}-S` : md < 1222 ? `${y}-2` : `${y}-W`;
}
/** 입학한 해부터 지금 학기까지의 정규 학기: 대표 시간표가 없는 정규 학기는 들은 과목에 빈 카드로 보인다 */
function regularTerms(year, cur) {
  const out = [];
  for (let y = Number(year); y <= Number(String(cur).slice(0, 4)); y++) for (const s of ["1", "2"]) if (R.termOrder(`${y}-${s}`) <= R.termOrder(cur)) out.push(`${y}-${s}`);
  return out;
}
/** 고른 학과·학번 → 계산할 과정(첫째가 주전공, 그다음 다른 주전공·복수전공·부전공을 고른 차례로). 자료가 없는 과정(전공 미정, index 의 data 가 false)은 뺀다.
 *  판은 입학·전공 진입·선발 학기로 고르고(pickVersionFor), 학과가 더 새 판을 허락하면(choices 둘 이상) 기기에 둔 고른 판. 주전공에 자료가 없으면 null */
async function gradPicks(v, base) {
  const ix = new Map((base.index.programs || []).map((p) => [p.id, p]));
  const has = (id) => !!(ix.get(id) && ix.get(id).data && cat.programs[id]);
  // 전공을 아직 안 정함(학과(부) id u-…, 백엔드 update128, 사용자 11/16 '아예 없는 것도 있냐'): 그 학과(부)의 과정 하나로 공통(졸업 학점·평점·교양)만 센다(geOnly: 전공 묶음 없음)
  let mid = v.major.id, geOnly = false, unitName = null;
  if (!has(mid) && /^u-/.test(String(mid))) {
    const unit = (cat.colleges || []).flatMap((c) => c.units || []).find((u) => u.id === mid);
    const live = (id) => { const e = (cat.programs[id] || {}).exists_for; return !e || (e[0] <= v.year && v.year <= e[1]); };
    const proxy = unit && (unit.programs || []).find((id) => has(id) && live(id));
    if (proxy) [mid, geOnly, unitName] = [proxy, true, unit.name];
  }
  if (!has(mid)) return null;
  const others = (v.others || []).filter((o) => has(o.id));
  const role0 = others.some((o) => o.kind !== "major") ? "parallel" : "single";
  const list = [{ id: mid, role: role0, title: geOnly ? unitName : progShort(mid), majorEntryYear: Number.isInteger(v.major.entry) ? v.major.entry : null, geOnly }];
  for (const o of others) {
    list.push(o.kind === "major" ? { id: o.id, role: role0, title: progShort(o.id), selectionTerm: o.term || null }
      : { id: o.id, role: o.kind === "minor" ? "minor" : "double", title: `${progShort(o.id)} ${KIND_NAME[o.kind]}`, selectionTerm: o.term || null });
  }
  const progs = await Promise.all(list.map((p) => programJson(p.id)));
  const chosen = gradStore().versions;
  const picks = list.map((p, i) => {
    const program = progs[i], newer = cat.programs[p.id].newer || null;
    const own = R.pickVersionFor(program, { entryYear: v.year, majorEntryYear: p.majorEntryYear ?? null,
      selectionYear: p.selectionTerm ? Number(p.selectionTerm.slice(0, 4)) : null }).version;
    // 고를 수 있는 판은 자기 판에서 센다(고른 더 새 판에서 세면 자기 판이 빠진다)
    const choices = own ? R.versionChoices(program, own, { newer, entryYear: v.year, role: p.role, selectionTerm: p.selectionTerm })
      .map((c) => ({ key: c.version.entry_years.join("-"), label: c.label, version: c.version })) : [];
    const hit = choices.find((c) => c.key === chosen[p.id]) || choices[0] || null;
    return { ...p, program, newer, entryYear: v.year, version: hit ? hit.version : null, own, choices, choice: hit ? hit.key : "" }; // own: 교양 줄은 자기 판(백엔드 update128)
  });
  // 이 학생에게 걸리는 줄만 남긴다(백엔드 update263 의 fitPicks): 자유전공학부 학생이 고른 주전공에서 그 단과대학 신입생의 줄을 빼고, 주전공이 둘이면 역할이 parallel 이 된다.
  // gradView 는 스스로 거르지만 전공 평점(majorTests)은 이 목록을 그대로 쓴다. 엔진에 아직 없으면 그대로 돌려준다
  return R.fitPicks ? R.fitPicks(picks) : picks;
}
/** 요건 보기의 계산(엔진 gradView). 졸업 요건 탭(renderGrad)과 남은 요건 과목(reqCompute)이 같은 값을 넘긴다: 추천이 줄을 따로 계산하면 탭에 없는 요건의 과목이 나온다
 *  (전공을 아직 안 정한 학생에게 그 학부 첫 전공의 과목이 나오고, 입학 때 TEPS 와 '이 요건을 채웠어요'도 보지 않았다). counted: 판이 있는 과정(gradPicks), grades: 평점(추천에는 없어도 된다).
 *  areas(교양 영역 표)는 이론과 실험을 합친 과목을 수강한 것도 알게 하고, 학과와 학번에 넣은 학년(grade, gradeYear)은 1, 2학년 때 수강한 대학원 과목을 가른다(update274) */
const gradCount = (v, base, counted, records, same, cur, grades = null) => R.gradView({
  picks: counted.map((p) => ({ program: p.program, version: p.version, role: p.role, title: p.title, entryYear: p.entryYear, selectionTerm: p.selectionTerm || null, newer: p.newer, geOnly: !!p.geOnly,
    own: p.own || null })), records, grades, common: base.common, sameCourse: same, gpaChecks: gradStore().gpaOk, rowChecks: gradStore().rowOk, areas: base.geAreas,
  lectureLang: base.lectureLang, teps: tepsBandOf(v), currentTerm: cur, grade: v.grade, gradeYear: v.gradeYear });
/** 들은 과목 기록(requirements.js tidyRecords 꼴): 지금 학기까지 학기마다 대표 시간표의 과목(직접 넣은 일정은 빼고. 학점·이수 구분·개설 학과·이수과정은 그 학기 편람,
 *  편람에 없으면 시간표에 적어 둔 값)과 다른 곳에서 들은 과목. 드랍, 성적, 졸업 학점에 포함할지(toBachelor. 고른 적이 없으면 없다)는 기기에 둔 값이고 rk 는 그것을 두는 열쇠('학기|과목'),
 *  prim 은 학기마다 대표 시간표가 있는지 */
// 들은 과목의 편람 칸 {'학기|과목': [이름, 학점, 구분, 학과, 과정]}: 다음부터는 학기 편람(학기마다 모든 학과 과목)을 받지 않고 이것으로 바로 그린다
// (사용자 11/17 '졸업 요건 로딩이 너무 오래걸림', '해당하는 학과만 쓰면 되니까'). 편람과 맞춰 보기는 그린 뒤 하루 한 번 뒤에서(gradRefresh)
const GRAD_INFO = "gradInfo", GRAD_INFO_AT = "gradInfoAt";
/** 성적이나 드랍을 넣은 '학기|과목'인가 */
const gradMarked = (g, k) => GRADE_OPTS.includes(g.grades[k]) || g.dropped[k] === true;
/** 대표 시간표가 없는 학기(시간표를 지웠거나 다른 기기에서 옴)의 들은 과목: 그 학기에 성적이나 드랍을 넣은 과목(교과목번호 차례). 12/2 사용자 '뭐 어쨌든 기기에는 성적이
 *  남아있도록 손을 보긴 해야할 듯', 디자인 12/2: 대표 시간표가 있는 학기는 그 시간표 기준이고(뺀 과목의 성적은 지우지 않아 다시 넣으면 돌아온다), 없는 학기만 이것으로 그 장을 만든다 */
function markedCourses(g, sem) {
  const head = `${sem}|`, codes = new Set();
  for (const k of [...Object.keys(g.grades), ...Object.keys(g.dropped)]) if (k.startsWith(head) && k.length > head.length && gradMarked(g, k)) codes.add(k.slice(head.length));
  return [...codes].sort().map((course) => ({ course, no: null }));
}
async function gradRecords(cur, { refresh = null } = {}) { // refresh: 편람과 다시 맞춰 볼 학기(Set)
  await semReady;
  const g = gradStore(), records = [], prim = new Map();
  const sems = state.semesters.map(([id]) => id).filter((id) => SEM_ID.test(id) && R.termOrder(id) <= R.termOrder(cur));
  const lists = sems.map((sem) => {
    const t = T.parseList(store.get(semKey(T.STORE_KEYS.list, sem), []), sem).find((x) => x.primary && !x._newer);
    prim.set(sem, !!t);
    return [sem, t ? t.items.filter((it) => !it.custom && it.course) : markedCourses(g, sem)];
  });
  const saved = store.get(GRAD_INFO, {}), info = {};
  const known = (sem, it) => Array.isArray(saved && saved[`${sem}|${it.course}`]);
  // 편람을 받을 학기: 기기에 둔 칸이 모자라거나 이미 받아 둔 학기(시간표 탭에서 연 학기), 맞춰 보기. 받을 것은 한꺼번에(차례로 기다리면 학기 수만큼 느려진다)
  const want = lists.map(([sem, items]) => items.length > 0 && ((refresh && refresh.has(sem)) || gradCourses.has(sem) || state.cache.has(sem) || !items.every((it) => known(sem, it))));
  const maps = await Promise.all(lists.map(([sem], i) => (want[i] ? gradCoursesFor(sem) : null)));
  for (const [i, [sem, items]] of lists.entries()) {
    const byId = maps[i];
    for (const it of items) {
      const k = `${sem}|${it.course}`, got = byId && byId.get(it.course);
      const row = got ? [got.name, got.credit, got.cls, got.dept, got.level] : known(sem, it) ? saved[k] : null;
      if (row) info[k] = row;
      const c = row ? { name: row[0], credit: row[1], cls: row[2], dept: row[3], level: row[4] } : null, rk = k;
      records.push({ code: it.course, name: (c && c.name) || it.name || it.course, credits: Number(c ? c.credit : it.credit) || 0, cls: (c && c.cls) || it.cls || "",
        dept: (c && c.dept) || "", level: (c && c.level) || "학사", term: sem, dropped: !!g.dropped[rk], grade: GRADE_OPTS.includes(g.grades[rk]) ? g.grades[rk] : undefined, rk,
        toBachelor: g.bachelor[rk], no: it.no || null }); // 분반: 외국어진행강좌는 그 학기 그 분반의 강의 언어로 센다(백엔드 update135)
    }
  }
  // 다른 곳에서 들은 과목(학점 교류·교환·대학원): 다른 학교 학점이라 평점에는 넣지 않는다(성적 보기의 계산 기준)
  for (const m of g.manual) {
    records.push({ code: `manual:${m.id}`, name: m.name, credits: Number(m.credits) || 0, cls: GM_CLS.includes(m.cls) ? m.cls : "", dept: "", level: "학사", term: m.term,
      manual: true, source: "domestic", rk: `manual|${m.id}`, mid: m.id });
  }
  // 요건 시트에서 체크한 과목(11/16): 학기·성적을 모른다(term null 은 가장 앞 학기로 쳐서, 같은 과목이 시간표에도 있으면 시간표 쪽이 남는다).
  // 요건과 들은 학점에는 세고 평점·학기 목록에는 넣지 않는다(renderGrad)
  for (const [code, c] of Object.entries(g.checks)) {
    records.push({ code, name: String(c.name || code), credits: Number(c.credits) || 0, cls: "", dept: "", level: "학사", term: null, checked: true, rk: `check|${code}` });
  }
  const changed = JSON.stringify(info) !== JSON.stringify(saved || {});
  if (changed) store.set(GRAD_INFO, info);
  // 기기에 둔 칸만으로 그린 학기(편람과 아직 안 맞춰 봄)
  const cachedOnly = lists.filter(([, items], i) => items.length > 0 && !maps[i]).map(([sem]) => sem);
  return { records, prim, changed, cachedOnly };
}
/** 기기에 둔 칸으로 그린 뒤, 하루 한 번 올해·지난해 학기만 그 학기 편람과 맞춰 본다(뒤에서, 3초 뒤). 바뀐 칸이 있으면 다시 그린다.
 *  그보다 앞 학기는 칸이 모자랄 때만 받는다(지난 편람은 거의 안 바뀐다). 편람으로 다 그렸으면 오늘은 맞춘 것으로 친다 */
function gradRefresh(cur, cachedOnly) {
  const today = kstToday(), y = Number(String(cur).slice(0, 4));
  if (!cachedOnly.length) { store.set(GRAD_INFO_AT, today); return; }
  const recent = new Set(cachedOnly.filter((s) => Number(s.slice(0, 4)) >= y - 1));
  if (!recent.size || store.get(GRAD_INFO_AT, "") === today) return;
  setTimeout(async () => {
    const r = await gradRecords(cur, { refresh: recent }).catch(() => null);
    if (!r) return;
    if (!r.cachedOnly.some((s) => recent.has(s))) store.set(GRAD_INFO_AT, today);
    if (r.changed && $("grad-body") && gradNow) renderGrad();
  }, 3000);
}

let gradSeq = 0, gradNow = null; // 늦게 끝난 계산은 버린다. gradNow: 지금 그린 값(요건 시트·팝업이 쓴다)
let gradLoadAt = 0; // '불러오는 중' 줄이 뜬 때(performance.now, 151판: 뜨면 0.2초 이상 둔다)
let gradTermAt = null; // 수강한 과목에서 가로로 넘겨 보던 학기(다시 그려도 그대로. 처음은 가장 새 학기)
let gradSrc = null; // 자료 출처의 졸업 요건·성적 계산 줄 { req, gpa }(디자인 124·127판 InfoList. 받기 전 null, 받는 중 false)
let rmSrc = null; // 자료 출처의 로드맵 줄의 글들(R.roadmapSources 의 text, 디자인 182판. 법무 12/3: 로드맵 맨 아래와 정보의 자료 출처에 둘 다. 받기 전 null, 받는 중 false)
/** 자료 출처 줄 글: 요건 자료의 해와 기준일(index.json), 성적 계산의 학사 안내·수강편람과 그 기준일(common.json).
 *  요건 줄은 문서 11/23 글(법무 11/17 스누지니 출처 꼴, 백엔드 update131·135): 교과과정 해설·학과 누리집·학교 공지(해, 기준일)와 스누지니 전공 탐색(해, 확인한 날).
 *  스누지니 확인일은 백엔드가 index.json 에 넣으면(snugenie_checked_on, 해는 snugenie_year) 그것, 아직이면 조사한 날 11월 17일(조사_스누지니_20261117) */
const SNUGENIE_CHECKED = "2026-11-17";
function gradSources(base) {
  const book = String(((base.common.sources || {}).pyeonram || {}).title || "").replace(/^[^,]*,\s*/, "");
  const ix = base.index, year = (y) => (y ? `${y}학년도, ` : "");
  return {
    req: `서울대학교 교과과정 해설, 학과 홈페이지와 학교 공지(${year(ix.data_year)}${monthDay(ix.checked_on)} 기준), `
      + `스누지니 전공 탐색 졸업이수규정, 전공 교과목(${year(ix.snugenie_year || ix.data_year)}${monthDay(ix.snugenie_checked_on || SNUGENIE_CHECKED)} 확인)`,
    gpa: `서울대학교 학사 안내(성적·학점)${book ? `와 ${book}` : ""}(${monthDay(base.common.checked_on)} 기준)`, // 괄호 안은 실제로 본 페이지 이름(134판, 법무 11/15)
  };
}
/** 졸업 요건 탭을 그린다. 고칠 때마다 다시 부른다(초점은 같은 data-gk 의 새 요소로, 스크롤 자리는 그대로). renewed: 켜 둔 채 편람이 바뀌어서 부르면(rmRenew) 그 학기들 */
async function renderGrad({ renewed = null } = {}) {
  const seq = ++gradSeq, body = $("grad-body");
  askOsHint(); // 출처 알려 주기의 앱 정보(운영체제 판)
  const retried = body.contains(document.activeElement) && document.activeElement.dataset.gk === "retry"; // 다시 시도로 왔다(또 못 받으면 그 단추로 초점)
  // 처음 그릴 때 자료를 받는 동안은 친구 화면과 같은 한 줄 '불러오는 중'(151판, 사용자 11/17 '무리면 로딩 화면을 넣는 게 좋을 듯'): 0.5초가 넘으면 뜨고
  // 뜨면 0.2초 이상 둔다(점검표 17). 앞서 부른 것이 띄워 둔 줄은 그대로 두고 그 뜬 때부터 센다
  const loading = !gradNow && !body.querySelector(".gr-head, .gr-loading") ? setTimeout(() => {
    if (seq !== gradSeq || gradNow) return;
    gradLoadAt = performance.now();
    body.replaceChildren(h("div", { class: "fr-load gr-loading" }, h("span", { class: "spinner small", "aria-hidden": "true" }), h("span", {}, "불러오는 중"))); // 스피너 16(152판, 친구 줄과 같게)
    announce("불러오는 중");
  }, 500) : null;
  // 그 자리를 다른 그림으로 바꾸기 전: '불러오는 중'이 떠 있으면 뜬 지 0.2초가 될 때까지 기다린다. 그새 다시 그리기 시작했으면 false
  const settle = async () => {
    clearTimeout(loading);
    const wait = body.querySelector(".gr-loading") ? gradLoadAt + 200 - performance.now() : 0;
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    return seq === gradSeq;
  };
  const empty = async (text, button = null) => {
    if (!(await settle())) return;
    gradNow = null;
    body.classList.remove("gr-body"); // 넓은 화면에서도 가운데 한 칸(198판)
    body.replaceChildren(h("div", { class: "gr-empty" }, icon(TAB_ICON.grad[0], 32), h("p", {}, text), button));
    if (screen === "rmap") back();
  };
  const v = deptOn() ? deptSaved() : null;
  if (!v) return empty("학과와 학번을 아직 넣지 않았어요", h("button", { type: "button", class: "btn-primary", "data-go": "dept", "data-gk": "dept" }, "학과와 학번 넣기"));
  // 받지 못했다(151판, 친구 화면과 같은 꼴): 오프라인이면 같은 한 줄 '연결되면 불러와요'(연결되면 저절로 다시 그린다, 아래 online),
  // 그 밖은 '졸업 요건을 불러오지 못했어요'(on-bg-danger)와 작은 텍스트 버튼 '다시 시도'
  const failed = async () => {
    if (!(await settle())) return;
    gradNow = null;
    const off = navigator.onLine === false;
    body.classList.remove("gr-body");
    body.replaceChildren(off ? h("div", { class: "fr-load gr-off" }, h("span", {}, "연결되면 불러와요"))
      : h("div", { class: "ranks-more fr-fail" }, h("p", { class: "error-line" }, "졸업 요건을 불러오지 못했어요"),
        h("button", { type: "button", class: "btn-text", "data-retry": "1", "data-gk": "retry" }, "다시 시도")));
    if (screen === "rmap") back();
    if (retried) body.querySelector('[data-gk="retry"]')?.focus({ preventScroll: true });
    announce(off ? "연결되면 불러와요" : "졸업 요건을 불러오지 못했어요", off ? "status" : "alert");
  };
  // 한꺼번에 받기 시작한다: 요건 기본 자료·학과 목록·고른 과정 파일과, 학사일정 → 들은 과목의 학기 편람(전에는 하나씩 차례로 기다렸다, 사용자 11/17)
  gradWarm(v);
  const recP = calendarData().catch(() => null).then((cal) => { const cur = termNow(cal); return gradRecords(cur, { refresh: renewed && new Set(renewed) }).then((x) => ({ cal, cur, ...x })); });
  recP.catch(() => null); // 아래에서 기다린다(그 전에 끝나 실패해도 처리되지 않은 거부로 남지 않게)
  let base, picks;
  try {
    [base] = await Promise.all([gradBase(), catalogData()]);
    const [lo, hi] = base.index.cohorts || [2019, 2026];
    if (v.year < lo || v.year > hi) return empty("아직 이 학번의 졸업 요건 정보가 없어요");
    picks = await gradPicks(v, base);
  } catch { return failed(); }
  if (seq !== gradSeq) return;
  if (!picks || !picks[0].version) return empty("아직 이 학과와 학번의 졸업 요건 정보가 없어요");
  const { cal, cur, records, prim, cachedOnly } = await recP;
  if (seq !== gradSeq || !(await settle())) return;
  gradRefresh(cur, cachedOnly);
  const counted = picks.filter((p) => p.version);
  const same = R.buildSameCourse(base.courseMap, counted.map((p) => p.program));
  // 과정마다 '이 과목은 전공인가'(counted 와 같은 차례, 백엔드 update238): 다른 학과 과목은 학과가 정한 인정 한도까지만. 전공 학점과 같은 과목만 전공 평점에 들게 체크한 과목까지(records) 넣고 고른다
  const major = R.majorTests(records, counted, { sameCourse: same, rules: base.common, grade: v.grade, gradeYear: v.gradeYear });
  // 체크한 과목(학기·성적 모름)은 요건과 들은 학점에만 센다: 평점·학기 목록은 시간표와 직접 넣은 과목으로(recs)
  const recs = records.filter((r) => !r.checked);
  const anyGrade = recs.some((r) => r.grade);
  // 평점(백엔드 update121 finalTerms): 학기 평점은 재수강해서 빠진 앞 수강을 뺀다(11/16 사용자 "평점 계산도 재수강한 과목은 반영하지 말고"). 직전 두 학기(다음 학기 학점 상한)는
  // 학사 규정대로 재수강으로 무효가 된 성적도 넣는다(2026-2 수강신청 안내). 전체·전공 평점은 원래 나중 성적만
  const grades = anyGrade ? R.gpa(recs, { sameCourse: same, isMajor: major[0], finalTerms: true }) : null;
  const view = gradCount(v, base, counted, records, same, cur, grades);
  // 학과의 '전체·전공 평점 2.0 이상' 줄(자료 same_as: "grad-gpa", update127)은 공통 '졸업 평점'과 같은 사실이라 과정 묶음에서 뺀다(요건 수·띠에도 안 센다. 디자인 148판 ④)
  const sameAs = new Map(counted.map((p) => [p.program.id, new Set((p.version.requirements || []).filter((x) => x.same_as).map((x) => String(x.id)))]));
  for (const b of view.bundles) {
    const drop = sameAs.get(b.kind === "common" ? counted[0].program.id : b.id);
    if (drop && drop.size) b.rows = b.rows.filter((r) => !drop.has(String(r.id)));
  }
  // 규정이 아직 없는 학번(256판, 백엔드 update252): 가장 새 규정으로 계산한다는 줄이 공통 묶음에 온다(notice). 요건이 아니라서 빼고(요건 수, 띠, 확인 필요에도 안 센다) 머리 아래에 한 번 적는다
  const notes = view.bundles.flatMap((b) => b.rows.filter((r) => r.notice)).map((r) => r.sheet.detail);
  if (notes.length) for (const b of view.bundles) b.rows = b.rows.filter((r) => !r.notice);
  // 과정 묶음의 줄 차례(11/17 사용자 '전공마다 학점, 전공필수, … 이런 순서가 통일되도록'): 자료 차례 대신 종류 차례 rqRank, 같은 차례 안에서는 자료 차례
  for (const b of view.bundles) {
    const p = b.kind === "program" && counted.find((x) => x.program.id === b.id);
    if (!p) continue;
    const raw = new Map((p.version.requirements || []).map((x) => [String(x.id), x]));
    b.rows = b.rows.map((r, i) => ({ r, i, k: rqRank(raw.get(String(r.id)) || {}, r.name) })).sort((a, z) => a.k - z.k || a.i - z.i).map((x) => x.r);
  }
  const taken = R.takenTerms(recs, { sameCourse: same, currentTerm: cur, entryYear: v.year, grade: v.grade, gradeYear: v.gradeYear });
  const others = anyGrade ? counted.slice(1).map((p, i) => ({ short: progShort(p.id), gpa: R.gpa(recs, { sameCourse: same, isMajor: major[i + 1], finalTerms: true }).major })) : [];
  // 요건 시트의 체크박스: 시간표·직접 넣은 과목으로 들은 것(끌 수 없음, 그 학기)과 체크로만 들은 것. 여러 학기 수강하는 과목은 체크한 학기를 보고 시간표의 학기를 나머지 칸에 넣어서
  // 엔진이 계산한 것을 쓴다(백엔드 update244. currentTerm 과 꼭 같이 쓴다)
  const fixed = view.fixed;
  const g = gradStore(), now = { v, base, picks: counted, records: recs, all: records, view, taken, grades, others, cur, cal, prim, same, fixed }; // cal: 학기 자료(못 받았으면 null)
  // 편람은 바뀌었어도 요건과 수강한 과목이 그대로면 그려 둔 것을 둔다(새로 만들면 톡백이 듣던 자리를 잃는다, setKids). 로드맵은 새 편람으로 다시 짜야 한다
  if (renewed && gradNow && g.view !== "next" && rmInputs(now) === rmInputs(gradNow)) return;
  // 담은 과목이 바뀌어 로드맵을 새로 짜야 하면 앞서 그린 것을 둔 채 탭부터 바꿔 보이고 짠다(짜는 동안 화면이 멈춰 누른 탭이 늦게 바뀌었다)
  if (g.view === "next" && gradNow && rmKept && rmKept.inputs !== rmInputs(now)) {
    await nextPaint();
    if (seq !== gradSeq) return;
  }
  gradNow = now;
  const had = body.contains(document.activeElement) ? document.activeElement.dataset.gk : null;
  body.classList.add("gr-body"); // 넓은 화면: 본문이 width-result 를 다 쓴다(198판)
  const free = gradHold();
  const earned = [...gradLost(view, "uncounted"), ...gradLost(view, "excluded")].reduce((n, x) => n + (Number(x.credits) || 0), view.total); // 졸업 학점에서 빠진 과목의 학점까지: 빼면 아래 학기 학점의 합과 맞지 않는다(라이팅 12/25)
  body.replaceChildren(
    h("div", { class: "gr-head" }, h("div", { class: "t" }, h("span", { class: "sem" }, deptLabel(v)), h("span", { class: "nm" }, `이수 학점 ${earned}`))),
    ...notes.map((t) => h("p", { class: "gr-note" }, t)), // 로드맵의 공유 버튼이 밀리지 않게 .gr-head 밖에
    h("fieldset", { class: "gr-seg" }, h("legend", { class: "sr-only" }, "졸업 요건 보기"),
      h("div", { class: "seg" }, GRAD_VIEWS.map(([k, t]) => h("label", {},
        h("input", { type: "radio", name: "gr-view", value: k, checked: g.view === k, "data-gk": `seg:${k}` }), t)))),
    h("div", { class: g.view === "next" ? "gr-view rm-view" : "gr-view" }, g.view === "taken" ? gradTakenView(g) : g.view === "next" ? gradRoadmapView() : gradReqView()),
  );
  gradPager();
  if (screen === "rmap") renderRmFull(); else rmMapReady();
  free();
  paintRmShare();
  if (had) body.querySelector(`[data-gk="${CSS.escape(had)}"]`)?.focus({ preventScroll: true });
}
/** 수강했지만 졸업 학점(view.total)에 들지 않는 과목 [{ code, name, credits, term }](졸업 학점 줄의 시트). kind "uncounted": 인정되지 않는 과목(주전공의 규정이 뺀 과목, 백엔드 update242. 1, 2학년 때
 *  수강한 대학원 과목, update274), "excluded": 학생이 졸업 학점에 포함하지 않은 대학원 과목(update274) */
function gradLost(view, kind) {
  const common = view.bundles.find((b) => b.id === "common"), row = common && common.rows.find((r) => r.id === "grad-credits");
  return (row && row.sheet[kind]) || [];
}
/** 다시 그리는 동안 스크롤 자리를 지킨다(돌려주는 것을 부르면 끝난다). 로드맵의 판은 넣은 뒤 자리를 놓아야(rmMapPaint) 높이가 생기는데, 사파리는 그사이 페이지가 짧아지면
 *  스크롤 자리를 당기고 되돌리지 않는다(QA 12/17): 앞의 높이를 붙잡아 둔다. 새 사파리는 판이 커질 때 그 아래 글을 따라 내려가기도 해서 그 맞추기(overflow-anchor)도 끈다 */
function gradHold() {
  const body = $("grad-body"), { style } = body;
  Object.assign(style, { minHeight: `${body.offsetHeight}px`, overflowAnchor: "none" });
  return () => { body.getBoundingClientRect(); Object.assign(style, { minHeight: "", overflowAnchor: "" }); };
}
/** 머리 줄 오른쪽 끝의 공유(디자인 185판): 로드맵 보기에 짠 것이 그려져 있을 때만(자료를 받는 동안과 못 짰을 때는 .rm-wait, 넣을 과목과 자리가 없으면 .rm-none 이 있다).
 *  내 시간표의 공유와 같은 버튼이고 로드맵 이미지(openRmImage)를 연다 */
function paintRmShare() {
  const body = $("grad-body"), head = body.querySelector(".gr-head"), view = body.querySelector(".gr-view.rm-view");
  if (!head) return;
  const on = !!(view && !view.querySelector(".rm-wait, .rm-none") && gradNow && gradNow.rm), b = head.querySelector(".gr-share");
  head.classList.toggle("has-share", on);
  if (on && !b) head.append(h("button", { type: "button", class: "icon-btn gr-share", "aria-label": "공유", "aria-haspopup": "dialog", "data-rmshare": "1", "data-gk": "rm-share" }, icon(I.share, 24)));
  else if (!on && b) b.remove();
}

/** 수강한 과목의 학기 넘기기(11/16 사용자 '학기마다 성적 입력하는 건 좌우로 넘길 수 있도록'): 학기마다 한 장(옛 학기 → 새 학기)을 가로로 늘어놓은 칸 .gr-track 을
 *  창 .gr-port 안에서 옮겨 한 장씩 보인다. 처음 안내와 같은 꼴(translateX, dur-move 200ms, 손가락을 따라 끌다가 놓으면 넘김): 11/17 사용자 '넘기는 속도가 너무 느림. 답답해'로
 *  브라우저 scroll-snap(멈추는 움직임이 느리다) 대신. 처음은 보던 학기(gradTermAt, 없으면 가장 새 학기). 손가락으로 밀거나(세로로 먼저 움직이면 놓아 둔다: 페이지 세로 스크롤,
 *  .gr-port 는 touch-action: pan-y) 학기 제목 줄 양끝의 이전·다음(창에 하나씩 두어 넘겨도 제자리, 12/1 사용자. 첫·끝 장에서는 그쪽을 흐리게, disabled), 아래 점.
 *  보이는 장 밖은 inert(Tab·스크린리더는 보이는 장만).
 *  칸 높이는 폰에서는 가장 긴 학기(flex 칸이라 알아서, 11/16 사용자 '가장 긴 목록 기준으로 칸 크기를 정해줘. 남는 만큼은 여백으로'), 넓은 화면에서는 보이는 학기만큼이다
 *  (199판, 12/15 사용자 '수강한 과목 탭은 이제 가장 긴 목록에 세로 폭 안 맞춰도 되겠다 그럼'). 오른쪽(평점과 다른 곳에서 수강한 과목)보다 짧아도 늘이지 않는다
 *  (12/23 사용자 '?? 이건 여백이 왜저래'. 205판은 오른쪽만큼 늘여서 과목이 적은 학기는 카드 아래가 비었다).
 *  탭 사이 밀어 넘기기는 이 안에서 하지 않는다(data-noswipe) */
function gradPager(pg = $("grad-body").querySelector(".gr-pager")) {
  if (!pg) return;
  const port = pg.querySelector(".gr-port"), track = port.querySelector(".gr-track"), slides = [...track.children], n = slides.length, dots = [...pg.querySelectorAll(".gr-dots > span")];
  const btns = [...port.querySelectorAll(":scope > [data-pg]")]; // 이전·다음(창에 하나씩, 제자리)
  let at = slides.findIndex((s) => s.dataset.term === gradTermAt), drag = null, dragged = false;
  if (at < 0) at = n - 1;
  // 넓은 화면의 높이: 창은 보이는 장만큼이다(12/23 사용자 '?? 이건 여백이 왜저래'. 205판은 오른쪽만큼 늘였다). 오른쪽 카드들은 창이 길든 짧든 제 크기이고(12/23 사용자 '크기 유지하도록 해줘', style.css),
  // 제목 '평점'은 그 장의 제목만큼(좁거나 글자가 크면 두 줄)이라 두 카드의 위 끝이 맞는다. 점은 창 바로 아래(--gr-h, style.css). 넘기면 dur-move 로 바뀌고, 끄는 동안은 옆 장까지 본다.
  // 장은 창만큼 늘어나 있어서 잴 때만 제 높이로 둔다. 폰은 가장 긴 장 그대로(높이를 주지 않는다)
  const cols = pg.closest(".gr-cols"), title = cols.querySelector(".gr-gpa").firstElementChild;
  const fit = (...js) => {
    if (!twoPane.matches) { port.style.height = title.style.minHeight = ""; pg.style.removeProperty("--gr-h"); return; }
    const line = slides[at].firstElementChild.offsetHeight;
    track.style.alignItems = "flex-start";
    const tall = Math.max(0, ...js.filter((j) => slides[j]).map((j) => slides[j].offsetHeight));
    track.style.alignItems = "";
    port.style.height = `${tall}px`;
    pg.style.setProperty("--gr-h", `${tall}px`);
    title.style.minHeight = `${line}px`;
  };
  if (window.ResizeObserver) { // 글자 크기나 폭이 바뀌어 제목이나 목록의 높이가 바뀌면 다시 맞춘다(끄는 동안은 그대로). 이때는 움직이지 않고 바로(199판 .is-still). 장은 넘기는 동안에도 창을 따라 바뀌어서 보지 않는다
    const ro = new ResizeObserver(() => {
      if (!port.isConnected) { ro.disconnect(); return; }
      if (drag && drag.on) return;
      cols.classList.add("is-still");
      fit(at);
      port.getBoundingClientRect();
      cols.classList.remove("is-still");
    });
    slides.forEach((x) => x.querySelectorAll("h2, .list, .empty").forEach((e) => ro.observe(e)));
  }
  // 그 장으로: 보던 학기, 다른 장은 inert, 점, 이전·다음의 흐림. 옛 장 안에 있던 초점(밀어서 넘긴 성적 칸)은 민 쪽 단추로, 흐려진 단추에 있던 초점은 다른 쪽으로.
  // 단추·밀기로 넘기면 읽어 준다
  const go = (i, say) => {
    i = Math.max(0, Math.min(n - 1, i));
    const a = document.activeElement, dir = i < at ? "-1" : "1", from = slides[at] && slides[at].contains(a) && i !== at;
    at = i;
    gradTermAt = slides[i].dataset.term;
    track.style.transform = `translateX(${-i * 100}%)`;
    fit(i);
    slides.forEach((s, j) => { s.inert = j !== i; });
    dots.forEach((d, j) => d.classList.toggle("is-on", j === i));
    for (const b of btns) {
      const to = i + Number(b.dataset.pg), off = to < 0 || to > n - 1;
      b.disabled = off;
      b.classList.toggle("is-off", off);
    }
    if (from || (btns.includes(a) && a.disabled)) (btns.find((b) => b.dataset.pg === (from ? dir : a.dataset.pg === "1" ? "-1" : "1") && !b.disabled) || btns.find((b) => !b.disabled))?.focus({ preventScroll: true });
    if (say) announce(slides[i].getAttribute("aria-label"));
  };
  track.classList.add("is-still"); // 처음 자리는 옮기는 모습 없이(높이도)
  cols.classList.add("is-still");
  go(at, false);
  track.getBoundingClientRect();
  track.classList.remove("is-still");
  cols.classList.remove("is-still");
  port.addEventListener("click", (e) => {
    const b = e.target.closest("[data-pg]");
    if (dragged) { dragged = false; return; } // 화살표 위에서 밀었다: 놓을 때의 누름은 넘기지 않는다(밀기가 이미 넘겼다)
    if (b && !b.disabled && at + Number(b.dataset.pg) !== at) go(at + Number(b.dataset.pg), true);
  });
  // 밀어 넘기기(처음 안내와 같다): 8 넘게 가로로 움직이면 끌고, 놓을 때 폭의 20% 넘게 또는 24 넘게 빠르게(0.4/ms) 밀었으면 넘긴다. 첫·끝 장 바깥으로는 1/3 만 끌린다
  port.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    dragged = false;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), on: false, dx: 0, v: 0 };
  });
  port.addEventListener("pointermove", (e) => {
    const d = drag;
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { drag = null; return; }
      if (Math.abs(dx) < 8) return;
      d.on = true;
      try { port.setPointerCapture(e.pointerId); } catch { /* 이미 놓았다 */ }
      track.classList.add("is-drag");
      window.getSelection()?.removeAllRanges();
    }
    d.dx = (at === 0 && dx > 0) || (at === n - 1 && dx < 0) ? dx / 3 : dx;
    d.v = dx / Math.max(1, performance.now() - d.t);
    const side = dx < 0 ? 1 : -1;
    if (d.side !== side) { d.side = side; fit(at, at + side); } // 잴 때마다 배치를 다시 셈해서 미는 쪽이 바뀔 때만
    track.style.transform = `translateX(calc(${-at * 100}% + ${d.dx}px))`;
  });
  const up = (e) => {
    const d = drag;
    if (!d || e.pointerId !== d.id) return;
    drag = null;
    if (!d.on) return;
    dragged = true;
    setTimeout(() => { dragged = false; }, 0); // 누름이 오지 않는 밀기(화살표 밖)도 다음 누름을 막지 않게
    track.classList.remove("is-drag");
    const w = port.clientWidth || 1, fling = e.type === "pointerup" && (Math.abs(d.dx) > w * 0.2 || (Math.abs(d.dx) > 24 && Math.abs(d.v) > 0.4));
    const to = fling ? at + (d.dx < 0 ? 1 : -1) : at;
    go(to, Math.max(0, Math.min(n - 1, to)) !== at);
  };
  port.addEventListener("pointerup", up);
  port.addEventListener("pointercancel", up);
}

const GRV = { met: "is-ok", left: "is-left", check: "is-ask" }; // 값 글자(141판): 충족 success 500, 남음 warning 500, 확인 필요 text3(태그 없이)
/** 상태 동그라미(141판 svg.gr-st 22): 충족은 success 원에 on-success 체크, 남음은 fill 2.8 둘레에 warning 호(센 값 ÷ 기준, 0 이면 호 없음), 확인 필요는 muted 1.7 점선.
 *  색은 style.css 의 svg.gr-st 클래스(고대비에서는 시스템 색). 숫자만 넣는 고정 그림이다 */
function grSt(kind, frac = 0) {
  const head = '<svg class="gr-st" width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">';
  if (kind === "met") return svg(`${head}<circle class="st-ok" cx="11" cy="11" r="11"/><path class="st-ck" d="M6.4 11.3l3.1 3.1 6.1-6.5" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`);
  if (kind === "left") {
    const c = 2 * Math.PI * 8.6, f = Math.min(0.95, Math.max(0, Number(frac) || 0)); // 남았는데 다 찬 호로 보이지 않게(학점·과목 단위가 다를 때)
    const arc = f > 0 ? `<circle class="st-arc" cx="11" cy="11" r="8.6" fill="none" stroke-width="2.8" stroke-linecap="round" stroke-dasharray="${(f * c).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 11 11)"/>` : "";
    return svg(`${head}<circle class="st-ring" cx="11" cy="11" r="8.6" fill="none" stroke-width="2.8"/>${arc}</svg>`);
  }
  return svg(`${head}<circle class="st-ask" cx="11" cy="11" r="9.2" fill="none" stroke-width="1.7" stroke-dasharray="3.1 2.7"/></svg>`);
}
/** 줄의 센 값과 기준 {have, need, unit}: 엔진이 progress 를 주면 그것, 아니면 시트 합 글('18학점 중 12학점 · 6학점 남음', '3분야 중 1분야 · …')에서. 모르면 null */
function grProgress(r) {
  const p = r.progress || (r.sheet && r.sheet.progress);
  if (p && Number.isFinite(p.have) && Number.isFinite(p.need) && p.need > 0) return p;
  const m = /^(\d+(?:\.\d+)?)(\S+) 중 (\d+(?:\.\d+)?)\2(?:\s|$)/.exec((r.sheet && r.sheet.summary) || "");
  return m && Number(m[1]) > 0 ? { need: Number(m[1]), have: Number(m[3]), unit: m[2] } : null;
}
const grKind = (r) => (r.value.kind === "met" || r.value.kind === "left" ? r.value.kind : "check");
/** 요건 줄(141판 .info-row.gr-row 64): 앞 상태 동그라미, 이름, 같은 색 값, 꺾쇠. 누르면 요건 시트. 과정 이름은 묶음 제목이라 줄에 두지 않는다(11/16 사용자 '학과별로 다시 나눠') */
function grRow({ b, r }) {
  const k = grKind(r), key = `${b.id}|${r.id}`, p = k === "left" ? grProgress(r) : null;
  return h("li", {}, h("button", { type: "button", class: "info-row gr-row", "aria-label": r.aria, "data-rq": key, "data-gk": `rq:${key}` },
    grSt(k, p ? p.have / p.need : 0), h("span", { class: "gr-name" }, r.name), h("span", { class: `v ${GRV[k]}` }, r.value.text), icon(I.right, 20)));
}

/** 넓은 화면에서 나란히 두는 묶음(디자인 198판 '넓은 화면', style.css .gr-cols): 묶음마다 한 칸, 빈 묶음은 뺀다. 하나뿐이면 한 칸이 폭을 다 쓰고, 폰에서는 이어진 하나로 보인다.
 *  names: 묶음마다 놓이는 자리가 다를 때 칸에 하나씩 더 다는 클래스(수강한 과목, 205판) */
const grCols = (cols, cls = "", names = []) => h("div", { class: `gr-cols${cls}` }, cols.map((c, i) => (c.length ? h("div", { class: ["gr-col", names[i]].filter(Boolean).join(" ") }, c) : null)));

/** 요건 보기(141판에 과정별 묶음. 11/16 사용자: 요건 줄 왼쪽 띠를 보고 "야 이거 별로임", 디자인 시안 셋 가운데 "가 다 합쳐줘", "충족 옆에 체크 표시는 빼고",
 *  상태별 묶음을 보고 "졸업요건 학과별로 나눠뒀던 건 왜 다 하나로 합쳤냐 다시 나눠"): 맨 위 요약 카드 .gr-sum('2개 충족' + '요건 13개 중', 칸 띠 충족 → 남음 → 확인 필요와
 *  풀이. 다 채우면 '모든 요건 충족'·'요건 13개를 다 채웠어요'), 묶음마다(공통 → 주전공 → 다른 전공. 시안 가) 제목·판(.count, 고를 수 있으면 선택칸)·오른쪽 '1/5'
 *  (다 채우면 '✓ 모두 충족')과 카드의 요건 줄(자료 차례). 맨 아래 추정 문구와 기준 줄(자료 출처로). 다음 학기 추천은 셋째 보기(11/15) */
function gradReqView() {
  const { view, picks, base } = gradNow;
  const mainLabel = (view.bundles.find((b) => b.kind === "program") || {}).label || null; // 공통 줄도 주전공 판으로 센다
  const all = view.bundles.flatMap((b) => b.rows.map((r) => ({ b, r })));
  const met = all.filter((x) => grKind(x.r) === "met"), left = all.filter((x) => grKind(x.r) === "left"), ask = all.filter((x) => grKind(x.r) === "check");
  const done = all.length > 0 && met.length === all.length;
  const segs = h("div", { class: "gr-segs", "aria-hidden": "true" }, met.map(() => h("i", { class: "ok" })), left.map(() => h("i", { class: "left" })), ask.map(() => h("i", {})));
  // 카드 전체를 글 하나가 덮고, 풀이의 '남음 11', '확인 필요 1'까지 읽는다(251판)
  const sum = (said, big, rest) => [srRow(...said), h("p", { class: "t", "aria-hidden": "true" }, h("b", {}, big), h("span", {}, rest)), segs];
  const out = [done
    ? h("div", { class: "gr-sum is-done" }, sum(["모든 요건 충족", `요건 ${all.length}개를 다 채웠어요`], "모든 요건 충족", `요건 ${all.length}개를 다 채웠어요`))
    : h("div", { class: "gr-sum" }, sum([`요건 ${all.length}개 중 ${met.length}개 충족`, left.length > 0 && `${left.length}개 남음`, ask.length > 0 && `${ask.length}개 확인 필요`], `${met.length}개 충족`, `요건 ${all.length}개 중`),
      h("p", { class: "gr-key", "aria-hidden": "true" }, met.length ? h("span", {}, h("i", { class: "ok" }), `충족 ${met.length}`) : null,
        left.length ? h("span", {}, h("i", { class: "left" }), `남음 ${left.length}`) : null, ask.length ? h("span", {}, h("i", {}), `확인 필요 ${ask.length}`) : null))]; // 0 인 것은 뺀다(143판)
  const cols = [[], []]; // 넓은 화면에서 나란히 두는 묶음(198판): 공통 | 과정들. 폰에서는 이어진 하나로 보인다
  for (const b of view.bundles) {
    const col = cols[b.kind === "common" ? 0 : 1];
    const p = b.kind === "program" ? picks.find((x) => x.program.id === b.id) : null;
    const label = b.kind === "common" ? mainLabel : b.label;
    const ver = p && p.choices.length > 1
      ? srName(`${b.title} 규정`, h("select", { class: "browse-select gr-ver", id: `gr-ver-${b.id}`, "data-ver": b.id, "data-gk": `ver:${b.id}` },
        p.choices.map((c) => h("option", { value: c.key, selected: c.key === p.choice }, c.label))))
      : label ? h("span", { class: "count" }, label) : null;
    // 오른쪽 '1/5'(채운 수/요건 수, 읽기는 '요건 5개 중 1개 충족'), 다 채우면 '✓ 모두 충족'(시안 가)
    const n = b.rows.filter((r) => grKind(r) === "met").length, full = b.rows.length > 0 && n === b.rows.length;
    const prog = !b.rows.length ? null : full ? h("span", { class: "gr-prog is-done" }, icon(I.check, 16), "모두 충족")
      : [h("span", { class: "gr-prog", "aria-hidden": "true" }, `${n}/${b.rows.length}`), h("span", { class: "sr-only" }, `요건 ${b.rows.length}개 중 ${n}개 충족`)];
    // 제목 글과 판은 한 덩이 .gr-gt(144판): 한 줄에 들지 않으면 판이 다음 줄로 가고 '1/5'는 첫 줄 오른쪽에 남는다(폭 320 에서 '0/5'만 홀로 넘어가던 것)
    col.push(h("h2", { class: "section-title" }, h("span", { class: "gr-gt" }, b.title, ver), prog));
    // 규칙 설명(요건이 아닌 학과 규칙: 한 번만 이수·이름 바뀜·겹쳐 인정 같은 것, 백엔드 update135 bundle.rules): 줄·요건 수·띠에 넣지 않고 과정 카드 아래
    // 텍스트 버튼 '이수 규칙 N개' + 꺾쇠 16(디자인 148판, 작업 자료 '졸업 요건 영역과 규칙\02' 가운데), 누르면 이수 규칙 시트(paintRules)
    const rules = b.kind === "program" ? b.rules || [] : [];
    const rulesBtn = rules.length ? h("button", { type: "button", class: "btn-text gr-rules", "data-rules": b.id, "data-gk": `rules:${b.id}` },
      `이수 규칙 ${rules.length}개`, icon(I.right, 16)) : null;
    if (!b.rows.length) { if (rulesBtn) col.push(rulesBtn); continue; }
    const card = (rows) => h("div", { class: "card info-list" }, h("ul", { class: "list" }, rows.map((r) => grRow({ b, r }))));
    // 공통 묶음의 교양 줄은 목록 이름 '교양 36학점 이상' 아래 따로 된 카드(11/17 사용자: 교양 학점 시트의 틀을 보고 '두 번째 사진이 첫 번째 내용을 풀어쓴 거 아닌가',
    // '두번째 사진의 목록 이름으로 교양~~~ 을 달면'. 시안 셋 가운데 '나': 교양 학점 줄도 그 목록의 첫 줄). 졸업 학점·졸업 평점은 위 카드
    const ge = b.kind === "common" ? geGroup(b.rows) : null;
    if (ge) col.push(card(b.rows.filter((r) => !ge.rows.includes(r))), h("h3", { class: "gr-sub" }, ge.name), card(ge.rows));
    else col.push(card(b.rows));
    if (rulesBtn) col.push(rulesBtn);
  }
  out.push(grCols(cols));
  out.push(h("p", { class: "gr-foot" }, "학교가 공개한 문서를 바탕으로 추정한 결과예요. 학번과 학과, 개별 인정(동일 과목과 대체 과목, 학점 인정)에 따라 다를 수 있어요. 졸업 사정은 학과와 마이스누에서 최종 확인해 주세요."));
  const basis = R.basisText(base.index);
  out.push(h("p", { class: "gr-foot" }, basis ? `${basis} · ` : "", h("a", { href: "#sources", "data-go": "sources", "data-gk": "sources" }, "자료 출처")));
  return out;
}

/** 과정 묶음의 줄 차례(11/17 사용자 '전공마다 학점, 전공필수, … 순서가 통일되도록'). x = 자료의 요건 줄(type·sum·목록), name = 줄 이름.
 *  0 전체 학점(복수·부전공 줄, 전공 전체 학점 합) → 1 전공필수 → 2 선택필수·분야 → 3 전공선택 → 4 그 밖의 과목 요건(목록·학점 합) → 5 졸업논문
 *  → 6 과목이 아닌 조건(외국어진행강좌·생명존중 같은 것). 종류가 '그 밖'인 줄은 이름에 전공필수·전공선택이 있으면 그 차례(단일전공 전공필수 46학점 같은 합 글) */
function rqRank(x, name = "") {
  const t = x.type, s = x.sum || null, ex = x.extra || {};
  if (t === "double" || t === "minor" || (s && s.of === "major" && !(s.cls || []).length)) return 0;
  if (t === "major_required") return 1;
  if (t === "major_choose" || t === "distribution") return 2;
  if (t === "major_elective") return 3;
  if (t === "thesis") return 5;
  if (/전공필수/.test(name)) return 1;
  if (/전공선택/.test(name)) return 3;
  return !x.foreign && (s || (x.courses || []).length || (ex.groups || []).length || (ex.paths || []).length) ? 4 : 6;
}

/** 공통 묶음의 교양 줄(주전공 판의 type ge): { name: '교양 36학점 이상'(교양 전체 합 줄의 기준 학점, 없으면 '교양'), sum: 그 합 줄,
 *  rows: [합 줄, 나머지는 자료 차례] }. 합 줄은 sum.of = ge 이고 after 가 없는 것('자유 선택 교양'은 after 가 있다). 교양 줄이 둘보다 적으면 null */
function geGroup(rows) {
  const raw = (r) => rqRaw("common", String(r.id)) || {};
  const ge = rows.filter((r) => raw(r).type === "ge");
  if (ge.length < 2) return null;
  const sum = ge.find((r) => { const s = raw(r).sum; return !!s && s.of === "ge" && s.after == null; }) || null;
  const n = sum ? Number(raw(sum).min_credits) : 0;
  return { name: n > 0 ? `교양 ${n}학점 이상` : "교양", sum, rows: sum ? [sum, ...ge.filter((r) => r !== sum)] : ge };
}

/** 체크한 과목이 든 요건 '동물생명공학전공 전공필수'(요건 차례로 처음 것: 과목 목록·분야·갈래). 없으면 '졸업 요건에서 체크' */
function checkHome(code) {
  const { view, same } = gradNow, k = same(code);
  for (const b of view.bundles) {
    for (const r of b.rows) {
      const raw = rqRaw(b.id, String(r.id));
      if (!raw) continue;
      const ex = raw.extra || {}, lists = [raw.courses || [], ...(ex.groups || []).map((g) => g.courses || []), ...(ex.paths || []).map((p) => p.courses || []),
        ...((r.sheet && r.sheet.groups) || []).map((g) => g.courses || [])]; // 교양 영역 과목(엔진 시트, update128)
      if (lists.some((l) => l.some((c) => [c.code, ...(c.alt_codes || [])].some((x) => same(x) === k)))) return `${b.title} ${r.name}`;
    }
  }
  return "졸업 요건에서 체크";
}

/** 수강한 과목 보기(11/15 사용자: 들은 과목과 성적을 합침): 맨 위 평점 카드(gpaCard), 학기마다(새 학기 먼저) 제목·센 학점·그 학기 평점과 과목 줄.
 *  줄 오른쪽 선택칸 하나에 성적(A+~U)과 '드랍'(드랍하면 성적은 지우고 요건에서 뺀다). 다른 곳에서 들은 과목은 빼기 ×. 대표 시간표가 없는 정규 학기는 빈 카드와 시간표 만들기.
 *  대학원 과목은 줄 아래에 칸 '졸업 학점에 포함'이 하나 더 있다(디자인 268, 269판, 백엔드 update274): 학점을 학사 졸업 학점과 석사 수료 학점 가운데 하나에만 넣을 수 있어 학생이 고른다. 이 칸은 졸업 학점과
 *  요건, 전공 평점만 바꾸고 학기 학점, 이수 학점, 전체 평점은 그대로다. 고를 것이 없는 줄(1, 2학년 때 수강한 과목, 드랍, F, U, 재수강해서 빠진 과목)에는 엔진이 bachelor 를 주지 않는다.
 *  맨 아래 카드 '+ 다른 곳에서 들은 과목', 법무 문구(11/13)와 계산 기준 */
function gradTakenView(g) {
  const { taken, v, cur, prim, records, grades } = gradNow;
  const byTerm = new Map(taken.terms.map((t) => [t.term, t]));
  // 옛 학기 → 새 학기(가로로 넘긴다. 처음은 가장 새 학기: gradPager)
  const terms = [...new Set([...taken.terms.map((t) => t.term), ...regularTerms(v.year, cur).filter((t) => !prim.get(t))])]
    .sort((a, b) => R.termOrder(a) - R.termOrder(b));
  const pager = [], cked = []; // 넓은 화면(205판)에서는 왼쪽 학기 넘기기, 오른쪽 평점과 다른 곳에서 수강한 과목, 그 아래 온 폭에 체크한 과목. 문서 차례는 폰의 차례다
  const by = new Map(taken.tidy.replaced.map((x) => [x.index, x.by])); // 재수강해서 빠진 기록 → 다시 들은 학기
  const bad = new Set((gradNow.view.ineligible || []).map((x) => `${x.term}|${x.code}`)); // 수강부적격 영어 과목의 기록(학기|번호, 180판·update172)
  const lost = new Set(gradLost(gradNow.view, "uncounted").map((x) => `${x.term}|${x.code}`)), lostMark = (key) => lost.has(key) && RQ_WHY.early; // 디자인 243판, update242. 체크한 과목은 학기가 null
  // 과목 줄의 글: 이름과 그 뒤 빨간 표시들 '(2025년 겨울학기 재수강)', 작은 글. 읽는 글 하나로 덮는다: '생물학 1, 2025년 겨울학기 재수강, 교양, 2학점'(srRow. 성적 칸이나 × 는 따로)
  const text = (name, marks, meta) => h("span", { class: "b" }, srRow(name, marks, meta),
    h("span", { class: "t", "aria-hidden": "true" }, name, marks.filter(Boolean).map((x) => [" ", h("span", { class: "rt" }, `(${x})`)])),
    h("span", { class: "m", "aria-hidden": "true" }, meta));
  const pages = terms.map((term) => {
    const page = []; // 이 학기 한 장: 제목 줄, 재수강 안내 한 줄, 과목 카드(대표 시간표가 없으면 빈 카드)
    const t = byTerm.get(term), tg = grades && grades.byTerm[term];
    // 학기 평점에서 뺀 재수강 과목이 있으면 제목 바로 아래 한 줄 '재수강한 과목은 반영하지 않았어요'(늘 보인다. 11/16 사용자: 처음엔 평점 옆 ? 를 눌러 폈는데
    // '물음표 저런식으로 하지 말고 저 문장은 띄워줘')
    const why = t && tg && tg.gpa != null && t.rows.some((r) => by.has(r.index));
    // 제목은 초점을 받을 수 있게(tabindex -1): 성적으로 만든 장에서 줄이 빠지면 다음 줄이 없을 때 초점이 여기로(디자인 180판, 아래 data-mark)
    page.push(h("h2", { class: "section-title", tabindex: "-1", "data-gk": `term:${term}` }, R.termName(term),
      t ? h("span", { class: "count" }, `${t.text}${tg && tg.gpa != null ? ` · 평점 ${tg.gpa.toFixed(2)}` : ""}`) : null));
    if (why) page.push(h("p", { class: "gr-tip" }, "재수강한 과목은 반영하지 않았어요"));
    if (!t) {
      const can = state.semesters.some(([x]) => x === term);
      page.push(h("div", { class: "card gr-none" }, h("p", { class: "empty" }, "대표 시간표가 없어요"),
        can ? h("button", { type: "button", class: "btn-text small", "data-make": term, "data-gk": `make:${term}` }, "시간표 만들기") : null));
      return page;
    }
    page.push(h("div", { class: "card" }, h("ul", { class: "list" }, t.rows.map((r) => {
      const rec = records[r.index], again = by.get(r.index);
      // 재수강해서 빠진 과목: 이름 옆 빨간 '(2025년 겨울학기 재수강)', 메타는 '교양 · 2학점'만(11/16 사용자 "재수강은 저런식으로 빨간 글씨로 써줘. 문장형으로 하지 말고")
      const meta = again ? `${r.cls ? `${r.cls} · ` : ""}${r.credits}학점` : r.meta;
      const key = `${rec.term}|${rec.code}`, say = "졸업 학점에 포함";
      return h("li", { class: "tk" }, text(r.name, [again && `${R.termName(again)} 재수강`, bad.has(key) && "수강부적격", lostMark(key)], meta),
        rec.manual
          ? h("button", { type: "button", class: "icon-btn remove", "aria-label": `${r.name} 빼기`, "data-del": rec.mid, "data-gk": `del:${rec.mid}` }, icon(I.x, 20))
          : srName(`${r.name} 성적`, h("select", { class: "browse-select", id: `gr-mark-${r.index}`, "data-mark": rec.rk, "data-gk": `mark:${rec.rk}` },
            h("option", { value: "", selected: !rec.dropped && !rec.grade }, "성적"), GRADE_OPTS.map((x) => h("option", { value: x, selected: !rec.dropped && rec.grade === x }, x)),
            h("option", { value: "drop", selected: !!rec.dropped }, "드랍"))),
        r.bachelor == null ? null : h("label", { class: "check" }, srName(`${r.name}, ${say}`, h("input", { type: "checkbox", id: `gr-deg-${r.index}`, checked: r.bachelor, "data-deg": rec.rk, "data-gk": `deg:${rec.rk}` })),
          h("span", { "aria-hidden": "true" }, say)));
    }))));
    return page;
  });
  const lead = h("p", { class: "gr-lead" }, "학기별 대표 시간표 기준");
  if (terms.length) {
    // 학기 넘기기(11/16 사용자 '학기마다 성적 입력하는 건 좌우로 넘길 수 있도록'): 이끄는 글, 가로 칸에 학기마다 한 장, 아래 점(gradPager).
    // 학기가 하나여도 이 꼴이고 이전·다음은 꺼서 흐리게(12/3 사용자 '좌우로 넘기는 화살표는 하나만 있더라도 비활성화 된 상태로 항상 켜둬'). 점은 장이 둘 이상일 때만
    // 이전·다음은 학기 제목 줄 양끝(11/16 사용자 그림 '화살표 위치 저렇게', '저 빨간 라인 넘어가지 않았으면': 칸과 화살표 모두 본문 양끝 선 안, style.css).
    // 화살표는 장 밖 창(.gr-port)에 하나씩 두어 제자리에 있고 학기 제목, 메타, 과목 카드만 넘어간다(12/1 사용자 '저 빨간색 안에 있는 요소만 움직이게 해줘. 화살표는 움직이지 말고'.
    // 그 전에는 장마다 화살표가 있어 같이 밀렸다). 창 안이라 화살표 위에서 밀어도 넘어간다('물론 스와이프도 되어야 함'). 첫 장의 이전·끝 장의 다음은 흐리게 두고
    // 누르지 않는다(.is-off + disabled: Tab 에서 빠지고 '사용할 수 없음'으로 읽힌다. 11/16 사용자 '맨 끝 학기여도 화살표는 없애진 마. 차라리 색을 옅게 하던지'. gradPager 가 장마다 바꾼다)
    const n = terms.length, arrow = (d) => h("button", { type: "button", class: `icon-btn gr-pbtn ${d < 0 ? "is-prev" : "is-next"}`,
      "data-pg": String(d), "aria-label": d < 0 ? "이전 학기" : "다음 학기", "data-gk": `pg:${d}` }, icon(d < 0 ? I.left : I.right, 24));
    pager.push(h("div", { class: "gr-pager", "data-noswipe": "" }, lead,
      h("div", { class: "gr-port" }, arrow(-1), arrow(1), h("div", { class: "gr-track" }, terms.map((term, i) => h("div", { class: "gr-slide", role: "group", "aria-label": `${R.termName(term)}, ${n}개 중 ${i + 1}번째`, "data-term": term },
        pages[i])))), // 단추는 장 앞(Tab 차례는 전처럼 이전, 다음, 그 장의 성적)
      h("div", { class: "gr-dots", "aria-hidden": "true", hidden: n < 2 }, terms.map(() => h("span", {})))));
  } else pager.push(lead);
  // 졸업 요건에서 체크한 과목(141판): 학기 묶음 뒤, 머리 'n과목', 줄 메타는 그 과목이 든 요건과 학점 '동물생명공학전공 전공필수 · 3학점', × '유기화학 체크 풀기'.
  // 학점·요건에는 세고 평점에는 넣지 않는다. 시간표에도 있는 과목은 거기서 센다(여기 넣지 않는다). 여러 학기 체크한 과목은 한 줄이다('피아노과 전공필수 · 2학점씩 4개 학기', 디자인 247판)
  const cks = rqLines(gradNow.view.ticked.map((c) => ({ ...c, off: lost.has(`null|${c.code}`) && "early" })));
  if (cks.length) {
    cked.push(h("h2", { class: "section-title" }, "체크한 과목", h("span", { class: "count" }, `${cks.length}과목`)));
    cked.push(h("div", { class: "card" }, h("ul", { class: "list" }, cks.map((c) => h("li", { class: "tk" },
      text(c.name || c.code, [rqOff(c)], [checkHome(c.code), c.turns ? c.turns.text : c.credits != null ? `${c.credits}학점` : null].filter(Boolean).join(" · ")),
      h("button", { type: "button", class: "icon-btn remove", "aria-label": `${c.name || c.code} 체크 풀기`, "data-unck": c.code, "data-gk": `unck:${c.code}` }, icon(I.x, 20)))))));
  }
  const more = h("div", { class: "card info-list" }, h("ul", { class: "list" }, h("li", {},
    h("button", { type: "button", class: "add-row", "data-gm": "1", "data-gk": "gm" }, icon(I.plus, 20), "다른 곳에서 수강한 과목"))));
  // 제목 '평점'은 넓은 화면에서만 보인다(205판: 왼쪽 학기 제목과 한 줄).
  // 졸업 요건 정보를 맞추는 기기에서는 마지막 문장(이 기기에만 고지)을 두지 않는다(법무 12/2, 178판)
  return [grCols([[h("h2", { class: "section-title" }, "평점"), gpaCard(g)], pager, cked, [more]], " is-taken", ["gr-gpa", "gr-sem", "gr-cked", "gr-more"]),
    h("p", { class: "gr-foot" }, `직접 넣은 성적으로 계산한 참고값이에요. 공식 성적과 평점은 마이스누(mySNU)에서 확인해 주세요.${gradSyncing() ? "" : " 성적은 이 기기에만 저장돼요."}`),
    h("p", { class: "gr-foot" }, "A+ 4.3 ~ F 0 · S와 U는 빼고, 재수강은 나중 성적만 · 다른 학교 학점은 넣지 않음")];
}

// ---------------------------------------------------------------- 로드맵(디자인 179·180판, 백엔드 update171 R.planRoadmap. docs/requirements.md '로드맵')
// 12/2 사용자 '보낸 사진들처럼 자신의 상황에 맞는 로드맵을 짜주는 기능이 있었으면 좋겠음. 이건 졸업 요건 탭의 다음 학기를 로드맵으로 바꾸고 거기서 보여주면 될 것 같다.
// 졸업 목표 시기를 정하면 정해진 조건들을 만족하면서 시간이 겹치지 않도록 로드맵을 짜주는', 답 '전선은 과목으로 채우고, 교양 영역은 지성의 열쇠 3학점 같은 자리로'.
// 12/3 '다음 학기 짜주는 건 틀이라도 남겨는 놓자'(180판), 12/15 '그냥 가로로 길게 모든 학기를 배치하자'(194판: 180~193판의 한 장씩 넘기기 대신 가로 판).
// 셋째 보기(136~178판은 다음 학기 카드 하나): 위에서 아래로 다음 학기 카드(그대로, 시간표 짜기), 조건 카드 둘(졸업 목표, 학기당 최대 학점. 199판부터 하나씩이고
// 넓은 화면에서는 나란히), 있을 때만 못 채울 때의 띠와 옮긴 과목, 가로 판(아래 rmMapView), 넣지 못한 과목, 따로 확인할 요건, 추정 고지. 열리는 학기와 권장 학년은 offers.json(258KB, 로드맵을 열 때만 받는다),
// 시간 겹침은 학기마다 목록에서 가장 늦은 같은 학기 편람(2027-1 이면 2026-1, 여름학기와 겨울학기도)으로 엔진이 본다. 고른 것과 옮기거나 바꾼 과목은 이 기기에만 둔다(ttw.roadmap. 계정의 졸업 요건
// 자료 맞추기에도 넣지 않는다, 백엔드 12/2). 백엔드 update175(12/3): 졸업 목표는 재학연한까지, 계절학기 장, 외국어 진행 강좌 채우기. 목표까지 졸업 못 할 때 알림은 디자인 판 뒤
const ROADMAP = "roadmap";
/** 고른 졸업 목표(to, 정규 학기 'YYYY-1'·'YYYY-2')와 학기당 최대 학점(max. 둘 다 고르기 전에는 null), 옮긴 과목 { 과목 열쇠: 학기 },
 *  바꾼 과목 { 새 과목 열쇠: 그 과목이 대신한 원래 과목 열쇠. 정해진 목록이 있는 자리에서 고른 과목이면 null }(221판).
 *  12/24 까지는 최대 학점을 cap 에 두었고 고르지 않아도 18을 적었다: 거기 있는 18은 고르지 않은 것으로 본다 */
function rmStore() {
  const v = store.get(ROADMAP, null), ok = gradObj(v), some = (x, fine) => (ok && gradObj(x) ? Object.fromEntries(Object.entries(x).filter(([, y]) => fine(y))) : {});
  return { to: ok && typeof v.to === "string" && /^\d{4}-[12]$/.test(v.to) ? v.to : null, max: (ok && (v.max ?? (v.cap === 18 ? null : v.cap))) || null,
    moves: some(v?.moves, (t) => /^\d{4}-[12SW]$/.test(t)), swaps: some(v?.swaps, (k) => k === null || (typeof k === "string" && k !== "")) };
}
/** 학기당 최대 학점: 12학점부터 21학점까지 고르고, 학기 상한이 그보다 높은 과정은 그 상한까지(의예과 23, 수의학과 25, 의학과 26). 고르기 전에는 그 과정의 학기 상한(대부분 18)이다.
 *  의학과를 18로 두면 전공필수가 다 들어가지 않는다(백엔드 12/24) */
function rmCaps() {
  const { base } = termLimit(), { max } = rmStore(), list = range(12, Math.max(21, base));
  return { list, cap: list.includes(max) ? max : base };
}
/** 학년을 세는 기준(백엔드 update175): 학과와 학번에 넣은 학년(deptGrade)과 그 해(latestYear). 휴학이나 병역으로 쉰 해는 재학연한에 들지 않아 학번으로 세면 목표가 잘린다.
 *  학년을 넣지 않았으면 null(엔진이 학번으로 센다) */
const rmGradeAt = () => (Number(gradNow.v.grade) ? { year: latestYear(), grade: deptGrade(gradNow.v) } : null);
/** 첫 학기(다음 정규 학기), 고를 졸업 목표(첫 학기부터 재학연한 마지막 학년의 2학기: 학사 8년, 복수전공(연합전공 포함)이 있으면 9년, 학칙 제53조. R.roadmapTargets,
 *  사용자 12/3 '졸업 목표는 최대 학년까지로 해줘. 6학년으로 제한하지 말고', 백엔드 update175), 고른 목표(없거나 고를 수 없으면 그 과정 마지막 학년의 2학기,
 *  R.defaultRoadmapTarget). 학년 수와 재학연한은 과정마다 다르다(R.roadmapYears, QA 12/15: 건축학전공 5년, 약학과 6년, 예과 2년. 그 함수가 없는 엔진이면 4학년과 학사 재학연한) */
function rmTerms() {
  const { v, cur, base, picks } = gradNow, from = R.nextRegularTerm(cur), at = rmGradeAt(), g = at ? { grade: at.grade, gradeYear: at.year } : {};
  const Y = R.roadmapYears ? R.roadmapYears(picks[0].program, base.common) : { max: ((base.common || {}).enrollment || {}).years };
  const list = R.roadmapTargets(v.year, from, { ...g, extend: (v.others || []).some((o) => o.kind === "double"), years: Y.max });
  const targets = list.length ? list : [from], saved = rmStore().to, dflt = R.defaultRoadmapTarget(v.year, from, { ...g, years: Y.years });
  return { from, targets, to: targets.includes(saved) ? saved : targets.includes(dflt) ? dflt : targets[targets.length - 1] };
}
/** 학기 이름 '3학년 1학기', 계절학기는 '3학년 여름학기'(R.roadmapTermName, 넣은 학년으로 센다. 학년을 모르면 '2027년 1학기') */
const rmTermName = (term) => { const at = rmGradeAt(); return R.roadmapTermName(term, { entryYear: gradNow.v.year, ...(at ? { gradeAt: at } : {}) }); };

let rmOffersP = null, rmOffers = null; // 열리는 학기 표(R.offerTable). 받으면 rmOffers
let rmTracksP = null, rmTracks; // 교과과정 이수표준형태(tracks.json, 64KB, update172. 법무 12/3 됨). 받기 전 undefined, 못 받으면 null(편람 학년으로 짠다)
const rmBookP = new Map(), rmBook = new Map(); // 시간 겹침을 볼 편람(학기 → parseCourses 결과). 받는 중, 받은 것
function rmOfferTable() {
  if (rmOffers) return Promise.resolve(rmOffers);
  return (rmOffersP ||= getJson("data/requirements/offers.json").then((j) => (rmOffers = R.offerTable(j))).catch((e) => { rmOffersP = null; throw e; }));
}
function rmTrackTable() {
  if (rmTracks !== undefined) return Promise.resolve(rmTracks);
  return (rmTracksP ||= getJson("data/requirements/tracks.json").then((j) => (rmTracks = j), () => (rmTracks = null)));
}
/** 첫 학기 편람이 나와 있으면 그 학기(엔진 actual: 그 학기는 그 편람으로 본다. 없는 과목은 그 학기에 안 열리고 시간도 그 편람, update172) */
const rmReal = (from) => (R.hasCoursebook({ list: state.semesters }, from) ? from : null);
/** 시간 겹침을 볼 편람: 1학기, 2학기, 여름학기, 겨울학기마다 학기 목록에서 가장 늦은 진짜 편람(미리 보기 칸은 뺀다. 계절학기는 백엔드 update175) */
function rmBasisTerms() {
  const out = {};
  for (const [sem, , b] of state.semesters) {
    const m = /^\d{4}-([12SW])$/.exec(sem);
    if (m && !b && (!out[m[1]] || R.termOrder(sem) > R.termOrder(out[m[1]]))) out[m[1]] = sem;
  }
  return out;
}
function rmCourses(sem) {
  if (rmBook.has(sem)) return Promise.resolve(rmBook.get(sem));
  if (!rmBookP.has(sem)) {
    rmBookP.set(sem, (async () => {
      const list = semListed(sem) ? parseCourses(await bookJson(sem)) : [];
      rmBook.set(sem, list);
      return list;
    })().catch((e) => { rmBookP.delete(sem); throw e; }));
  }
  return rmBookP.get(sem);
}
/** 로드맵을 짜는 데 쓰는 편람의 학기들 */
const rmNeeds = () => { const bt = rmBasisTerms(); return [...new Set([bt[1], bt[2], bt.S, bt.W, rmReal(rmTerms().from)].filter(Boolean))]; };
/** 켜 둔 채 새 편람이 나왔거나 편람이 바뀌었다(useIndex. old: 받아 둔 것이 옛것인 학기). 보고 있으면 다음 학기 카드는 스낵바와 함께 바로, 로드맵은 새 편람을 받은 뒤에 바꾼다(그동안 앞의 것을 둔다).
 *  보고 있지 않거나 받지 못했으면 옛 편람만 버린다. 다음에 그릴 때 받는다 */
async function rmRenew(old) {
  const shown = () => !!gradNow && (screen === "grad" || screen === "rmap");
  if (shown()) inPlace(() => { const card = $("grad-body").querySelector(".gr-next"); if (card) mergeInto(card, rmNextCard()); });
  const need = shown() && rmBook.size ? rmNeeds().filter((sem) => old.includes(sem) || !rmBook.has(sem)) : [];
  const got = await Promise.all(need.map(async (sem) => [sem, parseCourses(await bookJson(sem))])).catch(() => null);
  for (const sem of old) rmBook.delete(sem);
  for (const [sem, list] of got || []) rmBook.set(sem, list);
  while (got && shown() && document.querySelector("dialog[open]")) await sleep(300); // 아래 판이나 시트로 보던 과목은 닫을 때까지 둔다
  rmKept = null; // 어느 학기로 짰는지만 견주므로(rmPlan 의 key) 같은 학기의 편람이 바뀌면 버려야 다시 짠다
  if (got && shown()) renderGrad({ renewed: old });
}
/** 과정 파일의 요건 줄(교양 줄은 학번으로 고른 자기 판에서도 찾는다) */
function rmDef(pid, rid) {
  const p = gradNow.picks.find((x) => x.program.id === pid);
  return p ? [...(p.version.requirements || []), ...((p.own && p.own.requirements) || [])].find((x) => String(x.id) === String(rid)) || null : null;
}
// 지난번에 짠 로드맵(gradNow.rm 과 같은 것). 졸업 요건 탭은 들어올 때마다 새로 그리지만(renderGrad) 넣는 값이 그대로면 로드맵은 이것을 그대로 쓴다: 짜는 동안은 화면이 멈추고
// (빠른 폰 0.4초, 느린 폰 1초 남짓) 띠의 글이 빠졌다 다시 붙어, 탭을 오갈 때마다 깜빡였다(사용자 12/16 '탭이 깜빡이는데', QA 12/17)
let rmKept = null;
/** 로드맵에 넣는 졸업 요건 탭의 값(학과와 학번, 수강한 과목, 고른 판, 채웠다고 한 요건, TEPS, 지금 학기). 이것과 조건(rmPlan 의 key)이 같으면 로드맵도 같다 */
function rmInputs({ v, all, cur, cal }) {
  const g = gradStore();
  return JSON.stringify([v, all, g.versions, g.gpaOk, g.rowOk, g.teps, cur, !!cal]);
}
/** 로드맵(받아 둔 자료로 바로 짠다). 자료가 아직 없으면 null. 넣는 값과 조건이 그대로면 다시 짜지 않는다(rmKept).
 *  과정 줄은 요건 보기와 같은 셈인 gradView 의 plan, 들은 과목은 그 taken, 얻은 학점은 그 total(백엔드 update172) */
function rmPlan() {
  const bt = rmBasisTerms(), { from, to } = rmTerms(), real = rmReal(from);
  if (!rmOffers || rmTracks === undefined || [bt[1], bt[2], bt.S, bt.W, real].some((s) => s && !rmBook.has(s))) return null;
  const { v, base, picks, view, same, cur, cal } = gradNow, { moves, swaps } = rmStore(), { cap } = rmCaps(), at = rmGradeAt(), today = kstToday();
  const key = [JSON.stringify([moves, swaps]), from, to, cap, bt[1], bt[2], bt.S, bt.W, real, at ? `${at.year}:${at.grade}` : "", today].join("|");
  if (gradNow.rm && gradNow.rm.key === key) return gradNow.rm.plan;
  const inputs = rmInputs(gradNow);
  if (rmKept && rmKept.key === key && rmKept.inputs === inputs) return (gradNow.rm = rmKept).plan;
  const main = picks[0];
  // 계절학기(백엔드 update175, 사용자 12/3 '계절학기도 넣어줘야 함'): 정규 학기에 못 넣는 것만 학기당 9학점까지, 쓴 계절학기만 장이 된다(목표 학기 바로 뒤 계절학기까지).
  // 첫 학기 바로 앞 계절학기는 지금 학기(now) 뒤이고 그 수강신청이 오늘(today)까지 끝나지 않았으면 첫 장이 될 수 있다(학기 자료 calendar 의 신청 기간, 백엔드 update177 seasonOpen,
  // 디자인 185판): 4월이면 여름학기부터, 12월이면 신청이 끝난 겨울학기는 빼고 다음 1학기부터.
  // 외국어 진행 강좌(사용자 12/3 '이것도 되게 해줘'): 강의 언어(요건 보기에 넘기는 lecture_lang.json)를 넘기면 넣을 과목의 외국어 분반으로 채운다(다 채우면 따로 확인할 요건에서 빠진다)
  const opts = { from, to, entryYear: v.year, ...(at ? { gradeAt: at } : {}), offers: rmOffers,
    basis: { 1: rmBook.get(bt[1]) || [], 2: rmBook.get(bt[2]) || [], S: rmBook.get(bt.S) || [], W: rmBook.get(bt.W) || [] },
    seasonal: true, now: cur, today, ...(cal ? { calendar: cal } : {}), seasonCap: (base.common.seasonal || {}).summer || 9,
    ...(base.lectureLang ? { lectureLang: base.lectureLang } : {}),
    ...(real ? { actual: { [real]: rmBook.get(real) } } : {}), fits: (cs) => feasible(cs), cap, // countFeasible 은 0.3초에 멈춰서 느린 기기에서는 짤 때마다 달라진다(백엔드 12/15). 엔진이 둘째로 주는 학기는 feasible 의 조건 자리라 넘기지 않는다
    exempt: (base.common.term_limit && base.common.term_limit.exempt_codes) || [], earned: view.total,
    total: (main.version.credits && main.version.credits.grad) || (base.common.graduation && base.common.graduation.credits_min) || 130,
    ...(rmTracks ? { tracks: rmTracks } : {}), taken: view.taken || [], sameCourse: same,
    ...(Object.keys(moves).length ? { moves } : {}), ...(Object.keys(swaps).length ? { swaps } : {}) };
  let plan;
  try { plan = R.planRoadmap(view.plan || [], opts); } catch (e) {
    // 강의 언어로 채우다 엔진이 멈추면(update175: 교양 자리나 새 전공 과목으로 채울 때, 요청_백엔드 12/3) 강의 언어 없이 다시 짠다.
    // 로드맵은 그대로 보이고 외국어 진행 강좌는 전처럼 따로 확인할 요건에 남는다. 그래도 멈추면 옮기고 바꾼 과목 없이(기기에 남아 있어, 그러지 않으면 로드맵을 다시는 못 본다)
    const mine = !!(opts.moves || opts.swaps);
    if (!opts.lectureLang && !mine) throw e;
    delete opts.lectureLang;
    try { plan = R.planRoadmap(view.plan || [], opts); } catch (e2) {
      if (!mine) throw e2;
      delete opts.moves;
      delete opts.swaps;
      plan = R.planRoadmap(view.plan || [], opts);
    }
  }
  gradNow.rm = rmKept = { key, inputs, plan, opts, early: undefined }; // early: 가장 이른 목표({ to } | null, 셈하기 전 undefined. rmFindEarly)
  // 졸업 판정 띠는 제목, 글, 버튼을 한 번에 그린다(디자인 184판): 다 넣지 못했으면 그리기 전에 가장 이른 목표를 셈한다. 500ms 를 넘기면 그만두고 제목만 먼저 그린다(rmEarliest)
  if (plan.ok === false) rmFindEarly(gradNow.rm, performance.now() + 500);
  // 시간표 짜기로 연 과목 추가의 남은 요건 과목(기본 순)은 로드맵 첫 정규 학기 장의 과목부터(179·180판. reqRows. 첫 장이 계절학기일 수 있다)
  const first = plan.terms.find((t) => !t.seasonal);
  rmFirst = first ? { term: first.term, keys: new Map(first.courses.map((c, i) => [same(R.plainCode(c.code)), i])), same } : null; // 편람의 과목과 맞춰 본다(여러 학기 수강하는 과목은 번호 뒤에 몇째 학기인지 붙는다, update244)
  return plan;
}

/** 로드맵 보기. 자료를 받아 두었으면 바로 다 그리고, 아니면 다음 학기 카드와 조건 카드, 빈 자리(.rm-wait)를 두고 받기 시작한다(0.5초가 넘으면 '짜는 중') */
function gradRoadmapView() {
  let plan = null, failed = false;
  try { plan = rmPlan(); } catch { failed = true; }
  const out = [rmNextCard(), rmConds()];
  if (plan) { rmSaid = rmNeed(plan); out.push(...rmCards(plan), ...rmBody(plan)); rmEarliest(); }
  else {
    out.push(h("div", { class: "rm-wait" }));
    if (failed) queueMicrotask(() => rmFail()); else rmLoad();
  }
  return out;
}
/** 다음 학기 카드(136~178판 다음 학기 보기의 카드 그대로, 180판에 로드맵 맨 위로. 사용자 12/3 '다음 학기 짜주는 건 틀이라도 남겨는 놓자'): 제목, 한 줄, 시간표 짜기
 *  (그 학기 대표 시간표로 가서 과목 추가를 연다. 검색 전 자리에 남은 요건 과목이 로드맵 첫 장 과목부터 뜬다). 그 학기 편람이 아직 없으면 '수강편람이 아직 나오지 않았어요'와
 *  작년 같은 학기 편람으로 짜기(백엔드 11/17, 사용자 '작년 기준으로 미리짜보기 뭐 이런 옵션': 로드맵 첫 장 과목을 담은 동선 탐색 입력 화면, previewExplore).
 *  제목은 '다음 학기 시간표 미리 짜 보기'(h2. 사용자 12/3 오후 '다음 학기 시간표 미리 짜보기로 바꿔줘'를 라이팅 12/3 이 보조 용언만 띄어. 181판은 '다음 학기 미리 짜기': 사용자 12/3 새벽 '다음 학기에 대한
 *  언급이 없어져서 단순히 2027학년도 1학기만 남기면 별로인 것 같음. 뭔가 다음 학기 미리 짜보기 뭐 이런 키워드가 저 칸에 있기는 해야 할 거 같음')이고 학기 이름은 아래 줄 앞
 *  ('2027년 1학기 · 수강편람이 아직 나오지 않았어요').
 *  미리 보는 중이면 '2027년 1학기 · 수강편람이 나오기 전까지 작년 편람으로 짜요'(사용자 12/3 오후 '아직 편람 업데이트가 안되어서 작년 편람으로 짠다는 걸 인지할 수 있게',
 *  글은 라이팅 12/3: '나오기 전까지'가 아직 안 나온 것과 그때까지만인 것을 같이 말한다. 학기 이름이 둘이면 어느 쪽이 짜는 학기인지 헷갈려 작년 학기 이름은 넣지 않는다.
 *  제목에 '미리'가 있어 180판까지의 '미리 짜요'에서 뺐다). 폰에서 두 줄이 될 수 있다(꼴은 디자인이 본다) */
function rmNextCard() {
  const next = R.nextRegularTerm(gradNow.cur), ready = R.hasCoursebook({ list: state.semesters }, next); // 진짜 편람만(미리 보기 칸은 hasCoursebook 이 뺀다)
  const base = previewBase(next), last = lastYearTerm(next), canPreview = !ready && state.semesters.some(([x, , b]) => x === last && !b);
  return h("div", { class: "card gr-next" },
    h("h2", { class: "gr-next-t" }, "다음 학기 시간표 미리 짜 보기"),
    // '보여 드려요'는 쓰지 않는다(디자인 145판). 미리 보는 동안(base 는 늘 작년 같은 학기)은 '수강편람이 나오기 전까지 작년 편람으로 짜요'(라이팅 12/3)
    h("p", { class: "gr-next-m" }, `${R.termName(next)} · ${base ? "수강편람이 나오기 전까지 작년 편람으로 짜요" : ready ? "남은 졸업 요건 과목 우선" : "수강편람이 아직 나오지 않았어요"}`),
    ready ? h("button", { type: "button", class: "btn-primary gr-next-go", "data-next": next, "data-gk": "next" }, "시간표 짜기") : null,
    canPreview ? h("button", { type: "button", class: "btn-secondary gr-next-go", "data-pre": next, "data-gk": "pre" }, "작년 편람으로 짜기") : null); // 10자(151판, 점검표 6의 예외)
}
/** 조건 카드 둘(199판, 사용자 12/15 저녁 '졸업 목표랑 최대 학점은 하나로 묶지 말고, 두 개의 요소로 나눠줘. 최대 학점도 설명 달지 말고, 그냥 졸업 목표 선택이랑 똑같이 세로에서 가운데로 정렬 맞춰줘'):
 *  이름과 선택칸뿐이다. 넣은 과목 수는 화면에 적지 않고, 바뀌면 알림 영역만 읽는다(paintRmCards).
 *  졸업 목표 아래 줄 '2028년 2학기까지 학기 4개'(180판)는 뺐다(사용자 12/3 오후 '이건 굳이 없어도 될 말인듯'. 학기마다의 해는 장 제목 옆에 있다) */
function rmConds() {
  const { to, targets } = rmTerms(), { cap, list } = rmCaps();
  const one = (id, name, kind, options) => h("div", { class: "card rm-cond" }, h("label", { class: "k", for: id }, name), h("select", { class: "browse-select", id, "data-rm": kind, "data-gk": `rm:${kind}` }, options));
  return h("div", { class: "rm-conds" },
    one("rm-goal", "졸업 목표", "to", targets.map((t) => h("option", { value: t, selected: t === to }, rmTermName(t)))),
    one("rm-cap", "학기당 최대 학점", "cap", list.map((n) => h("option", { value: String(n), selected: n === cap }, `${n}학점`))));
}
/** '옮긴 과목 2개 · 바꾼 과목 1개 · 확인할 과목 1개' [원래대로] 카드(195판, 경고가 붙은 과목의 수는 197판과 라이팅 12/15, 따로 된 카드는 199판, 바꾼 과목은 221판): 직접 옮기거나 바꾼 과목이 있을 때만.
 *  바꾸고 옮긴 과목은 옮긴 과목으로만 센다(222판). 원래대로는 묻지 않고 바꾸고 스낵바로 되돌린다 */
function rmMovedCard(plan) {
  const { same } = gradNow, moved = plan.moved || [], keys = new Set(moved.map((m) => same(m.code))), swapped = (plan.swapped || []).filter((x) => !keys.has(same(x.code))).length, bad = moved.filter((m) => m.reasons.length).length;
  const parts = [moved.length ? `옮긴 과목 ${moved.length}개` : null, swapped ? `바꾼 과목 ${swapped}개` : null, bad ? h("span", { class: "rm-warn" }, `확인할 과목 ${bad}개`) : null].filter(Boolean);
  return parts.length ? h("div", { class: "card rm-moved" }, h("p", {}, parts.map((x, i) => (i ? [" ", h("span", { class: "nw" }, "· ", x)] : x))),
    h("button", { type: "button", class: "btn-text", "data-rmhome": "1", "data-gk": "rmhome" }, "원래대로")) : null;
}
/** 졸업 판정 띠(디자인 183판, 사용자 12/3 '목표까지 졸업 못하면 졸업 못한다는 것도 알려줘야 해. 그냥 졸업 목표 시기까지 로드맵 채워버리지 말고', 백엔드 update175
 *  ok, earliestRoadmapTarget. 글은 라이팅 12/3, 법무 12/3 '졸업 사정으로 안 읽혀'): 목표까지 다 넣지 못하면(엔진 ok 가 false) 조건 카드 둘 아래의 카드 .rm-short(199판).
 *  제목 '4학년 2학기까지는 졸업 요건을 다 채우지 못해요'(학기는 고른 목표, '졸업 요건'은 줄바꿈 없는 공백으로 묶어 좁은 폭에서 '…까지는' 뒤에서 꺾인다),
 *  가장 이른 목표가 있으면 '가장 빠른 졸업 목표는 5학년 1학기예요'와 카드 폭 '이 목표로 바꾸기'(위 글을 aria-describedby), 늦춰도 안 되면 제목만
 *  '졸업 목표를 늦춰도 졸업 요건을 다 채우지 못해요'(까닭은 넣지 못한 과목의 줄). 제목, 글, 버튼은 한 번에 그린다(184판: 제목만 먼저 그리면 띠가 두 번 자라 아래 장이
 *  두 번 밀린다. 셈이 오래 걸릴 때만 제목 먼저, rmPlan). 제목은 넣은 과목 수를 알릴 때도 이어 읽는다(rmNeed). 다 넣으면 띠가 없다 */
const RM_NB = "\u00a0";
function rmShortTitle(plan) {
  const e = gradNow.rm && gradNow.rm.plan === plan ? gradNow.rm.early : undefined;
  return e === null ? `졸업 목표를 늦춰도 졸업${RM_NB}요건을 다 채우지 못해요` : `${rmTermName(rmTerms().to)}까지는 졸업${RM_NB}요건을 다 채우지 못해요`;
}
const rmEarlyText = (e) => `가장 빠른 졸업 목표는 ${rmTermName(e.to)}예요`;
function rmShort(plan) {
  if (!plan || plan.ok !== false) return null;
  const e = gradNow.rm && gradNow.rm.plan === plan ? gradNow.rm.early : undefined;
  return h("div", { class: "card rm-short" }, h("p", { class: "rm-short-t" }, rmShortTitle(plan)),
    e ? h("p", { class: "rm-short-m", id: "rm-short-m" }, rmEarlyText(e)) : null,
    e ? h("button", { type: "button", class: "btn-secondary rm-short-go", "data-rmgo": e.to, "data-gk": "rmgo", "aria-describedby": "rm-short-m" }, "이 목표로 바꾸기") : null);
}
/** 조건 카드 아래에 있을 때만 있는 카드들(못 채울 때의 띠, 옮긴 과목) */
const rmCards = (plan) => [rmShort(plan), rmMovedCard(plan)].filter(Boolean);
let rmSaid = ""; // 마지막으로 짠 것의 rmNeed. 글이 달라졌을 때만 읽는다: 화면의 줄에 aria-live 를 두었더니 시트를 닫을 때마다 톡백이 또 읽었다(QA 12/15)
let rmTold = { text: "", at: 0 }; // rmSay 가 늦춰 둔 글과 그 글을 넣을 때(performance.now). 그 전에 띠의 제목이 달라지면(rmEarliest) 이어서 읽는다
/** 그 카드들을 지금 짠 것으로 다시 그리고(조건 카드는 그대로 두고), 넣은 과목 수가 바뀌었으면 읽는다 */
function paintRmCards() {
  const conds = $("grad-body").querySelector(".gr-view.rm-view > .rm-conds"), plan = gradNow && gradNow.rm && gradNow.rm.plan;
  if (!conds || !plan) return;
  const old = [...conds.parentElement.querySelectorAll(":scope > :is(.rm-short, .rm-moved)")], had = old.some((el) => el.contains(document.activeElement));
  for (const el of old) el.remove();
  conds.after(...rmCards(plan));
  const need = rmNeed(plan), same = need === rmSaid, late = rmTold.at - performance.now();
  rmSaid = need;
  if (!same && need) announce(late > 0 && rmTold.text ? `${rmTold.text}. ${need}` : need, "status", Math.max(60, late));
  if (had) $("rm-goal")?.focus({ preventScroll: true }); // 띠 안에 있던 초점은 졸업 목표 선택칸으로(띠를 다시 그렸다)
}
/** 가장 이른 목표(R.earliestRoadmapTarget, 짜기 1 + log2(남은 목표 수) 번)를 셈해 r.early 에 둔다: { to }, 목표를 늦춰도 안 되면 null.
 *  until(performance.now 시각)을 넘기면 그만두고 셈하기 전 그대로 둔다: 엔진이 시간 겹침을 물을 때(fits)마다 시각을 본다 */
function rmFindEarly(r, until = Infinity) {
  if (typeof R.earliestRoadmapTarget !== "function") return;
  const late = new Error("late"), opts = { ...r.opts, fits: (cs) => { if (performance.now() > until) throw late; return r.opts.fits(cs); } };
  const run = () => R.earliestRoadmapTarget(gradNow.view.plan || [], opts, rmTerms().targets);
  let e = null;
  try { e = run(); } catch (x) {
    if (x === late) return;
    delete opts.lectureLang; // 짜기와 같이 강의 언어 없이 한 번 더
    try { e = run(); } catch (y) { if (y === late) return; }
  }
  r.early = e && e.to ? { to: e.to } : null;
}
/** 그리기 전에 다 셈하지 못했으면(500ms 를 넘김, rmPlan) 제목만 있는 띠를 그린 뒤에 끝까지 셈하고 글과 버튼을 붙인다. 같은 조건이면 한 번 */
function rmEarliest() {
  const r = gradNow && gradNow.rm;
  if (!r || r.plan.ok !== false || r.early !== undefined || r.later) return;
  r.later = true;
  nextPaint().then(() => {
    r.later = false; // 여기서 그만둬도 이것을 다시 쓸 때(rmKept) 다시 셈한다
    if (!gradNow || gradNow.rm !== r) return; // 그사이 다시 짰다(그 짠 것이 다시 부른다)
    rmFindEarly(r);
    paintRmCards();
  });
}
/** 넣은 과목 수를 읽는 글(199판부터 화면에는 없고 알림 영역만 읽는다): '요건 과목 25개 중 23개를 넣었어요', 다 넣으면 '요건 과목 23개를 모두 넣었어요'. 요건 과목은 다 넣었는데 자리를 못 넣어
 *  졸업 판정 띠가 같이 보이면 '요건 과목 23개는 모두 넣었어요'(184판, 라이팅 12/14). 띠 제목도 이어 읽는다(183판). 넣을 요건 과목이 없으면 띠 제목뿐 */
function rmNeed(plan) {
  const { total, placed } = plan.counts, short = plan.ok === false;
  return [!total ? "" : placed < total ? `요건 과목 ${total}개 중 ${placed}개를 넣었어요` : `요건 과목 ${total}개${short ? "는" : "를"} 모두 넣었어요`, short ? rmShortTitle(plan) : ""].filter(Boolean).join(". ");
}
// 자리(엔진 slots kind, 180판): 교양 자리(이름은 요건, 교양 학점만 남으면 '교양'), 전공 자리(작년 편람에 고를 전선이 모자란 만큼, 이름은 과목 줄 label 규칙),
// 일반선택 자리(졸업 학점까지 남는 만큼, 이름 '일반선택'. 교과인증과정 트랙을 채울 자리도 이 종류이고 이름은 그 요건이다, update246). [종류, 아래 줄 앞말, 풀이와 넣지 못한 자리 줄의 이름]. 한 장의 같은 요건 자리는 한 줄(학점 합, 아래 줄은 수만)
const RM_SLOTS = [["ge", "교양 영역에서", "교양 자리"], ["major", "전공에서", "전공 자리"], ["free", "졸업 학점을 채울", "일반선택 자리"]];
const RM_NUM = ["한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉", "열"];
const rmCount = (n) => `${RM_NUM[n - 1] || n} 과목`;
/** 조건 카드 아래: 가로 판, 넣지 못한 과목, 따로 확인할 요건(넓은 화면에서는 이 둘이 나란히, 198판), 추정 고지와 자료 기준일.
 *  195~198판에는 판 위에 전체 학기와 남은 학기를 고르는 세그먼트가 있었다(12/15 저녁 사용자 '이제 그럼 로드맵에서 남은 학기는 굳이 필요 없을 것 같음 그건 그냥 빼자') */
function rmBody(plan) {
  const out = [], slots = plan.terms.flatMap((t) => t.slots);
  // 과목도 자리도 없을 때만 판 대신 가운데 한 줄(181판: 남은 요건 과목이 없어도 넣을 자리가 있으면 판 그대로)
  const none = !plan.counts.total && !slots.length;
  if (none) { rmm = null; out.push(h("div", { class: "gr-empty rm-none" }, h("p", {}, "남은 요건 과목이 없어요"))); } else out.push(rmMapView(plan));
  const outs = [...rmLeft(plan).map(rmOutRow), ...rmRestRows(plan)], notes = rmNotes(plan);
  const left = outs.length ? [h("h2", { class: "section-title rm-st" }, "넣지 못한 과목", h("span", { class: "count" }, String(outs.length))), // 과목 없이 못 넣은 자리만 남아도 묶음을 보인다(180판)
    h("div", { class: "card rm-out" }, h("ul", { class: "rm-list" }, outs))] : []; // 아래 팁 한 줄은 183판에 없앴다(조건 카드의 띠가 말한다)
  const other = notes.length ? [h("h2", { class: "section-title rm-st" }, "따로 확인할 요건", h("span", { class: "count" }, String(notes.length))),
    h("div", { class: "card info-list" }, h("ul", { class: "list" }, notes.map(grRow)))] : [];
  if (left.length || other.length) out.push(grCols([left, other], " is-even")); // 칸마다 카드가 하나라 아래 끝도 맞춘다(205판)
  // 고지 세 문장(181판, 라이팅 12/3: 무엇인지, 바뀔 수 있는 것, 확인할 곳. 법무 12/3), 자료 기준일 줄, 그 아래 출처 두 줄(법무 12/3 문구. 엔진 sources:
  // 고른 과정에 이수표준형태가 없으면 편람 줄만. '무엇: 출처' 꼴이라 한 줄에 묶지 않는다, 라이팅 12/3)
  out.push(h("p", { class: "gr-foot" }, "학교가 공개한 문서와 수강편람을 바탕으로 만든 예상 로드맵이에요. 다음 학기부터는 작년 같은 학기 편람으로 시간이 겹치지 않게 맞췄고, 개설 학기와 선이수는 바뀔 수 있어요. 학교 공식 로드맵이 아니니 수강 계획은 학과 안내와 수강편람으로 확인해 주세요."));
  const basis = R.basisText(gradNow.base.index);
  out.push(h("p", { class: "gr-foot" }, basis ? `${basis} · ` : "", h("a", { href: "#sources", "data-go": "sources", "data-gk": "sources" }, "자료 출처")));
  for (const x of plan.sources || []) out.push(h("p", { class: "gr-foot" }, String(x.text || "")));
  return out;
}
/** 로드맵이 넣은 과목의 줄들: 엔진의 선이수 태그는 필수만이고(update187), 까닭이 있는 학기로 옮긴 과목에는 맨 앞에 경고 태그를 단다(197판) */
function rmPlanRows(plan, t) {
  const warns = rmWarns(plan);
  return t.courses.map((c) => rmRow({ ...c, tags: rmTagsAll(c), warn: warns.get(gradNow.same(c.code)) }));
}
const rmTagsAll = (c) => (c.tags || []).map((s) => s.replace(/^선이수 /, "필수 선이수 "));
/** 과목 줄: 교과구분 점, 이름, 오른쪽 학점, 아래 줄 채우는 요건과 태그(엔진 tags 그대로). 읽기는 '생화학 1, 3학점, 전공필수, 1학기에만 열려요'(보이는 칸은 aria-hidden).
 *  학기 시트(openRmSem)의 줄이다. 줄은 누르지 않는다(과목은 가로 판에서 옮긴다) */
function rmRow(c) {
  const tags = c.tags || [], why = c.warn ? rmBarShort(c.warn[0]) : "", say = [c.name, fmtCredit(c.credits), c.label, why, ...tags].filter(Boolean).join(", ");
  return h("li", {}, h("span", { class: "dot", "aria-hidden": "true", style: { background: clsColor(c.cls) } }), h("span", { class: "sr-only" }, say),
    h("span", { class: "rm-b", "aria-hidden": "true" }, h("span", { class: "rm-n" }, c.name),
      c.label || why || tags.length ? h("span", { class: "rm-m" }, c.label ? h("span", {}, c.label) : null, why ? h("span", { class: "tag warning" }, why) : null, tags.map((x) => h("span", { class: "tag" }, x))) : null),
    h("span", { class: "rm-cr", "aria-hidden": "true" }, fmtCredit(c.credits)));
}
/** 한 장의 자리: 같은 요건(종류, 과정, 요건)의 자리는 하나로 합친다(학점 합, 수는 엔진 count 가 있으면 그것, 고를 과목 alts 도 합친다. 하나라도 확인 필요면 확인 필요). 차례는 엔진이 준 차례(교양, 전공, 일반선택).
 *  keyOf: 무엇이 같으면 합치나 */
function rmSlotGroups(slots, keyOf = (s) => [s.kind, s.program, s.row, s.name].join("|")) {
  const groups = new Map();
  for (const s of slots) {
    const k = keyOf(s), g = groups.get(k);
    if (!g) { groups.set(k, { ...s, credits: Number(s.credits) || 0, count: Number(s.count) || 1 }); continue; }
    g.credits += Number(s.credits) || 0;
    g.count += Number(s.count) || 1;
    if (s.check) g.check = true;
    if (s.alts) g.alts = g.alts ? { ...g.alts, list: [...g.alts.list, ...s.alts.list.filter((c) => !g.alts.list.some((x) => x.code === c.code))] } : s.alts;
  }
  return [...groups.values()];
}
const rmSlotRows = (slots) => rmSlotGroups(slots).map(rmSlotRow);
const rmSlotLang = (s) => !!(s.kind === "free" && s.foreign && s.name); // 외국어 진행 강좌 줄의 자리로 쓴 일반선택 자리
/** 자리 이름: 교양 자리는 요건(교양 학점 합 줄에서 온 자리는 '교양'), 전공 자리와 외국어 진행 강좌 자리는 과목 줄 label 규칙(주전공은 요건 이름만, 다른 과정은 과정 이름을 붙인다),
 *  일반선택 자리는 '일반선택', 그 가운데 고를 과목이 정해진 자리(교과인증과정 트랙)는 요건 */
function rmSlotName(s) {
  const d = s.kind === "ge" ? rmDef(s.program, s.row) : null, lang = rmSlotLang(s);
  return (s.kind === "free" && !lang && !(s.options || []).length) || !s.name ? "일반선택" : d && d.sum && d.sum.of === "ge" ? "교양" : s.kind === "major" || lang ? rmOwned(s.program, s.name) : s.name;
}
/** 요건 이름에 과정 이름을 붙인다(주전공은 요건 이름만) */
function rmOwned(pid, name) {
  const prog = gradNow.picks.find((p) => p.program.id === pid);
  return prog && prog !== gradNow.picks[0] ? `${prog.program.program || prog.program.name || ""} ${name}`.trim() : name;
}
/** 자리의 설명: 무엇을 고르는 칸인가 */
function rmSlotSub(s) {
  return rmSlotLang(s) ? `${s.foreign === "영어" ? "영어로" : "외국어로"} 진행하는 ${rmCount(s.count)}`
    : s.kind !== "major" && (s.options || []).length ? `정해진 목록에서 ${rmCount(s.count)}` : `${(RM_SLOTS.find(([k]) => k === s.kind) || RM_SLOTS[0])[1]} ${rmCount(s.count)}`;
}
/** 자리 줄(li.is-slot, 아직 고르지 않은 과목): 점선 동그라미(교양 자리 교양 색, .is-major 전선 색, .is-free 기타 색), 이름(text2), 아래 줄, 학점.
 *  읽기는 '지성의 열쇠 자리, 3학점, 교양 영역에서 한 과목'. 일반선택 자리를 외국어 진행 강좌 줄의 자리로 쓴 것(엔진 slot.foreign 'any' | '영어', 백엔드 update175)은
 *  일반선택 색 그대로 이름은 그 줄('외국어 진행 강좌'), 아래 줄 '외국어로 진행하는 한 과목'(영어만이면 '영어로', 라이팅 12/3 안). 확인 필요인 전공 자리는 과목처럼 아래 줄 뒤에 그 태그 */
function rmSlotRow(s) {
  const kind = RM_SLOTS.find(([k]) => k === s.kind) || RM_SLOTS[0], name = rmSlotName(s), sub = rmSlotSub(s), tags = rmSlotTags(s);
  return h("li", { class: `is-slot${s.kind === "ge" ? "" : ` is-${kind[0]}`}` }, h("span", { class: "dot", "aria-hidden": "true" }),
    h("span", { class: "sr-only" }, [`${name} 자리`, fmtCredit(s.credits), sub, ...tags].join(", ")),
    h("span", { class: "rm-b", "aria-hidden": "true" }, h("span", { class: "rm-n" }, name), h("span", { class: "rm-m" }, h("span", {}, sub), tags.map((x) => h("span", { class: "tag" }, x)))),
    h("span", { class: "rm-cr", "aria-hidden": "true" }, fmtCredit(s.credits)));
}
const RM_CHECK = "확인 필요"; // 자료가 모자라거나 서로 다른 요건 줄의 과목에 엔진이 다는 태그(update231). 아직 확인되지 않은 전공 학점을 채울 자리에는 엔진이 check 만 준다(update234)
const rmSlotTags = (s) => (s.check ? [RM_CHECK] : []);
/** 넣지 못한 과목들. 여러 학기 수강하는 과목은 까닭이 같은 학기끼리 하나로 묶는다(학점은 합, terms 학기 수. 디자인 247판) */
function rmLeft(plan) {
  const rows = new Map();
  for (const x of plan.left) {
    const k = [gradNow.same(R.plainCode(x.code)), x.reasonText, x.check].join("|"), r = rows.get(k);
    if (!r) rows.set(k, { ...x, terms: 1 }); else { r.credits = Number(r.credits) + Number(x.credits); r.terms += 1; }
  }
  return [...rows.values()];
}
/** 넣지 못한 과목 줄: 점, 이름, 학점과 아래 줄 까닭(엔진 reasonText. 겹친 과목을 하나로 못 집으면 '다른 과목과 시간이 겹쳐요'). 확인 필요인 과목은 까닭 뒤에 그 태그만 단다(227판).
 *  묶은 줄은 학점 합 아래에 '7개 학기'(이름 뒤에 붙이면 '관현악 1 3개 학기'처럼 과목 번호와 이어져 읽힌다) */
function rmOutRow(x) {
  const check = x.check ? RM_CHECK : "", terms = x.terms > 1 ? `${x.terms}개 학기` : "";
  return h("li", {}, h("span", { class: "dot", "aria-hidden": "true", style: { background: clsColor(x.cls) } }),
    h("span", { class: "sr-only" }, [x.name, fmtCredit(x.credits), terms, x.reasonText, check].filter(Boolean).join(", ")),
    h("span", { class: "rm-b", "aria-hidden": "true" }, h("span", { class: "rm-n" }, x.name), h("span", { class: "rm-m" }, h("span", { class: "rm-why" }, x.reasonText), check ? h("span", { class: "tag" }, check) : null)),
    h("span", { class: "rm-cr", "aria-hidden": "true" }, fmtCredit(x.credits), terms ? h("small", {}, terms) : null));
}
/** 넣지 못한 자리 [종류, 이름, 학점]: 종류마다 하나(이름은 풀이의 말 '일반선택 자리', 학점 합). 엔진 slotsLeft 는 종류마다 학점({ ge, major, free }, update172).
 *  합(옛 엔진의 수)만 있으면 하나 '남은 자리'(종류 null, 기타 색 점선, 181판) */
function rmRest(plan) {
  const by = plan.slotsLeft && typeof plan.slotsLeft === "object" ? plan.slotsLeft : null;
  return by ? RM_SLOTS.filter(([k]) => Number(by[k]) > 0).map(([k, , name]) => [k, name, Number(by[k])])
    : Number(plan.slotsLeft) > 0 ? [[null, "남은 자리", Number(plan.slotsLeft)]] : [];
}
const RM_FULL = "학기당 최대 학점까지 다 찼어요"; // 라이팅 12/3: 이 화면의 '자리'는 칸 이름이라 '넣을 자리가 없어요'와 겹쳐 읽힌다
/** 넣지 못한 자리 줄: 종류마다 한 줄(점선 동그라미, 이름, 학점 합, 까닭 '학기당 최대 학점까지 다 찼어요'. 180~181판) */
function rmRestRows(plan) {
  const why = RM_FULL;
  return rmRest(plan).map(([k, name, n]) => h("li", { class: `is-slot${k === "ge" ? "" : k ? ` is-${k}` : " is-free"}` }, h("span", { class: "dot", "aria-hidden": "true" }),
    h("span", { class: "sr-only" }, `${name}, ${fmtCredit(n)}, ${why}`),
    h("span", { class: "rm-b", "aria-hidden": "true" }, h("span", { class: "rm-n" }, name), h("span", { class: "rm-m" }, h("span", { class: "rm-why" }, why))),
    h("span", { class: "rm-cr", "aria-hidden": "true" }, fmtCredit(n))));
}
/** 따로 확인할 요건: 엔진 notes(확인 필요 줄, 과목 목록이 없는 남은 줄)의 요건 보기 줄과 채우지 않은 졸업 평점. 요건 보기 차례(공통 → 주전공 → 다른 전공).
 *  학교 자료가 모자라면 전공선택처럼 과목으로 채우는 요건도 여기 나와서, 12/24 에 제목을 `과목이 아닌 요건`에서 바꿨다(QA) */
function rmNotes(plan) {
  const { view, picks } = gradNow, main = picks[0].program.id, want = new Set();
  for (const n of plan.notes) {
    const b = view.bundles.find((x) => x.kind === "program" && x.id === n.program);
    if (b && b.rows.some((r) => String(r.id) === String(n.row))) want.add(`${b.id}|${n.row}`);
    else if (n.program === main) want.add(`common|${n.row}`); // 주전공의 교양 줄은 공통 묶음에
  }
  want.add("common|grad-gpa"); // 졸업 평점(학과의 '전체·전공 평점' 줄도 이 줄로 본다): 채우지 않았으면
  return view.bundles.flatMap((b) => b.rows.filter((r) => want.has(`${b.id}|${r.id}`) && grKind(r) !== "met").map((r) => ({ b, r })));
}
/** 조건을 바꿨거나 자료가 왔다: 다음 학기 카드와 조건 카드 둘은 그대로 두고(초점이 그대로) 그 아래를 다시 그린다. 스크롤 자리는 그대로,
 *  보던 학기가 남아 있으면 그 학기부터(rmAt) */
function rmRepaint() {
  const view = $("grad-body").querySelector(".gr-view.rm-view"), conds = view && view.querySelector(":scope > .rm-conds");
  if (!conds || !gradNow) return;
  let plan = null;
  try { plan = rmPlan(); } catch { rmFail(); return; }
  const after = (el, xs) => { while (el.nextSibling) el.nextSibling.remove(); el.after(...xs); };
  if (!plan) {
    if (!view.querySelector(".rm-wait")) after(conds, [h("div", { class: "rm-wait" })]);
    paintRmShare();
    rmLoad();
    if (screen === "rmap") back();
    return;
  }
  const free = gradHold();
  paintRmCards();
  after([...view.querySelectorAll(":scope > :is(.rm-short, .rm-moved)")].pop() || conds, rmBody(plan));
  if (screen === "rmap") renderRmFull(); else rmMapReady();
  free();
  paintRmShare();
  rmEarliest();
}
// 자료 받기(처음 한 번): 0.5초가 넘으면 판 자리에 '불러오는 중'과 같은 꼴의 '짜는 중'(뜨면 0.2초 이상 둔다). 못 받으면 졸업 요건과 같은 꼴
let rmSeq = 0, rmLoadAt = 0;
const rmSlot = () => $("grad-body").querySelector(".gr-view.rm-view > .rm-wait");
function rmLoad() {
  const seq = ++rmSeq;
  const timer = setTimeout(() => {
    const w = rmSlot();
    if (!w || seq !== rmSeq || w.firstChild) return;
    rmLoadAt = performance.now();
    w.replaceChildren(h("div", { class: "fr-load rm-loading" }, h("span", { class: "spinner small", "aria-hidden": "true" }), h("span", {}, "짜는 중")));
    announce("짜는 중");
  }, 500);
  Promise.all([rmOfferTable(), rmTrackTable(), ...rmNeeds().map(rmCourses)]).then(async () => {
    clearTimeout(timer);
    const w = rmSlot();
    if (seq !== rmSeq || !w) return;
    const wait = w.querySelector(".rm-loading") ? rmLoadAt + 200 - performance.now() : 0;
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    if (seq === rmSeq && rmSlot()) rmRepaint();
  }, () => { clearTimeout(timer); if (seq === rmSeq) rmFail(); });
}
function rmFail() {
  const w = rmSlot();
  if (!w) return;
  const off = navigator.onLine === false; // 연결되면 저절로 다시 그린다(online → renderGrad, .gr-off)
  w.replaceChildren(off ? h("div", { class: "fr-load gr-off" }, h("span", {}, "연결되면 불러와요"))
    : h("div", { class: "ranks-more fr-fail" }, h("p", { class: "error-line" }, "로드맵을 짜지 못했어요"),
      h("button", { type: "button", class: "btn-text", "data-rmretry": "1", "data-gk": "rmretry" }, "다시 시도")));
  announce(off ? "연결되면 불러와요" : "로드맵을 짜지 못했어요", off ? "status" : "alert");
}

// ---- 로드맵 가로 판(디자인 194판, 컴포넌트 RoadmapMap). 사용자 12/15 '그냥 가로로 길게 모든 학기를 배치하자. 생명과학부나 화생공 로드맵 생긴 것처럼.',
// '과목을 누르면 선이수랑 그 과목만 그대로 유지하고 나머지 배경이나 과목들은 반투명하게 회색으로 덮인다던지', '선이수 과목이랑 선택한 과목은 명확하게 구분되어야 해',
// '필수 선이수랑 권장 선이수는 꼭!!! 구분해야 함. 필수가 훨씬 중요해', '로드맵은 진짜 거의 모든 요소가 반응형이 되도록 만들어줘. 그렇다고 필요없는 기능을 넣지는 말고'.
// 정규 학기가 1학년 1학기부터 졸업 목표까지 왼쪽부터 한 칸씩(195판. 수강한 과목을 넣지 않은 지난 학기는 빈 칸), 쓴 계절학기는 앞 정규 학기 칸 아래. 이어지는 과목은 같은 높이에 놓고 선이수를 선으로 잇는다(roadmap.js).
// 화면은 이 판(과목마다 버튼)이고 저장하는 그림은 아래 '로드맵 이미지'가 같은 배치(rmMapOf)로 따로 그린다
const RM_BOX = { w: 124, gap: 26, h: 52, lane: 10, tier: 12, sub: 22, in: 6, out: 13, low: 7 }; // 글자 크기 100% 일 때의 px(roadmap.js rmGeo)
const RM_START = 36; // 처음 보이는 칸의 왼쪽이 창에서 놓이는 자리: 앞 칸 끝이 10 걸친다
const RM_RING = { ge: "gen", major: "elec", free: "etc" }; // 자리의 점선 색(풀이와 같다)
const rmIsCls = (x, k) => (x.ring ? x.ring === k && k !== "etc" : clsKey(x.cls) === k); // 그 교과구분인가. 교양 자리는 교양, 전공 자리는 전선(일반선택 자리는 이름이 말해 준다)
const RM_KEYS = [[...CLS_GROUPS.map(([name, k]) => [k, name]), ["slot", "고를 과목"], ["taken", "수강한 과목"]], [["must", "필수 선이수"], ["rec", "권장 선이수"]]]; // 풀이. 누르면 그것만 남는다. 과목 묶음과 선이수 묶음(사용자 12/16 '줄로 내용이 분리가 되도록'. 폰은 두 줄, 넓으면 한 줄)
/** 판에 놓을 것. cols: 정규 학기마다 { term, name, past, gap: 빈 지난 학기면 '지난 학기'나 '이번 학기', credits, items, season: { term, name, when: 학년을 붙인 이름, credits, items } | null }, items: 번호(id) 차례,
 *  ties: 선이수 [앞 s → 뒤 z](must: 필수. 엔진 must, 없으면 권장), links: 그 가운데 선을 긋는 것(옮겨서 앞뒤가 뒤집힌 것은 긋지 않는다, 197판), lay: 줄 배치.
 *  화면과 그림이 같이 쓰고 같은 로드맵이면 한 번만 셈한다 */
function rmMapOf(plan) {
  const { v, records, taken, cur, same, view, rm } = gradNow;
  if (rm.map) return rm.map;
  const cells = new Map(), cell = (term) => cells.get(term) || cells.set(term, { items: [], credits: 0 }).get(term);
  for (const t of taken.terms) for (const r of t.rows.filter((x) => x.counted)) { // 드랍, F, 재수강해서 빠진 앞 수강은 뺀다(수강한 과목 장의 학점과 같은 셈)
    const c = cell(t.term);
    c.items.push({ taken: true, cls: records[r.index].cls || "", name: r.name, credits: r.credits, key: same(r.code) });
    c.credits += r.credits;
  }
  const rowOf = (s) => [`${s.program}|${s.row}`, `common|${s.row}`].find((k) => view.bundles.some((b) => b.rows.some((r) => `${b.id}|${r.id}` === k))); // 요건 시트를 여는 열쇠
  const warns = rmWarns(plan);
  for (const t of plan.terms) {
    const c = cell(t.term);
    for (const x of t.courses) c.items.push({ cls: x.cls || "", code: x.code, name: x.name, credits: x.credits, label: x.label || "", tags: x.tags || [], alts: x.alts, area: x.area, key: same(x.code), warn: warns.get(same(x.code)) || null,
      after: [...new Set((x.after || []).map((a) => same(a)))], must: new Set((x.must || []).map((a) => same(a))) });
    // 요건이 달라도 이름이 같은 자리(교양 둘)는 한 칸으로: 똑같은 칸이 둘로 보인다
    for (const s of rmSlotGroups(t.slots, (x) => `${x.kind}|${rmSlotName(x)}`)) c.items.push({ ring: RM_RING[s.kind] || "etc", name: rmSlotName(s), credits: s.credits, count: rmCount(s.count), label: rmSlotSub(s), tags: rmSlotTags(s), alts: s.alts, rq: rowOf(s) });
    c.credits += t.credits;
  }
  // 지난 학기(195판, 사용자 12/15 '1, 2, 3, 4(혹은 졸업 예정 학년까지)학년까지 해야하는 거 아니냐', 그림을 보고 '지난 학기는 비워 두기'): 칸의 수는 학과와 학번에 넣은 학년으로 센다(휴학한 해는 칸이 되지 않는다).
  // 수강한 학기가 먼저 자리를 차지하고, 모자란 만큼 가장 가까운 학기부터 빈 칸이다. 입학한 해보다 앞은 두지 않는다(편입)
  const { from, to } = rm.opts, at = rmGradeAt(), first = Math.min(v.year, ...[...cells.keys()].map((t) => Number(t.slice(0, 4)))), seaOf = (term) => `${term.slice(0, 5)}${term.endsWith("1") ? "S" : "W"}`;
  const gone = R.regularTerms(`${first}-1`, from).slice(0, -1), last = gone[gone.length - 1], had = gone.filter((t) => [t, seaOf(t)].some((q) => cells.has(q) && cells.get(q).items.length));
  const grade = !last ? 1 : at ? at.grade - (at.year - Number(last.slice(0, 4))) : Math.ceil(R.nthRegularTerm(v.year, last) / 2), lack = last ? grade * 2 - (last.endsWith("1") ? 1 : 0) - had.length : 0;
  const none = new Set(lack > 0 ? gone.filter((t) => !had.includes(t) && t >= `${v.year}-1`).slice(-lack) : []), past = gone.filter((t) => had.includes(t) || none.has(t)), names = new Map();
  past.reduceRight((g, t, i) => { // 학년은 뒤에서부터 센다: 1학기와 그다음 2학기가 한 학년. 1학년보다 앞이면 '2022년 1학기'
    const z = past[i + 1], n = !z || (t.endsWith("1") && z.endsWith("2")) ? g : g - 1;
    names.set(t, n > 0 ? `${n}학년 ${t.slice(5)}학기` : R.termName(t));
    return n;
  }, grade);
  const cols = [...past, ...R.regularTerms(from, to)].map((term) => {
    const sea = seaOf(term), c = cells.get(term), s = cells.get(sea), was = names.has(term), name = was ? names.get(term) : rmTermName(term), y = name.split(" ")[0], half = TERMS[sea.slice(5)];
    return { term, name, past: was, gap: was && !(c && c.items.length) ? (term === cur ? "이번 학기" : "지난 학기") : "", credits: c ? c.credits : 0, items: c ? c.items : [],
      season: s && s.items.length ? { term: sea, name: half, when: `${y} ${half}`, credits: s.credits, items: s.items } : null };
  });
  // 칸에는 짧은 이름(부제와 끝 괄호를 뗀 것)을 적는다. 그러면 다른 과목과 똑같아지는 이름은 괄호를 떼지 않고('병리학(심화)'), 쌍점이 있으면 뒤의 부제만 적는다('약물치료학 및 실습: 감염과 종양 질환' → '감염과 종양 질환').
  // 학기가 달라도 견준다(231판, QA 12/24: 한 학기 안에서만 봐서 같은 과목을 또 들으라는 것처럼 보였다). 판에는 없고 그림 아래에 적는 과목도 같이 본다
  const items = [], ties = [], full = new Map(), nameOf = (name) => { const s = rmShortOf(name); return full.has(s) && full.get(s).size > 1 ? name.replace(/^.*?:\s*/, "") : s; };
  for (const name of [...cols.flatMap((c) => [...c.items, ...(c.season ? c.season.items : [])]).filter((x) => !x.ring).map((x) => x.name), ...plan.left.map((x) => x.name), ...rmNoTerm()]) {
    const s = rmShortOf(name);
    full.set(s, (full.get(s) || new Set()).add(name));
  }
  for (const c of cols) [c, c.season].forEach((q, t) => {
    for (const x of q ? q.items : []) {
      const short = x.ring ? rmShortOf(x.name).replace(/ \d*과목$/, "") : nameOf(x.name); // 자리는 뒤에 '두 과목'이 붙는다('과학 과목' → '과학 두 과목')
      items.push(Object.assign(x, { id: items.length, term: q.term, when: q.when || q.name, at: R.termOrder(c.term) + t, short }));
    }
  });
  for (const x of items) for (const k of x.after || []) { // 앞 과목이 둘이면(재수강) 뒤 과목보다 앞인 것 가운데 가장 뒤 것
    const ys = items.filter((q) => q.key === k && q !== x), y = ys.filter((q) => q.at < x.at).pop() || ys.pop();
    if (y) ties.push({ s: y.id, z: x.id, must: x.must.has(k) });
  }
  const links = ties.filter((l) => items[l.s].at < items[l.z].at);
  const key = JSON.stringify([cols.map((c) => [c, c.season].map((q) => (q ? q.items.map((x) => !!x.ring) : null))), links]); // 번호는 차례대로라 칸마다의 수와 자리 여부, 선이 배치를 정한다
  if (rmLaid.key !== key) rmLaid = { key, lay: rmLay(cols, links) };
  return (rm.map = { cols, items, ties, links, lay: rmLaid.lay, nameOf });
}
let rmLaid = { key: "", lay: null }; // 마지막 줄 배치. 탭을 오가며 다시 짜도 과목과 선이 그대로면 다시 셈하지 않는다(과목이 많은 과정은 느린 폰에서 0.3초쯤 걸린다)
const rmShortOf = (name) => shortName(String(name).replace(/\s*:.*$/, "")) || name;
/** 졸업 요건에서 체크만 해서 수강한 학기를 모르는 과목의 이름들. 여러 학기를 체크한 과목은 한 번만 */
const rmNoTerm = () => [...new Set(gradNow.view.ticked.map((c) => c.name || c.code))];
/** 그 과목의 선이수(앞)나 이어지는 과목(뒤)의 이름들 */
const rmNames = (d, ls, end) => ls.map((l) => d.items[l[end]].short);
/** 그 과목의 선이수 선을 읽고 적는 차례로: 필수부터, 앞 학기부터, 같은 학기면 이름 차례(전에는 '연구실습 1, 3, 2'로 읽었다, QA 12/15) */
const rmIns = ({ items, ties }, id) => ties.filter((l) => l.z === id).sort((a, b) => b.must - a.must || items[a.s].at - items[b.s].at || items[a.s].short.localeCompare(items[b.s].short, "ko", { numeric: true }));
// 한 줄보다 긴 낱말을 나눌 자리: 여는 괄호 앞('대위법' '(이론) 3'), 없으면 뜻이 나뉘는 끝말 앞('생명과학' '학위논문연구'), 없으면 가운뎃점이나 빗금, 이음표 뒤, 분야 이름 앞, 그것도 없으면 가운데.
// 끝말과 분야 이름은 왼쪽부터 통째로 찾아 '미생물학', '열역학', '교수학습' 안에서는 나누지 않는다('식품' '미생물학', '수의' '면역학', 232판. '컴퓨터' '프로그래밍', 233판).
// 끝 번호만 다음 줄로 떨어질 이름은 앞 낱말을 뜻이 나뉘는 자리에서 나눠 번호를 붙인다('생명과학' '연구실습 1'. 그런 자리가 없으면 번호 혼자 둔다, 84판).
// by 0: 뜻이 나뉘는 자리 한 곳에서만, 1: 한 곳으로 안 들면 그런 자리 모두에서('약학' '미생물학' '(심화)'), 2: 낱말 가운데라도. 0 과 1 은 안 들면 null 이다(글자를 줄여 보고 다음 것으로)
const RM_TAIL = /학위논문|졸업논문|논문연구|연구실습|병원실습|전공실험|기초실험|특수연구|심화연구|연구방법|종합설계|방법론|교육론|지도법|세미나|프로젝트|디자인|시스템|특강|특론|개론|연습|현장|실습|실험|연구|설계|분석|이론|입문|강독/g;
const RM_FIELD = /(?:운동|[열면동정지])?역학|미?생물학|생?화학|강화학습|대?수학|교수학습|물리학|통계학|경제학|심리학|간호학|외과학|기생충학|소재학|공학|정치(?!료)|사?회화|미술사|의약품|사이언스|프로그래밍|커뮤니케이션/g;
function rmWrap(name, width, widthOf, by = 2) {
  const words = glueTail(name.replace(/ (?=\d+:)/, NBSP), width, widthOf).split(" "), n = words.length, fits = (w) => widthOf(w) <= width - 1; // 쌍점 앞 번호는 앞 낱말에('미래 2:')
  const cut = (w, to, by) => { // to: 나눌 수 있는 끝
    const at = range(2, to).filter((i) => w[i - 1] !== "("), long = (i) => Math.max(widthOf(w.slice(0, i)), widthOf(w.slice(i))), heads = (re) => { const xs = [...w.matchAll(re)].map((m) => m.index); return (i) => xs.includes(i); };
    const kinds = [(i) => w[i] === "(", heads(RM_TAIL), (i) => "·ㆍ/-–".includes(w[i - 1]), heads(RM_FIELD)].map((f) => at.filter(f)), one = kinds.map((xs) => xs.filter((i) => long(i) <= width - 1)).find((xs) => xs.length);
    const xs = one ? [one.reduce((a, b) => (long(b) < long(a) - 0.5 ? b : a))] : by === 2 ? [Math.ceil(w.length / 2)] : by ? [...new Set(kinds.flat())].sort((a, b) => a - b) : [];
    const parts = [0, ...xs].map((i, j) => w.slice(i, xs[j]));
    return by === 2 || parts.every(fits) ? parts.join(ZWSP) : w;
  };
  if (n > 1 && TAIL_NO.test(name) && !words[n - 1].includes(NBSP)) { const w = `${words[n - 2]}${NBSP}${words[n - 1]}`, q = cut(w, words[n - 2].length - 2, by % 2); if (q !== w) words.splice(n - 2, 2, q); } // 번호 때문에 가운데를 끊지는 않는다
  const out = words.map((w) => (w.includes(ZWSP) || fits(w) ? w : cut(w, w.length - 2, by)));
  // 가운뎃점은 앞 글자에 붙인다(U+2060): 브라우저는 두 줄의 길이를 맞추느라 가운뎃점 앞에서도 줄을 바꾼다('인간·사회' '·의료 1', 233판)
  return by === 2 || out.every((w) => w.includes(ZWSP) || fits(w)) ? out.join(" ").replace(/(?=[·ㆍ])/g, "\u2060") : null;
}
// 선: 필수는 진한 실선과 큰 화살촉, 권장은 옅은 점선과 작은 화살촉(색은 style.css .rm-ln). [굵기, 화살촉 길이, 화살촉 폭]
const RM_MUST = [2.5, 9, 10], RM_REC = [1.5, 7, 8];
/** SVG 안쪽: 권장을 먼저, 필수를 그 위에. 필수 밑에는 바탕색 테두리(엇갈리는 곳이 끊겨 보여 어느 선인지 안다) */
function rmLines(paths, round = 7) {
  const one = (p, cls) => { const [, long, wide] = p.must ? RM_MUST : RM_REC; return `<path class="${cls}" d="${rmPath(p.pts, round, long - 1)}"/>${cls === "under" ? "" : `<path class="tip ${cls}" d="${rmTip(p.pts, long, wide)}"/>`}`; };
  const must = paths.filter((p) => p.must);
  return [...paths.filter((p) => !p.must).map((p) => one(p, "rec")), ...must.map((p) => one(p, "under")), ...must.map((p) => one(p, "must"))].join("");
}

let rmm = null; // 그려 둔 판 { d: rmMapOf, root, bar: 풀이와 '크게 보기'의 줄, key: 풀이, card, steps: 양 끝 단추의 칸, heads, sc: 가로로 미는 칸, grid, low·up: 선(평소, 눌렀을 때), box: 번호 → 버튼, info: 아래 판,
// o: rmGeo 의 칸 크기, left: 첫 칸의 왼쪽, tall: grid 의 높이, sel: 고른 것(번호나 풀이의 이름), spot: 크게 보기로 옮겨 간 동안 제자리를 맡아 두는 것(renderRmFull) }
let rmAt = null; // 보던 자리 { term: 왼쪽 끝 학기, dx: 그 칸의 왼쪽이 창에서 있던 자리 }. 보기를 오가거나 조건을 바꿔 다시 짜도 그 학기가 있으면 거기부터
// 학기 이름 줄(heads)을 가로로 미는 칸(sc) 안에 넣나. 따로 미는 칸 둘을 스크립트로 맞추면 손가락이 닿은 쪽이 한 장면 먼저 가고 끝에서 따로 튕긴다(사용자 12/27, QA 가 재서 18~64px). 한 칸에 넣으면 위에 붙는 것은 화면 스크롤에
// 묶인 애니메이션이 한다(style.css .is-one). 그것을 스크롤과 같은 스레드에서 돌리는 브라우저에서만 넣는다: 크롬 115 부터, 사파리는 26.4 부터(26.0~26.3 은 위아래로 밀 때 이름 줄이 떤다). 사파리의 math-depth 도 26.4 에서 왔고
// 크롬에는 그 전부터 있어 그것으로 가른다. 나머지 기기는 두 칸 그대로다
const RM_ONE = !!window.CSS && CSS.supports("(animation-timeline: view()) and (math-depth: 1)");
/** 판: 풀이(누르는 것)와 '크게 보기'(1100px 부터), 카드(위에 붙는 학기 이름 줄과 그 양 끝 단추, 가로로 미는 칸), 누른 과목의 아래 판. 자리와 글은 넣은 뒤 rmMapPaint 가 놓는다 */
function rmMapView(plan) {
  rmDrop(false); // 과목을 든 채로 다시 그려지면(다른 기기의 시간표가 왔다) 내려놓는다
  rmPan = null;
  const d = rmMapOf(plan), { cols, items, links, lay } = d;
  const has = (k) => (k === "must" ? links.some((l) => l.must) : k === "rec" ? links.some((l) => !l.must) : k === "slot" ? items.some((x) => x.ring) : k === "taken" ? items.some((x) => x.taken) : items.some((x) => rmIsCls(x, k)));
  const line = (must) => { const [w, long, wide] = must ? RM_MUST : RM_REC, p = [[0, 6], [30, 6]]; return svg(`<svg class="rm-ln" width="30" height="12" viewBox="0 0 30 12" aria-hidden="true"><path class="${must ? "must" : "rec"}" d="${rmPath(p, 0, long - 1)}" stroke-width="${w}"/><path class="tip ${must ? "must" : "rec"}" d="${rmTip(p, long, wide)}"/></svg>`); };
  const key = h("div", { class: "rm-key", role: "group", "aria-label": "골라 보기" }, RM_KEYS.map((row) => row.filter(([k]) => has(k))).filter((row) => row.length).map((row) => h("div", {}, row.map(([k, name]) => h("button", { type: "button", "data-rmk": k, "data-gk": `rmk:${k}`, "aria-pressed": "false" },
    k === "must" || k === "rec" ? line(k === "must") : h("span", { class: `sw${k === "slot" ? " is-slot" : k === "taken" ? " is-taken" : ""}`, "aria-hidden": "true", style: k === "slot" || k === "taken" ? {} : { background: `var(--cls-${k}-bg)`, "border-color": `var(--cls-${k})` } }), name)))));
  const say = (x) => { // 선은 보이기만 하니 읽는 글에 선이수를 넣는다
    const ins = rmIns(d, x.id), part = (must, t) => { const xs = rmNames(d, ins.filter((l) => l.must === must), "s"); return xs.length ? `${t} 선이수 ${xs.join(", ")}` : ""; };
    return [x.ring ? `${x.name} 자리` : x.name, ...(x.warn || []).map(rmBarText), fmtCredit(x.credits), x.taken ? "수강한 과목" : x.label, ...rmTags(x), part(true, "필수"), part(false, "권장")].filter(Boolean).join(", ");
  };
  const boxOf = (x) => h("button", { type: "button", class: `rm-box${x.ring ? " is-slot" : x.taken ? " is-taken" : x.warn ? " is-warn" : ""}`, "data-rmid": String(x.id), "data-gk": `rmb:${x.term}:${x.key || x.name}`, "aria-pressed": "false", "aria-label": say(x),
    style: x.ring ? { "--ring": `var(--cls-${x.ring})` } : x.taken ? { "--dot": clsColor(x.cls) } : { background: clsFill(x.cls), ...clsInk(x.cls) } }, h("span", { "aria-hidden": "true" }), // 이름은 aria-label 이 읽는다(톡백이 보이는 글까지 두 번 읽었다, QA 12/15)
    x.warn ? h("span", { class: "rm-tag is-warn", "aria-hidden": "true" }, rmBarShort(x.warn[0])) : null);
  const order = (xs) => [...xs].sort((a, b) => lay.at.get(a.id).r - lay.at.get(b.id).r); // 읽는 차례는 보이는 차례(위에서 아래로)
  const sub = (q) => [q.name === R.termName(q.term) ? "" : `${q.term.slice(0, 4)}년`, fmtCredit(q.credits)].filter(Boolean).join(" · ");
  const heads = h("div", { class: "rm-heads" }, h("div", {}, cols.map((c) => h("button", { type: "button", "data-rmterm": c.term, "data-gk": `rmt:${c.term}`, "aria-haspopup": "dialog", "aria-label": srLine(c.name, c.gap || sub(c)) }, h("b", {}, c.name), h("span", {}, c.gap || sub(c))))));
  const low = svg('<svg class="rm-ln" aria-hidden="true"></svg>'), up = svg('<svg class="rm-ln is-up" aria-hidden="true"></svg>');
  const near = cols.filter((c) => c.gap).pop(); // 수강한 과목을 넣는 단추는 지금에 가장 가까운 빈 칸 하나에만(폰에서 처음 보이는 칸이다). 다른 빈 칸은 학기 이름을 누르면 시트에 있다
  const gapOf = (c) => h("div", { class: "rm-gap" }, c === near ? h("button", { type: "button", "data-rmfill": c.term, "data-gk": "rmfill" }, h("span", {}, "수강한 과목 넣기")) : h("p", { class: "sr-only" }, "수강한 과목을 아직 넣지 않았어요"));
  // 학기 칸은 region: group 이면 톡백이 옆 학기로 넘어가도 학기 이름을 말하지 않는다(QA 12/15)
  const grid = h("div", { class: "rm-grid" }, low, cols.map((c) => h("div", { role: "region", "aria-label": c.name }, c.items.length ? order(c.items).map(boxOf) : c.gap ? gapOf(c) : h("p", { class: "rm-void" }, "넣은 과목이 없어요"),
    c.season ? [h("button", { type: "button", class: "rm-sea", "data-rmterm": c.season.term, "data-gk": `rmt:${c.season.term}`, "aria-haspopup": "dialog", "aria-label": srLine(c.season.name, fmtCredit(c.season.credits)) }, `${c.season.name} · ${fmtCredit(c.season.credits)}`), order(c.season.items).map(boxOf)] : null)), h("div", { class: "rm-veil" }), up);
  const sc = h("div", { class: "rm-scroll" }, RM_ONE ? heads : null, grid), info = h("dialog", { class: "rm-info", "aria-labelledby": "rm-info-t" });
  const bar = h("div", { class: "rm-bar" }, key, h("button", { type: "button", class: "btn-text rm-big", "aria-label": "로드맵 크게 보기", "data-rmbig": "1", "data-gk": "rm-big" }, icon(I.big, 18), "크게 보기"));
  // 양 끝 단추(198판): 마우스이고 판이 다 들지 않을 때만 보인다(style.css). 키보드는 Tab 으로 칸을 옮기면 판이 따라와서 Tab 차례에는 넣지 않는다
  const steps = h("div", { class: "rm-steps" }, [[-1, "is-prev", "앞쪽 학기 보기", I.left], [1, "is-next", "뒤쪽 학기 보기", I.right]].map(([n, cls, name, ic]) =>
    h("button", { type: "button", class: cls, tabindex: "-1", "aria-label": name, "data-rmstep": String(n) }, icon(ic, 20))));
  const card = h("div", { class: "rm-card" }, steps, RM_ONE ? null : heads, sc);
  const root = h("section", { class: `rm-map${RM_ONE ? " is-one" : ""}`, "aria-label": "학기별 과목", "data-noswipe": "" }, bar, card, info);
  rmm = { d, root, bar, key, card, steps, heads, sc, grid, low, up, info, sel: null, spot: null, box: new Map([...grid.querySelectorAll(".rm-box")].map((b) => [Number(b.dataset.rmid), b])) };
  const press = (e) => {
    const b = e.target.closest("button"), x = b && b.dataset;
    if (!b) { if (e.target.closest(".rm-grid")) rmPick(null); return; } // 빈 곳을 누르면 되돌아온다
    if (x.rmfill) rmFill(x.rmfill);
    else if (x.rmbig) go("rmap");
    else if (x.rmstep) rmStep(Number(x.rmstep));
    else if (x.rmterm) openRmSem(x.rmterm, b);
    else if (x.rmk) rmPick(rmm.sel === x.rmk ? null : x.rmk);
    else if (x.rmmv) openRmMove(d.items[rmm.sel], rmm.box.get(rmm.sel));
    else if (x.rmsw) openRmSwap(d.items[rmm.sel], rmm.box.get(rmm.sel));
    else if (x.rmrq) openRq(x.rmrq, rmm.box.get(rmm.sel)); // 시트를 열면 아래 판은 닫힌다(openSheet). 초점은 그 칸으로 돌아온다
    else if (x.rmclose) { const at = rmm.box.get(rmm.sel); rmPick(null); if (byReader(e) && at) at.focus({ preventScroll: true }); }
    else if (x.rmid) rmPick(rmm.sel === Number(x.rmid) ? null : Number(x.rmid), byReader(e)); // 키보드와 스크린리더로 눌렀으면 초점을 아래 판으로
  };
  root.addEventListener("click", press);
  key.addEventListener("click", (e) => { if (!root.contains(key)) press(e); }); // 크게 보기에서는 풀이가 상단 바에 있다
  // 과목 옮기기(아래 rmHold)와 마우스로 판 끌기(아래 rmPan). 옮길 수 있는 과목을 마우스로 끌면 과목이 바로 들리고 그 밖의 자리를 끌면 판이 움직인다. 손가락은 꾹 눌러야 들린다.
  // 든 동안에는 화면과 판이 손가락을 따라 밀리지 않고, 놓으면 그 누름은 삼킨다
  root.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    const b = e.target.closest(".rm-box"), mine = b && rmHold(e, b);
    rmPan = !mine && e.pointerType === "mouse" && root.classList.contains("can-pan") && e.target.closest(".rm-heads, .rm-scroll") ? { id: e.pointerId, px: e.clientX, py: e.clientY, x: sc.scrollLeft, y: card.scrollTop, on: false } : null;
  });
  root.addEventListener("touchmove", (e) => { if (rmDrag && rmDrag.on && e.cancelable) e.preventDefault(); }, { passive: false });
  root.addEventListener("contextmenu", (e) => { if ((rmDrag && !rmDrag.mouse) || performance.now() - rmDropAt < 400) e.preventDefault(); }); // 윈도우의 터치 화면은 손가락을 뗀 뒤에 온다
  root.addEventListener("dragstart", (e) => e.preventDefault());
  root.addEventListener("click", (e) => { if (rmDropAt && performance.now() - rmDropAt < 400) { e.stopImmediatePropagation(); e.preventDefault(); } rmDropAt = 0; }, true);
  // 안드로이드 앱의 뒤로 가기는 열린 <dialog> 를 닫는다(app/src/native.js). 시트를 열 때도 닫힌다(openSheet). 다른 화면으로 가면 showView 가 되돌린다
  info.addEventListener("close", () => { if (rmm && rmm.info === info && typeof rmm.sel === "number" && !info.open) rmPick(null); });
  sc.addEventListener("scroll", () => {
    if (!rmm || rmm.sc !== sc) return; // 다시 짠 뒤에 앞 판의 scroll 이 늦게 왔다
    rmEnds();
    // 사람이 민 자리만 기억한다. 판을 놓으며 맞춘 자리(rmm.auto)는 넘긴다: 눕히면 칸이 다 들어 맨 앞으로 가는데, 그것을 기억하면 다시 세웠을 때 보던 학기를 잃는다(QA 12/15)
    if (Math.abs(sc.scrollLeft - rmm.auto) >= 1) { rmm.auto = -1; rmKeep(); }
  }, { passive: true });
  if (!RM_ONE) { // 두 칸이면 어느 쪽을 밀어도 다른 쪽을 맞춘다. 맞춰 준 쪽에서 되돌아온 scroll 은 넘긴다(그러지 않으면 움직이던 것이 멈춘다)
    const echo = new Map(), sync = (from, to) => from.addEventListener("scroll", () => {
      if (Math.abs((echo.get(from) ?? -1) - from.scrollLeft) < 1) { echo.delete(from); return; }
      to.scrollLeft = from.scrollLeft;
      echo.set(to, to.scrollLeft);
    }, { passive: true });
    sync(sc, heads);
    sync(heads, sc);
  }
  // 키보드로 간 칸은 다 보이게 민다. 크롬은 32px 만 보여도 보이는 것으로 쳐서 이름이 잘린 채 초점이 간다
  root.addEventListener("focusin", (e) => {
    const b = e.target.closest(".rm-heads button, .rm-scroll button");
    if (!b || !b.matches(":focus-visible")) return;
    const q = b.closest(".rm-gap") || b, edge = rmEdge(), l = q.offsetLeft - edge, r = q.offsetLeft + q.offsetWidth + edge, at = sc.scrollLeft;
    if (l < at) sc.scrollLeft = l; else if (r > at + sc.clientWidth) sc.scrollLeft = r - sc.clientWidth;
  });
  return root;
}
/** 칸을 보이게 밀 때 판 양 끝에 남기는 폭: 양 끝 단추가 있으면 그 단추가 학기 이름을 덮지 않게 */
const rmEdge = () => (rmm.steps.offsetWidth ? 40 : 12);
// Esc 는 고른 것을 되돌린다. 크게 보기에서 고른 것이 없으면 닫는다. 누른 단추에 초점을 주지 않는 브라우저(Safari)가 있어 판이 아니라 문서에서 듣는다. 다른 시트가 떠 있으면 그 시트의 것이다
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || e.defaultPrevented || !rmm || (topSheet() || rmm.info) !== rmm.info) return;
  if (rmm.sel === null) { if (screen === "rmap" && !e.repeat) { e.preventDefault(); back(); } return; }
  e.preventDefault();
  const at = rmm.info.contains(document.activeElement) && rmm.box.get(rmm.sel);
  rmPick(null);
  if (at) at.focus({ preventScroll: true });
});
/** 키보드나 스크린리더로 눌렀나. 톡백이 누르면 detail 이 1 이고 pointerType 이 'mouse' 라서(QA 12/15), 마우스를 쓰지 않는 기기에서 온 mouse 도 스크린리더로 본다 */
const byReader = (e) => e.detail === 0 || (e.pointerType === "mouse" && matchMedia("(hover: none)").matches);
/** 지금 왼쪽 끝에 걸린 학기를 기억한다 */
function rmKeep() {
  const { d, sc, o, left } = rmm, i = Math.min(d.cols.length - 1, Math.max(0, Math.floor((sc.scrollLeft - left + o.gap + o.w / 2) / (o.w + o.gap))));
  rmAt = { term: d.cols[i].term, dx: left + i * (o.w + o.gap) - sc.scrollLeft };
}
/** 그 줄에 경고가 붙은 과목이 있나. 태그가 칸 위로 나와서, 바로 위가 글(계절학기 이름, 좁은 이미지의 두 줄인 학기 이름)이면 그만큼 자리를 더 둔다 */
const rmWarnRow = (items, lay, r) => items.some((x) => x.warn && lay.at.get(x.id).r === r);
// ---- 로드맵 크게 보기(#view-rmap, 디자인 198판. 사용자 12/15 '전체 로드맵이 안 보이는 것도 너무 불편함'): 1100px 부터 있는 글 단추 '크게 보기'가 여는, 창 전체를 쓰는 화면이다(전체 화면 지도와 같은 층).
// 판은 하나뿐이라 그 판을 통째로 옮겨 오고 제자리에는 빈 것(rmm.spot)을 둔다: 누르기, 옮기기, 풀이(상단 바로), 학기 시트가 그대로 되고, 여기서 옮긴 과목은 돌아와도 그대로다
const rmapWide = matchMedia("(min-width: 68.75em)"); // '크게 보기'가 있는 폭(style.css .rm-big)
const rmapCan = () => rmapWide.matches && !!rmm && rmm.root.isConnected;
/** 그 화면을 보이거나, 보이는 동안 판을 다시 짰다 */
function renderRmFull() {
  if (!rmapCan()) { back(); return; }
  const view = $("view-rmap"), on = document.activeElement, gk = view.contains(on) ? on.dataset.gk : "";
  if (!rmm.spot) {
    rmm.root.replaceWith(rmm.spot = h("div", { hidden: true }));
    view.querySelector(".rm-key")?.remove();
    view.querySelector(".topbar").append(rmm.key);
    $("rmap-body").replaceChildren(rmm.root);
  }
  rmMapReady();
  if (gk && !view.contains(document.activeElement)) view.querySelector(`[data-gk="${CSS.escape(gk)}"]`)?.focus({ preventScroll: true });
}
/** 그 화면을 떠난다: 판과 풀이를 제자리로 */
function rmapOff() {
  rmDrop(false); // 과목을 든 채 Alt+← 로 떠났다
  rmPan = null;
  if (rmm && rmm.spot) {
    rmm.bar.prepend(rmm.key);
    rmm.spot.replaceWith(rmm.root);
    rmm.spot = null;
  }
  $("view-rmap").querySelector(".rm-key")?.remove(); // 판이 없어졌으면 남은 옛 것
  $("rmap-body").replaceChildren();
  rmMapReady();
}
rmapWide.addEventListener("change", () => { if (!rmapWide.matches && screen === "rmap") back(); }); // 좁아지면 닫는다
let rmWide = null; // 폭을 지켜보는 것(지금 판 하나만)
/** 화면에 넣은 뒤 자리를 놓는다. 폭이 바뀌면 다시(눕히기, 창 크기. 크게 보기는 높이도). 좁은 화면은 다음 칸이 30% 쯤 걸쳐 더 있다는 것을 보이고, 다 들면 밀지 않는다 */
function rmMapReady() {
  if (rmWide) rmWide.disconnect();
  if (!rmm || !rmm.root.isConnected) return;
  const page = rmm.spot ? $("rmap-body") : $("view-grad");
  let was = "";
  const fit = () => { const at = `${page.clientWidth}|${rmm.spot ? page.clientHeight : ""}`; if (page.clientWidth && at !== was) { was = at; rmMapPaint(); } }; // 숨은 화면은 폭이 0 이다: 보일 때 놓는다
  fit();
  rmWide = new ResizeObserver(fit);
  rmWide.observe(page);
}
finePointer.addEventListener("change", () => { if (rmm && rmm.o && rmm.root.offsetParent) rmMapPaint(); }); // 마우스를 꽂거나 뺐다: 양 끝 단추의 자리
function rmMapPaint() {
  const { d, root, card, steps, heads, sc, grid, low, box, spot } = rmm, { cols, items, lay } = d, k = remPx() / 16, C = cols.length, pad = 12 * k, rest = lay.links.filter((l) => l.show);
  const rim = card.offsetWidth - card.clientWidth, room = root.parentElement.clientWidth - rim; // 다른 카드와 같은 폭이다(198판. 그 전에는 이 판만 본문보다 넓게 폈다). 크게 보기는 창에서 좌우 24 씩 뺀 것. rim: 강제 색의 테두리
  const o = Object.fromEntries(Object.entries(RM_BOX).map(([n, v]) => [n, v * k])), { sub } = o; // sub: 계절학기 이름의 높이
  if (rmWarnRow(items, lay, lay.rows)) o.sub += 8 * k;
  const busy = rmGeo(lay, C, rest, o).busy;
  if (busy > 2) o.gap += (busy - 2) * 6 * k; // 한 칸 사이에 나란한 선이 셋부터는 넓힌다
  const need = (w) => C * w + (C - 1) * o.gap + pad * 2, fit = () => need(96 * k) <= room;
  if (!fit()) { o.gap -= 2 * k; if (!fit()) o.gap += 2 * k; } // 칸 사이를 2 줄여 다 들면 그렇게(넓은 화면의 여덟 학기)
  const all = fit(), side = !all && finePointer.matches ? RM_START * k : pad; // 마우스이고 다 들지 않으면 양 끝에 단추 자리(맨 끝에서도 단추가 학기 이름을 가리지 않는다)
  if (all) o.w = Math.min(160 * k, (room - pad * 2 - (C - 1) * o.gap) / C);
  else if (room >= 300 * k) { const n = Math.max(2, Math.floor((room - side) / (150 * k))); o.w = Math.min(160 * k, Math.max(112 * k, (room - side - n * o.gap) / (n + 0.3))); }
  o.w = Math.floor(Math.min(o.w, room - pad * 2 - o.gap)); // 글자를 크게 써도 한 칸은 창에 든다
  // 크게 보기: 높이가 모자라면 칸 높이를 52 에서 44 까지, 줄 사이를 10 에서 8 까지 같이 줄인다. 그래도 넘치면 판만 스크롤하고 위아래로도 끈다
  const top = 12 * k, foot = 14 * k, most = spot ? $("rmap-body").clientHeight - rim - heads.offsetHeight - top - foot : Infinity, high = (t) => { o.h = (RM_BOX.h - 8 * t) * k; o.lane = (RM_BOX.lane - 2 * t) * k; return rmGeo(lay, C, rest, o).height; };
  let thin = 0; // 줄인 만큼(0~1)
  if (high(0) > most) { thin = Math.min(1, Math.ceil(((high(0) - most) / (high(0) - high(1))) * 8) / 8); high(thin); }
  const G = rmGeo(lay, C, rest, o), left = all && !spot ? Math.max(pad, (room - G.width) / 2) : side, wide = left * 2 + G.width;
  Object.assign(rmm, { o, left, top, tall: `${top + G.height + foot}px` });
  root.classList.toggle("can-pan", !all || G.height > most);
  root.classList.toggle("is-low", thin > 0);
  steps.hidden = all;
  for (const el of [heads.firstChild, grid]) el.style.width = `${wide}px`;
  sc.style.setProperty("--rm-tall", rmm.tall);
  const put = (el, x, y, w, high) => { Object.assign(el.style, { left: `${x}px`, width: `${w}px` }); if (y != null) el.style.top = `${y}px`; if (high) el.style.height = `${high}px`; };
  [...heads.firstChild.children].forEach((b, c) => put(b, left + G.x(c), null, o.w));
  const groups = [...grid.querySelectorAll(":scope > [role=region]")];
  cols.forEach((c, i) => { // 빈 학기와 계절학기 이름
    const none = groups[i].querySelector(".rm-void"), sea = groups[i].querySelector(".rm-sea"), gap = groups[i].querySelector(".rm-gap");
    if (none) put(none, left + G.x(i), top, o.w);
    if (gap) { // 계절학기 층 위까지. 단추는 선이 지나가지 않는 첫 줄에
      const b = gap.firstChild, x = G.x(i), over = G.paths.flatMap(({ pts }) => pts.filter((q, j) => j && pts[j - 1][1] === q[1] && Math.min(q[0], pts[j - 1][0]) < x + o.w && Math.max(q[0], pts[j - 1][0]) > x).map((q) => q[1]));
      put(gap, left + x, top, o.w, G.y(lay.rows - 1) + o.h);
      if (b.matches("button")) Object.assign(b.style, { height: `${o.h}px`, marginTop: `${G.y(Math.max(0, range(0, lay.rows - 1).findIndex((r) => over.every((y) => y < G.y(r) || y > G.y(r) + o.h))))}px` });
    }
    if (sea) put(sea, left + G.x(i), top + G.y(lay.rows) - o.sub - 2 * k, o.w, sub);
  });
  for (const x of items) { const p = G.box(x.id); put(box.get(x.id), left + p.x, top + p.y, p.w, p.h); }
  rmFit();
  for (const el of [low, rmm.up]) { el.setAttribute("width", G.width); el.setAttribute("height", G.height); Object.assign(el.style, { left: `${left}px`, top: `${top}px` }); }
  low.innerHTML = rmLines(G.paths);
  if (rmm.sel !== null) rmPick(rmm.sel, false, true);
  // 처음은 지금 학기(마지막 지난 학기)부터: 다음 학기가 바로 옆에 있고 왼쪽에 앞 칸 끝이 조금 걸친다(195판. 빈 칸이면 수강한 과목을 넣는 단추가 보인다). 보던 학기가 있으면 거기부터
  const at = rmAt && cols.findIndex((c) => c.term === rmAt.term), start = cols.filter((c) => c.past).length - 1;
  sc.scrollLeft = at > 0 || (at === 0 && rmAt) ? left + G.x(at) - rmAt.dx : start > 0 ? left + G.x(start) - RM_START * k : 0;
  heads.scrollLeft = rmm.auto = sc.scrollLeft;
  rmEnds();
  if (typeof rmm.sel === "number") rmSee(rmm.sel, "auto"); // 폰을 눕히거나 창 폭을 바꿔도 고른 칸이 보이게
}
/** 칸에 이름을 넣는다. 두 줄에 안 드는 이름만 작은 글자로 세 줄까지 쓴다(.is-long, 디자인 12/15: 두 줄에서 자르면 끝만 다른 두 과목이 똑같아 보인다).
 *  낱말을 뜻이 나뉘는 자리에서 나눠 두 크기를 먼저 해 보고, 다 안 될 때만 가운데를 끊는다. 그래도 넘치면 말줄임이고 온 이름은 아래 판에 나온다 */
function rmFit() {
  const { d, box, o } = rmm, k = remPx() / 16, first = d.items.length && box.get(d.items[0].id);
  if (!first) return;
  const rulers = [false, true].map((long) => { first.classList.toggle("is-long", long); const { fontSize, fontFamily } = getComputedStyle(first); return canvasRuler(`700 ${fontSize} ${fontFamily}`); }); // 고르면 굵어지니 굵은 폭으로 나눈다
  const wrap = (x, long, by) => { const width = o.w - 14 * k - (x.taken ? 14 * k : 0), widthOf = rulers[+long]; return rmWrap(x.short, width, widthOf, widthOf(x.short) <= width ? 2 : by); }; // 온 이름이 한 줄에 들면 끊기지 않으니 바로 넣는다(여유 1px 안이면 나눌 자리만 품는다)
  const tries = function* (x) { const was = [new Set([null]), new Set([null])]; for (const by of [0, 1, 2]) for (const long of [false, true]) { const t = wrap(x, long, by); if (!was[+long].has(t)) { was[+long].add(t); yield [t, long]; } } }; // 넣어 본 글은 다시 넣지 않는다
  let todo = d.items.map((x) => ({ x, b: box.get(x.id), next: tries(x) }));
  while (todo.length) { // 다 넣고 한꺼번에 잰다(칸마다 재면 그때마다 화면을 다시 놓는다)
    for (const q of todo) {
      const [t, long] = (q.at = q.next.next().value) || [wrap(q.x, true, 2), true];
      q.b.classList.toggle("is-long", long);
      q.b.firstChild.replaceChildren(t, ...(q.x.ring ? [" ", h("i", {}, q.x.count.replace(" ", NBSP))] : []));
    }
    todo = todo.filter(({ at, b }) => at && b.firstChild.scrollHeight > b.firstChild.clientHeight + 6 * k);
  }
}
// 글꼴은 쓰는 글자의 묶음만 나중에 와서(동적 서브셋) 처음에는 대신 쓰는 글꼴로 잰다: 들어오면 다시 잰다
if (document.fonts) document.fonts.addEventListener("loadingdone", () => { if (rmm && rmm.o && rmm.root.offsetParent) rmFit(); });
/** 고른다. sel: 과목이나 자리의 번호(그 과목과 앞 과목들만 남고 아래 판에 설명), 풀이의 이름(그것만 남는다), null 이면 되돌린다. focus: 초점을 아래 판으로, still: 다시 놓기만(밀지 않고 읽지 않는다) */
function rmPick(sel, focus = false, still = false) {
  const { d, root, key, card, sc, grid, up, box, info, o, tall } = rmm, { items, ties, lay } = d;
  rmm.sel = sel;
  for (const b of box.values()) { b.classList.remove("is-keep", "is-me", "is-must", "is-rec"); b.setAttribute("aria-pressed", "false"); b.querySelector(".rm-tag:not(.is-warn)")?.remove(); }
  for (const b of key.querySelectorAll("[data-rmk]")) b.setAttribute("aria-pressed", String(b.dataset.rmk === sel));
  root.classList.toggle("is-on", sel !== null);
  up.innerHTML = "";
  if (typeof sel !== "number") {
    if (info.open) info.close();
    if (tall && sc.style.getPropertyValue("--rm-tall") !== tall) { // 크게 보기에서 아래 판을 피해 늘렸던 것(rmSee)을 되돌린다. 밀렸던 만큼은 움직여 보인다
      const was = card.scrollTop;
      sc.style.setProperty("--rm-tall", tall);
      if (was - card.scrollTop > 1 && !reduceMotion.matches && grid.animate) grid.animate([{ transform: `translateY(${card.scrollTop - was}px)` }, { transform: "none" }], { duration: 200, easing: "cubic-bezier(0.2, 0, 0, 1)" });
    }
  }
  if (sel === null) return;
  let lines, keep;
  if (typeof sel === "number") {
    ({ keep, lines } = rmBack(d, sel));
    box.get(sel).classList.add("is-me");
    box.get(sel).setAttribute("aria-pressed", "true");
    for (const l of ties.filter((q) => q.z === sel)) { // 테와 태그는 바로 앞 선이수에만(더 앞 과목은 덮개만 벗는다). 색 말고도 테두리 꼴과 글로 가린다
      const b = box.get(l.s);
      b.classList.add(l.must ? "is-must" : "is-rec");
      b.append(h("span", { class: "rm-tag" }, l.must ? "필수" : "권장"));
    }
  } else {
    lines = sel === "must" || sel === "rec" ? lay.links.filter((l) => l.show && l.must === (sel === "must")) : [];
    keep = new Set(lines.length ? lines.flatMap((l) => [l.s, l.z]) : items.filter((x) => (sel === "slot" ? x.ring : sel === "taken" ? x.taken : rmIsCls(x, sel))).map((x) => x.id));
  }
  for (const id of keep) box.get(id).classList.add("is-keep");
  up.innerHTML = rmLines(rmGeo(lay, d.cols.length, lines, o).paths);
  if (typeof sel !== "number" || still) return;
  hideSnackbar(); // 아래 판은 스낵바가 뜨는 자리에 열린다. 떠 있으면 판의 단추를 가려 자리를 잇달아 채울 수 없었다(QA 12/24). 되돌릴 길은 시트의 '원래 과목'과 카드의 '원래대로'에 남는다
  paintRmInfo(items[sel]);
  info.open = true; // show() 는 초점을 옮긴다
  if (focus) info.querySelector("h3").focus({ preventScroll: true });
  const ins = rmIns(d, sel), part = (must, t) => { const xs = rmNames(d, ins.filter((l) => l.must === must), "s"); return xs.length ? ` ${t} 선이수 ${xs.join(", ")}.` : ""; };
  const x = items[sel];
  if (!focus) announce(`${[x.name, ...(x.warn || []).map(rmBarText)].join(". ")}.${x.ring ? ` ${x.label}` : x.taken ? " 수강한 과목" : ins.length ? part(true, "필수") + part(false, "권장") : " 이어진 선이수 과목이 없어요"}`); // '이어진': 로드맵에 없거나 학기를 모르는 선이수는 잇지 못한다(라이팅 12/15)
  rmSee(sel);
}
/** 그 과목에서 선이수를 끝까지 거슬러 올라간다(디자인 195판, 사용자 12/15 '누르면 더 앞 과목까지'). keep: 그 과목과 앞 과목 모두의 번호, lines: 그 과목으로 들어오는 선 모두와, 더 앞에서는 평소에 긋는 선.
 *  그것만으로 안 이어지는 과목은 가장 가까운 뒤 과목으로 가는 선을 하나 더 긋는다(선 없이 남으면 왜 남았는지 모르고, 평소에 빼 둔 권장까지 다 그으면 엉킨다).
 *  옮겨서 앞뒤가 뒤집힌 선이수는 선 없이 남는다(197판) */
function rmBack({ items, ties, lay }, id) {
  const reach = (links, to) => { for (const z of to) for (const l of links) if (l.z === z) to.add(l.s); return to; }; // 도는 동안 넣은 것도 이어서 돈다
  const keep = reach(ties, new Set([id])), lines = lay.links.filter((l) => keep.has(l.z) && (l.z === id || l.show));
  const tied = reach(lines, new Set([id, ...ties.filter((l) => keep.has(l.z) && items[l.s].at >= items[l.z].at).map((l) => l.s)]));
  for (const i of [...keep].sort((a, b) => items[b].at - items[a].at)) { // 뒤 학기부터: 그 뒤 과목은 이미 이어져 있다
    if (tied.has(i)) continue;
    lines.push(lay.links.filter((l) => l.s === i && tied.has(l.z)).reduce((a, b) => (items[b.z].at < items[a.z].at ? b : a)));
    reach(lines, tied.add(i));
  }
  return { keep, lines };
}
/** 고른 칸과 앞 과목들이 보이게 민다. 다 안 들면 고른 칸은 꼭 보이게 두고 가까운 학기부터. 위아래로는 붙은 학기 이름 줄과 아래 판에 가리지 않게(다 안 들면 바로 앞 선이수까지, 그것도 안 들면 고른 칸만).
 *  크게 보기는 화면 대신 판을 민다. 낮은 줄이 아래 판에 가리는데 더 밀 데가 없으면 판 아래를 그만큼 늘린다(고른 것을 풀면 되돌린다, rmPick) */
function rmSee(id, behavior = reduceMotion.matches ? "auto" : "smooth") {
  const { d, card, sc, grid, heads, info, box, spot } = rmm, edge = 12, side = rmEdge(), before = [...rmBack(d, id).keep].filter((i) => i !== id), near = before.filter((i) => d.ties.some((l) => l.z === id && l.s === i));
  const me = box.get(id), x = (b) => [b.offsetLeft, b.offsetLeft + b.offsetWidth], [l, r] = x(me), lefts = before.map((i) => x(box.get(i))[0]).filter((v) => r - v <= sc.clientWidth - side * 2);
  const from = Math.min(l, ...lefts) - side, to = r + side, now = sc.scrollLeft, far = before.length > lefts.length; // 안 드는 앞 과목이 있으면 고른 칸을 오른쪽 끝에 둔다
  const left = far ? to - sc.clientWidth : from < now ? from : to > now + sc.clientWidth ? to - sc.clientWidth : now;
  if (Math.abs(left - now) > 1) sc.scrollTo({ left, behavior });
  const hs = getComputedStyle(heads), stick = RM_ONE ? hs.animationName !== "none" : hs.position === "sticky"; // 눕힌 폰은 이름 줄이 붙지 않는다: 상단 바까지만
  const pin = !stick ? getComputedStyle(document.documentElement).scrollPaddingTop : RM_ONE ? getComputedStyle(sc).viewTimelineInset : hs.top; // 이름 줄이 붙는 자리(--rm-top)
  const lo = (spot ? card.getBoundingClientRect().top : parseFloat(pin) || 0) + (stick ? heads.offsetHeight : 0) + edge, hi = info.getBoundingClientRect().top - edge;
  const ys = (bs) => { const q = bs.map((b) => b.getBoundingClientRect()); return [Math.min(...q.map((v) => v.top)), Math.max(...q.map((v) => v.bottom))]; };
  const [a, b] = [before, near, []].map((ids) => ys([me, ...ids.map((i) => box.get(i))])).find(([p, q], k) => k === 2 || q - p <= hi - lo);
  const top = b > hi ? Math.min(b - hi, a - lo) : a < lo ? a - lo : 0;
  if (Math.abs(top) <= 1) return;
  if (!spot) { window.scrollBy({ top, behavior }); return; }
  const lack = card.scrollTop + top + $("rmap-body").clientHeight - card.scrollHeight;
  if (top > 0 && lack > 0) sc.style.setProperty("--rm-tall", `${grid.offsetHeight + lack}px`);
  card.scrollBy({ top, behavior });
}
/** 아래 판: 이름, 학기와 학점과 채우는 요건, 옮긴 과목이면 까닭(한 줄에 하나), 선이수와 다음 과목(이 과목이 선이수인 과목). 과목 단추를 누르면 그 과목으로 간다. 선이수와 다음 과목은
 *  저마다 한 줄이고 넘치면 옆으로 민다(판을 덜 가리게). 자리는 무엇을 고르는 칸인지와 요건 보기.
 *  이름 오른쪽에 바꾸기(그 묶음에 다른 과목이 있을 때)와 옮기기, 정해진 목록이 있는 자리는 과목 고르기와 요건 보기를 반씩(221판) */
function paintRmInfo(x) {
  const { d, info } = rmm, { ties, items } = d, ins = rmIns(d, x.id);
  const go = (i, must) => h("li", {}, h("button", { type: "button", class: must ? "is-must" : "", "data-rmid": String(i) }, must === undefined ? null : h("span", { class: "rm-tag" }, must ? "필수" : "권장"), items[i].short));
  const ways = rmWays(x), alts = rmAlts(x), was = (gradNow.rm.plan.moved || []).some((m) => gradNow.same(m.code) === x.key);
  const rel = (title, list) => (list.length ? h("div", { class: "rm-rel" }, h("span", { class: "t" }, title), h("ul", {}, list)) : null);
  const act = (cls, data, name) => h("button", { type: "button", class: `btn-text ${cls}`, [data]: "1", "aria-label": `${x.name} ${name}` }, name);
  const acts = [alts && !x.ring ? act("rm-sw", "data-rmsw", "바꾸기") : null, ways ? act("rm-mv", "data-rmmv", "옮기기") : null].filter(Boolean);
  const rq = x.ring && x.rq ? h("button", { type: "button", class: "btn-secondary", "data-rmrq": x.rq }, "요건 보기") : null;
  info.replaceChildren(h("div", { class: "rm-what" }, h("h3", { id: "rm-info-t", tabindex: "-1" }, x.name), h("p", { class: "m" }, dotted([x.when, fmtCredit(x.credits), x.taken ? "수강한 과목" : x.label, ...rmTags(x), was ? "옮긴 과목" : ""].filter(Boolean))),
    (x.warn || []).map((w) => h("p", { class: "m is-warn" }, rmBarText(w)))),
    ...(acts.length ? [h("div", { class: "rm-acts" }, acts)] : []), // replaceChildren 은 null 을 글자로 적는다
    h("button", { type: "button", class: "icon-btn", "aria-label": "닫기", "data-rmclose": "1" }, icon(I.x, 24)),
    h("div", { class: "rm-more" }, x.ring ? (alts ? h("div", { class: "rm-btns" }, h("button", { type: "button", class: "btn-secondary", "data-rmsw": "1" }, "과목 고르기"), rq) : rq)
      : [rel("선이수", ins.map((l) => go(l.s, l.must))), ins.length || x.taken ? null : h("p", { class: "m" }, "이어진 선이수 과목이 없어요"), rel("다음 과목", ties.filter((l) => l.s === x.id).map((l) => go(l.z)))]));
}
// ---- 과목 옮기기(디자인 195판, 사용자 12/15 '로드맵에서 과목 꾹 눌러서 옮길 수 있도록 하면 좋을 듯'). 로드맵이 넣은 과목만 옮긴다(수강한 과목과 자리는 아니다). 옮긴 과목은 그 학기에 붙고
// 나머지 과목은 그대로, 자리만 남는 학점에 맞춰 다시 놓인다(엔진 moves). 까닭이 있는 학기에도 놓이고 그 과목에 경고를 단다(197판, 사용자 12/15 '나. 놓게 하고 경고만 보이기'): 열리지 않는 학기,
// 필수 선이수의 앞뒤, 시간 겹침, 최대 학점. 권장 선이수는 까닭이 아니다. 까닭은 엔진이 다 준다(plan.moveTo 와 plan.moved 의 reasons: [{ reason, with }], 앞의 것부터). 놓이지 않는 것은 지난 학기뿐이다.
// 끌지 않는 길은 아래 판의 '옮기기'(openRmMove)이고 키보드와 스크린리더도 그 길이다(SC 2.5.7)
const RM_HOLD = 400, RM_SLOP = 8, RM_EDGE = 48; // 꾹 누르는 시간(ms), 그동안 흔들려도 되는 거리(px), 판이 저절로 밀리는 양 끝의 폭(px. 손가락의 크기라 글자 크기를 따르지 않는다)
const RM_BAR = { not_offered: "열리지 않는 학기", prereq: "선이수 순서 어긋남", next: "선이수 순서 어긋남", clash: "시간 겹침", full: "최대 학점 초과" }; // 짧은 까닭(글은 라이팅 12/15)
/** 이 과목이 갈 수 있는 학기들(엔진 moveTo). 옮기지 못하는 것(수강한 과목, 자리, 옛 엔진)이면 null */
function rmWays(x) {
  const plan = gradNow && gradNow.rm && gradNow.rm.plan;
  return x.ring || x.taken || !plan || !plan.moveTo ? null : plan.moveTo(x.key);
}
/** 옮긴 과목 가운데 경고를 달 것: 과목 열쇠 → 까닭들 */
const rmWarns = (plan) => new Map((plan.moved || []).filter((m) => m.reasons.length).map((m) => [gradNow.same(m.code), m.reasons]));
/** 과목 x 를 그 학기(w: moveTo 의 하나)에 놓으면 달릴 까닭들. 경고는 옮긴 과목에만 달려서, 지금 학기는 지금 달린 것 그대로이고 원래 학기는 늘 없다 */
const rmWhy = (x, w) => (w.here ? x.warn : w.home ? null : w.reasons) || [];
const rmBarShort = (w) => RM_BAR[w.reason] || RM_BAR.not_offered;
/** 온 문장의 까닭. 과목은 칸에 적힌 이름으로 부른다 */
function rmBarText(w) {
  const name = w.with ? rmMapOf(gradNow.rm.plan).nameOf(w.with) : "";
  return w.reason === "prereq" ? `${name}보다 나중에 수강해야 해요` : w.reason === "next" ? `${name}보다 먼저 수강해야 해요` : w.reason === "full" ? `학기당 최대 ${rmCaps().cap}학점을 넘어요`
    : w.reason === "clash" ? (name ? `${name} 수업과 시간이 겹쳐요` : "다른 과목과 시간이 겹쳐요") : "이 학기에는 열리지 않아요";
}
let rmDrag = null, rmDropAt = 0; // 누르고 있는 과목 { x, b: 그 칸, id: 포인터, px·py: 누른 자리, cx·cy: 지금 자리, mouse: 마우스인가(꾹 누르지 않아도 끌면 들린다),
// on: 들었나, far: 움직였나(갔다가 돌아와도), why: 칸마다의 까닭들(놓지 못하는 지난 학기는 null), at: 지금 칸, sea: 계절학기 과목의 제자리, over: 놓을 칸(-1), edge: 판 끝에 댄 때, card: 들린 칸 }
/** 누른 과목을 들 준비를 한다 → 옮길 수 있는 과목인가. 마우스는 판이 다 들지 않아도 끌면 바로 들린다(사용자 12/17 '마우스로 과목 옮기는 거 잘 안 됨'. 198판은 판이 다 들지 않으면 꾹 눌러야 들려서,
 *  크게 보기에서 높이만 조금 넘쳐도 끌 때 아무 일도 없었다) */
function rmHold(e, b) {
  rmDrop(false);
  const x = rmm.d.items[Number(b.dataset.rmid)], ways = rmWays(x), mouse = e.pointerType === "mouse";
  if (!ways) return false;
  const g = rmDrag = { x, b, ways, id: e.pointerId, px: e.clientX, py: e.clientY, cx: e.clientX, cy: e.clientY, mouse, on: false, over: -1 };
  if (!mouse) g.timer = setTimeout(() => { if (rmDrag === g) rmLift(); }, RM_HOLD);
  return true;
}
document.addEventListener("pointermove", (e) => {
  const g = rmDrag;
  if (!g || e.pointerId !== g.id) return;
  if (g.mouse && !(e.buttons & 1)) { rmDrop(false); return; } // 놓은 것을 듣지 못했다(끄는 사이 메뉴나 다른 창이 떴다)
  Object.assign(g, { cx: e.clientX, cy: e.clientY });
  const gone = Math.hypot(g.cx - g.px, g.cy - g.py);
  if (gone > RM_SLOP) g.far = true;
  if (!g.on) {
    if (gone <= (g.mouse ? 4 : RM_SLOP)) return;
    if (!g.mouse) { rmDrop(false); return; } // 꾹 누르기 전에 움직였다: 판이나 화면을 미는 것이다
    rmLift();
  }
  rmDragAt();
});
document.addEventListener("pointerup", (e) => { if (rmDrag && e.pointerId === rmDrag.id) rmDrop(true); });
document.addEventListener("pointercancel", (e) => { if (rmDrag && e.pointerId === rmDrag.id) rmDrop(false); });
// 마우스로 판 끌기(198판, 사용자 12/15 '마우스로 잡고 움직이는 것도 안되고, 휠클릭만 되니까 너무 불편함'): 판이 다 들지 않으면(.can-pan) 빈칸, 학기 이름, 옮길 수 없는 과목을 끌 때 옆으로 움직인다. 4 넘게 끌면 끄는 것이고
// 놓을 때의 누름은 삼킨다. 위아래는 화면 스크롤 그대로이고, 크게 보기에서 판이 넘칠 때만 위아래로도 끈다
let rmPan = null; // { id: 포인터, px·py: 누른 자리, x·y: 그때 판이 밀려 있던 자리, on: 끄는 중 }
document.addEventListener("pointermove", (e) => {
  const p = rmPan;
  if (!p || e.pointerId !== p.id) return;
  if (!(e.buttons & 1) || !rmm) { rmPanEnd(); return; } // 놓은 것을 듣지 못했다
  const { root, card, sc, spot } = rmm, dx = e.clientX - p.px, dy = e.clientY - p.py;
  if (!p.on) {
    if (Math.abs(dx) <= 4 && !(spot && Math.abs(dy) > 4)) return;
    rmDrop(false);
    p.on = true;
    root.classList.add("is-pan");
    try { card.setPointerCapture(p.id); } catch { /* 이미 놓았다 */ }
  }
  sc.scrollLeft = p.x - dx;
  if (spot) card.scrollTop = p.y - dy;
});
function rmPanEnd() {
  const p = rmPan;
  rmPan = null;
  if (!p || !p.on) return;
  rmDropAt = performance.now();
  if (rmm) rmm.root.classList.remove("is-pan");
}
for (const t of ["pointerup", "pointercancel"]) document.addEventListener(t, (e) => { if (rmPan && e.pointerId === rmPan.id) rmPanEnd(); });
/** 양 끝 단추: 다 보이는 학기 수에서 하나 뺀 만큼(적어도 하나) 간다. 보던 끝 학기가 남아 어디까지 봤는지 안다 */
function rmStep(dir) {
  const { d, sc, o, left } = rmm, side = RM_START * (remPx() / 16), w = o.w + o.gap, at = sc.scrollLeft;
  const a = Math.ceil((at + side - left - 1) / w), b = Math.floor((at + sc.clientWidth - side - left - o.w + 1) / w); // 두 단추 사이에 다 보이는 첫 칸과 끝 칸
  const to = Math.min(d.cols.length - 1, Math.max(0, a + dir * Math.max(1, b - a)));
  sc.scrollTo({ left: left + to * w - side, behavior: reduceMotion.matches ? "auto" : "smooth" });
}
/** 맨 끝이면 그쪽 단추를 끈다(숨기지 않는다. 사용자 11/16 '화살표는 없애진 마. 차라리 색을 옅게 하던지') */
function rmEnds() {
  const { sc, steps } = rmm, [a, b] = steps.children;
  a.disabled = sc.scrollLeft <= 1;
  b.disabled = sc.scrollLeft >= sc.scrollWidth - sc.clientWidth - 1;
}
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !rmDrag || !rmDrag.on) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  rmDrop(false);
  document.addEventListener("pointerup", () => { rmDropAt = performance.now(); }, { once: true }); // 아직 누르고 있다: 뗄 때의 누름도 삼킨다
}, true);
/** 든다: 그 칸은 점선 자국만 남고, 지난 학기는 덮개(scrim)로 덮인다. 까닭이 있는 학기는 이름 칸이 옅은 경고 색이 되고 그 아래 줄이 까닭으로 바뀐다(놓을 수는 있다). 필수 선이수와 다음 과목은 덮개 위에 남고 선이 이어진다 */
function rmLift() {
  const g = rmDrag, { d, root, heads, grid, up, box, o, left } = rmm, { cols, ties, lay } = d;
  rmPan = null; // 이제 끄는 것은 과목이다
  rmPick(null);
  g.on = true;
  g.why = cols.map((c) => { const w = !c.past && g.ways.find((q) => q.term === c.term); return w ? rmWhy(g.x, w) : null; }); // 지난 학기로는 옮기지 않는다
  g.at = cols.findIndex((c) => c.term === g.x.term);
  const sea = cols.findIndex((c) => c.season && c.season.term === g.x.term); // 계절학기 과목의 제자리는 그 칸의 계절학기 층이다. 같은 칸이라도 그 위에 놓으면 정규 학기로 간다
  if (sea >= 0) g.sea = { i: sea, y: grid.querySelectorAll(":scope > [role=region]")[sea].querySelector(".rm-sea").offsetTop };
  const past = cols.filter((c) => c.past).length; // 늘 왼쪽부터 이어져 있어 덮개는 하나다
  if (past) grid.append(h("div", { class: "rm-off", style: { left: "0px", width: `${left + past * (o.w + o.gap) - o.gap / 2}px` } }));
  [...heads.firstChild.children].forEach((b, i) => {
    const why = g.why[i];
    b.classList.toggle("is-off", !why);
    if (!why || !why.length) return;
    b.classList.add("is-warn");
    b.dataset.was = b.lastChild.textContent;
    b.lastChild.textContent = rmBarShort(why[0]);
  });
  const tied = (l) => l.must && (l.s === g.x.id || l.z === g.x.id);
  for (const l of ties.filter(tied)) {
    const b = box.get(l.z === g.x.id ? l.s : l.z);
    b.classList.add("is-keep", "is-must");
    if (l.z === g.x.id) b.append(h("span", { class: "rm-tag" }, "필수"));
  }
  up.innerHTML = rmLines(rmGeo(lay, cols.length, lay.links.filter(tied), o).paths); // lay.links: 길이 정해진 선
  const r = g.b.getBoundingClientRect(), inside = (v, size) => Math.min(size, Math.max(0, v)); // 아래 판이 닫히며 화면이 밀렸어도 든 칸은 손가락 아래에
  Object.assign(g, { dx: inside(g.px - r.left, r.width), dy: inside(g.py - r.top, r.height) + (g.mouse ? 0 : 20) }); // 손가락에 이름이 가리지 않게 조금 위로
  g.card = h("div", { class: "rm-box is-lift", "aria-hidden": "true", style: { width: `${r.width}px`, height: `${r.height}px`, background: clsFill(g.x.cls), ...clsInk(g.x.cls) } }, h("span", {}, g.b.firstChild.textContent));
  g.card.classList.toggle("is-long", g.b.classList.contains("is-long"));
  g.card.append(g.tag = h("span", { class: "rm-tag is-warn", hidden: true }));
  g.hit = h("div", { class: "rm-over", hidden: true, style: { width: `${o.w + 12}px` } });
  grid.append(g.hit);
  root.append(g.card);
  root.classList.add("is-move");
  g.b.classList.add("is-from");
  try { g.b.setPointerCapture(g.id); } catch { /* 이미 놓았다 */ }
  rmDragAt();
  let last = 0;
  const roll = (now) => { // 양 끝에 가까이 대면 판이 밀린다(든 자리에서 조금 움직인 뒤부터: 끝에 있던 칸을 들자마자 밀리지 않게). 초당 120~840px: 120Hz 화면에서도 같은 빠르기.
    // 끝에 0.35초 머문 뒤부터 0.6초에 걸쳐 빨라진다: 바로 밀면 끝에 조금만 걸린 옆 학기에 놓으려다 한 학기를 지나친다(QA 12/15, 360×780 에서 6번에 0번)
    if (rmDrag !== g) return;
    const { sc } = rmm, q = sc.getBoundingClientRect(), a = RM_EDGE - (g.cx - q.left), b = RM_EDGE - (q.right - g.cx), v = a > 0 ? -a : b > 0 ? b : 0, ms = Math.min(50, now - (last || now - 16));
    last = now;
    g.edge = v ? g.edge || now : 0;
    const on = now - g.edge - 350;
    if (v && on > 0 && Math.hypot(g.cx - g.px, g.cy - g.py) > 12) {
      const was = sc.scrollLeft;
      sc.scrollLeft += (Math.sign(v) * (120 + (Math.min(840, 120 + Math.abs(v) * 15) - 120) * Math.min(1, on / 600)) * ms) / 1000;
      if (sc.scrollLeft !== was) rmDragAt();
    }
    g.raf = requestAnimationFrame(roll);
  };
  g.raf = requestAnimationFrame(roll);
}
/** 든 칸을 손가락에 맞추고 놓일 학기를 본다. 학기만 본다: 어느 높이에 놓아도 된다. 까닭이 있는 학기 위에서는 놓일 학기의 테와 이름 칸이 경고 색이고, 든 칸에 놓은 뒤와 같은 경고가 미리 붙는다(197판) */
function rmDragAt() {
  const g = rmDrag, { grid, heads, o, left, root } = rmm, r = grid.getBoundingClientRect(), card = root.querySelector(".rm-card").getBoundingClientRect();
  g.card.style.transform = `translate(${g.cx - g.dx}px, ${g.cy - g.dy}px) scale(1.04)`; // 조금 커져 떠 보인다. scale 속성으로 따로 주면 옮긴 거리까지 늘어나 손가락에서 벗어난다
  const at = Math.floor((g.cx - r.left - left + o.gap / 2) / (o.w + o.gap)), i = g.cx >= card.left && g.cx <= card.right ? Math.min(g.why.length - 1, Math.max(0, at)) : at; // 판 양 끝의 여백은 끝 학기의 것이다: 끝에 대고 판을 끝까지 민 채 그대로 놓는다
  const on = g.why[i] && g.cy > card.top - 24 && g.cy < card.bottom + 24;
  const over = on && !(g.sea && g.sea.i === i && g.cy - r.top >= g.sea.y) ? i : -1;
  if (over === g.over) return;
  g.over = over;
  [...heads.firstChild.children].forEach((b, n) => b.classList.toggle("is-over", n === over));
  const why = (g.why[over] || [])[0];
  for (const el of [g.card, g.hit]) el.classList.toggle("is-warn", !!why);
  g.tag.hidden = !why;
  if (why) g.tag.textContent = rmBarShort(why);
  g.hit.hidden = over < 0;
  if (over >= 0) g.hit.style.left = `${left + over * (o.w + o.gap) - 6}px`;
}
/** 놓는다(drop 이 false 면 그만둔다). 제자리나 지난 학기에 놓으면 돌아가고, 든 채 움직이지 않았으면 누른 것과 같다(아래 판이 뜬다) */
function rmDrop(drop) {
  const g = rmDrag;
  rmDrag = null;
  if (!g) return;
  clearTimeout(g.timer);
  cancelAnimationFrame(g.raf);
  if (!g.on || !rmm) return;
  rmDropAt = performance.now();
  const { root, heads, grid, up, box, d } = rmm, still = drop && !g.far, go = drop && !still && g.over >= 0 && g.over !== g.at;
  root.classList.remove("is-move");
  for (const el of grid.querySelectorAll(".rm-off, .rm-over")) el.remove();
  for (const b of heads.firstChild.children) { b.classList.remove("is-off", "is-warn", "is-over"); if (b.dataset.was != null) { b.lastChild.textContent = b.dataset.was; delete b.dataset.was; } }
  for (const b of box.values()) { b.classList.remove("is-keep", "is-must"); b.querySelector(".rm-tag:not(.is-warn)")?.remove(); }
  up.innerHTML = "";
  if (go) { const at = g.card.getBoundingClientRect(); g.card.remove(); rmMoveTo(g.x, d.cols[g.over].term, at); return; }
  const end = () => { g.card.remove(); g.b.classList.remove("is-from"); }, to = g.b.getBoundingClientRect();
  if (reduceMotion.matches || !g.card.animate) end();
  else g.card.animate([{ transform: g.card.style.transform }, { transform: `translate(${to.left}px, ${to.top}px) scale(1)` }], { duration: 200, easing: "cubic-bezier(0.2, 0, 0, 1)" }).finished.then(end, end);
  if (still) rmPick(g.x.id);
}
/** 과목을 그 학기로 옮긴다(원래 학기면 옮긴 것을 지운다). 다시 짠 판에서 칸들이 앞 자리에서 새 자리로 움직이고, 스낵바로 되돌린다. at: 들고 있던 칸의 자리.
 *  까닭은 알림에 붙이지 않는다: 초점이 가는 그 과목의 이름이 까닭을 읽고, 붙이면 톡백이 알림을 통째로 지운다(QA 12/15) */
function rmMoveTo(x, term, at = null) {
  const s = rmStore(), to = (rmWays(x) || []).find((w) => w.term === term), moves = { ...s.moves }, text = `${rmTermName(term)}로 옮겼어요`;
  if (!to) return;
  if (to.home) delete moves[x.key]; else moves[x.key] = term;
  rmSay(text, () => rmApply({ moves }, x.key, at));
  showSnackbar(text, "되돌리기", () => rmUndo({ moves: s.moves }, x.key));
}
/** 스낵바의 되돌리기: 초점도 되돌린 칸으로. 사파리는 누른 버튼에 초점을 주지 않아서 rmApply 는 초점이 스낵바에 있었는지 모른다 */
function rmUndo(to, id, at) {
  rmSay("", () => rmApply(to, id, at));
  focusTo(rmBoxOf(id));
}
const RM_LATE = 1000; // 초점을 옮기며 알리는 글은 이만큼(ms) 늦게 넣는다: 톡백이 초점이 간 칸을 0.1초 안에 두 번 읽고, 두 번째가 그 사이에 줄 선 글을 지운다(QA 12/24. 0.3초로는 가끔 지워진다)
/** 바꾸고 그 글을 읽어 준다(스낵바는 보이기만 한다). 넣은 과목 수가 달라졌으면 이어서 한 번에: 따로 알리면 뒤의 것이 앞의 것을 지운다. text 가 없으면(되돌리기) 달라진 수만 */
function rmSay(text, run) {
  const was = rmSaid;
  run();
  rmTold = { text, at: performance.now() + RM_LATE };
  announce([text, rmSaid === was ? "" : rmSaid].filter(Boolean).join(". "), "status", RM_LATE); // 읽을 것이 없어도 부른다: 되돌린 것의 '바꿨어요'가 뒤늦게 읽히지 않게
}
/** 판의 과목이나 자리를 다시 짠 뒤에도 알아보는 이름(과목은 열쇠, 자리는 꼴과 이름과 학기) */
const rmIdOf = (x) => x.key || `${x.ring}|${x.name}|${x.term}`;
/** 그 이름의 칸(같은 과목이 둘이면 뒤 학기) */
const rmBoxOf = (id) => { const x = id && rmm && rmm.d.items.filter((q) => rmIdOf(q) === id).pop(); return x ? rmm.box.get(x.id) : null; };
/** 옮긴 과목(moves)과 바꾼 과목(swaps)을 바꿔 다시 짠다. id 가 있으면 그 칸이 보이게 하고, 판이나 스낵바에 있던 초점은 그 칸으로(끌었거나 되돌렸다).
 *  at: 그 칸이 움직이기 시작할 자리. 끌어 놓은 자리(DOMRect)이거나, 새로 들어오는 칸이면 그것이 대신하는 칸의 이름(221판) */
function rmApply(to, id = null, at = null) {
  const was = rmm ? new Map(rmm.d.items.map((x) => [rmIdOf(x), rmm.box.get(x.id).getBoundingClientRect()])) : null;
  if (was && at) { if (typeof at !== "string") was.set(id, at); else if (!was.has(id) && was.has(at)) was.set(id, was.get(at)); }
  const on = document.activeElement, had = rmm && [rmm.root, $("snackbar")].some((el) => el.contains(on)), ring = had && on.matches(":focus-visible"), top = rmm && rmm.root.getBoundingClientRect().top, down = rmm && rmm.card.scrollTop;
  store.set(ROADMAP, { ...rmStore(), ...to });
  rmRepaint();
  if (!rmm || !rmm.root.isConnected) return; // 자료를 다시 받는 중
  const b = rmBoxOf(id);
  if (b) {
    if (rmm.spot) rmm.card.scrollTop = down; else window.scrollBy(0, rmm.root.getBoundingClientRect().top - top); // 옮긴 과목 카드가 생기거나 없어져도 보던 판은 그 자리에
    b.scrollIntoView({ block: "nearest", inline: "nearest" });
    rmm.heads.scrollLeft = rmm.sc.scrollLeft;
    if (had) b.focus({ preventScroll: true, focusVisible: ring }); // 다시 그리며 앞 초점이 사라져, 정해 주지 않으면 크롬은 끌어 옮긴 것에도 초점 테를 보인다
  }
  if (!was || reduceMotion.matches || !rmm.root.animate) return;
  const o = { duration: 200, easing: "cubic-bezier(0.2, 0, 0, 1)" }; // dur-move, ease-standard
  for (const x of rmm.d.items) {
    const el = rmm.box.get(x.id), p = was.get(rmIdOf(x)), q = el.getBoundingClientRect();
    if (!p) el.animate([{ opacity: 0 }, { opacity: 1 }], o);
    else if (Math.abs(p.left - q.left) + Math.abs(p.top - q.top) > 1) el.animate([{ transform: `translate(${p.left - q.left}px, ${p.top - q.top}px)`, zIndex: 3 }, { transform: "none", zIndex: 3 }], o);
  }
  rmm.low.animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], { ...o, duration: 300 });
}
/** 학기 옮기기 시트(#rm-move): 끌지 않는 길. 학기마다 한 줄이고 누르면 바로 옮긴다. 둘째 줄은 달력 학기이고, 까닭이 있으면 그 대신 까닭을 다 적는다(한 줄에 하나, 197판). 계절학기는 까닭이 없는 것만 */
function openRmMove(x, opener) {
  const ways = rmWays(x).map((w) => ({ ...w, why: rmWhy(x, w).map(rmBarText) })).filter((w) => !w.seasonal || w.here || !w.why.length);
  $("rmv-meta").textContent = `${x.name} · ${fmtCredit(x.credits)}`;
  $("rmv-list").replaceChildren(...ways.map((w) => {
    const name = rmTermName(w.term), m = [name === R.termName(w.term) ? "" : R.termName(w.term), w.home && !w.here ? "원래 학기" : ""].filter(Boolean).join(" · ");
    return h("li", {}, h("button", { type: "button", class: "rm-to", "data-rmto": w.term, "aria-current": w.here ? "true" : null, "aria-label": srLine(name, w.why.length ? w.why : m) },
      h("span", { class: "rm-b" }, h("span", { class: "rm-n" }, name), w.why.length ? w.why.map((t) => h("span", { class: "rm-m is-warn" }, t)) : m ? h("span", { class: "rm-m" }, m) : null), w.here ? icon(I.check, 20) : null));
  }));
  $("rm-move").rmItem = x;
  openSheet($("rm-move"), opener);
}
$("rm-move").addEventListener("click", (e) => {
  const d = $("rm-move"), b = e.target.closest("[data-rmto]"), x = d.rmItem;
  if (!b || d.closing) return; // 닫히는 동안 또 누르면 두 번 옮겨 되돌릴 자리를 잃는다
  if (!b.hasAttribute("aria-current")) { // 시트가 다 닫힌 뒤에 옮긴다: 판이 움직이는 것이 보이고, 초점은 옮긴 과목으로
    d.returnTo = null;
    d.addEventListener("close", () => { rmMoveTo(x, b.dataset.rmto); rmBoxOf(x.key)?.focus({ preventScroll: true }); }, { once: true });
  }
  closeSheet(d);
});

// ---- 과목 바꾸기와 고르기(디자인 221~222판, 사용자 12/21 '졸업 요건 중에 과목 묶음 중에 몇 개의 과목을 선택하는 방식의 요건은 로드맵에서 수정이 안되는 것 같더라? 이거도 어떻게 잘 해줘봐').
// 여럿 가운데 몇을 고르는 요건에서 로드맵이 고른 과목을 그 묶음의 다른 과목으로 바꾸고, 교양 자리와 교과인증과정 트랙 자리는 목록의 과목으로 채운다. 바꿀 과목은 엔진이 준다(alts: { program, row, group, list },
// 엔진이 고르는 차례. 교양 목록의 과목에는 영역 area 도 있다, 274판). 전공 학점을 채우려고 넣은 과목에도 있다(update231). 다 들어야 하는 요건의 과목(영어는 같은 단계에 여럿이면 있다), 수강한 과목, 졸업 학점을 채울 일반선택 자리에는 없다.
// 새 과목은 엔진이 넣은 학기로 가고 바꾼 뒤에도 옮기거나 다시 바꿀 수 있다.
// 바꿨다는 표시는 판에 두지 않는다(222판, 사용자 12/22 '바뀐 과목이라는 표시가 굳이 붙어야 할까'). 이 기기에만 둔다
/** 이 과목이나 자리에 대신 넣을 수 있는 과목들. 없으면 null */
const rmAlts = (x) => (x.alts && x.alts.list && x.alts.list.length ? x.alts : null);
/** 이 과목이 대신한 원래 과목(열쇠). 자리에서 고른 과목이면 null, 로드맵이 고른 과목이면 undefined. 엔진이 쓰지 않은 기록(그 줄을 이미 채웠다)은 없는 것으로 본다 */
const rmFrom = (x) => (((gradNow.rm && gradNow.rm.plan.swapped) || []).some((q) => gradNow.same(q.code) === x.key) ? rmStore().swaps[x.key] : undefined);
/** 과목이 채우는 요건 '전공필수 · 6과목 중 4과목', 분야 줄이면 '전공선택필수 · 선형대수'. 과목 수로 고르지 않으면 요건 보기의 조건 그대로 '9학점 이상'. area: 목록이 모두 한 영역이면 그 영역(요건 이름 뒤에 적는다) */
function rmAltsMeta({ program, row, group }, area) {
  const d = rmDef(program, row);
  if (!d) return "";
  const name = R.rowName(d), gs = (d.extra && d.extra.groups) || [], g = group ? gs.find((q) => (q.name || q.field) === group) || {} : d;
  const lone = !gs.some((q) => q !== g && !q.also), told = ` ${name}`.endsWith(` ${group}`); // 분야가 하나면(나머지는 그 안에서 꼭 들을 것) 그 분야가 줄 전체다. 줄 이름에 이미 있는 분야 이름은 다시 적지 않는다('⑤ 시대사')
  const c = g.min_count == null && g.min_credits == null && (lone || told) ? d : g, n = ((c === g || lone) && (g.courses || []).length) || Infinity; // 목록 대신 번호 앞자리로 세는 분야(영어)는 몇 과목 가운데인지 모른다
  return [rmOwned(program, name), group && !told ? group : "", area !== name && area, n < Infinity && c.min_count && c.min_count < n ? `${n}과목 중 ${c.min_count}과목` : rqCond(n, c.min_count, c.min_credits)].filter(Boolean).join(" · ");
}
/** 바꿀 과목의 줄에 적을 학과 이름(227판, 목록의 차례대로. 적지 않으면 ""): 전공 줄의 목록에 그 과정의 학과 과목과 다른 학과 과목이 섞여 있을 때 다른 학과 과목에만 적는다.
 *  교직 줄(전공 학점이 아닌 줄, credit: "general")에는 적지 않는다: 사범대 학과들이 나눠 열어서 같은 과목의 학과가 학기마다 다르다.
 *  이름은 수강편람의 것이다. 학기마다 다르면 제 학과가 연 학기가 먼저, 그다음이 정규 학기다. 편람에 없는 과목은 모른다 */
function rmAltDepts({ program, row }, list) {
  const p = gradNow.picks.find((q) => q.program.id === program), own = (p && p.program.depts) || [], d = rmDef(program, row), of = new Map();
  if (own.length && d && d.type !== "ge" && d.credit !== "general") for (const term of Object.values(rmBasisTerms()).reverse()) for (const c of rmBook.get(term) || []) if (!own.includes(of.get(c.id))) of.set(c.id, c.dept);
  const depts = list.map((c) => of.get(R.plainCode(c.code)) || ""), mixed = depts.some((t) => own.includes(t));
  return depts.map((t) => (mixed && !own.includes(t) ? t : ""));
}
const RM_FIND = 13; // 지금 과목까지 이만큼이면 검색칸을 둔다(227판. 12줄까지는 폰에서 거의 한 화면이다)
const rmwQ = $("rmw-q");
/** 과목 바꾸기 시트(#rm-swap). 지금 과목이 맨 위에 체크이고(누르면 닫기만), 그 아래가 바꿀 과목이다. 바꾼 뒤에 열면 원래 과목에 '원래 과목'. 자리에서 열면 '과목 고르기'이고 체크가 없다.
 *  태그 '확인 필요'는 적지 않는다(227판): 같은 요건 줄의 과목은 모두 확인 필요인데 엔진은 지금 과목에만 주어서, 적으면 바꾸면 없어질 것처럼 읽힌다.
 *  자리에서 고른 과목에는 원래 과목이 없어서 지금 과목 바로 아래에 '빼고 나중에 고르기'가 있다(228판: 스낵바가 닫히면 그 과목만 되돌릴 길이 없었다). 과목이 아니라 찾는 동안에는 없고 줄 수에도 세지 않는다.
 *  줄이 많으면 맨 위에 검색칸이 있다. 이름과 줄에 적은 학과를 과목 검색과 같은 법으로 찾고, 차례도 그 결과의 차례다(검색어가 없으면 엔진의 차례).
 *  그런 목록의 영역이 둘 이상이면(교양 자리, 274판. 교양 학점은 5백 과목이 넘는다) 영역마다 접는 머리(.rm-ar)를 두고, 지금 과목은 그 위에 둔다. 모두 접힌 채 열리고 펼 때 그 줄을 그린다.
 *  찾으면 머리 없이 한 목록이고 줄마다 영역이 앞에 온다. 이름이 맞은 과목 다음이 영역이 맞은 과목이다 */
function openRmSwap(x, opener) {
  const a = rmAlts(x), { same } = gradNow, from = x.ring ? undefined : rmFrom(x);
  if (!a) return;
  const d = $("rm-swap"), list = x.ring ? a.list : [x, ...a.list], depts = rmAltDepts(a, list), find = list.length >= RM_FIND, areas = new Map(); // areas: 영역 → 그 줄들의 번호(온 차례)
  list.forEach((c, k) => { if (x.ring || k) areas.set(c.area || "", [...(areas.get(c.area || "") || []), k]); });
  const split = find && areas.size > 1 && !areas.has(""), only = areas.size === 1 && (x.ring || (x.area || "") === areas.keys().next().value) ? areas.keys().next().value : "";
  const lone = only && !list.every((c) => c.name.startsWith(only)) ? only : ""; // 요건의 여러 영역 가운데 하나만 남은 목록: 머리 없이 메타에 한 번. 과목 이름이 모두 그 말로 시작하면 적지 않는다(275판, '대학 글쓰기 2')
  const row = (k, told) => { // told: 영역을 적는다
    const c = list[k], i = x.ring ? k : k - 1, m = [told && c.area, depts[k], fmtCredit(c.credits), ...rmTagsAll(c).filter((t) => t !== RM_CHECK), from && i >= 0 && same(c.code) === from ? "원래 과목" : ""].filter(Boolean); // i: 엔진 목록의 번호, 지금 과목은 -1
    return h("li", {}, h("button", { type: "button", class: "rm-to", "data-rmc": String(i), "aria-current": i < 0 ? "true" : null, "aria-label": [c.name, ...m].join(", ") },
      h("span", { class: "rm-b" }, h("span", { class: "rm-n" }, c.name), m.length ? h("span", { class: "rm-m" }, m.join(" · ")) : null), i < 0 ? icon(I.check, 20) : null));
  };
  const rows = [], rowOf = (k) => rows[k] || (rows[k] = row(k, split)); // 머리 밑이 아닌 줄
  const later = from === null ? h("li", {}, h("button", { type: "button", class: "rm-to", "data-rmlater": "1" }, h("span", { class: "rm-b" }, h("span", { class: "rm-n" }, "빼고 나중에 고르기")))) : null;
  const parts = split ? [...areas].map(([name, ks], n) => {
    const sec = h("section", { class: "rm-ar" }, h("h3", {}, h("button", { type: "button", class: "rm-ah", "aria-expanded": "false", "aria-controls": `rmw-a${n}` }, h("span", {}, name), icon(I.down, 20))));
    sec.rmList = () => h("ul", { class: "rm-tos", id: `rmw-a${n}`, "aria-label": name }, ks.map((k) => row(k)));
    return sec;
  }) : [];
  let index = null;
  $("rmw-title").textContent = x.ring ? "과목 고르기" : "과목 바꾸기";
  $("rmw-meta").textContent = x.ring ? [x.name, lone !== x.name && lone, x.label].filter(Boolean).join(" · ") : rmAltsMeta(a, lone);
  $("rmw-box").hidden = !find;
  d.classList.toggle("is-rest", split); // 모두 접혀 있는 동안은 시트가 내용만큼이다. 영역을 펴거나 글을 치면 뗀다
  d.rmItem = x;
  d.rmAll = () => { // 찾지 않을 때: 편 영역은 찾기 전 그대로다
    const top = (split ? (x.ring ? [] : [0]) : list.map((_, k) => k)).map(rowOf);
    if (later) top.splice(1, 0, later);
    return [...(top.length ? [h("ul", { class: "rm-tos" }, top)] : []), ...parts];
  };
  d.rmFind = (raw) => {
    index = index || indexSearch(list.map((c, k) => ({ id: c.code, name: c.name, dept: split ? c.area || "" : depts[k], credit: c.credits, cls: "", program: "", sections: [], k })));
    const { hits } = searchCourses(index, raw), words = raw.trim().split(/\s+/), named = hits.filter((q) => !split || q.kind !== "dept").map((q) => q.c.k);
    if (!split) return named.map(rowOf);
    const has = new Set(named), also = new Set(hits.map((q) => q.c.k)); // 과목 검색은 '학'으로 끝나는 말을 학과에서 찾지 않는다('수학', '화학' 영역은 여기서 맞춘다)
    return [...named, ...list.map((_, k) => k).filter((k) => !has.has(k) && (also.has(k) || words.every((w) => ` ${list[k].area}`.includes(` ${w}`))))].map(rowOf);
  };
  rmwQ.value = "";
  renderRmSwap();
  openSheet(d, opener);
  if (find && finePointer.matches) rmwQ.focus({ preventScroll: true }); // 과목 추가처럼 마우스 기기만. 터치 기기는 화상 키보드를 바로 올리지 않는다
}
/** 검색어에 맞는 줄을 보이고, 치기를 멈추면 수를 읽는다. 없으면 '고를 수 있는 과목 중에 없어요'(라이팅 12/24: 로드맵에 이미 있는 과목은 이 목록에 없다) */
function renderRmSwap() {
  const d = $("rm-swap"), raw = rmwQ.value, rows = raw.trim() ? d.rmFind(raw) : null;
  if (raw) d.classList.remove("is-rest");
  $("rmw-clear").hidden = !raw;
  $("rmw-list").replaceChildren(...(!rows ? d.rmAll() : rows.length ? [h("ul", { class: "rm-tos" }, rows)] : []));
  $("rmw-empty").hidden = !rows || rows.length > 0;
  clearTimeout(countTimer);
  if (rows) countTimer = setTimeout(() => announce(rows.length ? `결과 ${rows.length}개` : "고를 수 있는 과목 중에 없음"), 500);
}
/** 영역 머리를 눌렀다. 편 머리는 시트 머리 바로 아래에 붙는다: 펴서 목록이 시트 아래로 넘치면 그 머리를 거기로 올리고, 붙어 있던 머리를 접으면 거기 남긴다 */
function rmAreaToggle(b) {
  const d = $("rm-swap"), sec = b.closest(".rm-ar"), open = b.getAttribute("aria-expanded") !== "true";
  if (document.activeElement === rmwQ) rmwQ.blur(); // 화상 키보드가 떠 있었다: 편 목록이 보이게 내린다
  d.classList.remove("is-rest");
  b.setAttribute("aria-expanded", String(open));
  if (open) sec.append(sec.rmList()); else sec.querySelector(".rm-tos").remove();
  const box = d.getBoundingClientRect(), r = sec.getBoundingClientRect(), up = r.top + sec.clientTop - box.top - d.querySelector(".sheet-head").getBoundingClientRect().height - 1; // 1: 시트 머리 아래의 선
  if (open ? r.bottom > box.bottom - parseFloat(getComputedStyle(d).paddingBottom) : up < 0) d.scrollTop += Math.ceil(up);
}
// 글쇠와 키보드는 과목 추가의 검색창과 같다: Enter 는 첫 줄로(폰은 키보드만 내린다), 방향키와 Esc 는 listKeys, 키보드가 떠 있어도 줄과 지우기는 한 번에 눌린다
rmwQ.addEventListener("input", renderRmSwap);
rmwQ.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  const first = finePointer.matches && $("rmw-list").querySelector(".rm-to, .rm-ah");
  if (first) first.focus(); else rmwQ.blur();
});
$("rmw-clear").addEventListener("click", () => { rmwQ.value = ""; renderRmSwap(); rmwQ.focus(); });
for (const el of [$("rmw-list"), $("rmw-clear"), $("rm-swap").querySelector("[data-close]")]) {
  el.addEventListener("mousedown", (e) => { // 마우스로 누른 영역 머리는 초점을 받는다: 이어서 ↓ 가 그 영역의 첫 줄이다
    if (document.activeElement === rmwQ && e.target.closest(finePointer.matches ? "button:not(.rm-ah)" : "button")) e.preventDefault();
  });
}
listKeys(rmwQ, $("rmw-list"), ".rm-to, .rm-ah");
$("rm-swap").addEventListener("close", () => {
  if ($("rm-swap").open) return;
  $("rm-swap").classList.remove("is-kb");
  clearTimeout(countTimer);
  rmwQ.value = "";
});
$("rm-swap").addEventListener("click", (e) => {
  const d = $("rm-swap"), b = e.target.closest("[data-rmc], [data-rmlater], .rm-ah"), x = d.rmItem;
  if (!b || d.closing) return;
  if (b.matches(".rm-ah")) { rmAreaToggle(b); return; }
  if (!b.hasAttribute("aria-current")) { // 옮기기 시트처럼 다 닫힌 뒤에 바꾼다
    d.returnTo = null;
    d.addEventListener("close", () => (b.dataset.rmlater ? rmSwapOut(x) : rmSwapTo(x, x.alts.list[Number(b.dataset.rmc)])), { once: true });
  }
  closeSheet(d);
});
/** 과목 x 를 과목 c 로 바꾸거나 자리 x 를 과목 c 로 채운다. 이어서 바꿔도 원래 과목은 처음 것이고, 원래 과목으로 돌아가면 기록이 없어진다. 엔진이 넣지 못하면 그대로 두고 까닭을 알린다(notSwapped) */
function rmSwapTo(x, c) {
  const { same } = gradNow, s = rmStore(), id = rmIdOf(x), to = same(c.code), moves = { ...s.moves }, swaps = { ...s.swaps }, from = x.ring ? null : rmFrom(x), was = from === undefined ? x.key : from; // was: 이 칸의 원래 과목
  if (!rmBoxOf(id)) return; // 시트를 연 사이에 다시 짰다
  delete moves[x.key];
  delete swaps[x.key];
  const other = was && Object.keys(swaps).find((k) => swaps[k] === to); // c 가 다른 과목이 대신한 원래 과목이면, 이제 그 과목이 was 를 대신한 것이다
  if (was) for (const k of Object.keys(swaps)) if (swaps[k] === was) delete swaps[k]; // 엔진이 넣지 못해 남아 있던 기록
  if (!was) rmForget(x, swaps);
  if (other) swaps[other] = was; else if (to !== was) swaps[to] = was;
  const kept = [gradNow.rm, rmFirst], plan = rmTry({ moves, swaps });
  if (!rmHas(plan, to)) {
    const why = plan && (plan.notSwapped || []).find((q) => same(q.code) === to);
    rmStay(kept, `${c.name}${josaEul(c.name)} 넣을 수 없어요${why && why.reasonText ? `. ${why.reasonText}` : ""}`, id);
    return;
  }
  const text = x.ring ? `${c.name}${josaEul(c.name)} 골랐어요` : `${c.name}${R.josaRo(c.name)} 바꿨어요`;
  rmSay(text, () => rmApply({ moves, swaps }, to, id));
  focusTo(rmBoxOf(to));
  showSnackbar(text, "되돌리기", () => rmUndo({ moves: s.moves, swaps: s.swaps }, id, to));
}
/** 자리에서 고른 과목 x 를 빼고 고를 과목 칸으로 되돌린다('빼고 나중에 고르기', 228판). 옮긴 과목이면 옮긴 것도 없앤다. 초점은 돌아온 자리로, 그 줄을 다른 과목이 채워 자리가 없으면 그 학기의 이름으로.
 *  다른 고른 과목이 도로 끌어오는 과목이면(고급수학 2 를 골랐을 때의 고급수학연습 1) 그대로 두고 무엇과 같이 들어가는지 알린다(rmWith) */
function rmSwapOut(x) {
  const s = rmStore(), moves = { ...s.moves }, swaps = { ...s.swaps }, name = `${x.name}${josaEul(x.name)}`, text = `${name} 뺐어요`;
  if (!rmBoxOf(x.key)) return; // 시트를 연 사이에 다시 짰다
  delete moves[x.key];
  delete swaps[x.key];
  rmForget(x, swaps);
  const kept = [gradNow.rm, rmFirst], plan = rmTry({ moves, swaps });
  if (!plan || rmHas(plan, x.key)) { rmStay(kept, `${name} 뺄 수 없어요${plan ? `. ${rmWith(plan, x.key, moves, swaps)} 같이 들어가요` : ""}`, x.key); return; }
  const id = rmSlotBack(x, kept[0].plan, plan);
  rmSay(text, () => rmApply({ moves, swaps }, id, x.key));
  focusTo(rmBoxOf(id) || rmm.root.querySelector(`[data-rmterm="${x.term}"]`) || rmm.root.querySelector("[data-rmterm]"));
  showSnackbar(text, "되돌리기", () => rmUndo({ moves: s.moves, swaps: s.swaps }, x.key, id));
}
/** 옮기고 바꾼 것을 to 로 해서 짜 본다. 저장한 것은 그대로다(그대로 저장하면 rmApply 가 이 판을 쓴다). 짜지 못하면 null */
function rmTry(to) {
  const s = rmStore();
  store.set(ROADMAP, { ...s, ...to });
  try { return rmPlan(); } catch { return null; } finally { store.set(ROADMAP, s); }
}
const rmHas = (plan, key) => !!plan && plan.terms.some((t) => t.courses.some((q) => gradNow.same(q.code) === key));
/** 빼도 판(plan)에 도로 들어온 과목 key 가 무엇과 같이 들어가는지('고급수학 2를 고르면'). 남은 고른 과목을 하나씩 더 빼고 짜 봐서 key 가 빠지면 그 과목이다. 하나로 안 정해지면 이름 없이 */
function rmWith(plan, key, moves, swaps) {
  const names = new Map(plan.terms.flatMap((t) => t.courses.map((q) => [gradNow.same(q.code), q.name])));
  for (const k of Object.keys(swaps)) {
    const name = names.get(k), { [k]: out, ...rest } = swaps, less = name && rmTry({ moves, swaps: rest });
    if (less && !rmHas(less, key)) return `${name}${josaEul(name)} 고르면`;
  }
  return "다른 과목과";
}
/** 짜 보니 안 된다: 앞의 로드맵(kept: 짜 보기 전의 [gradNow.rm, rmFirst])을 그대로 두고 알린다 */
function rmStay(kept, no, id) {
  [gradNow.rm, rmFirst] = kept;
  rmKept = gradNow.rm;
  announce(no, "status", RM_LATE);
  showSnackbar(no);
  focusTo(rmBoxOf(id));
}
/** 자리에서 골랐지만 엔진이 쓰지 않아 판에 없는 과목의 기록을 지운다(x 와 같은 요건 줄의 것만). 남겨 두면 그 줄을 다시 고르거나 비울 때 고른 과목이나 자리 대신 도로 들어온다 */
function rmForget(x, swaps) {
  const { same, rm } = gradNow;
  for (const q of rm.plan.notSwapped || []) if (!q.from && x.alts.list.some((c) => same(c.code) === same(q.code))) delete swaps[same(q.code)];
}
/** 과목 x 를 뺀 로드맵(now)에서 돌아온 자리의 이름(rmIdOf): 같은 요건 줄의 자리 가운데 앞(was)보다 과목 수가 가장 많이 는 것, 같으면 x 가 있던 학기에 가까운 것 */
function rmSlotBack(x, was, now) {
  const slots = (plan) => plan.terms.flatMap((t) => t.slots.filter((q) => q.alts && q.alts.program === x.alts.program && q.alts.row === x.alts.row)
    .map((q) => ({ id: rmIdOf({ ring: RM_RING[q.kind] || "etc", name: rmSlotName(q), term: t.term }), n: q.count, far: Math.abs(R.termOrder(t.term) - R.termOrder(x.term)) })));
  const old = new Map(slots(was).map((q) => [q.id, q.n])), more = (q) => q.n - (old.get(q.id) || 0);
  const [best] = slots(now).sort((a, b) => more(b) - more(a) || a.far - b.far);
  return best ? best.id : null;
}

const rmTags = (x) => (x.tags || []).filter((t) => !/^(필수 )?선이수 /.test(t)); // 선이수는 따로 적는다
/** 학기 시트(#rm-sem): 학기 이름이나 계절학기 이름을 누르면 그 학기의 과목 줄(학점, 채우는 요건, 태그. 180판 장의 줄 그대로) */
function openRmSem(term, opener) {
  const q = rmm.d.cols.flatMap((c) => [c, c.season]).find((c) => c && c.term === term), { plan } = gradNow.rm, t = plan.terms.find((x) => x.term === term);
  const rows = [...q.items.filter((x) => x.taken).map(rmRow), ...(t ? [...rmPlanRows(plan, t), ...rmSlotRows(t.slots)] : [])], name = q.when || q.name;
  $("rms-title").textContent = name;
  $("rms-meta").textContent = q.gap || [name === R.termName(term) ? "" : R.termName(term), fmtCredit(q.credits)].filter(Boolean).join(" · "); // 빈 지난 학기는 휴학 때문에 해가 다를 수 있어 적지 않는다
  $("rms-body").replaceChildren(rows.length ? h("ul", { class: "rm-list" }, rows) : h("p", { class: "empty" }, q.gap ? "수강한 과목을 아직 넣지 않았어요" : "넣은 과목이 없어요"),
    ...(q.gap ? [h("button", { type: "button", class: "btn-secondary rm-fill", "data-rmfill": term }, "수강한 과목 넣기")] : []));
  openSheet($("rm-sem"), opener);
}

/** '수강한 과목 넣기'(195판): 수강한 과목 보기의 그 학기 장으로. 대표 시간표가 없으면 거기에 '시간표 만들기'가 있다.
 *  대표 시간표는 있는데 과목이 하나도 없으면 그 보기에 그 학기 장이 없으니, 바로 그 시간표의 과목 추가를 연다 */
function rmFill(term) {
  if (screen === "rmap") { backThen(() => rmFill(term)); return; } // 크게 보는 중이면 닫고 나서
  if (gradNow.prim.get(term) && !gradNow.taken.terms.some((t) => t.term === term)) { gradToTt(term, true); return; }
  gradTermAt = term;
  setGrad({ view: "taken" });
  renderGrad().then(() => { // 그 장의 제목으로(초점과 화면)
    const t = $("grad-body").querySelector(`[data-gk="term:${term}"]`);
    if (t) { t.focus({ preventScroll: true }); t.scrollIntoView({ block: "center" }); }
  });
}
$("rm-sem").addEventListener("click", (e) => {
  const d = $("rm-sem"), b = e.target.closest("[data-rmfill]");
  if (!b) return;
  d.returnTo = null; // 다음 화면이 초점을 정한다. 시트가 떠 있는 동안에는 바깥에 초점이 가지 않아서 다 닫힌 뒤에 간다
  d.addEventListener("close", () => rmFill(b.dataset.rmfill), { once: true });
  closeSheet(d);
});

// ---- 로드맵 이미지(디자인 194판, 컴포넌트 RoadmapImage). 12/3 사용자 '로드맵을 이미지로 확인, 공유 (지금 있는 시간표 이미지 공유처럼)할 수 있는 기능을 만들어줘',
// 12/15 '시간표처럼 정해진 로드맵 이미지 사이즈는 최대한 범용성 있게 고정해두고', '비율은 최대한 정수비로 맞췄으면 함'.
// 학기와 과목 수가 달라도 늘 가로 4:3 한 장이다. 1920×1440 으로 짜서(.rm-export) 1.5배(2880×2160)로 그린다. 배치는 화면의 판과 같고(rmMapOf), 선이수는 평소 긋는 선만.
// 로드맵 보기 머리 줄의 공유(paintRmShare)가 시트(#rm-image)를 열고, 저장과 공유는 시간표 이미지와 같은 길(imageAct)이다.
// 학번, 성적, TEPS, 태그, 출처는 그리지 않고 PNG 안에 자료 조각도 넣지 않는다(법무 12/3)
const RX = { w: 1920, h: 1440, px: 1.5, pad: 36, head: 114 }; // 그림 px. pad: 카드 안 좌우, head: 카드 안 학년과 학기 줄의 높이
const RX_MUST = [4, 15, 17], RX_REC = [2.5, 12, 13]; // 선 [굵기, 화살촉 길이, 화살촉 폭]. 권장은 점선 9·7
/** 판(.rm-export). 과목 칸의 자리와 글자 크기는 rxFit 이 놓는다 */
function rxRoot(plan) {
  const { v, picks, rm } = gradNow, d = rmMapOf(plan), { cols, items, lay } = d, { to, cap } = rm.opts;
  const rings = items.some((x) => x.ring), cls = CLS_GROUPS.filter(([, k]) => items.some((x) => rmIsCls(x, k))), has = (must) => lay.links.some((l) => l.show && l.must === must);
  const names = (title, xs) => (xs.length ? h("p", { class: "rx-left" }, h("b", {}, `${title} ${xs.length}`), xs.join(", ")) : null);
  const once = new Map(plan.left.map((x) => [gradNow.same(R.plainCode(x.code)), x.name])); // 여러 학기 수강하는 과목은 이름을 한 번만 적고 한 과목으로 센다(디자인 247판)
  const out = [...[...once.values()].map(d.nameOf), ...rmRest(plan).map(([, name, n]) => `${name} ${fmtCredit(n)}`)], unsure = rmNoTerm().map(d.nameOf);
  const years = [];
  cols.forEach((c, i) => { // 학년 머리: 이어진 학기끼리
    const [a, b] = c.name.split(" "), y = years[years.length - 1], at = c.gap || a === `${c.term.slice(0, 4)}년` ? [] : [`${c.term.slice(0, 4)}년`]; // 빈 지난 학기의 해는 적지 않는다(휴학)
    if (y && y.name === a) { y.to = i; at.forEach((q) => y.sub.add(q)); } else years.push({ name: a, sub: new Set(at), from: i, to: i });
    c.half = b || c.name;
  });
  const box = (x) => h("div", { class: `rx-box${x.ring ? " is-slot" : x.taken ? " is-taken" : x.warn ? " is-warn" : ""}`, style: x.ring ? { "--ring": `var(--cls-${x.ring})` } : x.taken ? {} : { background: clsFill(x.cls), ...clsInk(x.cls) } },
    x.taken ? h("span", { class: "d", style: { background: clsColor(x.cls) } }) : null, h("span", { class: "t" }, x.short, x.ring ? ` ${x.count}` : ""), x.warn ? h("span", { class: "rx-tag" }, rmBarShort(x.warn[0])) : null);
  return h("div", { class: "rm-export", "aria-hidden": "true", inert: true },
    h("div", { class: "rx-top" }, h("div", {}, h("p", { class: "rx-title" }, "내 로드맵"), h("p", { class: "rx-meta" }, [v.name, ...picks.slice(1).map((p) => p.title), `졸업 목표 ${rmTermName(to)}`, `학기당 최대 ${cap}학점`].join(" · "))),
      h("div", { class: "rx-key" }, h("div", {}, cls.map(([name, k]) => h("span", {}, h("span", { class: "sw", style: { background: `var(--cls-${k}-bg)`, "border-color": `var(--cls-${k})` } }), name)),
        items.some((x) => x.taken) ? h("span", {}, h("span", { class: "sw is-taken" }), "수강한 과목") : null, rings ? h("span", {}, h("span", { class: "sw is-slot" }), "고를 과목") : null),
      has(true) || has(false) ? h("div", {}, [true, false].filter(has).map((must) => h("span", {}, h("span", { class: `ar${must ? " is-must" : ""}` }), must ? "필수 선이수" : "권장 선이수"))) : null)),
    plan.ok === false ? h("div", { class: "rx-short" }, h("b", {}, rmShortTitle(plan)), rm.early ? h("span", {}, rmEarlyText(rm.early)) : null) : null,
    h("div", { class: "rx-card" }, h("div", { class: "rx-stage" }, years.map((y) => h("div", { class: "rx-year" }, h("b", {}, y.name), h("i", {}, [...y.sub].join(", ")), h("span", { class: "ln" }))),
      cols.map((c) => h("div", { class: "rx-sem" }, h("b", {}, c.half), c.gap ? null : h("i", {}, fmtCredit(c.credits)))), cols.map((c) => [c.items.length ? null : c.gap ? h("div", { class: "rx-gap" }, c.gap) : h("p", { class: "rx-none" }, "넣은 과목이 없어요"),
        c.season ? h("p", { class: "rx-sea" }, h("b", {}, c.season.name), h("i", {}, ` · ${fmtCredit(c.season.credits)}`)) : null]), items.map(box))),
    names("넣지 못한 과목", out), names("수강한 학기를 모르는 과목", unsure),
    h("div", { class: "rx-foot" }, h("p", {}, "학교 공식 로드맵이 아니라 TT Wizard로 만든 예상 로드맵이에요"), h("img", { class: "rx-mark", alt: "", src: exportWordmark() })));
}
/** 카드 안을 다 쓰게 칸 폭과 줄 높이를 정하고 놓는다. → 선의 길(카드 안 자리) */
function rxFit(root, plan) {
  const { cols, items, lay } = rmMapOf(plan), C = cols.length, card = root.querySelector(".rx-card"), stage = card.firstChild, rest = lay.links.filter((l) => l.show);
  const inW = card.clientWidth - RX.pad * 2, inH = card.clientHeight - 60, rows = lay.rows + lay.sea, sub = rmWarnRow(items, lay, lay.rows) ? 50 : 36, tier = 20;
  let gap = Math.max(22, Math.min(56, Math.round((inW / C) * 0.2)));
  const tip = Math.min(1, gap / 40), o = { tier, sub: lay.sea ? sub : 0, h: 96, lane: 22, low: 13 };
  const size = () => { o.gap = gap; o.w = Math.min(280, Math.floor((inW - gap * (C - 1)) / C)); o.in = gap * 0.22; o.out = RX_MUST[1] * tip + 5; };
  size();
  const busy = rmGeo(lay, C, rest, o).busy; // 세로줄의 수라 칸 높이와 상관없다
  if (busy > 2) { gap += (busy - 2) * 8; size(); }
  const slim = o.w < 130, head = RX.head + (slim && rmWarnRow(items, lay, 0) ? 14 : 0); // 좁으면 학기 이름이 두 줄이다
  const room = inH - head - (lay.sea ? tier + sub : 0), lane = Math.round(Math.max(12, Math.min(22, (room / rows) * 0.2)));
  o.h = Math.floor(Math.min(96, (room + lane * (lay.sea ? 2 : 1)) / rows - lane));
  o.lane = lane;
  o.low = Math.min(13, o.h * 0.16);
  const G = rmGeo(lay, C, rest, o), left = Math.round(RX.pad + (inW - G.width) / 2), put = (el, x, y, w, high) => Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, ...(high ? { height: `${high}px` } : {}) });
  put(stage, left, 30, G.width, inH);
  root.classList.toggle("is-slim", slim);
  if (slim) for (const t of stage.querySelectorAll(".rx-tag")) t.textContent = "경고"; // 좁은 칸에는 까닭이 들지 않는다(197판)
  const all = (s) => [...stage.querySelectorAll(s)], years = all(".rx-year"), sems = all(".rx-sem"), seas = all(".rx-sea"), none = all(".rx-none, .rx-gap");
  let y = 0, s = 0, n = 0;
  cols.forEach((c, i) => {
    if (!i || c.name.split(" ")[0] !== cols[i - 1].name.split(" ")[0]) { let j = i; while (j + 1 < C && cols[j + 1].name.split(" ")[0] === c.name.split(" ")[0]) j++; put(years[y++], G.x(i), 0, G.x(j) + o.w - G.x(i)); }
    put(sems[i], G.x(i), slim ? 54 : 60, o.w);
    if (c.gap) { none[n].style.lineHeight = `${o.h}px`; put(none[n++], G.x(i), head, o.w, G.y(lay.rows - 1) + o.h); } else if (!c.items.length) put(none[n++], G.x(i), head + 12, o.w);
    if (c.season) put(seas[s++], G.x(i), head + G.y(lay.rows) - sub, o.w);
  });
  // 학년 이름은 모두 한 크기(30)로 쓰되, 학기가 하나뿐인 학년의 '6학년 2027년'이 칸보다 넓으면 들 때까지 다 같이 줄인다(QA 12/15, 건축학전공)
  for (let q = 29; q >= 16 && years.some((t) => t.scrollWidth > t.clientWidth); q--) for (const t of years) t.style.fontSize = `${q}px`;
  // 글자: 칸 열에 아홉이 드는 가장 큰 크기(16~30, 폭의 0.135배까지)를 다 같이 쓰고, 안 드는 칸만 그 아래 14까지 줄인다. 줄 수는 칸 높이가 되는 만큼(셋까지).
  // 낱말은 뜻이 나뉘는 자리 한 곳, 그런 자리 모두, 가운데의 차례로 나눠 14까지 줄여 본다(rmWrap 의 by). 그래도 안 들면 12까지 줄여 보고(좁은 칸에서 괄호가 잘리면 '약학미생물학(핵심)'과 '(심화)'가 도로 똑같아 보인다), 끝까지 안 들면 14로 두고 말줄임
  const boxes = all(".rx-box"), pad = Math.max(5, Math.round(o.w * 0.05)), cs = boxes.length ? getComputedStyle(boxes[0].querySelector(".t")) : null, rulers = {}, fit = (x, size, by) => {
    const lh = Math.round(size * 1.26), n = Math.min(3, Math.floor((o.h - 8) / lh)), width = o.w - pad * 2 - 2 - (x.taken ? 26 : x.ring ? 4 : x.warn ? 6 : 0), widthOf = (rulers[size] ??= canvasRuler(`${cs.fontWeight} ${size}px ${cs.fontFamily}`)), text = rmWrap(x.short, width, widthOf, by);
    if (text === null) return null;
    let lines = 1, at = 0; // 앞에서부터 채운 줄 수(글을 고르게 나눠도 같다)
    for (const w of `${text}${x.ring ? ` ${x.count.replace(" ", NBSP)}` : ""}`.split(" ").flatMap((q) => q.split(ZWSP).map((v, i) => (i ? v : ` ${v}`)))) { const q = widthOf(at ? w : w.trim()); if (at && at + q > width) { lines++; at = widthOf(w.trim()); } else at += q; }
    return { size, lh, n, text, ok: lines <= n };
  };
  const top = Math.max(16, Math.min(30, Math.round(o.w * 0.135))), base = range(16, top).reverse().find((s) => items.filter((x) => fit(x, s, 0)?.ok).length >= items.length * 0.9) || 16;
  const set = (t, x, q) => {
    Object.assign(t.style, { "font-size": `${q.size}px`, "line-height": `${q.lh}px`, "max-height": `${q.lh * q.n}px` });
    t.style.setProperty("-webkit-line-clamp", String(q.n));
    t.replaceChildren(q.text, ...(x.ring ? [" ", h("i", {}, x.count.replace(" ", NBSP))] : []));
  };
  const tries = function* (x) { for (const [most, least] of [[base, 14], [13, 12]]) for (const by of [0, 1, 2]) for (let s = most; s >= least; s--) { const q = fit(x, s, by); if (q && q.ok) yield q; } };
  let todo = boxes.map((el, i) => {
    const x = items[i], p = G.box(x.id);
    put(el, p.x, head + p.y, p.w, p.h);
    el.style.padding = `0 ${pad}px`;
    return { x, t: el.querySelector(".t"), next: tries(x) };
  });
  while (todo.length) { // 다 넣고 한꺼번에 잰다. 칸마다 재면 그때마다 화면을 다시 놓아서, 여든 칸이면 그것만 1초다
    for (const b of todo) { b.q = b.next.next().value; set(b.t, b.x, b.q || fit(b.x, 14, 2)); }
    todo = todo.filter(({ t, q }) => q && (t.scrollHeight > q.lh * q.n + 2 || t.scrollWidth > t.clientWidth + 1)); // 어림과 실제 줄바꿈이 다르면 다음 것으로
  }
  return { paths: G.paths, tip, head };
}
/** 선이수 선을 캔버스에. 필수 밑에는 카드 색 테두리(엇갈리는 곳이 끊겨 보인다) */
function rxDraw(g, paths, tip, ink) {
  const line = (p, [w, long, wide], color, dash = []) => {
    g.strokeStyle = g.fillStyle = color;
    g.lineWidth = w;
    g.setLineDash(dash);
    g.stroke(new Path2D(rmPath(p.pts, 12, long * tip - 2)));
    g.setLineDash([]);
    g.fill(new Path2D(rmTip(p.pts, long * tip, wide * tip)));
  };
  const must = paths.filter((p) => p.must);
  for (const p of paths.filter((q) => !q.must)) line(p, RX_REC, ink.rec, [9, 7]);
  g.strokeStyle = ink.card;
  g.lineWidth = RX_MUST[0] + 7;
  for (const p of must) g.stroke(new Path2D(rmPath(p.pts, 12, RX_MUST[1] * tip - 2)));
  for (const p of must) line(p, RX_MUST, ink.must);
}
/** 그림을 만든다 → 캔버스(2880×2160) */
async function rmPicMake(plan) {
  const root = rxRoot(plan), mark = root.querySelector(".rx-mark");
  document.body.append(root);
  try {
    root.getBoundingClientRect(); // 한 번 놓아 쓰는 글자의 글꼴 조각을 받기 시작한다
    await Promise.all([document.fonts ? document.fonts.ready : null, mark.decode ? mark.decode().catch(() => null) : null]);
    const { paths, tip, head } = rxFit(root, plan), cs = getComputedStyle(root), color = (n) => cs.getPropertyValue(n).trim(), ink = { must: color("--heading"), rec: color("--line-strong"), card: color("--card") };
    const over = (g) => {
      const at = root.querySelector(".rx-stage").getBoundingClientRect();
      g.save();
      g.translate(at.left, at.top + head);
      rxDraw(g, paths, tip, ink);
      g.restore();
      paintKids(g, { childNodes: root.querySelectorAll(".rx-box.is-warn") }); // 경고가 붙은 칸은 화면처럼 선보다 위에: 태그만 올리면 나가는 선의 카드 색 테두리가 테를 끊는다
      for (const el of root.querySelectorAll(".rx-key .ar")) { // 풀이의 선 견본
        const r = el.getBoundingClientRect(), must = el.classList.contains("is-must");
        g.save();
        g.translate(r.left, r.top + r.height / 2);
        rxDraw(g, [{ must, pts: [[0, 0], [r.width, 0]] }], 1, { must: color("--on-bg-heading"), rec: color("--on-bg-text3"), card: "transparent" });
        g.restore();
      }
    };
    return paintExport(root, null, over, RX.px, RX.w);
  } finally {
    root.remove();
  }
}
let rmPic = null; // 열린 시트의 { plan, item: 저장하고 공유할 그림(picOf), bytes: PNG }
function openRmImage(opener) {
  const plan = gradNow && gradNow.rm && gradNow.rm.plan;
  if (!plan) return;
  const { cols } = rmMapOf(plan), a = cols[0], b = cols[cols.length - 1], title = `로드맵 ${a.name}~${b.name}`, me = { plan, bytes: null };
  me.item = { png: async () => me.bytes, name: pngName(title), title, again: () => me.item }; // 저장하지 못해 시트를 닫은 뒤의 '다시 시도'도 이 바이트로
  rmPic = me;
  $("rv-meta").textContent = `로드맵 · ${a.name}~${b.name}`;
  $("rv-pic").setAttribute("aria-label", `로드맵, ${a.name}부터 ${b.name}까지`); // '이미지'는 스크린리더가 붙인다(라이팅 12/15)
  $("rv-file").textContent = me.item.name;
  $("rv-save").hidden = !canSaveImage(); // 사진에 저장하지 못하는 앱에는 없다
  rmPicApps();
  openSheet($("rm-image"), opener);
  refreshShareTargets();
  rmPicShow();
}
/** 저장과 앱 단추: 그림을 만드는 동안과 못 만들었을 때는 aria-disabled(0.5초가 지나야 흐려진다. style.css) */
function rmPicApps() {
  fillShareApps($("rv-apps"), shareAppRows(false));
  for (const b of [$("rv-save"), ...$("rv-apps").querySelectorAll("button")]) if (rmPic && rmPic.bytes) b.removeAttribute("aria-disabled"); else b.setAttribute("aria-disabled", "true");
}
/** 시트를 먼저 그린 뒤 그림을 만들어 보인다. 못 만들면 그 자리에 '이미지를 만들지 못했어요'와 다시 시도 */
async function rmPicShow() {
  const me = rmPic;
  $("rv-pic").replaceChildren();
  $("rv-fail").hidden = true;
  await nextPaint();
  try {
    if (rmPic !== me) return;
    const pic = await rmPicMake(me.plan);
    const blob = await new Promise((res, rej) => pic.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));
    if (rmPic !== me) return; // 만드는 동안 닫았다
    me.bytes = new Uint8Array(await blob.arrayBuffer());
    me.url = URL.createObjectURL(blob);
    pic.width = pic.height = 0; // 큰 캔버스의 메모리를 바로 놓는다
    $("rv-pic").replaceChildren(h("img", { src: me.url, alt: "" }));
    rmPicApps();
  } catch {
    if (rmPic !== me) return;
    $("rv-fail").hidden = false;
    announce("이미지를 만들지 못했어요", "alert");
  }
}
/** 앱 단추(안드로이드 앱): 그 앱에 이미지를 바로 보내고 시트를 닫는다. 그 앱이 없어졌으면(MISSING) 단추를 빼고, 바로 못 보내면 기기 공유 창으로(shareToApp 과 같다) */
async function rmPicTo(id) {
  const { item } = rmPic, sheet = $("rm-image");
  try {
    await window.TTW_APP.shareTo({ target: id, bytes: await item.png(), name: item.name });
    closeSheet(sheet);
    return;
  } catch (e) { if (e && e.code === "MISSING") dropShareTarget(id); }
  await imageAct("share-image", item, sheet);
}
$("rm-image").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b || !rmPic || b.getAttribute("aria-disabled") === "true") return;
  if (b.id === "rv-retry") { $("rv-title").focus({ preventScroll: true }); rmPicShow(); }
  else if (b.dataset.target) rmPicTo(b.dataset.target);
  else if (b.dataset.share) imageAct(b.dataset.share === "save" ? "save-image" : "share-image", rmPic.item, $("rm-image"));
});
$("rm-image").addEventListener("close", () => {
  if ($("rm-image").open) return;
  $("rv-pic").replaceChildren();
  if (rmPic && rmPic.url) URL.revokeObjectURL(rmPic.url);
  rmPic = null;
});

/** 숫자 뒤 조사 이/가: 마지막 자리를 읽는 소리로(2·4·5·9 는 받침 없음) */
const josaGa = (s) => ("2459".includes(String(s).slice(-1)) ? "가" : "이");
/** 과목 이름 뒤 조사 을/를: 끝 글자의 받침으로, 끝이 숫자(로마 숫자도)나 로마자면 읽는 소리로('생화학 1을', '생화학 2를'). 끝의 괄호와 따옴표는 건너뛴다. 으로/로 는 R.josaRo */
function josaEul(name) {
  const s = String(name).replace(/[\s)\]>」』"'’”.]+$/, ""), k = s.charCodeAt(s.length - 1) - 0xac00;
  return (k >= 0 && k < 11172 ? k % 28 : /[013678ⅠⅢLMNR]$|(^|\s)I(II)?$/.test(s)) ? "을" : "를";
}
/** 주전공의 학기당 학점 상한(R.termCreditLimit). base: 학과 규정의 상한, limit: 거기에 몇 번째 학기인지(term)와 직전 두 학기 평점(gpaLastTwo)을 넣은 상한 */
function termLimit(more = {}) {
  const { base, picks: [{ id, program }], v } = gradNow;
  return R.termCreditLimit(base.common.term_limit, { college: cat.programs[id].college || "", unit: program.unit || "", program: program.program || "", entryYear: v.year, ...more });
}
/** 수강한 과목 맨 위 평점 카드(성적 계산기, 11/15 수강한 과목에 합침): 전체·전공 평점, 직전 두 학기와 다음 학기 학점 상한, 목표 평점과 남은 학점에서 필요한 평균 */
function gpaCard(g) {
  const { grades, others, picks, base, v, cur } = gradNow;
  const fmt = (x) => (x && x.gpa != null ? x.gpa.toFixed(2) : "–");
  const all = grades && grades.all, last = grades && grades.lastTwoRegular;
  // 직전 두 학기(계절 빼고 재이수 조정 전): 기본 상한이 낮은 곳은 3.3 이상이면 다음 학기 21학점까지(학사 공통 규정, termCreditLimit)
  const plus = base.common.term_limit.plus, next = R.nextRegularTerm(cur), main = picks[0], lim = termLimit({ term: R.nthRegularTerm(v.year, next), gpaLastTwo: last ? last.gpa : null });
  let limText = null;
  if (last && last.gpa != null) {
    limText = plus && lim.base <= plus.base_max
      ? `${plus.gpa_min}${last.gpa >= plus.gpa_min ? " 이상이라" : "보다 낮아"} 다음 학기 ${lim.limit}학점까지` : `다음 학기 ${lim.limit}학점까지`;
  }
  // 직전 두 학기에 재수강으로 무효가 된 성적을 넣었으면(학사 규정, update121 lastTwoRegular.retakes) 그 줄 아래 한 줄(늘 보인다. 학기 제목 아래 안내와 같다:
  // 11/16 사용자 '물음표 저런식으로 하지 말고 저 문장은 띄워줘')
  const why = !!(last && last.retakes > 0);
  // 목표 평점 3.00~4.30(0.05씩). 처음은 지금 평점 바로 위(성적이 없으면 3.50)
  const steps = range(300, 430, 5).map((x) => x / 100);
  const target = steps.find((x) => Math.abs(x - g.target) < 1e-9) ?? (all && all.gpa != null ? steps.find((x) => x > all.gpa + 1e-9) ?? 4.3 : 3.5);
  const gradCredits = (main.version.credits && main.version.credits.grad) || (base.common.graduation && base.common.graduation.credits_min) || 130;
  const left = Math.max(0, gradCredits - gradNow.view.total); // 체크한 과목까지 센 들은 학점
  let need = null; // 목표 평점 선택칸의 설명
  if (left > 0) {
    const r = R.gradeNeeded(all || { credits: 0, points: 0 }, left, target), n = Math.max(0, r.need ?? 0).toFixed(2);
    need = h("span", { class: "need", id: "gr-need", "aria-hidden": "true" }, r.reachable ? [`남은 ${left}학점에서 평균 `, h("b", {}, n), `${josaGa(n)} 필요해요`] : "남은 학점으로는 달성할 수 없어요");
  }
  const more = others.filter((o) => o.gpa && o.gpa.gpa != null).map((o) => `${o.short} ${o.gpa.gpa.toFixed(2)}`);
  // 줄마다 읽는 글 하나(srRow): '직전 두 학기, 3.55, 다음 학기 18학점까지'. 평점이 없어 '–'인 자리는 '없음'으로 읽는다
  const hid = { "aria-hidden": "true" }, line = (name, x, small, tip) => h("li", {}, srRow(name, x && x.gpa != null ? fmt(x) : "없음", small, tip), h("span", { class: "k", ...hid }, name),
    h("span", { class: "n", ...hid }, fmt(x)), small ? h("span", { class: "s", ...hid }, small) : null, tip ? h("p", { class: "gpa-tip", ...hid }, tip) : null);
  return h("div", { class: "card gpa" }, h("ul", { class: "list" },
    line("전체 평점", all),
    line("전공 평점", grades && grades.major, more.length ? `${main.title}. ${more.join(" · ")}` : main.title),
    line("직전 두 학기", last, limText, why && "학점 상한 기준이라 재수강 전 성적도 반영했어요"),
    // 목표 평점: 선택칸 하나가 이름, 고른 값, 아래 글(설명)을 한 번에 읽는다. 읽히는 것이 줄에 그 칸뿐이라 줄 어디를 짚어도 톡백이 칸을 읽는다(QA 12/25: 이름, 칸, 아래 글에서 따로 멈췄다)
    h("li", {}, h("label", { class: "k", id: "gr-target-l", for: "gr-target", ...hid }, "목표 평점"),
      h("select", { class: "browse-select", id: "gr-target", "data-target": "1", "data-gk": "target", "aria-labelledby": "gr-target-l", "aria-describedby": need ? "gr-need" : null },
        steps.map((x) => h("option", { value: x.toFixed(2), selected: Math.abs(x - target) < 1e-9 }, x.toFixed(2)))), need)));
}

/** 요건 시트(141판. 11/16 사용자 "졸업요건은 설명으로 써두지 말고 체크박스로 구성하자", "분야별로 과목 목록을 만들어 두고, 과목마다 체크박스가 있어서 체크하고, 이 여부로
 *  졸업 요건 확인할 수 있게", 졸업 평점은 "☐ 전체 평점 2.0 이상 ☐ 전공 평점 2.0 이상"): 제목은 줄 이름, 메타 '동물생명공학전공 · 2021~2026학번 규정'. 맨 위 자료 글(.rq-detail),
 *  상태 칸(.gr-sstat: 동그라미, '12 / 18학점', 값. 확인 필요는 '확인 필요'와 아래 까닭 .rq-why). 과목 목록은 분야(.gr-field, 머리 .gr-fh 이름·조건·값)마다 과목 줄(.gr-ck):
 *  시간표·직접 넣은 과목으로 들은 것은 충족 동그라미와 '3학점 · 2025년 1학기'(앱이 센 것), 그 밖은 체크 칸·이름·학점(체크하면 '직접 체크'). 갈래 줄은 갈래마다 .gr-path
 *  (다 들으면 테 success). 졸업 평점은 같은 꼴의 줄 둘(성적을 다 넣었으면 앱이 계산한 동그라미와 '넣은 성적으로 계산 · 3.62', 아니면 체크 칸과 넣은 성적의 평점).
 *  과목 목록이 없는 확인 필요 요건은 '이 요건을 채웠어요'(체크하면 엔진 gradView rowChecks 가 그 요건을 충족으로, byChecks). 체크하면 바로 다시 센다(renderGrad → 이 시트 다시 그리기).
 *  확인 필요는 학과 졸업요건 ↗(바깥 브라우저)·고지·출처 알려 주기 ↗(GitHub 양식을 인앱 브라우저로. 앱 안에서 보내기가 켜지면 이 시트 위의 팝업 openSrc), 남음·충족은 출처 줄.
 *  맨 아래 자료 기준일 */
let rqKey = null; // 열린 요건 시트의 줄(체크하면 그 줄로 다시 그린다)
let rqSrc = null; // 그 줄이 확인 필요이고 앱 안에서 보낼 수 있으면 출처 알려 주기 팝업이 쓸 { key, prog 과정 이름, row 줄 이름 }
let rqBad = new Map(); // 그 줄의 수강부적격 영어 과목(같은 과목 열쇠 → { code, name, credits, term, why }. 엔진 sheet.groups[i].ineligible, update172)
function openRq(key, opener) {
  rqOpen = new Set();
  rqKeep = new Set();
  rqSeen = new Map();
  rqWas = new Map();
  if (!gradNow || !paintRq(key)) return;
  $("rq-body").scrollTop = 0;
  openSheet($("rq-sheet"), opener);
}
/** 요건 줄의 자료(과정 파일의 요건 하나): 과목 목록의 옛 번호(alt_codes)·분야·갈래. 공통 묶음은 주전공 판의 교양 줄이고, 학번으로 고른 자기 판에서 찾는다(더 새 판을 골랐을 때, 백엔드 update128).
 *  과정 묶음은 엔진이 줄을 계산한 판에서: 같이 이수하는 전공에 따라 목록이 줄기도 한다(피아노과 전공필수는 다른 단과대학 전공을 복수전공하면 47학점에서 39학점으로, update244) */
function rqRaw(bid, rid) {
  const { picks, view } = gradNow, p = bid === "common" ? { version: picks[0].own || picks[0].version } : view.plan.find((x) => x.program.id === bid);
  return (p && (p.version.requirements || []).find((x) => String(x.id) === rid)) || null;
}
/** 이 시트의 체크 칸과 그 이름: 이름이 줄을 읽는 글이다(srLine). 체크 칸이 없는 줄과 상태 칸, 묶음 머리는 srRow 가 덮는다 */
let rqTicks = 0;
const rqTick = (attrs, ...x) => srName(srLine(...x), h("input", { type: "checkbox", id: `rq-tick-${++rqTicks}`, ...attrs }));
/** 과목 줄(141판 .gr-ck 52): 시간표·직접 넣은 과목으로 들었으면 충족 동그라미와 '3학점 · 2025년 1학기'(누르지 않음), 아니면 체크 칸 22·이름·오른쪽 학점,
 *  체크했으면 이름 아래 '직접 체크'. c: { code, name, credits, alt_codes? } */
/** 이름·번호가 바뀐 과목(백엔드 update131, 사용자 11/17 '통계 인공지능 개론 및 실습은 통계학개론 및 실습에서 이름이 바뀐 거라'):
 *  목록 과목을 다른 이름의 같은 과목으로 들었으면 그 이름, 안 들은 과목이 지금 다른 이름으로 열리면 '지금은 …', 더 안 열리면 '마지막 개설 …' */
const rqPlain = (s) => String(s || "").replace(/[\s·:()\-]/g, "");
function rqTook(c, f) {
  return f.code !== c.code && f.name && rqPlain(f.name) !== rqPlain(c.name) ? `${f.name}${R.josaRo(f.name)} 수강` : null; // 11/17 사용자 '들음 말고 수강으로 써 줘'
}
function rqHint(c) {
  const { same } = gradNow, n = same.now && same.now.get(c.code);
  if (n && same(n.code) === same(c.code)) return `지금은 ${n.name}`;
  const last = same.ended && same.ended.get(c.code);
  return last ? `마지막 개설 ${R.termName(last)}` : null;
}
/** 수강했지만 전공으로 인정되지 않은 과목의 까닭(인정 규칙의 over 에 붙은 why, 백엔드 update241. 글은 라이팅 12/25): 동그라미는 빈 둘레이고 작은 글 끝에 붙는다.
 *  졸업 학점 시트의 두 묶음(off: early 는 졸업 학점으로 인정되지 않는 과목, choice 는 학생이 졸업 학점에 포함하지 않은 대학원 과목)은 머리가 까닭이라 빈 둘레만 두고, 빈 둘레가 들리지 않는 읽는 글에만 까닭을 붙인다.
 *  그런 대학원 과목이 요건의 목록에 있으면 거기에는 같은 까닭이 보인다(update274).
 *  교과인증과정 트랙(update246): major 와 ge 는 전공이나 교양 학점으로 계산해서 트랙에는 넣지 않은 과목이다. moved 는 교과구분을 일반선택으로 바꾼 것으로 보고 트랙에 넣은 과목이라 충족 동그라미다.
 *  제2외국어(update263): entered 는 외국어문계열 전공을 시작한 학기부터 수강한 그 전공의 언어라 제2외국어로 계산하지 않은 과목이다 */
const RQ_WHY = { limit: "인정 한도를 넘음", shared: "다른 전공으로 인정", twin: "비슷한 과목도 수강", letter: "S/U로 수강", major: "전공 학점으로 계산", ge: "교양 학점으로 계산",
  entered: "전공에 진입한 뒤 수강", early: "졸업 학점 불인정", choice: "졸업 학점에 포함하지 않음" };
const rqWhy = (c) => (c.why ? RQ_WHY[c.why] || RQ_WHY.limit : null), rqOff = (c) => c.off && RQ_WHY[c.off];
function rqCk(c) {
  if (c.turns) return rqTurns(c);
  const { same, fixed } = gradNow, checks = gradStore().checks, name = c.name || c.code, why = rqWhy(c), off = rqOff(c);
  const keys = [c.code, ...(c.alt_codes || [])].map(same);
  const f = keys.map((k) => fixed.get(k)).find(Boolean);
  if (f) {
    // 들었지만 수강부적격으로 인정되지 않는 영어 과목(180판, 사용자 12/3 '270이라고 넣었을 때 왜 충족이라고 뜨냐 대영1부터 수강해야 하는 거잖아', 백엔드 update172
    // 과목 줄 ineligible·분야 ineligible): 들은 줄 꼴 그대로, 동그라미는 채우지 않은 둘레, 과목명 바로 뒤 빨간 '(수강부적격)'(재수강 표시와 같은 꼴). 체크 칸으로 바꾸지 않는다
    const bad = !!c.ineligible || keys.some((k) => rqBad.has(k)), small = [`${Number(f.credits) || 0}학점 · ${R.termName(f.term)}`, rqTook(c, f), why, c.moved && "일반선택 학점으로 계산"].filter(Boolean).join(" · ");
    return h("li", {}, h("div", { class: "gr-ck" }, grSt(bad || why || c.off ? "left" : "met"), srRow("수강", name, bad && "수강부적격", small, off),
      h("span", { class: "t", "aria-hidden": "true" }, name, bad ? [" ", h("span", { class: "rt" }, "(수강부적격)")] : null, h("small", {}, small))));
  }
  const ck = Object.keys(checks).some((k) => keys.includes(same(k))), small = ck ? ["직접 체크", why].filter(Boolean).join(" · ") : rqHint(c), cr = c.credits != null ? `${c.credits}학점` : null;
  return h("li", {}, h("label", { class: "gr-ck" }, rqLink(c, rqTick({ checked: ck, "data-ck": c.code }, name, small, cr, off)),
    h("span", { class: "t", "aria-hidden": "true" }, name, small ? h("small", {}, small) : null), cr ? h("span", { class: "cr", "aria-hidden": "true" }, cr) : null));
}
/** 여러 학기 수강하는 과목을 과목마다 한 줄로 묶은 목록(디자인 247판, 백엔드 update248). need: 그 목록의 기준 { count, credits }, 수강한 과목만 모은 목록이면 주지 않는다. 남은 수는 묶기 전 목록으로 센다 */
const rqLines = (list, need) => R.semesterLines(list, { view: gradNow.view, same: gradNow.same, need });
const rqLineOf = new WeakMap(); // 체크 칸과 선택칸 → 그 줄의 과목(체크하거나 학기 수를 고를 때 쓴다)
const rqLink = (c, named) => { rqLineOf.set(named[1], c); return named; }; // named: srName 이 준 [숨긴 이름, 칸]
/** 묶은 줄 '피아노실기 / 2학점씩 8개 학기'. 체크하면 한 학기이고 오른쪽 선택칸에서 학기 수를 고른다(체크를 풀면 모두 푼다). 시간표에 있으면 동그라미(모두 수강하는 과목은 수강한 만큼 호,
 *  골라서 채우는 목록은 한 학기부터 충족)와 수강한 학기 한 줄이 더 있고 시간표의 학기 수부터 고른다. 고를 값이 하나뿐이면 글 '4개 학기'. 수강한 과목만 모은 목록은 작은 글이 한 줄이고 오른쪽을 비운다 */
function rqTurns(c) {
  const t = c.turns, name = c.name || c.code, why = rqWhy(c), off = rqOff(c), only = t.every == null, from = t.taken.length || 1, terms = (n) => `${n}개 학기`;
  const text = (...lines) => h("span", { class: "t", "aria-hidden": "true" }, name, lines.map((x) => h("small", {}, x))), nw = (x) => [" ", h("span", { class: "nw" }, x)];
  const pick = only || !t.count || t.most <= from ? null : rqLink(c, srName(`${name}, 수강한 학기`, h("select", { class: "browse-select", id: `rq-tick-${++rqTicks}`, "data-turns": c.code },
    range(from, t.most).map((n) => h("option", { value: String(n), selected: n === t.count }, terms(n))))));
  if (!t.taken.length) {
    const on = t.ticked > 0 && !c.gone, more = [on ? "직접 체크" : rqHint(c), on && why].filter(Boolean);
    return h("li", {}, h("div", { class: "gr-ck" }, h("label", {}, rqLink(c, rqTick({ checked: on, "data-ck": c.code }, name, t.text, more, off)), text([t.text, more.map((x) => nw(`· ${x}`))])), pick));
  }
  const done = only || !t.every || t.count >= t.of, more = [...new Set(t.taken.map((f) => rqTook(c, f))), why, c.moved && "일반선택 학점으로 계산"].filter(Boolean);
  const when = t.when ? t.when.text.split(", ") : [], rest = [when.map((x, i) => nw(`${only && !i ? "· " : ""}${x}${i < when.length - 1 ? "," : ""}`)), more.map((x) => nw(`· ${x}`))];
  return h("li", {}, h("div", { class: "gr-ck" }, grSt(done && !why && !c.off ? "met" : "left", done ? 0 : t.count / t.of),
    srRow(done ? "수강" : "일부 수강", name, t.text, t.when && t.when.said, more, !only && !pick && `${terms(t.count)} 수강`, off),
    only ? text([t.text, rest]) : text(t.text, rest), pick || (only ? null : h("span", { class: "cr", "aria-hidden": "true" }, terms(t.count)))));
}
/** 목록에서 들은 정도(이 시트의 줄 그대로: 시간표·직접 넣은 과목으로 들었거나 체크한 과목) */
function rqHave(list) {
  const { same, fixed } = gradNow, ck = new Map(Object.entries(gradStore().checks).map(([k, c]) => [same(k), c]));
  let count = 0, credits = 0;
  for (const c of list) {
    const keys = [c.code, ...(c.alt_codes || [])].map(same);
    const f = keys.map((k) => fixed.get(k)).find(Boolean), m = f ? null : keys.map((k) => ck.get(k)).find(Boolean);
    if (!f && !m) continue;
    count += 1;
    credits += f ? Number(f.credits) || 0 : Number(m.credits ?? c.credits) || 0;
  }
  return { count, credits };
}
/** 목록의 조건 글: '6과목 모두', '4과목, 12학점 이상', '1과목 이상', '3학점 이상'(없으면 null) */
function rqCond(n, minCount, minCredits) {
  if (minCount != null && minCount >= n && minCredits == null) return `${n}과목 모두`;
  const t = [minCount != null ? `${minCount}과목` : null, minCredits != null ? `${minCredits}학점` : null].filter(Boolean).join(", ");
  return t ? `${t} 이상` : null;
}
/** 목록 머리 값(141판 .gr-fh .v): 과목 수 먼저 '2과목 남음', 그다음 학점 '3학점 남음', 다 채우면 '충족'. 조건이 없으면 null */
function rqListState(list, minCount, minCredits) {
  if (minCount == null && minCredits == null) return null;
  const have = rqHave(list), nc = minCount != null ? minCount - have.count : 0, nk = minCredits != null ? minCredits - have.credits : 0;
  if (nc > 0) return { kind: "left", text: `${nc}과목 남음` };
  if (nk > 0) return { kind: "left", text: `${nk}학점 남음` };
  return { kind: "met", text: "충족" };
}
/** 분야 머리 .gr-fh(141판: 이름 15/22 700, 조건 13/18 text3, 오른쪽 값). 기준 없는 영역의 값이 0 이면 비우고 읽기만 '0과목'(149판, 분야 줄과 같게). st: { kind, text, said? 보이는 글과 다르게 읽을 때 } */
function rqHead(id, name, cond, st) {
  const quiet = st && st.kind === "count" && /^0/.test(st.text);
  return h("div", { class: "gr-fh" }, srRow(...((st && st.said) || [name, cond, st && st.text])), h("span", { class: "n", id, "aria-hidden": "true" }, name), cond ? h("span", { class: "c", "aria-hidden": "true" }, cond) : null,
    st && !quiet ? h("span", { class: `v ${GRV[st.kind] || ""}`, "aria-hidden": "true" }, st.text) : null);
}
/** 과목 목록(ul.gr-checks). 20줄을 넘으면(149판: 교양 영역 목록 지성의 열쇠 76·58·49·38, 외국어 85, 베리타스 57) 들은 과목(앱이 센 줄)과 체크한 줄만 두고 접는다:
 *  그 아래 '모두 보기' + 아래 꺾쇠 16(.btn-text.small.gr-more, aria-expanded, 이름 '문화 해석과 상상 과목 모두 보기'), 펴면 들은 것 먼저 그다음 가나다로 다 보이고 끝에 '접기' + 위 꺾쇠.
 *  버튼은 div.gr-more-bar 에 싼다. 편 동안(.is-open) 그 줄은 목록이 보이는 내내 시트 아래 끝에 붙는다(12/4 사용자 '접기가 목록 맨 밑에 있어서 불편한데', 시안 A와 B 가운데 A).
 *  들은 줄이 없으면 머리 바로 아래 '모두 보기'. 체크했다 푼 줄은 시트를 닫기 전까지 접어도 남긴다(그 자리에서 사라지지 않게). id: 이 시트에서 목록을 가리는 이름, name: 분야 이름 */
const RQ_FOLD = 20;
let rqOpen = new Set(), rqKeep = new Set(); // 이 시트에서 편 목록, 접어도 남길 과목 번호(openRq 가 비운다)
function rqList(id, name, courses) {
  if (courses.length <= RQ_FOLD) return [h("ul", { class: "gr-checks" }, courses.map(rqCk))];
  const { same, fixed } = gradNow, checked = new Set(Object.keys(gradStore().checks).map(same));
  const keys = (c) => [c.code, ...(c.alt_codes || [])].map(same), took = (c) => (c.turns ? c.turns.taken.length > 0 : keys(c).some((x) => fixed.has(x))), ck = (c) => (c.turns ? c.turns.ticked > 0 : keys(c).some((x) => checked.has(x)));
  const rank = (c) => (!took(c) ? 0 : c.why || c.ineligible || keys(c).some((x) => rqBad.has(x)) ? 1 : 2); // 수강했지만 인정되지 않은 과목은 인정한 과목 다음(접지 않는 목록의 엔진 차례와 같게)
  const all = [...courses].sort((a, b) => rank(b) - rank(a) || String(a.name || a.code).localeCompare(String(b.name || b.code), "ko"));
  for (const c of all) if (ck(c)) rqKeep.add(c.code);
  const kept = all.filter((c) => took(c) || ck(c) || rqKeep.has(c.code));
  // 접어도 숨는 줄이 없으면(교양 학점처럼 목록이 다 들은 과목) 접지 않는다: '모두 보기'·'접기'를 눌러도 같은 목록이었다(11/17 사용자 '펼치고 접는 거 차이 없는 것')
  if (kept.length === all.length) return [h("ul", { class: "gr-checks" }, all.map(rqCk))];
  const open = rqOpen.has(id), rows = open ? all : kept;
  return [rows.length ? h("ul", { class: "gr-checks" }, rows.map(rqCk)) : null,
    h("div", { class: `gr-more-bar${open ? " is-open" : ""}` },
      h("button", { type: "button", class: "btn-text small gr-more", "aria-expanded": String(open), "aria-label": `${name} 과목 ${open ? "접기" : "모두 보기"}`, "data-more": id },
        open ? "접기" : "모두 보기", icon(open ? I.up : I.down, 16)))];
}
let rqWas = new Map(), rqSeen = new Map(); // 이 시트에서 체크를 푼 과목의 번호 → 다시 체크하면 되돌리는 함수(ckBack), 목록마다 앞서 그린 과목(rqStay). openRq 가 비운다
/** 체크를 푼 것을 되돌리는 함수. was: 풀기 전의 checks, left: 푼 뒤. 지금 checks 에 그때 빠진 것만 도로 넣고, 목록에서 있던 자리로 오게 차례도 지킨다 */
const ckBack = (was, left) => (now) => ({ ...Object.fromEntries(Object.entries(was).filter(([k]) => !(k in left) || k in now)), ...now });
/** 이 시트에서 체크를 푼 과목은 시트를 닫기 전까지 그 자리에 남긴다: 수강한 과목만 모은 목록(전공 학점)에서는 풀면 줄이 없어져서, 잘못 눌렀을 때 다시 체크할 수 없었다. id: 이 시트에서 목록을 가리는 이름 */
function rqStay(id, list) {
  const { view, same } = gradNow, has = new Set([...view.taken, ...list.map((c) => c.code)].map(same)), out = [...list];
  (rqSeen.get(id) || []).forEach((c, i) => { if ((rqWas.has(c.code) || rqWas.has(R.plainCode(c.code))) && !has.has(same(c.code))) out.splice(i, 0, { ...c, gone: true }); });
  rqSeen.set(id, out);
  return out;
}
/** 편 목록의 '접기' 줄(.gr-more-bar.is-open)이 시트 아래 끝에 붙어 있는 동안(목록이 그 줄 밑으로 지나간다)만 is-stuck: 위에 선을 긋는다(시트 머리의 is-scrolled 와 같다).
 *  목록이 끝나 줄이 제자리(목록 바로 아래)에 오면 뗀다. 시트를 스크롤할 때와 다시 그린 뒤에 부른다 */
function rqStick() {
  for (const f of $("rq-body").querySelectorAll(".gr-more-bar.is-open")) {
    const ul = f.previousElementSibling;
    f.classList.toggle("is-stuck", !!ul && ul.getBoundingClientRect().bottom > f.getBoundingClientRect().top + 0.5);
  }
}
$("rq-sheet").addEventListener("scroll", rqStick, { passive: true });
/** 분야 하나(141판 section.gr-field): 머리와 그 아래 것들 */
function rqField(id, name, cond, st, ...items) {
  return h("section", { class: "gr-field", "aria-labelledby": id }, rqHead(id, name, cond, st), ...items);
}
/** 목록 없는 분야 줄(update127, 디자인 148판 '분야 줄'): 앞 동그라미 22(충족이면 채움, 기준 없는 영역은 1과목 이상 들었으면 채움, 확인 필요는 점선, 아니면 빈 둘레),
 *  이름과 아래 기준('1과목 이상', 조건부 분야는 그 글 그대로), 오른쪽 값(남음 warning·충족 success·확인 필요 text3, 기준 없는 영역은 들은 수 '1과목'이고 0 이면 비움).
 *  체크 칸으로 펴지 않는다. g: 자료의 분야, sg: 엔진의 sheet.groups 값 */
function rqArea(g, sg) {
  const v = (sg && sg.value) || null, kind = v ? v.kind : null, n = sg ? (sg.codes || []).length : 0;
  const st = kind === "met" || (kind === "count" && n > 0) ? "met" : kind === "check" ? "check" : "left";
  const val = !v || (kind === "count" && !n) ? null : v.text, sub = g.cond || (sg && sg.need) || null;
  const name = String(g.name || g.field || "");
  return h("li", {}, h("div", { class: "gr-ck" }, grSt(st), srRow(name, sub, val || (kind === "count" && "0과목")), h("span", { class: "t", "aria-hidden": "true" }, name, sub ? h("small", {}, sub) : null),
    val ? h("span", { class: `cr${kind === "left" ? " is-left" : kind === "met" ? " is-ok" : ""}`, "aria-hidden": "true" }, val) : null));
}
/** 갈래 조건 글: 갈래 이름 앞 '(1)'·'A.' 를 모아 '(1), (2), (3) 중 하나', 없으면 '3가지 중 하나'(라이팅 F5·F53) */
function rqPathCond(paths, need) {
  const tags = paths.map((p) => (/^\s*(\(\d+\)|[A-Z]\.)/.exec(p.name || "") || [])[1]);
  const n = !need || need === 1 ? "하나" : `${need}개`;
  return tags.every(Boolean) ? `${tags.join(", ")} 중 ${n}` : `${paths.length}가지 중 ${n}`;
}
/** 성적을 다 넣었는가(엔진 gradView 의 졸업 평점 줄과 같은 기준) */
const gpaComplete = (grades) => !!(grades && grades.all && grades.all.gpa != null && grades.graduation && grades.graduation.complete);
const gpaMin = () => (gradNow.base.common.graduation && gradNow.base.common.graduation.gpa_min) || 2.0;
/** 졸업 평점의 조건 둘(141판): 성적을 다 넣었으면 앱이 계산한 줄(충족이면 동그라미, '넣은 성적으로 계산 · 3.62'), 아니면 체크 칸(이 기기 ttw.grad.gpaOk)과 넣은 성적의 평점.
 *  → { rows, n }(n = 채운 조건 수). 전공 과목 성적이 없으면 엔진처럼 전공 평점은 막지 않는다 */
function rqGpa() {
  const { grades } = gradNow, min = gpaMin(), done = gpaComplete(grades), mine = gradStore().gpaOk;
  let n = 0;
  const row = (k, label, x) => {
    const has = !!(x && x.gpa != null), name = `${label} ${min.toFixed(1)} 이상`;
    if (done) {
      const ok = has ? x.gpa >= min : k === "major", small = has ? `넣은 성적으로 계산 · ${x.gpa.toFixed(2)}` : "전공 과목 성적이 없어요";
      if (ok) n += 1;
      return h("li", {}, h("div", { class: "gr-ck" }, grSt(ok ? "met" : "left"), srRow(name, small), h("span", { class: "t", "aria-hidden": "true" }, name, h("small", {}, small))));
    }
    if (mine[k]) n += 1;
    const small = mine[k] ? "직접 체크" : null, val = has ? x.gpa.toFixed(2) : "성적 없음";
    return h("li", {}, h("label", { class: "gr-ck" }, rqTick({ checked: !!mine[k], "data-gpa": k }, name, small, val),
      h("span", { class: "t", "aria-hidden": "true" }, name, small ? h("small", {}, small) : null), h("span", { class: "cr", "aria-hidden": "true" }, val)));
  };
  const rows = [row("all", "전체 평점", grades && grades.all), row("major", "전공 평점", grades && grades.major)];
  return { rows, n };
}
/** TEPS 칸(162판 fieldset.gr-teps): legend '입학 때 TEPS 점수', 세그먼트 New TEPS | 구 TEPS(처음은 학번으로. 라이팅 11/24: 학교 안내문과 학생이 쓰는 말), 점수 칸(세 자리 숫자, 이름 'New TEPS 점수')과 '점',
 *  범위를 넘으면 칸 아래 오류 줄(칸에 잇는다), 고지 '점수는 이 기기에만 저장돼요'. 학생 하나에 점수 하나라 어느 시트에서 넣어도 같은 값이다 */
function tepsField(v) {
  const t = gradStore().teps, scale = tepsScaleOf(v), err = tepsError(t.score, scale);
  // 졸업 요건 정보를 맞추는 기기에서는 이 기기에만 고지를 두지 않는다(법무 12/2, 178판)
  const note = gradSyncing() ? null : "rq-teps-note", desc = [err ? "rq-teps-err" : null, note].filter(Boolean).join(" ") || null;
  return h("fieldset", { class: "gr-teps" }, h("legend", { class: "field-label" }, "입학 때 TEPS 점수"),
    h("div", { class: "seg" }, [["new", "New TEPS"], ["old", "구 TEPS"]].map(([x, text]) => h("label", {},
      h("input", { type: "radio", name: "rq-teps-scale", value: x, checked: scale === x, "data-teps": "scale" }), text))),
    h("div", { class: "teps-row" },
      h("input", { class: "text-input", id: "rq-teps", type: "text", inputmode: "numeric", pattern: "[0-9]*", maxlength: "3", autocomplete: "off", enterkeyhint: "done",
        value: t.score, disabled: t.unk, "data-teps": "score", "aria-label": scale === "new" ? "New TEPS 점수" : "구 TEPS 점수",
        "aria-invalid": err ? "true" : null, "aria-describedby": desc, "aria-errormessage": err ? "rq-teps-err" : null }),
      h("span", { "aria-hidden": "true" }, "점"),
      // 몰라요(177판, 사용자 12/2): 학과와 학번의 TEPS 카드와 한 값. 켜면 점수를 비우고 칸을 끈다. 고지는 점수 칸에만 잇는다(여기에도 이으면 톡백이 '몰라요'보다 먼저 읽는다. QA 12/25)
      h("label", { class: "check teps-unk" }, h("input", { type: "checkbox", checked: t.unk, "data-teps": "unk" }), "몰라요")),
    err ? h("p", { class: "error-line", id: "rq-teps-err" }, err) : null,
    note ? h("p", { class: "teps-note", id: note }, "점수는 이 기기에만 저장돼요") : null);
}
/** 상태 칸(141판 .gr-sstat): 동그라미, 센 값('<b>12</b> / 18학점', 모르면 합 글의 앞말이나 줄 이름), 오른쪽 값. 확인 필요는 점선과 '확인 필요'만. 읽는 글은 '18학점 중 12학점, 6학점 남음' */
function rqStat(r) {
  const k = grKind(r), s = r.sheet, p = grProgress(r);
  if (k === "check" && !p) return h("div", { class: "gr-sstat" }, grSt("check"), h("span", { class: "t" }, "확인 필요"));
  // 확인 필요도 센 값을 알면 '2 / 3과목'과 오른쪽 '확인 필요'(143판 ④ 졸업 평점과 같은 꼴)
  const pre = s.summary && s.strong && s.summary.endsWith(s.strong) ? s.summary.slice(0, -s.strong.length).replace(/\s*·\s*$/, "") : s.summary;
  return rqSum(grSt(k, p && k !== "check" ? p.have / p.need : 0), p || { text: k === "met" ? "요건을 채웠어요" : pre || r.name }, k, r.value.text);
}
/** 상태 칸 하나. p: 센 값 { have, need, unit, shown? 보이는 단위, of? 읽을 때 앞말 }, 모르면 { text }. 기준을 넘기면 '3학점 이상, 11학점'으로 읽는다('3학점 중 11학점'은 말이 안 된다, 라이팅 12/25) */
function rqSum(mark, p, k, value) {
  const { need, have, unit } = p, said = p.text || (have > need ? `${need}${unit} 이상, ${have}${unit}` : `${p.of || ""}${need}${unit} 중 ${have}${unit}`);
  return h("div", { class: "gr-sstat" }, mark, srRow(said, value),
    h("span", { class: "t", "aria-hidden": "true" }, p.text || [h("b", {}, String(have)), ` / ${need}${p.shown ?? unit}`]), h("span", { class: `v ${GRV[k]}`, "aria-hidden": "true" }, value));
}
/** 자료 글을 틀로 나눈다(11/17 사용자 '이것도 글로 줄줄 쓰지 말고 틀로 짜 보', 교양 학점의 '교양 36학점 이상(…): 글쓰기와 말하기 4(…), 외국어 2과목 6, …'):
 *  괄호 밖 첫 ': ' 앞이 머리(끝 괄호는 그 아래 작은 글), 뒤를 괄호 밖 쉼표로 나눈 항목이 셋 이상이고 항목마다 끝에 학점('4', '2과목 6')이 붙어 그 합이 머리의 학점과 같을 때만
 *  {head, sub, items: [{name, amt, note}]}(양에 '학점'을 붙이고, 항목 끝 괄호는 note). '수학 1+수학연습 1, …' 처럼 끝 수가 과목 번호인 글은 글 그대로(null) */
function rqParts(text) {
  const t = String(text || "").trim(), outer = (str, at) => { // 괄호 밖에서 at(i) 가 참인 자리들
    const out = [];
    let depth = 0;
    for (let i = 0; i < str.length; i++) {
      if (str[i] === "(") depth++;
      else if (str[i] === ")") depth = Math.max(0, depth - 1);
      else if (!depth && at(str, i)) out.push(i);
    }
    return out;
  };
  const cut = outer(t, (x, i) => x[i] === ":" && x[i + 1] === " ")[0];
  if (cut == null) return null;
  const rest = t.slice(cut + 2), commas = outer(rest, (x, i) => x[i] === ",");
  const items = [...commas, rest.length].map((end, j) => rest.slice(j ? commas[j - 1] + 1 : 0, end).trim());
  const tail = (str) => { const m = /^(.*?)\s*\(((?:[^()]|\([^()]*\))*)\)$/.exec(str); return m ? [m[1], m[2]] : [str, null]; }; // 끝 괄호(한 겹 속 괄호까지)
  const [head, sub] = tail(t.slice(0, cut).trim()), total = Number((/(\d+)\s*학점/.exec(head) || [])[1]);
  const rows = items.map((x) => {
    const [a, note] = tail(x), m = /^(.+?)\s+((?:\d+과목\s+)?(\d+))$/.exec(a);
    return m && !/\d/.test(m[1]) ? { name: m[1], amt: `${m[2]}학점`, cr: Number(m[3]), note } : null; // 이름에 수가 있으면('수학 1+수학연습 1') 과목 번호
  });
  return total > 0 && rows.length >= 3 && rows.every(Boolean) && rows.reduce((n, x) => n + x.cr, 0) === total
    ? { head, sub, items: rows.map(({ name, amt, note }) => ({ name, amt, note })) } : null;
}
/** 전공으로 인정하는 과목(백엔드 update238, 디자인 243판): 인정 규칙 하나 { name?, max, count, credits, taken, over } → 전공 학점과 전공선택 시트의 학과 과목 목록 뒤에 두는 묶음.
 *  머리는 이름, 한도('9학점까지', '4과목, 12학점까지'), 인정한 만큼(한도와 같은 단위. 채워야 하는 기준이 아니라서 색이 없다). 읽을 때는 어느 수가 한도인지 들리게 '4과목 12학점까지, 1과목 3학점 인정'(라이팅 12/25).
 *  list: 인정한 과목 먼저, 그다음 수강했지만 인정되지 않은 과목(over), 둘 다 새 학기부터 */
function rqAccepted([a, list], i) {
  const both = (n, cr) => [n != null ? `${n}과목` : null, cr != null ? `${cr}학점` : null].filter(Boolean), name = a.name || "전공으로 인정";
  const cap = both(a.count, a.max), got = both(a.count != null ? a.taken.length : null, a.max != null || a.count == null ? a.credits : null);
  return rqField(`rqa-${i}`, name, cap.length ? `${cap.join(", ")}까지` : null, { kind: "count", text: got.join(", "), said: [name, cap.length && `${cap.join(" ")}까지`, `${got.join(" ")} 인정`] },
    h("ul", { class: "gr-checks" }, rqLines(list).map(rqCk)));
}
const rqLate = (list) => [...list].sort((a, z) => R.termOrder(z.term) - R.termOrder(a.term)); // 새 학기부터. 직접 체크한 과목(학기 모름)은 끝에
/** 요건 시트 내용을 그린다(열 때, 체크한 뒤). 줄이 없으면 false */
/** 이수 규칙 시트(디자인 148판): 제목 '이수 규칙', 메타는 요건 시트와 같다(과정 · 판). 규칙마다 자료 글 그대로(t-body text, 사이 line), 그 아래 출처 줄(규칙들의 출처를
 *  한 번씩, 자료 차례)과 자료 기준일. 상태 칸·확인 필요·출처 알려 주기는 없다. 열쇠는 '과정 id|@rules' */
const RULES_ROW = "@rules";
function paintRules(bid, key) {
  const b = gradNow.view.bundles.find((x) => x.id === bid), rules = (b && b.kind === "program" && b.rules) || [];
  if (!rules.length) return false;
  rqKey = key;
  const meta = [b.title, b.label].filter(Boolean).join(" · "), seen = new Set();
  $("rq-title").textContent = "이수 규칙";
  $("rq-meta").textContent = meta;
  $("rq-meta").hidden = !meta;
  const body = [h("ul", { class: "rq-rules" }, rules.map((x) => h("li", {}, String(x.text || x.name || ""))))];
  for (const src of rules.flatMap((x) => x.sources || [])) {
    if (!src || !src.text || seen.has(src.text)) continue;
    seen.add(src.text);
    body.push(h("p", { class: "rq-src" }, src.text));
  }
  const basis = R.basisText(gradNow.base.index);
  if (basis) body.push(h("p", { class: "rq-src" }, basis));
  $("rq-body").replaceChildren(...body);
  return true;
}
function paintRq(key) {
  const cut = key.indexOf("|"), bid = key.slice(0, cut), rid = key.slice(cut + 1);
  rqSrc = null;
  if (rid === RULES_ROW) return paintRules(bid, key);
  const b = gradNow.view.bundles.find((x) => x.id === bid), r = b && b.rows.find((x) => String(x.id) === rid);
  if (!r) return false;
  rqKey = key;
  const s = r.sheet, body = [], raw = rqRaw(bid, rid), ex = (raw && raw.extra) || {}, k = grKind(r), gpa = bid === "common" && rid === "grad-gpa";
  rqBad = new Map((s.groups || []).flatMap((g) => g.ineligible || []).map((x) => [gradNow.same(x.code), x]));
  $("rq-title").textContent = s.title;
  $("rq-meta").textContent = s.meta || "";
  $("rq-meta").hidden = !s.meta;
  // more 는 보이지 않고 읽히기만 하는 말. aria-label 로 이름을 주면 톡백이 시트를 열며 읽을 때 이름 대신 주소를 한 글자씩 읽는다(QA 12/24. index.html 의 강의평과 수강편람도 같다)
  const ext = (href, text, more, system) => h("div", { class: "rq-acts" }, h("a", { class: "btn-text small cs-review", href, target: "_blank", rel: "noopener",
    "data-browser": system ? "system" : null }, text, h("span", { class: "sr-only" }, more), icon(I.out, 16)));
  const text = String(s.detail || "").replace(/\.$/, "") === s.title ? null : s.detail; // 제목과 똑같은 글은 다시 쓰지 않는다(254판. 정치학전공의 '졸업논문과 졸업시험 요건')
  const detail = text || (gpa ? `전체 평점과 전공 평점이 모두 ${gpaMin().toFixed(1)} 이상` : null);
  const parts = rqParts(detail), names = new Set((ex.groups || []).map((g) => String(g.name || g.field || "")));
  // 교양 전체 합 줄(교양 학점)의 항목은 졸업 요건 보기에서 '교양 36학점 이상' 목록의 줄들이라 틀이 겹친다(11/17 사용자 '두 번째 사진이 첫 번째 내용을 풀어쓴 거 아닌가',
  // 틀은 '빼기'): 머리와 끝 괄호만
  const geHead = !!parts && bid === "common" && (geGroup(b.rows) || {}).sum === r;
  // 항목이 모두 아래 분야 칸이면(지성의 열쇠 '문화 해석과 상상 3, … (과학적 사고와 응용은 요건 없음)': 영역마다 칸과 '3학점 이상') 틀은 겹친다.
  // 머리와 끝 괄호만 둔다(끝 괄호는 마지막 항목이 아니라 글 전체 이야기). 끝 아닌 항목에 괄호가 있으면 틀 그대로
  const dup = parts && parts.items.every((x, j) => names.has(x.name) && (!x.note || j === parts.items.length - 1));
  if (geHead) body.push(h("p", { class: "rq-detail" }, parts.head, parts.sub ? h("small", {}, parts.sub) : null));
  else if (dup) body.push(h("p", { class: "rq-detail" }, parts.head, [parts.sub, parts.items[parts.items.length - 1].note].filter(Boolean).map((x) => h("small", {}, x))));
  else if (parts) { // 자료 글이 '머리: 가 4, 나 6, …' 꼴이면 틀로(11/17 사용자 '이것도 글로 줄줄 쓰지 말고 틀로 짜 보')
    body.push(h("p", { class: "rq-detail" }, parts.head, parts.sub ? h("small", {}, parts.sub) : null),
      h("ul", { class: "rq-parts" }, parts.items.map((x) => h("li", {}, h("span", { class: "n" }, x.name), h("span", { class: "a" }, x.amt), x.note ? h("small", {}, x.note) : null))));
  } else if (detail) body.push(h("p", { class: "rq-detail" }, detail));
  // 전공으로 인정하는 과목(백엔드 update238): 전공 학점과 전공선택 줄(전선을 세는 전공 합)은 인정 규칙마다 묶음(rqAccepted)을 목록 뒤에 두고, 목록에는 인정한 과목을 넣지 않는다(디자인 243판).
  // 인정 규칙이 붙은 다른 줄(서양사학과의 국사학과와 동양사학과 과목)은 그 과목만 세는 줄이라 머리 없이 줄만 둔다
  const plan = b.kind === "program" ? gradNow.view.plan.find((x) => x.program.id === bid) : null, rules = (plan && plan.accepted) || new Map(), sum = (raw && raw.sum) || {};
  const major = sum.of === "major" && !sum.own && (!sum.cls || sum.cls.includes("전선"));
  const accepted = major ? [...rules.values()].map((a, i) => [a, rqStay(`rqa-${i}`, [...rqLate(a.taken), ...rqLate(a.over)])]).filter(([, list]) => list.length) : [];
  const own = !major && raw && rules.get(raw.id), counted = own ? [...rqLate(own.taken), ...rqLate(own.over)] : (s.courses || []).filter((c) => !major || !c.accepted);
  // 목록이 있는 줄도 목록 밖에서 센 과목을 뒤에 보인다(약학과 전공선택과 연합전공의 전공 학점은 목록과 합이 함께 있다)
  const list = (raw && raw.courses) || [], listed = new Set(list.flatMap((c) => [c.code, ...(c.alt_codes || [])]).map(gradNow.same));
  const flat = [...rqLines(list, { count: raw && raw.min_count, credits: raw && raw.min_credits }), ...rqLines(rqStay("flat", counted.filter((c) => !listed.has(gradNow.same(c.code)))))];
  // 분야(update127, 디자인 148판): 과목 목록이 있는 분야는 머리와 체크 목록. 교양 영역 분야는 엔진 시트의 영역 과목 목록(sheet.groups[].courses, 들은 것 먼저)으로
  // 체크 목록을 편다(백엔드 update128, 사용자 11/16 '영역이 나뉘면 영역 다 나눠줘야지… 최대한 정보를 다 넣어'). 조건부 분야(cond)는 머리 아래 조건 글, 목록이 있으면 목록도.
  // 교과인증과정 트랙(ex.track)의 과목은 자료와 같지만 과목마다의 표시(why, moved)가 엔진 시트에만 있어서 그것을 쓴다(update246).
  // 목록 없는 분야(목록 없는 덧붙은 조건 등)는 체크 칸으로 펴지 않는다: 다른 목록이 없으면 머리 없는 칸에 분야 줄(rqArea), 목록과 섞이면 머리만과 그 아래 조건부 글.
  // 목록 없는 분야가 하나뿐이고 다른 목록이 없으면(베리타스) 상태 칸과 같아 두지 않는다
  const gv = (g, i) => (s.groups || []).find((x) => x.name === String(g.name || g.field || "")) || (s.groups || [])[i] || null;
  // 입학 때 TEPS 점수(162판): 점수로 풀 수 있는 조건부 분야(TEPS 분야)는 엔진이 분야마다 teps 를 준다(update151): "ask"(점수 모름: 조건 글과 확인 필요),
  // "on"(점수로 필요: 덧붙은 조건), "off"(필요 없음: 셈에서 빠지고 머리 '필수 아님', 목록은 그대로. 영어 과목도 외국어 과목이다)
  const fields = (ex.groups || []).map((g, i) => {
    const sg = gv(g, i), tp = (sg && sg.teps) || null, courses = rqStay(`rqf-${i}`, (g.courses || []).length && !ex.track ? g.courses : (sg && sg.courses) || g.courses || []);
    return { g: { ...g, courses }, i, sg: tp === "off" ? null : sg, list: courses.length > 0, teps: !!tp, tp, drop: tp === "off", eng: !!(sg && sg.english) };
  });
  // TEPS 칸 자리: TEPS 분야의 머리와 조건 글 바로 아래. 줄 전체가 영어 조건이면(인문대 '영어' 줄) 상태 칸 아래. 점수를 넣었으면 그 분야의 조건 글 자리에 첫 과목
  const tepsAt = fields.findIndex((f) => f.teps);
  const first = s.teps && s.teps.english > 0 ? (s.teps.basic ? "기초영어" : (s.teps.path || [])[0]) : null;
  // '…부터 수강해요'(점수로 정한 영어 첫 과목) 자리: 빠지지 않은 첫 영어 분야(sheet.groups[i].english, 백엔드 update162). 수의예 외국어 줄은 영어(늘 1과목) 밑이고
  // '고급영어: 발표'(453 이상만, TEPS 분야) 밑에는 두지 않는다(그 분야가 켜져도 그 과목 하나라 '…부터'가 맞지 않는다). 영어 표시가 없는 자료면 전처럼 켜진 TEPS 분야 밑
  const engAt = fields.findIndex((f) => f.eng && !f.drop), firstAt = engAt >= 0 ? engAt : fields.findIndex((f) => f.teps && f.tp === "on");
  const firstNote = (f) => (f.i === firstAt && first ? `${first}부터 수강해요` : null);
  const noteOf = (f) => firstNote(f) || ((!f.teps || f.tp === "ask") && f.g.cond) || null; // 분야 머리 아래나 분야 줄의 글: 영어 첫 과목, 없으면 조건 글(점수로 정해진 TEPS 분야는 두지 않는다)
  const groups = fields.filter((f) => f.list);
  const paths = (ex.paths || []).filter((p) => (p.courses || []).length);
  const mixed = flat.length + accepted.length + groups.length + paths.length > 0;
  // 분야가 하나뿐인 목록(143판, 베리타스 같은 영역 목록도 150판): 머리 없이 .gr-field.is-solo(이름·조건·값이 시트 제목·자료 글·상태 칸과 겹친다), '모두 보기'는 상태 칸 바로 아래
  const solo = fields.length === 1 && fields[0].list && !flat.length && !paths.length;
  // 과목 목록이 어디에라도 있나(교양 영역 분야의 목록도 목록이다). 어디에도 없으면 엔진의 s.cond 가 없어도 '이 요건을 채웠어요'를 둔다
  const lists = flat.length + accepted.length + fields.filter(({ g }) => (g.courses || []).length).length + paths.length > 0;
  const asks = !gpa && (k === "check" || !!r.byChecks); // '이 요건을 채웠어요'를 켜도 까닭과 링크와 고지는 그대로 둔다: 빼면 체크 줄이 손가락 밑에서 움직인다(디자인 250판)
  let why = null; // 상태 칸 아래에 둔 까닭
  if (gpa) { // 졸업 평점: 상태 칸은 채운 조건 수('1 / 2')와 목록의 그 줄 상태(143판 ④: 둘 다 채우기 전엔 점선과 '확인 필요'), 그 아래 조건 둘
    const g = rqGpa();
    body.push(rqSum(grSt(k), { have: g.n, need: 2, unit: "개", shown: "", of: "조건 " }, k, r.value.text), h("ul", { class: "gr-checks gr-gpa" }, g.rows));
  } else {
    body.push(rqStat(r));
    let because = s.because;
    // 과목 목록이 분야·갈래에만 있는데 엔진이 '정해진 과목 목록이 없는 요건'이라 할 때(목록 없는 분야가 섞임): 체크로 확인하라는 말
    if (because && because === R.reasonText({ reason: "과목 목록이 없는 조건" }) && (groups.length || paths.length)) {
      because = groups.length ? "분야별 조건은 앱에서 계산하지 못해요. 분야마다 직접 체크해 주세요."
        : "여러 방법 중 하나를 채우는 요건은 앱에서 계산하지 못해요. 수강한 쪽을 직접 체크해 주세요.";
    }
    // 조건부 분야 때문에 확인 필요이면 까닭이 그 분야의 조건 글과 같은 문장이라 한 번만 쓴다(254판): 조건 글이 분야 머리 아래나 분야 줄에 보이면 까닭을 두지 않고, 머리가 없으면(solo) 조건 글을 뺀다
    if (asks && because && (solo || !(mixed || fields.length > 1) || !fields.some((f) => noteOf(f) === because))) body.push(h("p", { class: "rq-why" }, (why = because)));
  }
  const tepsRow = tepsAt >= 0 && (!mixed || fields.every(({ g }) => /^영어/.test(String(g.name || g.field || ""))));
  if (tepsRow) body.push(tepsField(gradNow.v));
  // 과목 목록: 한 줄 목록은 줄 이름의 분야 하나, 분야 줄은 분야마다(엔진의 sheet.groups 값), 갈래 줄은 분야 하나 안에 갈래마다
  // 분야가 하나뿐인 목록(143판 .gr-field.is-solo): 머리 없이 과목 줄만(이름·조건·값이 시트 제목·자료 글·상태 칸과 겹친다)
  if (flat.length) body.push(h("section", { class: "gr-field is-solo" }, ...rqList("flat", r.name, flat)));
  body.push(...accepted.map(rqAccepted));
  // 졸업 학점 시트: 수강했지만 졸업 학점으로 인정되지 않는 과목(백엔드 update242, 디자인 243판)과 학생이 졸업 학점에 포함하지 않은 대학원 과목(update274, 디자인 269판)
  for (const [off, name, all] of [["early", "졸업 학점으로 인정되지 않는 과목", s.uncounted], ["choice", "졸업 학점에 포함하지 않은 과목", s.excluded]]) {
    const lost = rqStay(`rq-${off}`, rqLate(all || []));
    if (lost.length) body.push(rqField(`rq-${off}`, name, null, null, h("ul", { class: "gr-checks" }, rqLines(lost.map((c) => ({ ...c, off }))).map(rqCk))));
  }
  if (!mixed && fields.length > 1) {
    body.push(h("div", { class: "gr-field is-solo" }, h("ul", { class: "gr-checks" }, fields.map((f) => rqArea({ ...f.g, cond: noteOf(f) || (f.drop ? "필수 아님" : null) }, f.sg)))));
  }
  for (const f of mixed ? fields : []) {
    const { g, i, list, sg } = f, name = String(g.name || g.field || "");
    let st = sg && sg.value ? { kind: sg.value.kind, text: sg.value.text } : list ? rqListState(g.courses, g.min_count, g.min_credits) : null;
    let cond = sg ? sg.need : list ? rqCond(g.courses.length, g.min_count, g.min_credits) : null;
    if (f.drop) { cond = "필수 아님"; st = null; } // 점수로 필요 없어진 TEPS 분야: 값은 비운다(목록은 그대로)
    const text = noteOf(f), note = text && !(solo && text === why) ? h("p", { class: `gr-fnote${firstNote(f) ? " is-out" : ""}` }, text) : null, teps = i === tepsAt && !tepsRow ? tepsField(gradNow.v) : null;
    const cls = f.teps ? " is-teps" : ""; // 바뀐 값을 읽을 때 찾는다(tepsCommit)
    const rows = list ? rqList(`rqf-${i}`, name, rqLines(g.courses, { count: g.min_count, credits: g.min_credits })) : [];
    if (solo) body.push(h("section", { class: `gr-field is-solo${cls}` }, note, teps, ...rows));
    else body.push(list ? h("section", { class: `gr-field${cls}`, "aria-labelledby": `rqf-${i}` }, rqHead(`rqf-${i}`, name, cond, st), note, teps, ...rows)
      : h("div", { class: `gr-field is-head${cls}` }, rqHead(`rqf-${i}`, name, cond, st), note, teps));
  }
  if (paths.length) {
    body.push(rqField("rqf-path", r.name, rqPathCond(paths, raw && raw.min_count), { kind: k, text: r.value.text }, paths.map((p, i) => {
      const sp = (s.paths || []).find((x) => x.name === p.name) || (s.paths || [])[i] || null;
      const ok = sp && sp.value ? sp.value.kind === "met" : rqHave(p.courses).count >= p.courses.length;
      return h("div", { class: `gr-path${ok ? " is-ok" : ""}` }, h("span", { class: "pn" }, p.name), ...rqList(`path-${i}`, p.name, rqLines(p.courses, { count: p.courses.length })));
    })));
  }
  // 확인 필요 요건(141판 ⑥): '이 요건을 채웠어요'를 체크하면 그 요건을 충족으로 본다(이 기기 ttw.grad.rowOk). 엔진(gradView rowChecks, update121)이 그 줄을 충족으로 보면 byChecks
  // 과목 목록이 있는 줄에도 둘지는 엔진이 s.cond 로 정한다: 조건부 요건(입학 TEPS 같은 학생만 아는 조건, update128), update249부터 확인 필요인 줄 모두
  if (asks && (!lists || s.cond) && rid !== "grad-credits") {
    const name = "이 요건을 채웠어요", small = r.byChecks ? "직접 체크" : null;
    body.push(h("ul", { class: "gr-checks" }, h("li", {}, h("label", { class: "gr-ck" }, rqTick({ checked: !!r.byChecks, "data-rowok": key }, name, small),
      h("span", { class: "t", "aria-hidden": "true" }, name, small ? h("small", {}, small) : null)))));
  }
  if (asks) {
    const dept = s.link ? ext(s.link, "학과 졸업요건", " 페이지", true) : null;
    // 미리 채우는 것은 과정(catalog short)·줄 이름과 앱 정보뿐(학과·학번·판 이름·성적·들은 과목은 넣지 않는다. 법무 11/14, 백엔드 update107). 의견 보내기를 거치지 않는다
    const prog = b.kind === "program" ? (cat.programs[b.id] || {}).short || progShort(b.id) : b.title;
    if (fbInApp()) { // 앱 안에서 보내기(192판): 고지는 팝업(openSrc)으로 옮기고 단추 둘이 한 줄에 선다. GitHub 로 나가지 않으니 ↗ 도 없다
      rqSrc = { key, prog, row: r.name };
      const acts = dept || h("div", { class: "rq-acts" });
      acts.append(h("button", { type: "button", class: "btn-text small", "aria-haspopup": "dialog", "data-tell": "" }, "출처 알려 주기"));
      body.push(acts);
    } else {
      if (dept) body.push(dept);
      body.push(h("p", { class: "rq-note" }, "공개된 학교 문서 주소만 적어 주세요. 이름, 학번, 성적, 이수 내역은 적지 마세요. 누구나 볼 수 있어요."));
      const q = { template: "source.yml", title: `[출처] ${prog} · ${r.name}`, program: prog, row: r.name, app: appInfo() };
      body.push(ext(`${FEEDBACK_URL}?${Object.entries(q).map(([k2, x]) => `${k2}=${encodeURIComponent(x.toWellFormed ? x.toWellFormed() : x)}`).join("&")}`,
        "출처 알려 주기", ", GitHub 양식", false));
    }
  } else {
    for (const src of s.sources || []) body.push(h("p", { class: "rq-src" }, src.text));
  }
  const basis = R.basisText(gradNow.base.index);
  if (basis) body.push(h("p", { class: "rq-src" }, basis));
  $("rq-body").replaceChildren(...body);
  requestAnimationFrame(rqStick); // 처음 열 때는 시트가 뜬 뒤에 잰다
  return true;
}
// 체크: 과목(ttw.grad.checks)·졸업 평점 조건(gpaOk)·목록 없는 요건(rowOk)을 바꾸고(이 기기에만) 다시 센다. 시트는 그 줄로 다시 그리고 초점·스크롤 자리는 그대로, 바뀐 줄 값을 읽어 준다
// 긴 목록의 '모두 보기'·'접기'(149판): 시트를 그 자리에서 다시 그린다. 펴면 초점은 새로 보인 첫 줄, 접으면 그 분야 머리가 보이게 두고 초점은 '모두 보기'
// 스크롤하는 것은 시트(dialog)다. 12/4 까지는 스크롤하지 않는 #rq-body 의 scrollTop 을 재고 옮겨서 접어도 그 분야 머리로 가지 않았다
$("rq-body").addEventListener("click", (e) => {
  const tell = e.target.closest("[data-tell]");
  if (tell) { openSrc(tell); return; }
  const b = e.target.closest("[data-more]");
  if (!b || !rqKey || !gradNow) return;
  const d = $("rq-sheet"), body = $("rq-body"), id = b.dataset.more, open = !rqOpen.has(id), top = d.scrollTop;
  const boxOf = (x) => x.closest(".gr-field, .gr-path") || body; // 버튼이 든 분야(갈래가 있으면 그 갈래)
  const seen = new Set([...boxOf(b).querySelectorAll("[data-ck]")].map((x) => x.dataset.ck));
  if (open) rqOpen.add(id); else rqOpen.delete(id);
  if (!paintRq(rqKey)) return;
  d.scrollTop = top;
  const nb = body.querySelector(`[data-more="${CSS.escape(id)}"]`);
  if (!nb) return;
  if (open) {
    const first = [...boxOf(nb).querySelectorAll("[data-ck]")].find((x) => !seen.has(x.dataset.ck)) || nb;
    first.focus({ preventScroll: true });
    first.scrollIntoView({ block: "nearest" }); // 아래에 붙은 '접기' 줄 밑에 가리지 않게(style.css 의 scroll-padding-bottom 만큼 띄운다)
  } else {
    const r = boxOf(nb).getBoundingClientRect(), headEnd = d.querySelector(":scope > .sheet-head").getBoundingClientRect().bottom;
    if (r.top < headEnd) d.scrollTop += r.top - headEnd - 8; // 그 분야 머리가 붙은 시트 머리 바로 아래에 보이게
    nb.focus({ preventScroll: true });
    nb.scrollIntoView({ block: "nearest" }); // 들은 줄이 많아 '모두 보기'가 화면 밖이면 거기까지
  }
  rqStick();
});
$("rq-body").addEventListener("change", async (e) => {
  const el = e.target.closest("[data-ck], [data-turns], [data-gpa], [data-rowok]");
  if (!el || !gradNow) return;
  let sel;
  if (el.dataset.gpa) { // 졸업 평점의 조건 둘(성적을 다 넣지 않았을 때)
    const k = el.dataset.gpa;
    if (k !== "all" && k !== "major") return;
    setGrad({ gpaOk: { ...gradStore().gpaOk, [k]: el.checked } });
    sel = `[data-gpa="${k}"]`;
  } else if (el.dataset.rowok) { // 목록 없는 요건 '이 요건을 채웠어요'
    const k = el.dataset.rowok, ok = { ...gradStore().rowOk };
    if (el.checked) ok[k] = true;
    else delete ok[k];
    setGrad({ rowOk: ok });
    sel = `[data-rowok="${CSS.escape(k)}"]`;
  } else { // 과목. 여러 학기 수강하는 과목(turns)은 체크하면 한 학기이고, 풀면 고른 학기를 모두 푼다. 어느 칸에 넣을지는 엔진이 정한다
    const { view, same } = gradNow, c = rqLineOf.get(el), keys = [c.code, ...(c.alt_codes || [])].map(same), was = gradStore().checks, back = el.checked && rqWas.get(c.code);
    const checks = back ? back(was) // 이 시트에서 푼 과목은 풀기 전으로: 선택칸 바로 왼쪽도 체크 칸이라, 빗나가면 골라 둔 '4개 학기'가 풀리고 다시 체크해도 '1개 학기'였다(QA 12/25)
      : c.turns ? R.tickSemesters(was, c, el.dataset.turns ? Number(el.value) : Number(el.checked), { view, same })
      : el.checked ? { ...was, [c.code]: { name: c.name || c.code, credits: c.credits ?? null } }
      : Object.fromEntries(Object.entries(was).filter(([k]) => !keys.includes(same(k)))); // 다른 줄에서 체크한 대체 과목 때문에 켜진 줄도 누르면 풀린다
    if (el.checked === false) rqWas.set(c.code, ckBack(was, checks));
    setGrad({ checks });
    sel = rqFocusSel(el);
  }
  // 한 과목이 여러 묶음에 있으면(세 트랙의 '나의 미래 1') 누른 칸이 몇째인지 보고 그 칸으로 돌아간다. 위 묶음의 줄도 작은 글이 생기거나 없어져 높이가 바뀌니, 누른 줄이 있던 자리에 오게 시트를 민다
  const all = () => [...$("rq-body").querySelectorAll(sel)], key = rqKey, d = $("rq-sheet"), nth = all().indexOf(el), box = () => all()[nth] || all()[0], topOf = () => box()?.closest("li").getBoundingClientRect().top;
  await renderGrad();
  if (!d.open || rqKey !== key || !gradNow) return;
  const y = topOf();
  if (!paintRq(key)) return;
  d.scrollTop += topOf() - y || 0;
  d.returnTo = (screen === "grad" && $("grad-body").querySelector(`[data-gk="${CSS.escape(`rq:${key}`)}"]`)) || d.returnTo; // 다시 그린 요건 줄로(로드맵을 크게 보는 중이면 연 칸으로)
  (box() || $("rq-title")).focus({ preventScroll: true }); // 고를 학기 수가 하나만 남으면 선택칸이 글로 바뀐다
  const cut = key.indexOf("|"), b = gradNow.view.bundles.find((x) => x.id === key.slice(0, cut)), r = b && b.rows.find((x) => String(x.id) === key.slice(cut + 1));
  if (r) announce(`${r.name}, ${r.value.text}`);
});

// TEPS 칸(162판): 숫자만 받는다(세 자리). 세 자리를 다 쳤을 때, 칸을 떠날 때(change), 시험을 바꿀 때 다시 센다(renderGrad → 이 시트 다시 그리기).
// 초점은 같은 일을 하는 요소로 돌려놓고(점수 칸은 글 끝에 커서), 바뀐 TEPS 분야 값을 읽는다('영어, 1과목 남음'. 범위 밖이면 오류 글)
$("rq-body").addEventListener("input", (e) => {
  const x = e.target;
  if (x.dataset.teps !== "score") return;
  const d = x.value.replace(/\D/g, "").slice(0, 3);
  if (d !== x.value) x.value = d;
  if (d.length === 3) tepsCommit({ score: d });
});
$("rq-body").addEventListener("change", (e) => {
  const x = e.target;
  if (x.dataset.teps === "score") tepsCommit({ score: x.value.replace(/\D/g, "").slice(0, 3) });
  else if (x.dataset.teps === "scale" && x.checked && TEPS_SCALES.includes(x.value)) tepsCommit({ scale: x.value });
  else if (x.dataset.teps === "unk") tepsCommit(x.checked ? { unk: true, score: "" } : { unk: false });
});
$("rq-body").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229 || e.target.dataset.teps !== "score") return;
  e.preventDefault();
  tepsCommit({ score: e.target.value.replace(/\D/g, "").slice(0, 3) }); // 키보드는 그대로 두고 바로 센다
});
/** 다시 그린 시트에서 같은 일을 하는 요소(점수 칸·시험·과목 체크·평점 체크·요건 체크·모두 보기) */
function rqFocusSel(a) {
  const d = a.dataset;
  if (d.teps) return d.teps === "scale" ? `[data-teps="scale"][value="${CSS.escape(a.value)}"]` : d.teps === "unk" ? '[data-teps="unk"]' : '[data-teps="score"]';
  if (d.ck) return `[data-ck="${CSS.escape(d.ck)}"]`;
  if (d.turns) return `[data-turns="${CSS.escape(d.turns)}"]`;
  if (d.gpa) return `[data-gpa="${CSS.escape(d.gpa)}"]`;
  if (d.rowok) return `[data-rowok="${CSS.escape(d.rowok)}"]`;
  return d.more ? `[data-more="${CSS.escape(d.more)}"]` : null;
}
async function tepsCommit(patch) {
  if (!gradNow) return;
  const now = gradStore().teps, next = { ...now, ...patch };
  if (patch.scale) next.scale = patch.scale; // 고른 시험은 학번 기본값 대신 그대로 둔다
  else if (!now.scale) next.scale = tepsScaleOf(gradNow.v);
  if (next.score === now.score && next.scale === now.scale && next.unk === now.unk) return;
  setGrad({ teps: next });
  const key = rqKey, body = $("rq-body"), top = body.scrollTop, d = $("rq-sheet"), a = document.activeElement;
  const sel = a && body.contains(a) ? rqFocusSel(a) : null;
  await renderGrad();
  if (!d.open || rqKey !== key || !gradNow || !paintRq(key)) return;
  body.scrollTop = top;
  d.returnTo = (screen === "grad" && $("grad-body").querySelector(`[data-gk="${CSS.escape(`rq:${key}`)}"]`)) || d.returnTo; // 다시 그린 요건 줄로
  const f = sel && body.querySelector(sel);
  if (f) {
    f.focus({ preventScroll: true });
    if (f.dataset.teps === "score") f.setSelectionRange(f.value.length, f.value.length);
  }
  const err = tepsError(next.score, tepsScaleOf(gradNow.v)), head = body.querySelector(".gr-field.is-teps .gr-fh");
  if (err) announce(err, "alert");
  else if (head) announce([".n", ".v", ".c"].map((x) => head.querySelector(x)).filter((x) => x && x.textContent).slice(0, 2).map((x) => x.textContent).join(", "));
}

// ---- 출처 알려 주기 팝업(디자인 192판, 사용자 12/14 '앱 안에서'. 보내는 꼴은 백엔드 update180 docs/feedback.md 2-1절): 앱 안에서 보내기가 켜진 날(fbInApp)부터 확인 필요 시트의
// '출처 알려 주기'가 그 시트를 둔 채 위에 연다. 문서 주소(꼭)와 문서 내용(300자, 비워도 된다). 같이 보내는 것은 머리 메타에 보이는 과정 이름과 요건 줄 이름, 앱 정보뿐이다
// (학번, 규정 판, 성적, 수강한 과목은 넣지 않는다, 법무 12/14). 적던 글은 앱을 닫을 때까지 그 요건에만 남고(기기에 저장하지 않는다) 보내면 지운다.
// 보내는 동안에도 닫을 수 있고 보내기는 이어진다: 팝업이 닫혀 있으면 결과는 스낵바로 알린다. 글은 라이팅과 법무 12/15
const srcAdd = $("src-add"), saUrl = $("sa-url"), saWhat = $("sa-what"), saSend = $("sa-send");
const srcDrafts = new Map(); // 요건 줄(rqKey) → { url, what, busy 보내는 중, shown 스피너가 뜬 때 }
let srcAt = null; // 팝업을 연 요건(rqSrc)
function srcDraft(key) {
  let m = srcDrafts.get(key);
  if (!m) srcDrafts.set(key, m = { url: "", what: "", busy: false, shown: 0 });
  return m;
}
function openSrc(opener) {
  if (!rqSrc) return;
  srcAt = rqSrc;
  const m = srcDraft(srcAt.key), note = $("sa-note");
  $("sa-meta").textContent = `${srcAt.prog} · ${srcAt.row}`;
  if (!note.querySelector("a")) for (const a of privacyLink()) { a.className = "sn"; note.append(a); }
  saUrl.value = m.url;
  saWhat.value = m.what;
  srcError(saUrl, "");
  $("sa-err").hidden = true;
  $("sa-err").textContent = "";
  syncSrc();
  openSheet(srcAdd, opener, { over: true });
  fitArea(saWhat);
}
/** 글자 수(의견 보내기와 같은 셈), 보내기(주소가 비면 꺼진다), 보내는 중(두 칸은 고칠 수 없고 0.5초가 넘으면 스피너) */
function syncSrc() {
  const m = srcDraft(srcAt.key), wait = m.shown > 0;
  $("sa-count").replaceChildren(...charCount(saWhat.value, saWhat.maxLength));
  saUrl.readOnly = saWhat.readOnly = m.busy;
  saSend.disabled = !m.busy && !saUrl.value.trim();
  if (m.busy) saSend.setAttribute("aria-busy", "true"); else saSend.removeAttribute("aria-busy");
  if (!!saSend.querySelector(".spinner") !== wait) saSend.replaceChildren(...(wait ? [h("span", { class: "spinner small", "aria-hidden": "true" }), "보내는 중"] : ["보내기"]));
}
/** 출처를 적는 칸(팝업과 의견 보내기의 주소, 의견 보내기의 학과) 아래 오류 줄. 고치기 시작하면 사라진다 */
function srcError(input, text) {
  const line = $(`${input.id}-err`);
  line.textContent = text;
  line.hidden = !text;
  input.setAttribute("aria-invalid", String(!!text));
}
/** 적은 주소를 보낼 꼴로. 주소가 아니면(메일 주소도) "". https:// 가 없으면 붙이고, 퍼센트로 적힌 한글은 푼다(학교 문서는 파일 이름이 한글인 것이 많아 그대로면 글 한도를 다 쓴다.
 *  옛 한글 부호라 못 푸는 것, 빈칸과 보이지 않는 글자는 주소가 깨지지 않게 그대로 둔다) */
function srcUrl(raw) {
  const v = raw.trim();
  let u;
  try { u = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(v) ? v : `https://${v}`); } catch { return ""; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || !/[^.]\.[^.]/.test(u.hostname)) return "";
  return u.href.replace(/(?:%[89a-f][\da-f])+/gi, (x) => {
    try { const s = decodeURIComponent(x); return /[\s\p{C}]/u.test(s) ? x : s; } catch { return x; }
  });
}
/** 출처로 보낼 글(첫 줄에 주소, 한 줄 비우고 문서 내용)과 보내지 못할 까닭. 글 전체 한도는 의견 보내기와 같다(500자) */
function srcText(rawUrl, rawWhat) {
  const url = srcUrl(rawUrl), what = rawWhat.trim(), text = what ? `${url}\n\n${what}` : url;
  return { text, bad: !url ? "인터넷 주소를 입력해 주세요" : text.length > fbWhat.maxLength ? "주소가 너무 길어요" : "" };
}
/** 결과 스낵바: 요건 시트 안에 뜬다(snackHome). 팝업이 떠 있으면 그 밖은 읽히지 않으니 닫힌 뒤에 */
function srcSay(text) {
  const say = () => { showSnackbar(text); announce(text); };
  if (srcAdd.open) srcAdd.addEventListener("close", say, { once: true }); else say();
}
async function sendSrc() {
  if (!srcAt || srcAdd.closing) return;
  const at = srcAt, m = srcDraft(at.key), ok = (v) => (v.toWellFormed ? v.toWellFormed() : v);
  if (m.busy) return;
  const { text, bad } = srcText(saUrl.value, saWhat.value);
  $("sa-err").hidden = true;
  $("sa-err").textContent = "";
  srcError(saUrl, bad);
  if (bad) { announce(bad, "alert"); saUrl.focus(); return; }
  const here = () => srcAdd.open && !srcAdd.closing && srcAt.key === at.key;
  m.busy = true;
  const timer = setTimeout(() => { m.shown = performance.now(); if (here()) syncSrc(); }, 500);
  syncSrc();
  let fail = null;
  try { await acct.sendFeedback({ kind: "source", title: ok(`[출처] ${at.prog} · ${at.row}`), what: ok(text), app: ok(appInfo()) }); } catch (e) { fail = e || {}; }
  clearTimeout(timer);
  const rest = m.shown && here() ? 200 - (performance.now() - m.shown) : 0; // 한번 뜬 스피너는 200ms 이상
  if (rest > 0) await sleep(rest);
  m.busy = false;
  m.shown = 0;
  if (!fail) {
    srcDrafts.delete(at.key);
    srcSay("출처를 보냈어요");
    if (here()) closeSheet(srcAdd); // 팝업만 닫힌다: 보던 요건 시트 그대로, 초점은 '출처 알려 주기'
    return;
  }
  const why = sendFail(fail, "출처를 보내지 못했어요");
  if (!here()) { srcSay(why); return; }
  syncSrc();
  $("sa-err").textContent = why;
  $("sa-err").hidden = false;
  announce(why, "alert");
  saSend.focus({ preventScroll: true });
  saSend.scrollIntoView({ block: "nearest" }); // 낮은 화면에서 새로 생긴 오류 줄에 밀린 버튼까지
}
saUrl.addEventListener("input", () => { srcDraft(srcAt.key).url = saUrl.value; srcError(saUrl, ""); syncSrc(); });
saUrl.addEventListener("keydown", (e) => { // Enter(화상 키보드의 '다음')는 다음 칸으로
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  saWhat.focus();
});
saWhat.addEventListener("input", () => {
  srcDraft(srcAt.key).what = saWhat.value;
  if (srcUrl(saUrl.value)) srcError(saUrl, ""); // '주소가 너무 길어요'는 글을 줄여도 풀린다
  syncSrc();
  fitArea(saWhat);
});
saSend.addEventListener("click", sendSrc);
window.addEventListener("resize", () => { if (srcAdd.open) fitArea(saWhat); });

/** 다른 곳에서 들은 과목 팝업(새 시간표 팝업 꼴): 과목 이름·학점·이수 구분·학기. 추가는 이름을 넣으면 켜진다 */
const gmSheet = $("gm-add");
function openGm(opener) {
  if (!gradNow) return;
  const { v, cur } = gradNow, terms = [];
  for (let y = Number(String(cur).slice(0, 4)); y >= v.year; y--) for (const s of ["W", "2", "S", "1"]) if (R.termOrder(`${y}-${s}`) <= R.termOrder(cur)) terms.push(`${y}-${s}`);
  $("gm-name").value = "";
  $("gm-credit").replaceChildren(...range(1, 6).map((n) => h("option", { value: String(n), selected: n === 3 }, `${n}학점`)));
  $("gm-cls").replaceChildren(...GM_CLS.map((c) => h("option", { value: c }, c)));
  $("gm-term").replaceChildren(...terms.map((t) => h("option", { value: t }, R.termName(t))));
  $("gm-ok").disabled = true;
  openSheet(gmSheet, opener);
}
$("gm-name").addEventListener("input", () => { $("gm-ok").disabled = !$("gm-name").value.trim(); });
$("gm-name").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229 && !$("gm-ok").disabled) { e.preventDefault(); $("gm-ok").click(); }
});
$("gm-ok").addEventListener("click", () => {
  const name = $("gm-name").value.trim().slice(0, 40);
  if (!name || !SEM_ID.test($("gm-term").value)) return;
  const g = gradStore(), id = `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  setGrad({ manual: [...g.manual, { id, name, credits: Number($("gm-credit").value) || 3, cls: $("gm-cls").value, term: $("gm-term").value }] });
  gmSheet.returnTo = null;
  const gone = new Promise((done) => gmSheet.addEventListener("close", done, { once: true }));
  closeSheet(gmSheet);
  // 시트가 닫힌 뒤에 초점을 준다. 닫히는 0.2초 안에 요건을 다 그리면 단추가 아직 시트 뒤에 막혀 있어 초점을 받지 못하고 화면 맨 위로 간다(QA 12/24)
  Promise.all([renderGrad(), gone]).then(() => { focusTo($("grad-body").querySelector('[data-gk="gm"]')); announce(`${name} 넣었어요`); });
});

/** 수강한 과목의 ×(x): 담은 과목처럼 묻지 않고 빼고 스낵바의 '되돌리기'로 되돌린다(QA 12/25). 초점은 그 자리로 올라온 줄(끝 줄이었으면 앞 줄)의 ×나 선택칸으로, 남은 줄이 없으면 그 학기의 제목이나
 *  다른 곳에서 수강한 과목 넣기로 간다. 되돌리면 보던 학기로 넘겨 되살린 줄의 ×로. patch: 뺀 뒤의 값, back: 되돌릴 값을 주는 함수, shown: 스낵바의 글, said: 읽는 글 */
function gradDrop(x, patch, back, shown, said) {
  const li = x.closest("li"), near = (li.nextElementSibling || li.previousElementSibling)?.querySelector("[data-gk]"), term = x.closest(".gr-slide")?.dataset.term, { gk } = x.dataset;
  const draw = (...keys) => renderGrad().then(() => focusTo(keys.map((k) => k && $("grad-body").querySelector(`[data-gk="${CSS.escape(k)}"]`)).find(Boolean)));
  setGrad(patch);
  draw(near && near.dataset.gk, term && `term:${term}`, "gm").then(() => announce(said, "status", RM_LATE));
  showSnackbar(shown, "되돌리기", () => {
    announce(""); // 바로 되돌리면 아직 읽지 않은 글을 거둔다
    setGrad(back());
    if (term) gradTermAt = term;
    draw(gk);
  });
}

// 탭 안의 누름과 바꿈(다시 그려도 그대로인 바깥 요소에 한 번)
$("grad-body").addEventListener("click", (e) => {
  const el = e.target.closest("[data-rq], [data-rules], [data-next], [data-pre], [data-make], [data-del], [data-gm], [data-go], [data-retry], [data-unck], [data-rmretry], [data-rmgo], [data-rmshare], [data-rmhome]");
  if (!el) return;
  const d = el.dataset;
  if (d.rmshare) { openRmImage(el); return; } // 로드맵 이미지(194판)
  if (d.rmhome) { // 옮긴 과목은 원래 학기로, 바꾼 과목은 원래 과목으로 모두(195판, 221판). 그 줄이 없어지니 초점은 최대 학점 선택칸으로
    const { moves, swaps } = rmStore(), text = "원래대로 바꿨어요";
    rmSay(text, () => rmApply({ moves: {}, swaps: {} }));
    $("rm-cap")?.focus({ preventScroll: true });
    showSnackbar(text, "되돌리기", () => { rmSay("", () => rmApply({ moves, swaps })); $("grad-body").querySelector('[data-gk="rmhome"]')?.focus({ preventScroll: true }); });
    return;
  }
  if (d.rmgo) { // 이 목표로 바꾸기(183판): 목표를 그 학기로 바꿔 다시 짜면 띠가 사라지니 초점은 졸업 목표 선택칸으로
    store.set(ROADMAP, { ...rmStore(), to: d.rmgo });
    const sel = $("rm-goal");
    if (sel) sel.value = d.rmgo;
    rmSay("", rmRepaint);
    sel?.focus({ preventScroll: true });
    return;
  }
  if (d.rmretry) { // 로드맵을 짜지 못했어요 → 다시 시도: 그 자리를 비우고 다시 받는다(초점은 빈 자리 앞 조건 카드의 마지막 선택칸)
    const w = rmSlot();
    if (w) { w.replaceChildren(); $("rm-cap")?.focus({ preventScroll: true }); rmLoad(); }
    return;
  }
  if (d.unck) { // 체크한 과목 풀기. 여러 학기 체크한 과목은 모두 푼다
    const { view, same } = gradNow, c = view.ticked.find((x) => x.code === d.unck) || view.ticked.find((x) => R.plainCode(x.code) === d.unck) || { code: d.unck };
    const was = gradStore().checks, checks = R.tickSemesters(was, c, 0, { view, same }), back = ckBack(was, checks);
    if (Object.keys(checks).length < Object.keys(was).length) gradDrop(el, { checks }, () => ({ checks: back(gradStore().checks) }), "체크를 풀었어요", `${c.name || c.code} 체크를 풀었어요`);
    return;
  }
  if (d.rq) openRq(d.rq, el);
  else if (d.rules) openRq(`${d.rules}|${RULES_ROW}`, el);
  else if (d.gm) openGm(el);
  else if (d.retry) renderGrad();
  else if (d.go === "dept") go("dept");
  else if (d.go === "sources") { e.preventDefault(); go("page", { page: "sources" }); }
  else if (d.del) { // 다른 곳에서 수강한 과목 빼기
    const { manual } = gradStore(), i = manual.findIndex((x) => x.id === d.del), m = manual[i];
    const back = () => { const now = gradStore().manual.filter((x) => x.id !== m.id); now.splice(i, 0, m); return { manual: now }; };
    if (m) gradDrop(el, { manual: manual.filter((x) => x !== m) }, back, "과목을 뺐어요", `${m.name} 뺐어요`);
  } else if (d.pre) previewExplore(d.pre); // 작년 편람으로 짜기: 남은 요건 과목을 담은 동선 탐색 입력 화면으로
  else if (d.make || d.next) gradToTt(d.make || d.next, !!d.next); // 다음 학기 추천이면 과목 추가를 연다(검색창이 비어 남은 요건 과목)
});
/** 시간표 탭의 그 학기, 그 학기의 대표 시간표(없으면 빈 시간표 1). add: 과목 추가까지 연다 */
function gradToTt(sem, add) {
  keepSem(sem);
  const prim = T.parseList(store.get(semKey(T.STORE_KEYS.list, sem), []), sem).find((x) => x.primary && !x._newer);
  if (prim) store.set(semKey(T.STORE_KEYS.current, sem), prim.id);
  goMine(() => {
    const then = () => { if (add && mine.sem === sem) openAdd(); };
    if (state.semester === sem && (state.loaded || state.loading)) { readMine(sem); renderMine(); then(); return; }
    switchSemester(sem).then(then, then);
  });
}
$("grad-body").addEventListener("change", (e) => {
  const el = e.target, d = el.dataset;
  if (el.name === "gr-view") setGrad({ view: el.value });
  else if (d.mark) { // 수강한 과목의 선택칸 하나: 성적 또는 드랍(드랍하면 성적은 지운다)
    const g0 = gradStore(), dropped = { ...g0.dropped }, grades = { ...g0.grades };
    if (el.value === "drop") { dropped[d.mark] = true; delete grades[d.mark]; }
    else { delete dropped[d.mark]; if (GRADE_OPTS.includes(el.value)) grades[d.mark] = el.value; else delete grades[d.mark]; }
    setGrad({ dropped, grades });
    // 대표 시간표가 없는 학기의 장(성적이나 드랍을 넣은 과목으로 만든 장)에서 '성적'으로 비우면 그 줄이 빠진다: 초점은 다음 줄 선택칸, 없으면 장 제목
    // (디자인 180판, ui172 확인 ④. 마지막 줄이면 그 장은 '대표 시간표가 없어요')
    const term = d.mark.slice(0, d.mark.indexOf("|"));
    if (gradNow && gradNow.prim.get(term) === false && el.value !== "drop" && !GRADE_OPTS.includes(el.value)) {
      const li = el.closest("li"), rows = li ? [...li.parentElement.children] : [];
      const next = rows.slice(rows.indexOf(li) + 1).map((x) => x.querySelector("select[data-mark]")).find(Boolean);
      const gk = next ? next.dataset.gk : `term:${term}`;
      renderGrad().then(() => $("grad-body").querySelector(`[data-gk="${CSS.escape(gk)}"]`)?.focus({ preventScroll: true }));
      return;
    }
  } else if (d.deg) { // 대학원 과목의 '졸업 학점에 포함'
    el.focus({ preventScroll: true }); // 사파리는 누른 칸에 초점을 주지 않는다: 줘야 다시 그린 칸으로 옮겨 가고(renderGrad 의 had) VoiceOver 가 자리를 잃지 않는다
    setGrad({ bachelor: { ...gradStore().bachelor, [d.deg]: el.checked } });
  } else if (d.ver) setGrad({ versions: { ...gradStore().versions, [d.ver]: el.value } });
  else if (d.target) setGrad({ target: Number(el.value) });
  else if (d.rm) { // 로드맵 조건(179판): 이 기기에만 두고 바로 다시 짠다(조건 카드는 그대로라 초점과 스크롤 자리가 그대로, 넣은 과목 수가 바뀌면 읽어 준다)
    const s = rmStore();
    store.set(ROADMAP, d.rm === "to" ? { ...s, to: el.value } : { ...s, max: Number(el.value) });
    rmRepaint();
    return;
  } else return;
  renderGrad();
});

// ---------------------------------------------------------------- 폰 알림(스토어 앱)
// 디자인 129판(Notifications, 11/14 사용자 "편람은 켜두고, 나머지는 그대로"). 앱 연결 update109(아이폰은 update207) TTW_APP.notify(state·request·settings·set, LEADS): 켜고 끈 값은
// 앱 안(기기)에 있고 화면은 state 로 읽어 그린다. 학과·학번과 같이(deptOn) 정보 첫 카드 '내 학과·학번' 아래 '알림' › 과 하위 화면 '알림'.
// 처음은 수업 꺼짐·편람 켜짐·출발 10분 전(앱 연결이 정한다). 권한(안드로이드 13 이상, 아이폰)은 앱을 켤 때·학과와 학번 화면에서 묻지 않고, 과목이 든 내 시간표가 시트·팝업 없이
// 처음 보일 때 한 번(notifyAsked), 그전에 스위치를 켜면 그때. 웹에는 없고, 앱 연결에 notify 가 없는 앱(알림이 들어가기 전의 판)에서도 줄과 화면을 숨긴다
const notifyApi = () => (IN_APP && window.TTW_APP && window.TTW_APP.notify) || null;
const notifyOn = () => deptOn() && !!notifyApi();
const NT_LEADS = [[0, "출발할 때"], [5, "출발 5분 전"], [10, "출발 10분 전"], [15, "출발 15분 전"], [30, "출발 30분 전"]];
let ntState = null; // 앱 연결이 준 마지막 state
// 알림 화면의 아래 한 줄: index.html 에는 안드로이드의 글이 있다(알람이 몇 분 어긋난다). 아이폰은 앱을 열 때와 시스템이 앱을 깨울 때만 수업 알림을 몇 주치씩 다시 걸고 편람을 본다
if (SHELL === "ios") $("notify-foot").textContent = "앱을 오래 안 열면 알림이 늦거나 안 올 수 있어요";
/** 앱 연결에게 지금 값을 묻는다(못 받으면 마지막 값) */
async function ntRefresh() {
  const api = notifyApi();
  const st = api ? await api.state().catch(() => null) : null;
  if (st) ntState = st;
  return ntState;
}
const ntChannelOff = (st, k) => !!(st.channels && st.channels[k] === false); // 폰 설정에서 그 채널만 껐다
/** 그 알림이 지금 오는가. 권한이 없으면(꺼졌거나, 아직 묻지 않았거나, 한 번 거절해 폰이 다시 물을 수 있거나) 켠 값이 남아 있어도 꺼진 모양이다 */
const ntOn = (st, k) => st.permission === "granted" && !!st[`${k}On`] && !ntChannelOff(st, k);
/** 정보의 '알림' 값: '수업, 편람', '수업', '편람', '꺼짐'(권한이 없어도 꺼짐) */
function ntValue(st) {
  if (!st) return "";
  const c = ntOn(st, "class"), b = ntOn(st, "book");
  return c && b ? "수업, 편람" : c ? "수업" : b ? "편람" : "꺼짐";
}
function paintNotifyValue() {
  const v = document.querySelector('[data-info="notify"] .v');
  if (v) v.textContent = ntValue(ntState);
}
/** 알림 화면: 권한이 꺼졌으면 맨 위 '폰 알림 권한 꺼짐 ↗'(폰 설정)과 막힌 스위치 둘, 아니면 수업 알림(켜면 알림 시각 줄)·편람 알림 카드와 아래 한 줄.
 *  안드로이드 12 이상(백엔드 update212)은 state 의 exact 로 폰 설정의 '알람 및 리마인더'가 켜졌는지도 준다. 꺼져 있으면 앱을 며칠 안 연 폰에서 수업 알림이 빠질 수 있어서, 켜러 가는 줄
 *  '제때 알리기 꺼짐 ↗'과 그 카드 바로 아래 글을 둔다(디자인 208판). 켜져 있으면 제때 온다. 그래서 exact 가 있으면 맨 아래 한 줄은 없다.
 *  갤럭시(백엔드 update255)는 state 의 sleep 이 true 다: 16일쯤 안 연 앱은 갤럭시가 재워서 다시 열 때까지 알림이 안 온다. 배터리 설정의 '절전 예외 앱' 목록을 여는 줄 '절전 예외 앱에 넣기 ↗'를
 *  그 카드 맨 아래에 둔다(디자인 219판). 목록에 넣었는지는 앱이 알 수 없어서 값이 없고, 넣은 뒤에도 남는다. 이 화면의 설명은 하나다(why): 카드 아래에 글이 있으면 맨 아래 한 줄은 없다 */
function renderNotify() {
  paintNotify();
  ntRefresh().then(() => { if (screen === "notify") paintNotify(); });
}
function paintNotify() {
  const st = ntState, box = $("notify-list");
  if (!st) { $("notify-foot").hidden = true; box.replaceChildren(); return; }
  const denied = st.permission === "denied", classOn = ntOn(st, "class"), bookOn = ntOn(st, "book"), exactOff = classOn && st.exact === false, sleep = classOn && st.sleep === true;
  const why = exactOff && sleep ? "둘 다 해 두어야 앱을 오래 안 열어도 제때 와요" : exactOff ? "제때 알리기를 켜야 앱을 며칠 안 열어도 제때 와요" : sleep ? "절전 예외 앱에 넣어야 앱을 오래 안 열어도 와요" : "";
  $("notify-foot").hidden = denied || !!why || typeof st.exact === "boolean";
  const had = box.contains(document.activeElement) ? document.activeElement.dataset.nt : null, ring = !!had && document.activeElement.matches(":focus-visible");
  const card = (...rows) => h("div", { class: "card info-list" }, h("ul", { class: "list" }, rows.filter(Boolean).map((r) => h("li", {}, r)))); // 없는 줄(알림 시각)은 구분선도 남기지 않는다
  const sw = (k, title, meta, on) => h("label", { class: "info-row switch-row" },
    h("span", { class: "sw-body", "aria-hidden": "true" }, h("span", { class: "sw-t", id: `nt-t-${k}` }, title), h("span", { class: "sw-m", id: `nt-m-${k}` }, meta)),
    h("input", { type: "checkbox", role: "switch", class: "switch", "aria-labelledby": `nt-t-${k}`, "aria-describedby": `nt-m-${k}`, checked: on, disabled: denied, "data-nt": k }));
  const out = (k, title, v, more) => h("a", { class: "info-row", href: `#notify-${k}`, "data-nt": k, "aria-label": `${v ? `${title} ${v}` : title}, 폰 설정 열기`, ...more }, // 폰 설정에서 하는 것
    h("span", {}, title), v ? h("span", { class: "v" }, v) : null, icon(I.out, 20));
  const lead = NT_LEADS.find(([m]) => m === st.lead) || NT_LEADS[2];
  const cards = [], said = { "aria-describedby": "nt-why" };
  if (denied) cards.push(card(out("settings", "폰 알림 권한", "꺼짐")));
  cards.push(card(sw("class", "수업 알림", "대표 시간표의 수업", classOn),
    classOn ? h("div", { class: "info-row pick-row" }, h("span", { id: "nt-t-lead", "aria-hidden": "true" }, "알림 시각"), h("span", { class: "info-pick" }, h("span", { "aria-hidden": "true" }, lead[1]), icon(I.down, 20),
      h("select", { "aria-labelledby": "nt-t-lead", "data-nt": "lead" }, NT_LEADS.map(([m, t]) => h("option", { value: String(m), selected: m === lead[0] }, t))))) : null,
    exactOff ? out("exact", "제때 알리기", "꺼짐", said) : null, sleep ? out("sleep", "절전 예외 앱에 넣기", "", said) : null));
  if (why) cards.push(h("p", { class: "info-foot", id: "nt-why" }, why));
  cards.push(card(sw("book", "편람 알림", "담은 과목 바뀜, 새 학기 수강편람", bookOn)));
  box.replaceChildren(...cards);
  if (!had) return;
  // 초점은 있던 줄로. 폰 설정에서 켜거나 꺼서 그 줄이 없어졌으면 같은 카드의 윗줄로, 켜다가 두 번째로 거절해서 스위치가 막혔으면 맨 위 줄로.
  // 테두리는 있었을 때만 그린다: 크롬은 선택칸(알림 시각)이면 손가락으로 왔어도 그린다
  const rows = ["sleep", "exact", "lead", "class"], at = rows.indexOf(had);
  [...(at < 0 ? [had] : rows.slice(at)), "settings"].map((k) => box.querySelector(`[data-nt="${k}"]:not(:disabled)`)).find(Boolean)?.focus({ preventScroll: true, focusVisible: ring });
}
/** 바꾼 값을 앱 연결에 넘기고 그 답으로 다시 그린다. 켜는데 폰이 물을 수 있으면(prompt) 먼저 폰이 묻는다(거절하면 꺼진 모양으로 돌아가고 고른 값은 둔다: 권한을 켜면 전에 켠 대로) */
async function ntSet(patch, asking) {
  const api = notifyApi();
  if (!api) return;
  if (asking && ntState && ntState.permission === "prompt") {
    store.set("notifyAsked", true);
    const st = await api.request().catch(() => null);
    if (st) ntState = st;
  }
  const st = await api.set(patch).catch(() => null);
  if (st) ntState = st;
  if (screen === "notify") paintNotify();
  paintNotifyValue();
}
$("notify-list").addEventListener("change", (e) => {
  const el = e.target, k = el.dataset.nt, api = notifyApi();
  if (!api || !ntState) return;
  if (k === "lead") { ntSet({ lead: Number(el.value) }); return; }
  if (k !== "class" && k !== "book") return;
  if (ntChannelOff(ntState, k)) { el.checked = false; api.settings(k); return; } // 폰 설정에서 그 채널만 껐다: 줄은 꺼진 모양, 누르면 그 채널의 폰 설정(옛 앱은 앱 전체의 알림 설정)
  ntSet(k === "class" ? { classOn: el.checked } : { bookOn: el.checked }, el.checked);
});
$("notify-list").addEventListener("click", (e) => {
  const a = e.target.closest("a[data-nt]"); // 폰 알림 권한, 제때 알리기, 절전 예외 앱에 넣기
  if (!a) return;
  e.preventDefault();
  const api = notifyApi(), k = a.dataset.nt;
  if (api) api.settings(k === "exact" || k === "sleep" ? k : undefined);
});
// 폰 설정에서 돌아오면(권한·채널을 바꿨을 수 있다) 다시 읽는다
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || !notifyOn()) return;
  if (screen === "notify") renderNotify();
  else if (screen === "info") ntRefresh().then(paintNotifyValue);
});
/** 권한을 묻는 때(129판): 과목이 든 내 시간표가 시트·팝업 없이 처음 보일 때 한 번. 켤 때 뜨는 묻는 팝업(테마)과 겹치지 않게 조금 뒤에 다시 보고 묻는다 */
let ntAskTimer = 0, ntAsking = false; // ntAsking: 폰이 묻는 창이 앱 위에 떠 있다
/** 켤 때 알림의 마지막(launchNotices): 아직 안 물었고 과목이 든 내 시간표가 보인다 */
const notifyDue = () => notifyOn() && !store.get("notifyAsked", false) && screen === "mine" && curTt().items.some((it) => !it.custom);
function maybeAskNotify() {
  if (ntAskTimer || !notifyOn() || store.get("notifyAsked", false)) return;
  // 켤 때 알림의 차례(177판): 처음 화면이 끝나고 앞의 알림(launchAhead)을 다 닫은 뒤. 그 전이면 마지막 것을 닫을 때 launchNotices 가 다시 부른다
  const ready = () => screen === "mine" && !linkBusy && !document.querySelector("dialog[open]") && curTt().items.some((it) => !it.custom) && !launchAhead();
  if (!ready()) return;
  ntAskTimer = setTimeout(async () => {
    ntAskTimer = 0;
    if (!ready() || store.get("notifyAsked", false)) return;
    store.set("notifyAsked", true);
    const api = notifyApi(), st = await ntRefresh();
    if (api && st && st.permission === "prompt" && (st.classOn || st.bookOn) && ready()) openSheet($("nt-ask")); // 초점은 닫으면 원래 자리로
  }, 1200);
}
// 묻는 팝업 '폰 알림'(134판, 법무 11/15)의 [계속]: 닫고 폰이 묻는다. 뒤로 가기·Esc 로 닫으면 묻지 않는다(알림 화면에서 켜면 그때 묻는다)
$("nt-ask-ok").addEventListener("click", async () => {
  closeSheet($("nt-ask"));
  const api = notifyApi();
  if (!api) return;
  ntAsking = true;
  const after = await api.request().catch(() => null);
  ntAsking = false;
  if (after) ntState = after;
});
// 아이폰에서는 [계속]으로만 닫힌다(디자인 206판): 폰이 묻는 창 앞에 두는 화면에 취소하거나 닫는 길을 두지 말라는 애플 지침(Human Interface Guidelines 'Privacy')
if (SHELL === "ios") {
  $("nt-ask").setAttribute("closedby", "none"); // 바깥 누르기(wireSheet)
  $("nt-ask").addEventListener("cancel", (e) => e.preventDefault()); // Esc
}

// ---------------------------------------------------------------- 로그인·기기 간 동기화(백엔드 update110·111 account.js, 레포 docs/account.md, 디자인 130판 Account)
// 사용자 11/14 "로그인이랑 친구 시간표도 지금 작업 시작하라고"(16일 데모데이), 130판 시안 02 "그대로". 정보 첫 카드 맨 위 '계정'(값 로그인한 메일) › 계정 하위 화면.
// 처리방침 11/15 판(계정과 친구 절)·이용 규칙·계정 삭제 안내 페이지와 같은 푸시로 모두에게 연다(날짜 막기 ACCOUNT_FROM, 백엔드 update116. 사용자 11/15 '구현한 기능 싹 다
// 릴리즈', 법무 11/15).
// 설정 값(firebase-config.js)이 없는 배포는 언제나 숨는다.
// Firebase SDK 는 account.js 가 로그인을 켤 때만 받는다. 기기 자료가 먼저다: 로그인돼 있으면 로그인할 때·켤 때·시간표를 고친 뒤(3초쯤 모아)·앱으로 돌아올 때(맞춘 지 15초가 넘었으면)
// 맞추고(account.sync), 보는 학기의 목록이 바뀌었으면 다시 그린다. 처음 켤 때 로그인을 묻지 않는다(로그인은 정보의 계정과 친구 화면에서만)
let acct = null, acctP = null, acctOff = null;
let acctUser; // undefined: 아직 모름, null: 로그인 안 함, { uid, email, name, school, way('google' | 'apple') }
// 관리자 화면(백엔드 update140, 사용자 11/18 '웹에서 내 구글계정으로 로그인한 상황이면 개발자 화면으로 진입하는 버튼을 띄우고, 비밀번호를 입력했을 때만'):
// 웹에서 관리자 문서가 있는 계정이면 계정 화면에 '관리자 화면' 줄. 화면·잠금·서버 일은 js/admin.js·admin-core.js(앱 묶음에 없다), 지키는 것은 서버 규칙
let acctAdmin = false, acctAdminFor = ""; // 관리자인지와 물어본 계정(uid). 계정 화면을 열 때 한 번만 묻는다(켤 때마다 물으면 웹에서 읽기가 하나씩 는다, update200)
let adminMod = null;
async function openAdmin(opener) {
  try {
    adminMod = adminMod || await import("./admin.js");
  } catch {
    showSnackbar("관리자 화면을 열지 못했어요", "다시 시도", () => openAdmin(opener));
    return;
  }
  adminMod.open(devApi(), opener);
}
const ACCOUNT_FROM = "2026-11-15"; // 한국 시각 날짜. 처리방침 11/15 판·이용 규칙·계정 삭제 안내가 시행되는 날(백엔드 update116, 프론트엔드 11/15: 페이지와 한 푸시). 날을 넘겨 올리면 그날로
const acctSync = { busy: false, again: false, at: 0, failed: "" }; // again: 맞추는 동안 또 맞추자고 했다
// 처음 설치한 사람처럼 보기(SIM)의 로그인 모듈: 늘 로그아웃한 꼴. 로그인은 '지금은 로그인을 쓸 수 없어요'(NO_CONFIG), 맞추기는 하지 않는다
const SIM_ACCOUNT = Object.freeze({
  available: () => true,
  onUser: (cb) => { setTimeout(() => cb(null), 0); return () => {}; },
  signIn: async () => { const e = new Error("sim"); e.code = "NO_CONFIG"; throw e; },
  signOut: async () => {}, deleteAccount: async () => {}, sync: async () => ({ changed: [] }), forget: () => {},
  useSignUp: () => {}, get CONSENT_FROM() { return TERMS_AT; }, // 처음 설치한 사람이 보는 로그인 카드(시행일부터 Google 버튼만, 175판)
});
const accountMod = () => (acctP ||= (SIM ? Promise.resolve(SIM_ACCOUNT) : import("./account.js")).then((m) => (acct = m)).catch((e) => { acctP = null; throw e; }));
const accountWanted = () => kstToday() >= ACCOUNT_FROM;
const accountOn = () => !!acct && acct.available() && accountWanted();
// 가입 단계(디자인 175·177판, 사용자 12/1 '동의하는 거 받는 거는 회원가입 할 때만 받으면 되는 거잖아', 법무 12/1·12/2, 백엔드 update163·173): 처리방침과 이용약관
// 그다음 판 시행일부터 로그인 카드는 Google 버튼만이고, 처음 만드는 계정이면 Google 로그인 뒤 같은 카드가 가입 단계로 바뀐다. 켜는 날은 account.js 의 CONSENT_FROM
// (한국 날짜. 법무 12/2: 가입 화면은 동의 기록, 가입 정리 작업 SINCE 와 같은 날. 백엔드가 날을 미루면 화면도 같이 미뤄진다). 그 전에는 지금처럼 로그인할 때마다 확인 둘
const signUpOn = () => !!acct && typeof acct.useSignUp === "function" && typeof acct.CONSENT_FROM === "string" && kstToday() >= acct.CONSENT_FROM;
// 가입할 때 남기는 동의 기록(finishSignUp 의 terms)은 그날 시행 중인 이용약관의 시행일이다. 날짜를 여기 적어 두면 새 판을 올리고 시행일 전에 가입한 사람이나, 시행된 뒤에도 옛 앱을
// 쓰는 사람의 기록이 틀려서 판 자료에서 고른다(백엔드 12/17). TERMS_AT 은 그 자료를 못 받았을 때의 날이다(앱에 적힌 판 POLICY_BUILTIN 은 더 앞선 11/30 이다). 이미 시행된 판의 날만 적는다
const TERMS_AT = "2026-12-10";
const termsNow = () => { const p = policyNow("terms"); return p && p.next > TERMS_AT ? p.next : TERMS_AT; };
let acctJoin = null; // 가입 단계: { user, screen(카드를 보인 화면, 아직이면 null) }. 가입하기 전에는 acctUser 가 null 이라 맞추기와 친구는 쉰다
let acctSeen = null; // Google 창이 끝나기 전에 온 로그인 사용자(새 계정인지 안 뒤에 붙인다)
let joinBusy = false, joinCancelP = null;
let joinWay = "google"; // 가입 단계로 온 로그인: 취소하면 초점은 그 버튼으로(아이폰 앱은 버튼이 둘이다)
// 졸업 요건 정보 동기화(디자인 178·181판, 사용자 12/2 '성적도 동기화해야지 고치자', 법무 12/2·12/3, 백엔드 update168·169·172·173): 켜는 날은 account.js 의
// GRAD_SYNC_FROM(처리방침 그다음 판 시행일, 한국 날짜). 그 전에는 묻기, 스위치, 끔 표시가 모두 없고 이 기기에만 고지도 그대로다
const gradSyncOn = () => !!acct && typeof acct.setGradSync === "function" && typeof acct.GRAD_SYNC_FROM === "string" && kstToday() >= acct.GRAD_SYNC_FROM;
let gradChoice = null, gradChoiceFor = ""; // 이 기기에서 고른 값('sync' | 'local' | null)과 그 계정(uid). account.js gradSyncChoice 를 받아 둔다
/** 이 기기가 졸업 요건 정보를 맞추는 중: 이 기기에만 고지를 두지 않는다(법무 12/2) */
const gradSyncing = () => gradSyncOn() && !!acctUser && gradChoiceFor === acctUser.uid && gradChoice === "sync";
// 로그인·로그아웃·계정 삭제 실패 스낵바(132판). CANCELLED(사용자가 계정 고르기를 닫음)는 알리지 않는다
const ACCT_ERR = { OFFLINE: "인터넷에 연결되지 않았어요", NO_ACCOUNT: "이 기기에서 Google 계정을 사용할 수 없어요", APP_LOGIN: "앱을 업데이트해 주세요", NO_CONFIG: "지금은 로그인을 쓸 수 없어요" };
const acctError = (e, what = "로그인하지 못했어요") => ACCT_ERR[e && e.code] || what;
const SCHOOL_TAG = "학교 계정(snu.ac.kr)"; // 법무 11/11 ①: '재학생'·'인증'·학교 로고 없이 사실대로(졸업생·교직원 계정도 snu.ac.kr)
// Google 로그인 브랜드 지침의 G 로고(Google 이 주는 파일: developers.google.com 의 signin-assets.zip 버튼 그림에서 배경만 걷었다. 색·모양은 그대로)
const GOOGLE_G = "icons/google-g.svg";
// 아이폰 앱의 로그인(디자인 206판, 글은 라이팅과 법무 12/17, 백엔드 update209): Google 로그인을 두는 아이폰 앱은 메일 주소를 숨길 수 있는 로그인도 함께 두어야 해서
// (App Store 심사 지침 4.8) Apple 로그인을 더했다. account.loginWays() 에 apple 이 있을 때만이고 웹과 안드로이드는 Google 하나다. 둘은 서로 다른 계정이고 합칠 수 없어서,
// 쓸 수 있는 곳을 버튼마다 바로 아래에 적는다. Apple 로고는 아이폰 앱을 지을 때만 받아 넣는다: 로그인 버튼 안에만 쓰고 파일을 따로 나눠 주지 않는 것이 허락의 조건이라
// 레포에는 파일도, 그 모양을 옮긴 코드도 두지 않는다(법무 12/17)
const LOGIN_BTN = {
  google: { cls: "g-btn", logo: { src: GOOGLE_G, alt: "", width: "20", height: "20" }, text: "Google 계정으로 계속", where: "다른 기기와 웹에서도 쓸 수 있어요" },
  apple: { cls: "a-btn", logo: { src: "icons/apple-logo.svg", alt: "" }, text: "Apple로 계속하기", where: "아이폰 앱에서만 쓸 수 있어요" },
};
/** 이 기기에서 쓸 수 있는 로그인을 버튼을 두는 차례로. 아이폰 앱은 Apple 이 위고 그 밖에는 Google 이 위다(디자인 207판, 사용자 12/17 '안드에서는 구글이 위로, IOS계열에서는 애플이 위로') */
const loginWays = () => {
  const can = acct && typeof acct.loginWays === "function" ? acct.loginWays() : ["google"];
  return (SHELL === "ios" ? ["apple", "google"] : ["google", "apple"]).filter((way) => can.includes(way));
};
const isApple = (u) => !!u && u.way === "apple";
/** 계정을 가리키는 글: 로그인한 메일. Apple 계정은 이메일을 받지 않아서 'Apple 계정' */
const acctName = (u) => (isApple(u) ? "Apple 계정" : (u && u.email) || "");
// account.sync 가 쓰는 기기 저장소('ttw.' 를 뗀 열쇠)
const syncStore = {
  get: (k) => store.get(k, null), set: (k, v) => store.set(k, v), remove: (k) => store.del(k),
  keys: () => { try { return Object.keys(localStorage).filter((k) => k.startsWith("ttw.")).map((k) => k.slice(4)); } catch { return []; } },
};
/** 계정을 켠다(켤 때). 로그인 상태를 지켜보고 로그인되면 맞춘다 */
let acctModFailed = false; // 로그인 모듈(account.js)을 받지 못했다: 친구 탭에 다시 시도
async function startAccount() {
  try { await accountMod(); acctModFailed = false; } catch {
    acctModFailed = true;
    if (screen === "friends") paintFriends();
    afterLogin(); // 로그인 처음 화면이면 다음으로(다음에 켤 때 다시 묻는다)
    return;
  }
  if (!accountOn()) { // 로그인 설정이 없는 배포: 로그인 처음 화면이면 다음으로, 친구 탭이면 쓸 수 없다고
    afterLogin();
    if (screen === "friends") paintFriends();
  }
  if (!accountOn() || acctOff) return;
  paintFriendTab();
  if (acct.onSyncStatus) acct.onSyncStatus(() => paintAccountSync()); // 동기화 줄(update112): 바뀔 때마다 다시 쓴다
  if (signUpOn()) acct.useSignUp(true); // 가입 단계를 쓴다(update163: 켜야 가입을 마치기 전의 쓰기가 막힌다)
  if (screen === "login") renderLogin(); // 모듈이 왔다: 시행일 뒤면 Google 버튼만인 카드로
  acctOff = acct.onUser((u) => {
    if (u && signingIn && signUpOn()) { acctSeen = u; return; } // Google 창이 끝나기 전: 새 계정인지(signIn 의 isNew) 안 뒤에 붙인다
    if (u && signUpOn() && typeof acct.signUpPending === "function" && !(acctUser && acctUser.uid === u.uid) && !(acctJoin && acctJoin.user.uid === u.uid)) {
      // 켤 때 로그인돼 있던 계정: 가입을 마치지 않았으면(앱을 끝내 그 자리에서 계정을 지우지 못함) 처음 화면 자리에 가입 단계를 먼저(177판, update163 ④).
      // 연결이 없어 모르면 false 라 로그인 뒤로 가고, 맞추기가 JOINING 을 받으면 그때 띄운다. 이 기기에서 맞춘 적이 있는 계정은 서버에 묻지 않는다(update200)
      acct.signUpPending(syncStore).then((p) => (p ? acctJoinStart(u, "launch") : acctSet(u)), () => acctSet(u));
      return;
    }
    acctSet(u);
  });
  if (screen === "info") renderInfo();
  cutCheck();
}
/** 로그인 사용자가 바뀌었다(onUser, 가입을 마쳤을 때). said: 로그인 처음 화면에서 다음으로 갈 때의 스낵바 */
function acctSet(u, said = "로그인했어요") {
  if (u && acctJoin && acctJoin.user.uid === u.uid) return; // 가입 단계의 계정: 가입하기 전에는 로그인 뒤로 가지 않는다
  if (!u) acctJoin = null; // 로그아웃됐다(취소, 떠남)
  else store.del(APPLE_CUT); // 다시 로그인했다: 못 본 연결 해제 알림은 지운다
  const was = acctUser ? acctUser.uid : null;
  acctUser = u;
  if (!u || u.uid !== frFor) { fr = null; frForget(); } // 다른 사람이 됐다: 친구 목록과 들고 있던 친구 시간표를 비운다
  if (!u || u.uid !== rsFor) rsPut(null); // 이용 제한도
  if (!u || u.uid !== gradChoiceFor) { gradChoice = null; gradChoiceFor = ""; }
  if (!u || u.uid !== acctAdminFor) { acctAdmin = false; acctAdminFor = ""; }
  frShareCheck();
  paintAccountValue();
  paintFriendTab();
  if (screen === "account") renderAccount();
  if (screen === "friends") renderFriends();
  if (screen === "info") renderInfo(); // 계정 카드의 계정 삭제 줄(134판)
  if (u && screen === "login") { store.set(LOGIN_ASKED, true); afterLogin(); acctSaid(said); } // 로그인 처음 화면에서 로그인했다: 다음으로
  else if (screen === "login") renderLogin(); // 로그인 모듈이 왔다(구글 단추가 바로 일한다)
  if (u && u.uid !== was) {
    gradChoiceLoad();
    syncTwice();
    if (screen !== "friends") frNews(); // 친구 기능을 켰는지(숨기기 줄)·받은 요청(빨간 점)도 받아 둔다(친구 화면은 renderFriends 가 받는다)
  }
  if (was && !u) gradNotesPaint(); // 로그아웃: 이 기기에만 고지가 다시 보인다
  rsCheck(); // 이용 제한: 카드는 친구 화면과 계정 화면에, 켤 때 팝업은 어느 탭에서나(210·212판)
}
let syncTimer = 0;
/** 시간표를 고쳤다: 로그인돼 있으면 3초쯤 모아 맞춘다(서버를 덜 쓰게, 백엔드 update200). 화면을 떠나거나 로그아웃할 때는 모으던 것을 바로 맞춘다.
 *  고칠 때마다 다시 세니 길게 잡지 않는다: 길면 이어서 고치는 동안 하나도 안 올라가고, 그때 다른 기기에서 같은 시간표를 고치면 여기서 고친 것이 모두 사라진다(10초일 때 QA 가 찾음, 12/18) */
function syncSoon(ms = 3e3) {
  if (!acctUser) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncNow, ms);
  paintAccountSync();
}
let syncMore = 0, syncOwed = false; // 한 번 더 맞추기를 기다리는 중 / 5초가 됐을 때 화면이 숨어 있어서 돌아오면 한다
/** 로그인할 때와 켤 때, 맞춘 지 1분이 넘어 돌아왔을 때: 지금 맞추고 5초 뒤에 한 번 더 맞춘다. 다른 기기에서 방금 고친 것은 그 기기가 3초쯤 모았다 올려서(syncSoon) 처음에는 아직
 *  서버에 없을 수 있다(QA 12/17: 컴퓨터에서 고치고 4~7초 뒤에 폰을 열면 옛 시간표가 그대로 있었다). 바뀐 것이 없으면 읽기 하나다. 이 기기에서 고친 것을 모으는 중이면 올릴 때 맞추므로 하지 않는다 */
function syncTwice() {
  syncNow();
  clearTimeout(syncMore);
  syncOwed = false;
  syncMore = setTimeout(() => {
    syncOwed = document.hidden;
    if (!syncOwed && !syncTimer) syncNow();
  }, 5e3);
}
/** 졸업 요건 정보(성적, TEPS, 학과와 학번 등)를 고쳤다: 이 기기가 맞추는 중이면 조금 모아 맞춘다(백엔드 update168 ①) */
function gradSyncSoon() {
  if (gradSyncing()) syncSoon();
}
async function syncNow() {
  if (!acctUser || !acct) return;
  clearTimeout(syncTimer);
  syncTimer = 0;
  if (acctSync.busy) { acctSync.again = true; return; } // 끝나면 바로 한 번 더
  acctSync.busy = true;
  paintAccountSync();
  let ask = false, joining = null;
  try {
    const blank = semBlank(), r = await acct.sync(syncStore);
    acctSync.at = Date.now();
    acctSync.failed = "";
    const sem = blank && r.changed.length ? semArrived() : state.semester;
    if (sem !== state.semester) switchSemester(sem); // 빈 기기: 받은 것을 그리기 전에 옮긴다(보던 학기의 것이 먼저 보였다 바뀌지 않게)
    else if (r.changed.includes(mine.sem)) { // 다른 기기에서 고친 것이 왔다
      rereadMine();
      if (mineShown()) renderMine();
      if (addActive()) renderAdd();
    }
    if (r.changed.length) frMineMoved();
    if (r.grad) gradPulled(); // 계정의 졸업 요건 정보를 받았다(update168)
    if (r.names) frNamesPulled(); // 다른 기기에서 붙인 친구 이름이 왔다(update174, 시행일부터)
    if (r.gradOff) gradChoicePut("local"); // 다른 기기에서 삭제했다: 스위치만 꺼진 채로, 알림 없이(법무 12/3, 181판)
    ask = !!r.gradAsk; // 이 기기에 정보가 있고 아직 고르지 않았다: 처음 올리기 전에 묻는다(update169, 178판)
  } catch (e) {
    acctSync.failed = (e && e.code) || "FAILED";
    if (e && e.code === "JOINING" && acctUser) joining = acctUser; // 가입을 마치지 않은 계정(켤 때 연결이 없어 몰랐다): 가입 단계를 띄운다(update163)
  }
  acctSync.busy = false;
  if (joining) { acctSync.failed = ""; acctJoinStart(joining, "launch"); return; }
  paintAccountSync();
  if (acctUser) gradChoiceLoad(); // 정보가 없는 기기는 묻지 않고 맞춘다(account.js 가 고른 값을 둔다)
  if (ask) gradAskWant(); else { acctFresh = false; sayHeld(); }
  if (acctSync.again) { acctSync.again = false; syncNow(); }
}
/** 모으던 것과 맞추던 것이 끝날 때까지(로그아웃하기 전에). 서버에 닿지 않으면 4초까지만 기다린다 */
async function syncSettled() {
  const end = Date.now() + 4000;
  if (syncTimer) syncNow();
  while (acctSync.busy && Date.now() < end) await new Promise((r) => setTimeout(r, 100));
}
/** 다른 탭에서 시간표나 담은 과목을 고쳤으면 이 탭도 그것으로 다시 그린다(백엔드 12/16). 멈춰 있던 탭은 storage 를 놓칠 수 있어 다시 보일 때도 본다 */
function elsewhere() {
  if (mineFresh()) { mineChanged(); syncSaves(); if (addActive()) renderAdd(); }
  frMineMoved();
  keptElsewhere();
}
window.addEventListener("storage", elsewhere);
window.addEventListener("pageshow", (e) => { if (e.persisted) elsewhere(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) elsewhere(); });
window.addEventListener("online", () => {
  if (!acctUser) return;
  syncNow(); // '연결되면 맞춰요'가 풀린다(update112)
  if (screen === "friends" && frErr === "OFFLINE") renderFriends();
  if (frShown() && frView.failed === "OFFLINE") { frView.failed = ""; renderFriendTt({ uid: frView.uid }); }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && syncTimer) syncNow(); // 떠난다: 모으던 것을 바로 맞춘다
  if (document.hidden || !acctUser) return;
  const gone = Date.now() - acctSync.at, late = gone > 60e3;
  if (late) syncTwice();
  // 1분이 안 됐어도 한 번: 그사이 다른 기기에서 고쳤으면 옛것 위에서 고치게 된다(QA 12/18). 떠나며 맞추던 것은 끊겼을 수 있다(멈춘 앱)
  else if (gone > 15e3 || acctSync.busy || acctSync.failed || syncOwed) syncNow();
  syncOwed = false;
  if (!late) return;
  if (screen === "friends") frLoad().then(() => { if (screen === "friends") paintFriends(); }, () => null); else frNews(); // 받은 요청(빨간 점)
});
// 마우스가 페이지 밖으로 나간다(탭을 닫으러 갈 때가 많다): 모으던 것을 바로 맞춘다. 탭을 닫을 때 시작하면 끝나기 전에 끊긴다(QA 12/17: 고친 지 5~8초 뒤에 닫으면 안 올라갔다)
document.documentElement.addEventListener("mouseleave", () => { if (syncTimer) syncNow(); });
/** 동기화 상태: account.syncStatus(update112: idle·syncing·offline·error·signedOut 와 마지막으로 맞춘 때, 기기 syncLast 에도 있다). 옛 account.js 면 이 화면이 센 것.
 *  고친 것을 모으는 동안(syncSoon)도 맞추는 중이다: 아직 올라가지 않았는데 '방금'이면 올라간 줄 안다(QA 12/17). 연결이 없을 때는 그대로 둔다 */
function syncView() {
  const st = acct && acct.syncStatus ? acct.syncStatus(syncStore) : null;
  const view = st ? { state: st.state, at: st.last ? Date.parse(st.last) || 0 : 0 }
    : { state: acctSync.busy ? "syncing" : acctSync.failed === "OFFLINE" ? "offline" : acctSync.failed ? "error" : "idle", at: acctSync.at };
  if (syncTimer && view.state !== "offline") view.state = "syncing";
  return view;
}
/** 동기화 줄 값(130·131판): 1분 안 방금 · 한 시간 안 3분 전 · 오늘 14:05 · 어제나 그 전 11월 13일 · 맞추는 중 · 오프라인 연결되면 맞춰요(연결되면 저절로) ·
 *  그 밖에 못 맞추면 맞추지 못했어요(danger. 저절로 다시 맞추지 않으므로) */
function acctSyncText() {
  const { state, at } = syncView();
  if (state === "syncing") return "동기화 중";
  if (state === "offline") return "연결되면 동기화해요";
  if (state === "error") return "동기화하지 못했어요";
  if (!at) return "";
  const s = (Date.now() - at) / 1000;
  if (s < 60) return "방금";
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}분 전`;
  const d = new Date(at), now = new Date(Date.now());
  if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()) return hm(d.getHours() * 60 + d.getMinutes());
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}
setInterval(() => { if (screen === "account" && acctUser) paintAccountSync(); }, 30e3); // '3분 전'이 늘어나게
/** 정보의 '계정' 값: 로그인한 메일(130판. 하지 않았으면 없다) */
const acctValue = () => acctName(acctUser);
function paintAccountValue() {
  const v = document.querySelector('[data-info="account"] .v');
  if (v) v.textContent = acctValue();
}
function paintAccountSync() {
  const v = document.querySelector('#account-list [data-acct="sync"] .v');
  if (!v) return;
  v.textContent = acctSyncText();
  v.classList.toggle("is-error", syncView().state === "error");
}
/** 로그인 전 카드(130판 Account·Friends '로그인 전', 134판): 한 줄, (계정 화면만) 서버에 두는 것 셋(법무 11/11: 로그인 화면에서 무엇이 가는지),
 *  필수 확인 둘 '만 14세 이상이에요'(법무 11/11 ③)·'이용 규칙에 동의해요'와 줄 오른쪽 '보기'(이용 규칙 웹 페이지. 법무 11/15 ③. 둘 다 처음 꺼짐이고 기억하지 않는다),
 *  오류 줄(.acct-err, role=alert. 확인 없이 누를 때만), Google 계정으로 계속(Google 지침 버튼. 늘 켜진 기본 모양: 꺼진 모양은 지침에 없고 G 까지 흐려진다, 134판) */
/** 로그인 카드(11/15 사용자 "로그인 자체는 만 14세, 이용 규칙 저것만 깔끔하게 남겨두자": 머리 글과 '서버에 두는 것' 목록은 뺐다. 서버에 두는 것은 처리방침에 있다. 디자인 136판):
 *  필수 확인 둘·오류 줄·Google 버튼, skip 이면 그 아래 Google 버튼과 같은 크기의 보조 버튼 '건너뛰기'(.btn-secondary, 로그인 처음 화면, 묻는 팝업 #login-skip. 법무 11/15 오후:
 *  로그인 버튼만큼 잘 보이게). 처리방침 링크는 카드 바로 아래 .info-foot(법무 11/15 오후: 로그인 버튼 가까이 잘 보이게, loginFoot). lead 는 친구 탭만(왜 로그인하는지) */
function loginCard(lead, skip = false) {
  if (acctJoin) return joinCard();
  const ways = loginWays(), two = ways.includes("apple"); // 아이폰 앱(206판)
  return h("div", { class: two ? "card acct is-two" : "card acct", "data-mode": loginMode() },
    lead ? h("p", { class: "acct-lead" }, lead) : null,
    ...(signUpOn() ? [] : acctChecks()), // 시행일 전: 로그인할 때마다 확인 둘(134~174판). 시행일부터는 로그인 버튼만(175판)
    ...ways.flatMap((way) => loginBtn(way, two)),
    skip ? h("button", { type: "button", class: "btn-secondary acct-skip", "data-login-skip": "1", "aria-haspopup": "dialog" }, "건너뛰기") : null);
}
let wayNo = 0; // 한 줄의 id(로그인 카드는 세 화면에 하나씩 남아 있을 수 있다)
/** 로그인 버튼 하나. where 면 바로 아래에 그 계정을 쓸 수 있는 곳 한 줄 */
function loginBtn(way, where) {
  const b = LOGIN_BTN[way], id = where ? `acct-way-${++wayNo}` : null;
  return [h("button", { type: "button", class: b.cls, "data-signin": way, "aria-describedby": id }, h("img", b.logo), b.text),
    ...(where ? [h("p", { class: "acct-way", id }, b.where)] : [])];
}
/** 지금 그릴 로그인 카드: 가입 단계(join), 로그인 버튼만(g), 확인 둘과 로그인 버튼(checks). 아이폰 앱은 버튼이 둘이라 뒤에 +a */
const loginMode = () => (acctJoin ? "join" : (signUpOn() ? "g" : "checks") + (loginWays().includes("apple") ? "+a" : ""));
/** 필수 확인 둘(법무 11/11 ③, 11/15 ③: 둘 다 처음 꺼짐)과 확인 없이 누를 때의 오류 줄 */
const acctChecks = () => [
  h("div", { class: "check-row" }, h("label", { class: "check" }, h("input", { type: "checkbox", "data-age": "1" }), "만 14세 이상이에요")),
  h("div", { class: "check-row" }, h("label", { class: "check" }, h("input", { type: "checkbox", "data-terms": "1" }), "이용약관에 동의해요"),
    h("a", { class: "btn-text small", href: TERMS_URL, target: "_blank", rel: "noopener", "aria-label": "이용약관 보기" }, "보기")),
  h("p", { class: "acct-err", role: "alert", hidden: true })];
/** 가입 단계(175·177판, 글은 라이팅 12/1, 법무 12/2): 같은 카드가 그 자리에서 바뀐다. 머리(처음 초점), 고른 Google 계정의 메일, 필수 확인 둘과 오류 줄,
 *  주요 버튼 '가입하기'(늘 눌리는 모양, 확인 없이 누르면 오류 줄), 가운데 텍스트 버튼 '취소'. 로그인 처음 화면은 그동안 건너뛰기가 없고, 친구 탭은 맨 위 한 줄 대신 머리 */
function joinCard() {
  return h("div", { class: "card acct acct-join", "data-mode": "join" },
    h("h2", { class: "acct-head", tabindex: "-1" }, "가입이 필요한 계정이에요"),
    h("p", { class: "acct-mail" }, acctName(acctJoin.user)),
    isApple(acctJoin.user) ? h("p", { class: "acct-note" }, "Google 계정으로 쓰던 시간표와 친구는 나오지 않아요") : null, // 아직 취소로 돌아갈 수 있는 자리다(206판)
    ...acctChecks(),
    h("button", { type: "button", class: "btn-primary acct-join-btn", "data-join": "1" }, "가입하기"),
    h("button", { type: "button", class: "btn-text acct-cancel", "data-join-cancel": "1" }, "취소"));
}
/** 로그인 카드 자리(box)를 지금 꼴로: 꼴이 같으면 그대로 둔다(켠 확인과 초점이 남게). 가입 단계로 바뀌면 머리에 초점(175판) */
function paintLoginCard(box, make) {
  const was = box.querySelector(":scope > .acct"), mode = loginMode();
  if (was && was.dataset.mode === mode) return false;
  const focusG = !!(was && was.contains(document.activeElement)) && mode !== "join";
  make();
  if (mode === "join") {
    acctJoin.screen = screen;
    const head = box.querySelector(".acct-head");
    if (head && (was || screen === "login")) head.focus({ preventScroll: true });
  } else if (focusG) (box.querySelector(`[data-signin="${joinWay}"]`) || box.querySelector("[data-signin]"))?.focus({ preventScroll: true });
  return true;
}
// 확인 없이 누를 때의 오류 글(134판): 빈 것에 따라
const ACCT_CHECK_ERR = { age: "만 14세 이상인지 확인해 주세요", terms: "이용약관에 동의해 주세요", both: "두 가지 모두 확인해 주세요" };
/** 로그인 카드에서 아직 켜지 않은 확인: "age" | "terms" | "both" | "" */
function acctMissing(card) {
  const age = !card.querySelector("[data-age]")?.checked, terms = !card.querySelector("[data-terms]")?.checked;
  return age && terms ? "both" : age ? "age" : terms ? "terms" : "";
}
// 오류 줄이 떠 있을 때 확인을 켜면: 둘 다 켰으면 거두고, 하나 남았으면 그 글로
document.addEventListener("change", (e) => {
  const c = e.target.closest && e.target.closest(".acct [data-age], .acct [data-terms]");
  const card = c && c.closest(".acct"), err = card && card.querySelector(".acct-err");
  if (!err || err.hidden) return;
  const miss = acctMissing(card);
  err.textContent = miss ? ACCT_CHECK_ERR[miss] : "";
  err.hidden = !miss;
});
let signingIn = false; // Google 창·기기 계정 고르기가 떠 있는 동안(버튼은 꺼진 모양 없이 두고 다시 누른 것만 넘긴다)
document.addEventListener("click", async (e) => {
  const b = e.target.closest && e.target.closest("[data-signin]");
  if (!b || signingIn) return;
  if (devTry) { afterLogin(); return; } // 개발자 메뉴의 시험: 로그인하지 않고 돌아간다
  if (HOST) { outGo(b); return; } // 앱 안 브라우저: 로그인 창 대신 밖에서 연다
  if (!acct) { try { await accountMod(); } catch { showSnackbar(ACCT_ERR.OFFLINE); return; } } // 로그인 처음 화면: 모듈을 받기 전에 눌렀다
  const card = b.closest(".acct");
  if (card && card.querySelector("[data-age]") && acctCheckFail(card)) return; // 시행일 전: 로그인할 때마다 확인 둘(134판)
  signingIn = true;
  if (joinCancelP) await joinCancelP; // 방금 취소한 가입의 계정을 지우는 중
  acctSeen = null;
  const join = signUpOn(); // 시행일부터: 처음 만드는 계정이면 가입 단계(175판)
  if (join) acct.useSignUp(true);
  let u = null;
  try {
    u = await acct.signIn(b.dataset.signin);
  } catch (err) {
    if (!err || err.code !== "CANCELLED") showSnackbar(acctError(err));
  }
  if (u && join && u.isNew) { signingIn = false; acctSeen = null; acctJoinStart(u); return; } // 새 계정: 같은 카드가 가입 단계로(초점은 머리)
  if (u) { acctHoldNow = await acctHold(); acctFresh = true; nickSoon(); } // 첫 맞추기를 시작하기 전에 정한다
  signingIn = false;
  const seen = acctSeen;
  acctSeen = null;
  if (seen) acctSet(seen); // Google 창이 끝나기 전에 온 로그인을 이제 붙인다
  if (u) acctSaid("로그인했어요"); // 화면은 onUser 가 로그인 뒤로 바꾼다(update115: signIn 이 끝난 뒤에 올 수 있다)
});
/** 확인 없이 눌렀다(134판): 확인 줄 아래 오류 한 줄(알림 영역으로 읽힌다), 초점은 첫 빈 체크. 다 켰으면 false */
function acctCheckFail(card) {
  const miss = acctMissing(card);
  if (!miss) return false;
  const err = card.querySelector(".acct-err");
  err.textContent = ACCT_CHECK_ERR[miss];
  err.hidden = false;
  card.querySelector(miss === "terms" ? "[data-terms]" : "[data-age]").focus();
  return true;
}
/** 가입 단계를 연다(Google 로그인 뒤 새 계정, 또는 켤 때 가입을 마치지 않은 계정). 그동안 acctUser 는 null(로그인 뒤로 가지 않고 맞추기와 친구는 쉰다).
 *  where 'launch': 켤 때라 처음 화면 자리(로그인 처음 화면 꼴)에 먼저 띄운다(177판. 링크로 켰거나 다른 화면에 들어가 있으면 그 화면에서 계정·친구를 열 때) */
function acctJoinStart(u, where = "") {
  acctJoin = { user: u, screen: null };
  loadPolicy(); // 동의 기록에 남길 이용약관의 판(termsNow): 켤 때 받은 것은 묵었을 수 있다(끊겨서 받아 둔 것을 썼거나 며칠째 켜 둔 앱)
  joinWay = u.way || "google";
  acctUser = null;
  fr = null;
  frShareCheck();
  paintAccountValue();
  paintFriendTab();
  if (where === "launch" && screen !== "login" && screen !== "tour" && !launchLink && !launchNav && !launchInvite && !document.querySelector("dialog[open]")
    && (firstScreen(screen) || screen === ROOT[tab])) { showView("login", "tab"); return; }
  if (screen === "account") renderAccount();
  else if (screen === "friends") paintFriends();
  else if (screen === "login") renderLogin();
}
/** 가입하기(175·177판): 확인 둘을 켰으면 계정을 만들고(동의 기록은 약관 판과 서버 시각, update163) 로그인 뒤로. 스낵바 '가입했어요' */
document.addEventListener("click", async (e) => {
  const b = e.target.closest && e.target.closest("[data-join]");
  if (!b || !acctJoin || joinBusy) return;
  const card = b.closest(".acct");
  if (acctCheckFail(card)) return;
  if (navigator.onLine === false) { showSnackbar(ACCT_ERR.OFFLINE); return; } // 연결 없이 쓰면 응답을 기다리며 멈춘다
  const j = acctJoin;
  joinBusy = true;
  nickSoon(true); // 친구 탭이면 다음은 닉네임 칸이다
  try {
    if (policyP) await Promise.race([policyP, sleep(3000)]); // 판 자료를 아직 받는 중이면 잠깐 기다린다
    if (acctJoin !== j) return; // 그사이 떠났다(취소)
    await acct.finishSignUp({ terms: termsNow() });
    if (acctJoin !== j) return;
    acctHoldNow = await acctHold(); // 첫 맞추기를 시작하기 전에 정한다
    if (acctJoin !== j) return;
    acctFresh = true;
    acctJoin = null;
    const onLogin = screen === "login";
    acctSet(j.user, "가입했어요"); // 계정 화면은 로그인 뒤 카드, 친구 탭은 처음 화면, 로그인 처음 화면은 다음 처음 화면(맞추기와 친구 사본은 이때부터)
    if (!onLogin) acctSaid("가입했어요");
  } catch (err) {
    // 서버에 못 썼다: 가입 단계 그대로(켠 확인도 그대로) 스낵바(디자인 183판, 라이팅 12/3 '가입하기', '가입했어요'와 짝)
    if (acctJoin === j) showSnackbar(err && err.code === "OFFLINE" ? ACCT_ERR.OFFLINE : "가입하지 못했어요");
  } finally {
    joinBusy = false;
    if (acctJoin === j) nickReady(nickHold ? b : null); // 가입하지 못했다: 그 자리로
    else if (!acctUser) nickReady(); // 그사이 떠났다(취소)
  }
});
/** 취소, 또는 가입 단계를 떠났다(뒤로 가기, 다른 탭): 로그아웃하고 방금 생긴 계정을 지운다(서버 자료가 없을 때만, update163). 스낵바 없음 */
function acctJoinCancel() {
  if (!acctJoin) return joinCancelP;
  acctJoin = null;
  const go = Promise.resolve().then(() => acct.cancelSignUp()).catch(() => acct.signOut()).catch(() => null);
  joinCancelP = go.then(() => { joinCancelP = null; });
  return joinCancelP;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest && e.target.closest("[data-join-cancel]");
  if (!b || !acctJoin) return;
  const byKey = b.matches(":focus-visible");
  acctJoinCancel();
  // 그 자리의 카드가 로그인 카드로 돌아오고 초점은 누른 로그인 버튼(177판, 206판). onUser(null) 이 오기 전에 먼저 그린다
  if (screen === "account") renderAccount();
  else if (screen === "friends") paintFriends();
  else if (screen === "login") renderLogin();
  // 사파리는 손가락으로 누른 버튼에 초점을 두지 않아서 카드를 바꾸며 잃는다(paintLoginCard)
  const to = $(VIEW_EL[screen]).querySelector(`.acct [data-signin="${joinWay}"]`);
  if (to && document.activeElement !== to) to.focus({ preventScroll: true, focusVisible: byKey });
});
// 로그인하지 않으면 못 쓰는 것(11/15 사용자 "로그인 하지 않으면 기기간 동기화, 친구 탭을 이용할 수 없어요"): 계정 화면 아래 줄과 건너뛰기 묻는 팝업(index.html #ls-text)
const NO_LOGIN = "로그인하지 않으면 기기 간 동기화와 친구 탭을 이용할 수 없어요";
const privacyLink = () => (PRIVACY_URL ? [h("a", { href: PRIVACY_URL, target: "_blank", rel: "noopener" }, "개인정보 처리방침")] : []);
// 로그인 전에 만든 시간표(188판, 글은 라이팅 12/14. 12/14 사용자가 QA 에 전한 의견 "비로그인 상태에서 만든 시간표와 로그인 후 계정 시간표가 어떻게 합쳐지는지 첫 화면에서
// 안내가 있으면"): 이 기기에 계정과 맞춘 적 없는 시간표(항목이 하나라도 든 것)가 있을 때만 카드 바로 아래에 한 줄. 가입 단계에는 없다.
// 맞춘 적이 있는지는 account.js 가 남기는 기록(syncKnown 의 ids: 지난번 맞춘 뒤 서버에 있던 시간표 id)으로 본다
const LOGIN_KEEP = "로그인하면 계정의 시간표가 추가되고, 이 기기의 시간표도 남아요";
/** 이 기기에 항목이 하나라도 든 시간표가 있나(known: 치지 않을 시간표의 id) */
const filledTt = (known = new Set()) => storedSems().some((sem) => T.parseList(store.get(semKey(T.STORE_KEYS.list, sem), []), sem).some((t) => (t.items || []).length > 0 && !known.has(t.id)));
function unsyncedTt() {
  const ids = (store.get("syncKnown", null) || {}).ids;
  return filledTt(new Set(Array.isArray(ids) ? ids : []));
}
// 저장 정보가 지워질 수 있다는 글(디자인 264판, 글은 라이팅과 법무 12/26. safariWipes 일 때만. Safari 가 아닌 브라우저에서도 보여서 '이 브라우저'다): 서버에 두지 않기를 고르는 자리와
// 계정 화면에서 알린다. 로그인을 건너뛸지 묻는 팝업은 못 쓰는 것에 이어 한 문단이고(나누면 앞 문단만 마침표가 없다), 로그인 전 계정 화면은 카드 아래의 맨 윗줄이다(가입 단계에는 없다).
// 로그인 처음 화면과 친구 탭에는 두지 않는다
const SAFARI_WIPES = "이\u00a0브라우저에서는 TT\u00a0Wizard를 한동안 열지 않으면 시간표와 졸업 요건 정보가 삭제될 수 있어요. 로그인하면 서버에도\u00a0저장돼요.";
// 졸업 요건 정보를 이 기기에만 둔 사람은 지워지면 다시 로그인해도 돌아오지 않는다: 동기화할지 묻는 카드의 글 뒤와, 로그인한 계정 화면의 맨 윗줄(paintAcctFoot).
// 스위치를 끌 때 묻는 팝업에는 더하지 않는다(닫으면 바로 그 줄이 보인다)
const SAFARI_GRAD = "이\u00a0브라우저에서는 TT\u00a0Wizard를 한동안 열지 않으면 이\u00a0기기의 졸업 요건 정보가 삭제될 수 있어요";
if (safariWipes()) {
  $("ls-text").textContent = `${NO_LOGIN}. ${SAFARI_WIPES}`;
  $("ga-text").append(` ${SAFARI_GRAD}.`);
}
/** 이 기기에만 있는 졸업 요건 정보가 있나(정보가 있는지는 카드를 띄울지 정할 때와 같은 sync.js 의 셈) */
const gradOnlyHere = () => gradSyncOn() && !!acctUser && gradChoiceFor === acctUser.uid && gradChoice !== "sync"
  && !!syncLib && syncLib.gradHasData(syncLib.gradPart(store.get("grad", null), store.get("dept", null)));
/** 로그인한 계정 화면의 카드 아래 줄. 졸업 요건 정보를 이 기기에만 두었으면 그 위에 저장 정보의 한 줄. 맞출 때마다 불려서(gradChoicePut) 바뀌었을 때만 다시 그린다(화면 낭독기가 읽던 자리를 잃지 않게) */
function paintAcctFoot() {
  const foot = $("account-foot"), keep = safariWipes() && gradOnlyHere() ? SAFARI_GRAD : "";
  const text = isApple(acctUser) ? "웹에서도 쓰려면 로그아웃한 뒤 Google 계정으로 로그인해 주세요. 이 기기의 시간표는 그대로 이어지고, 친구는 다시 추가해야 해요."
    : "로그아웃해도 이 기기의 시간표는 남아요";
  if (foot.textContent !== keep + text) foot.replaceChildren(...(keep ? [h("span", { class: "foot-keep" }, keep)] : []), text);
}
/** 로그인하지 않았나. 로그인 모듈이 알려 주기 전에는 로그인 표시(ttw.signedIn, 로그아웃하면 account.js 가 지운다)로 안다 */
const signedOut = () => acctUser === null || (acctUser === undefined && (!acct || accountOn()) && !store.get("signedIn", null));
/** 홈 화면에 추가 시트: 홈 화면에 추가한 웹 앱은 저장 공간이 브라우저와 따로라서, 로그인하지 않은 사람의 시간표는 거기에 없다. 그때만 둘째 문단으로 알린다(디자인 264판) */
function openA2hs(opener) {
  $("a2hs-keep").hidden = !(signedOut() && filledTt());
  openSheet($("a2hs-sheet"), opener);
}
/** 로그인 카드 바로 아래 줄(.info-foot, 136판. 법무 11/15 오후: 처리방침 링크를 로그인 버튼 가까이): 계정 화면은 못 쓰는 것 · 처리방침, 로그인 처음 화면·친구 탭은 처리방침만.
 *  그 위에 로그인 전에 만든 시간표 안내(위), 계정 화면은 또 그 위에 저장 정보가 지워질 수 있다는 글 */
const loginFoot = (why = true) => [...(why && !acctJoin && safariWipes() ? [h("span", { class: "foot-keep" }, SAFARI_WIPES)] : []),
  ...(!acctJoin && unsyncedTt() ? [h("span", { class: "foot-keep" }, LOGIN_KEEP)] : []),
  ...(why ? [NO_LOGIN, ...(PRIVACY_URL ? [" · "] : [])] : []), ...privacyLink()];
// 로그인 처음 화면(11/15 사용자 "로그인 창도 맨 처음에 띄우되, 로그인을 안 하면 동기화, 친구 탭을 이용할 수 없다. 이렇게 하자", 13:58 "건너뛰기 버튼을 두자"): 로그인을 연 뒤, 아직 묻지 않았고(loginAsked)
// 이 기기에서 로그인한 적이 없으면(account.js 의 표시 ttw.signedIn) 켤 때 한 번, 학과와 학번 처음 화면보다 먼저. 링크·바로가기·초대 링크로 켜면 그것이 먼저(다음에 켤 때).
// 로그인하거나 건너뛰면 묻지 않는다. 로그인 모듈을 받지 못했거나 로그인 설정이 없는 배포면 묻지 않고 넘어간다(다음에 켤 때 다시)
const LOGIN_ASKED = "loginAsked";
const loginAtLaunch = () => accountWanted() && !store.get(LOGIN_ASKED, false) && !store.get("signedIn", null) && !launchLink && !launchNav && !launchInvite;
function renderLogin() {
  const box = $("login-body");
  // 꼴(확인 둘, Google 버튼만, 가입 단계)이 같으면 다시 그리지 않는다(켠 확인이 남게). 못 쓰는 것은 건너뛰기 팝업이 말한다. 가입 단계에서는 건너뛰기가 없다(175판)
  paintLoginCard(box, () => box.replaceChildren(loginCard(null, true)));
  $("login-foot").replaceChildren(...loginFoot(false));
  $("login-foot").hidden = !PRIVACY_URL;
}
/** 로그인 처음 화면을 떠난다: 학과와 학번을 아직 묻지 않았으면 그 처음 화면, 아니면 켤 때의 탭 */
function afterLogin() {
  if (screen !== "login") return;
  leaveFirst(setupAtLaunch() ? "setup" : ROOT[tab]);
}
// 건너뛰기(11/15 사용자): 묻는 팝업 '로그인을 건너뛸까요?' · '로그인하지 않으면 기기 간 동기화와 친구 탭을 이용할 수 없어요' [닫기] [건너뛰기]
$("login-body").addEventListener("click", (e) => { const b = e.target.closest("[data-login-skip]"); if (b) openSheet($("login-skip"), b); });
$("login-skip-ok").addEventListener("click", () => {
  const d = $("login-skip");
  d.returnTo = null; // 다음 화면이 초점을 정한다
  closeSheet(d);
  if (!devTry) store.set(LOGIN_ASKED, true); // 개발자 메뉴의 시험은 적지 않는다
  afterLogin();
});

// ---------------------------------------------------------------- 처음 안내
// 11/16 사용자: "앱 처음 다운받았을 때는 각 탭마다 뭐하는 역할인지 튜토리얼이 있어야 할 것 같고, 탭마다 넘기는 건 스와이프가 가능하게 해줘. 튜토리얼도 스와이프가 가능하게".
// 이 기기에서 처음 켤 때(FRESH: 켤 때 ttw.* 기록이 없다) 한 번, 로그인·학과와 학번 처음 화면보다 먼저. 링크·바로가기·초대 링크로 켜면 그것이 먼저이고 다음에 켤 때 보인다.
// 끝내기 전에 앱을 닫아도 다음에 켤 때 다시(ttw.tour "open"), 시작하기·건너뛰기로 끝(ttw.tour "done"). 이미 쓰던 기기에는 띄우지 않는다(처음 내려받았을 때만).
// 지금 있는 탭마다 한 장(그 탭의 채운 아이콘·이름·두 문장). 옆으로 밀면 장이 손가락을 따라 움직이고(장 너비의 20%를 넘기거나 빠르게 밀면 넘어간다. 양 끝은 1/3 만 따라온다),
// 이전·다음 단추와 ←→ 로도 넘긴다(미는 몸짓 없이도 다 된다). 웹 개발자 메뉴 '처음 안내'로 다시 본다
const TOUR = "tour";
// 문구는 '~수 있어요'로 맞춘다(11/16 사용자 "문구도 수정 좀 해줘. ~~수 있어요로 맞춰줘". 그 전 디자인 142판). '동선 확인하기'와 '볼 수 있어요' 같은 끝말은 줄바꿈 없는 칸
// U+00A0 으로 묶는다('수 있어요.'만 다음 줄에 홀로 남지 않게). 가운뎃점 앞뒤는 U+2060(144판: Chromium 은 '·' 앞뒤에서 줄을 바꿔 폭 360~390 에서
// '보이기 싫은 과목·' / '일정은'으로 끊겼다. 뒤에만 두면 앞에서 끊긴다)
const TOUR_TEXT = {
  mine: "수업과 일정을 넣어 한 주 시간표를 만들\u00a0수\u00a0있어요. 동선\u00a0확인하기로 그날 걷는 길도 볼\u00a0수\u00a0있어요.",
  explore: "들을 과목을 담으면 걷는 시간이 짧은 분반 조합부터 볼\u00a0수\u00a0있어요. 공강 요일과 점심시간도 정할\u00a0수\u00a0있어요.",
  grad: "학과와 학번에 맞춘 졸업 요건과 남은 학점을 볼\u00a0수\u00a0있어요. 학교가 공개한 문서를 바탕으로 추정해서 실제와 다를\u00a0수\u00a0있어요.",
  friends: "로그인하고 닉네임으로 친구를 맺으면 서로의 시간표를 볼\u00a0수\u00a0있어요. 보이기 싫은 과목과 일정은 숨길\u00a0수\u00a0있어요.",
  theme: "앱 색을 기본, 라이트, 다크 가운데 고를\u00a0수\u00a0있어요. 12월에는 크리스마스 테마도 쓸\u00a0수\u00a0있어요.",
};
// 브라우저로 처음 온 사람에게는 웹 소개 페이지가 이 다섯 장을 대신한다: 앱과 설치한 웹, 개발자 메뉴의 흉내(SIM)에서만.
// 소개는 주소가 따로다(intro/index.html, 12/27 사용자 '이거 소개 페이지랑 진짜 작동하는 페이지 링크를 좀 분리하는 게 좋을듯?'). 앱 주소로 처음 온 사람은 index.html 머리의 스크립트가 그리로 보내고,
// 소개의 '시작하기'는 앱 주소의 #start 로 온다(아래 introPressed): 로그인 → 학과와 학번 → 시간표
const tourAtLaunch = () => (SHELL !== "web" || !!SIM) && (FRESH || store.get(TOUR, null) === "open") && !launchLink && !launchNav && !launchInvite;
/** 처음 화면(처음 안내, 로그인, 학과와 학번): 탭 막대·사이드바 없이 한 칸이고, 링크·바로가기로 켜면 거둔다 */
const firstScreen = (name) => name === "tour" || name === "login" || name === "setup";
// 개발자 메뉴의 시험(devApi 의 account, dept, tour): 처음 화면 하나를 보던 화면 위에 띄운다. 기록은 쌓지 않는다. 끝내면 다음 처음 화면이 아니라 보던 화면으로 돌아가고,
// 뒤로 가기로 떠나도 끝난 것이다(done 은 showView 가 부른다)
let devTry = null; // { view, done }
function tryFirst(view, done) {
  devTry = { view, done };
  showView(view, "tab");
}
/** 처음 화면을 끝냈다: 다음 화면(다음 처음 화면이나 켤 때의 탭)으로. 개발자 메뉴의 시험이면 보던 화면으로 */
function leaveFirst(next) {
  const was = devTry && stacks[tab][stacks[tab].length - 1];
  if (was) showView(was.view, "tab", was.extra); else showView(next, "tab");
}
let tourAt = 0, tourDrag = null;
function renderTour() {
  const keys = tabList(), n = keys.length;
  $("tour-track").replaceChildren(...keys.map((k, i) => h("div", { class: "tour-slide", role: "group", "aria-label": `${TAB_NAME[k]}, ${n}개 중 ${i + 1}번째` },
    h("div", { class: "tour-art", "aria-hidden": "true" }, icon(TAB_ICON[k][1], 48)),
    h("h2", { class: "tour-h" }, TAB_NAME[k]),
    h("p", { class: "tour-p" }, TOUR_TEXT[k]))));
  $("tour-dots").replaceChildren(...keys.map(() => h("span", {})));
  tourGo(tourAt, false);
}
/** i 번째 장으로(say: 읽어 준다). 보이지 않는 장은 inert. 첫 장은 이전을 숨기고(자리는 남긴다) 마지막 장은 시작하기·건너뛰기 없음 */
function tourGo(i, say = true) {
  const keys = tabList(), slides = [...$("tour-track").children], n = slides.length;
  if (!n) return;
  tourAt = Math.max(0, Math.min(n - 1, i));
  $("tour-track").style.transform = `translateX(${-tourAt * 100}%)`;
  slides.forEach((el, j) => { el.inert = j !== tourAt; });
  [...$("tour-dots").children].forEach((d, j) => d.classList.toggle("is-on", j === tourAt));
  const first = tourAt === 0, last = tourAt === n - 1, next = $("tour-next");
  if ((first && document.activeElement === $("tour-prev")) || (last && document.activeElement === $("tour-skip"))) next.focus({ preventScroll: true }); // 숨는 단추의 초점은 다음으로
  $("tour-prev").classList.toggle("is-off", first);
  $("tour-skip").classList.toggle("is-off", last); // 마지막 장: 자리는 남겨 덩이 높이가 그대로(11/16 사용자 "마지막에 건너뛰기 없어지면서 높이 달라지는 거")
  next.textContent = last ? "시작하기" : "다음";
  if (say) announce(`${TAB_NAME[keys[tourAt]]}, ${n}개 중 ${tourAt + 1}번째. ${TOUR_TEXT[keys[tourAt]]}`);
}
/** 처음 안내를 끝낸다(시작하기, 건너뛰기): 다음 처음 화면(로그인 → 학과와 학번), 다 물었으면 켤 때의 탭 */
function endTour() {
  store.set(TOUR, "done");
  tourAt = 0;
  leaveFirst(loginAtLaunch() ? "login" : setupAtLaunch() ? "setup" : ROOT[tab]);
}
$("tour-next").addEventListener("click", () => { if (tourAt >= $("tour-track").children.length - 1) endTour(); else tourGo(tourAt + 1); });
$("tour-prev").addEventListener("click", () => tourGo(tourAt - 1));
$("tour-skip").addEventListener("click", endTour);
$("view-tour").addEventListener("keydown", (e) => {
  if ((e.key !== "ArrowLeft" && e.key !== "ArrowRight") || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  tourGo(tourAt + (e.key === "ArrowRight" ? 1 : -1));
});
// 밀어 넘기기: 세로로 먼저 움직이면 놓아 둔다(긴 장의 세로 스크롤. .tour-viewport 는 touch-action: pan-y)
const tourView = $("tour-viewport");
tourView.addEventListener("pointerdown", (e) => {
  if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
  tourDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), on: false, dx: 0 };
});
tourView.addEventListener("pointermove", (e) => {
  const d = tourDrag;
  if (!d || e.pointerId !== d.id) return;
  const dx = e.clientX - d.x, dy = e.clientY - d.y, n = $("tour-track").children.length;
  if (!d.on) {
    if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { tourDrag = null; return; }
    if (Math.abs(dx) < 8) return;
    d.on = true;
    try { tourView.setPointerCapture(e.pointerId); } catch { /* 이미 놓았다 */ }
    $("tour-track").classList.add("is-drag");
  }
  d.dx = (tourAt === 0 && dx > 0) || (tourAt === n - 1 && dx < 0) ? dx / 3 : dx;
  d.v = dx / Math.max(1, performance.now() - d.t);
  $("tour-track").style.transform = `translateX(calc(${-tourAt * 100}% + ${d.dx}px))`;
});
const tourUp = (e) => {
  const d = tourDrag;
  if (!d || e.pointerId !== d.id) return;
  tourDrag = null;
  if (!d.on) return;
  $("tour-track").classList.remove("is-drag");
  const w = tourView.clientWidth || 1, n = $("tour-track").children.length;
  const go = e.type === "pointerup" && (Math.abs(d.dx) > w * 0.2 || (Math.abs(d.dx) > 24 && Math.abs(d.v || 0) > 0.4));
  const to = go ? Math.max(0, Math.min(n - 1, tourAt + (d.dx < 0 ? 1 : -1))) : tourAt;
  tourGo(to, to !== tourAt);
};
tourView.addEventListener("pointerup", tourUp);
tourView.addEventListener("pointercancel", tourUp);

/** 계정 화면: 로그인 전은 로그인 카드, 로그인하면 카드 셋(메일과 학교 계정 태그, 동기화(누르면 지금 맞춤), 로그아웃·계정 삭제) */
function renderAccount() {
  const box = $("account-list"), u = acctUser, foot = $("account-foot");
  const had = box.contains(document.activeElement) || acctAdminSlot().contains(document.activeElement) ? document.activeElement.dataset.acct : null;
  const card = (...rows) => h("div", { class: "card info-list" }, h("ul", { class: "list" }, rows.map((r) => h("li", {}, r))));
  if (!accountOn() || (u === undefined && !acctJoin)) { box.replaceChildren(); foot.hidden = true; acctAdminSlot().replaceChildren(); acctAdminSlot().hidden = true; return; }
  if (!u) { // 로그인 카드(가입 단계면 그 카드)와 그 아래 못 쓰는 것 · 처리방침
    paintLoginCard(box, () => box.replaceChildren(loginCard(null)));
    foot.replaceChildren(...loginFoot());
  } else {
    // 졸업 요건 정보 동기화(178·181판): 시행일부터 동기화 줄 아래 같은 카드에 스위치 줄. 이 기기에서 고른 값(묻기에서 고른 것)이 그대로 보인다
    const gradRow = gradSyncOn() ? [frSwitch("acct-grad", "졸업 요건 정보도 동기화", "이 기기의 성적과 TEPS 점수, 학과와 학번 등",
      gradChoiceFor === u.uid && gradChoice === "sync", { "data-acct": "grad" })] : [];
    const limited = rsCard("rs-t-account", { "data-acct": "rename" }); // 이용 제한 알림(210판)은 첫 카드
    box.replaceChildren(...(limited ? [limited] : []),
      h("div", { class: "card info-list" }, h("div", { class: "acct-me" }, h("span", { class: "mail" }, acctName(u)),
        isApple(u) ? h("span", { class: "acct-only" }, LOGIN_BTN.apple.where) : null, u.school ? h("span", { class: "tag" }, SCHOOL_TAG) : null)),
      card(h("button", { type: "button", class: "info-row", "data-acct": "sync" }, h("span", {}, "동기화"),
        h("span", { class: syncView().state === "error" ? "v is-error" : "v" }, acctSyncText())), ...gradRow),
      card(h("button", { type: "button", class: "info-row", "data-acct": "signout", "aria-haspopup": "dialog" }, h("span", {}, "로그아웃")),
        h("button", { type: "button", class: "info-row danger", "data-acct": "delete", "aria-haspopup": "dialog" }, h("span", {}, "계정 삭제"))));
    paintAcctFoot();
  }
  foot.hidden = false;
  if (u && !IN_APP && acct.isAdmin && acctAdminFor !== u.uid) {
    acctAdminFor = u.uid;
    acct.isAdmin().then((on) => { if (on && acctUser && acctUser.uid === u.uid) { acctAdmin = true; if (screen === "account") renderAccount(); } }, () => null);
  }
  // 관리자 화면 카드(웹만, 백엔드 update140)는 로그아웃 글 아래(디자인 156판 ㉢, 백엔드 update142: 카드 넷째에 두면 그 글이 관리자 카드 글처럼 보였다)
  const admin = !!u && !IN_APP && acctAdmin, slot = acctAdminSlot();
  slot.replaceChildren(...(admin ? [card(h("button", { type: "button", class: "info-row", "data-acct": "admin", "aria-haspopup": "dialog" }, h("span", {}, "관리자 화면")))] : []));
  slot.hidden = !admin;
  if (had) (box.querySelector(`[data-acct="${had}"]`) || slot.querySelector(`[data-acct="${had}"]`))?.focus({ preventScroll: true });
}
/** 계정 화면 맨 아래 관리자 화면 카드 자리(#account-foot 바로 뒤, 위 space-5: style.css .acct-admin). 처음 쓸 때 만든다 */
function acctAdminSlot() {
  let el = $("account-admin");
  if (!el) {
    el = h("div", { class: "acct-admin", id: "account-admin", hidden: true });
    $("account-foot").after(el);
    el.addEventListener("click", onAcctClick);
  }
  return el;
}
function onAcctClick(e) {
  const b = e.target.closest("[data-acct]");
  if (!b || !acct) return;
  const k = b.dataset.acct;
  if (k === "sync") { syncNow().then(() => announce(acctSyncText())); return; } // 누른 뒤 바뀐 값(방금·맞추지 못했어요)을 읽는다(131판)
  if (k === "admin") { openAdmin(b); return; } // 관리자 화면(웹만, 백엔드 update140)
  if (k === "rename") { openNickPop(b); return; } // 이용 제한 알림의 새 닉네임 정하기(210판)
  if (k === "delete") { askDelete(b); return; }
  if (k !== "signout") return;
  $("ao-wipe").checked = false; // 처음 꺼짐
  openSheet($("acct-out"), b);
}
const DEL_TEXT = $("ad-text").textContent;
/** 계정을 삭제할지 묻는다(정보와 계정 화면의 '계정 삭제'가 같은 팝업, 134판). 한 번 더 로그인해야 지워지는 때가 있어서 글 끝에 그것을 더한다. Apple 계정은 늘이다(206판): 애플과의 연결을
 *  끊는 데 방금 로그인한 코드가 든다(백엔드 update209). Google 계정은 로그인한 지 3분이 넘었을 때다(207판): 삭제가 끝나서 뜬 로그인 창으로 읽고 닫으면 아무것도 지워지지 않는다 */
function askDelete(opener) {
  $("ad-text").textContent = `${DEL_TEXT}. ${isApple(acctUser) ? "삭제를 누른 뒤 Apple로 한 번 더 로그인해야 계정이 삭제돼요."
    : "로그인 창이 뜨면 같은 Google 계정으로 한 번 더 로그인해야 삭제돼요."}`;
  $("ad-wipe").checked = false; // 처음 꺼짐
  openSheet($("acct-del"), opener);
}
$("account-list").addEventListener("click", onAcctClick); // 관리자 화면 카드(로그아웃 글 아래)는 acctAdminSlot 이 같은 것을 단다
/** 이 기기의 시간표도 지우기(로그아웃·계정 삭제 팝업의 체크). 로그아웃한 뒤에 지운다(로그인돼 있으면 지운 것이 서버에도 간다). 학기마다 시간표 목록·보던 시간표 */
function wipeDeviceTimetables() {
  clearTimeout(syncTimer);
  syncTimer = 0;
  let keys = [];
  try { keys = Object.keys(localStorage).filter((k) => /^ttw\.timetables?@/.test(k)); } catch { keys = []; }
  for (const k of keys) store.del(k.slice(4));
  // 졸업 요건 탭이 둔 들은 과목의 편람 칸: 시간표에서 나온 것이라 같이 지우되, 성적이나 드랍을 넣은 과목은 남긴다(시간표가 없어도 그 학기 장에 남고 편람을 다시 받지 않고 그린다.
  // 백엔드 12/2 성적 남기기 ②. 성적 자체는 ttw.grad 에 그대로)
  const g = gradStore(), info = store.get(GRAD_INFO, {});
  const keep = gradObj(info) ? Object.fromEntries(Object.entries(info).filter(([k]) => gradMarked(g, k))) : {};
  if (Object.keys(keep).length) store.set(GRAD_INFO, keep); else store.del(GRAD_INFO);
  store.del(GRAD_INFO_AT);
  // 맞추기 기록(syncKnown·syncLast)도 지운다: 남으면 다시 로그인할 때 서버 시간표를 '이 기기에서 지운 것'으로 본다(update112 forget. 옛 account.js 면 직접)
  if (acct && acct.forget) acct.forget(syncStore); else store.del("syncKnown");
  readMine(mine.sem);
  if (mineShown()) renderMine();
}
/** 로그아웃·계정 삭제: 묻는 팝업의 오른쪽 버튼. 끝나면 로그인 전 화면(onUser)과 스낵바 */
async function acctLeave(kind) {
  const d = $(kind === "delete" ? "acct-del" : "acct-out"), ok = $(kind === "delete" ? "acct-del-ok" : "acct-out-ok");
  const wipe = $(kind === "delete" ? "ad-wipe" : "ao-wipe").checked;
  ok.disabled = true;
  try {
    if (kind !== "delete") await syncSettled(); // 방금 고친 것을 올린 뒤에 나간다
    if (kind === "delete") await acct.deleteAccount({ store: syncStore }); else await acct.signOut(); // 계정 삭제는 친구에게 붙인 이름도 지운다(update166)
    acctUser = null; // onUser 보다 먼저: 지우는 동안 맞추지 않게
    if (kind === "delete") store.del(RS_TOLD); // 이 계정에 알린 이용 제한
    if (wipe) wipeDeviceTimetables();
    d.returnTo = null;
    closeSheet(d);
    showSnackbar(kind === "delete" ? "계정을 삭제했어요" : "로그아웃했어요");
    if (screen === "account") { renderAccount(); $("account-title").focus({ preventScroll: true }); }
    else if (screen === "info") { renderInfo(); $("info-list").querySelector('[data-info="account"]')?.focus({ preventScroll: true }); } // 정보의 계정 삭제(134판)
  } catch (err) {
    // 로그인 창을 닫았다: 아무것도 지우지 않았고, 알리지 않고 뒤에 있던 팝업으로 돌아온다(206판 Apple, 207판 Google. 그 전에는 Google 이면 팝업이 말없이 닫혔다)
    if (err && err.code === "CANCELLED") { ok.disabled = false; ok.focus({ preventScroll: true }); return; }
    closeSheet(d);
    showSnackbar(acctError(err, kind === "delete" ? "계정을 삭제하지 못했어요" : "로그아웃하지 못했어요"));
  }
  ok.disabled = false;
}
$("acct-out-ok").addEventListener("click", () => acctLeave("signout"));
$("acct-del-ok").addEventListener("click", () => acctLeave("delete"));

// Apple 로그인 연결 해제 알림(아이폰 앱, 디자인 206판, 글은 라이팅과 법무 12/17, 백엔드 update209): 아이폰 설정에서 이 앱과의 연결을 해제한 사람은 앱을 열 때와 앱으로 돌아올 때 로그아웃된다.
// 로그아웃은 account.appleCut 이 하고, 화면은 까닭을 한 번 알린다(스낵바 '로그아웃했어요'는 없다). appleCut 은 true 를 한 번만 주므로 닫을 때까지 이 기기에 적어 둔다(ttw.appleCut):
// 못 본 채 앱이 꺼지면 다음에 켤 때 보이고, 그사이 로그인했으면 지운다(acctSet). 앱을 열 때는 켤 때 알림의 맨 앞이고(launchNotices), 돌아왔을 때는 보던 화면에서 바로다
const APPLE_CUT = "appleCut";
const cutDue = () => !!store.get(APPLE_CUT, false);
let cutAsking = false, cutTimer = 0, cutLogin = false;
// 묻는 동안은 다른 켤 때 알림이 기다린다. 4초가 넘으면(연결이 느리다) 기다리지 않는다. 로그인돼 있는 아이폰 앱은 로그인 모듈을 받기 전부터 기다려야 이것이 맨 앞이 된다
let cutTill = SHELL === "ios" && store.get("signedIn", null) ? Date.now() + 4000 : 0;
const cutWait = () => Date.now() < cutTill;
// 로그인해야 쓰는 것의 시트와 팝업: 로그아웃되면 닫는다. 친구 시간표와 친구에게 보이는 내 시간표는 친구 탭의 첫 화면(로그인 카드)으로
const ACCT_SHEETS = ["fr-menu", "frc-pop", "fr-ask", "rp-sheet", "fr-add", "fr-nick-pop", "fr-invite-ask", "rs-pop", "qr-pop", "acct-out", "acct-del", "grad-ask", "grad-off", "school-ask"]
  .map((id) => `#${id}[open]`).join(", ");
async function cutCheck() {
  if (cutAsking || !acct) return;
  if (typeof acct.appleCut !== "function") { cutTill = 0; return; } // 이것을 모르는 로그인 모듈
  const joining = !!acctJoin; // 가입을 마치지 않은 계정은 서버에 남은 것이 없어서 알리지 않는다
  cutAsking = true;
  cutTill = Date.now() + 4000;
  const cut = await acct.appleCut().catch(() => false);
  cutAsking = false;
  cutTill = 0;
  if (!cut) return;
  if (!joining) store.set(APPLE_CUT, true);
  if (acctUser) acctSet(null); // onUser 가 늦게 오면 먼저
  for (const d of document.querySelectorAll(ACCT_SHEETS)) d.close();
  if (screen === "friend" || screen === "frpv") toFirst();
  cutShow();
}
/** 알림을 띄운다. 다른 시트나 팝업, 받은 링크, 처음 화면들이 있으면 끝난 뒤에(기록을 되감으면 열린 팝업이 닫혀서 친구 화면을 떠날 때까지도 기다린다). 로그인했는지 아직 모르면
 *  알 때까지 기다린다: [로그인]이 여는 계정 화면이 그때까지 비어 있다 */
function cutShow() {
  clearTimeout(cutTimer);
  if ($("cut-ask").open) return;
  if (!cutDue()) { if (launchBegun) launchNotices(); return; } // 기다리는 사이에 로그인했다: 다음 켤 때 알림으로
  const busy = linkBusy || firstScreen(screen) || screen === "friend" || screen === "frpv" || document.querySelector("dialog[open]");
  if (!launchBegun || busy || (acctUser === undefined && !acctModFailed)) { cutTimer = setTimeout(cutShow, 400); return; }
  openSheet($("cut-ask"));
}
$("cut-login").addEventListener("click", () => { cutLogin = true; closeSheet($("cut-ask")); });
$("cut-ask").addEventListener("close", () => {
  store.del(APPLE_CUT);
  // [로그인]은 계정 화면까지만 연다. Apple 창을 여는 버튼의 꼴은 애플이 정해 두어서 여기서 바로 띄우지 않는다
  if (cutLogin) { if (screen === "account") $("account-title").focus({ preventScroll: true }); else go("account"); }
  cutLogin = false;
  setTimeout(launchNotices, 400);
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) cutCheck(); });

// ---------------------------------------------------------------- 졸업 요건 정보 동기화(디자인 178·181판, 법무 12/2·12/3, 백엔드 update168·169·172)
// 시행일(GRAD_SYNC_FROM)부터 성적, 드랍, 다른 곳에서 수강한 과목, 체크, 고른 판, 목표 평점, TEPS, 학과와 학번을 계정에 맞춘다(account.sync 가 한다).
// 묻기: 이 기기에 정보가 있고 아직 고르지 않았으면 처음 올리기 전에 한 번(sync 의 gradAsk). 로그인한 채로 켰으면 켤 때 팝업 줄에서 처리방침 바뀜 알림 바로 다음,
// 로그인하면 계정 칸이 로그인 뒤로 바뀐 바로 뒤(스낵바 '로그인했어요'는 닫은 뒤). 고르지 않고 닫으면 다음에 켤 때 다시. 계정 화면의 스위치로 언제든 바꾼다.
// 끄면 [남겨 두기](이 기기만) [삭제](계정 정보를 끔 표시로, 다른 기기도 꺼진다). 다른 기기에서 삭제했으면 스위치만 꺼진 채로(알림 없이)
let heldSaid = "", heldTimer = 0;
let acctHoldNow = false; // 방금 로그인·가입한 사용자의 스낵바를 첫 맞추기 뒤로 미룬다(acctHold 가 맞추기를 시작하기 전에 정한다)
let acctFresh = false; // 방금 로그인·가입했다: 첫 맞추기의 묻기는 켤 때 팝업 줄을 기다리지 않고 계정 칸이 바뀐 바로 뒤(178판)
/** 졸업 요건 정보를 아직 고르지 않은 계정이면 첫 맞추기가 묻기를 띄울 수 있다: 로그인·가입 스낵바는 그 뒤로(178판: '로그인했어요'는 닫은 뒤) */
async function acctHold() {
  if (!gradSyncOn() || typeof acct.gradSyncChoice !== "function") return false;
  return (await acct.gradSyncChoice(syncStore).catch(() => "-")) === null;
}
/** 로그인·가입 스낵바(132·177판). hold 면 첫 맞추기가 끝난 뒤, 묻는 팝업이 뜨면 닫은 뒤 */
function acctSaid(text, hold = acctHoldNow) {
  if (!hold) { showSnackbar(text); return; }
  heldSaid = text;
  clearTimeout(heldTimer);
  heldTimer = setTimeout(sayHeld, 10e3); // 맞추기가 늦으면 기다리지 않는다
}
function sayHeld() {
  clearTimeout(heldTimer);
  acctHoldNow = false;
  if (!heldSaid) return;
  const t = heldSaid;
  heldSaid = "";
  showSnackbar(t);
}
/** 이 기기에서 고른 값을 받아 둔다(account.js gradSyncChoice: 정보가 없는 기기는 첫 맞추기 때 묻지 않고 'sync') */
function gradChoiceLoad() {
  if (!acct || !acctUser || typeof acct.gradSyncChoice !== "function") return;
  const uid = acctUser.uid, lib = syncLib || import("./sync.js").then((m) => { syncLib = m; }, () => null); // sync.js 는 account.js 가 이미 받아 두었다(gradOnlyHere 가 쓴다)
  Promise.all([acct.gradSyncChoice(syncStore), lib]).then(([v]) => { if (acctUser && acctUser.uid === uid) gradChoicePut(v); }, () => null);
}
/** 고른 값이 바뀌었다: 계정 화면의 스위치와 이 기기에만 고지(맞추는 기기에서는 두지 않는다) */
function gradChoicePut(v) {
  if (!acctUser) return;
  const was = gradSyncing();
  gradChoice = v === "sync" || v === "local" ? v : null;
  gradChoiceFor = acctUser.uid;
  if (gradChoice) gradAskPending = false; // 골랐다: 고르기 전에 시작한 맞추기가 또 묻자고 했어도 묻지 않는다
  const sw = $("account-list").querySelector('[data-acct="grad"]');
  if (sw) sw.checked = gradChoice === "sync";
  if (screen === "account") paintAcctFoot();
  if (was !== gradSyncing()) gradNotesPaint();
}
/** 이 기기에만 고지(TEPS 칸의 '점수는 이 기기에만 저장돼요', 성적 고지의 '성적은 이 기기에만 저장돼요.')를 지금 값으로 다시 그린다 */
function gradNotesPaint() {
  if (screen === "grad" || screen === "rmap") renderGrad();
  if (deptShown() && dd) paintDeptTeps();
}
/** 친구에게 붙인 이름이 계정과 맞추며 바뀌었다(sync 결과 names, update174): 친구 목록, 보던 친구 시간표 제목과 친구 메뉴를 새 이름으로 */
function frNamesPulled() {
  if (!acctUser || !fr) return; // 목록을 아직 안 받았으면 친구 화면을 열 때 새 이름으로 온다
  frLoad().then(() => {
    const p = frView.uid ? friendPerson(frView.uid) : null;
    if (screen === "friends") paintFriends();
    if (screen === "friend" && p) paintFriendTitle(p);
    if ($("fr-menu").open && p) paintFriendMenu(p);
  }, () => null);
}
/** 계정의 졸업 요건 정보를 받았다(sync 결과 grad): 졸업 요건, 학과와 학번 줄을 다시 그린다. 새 기기는 학과와 학번이 받아진다(update168) */
function gradPulled() {
  if (screen === "grad" || screen === "rmap") renderGrad();
  if (screen === "info") renderInfo();
  if (addActive()) renderAdd(); // 남은 요건 과목
  if (deptShown() && dd && ddKey(dd) === ddFrom) renderDept(deptMode); // 손대지 않은 학과와 학번 화면은 받은 값으로
}
let gradAskPending = false, gradAskSkip = false; // 물을 것이 남았다 / 이번에 켠 동안 고르지 않고 닫았다(다음에 켤 때 다시)
let gaChose = false, goChose = false;
const gradAskDue = () => gradAskPending && !gradAskSkip && !!acctUser && gradSyncOn();
/** sync 가 묻기를 달라고 했다: 방금 로그인했고 팝업이 없으면 바로(계정 칸이 바뀐 뒤), 아니면 켤 때 팝업 줄에서(처음 화면들이 끝난 뒤, 처리방침 바뀜 알림 다음) */
function gradAskWant() {
  const fresh = acctFresh;
  acctFresh = false;
  if (gradAskSkip || gradChoice || $("grad-ask").open) { sayHeld(); return; } // 켠 뒤 한 번 더 맞출 때(syncTwice)는 이미 묻고 있을 수 있다
  gradAskPending = true;
  if (fresh && !firstScreen(screen) && !document.querySelector("dialog[open]") && !updateDue() && !rsDue() && !policyDue()) { showGradAsk(); return; }
  sayHeld();
  launchNotices();
}
function showGradAsk() {
  gradAskPending = false;
  gaChose = false;
  openSheet($("grad-ask"), null);
}
async function gradAskChoose(mode) {
  gaChose = true;
  closeSheet($("grad-ask"));
  try {
    await acct.setGradSync(syncStore, mode);
    gradChoicePut(mode);
    if (mode === "sync") syncNow(); // 이제 올린다(합친다)
  } catch { /* 고른 값이 남지 않았다: 다음에 켤 때 다시 묻는다 */ }
}
$("ga-local").addEventListener("click", () => gradAskChoose("local"));
$("ga-sync").addEventListener("click", () => gradAskChoose("sync"));
$("grad-ask").addEventListener("close", () => {
  if (!gaChose) gradAskSkip = true; // Esc, 뒤로: 이번에는 다시 묻지 않는다(올리지도 않는다)
  sayHeld();
  setTimeout(launchNotices, 400);
});
/** 계정 화면의 스위치: 켜면 이 기기 정보와 계정 정보를 합치고(update169 mergeGrad), 끄면 묻는다(고르지 않고 닫으면 켜진 채, 초점은 스위치) */
$("account-list").addEventListener("change", async (e) => {
  const sw = e.target.closest && e.target.closest('[data-acct="grad"]');
  if (!sw || !acct || !acctUser) return;
  if (!sw.checked) { goChose = false; openSheet($("grad-off"), sw); return; }
  try {
    await acct.setGradSync(syncStore, "sync");
    gradChoicePut("sync");
    syncNow();
  } catch { sw.checked = false; }
});
const gradSwitchBack = () => { const sw = $("account-list").querySelector('[data-acct="grad"]'); if (sw) sw.checked = gradChoice === "sync"; };
$("go-keep").addEventListener("click", async () => { // 남겨 두기: 이 기기만 맞추지 않는다(계정 정보와 다른 기기는 그대로)
  goChose = true;
  try { await acct.setGradSync(syncStore, "local"); gradChoicePut("local"); } catch { gradSwitchBack(); }
  closeSheet($("grad-off"));
});
$("go-del").addEventListener("click", async () => { // 삭제: 계정의 졸업 요건 정보를 끔 표시로 바꾸고 모든 기기의 동기화가 꺼진다(각 기기 정보는 남는다, update172)
  const ok = $("go-del"), d = $("grad-off");
  goChose = true;
  let fail = "";
  if (navigator.onLine === false) fail = "OFFLINE"; // 연결 없이 쓰면 응답을 기다리며 멈춘다
  else {
    ok.disabled = true;
    try { await acct.setGradSync(syncStore, "local", { removeServer: true }); gradChoicePut("local"); } catch (err) { fail = (err && err.code) || "FAILED"; }
    ok.disabled = false;
  }
  closeSheet(d);
  if (!fail) return;
  gradSwitchBack(); // 서버에 쓰지 못했다: 스위치는 켜진 채(181판)
  showSnackbar(fail === "OFFLINE" ? ACCT_ERR.OFFLINE : "졸업 요건 정보를 삭제하지 못했어요");
});
$("grad-off").addEventListener("close", () => { if (!goChose) gradSwitchBack(); }); // 고르지 않고 닫았다(Esc, 뒤로): 취소라 켜진 채

// ---------------------------------------------------------------- 친구(백엔드 update110 account.js·sync.js, 디자인 130판 Friends·FriendTimetable)
// 사용자 11/14 오후 시안을 보고 "나 시간표 탭 안", 숨긴 과목·일정은 회색 칸과 미리보기, 나머지 "그대로". 내 시간표 머리 줄의 친구 버튼(받은 요청이 있으면 빨간 점) → 시간표 탭의
// 하위 화면 '친구'. 로그인 전 → 로그인 카드, 처음 → 닉네임·친구에게 보이는 것·학교 계정 보이기·시작하기, 그다음 머리(내 닉네임·복사·친구 추가)·친구에게 보이는 내 시간표 ›·
// 받은 요청·친구·보낸 요청·차단한 사람. 친구 시간표·미리보기는 하위 화면(읽기만 하는 격자, 숨긴 항목은 회색 칸). 친구에게는 학기마다 대표 시간표의 강좌(과목명·시간·강의실)와
// 일정의 이름·시간, 숨긴 것은 시간만 간다(account.sync 가 올린다)
let fr = null; // { profile: {nick, tag, showSchool?}|null, list: friends() } 받은 것(로그인이 바뀌면 비운다)
let frFor = ""; // fr 을 받은 사람(uid)
let frMe = null; // 친구 기능을 켰는지와 받은 요청 수, 아직 보지 않은 초대 링크로 온 친구 수 { uid, profile, incoming, joined }. 켤 때와 돌아왔을 때는 이것만 받고(frNews), 목록은 친구 화면에서 받는다(서버를 덜 읽게, 백엔드 update200)
let frAsks = 0; // 받기를 시작한 횟수: 목록을 받기 시작했으면 그 전에 묻던 frNews 의 답은 버린다
const frMine = () => (frMe && acctUser && frMe.uid === acctUser.uid ? frMe : null);
let frBusy = false;
// 초대 링크로 왔다: { handle(닉네임#번호), code(살아 있는 링크를 알아보는 값, 옛 링크면 ""), live }. live 는 지금 바로 친구가 될 수 있는지다(디자인 273판, 백엔드 update278). 서버에 묻기 전이면
// undefined 이고, 끝난 링크거나 모르면 null 이라 전처럼 친구 요청을 보낸다. 닉네임이 있으면 묻는 팝업(inviteAsk), 처음이면 '시작하기'가 바로 한다
let frPending = null;
const INVITE_KEPT = "ttw.invite";
/** 아직 답하지 않은 초대(로그인하거나 닉네임을 정하는 동안, 묻는 팝업이 떠 있는 동안)를 이 탭에 적어 두고, 답했으면 지운다. 다른 앱에 다녀오면 아이폰의 Safari 는 페이지를 새로 열기도 해서, 그때마다
 *  초대가 사라져 링크를 다시 찾아 눌러야 했다(QA 12/27). away: 친구 탭을 떠나 있었다(새로 열려도 친구 탭으로 데려가지 않고, 친구 탭을 열면 묻는다). index.html 머리의 스크립트도 이 열쇠를 본다 */
function inviteKeep() {
  const d = $("fr-invite-ask"), v = frPending || (d.open && !d.closing ? friAsk : null);
  try {
    if (v) sessionStorage.setItem(INVITE_KEPT, JSON.stringify({ handle: v.handle, code: v.code, away: tab !== "friends" }));
    else sessionStorage.removeItem(INVITE_KEPT);
  } catch { /* 저장 공간을 못 쓰면 이 화면에서만 */ }
}
/** 적어 둔 초대 { handle, code, away } | null(켤 때 한 번 읽는다) */
function inviteKept() {
  try {
    const v = JSON.parse(sessionStorage.getItem(INVITE_KEPT));
    return v && typeof v.handle === "string" && typeof v.code === "string" ? v : null;
  } catch { return null; }
}
/** 화면에 보일 초대한 사람. 링크의 글은 남이 쓴 것이라 닉네임#번호 꼴일 때만 보인다(아니면 닉네임을 정한 뒤 찾지 못했다고 알린다) */
const inviter = () => (frPending && /^[^#]{2,12}#(?:\d{6}|\d{4})$/.test(frPending.handle) ? frPending.handle : "");
/** 문장 안의 초대한 사람: 줄이 모자라면 번호 앞에서 먼저 바뀐다(handleNodes 의 <wbr> 와 같은 까닭. 사파리는 keep-all 이면 # 앞에서 바꾸지 않는다). 태그로 나누지 않아 스크린리더가 한 번에 읽는다 */
const inviterSay = () => inviter().replace("#", `${ZWSP}#`);
const FR_LOGIN = "친구 시간표는 로그인하면 볼 수 있어요";
const frLead = () => (inviter() ? `로그인하면 ${inviterSay()}의 초대로 친구가 될\u00a0수\u00a0있어요` : FR_LOGIN); // 친구 탭 로그인 카드의 맨 위 한 줄. 로그인하기 전에는 링크가 살아 있는지 몰라서 끝난 링크에도 맞는 말이다
let frStarting = false; // 처음 한 번의 시작하기를 보내는 중(그동안 초대 링크의 묻는 팝업을 미룬다)
let nickBy = 0; // 이때까지 닉네임을 정하는 처음 화면이 뜨면 칸에 커서를 둔다: 친구 탭에서 방금 가입했거나 로그인했다(12/27 QA)
let nickHold = null; // 그 화면이 뜨기를 기다리는 동안 키보드를 올려 둔 칸(nickSoon)
/** 친구 탭에서 가입하기를 눌렀거나 로그인이 끝났다: 닉네임 칸이 생기면 바로 커서를 둔다. held: 누른 그 자리다. 아이폰의 브라우저는 누른 자리에서 둔 초점에만 키보드를 올려서, 서버를 기다리는 동안
 *  보이지 않는 칸으로 먼저 올려 둔다(키보드가 떠 있으면 초점을 옮겨도 그대로다). 아이폰 앱과 안드로이드는 나중에 둔 초점에도 올린다 */
function nickSoon(held = false) {
  if (screen !== "friends") return;
  nickBy = Date.now() + 15e3;
  if (!held || SHELL === "ios" || nickHold || !(HOST_IOS || (/\bMacintosh\b/.test(navigator.userAgent) && navigator.maxTouchPoints > 1))) return;
  const hold = nickHold = h("input", { type: "text", class: "kb-hold", "aria-label": "닉네임", autocomplete: "off" }), end = () => { if (nickHold === hold) nickReady(); };
  document.body.append(hold);
  hold.focus({ preventScroll: true });
  hold.addEventListener("blur", end); // 다른 곳을 눌렀거나 화면을 떠났다
  setTimeout(end, 15e3); // 목록이 오지 않는다
}
/** 기다리기를 끝낸다. to: 초점을 옮길 곳(키보드를 올려 둔 칸보다 먼저 옮겨야 키보드가 내려가지 않는다) */
function nickReady(to = null) {
  const hold = nickHold;
  nickBy = 0;
  nickHold = null;
  if (to) to.focus({ preventScroll: true });
  if (hold) hold.remove();
}
let frErr = ""; // 친구 목록을 못 받았다: OFFLINE(연결되면 저절로 다시) | FAILED(다시 시도)
let syncLib = null; // sync.js(nickProblem·parseHandle)
const NICK_MAX = 12;
// 친구 추가의 오류 줄(130판): 까닭은 말하지 않는다(차단 등)
const FR_ADD_ERR = { NOT_FOUND: "닉네임이나 번호가 맞지 않아요", // 153판(11/17 사용자 '닉네임 + 번호로 친구추가 되게 하고, 현재 닉네임과 다르면 초대 발송이 안되는 걸로', 법무: 지금 닉네임은 보이지 않기)
   SELF: "내 닉네임이에요", ALREADY: "이미 친구예요", OFFLINE: "인터넷에 연결되지 않았어요" };
// 초대 링크로 온 사람은 닉네임을 적은 적이 없다. 처음 온 사람에게는 '맞지 않아요'가 방금 정한 제 닉네임이 틀렸다는 말로 읽혔다(QA 12/27)
const FR_LINK_ERR = { ...FR_ADD_ERR, NOT_FOUND: "초대한 친구를 찾지 못했어요. 링크를 다시 받아 주세요.", SELF: "내 초대 링크예요" };
const FR_ERR = { OFFLINE: "인터넷에 연결되지 않았어요", SIGNED_OUT: "로그인해 주세요" };
const handleText = (p) => (p && p.nick ? `${p.nick}#${p.tag}` : "");
/** 닉네임#번호(번호는 400 text3, 닉네임과 0.25em·0.875em: .t i·.n i·.title i. 띄우는 것은 닉네임 .nk 의 오른쪽). 줄이 모자라면 번호 앞에서 먼저 바뀐다(<wbr>) */
const handleNodes = (p) => (p && p.nick ? [h("span", { class: "nk" }, p.nick), h("wbr"), h("i", {}, `#${p.tag}`)] : ["알 수 없는 사용자"]);
/** 초대 링크('…#friend=닉네임%23482193&k=…')의 { handle: 닉네임#번호, code: k(옛 링크면 "") }. 초대 링크가 아니면 null */
function friendOf(url) {
  const m = /#(?:.*&)?friend=([^&]+)/.exec(String(url || ""));
  try { return m && { handle: decodeURIComponent(m[1]), code: /[#&]k=([0-9A-Za-z]+)/.exec(m.input.slice(m.index))?.[1] || "" }; } catch { return null; }
}
/** 친구 기능을 켰다(로그인하고 닉네임이 있다): 일정 시트에 '친구에게 이름과 시간이 보여요' 한 줄(11/15. 숨기기·보이기는 친구 탭의 미리보기에서) */
const frShare = () => accountOn() && !!frMine()?.profile;
/** 스위치 줄(라벨 전체를 누른다, 129판 꼴): name 으로 change 를 가른다. 보이는 글은 스위치가 이름과 설명으로 읽으니 숨긴다(245판. 드러내 두면 스위치에서 읽은 글을 옆에서 또 읽는다) */
const frSwitch = (name, title, meta, on, attrs = {}) => h("label", { class: "info-row switch-row" },
  h("span", { class: "sw-body", "aria-hidden": "true" }, h("span", { class: "sw-t", id: `${name}-t` }, title), meta ? h("span", { class: "sw-m", id: `${name}-m` }, meta) : null),
  h("input", { type: "checkbox", role: "switch", class: "switch", name, value: "1", "aria-labelledby": `${name}-t`, "aria-describedby": meta ? `${name}-m` : null, checked: on, ...attrs }));
const FR_NOTE = "친구에게 이름과 시간이 보여요. 친구 탭에서 숨길 수 있어요.";
const FR_NOTE_HIDDEN = "친구에게 이름 없이 시간만 회색 칸으로 보여요. 친구 탭에서 바꿀 수 있어요."; // 친구 탭에서 숨긴 일정(디자인 136판)
const frNoteText = () => (custom.key && custom.hidden ? FR_NOTE_HIDDEN : FR_NOTE);
/** 일정 시트의 한 줄을 둘지(법무 11/15 오후 '아니면 사실이 아니라서'): 친구 기능을 켰고, 그 일정이 들어가는 시간표가 친구에게 보일 때만(그 학기 대표 시간표이고
 *  '친구에게 보이기'가 켜짐. 아직 없는 빈 시간표 1은 만들 때 대표가 되면) */
function frNoteOn() {
  if (!frShare()) return false;
  const t = curTt();
  return (t.virtual ? !mine.list.some((x) => x.primary) : !!t.primary) && !t.shareOff;
}
let frShareWas = false;
/** 친구 기능이 켜지거나 꺼졌다(로그인·닉네임·로그아웃): 열린 일정 시트의 알림 줄을 맞춘다(넣던 값은 custom 에 있다) */
function frShareCheck() {
  const on = frShare();
  if (on === frShareWas) return;
  frShareWas = on;
  const note = $("cu-body").querySelector(".cu-fr-note"), want = frNoteOn();
  if ($("custom-sheet").open && !!note !== want) {
    if (note) note.remove();
    else $("cu-body").querySelector(".time-row")?.closest(".cu-field")?.after(h("p", { class: "hide-note cu-fr-note" }, frNoteText()));
  }
}
/** 친구 탭(막대·사이드바)의 빨간 점: 받은 요청이나 아직 보지 않은 '초대 링크로 온 친구'가 있으면(130판 친구 버튼의 점을 11/15 탭으로 옮겼다. 273판). 이름은 '친구, 받은 요청 1, 초대 링크로 온 친구 2' */
function paintFriendTab() {
  const { incoming: asked = 0, joined: came = 0 } = frMine() || {}, news = [asked && `받은 요청 ${asked}`, came && `초대 링크로 온 친구 ${came}`].filter(Boolean);
  for (const b of document.querySelectorAll('.tabbar [data-tab="friends"], .sidebar [data-tab="friends"]')) {
    b.classList.toggle("has-dot", news.length > 0);
    if (news.length) b.setAttribute("aria-label", ["친구", ...news].join(", ")); else b.removeAttribute("aria-label");
  }
}
// 초대 링크로 온 친구(디자인 273판 ⑤): 만든 사람이 다시 수락하지 않아도 친구가 되니 누가 왔는지는 알린다. 빨간 점과 친구 화면의 묶음으로만 알리고, 켤 때 알림 카드와 스낵바는 띄우지 않는다
const frCame = new Set(); // 친구 탭을 연 뒤로 그 묶음에 보인 사람(uid). 탭을 떠나면 비워서(enterTab) 다음부터는 '친구' 묶음에 있다
/** 묶음을 보였다: 서버의 표시를 바로 지워 다른 기기에서 또 알리지 않는다(처리방침 제4조 '알린 후 즉시 삭제'). 못 지웠으면 다음에 목록을 받아 그릴 때 다시 지운다 */
function frCameSeen(uids) {
  fr.list.joined = [];
  if (frMe) frMe.joined = 0;
  paintFriendTab();
  acct.seenJoined(uids).catch(() => null);
}
/** 친구 기능을 켰는지와 받은 요청 수, 아직 보지 않은 초대 링크로 온 친구 수가 왔다: 일정 시트의 줄, 빨간 점, 학교 계정 표시를 끈 계정이면 알림(160판 차례) */
function frTold(profile, incoming, joined = []) {
  frMe = { uid: acctUser.uid, profile, incoming, joined: joined.filter((p) => !frCame.has(p.uid)).length };
  frShareCheck();
  paintFriendTab();
  launchNotices();
}
/** 켤 때와 돌아왔을 때(친구 화면이 아니면): 그것만 받는다. 못 받으면 그대로 두고 다음에 다시 받는다 */
async function frNews() {
  const uid = acctUser.uid, n = ++frAsks;
  try {
    const { profile, incoming, joined } = await acct.friendNews();
    if (n === frAsks && acctUser && acctUser.uid === uid) frTold(profile, incoming, joined);
  } catch { /* 다음에 켜거나 돌아올 때 */ }
}
/** 살아 있는 내 초대 링크 { until, left }. 목록을 받은 뒤에 기한이 지났으면 없는 것이다 */
const frLink = () => { const v = fr && fr.list.invite; return v && Date.parse(v.until) > Date.now() ? v : null; };
/** 지금 바로 친구가 될 수 있는 초대인가 { until, left } | null. 못 읽었으면 끝난 링크로 친다 */
const inviteLive = async (v) => (v && v.code ? acct.invitation(v.handle, v.code).catch(() => null) : null);
/** 목록까지 받는다(친구 화면을 열 때, 고친 뒤) */
async function frLoad() {
  if (!acct || !acctUser) { fr = null; return null; }
  frAsks++;
  if (!syncLib) syncLib = await import("./sync.js").catch(() => null);
  const uid = acctUser.uid;
  // 받지 못한 목록을 빈 목록으로 보이지 않는다(132판). 기기 저장소를 주면 친구 줄마다 내가 붙인 이름 alias(update166, 친구가 닉네임을 바꿨으면 지운다)
  // 이용 제한도 같이 받는다: 알림 카드가 나중에 끼어들면 줄이 밀려 잘못 누른다(210판). 초대 링크가 살아 있는지도: 닉네임 카드의 글이 읽는 사이에 바뀌지 않게(273판)
  const ask = frPending, [me, list, live] = await Promise.all([acct.profile(), acct.friends({ store: syncStore }), inviteLive(ask), rsLoad()]);
  const profile = await rsMatch(me);
  if (!acctUser || acctUser.uid !== uid) return null;
  if (ask) ask.live = live;
  if (!rsNow() && store.get(RS_TOLD, null)?.uid === uid) store.del(RS_TOLD); // 제한이 풀렸다(목록까지 받았으니 연결이 없어 모르는 것이 아니다)
  fr = { profile, list };
  for (const id of frKept.keys()) if (!friendPerson(id)) frKept.delete(id); // 상대가 끊었으면 들고 있던 시간표도 버린다
  frFor = uid;
  frTold(profile, list.incoming.length, list.joined);
  return fr;
}
/** 받지 못한 까닭: 오프라인이면 OFFLINE(연결되면 저절로 다시), 그 밖은 FAILED */
const loadErr = (e) => ((e && e.code === "OFFLINE") || navigator.onLine === false ? "OFFLINE" : "FAILED");
/** 받는 동안·오프라인 한 줄(131판: 그 자리 가운데, 스피너는 받는 동안만). 읽기는 role=status 영역으로 */
const loadLine = (text, spin) => h("div", { class: "fr-load" }, spin ? h("span", { class: "spinner small", "aria-hidden": "true" }) : null, h("span", {}, text));
/** 못 받은 줄과 다시 시도(131판: 후보 목록 아래 '더 찾지 못했어요' 꼴). 읽기는 role=alert 영역으로 */
const failLine = (text, attrs) => h("div", { class: "ranks-more fr-fail" }, h("p", { class: "error-line" }, text), h("button", { type: "button", class: "btn-text", ...attrs }, "다시 시도"));
// 넓은 화면의 두 칸(디자인 199판. 사용자 12/15 '친구 탭은 뭔가 어색함. 수정 좀 해주고'): 680px 부터 왼쪽은 목록(.fr-body, 폰의 첫 화면 그대로), 오른쪽은 고른 시간표(.fr-pane).
// 줄을 누르면 화면을 넘기지 않고 오른쪽만 바뀌고 기록에도 남지 않는다. 오른쪽 칸은 폰의 두 하위 화면(친구 시간표, 친구에게 보이는 내 시간표)에 있는 것을 옮겨 와 쓴다(frPut):
// 학기 선택칸, ⋯, 격자, 스위치가 한 벌이라 그리는 코드와 듣는 코드가 하나다. 폰 폭이 되면 제자리로 돌려놓는다
let frPick = ""; // 오른쪽에 고른 것: 친구 uid | "preview" | ""(고르기 전). 앱을 켠 동안만 기억한다
let frAuto = false; // 친구가 없어 저절로 연 '친구에게 보이는 내 시간표'다: 탭을 다시 열 때 친구가 생겼으면 그 친구로
const frList = h("div", { class: "fr-body" }), frPaneK = h("span", { class: "k" }), frPaneT = h("h2", { id: "fr-pane-title", tabindex: "-1" }), frPaneR = h("div", { class: "r" });
const frPane = h("section", { class: "fr-pane", "aria-labelledby": "fr-pane-title", hidden: true }, h("div", { class: "fr-bar" }, h("div", { class: "t" }, frPaneK, frPaneT), frPaneR));
const frTwo = h("div", { class: "fr-two" }, frList, frPane);
const frKit = Object.entries({ friend: ["friend-sem", "friend-more", "friend-wk"], preview: ["frpv-sem", "frpv-share", "frpv-note", "frpv-wk", "frpv-items"] })
  .map(([what, ids]) => [what, ids.map((id) => ({ el: $(id), home: $(id).parentNode, next: $(id).nextSibling }))]);
/** 오른쪽 칸에 둘 것: "friend" | "preview" | ""(비운다). 그 밖의 것은 제 화면으로 돌아간다 */
function frPut(what) {
  if ((frPane.dataset.what || "") === what) return;
  if (what === "friend") frBare();
  frPane.dataset.what = what;
  for (const [k, parts] of frKit) for (const { el, home, next } of parts) {
    if (k === what) (el.matches("select, button") ? frPaneR : frPane).append(el);
    else if (el.parentNode !== home) home.insertBefore(el, next);
  }
}
/** 친구 탭에 두 칸이 보인다 */
const frSplit = () => screen === "friends" && frTwo.isConnected;
/** 친구 시간표가 보인다: 폰의 하위 화면이거나 넓은 화면의 오른쪽 칸 */
const frShown = () => screen === "friend" || (frSplit() && frPane.dataset.what === "friend");
/** 친구 탭의 머리(.fr-head)를 그렸거나 폭이 바뀌었다(12/27 QA, 라이팅). 닉네임이 길어 번호가 다음 줄로 가면 닉네임 버튼이 남은 폭을 다 차지해서, 복사 아이콘을 번호 바로 뒤로 당긴다.
 *  두 칸이면 오른쪽 머리 줄(.fr-bar)도 왼쪽과 같은 높이로 둬서(style.css --fr-head) 카드의 윗줄을 맞춘다. 오른쪽 격자를 창에 맞추기 전에 부른다(frFillHour). → 그 높이가 바뀌었나 */
function frLevel() {
  const head = screen === "friends" ? $("friends-body").querySelector(".fr-head") : null, was = frTwo.style.getPropertyValue("--fr-head");
  const no = head ? [...(head.querySelector(".n i")?.getClientRects() || [])].pop() : null; // 번호의 끝줄
  if (no) head.querySelector(".fr-copy").style.left = `${Math.min(0, no.right - head.querySelector(".fr-nick").getBoundingClientRect().right)}px`;
  const now = head && frSplit() ? `${head.getBoundingClientRect().height}px` : "";
  frTwo.style.setProperty("--fr-head", now);
  return now !== was;
}
if (document.fonts) document.fonts.addEventListener("loadingdone", () => { if (frLevel()) frRefit(); }); // 닉네임의 글꼴이 늦게 와서 줄이 바뀌었다
/** 목록과 오른쪽 칸을 맞춘다: 고른 것(끊겼거나 처음이면 맨 위 친구, 친구가 없으면 친구에게 보이는 내 시간표)과 그 줄의 표시. 목록을 받는 동안은 비우고, 못 받아도 내 시간표는
 *  이 기기의 것이라 연다. fresh: 그대로인 것도 다시 그린다(탭을 열 때, 창 크기), say: 줄을 눌렀다(알림 영역이 제목과 학기를 읽는다) */
function paintFrPane({ fresh = false, say = false } = {}) {
  if (frLevel()) fresh = true; // 머리 줄의 높이가 바뀌면 격자도 다시 맞춘다
  const known = !!fr && !!acctUser && frFor === acctUser.uid, list = known ? fr.list.friends : [];
  if (known && frPick !== "preview" && !list.some((p) => p.uid === frPick)) { frPick = (list.find((p) => frCame.has(p.uid)) || list[0])?.uid || "preview"; frAuto = !list.length; } // '초대 링크로 온 친구' 묶음이 '친구'보다 위다
  const pick = known ? frPick : frErr ? "preview" : "", what = pick && pick !== "preview" ? "friend" : pick;
  const same = frPane.dataset.what === what && (what !== "friend" || frView.uid === pick);
  frPane.hidden = !pick;
  frPut(what);
  for (const b of frList.querySelectorAll('[data-fr="open"], [data-fr="preview"]')) {
    if ((b.dataset.uid || "preview") === pick) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
  }
  if (what === "friend" && same && !fresh && !say) paintFriendTitle(friendPerson(pick));
  else if (what === "friend") renderFriendTt({ uid: pick, say });
  else if (what === "preview" && (!same || fresh || say)) renderFrPreview(say);
}
/** 친구 화면: 로그인 전 → 로그인 카드, 처음 → 닉네임 정하기, 그다음 친구 목록 */
function renderFriends() {
  frErr = "";
  if (frAuto) { frAuto = false; frPick = ""; }
  paintFriends(true);
  if (!acctUser) return;
  const had = !!(fr && frFor === acctUser.uid);
  if (!had) announce("불러오는 중");
  frLoad().then(() => { frErr = ""; if (screen === "friends") paintFriends(); }, (e) => {
    if (had && fr) { // 전에 받은 목록이 있으면 그대로 둔다. 초대 링크가 살아 있는지도 모르니 끝난 링크로 친다
      if (frPending && frPending.live === undefined) { frPending.live = null; if (screen === "friends") paintFriends(); }
      return;
    }
    frErr = loadErr(e);
    if (screen !== "friends") return;
    paintFriends();
    announce(frErr === "OFFLINE" ? "연결되면 불러와요" : "친구 목록을 불러오지 못했어요", frErr === "OFFLINE" ? "status" : "alert");
  });
}
/** 친구에게 보이는 내 시간표 줄의 값: 미리보기가 처음 여는 학기(지금 보는 학기, 대표 시간표가 없으면 가장 가까운 학기, 132판)의 대표 시간표에서 숨긴 항목 수 */
function hiddenCount() {
  const sem = nearestSem(primarySems(), mine.sem), t = sem ? primaryOf(sem) : null;
  return t ? t.items.filter((it) => it.hidden).length : 0;
}
/** 친구 화면을 그린다. 두 칸이면 왼쪽 목록만 다시 그리고 오른쪽은 바뀐 것만(초점과 펼친 선택칸이 그대로다). fresh: 오른쪽도 다시 */
function paintFriends(fresh = false) {
  const body = $("friends-body"), u = acctUser;
  // 두 칸은 로그인하고 닉네임을 정한 뒤(목록을 받는 동안과 못 받았을 때도). 로그인 카드와 처음 화면은 가운데 좁은 칸
  const two = twoPane.matches && accountWanted() && !!acct && acct.available() && !!u && !(fr && frFor === u.uid && !fr.profile);
  const focus = document.activeElement, inPane = frPane.contains(focus);
  const had = inPane ? (two ? null : frPick === "preview" ? "preview" : `open:${frPick}`) : body.contains(focus) ? (focus.dataset.frk || focus.id) : null; // 좁혀서 오른쪽 칸이 사라지면 그 줄로
  if (!two) frPut("");
  body.classList.toggle("is-two", two);
  if (two && frTwo.parentNode !== body) body.replaceChildren(frTwo);
  const box = two ? frList : body;
  const card = (rows) => h("div", { class: "card info-list" }, h("ul", { class: "list" }, rows.map((r) => h("li", {}, r))));
  // 글 자리를 읽는 글 하나로 덮는다(srRow): 닉네임, #번호, 학교 계정에서 따로 멈추지 않게. 친구 목록의 행은 버튼이라 그 이름이 읽는 글이다
  const who = (p) => h("span", { class: "b" }, srRow(handleText(p) || "알 수 없는 사용자", p.school && SCHOOL_TAG), h("span", { class: "t", "aria-hidden": "true" }, ...handleNodes(p)),
    p.school ? h("span", { class: "m", "aria-hidden": "true" }, SCHOOL_TAG) : null);
  // 친구 목록의 행(177판 친구 이름): 내가 붙인 이름이 있으면 .t 는 그 이름만(번호 없이), .m 은 원래 닉네임#번호와 학교 계정. 받은 요청, 보낸 요청, 차단한 사람은 늘 원래 닉네임#번호(who)
  const friendWho = (p) => (p.alias ? h("span", { class: "b" }, h("span", { class: "t" }, p.alias),
    h("span", { class: "m" }, ...handleNodes(p), ...(p.school ? [` · ${SCHOOL_TAG}`] : []))) : who(p));
  const friendRow = (p) => h("button", { type: "button", class: "fr-row", "data-frk": `open:${p.uid}`, // relive 가 첫 data 값으로 찾는다: 돌아온 초점이 첫 친구로 가지 않게 맨 앞에
    "data-fr": "open", "data-uid": p.uid, "aria-label": [p.alias || "", handleText(p), p.school ? SCHOOL_TAG : ""].filter(Boolean).join(", ") }, friendWho(p), icon(I.right, 20));
  const act = (k, p, text, cls = "btn-text small") => h("button", { type: "button", class: cls, "data-fr": k, "data-uid": p.uid, "data-frk": `${k}:${p.uid}`,
    "aria-label": `${handleText(p)} ${{ 취소: "요청 취소", 풀기: "차단 풀기" }[text] || text}` }, text);
  const section = (title, n, body) => h("section", { class: "fr-section" }, h("h2", { class: "section-title" }, title, n ? h("span", { class: "count" }, String(n)) : null), body);
  // 친구 탭은 로그인 모듈을 받기 전에도 선다(11/15): 받는 동안은 받는 중, 못 받으면 다시 시도, 로그인 설정이 없는 판이면 그 한 줄
  if (!accountWanted()) { box.replaceChildren(); return; }
  if (acct && !acct.available()) { box.replaceChildren(loadLine(ACCT_ERR.NO_CONFIG, false)); return; } // 로그인했는지 알 길이 없어서 아래 '불러오는 중'보다 먼저 본다
  if (!acct || (u === undefined && !acctJoin)) {
    box.replaceChildren(!acct && acctModFailed ? failLine("친구 화면을 불러오지 못했어요", { "data-fr": "retry-mod", "data-frk": "retry" }) : loadLine("불러오는 중", true));
    if (had === "retry") box.querySelector('[data-frk="retry"]')?.focus({ preventScroll: true });
    return;
  }
  if (!u) { // 로그인 카드와 바로 아래 처리방침(136판). 가입 단계면 맨 위 한 줄 대신 머리(175판)
    paintLoginCard(box, () => box.replaceChildren(loginCard(frLead(), false), h("p", { class: "info-foot" })));
    const lead = box.querySelector(":scope > .acct > .acct-lead");
    if (lead && lead.textContent !== frLead()) lead.textContent = frLead(); // 카드가 그대로여도 그새 초대 링크가 왔을 수 있다
    box.querySelector(":scope > .info-foot").replaceChildren(...loginFoot(false)); // 카드가 그대로여도 줄은 다시(그새 시간표를 만들었으면 안내가 생긴다)
    return;
  }
  if (!fr || frFor !== u.uid) { // 받는 동안·오프라인·못 받음(131·132판): 묶음 자리 가운데
    box.replaceChildren(frErr === "FAILED" ? failLine("친구 목록을 불러오지 못했어요", { "data-fr": "retry", "data-frk": "retry" })
      : frErr === "OFFLINE" ? loadLine("연결되면 불러와요", false) : loadLine("불러오는 중", true));
    if (had === "retry") (box.querySelector('[data-frk="retry"]') || $("friends-title")).focus({ preventScroll: true }); // 다시 받는 동안 버튼이 없다: 초점은 제목에
    if (two) paintFrPane({ fresh });
    return;
  }
  if (!fr.profile) {
    // 처음 한 번(130판·153판): 제목, 닉네임(2~12자, #번호는 저절로, 글자 수), 친구에게 보이는 것(학교 계정이면 숨긴 과목 줄 다음 '학교 계정(snu.ac.kr) 표시'),
    // 시작하기(2자 이상이면 켜짐). '학교 계정 보이기' 스위치는 11/17 사용자 '학교계정보이기 삭제. 학교 계정이면 그냥 자동으로 뜨도록'으로 뺐다.
    // 닉네임 카드의 머리 '내 닉네임'(정한 뒤 화면 머리와 같은 말)과 그 아래 설명 줄(172판, 사용자 11/28 '자신의 닉네임을 입력하는 것이라는 게 더 잘 드러나면 좋겠음').
    // 칸의 설명은 설명, 도움말, 오류 차례
    const ok = (t) => h("li", { class: "ok" }, icon(I.check, 16), h("span", {}, t)), no = (t) => h("li", { class: "no" }, icon(I.x, 16), h("span", {}, t));
    const keep = $("fr-nick") ? $("fr-nick").value : "", from = frPending && frPending.live !== undefined ? inviter() : "", join = !!from && !!frPending.live, short = keep.trim().length < 2;
    box.replaceChildren(...[
      h("h2", { class: "fr-ttl" }, "친구 시간표"),
      h("div", { class: "card fr-nick-card" },
        h("label", { class: "fr-nick-head", for: "fr-nick" }, "내 닉네임"),
        // 초대 링크로 왔으면 '시작하기'가 친구 되기(끝난 링크면 요청 보내기)까지 한다. 키보드가 버튼을 가려도 보이게 칸 바로 위에 둔다(272·273판)
        h("p", { class: "fr-nick-desc", id: "fr-nick-desc" }, join ? `시작하면 ${inviterSay()}의 초대로 친구가 되고, 서로 시간표를 볼\u00a0수\u00a0있어요`
          : from ? `닉네임을 정하면 ${inviterSay()}에게 친구 요청을 보내요` : "친구가 나를 추가할 때 쓰는 이름이에요"),
        h("input", { class: "text-input", id: "fr-nick", type: "text", maxlength: String(NICK_MAX), autocomplete: "off", enterkeyhint: "done", value: keep,
          "aria-describedby": "fr-nick-desc fr-nick-help", "aria-errormessage": "fr-nick-err" }), // 설명에는 오류 줄을 보일 때만(nickErrLine)
        h("p", { class: "nick-help", id: "fr-nick-help" }, h("span", {}, "뒤에 #번호가 자동으로 붙어요"), h("span", { id: "fr-nick-count" }, charCount(keep, NICK_MAX))),
        h("p", { class: "error-line", id: "fr-nick-err", hidden: true }, "사용할 수 없는 닉네임이에요")),
      h("div", { class: "card fr-vis-card" }, h("p", { class: "vis-head" }, "친구에게 보이는 것"),
        h("ul", { class: "vis" }, ok("학기마다 대표 시간표의 과목명, 분반, 시간, 강의실"), ok("직접 넣은 일정의 이름과 시간"), ok("숨긴 과목과 일정은 시간만(회색 칸)"),
          u.school ? ok(`${SCHOOL_TAG} 표시`) : null, no("일정의 장소와 메모, 학과와 학번, 성적, 로그인 메일")),
        h("p", { class: "vis-foot" }, "과목과 일정마다 숨기고, 학기마다 끌 수 있어요")),
      h("button", { type: "button", class: "btn-primary fr-start", id: "fr-start", "data-fr": "start", disabled: short, "aria-describedby": from ? "fr-nick-desc" : null }, "시작하기"),
      join ? h("button", { type: "button", class: "btn-text fr-skip", id: "fr-skip", "data-fr": "skip", disabled: short }, "초대 없이 시작하기") : null, // 친구가 되지 않고 시작하는 길(법무 12/27)
    ].filter(Boolean));
    if (had) $(had)?.focus({ preventScroll: true });
    else if (Date.now() < nickBy && !document.querySelector("dialog[open]")) nickReady($("fr-nick")); // 방금 가입했거나 로그인했다
    return;
  }
  nickReady(); // 닉네임이 있는 계정으로 로그인했다
  const L = fr.list, hid = hiddenCount(), link = frLink(), linkSay = link && [untilText(link.until), `남은 인원 ${link.left}명`], news = (L.joined || []).map((p) => p.uid);
  for (const uid of news) frCame.add(uid);
  const came = L.friends.filter((p) => frCame.has(p.uid)), rest = L.friends.filter((p) => !frCame.has(p.uid));
  box.replaceChildren(...[
    h("div", { class: "fr-head" },
      // 내 닉네임(누르면 바꾸기 팝업)과 그 바로 뒤 복사(11/16 사용자: 복사가 친구 추가 옆에 있어 무엇을 복사하는지 알기 어려움)
      h("div", { class: "fr-me" },
        h("button", { type: "button", class: "fr-nick", "data-fr": "nick", "data-frk": "nick", "aria-haspopup": "dialog", "aria-label": `내 닉네임 ${handleText(fr.profile)}, 바꾸기` },
          h("span", { class: "k" }, "내 닉네임"), h("span", { class: "n" }, ...handleNodes(fr.profile))),
        h("button", { type: "button", class: "icon-btn fr-copy", "data-fr": "copy", "data-frk": "copy", "aria-label": "닉네임 복사" }, icon(COPY_ICON, 20))),
      h("button", { type: "button", class: "btn-text with-ic fr-add-btn", "data-fr": "add", "data-frk": "add", "aria-haspopup": "dialog" }, icon(I.plus, 20), "친구 추가")),
    rsCard("rs-t-friends", { "data-fr": "nick", "data-frk": "rename" }),
    card([h("button", { type: "button", class: "info-row", "data-fr": "preview", "data-frk": "preview" }, h("span", {}, "친구에게 보이는 내 시간표"),
      hid ? h("span", { class: "v" }, `숨긴 항목 ${hid}`) : null, icon(I.right, 20))]),
    L.incoming.length ? section("받은 요청", L.incoming.length, card(L.incoming.map((p) => h("div", { class: "fr-row" }, who(p),
      h("span", { class: "acts" }, act("decline", p, "거절"), act("accept", p, "수락", "btn-add")))))) : null,
    came.length ? section("초대 링크로 온 친구", came.length, card(came.map(friendRow))) : null, // 여기 있는 사람은 아래 '친구'에 또 두지 않는다(273판)
    rest.length ? section("친구", rest.length, card(rest.map(friendRow))) : came.length ? null : section("친구", 0, h("div", { class: "card" }, h("p", { class: "fr-empty" }, "친구가 아직 없어요"))),
    link ? section("초대 링크", 0, card([h("div", { class: "fr-row" }, h("span", { class: "b" }, srRow(...linkSay), h("span", { class: "t", "aria-hidden": "true" }, linkSay[0]), h("span", { class: "m", "aria-hidden": "true" }, linkSay[1])),
      h("span", { class: "acts" }, h("button", { type: "button", class: "btn-text small", "data-fr": "uninvite", "data-frk": "uninvite", "aria-label": "초대 링크 취소" }, "취소")))])) : null,
    L.outgoing.length ? section("보낸 요청", L.outgoing.length, card(L.outgoing.map((p) => h("div", { class: "fr-row" }, who(p), h("span", { class: "acts" }, act("cancel", p, "취소")))))) : null,
    L.blocked.length ? section("차단한 사람", 0, card(L.blocked.map((p) => h("div", { class: "fr-row" }, who(p), h("span", { class: "acts" }, act("unblock", p, "풀기")))))) : null,
  ].filter(Boolean));
  if (two) paintFrPane({ fresh }); else frLevel();
  if (had) focusTo(box.querySelector(`[data-frk="${CSS.escape(had)}"]`)); // 돌아와서 다시 받을 때도 없던 테두리가 생기지 않게
  if (news.length) frCameSeen(news);
  inviteAsk();
}
const COPY_ICON = '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6A1.5 1.5 0 0 0 14 4.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/>';
/** 닉네임 칸(처음 화면·내 닉네임 팝업): 글자 수, 2자 이상이면 버튼 켜짐, 오류 줄은 고치면 거둔다 */
function nickInput(input, count, err, btn) {
  const v = input.value;
  count.replaceChildren(...charCount(v, NICK_MAX));
  nickErrLine(input, err, false);
  btn.disabled = v.trim().length < 2;
}
function nickError(input, err) {
  nickErrLine(input, err, true);
  input.focus({ preventScroll: true });
}
/** 오류 줄은 보일 때만 칸의 설명에 잇는다: 숨긴 글도 설명으로 가리키면 읽혀서, 톡백이 멀쩡한 닉네임에도 '사용할 수 없는 닉네임이에요'를 읽었다. 글자를 치는 칸은 aria-errormessage 로도
 *  잇는다(aria-invalid 일 때만 쓰인다): 톡백은 글이 들어 있는 칸의 설명을 읽지 않아서, 까닭 없이 'Invalid entry'만 들렸다(QA 12/25) */
function nickErrLine(input, err, on) {
  err.hidden = !on;
  if (on) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
  const ids = input.getAttribute("aria-describedby").split(" ").filter((id) => id !== err.id);
  input.setAttribute("aria-describedby", (on ? [...ids, err.id] : ids).join(" "));
}
$("friends-body").addEventListener("input", (e) => {
  if (e.target.id !== "fr-nick") return;
  nickInput(e.target, $("fr-nick-count"), $("fr-nick-err"), $("fr-start"));
  if ($("fr-skip")) $("fr-skip").disabled = $("fr-start").disabled;
});
$("friends-body").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
  if (e.target.id === "fr-nick" && !$("fr-start").disabled) { e.preventDefault(); $("fr-start").click(); }
});
/** 친구 일 하나: 부르고 다시 받아 그린다. fail: 까닭을 모르는 실패의 스낵바 글(함수면 스낵바 대신 그것을 부른다). from: 누른 단추(이용 제한 팝업을 닫으면 돌아갈 곳) */
async function frDo(fn, done, fail, from = null) {
  if (frBusy) return false;
  frBusy = true;
  let ok = true;
  try {
    const r = await fn();
    await frLoad().catch(() => null);
    rsPaint();
    if (done) done(r);
  } catch (e) {
    ok = false;
    if (e && e.code === "HELD") rsCaught(e, from);
    else if (typeof fail === "function") fail(e); else showSnackbar(FR_ERR[e && e.code] || fail);
  }
  frBusy = false;
  return ok;
}
/** 닉네임 정하기(처음·바꾸기): 서버가 거르면(BAD_NICK) 칸 아래 오류 줄. 학교 계정 보이기(showSchool)는 넘기지 않는다: 새 프로필은 백엔드가 켜 두고(학교 계정이면 늘 표시,
 *  153판), 전에 끈 값은 그대로 둔다(화면에서 고르는 칸을 뺐다) */
function saveNick(input, err, done) {
  const nick = input.value.trim();
  if (nick === acct.TEMP_NICK || (syncLib && syncLib.nickProblem(nick))) { nickError(input, err); return Promise.resolve(false); }
  return frDo(async () => { const p = await acct.setNick(nick, {}); syncNow(); return p; }, done,
    (e) => { if (e && e.code === "BAD_NICK") nickError(input, err); else showSnackbar(FR_ERR[e && e.code] || "닉네임을 정하지 못했어요"); });
}
$("friends-body").addEventListener("click", (e) => {
  const b = e.target.closest("[data-fr]");
  if (b && b.dataset.fr === "retry-mod") { acctModFailed = false; paintFriends(); startAccount().then(() => { if (screen === "friends") renderFriends(); }); return; }
  if (!b || !acct) return;
  const k = b.dataset.fr, uid = b.dataset.uid;
  const person = () => (fr ? Object.values(fr.list).flat() : []).find((p) => p && p.uid === uid); // 초대 링크(invite)는 없으면 null 이다
  if (k === "retry") { renderFriends(); return; }
  if ((k === "add" || k === "accept" || k === "nick") && rsGate(b, () => rsLive(b)?.click())) return; // 정지된 동안 안 되는 것(210판)
  if (k === "start" || k === "skip") {
    // 처음 한 번: 닉네임을 정하면 그대로 친구 화면(11/17 사용자 '닉네임 입력하고 나서 바로 친구에게 보일 시간표 띄우지 말고 그냥 친구 탭이 기본으로 나오게'.
    // 134판은 미리보기를 한 번 열었다. 친구에게 보이는 것은 이 처음 화면의 '친구에게 보이는 것' 카드가 알리고, 미리보기는 '친구에게 보이는 내 시간표' ›).
    // 초점은 친구 추가. 초대 링크로 열었으면 누구의 초대인지 닉네임 칸 위 설명(.fr-nick-desc)으로 보고 누른 것이라 묻지 않고 바로 친구가 되거나 요청을 보낸다(12/27 QA: 처음 온 사람이
    // 누를 것을 줄인다). '초대 없이 시작하기'(skip)는 닉네임만 정하고 초대는 거둔다
    if (b.disabled || frStarting) return;
    const seen = inviter() && frPending.live !== undefined ? frPending : null, live = seen && seen.live; // 카드에 보인 초대. 누른 때의 글대로 한다(닉네임을 정하는 사이에 목록을 다시 받아 live 가 바뀔 수 있다)
    frStarting = true;
    saveNick($("fr-nick"), $("fr-nick-err"), (p) => {
      announce(`닉네임 ${handleText(p)}`);
      if (screen === "friends") focusTo($("friends-body").querySelector('[data-frk="add"]'));
    }).catch(() => false).then(async (ok) => {
      frStarting = false;
      if (!ok) return;
      if (!seen || seen !== frPending) { inviteAsk(); return; } // 그사이 다른 링크가 왔으면 그것을 묻는다
      frPending = null;
      if (k === "skip") { inviteKeep(); return; }
      const { said, why, met } = await inviteSend({ ...seen, live });
      if (why) frPending = seen; // 닉네임은 정했는데 친구가 되거나 요청을 보내지 못했다: 다시 누를 수 있게 묻는 팝업을 띄운다. 지금 띄울 수 없으면 친구 탭을 다시 열 때 묻는다
      inviteKeep(); // 보내는 동안에는 적어 둔 대로 둔다
      if (said) { inviteSay(said); if (met && screen === "friends" && !document.querySelector("dialog[open]")) focusTo(frRowOf(met)); return; }
      if (!why) return;
      inviteAsk(why);
      if (!$("fr-invite-ask").open) inviteSay(why);
    });
    return;
  }
  if (k === "open" || k === "preview") { // 넓은 화면은 오른쪽 칸만 바꾼다(초점은 누른 줄에 그대로)
    if (k === "preview") frpvSem = ""; // 처음은 지금 보는 학기부터(132판)
    if (k === "open" || frSplit()) { frPick = uid || "preview"; frAuto = false; }
    if (frSplit()) paintFrPane({ say: true }); else if (k === "open") go("friend", { uid }); else go("frpv");
    return;
  }
  if (k === "add") { openFrAdd(b); return; }
  if (k === "nick") { openNickPop(b); return; }
  if (k === "copy") { copyText(handleText(fr.profile)).then((ok) => showSnackbar(ok ? "닉네임을 복사했어요" : "복사하지 못했어요")); return; }
  const p = person();
  if (k === "accept") frDo(() => acct.accept(uid), () => showSnackbar("친구가 됐어요"), "요청을 수락하지 못했어요", b);
  else if (k === "decline") frDo(() => acct.decline(uid), null, "요청을 거절하지 못했어요"); // 거절한 것은 알리지 않는다(상대에게도)
  else if (k === "cancel") frDo(() => acct.cancel(uid), () => announce(`${handleText(p)} 요청을 취소했어요`), "요청을 취소하지 못했어요");
  else if (k === "uninvite") frDo(async () => { await acct.closeInvite(); if (fr) fr.list.invite = null; }, () => { // 묻지 않고 바로 거둔다: 다시 만들 수 있고, 이미 보낸 링크로 온 사람은 요청을 보낸다(273판)
    announce("초대 링크를 취소했어요");
    if (screen === "friends") focusTo(frAddBtn()); // 누른 줄이 없어졌다: 링크를 다시 만드는 곳으로
  }, "초대 링크를 취소하지 못했어요");
  else if (k === "unblock") frDo(() => acct.unblock(uid), () => announce(`${handleText(p)} 차단을 풀었어요`), "차단을 풀지 못했어요");
});

// 친구 추가 팝업(130판): 친구의 닉네임#번호, 초대 링크 보내기, [닫기] [요청 보내기]. 오류 줄은 칸 아래, 보내면 닫고 스낵바
function frAddError(text) {
  $("fra-err").hidden = !text;
  $("fra-err").textContent = text || "";
  if (text) { $("fra-handle").setAttribute("aria-invalid", "true"); $("fra-handle").setAttribute("aria-describedby", "fra-err"); }
  else { $("fra-handle").removeAttribute("aria-invalid"); $("fra-handle").removeAttribute("aria-describedby"); }
}
function openFrAdd(opener) {
  $("fra-handle").value = "";
  $("fra-send").disabled = true; // 칸이 비어 있으면 꺼짐(132판)
  frAddError(null);
  // 초대 링크의 고지(273판, 법무 12/27): 이 글을 보고 아래 두 버튼을 누른 것이 온 사람을 미리 수락하는 것이라, 날과 사람 수, 서로 시간표를 본다는 말, 처리방침 링크를 빼지 않는다.
  // '지금부터': 다시 누르면 이미 보낸 링크도 그때부터 새로 센다
  $("fra-note").replaceChildren(`지금부터 ${acct.INVITE.days}일 안에 링크나 QR로 온 사람은 ${acct.INVITE.people}명까지 바로 친구가 되고, 서로 시간표를 볼 수 있어요`, ...privacyLink());
  openSheet($("fr-add"), opener);
}
const frAddBtn = () => $("friends-body").querySelector('[data-frk="add"]');
let fraBusy = false;
/** 초대 링크 보내기와 QR 코드: 서버에 링크를 만들고(다시 누르면 같은 링크가 그때부터 다시 7일, 10명) 그 주소를 준다. 0.5초가 넘으면 누른 버튼의 아이콘 자리에 스피너, 그동안 다시 누른 것은 넘긴다.
 *  3초 안에 못 만들었거나 오프라인이면 닉네임#번호만 든 옛 링크다: 온 사람이 요청을 보내게 될 뿐이라 오류를 띄우고 멈추는 것보다 낫다. 기다리는 사이에 팝업을 닫았으면 "" */
async function makeInvite(b) {
  if (fraBusy || !acct || !fr || !fr.profile) return "";
  const d = $("fr-add"), uid = frFor, plain = { link: acct.inviteLink(fr.profile), until: null }, ic = b.querySelector("svg");
  const put = (r) => { // 친구 화면의 '초대 링크' 줄
    if (!r.until || !fr || frFor !== uid) return;
    fr.list.invite = r;
    if (screen !== "friends") return;
    paintFriends();
    if (d.open && d.returnTo && !d.returnTo.isConnected) d.returnTo = frAddBtn(); // 목록을 다시 그려서 연 버튼이 사라졌다
  };
  let shown = 0, gone = false;
  const shut = () => { gone = true; };
  fraBusy = true;
  b.setAttribute("aria-busy", "true");
  d.addEventListener("close", shut);
  const timer = setTimeout(() => { shown = performance.now(); ic.replaceWith(h("span", { class: "spinner small", "aria-hidden": "true" })); }, 500);
  const made = acct.openInvite(fr.profile).catch(() => plain);
  const got = await Promise.race([made, sleep(3000)]);
  clearTimeout(timer);
  if (shown) {
    await sleep(Math.max(0, 200 - (performance.now() - shown))); // 한번 뜬 스피너는 200ms 이상
    b.querySelector(".spinner").replaceWith(ic);
  }
  b.removeAttribute("aria-busy");
  d.removeEventListener("close", shut);
  fraBusy = false;
  if (got) put(got); else made.then(put);
  return gone || !d.open || d.closing ? "" : (got || plain).link;
}
$("fra-handle").addEventListener("input", () => { frAddError(null); $("fra-send").disabled = !$("fra-handle").value.trim(); });
// QR 코드(11/17 사용자 'QR 기능은 시간표에서 빼고 친구 추가에 넣어줘'): 친구 추가 팝업 위에 내 초대 링크 QR. 닫으면 친구 추가 팝업 그대로
$("fra-qr").addEventListener("click", async (e) => {
  const b = e.currentTarget, url = await makeInvite(b);
  if (url) openQr(b, url, handleText(fr.profile), "친구 초대 링크 QR 코드");
});
$("fra-handle").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  $("fra-send").click();
});
/** 서버에 묻지 않아도 아는 까닭: 꼴이 맞지 않는다(NOT_FOUND), 내 닉네임이다(SELF), 이미 친구다(ALREADY). 없으면 "". 서버가 찾는 열쇠처럼 대소문자와 띄어쓰기를 가리지 않고 견준다(sync.handleKey) */
function frKnown(text) {
  if (!syncLib) return "";
  const h0 = syncLib.parseHandle(text);
  if (!h0) return "NOT_FOUND";
  const key = syncLib.handleKey(h0.nick, h0.tag), same = (p) => !!(p && p.nick) && syncLib.handleKey(p.nick, p.tag) === key;
  return same(fr && fr.profile) ? "SELF" : fr && fr.list.friends.some(same) ? "ALREADY" : "";
}
/** 닉네임#번호로 요청한다(친구 추가 팝업). v 는 초대 링크로 온 것이다(frPending 꼴): 살아 있다고 보였으면 그 링크로 바로 친구가 되고, 끝난 링크라고 보였으면 링크의 값을 넘기지 않는다
 *  (그사이 다시 살아났어도, 서로 시간표를 본다는 글을 못 본 사람이 바로 친구가 되지 않게). 끝나면 풀린다. 이용 제한에 막혔으면(HELD) 둘 다 부르지 않는다(frDo 가 그 팝업을 띄운다) */
async function frRequest(text, onError, onDone, v = null) {
  const known = frKnown(text), h0 = syncLib ? syncLib.parseHandle(text) : null;
  if (known) { onError(known); return; }
  await frDo(async () => {
    const r = await acct.request(h0 ? `${h0.nick}#${h0.tag}` : text, { code: v && v.live ? v.code : "" });
    if (v && r.accepted) { frPick = r.uid; frAuto = false; } // 넓은 화면은 목록을 다시 그릴 때 오른쪽에 그 친구의 시간표를 연다
    return r;
  }, onDone, (e) => onError((e && e.code) || "FAILED"));
}
$("fra-send").addEventListener("click", () => {
  const text = $("fra-handle").value.trim();
  if (!text || $("fra-send").disabled) { $("fra-handle").focus(); return; }
  frRequest(text, (code) => { frAddError(FR_ADD_ERR[code] || "요청을 보낼 수 없어요"); $("fra-handle").focus(); announce(FR_ADD_ERR[code] || "요청을 보낼 수 없어요", "alert"); },
    (r) => {
      $("fr-add").returnTo = frAddBtn(); // 목록을 다시 그려서 연 단추가 사라졌다
      closeSheet($("fr-add"));
      showSnackbar(r && r.accepted ? "친구가 됐어요" : "요청을 보냈어요");
    });
});
// 초대 링크 보내기(11/15 사용자: 시간표 공유처럼 아래에서 올라오는 공유 시트로): 친구 추가 팝업을 닫고 공유 시트를 친구 초대 꼴로 연다. 닫으면 초점은 친구 탭의 '친구 추가'
$("fra-invite").addEventListener("click", async (e) => {
  const url = await makeInvite(e.currentTarget);
  if (!url) return;
  $("fr-add").returnTo = null;
  openInviteShare(frAddBtn(), url);
});
/** 친구 목록에서 그 사람의 줄 */
const frRowOf = (uid) => $("friends-body").querySelector(`[data-frk="${CSS.escape(`open:${uid}`)}"]`);
/** 초대에 답한다(묻는 팝업, 처음 화면의 '시작하기'): 살아 있는 링크면 친구가 되고, 아니면 요청을 보낸다. 링크가 그사이 끝났으면 살아 있던 것도 요청이 된다(account.request).
 *  → { said: 스낵바로 알릴 결과, why: 하지 못한 까닭(다시 누를 만하다), met: 친구가 된 사람 }. 이용 제한에 막혔으면 모두 "" */
async function inviteSend(v) {
  let said = "", why = "", met = "";
  await frRequest(v.handle, (code) => {
    const text = FR_LINK_ERR[code] || (v.live ? "친구가 되지 못했어요" : "요청을 보낼 수 없어요");
    if (["NOT_FOUND", "SELF", "ALREADY"].includes(code)) said = text; else why = text; // 앞의 셋은 다시 눌러도 같다. 차단은 다른 실패와 갈라 보이지 않게 뒤의 것과 같이 둔다
  }, (r) => { said = r.accepted ? "친구가 됐어요" : "요청을 보냈어요"; if (r.accepted) met = r.uid; }, v);
  return { said, why, met };
}
/** 초대의 결과나 하지 못한 까닭을 스낵바로 알린다. 방금 로그인했으면 첫 맞추기 뒤로 미뤄 둔 '로그인했어요'(acctSaid)는 버린다: 뒤늦게 떠서 이 글을 0.4초 만에 덮었다(QA 12/27) */
function inviteSay(text, aloud = true) {
  heldSaid = "";
  showSnackbar(text);
  if (aloud) announce(text);
}
let friAsk = null; // 묻는 팝업의 초대(frPending 과 같은 꼴)
/** 묻는 팝업의 글과 버튼. 버튼을 누를 수 있게 하고, 방금 하지 못했으면 까닭을 글 아래(요청은 글이 없어 제목 아래)에 적는다 */
function friReady(why = "") {
  const b = $("fri-send"), body = $("fri-body"), join = !!friAsk.live;
  b.removeAttribute("aria-busy");
  b.textContent = join ? "친구 되기" : "요청 보내기";
  body.replaceChildren(...[join && h("p", { id: "fri-text" }, "서로 시간표를 볼 수 있어요"), why && h("p", { class: "error-line", id: "fri-err" }, why)].filter(Boolean));
  body.hidden = !body.firstChild;
}
// 보내는 동안과 못 보냈을 때는 출처 알려 주기 팝업과 같다(sendSrc): 답이 올 때까지 팝업을 두고, 0.5초가 넘으면 스피너, 못 보냈으면 그대로 두어 다시 누른다. 닫아도 보내기는 이어지고 결과는
// 스낵바로 알린다. 전에는 누르면 바로 닫아서, 인터넷이 끊겨 있으면 초대가 사라지고 링크를 다시 눌러야 했다(QA 12/27)
$("fri-send").addEventListener("click", async () => {
  const d = $("fr-invite-ask"), b = $("fri-send"), v = friAsk, here = () => d.open && !d.closing && friAsk === v;
  if (!here() || b.getAttribute("aria-busy") === "true") return;
  let shown = 0;
  friReady();
  b.setAttribute("aria-busy", "true");
  const timer = setTimeout(() => {
    if (!here()) return;
    shown = performance.now();
    b.replaceChildren(h("span", { class: "spinner small", "aria-hidden": "true" }), v.live ? "친구가 되는 중" : "보내는 중");
  }, 500);
  const { said, why, met } = await inviteSend(v);
  clearTimeout(timer);
  if (shown && here()) await sleep(Math.max(0, 200 - (performance.now() - shown))); // 한번 뜬 스피너는 200ms 이상
  if (!here()) { if (said || why) inviteSay(said || why); return; }
  if (said) { // 스낵바를 먼저 띄워 두어야 켤 때 알림이 그사이에 끼어들지 않는다(noticeFree). 열린 팝업 밖은 읽히지 않으니 읽기는 닫힌 뒤에
    if (met) d.returnTo = frRowOf(met) || d.returnTo; // 닫으면 초점은 그 친구의 줄로
    inviteSay(said, false);
    d.addEventListener("close", () => announce(said), { once: true });
    closeSheet(d);
    return;
  }
  friReady(why);
  if (!why) return;
  announce(why, "alert");
  focusTo(b);
});
// 내 닉네임 팝업(153판, 11/17 사용자 '닉네임을 바꿔도 번호는 그대로 문구 삭제', '번호바꾸기 부탁 삭제 -> 개인적으로 아는 사람만 바꿔줄 거임', '학교계정보이기 삭제'):
// 닉네임 칸과 오른쪽 글자 수 '2/12'만, [닫기] [저장]. 바꾸는 횟수는 백엔드가 막는다. 관리자가 붙인 임시 닉네임이면 칸을 비워 둔다(210판)
function openNickPop(opener) {
  const p = rsMine();
  if (!p && !rsNow()) return;
  const nick = p && p.nick !== acct.TEMP_NICK ? p.nick : "";
  $("frn-body").replaceChildren(
    h("div", { class: "tn-field" }, h("label", { class: "field-label", for: "frn-nick" }, "닉네임"),
      h("input", { class: "text-input", id: "frn-nick", type: "text", maxlength: String(NICK_MAX), autocomplete: "off", enterkeyhint: "done", value: nick,
        "aria-describedby": "frn-help", "aria-errormessage": "frn-err" }),
      h("p", { class: "nick-help", id: "frn-help" }, h("span", { id: "frn-count" }, charCount(nick, NICK_MAX))),
      h("p", { class: "error-line", id: "frn-err", hidden: true }, "사용할 수 없는 닉네임이에요")));
  $("frn-save").disabled = !nick;
  openSheet($("fr-nick-pop"), opener);
}
$("frn-body").addEventListener("input", (e) => { if (e.target.id === "frn-nick") nickInput(e.target, $("frn-count"), $("frn-err"), $("frn-save")); });
$("frn-body").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229 || e.target.id !== "frn-nick") return;
  e.preventDefault();
  if (!$("frn-save").disabled) $("frn-save").click();
});
$("frn-save").addEventListener("click", () => {
  const input = $("frn-nick"), p = rsMine(), d = $("fr-nick-pop");
  if (!input) return;
  if (p && input.value.trim() === p.nick && p.nick !== acct.TEMP_NICK) { closeSheet(d); return; } // 바꾼 것이 없다
  saveNick(input, $("frn-err"), (q) => {
    const say = () => announce(`닉네임 ${handleText(q)}`);
    if (!d.open) { say(); return; }
    // 목록을 다시 그려서 연 단추가 사라졌다: 초점은 새로 그린 내 닉네임, 계정 화면이면 제목(210판). 읽기는 팝업이 닫힌 뒤에(열린 팝업 밖은 읽히지 않는다)
    d.returnTo = screen === "account" ? $("account-title") : $("friends-body").querySelector('[data-frk="nick"]');
    d.addEventListener("close", say, { once: true });
    closeSheet(d);
  });
});

// 이용 제한 알림(디자인 210판, 글은 라이팅 12/17, 법무와 백엔드 12/17 account.restriction): 관리자가 닉네임을 임시 닉네임으로 바꿨거나 이용을 정지한 본인에게만 친구 화면의 내 닉네임 아래와
// 계정 화면의 첫 카드로 무엇이 언제까지 안 되는지, 사유, 이의를 보낼 주소를 보인다. 메일은 따로 보내지 않아서(이 알림이 없는 옛 판만 예외, docs/account.md) 본인이 알 길은 이것뿐이다. 정지된 동안 안 되는 것(친구 추가, 요청 수락, 닉네임
// 바꾸기, 닉네임 신고)은 흐리게 하지 않고, 누르면 하던 일 대신 같은 글이 팝업으로 뜬다. 임시 닉네임만이면 카드의 새 닉네임 정하기로 바로 바꾼다. 켜는 날(12/31)은 account.js 에 있다
let rs = null; // { rename(임시 닉네임이고 새로 정하지 않았다), hold(정지된 동안), why(이용약관 제6조의 몇 호), until } | null
let rsFor = "", rsMe = null; // 그것을 받은 계정(uid)과 그 닉네임(친구 목록을 아직 안 받았을 때 쓴다)
let rsTimer = 0, rsBusy = false, rsAsk = null, rsDrawn = ""; // rsAsk: 묻는 중인 것 { uid, p }, rsDrawn: 마지막으로 그린 카드의 내용(rsKey)
// 켤 때 팝업(디자인 212판, 사용자 12/17 '알림까지도'): 카드는 그 화면에 가야 보여서, 앱을 켰을 때와 돌아왔을 때 같은 글을 #rs-pop 으로 한 번 더 알린다(차례는 launchNotices). 제한마다 한 번이다:
// 본 것을 계정과 함께 이 기기에 적어 두고 그대로면 다시 띄우지 않는다. 두 화면에서 카드를 봤거나 막힌 것을 눌러 팝업을 봤어도 본 것이다. 둘 다였다가 정지가 끝나면 새 닉네임을 정할 수 있게 된 것을 한 번 더 알린다
const RS_TOLD = "restrictTold"; // account.restriction 의 답에 uid 를 더한 것(rsNote). 폰 알림을 보내는 쪽도 이것을 본다
let rsRun = 0, rsTill = 0, rsShown = null; // 도는 중인 rsCheck 의 수, 다른 켤 때 알림이 답을 기다려 주는 끝 때, 떠 있는 팝업이 알리는 것(rsNote)
/** 내 닉네임 { nick, tag }. 아직 모르면 null */
const rsMine = () => (fr && acctUser && frFor === acctUser.uid ? fr.profile : rsMe);
/** 지금 알릴 것. 정지가 끝났으면 다시 묻기 전이라도 뺀다 */
function rsNow() {
  if (!rs) return null;
  const hold = rs.hold && Date.parse(rs.until) > Date.now();
  return hold || rs.rename ? { ...rs, hold } : null;
}
const rsHeld = () => !!rsNow()?.hold;
const rsKey = () => JSON.stringify([rsNow(), rs && rsMine()]);
const rsNote = (r) => ({ uid: rsFor, rename: !!r.rename, hold: !!r.hold, why: r.why, until: r.hold ? r.until : null });
const rsTold = (r) => JSON.stringify(store.get(RS_TOLD, null)) === JSON.stringify(rsNote(r));
/** 팝업으로 알릴 것. 이미 봤거나, 카드가 있는 두 화면이거나, 아직 묻는 중이면(이의 제기 메일의 제목에 넣을 닉네임까지 받는다) null */
function rsDue() {
  const r = rsRun || !acctUser || screen === "friends" || screen === "account" ? null : rsNow();
  return r && !rsTold(r) ? r : null;
}
/** 로그인돼 있던 기기를 켰고 아직 답을 모른다: 다른 켤 때 알림이 1.5초까지 기다려 준다. 넘으면 그것부터 뜨고 이 팝업은 그다음이다 */
const rsWait = () => Date.now() < rsTill && !acctModFailed && (acctUser === undefined || rsRun > 0);
function rsPut(r) {
  clearTimeout(rsTimer);
  rs = r;
  rsFor = acctUser ? acctUser.uid : "";
  if (!r) rsMe = null;
  else if (r.hold) rsTimer = setTimeout(rsCheck, Math.min(Math.max(0, Date.parse(r.until) - Date.now()) + 500, 864e5)); // 정지가 끝나면 카드를 지운다. 하루가 넘게 남았으면 하루 뒤에 다시
}
/** 묻는다(제한이 없는 계정은 account 가 하루에 한 번만 서버에 묻는다). 못 받으면 알던 것 그대로. 묻는 중이면 그 답을 같이 쓴다(앱으로 돌아오면 친구 목록도 같은 때에 묻는다) */
function rsLoad() {
  const u = acctUser;
  if (!u || !acct || typeof acct.restriction !== "function") return Promise.resolve();
  if (rsAsk && rsAsk.uid === u.uid) return rsAsk.p;
  const ask = { uid: u.uid, p: acct.restriction({ store: syncStore }).catch(() => undefined).then((r) => {
    if (rsAsk === ask) rsAsk = null;
    if (r !== undefined && acctUser && acctUser.uid === u.uid) rsPut(r);
  }) };
  rsAsk = ask;
  return ask.p;
}
/** 앱을 켜 둔 사이에 바뀐 닉네임과 제한을 맞춘다. p: 지금 아는 내 닉네임. 맞는 닉네임을 준다 */
async function rsMatch(p) {
  const temp = !!p && p.nick === acct.TEMP_NICK;
  if (temp && !(rs && rs.rename)) await rsLoad(); // 닉네임이 먼저 바뀌어 왔다
  else if (rs && (!p || (rs.rename && !temp))) return (await acct.profile().catch(() => null)) || p; // 화면은 옛 닉네임을 보이고 있다
  return p;
}
/** 다시 묻고 달라졌으면 그린다: 로그인됐을 때(켤 때), 앱으로 돌아왔을 때, 계정 화면을 열 때, 막힌 것을 눌렀을 때, 정지가 끝날 때. 다른 화면에서 새로 알게 됐으면 팝업으로 알린다 */
async function rsCheck() {
  if (!acctUser || !acct) return;
  const uid = acctUser.uid;
  rsRun += 1;
  await rsLoad();
  const list = fr, p = await rsMatch(rsMine());
  rsRun -= 1;
  if (!acctUser || acctUser.uid !== uid) return;
  if (list && list === fr) fr.profile = p; else if (rs) rsMe = p;
  if (rsKey() !== rsDrawn) rsPaint();
  if (launchBegun && !rsBusy && rsDue()) launchNotices(); // rsBusy: 막힌 것을 눌러서 그 팝업이 곧 뜬다
}
function rsPaint() {
  if (screen === "friends") paintFriends();
  else if (screen === "account") renderAccount();
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) rsCheck(); });
/** 끝나는 때 '1월 7일 14:32까지'(이용 정지, 내 초대 링크) */
const untilText = (iso) => { const d = new Date(iso); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${hm(d.getHours() * 60 + d.getMinutes())}까지`; };
/** 알림의 글: 제목 두 덩이(좁으면 둘 사이에서 줄을 바꾼다)와 본문 */
function rsWords(r) {
  const two = (a, b) => [h("span", {}, a), " ", h("span", {}, b)];
  if (!r.hold) return [two("닉네임이", "임시 닉네임으로 바뀌었어요"), ""];
  const cant = "친구 추가, 요청 수락, 닉네임\u00a0변경과 신고를 할 수 없어요"; // '닉네임 변경과'는 한 줄에(238판)
  return [two(untilText(r.until), "친구 기능 일부가 정지됐어요"),
    r.rename ? `${cant}. 닉네임도 임시 닉네임으로 바뀌었고, 정지가 끝나면 새로 정할 수 있어요.` : cant];
}
/** 사유와 이의 제기. 메일 제목에 닉네임#번호를 넣는다: Apple 계정은 메일이 없어서 누가 보냈는지 알 길이 없다 */
function rsList(r) {
  const mail = `mailto:${DEV_MAIL}?subject=${encodeURIComponent(["[이용 제한]", rsMine() && `닉네임 ${handleText(rsMine())}`].filter(Boolean).join(" "))}`;
  return h("dl", { class: "rs-list" },
    h("dt", {}, "사유"), h("dd", {}, acct.RESTRICT_WHY[r.why - 1], h("a", { class: "rs-rule", href: `${TERMS_URL}#a6`, target: "_blank", rel: "noopener" }, `이용약관 제6조 ${r.why}호`)),
    h("dt", {}, "이의 제기"), h("dd", {}, h("a", { href: mail }, DEV_MAIL)));
}
/** 첫 카드. 알릴 것이 없으면 null. attrs: 새 닉네임 정하기 단추에 붙일 것(화면마다 누른 것을 듣는 이름이 다르다) */
function rsCard(id, attrs) {
  const r = rsNow();
  rsDrawn = rsKey();
  if (!r) return null;
  if (!rsTold(r)) store.set(RS_TOLD, rsNote(r)); // 카드를 봤다
  const [title, body] = rsWords(r);
  return h("section", { class: "card rs-card", "aria-labelledby": id }, h("h2", { class: "rs-title", id }, title), body ? h("p", { class: "rs-body" }, body) : null, rsList(r),
    r.hold ? null : h("button", { type: "button", class: "btn-secondary", "aria-haspopup": "dialog", ...attrs }, "새 닉네임 정하기"));
}
/** 팝업의 그림과 글, 버튼(켤 때 알림 카드, 238판): 정지됐으면 [확인] 하나, 임시 닉네임만이면(켤 때만 뜬다) [새 닉네임 정하기] 아래에 글자 버튼 [닫기] */
function rsFill(r) {
  const [title, body] = rsWords(r), hold = !!r.hold, close = $("rs-close");
  $("rs-art-stop").hidden = !hold;
  $("rs-art-nick").hidden = hold;
  $("rs-title").replaceChildren(...title);
  $("rs-text").textContent = body;
  $("rs-text").hidden = !body;
  $("rs-body").replaceChildren($("rs-text"), rsList(r));
  $("rs-rename").hidden = hold;
  close.textContent = hold ? "확인" : "닫기";
  close.className = hold ? "btn-primary" : "btn-text";
  close.parentElement.classList.toggle("is-one", hold);
}
/** 알림의 팝업: 정지된 동안 안 되는 것을 눌렀을 때, 켤 때와 앱으로 돌아왔을 때. 열린 시트와 메뉴는 닫는다. 닫으면 초점은 opener, 없으면 화면 제목 */
function rsShow(opener) {
  const r = rsNow(), below = topSheet();
  if (!r) return;
  rsFill(r);
  rsShown = rsNote(r);
  if (below) below.returnTo = null;
  openSheet($("rs-pop"), opener || $(screen === "account" ? "account-title" : "friends-title"));
}
$("rs-pop").addEventListener("close", () => {
  if (rsShown) store.set(RS_TOLD, rsShown);
  rsShown = null;
  setTimeout(launchNotices, 400); // 다음 켤 때 알림
});
// 새 닉네임 정하기: 친구 탭의 첫 화면에서 내 닉네임 팝업을 연다. 저장하면 바뀐 닉네임이 그 화면 맨 위에 보인다
$("rs-rename").addEventListener("click", () => {
  const d = $("rs-pop");
  d.returnTo = null; // 초점은 내 닉네임 팝업으로
  closeSheet(d);
  goFriends(() => openNickPop($("friends-title")));
});
/** 친구 탭의 첫 화면으로 가서 then 을 부른다. 친구 시간표나 친구 탭에서 연 정보를 보던 중이면 그 첫 화면까지 기록을 되돌린다 */
function goFriends(then) {
  if (screen === "friends") { then(); return; }
  if (tab === "friends" || (tab === "info" && infoFrom === "friends")) {
    window.addEventListener("popstate", () => viewDone.then(then), { once: true });
    history.go(baseDepth("friends") - depth);
    return;
  }
  stacks.friends.length = 1;
  switchTab("friends", then);
}
/** 목록을 다시 그렸으면 새로 그린 그 단추 */
const rsLive = (el) => (!el || el.isConnected ? el : el.dataset.frk ? $("friends-body").querySelector(`[data-frk="${CSS.escape(el.dataset.frk)}"]`) : null);
/** 정지된 동안 안 되는 것을 눌렀다: 다시 물어 그대로면 팝업을 띄우고, 그사이 풀렸으면 누른 일(run)을 한다. 답이 1.5초 안에 안 오면 알던 대로. 정지되지 않았으면 false: 부른 쪽이 그대로 한다 */
function rsGate(opener, run) {
  if (!rsHeld()) return false;
  if (rsBusy) return true;
  rsBusy = true;
  const at = screen;
  Promise.race([rsCheck(), sleep(1500)]).catch(() => null).then(() => {
    rsBusy = false;
    if (screen !== at) return; // 기다리는 사이에 떠났다
    if (rsHeld()) rsShow(rsLive(opener)); else run();
  });
  return true;
}
/** 켜 둔 사이에 정지되어 서버가 막았다(HELD): 못 했다는 글 대신 그 팝업을 띄우고 카드를 더한다. from: 누른 단추(사파리는 누른 단추에 초점을 주지 않는다). 팝업에서 눌렀으면 그 팝업을 연 단추 */
async function rsCaught(e, from = null) {
  const d = topSheet(), opener = d ? d.returnTo : from;
  const put = () => rsPut({ rename: !!rs && rs.rename, hold: true, why: e.why, until: e.until });
  put();
  rsBusy = true;
  await Promise.race([rsCheck(), sleep(1500)]).catch(() => null); // 닉네임도 바뀌었는지
  rsBusy = false;
  if (!rsHeld()) put(); // 막히기 전에 묻던 답이 이제 왔다
  if (rsKey() !== rsDrawn) rsPaint(); // 1.5초 안에 답이 안 왔다
  if (rsHeld()) rsShow(rsLive(opener));
}

// 친구 시간표(하위 화면 'friend', 130판 FriendTimetable): 상단 바 '민지#0420'·⋯, 학기(친구가 대표 시간표를 둔 학기만. 처음은 앱의 학기, 없으면 가장 가까운 학기)와 '대표 시간표',
// 읽기만 하는 격자(친구의 일정은 이름·시간만, 숨긴 것은 회색 칸). 그 학기에 보일 시간표가 없으면 '이 학기 시간표가 없어요'(끈 것을 알리지 않는다)
let frView = { uid: "", terms: null, sem: "", failed: "" }; // late: 받기 시작한 지 0.5초가 넘어 '불러오는 중'을 보인다
// 한 번 본 친구의 시간표는 앱을 켠 동안 들고 있다가 바로 그리고, 받은 지 1분이 넘었으면 뒤에서 다시 받아 바뀌었을 때만 고쳐 그린다(QA 12/17: 넓은 화면에서 친구를 번갈아 누르면
// 누를 때마다 격자가 비었다가 다시 나왔고, 그때마다 서버를 읽었다). 기기에는 저장하지 않고, 끊거나 차단한 친구의 것은 바로, 로그아웃하면 다 버린다
const FR_FRESH = 60e3;
const frKept = new Map(); // uid → { terms, at }
const frAsked = new Map(); // uid → 받는 중인 약속(같은 친구를 겹쳐 받지 않는다)
let frSpan = [], frGap = 0, frSem = ""; // 앞에 그린 친구 격자의 요일과 시각(renderWeek 의 항목 꼴), 시간이 없는 강의의 줄이 쓴 높이, 학기 칸에 보이는 학기. 받는 동안과 글만 있을 때도 그대로 둔다(205판)
/** 들고 있던 친구 시간표를 버린다. uid 가 없으면 다(받는 중이던 것도 다음에 로그인한 사람이 이어받지 않게 잊는다) */
function frForget(uid = "") {
  if (uid) frKept.delete(uid); else { frKept.clear(); frAsked.clear(); frCame.clear(); }
  if (!uid || frView.uid === uid) frView = { uid: "", terms: null, sem: "", failed: "" };
}
/** 친구 격자를 새로 연다: 앞에 본 친구의 테마, 시각, 학기를 남기지 않는다. 넓은 화면에서 줄을 바꿔 누를 때는 받을 때까지 그대로 둔다(내 테마로 돌아갔다가 바뀌면 두 번 번쩍인다, 205판) */
function frBare() {
  setFriendLook($("friend-wk"), "");
  frSpan = [];
  frGap = 0;
  frSem = "";
}
function frAsk(uid) {
  const who = acctUser && acctUser.uid;
  if (!frAsked.has(uid)) {
    frAsked.set(uid, acct.friendTimetables(uid).then((terms) => {
      if (who && acctUser && acctUser.uid === who && friendPerson(uid)) frKept.set(uid, { terms: terms || [], at: Date.now() });
      return terms || [];
    }).finally(() => frAsked.delete(uid)));
  }
  return frAsked.get(uid);
}
let frCourse = null; // 열린 과목 정보 팝업(#frc-pop): { t, key }. 아래 openFriendCourse
/** 친구 사본 한 학기 → 격자에 그릴 시간표(T 꼴). 강좌는 친구가 보인 수업 그대로(own: 이 기기의 편람과 견주지 않는다), 숨긴 항목은 시간만(hidden, 회색 칸) */
function friendTt(copy) {
  // 친구 사본은 남이 서버에 쓴 자료라 꼴부터 본다(보안 점검 update143: 고친 앱이 이상한 꼴을 올려도 친구 화면이 멈추지 않게. 나머지는 parseList 가 다듬는다)
  const list = Array.isArray(copy.items) ? copy.items.filter((x) => x && typeof x === "object") : [];
  const msOf = (x) => (Array.isArray(x.meetings) ? x.meetings.filter((m) => m && typeof m === "object") : []);
  const items = list.filter((x) => !x.hidden).map((x, i) => {
    const ms = msOf(x).map((m) => [m.day, m.start, m.end, m.building || "", m.room || ""]);
    const color = Number.isInteger(x.color) ? { color: x.color } : {};
    return x.course ? { course: x.course, no: x.no, name: x.name, base: ms, own: ms, ...color } : { custom: `f${i}`, title: x.title, meetings: ms, ...color };
  });
  // 숨긴 항목은 시간만: 같은 요일에 겹치는 것은 한 칸으로 합친다(이른 시작~늦은 끝, 몇 개가 겹쳤는지 보이지 않게. 131판). 보이는 칸과의 겹침은 반씩 그대로
  const hid = list.filter((x) => x.hidden).flatMap(msOf).map((m) => [m.day, m.start, m.end]).filter((m) => m[2] > m[1])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [];
  for (const m of hid) {
    const last = merged[merged.length - 1];
    if (last && last[0] === m[0] && m[1] < last[2]) last[2] = Math.max(last[2], m[2]);
    else merged.push([...m]);
  }
  if (merged.length) items.push({ custom: "hidden", title: "숨긴 항목", meetings: merged.map(([d, a, b]) => [d, a, b, "", ""]), hidden: true });
  // 사본의 시간표 이름(title)은 쓰지 않는다(친구 화면은 '대표 시간표'. 법무 11/28: 쓰지 않으면 사본에서 뺀다, 백엔드)
  return T.parseList([{ v: T.VERSION, id: `friend-${copy.sem}`, sem: copy.sem, created: copy.updated, updated: copy.updated, items }], copy.sem)[0] || null;
}
/** 내 대표 시간표 → 친구에게 가는 사본 꼴(미리보기. 백엔드 sync.friendItems 와 같은 것을 보이고 숨긴 것은 시간만) */
function myFriendCopy(t) {
  const items = t.items.map((it) => {
    const ms = (it.custom ? it.meetings : it.own || it.base || []).map((m) => ({ day: m[0], start: m[1], end: m[2], building: it.custom ? "" : String(m[3] || ""), room: it.custom ? "" : String(m[4] || "") }));
    if (it.hidden) return { hidden: true, meetings: ms.map(({ day, start, end }) => ({ day, start, end })) };
    const color = Number.isInteger(it.color) ? { color: it.color } : {};
    return it.custom ? { title: it.title, meetings: ms, ...color } : { course: it.course, no: it.no, name: it.name, meetings: ms, ...color };
  });
  return { sem: t.sem, items, updated: t.updated }; // 시간표 이름은 친구에게 가지 않는다(법무 11/28)
}
/** 읽기만 하는 격자(친구 시간표·미리보기). 없으면 격자 자리에 한 줄. tap: 과목 칸을 눌러 과목 정보 팝업(친구 시간표만, 173판) */
function frGrid(box, t, empty, fit = false, tap = false) {
  if (!t) {
    box.style.removeProperty("--hour-h");
    box.replaceChildren(h("p", { class: "fr-wk-empty" }, empty));
    return;
  }
  const entries = ttEntries(t);
  // 칸 색은 늘 과목별(친구 사본의 칸 색 번호. 사본에는 교과구분이 없어 교과구분별로 칠하면 모두 기타 색이었다), 친구 화면은 창에 맞춘 높이(fit)
  renderWeek(t, entries, clashKeys(entries), { box, ...(fit ? { fit: true } : { hourPx: MINE_HOUR_MIN * remPx() }), still: true, tapCourses: tap, grayHidden: true, colors: "item" });
}
// 친구 사본의 테마(update141 account.js friendLook): 격자 카드를 그 테마의 토큰으로 칠한다(style.css .look-*. 11/20 사용자 '친구 시간표는 친구의 테마로 보여줘야 함.
// 내 테마로 적용하지 말고'). 모르는 값·옛 판 사본(look 없음)은 보는 사람의 테마
const FRIEND_LOOKS = ["light", "dark", "xmas"];
function setFriendLook(box, look) {
  for (const l of FRIEND_LOOKS) box.classList.toggle(`look-${l}`, l === look);
}
/** 학기 선택칸: 학기 목록과 고른 학기. 학기가 하나여도 끄지 않고 펼치면 그 하나가 뜬다(11/20 사용자 '2026년 2학기를 눌러도 펼쳐지는 게 안 뜸.
 *  아예 안 띄우지 말고 대신에 펼쳐지도록 바꿔주고, 목록에 하나만 뜨는 방식으로'). 차례는 여기서 새 학기가 앞으로 맞춘다(semRank: 1학기 < 여름 < 2학기 < 겨울.
 *  친구 사본은 학기 글자 차례로 와 여름학기가 2학기 앞에 섰다. 11/20 사용자 '이거 순서 왜 이럼') */
function frSemSelect(sel, sems, cur) {
  const list = [...sems].sort((a, b) => semRank(b) - semRank(a));
  sel.replaceChildren(...list.map((s) => h("option", { value: s }, semesterLabel(s))));
  sel.value = cur;
  sel.disabled = false;
  fitSelect(sel);
}
/** 학기의 차례(1학기 < 여름 < 2학기 < 겨울) */
const semRank = (s) => { const [y, k] = String(s).split("-"); return Number(y) * 4 + ({ 1: 0, S: 1, 2: 2, W: 3 }[k] ?? 0); };
/** 앱의 학기, 없으면 가장 가까운 학기 */
function nearestSem(sems, want) {
  if (sems.includes(want)) return want;
  return [...sems].sort((a, b) => Math.abs(semRank(a) - semRank(want)) - Math.abs(semRank(b) - semRank(want)))[0] || "";
}
function friendPerson(uid) {
  return fr && fr.list.friends.find((x) => x.uid === uid);
}
/** 친구 시간표 상단 바 제목(177판): 내가 붙인 이름이 있으면 그 이름만, 없으면 닉네임#번호. ⋯ 의 이름도 같은 이름으로 */
function paintFriendTitle(p) {
  const nodes = () => (p && p.alias ? [p.alias] : handleNodes(p));
  $("friend-title").replaceChildren(...nodes());
  $("friend-more").setAttribute("aria-label", `${(p && p.alias) || handleText(p) || "친구"} 메뉴`);
  if (frPane.dataset.what === "friend") { frPaneK.textContent = "대표 시간표"; frPaneT.replaceChildren(...nodes()); } // 오른쪽 칸의 머리 줄
}
/** extra.say: 넓은 화면에서 줄을 눌렀다. 오른쪽 칸은 새 화면이 아니라 초점이 가지 않으니 다 그린 뒤 제목과 학기를 읽는다. 저절로 열 때는 읽지 않는다(목록을 읽는 것과 겹친다) */
function renderFriendTt(extra = {}) {
  const uid = extra.uid || frView.uid, p = friendPerson(uid), side = screen === "friends";
  const say = (text, kind) => { if (!side) announce(text, kind); else if (extra.say) announce(`${(p && p.alias) || handleText(p)}, ${text}`, kind); };
  const sayTerm = () => { if (side) say([frView.sem && semesterLabel(frView.sem), frView.tt ? "" : "이 학기 시간표가 없어요"].filter(Boolean).join(", ")); };
  paintFriendTitle(p);
  $("friend-more").hidden = !p;
  const kept = p && frKept.get(uid);
  if (frView.uid !== uid) {
    frView = { uid, terms: null, sem: "", failed: "" };
    if (!side) frBare();
    if (kept) frTerms(kept.terms);
  }
  const view = frView, fetch = !!p && !!acct && (!view.terms || !kept || Date.now() - kept.at > FR_FRESH);
  if (fetch) view.failed = ""; // 다시 받는다(돌아왔을 때 지난 실패를 지운다)
  else if (!view.terms) view.late = true; // 받을 수 없다(목록에 없는 친구)
  paintFriendTt();
  if (view.terms || !fetch) sayTerm();
  if (!fetch) return;
  let lateAt = 0; // '불러오는 중'이 뜬 때: 0.5초가 넘으면 뜨고 뜨면 0.2초 이상 둔다(졸업 요건과 같다, renderGrad)
  const timer = view.terms ? 0 : setTimeout(() => {
    if (frView !== view || view.terms || view.failed || !frShown()) return;
    lateAt = performance.now();
    view.late = true;
    paintFriendTt();
    if (!side || extra.say) announce("불러오는 중");
  }, 500);
  const settle = async () => {
    clearTimeout(timer);
    const left = lateAt ? lateAt + 200 - performance.now() : 0;
    if (left > 0) await new Promise((r) => setTimeout(r, left));
    return frView === view; // 그새 다른 친구를 골랐으면 그 친구 것이 아니다
  };
  frAsk(uid).then(async (terms) => {
    if (!(await settle())) return;
    const first = !view.terms;
    if (!first && JSON.stringify(view.terms) === JSON.stringify(terms)) return; // 바뀐 것이 없다
    frTerms(terms);
    if (!frShown()) return;
    paintFriendTt();
    if (first) sayTerm();
  }, async (e) => {
    if (!(await settle())) return;
    if (e && e.code === "NOT_FRIEND") { frKept.delete(uid); view.terms = null; } // 친구가 끊었다: 들고 있던 것도 보이지 않는다
    if (view.terms) return; // 다시 받지 못했으면 들고 있던 것 그대로(다음에 열 때 또 받는다)
    view.failed = loadErr(e);
    view.late = false; // 다시 받을 때 또 0.5초를 기다린다
    if (!frShown()) return;
    paintFriendTt();
    say(view.failed === "OFFLINE" ? "연결되면 불러와요" : "시간표를 불러오지 못했어요", view.failed === "OFFLINE" ? "status" : "alert");
  });
}
/** 받은 사본을 보는 친구에 둔다. 보던 학기가 있으면 그 학기, 없으면 앱의 학기에 가까운 학기 */
function frTerms(terms) {
  frView.terms = terms;
  frView.sem = nearestSem(terms.map((x) => x.sem), frView.sem || state.semester);
}
/** 친구 시간표의 제목(넓은 화면은 오른쪽 칸의 머리): 초점이 있던 것이 사라졌을 때 갈 곳 */
const frTitle = () => (frSplit() ? frPaneT : $("friend-title"));
/** 격자 자리에 오는 글은 모두 격자의 가운데에 얹는다: 요일과 시각의 줄, 학기 칸은 그대로라 친구를 바꿔도 카드 높이가 바뀌지 않는다(205판). 시간이 없는 강의의 줄은 자리만 둔다(234판).
 *  그 친구의 학기를 아직 모르면 앞에 보이던 학기를 둔다. 보이던 것이 없으면(frBare) 받는 동안은 자리만 두고(앱의 학기를 넣으면 겨울에는 겨울학기였다가 2학기로 바뀐다),
 *  시간표가 없거나 받지 못했으면 앱의 학기 */
function paintFriendTt() {
  const box = $("friend-wk"), sel = $("friend-sem"), { terms, failed } = frView;
  frSem = frView.sem || frSem || (terms || failed ? state.semester : "");
  const copy = terms && terms.find((x) => x.sem === frSem), had = box.contains(document.activeElement) ? document.activeElement : null;
  const cell = (key) => key && box.querySelector(`button[data-key="${CSS.escape(key)}"]`);
  frSemSelect(sel, terms && terms.length ? terms.map((x) => x.sem) : [frSem || state.semester], frSem || state.semester);
  sel.style.visibility = $("friend-semrow").style.visibility = frSem ? "" : "hidden"; // 자리만 둘 때도 같은 크기다
  frView.tt = copy && copy.items ? friendTt(copy) : null;
  if (terms || failed) setFriendLook(box, frView.tt ? copy.look : ""); // 받는 동안은 앞에 보던 테마 그대로(frBare)
  if (frView.tt) {
    frGrid(box, frView.tt, "", true, true);
    frSpan = [{ meetings: ttEntries(frView.tt).flatMap((e) => e.meetings) }];
    frGap = box.querySelector(".wk-untimed")?.offsetHeight || 0;
  } else {
    const line = terms ? h("p", { class: "fr-wk-empty" }, "이 학기 시간표가 없어요") : failed === "FAILED" ? failLine("시간표를 불러오지 못했어요", { "data-fr-retry": "1" })
      : failed ? loadLine("연결되면 불러와요", false) : frView.late ? loadLine("불러오는 중", true) : "";
    renderWeek({ items: [] }, frSpan, new Set(), { box, fit: true, blank: true, gap: frGap });
    box.querySelector(".wk-body").append(line);
  }
  if (had) (cell(had.dataset.key) || box.querySelector("[data-fr-retry]") || frTitle()).focus({ preventScroll: true }); // 다시 그려도 초점은 그 칸에
  // 과목 정보 팝업이 열린 채 다시 그렸다(창 크기, 뒤에서 다시 받은 것): 닫으면 다시 그린 같은 칸으로
  const pop = $("frc-pop");
  if (pop.open && frCourse) pop.returnTo = cell(frCourse.key) || frTitle();
}
// 창 크기가 바뀌면 친구 시간표를 다시 맞춘다(한 화면). 넓은 화면의 오른쪽 칸은 친구에게 보이는 내 시간표도
let frFitRaf = 0;
window.addEventListener("resize", () => {
  cancelAnimationFrame(frFitRaf);
  frFitRaf = requestAnimationFrame(frRefit);
});
function frRefit() {
  frLevel();
  if (frShown()) paintFriendTt(); else if (frSplit() && frPane.dataset.what === "preview") renderFrPreview();
}
$("friend-sem").addEventListener("change", (e) => { frView.sem = e.target.value; paintFriendTt(); });
$("friend-wk").addEventListener("click", (e) => {
  const cell = e.target.closest("button[data-key]");
  if (cell) { openFriendCourse(cell.dataset.key, cell); return; }
  if (!e.target.closest("[data-fr-retry]")) return;
  frView = { uid: frView.uid, terms: null, sem: "", failed: "" };
  renderFriendTt({ uid: frView.uid, say: true });
  frTitle().focus({ preventScroll: true }); // 누른 버튼이 사라졌다
});
// 친구 시간표 과목 정보(디자인 172판·173판, 사용자 11/28 03:03 '정보는 팝업으로 떴으면 좋겠음'): 과목 칸을 누르면 읽기만 하는 가운데 팝업(#frc-pop).
// 과목명과 메타(과목번호 · 학과 · 학점)는 친구 시간표 학기의 편람에서(앱의 학기면 지금 편람, 아니면 받아 둔다. 못 받거나 그 과목이 없으면 메타 없이 사본의 과목명),
// 분반은 번호와 교수(편람에 그 분반이 있을 때), 둘째 줄부터 친구 사본의 시간과 강의실. 팝업은 내 테마, 닫으면 누른 칸으로 초점(openSheet)
const frBooks = new Map(); // 학기 → Promise<Map(과목번호 → 과목) | null>
function frBook(sem) {
  if (state.loaded && state.semester === sem) return Promise.resolve(state.byId);
  if (!semListed(sem)) return Promise.resolve(null);
  if (!frBooks.has(sem)) frBooks.set(sem, bookJson(sem).then((cj) => new Map(parseCourses(cj).map((c) => [c.id, c]))).catch(() => { frBooks.delete(sem); return null; }));
  return frBooks.get(sem);
}
/** 팝업을 채운다. book: 그 학기 편람(없으면 사본 값만) */
function paintFriendCourse(t, key, book) {
  const it = t.items.find((x) => !x.custom && T.itemKey(x) === key), e = ttEntries(t).find((x) => x.key === key);
  if (!it || !e) return false;
  const c = (book && book.get(it.course)) || null, sec = c ? c.sections.find((s) => s.no === it.no) : null;
  const name = c ? c.name : it.name, meta = c ? [it.course, c.dept, fmtCredit(c.credit)].filter(Boolean).join(" · ") : "";
  $("frc-title").textContent = name;
  $("frc-meta").textContent = meta;
  $("frc-meta").hidden = !meta;
  $("frc-review").href = reviewUrl(name);
  setCatalogLink($("frc-catalog"), it.course, it.no);
  const groups = meetingGroups(e.meetings);
  const cur = h("div", { class: "sec is-cur" }, secRead(it.no, sec ? `(${instructorOf(sec)})` : "", groups.length ? groups.map(groupText) : ["시간 미정"]));
  $("frc-body").replaceChildren(h("div", { class: "sheet-field item-secs" }, h("span", { class: "field-label" }, "분반"), cur));
  return true;
}
async function openFriendCourse(key, opener) {
  const t = frView.tt;
  if (!t) return;
  // 편람이 곧 오면(받아 둔 학기, 서비스 워커) 같이 그려서 연다. 늦으면 사본 값으로 먼저 열고, 오면 그 자리에서 고친다
  const want = frBook(t.sem);
  const book = await Promise.race([want, new Promise((r) => setTimeout(() => r(undefined), 400))]);
  if (frView.tt !== t || !frShown() || !opener.isConnected) return;
  if (!paintFriendCourse(t, key, book || null)) return;
  frCourse = { t, key };
  openSheet($("frc-pop"), opener);
  if (book === undefined) want.then((b) => { if (b && frCourse && frCourse.t === t && frCourse.key === key && $("frc-pop").open) paintFriendCourse(t, key, b); });
}
$("frc-pop").addEventListener("close", () => { frCourse = null; });
// 친구 메뉴(⋯): 친구 끊기·차단하기는 묻는 팝업, 끝나면 친구 화면으로 돌아가 스낵바. 닉네임 신고는 처리방침·이용 규칙 11/30 판 시행일부터 신고 시트(아래 openReport),
// 그전에는 메일 앱(받는 사람 개발자 메일)
$("friend-more").addEventListener("click", (e) => {
  const p = friendPerson(frView.uid);
  if (!p) return;
  paintFriendMenu(p, true);
  openSheet($("fr-menu"), e.currentTarget);
});
// 친구 이름(디자인 177·178판, 사용자 12/2 '친구 닉네임도 내가 보는 것만으로는 바꿀 수 있도록. 카카오톡처럼. 만약 친구가 닉네임을 업데이트 했으면 내가 이름을 바꿨더라도
// 친구가 설정한 이름으로 보이게', 백엔드 update166·168 setFriendName): 친구 메뉴 머리는 원래 닉네임#번호와 학교 계정 태그, 그 아래 시간표 메뉴와 같은 이름 칸(12자,
// 값은 붙인 이름 아니면 닉네임, 자리표시 닉네임), 도움말 '나에게만 보여요'(라이팅 12/2), 붙였으면 '원래 닉네임으로'. Enter 나 다른 곳을 누르면 바꾸고('이름을 바꿨어요'),
// Esc 는 고치던 것을 되돌리고, 비우면 원래 닉네임. 붙인 이름은 기기에 두고(처리방침 그다음 판 시행일부터 계정과 맞춘다, 백엔드 update174) 친구 목록 행과 친구 시간표 제목에만 쓴다.
// 남에게 가는 곳(신고, 친구 시간표 이미지, 링크)은 원래 닉네임#번호(법무 12/2)
const fmName = $("fm-name");
fmName.after(icon(I.edit, 20)); // 연필(시간표 이름 칸과 같다. 입력 중에는 숨긴다)
/** 메뉴 머리와 이름 칸. fill 이면 칸 값도 지금 이름으로(고치는 중이 아니면) */
function paintFriendMenu(p, fill = false) {
  $("fm-meta").replaceChildren(srRow(handleText(p), p.school && SCHOOL_TAG), h("span", { class: "on", "aria-hidden": "true" }, ...handleNodes(p)),
    ...(p.school ? [" ", h("span", { class: "tag", "aria-hidden": "true" }, SCHOOL_TAG)] : []));
  fmName.placeholder = p.nick;
  if (fill || document.activeElement !== fmName) fmName.value = p.alias || p.nick;
  $("fm-reset").hidden = !p.alias;
}
let fmQueue = Promise.resolve();
/** 이름을 바꾼다(빈 글이면 원래 닉네임). 차례로 하나씩: 칸을 떠나며 바꾸는 중에 '원래 닉네임으로'를 눌러도 순서대로 */
function setFriendAlias(value, uid = frView.uid) {
  fmQueue = fmQueue.then(async () => {
    const p = friendPerson(uid);
    if (!p || !acct || !acct.setFriendName) return;
    const now = p.alias || p.nick, want = String(value).trim() || p.nick;
    if (want === now) { if ($("fr-menu").open && frView.uid === uid) paintFriendMenu(p, document.activeElement !== fmName); return; }
    try {
      const r = await acct.setFriendName(syncStore, uid, value);
      p.alias = r.alias || null;
      syncSoon(500); // 시행일(NAMES_SYNC_FROM)부터 다른 기기에도 바로(update174: 부르지 않으면 다음 맞추기 때)
      if (frView.uid === uid) {
        if ($("fr-menu").open) paintFriendMenu(p, document.activeElement !== fmName || fmName.value.trim() === want);
        if (screen === "friend") paintFriendTitle(p);
      }
      if (screen === "friends") paintFriends(); // 넓은 화면: 왼쪽 줄과 오른쪽 제목
      announce("이름을 바꿨어요");
    } catch (e) {
      if ($("fr-menu").open && frView.uid === uid) { fmName.value = now; paintFriendMenu(p); }
      // 오프라인이면 '인터넷에 연결되지 않았어요', 그 밖은 '이름을 바꾸지 못했어요'('이름을 바꿨어요'와 짝. 디자인 180판, 라이팅 12/3)
      showSnackbar(e && e.code === "OFFLINE" ? FR_ERR.OFFLINE : "이름을 바꾸지 못했어요");
    }
  });
  return fmQueue;
}
fmName.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { // 고친 것이 있으면 되돌리고(팝업은 그대로), 없으면 팝업을 닫는다
    const p = friendPerson(frView.uid), now = p ? p.alias || p.nick : "";
    if (p && e.target.value !== now) { e.preventDefault(); e.stopPropagation(); e.target.value = now; e.target.select(); }
    return;
  }
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  setFriendAlias(fmName.value);
});
fmName.addEventListener("change", () => setFriendAlias(fmName.value));
// '원래 닉네임으로': 바로 지우고 칸에 닉네임, 초점은 칸(178판)
$("fm-reset").addEventListener("click", () => {
  fmName.focus({ preventScroll: true });
  setFriendAlias("").then(() => { if ($("fr-menu").open) { const p = friendPerson(frView.uid); if (p) fmName.value = p.alias || p.nick; } });
});
$("fr-menu").addEventListener("close", () => snackHome()); // 메뉴 안으로 옮긴 스낵바를 제자리로
$("fr-menu").addEventListener("click", (e) => {
  const b = e.target.closest("[data-fm]");
  if (!b) return;
  const k = b.dataset.fm, p = friendPerson(frView.uid);
  if (!p) return;
  if (k === "report") { // 시행일 전에는 메일 앱(mailto)
    if (rsGate($("friend-more"), () => { if ($("fr-menu").open) openReport(p); })) return; // 정지된 동안 안 된다(210판)
    if (reportOn()) openReport(p); else location.href = acct.reportLink(p);
    return;
  }
  const menu = $("fr-menu");
  menu.returnTo = null;
  closeSheet(menu);
  const block = k === "block", cut = "친구가 끊기고 서로 요청을 보낼 수 없어요", link = !!frLink(); // 살아 있는 내 초대 링크도 거둔다: 끊은 사람이 그 링크로 바로 다시 친구가 되지 않게(account.unfriend, 273판)
  $("fa-ask-title").textContent = block ? "차단할까요?" : "친구를 끊을까요?";
  $("fa-ask-text").replaceChildren(...(block && link ? [`${cut}.`, h("br"), "내 초대 링크도 취소돼요."] : [block ? cut : link ? "내 초대 링크도 취소돼요" : ""]));
  $("fa-ask-body").hidden = !block && !link;
  $("fa-ask-ok").textContent = block ? "차단하기" : "끊기";
  $("fr-ask").dataset.act = k;
  openSheet($("fr-ask"), $("friend-more"));
});
$("fa-ask-ok").addEventListener("click", () => {
  const d = $("fr-ask"), k = d.dataset.act, uid = frView.uid;
  d.returnTo = null;
  closeSheet(d);
  const list = fr ? fr.list.friends : [], i = list.findIndex((p) => p.uid === uid), next = list[i + 1] || list[i - 1]; // 넓은 화면의 오른쪽 칸에 이어 보일 친구(다음, 없으면 앞)
  let moved = false;
  frDo(async () => {
    await (k === "block" ? acct.block(uid, { store: syncStore }) : acct.unfriend(uid, { store: syncStore })); // 붙인 이름도 지운다(update166)
    if (frPick === uid) { frPick = next ? next.uid : ""; moved = true; } // 답을 기다리는 동안 다른 줄을 눌렀으면 그것 그대로
  }, () => {
    frForget(uid);
    const say = () => showSnackbar(k === "block" ? "차단했어요" : "친구를 끊었어요");
    if (screen === "friend") { backThen(say); return; } // 친구 화면으로, 스낵바는 화면이 다 바뀐 뒤에
    say();
    if (moved && frSplit()) frList.querySelector('[aria-current="true"]')?.focus({ preventScroll: true });
  }, k === "block" ? "차단하지 못했어요" : "친구를 끊지 못했어요");
});

// 닉네임 신고 시트(디자인 153판 ③·154판 ②, 법무 11/17, 백엔드 update138 acct.report. 사용자 11/17 '목록으로 모아 보는 이 방식으로 가자'):
// 친구 메뉴의 '닉네임 신고'가 메뉴를 닫고 연다. 처리방침·이용 규칙 11/30 판 시행일(POLICY_NEXT, 한국 시각)부터이고 그전에는 메일 앱(reportLink. 사용자 11/23 '앞당겨').
// 까닭 셋은 처음 고른 것 없이, 고르면 '신고하기'가 켜진다. 덧붙일 말은 비워도 된다(200자). 보내면 시트를 닫고 친구 시간표 위 스낵바 '신고했어요',
// 같은 사람을 같은 날 또 보내면 서버가 이미 받아 두었으니(ALREADY) 시트를 닫고 '이미 신고했어요'(154판). 그 밖에 못 보내면 시트는 그대로 두고 고지 줄 아래 오류 줄.
// 신고는 친구를 끊거나 차단하지 않는다. '모르는 사람의 친구 요청'(stranger)은 받은 요청에서 신고하는 길이 정해지면 그때 더한다(153판)
const reportOn = () => kstToday() >= POLICY_NEXT;
let rpFor = null; // 신고할 사람 { uid, nick, tag, preview(개발자 메뉴의 시험: [신고하기]도 닫기만) }
const rpWhy = () => document.querySelector('input[name="rp-why"]:checked');
/** 글자 수와 '신고하기'(까닭을 골랐고 보내는 중이 아니면 켜짐) */
function rpSync() {
  const t = $("rp-text"), b = $("rp-send");
  $("rp-count").replaceChildren(...charCount(t.value, t.maxLength));
  b.disabled = !rpWhy() || b.getAttribute("aria-busy") === "true";
}
function openReport(p) {
  rpFor = { uid: p.uid, nick: p.nick, tag: p.tag, preview: p.preview };
  $("rp-meta").textContent = `${p.nick}#${p.tag}`;
  for (const r of document.querySelectorAll('input[name="rp-why"]')) r.checked = false;
  $("rp-text").value = "";
  $("rp-err").hidden = true;
  $("rp-send").removeAttribute("aria-busy");
  rpSync();
  const menu = $("fr-menu");
  menu.returnTo = null;
  closeSheet(menu);
  openSheet($("rp-sheet"), $("friend-more")); // 처음 초점은 제목(autofocus), 닫으면 친구 메뉴 단추로
}
$("rp-why").addEventListener("change", rpSync);
$("rp-text").addEventListener("input", rpSync);
$("rp-send").addEventListener("click", async () => {
  const d = $("rp-sheet"), b = $("rp-send"), why = rpWhy(), who = rpFor;
  if (!why || !who || !acct || b.getAttribute("aria-busy") === "true") return;
  if (who.preview) { closeSheet(d); return; }
  b.setAttribute("aria-busy", "true");
  rpSync();
  $("rp-err").hidden = true;
  let said = "신고했어요";
  try {
    await acct.report(who, why.value, $("rp-text").value);
  } catch (e) {
    if (!e || e.code !== "ALREADY") {
      b.removeAttribute("aria-busy");
      rpSync();
      if (e && e.code === "HELD") rsCaught(e); // 켜 둔 사이에 정지됐다(210판)
      else if (d.open && rpFor === who) { $("rp-err").hidden = false; announce("신고하지 못했어요", "alert"); }
      return;
    }
    said = "이미 신고했어요";
  }
  b.removeAttribute("aria-busy");
  rpSync();
  // 스낵바는 시트가 다 닫힌 뒤에(열린 시트 밖은 읽히지 않는다)
  if (d.open && rpFor === who) { d.addEventListener("close", () => showSnackbar(said), { once: true }); closeSheet(d); } else showSnackbar(said);
});

// ---- 켤 때 한 번 뜨는 알림 둘(디자인 160판)과 앱 업데이트 묻는 팝업. 탭의 첫 화면이 보이고 시트·팝업이 없을 때 ① 다음 ② 다음 ③. 처음 안내·로그인·학과와 학번 처음 화면, 링크로 연 시트,
// 테마 묻는 팝업이 먼저 떴으면 그 뒤다(아직이면 조금 뒤 다시 본다)
// ① 처리방침·이용 규칙 바뀜 알림(법무 11/23 ②: 이용 규칙이 '바꾸면 앱 안과 이 페이지에 알립니다'): 로그인과 상관없이 기기마다 한 번, 새 판을 사이트에 올린 날부터
//    시행일 전날까지(POLICY_POSTED~POLICY_NEXT). 글은 제목만, [보기](정보 화면의 처리방침 줄과 같은 페이지를 앱 밖으로 열고 닫는다) [닫기].
//    어느 쪽으로 닫든 본 것으로 이 기기에 둔다(ttw.policySeen = 시행일)
// ② 학교 계정 표시 알림(154·155판, 법무 11/18): 133~152판에 '학교 계정 보이기'를 끈 학교 계정(profile().showSchool === false, 백엔드 update141)에만.
//    끈 사람은 [확인]을 누를 때까지 숨긴 채로 두고(시행일이 지나도) 켤 때마다 한 번 알린다. [확인]이면 setNick(nick, { showSchool: true })로 바로 켠다.
//    글의 날짜는 시행일, 지나서 처음 보면 '이제'. 닉네임과 받은 요청 수가 온 뒤(frTold)에 본다
// ③ 앱 업데이트 묻는 팝업(안드로이드 앱, 사용자 11/26 '업데이트 창도 우리 스타일로'. 아래 showAppUpdateAsk): 네이티브가 물어도 된다고 할 때마다
const POLICY_SEEN = "policySeen";
// 알릴 판(백엔드 11/26: 정식 출시 뒤에는 처리방침이 바뀔 때마다 앱 안 알림 7일이 있어야 한다, 제17조①. 판마다 앱을 새로 내지 않게):
// 웹 자료 data/policy.json { next 시행일, posted 사이트에 올린 날, markTo 정보 줄 값을 둘 끝 날(한국 시각 날짜), docs 바뀌는 문서 ["privacy", "terms"](없으면 둘 다) }
// 를 다른 자료처럼 받는다(스토어 앱은 앱 연결이 웹에서 새로 받고, 못 받으면 받아 둔 것이나 앱에 넣은 것). 못 받거나 꼴이 틀리면 앱에 적힌 11/30 판 그대로.
// 이 값은 바뀜 알림, 정보 두 줄 값, 가입할 때 남기는 이용약관의 시행일(termsNow)에만 쓴다. 닉네임 신고(reportOn)와 학교 계정 표시 알림의 날짜는 11/30 판의 기능이라 늘 앱에 적힌 POLICY_NEXT 다
// (심사 뒤 원격 값으로 기능을 켜지 않는다). past(백엔드 update182, 없어도 된다)는 앞서 시행된 판들로 꼴이 같다: 정보 두 줄은 지금 시행 중인 판의 시행일이라,
// 새 판이 시행되기 전이거나 새 판에서 바뀌지 않은 문서의 날짜가 거기 있다. 앱에 적힌 판, past, 새 판을 다 두고 날짜로 고른다(시행일이 같으면 자료에서 온 것)
const POLICY_DOCS = ["privacy", "terms"];
const POLICY_BUILTIN = Object.freeze({ next: POLICY_NEXT, posted: POLICY_POSTED, markTo: POLICY_MARK_TO, docs: POLICY_DOCS });
let policyNotes = [POLICY_BUILTIN]; // 시행일 차례
/** 그 문서의 지금 시행 중인 판: 그 문서가 바뀐 판 가운데 시행일이 오늘이거나 지난 마지막 것 */
const policyNow = (doc) => { const today = kstToday(); return policyNotes.filter((p) => p.docs.includes(doc) && p.next <= today).pop(); };
const isoDay = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`))
  && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
/** data/policy.json 한 판(틀리면 null): 날짜 셋이 올린 날 <= 시행일 <= 값 끝 날(올린 날 바로 시행하면 둘이 같고, 그 판은 바뀜 알림이 뜨지 않는다), docs 는 아는 문서만 */
function policyNote(j) {
  if (!j || typeof j !== "object" || Array.isArray(j)) return null;
  const { next, posted, markTo } = j;
  if (![next, posted, markTo].every(isoDay) || !(posted <= next && next <= markTo)) return null;
  if (j.docs !== undefined && !Array.isArray(j.docs)) return null;
  const docs = j.docs === undefined ? POLICY_DOCS : POLICY_DOCS.filter((d) => j.docs.includes(d));
  return docs.length ? Object.freeze({ next, posted, markTo, docs }) : null;
}
let policyP = null; // 받는 중(다 받으면 null)
/** 켤 때와 가입 단계를 열 때 받는다. 판이 달라졌으면 정보 화면을 다시 그리고 알림을 다시 본다 */
function loadPolicy() {
  return (policyP ||= getJson("data/policy.json").then((j) => {
    const n = policyNote(j);
    if (!n) return;
    const was = JSON.stringify(policyNotes), days = new Map();
    for (const p of [POLICY_BUILTIN, ...(Array.isArray(j.past) ? j.past.map(policyNote) : []), n]) if (p) days.set(p.next, p); // past 의 틀린 판은 그것만 뺀다
    policyNotes = [...days.values()].sort((a, b) => (a.next < b.next ? -1 : 1));
    if (JSON.stringify(policyNotes) === was) return;
    if (screen === "info") renderInfo();
    launchNotices();
  }).catch(() => { /* 없거나 못 받았으면 앱에 적힌 판 */ }).finally(() => { policyP = null; }));
}
let launchTimer = 0, launchBegun = false, schoolShown = false, appAskWaiting = false, appAskGo = false;
const LAUNCH_ASKS = ["cut-ask", "update-ask", "rs-pop", "policy-ask", "grad-ask", "school-ask", "theme-ask", "nt-ask"].map((id) => `#${id}[open]`).join(", "); // 떠 있는 켤 때 알림(launchNotices 의 차례)
/** 알림을 가리거나 알림이 가릴 것이 없다: 처음 화면들, 받은 링크, 친구 탭에서 아직 끝나지 않은 초대(로그인하고 닉네임을 정하는 동안도, 요청을 보내는 동안도), 위젯이 여는 화면(동선 지도는
 *  snapUntil 까지), 창 전체를 덮는 화면(지도), 열린 시트와 팝업, 떠 있는 스낵바(보내자마자 알림이 '요청을 보냈어요'를 덮지 않게. 누를 때까지 두는 새 수강편람은 빼고) */
const noticeFree = () => !firstScreen(screen) && !linkBusy && !((frPending || frBusy) && tab === "friends") && Date.now() >= snapUntil && !coversAll(screen) && ($("snackbar").hidden || snackWaits) && !document.querySelector("dialog[open]");
const launchFree = () => tabList().includes(tab) && screen === ROOT[tab] && noticeFree();
/** 지금 알릴 판: 새 판을 사이트에 올린 날부터 시행일 전날까지인 판 가운데 시행일이 가장 늦은 것, 이 기기에서 아직 안 본 것 */
function policyDue() {
  const d = kstToday(), n = policyNotes.filter((p) => d >= p.posted && d < p.next).pop();
  return n && store.get(POLICY_SEEN, "") !== n.next ? n : null;
}
const schoolDue = () => !schoolShown && !!acct && !!acctUser && acctUser.school === true && frMine()?.profile?.showSchool === false;
const updateDue = () => appAskWaiting && !!appAskApi();
/** 폰 알림 권한보다 먼저 띄울 켤 때 알림이 남았다(maybeAskNotify 가 그 뒤로 미룬다) */
const launchAhead = () => cutDue() || cutWait() || updateDue() || rsWait() || !!rsDue() || !!policyDue() || gradAskDue() || schoolDue() || themeDue();
/** 켤 때 알림(디자인 177판 켤 때 차례, 사용자 12/2 '앱 처음 깔고 맨 처음에 들어오면 제일 먼저 뜨는게 기본 테마로 돌아갈까요 인 것 같은데, 이것도 맨 처음에 튜토리얼이라던가
 *  그런 게 먼저 있고 나서'): 처음 화면들(처음 안내 → 로그인 → 학과와 학번)이 끝나 탭 첫 화면이 시트·팝업 없이 보일 때, 앞의 것을 닫은 뒤 하나씩
 *  Apple 로그인 연결 해제(아이폰 앱, 206판) → 새 버전(앱 업데이트 묻는 팝업) → 이용 제한(212판) → 처리방침 바뀜 알림 → 졸업 요건 정보 동기화 묻기(178판) → 학교 계정 표시 알림 → 이벤트 테마 → 폰 알림 권한.
 *  여덟은 한 꼴이고 그림만 다르다(238판 켤 때 알림 카드, style.css .has-art). 한 번에 다 보려면 개발자 메뉴의 '켤 때 알림 카드'(tryAsks).
 *  링크로 켰으면 그 시트를 닫은 뒤. 켜고 0.9초 뒤, 처음 화면을 떠날 때(showView), 하나를 닫을 때마다 다시 부른다.
 *  이용 제한은 앱을 켜 둔 사이에도 생기고, 앱으로 돌아왔을 때 알게 되면(rsCheck) 탭의 첫 화면이 아니어도 바로 띄운다 */
function launchNotices() {
  clearTimeout(launchTimer);
  launchTimer = 0;
  if (!launchBegun && store.get("signedIn", null)) rsTill = Date.now() + 1500;
  launchBegun = true;
  const cut = cutDue(), update = updateDue(), limited = rsDue(), policy = policyDue(), gradAsk = gradAskDue(), school = schoolDue();
  if (!cut && !update && !limited && !policy && !gradAsk && !school && !themeDue() && !notifyDue()) { tellBook(); return; }
  const wait = cutWait() || (!update && rsWait()), free = launchFree();
  if (wait || !(free || (limited && noticeFree()))) { launchTimer = setTimeout(launchNotices, wait ? 300 : 1500); return; }
  if (cut && free) cutShow();
  else if (update && free) showAppUpdateAsk();
  else if (limited) rsShow(document.activeElement);
  else if (policy) showPolicyNotice(null, policy);
  else if (gradAsk) showGradAsk();
  else if (school) showSchoolNotice();
  else if (themeDue()) askTheme();
  else {
    maybeAskNotify();
    if (bookTell) launchTimer = setTimeout(launchNotices, 1500); // 폰 알림 권한 카드를 닫은 뒤, 묻지 않으면 바로 새 편람을 알린다
  }
}
// 제목의 문서 이름: 둘 다 바뀌면 '개인정보 처리방침과 이용약관이', 하나만이면 그 이름. [보기]는 처리방침이 바뀌면 처리방침, 이용약관만이면 이용약관 페이지
const POLICY_WHO = { privacy: "개인정보 처리방침이", terms: "이용약관이" };
let policyShown = POLICY_BUILTIN;
function showPolicyNotice(opener, note = policyDue() || policyNotes[policyNotes.length - 1]) {
  policyShown = note;
  const who = note.docs.length > 1 ? "개인정보 처리방침과 이용약관이" : POLICY_WHO[note.docs[0]];
  $("pa-title").textContent = `${who} ${monthDay(note.next).replace(" ", " ")}부터 바뀌어요`; // 날짜는 한 줄로(160판)
  openSheet($("policy-ask"), opener);
}
$("policy-ask").addEventListener("close", () => {
  store.set(POLICY_SEEN, policyShown.next);
  setTimeout(launchNotices, 400);
});
$("pa-view").addEventListener("click", () => { openOut(policyShown.docs.includes("privacy") ? PRIVACY_URL : TERMS_URL); closeSheet($("policy-ask")); });
/** 학교 계정 표시 알림. preview: 웹 개발자 메뉴에서 미리 보기([확인]은 닫기만) */
function showSchoolNotice(preview = false, opener = null) {
  if (!preview) schoolShown = true;
  const d = $("school-ask");
  d.dataset.preview = preview ? "1" : "";
  $("sa-text").textContent = `${kstToday() < POLICY_NEXT ? `${monthDay(POLICY_NEXT)}부터` : "이제"} 친구에게 학교 계정(snu.ac.kr)\u2060이 늘 보여요. 원하지 않으면 다른 Google 계정으로 로그인하거나 계정을 삭제할 수 있어요.`;
  openSheet(d, opener);
}
$("sa-ok").addEventListener("click", async () => {
  const d = $("school-ask"), me = frMine(), p = me && me.profile;
  closeSheet(d);
  if (d.dataset.preview || !acct || !p || p.showSchool !== false) return;
  try {
    const np = await acct.setNick(p.nick, { showSchool: true });
    if (fr && fr.profile === p) fr.profile = { ...p, ...np };
    if (me.profile === p) me.profile = { ...p, ...np };
  } catch { /* 못 켰으면 숨긴 채로 두고 다음에 켤 때 다시 알린다 */ }
});
$("school-ask").addEventListener("close", () => setTimeout(launchNotices, 400));
// ③ 앱 업데이트 묻는 팝업: Play 의 업데이트 창 대신 우리 묻는 팝업 '새 버전이 있어요' [업데이트] [닫기]. [업데이트]는 Play 스토어의 이 앱 페이지를 연다
// (쿠키런처럼. Play 창은 뜨지 않는다). 언제 물을지는 네이티브가 정한다(상태의 ask: 같은 판은 하루 한 번, 닫기 뒤 3일 쉼, UpdatePolicy). 보이면 shown(),
// [업데이트]는 openStore(), 닫기와 뒤로 가기는 later(). openStore 가 없는 옛 네이티브에서는 지금처럼 Play 가 스스로 묻는다. 웹·iOS 에는 appUpdate 가 없다.
// preview: 웹 개발자 메뉴의 미리 보기([업데이트]도 닫기만)
/** 묻는 팝업을 쓰는 네이티브의 앱 업데이트(백엔드: 상태의 ask, openStore·shown·later). 없으면 null */
function appAskApi() {
  const u = IN_APP && window.TTW_APP && window.TTW_APP.appUpdate;
  return u && typeof u.openStore === "function" ? u : null;
}
/** 네이티브를 부른다(던지거나 거절해도 화면은 그대로) */
const appAskCall = (fn) => { Promise.resolve().then(fn).catch(() => null); };
function showAppUpdateAsk(opener = null, preview = false) {
  const d = $("update-ask"), u = appAskApi();
  appAskWaiting = false;
  appAskGo = false;
  d.dataset.preview = preview ? "1" : "";
  openSheet(d, opener);
  if (!preview && u && typeof u.shown === "function") appAskCall(() => u.shown());
}
$("ua-go").addEventListener("click", () => {
  const d = $("update-ask"), u = appAskApi();
  appAskGo = true;
  closeSheet(d);
  if (!d.dataset.preview && u) appAskCall(() => u.openStore());
});
$("update-ask").addEventListener("close", () => {
  const d = $("update-ask"), u = appAskApi();
  if (!d.dataset.preview && !appAskGo && u && typeof u.later === "function") appAskCall(() => u.later());
  appAskGo = false;
  setTimeout(launchNotices, 400);
});

// 친구에게 보이는 내 시간표(친구 탭의 하위 화면 'frpv', 130판 미리보기): 이 기기에 대표 시간표가 있는 학기, 메타 '영표#4821 · 시간표 1', 친구 시간표와 같은 격자.
// 11/15 사용자 "친구에게 숨기고 말고 하는 건 친구 탭에서 할 수 있도록. 메인 시간표 거기서 하지 말고": 보이기·숨기기를 모두 여기서 한다(항목 시트·일정 시트·시간표 메뉴의
// 스위치는 없앴다). 격자 위 카드 '친구에게 보이기'(그 학기 대표 시간표의 shareOff. 끄면 격자 자리에 '친구에게 보이지 않는 학기예요'), 격자 아래 묶음 '과목·일정'
// (항목마다 보이기 스위치, 처음 켜짐. 끄면 hidden: 친구에게는 시간만 회색 칸. 학기를 끄면 꺼져 흐리다)과 숨기면 어떻게 보이는지(134판 고지, 법무 11/15)
let frpvSem = "";
/** 이 기기에 시간표를 둔 학기 */
function storedSems() {
  let keys = [];
  try { keys = Object.keys(localStorage).filter((k) => k.startsWith("ttw.timetables@")); } catch { keys = []; }
  return keys.map((k) => k.slice("ttw.timetables@".length)).filter((s) => /^\d{4}-[12SW]$/.test(s));
}
/** 이 기기에 대표 시간표가 있는 학기(새 학기가 앞) */
function primarySems() {
  return storedSems().filter((s) => primaryOf(s)).sort((a, b) => semRank(b) - semRank(a));
}
/** 그 학기의 대표 시간표(이 기기) */
const primaryOf = (sem) => T.parseList(store.get(semKey(T.STORE_KEYS.list, sem), []), sem).find((x) => x.primary && !x._newer) || null;
/** 항목의 요일·시각 '월·수 09:30~10:45'(장소 없이. 시각이 없으면 '시간 미정') */
const itemWhen = (it) => meetingGroups((it.custom ? it.meetings : it.own || it.base || []).map(([d, a, z]) => meetOf([d, a, z])))
  .map((g) => `${daysLabel(g.days)} ${hm(g.start)}~${hm(g.end)}`).join(", ") || "시간 미정";
/** say: 넓은 화면에서 줄을 눌렀다(알림 영역이 제목과 학기를 읽는다) */
function renderFrPreview(say = false) {
  const sems = primarySems();
  if (!sems.includes(frpvSem)) frpvSem = nearestSem(sems, mine.sem);
  $("frpv-sem").hidden = !sems.length; // 폭을 맞추기 전에 드러낸다: 숨은 칸은 재지 않아서(fitSelect), 서버의 시간표가 늦게 온 화면에는 빈 칸의 폭이 남아 글자가 안 보였다(QA 12/27)
  frSemSelect($("frpv-sem"), sems, frpvSem);
  const t = frpvSem ? primaryOf(frpvSem) : null, side = frPane.dataset.what === "preview", main = side ? frPane : $("view-frpv").querySelector("main");
  const had = main.contains(document.activeElement) ? document.activeElement.dataset.pvk : null;
  if (side) { frPaneK.textContent = t ? t.title : ""; frPaneT.textContent = $("frpv-title").textContent; } // 오른쪽 칸의 머리 줄
  if (say) announce([$("frpv-title").textContent, frpvSem ? semesterLabel(frpvSem) : "이 학기 시간표가 없어요"].join(", "));
  $("frpv-meta").textContent = t ? [handleText(fr && fr.profile), t.title].filter(Boolean).join(" · ") : "";
  $("frpv-share").replaceChildren(...(t ? [h("div", { class: "card info-list" }, h("ul", { class: "list" }, h("li", {},
    frSwitch("pv-share", "친구에게 보이기", "끄면 친구에게 이 학기 시간표가 아예 보이지 않아요", !t.shareOff, { "data-pvk": "share" }))))] : []));
  $("frpv-note").hidden = !t || !!t.shareOff;
  const items = t ? t.items : [], hidden = items.filter((it) => it.hidden).length;
  $("frpv-items").replaceChildren(...(items.length ? [
    h("h2", { class: "section-title" }, "과목과 일정", hidden ? h("span", { class: "count" }, `숨긴 항목 ${hidden}`) : null),
    h("div", { class: "card info-list" }, h("ul", { class: "list" }, items.map((it, i) => {
      const name = it.custom ? it.title : it.name, key = T.itemKey(it);
      return h("li", {}, h("label", { class: "info-row switch-row" },
        h("span", { class: "sw-body", "aria-hidden": "true" }, h("span", { class: "sw-t" }, name), h("span", { class: "sw-m", id: `pv-m${i}` }, itemWhen(it))),
        h("input", { type: "checkbox", role: "switch", class: "switch", name: "pv-show", value: key, "aria-label": `${name}, 친구에게 보이기`, "aria-describedby": `pv-m${i}`,
          checked: !it.hidden, disabled: !!t.shareOff, "data-pvk": `show:${key}` })));
    }))),
    h("p", { class: "pv-note pv-foot" }, "숨긴 과목과 일정은 시간만 회색 칸으로 보여요. 일정의 장소와 메모는 친구에게 보이지 않아요."),
  ] : []));
  frGrid($("frpv-wk"), t && !t.shareOff ? friendTt(myFriendCopy(t)) : null, t ? "친구에게 보이지 않는 학기예요" : "이 학기 시간표가 없어요", side); // 스위치 줄을 그린 뒤에: 넓은 화면은 그 자리를 잰다(frFillHour)
  if (had) main.querySelector(`[data-pvk="${CSS.escape(had)}"]`)?.focus({ preventScroll: true });
}
$("frpv-sem").addEventListener("change", (e) => { frpvSem = e.target.value; renderFrPreview(); });
let frMineRaw = ""; // 아래가 마지막으로 본 내 시간표들(학기마다, 글 그대로)
/** 다른 탭이나 다른 기기에서 내 시간표를 고쳤으면 친구에게 보이는 내 시간표와 그 줄의 값(숨긴 항목 2)도 다시 그린다. 미리보기는 보는 학기가 아닌 것도 보여서 모든 학기를 견준다 */
function frMineMoved() {
  const raw = storedSems().map((s) => s + JSON.stringify(store.get(semKey(T.STORE_KEYS.list, s), null))).join();
  if (raw === frMineRaw) return;
  frMineRaw = raw;
  if (screen === "frpv" || (frSplit() && frPane.dataset.what === "preview")) renderFrPreview();
  if (screen === "friends") paintFriends();
}
/** 다른 학기의 시간표도 고쳐 넣는다(친구에게 보이는 내 시간표: 그 학기의 대표 시간표). 보는 학기면 putTt(내 시간표도 다시). 저장하면 맞추고 친구 사본도 고친다 */
function putTtIn(sem, t) {
  if (sem === mine.sem) { putTt(t, { select: false }); return; }
  const key = semKey(T.STORE_KEYS.list, sem), list = T.parseList(store.get(key, []), sem), i = list.findIndex((x) => x.id === t.id);
  if (i < 0) return;
  list[i] = t;
  store.set(key, T.serialize(list));
}
for (const el of [$("view-frpv"), frPane]) el.addEventListener("change", (e) => { // 폰의 하위 화면, 넓은 화면의 오른쪽 칸
  const x = e.target;
  if (x.name !== "pv-share" && x.name !== "pv-show") return;
  const t = frpvSem ? primaryOf(frpvSem) : null;
  if (!t) return;
  // 학기를 끄고 켠다(고른 때도 적는다: 다른 기기와 합칠 때 나중에 고른 것이 남는다), 또는 항목을 숨긴다(sync.friendItems: 시간만)
  putTtIn(frpvSem, x.name === "pv-share" ? T.setShare(t, x.checked) : T.updateItem(t, x.value, { hidden: x.checked ? undefined : true }));
  syncNow(); // 모으지 않고 바로: 숨긴 것이 친구에게 늦게까지 보이면 안 된다(백엔드 update200)
  renderFrPreview();
  if (frSplit()) paintFriends(); // 왼쪽 줄의 값(숨긴 항목 2)
});

/** 초대 링크로 열렸다: 친구 탭의 첫 화면으로 간다(로그인·닉네임 전이면 그 단계부터. 친구 시간표·미리보기를 보던 중이면 되돌린다). 그다음은 inviteAsk 나 처음 화면의 '시작하기'.
 *  로그인 모듈을 받기 전에도 먼저 간다: 그동안 빈 시간표가 아니라 친구 탭의 '불러오는 중'이 보인다. 받지 못했으면 거기서 다시 시도한다(QA 12/27) */
function openFriendInvite({ handle, code }) {
  if (!accountWanted()) return;
  const same = (v) => !!v && v.handle === handle && v.code === code, d = $("fr-invite-ask");
  if (d.open && !d.closing && same(friAsk)) return; // 이미 묻고 있다(안드로이드는 앱을 켠 주소를 두 번 알린다)
  if (!same(frPending)) frPending = { handle, code };
  inviteKeep();
  linkBusy += 1; // 친구 탭으로 가는 동안 켤 때 알림이 뜨지 않게(그 뒤는 noticeFree 가 frPending 을 본다). 전에는 알림이 먼저 뜨면 초대를 묻지 못하고 끝났다(QA 12/27)
  acctModFailed = false;
  if (tab !== "friends") switchTab("friends", () => { if (screen !== "friends") toFirst(); });
  else if (screen === "friends") renderFriends();
  else toFirst();
  startAccount().finally(() => { linkBusy -= 1; });
}
/** 초대 링크로 열었으면 묻는다: 살아 있는 링크면 '…의 초대로 친구가 될까요?', 아니면 '…에게 친구 요청을 보낼까요?'. 닉네임이 있는 사람에게만 묻는다: 링크를 연 것만으로 친구가 되거나 요청이 가면,
 *  모르는 사람의 링크를 눌렀다가 시간표를 보일 수 있다(법무 12/27). 살아 있는지와 이미 친구인지는 링크를 연 뒤에 받은 목록으로 본다(live 가 undefined 면 받는 중이고, 받으면 다시 온다).
 *  시트가 열려 있으면 그것이 닫힌 뒤에 묻는다(아래 close). 물어도 보낼 수 없는 것(내 링크, 이미 친구, 꼴이 맞지 않는 링크)은 묻지 않고 바로 알린다(QA 12/27). why: 방금 하지 못한 까닭 */
function inviteAsk(why = "") {
  if (!frPending || frPending.live === undefined || frStarting || screen !== "friends" || !acctUser || !fr || frFor !== acctUser.uid || !fr.profile || document.querySelector("dialog[open]")) return;
  const v = frPending, known = frKnown(v.handle);
  frPending = null;
  inviteKeep();
  if (known) { viewDone.then(() => inviteSay(FR_LINK_ERR[known])); return; } // 화면을 바꾸면 스낵바가 닫힌다(showView): 다 바뀐 뒤에
  const ask = () => {
    friAsk = { ...v }; // 따로 둔다: 늦게 끝난 frLoad 가 live 를 고쳐 보이는 글과 누른 일이 달라지지 않게
    $("fri-title").textContent = `${v.handle.replace("#", `${ZWSP}#`)}${v.live ? "의 초대로 친구가 될까요?" : "에게 친구 요청을 보낼까요?"}`; // 줄이 모자라면 번호 앞에서 바뀐다(inviterSay)
    friReady(why);
    openSheet($("fr-invite-ask"), $("friends-title"));
    inviteKeep(); // 닫을 때까지
    if (why) announce(why, "alert");
  };
  if (!rsGate($("friends-title"), ask)) ask();
}
$("fr-invite-ask").addEventListener("close", inviteKeep);
document.addEventListener("close", () => { if (frPending) setTimeout(inviteAsk, 0); }, true); // close 는 위로 퍼지지 않아서 내려가는 차례에 듣는다

let pageName = "sources";
const NGII_URL = "https://map.ngii.go.kr/"; // 국토정보플랫폼(국토지리정보원이 수치지형도를 내주는 누리집)
const APACHE_URL = "https://www.apache.org/licenses/LICENSE-2.0";
/** 오픈소스 라이선스 줄: 왼쪽 칸(k, 비면 앞 줄과 한 칸), 이름, 라이선스, 원문 주소, 고지문 파일(있으면 목록 아래에 전문).
 *  순서와 왼쪽 칸 이름은 디자인 규칙('화면과 동작'의 정보 화면, 10/22). 스토어 앱에는 앱의 바탕(Capacitor 와 그 안의 Apache Cordova, 안드로이드는 AndroidX)이
 *  더 있다: 고지문을 함께 내야 하는 라이선스다(10/22 법무·백엔드). SNUTT 는 과목 검색 규칙을 따온 곳(search.js 머리의 고지와 같은 레포).
 *  고지문 파일: 여섯은 web/licenses/(SNUTT·Pretendard 는 10/22 밤 백엔드 update60, Fredoka·ODbL·공공누리는 10/23 update61, Leaflet 은 11/4 update92 가 vendor/leaflet/LICENSE 와
 *  같은 글에 판·주소 머리를 붙인 leaflet.txt. 앱 안 서버(Capacitor)는 확장자 없는 주소에 index.html 을 줘서 LICENSE 로는 Leaflet 칸에 페이지 소스가 보였다. 앱도 web/ 을 옮길 때
 *  같은 자리로 들어간다), 앱에만 있는 넷(Capacitor·Cordova·AndroidX·Google)은 앱 묶음의 licenses/(백엔드 build_app.py). 파일을 못 읽은 줄(HTML 이 온 것 포함)은 원문 링크다 */
function ossRows() {
  return [
    { k: "지도 표시", name: "Leaflet", lic: "BSD-2-Clause", href: "https://github.com/Leaflet/Leaflet/blob/main/LICENSE", file: "licenses/leaflet.txt" },
    { k: "과목 검색", name: "SNUTT", lic: "MIT", href: "https://github.com/wafflestudio/snutt/blob/develop/LICENSE", file: "licenses/snutt.txt" },
    IN_APP && { k: "앱 실행 환경", name: "Capacitor", lic: "MIT", href: "https://github.com/ionic-team/capacitor/blob/main/LICENSE", file: "licenses/capacitor.txt" },
    IN_APP && { k: "", name: "Apache Cordova", lic: "Apache-2.0", href: APACHE_URL, file: "licenses/cordova.txt" }, // 앱 실행 환경 한 칸에 두 줄(안드로이드·iOS 같다)
    SHELL === "android" && { k: "안드로이드", name: "AndroidX", lic: "Apache-2.0", href: APACHE_URL, file: "licenses/androidx.txt" },
    // 앱 안 구글 로그인(백엔드 update111): Google Play 서비스 클라이언트 라이브러리와 Google ID. 안드로이드 칸 둘째 줄, 고지문은 앱 묶음의 licenses/google.txt(그 안에 든 오픈소스 고지문까지)
    // 앱 안 업데이트(백엔드 update118)의 Play 앱 내 업데이트(Play Core SDK 약관)도 같은 고지문 licenses/google.txt 에 든다
    SHELL === "android" && { k: "", name: "Google Play 서비스 · Google ID · Play 앱 내 업데이트", lic: "Android SDK 라이선스 · Play Core SDK 약관", href: "https://developer.android.com/studio/terms", file: "licenses/google.txt" },
    { k: "글꼴", name: "Pretendard", lic: "SIL OFL 1.1", href: "https://github.com/orioncactus/pretendard/blob/main/LICENSE", file: "licenses/pretendard.txt" },
    // 아래 셋도 전문(10/23 사용자: "전문 말하는 거임"). 백엔드 update61 이 web/licenses/ 에 넣었다(Fredoka·ODbL 은 프론트엔드 초안, 공공누리 제1유형은 법무 문안.
    // web/licenses/ 와 그 파일 목록을 정한 시험은 백엔드 몫). 공공누리 고지문은 줄표 줄이 없어 한 칸이다
    { k: "로고 글꼴", name: "Fredoka", lic: "SIL OFL 1.1", href: "https://github.com/google/fonts/blob/main/ofl/fredoka/OFL.txt", file: "licenses/fredoka.txt" },
    { k: "지도와 길 자료", name: "OpenStreetMap", lic: "ODbL", href: "https://www.openstreetmap.org/copyright", file: "licenses/odbl.txt" },
    { k: "지도와 경사 자료", name: "국토지리정보원 수치지형도", lic: "공공누리 제1유형", href: "https://www.kogl.or.kr/info/licenseType1.do", file: "licenses/kogl-type1.txt" },
  ].filter(Boolean);
}
function renderPage() {
  const dev = pageName === "developer", sources = !dev && pageName !== "licenses";
  $("page-title").textContent = dev ? "개발자 정보" : sources ? "자료 출처" : "오픈소스 라이선스";
  $("page-foot").hidden = !sources; // '강의 시간과 강의실은 수강편람에서 한 번 더 확인하세요'(자료 출처 아래)
  $("page-texts").hidden = true; // 라이선스 전문은 12/2 부터 목록 줄 아래에 편다(아래 licRow)
  $("page-list").classList.toggle("is-lic", !sources && !dev);
  // 내용이 같으면 다시 그리지 않는다(기록으로 돌아올 때 읽던 자리와 초점이 그대로 있게)
  const key = dev ? "developer" : sources ? `sources ${state.semesterMeta.updated || ""} ${calChecked} ${deptOn() ? `${limSrc} ${!!gradSrc} ${!!rmSrc}` : "-"}` : "licenses";
  if ($("page-list").dataset.key === key) return;
  $("page-list").dataset.key = key;
  const link = (href, text) => h("a", { href, target: "_blank", rel: "noopener" }, text);
  const list = (rows) => $("page-list").replaceChildren(...rows.filter(Boolean).map(([k, v]) => h("li", {}, h("span", { class: "k" }, k), h("span", { class: "v" }, v))));
  if (dev) {
    // 개발자 정보(10/23 사용자: "그냥 개발자 정보로 메뉴 만들고 거기다가 적어줘". 디자인 75판): 자료 출처와 같은 두 칸 목록.
    // 메일은 글줄 안의 링크(mailto:). 새 창(target)으로 두지 않는다: 앱은 그 링크를 인앱 브라우저로 여는데(아래 a[target=_blank]) 메일 주소는 기기가 메일 앱으로 연다
    $("page-texts").replaceChildren();
    list([["만든 사람", DEV_NAME], ["문의", h("a", { href: DEV_MAIL_HREF }, DEV_MAIL)]]);
    return;
  }
  if (sources) {
    $("page-texts").replaceChildren();
    if (!calChecked) calendarData().then((c) => { if (c && c.checked_on && !calChecked) { calChecked = c.checked_on; if (screen === "page" && pageName === "sources") renderPage(); } }, () => null);
    // 수강 제한 알림의 날짜 태그가 쓰는 수강신청 일정표(123판 ④, 법무 11/13: 날짜 사실이라 옮겨도 되고 출처와 기준일). 수강 제한 알림을 켤 때 같이(일정표가 없으면 줄도 없다)
    if (deptOn() && limSrc === null) {
      limitsJson().then((d) => {
        limSrc = (d && scheduleSourceText(d)) || "";
        limSite = d ? { name: d.schedule_source || "서울대학교 수강신청 사이트", url: d.schedule_url || d.site || CATALOG_URL } : null;
        if (screen === "page" && pageName === "sources") renderPage();
      });
    }
    // 졸업 요건 탭의 요건 자료와 성적 계산 기준(디자인 124·127판: 졸업 요건 탭을 켤 때 같이, 수강신청 다음)
    if (deptOn() && gradSrc === null) {
      gradSrc = false;
      gradBase().then((b) => { gradSrc = gradSources(b); if (screen === "page" && pageName === "sources") renderPage(); }, () => { gradSrc = null; });
    }
    // 로드맵의 권장 이수 학기와 개설 학기(법무 12/3, 디자인 182판): 줄 이름은 '로드맵' 하나(72px 칸에 한 줄로)이고 값은 로드맵 맨 아래와 같은 글
    // (R.roadmapSources 의 text 그대로)을 줄마다 칸 안에서 바꾼다. 이수표준형태 줄이 없으면 편람 줄 하나. 자료는 로드맵과 같이 받는다(서비스 워커 셸에 있다)
    if (deptOn() && rmSrc === null) {
      rmSrc = false;
      Promise.all([rmOfferTable(), rmTrackTable()]).then(([o, t]) => {
        rmSrc = R.roadmapSources(o, t).map((x) => String(x.text || "")).filter(Boolean);
        if (screen === "page" && pageName === "sources") renderPage();
      }, () => { rmSrc = null; });
    }
    const rv = mapReview();
    list([
      ["과목", [link(CATALOG_URL, "서울대학교 수강편람"), state.semesterMeta.updated ? ` · ${asofLong(state.semesterMeta.updated)}` : ""]],
      ["건물", "서울대학교 캠퍼스맵"],
      // 캘린더 파일의 학기 기간과 수업 없는 날(법무 11/13: 날짜 사실을 옮긴 것이라 출처 '서울대학교 학사일정(기준일)', '관공서의 공휴일에 관한 규정과 정부 발표'.
      // 백엔드 update102 data/calendar.json, 기준일은 그 checked_on. 아직 안 받았으면 받은 뒤 다시 그린다)
      ["학기 일정", `서울대학교 학사일정${calChecked ? `(${monthDay(calChecked)} 기준)` : ""} · 관공서의 공휴일에 관한 규정과 정부 발표`],
      deptOn() && limSrc ? ["수강신청", sugangSource(link)] : null,
      deptOn() && gradSrc ? ["졸업 요건", gradSrc.req] : null,
      deptOn() && gradSrc ? ["성적 계산", gradSrc.gpa] : null,
      deptOn() && rmSrc && rmSrc.length ? ["로드맵", rmSrc.map((t) => h("span", { class: "ln" }, t))] : null,
      // 걷는 길 그래프가 OpenStreetMap 바탕이라 그 그래프와 거기서 나온 경로 모양·걷는 시간은 ODbL(11/5 법무, 백엔드 update95). 모양은 '지도' 줄처럼
      ["길", [link("https://moreadorecampus.com/", "캠퍼스 마법 지도"), " · ", link("https://www.openstreetmap.org/copyright", "OpenStreetMap"), " 바탕, ODbL"]],
      // 공공누리 제1유형: 온라인에서는 가능하면 출처 누리집으로 가는 링크를 준다(국토정보플랫폼. 10/5 디자인)
      ["경사", [link(NGII_URL, "국토지리정보원 수치지형도"), " · 공공누리 제1유형"]],
      // 쓴 측량성과의 종류와 정확도, 간행심사 표시를 빠짐없이 적는 곳은 여기 하나다(법무 12/16)
      ["지도", [h("span", { class: "ln" }, link(NGII_URL, "국토지리정보원 수치지형도"), "(1:5,000, 2025년) · 공공누리 제1유형"),
        h("span", { class: "ln" }, link("https://www.openstreetmap.org/copyright", "© OpenStreetMap contributors"), " · ODbL"),
        rv ? h("span", { class: "ln" }, `${rv.year}년 간행 · ${rv.by} ${rv.on} 심사 · `, h("span", { class: "nb" }, rv.no)) : null]],
    ]);
    return;
  }
  // 오픈소스 라이선스(10/22 밤 사용자: "라이센스는 앱 안에서 전문 쭉 작성해줘", 12/1 '이것도 접어줘. 내용은 다 펼쳐서 볼 수 있게. 처음에는 각 제목만 뜨도록',
  // 12/2 '기능은 좋은데 디자인이 별로여 어떻게 수정 좀 해봐'): 목록 카드 하나에서 바로 편다. 줄마다 [쓰는 곳][이름 · 라이선스][꺾쇠 20]이 버튼이고 누르면 그 줄 아래에
  // 전문(고지문의 줄표 줄 자리에서 나눈 칸들)이 펴진다. 12/1 까지는 목록 아래에 이름 머리(섹션 제목 꼴, 바탕 위 큰 글자)를 다시 줄지어 이름이 두 번 나왔다.
  // 한 칸에 둘이던 것(앱 실행 환경, 안드로이드)은 줄을 나누고 쓰는 곳을 줄마다 쓴다. 고지문을 못 읽은 것(그 파일이 없는 앱 빌드)은 줄이 원문 링크(↗)다
  let k0 = "";
  const oss = ossRows().map((r) => { k0 = r.k || k0; return { ...r, k: k0 }; });
  $("page-list").replaceChildren(...oss.map((r, i) => licRow(r, i)));
  for (const [i, r] of oss.entries()) {
    loadLicense(r.file).then((text) => {
      const body = document.getElementById(`lic-${i}`);
      if (body && $("page-list").dataset.key === "licenses") body.replaceChildren(...licenseBlocks(text).map((b) => h("p", { class: "lic-block" }, linkify(b))));
    }, () => {
      const li = document.getElementById(`lic-${i}`)?.closest("li");
      if (li && $("page-list").dataset.key === "licenses") li.replaceChildren(h("a", { class: "lic-row", href: r.href, target: "_blank", rel: "noopener" },
        h("span", { class: "k" }, r.k), h("span", { class: "v" }, ...licText(r)), icon(I.out, 20)));
    });
  }
}

// ---- 라이선스 전문: 앱에 넣은 고지문(앱 안 서버(https://localhost)의 파일이라 인앱 브라우저로는 못 연다)을 읽어 목록 줄 아래에 편다. 편 것은 이번에 켠 동안 기억한다(licOpen)
const licenseTexts = new Map(), licOpen = new Set();
/** 라이선스 목록 한 줄: 버튼(aria-expanded, aria-controls)과 그 아래 전문 자리(고지문을 읽으면 채운다) */
/** 줄 글 '이름 · 라이선스'(178판): 이름 안의 ' · '와 이름 뒤 구분점 앞은 줄바꿈 없는 빈칸, 라이선스는 ' · ' 덩어리마다 span.lic(앞 덩어리 끝에 U+00A0 와 '·').
 *  폭 320 에서 'BSD-2-' / 'Clause', 'SIL OFL' / '1.1' 처럼 가운데서 끊기지 않고 덩어리째 넘어가며, 구분점이 줄 머리에 오지 않는다 */
function licText(r) {
  const parts = r.lic.split(" · ");
  return [r.name.split(" · ").join("\u00a0· "), "\u00a0· ",
    ...parts.flatMap((p, i) => (i < parts.length - 1 ? [h("span", { class: "lic" }, `${p}\u00a0·`), " "] : [h("span", { class: "lic" }, p)]))];
}
function licRow(r, i) {
  const id = `lic-${i}`, open = licOpen.has(r.file);
  return h("li", {}, h("button", { type: "button", class: "lic-row", "aria-expanded": String(open), "aria-controls": id, "data-lic-open": r.file },
    h("span", { class: "k" }, r.k), h("span", { class: "v" }, ...licText(r)), icon(I.down, 20)),
    h("div", { class: "lic-body", id, hidden: !open }));
}
$("page-list").addEventListener("click", (e) => {
  const b = e.target.closest && e.target.closest("[data-lic-open]");
  if (!b) return;
  const open = b.getAttribute("aria-expanded") !== "true", box = document.getElementById(b.getAttribute("aria-controls"));
  b.setAttribute("aria-expanded", String(open));
  if (box) box.hidden = !open;
  if (open) licOpen.add(b.dataset.licOpen); else licOpen.delete(b.dataset.licOpen);
});
/** 고지문 글 속 주소(http·https)를 누를 수 있는 링크로(10/23 사용자: "라이선스에 있는 링크들 다 하이퍼링크로"). 글자는 그대로 두고 [글, <a>, 글 …]로 나눈다.
 *  주소는 공백·한글 앞에서 끝나고, 끝에 붙은 문장부호와 짝 없는 닫는 괄호는 뺀다('(https://map.ngii.go.kr)에서', 'http://www.apache.org/).').
 *  외부 링크라 스토어 앱은 Capacitor Browser 로 연다(아래 a[target=_blank] 처리) */
const URL_IN_TEXT = /https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'*+,;=%()]+/g;
function linkify(text) {
  const out = [];
  let at = 0;
  for (const m of text.matchAll(URL_IN_TEXT)) {
    let url = m[0];
    for (;;) {
      const last = url.slice(-1), open = (url.match(/\(/g) || []).length, close = (url.match(/\)/g) || []).length;
      if (".,;:!?'\"]".includes(last) || (last === ")" && close > open)) url = url.slice(0, -1);
      else break;
    }
    if (m.index > at) out.push(text.slice(at, m.index));
    out.push(h("a", { href: url, target: "_blank", rel: "noopener" }, url));
    at = m.index + url.length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
/** 고지문 파일 글. HTML 이 오면(앱 안 서버는 없는 파일·확장자 없는 주소에 index.html 을 준다. 11/4 사용자 폰의 Leaflet 칸) 고지문으로 쓰지 않고 못 읽은 것으로 본다 */
async function loadLicense(file) {
  if (!licenseTexts.has(file)) {
    const r = await fetch(file);
    if (!r.ok) throw new Error(`${file} ${r.status}`);
    const text = await r.text();
    if (/text\/html/i.test(r.headers.get("content-type") || "") || /^\s*<(!doctype html|html)[\s>]/i.test(text)) throw new Error(`${file} html`);
    licenseTexts.set(file, text);
  }
  return licenseTexts.get(file);
}
/** 고지문을 폰 폭에 맞게 편다. 글자는 그대로 두고 줄만 다시 나눈다: 폭에 맞춰 끊어 둔 줄(70~80자)은 앞줄에 잇고, 빈 줄(문단)·목록 머리(`1.` `(a)` `*`)·
 *  짧은 줄(이름, 판, 저작권 줄)·우리가 쓴 머리 줄(한글 설명, `이름 — 주소`)은 그대로 둔다. 줄표만 있는 줄에서 칸(카드)을 나눈다(선을 긋지 않는다).
 *  이어 붙이는 줄: 소문자로 시작하거나(주소는 빼고), 앞줄이 50자 이상이고 들여 쓴 만큼이 같거나 깊다. 그대로 두면 80자 줄이 폰에서 한 줄 반씩 꺾인다 */
function licenseBlocks(text) {
  const blocks = [[]];
  let prev = null; // 이어 붙일 수 있는 앞줄 { indent, len }
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.trimEnd(), body = line.trim(), lines = blocks[blocks.length - 1];
    if (/^[-=_]{10,}$/.test(body)) { blocks.push([]); prev = null; continue; }
    if (!body) { if (lines.length && lines[lines.length - 1]) lines.push(""); prev = null; continue; }
    const indent = line.length - line.trimStart().length;
    const own = /[가-힣]| — /.test(body);
    const item = /^([-*•]|\d+[.)]|\([a-z0-9]{1,3}\))\s/i.test(body);
    const lower = /^[("'“]?[a-z]/.test(body) && !/^https?:/.test(body);
    if (prev && !own && !item && (lower || (prev.len >= 50 && indent >= prev.indent))) lines[lines.length - 1] += ` ${body}`;
    else { lines.push(body); prev = own ? null : { indent }; }
    if (prev) prev.len = line.length;
  }
  return blocks.map((b) => b.join("\n").trim()).filter(Boolean);
}

// ---------------------------------------------------------------- 의견 보내기
// 디자인 102판 'Feedback'(10/31 사용자: "그 버그 제보나 기능 제안 이런 거 받는 창구 필요함", 창구는 "GitHub 이슈", "앱에서 입력해서 제보하면 깃허브에 쌓이도록"):
// 정보 안의 하위 화면. 종류(버그 제보 | 기능 제안), 제목(50자, 비워도 된다), 내용(500자. 이름은 종류를 따라 '제보 내용'·'제안 내용'. 12/3 사용자 "각각 제보 내용, 제안 내용으로 바꿔줘")을 쓰고 'GitHub에 올리기'를 누르면
// 그 글을 채운 GitHub 새 이슈 주소를 바깥 링크처럼 연다(스토어 앱은 Capacitor Browser, 웹은 새 탭). 올리기는 열린 화면에서 쓴 사람이 자기 GitHub 계정으로 한다:
// 앱은 아무것도 보내지 않는다(서버 없음). 주소와 칸은 백엔드 update73 의 양식(.github/ISSUE_TEMPLATE 의 bug.yml·idea.yml)과 docs/feedback.md 가 정했고
// tests/test_issue_forms.py 가 이 파일의 주소를 본다(라벨 칸은 넣지 않는다: 쓰기 권한이 없는 사람이 주면 GitHub 가 404, 라벨은 양식이 단다).
// 쓴 글은 기기에 두지 않는다. 누른 뒤 이 화면을 떠나면 비우고, 누르기 전에 떠나면 고른 종류와 함께 앱을 닫을 때까지 남는다(뒤로를 잘못 눌러도 잃지 않게).
// 스낵바는 띄우지 않는다(열린 GitHub 화면이 알린다). 한도 안의 글은 주소가 6,000자를 넘지 않아 길이 오류 줄은 없다(한글은 주소에서 9자: 제목 50·내용 500·앱 정보로 5,300자 안팎)
// 앱 안에서 보내기(디자인 183판, 사용자 12/3 오후 '저거 깃허브 페이지로 넘기지 말고 앱 안에서 자동으로 제보, 제안 되도록 바꿔줘', 받는 곳은 '비공개 GitHub 이슈로'.
// 백엔드 update176 account.js sendFeedback, 법무 12/3): 켜는 날(account.js FEEDBACK_FROM, 처리방침 다음 판 시행일. feedbackOn)부터 버튼은 '보내기'이고 앱이 보낸다
// (계정, 연락처는 안 붙는다). 그 전이나 로그인 모듈이 없으면 위 GitHub 흐름 그대로. 보내는 동안은 aria-busy 이고 500ms 뒤 스피너와 '보내는 중', 두 칸과 종류는 바뀌지 않는다.
// 보내면 스낵바 '의견을 보냈어요'와 정보로 돌아가고(초점은 '의견 보내기' 행) 글과 종류는 처음으로, 못 보내면 그 화면에 글 그대로 스낵바(글은 라이팅 12/3).
// 고지는 '보낸 글은 개발자만 확인하고 답장은 보낼 수 없어요. 글에 개인정보를 작성하면 그대로 저장되니 조심하세요'(라이팅 12/3: 11/1 사용자 고지의 결, 법무 12/3 '뜻 맞아')와
// 끝에 처리방침 링크(법무 12/3 꼭: 다음 판을 처리방침 제17조① 단서로 올린 날 시행하는 조건)
// 출처(디자인 196판, 사용자 12/15 '가, 다': 졸업 요건의 작은 창은 그대로 두고 여기서도 보낸다): 앱 안에서 보낼 때만 셋째 종류가 있다. 고르면 제목과 내용 대신
// 학과(비워도 된다), 문서 주소(꼭), 문서 내용(300자, 비워도 된다)이고 고지, 주소 확인, 보낸 뒤의 글은 출처 알려 주기 팝업과 같다. 어느 요건인지는 묻지 않는다.
// 보내는 것은 학과 이름, 두 칸의 글, 앱 정보뿐이다(학번, 규정 판, 성적, 수강한 과목은 넣지 않는다, 법무 12/14). 쓴 글은 버그 제보와 기능 제안의 글과도 팝업의 글과도
// 따로 남고, 보내면 보낸 쪽만 비운다
// 이미지(디자인 260판, 사용자 12/15 '나중에 의견 보내기에 이미지 추가도 가능하도록 해줘', 백엔드 update256 docs/feedback.md 2-4절): 켜는 날(account.js FEEDBACK_IMAGES_FROM)부터 버그 제보와
// 기능 제안에 세 장까지. 고른 것은 feedbackImage 가 기기에서 작은 JPEG 로 새로 그리고(사진에 든 위치와 촬영 정보가 없어진다, 법무) 그것을 보이고 보낸다. 쓴 글처럼 앱을 닫을 때까지
// 남고 두 종류가 같이 쓴다(기기의 저장 공간에는 두지 않는다). 카메라를 바로 여는 버튼은 두지 않는다(권한과 처리방침이 바뀐다, 법무 12/26)
const FEEDBACK_URL = "https://github.com/Archi142857/tt-wizard/issues/new";
const FEEDBACK_KIND = { // 종류 → 양식 파일, 제목 머리말(양식의 title 과 같다), 내용 칸 이름(12/3 사용자가 정한 말. 양식의 'what' 칸 이름은 백엔드 몫이라 따로 맞춘다)
  bug: { form: "bug.yml", head: "[버그]", what: "제보 내용" },
  idea: { form: "idea.yml", head: "[제안]", what: "제안 내용" },
};
const fbWhat = $("fb-what"), fbTitle = $("fb-title"), fbSend = $("fb-send"), fbUnit = $("fb-unit"), fbUrl = $("fb-url"), fbDoc = $("fb-doc");
let fbSent = false; // 'GitHub에 올리기'를 누른 뒤 고치지 않았다(이 화면을 떠나면 비운다)
const FB_GH = [...fbSend.childNodes].map((n) => n.cloneNode(true)), FB_NOTE_GH = $("fb-note").textContent; // GitHub 흐름의 버튼('GitHub에 올리기'와 바깥 링크 아이콘)과 고지
/** 앱 안에서 보내나(켜는 날이 지났고 로그인 모듈에 보내기가 있다) */
const fbInApp = () => !!acct && typeof acct.feedbackOn === "function" && typeof acct.sendFeedback === "function" && acct.feedbackOn();
/** 지금 종류에 이미지를 추가할 수 있나 */
const fbImagesOn = () => fbInApp() && typeof acct.feedbackImagesOn === "function" && acct.feedbackImagesOn(fbKind());
const fbAdd = $("fb-add"), fbFile = $("fb-file"), fbImgs = $("fb-imgs"), fbPics = []; // 추가한 이미지(아래 fbPic)
let fbBusy = null; // 보내는 중: { timer, shown }
const fbKind = () => document.querySelector('input[name="fb-kind"]:checked')?.value || "bug";
const setFbKind = (kind) => { document.querySelector(`input[name="fb-kind"][value="${kind}"]`).checked = true; };
/** 버튼 글과 고지, 출처 칸과 이미지 버튼의 유무를 모드(GitHub | 앱 안 | 이미지가 있는 앱 안 | 앱 안 출처)에 맞게(보내는 중에는 그대로) */
function paintFbMode() {
  if (fbBusy) return;
  const app = fbInApp();
  $("fb-kind-src").hidden = !app;
  if (!app && fbKind() === "source") setFbKind("bug");
  $("fb-bar").classList.toggle("fb-bar", fbImagesOn());
  fbAdd.hidden = !fbImagesOn();
  const mode = !app ? "gh" : fbKind() === "source" ? "src" : fbPics.length ? "img" : "app";
  if (fbSend.dataset.mode === mode) return;
  fbSend.dataset.mode = mode;
  fbSend.replaceChildren(...(app ? ["보내기"] : FB_GH.map((n) => n.cloneNode(true))));
  // 앱 안 고지는 문장마다 줄을 연다(.sn, 디자인 184판: 한 덩이로 고르게 나누면 '보낼 수 없어요' 안에서 꺾인다). 처리방침 링크는 둘째 문장 뒤.
  // 출처의 고지는 팝업의 세 문장 그대로이고(글을 한 곳에만 둔다) 링크도 제 줄이다
  $("fb-note").replaceChildren(...(mode === "src" ? [...$("sa-note").querySelectorAll("span.sn")].flatMap((n) => [n.cloneNode(true), " "]).concat(privacyLink().map((a) => { a.className = "sn"; return a; }))
    : app ? [h("span", { class: "sn" }, `보낸 ${mode === "img" ? "의견" : "글"}은 개발자만 확인하고 답장은 보낼 수 없어요.`), " ",
      ...(mode === "img" ? [h("span", { class: "sn" }, "이미지에 다른 사람의 개인정보가 없는지 확인해 주세요."), " "] : []),
      h("span", { class: "sn" }, "글에 개인정보를 작성하면 그대로 저장되니 조심하세요", ...(PRIVACY_URL ? [" · ", ...privacyLink()] : []))] : [FB_NOTE_GH]));
}
/** 종류에 맞는 칸과 내용 칸 이름, 글자 수, 버튼(내용이, 출처는 주소가 비었거나 빈칸뿐이면 꺼진다. 제목만으로는 켜지지 않는다). 글자 수는 알림 영역이 아니라 내용 칸의 설명이다 */
function syncFeedback() {
  paintFbMode();
  const src = fbKind() === "source";
  $("fb-text").hidden = src;
  $("fb-src").hidden = !src;
  if (!src) $("fb-what-label").textContent = FEEDBACK_KIND[fbKind()].what;
  $("fb-count").replaceChildren(...charCount(fbWhat.value, fbWhat.maxLength));
  $("fb-doc-count").replaceChildren(...charCount(fbDoc.value, fbDoc.maxLength));
  fbSend.disabled = !(src ? fbUrl : fbWhat).value.trim();
  $("fb-plain").disabled = fbSend.disabled;
  fitFeedback();
}
/** 글을 따라 느는 칸의 높이(style.css 의 min·max-height 사이): 내용 칸은 여섯 줄(168)에서 열두 줄(312)까지, 출처의 문서 내용은 세 줄에서 여섯 줄까지.
 *  field-sizing 을 아는 브라우저는 CSS 가 하고, 모르는 브라우저는 여기서 맞춘다. 잠깐 줄였다 늘리는 동안 문서(팝업)가 짧아져 스크롤이 밀리지 않게 자리를 되돌린다 */
const FIELD_SIZING = !!window.CSS?.supports?.("field-sizing", "content");
function fitArea(el) {
  if (FIELD_SIZING) return;
  const box = el.closest("dialog") || document.scrollingElement, y = box.scrollTop;
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`; // 테두리까지(box-sizing: border-box)
  if (box.scrollTop !== y) box.scrollTop = y;
}
const fitFeedback = () => { if (screen === "feedback") fitArea(fbKind() === "source" ? fbDoc : fbWhat); };
window.addEventListener("resize", fitFeedback); // 폭이 바뀌면 줄이 다시 나뉜다
/** 보낸 쪽(버그 제보와 기능 제안은 한 글, src 는 출처의 세 칸)만 비우고 처음(버그 제보)으로 */
function clearFeedback(src = false) {
  if (src) {
    fbDept = null;
    fbUrl.value = fbDoc.value = "";
    paintFbDept();
  } else {
    fbTitle.value = fbWhat.value = "";
    fbSent = false;
    for (const p of fbPics.splice(0)) fbPicOut(p);
    fbImgs.hidden = true;
    fbError("");
  }
  (src ? fbDoc : fbWhat).style.height = "";
  setFbKind("bug");
  syncFeedback();
}
// 출처의 학과: 학과와 학번의 고르기·치기 칸과 같되 비울 수 있다. 넣어 둔 학과의 이름이 들어 있다
let fbDept = null; // 학과 이름. null 은 손대지 않음(넣어 둔 학과), "" 은 비움
const fbDeptNow = () => fbDept ?? (deptSaved()?.name || "");
/** 학번으로 거르지 않은 모든 학과(부)와 전공, 연합전공과 연계전공. text 가 칸에 보이고 제목으로 보내는 이름이다(연합전공은 팝업의 메타처럼 '연합전공 인공지능') */
function fbDeptItems() {
  if (!cat) return [];
  const out = [], add = (text, name, meta) => out.push({ text, name, meta, keys: [name, text] });
  for (const g of cat.colleges) for (const u of g.units) {
    add(u.name, u.name, g.name);
    if (u.splits) for (const id of u.programs) if (cat.programs[id] && progName(id) !== u.name) add(progName(id), progName(id), `${g.name} · ${u.name}`);
  }
  for (const u of cat.others) for (const id of u.programs) if (cat.programs[id]) add(progShort(id), progName(id), progName(id) === u.name ? "" : u.name);
  return out;
}
/** 고르지 않고 남긴 글의 학과: 다 지웠으면 "", 이름이 꼭 맞으면 그 학과, 아니면 null(앞의 학과로 돌아간다) */
function fbDeptOf(typed) {
  const q = findKey(typed);
  return q ? fbDeptItems().find((x) => x.keys.some((k) => findKey(k) === q))?.text ?? null : "";
}
const FB_DEPT_BAD = "학과를 목록에서 고르거나 비워 두세요";
const fbCombo = makeCombo(fbUnit, $("fb-unit-list"), {
  browse: fbDeptItems,
  all: fbDeptItems,
  current: fbDeptNow,
  pick: (x) => {
    fbDept = x.text;
    srcError(fbUnit, "");
    announce(x.meta ? `${x.meta} · ${x.name}` : x.name);
    if (!fbUrl.value.trim()) fbUrl.focus({ preventScroll: true }); // 다음에 적을 칸
  },
  leave: (typed) => {
    const to = fbDeptOf(typed);
    if (to !== null) fbDept = to;
    else if (screen === "feedback") { srcError(fbUnit, FB_DEPT_BAD); announce(FB_DEPT_BAD); } // 앞의 학과로 되돌린 까닭(198판)
  },
});
fbUnit.addEventListener("input", () => srcError(fbUnit, ""));
fbSend.addEventListener("mousedown", (e) => { if (fbCombo.editing) e.preventDefault(); }); // 학과를 치다가 바로 누르면 목록이 닫히며 버튼이 밀려 누름을 놓친다: 초점을 그대로 두고 fbSrcFields 가 닫는다
/** 학과 칸: 목록을 받기 전에는 꺼져 있다 */
function paintFbDept() {
  fbUnit.disabled = !cat;
  if (!fbCombo.editing) fbUnit.value = fbDeptNow();
}
/** 학과 목록을 받는다. 못 받아도 학과 말고는 적어 보낼 수 있다 */
function loadFbDept() {
  paintFbDept();
  if (!cat) catalogData().then(paintFbDept, () => { if (screen === "feedback" && fbKind() === "source") showSnackbar("학과 목록을 불러오지 못했어요", "다시 시도", loadFbDept); });
}
$("fb-kind").addEventListener("change", () => { // 종류를 바꿔도 쓴 글은 그대로: 내용 칸 이름만 바뀌거나 출처의 칸으로 바뀐다
  fbSent = false;
  fbError("");
  syncFeedback();
  if (fbKind() === "source") loadFbDept();
});
$("fb-kind").addEventListener("click", (e) => { if (fbBusy && e.target.matches('input[name="fb-kind"]')) e.preventDefault(); }); // 보내는 동안 종류는 그대로(화살표 키도 누름으로 온다)
for (const el of [fbTitle, fbWhat]) el.addEventListener("input", () => { fbSent = false; syncFeedback(); });
fbTitle.addEventListener("keydown", (e) => { // 제목에서 Enter(화상 키보드의 '다음')는 내용 칸으로. 한글 조합 중의 Enter 는 무시한다
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  fbWhat.focus();
});
fbUrl.addEventListener("input", () => { srcError(fbUrl, ""); syncFeedback(); });
fbUrl.addEventListener("keydown", (e) => { // Enter(화상 키보드의 '다음')는 다음 칸으로
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  fbDoc.focus();
});
fbDoc.addEventListener("input", () => {
  if (srcUrl(fbUrl.value)) srcError(fbUrl, ""); // '주소가 너무 길어요'는 글을 줄여도 풀린다
  syncFeedback();
});
fbSend.addEventListener("click", () => {
  if (fbBusy || fbSend.disabled) return;
  if (fbInApp()) { fbSendApp(); return; }
  openOut(feedbackUrl());
  fbSent = true;
  fbSend.focus({ preventScroll: true }); // 브라우저를 닫고 돌아오면 초점은 이 버튼(Safari 는 누른 버튼에 초점을 주지 않는다)
});
const FB_X = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I.x}</svg>`;
const FB_PIC_MS = 10e3; // 줄이는 데 이보다 오래 걸리면 열 수 없는 이미지로 본다(보통 1초 안)
let fbShrink = Promise.resolve(); // 하나씩 줄인다(큰 사진 여럿을 한꺼번에 펼치면 메모리가 모자란 폰이 있다)
/** 새로 생긴 작은 그림이나 오류 줄이 탭 막대 뒤에 숨지 않게 보이는 자리로 스크롤한다(항목 목록의 오류 줄과 같다). 낮은 화면에서는 버튼까지만 보여서, 고른 사람은 아무 일도 없었던 것으로 안다(QA 12/26).
 *  화상 키보드로 글을 쓰는 동안은 그대로 둔다: 쓰던 칸이 화면 밖으로 나갔다가 다음 글자를 칠 때 돌아온다(QA 12/26 밤, 360×640) */
const fbShow = (el) => {
  if (typingField(document.activeElement) && document.body.classList.contains("is-typing")) return;
  el.scrollIntoView({ block: "nearest", behavior: reduceMotion.matches ? "auto" : "smooth" });
};
/** 작은 그림 아래의 오류 줄(빈 글이면 없앤다). 두 문장이면 배열로 받아 문장 사이에서 줄이 바뀌게 한다(265판). plain: 옆에 [글만 보내기]도 */
function fbError(text, plain = false) {
  const line = [text].flat();
  $("fb-err").hidden = !text;
  $("fb-err-text").replaceChildren(...(line.length > 1 ? line.flatMap((s, i) => [i ? " " : "", h("span", { class: "sn" }, s)]) : line));
  $("fb-plain").hidden = !plain;
  if (!text) return;
  fbSay(line.join(" "), "alert");
  fbShow($("fb-err"));
}
let fbSettled = Promise.resolve(); // 이미지를 고르고 돌아온 톡백이 버튼으로 돌아왔나(fbReturn)
/** 이미지에 대해 알린다. 고르고 방금 돌아왔으면 톡백이 버튼으로 돌아온 뒤에, 부른 차례대로 */
const fbSay = (text, kind, wait) => fbSettled.then(() => { if (screen === "feedback") announce(text, kind, wait); });
let fbTurn = 0; // 몇 번째 고른 것인가
/** 안드로이드 앱에서 이미지를 고르고 돌아오면 초점은 버튼에 그대로인데 톡백은 0.8~1.5초 뒤에 화면의 맨 앞으로 옮겨 간다(QA 12/26, 웹뷰가 그런다). 고르자마자 초점을 빼 두고
 *  톡백이 옮겨 간 뒤에 한 번만 주면 버튼으로 온다. 뺐다가 바로 주면, 뺀 것을 늦게 따라간 톡백이 버튼에서 도로 나간다 */
async function fbReturn() {
  const turn = ++fbTurn, ring = fbAdd.matches(":focus-visible"); // ring: 정해 주지 않으면 크롬은 손으로 누른 사람에게도 초점 테를 보인다
  fbAdd.blur();
  await sleep(2000);
  if (turn !== fbTurn || document.activeElement !== document.body) return; // 또 골랐거나 그사이 다른 데를 눌렀다
  fbAdd.focus({ preventScroll: true, focusVisible: ring });
  await sleep(RM_LATE);
}
const FB_READ_MAX = 3e7; // 이보다 큰 파일(바이트)은 여기까지만 읽고, 줄일 차례가 오면 읽는다: 메모리를 아낀다. 컴퓨터에서는 종류를 모르는 큰 파일도 끌어다 놓을 수 있다
/** 고른 파일을 바로 읽어 둔 것. 폰에서 사진 고르기를 처음 쓸 때는 고른 뒤에 안드로이드가 파일의 수정 시각을 새로 적는데, 크로미움은 고른 뒤에 수정 시각이 바뀐 파일을 읽지 않는다. 그래서 줄일
 *  차례가 온 다음에 읽으면 뒤의 이미지가 빠졌다(QA 12/26). 고르자마자 읽기 시작하면 시각을 맞춰 보지 않는다. 읽기 전에 size, lastModified, slice 를 쓰면 안 된다: 크로미움이 그때 시각을 적어 두느라
 *  새로 켠 에뮬레이터에서는 0.3초쯤 늦게 읽기 시작했고 한두 장이 빠졌다. 그래서 크기는 읽으면서 잰다. 그래도 못 읽은 파일은 FormData 에 넣었다 꺼내면 읽힌다(size 를 본 파일은 이 길도 막힌다).
 *  두 번째 고를 때부터는 시각이 바뀌지 않아서 다 없어도 되는 것처럼 보인다 */
async function fbRead(file) {
  try {
    const from = file.stream().getReader(), parts = [];
    for (let n = 0, r; !(r = await from.read()).done; parts.push(r.value)) {
      if ((n += r.value.length) > FB_READ_MAX) { from.cancel().catch(() => {}); return file; }
    }
    return new Blob(parts, { type: file.type });
  } catch {
    const form = new FormData();
    form.append("f", file);
    return new Response(form).formData().then((d) => d.get("f")).catch(() => file);
  }
}
/** 이미지 하나 { li, img, x, blob, url, heic, image: 못 열어도 이미지로 볼 파일인가, job: 다 줄였나(못 열면 false) }. 줄이는 동안은 빈 칸이고(0.5초가 넘으면 스피너) 다 줄이면 그 그림과 빼기 버튼이
 *  들어간다. 못 열면 칸을 없앤다 */
function fbPic(file) {
  const heic = /^image\/hei[cf]/.test(file.type) || /\.hei[cf]$/i.test(file.name); // 윈도우의 Edge 는 아이폰 사진(heic)의 종류를 비워서 준다
  const box = h("span", { class: "fb-pic" }), p = { li: h("li", { class: "fb-img" }, box), heic, image: !!file.type || heic }, got = fbRead(file);
  let shown = 0;
  const spin = setTimeout(() => { shown = performance.now(); box.append(h("span", { class: "spinner", "aria-hidden": "true" })); }, 500);
  p.job = fbShrink = fbShrink.then(() => Promise.race([got.then((f) => acct.feedbackImage(f)), sleep(FB_PIC_MS)])).catch(() => null).then(async (r) => {
    clearTimeout(spin);
    if (shown) await sleep(Math.max(0, 200 - (performance.now() - shown))); // 한번 뜬 스피너는 200ms 이상
    if (r) {
      p.blob = r.blob;
      p.url = URL.createObjectURL(r.blob);
      p.img = h("img", { src: p.url, draggable: "false" });
      p.x = h("button", { type: "button", class: "fb-x", "aria-disabled": fbBusy && "true" }, svg(FB_X));
      box.replaceChildren(p.img);
      p.li.append(p.x);
    } else {
      fbPics.splice(fbPics.indexOf(p), 1);
      fbPicOut(p);
    }
    paintFbPics();
    return !!r;
  });
  return p;
}
function fbPicOut(p) {
  p.li.remove();
  if (p.url) URL.revokeObjectURL(p.url);
}
/** 번호를 매기고, 목록의 유무와 고지를 맞춘다 */
function paintFbPics() {
  fbPics.forEach((p, i) => {
    if (!p.img) return;
    p.img.alt = `이미지 ${i + 1}`;
    p.x.setAttribute("aria-label", `이미지 ${i + 1} 빼기`);
  });
  fbImgs.hidden = !fbPics.length;
  paintFbMode();
}
const fbFull = () => `이미지는 ${acct.FEEDBACK_IMAGES.count}장까지 추가할 수 있어요`, FB_IMAGES_ONLY = "이미지 파일만 추가할 수 있어요";
/** 열지 못한 것들의 오류 줄. HEIC(갤럭시의 고효율 사진, 아이폰 원본)는 사파리만 연다: 사진 고르기에는 보이는데 추가되지 않으니 까닭을 말한다(QA 12/26) */
function fbUnread(list) {
  const images = list.filter((p) => p.image);
  if (!images.length) return FB_IMAGES_ONLY;
  return images.some((p) => p.heic) ? ["HEIC 이미지는 추가할 수 없어요.", "화면에 띄우고 캡처해서 추가해 주세요."] : `이미지 ${images.length}장을 열 수 없어요`;
}
/** 고르거나, 붙여 넣거나, 끌어다 놓은 파일을 추가한다. 세 장이 넘으면 차례대로 들어갈 만큼만, 이미지가 아닌 파일(컴퓨터에서는 PDF 나 동영상도 고르거나 놓을 수 있다)은 빼고.
 *  오류 줄은 하나만: 열 수 없는 이미지, 세 장이 넘음, 이미지가 아닌 파일 차례로 앞의 것(디자인 265판. HEIC 네 장을 고르면 하나도 없는데 세 장까지라고 나왔다). 뒤의 둘은 고르자마자 알아서
 *  먼저 보이고, 열 수 없는 이미지가 나오면 바뀐다 */
async function fbAddFiles(files) {
  if (fbBusy || !files.length) return;
  const images = files.filter((f) => !f.type || f.type.startsWith("image/")), add = images.slice(0, acct.FEEDBACK_IMAGES.count - fbPics.length).map((f) => fbPic(f));
  const why = add.length < images.length ? fbFull() : images.length < files.length ? FB_IMAGES_ONLY : "";
  fbImgs.append(...add.map((p) => p.li));
  fbPics.push(...add);
  paintFbPics();
  fbError(why);
  if (!why) fbShow(fbImgs);
  const done = await Promise.all(add.map((p) => p.job)), bad = add.filter((_, i) => !done[i]), n = add.length - bad.length;
  if (bad.some((p) => p.image) || (bad.length && !why)) fbError(fbUnread(bad));
  if (n) fbSay(`이미지 ${n}장을 추가했어요`);
}
fbAdd.addEventListener("click", () => {
  if (fbBusy) return;
  fbAdd.focus({ preventScroll: true }); // 고르고 돌아오면 초점은 이 버튼(Safari 는 누른 버튼에 초점을 주지 않는다)
  if (fbPics.length >= acct.FEEDBACK_IMAGES.count) { fbError(fbFull()); return; } // 다 차도 버튼은 그대로 두고 누르면 까닭을 말한다
  fbKeep();
  fbFile.value = ""; // 앞에 고른 것을 다시 골라도 온다
  fbFile.dataset.limit = acct.FEEDBACK_IMAGES.count - fbPics.length; // 더 추가할 수 있는 장수. 아이폰 앱의 사진 고르기가 이만큼만 고르게 한다
  fbFile.click(); // 아이폰 앱에서는 native.js 가 받아 앱의 사진 고르기를 띄운다(웹뷰의 고르기에는 카메라가 있다)
});
fbFile.addEventListener("change", () => { if (SHELL === "android") fbSettled = fbReturn(); fbAddFiles([...fbFile.files]); });
fbImgs.addEventListener("click", (e) => {
  const x = e.target.closest(".fb-x"), i = x && !fbBusy ? fbPics.findIndex((p) => p.x === x) : -1;
  if (i < 0) return;
  fbPicOut(fbPics.splice(i, 1)[0]);
  fbError("");
  paintFbPics();
  (fbPics[i]?.x || fbPics[i - 1]?.x || fbAdd).focus({ preventScroll: true }); // 그 자리로 온 ×, 없으면 앞의 ×
  fbSay("이미지를 뺐어요", "status", RM_LATE);
});
$("fb-plain").addEventListener("click", () => { if (!fbBusy) fbSendApp(true); });
// 컴퓨터: 캡처를 붙여 넣거나(클립보드에 글이 없을 때) 이미지 파일을 끌어다 놓아도 추가된다. 파일은 화면 아무 데나 놓아도 받는다: 받지 않으면 브라우저가 그 파일을 열어 쓴 글이 없어진다
// (요건 출처에서는 추가하지 않고 여는 것만 막는다)
document.addEventListener("paste", (e) => {
  if (screen !== "feedback" || !fbImagesOn() || topSheet()) return;
  const cd = e.clipboardData, files = [...cd.files].filter((f) => f.type.startsWith("image/"));
  if (!files.length || cd.getData("text/plain")) return;
  e.preventDefault();
  fbAddFiles(files);
});
let fbDragT = 0;
const fbDrag = (on) => { clearTimeout(fbDragT); fbAdd.closest(".fb-card").classList.toggle("is-drop", on); };
for (const type of ["dragenter", "dragover", "drop"]) {
  document.addEventListener(type, (e) => {
    if (screen !== "feedback" || !fbInApp() || !acct.feedbackImagesOn?.() || !e.dataTransfer?.types.includes("Files")) return;
    e.preventDefault();
    const on = fbImagesOn() && !fbBusy;
    e.dataTransfer.dropEffect = on ? "copy" : "none";
    fbDrag(on && type !== "drop");
    fbDragT = setTimeout(fbDrag, 500, false); // 끌고 있는 동안 dragover 가 줄곧 온다. 창 밖으로 나가거나 그만두면 끊긴다
    if (on && type === "drop") fbAddFiles([...e.dataTransfer.files]);
  });
}
// 안드로이드는 메모리가 모자라면 사진을 고르는 동안 앱을 닫는다. 돌아오면 처음부터 켜져 쓴 글이 없어지므로, 고르러 나가기 바로 전에 이 기기에 적어 두고 돌아오면 지운다(디자인 260판)
const FB_KEEP = "fbkeep";
const fbKeep = () => { if (SHELL === "android" && (fbTitle.value || fbWhat.value)) store.set(FB_KEEP, { kind: fbKind(), title: fbTitle.value, what: fbWhat.value }); };
const fbBack = () => { if (SHELL === "android") store.del(FB_KEEP); };
for (const type of ["change", "cancel"]) fbFile.addEventListener(type, fbBack);
document.addEventListener("visibilitychange", () => { if (!document.hidden) fbBack(); });
{
  const was = SHELL === "android" ? store.get(FB_KEEP, null) : null;
  if (was) {
    setFbKind(was.kind === "idea" ? "idea" : "bug");
    fbTitle.value = String(was.title || "").slice(0, fbTitle.maxLength);
    fbWhat.value = String(was.what || "").slice(0, fbWhat.maxLength);
    fbBack();
  }
}
/** 앱 안에서 못 보낸 까닭(라이팅 12/3). 의견 보내기와 출처 알려 주기가 같이 쓴다 */
const sendFail = (e, other) => (e.code === "OFFLINE" ? "인터넷에 연결되지 않았어요" : e.code === "LIMIT" ? "잠시 뒤에 다시 보내 주세요" : other);
/** 출처로 보낼 것. 주소가 아니거나 학과에 목록에 없는 글을 남겼으면 그 칸으로 가서 아래에 오류 줄을 띄우고 null(학과의 오류 줄은 앞의 학과로 되돌리는 fbCombo leave 가 띄운다) */
function fbSrcFields() {
  const half = fbCombo.editing && fbDeptOf(fbUnit.value) === null;
  fbCombo.close();
  if (half) { announce(FB_DEPT_BAD, "alert"); fbUnit.focus(); return null; }
  srcError(fbUnit, "");
  const { text, bad } = srcText(fbUrl.value, fbDoc.value);
  srcError(fbUrl, bad);
  if (bad) { announce(bad, "alert"); fbUrl.focus(); return null; }
  return { kind: "source", title: `[출처] ${fbDeptNow()}`.trim(), what: text, app: appInfo() };
}
/** 앱 안에서 보내기(183판, 출처는 196판, 이미지는 260판. plain: 이미지를 빼고). 떠나도 보내기는 이어지고 결과는 스낵바가 알린다 */
async function fbSendApp(plain = false) {
  const src = fbKind() === "source", f = src ? fbSrcFields() : feedbackFields(), ok = (v) => (v.toWellFormed ? v.toWellFormed() : v);
  if (!f || !f.what) return;
  const pics = src || plain ? [] : [...fbPics];
  const lock = (on) => {
    for (const el of [fbTitle, fbWhat, fbUnit, fbUrl, fbDoc]) el.readOnly = on;
    for (const el of [fbAdd, ...fbImgs.querySelectorAll(".fb-x")]) if (on) el.setAttribute("aria-disabled", "true"); else el.removeAttribute("aria-disabled");
  };
  fbError("");
  fbBusy = { timer: 0, shown: 0 };
  fbBusy.timer = setTimeout(() => {
    if (!fbBusy) return;
    fbBusy.shown = performance.now();
    fbSend.replaceChildren(h("span", { class: "spinner", "aria-hidden": "true" }), "보내는 중"); // busyButton 과 같은 꼴(초점은 버튼에 그대로)
  }, 500);
  fbSend.focus({ preventScroll: true }); // 누르기 전 칸에 초점이 남아 있을 수 있다(위 mousedown, Safari)
  fbSend.setAttribute("aria-busy", "true");
  lock(true);
  let fail = null;
  try {
    const done = await Promise.all(pics.map((p) => p.job)), bad = pics.filter((_, i) => !done[i]); // 줄이는 중에 눌렀으면 다 줄인 뒤에 보낸다
    if (bad.length) fail = { bad }; // 누른 뒤에 열 수 없는 것이 나왔다: 빼고 보내면 빠진 것을 모른다
    else await acct.sendFeedback({ kind: f.kind, title: ok(f.title), what: ok(f.what), app: ok(f.app), images: pics.map((p) => p.blob) });
  } catch (e) { fail = e || {}; }
  clearTimeout(fbBusy.timer);
  if (fbBusy.shown) { const rest = 200 - (performance.now() - fbBusy.shown); if (rest > 0) await sleep(rest); } // 한번 뜬 스피너는 200ms 이상
  fbBusy = null;
  fbSend.removeAttribute("aria-busy");
  lock(false);
  fbSend.dataset.mode = "";
  if (!fail) {
    const here = screen === "feedback";
    clearFeedback(src);
    const say = () => showSnackbar(src ? "출처를 보냈어요" : "의견을 보냈어요");
    if (!here) { say(); return; } // 이미 떠났으면 화면은 두고 스낵바만
    // 정보로(뒤로와 같다), 초점은 '의견 보내기' 행. 스낵바는 화면이 다 바뀐 뒤에
    const row = $("view-info").querySelector('[data-info="feedback"]');
    if (row) openers[`${tab}:feedback`] = row;
    backThen(say);
    return;
  }
  syncFeedback(); // 글과 종류는 그대로, 버튼은 다시 '보내기'
  const here = screen === "feedback", full = fail.code === "LIMIT_IMAGES", why = full ? "지금은 이미지를 보낼 수 없어요" : fail.bad ? fbUnread(fail.bad) : "";
  if (why) fbError(why, full); // 스낵바로 띄우면 방금 누른 '보내기'를 덮어, 한 번 더 누르면 [글만 보내기]가 눌린다. 떠났으면 돌아왔을 때 보인다
  if (full && !here) showSnackbar("이미지가 있는 의견은 지금 보낼 수 없어요", "글만 보내기", () => fbSendApp(true));
  else if (!why || !here) showSnackbar(sendFail(fail, src ? "출처를 보내지 못했어요" : "의견을 보내지 못했어요")); // 화면을 떠난 뒤에도 무엇인지 알게(라이팅 12/3)
  if (here) fbSend.focus({ preventScroll: true });
}
/** 쓴 글을 채운 새 이슈 주소(docs/feedback.md): template=<양식>&title=<머리말 제목>&what=<내용>&app=<앱 정보>, 값마다 encodeURIComponent.
 *  제목이 비었으면 내용의 첫 줄(50자까지)을 제목으로 */
function feedbackFields() {
  const kind = FEEDBACK_KIND[fbKind()], what = fbWhat.value.trim();
  let title = fbTitle.value.trim() || [...what.split("\n")[0].trim()].slice(0, Number(fbTitle.maxLength)).join("");
  if (!title.startsWith(kind.head)) title = `${kind.head} ${title}`; // 쓴 사람이 머리말을 이미 붙였으면 한 번만
  return { kind: fbKind(), form: kind.form, title, what, app: appInfo() };
}
function feedbackUrl() {
  const f = feedbackFields(), q = { template: f.form, title: f.title, what: f.what, app: f.app };
  // 짝 잃은 서로게이트가 있으면 encodeURIComponent 가 멈추므로(URIError) 먼저 고친다
  return `${FEEDBACK_URL}?${Object.entries(q).map(([k, v]) => `${k}=${encodeURIComponent(v.toWellFormed ? v.toWellFormed() : v)}`).join("&")}`;
}
/** 앱 정보 '0.10.0 · Android 14 · 앱 · 2026년 2학기'(docs/feedback.md): 판, 운영체제와 주 판, 앱·설치한 웹 앱·웹, 보던 학기(정보를 연 탭의 학기).
 *  시간표·기기 이름은 넣지 않는다. 화면에는 보이지 않고 GitHub 양식에서 보고 고칠 수 있다 */
function appInfo() {
  const shell = IN_APP ? "앱" : SHELL === "pwa" ? "설치한 웹 앱" : "웹";
  const sem = (infoFrom === "explore" ? state.semester : mine.sem) || state.semester || mine.sem;
  return [APP_VERSION, osName(), shell, semesterLabel(sem)].filter(Boolean).join(" · ");
}
/** 운영체제와 주 판('Android 14', 'iOS 18', 'iPadOS 18', 'Windows 11', 'macOS 15'). 크로미움은 user agent 의 판을 고정해 두어(안드로이드는 늘 'Android 10; K',
 *  윈도우는 10.0, 맥은 10_15_7) 알 수 있으면 사용자 에이전트 클라이언트 힌트의 판을 쓴다(이 화면을 열 때 물어 둔다. 기기 이름은 묻지 않는다).
 *  iOS 26 Safari 도 판을 18_6 에 고정해 'Version/'(Safari 판 = iOS 판)과 큰 쪽을 쓴다. iPad 는 컴퓨터용 Safari 이름으로 오기도 한다(터치가 있는 Macintosh). 모르면 이름만 */
let osHint = null; // 클라이언트 힌트의 운영체제 판('14.0.0'). 묻기 전 null, 못 받으면 ""
function askOsHint() {
  const ch = navigator.userAgentData;
  if (osHint !== null || !ch?.getHighEntropyValues) return;
  osHint = "";
  ch.getHighEntropyValues(["platformVersion"]).then((v) => { osHint = String(v.platformVersion || ""); }, () => {});
}
function osName() {
  const ua = navigator.userAgent, plat = navigator.userAgentData?.platform || "", hint = parseInt(osHint, 10) || 0;
  const num = (re) => Number((re.exec(ua) || [])[1]) || 0;
  const named = (name, v) => (v ? `${name} ${v}` : name);
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (/iPhone|iPod/.test(ua) || ipad) return named(ipad ? "iPadOS" : "iOS", Math.max(num(/ OS (\d+)_/), num(/Version\/(\d+)/)));
  if (plat === "Android" || /Android/.test(ua)) return named("Android", hint || (/Android 10; K\b/.test(ua) ? 0 : num(/Android (\d+)/)));
  if (plat === "Windows" || /Windows/.test(ua)) return hint ? (hint >= 13 ? "Windows 11" : "Windows 10") : "Windows";
  if (plat === "macOS" || /Macintosh/.test(ua)) return named("macOS", hint);
  if (plat === "Chrome OS" || /CrOS/.test(ua)) return "ChromeOS";
  return plat === "Linux" || /Linux/.test(ua) ? "Linux" : "";
}
/** 이 화면을 보일 때: 칸 이름·글자 수·버튼·높이를 맞추고 운영체제 판을 물어 둔다. 앱 안에서 보내면 출처의 학과 목록도 받는다 */
function renderFeedback() {
  const show = () => { syncFeedback(); if (fbInApp()) loadFbDept(); };
  askOsHint();
  if (!fbBusy) { fbCombo.close(); srcError(fbUnit, ""); srcError(fbUrl, ""); if ($("fb-plain").hidden) fbError(""); } // 학과 목록을 연 채 떠났어도 닫힌 채로. 떠난 뒤에 이미지만 못 보낸 줄은 남긴다
  show();
  if (!acct) accountMod().then(() => { if (screen === "feedback") show(); }, () => {}); // 켤 때 아직 안 왔으면 오면 모드를 맞춘다
}

// ---------------------------------------------------------------- 탭, 화면 이동과 뒤로 가기(디자인 규칙 '탭', '뒤로 가기')
// 아래 탭 셋: 내 시간표(내 시간표 → 과목 추가), 탐색(입력 → 결과 → 전체 화면 지도), 테마(한 화면. 10/23 오후). 내 시간표의 동선 확인하기는 그 시간표를 탐색 탭으로
// 보낸다(routeTt). 정보(정보 → 자료 출처·의견 보내기·개발자 정보·오픈소스 라이선스)는
// 탭과 같은 층의 셋째 묶음 'info' 다(10/23 사용자: 시간표 탭에서 정보를 열고 동선 탐색에 다녀오면 시간표 탭에 정보가 다시 떴다. "이걸 다 동일한 층위로 맞춰줘").
// 탭처럼 제 화면 더미(stacks.info)와 스크롤 자리를 기억하고, 탭을 누르면 그 탭의 화면으로 가며(정보는 어느 탭에도 쌓이지 않는다), 열 때와 나갈 때는 탭을
// 바꿀 때처럼 바로 바뀐다. 막대·사이드바에서는 정보에 있는 동안 세 탭 모두 고르지 않은 모양이고 컴퓨터 사이드바의 '정보'가 고른 모양이다.
// 화면만 기록(pushState)을 남기고 탭 바꾸기, 요일 탭, 순위 선택, 시트는 남기지 않는다. 탭마다 쌓인 화면(stacks)과 스크롤 자리를 기억한다.
// 기록은 늘 [켤 때 연 탭의 첫 화면, (다른 탭이면 그 탭의 첫 화면), 그 탭에 쌓인 화면 …]이다: 탭을 바꾸면 기록을 첫 화면까지 되감고(history.go) 새 탭의
// 것을 다시 쌓는다. 그래서 탭의 첫 화면에서 뒤로 가면 켤 때 연 탭의 첫 화면, 거기서 뒤로 가면 앱을 나간다(안드로이드 원칙. 스토어 앱의 뒤로 가기는
// native.js 가 열린 시트를 닫거나 history.back 을 부르고, 되돌아갈 기록이 없으면 앱을 내린다). 앱을 켜면 그 학기에 저장한 시간표가 있으면 내 시간표,
// 없으면 탐색에서 시작한다. 내 시간표 탭의 동선 화면은 10/23 오후에 없앴다(동선 확인하기가 탐색 탭으로 보낸다).
// 정보의 기록은 연 탭의 기록 위에 얹는다: [… 연 탭에 쌓인 화면, 정보, (자료 출처·라이선스)]. 그래서 정보의 첫 화면에서 뒤로 가면 정보를 연 그 화면이다.
// 정보에서 다른 탭을 누르면 탭을 바꿀 때처럼 첫 화면까지 되감고 그 탭의 것을 쌓는다(정보를 연 탭이면 정보만큼 되돌린다)

// 과목 추가(add)는 내 시간표 화면이다: 넓은 화면은 그 오른쪽 칸, 폰 폭은 그 위의 시트(넓은 화면에서 연 기록을 폰 폭에서 보일 때. 폰에서 연 시트는 화면이 아니다)
const VIEW_EL = { input: "view-input", mine: "view-mine", add: "view-mine", result: "view-result", map: "view-map", info: "view-info", page: "view-page",
  feedback: "view-feedback", theme: "view-theme", dept: "view-dept", setup: "view-dept", grad: "view-grad", rmap: "view-rmap", notify: "view-notify", account: "view-account", friends: "view-friends",
  friend: "view-friend", frpv: "view-frpv", login: "view-login", tour: "view-tour" };
const VIEW_ELS = [...new Set(Object.values(VIEW_EL))];
const H1 = { input: "input-title", mine: "mine-title", add: "add-panel-title", result: "result-title", map: "map-title", info: "info-title", page: "page-title",
  feedback: "feedback-title", theme: "theme-title", dept: "dept-title", setup: "setup-title", grad: "grad-title", rmap: "rmap-title", notify: "notify-title", account: "account-title", friends: "friends-title",
  friend: "friend-title", frpv: "frpv-title", login: "login-title", tour: "tour-title" };
const ROOT = { mine: "mine", explore: "input", theme: "theme", info: "info", grad: "grad", friends: "friends" };
const TABS = ["mine", "explore", "theme"]; // 막대·사이드바의 탭 단추(정보는 폰은 탭 첫 화면 상단 바의 ⓘ, 컴퓨터는 사이드바 맨 아래 '정보')
// 학과·학번을 켠 뒤(deptOn)에는 셋째에 졸업 요건(디자인 124판 TabBar: 시간표 · 동선 탐색 · 졸업 요건 · 테마), 로그인을 연 뒤(accountWanted)에는 테마 앞에 친구
// (11/15 사용자 "친구도 탭으로 빼는 게 낫긴 하겠다". 그 전에는 내 시간표 머리 줄의 친구 버튼이 연 시간표 탭의 하위 화면이었다). 로그인 모듈을 받기 전에도 탭은 선다(막대가 뒤늦게 늘지 않게)
const tabList = () => ["mine", "explore", ...(deptOn() ? ["grad"] : []), ...(accountWanted() ? ["friends"] : []), "theme"];
// 탭 이름(10/23 사용자: "'시간표', '동선 탐색' 뭐 이런 느낌으로", 오후 "테마도 걍 탭 하나로 빼자"). 아래 탭 막대와 컴퓨터의 사이드바가 같은 이름을 보인다
const TAB_NAME = { mine: "시간표", explore: "동선 탐색", theme: "테마", grad: "졸업 요건", friends: "친구" };
// 탭 아이콘 [선, 채운 판]. 채운 판의 뚫린 선(격자의 칸 선)은 알약 색(--tab-ind)으로 그린다(style.css)
const TAB_ICON = {
  mine: ['<rect x="3.5" y="4.5" width="17" height="16" rx="2.5"/><path d="M3.5 9.5h17M9.2 9.5v11M14.8 9.5v11"/>',
    '<rect x="3.5" y="4.5" width="17" height="16" rx="2.5" fill="currentColor"/><path d="M3.5 9.5h17M9.2 9.5v11M14.8 9.5v11" stroke="var(--tab-ind)" stroke-width="1.8"/>'],
  // 동선 탐색: 두 끝(출발·도착 점)을 잇는 길이 W 모양(10/23 사용자: 시간표 아이콘이 TT 를 닮았으니 동선 탐색은 W 를). 고르면 두 점을 채운다
  explore: ['<circle cx="4.5" cy="7" r="2"/><circle cx="19.5" cy="7" r="2"/><path d="M4.5 9C4.5 15 6.4 19 8.25 19S12 11.5 12 11.5 13.9 19 15.75 19 19.5 15 19.5 9"/>',
    '<circle cx="4.5" cy="7" r="2" fill="currentColor"/><circle cx="19.5" cy="7" r="2" fill="currentColor"/><path d="M4.5 9C4.5 15 6.4 19 8.25 19S12 11.5 12 11.5 13.9 19 15.75 19 19.5 15 19.5 9"/>'],
  // 테마: 팔레트(엄지 자리가 파인 둥근 판과 물감 점 넷. 디자인 75판 TabBar 그대로). 고르면 판을 채우고 점을 알약 색으로 뚫는다
  theme: ['<path d="M12 3.5C7.3 3.5 3.5 7.3 3.5 12s3.8 8.5 8.5 8.5c1.2 0 1.9-.9 1.6-2-.3-1.2.5-2.3 1.8-2.3H17c1.9 0 3.5-1.6 3.5-3.6C20.5 7.4 16.7 3.5 12 3.5z"/>'
    + ["7.6 12.3", "8.9 8.1", "13.2 6.9", "16.9 9.4"].map((c) => { const [x, y] = c.split(" "); return `<circle cx="${x}" cy="${y}" r="1.25" fill="currentColor" stroke="none"/>`; }).join(""),
  '<path d="M12 3.5C7.3 3.5 3.5 7.3 3.5 12s3.8 8.5 8.5 8.5c1.2 0 1.9-.9 1.6-2-.3-1.2.5-2.3 1.8-2.3H17c1.9 0 3.5-1.6 3.5-3.6C20.5 7.4 16.7 3.5 12 3.5z" fill="currentColor"/>'
    + ["7.6 12.3", "8.9 8.1", "13.2 6.9", "16.9 9.4"].map((c) => { const [x, y] = c.split(" "); return `<circle cx="${x}" cy="${y}" r="1.3" fill="var(--tab-ind)" stroke="none"/>`; }).join("")],
  // 졸업 요건: 학사모(마름모 판, 그 아래 둥근 띠, 판 오른쪽 끝에서 내려오는 술. 디자인 124판 TabBar 그대로). 고르면 마름모를 채운다
  grad: ['<path d="M2.5 9.2L12 4.6l9.5 4.6L12 13.8z"/><path d="M6.6 11.4v4.4c0 1.5 2.4 3 5.4 3s5.4-1.5 5.4-3v-4.4"/><path d="M21.5 9.2v5.3"/>',
    '<path d="M2.5 9.2L12 4.6l9.5 4.6L12 13.8z" fill="currentColor"/><path d="M6.6 11.4v4.4c0 1.5 2.4 3 5.4 3s5.4-1.5 5.4-3v-4.4"/><path d="M21.5 9.2v5.3"/>'],
  // 친구: 사람 둘(디자인 130판 내 시간표 머리 줄 친구 버튼의 그림 그대로). 고르면 앞사람(머리와 몸)을 채운다
  friends: ['<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 20c.4-3.6 3.1-6 6.5-6s6.1 2.4 6.5 6"/><path d="M15.3 5.2a3.5 3.5 0 0 1 0 6.6"/><path d="M17.7 14.5c2.2.7 3.5 2.7 3.8 5.5"/>',
    '<circle cx="9" cy="8.5" r="3.5" fill="currentColor"/><path d="M2.5 20c.4-3.6 3.1-6 6.5-6s6.1 2.4 6.5 6z" fill="currentColor"/><path d="M15.3 5.2a3.5 3.5 0 0 1 0 6.6"/><path d="M17.7 14.5c2.2.7 3.5 2.7 3.8 5.5"/>'],
};
// 사이드바 '정보'의 ⓘ [선, 채운 판]: 정보에 있는 동안 탭처럼 고른 모양(채운 원, 안의 i 는 알약 색)
const INFO_ICON = ['<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="7.8" r=".6" fill="currentColor"/>',
  '<circle cx="12" cy="12" r="9" fill="currentColor"/><path d="M12 11v5" stroke="var(--tab-ind)"/><circle cx="12" cy="7.8" r=".6" fill="var(--tab-ind)" stroke="var(--tab-ind)"/>'];
let screen = "input", depth = 0, tab = "mine", launchTab = "mine", screenTab = "mine";
let rebuild = null; // 탭을 바꾸며 기록을 되감는 중: 되감기가 끝나면(popstate) 새 탭의 기록을 쌓는다
const stacks = { explore: [{ view: "input", extra: {} }], mine: [{ view: "mine", extra: {} }], theme: [{ view: "theme", extra: {} }], info: [{ view: "info", extra: {} }],
  grad: [{ view: "grad", extra: {} }], friends: [{ view: "friends", extra: {} }] };
const scrollOf = {}, openers = {}, lastFocus = {};
let hostLink = ""; // 앱 안 브라우저(HOST)에서 시간표 링크나 친구 초대 링크로 열었으면 주소에 그대로 둘 그 '#' 뒤
/** 기록에 적을 주소. 앱 안 브라우저에서 링크로 열었으면 화면을 옮겨도 늘 그 링크다: 그 앱 메뉴의 '외부 브라우저에서 열기'는 지금 주소를 넘겨서, 지우면 TT Wizard 앱도 초대도 열리지 않았다(12/27 사용자 제보) */
const urlOf = (hash = "") => hostLink || hash || location.pathname + location.search;
let infoFrom = null, infoBase = null; // 정보를 연 탭, 기록에서 정보 첫 화면의 깊이(정보를 연 적이 없으면 null)
/** 그 묶음 첫 화면의 기록 깊이: 켤 때 연 탭 0, 다른 탭 1, 정보는 연 탭의 기록 위 */
const baseDepth = (t) => (t === "info" ? infoBase : t === launchTab ? 0 : 1);

/** 탐색 결과를 지운다(담은 과목·분반·조건·학기가 바뀌었다). 보이지 않는 탐색 탭에 쌓인 결과 화면은 거둔다 */
function dropExplore() {
  state.result = null;
  if (tab !== "explore") stacks.explore.length = 1;
}

function go(name, extra = {}) {
  openers[`${tab}:${name}`] = document.activeElement;
  stacks[tab].push({ view: name, extra });
  depth += 1;
  history.pushState({ tab, view: name, depth, ...extra }, "", urlOf(`#${extra.page || name}`));
  showView(name, "forward", extra);
}

function back() {
  if (depth > 0) history.back();
  else showView(ROOT[tab], "back");
}
/** 뒤로 가고, 그 화면이 다 바뀐 뒤 f 를 한 번 부른다: 화면을 바꾸면 스낵바가 닫혀서(showView) 결과를 알리는 스낵바는 이때 띄운다. 기록이 움직이지 않으면 0.8초 뒤에 부른다 */
function backThen(f) {
  let called = false;
  const run = () => { if (!called) { called = true; f(); } };
  if (depth > 0) { window.addEventListener("popstate", () => viewDone.then(run), { once: true }); setTimeout(run, 800); back(); } else { back(); viewDone.then(run); }
}

/** 탭을 바꾼다: 그 탭에서 마지막으로 보던 화면과 스크롤 자리로. 고른 탭을 다시 누르면 그 탭의 첫 화면으로, 첫 화면이면 맨 위로.
 *  정보에서 누르면: 정보를 연 탭이면 정보만큼 기록을 되돌리고(그 탭의 마지막 화면), 다른 탭이면 탭을 바꿀 때처럼 되감아 쌓는다.
 *  after: 다른 탭으로 바꾸고 그 화면이 다 바뀐 뒤 부른다(동선 확인하기의 여는 자리와 되돌리기 스낵바, 위젯에서 온 지도) */
function switchTab(next, after) {
  if (rebuild || !tabList().includes(next)) return;
  if (next === tab) { toFirst(); return; }
  if (tab === "info" && next === infoFrom) { history.go(-(depth - infoBase + 1)); return; }
  const apply = () => {
    const target = stacks[next];
    if (next === "friends" && target.length > 1 && twoPane.matches) { // 폰 폭에서 연 하위 화면이 남아 있다: 그것을 고른 두 칸으로 한 번만(199판). 남겨 두면 탭을 열 때마다 그 친구로 돌아간다
      const sub = target.pop();
      frPick = sub.view === "friend" ? sub.extra.uid : "preview";
      frAuto = false;
      target.length = 1;
    }
    if (next !== launchTab) history.pushState({ tab: next, view: ROOT[next], depth: 1 }, "", urlOf(`#${ROOT[next]}`));
    target.slice(1).forEach((en, i) => history.pushState({ tab: next, view: en.view, depth: baseDepth(next) + 1 + i, ...en.extra }, "", urlOf(`#${en.extra.page || en.view}`)));
    depth = baseDepth(next) + target.length - 1;
    enterTab(next);
    const top = target[target.length - 1];
    showView(top.view, "tab", top.extra);
    if (after) viewDone.then(after); // 화면 바꾸기(apply)가 끝난 뒤에: 화면 전환이 있으면 apply 가 한 박자 늦게 돌아, 먼저 부르면 after 가 띄운 스낵바를 거둔다
  };
  if (depth > 0) { rebuild = apply; history.go(-depth); } else apply();
}
/** 고른 탭(정보)을 다시 눌렀다: 그 묶음의 첫 화면으로, 첫 화면이면 맨 위로 */
function toFirst() {
  const n = stacks[tab].length - 1;
  if (n > 0) history.go(-n);
  else window.scrollTo({ top: 0, behavior: reduceMotion.matches ? "auto" : "smooth" });
}
function enterTab(next) {
  if (tab === "friends" && next !== "friends") frCame.clear(); // '초대 링크로 온 친구'는 한 번 보고 떠나면 다음부터 '친구' 묶음에 있다(273판)
  tab = next;
  if (frPending) inviteKeep(); // 친구 탭을 떠났거나 돌아왔다
}

/** 아래 탭 막대(알약 안에 아이콘 20 + 이름. 탭 넷 이상인 폰은 아이콘 24를 감싼 알약 아래에 이름)와 컴퓨터의 사이드바(아이콘 24 + 이름): 고른 것에 aria-current="page"와 채운 아이콘.
 *  이름이 보이므로 버튼 이름은 그 글자다. 둘 중 하나만 보인다(style.css 의 1100px 규칙). 정보에 있는 동안은 세 탭 모두 고르지 않은 모양이고
 *  사이드바 맨 아래 '정보'가 고른 모양이다(탭과 같은 층. 폰의 ⓘ 는 탭 첫 화면의 상단 바에만 있어 정보 화면에서는 보이지 않는다) */
function renderTabs() {
  for (const b of document.querySelectorAll(".sidebar [data-open-info]")) {
    const on = tab === "info";
    if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    b.replaceChildren(icon(INFO_ICON[on ? 1 : 0]), h("span", {}, "정보"));
  }
  const keys = tabList();
  for (const list of document.querySelectorAll(".tabbar ul, .sidebar ul")) {
    const bar = !list.closest(".sidebar");
    if (list.dataset.tabs !== keys.join(" ")) { // 처음, 또는 졸업 요건 탭이 생겼다(시행일, 웹 개발자 메뉴)
      list.dataset.tabs = keys.join(" ");
      list.replaceChildren(...keys.map((k) => h("li", {}, h("button", bar
        ? { type: "button", class: "tab", "data-tab": k }
        : { type: "button", class: "sb-item", "data-tab": k }))));
      if (bar) requestAnimationFrame(() => tabFit());
    }
    for (const b of list.querySelectorAll("[data-tab]")) {
      const on = b.dataset.tab === tab;
      if (b.firstChild && b.hasAttribute("aria-current") === on) continue; // 모양이 그대로인 탭은 다시 그리지 않는다(고른 탭과 앞서 고른 탭만 바뀐다)
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
      let pic = icon(TAB_ICON[b.dataset.tab][on ? 1 : 0], bar ? 20 : 24);
      // 탭 막대는 아이콘을 늘 감싼다(이름 위 배치에서 알약이 아이콘만 감싼다, style.css .is-tight). 친구는 받은 요청의 빨간 점 자리(paintFriendTab)
      if (bar || b.dataset.tab === "friends") pic = h("span", { class: "tab-ic" }, pic);
      const name = h("span", bar ? { class: "tab-name" } : {}, TAB_NAME[b.dataset.tab]);
      b.replaceChildren(...(bar ? [h("span", { class: "ind" }, pic, name)] : [pic, name]));
    }
  }
  paintFriendTab();
}
for (const nav of document.querySelectorAll(".tabbar, .sidebar nav")) {
  nav.addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (b) switchTab(b.dataset.tab); });
}
// ---- 탭 사이 밀어 넘기기(11/16 사용자: "탭마다 넘기는 건 스와이프가 가능하게 해줘"). 디자인 규칙은 지도 끌기·iOS 뒤로 가기와 겹친다고 빼 두었던 것이라 겹치는 곳은 넘기지 않는다.
// 아래 탭 막대가 보일 때(폰·태블릿) 탭의 첫 화면을 손가락으로 옆으로 밀면 옆 탭으로: 왼쪽으로 밀면 막대의 오른쪽 탭, 오른쪽으로 밀면 왼쪽 탭(양 끝에서는 그대로).
// 화면은 손가락을 따라오지 않고, 다 밀면 탭을 누른 것처럼 바로 바뀐다(transition). 가로로 56px(폭의 18%가 더 크면 그만큼) 넘게, 세로보다 두 배 가까이 길게 밀어야 한다.
// 넘기지 않는 것: 화면 양 가장자리 24px 에서 시작한 몸짓(기기의 뒤로 가기), 지도, 옆으로 스크롤되는 것, 입력칸·선택칸, 시트·팝업이 열렸을 때, 처음 화면, 하위 화면,
// 세로 스크롤로 시작했거나 그새 화면이 스크롤된 몸짓, 손가락 둘, 글자를 고르는 중. 탭 단추로도 다 된다(밀기로만 되는 것은 없다)
const SWIPE_EDGE = 24;
let tabSwipe = null;
/** 지금 탭을 밀어 넘길 수 있다: 탭의 첫 화면이고 탭 막대가 보이며 시트·팝업이 없다 */
function swipeOk() {
  if (!tabList().includes(tab) || screen !== ROOT[tab] || firstScreen(screen) || document.querySelector("dialog[open]")) return false;
  return getComputedStyle($("tabbar")).display !== "none" && !document.body.classList.contains("tabbar-off") && !document.body.classList.contains("is-typing");
}
/** 그 자리에서 시작한 몸짓을 탭 넘기기로 본다: 입력칸·지도·옆으로 스크롤되는 것이 아니다 */
function swipeFrom(t) {
  if (!swipeOk()) return false;
  if (!(t instanceof Element) || t.closest("input, textarea, select, [contenteditable], .leaflet-container, .map, [data-noswipe]")) return false;
  for (let el = t; el && el !== document.body; el = el.parentElement) { // 옆으로 스크롤되는 것 안이면 그것이 먼저
    if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return false;
  }
  return true;
}
document.addEventListener("touchstart", (e) => {
  tabSwipe = null;
  if (e.touches.length !== 1) return;
  const p = e.touches[0];
  if (p.clientX < SWIPE_EDGE || p.clientX > innerWidth - SWIPE_EDGE || !swipeFrom(e.target)) return;
  tabSwipe = { x: p.clientX, y: p.clientY, sy: window.scrollY, side: false };
}, { passive: true });
document.addEventListener("touchmove", (e) => {
  const s = tabSwipe;
  if (!s) return;
  if (e.touches.length !== 1) { tabSwipe = null; return; }
  const p = e.touches[0], dx = p.clientX - s.x, dy = p.clientY - s.y;
  if (!s.side) {
    if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { tabSwipe = null; return; } // 세로 스크롤
    if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) s.side = true;
  }
  s.dx = dx;
  s.dy = dy;
}, { passive: true });
document.addEventListener("touchend", () => {
  const s = tabSwipe;
  tabSwipe = null;
  if (!s || !s.side || Math.abs(window.scrollY - s.sy) > 4) return;
  const dx = s.dx || 0, dy = s.dy || 0;
  if (Math.abs(dx) < Math.max(56, innerWidth * 0.18) || Math.abs(dy) > Math.abs(dx) * 0.6) return;
  if (String(getSelection && getSelection()).length) return; // 글자를 고르던 몸짓
  if (!swipeOk()) return; // 그새 시트가 열렸거나 화면이 바뀌었다
  const keys = tabList(), next = keys[keys.indexOf(tab) + (dx < 0 ? 1 : -1)];
  if (!next) return;
  switchTab(next);
});
document.addEventListener("touchcancel", () => { tabSwipe = null; });
// 워드마크(탭 첫 화면의 상단 바, 컴퓨터의 사이드바)를 누르면 시간표 탭의 첫 화면으로(10/23 밤 사용자: "여기서 워드마크 누르면 메인화면(시간표 탭)으로 가도록 해줘").
// 시간표 탭을 다시 누를 때와 같다(이미 시간표 탭이면 그 첫 화면, 첫 화면이면 맨 위로). <a href="./"> 라 Ctrl·Cmd·가운데 누르기는 브라우저대로 새 탭에 연다.
// 키보드 차례에는 넣지 않는다(index.html tabindex=-1: 같은 일을 하는 시간표 탭 버튼이 있어 Tab 이 두 번 서지 않게)
for (const a of document.querySelectorAll("[data-home]")) {
  a.addEventListener("click", (e) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    switchTab("mine");
  });
}
// 탭이 셋이라 칸이 모자라면(폭 320, 글자를 키움) 이름이 여러 줄이 되고 막대가 그만큼 높아진다(디자인 75판 '탭'). 늘어난 만큼을 --tabbar-grow 로 알려
// 하단 주요 버튼·스낵바·본문 끝 여백(style.css 의 --tabbar-top·--tabbar-space)이 막대에 가리지 않게 한다. 막대가 숨으면(컴퓨터) 0
// 칸이 아이콘 옆에 가장 긴 낱말(시간표)도 못 담을 만큼 좁으면(탭 셋에 글자 200% 등) 이름이 글자마다 꺾이므로 아이콘을 이름 위에 둔다(style.css .is-tight).
// 지금 모양이 아니라 낱말 폭으로 정해서 모양을 바꿔도 판단이 오가지 않는다. 탭이 넷이면(졸업 요건, 디자인 124판) 폭 600px 아래의 폰은 늘 아이콘을 이름 위에 둔다
// (폭 412에서도 칸이 99px 라 '졸업 요건'·'동선 탐색'이 아이콘 옆에서 두 줄로 꺾인다)
let tabFit = () => {};
{
  const bar = $("tabbar"), ul = bar.querySelector("ul");
  const ruler = document.createElement("canvas").getContext("2d");
  // 칸의 좌우 여백은 아이콘 옆 배치의 값(style.css .tabbar .tab, space-1 둘)으로 잰다. 지금 모양의 여백(이름 위 배치는 2px 둘)으로 재면 경계 폭에서
  // 이름 위 → 칸이 4px 넓어 보여 아이콘 옆 → 다시 좁아 이름 위 … 로 끝없이 바뀌었다(11/16 사용자 태블릿 분할 화면 '탭에서 저게 계속 바뀜'). 이름 위에서 돌아갈 때는
  // 4px 더 넉넉해야 한다(모양이 바뀌며 막대 높이가 달라져 세로 스크롤 막대가 생기고 없어지면 칸 폭이 3px 남짓 달라진다)
  const TAB_PAD = 8;
  const fit = () => {
    const cell = ul.querySelector(".tab"), name = ul.querySelector(".tab-name");
    if (!cell || !name || !ruler) return;
    const cs = getComputedStyle(name);
    ruler.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const keys = tabList();
    const word = Math.max(...keys.flatMap((k) => TAB_NAME[k].split(" ")).map((w) => ruler.measureText(w).width));
    const room = cell.clientWidth - TAB_PAD, need = 12 + 20 + 6 + word + 16; // 알약 여백·아이콘·사이(style.css .tabbar .tab .ind)
    const slack = bar.classList.contains("is-tight") ? 4 : 0;
    bar.classList.toggle("is-tight", (keys.length > 3 && phoneWide.matches) || (room > 0 && room + 0.5 < need + slack));
  };
  // 모양을 정한 뒤 늘어난 높이를 잰다. 한 번에 한다: 모양이 바뀌었다 같은 프레임에 되돌아오면 크기 관찰은 알리지 않는다
  const update = () => {
    if (!ul.offsetHeight && document.body.classList.contains("is-typing")) return; // 화상 키보드가 뜬 동안만 숨는다. 0 으로 바꾸면 다시 나올 때 표를 그만큼 높게 맞춘다(친구 시간표는 그대로 남았다)
    fit();
    const cell = ul.querySelector(".tab");
    const grow = cell ? Math.max(0, ul.getBoundingClientRect().height - parseFloat(getComputedStyle(cell).minHeight)) : 0;
    const root = document.documentElement, was = root.style.getPropertyValue("--tabbar-grow"), px = `${Math.round(grow)}px`;
    root.style.setProperty("--tabbar-grow", px);
    if (was !== px && wkFill > 0) renderWeekNow(); // 막대 위 끝에 맞춘 격자(wkFillHour, wkPhoneHour)를 다시 맞춘다. 켤 때 내 시간표를 그린 뒤에 막대가 높아진다
  };
  new ResizeObserver(update).observe(ul);
  document.fonts?.ready.then(update); // 글꼴이 들어오면 낱말 폭이 달라진다
  phoneWide.addEventListener("change", update);
  tabFit = update;
}
// 안전 영역(상태 막대, 홈 표시줄 자리)이 바뀌어도 탭 막대와 버튼이 움직인다. 앱에서는 키보드를 내린 뒤 이 값이 창 크기보다 늦게 돌아올 때가 있어, 먼저 맞춘 표가 그만큼 높게 남았다
// (QA 12/24: 폰 24px, 태블릿 32px). 폭과 높이가 아래와 위 안전 영역인 안 보이는 칸을 지켜보다가, 바뀌면 창 크기가 바뀐 것처럼 다시 맞춘다. 브라우저가 스크롤에 따라 막대를 접을 때도
// 바뀔 수 있으니, 스크롤한 채로 맞추는 것은 키보드가 막 내려갔을 때만
{
  const safe = h("div", { "aria-hidden": "true", style: { position: "absolute", top: "0", left: "0", width: "var(--safe-bottom)", height: "var(--safe-top)", visibility: "hidden" } });
  document.body.append(safe);
  new ResizeObserver(() => { wkRefit(performance.now() - typingOff < 1500); frRefit(); placeSnackbar(); }).observe(safe);
}
// 탭마다 마지막에 초점이 있던 곳(그 탭으로 돌아오면 거기로. 화면 밖의 탭 막대·사이드바는 빼고)
document.addEventListener("focusin", (e) => {
  if (e.target.closest && e.target.closest(".view")) lastFocus[screenTab] = e.target;
});

function titleOf(name) {
  const t = name === "input" ? "" :[...$(h1Of(name)).childNodes].filter((n) => !(n.classList && n.classList.contains("tag"))).map((n) => n.textContent).join("").trim(); // 태그('미리 보기')는 창 제목에 넣지 않는다
  return t ? `${t} · TT Wizard` : "TT Wizard";
}
/** 그 화면을 보이는 요소와 제목. 과목 추가는 내 시간표 화면과 그 오른쪽 칸의 제목(h2), 폰 폭이면 그 위 시트의 제목이다 */
const viewOf = (name) => VIEW_EL[name];
const h1Of = (name) => (name === "add" && !splitAdd() ? "as-title" : H1[name]);
/** 창 전체를 덮는 화면(탭 막대와 사이드바도 덮인다): 전체 화면 지도, 로드맵 크게 보기 */
const coversAll = (name) => name === "map" || name === "rmap";
/** 화면 요소를 보이고 숨긴다(내 시간표 화면은 넓은 화면 과목 추가면 오른쪽 칸만 찾기로, 폰 폭의 과목 추가면 그 위에 시트) */
function layoutViews(name) {
  for (const id of VIEW_ELS) {
    const v = $(id), on = id === viewOf(name);
    v.hidden = !on;
    v.querySelector("main").hidden = !on;
  }
  const adding = name === "add" && splitAdd();
  $("view-mine").classList.toggle("is-adding", adding);
  $("mine-add").hidden = !adding;
  document.querySelector(".mine-right").hidden = adding;
  placeAdd();
  // 넓은 화면에서 연 과목 추가 칸(그 기록)을 폰 폭에서 보인다: 내 시간표 위 시트로(검색어 그대로. 닫으면 그 기록을 거둔다). 다시 넓어지면 시트를 거둔다
  if (name === "add" && !splitAdd() && !addSheet.open) openAddSheet(null, { keep: true });
  else if (name === "add" && splitAdd() && addSheet.open) { addConverting = true; addSheet.close(); }
}

/** 홈 화면 위젯에서 그 요일 지도로 가는 동안(routeDay) 거치는 화면(내 시간표 → 입력 → 결과)을 가린다: 바탕만 보이다가 지도가 뜬다(백엔드 update72 가 남긴 다듬기:
 *  "가는 동안 잠깐 보이는 내 시간표·입력 화면"). 찾기가 늦으면 0.6초 뒤 걷어 입력 화면의 찾는 중을 보인다. 지도가 뜨거나 지도까지 못 가면 바로 걷는다 */
let jumpTimer = 0;
function jumpVeil(on) {
  clearTimeout(jumpTimer);
  if (on) { document.documentElement.dataset.jump = ""; jumpTimer = setTimeout(() => jumpVeil(false), 600); }
  else delete document.documentElement.dataset.jump;
}
/** View Transitions 가 되면 탭의 하위 화면(결과, 지도, 로드맵 크게 보기, 폰의 친구 시간표 같은 것)이 24px 옆에서 밀려 들어오고(300ms), 뒤로 갈 때는 반대로(200ms). 안 되면 바로 바뀐다.
 *  탭을 바꾸면(누르기와 밀어 넘기기, 정보 묶음 안, 넓은 화면의 내 시간표 ↔ 과목 추가) 움직이지 않고 바로 바꾼다. 12/16 까지의 교차 페이드와 밀려 들어오기는 온 화면 그림을
 *  두 장 겹치느라 폰의 그림 자리가 모자라면 한두 장면이 빈 채로 나왔다(사용자 12/16 '탭이 깜빡이는데 … 고질적으로 문제가 있음'. QA 12/17: 바쁜 폰에서 탭 25번에 12번, 고친 뒤 56번에 1번.
 *  겹치지 않고 내용만 미끄러뜨려도 끝날 때 빈다) */
let snapUntil = 0; // 이때(ms)까지 화면 바꾸기를 움직이지 않는다: 홈 화면 위젯에서 그 요일 지도로 가는 동안(routeDay. 내 시간표 → 탐색 → 결과 → 지도)
let viewDone = Promise.resolve(); // 마지막 화면 전환의 화면 바꾸기(apply)가 끝나면 풀린다. routeDay 가 기다린다(늦게 도는 apply 가 바로 바꾼 화면을 덮지 않게). switchTab 의 after 도
// 사파리 엔진(아이폰의 모든 브라우저, 맥의 Safari)에서는 움직이지 않고 바로 바꾼다: 화면이 바뀌는 동안 내용이 들어와 길이가 달라지면 페이지가 죽는다
// (QA 12/15, 윈도우용 WebKit 27.2. 졸업 요건 탭은 누를 때마다, 시간표 탭은 돌아올 때 42번에 18번. 움직임을 끄면 죽지 않는다)
const WEBKIT = /AppleWebKit\//.test(navigator.userAgent) && !/Chrom(?:e|ium)\//.test(navigator.userAgent);
let navNow = null; // 도는 중인 화면 전환 { t, wait: 화면 바꾸기(apply)가 아직 안 돌았나 }. 없으면 null
function transition(apply, dir, name = "") {
  if (dir === "init" || dir === "tab" || WEBKIT || Date.now() < snapUntil || !document.startViewTransition || reduceMotion.matches || document.visibilityState !== "visible") {
    if (navNow) navNow.t.skipTransition(); // 앞 화면이 들어오는 중이면 그만 움직인다
    if (navNow && navNow.wait) viewDone = viewDone.then(apply); else apply(); // 그 apply 가 아직이면 그 뒤에(먼저 바꾸면 늦게 도는 그것이 이 화면을 덮는다)
    return;
  }
  const root = document.documentElement;
  root.dataset.nav = dir;
  root.toggleAttribute("data-nav-full", coversAll(name) || coversAll(screen)); // 사이드바까지 덮는 화면으로 가거나 거기서 온다(style.css)
  const t = document.startViewTransition(apply), me = navNow = { t, wait: true };
  viewDone = t.updateCallbackDone.catch(() => null).then(() => { me.wait = false; });
  t.ready.catch(() => null); // 바로 다음 전환이 이 전환을 건너뛰면 ready 가 거부된다('Transition was skipped'). 화면은 같고 콘솔만 조용히(백엔드 update134 참고)
  const done = () => { if (navNow === me) { navNow = null; delete root.dataset.nav; delete root.dataset.navFull; } }; // 그새 다음 전환이 시작했으면 그 표시를 두어야 한다
  t.finished.then(done, done);
}

/** 화면을 보인다. dir: forward(새 화면) · back(기록을 되돌아옴) · tab(탭을 바꿈) · init(켤 때) */
function showView(name, dir, extra = {}) {
  if (!VIEW_EL[name]) name = ROOT[tab]; // 없어진 화면의 기록(10/22 밤까지 있던 라이선스 전문 화면 'text')
  // 가입 단계를 띄운 화면을 떠났다(뒤로 가기, 다른 탭): 취소와 같다(175판, 법무 12/1). 이용약관 보기나 앱을 잠깐 뒤로 보낸 것은 화면이 그대로라 떠난 것이 아니다
  if (acctJoin && acctJoin.screen && acctJoin.screen === screen && name !== screen) acctJoinCancel();
  if ((name === "result" || name === "map") && !state.result) name = ROOT[tab]; // 결과가 지워졌다(학기를 바꿨다)
  if (name === "rmap" && !rmapCan()) name = ROOT[tab]; // 남은 기록으로 왔는데 창이 좁거나 판이 없다
  if ((name === "friend" || name === "frpv") && acctUser === null) name = ROOT[tab]; // 남은 기록으로 왔는데 그사이 로그아웃했다: 친구 탭의 첫 화면(로그인 카드)
  if ((name === "friend" || name === "frpv") && twoPane.matches) { // 폰 폭에서 연 기록을 넓은 화면에서 보인다: 하위 화면 대신 그것을 고른 두 칸(199판)
    frPick = name === "friend" ? extra.uid || frView.uid : "preview";
    frAuto = false;
    name = ROOT[tab];
  }
  if (name !== "input" || screen === "result") cancelCompute(); // 결과 화면을 떠나면 이어 찾던 것도 멈춘다
  const from = screen;
  // 넓은 화면에서 내 시간표 ↔ 과목 추가: 같은 화면의 오른쪽 칸만 바뀐다. 탭을 바꿀 때처럼 움직이지 않고 바로, 스크롤 자리도 그대로
  const swap = dir !== "tab" && dir !== "init" && splitAdd() && screenTab === tab && ((from === "mine" && name === "add") || (from === "add" && name === "mine"));
  scrollOf[`${screenTab}:${from}`] = window.scrollY;
  if (from === "input") store.set("scroll", window.scrollY);
  if (name === "page") pageName = extra.page || pageName;
  if (name === "add" && dir === "forward" && !keepAddQ) addQ.value = ""; // 검색어는 탐색과 따로 두고 화면에 새로 들어올 때 비운다(폰의 시트에서 옮겨 오면 그대로)
  keepAddQ = false;
  const apply = () => {
    screen = name;
    screenTab = tab;
    layoutViews(name);
    document.body.classList.toggle("tabbar-off", coversAll(name)); // 전체 화면 지도는 탭 막대를 덮는다
    $("sidebar").inert = coversAll(name); // 컴퓨터에서는 사이드바까지 덮으니 Tab 도 그리로 가지 않게(QA 12/15)
    document.body.classList.toggle("no-cta", name !== "input" && name !== "mine" && name !== "dept" && name !== "setup"); // 스낵바는 주요 버튼이 없는 화면에서 탭 막대 바로 위
    document.documentElement.classList.toggle("setup-on", firstScreen(name)); // 처음 화면(처음 안내, 로그인, 학과와 학번): 탭 막대·사이드바 없이 한 칸
    renderTabs();
    if (name === "result") { // 미리 보는 학기면 제목 뒤 중립 태그 '미리 보기'(152판: 졸업 요건에서 바로 오면 학기 줄을 안 거친다)
      $("result-title").replaceChildren("추천 시간표", ...(previewBase(state.semester) ? [h("span", { class: "tag" }, "미리 보기")] : []));
      renderResult();
    }
    if (name === "add") renderAdd();
    if (mineShown()) renderMine();
    if (name === "info") { renderInfo(); loadTesters(); rsCheck(); } // 이용 제한을 미리 물어 둔다: 계정 화면을 열면 알림 카드가 처음부터 있다(210판)
    if (name === "map") renderFullMap();
    if (name === "page") renderPage();
    if ((from === "grad" || from === "rmap") && name !== "grad" && name !== "rmap" && rmm) { rmDrop(false); rmPick(null); } // 들고 있던 과목은 내려놓는다. 로드맵의 아래 판은 모달이 아니라 열린 채 떠날 수 있다: 남으면 다른 화면의 밀어 넘기기와 뒤로 가기, 켤 때 알림이 막힌다
    if (from === "rmap" && name !== "rmap") rmapOff();
    if (from === "feedback" && name !== "feedback" && fbSent) clearFeedback(); // 'GitHub에 올리기'를 누른 뒤 떠나면 비운다(누르기 전이면 남긴다)
    if (name === "feedback") renderFeedback();
    if (name === "theme") renderThemes();
    if (name === "grad" && from !== "rmap") renderGrad(); // 크게 보기에서 돌아오면 판만 제자리로: 보는 동안 바뀐 것은 이미 그려 두었다
    if (name === "rmap") { renderRmFull(); if (from !== "grad") renderGrad(); }
    if (name === "notify") renderNotify();
    if (name === "account") { renderAccount(); rsCheck(); }
    if (name === "friends") renderFriends();
    if (name === "friend" || name === "frpv") frPut(""); // 넓은 화면의 오른쪽 칸에 가 있던 격자와 선택칸을 제 화면으로(다른 탭에 있는 동안 창이 좁아졌다)
    if (name === "friend") renderFriendTt(extra);
    if (name === "frpv") renderFrPreview();
    if (name === "dept" || name === "setup") renderDept(name);
    if (name === "login") renderLogin();
    if (name === "tour") renderTour();
    document.title = titleOf(name);
    const news = snackNews && dir === "tab" && name === ROOT[tab]; // 새 수강편람 스낵바는 다른 탭의 첫 화면에도 남는다(259판): 켜자마자 다른 탭으로 가는 사람도 본다
    if (from !== name && !news) hideSnackbar();
    if (name === "result" && afterResult) { const f = afterResult; afterResult = null; f(); }
    if (!swap) window.scrollTo(0, dir === "back" || dir === "tab" ? scrollOf[`${tab}:${name}`] || 0 : 0);
    if (news) placeSnackbar(); // 그 화면의 주요 버튼 위로
    focusAfter(name, dir, from);
    if (name === "input") showUpdateIfReady();
    sleighSoon(); // 폰 내 시간표 상단 바의 썰매(돌아온 스크롤 자리)
    if (devTry && from === devTry.view && name !== from) { // 개발자 메뉴의 시험을 떠났다
      const { done } = devTry;
      devTry = null;
      if (done) viewDone.then(() => done());
    } else if ((firstScreen(from) && !firstScreen(name)) || (launchBegun && rsDue())) setTimeout(launchNotices, 400); // 처음 화면들이 끝났다: 켤 때 알림 차례(177판). 이용 제한 카드가 그려지기 전에 친구 화면을 떠났다
  };
  // 정보 묶음 안(정보 ↔ 자료 출처·의견 보내기·개발자 정보·오픈소스 라이선스)도 옆으로 밀지 않고 바로 바꾼다(10/23 저녁 사용자: "정보탭 누를 때 화면 살짝 옆으로 흔들리는 것도
  // 빼줘". 정보는 탭과 같은 층이라 탭을 바꿀 때와 같다). 결과 화면에서 연 자료 출처(탐색 탭)는 그대로 민다
  const inInfo = tab === "info" && screenTab === "info" && (dir === "forward" || dir === "back");
  transition(apply, swap || inInfo ? "tab" : dir, name);
}

/** 초점: 새 화면은 그 h1, 되돌아오면 그 화면을 연 요소, 탭을 바꾸면 그 탭에서 마지막에 있던 자리(없으면 h1. 터치 기기에서 그 자리가 글 칸이면 h1: 탭만 바꿨는데 화상 키보드가
 *  올라오지 않게). 스크린리더가 화면이 바뀐 것을 읽는다. 넓은 화면의 과목 추가를 열면 마우스가 있는 기기는 바로 검색창(누른 까닭이 찾기라), 터치 기기는 칸의 제목(화상 키보드를 띄우지 않는다) */
function focusAfter(name, dir, from) {
  if (dir === "init" || Date.now() < snapUntil) return; // 켤 때와 홈 화면 위젯에서 지도로 가는 동안(routeDay)은 옮기지 않는다(누른 적 없는 화면의 제목에 초점 테두리가 뜬다)
  if (name === "add") { // 폰의 시트에서 넓은 화면의 칸으로 옮겨 왔으면 초점도 옮겨 온다. 폰 폭이면 시트가 초점을 가졌다(제목, 마우스 기기는 검색창)
    const el = addRefocus;
    addRefocus = null;
    if (el && el.isConnected && !el.closest("[hidden]") && (splitAdd() ? $("mine-add") : addSheet).contains(el)) { el.focus({ preventScroll: true }); return; }
    if (!splitAdd()) return;
  }
  const ok = (el) => !!el && el.isConnected && el.getClientRects().length > 0 && $(viewOf(name)).contains(el); // 안 보이는 것은 뺀다(창을 좁혀 사라진 '크게 보기'도)
  const h1 = () => focusTo($(h1Of(name)));
  const opener = relive(openers[`${tab}:${from}`], name), last = relive(lastFocus[tab], name);
  if (dir === "forward" && name === "add" && splitAdd() && finePointer.matches && !addQ.disabled) addQ.focus({ preventScroll: true });
  else if (dir === "forward" && name === "rmap") focusTo($("view-rmap").querySelector(".back"));
  else if (dir === "forward") h1();
  else if (dir === "tab") { if (ok(last) && !(coarsePointer.matches && typingField(last))) focusTo(last); else h1(); }
  else if (ok(opener)) focusTo(opener);
  else if (name === "input") focusTo($("run"));
  else h1();
}
/** 그 요소가 있던 목록을 다시 그렸으면(내 시간표의 항목 목록은 돌아올 때마다 새로 만든다) 같은 일을 하는 새 요소: id, 없으면 첫 data-* 값이 같은 것 */
function relive(el, name) {
  if (!el || el.isConnected) return el;
  const [k, v] = Object.entries(el.dataset || {})[0] || [];
  const sel = el.id ? `#${CSS.escape(el.id)}` : k ? `[data-${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}="${CSS.escape(v)}"]` : "";
  return (sel && $(viewOf(name)).querySelector(sel)) || null;
}

window.addEventListener("popstate", (e) => {
  if (rebuild) { const f = rebuild; rebuild = null; f(); return; } // 탭을 바꾸며 되감은 것
  // 화면이 바뀌면 열린 시트도 함께 닫는다. 주소 칸에 시간표 링크나 초대 링크를 붙였을 때(아래 hashchange)는 켤 때 알림을 닫지 않는다: 읽지 않은 알림이 본 것이 된다.
  // 그 시트와 초대를 묻는 팝업은 알림을 닫은 뒤에 뜬다(openShared, inviteAsk)
  const link = location.hash !== hostLink && !!(linkCodeOf(location.hash) || friendOf(location.hash));
  for (const d of document.querySelectorAll("dialog[open]")) if (!link || !d.matches(LAUNCH_ASKS)) d.close();
  let st = e.state && e.state.view ? e.state : null;
  // 모르는 기록은 켤 때 연 탭의 첫 화면(새로 연 뒤 남은 정보의 기록도: 정보를 연 적이 없어 깊이를 모른다)
  if (!st || !ROOT[st.tab] || baseDepth(st.tab) === null || (st.depth || 0) < baseDepth(st.tab)) st = { tab: launchTab, view: ROOT[launchTab], depth: 0 };
  const d = st.depth || 0, i = d - baseDepth(st.tab), stack = stacks[st.tab];
  const dir = d < depth ? "back" : "forward";
  if (i === 0) stack.length = 1;
  else { stack.length = Math.min(stack.length, i); stack.push({ view: st.view, extra: st }); }
  depth = d;
  const crossed = st.tab !== tab; // 다른 탭의 첫 화면에서 뒤로 가 켤 때 연 탭으로 왔다(앞으로 가기면 그 반대), 정보의 첫 화면에서 뒤로 가 연 탭으로 왔다
  if (crossed) enterTab(st.tab);
  showView(st.view, crossed ? "tab" : dir, st);
  if (afterPop) { const f = afterPop; afterPop = null; if (tab === "mine") viewDone.then(f); } // 받은 시간표를 넣고 정보에서 내 시간표 탭으로 돌아왔다(goMine. switchTab 처럼 화면이 다 바뀐 뒤에)
});

// ---------------------------------------------------------------- 스낵바 (되돌리기, 새 버전, 새 수강편람)
// 한 번에 하나, 5초. 초점이 들어가 있거나 누르고 있는 동안에는 사라지지 않는다. 새 수강편람만은(tellBook) 뜬 뒤 사람이 화면을 처음 누르거나 밀 때부터 5초를 센다(디자인 259판): 그 학기에 한 번뿐인데
// 톡백은 앱 이름과 화면 제목부터 읽어서, 5초로는 글을 다 듣기 전에 버튼이 사라졌다(QA 12/26). 글쇠로 초점을 옮기는 것은 누른 것으로 치지 않는다

let snackTimer = null, snackFn = null, snackEnd = null;
let snackNews = false, snackWaits = false; // 새 수강편람 스낵바인가, 그것을 띄운 뒤 아직 화면을 누르지 않았나
// 폰의 과목 추가 시트·시간표 목록 시트가 열려 있는 동안 스낵바는 그 시트 안에 둔다(모달 밖은 inert 라 되돌리기를 누를 수 없고, 시트가 위에 덮인다). 닫히면 제자리(뷰들 뒤)로.
// 위에 뜬 팝업이 닫히면서 뜨는 것(목록에서 지우기, 출처 보내기)은 시트의 맨 앞에 넣는다: 톡백은 팝업이 닫히면 시트를 처음부터 다시 읽어서, 맨 뒤에 두면 26초 뒤에야 읽었다(QA 12/24). 보이는 자리는 같다
const snackSpot = [$("snackbar").parentNode, $("snackbar").nextSibling];
function snackHome() {
  const bar = $("snackbar"), list = $("tt-list-sheet");
  if (addSheet.open) { if (bar.parentNode !== addSheet) addSheet.append(bar); }
  else if (list.open) { if (bar.parentNode !== list) list.prepend(bar); } // 시간표 목록에서 지웠다(11/16): 목록에 남아 되돌리기를 누른다
  else if ($("fr-menu").open) { if (bar.parentNode !== $("fr-menu")) $("fr-menu").append(bar); } // 친구 이름을 바꾸지 못했다(177판 친구 메뉴 위)
  else if ($("rq-sheet").open) { if (bar.parentNode !== $("rq-sheet")) $("rq-sheet").prepend(bar); } // 출처를 보냈다(192판 보던 요건 시트 위)
  else if ($("out-ask").open) { if (bar.parentNode !== $("out-ask")) $("out-ask").append(bar); } // 앱 안 브라우저의 안내 카드에서 링크를 복사했다(271판)
  else if (bar.parentNode !== snackSpot[0]) snackSpot[0].insertBefore(bar, snackSpot[1]);
}
for (const id of ["tt-list-sheet", "rq-sheet", "out-ask"]) $(id).addEventListener("close", () => snackHome()); // 시트 안에 옮겨 둔 스낵바를 제자리로(보이던 것은 그대로 보인다)
/** fn: 버튼(action)을 눌렀을 때. end: 사라졌거나 다른 스낵바로 바뀌었을 때 한 번(개발자 메뉴의 시험). news: 새 수강편람(화면을 처음 누를 때까지 두고, 탭을 옮겨도 남긴다) */
function showSnackbar(text, action = "", fn = null, end = null, news = false) {
  const bar = $("snackbar"), was = snackEnd;
  snackNews = snackWaits = news;
  snackHome();
  $("snackbar-text").textContent = text;
  $("snackbar-action").textContent = action;
  $("snackbar-action").hidden = !action; // 동작 없는 알림(사진에 저장했어요, 시간표를 불러왔어요)
  snackFn = fn;
  snackEnd = end;
  bar.hidden = true;
  void bar.offsetWidth; // 다시 올라오게
  bar.hidden = false;
  placeSnackbar();
  armSnackbar();
  if (was) was();
}
/** 넓은 화면 입력 화면·내 시간표: 주요 버튼(시간표 만들기, 동선 확인하기)이 오른쪽 칸 안(sticky)이라 자리가 그때그때 달라서, 스낵바를 그 버튼 바로 위에 같은 폭으로 띄운다.
 *  의견 보내기: '보내기'가 글과 함께 흐른다. 스낵바의 제자리와 겹칠 때만 그 버튼 위에 띄운다(디자인 262판: 보내지 못했다는 스낵바가 다시 누를 버튼을 5초 동안 덮었다) */
function placeSnackbar() {
  const bar = $("snackbar"), flow = screen === "feedback";
  bar.style.bottom = bar.style.left = bar.style.right = bar.style.maxWidth = "";
  const cta = flow ? fbSend : screen === "input" ? $("run") : screen === "mine" ? $("route-run") : null;
  if (bar.hidden || !cta || !(flow || twoPane.matches)) return;
  const r = cta.getBoundingClientRect();
  if (!r.width || r.bottom <= 0 || r.top >= innerHeight) return;
  if (flow) {
    const end = innerHeight - parseFloat(getComputedStyle(bar).bottom); // 제자리의 아래 끝(올라오는 움직임은 빼고)
    if (r.top >= end || r.bottom <= end - bar.offsetHeight) return;
  }
  bar.style.bottom = `${Math.round(innerHeight - r.top + (flow ? 12 : 8))}px`;
  bar.style.left = `${Math.round(r.left)}px`;
  bar.style.right = `${Math.round(document.documentElement.clientWidth - r.right)}px`;
  bar.style.maxWidth = "none";
}
window.addEventListener("scroll", placeSnackbar, { passive: true });
window.addEventListener("resize", placeSnackbar);
new ResizeObserver(placeSnackbar).observe(fbSend.parentNode); // 의견 보내기에서 글이 늘거나 이미지를 빼서 버튼이 옮겨 가면 따라간다
function armSnackbar() {
  clearTimeout(snackTimer);
  if (!snackWaits) snackTimer = setTimeout(hideSnackbar, 5000);
}
for (const type of ["pointerdown", "click", "wheel"]) {
  document.addEventListener(type, () => {
    if (!snackWaits) return;
    snackWaits = false;
    if (!$("snackbar").contains(document.activeElement)) armSnackbar(); // 스낵바를 누르고 있으면 아래 pointerdown 이 다시 멈춘다
  }, { capture: true, passive: true });
}
function hideSnackbar() {
  const end = snackEnd;
  clearTimeout(snackTimer);
  $("snackbar").hidden = true;
  snackFn = snackEnd = null;
  snackNews = snackWaits = false;
  if (end) end();
}
{
  const bar = $("snackbar");
  bar.addEventListener("focusin", () => clearTimeout(snackTimer));
  bar.addEventListener("focusout", () => { if (!bar.hidden) armSnackbar(); });
  bar.addEventListener("pointerdown", () => clearTimeout(snackTimer));
  for (const t of ["pointerup", "pointercancel"]) bar.addEventListener(t, () => { if (!bar.hidden && !bar.contains(document.activeElement)) armSnackbar(); });
  $("snackbar-action").addEventListener("click", () => { const f = snackFn; hideSnackbar(); if (f) f(); });
}

// ---------------------------------------------------------------- 설치(웹), 새 버전, 연결 상태

// 서비스 워커: 설치한 앱이 네트워크 없이도 열리게(web/sw.js). https 나 localhost 에서만 된다. 스토어 앱(안드로이드·iOS)은 화면 파일이
// 앱에 들어 있어 쓰지 않는다(새 버전도 스토어 업데이트라 스낵바가 없다)
let updateReady = false, updateShown = false;
if (!IN_APP && "serviceWorker" in navigator && (location.protocol === "https:" || ["localhost", "127.0.0.1"].includes(location.hostname))) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.register("sw.js").catch(() => null);
  // 새 워커가 이 화면을 맡으면 새 버전이 올라온 것(처음 설치될 때는 빼고)
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) return;
    updateReady = true;
    showUpdateIfReady();
  });
}
/** 새 버전 스낵바는 입력 화면에서만. 결과를 보는 중이면 돌아올 때까지 미룬다. */
function showUpdateIfReady() {
  if (!updateReady || updateShown || screen !== "input") return;
  updateShown = true;
  showSnackbar("새 버전이 있어요", "새로고침", () => location.reload());
  announce("새 버전이 있어요");
}
// 앱 안 업데이트(안드로이드, 백엔드 update118 native.js TTW_APP.appUpdate·'ttw:app-update'. 사용자 11/15 16:36 '업데이트가 있다고 알려 주는 팝업'):
// 묻는 것은 11/26 부터 우리 묻는 팝업이다(켤 때 알림 ③ showAppUpdateAsk, [업데이트]는 Play 스토어 페이지). openStore 가 없는 옛 네이티브는 Play 가 스스로 묻는다.
// 앱 안에서 다 받은 판이 있으면(옛 네이티브의 Play 창으로 받은 것) 웹의 새 버전 스낵바 모양으로 '업데이트를 받았어요' [다시 시작](complete(): Play 가 화면을 덮고 깐 뒤
// 앱을 다시 연다). 안 누르면 앱을 내릴 때 깔린다. 켤 때 한 번 묻고(이미 받아 둔 판) 바뀔 때마다 받는다. 한 번만 띄운다. 웹·iOS·옛 앱에는 appUpdate 가 없다.
// 시트·팝업이 열려 있거나 다른 스낵바가 떠 있으면 닫힌 뒤에 띄운다(디자인 140판: 바로 띄우면 열린 시트 뒤에 가려진다)
let appUpdateShown = false, appUpdateWaiting = false;
function appUpdateShow() {
  if (!appUpdateWaiting || appUpdateShown || document.querySelector("dialog[open]") || !$("snackbar").hidden) return;
  appUpdateWaiting = false;
  appUpdateShown = true;
  showSnackbar("업데이트를 받았어요", "다시 시작", () => { const u = window.TTW_APP && window.TTW_APP.appUpdate; if (u) u.complete(); });
  announce("업데이트를 받았어요");
}
function appUpdateSeen(s) {
  if (!s) return;
  if (appAskApi()) { // ③ 새 판이 있고 네이티브가 물어도 된다고 할 때. 켤 때 알림이 시작된 뒤에 띄운다(테마 묻는 팝업보다 앞서지 않게. 그 전이면 900ms 의 첫 차례가 본다)
    appAskWaiting = s.ask === true && s.status === "available" && !$("update-ask").open;
    if (appAskWaiting && launchBegun) launchNotices();
  }
  if (s.status !== "downloaded" || appUpdateShown) return;
  appUpdateWaiting = true;
  appUpdateShow();
}
if (IN_APP && window.TTW_APP && window.TTW_APP.appUpdate) {
  window.addEventListener("ttw:app-update", (e) => appUpdateSeen(e.detail));
  document.addEventListener("close", () => setTimeout(appUpdateShow, 0), true); // 시트·팝업(dialog)이 닫히면(다른 것이 이어 열리면 또 기다린다)
  new MutationObserver(() => { if ($("snackbar").hidden) setTimeout(appUpdateShow, 0); }).observe($("snackbar"), { attributes: true, attributeFilter: ["hidden"] });
  Promise.resolve(window.TTW_APP.appUpdate.state()).then(appUpdateSeen, () => null);
}

// 설치 권유(웹 브라우저만): 첫 시간표를 만든 뒤 탭 첫 화면 다섯(시간표, 동선 탐색, 졸업 요건, 친구, 테마)의 상단 바 ⓘ 왼쪽에 작은 '설치'(컴퓨터는 사이드바 맨 아래의 '설치').
// 디자인 178판(12/2 사용자 '웹으로 열었을 때 설치 버튼은 탭마다 전체에 다 해주고, 누르면 바로 설치가 아니라 플레이스토어나 앱스토어로 연결되도록 해야할 듯?'. 177판까지는 입력 화면만):
// 누르면 브라우저의 설치 창(beforeinstallprompt, 크롬과 엣지)이고 창을 닫으면 버튼을 없애고 다시 두지 않는다. 아이패드 웹 Safari 는 설치 창이 없어
// 누르면 정보의 '홈 화면에 추가' 시트(닫으면 초점은 버튼). 앱이 아이폰 전용이라 아이패드는 App Store 로 보내지 않는다: 깔면 폰 크기로 뜨고, 웹은 넓은 화면을 다 쓴다(263판).
// 정식 출시 뒤 안드로이드 폰과 태블릿은 Google Play, 아이폰은 App Store 의 앱 페이지로 가는 바깥 링크다(installStore). 브라우저와 상관없이 보이고 눌러도 남는다.
// 안드로이드는 깐 앱이 있다고 크롬이 알려 주면(getInstalledRelatedApps. 매니페스트의 related_applications 와 앱이 서로 적어 두어야 안다) 숨긴다. 물어본 답이 오기 전에는 두지 않는다
// (보였다 사라지지 않게). 아이폰에는 물어볼 길이 없다. 컴퓨터는 그대로 설치 창.
// tab: 새 탭으로 연다. 아이폰은 같은 탭에서 연다: App Store 앱이 뜨고 보던 화면은 그대로 남는데, 새 탭이면 Safari 가 아닌 브라우저에 빈 탭이 남는다(WebKit 버그 236253)
const installStore = SHELL !== "web" ? null
  : PLAY_OPEN && /Android/.test(navigator.userAgent) ? { name: "Google Play", url: PLAY_URL, tab: true }
  : APPSTORE_OPEN && /iPhone|iPod/.test(navigator.userAgent) ? { name: "App Store", url: APPSTORE_URL, tab: false } : null;
let installPrompt = null, playHere = installStore && navigator.getInstalledRelatedApps ? null : false; // playHere: 깐 안드로이드 앱이 있다(null 은 아직 모름)
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt = e;
  updateInstall();
});
function updateInstall() {
  const a2hs = !installStore && !installPrompt && isSafariTab();
  const show = SHELL === "web" && store.get("made", false) && (installStore ? playHere === false : (!!installPrompt || a2hs) && !store.get("installDismissed", false));
  const had = !show && document.activeElement?.closest("[data-install]");
  for (const b of document.querySelectorAll("[data-install]")) {
    b.hidden = !show;
    if (a2hs) b.setAttribute("aria-haspopup", "dialog"); else b.removeAttribute("aria-haspopup");
  }
  // 버튼이 없어졌으니 초점은 바로 옆의 정보로(지금 보이는 것: 탭 첫 화면 상단 바의 ⓘ, 컴퓨터는 사이드바의 정보)
  if (had) [...document.querySelectorAll("[data-open-info]")].find((el) => el.getClientRects().length)?.focus({ preventScroll: true });
  sleighSoon(); // 폰 내 시간표 상단 바의 썰매는 '설치'와 가까우면 빠진다(178판)
}
if (installStore) {
  const { name, url, tab } = installStore;
  for (const b of document.querySelectorAll("[data-install]")) {
    b.replaceWith(h("a", { class: b.className, href: url, target: tab ? "_blank" : null, rel: tab ? "noopener" : null, "data-install": "", "aria-label": `${name}에서 설치`, hidden: true }, ...b.childNodes, icon(I.out, 16)));
  }
  const ask = () => navigator.getInstalledRelatedApps?.().then((l) => l.some((a) => a.platform === "play"), () => false).then((on) => { playHere = on; updateInstall(); });
  ask();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) ask(); }); // Play 에서 깔고 돌아왔을 때
}
else for (const b of document.querySelectorAll("[data-install]")) {
  b.addEventListener("click", async () => {
    if (!installPrompt && isSafariTab()) { openA2hs(b); return; } // 아이폰과 아이패드의 웹: 홈 화면에 추가 시트
    if (!installPrompt) return;
    const p = installPrompt;
    installPrompt = null;
    p.prompt();
    const choice = await p.userChoice.catch(() => null);
    if (!choice || choice.outcome !== "accepted") store.set("installDismissed", true);
    updateInstall();
  });
}
window.addEventListener("appinstalled", () => { installPrompt = null; updateInstall(); });
updateInstall(); // 웹 Safari 는 설치 창 이벤트가 없어 켤 때 본다(첫 시간표를 만든 기기면 '설치')

function renderOnline() {
  for (const el of document.querySelectorAll(".offline-tag")) el.hidden = navigator.onLine !== false;
  sleighSoon(); // 오프라인 태그가 생기면 폰 상단 바의 썰매가 빠진다
}
window.addEventListener("offline", renderOnline);
window.addEventListener("online", () => {
  renderOnline();
  if (!basemap && (maps.small || maps.full)) loadBasemap(); // 처음 받다 끊겼으면 다시
  if (screen === "grad" && $("grad-body").querySelector(".gr-off")) renderGrad(); // 졸업 요건 '연결되면 불러와요'(151판)
});

// 외부 링크(처리방침·문의·출처)는 앱 밖으로. 스토어 앱은 Capacitor Browser(iOS 인앱 Safari, 안드로이드 Custom Tab), 웹은 새 탭.
// 시트의 강의평·수강편람(data-browser="system")만 스토어 앱에서도 기기의 기본 브라우저로 연다(수강편람은 법무 10/22): 에브리타임은 로그인해야 보이는데 인앱 브라우저는
// 기기 브라우저의 로그인을 이어받지 않는다. 앱에서는 앱 연결 native.js(백엔드 update51)가 이 표시가 붙었거나 everytime.kr 로 가는 링크의 click 을
// 먼저(capture) 받아 전파를 끊고, 남은 기본 이동을 Capacitor 가 기기에 넘긴다. 그래서 그 링크는 꼭 <a href> 로 두고 click 에 일을 걸지 않는다.
// 여기서도 그 표시가 붙은 링크는 건드리지 않는다(native.js 가 그 처리를 하기 전의 앱 빌드에서도 인앱 브라우저로 열지 않게)
document.addEventListener("click", (e) => {
  const a = e.target.closest('a[target="_blank"]');
  const browser = IN_APP && capacitor?.Plugins?.Browser;
  if (!a || !browser || a.dataset.browser === "system") return;
  e.preventDefault();
  browser.open({ url: a.href });
});
/** 링크가 아닌 버튼으로 바깥 주소를 연다(의견 보내기의 'GitHub에 올리기'): 위 a[target=_blank] 와 같은 길. 스토어 앱은 Capacitor Browser, 웹은 새 탭(opener 없이) */
function openOut(url) {
  const browser = IN_APP && capacitor?.Plugins?.Browser;
  if (browser) browser.open({ url });
  else window.open(url, "_blank", "noopener");
}

// ---------------------------------------------------------------- 시작

$("year").addEventListener("change", () => {
  if (moreYears($("year"), $("term"))) return;
  if (termMore === $("year")) termMore = null; // 해를 골랐으면 다시 접는다(고른 해는 지금 학기라 남는다)
  onYearChange($("year"));
});
$("term").addEventListener("change", () => pickSemester(`${$("year").value}-${$("term").value}`));
$("banner-retry").addEventListener("click", () => {
  const f = bannerRetry;
  hideBanner();
  if (!$("year").hidden) $("year").focus({ preventScroll: true });
  if (f) f();
});

const q = $("q");
q.addEventListener("input", () => renderResults());
q.addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  if (e.isComposing || e.keyCode === 229) return; // 한글 조합 중의 Enter 는 무시한다
  e.preventDefault();
  if (state.loaded && findCourses(q.value).hits.length) saveRecent(q.value);
  // 마우스 기기는 첫 결과 행으로(이어서 방향키·Enter 로 담는다), 폰은 화상 키보드만 닫는다
  const first = finePointer.matches && q.value.trim() && $("results-list").querySelector(".btn-add");
  if (first) first.focus(); else q.blur();
});
listKeys(q, $("results"), ".btn-add");
// 폰(한 칸): 빈 검색창에 초점이 오면 최근 검색어를 띄우고, 초점이 검색창과 그 카드 밖으로 나가면 내린다. 다른 곳을 누른 순간
// 카드가 사라져 누른 자리가 밀리지 않게(눌림이 엉뚱한 곳에 가지 않게) 조금 뒤에 내린다. 넓은 화면은 초점과 상관없이 늘 둔다
q.addEventListener("focus", () => { if (!q.value.trim()) renderResults(); });
for (const el of [q, $("results")]) {
  el.addEventListener("focusout", () => setTimeout(() => {
    if (!twoPane.matches && !q.value.trim() && !searchFocused()) renderResults();
  }, 250));
}
twoPane.addEventListener("change", () => {
  renderResults();
  if (screen === "add") { // 넓은 화면에서 연 과목 추가: 두 칸이면 내 시간표의 오른쪽 칸, 폰 폭이면 내 시간표 위 시트(기록은 그대로). 초점은 따라가고, 사라졌으면 그 제목으로
    const was = document.activeElement;
    layoutViews("add");
    renderAdd();
    renderMine();
    const inAdd = was && was !== document.body && (splitAdd() ? $("mine-add") : addSheet).contains(was);
    if (inAdd && was.isConnected && !was.closest("[hidden]")) was.focus({ preventScroll: true });
    else if (was && was !== document.body && (!was.isConnected || was.closest("[hidden]") || !splitAdd())) $(h1Of("add")).focus({ preventScroll: true });
  } else if (addSheet.open && splitAdd()) { // 폰의 과목 추가 시트가 넓은 화면이 됐다: 시트를 닫고 오른쪽 칸(기록에 남는 화면)을 연다. 검색어와 초점은 옮겨 간다
    addRefocus = addSheet.contains(document.activeElement) ? document.activeElement : null;
    addConverting = true;
    addSheet.close();
    keepAddQ = true;
    go("add");
  } else if (screen === "friends") paintFriends(true); // 두 칸이 되거나 목록만 남는다(199판)
  else if ((screen === "friend" || screen === "frpv") && twoPane.matches) { // 친구 시간표를 보다가 넓혔다: 목록으로 돌아가 그 친구를 고른 두 칸
    frPick = screen === "friend" ? frView.uid : "preview";
    frAuto = false;
    back();
  }
  placeSnackbar();
});
// 지운 칩·고른 칩은 다시 그리면 사라지므로 초점을 옮긴다. 키보드(detail 0)와 마우스로 눌렀을 때만:
// 터치로 누를 때 검색창에 초점을 주면 화상 키보드가 올라온다(크롬은 누른 버튼에 초점이 간다)
const keptFocus = (e, el) => document.activeElement === el && (e.detail === 0 || !coarsePointer.matches);
$("recent-list").addEventListener("click", (e) => {
  const del = e.target.closest("[data-del]");
  if (del) {
    const had = keptFocus(e, del);
    const i = recent.indexOf(del.dataset.del);
    setRecent(recent.filter((x) => x !== del.dataset.del));
    renderResults();
    // 키보드로 지웠으면 초점을 다음(없으면 앞) 검색어로, 다 지웠으면 검색창으로
    if (had) ($("recent-list").querySelectorAll(".chip-q")[Math.min(i, recent.length - 1)] || q).focus({ preventScroll: true });
    return;
  }
  const b = e.target.closest("[data-q]");
  if (!b) return;
  const had = keptFocus(e, b);
  q.value = b.dataset.q;
  saveRecent(b.dataset.q); // 다시 쓴 검색어는 맨 앞으로
  renderResults();
  if (had) q.focus({ preventScroll: true });
});
$("recent-clear").addEventListener("click", (e) => {
  const had = keptFocus(e, e.currentTarget);
  setRecent([]);
  renderResults();
  if (had) q.focus({ preventScroll: true });
});
// 가상 키보드가 떠 있는 동안에만 하단 주요 버튼을 숨긴다. 초점만 보면 키보드를 내려도(안드로이드 뒤로, 키보드 내림 버튼)
// 검색창에 초점이 남아 버튼이 계속 안 보였다(10/1 사용자 제보). 키보드는 보이는 높이가 키보드 없을 때보다 크게 줄어든 것으로 안다:
// 브라우저(iOS Safari·Chrome)는 visual viewport 만, 앱 껍데기(WebView)는 창 높이가 줄어든다. 주소창이 접히고 펴지는 차이(~80px)는 넘지 않는다
const vv = window.visualViewport;
const viewH = () => (vv ? vv.height * vv.scale : window.innerHeight);
let fullH = 0; // 키보드 없을 때의 높이. 화면을 돌리면 다시 잰다
let typingGrace = 0; // 초점을 받은 뒤 키보드가 올라오는 동안(버튼이 키보드를 따라 올라왔다 사라지지 않게 먼저 숨긴다)
let typingLeave = 0; // 초점을 잃은 뒤 키보드가 내려가는 동안(버튼과 탭 막대가 키보드 위에 먼저 나와 화면 가운데에 떠 있지 않게, QA 12/17)
const typingField = (el) => !!el && ((el.tagName === "INPUT" && /^(search|text|url)$/.test(el.type)) || el.tagName === "TEXTAREA");
// 앱은 키보드가 올라오는 사이 보이는 높이가 잠깐 몇 px 로 잡힐 때가 있고, 브라우저가 그 높이에 맞춰 밀면 쓰려던 칸이 화면 위로 사라진다(QA 12/15). 높이가 멈춘 뒤 칸이
// 가려져 있으면 다시 보이게 한다. 키보드가 막 올라왔을 때와 목록을 열 때만 하고, 그새 화면에 손을 대면 그만둔다(스크롤한 것을 되돌리지 않게)
let lastH = 0, seeUntil = 0, seeTimers = [];
const seeStop = () => { for (const t of seeTimers) clearTimeout(t); };
function seeSoon() { seeStop(); seeTimers = [250, 800].map((ms) => setTimeout(seeTyping, ms)); }
document.addEventListener("pointerdown", () => { seeUntil = 0; seeStop(); }, { capture: true, passive: true });
/** 쓰는 칸이 보이게. 고르기·치기 칸이면 그 아래 목록도 두 줄은 보이게 칸을 위로 올린다(눕힌 폰은 키보드 위가 150쯤이다) */
function seeTyping() {
  const el = document.activeElement;
  if (!typingField(el) || !document.body.classList.contains("is-typing")) return;
  el.scrollIntoView({ block: "nearest" });
  const list = el.getAttribute("aria-expanded") === "true" && !el.closest("dialog") ? $(el.getAttribute("aria-controls")) : null;
  if (!list) return;
  const l = list.getBoundingClientRect(), end = vv ? vv.offsetTop + vv.height : window.innerHeight;
  const up = el.getBoundingClientRect().top - (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0); // 칸이 올라갈 수 있는 만큼
  if (end - l.top < Math.min(l.height, 116)) window.scrollBy(0, Math.max(0, Math.min(l.bottom - end, up)));
}
function updateTyping() {
  const cur = viewH();
  if (cur > fullH) fullH = cur;
  if (lastH - cur > 120) seeUntil = performance.now() + 1500; // 키보드가 올라온다
  lastH = cur;
  const up = fullH - cur > 120, body = document.body.classList, now = performance.now(); // up: 키보드가 떠 있다
  const typing = coarsePointer.matches && (typingField(document.activeElement) ? up || now < typingGrace : up && body.contains("is-typing") && now < typingLeave);
  if (!typing && body.contains("is-typing")) typingOff = now;
  body.toggle("is-typing", typing);
  if (!typing && wkAgain) { wkAgain = false; renderWeekNow(); } // 키보드가 떠 있는 동안 넣은 것까지 표 높이를 맞춘다
  if (typing && performance.now() < seeUntil) seeSoon();
  fitKbSheets(); // 검색창이 있는 시트는 키보드 위의 보이는 높이를 다 쓴다
}
document.addEventListener("focusin", (e) => { if (typingField(e.target)) { paintBackdrop(); typingGrace = performance.now() + 800; updateTyping(); setTimeout(updateTyping, 850); } });
document.addEventListener("focusout", (e) => { if (typingField(e.target)) { typingGrace = 0; typingLeave = performance.now() + 500; updateTyping(); setTimeout(updateTyping, 550); } });
(vv || window).addEventListener("resize", updateTyping);
if (vv) vv.addEventListener("scroll", fitKbSheets); // iOS 는 키보드가 뜨면 보이는 자리를 밀어 올린다(시트를 그 자리에 맞춘다)
const onRotate = () => { fullH = 0; updateTyping(); };
if (window.screen.orientation) window.screen.orientation.addEventListener("change", onRotate); // screen 은 이 파일에서 지금 화면 이름이라 window.screen
else window.addEventListener("orientationchange", onRotate);
updateTyping();
$("q-clear").addEventListener("click", () => {
  q.value = "";
  renderResults();
  q.focus();
});
// 검색창에 초점이 있을 때 담기·지우기·최근 검색어를 눌러도 키보드가 닫히지 않게 초점을 옮기지 않는다
for (const el of [$("results-list"), $("q-clear"), $("recent")]) {
  el.addEventListener("mousedown", (e) => { if (document.activeElement === q && e.target.closest("button")) e.preventDefault(); });
}
/** 검색 결과와 과목 둘러보기의 행: 누르면 담고 담은 행은 뺀다. 검색해서 담았으면 그 검색어를 최근 검색어에 넣는다. */
function onAddClick(e) {
  const b = e.target.closest(".btn-add");
  const c = b && state.byId.get(b.dataset.id);
  if (!c) return;
  if (isPicked(c.id)) removeCourse(c.id);
  else {
    addCourse(c.id);
    if (e.currentTarget.id === "results-list") saveRecent(q.value);
  }
  setAddButton(b, isPicked(c.id));
}
$("results-list").addEventListener("click", onAddClick);
// 과목 둘러보기: 목록을 바꾸면 새 목록을 맨 위부터(선택칸이 위로 지나갔으면 선택칸 바로 아래부터) 보이고 과목 수를 읽는다
$("browse-select").addEventListener("change", (e) => {
  browseKey = e.target.value;
  store.set("browse", browseKey);
  renderBrowse(true);
  const box = $("results"), top = $("browse").getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
  if (box.scrollTop > top) box.scrollTop = top;
  announce(`과목 ${browseCourses().length}개`);
});
$("browse-list").addEventListener("click", onAddClick);
$("results-more").addEventListener("click", () => {
  resultsShown += RESULTS_STEP;
  renderResults({ more: true });
});

$("picked-list").addEventListener("click", (e) => {
  const rm = e.target.closest("[data-remove]");
  if (rm) { removeCourse(rm.dataset.remove, { fromList: true }); return; }
  const hit = e.target.closest("[data-open]");
  if (hit && state.loaded) openCourseSheet(hit.dataset.open, hit);
});
$("picked-retry").addEventListener("click", run);
// 조건이 화면 밖이면(담은 과목이 길어 아래로 밀렸을 때) 첫 누름은 맨 아래로 내려 조건을 보이기만 한다(11/24 사용자 '모바일에서 동선탐색에서 조건이 화면에 안 나와
// 있는데 시간표 만들기 누르면 조건이 보이게 스크롤 끝까지 내려줘'). 조건 카드가 다 보이거나 더 내려갈 데가 없으면 바로 만든다. 키보드로 누른 것(detail 0)은
// 조건을 지나 단추에 온 것이라 바로 만든다. 내리기만 할 때 초점은 조건 제목으로(167판: 단추에 남으면 스크린리더로는 아무 일도 없는 것처럼 들린다)
function condHidden() {
  const card = document.querySelector("#view-input .card.settings"), bar = $("run").closest(".bottom-bar");
  if (!card || !card.getClientRects().length) return false;
  // 아래 단추 위 끝까지가 보이는 곳이다. 폰은 화면 아래에 붙은 막대, 넓은 화면은 오른쪽 칸이 길 때 화면 아래에 붙는 막대(sticky. 제자리에 있으면 카드가 그 위다).
  // 화상 키보드가 떠서 막대를 숨겼으면(높이 0) 화면 끝
  const br = bar ? bar.getBoundingClientRect() : null;
  const limit = br && br.height && br.top < window.innerHeight ? br.top : window.innerHeight;
  const more = document.documentElement.scrollHeight - window.innerHeight - window.scrollY > 1;
  return more && card.getBoundingClientRect().bottom > limit + 1;
}
$("run").addEventListener("click", (e) => {
  if (e.detail > 0 && !busy && state.loaded && state.picks.length && condHidden()) {
    $("cond-title").focus({ preventScroll: true });
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: reduceMotion.matches ? "auto" : "smooth" });
    return;
  }
  run();
});
$("cancel").addEventListener("click", cancelCompute);
/** 정보로 간다(탭과 같은 층의 묶음, 위 '탭' 머리). 정보에서 마지막으로 보던 화면과 스크롤 자리로(탭처럼), 기록은 지금 보던 화면 위에 얹는다(뒤로 가면 여기).
 *  정보에 있을 때 컴퓨터의 사이드바 '정보'를 다시 누르면 고른 탭을 다시 누를 때처럼 정보의 첫 화면으로, 첫 화면이면 맨 위로 */
function openInfo() {
  if (rebuild) return;
  if (tab === "info") { toFirst(); return; }
  infoFrom = tab;
  infoBase = depth + 1;
  stacks.info.forEach((en, i) => history.pushState({ tab: "info", view: en.view, depth: infoBase + i, ...en.extra }, "", urlOf(`#${en.extra.page || en.view}`)));
  depth = infoBase + stacks.info.length - 1;
  enterTab("info");
  const top = stacks.info[stacks.info.length - 1];
  showView(top.view, "tab", top.extra);
}
for (const b of document.querySelectorAll("[data-open-info]")) b.addEventListener("click", openInfo);
$("open-sources").addEventListener("click", () => go("page", { page: "sources" }));
$("map-expand").addEventListener("click", () => go("map"));
for (const b of document.querySelectorAll("[data-back]")) b.addEventListener("click", back);

// 칸 크기가 바뀌면(화면 회전, 폭 구간) 시간표 높이와 지도를 다시 맞춘다. 그린 때와 크기가 같으면 두지 않는다
// (결과 화면이 처음 뜰 때도 불리므로, 첫 결과의 경로 그리기를 끊지 않게)
let resizeTimer = null;
const resizeObserver = new ResizeObserver((entries) => {
  for (const en of entries) {
    const { width, height } = en.contentRect;
    const prev = drawnSize.get(en.target);
    if (!width || !height || (prev && Math.abs(prev[0] - width) < 1 && Math.abs(prev[1] - height) < 1)) continue;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!state.result) return;
      if (screen === "result") renderDay();
      if (screen === "map") renderFullMap();
    }, 150);
  }
});
resizeObserver.observe($("panes"));
resizeObserver.observe($("map-full"));

// 화면이 숨겨질 때 한 번 더 저장한다(앱이 꺼졌다 켜져도 그대로). 그사이 다른 탭이 고쳤으면 적지 않는다(옛것을 든 탭이 숨는 것만으로 다른 탭에서 담은 과목이 지워진다)
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "hidden") return;
  if (state.semester && !keptMoved()) { savePicks(); saveOverrides(); }
  if (screen === "input") store.set("scroll", window.scrollY);
});

history.scrollRestoration = "manual";
// 첫 탭은 늘 내 시간표(11/11 사용자: "시간표 화면이 메인으로 가게 해 둬야 할 듯". 그 전에는 지난번에 연 학기에 저장한 시간표가 있을 때만 내 시간표, 없으면 탐색).
// 시간표가 없는 학기는 빈 '시간표 1'(디자인 규칙: 처음 항목을 넣을 때 만든다). index.html 머리의 스크립트가 같은 판단으로 탐색 입력 화면을 먼저 가려 둔다
// (data-launch, 켜자마자 입력 화면이 번쩍 보이지 않게). 바로가기 주소의 탭(#tab=explore 등)이면 그 탭. 학기 목록을 받은 뒤 다른 학기로 열려도 첫 탭은 그대로다
// 바로가기 주소(웹 '#tab=mine&sem=2026-2', 아래 navOf)면 첫 탭은 그 탭, 첫 화면은 그 학기(그 학기를 여는 것은 학기 목록을 받은 뒤 startApp 과 goNav)
const launchNav = IN_APP ? null : navOf(location.href);
navSem = launchNav?.sem || null;
readMine(semFirst());
// 공유받은 시간표 링크(웹 #t=…): 주소를 지우기 전에 읽어 둔다(지우면 새로 고쳐도 다시 열리지 않는다). 학기 목록을 받은 뒤 공유받은 시간표 시트로 연다
const launchLink = IN_APP ? null : linkCodeOf(location.hash);
// 친구 초대 링크(웹 '#friend=닉네임%231234'): 첫 탭은 친구(로그인 모듈을 받는 동안 빈 시간표가 보이지 않게. QA 12/27). 초대에 답하기 전에 페이지가 새로 열렸으면(앱도) 적어 둔 초대로
// 다시 친구 탭부터. 다른 탭에 가 있었거나 다른 링크로 열었으면 조용히 들고만 있다가 친구 탭을 열 때 묻는다
const hashInvite = IN_APP ? null : friendOf(location.hash), keptInvite = inviteKept();
const launchInvite = hashInvite || (keptInvite && !keptInvite.away && !launchNav && !launchLink ? keptInvite : null);
launchTab = tab = screenTab = launchNav?.tab || (launchInvite && accountWanted() ? "friends" : "mine");
if (keptInvite && !launchInvite) { frPending = { handle: keptInvite.handle, code: keptInvite.code }; inviteKeep(); }
const introPressed = location.hash === "#start"; // 웹 소개 페이지(intro/)의 '시작하기'로 왔다
if (HOST && (launchLink || hashInvite)) hostLink = location.hash;
history.replaceState({ tab, view: ROOT[tab], depth: 0 }, "", urlOf());
// 교과구분 색 풀이: 결과 화면 시간표 아래, 입력 화면 담은 과목 아래, 내 시간표 격자 아래(교과구분별 칸 색일 때), 공유받은 시간표 격자 아래
for (const id of ["cls-legend", "picked-legend", "tt-legend", "sd-legend"]) {
  $(id).replaceChildren(...CLS_GROUPS.map(([name, key]) => h("span", {}, h("span", { class: "dot", "aria-hidden": "true", style: { background: `var(--cls-${key})` } }), name)));
}
renderInfo();
renderOnline();
renderResults(); // 검색창 지우기 단추와 결과 카드(자료를 받기 전에는 두지 않는다)
// 처음 화면: 이 기기에서 처음 켰으면 처음 안내(11/16 사용자), 로그인(11/15 사용자)을 아직 묻지 않았으면 그다음, 학과와 학번을 아직 묻지 않았으면 그다음(디자인 121판),
// 그 뒤 시간표. 브라우저로 처음 온 사람은 처음 안내 대신 웹 소개 페이지를 보고 온다
if (introPressed) store.set(TOUR, "done");
showView(tourAtLaunch() ? "tour" : loginAtLaunch() ? "login" : setupAtLaunch() ? "setup" : ROOT[tab], "init");
// 처음 켠 기기: 처음 안내를 끝내기 전에 닫거나 링크로 켜 지나쳐도 다음에 켤 때 보이게 적어 둔다(아이폰 앱이 사본에서 기록을 되살려 새로 여는 중이면 적지 않는다)
if (FRESH) Promise.resolve(window.TTW_APP?.restored).then((r) => { if (!(r && r.keys && r.keys.length) && store.get(TOUR, null) === null) store.set(TOUR, "open"); }, () => null);
delete document.documentElement.dataset.launch;
delete document.documentElement.dataset.wait; // 소개에서 넘어온 화면의 '불러오는 중'(index.html 의 .app-wait)
startApp();
loadLimits(); // 학과·학번을 넣었으면 수강 제한 알림(지금 학기 자료와 학과 목록을 받는다)
if (accountWanted()) startAccount(); // 로그인(ACCOUNT_FROM 뒤): 로그인돼 있으면 맞춘다
if (launchLink) receiveLink(launchLink);
if (launchInvite) openFriendInvite(launchInvite);
if (launchNav && (launchNav.sem || launchNav.route !== null || launchNav.item)) goNav({ ...launchNav, tab: null });
loadPolicy(); // 알릴 판(data/policy.json, 오면 다시 본다)
setTimeout(launchNotices, 900); // 켤 때 알림(차례는 launchNotices). 첫 화면이 그 테마로 보인 뒤에
// 이미 열어 둔 웹 앱의 주소 칸에 시간표 링크를 붙여 넣었다(주소의 # 만 바뀌면 새로 열리지 않는다)
window.addEventListener("hashchange", () => {
  if (IN_APP) return;
  const invite = friendOf(location.hash), code = invite ? null : linkCodeOf(location.hash), nav = invite || code ? null : navOf(location.href);
  if (!invite && !code && !nav) return;
  if (HOST && !nav) hostLink = location.hash;
  history.replaceState({ tab, view: screen, depth }, "", urlOf());
  if (invite) { openFriendInvite(invite); return; } // 친구 초대 링크
  if (code) receiveLink(code); else goNav(nav);
});
// 앱: 앱 연결(native.js)이 앱으로 열린 시간표 링크를 알려 준다(백엔드에 요청한 약속 10/23 저녁: 켤 때 연 주소는 TTW_APP.launchUrl(주소 글이나 null 의 Promise),
// 켜 둔 동안 열린 주소는 window 의 'ttw:open-url' 이벤트(detail.url)). 웹처럼 공유받은 시간표 시트를 띄운다(11/4 사용자. 그 전에는 보여 주지 않고 바로 넣었다)
if (IN_APP) {
  Promise.resolve(window.TTW_APP?.launchUrl).then((u) => {
    if (friendOf(u)) { if (!keptInvite) openFriendInvite(friendOf(u)); return; } // 친구 초대 링크. 적어 둔 초대가 있으면 앱을 켠 뒤 웹뷰만 새로 열린 것이라, 켤 때의 주소는 그것과 같거나 더 옛것이다
    const c = linkCodeOf(u);
    if (!c) { const nav = navOf(u); if (nav) goNav(nav); return; } // 홈 화면 위젯(navOf)
    let done = false;
    try { done = sessionStorage.getItem(LAUNCH_DONE) === c; } catch { done = false; }
    if (!done) receiveLink(c);
  }).catch(() => {});
  window.addEventListener("ttw:open-url", (e) => {
    const u = e.detail && e.detail.url, c = linkCodeOf(u);
    if (friendOf(u)) { openFriendInvite(friendOf(u)); return; } // 친구 초대 링크
    if (c) { receiveLink(c); return; }
    const nav = navOf(u);
    if (nav) goNav(nav);
  });
}
// 아이폰 앱의 기록 되살리기(백엔드 10/22 밤, 12/26 update265): 웹뷰가 지운 localStorage 를 앱 연결(native.js)이 앱의 파일에 둔 사본(TTWKeep, kept.json)에서 되살리면 TTW_APP.restored 가
// { keys: [되살린 열쇠 …] } 로 풀린다(웹과 안드로이드 앱에는 없다). 되살린 것이 있으면 켤 때 읽은 것(빈 값)으로 그린 화면이라 한 번 새로 연다: 첫 탭(그 학기에 저장한 시간표가
// 있으면 내 시간표)과 학기·담은 과목·시간표·설정을 되살린 값으로 다시 고른다. 한 세션에 한 번만(sessionStorage. 못 쓰면 새로 열지 않는다)
Promise.resolve(window.TTW_APP?.restored).then((r) => {
  if (!r || !Array.isArray(r.keys) || !r.keys.length) return;
  try {
    if (sessionStorage.getItem("ttw.reopened")) return;
    sessionStorage.setItem("ttw.reopened", "1");
  } catch {
    return;
  }
  reopening = true;
  location.reload();
}).catch(() => {});
// 지웠다 다시 깐 폰(디자인 177판 ②, 사용자 12/2 '앱 처음 깔고 맨 처음에 들어오면 제일 먼저 뜨는게 기본 테마로 돌아갈까요 인 것 같은데, 이것도 맨 처음에 튜토리얼이라던가
// 그런 게 먼저'): 안드로이드 백업이 예전 기록(처음 안내를 끝낸 표시까지)을 되살려 FRESH 가 아니어도, 앱 연결이 이 설치로 처음 켰다고 하면(TTW_APP.firstRun, 백엔드 update167)
// 처음 안내부터. 되살아난 시간표, 학과와 학번, 테마는 그대로 쓰고, 이미 물은 로그인, 학과와 학번 처음 화면은 endTour 가 건너뛴다.
// firstRun 은 앱을 켜 둔 동안 같은 답이라 이 세션에 한 번만(sessionStorage). 기기 저장소를 되살려 새로 여는 중이면 새로 연 화면에서. 링크, 위젯, 초대 링크로 켰으면
// 그것이 먼저이고 처음 안내는 다음에 켤 때(ttw.tour "open")
// 웹 개발자 메뉴의 '다시 설치한 사람처럼'(SIM again)도 firstRun 이 true 인 것처럼 같은 길로
const FIRST_RUN_SEEN = "ttw.firstRunTour";
const firstRunP = SIM ? Promise.resolve(true) : IN_APP && window.TTW_APP && window.TTW_APP.firstRun ? Promise.resolve(window.TTW_APP.firstRun) : null;
if (firstRunP) {
  Promise.all([firstRunP, Promise.resolve(window.TTW_APP?.restored).catch(() => null)]).then(([yes]) => {
    if (yes !== true || reopening) return;
    try {
      if (sessionStorage.getItem(FIRST_RUN_SEEN)) return;
      sessionStorage.setItem(FIRST_RUN_SEEN, "1");
    } catch {
      return; // 적을 수 없으면 다시 연 화면마다 처음 안내가 뜰 수 있어 띄우지 않는다
    }
    if (FRESH || store.get(TOUR, null) === "open") return; // 처음 깐 폰: 이미 처음 안내 차례다
    store.set(TOUR, "open");
    // 탭 첫 화면이나 로그인, 학과와 학번 처음 화면(처음 안내가 그 앞이다. endTour 가 다시 그리로)
    if (!launchLink && !launchNav && !launchInvite && !frPending && !linkSeen && !lastNav && (screen === ROOT[tab] || screen === "login" || screen === "setup")
      && !document.querySelector("dialog[open]")) showView("tour", "init");
  }, () => {});
}
