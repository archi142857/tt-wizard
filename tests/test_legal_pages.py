"""개인정보 처리방침·문의 페이지(web/privacy/, web/support/, update74)와 이용약관(11/15 판 이름 이용 규칙)·계정 삭제 안내(web/terms/, web/delete-account/, update116):
원문(docs/legal/*.md)에서 만든 그대로인지, 문안의 【】 를 다 풀었는지, 링크(글 속 주소·메일·기관 누리집)와 개발자 메일 제목,
앱에 들어가기 전의 기능 줄(의견 보내기, Tachyon으로 보내기)이 빠지는지, 처리방침을 바꾼 판의 시행일·바뀐 기록·이전 판
(web/privacy/2026-11-01/ update81, 2026-11-11/ update99. 11/20 판은 시행하지 않고 11/15 판으로 갈음, update116.
11/30 판은 update145: 11/23 에 올려 7일 알림, 11/15 판은 privacy/2026-11-15/·terms/2026-11-15/ 이전 판.
12/10 판은 update173: 12/3 에 올려 7일 알림, 11/30 판은 privacy/2026-11-30/, terms/2026-11-30/ 이전 판.
12/15 판은 update182: 의견 보내기 내용만이라 제17조① 단서로 올린 날 시행, 12/10 판은 privacy/2026-12-10/ 이전 판. 이용약관은 12/10 판 그대로.
12/24 판은 update191: 12/15 에 올려 7일 알림, 12/15 판은 privacy/2026-12-15/ 이전 판)."""
import json
import re
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import legal_pages as lp  # noqa: E402


def test_pages_are_built_from_sources():
    assert lp.main(["--check"]) == 0  # 원문을 고쳤으면 python scripts/legal_pages.py
    # 페이지 설명(검색 결과·링크 미리 보기 글)은 라이팅 11/24 글 그대로(update152)
    assert lp.PAGES["terms"][2] == "TT Wizard 서비스 이용약관"
    assert lp.PAGES["privacy"][2] == "TT Wizard가 처리하는 개인정보와 열람, 삭제를 요청하는 방법"


@pytest.mark.parametrize("name", ["privacy", "privacy-easy", "support", "terms", "delete-account", "privacy-2026-11-01", "privacy-2026-11-11",
                                  "privacy-2026-11-15", "privacy-2026-11-30", "privacy-2026-12-10", "privacy-2026-12-15", "privacy-2026-12-24", "terms-2026-11-15", "terms-2026-11-30", "terms-2026-12-10"])
def test_page_shape(name):
    folder, title, *_ = lp.PAGES[name]
    text = (ROOT / "web" / folder / "index.html").read_text(encoding="utf-8")
    up = "../" * (folder.count("/") + 1)  # 이전 판(privacy/2026-11-01/)은 두 칸 위가 웹 앱
    assert f'<a href="{up}"><picture><source srcset="{up}icons/wordmark-dark.svg"' in text and f'<a href="{up}">TT Wizard 열기</a>' in text
    h1 = f"TT Wizard {title}" if name.split("-")[0] in ("terms", "delete") else title  # 이용 규칙·계정 삭제 안내의 ### 제목은 'TT Wizard …'
    assert '<html lang="ko">' in text and f"<h1>{h1}</h1>" in text and f"<title>{title} · TT Wizard</title>" in text
    assert "【" not in text and "】" not in text
    assert 'name="viewport"' in text and "prefers-color-scheme: dark" in text
    mail = 'href="mailto:sanger.lee138@gmail.com?subject=TT%20Wizard%20%EB%AC%B8%EC%9D%98"'  # 앱 개발자 정보의 메일 링크와 같은 제목
    assert mail in text and "mailto:sanger.lee138@gmail.com\"" not in text
    hrefs = re.findall(r'href="([^"]+)"', text)
    assert all(h.startswith(("https://", "mailto:", "../", "#")) for h in hrefs), hrefs  # "#": 목차와 이전 방침 보기
    assert not re.search(r'href="[^"]*[가-힣]', text)  # 주소 뒤의 한글 조사를 링크에 넣지 않는다


INVITES = "2026년 12월 27일"  # 초대 링크로 온 사람을 바로 친구로 받기 시작한 날(update278). 처리방침의 두 곳과 같아야 한다
TESTERS = "비공개 테스트의 설문 응답을 삭제함에 따라 베타 테스터 닉네임에 관한 사항을 수정하였습니다(제1조~제5조, 제7조, 제8조)."  # 법무 ⑪
GRADS = "2027년 1월 6일"  # 졸업 요건 정보에 더한 두 값(전공 학점에 넣거나 뺀 과목 update286, 고른 교과인증과정 update287)의 글을 적용하는 날(법무 12/28)


def opened():
    """의견 보내기의 이미지(account.js)와 Google Play 리뷰(feedback_mover.py)를 여는 날. 처리방침에 적은 날과 같아야 한다(법무 12/26)"""
    images = re.search(r'export const FEEDBACK_IMAGES_FROM = "(\d{4})-(\d{2})-(\d{2})";', (ROOT / "web" / "js" / "account.js").read_text(encoding="utf-8")).groups()
    reviews = re.search(r"REVIEWS_FROM = dt\.datetime\((\d+), (\d+), (\d+), tzinfo=KST\)", (ROOT / "scripts" / "feedback_mover.py").read_text(encoding="utf-8")).groups()
    return ["{}년 {}월 {}일".format(*map(int, day)) for day in (images, reviews)]


