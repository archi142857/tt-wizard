"""연합전공과 연계전공의 요건 줄(update235). 학부대학과 전공 홈페이지, 스누지니에 올라온 이수규정을 사람이 읽고 적는다. 꼴은 requirement_readings.READINGS 와 같고, 그 뒤에 넣는다.

여는 학과가 따로 없는 과정이라(depts 가 빔) 앱은 여기 적힌 과목과 그 전공의 번호(accept)만 전공 학점으로 센다(requirements.js isMajorCourse).
과목 목록은 program_courses.json 에 둔다: 과정 id → 목록 이름 → '번호 이름 학점'. 뒤의 '~ 번호'는 같은 과목의 다른 번호, '| 번호'는 그 자리에 대신 인정되는 다른 과목이다.
다른 학과 과목을 몇 학점까지만 인정하는 전공은 그 과목을 목록에 넣지 않고 글로 밝힌다(한도까지만 세는 것은 엔진에 아직 없다). 한도가 없거나 '나머지 학점 안에서'인 전공은 목록에 넣는다.
표준 라이브러리만.
"""

from __future__ import annotations

import json
from pathlib import Path

import requirement_findings as findings
from requirement_readings import KEEPS, after, row

COURSES = json.loads((Path(__file__).resolve().parent / "program_courses.json").read_text(encoding="utf-8"))
ALL = findings.ALL
SEEN = "2026-12-24"
COUNTED_BY_HAND = "(앱은 이 과목을 세지 않음)"  # 한도는 있는데 어느 과목인지 정한 목록이 없는 인정 과목. 목록이 있으면 requirement_accepts 가 센다


def _page(title: str, url: str, locator: str) -> dict:
    return findings._doc(title, url, locator, SEEN)


def _courses(pid: str, *names: str) -> list[dict]:
    """program_courses.json 의 목록들(같은 번호는 한 번). 이름이 없으면 그 과정의 모두"""
    out = {}
    for n in names or COURSES[pid]:
        for x in COURSES[pid][n]:
            head, _, other = x.partition(" | ")
            c = findings.courses(head)[0]
            out.setdefault(c["code"], {**c, "alt_codes": other.split(), "or_codes": other.split()} if other else c)
    return list(out.values())


def _group(pid: str, name: str, *lists: str, **kw) -> dict:
    """분야 하나. lists 가 없으면 이름이 같은 목록"""
    return {"name": name, "courses": _courses(pid, *(lists or (name,))), **kw}


def _sure(*src: dict, **kw) -> dict:
    """지금 규정을 적은 쪽을 읽고 확인한 줄(출처는 그쪽으로 바꾼다)"""
    return {"status": "확인", "note": None, "src": src, **kw}


def _credits(role: str, value: int, *src: dict) -> list:
    return [(ALL, {role: value, "status": "확인"}, {role: "확인"}, src)]


def _whole(pid: str, credits: int, *lists: str) -> dict:
    """전공 학점 줄: 목록에 적힌 과목과 그 전공의 번호로 연 과목의 학점 합. 여기서는 대신 인정되는 과목('|')도 저마다 센다"""
    courses = [{k: v for k, v in c.items() if k not in ("alt_codes", "or_codes")} if "or_codes" in c else c for c in _courses(pid, *lists)]
    return {"name": "전공 학점", "min_count": None, "min_credits": credits, "sum": {"of": "major"}, "courses": courses, "extra": None}


def _total(id_: str, role: str, credits: int, text: str, pid: str, *lists: str) -> dict:
    return {**row(id_, role, role, text), **{k: v for k, v in _whole(pid, credits, *lists).items() if k != "extra"}}


def _older(id_: str, role: str, year: int, more: str = "") -> dict:
    return row(id_, "rule", role, f"{year - 1}년까지 선발된 학생은 종전 규정과 현행 규정 중 하나를 선택할 수 있음{more}")


def _like_ee(course: str) -> str:
    return f"졸업논문: {course}의 실험보고서를 전기·정보공학부 졸업논문 작성지침에 맞춰 작성하고, 담당교수의 평가와 전공주임교수의 승인을 받아야 함"


# ---------------------------------------------------------------- 연합전공(39학점)

_CHIP = _page("연합전공 인공지능반도체공학, 이수규정", "https://ssai.snu.ac.kr/이수규정/", "이수학점 표, 전공 선택 필수 표, 타과 전공선택 인정 교과목 표(2026-07-07)")
_CHIP_END = _page("연합전공 인공지능반도체공학, 졸업", "https://ssai.snu.ac.kr/졸업/", "졸업논문(2023-12-13)")

AI_CHIP = {
    "credits": _credits("double", 39, _CHIP),
    "accept": [(ALL, ("M3238.",))],
    # 2024 목록의 '혹은'을 전공필수로 읽은 세 줄이었다. 필수는 프로젝트뿐이다
    "rows": {"aisc-prog": _sure(_CHIP, id="aisc-core", type="major_choose", min_count=2, min_credits=4, courses=_courses("p-4d92ea73", "전공필수"),
                                text="전공필수 4학점 이상: 프로젝트 4과목 중 2과목. 인공지능 반도체 소자 설계 프로젝트는 반도체소자를 먼저 이수해야 함")},
    "drop": {"aisc-logic": ALL, "aisc-proc": ALL},
    "new": [
        after("aisc-core", _total("aisc-total", "double", 39, f"전공 39학점 이상: 전공필수 4학점 이상, 전공선택 35학점 이상. 다른 학과 인정 과목은 1과목 3학점까지 인정", "p-4d92ea73"), ALL, _CHIP),
        after("aisc-core", row("aisc-similar", "rule", "double", "비슷한 과목은 하나만 인정: 프로그래밍방법론과 컴퓨터프로그래밍, 논리설계 및 실험과 논리설계, 반도체집적공정과 반도체화학공정, "
                               "기계학습 기초 및 전기정보 응용과 기계학습 기초, 나노소재화학과 재료화학 2"), ALL, _CHIP),
        after("aisc-core", row("aisc-thesis", "thesis", "double", _like_ee("프로젝트 과목")), ALL, _CHIP_END),
    ],
    "asked": {"이수규정": None},
}

_ISC = _page("연합전공 정보문화학, 졸업요건(이수규정)", "https://isc.snu.ac.kr/졸업요건이수규정/", "전공필수와 전공선택, 졸업논문 대체 과목(2026-01-27)")
_ISC_LIST = _page("연합전공 정보문화학, 전공 교과목", "https://isc.snu.ac.kr/전공-교과목/", "전공 필수 교과목 이수 형식, 전공선택 목록(2026-01-13)")
_ISC_OTHER = _page("연합전공 정보문화학, 타 학과(부) 전공선택 인정교과목", "https://isc.snu.ac.kr/전공선택-인정교과목1/", "첫 문단(2026-01-27)")

