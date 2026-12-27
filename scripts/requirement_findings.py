"""조사 자료를 모은 뒤 학과 홈페이지에서 다시 찾은 요건(update230): 전공필수, 복수전공, 부전공, 졸업논문. requirements_import.py 가 refine 뒤, 스누지니 반영 앞에 부른다.

조사 자료(졸업_요건_학번별.json)는 2026년 11월까지 모은 것이라 그 뒤에 찾은 것은 여기에 적는다. 조사 자료를 다시 가져와도 남는다.
찾은 값, 주소, 자리는 공유 폴더 졸업_요건/조사_부전공_복수전공_20261216 과 조사_충돌_미확인_20261224 의 결과.csv 에 있다.
FINDINGS: 과정 id → {
  split:   이 학번부터 요건이 달라지는 해. 그 해를 걸친 판을 둘로 나눈다(두 판의 내용은 같고, 아래에서 학번마다 다르게 적는다)
  credits: [(학번들, 바꿀 학점, {역할: 상태}, 출처)]. 판 학점의 상태와 다른 역할만 credits.roles 에 따로 적는다(복수전공만 확인된 과정이 많다). 출처가 비었으면 판 학점의 출처
  rows:    줄 id → 바꿀 값, 또는 학번마다 다른 값의 목록(years 가 없으면 모든 판). 쓰는 말은 requirement_rules._set_fact
  drop:    줄 id → 학번들. 다른 줄이 똑같이 세어서 그 판에서 빼는 줄
  new:     조사 자료에 없던 줄. 꼴은 requirement_rules.NEW_ROWS
  asked:   {학과에 물을 것에 든 말: 바꿀 물음, 또는 None(답을 찾아서 뺀다)}
  ask:     새로 물을 것
  accept:  [(학번들, 번호 앞자리들)]. 학과가 승인 없이 모두 전공으로 인정하는 다른 학과 과목. 판의 accept_prefixes 가 되어 앱이 전공 학점으로 센다. 셋째 칸에 역할들을 적으면(accept_roles) 그 역할에서만
  notes:   [(학번들, 판 쪽지)]. 틀린 말이 남은 쪽지를 바꾼다
  changes: [(바뀐 점에 든 말 또는 None(새로 더한다), 바꿀 값)]
}
학번들은 (첫 학번, 끝 학번). 그 안에 다 드는 판에만 쓴다. 표준 라이브러리만.
"""

from __future__ import annotations

import copy
import re

import requirement_rules as rules
import snugenie

FOUND = "2026-12-23"
ALL = (2019, 2026)
SPLIT_WHY = "학과 요건이 학번마다 달라 나눔(update230)"
WHOLE = {"double": "복수전공", "minor": "부전공"}


# ---------------------------------------------------------------- 적기 쉽게

def _doc(title: str, url: str, locator: str, accessed: str = FOUND) -> dict:
    return {"title": title, "url": url, "locator": locator, "accessed": accessed}


COURSE = re.compile(r"(\S+) (.+?) (\d+)(?: ~ (.+))?")


def courses(text: str) -> list[dict]:
    """'번호 이름 학점; …' → 과목 목록. 대신 들어도 되는 번호는 뒤에 '~ 번호 번호'"""
    out = []
    for part in filter(None, (x.strip() for x in text.split(";"))):
        code, name, credits, alts = COURSE.fullmatch(part).groups()
        out.append({"code": code, "name": name, "credits": int(credits), **({"alt_codes": alts.split()} if alts else {})})
    return out


def sure(text: str, **kw) -> dict:
    """학과 자료로 확인한 줄. 짐작이던 때의 쪽지와 셈 꼴(extra)은 지운다"""
    return {"status": "확인", "text": text, "note": None, "extra": None, **kw}


def core(count: int, credits: int, text: str, list_: str | None = None, **kw) -> dict:
    """정해진 과목을 모두 듣는 줄"""
    return sure(text, min_count=count, min_credits=credits, **({"courses": courses(list_)} if list_ else {}), **kw)


def whole(role: str, credits: int, text: str, not_: tuple = (), **kw) -> dict:
    """전체 학점만 세는 복수전공, 부전공 줄. 필수 과목은 다른 줄(전공필수 줄 등)이 센다. not_: 학점에 안 드는 과목 번호"""
    return sure(text, type=role, applies_to=[role], min_count=None, min_credits=credits, courses=[], name=f"{WHOLE[role]} 전체 학점",
                sum={"of": "major", **({"not": list(not_)} if not_ else {})}, **kw)


def row(id_: str, type_: str, roles: str, text: str, list_: str = "", count: int | None = None, credits: int | None = None, status: str = "확인", **kw) -> dict:
    """새 줄. 과목과 기준이 없으면 앱이 세지 않고 학생이 '이 요건을 채웠어요'로 표시한다"""
    return {"id": id_, "type": type_, "applies_to": roles.split(), "text": text, "min_count": count, "min_credits": credits,
            "courses": courses(list_), "status": status, **kw}


# ---------------------------------------------------------------- 사범대학

ETH = "https://ethics.snu.ac.kr/"
ETH_COURSE = _doc("윤리교육과, 학부과정", ETH + "sub_subject/course01.php", "표준이수형태의 전공필수 표시와 주석, 전공 이수 학점 표")
ETH_DOUBLE = _doc("윤리교육과, 학부공지('복수전공 이수 규정')", ETH + "sub_notice/board02.php?mode=view&number=1389&page=1&b_name=notice", "'11학번~' 항목(2020-08-12)")
ETH_MINOR = _doc("윤리교육과, 학부공지('2025학년도 1학기 다전공자 선발 계획')", ETH + "sub_notice/board02.php?mode=view&number=2290&page=1&b_name=notice",
                 "부전공 선발 계획(2024-03-12)")
ETH_THESIS = _doc("윤리교육과, 학부공지('2026학년도 2학기 졸업 논문 제출 안내')", ETH + "sub_notice/board02.php?mode=view&number=2802&page=1&b_name=notice", "본문(2026-11-18)")
ETHICS = {
    "credits": [(ALL, {}, {"double": "확인"}, (ETH_DOUBLE,)), (ALL, {}, {"minor": "확인"}, (ETH_MINOR,))],
    "rows": {
        # 앱은 편람에 전필로 적힌 다섯, 여섯 과목만 셌다. 덜 들었는데 다 찼다고 나왔다
        "edu-eth-core": core(12, 36, "전공필수 12과목 36학점(2011학번부터). 수강편람에 전공선택으로 표시된 과목도 학과 규정에서는 전공필수",
                             "M1865.001000 윤리학개론 3; M1865.002500 응용윤리 3; 714.403 동양윤리사상 3; 714.306 한국윤리사상 3; M1865.001300 도덕·윤리교육론 3; "
                             "M1865.002100 도덕·윤리 교재연구 및 지도법 3; M1865.001400 도덕심리학 3; 714.337 다문화와 국제윤리 3; 714.330 통일교육론 3; "
                             "700.118 민주주의론 3; M0000.009300 시민교육론 연구 3; M1865.002200 도덕·윤리 논리 및 논술 3", also=("double",), src=(ETH_COURSE, ETH_DOUBLE)),
        "edu-eth-subjedu": core(3, 9, "교과교육 9학점 이상: 도덕·윤리교육론, 도덕·윤리 교재연구 및 지도법, 도덕·윤리 논리 및 논술", type="major_required", src=(ETH_COURSE,)),
        "edu-eth-double": whole("double", 52, "복수전공 52학점 이상: 전공필수 12과목 36학점과 전공선택 16학점 이상. 졸업하는 학기나 그 전 학기에 학과에서 졸업사정을 받아야 함",
                                src=(ETH_DOUBLE,)),
        "edu-eth-minor": {"text": "부전공 21학점 이상. 필수 과목은 공개된 자료에서 확인되지 않음. 교원자격증은 발급되지 않음", "sources": (ETH_MINOR,)},
        "edu-eth-thesis-unknown": sure("졸업논문: 참고문헌을 포함해 18쪽 이상을 학과 양식으로 작성하고, 한글이나 워드 파일과 PDF를 함께 제출. 제출 시기는 학기마다 학과 공지로 안내",
                                       src=(ETH_THESIS,)),
    },
    "asked": {"통합사회교육론 포함 여부": None, "통합사회교육론 전필이 2025학번부터인지": None, "교과교육 지정": None, "졸업논문·시험 여부": None,
              "복수·부전공 필수 과목": "부전공 필수 과목"},
    "notes": [((2025, 2026), "전공필수 12과목과 복수전공 52학점은 학과 홈페이지로 확인했다(update230). 교양은 2025학번과 2026학번이 같다."),
              ((2024, 2024), "전공필수는 학과 홈페이지의 12과목(2011학번부터)이다. 2024년 교과목 목록에는 이 가운데 5과목에만 전공필수 표시(*)가 있다(update230).")],
    "changes": [("통합사회교육론(M1865.003300) 전필 신설", {"what": "통합사회교육론(M1865.003300) 신설(2025-1 개설). 학과의 전공필수 목록에는 없다", "status": "확인"})],
}


KOR = "https://koredu.snu.ac.kr/"
KOR_PLAN = _doc("국어교육과, 복수전공과 부전공 선발 계획(PDF)", KOR + "wp-content/uploads/sites/204/2023/09/국어교육과-다전공선발-계획국어교육과.pdf", "1~3쪽 이수 방식(2023-09 게시)")
KOR_GRAD = _doc("국어교육과, 2026학번 졸업 정보", KOR + "wp-content/uploads/sites/204/2026/02/2026학번-졸업-정보.pdf", "1쪽 부전공")
KOR_THESIS = _doc("국어교육과, 졸업 정보(학번별 PDF 목록)", KOR + "졸업-정보/", "학부 졸업논문의 인공지능 활용 지침 안내")
KOREAN = {
    "credits": [(ALL, {"minor": 34}, {"double": "확인", "minor": "확인"}, (KOR_PLAN,))],  # 본부 해설의 부전공 21은 대학 공통 최저 학점이다. 2026년 9월 공지도 이 선발 계획을 보라고 한다
    "rows": {
        # 2026년 1학기 교과 개편 전의 안내라 세지 않고 글로만 보인다
        "edu-kor-double": {"min_count": 9, "min_credits": 27, "name": "복수전공 필수", "note": None, "sources": (KOR_PLAN,), "courses": courses(
            "705.151 국어교육학개론 3; 705.153 문학교육원론 3 ~ M1844.002500; 705.209A 국어학교육론 3; 705.327 국어사고와 논술교육론 3; 705.218B 국어문법교육론 3; 705.220A 국어사교육론 3; "
            "705.313 국어교수학습론 3; 705.221 한국고전문학사교육론 3; 705.222 한국현대문학사교육론 3; 705.326A 화법교육론 3; 705.314A 작문교육론 3; 705.412A 독서교육론 3"),
            "text": "복수전공 필수 9과목 27학점: 전공필수 8과목(국어교육학개론, 문학교육원론, 국어학교육론, 국어사고와 논술교육론, 국어문법교육론, 국어사교육론, 국어교수학습론, "
                    "한국고전문학사교육론 또는 한국현대문학사교육론)과 선택 1과목(화법교육론, 작문교육론, 독서교육론 중). 이 밖에 전공선택 25학점 이상. 2023년 안내 기준이며, "
                    "문학교육원론은 2026년부터 문학교육론으로 열림"},
        "edu-kor-minor": {"status": "확인", "min_count": 4, "min_credits": 12, "name": "부전공 필수", "note": None, "sources": (KOR_PLAN,), "courses": courses(
            "705.151 국어교육학개론 3; 705.313 국어교수학습론 3; 705.209A 국어학교육론 3; 705.210A 한국문학교육론 3"),
            "text": "부전공 필수 4과목 12학점: 국어교육학개론, 국어교수학습론, 국어학교육론, 한국문학교육론. 이 밖에 국어교육과에서 개설한 과목 22학점 이상. 사범대학 학생은 이수할 수 없고, "
                    "교원자격증은 발급되지 않음"},
        "edu-kor-thesis-unknown": {"status": "부분", "note": None, "src": (KOR_THESIS,), "text": "졸업논문 제출. 분량과 제출 시기, 심사 기준은 공개된 자료에서 확인되지 않음"},
    },
    "asked": {"사범대 내 불허": None, "국어교육 복수·부전공 필수 과목": "부전공 학점(학과 선발 계획 34, 2024 해설 21)과 2026년 교과 개편 뒤의 복수전공 필수 과목"},
}

PHY_GUIDE = _doc("물리교육과, 편람 2026(PDF)", "https://physed.snu.ac.kr/wp-content/uploads/sites/227/2026/04/물리교육과-편람2026.pdf",
                 "44쪽 내규 1번")
PHY_DOUBLE, PHY_MINOR = {**PHY_GUIDE, "locator": "73쪽 복수전공"}, {**PHY_GUIDE, "locator": "75쪽 부전공"}
_PHY_2 = "평점평균 2.4 이상"
PHYSICS = {
    "credits": [(ALL, {}, {"double": "확인"}, (PHY_DOUBLE,)), (ALL, {}, {"minor": "확인"}, (PHY_MINOR,))],
    "rows": {
        "edu-phy-core": {"also": ("double",), "sources": (PHY_DOUBLE,)},
        "edu-phy-subjedu": {"years": (2021, 2026), "also": ("double",), "sources": (PHY_DOUBLE,)},
        "edu-phy-thesis": {"text": "졸업논문 심사 통과 및 제출", "also": ("double",), "sources": (PHY_DOUBLE,)},
        "edu-phy-double": whole("double", 52, f"복수전공 52학점 이상(전공필수 12과목 34학점 포함). {_PHY_2}", src=(PHY_DOUBLE,)),
        "edu-phy-minor": sure(f"부전공 21학점 중 전공필수 15학점 이상. {_PHY_2}", min_credits=15, courses_of="edu-phy-core", name="부전공 필수", src=(PHY_MINOR,)),
        "edu-phy-foreign-unknown": sure("영어 진행 강좌 9학점 이상(전공 3학점 포함) 권장. 의무는 아님. 교환학생으로 이수한 영어 강좌도 인정", type="rule",
                                        extra={"app_checkable": False, "advisory": True}, src=(PHY_GUIDE,)),
    },
    # 2020학번까지의 주전공은 과학논리 및 논술도 꼭 들어야 해서 복수전공 줄을 따로 둔다
    "new": [{"after": "edu-phy-double", "years": (2019, 2020), "sources": (PHY_DOUBLE,), "row": row(
        "edu-phy-double-subjedu", "double", "double", "교과교육 3과목 8학점 이상(물리교육론 포함)",
        "717.329 물리교육론 3; 700.401A 과학논리 및 논술 2; 717.414 물리교재연구및지도법 3; M1870.000100 물리교수법 3", 3, 8, name="교과교육")}],
    "asked": {"다른 학과 학생의 물리교육 복수·부전공 세부": None},
}

FRED = _doc("불어교육과, 공지('2027학년도 1학기 다전공 선발 안내')", "https://french.snu.ac.kr/category/board-258-GN-bph9LsJw-20231228143420/",
            "글 19987 '불어교육과 다전공 이수기준'(2026-09-16)")
# 전공필수가 입학 연도가 아니라 복수전공, 부전공에 들어간 해를 따른다. 2025학번부터는 들어갈 때 이미 개편 뒤라 주전공 줄을 같이 쓴다
FRENCH_EDU = {
    "credits": [(ALL, {}, {"double": "확인", "minor": "확인"}, (FRED,))],
    "rows": {
        "edu-fr-core": {"years": (2025, 2026), "also": ("double",), "sources": (FRED,)},
        "edu-fr-double": [
            {"years": (2025, 2026), **whole("double", 52, "복수전공 52학점 이상(전공필수 포함). 전공필수는 복수전공에 진입한 해의 신입생 기준을 따름", src=(FRED,))},
            {"years": (2019, 2024), "min_count": 11, "min_credits": 33, "name": "복수전공 필수", "src": (FRED,), "courses": courses(
                "M1851.001900 프랑스어 어휘와 문법 3; M1851.002000 프랑스 현대문학강독 3; M1851.002100 심화프랑스어회화 1 3; M1851.002200 심화프랑스어회화 2 3; M1851.002300 프랑스어교과교육론 3; "
                "M1851.002500 프랑스어 발음 및 듣기 지도법 3; M1851.002800 프랑스언어학의 이해 3; M1851.002900 프랑스어 데이터와 언어학 3; 708.304A 프랑스문학개관 1 3; "
                "708.338A 프랑스어교과논리 및 논술 3; M1851.000400 프랑스어 교재 분석 및 지도법 3"),
             "text": "복수전공 필수: 복수전공에 진입한 해의 신입생 전공필수와 같음. 2025년부터 진입하면 11과목 33학점(프랑스어 어휘와 문법, 프랑스 현대문학강독, 심화프랑스어회화 1, 심화프랑스어회화 2, "
                     "프랑스어교과교육론, 프랑스어 발음 및 듣기 지도법, 프랑스언어학의 이해, 프랑스어 데이터와 언어학, 프랑스문학개관 1, 프랑스어교과논리 및 논술, 프랑스어 교재 분석 및 지도법)"}],
        "edu-fr-minor": [
            {"years": (2025, 2026), **sure("부전공 21학점 중 전공필수 12학점 이상. 전공필수는 부전공에 진입한 해의 신입생 기준을 따름", min_credits=12, courses_of="edu-fr-core",
                                           name="부전공 필수", src=(FRED,))},
            {"years": (2019, 2024), "min_credits": 12, "name": "부전공 필수", "src": (FRED,),
             "text": "부전공 필수: 전공필수 12학점 이상(2026학년도부터 진입한 경우). 전공필수는 부전공에 진입한 해의 신입생 기준을 따름"}],
    },
    "asked": {"복수·부전공 필수 과목": None},
}