def test_privacy_sections_and_dates():
    text = (ROOT / "web" / "privacy" / "index.html").read_text(encoding="utf-8")
    # 실제 처리방침 꼴(update149, 라이팅 11/23): 원문 N절 = 제N조, 조 제목은 개인정보보호위원회 작성지침의 표준 제목
    assert re.findall(r"<h2>제(\d+)조\(", text) == [str(i) for i in range(1, 18)]
    assert "<h2>제9조(정보주체와 법정대리인의 권리·의무 및 행사방법)</h2>" in text and "<h2>제17조(개인정보 처리방침의 변경)</h2>" in text
    # 바꾼 판(update81·99·116·145): 맨 위 시행일은 이 판의 것, 제17조에 판마다 시행일과 바뀐 것, 지난 판은 이전 방침 링크
    assert f'<p class="date">시행일: {lp.REVISED}</p>' in text and text.count(lp.REVISED) == 2 and text.count(lp.EFFECTIVE) == 2
    old = "https://archi142857.github.io/tt-wizard/privacy/2026-11-01/"
    assert f'<li>{lp.EFFECTIVE} 최초 시행(이전 방침: <a href="{old}">{old}</a>)' in text
    old = "https://archi142857.github.io/tt-wizard/privacy/2026-11-11/"
    assert "<li>2026년 11월 11일 비공개 테스트 신청" in text and "안드로이드 공유 화면의 앱 버튼에 관한 사항을 추가하고" in text
    assert f'수정하였습니다(제3조, 제8조). 이전 방침: <a href="{old}">{old}</a>' in text
    # 11/15 판(지금 다 열기, 법무 11/15 오전): 그 판의 줄, 11/20 판(테스트용 구글 그룹)은 시행하지 않고 갈음, 새 기능은 켤 때 알리고 바로 시행
    assert "<li>2026년 11월 15일 로그인(계정 및 친구)에 관한 사항을 추가하고, 베타 테스터 닉네임, 기기에만 저장하는 정보(학과, 학번, 수강한 과목, 성적)" in text
    old = "https://archi142857.github.io/tt-wizard/privacy/2026-11-15/"
    assert f"11월 13일에 공지한 11월 20일 방침(테스트용 구글 그룹)은 그룹을 개설하지 않아 시행하지 않고 11월 15일 방침으로 갈음하였습니다. 이전 방침: <a href=\"{old}\">{old}</a>" in text
    # 11/30 판(update145, 사용자 11/23 '앞당겨', 법무 11/23. 문체는 update149): 그 판의 줄과 이전 방침
    assert "<li>2026년 11월 30일 계정 번호, 앱 내 닉네임 신고, 친구에게 공개되는 시간표 테마에 관한 사항을 명시하고, 학교 계정 표시가 항상 표시되도록 변경하였습니다." in text
    old = "https://archi142857.github.io/tt-wizard/privacy/2026-11-30/"
    assert f'아울러 방침 전체의 조문 체계와 표현을 정비하였습니다(내용은 같습니다). 이전 방침: <a href="{old}">{old}</a>' in text
    # 12/10 판(update173, 사용자 12/3 '오늘', 법무 12/3): 그 판의 줄과 이전 방침
    assert ("<li>2026년 12월 10일 로그인한 이용자의 졸업 요건 정보를 서버에도 저장하여 기기 간에 동기화할 수 있도록 변경하고, 친구에게 붙인 이름, 가입 확인 절차 및 기록, "
            "가입을 마치지 않은 계정의 삭제에 관한 사항을 추가하였습니다") in text
    old = "https://archi142857.github.io/tt-wizard/privacy/2026-12-10/"
    assert f'안드로이드 앱의 업데이트 안내 방식 및 자료 수신에 관한 사항을 변경하였습니다(제12조). 이전 방침: <a href="{old}">{old}</a>' in text
    # 12/15 판(update182, 문서와 라이팅과 법무 12/15, 공유 폴더 2-4절): 그 판의 줄과 이전 방침
    old = "https://archi142857.github.io/tt-wizard/privacy/2026-12-15/"
    assert (f"<li>2026년 12월 15일 정보 화면의 ‘의견 보내기’와 졸업 요건의 ‘출처 알려 주기’에서 GitHub 계정 없이 글을 보낼 수 있도록 변경하고, "
            "보낸 글의 보유, 위탁 및 국외 이전에 관한 사항을 추가하였습니다(제1조~제5조, 제7조~제9조, 제11조, 제12조, 제14조, 제15조). "
            f'이전 방침: <a href="{old}">{old}</a>') in text
    # 12/24 판(update191, 194): 그 판의 줄과 이전 방침
    old = "https://archi142857.github.io/tt-wizard/privacy/2026-12-24/"
    assert "<li>2026년 12월 24일 로드맵 이미지에 관한 사항을 추가하고(제1조, 제13조), " in text
    assert f'실제에 맞게 수정하였습니다(제3조, 제4조, 제8조). 이전 방침: <a href="{old}">{old}</a>' in text
    # 12/31 판(update217, 공유 폴더 2-7절): 이 판의 줄
    assert f"<li>{lp.REVISED} iOS 앱의 출시에 따라 앱을 배포하는 업체에 Apple을 추가하고(제7조, 제8조, 제14조), " in text
    # 시행일까지는 앞 판이 적용된다(문서 12/15): 그동안 이 주소로 오는 이용자가 지금 적용되는 판을 찾을 수 있게
    # 시작하는 날이 이 판의 시행일과 다른 다섯은 날을 적는다(update262, 278, 286, 법무 12/26~28): 아이폰 앱(12/26 에 열었다), 의견 보내기의 이미지, 친구 초대 링크, Google Play 리뷰, 졸업 요건 정보의 두 값
    ios, images, reviews = "2026년 12월 26일", *opened()
    assert (f'<p>2026년 12월 30일까지는 2026년 12월 24일에 시행한 방침(<a href="{old}">{old}</a>)이 적용됩니다. '
            f"다만, 이 방침 중 iOS 앱에 관한 내용은 iOS 앱을 출시한 {ios}부터, ‘의견 보내기’의 이미지 등에 관한 내용은 {images}부터, "
            f"친구 초대 링크에 관한 내용은 {INVITES}부터, Google Play 리뷰 등에 관한 내용은 {reviews}부터, 교과인증과정 등에 관한 내용은 {GRADS}부터 적용됩니다(제17조 제2항).</p>") in text
    rows = [r.split("</li>")[0].split("\n")[0] for r in text.split("<h2>제17조(")[1].split("<li>")[1:]]
    hits = [[r for r in rows if r.startswith(f"{day} {word}")] for day, word in (("2026년 12월 24일", ""), (images, "‘의견 보내기’"), (INVITES, "초대 링크"), (lp.REVISED, ""), (reviews, ""), (GRADS, ""))]
    assert [len(h) for h in hits] == [1] * 6 and [rows.index(h[0]) for h in hits] == sorted(rows.index(h[0]) for h in hits)  # 날짜 차례
    shot, revised, review = hits[1][0], hits[3][0], hits[4][0]
    assert revised.endswith(f"명시하였습니다. 이 가운데 iOS 앱에 관한 내용은 iOS 앱을 출시한 {ios}부터 적용하였습니다.")
    assert shot.startswith(f"{images} ‘의견 보내기’에 이미지를 첨부할 수 있도록 변경하고, ") and review.startswith(f"{reviews} 이용자가 Google Play에 작성한 리뷰의 처리에 관한 사항을 추가하였습니다(")
    # 졸업 요건 정보의 두 값(update286, 287): 서버에 두는 항목을 적은 두 곳, 이용 목적, 로드맵 이미지에 담는 것과 바뀐 기록이 같이 있다
    assert hits[5][0].startswith(f"{GRADS} 졸업 요건 정보의 항목으로 전공 학점에 포함하거나 제외한 과목 및 선택한 교과인증과정을 추가하고, ")
    assert hits[5][0].endswith(f"(제1조). {TESTERS}")
    assert text.count("선택한 교과인증과정, 대학원 과목의 졸업 학점 포함 여부, 전공 학점에 포함하거나 제외한 과목(해당 전공, 학기, 과목 번호), ") == 2
    assert text.count("졸업 요건 확인 및 평점 계산 목적으로만 이용하고") == 1 and text.count("학기별 학점 합계와 선택한 교과인증과정만 포함합니다") == 1 and "자리(교양, 전공, 교과인증과정, 일반선택)" in text
    assert "다만, 새로운 기능을 켜는 이용자에게만 적용되는 내용은 해당 기능을 켜는 화면에 이 방침의 링크를 두어 알리고 즉시 시행합니다." in text
    assert "2026년 11월 20일" not in text
    # 공유 카드가 앱에 들어가서(프론트엔드 ui100a, update83) 제1조④ 줄이 이 판에 있다
    assert "<li>공유 화면의 앱 버튼(안드로이드): 공유 화면에 카카오톡, 인스타그램, 문자 버튼과" in text
    for site in lp.SITES:
        assert f'href="https://{site}"' in text
    assert 'href="mailto:privacy@github.com"' in text and 'href="https://support.google.com/policies?p=privpol_privts"' in text


def test_next_version_lines():
    """12/10 판(update173, 공유 폴더 2-4절, 법무 12/3 '그 글로 올려'): 라이팅 12/3 두 곳(제14조 정리 작업 줄을 두 문장으로, 제2조① '그 이용약관의 시행일')과
    update172 끔 표시를 전제로 한 문장, 졸업 요건 정보 줄, 친구에게 붙인 이름, 가입 확인 기록, GitHub Actions"""
    text = (ROOT / "web" / "privacy" / "index.html").read_text(encoding="utf-8")
    for words in ("가입을 마치지 않은 계정의 정리(제7조)는 로그인 계정을 조회하거나 삭제하고 서버 자료가 있는지 확인하는 권한만 가진 별도의 서비스 계정으로 실행합니다. "
                  "이 계정에는 비밀 키가 없으며, 이 서비스의 코드 저장소에서 실행되는 작업에서만 사용할 수 있습니다.",
                  "가입 확인 기록은 이용자가 이용약관에 동의하였는지와 그 이용약관의 시행일을 확인하는 데에만 이용합니다.",
                  "이용자는 기기마다 동기화를 끌 수 있으며, 끌 때 서버에 저장된 정보를 삭제할 수 있습니다. 삭제하면 다른 기기의 동기화도 꺼집니다.",
                  "친구에게 붙인 이름: 이용자가 친구에게 따로 붙인 이름(12자 이내) 및 이름을 붙일 때의 친구 닉네임.",
                  "가입 확인 기록(동의한 이용약관의 시행일 및 동의 시각)", "자동 작업의 실행(GitHub Actions)",
                  "로드맵 설정(졸업 목표 학기, 학기당 최대 학점, 다른 학기로 옮긴 과목, 다른 과목으로 변경하거나 직접 선택한 과목)은 기기에만 저장합니다."):  # 옮긴 과목은 12/24 판(update194), 변경하거나 선택한 과목은 12/31 판
        assert text.count(words) == 1, words
    assert "동의한 이용약관의 시행일을 확인하는" not in text and "비밀 키 없이" not in text


def test_direct_feedback_version_lines():
    """12/15 판(update182, 공유 폴더 2-4절, 라이팅과 법무 12/15): 앱에서 바로 의견 보내기와 출처 알려 주기(로그인 없이 Firestore 로, 한 시간마다 비공개 저장소로
    옮기고 바로 삭제, 늦어도 7일, 저장소에서는 1년). 의견 보내기는 이 판 시행일에 켠다(법무 12/14). 문의 페이지와 계정 삭제 안내도 같은 날 사실대로(법무 12/3)"""
    text = (ROOT / "web" / "privacy" / "index.html").read_text(encoding="utf-8")
    for words in ("‘의견 보내기’로 보낸 글: 종류(버그 제보, 기능 제안, 출처 알려 주기, 요건 출처), 제목, 내용, 첨부한 이미지(위치 정보, 촬영 정보 및 파일 이름은 포함하지 않습니다), 앱 정보(앱 버전, 운영체제, 앱과 웹의 구분, 보고 있던 학기) 및 받은 시각.",  # 이미지는 update262
                  "‘의견 보내기’로 보낸 글: 개발자의 비공개 GitHub 저장소로 옮기는 즉시 서버(Cloud Firestore)에서 삭제하며, 옮기지 못한 글도 받은 날부터 7일 이내에 삭제합니다. "
                  "비공개 저장소로 옮긴 글은 처리 완료 후 1년간 보유합니다.",
                  "다만, ‘의견 보내기’로 보낸 글은 개발자가 보유하므로 제2항에 따라 열람 또는 삭제를 요청하시기 바랍니다.",
                  "로그인하지 않은 경우에는 ‘의견 보내기’ 또는 ‘출처 알려 주기’로 글을 보낼 때에만 Firebase의 프로그램을 내려받아 접속합니다.",
                  "<li>의견 보내기: 정보 화면의 ‘의견 보내기’에서 ‘보내기’를 누르면", "<li>출처 알려 주기: 졸업 요건의 ‘출처 알려 주기’로 작성한 글(공개 문서의 주소와 내용)은",
                  "<li>GitHub 화면으로 여는 경우: 바로 보내는 기능이 없는 버전의 앱과 웹에서는",
                  "‘의견 보내기’에서 종류를 ‘요건 출처’로 선택하여 보낸 글(학과, 이용자가 입력한 공개 문서의 주소와 내용)을 포함합니다(이하 같습니다)."):  # 12/31 판(update217)
        assert text.count(words) == 1, words
    assert "로그인을 선택한 경우에만 Google" not in text  # 12/10 판까지의 글
    acc = (ROOT / "web" / "js" / "account.js").read_text(encoding="utf-8")
    assert 'export const FEEDBACK_FROM = "2026-12-15";' in acc and "시행일: 2026년 12월 15일</p>" in (ROOT / "web" / "privacy" / "2026-12-15" / "index.html").read_text(encoding="utf-8")
    support = (ROOT / "web" / "support" / "index.html").read_text(encoding="utf-8")
    assert ("<p>앱 또는 웹의 정보 화면에서 ‘의견 보내기’를 이용해 주시기 바랍니다. GitHub 계정 없이 보낼 수 있습니다. 보낸 글은 개발자만 확인하며, 답변은 드릴 수 없습니다. "
            "답변이 필요한 문의는 아래 이메일로 보내 주시기 바랍니다.</p>") in support and "0.12.5 이하" not in support  # 깔린 앱이 다 0.12.6 이상이라 옛 길의 문장을 뺐다(문서 12/17)
    assert "양식을 선택하여 작성할 수도 있습니다." in support and "같은 양식이 열립니다" not in support and "답변이 필요한 문의와 개인정보에 관한 요청" in support
    page = (ROOT / "web" / "delete-account" / "index.html").read_text(encoding="utf-8")
    assert "로그인하지 않고 이용한 경우 ‘의견 보내기’로 보낸 글과 이미지, ‘출처 알려 주기’로 보낸 글, Google Play에 작성한 리뷰 외에는 서버에 저장된 자료가 없습니다." in page
    assert "<li>‘의견 보내기’로 보낸 글과 이미지, ‘출처 알려 주기’로 보낸 글은 계정과 연결되지 않으므로 계정을 삭제하더라도 함께 삭제되지 않습니다. 처리 완료 후 1년간 보관합니다." in page


