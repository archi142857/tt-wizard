"""개인정보 처리방침·문의·이용약관(11/15 판 이름은 이용 규칙)·계정 삭제 안내 페이지를 웹에 올릴 HTML 로 만든다 (백엔드 update74, 11/1. 이용 규칙·계정 삭제 안내는 update116, 11/15).

원문은 docs/legal/privacy.md·support.md·terms.md·delete-account.md(문서·법무 세션이 공유 폴더 `개인정보_처리방침.md` 2-1·3·4·5절에 쓴 것을 그대로 옮김).
나오는 곳: web/privacy/index.html(https://archi142857.github.io/tt-wizard/privacy/), web/support/index.html(…/support/),
web/terms/index.html(…/terms/, 로그인할 때 동의받는 이용약관), web/delete-account/index.html(…/delete-account/, Play 데이터 보안의 계정 삭제 주소),
처리방침의 이전 판 web/privacy/2026-11-01/, 2026-11-11/, 2026-11-15/, 2026-11-30/, 2026-12-10/, 2026-12-15/, 2026-12-24/index.html(원문 docs/legal/privacy-<시행일>.md. 17절 '이전 판도 볼 수 있게 둡니다',
update81, 99, 145, 173, 182, 191, 217),
이용약관(11/15 판은 이용 규칙)의 이전 판 web/terms/2026-11-15/, 2026-11-30/, 2026-12-10/index.html(원문 docs/legal/terms-<시행일>.md, update145, 173, 217).
쉽게 보는 개인정보 처리방침 web/privacy/easy/index.html(원문 docs/legal/privacy-easy.md. 문서가 공유 폴더 2-6절에 씀).
처리방침과 이용약관(이전 판도)에는 목차와 이전 방침 고르기가 붙고, 지금 처리방침에는 쉽게 보는 페이지로 가는 버튼이 붙는다(사용자 12/15, 디자인 203판). 글은 원문 그대로다.
스토어(Play 처리방침·계정 삭제 칸, App Store 처리방침·지원 주소)와 앱 정보 탭·로그인 카드가 이 주소를 쓴다. 앱 묶음에는 넣지 않는다(scripts/build_app.py).

원문에 쓰는 것은 문안에 나오는 만큼만 읽는다: ### 제목(h1), #### 제목(h2), 문단, 글머리표 목록(두 칸 들여 쓰면 안쪽 목록),
**굵게**(이용약관의 중요한 조항: 약관법 제3조, 법무 11/23).
글 속 주소(https://…)·메일 주소·기관 누리집(아래 SITES)은 링크로, 개발자 메일은 앱처럼 제목 'TT Wizard 문의'를 채운다.
【올리는 날】은 처음 시행일 EFFECTIVE, 【이 판 시행일】은 지금 판의 시행일 REVISED 로 채운다(처리방침을 바꾸면 시행일 7일 전에 알린다: 17절).
【앱에 들어간 뒤에 넣음】이 붙은 줄과 【앱에 들어간 뒤에 넣음: …】 문장은 그 기능이 앱에 들어간 판에서만 넣는다(LATER_FEATURES: 글에 든 낱말로 기능을 찾는다).
【Tachyon 처리방침이 올라간 뒤에 넣음】처럼 표시가 곧 조건인 줄은 LATER_MARKERS 의 켜는 이름이 참일 때만 넣는다.
원문에 쓰는 목록은 글머리표(- )와 번호(1. , 줄 머리에서만)다.

    python scripts/legal_pages.py          # 다시 만든다
    python scripts/legal_pages.py --check  # 원문과 같은지 본다(다르면 1)
"""
from __future__ import annotations

import argparse
import html
import re
import sys
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "docs" / "legal"
WEB = ROOT / "web"

