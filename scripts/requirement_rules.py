"""졸업 요건 줄 다듬기(update135): 규칙 설명 줄 표시, 외국어진행강좌 셈 꼴, 백엔드가 찾은 사실. requirements_import.py 가 부른다.

1. 규칙 설명 줄(type 'rule'): 채울 요건이 아니라 중복 인정·선이수·이름 바뀜·인정 범위·권장 같은 설명(디자인 update127 ⑧,
   프론트엔드 '이수 규칙 N개' 시트). 앱은 요건 줄·요건 수·확인 필요에서 빼고 따로 보인다(requirements.js gradView 의 rules).
   RULE_ROWS 는 2026-11-16 '졸업_요건_확인_필요_목록.csv'(공유 폴더)에서 '규칙 설명(요건 아님)'으로 가른 99줄, 그 밖은 글로 가른다(is_rule).
2. 외국어진행강좌(영어 진행 강좌) 줄 → r['foreign'] = {min_count|min_credits, major_count|major_credits, lang, exclude}:
   학기마다 외국어로 진행된 강좌(lecture_lang.json)와 들은 분반으로 센다(requirements.js evaluateForeign). '권장(필수 아님)'은 규칙 설명.
3. FACTS, NEW_ROWS: 공개 자료로 백엔드와 자료 조사가 확인한 것(출처는 과정의 sources 에 더한다). 조사 자료를 다시 가져와도 남는다.
4. 복수전공 줄에 묶인 졸업논문(update137): 그 역할(double)에 졸업논문 줄이 따로 없으면 따로 줄로 뺀다(DOUBLE_THESIS).
표준 라이브러리만.
"""

from __future__ import annotations

import copy
import re

import requirements_lists

CHECKED = "2026-11-17"

