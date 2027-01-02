# 스토어 앱 (Capacitor)

2026-10-01. 백엔드 세션. Google Play·App Store 에 낼 앱이다. 웹 화면(`web/`)을 Capacitor 8 로 감싸
안드로이드와 iOS 를 한 번에 낸다(10/1 방향: 홈 화면 위젯 때문에 안드로이드도 TWA 대신 Capacitor).
화면 코드(HTML·CSS·JS)는 웹과 같고, 앱에만 있는 것은 아래 셋이다.

- 네이티브 프로젝트: `app/android/`(Android Studio), `app/ios/`(Xcode, Swift Package Manager)
- 앱 연결 스크립트: `app/src/native.js` → 앱 묶음의 `js/native.js` (자료 새로 받기, 안드로이드 뒤로 가기)
- 앱 묶음 만들기: `scripts/build_app.py` (web/ → `app/www/`, 글꼴 내장), 아이콘: `scripts/app_icons.py`

원격 주소만 띄우는 래퍼(`server.url`)가 아니다. 화면 파일과 과목 자료 스냅샷을 앱에 넣어 첫 실행부터 오프라인으로 돌고,
그 뒤로는 자료(JSON)만 새로 받는다(디자인 규칙 '스토어 출시' > '앱다움').

## 구조

```
app/
  package.json, package-lock.json   Capacitor 8.5.2 (core·cli·android·ios) + 플러그인 app·browser·haptics, 글꼴 pretendard
  capacitor.config.json             앱 아이디·이름, 시스템 바(SystemBars)
  src/native.js                     앱 연결 스크립트 (웹에서는 아무것도 안 한다)
  src/widget-map.js                 아이폰 동선 지도 위젯의 그림 (native.js 가 부른다)
  assets/icons/                     디자인 세션 아이콘 원본(디자인·홍보\브랜드\v3\app-icons, 10/5 판, 12월 계절 아이콘 125판)
  android/                          네이티브 안드로이드 프로젝트 (커밋한다. 빌드 결과·복사본은 .gitignore)
  ios/                              네이티브 iOS 프로젝트 (커밋한다. 위젯은 ios/App/Widgets·Shared, 시험은 ios/App/Tests, 시뮬레이터에서 화면 밖을 누르는 손은 ios/Hand)
  www/                              build_app.py 가 만드는 묶음 (git 에 안 올림)
  node_modules/                     npm ci (git 에 안 올림)
.github/workflows/app.yml           안드로이드 디버그 APK·iOS 시뮬레이터 빌드
.github/workflows/release.yml       안드로이드 출시 AAB (손으로)
.github/workflows/ios-tour.yml      iOS 앱을 시뮬레이터에서 둘러보기 (backend-ios… 브랜치에서 저절로, 손으로도)
.github/workflows/ios-release.yml   iOS 를 TestFlight 에 (손으로)
```

- 앱 안 플러그인(이 앱에만 있는 네이티브 코드): `TTWImage`(시간표 이미지 공유·저장, 아이폰의 이미지 고르기, 안드로이드 `ImagePlugin.java`·iOS `ImagePlugin.swift`),
  `TTWShell`(링크 공유·앱 설정 열기, `ShellPlugin.java`·`ShellPlugin.swift`), `TTWWidget`(홈 화면 위젯 자료, `WidgetPlugin.java`·`WidgetPlugin.swift`. 아래 '홈 화면 위젯'),
  `TTWNotify`(폰 알림, `NotifyPlugin.java`·`NotifyPlugin.swift`. 아래 '폰 알림'),
  `TTWAuth`(로그인, `AuthPlugin.java`·`AuthPlugin.swift`. `docs/account.md` '앱 안 로그인'),
  `TTWShare`(공유 카드의 바로 보내기: 카카오톡·인스타·문자, 안드로이드 `SharePlugin.java`. 아래 '공유 카드의 바로 보내기'),
  `TTWKeep`(화면의 기록 사본, iOS `KeepPlugin.swift`. 아래 '기기에 둔 값의 사본').
  안드로이드는 앱 화면 `AppActivity`(update108 전 이름 `MainActivity`)가, iOS 는 `MainViewController`(`SceneDelegate.swift`)가 등록한다.
  화면은 이것들을 직접 부르지 않고 `native.js` 의 `TTW_APP` 으로 쓴다.
- 앱 묶음(`www/`)에서 빼는 것: 서비스 워커 `sw.js`(앱은 파일을 품고 있다), 3D·2D 모델(`model/`, `vendor/three/`), 실측 페이지(`field/`), 웹 소개(`intro/` 와 `index.html` 의 `<!-- intro -->` 칸, update196), 설명(`README.md`),
  node 시험용 표시(`js/package.json`), 웹에만 둔 개발자 메뉴(`js/dev.js`, 10/24. 스토어 앱은 열지 않고 숨긴 기능을 바이너리에 넣지 않는다, 법무: Apple 2.5.19).
  앱은 `dev.js` 를 부르지 않아서 묶음에 없어도 오류가 나지 않는다(`build_app.py` 의 `SKIP_DIRS`·`SKIP_FILES`).
- 화면이 아직 부르지 않는 모듈·자료(update100 졸업 요건·성적 계산 `js/requirements.js`, `data/requirements/`, `docs/requirements.md`,
  update102 캘린더 파일 `js/ics.js`, `data/calendar.json`, `docs/calendar.md`)는
  묶음의 다른 HTML·JS 가 그 이름(`requirements.js`, `data/requirements`, `ics.js`, `data/calendar.json`)을 부를 때만 넣는다(`build_app.py` 의 `UNTIL_USED`).
  화면이 부르기 시작하면 따로 손대지 않아도 들어간다. 그때 앱이 켤 때 새로 받는 자료(`native.js`)에 넣을지는 따로 정한다.

- 앱 아이디 `com.ttwizard.app`(10/1 사용자 결정: 개인 GitHub 아이디와 떼어 두고, 나중에 `ttwizard.com` 같은 주소를 사면 그대로 맞게), 이름 `TT Wizard`.
  **스토어에 처음 올린 뒤에는 앱 아이디를 바꿀 수 없다.** 안드로이드 `namespace`·`applicationId`·`AppActivity` 패키지, iOS `PRODUCT_BUNDLE_IDENTIFIER`,
  `capacitor.config.json` 이 같아야 한다(`tests/test_app.py`). 런처 별칭 이름 `.MainActivity` 도 바꾸지 않는다(홈 화면에 둔 아이콘이 그 이름을 가리킨다. 아래 '계절 아이콘').
  사용자가 Play Console 을 보고 정하기 전까지 바꾸지 않는다(법무 10/22: 콘솔에서 앱을 만들 때 패키지 이름이 등록된 것으로 보이고, 바꾸면 Play 는 다른 앱으로 본다).
- 안드로이드: minSdk 24, compile·targetSdk 36(Play 2026-08-31 요건), AGP 8.13, Gradle 8.14.3, JDK 21.
- iOS: 15.0 이상, Xcode 26 이상(Capacitor 8 요건), iPhone 전용(`TARGETED_DEVICE_FAMILY = 1`, 디자인 규칙의 권장. iPad 를 넣으려면 `1,2` 와 iPad 스크린샷).

## 빌드

### GitHub Actions (PC 에 아무것도 안 깔고)

`web/`·`app/`·`scripts/build_app.py` 가 바뀌어 main 에 올라가면 `app` 워크플로가 돈다(Actions 화면의 Run workflow 로도).

- 안드로이드: 디버그 APK. 실행 화면 아래 **Artifacts > tt-wizard-android-debug** 를 받아 압축을 풀고 안드로이드 폰에 옮겨 설치한다
  (설치할 때 '출처를 알 수 없는 앱' 허용을 묻는다). 14일 동안 받을 수 있다.
- iOS: 시뮬레이터용으로 서명 없이 빌드해 컴파일을 확인하고, TestFlight 에 올릴 때와 같은 방법으로 묶어 본다(`scripts/ios_archive.sh`, 애플 계정 없이 되는 데까지.
  들어갈 권한과 판도 본다). 이 PC 에는 Swift 컴파일러가 없어서 아이폰 코드는 `backend-ios…` 브랜치를 올려 여기서 먼저 돌려 본 뒤 main 에 합친다.
  위젯과 폰 알림의 시험도 시뮬레이터에서 돌리고 위젯 그림을 찍는다(`scripts/ios_test.sh`, **Artifacts > tt-wizard-ios-shots**. 아래 '홈 화면 위젯 (iOS)').
  오류가 나면 `scripts/ios_errors.py` 가 파일과 줄을 실행 화면의 표시와 요약(Summary)에 적는다. 아이폰에 까는 것은 아래 'TestFlight 에 올리기'.
- 맥에서 도는 작업(`app` 의 ios, `ios-tour`, `ios-release`)은 인텔 맥 `macos-26-intel` 이 기본이다(12/18). 애플 칩 맥 `macos-latest` 는 2026년 11월부터 GitHub 전체에서 모자라서,
  15분을 기다리다 취소되는 일이 이어졌다(GitHub 의 답은 1월에 늘린다). 깔린 Xcode 와 iOS 시뮬레이터는 같은 판이고 공개 저장소면 둘 다 공짜다.
  한쪽을 못 받으면 Actions 화면의 Run workflow 에서 `mac` 을 다른 쪽으로 골라 새로 돌린다. 다시 돌리기(Re-run)는 전에 고른 맥을 또 기다린다.

### 시뮬레이터에서 둘러보기 (iOS, update215)

Mac 과 아이폰이 없어서 앱을 통째로 열어 보는 것도 GitHub 의 맥에서 한다. `ios-tour` 워크플로(`.github/workflows/ios-tour.yml`)가 앱을 시뮬레이터 셋(큰 노치 폰, 홈 단추가 있는 작은 폰, 가장 큰 폰)에 깔아
장면을 차례로 돌며 그림과 기록을 남긴다(**Artifacts > tt-wizard-ios-tour**, 14일). `backend-ios…` 브랜치에 아이폰 앱이나 화면의 변경이 올라가면 저절로 돌고, main 에 들어간 뒤에는 Actions 화면에서 손으로도 돌린다.

- **화면 안**은 `tests/ios_tour.js` 가 누른다. 지은 묶음에만 넣는 조각으로, 맥의 스크립트(`scripts/ios_tour.py`)가 일감 파일을 두면 앱 화면 안에서 누르고 읽어 앱의 표준 출력으로 답한다.
  이 조각이 든 앱은 `scripts/ios_archive.sh` 가 묶지 않아서 애플에 올라가지 않는다.
- **화면 밖**(권한 창, 홈 화면의 위젯, 알림, 공유 창, 키보드)은 UI 시험 하나(`app/ios/Hand`)가 손가락처럼 누른다.
- 보는 것: 처음 켜기부터 졸업 요건까지의 화면, 다크, 키보드가 오르내릴 때, 3분 뒤에 오는 수업 알림, 홈 화면에 놓은 위젯 넷, 알림과 위젯을 눌러 열기(알림은 앱이 꺼져 있을 때도), 공유 창과 사진에 저장할 때의 권한 창, 저장한 시간표 이미지를 `이미지로 추가`로 다시 넣기와 사진 두 장 고르기(update257), 눕히기와 왼쪽 끝에서 밀기,
  `캘린더`를 눌러 캘린더 앱에 수업이 들어가는 데까지, 우리 사이트에 닿지 않을 때 켜기(실행기의 `/etc/hosts` 로 막는다). 화면 밖의 장면은 첫 폰에서 다 하고, 가장 큰 폰은 폰의 말을 한국어로 두고 권한 창, 위젯, 공유 창, 이미지 고르기, 캘린더를 본다.
  시간이 다 되면 남은 장면을 건너뛰므로, 한국어 폰은 시간표를 만든 다음 화면 밖부터 본다.
- 알림은 둘러보기가 만든 시간표의 과목으로 건다. 알림을 누르거나 홈 화면에 놓은 주간 위젯의 수업 칸을 눌러서 그 과목의 시트가 안 뜨면 안 된 것으로 적는다.
- 홈 화면 편집은 그냥 두면 저절로 끝난다. 그래서 열자마자 이어서 누르고, 편집하는 동안의 그림은 손이 찍는다(맥이 찍으면 인텔 맥에서 40초쯤 걸리고 그사이 편집이 끝났다, 12/18).
- 왼쪽 끝에서 밀기는 손가락으로 들어간 화면에서 본다. 웹뷰는 사람이 누르지 않고 생긴 방문 기록을 건너뛰어서, 스크립트가 눌러 들어간 화면에서는 밀어도 돌아가지 않는다.
  다른 탭에서 바로 가면 앱이 기록을 되감은 뒤에 쌓아서 손가락으로 눌러도 돌아가지 않았다(12/18 넷째). 그래서 켤 때 연 탭부터 손가락으로 누른다.
- 앱은 맥이 바쁘면 1~2분 멈췄다가 돌아온다(인텔 맥, 12/18). 그래서 웹 화면의 답은 1분(인텔 맥은 2분)까지 기다린다(`BUSY`). 일을 받는 것부터 늦을 때도 그만큼 기다린다(작은 폰 12/18 넷째: 34초). 그래도 답하지 않으면 그때 맥에서 바쁜 것(`…-stuck-….cpu.txt`)과
  앱과 웹 화면이 서 있는 자리(`….App-….txt`, `….WebContent-….txt`)를 적어 두고, 앱을 다시 열어 그 장면을 한 번 더 본다. 멈춘 동안 웹 화면은 고르기 상자의 선택지 폭을 재거나 글꼴 파일을 열고 있었다(12/18 셋째).
- 첫 그림은 화면이 처음 그려진 다음에 찍고, 앱을 연 뒤 몇 초 만에 그려졌는지 적는다. 그전에 찍으면 시작 화면의 색만 나온다.
- 인텔 맥에서는 앱과 손을 `x86_64` 로 짓고, 쉬는 시간과 기다리는 한도를 두 배로 한다(`SLOW`).
- 맥이 바쁘면 앱이 깔리지 않거나 손이 켜지다 죽을 때가 있다(12/17). 폰을 껐다 켜고 다시 한다. 아예 켜지지 않은 폰은 다른 폰을 다 본 뒤 새 폰으로 한 번 더 본다(12/18).
  손은 폰을 껐다 켜며 두 번까지 다시 켠다. 손 앱이 `Running tests...` 를 찍고 1분 반(인텔 맥은 3분)이 지나도 시험이 시작되지 않으면 그만두고 다시 한다.
  잘 켜진 손은 74초 안에 시작했고, 멈춘 손은 8분을 기다려도 그대로였다(12/18 일곱째). xcodebuild 가 시뮬레이터를 찾는 한도는 1분(인텔 맥은 2분)이다. 기본 30초로는 바쁜 맥에서 못 찾고 끝날 때가 있었다.
  시험이 시작된 손은 그 규칙으로 그만두지 않고, 손을 켜는 한도(4분, 인텔 맥은 8분)가 지나도 시작한 때부터 1분(인텔 맥은 2분)은 더 기다린다.
  12/19 다섯째의 17 Pro 는 손을 켜고 4분 만에 시험이 시작됐는데, `ready.json` 을 적기 전의 Set Up 이 50초가 지나도 끝나지 않아 그때 손을 껐다.
  안 켜진 까닭(`시뮬레이터를 못 찾음`, `손 앱이 뜨지 않음`, `손 앱이 뜬 뒤 멈춤`, `시험이 시작된 뒤 멈춤`)은 `tour.txt` 에 적는다.
- 폰을 끄는 `simctl shutdown` 이 2분(인텔 맥은 4분)이 지나도 답하지 않으면 그 폰의 프로세스(`pkill -f <폰 번호>`)와 시뮬레이터 서비스(`CoreSimulatorService`)를 끝낸다. 서비스는 다음 `simctl` 이 다시 띄운다.
  12/19 다섯째의 17 Pro 는 켜지다 만 손을 치운 뒤 두 번 꺼지지 않았고, 두 번째 시간 초과에서 둘러보기 전체가 끝나 작은 폰과 큰 폰을 못 봤다.
  이제는 폰 하나를 끄지 못하거나 다음 폰을 만들지 못해도 남은 폰을 본다(`tour.txt` 의 `폰이 꺼지지 않아 …`, 요약의 `폰을 만들지 못함`).
- 손(UI 시험)은 화면을 저절로 담지 않게 한다(`Hand.xcscheme` 의 `systemAttachmentLifetime = "keepNever"`). 12/19 의 둘러보기는 손을 켤 때마다 맥에서 영상을 만드는 `VTEncoderXPCService` 가 떠서
  CPU 를 115~166% 썼다. 그 까닭이 XCTest 의 자동 화면 담기인지는 아직 모른다(12/18 여섯째에는 손이 도는 동안에도 없었다). 손이 도는 동안 맥에서 바쁜 것은 화면 밖 장면을 다 돈 뒤 `<폰>-cpu-hand.txt` 에 적는다.
- 앱이나 위젯, 홈 화면(SpringBoard)이 도는 동안 꺼지면 맥이 적어 둔 기록(`.ips`)도 그림 옆에 둔다. 인텔 맥에서는 위젯 고르는 화면의 `Add Widget` 을 누르자 두 폰 다 홈 화면이 꺼졌다
  (12/18 셋째~다섯째. 같은 위젯이 애플 칩 맥에서는 12/17 에 세 번 다 놓였다). 꺼진 기록을 보면 위젯을 놓을 때 아이콘이 물결치는 애니메이션(`SBHRippleSimulation`)에서 죽었고,
  동작 줄이기를 켜도 같았다. 그래서 인텔 맥에서는 위젯 고르는 화면의 그림까지만 찍고, 폰을 끈 채 홈 화면 배치(`IconState.plist`)의 첫 쪽 기본 위젯 자리에 주간 위젯을,
  둘째 쪽 맨 앞에 다음 수업과 오늘 수업을 적은 뒤 켠다. 처음 놓여 있던 위젯을 본떠 종류(`widgetIdentifier`), 묶음(`bundleIdentifier`), 앱(`containerBundleIdentifier`), 크기만 바꾼다.
  배치는 그림 옆에 `-iconstate-0`(처음), `-1`(적은 것), `-2`(켠 뒤)로 둔다.
  앱이 꺼진 채라 위젯 누르기는 위젯이 앱을 켜는 길부터 보고, 다시 연 앱에서 한 번 더 본다. 홈 화면이 꺼지면 손도 죽으니, 화면 밖 장면마다 손이 살아 있는지 보고 죽었으면 다시 켠다.
  위젯이 꺼진 앱을 켠 바로 뒤에는 맥의 `simctl` 이 그림 찍기에 90초씩 세 번 다 답하지 않았다(12/19 둘째, 두 폰. 손은 그때도 과목 시트를 찾았다). 그래서 위젯을 누른 뒤의 그림은 손이 찍는다.
  앱에서 홈으로 나오면 앱 아이콘이 있는 둘째 쪽이 보인다(12/19 셋째의 두 폰). 그래서 수업 칸을 누르기 전에 홈을 두 번 눌러 주간 위젯이 있는 첫 쪽으로 간다.
  다른 그림도 맥이 세 번 다 못 찍으면 손이 찍고 장면을 이어 간다(12/19 넷째의 17 Pro 는 처음 켜기가 그림 하나에 끊겨 학과 화면에 남았고, 그 뒤 장면이 다 안 됐다).
  위젯이 켠 앱을 다시 열 때는 5분까지 기다린다(같은 날 큰 폰은 두 번 다 2분을 넘겼다).
- 알림 띠는 몇 초 만에 올라간다. 손은 띠를 찾은 자리에서 찍고, 그때의 모습(`snapshot()`)으로 자리를 읽어 그 점을 누른다. 올라가던 띠를 요소로 누르면(`tap()`) `continueAfterFailure` 와 상관없이
  시험이 떨어져 손이 죽었다(12/19 둘째의 17 Pro. 알림은 `생명과학 1, 03:13 출발` 로 왔다). 누르기 전에 올라갔으면 알림 센터에서 찾는다. 장면 안에서 손이 죽으면 그 자리에서 다시 켜고,
  시험이 끝난 손에는 답을 기다리지 않는다(xcodebuild 는 몇 분 더 남는다).
- 앱이 아예 안 열릴 때만 빨간색이다. 장면이 안 되면 `tour.txt` 에 까닭을 적고 다음으로 간다. 무엇이 맞는지는 그림과 기록을 보고 정한다.
  `흠?` 은 넘치거나 잘리거나 홈 막대에 걸린 것을 스크립트가 짐작해 적은 것이라 틀릴 수 있다. 그림의 초록 테두리는 스크립트가 눌러서 보이는 초점 표시고, 손가락으로 누르면 나오지 않는다.
- 로그인과 서버에 쓰는 일은 하지 않는다. 지은 앱은 산출물로 올리지 않는다(아래 'TestFlight 에 올리기'의 약관 7.6).
  진짜 로그인, 폰이 쉬는 동안의 알림, 빠르기처럼 실제 폰에서만 보이는 것은 '폰에서 볼 것'의 '아이폰 (TestFlight 판)'에 있다.

### 출시 빌드 (서명한 AAB, update86)

Play 에 올리는 파일은 업로드 키로 서명한 AAB 다. `release` 워크플로(`.github/workflows/release.yml`, Actions 화면 → release → Run workflow)가 만든다.
서명은 '이 앱을 누가 만들었고 그 뒤로 바뀌지 않았다'는 도장이다. 폰은 같은 키로 서명한 판만 업데이트로 깔고, Play 는 올린 파일이 개발자의 업로드 키로
서명됐는지 본다(Play 앱 서명: 사용자 폰에 가는 앱은 Google 이 보관하는 앱 서명 키로 다시 서명한다). 처음 한 번만 1·2 를 한다.