EFFECTIVE = "2026년 11월 1일"  # 처음 시행일(처음 올린 날. 문안의 【올리는 날】: 17절 '처음 시행')
# 지금 판의 시행일(맨 위 시행일·17절 기록의 【이 판 시행일】). 11/3 법무·문서가 비공개 테스트 신청·오픈채팅방·테스트 의견을 더한 판(update81, 11/10 시행으로 알림)을
# 11/4 법무가 테스트 방을 카카오톡 팀채팅으로 고쳤다(update91). 시행 전에 고쳐서 11/10 판은 시행되지 않고, 17절 '바꾸면 시행일 7일 전에 이 페이지에 알려요'(사용자 11/1)대로
# 고친 판을 올린 날 + 7일(11/4 에 올리면 11/11). 그때까지는 11/1 판이 시행 중이었다.
# 11/12(update99): 문서가 쓰고 법무가 11/11 에 본 2-2절(테스트용 구글 그룹) 판. 11/13 안에 올리면 시행일 7일 전 알림이 되도록 11/20 시행, 그때까지는 11/11 판이 시행 중이다
# (이전 판 privacy-2026-11-11). 그룹은 법무 11/11 대로 이 알림과 함께 연다(17절 줄). 다음 판(2-1절 닉네임)은 이 판이 시행된 뒤(11/20 부터) 올려 판이 겹치지 않게 한다.
# 처리방침을 다시 바꾸면 이 날짜, 지금 판을 이전 판으로 남기기(PAGES, 앞 이전 판 문단의 【이 판 시행일】을 그 날로 굳히기)를 같이 한다
# 11/15(update116): 사용자 11/15 09:26 '로그인 기능도 그냥 지금 되게 … 구현한 기능 싹 다 릴리즈'에 따라 문서가 11/27 판에 로그인(계정과 친구)을 합친 판(공유 폴더 2-1절)을
# 올리는 날 시행한다(법무 11/15 오전: 17절 '새 기능을 켜는 분에게만 해당하는 내용은 그 기능을 켤 때 화면에서 알리고 바로 시행'. 11/20·11/27 판 알림은 이 판으로 갈음).
# 11/20 판은 시행되지 않아 이전 판으로 두지 않는다(11/10 판과 같다). 지금까지 시행 중이던 11/11 판(privacy-2026-11-11)의 '…전날까지'가 이 날로 채워진다.
# 올리는 날을 넘기면 이 날짜와 TERMS_REVISED 를 그날로 고친다
# 11/23(update145): 사용자 11/23 02:00 '앞당겨'(앱 안 닉네임 신고), 법무 11/23 '11/30 당김 돼'. 문서가 쓴 11/30 판(공유 폴더 2-1절 처리방침·4절 이용 규칙)을
# 11/23 에 올려 17절 7일 알림을 지킨다(11/3 판과 같은 방식: 새 판을 시행일과 함께 바로 올리고 11/15 판은 이전 판 privacy-2026-11-15·terms-2026-11-15 로 남긴다.
# 그때까지 시행 중인 것은 이전 판이다). 11/24 넘어 올리면 7일이 모자라니 이 두 날짜를 올리는 날 + 7일로 고치고 문서·프론트엔드에 알린다
# 12/3(update173): 사용자 12/3 10:3x '오늘'(처리방침 그다음 판을 언제 올릴지), 법무 12/3 '그 글로 올려'. 문서가 쓴 그다음 판(공유 폴더 2-4절 처리방침, 4-1절 이용약관,
# 3절 문의)을 12/3 에 올려 7일 알림, 12/10 시행. 11/30 판은 이전 판 privacy-2026-11-30, terms-2026-11-30 으로 남기고 11/15 판의 '…전날까지'는 11/30 으로 굳혔다.
# 그때까지 시행 중인 것은 11/30 판이다. 12/4 넘어 올리면 7일이 모자라니 이 두 날짜와 data/policy.json 을 올리는 날 + 7일로 고치고 문서, 프론트엔드에 알린다
# 12/15(update182): 사용자 12/15 '의견 보내기만 오늘부터'. 문서가 쓰고 라이팅과 법무가 본 그다음 판(공유 폴더 2-4절)에서 앱에서 바로 의견 보내기와 출처 알려 주기만 먼저 낸다.
# 새 기능을 켜는 이용자에게만 적용되는 내용이고 보내기 화면에 이 방침의 링크가 있어 제17조① 단서대로 올린 날 시행한다(법무 12/14). 12/10 판은 이전 판 privacy-2026-12-10 으로
# 남기고 11/30 판의 '…전날까지'는 12/10 으로 굳혔다. 이용약관은 바뀌지 않아 TERMS_REVISED 는 그대로다. 올리는 날이 넘어가면 이 날짜와 data/policy.json(next, posted),
# 의견 보내기를 켜는 날(account.js FEEDBACK_FROM, firestore.rules feedbackOpen)을 그날로 고친다. 나머지(로드맵 이미지, 편람 원본, 친구에게 보이기)는 단서에 들지 않아
# 12/24 에 시행하는 다음 판으로 7일 전에 올린다
# 12/15(update191): 같은 글의 나머지(로드맵 이미지, 편람 원본, 친구에게 보이기)와 관리자 화면의 회원 명단 글을 올려 7일 알림, 12/24 시행. 12/15 판은 이전 판 privacy-2026-12-15 으로 남기고
# 12/10 판의 '…전날까지'는 12/15 로 굳혔다. 그때까지 시행 중인 것은 12/15 판이다. 12/17 을 넘겨 올리면 7일이 모자라니 이 날짜와 data/policy.json 을 올리는 날 + 7일로 고친다
# 12/24(update217): iOS 앱(Apple 배포와 로그인, 위젯, 알림)과 이용 제한을 더하고 비공개 테스트 항목을 뺀 판(공유 폴더 2-7절, 이용약관 4-2절). 12/24 에 올려 7일 알림, 12/31 시행.
# 이용약관도 같은 날 바뀐다(이용 제한을 넓히는 것이 이용자에게 불리한 변경이라 7일 전 공지가 의무다, 법무 12/17). 12/24 판은 이전 판 privacy-2026-12-24, 이용약관 12/10 판은
# terms-2026-12-10 으로 남기고 그 앞 두 판의 '…전날까지'는 날짜로 굳혔다. 12/24 를 넘겨 올리면 이 두 날짜, data/policy.json, 이용 제한을 켜는 날(account.js RESTRICT_FROM,
# firestore.rules restrictOpen, 앱의 LimitNews)을 올리는 날 + 7일로 고치고 문서, 법무에 알린다.
# 12/26(update262): 아이폰 앱을 이날 열어서 그 앱에 관한 내용은 이날부터 적용한다고 적고, 의견 보내기의 이미지(12/27 부터)와 Google Play 리뷰(1/3 부터)를 이 판에 얹었다(공유 폴더 2-8절).
# 셋 다 글에 날을 적어서 이 두 날짜와 data/policy.json 은 그대로다(법무 12/26)
# 12/27(update275): 개발자의 이름을 LYP studio 로 바꾸고 대학원 과목의 졸업 학점 포함 여부를 더했다. 이것도 이 판에 얹고 제17조②의 1/3 줄에 적어서 날짜는 그대로다(법무 12/27: 12/27 을 넘겨
# 올리면 7일이 모자라니 올린 날 + 7일의 줄을 따로 만든다)
REVISED = "2026년 12월 31일"
TERMS_REVISED = "2026년 12월 31일"  # 이용약관의 시행일(원문의 【이 판 시행일】). 11/15, 11/30, 12/10, 12/31 은 처리방침 새 판과 같은 날이고, 12/15 판과 12/24 판은 처리방침만 바뀌었다
FEEDBACK_IN_APP = True  # 앱 정보 탭에 '의견 보내기'가 들어간 판에서 True. 프론트엔드 e9a70a9(11/1)에 들어가 켰다(update76)
# 공유 화면의 앱 단추(update80 의 TTW_APP.shareTargets + 프론트엔드 공유 카드 ui100a eab3a92, 11/3 15:35 푸시)가 앱에 들어가 켰다(update83).
# 11/3 에 올린 11/10 시행 판에 같이 넣어서 17절 7일 전 알림을 지킨다(11/3 안에 올려야 한다)
SHARE_APPS_IN_APP = True
# 【앱에 들어간 뒤에 넣음】이 붙은 줄·문장이 어느 기능인지: 그 글에 든 낱말 → 켜는 이름(위). 낱말이 없거나 둘 이상이면 멈춘다
LATER_FEATURES = {"의견 보내기": "FEEDBACK_IN_APP", "공유 화면의 앱 단추": "SHARE_APPS_IN_APP"}
# 'Tachyon으로 보내기' 단추(web/js/app.js TACHYON_ON)를 켰을 때 True. 켜기 전에 Tachyon 처리방침 페이지가 먼저 올라가야 한다(법무 11/13, 문서 11/13 ②)
TACHYON_IN_APP = False
LATER_MARKERS = {"【Tachyon 처리방침이 올라간 뒤에 넣음】": "TACHYON_IN_APP"}  # 이 표시가 붙은 줄은 켜는 이름이 참일 때만(표시는 지운다)
DEV_MAIL = "sanger.lee138@gmail.com"
MAIL_SUBJECT = "TT Wizard 문의"  # 앱 개발자 정보의 메일 링크와 같다(web/js/app.js DEV_MAIL_HREF)
# 글 덩이에 이 말이 있으면 그 덩이의 개발자 메일 링크는 이 제목(계정 삭제 안내 '‘TT Wizard 계정 삭제 요청’이라고 보내 주십시오'). 나머지는 MAIL_SUBJECT
MAIL_SUBJECTS = {"TT Wizard 계정 삭제 요청": "TT Wizard 계정 삭제 요청"}
SITES = ("privacy.kisa.or.kr", "www.kopico.go.kr", "www.spo.go.kr", "ecrm.police.go.kr")  # 16절 기관(글에는 https:// 없이)