INFO_CULTURE = {
    "credits": _credits("double", 39, _ISC),
    "accept": [(ALL, ("2114.", "M1313.", "M1317."))],
    "rows": {
        "isc-core": _sure(_ISC, _ISC_LIST, type="major_choose", min_count=4, min_credits=12, courses=[],
                          text="전공필수 4과목 12학점: 정보문화기술입문, HCI이론 및 실습, 디지털 미디어의 이해, 그리고 디지털영상실습 1이나 2(2025년 이후 졸업생부터). "
                               "2025년 2학기까지 수강한 영상 문화 입문은 디지털영상실습 대신 인정",
                          extra={"groups": [_group("p-85768b17", "정보문화기술입문, HCI이론 및 실습", "전공필수", min_count=2), _group("p-85768b17", "디지털 미디어의 이해", min_count=1),
                                            _group("p-85768b17", "디지털영상실습", min_count=1)]}),
        "isc-capstone": _sure(_ISC, text="졸업논문 대체: 산학연구실습이나 창의연구실습 중 1과목 이상"),
        "isc-total": _sure(_ISC, _ISC_LIST, _ISC_OTHER, type="double", **_whole("p-85768b17", 39),
                           text=f"전공 39학점 이상: 전공필수 12학점, 전공선택 27학점(9과목). 다른 학과 인정 과목은 주전공 학과에서 개설한 과목 6학점, 그 밖의 학과에서 개설한 과목 3학점까지 인정"),
    },
    "asked": {"이수규정": None},
}

_MOT = _page("연합전공 기술경영, 교과목이수에 관한 규정", "https://mot.snu.ac.kr/course_regulation/", "이수 학점, 영역별 전공필수 과목, 전공선택 인정과목(2025-07-23)")
_MOT_AREAS = {1: ("경제경영원론", 1), 2: ("재무와 회계", 1), 3: ("제품과 서비스 전략", 1), 4: ("조직과 리더십", 1), 5: ("의사결정방법론", 1), 6: ("기술경영", 2)}

TECH_MANAGEMENT = {
    "credits": _credits("double", 39, _MOT),
    "rows": {
        **{f"tm-g{k}": _sure(_MOT, name=name, min_count=n, courses=_courses("p-5f19ca61", f"영역 {k}"),
                             text=f"전공필수 영역 {k} {name}: {len(COURSES['p-5f19ca61'][f'영역 {k}'])}과목 중 {n}과목") for k, (name, n) in _MOT_AREAS.items()},
        "tm-dup": _sure(_MOT, type="rule", text="비슷한 과목의 인정 한도: 경제원론 1, 경제원론 2, 경영을 위한 경제학은 셋 중 2과목만, 생산서비스운영과 생산관리는 1과목만, 경영과학과 경영과학 1은 1과목만 전공 학점으로 인정"),
    },
    "new": [
        after("tm-g6", _total("tm-total", "double", 39, "전공 39학점 이상: 전공필수 7과목 21학점, 전공선택 6과목 18학점. 목록에 없는 산업공학과, 경제학부, 경영대학 과목은 전공주임교수가 인정한 것만 포함", "p-5f19ca61"), ALL, _MOT),
        after("tm-dup", _older("tm-older", "double", 2025, ". 2025년부터 영역 1에서 경영학원론이 현대경영이론으로, 영역 4에서 조직행위론이 조직행동론으로 바뀜"), ALL, _MOT),
    ],
    "asked": {"이수규정": None},
}

_GEM = _page("학부대학, 연합전공과 연계전공 공지('글로벌환경경영학 전공이수규정 및 교과과정')", "https://snuc.snu.ac.kr/학부대학-주관-연합·연계전공-공지사항/?mod=document&uid=616", "이수학점, 전공필수, 규정 ①~③(2025-10-25)")
_GEM_HOME = _page("학부대학, 연합전공 글로벌환경경영학", "https://snuc.snu.ac.kr/학부대학-주관-연합전공/글로벌환경경영학/", "규정 ①~③(2026-10-23)")
_GEM_LATE = "과학기술 2025년까지"


def _gem_fields(credits: int, *late: str) -> dict:
    """소속 전공의 계열에 따라 한쪽만 걸리는 기준이라 두 분야를 모두 조건부로 둔다"""
    pid, words = "p-74c7d4dc", f"{credits}학점 이상 수강해야 해요."
    return {"min_count": None, "min_credits": None, "courses": [], "extra": {"groups": [
        _group(pid, "인문사회, 정책, 경영", "인문사회", "인문사회 인정", min_credits=credits, cond=f"소속 전공이 이공계열이면 인문사회, 정책, 경영 분야를 {words}"),
        _group(pid, "과학기술", "과학기술", "과학기술 인정", *late, min_credits=credits, cond=f"소속 전공이 인문사회계열이면 과학기술 분야를 {words}")]}}


GLOBAL_ENV = {
    "split": (2026,),
    "credits": _credits("double", 39, _GEM),
    "accept": [(ALL, ("538.", "M1729.", "M3713."))],
    "rows": {
        "gem-core": [_sure(_GEM, years=(2026, 2026), min_count=5, min_credits=15, courses=_courses("p-74c7d4dc", "전공필수 2026"), text="전공필수 5과목 15학점(2026년 진입생부터)"),
                     _sure(_GEM, min_count=4, min_credits=None, courses=_courses("p-74c7d4dc", "전공필수 2025"),
                           text="전공필수 4과목(2025년까지 진입한 학생). 생태학 대신 일반생태학도 인정. 환경경영세미나는 2025년에 폐지되어, 이수하지 않았으면 글로벌환경경영 특강으로 대신함")],
        "gem-dist": [_sure(_GEM, _GEM_HOME, years=(2026, 2026), name="다른 계열 분야", **_gem_fields(13),
                           text="소속 전공이 이공계열이면 인문사회, 정책, 경영 분야를, 인문사회계열이면 과학기술 분야를 13학점 이상 이수(전공 최소 학점의 1/3)"),
                     _sure(_GEM, _GEM_HOME, name="다른 계열 분야", **_gem_fields(20, _GEM_LATE),
                           text="소속 전공이 이공계열이면 인문사회, 정책, 경영 분야를, 인문사회계열이면 과학기술 분야를 20학점 이상 이수(전공 최소 학점의 1/2)")],
        "gem-intern": _sure(_GEM, _GEM_HOME, min_count=1, text="인턴과정: 졸업 전에 160시간 이상을 마친 뒤 환경경영 실습(인턴과정)을 수강"),
        "gem-thesis": _sure(_GEM, _GEM_HOME, text="학사학위논문: 지도교수를 정해 논문을 작성하고 발표"),
    },
    "new": [
        after("gem-dist", _total("gem-total", "double", 39, "전공 39학점 이상(전공필수 포함)", "p-74c7d4dc", "전공필수 2026", "인문사회", "과학기술", "인문사회 인정", "과학기술 인정"), (2026, 2026), _GEM),
        after("gem-dist", _total("gem-total", "double", 39, "전공 39학점 이상(전공필수 포함)", "p-74c7d4dc"), (2025, 2025), _GEM),
        after("gem-thesis", row("gem-until-2025", "rule", "double", "2025년까지 수강한 것만 전공으로 인정하는 과목: " + ", ".join(c["name"] for c in _courses("p-74c7d4dc", _GEM_LATE))), ALL, _GEM),
    ],
    "asked": {"이수규정": None},
}

