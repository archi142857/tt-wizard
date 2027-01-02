<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="web/icons/wordmark-dark.svg">
    <img src="web/icons/wordmark.svg" alt="TT Wizard" height="56">
  </picture>
</h1>

<p align="center">
  가장 가까운 한 주<br>
  <a href="https://archi142857.github.io/tt-wizard/"><b>웹에서 바로 쓰기</b></a><br>
  <a href="https://play.google.com/store/apps/details?id=com.ttwizard.app"><b>Google Play에서 설치하기</b></a><br>
  <a href="https://apps.apple.com/kr/app/id6848249397"><b>App Store에서 설치하기</b></a>
</p>

<p align="center">
  <img src="docs/screenshots/hero.png" alt="컴퓨터에서 본 추천 시간표 화면: 화요일 시간표와, 수업 사이를 걷는 길과 걸리는 분을 그린 지도" width="100%">
</p>

서울대학교 관악캠퍼스에서 들을 과목을 담으면, 분반마다 다른 시간과 강의실을 모두 비교해서 일주일 동안 강의실 사이를 걷는 시간이 가장 짧은 분반 조합을 찾아 주는 시간표 앱입니다. 학과와 학번을 넣으면 졸업 요건을 미리 보고 남은 요건을 채우는 과목을 찾을 수 있고, 로그인하면 여러 기기에서 같은 시간표를 쓰며 친구와 서로의 시간표를 봅니다.

같은 과목이라도 분반마다 강의실이 다른 경우가 많습니다. 2026년 2학기 학부 과목 가운데 분반이 둘 이상이고 강의 건물이 나와 있는 과목을 보면, 절반이 넘는 54%는 분반들이 서로 다른 건물에 흩어져 있습니다. 관악캠퍼스는 넓은 데다 언덕이 많아서, 분반을 어떻게 고르느냐에 따라 한 학기 동안 걷는 시간이 꽤 달라집니다.

서울대학교 공식 서비스가 아닙니다. 학생 개인이 만든 앱입니다.

## 쓰는 법

1. 처음 열면 웹 브라우저에서는 소개 페이지가, 앱에서는 탭마다 한 장씩 처음 안내가 나옵니다. 이어서 로그인과 학과, 학번을 묻는데, 둘 다 건너뛰고 나중에 넣어도 됩니다.
2. `동선 탐색` 탭에서 학기를 고르고 들을 과목을 검색해 담습니다.
3. 하루를 시작하고 끝낼 곳과 필요한 조건을 정하고 `시간표 만들기`를 누릅니다.
4. 후보를 눌러 요일마다 동선을 보고, 마음에 들면 `저장하기`를 누릅니다. 저장한 시간표는 `시간표` 탭에 모입니다.

## 할 수 있는 것

아래 탭은 `시간표`, `동선 탐색`, `졸업 요건`, `친구`, `테마` 다섯입니다(컴퓨터에서는 왼쪽 메뉴). 폰에서는 탭 첫 화면을 옆으로 밀어 다른 탭으로 넘어갑니다.

### 동선 탐색

<p align="center">
  <img src="docs/screenshots/explore.png" alt="과목 다섯 개를 담고 출발과 도착을 기숙사 919A동으로 고른 화면" height="520">
  &nbsp;
  <img src="docs/screenshots/result.png" alt="추천 시간표: 화요일 시간표와 하루 동선 지도, 걷기 42분, 1위 후보 카드" height="520">
</p>

- 들을 과목을 담으면 시간이 겹치지 않는 분반 조합을 모두 비교해서, 한 주 동안 걷는 시간이 짧고 지각이 적은 순서로 보여 줍니다.
- 요일마다 수업 순서대로 걷는 길을 지도에 그리고 구간마다 몇 분 걷는지 적어 줍니다. 쉬는 시간 안에 가기 빠듯한 수업은 몇 분 지각하는지도 알려 주고, 지도는 크게 펼치거나 확대해 볼 수 있습니다.
- 후보마다 한 주에 걷는 시간과 학교 가는 요일, 지각하는 수업이 한 줄로 나옵니다. 마음에 드는 후보는 바로 저장합니다.
- 하루를 시작하고 끝낼 곳(정문, 기숙사 동, 행정관 정류장, 다른 건물)을 고릅니다. 걷는 시간은 늘 오르막과 계단을 반영해 계산합니다.
- `추가 설정`에서 공강 요일과 점심시간을 정하면 그 조건을 지키는 조합만 찾습니다. 맞는 조합이 없으면 왜 없는지와 걸리는 과목을 알려 줍니다.
- 과목마다 들을 분반만 켜 둘 수 있고, 강의실이나 시간이 아직 안 나왔거나 바뀐 분반은 직접 넣거나 고칩니다. 넣지 않은 수업은 걷는 시간 계산에서 빠지고, 결과 화면에 그렇다고 적어 줍니다.
- 학과와 학번을 넣었으면, 지금 학기 수강편람의 비고를 읽어 내가 신청할 수 없을 것 같은 분반에 `수강 제한`, `학번 제한`, `8월 10일부터` 같은 태그를 붙입니다. 확실할 때만 태그를 붙이고 나머지는 비고 원문을 보여 주며, 조합에서 빼지는 않습니다.

### 시간표

<p align="center">
  <img src="docs/screenshots/timetable.png" alt="대표로 정한 시간표 1과 아래의 동선 확인하기 버튼" height="520">
  &nbsp;
  <img src="docs/screenshots/add.png" alt="물리학 2를 찾은 과목 추가 화면: 분반마다 시간과 강의실, 겹치는 분반의 시간 겹침 표시, 넣으면 늘어나는 등교일과 걷는 시간" height="520">
  &nbsp;
  <img src="docs/screenshots/image.png" alt="이미지로 저장한 시간표" height="520">
</p>

- 저장한 조합은 `시간표` 탭에 모이고, 앱을 켜면 이 탭이 먼저 열립니다. 학기마다 시간표를 여러 개 만들고, 복사하고, 이름을 바꾸고, 대표 시간표를 정합니다.
- `과목 추가`로 과목을 찾아 분반을 바로 넣습니다. 겹치는 분반은 미리 `시간 겹침`으로 보여 주고, 들어가는 분반은 넣었을 때 한 주에 더 걷는 시간이나 늘어나는 등교일(`걷기 주 +5분`, `등교 +2일`)을 적어 줍니다. `덜 걷는 순`으로 줄을 세울 수도 있습니다. 겹치는 분반을 그래도 넣으면 겹친 과목을 빼고 넣은 뒤 되돌릴 수 있게 해 줍니다.
- `직접 추가`로 동아리나 아르바이트 같은 개인 일정도 장소와 함께 넣습니다.
- `동선 확인하기`를 누르면 그 시간표의 요일별 동선을 `동선 탐색`에서 바로 봅니다. 다른 분반을 켜서 더 가까운 조합이 있는지 찾아볼 수도 있습니다.
- 공유 버튼으로 시간표를 링크, 이미지, 캘린더 파일로 보냅니다.
  - 받은 링크를 열면 그 시간표를 미리 보고 내 시간표에 넣습니다.
  - 이미지 파일 안에는 시간표 정보가 같이 들어 있어서 `이미지로 추가`로 같은 시간표를 그대로 불러올 수 있습니다(메모는 뺍니다). 메신저에서 사진으로 보내면 다시 압축되면서 이 정보가 빠지므로 파일로 주고받아야 합니다.
  - 캘린더 파일(.ics)은 학기 첫날부터 끝날까지 매주 반복되는 일정이라 폰이나 컴퓨터의 캘린더에 그대로 넣을 수 있습니다. 공휴일은 빼고, 학기 기간 정보가 있는 학기만 만듭니다.