PAGES = {  # 원문 → (나오는 폴더, 문서 제목(원문의 ### 제목은 이것이거나 'TT Wizard ' + 이것), 설명, 맞은편 페이지)
    "privacy": ("privacy", "개인정보 처리방침", "TT Wizard가 처리하는 개인정보와 열람, 삭제를 요청하는 방법", ("support", "문의")),
    "support": ("support", "문의", "TT Wizard 버그 제보, 기능 제안과 문의", ("privacy", "개인정보 처리방침")),
    # 이용약관(update149, 사용자 11/23 이름 '이용약관'). 11/15 판은 그때 이름(이용 규칙) 그대로 두고 맞은편 링크 글만 지금 이름으로
    "terms": ("terms", "이용약관", "TT Wizard 서비스 이용약관", ("privacy", "개인정보 처리방침")),
    "delete-account": ("delete-account", "계정 삭제", "TT Wizard 계정과 서버 자료를 삭제하는 방법", ("privacy", "개인정보 처리방침")),
    # 이전 판(17절 '이전 판도 볼 수 있게 둬요'): 올렸던 글을 풀어 둔 채로 두고 고치지 않는다. 맞은편은 지금 판
    "privacy-2026-11-01": ("privacy/2026-11-01", "개인정보 처리방침", "TT Wizard 이전 개인정보 처리방침(2026년 11월 1일 시행)",
                           ("privacy", "최신 개인정보 처리방침")),
    "privacy-2026-11-11": ("privacy/2026-11-11", "개인정보 처리방침", "TT Wizard 이전 개인정보 처리방침(2026년 11월 11일 시행)",
                           ("privacy", "최신 개인정보 처리방침")),
    "privacy-2026-11-15": ("privacy/2026-11-15", "개인정보 처리방침", "TT Wizard 이전 개인정보 처리방침(2026년 11월 15일 시행)",
                           ("privacy", "최신 개인정보 처리방침")),
    "privacy-2026-11-30": ("privacy/2026-11-30", "개인정보 처리방침", "TT Wizard 이전 개인정보 처리방침(2026년 11월 30일 시행)",
                           ("privacy", "최신 개인정보 처리방침")),
    "privacy-2026-12-10": ("privacy/2026-12-10", "개인정보 처리방침", "TT Wizard 이전 개인정보 처리방침(2026년 12월 10일 시행)",
                           ("privacy", "최신 개인정보 처리방침")),
    "privacy-2026-12-15": ("privacy/2026-12-15", "개인정보 처리방침", "TT Wizard 이전 개인정보 처리방침(2026년 12월 15일 시행)",
                           ("privacy", "최신 개인정보 처리방침")),
    "privacy-2026-12-24": ("privacy/2026-12-24", "개인정보 처리방침", "TT Wizard 이전 개인정보 처리방침(2026년 12월 24일 시행)",
                           ("privacy", "최신 개인정보 처리방침")),
    # 쉽게 보는 글(사용자 12/15 '이런 것도', 문서 12/15). 기준 시행일이 REVISED 와 다르면 멈춘다: 처리방침을 바꿀 때 같은 커밋에서 같이 맞춘다
    "privacy-easy": ("privacy/easy", "쉽게 보는 개인정보 처리방침", "TT Wizard 개인정보 처리방침의 주요 내용을 쉽게 정리한 안내", ("privacy", "개인정보 처리방침")),
    "terms-2026-11-15": ("terms/2026-11-15", "이용 규칙", "TT Wizard 이전 이용 규칙(2026년 11월 15일 시행)", ("terms", "최신 이용약관")),
    "terms-2026-11-30": ("terms/2026-11-30", "이용약관", "TT Wizard 이전 이용약관(2026년 11월 30일 시행)", ("terms", "최신 이용약관")),
    "terms-2026-12-10": ("terms/2026-12-10", "이용약관", "TT Wizard 이전 이용약관(2026년 12월 10일 시행)", ("terms", "최신 이용약관")),
}