def test_roadmap_image_and_friend_copy_version_lines():
    """12/24 판(update191, 공유 폴더 2-5절, 라이팅과 법무 12/15): 로드맵 이미지, PC 에 둔 편람 원본, 친구에게 보이기에 남는 값. 제17조① 단서에 들지 않아 7일 전에 올린다"""
    text = (ROOT / "web" / "privacy" / "index.html").read_text(encoding="utf-8")
    for words in ("공개 저장소, 앱 자료 및 개발자의 PC에 보관하는 수강편람 원본에서 삭제하며",
                  "해당 시간표의 고유 번호, 학기, 삭제한 시각, ‘친구에게 보이기’ 설정 및 그 변경 시각은 계정 삭제 시까지 보유합니다.",
                  "학기별 대표 시간표의 과목명, 과목 번호, 분반, 시간, 강의실, 색상과 이용자가 직접 추가한 일정의 이름 및 시간이 공개됩니다.",
                  "<li>로드맵 이미지: 로드맵을 이미지로 공유하거나 저장한 파일(PNG)에는",
                  "졸업 목표 학기까지 졸업 요건을 모두 채우지 못하는 경우 등에는 그 안내도 표시됩니다.",  # 여기부터 update194: 맞지 않는 학기로 옮긴 과목의 경고, 앱의 권한
                  "안드로이드의 인터넷, 네트워크 연결 상태 확인, 진동 및 ‘시작할 때 실행’ 권한은 설치 시 부여되는 일반 권한으로서 별도로 요청하지 않습니다.",
                  "로드맵 설정 항목에 다른 학기로 옮긴 과목을 추가하고(제1조), 안드로이드의 일반 권한에 네트워크 연결 상태 확인을 추가하였습니다(제13조). 아울러 수강편람을"):
        assert text.count(words) == 1, words
    support = (ROOT / "web" / "support" / "index.html").read_text(encoding="utf-8")
    assert "수집하며, 보통 1일 1~4회 다시 수집합니다." in text and "자료를 갱신할 때마다(보통 1일 1~4회)" in text and "보통 1일 1~4회 수집하므로" in support
    assert "1일 2~4회" not in text + support  # GitHub 예약이 늦거나 빠져 하루 한 번인 날이 있다(법무 12/15)
    assert "친구에게 숨기기" not in text  # 화면에 없는 이름(12/15 판까지)


def test_admin_list_version_lines():
    """12/24 판의 관리자 글(update191, 공유 폴더 2-5절 열네 곳, 라이팅과 법무 12/15): 개발자가 관리자 화면에서 이용자 목록을 보는 일과 관리자 권한의 사용 기록(1년).
    목록과 기록은 이 판이 시행되는 날부터 켠다(그 전에는 12/15 판이 적용된다). 지난 학기 자료의 범위도 사실대로 고쳤다"""
    text = (ROOT / "web" / "privacy" / "index.html").read_text(encoding="utf-8")
    for words in ("로그인 계정을 만든 시각 및 마지막 로그인 시각, 학교 계정(snu.ac.kr) 여부,",
                  "다만, 닉네임, 계정 번호 및 학교 계정 표시는 개발자가 이용자 목록을 확인하여 계정을 관리하고, 이용자의 요청을 처리하고, 이용약관 위반에 대하여 조치하는 데에도 이용합니다.",
                  "<li>관리자 권한의 사용 기록: 「개인정보 보호법」 제29조에 따른 접속기록 보관 의무를 준수하기 위하여 처리합니다(제2호).",
                  "<li>관리자 권한의 사용 기록(제14조): 「개인정보 보호법」 제29조에 따라 보관하는 접속기록으로서, 기록한 날부터 1년간 보유합니다.",
                  "(계정 번호, 닉네임 신고 및 관리자 권한의 사용 기록은 제4조에 따라 보관합니다)",
                  "<li>이용자 목록(닉네임, 계정 번호, 학교 계정 표시, 이용 제한 기록)을 확인하고, 계정 번호를 변경하고, 신고를 처리하고,",  # 이용 제한은 12/31 판(update217)
                  "관리자 권한의 사용 기록(사용한 계정, 일시, 기기, 대상 이용자의 계정 번호, 처리한 내용 및 이용 제한의 사유)은 1년간 보관하며, 앱과 웹에서 수정하거나 삭제할 수 없도록 합니다.",
                  "개발자가 관리자 권한으로 이용자 목록을 확인할 수 있도록 변경하고, 관리자 권한의 사용 기록에 관한 사항을 추가하였습니다(제2조, 제4조, 제5조, 제7조, 제8조, 제14조).",
                  "지난 학기 자료(2013년 1학기부터)도 함께 보유합니다."):
        assert text.count(words) == 1, words
    assert "지난 학기 자료(2021년 1학기부터)" not in text
    before = (ROOT / "web" / "privacy" / "2026-12-15" / "index.html").read_text(encoding="utf-8")
    assert "이용자 목록" not in before and "관리자 권한의 사용 기록" not in before
    page = (ROOT / "web" / "delete-account" / "index.html").read_text(encoding="utf-8")  # 시행일이 없는 페이지라 같이 올린다
    assert page.count("<li>개발자가 관리자 권한을 사용한 기록(대상 이용자의 계정 번호, 일시, 처리한 내용 및 이용 제한의 사유)은 기록한 날부터 1년간 보관합니다(개인정보 처리방침 제4조).") == 1


def test_ios_and_restriction_version_lines():
    """12/31 판(update217, 공유 폴더 2-7절과 4-2절, 문서와 라이팅과 법무 12/17): iOS 앱(Apple 배포와 로그인, 위젯, 알림)과 이용 제한을 더하고 비공개 테스트 항목을 뺐다.
    이용 제한은 이 판이 시행되는 날부터 켠다(account.js RESTRICT_FROM. 규칙과 같은 날인지는 test_account.py). 이용약관도 같은 날 바뀐다"""
    text = (ROOT / "web" / "privacy" / "index.html").read_text(encoding="utf-8")
    for words in ("Apple 계정", "Apple이 부여한 이용자 식별 번호", "이용 제한 기록", "임시 닉네임", "이의"):
        assert words in text, words
    body = text[:text.index("<h2>제17조(")]  # 제17조의 바뀐 기록에는 남는다
    for gone in ("테스트 참가 신청", "테스트 채팅방", "Google Play 테스트 의견"):  # 비공개 테스트가 끝났다(사용자 12/16 '그만 받기')
        assert gone not in body, gone
    before = (ROOT / "web" / "privacy" / "2026-12-24" / "index.html").read_text(encoding="utf-8")
    assert "Apple 계정" not in before and "이용 제한 기록" not in before
    assert text.count("서버에 저장한 시각(제1조), 로드맵에서 변경하거나 선택한 과목(제1조), 로그아웃한 후에도") == 1 and "직접 선택한 과목" not in before  # 라이팅과 법무 12/23
    terms = (ROOT / "web" / "terms" / "index.html").read_text(encoding="utf-8")
    assert "닉네임을 임시 닉네임으로 변경하는 등 해당 정보가 표시되지 않도록 조치할 수 있으며" in terms and "이 경우 개발자는 그 사유와 이의 제기 방법을 이용자에게 알립니다." in terms
    acc = (ROOT / "web" / "js" / "account.js").read_text(encoding="utf-8")
    day = re.search(r'export const RESTRICT_FROM = "(\d{4})-(\d{2})-(\d{2})";', acc).groups()
    assert lp.REVISED == lp.TERMS_REVISED == "{}년 {}월 {}일".format(*(int(x) for x in day))
    policy = json.loads((ROOT / "data" / "policy.json").read_text(encoding="utf-8"))
    assert policy["next"] == "-".join(day) and policy["docs"] == ["privacy", "terms"]  # 이용약관이 불리하게 바뀌어 앱에서도 7일 전에 알린다(법무 12/17)


