// TT Wizard 개발자 메뉴(웹만). 10/24 사용자: "차라리 개발자 루트 같은 걸 만들어놓자 … 테마라던지 이런 거 제한 없고 기능 같은 거 테스트 해볼 수 있는 메뉴로".
// 처음에는 시간표에 과목 하나를 넣고 동선 확인하기를 누르는 길로 열었는데, update140 부터 그 길은 없앴다(11/18 사용자 '원래 있던 개발자 루트는 지워야겠지?').
// 지금은 비밀번호로 연 관리자 화면(admin.js)의 넷째 탭이다(update214. 12/17 사용자 '저거 눌렀을 때는 그대로 그 좁은 이상한 세로로 열림. 그것도 어떻게 잘 대시보드처럼 녹여줬으면 좋겠음').
// admin.js 가 그 탭을 처음 열 때 이 파일을 불러 draw(탭의 안, api, 조각들) 을 부른다. api 는 app.js devApi(), 조각들(카드, 버튼, 결과 줄)과 스타일은 admin.js 의 것이다.
// 스토어 앱에서는 열지 않고 앱 묶음에도 넣지 않는다(scripts/build_app.py. 법무: 바이너리에 숨긴 기능은 Apple 2.5.19 의 앱 삭제·계정 해지 사유).
//   테마: 기본 · 라이트 · 다크 · 크리스마스를 기간과 상관없이(크리스마스는 시험으로 켜고 고른 것은 따로 기억한다: app.js pickDevTheme)
//   이동시간: 경사 반영 · 평지(이 탭만. 11/16 사용자: 동선 탐색 조건에서 빼고 평지는 내부 시험으로만: app.js pickDevMode)
//   시간표 이미지: 지금 보는 시간표를 저장할 때와 같은 그림으로 그려 카드에 보인다(1080×1920, 화면 테마·칸 색 그대로). 누르면 새 탭에서 크게
//   시험 열둘: 누르면 대시보드가 숨고 앱 화면에 진짜로 뜬다. 닫으면 여기로 돌아온다(admin.js trial). 로그인, 신고 보내기, 새로 고침은 하지 않고 모양만 본다(학과와 학번에 넣은 값은 이 기기에 남는다)
//     처음 설치한 사람처럼·다시 설치한 사람처럼은 새 탭에서 빈 저장소·기록 사본으로 켠다(app.js SIM. 내 기록과 로그인은 그대로). 테마 기억 지우기는 '돌아갈까요?' 카드를 켤 때 다시 보려고 쓴다. 켤 때 알림 카드는 아홉 장을 차례대로 보인다(app.js tryAsks)
//   이 기기: 버전·실행 환경·화면·글자 크기·기기 설정·기기 날짜·편람·서비스 워커·저장한 기록, 기록 모두 지우기(두 번 눌러야 지운다)

const SHELL_NAME = { web: "브라우저", pwa: "설치한 웹 앱", android: "안드로이드 앱", ios: "iOS 앱" };
const MODES = [["slope", "경사 반영"], ["flat", "평지"]];
// 시험: [이름, 글, 오른쪽 아이콘]. next 는 앱 화면에 뜨는 것, ext 는 새 탭으로 여는 것, 없으면 이 자리에서 끝나는 것
const TESTS = [["ask", "켤 때 알림 카드", "next"], ["update", "새 버전 알림", "next"], ["appupdate", "앱 업데이트 팝업", "next"], ["policy", "처리방침 바뀜 알림", "next"], ["school", "학교 계정 표시 알림", "next"],
  ["report", "닉네임 신고 시트", "next"], ["dept", "학과와 학번", "next"], ["account", "로그인", "next"], ["tour", "처음 안내", "next"],
  ["fresh", "처음 설치한 사람처럼", "ext"], ["again", "다시 설치한 사람처럼", "ext"], ["forget", "테마 기억 지우기", ""]];
// 켤 때 알림 셋은 이 이름의 api 가 dialog 로 띄운다: 닫힌 것은 그 dialog 로 안다. 나머지 여섯(ask, update, report, dept, account, tour)은 app.js 가 done 으로 알려 준다
const POPUP = { appupdate: "appUpdateAsk", policy: "policyNotice", school: "schoolNotice" };

/** 탭의 안을 그린다. kit: admin.js 의 조각과 움직임(card, btn, lines, svg, note, fail, tell, wipe, trial).
 *  measure(): 고른 테마와 이동시간, '이 기기'의 값을 다시 잰다(탭을 열 때마다, 시험에서 돌아왔을 때, 창 크기가 바뀔 때). image(버튼): 시간표 이미지를 그린다. drop(): 판을 걷을 때 */