# 203판: 목차와 이전 방침 고르기를 붙이는 문서(이전 판도) → 이전 것을 부르는 이름(고르는 칸의 제목, 위의 링크)
OLDER = {"privacy": ("이전 개인정보 처리방침", "이전 방침 보기"), "terms": ("이전 이용약관", "이전 약관 보기")}
EASY_NOTE = "이 방침의 주요 내용을 쉽게 정리한 안내를 함께 제공합니다."  # 문서 12/15(2-6절 '전문 페이지에 더할 글')
EASY_BTN = "쉽게 보는 개인정보 처리방침"


def icon(path: str, size: int = 20) -> str:
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
            f'stroke-linejoin="round" aria-hidden="true">{path}</svg>')


NEXT, DOWN, CHECK = icon('<path d="M9 6l6 6-6 6"/>'), icon('<path d="M6 9l6 6 6-6"/>'), icon('<path d="M5 12.5l4.5 4.5L19 7.5"/>')  # 앱의 I.right, I.down, I.check
# 쉽게 보는 페이지의 카드 다섯(원문 차례대로): 신분증, 사람 둘(앱의 친구 탭), 서버, 자물쇠, 사람과 체크
TOPICS = ['<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="8.5" cy="10.5" r="1.8"/><path d="M5.8 15.6c.3-1.5 1.4-2.3 2.7-2.3s2.4.8 2.7 2.3M14.5 10h3.5M14.5 14h3.5"/>',
          '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 20c.4-3.6 3.1-6 6.5-6s6.1 2.4 6.5 6"/><path d="M15.3 5.2a3.5 3.5 0 0 1 0 6.6"/><path d="M17.7 14.5c2.2.7 3.5 2.7 3.8 5.5"/>',
          '<rect x="3.5" y="4" width="17" height="7" rx="2"/><rect x="3.5" y="13" width="17" height="7" rx="2"/><path d="M7.3 7.5h.01M7.3 16.5h.01" stroke-width="2.6"/><path d="M11 7.5h6M11 16.5h6"/>',
          '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.3a4 4 0 0 1 8 0v3.2M12 14.5v2"/>',
          '<circle cx="9.5" cy="8" r="3.5"/><path d="M3 20c.4-3.6 3.1-6 6.5-6 1.3 0 2.5.3 3.5 1"/><path d="M14.8 17.8l2.2 2.2 4.3-4.6"/>']

LATER = "【앱에 들어간 뒤에 넣음】"
LATER_INLINE = re.compile(r"\s*【앱에 들어간 뒤에 넣음:\s*(.*?)】")
# 주소·메일은 ASCII 글자만(바로 뒤에 붙은 한글 조사 '으로' 같은 것을 먹지 않게), 주소 끝의 마침표·쉼표는 글의 것이다
LINK = re.compile(r"https?://[!-'*-~]*[!-'*+\-/-~]|[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+|" + "|".join(re.escape(s) for s in SITES))