SOC = "https://socialedu.snu.ac.kr/"
SOC_MAJOR = _doc("사회교육과, 주전공", SOC + "sub_department/major.php", "이수 표준형태의 전공필수 표시(별표), 통합사회교육론의 적용 학번")
SOC_MULTI = _doc("사회교육과, 다전공", SOC + "sub_department/dubmajor.php", "복수전공, 부전공 항목")
SOC_LANG = _doc("사회교육과, 공지('외국어진행 강좌 이수(08학번부터)')", SOC + "sub_notice/notice.php?mode=view&number=3933&page=1&b_name=notice1&orderby=hit", "본문(2009-01-23)")
_LANG_9 = {"lang": "any", "min_credits": 9, "major_credits": 3}
SOCIAL = {
    "credits": [(ALL, {}, {"double": "확인", "minor": "확인"}, (SOC_MULTI,))],
    "rows": {
        "edu-soc-core": [
            {"years": (2025, 2026), **sure("전공필수 13과목 39학점(2025학번부터 통합사회교육론 포함)", also=("double",), sources=(SOC_MAJOR, SOC_MULTI))},
            {"years": (2024, 2024), **sure("전공필수 12과목 36학점. 통합사회교육론은 2025학번부터 전공필수", also=("double",), sources=(SOC_MAJOR, SOC_MULTI))},
            {"years": (2019, 2023), "also": ("double",), "sources": (SOC_MULTI,)}],
        "edu-soc-double": whole("double", 52, "복수전공 52학점 이상: 전공필수 과목과 사회과 논리 및 논술을 모두 포함", src=(SOC_MULTI,)),
        "edu-soc-minor": [
            {"years": (2024, 2026), **sure("부전공 30학점 이상: 전공필수 과목에서 이수", min_credits=30, courses_of="edu-soc-core", name="부전공 전체 학점", src=(SOC_MULTI, SOC_MAJOR))},
            {"years": (2019, 2023), "text": "부전공 필수: 30학점 이상을 전공필수 과목에서 이수", "name": "부전공 필수", "src": (SOC_MULTI,)}],
        "edu-soc-foreign-unknown": sure("외국어 진행 강좌 9학점 이상(전공 3학점 포함)", min_credits=9, foreign=_LANG_9, src=(SOC_LANG,)),
        "edu-soc-thesis-unknown": {"text": "주전공 학생의 졸업논문과 졸업시험 요건: 공개된 자료에서 확인되지 않음", "sources": (SOC_MULTI,)},
    },
    "new": [
        {"after": "edu-soc-double", "years": ALL, "sources": (SOC_MULTI,), "row": row(
            "edu-soc-double-writing", "double", "double", "사회과 논리 및 논술 2학점", "M1855.000500 사회과 논리 및 논술 2", 1, 2)},
        {"after": "edu-soc-double", "years": ALL, "sources": (SOC_MULTI,), "row": row(
            "edu-soc-double-foreign", "double", "double", "외국어 진행 강좌 3학점 이상을 사회교육과 전공 과목으로 이수", credits=3,
            foreign={"lang": "any", "min_credits": 3, "major_credits": 3}, name="외국어 진행 강좌")},
        {"after": "edu-soc-double", "years": ALL, "sources": (SOC_MULTI,), "row": row("edu-soc-double-thesis", "thesis", "double", "졸업논문: 졸업하는 학기에 제출")}],
    "asked": {"통합사회교육론 포함 여부": None, "통합사회교육론 전필 적용 학번": None, "부전공 30학점 세부": None, "졸업논문·시험 여부": "주전공 학생의 졸업논문, 졸업시험 여부"},
    "notes": [((2025, 2026), "전공필수 13과목은 학과 홈페이지로 확인했다(update230). 교양은 2025학번과 2026학번이 같다."),
              ((2024, 2024), "전공필수 12과목은 2024년 교과목 목록과 학과 홈페이지(통합사회교육론은 2025학번부터)로 확인했다(update230).")],
    "changes": [("통합사회교육론(M1855.001200) 전필 신설", {"status": "확인"})],
}

BIO_RULE = _doc("생물교육과, 교육과정 운영 규정", "https://biologyedu.snu.ac.kr/생물교육과-교육과정-운영-규정/",
                "전공이수학점 표, 학사과정 교과목 이수 규정 마), 사), 아), 자), 논문 제출 항목(2020-10-28 개정)")
BIO_SELECT = _doc("생물교육과, 공지('2027학년도 1학기 생물교육과 다전공 선발 안내')", "https://biologyedu.snu.ac.kr/category/board-62-GN-R8t115bH-20210421170820/", "글 10266의 부전공 칸(2026-09-22)")
_BIO_TWO = "M1878.000200 생명과학교육론 3; M1878.000100 생명과학 교재연구 및 지도법 3"
BIOLOGY = {
    "credits": [(ALL, {"minor": 21}, {"single": "확인", "parallel": "확인", "double": "확인", "minor": "확인"}, (BIO_RULE,))],
    "rows": {
        "edu-bio-basic": {"also": ("double",), "sources": (BIO_RULE,)},
        "edu-bio-subjedu": sure("교과교육 3과목 8학점 이상: 과학논리 및 논술, 생명과학교육론, 생명과학 교재연구 및 지도법, 생명과학교재론, 탐구학습과 생명과학실험 지도 중 이수",
                                courses=courses(f"700.401A 과학논리 및 논술 2; {_BIO_TWO}; M1878.000300 생명과학교재론 3; M1878.000500 탐구학습과 생명과학실험 지도 3"),
                                also=("double",), src=(BIO_RULE,)),
        "edu-bio-double": whole("double", 52, "복수전공 52학점 이상: 기본이수과목 21학점 이상과 교과교육 8학점 이상 포함", src=(BIO_RULE,)),
        "edu-bio-minor": {"status": "부분", "min_credits": 21, "src": (BIO_RULE, BIO_SELECT),
                          "text": "부전공 21학점 이상. 교원자격증은 발급되지 않음. 2008년 규정의 기본이수과목 14학점 이상과 교과교육 6학점(생명과학교육론, 생명과학 교재연구 및 지도법)도 이수해야 하는지는 학과에 확인 필요"},
        "edu-bio-foreign-unknown": sure("외국어 진행 강좌 9학점 이상(전공 3학점 포함)", min_credits=9, foreign=_LANG_9, src=(BIO_RULE,)),
        "edu-bio-thesis-unknown": sure("졸업논문: 4학년 1학기 초(3월)에 지도교수를 신청해 1년 동안 지도를 받고, 4학년 2학기 말(12월)에 공개 발표. 발표 한 달 전에 중간 보고서를 제출. "
                                       "조기졸업을 하려면 3학년 2학기 초(9월)에 지도교수를 신청", src=(BIO_RULE,)),
    },
    "new": [{"after": "edu-bio-double", "years": ALL, "sources": (BIO_RULE,), "row": row(
        "edu-bio-double-core", "double", "double", "복수전공 필수 6학점: 생명과학교육론, 생명과학 교재연구 및 지도법", _BIO_TWO, 2, 6, name="복수전공 필수")}],
    "asked": {"부전공 제공 여부": "부전공 때 2008년 규정의 기본이수과목 14학점과 교과교육 6학점도 들어야 하는지", "졸업논문·졸업시험 여부": None, "교과교육 지정 과목": None,
              "다른 전공 병행 시 52학점": "다른 전공 병행(52학점) 때 전필 구성"},
}

HIS_RULE = _doc("역사교육과, 복수전공·부전공 관련 규정", "https://histoedu.snu.ac.kr/다전공/", "'2023학년도 이후 진입생'과 '2019~2022학년도 진입생'의 복수전공, 부전공 표")
_HIS_MINOR = ("712.201 서양사교육강독 3; 712.202 국사교육강독 3; 712.211 한국고대사 3; 712.231 서양고대사 3; 712.301 역사교육론 3; 712.312 한국근세사 3; M1858.000200 아시아사교육강독 3; "
              "M1858.001200 동아시아고중세사 3")
_HIS_REST = "; 712.303 역사적 사고와 논술 2; M1858.001100 역사논문세미나 3; 712.401 세계사교재연구 및 지도법 3; 712.402 국사교재연구 및 지도법 3; M1858.000800 역사연구의 새로운 동향 3"
_HIS_PERIOD = ("712.215 한국근대사 3; 712.232 서양중세사 3; 712.233B 서양근대사 3; 712.311 한국중세사 3; 712.317 한국현대사 3; 712.332A 20세기현대사 3; M1858.001300 동아시아근세사 3; "
               "M1858.001400 동아시아근현대사 3")
_HIS_TOPIC = ("700.322A 한국문화사 3; 712.223 아시아지역사특강 3; 712.302A 역사와 역사교육 3; 712.316 한국사회경제사 3; M0000.028700 세계사의 이해 3; M1858.000700 동아시아사상사 3; "
              "M1858.000900 한국의 정치사상과 제도 3; M1858.001500 통합사회교육론 3; M1858.001600 한국사교육자료탐구 3")
_HIS_DOUBLE = "복수전공 필수 13과목 38학점: 전공필수 10과목 29학점과 세계사교재연구 및 지도법, 국사교재연구 및 지도법, 역사연구의 새로운 동향"
_HIS_OLD = ". 2019~2022학년도에 진입했으면 동아시아고중세사 대신 동아시아근대사"
_HIS_ALT = " ~ M1858.000300"


def _his_rows(years: tuple, period: str, topic: str) -> list[dict]:
    """복수전공의 시대사와 분류사. 2022학번까지는 2019~2022학년도 진입 표의 과목도 센다"""
    return [{"after": "edu-his-double", "years": years, "sources": (HIS_RULE,), "row": r} for r in (
        row("edu-his-double-period", "double", "double", "시대사 9학점(3과목)", _HIS_PERIOD + period, 3, 9),
        row("edu-his-double-topical", "double", "double", "분류사 6학점(2과목)", _HIS_TOPIC + topic, 2, 6))]


HISTORY = {
    "rows": {
        "edu-his-double": [
            {"years": (2023, 2026), **core(13, 38, _HIS_DOUBLE, _HIS_MINOR + _HIS_REST, name="복수전공 필수", src=(HIS_RULE,))},
            {"years": (2019, 2022), **core(13, 38, _HIS_DOUBLE + _HIS_OLD, _HIS_MINOR + _HIS_ALT + _HIS_REST, name="복수전공 필수", src=(HIS_RULE,))}],
        "edu-his-minor": {"years": (2019, 2022), "courses": courses(_HIS_MINOR + _HIS_ALT), "src": (HIS_RULE,),
                          "text": "부전공 36학점: 전공필수 8과목 24학점 + 전공선택 12학점(교재연구 1과목 3학점, 시대사 2과목 6학점, 분류사 1과목 3학점)" + _HIS_OLD},
        "edu-his-thesis": {"text": "졸업논문: 역사논문세미나(전공필수)에서 작성. 주전공 학생의 제출 규정은 공개된 자료에서 확인되지 않음"},
    },
    "new": [
        *_his_rows((2023, 2026), "", ""),
        *_his_rows((2019, 2022), "; M1858.000100 동아시아중세사 3; M1858.000500 동아시아현대사 3", "; M1858.001000 한국사 자료탐구 3"),
        {"after": "edu-his-double", "years": ALL, "sources": (HIS_RULE,), "row": row("edu-his-double-thesis", "thesis", "double", "졸업논문: 졸업하는 학기에 제출")},
        {"after": "edu-his-double", "years": ALL, "sources": (HIS_RULE,), "row": row(
            "edu-his-prereq", "rule", "single parallel double minor", "국사교육강독 선이수: 초급한문 1 또는 초급한문 2")}],
    "asked": {"복수전공 전공선택 24학점과 세부 합": None},
}

ENGED = "https://engedu.snu.ac.kr/05_sub/5c_sub01.php?mode=view&number="
ENG_PLAN = _doc("영어교육과, 공지('2026학년도 2학기 다전공자 선발 계획 알림') 첨부 발표 자료", ENGED + "92&page=1", "첨부 발표 자료 10쪽 복수전공(2026-03-19)")
ENG_MINOR = {**ENG_PLAN, "locator": "첨부 발표 자료 11쪽 부전공(2026-03-19)"}
ENG_READ = _doc("영어교육과, 공지('다전공 선발 계획 안내')", ENGED + "69&page=1", "본문 3번 영어독해")
ENGLISH = {
    "credits": [(ALL, {}, {"double": "확인"}, (ENG_PLAN,)), (ALL, {}, {"minor": "확인"}, (ENG_MINOR,))],
    "rows": {
        "edu-eng-core": core(12, 33, "전공필수 12과목 33학점. 2024년 전공별 교과목 목록에는 영어독해도 전공필수로 표시되어 있음", also=("double",), sources=(ENG_PLAN,)),
        "edu-eng-double": whole("double", 52, "복수전공 52학점 이상: 전공필수 12과목 33학점, 전공선택 19학점 이상", src=(ENG_PLAN,)),
        "edu-eng-minor": sure("부전공 21학점 중 전공필수 15학점(5과목) 이상", min_count=5, min_credits=15, courses_of="edu-eng-core", name="부전공 필수", src=(ENG_MINOR,)),
        "edu-eng-thesis-unknown": {"text": "주전공 학생의 졸업논문과 졸업시험 요건: 공개된 자료에서 확인되지 않음", "sources": (ENG_PLAN,)},
    },
    "new": [
        {"after": "edu-eng-double", "years": ALL, "sources": (ENG_READ,), "row": row(
            "edu-eng-second-reading", "major_required", "double minor", "영어독해: 졸업 전까지 반드시 이수. 영미어문교육의 기초와 같은 과목", "M1848.000500 영어독해 3", 1, 3)},
        {"after": "edu-eng-double", "years": ALL, "sources": (ENG_PLAN,), "row": row("edu-eng-double-thesis", "thesis", "double", "졸업논문: 제출해 심사를 통과해야 함")}],
    "asked": {"영어독해 포함 여부": "주전공 학생도 영어독해가 전공필수인지", "졸업논문·졸업시험 여부": "주전공 학생의 졸업논문, 졸업시험 여부", "복수·부전공 필수 과목": None},
    "notes": [((2025, 2026), "전공필수 12과목 33학점은 학과의 다전공 선발 계획(2026년 3월)으로 확인했다(update230). 교양은 2025학번과 2026학번이 같다.")],
}


ED_DOC = _doc("교육학과, 학부 > 다전공", "https://learning.snu.ac.kr/다전공/", "복수전공, 부전공 항목")
EDU_ED = {
    "credits": [(ALL, {}, {"double": "확인", "minor": "확인"}, (ED_DOC,))],
    "asked": {"다른 전공 병행 시에도 62학점인지": None, "다른 전공 병행 시 전공 학점": None},  # 학과 글 '복수전공 여부와 무관함'(official_credits.TEXTS)
    "rows": {
        "edu-ed-core": {"also": ("double", "minor"), "sources": (ED_DOC,)},
        "edu-ed-subjedu": {"also": ("double",), "sources": (ED_DOC,)},
        "edu-ed-double": whole("double", 52, "복수전공 52학점 이상: 전공필수 6학점, 교육학 교과교육 9학점 포함. 교직 이수는 사범대학 규정을 따름", src=(ED_DOC,)),
        "edu-ed-minor": whole("minor", 21, "부전공 21학점 이상: 전공필수 6학점(교육학개론, 교육사) 포함", src=(ED_DOC,)),
    },
}

GEOED_DOC = _doc("지리교육과, 학부 졸업 기준", "https://geoedu.snu.ac.kr/학부-졸업-기준/", "다전공 항목")
GEOED_NOTICE = _doc("지리교육과, 학부 게시판('2027학년도 1학기 다전공자 및 교직연합전공 선발 계획 알림')", "https://geoedu.snu.ac.kr/category/학부-게시판/", "글 17109의 이수 방법 칸(2026-09-21)")
_GEOED = (GEOED_DOC, GEOED_NOTICE)
GEO_EDU = {
    "credits": [(ALL, {}, {"double": "확인", "minor": "확인"}, _GEOED)],
    "rows": {
        "edu-geo-double": {"text": "복수전공 52학점 이상. 지리교육과 전공필수 과목이 복수전공에도 필수인지는 공개된 자료에서 확인되지 않음", "note": None, "sources": _GEOED},
        "edu-geo-minor": {"text": "부전공 21학점 이상. 필수 과목은 공개된 자료에서 확인되지 않음", "sources": _GEOED},
    },
    "new": [
        {"after": "edu-geo-double", "years": ALL, "sources": _GEOED, "row": row("edu-geo-double-trip", "double", "double", "정기학술답사 4회 참여")},
        {"after": "edu-geo-minor", "years": ALL, "sources": _GEOED, "row": row(
            "edu-geo-minor-trip", "minor", "minor", "정기학술답사 3회 참여. 수업에서 가는 답사로 5일까지 대체 가능")}],
}