export function draw(at, api, kit) {
  const { h } = api, { card, btn, lines, svg, note } = kit;
  let url = "", gone = false; // 시간표 이미지의 주소(blob:), 판을 걷었다
  const boxOf = (name) => at.querySelector(`[data-box="${name}"]`);
  const seg = (name, list) => h("div", { class: "seg", role: "radiogroup", "aria-labelledby": `adm-${name}` }, list.map(([id, label]) => h("label", {}, h("input", { type: "radio", name: `dev-${name}`, value: id }), label)));
  const device = h("ul", { class: "adm-cells is-3 is-even adm-me" });
  at.replaceChildren(
    h("div", { class: "adm-col" },
      card("theme", "테마", {}, seg("theme", api.themes)),
      card("mode", "이동시간", {}, seg("mode", MODES), ...lines()),
      card("shot", "시간표 이미지", { cls: " adm-fill", side: btn("image", "만들기") }, h("div", { class: "adm-shot" }, h("p", {}, "지금 보는 시간표를 저장할 때와 같은 이미지로 만들어요")), ...lines())),
    h("div", { class: "adm-col is-2" },
      card("test", "시험", { cls: " adm-fill is-4", small: "누르면 앱 화면에 떠요. 닫으면 여기로 돌아와요" }, h("ul", { class: "adm-cells is-3 is-even", style: { "--k": "4" } },
        TESTS.map(([k, text, icon]) => h("li", {}, h("button", { type: "button", class: "adm-cell", "data-dev": k }, h("span", { class: "w" }, text), icon ? svg(icon, icon === "ext" ? 16 : 20) : null)))), ...lines()),
      card("device", "이 기기", { cls: " adm-fill is-3", side: btn("wipe", "기록 모두 지우기", { class: "btn-text small danger" }) }, device)));

  function measure() {
    for (const [name, value] of [["theme", api.theme()], ["mode", api.mode()]]) for (const i of boxOf(name).querySelectorAll("input")) i.checked = i.value === value;
    device.replaceChildren(...facts(api.info()).map(([k, v]) => h("li", {}, h("div", { class: "adm-cell" }, h("small", {}, k), h("span", {}, v)))));
  }
  /** 다 그리면 누른 버튼의 글을 바꿀 함수를 돌려준다(admin.js act) */
  async function image(b) {
    const box = boxOf("shot");
    let png = null;
    try { png = await api.image(); } catch { /* 아래에서 못 만들었다고 한다 */ }
    if (gone) return null;
    if (!png) { kit.fail(box, "시간표 이미지를 만들지 못했어요"); return null; }
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(new Blob([png], { type: "image/png" }));
    box.querySelector(".adm-shot").replaceWith(h("figure", { class: "adm-shot" },
      h("a", { href: url, target: "_blank", rel: "noopener", "aria-label": "시간표 이미지를 새 탭에서 크게 보기" }, h("img", { src: url, alt: "지금 보는 시간표의 이미지", width: "1080", height: "1920" })),
      h("figcaption", {}, `1080×1920 · ${Math.round(png.byteLength / 1024)}KB · 누르면 크게 보여요`)));
    kit.tell("status", "시간표 이미지를 만들었어요");
    return () => { b.textContent = "다시 만들기"; };
  }
  function drop() {
    gone = true;
    if (url) URL.revokeObjectURL(url);
  }

  at.addEventListener("change", (e) => {
    kit.wipe();
    if (e.target.name === "dev-theme") api.pickTheme(e.target.value); // 바로 바뀐다(대시보드도 새 테마의 색으로)
    if (e.target.name === "dev-mode") { api.pickMode(e.target.value); note(boxOf("mode"), e.target.value === "flat" ? "이 탭은 평지로 계산해요" : "경사를 반영해 계산해요"); }
    measure();
  });
  at.addEventListener("click", (e) => {
    const b = e.target.closest("[data-dev]"), k = b && b.dataset.dev;
    if (!b) return;
    kit.wipe();
    if (k === "forget") { api.forgetTheme(); note(boxOf("test"), "테마 기억을 지웠어요"); measure(); } else if (k === "fresh" || k === "again") api.simulate(k); // 새 탭(대시보드는 그대로)
    else kit.trial(b, (opener, done) => (POPUP[k] ? api[POPUP[k]](opener) : api[k](done)), k in POPUP);
  });
  measure();
  return { measure, image, drop };
}

/** '이 기기'의 이름과 값. i: app.js info() */
function facts(i) {
  const mq = (q) => matchMedia(q).matches, rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const settings = [mq("(prefers-color-scheme: dark)") ? "다크" : "라이트", mq("(prefers-reduced-motion: reduce)") ? "동작 줄이기" : "",
    mq("(prefers-contrast: more)") ? "대비 높임" : "", mq("(forced-colors: active)") ? "강제 색" : ""].filter(Boolean).join(" · ");
  const now = new Date(), two = (n) => String(n).padStart(2, "0");
  return [["버전", i.version], ["실행 환경", SHELL_NAME[i.shell] || i.shell], ["화면", `${innerWidth}×${innerHeight} · 배율 ${Math.round(devicePixelRatio * 100) / 100}`],
    ["글자 크기", `${Math.round(rem * 10) / 10}px`], ["기기 설정", settings], ["기기 날짜", `${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일 ${two(now.getHours())}:${two(now.getMinutes())}`],
    ["편람", i.sem ? `${i.sem} · ${i.courses.toLocaleString("ko-KR")}과목` : "받는 중"], ["서비스 워커", i.sw ? "켜짐" : "꺼짐"], ["저장한 기록", `${i.keys}개 · ${Math.max(1, Math.round(i.bytes / 1024))}KB`]];
}