# 모양(디자인 규칙 '정보 화면'의 '처리방침·문의 웹 페이지', 11/2 디자인이 고쳐 달라고 함 → update78): 앱 토큰만. 머리는 앱 상단 바와 같은 워드마크(높이 29,
# 다크는 wordmark-dark, 머리 높이 56), 제목 t-h2 20/28·절 제목 t-button 17/24 굵게(둘 다 heading), 본문 t-body 16/24 text2, 카드 모서리 20, 폰 좌우 여백 20.
# 다크는 기기 설정(prefers-color-scheme)이고 크리스마스는 없다(페이지는 앱 테마를 모른다)
STYLE = """
:root { color-scheme: light dark; --bg: #eef0ff; --card: #ffffff; --heading: #1d2a78; --text: #182033; --text2: #51596a; --text3: #646c7e; --line: #dee1f7;
  --line-strong: #7d8599; --focus: #4f70ff; --muted: #8a92a6; --accent: #415fec; --accent-text: #415fec; --accent-weak: #eef0ff; --warning-weak: #fff1e5; --surface-hover: #f7f8fe; }
@media (prefers-color-scheme: dark) {
  :root { --bg: #16171b; --card: #1e2026; --heading: #e5e8f0; --text: #e4e6eb; --text2: #c8cad2; --text3: #afb2bb; --line: #2f3138; --line-strong: #71747d;
    --focus: #a2b5fa; --muted: #898c96; --accent: #4d6ce0; --accent-text: #a2b5fa; --accent-weak: #282f47; --warning-weak: #382c19; --surface-hover: #25272e; }
}
html { background: var(--bg); -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
body { margin: 0; background: var(--bg); color: var(--text2); font: 400 1rem/1.5rem Pretendard, "Pretendard Variable", "Noto Sans KR", -apple-system,
  BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; word-break: keep-all; overflow-wrap: break-word; }
.page { box-sizing: border-box; max-width: 44rem; margin: 0 auto; padding: 16px 20px 48px; }
.top { display: flex; align-items: center; min-height: 56px; margin-bottom: 4px; }
.top a { display: inline-flex; align-items: center; min-height: 48px; }
.top img { display: block; height: 29px; width: auto; }
main { padding: 24px 20px 32px; border-radius: 20px; background: var(--card); }
main.plain { padding: 0; border-radius: 0; background: none; }
h1 { margin: 0 0 4px; color: var(--heading); font-size: 1.25rem; line-height: 1.75rem; letter-spacing: -0.01em; font-weight: 700; }
h2 { margin: 32px 0 8px; color: var(--heading); font-size: 1.0625rem; line-height: 1.5rem; font-weight: 700; }
p { margin: 0 0 12px; }
.date { margin-bottom: 24px; color: var(--text3); font-size: .875rem; line-height: 1.25rem; }
ul, ol { margin: 0 0 12px; padding-left: 1.25rem; }
ul ul { margin: 4px 0 0; }
li { margin: 0 0 6px; }
a { color: var(--text); text-decoration: underline; text-decoration-color: var(--line-strong); text-underline-offset: 3px; overflow-wrap: anywhere; }
a:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; border-radius: 2px; }
.bottom { display: flex; flex-wrap: wrap; gap: 8px 16px; margin-top: 16px; padding: 0 4px; color: var(--text3); font-size: .875rem; line-height: 1.25rem; }
.bottom a { display: inline-flex; align-items: center; min-height: 48px; color: var(--text3); }
@media (min-width: 37.5em) { .page { padding-top: 24px; } main:not(.plain) { padding: 32px 32px 40px; } }
/* 203판: 쉽게 보기, 목차, 이전 방침 고르기(사용자 12/15, 당근 처리방침 그림 둘). 원문의 글이 아닌 것은 면이나 선으로 나눠 둔다. 스크립트는 없다 */
svg { flex: none; }
.meta { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 12px; margin: -10px 0 4px; }
.meta .date { margin: 0; padding-top: 14px; } /* 링크(높이 48)가 아랫줄로 내려가도 제목과 사이가 같다 */
.meta a { display: inline-flex; align-items: center; min-height: 48px; color: var(--accent-text); font-size: .875rem; line-height: 1.25rem; text-decoration: none; }
.now, .easy { margin: 0 0 16px; padding: 12px 16px; border-radius: 12px; }
.now { background: var(--warning-weak); }
.now p { margin: 0; color: var(--text); font-size: .875rem; line-height: 1.25rem; }
.easy { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 16px; padding: 16px; background: var(--accent-weak); }
.easy p { flex: 1 1 15rem; margin: 0; font-size: .875rem; line-height: 1.25rem; text-wrap: balance; }
.btn { display: inline-flex; align-items: center; gap: 4px; box-sizing: border-box; min-height: 48px; padding: 12px 12px 12px 20px; border-radius: 16px; background: var(--accent); color: #fff; font-weight: 700; text-decoration: none; }
.btn.line { border: 1px solid var(--line-strong); background: transparent; color: var(--text); font-weight: 500; }
.toc { margin-bottom: 24px; border: solid var(--line); border-width: 1px 0; }
.toc h2, .old h2 { margin: 0; }
.toc ul, .old ul, .refs { margin: 0; padding: 0; list-style: none; }
.toc li, .old li, .refs li { margin: 0; break-inside: avoid; }
:is(.toc, .refs) a { display: flex; align-items: baseline; gap: 8px; box-sizing: border-box; min-height: 48px; padding: 12px 0; color: var(--text); text-decoration: none; }
:is(.toc, .refs) a > i { flex: none; min-width: 3rem; color: var(--text3); font-style: normal; }
.toc a > i.n { min-width: 1.5rem; }
summary { display: flex; align-items: center; gap: 8px; min-height: 56px; list-style: none; cursor: pointer; }
summary::-webkit-details-marker { display: none; }
summary > svg { margin-left: auto; color: var(--muted); transition: transform 200ms cubic-bezier(0.2, 0, 0, 1); }
details[open] > summary > svg { transform: rotate(180deg); }
summary:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; border-radius: 12px; }
.toc.wide { display: none; }
section[id], p[id] { scroll-margin-top: 16px; }
section:target > h2, p:target { border-radius: 4px; animation: here 1.6s cubic-bezier(0.2, 0, 0, 1); }
@keyframes here { 0%, 60% { background: var(--accent-weak); box-shadow: 0 0 0 8px var(--accent-weak); } }
.old { margin-top: 16px; padding: 16px 20px 20px; border-radius: 20px; background: var(--card); }
.old details { margin-top: 12px; border: 1px solid var(--line-strong); border-radius: 12px; overflow: hidden; }
.old summary { min-height: 48px; padding: 0 12px 0 16px; }
.old li { border-top: 1px solid var(--line); }
.old li a { display: flex; align-items: center; justify-content: space-between; min-height: 48px; padding: 0 12px 0 16px; color: var(--text); text-decoration: none; }
.old li svg { color: var(--accent-text); }
@media (hover: hover) { :is(.toc, .refs, .meta) a:hover { text-decoration: underline; } .old :is(summary, li a[href]):hover, .btn.line:hover { background: var(--surface-hover); } }
/* 쉽게 보는 페이지: 머리 글은 바탕 위에, 내용은 카드 다섯에. 카드마다 이름(작게), 요약(크게), 목록, 전문의 그 조로 가는 줄 */
.lead { padding: 8px 4px 4px; }
.lead .date { margin-bottom: 12px; }
.card { margin-top: 16px; padding: 20px 20px 8px; border-radius: 20px; background: var(--card); }
.card .ic { display: grid; place-items: center; width: 48px; height: 48px; margin-bottom: 12px; border-radius: 50%; background: var(--accent-weak); color: var(--accent-text); }
.card h2 { margin: 0 0 4px; color: var(--accent-text); font-size: .875rem; line-height: 1.25rem; }
.card .sum { margin-bottom: 12px; color: var(--heading); font-size: 1.0625rem; font-weight: 700; text-wrap: pretty; }
.card li::marker { color: var(--muted); }
.card li > b { color: var(--text); font-weight: 500; }
.refs { border-top: 1px solid var(--line); }
.refs li + li { border-top: 1px solid var(--line); }
.refs a { padding: 14px 0; font-size: .875rem; line-height: 1.25rem; }
.refs a > svg { align-self: center; margin-left: auto; color: var(--muted); }
@media (min-width: 37.5em) {
  .toc.small { display: none; }
  .toc.wide { display: block; padding: 20px 0 12px; }
  .toc.wide ul { columns: 2; column-gap: 32px; margin-top: 8px; }
  .toc.wide a { min-height: 40px; padding: 8px 0; font-size: .875rem; line-height: 1.5rem; }
  .old { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 20px 32px; }
  .old h2 { line-height: 3rem; }
  .old details { width: 18rem; margin: 0; }
  .lead { padding: 16px 32px 8px; }
  .card { display: grid; grid-template-columns: 56px minmax(0, 1fr); column-gap: 20px; padding: 28px 32px 12px; }
  .card > * { grid-column: 2; }
  .card .ic { grid-area: 1 / 1 / span 2; width: 56px; height: 56px; margin: 0; }
  .card .sum { font-size: 1.25rem; line-height: 1.75rem; letter-spacing: -0.01em; }
}
@media (prefers-reduced-motion: reduce) { section:target > h2, p:target { animation: none; } summary > svg { transition: none; } }
@media (forced-colors: active) { main:not(.plain), .now, .easy, .old, .card, .btn { border: 1px solid CanvasText; } }
"""


