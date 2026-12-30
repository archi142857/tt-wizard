"""요건 줄의 이름(update235, 이름은 라이팅 12/24).

앱(web/js/requirements.js 의 rowName)은 이름이 없는 줄에 글의 앞머리를 14자까지 붙이고, 앞머리가 그보다 길면 '지정 과목'이나 '기타 조건' 같은 종류 이름을 붙인다.
그래서 한 목록에 '지정 과목'이 넷씩 나오는 학과가 있었다. 가릴 수 없던 줄에 여기서 이름을 붙인다. 이름이 겹치는 곳이 없는지는 tests/test_requirement_names.py 가 본다.

줄 id 는 앞말이 과정마다 달라서 id 만으로 적는다(단과대학 공통 줄은 그 단과대학의 모든 과정에 같은 이름). 학번마다 이름이 다르면 [((첫 학번, 끝 학번), 이름), …]"""
from __future__ import annotations

import re

NAMES: dict[str, str | list] = {
    # 경영대학
    "biz-area-1": "각론필수 1영역", "biz-area-2": "각론필수 2영역", "biz-area-3": "각론필수 3영역", "biz-area-4to7": "각론필수 4~7영역",
    # 공과대학
    "archae-abeek": "ABEEK 공학교육인증",
    "ae-double-old": "복수전공 필수(이전 선발)", "ae-double-old-total": "복수전공 전체 학점(이전 선발)",
    "ae-minor-old": "부전공 필수(이전 선발)", "ae-minor-old-total": "부전공 전체 학점(이전 선발)",
    # 사범대학: 수학 과목으로도 컴퓨팅 과목으로도 채우는 줄(라이팅 12/26)
    "edu-bio-ge-mathcomp": "수학 또는 컴퓨팅", "edu-chem-ge-mathcomp": "수학 또는 컴퓨팅",
    # 미술대학
    "art-common-y1-elective": "미술대학 공통 전공선택",
    **{f"{x}-y1-core": "1학년 전공필수" for x in ("craft", "dong", "seo", "jo", "design")},
    "craft-exhibit": "졸업전시", "craft-double": "복수전공 필수", "craft-minor": "부전공 필수",
    "metal-all": [((2022, 2023), "2~4학년 실기"), ((2024, 2026), "2~4학년 전공 과목")], "metal-all-parallel": "2~4학년 전공 과목", "metal-history": "금속공예사",
    "ceramic-history": "도자공예사", "ceramic-theory": "2~3학년 이론", "ceramic-y23": [((2022, 2023), "2~3학년 전공 과목"), ((2024, 2026), "2~3학년 실기")],
    "ceramic-y23-parallel": "2~3학년 실기", "ceramic-y4": "4학년 실기", "ceramic-parallel": "2~4학년 실기",
    "dong-y2-theory": "2학년 이론", "dong-y2-practice": "2학년 실기", "dong-y34-theory": "3~4학년 이론", "dong-y34-practice": "3~4학년 실기", "dong-y34-practice-parallel": "3~4학년 실기",
    "seo-y2-core-2024": "2학년 전공필수", "seo-y2-practice": "2학년 실기", "seo-theory": "전공선택 이론", "seo-practice": "영상, 사진, 설치, 판화", "seo-practice-parallel": "영상, 사진, 설치, 판화",
    "seo-deep": [((2019, 2023), "작품연구, 심화 연구")], "seo-graduation-work": "졸업작품 연구와 발표",
    "jo-y2-core-2024": "2학년 전공필수", "jo-y2-practice-2024": "목조, 석조, 금속조", "jo-studio-choose": "2~3학년 선택 실기", "jo-y34-lecture": "3~4학년 이론", "jo-y34-theory": "3학년 필수 이론",
    "jo-core-2025": "2~3학년 전공필수", "jo-materials-2025": "목조, 석조, 금속조", "jo-elective-2025": "2~3학년 전공선택", "jo-theory-2025": "2~4학년 이론", "jo-graduation-work": "졸업작품 연구와 발표",
    "jo-exhibit": "졸업미전",
    **{x: "4학년 졸업전시 수업" for x in ("vd-capstone", "vd-capstone-2017", "id-capstone", "id-capstone-2017")}, "id-core-2017": "핵심이수 교과목",
    # 사범대학
    "edu-lsci-intern": "융합학습과학 인턴십", "edu-lsci-credits-unknown": "졸업과 다전공 학점",
    "edu-pe-theory-a": "이론 4과목 중 3과목", "edu-pe-theory-b": [((2019, 2020), "이론 6과목 중 5과목"), ((2021, 2026), "이론 5과목 중 4과목")],
    # 농업생명과학대학
    "alc-minor": [((2023, 2026), "부전공 전체 학점")],
    # 사회과학대학, 생활과학대학
    "econ-minor": "부전공 필수",
    "cf-seminar": "생활과학신입생세미나", "cf-thesis": "졸업논문",
    # 음악대학
    "korean-english-course": "영어 진행 강좌",
    # 의과대학, 치의학대학원
    "premed-completion-choice": "의예과 수료 선택 기준", "premed-completion-choice-2024": "의예과 수료 선택 기준",
    "med-y4-1-choose": "4학년 1학기 전공선택", "med-y4-2-intern": "4학년 2학기 학생인턴",
    "dent-choose-basic": "기초 4과목 중 2과목", "dent-choose-project": "프로젝트 3과목 중 2과목",
    # 인문대학: 단과대학의 줄과 학과의 줄이 따로 있다
    "hum-foreign-taught": "외국어 진행 강좌(인문대학)",
    **{f"{x}-foreign-taught": "외국어 진행 강좌(학과)" for x in ("kh22", "spa", "eng", "rel")}, "asia-foreign-taught": "외국어 진행 강좌(학부)",
    "fre-foreign-major": "외국어 진행 전공",
    "eng-tepsw": "TEPS-Writing 특별시험", "eng-explore": "전공탐색과목",
    "wh22-core": "전공필수", "wh22-reading": "영어 사적강독", "wh22-reading-euro": "유럽어 사적강독", "wh22-cross": "국사학과, 동양사학과 과목",
    # 첨단융합학부
    "st-choose-a": "선택필수 2과목 중 1과목", "st-choose-b": "선택필수 5과목 중 3과목",
}
CERTIFICATE = re.compile(r"교과인증과정 「(.+?)」")  # 혁신공유학부의 교과인증과정 25개: 글에 적힌 과정 이름이 줄 이름이다


def name_of(row: dict, years: list[int]) -> str | None:
    """표나 글에 적힌 이름. 판이 덮는 학번에 맞는 이름이 없으면 None"""
    m = CERTIFICATE.match(row.get("text") or "") if str(row.get("id")).startswith("ics-cert-") else None
    if m:
        return m.group(1)
    x = NAMES.get(row.get("id"))
    if isinstance(x, list):
        return next((name for (lo, hi), name in x if lo <= years[0] and years[1] <= hi), None)
    return x


def apply(prog: dict, seen: set[str] | None = None) -> int:
    """이름을 붙인다. 줄이 다 정해진 뒤에 부른다. seen 에는 표에서 쓴 id 를 적는다(안 쓰인 이름을 찾는다). 붙인 줄 수"""
    n = 0
    for v in prog.get("versions") or []:
        for r in v.get("requirements") or []:
            name = name_of(r, v["entry_years"])
            if not name:
                continue
            if seen is not None:
                seen.add(r["id"])
            if r.get("name") != name:
                r["name"] = name
                n += 1
    return n