_PPE = _page("연합전공 정치경제철학, 교육과정", "https://ppe.snu.ac.kr/curriculum/", "연합전공(2024년 2학기 이후 진입)의 영역별 최소 이수 학점과 졸업 요건(2026-12-17)")
_PPE_OLD = _page("연합전공 정치경제철학, 교육과정", "https://ppe.snu.ac.kr/curriculum/", "연계전공(2024년 1학기까지 진입)(2026-12-17)")

PPE = {
    "credits": _credits("double", 39, _PPE),
    "accept": [(ALL, ("M3659.", "M2908."))],
    "rows": {
        "ppe-own": _sure(_PPE, courses=_courses("p-17c61991", "자체"), text="연합전공 자체 교과목 6학점 이상"),
        "ppe-phil": _sure(_PPE, text="철학 교과목 6학점 이상"),
        "ppe-pol": _sure(_PPE, courses=[], text="정치외교학 교과목 6학점 이상(정치학원론 포함)",
                         extra={"groups": [_group("p-17c61991", "정치학원론", min_count=1), _group("p-17c61991", "그 밖의 정치외교학 교과목", "정치외교학")]}),
        "ppe-econ1": _sure(_PPE, name="경제원론 1", text="경제원론 1과 미시경제이론 중 3학점 이상"),
        "ppe-econ2": _sure(_PPE, name="경제원론 2", text="경제원론 2와 거시경제이론 중 3학점 이상"),
    },
    "new": [
        after("ppe-econ2", _total("ppe-total", "double", 39, "전공 39학점 이상: 영역별 24학점과 나머지 15학점. 나머지는 연합전공 교과목이나 전공선택 인정 교과목에서 채움", "p-17c61991"), ALL, _PPE),
        after("ppe-econ2", row("ppe-thesis", "thesis", "double", "졸업논문: 학사학위논문을 제출해 심사에 합격"), ALL, _PPE),
    ],
    "asked": {"이수규정": None},
}

_EAH = _page("연합전공 동아시아비교인문학, 이수규정", "https://easia.snu.ac.kr/이수규정/", "제3조, 제4조(2025-03-25)")
_EAH_LIST = _page("연합전공 동아시아비교인문학, 교과목 개관", "https://easia.snu.ac.kr/교과목-개관/", "전공필수 안내와 교과목 표(2025-05-15)")

EAST_ASIA = {
    "credits": _credits("double", 39, _EAH),
    "accept": [(ALL, ("M3563.",))],
    "rows": {"eah-core": _sure(_EAH, _EAH_LIST, min_count=2, min_credits=6, text="전공필수 2과목 6학점. 두 과목 모두 1학기에만 열림")},
    "new": [
        after("eah-core", _total("eah-total", "double", 39, "전공 39학점 이상(전공필수 6학점 포함)", "p-f0f8e8fb"), ALL, _EAH, _EAH_LIST),
        after("eah-core", row("eah-thesis", "thesis", "double", "졸업논문: 동아시아 비교인문학 연구지도를 수강하고 학위논문을 제출"), ALL, _EAH),
    ],
    "asked": {"이수규정": None},
}

_IC = _page("연합전공 지능형통신, 프로그램", "https://aicom.snu.ac.kr/program", "이수규정과 졸업요건")

COMMUNICATIONS = {
    "credits": _credits("double", 39, _IC),
    "accept": [(ALL, ("M3495.",))],
    "rows": {"ic-rule": {"id": "ic-core", "type": "major_required", "status": "부분", "src": (_IC,), "name": "전공필수",
                         "text": "전공필수 21학점(선택적 전공필수 포함). 어느 과목이 전공필수인지는 공개된 자료에서 확인되지 않음"}},
    "new": [
        after("ic-core", _total("ic-total", "double", 39, f"전공 39학점 이상: 전공필수 21학점, 전공선택 18학점 이상. 다른 학과 인정 과목은 3학점까지 인정{COUNTED_BY_HAND}", "p-282c121e"), ALL, _IC),
        after("ic-core", row("ic-similar", "rule", "double", "빗금(/)으로 나눈 목록마다 1과목만 선택: 선형대수학 1, 선형대수학, 전기시스템선형대수 / 자료구조의 기초, 자료구조 / 전자기학, 전자기파와 광학, 전기와 자기 / "
                             "통신의 기초, 데이터통신 / 컴퓨터네트워크, 데이터통신망의 기초 / 컴퓨터 시스템 프로그래밍, 시스템프로그래밍, 시스템소프트웨어특강 / 로봇공학개론, 로봇공학입문 / 인공지능, 딥러닝의 기초 / "
                             "경영과학 1, 네트워크 프로토콜 설계 및 실습, 자동차공학, 언어와 정보처리"), ALL, findings._genie(2025)),
        after("ic-core", row("ic-thesis", "thesis", "double", _like_ee("프로젝트 강좌")), ALL, _IC),
    ],
    "asked": {"이수규정": "전공필수 21학점(선택적 전공필수 포함)에 드는 과목"},
}

# 스누지니 글로 확인한다(says)
_MEDIA_TEXT = findings._genie(2025, 2026)