- 저장한 뒤 편람에서 강의 시간이나 강의실이 바뀌거나, 과목이 없어지거나, 폐강 대상이 되면 표시해 줍니다.
- 칸 색은 과목마다 다르게 하거나 교과구분별로 맞출 수 있습니다.

### 졸업 요건

<p align="center">
  <img src="docs/screenshots/grad.png" alt="생명과학부 26학번으로 넣어 본 졸업 요건: 요건 20개 가운데 남은 것과 확인할 것을 띠로 보인 요약 카드와 공통 요건 목록" height="520">
</p>

- 학과와 학번(복수전공, 부전공도)을 넣으면 교과과정 해설, 학과 홈페이지, 스누지니 전공 탐색 같은 학교 자료로 조사한 157개 과정 가운데 내 과정의 졸업 요건을 학번에 맞는 규정으로 골라 보여 줍니다. 학과가 더 새 규정을 고르게 해 주면 그 규정도 고를 수 있습니다.
- 학기마다 대표 시간표의 과목을 수강한 과목으로 계산합니다. 맨 위 요약 카드에 충족, 남음, 확인 필요인 요건 수를 보이고, 요건마다 `6학점 남음`, `충족`, `확인 필요`와 이유, 출처를 적습니다. 공개 자료만으로 계산할 수 없는 요건은 단정하지 않고 `확인 필요`로 둡니다.
- 요건을 누르면 그 요건에 드는 과목을 분야별 체크 목록으로 보여 줍니다. 시간표 밖에서 수강한 과목은 체크해서 계산에 넣고, 과목 목록이 없는 요건은 `이 요건을 채웠어요`로 표시합니다.
- 교양은 영역마다 과목 목록과 남은 영역을 보여 주고, 이름이나 교과목번호가 바뀐 옛 과목도 새 과목으로 인정합니다.
- `수강한 과목`에서 과목마다 성적이나 드랍을 고르면 전체 평점과 전공 평점, 직전 두 학기 평점과 다음 학기 신청 학점 상한, 목표 평점을 달성하려면 남은 학점에서 받아야 할 평균을 계산합니다. 재수강한 과목은 따로 표시하고, 다른 곳에서 수강한 과목도 넣을 수 있습니다.
- `로드맵`에서는 `졸업 목표`와 `학기당 최대 학점`을 고르면, 남은 요건을 채우는 과목과 자리(교양, 전공, 일반선택)를 졸업 목표 학기까지 학기마다 나눠 보여 줍니다. 졸업 목표는 재학연한까지 고를 수 있습니다. 1학년 1학기부터 졸업 목표 학기까지 모든 학기를 가로로 나란히 보여 줍니다.
- 로드맵에는 수강한 과목도 수강한 학기에 함께 놓습니다. 필수 선이수는 실선, 권장 선이수는 점선으로 잇고, 과목을 누르면 그 과목과 선이수만 남기고 나머지는 흐리게 합니다. 로드맵이 넣은 과목은 마우스로 끌거나, 손가락으로 꾹 눌러 끌거나, `옮기기`를 눌러 다른 학기로 옮길 수 있습니다. 여러 과목 가운데 몇 과목을 고르는 요건이나 전공 학점을 채우려고 넣은 과목은 같은 요건의 다른 과목으로 바꿀 수 있고(`바꾸기`), 목록이 정해진 교양 자리에는 목록의 과목을 골라 넣을 수 있습니다(`과목 고르기`).
- 로드맵을 짤 때 과목마다 열리는 학기와 권장 학년은 지난 수강편람을, 권장 이수 학기는 교과과정의 이수표준형태나 학과 이수체계도를 따르고, 시간이 겹치는지는 가장 최근의 같은 학기 편람으로 봅니다. 필수 선이수는 반드시, 권장 선이수는 되도록 지키고, 로드맵에 없는 필수 선이수 과목은 함께 넣습니다. 선이수는 공개 자료에서 찾은 것만 반영합니다. 넣지 못한 과목은 이유와 함께 따로 보여 줍니다.
- `로드맵` 맨 위 `다음 학기 시간표 미리 짜 보기`에서는 다음 정규 학기 편람이 나오면 `시간표 짜기`로 그 학기 시간표의 과목 추가를 열고, 로드맵 첫 학기 과목부터 보여 줍니다. 편람이 나오기 전에는 `작년 편람으로 짜기`로 작년 같은 학기 편람에 로드맵 첫 학기 과목을 담아 시간표를 미리 짤 수 있습니다.
- `로드맵`에서 오른쪽 위의 공유 버튼을 누르면 전체 학기를 이미지 한 장으로 보여 줍니다. 시간표 이미지처럼 저장하거나 공유할 수 있고, 성적, 평점, TEPS 점수는 들어가지 않습니다.
- 학교의 졸업 사정을 대신하지 않는 추정입니다. 최종 확인은 학과와 마이스누에서 합니다. 출처가 틀렸으면 요건 화면의 `출처 알려 주기`로 알려 주시기 바랍니다.
- 학과, 학번, 성적과 TEPS 점수는 이 기기에 저장합니다. 로그인한 경우 계정 화면의 `졸업 요건 정보도 동기화`를 켜면 서버에도 두고 여러 기기에서 같이 씁니다. 기기마다 끌 수 있고, 끌 때 서버의 정보를 삭제할 수도 있습니다. 로드맵의 졸업 목표, 학기당 최대 학점, 옮기거나 바꾼 과목은 이 기기에만 저장합니다.

### 로그인과 친구