# 확인 필요 목록에서 '규칙 설명(요건 아님)'으로 가른 줄: 과정 id → 줄 id.
# update190 에서 더한 것: 인정 범위(타 학과 과목 N학점까지), 신청·진입 조건, 선이수 안내, 다른 줄들의 합을 풀어 쓴 글, 고른 학생에게만 걸리는 특별 과정.
# 채울 것이 없는 글인데 '확인 필요' 요건으로 서서 학생이 무엇을 확인할지 알 수 없었다. 앱은 '이수 규칙'에 글로 보인다
RULE_ROWS = {
    "animal-biotech": ["animal-rename", "animal-stat-once"],
    "chem-bio-eng": ["cbe-core46-sum"],
    "life-sciences": ["bio-ge-alt", "bio-ge-exempt"],
    "p-0975d7e3": ["edu-eng-teach-literacy"],
    "p-101b786d": ["comp-grad-courses", "comp-sequence"],
    "p-121aa7bb": ["ece-overlap", "ece-prereq"],
    "p-13df6045": ["korean-parallel", "korean-practice-rules"],
    "p-1643f5b3": ["sti-elective-cap", "sti-ge-major-credit", "sti-track-ilseon"],
    "p-18cd75ef": ["cse-parallel-courses", "cse-similar"],
    "p-1bcbd6fe": ["asia-2ndlang", "asia-must-pair"],
    "p-21e29be7": ["ai-kjc"],
    "p-234741e0": ["nur-double-minor", "nur-free", "nur-ge-world"],
    "p-2408e57e": ["rus-native", "rus-prereq"],
    "p-26c40934": ["econ-prereq"],
    "p-2bae4102": ["vocal-sequence"],
    "p-2c21b927": ["cl-ge-world"],
    "p-2cfbd5f9": ["sdmd-apply", "sdmd-limits"],
    "p-2d920bdb": ["edu-fr-teach-literacy"],
    "p-35c6807d": ["edu-pe-ge-pe", "edu-pe-ge-pe-excluded", "edu-pe-geold-pe", "edu-pe-teach-literacy"],
    "p-38d77850": ["chem-elective", "chem-ge-exempt"],
    "p-3b4ed39d": ["astro-elective", "astro-ge-calc", "astro-ge-exempt"],
    "p-3b9c97b2": ["edu-bio-teach-literacy"],
    "p-41637bd4": ["edu-kor-teach-literacy"],
    "p-41df1808": ["cls-choice-prereq", "cls-overlap", "cls-pre-cap", "cls-second", "cls-sti", "cls-substitute"],
    "p-44f16156": ["kh22-elective", "kh22-transfer"],
    "p-4ccd7012": ["korean-parallel", "korean-practice-rules"],
    "p-509f9c7c": ["cs-ge-world"],
    "p-526889bd": ["hst-overlap"],
    "p-56afea81": ["edu-eth-overlap", "edu-eth-teach-literacy"],
    "p-58922b29": ["math-ge-calc", "math-ge-exempt"],
    "p-5e5648a7": ["hist-classification", "hist-no-overlap", "wh-type-map"],
    "p-60140ad3": ["aes-elective-60", "aes-overlap"],
    "p-638ed6b5": ["stat-ge-calc", "stat-ge-exempt", "stat-no-mathstat", "stat-transfer"],
    "p-67f0f7cb": ["fn-dietitian", "fn-ge-free", "fn-ge-world"],
    "p-73756aa5": ["asia-2ndlang", "asia-must-pair"],
    "p-76162784": ["phys-elective", "phys-ge-calc", "phys-ge-exempt"],
    "p-76b45405": ["iss-prereq", "sti-elective-cap", "sti-ge-major-credit", "sti-track-ilseon"],
    "p-79fbff13": ["vetpre-other-elective"],
    "p-7e32b985": ["edu-chem-elective", "edu-chem-teach-literacy"],
    "p-7fccc8d9": ["dh-prereq", "sti-elective-cap", "sti-ge-major-credit", "sti-track-ilseon"],
    "p-89f20073": ["ah22-elective", "ah22-transfer"],
    "p-8a8be90a": ["sti-elective-cap", "sti-ge-major-credit", "sti-track-ilseon"],
    "p-8af8eacd": ["asia-2ndlang", "asia-must-pair"],
    "p-8bc02fbf": ["musicology-y1-elective"],
    "p-923b6f9e": ["korean-parallel", "korean-practice-rules"],
    "p-8246d1cf": ["ics-course-credit"],
    "p-97f3ee92": ["gw-after-transfer", "gw-freshman-seminar"],
    "p-9baede1b": ["edu-phy-elective", "edu-phy-teach-literacy"],
    "p-a0bdc6e6": ["comp-grad-courses", "comp-sequence"],
    "p-a346f2bb": ["dent-ge-math", "dent-load", "dent-prereq", "dent-year3-only"],
    "p-a758e356": ["cls-substitute", "sdm-apply", "sdm-cls-courses", "sdm-limits"],
    "p-a9188efc": ["spa-2ndlang", "spa-explore"],
    "p-b13fbed6": ["socio-overlap", "socio-recog"],
    "p-b148f5f4": ["sw-recog"],
    "p-b1cc35e9": ["hist-classification", "hist-no-overlap", "kh-type-map"],
    "p-b9aaeb80": ["ger-entry"],
    "p-bf59d12c": ["edu-ed-overlap", "edu-ed-teach-literacy"],
    "p-c1c26b61": ["sti-elective-cap", "sti-ge-major-credit", "sti-track-ilseon"],
    "p-c43beb02": ["ah-type-map", "hist-classification", "hist-no-overlap"],
    "p-cae89602": ["edu-soc-teach-literacy"],
    "p-d3470527": ["comm-elective"],
    "p-d569f217": ["edu-his-elective-credit", "edu-his-practicum-pre", "edu-his-teach-literacy"],
    "p-d65d42a1": ["ab-elective-scope"],
    "p-d8bff34e": ["me-aero-equiv"],
    "p-db64f2a8": ["cf-ge-world"],
    "p-dcff7393": ["edu-ger-teach-literacy"],
    "p-ddda9e11": ["edu-math-geold-comp", "edu-math-teach-literacy"],
    "p-e171f470": ["chn-entry"],
    "p-e2c4f272": ["bse-multi-apply"],
    "p-e5fab35c": ["sees-ge-exempt"],
    "p-ef30f28f": ["asia-2ndlang", "asia-must-pair"],
    "p-f17d6c49": ["edu-geo-elective-credit", "edu-geo-teach-literacy"],
    "p-f3e53a1e": ["korean-parallel", "korean-practice-rules"],
    "p-f61bbb8f": ["edu-earth-teach-literacy"],
    "p-f76a4a1c": ["korean-parallel", "korean-practice-rules"],
    "p-fccadae3": ["med-elective-scope"],
    "p-ff402de1": ["vewd-teaching"],
    "p-ff570a3c": ["alc-elective-scope"],
}