MEDIA_ART = {
    "credits": _credits("double", 39, _MEDIA_TEXT),
    "accept": [(ALL, ("613.",))],
    "rows": {"ma-rule": {"id": "ma-total", "type": "double", "status": "부분", **_whole("p-499f3ab6", 39, "전공선택"),
                         "text": f"전공 39학점 이상. 다른 학과의 전공선택 인정 과목은 10학점까지 인정{COUNTED_BY_HAND}"}},
    "new": [
        after("ma-total", row("ma-exhibit", "thesis", "double", "졸업전시: 작품을 출품해야 함")),
        after("ma-total", row("ma-studio", "major_choose", "double", "졸업전시 준비 과목: 졸업전시에 참여하는 학기와 그 직전 학기에 미디어 스튜디오 1, 2와 다차원 미디어 스튜디오 1, 2 중 열리는 과목을 1과목씩 수강(같은 과목을 두 번 수강할 수 있음)",
                              "; ".join(COURSES["p-499f3ab6"]["졸업전시"]), 2)),
    ],
    "says": {
        "ma-total": [r"39학점 이상 이수", r"전공선택 인정과목은 10학점까지만 수강 및 인정 가능"],
        "ma-exhibit": r"졸업전시에 작품 출품",
        "ma-studio": r"미디어스튜디오 1,2/ 다차원 미디어 스튜디오 1,2> 중 개설된 교과목을 반드시 수강하여야 한다\. → 2개 학기 동안 2개 교과목 수강 필수",
    },
    "asked": {"이수규정": None},
}

_VENTURE_TEXT = findings._genie(2025)

VENTURE = {
    "credits": _credits("double", 39, _VENTURE_TEXT),
    "accept": [(ALL, ("251.", "M1338.", "M2171.", "M2836."))],  # 경영학과가 전공으로 인정하는 모든 과목(2024 전공별 교과목의 이수규정 ④)
    "rows": {
        "vm-core": {"text": "전공필수 4과목 12학점", "min_count": 4, "min_credits": 12},
        "vm-lab": {"name": "창업론 실습", "text": "전공필수: 창업론 실습 1, 2 중 1과목. 둘 다 수강하면 1과목은 전공선택으로 인정", "min_count": 1},
        "vm-elec": {"name": "벤처경영학 전공선택", "type": "major_choose", "min_credits": 9, "courses": _courses("p-71f38ec1", "벤처경영학"), "text": "벤처경영학에서 개설한 전공선택 과목 9학점 이상(2020년 1학기 진입생부터)"},
    },
    "new": [
        after("vm-elec", _total("vm-total", "double", 39, "전공 39학점 이상: 전공필수 15학점, 전공선택 24학점. 경영학과가 전공으로 인정하는 모든 과목도 전공선택으로 인정", "p-71f38ec1")),
        after("vm-elec", row("vm-report", "thesis", "double", "졸업논문 대체: 벤처경영학 연합전공 졸업보고서")),
        after("vm-elec", _older("vm-older", "double", 2023), ALL, _VENTURE_TEXT),
    ],
    "says": {
        "vm-core": (r"전공필수 15학점, 전공선택 24학점.*가\. 벤처 ?창업론 나\. 기술 트렌드와 사업기회 분석 다\. 창조와 혁신 라\. 사회적 기업의 창업 마\. 창업론실습1 / 창업론실습2", KEEPS),
        "vm-lab": (r"'마'는 선택적 필수과목으로 두 과목 모두 이수한 경우 한 과목은 전공 선택으로 인정", KEEPS),
        "vm-elec": (r"2020\.1학기 진입생부터는 벤처경영 개설 전선과목 9학점 이상 이수", KEEPS),
        "vm-total": (r"총 이수 전공학점: 39학점", KEEPS),
        "vm-report": (r"벤처경영 연합전공 졸업보고서", KEEPS),
    },
    "asked": {"이수규정": None},
}

_CS_LIST = _page("계산과학 전공 교과목 및 타 학과(부) 전공 인정 교과목(붙임2)", "https://snuc.snu.ac.kr/wp-content/uploads/sites/305/2025/04/붙임2계산과학-교과목.pdf", "타 학과(부) 전공 인정 교과목")

COMPUTATION = {
    "accept": [(ALL, ("3349.", "M1421."))],
    "rows": {"cs-elective": {"id": "cs-total", "type": "double", **_whole("p-558e07aa", 39), "sources": (_CS_LIST,),
                             "text": "전공 39학점 이상: 전공필수 18학점, 전공선택 21학점 이상. 전공선택은 계산과학 과목과 다른 학과 전공 인정 과목에서 채움"}},
    "asked": {"이수규정": None},
}

_AI = _page("연합전공 인공지능 이수규정", "https://imai.snu.ac.kr/academics/requirements/", "학점, 타과 전공선택 인정")

AI = {
    "accept": [(ALL, ("M3244.",))],
    "rows": {"ai-prog": {"name": "컴퓨터프로그래밍"}, "ai-ds": {"name": "자료구조"}, "ai-sem": {"name": "인공지능 세미나"}, "ai-algo": {"name": "알고리즘"}},  # 네 줄이 모두 '전공필수'로 보였다
    "drop": {"ai-other-dept": ALL},  # 다른 학과 과목 3과목까지는 전공 학점 줄에 있다
    "new": [
        after("ai-sel-dl", {**_total("ai-total", "double", 39, "전공 39학점 이상: 전공필수 10학점 이상과 전공선택(전공선택필수 6학점 이상 포함). 다른 학과의 전공선택 인정 과목은 3과목까지 인정", "p-21e29be7"),
                            "note": "학부 공지(2026.7.21.)로 2026-2부터 다른 학과 과목의 기준 변경 예고(기존 '학생당 최대 6학점'). 변경 내용 미확인."}, ALL, _AI),
        after("ai-sel-dl", row("ai-similar", "rule", "double", "비슷한 과목은 하나만 인정: 컴퓨터구조와 컴퓨터조직론, 컴퓨터그래픽스와 시스템소프트웨어특강, 운영체제와 운영체제의 기초, 컴파일러와 컴파일러의 기초, "
                                   "논리설계와 논리설계 및 실험, 디지털신호처리와 디지털신호처리의 기초"), ALL, _AI),
    ],
    "asked": {"이수규정": None},
}

_HST = _page("연합전공 과학기술의학 교과과정(붙임2, 260929 update)", "https://snuc.snu.ac.kr/wp-content/uploads/sites/305/2026/09/붙임2_과학기술의학_교과과정_260929_update.pdf", "II. 이수 규정, 영역별 교과목 표")
_HST_AREAS = {1: "해부/생리", 2: "병리/약리", 3: "생명과학", 4: "신경", 5: "면역/종양", 6: "기기/장비", 7: "분자-세포공학/소재", 8: "정보/데이터", 9: "공학 기초/공통"}