PE = "https://sports.snu.ac.kr/"
PE_RULE = _doc("체육교육과, 학부 > 교과과정(학번별 졸업 내규 요약)", PE + "교과과정/", "'2021~ 2023', '2024~' 체육교육과 학사과정 이수 내규 표, '2021학번 이후' 항목, 전공 이수 학점", "2026-12-24")
PE_GRAD = _doc("체육교육과, 2024학번 졸업내규(졸업사정 자가진단표, ‘체육교육과 졸업 내규(2021학번-)’)", PE + "wp-content/uploads/sites/185/2026/04/2024학번-졸업내규.pdf", "외국어 진행강좌 칸, 졸업실기 칸")
_PE = {"years": (2021, 2026), "status": "확인", "sources": (PE_RULE,)}  # 2021학번부터 값이 같다(2024학번부터의 표는 교직만 다름)
# 전공 실기: 학과가 연 1학점 과목 가운데 강의 없이 실습만 2시간인 것 모두(2021~2026학년도 편람의 강의와 실습 시간). '전공 실기과목을 총 21개 이상'이라 과목 수와 학점이 같다.
# 2학점인 야외활동과 아웃도어 스포츠(강의 1시간), 실험 과목은 들지 않는다
PE_PRACTICE = courses(
    "722.202A 육상 1(트랙) 1; 722.206A 육상 2(필드) 1; 722.203B 기계체조 1(마루운동) 1; 722.207B 기계체조 2(뜀틀, 철봉) 1; 722.204 수영 1 1; 722.225A 특별활동 1; "
    "722.102 한국무용입문 1; 722.103 현대무용입문 1; 722.208 빙상 1; 722.212 수영 2 1; 722.238A 농구 1; 722.239A 배구 1; 722.240A 축구 1; 722.241A 한국무용 1; 722.243A 교육무용 1; "
    "722.250A 현대무용 1; 722.253 태권도 1; 722.257A 탁구 1; 722.258A 테니스 1; 722.259A 체력육성 1; 722.262 전통무예 1; 722.263 요트 1; 722.264 국궁 1; 722.300 수상안전 및 구급법 1; "
    "722.303B 인문적스포츠 1; 722.318 핸드볼 1; 722.328 하키 1; 722.333 발레 1; 722.336 양궁 1; 722.337 럭비 1; 722.339 유도 1; 722.350A 배드민턴 1; 722.351A 스키 1; "
    "722.353A 윈드서핑 1; 722.354 댄스스포츠 1; 722.355 택견 1; 722.402A 건강체조 1; 722.437 야구 1; 722.444A 골프 1; 722.449 요가 1; 722.451 스노보드 1; M1886.003500 스포츠리터러시 1")
PE_EDU = {
    "rows": {
        **{rid: _PE for rid in ("edu-pe-practical-core", "edu-pe-activity", "edu-pe-season", "edu-pe-theory-core", "edu-pe-grad-practical")},
        "edu-pe-practical-total": {**_PE, "courses": PE_PRACTICE, "text": "전공 실기 21학점 이상(실기 전공필수, 특별활동, 계절 스포츠 포함)"},
        "edu-pe-theory-a": {**_PE, "extra": None, "courses": courses("722.205A 체육사·철학 3; 722.329A 스포츠사회학 3; 722.230B 체육측정평가 3; M1886.002300 운동학습및심리-스포츠심리 3 ~ M1886.004100")},
        "edu-pe-theory-b": {**_PE, "extra": None, "courses": courses("722.301 운동생리학 3; 722.341 운동역학 3; 722.400 특수체육 3; 722.244A 건강교육 3; M1886.002400 운동학습및심리-운동학습 3 ~ M1886.004200")},
        "edu-pe-foreign": [{**_PE, "years": (2021, 2023)}, {**_PE, "years": (2024, 2026), "sources": (PE_RULE, PE_GRAD)}],
        "edu-pe-thesis-unknown": {"type": "rule", "status": "부분", "note": None, "src": (PE_RULE, PE_GRAD), "text": "졸업논문: 학과의 이수 내규에는 졸업논문 요건이 적혀 있지 않음"},
    },
    "new": [{"after": "edu-pe-theory-b", "years": (2021, 2026), "sources": (PE_RULE,), "row": row(
        "edu-pe-theory-one", "rule", "single parallel", "운동학습 및 제어, 스포츠심리학은 모두 이수해도 1과목만 인정(2021학번부터)")}],
    "asked": {"2025학번 졸업내규(2024학번": None, "전공 실기 21이": None, "스포츠학입문·기계체조 2 전필 여부": None},
}


# ---------------------------------------------------------------- 사회과학대학, 인문대학

GEOG = _doc("지리학과, 학부 교과과정", "https://geog.snu.ac.kr/sub02/sub02.php", "졸업 기준표, '지리학과 전공필수 교과목', 다전공 이수 학점")
GEOG_RECOG = _doc("지리학과, 학부 교과과정", "https://geog.snu.ac.kr/sub02/sub02.php", "타 학과 과목 인정, 졸업요건, 학부 일정")
_GEOG_2 = "평점평균 2.0 이상"
GEOGRAPHY = {
    "split": (2023, 2026),
    "credits": [((2025, 2026), {}, {"single": "확인", "parallel": "확인"}, (GEOG,)), (ALL, {}, {"double": "확인", "minor": "확인"}, (GEOG,))],
    "rows": {
        "geog-core": [
            {"years": (2026, 2026), **sure("2026학번부터 전공필수로 지정된 과목이 없음", type="rule", applies_to=["single", "parallel", "double", "minor"], min_count=None,
                                           min_credits=None, courses=[], src=(GEOG,))},
            {"years": (2024, 2025), **sure("전공필수(2024~2025학번): 자연지리학개론 3학점", also=("double", "minor"), sources=(GEOG,))},
            {"years": (2019, 2023), **sure("전공필수 2과목 6학점(2008~2023학번): 공간정보분석 1: 통계모형, 지리공간의 역사와 사상", also=("double", "minor"), sources=(GEOG,))}],
        "geog-double": [{"years": y, **whole("double", 39, f"복수전공 39학점 이상({w}). {_GEOG_2}", src=(GEOG,))}
                        for y, w in (((2026, 2026), "2026학번부터 전공필수 과목 없음"), ((2019, 2025), "전공필수 과목 포함"))],
        "geog-minor": [{"years": y, **whole("minor", 21, f"부전공 21학점 이상({w}). {_GEOG_2}", src=(GEOG,))}
                       for y, w in (((2026, 2026), "2026학번부터 전공필수 과목 없음"), ((2019, 2025), "전공필수 과목 포함"))],
        # 사회과학 고전강독 7 은 다른 학과가 여는 과목인데 지리학과 전공선택이다. 목록에 적힌 과목은 전공 학점으로 센다. 지리교육과 과목은 한도가 있다(requirement_accepts)
        "geog-recog": [{"years": years, **sure(
            f"다른 학과 과목의 전공선택 인정: 지리교육과 전공 과목은 {limit}. 교직 과목(지리교과교육론, 지리교과 교재 및 연구법, 지리교과 논리 및 논술, 지리교육평가론)은 제외. "
            "사회과학 고전강독 7은 부전공도 인정. 지리학과 대학원 과목은 3학년부터 학과장의 승인을 받아 6학점까지 인정",
            type="rule", applies_to=["single", "parallel", "double", "minor"], courses=courses("M2170.007200 사회과학 고전강독 7 3"), src=(GEOG_RECOG,))}
                       for years, limit in (((2019, 2022), "주전공과 복수전공에서 9학점까지 인정되고 부전공에서는 인정되지 않음"),
                                            ((2023, 2026), "단일전공에서만 6학점까지 인정"))],
        "geog-thesis": sure("졸업논문: 졸업하는 학기에 제출해 합격해야 함. 학과 공지는 4월 초와 10월 초, 제출은 6월과 12월의 둘째~셋째 주", also=("double",), src=(GEOG_RECOG,)),
    },
    "asked": {"복수·부전공·전선 인정 학과내규와 학번별 차이": None, "2025·2026학번 내규 변경 여부": None, "2024·2025학번 전필이 자연지리학개론 하나뿐인지": None,
              "복수·부전공 내규(필수 과목)": None, "전공선택 인정과목 목록": None, "졸업논문 요건": None},
    "notes": [((2025, 2026), "학과 홈페이지의 학부 교과과정으로 전공필수, 전공 학점, 졸업논문을 확인했다(update230)."),
              ((2019, 2023), "복수전공, 부전공과 타 학과 인정은 학과 홈페이지의 학부 교과과정으로 확인했다(update230).")],
    "changes": [(None, {"entry_year": 2026, "basis": "입학 연도", "what": "전공필수 과목이 없어짐(2025학번까지는 자연지리학개론)", "status": "확인"})],
}

FRE_MAJOR = _doc("불어불문학과, 전공 안내", "https://www.snufrance.com/home/college/major.asp", "전공필수교과목, 복수전공과 부전공 이수 요건")
FRE_COURSE = _doc("불어불문학과, 교과목", "https://www.snufrance.com/home/college/course.asp", "전공필수 표시(별표)")
_FRE = "프랑스어의 구조와 의미, 프랑스텍스트분석 입문, 프랑스텍스트분석 심화"
FRENCH = {
    "credits": [(ALL, {}, {"double": "확인", "minor": "확인"}, (FRE_MAJOR,))],
    "rows": {
        "fre-core-2026": core(3, 9, f"전공필수 3과목 9학점: {_FRE}", "M1239.000900 프랑스어의 구조와 의미 3; M1239.001000 프랑스텍스트분석 입문 3; M1239.001300 프랑스텍스트분석 심화 3",
                              src=(FRE_MAJOR, FRE_COURSE)),
        "fre-core-2024": {"text": "전공필수 3과목(2019~2025학번): 프랑스어문법과 작문, 프랑스문학개론 1, 프랑스어학개론 2. "
                                  f"학과 홈페이지의 현재 전공필수는 {_FRE}이며, 이전 학번에 적용되는 기준은 적혀 있지 않음", "sources": (FRE_MAJOR,)},
        "fre-minor": whole("minor", 21, "부전공 21학점 이상(전공필수 과목 포함)", src=(FRE_MAJOR,)),
    },
    "new": [{"after": "fre-minor", "years": ALL, "sources": (FRE_MAJOR,), "row": row(
        "fre-double-other", "double", "double",
        "졸업논문작성법 세미나 참석(복수전공)")}],
    "asked": {"병행 42·복수전공 학점": None, "병행 42학점·복수전공 학점(39?)·부전공 필수": None},
    "notes": [((2026, 2026), "전공필수 세 과목은 학과 홈페이지로 확인했다(update230). 몇 학번부터인지는 적혀 있지 않아, 새 과목이 열린 2026학번부터로 둔다.")],
    "changes": [("전필 개편(새 전필 M1239.000900", {"what": "전공필수가 프랑스어의 구조와 의미(M1239.000900), 프랑스텍스트분석 입문(M1239.001000), 프랑스텍스트분석 심화(M1239.001300) "
                                                "세 과목으로 바뀜. 104.305 는 빠졌다. 몇 학번부터인지는 학과 홈페이지에 없다", "status": "부분"})],
}


NO_CAP = "몇 학점까지 인정되는지는 공개된 자료에서 확인되지 않음"  # 채울 것이 없는 인정 과목 줄(이수 규칙으로 보인다)
KORLIT_DOC = _doc("국어국문학과 졸업요건(국문판, 수정 2026-02-19)", "https://korean.snu.ac.kr/졸업요건/", "주전공 학생, 복수전공 학생, 부전공 학생 항목")
KORLIT = {
    "rows": {
        "kor-elective-credit": {"type": "rule", "text": f"전공선택으로 인정되는 다른 학과 과목: 고전문헌번역연습 1. {NO_CAP}"},
        "kor-minor-core": sure("부전공 21학점 이상(전공필수 4과목 12학점 포함). 부전공 과목의 평점평균 2.0 이상", src=(KORLIT_DOC,)),
        "kor-double-extra": whole("double", 39, "복수전공 39학점 이상(전공필수 4과목 12학점 포함). 복수전공 과목의 평점평균 2.0 이상", src=(KORLIT_DOC,)),
        # 영문판(2023년)과 논문 일정이 달라 한국어판을 따른다. 주전공의 전공 평점 2.0 은 공통 '졸업 평점' 줄이 보인다
        "kor-fieldtrip": sure("학술답사: 1회 이상 참여. 매년 1학기(4월 말~5월 초)에 진행", src=(KORLIT_DOC,)),
        "kor-thesis": sure("졸업논문: 3월과 9월에 지도교수 면담, 4월 말과 10월 말에 요약문 제출, 6월 초와 12월 초에 발표회, 6월 말과 12월 말에 최종본 제출. 졸업하는 학기에 발표하는 것이 원칙. "
                           "고전문헌번역연습 1의 역주 과제로 대체할 수 있음", src=(KORLIT_DOC,)),
    },
    "asked": {"부전공 필수 4과목(학과 국문판)": None, "2025학번 부전공에도 필수 4과목": None, "학술답사 필요 횟수": None, "고전번역 세미나 1": None},
}

GER_RULE = _doc("독어독문학과, 공지('졸업규정')", "https://german.snu.ac.kr/공지사항/list/?category1=졸업&mod=document&uid=1186", "졸업요건 2)와 3), 전필과목, 독일어 자격증, 독어독문학특강")
HUM_DUTY = _doc("독어독문학과, 공지('졸업규정')", "https://german.snu.ac.kr/공지사항/list/?category1=졸업&mod=document&uid=1186", "인문대학 졸업이수 의무사항 표의 학사과정 이수학점 칸(2011학번부터)", "2026-12-24")
GER_MULTI = _doc("독어독문학과, 공지('다전공 선발 관련 안내')", "https://german.snu.ac.kr/공지사항/list/?category1=학사&mod=document&uid=2433", "4번 복수전공, 부전공 이수")
_GER_CERT = "독일어 자격증 B2 이상 제출: SNULT 65점 이상, FLEX 652점 이상, 괴테 시험, TestDaF 중 하나. "
_GER_WHEN = "졸업하려는 학기의 앞 학기까지 제출해야 졸업을 신청할 수 있음. C1 미만은 입학한 뒤에 취득한 것만 인정"


def _ger_cert(years: tuple, text: str) -> dict:
    return {"years": years, **sure(text, also=("double",), min_count=None, min_credits=None, courses=[], name="독일어 자격증", src=(GER_RULE,))}


GERMAN = {
    "credits": [(ALL, {}, {"single": "확인", "double": "확인", "minor": "확인"}, (GER_RULE, GER_MULTI)), ((2025, 2026), {}, {"parallel": "확인"}, (HUM_DUTY,))],
    "rows": {
        "ger-core": {"also": ("minor",), "sources": (GER_RULE,)},
        "ger-core-2026": {"also": ("minor",), "sources": (GER_RULE,)},
        # 인문대 공통의 외국어시험 대체 과목이 적혀 있던 줄. 지금 졸업규정에는 그 자리에 자격증이 있다
        "ger-exam": [_ger_cert((2021, 2026), _GER_CERT + "괴테 시험 B2는 네 영역 평균 70점 이상이면서 영역마다 60점 이상, TestDaF는 영역마다 3 이상이면서 합계 14 이상. " + _GER_WHEN),
                     _ger_cert((2019, 2020), _GER_CERT + _GER_WHEN)],
        "ger-thesis": sure("졸업논문 제출. 독어독문학특강을 이수해야 작성할 수 있음", src=(GER_RULE,)),
        "ger-minor": whole("minor", 21, "부전공 21학점 이상(전공필수 3과목 포함). 입학한 학번의 전공필수가 아닌 과목은 전공필수로 인정되지 않음", src=(GER_RULE, GER_MULTI)),
    },
    "new": [
        {"after": "ger-thesis", "years": ALL, "sources": (GER_RULE,), "row": row(
            "ger-special", "major_required", "single parallel double", "독어독문학특강 3학점: 졸업논문을 쓰려면 반드시 이수. 2학기에 열리고 5학기째부터 수강", "M1241.000200 독어독문학특강 3", 1, 3)},
        {"after": "ger-thesis", "years": ALL, "sources": (GER_RULE,), "row": row(
            "ger-german-taught", "other", "single parallel double", "독일어 진행 강좌: 외국어 진행 강좌 3과목 중 1과목 이상을 독일어 진행 강좌로 이수")}],
    "asked": {"외국어시험(#)": None, "복수·부전공 필수 과목(학번별": None, "2025학번 전공필수(옛": None, "외국어시험·졸업논문": None, "복수·부전공 필수과목": None, "외국어진행 3과목에 전공": None},
    "changes": [(None, {"entry_year": 2027, "basis": "입학 연도", "status": "확인",
                        "what": "전공필수의 고급독일어 1 자리에 독일문화란 무엇인가(2027년 2학기에 새로 열릴 예정)가 들어옴"})],
}

LING_DOC = _doc("언어학과 이수규정(국문, 수정 2025-12-04)", "https://linguist.snu.ac.kr/교육/학부/이수규정/", "복수전공, 부전공 항목")
LINGUISTICS = {
    "rows": {
        "ling-core": {"also": ("double", "minor"), "sources": (LING_DOC,)},
        "ling-double-minor": whole("double", 39, "복수전공 39학점 이상(전공필수 4과목 12학점 포함)", src=(LING_DOC,)),
    },
    "asked": {"복수·부전공 전공필수(4과목": None},
}