# 글로 가르는 규칙 설명: 기준 수·과목 목록·셈 꼴이 없는 줄 가운데 겹쳐(중복) 인정·선이수 설명
RULE_ID = re.compile(r"-(?:no-)?overlap$|-prereq$")
RULE_TEXT = re.compile(r"^(?:다전공 겹쳐 인정|중복 ?인정|중복학점 인정|선이수)")


def countless(r: dict) -> bool:
    return (r.get("min_count") is None and r.get("min_credits") is None and not r.get("courses") and not r.get("sum")
            and not r.get("extra") and not r.get("foreign") and not r.get("same_as"))


def counts(r: dict) -> bool:
    """앱이 세는 줄인가(학점 합·분야·갈래·목록과 기준 수). 확인 필요 목록 때 규칙 설명으로 갈랐어도 그 뒤 셀 수 있게 된 줄(전선 학점 합 등)은 요건이다.
    자료가 '확인'이면 앱의 판단(requirements_lists.countable)과 같다: 인정 한도(max_credits)만 적힌 줄은 못 센다(update190).
    아니면 셀 꼴이 있는지만 본다(조사가 더 되면 요건이 될 줄이다)"""
    if r.get("status") == "확인":
        return requirements_lists.countable(r)
    return bool(r.get("sum") or r.get("same_as") or r.get("foreign") or (r.get("extra") or {}).get("groups") or (r.get("extra") or {}).get("paths")
                or (r.get("courses") and (r.get("min_count") is not None or r.get("min_credits") is not None)))


def is_rule(pid: str, r: dict) -> bool:
    if r.get("type") == "rule" or counts(r):
        return False
    if r["id"] in RULE_ROWS.get(pid, ()):
        return True
    return r.get("type") != "ge" and countless(r) and bool(RULE_ID.search(r["id"]) or RULE_TEXT.match(r.get("text") or ""))


# ---------------------------------------------------------------- 외국어진행강좌

FOREIGN = re.compile(r"외국어\s?진행|영어\s?진행|외국어로 진행")
RECOMMENDED = re.compile(r"권장\s*[(—–-]?\s*(?:필수|의무)\s*아님|'권장'\s*\(필수 아님\)|\)은 권장|은 권장$")
SKIP = re.compile(r"생명존중|안전환경|음악대학 안|공개 자료에서|학번별 전공생|복수전공|다전공|소그룹|선택 전공의 이수규정|단일\(심화\) \d+과목")


def foreign_spec(text: str) -> dict | None:
    """외국어진행강좌 글 → 셈 꼴. 못 읽으면 None(줄은 그대로). '권장'이면 {'recommended': True}"""
    t = str(text or "")
    if not FOREIGN.search(t) or SKIP.search(t):
        return None
    if RECOMMENDED.search(t):
        return {"recommended": True}
    spec: dict = {"lang": "영어" if re.search(r"영어\s?진행", t) and not re.search(r"외국어\s?진행", t) else "any"}
    m = re.search(r"(\d+)\s*과목", t)
    mc = re.search(r"(\d+)\s*학점 이상", t)
    if mc and (not m or mc.start() < m.start()):
        spec["min_credits"] = int(mc.group(1))
    elif m:
        spec["min_count"] = int(m.group(1))
    else:
        return None
    major = re.search(r"(?:주?전공|전공 과목|영문 전공|서문 전공|국사학과 전공|종교학 전공)\s*(\d+)\s*(과목|강좌|학점)?|그중\s*(\d+)\s*과목 이상은 전공|(\d+)학점 이상 전공", t)
    if major:
        n = next(int(g) for g in major.groups() if g and g.isdigit())
        unit = major.group(2) or ("학점" if major.group(4) else "과목")
        if unit == "학점":
            spec["major_credits"] = n
        else:
            spec["major_count"] = n
    if not major and "그중" in t:
        return None  # '그중 회화 1과목'·'종교학 관련 교양 1과목'처럼 못 읽은 조건이 남는다
    excl = []
    if re.search(r"대학영어(?:·고급영어)?\s*제외|외국어 영역 영어 과목은 불인정", t):
        excl += ["대학영어", "고급영어"] if re.search(r"고급영어\s*제외|외국어 영역 영어", t) else ["대학영어"]
    if re.search(r"기초영어 제외", t):
        excl.append("기초영어")
    if excl:
        spec["exclude"] = excl
    return spec