def _hst_fields(who: str, each: tuple, all_: tuple) -> dict:
    """소속에 따라 한쪽만 걸리는 영역 기준: 저마다 1과목인 영역과 모두 15학점"""
    pid = "p-526889bd"
    return {"min_count": None, "min_credits": None, "courses": [], "sources": (_HST,), "extra": {"groups": [
        *(_group(pid, _HST_AREAS[k], f"영역 {k}", min_count=1, cond=f"{who}이면 {_HST_AREAS[k]} 영역에서 1과목 이상 수강해야 해요.") for k in each),
        _group(pid, f"영역 {all_[0]}~{all_[-1]} 합계", *(f"영역 {k}" for k in all_), min_credits=15, cond=f"{who}이면 영역 {all_[0]}~{all_[-1]}에서 15학점 이상 수강해야 해요.")]}}


HEALTH_TECH = {
    "rows": {
        "hst-intro": {"name": "의학 개론"},
        "hst-eng": {"name": "공학개론"},
        "hst-core": {"name": "과학기술의학"},
        "hst-area-eng": {"name": "의학 영역", **_hst_fields("공과대학 학생", (1, 2, 3), (1, 2, 3, 4, 5))},
        "hst-area-med": {"name": "공학 영역", **_hst_fields("의과대학 학생", (6, 7, 8), (6, 7, 8, 9))},
    },
    "new": [after("hst-area-med", row("hst-total", "double", "double", "전공 39학점 이상: 필수 6과목 18학점과 영역별 과목. 필수 과목은 아직 과목 번호가 없어 앱이 세지 않음", name="전공 학점"), ALL, _HST)],
}


# ---------------------------------------------------------------- 연계전공(21학점)

_LINKED = _page("학부대학, 연계전공 안내", "https://snuc.snu.ac.kr/연계전공/", "이수 안내와 연계전공 목록(2025-04-29)")

PPE_LINKED = {
    "credits": _credits("minor", 21, _PPE_OLD),
    "accept": [(ALL, ("M3659.", "M2908."))],
    "rows": {"ppe-l-rule": _sure(_PPE_OLD, id="ppe-l-core", type="distribution", name="핵심 교과목", min_count=3, min_credits=9,
                                 text="핵심 교과목 3과목 9학점 이상: 정치외교학부, 경제학부, 철학과에서 1과목 이상씩",
                                 extra={"groups": [_group("p-6861092c", n, min_count=1) for n in ("정치외교학부", "경제학부", "철학과")]})},
    "new": [
        after("ppe-l-core", row("ppe-l-new", "major_choose", "minor", "신설 교과목 1과목 3학점 이상", "; ".join(COURSES["p-6861092c"]["신설"]), 1, 3, name="신설 교과목"), ALL, _PPE_OLD),
        after("ppe-l-core", _total("ppe-l-total", "minor", 21, "전공 7과목 21학점 이상: 핵심 9학점, 신설 3학점, 기타 9학점. 기타는 전공선택 인정 교과목에서도 채울 수 있음", "p-6861092c"), ALL, _PPE_OLD,
              _page("서울대학교, 2024 전공별 교과목(학사과정)", "https://www.snu.ac.kr/webdata/uploads/kor/file/2025/04/Undergraduate_Course_List_2024.pdf", "1134. 연계전공 정치－경제－철학 p.162(전공선택 인정과목)")),
        after("ppe-l-core", row("ppe-l-until", "rule", "minor", "2024년 1학기까지 이 연계전공에 진입한 학생에게만 적용. 2024년 2학기부터는 연합전공 정치경제철학으로만 선발"), ALL, _PPE_OLD),
    ],
    "asked": {"이수규정": None},
}

_RUS = _page("노어노문학과, 연계전공 러시아학 졸업 이수규정", "https://russian.snu.ac.kr/졸업이수규정-3/", "①~③과 중복인정 안내, 2026-1 이수표준(2026-02-24)")

RUSSIAN = {
    "credits": _credits("minor", 21, _RUS),
    "accept": [(ALL, ("1061.", "M3714."))],
    "rows": {
        "rs-intro": _sure(_RUS, min_count=1, min_credits=3, text="전공필수: 러시아학입문"),
        "rs-lang": _sure(_RUS, name="러시아어", text="러시아어: SNULT 러시아어 50점 이상, 또는 초급 이상의 러시아어 강좌 2과목 6학점 이상(B- 이상)",
                         extra={"groups": [_group("p-31f9ba48", "러시아어 강좌", "러시아어", min_count=2, cond="SNULT 러시아어 50점 이상을 받지 않았으면 러시아어 강좌 2과목(6학점) 이상을 B- 이상으로 이수해야 해요.")]}),
        "rs-dist": _sure(_RUS, name="분야별 과목", min_count=6, min_credits=18, courses=[], text="연계전공, 인문대학, 사회과학대학에서 개설한 과목을 각각 2과목 6학점 이상",
                         extra={"groups": [_group("p-31f9ba48", n, min_count=2, min_credits=6) for n in ("연계전공", "인문대학", "사회과학대학")]}),
    },
    "new": [after("rs-dist", _total("rs-total", "minor", 21, "전공 21학점 이상(러시아학입문 포함). 주전공과 중복해 인정되지 않음", "p-31f9ba48", "입문", "연계전공", "인문대학", "사회과학대학"), ALL, _RUS)],
    "asked": {"이수규정": None},
}

_LAS = _page("서어서문학과, 라틴아메리카학 연계전공", "https://spanish.snu.ac.kr/latinamerican-studies/", "과목 이수규정 ①과 ②, 진입생 표(2026-09-11)")

LATIN = {
    "credits": _credits("minor", 21, _LAS),
    "accept": [(ALL, ("1071.", "M1245."))],
    "rows": {
        "las-core": _sure(_LAS, name="라틴아메리카학 영역", min_count=3, min_credits=9, courses=_courses("p-1d53fe3a", "라틴아메리카학"),
                          text="라틴아메리카학 영역에서 3과목 9학점 이상. 라틴아메리카와 기술 문명은 2026학년도 1학기 전에 수강한 경우만 인정(2026년 진입생부터)"),
        "las-total": _sure(_LAS, type="minor", **_whole("p-1d53fe3a", 21), text="전공 21학점 이상. 2022학년도부터 스페인어 문법 1, 중급스페인어회화는 인정되지 않고 중남미시연습은 인정"),
    },
    "asked": {"이수규정": None},
}