- 로그인은 고를 수 있습니다. Google 계정으로 로그인하면 시간표를 서버에 두고 폰 앱과 웹에서 같은 시간표를 씁니다. 아이폰 앱에서는 Apple 계정으로도 로그인할 수 있지만, 이 계정은 아이폰 앱에서만 쓸 수 있습니다. 로그인하지 않아도 기기 간 동기화와 `친구` 탭 말고는 모두 쓸 수 있습니다.
- 처음 로그인할 때 가입 단계에서 만 14세 이상인지와 이용약관 동의를 한 번 확인하고, 가입을 마치지 않으면 방금 만든 계정을 삭제합니다. 서버에 두는 것과 두는 기간은 [개인정보 처리방침](https://archi142857.github.io/tt-wizard/privacy/)에 있습니다. 교수 이름과 출발 지점, 도착 지점은 올리지 않습니다.
- 정보 화면 맨 위 `계정`에서 로그아웃하거나 계정을 삭제합니다. 삭제할 때 이 기기의 시간표도 삭제할지 고릅니다. 앱 없이 삭제하는 방법은 [계정 삭제 안내](https://archi142857.github.io/tt-wizard/delete-account/)에 있습니다.
- `친구` 탭에서 닉네임을 정하면 바뀌지 않는 여섯 자리 번호가 붙습니다. 친구의 닉네임#번호를 넣어 요청을 보내고, 상대가 수락하면 친구가 됩니다. 초대 링크나 QR 코드로 온 사람은 수락을 기다리지 않고 바로 친구가 됩니다(링크를 만든 때부터 7일 동안 10명까지). 그 뒤에 온 사람은 요청을 보냅니다. 받은 요청과 초대 링크로 온 친구는 탭 아이콘의 빨간 점으로 알려 줍니다.
- 친구의 대표 시간표를 친구가 고른 테마로 봅니다. 내 시간표는 `친구에게 보이는 내 시간표`에서 학기마다 보이기를 켜고 끄고, 과목과 일정마다 숨깁니다. 숨긴 것은 친구에게 시간만 회색 칸으로 보입니다. 친구에게는 과목의 분반과 시간, 강의실, 직접 넣은 일정의 제목과 시간이 보이고, 일정의 장소와 메모, 교수 이름은 가지 않습니다.
- 친구 메뉴에서 친구마다 나에게만 보이는 이름(12자 이내)을 붙일 수 있습니다. 친구가 닉네임을 바꾸면 붙인 이름 대신 새 닉네임이 보입니다. 붙인 이름은 로그인한 기기끼리 동기화합니다.
- 학교 계정(snu.ac.kr)으로 로그인하면 친구에게 `학교 계정` 표시가 보입니다. 친구는 끊거나 차단할 수 있고, 규칙에 어긋나는 닉네임은 신고할 수 있습니다.

### 안드로이드 앱과 아이폰 앱

웹과 같은 화면에 폰에서만 되는 것을 더했습니다. 아이폰 앱은 iOS 15 이상에서 쓸 수 있습니다.

- 홈 화면 위젯 넷: 다음 수업(출발 시각과 걷는 시간), 오늘 수업, 주간 시간표, 그날 동선 지도. 위젯 색은 앱에서 고른 테마를 따릅니다. 아이폰의 위젯은 iOS 17 이상에서 쓸 수 있습니다.
- 폰 알림: `수업 알림`은 대표 시간표의 수업마다 출발할 때나 정한 분만큼 전에, `편람 알림`은 새 학기 수강편람이 나오거나 대표 시간표 과목의 시간이나 강의실이 바뀌거나 분반이 빠지면 알립니다. 편람 알림은 처음부터 켜져 있고 수업 알림은 켜야 울립니다. 알림 서버 없이 폰 안에서 계산합니다(편람 알림은 바뀐 편람 정보를 안드로이드에서는 하루 두 번, 아이폰에서는 앱을 열 때와 iOS가 정한 때에 불러와 확인합니다).
- 시간표 이미지를 사진에 저장하고, 캘린더 파일을 폰의 캘린더에 바로 넣습니다. 안드로이드에서는 공유 화면에서 시간표를 카카오톡, 인스타그램, 문자로 바로 보냅니다.
- 안드로이드에서는 시간표 링크를 누르면 앱에서 열립니다.
- 안드로이드에서는 새 버전이 나오면 앱을 열 때 알려 주고, `업데이트`를 누르면 Google Play의 앱 페이지로 갑니다.
- 안드로이드 11 이상에서는 12월에 앱 아이콘이 크리스마스 아이콘으로 바뀝니다.

### 테마와 그 밖에

<p align="center">
  <img src="docs/screenshots/theme.png" alt="테마 고르기: 기본(기기 설정), 라이트, 다크, 12월에 쓸 수 있는 시즌 한정 크리스마스" height="520">
  &nbsp;
  <img src="docs/screenshots/dark.png" alt="다크 테마로 본 추천 시간표" height="520">
</p>

- 테마는 기기 설정, 라이트, 다크 가운데 고릅니다. 12월 한 달은 크리스마스 테마가 켜지고, 원하면 바로 되돌립니다.
- 과목명, 교과목번호, 교수 이름으로 찾고, 과목명과 교수 이름을 함께 치면 그 교수의 분반이 맨 위에 나옵니다. 줄임말(`대글`), 초성 섞어 쓰기(`ㄷㅎ글쓰기`), 한/영 전환을 잊고 친 글자(`eogkr`)도 알아듣습니다. 태블릿이나 컴퓨터에서는 교양이나 학과별 과목 목록을 둘러볼 수도 있습니다.
- 지난 학기 편람도 2013년 1학기 것부터 골라 볼 수 있습니다.
- 과목 화면에서 강의평 검색과 수강편람 사이트를 바로 엽니다.
- 로그인하지 않으면 담은 과목과 시간표는 기기에만 저장됩니다. 한 번 열어 두면 인터넷이 끊겨도 그대로 씁니다.
- 폰 홈 화면에 추가하면 웹도 앱처럼 씁니다. 컴퓨터에서는 맨 위 그림처럼 왼쪽 메뉴와 넓은 화면으로 보입니다.
- 정보 화면의 `의견 보내기`로 버그 제보, 기능 제안, 졸업 요건 출처를 보냅니다. GitHub 계정 없이 보낼 수 있고, 보낸 글은 개발자만 확인합니다.
- 글자 크기를 키워도 화면이 맞춰지고, 스크린리더로도 쓸 수 있게 만들었습니다.

화면 캡처는 2026년 2학기 편람으로 찍었고, 교수 이름은 ○○○로 가렸습니다. 졸업 요건 화면은 생명과학부 26학번으로 넣어 본 예시입니다.

## 걷는 시간은 이렇게 계산합니다

걷는 시간은 [캠퍼스 마법 지도](https://moreadorecampus.com/)의 도로 그래프(OpenStreetMap 바탕) 위에서 건물 출입구 사이 길을 찾아 계산합니다. 받은 그래프에서 끊긴 갈림목은 잇고, 빠진 보도와 계단, 출입구는 더하고, 건물을 뚫고 지나가는 길은 막았습니다.

평지는 초속 1.1m로 걷는다고 봅니다. 경사는 30m 구간마다 재서 Tobler 보행 함수로, 계단은 계단 보행 실측(Fujiyama & Tyler, 2004)에 맞춘 식으로 계산합니다. 그래서 같은 두 건물 사이도 올라갈 때와 내려올 때 시간이 다르고, 방향마다 더 빠른 길을 고릅니다.

조합은 과목마다 분반을 하나씩 고르는 문제로 풉니다. 시간이 겹치는 조합은 빼고, 나머지는 한 주 동안 걷는 시간에 지각 시간의 두 배를 더한 값으로 줄을 세웁니다. 찾을 때는 백트래킹과 분기 한정으로 가망 없는 가지를 미리 쳐 냅니다.

모두 추정값이라 실제로 걸리는 시간과 다를 수 있습니다. 방법과 한계는 [docs/travel_time_method.md](docs/travel_time_method.md)에 정리해 두었습니다.

## 얼마나 줄어드는지

2026년 2학기 편람으로 학과와 학년마다 들을 법한 과목을 대여섯 개씩 고른 가상 수강 목록 1,000개를 만들고, 시간만 겹치지 않게 분반을 아무렇게나 고른 경우와 비교했습니다.

기숙사(919A동)에서 출발하면 이 앱이 고른 1순위 조합이 한 주에 평균 14.9분 덜 걷는 것으로 계산되었습니다(95% 신뢰구간 14.0–15.8분). 한 학기(15주)로 치면 3.7시간쯤입니다. 그중 82%는 분반을 어떻게 고르느냐에 따라 걷는 시간이나 지각 시간이 달라졌습니다.

결과는 [results/experiments](results/experiments/README.md), 방법은 [docs/experiments.md](docs/experiments.md)에 있습니다.

## 직접 돌려 보기

```
pip install -r requirements.txt
python -m pytest -q                  # 테스트
python -m ttwizard demo              # 가짜 강좌로 한번 돌려 보기
python scripts/export_web.py         # data/ → web/data/*.json
python -m http.server 8000 -d web    # 웹 앱: http://localhost:8000
```

웹 앱은 정적 파일(GitHub Pages)로 돌아갑니다. 탐색 엔진을 자바스크립트로 옮긴 `web/js/engine.js`가 브라우저 안에서 조합을 찾고, 파이썬 엔진과 같은 답을 내는지는 테스트로 확인합니다. 졸업 요건과 성적 계산(`web/js/requirements.js`), 수강 제한 태그(`web/js/limits.js`), 캘린더 파일(`web/js/ics.js`)도 모두 브라우저 안에서 만듭니다. 서버는 로그인, 동기화(시간표, 졸업 요건 정보), 친구 기능, 의견 보내기에만 씁니다(Firebase Authentication과 Cloud Firestore, [docs/account.md](docs/account.md)). 로그인은 저장소 변수 `FIREBASE_WEB_CONFIG`의 Firebase 설정을 넣어 배포한 사이트와 앱에서만 되고, 위처럼 로컬에서 띄우면 설정이 비어 있어 로그인할 수 없습니다. 화면 쪽 자세한 내용은 [web/README.md](web/README.md)에 있습니다.

<details>
<summary>실제 편람으로 명령줄에서 찾기</summary>

```
python -m ttwizard parse data/raw/latest.xls -o data/lectures.json
python scripts/fetch_buildings.py
python scripts/slope_travel.py
python -m ttwizard find --lectures data/lectures.json 생화학
python -m ttwizard search --lectures data/lectures.json --courses F11.101,4190.308,F32.102 --home 919A --top 5 --travel data/travel_slope.csv --json data/results.json
```

1. 수강편람 엑셀을 `lectures.json`으로 바꿉니다. 엑셀은 sugang.snu.ac.kr 강좌검색에서 저장하거나 `scripts/sync.py`로 내려받습니다.
2. 캠퍼스맵에서 건물 좌표를 받아 `data/buildings.csv`를 만듭니다.
3. 이동시간 행렬을 만듭니다. 평지는 `data/travel.csv`, 경사를 반영한 것은 `data/travel_slope.csv`입니다.
4. 과목을 찾고 탐색합니다. `--home`은 출발 지점과 도착 지점입니다. 기숙사는 `919A`, `906` 같은 동 번호, 정문은 `GATE`로 씁니다. `--travel`을 빼면 평지 행렬을 씁니다.

</details>

<details>
<summary>스토어 앱 (안드로이드, iOS)</summary>

같은 웹 화면을 Capacitor 8로 감싼 앱입니다(`app/`). 화면 파일과 글꼴, 과목 정보를 앱에 넣어서 처음 켤 때부터 오프라인으로 돌고, 정보(JSON)만 웹에서 새로 불러옵니다. 지도 자료는 안드로이드 앱에만 넣고, iOS 앱은 켤 때 웹에서 받아 둡니다(처음 한 번은 인터넷에 연결해야 지도를 그립니다). 위젯, 폰 알림, 앱 안 로그인처럼 앱에서만 되는 것은 `app/android/`(Java)와 `app/ios/`(Swift)에 따로 만들었고, 화면과는 `app/src/native.js`로 잇습니다. 앱 내 업데이트는 안드로이드에만 있습니다. GitHub Actions의 `app.yml`이 안드로이드 디버그 APK와 iOS 시뮬레이터 빌드를, `release.yml`이 업로드 키로 서명한 안드로이드 출시용 AAB를 만들고, `ios-release.yml`이 iOS 앱을 TestFlight에 올립니다(키와 비밀번호는 GitHub Secrets에만 둡니다). 안드로이드 앱은 Google Play에서, iOS 앱(iPhone 전용)은 App Store에서 설치할 수 있습니다. 구조와 남은 할 일은 [docs/app.md](docs/app.md)에 있습니다.

```
python scripts/export_web.py
cd app && npm ci && cd ..                        # Node 22 이상
python scripts/build_app.py                      # web/ → app/www/
cd app && npx cap sync && npx cap open android   # iOS는 Mac과 Xcode 26 이상
python scripts/app_icons.py                      # 아이콘을 바꿀 때만
```

`build_app.py`는 서비스 워커, 웹 소개 페이지, 링크 미리보기 페이지, 관리자 화면, 개발자 메뉴, three.js, 실측 페이지, 처리방침, 문의, 이용약관, 계정 삭제 페이지(앱은 웹 주소로 엽니다)를 빼고 글꼴을 앱 안에 넣습니다. iOS 앱을 만들 때는 `--no-map`을 붙여 지도 자료도 뺍니다.

</details>

<details>
<summary>탐색 엔진 자세히</summary>

과목을 그룹, 분반을 점으로 보면 '그룹마다 점을 하나씩 들르는 가장 짧은 길'을 찾는 일반화 외판원 문제(GTSP)입니다. 그런데 수업 시각이 정해져 있어 들르는 순서가 자동으로 정해지므로, 결국 과목마다 분반을 하나 고르는 제약 만족 문제(CSP)가 됩니다.

- 변수는 과목, 값은 분반, 제약은 시간 겹침입니다. 비용은 한 주 이동시간에 지각한 분의 두 배를 더한 값입니다.
- 백트래킹과 분기 한정으로 풉니다. 출입구가 여러 곳인 건물을 거치면 더 빨라지는 쌍이 있어서 실제 이동시간 행렬은 삼각부등식을 어깁니다. 그래서 하한은 다른 건물을 거쳐 가는 경우까지 줄인 행렬(Floyd–Warshall)로 잽니다.
- TSP 하한(Held–Karp)은 가지치기와 보고서 지표로만 쓰고 화면에는 보여 주지 않습니다.
- 공강 요일과 점심시간은 웹 엔진(`web/js/engine.js`)만 받는 조건입니다. 어기는 조합은 순위를 내리지 않고 아예 빼고, 조합이 하나도 없으면 이유와 막는 과목을 알려 줍니다. 실험용 파이썬 엔진에는 없습니다.
- 강의실을 모르는 수업은 이동도 지각도 만들지 않습니다. 시간만 차지하고, 그 앞의 쉬는 시간은 다음 수업으로 가는 길에 보탭니다.
- 과목 추가의 빈 자리 줄(`걷기 주 +5분`, `등교 +2일`)과 `덜 걷는 순`은 `engine.js`의 `gapFit`이 계산합니다. 대표 시간표에 그 분반을 넣었을 때 늘어나는 한 주 걷는 시간과 지각, 등교일입니다.

</details>

<details>
<summary>편람 자동 갱신</summary>

SNUTT와 같은 방식입니다. 학기 전체 강좌 엑셀을 주기적으로 내려받아 이전 스냅샷과 (교과목번호, 강좌번호)로 비교하고, 바뀐 강좌만 반영합니다. 편람이 처음 올라온 뒤에는 강의실이나 교수가 비어 있다가 차츰 채워지는 강좌가 있어서 한 번 내려받아서는 모자랍니다.

| 언제 | 주기 |
| --- | --- |
| 평소 | 12시간 |
| 새 학기 편람이 올라온 뒤 30일 | 6시간 |
| 수강신청 기간(장바구니 시작 3일 전부터 수강신청변경 마감 3일 뒤까지, 첫 화면 일정표로 판단) | 6시간 |
| 새 학기 편람을 기다릴 때(1월 5일부터 2월 말까지, 7월 5일부터 8월 말까지) | 약 2시간마다 수강신청 사이트에서 학기를 확인하고, 새 학기 편람이 올라왔으면 내려받습니다. |

편람을 받거나 새 학기 편람을 확인할 때가 되면 `.github/workflows/sync-due.yml`이 `sync.yml`을 실행합니다. 이때 `scripts/sync.py`가 학교 사이트에 접속합니다. `sync-again.yml`은 한 시간 뒤에 `sync-due.yml`을 다시 실행합니다. GitHub에 15분 간격으로 예약한 작업은 몇 시간씩 늦어지기도 합니다. 한 시간 뒤 실행이 끊겨도 다음 예약이 실행되거나 지정된 다른 자동 작업이 끝나면 `sync-due.yml`이 다시 실행됩니다. 편람 엑셀 파일을 한 번 받을 때는 학교 사이트에 네 번 요청합니다(첫 화면 두 번, 학기 확인 한 번, 엑셀 다운로드 한 번). 강좌별 상세 팝업은 열지 않습니다. 학기가 바뀌면 끝난 학기의 `lectures.json`을 `data/history/<학기>.json`에 남겨 지난 학기로 고를 수 있게 합니다(지난 학기 엑셀을 새로 받았을 때는 `python scripts/build_history.py`). 받을 때마다 강의실이 정해진 비율을 `data/stats.csv`에 쌓아서, 편람 정보가 얼마나 빨리 채워지는지도 볼 수 있습니다.

같은 첫 화면에서 수강신청 일정표도 학기마다 `data/registration.json`에 모읍니다(수강 제한 태그의 날짜, [docs/limits.md](docs/limits.md)). 바뀐 강좌는 `data/changes/`에 남고, 그 가운데 최근 30일 것이 앱의 편람 알림이 불러오는 `web/data/notify.json`이 됩니다.

</details>

<details>
<summary>자료 다시 만들기 (고도, 길 보강, 이동시간, 실측, 3D 모형, 실험)</summary>

**높이 자료는 PC에만 둡니다.** 수치지형도로 만든 높이 정보(등고선, 건물, 출입구, 길 그래프의 고도, 높이차와 경사, 3D와 2D 지형 모형)는 저장소, 웹, 앱에 올리지 않습니다(2026년 11월 3일부터). 아래 스크립트는 DEM이 있는 PC에서 돌고, 높이가 든 결과는 `data/local/`(git에 없음)에 쓰며, 저장소에는 그 열을 뺀 파일을 씁니다. 앱과 웹이 쓰는 이동시간 표는 그대로입니다. 이유와 규칙은 [docs/elevation_method.md](docs/elevation_method.md) '높이 자료는 PC에만'에 있습니다.

**건물 고도.** 동 번호가 있는 모든 건물의 1층 기준면과 로비층 고도, 지상 출입구마다의 고도와 층을 추정합니다. 캠퍼스 마법 지도 개발자께 드리려고 만들었습니다. 방법과 열 설명은 [docs/elevation_method.md](docs/elevation_method.md)에 있습니다.

```
# 캠퍼스맵에서 동 번호 1~999 건물 → data/campus_buildings.csv (10분 남짓, 한 번만)
python scripts/fetch_campus_buildings.py
# OpenStreetMap 건물 윤곽, 출입구, 보행로 → data/osm_*.geojson
python scripts/fetch_osm_footprints.py
# 등고선과 표고점 → data/dem/topo_dem.tif (2 m), 건물 윤곽 → data/topo_buildings.geojson
python scripts/dem_from_contours.py
# → data/local/buildings_elevation.csv, building_entrances.csv (+ .geojson, 고도 포함)
#   data/buildings_elevation.csv, data/building_entrances.csv (+ .geojson, 고도 열을 뺀 공개용)
python scripts/building_elevation.py
```

수치지형도(1:5,000 4장, 1:1,000 22장)는 저장소에 없습니다. 국토정보플랫폼에서 내려받아 `data/topo/`에 풉니다. 이유와 내려받는 법은 [docs/topo.md](docs/topo.md)에 적어 두었습니다.

**길 보강과 이동시간.**

```
# 기숙사 둘레 OSM 길 → data/graph_patch/dorm.geojson
python scripts/graph_patch.py
# 출입구에서 길까지 건물, 담장, 옹벽을 피해 가는 접속선 → data/graph_patch/links.geojson
python scripts/entrance_links.py
# 그래프에 노드 고도와 구간별 경사 → data/local/magicmap/roads_graph_slope.json, *.csv
#   공개용(높이, 경사 칸 없음) → data/magicmap/roads_graph_slope.json
python scripts/graph_slopes.py
# 출입구 사이 경로 → data/travel.csv(평지), data/travel_slope.csv(경사, 방향별), data/route_paths.json,
#   data/local/route_stats.csv(오르막, 높이차 포함), data/route_stats.csv(그 열을 뺀 공개용)
python scripts/slope_travel.py
```

- 캠퍼스 마법 지도에서 받은 그래프(`data/magicmap/`)는 고치지 않고, 더할 길과 막을 엣지, 출입구는 `data/graph_patch/`에 따로 둡니다. 형식과 고치는 법은 그 폴더 README에 있습니다.
- `campus.geojson`은 2026년 10월 2–3일에 캠퍼스 전체를 카카오 로드뷰, 스카이뷰와 1:1,000 수치지형도로 점검한 결과입니다. `gwanaksa.geojson`은 관악학생생활관 둘레를 수치지형도로 그린 길이고, `dorm.geojson`과 `links.geojson`은 위 스크립트가 만듭니다.
- 지점은 마법 지도 표의 109곳에서 기숙사 한 점(919)을 뺀 108곳에, 기숙사 27개 동(`data/dorm_buildings.csv`에서 travel = Y)을 더한 135곳입니다. 919동은 919A–D 네 동으로 나눠 따로 냅니다.
- 2026년 10월 2일까지는 마법 지도 건물쌍 표 시간에 경사 계수를 곱했습니다. 그런데 표가 끊긴 그래프에서 계산되어 우리 경로와 1분 넘게 다른 쌍이 2,504개 나와서 우리 경로 시간으로 바꿨습니다. 예전 값은 `--base magicmap`으로 낼 수 있습니다. 계단도 Tobler로 계산하는 `--stairs tobler`, 최단거리 경로만 쓰는 `--choose shortest`도 있습니다.
- 현장에서 확인한 출입구를 `data/entrances_manual.csv`(`building,lat,lon,floor,kind,note`)에 적으면 그 건물은 자동 후보 대신 그것을 씁니다.

**걸어서 재 보기.** 오르막 실측으로 경사 반영 시간을 검증합니다. 폰으로 쓰는 [측정 페이지](https://archi142857.github.io/tt-wizard/field/)가 걸은 길(GPS)과 시간을 기록하고, 내보낸 CSV(`data/field/tracks/`, 저장소에 올리지 않습니다)를 분석합니다. 방법과 기록 양식(`data/field/*_template.csv`)은 [docs/field_measurement.md](docs/field_measurement.md)에 있습니다.

```
# 측정 페이지 기록 → 구간 시간, 경사별 속도
python scripts/field_validation.py track data/field/tracks
# 잴 만한 구간 후보
python scripts/field_validation.py suggest
# 모형 경로와 예측 → data/local/field/plan.* (경로 선과 높이차가 들어서 PC에만)
python scripts/field_validation.py plan --routes data/field/routes.csv
# 실측과 모형 비교 → results/field/
python scripts/field_validation.py check data/field/measurements.csv
```

**관악캠퍼스 3D, 2D 모형.** 도로 그래프를 수치지형도로 만든 지형 위에 올리고, 길마다 경사(길 방향 30m 구간)를 색으로 칠한 모형입니다. 높이는 2.5배 과장했습니다. 지형과 높이가 들어 있어 웹에 올리지 않고 PC에서만 엽니다(2026년 11월 3일까지는 웹에 있었습니다). 파일을 더블클릭하면 브라우저에서 열립니다. 왼쪽 버튼으로 끌면 옮겨지고, 오른쪽 버튼으로 끌면 회전하며(3D), 휠을 앞으로 굴리면 확대됩니다. 가운데 버튼을 두 번 누르면 처음 시점으로 돌아가고, 가운데 버튼으로 끌어도 옮겨집니다. 3D에서는 Shift를 같이 누르면 회전합니다.

```
# DEM(data/dem)이 있는 PC에서 → data/local/model/campus-3d.html, campus-2d.html (three.js를 파일 안에 넣습니다)
python scripts/campus_model.py
```

**비교 실험.** 분반–건물 분산, 프로그램 1위와 무작위, TSP 하한과의 차이, 경사를 무시하고 골랐을 때, 탐색 시간과 부하 시험, 실제 시간표 비교를 잽니다.

```
# 2분 남짓
python scripts/experiments.py
# 실제 시간표까지 (개인 자료라 저장소에 올리지 않습니다)
python scripts/experiments.py --real data/experiments/real_timetables.csv
```

</details>

<details>
<summary>폴더 구조</summary>

```
ttwizard/                    탐색 엔진(파이썬)
  models.py                  Meeting, Section, Course
  parse_sugang.py            수강편람 엑셀 → Section (SNUTT 파서와 같은 규칙)
  travel.py                  건물 좌표, 이동시간 행렬(없는 쌍은 좌표로 추정), 삼각부등식 검사
  conflicts.py               분반 쌍 시간 겹침 행렬
  evaluate.py                조합 → 요일별 경로 → 이동시간, 지각, 등교일
  bound.py                   TSP 하한
  search.py                  백트래킹 + 분기 한정, 상위 K개
  export.py                  탐색 결과 → JSON (명령줄 --json 전용)
  cli.py                     demo, parse, find, search
scripts/
  sugang_client.py           수강신청 시스템 접근 (학기 확인, 엑셀, 일정표)
  sync_due.py                편람을 받을 때인지 정하는 규칙
  sync.py                    편람 받기와 바뀐 강좌 찾기
  fetch_history.py           지난 학기 편람에서 강의가 열렸던 건물 목록 → buildings_history.csv
  build_history.py           지난 학기 편람 엑셀 → data/history/<학기>.json (편람에 올라 있는 모든 학기 2013-1~)
  lecture_lang.py            지난 학기 편람 엑셀의 강의언어 → data/requirements/lecture_lang.json (외국어진행강좌)
  fetch_buildings.py         캠퍼스맵 → buildings.csv
  fetch_campus_buildings.py  캠퍼스맵의 동 번호 있는 건물 전체 → campus_buildings.csv
  fetch_osm_footprints.py    OpenStreetMap 건물 윤곽, 출입구, 보행로 → osm_*.geojson
  fetch_osm_basemap.py       OpenStreetMap 숲, 잔디, 길 → osm_basemap.geojson
  fetch_osm_stops.py         OpenStreetMap 정류장 → osm_stops.geojson, 주요 거점의 좌표(hubs.csv)
  dem_from_contours.py       수치지형도 등고선, 표고점 → DEM, 건물 윤곽
  building_elevation.py      건물별, 출입구별 고도 (고도가 든 것은 PC의 data/local/, 저장소에는 그 열을 뺀 파일)
  graph_patch.py             도로 그래프 보강 (끊긴 갈림목 잇기, 없는 엣지 막기, 기숙사 둘레 길)
  entrance_links.py          출입구 접속선
  graph_slopes.py            그래프에 노드 고도와 구간별 경사 (같은 식으로 data/local/ 과 공개용)
  slope_travel.py            건물쌍 이동시간(평지, 경사), 경로 통계, 지도용 경로
  basemap.py                 수치지형도 + OSM → data/basemap.json (앱과 웹이 직접 그리는 바탕 지도)
  export_web.py              data/ → web/data/*.json (편람 알림의 notify.json 포함. 배포 때는 firebase-config.js도 채웁니다)
  export_magicmap.py         마법 지도 개발자께 보낼 건물 목록
  campus_model.py            관악캠퍼스 3D, 2D 모형 → data/local/model/ (템플릿 campus_model_3d.html, campus_model_2d.html)
  experiments.py             비교 실험 (웹 엔진 시간은 engine_bench.mjs)
  restrictions.py            수강편람 비고의 수강 제한(®) 읽기(실험용 첫 단계)
  course_limits.py           수강편람 비고 → 수강 제한 알림의 분반 규칙 data/limits/, 수강신청 일정표 모으기 (docs/limits.md)
  requirements_import.py     졸업 요건 조사 자료 → data/requirements/ (docs/requirements.md)
  requirement_rules.py       졸업 요건 줄 다듬기: 규칙 설명 줄, 외국어진행강좌 셈 꼴, 백엔드가 찾은 사실 (import가 부름, docs/requirements.md 1-4절)
  requirement_findings.py    학과 홈페이지에서 다시 찾은 전공필수, 복수전공, 부전공, 졸업논문 (import가 부름, docs/requirements.md 1-7절)
  snugenie.py                스누지니 전공 탐색 조사 자료(공유 폴더)로 전필 목록, 규정별 학점 확인, 규정 나누기, 다른 줄 보고서 (import가 부름)
  same_courses.py            이름이나 번호가 바뀐 과목 짝, 더 안 열리는 과목(웹으로 옮길 때 course_map.json에 붙임, docs/requirements.md 1-3절)
  dept_catalog.py            학과 목록(처음 화면의 대학 → 학과 → 전공, 편람 학과 → 과정) → data/requirements/catalog.json
  requirements_lists.py      졸업 요건 줄을 앱이 계산할 수 있는 형태로 바꾸기. 나머지 규칙은 requirements_shapes.py, requirements_counts.py, english_rules.py(영어), sti_rules.py(첨단융합학부) (import가 부름)
  roadmap_offers.py          지난 학기 편람 엑셀 → 로드맵의 개설 학기와 권장 학년(data/requirements/offers.json)
  roadmap_tracks.py          교과과정의 이수표준형태와 학과 안내 → 로드맵의 권장 이수 학기와 선이수(data/requirements/tracks.json)
  field_validation.py        실측 구간 고르기, 실측과 모형 비교, GPS 기록 분석
  legal_pages.py             docs/legal/ → 처리방침, 문의, 이용약관, 계정 삭제 안내 페이지(web/privacy/ 등)
  cleanup_signups.py         가입을 마치지 않은 계정 삭제 (cleanup-signups.yml이 부름)
  feedback_mover.py          의견 보내기로 받은 글을 비공개 저장소의 이슈로 옮기기 (docs/feedback.md)
  build_app.py               web/ → app/www/ (스토어 앱에 넣는 파일)
  app_icons.py               아이콘 → 안드로이드 mipmap, iOS AppIcon
  widget_themes.py           홈 화면 위젯의 테마별 버전(라이트, 다크, 크리스마스)
  ios_*.py, ios_*.sh         iOS 앱 빌드, 시험, TestFlight 올리기 (GitHub Actions의 Mac에서, docs/app.md)
  google_notices.py          앱에 든 Google 라이브러리 고지문 → licenses/google.txt
  local_data.py              높이 자료(PC의 data/local/)와 공개 파일 나누기
  common.py                  스크립트들이 같이 쓰는 작은 도구
data/
  sample/                    데모용 가짜 자료
  raw/                       편람 엑셀 원본 (latest와 바뀐 날짜별, history/는 지난 학기). 저장소에는 2026년 12월 7일 것까지만 있고, 그 뒤에 받은 원본은 PC에만 둡니다
  history/                   지난 학기 편람 (학기 선택용)
  requirements/              졸업 요건: 과정 목록과 과정별, 학번별 규정(157과정), 학교 공통 규칙, 교양 학점 표, 교양 과목 대응표, 로드맵의 개설 학기, 권장 이수 학기와 선이수 (docs/requirements.md)
  calendar/                  학기 기간(개강, 종강, 보강)과 학기 안 공휴일: 캘린더 파일 내보내기용 (docs/calendar.md)
  limits/                    수강 제한 알림: 학기마다 분반 규칙(편람 비고에서, 개인 메일 가림) (docs/limits.md)
  registration.json          수강신청 일정표: 학기마다 첫 화면에서 모은 줄과 모은 날 (docs/limits.md)
  topo/                      수치지형도 원본 자리. 저장소에는 없습니다 (docs/topo.md)
  local/                     높이 자료(고도, 높이차, 경사, 3D와 2D 모형) 자리. PC에만 있고 저장소에는 없습니다 (docs/elevation_method.md)
  magicmap/                  캠퍼스 마법 지도에서 받은 그래프, 거리표와 패치를 더한 그래프(높이 칸을 뺀 공개용)
  graph_patch/               그래프에 더할 길, 막을 엣지, 출입구, 접속선
  field/                     실측 구간과 기록 양식
  README.md                  걷는 시간과 경로 파일(travel*.csv, route_stats.csv, route_paths.json)의 자료 조건(ODbL)
  lectures.json, buildings.csv, hubs.csv(주요 거점), travel.csv, travel_slope.csv, route_stats.csv, route_paths.json, basemap.json, stats.csv, policy.json(처리방침과 이용약관이 바뀌는 날), changes/
web/                         웹 앱 (GitHub Pages)
  js/                        app.js(화면), engine.js(탐색, 동선, 빈 자리 과목), search.js(과목 검색), search-worker.js(탐색 워커),
                             timetables.js(저장한 시간표), requirements.js(졸업 요건, 성적, 학기 학점, 로드맵 계산), roadmap.js(로드맵의 칸과 선 배치),
                             limits.js(수강 제한 태그), basemap.js(바탕 지도를 조각으로 나눠 그리기),
                             ics.js(캘린더 파일), inapp.js(인스타그램, 카카오톡 같은 앱 안에서 열렸는지 확인), account.js(로그인, 동기화, 친구, 의견 보내기. Firebase SDK는 로그인하거나 의견을 보낼 때만 불러옵니다), sync.js(시간표, 졸업 요건 정보, 친구 이름의 동기화와 친구 사본 계산),
                             firebase-config.js(배포 때 채우는 Firebase 웹 설정. 저장소에서는 비어 있습니다), dev.js(개발자 메뉴),
                             admin.js와 admin-*.js(관리자 화면. 앱에는 넣지 않습니다)
  licenses/                  고지문 (SNUTT, Pretendard, Fredoka, OpenStreetMap, 공공누리, Leaflet)
  privacy/, support/, terms/, delete-account/   처리방침, 문의, 이용약관, 계정 삭제 안내 페이지 (scripts/legal_pages.py가 만듭니다)
  field/                     실측 기록 페이지 (앱 화면에서는 연결하지 않는 페이지)
  intro/                     웹 소개 페이지
  t/, f/                     시간표 링크와 친구 초대 링크의 미리보기 페이지
app/                         스토어 앱 (Capacitor 8): android/(위젯, 폰 알림, 로그인, 앱 내 업데이트), ios/(위젯, 폰 알림, 로그인), src/native.js(화면과 앱 잇기), assets/icons/
firebase/                    Firestore 규칙(firestore.rules)과 에뮬레이터 설정(firebase.json)
results/experiments/         비교 실험 결과
docs/                        방법과 결정 (travel_time_method, experiments, elevation_method, basemap, search, timetables, app, account, topo, requirements, calendar, limits, feedback 등)
  legal/                     처리방침, 문의, 이용약관, 계정 삭제 안내 원문
  screenshots/               이 README의 앱 화면 캡처
licenses/                    앱에만 들어가는 다른 사람 코드의 고지문 (Capacitor, AndroidX, Cordova, Google)
tests/                       pytest, node 시험(*_runner.mjs), Firestore 규칙 시험(rules_test.mjs)
.github/workflows/           sync(편람 갱신), sync-due(편람을 받을 때인지 확인), sync-again(한 시간 뒤 sync-due 다시 실행), pages(웹 배포), app(앱 빌드), release(서명한 안드로이드 AAB), ios-release(iOS 앱을 TestFlight에 올리기), ios-tour(시뮬레이터에서 iOS 앱을 눌러 보고 화면 찍기), firebase(규칙 시험), cleanup-signups(가입을 마치지 않은 계정 삭제)
```

</details>

## 고칠 때 알아 둘 것

- 파이썬 엔진(`ttwizard/`)과 웹 엔진(`web/js/engine.js`)은 같은 답을 내야 합니다. 한쪽을 고치면 다른 쪽도 고치고, `tests/test_web.py`가 샘플 자료로 두 쪽을 비교합니다(node가 있어야 돌아갑니다).
- `.env` 같은 키 파일은 커밋하지 않습니다. 자동 갱신에 키가 필요해지면 GitHub Secrets에 둡니다.
- 로그인 설정(Firebase 웹 설정)은 저장소 변수 `FIREBASE_WEB_CONFIG`에 두고, 배포할 때 `web/js/firebase-config.js`를 채웁니다. 저장소의 그 파일은 비워 둡니다. Firestore 규칙(`firebase/firestore.rules`)을 고치면 `firebase.yml`의 에뮬레이터 시험을 돌리고 콘솔에 다시 게시합니다.
- 서버나 바깥으로 보내는 것이 바뀌면 개인정보 처리방침(`docs/legal/privacy.md`)부터 고칩니다.
- 수강신청 시스템과 캠퍼스맵은 되도록 적게 부릅니다. 막히면 로컬에서 손으로 돌립니다.
- 지도 타일은 쓰지 않고 바탕 지도를 직접 그립니다([docs/basemap.md](docs/basemap.md)). 지도 위 출처 표기(© 국토지리정보원 · © OpenStreetMap)는 빼면 안 됩니다.

## 라이선스와 자료 조건

`LICENSE`(MIT)는 이 저장소의 **코드에만** 걸립니다. 자료는 출처마다 조건이 따로 있고, 이름, 로고, 아이콘에는 라이선스를 주지 않습니다.
웹 화면이 불러오는 `web/data/`(Actions가 아래 자료로 만듭니다)와 스토어 앱에 넣는 자료도 같은 조건을 따릅니다.

| 무엇 | 출처 | 조건 |
| --- | --- | --- |
| 코드: `ttwizard/`, `scripts/`, `tests/`, `firebase/`, `web/`의 HTML, CSS, JS(`web/vendor/` 빼고), `app/`(아이콘 빼고), 가짜 예시 자료 `data/sample/` | 이 저장소 | MIT (`LICENSE`) |
| `data/magicmap/`의 받은 파일 셋(`roads_graph_updated.json`, `roads.geojson`, `building_pair_times.csv`) | [캠퍼스 마법 지도](https://moreadorecampus.com/) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). © [OpenStreetMap 기여자](https://www.openstreetmap.org/copyright), © [캠퍼스 마법 지도](https://moreadorecampus.com/). 보행 그래프가 OpenStreetMap 바탕이라 그 파생 데이터베이스이고, 다른 분이 이 자료를 쓸 때의 조건은 ODbL 입니다. TT Wizard는 이 저장소에 싣는 것(2026-09-29)과 스토어 무료 배포(2026-11-05)를 제공자에게 허락받았고, 광고나 유료 기능에 쓰게 되면 제공자와 다시 협의하기로 했습니다. MIT 대상이 아닙니다(`data/magicmap/README.md`) |
| 받은 그래프로 만든 것: `data/magicmap/`의 나머지(`roads_graph_slope.json`), 그 위에서 계산한 `travel.csv`, `travel_slope.csv`, `route_stats.csv`, `route_paths.json` | 캠퍼스 마법 지도 + 이 저장소 | 받은 파일과 같이 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), © [OpenStreetMap 기여자](https://www.openstreetmap.org/copyright), © [캠퍼스 마법 지도](https://moreadorecampus.com/)(`data/README.md`). 경사를 반영한 값(`travel_slope.csv`, `route_stats.csv`의 경사 칸)과 수치지형도로 그린 패치는 국토지리정보원 출처(공공누리 제1유형, 아래 줄)도 같이 따릅니다 |
| OpenStreetMap에서 온 것: `data/osm_*.geojson`, `data/hubs.csv`의 정류장 좌표(주요 거점 '행정관 정류장'), `building_entrances.*`(출입구 자리), `graph_patch/dorm.geojson`, `basemap.json`의 초록, 길 선, 도로면(큰길 등급) 층 | © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). GeoJSON은 파일 안 `meta`, `basemap.json`은 층마다 `src_layers`에도 적었습니다. 전문은 `web/licenses/odbl.txt`에 있습니다 |
| 국토지리정보원 수치지형도에서 온 것: `basemap.json`의 건물, 도로면 모양, 인도, 물, 경사를 반영한 이동시간(`travel_slope.csv`)과 층 추정(`building_entrances.*`의 `floor_est`), 1:1,000으로 그린 길과 접속선(`graph_patch/gwanaksa.geojson`, `links.geojson`, `campus.geojson`의 일부). 등고선과 고도, 높이차, 경사, 지형 모형은 2026-11-03부터 저장소에 두지 않습니다 | 국토지리정보원 수치지형도(1:5,000, 1:1,000, [국토정보플랫폼](https://map.ngii.go.kr)) | 공공누리 제1유형(출처 표시). 원본은 저장소에 없습니다. 공간정보관리법의 절차가 따로 있습니다(`docs/topo.md`). 출처 문장과 조건은 `web/licenses/kogl-type1.txt`에 있습니다 |
| 수강편람: `data/raw/`, `lectures.json`, `data/history/`, `data/changes/`, `stats.csv`, `buildings_history.csv` | 서울대학교 수강신청 시스템 강좌검색 | 서울대학교 자료. MIT 대상이 아닙니다 |
| 건물 번호, 이름, 좌표: `buildings.csv`, `campus_buildings.csv` | [서울대학교 캠퍼스맵](https://map.snu.ac.kr) | 서울대학교 자료. MIT 대상이 아닙니다 |
| 졸업 요건: `data/requirements/`(과정별 요건과 학번별 규정, 교양 학점 표, 교양 과목 대응표, 학사 공통 규칙, 로드맵의 개설 학기, 권장 이수 학기와 선이수)와 웹이 불러오는 `web/data/requirements/` | 서울대학교 공개 문서(교과과정 해설, 학부대학 교양 이수규정, 기초교양 수강편람, 단과대와 학과 홈페이지, 학교 공지)와 스누지니 전공 탐색 졸업이수규정과 전공 교과목(학년도마다, 2026-11-17 확인)을 이 저장소가 조사해 요약. 스누지니 원문은 저장소에 넣지 않았습니다. 요건마다 출처를 적었습니다. 성적 계산은 서울대학교 학사 안내(성적, 학점)와 기초교양 수강편람. 로드맵의 개설 학기와 권장 학년은 서울대학교 수강편람(2021학년도부터)에서, 권장 이수 학기는 서울대학교 교과과정(2024학년도 기준) 전공별 교과목(학사)의 이수표준형태와 학과 홈페이지의 이수체계도(2026)에서, 선이수는 학과 홈페이지와 학생회 전공로드맵 등에서 옮겼습니다. 과목 번호, 학년, 학기, 교과구분과 과목의 앞뒤 관계만 옮겼고, 문서 이름은 [data/README.md](data/README.md)에 모두 적었습니다 | 학교, 학생회 등의 자료에서 온 사실과 요약. MIT 대상이 아닙니다. 학교의 공식 졸업 사정이 아니며 학번이나 개별 인정에 따라 다를 수 있습니다 |
| 학기 기간과 공휴일: `data/calendar/`(웹 `web/data/calendar.json`) | 서울대학교 학사일정(기준일: `data/calendar/terms.json`의 `checked_on`), 공휴일은 「관공서의 공휴일에 관한 규정」과 정부 발표 | 날짜만 옮긴 사실입니다. MIT 대상이 아닙니다 |
| 수강 제한 알림: `data/limits/`(웹 `web/data/limits.json`) | 수강편람 비고(서울대학교 수강신청 시스템 강좌검색)를 이 저장소가 읽어 분반마다 단계 규칙과 대상 글로 바꾼 것. 개인 메일 주소는 가렸습니다 | 서울대학교 자료에서 온 것이라 MIT 대상이 아닙니다. 사람이 쓴 글을 읽어 낸 규칙이라 틀릴 수 있고, 학교의 수강 제한을 대신하지 않습니다(`docs/limits.md`) |
| 수강신청 일정표: `data/registration.json`(웹 `web/data/limits.json`의 `schedule`) | [서울대학교 수강신청 사이트](https://sugang.snu.ac.kr) 첫 화면의 일정표(모은 날을 같이 적습니다) | 날짜만 옮긴 사실입니다. 일정은 바뀔 수 있습니다. MIT 대상이 아닙니다 |
| 이름 `TT Wizard`, 로고, 아이콘(`web/icons/`, `app/assets/icons/`와 거기서 만든 앱 아이콘) | 이 저장소 | 라이선스를 주지 않습니다(MIT 대상이 아닙니다) |
| 앱 화면 캡처: `docs/screenshots/` | 이 저장소 | 라이선스를 주지 않습니다(MIT 대상이 아닙니다). 화면에 보이는 편람, 지도, 로고는 이 표의 조건을 따릅니다 |
| 가져다 쓴 코드: Leaflet, three.js(`web/vendor/`), SNUTT의 값과 규칙, 앱에 넣는 Pretendard, Capacitor, AndroidX, Cordova, Google Play 서비스, Google ID, Play 앱 내 업데이트, 로그인하거나 의견을 보낼 때만 불러오는 Firebase JS SDK | 각 프로젝트 | 각자의 라이선스를 따릅니다. 고지문은 `web/vendor/`는 그 폴더의 `LICENSE`, SNUTT, Pretendard, Fredoka(로고 글꼴), Leaflet은 `web/licenses/`, 앱에만 들어가는 것은 `licenses/`에 있습니다. Firebase JS SDK(Apache-2.0)는 저장소와 앱에 넣지 않고 로그인하거나 의견을 보낼 때 gstatic에서 받습니다 |

그 밖의 `data/` 파일은 위 자료로 계산한 것이라 그 자료의 조건을 따릅니다.

## 참고한 프로젝트

- [wafflestudio/snutt](https://github.com/wafflestudio/snutt) (MIT, 예전 이름 snutt-timetable): 수강편람 엑셀을 내려받는 곳, 파싱 규칙, 캠퍼스맵 API 쓰는 법, 과목 검색 규칙(줄임말, 학과 줄임, 특별 낱말. `web/js/search.js`)을 참고했습니다. SNUTT에서 가져온 값과 규칙이 있는 파일 머리에 저작권 표시를 적었고, 고지 전문은 `web/licenses/snutt.txt`에 있습니다. 라이선스가 없는 SNUTT 저장소(snutt-v2, snutt-android, snutt-web, snutt-webclient-v2)에서는 가져오지 않습니다.
- [Leaflet](https://leafletjs.com) 1.9.4 (BSD-2): 웹 화면 지도 (`web/vendor/leaflet`)
- [three.js](https://threejs.org) r128 (MIT): 3D 모형 (`web/vendor/three`. 모형은 PC에서만 만들어 엽니다)

## 만든 사람

동물생명공학전공 25학번 이영표 · sanger.lee138@gmail.com

버그 제보와 기능 제안은 앱의 정보 화면에서 `의견 보내기`로 보내 주세요. GitHub 계정 없이 보낼 수 있고, 보낸 글은 개발자만 확인합니다. 답변이 필요한 문의와 개인정보 정정이나 삭제 요청은 메일로 보내 주세요. [GitHub 이슈](https://github.com/Archi142857/tt-wizard/issues/new/choose)에 직접 남길 수도 있습니다(`버그 제보`, `기능 제안` 양식). 이때 올린 글은 누구나 볼 수 있으니 개인정보는 적지 마세요. 보내는 방법과 양식은 [docs/feedback.md](docs/feedback.md)에 있습니다.

[개인정보 처리방침](https://archi142857.github.io/tt-wizard/privacy/) · [문의](https://archi142857.github.io/tt-wizard/support/) · [이용약관](https://archi142857.github.io/tt-wizard/terms/) · [계정 삭제](https://archi142857.github.io/tt-wizard/delete-account/)(원문 `docs/legal/`, `python scripts/legal_pages.py`로 `web/privacy/`, `web/support/`, `web/terms/`, `web/delete-account/`를 다시 만듭니다)