# ---------------------------------------------------------------- 백엔드가 찾은 사실

BSE_RULES = {"title": "바이오시스템공학전공 누리집 — 학사내규(2022)", "url": "https://bse.snu.ac.kr/%ED%95%99%EC%82%AC%EB%82%B4%EA%B7%9C2022/",
             "locator": "졸업논문 근거: 학칙 제88조, 농업생명과학대학 「학사학위논문심사에 관한 시행 지침」(2011.6.9.)", "accessed": CHECKED}
ANIBIO_BOARD = {"title": "동물생명공학전공 — 게시판 자료실", "url": "https://anibiotech.snu.ac.kr/index.php?hCode=BOARD&bo_idx=5",
                "locator": "'[졸업]학사 졸업논문양식'(2021-06-03)", "accessed": CHECKED}
CALS_FOREIGN = {"title": "동물생명공학전공 — 졸업요건 학부과정(2022년도)", "url": "https://anibiotech.snu.ac.kr/index.php?hCode=EDU_03_03_08",
                "locator": "1. 기본 이수 요건 마(농업생명과학대학 공통: 2008학년도 신입생부터 외국어진행강좌 3과목, 그중 전공 1과목 이상, 대학영어 포함)",
                "accessed": CHECKED}


def _thesis(course: str, extra_src: tuple = ()) -> dict:
    return {"text": f"졸업논문(학사학위논문) 심사 합격(학칙·농업생명과학대학 학사학위논문심사 시행 지침). 학과는 {course}에서 쓴다",
            "status": "확인", "min_count": 1, "sources": (BSE_RULES, *extra_src), "note": "과목 없이 논문만 내는 길이 있는지는 학과 확인"}


# 컴퓨터공학부(update197, 자료 조사 12/15 가 학부 문서를 다시 읽은 것: 공유 폴더 졸업_요건/조사_컴퓨터공학부_부전공_20261215).
# 11월 조사는 부전공 PDF 를 요약으로만 읽어서 2023학번까지의 필수 과목에 알고리즘을 잘못 넣었다
_CSE, _CSE_READ = "https://cse.snu.ac.kr/", "2026-12-15"
CSE_MINOR = {"title": "컴퓨터공학부, 졸업 규정 - 부전공(PDF)", "url": _CSE + "api/v1/file/1767846103577_%EB%B6%80%EC%A0%84%EA%B3%B5.pdf",
             "locator": "1쪽 표와 표 아래 글(2026-01-08)", "accessed": _CSE_READ}
CSE_DEGREE = {"title": "컴퓨터공학부, 학부 졸업 규정", "url": _CSE + "ko/academics/undergraduate/degree-requirements",
              "locator": "'공과대학 공통 교과목'과 '전공선택 인정과목(2026년 기준)'", "accessed": _CSE_READ}
CSE_COMMON = {"title": "컴퓨터공학부, 공과대학 공통 교과목 인정 리스트(PDF)",
              "url": _CSE + "api/v1/file/1714283869814_%5B%EB%B6%99%EC%9E%84%5D%20%EA%B3%B5%EA%B3%BC%EB%8C%80%ED%95%99%20%EA%B3%B5%ED%86%B5%20%EA%B5%90%EA%B3%BC%EB%AA%A9%20"
                     "%EC%9D%B8%EC%A0%95%20%EB%A6%AC%EC%8A%A4%ED%8A%B8.pdf", "locator": "1쪽(2022-09-07)", "accessed": _CSE_READ}
CSE_MINOR_NOTICE = {"title": "컴퓨터공학부, 공지('복수/부전공 2024년(졸업기준년도) 전필 과목 변경 사항 안내')", "url": _CSE + "ko/community/notice/22544",
                    "locator": "둘째 그림(2024-01-05)", "accessed": _CSE_READ}