_STS = _page("연계전공 과학기술학, 전체 교과목 및 이수 규정", "https://sts.snu.ac.kr/전체-교과목-및-이수-규정/", "2026년 기준과 2025년 기준의 이수규정 1~4(2026-11-19)")
_STS_LATER = ("M2173.005000", "M2888.001100")  # 2026년 기준부터

SCIENCE_STUDIES = {
    "split": (2026,),
    "credits": _credits("minor", 21, _STS),
    "accept": [(ALL, ("M2888.",))],
    "rows": {
        "sts-explore": _sure(_STS, name="탐색 교과목", text="탐색 교과목 9학점 이상"),
        "sts-deep": [_sure(_STS, years=(2026, 2026), name="심화 선택 교과목", courses=_courses("p-431861ea", "심화 선택"), text="심화 선택 교과목 9학점 이상"),
                     _sure(_STS, name="심화 선택 교과목", courses=[c for c in _courses("p-431861ea", "심화 선택") if c["code"] not in _STS_LATER], text="심화 선택 교과목 9학점 이상")],
        "sts-other": _sure(_STS, id="sts-total", type="minor", **_whole("p-431861ea", 21),
                           text="전공 21학점 이상: 탐색 9학점, 심화 선택 9학점, 기타 3학점. 기타는 탐색, 심화 선택, 관련 교과목(정보사회와 사이버사회, 한국과학기술사)에서 채움"),
    },
    "new": [after("sts-total", _older("sts-older", "minor", 2026), ALL, _STS)],
    "asked": {"이수규정": None},
}

_EUR = _page("학부대학, 연계전공 유럽지역학", "https://snuc.snu.ac.kr/학부대학-주관-연계전공/유럽지역학/", "이수 안내(2026-04-06)")
_EUR_LIST = _page("연계전공 유럽지역학, 전공 교과목 2025-2(PDF)", "https://snuc.snu.ac.kr/wp-content/uploads/sites/305/2025/11/붙임5유럽지역학-전공-교과목2025-2업데이트.pdf", "교과목 표(2025-09-08)")

# 언어 능력은 2024년 책자에만 적혀 있다(학부대학 쪽과 2025-2 교과목 표에는 없는 말)
_EUR_LANG = _page("서울대학교, 2024 전공별 교과목(학사과정)", "https://www.snu.ac.kr/webdata/uploads/kor/file/2025/04/Undergraduate_Course_List_2024.pdf", "2021. 연계전공 유럽지역학 p.163(과목 이수규정 ②)")

EUROPE = {
    "credits": _credits("minor", 21, _LINKED),
    "accept": [(ALL, ("2021.", "M3715."))],
    "rows": {
        "eu-total": _sure(_LINKED, _EUR_LIST, type="minor", **_whole("p-d1ae6cef", 21), text="전공 21학점 이상(연계전공 공통 기준)"),
        "eu-cross": _sure(_EUR, _EUR_LIST, _EUR_LANG, name="대학별 과목", min_count=6, min_credits=18, courses=[], text="사회과학대학과 인문대학에서 각각 3과목 9학점 이상. 불어불문학과 과목은 프랑스어, 독어독문학과 과목은 독일어 능력이 필요함",
                          extra={"groups": [_group("p-d1ae6cef", n, min_count=3, min_credits=9) for n in ("사회과학대학", "인문대학")]}),
    },
    "asked": {"이수규정": None},
}

_PERF = _page("연계전공 공연예술학, 연계전공 소개", "https://performingarts.snu.ac.kr/공연예술학-연계전공-소개/", "커리큘럼 표, 이수학점(2026-04-28)")

PERFORMING_ARTS = {
    "credits": _credits("minor", 21, _PERF),
    "rows": {"perf-rule": _sure(_PERF, id="perf-total", type="minor", name="전공 학점",
                                text="전공 21학점 이상: 전공필수 6학점(연극사, 연극미학, 연극제작실습 중), 전공선택 15학점 이상. 연극사와 연극제작실습은 아직 열리지 않은 신설 예정 과목")},
    "asked": {"이수규정": None},
}

_RET = _page("연계전공 리테일, 전공교과목", "https://retail.snu.ac.kr/전공교과목/", "필수 교과, 선택 교과 표(2025-11-10)")
_RET_OTHER = _page("연계전공 리테일, 전공선택 인정 교과목", "https://retail.snu.ac.kr/전공선택인정교과목/", "교과목 표(2025-11-10)")

RETAIL = {
    "credits": _credits("minor", 21, _RET),
    "accept": [(ALL, ("M3754.",))],
    "rows": {"ret-rule": _sure(_RET, id="ret-core", type="major_required", min_count=2, min_credits=6, courses=_courses("p-17341675", "필수"), text="전공필수 2과목 6학점")},
    "new": [after("ret-core", _total("ret-total", "minor", 21, "전공 21학점 이상: 전공필수 6학점, 전공선택 15학점. 전공선택은 선택 교과와 전공선택 인정 교과목에서 채움", "p-17341675"), ALL, _RET, _RET_OTHER)],
    "asked": {"이수규정": None},
}

_FILM = _page("연계전공 영화영상학, 전공 이수 요건", "https://filmstudies.snu.ac.kr/major_requirements/", "이수 요건(2025-04-20)")
_FILM_LIST = _page("연계전공 영화영상학, 전공 교과목", "https://filmstudies.snu.ac.kr/major_courses/", "전공필수, 전공선택, 전공선택인정 표(2025-07-24)")

FILM = {
    "credits": _credits("minor", 21, _FILM),
    "accept": [(ALL, ("M3699.",))],
    "rows": {"film-rule": _sure(_FILM, _FILM_LIST, id="film-core", type="major_choose", min_count=2, min_credits=6, courses=_courses("p-b68e4d7a", "전공필수"), text="전공필수 3과목 중 2과목 6학점 이상")},
    "new": [after("film-core", _total("film-total", "minor", 21, "전공 21학점 이상: 전공필수 6학점 이상, 나머지는 전공선택과 전공선택 인정 교과목. 졸업논문은 없음", "p-b68e4d7a"), ALL, _FILM, _FILM_LIST)],
    "asked": {"이수규정": None},
}

_KOS = _page("연계전공 한국학, 이수요건", "https://koreanstudies.snu.ac.kr/이수요건/", "이수요건(2026-03-04)")
_KOS_CORE = _page("연계전공 한국학, 핵심교과목", "https://koreanstudies.snu.ac.kr/핵심교과목/", "교과목 표(2026-03-04)")
_KOS_GENERAL = _page("연계전공 한국학, 일반교과목", "https://koreanstudies.snu.ac.kr/일반교과목/", "교과목 표(2026-03-04)")