def days() -> dict:
    """페이지에 적은 시행일. 배포할 때 data/policy.json 과 견준다(export_web.export_policy)"""
    return {doc: "{:04d}-{:02d}-{:02d}".format(*map(int, re.findall(r"\d+", day))) for doc, day in (("privacy", REVISED), ("terms", TERMS_REVISED))}


def later_on(text: str) -> bool:
    """【앱에 들어간 뒤에 넣음】이 붙은 글의 기능이 앱에 들어갔는지(그 글에 든 LATER_FEATURES 낱말로 찾는다)"""
    hits = [flag for word, flag in LATER_FEATURES.items() if word in text]
    if len(hits) != 1:
        raise SystemExit(f"【앱에 들어간 뒤에 넣음】이 어느 기능인지 모르겠다(LATER_FEATURES 에 낱말을 더한다): {text[:60]!r}")
    return bool(globals()[hits[0]])


def resolve(text: str, revised: str = "") -> str:
    """【】 자리를 판에 맞게 푼다(revised: 이 원문의 【이 판 시행일】, 처음 값은 처리방침의 REVISED)"""
    text = text.replace("【올리는 날】", EFFECTIVE).replace("【이 판 시행일】", revised or REVISED)
    text = LATER_INLINE.sub(lambda m: " " + m.group(1) if later_on(m.group(1)) else "", text)
    lines = []
    for line in text.split("\n"):
        if LATER in line:
            if not later_on(line):
                continue
            line = line.replace(" " + LATER, "").replace(LATER, "")
        marks = [m for m in LATER_MARKERS if m in line]
        if marks:
            if not all(globals()[LATER_MARKERS[m]] for m in marks):
                continue
            for m in marks:
                line = line.replace(" " + m, "").replace(m, "")
        lines.append(line)
    return "\n".join(lines)


BOLD = re.compile(r"\*\*(.+?)\*\*")  # **굵게**: 약관의 중요한 조항(약관법 제3조 '알아보기 쉽게', 법무 11/23, update147)


def inline(text: str) -> str:
    """글 한 덩이 → HTML(**…** 는 굵게, 링크 넣기). 개발자 메일은 제목을 채운다(그 덩이에 MAIL_SUBJECTS 의 말이 있으면 그 제목, 없으면 MAIL_SUBJECT)"""
    subject = next((s for word, s in MAIL_SUBJECTS.items() if word in text), MAIL_SUBJECT)
    out, last = [], 0
    for m in BOLD.finditer(text):
        out.append(links(text[last:m.start()], subject))
        out.append(f"<strong>{links(m.group(1), subject)}</strong>")
        last = m.end()
    out.append(links(text[last:], subject))
    return "".join(out)


def links(text: str, subject: str) -> str:
    """글 조각 → HTML(글 속 주소·메일·기관 누리집을 링크로)"""
    out, last = [], 0
    for m in LINK.finditer(text):
        out.append(html.escape(text[last:m.start()], quote=False))
        s = m.group(0)
        if "@" in s and not s.startswith("http"):
            href = f"mailto:{s}" + (f"?subject={quote(subject)}" if s == DEV_MAIL else "")
        elif s.startswith("http"):
            href = s
        else:
            href = f"https://{s}"
        out.append(f'<a href="{html.escape(href)}">{html.escape(s, quote=False)}</a>')
        last = m.end()
    out.append(html.escape(text[last:], quote=False))
    return "".join(out)