def test_feedback_lines_wait_for_app(monkeypatch):
    """【앱에 들어간 뒤에 넣음】: 그 기능이 앱에 없으면 줄·문장을 빼고, 들어간 판에서는 표시 없이 넣는다. 기능은 글에 든 낱말로 찾는다
    (의견 보내기 줄과 문장은 12/15 판부터 표시 없이 늘 있다, update182. 그래서 여기서는 글을 넣어 본다).
    【Tachyon 처리방침이 올라간 뒤에 넣음】: 'Tachyon으로 보내기'를 켠 판(TACHYON_IN_APP)에서만 제1조④ 줄을 넣는다(update116, 지금은 꺼짐)"""
    words = "<li>Tachyon으로 보내기: 공유 화면에서"
    monkeypatch.setattr(lp, "TACHYON_IN_APP", False)
    assert words not in lp.page("privacy")
    monkeypatch.setattr(lp, "TACHYON_IN_APP", True)
    later = lp.page("privacy")
    assert words in later and "【" not in later
    src = "앞 문장. 【앱에 들어간 뒤에 넣음: ‘의견 보내기’ 문장.】\n- ‘의견 보내기’ 줄 【앱에 들어간 뒤에 넣음】\n- 다른 줄"
    monkeypatch.setattr(lp, "FEEDBACK_IN_APP", False)
    assert lp.resolve(src) == "앞 문장.\n- 다른 줄"
    monkeypatch.setattr(lp, "FEEDBACK_IN_APP", True)
    assert lp.resolve(src) == "앞 문장. ‘의견 보내기’ 문장.\n- ‘의견 보내기’ 줄\n- 다른 줄"
    monkeypatch.undo()
    assert not lp.TACHYON_IN_APP and "Tachyon으로 보내기:" not in (ROOT / "web" / "privacy" / "index.html").read_text(encoding="utf-8")
    with pytest.raises(SystemExit):
        lp.later_on("어느 기능인지 모르는 줄 【앱에 들어간 뒤에 넣음】")


def test_old_version_stays_as_published():
    """이전 판(17절 '이전 판도 볼 수 있게 둡니다'): 올렸던 글을 풀어 둔 채로 둔다. 【】 는 마지막 이전 판의 '…전날까지' 하나(지금 판 시행일)뿐이고
    그 앞 이전 판은 다음 판 시행일로 굳혔다(update99). 판마다 그때 들어 있던 줄이 있고, 최신 방침으로 가는 링크가 있다"""
    for name, effective, until, ending in (("2026-11-01", "2026년 11월 1일", "2026년 11월 11일", "전날까지예요"),
                                           ("2026-11-11", "2026년 11월 11일", "2026년 11월 15일", "전날까지입니다"),
                                           ("2026-11-15", "2026년 11월 15일", "2026년 11월 30일", "전날까지입니다"),
                                           ("2026-11-30", "2026년 11월 30일", "2026년 12월 10일", "전날까지입니다"),
                                           ("2026-12-10", "2026년 12월 10일", "2026년 12월 15일", "전날까지입니다"),
                                           ("2026-12-15", "2026년 12월 15일", "2026년 12월 24일", "전날까지입니다"),
                                           ("2026-12-24", "2026년 12월 24일", lp.REVISED, "전날까지입니다")):
        src = re.sub(r"<!--.*?-->", "", (ROOT / "docs" / "legal" / f"privacy-{name}.md").read_text(encoding="utf-8"), flags=re.S)
        assert re.findall(r"【[^】]*】", src) == (["【이 판 시행일】"] if name == "2026-12-24" else []), name
        text = (ROOT / "web" / "privacy" / name / "index.html").read_text(encoding="utf-8")
        assert f'<p class="date">시행일: {effective}</p>' in text and f"이 방침의 적용 기간은 {effective}부터 {until} {ending}." in text
        assert '<a href="../../privacy/">최신 개인정보 처리방침</a>' in text
        if name == "2026-12-24":  # 12/24 판(update191, 194): 로드맵 이미지, 관리자 화면의 회원 명단. iOS 앱과 이용 제한은 다음 판에
            assert "로드맵 이미지" in text and "수강편람 원본" in text and "이용자 목록" in text and "Apple 로그인" not in text and "12월 23일까지는" not in text
            continue
        if name == "2026-12-15":  # 의견 보내기 판(update182): 올린 날 시행, 의견 보내기 내용만
            assert "비공개 GitHub 저장소" in text and "로드맵 이미지" not in text and "수강편람 원본" not in text and "친구에게 숨기기" in text
            continue
        if name == "2026-12-10":  # 12/10 판(update173): 졸업 요건 정보 동기화, 친구에게 붙인 이름. 의견 보내기는 GitHub 화면으로
            assert "졸업 요건 정보: 학과 및 학번" in text and "친구에게 붙인 이름: 이용자가 친구에게 따로 붙인 이름(12자 이내)" in text
            assert "입력된 GitHub 새 이슈 화면을 브라우저로 엽니다" in text and "비공개 GitHub 저장소" not in text and "로드맵 이미지" not in text
            continue
        if name == "2026-11-30":  # 11/30 판(update145, 문체 update149): 조 체계, 닉네임 신고, 의견 보내기는 정보 화면
            assert "<h2>제17조(개인정보 처리방침의 변경)</h2>" in text and "닉네임 신고: 처리 완료 후 1년간 보유합니다." in text
            assert "정보 화면의 ‘의견 보내기’는" in text and "교수 성명, 출발 및 도착 지점, 학과, 학번, 성적은 전송하지 않습니다." in text
            assert "졸업 요건 정보" not in text and "친구에게 붙인 이름" not in text
            continue
        assert "정보 탭의 ‘의견 보내기’는" in text and ("구글 그룹" in text) == (name == "2026-11-15")  # 11/15 판은 17절 갈음 줄에만
        assert ("구글 설문지" in text) == (name != "2026-11-01")
        assert ("로그인(계정과 친구)" in text) == (name == "2026-11-15") and "닉네임 신고" not in text
    # 이용 규칙도 11/15 판을 이전 판으로(새 판 9절 '이전 판', 문서 11/23). 신고는 그때 메일이었다
    src = re.sub(r"<!--.*?-->", "", (ROOT / "docs" / "legal" / "terms-2026-11-15.md").read_text(encoding="utf-8"), flags=re.S)
    assert re.findall(r"【[^】]*】", src) == []  # '…전날까지'는 11/30 판 시행일로 굳혔다(update173)
    text = (ROOT / "web" / "terms" / "2026-11-15" / "index.html").read_text(encoding="utf-8")
    assert '<p class="date">시행일: 2026년 11월 15일</p>' in text and "이 규칙의 적용 기간은 2026년 11월 15일부터 2026년 11월 30일 전날까지입니다." in text
    assert "규칙에 어긋나는 닉네임은 메일로 신고할 수 있습니다(5절)" in text and '<a href="../../terms/">최신 이용약관</a>' in text
    assert "<h1>TT Wizard 이용 규칙</h1>" in text  # 이전 판은 그때 이름 그대로(update149)
    # 이용약관 11/30 판(update173 에 이전 판으로): 그때 글 그대로, '…전날까지'는 12/10 판 시행일로 굳혔다(update217)
    src = re.sub(r"<!--.*?-->", "", (ROOT / "docs" / "legal" / "terms-2026-11-30.md").read_text(encoding="utf-8"), flags=re.S)
    assert re.findall(r"【[^】]*】", src) == []
    text = (ROOT / "web" / "terms" / "2026-11-30" / "index.html").read_text(encoding="utf-8")
    assert '<p class="date">시행일: 2026년 11월 30일</p>' in text and "이 약관의 적용 기간은 2026년 11월 30일부터 2026년 12월 10일 전날까지입니다." in text
    assert "<h1>TT Wizard 이용약관</h1>" in text and "① 이 약관은 서비스에 적용되며, 로그인 시 이용자의 동의를 받습니다." in text
    assert "① 이 약관은 2026년 11월 30일부터 시행합니다." in text and '<a href="../../terms/">최신 이용약관</a>' in text and text.count("<strong>") == 3
    # 12/10 판(update217 에 이전 판으로)
    src = re.sub(r"<!--.*?-->", "", (ROOT / "docs" / "legal" / "terms-2026-12-10.md").read_text(encoding="utf-8"), flags=re.S)
    assert re.findall(r"【[^】]*】", src) == ["【이 판 시행일】"]
    text = (ROOT / "web" / "terms" / "2026-12-10" / "index.html").read_text(encoding="utf-8")
    assert '<p class="date">시행일: 2026년 12월 10일</p>' in text and f"이 약관의 적용 기간은 2026년 12월 10일부터 {lp.TERMS_REVISED} 전날까지입니다." in text
    assert "① 이 약관은 2026년 12월 10일부터 시행합니다." in text and "가입할 때 이 약관에 대한 동의를 받습니다." in text and "Apple 계정" not in text and text.count("<strong>") == 3