CSE_COMMON_NOTICE = {"title": "컴퓨터공학부, 공지('(20학번 이후~) 공대 공통교과목 필수 요건 이수 안내')", "url": _CSE + "ko/community/notice/20680",
                     "locator": "본문 끝 괄호(2022-09-07)", "accessed": _CSE_READ}

# (과정 id, 줄 id) → 바꿀 값. 학번마다 다르면 값의 목록(years: 첫 학번과 끝 학번. 그 안에 다 드는 판에만).
#   sources: 과정 sources 에 더하고 src 에 잇는다, src: src 를 이 출처들로 바꾼다, without: 목록(묶음마다의 목록도)에서 뺄 과목 번호, also: 이 역할에도 건다,
#   courses_of: 같은 판의 이 줄에 적힌 과목을 목록으로, more: 목록에 더할 과목(이미 있는 번호는 그대로). 값이 None 인 note, extra, name, foreign, sum 은 지운다
FACTS = {
    ("animal-biotech", "animal-thesis"): _thesis("4학년 동물생명공학논문연구(M1702.000400, 3학점)", (ANIBIO_BOARD,)),
    ("p-1b7f1668", "crop-thesis"): _thesis("작물생명과학 학사논문연구(M1672.000100, 3학점)"),
    ("p-d2e2af8f", "rse-thesis"): _thesis("지역시스템공학전공 학사논문연구(M1708.000200, 3학점)"),
    # 부전공: 2024학번부터 네 과목 중 셋, 2023학번까지는 알고리즘을 뺀 세 과목. 뒤 학번의 기준을 골라도 되고 전체 학점은 같아서 셈은 모두 네 과목 중 셋이다
    ("p-18cd75ef", "cse-minor"): [
        {"years": (2024, 2026), "status": "확인", "note": None, "src": (CSE_MINOR, CSE_DEGREE),
         "text": "부전공(2024~2026학번): 21학점 이상(공과대학 공통 과목 제외). 자료구조, 컴퓨터구조, 시스템프로그래밍, 알고리즘 중 3과목 이상 포함"},
        {"years": (2008, 2023), "status": "확인", "note": None, "src": (CSE_MINOR, CSE_MINOR_NOTICE, CSE_DEGREE),
         "text": "부전공(2008~2023학번): 21학점 이상(공과대학 공통 과목 제외). 자료구조, 컴퓨터구조, 시스템프로그래밍 모두 포함. 2024학번 이후 기준을 선택하면 이 3과목과 알고리즘 중 3과목 이상 포함"}],
    # 복수전공 39학점에서 공대 공통을 빼는 것은 2008학번부터 모든 학번에 적혀 있다(조사 글에는 2019, 2020학번만 빠져 있었다)
    ("p-18cd75ef", "cse-double"): [
        {"years": (2019, 2019), "text": "복수전공(2019학번): 전필 9과목 32(소프트웨어 개발의 원리와 실습 포함) + 전선 7 이상 = 39(공대 공통 제외)"},
        {"years": (2020, 2020), "text": "복수전공(2020학번): 전필 8과목 28(자료구조 4·시스템프로그래밍 4) + 전선 11 이상 = 39(공대 공통 제외)"}],
    # 공대 공통: 2019학번까지 여섯 과목 중 하나, 2020학번부터 모든 영역에서 3학점(과목 목록은 requirements_lists.ENG_COMMON_EDIT)
    ("p-18cd75ef", "cse-eng-common"): [
        {"years": (2011, 2019), "status": "확인", "note": None, "src": (CSE_DEGREE,), "without": ("400.019A",),
         "text": "공과대학 공통 개론 6과목 중 1과목 필수(3학점, 전공필수로 인정)"},
        {"years": (2020, 2026), "src": (CSE_DEGREE, CSE_COMMON, CSE_COMMON_NOTICE),
         "text": "공과대학 공통 과목 3학점 이상(전 영역에서 선택, 전공필수로 인정). 딥러닝의 기초와 정보통신융합은 전공선택으로만 인정"}],
}
# 조사 자료에 없던 줄: 과정 id → [{after: 이 줄 뒤에, years: 그 안에 다 드는 판에만, row: 줄, sources: 출처}]
NEW_ROWS = {
    "p-18cd75ef": [
        # 공통 과목 9학점은 인정 규칙이 센다(requirement_accepts). 승인이 필요한 다른 학과 과목은 세지 않아 학생이 알 수 있게 글로. 두 과목은 한도 없이 전공이라 목록에 적는다(개설 학과가 다른 학기가 있다)
        {"after": "cse-parallel-courses", "years": (2020, 2026), "sources": (CSE_DEGREE, CSE_COMMON_NOTICE), "row": {
            "id": "cse-elective-scope", "type": "rule", "applies_to": ["single", "parallel"], "status": "확인", "min_count": None, "min_credits": None,
            "text": "전공선택 인정 범위: 공과대학 공통 과목은 9학점까지 전공 학점으로 인정하고, 딥러닝의 기초와 정보통신융합은 이 제한 없이 전공선택으로 인정. "
                    "전기·정보공학부, 수리과학부, 통계학과, 연합전공 인공지능, 연합전공 인공지능반도체공학 과목은 학부장이 인정한 것만 12학점까지 인정(2026년 기준, 앱 계산에서는 빠짐)",
            "courses": [{"code": "M2177.004300", "name": "딥러닝의 기초", "credits": 3}, {"code": "400.021", "name": "정보통신융합", "credits": 3}]}},
        {"after": "cse-parallel-courses", "years": (2008, 2026), "sources": (CSE_DEGREE,), "row": {
            "id": "cse-elective-scope-2", "type": "rule", "applies_to": ["double", "minor"], "status": "확인", "min_count": None, "min_credits": None,
            "text": "복수전공, 부전공 인정 범위: 공과대학 공통 과목은 인정되지 않음. 딥러닝의 기초와 정보통신융합은 인정 여부가 공개된 자료에서 확인되지 않아 학부에 확인 필요. "
                    "전기·정보공학부, 수리과학부, 통계학과, 연합전공 인공지능, 연합전공 인공지능반도체공학 과목은 부전공에서는 인정되지 않고, 복수전공에서는 학부장이 인정한 과목만 6학점까지 인정(2026년 기준). 이 과목들은 모두 앱 계산에서 빠짐",
            "courses": []}},
    ],
}
# 그래서 풀린 물음(과정의 ask_department 에서 뺀다): 과정 id → 물음에 든 말
ANSWERED = {"p-18cd75ef": ("부전공 PDF의 학번 열", "부전공 2025~2026학번 열", "공대 공통 개론 6개")}
COLLEGE_FACTS = {  # 단과대 공통 줄: (대학, 줄 id) → 바꿀 값
    ("농업생명과학대학", "cals-foreign-lang-lectures"): {"status": "확인", "sources": (CALS_FOREIGN,)},
}