CHN_DOC = _doc("중어중문학과 이수안내(학부)(수정 2026-02-10)", "https://snucll.snu.ac.kr/입학·전공진입/", "주전공, 다전공, 졸업신청 항목")
CHINESE = {
    "rows": {
        # 요건인지 알 수 없는 줄이 채우지 못한 요건으로 남지 않게 '이수 규칙'으로 옮긴다
        "chn-exam": {"type": "rule", "status": "부분", "courses": [], "note": None, "sources": (CHN_DOC,),
                     "text": "중국어시험과 한문시험: 2024년 전공별 교과목 목록에 시험을 대체하는 과목이 표시되어 있으나, 학과의 현재 이수 안내에는 시험 요건이 없음"},
    },
    "drop": {"chn-multi-extra": ALL},  # 외국어 1과목(C- 이상), 소그룹 고전원전읽기, 외국어 진행 강좌 3과목은 인문대학의 줄이 계산한다(requirement_chosen)
    "new": [{"after": "chn-exam", "years": ALL, "sources": (CHN_DOC,), "row": row(
        "chn-minor", "minor", "minor", "부전공 21학점 이상(전공필수 포함). 평점평균 2.0 이상", credits=21, name="부전공 전체 학점", sum={"of": "major"})}],
    "asked": {"중국어시험·한문시험이 2025학번": None},
}


PSY = "https://psych.snu.ac.kr/"
PSY_CURR = _doc("심리학과, 학부 교과과정", PSY + "undergrad/curriculum", "졸업요건, 복수전공, 부전공, 타 학과 개설 전공선택 인정 과목")
PSY_FAQ = _doc("심리학과, 자주 묻는 질문", PSY + "faq", "복수전공, 부전공 질문")
PSY_ADMIN = _doc("심리학과, 학사행정", PSY + "undergrad/admin", "복수전공 졸업요건")
# 9학점까지만 전공인 과목이라 목록에 적지 않고(적으면 한도 없이 센다) 인정 규칙으로 센다(requirement_accepts)
_PSY_RECOG = ("다른 학과의 전공선택 인정 과목: 주전공과 복수전공은 9학점까지 인정되고 부전공은 인정되지 않음. 2022년 1학기부터 S/U로 수강한 과목은 제외. 인정 과목은 심리언어학, 언어장애 및 치료, 과학철학, 언어철학, "
              "심리철학, 종교심리학, 예술심리학, '가족, 생애, 현대사회', 문화와 심리, 마음의 진화와 문화, 광고론, 설득커뮤니케이션, 대인커뮤니케이션, 인간행동과 사회환경, 아동복지론, 소비자행동, 인사관리, "
              "인공지능, 뇌-마음-행동, 뇌와 계산, 표본설계 및 조사실습. 2023년 1학기에 수강한 것부터는 조직행위론, 마케팅 애널리틱스, 소비자심리의 이해도 인정. "
              "사회과학 고전강독 6은 부전공도 전공선택으로 인정")
PSYCHOLOGY = {
    "credits": [(ALL, {}, {"double": "확인", "minor": "확인"}, (PSY_CURR, PSY_FAQ))],
    "rows": {
        "psy-elective": sure("전공선택 33학점 이상(전공필수 6학점과 합해 39학점)", sum={"of": "major", "cls": ["전선"]}, src=(PSY_CURR,)),
        "psy-double": whole("double", 39, "복수전공 39학점 이상: 전공필수 6학점, 전공선택 33학점 이상. 다른 학과의 인정 과목은 9학점까지, 교류 학점과 합해 18학점까지 인정", src=(PSY_CURR, PSY_FAQ)),
        "psy-minor": sure("부전공 필수: 심리학개론 3학점. 부전공 21학점과 별도로 이수하며, 전공필수 과목은 이수하지 않아도 됨", min_count=1, min_credits=3,
                          courses=courses("E11.146 심리학개론 3 ~ 045.012"), name="부전공 필수", src=(PSY_CURR, PSY_FAQ)),
        "psy-thesis": sure("졸업논문 제출: 논문을 지도한 교수의 승인을 받아야 함", also=("double",), src=(PSY_CURR, PSY_ADMIN)),
    },
    "new": [
        {"after": "psy-minor", "years": ALL, "sources": (PSY_CURR, PSY_FAQ), "row": row(
            "psy-minor-total", "minor", "minor", "부전공 21학점 이상: 심리학과 전공 과목에서 이수(심리학개론 제외)", credits=21, name="부전공 전체 학점", sum={"of": "major", "not": ["E11.146"]})},
        {"after": "psy-elective", "years": ALL, "sources": (PSY_CURR,), "row": row(
            "psy-recog", "rule", "single parallel double minor", _PSY_RECOG, "M2170.007100 사회과학 고전강독 6 3")}],
    "asked": {"2025·2026학번 내규 변경": None, "단일전공(60) 세부와 타학과": "단일전공(60학점)의 전공선택 세부", "2025학번 전필·전선": None, "타학과 개설 심리학 전공선택": None, "심리학개론 3학점이": None,
              "졸업논문 요건": None},
    "notes": [((2025, 2026), "학과 홈페이지의 학부 교과과정과 자주 묻는 질문으로 복수전공, 부전공, 졸업논문, 다른 학과 인정 과목을 확인했다(update230). "
                             "심리학개론(부전공 필수)은 2025년 1학기부터 번호가 E11.146이다(옛 045.012, 교양).")],
}

PSIR = _doc("정치외교학부, 졸업/이수규정(교양/전공이수규정)", "https://psir.snu.ac.kr/view/undergraduate/liberal-arts", "전공 이수규정, 전공선택 가군, 나군, 다군 표, 전공선택 인정교과목")


def _psir(p: str, major: str, **da) -> dict:
    """정치학전공과 외교학전공. 이수규정은 2018학년도 입학자부터 한 가지다"""
    return {
        "rows": {
            f"{p}-ga": sure("학부 공통 전공선택 가군(사상, 역사, 기초) 6학점 이상", more=courses("M1319.001400 국제관계사 1 3; M1319.001500 국제관계사 2 3"), sources=(PSIR,)),
            f"{p}-na": sure("학부 공통 전공선택 나군(각국 정치 및 외교정책, 지역연구) 6학점 이상",
                            more=courses("M3715.000100 유럽 포퓰리즘 3; 2021.301 유럽지역학입문1 3; 2021.401 유럽지역통합이론 3"), sources=(PSIR,)),
            f"{p}-da": sure(f"전공선택 다군(세부전공) 중 {major} 개설 과목 6학점 이상", sources=(PSIR,), **da),
            f"{p}-parallel": sure("다른 전공 병행: 전공 39학점 이상(전공필수 9학점과 가군, 나군, 다군 포함)", sum={"of": "major"}, name="전공 학점", sources=(PSIR,)),
        },
        "drop": {f"{p}-parallel": (2019, 2024)},  # 전공 학점 줄(major-total)이 병행 39학점도 센다
        "new": [{"after": f"{p}-single", "years": ALL, "sources": (PSIR,), "row": row(
            f"{p}-recog", "rule", "single parallel double",
            "다른 학과의 전공선택 인정 과목: 6학점까지 인정되고, 학부 개설 전공을 39학점 이상 이수하면 9학점까지 인정. 가군, 나군, 다군에는 포함되지 않으며, 다른 학과의 전공과 중복해 인정되지 않음. "
            "이 과목들은 앱 계산에서 빠짐")}],
        "asked": {"가·나군·다군 최소 학점": None, "타과 인정 한도": None, "사회과학 고전강독 1·2": None},
        "notes": [((2025, 2026), "학부 홈페이지의 이수규정은 2018학년도 입학자부터라 2026학번까지 같다. 가군, 나군, 다군의 최소 학점은 이 규정의 6학점이다(update230).")],
    }


DIPLOMACY = _psir("psir-ir", "외교학전공")
DIPLOMACY["asked"]["가·나·다군 최소 학점(누리집"] = None
POLITICS = _psir("psir-ps", "정치학전공", more=courses("216A.413 국가론 3"))


# ---------------------------------------------------------------- 농업생명과학대학

RSE = _doc("지역시스템공학전공, 학번별 이수표준형태(2020~2026학번, PDF)",
           "https://ageng.snu.ac.kr/wp-content/uploads/sites/396/2026/11/%ED%95%99%EB%B2%88%EB%B3%84-%EC%9D%B4%EC%88%98%ED%91%9C%EC%A4%80%ED%98%95%ED%83%9C_20202026%ED%95%99%EB%B2%88-1.pdf",
           "학번별 표의 전공필수, 필수전선, 전공 합계와 다전공 주석")
_RSE_CREDITS = (((2026, 2026), 65), ((2024, 2025), 71), ((2020, 2023), 68))
RURAL = {
    "split": (2020, 2026),
    "credits": [x for y, n in _RSE_CREDITS for x in ((y, {"single": n, "parallel": n}, {"single": "확인", "parallel": "확인", "double": "충돌"}, (RSE,)),)],
    "rows": {
        "rse-core": [
            {"years": (2026, 2026), **core(20, 58, "전공필수 20과목 58학점(2026학번)",
                                           "457.002 측량학 및 실습 3; 5272.201 응용공학수학 1 3; 5272.211 정역학 3; 5272.212 지역컴퓨터설계 3; 5272.202 응용공학수학 2 3; 5272.221 환경유체역학 3; "
                                           "5272.222 응용소프트웨어공학 3; 457.003 수문학 및 실험 3; M1708.000100 수처리공학 및 실험 3; 5272.312 응용시설구조공학 3; 5272.321A 토질역학 및 실험 3; "
                                           "M1708.000400 지역기후시스템공학 3; 457.001 수리학 및 실험 3; 457.004 철근콘크리트공학 3; 5272.325 지역수자원시스템공학 2; 5272.414 생물환경조절공학 및 실험 3; "
                                           "M1708.000300 관개배수공학 및 실습 3; 5272.416 지역시스템공학 2; 5272.415 지역기반조성공학 및 설계 3; 5272.423 그린지역계획론 3", src=(RSE,))},
            {"years": (2024, 2025), **core(22, 64, "전공필수 22과목 64학점(2024~2025학번)", src=(RSE,))},
            {"years": (2020, 2023), **core(21, 61, "전공필수 21과목 61학점(2020~2023학번)", src=(RSE,))},
            {"years": (2019, 2019), "note": "학번별 이수표준형태에 2019학번 표가 없다."}],
        "rse-double": [{"years": y, "status": "충돌", "note": None, "sources": (RSE,),
                        "text": f"복수전공: 2024년 교과과정 해설에는 48학점, 학번별 이수표준형태에는 다전공도 {n}학점으로 적혀 있음. 어느 학점이 적용되는지는 전공에 확인 필요"}
                       for y, n in _RSE_CREDITS],
    },
    "new": [{"after": "rse-core", "years": (2020, 2026), "sources": (RSE,), "row": row(
        "rse-elective-required", "major_required", "single parallel", "전공선택 중 필수 2과목 4학점: 지역수자원시스템설계, 지역시스템설계 및 실습",
        "5272.326 지역수자원시스템설계 2; 5272.417 지역시스템설계 및 실습 2", 2, 4, name="필수 전공선택")}],
    "asked": {"수처리공학 및 실험 전필 적용 첫 학번": None, "지역기후시스템공학 신설 뒤 전필 범위": None, "1차 질문(병행 때 전필 범위": None, "2025학번 전필 범위(22과목인지": None,
              "다른 전공 병행(48) 때 전필 이수 범위": None, "학사논문연구 필수 여부": None},
    "ask": ["다른 학과 학생이 복수전공할 때의 전공 학점(2024 해설은 48, 학번별 이수표준형태는 65~71)"],
    "notes": [((2025, 2026), "학번별 이수표준형태(2020~2026학번)로 전공필수와 전공 학점을 확인했다(update230)."),
              ((2024, 2024), "학번별 이수표준형태(2020~2026학번)로 전공필수와 전공 학점을 확인했다(update230)."),
              ((2020, 2023), "학번별 이수표준형태(2020~2026학번)로 전공필수와 전공 학점을 확인했다. 수처리공학 및 실험은 2024학번부터 전공필수다(update230)."),
              ((2019, 2019), "학번별 이수표준형태에 2019학번 표가 없어 2022년 교과목 목록의 전공필수 21과목을 그대로 둔다(update230).")],
    "changes": [("수처리공학 및 실험 전필 지정", {"what": "수처리공학 및 실험 전필 지정(학번별 이수표준형태의 2024~2025학번 표). 2023학번까지는 전필이 아니다", "status": "확인"}),
                ("M1708.000400 지역기후시스템공학", {"entry_year": 2026, "basis": "입학 연도", "status": "확인",
                                             "what": "전필 20과목 58학점: 지역기후시스템공학이 들어오고 재료역학 및 실험, 지역자원보전공학 및 실습, 농촌지리정보시스템 및 원격탐사가 빠짐"})],
}


VEWD_RULE = _doc("산업인력개발학과 홈페이지 — 공지 '[필독]산업인력개발학전공 이수 규정 안내'(2020-06-23 게시, 2025학년도 내용 반영)", "https://vewd.snu.ac.kr/community/notice?bm=v&bbsidx=8304", "첨부 규정의 복수전공, 부전공 항목")
VEWD_CREDITS = _doc("산업인력개발학과 홈페이지 — 공지 '산업인력개발학전공 복수·부전공 이수학점 기준'(2017-07-27)", "https://vewd.snu.ac.kr/community/notice?bm=v&bbsidx=8198", "본문")
WORKFORCE = {
    "credits": [(ALL, {}, {"double": "확인", "minor": "확인"}, (VEWD_CREDITS, VEWD_RULE))],
    "rows": {"vewd-double-minor": {"applies_to": ["double"], "min_credits": 41, "text": "복수전공 41학점 이상. 필수 과목은 공개된 자료에서 확인되지 않음", "src": (VEWD_RULE, VEWD_CREDITS)}},
    "new": [{"after": "vewd-double-minor", "years": ALL, "sources": (VEWD_RULE,), "row": row(
        "vewd-minor", "minor", "minor", "부전공 전공필수 12학점: 6과목 중 4과목. 더 이수한 전공필수 과목은 전공선택으로 인정",
        "M1671.001500 디지털 전환 시대의 삶, 진로, 직업 3; 500.E304 농업교육학개론 3; M1671.000800 산업인력개발 통계분석 및 실습 3; 5173.302A 산업인력개발교수학습방법론 3; "
        "5173.304 산업인력양성프로그램개발 3; M1671.001000 산업인력조직개발론 3", 4, 12, name="부전공 필수")}],
    "asked": {"부전공 '전필 6과목 중 4과목(12학점) 선택'(2017 공지)이 지금도 유효한지": None, "복수·부전공 필수 과목": "복수전공 필수 과목", "2025학번 주전공 학점이 50인지": None},
}

EMS_RULE = _doc("환경재료과학전공, 규정 게시판('[전공내규]환경재료과학전공 학사내규')", "https://snuems.snu.ac.kr/category/board-267-GN-yMFeoNWW-20240104150141/", "규정 게시판 글 4610의 첨부, 4쪽 14번과 15번(2021-04-01 시행)")
MATERIALS = {
    "credits": [(ALL, {}, {"double": "확인", "minor": "확인"}, (EMS_RULE,))],
    "rows": {
        "ems-core": sure("전공필수 13과목 38학점", also=("double",), sources=(EMS_RULE,)),
        "ems-double-minor": whole("double", 48, "복수전공 48학점 이상(전공필수 과목 포함)", src=(EMS_RULE,)),
    },
    "new": [{"after": "ems-double-minor", "years": ALL, "sources": (EMS_RULE,), "row": row(
        "ems-minor", "minor", "minor", "부전공 24학점: 전공필수 과목에서 이수", credits=24, name="부전공 전체 학점", courses_of="ems-core")}],
    "asked": {"복수전공·부전공 내규": None},
}


ANI_DOC = _doc("동물생명공학전공 — 졸업요건 학부과정(2022년도)", "https://anibiotech.snu.ac.kr/index.php?hCode=EDU_03_03_08", "복수전공, 부전공 항목")
ANIMAL = {
    "credits": [(ALL, {}, {"double": "확인", "minor": "확인"}, (ANI_DOC,))],
    "rows": {
        "animal-double": whole("double", 48, "복수전공 48학점 이상. 농업생명과학대학 자연계의 학번별 교양 이수 요건도 모두 충족해야 함", src=(ANI_DOC,)),
        "animal-minor": sure("부전공 필수: 경제동물생산학 및 실습 4학점", min_count=1, min_credits=4, name="부전공 필수", src=(ANI_DOC,)),
    },
    "new": [
        {"after": "animal-minor", "years": ALL, "sources": (ANI_DOC,), "row": row(
            "animal-minor-core", "minor", "minor", "전공필수 과목 중 9학점 이상(경제동물생산학 및 실습 제외). 지정된 과목은 없음", credits=9, courses_of="animal-main-core", without=("M1702.000600",),
            name="전공필수 과목")},
        {"after": "animal-minor", "years": ALL, "sources": (ANI_DOC,), "row": row(
            "animal-minor-total", "minor", "minor", "부전공 24학점 이상: 전공필수 9학점과 경제동물생산학 및 실습 포함", credits=24, name="부전공 전체 학점", sum={"of": "major"})}],
    "asked": {"복수전공·부전공 학점과 필수 과목": None},
}