def test_login_version_lines():
    """11/15 판(문서 2-1절, 법무 11/15 오전)에서 더한 로그인(계정과 친구) 줄이 지금 판(제1조~제15조)에 다 있다(update149 문체).
    Google 계정 이름·사진 주소는 Firebase 인증에 남는다. 테스트용 구글 그룹은 열지 않아 제17조 갈음 줄에만.
    법무 11/15 낮에 더한 것(서울 저장의 범위, 이름·사진 주소는 화면에 안 씀, 로그인 중계 페이지)과 백엔드 사실(180일은 서버 자료도, 닉네임#번호가 보이는 사람)"""
    text = (ROOT / "web" / "privacy" / "index.html").read_text(encoding="utf-8")
    for words in ("로그인은 선택 사항입니다. 로그인하지 않은 경우 이용자가 서비스에 입력한 과목, 시간표, 메모는 이용자의 기기에만 저장되고 개발자에게 전송되지 않습니다.",
                  "② 로그인한 이용자에 대하여 서버에 저장하는 정보(계정 및 친구 기능)는 다음과 같습니다. 로그인은 선택 사항입니다.",
                  "로그인한 계정의 고유 번호(uid), 로그인 계정을 만든 시각 및 마지막 로그인 시각, 학교 계정(snu.ac.kr) 여부, 가입 확인 기록(동의한 이용약관의 시행일 및 동의 시각).",
                  "<li>Google 계정: 이메일 주소, 로그인 서비스가 함께 보관하는 계정 이름 및 프로필 사진 주소(앱 화면에는 사용하지 않으며, iOS 앱에서 로그인할 때에는 새로 받지 않습니다)",
                  "<li>Apple 계정(iOS 앱): Apple이 부여한 이용자 식별 번호(이름과 이메일 주소는 받지 않습니다)",  # 12/31 판(update217)
                  "교수 성명과 출발 및 도착 지점은 전송하지 않습니다. 시간표를 삭제하면 서버의 사본도 삭제합니다.",  # 12/10 판: 학과, 학번, 성적은 졸업 요건 정보 줄로. 12/24 판: 지운 시간표
                  "‘친구에게 보이는 내 시간표’에서 숨긴 과목과 일정은 이름과 강의실 없이 시간만 회색 칸으로 표시됩니다",
                  "(「개인정보 보호법」 제15조 제1항 제4호)", "Google LLC의 Firebase Authentication(미국.",
                  "Google 계정의 이메일 주소, 이름 및 프로필 사진 주소, Apple이 부여한 이용자 식별 번호, 로그인 계정을 만든 시각 및 마지막 로그인 시각, 계정 번호 및 닉네임#번호(자료의 식별명), "
                  "접속 기록(IP 주소, 기기 및 브라우저 정보)",
                  "(Google Cloud Firestore)은 서울(asia-northeast3)에 저장합니다. 다만, 자료의 식별명으로 사용하는 고유 번호(uid), 계정 번호 및 닉네임#번호와 서비스 운영 기록은 Google이 국외에서",
                  "해당 닉네임#번호로 이용자를 검색하는 로그인 이용자에게도 공개됩니다", "삭제된 계정과 서버 자료가 Google(Firebase)의 운영 및 백업 시스템에서",
                  "로그인 화면과 로그인 중계 페이지(tt-wizard.firebaseapp.com)는 Google(Firebase)이 제공하며",
                  "정보 화면 상단에서 ‘계정 삭제’(또는 ‘계정’ → ‘계정 삭제’)를 누르고 확인 창에서 ‘삭제’를 누르면",
                  "최대 180일이 걸릴 수 있으며", "앱과 웹은 쿠키를 사용하지 않으며 분석 도구도 사용하지 않습니다", "해당 화면의 쿠키에는 Google의 개인정보 처리방침이 적용됩니다. iOS 앱의 Apple 로그인 화면은 Apple이 제공하며,",
                  "로그인은 만 14세 이상만 할 수 있으며(처음 로그인하여 가입할 때 확인합니다)"):
        assert text.count(words) == 1, words
    delete = "https://archi142857.github.io/tt-wizard/delete-account/"
    assert f'계정 삭제 안내(<a href="{delete}">{delete}</a>)에 따라 이메일로 요청하시기 바랍니다' in text
    assert text.count("테스트용 구글 그룹") == 1 and "백엔드" not in text and "【" not in text


def test_report_version_lines():
    """11/30 판(공유 폴더 2-1절, 법무 11/17·11/23, update145. 문체는 update149): 계정 번호, 앱 안 닉네임 신고(항목·쓰임·1년·알리지 않음), 학교 계정 늘 보이기,
    시간표 테마, 수강한 과목과 졸업 요건 표시, 업데이트 확인, 관리자 권한(한 시간에 열 번 — 넣어 본 값은 섞은 h 의 sha256 이라 맨 비밀번호가 아니다)"""
    text = (ROOT / "web" / "privacy" / "index.html").read_text(encoding="utf-8")
    for words in ("닉네임 및 계정 번호(6자리이며 닉네임을 변경하여도 유지됩니다)",
                  "닉네임 신고: 신고인 및 피신고인의 고유 번호(uid), 신고된 닉네임 및 계정 번호, 선택한 신고 사유, 추가로 작성한 내용(작성한 경우), 신고 일시",
                  "닉네임 신고는 이용약관에 위반되는 닉네임 및 친구 요청의 확인과 조치에만 이용합니다.",
                  "닉네임 신고: 처리 완료 후 1년간 보유합니다. 신고인 또는 피신고인이 계정을 삭제하더라도 해당 기간 동안 보유합니다.",
                  "피신고인에게는 신고인이 누구인지 알리지 않습니다.",
                  "수강한 과목 및 졸업 요건 표시: 졸업 요건 미리 보기를 이용하는 경우",
                  "업데이트 확인(안드로이드 앱): 앱을 실행하거나 다시 열 때 기기의 Play 스토어 앱에 새 버전이 있는지 확인하며",
                  "관리자 비밀번호는 1시간에 10회까지만 입력할 수 있습니다."):
        assert text.count(words) == 1, words
    assert "App Check" not in text and "Tachyon으로 보내기:" not in text  # 이 판에 넣지 않은 것(사용자 11/23, Tachyon 처리방침 전)


def test_the_nickname_survey_is_over():
    """법무 ⑪(12/28): 비공개 테스트의 설문 응답을 지웠다. 베타 테스터 닉네임은 어떻게 받았는지만 적고, 설문을 받는 일과 확인용 이메일 주소는 바뀐 기록 말고는 남지 않는다"""
    text = (ROOT / "web" / "privacy" / "index.html").read_text(encoding="utf-8")
    now = text[:text.index("<h2>제17조(")]
    assert "<li>베타 테스터 닉네임: 비공개 테스트에 참여한 이용자 중 희망자가 테스트 종료 시 구글 설문지로 제출한 닉네임\n</li>" in now
    assert "베타 테스터 닉네임은 테스트 종료 시 구글 설문지로 받았습니다.\n</li>" in now and now.count("구글 설문지") == 2
    assert not any(w in now for w in ("닉네임 설문", "설문 응답", "확인용")) and "<li>베타 테스터 닉네임: 앱과 웹의 정보 화면에 표시되는 동안 보유합니다.\n</li>" in now
    assert "원하지 않는 경우 삭제를 요청하면 됩니다(제9조). 이 경우 정보 화면에 닉네임이 표시되지 않습니다." in now
    easy = (ROOT / "web" / "privacy" / "easy" / "index.html").read_text(encoding="utf-8")
    assert "설문" not in easy and "<li><b>Google</b>: 로그인, 정보 저장, 이메일, 앱 배포\n</li>" in easy


def test_lawful_basis_and_bold_terms():
    """update147(문서 11/23, 법무 11/23 셋)·update149(라이팅 문체): 11/30 판에 뜻을 또렷하게 한 줄과 처리의 법적 근거(개인정보 보호법 제22조③: 동의 없이 처리하는 것과
    근거를 나눠 공개, 제2조②), 제9조⑥⑦, 제17조 11/30 줄. 이용약관의 중요한 조항 셋(이용 제한·서비스 종료·책임 제한)은 굵게(약관법 제3조, 법무 11/23). 시행일은 11/30 그대로"""
    text = (ROOT / "web" / "privacy" / "index.html").read_text(encoding="utf-8")
    basis = text[text.index("<p>② 개인정보 처리의 법적 근거(「개인정보 보호법」 제15조 제1항)는 다음과 같습니다.</p>"):text.index("<h2>제3조(")]
    assert "<li>정보주체의 동의를 받아 처리하는 개인정보(제1호): 베타 테스터 닉네임\n</li>" in basis  # 비공개 테스트 참가 신청은 12/31 판에서 뺐다(update217)
    assert basis.count("(제4호)") == 3 and basis.count("(제6호)") == 3  # 로그인·문의·의견 보내기는 제4호(테스트 운영은 12/31 판에서 뺐다), 편람에 공개된 정보·건네받은 측정 기록·Google Play 리뷰는 제6호
    for words in ("이는 이용자가 로그인하여 요청한 서비스를 제공하고 이용약관에 따라 서비스를 운영하기 위한 처리입니다(「개인정보 보호법」 제15조 제1항 제4호).",
                  "가입 확인 기록, 시간표 사본, 졸업 요건 정보, 닉네임, 친구 목록, 친구에게 붙인 이름은 이용자가 앱에서 전송한 것이고, 닉네임 신고는 신고인이 앱에서 전송한 것이며, "
                  "이용 제한 기록은 개발자가 이용을 제한할 때 작성한 것입니다.",
                  "⑥ 만 14세 미만 아동의 개인정보는 수집하지 않으므로(제15조) 법정대리인이 따로 권리를 행사할 일은 없습니다.",
                  "⑦ 이용자는 다른 사람의 개인정보를 닉네임이나 일정 제목에 넣어서는 안 됩니다(이용약관 제6조).",
                  "안드로이드 앱의 업데이트 확인, 관리자 권한 및 처리의 법적 근거에 관한 사항을 명시하였습니다"):
        assert text.count(words) == 1, words
    assert f'<p class="date">시행일: {lp.REVISED}</p>' in text and lp.REVISED == "2026년 12월 31일"  # update217, 12/24 에 올린다
    assert "<strong>" not in text  # 굵게는 이용약관만
    terms = (ROOT / "web" / "terms" / "index.html").read_text(encoding="utf-8")
    strong = re.findall(r"<p><strong>(.*?)</strong></p>", terms, flags=re.S)
    assert [s[:6] for s in strong] == ["② 개발자는", "② 개발자가", "② 개발자는"]  # 제8조②·제9조②·제11조②
    assert "이 약관에 위반되는 정보 또는 행위를 알게 된 경우" in strong[0] and "종료일 30일 전에" in strong[1] and "고의 또는 중대한 과실" in strong[2]
    assert terms.count("<strong>") == 3 and "**" not in terms and "**" not in text
    assert lp.inline("앞 **굵은 sanger.lee138@gmail.com 글** 뒤") == (
        '앞 <strong>굵은 <a href="mailto:sanger.lee138@gmail.com?subject=TT%20Wizard%20%EB%AC%B8%EC%9D%98">sanger.lee138@gmail.com</a> 글</strong> 뒤')


