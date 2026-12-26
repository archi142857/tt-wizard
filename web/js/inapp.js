// 앱 안 브라우저 가려내기 — 백엔드 update276(QA 12/27, 사용자 제보: Instagram DM 의 초대 링크로 연 웹에서 Google 로그인이 오류로 끝났다).
// 앱 안 브라우저는 Instagram, 카카오톡 같은 앱이 링크를 제 안에서 여는 창(웹뷰)이다. 여기서는 Google 로그인이 되지 않는다:
//   - Google 은 앱 안 웹뷰의 로그인을 받지 않는다(disallowed_useragent)
//   - Firebase 의 로그인 창은 처음 연 곳과 같은 저장 공간에서 끝나야 한다. 도중에 기기의 브라우저로 옮기면 'missing initial state' 로 끝난다
// 그래서 account.js 는 로그인 창을 띄우지 않고 IN_APP_BROWSER 를 던진다. 화면은 누른 자리에서 먼저 기기의 브라우저로 넘긴다.
//
// 화면 요소를 쓰지 않는 모듈이다. js/app.js 와 js/account.js 가 같은 것을 부른다. index.html, f/, t/ 의 머리 스크립트는 모듈을 못 불러서 제 조건을 따로 적는다.

/** 앱이 사용자 에이전트에 남기는 이름. Threads(안쪽 이름 Barcelona)와 Messenger 는 Instagram, Facebook 과 같은 말을 함께 쓸 수 있어 먼저 본다 */
const APPS = [
  ["threads", /\bBarcelona \d/],
  ["instagram", /\bInstagram \d/],
  ["messenger", /\bFBAN\/Messenger|\bFB_IAB\/(?:Orca|Messenger)/i],
  ["facebook", /\bFB(?:AN|AV|_IAB)\//],
  ["kakaotalk", /\bKAKAOTALK\b/i],
  ["naver", /\bNAVER\(inapp/i],
  ["line", /\bLine\/\d/],
];

/** 지금 연 곳이 앱 안 브라우저면 그 앱: 'instagram' | 'threads' | 'facebook' | 'messenger' | 'kakaotalk' | 'naver' | 'line' | 'other'(이름을 모르는 앱). 아니면 "".
 *  이름을 모르는 앱은 웹뷰의 표시로 안다: 안드로이드는 '; wv)', 아이폰과 아이패드는 'Safari/' 가 없다(다른 브라우저와 앱 안 Safari 창에는 있다).
 *  우리 앱(Capacitor)과 아이폰 홈 화면에 추가한 웹 앱도 웹뷰로 보이지만 앱 안 브라우저가 아니다 */
export function inAppBrowser(ua = (globalThis.navigator && navigator.userAgent) || "") {
  const cap = globalThis.Capacitor;
  if (cap && cap.isNativePlatform && cap.isNativePlatform()) return "";
  const app = APPS.find(([, sign]) => sign.test(ua));
  if (app) return app[0];
  if (globalThis.navigator && navigator.standalone === true) return "";
  return /; wv\)/.test(ua) || (/\b(?:iPhone|iPad|iPod)\b/.test(ua) && !/\bSafari\//.test(ua)) ? "other" : "";
}