# ---------------------------------------------------------------- 복수전공 줄의 졸업논문(update137)
# 사용자 11/17 '화생공은 졸업논문 작성 이게 과목이 따로 없던데, 이런 건 체크박스로 두면 좋을 듯'(프론트엔드 요청): 복수전공 줄이 과목 목록·학점과
# 졸업논문을 한 줄에 묶어 졸업논문을 따로 셀 수 없던 과정. 복수전공(double)에 걸린 졸업논문 줄이 따로 없는 것만(나머지는 이미 thesis 줄이 double 에도 걸려 있다).
# 졸업논문 쪽은 type 'thesis', applies_to ['double'] 줄로: 과목이 없으면 목록 없이(앱이 확인 필요와 시트의 '이 요건을 채웠어요' 체크), 과목이 있으면 그 목록.
# cut: 복수전공 줄 글에서 뺄 부분(그 줄은 과목·학점만 남는다), move: 복수전공 줄의 과목을 졸업논문 줄로 옮긴다, from: 이 학번부터 걸린다
DOUBLE_THESIS = {
    ("chem-bio-eng", "cbe-double"): {
        "id": "cbe-double-thesis", "name": "졸업논문", "cut": r"\s*\+\s*졸업논문 작성",
        "text": "졸업논문 작성(복수전공). 학부에 논문 과목이 따로 없다",
        "note": "과목이 없어 앱에서는 '이 요건을 채웠어요'로 표시한다."},
    ("p-db64f2a8", "cf-double"): {
        "id": "cf-double-thesis", "name": "졸업논문", "cut": r"\s*\+\s*졸업논문, 아동가족학논문작성 필수", "move": True,
        "text": "졸업논문(복수전공): 아동가족학논문작성 필수",
        "note": "논문작성 필수는 '18학번부터 적용'(학과 자료)."},
    ("p-8bc02fbf", "musicology-double"): {
        "id": "musicology-double-thesis", "name": "학사논문", "cut": r"\s*\+\s*학사논문 제출·발표", "src_from": "musicology-thesis",
        "text": "학사논문 제출·발표(복수전공): 전공이론 2개 학기 이수 뒤 논문을 내고 학기말 논문발표회에서 발표·심사 통과"},
    ("p-085d9249", "piano-double"): {
        "id": "piano-double-recitals", "name": "졸업연주", "from": 2021,
        "cut": r"\s*2021학번부터 학사과정 연주회·콘체르토·졸업연주와 과제곡\([^)]*\) 필수\.?",
        "text": "학사과정 연주회·콘체르토·졸업연주와 과제곡(Bach·고전·낭만·근현대 각 1곡)(복수전공, 2021학번부터)"},
}