def test_terms_and_delete_account_pages():
    """이용약관(로그인할 때 동의받는다. update149: 이름 '이용약관'과 실제 약관의 조 체계, 사용자·라이팅 11/23)·계정 삭제 안내(Play 데이터 보안의 계정 삭제 주소)와,
    문의 페이지의 두 주소 줄(update116)"""
    terms = (ROOT / "web" / "terms" / "index.html").read_text(encoding="utf-8")
    assert re.findall(r"<h2>제(\d+)조\(", terms) == [str(i) for i in range(1, 14)] and "<h2>부칙</h2>" in terms
    assert "<h1>TT Wizard 이용약관</h1>" in terms and "<title>이용약관 · TT Wizard</title>" in terms
    assert terms.count("이용 규칙") == 1 and "아울러 명칭을 ‘이용 규칙’에서 ‘이용약관’으로 변경하고 조문 체계와 표현을 정비하였습니다(내용은 같습니다)." in terms
    old = "https://archi142857.github.io/tt-wizard/terms/2026-11-15/"
    assert f'<p class="date">시행일: {lp.TERMS_REVISED}</p>' in terms and f"<p>① 이 약관은 {lp.TERMS_REVISED}부터 시행합니다. 다만, Apple 계정 로그인에 관한 내용(제5조 제1항)은 iOS 앱을 출시한 2026년 12월 26일부터 시행합니다.</p>" in terms
    assert "이 적용됩니다. 다만, 이 약관 중 Apple 계정 로그인에 관한 내용(제5조 제1항)은 iOS 앱을 출시한 2026년 12월 26일부터 적용됩니다.</p>" in terms  # 법무와 라이팅 12/26
    assert "Apple" in terms.split("<h2>제5조(")[1].split("<h2>제6조(")[0].split("<p>②")[0]  # 위 문단이 말하는 자리
    assert f'<li>2026년 11월 15일 최초 시행(이전 약관: <a href="{old}">{old}</a>)' in terms
    assert "<li>2026년 11월 30일 계정 번호에 관한 사항을 명시하고, 닉네임 신고를 앱에서 할 수 있도록 하였으며" in terms  # 11/30 판(update145)
    old = "https://archi142857.github.io/tt-wizard/terms/2026-11-30/"
    assert f'이전 약관: <a href="{old}">{old}</a>' in terms
    # 12/10 판(update173): 동의는 처음 로그인하여 가입할 때, 졸업 요건 정보 동기화와 수강 로드맵
    assert ("<li>2026년 12월 10일 이용약관에 대한 동의를 처음 로그인하여 가입할 때 받도록 하고(제3조), 졸업 요건 정보의 동기화 및 수강 로드맵에 관한 사항을 "
            "추가하였습니다(제4조, 제11조).") in terms
    assert f"<li>{lp.TERMS_REVISED} iOS 앱에서 Apple 계정으로도 로그인할 수 있도록 하였습니다(제5조)." in terms  # 12/31 판(update217)
    assert "① 이 약관은 서비스에 적용되며, 개발자는 이용자가 처음 로그인하여 가입할 때 이 약관에 대한 동의를 받습니다." in terms
    assert "친구 메뉴의 ‘닉네임 신고’를 통하여 신고할 수 있습니다. 신고인이 누구인지는 상대방에게 알리지 않습니다." in terms and "메일로 신고" not in terms
    assert "로그인은 Google 계정 또는 Apple 계정(iOS 앱만 해당)으로 하며, 만 14세 이상인 경우에만 로그인할 수 있습니다." in terms and "서울대학교의 공식 서비스가 아닙니다." in terms
    assert "친구에게 공개되는 정보의 범위는 개인정보 처리방침 제1조 제3항에서 정합니다." in terms  # 처리방침 제1조③과 같은 날 올린다(법무 11/23)
    assert terms.count("<ol>") == 2 and '<a href="../privacy/">개인정보 처리방침</a>' in terms  # 제2조 정의·제6조 금지 행위는 번호 목록
    page = (ROOT / "web" / "delete-account" / "index.html").read_text(encoding="utf-8")
    steps = re.search(r"<ol>(.*?)</ol>", page, flags=re.S).group(1)
    assert steps.count("<li>") == 3 and "‘계정 삭제’(또는 ‘계정’ → ‘계정 삭제’)" in steps and "확인 창에서 ‘삭제’를 누릅니다" in steps  # 앱 안 길은 번호 목록(디자인 134판)
    assert "먼저 ‘이 기기의 시간표도 삭제’를 켭니다" in steps and "지우기" not in page  # 버튼 이름 '삭제'(사용자 11/23)
    assert "로그인하지 않고 창을 닫으면 계정이 삭제되지 않습니다." in steps.split("<li>")[3]  # 지우기 전에 다시 로그인(update202, 글은 update211)
    ask = "mailto:sanger.lee138@gmail.com?subject=TT%20Wizard%20%EA%B3%84%EC%A0%95%20%EC%82%AD%EC%A0%9C%20%EC%9A%94%EC%B2%AD"  # 'TT Wizard 계정 삭제 요청'
    assert page.count(f'href="{ask}"') == 1 and "요청을 받은 날부터 10일 이내에 삭제하고 그 결과를 알려 드립니다" in page
    assert '<p>문의: <a href="mailto:sanger.lee138@gmail.com?subject=TT%20Wizard%20%EB%AC%B8%EC%9D%98">' in page  # 끝의 문의 줄은 따로 문단, 제목은 문의
    assert "삭제된 계정과 서버 자료가 Google(Firebase)의 운영 및 백업 시스템에서 삭제되기까지 최대 180일이 걸릴 수 있습니다." in page and "수 주간" in page  # 처리방침 제4조와 같은 말
    assert "다른 이용자가 내 계정을 차단해 둔 기록(그 이용자의 차단 목록에 있는 내 고유 번호)은 그 이용자의 자료이므로 삭제되지 않습니다" in page  # 법무 11/15 낮 (나)
    # 11/30 판(update146, 문서 11/23 5-1절): 앱 안 닉네임 신고와 같이. 검색용 키는 지우고, 계정 번호는 누구 것인지 없이, 신고는 처리 뒤 1년
    # update176(12/10 판 맞춤, 문서 12/3 5-1절, 라이팅과 법무 12/3): 가입 확인 기록, 서버의 졸업 요건 정보, 친구에게 붙인 이름, 기기 줄은 시간표만 지운다는 것
    assert "닉네임 및 검색용 키(닉네임#번호), 친구 요청 목록, 친구 목록, 친구에게 붙인 이름, 차단 목록, 초대 링크 기록, 친구에게 공개되던 사본" in page
    assert "학교 계정 표시, 가입 확인 기록" in page and "<li>서버에 저장된 졸업 요건 정보(학과, 학번, 성적 등)" in page
    assert "기기에 저장된 학과, 학번, 성적 등은 그대로 남고, 시간표는 ‘이 기기의 시간표도 삭제’를 켠 경우에만 함께 삭제됩니다." in page
    assert "계정 번호(6자리)는 다른 이용자에게 다시 부여되지 않도록 누구의 것이었는지 알 수 없는 상태로 보관합니다." in page
    assert "닉네임 신고는 처리 완료 후 1년간 보관합니다. 신고인 또는 피신고인이 계정을 삭제하더라도 해당 기간 동안 보관합니다." in page
    support = (ROOT / "web" / "support" / "index.html").read_text(encoding="utf-8")
    assert "가입할 때 동의하는 약관은 이용약관(" in support and "로그인 시 동의하는" not in support  # update173(공유 폴더 2-3절, 이용약관과 같은 날)
    for path in ("delete-account", "terms"):
        url = f"https://archi142857.github.io/tt-wizard/{path}/"
        assert f'<a href="{url}">{url}</a>' in support


@pytest.mark.parametrize("name", [n for n in lp.PAGES if n.split("-")[0] in lp.OLDER and n != "privacy-easy"])
def test_toc_and_older_versions(name):
    """디자인 203판(사용자 12/15): 처리방침과 이용약관(이전 판도)의 목차와 이전 방침 고르기. 목차의 줄은 원문의 조만큼이고, 고르는 칸에는 이전 판이 새것부터 다 있다.
    이전 판에는 적용 기간이 맨 위 상자에 있고, 고르는 칸에서는 보고 있는 판에만 체크. 스크립트는 쓰지 않는다"""
    text = (ROOT / "web" / lp.PAGES[name][0] / "index.html").read_text(encoding="utf-8")
    src = re.sub(r"<!--.*?-->", "", (ROOT / "docs" / "legal" / f"{name}.md").read_text(encoding="utf-8"), flags=re.S)
    rows = [f"a{i}" for i in range(1, len(re.findall(r"^#### ", src, flags=re.M)) + 1)]
    assert re.findall(r'<section id="(a\d+)">', text) == rows
    assert re.findall(r'<li><a href="#(a\d+)">', text) == rows * 2  # 폰의 접은 목차와 넓은 화면의 두 단 목차
    assert all(f'id="{i}"' in text for i in re.findall(r'href="#([^"]+)"', text))
    kind = name.split("-")[0]
    olds = sorted((n for n in lp.PAGES if re.match(rf"{kind}-\d{{4}}-", n)), reverse=True)
    picker = text[text.index('<section class="old" id="old"'):]
    assert [f"{kind}-{y}-{int(m):02d}-{int(d):02d}" for y, m, d in re.findall(r"(\d{4})년 (\d+)월 (\d+)일 시행<", picker)] == olds
    assert picker.count('aria-current="page"') == (name in olds) and "<script" not in text
    if name in olds:  # 아직 시행 중인 것도 있어서 '이전 판입니다'라고 하지 않는다(라이팅 12/16)
        assert re.search(r'<div class="now"><p>이 (?:방침|약관|규칙)의 적용 기간은 [^<]* 전날까지(?:입니다|예요)\. 최신 (?:방침|약관)은 <a ', text)
        assert "지금 판" not in text