1. **업로드 키 만들기**(사용자, PC 에서 한 번). 저장소 폴더 밖(예: `문서\TT Wizard 서명\`)에서 cmd 로:
   ```
   "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -v -keystore upload-key.jks -storetype PKCS12 -keyalg RSA -keysize 2048 -validity 10000 -alias upload
   ```
   (Android Studio 가 없으면 JDK 의 `keytool`.) 비밀번호를 두 번 묻고, 이름·조직 같은 칸은 채우거나 비워 두고 마지막에 `y`. PKCS12 라 키 비밀번호도 같은 것이다.
   키 파일과 비밀번호는 따로 백업한다(USB·비밀번호 관리자). 잃어버리면 Play Console 에서 업로드 키 재설정을 요청해야 한다(며칠 걸린다).
   저장소에는 올리지 않는다(`.gitignore` 의 `*.jks`). 백엔드(Claude)는 키 파일·비밀번호를 받지도 넣지도 않는다.
2. **저장소 비밀값 넷**(사용자): GitHub 저장소 → Settings → Secrets and variables → Actions → New repository secret.
   - `TTW_KEYSTORE_BASE64`: 키 파일이 있는 폴더의 PowerShell 에서 `[Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD\upload-key.jks")) | Set-Clipboard` 한 뒤 붙여 넣는다
     (한 줄 글이어야 한다. `certutil -encode` 는 머리·꼬리 줄이 붙어 안 된다)
   - `TTW_KEYSTORE_PASSWORD`, `TTW_KEY_PASSWORD`: 1의 비밀번호(둘 다 같은 것), `TTW_KEY_ALIAS`: `upload`
   비밀값은 넣은 뒤 아무도(저장소 주인도) 다시 볼 수 없고 Actions 가 돌 때만 읽는다. 워크플로는 그것을 단계의 환경 변수로만 넘기고 로그에 찍지 않는다.
3. **빌드**: Actions → release → Run workflow. 끝나면 실행 화면 아래 **Artifacts > tt-wizard-android-release**(압축 안에 `app-release.aab`, 14일).
   요약(Summary)에 versionCode·versionName, 서명 확인, 업로드 인증서 지문(SHA-256)이 적힌다. 비밀값이 없으면 첫 단계에서 어느 것이 없는지 알리고 멈춘다.
4. **Play Console**: Test and release → Testing → 내부 테스트(테스터를 직접 고름, 심사 없이 바로) 또는 비공개 테스트 → Create new release → AAB 를 올린다.
   처음 올릴 때 Play 앱 서명(Google 이 앱 서명 키를 만들어 보관)을 쓴다(새 앱은 기본). 그 뒤 Protected with Play > Play Store protection > Manage Play app signing 에
   앱 서명 키 인증서와 업로드 키 인증서(3의 지문과 같아야 한다)의 SHA-256 이 나온다(11/4 기준. 예전 '앱 무결성' 화면에는 옮겼다는 안내만 있다).
5. **링크로 앱 열기**: `archi142857.github.io` 저장소의 `.well-known/assetlinks.json` 에 앱 서명 키 SHA-256(Play 로 깐 앱). 직접 깐 출시 빌드도 열리게 하려면 업로드 키 SHA-256 도
   (위 '시간표 링크로 앱 열기').

- versionCode = release 실행 번호 + 100(Play 는 올릴 때마다 커져야 한다. 올리지 않은 실행이 번호를 건너뛰어도 된다). 디버그·PC 빌드는 1. versionName 은 아래 '판'.
- 데모 빌드(update111: Run workflow 의 `demo` 로 날짜 막기를 연 AAB)는 update117 에서 뺐다. 날짜 막기가 11/15 에 다 열려(update115·116) 쓸 일이 없다(사용자 11/15).
- 디버그 APK(app 워크플로)는 안드로이드 기본 디버그 키로 서명돼 Play 에 올릴 수 없고, Play 로 받은 앱과 서명이 달라 서로 덮어 깔리지 않는다.
  비공개 테스트 앱을 깔기 전에 디버그 앱을 지워야 하고, 그러면 그 앱에 저장한 시간표가 없어진다(링크로 공유나 이미지로 저장해 두었다가 새 앱에 넣는다).
- 무엇을 바꾸면 다시 올리나: 앱 화면·기능(`web/` 의 화면 파일, 위젯·안드로이드 코드, 아이콘)은 앱 묶음에 들어가서 바뀌면 새 AAB 를 올려야 폰 앱에 들어간다.
  웹에서만 도는 것(카톡 인앱 브라우저 스크립트처럼 앱 안에서는 하는 일이 없는 것)과 과목 자료(JSON)는 푸시만 하면 된다. 고칠 때마다가 아니라 모아서 올린다.
  화면을 웹에서 받아 오게 하지 않는다(법무: 스토어 업데이트가 아닌 길로 앱을 바꾸지 않기, 아래 '앞으로 기능을 만들 때').

**올린 기록**

- 11/4 0시 43분: 내부 테스트 102 (0.10.0)(release 두 번째 실행, 새로 깔 때 8.74MB, 테스터는 사용자 한 명, 기기 종류는 기본값 휴대전화·태블릿·Chrome OS·Android XR).
  출시 노트(ko-KR)는 공유 폴더 인수인계 6-1. 검토 화면의 경고 둘(테스터 없음, 난독화 파일 없음: `minifyEnabled false` 라 올릴 파일이 없다)은 그대로.
- 11/4 2시 반 무렵: 내부 테스트 103 (0.10.1)(release 세 번째 실행, 102 를 바꿈). 오픈소스 라이선스의 Leaflet 고지문 고침(update92·ui104a)보다 앞에 만들어서
  그 화면의 Leaflet 칸은 고치지 않은 채다 → 0.10.2(update94)를 다음 release 실행으로 올린다(버전 코드는 실행 번호 + 100).
- 11/4 22시 57분: release 네 번째 실행(main c7646e5, update94)이 104 (0.10.2) AAB 를 만들었다(실행의 Artifacts, 14일). 내부 테스트에 올리는 것은 사용자.
- 11/11 15시 14분: 비공개 테스트 트랙 'Closed testing - Alpha' 에 104 (0.10.2)(내부 테스트에서 올림), 국가 대한민국만, 테스터 메일 목록 셋, 검토로 보냄
  (Managed publishing 꺼짐, 운영은 공유 폴더 `비공개_테스트_운영.md`). 광고 ID 신고는 '아니요'(광고·분석 SDK·`AD_ID` 권한 없음).
  → 0.10.3(update97)을 다음 release 실행(105 예정)으로 만들어 같은 트랙에 업데이트로 올린다.
- 11/15 14시 57분: release 다섯 번째 실행(main 9e27af8 = update116·프론트엔드 ui121b)이 105 (0.11.0) AAB(11MB)를 만들었다. 0.10.3 은 release 를 돌리지 않았다.
  Firestore 규칙(하나씩 읽기)은 14시 54분, OAuth 브랜딩 주소는 14시 57분에 백엔드가 콘솔에 넣었다(사용자 허락). 내부 테스트에 올리는 것은 사용자(파일이 커서).
- 11/15~16: release 여섯~아홉 번째 실행이 106(main 79e3822)·107(a4c5996, 앱 안 업데이트 update118)·108(9125e0b, 처음 안내·졸업 요건 체크박스)·109(f8398d6, 편람 알림 처음부터 켜기 update119)를
  만들었다. 넷 다 판 숫자는 0.11.0 이다. 11/16 Play Console 데이터 보안·콘텐츠 등급(백엔드)·앱 액세스(사용자, 심사용 계정)를 고쳤다.
- 11/16 16시 38분: release 열 번째 실행(main 6fce5bf)이 110 을 만들었다. 판을 올리기 전 커밋이라 0.11.0 이다(올리지 않는다).
  16시 59분: 열한 번째 실행(main 34feab1 = update122, 태그 `v0.12.0-alpha`)이 111 (0.12.0)을 만들었다. 출시 노트는 백엔드 채팅(11/16 16시 50분).
  같은 파일을 다시 올리면 Play 가 'Version code 111 has already been used' 라 한다: 다른 트랙에는 Promote release 나 Add from library 로 넣는다.
  → 교수 이름 고침(update123)을 0.12.1 로 올려 다음 release 실행(112 예정)으로 만든다(111 대신 올리거나 다음 업데이트로).
- 11/20 11시 32분: release 열두 번째 실행(main eff8a00 = update141)이 112 (0.12.1)을 만들었다. 0.12.0 뒤에 바뀐 것(교수 이름 고침, 졸업 요건 영역·외국어진행강좌·바뀐 과목,
  작년 편람으로 짜기, 친구 추가 QR 코드·여섯 자리 계정 번호, 친구 시간표는 친구 테마로 한 화면 등)을 다 담았다. 출시 노트(ko-KR 464자)는 백엔드 채팅(11/20 11시 50분 무렵),
  문서가 공유 폴더 `비공개_테스트_운영.md` 9절에 옮긴다. 비공개 테스트 트랙에 올리는 것은 사용자.
  → 다음 release 는 0.12.2(update142: 크리스마스 위젯 트리 칸 색 등)부터. 0.12.1 은 다시 쓰지 않는다.
- 113~117 을 올린 때는 공유 폴더 `비공개_테스트_운영.md` 9절에 있다. 12/15 20시 35분: release 열여덟 번째 실행(f532c21, 태그 `v0.12.6-alpha`)의 118 (0.12.6)을 비공개 테스트 검토에 보냈고,
  21시 11분에 테스터에게 나갔다. 12/16 22시 42분: 열아홉 번째 실행(bd8611b, 태그 `v1.0.0`)이 119 (1.0.0)을 만들었다. 비공개 테스트에만 23시 29분 무렵 검토로 보냈고 23시 57분에 테스터에게 나갔다.
  시간표가 사라지는 흠(update201)이 있어 프로덕션에는 올리지 않는다. 12/17 0시 8분: 스무 번째 실행(a768bd0, 태그 `v1.0.1`)의 120 (1.0.1)을 비공개 테스트 검토에 보냈고 0시 46분에 테스터에게 나갔다. 모두에게 여는 판은 이것부터다:
  1시 49분에 같은 빌드를 프로덕션 검토로 보냈고(나라는 대한민국만), 1시 59분에 통과해 2시에 모두에게 열렸다. 첫 공개 판이다.
  12/17 10시 50분: 스물한 번째 실행(8400887, 태그 `v1.0.2`)의 121 (1.0.2)을 비공개 테스트와 프로덕션의 검토에 같이 보냈고, 관리형 게시를 꺼 두어서 11시 0분에 통과하자마자 둘 다 나갔다.
  같은 검토에서 데이터 보안의 `연락처`도 바뀌었다(법무 12/17: 서버에 두는 친구, 친구 요청, 차단 목록. 수집, 공유 안 함, 선택, 앱 기능).
  12/18 3시 3분: 스물두 번째 실행(5f853b3, 태그 `v1.0.3`)의 122 (1.0.3)을 비공개 테스트와 프로덕션의 검토에 같이 보냈고, 3시 37분에 통과하자마자 둘 다 나갔다. 제때 알리기의 권한(`SCHEDULE_EXACT_ALARM`)을 따로 신고하는 칸은 나오지 않았다.
  12/24 6시 47분: 스물세 번째 실행(2082fab, 태그 `v1.0.4`)의 123 (1.0.4)을 7시 6분에 프로덕션(100%)의 검토에만 보냈고(비공개 테스트 트랙은 이날 멈춘다), 7시 25분에 통과해 모두에게 나갔다.
  12/26 4시 39분: 스물네 번째 실행(ad37432, 태그 `v1.0.5`)의 124 (1.0.5)을 5시 10분에 프로덕션(100%)의 검토에 보냈고, 5시 19분에 통과해 모두에게 나갔다.
  12/26 저녁: 스물다섯 번째 실행(689cce9, 태그 `v1.0.6`)의 125 (1.0.6)을 16시 5분에 프로덕션(100%)의 검토에 보냈고, 16시 13분에 통과해 모두에게 나갔다.
  12/26 밤: 스물여섯 번째 실행(ec2d079, 태그 `v1.0.7`)의 126 (1.0.7)을 19시 35분에 프로덕션(100%)의 검토에 보냈고(데이터 보안에 더한 `사진`도 같이), 20시 6분에 통과해 모두에게 나갔다.
  12/27 새벽: 스물일곱 번째 실행(656c950, 태그 `v1.0.8`)의 127 (1.0.8)을 2시 2분에 프로덕션(100%)의 검토에 보냈고, 2시 35분에 통과해 모두에게 나갔다. `classes*.dex` 는 더해서 9,396,400바이트다(2027년 2월 15일부터 10MB 를 넘으면 R8 로 줄여야 한다. 판마다 여기에 적는다).
  12/27 아침: 스물여덟 번째 실행(55c6c02, 태그 `v1.0.9`)의 128 (1.0.9)을 6시 42분에 프로덕션(100%)의 검토에 보냈고, 7시 1분에 통과해 모두에게 나갔다. `classes*.dex` 는 9,399,304바이트다.
  12/27 낮: 스물아홉 번째 실행(a17ec48, 태그 `v1.0.10`)의 129 (1.0.10)을 12시 21분에 프로덕션(100%)의 검토에 보냈고, 12시 41분에 통과해 모두에게 나갔다. `classes*.dex` 는 9,399,304바이트로 1.0.9 와 같다.
  12/28 새벽: 서른 번째 실행(411096e, 태그 `v1.0.11`)의 130 (1.0.11)을 4시 49분에 프로덕션(100%)의 검토에 보냈고, 4시 59분에 통과해 모두에게 나갔다. `classes*.dex` 는 9,399,304바이트로 1.0.10 과 같다.
  12/28 아침: 서른한 번째 실행(cc23079, 태그 `v1.0.12`)의 131 (1.0.12)을 6시 34분에 프로덕션(100%)의 검토에 보냈고, 7시 25분에 통과해 모두에게 나갔다. `classes*.dex` 는 9,399,304바이트로 1.0.11 과 같다.
  12/30 밤: 서른두 번째 실행(66b9b8b, 태그 `v1.0.13`)의 132 (1.0.13)을 22시 21분에 프로덕션(100%)의 검토에 보냈고, 23시 16분에 통과해 모두에게 나갔다. 앱 코드는 1.0.12 와 판 숫자만 달라 `classes*.dex` 는 재지 않았다.
  12/31 새벽: 서른세 번째 실행(c15816a, 태그 `v1.0.14`)의 133 (1.0.14)을 0시 35분에 프로덕션(100%)의 검토에 보냈고, 0시 51분에 통과해 모두에게 나갔다. 앱 코드는 1.0.13 과 판 숫자만 달라 `classes*.dex` 는 재지 않았다.
  12/31 낮: 서른네 번째 실행(90bc842, 태그 `v1.0.15`)의 134 (1.0.15)를 14시 17분에 프로덕션(100%)의 검토에 보냈고, 14시 45분에 통과해 모두에게 나갔다. 앱 코드는 1.0.14 와 판 숫자만 달라 `classes*.dex` 는 재지 않았다.
  1/2 새벽: 서른다섯 번째 실행(cbd124a, 태그 `v1.0.16`)의 135 (1.0.16)를 1시 23분에 프로덕션(100%)의 검토에 보냈고, 1시 52분에 통과해 모두에게 나갔다. 위젯 때문에 앱 코드도 바뀌었지만 `classes*.dex` 는 재지 않았다.
- 앱 서명 키(Google 이 만듦) SHA-256 `D0:52:8D:BB:0E:CC:D9:B7:CD:11:DE:3F:0B:69:D0:DF:06:34:C2:A4:58:76:0C:64:D6:AE:77:87:4A:48:4A:EF`,
  업로드 키 SHA-256 `7A:E8:89:11:2C:2E:34:18:1D:BF:2B:35:F5:62:53:A7:78:C2:D6:F0:27:5C:BE:56:4D:3D:D7:2E:DA:E3:9A:47`(release 요약과 같다). 둘 다 공개해도 되는 값이다.
- Play 자동 보호(Automatic protection, Protected with Play 맨 위)가 처음부터 켜져 있다: Play 가 내보내는 APK 에 실행 때 설치 출처 검사를 넣어
  Play 밖에서 깐 사본에 'Google Play 에서 받으라'는 창을 띄우고, 고친 APK 를 앱 서명 키로 다시 서명한다(내부·비공개·공개 테스트·프로덕션. 디버그 APK·직접 깐 출시 빌드에는 없다).
  법무 11/4: 자동 보호는 켜 둔다(설치 확인·변조 검사는 기기의 Play 스토어가 기기 안에서 한다, 오픈소스 라이선스에도 안 걸림).
  도움말(answer/10183279)에는 'Share app telemetry with Google'(익명 실행 환경·성능 정보) 스위치가 있고 법무는 끄라고 했다(켜면 앱 안 코드가 Google 목적으로 실행 환경 자료를 보내
  처리방침 '앱이 보내는 것 없음'·데이터 보안 '수집 없음'과 맞추는 일이 생김). 그런데 11/7 사용자 캡처에서 우리 앱의 Automatic protection settings 에는
  Installer check(켜짐)·Manage store listing 만 있고 이 스위치가 없다. 도움말은 텔레메트리를 anti-tamper 보호를 낫게 하는 데 쓴다고 하고, anti-tamper 는 일부 Play 파트너만
  받는다(월 소비자 지출 2만 5천 달러 이상 등). 그래서 끌 것이 없다. 법무 11/7: 맞다, 설치 확인은 기기의 Play 와 하는 확인이라 우리 앱이 보내는 것이 없어
  처리방침·데이터 보안은 그대로다. 나중에 스위치가 생기면 그때 끈다.
- 첫 심사 전에는 Play 스토어에 임시 이름(패키지 이름 + `(unreviewed)`)과 기본 아이콘, `Rated for 17+`(한국의 일반 앱 등급 3+·7+·12+·16+·19+ 에 없는 값)가 보인다.
  깔린 앱은 TT Wizard 이름·아이콘이다. 카테고리는 콘솔에 `생산성`(Productivity).

### TestFlight 에 올리기 (iOS, update207)

Mac 없이 올린다. `ios-release` 워크플로(`.github/workflows/ios-release.yml`, Actions 화면 → ios-release → Run workflow, 브랜치는 main, `mac` 은 그대로)가 GitHub 의 맥 실행기에서 짓고,
배포 인증서는 애플 서버에만 있다(클라우드 서명). 처음 한 번만 1~3 을 한다.

**지도 자료는 앱에 넣지 않는다**(update213, 법무 12/17). 바탕 지도(`data/basemap.json`)와 건물 사이 길(`data/routes.json`)은 수치지형도로 만든 것이라, 앱에 든 채로 애플에 올리면 국외반출이다(TestFlight 도).
그래서 아이폰 앱은 `build_app.py --no-map` 으로 짓고, 앱이 켤 때마다 우리 사이트에서 받는다(`native.js` `fetchMap`). 3초 안에 안 오면 지난번에 받아 둔 것을 쓰고, 처음이라 그것도 없으면 연결될 때까지 기다린다.
그동안에도 앱은 열리고 나머지는 다 된다. 지도에는 핀과 곧은 선만 보이고, 동선 지도 위젯은 받은 다음에 그린다. 사이트의 지도가 바뀌면 화면도 위젯 그림도 새 지도로 바뀐다.
묶음에 둘 가운데 하나라도 들어 있으면 `scripts/ios_export.sh` 가 애플에 보내기 전에 멈춘다. 이렇게 하면 지도 서류를 보기 전에도 TestFlight 와 App Store 에 낼 수 있고,
국외반출 허가에 애플이 드는 것을 법무가 본 다음에는 앱에 넣어도 된다.
처리방침 제7조와 제8조에 애플이 든 판도 시행되고 있어야 한다(앱에 교수 이름이 들어 있어서 애플이 Google Play 처럼 자료를 맡는 곳이 된다, 법무 12/17). 사용자 혼자 까는 시험판만 앞서 올리는 것은
위험이 낮다고 봤고, 다른 사람이 받기(외부 테스터, 심사, 출시) 전에는 꼭이다.

1. **App Store Connect API 키**(사용자): App Store Connect → Users and Access → Integrations → App Store Connect API → Team Keys 에서 Access `Admin` 으로 만든다.
   애플 서버의 배포 서명은 다른 권한의 키로는 쓸 수 없다. `.p8` 파일은 한 번만 받을 수 있다. 저장소에 올리지 않고(`.gitignore` 의 `*.p8`), 백엔드는 받지도 넣지도 않는다.
2. **GitHub 환경 `app-store`**(사용자): 저장소 → Settings → Environments. 배포 브랜치를 `main` 하나로 좁히고, 환경 비밀값 셋을 넣는다: `ASC_KEY_ID`(Key ID),
   `ASC_ISSUER_ID`(Issuer ID), `ASC_KEY_P8`(키 파일의 글 전부). 저장소 비밀값이 아니라 환경 비밀값이어야 다른 워크플로와 브랜치가 읽지 못한다.
   승인할 사람(Required reviewers)은 켜지 않는다: 환경을 쓰는 작업이 둘이라 한 번 돌릴 때 두 번 묻는다.
3. **앱 아이디의 기능**(사용자, 애플 개발자 사이트 → Certificates, Identifiers & Profiles → Identifiers): 앱 `com.ttwizard.app` 에 Associated Domains 와 Sign In with Apple. 나이대를 묻는 판(update285)부터는 Declared Age Range 도.
   위젯을 넣은 판부터는 App Group `group.com.ttwizard.app` 을 만들어 앱과 위젯 `com.ttwizard.app.widgets` 둘에 건다.
   꺼져 있으면 아래 4 의 'Sign and look inside' 가 어느 권한이 빠졌는지 알리고 멈춘다.
4. **돌리기**: 작업이 셋이다. `lock`(열쇠가 있는 환경)이 비밀값이 다 있는지 보고 앱 묶음을 잠글 자물쇠를 만든다.
   `build`(열쇠 없음)가 화면을 묶고 서명 없이 앱 묶음을 만든 뒤 들어갈 권한만 임시 서명으로 적고(`scripts/ios_archive.sh`. 까닭은 그 파일 머리에), 잠가서 산출물로 넘긴다.
   `testflight`(열쇠가 있는 환경)가 그 묶음을 열어 배포 서명으로 한 번 내보내 권한과 판을 확인하고(`scripts/ios_export.sh export`), 맞으면 App Store Connect 에 올린다(`upload`).
   열쇠가 있는 작업은 npm 꾸러미를 돌리지 않는다. 맥에서 도는 일이 둘(`build`, `testflight`) 이어지니, 맥을 못 받아 취소되면 `mac` 을 다른 쪽으로 골라 새로 돌린다.
   - **묶음을 잠그는 까닭**(`scripts/ios_lock.sh`): 공개 저장소의 산출물은 GitHub 에 로그인한 사람이면 누구나 받는다. 애플 개발자 약관 7.6 은 앱을 스토어와 TestFlight 말고 다른 길로
     남이 받게 두지 말라고 한다(법무 12/17). 그래서 API 키의 공개키로 잠그고, 그 키가 있는 `testflight` 만 연다. 비밀값은 더 만들지 않는다. 앱 묶음을 잠그지 않고 산출물로 올리지 않는다.
5. 몇 분 뒤 App Store Connect 의 TestFlight 에 나온다. 내부 테스트는 App Store Connect 에 등록된 사람만, 심사 없이 바로 깐다. 판마다 90일 동안 쓴다.

- 빌드 번호(`CFBundleVersion`) = ios-release 실행 번호 + 100. 안드로이드 versionCode 와 셈은 같고 번호는 따로 간다. 판은 `MARKETING_VERSION`.
  같은 번호를 두 번 올릴 수 없으니, 올린 뒤에 깨진 실행은 다시 돌리지(Re-run) 말고 새로 돌린다(Run workflow).
- 수출 규정 물음은 `Info.plist` 의 `ITSAppUsesNonExemptEncryption = false` 로 건너뛴다.

### PC (Windows, 안드로이드)

Android Studio Otter(2025.2.1) 이상을 깐다(JDK 21 이 함께 온다). Node 22 이상.

```
cd /d "D:\프로젝트 폴더\코딩\TT Wizard\tt-wizard"
.venv\Scripts\python scripts\export_web.py
cd app
npm ci
cd ..
.venv\Scripts\python scripts\build_app.py
cd app
npx cap sync android
npx cap open android
```

Android Studio 에서 폰을 USB 로 잇고(개발자 옵션 > USB 디버깅) Run. 웹 화면(`web/`)을 고친 뒤에는 `build_app.py` 와 `npx cap sync` 를 다시 돌린다.

### Mac (iOS)

Xcode 26 이상. 위와 같고 마지막 두 줄만 `npx cap sync ios`, `npx cap open ios`. Signing & Capabilities 에서 팀을 고른다.

## 앱 연결 스크립트 (`app/src/native.js`)

`build_app.py` 가 `index.html` `<head>` 끝에 넣어 `app.js`(모듈)보다 먼저 돈다. 웹·PWA 에서는 바로 끝난다(Capacitor 가 없으면).

- **자료**: `data/*.json` 을 웹 서버(`https://archi142857.github.io/tt-wizard/`)에서 네이티브 HTTP(CapacitorHttp, 웹뷰 CORS 를 타지 않음)로 받는다.
  3초 안에 안 오면 지난번에 받아 둔 것(IndexedDB), 그것도 없으면 앱에 넣은 스냅샷을 쓴다. 늦게 온 응답은 저장해 다음 실행에 쓴다.
  받아 둔 것은 앱 빌드(`BUILD`)마다 따로 두므로 앱을 새로 내면 새 스냅샷이 옛 저장본보다 먼저다. 웹 서비스 워커(네트워크 먼저, 3초)와 같은 방식이다.
- **자료 모양은 이미 낸 앱과 맞아야 한다.** 앱은 화면 코드를 품고 있고 자료만 새로 받으므로, `export_web.py` 의 JSON 은
  칸을 더하기만 하고 빼거나 뜻을 바꾸지 않는다. 꼭 바꿔야 하면 새 주소(예: `.../app-data/v2/`)에 내고 앱의 `REMOTE` 를 바꿔 새 판을 낸다.
- **안드로이드 뒤로 가기**: 열린 시트(`<dialog>`)를 닫고(`cancel` 이벤트, 화면이 막으면 그대로), 아니면 이전 화면(웹 방문 기록),
  첫 화면이면 앱을 내린다(`minimizeApp`, 다시 열면 그대로). iOS 는 가장자리 스와이프로 뒤로(`MainViewController`).
- `<html data-platform="android|ios">` 를 붙인다. `window.TTW_APP` 에 빌드·주소·플랫폼.
- **안드로이드 상태 바 글자색**: 기본은 기기 테마를 따른다(`capacitor.config.json` 의 `SystemBars.style: "DEFAULT"`). 그런데 SystemBars 플러그인(8.5.2)은
  `DEFAULT` 를 받은 순간의 기기 테마로 바꿔 기억하고 기기 설정이 바뀔 때 그 값을 다시 입혀서, 앱을 켜 둔 채 기기가 다크로 바뀌면 화면은 어두워지는데
  시계·아이콘이 어두운 글자로 남는다. 그래서 기기 테마가 바뀔 때(`prefers-color-scheme`)와 앱으로 돌아올 때 `DEFAULT` 를 다시 요청한다.
  이벤트 테마가 켜져 있으면(`<html data-theme>`) 화면이 정한 글자색(`app.js` `applyTheme` 의 `setStyle("DARK")`)을 건드리지 않는다. iOS 는 스스로 따라간다.
- **안드로이드 키보드 자리 색**: 키보드가 올라오는 동안 그 자리에는 앱 창의 바탕이, 내려가는 동안에는 페이지 맨 뒤 바탕(`html`)이 보인다. 앞의 것은 시작 화면 색(`launch_background`), 뒤의 것은
  아래 탭 막대 색이라 크리스마스 테마에서는 키보드 자리만 밝게 덮였다(12/16 사용자). 창은 화면이 `TTW_APP.setBackdrop('#RRGGBB')` 로 지금 바탕색(폰에서 바닥 시트가 열려 있으면 시트 색)을
  알리면 `ShellPlugin.setBackdrop` 이 그 색으로 칠한다(페이지를 그리기 전에 보이는 웹뷰 바탕도 같이). 페이지는 `web/style.css` 가 입력하는 동안(`body.is-typing`) `html` 을 바탕색으로 둔다.
  SystemBars 는 `setStyle` 마다, 기기 설정이 바뀔 때마다 창 바탕을 시작 화면 색으로 되돌린다. 그래서 화면은 늘 `setStyle` 뒤에 부르고, 플러그인은 설정이 바뀌면 다시 칠한다.
- **기기 브라우저로 여는 링크**(10/5, 디자인 규칙 '강의평'): 화면은 바깥 링크(`<a target="_blank">`)를 앱 안 브라우저로 여는데, iOS 인앱 Safari 는
  Safari 의 로그인을 이어받지 않는다. 로그인해야 보이는 에브리타임 강의평은 거기서 열면 다시 로그인해야 해서 기기의 기본 브라우저로 보낸다.
  대상은 주소의 호스트가 `everytime.kr`(하위 주소 포함)이거나 화면이 `data-browser="system"` 을 붙인 http(s) 링크다.
  `native.js` 가 문서의 `click` 을 capture 단계에서 먼저 받아 전파만 끊고 기본 동작은 둔다. 웹뷰가 앱 밖 주소로 가려 하면 Capacitor 가 기기에 넘긴다
  (안드로이드 `Bridge.launchIntent` 의 `ACTION_VIEW`, iOS `WebViewDelegationHandler` 의 `UIApplication.open`. 8.5.2 소스로 확인). 그 주소를 맡은 앱이 기기에 있으면
  그 앱이 열릴 수 있다. `capacitor.config.json` 의 `server.allowNavigation` 에 그 호스트를 넣으면 웹뷰 안에서 열리게 되니 넣지 않는다.
- **앱으로 연 주소**(10/30, 아래 '시간표 링크로 앱 열기'): `TTW_APP.launchUrl` 은 켤 때 연 주소(글)나 `null` 로 풀리는 Promise(`App.getLaunchUrl`),
  켜 둔 동안 링크로 다시 열리면 `window` 에 `ttw:open-url` 이벤트(`detail.url`, `App` 의 `appUrlOpen`). 켤 때의 주소는 둘로 다 온다
  (안드로이드 `BridgeActivity.load` 가 켤 때의 intent 를 `onNewIntent` 로 한 번 더 넘긴다). 화면은 같은 링크를 10초 안에 두 번 넣지 않는다.
  `appUrlOpen` 은 `DOMContentLoaded` 부터 듣는다(update208, 아래 '시스템이 정리한 앱').
- **링크 공유·앱 설정**(10/30): `TTW_APP.shareLink({url, title})` 는 공유 시트로 주소를 보낸다(안드로이드 웹뷰에는 `navigator.share` 가 없다.
  안드로이드 `ACTION_SEND` `text/plain`·`EXTRA_TEXT`, 선택 창 제목 `title`. iOS `UIActivityViewController` 에 URL). `TTW_APP.openSettings()` 는 이 앱의 설정 화면
  (안드로이드 앱 정보 `ACTION_APPLICATION_DETAILS_SETTINGS`, iOS 설정 앱). 플러그인이 없는 옛 앱에는 두 함수가 없고, 메서드가 없으면 `UNSUPPORTED` 로 거절한다.
- **바로 보내기**(update80, 안드로이드. 아래 '공유 카드의 바로 보내기'): `TTW_APP.shareTargets()` 는 이 폰에서 바로 보낼 수 있는 곳
  `[{id, app, icon, text, image}]`(거절하지 않는다, 못 물으면 `[]`), `TTW_APP.shareTo({target, text})`·`({target, bytes, name})` 는 링크·시간표 이미지를 그 앱의
  공유 화면으로 바로 넘긴다. iOS·옛 앱에는 두 함수가 없다.
- **앱 안 업데이트**(update118, 안드로이드. 아래 '앱 안 업데이트'): 새 판을 묻는 것은 화면의 우리 팝업이다(update154, 상태의 `ask`). 화면은 `TTW_APP.appUpdate`
  (`state()`·`last`·`shown()`·`later()`·`openStore()`·`start()`·`complete()`)와 `window` 의 `ttw:app-update` 이벤트로 팝업과 받은 뒤의 '다시 시작'을 둔다. iOS·옛 앱에는 없다.

화면 쪽(`web/js/app.js`, 프론트엔드)은 `window.Capacitor` 가 있으면 셸을 `ios` 로 판별해 서비스 워커·설치 안내·새 버전 알림을 끄고,
외부 링크는 Capacitor Browser(안드로이드는 Custom Tab, iOS 는 인앱 Safari), 완료 때 햅틱을 쓴다. 에브리타임으로 나가는 `강의평`만
기기의 기본 브라우저로 간다(위 '기기 브라우저로 여는 링크'. `native.js` 가 맡아서 `app.js` 는 여느 바깥 링크처럼 두면 된다). 안드로이드도 Capacitor 가 되면서
`ios` 라는 이름이 맞지 않아 프론트엔드에 플랫폼별로 나눠 달라고 요청했다(공유 폴더 `요청_프론트엔드.md`).

## 앱에서만 다른 것

| 항목 | 어디서 |
| --- | --- |
| 글꼴 Pretendard 내장(웹은 CDN) | `build_app.py` 가 `node_modules/pretendard` 의 가변 동적 서브셋(CSS + woff2 92개, 3 MB)과 OFL 라이선스를 넣고 `<link>` 를 바꾼다 |
| 시작 화면: bg 단색(라이트 `#EEF0FF`, 다크 `#16171B`), 로고 없음 | 안드로이드 `values(-night)/colors.xml` `launch_background`·`styles.xml`(12 이상은 시스템 스플래시 = 아이콘 + 바탕색), iOS `LaunchScreen.storyboard` + 색 에셋 `LaunchBackground` |
| 첫 화면 전 흰 화면 번쩍임 막기 | 웹뷰 바탕을 같은 색으로: `AppActivity.java`, iOS `MainViewController`(`SceneDelegate.swift`) |
| 기기 글자 크기(안드로이드, update194) | 웹뷰의 글자 확대는 100% 로 묶고(`ShellPlugin.load` 의 `setTextZoom(100)`: 확대가 시간표 이미지와 로드맵 이미지의 글자까지 키워 글이 칸을 넘었다), 배율은 `window.TTWDevice.fontScale()` 로 넘겨 `native.js` 가 첫 화면 전에 `html` 글자 크기를 `px` 로 넣는다(화면 글자는 모두 `rem`). 둘은 늘 같이 있어야 한다: 묶기만 하면 글자를 키운 사람의 화면 글자가 작아진다. 글자 크기를 바꾸면 액티비티가 새로 만들어져 다시 읽는다(`configChanges` 에 `fontScale` 을 넣지 않는다) |
| 시스템 바·안전 영역 | Capacitor 8 SystemBars(`insetsHandling: css`): 안드로이드 15 의 edge-to-edge 에서 `env(safe-area-inset-*)` 가 맞게 나온다. 옛 웹뷰(140 미만)는 `--safe-area-inset-*` 변수로 준다. `initialViewportFitValueHint: cover`(update255, QA 12/26)는 페이지가 뜨기 전에 쓰는 값이다: 없으면 SystemBars 가 페이지의 `viewport-fit=cover` 를 읽을 때까지 안전 영역 안에 그려서, 앱을 켜는 순간 화면 전체가 24px 내려앉았다. 뜬 뒤에는 늘 페이지의 값을 쓴다 |
| 예측 뒤로 가기(안드로이드 13+) | `AndroidManifest.xml` `enableOnBackInvokedCallback` |
| 지도 바탕 | 타일을 쓰지 않고 우리 자료(`data/basemap.json`)로 그린다(10/1, `docs/basemap.md`). 앱은 앱에 넣은 것만 쓴다(`native.js` `BUNDLED_ONLY`. 아이폰 앱은 웹에서 받는다, update213). OSM 타일용 User-Agent 꼬리표(`appendUserAgent`)는 뗐다 |
| iOS 개인정보 매니페스트 | 앱과 위젯에 하나씩(`App/PrivacyInfo.xcprivacy`, `Widgets/PrivacyInfo.xcprivacy`). 둘 다 추적 없음. 앱은 UserDefaults `CA92.1`(폰 알림 설정)과 모으는 것 일곱(법무 12/17, 12/26): 로그인한 사람의 이메일(Google 계정만), 사용자 ID, 연락처(애플의 정의로 친구 목록), 기타 사용자 콘텐츠, 그리고 사람과 이어지지 않는 고객 지원(의견 보내기의 글), 사진 또는 비디오(의견에 붙인 이미지, update257), 기타 진단 데이터(의견에 붙는 앱 판과 기기 정보). 위젯은 아무것도 모으지 않는다. App Store 의 앱 개인정보 답과 같아야 한다 |
| iOS 수출 규정 질문 생략 | `Info.plist` `ITSAppUsesNonExemptEncryption = false`(HTTPS 만 쓴다) |
| 한국어 시스템 문구(인앱 Safari 의 '완료' 등) | `CFBundleDevelopmentRegion = ko` |

## 권한·기기 백업·오픈소스 고지 (10/22, 법무 검토의 질문)

- **권한**: 앱 매니페스트는 `INTERNET`, `ACCESS_NETWORK_STATE`(update194: 인터넷이 연결됐는지 보는 것. 없으면 웹뷰의 `navigator.onLine` 이 늘 참이라 `오프라인` 표시가 안 뜬다.
  설치할 때 주는 일반 권한이라 묻지 않고, 연결 상태를 밖으로 보내지 않는다. 법무 12/15), `WRITE_EXTERNAL_STORAGE`(`maxSdkVersion="28"`: 안드로이드 9 이하에서 시간표 이미지를 사진에 저장할 때만 묻는다, 10/30.
  10 이상 기기에는 이 권한이 아예 없다)다. iOS 는 사진 추가 권한(`NSPhotoLibraryAddUsageDescription`, 저장할 때만 묻는다)과 알림(update207, 아래 '폰 알림 (iOS)')이다. 사진은 거절해도 공유 시트로는 내보낼 수 있다.
  홈 화면 위젯(10/30)은 권한을 더하지 않는다(부정확 알람만 쓴다. 아래 '홈 화면 위젯').
  병합 매니페스트에는 플러그인과 라이브러리가 더한 것이 들어간다. 소스로 보면
  `VIBRATE`(@capacitor/haptics, 설치할 때 주는 보통 권한)와 AndroidX core 가 앱 안에서만 쓰려고 만드는 서명 권한
  `com.ttwizard.app.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` 이고, 위치·카메라처럼 묻는 권한은 없다(묻는 것은 위의 9 이하 저장소 하나).
  폰 알림이 `POST_NOTIFICATIONS`(update109, 안드로이드 13 이상, 묻는 때는 아래 '폰 알림')와 `RECEIVE_BOOT_COMPLETED`(update208: 폰을 켰을 때 알람을 다시 거는 것.
  설치할 때 주는 일반 권한이라 묻지 않는다), `SCHEDULE_EXACT_ALARM`(update212: 수업 알림을 제때 울리는 것. 묻는 창이 없고 쓰는 사람이 폰 설정의 '알람 및 리마인더'에서 켜고 끈다)을 더했다. 앱 안 구글 로그인(update111, `AuthPlugin`)은 권한을 더하지 않는다:
  Credential Manager 가 들여오는 지문 라이브러리의 `USE_BIOMETRIC`·`USE_FINGERPRINT` 는 매니페스트에서 `tools:node="remove"` 로 뺐다(11/14 로컬 빌드의 aapt2 로 확인).
  앱 안 업데이트(update118, `UpdatePlugin`)도 권한을 더하지 않는다: Play 라이브러리가 Play 창을 띄우는 투명 화면(`PlayCoreDialogWrapperActivity`, 밖에서 못 연다) 하나를 더한다(11/15 aapt2).
  팝업의 [업데이트](update154 `openStore`)는 Play 스토어 앱을 패키지로 바로 열고 없으면 웹 주소로 연다(찾아보지 않으니 `<queries>` 도 필요 없다).
  @capacitor/browser 는 권한이 아니라 Custom Tab 을 찾는 `<queries>` 를 더한다. 앱 매니페스트도 바로 보내기(update80)용 `<queries>` 를 둔다:
  카카오톡(`com.kakao.talk`)·인스타그램(`com.instagram.android`) 패키지와 `smsto:` 를 받는 문자 앱. 권한이 아니고 묻지도 않으며, 모든 앱을 보는
  `QUERY_ALL_PACKAGES` 는 쓰지 않는다(Play 의 패키지 공개 범위 정책에서 따로 신고할 것이 없는 길). 빌드한 APK 의 실제 목록은 `app` 워크플로 실행 화면의
  요약(Summary)에 적힌다(`aapt2 dump permissions`. 앱에 들어가는 라이브러리 목록도 같이).
- **기기 백업**: `android:allowBackup="true"` 를 둔다. 안드로이드 자동 백업(Google 계정)과 새 폰으로 옮기기에 앱 자료(웹뷰의 localStorage·IndexedDB,
  아이폰은 그 사본 파일도)가 들어가서, 담은 과목·저장한 시간표·출발 지점이 새 폰에서 이어질 수 있다. 백업은 사용자의 계정에 있고 개발자는 볼 수 없다.
  끄면 새 폰에서 처음부터다(안드로이드 12 이상은 끄더라도 기기끼리 옮기기는 된다). iOS 도 앱 자료가 iCloud·기기 백업에 들어간다.
  받아 둔 편람 JSON(IndexedDB, 많아야 10 MB 남짓)도 같이 들어가지만 앱 빌드가 다르면 쓰지 않는다. 안드로이드 백업 한도(앱마다 25 MB) 안이다.
  처리방침에 적을 사실: '기기 백업을 켜 두었다면 앱에 저장한 내용이 그 기기 백업(Google 계정·iCloud)에 함께 들어갈 수 있어요. 개발자는 볼 수 없어요.'
  - 다시 깐 폰(update167): 지웠다 다시 깔면 자동 백업이 웹뷰 기록을 되살려 화면이 '처음 켠 기기'(app.js FRESH)로 보지 못해 처음 안내를 건너뛰고, 되살린 기록으로
    테마 팝업 같은 것이 먼저 떴다(사용자 12/2). 그래서 앱 연결에 `TTW_APP.firstRun`(Promise → true | false)을 둔다: `ShellPlugin.java` 의 `launch` 가 백업에 안 들어가는
    자리(`getNoBackupFilesDir()/launched`)에 표시를 두고, 표시가 없고 처음 깐 때와 마지막 업데이트가 같으면 첫 실행이다(업데이트한 사람은 false). 같은 프로세스 안에서는
    같은 답이라 되살린 기록으로 화면을 다시 열어도(reload) 첫 실행이다. iOS, 이 메서드가 없는 옛 앱, 못 물으면 false. 화면은 FRESH 나 firstRun 이면 처음 화면부터(프론트엔드).
    처음 깐 사람으로 켜 보는 시뮬레이션(내 기록을 건드리지 않음)은 웹 개발자 메뉴(프론트엔드 dev.js). 앱에서 진짜로 해 보려면 앱 정보 > 저장공간 > 데이터 삭제(기기 기록이 지워짐).
- **오픈소스 고지**: 앱에만 들어가는 다른 사람 코드의 고지문은 저장소 `licenses/` 에 두고 `build_app.py` 가 앱 묶음의 `licenses/` 로 넣는다:
  `capacitor.txt`(MIT, 그 안의 Apache-2.0·BSD·MIT 파일), `androidx.txt`(Apache-2.0), `cordova.txt`(Apache-2.0 와 NOTICE),
  `google.txt`(앱 안 구글 로그인 update111 의 Google Play 서비스·Google ID: Android SDK 라이선스, 앱 안 업데이트 update118 의 Google Play 앱 내 업데이트:
  Play Core SDK 이용 약관, 그리고 그 안에 든 오픈소스 고지문. `scripts/google_notices.py` 로 만든다).
  웹에도 쓰는 `snutt.txt`·`pretendard.txt`(SIL OFL 1.1)·`fredoka.txt`(로고 글꼴, OFL)와 지도 자료의 `odbl.txt`(OSM, ODbL 1.0 원문)·`kogl-type1.txt`(수치지형도 출처 표시와
  공공누리 제1유형 조건 요약·원문 링크, 법무 문안)는 `web/licenses/` 에 있어 웹은 그대로, 앱은 `web/` 을 옮길 때 같은 `licenses/` 로 들어간다(10/22·23).
  Apache-2.0 전문은 앞의 세 파일 끝에 각각 넣었다(파일 하나만 읽어도 되게. 10/22 밤부터 화면은 고지문 전문을 차례로 다 보여서 세 번 나온다).
  지도(Leaflet)는 `web/licenses/leaflet.txt`(`vendor/leaflet/LICENSE` 와 같은 글, update92), 앱 글꼴 파일 옆에는 `vendor/pretendard/LICENSE.txt` 도 있다. 화면(정보 > 오픈소스 라이선스)이 `licenses/` 파일들을 읽는다.
  화면이 읽는 파일은 이름 끝에 확장자가 있어야 한다: 앱 안 서버는 마지막 조각에 '.' 이 없는 주소에 `index.html` 을 준다(Capacitor 8.5.2 안드로이드
  `WebViewLocalServer` 의 html5mode, iOS `Router` 도 확장자가 없으면 `index.html`). 그래서 11/4 사용자 폰(0.10.0)의 Leaflet 칸에 고지문 대신 `index.html` 소스가 보였다
  (웹은 파일을 그대로 줘서 괜찮았다). update92 가 `web/licenses/leaflet.txt` 를 넣고, 프론트엔드 ui104a 가 그 줄의 파일을 바꾸고 HTML(content-type `text/html`,
  또는 몸이 `<!doctype html`·`<html` 로 시작)이 오면 고지문으로 쓰지 않고 원문 링크로 바꾼다(11/4). 화면이 읽는 고지문 주소의 확장자는 `tests/test_app.py` 가 본다(update93).

## 시간표 이미지 (공유·저장, 10/23)

사용자 10/23 "시간표 이미지로 내보내는 기능". 그림에 시간표 자료를 넣는 것은 `web/js/timetables.js`(`docs/timetables.md` '이미지 파일에 담기'),
앱에서 나누고 저장하는 것은 이 앱 안의 플러그인 `TTWImage`(안드로이드 `app/android/app/src/main/java/com/ttwizard/app/ImagePlugin.java`, iOS `app/ios/App/App/ImagePlugin.swift`).
화면은 `native.js` 의 `TTW_APP.shareImage({bytes, name, title})`·`TTW_APP.saveImage({bytes, name})` 를 부른다. 그림은 PNG 다. 시간표 이미지는 1080×1920(100~250 KB), 로드맵 이미지는 2880×2160(500 KB 남짓)이고, 알파 채널이 있지만 투명한 점은 없다.
메뉴에 줄을 둘지는 `TTW_APP.canSaveImage`(사진에 저장되는 기기)·`TTW_APP.canShareImage`(공유 시트) 로 본다(디자인 10/23).
캘린더 파일(update102·104, `docs/calendar.md`)은 같은 플러그인의 `TTW_APP.shareFile`(기기 공유 창. iOS 는 update207 부터)·`TTW_APP.saveFile`(기기 다운로드, `canSaveFile`: 안드로이드 10 이상)과
TTWShare 의 `TTW_APP.calendarApps`·`openCalendar`(.ics 를 여는 앱 셋까지, 그 앱으로 열기)로 넘긴다. 받는 mime 은 text/calendar 하나다.
아이폰의 `calendarApps` 는 늘 캘린더 하나고(update215), `openCalendar` 는 앱 안 Safari 로 파일을 열어 거기서 뜨는 창으로 넣는다(`CalendarPage.swift`, `docs/calendar.md` 3절).
`native.js` 가 켤 때 플러그인의 `info` 에 한 번 묻고 답이 오면 `true` 가 된다(처음엔 `false`, 보통 몇 ms 안). 기다려야 하면 `await TTW_APP.imageInfo`(`{save, share}`).
10/30 부터 모든 기기가 저장한다(디자인 79판 '모든 기기에 둔다', 사용자 "어느 플랫폼에서나 항상 같은 이미지"). 옛 앱(플러그인이 없는 iOS 판)은 둘 다 `false` 이고, 웹에는 `TTW_APP` 이 없다(웹은 내려받기).

- **공유**: 앱 캐시(안드로이드 `cache/share/`, iOS `tmp/share/`. 지난번 것은 지운다)에 쓰고 공유 시트에 넘긴다(안드로이드는 템플릿에 있던 `FileProvider`
  `${applicationId}.fileprovider`, iOS 는 `UIActivityViewController` 에 파일 주소). 권한이 없다.
- **저장**(`Pictures/TT Wizard`, iOS 는 사진 앱): 안드로이드 10(API 29) 이상은 `MediaStore` 에 제 파일을 더한다(권한 없음, 이름이 겹치면 MediaStore 가 번호를 붙인다).
  9 이하는 처음 저장할 때 저장소 쓰기 권한(`WRITE_EXTERNAL_STORAGE`, 매니페스트 `maxSdkVersion="28"`)을 묻고 파일로 쓴 뒤 미디어 스캔을 건다(이름이 겹치면 ` (2)`부터).
  iOS 는 사진 추가 전용 권한(`PHPhotoLibrary` `.addOnly`, 목적 문구 `시간표와 로드맵 이미지를 사진에 저장할 때 필요해요.`)을 묻고 `PHAssetCreationRequest` 에 받은 바이트를 그대로 넣는다.
- **고르기**(아이폰, update257): 화면은 웹과 같은 `<input type="file" accept="image/…">` 을 누르고, `native.js` 가 그것을 받아 앱의 고르기(`ImagePlugin.swift` 의 `pick`)를 띄운 뒤 고른 것을 그 칸에 넣어 `change` 를 보낸다.
  웹뷰의 고르기(WebKit 의 `WKFileUploadPanel`)는 무엇을 받는 칸이든 카메라가 있는 폰에서 `사진 찍기`를 같이 보이고, 앱에 카메라 권한 글(`NSCameraUsageDescription`)이 없어서 누르면 앱이 꺼진다. 첫 아이폰 판(1.0.3)이 그렇다.
  권한 글을 넣지 않은 까닭: 카메라를 쓸 일이 없고, 넣으면 처리방침의 권한 절이 바뀐다(법무 12/26).
  - `accept="image/png"`(시간표 이미지): PNG 안의 시간표 자료를 읽으니 파일 그대로 하나. 작은 창에서 `사진 보관함`과 `파일 선택` 가운데 고른다(메신저는 사진으로 보낸 그림을 다시 압축해서, 파일로 받은 것은 파일 앱에 있다).
  - 그 밖의 `image/…`(의견 보내기의 이미지, `docs/feedback.md` 2-4절): 바로 사진 보관함. 긴 쪽 8,192, 모두 4백만 픽셀 안으로 새로 그린 JPEG 라 위치와 찍은 때가 없다(`PickedImage.swift`). `multiple` 이면 `data-limit`(없으면 3)장까지다.
  - 사진 보관함은 시스템이 띄우는 `PHPicker` 라 고른 것만 받고 사진 접근 권한을 묻지 않는다. 그냥 닫으면 아무 일도 없고, 읽지 못한 사진은 빈 파일로 넣어 화면이 못 여는 파일로 다룬다.
  - 누르는 칸은 문서 안에 있어야 한다(코드로 만들어 붙이지 않은 칸은 `native.js` 가 보지 못한다). `tests/test_app.py` 가 본다. 이 길이 있는 판인지는 `TTW_APP.canPickImages` 다.
- **거절 code**(화면 `saveFailed`, 디자인 79판 '문구'): `DENIED` 는 사진 접근을 허락하지 않은 것(이번에 거절, 전에 거절해 다시 묻지 않음, iOS 제한) → `사진 접근이 꺼져 있어요` [설정]
  (`TTW_APP.openSettings()`), `UNSUPPORTED` 는 이 앱 연결이 못 하는 것(옛 앱) → 공유 시트로, `FAILED`·그 밖은 `사진에 저장하지 못했어요` [다시 시도].
  메서드가 없는 옛 플러그인(Capacitor 의 `UNIMPLEMENTED`)은 `native.js` 가 `UNSUPPORTED` 로 바꾼다.
- 공식 플러그인(`@capacitor/share` + `@capacitor/filesystem`)을 쓰지 않은 까닭: 파일을 쓰려면 `@capacitor/filesystem` 이 있어야 하는데, 그것이 `ionfilesystem-android`·
  `kotlinx-coroutines`·iOS `ion-ios-filesystem` 을 더 끌고 온다(고지문이 늘고 네이티브 의존이 커진다). 필요한 일은 파일 하나 쓰고 넘기는 것뿐이라 앱 안에 40줄 남짓으로 뒀다.
  클라우드에서는 안드로이드 빌드를 못 해서, 고친 뒤에는 Actions `app` 이 컴파일하는지 본다(이 세션은 가짜 android·Capacitor 클래스로 `javac` 만 돌려 봤다).
- 파일은 받은 바이트 그대로 쓴다(안의 시간표 자료가 남는다). 받는 앱이 다시 압축하면 자료는 빠진다(카카오톡 '사진' 등).
- iOS 플러그인(10/30)은 Mac 이 없어 Actions 의 시뮬레이터 빌드로만 컴파일을 본다. 공유 시트의 '이미지 저장'에도 `NSPhotoLibraryAddUsageDescription` 이 있어야
  해서 같이 넣었다(없으면 그 자리에서 앱이 꺼진다). 사용자가 사진 권한을 거부해도 공유 시트의 다른 길(파일·메신저)로는 내보낼 수 있다(법무 10/23: 선택 권한을
  거부했다고 기능을 막지 않기).

## 공유 카드의 바로 보내기 (안드로이드, update80)

사용자 11/3(구글 공유 창 캡처: `공유` 제목과 닫기, 주소 칸과 `링크 복사`, 아래 동그란 앱 단추와 이름): "공유 탭은 이런 형태로 바꿔줘. 카카오톡, 인스타(스토리, DM),
메세지 등등 넣어주고". 카드 모양은 디자인, 화면은 프론트엔드가 하고, 앱 단추가 부를 기기 기능을 앱 안 플러그인 `TTWShare`
(`app/android/app/src/main/java/com/ttwizard/app/SharePlugin.java`)가 맡는다. 화면은 `native.js` 의 `TTW_APP.shareTargets()`·`TTW_APP.shareTo(...)` 로 쓴다.

- **곳**(이 순서): `kakao` 카카오톡, `instagram-story` 인스타 스토리, `instagram-dm` 인스타 DM, `sms` 기기의 기본 문자 앱(`Telephony.Sms.getDefaultSmsPackage`).
  깔려 있지 않거나 그 내용을 받지 않는 곳은 목록에서 빠진다. `text`·`image` 는 링크·시간표 이미지를 받는지. 인스타 스토리는 이미지만이다
  (스토리에 링크를 붙여 보낼 길이 없다. 링크는 화면이 복사해 두면 스토리의 링크 스티커에 붙여 넣을 수 있다).
- **어떻게**: SDK·키·계정 없이 안드로이드 공유 인텐트를 그 앱으로 좁힌다. 링크는 `ACTION_SEND` `text/plain`(`EXTRA_TEXT`), 문자는 받는 사람 없이 글만 채운 새 메시지
  (`ACTION_SENDTO` `smsto:`, `sms_body`), 이미지는 `ACTION_SEND` `image/png`(`TTWImage` 공유와 같은 `cache/share/`·FileProvider, 이번 한 번 읽기 허락).
  앱이 받는 화면이 여럿이면(인스타의 피드·스토리·채팅) 화면 이름의 낱말로 고른다(스토리 `story`, DM `direct`). 못 고르면 그 앱의 받는 화면만 든 기기 선택 창이 뜬다
  (인스타가 화면 이름을 바꿔도 막히지 않고 한 번 더 고르게 될 뿐이다).
- **인스타 스토리의 공식 길을 쓰지 않는 까닭**: Meta 문서의 'Sharing to Stories'(`com.instagram.share.ADD_TO_STORY`)는 2023년 1월부터 Facebook 앱 ID 가 있어야 하고
  (없으면 인스타가 '공유한 앱이 스토리 공유를 지원하지 않는다'는 오류를 띄운다), 앱 ID 는 Meta 개발자 계정과 앱 등록이 필요하다(다른 서비스라 법무 먼저).
  그래서 기기 공유 창에서 사용자가 인스타의 '스토리'를 고를 때와 같은 받는 화면을 연다.
- **아이콘·이름**: `app` 은 그 앱이 기기에 알리는 이름(카카오톡, Instagram, 메시지 …), `icon` 은 그 앱 아이콘을 기기에서 받아 144px PNG 로 그린 것(data URL. 적응형 아이콘은
  기기의 아이콘 모양 그대로). 기기 공유 창이 보여 주는 것과 같고, 우리가 로고를 그리거나 저장소에 두지 않는다. 단추 이름은 화면(디자인)이 정한다.
- **보이는 범위**: 안드로이드 11 이상은 매니페스트 `<queries>` 에 적은 앱만 보인다(위 '권한'). 곳을 더하면 `SharePlugin.TARGETS` 와 `<queries>` 를 함께 고친다.
  무엇이 깔렸는지는 기기 안에서만 보고 밖으로 보내지 않는다(Play 데이터 보안의 '설치된 앱'은 기기 밖으로 보낼 때 적는 것).
- **거절 code**: `UNSUPPORTED`(앱 연결에 없음: iOS·옛 앱, 메서드가 없는 판), `MISSING`(그 앱이 지워졌거나 그 내용을 받지 않음), `FAILED`(그 밖). 화면은 `MISSING` 이면
  목록을 다시 묻고, 그 밖에는 기기 공유 시트(`shareLink`·`shareImage`)로 돌린다(프론트엔드).
- **웹·iOS**: 웹은 앱을 골라 보낼 길이 없다(카카오톡은 카카오 JavaScript SDK·앱 키·사이트 등록, 인스타는 길이 없다). 웹과 iOS 는 링크 복사, 문자(폰 브라우저의
  `sms:` 주소), 기기 공유 시트(`navigator.share`·`shareLink`. 거기에 카카오톡·인스타가 나온다)로 둔다. 카카오 SDK·Meta 앱 ID 를 쓰려면 사용자가 계정을 만들고
  법무가 먼저 본다(정하지 않았다).
- 클라우드에서는 가짜 android·Capacitor 클래스로 `javac` 만 돌려 봤다. Actions `app` 이 컴파일하는지와 폰에서 아래 '폰에서 볼 것' 9 를 본다.

## 시간표 링크로 앱 열기 (10/30)

사용자 10/23 저녁: "링크로 공유 했을 때 어플이 있으면 어플 켜서 시간표 추가, 어플 없으면 웹으로 시간표 띄우는 기능". 링크 꼴은 `docs/timetables.md` '링크에 담기'.
앱이 깔린 폰에서 `https://archi142857.github.io/tt-wizard/#t=…` 를 누르면 앱이 열리고(`native.js` 의 `launchUrl`·`ttw:open-url` 로 화면에 넘긴다),
앱이 없으면 웹 앱이 열려 '공유받은 시간표' 시트를 보인다. 11/4 부터는 앱도 같은 시트를 띄우고 `내 시간표에 넣기`를 누를 때만 넣는다
(프론트엔드 ui103b, 디자인 118판. 그 전에는 앱이 보여 주지 않고 바로 넣었다. `docs/timetables.md` '링크에 담기'의 받기).

- **안드로이드 App Links**: `AppActivity`(앱 화면. 런처 별칭이 아니라 계절 아이콘을 바꿔도 늘 열린다)의 `autoVerify` intent-filter(`https`, 호스트 `archi142857.github.io`,
  `path` 셋: 웹 앱 첫 주소 `/tt-wizard/`, 링크 미리보기 페이지 `/tt-wizard/t/`(시간표 링크)·`/tt-wizard/f/`(친구 초대, update163)). 같은 사이트의 실측 페이지(`field/`)·
  고지문·처리방침 같은 다른 페이지는 앱이 깔려 있어도 브라우저로 열려야 한다. `#` 뒤는 맞춰 보지 않는다. 확인은 호스트마다라 경로를 더해도 확인 파일은 그대로다.
  update163 전 판 앱은 `t/`·`f/` 링크를 웹으로 연다(웹 미리보기 페이지가 웹 앱으로 넘긴다).
- **링크 미리보기 페이지**(update163, 사용자 12/1 '링크마다 이미지랑 글귀 다 적어주면 좋을 듯'): `#` 뒤는 메신저 서버가 못 봐서 링크 종류마다 주소를 나눈다.
  `web/t/index.html`·`web/f/index.html` 은 og 태그(글은 라이팅 12/1, 그림 `icons/og-timetable.png`·`og-friend.png` 1200×630, 디자인 175판)와
  `location.replace("../" + location.hash)` 뿐이다. 웹 앱 기본 그림은 `icons/og-default.png`(index.html 의 og 태그는 프론트엔드). 서비스 워커 셸에 두고(`t/`·`f/`),
  앱 묶음에는 넣지 않는다(`build_app.py` 의 `SKIP_TOP`·og 그림 `SKIP_FILES`).
- **시스템이 정리한 앱**(update208, QA 12/17): 앱을 뒤로 보내고 시간이 지나면 시스템이 프로세스만 없애고 최근 앱에는 남겨 둔다. 그 앱을 시간표 링크, 위젯의 과목, 수업 알림으로 열면
  되살린 `AppActivity` 의 `getIntent()` 는 처음 켤 때의 주소이고(그래서 `launchUrl` 이 예전 링크였다) 이번 주소는 `onNewIntent` 로만 온다. 그래서 되살린 화면(`savedInstanceState` 가 있다)과
  최근 앱에서 다시 연 화면(`FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY`)은 `super.onCreate` 앞에서 intent 를 비우고(`Bridge` 가 만들어질 때 읽는다), `native.js` 는 화면(모듈 `app.js`)이
  `ttw:open-url` 을 듣기 시작한 뒤에 `appUrlOpen` 을 듣는다. 그 전에 온 주소는 App 플러그인이 듣는 곳이 생길 때까지 들고 있다. 전에는 새 주소가 버려지고 예전 링크가 또 떴다.
  시험: 앱을 뒤로 보내고 `adb shell am kill com.ttwizard.app` 을 한 뒤 링크, 위젯, 알림, 아이콘으로 연다.
- **iOS Universal Links**: 권한 파일 `app/ios/App/App/App.entitlements` 의 `applinks:archi142857.github.io`(앱 타깃의 `CODE_SIGN_ENTITLEMENTS`).
  Apple 쪽 확인 파일에는 경로와 `#` 뒤를 함께 적을 수 있어서 `#t=`(시간표)와 `#friend=`(친구 초대)가 있는 주소만 앱으로 보낸다(아래). 무료 개인 팀(Personal Team)은
  이 권한을 서명할 수 없어서 그때 기기에 깔려면 권한 파일의 줄을 잠시 뺀다.
- **확인 파일은 도메인 맨 위에 있어야 한다**: `https://archi142857.github.io/.well-known/assetlinks.json`(안드로이드)과
  `https://archi142857.github.io/.well-known/apple-app-site-association`(iOS). 이 레포는 `/tt-wizard/` 아래에 올라가서 거기에 둘 수 없다.
  **사용자 사이트 저장소가 따로 있어야 한다**: GitHub 에 `archi142857.github.io` 라는 이름의 공개 저장소를 만들고 Pages 를 켠다(이 레포의 Pages 는 그대로다).
  그 저장소 맨 위에 빈 `.nojekyll` 파일을 둔다(없으면 Jekyll 이 점으로 시작하는 `.well-known` 폴더를 올리지 않는다).
  **11/4 만들었다**(사용자, 공개, Pages 는 main 루트): 앱마다 `apps/<링크 경로>/assetlinks.json`(TT Wizard 는 `apps/tt-wizard/`, 지문 차례 1 앱 서명 키·2 업로드 키)과
  `README.md` 를 두고, `scripts/build.py` 가 폴더 이름 순서로 합쳐 `.well-known/assetlinks.json` 을 만든다(안드로이드는 이 한 자리만 읽는다). 푸시하면 `check` 워크플로가
  `build.py --check` 로 합친 파일이 조각과 같은지·지문 꼴을 본다. 앱 폴더를 `apps/` 아래에 두는 것은 맨 위에 다른 저장소 이름과 같은 폴더(`tt-wizard/`)를 두면
  그 프로젝트 사이트 주소(이 레포의 Pages)와 겹쳐서다. 그 저장소에 사용자 지정 도메인을 걸면 이 레포의 Pages 도 그 도메인으로 옮겨 가 앱 링크 확인이 깨진다.
  Google Digital Asset Links API(`statements:list`, `source.web.site=https://archi142857.github.io`)로 두 지문이 읽히는 것을 확인했다(11/4).
- `assetlinks.json` 에 넣을 지문은 앱을 서명한 인증서의 SHA-256 이다. Play 에 올리면 Play Console > Protected with Play > Play Store protection >
  Manage Play app signing 에 'Play 앱 서명 키'와 '업로드 키'의 SHA-256 이 보인다(11/4 올린 값은 위 '출시 빌드'의 '올린 기록').
  둘 다 넣는다(Play 에서 받은 앱은 앱 서명 키, 직접 깐 출시 APK 는 업로드 키로 서명돼 있다):
  ```json
  [{
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": {
      "namespace": "android_app",
      "package_name": "com.ttwizard.app",
      "sha256_cert_fingerprints": ["<Play 앱 서명 키 SHA-256>", "<업로드 키 SHA-256>"]
    }
  }]
  ```
- `apple-app-site-association`(확장자 없음, update207 에 만들었다)은 그 저장소의 `apps/tt-wizard/apple-app-site-association.json` 조각을 `scripts/build.py` 가 합쳐 만든다:
  ```json
  {"applinks": {"details": [{"appIDs": ["77K5Y9QD33.com.ttwizard.app"], "components": [{"/": "/tt-wizard/", "#": "t=*"}, {"/": "/tt-wizard/t/", "#": "t=*"},
    {"/": "/tt-wizard/", "#": "friend=*"}, {"/": "/tt-wizard/f/", "#": "friend=*"}]}]}}
  ```
  Apple 은 이 파일을 자기 CDN 으로 받아 간다. GitHub Pages 가 확장자 없는 파일을 어떤 형식(Content-Type)으로 내는지와 Apple 이 받아 가는지는 TestFlight 판을 깐 아이폰에서 본다.
- Actions 의 디버그 APK 는 실행마다 다른 디버그 키로 서명돼 확인 파일과 맞지 않는다. 그 APK 로 보려면 설정 > 앱 > TT Wizard > 기본으로 열기 >
  `지원되는 링크 열기`·링크 추가에서 `archi142857.github.io` 를 손으로 켠다(안드로이드 12 이상. 그 전 판은 링크를 누를 때 앱을 고르는 창이 뜬다).
- 확인 파일이 없거나 지문이 틀리면 안드로이드 12 이상은 링크를 브라우저로 연다(웹 앱의 '공유받은 시간표' → `내 시간표에 넣기`). 기능이 막히지는 않는다.
- **웹에서 앱이 깔렸는지 알기**(update198): 위 확인 파일은 사이트가 앱을 가리키는 것이고, 앱이 사이트를 가리키는 것은 매니페스트의 `asset_statements`(글은 `strings.xml`),
  웹 앱이 앱을 가리키는 것은 `web/manifest.webmanifest` 의 `related_applications` 다. 둘이 맞으면 안드로이드 크롬으로 연 웹이 `navigator.getInstalledRelatedApps()` 로
  이 앱이 깔려 있는지 안다(웹의 `설치` 버튼을 감추는 데 쓴다). `asset_statements` 는 0.12.7 부터 앱에 들어가서, 그 전 판이 깔린 폰에서는 깔리지 않은 것으로 나온다.
  `prefer_related_applications` 는 false 로 둔다(참이면 크롬이 홈 화면에 추가 대신 스토어를 권한다). 값 셋이 맞는지는 `tests/test_pwa.py` 가 본다.
- **메신저 인앱 브라우저**(11/4 사용자 폰): 카카오톡처럼 링크를 자기 웹뷰로 여는 앱은 안드로이드에 링크를 넘기지 않아 앱 링크가 걸리지 않는다(카톡 웹뷰에
  웹 시트가 뜨고, 카톡 메뉴 '다른 브라우저로 열기' → 크롬이면 앱이 열린다). 카카오톡은 프론트엔드 ui102a 가 `index.html` 머리 스크립트로 페이지를 다 읽은 뒤 한 번
  `kakaotalk://web/openExternal?url=<그 주소>` 를 연다(카카오 공식 문서에 없는 관례. 카톡의 '다른 브라우저로 열기'와 같은 일): 앱이 있으면 앱이, 없으면 기본 브라우저가
  열어서 시간표도 카톡 웹뷰가 아니라 자기 브라우저에 남는다. 안 먹히는 카톡이면 지금처럼 시트. 폰의 카톡(안드로이드, 아이폰)에서
  시간표 링크(`#t=`)와 친구 초대 링크(`#friend=`)만 넘기고, 같은 창의 같은 주소는 한 번만 넘긴다(`sessionStorage` `ttw.kakaoOut`). 11/4 사용자 폰에서 카톡 링크로 앱이
  열리는 것을 봤다. 앱 안에서는 사용자 에이전트에 `kakaotalk` 이 없어 하는 일이 없다.
  인스타그램, 스레드, 페이스북(안드로이드만), 페이스북 메신저, 라인은 12/27 부터 링크 미리보기 페이지(`web/t/`, `web/f/`)가 앱 밖으로 넘긴다(`web/README.md` 의 '카카오톡
  인앱 브라우저' 다음 항목). 그러고도 그 안에서 Google 로그인을 누르면 창을 띄우지 않는다(`docs/account.md` '앱 안 브라우저').

## 홈 화면 위젯 (안드로이드, 10/30)

사용자 10/30 "위젯 설계하자" → 목록(다음 수업·오늘 수업·주간 시간표) → "셋 다 만들고", 오후 "그 날의 동선 지도 위젯도 하나 만들자"(update71).
위젯은 안드로이드 Java(`RemoteViews`, Glance·Compose 없이)로 짰다.
아이폰의 위젯은 아래 '홈 화면 위젯 (iOS)'. 무엇을 보일지 정하는 셈, 글, 색은 두 판이 같다: 여기를 고치면 거기도 고친다.

위젯 넷 모두 맨 위에 머리 띠(update78, 디자인 106판: 앱 테마의 바탕색 `bg` 단색, 제목 13 굵게 `on-bg-heading`, 오른쪽 흐린 글 12 `on-bg-text3`, 아래 '색과 테마'),
그 아래 몸(`card`)이다.

| 위젯 | 크기 | 보이는 것 |
| --- | --- | --- |
| 다음 수업 | 2×2 | 머리 띠에 항목 색 점(`card` 1 테두리)과 `다음 수업`. 다음 수업(지금 수업 중이면 그다음)의 과목명·시각·강의실과, 아래쪽 옅은 파랑 블록 가운데에 크게(시각·분 32 굵게·낱말은 반, update77. update70 은 20) 그날 첫 수업이면 `10:18 출발`(그 아래 `걷기 12분`), 앞 수업에서 오면 `걷기 8분`(그 아래 `25동에서`, 늦으면 빨간 `5분 지각`). 오늘 마지막 수업 중이면 `지금 수업`과 `16:50 끝`·`오늘 마지막 수업`, 걷기를 모르면 `15:00 시작`. 오늘이 끝났으면 다음 수업 날의 첫 수업(`내일`·`월요일`·`11월 9일 (월)`), 개강 전이면 `첫 수업 9월 1일 (화)` |
| 오늘 수업 | 4×2, 4×4 까지 늘린다 | 머리 띠에 `오늘 10월 30일 (금)` 과 시간표 이름, 오늘 수업 행(항목 색 막대, 과목명, 강의실·걷기(사이를 8 띄운다), 시각, 지금 수업에 `지금`, 끝난 수업은 흐리게). 위젯 높이만큼 안 끝난 수업부터, 넘치면 `외 n개`. 수업이 없는 날은 `오늘은 수업이 없어요`(개강 전이면 `아직 개강 전이에요`)와 `다음 수업 월요일 09:00 과목명`, 남은 수업이 없으면 다른 위젯처럼 `이번 학기 수업이 끝났어요`(update208) |
| 주간 시간표 | 4×4 | 머리 띠에 학기와 오른쪽 끝의 시간표 이름(update220. 전에는 한 줄로 이었다), 한 주 격자(월~금, 토·일은 수업이 있을 때만. 시각은 앱의 내 시간표처럼 9~18시이고 더 이르거나 늦은 수업이 있으면 정시까지 넓힌다. 낮은 위젯에서는 빈 시간을 뺀다, 아래 '보일 시각'. 오늘 열은 `accent-weak`, 칸은 시간표 칸 색에 과목명과 남는 자리에 강의실, 칸 글자는 칸마다의 글자색 `item-N-fg`·`fg2`). 오늘 열에 지금 시각 줄(update98, 사용자 11/12: '빨간색으로 통일', '평평하게'. 테마의 `danger` 2 굵기 평평한 줄을 칸 위에 그린다. 그 위아래 1dp 씩 테마의 `card` 띠(합 4dp, update104 디자인 122판: 크리스마스 크랜베리 칸 위에서도 안 묻힌다). 보이는 시각 안에서만). 시간이 정해지지 않은 강의는 격자 아래에 한 줄씩(색 점과 과목명, 다 안 들면 마지막 줄 끝에 `외 n개`. 아래 '시간이 정해지지 않은 강의') |
| 동선 지도 | 4×2, 4×4 까지 늘린다 | 머리 띠에 `오늘 10월 30일 (금)`(오늘 수업이 다 끝났으면 `내일 10월 31일 (토)`, 그 뒤면 `11월 2일 (월)`, 개강 전 `첫 수업 날 9월 1일 (화)`)과 오른쪽 그날 걷기 합(`걷기 31분`, 가는 길 + 돌아가는 길), 그날 지도: 바탕 지도 위에 수업 가는 길(파랑 실선), 마지막 수업 뒤 출발·도착 자리로 돌아가는 길(남색 파선, 오른쪽으로 비킴), 선 끝과 핀을 잇는 점, 수업 핀(번호 = 그날 차례, 같은 건물·가까운 핀은 `2, 3`), 출발·도착 자리 핀(집). 오른쪽 아래 `© 국토지리정보원` 과 `© OpenStreetMap`(사이 8). 강의실이 정해진 수업도 출발 자리도 지도에 없으면 `강의실이 정해진 수업이 없어요` |

- **자료**: 앱 연결(`native.js`)이 앱을 켜고 조금 뒤(2.5초)와 앱을 내릴 때(`visibilitychange` 가 `hidden`, `pagehide`) 기기에 둔 값(localStorage `ttw.timetables@학기` 의 대표 시간표,
  `ttw.home`·`ttw.mode`·`ttw.timetableColor`)으로 `T.widgetDataFromStore` 를 돌려(걷는 분은 `engine.js` 의 이동 행렬과 앱에 넣은 `data/campus.json`, 개강·종강·수업 없는 날은
  웹의 새 `data/calendar.json`, 못 받으면 받아 둔 것이나 앱에 넣은 것. update208) JSON(`docs/timetables.md` '홈 화면 위젯')을
  `WidgetPlugin` 에 넘기고, 플러그인이 이 앱의 SharedPreferences(`ttw_widgets`)에 둔다. 화면 코드는 고칠 것이 없다(10/30 처음 판은 화면이 넘기길 기다려서 위젯이 비어 있었다).
  대표 시간표는 적어 둔 수업(`own`·`base`)이라 편람이 바뀐 것은 그 항목을 앱에서 열어 '편람 바뀜'을 본 뒤에 따라온다. 화면이 `TTW_APP.updateWidgets(T.widgetData(...))` 로
  편람과 맞춘 값을 직접 넘기면 그 뒤로는 앱 연결이 넘기지 않는다(그때도 같은 꼴). 서버로 보내지 않는다(데이터 보안 '수집 없음' 그대로). 앱을 깔고 한 번도 안 열었으면
  `앱을 열면 대표 시간표가 보여요`. 안드로이드 기기 백업에 같이 들어갈 수 있다(위 '기기 백업').
- **무엇을 보일지**(`WidgetData.java`, 화면 코드 없는 순수 셈): 개강일~종강일에 그날이 든 학기, 없으면 가장 먼저 개강하는 앞으로의 학기.
  공휴일과 종강 뒤에는 수업이 없는 것으로 본다(update208. 전에는 어림 기간만 봐서 12월 25일과 종강 뒤에도 다음 수업이 나왔다). 종강 뒤 보강 기간에는 다음 학기 대표 시간표에
  수업이 들었을 때만 그 학기로 넘어가고, 아니면 이번 학기를 계속 보인다(`termOn`). 학사 일정이 아직 없는 학기는 어림 기간(`docs/timetables.md`). 다음 수업·다시 그릴 때·오늘 행 고르기·
  주간 격자의 요일·시간·겹친 칸 줄. `tests/test_widgets.py` 가 화면이 만든 자료를 이 클래스로 읽혀 본다(JDK 가 있을 때).
- **주간 시간표의 보일 시각**(update296, 1.0.16 부터. `WidgetData.hours`, `shownHours`): 전에는 수업이 있는 시간만(적어도 네 시간) 보였다. 월요일부터 금요일까지 9~12시 수업뿐인 겨울학기가 9~13시로 그려져서
  하루 종일 수업인 것처럼 보였다(사용자 12/31). 이제 앱의 내 시간표와 같다.
  - 낮은 위젯에서는 빈 시간을 뺀다(디자인 296판): 가장 짧은 수업(75분보다 짧으면 75분)의 칸에 글이 세 줄(과목명 두 줄과 강의실)보다 적게 드는 동안 수업이 없는 저녁을, 그다음 아침을 한 시간씩 뺀다.
    수업이 있는 시간은 빼지 않고 네 시간보다 줄이지 않는다. 늘 9~18시이면 디자인이 2학기 편람으로 만든 6~9학점 시간표 500개에서 강의실이 빠진 칸이 안드로이드 320×250 에서 18% 에서 53% 로 늘었다(빼면 18% 그대로).
    75분 수업이면 높이 361(아이폰 363)부터, 세 시간 수업이면 186(아이폰 188)부터 늘 9~18시다.
  - 그 시각은 `WeekRows` 가 한 번만 정하고(`hours`) 그림과 누르는 칸과 지금 줄이 같이 쓴다. 지금 줄을 옮기는 알람은 위젯의 크기를 모르니 빈 시간을 빼지 않은 시각으로 울린다.
- **시간이 정해지지 않은 강의**(update277, 1.0.9 부터. 사용자가 12/27 에 겨울학기 위젯을 찍어 보냈다: '수업 있긴한데'): 전에는 그런 강의만 있는 대표 시간표에 위젯 넷이 모두 `대표 시간표에 수업이 없어요`라고 했다.
  - 주간 시간표는 앱의 시간표처럼 격자 바로 아래에 한 줄씩 보인다(디자인 12/27. 셈은 `WidgetData.WeekRows`, 그림은 `WeekBitmap.drawRows`). 한 시간이 24.5(글자 배율을 따른다)보다 낮아지지 않는 만큼만 두고 적어도 한 줄은 둔다:
    75분 칸에 과목명과 강의실이 남는 높이다. 그 높이는 수업이 있는 시간(적어도 네 시간)만 보인다고 보고 잰다. 줄 수를 먼저 정하고, 빈 시간은 남은 격자에서 뺀다(update296). 그런 강의뿐이면 9~18시 빈 격자와 줄이고, 잃을 칸이 없어 한 시간을 12 까지 낮춘다. 이때는 견줄 수업이 없어 지금 줄을 긋지 않고 5분마다 다시 그리지도 않는다.
  - 줄이 있으면 아래 여백을 6 줄인다: 몸(`w_week_body`)의 아래 여백은 0 이고 그림이 위젯의 아래 끝까지 간다. 남은 4 도 마지막 줄을 누르는 자리다.
  - 같이 고친 것: 칸 글의 두 줄(과목명과 강의실)이 위아래 여백 3 때문에만 안 들면 1 까지 줄인다(`cellLines`, `cellPad`). 21시까지 수업이 있으면 75분 칸에서 강의실이 빠졌다.
  - 다른 셋은 글만 다르다(라이팅 12/27): 다음 수업과 오늘 수업은 `시간이 정해진 수업이 없어요`, 동선 지도는 `강의실이 정해진 수업이 없어요`.
  - 앱을 업데이트하고 아직 안 연 폰에는 그 수만 있는 옛 자료가 남아 있다. 이름을 모르니 시간이 정해진 수업이 없으면 주간 시간표는 `앱을 열면 대표 시간표가 보여요`, 다른 셋은 위의 글이다. 섞여 있으면 전처럼 격자만 보인다.
- **다시 그리는 때**(`WidgetUpdater.java`): 오늘 남은 수업의 시작·끝과 다음 날 0시. 부정확 알람(`AlarmManager.setWindow`, `RTC`: 기기를 깨우지 않고 화면이 켜질 때 온다)이다.
  위젯은 제때가 아니어도 돼서 정확한 알람(아래 '폰 알림')을 쓰지 않는다. 창은 5분(11/17. 안드로이드 12 이상은 10분보다 짧은 창을 곧 울릴 알람이면 되도록 지키고 못 지키면 10분까지 늘린다)이라
  수업이 시작해도 5~10분쯤 늦게 바뀔 수 있다.
  그래서 '몇 분 남음' 대신 시각(`10:18 출발`)을 보인다. 받침: 위젯 정보의 `updatePeriodMillis` 3시간, 기기 시각·시간대가 바뀔 때, 앱을 업데이트했을 때
  (`WidgetUpdater` 의 intent-filter). 폰을 켰을 때도 받는다(update208): 폰을 끄면 걸린 알람이 지워지는데,
  위젯은 위젯 서비스가 새로 그리게 해도 수업 알림은 걸리지 않는다.
  주간 시간표가 놓였으면 지금 줄(update98)이 보이는 동안(시간이 정해진 수업이 있고, 오늘이 학기 안의 보이는 요일이고 격자의 시각 안) 5분마다도 울린다(`WidgetData.nextTick`, `NOW_STEP` 5, 11/17 전에는 10). 그때는 주간 시간표만
  다시 그리고(알람에 '다 그릴 때' `EXTRA_FULL_AT` 를 넣어 늦게 와서 그때가 지났으면 넷 다), 화면이 꺼져 있던 동안 지난 알람은 켜자마자 온다.
  줄은 그린 시각이 아니라 다음 칸에 다시 그릴 때까지의 가운데 시각에 긋는다(`WidgetData.nowLineTime`: 9:00 에 그리면 9:02:30 자리. 사용자 11/17 '지금 29분인데 딱 중간이 아닌 것 같음':
  전에는 그린 시각에 서서 다음에 다시 그릴 때까지 10~20분 늦게 보였다).
- **색과 테마**(update78, 11/2 사용자가 폰 위젯 머리 줄에 빨간 동그라미를 치고: "색깔이 테마에 맞춰서 바뀌게 색을 넣어줘. 나머지 위젯들도 마찬가지임", 프론트엔드가 물어
  '위젯 전체가 앱 테마'. 디자인 106판 '테마'·'머리 띠'·'크리스마스 한 벌'): 위젯 넷은 앱에서 고른 테마로 그린다(`WidgetData.theme`).
  - 기본(기기 설정): 기기의 라이트·다크. 손으로 쓴 `layout(-night)/widget_*.xml`·`values(-night)/colors.xml` 의 `widget_*` 이라 기기 설정을 바꾸면 런처가 다시 펼칠 때 바로 맞는다.
    주간 격자·동선 지도는 그림이라 라이트·다크 두 장을 늘 넣고 `layout(-night)` 판이 한 장을 보인다.
  - 라이트·다크를 골랐으면 그 한 벌(기기가 다크여도 라이트), 이벤트 테마가 켜져 있으면(크리스마스 12월 1~31일, 그 해에 끄지 않았으면) 고른 것과 상관없이 그 한 벌.
    `scripts/widget_themes.py` 가 손으로 쓴 판(`widget_next`·`widget_today`·`widget_today_row(_past)`·`widget_week`·`widget_map`·`widget_empty`와 색을 쓰는 그림)을 옮겨
    색만 그 한 벌로 바꾼 `widget_*_light`·`_dark`·`_xmas` 와 그 색·스타일(`values/widget_themes.xml`, 값은 `web/style.css` 의 그 테마 토큰. 크리스마스에 없는 토큰은 라이트 값)을
    만든다(`--check` 를 시험이 돌린다. 손으로 쓴 판을 고치면 다시 만든다). 그림은 그 한 벌로 한 장만(`WeekBitmap.XMAS`·`DayMapBitmap.XMAS`: 크리스마스 지도는 앱처럼 라이트 바탕
    지도에 초록 길·핀).
  - 한 벌마다 레이아웃이 따로라 테마를 바꾸면 런처가 새로 펼친다(같은 레이아웃이면 전 화면 위에 바꿈만 얹어서 코드로 넣은 색이 남는다: 아래 '다시 그릴 때 처음 모양부터').
    코드는 색을 숫자로 넣지 않는다.
  - 고른 것은 앱 화면이 기기에 둔 `ttw.scheme`("light"·"dark", 기본이면 없음)·`ttw.themeOff`(그 해에 끈 이벤트 테마 `xmas-2026`)이고 앱 연결이 위젯 자료(`scheme`·`themeOff`,
    `docs/timetables.md`)로 넘긴다: 테마 탭에서 바꾸고 앱을 내리면 바뀐다. 기간(`WidgetData.THEMES`)은 `app.js` 의 `THEMES`·`index.html` 머리 스크립트와 같고(시험이 견준다)
    위젯이 그릴 때의 기기 날짜로 정한다: 다음 날 0시에 다시 그리므로 앱을 열지 않아도 12월 1일 0시에 크리스마스가 되고 1월 1일 0시에 돌아온다. `ttw.devTheme`(웹 개발자 메뉴)는 보지 않는다.
  - 위젯 고르는 화면의 미리 보기(`widget_*_preview.xml`)는 앱 테마를 모르니 기기 라이트·다크 그대로다(머리 띠·블록은 지금 모양).
  - **크리스마스 트리 칸 색**(update142, 디자인 157판. 11/20 사용자 '크리스마스 테마에서 시간표 색 칠하는 규칙을 좀 바꾸자. 맨 밑의 강의를 갈색, 맨 위의 강의를 노란색,
    나머지를 여러 초록색을 이용해서 칠하자', '일정도 센다'): 크리스마스 한 벌이고 과목별(`colors: "item"`)이면 주간 격자 칸과 다음·오늘 수업의 점을 색 번호 대신 트리 자리 색으로
    칠한다. 자리는 위젯 자료의 수업마다 `tree`(`"star"`·`"leaf-1"`~`"leaf-6"`·`"trunk"`, `web/js/timetables.js` 의 `treeSlots`: 앱 화면도 같은 함수를 쓴다)이고
    `WidgetData.TREE` 차례로 읽는다(옛 자료면 -1 이라 색 번호로). 격자 칸·글자색은 `WeekBitmap.XMAS` 의 트리 색, 점은 `scripts/widget_themes.py` 가 만든
    `drawable/widget_mark_tree_<자리>_xmas`(색은 `web/style.css` 크리스마스 블록의 `--tree-<자리>-dot`). 교과구분별과 다른 한 벌은 그대로.
  - 글꼴은 기기 기본(Pretendard 를 넣지 않았다), 크기는 sp 라 기기 글자 크기를 따른다(격자 그림은 1.3배에서 멈춘다).
- **누르면**: `AppActivity` 에 `https://archi142857.github.io/tt-wizard/#tab=mine&sem=<학기>` 를 넘기고 `native.js` 의 `launchUrl`·`ttw:open-url` 로 화면에 간다
  (화면이 `#tab=mine` 을 읽어 내 시간표로, `sem` 이 있으면 그 학기로. 프론트엔드가 0e822ff 에 넣었다). 다음 수업·오늘 수업은 뒤에 `&route=<요일>`(월 0 … 일 6)을
  붙인다(update70, 사용자: "동선탐색에서 해당하는 요일의 지도 화면으로 바로 연결되면 좋을 듯"): 다음 수업은 그 수업의 요일, 오늘 수업은 오늘(수업이 없는 날은 다음 수업 날).
  동선 지도 위젯은 그 지도의 요일. 주간 시간표는 `route` 없이(내 시간표).
  수업을 누르면(update77, 사용자 11/2: "위젯은 강의를 눌렀을 때 그 강의 정보가 뜨도록, 시간표에 저장해놓은 강의 정보가 뜨도록") 그 수업의 항목 시트:
  `…#tab=mine&sem=<학기>&tt=<대표 시간표 id>&item=<항목 열쇠>`(`WidgetData.itemUrl`, 열쇠는 `T.itemKey`: `교과목번호-강좌번호`, 직접 넣은 일정은 그 id). 누르는 곳은
  다음 수업의 수업 줄(과목명·시각·강의실, `w_lecture`. 블록과 나머지는 그 요일 동선 지도), 오늘 수업의 행(행 밖은 동선 지도), 주간 시간표의 칸과 그 아래의 줄(안드로이드 12 이상:
  격자 그림 위에 투명한 누르는 칸 `widget_week_hit` 을 그림과 같은 셈 `WidgetData.WeekGrid`, `WeekRows` 로 dp 자리에 놓는다. 12 아래는 격자 전체가 내 시간표). 동선 지도 위젯은 그대로(지도).
  누르는 곳(`w_lecture`·`r_root`·`w_hit`)은 눌린 동안 기기 기본 물결이다(`?android:attr/selectableItemBackground`, update78 디자인 106판: 한 위젯에 누르는 곳이 여럿이라 어디가 눌렸는지 보이게).
  화면(`app.js` `navOf` 의 `tt`·`item` → `goNav` → `itemNav`): 그 학기 편람을 받는 중이면 5초까지 기다려(다른 분반·편람 바뀜이 보이게) 내 시간표에 그 시간표(없으면 대표)를
  띄우고 `openItem` 으로 항목 시트(넣은 분반, 바꾼 시간·장소. 직접 넣은 일정은 일정 시트). 시간표에 그 항목이 없으면(위젯 자료가 옛것) 내 시간표. 위젯 자료에 시간표 `id`·수업 `k` 를 더했다
  (옛 자료는 열쇠가 없어 전처럼 지도·내 시간표).
  화면(`web/js/app.js`, update72. 사용자: "위젯 눌렀을 때 딱 지도 화면이 떴으면 좋겠다니깐?"): `navOf` 가 `route` 를 읽고 `goNav` → `routeDay` 가
  그 학기 편람을 받은 뒤 대표 시간표를 '동선 확인하기'(`routeTt`)처럼 동선 탐색으로 보내고, 결과가 뜨면 그 요일을 골라 전체 화면 지도(`go("map")`)를 연다.
  어느 탭에 있었든 내 시간표를 거치고(`goMine`), 가는 동안 화면은 밀지 않고 바로 바꾼다(`snapUntil`: 내 시간표 → 탐색 → 결과 → 지도가 0.3초 안팎, 초점도
  옮기지 않는다). 뒤로 가면 결과 화면 → 입력 화면. 탐색에 다른 과목을 담아 두었으면 '담은 과목을 이 시간표로 바꿨어요 · 되돌리기'를 지도에서 결과 화면으로
  돌아왔을 때 띄운다(전체 화면 지도가 스낵바를 덮는다). 그날 걷는 수업이 없으면 결과 화면의 그 요일까지, 대표 시간표가 없거나 편람에 그 분반이 없으면
  내 시간표. 켤 때 같은 주소가 `launchUrl`·`ttw:open-url` 로 두 번 와도 3초 안의 같은 주소는 한 번만 연다(`lastNav`). 웹에서 같은 주소를 열어도 같다.
- **빈 상태**(update70, 사용자: "대표 시간표가 없을 때 위젯이 너무 날 것 느낌"): 머리 띠 아래 남는 자리 가운데에 시간표 아이콘(아래 탭 '시간표'와 같은 모양, text3),
  지금 상태 한 문장(글은 그대로), 그 아래 한 줄: 오늘 수업이 없는 날은 `다음 수업 월요일 09:00 과목명`, 대표 시간표가 없거나 비었으면 `내 시간표 열기`(accent 굵게.
  위젯 전체가 앱을 연다). 자료가 아직 없을 때(`앱을 열면 대표 시간표가 보여요`)는 문장이 할 일을 말해서 둘 다 없다. 레이아웃은 `widget_empty.xml`(위젯 넷이 `include`,
  동선 지도는 아이콘을 아래 탭 '동선 탐색' 모양으로 바꾼다).
- **동선 지도 그리기**(update71, `RouteMap.java`·`DayMapBitmap.java`): 앱 화면의 요일 동선 지도(`app.js` 의 `renderMap`·`drawBasemap`)를 위젯 크기로 옮겼다.
  자료는 앱에 넣은 `data/basemap.json`·`routes.json`·`campus.json`(앱 묶음 `public/data/`)을 한 번 읽어 둔다(앱이 켤 때 새로 받는 자료는 화면만 쓴다).
  구간은 `engine.evaluate` 와 같은 차례(출발 지점 → 위치 확정 수업들 → 출발 지점, 강의실 미정 수업은 자리를 옮기지 않고 번호만 센다: `WidgetData.legs`),
  길은 `routes.json` 의 건물 사이 길(한쪽 방향만 있으면 거꾸로, 없으면 곧게). 바탕은 `drawBasemap` 과 같은 차례·색이고 보행로 점선·계단은 뺀다(등고선은 update88 에서 그리는 코드까지 뺐다).
  그날 경로 전체가 들어오게 맞추고(배율 17 까지, 길 없이 핀 하나면 16) 핀이 잘리지 않게 가장자리 18·아래 26(출처 글)을 비운다.
  글자를 키운 폰에서는 출처 글이 26 보다 높아 아래쪽 핀의 번호를 가려서(QA 12/18), 글 밑에 드는 핀이 있으면 글 높이까지 더 비운다(지도가 5분의 1 넘게 작아지면 번호가 보이는 만큼만, update255).
  출처 글이 지도보다 길면(글자를 키운 폰, 좁힌 위젯) 뒤쪽 `© OpenStreetMap` 이 잘려서(QA 12/26) 폭에 맞춘다: 한 줄에 드는 크기까지 줄이고, 12dp 로도 안 들면 그 크기로 두 줄(update260, `WidgetData.mapSource`).
  학교를 위아래로 가로지르는 날은 지도 양옆이 빈 색이다: 바탕 지도가 캠퍼스 둘레까지만 있고 길 전체가 보이는 것이 먼저라 그대로 둔다. 색은 웹 토큰 값(시험이 견준다),
  라이트·다크 두 장을 늘 넣고 `layout(-night)/widget_map.xml` 이 한 장을 보인다(주간 격자와 같다). 위젯 자료에 건물 id(`b`)·출발 지점(`home`)·돌아가는 분(`back`)을 더했다
  (`docs/timetables.md` '홈 화면 위젯'). 지도 자료 조건은 앱 화면과 같다: 수치지형도에서 온 바탕이 들어가니 바탕 지도를 정하는 일(`법무_검토.md` 2절)을 따른다.
  update73(디자인 93판 요청 셋): ① 머리에서 일주일 안의 요일 이름 뒤에는 날짜의 (요일)을 붙이지 않는다(`월요일 · 11월 2일`. update220 부터는 내일보다 멀면 날짜만 `11월 2일 (월)`)
  ② 길은 건물 문 앞에서 끝나고 핀은 건물 자리라, 그린 선의 양 끝에서 핀 가운데까지 그 선 색 둥근 점으로 잇는다(`app.js` 의 `dayStubs`·`drawStubs`: 수업 가는 길 4·간격 7,
  돌아가는 길 3·간격 6, 점마다 card 1 테두리를 맨 아래 층에. 선 끝이 핀에서 2 안이면 긋지 않고, 한 핀(묶인 핀이면 그 묶음)에 닿는 선 끝이 서로 10 안이면 수업 가는 길 먼저 하나만.
  `RouteMap.Plan.stubs`) ③ 돌아가는 길은 진행 방향 오른쪽으로 7 비켜(`RouteMap.offset` = `app.js offsetPoints`) 수업 가는 길 아래 층에, 테두리도 앱처럼 같은 파선이다
  (전에는 비키지 않고 테두리가 실선이었다). 값은 CSS px 이고 그림에서는 × dp.
- **다음 수업의 자리**(update70, update77 출발 시각 블록): 높이가 모자라면 과목명 두 줄 → 한 줄 → 강의실 줄(시각과 한 줄로 합친다, update243) → 블록 안 아래 줄 → 시각 줄 차례로 빼고, 그래도 모자라면
  블록을 줄인다(시각 26, 블록 안 위아래 여백 5). 머리 줄·과목명 한 줄·블록은 늘. 기준(`WidgetData.nextRows`)은 위아래 여백 24 + 블록 위 띄움 8 + 블록 안 여백 16 에 줄 높이 ×
  기기 글자 크기(머리 16, 과목명 23씩, 시각·강의실 19씩, 큰 시각 38, 블록 안 아래 줄 19 + 사이 2): 글자 크기 1 에서 208·185·166·145dp, 126dp 아래가 작은 블록.
  블록 안 아래 줄에 쓸 글이 없으면(걷는 시간을 몰라 `10:00 시작`) 그 자리를 다른 줄이 써서 187·164·145dp 다.
  한 줄로 합친 시각과 강의실(`WidgetData.timePlace`, 아이폰의 `WidgetText.timePlaces` 와 같다)은 이 차례로 놓아 보고 폭에 드는 첫째를 쓴다(update245, 디자인 244판): `11:00~11:50 25동 101-1호` →
  `11:00 25동 101-1호` → `25동 101-1호` → `11:00~11:50 25동` → `11:00 25동` → `25동`. 끝 시각이 없는 것은 0.85배까지 줄여서라도 둔다. 블록이 `걷기 8분` 이면 시각을 말하는 줄이 여기뿐이다:
  update243 은 글자를 줄이지 않고 시각을 빼서 폭 160 에서 여러 강의실에서 듣는 29개 분반(2026년 2학기)의 시각이 모두 사라졌다. 그전에는 강의실을 통째로 빼서
  폭 360 폰의 2×2(높이 177dp)에서 어디로 가는지 안 보였다(QA 12/25). 폭은 여기서도 런처가 알려 준 것에서 4dp(`SLACK`)를 뺀다.
  블록 아래 끝은 늘 위젯 끝에서 좌우와 같은 12dp(사용자 11/2: "밑 부분 패딩도 좌우랑 동일하게"). 블록은 `accent-weak` 바탕·모서리 12(`widget_block`),
  큰 줄은 한 글에 크기를 나눠 넣는다(`WidgetViews.bigLine`: 수만 32, `출발`·`걷기`·`분` 같은 낱말은 `RelativeSizeSpan` 0.5). 후보 셋(ㄱ 옅은 블록 아래, ㄴ 옅은 블록 가운데,
  ㄷ 채운 블록)을 그림으로 보고 사용자가 ㄱ을 골랐다(공유 폴더 `위젯_시안\1102 출발 시각 블록 후보.png`). 디자인 89판의 130·116, update70 의 181·158·139·118 은 옛 값.
  머리 띠(update78)는 그전 위 여백 12 + 머리 줄 16 자리라 기준이 그대로다. 띠는 16 × 글자 크기 + 12(글자 크기 1 에서 28dp)로 둔다(update79, 디자인 108판):
  안드로이드 13 이상은 한글 띠 글이 대체 글꼴 줄 높이(19 안팎)로 잡혀 그대로면 띠가 31 이 되므로, 띠 글 한 줄을 기기 글꼴로 재어(`WidgetViews.lineDp`) 위아래 여백을
  (띠 − 줄)/2 로 줄인다(`WidgetData.bandPad`, 3 아래로는 안 줄인다. 글자 위아래로 보이는 틈은 8~9 로 그대로). 그래도 띠가 높아지면(아주 큰 글꼴) 그만큼만 기준을 올린다.
  오늘 수업 행 수, 주간 격자·동선 지도 그림 높이도 그 띠 높이로 센다. 띠 바로 아래가 과목명 줄(그 위 4)이다.
  update78(디자인 106판 '말줄임하지 않는다'): 큰 줄은 말줄임하지 않고 블록 안 폭(위젯 폭 − 24 − 16)에 맞춘다: 32(작은 블록 26)가 안 들면 26, 그래도 안 들면 0.5씩 줄여
  드는 크기(`WidgetData.heroSize`, 폭은 기기 글꼴로 잰다. 좁은 2×2·큰 글자 크기에서 `10:1…` 처럼 잘린 시각은 틀린 시각으로 읽혔다). 작은 블록은 높이에도 맞춘다(update79,
  디자인 108판): 블록 아래가 좌우와 같은 12 로 남는 데까지 26 에서 줄이고(띠·과목명 한 줄·띄움·블록 안 여백을 빼고 남는 높이, 기본 글꼴 굵게의 줄 높이로 나눈다) 폭으로 맞춘
  크기와 둘 중 작은 쪽이다(옛 런처 2×2 의 110dp 에서 블록 아래가 7~8 이던 것이 12). 낱말은 수의 반이되 12 아래로는 안 내린다(`wordScale`: 수가 24 아래면 낱말은 12). 블록 아래 줄이 넘치면 `25동에서` 를 빼고 `5분 지각` 만,
  그래도 넘치면 줄째 뺀다(`heroLine`). 오늘 수업 행의 아래 줄도 수가 든 덩이가 말줄임으로 잘리지 않게 `걷기 n분` → `10:18 출발` 차례로 덩이째 뺀다(강의실은 남긴다).
- **오늘 수업의 자리**(update240, QA 12/24): 런처가 알려 주는 위젯 크기는 실제로 받은 자리보다 몇 dp 클 수 있다(안드로이드 17 기본 런처에서 4dp 쯤). 게다가 전에는 한 행을 39dp 로 세어(한글 줄은 47)
  마지막 행의 강의실이 아래로 잘리고, `걷기 12분` 이 `걷기 1…` 로 잘렸다. 그래서 알려 준 크기를 믿지 않는다.
  - 행 수: 행이 1개, 2개, … 인 벌마다 드는 높이를 기기 글꼴로 재고(`RowText.height`, `WidgetData.rowsNeed`. 남은 수업이 있으면 `외 n개` 줄까지, 맨 아래 행은 제 아래 여백 3 을 뺀다), 안드로이드 12 이상은 그 벌들을
    높이와 함께 다 넘긴다(`RemoteViews(Map<SizeF, RemoteViews>)`). 런처가 실제 높이에 드는 가장 큰 벌을 그리고, 위젯 크기를 바꿔도 따로 그리지 않고 맞는 벌로 바뀐다. 그 아래 판은 알려 준 높이에서 4dp(`SLACK`)를 빼고 고른다.
  - 아래 줄: 강의실(`r_sub`)과 그 뒤의 글(`r_more`)이 다른 칸이다. 뒤의 글은 덩이 앞에서만 줄이 바뀌게 이어서(`WidgetData.rowMore`, U+00A0 과 U+2060) 한 줄만 보이는 칸에 말줄임 없이 넣는다. 안 드는 덩이는
    보이지 않는 다음 줄로 통째로 밀려서, 폭을 재지 않아도 중간에 잘리지 않는다. 아이폰은 폭을 재서 뺀다(`WidgetText.rowParts`).
  - 여백이나 글자 크기를 레이아웃에서 고치면 `RowText.height` 와 `today` 의 셈도 같이 고친다(`test_today_rows_fit_the_real_size` 가 견준다).
- **글과 자리**(디자인 89판 '홈 화면 위젯', update69): 여러 줄이 되는 글(다음 수업 과목명·출발 줄, 빈 상태 글)은 안드로이드 13 이상에서
  `lineBreakWordStyle="phrase"`(`widget_styles.xml` 의 `TTWWidget`), 격자 그림은 `LineBreakConfig` phrase 로 낱말(어절) 가운데서 끊지 않는다.
  같은 스타일의 `textLocale="ko"`(update208)는 폰 언어가 한국어가 아닐 때 낱말 가운데서 끊기던 것을 막는다(안드로이드 10 이상).
  과목명 끝 번호(`대학 글쓰기 1` 의 `1`)는 앱 화면처럼 앞 낱말과 한 줄에 들어가면 U+00A0 으로 붙인다(`WidgetData.glueTail`, `app.js` 의 `glueTail` 과 같은 규칙).
  다음 수업 위젯이 낮으면 줄을 뺀다(update69 는 130·116dp, update70 의 큰 출발 줄 뒤로는 아래 '다음 수업의 자리').
  개강 전의 머리는 개강일이 아니라 그 시간표의 첫 수업 날이라 `첫 수업 9월 1일 (화)` 로 쓴다(update210, 디자인 207판). 동선 지도만 `첫 수업 날 …` 이다:
  오른쪽 `걷기 31분` 이 그날의 합이라 `첫 수업` 옆에 두면 첫 수업까지 걷는 시간으로 읽힌다(라이팅 12/17). 폭이 모자라면 요일, 앞 낱말 차례로 빼고(`WidgetData.firstFit`) `…` 로 자르지 않는다.
  주간 격자의 강의실은 칸에 넘치면 글자를 0.85배까지 줄이고, 그래도 넘치면 `26동` 처럼 건물만 쓴다(update210, `WidgetData.cellPlace`. 아이폰과 같다). 두 건물로 나뉜 수업은 `2동, 3동` 이다(update237). `…` 로 잘린 호는 다른 호로 읽힌다.
  다음 수업의 강의실 줄과 오늘 수업 행의 강의실도 같다(update239, `WidgetViews.write`. 아이폰은 `PlaceLine`). 오늘 수업 행에서 강의실이 줄었어도 남은 자리에 드는 만큼 `걷기 6분` 이 보인다(update243. 아이폰은 update245 의 `WidgetText.rowLines`).
  스크린리더가 읽는 글은 누르는 덩이에 하나씩 두고(다음 수업의 수업 줄과 블록, 오늘 수업의 행) 자리가 모자라 줄이거나 뺀 것까지 넣는다(update243, `WidgetData.said`. 아이폰은 `WidgetText.saidNext`, `saidRow`).
  줄마다 두면 안 보이는 줄의 것은 읽지 않는다: 건물만 쓴 행의 출발 시각과 걷기, 다음 수업에서 빠진 강의실과 지각을 톡백이 건너뛰었다(QA 12/25).
  겹친 수업의 좁은 칸(세 글자가 안 들어간다)에는 과목명만 쓴다.
  위젯의 글에는 가운뎃점을 쓰지 않는다(update220, 사용자 12/17 '알림이나 위젯 문구들에서도 미들닷은 자제했으면 좋겠음', 글은 라이팅, 꼴은 디자인 214판. 앱 화면 안의 구분점은 그대로다). 한 줄에 나란히 두는 조각은
  `WidgetData.GAP`(글자 12 에서 8쯤)으로 띄우고, 스크린리더가 읽는 글은 쉼표로 잇는다(띄운 자리에서는 쉬지 않는다). 오늘 수업과 주간 시간표의 이름은 남는 자리에 둬서, 이름이 길면 이름이 줄고 날짜나 학기는 그대로다.
  `지금` 태그는 12sp(타입 표의 가장 작은 글), 끝난 수업 행은 글과 막대 모두 흐리게(막대 40%). 굵기는 bold 그대로(`sans-serif-medium` 은 안드로이드 11 아래에서 한글이 보통 굵기로 나올 수 있다).
- **다시 그릴 때 처음 모양부터**(update69): 런처는 같은 레이아웃이면 전에 펼친 화면을 버리지 않고 새 `RemoteViews` 의 바꿈만 다시 얹는다(`AppWidgetHostView` 의 재사용).
  그래서 `WidgetViews` 는 그릴 때마다 바뀔 수 있는 보이기를 먼저 레이아웃의 처음 모양으로 되돌린다(`NEXT_SHOWN`·`NEXT_HIDDEN` 등, 시험이 XML 과 견준다).
  update66~68 은 이걸 안 해서 `앱을 열면 대표 시간표가 보여요` 가 뜬 위젯은 자료가 들어온 뒤에도 그 글이 남을 수 있었다(위젯을 지우고 다시 놓으면 보였다).
- **위젯 고르는 화면**: 이름·설명은 `strings.xml`, 안드로이드 12 이상은 미리 보기 레이아웃(`widget_*_preview.xml`, 지어낸 보기), 그 아래는 앱 아이콘.
  동선 지도 미리 보기 그림(`widget_map_preview_art`)은 update79 부터 Play 그래픽 이미지와 같은 길(집 → 1 → 2, 기둥과 왼팔 끝 5, 가로대 둘 끝 4·3. 사용자 11/2 "그 지도 위젯
  미리보기 화면도 '샤' 모양으로 만들어 줘", 디자인 108판이 그린 벡터)이다. 지어낸 지도에 경로 선과 핀으로만, 그림은 스크린리더에 읽히지 않고 글·파일 이름에서 학교의 장소
  이름으로 부르지 않는다. 광고·유료 테마 전에는 바꾸거나 허락을 받는다(법무 10/22 조건): 그때 쓸 지어낸 길 판(update71 그림)을 `widget_map_preview_art_plain` 으로 남겨 두었다.
- 클라우드에서는 가짜 android 클래스로 `javac` 만 돌려 봤다. Actions `app` 의 APK 로 폰에서 본다(아래 '폰에서 볼 것' 8).

## 홈 화면 위젯 (iOS, update207)

안드로이드와 같은 넷을 WidgetKit 으로 짰다(사용자 12/17 "플레이 스토어에 올렸던 거랑 최대한 규칙성 있게 … 위젯이나 기능들 잘 되는지도 확인하고").
글, 색, 셈은 위 '홈 화면 위젯' 그대로이고 여기에는 다른 것만 적는다. iOS 17 부터 있다(앱은 15 부터 되고, 17 아래 기기에서는 위젯 목록에 나오지 않는다).

| 위젯 | 크기 | 안드로이드와 다른 것 |
| --- | --- | --- |
| 다음 수업 | 작은 것 | 안드로이드의 2×2 보다 낮아서(폰마다 148~170pt) 시각과 강의실을 한 줄로 합친 모양이 보통이다. 자리가 모자라면 `NextBody` 의 여덟 모양 가운데 들어가는 첫째를 쓴다. 작은 위젯은 누르는 곳이 하나뿐이라 어디를 눌러도 그 수업의 항목 시트다 |
| 오늘 수업 | 중간, 큰 것 | 행은 그 수업, 나머지는 그날의 동선 지도 |
| 주간 시간표 | 큰 것 | 칸과 그 아래의 줄은 그 수업, 나머지는 내 시간표 |
| 동선 지도 | 중간, 큰 것 | 그림을 앱이 미리 그려 둔다(아래) |

`app/ios/App/` 의 폴더 셋:

- `Shared/`: 앱과 위젯이 같이 쓰는 셈(화면 코드 없음). `WidgetData.swift`(무엇을 보일지, `WidgetData.java` 와 같은 셈), `WidgetTimeline.swift`(언제 바뀌는지), `WidgetMaps.swift`(어떤 지도 그림이 드는지), `WidgetStore.swift`(같이 쓰는 폴더)
- `Widgets/`: 위젯(타깃 `Widgets`, 앱 아이디 `com.ttwizard.app.widgets`). `Widgets.swift`(시스템과 잇는 곳), `WidgetViews.swift`(그림), `WidgetText.swift`(글), `Palette.swift`(색), `WidgetSample.swift`(고르는 화면의 보기)
- `Tests/`: 시험(타깃 `Tests`, 앱에 들어가지 않는다)

- **자료**: `WidgetPlugin.swift` 가 앱 연결이 넘긴 JSON 을 앱 그룹 `group.com.ttwizard.app` 안의 `widgets/data.json` 에 둔다. UserDefaults 로 나누지 않는다(개인정보 매니페스트에 까닭 `1C8F.1` 을 더 적어야 한다).
  앱 그룹은 권한 파일 둘(`App/App.entitlements`, `Widgets/Widgets.entitlements`)과 애플 개발자 사이트의 앱 아이디 둘에 있어야 한다(위 'TestFlight 에 올리기' 3). 서명하지 않고 지은 앱에는 그룹이 없어서 위젯이 자료를 못 본다.
- **다시 그리는 때**(`WidgetTimeline.swift`): 알람을 걸지 않는다. 앞으로의 그림을 시각과 함께 미리 넘기면 시스템이 그때 바꿔 보인다. 다음 수업과 오늘 수업은 수업이 시작하고 끝날 때와 0시에(한 번에 30개),
  주간 시간표는 그에 더해 지금 줄을 옮길 때 5분마다(36개), 동선 지도는 보일 날이나 머리 글이 바뀔 때만(그림 두 가지까지). 다 쓰면 시스템이 다시 묻는다. 그 횟수에는 하루 40~70번쯤의 한도가 있다.
  앱이 넘긴 자료가 전과 다르면 그때마다 넷을 새로 그린다.
- **동선 지도 그림**(`WidgetMaps.swift`, `app/src/widget-map.js`): 아이폰의 위젯은 메모리를 30 MB 쯤만 쓸 수 있어서 바탕 지도를 스스로 풀지 못한다. 그래서 앱이 켜져 있는 동안 앱 화면의 작업자가 그려
  (`RouteMap.java`·`DayMapBitmap.java` 와 같은 셈) `TTWWidget.putMap` 으로 넘기고, 위젯은 파일을 보이기만 한다.
  - 그려 두는 것: 지금 보이는 날과 앞으로 21일 안의 수업 날. 놓인 크기 먼저이고, 놓지 않은 크기는 가까운 수업 날 둘만. 같은 길, 크기, 색은 한 장이다. 기기 테마를 따르면 라이트와 다크 두 장.
  - 그리는 때: 앱을 켜고 4초 뒤, 켜 둔 동안 20초마다, 앱으로 돌아올 때와 내릴 때(8초까지 더 깨어 있는다). 바뀐 것이 없으면 아무것도 그리지 않는다.
  - 그림이 아직 없으면 `앱을 열면 지도가 보여요`. 방금 테마를 바꿔 그 색만 없으면 같은 날의 다른 색을 보인다. 앱 판이나 사이트의 지도가 바뀌면(update213) 모두 버리고 다시 그린다. 백업하지 않는다.
  - 한 장은 40만 화소까지다. 위젯 그림에는 넘으면 통째로 안 나오는 한도가 있고(기기마다 다르고, 알려진 낮은 값이 718,080) 출처 글은 그림에 넣지 않고 위젯이 얹는다.
- **색조와 스탠바이**: 홈 화면을 색조나 투명으로 꾸미면 시스템이 바탕을 빼고 글을 한 색으로 칠한다(`Ink.plain`). 지도는 제 색 그대로 둔다. 스탠바이는 검은 바탕이라 다크 한 벌을 쓴다.
- **글자 크기**: 기기 글자 크기를 따르되 0.85~1.3배까지다.
- **주간 시간표의 칸**(update209): 글의 줄을 `WidgetText.rows` 가 글자 폭을 재어 나눈다. SwiftUI 에 맡긴 첫 그림(12/17)에서는 겹친 수업의 반 칸에 `…` 만 남았고, 칸이 `Link` 안이라 둘째 줄이 가운데로 밀렸다.
  세 글자가 안 들어가는 칸은 좌우 여백을 1.5 로 줄이고 줄을 모두 과목명에 쓴다. 강의실은 0.85배까지 줄여 보고, 그래도 안 들어가면 건물만 둔다(잘린 호는 다른 호로 읽힌다).
  시각 선은 칸 뒤에 긋지 않는다(색조로 꾸민 홈 화면에서는 칸이 비쳐서 선이 글을 지나간다).
  격자 아래의 줄(update277)은 안드로이드와 같은 셈이고 `WeekRow` 가 그린다. 아래 여백만 12 라 줄이 있으면 6 이 남는다.
- **누르면**: 안드로이드와 같은 주소를 `widgetURL` 과 `Link` 로 앱에 넘기고, 앱 연결의 `launchUrl`·`ttw:open-url` 로 화면에 간다.
- **고르는 화면**: 보일 수업이 있으면 제 시간표, 없으면 지어낸 보기. 동선 지도의 보기 그림은 안드로이드 미리 보기와 같은 길이고 `python scripts/ios_widget_art.py` 가 `Widgets/Assets.xcassets` 에 만든다(`--check` 를 시험이 돌린다).
- **같은 셈이 두 벌이다. 고치면 둘 다 고친다.**
  - 안드로이드 자바를 고쳤으면 `python tests/ios_golden.py`(JDK)를 다시 돌린다. 지어낸 자료를 자바로 셈한 답을 `Tests/Fixtures/golden.json` 에 적고, Actions 에서 `GoldenTests.swift` 가 Swift 의 답과 견준다.
    그 파일이 옛것이면 `tests/test_ios_golden.py` 가 알린다.
  - 글, 색, 이벤트 테마의 기간은 `tests/test_ios.py` 가, 지도의 짜임과 색은 `tests/test_ios_map.py` 가 자바와 견준다. 아이폰에만 있는 것(언제 바뀌는지, 어떤 그림이 드는지, 폴더)은 `WidgetTests.swift` 가 본다.
- **그림 보기**: `app` 워크플로가 시뮬레이터에서 시험을 돌리면서(`scripts/ios_test.sh`) 위젯마다 폰 크기, 색, 글자 크기를 바꿔 그림을 찍는다(`ShotTests.swift`).
  실행 화면 아래 **Artifacts > tt-wizard-ios-shots**. 위젯 프로그램과 홈 화면을 거치지 않고 그림 코드만 찍은 것이라, 놓인 모습은 아이폰에서 본다(아래 '폰에서 볼 것'의 아이폰).

## 기기에 둔 값의 사본 (iOS, update265)

아이폰의 웹뷰는 추적 방지 기능(ITP)으로 이 앱의 저장 공간을 통째로 지울 수 있다(법무가 12/26 에 다른 것을 보다가 찾았다). 로그인하지 않은 사람은 저장한 시간표를 잃는다.
그래서 화면의 기록(localStorage 의 `ttw.` 열쇠들)을 앱 폴더의 파일에 한 벌 더 둔다. 1.0.7 부터다.

- **웹뷰가 하는 일**(WebKit 레포의 `safari-7626-branch` 에서 읽었다. 기기에서 지워지는 것을 본 적은 없다)
  - 모든 앱의 웹뷰에 기본으로 켜져 있다(`FirstPartyWebsiteDataRemovalMode::AllButCookies`). 호스트만 견주므로 앱 화면의 주소 `capacitor://localhost` 도 든다.
  - 마지막으로 누르거나 글자를 친 뒤 웹뷰를 켠 날이 서른 날이 되면(iOS 17 까지는 이레) localStorage 와 IndexedDB 를 지운다. 앱을 켜고 몇 초 뒤에 하므로 **켜 둔 동안** 없어진다.
    한 번이라도 누르면 다시 센다. 켜면 시간표가 바로 보이는 앱이라, 보기만 하고 닫는 사람이 걸린다.
  - 화면에는 알리지 않는다. 들고 있던 값을 비울 뿐(`StorageAreaMap::clearCache`) `storage` 이벤트가 없어서, 다음에 읽을 때 비로소 비어 있다.
  - 앱이 끌 수 없다. `navigator.storage.persist()` 는 보지 않고, `WKAppBoundDomains` 의 예외는 꺼져 있고(`isAppBoundITPRelaxationEnabled`), 나머지는 비공개 API 와 회사가 관리하는 기기의 설정이다.
- **앱이 하는 일**(`native.js` '기기에 둔 값의 사본', `KeepPlugin.swift`)
  - 사본은 앱만 보는 폴더(Application Support)의 `kept.json` 하나다. 10초마다와 앱을 내릴 때 바뀐 것이 있으면 통째로 바꿔 넣는다. 기기 밖으로 보내지 않는다. 앱을 지우면 같이 지워지고, 기기 백업에는 웹뷰의 저장 공간처럼 들어간다.
  - 지워졌는지는 `ttw-kept` 라는 열쇠로 안다. 화면은 이 열쇠를 건드리지 않으므로, 없으면 통째로 지워진 것이다(처음 켠 때도 없다).
  - 켜 둔 동안 지워지면 마지막으로 본 기록을 그대로 다시 적고, 그사이 빈 것을 읽은 화면이 다시 읽도록 `storage` 를 알린다. 살피는 때는 2초마다, 누르거나 글자를 칠 때(화면보다 먼저 듣는다), 앱으로 돌아올 때와 내릴 때다.
  - 지워진 채로 꺼졌으면 다음에 켤 때 파일에서 되살리고 `TTW_APP.restored` 로 알린다. 화면이 한 번 새로 연다(`docs/timetables.md` '기기에 두기').
  - 파일을 못 읽으면(기기를 다시 켜고 잠금을 아직 풀지 않았을 때 등) 되살리지도 적지도 않고 다음에 켤 때 다시 본다. 빈 기록으로 사본을 덮지 않는다.
  - 로그인은 되살리지 않는다. 토큰을 파일에 두지 않으려는 것이다. 로그인한 사람의 시간표는 서버에도 있어서 다시 로그인하면 된다. 맞추던 중에 지워져도 서버의 시간표를 지우지 않는다: 맞춘 기록이 없으면 맞추기를 그만둔다(`account.js` 의 `still`).
- **시험**: `tests/native_runner.mjs` 의 `keep`(지워지는 때마다, 파일이 잠겼을 때, 못 적었을 때), `scripts/ios_tour.py` 의 '지워진 기록'(시뮬레이터에서 저장 공간을 비운다).

## 나이대 확인 (iOS, update285)

미국 몇 개 주의 법은 앱이 앱스토어가 알려 주는 나이대를 묻고 따르게 한다(법무 12/28). 텍사스는 시행 중이고 캘리포니아와 앨라배마는 2027년 1월 1일, 유타는 5월 6일, 루이지애나는 7월 1일부터다.
미국 앱스토어에는 12/28 에 열었다(사용자 '미국 앱스토어도 올려줘').

- **누구에게**: 애플이 정한다. 계정과 사는 곳을 보고 답하는 `AgeRangeService.shared.isEligibleForAgeFeatures`(iOS 26.2 부터)가 참인 사람에게만 묻는다. 앱에는 주 이름을 적지 않는다.
  한국에서 쓰는 사람에게는 아무것도 뜨지 않는다.
- **언제**: 앱을 받아 처음 켰을 때 한 번(`native.js`. 로그인하지 않는 사람에게도 묻게 되어 있어서다. 답은 쓰지 않는다)과 로그인할 때마다(`account.js` 의 `signIn` 이 `TTW_APP.tooYoung()` 을 부른다).
  계정을 지우려고 다시 로그인할 때는 묻지 않는다.
- **답을 쓰는 곳**: 13세 미만이면(가장 낮은 나이가 비어 있다) 로그인 창을 열지 않고 `TOO_YOUNG` 을 낸다. `만 14세 이상이에요`를 켰어도 그렇다. 애플이 다른 나이대로 답할 수 있어서 가장 높은 나이가 13세 이하인 것도
  같이 본다(`AgeGate.swift`). 나머지 나이대, 알려 주지 않은 사람, 못 물은 때(옛 iOS, 오류, 3초 안에 답이 없음)는 전과 같다.
- **버리기**(꼭): 받은 나이대는 `AgePlugin.swift` 안에서 참거짓 하나로 바꾸고 버린다. 기기와 서버에 두지 않고, 기록과 의견 보내기의 앱 정보에도 넣지 않는다. 기기에 남는 것은 처음에 물었다는 표시(`ttw-age`)뿐이다.
  저장하거나 보내게 되면 처리방침과 App Store 의 앱 개인정보부터 고쳐야 한다.
- **권한**: `App.entitlements` 의 `com.apple.developer.declared-age-range`. 앱 아이디에도 켜져 있어야 서명된다(위 'TestFlight 에 올리기' 3). 이것이 든 판을 심사로 보낼 때 연령 등급 설문의 Age Assurance 를 `Yes` 로 바꾼다(등급은 4+ 그대로다).
- **옛 iOS**: 이 틀(`DeclaredAgeRange`)은 iOS 26 에 생겼고 앱은 iOS 15 부터 깔린다. 없어도 되는 틀로 걸려 있어야 옛 기기에서 앱이 켜지므로, `scripts/ios_archive.sh` 가 묶은 앱에서 그것을 보고 아니면 멈춘다.
- **시험**: `Tests/AgeTests.swift`(나이대 읽기), `tests/native_runner.mjs` 의 `age`, `tests/login_runner.mjs` 의 `young`. 묻는 창은 못 봤다. 미국 계정이 있어야 뜨고, 애플의 시험 환경(Sandbox Apple Account 와 기기의 개발자 설정)에서
  텍사스와 13세 미만을 흉내 낼 수 있다(https://developer.apple.com/documentation/declaredagerange/requesting-people-share-their-age-range-with-your-app).

## 앱 안 업데이트 (안드로이드, update118)

사용자 11/15 16:36 '업데이트가 있다고 알려 주는 창, 지금 만들어'. 웹은 서비스 워커가 바뀌면 '새 버전이 있어요 · 새로고침'(프론트엔드)이고, 앱의 자료는 켤 때 웹에서
새로 받는다(update105). 앱 자체(네이티브·묶은 화면 코드)의 새 판은 Google Play 의 앱 내 업데이트(Play In-App Updates, `com.google.android.play:app-update` 2.1.0)로 알린다.
`UpdatePlugin.java`(TTWUpdate)·`UpdatePolicy.java`, 화면 연결은 `native.js` 의 `TTW_APP.appUpdate`.

- **흐름**: 앱이 앞에 올 때(켤 때 3초 뒤, 돌아올 때 1.5초 뒤) Play 에 새 판이 있는지 묻고, 있고 받는 중이 아니며 물어도 되면 상태에 `ask: true` 를 실어
  화면이 우리 모양의 묻는 팝업을 띄운다(update154, 사용자 11/26 '업데이트 창도 우리 스타일로', 프론트엔드 ui164). Play 의 업데이트 창은 모양을 못 바꿔서
  앱이 스스로 띄우지 않는다. 팝업의 [업데이트]는 Play 스토어 앱의 이 앱 페이지(없으면 웹의 Play 페이지)를 연다(`openStore`, 다른 앱들과 같은 길).
  Play 의 창(유연한 업데이트: Play 가 뒤에서 받고 앱은 그대로 쓴다)은 화면이 `start()` 를 부를 때만 뜬다. 앱을 막는 즉시 업데이트(IMMEDIATE)는 쓰지 않는다.
  update154 의 네이티브만 먼저 나간 앱은 아무것도 묻지 않으므로 ui164 와 같은 판으로 낸다(화면은 `openStore` 가 있을 때만 팝업을 쓴다).
- **묻는 횟수**: 같은 판(versionCode)은 하루 한 번, '나중에'·닫기를 고르면 어느 판이든 3일 쉰다(`UpdatePolicy`, JUnit `UpdatePolicyTest`: `app` 워크플로가 같이 돌린다).
  기기 시계가 거꾸로 가면 지난 기록은 없는 것으로 본다. 기록은 이 기기 SharedPreferences `ttw_update`(askedCode·askedAt·declinedAt)에만.
  화면이 팝업을 띄우면 `shown()`(그 판의 askedCode·askedAt), [닫기]·뒤로 가기면 `later()`(declinedAt)를 부르고, 그러면 `ask` 가 꺼진다.
- **깔기**: 다 받으면 화면에 알리고(`ttw:app-update`, status `downloaded`), 화면이 '다시 시작'을 부르면(`complete`) Play 가 화면을 덮고 깐 뒤 앱을 다시 연다.
  화면이 묻지 않아도 사용자가 앱을 내리면(홈·다른 앱·뒤로 가기로 닫기) Play 가 조용히 깐다(Play 문서: 앱이 뒤에 있을 때 부르면 화면을 가리지 않고 깐다). 다음에 켜면 새 판이다.
  이 앱이 연 창(사진 고르기·공유 시트·로그인·링크·설정)에 간 것과 화면이 꺼진 것은 내린 것으로 보지 않는다: 돌아왔을 때 앱이 처음부터 다시 뜨면
  고르던 사진·로그인이 끊긴다. 앱이 창을 여는 길(`AppActivity` 의 `startActivityForResult`·`startIntentSenderForResult`, `startActivity` 도 여기로 온다)에서 적고
  앱이 앞에 돌아오면(`onResume`) 푼다. 안 돌아오면 30분까지만 그렇게 본다(`AppActivity.leftForOwnWindow`, update194. 전에는 연 지 3초 안에 가려진 것만이라
  공유 시트에서 보낼 앱을 오래 고르면 놓쳤다).
- **화면 연결**(`native.js` 머리 주석): `state()` → `{status, versionCode, staleDays, progress, ask}`(status: none·available·pending·downloading·downloaded·installing·failed),
  `last`, `shown()`·`later()`(→ 상태), `openStore()`(→ `store`·`web`, 못 열면 null), `start()`(물음 규칙을 타지 않고 Play 의 창 → `result`: accepted·declined·failed·none),
  `complete()`, `window` 의 `ttw:app-update`(detail = 상태, 바뀔 때마다. `ask` 가 바뀔 때도). 받은 뒤의 '다시 시작' 알림은 프론트엔드(공유 폴더 `요청_프론트엔드.md` 11/15).
- **안 되는 곳**: Play 스토어에서 받지 않은 앱(`app` 워크플로의 디버그 APK, 직접 깐 APK)이나 Play 스토어가 없는 기기는 Play 가 답하지 않아 늘 `none` 이다. iOS 에는 없다.
  묻는 코드는 깔린 앱에 있어야 해서, 이 판을 깐 사람은 이 판 다음 판부터 창을 본다.
- **자료**: 개발자에게 가는 것은 없다. Play 문서의 데이터 보안 표(in-app updates): Play 가 기기 정보·앱 판·깔린 모듈과 애셋 팩 목록을 새 판이 있는지와 크기를 셈하려고 받고,
  암호화하며 제3자에게 넘기지 않고 정해진 보관 기간 뒤 지운다(https://developer.android.com/guide/playcore/in-app-updates '데이터 보안', 11/15 확인). 데이터 보안 신고는
  개발자가 정한다고 적혀 있다(법무에 넘김, 공유 폴더 `요청_법무.md`).
- **라이선스**: Play Core Software Development Kit Terms of Service(https://developer.android.com/guide/playcore/license, 2020-09-24 판: 라이브러리는 앱에 넣어서만 배포하고
  고치지 않는다). 고지문은 `licenses/google.txt`(`scripts/google_notices.py` 가 `com.google.android.play` 도 모은다. 약관 글도 라이브러리가 싣는 고지문 안에 있다).
- **폰에서 보기**: Play 내부 테스트에서 이 판(또는 뒤 판)을 깐 폰에서, 더 높은 versionCode 를 내부 테스트에 올린 뒤 Play 스토어 앱의 TT Wizard 페이지를 한 번 열고
  (업데이트는 누르지 않는다) 앱을 켠다 → 3초 뒤 상태에 `ask` 가 오고 화면의 묻는 팝업(ui164). [업데이트]는 Play 스토어의 TT Wizard 페이지를 열고,
  [닫기]·뒤로 가기는 3일 동안 다시 묻지 않는다. 팝업을 띄운 판은 하루 뒤에 다시 묻는다. 디버그 APK 는 Play 가 답하지 않아 팝업이 안 뜬다.

## 앞으로 기능을 만들 때 (법무 10/22)

- GitHub Pages 에서 받는 JSON 으로 기능을 켜고 끄거나(원격 플래그) 웹 묶음을 바꾸는 구조는 만들지 않는다. 자료로 쓰는 JSON(편람 등)은 괜찮다
  (Apple 2.5.19 는 숨긴 기능을 앱 삭제 사유로 넣었고, Play 도 스토어 업데이트가 아닌 방법으로 앱을 바꾸는 것을 막는다).
- 강의 변경 알림·수업 알림: FCM 대신 기기가 JSON 을 보고 로컬로 알린다(WorkManager). 정확한 알람은 쓰는 사람이 폰 설정에서 켜는
  `SCHEDULE_EXACT_ALARM` 까지만 쓴다(update212, 법무 12/17: 된다. 꺼 둔 사람에게도 전처럼 알리고, 켜 달라고 되풀이해 묻지 않는다. 정책에 따로 적힌 신고는 없다. `USE_EXACT_ALARM` 은 정확한 알람이 핵심인 앱만).
- 스크린샷 가져오기: 사진 선택 도구(Android Photo Picker, iOS 시스템 피커)로 고른 그림만 받아 기기 안에서 읽는다. 캘린더 내보내기: `.ics`·공유 시트.
  그러면 사진·캘린더 권한과 Play 신고가 필요 없고 '수집 없음'이 그대로다. FCM·클라우드 OCR 을 쓰면 처리방침(국외 처리위탁)과 iOS 개인정보 라벨이 바뀐다.
- ML Kit 처럼 `.so` 가 든 라이브러리를 넣으면 16 KB 페이지 크기와 데이터 보안(진단 전송)을 같이 본다.
- 로고·아이콘 원본 폴더를 저장소로 옮길 일이 생기면 MIT 코드와 다른 폴더에 두고 그 폴더 README 에 'MIT 대상 아님'을 적는다
  (GitHub 약관 D.6: 라이선스가 있는 저장소에 보탠 것은 같은 조건으로 본다).

## 아이콘

디자인 세션 판(규칙 '로고' > '앱 아이콘 파일')을 `app/assets/icons/` 에 두고 `python scripts/app_icons.py` 로 만든다(Pillow).

- 안드로이드 적응형 아이콘: 앞면·단색(Android 13 테마 아이콘)은 108dp 층 가운데 72dp(사방 16.7 % 여백), 뒷면은 층 전체
  (보이는 72dp 판을 가운데에 두고 바깥 18dp 는 판을 거울로 비춰 채운다. update108: 흰 기본 뒷면은 전과 같고 크리스마스 땡땡이는 끝까지 이어진다).
  기기가 다크여도 이 라이트 판만 쓴다(디자인 126판, 사용자 11/13 밤: 홈 화면과 시작 화면 아이콘 모두. update106 에서 `mipmap-night-*` 아이콘 층을 뺐다. 시작 화면 바탕만 다크면 #16171B).
  안드로이드 7.x(API 24·25)는 `ic_launcher.png`(웹 `icon-512.png`)·`ic_launcher_round.png`.
- iOS: `AppIcon` 1024 한 장(알파 없음). Dark 모양 칸에도 같은 라이트 판.
- Play 등록 아이콘(`play-icon-512.png`)과 App Store 등록 아이콘은 콘솔에 따로 올린다.
- 디자인 세션이 아이콘을 다시 내면 `디자인·홍보\브랜드\v3\app-icons` 의 같은 이름 파일로 덮어쓰고(`legacy-icon-512.png` 는 거기의 `icon-512.png`) 스크립트를 다시 돌린다.
  바뀐 층에서 나오는 파일만 달라져야 한다(전부 달라지면 Pillow 판이 달라 PNG 가 다르게 써진 것이니 화소로 견줘 본다).
  지금은 10/5 판이다: 모자의 옅은 띠를 뚫린 띠로 바꿨고(작은 아이콘에서 모자 모양이 잘 안 보여서) 뒷면 층 둘은 10/1 판 그대로라 거기서 나오는 10장은 그대로였다.

### 폰 알림 (안드로이드, update109)

법무 11/13(정보만, 학교 공지처럼 보이지 않게, 바뀜 알림엔 '수강편람 … 기준'과 '수업 공지도 확인해 주세요', 잠금 화면 공개 판, 채널 둘),
디자인 '폰 알림' 01(설정)·02(알림 모양, 작은 아이콘 `ic_stat_tt`, 색 #415FEC). 서버 없이 기기 안에서만 알린다(알림 서버·토큰 없음). 처리방침 11/27 판 뒤에 화면이 켠다.

- **수업 알림**(채널 `class`): 대표 시간표 수업마다 출발 시각 lead 분 전(출발할 때·5·10(처음)·15·30분 전). 출발 시각은 다음 수업 위젯과 같은 셈이다
  (첫 수업은 출발·도착 지점에서 걷는 분만큼 앞, 앞 수업에서 오면 시작 − 걷기 + 지각, 걷는 시간을 모르면 시작 시각, 같은 건물이면 알리지 않음).
  제목 `유전학, 10:18 출발`(걷는 시간을 모르면 `유전학, 10:30 시작`), 글 `12분, 25동에서 83동 201호까지`(첫 수업이거나 앞 건물을 모르면 `12분, 83동 201호까지`, 지각이면 `18분, 301동 105호까지, 3분 지각`, 강의실이 없으면 `12분 거리`). 누르면 위젯처럼 그 항목 시트.
  제목은 과목명이 먼저고 접혀도 펼쳐도 같다(update225, 사용자 12/19 '과목명을 먼저 쓰자', 디자인 218판: 2026년 2학기 학사 분반의 이름으로 재면 폭 360인 폰의 접힌 알림에서 이름이 다 보이는 것이 75%에서 96%가 된다. 이름이 긴 분반은 끝의 출발 시각이 잘리지만 펼치면 보인다). 시작 시각은 쓰지 않는다.
  글은 걷는 분이 먼저고 `걷기` 를 쓰지 않는다(update226, 사용자 12/19 '밑에 설명에 걷기는 빼고, 시간이 먼저 오는 걸로 바꾸자', 디자인 220판). 위젯의 `걷기 12분` 과 앱 화면은 그대로다.
  접힌 글에는 `25동에서` 를 넣지 않는다(`ClassAlerts.lineOf`, update220, 디자인 12/18, 220판). 지각은 뒤에 둬서 접혀 있으면 잘린다(사용자 12/18 이 그림을 보고 골랐다). 아이폰은 펼친 글 하나다.
  셈은 `ClassAlerts.java`(위젯 자료 WidgetData 로, 안드로이드 코드 없이 시험한다). 날은 위젯과 같다: 위젯 자료의 개강일~종강일에서
  수업 없는 날을 뺀 날(학사 일정이 아직 없는 학기는 어림 기간).
- **수업 알람을 거는 때**(`ClassAlerts.wake`, QA 12/17): 폰 설정의 '알람 및 리마인더'가 켜져 있으면(update212, `Notifier.exact`) 정확한 알람 하나를 딱 알릴 때에 건다
  (`setExactAndAllowWhileIdle`). 앱을 며칠 안 열어도 시스템이 미루지 않고 아래의 몫으로 세지도 않는다([알람 서비스 소스](https://android.googlesource.com/platform/frameworks/base/+/refs/tags/android-16.0.0_r1/apex/jobscheduler/service/java/com/android/server/alarm/AlarmManagerService.java)의
  `isExemptFromAppStandby`. QA 가 안드로이드 17에서 8일 넘게 안 연 앱으로 봤을 때 08:39 알림이 08:39:02 에 왔다). 1분 뒤에는 창 알람을 받침으로 둔다: 제때 울리면 다시 걸면서 치워지고,
  그 설정을 끄면 안드로이드가 정확한 알람만 지우고 앱을 끄므로 받침이 남아 다시 걸어 준다.
  - 그 설정(`SCHEDULE_EXACT_ALARM`)은 안드로이드 12와 13에서는 켜진 채로 깔리고, 14부터는 꺼진 채로 깔려서 쓰는 사람이 켠다(묻는 창은 없다). 11 이하에는 없어서 아래처럼 건다.
    켜면 시스템이 앱에 알려 주고(`WidgetUpdater` 가 받아 다시 건다) 앱으로 돌아올 때도 다시 건다.
- **그 설정이 꺼진 폰**(update208): 시스템은 알람을 창(늦춰도 되는 시간) 안에서 다른 앱의 알람에 얹어 울리고,
  얹을 것이 없으면 창 끝에 울린다(안드로이드 12 부터. 그 앞은 창이 시작할 때). 전에는 창의 시작을 알릴 때에 둬서 켜 둔 폰에서도 늦었고, 깊이 잠든 폰에서는 출발한 뒤에 왔다.
  이제 창의 끝이 알릴 때가 되게 알람 둘을 건다: `setAndAllowWhileIdle`(깊이 잠든 폰에서도 온다. 창은 시작까지 남은 시간의 75%, 한 시간까지)과 `setWindow`(창 10분까지), 둘 다 `RTC_WAKEUP`.
  먼저 온 것이 5분(`EARLY_MIN`) 안으로 이르면 그 자리에서 알리고, 더 이르면 남은 시간으로 둘 다 다시 건다(남은 시간이 번번이 절반 아래로 줄어 알림 하나에 다섯 번까지 깬다).
  출발 뒤 7분(`GRACE_MIN`)이 지난 것은 알리지 않는다.
  - 앱을 하루 넘게 안 열면 시스템이 이 앱의 알람을 한 시간에 두 번이나 한 번만 울려 준다(대기 버킷 '자주'와 '드물게', [한도 표](https://developer.android.com/topic/performance/power/power-details)).
    그때는 알릴 때 앞뒤 5분의 창 하나로 한 번에 알린다. 한 번뿐일 때는 편람을 받아 볼 때가 그 앞 한 시간에 걸리면 그 뒤로 미룬다(`ClassAlerts.clear`).
  - 앱을 8일 넘게 안 열면 하루에 한 번만 울려 준다(대기 버킷 '제한' 45. 방학 뒤 개강 첫날이 그렇다). 두 시간 앞에 먼저 깨면 그날 몫을 써 버려서, 앞에서 깨지 않고 알릴 때 앞뒤 5분의 창 하나만
    걸고 편람은 수업 알림 앞 이틀에는 받아 보지 않는다. 다음 수업이 일주일 넘게 남았을 때도 그렇게 건다(그때는 '제한'일 수 있다). 위젯을 놓은 폰은 늘 쓰는 앱으로 쳐서 걸리지 않는다.
  - 다음 알림은 60일 앞까지 찾는다(`HORIZON_DAYS`. 다음 학기 시간표를 짜 두고 방학 동안 앱을 안 연 폰도 개강 첫날에 알린다. update208 전에는 21일).
  - 알림이 오는 때(`NotifyCheck` 가 시스템의 규칙을 흉내 내어 분마다 셈한 것): 켜 둔 폰은 5분 이른 때~제때, 깊이 잠든 폰은 5분 이른 때~4분 늦은 때, 앱을 오래 안 연 폰은 앞뒤 5분
    (깊이 잠들어 있으면 '제한'인 폰에는 늦게 와서 못 알릴 수 있다).
- **갤럭시가 앱을 재우는 것**(update255, QA 12/18, 디자인 219판): 갤럭시는 사흘쯤 안 쓰고 배터리를 쓰는 앱을 절전 상태로 보내 알람을 묶고, 16일 안 쓴 앱을 초절전 상태로 보낸다
  (열기 전에는 알림도 못 보낸다, [삼성 개발자 문서](https://developer.samsung.com/mobile/app-management.html)). 막는 길은 쓰는 사람이 앱을 `절전 예외 앱` 에 넣는 것뿐이고, 들어 있는지는 앱이 알 수 없다.
  그 목록을 열 수 있는 갤럭시에서는 `state` 가 `sleep: true` 를 주고(`Notifier.awake`. 매니페스트 `<queries>` 에 `com.samsung.android.lool`), 알림 화면의 `절전 예외 앱에 넣기` 가 `settings("sleep")` 으로 연다(못 열면 이 앱의 정보 화면).
  앱을 12일 넘게 안 연 갤럭시에서는 수업 알림의 펼친 글 끝에 `앱을 한 번 열면 알림이 계속 와요` 를 붙인다(`ClassAlerts.reminded`. 접힌 글에는 없다. 연 때는 앱이 보일 때마다 이 기기에 적는다).
- **편람 알림**(채널 `book`): 하루 두 번(아침 8시·18시 반 무렵, `setWindow(RTC)` 한 시간 창, 기기를 깨우지 않는다) `data/notify.json` 을 받아(15초, 512 KB 까지)
  새 학기 수강편람(`2027년 1학기 수강편람이 나왔어요`)과 대표 시간표 과목의 시간·강의실 바뀜·빠진 분반을 알린다. 시간이 정해지지 않은 강의도 본다(update277. 전에는 빠져서 그 강의의 시간이 정해져도 알리지 않았다).
  하나면 `유전학 강의실이 바뀌었어요` + 세 줄 `81동 101호에서 83동 201호로`(사용자 12/17) / `수강편람 11월 20일 09:00 기준` / `수업 공지도 확인해 주세요`, 여럿이면 `담은 과목 3개가 바뀌었어요` + 과목 이름들(쉼표) / 기준 / 같은 줄(update220).
  바뀐 것이 24자를 넘으면 `에서` 뒤에서 줄을 나누고(시간이 바뀌면 대개 그렇다), 접힌 알림에는 새 값이 있는 줄만 둔다(`BookNews.Note.line`. 안드로이드는 접힌 글의 줄을 한 줄로 붙인다). 안 정해졌던 것이 정해졌으면(`강의실 미정`, `시간 미정`) `유전학 강의실이 정해졌어요` + 새 값만.
  펼친 알림의 글은 띄어쓰기에서만 줄이 바뀐다(`Wrap.java`, QA 12/23. 시스템이 그려서 위젯처럼 `lineBreakWordStyle` 을 줄 수 없어, 줄을 못 바꾸는 글자를 끼운다). 제목은 마지막 낱말만 잇는다.
  처음 받을 때는 지금 것을 본 것으로 두고 알리지 않는다. 밤 10시~아침 8시에는 받아 보지도 알리지도 않는다(알람이 밤에 늦게 와도 아침 8시 무렵에 다시). 셈은 `BookNews.java`.
- **계정 알림**(채널 `account`, update219, 사용자 12/17 '알림까지도', 디자인 '폰 알림', 글은 라이팅): 이용이 제한된 본인에게 앱을 켜지 않아도 알린다. 정지(임시 닉네임까지 같이여도)는
  `친구 기능 일부가 정지됐어요` + `1월 7일 14:32까지예요. 사유는 앱에서 확인해 주세요.`, 임시 닉네임만이면 `닉네임이 임시 닉네임으로 바뀌었어요` + `앱에서 사유를 보고 새 닉네임을 정해 주세요`. 누르면 친구 탭(이용 제한 카드).
  - 알림을 보내는 서버가 없어서, 편람을 받아 보는 김에 하루에 한 번 본인의 `restrictions/{uid}` 를 읽는다(`Notifier.checkLimit`, 셈은 `LimitNews.java`). 그래서 로그인했고 편람 알림이 켜져 있고 알림을 허용한 사람만 받고,
    이것 때문에 권한을 묻거나 스위치를 더하지 않는다. 제한마다 한 번이고 앱에서 이미 본 제한은 알리지 않는다. 채널은 처음 보낼 때 만든다(제한된 적이 없는 사람의 폰 설정에는 안 보인다).
  - 로그인은 웹 화면 안의 Firebase SDK 에만 있다. 그래서 켜는 날부터 로그인한 계정의 uid 와 refresh token 을 `account.js` 가 앱에 맡기고(`TTW_APP.limit`), 앱은 그것으로 id 토큰을 받아 Firestore REST 로 묻는다. 달라고 하는 칸은
    `rename`, `from`, `days` 와 프로필의 `nick` 뿐이다(사유는 받지 않는다).
  - 맡은 것은 기기 백업에 들어가지 않는 폴더의 파일 하나(`limit.json`)에만 두고, 로그아웃하거나 계정을 지우면 지운다. 다른 기기에서 계정을 지워 로그인이 안 되면(400) 앱이 스스로 지운다(법무 12/17).
  - 앱이 꺼져 있을 때 묻는 것은 2026년 12월 31일 0시부터다(`LimitNews.FROM`, `account.js` 의 `RESTRICT_FROM` 과 같은 날. 시험이 본다). 그 전의 처리방침에는 이 접속이 없다.
  - 웹 API 키를 사이트 주소로 묶거나(HTTP 리퍼러) App Check 를 켜면 이 길이 막힌다. 그때는 이 요청부터 고친다.
- **처음 값**(디자인 129판 ①, update111): 편람 알림 켜짐·수업 알림 꺼짐·알림 시각 출발 10분 전. 편람 알림을 저절로 켜는 것은 처리방침 11/15 판 시행일(`BookNews.DEFAULT_ON_FROM`)부터다
  (사용자 11/16 '편람 알림은 켜 두는 걸 기본으로', update119. 처음엔 11/27 판 시행일이었다). 걷는 시간을 모르는 수업(출발·도착 자리가 없는 첫 수업, 강의실 미정)은 제목 `10:30 유전학 시작`, 글 강의실(없으면 `강의실 미정`).
  누르면: 수업·하나 바뀜 → 그 항목 시트, 새 학기 → 그 학기 시간표, 여럿 바뀜 → 시간표(위젯과 같은 `#tab=mine&sem=…&tt=…&item=…` 주소).
  - `notify.json`(export_web `export_notify`): `{v, terms: [{id, name}](편람이 있는 학기 여섯, 새 것이 앞), changes: [{id: '2026-11-13_0008', term, basis, sections: {열쇠: {what, now, was}}}]}`. 글은 `월수 10:30~11:45 83동 201호` 꼴이다(`meetings_text`. 알림에만 쓴다).
    바뀜은 `data/changes/`(sync.py) 가운데 최근 30일, 수업(시간·곳) 바뀜과 빠진 분반만. 학기는 바뀜 파일의 `term`(update109 부터 sync.py 가 적는다), 없으면 같은 분의 `data/stats.csv` 줄.
    sync 는 지금 편람 한 학기만 받아서, 새 학기 편람이 나오면 그전 학기의 바뀜은 더 오지 않는다.
- 잠금 화면: `VISIBILITY_PRIVATE` + 공개 판(`수업 알림` 과 `곧 출발 시각`, `편람 알림` 과 `수강편람 소식`, `계정 알림` 과 `계정 소식`). 폰 설정의 '민감한 내용 숨기기'가 먹는다.
- 권한: `POST_NOTIFICATIONS`(안드로이드 13 이상, 과목이 든 시간표가 처음 보일 때 한 번, 그 뒤에는 권한이 없는 채로 알림 화면의 스위치를 켤 때 `TTW_APP.notify.request()` 로 묻는다)와
  `RECEIVE_BOOT_COMPLETED`(update208, 묻지 않는 일반 권한), `SCHEDULE_EXACT_ALARM`(update212, 쓰는 사람이 폰 설정의 '알람 및 리마인더'에서 켜고 끈다. 꺼져 있어도 알림은 온다).
- 다시 거는 때: 앱이 위젯 자료를 넘길 때(`WidgetPlugin`, 앱을 켜고 내릴 때), 설정을 바꿀 때(`NotifyPlugin.update`), 앱으로 돌아올 때(`NotifyPlugin.handleOnResume`: 폰 설정에서
  알림을 켜고 온 때. update208), `WidgetUpdater` 가 받을 때(위젯 알람, 기기 시각 바뀜, 앱 업데이트, 폰을 켰을 때. 폰을 끄면 걸린 알람이 지워진다. update208. '알람 및 리마인더'를 켰을 때, update212).
- 화면 연결: `TTW_APP.notify`(state·request·settings·set, `LEADS`) — `app/src/native.js` 머리 주석. `settings("class" | "book")` 은 폰에서 그 종류만 꺼 뒀으면 그 종류의 화면을
  바로 연다(`ACTION_CHANNEL_NOTIFICATION_SETTINGS`, update208. 앱 알림이 다 꺼져 있거나 종류를 안 주면 앱 알림 설정).
  `state` 의 `exact` 는 '알람 및 리마인더'가 켜졌나이고(그런 설정이 없는 폰과 앞 판에는 없다), `settings("exact")` 가 그 설정을 연다(update212). 값(켜짐·시각·본 바뀜)은 이 기기 SharedPreferences `ttw_notify` 에만.
- 폰에서 볼 것: 아래 '폰에서 볼 것' 11.

### 폰 알림 (iOS, update207)

알리는 것, 글, 처음 값은 위 '폰 알림'과 같다(`ClassAlerts.swift`·`BookNews.swift`·`LimitNews.swift`, 같은 답인지는 `GoldenTests.swift`). 알림 서버와 푸시 토큰도 똑같이 없다. 다른 것은 거는 방법이다(`Notifier.swift`).

- **수업 알림**: 앞으로 60일 안의 알림을 이른 것부터 56개까지 시스템에 미리 예약한다(한 앱이 64개까지 예약할 수 있고, 나머지는 편람 알림 몫이다). 예약한 것은 앱이 꺼져 있어도 그 분에 온다.
  다시 채우는 때: 앱을 켤 때와 돌아올 때, 위젯 자료나 설정이 바뀔 때, 날이나 시간대가 바뀔 때, 시스템이 뒤에서 깨울 때. 하루에 수업이 넷이면 수업하는 날로 14일치(3주 가까이)라, 그보다 오래 앱을 한 번도 안 열고 시스템도 깨우지 않으면 끊긴다.
- **편람 알림**: 앱으로 돌아올 때와 시스템이 뒤에서 깨울 때 `data/notify.json` 을 받아 본다. 뒤에서 깨우는 것은 `BGAppRefreshTask`(`com.ttwizard.app.refresh`)로 아침 8시나 저녁 6시 반 뒤에 깨워 달라고 부탁하는 것이고,
  실제로 깨우는 때와 횟수는 시스템이 앱을 쓰는 버릇을 보고 정한다. 앱을 위로 밀어 껐거나 저전력 모드이거나 설정에서 '백그라운드 앱 새로 고침'을 껐으면 깨우지 않는다.
  마지막으로 본 지 세 시간이 안 됐거나 밤 10시~아침 8시면 받지 않는다(안드로이드와 같다).
- **계정 알림**(update219): 시스템이 뒤에서 깨웠을 때만 본인의 이용 제한을 묻는다(`Notifier.checkLimit`). 앱을 연 사람에게는 앱이 알린다. 맡은 로그인은 이 앱만 읽는 Application Support 의 `limit.json` 에 둔다
  (앱 그룹이 아니다. 백업하지 않고, 폰을 켠 뒤 한 번 잠금을 풀어야 읽힌다).
- **권한**: 폰이 묻는 것은 알림 하나다(배너와 소리, 배지는 쓰지 않는다). 아이폰은 한 번만 물을 수 있어서, 거절한 뒤에는 `TTW_APP.notify.settings()` 로 폰 설정의 이 앱 알림을 연다. 뒤에서 깨우는 것은
  `Info.plist` 에 적기만 하고(`UIBackgroundModes` 의 `fetch`, `BGTaskSchedulerPermittedIdentifiers`) 묻지 않는다.
- **설정**: `TTW_APP.notify` 의 약속은 안드로이드와 같다(`NotifyPlugin.swift`). 아이폰에는 알림 종류마다 끄는 설정이 없어서 `state()` 의 `channels` 는 늘 켜짐이다. 값은 이 기기의 UserDefaults 에만 둔다(`CA92.1`).
- **잠금 화면**: 미리 보기를 가린 사람에게는 `곧 출발 시각`, `수강편람 소식`, `계정 소식`만 보인다(알림 분류의 `hiddenPreviewsBodyPlaceholder`). 앱을 쓰고 있을 때 온 알림도 보인다.
- **누르면**: 알림에 적은 주소를 위젯과 같은 길로 연다(`Notifier.open`). 앱이 꺼져 있었으면 같은 누름이 두 길로 와서 한 번만 연다.

### 계절 아이콘 (안드로이드, update108)

디자인 125판(사용자 11/13 밤에 고름): 12월 1일~31일(기기 날짜) 크리스마스 아이콘(솔잎 바탕과 땡땡이, 산타 모자처럼 칠한 모자, 흰 TT, 노란 별).
안드로이드 11(API 30) 이상만, 알림·끄기 스위치 없음(법무 11/13: 날짜로 저절로 바꿔도 되고 우리가 그린 흔한 소재만). iOS 는 바꾸지 않는다
(125판이 안드로이드만이다. iOS 는 앱이 아이콘을 바꿀 때마다 시스템 알림 창이 뜬다).

- 원본: `adaptive-foreground-xmas-1024.png`·`adaptive-background-xmas-1024.png`(지금 적응형 층과 같은 규칙)·`app-icon-xmas-1024.png`(합친 그림, 7.x 용 자원).
  단색 층은 기본 `ic_launcher_monochrome` 을 같이 쓰고 밤 층은 없다. 만든 것: `mipmap-*/ic_launcher_xmas*.png`, `mipmap-anydpi-v26/ic_launcher_xmas(_round).xml`.
- 런처에 보이는 것은 `AndroidManifest.xml` 의 별칭 둘이다. 둘 다 앱 화면 `AppActivity` 를 연다.
  - `.MainActivity`(켜짐, 기본 아이콘): update108 전 앱 화면의 이름이다. 클래스 이름만 `AppActivity` 로 바꾸고 런처 이름은 그대로 둬서
    앱을 업데이트해도 홈 화면에 둔 아이콘이 그대로 남는다. **이 이름은 바꾸지 않는다.**
  - `.MainActivityXmas`(꺼짐, 크리스마스 아이콘).
- 바꾸기(`LauncherIcon.java`): 12월이면 크리스마스를 켜고 기본을 끄고, 그 밖에는 기본을 매니페스트 값(켜짐)으로 되돌리고 크리스마스를 끈다. 켜는 쪽을 먼저 바꾼다
  (안드로이드 13 이상은 `setComponentEnabledSettings` 로 한 번에). `DONT_KILL_APP`.
  - 바꾸는 때: 앱 화면이 안 보이게 됐을 때(`AppActivity.onStop`)와 `WidgetUpdater` 가 받을 때(위젯 0시 알람, 기기 시각·시간대 바뀜, 앱 업데이트, 폰을 켰을 때).
    받는 곳은 바로 바꾸지 않고 3초 뒤에 본다(update243, `ICON_WAIT_MS`). 방송이 앱이 열리는 때와 겹치면 화면이 뜨기(`onStart`) 전에 와서, 방금 누른 별칭을 끄고 열리던 앱을 닫는다. 안드로이드 15 부터는
    강제 중지한 앱을 열면 시스템이 `BOOT_COMPLETED` 도 보내서, 12월에 그렇게 처음 연 앱이 늘 바로 닫혔다(QA 12/25). 앱을 업데이트하고 바로 다시 열 때의 `MY_PACKAGE_REPLACED` 도 겹칠 수 있다.
    3초 뒤에는 열리던 화면이 보여서 지나가고, 아이콘은 그 앱을 내릴 때 바뀐다. 다시 보는 법: 날짜를 11월로 두고 앱을 열었다 내린 뒤 `am force-stop`, 날짜를 12월로 옮기고 아이콘으로 열기.
  - 별칭을 끄면 그 별칭으로 연 작업이 최근 앱 목록에서 지워진다(다음에 누르면 새로 켜진다). 바꾸는 날(12월 1일 뒤 처음, 1월 1일 뒤 처음) 한 번이다.
    지워지는 것은 별칭을 '꺼짐'으로 적을 때뿐이다. 1.0.5 까지는 1월에 크리스마스 별칭을 매니페스트 값으로 되돌렸는데, 안드로이드는 그것을 끈 것으로 치지 않아
    최근 앱에 이름 없는 로봇 아이콘 카드가 남고 눌러도 안 열렸다(QA 12/26). update255 부터 '꺼짐'으로 적고, 매니페스트 값으로 되돌려진 폰도 한 번 그렇게 적어 남은 카드를 지운다.
    시스템은 그 작업을 끈 지 1초쯤 뒤에 치워서, 그 사이에 돌아온 사람은 보고 있던 앱이 저절로 닫힌다(QA 12/26). 그래서 앱이 끄자마자 같은 작업을 스스로 치운다(update260, `clearOld`).
    그러면 돌아올 때 새 작업으로 열린다. 고르는 잣대는 시스템과 같이 작업을 연 별칭의 이름이다. 가리지 않고 치우면 12월이 아닐 때 새로 깐 폰의 멀쩡한 작업까지 없어진다.
    그래서 사용자가 곧 돌아올 수 있을 때는 바꾸지 않고 다음 때를 기다린다: 앱이 보일 때, 화면이 꺼졌거나 잠겼을 때, 우리 작업 맨 위에
    다른 앱 화면(앱 안 브라우저·사진 고르기·공유 창)이 있을 때, 이 앱이 연 창에서 아직 안 돌아왔을 때(위 '앱 안 업데이트'의 '깔기'와 같은 잣대).
    마지막 것은 update194 에서 넣었다: 문자처럼 제 작업으로 따로 열리는 앱에 공유하면 우리 작업 맨 위가 우리 화면이라 바꿔 버렸고,
    돌아오려고 뒤로 누르면 앱이 없어 홈 화면이 나왔다(QA 12/15).
  - 12월에 앱을 한 번도 안 열고 위젯도 없으면 아이콘은 그대로다. 크리스마스 아이콘인 채 1월에 앱을 안 열면 다음에 앱을 열었다 내릴 때(위젯이 있으면 0시 알람 때) 돌아온다.
- 위젯과 시간표 링크(App Links)는 `AppActivity` 로 바로 와서 별칭을 켜고 끄는 것과 상관없다. 시작 화면(안드로이드 12 이상) 아이콘은 연 별칭의 아이콘으로
  보일 것이다(폰에서 본다. 위젯·링크로 열면 기본 아이콘).
- 별칭을 빼는 판을 내게 되면 `.MainActivity` 를 매니페스트 값으로 되돌리는 `LauncherIcon.sync` 는 남긴다. 12월에 기본이 꺼진 채로 그 판으로 업데이트하면
  런처 아이콘이 없어진다.
- 보는 법: 기기 날짜를 12월로 옮기면(설정의 날짜 및 시간에서 자동을 끄고) 시각 바뀜 방송으로 앱이 안 보여도 바뀐다. 아래 '폰에서 볼 것' 10.
  홈 화면에 둔 아이콘이 그대로 남고 그림만 바뀌는지가 런처(갤럭시 One UI 홈 등)마다 다를 수 있어 직접 본다. 지워지는 런처가 있으면
  별칭을 바꾸는 대신 12월 판·1월 판 빌드를 따로 내는 길로 바꾼다.

## 판(버전)

- 웹 `APP_VERSION`(`web/js/app.js`) = 안드로이드 `versionName`(`app/android/app/build.gradle`) = iOS `MARKETING_VERSION`(pbxproj 네 곳: 앱 둘, 위젯 둘)
  = `app/package.json`·`package-lock.json` 의 `version`. `tests/test_app.py` 가 확인한다. 웹 판을 올리면 나머지도 같이 올린다(한 zip 에서).
- 기능이 크게 바뀌면 판을 올리고, 올라간 커밋에 `v<판>` 태그를 붙인다(GitHub Desktop: History 에서 커밋 오른쪽 클릭 → Create Tag → 푸시). 첫 공개 판 1.0.0 앞의 태그는 `v<판>-alpha` 다.
  태그를 보고 도는 워크플로는 없다. 0.7.0(10/22): 내 시간표·아래 탭·탐색 결과 저장.
  `v0.8.0-alpha`(10/23, 기록을 다시 쓴 뒤 09b8755): 테마 탭·시간표 이미지·폰 과목 추가 시트. 사용자가 태그만 붙여서 그 커밋의 판 숫자는 0.7.0 이다.
  0.8.0 이라는 판은 앱에 나온 적이 없어 옮길 커밋이 없다. 그 무렵을 가리키는 이정표로 그대로 둔다(11/16 태그 정리).
  0.9.0(10/30, 사용자 "이번에 위젯 들어갔으니까 0.9.0"): 안드로이드 홈 화면 위젯 셋, 시간표 링크로 앱 열기·링크 공유, 모든 기기 사진 저장, 테마 기본·라이트·다크, 학기 묶음 시간표 목록.
  여기서부터 판 숫자와 태그가 맞는다(이 판을 올린 커밋에 `v0.9.0-alpha`).
  0.10.0(11/3, update87): 동선 지도 위젯, 위젯이 앱 테마를 따름·위젯에서 강의 정보, 의견 보내기, 공유 카드의 바로 보내기(카카오톡·인스타그램·문자),
  등고선을 빼고 확대하면 건물 이름, 서명한 출시 AAB(release 워크플로). 태그 `v0.10.0-alpha` 는 처음에 판 숫자를 올리기 전 커밋(update86, 지금 289b0f7)에
  붙었다가 11/16 판을 올린 커밋 e4322f9(update87)로 옮겼다(사용자 '이전 것도 수정 필요하면 수정해도'). Play 내부 테스트 102 가 0.10.0 이다(11/4).
  0.10.1(11/4, update90): 앱도 받은 시간표 링크를 '공유받은 시간표' 시트로 보여 주고 누를 때만 넣기(ui103b), 카톡 인앱 브라우저에서 시간표 링크를 밖으로 다시 열기
  (ui102a, 웹). Play 내부 테스트 103 이 0.10.1 이다(11/4 2시 반 무렵). Leaflet 고지문 고침보다 앞에 만든 판이라 이 판의 오픈소스 라이선스 화면은 Leaflet 칸에 index.html 이 보인다.
  0.10.2(11/4, update94): 오픈소스 라이선스의 Leaflet 고지문(update92 `web/licenses/leaflet.txt`·프론트엔드 ui104a, HTML 이 오면 원문 링크). Play 에 새로 올릴 판이라 숫자만 올렸다
  (작은 판이라 태그는 붙여도 되고 안 붙여도 된다. 0.10.1~0.10.3 도 판을 올린 커밋 b56c3ca·c7646e5·3be350b 에 태그가 있다).
  0.10.3(11/11, update97): 앱을 열면 늘 시간표 탭(바로가기 `#tab=` 만 따름, 시간표가 없는 학기는 빈 '시간표 1'), 컴퓨터 내 시간표가 한 화면(과목 줄만 카드 안에서 스크롤),
  자료 출처 '길' 줄 `캠퍼스 마법 지도 · OpenStreetMap 바탕, ODbL`·오픈소스 라이선스 '지도·길 자료'(프론트엔드 ui106b), 고지문 합쇼체(update96), 걷는 길 자료 ODbL 표기(update95).
  비공개 테스트 트랙에 업데이트로 올릴 판.
  0.11.0(11/15, update116): 학과와 학번·졸업 요건 미리 보기·성적 계산기(update115 에서 모두에게 열림), 로그인·기기 간 맞추기·친구 시간표(update110~112. 처리방침 11/15 판과
  이용 규칙·계정 삭제 안내와 한 푸시로 `ACCOUNT_FROM` 을 2026-11-15 로 열었다: update116, 프론트엔드 부탁. 로그인 화면은 프론트엔드 ui121a·디자인 134판), 캘린더 파일·수업 알림·편람 알림·앱 아이콘 바꾸기·이미지 가져오기(update101~109).
  release 전에 Play Console 데이터 보안·콘텐츠 등급·앱 액세스를 고친다(법무 11/15 오전, 공유 폴더 `사용자_할_일.md` 1절). 태그 `v0.11.0-alpha` 는 판을 올린 커밋 5b5575c.
  Play 에는 105~109 다섯 번이 같은 0.11.0 으로 만들어졌다. 0.12.0 부터는 같은 판 숫자로 다시 올리지 않고, 작게 고쳐 다시 올릴 때는 끝자리를 올린다(0.12.1 …, 백엔드 11/16).
  0.12.0(11/16, update122): 졸업 요건을 과목마다 체크해서 세기(요건마다 분야별 과목 목록과 체크 칸, 분야·갈래 줄과 졸업 평점 두 조건, 과목 목록이 없는 요건은 `이 요건을 채웠어요`.
  백엔드 update120·121, 프론트엔드 ui123~125·디자인 141판), 요약 카드와 줄 앞 상태 동그라미, 수강한 과목의 재수강 표시, 처음 안내(탭마다 한 장, 밀어서 넘김)와 탭 사이 밀어 넘기기,
  앱 안 업데이트(update118), 편람 알림 처음부터 켜짐(update119). 판을 올린 커밋에 `v0.12.0-alpha`(34feab1). Play 111 이 0.12.0 이다.
  0.12.1(11/16, update123): 로그인해서 받은 시간표(다른 기기, 다시 깐 앱)의 교수 이름이 모두 `교수 미정`으로 보이던 것을 고침. 교수 이름도 지금 편람을 따른다
  (`timetables.reconcile`, 서버 사본에는 교수 이름을 올리지 않는다). 판을 올린 커밋에 `v0.12.1-alpha`(16a3a92). Play 112 가 0.12.1 이다(eff8a00 에서 만듦, 0.12.0 뒤 바뀐 것 모두).
  0.12.2(11/20, update142): 크리스마스 테마의 과목별 칸 색이 트리(맨 위 별 노랑·맨 아래 줄기 갈색·나머지 잎 초록 여섯, 디자인 157판. 위젯은 update142,
  앱 화면은 프론트엔드 다음 묶음), 친구 시간표 학기 차례(새 학기가 앞). 12월 1일 전에 Play 에 올린다. 판을 올린 커밋에 `v0.12.2-alpha`.
  0.12.3(11/27, update155 + 프론트엔드 APP_VERSION): 앱 업데이트를 Play 의 창 대신 우리 묻는 팝업으로 묻기(네이티브 update154, 화면 ui164. [업데이트]는 Play 스토어의 앱 페이지),
  처리방침·이용약관 바뀜 알림 판을 웹 자료 `data/policy.json` 에서 받기(update153, ui163·163b). 113 (0.12.2) 다음에 테스트 트랙에 올리고, 정식 출시는 이 판부터. 판을 올린 커밋에 `v0.12.3-alpha`(32ca5ad, 태그는 12/1 update165 와 같이 올림).
  Play 114 가 0.12.3 이다(41b80b7 에서 만듦, 11/28 테스터에게 나감).
  0.12.4(12/1, update165 + APP_VERSION): 졸업 요건 영어를 입학 때 TEPS 구간에서 들을 수 있는 과목과 단과대학, 학번별 과목 수로(update162),
  동선 탐색 출발과 도착을 기숙사, 행정관(주요 거점 행정관 정류장, update160), 다른 건물 셋으로 하고 정문은 다른 건물 목록 맨 위, `지난 학기`는 종강 다음 날부터(프론트엔드 ui169),
  동선 확인하기와 작년 편람으로 짜기는 입력 화면까지(ui168), 크리스마스 테마 전선 색(위젯 update164, 화면 ui169), 링크 미리보기 페이지 `t/`·`f/` 와 앱 링크 경로(update163, ui169),
  가입 단계 API(update163, 화면이 켜기 전에는 그대로). 114 (0.12.3) 다음에 테스트 트랙에 올린다. 판 숫자는 백엔드가 올린다(공유 폴더 `업무_분배.md` 6절 5, 이번에는 APP_VERSION 도 update165).
  판을 올린 커밋에 `v0.12.4-alpha`. Play 115 가 0.12.4 이다(12/5 테스트 트랙). 사용자 12/6 확인으로 115 에는 로드맵이 없어서, 로드맵을 넣은 20f830a(12/3) 앞 커밋(태그 커밋 8076809 로 본다)에서 만든 판이다.
  0.12.5(12/6, 사용자 12/6 '지금 버전 릴리즈 업데이트'): 115 에 빠진 12/2~12/5 의 main 모두. 졸업 요건 로드맵(update171~177, 디자인 179~183판: 졸업 목표는 재학연한까지, 계절학기, 외국어 진행 강좌,
  졸업 판정 띠와 가장 빠른 목표), 친구 이름(이 기기에만), 수강부적격 영어 과목 표시, 짧은 시간표 링크, 처음 켤 때 차례와 TEPS `몰라요`, 오픈소스 라이선스 목록, 탭 바꿀 때 깜빡임, 요건 시트 접기,
  그리고 12/10 에 날짜로 켜지는 가입 단계(`CONSENT_FROM`), 졸업 요건 정보 동기화(`GRAD_SYNC_FROM`), 친구 이름 맞추기(`NAMES_SYNC_FROM`). 의견 보내기는 `FEEDBACK_FROM` 이 null 이라 꺼져 있다.
  release 는 판을 올린 커밋이나 그 뒤 main 에서 돌린다(옛 태그를 고르면 그 태그의 코드로 빌드된다). 115 다음에 테스트 트랙에 올린다. 판을 올린 커밋에 `v0.12.5-alpha`. Play 117 이 0.12.5 이다(12/7).
  0.12.6(12/15): 0.12.5 뒤의 main 모두. `친구에게 보이기`를 끈 학기가 다시 켜지던 것과 대표 시간표 맞추기, 로드맵 가로 판과 이미지 저장, 로드맵의 선이수와 교양 자리,
  졸업 요건 계산 고침(update190), 연결이 없을 때 시간표와 친구 이름 지키기와 앱 고침 셋(기기 글자 크기, 공유 뒤 아이콘, 연결 없음 표시. update194), 의견 보내기를 앱 안에서 바로
  (`FEEDBACK_FROM` 2026-12-15), 새 버전 알림 창, 처리방침 12/15 판과 12/24 판. 로드맵에서 과목 옮기기(update193)는 들지 않는다. QA 가 12/15 에 이 코드(6037f08)를 봤다.
  117 다음에 테스트 트랙에 올린다. release 는 태그 `v0.12.6-alpha` 를 골라 돌린다(그 뒤 main 에 들어간 것이 섞이지 않는다). 판을 올린 커밋에 `v0.12.6-alpha`.
  1.0.0(12/16, 첫 공개 판. 사용자 12/16 '1.0.0으로 하자. 가능하면 오늘 올리는 걸로'): 0.12.6 태그 뒤의 main 모두. 로드맵에서 과목을 꾹 눌러 옮기기(update193)와 그 다듬기,
  졸업 요건 셈 고침(update196, update197: 컴퓨터공학부와 공대 공통), 키보드와 눕힌 폰에서 가려지던 입력칸, 화면 폭 맞추기, 정보의 `리뷰 남기기`(Play 앱 페이지),
  웹과 앱 짝 맞추기와 베타 테스터 닉네임 자료와 서버가 받아 주지 않을 때 지키기(update198), 지도의 축척과 연도, 자료로 받는 간행심사 표시(update199, `docs/basemap.md`).
  비공개 테스트에 먼저 올리고 같은 번들을 프로덕션에 쓴다. release 는 태그 `v1.0.0` 을 골라 돌린다. 판을 올린 커밋에 `v1.0.0`.
  1.0.1(12/16): 1.0.0 에서 찾은 흠을 고친 작은 판. 맞추는 사이나 끊긴 뒤에 고치면 다른 기기에서 받은 시간표가 모든 기기에서 사라지던 것(update201), 웹에서 탭 둘을 열어 두고 고치면 시간표와 담은 과목이 사라지던 것(프론트엔드),
  계정을 지우기 전에 다시 로그인 묻기(update202).
  모두에게 처음 열리는 판은 1.0.0 이 아니라 이것이다. 웹 소개 페이지도 이 판 앞에 main 에 들어갔지만 앱 묶음에는 넣지 않는다. release 는 태그 `v1.0.1` 을 골라 돌린다. 판을 올린 커밋에 `v1.0.1`.
  1.0.2(12/17): 1.0.1 태그 뒤의 main 모두. 수업 알림을 제때 보내고 쉬는 날과 종강 뒤에는 위젯과 알림을 쉬게, 시스템이 정리한 앱을 링크와 위젯과 알림으로 열기(update208), 겨울 계절학기 날짜,
  탭 깜빡임과 키보드 자리 색(`setBackdrop`), 꺼진 알림 스위치의 꼴, 친구를 바꿔 볼 때 시간표가 비지 않게, 넓은 화면 판과 로드맵 크게 보기, 시간표 이름 끝의 번호(프론트엔드),
  졸업 요건 글을 풀어 씀(update205), 정보의 `함께 만든 테스터`. 관리자 화면(update204, update206)은 웹에만 있고 앱 묶음에는 없다.
  QA 가 12/17 에 이 코드(be29c40)로 지은 앱을 에뮬레이터에서 봤다. 아이폰의 위젯, 알림, 로그인은 들지 않는다(이 태그 다음에 main 에 합친다).
  1.0.1 이 모두에게 열린 뒤의 첫 업데이트다. release 는 태그 `v1.0.2` 를 골라 돌린다. 판을 올린 커밋에 `v1.0.2`.
  1.0.3(12/18, 안드로이드만. 사용자 12/18 '밤 동안 안드로이드 앱도 가장 최신 버전 나오면 업데이트 해줘'): 1.0.2 태그 뒤의 main 모두. 앱을 며칠 안 열어도 수업 알림을 고른 시각에 울리는 폰 설정(`SCHEDULE_EXACT_ALARM`, update212)과
  알림 화면의 `제때 알리기`(프론트엔드), 알림과 위젯의 글(update210, update220, update223), 이용 제한을 본인에게 알리는 카드와 팝업과 폰 알림(update216, update219. 12/31 부터 켜진다),
  계정을 지우기 전에 한 번 더 로그인한다는 안내(프론트엔드). 서버를 덜 읽는 동기화(update200)는 QA 가 흠을 찾아 뺐다(다음 판에).
  아이폰 앱의 코드도 이 태그에 있지만 내지 않는다(심사는 12/24 부터라 그때의 main 에서 짓는다). 관리자 화면(update214, update218, update221)과 편람 확인(update222)은 앱 묶음에 없다.
  release 는 태그 `v1.0.3` 을 골라 돌린다. 판을 올린 커밋에 `v1.0.3`.
  1.0.4(12/24, 안드로이드만. 사용자 12/24 '플레이스토어에도 앱 업데이트 해둬'): 1.0.3 태그 뒤의 main 모두. 1.0.3 에서 뺐던 서버를 덜 읽는 동기화(update200)와 고친 시간표를 3초만 모아 올리기,
  로드맵이 고른 과목을 다른 과목으로 바꾸기(update228, 프론트엔드)와 전공 학점을 채운 전선도 바꾸기(update231), 자료가 `부분`이나 `충돌`인 전공필수도 로드맵에 넣기(update231), 로드맵의 학기당 최대 학점을 학과의 상한에서 시작하기와 바꾼 결과를 톡백이 끝까지 읽기(프론트엔드), 43개 과정의 졸업 요건(update230),
  수업 알림의 제목은 과목명이, 글은 걷는 분이 먼저 오게 하고 펼친 알림이 낱말 가운데서 끊기지 않게, 평점 카드와 넓은 화면의 여백과 두 줄짜리 스낵바와 초점 테두리(프론트엔드), 12/31 에 시행하는 처리방침과 이용약관.
  관리자 화면의 의견과 별점(update227, update229)은 앱 묶음에 없다. 비공개 테스트는 12/24 에 멈춰서 프로덕션에만 올린다. 아이폰의 첫 판은 심사를 기다리는 1.0.3(빌드 103)이다.
  release 는 태그 `v1.0.4` 를 골라 돌린다. 판을 올린 커밋에 `v1.0.4`.
  1.0.5(12/26, 안드로이드만. 사용자가 12/26 에 고름): 1.0.4 태그 뒤의 main 모두. 공유 이미지를 만든 뒤 앱이 느려지던 것(프론트엔드)과 안드로이드 15 이상에서 강제 중지한 앱을 12월에 처음 열면 바로 닫히던 것(update243)이 1.0.4 에 있어서
  1월 판을 기다리지 않고 낸다. 모든 과정과 2019~2026학번의 졸업 요건을 학과 이수규정과 교양 이수규정에 맞춤(update234~236), 다른 학과 과목의 인정 한도(update238), 여러 학기 수강하는 과목(update244),
  첨단융합학부의 트랙(update246), 자기 전공 과목부터 고르는 로드맵(update248), `확인 필요` 인 요건을 채웠다고 표시(update249), 새 편람을 연 날부터 요건과 로드맵에 반영(update250), 이수규정이 나오기 전의 새 학번(update252),
  강의실이 여러 곳인 수업(update237)과 강의실, 시각이 잘리지 않는 위젯(update239, 240, 243, 245), 켤 때 수업 중인 학기로 열기와 켜 둔 채 돌아와도 새 편람 받기, 시간이 없는 강의를 시간표 아래에 보이기, 과목 추가의 행,
  지도를 원래 위치로 돌리는 버튼, 켤 때 뜨는 알림 카드, 톡백 읽기(프론트엔드).
  2027년 1학기부터 이론과 연습(실험)이 한 과목으로 합쳐지는 교양은 1월 수강편람 전의 다음 판에 넣는다. 그때 웹에 나갈 자료를 이 판의 엔진에 넣어 보니 2027학번은 다음 판과 같게 계산한다(12/26).
  관리자 화면은 앱 묶음에 없다. 아이폰은 심사를 통과한 1.0.3(빌드 103)을 12/31 에 열어서 이 판과 상관없다. release 는 태그 `v1.0.5` 를 골라 돌린다. 판을 올린 커밋에 `v1.0.5`.
  1.0.6(12/26, 안드로이드만. 1월 1일 전에 내도 되는지 묻자 사용자가 'ASAP' 이라고 답함): 1.0.5 는 1월 1일에 앱 아이콘이 보통 아이콘으로 돌아올 때 최근 앱에 이름 없는 카드를 남기고(update255), 아이콘이 바뀐 뒤 1초 안에 돌아오면 앱이 닫힌다(update260).
  그래서 1월 수강편람을 기다리지 않고 낸다. 1.0.5 태그 뒤의 main 에서 의견 보내기의 이미지 화면만 빼고 모두 들어 있다: 2027년 1학기부터 합쳐지는 교양과 2027학번의 학과 개편, 첨단융합학부의 12월 교육과정, 요건 시트의 `학과 졸업요건` 이 여는 쪽(update254),
  알림과 아이콘과 위젯을 고친 것(update255), 동선 지도 위젯의 출처 글이 잘리지 않게 한 것(update260), 알림 화면의 갤럭시 절전 예외 줄, 켜 둔 채 편람이 바뀌어도 톡백이 읽던 자리 지키기, 눕힌 폰에서 글을 입력할 때 시계와 글이 겹치던 것(프론트엔드).
  이미지 화면을 뺀 까닭: 넣으면 Play 데이터 보안에 `사진` 을 신고해야 하는데 처리방침은 1월 12일에 바뀐다. 이미지를 줄이고 보내는 함수(update256)는 들어 있지만 부르는 화면이 없다. 이미지 화면은 다음 판에 넣는다.
  release 는 태그 `v1.0.6` 을 골라 돌린다. 판을 올린 커밋에 `v1.0.6`.
  1.0.7(12/26, 안드로이드와 아이폰. 사용자 12/26 '걍 일정 같은 건 최대한 빠른 일정으로 다 맞춰줘'): 1.0.6 태그 뒤의 main 모두. 12/26 17시 29분에 연 아이폰의 첫 판(1.0.3, 빌드 103, main 7f97c1d)은 `이미지로 추가`에서 `사진 찍기`를 누르면 앱이 닫혀서(update257) 바로 이어서 낸다.
  의견 보내기에 이미지 붙이기(update256, 257, 266, 프론트엔드. 12/27 에 열린다, update262. 고른 이미지는 바로 읽어 두고 HEIC 이미지는 까닭을 알린다), 다른 단과대학 복수전공생과 자유전공학부 학생의 졸업 요건(update263), 비슷한 과목은 인정되는 만큼만 전공으로 계산(update267), 옛 과목 번호를 지금 번호와 잇기(update264),
  남은 요건 과목과 전공 평점을 졸업 요건 탭과 같은 요건으로 계산하기, 편람에서 학점이 바뀌면 시간표의 총 학점도 바꾸기, 늦게 온 새 편람을 그 자리에서 보이기, 스낵바가 `보내기`를 덮던 것, 톡백 자리(프론트엔드).
  아이폰만: 이미지 고르기를 앱이 맡기(update257), 기기에 둔 기록을 한 벌 더 두고 지워지면 되살리기(update265), 정보의 `리뷰 남기기`(프론트엔드). 1.0.4~1.0.6 은 안드로이드에만 냈으니 그 판들의 것도 아이폰에는 이 판에서 처음 나간다.
  release 는 태그 `v1.0.7` 을 골라 돌린다. 아이폰은 update265 를 합친 뒤의 main 에서 ios-release 를 돌린다(환경 `app-store` 가 main 만 받는다). 판을 올린 커밋에 `v1.0.7`.
  1.0.8(12/27, 안드로이드 먼저. 아이폰은 심사 중인 1.0.7 이 통과한 뒤. 사용자 12/26 '걍 일정 같은 건 최대한 빠른 일정으로 다 맞춰줘', 시험을 통과한 새 판은 묻지 않고 보내기로 함 'ㅇㅇ'): 1.0.7 태그 뒤의 main 모두.
  의견의 이미지: 폰에서 사진 고르기를 처음 쓸 때 한두 장이 빠지던 것과 고른 결과가 탭 막대에 가리던 것, 글을 쓰는 동안 화면이 움직이던 것(프론트엔드), 웹뷰가 옛것인 안드로이드에서 큰 사진이 안 붙던 것(update272).
  졸업 요건: 여러 전공이 함께 인정하는 과목을 모자라는 전공에 먼저 계산(update268), 이수 규정이 번호로 적은 대학원 과목(update269), 대체 과목과 섞어 수강한 학기(update270). 로드맵: 시간이 겹쳐 빠지는 과목 줄이기(update271)와 계획을 더 빨리 세우기(update273).
  대학원 과목을 졸업 학점에 넣을지 고르는 것(update274)은 화면의 칸이 없어서 다음 판에 넣는다.
  release 는 태그 `v1.0.8` 을 골라 돌린다. 아이폰은 1.0.7 이 통과한 뒤에 main 에서 ios-release 를 돌린다(환경 `app-store` 가 main 만 받는다). 판을 올린 커밋에 `v1.0.8`.
  1.0.9(12/27, 안드로이드 먼저. 아이폰은 심사 중인 1.0.7 이 통과한 뒤에 1.0.8 을 건너뛰고 이 판): 1.0.8 태그 뒤의 main 모두.
  위젯: 시간이 정해지지 않은 강의만 있으면 네 위젯이 수업이 없다고 하던 것(update277, 사용자 12/27 '수업 있긴한데'). 편람 알림도 그런 강의를 지켜보고, 주간 시간표의 75분 칸에 강의실까지 들게 여백을 줄였다.
  초대 링크: 켤 때 알림이 먼저 뜨면 초대가 사라지던 것과 누르는 수(프론트엔드). 앱 안 브라우저에서 밖으로 넘기는 것과 Google 로그인 창을 띄우지 않는 것(update276), 소개 페이지의 새 주소는 웹에만 닿는다.
  대학원 과목을 졸업 학점에 넣을지 고르는 것(update274)과 초대 링크로 온 사람을 바로 친구로 받는 것(update278)은 다음 판에 넣는다.
  release 는 태그 `v1.0.9` 를 골라 돌린다. 아이폰은 1.0.7 이 통과한 뒤에 main 에서 ios-release 를 돌린다(환경 `app-store` 가 main 만 받는다). 판을 올린 커밋에 `v1.0.9`.
  1.0.10(12/27, 안드로이드 먼저. 아이폰은 심사 중인 1.0.7 이 통과한 뒤에 1.0.8 과 1.0.9 를 건너뛰고 이 판): 1.0.9 태그 뒤의 main 모두. 서버 규칙(update278)을 먼저 게시했다.
  친구 초대: 초대 링크나 QR 코드로 온 사람을 바로 친구로 받는 것(update278, 사용자 12/27 '흠 자꾸 사용자들에게 뭘 시키지 말고 최대한 편하게 사용할 수 있도록 만들면 좋을 것 같은데')과 처리방침, 이용약관의 글. 묻는 팝업이 답이 올 때까지 열려 있는 것(프론트엔드).
  졸업 요건: 대학원 과목을 졸업 학점에 넣을지 고르기(update274). 자료와 화면이 같이 나가야 해서 이 판에서 넣는다. 로드맵: 번호가 이어지는 과목의 뒤집힌 차례를 바로잡기(update279).
  release 는 태그 `v1.0.10` 을 골라 돌린다. 아이폰은 1.0.7 이 통과한 뒤에 main 에서 ios-release 를 돌린다(환경 `app-store` 가 main 만 받는다). 판을 올린 커밋에 `v1.0.10`.
  1.0.11(12/28, 안드로이드와 아이폰 같이. 아이폰은 12/28 0시 48분에 나간 1.0.7 다음이 이 판이다): 1.0.10 태그 뒤의 main 모두. 앱 코드는 그대로고 웹 파일만 바뀌었다.
  로드맵: 영역만 적힌 교양 자리에서도 과목 고르기(update281)와 영역마다 접는 목록, 누른 과목 옆에 뜨는 설명, 학기 이름과 과목을 함께 밀기(프론트엔드). 바꾼 과목의 원래 과목이 필요 없어지면 바꾼 과목은 남고 로드맵이 고른 과목이 하나 빠지는 것(update284, 라이팅 12/28).
  졸업 요건: 2026학년도에 영역이 바뀐 교양 여섯 과목(update282), 의예과 예체능과 체육 자리의 과목 수(update280). 친구 초대: 답하지 않은 초대를 하루 동안 남기기(프론트엔드).
  아이폰: 위아래 여백을 기기가 준 안전 영역보다 적게 비우기(디자인 279판), App Store 링크에서 나라 빼기(12/28 에 미국 앱스토어에도 나갔다).
  release 는 태그 `v1.0.11` 을 골라 돌리고, ios-release 는 main 에서 돌린다(환경 `app-store` 가 main 만 받는다). 판을 올린 커밋에 `v1.0.11`.
  1.0.12(12/28, 안드로이드와 아이폰 같이. 아이폰은 1.0.11 이 애플 심사를 통과한 뒤): 1.0.11 태그 뒤의 main 모두.
  아이폰: 앱을 받아 처음 켤 때와 로그인할 때 애플에 나이대를 묻기(update285, 법무 12/28). 미국 두 주의 법이 1월 1일에 시행돼서 그 전에 나가야 한다. 사용자가 App ID 의 `Declared Age Range` 를 켜기 전에는 ios-release 가 서명에서 멈추고, 심사로 보낼 때 연령 등급의 `Age Assurance` 를 `예`로 바꾼다.
  졸업 요건: 다른 곳에서 수강한 전공 과목을 주전공 학점으로 계산(update286 의 첫 조각). 로드맵: 고른 과목이 들어간 학기를 스낵바에 적기, 글자를 키운 옛 웹뷰에서 고른 과목이 스낵바에 가리던 것(프론트엔드).
  처리방침: 전공 학점에 넣고 뺀 과목과 고른 교과인증과정을 2027년 1월 6일부터 저장한다는 글(법무 12/28). 두 기능은 다음 판들에 넣는다.
  release 는 태그 `v1.0.12` 를 골라 돌리고, ios-release 는 main 에서 돌린다(환경 `app-store` 가 main 만 받는다). 판을 올린 커밋에 `v1.0.12`.
  1.0.13(12/30, 안드로이드와 아이폰 같이): 1.0.12 태그 뒤의 main 모두. 앱 코드는 그대로고 웹 파일만 바뀌었다.
  졸업 요건: 학과에서 인정받은 과목을 전공 학점에 넣고 빼기(update286, 디자인 281판), 시간표에 있는 과목을 `다른 곳에서 수강한 과목`에 또 넣어도 한 번만 계산하고 그 줄에 시간표에 있다고 적기.
  글자를 키웠을 때: TEPS 점수 칸, 두 줄이 되는 글 버튼의 줄맞춤(프론트엔드). 처리방침: 베타 테스터 닉네임 글 고치기(2027년 1월 6일부터 적용).
  release 는 태그 `v1.0.13` 을 골라 돌리고, ios-release 는 main 에서 돌린다(환경 `app-store` 가 main 만 받는다). 판을 올린 커밋에 `v1.0.13`.
  1.0.14(12/31, 안드로이드와 아이폰 같이): 1.0.13 태그 뒤의 main 모두. 앱 코드는 그대로고 웹 파일만 바뀌었다.
  졸업 요건: 교과인증과정을 2개까지 골라 남은 학점과 과목 보기(update287, 디자인 282, 283, 285판), 두 전공이 함께 인정하는 과목을 학점이 모자란 전공에 주기(update290). 로드맵: 남은 과목으로 채울 수 없는 전공 요건을 `따로 확인할 요건`에 적기(update288).
  과정은 입학한 학기의 과목 목록으로 계산하고, 목록은 앱이 웹에서 받는다(`certificates.json`). 고른 과정은 동기화 칸 `certs` 에 남는다. 1.0.13 까지의 앱은 이 칸을 모르고 그대로 둔다.
  release 는 태그 `v1.0.14` 를 골라 돌리고, ios-release 는 main 에서 돌린다(환경 `app-store` 가 main 만 받는다). 판을 올린 커밋에 `v1.0.14`.
  1.0.15(12/31, 안드로이드와 아이폰 같이): 1.0.14 태그 뒤의 main 모두. 앱 코드는 그대로고 웹 파일만 바뀌었다.
  로드맵과 `남은 요건 과목`: 고른 교과인증과정의 과목 넣기(update289, 디자인 287, 289, 290판). 졸업 요건을 먼저 짜고, 졸업 요건의 과목과 자리가 그대로 남을 때만 과정을 넣는다(update294). 못 넣은 과정은 까닭과 함께 `넣지 못한 과목`에 적는다. 과목을 바꾸고 옮길 때 처음 짠 로드맵을 다시 쓴다(update293).
  과정 시트: 먼저 수강할 과목, 다른 이름으로 열리는 과목. 다 채울 수 없는 과정은 지난 1년이 아니라 3년 동안 열린 과목으로 가린다. 목록 `certificates.json` 에 칸이 늘었고 1.0.14 의 앱은 새 칸을 읽지 않는다. 새로 저장하는 값은 없다.
  release 는 태그 `v1.0.15` 를 골라 돌리고, ios-release 는 main 에서 돌린다(환경 `app-store` 가 main 만 받는다). 판을 올린 커밋에 `v1.0.15`.
  1.0.16(2027년 1/2, 안드로이드와 아이폰 같이): 1.0.15 태그 뒤의 main 모두. 위젯 때문에 앱 코드도 바뀌었다.
  주간 시간표 위젯: 앱의 내 시간표처럼 9~18시를 보이고, 낮은 위젯에서는 빈 시간을 뺀다(update296, 디자인 296판. 안드로이드와 아이폰의 셈이 같다).
  로드맵: 과목을 끌어 여름학기와 겨울학기에 놓기(디자인 295판), 외국어 진행 강좌로 넣은 교양도 열리는 학기로 옮기기(update298), 자리의 과목 수를 따로 한 줄에(292~294판), 교양 자리에서 고른 이론과 실험을 짝지어 넣고 먼저 고른 과목을 지키기(update283, update295).
  시간표: 시간을 직접 넣을 때 요일을 여럿 고르기(디자인 296판). 교과인증과정을 인정되는 다른 과목의 이름으로도 찾기(update292, 디자인 291판). 새로 저장하는 값은 없다.
  release 는 태그 `v1.0.16` 을 골라 돌리고, ios-release 는 main 에서 돌린다(환경 `app-store` 가 main 만 받는다). 판을 올린 커밋에 `v1.0.16`.
  1.0.17(2027년 1/2, 안드로이드와 아이폰 같이): 1.0.16 태그 뒤의 main 모두. 앱 코드는 그대로고 웹 파일만 바뀌었다.
  로드맵: 과목을 누르면 뜨는 설명 카드를 폰에서도 누른 칸에 붙이기(사용자 1/2, 디자인 300판), 교양의 이론과 그 실험을 한 자리로(update301), 이어 고를 때 먼저 고른 과목을 제 학기에 두기와 앞 과목의 자리를 앞 학기에 두기(update302), 계절학기에는 채울 수 있는 자리만 두고 그 학기에 열리는 과목을 먼저 보이기(update303, 디자인 299판), 이론과 실험이 다른 학기에 놓이면 옮기기 전과 뒤에 알리기(update299, 디자인 297판), 옮긴 과목을 바꿔도 그 학기에 두기.
  시간표: 시간을 직접 넣을 때 시작 시각을 바꾸면 끝 시각이 따라가기(디자인 297판). 앱을 켤 때 화면 맨 아래에 보이던 빈 띠를 없앴다. 새로 저장하는 값은 없다.
  release 는 태그 `v1.0.17` 을 골라 돌리고, ios-release 는 main 에서 돌린다(환경 `app-store` 가 main 만 받는다). 판을 올린 커밋에 `v1.0.17`.
- 태그는 판을 올린 커밋에 붙인다(`v0.7.0-alpha` 부터, `v0.8.0-alpha` 만 이정표. 1.0.0 부터는 `v1.0.0` 꼴). 그 판으로 Play 에 올린 빌드는 그 뒤 커밋에서 만들 수 있고(105~109), 판마다 Play 첫 빌드를 위 '올린 기록'에 적는다.
- 안드로이드 `versionCode` 는 release 워크플로가 실행 번호 + 100 으로 넣는다(손으로 올리지 않는다, update86). iOS 빌드 번호도 ios-release 워크플로가 실행 번호 + 100 으로 넣는다(pbxproj 의 `CURRENT_PROJECT_VERSION = 1` 은 그대로 둔다).

## 베타 테스터 닉네임 (update198)

앱과 웹의 정보 화면에 함께 만든 테스터로 보일 닉네임이다. 동의를 받은 닉네임만 싣고(처리방침 제1조, 제4조), 이름은 저장소와 앱 파일에 두지 않는다.

- 원본은 사용자가 갖는다. GitHub 저장소 비밀값(Settings → Secrets and variables → Actions → Secrets) `TESTER_NICKNAMES` 에 한 줄에 하나씩 넣는다.
  넣은 비밀값은 다시 볼 수 없어서 고칠 때마다 전체를 새로 넣는다.
- `pages` 워크플로가 `scripts/export_web.py` 로 `data/credits.json` 을 만든다: `{"testers": ["닉네임", …]}`, 적힌 차례대로. 비밀값이 없으면 빈 목록이다.
- 이메일, 전화번호나 학번이 든 줄과 12자(닉네임 설문의 글자 수)를 넘는 줄은 넣지 않고, 워크플로 기록에 줄 번호만 알린다. 이름은 찍지 않는다(기록은 누구나 본다).
- 앱은 다른 자료처럼 웹에서 받는다(`native.js` 의 `fetchData`). 앱 묶음에는 넣지 않으므로(`build_app.py` 의 `SKIP_FILES`) 한 번도 못 받은 앱에서는 404 다.
- 빼 달라고 하면 그 줄을 뺀 전체를 새로 넣고 `pages` 를 한 번 돌린다(Actions → pages → Run workflow). 앱은 다음에 받을 때 바뀐다.

## 스토어에 내며 한 것과 남은 것

1. 서명: 안드로이드는 update86 의 release 워크플로(위 '출시 빌드 (서명한 AAB)'). 업로드 키와 저장소 비밀값 넷은 사용자가 11/3 에 넣었다.
   12/17 2시에 1.0.1 이 Google Play 에 모두에게 열렸고, 같은 날 11시에 1.0.2, 12/18 3시 37분에 1.0.3, 12/24 7시 25분에 1.0.4, 12/26 5시 19분에 1.0.5, 16시 13분에 1.0.6, 20시 6분에 1.0.7 로 바뀌었다(대한민국만. 위 '출시 빌드'의 '올린 기록'). 신용범 님의 스토어 배포 허락은 11/5 받았다. Play 자동 보호는 켜 둔다(법무 11/4).
   iOS 는 update207 의 ios-release 워크플로(위 'TestFlight 에 올리기'). 첫 판 1.0.3(빌드 103)은 12/24 에 심사로 보내 12/26 17시 29분에 열었고, 1.0.7(빌드 104)은 12/26 밤에 심사로 보내 12/28 0시 48분에 나갔다. 1.0.11(빌드 105)은 12/28 4시 44분에 심사로 보냈다가 9시 53분에 거두고, 1.0.12(빌드 106)를 9시 58분에 보내 12시 46분에 한국과 미국에 나갔다. 1.0.13(빌드 107)은 12/30 22시 49분에 심사로 보내 12/31 14시 23분에 나갔다. 1.0.14(빌드 108)는 올려 두기만 하고 건너뛰었고, 1.0.15(빌드 109)는 12/31 15시 6분에 심사로 보내 2027년 1월 1일 0시 45분에 나갔다. 1.0.16(빌드 110)은 1월 2일 1시 38분에 심사로 보내 14시 26분에 나갔다.
2. 앱에서만 되는 쓸모(심사 4.2·Play 최소 기능): 시간표 저장(10/22)과 시간표 이미지 저장·보내기(10/23, 10/30 iOS·모든 안드로이드), 시간표 링크로 앱 열기,
   홈 화면 위젯(안드로이드 10/30, iOS update207), 폰 알림이 들어갔다.
   링크로 앱이 바로 열리게 하는 확인 파일은 11/4 사용자 사이트 저장소에 올렸다(위 '시간표 링크로 앱 열기').
   더 넣는다면 캘린더 내보내기, 위젯, 수강편람 알림(`앱_확장_계획.md`, 위 '앞으로 기능을 만들 때').
3. 개인정보 처리방침과 문의 페이지(update74, 11/1): 문서·법무가 쓴 문안(공유 폴더 `개인정보_처리방침.md` 2·3절)을 `docs/legal/privacy.md`·`support.md` 로 옮기고
   `scripts/legal_pages.py` 가 `web/privacy/index.html`(https://archi142857.github.io/tt-wizard/privacy/)·`web/support/index.html`(…/support/)로 만든다
   (처음 시행일 2026년 11월 1일, 의견 보내기 줄은 앱에 들어가서(프론트엔드 e9a70a9) update76 에서 `FEEDBACK_IN_APP` 를 켰다, 앱 묶음에는 넣지 않는다. 시험 `tests/test_legal_pages.py`).
   **바꿀 때**(update81, 11/3 법무·문서가 비공개 테스트 신청·오픈채팅방·테스트 의견을 더한 판): 17절 '바꾸면 시행일 7일 전에 이 페이지에 알려요 … 이전 판도 볼 수 있게 둬요'
   (사용자 11/1). 그래서 올리는 날 + 7일을 `REVISED`(지금 2026년 11월 10일)로 두고 맨 위 시행일과 17절 기록에 쓰며(원문의 `【이 판 시행일】`), 지난 판은 풀어 둔 채로
   `docs/legal/privacy-2026-11-01.md` → `web/privacy/2026-11-01/` 에 남긴다(17절 '처음 시행' 줄에서 링크). 다시 바꾸면 그 판을 새 이전 판으로 남기고 `REVISED`·`PAGES` 를 고친다.
   `【앱에 들어간 뒤에 넣음】` 은 기능마다 따로 켠다(`LATER_FEATURES`: 의견 보내기 `FEEDBACK_IN_APP`, 공유 화면의 앱 단추 `SHARE_APPS_IN_APP`).
   공유 카드는 프론트엔드 ui100a(eab3a92, 11/3 15:35)로 앱에 들어가서 update83 에서 켰다: 11/3 에 올린 11/10 시행 판에 같이 넣어 7일 전 알림을 지키고,
   17절 바뀐 줄에도 적었다. **11/4(update91)**: 테스트 방이 오픈채팅에서 카카오톡 팀채팅으로 바뀌어(사용자 11/4) 법무가 1·2·3·4·5·9·12·17절을 고쳤다
   (카카오톡 프로필 이름·사진이 보이고 친구 추가가 될 수 있음, 이틀 안의 글만 가릴 수 있음, 방을 닫으면 대화·사진·파일이 지워짐). 11/10 판이 시행되기 전에 고쳐서
   `REVISED` 를 올린 날 + 7일(2026년 11월 11일)로 미뤘고, 그때까지는 11/1 판이 시행 중이었다(이전 판은 그대로 11/1 판 하나).
   **11/12(update99)**: 테스트용 구글 그룹(문서 초안 2-2절, 법무 11/11 '그대로', 사용자 11/11 카페 테스터는 '링크만 눌러서 바로 되게')을 1·3·4·5·7·8·15절에 더한 판.
   `REVISED` 2026년 11월 20일(11/13 안에 푸시하면 시행일 7일 전 알림이 된다), 11/11 판은 `docs/legal/privacy-2026-11-11.md` → `web/privacy/2026-11-11/` 로 남기고
   17절 11/11 줄 끝에서 링크한다. 11/1 이전 판의 '…전날까지' 날은 11/11 로 굳혔다(이전 판이 둘이 되어 그 앞 판은 지금 판 시행일을 따라가지 않는다).
   그룹은 이 알림과 함께 연다(법무 11/11: 받는 것·목적·받는 곳이 11/11 판과 같아서. 17절 이 판 줄에 '테스트용 구글 그룹은 알림과 함께 엽니다' 를 같이 적었다).
   다음에 바꿀 것: 베타 테스터 닉네임(2-1절, 법무 11/11 '그대로'). 닉네임 설문 7일 전까지, 그리고 이 판이 시행된 11/20 뒤에 올려 시행 전 판이 겹치지 않게 한다.
   모양은 디자인 규칙 '처리방침·문의 웹 페이지'(update78 에 11/2 디자인 요청대로: 머리는 앱 상단 바와 같은 워드마크 그림(다크는 `wordmark-dark`), 제목 20/28·절 제목 17/24 `heading`,
   본문 16/24, 카드 모서리 20, 폰 좌우 여백 20).
   **11/15(update116)**: 사용자 11/15 '구현한 기능 싹 다 릴리즈'로 문서가 11/27 판(학과·학번·들은 과목·성적, 캘린더 파일, 알림, 비고의 담당자)에 로그인(계정과 친구)을 합친 판을
   올리는 날 시행한다(`REVISED` 2026년 11월 15일. 17절에 '새 기능을 켜는 분에게만 해당하는 내용은 켤 때 화면에서 알리고 바로 시행'을 더해 7일 알림 없이, 법무 11/15 오전).
   11/20 판(테스트용 구글 그룹)은 그룹을 열지 않아 시행하지 않았고 이전 판으로 두지 않는다(17절 갈음 줄). 이용 규칙 `docs/legal/terms.md` → `web/terms/`(`TERMS_REVISED`),
   계정 삭제 안내 `docs/legal/delete-account.md` → `web/delete-account/`(메일 제목 'TT Wizard 계정 삭제 요청')을 더했다. 'Tachyon으로 보내기' 줄은 단추를 켤 때(`TACHYON_IN_APP`).
   같은 날 오후(update117): 17절 '새 기능을 켜는 분에게만 해당하는 내용은 그 기능을 켜는 화면에 이 방침 링크를 두어 알리고 바로 시행합니다'로 고쳤다
   (사용자 11/15 13:58 로그인 카드에서 '서버에 두는 것' 목록을 빼서, 법무 11/15 오후). 시행일은 그대로 11/15.
   앱의 `PRIVACY_URL` 은 프론트엔드가 넣는다. Play 처리방침 칸과 App Store 처리방침·지원 주소에 이 둘을 적고, Play 데이터 보안의 계정 삭제 칸에 …/delete-account/ 를 적는다.
   **바뀜 알림 판**(update153, 프론트엔드 ui163 과 같이. 정식 출시 뒤 판이 바뀔 때마다 앱을 새로 내지 않고 앱 안 7일 알림을 하려고): `data/policy.json`
   = `{"next": 시행일, "posted": 올린 날, "markTo": 정보 줄 값 끝 날, "docs": ["privacy", "terms"] 가운데 바뀌는 것}`(한국 시각 `YYYY-MM-DD`, docs 를 빼면 둘 다)을
   `export_web.py` 가 꼴을 본 뒤 `web/data/policy.json` 으로 옮긴다. 올린 날에서 시행일까지 7일이 안 되거나(17절) markTo 가 시행일보다 앞이거나 열쇠가 틀리면 배포를 멈춘다
   (받는 쪽은 틀린 파일을 버리고 앱에 적힌 11/30 판을 써서 새 판 알림이 소리 없이 안 나가니까). 시행일은 그 문서 페이지의 `REVISED`·`TERMS_REVISED` 와 같아야 한다(시험.
   update258 부터는 배포도 멈춘다. 이 판에서 바뀌지 않은 문서는 `past` 에 있는 마지막 판의 시행일로 견준다).
   `past`(update182, 없어도 된다)는 앞서 시행된 판들이다(같은 꼴, 시행일 차례). 정보 화면의 두 줄이 지금 시행 중인 판의 시행일을 보이는데, 새 판이 시행되기 전이거나 새 판에서
   바뀌지 않은 문서의 날짜가 여기에 있다. 새 판을 올릴 때 지금 적힌 판을 이리로 옮긴다. `past` 를 모르는 앱(0.12.5 까지)은 그런 문서를 앱에 적힌 11/30 로 보인다.
   `sameDay: true`(update182)는 올린 날 바로 시행한 판에만 둔다(`posted` = `next`, 7일을 보지 않는다. 처리방침 제17조① 단서에 드는 내용만). 바뀜 알림은 뜨지 않고 정보 화면의 날짜만 바뀐다.
   0.12.5 까지의 앱은 올린 날과 시행일이 같은 판을 버리고 앱에 적힌 11/30 로 보인다.
   새 판을 올리는 커밋에서 페이지(`legal_pages.py`)와 이 파일을 같이 고친다. 시행 뒤에도 지우지 않고 다음 판까지 둔다(서비스 워커는 같은 사이트 파일을 네트워크 먼저,
   안 되면 저장해 둔 것으로 주므로 지우면 웹에서 옛 판이 남는다. 날짜가 지난 판은 받는 쪽이 아무것도 띄우지 않는다). 앱에 적힌 판이 11/30 판이라 그 판 동안은 파일이 없어도 된다.
   **12/3(update173)**: 사용자 12/3 '오늘'(처리방침 그다음 판을 올릴 날), 법무 12/3 '그 글로 올려'. 문서가 쓴 그다음 판(공유 폴더 2-4절 처리방침에 라이팅 12/3 두 곳,
   4-1절 이용약관, 3절 문의에 2-3절 '가입할 때')을 12/3 에 올려 7일 알림, `REVISED` 와 `TERMS_REVISED` 2026년 12월 10일. 11/30 판은 `privacy-2026-11-30.md`,
   `terms-2026-11-30.md` → `web/privacy/2026-11-30/`, `web/terms/2026-11-30/`(올렸던 페이지와 본문이 같다), 11/15 판들의 '…전날까지'는 11/30 으로 굳혔다.
   첫 바뀜 알림 판 `data/policy.json` = `{"next": "2026-12-10", "posted": "2026-12-03", "markTo": "2026-12-17", "docs": ["privacy", "terms"]}`.
   그날 같이 켜는 것(법무 12/2): `CONSENT_FROM`, `GRAD_SYNC_FROM`(account.js), `SINCE`(cleanup_signups.py)는 이 묶음에서 `2026-12-10`, 가입 화면과
   졸업 요건 정보 동기화 화면은 프론트엔드, 친구에게 붙인 이름의 서버 저장은 백엔드 다음 묶음, Play 데이터 보안과 키 없는 연결은 사용자. 끔 문장(제1조②)은 update172 가
   main 에 들어간 뒤라서 넣었다(법무 12/3 ①). 12/3 안에 못 올리면 날짜 셋(두 시행일, policy.json)을 올리는 날 + 7일로 고친다.
   **12/15(update182)**: 사용자 12/15 '의견 보내기만 오늘부터'. 문서가 쓰고 라이팅과 법무가 본 그다음 판(공유 폴더 2-4절)에서 앱에서 바로 의견 보내기와 출처 알려 주기만 먼저 낸다.
   제17조① 단서(새 기능을 켜는 이용자에게만 적용되는 내용이고 보내기 화면에 이 방침의 링크가 있다, 법무 12/14)로 올린 날 시행한다: `REVISED` 2026년 12월 15일, policy.json 은
   `sameDay`. 이용약관은 바뀌지 않아 `TERMS_REVISED` 는 12월 10일 그대로다. 12/10 판은 `privacy-2026-12-10.md` → `web/privacy/2026-12-10/`(올렸던 페이지와 본문이 같다), 11/30 판의
   '…전날까지'는 12/10 으로 굳혔다. 같은 커밋에서 의견 보내기를 켜고(`FEEDBACK_FROM`, 규칙의 `feedbackOpen`, `docs/feedback.md` 2절) 문의 페이지, 계정 삭제 안내, 루트 README 의 글을
   바꾼다(공유 폴더 2-4절 '처리방침 밖'). 올리는 날이 넘어가면 `REVISED`, policy.json 의 `next` 와 `posted`, `FEEDBACK_FROM`, `feedbackOpen` 을 그날로 고친다.
   **12/15(update191)**: 나머지(로드맵 이미지, 편람 원본과 받는 횟수, 친구에게 보이기)와 관리자 글(관리자 화면의 회원 명단, 관리자 권한의 사용 기록, 법무 12/15)은
   단서에 들지 않아 7일 전에 올려 12/24 에 시행한다. 회원 명단과 사용 기록은 그날부터 켠다: `REVISED` 2026년 12월 24일, 12/15 판은
   `privacy-2026-12-15.md` → `web/privacy/2026-12-15/`, 12/10 판의 '…전날까지'는 12/15 로 굳혔고 policy.json 의 `past` 에 12/15 판을 옮겼다. 로드맵 이미지가 그날까지 앱에 없으면
   그 글을 뺀다. 12/17 을 넘겨 올리면 `REVISED` 와 policy.json 을 올리는 날 + 7일로 고친다.
   **12/16(update203)**: 사용자 12/15(당근 처리방침 그림 둘) '사진처럼 이전 버전도 쉽게 볼 수 있도록 해야할 것 같음. 그리고 (둘째 그림) 이런 것도'. 처리방침과 이용약관(이전 판도)에
   목차와 이전 방침 고르기(시행일로 고름), 지금 처리방침에 쉽게 보는 페이지로 가는 버튼을 붙였다(꼴은 디자인 203판, 원문의 글은 그대로). 쉽게 보는 개인정보 처리방침은
   `docs/legal/privacy-easy.md`(문서가 공유 폴더 2-6절에 쓰고 라이팅과 법무가 봄) → `web/privacy/easy/`. 앱과 Play Console 의 처리방침 주소는 전문(`/privacy/`) 그대로다.
   **처리방침을 바꿀 때는 같은 커밋에서 `privacy-easy.md` 의 기준 시행일과 글도 맞춘다**(법무 12/15). 다르면 페이지를 만들다가 멈춘다. 이전 판은 `PAGES` 에 더하면 고르는 칸에 저절로 나온다. 그 글의 시행일 아래에는
   `이 방침의 적용 기간은 <시작>부터 【이 판 시행일】 전날까지입니다. 최신 방침은 …에 있습니다.` 문단을 더한다(없으면 멈춘다). 아직 시행 중인 방침을 `이전 판`이라고 하지 않게 한 글이다(라이팅 12/16).
   보호책임자·문의는 정보 탭 개발자 정보와 같은 이름·메일이다(사용자·법무 10/23).
   스토어 등록 자료(디자인: 글·그래픽 이미지는 됐고 휴대전화 스크린샷이 남았다), 콘솔의 데이터 보안·개인정보 라벨.
   오픈소스 라이선스 화면과 고지문은 됐다(10/22·23, 위 '권한·기기 백업·오픈소스 고지').
4. 저장한 시간표를 웹뷰 밖에도 두기: 아이폰은 했다(update265, 위 '기기에 둔 값의 사본'). 안드로이드의 웹뷰가 저장 공간을 스스로 지운다는 것은 보지 못해서 두지 않았다.
5. iPad 지원 여부. 캠퍼스 마법 지도 자료의 스토어 배포 허락은 11/5 받았다(Google Play 무료, iOS 도 같은 조건, 광고·유료 기능은 그때 다시 협의).
6. Google Play: 개인 계정이라 테스터 12명이 14일 동안 비공개 테스트를 한 뒤 프로덕션을 신청했다(12/16 승인).

## 폰에서 볼 것 (아직 안 봤다)

클라우드에서는 네이티브 빌드를 못 해서 아래는 코드와 가짜 Capacitor 로만 확인했다. Actions 의 디버그 APK 를 안드로이드 폰에 깔아 본다.

1. 비행기 모드로 처음 켜도 과목 검색과 시간표 만들기가 된다(앱에 넣은 자료). 켤 때 흰 화면이 번쩍이지 않는다.
2. 뒤로 가기: 열린 시트 닫기 → 이전 화면 → 첫 화면에서는 앱이 내려간다(다시 열면 그대로).
3. 상태 바의 시계·아이콘이 라이트·다크 기기 모두에서 보인다. 앱을 켜 둔 채 기기 테마를 바꾸고 돌아와도 보인다(위 '안드로이드 상태 바 글자색').
4. 이벤트 테마: 기기 날짜를 12월(1~31일, 디자인 75판)로 옮기면 크리스마스 테마가 켜진다(앱은 주소로 켤 수 없다). 짙은 초록 바탕 위에서 상태 바 글자가 밝게 나오고,
   `테마` 탭에서 `기본`을 고르면 기기 테마에 맞게 돌아온다. 코드로는 `DARK` = 밝은 글자(안드로이드 `setAppearanceLightStatusBars(false)`, iOS `.lightContent`)다.
5. 정보 화면의 바깥 링크가 앱 안 브라우저(Custom Tab)로 열린다. 과목 시트의 `강의평`(프론트엔드가 넣은 뒤)은 기기의 기본 브라우저나 에브리타임 앱으로 열리고,
   돌아오면 앱 화면이 그대로다.
6. 시간표 이미지: 목록 시트의 `이미지로 저장`이 사진 앱의 `TT Wizard` 앨범에 들어가고, 머리 줄 공유 버튼의 `이미지로 공유`가 공유 시트를 연다. 저장한 이미지를
   항목 목록 맨 아래의 `이미지로 추가`로 고르면 같은 시간표가 돌아온다. 카카오톡 '사진'으로 받은 것은 `jpeg` 오류, '파일'로 받은 것은 불러와진다.
   안드로이드 9 이하 폰이 있으면: 처음 저장할 때 저장소 권한을 묻고, 거절하면 `사진 접근이 꺼져 있어요` [설정] 이 앱 정보 화면을 연다.
7. 시간표 링크: 공유 버튼의 `링크로 공유`가 공유 시트를 연다(카카오톡 등). 받은 링크를 앱이 깔린 폰에서 누르면 앱이 열리고 시간표가 들어간다
   (디버그 APK 는 설정의 '기본으로 열기'에서 링크를 손으로 켠 뒤. 위 '시간표 링크로 앱 열기'). 앱을 켜 둔 채 다른 링크를 눌러도 들어간다.
   앱을 뒤로 보내고 한참 뒤(시스템이 정리한 뒤)에 눌러도 그 링크가 열리는지, 링크로 열었던 앱을 나중에 아이콘이나 최근 앱에서 열면 예전 링크가 또 뜨지 않는지(update208).
8. 홈 화면 위젯: 홈 화면을 길게 눌러 위젯 > TT Wizard 에서 셋을 놓고 앱을 한 번 열었다 내린다(10/30 첫 판은 비어 있었다). 대표 시간표가 보이고, 수업 시작·끝 뒤
   (늦어도 10분쯤) 다음 수업이 바뀐다. 오늘 수업을 4×4 로 늘리면 행이 늘고, 기기 테마를 바꾸면 위젯 색이 따라간다(주간 격자 그림도). 주간 시간표를 누르면 앱의 내 시간표가 열린다.
   대표 시간표·출발 지점을 바꾸고 앱을 내리면 위젯이 바뀐다. 위젯을 먼저 놓아 `앱을 열면 대표 시간표가 보여요` 가 뜬 뒤에 앱을 열었다 내려도
   (지우고 다시 놓지 않아도) 수업이 보여야 한다(update69). 다음 수업 위젯의 큰 출발 줄(update70)이 크기를 줄여도 남는지, 빈 상태가 가운데에 모이는지,
   위젯을 누르면(update72) 그 요일 동선 지도가 바로 뜨는지(앱을 끈 채로 눌러도, 켜 둔 채 다른 탭에 있다가 눌러도), 뒤로 가면 추천 시간표인지.
   update77: 다음 수업 위젯의 출발 시각 블록(가운데 큰 시각, 블록 아래 여백이 좌우와 같은지, 2×2 를 낮게 줄였을 때), `5분 지각`, 수업을 누르면 그 항목 시트가 뜨는지
   (다음 수업의 과목명 줄·오늘 수업의 행·주간 시간표의 칸. 앱을 끈 채로·켜 둔 채로, 대표가 아닌 시간표를 보고 있을 때. 주간 칸은 안드로이드 12 이상). 동선 지도 위젯(update71): 그날 길·번호 핀·집 핀·파선이 앱의 동선 지도와 같은지,
   4×4 로 늘리면 지도도 커지는지, 기기 다크에서 지도가 다크인지, 수업이 끝난 저녁에는 다음 수업 날 지도로 넘어가는지, 오른쪽 아래 출처가 보이는지.
   update78: 위젯 넷 맨 위의 머리 띠(위 모서리가 위젯 모서리와 맞는지), 테마 탭에서 라이트·다크를 고르고 앱을 내리면 위젯이 그 한 벌이 되는지(기기 다크 모드와 반대로 골라서),
   기본으로 돌리면 다시 기기를 따르는지, 기기 날짜를 12월로 옮기고 다음 날 0시(또는 앱을 열었다 내리기) 뒤 크리스마스 한 벌(흰 카드·초록 띠, 격자의 짙은 칸은 흰 글자, 초록 길·핀)이 되는지,
   그 해 크리스마스를 끄면 고른 것으로 돌아오는지. 좁은 2×2·큰 글자 크기에서 큰 시각이 `…` 없이 줄어드는지, 수업 줄·행·칸을 누를 때 물결이 보이는지.
   update210: 개강 전이면 머리가 `첫 수업 9월 1일 (화)`(동선 지도는 `첫 수업 날 …`)이고 위젯을 좁혀도 `…` 없이 날짜가 남는지, 주간 시간표의 좁은 칸에서 강의실이 `26동` 처럼 건물만 남는지.
   update220: 이름이 아주 긴 시간표에서 오늘 수업의 날짜와 주간 시간표의 학기가 잘리지 않는지, 행의 강의실과 걷기 사이가 떨어져 보이는지, 화면 읽기가 그 사이에서 쉬는지.
   update240: 수업이 셋이 넘는 날 오늘 수업의 마지막 행에서 강의실이 아래로 잘리지 않는지, 못 보인 수업이 `외 n개` 로 나오는지, 위젯을 위아래로 늘이고 줄일 때마다 행 수가 맞게 바뀌는지, 폭을 줄이면 `걷기 n분` 이 통째로 빠지는지(기기 글자를 크게 하고도).
   update277: 대표 시간표에 시간이 정해지지 않은 강의가 하나, 여럿, 그런 강의만 있을 때 주간 시간표의 격자 아래에 줄로 보이는지, 위젯을 줄이면 `외 n개` 가 되는지, 줄을 누르면 그 강의의 항목 시트가 뜨는지(안드로이드 12 이상),
   75분 칸에 강의실이 남는지. 그런 강의만 있을 때 다른 셋의 글, 앱을 업데이트하고 아직 열지 않았을 때의 넷, 톡백이 `시간 미정 사회봉사 1` 로 읽는지.
   update142: 크리스마스 한 벌에서 주간 격자의 맨 위 과목이 노랑, 맨 아래가 갈색, 나머지가 위에서 아래로 옅은 초록 → 짙은 초록인지(앱 화면 격자와 같은 색), 다음·오늘 수업의 점도 그 색인지.
   update296: 오전 수업만 있는 시간표에서도 큰 주간 시간표가 9시부터 18시까지 보이는지, 8시에 시작하거나 18시 뒤에 끝나는 수업이 있으면 그만큼 넓어지는지, 위젯을 낮추면 저녁부터 한 시간씩 빠져 75분 칸에 과목명과 강의실이 남는지,
   그때마다 누르는 칸과 지금 줄이 그림과 맞는지.
   update98: 주간 시간표 오늘 열의 지금 줄이 시각 자리에 있는지, 홈 화면을 켜 둔 채로 10~20분 뒤에 내려가는지, 화면을 오래 끈 뒤 켜면 곧 맞는지,
   수업 칸 위에서도 보이는지(다크·크리스마스), 격자 끝 시각이 지나면 없어지는지, 주말(토·일 열이 없을 때)과 학기 밖에는 없는지.
9. 공유 카드의 바로 보내기(update80, 프론트엔드가 카드를 넣은 뒤): 카카오톡·인스타·문자가 깔린 앱만 단추로 나오고 아이콘이 폰의 앱 아이콘과 같은지.
   카카오톡 → 친구·채팅 고르는 화면에 링크, 인스타 DM → 받는 사람 고르는 화면, 인스타 스토리 → 시간표 이미지가 든 스토리 편집 화면, 문자 → 글이 채워진 새 메시지가 바로 뜨는지
   (한 번 더 고르는 창이 뜨면 그 앱이 받는 화면 이름을 바꾼 것: 동작은 하지만 `SharePlugin.TARGETS` 의 낱말을 고친다). 카카오톡을 지운 뒤 카드를 다시 열면 단추가 없어지는지.
10. 계절 아이콘(update108, 디자인 125판, 안드로이드 11 이상): 홈 화면에 앱 아이콘을 둔 채 앱을 내리고, 설정에서 날짜를 12월 1일로 바꾼다.
   홈 화면·앱 서랍의 아이콘이 크리스마스 판이 되는지, **홈 화면에 둔 아이콘이 없어지지 않고 그 자리에서 그림만 바뀌는지**, 이름이 TT Wizard 그대로인지,
   눌러서 앱이 열리는지(크리스마스 테마, 시작 화면 아이콘), 위젯을 누르면 열리는지, 시간표 링크가 앱으로 열리는지. 앱을 켠 채로 날짜를 바꾸면
   앱을 내릴 때 바뀐다. 날짜를 자동으로 되돌리면 기본 아이콘으로 돌아오는지(그때도 홈 화면 아이콘이 남는지). 테마 아이콘(단색)을 켠 기기는 단색 TT 그대로인지.
11. 폰 알림(update109, 화면이 붙은 뒤): 과목이 든 시간표가 처음 보일 때 권한을 묻는지(안드로이드 13 이상), 한 번 거절하면 정보 > 알림의 스위치 둘이 꺼진 모양이고 켜면 다시 묻는지,
   두 번 거절하면 '폰 알림 권한 꺼짐 ↗'이 폰 설정을 여는지. 폰 설정에서 알림을 켜고 돌아오면 앱을 껐다 켜지 않아도 알림이 오는지(update208).
   수업 시작 전 고른 시각(출발 n분 전)에 `과목, 10:18 출발` 알림이 오는지(5분쯤 이르거나 늦을 수 있음), 폰을 책상에 한 시간 넘게 둔 뒤에도 오는지, 폰을 껐다 켜고 앱을 안 연 채로도 오는지,
   앱을 이틀 안 연 뒤에도 오는지, 8일 넘게 안 연 뒤(방학 뒤 개강 첫날)에도 오는지, 공휴일과 종강 뒤에는 안 오는지(update208). 누르면 그 항목 시트가 열리는지, 잠금 화면에서 '민감한 내용 숨기기'를
   켜면 `수업 알림` 과 `곧 출발 시각`만 보이는지, 폰 설정에 채널 '수업 알림'·'편람 알림'이 따로 있는지. 편람 알림은 켜고 1분쯤 뒤 한 번 받아 보고(알리지 않음) 그 뒤 하루 두 번.
   접힌 알림이 한 줄이고 끝이 잘리지 않는지, 펼치면 편람 알림이 세 줄이나 네 줄인지(update220).
    '알람 및 리마인더'(update212, 안드로이드 14 이상은 처음에 꺼져 있다): 켜고 돌아오면 그다음 수업 알림부터 정한 분에 오는지, 며칠 안 연 뒤에도 그런지, 끈 다음에도 알림이 오는지(앞뒤 몇 분).
   계정 알림(update219, 12/31 부터): 시험 계정으로 로그인한 앱을 내리고 관리자 화면에서 그 계정을 정지한 뒤 앱을 안 열고 두면 하루 안에 한 번만 오는지, 누르면 친구 탭에 정지 카드가 보이는지,
   앱을 열어 카드를 먼저 본 정지는 안 알리는지, 로그아웃한 뒤의 정지도 안 알리는지, 채널 '계정 알림'은 첫 알림이 올 때 생기는지.
12. 앱 안 구글 로그인(update111, 데모 빌드를 내부 테스트로 깐 폰, 화면이 붙은 뒤): `구글로 계속하기` → 폰의 'Google 계정으로 로그인' 시트에 폰의 계정이 나오는지,
   고르면 로그인되고(학교 계정이면 '서울대 계정'), 시트를 닫으면 아무 일 없는지. 다른 기기(웹)에서 같은 계정으로 들어가 시간표가 맞춰지는지, 로그아웃 뒤 다시 로그인하면
   계정을 다시 묻는지. 시트 대신 오류가 나면(`NO_ACCOUNT`) Firebase 안드로이드 앱의 SHA-1 이 그 빌드 서명과 맞는지 본다.
13. 공유하고 돌아오기(update194): 12월이나 1월에 새로 깐 앱에서 시간표 링크를 문자로 공유하고(공유 시트에서 5초 넘게 머문 뒤 고르는 것도) 뒤로 누르면 앱이 그대로 있는지,
   그 뒤 홈으로 나가면 아이콘이 이달 것으로 바뀌는지. 다음 달에도 한 번(아이콘이 바뀌는 때는 사람마다 달마다 한 번이다).
14. 기기 글자 크기(update194): 설정에서 글자를 가장 크게 하고 앱을 열면 화면 글자가 처음부터 커져 있는지(한 번 튀지 않는지), 시간표 이미지와 로드맵 이미지는
   글자 크기와 상관없이 같은지, 앱을 켜 둔 채 글자 크기를 바꾸고 돌아와도 맞는지.

### 아이폰 (TestFlight 판)

시뮬레이터에서 본 것(위 '시뮬레이터에서 둘러보기') 말고는 아무것도 못 봤다. 위의 1~7 도 아이폰에서 같이 본다(뒤로 가기는 왼쪽 가장자리에서 밀기).

1. 찾는 동안 화면이 멈추지 않는지. 추천 시간표를 찾는 일은 작업자(`js/search-worker.js`)가 하는데, 앱의 주소(`capacitor://`)에서 작업자가 안 열리면 화면 쪽에서 돌아 버벅인다.
2. 위젯 넷: 홈 화면을 길게 눌러 위젯 > TT Wizard 에서 고를 때 제 시간표가 보이는지(앱을 안 열었으면 지어낸 보기), 놓으면 바로 보이는지, 수업이 시작하고 끝날 때 바뀌는지.
   앱에서 시간표나 테마를 고치고 나가면 몇 초 안에 바뀌는지. 크기마다 글이 잘리지 않는지, 큰 글자 설정에서도 그런지.
3. 동선 지도와 그 위젯: 지도가 앱에 없고 웹에서 온다. 처음 켤 때 지도가 늦지 않은지, 비행기 모드로 처음 켰다가 연결하면 앱을 다시 켜지 않아도 지도가 나오는지. 위젯을 처음 놓았을 때 지도가 바로 나오는지, 시간표를 고치고 바로 홈 화면으로 나가도 새 지도로 바뀌는지, 지도를 그리는 동안(앱을 켜고 4초 뒤) 화면이 버벅이지 않는지. 저녁에는 다음 수업 날로 넘어가는지.
4. 위젯을 누르면: 다음 수업은 그 수업의 항목 시트, 오늘 수업의 행과 주간 시간표의 칸과 그 아래의 줄도 그 수업, 나머지는 그날 동선 지도. 앱이 꺼져 있을 때와 켜져 있을 때 둘 다.
5. 홈 화면 색조(길게 누르기 > 편집 > 사용자화), 투명, 다크, 스탠바이에서 글이 읽히는지, 지도가 제 색으로 나오는지. 기기 날짜를 12월로 옮기면 크리스마스 한 벌이 되는지.
6. 알림(화면이 붙은 뒤): 묻는 창이 뜨는지, 고른 시각에 `과목, 10:18 출발`이 오는지, 누르면 그 항목 시트가 뜨는지(앱이 꺼져 있을 때도 한 번만), 앱을 하루 안 열어도 오는지, 공휴일에는 안 오는지,
   잠금 화면에서 미리 보기를 끄면 `곧 출발 시각`만 보이는지. 편람 알림은 앱을 며칠 안 열었을 때 얼마나 오는지(시스템이 깨워 줘야 한다).
   계정 알림도 위 안드로이드 11 처럼 본다(편람 알림이 오는 때에 같이 묻는다).
7. 캘린더: 공유 시트의 `캘린더`를 누르면 수업을 모은 창이 저절로 뜨는지, `모두 추가`를 누르면 캘린더 앱에 들어가는지, 창을 닫고 `앱으로 돌아가기`를 누르면 앱으로 오는지. 그 쪽을 띄운 채 다른 앱에 갔다 와도 `창 다시 열기`가 되는지.
8. 링크: 문자나 카카오톡에서 받은 시간표 링크가 앱으로 열리는지(`apple-app-site-association` 을 올린 뒤).
   `이미지로 추가`: 고르는 창에 카메라가 없는지, 사진에 저장한 시간표 이미지와 파일로 받은 것이 다 들어오는지(update257).
9. 의견 보내기가 되는지(앱의 출처 `capacitor://localhost` 를 서버가 받는 것은 12/17 에 확인했다).
10. 로그인(화면이 붙고 `docs/account.md` '아이폰 앱의 로그인'의 콘솔 일을 마친 뒤): Google 로 들어가면 웹과 같은 시간표가 오는지, 창을 닫으면 아무 일 없는지, 로그아웃 뒤 다른 계정을 고를 수 있는지,
    앱을 껐다 켜도 로그인이 남는지. Apple 로 들어가면 이름과 이메일을 묻지 않는지, 콘솔의 사용자 목록에 이메일이 비어 있는지, 같은 이메일의 Google 계정이 그대로 남는지.
    Apple 계정을 지울 때 로그인 창이 한 번 더 뜨는지, 지운 뒤 설정 > Apple 계정 > `Apple로 로그인`에서 TT Wizard 가 없어졌는지(Firebase 의 서비스 ID 칸에 번들 ID 를 넣은 것이 맞는지 여기서 안다).
    로그인한 채로 그 설정에서 TT Wizard 의 연결을 끊고 앱을 다시 열면 로그아웃되고 까닭이 나오는지, 다시 로그인하면 시간표가 그대로인지.
11. 나이대(update285): 한국 계정으로 처음 켤 때와 로그인할 때 아무것도 안 묻는지. 시험 환경의 텍사스 계정으로 13세 미만이면 로그인이 안 되고 까닭이 나오는지, 13세부터는 로그인되는지.

## 확인한 것 (10/1)

- 클라우드 세션은 안드로이드 SDK·Gradle·Maven 서버에 닿지 않아 네이티브 빌드는 Actions 에서만 한다.
- 앱 묶음을 가짜 Capacitor(안드로이드)로 브라우저에 띄워: 원격 자료 사용·저장, 실패 시 저장본, 저장본이 없으면 스냅샷,
  3초 넘게 늦으면 스냅샷으로 먼저 열고 늦은 응답은 다음에 사용, 뒤로 가기(시트 닫기 → 이전 화면 → 앱 내리기), 내장 글꼴(CDN 요청 없음).
  같은 것을 `tests/native_runner.mjs`(node)가 확인한다.
- 10/4: 화면 코드와 `native.js` 를 가짜 안드로이드 Capacitor 로 함께 띄워, 기본 테마에서는 기기 테마를 바꿀 때마다 `SystemBars.setStyle("DEFAULT")` 가 가고
  크리스마스 테마에서는 처음 `DARK` 한 번뿐인 것을 봤다. 플러그인 쪽 동작은 `@capacitor/android`·`@capacitor/ios` 8.5.2 소스로 읽었다
  (`Capacitor.Plugins.SystemBars` 는 번들러 없이도 네이티브가 만들어 준다).