def split_double_thesis(prog: dict) -> int:
    """복수전공 줄에 묶인 졸업논문을 따로 줄로 뺀다(DOUBLE_THESIS). 그 판에 double 에 걸린 thesis 줄이 이미 있으면 그대로. 뺀 줄 수"""
    n = 0
    for v in prog.get("versions") or []:
        reqs, out = v.get("requirements") or [], []
        has = any(r.get("type") == "thesis" and (not r.get("applies_to") or "double" in r["applies_to"]) for r in reqs)
        for r in reqs:
            out.append(r)
            spec = DOUBLE_THESIS.get((prog["id"], r["id"]))
            if not spec or has:
                continue
            r["text"] = re.sub(spec["cut"], "", r["text"]).strip()
            if spec.get("from") and v["entry_years"][1] < spec["from"]:
                continue  # 그 학번들에는 걸리지 않는다(줄 글에서 그 말만 뺀다)
            courses = []
            if spec.get("move"):
                courses, r["courses"] = r.get("courses") or [], []
            src = list(r.get("src") or [])
            if spec.get("src_from"):
                for x in reqs:
                    if x["id"] == spec["src_from"]:
                        src += [s for s in x.get("src") or [] if s not in src]
            row = {"id": spec["id"], "type": "thesis", "applies_to": ["double"], "text": spec["text"],
                   "min_count": len(courses) or None, "min_credits": None, "courses": courses, "status": "확인", "src": src, "name": spec["name"]}
            if spec.get("note"):
                row["note"] = spec["note"]
            if r.get("note") and "졸업논문은 과목이 아니라" in r["note"]:
                r["note"] = "졸업논문은 따로 줄(졸업논문)로 뺐다."
            out.append(row)
            n += 1
        v["requirements"] = out
    return n


def add_source(prog: dict, s: dict) -> str:
    """과정 sources 에 출처를 더하고 그 열쇠(같은 것이 있으면 그것)"""
    srcs = prog.setdefault("sources", {})
    for k, v in srcs.items():
        if v.get("title") == s.get("title") and v.get("locator") == s.get("locator"):
            return k
    n = 1 + max([int(k[1:]) for k in srcs if re.fullmatch(r"s\d+", k)] or [0])
    srcs[f"s{n}"] = dict(s)
    return f"s{n}"


def _covers(years: tuple[int, int], v: dict) -> bool:
    lo, hi = v["entry_years"]
    return years[0] <= lo and hi <= years[1]


def _fact(prog: dict, v: dict, r: dict) -> dict | None:
    """이 판의 이 줄에 걸린 사실(FACTS, COLLEGE_FACTS). 학번마다 다르면 그 학번들이 이 판을 다 덮는 것"""
    fact = FACTS.get((prog["id"], r["id"])) or COLLEGE_FACTS.get((prog.get("college"), r["id"]))
    return next((f for f in fact if _covers(f["years"], v)), None) if isinstance(fact, list) else fact


ROLES = ("single", "parallel", "double", "minor")