def test_easy_page_points_to_articles(monkeypatch):
    """쉽게 보는 개인정보 처리방침(문서, 라이팅, 법무 12/15. 꼴은 디자인 203판): 기준 시행일이 지금 판과 같고, 카드의 '제N조 …' 줄이 전문의 그 조로 가며
    조 이름도 전문과 같다. 처리방침을 바꾸고 이 글을 안 맞추면 만들 때 멈춘다(법무 12/15 '같은 커밋에서')"""
    easy = (ROOT / "web" / "privacy" / "easy" / "index.html").read_text(encoding="utf-8")
    full = (ROOT / "web" / "privacy" / "index.html").read_text(encoding="utf-8")
    assert f'<p class="date">{lp.REVISED} 시행 처리방침 기준</p>' in easy and easy.count('<section class="card"') == len(lp.TOPICS)
    assert f'<a class="btn" href="../privacy/easy/">{lp.EASY_BTN}' in full and '<a class="btn line" href="../../privacy/">전체 개인정보 처리방침' in easy
    refs = re.findall(r'href="\.\./\.\./privacy/#([\w-]+)"><i>(제\d+조)[^<]*</i><span>(.*?)</span>', easy)
    assert len(refs) == easy.count("/privacy/#") > 0
    for at, jo, title in refs:
        assert f'id="{at}"' in full, at
        assert "-" in at or f"<h2>{jo}({title})</h2>" in full, (jo, title)
    assert "버튼:" not in easy and "<script" not in easy
    monkeypatch.setattr(lp, "REVISED", "2027년 1월 1일")
    with pytest.raises(SystemExit):
        lp.page("privacy-easy")


def test_page_style_follows_design():
    """모양(디자인 규칙 '정보 화면'의 '처리방침·문의 웹 페이지', 11/2 디자인 요청 → update78): 머리는 앱 상단 바와 같은 워드마크(높이 29, 다크는 wordmark-dark,
    머리 높이 56), 제목 t-h2 20/28·절 제목 t-button 17/24(둘 다 heading), 본문 16/24, 카드 모서리 20, 폰 좌우 여백 20"""
    text = (ROOT / "web" / "privacy" / "index.html").read_text(encoding="utf-8")
    assert ('<a href="../"><picture><source srcset="../icons/wordmark-dark.svg" media="(prefers-color-scheme: dark)">'
            '<img src="../icons/wordmark.svg" alt="TT Wizard" width="124" height="29"></picture></a>') in text
    assert all((ROOT / "web" / "icons" / f).exists() for f in ("wordmark.svg", "wordmark-dark.svg"))
    st = lp.STYLE
    assert ".top { display: flex; align-items: center; min-height: 56px; margin-bottom: 4px; }" in st
    assert ".top a { display: inline-flex; align-items: center; min-height: 48px; }" in st and ".top img { display: block; height: 29px; width: auto; }" in st
    assert "h1 { margin: 0 0 4px; color: var(--heading); font-size: 1.25rem; line-height: 1.75rem; letter-spacing: -0.01em; font-weight: 700; }" in st
    assert "h2 { margin: 32px 0 8px; color: var(--heading); font-size: 1.0625rem; line-height: 1.5rem; font-weight: 700; }" in st
    assert "font: 400 1rem/1.5rem " in st and "border-radius: 20px;" in st and "padding: 16px 20px 48px;" in st
    # heading 은 앱 토큰 값(라이트 tt-deep-navy, 다크 #e5e8f0)
    css = (ROOT / "web" / "style.css").read_text(encoding="utf-8")
    assert "--tt-deep-navy: #1d2a78;" in css and "--heading: var(--tt-deep-navy);" in css and "--heading: #e5e8f0;" in css
    assert "--heading: #1d2a78;" in st and "--heading: #e5e8f0;" in st


# ===== 바뀜 알림 판(data/policy.json → web/data/policy.json, update153) =====
# 프론트엔드 ui163 이 켤 때 받아 알림 제목·[보기]·정보 두 줄 값을 그 판으로 한다. 없으면(404) 앱에 적힌 11/30 판

sys.path.insert(0, str(ROOT))
import export_web as ew  # noqa: E402

GOOD_POLICY = {"next": "2026-12-20", "posted": "2026-12-13", "markTo": "2026-12-27", "docs": ["privacy"]}
PAST_POLICY = {"next": "2026-12-10", "posted": "2026-12-03", "markTo": "2026-12-17", "docs": ["privacy", "terms"]}  # 앞서 시행된 판(past, update182)
OLDER_POLICY = {"next": "2026-11-30", "posted": "2026-11-23", "markTo": "2026-12-07"}
SAME_DAY = {"next": "2026-12-15", "posted": "2026-12-15", "markTo": "2026-12-22", "docs": ["privacy"], "sameDay": True}  # 올린 날 바로 시행(update182)


def _iso(korean: str) -> str:
    y, m, d = map(int, re.fullmatch(r"(\d{4})년 (\d{1,2})월 (\d{1,2})일", korean).groups())
    return f"{y:04d}-{m:02d}-{d:02d}"


def test_policy_export(tmp_path):
    import json

    src, out = tmp_path / "policy.json", tmp_path / "out.json"
    assert ew.export_policy(src, out) is None and not out.exists()  # 자료가 없으면 만들지 않는다
    src.write_text(json.dumps(GOOD_POLICY, ensure_ascii=False, indent=2), encoding="utf-8")
    assert ew.export_policy(src, out) == GOOD_POLICY
    text = out.read_text(encoding="utf-8")
    assert "\n" not in text and json.loads(text) == GOOD_POLICY
    both = {k: v for k, v in GOOD_POLICY.items() if k != "docs"}  # docs 를 빼면 둘 다
    assert ew.check_policy(both) is None and ew.check_policy({**GOOD_POLICY, "docs": ["terms", "privacy"]}) is None
    assert ew.check_policy({**GOOD_POLICY, "posted": "2026-12-06", "markTo": "2026-12-20"}) is None  # 7일 꼭 맞게, markTo = 시행일
    with_past = {**GOOD_POLICY, "past": [OLDER_POLICY, PAST_POLICY]}
    src.write_text(json.dumps(with_past), encoding="utf-8")
    assert ew.export_policy(src, out) == with_past and json.loads(out.read_text(encoding="utf-8")) == with_past
    assert ew.check_policy(SAME_DAY) is None and ew.check_policy({**GOOD_POLICY, "past": [PAST_POLICY, SAME_DAY]}) is None  # 올린 날 시행한 판(제17조① 단서)


def test_policy_export_stops_on_other_days(tmp_path):
    """배포는 문서마다 마지막 시행일이 페이지와 다르면 멈춘다(update258, 법무 12/26). 처리방침만 바뀐 판을 올리며 앞 판을 past 에 옮기지 않으면 이용약관의 날짜가 옛 판으로 돌아가서,
    그 뒤에 가입한 사람의 동의 기록에 그때 보인 약관의 날짜가 남지 않는다"""
    import json

    src, out = tmp_path / "policy.json", tmp_path / "out.json"
    last = {"next": "2026-12-15", "posted": "2026-12-08", "markTo": "2026-12-22", "docs": ["privacy", "terms"]}
    new = {"next": "2027-01-12", "posted": "2027-01-04", "markTo": "2027-01-19", "docs": ["privacy"]}
    pages = {"privacy": "2027-01-12", "terms": "2026-12-15"}
    moved, forgot = {**new, "past": [PAST_POLICY, last]}, {**new, "past": [PAST_POLICY]}
    assert ew.policy_days(moved) == pages and ew.policy_days(forgot) == {**pages, "terms": "2026-12-10"} and ew.policy_days(new) == {"privacy": "2027-01-12"}
    src.write_text(json.dumps(moved), encoding="utf-8")
    assert ew.export_policy(src, out, pages) == moved
    out.unlink()
    for bad, days in ((forgot, pages), (new, pages), (moved, {**pages, "privacy": "2027-01-13"})):  # 옮기지 않음, past 없음, 페이지의 날짜만 다름
        src.write_text(json.dumps(bad), encoding="utf-8")
        with pytest.raises(SystemExit, match="시행일이 페이지와 다르다"):
            ew.export_policy(src, out, days)
        assert not out.exists()
    assert 'export_policy(data / "policy.json", out / "policy.json", legal_pages.days())' in (ROOT / "scripts" / "export_web.py").read_text(encoding="utf-8")


@pytest.mark.parametrize("bad", [
    [],
    {**GOOD_POLICY, "markto": "2026-12-27"},  # 모르는 열쇠(오타)
    {k: v for k, v in GOOD_POLICY.items() if k != "markTo"},
    {**GOOD_POLICY, "next": "2026-12-20T00:00"},
    {**GOOD_POLICY, "next": "2026-12-32"},
    {**GOOD_POLICY, "posted": 20261213},
    {**GOOD_POLICY, "posted": "2026-12-14"},  # 7일이 안 된다(처리방침 17절)
    {**GOOD_POLICY, "posted": "2026-12-20"},  # 올린 날 시행인데 sameDay 가 없다
    {**GOOD_POLICY, "sameDay": True},  # 7일 전에 올린 판이다
    {**SAME_DAY, "sameDay": "yes"},
    {**GOOD_POLICY, "markTo": "2026-12-19"},
    {**GOOD_POLICY, "docs": []},
    {**GOOD_POLICY, "docs": ["privacy", "privacy"]},
    {**GOOD_POLICY, "docs": ["support"]},
    {**GOOD_POLICY, "docs": "privacy"},
    {**GOOD_POLICY, "past": []},
    {**GOOD_POLICY, "past": PAST_POLICY},  # 목록이 아니다
    {**GOOD_POLICY, "past": [PAST_POLICY, OLDER_POLICY]},  # 시행일 차례가 아니다
    {**GOOD_POLICY, "past": [GOOD_POLICY]},  # 이 판과 같은 날
    {**GOOD_POLICY, "past": [{**PAST_POLICY, "next": "2026-12-25", "markTo": "2026-12-31"}]},  # 이 판보다 뒤
    {**GOOD_POLICY, "past": [{**PAST_POLICY, "past": [OLDER_POLICY]}]},  # 안에 또 past
    {**GOOD_POLICY, "past": [{**PAST_POLICY, "docs": ["support"]}]},
])
def test_policy_rejects_wrong_shape(tmp_path, bad):
    import json

    assert ew.check_policy(bad)
    src = tmp_path / "policy.json"
    src.write_text(json.dumps(bad, ensure_ascii=False), encoding="utf-8")
    with pytest.raises(SystemExit):
        ew.export_policy(src, tmp_path / "out.json")
    assert not (tmp_path / "out.json").exists()