KOREAN_STUDIES = {
    "credits": _credits("minor", 21, _KOS),
    "accept": [(ALL, ("M3755.",))],
    "rows": {"kor-rule": _sure(_KOS, _KOS_CORE, id="kos-core", type="major_choose", name="핵심교과목", min_count=3, min_credits=9, courses=_courses("p-b3d6648f", "핵심교과목"), text="핵심교과목 6과목 중 3과목 9학점 이상")},
    "new": [
        after("kos-core", row("kos-general", "major_choose", "minor", "일반교과목 12학점 이상", "; ".join(COURSES["p-b3d6648f"]["일반교과목"]), None, 12, name="일반교과목"), ALL, _KOS, _KOS_GENERAL),
        after("kos-core", _total("kos-total", "minor", 21, "전공 21학점 이상: 핵심교과목 9학점, 일반교과목 12학점", "p-b3d6648f"), ALL, _KOS, _KOS_CORE, _KOS_GENERAL),
        after("kos-core", row("kos-depts", "rule", "minor", "세 곳 이상의 학과(연계전공 포함)에서 개설한 과목을 이수해야 함. 이수 기준은 입학 연도 이후의 기준 중에서 선택할 수 있음"), ALL, _KOS),
    ],
    "asked": {"이수규정": None},
}

_FE = _page("연계전공 금융경제, 이수 요건", "https://finecon.snu.ac.kr/이수-요건/", "교과과정 표, 이수요건, 주의사항(2026-12-18)")

FINANCE_ECON = {
    "credits": _credits("minor", 21, _FE),
    "rows": {
        "fe-core": _sure(_FE, min_count=3, min_credits=9, text="전공필수 3과목 9학점. 주전공의 필수 과목과 겹치면 필수 요건은 채운 것으로 인정하지만, 학점은 주전공에만 인정하므로 이 전공의 다른 과목을 더 이수해야 함"),
        "fe-choose": _sure(_FE, name="선택필수", min_count=1, text="선택필수: '주식, 채권, 파생금융상품 1: 이론'과 재무관리 중 1과목. 둘 다 수강하면 1과목은 전공선택으로 인정"),
        "fe-total": _sure(_FE, type="minor", **_whole("p-46b9fb4b", 21), text="구성 교과목에서 7과목 21학점 이상. 파생금융상품론 대신 파생금융상품론연구를 수강해도 인정"),
    },
    "new": [after("fe-total", row("fe-ethics", "other", "minor", "금융윤리 특강: 졸업 전에 참석(무학점)"), ALL, _FE)],
    "asked": {"이수규정": None},
}

_DSH = _page("연계전공 인문데이터과학, 이수규정", "https://dsh.snu.ac.kr/이수규정/", "이수규정과 영역별 교과목(2025-08-06)")

HUMAN_DATA = {
    "credits": _credits("minor", 21, _DSH),
    "accept": [(ALL, ("M2911.",))],
    "rows": {"dsh-core": _sure(_DSH, min_count=3, min_credits=9, text="전공필수 3과목 9학점")},
    "new": [after("dsh-core", _total("dsh-total", "minor", 21, "전공 21학점 이상(전공필수 9학점 포함). 콘텐츠 영역과 처리 및 실험 영역 중 하나를 선택해 이수하고 다른 영역도 3학점 이상 이수하는 것을 권장", "p-7c0ad312"), ALL, _DSH)],
    "asked": {"이수규정": None},
}

_CNP = _page("연계전공 고전문헌학, 그리스어&라틴어 트랙", "https://cnp.snu.ac.kr/그리스어라틴어-트랙/", "‘필’ 표시 과목, 트랙 이수규정 안내(2024-07-11)")
_CNP_HAN = _page("연계전공 고전문헌학, 한문트랙", "https://cnp.snu.ac.kr/한문트랙/", "‘필’ 표시 과목, 트랙 이수규정 안내(2024-12-20)")
_CNP_HOME = _page("연계전공 고전문헌학, 전공 소개", "https://cnp.snu.ac.kr/전공-소개/", "넷째 문단(2023-12-11)")

CLASSICS = {
    "credits": _credits("minor", 21, _CNP, _CNP_HAN),
    "accept": [(ALL, ("M2910.",))],
    "rows": {
        "cp-core": _sure(_CNP, _CNP_HAN, type="major_choose", min_count=3, min_credits=9, courses=[], text="전공필수 3과목 9학점: 동아시아 문헌과 규장각, 서양고전문헌학입문, 그리고 고전문헌번역연습 1(한문 트랙)이나 2(그리스어, 라틴어 트랙)",
                         extra={"groups": [_group("p-993fb716", "공통 필수", "전공필수", min_count=2), _group("p-993fb716", "고전문헌번역연습", "번역연습", min_count=1)]}),
        "cp-trans": {"status": "부분", "courses": [], "min_count": None, "src": (_CNP_HOME,), "text": "졸업논문: 2024년 전공별 교과목 목록에는 고전문헌번역연습이 졸업논문을 대신한다고, 전공 소개에는 졸업논문을 쓴다고만 적혀 있음. 어느 쪽인지 전공에 확인 필요"},
        "cp-track": _sure(_CNP, _CNP_HAN, name="트랙 전공선택", type="major_choose", min_count=4, min_credits=12, courses=[], text="선택한 트랙의 전공선택 4과목 12학점 이상. 1과목은 다른 트랙의 과목도 인정",
                          extra={"min_in_one_group": 3, "groups": [_group("p-993fb716", n) for n in ("한문", "그리스어", "라틴어")]}),
    },
    "new": [after("cp-track", _total("cp-total", "minor", 21, "전공 7과목 21학점 이상: 전공필수 3과목 9학점, 전공선택 4과목 12학점", "p-993fb716"), ALL, _CNP, _CNP_HAN)],
    "asked": {"이수규정": "고전문헌번역연습이 졸업논문을 대신하는지"},
}

_JPN = _page("학부대학, 연계전공 일본학", "https://snuc.snu.ac.kr/학부대학-주관-연계전공/일본학/", "이수 안내(2026-09-30)")
_JPN_LIST = _page("연계전공 일본학, 전공 교과목 및 이수 표준 형태(PDF)", "https://snuc.snu.ac.kr/wp-content/uploads/sites/305/2026/09/2026.9.30-수정-일본학-연계전공-전공-교과목-및-이수-표준-형태.pdf", "교과목 표와 주석(2026-09-30)")