def body(md: str, revised: str = "") -> tuple[str, str]:
    """원문 → (h1 글, 본문 HTML). h1 바로 아래 '시행일: …' 문단은 날짜 줄로. 줄 머리의 '1. ' 꼴은 번호 목록(ol)"""
    md = re.sub(r"<!--.*?-->", "", md, flags=re.S).strip("\n")
    title, parts, para, stack = "", [], [], []  # stack: 열린 목록의 들여쓰기 깊이
    jo = 0  # 지금 조(절)의 차례: <section id="a1">. 목차와 쉽게 보는 페이지가 이 자리로 온다
    numbered = []  # 열린 번호 목록(하나, 줄 머리에서만)

    def close_para():
        if para:
            text = " ".join(para)
            cls = ' class="date"' if text.startswith("시행일:") and not any(p.startswith("<h2") for p in parts) else ""
            parts.append(f"<p{cls}>{inline(text)}</p>")
            para.clear()

    def close_lists(depth: int = -1):
        while stack and stack[-1] > depth:
            stack.pop()
            parts.append("</li></ul>")

    def close_numbered():
        if numbered:
            numbered.clear()
            parts.append("</li></ol>")

    for line in resolve(md, revised).split("\n"):
        if not line.strip():
            close_para()
            continue
        n = re.match(r"^(\d+)\. (.*)$", line)
        if n and not stack:
            close_para()
            if numbered:
                parts.append("</li>")
            else:
                parts.append("<ol>")
                numbered.append(True)
            parts.append(f"<li>{inline(n.group(2).strip())}")
            continue
        close_numbered()
        m = re.match(r"^( *)- (.*)$", line)
        if m:
            close_para()
            depth = len(m.group(1)) // 2
            if stack and stack[-1] == depth:
                parts.append("</li>")
            elif stack and stack[-1] > depth:
                close_lists(depth)
                parts.append("</li>")
            if not stack or stack[-1] < depth:
                parts.append("<ul>")
                stack.append(depth)
            parts.append(f"<li>{inline(m.group(2).strip())}")
            continue
        close_lists()
        if line.startswith("#### "):
            close_para()
            if jo:
                parts.append("</section>")
            jo += 1
            parts.append(f'<section id="a{jo}">\n<h2>{inline(line[5:].strip())}</h2>')
        elif line.startswith("### "):
            close_para()
            title = line[4:].strip()
        else:
            para.append(line.strip())
    close_para()
    close_lists()
    close_numbered()
    if jo:
        parts.append("</section>")
    return title, "\n".join(parts)


def toc(content: str) -> str:
    """목차: 폰은 접은 줄 하나, 넓은 화면은 두 단으로 펴 둔다(같은 목록을 둘 두고 폭에 따라 하나만 보인다). 이름은 '제1조(…)'의 괄호를 뺀 것"""
    rows = ""
    for i, name in re.findall(r'<section id="(a\d+)">\n<h2>(.*?)</h2>', content):
        m = re.match(r"^(제\d+조)\((.*)\)$|^(\d+\.) (.*)$", name)
        no, name = (m[1] or m[3], m[2] or m[4]) if m else ("", name)
        no = f'<i class="n">{no}</i>' if no[:1].isdigit() else f"<i>{no}</i>" if no else ""
        rows += f'<li><a href="#{i}">{no}<span>{name}</span></a></li>'
    return (f'<details class="toc small"><summary><h2>목차</h2>{DOWN}</summary><ul role="list">{rows}</ul></details>\n'
            f'<nav class="toc wide" aria-labelledby="toc"><h2 id="toc">목차</h2><ul role="list">{rows}</ul></nav>')


def older(name: str, up: str) -> str:
    """이전 방침 고르기: 시행일을 누르면 그 판이 열린다(새것부터). 보고 있는 이전 판에는 체크"""
    kind = name.split("-")[0]
    rows = ""
    for n in sorted((n for n in PAGES if re.match(rf"{kind}-\d{{4}}-", n)), reverse=True):
        y, m, d = n.split("-")[1:]
        text = f"{y}년 {int(m)}월 {int(d)}일 시행"
        rows += f'<li><a aria-current="page">{text}{CHECK}</a></li>' if n == name else f'<li><a href="{up}{PAGES[n][0]}/">{text}</a></li>'
    return (f'<section class="old" id="old" aria-labelledby="old-h"><h2 id="old-h">{OLDER[kind][0]}</h2>'
            f'<details><summary>시행일 고르기{DOWN}</summary><ul role="list">{rows}</ul></details></section>\n')


def linked(content: str) -> str:
    """쉽게 보는 페이지가 바로 가리키는 항('제1조 제3항 …')의 문단에 자리를 단다"""
    for jo, hang in set(re.findall(r"제(\d+)조 제(\d+)항", "\n".join(x for x in (SRC / "privacy-easy.md").read_text(encoding="utf-8").split("\n") if x.startswith("버튼:")))):
        at = content.index(f'<section id="a{jo}">')
        content = content[:at] + content[at:].replace(f"<p>{'①②③④⑤⑥⑦⑧⑨⑩'[int(hang) - 1]} ", f'<p id="a{jo}-{hang}">{"①②③④⑤⑥⑦⑧⑨⑩"[int(hang) - 1]} ', 1)
    return content


def policy(name: str, up: str, h1: str, content: str) -> str:
    """처리방침과 이용약관의 본문: 제목, 시행일과 이전 방침으로 가는 링크, 어느 방침이 적용되는지, (처리방침) 쉽게 보기, 목차, 원문, 이전 방침 고르기"""
    kind = name.split("-")[0]
    date, rest = re.match(r'(<p class="date">.*?</p>)\n(.*)$', content, flags=re.S).groups()
    top = f'<div class="meta">{date}<a href="#old">{OLDER[kind][1]}</a></div>\n'
    m = re.match(r"(<p>[^\n]*(?:까지는 [^\n]*적용됩니다|적용 기간은 [^\n]*전날까지)[^\n]*</p>)\n(.*)$", rest, flags=re.S)  # 어느 방침이 적용되는지 알리는 첫 문단
    if m:
        top, rest = f'{top}<div class="now">{m[1]}</div>\n', m[2]
    elif name != kind:
        raise SystemExit(f"{name}.md: 시행일 아래에 '이 방침의 적용 기간은 … 전날까지입니다' 문단이 없다")
    if name == "privacy":
        top += f'<div class="easy"><p>{EASY_NOTE}</p><a class="btn" href="{up}{PAGES["privacy-easy"][0]}/">{EASY_BTN}{NEXT}</a></div>\n'
        rest = linked(rest)
    return f"<main>\n<h1>{html.escape(h1)}</h1>\n{top}{toc(content)}\n{rest}\n</main>\n{older(name, up)}"