def test_policy_matches_pages():
    """data/policy.json 을 두면 시행일이 그 문서 페이지의 시행일(legal_pages REVISED·TERMS_REVISED)과 같아야 한다. 이 판에서 바뀌지 않은 문서는 past 의 마지막 판이
    그 문서의 시행일이다(past 에 옮기는 것을 빠뜨리면 정보 화면이 앱에 적힌 11/30 으로 돌아간다, update182)"""
    import json

    path = ROOT / "data" / "policy.json"
    if not path.exists():
        pytest.skip("data/policy.json 없음(앱에 적힌 11/30 판)")
    data = json.loads(path.read_text(encoding="utf-8"))
    assert ew.check_policy(data) is None
    revised = {"privacy": _iso(lp.REVISED), "terms": _iso(lp.TERMS_REVISED)}
    assert lp.days() == revised
    for doc in data.get("docs", ew.POLICY_DOCS):
        assert data["next"] == revised[doc], doc
    for doc in ew.POLICY_DOCS:
        dates = [note["next"] for note in (*data.get("past", []), data) if doc in note.get("docs", ew.POLICY_DOCS)]
        assert dates and dates[-1] == revised[doc], doc


def test_images_and_reviews_lines():
    """의견 보내기에 첨부한 이미지와 Google Play 리뷰의 글(update262, 공유 폴더 2-8절, 문서와 라이팅과 법무 12/26). 게시해 둔 12/31 판에 얹어서 시행일과 앱의 알림은 그대로다"""
    text = (ROOT / "web" / "privacy" / "index.html").read_text(encoding="utf-8")
    for words in ("<li>Google Play 리뷰: 이용자가 Google Play에 작성한 앱 리뷰의 별점, 제목, 내용 및 마지막으로 작성하거나 수정한 날짜. 작성자의 이름과 기기 정보는 저장하지 않습니다.",
                  "<li>Google Play 리뷰: 최근 7일 이내에 작성하거나 수정한 리뷰만 수집하며, 다시 수집할 때(제3조) 이전에 수집한 리뷰를 서버에서 삭제합니다.",
                  "첨부한 이미지는 기기에서 크기를 줄이고 위치 정보, 촬영 정보 및 파일 이름을 제거한 후 함께 전송",
                  "<li>‘의견 보내기’에 이미지를 첨부할 때에는 접근 권한을 요청하지 않으며, 이용자가 선택한 이미지만 앱에 전달됩니다."):
        assert text.count(words) == 1, words
    before = (ROOT / "web" / "privacy" / "2026-12-24" / "index.html").read_text(encoding="utf-8")
    assert "첨부한 이미지" not in before and "Google Play 리뷰" not in before
    page, easy = ((ROOT / "web" / name / "index.html").read_text(encoding="utf-8") for name in ("delete-account", "privacy/easy"))
    assert "<li>Google Play에 작성한 리뷰는 계정을 삭제하더라도 함께 삭제되지 않습니다. 리뷰는 보통 6시간마다 다시 수집하며," in page
    assert f"<li>Google Play에 리뷰를 작성할 때({opened()[1]}부터): 별점, 제목, 내용, 날짜(작성자 이름은 저장하지 않아요)" in easy and "작성한 글, 첨부한 이미지, 앱 정보(" in easy
    policy = json.loads((ROOT / "data" / "policy.json").read_text(encoding="utf-8"))
    assert (policy["next"], policy["posted"], policy["docs"]) == ("2026-12-31", "2026-12-24", ["privacy", "terms"]) and lp.REVISED == "2026년 12월 31일"


def test_invite_link_lines():
    """초대 링크로 온 사람을 바로 친구로 받는 글(update278, 공유 폴더 ⑰, 법무와 라이팅 12/27). 연 날부터 적용하고 판과 시행일은 그대로다. 인원과 기간의 수는 글에 적지 않는다: 화면에 적힌 것이 약속이다"""
    read = lambda name: (ROOT / "web" / name / "index.html").read_text(encoding="utf-8")
    privacy, terms, page, easy = (read(name) for name in ("privacy", "terms", "delete-account", "privacy/easy"))
    for words in ("<li>초대 링크 기록(친구 초대 링크 또는 QR 코드를 만든 경우): 링크의 고유 값, 링크를 만든 이용자의 고유 번호(uid), 링크를 만든 시각, 친구로 받을 수 있는 남은 인원, 초대 링크로 친구가 되었다는 표시",
                  "그 링크로 들어오는 이용자를 친구로 미리 수락합니다. 들어온 이용자가 친구가 되기로 선택하면 별도의 수락 없이 친구가 되며,", "링크를 만든 이용자는 친구 화면에서 언제든지 링크를 취소할 수 있습니다.",
                  "친구 관계의 성립과 그 안내, 친구 시간표 표시 및 서비스 남용 방지에만 이용합니다.", "<li>초대 링크 기록: 정해진 인원이 모두 친구가 되면 즉시 삭제합니다.",
                  "그 밖에는 정해진 기간이 지난 후 삭제합니다.", "삭제된 계정이 남긴 번호와 검색용 키 및 기간이 지난 초대 링크 기록을 정리하는 관리자 권한", f"<li>{INVITES} 초대 링크 또는 QR 코드로 들어온 이용자는"):
        assert privacy.count(words) == 1, words
    assert "① 친구 관계는 상호 수락한 경우에 성립합니다. 이 수락에는 이용자가 초대 링크 또는 QR 코드를 만들 때 화면에 표시된 인원과 기간의 범위에서 그 링크로 들어오는 이용자를 미리 수락하는 것을 포함합니다." in terms
    assert "초대 링크 또는 QR 코드를 만들 때 친구를 미리 수락할 수 있음을 명시하고" in terms.split("<h2>부칙</h2>")[1] and "친구에게만 대표 시간표가 보여요" in easy and "서로 수락한 친구에게만" not in easy
    lines = [l for text in (privacy, terms, page, easy) for l in re.split(r"</li>|</p>", text) if "초대 링크" in l]
    assert len(lines) >= 12 and not [l for l in lines if re.search(r"\d명|\d일 ?(동안|간|이내)", l)]
    for old in ("privacy/2026-12-24", "terms/2026-12-10"):
        assert "초대 링크 기록" not in read(old) and "미리 수락" not in read(old)


def test_developer_name_lines():
    """개발자의 이름 LYP studio 와 대학원 과목의 졸업 학점 포함 여부(update275, 법무와 라이팅 12/27). 게시해 둔 12/31 판에 얹어서 시행일은 그대로다. 제10조에는 성명 대신 부서의 명칭과 이메일이 있어야 하고
    (개인정보 보호법 제30조), 운영하는 사람이 그대로라는 말이 처리방침과 이용약관의 기록 줄에 있어야 한다(없으면 서비스를 남에게 넘긴 것으로 읽힌다)"""
    read = lambda name: (ROOT / "web" / name / "index.html").read_text(encoding="utf-8")
    privacy, terms, page = (read(name) for name in ("privacy", "terms", "delete-account"))
    tenth = privacy.split("<h2>제10조(")[1].split("<h2>")[0]
    assert "<li>개인정보 보호업무 및 고충 처리 부서: LYP studio" in tenth and 'href="mailto:' in tenth and "운영자 본인이 개인정보 보호책임자" in tenth
    assert "성명" not in tenth and "부서는 없습니다" not in tenth
    assert "개발하고 운영하는 LYP studio(이하 “개발자”)는" in privacy and "이 약관은 LYP studio(이하 “개발자”)가 제공하는" in terms
    assert "<li>개발자: LYP studio" in terms and "학생 개인(LYP studio)이 만든 무료 시간표 앱" in terms and "TT Wizard(개발자 LYP studio)에 로그인한" in page
    row = [r.split("</li>")[0] for r in privacy.split("<h2>제17조(")[1].split("<li>")[1:] if r.startswith(f"{opened()[1]} ")]
    last = [r.split("</li>")[0] for r in terms.split("<h2>부칙</h2>")[1].split("<li>")[1:] if r.startswith(f"{lp.TERMS_REVISED} ")]
    assert len(row) == len(last) == 1
    for line, text in ((row[0], privacy), (last[0], terms)):
        assert "개발자의 명칭을 LYP studio로 변경하" in line and "서비스를 운영하는 사람은 변경되지 않았습니다." in line and text.count("개발자의 명칭을 LYP studio로") == 1
    assert privacy.count("대학원 과목의 졸업 학점 포함 여부") == 3 and "대학원 과목의 졸업 학점 포함 여부" in row[0]  # 제1조②, 제1조④, 제17조②
    for now, old in ((privacy, "privacy/2026-12-24"), (terms, "terms/2026-12-10")):  # 지난 판에 적은 이름은 그 판에만 남는다
        name = re.search(r"([^\s(]+)\(이하 “개발자”\)", read(old))[1]
        assert name != "studio" and name not in now and name not in page and "LYP studio" not in read(old)