ALC_DOC = _doc("응용생물화학부 홈페이지 — 응용생명화학전공 교과과정", "https://abc.snu.ac.kr/응용생명화학전공-교과과정/", "복수전공 이수규정(2024학년도 1학기 진입생부터)")
ALC = {
    "rows": {"alc-double": {"years": (2023, 2026), **whole("double", 48, "복수전공 48학점 이상(전공필수 12과목 30학점 포함). 주전공 이수규정과 같음", src=(ALC_DOC,))}},
    "asked": {"복수전공 학점이 48인지": None},
}

AB_DOC = _doc("응용생물화학부 홈페이지 — 응용생물학전공 교과과정", "https://abc.snu.ac.kr/응용생물학전공-교과과정/", "전공 이수 규정 1항과 2항, 복수전공 이수규정(2024학년도 입학생부터)")
APPLIED_BIO = {
    "credits": [((2024, 2026), {}, {"single": "확인", "parallel": "확인", "double": "확인", "minor": "확인"}, (AB_DOC,))],
    "rows": {"ab-double": {"years": (2024, 2026), **whole("double", 39, "복수전공 39학점 이상(전공필수 6과목 18학점 포함)", src=(AB_DOC,))}},
    "asked": {"해설 표(52)": None},
}

BSE = "https://bse.snu.ac.kr/"
BSE_2025 = _doc("바이오시스템공학전공, 학사내규(2025)", BSE + "학사내규2025/", "전공 이수 조항(전공 소속 학생, 타 학부 학생)")
BSE_2026 = _doc("바이오시스템공학전공, 학사내규(2026)", BSE + "학사내규2026/", "전공 이수 조항, 표 1, 졸업논문 조항, 부칙 경과조치(2027-03-01 시행)")
_BSE_FROM = "2027년 3월 1일부터 새 학사내규 적용"
_BSE_DEEP = ("바이오시스템공학연습과 바이오시스템공학세미나 대신 바이오시스템공학 심화 연구 1(3학점)과 심화 연구 2(1학점)를 이수. 연습과 세미나를 이미 모두 이수했으면 심화 연구를 이수하지 않아도 되고 전공필수는 21학점. "
             "전공선택으로 인정되는 과목 목록과 졸업논문 절차도 바뀜")


def _bse_rule(years: tuple, roles: str, text: str, id_: str = "bse-rule-2027") -> dict:
    return {"after": "bse-multi-apply", "years": years, "sources": (BSE_2026,), "row": row(id_, "rule", roles, text)}


# 새 내규의 전공필수, 전공선택 목록, 졸업논문은 시행하는 2027년 3월 1일에 넣는다. 그때까지는 바뀔 것을 규칙으로 알린다
BIOSYSTEMS = {
    "credits": [((2025, 2026), {}, {"single": "확인", "parallel": "확인", "double": "확인", "minor": "확인"}, (BSE_2025, BSE_2026))],
    "new": [
        _bse_rule((2025, 2026), "single parallel", f"{_BSE_FROM}: 전공필수 9과목 23학점. {_BSE_DEEP}"),
        _bse_rule((2023, 2024), "single parallel", f"{_BSE_FROM}: 전공 54학점 이상, 다른 전공 병행은 42학점 이상, 전공필수 9과목 23학점. {_BSE_DEEP}"),
        _bse_rule((2019, 2022), "single parallel", "2027년 3월 1일부터 새 학사내규를 선택해 이수할 수 있음: 전공 54학점 이상, 다른 전공 병행은 42학점 이상, 전공필수 9과목 23학점. 선택하지 않으면 기존 내규 적용"),
        _bse_rule((2023, 2024), "double minor", f"{_BSE_FROM}: 복수전공 41학점과 부전공 22학점은 그대로이고, 바이오시스템공학연습과 바이오시스템공학세미나는 필수에서 빠짐", "bse-rule-2027-multi")],
    "asked": {"해설 표(60/48·48/24)": None, "심화 연구 1·2": None, "해설 표 1(60/48)과 학사내규": None},
    "changes": [(None, {"entry_year": 2023, "basis": "2027-03-01 시행", "status": "확인",
                        "what": "새 학사내규: 전공 단일 60 → 54, 병행 48 → 42(2025학번부터는 이미 같다), 전공필수에 심화 연구 1, 2(연습, 세미나와 두 짝 가운데 하나), 전공선택 목록과 졸업논문 절차. "
                                "2022학번까지는 고를 수 있다"})],
}


# ---------------------------------------------------------------- 공과대학

CEE = "https://cuee.snu.ac.kr/bbs/board.php?bo_table=sub5_1&wr_id="
CEE_CHANGE = _doc("건설환경도시공학부, 공지('복수전공 이수규정 변경 안내(2027학년도 1학기 진입자 적용)')", CEE + "4697", "표의 기존 칸과 변경 칸, 각주")
CEE_SELECT = _doc("건설환경도시공학부, 공지('2026학년도 2학기 다전공(복수·부) 선발계획 안내')", CEE + "4372", "이수방법 칸")
_CEE_DESIGN = "457.408"  # 건설시스템종합설계(전공심화 필수). 전공심화 선택 과목 수에 들지 않는다
_CEE_DOUBLE = "전공소양 10학점(4과목), 전공핵심 12학점(4과목), 건설시스템종합설계 3학점, 전공심화 15학점(5과목)"
# 복수전공 규정은 입학 연도가 아니라 복수전공에 들어간 학기로 갈린다(2027년 1학기 진입부터 설계 과목이 빠지고 전공심화가 한 과목 는다). 판은 그대로 두고 줄에 그 학기를 적는다(selected)
CIVIL = {
    "credits": [((2022, 2026), {"double": 40}, {"double": "확인", "minor": "확인"}, (CEE_CHANGE, CEE_SELECT)),
                ((2019, 2021), {"double": 39}, {"double": "확인", "minor": "확인"}, (CEE_CHANGE, CEE_SELECT))],
    "rows": {
        "cee-double": [
            {"years": (2022, 2026), **whole("double", 40, "복수전공 40학점 이상: 전공소양 4과목 10(2027년 1학기부터 진입하면 3과목 7학점), 전공핵심 4과목 12, 건설시스템종합설계 3, "
                                                           "전공심화 5과목 15(2027년 1학기부터 진입하면 6과목 18학점)", src=(CEE_CHANGE, CEE_SELECT))},
            {"years": (2019, 2021), **whole("double", 39, "복수전공 39학점 이상(건설환경 디지털 공학설계를 2학점이던 2021학년도까지 수강한 경우). 그 뒤에 수강하면 40학점 이상: "
                                                          + _CEE_DOUBLE, src=(CEE_CHANGE, CEE_SELECT))}],
        "cee-capstone": {"also": ("double",), "sources": (CEE_CHANGE,)},
        "cee-thesis": {"also": ("double",), "sources": (CEE_CHANGE,)},
        "cee-minor": whole("minor", 21, "부전공 21학점 이상: 전공핵심 12학점(4과목), 전공심화 9학점(3과목)", src=(CEE_SELECT,)),
    },
    "new": [
        {"after": "cee-double", "years": ALL, "sources": (CEE_CHANGE,), "row": row(
            "cee-double-soyang", "double", "double", "전공소양 3과목: 건설환경도시공학 개론, 재료역학 및 실험, 기초유체역학 및 실험. 재료역학과 유체역학은 학부가 인정한 대체 과목도 가능",
            "M1586.005500 건설환경도시공학 개론 1 ~ M1586.003300 457.104; 457.201 재료역학 및 실험 3; 457.204 기초유체역학 및 실험 3", 3)},
        {"after": "cee-double", "years": ALL, "sources": (CEE_CHANGE,), "row": row(
            "cee-double-design", "double", "double", "건설환경 디지털 공학설계(전공소양): 2026년 2학기까지 복수전공에 진입했으면 필수. 2027년 1학기부터 진입하면 이 과목 대신 전공심화 1과목을 더 이수",
            "M1586.003400 건설환경 디지털 공학설계 3 ~ 457.102A", 1, name="디지털 공학설계", selected=[None, "2026-2"])},
        {"after": "cee-double", "years": ALL, "sources": (CEE_CHANGE,), "row": row(
            "cee-double-core", "double", "double", "전공핵심 12학점: 8과목 중 4과목", count=4, credits=12, courses_of="cee-core-choose")},
        {"after": "cee-double", "years": ALL, "sources": (CEE_CHANGE,), "row": row(
            "cee-double-advanced", "double", "double", "전공심화 15학점: 5과목(건설시스템종합설계 제외). 2026년 2학기까지 복수전공에 진입한 경우", count=5, credits=15,
            courses_of="cee-advanced-distribution", without=(_CEE_DESIGN,), name="전공심화", selected=[None, "2026-2"])},
        {"after": "cee-double", "years": ALL, "sources": (CEE_CHANGE,), "row": row(
            "cee-double-advanced-2027", "double", "double", "전공심화 18학점: 6과목(건설시스템종합설계 제외). 2027년 1학기부터 복수전공에 진입한 경우", count=6, credits=18,
            courses_of="cee-advanced-distribution", without=(_CEE_DESIGN,), name="전공심화(2027년부터 진입)", selected=["2027-1", None])},
        {"after": "cee-double", "years": ALL, "sources": (CEE_CHANGE,), "row": row(
            "cee-double-prereq", "rule", "double", "전공심화 선이수: 선택한 전공심화 과목의 선이수 과목인 전공핵심 과목도 이수")},
        {"after": "cee-minor", "years": ALL, "sources": (CEE_SELECT,), "row": row(
            "cee-minor-core", "minor", "minor", "전공핵심 12학점: 8과목 중 4과목", count=4, credits=12, courses_of="cee-core-choose")},
        {"after": "cee-minor", "years": ALL, "sources": (CEE_SELECT,), "row": row(
            "cee-minor-advanced", "minor", "minor", "전공심화 9학점: 3과목(건설시스템종합설계 제외)", count=3, credits=9, courses_of="cee-advanced-distribution", without=(_CEE_DESIGN,), name="전공심화")}],
    "asked": {"다른 학과 학생의 복수전공(39)·부전공(21) 필수 과목": None},
    "changes": [("학부 이름 건설환경공학부 → 건설환경도시공학부", {"what": "학부 이름이 건설환경공학부에서 건설환경도시공학부로 바뀜(학부 공지 2025-12-10, 2026학년도부터). 요건은 그대로", "status": "확인"}),
                ("타학과 복수전공 54→39", {"entry_year": 2022, "basis": "입학 연도", "status": "확인",
                                    "what": "타학과 복수전공 39 → 40(건설환경 디지털 공학설계가 3학점이 됨). 학부 공지에는 2021학번까지 모두 39다(2018 해설은 54)"}),
                (None, {"basis": "다전공 진입 시기", "status": "확인",
                        "what": "2027학년도 1학기 복수전공 진입자부터 전공소양에서 건설환경 디지털 공학설계가 빠지고 전공심화가 5과목에서 6과목으로 늘어남"})],
}

ERE = "https://ere.snu.ac.kr/"
ERE_CARD = _doc("에너지자원공학과, 졸업카드(2017~2026학번, HWP)", ERE + "images/down/ere_graduate_card_sub4_4_260310.hwp", "학번별 카드의 전공 칸, 타과생 복수전공과 부전공, 유의사항(2026-03-10)")
ERE_FORM = _doc("에너지자원공학과, 학번별 표준이수형태(PDF)", ERE + "images/down/2026_ere_major_sub4_1.pdf", "3~11쪽 학번별 표")
ERE_HISTORY = _doc("에너지자원공학과, 과목 변천표(PDF)", ERE + "images/down/2025_ere_complete_sub4_1_251002.pdf", "학번별 칸(2025-10-02)")
ERE_RULE = _doc("에너지자원공학과, 전공 이수규정(내규)(2025-11-25)", ERE + "images/down/2025_ere_culture_sub4_3_251127.pdf", "1쪽 2번, 3번과 비교표(2025-11-25)")
ERE_RULE_2 = {**ERE_RULE, "locator": "2쪽 4번(2025-11-25)"}
ERE_THESIS = _doc("에너지자원공학과, 공지('2026학년도 전기(2027.2.24.) 졸업 신청 안내')", ERE + "bbs/board.php?bo_table=sub5_1&wr_id=2029", "제출서류 3번, 4번, 7번(2026-08-21)")
_ERE_SRC = (ERE_FORM, ERE_CARD, ERE_HISTORY)
_ERE_BASE = "M1594.000300 에너지자원공학의 이해 1; M1594.000400 에너지자원공학실습 1; 465.202 에너지환경기술경영 3; "
_ERE_20 = _ERE_BASE + "M1594.001300 에너지자원재료역학 3; M1594.001500 에너지자원유체역학 3; {}; M1594.001600 에너지자원지구화학 3; 465.311 암석역학 및 실험 3; 465.313 석유가스공학 및 실험 3; "
_ERE_INTRO = ("400.013 기계공학개론 3; 400.015 산업공학개론 3; 400.019A 전기·정보공학개론 3; 400.020 재료공학개론 3; 400.022 건설환경공학개론 3; 400.023 화학생물공학개론 3; ")
_ERE_NEW = "M2177.007800 VR/AR의 개론 및 실습 3; M2177.008600 인공지능 개론 3; M2177.008700 정보 보호 및 블록체인 개론 3"
_ERE_IOT, _ERE_CYBER = "M2177.004900 IoT·인공지능·빅데이터 개론 및 실습 3", "M2177.006300 사이버 보안과 블록체인 개론 및 실습 3"


def _ere_intro(years: tuple, list_: str) -> dict:
    return {"years": years, **sure("공과대학 공통 공학개론 3학점 이상(에너지자원공학개론 제외)", also=("parallel",), courses=courses(list_), src=(ERE_CARD, ERE_FORM, ERE_RULE))}


_ERE_COMMON = "공과대학 공통 과목은 모두 전공선택으로 인정. "
_ERE_EXCEPT = "인정(파이썬 프로그래밍 입문, 에너지와 지속가능경영의 기초 제외). "
_ERE_APPROVED = "승인이 필요한 과목은 앱 계산에서 빠짐"


def _ere_parallel(years: tuple, credits: int, core_: int) -> dict:
    return {"years": years, **sure(f"다른 전공 병행: 전공 {credits}학점 이상(전공필수 {core_}학점과 공학개론 3학점 포함). {_ERE_COMMON}공과대학, 자연과학대학 과목과 혁신융합대학의 "
                                   f"에너지신산업 분야 과목은 학과장 승인을 받아 6학점까지 {_ERE_EXCEPT}{_ERE_APPROVED}", min_credits=credits, src=(ERE_CARD, ERE_RULE))}