def easy(up: str, h1: str, content: str) -> str:
    """쉽게 보는 페이지의 본문. 원문의 '버튼: 제1조 … / 제2조 …' 줄은 전문의 그 조로 가는 줄이 된다"""
    full = f"{up}privacy/"

    def refs(m):
        rows = ""
        for name in m[1].split(" / "):
            j = re.match(r"제(\d+)조(?: 제(\d+)항)? (.*)$", name)
            at = f"a{j[1]}" + (f"-{j[2]}" if j[2] else "")
            rows += f'<li><a href="{full}#{at}"><i>{name[:-len(j[3]) - 1]}</i><span>{j[3]}</span>{NEXT}</a></li>'
        return f'<ul class="refs" role="list">{rows}</ul>'

    lead, *cards = re.split(r'(?=<section id="a\d+">)', content)
    if f"<p>{REVISED} 시행 처리방침 기준</p>" not in lead:
        raise SystemExit(f"privacy-easy.md: 기준 시행일이 {REVISED} 이 아니다. 처리방침과 같이 맞춘다")
    if len(cards) != len(TOPICS):
        raise SystemExit("privacy-easy.md: 카드와 아이콘(TOPICS)의 수가 다르다")
    lead = lead.replace("<p>", '<p class="date">', 1)
    lead = re.sub(r"<p>버튼: (.*?)</p>", rf'<a class="btn line" href="{full}">\1{NEXT}</a>', lead)
    out = f'<main class="plain">\n<div class="lead">\n<h1>{html.escape(h1)}</h1>\n{lead.strip()}\n</div>\n'
    for pic, card in zip(TOPICS, cards):
        card = re.sub(r'<section id="(a\d+)">\n<h2>(.*?)</h2>', rf'<section class="card" id="\1" aria-labelledby="\1-h">\n<span class="ic">{icon(pic, 28)}</span>\n<h2 id="\1-h">\2</h2>', card)
        card = re.sub(r"<p><strong>(.*?)</strong></p>", r'<p class="sum">\1</p>', card)
        card = re.sub(r"<li>([^<:]{1,18}): ", r"<li><b>\1</b>: ", card)  # '로그인할 때: …' 의 앞을 조금 진하게
        out += re.sub(r"<p>버튼: (.*?)</p>", refs, card)
    return f"{out.strip()}\n</main>\n"


def page(name: str) -> str:
    folder, title, description, (other, other_title) = PAGES[name]
    up = "../" * (folder.count("/") + 1)  # 웹 앱 첫 주소(…/tt-wizard/)까지
    revised = TERMS_REVISED if name.split("-")[0] == "terms" else REVISED  # 이용약관의 이전 판도 '…전날까지'는 이용약관 시행일
    h1, content = body((SRC / f"{name}.md").read_text(encoding="utf-8"), revised)
    if h1 not in (title, f"TT Wizard {title}"):
        raise SystemExit(f"{name}.md: 맨 위 제목이 '{title}' 이 아니다: {h1!r}")
    if "【" in content or "】" in content:
        raise SystemExit(f"{name}.md: 풀지 않은 【】 가 있다")
    if name == "privacy-easy":
        main_ = easy(up, h1, content)
    elif name.split("-")[0] in OLDER:
        main_ = policy(name, up, h1, content)
    else:
        main_ = f"<main>\n<h1>{html.escape(h1)}</h1>\n{content}\n</main>\n"
    return f"""<!doctype html>
<!-- scripts/legal_pages.py 가 docs/legal/{name}.md 로 만든 파일이다. 여기를 고치지 말고 원문을 고친 뒤 다시 만든다 -->
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>{html.escape(title)} · TT Wizard</title>
<meta name="description" content="{html.escape(description)}">
<link rel="icon" href="{up}icons/favicon.svg" type="image/svg+xml">
<link rel="icon" href="{up}icons/favicon-32.png" sizes="32x32" type="image/png">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" crossorigin>
<style>{STYLE}</style>
</head>
<body>
<div class="page">
<header class="top"><a href="{up}"><picture><source srcset="{up}icons/wordmark-dark.svg" media="(prefers-color-scheme: dark)"><img src="{up}icons/wordmark.svg" alt="TT Wizard" width="124" height="29"></picture></a></header>
{main_}<nav class="bottom" aria-label="다른 페이지"><a href="{up}{other}/">{html.escape(other_title)}</a><a href="{up}">TT Wizard 열기</a></nav>
</div>
</body>
</html>
"""


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true", help="만든 파일이 원문과 같은지만 본다")
    args = ap.parse_args(argv)
    stale = []
    for name, (folder, *_rest) in PAGES.items():
        out = WEB / folder / "index.html"
        text = page(name)
        if args.check:
            if not out.exists() or out.read_text(encoding="utf-8") != text:
                stale.append(str(out.relative_to(ROOT)))
            continue
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(text, encoding="utf-8", newline="\n")
        print(f"  {out.relative_to(ROOT)}")
    if stale:
        print("원문과 다르다(python scripts/legal_pages.py 로 다시 만든다): " + ", ".join(stale), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