def _set_fact(prog: dict, r: dict, fact: dict, rows: list[dict] = ()) -> None:
    """줄에 사실을 넣는다. rows: 같은 판의 줄들(courses_of 가 찾는다)"""
    for k, val in fact.items():
        if k == "sources":
            r["src"] = list(dict.fromkeys(list(r.get("src") or []) + [add_source(prog, s) for s in val]))
        elif k == "src":
            r["src"] = [add_source(prog, s) for s in val]
        elif k == "without":
            for box in (r, *((r.get("extra") or {}).get("groups") or [])):
                if box.get("courses"):
                    box["courses"] = [c for c in box["courses"] if c["code"] not in val]
        elif k == "also":
            r["applies_to"] = [x for x in ROLES if x in {*(r.get("applies_to") or []), *val}]
        elif k == "courses_of":
            r["courses"] = list_of(rows, val)
        elif k == "more":
            have = {c["code"] for c in r.get("courses") or []}
            r["courses"] = [*(r.get("courses") or []), *copy.deepcopy([c for c in val if c["code"] not in have])]
        elif val is None and k in ("note", "extra", "name", "foreign", "sum", "entry_years"):
            r.pop(k, None)
        elif k != "years":
            r[k] = copy.deepcopy(val)


def list_of(rows: list[dict], rid: str) -> list[dict]:
    """같은 판의 이 줄에 적힌 과목(새로 베낀 것). 분야로 나뉜 줄은 모든 분야의 과목"""
    r = next(r for r in rows if r["id"] == rid)
    groups = (r.get("extra") or {}).get("groups") or []
    return copy.deepcopy(r["courses"] or list({c["code"]: c for g in groups for c in g.get("courses") or []}.values()))


def add_rows(prog: dict, table: list[dict]) -> int:
    """새 줄(NEW_ROWS 의 꼴)을 그 판에 넣는다(이미 있으면 그대로). 같은 줄 뒤에 여럿이면 적은 차례대로. 줄의 courses_of 는 같은 판의 그 줄에 적힌 과목(without 번호는 빼고). 넣은 줄 수"""
    n = 0
    for v in prog.get("versions") or []:
        for new in reversed(table):
            rows = v.get("requirements") or []
            at = next((i for i, r in enumerate(rows) if r["id"] == new["after"]), None)
            if at is None or not _covers(new["years"], v) or any(r["id"] == new["row"]["id"] for r in rows):
                continue
            row = {**copy.deepcopy(new["row"]), "src": [add_source(prog, s) for s in new["sources"]]}
            if "courses_of" in row:
                row["courses"] = list_of(rows, row.pop("courses_of"))
            out = row.pop("without", ())
            row["courses"] = [c for c in row.get("courses") or [] if c["code"] not in out]
            rows.insert(at + 1, row)
            n += 1
    return n


def refine(prog: dict) -> dict[str, int]:
    """과정 하나: 사실 → 외국어진행강좌 셈 꼴('권장'은 규칙 설명). 셀 수 있는 꼴로 바꾸기(requirements_lists.apply) 앞에. 바꾼 줄 수(종류별)"""
    pid, done = prog["id"], {}

    def hit(k):
        done[k] = done.get(k, 0) + 1

    split = split_double_thesis(prog)
    if split:
        done["복수전공 졸업논문 줄"] = split
    if pid in ANSWERED:
        prog["ask_department"] = [q for q in prog.get("ask_department") or [] if not any(w in q for w in ANSWERED[pid])]

    for v in prog.get("versions") or []:
        for r in v.get("requirements") or []:
            fact = _fact(prog, v, r)
            if fact:
                _set_fact(prog, r, fact)
                hit("사실")
            if r.get("type") != "ge":
                spec = foreign_spec(r.get("text"))
                if spec and spec.get("recommended"):
                    r["type"] = "rule"
                    hit("규칙 설명(권장)")
                elif spec and not r.get("courses"):
                    r["foreign"] = spec
                    hit("외국어진행강좌")
    new = add_rows(prog, NEW_ROWS.get(pid) or [])
    if new:
        done["새 줄"] = new
    return done


def mark_rules(prog: dict) -> int:
    """규칙 설명 줄 표시(type 'rule'). 셀 수 있는 꼴로 바꾼 뒤에(셀 수 있게 된 줄은 요건으로 남긴다). 바꾼 줄 수"""
    n = 0
    for v in prog.get("versions") or []:
        for r in v.get("requirements") or []:
            if is_rule(prog["id"], r):
                r["type"] = "rule"
                n += 1
    return n