ENERGY = {
    "split": (2023,),
    # 내규 3번: 번호가 400 이나 M2177 로 시작하는 공과대학 공통 과목은 모두 전공선택. 다른 학과가 열어도 전공 학점으로 센다
    "accept": [(ALL, ("400.", "M2177."))],
    "credits": [((2020, 2026), {}, {"single": "확인", "parallel": "확인"}, (ERE_CARD, ERE_RULE)), ((2019, 2019), {"parallel": 42}, {"single": "확인", "parallel": "확인"}, (ERE_CARD,)),
                (ALL, {}, {"double": "확인", "minor": "확인"}, (ERE_CARD,))],
    "rows": {
        "ere-major-required": [
            {"years": (2025, 2026), **core(13, 33, "전공필수 13과목 33학점(2025~2026학번)", _ERE_20.format("M1594.003100 에너지자원물리화학 1 3")
                                           + "M1594.001800 탄성파탐사 3; M1594.003900 에너지자원처리공학 3 ~ 465.302; M1594.004000 에너지자원 전달 현상 3 ~ 465.304; M1594.004100 에너지자원공학설계 1 ~ M1594.001200",
                                           also=("parallel",), src=_ERE_SRC)},
            {"years": (2023, 2024), **core(13, 33, "전공필수 13과목 33학점(2023~2024학번)", _ERE_20.format("M1594.003100 에너지자원물리화학 1 3")
                                           + "M1594.001800 탄성파탐사 3; 465.302 자원처리공학 3 ~ M1594.003900; 465.304 에너지자원 수치해석 3 ~ M1594.004000; M1594.001200 자원공학설계 1 ~ M1594.004100",
                                           also=("parallel",), src=_ERE_SRC)},
            {"years": (2020, 2022), **core(12, 30, "전공필수 12과목 30학점(2020~2022학번)", _ERE_20.format("M1594.001400 에너지자원열역학 3")
                                           + "M1594.001800 탄성파탐사 3; 465.302 자원처리공학 3 ~ M1594.003900; M1594.001200 자원공학설계 1 ~ M1594.004100",
                                           also=("parallel",), src=_ERE_SRC)},
            {"years": (2019, 2019), **core(9, 21, "전공필수 9과목 21학점(2019학번)", _ERE_BASE + "465.211 에너지자원역학 3; 465.204 지구물리공학 3; 465.311 암석역학 및 실험 3; "
                                           "465.313 석유가스공학 및 실험 3; 465.302 자원처리공학 3 ~ M1594.003900; M1594.001200 자원공학설계 1 ~ M1594.004100", also=("parallel",), src=_ERE_SRC)}],
        "ere-eng-intro": [_ere_intro((2024, 2026), _ERE_INTRO + _ERE_NEW), _ere_intro((2023, 2023), f"{_ERE_INTRO}{_ERE_NEW}; {_ERE_IOT}; {_ERE_CYBER}"),
                          _ere_intro((2020, 2022), f"{_ERE_INTRO}{_ERE_IOT}; {_ERE_CYBER}"),
                          _ere_intro((2019, 2019), _ERE_INTRO.replace("400.013 기계공학개론 3; ", "") + "M2177.003200 융합공학도를 위한 전기전자회로 및 실험 3; " + _ERE_IOT)],
        "ere-major-total-single": sure(f"전공 62학점 이상(단일전공). {_ERE_COMMON}공과대학, 자연과학대학, 혁신융합대학 과목은 학과장 승인을 받아 13학점까지 인정되고, 혁신융합대학의 "
                                       f"에너지신산업 분야 과목은 5학점을 더해 모두 18학점까지 {_ERE_EXCEPT}{_ERE_APPROVED}", src=(ERE_CARD, ERE_RULE)),
        "ere-major-total-parallel": [_ere_parallel((2023, 2026), 47, 33), _ere_parallel((2020, 2022), 47, 30), _ere_parallel((2019, 2019), 42, 21)],
        "ere-ge-world": {"years": (2019, 2019), "status": "확인", "min_count": 2, "min_credits": 6, "note": None, "src": (ERE_CARD,),
                         "text": "학문의 세계 6학점: 언어와 문학·문화와 예술·역사와 철학·정치와 경제·인간과 사회 5개 영역 중 2개 영역 이상"},
        "ere-eng-social-creative": {"status": "확인", "note": None, "sources": (ERE_CARD,)},
        "ere-life-respect": {"status": "확인", "note": None, "sources": (ERE_RULE_2, ERE_THESIS)},
        "ere-foreign-lang-lectures": {"status": "확인", "note": None, "sources": (ERE_RULE_2,)},
        "ere-double": {"min_credits": 39, "note": None, "src": (ERE_CARD,),
                       "text": "복수전공 39학점: 전공필수 19학점, 전공선택 20학점. 전공필수 19학점에 해당하는 과목은 공개된 자료에서 확인되지 않음"},
        "ere-minor": {"min_credits": 21, "note": None, "src": (ERE_CARD,),
                      "text": "부전공 21학점: 전공필수 15학점, 전공선택 6학점. 전공필수 15학점에 해당하는 과목은 공개된 자료에서 확인되지 않음"},
        "ere-thesis": sure("졸업논문: 졸업을 신청할 때 지도교수 선정 신청서와 논문 계획서를 내고 종강일까지 논문을 제출", also=("double",), src=(ERE_CARD, ERE_THESIS)),
    },
    "new": [{"after": "ere-minor", "years": ALL, "sources": (ERE_RULE,), "row": row(
        "ere-double-scope", "rule", "double minor", 
        f"복수전공, 부전공 인정 범위: 혁신융합대학의 에너지신산업 분야 과목은 학과장 승인을 받아 전공선택 3학점까지 {_ERE_EXCEPT}이 과목들은 앱 계산에서 빠짐")}],
    "asked": {"2019~2021학번·2023학번 전공필수 목록": None, "2019학번 교양·다른 전공 병행 학점": None, "에너지자원 수치해석(465.304, 2023-2 마지막 개설)이 전필인 2024학번": None,
              "에너지자원열역학(M1594.001400, 2023-1 마지막 개설)이 전필인": "에너지자원열역학(M1594.001400, 2023-1 마지막 개설)이 전필인 2020~2022학번의 대체 과목",
              "2025학번 전공필수 목록과 학점": None, "다른 전공 병행 47학점의 구성": None, "졸업논문·졸업시험 요건": None, "최신 전공 이수규정(내규) 공개 위치": None,
              "다른 학과 학생의 복수전공 39·부전공 21 필수 과목": "다른 학과 학생의 복수전공 전필 19학점과 부전공 전필 15학점에 드는 과목"},
    "notes": [((2025, 2026), "전공 요건은 학과의 학번별 표준이수형태, 졸업카드, 내규로 확인했다(update230)."), ((2019, 2024), "전공 요건은 학과의 학번별 표준이수형태, 졸업카드, 내규로 확인했다(update230).")],
    "changes": [("교양 47(2018 해설 40)", {"what": "교양 41 → 47, 다른 전공 병행 42 → 47, 학문의 세계 6(2개 영역) → 12(3개 영역), 전공필수 9과목 21 → 12과목 30", "status": "확인"}),
                ("이수표준형태 새로 적용('2022학번부터 적용')", {"entry_year": 2023, "status": "확인",
                                                 "what": "전공필수 12과목 30 → 13과목 33: 에너지자원열역학이 빠지고 에너지자원물리화학 1과 에너지자원 수치해석이 들어옴"}),
                ("이수표준형태 새로 적용('2024학번부터')", {"what": "학문의 세계 4개 영역, 외국어 진행 강좌는 권장(공과대학 지침)", "status": "확인"}),
                ("교과 개편(편람): 에너지자원열역학 마지막", {"entry_year": 2025, "basis": "입학 연도", "status": "확인",
                                             "what": "전공필수 셋이 새 과목으로: 자원처리공학 → 에너지자원처리공학, 에너지자원 수치해석 → 에너지자원 전달 현상, 자원공학설계 → 에너지자원공학설계"})],
}

IE_RULE = _doc("산업공학과, 산업공학과 학부생을 위한 교과목 이수 및 졸업에 관한 학과 내규(2008∼2021 이후 학번 통합본, 최종 개정 2026-04-09)",
               "https://ie.snu.ac.kr/wp-content/uploads/sites/307/2026/04/산업공학과-학부생을-위한-교과목-이수-및-졸업에-관한-학과-내규2026.04.pdf",
               "가.(1)㈐ 학과 전선 학점, ㈒ 산업공학개론", "2026-12-24")
# 산업공학개론은 산업공학과 학생의 주전공으로 인정하지 않는데 공과대학 공통 과목 목록에 들어 있었다. 글에 적으면 목록에서 빠진다(requirements_lists.rule_eng_common)
# 2026학년도 1학기부터 건축공학시스템설계 대신 건축공학캡스톤설계가 전공필수로 열린다(편람). 스누지니의 2025~2026학년도 전필 목록도 이 과목을 적는다(update235)
ARCH_ENGINEERING = {"rows": {"archae-core-major": [
    {"years": (2025, 2026), "without": ("4013.315",), "more": courses("M1498.004300 건축공학캡스톤설계 3 ~ 4013.315"), "note": None},
    {"without": ("4013.315",), "more": courses("4013.315 건축공학시스템설계 3 ~ M1498.004300")}]}}
INDUSTRIAL = {"rows": {"ie-eng-common": {"years": (2020, 2026), "sources": (IE_RULE,), "text": "공과대학 공통 과목 3학점('공학기타' 영역과 산업공학개론 제외)"}}}


# ---------------------------------------------------------------- 생활과학대학, 음악대학

SEMINAR = ("M2174.001600",)
_NO_SEMINAR = "학점 이상(생활과학신입생세미나 제외)"
CL_DOC = _doc("의류학과, 졸업요건", "https://clothing.snu.ac.kr/졸업요건/", "학점 표와 주석 1)")
CLOTHING = {"rows": {"cl-double": whole("double", 39, "복수전공 39" + _NO_SEMINAR, SEMINAR, src=(CL_DOC,)), "cl-minor": whole("minor", 24, "부전공 24" + _NO_SEMINAR, SEMINAR, src=(CL_DOC,))}}
FN_DOC = _doc("식품영양학과, 졸업 이수 학점", "https://foodnutrition.snu.ac.kr/졸업-이수-학점/", "학점 표의 ** 주석")
FN_RULE = _doc("식품영양학과, 전공 이수 규정", "https://foodnutrition.snu.ac.kr/전공-이수-규정/", "복수, 부전공자 줄")
NUTRITION = {"rows": {"fn-double": whole("double", 39, "복수전공 39" + _NO_SEMINAR, SEMINAR, src=(FN_DOC, FN_RULE)),
                      "fn-minor": whole("minor", 24, "부전공 24" + _NO_SEMINAR, SEMINAR, src=(FN_DOC, FN_RULE))}}

WIND_DOC = _doc("서울대학교 음악대학 관현악과(구 기악과) 관악·타악 전공 및 동 대학원 학사내규(수정 2024. 1. 30.)", "https://music.snu.ac.kr/rule/8", "11쪽 6.1 표와 복수전공 표")
WIND_SAX = {**WIND_DOC, "locator": "12쪽 6.1.3"}
WIND = {
    # 병행 74는 해설의 값이고, 내규에서 74는 2018학번까지의 값이다
    "credits": [((2023, 2026), {"parallel": 68, "double": 72}, {"single": "부분", "parallel": "부분", "double": "확인", "minor": "부분"}, (WIND_DOC,)),
                ((2019, 2022), {"parallel": 72}, {"single": "부분", "parallel": "부분", "double": "확인", "minor": "부분"}, (WIND_DOC,))],
    "rows": {
        # 전공필수 62학점은 주전공의 전공필수에서 관현악 1과 2를 3회씩, 실내악앙상블을 2회로 줄인 값과 같다(학기 수는 requirement_repeats.ROWS)
        "wind-double": [
            {"years": (2023, 2026), **sure("복수전공 72학점(2023학번부터): 전공필수 62학점, 전공선택 10학점. 전공필수로 관현악 1과 관현악 2를 3회씩, 실내악앙상블을 2회 이수하고 관악합주 2는 전공선택",
                                           min_credits=72, src=(WIND_DOC,)), "courses_of": "wind-core"},
            {"years": (2019, 2022), **sure("복수전공 72학점(2022학번까지): 모두 전공필수. 관현악 1과 관현악 2, 실내악앙상블을 4회씩 이수하고 관악합주 2도 전공필수", min_credits=72, src=(WIND_DOC,)),
             "courses_of": "wind-core"}],
        "wind-sax": {"years": (2023, 2026), "status": "부분", "note": None, "src": (WIND_SAX,),
                     "text": "색소폰 전공: 전공필수 52학점, 전공선택(관현악) 16학점. 관현악 1과 관현악 2는 전공필수가 아님. 내규에 2023학번부터의 학점이 없어 2022학번까지의 기준으로 계산한 값"},
    },
    "new": [{"after": "wind-core", "years": y, "sources": (WIND_DOC,), "row": row(
        "wind-parallel", "rule", "parallel", f"다른 전공 병행: 관악전공 내규에는 {n}학점, 2024년 교과과정 해설에는 74학점으로 적혀 있음", status="부분")} for y, n in (((2023, 2026), 68), ((2019, 2022), 72))],
    "asked": {"2023학번 이후 색소폰 학점": None, "2023학번 전 관악 복수전공 72": None, "복수전공 \"72(62)\"": None, "다른 전공 병행 시 주전공 학점(해설 74)": "다른 전공 병행 때 주전공 학점이 내규 값(68, 2022학번까지 72)인지 해설 값(74)인지"},
}
PIANO = {"rows": {"piano-minor": {"years": (2023, 2026), "note": "원문 표는 이 과목들을 모두 '전공 선택 과목 이수'로 적었다. 시창청음 1·2, 서양음악사 2개 학기, 이론 1~4, 건반화성 2개 학기를 더하면 16학점이라 전선 16과 맞고, "
                                                                "전필 10이 무엇인지는 적혀 있지 않다(update230에 다시 봄)."}}}

# 음악대학: 실기와 연주처럼 학기마다 다시 수강하는 과목은 줄마다 몇 학기까지 인정하는지를 requirement_repeats.py 가 글에서 읽는다(update244)
MUS_DOC = _doc("음악학과 및 동대학원(협동과정 서양음악학 포함) 내규(2026.11.11. 개정)", "https://music.snu.ac.kr/rule/6", "17~20쪽 복수전공 표(2026-11-11)")
MUSICOLOGY = {
    "rows": {"musicology-double": {"years": (2023, 2026), "status": "확인", "sources": (MUS_DOC,)}},
    "asked": {"합계 40과 \"최소 39\"": None},
}

COMP_DOC = _doc("작곡과, 내규(PDF)", "https://music.snu.ac.kr/rule/5", "2쪽(작곡전공)과 12쪽(지휘전공)의 전공 학점")
COMPOSITION = {"credits": [((2023, 2026), {}, {"single": "확인", "parallel": "확인"}, (COMP_DOC,))], "asked": {"2025학번 전공 학점: 해설 78": None}}
CONDUCTING = {"credits": [((2023, 2026), {}, {"single": "확인", "parallel": "확인"}, (COMP_DOC,))], "asked": {"2025학번 지휘전공 전공 학점": None}}

STRING_DOC = _doc("서울대학교 음악대학 관현악과(현악전공) 학부과정(학사) 졸업 규정(기준연도 2024.03.)", "https://music.snu.ac.kr/rule/9", "4~6쪽 학번별 전공 교과목 이수 규정")
STRING = {
    # 병행 74는 해설의 값이고, 내규에서 74는 2018학번까지의 값이다
    "credits": [(ALL, {"parallel": 72}, {"single": "부분", "parallel": "부분"}, (STRING_DOC,)), ((2023, 2026), {}, {"single": "확인"}, (STRING_DOC,))],
    "new": [{"after": "string-core", "years": ALL, "sources": (STRING_DOC,), "row": row(
        "string-parallel", "rule", "parallel", "다른 전공 병행: 현악전공 내규에는 72학점, 2024년 교과과정 해설에는 74학점으로 적혀 있음", status="부분")}],
    "asked": {"2019~2022학번 단일 72": "다른 전공 병행 때 주전공 학점이 내규 값(72)인지 해설 값(74)인지", "단일전공 학점이 72": None, "병행 학점 74가": None},
}

KMUSIC = "https://music.snu.ac.kr/rule/10"
KMUSIC_MULTI = _doc("서울대학교 음악대학 국악과 학부과정 학사 내규(2026.03.23. 개정)", KMUSIC, "21~22쪽 복수전공과 부전공 표")
KMUSIC_MAJOR = _doc("서울대학교 음악대학 국악과 학부과정 학사 내규(2026.03.23. 개정)", KMUSIC, "인쇄 2쪽 학점 표, 인쇄 3쪽 전공필수 표")
_K_FIXED = ("650.1207 국악개론 및 감상 1 2; 650.1208 국악개론 및 감상 2 2; 650.1240 시창청음 1 1; 650.1245 시창청음 2 1 ~ 650.1241; 654.3315 국악사 1 2; 654.3316 국악사 2 2; "
            "M2183.005000 전통가창실습 1; 650.3307 연주 1; ")
_K_SEVEN = "국악개론 및 감상 1·2, 시창청음 1·2, 국악사 1·2, 전통가창실습"
_K_SURE = {"single": "확인", "parallel": "확인"}
_K_61 = {"after": "korean-core", "years": (2026, 2026), "sources": (KMUSIC_MAJOR,), "row": row(
    "korean-major-credits", "other", "single parallel",
    "전공 학점: 학사 내규의 표에는 2025학번부터 61학점으로 적혀 있으나, 2026학번부터 국악관현악이 필수에서 빠져 그대로 적용되는지는 학과에 확인 필요", status="부분", name="전공 학점")}
KMUSIC_WITH = {**KMUSIC_MAJOR, "locator": "인쇄 2쪽 학점 표, 인쇄 4쪽 필수 전선"}
_K_THEORY = "이론(화성·대위·분석) 1·2, 서양음악사 1·2, 국악분석 1·2"
_K_ENSEMBLE = "정악합주, 국악실내악, 민속악합주, 국악관악합주(관악과 타악), 국악현악합주(현악)"


def _k_with(least: int, cut: int, lists: list) -> dict:
    """다른 전공과 함께 이수하면 필수 전공선택은 최소 least 학점만 이수한다(내규 4쪽, update244). cut: 필수 전공선택이 그보다 많아서 줄어드는 마지막 학번. lists: (학번, 과목 글, 줄의 다른 값).
    2024학번까지의 주전공 학점은 내규의 학번별 표에 있다(교과과정 해설의 65는 전공을 나누지 않은 값). 함께 이수할 때의 합은 표에 없고 줄어든 만큼 뺀 값이라 cut 학번까지는 '부분'이다"""
    return {
        "credits": [((2019, 2024), {}, {"single": "확인"}, (KMUSIC_MAJOR,)), ((cut + 1, 2024), {}, {"parallel": "확인"}, (KMUSIC_MAJOR,)), ((2019, cut), {}, {"parallel": "부분"}, (KMUSIC_WITH,))],
        "rows": {"korean-req-elective": {"years": (2019, cut), "applies_to": ["single"]}},
        "new": [{"after": "korean-req-elective", "years": years, "sources": (KMUSIC_WITH,), "row": row(
            "korean-req-elective-parallel", "major_choose", "parallel", f"다른 전공과 함께 이수하면 필수 전공선택 {least}학점 이상: {names} 중 선택", credits=least, name="필수 전공선택",
            **(kw or {"courses_of": "korean-req-elective"}))}
            for years, names, kw in lists],
        "asked": {"해설 표 1·2(65": f"{cut}학번까지 다른 전공과 함께 이수해 필수 전공선택을 {least}학점만 이수하면 주전공 학점의 합도 그만큼 줄어드는지", "해설 표 1(단일·병행 65)": None},
    }