JAPAN = {
    "credits": _credits("minor", 21, _JPN),
    "accept": [(ALL, ("M3236.", "M3716."))],
    "rows": {
        "js-core": _sure(_JPN, _JPN_LIST, min_count=1, min_credits=3, text="전공필수: 일본학 입문"),
        "js-rules": _sure(_JPN, _JPN_LIST, id="js-outside", type="distribution", name="소속 외 과목", text="소속 단과대학이 아닌 대학에서 개설한 전공선택 과목 6학점 이상. 일본학 연계전공에서 개설한 전공선택 과목도 인정하지만, 자유전공학부와 학부대학 광역 학생에게는 인정하지 않음"),
    },
    "new": [after("js-core", _total("js-total", "minor", 21, f"전공 21학점 이상: 전공필수 3학점, 전공선택과 인정 과목 18학점. 다른 학과 인정 과목은 6학점까지 인정. 주전공과 중복해 인정되지 않음", "p-45680310"), ALL, _JPN, _JPN_LIST)],
    "asked": {"이수규정": None},
}

# 2027학년도 1학기 총괄표와 학부대학 안내에 없는 전공. 이미 듣고 있는 학생의 이수 요건은 못 찾았다
_NOT_CHOSEN = (_page("서울대학교, 2027학년도 1학기 다전공 선발 현황 총괄표(의류학과 게시판)", "https://clothing.snu.ac.kr/학사과정/?mod=document&uid=10361", "연합전공과 연계전공 시트(2026-09)"), _LINKED)
_CLOSED = "2027학년도 1학기에는 학생을 선발하지 않음"


def _closed(row_id: str, text: str) -> dict:
    return {"rows": {row_id: {"status": "부분", "text": text, "sources": _NOT_CHOSEN}}, "asked": {"이수규정": "이미 이 전공을 듣고 있는 학생의 이수 요건"}}


_BMB_TEXT = findings._genie(2025, 2026)
_BMB_FIELDS = ("심리학과", "언어학과", "생명과학부", "철학과", "컴퓨터공학부", "통계학과", "권장이수교과목군")

BRAIN = {
    "credits": _credits("minor", 21, _LINKED),
    "accept": [(ALL, ("2071.", "M1309."))],
    "rows": {"bmb-core": {"min_count": 3, "min_credits": 6, "text": "전공필수 3과목 6학점. 뇌-마음-행동 개별연구의 기말보고서를 졸업논문으로 인정"}},
    "new": [
        after("bmb-core", row("bmb-areas", "distribution", "minor", "전공선택: 7개 영역 중 3개 영역 이상에서 1과목 이상씩", "", 3, name="영역별 전공선택",
                              extra={"min_groups": 3, "groups": [_group("p-97dd3e8a", n) for n in _BMB_FIELDS]})),
        after("bmb-core", _total("bmb-total", "minor", 21, "전공 21학점 이상(전공필수 6학점 포함). 주전공, 복수전공 등 다른 전공과 중복해 인정되지 않음", "p-97dd3e8a"), ALL, _LINKED, _BMB_TEXT),
    ],
    "says": {
        "bmb-core": r"\[전공필수\] 6학점 \* 뇌-마음-행동\(3\) \* 뇌-마음-행동 세미나\(1\) \* 뇌-마음-행동 개별연구\(2\): 본 교과목의 기말보고서를 연계전공 뇌-마음-행동의 졸업논문으로 간주",
        "bmb-areas": r"7개 영역 중 3개 이상의 영역에서 각각 1개 교과목 이상",
    },
    "asked": {"이수규정": None},
}

_FM_SAYS = r"전공필수과목 중 3개 과목 ?이상을 포함하여 21학점 이상 이수하여야 함"

FINANCE_MATH = {
    "split": (2026,),
    "credits": _credits("minor", 21, findings._genie(2025, 2026)),
    "rows": {"fm-core": {"min_count": 3, "min_credits": 9, "text": "전공필수 4과목 중 3과목 9학점 이상"}},
    "new": [
        after("fm-core", _total("fm-total", "minor", 21, "전공 21학점 이상(전공필수 3과목 이상 포함)", "p-fe1827e6", "전공필수", "전공선택 2026"), (2026, 2026)),
        after("fm-core", _total("fm-total", "minor", 21, "전공 21학점 이상(전공필수 3과목 이상 포함)", "p-fe1827e6", "전공필수", "전공선택 2025"), (2025, 2025)),
        after("fm-core", _older("fm-older", "minor", 2026), ALL, findings._genie(2026)),
    ],
    "says": {"fm-core": _FM_SAYS, "fm-total": _FM_SAYS},
    "asked": {"이수규정": None},
}


JOINT: dict[str, dict] = {
    "p-4d92ea73": AI_CHIP,
    "p-85768b17": INFO_CULTURE,
    "p-5f19ca61": TECH_MANAGEMENT,
    "p-74c7d4dc": GLOBAL_ENV,
    "p-17c61991": PPE,
    "p-f0f8e8fb": EAST_ASIA,
    "p-282c121e": COMMUNICATIONS,
    "p-499f3ab6": MEDIA_ART,
    "p-71f38ec1": VENTURE,
    "p-558e07aa": COMPUTATION,
    "p-21e29be7": AI,
    "p-526889bd": HEALTH_TECH,
    "p-6861092c": PPE_LINKED,
    "p-31f9ba48": RUSSIAN,
    "p-1d53fe3a": LATIN,
    "p-431861ea": SCIENCE_STUDIES,
    "p-d1ae6cef": EUROPE,
    "p-4778b7c7": PERFORMING_ARTS,
    "p-17341675": RETAIL,
    "p-b68e4d7a": FILM,
    "p-b3d6648f": KOREAN_STUDIES,
    "p-46b9fb4b": FINANCE_ECON,
    "p-7c0ad312": HUMAN_DATA,
    "p-993fb716": CLASSICS,
    "p-45680310": JAPAN,
    "p-97dd3e8a": BRAIN,
    "p-fe1827e6": FINANCE_MATH,
    "p-3b07cd3d": _closed("us-rule", f"연계전공 이수 요건: 공개된 자료에서 확인되지 않음. {_CLOSED}"),
    "p-08f081c9": _closed("cn-rule", f"연계전공 이수 요건: 공개된 자료에서 확인되지 않음. {_CLOSED}"),
    "p-a1667980": _closed("icd-core", f"전공필수: 통합창의디자인세미나, 통합창의디자인프로젝트, 통합창의디자인실습. 그 밖에 두 개 이상의 전공에서 선택 5과목(소속 학부의 과목은 1과목까지). {_CLOSED}"),
}