def _k_merge(a: dict, b: dict) -> dict:
    return {**a, "credits": [*b["credits"], *a.get("credits", [])], "rows": {**b["rows"], **a.get("rows", {})}, "new": [*b["new"], *a.get("new", [])], "asked": {**b["asked"], **a.get("asked", {})}}


def _kmusic(practice: str, names: str, years: tuple) -> dict:
    """국악과의 네 전공. practice: 네 학기 반복하는 과목(연주는 공통), years: 내규의 학점 표로 전공 학점을 확인한 학번(2024학번까지는 _k_with)"""
    list_ = courses(_K_FIXED + practice)
    # 복수전공은 '이름 수'로 늘어놓아 시트가 표로 보여 준다
    double = f"복수전공 38학점 이상: 필수 과목 7과목 11({_K_SEVEN}), 네 학기 반복 이수 과목 20({names}, 연주), 전공선택 7"
    minor = f"부전공 31학점 이상: 필수 7과목 11학점({_K_SEVEN}), 네 학기 반복 이수 과목 20학점({names}, 연주)"
    return {
        "credits": [(ALL, {}, {"double": "확인", "minor": "확인"}, (KMUSIC_MULTI,)), (years, {}, _K_SURE, (KMUSIC_MAJOR,))],
        "rows": {"korean-double": sure(double, min_credits=38, courses=list_, src=(KMUSIC_MULTI,)), "korean-minor": sure(minor, min_credits=31, courses=list_, src=(KMUSIC_MULTI,))},
    }


K_INSTRUMENT = _k_merge(_kmusic("6541.1248 국악기악실기 2; 6541.1233 국악관현악 2", "국악기악실기, 국악관현악", (2025, 2026)), _k_with(6, 2022, [
    ((2019, 2020), f"{_K_THEORY}, {_K_ENSEMBLE}", None),
    ((2021, 2021), f"이론(화성·대위·분석) 1·2, 국악분석, {_K_ENSEMBLE}", None),
    ((2022, 2022), f"이론(화성·대위·분석) 1, 국악분석, {_K_ENSEMBLE}", {"list_": (  # 단일전공의 줄은 분야로 나뉘어 있어 목록을 따로 적는다
        "M1797.001700 이론(화성·대위·분석)1 2; M2183.004900 국악분석 2 ~ 654.2313; M2183.003900 정악합주1 1; M2183.004000 정악합주2 1; M2183.004700 국악실내악1 1; M2183.004800 국악실내악2 1; "
        "M2183.004500 민속악합주1 1; M2183.004600 민속악합주2 1; M2183.004100 국악관악합주1 1; M2183.004200 국악관악합주2 1; M2183.004300 국악현악합주1 1; M2183.004400 국악현악합주2 1")})]))
K_VOCAL = _k_merge(_kmusic("6542.1257 국악성악실기 2; M1803.001300 국악가창세미나 2 ~ 6542.2261", "국악성악실기, 국악가창세미나", (2025, 2026)), _k_with(4, 2021, [
    ((2019, 2020), _K_THEORY, None), ((2021, 2021), "이론(화성·대위·분석) 1·2, 국악분석", None)]))
K_THEORY = _k_merge(_kmusic("6545.1260 국악이론 2; 6545.1247 국악이론세미나 2", "국악이론, 국악이론세미나", (2025, 2026)), _k_with(4, 2022, [
    ((2019, 2020), f"{_K_THEORY}, 선택실기 3개 학기", None), ((2021, 2021), "이론(화성·대위·분석) 1·2, 국악분석, 선택실기 2개 학기", None),
    ((2022, 2022), "이론(화성·대위·분석) 1, 국악분석, 선택실기 2개 학기", None)]))
_K_COMPOSE_WITH = _k_with(4, 2020, [((2019, 2020), "서양음악사 1·2, 국악분석 1·2, 선택실기 3개 학기", None)])  # 작곡전공과 지휘전공은 내규의 표에서 한 칸이다
K_COMPOSE = _k_merge(_kmusic("6544.1259 국악작곡실기 2; 6541.1233 국악관현악 2", "국악작곡실기, 국악관현악", (2025, 2025)), _K_COMPOSE_WITH)
_K_CORE = "국악개론 및 감상 1·2, 시창청음 1·2, 전통가창실습, 국악사 1·2, 연주 4개 학기, 국악작곡실기 8개 학기, "
K_COMPOSE["rows"]["korean-core"] = [
    {"years": (2026, 2026), "status": "부분", "min_credits": 37, "note": None, "sources": (KMUSIC_MAJOR,),
     "text": f"전공필수(2026학번): {_K_CORE}국악작곡세미나 3개 학기. 과목별 학기 수로 계산하면 37학점이고, 국악관현악은 2026학번부터 필수가 아님"},
    {"years": (2025, 2025), "min_credits": 45, "note": None, "sources": (KMUSIC_MAJOR,),
     "text": f"전공필수(2025학번): {_K_CORE}국악관현악 4개 학기, 국악작곡세미나 3개 학기. 과목별 학기 수로 계산하면 45학점이지만 학사 내규의 학점 표에는 49학점으로 적혀 있음"}]
K_COMPOSE["new"].append(_K_61)
K_COMPOSE["asked"].update({"25학번 전필 49와": "2025학번 전공필수가 49학점인지 45학점인지, 2026학번의 전공 학점이 61인지", "작곡전공 전필 49와": None})
_K_NO_CELL = "지휘전공의 학점은 학사 내규의 표에 없음. 국악과의 기악, 성악, 이론, 작곡전공은 모두"


def _k_podium(first: int, last: int, status: str, credits: int, head: str, tail: str) -> dict:
    """국악과 지휘전공의 전공필수(update244). 내규의 표(인쇄 3쪽)는 작곡전공과 지휘전공을 한 칸에 적고 실기는 국악작곡실기만 적었다. 그 칸의 학점은 실기 8학기와 국악작곡세미나까지 더해야 맞고(23학번 47 = 11 + 16 + 12 + 8),
    편람에서 지휘전공만 듣는 전공필수 실기는 국악지휘실기다(2020년 1학기 뒤로 열리지 않았다). 어느 실기인지는 학과가 적지 않아 둘 다 받고(requirements_counts.ACCEPTED) '부분'으로 둔다. '미확인'이면 로드맵이 전공 학점을 전공선택으로만 채운다"""
    return {"years": (first, last), "status": status, "min_credits": credits, "note": None, "sources": (KMUSIC_MAJOR,), "more": courses("M1803.000500 국악작곡세미나 2"),
            "text": f"{head}, 국악지휘실기(또는 국악작곡실기) 8개 학기, {tail}. 학사 내규의 전공필수 표에는 지휘전공의 실기도 국악작곡실기로 적혀 있음"}


_K_ELEVEN = "국악개론 및 감상 1·2, 시창청음 1·2, 전통가창실습, 국악사 1·2"
_K_TWELVE = _K_ELEVEN.replace("전통가창실습", "전통가창실습 1·2")
K_CONDUCT = _k_merge({
    "credits": [((2025, 2025), {}, _K_SURE, (KMUSIC_MAJOR,))],
    "rows": {"korean-core": [
        _k_podium(2026, 2026, "부분", 37, f"전공필수(2026학번): {_K_ELEVEN}, 연주 4개 학기", "국악작곡세미나 3개 학기. 과목별 학기 수로 계산하면 37학점이고, 국악관현악은 2026학번부터 필수가 아님"),
        _k_podium(2025, 2025, "충돌", 45, f"전공필수(2025학번): {_K_ELEVEN}, 연주 4개 학기",
                  "국악관현악 4개 학기, 국악작곡세미나 3개 학기. 과목별 학기 수로 계산하면 45학점이지만 학사 내규의 학점 표에는 49학점으로 적혀 있음"),
        _k_podium(2023, 2024, "부분", 47, f"전공필수 47학점(23~24학번): {_K_ELEVEN}", "국악관현악 6개 학기, 국악작곡세미나 4개 학기. 연주는 필수가 아님"),
        _k_podium(2021, 2022, "부분", 53, f"전공필수 53학점(21~22학번): {_K_ELEVEN}, 연주 6개 학기", "국악관현악 6개 학기, 국악작곡세미나 4개 학기"),
        _k_podium(2020, 2020, "부분", 55, f"전공필수 55학점(20학번): {_K_TWELVE}, 연주 5개 학기", "국악관현악 7개 학기, 국악작곡세미나 4개 학기"),
        _k_podium(2019, 2019, "부분", 56, f"전공필수 56학점(19학번): {_K_TWELVE}, 연주 4개 학기", "국악관현악 8개 학기, 국악작곡세미나 4개 학기")],
             "korean-double": {"status": "부분", "note": None, "sources": (KMUSIC_MULTI,),
                               "text": f"복수전공: {_K_NO_CELL} 38학점(필수 7과목 11학점, 네 학기 반복 이수 과목 20학점, 전공선택 7학점)"},
             "korean-minor": {"status": "부분", "note": None, "sources": (KMUSIC_MULTI,),
                              "text": f"부전공: {_K_NO_CELL} 31학점(필수 7과목 11학점, 네 학기 반복 이수 과목 20학점)"}},
    "new": [_K_61],
}, _K_COMPOSE_WITH)


# ---------------------------------------------------------------- 경제학부(update231, QA 12/24 '전공필수 다섯이 로드맵에 하나도 없다')

# 조사할 때 내규 원문을 못 봐서 '부분'이던 전공필수 줄. 같은 자료의 학번별 표에 '전필 2010학번부터 15학점 5과목'이 있어(판 쪽지) 확인으로 올린다
ECON_RULE = _doc("경제학부, 경제학부 졸업신청 및 졸업사정 요령 안내(2026-2 졸업신청 공지 첨부 1)", "https://econ.snu.ac.kr/announcement/notice?bm=a&act=DOWN&bbsidx=11409&fileidx=17616",
                 "II. 졸업사정요령 — 졸업 최저 이수학점 표·3. 전공학점(학번별 전필, 타학과 전선 인정 학번별), PDF 2쪽", "2026-11-12")
ECON_MULTI = {**ECON_RULE, "locator": "II.8 제2전공과 중복 인정, PDF 8쪽. III. 경제학 복수전공과 부전공 이수 규정, PDF 9쪽"}
ECON_PAPER = _doc("경제학부, 학사과정 졸업논문 작성방식 안내(2020-11-20)", "https://econ.snu.ac.kr/download?ac=065z843zbe7z596ze0fz6ecz223zbf9z75az2c3z80", "1~3쪽", "2026-11-12")
ECON = {
    "rows": {
        "econ-core": {"status": "확인", "note": None, "sources": (ECON_RULE,)},
        "econ-recog": {"type": "rule", "status": "확인", "note": None, "sources": (ECON_RULE,),
                       "text": "전공선택으로 인정되는 다른 학과 과목: 주전공, 복수전공, 연합전공에서 12학점까지. 부전공에서는 인정되지 않음. 과목 목록은 2024년 전공별 교과목 기준"},
        "econ-thesis": {"status": "확인", "note": None, "sources": (ECON_MULTI, ECON_PAPER),
                        "text": "졸업논문: 졸업하는 학기에 제출해 형식 심사와 내용 심사에 합격해야 함. 복수전공도 제출하고, 부전공은 해당 없음"},
        "econ-double": {"status": "확인", "min_credits": 39, "sources": (ECON_MULTI,),
                        "text": "복수전공: 전공필수 5과목 15학점을 포함해 39학점 이상. 복수전공 평점 2.0 이상"},
        "econ-minor": {"status": "확인", "note": None, "min_count": 5, "min_credits": 21, "sources": (ECON_MULTI,),
                       "text": "부전공: 전공필수 5과목 15학점을 포함해 21학점 이상. 경제학부에서 개설한 과목만 인정하고, 주전공에서 인정받은 과목은 중복해 인정되지 않음. 부전공 평점 2.0 이상"},
        "econ-principles": {"type": "rule", "text": "경제원론 1, 2는 전공필수가 아님. 2027년 1학기부터 미시경제이론을 수강한 뒤에는 경제원론 1을, 거시경제이론을 수강한 뒤에는 경제원론 2를 수강할 수 없고, "
                                                    "같은 학기에 함께 수강할 수도 없음"},
    },
    "drop": {"econ-own-dept": ALL},  # 요건이 아니라 물음이었다. 졸업사정 요령에 이런 조항이 없다
}


# ---------------------------------------------------------------- 학과가 스누지니에 올린 그 학년도의 졸업이수규정 글로 고친 전공 학점(update234)

# 학점을 '확인'으로 올리는 것은 official_credits 가 한다(같은 글을 가져올 때마다 다시 읽는다). 여기서는 조사한 값이 그 글과 다른 것만 고친다
def _genie(first: int, last: int | None = None) -> dict:
    """그 학년도의 학과 글(snugenie._source 와 같은 출처)"""
    span = f"{first}학년도" if last is None else f"{first}~{last}학년도"
    return _doc(f"{snugenie.TITLE}({span}, {snugenie.CHECKED} 확인)", "https://snugenie.snu.ac.kr", f"{span} 졸업이수규정, 전공 교과목(전필) 목록", snugenie.CHECKED)


_LAST = {"single": "부분", "parallel": "부분"}  # 2026학년도 글이 없다. 2025학번의 학점을 확인 필요로 보인다

ORIENTAL = {  # 2019, 2020학년도 글도 단일전공 70, 다전공 62학점이다(학년마다 들을 과목까지 적혀 있다). 2020년 판 해설까지는 60, 52
    "credits": [((2019, 2021), {"single": 70, "parallel": 62}, {}, ())],
    "asked": {"2021학번 단일·병행 학점이": None},
    "changes": [("단일 60→70", {"entry_year": 2019, "what": "주전공은 단일전공 70, 다른 전공 병행 62(학과 글은 2019학년도부터 같다. 2020년 판 해설까지는 60, 52로 적혀 있었다)", "status": "확인"})],
}

WESTERN = {"asked": {"전공 학점 71/61": None}}

SCULPTURE = {  # 2025학년도 글: 주전공 70학점 이상(2024년 판 해설과 2024학년도 글은 68)
    "split": (2026,),
    "credits": [((2025, 2026), {"single": 70, "parallel": 70}, {}, ()), ((2026, 2026), {}, _LAST, (_genie(2025),))],
    "asked": {"2026-1 교과 개편 뒤 새 이수규정": "2026-1 교과 개편 뒤 새 이수규정의 전필, 2026학번의 전공 학점(2025학번은 70)"},
    "changes": [(None, {"entry_year": 2025, "basis": "입학 연도", "what": "주전공 68→70학점(2025학년도 졸업이수규정)", "status": "확인"})],
}

# 학과 글의 수료 72학점: 2019학년도 전공 20 + 교양 45 + 기타선택 7, 2020학년도 23 + 42 + 7, 2023~2025학년도 26 + 42 + 4. 2024년 판 해설에는 23 이 그대로 남아 있었다.
# 26 은 전공필수 11과목의 합이라 편람에 전공선택으로 적힌 수의통계학도 필수다
_VET_NOTE = "학과 글의 전공필수 26학점과 11과목의 합이 같다. 수의통계학은 편람에 전공선택으로 적혀 있다(update234)."
VET = {
    "split": (2026,),
    "credits": [((2019, 2019), {"single": 20, "parallel": 20}, {}, ()), ((2023, 2026), {"single": 26, "parallel": 26}, {}, ()),
                ((2026, 2026), {}, _LAST, (_genie(2025),))],
    "rows": {
        "vetpre-major-required": [{"years": (2020, 2020), "text": "전공필수 8과목 18학점(옛 552P 교육과정)", "note": None},
                                  {"years": (2023, 2024), "status": "확인", "note": _VET_NOTE, "sources": (_genie(2023, 2024),)},
                                  {"years": (2025, 2025), "status": "확인", "note": _VET_NOTE, "sources": (_genie(2025),)}],
        "vetpre-other-elective": [{"years": (2019, 2019), "status": "확인", "note": None, "min_credits": 7, "sources": (_genie(2019),),
                                   "text": "기타 선택 7학점(예과 72학점에서 교양 45학점과 전공 20학점을 뺀 학점)"},
                                  {"years": (2020, 2020), "status": "확인", "note": None, "sources": (_genie(2020),)},
                                  {"years": (2023, 2024), "status": "확인", "note": None, "sources": (_genie(2023, 2024),)},
                                  {"years": (2025, 2025), "status": "확인", "note": None, "sources": (_genie(2025),)}],
    },
    "asked": {"수의통계학(M2606.000300)이": None, "2019학번 수의예과 전공·기타 학점": None},
    "ask": ["2026학번의 예과 전공 학점(2023~2025학번은 26)"],
    "changes": [("전공 20→23(2018 판 표 1", {"what": "교양 45→42(과학 8→4: 생물학 빠짐, 선택교양 7→6~8, 전체 6→6~8), 전공 20→23", "status": "확인"}),
                ("예과 전공 과목 개편", {"what": "예과 전공 과목 개편: 552P·수의생물학 → M2180 수의생명의학 1~4·수의생명의학실습·수의전문직업성 1~4. 기초유기화학과 수의통계학도 "
                                          "전공필수가 되어 전공 23→26(모두 필수), 기타 선택 4", "status": "확인"})],
}

# 2019~2022학년도 글과 해설 모두 부전공 21학점. 24 는 2022년 전공별 교과목 목록에만 있다. 그 줄의 나머지('전공필수 3과목 포함')는 전공필수 줄과 전체 학점 줄이 센다
ASIAN_HISTORY = {
    "credits": [((2019, 2022), {"minor": 21}, {}, ())],
    "drop": {"ah22-double-minor": (2019, 2022)},
    "asked": {"부전공 학점 24": None},
}

LEARNING_SCIENCE = {  # 2026학년도에 새로 생긴 전공(전입만). 2026학년도 글: 전공 최저 이수학점 60
    "credits": [(ALL, {"single": 60}, {"single": "확인"}, (_genie(2026),))],
    "asked": {"졸업·전공 학점": "졸업 학점, 전공선택 구성, 교직 과정 여부"},
}

# 자료끼리 다른 것은 복수전공(학과 42, 해설 39)뿐인데 판의 학점이 통째로 '충돌'이라, 2025학번부터는 단일전공과 부전공의 학점도 보여 주지 못했다
RUSSIAN = {"credits": [((2025, 2026), {}, {"single": "확인", "double": "확인", "minor": "확인"}, (
    _doc("노어노문학과, 졸업이수규정", "https://russian.snu.ac.kr/졸업이수규정/", "① 학사과정 이수학점", "2026-12-24"),
    _doc("노어노문학과, 제2전공 및 교직", "https://russian.snu.ac.kr/제2전공-및-교직/", "복수전공(18학번부터 42학점), 부전공", "2026-12-24")))],
    "drop": {"rus-double-other": ALL}}  # 의무 셋은 인문대학의 줄이(requirement_chosen), 러시아어 회화는 rus-foreign-taught 가 계산한다. 나머지는 복수전공에 진입하는 조건이었다

CRAFT = {  # 해설 2022, 2024년 판 비고: 복수전공 57 은 2017학년도 1학기 이수자부터. 2020년 판까지의 48 은 고치기 전 값이다(official_credits.SINCE)
    "asked": {"공예 복수전공 57의 적용": None}, "changes": [("복수전공 57", {"status": "확인"})],
}

# 전공필수가 학번마다 다르다: 2024학번까지 26학점(공예·사료작물학 포함, 실험 및 실습 1, 2 는 2학점), 2025학번은 실험이 3학점이 되고 공예·사료작물학이 빠져 25학점(학과내규),
# 2026학번은 특용 및 사료작물학이 새로 들어 28학점(스누지니 전필 목록, 편람 2026-1). 스누지니 목록에는 앞 학번의 공예·사료작물학이 없지만 전공별 교과목(2022, 2024)과 편람은 전공필수로 적는다
_CROP = "5171.201 작물유전학 3; 5171.202 재배학 3; 5171.205 작물생리학 3; 5171.208 작물생명공학개론 3; 5171.209 식량작물학 3; 5171.307 작물육종학 3; {}" \
        "5171.312 작물생명과학실험 및 실습 1 {n}; 5171.313 작물생명과학실험 및 실습 2 {n}; 5171.405 작물생명과학연습 1"
CROP = {
    "split": (2026,),
    "rows": {"crop-core": [
        {"years": (2026, 2026), "note": None, **core(10, 28, "전공필수 10과목 28학점", _CROP.format("M1672.000200 특용 및 사료작물학 3; ", n=3)), "status": "부분"},
        {"years": (2025, 2025), "note": None, **core(9, 25, "전공필수 9과목 25학점", _CROP.format("", n=3)), "status": "부분"},
        {"years": (2019, 2024), **core(10, 26, "전공필수 10과목 26학점", _CROP.format("5171.310 공예·사료작물학 3; ", n=2))},
    ]},
    "asked": {"공예·사료작물학 미이수자가": None, "'전필 26학점' 문구를": None, "2025학번 전필 학점(26 또는 28)": None},
}

# 경관생태학은 2022학번까지만 전공필수다(스누지니 전필 목록 2019~2022학년도 14과목, 2023~2025학년도 13과목. 2024년 전공별 교과목도 13과목). 학부 홈페이지의 14과목 표는 앞 학번의 것이다
LANDSCAPE = {
    "split": (2022, 2023, 2026),
    "rows": {"la-core": [
        {"years": (2019, 2022), "note": None, "status": "부분", "text": "전공필수 14과목 42학점"},
        {"years": (2023, 2025), "note": None, "status": "부분", "text": "전공필수 13과목 39학점", "min_count": 13, "min_credits": 39, "without": ("5271.225",)},
        {"years": (2026, 2026), "note": None, "status": "확인", "text": "전공필수 13과목 39학점. 공원녹지계획은 2026학년도 수강편람에 전공선택으로 나오지만 전공 홈페이지에는 전공필수로 적혀 있음",
         "sources": (_doc("조경학전공 홈페이지, 학부", "https://landsnu.wixsite.com/pilot/blank-9", "학년별 교과목 표의 * 표시(2026년 2학기 편람 링크가 있는 판)", "2026-12-24"),),
         "min_count": 13, "min_credits": 39, "without": ("5271.225",)},
    ]},
}

# 2019학번까지의 전공 96학점은 2023년 8월 졸업까지다. 2024년 2월 졸업부터는 전공 85학점(전공필수 76~85)
NURSING = {"credits": [((2019, 2019), {}, {"single": "확인", "parallel": "확인"}, (_doc(
    "서울대학교, 2024 전공별 교과목(학사과정)", "https://www.snu.ac.kr/webdata/uploads/kor/file/2025/04/Undergraduate_Course_List_2024.pdf",
    "간호대학 811. 간호학과 pp.50–51(이수규정 ②, [경과조치] ①②)", "2026-11-12"),))]}


# 본과 교과과정 안내(2026-12-24)의 전필 목록 79과목 142학점은 앱의 목록과 번호와 학점이 모두 같다(update254. 앱 글에는 78과목으로 적혀 있었다).
# 2027년 1학기부터 이름과 번호가 바뀌는 두 과목은 같은 과목 짝(same_courses.json)으로 잇는다
VET_MAIN = {"rows": {id_: {"years": (2020, 2026), "sources": (_doc("수의과대학, 2022~2026학년도 본과 진입생 교과과정 및 졸업이수요건 안내(2026-12-24)", "https://vet.snu.ac.kr/34124", place, "2026-12-26"),)}
                     for id_, place in (("vet-main-required", "첨부 전공교과목 이수목록(전공필수 79과목 142학점)"), ("vet-main-elective", "본문(본과 1~3학년 학기당 1학점 이상, 모두 6학점)"))}}

# 6년제 이수표준형태(2026년 12월 기준, update254): 신약개발의 원리는 한 번도 열리지 않고 폐지됐고, 5학년과 6학년 전공선택에 일곱 과목이 더 있다. 나머지 95과목은 조사 자료와 번호, 학점, 교과구분이 같다
_PHARMACY_2026 = _doc("약학대학, [6년제] 2026년 12월 기준 전공과목 이수표준형태 안내(폐지 교과목 반영)", "https://snupharm.snu.ac.kr/공지사항/?mod=document&uid=9148",
                      "첨부 PDF 1~2쪽 6년제 전공과목 이수표준형태", "2026-12-26")
PHARMACY = {"rows": {
    "pharm-major-required": {"sources": (_PHARMACY_2026,)},
    "pharm-major-elective": {"without": ("M2175.011700",), "sources": (_PHARMACY_2026,), "more": courses(
        "M2175.016700 응용 제제학 2; M2175.016800 약물역학 2; M2175.016900 약학 바이러스학 3; M2175.017000 의약품 규제와 규제과학 3; "
        "M2175.017100 화학생물약학 2; M2175.017200 환자안전과 보건의료 전문직 간 교육 1; M2175.017300 신약개발 캡스톤디자인 2")}}}


# 자유전공학부(update263, 자료 조사 12/26): 공과대학의 주전공끼리는 전공학점의 중복 인정이 없다는 단서가 빠져 있었다. 글은 requirement_texts.json 에 있고, 엔진은 apart 를 보고 겹친 과목의 학점을 한 전공에만 둔다(fitPicks, majorCourses).
# 경제와 경영은 안내가 2023년 것이라 지금도 그런지 확인하지 못했다
_FREE_BOARD = "https://cls.snu.ac.kr/category/board-151-GN-Edua8aaW-20230622154132/?board_mode=VIEW&bid="
FREE_MAJOR = {
    "rows": {"cls-overlap": {"apart": ["공과대학"], "sources": (_doc("자유전공학부 전공 이수 규정(2025.6.16. 개정)", _FREE_BOARD + "50831", "제5조 제2항", "2026-12-26"),)}},
    "new": [{"after": "cls-overlap", "years": ALL, "sources": (_doc("자유전공학부, [전공선택] 경제-경영 선택 가이드라인 안내(2023-01-27)", _FREE_BOARD + "24691", "본문 1, 3", "2026-12-26"),), "row": row(
        "cls-econ-biz", "rule", "single parallel",
        "경제학부와 경영학과를 함께 주전공으로 이수하려면 두 전공과 성격이 다른 주전공을 하나 더 선택하는 것이 원칙(2023년 1월 안내). 두 전공은 서로 다른 학기에 신청하고, 셋 가운데 마지막 주전공은 등록 8학기 이내에 신청. "
        "지금도 적용되는지는 자유전공학부에 확인 필요", status="부분")}]}


FINDINGS: dict[str, dict] = {
    "p-56afea81": ETHICS,
    "p-41637bd4": KOREAN,
    "p-9baede1b": PHYSICS,
    "p-2d920bdb": FRENCH_EDU,
    "p-cae89602": SOCIAL,
    "p-3b9c97b2": BIOLOGY,
    "p-d569f217": HISTORY,
    "p-0975d7e3": ENGLISH,
    "p-259c8d96": GEOGRAPHY,
    "p-1d91d72d": FRENCH,
    "p-3e203121": KORLIT,
    "p-b9aaeb80": GERMAN,
    "p-1f5bd1b5": LINGUISTICS,
    "p-e171f470": CHINESE,
    "p-d2e2af8f": RURAL,
    "p-ff402de1": WORKFORCE,
    "p-ee20a5ca": MATERIALS,
    "p-1b7f1668": CROP,
    "p-3d1bae16": LANDSCAPE,
    "p-1ff44350": CIVIL,
    "p-5754ebe4": ENERGY,
    "p-49fa7eeb": INDUSTRIAL,
    "p-90504114": ARCH_ENGINEERING,
    "p-2c21b927": CLOTHING,
    "p-67f0f7cb": NUTRITION,
    "p-3948b64e": WIND,
    "p-085d9249": PIANO,
    "p-bf59d12c": EDU_ED,
    "p-f17d6c49": GEO_EDU,
    "p-35c6807d": PE_EDU,
    "p-03aa5ef6": PSYCHOLOGY,
    "p-bbf86688": DIPLOMACY,
    "p-5235bf07": POLITICS,
    "animal-biotech": ANIMAL,
    "p-ff570a3c": ALC,
    "p-d65d42a1": APPLIED_BIO,
    "p-e2c4f272": BIOSYSTEMS,
    "p-8bc02fbf": MUSICOLOGY,
    "p-a0bdc6e6": COMPOSITION,
    "p-101b786d": CONDUCTING,
    "p-63dea661": STRING,
    "p-923b6f9e": K_INSTRUMENT,
    "p-13df6045": K_VOCAL,
    "p-f76a4a1c": K_THEORY,
    "p-f3e53a1e": K_COMPOSE,
    "p-4ccd7012": K_CONDUCT,
    "p-26c40934": ECON,
    "p-5c8ee76e": ORIENTAL,
    "p-6a67f329": WESTERN,
    "p-1f9e8c1b": SCULPTURE,
    "p-79fbff13": VET,
    "p-ad49affe": VET_MAIN,
    "p-11daf6a5": PHARMACY,
    "p-e7ca2382": PHARMACY,
    "p-89f20073": ASIAN_HISTORY,
    "p-2249d85e": LEARNING_SCIENCE,
    "p-2408e57e": RUSSIAN,
    "p-b4a82d66": CRAFT,
    "p-278a95e3": CRAFT,
    "p-234741e0": NURSING,
    "p-41df1808": FREE_MAJOR,
}


# ---------------------------------------------------------------- 적용

def _split(prog: dict, years: tuple) -> int:
    """이 해들에서 판을 나눈다(새 판이 먼저). 나눈 판 수"""
    out, n = [], 0
    for v in prog.get("versions") or []:
        lo, hi = v["entry_years"]
        cuts = [y for y in sorted(years) if lo < y <= hi]
        parts = list(zip([lo, *cuts], [*(y - 1 for y in cuts), hi]))
        for a, b in reversed(parts):
            w = copy.deepcopy(v) if cuts else v
            if cuts:
                w["entry_years"], w["split"] = [a, b], SPLIT_WHY
            out.append(w)
        n += len(cuts)
    prog["versions"] = out
    return n


def _credits(prog: dict, table: list) -> int:
    """판 학점과 역할마다의 상태. 고친 판 수"""
    n = 0
    for years, values, roles, sources in table:
        for v in prog.get("versions") or []:
            if not rules._covers(years, v):
                continue
            cr = v["credits"]
            cr.update(values)
            keys = [rules.add_source(prog, s) for s in sources]
            for role, status in roles.items():
                cr.setdefault("roles", {})[role] = {"status": status, "src": list(keys or cr.get("src") or [])}
            n += 1
    return n


def _accept(prog: dict, table: list) -> int:
    """학과가 모두 전공으로 인정하는 번호 앞자리를 판에 적는다(requirements.js isMajorCourse). 고친 판 수"""
    n = 0
    for years, prefixes, *roles in table:
        for v in prog.get("versions") or []:
            if rules._covers(years, v):
                v["accept_prefixes"] = list(prefixes)
                if roles:
                    v["accept_roles"] = list(roles[0])
                n += 1
    return n


def _asks(prog: dict, asked: dict, more: list) -> int:
    """학과에 물을 것: 답을 찾은 것은 빼고, 일부만 남은 것은 바꾸고, 새로 생긴 것은 더한다. 고친 물음 수"""
    out, n = [], 0
    for q in prog.get("ask_department") or []:
        word = next((w for w in asked if w in q), None)
        n += word is not None
        q = q if word is None else asked[word]
        if q and q not in out:
            out.append(q)
    prog["ask_department"] = out + [q for q in more if q not in out]
    return n + len(more)


def _changes(prog: dict, table: list) -> int:
    points = prog.setdefault("change_points", [])
    for word, new in table:
        old = next((c for c in points if word and word in (c.get("what") or "")), None)
        if old is not None:
            old.update(new)
        elif word is None:
            points.append(dict(new))
    return len(table)


MISSED: list[str] = []  # 표에 적었지만 맞는 줄이나 판이 없어 넣지 못한 것(가져오기가 끝에 알린다): 판이 적은 해보다 넓으면 split 이 있어야 한다


def _missed(prog: dict, f: dict, used: set) -> list[str]:
    """표에 적은 것 가운데 어느 판에도 들어가지 않은 것"""
    versions = prog.get("versions") or []
    out = [f"{rid} {x.get('years') or ''}" for rid, facts in (f.get("rows") or {}).items() for x in (facts if isinstance(facts, list) else [facts]) if (rid, id(x)) not in used]
    out += [f"빼는 줄 {rid}" for rid in f.get("drop") or {} if ("drop", rid) not in used]
    out += [f"{k} {row[0]}" for k in ("credits", "accept", "notes") for row in f.get(k) or [] if not any(rules._covers(row[0], v) for v in versions)]
    return out + [f"새 줄 {n['row']['id']} {n['years']}" for n in f.get("new") or []
                  if not any(rules._covers(n["years"], v) and any(r["id"] == n["row"]["id"] for r in v.get("requirements") or []) for v in versions)]


def apply(prog: dict, table: dict | None = None) -> dict[str, int]:
    """과정 하나에 FINDINGS(또는 같은 꼴의 table)를 넣는다. 고친 것 수(종류별)"""
    f = FINDINGS.get(prog["id"]) if table is None else table
    if not f:
        return {}
    used = set()  # 쓴 것(_missed)
    done = {"판 나눔": _split(prog, f.get("split") or ()), "학점": _credits(prog, f.get("credits") or []), "인정 번호": _accept(prog, f.get("accept") or []), "줄": 0}
    for v in prog.get("versions") or []:
        rows = v.get("requirements") or []
        for r in rows:
            facts = (f.get("rows") or {}).get(r["id"]) or []
            fact = next((x for x in (facts if isinstance(facts, list) else [facts]) if "years" not in x or rules._covers(x["years"], v)), None)
            if fact:
                used.add((r["id"], id(fact)))
                rules._set_fact(prog, r, fact, rows)
                done["줄"] += 1
        for years, note in f.get("notes") or []:
            if rules._covers(years, v) and v.get("note"):
                v["note"] = note
        kept = [r for r in rows if not (r["id"] in (f.get("drop") or {}) and rules._covers(f["drop"][r["id"]], v))]
        used |= {("drop", r["id"]) for r in rows if r not in kept}
        done["뺀 줄"] = done.get("뺀 줄", 0) + len(rows) - len(kept)
        v["requirements"] = kept
    done["새 줄"] = rules.add_rows(prog, f.get("new") or [])
    done["물음"] = _asks(prog, f.get("asked") or {}, f.get("ask") or [])
    done["바뀐 점"] = _changes(prog, f.get("changes") or [])
    MISSED.extend(f"{prog.get('program')} {prog['id']}: {x}" for x in _missed(prog, f, used))
    return {k: n for k, n in done.items() if n}
