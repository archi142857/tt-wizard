"""졸업 요건 조사 자료(공유 폴더) → data/requirements/ (앱이 쓰는 꼴).

  python scripts/requirements_import.py --round1 <졸업_요건_2025학번.json> --round2 <졸업_요건_학번별.json> \
      --ge-table <교양_학점_학번별.json> --course-map <교양_과목_대응표_2024-2026.csv> --common <학사_공통_규정.json> \
      --snugenie <조사_스누지니_20261117/data> [--report <졸업_요건_스누지니_반영.md>]

조사 자료는 레포 밖(공유 폴더)에 둔다. 1차(2025학번)는 과정마다 요건 전체, 2차(2019~2026학번)는 같은 규정이 걸리는
학번끼리 묶은 판과 '바로 위 판과 다른 것'(replace·remove·add)만 담는다. 이 스크립트는
  1. 판마다 요건을 전부 펼치고(가장 새 판 = 1차 요건 또는 그 판의 요건, 옛 판 = 위 판에 차이를 차례로 적용),
  2. 출처를 과정마다 한 표(sources)로 모아 요건은 번호(src)로 가리키게 하고,
  3. 과정 목록(index.json)과 고른 과정의 파일(programs/<id>.json)을 쓴다.
--programs all(update101 부터 기본)은 모든 과정을 쓴다. 1차에만 있는 연합·연계전공은 2차의 유형 규칙(선발 시기 기준)으로
선발 연도 2025~2026 판 하나를, 2차에만 있는 옛 학과(국사학과 등)는 2차 판의 요건 전체로 만든다.
시범이 아닌 과정의 전공 과목 알아보기(depts·code_prefixes)는 레포의 지난 편람(data/history/)에서 요건 과목의 개설 학과로 정하고,
교양 학점 표의 행(ge_key)은 대학·학과 이름으로 고른다. --programs pilots 는 시범 셋만(시험용).
형식은 docs/requirements.md. 표준 라이브러리만 쓴다.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import shared_majors  # noqa: E402  (update233: 학과(부) 하나를 나눠 쓰는 전공마다 제 과목의 번호)
import requirements_lists  # noqa: E402  (update127: 셀 수 없던 줄을 셀 수 있는 꼴로)
import requirements_counts  # noqa: E402  (update190: 셈이 틀리던 줄 바로잡기)
import requirements_shapes  # noqa: E402  (update190: 글로 못 읽던 줄을 줄마다 세는 꼴로)
import requirement_rules  # noqa: E402  (update135: 규칙 설명 줄·외국어진행강좌 셈 꼴·백엔드가 찾은 사실)
import requirement_findings  # noqa: E402  (update230: 학과 홈페이지에서 다시 찾은 전공필수, 복수전공, 부전공, 졸업논문)
import sti_rules  # noqa: E402  (update178: 첨단융합학부 다섯 전공)
import english_rules  # noqa: E402  (update162: 단과대학·학번별 영어 이수 규정으로 외국어·영어 줄 맞추기)
import official_credits  # noqa: E402  (update234: 본부 교과과정 해설과 학과 이수규정 글로 전공 학점 확인)
import requirement_readings  # noqa: E402  (update235: 학과의 졸업이수규정 글을 읽고 맞춘 줄)
import requirement_joint  # noqa: E402  (update235: 연합전공과 연계전공의 이수규정을 읽고 맞춘 줄)
import requirement_ge  # noqa: E402  (update236: 해마다의 대학별 교양 이수규정으로 맞춘 교양 줄)
import requirement_accepts  # noqa: E402  (update238: 전공으로 인정하는 다른 학과 과목과 그 한도)
import requirement_repeats  # noqa: E402  (update244: 여러 학기 수강하는 과목을 줄마다 몇 학기까지 인정하는지)
import requirement_names  # noqa: E402  (update235: 한 목록에서 이름이 겹치던 줄의 이름)
import requirement_chosen  # noqa: E402  (update263: 다른 단과대학에서 온 복수전공생과 자유전공학부 학생에게 걸리는 줄)
import merged_courses  # noqa: E402  (update254: 2027년 1학기부터 이론과 연습(실험)이 합쳐진 교양)
import dept_pages  # noqa: E402  (update253: '학과 졸업요건' 버튼이 여는 쪽)
import same_courses  # noqa: E402
import snugenie  # noqa: E402  (update135: 스누지니 전공 탐색 조사 자료로 확인)

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "requirements"
LO, HI = 2019, 2026
# 졸업 요건 탭 맨 아래 '2026학년도 자료 · 12월 25일 기준'(디자인 124판)과 정보 탭 출처 줄의 해와 날. 1차 조사(2026-11-12)는 2025학년도 교과과정이었고,
# 12월에 모든 과정의 줄을 2026학번 규정까지 출처와 다시 맞췄다(update230, 234~236). 다 다시 보거나 학년도마다 다시 조사하면 둘 다 올린다
DATA_YEAR, CHECKED = 2026, "2026-12-25"
STATUS = ("확인", "부분", "미확인", "충돌")
CORE = ("id", "type", "applies_to", "text", "min_count", "min_credits", "courses", "status", "note")

# 시범 과정: (조사 묶음, 학과(부), 과정) → 앱 id 와 편람에서 전공 과목을 알아보는 법
PILOTS = {
    ("agr", "식품·동물생명공학부", "동물생명공학전공"): {
        "id": "animal-biotech", "depts": ["식품·동물생명공학부"], "code_prefixes": ["5252.", "M1702."], "ge_key": "농업생명과학대학 자연계"},
    ("nat", "생명과학부", "생명과학부"): {
        "id": "life-sciences", "depts": ["생명과학부"], "code_prefixes": [], "ge_key": "자연과학대학"},
    ("eng2", "화학생물공학부", "화학생물공학부"): {
        "id": "chem-bio-eng", "depts": ["화학생물공학부"], "code_prefixes": [], "ge_key": "공과대학 화학생물공학부"},
}

# 편람이 과정과 다른 이름으로 여는 학과(update232): 과정 → {편람의 이름: 번호 앞자리}. 유도(derive_depts)는 과정 이름과 같은 학과 하나만 골라서, 학과 이름이 바뀌거나
# 단과대 이름으로 여는 곳은 요건 목록에 없는 전공과목이 전공으로 안 세어졌다(프론트엔드 12/24). 앞자리는 그 이름을 다른 과정이나 옛 교육과정과 나눠 쓸 때만 적는다(dept_prefixes)
BOOK_NAMES = {
    "건설환경공학부": {"건설환경도시공학부": []},  # 2026-2 부터
    "간호학과": {"간호대학": []},  # 2026-2 부터
    # 학사 과목은 모두 약학대학으로 연다. 370, 372, 376 은 2+4년제 학생의 옛 번호이고, 이름이 같은 새 번호와 나란히 열려서 넣으면 로드맵이 같은 과목을 두 번 고른다
    **{name: {"약학대학": ["M2175."]} for name in ("약학과", "제약학과")},
    # 예과와 본과 과목을 모두 수의과대학으로 연다. M2180 은 둘이 나눠 써서 번호를 하나씩 적는다
    "수의학과": {"수의과대학": ["551.", "552.", "M1742.", "M1744.", "M2180.001200", "M2180.003700"]},
    "수의예과": {"수의과대학": ["552P.", "M2606.", *(f"M2180.00{n}" for n in range(2300, 3200, 100))]},
    # 2023년에 역사학부로 합쳐졌다. 22학번까지에게 인정한다고 적힌 것만: 국사학과는 한국사학전공 과목(공통 과목은 4과목까지라 요건 목록에 있는 것만), 동양사학과는 동양사 과목 전부와
    # 공통 과목 넷(한문사료강독 2, 역사학 논문쓰기 2, 역사학 세미나, 역사학의 역사). 서양사학과는 글을 못 찾아 두 학과처럼 제 전공 과목만
    "국사학과": {"역사학부": ["M3544."]},
    "동양사학과": {"역사학부": ["M3545.", "M3533.000500", "M3533.000600", "M3533.000700", "M3533.001100"]},
    "서양사학과": {"역사학부": ["M3546."]},
}
# 2019학번부터 있는 과정이 옛 이름으로 열던 과목(update233): 2019, 2020학번이 그때 들은 전공과목
OLD_NAMES = {
    "기계공학부": {"기계항공공학부": ["400.", "M2794."]},  # 2020-2 까지. 번호로 두 학과를 가른다
    "항공우주공학과": {"기계항공공학부": ["M2795."]},
    **{name: {"디자인학부": []} for unit in ("디자인과", "공예과") for name in shared_majors.LISTED[unit]},  # 2021-2 까지. 과목 번호는 지금과 같다
    "외교학전공": {"외교학과": []},
}


# 요건 줄 이름(앱 화면). 보통은 web/js/requirements.js rowName 이 자료 글의 앞부분에서 줄이지만, 글이 조건으로 시작해
# 이름이 맞지 않는 줄은 여기서 정한다: (과정 id, 요건 id) → 이름. 프론트엔드 11/15 '요건 줄 이름 정리'(사용자 '사진에 나온 졸업 요건들 이름도 좀 정리해봐', update117)
ROW_NAMES = {
    ("life-sciences", "bio-dist"): "분야별 전공선택",          # '표 1 전공선택: 4과목 이상, 세 분야에서 1과목 이상씩'
    ("life-sciences", "bio-research"): "연구실습",             # '학위논문연구 전에: 생명과학연구실습 2회…'
    ("life-sciences", "bio-labs"): "전공실험과 특수연구",        # '전공선택 필수: 생명과학전공실험 1·2, 생명과학특수연구 1'
    ("life-sciences", "bio-ge-msc-area"): "수학·과학·컴퓨팅",   # '학문의 토대 '수학·과학·컴퓨팅' 영역 24학점'
    ("life-sciences", "bio-ge-science"): "과학 과목",          # '통계학(…), 물리학 1·2(…), 화학 1·2, 생물학 1·2…'
    ("life-sciences", "bio-ge-exempt"): "진단평가 면제",       # '2026학년도 입학생부터: 「…학습역량 진단 평가」에서…'
    # 공대의 전공 전체 학점 줄이 '단일전공 전공', '전공', '다른 전공 병행', '전공필수'처럼 과정마다 다른 이름이었다. 다른 단과대와 같게(update230)
    **{(pid, rid): "전공 학점" for pid, rids in (
        ("chem-bio-eng", "cbe-elective-single cbe-parallel"), ("p-121aa7bb", "ece-major-total ece-parallel"), ("p-18cd75ef", "cse-major-total cse-parallel"),
        ("p-1ff44350", "cee-major-total-single cee-major-total-parallel"), ("p-463194e6", "mse-major-total-single mse-major-total-parallel"),
        ("p-49fa7eeb", "ie-major-total ie-parallel"), ("p-5754ebe4", "ere-major-total-single ere-major-total-parallel"), ("p-825e63cf", "nuc-major-total nuc-parallel"),
        ("p-84fb4524", "ae-major-total-single ae-major-total-parallel"), ("p-90504114", "archae-major-total archae-parallel"), ("p-a4068275", "arch5-major-total"),
        ("p-c91f696e", "naoe-single naoe-parallel"), ("p-d8bff34e", "me-major-total-single me-major-total-parallel")) for rid in rids.split()},
    ("p-825e63cf", "nuc-dept-48"): "학과 개설 과목",            # '전공 62학점 중 학과 개설 교과목 48학점 이상': 전공 학점 줄과 이름이 같았다(update230)
    # '공과대학 사회성 교과목군 3학점 이상, 창의성 교과목군 3학점 이상': 사회성만 든 줄로 보였다(update230)
    **{(pid, rid): "사회성, 창의성 교과목군" for pid, rid in (
        ("chem-bio-eng", "cbe-eng-social-creative"), ("p-1ff44350", "cee-eng-social-creative"), ("p-463194e6", "mse-eng-social-creative"), ("p-5754ebe4", "ere-eng-social-creative"),
        ("p-84fb4524", "ae-eng-social-creative"), ("p-d8bff34e", "me-eng-social-creative"), ("p-121aa7bb", "ece-social-creative"), ("p-18cd75ef", "cse-social-creative"),
        ("p-49fa7eeb", "ie-social-creative"), ("p-825e63cf", "nuc-social-creative"), ("p-c91f696e", "naoe-social-creative"))},
    **{(pid, rid): "공과대학 공통 과목" for pid, rid in (("chem-bio-eng", "cbe-eng-intro"), ("p-825e63cf", "nuc-eng-common"), ("p-84fb4524", "ae-eng-intro"),
                                                        ("p-c91f696e", "naoe-eng-common"), ("p-d8bff34e", "me-eng-intro"))},
    ("p-fccadae3", "med-main-required"): "본과 전공필수",       # '본과 1~3학년과 4학년 1학기 전공필수'
    # 여러 과목을 늘어놓은 줄이 첫 과목 이름으로 보여서(로드맵의 교양 자리 '통계학 10학점'): 이미 쓰는 이름으로(update187)
    **{(pid, rid): "과학 과목" for pid, rid in (("p-3b4ed39d", "astro-ge-science"), ("p-38d77850", "chem-ge-science"), ("p-58922b29", "math-ge-science"),
                                               ("p-76162784", "phys-ge-science"), ("p-e5fab35c", "sees-ge-science"), ("p-638ed6b5", "stat-ge-science"))},
    **{(pid, "sti-ge-sci"): "과학" for pid in ("p-1643f5b3", "p-76b45405", "p-7fccc8d9", "p-8a8be90a", "p-c1c26b61")},  # '[과학] 물리학 영역(…), 화학 영역(…)…'
    ("p-dc24e59c", "biz-ge-msc"): "수학·과학·컴퓨팅",          # '경영학을 위한 수학(3), 통계학(3)·통계학실험…'
    ("p-3b9c97b2", "edu-bio-ge-phys"): "물리학",               # '물리학+실험, 물리학 1(…)+실험 1… 중 택1'
    ("p-7e32b985", "edu-chem-ge-phys"): "물리학", ("p-7e32b985", "edu-chem-ge-bio"): "생물학",
    ("p-f61bbb8f", "edu-earth-ge-phys"): "물리학", ("p-f61bbb8f", "edu-earth-ge-chem"): "화학", ("p-f61bbb8f", "edu-earth-ge-bio"): "생물학",
    # 둘 다 '학과 지정 교양'(2024학번 이전은 '학과 내규 교양')으로 보이던 줄(update190)
    ("p-38d77850", "chem-ge-chem"): "화학", ("p-38d77850", "chem-ge-phys"): "물리학",
    ("p-638ed6b5", "stat-ge-stat"): "통계학", ("p-638ed6b5", "stat-ge-calc"): "미적분학",
}


def name_rows(prog: dict) -> int:
    """ROW_NAMES 의 이름을 그 과정의 판마다 같은 요건 id 에 넣는다(앱은 이름이 있으면 그것을 쓴다). 넣은 줄 수"""
    n = 0
    for v in prog.get("versions") or []:
        for r in v.get("requirements") or []:
            name = ROW_NAMES.get((prog.get("id"), r.get("id")))
            if name:
                r["name"] = name
                n += 1
    return n


# 이름이 없는 교양 줄의 글 앞머리 → 이름(update189): 앱이 글에서 이름을 못 뽑아 종류 이름 '교양'으로만 보이거나(경제학부의 대학 글쓰기), 같은 요건이 학과마다 다른 이름이던 줄.
# 다른 학과의 줄이 이미 쓰는 이름이나 그 줄의 과목 이름으로 맞춘다. 같은 이름이 한 과정에 둘이면 과목 이름으로 가른다(전기·정보공학부의 수학 1, 수학 2).
# 판마다 글이 달라서 줄 id 가 아니라 글로 정한다. 위에서부터 처음 맞는 것
GE_HEADS = [(re.compile(head), name) for head, name in (
    (r"(?:글쓰기와 말하기|학문의 기초 <사고와 표현>): 대학 글쓰기 1\(", "대학 글쓰기 1"),
    (r"(?:글쓰기와 말하기|학문의 기초 <사고와 표현>): 대학 글쓰기 2", "대학 글쓰기 2"),
    (r"(?:\[1-1\] )?수학 1\+수학연습 1 또는", "수학 1"),
    (r"(?:\[1-2\] )?수학 2\+수학연습 2 또는", "수학 2"),
    (r"수학·과학·컴퓨팅\(\[1-1\]부터\): 수학 영역", "수학"),
    (r"과학\(1\): 물리학", "물리학"),
    (r"학문의 토대 > 글쓰기와 말하기", "글쓰기와 말하기"),
    (r"학문의 기초 (?:<사고와 표현>|사고와 표현)", "사고와 표현"),
    (r"학문의 기초 <수량적 분석과 추론>", "수량적 분석과 추론"),
    (r"학문의 기초 <컴퓨터와 정보 활용>|컴퓨터와 정보활용", "컴퓨터와 정보 활용"),
    (r"학문의 토대 '수학·과학·컴퓨팅' 영역|(?:6~8|15\(16\))학점: \[1-1\] 통계학|\[1-1, 1-2\] 수학 2\+수학연습 2", "수학·과학·컴퓨팅"),
    (r"\[1-1, 1-2\] 화학, 생물학, 지구과학 \+ 해당 실험|화학\(또는 고급화학\), 화학실험, 생물학", "과학"),
    (r"학문의 세계 '역사와 철학' 영역", "역사와 철학"),
    (r"'언어와 문학, 문화와 예술, 역사와 철학' 영역의 권장과목", "학문의 세계 권장과목"),
    (r"(?:1학년 1학기 )?교양 \d+학점", "교양 학점"),
    (r"전체 교양(?=.*자유 선택|(?!.*(?:체육|사회봉사)))", "자유 선택 교양"),
    (r"\(26학번부터\) 제2외국어 9학점 안에 초급폴란드어", "초급폴란드어"),
)]


def ge_names(prog: dict) -> int:
    """GE_HEADS 의 이름을 이름 없는 교양 줄에 넣는다. 화면 글(screen_texts)이 다 정해진 뒤에 부른다. 넣은 줄 수"""
    n = 0
    for v in prog.get("versions") or []:
        for r in v.get("requirements") or []:
            if r.get("type") != "ge" or r.get("name"):
                continue
            name = next((name for head, name in GE_HEADS if head.match(r.get("text") or "")), None)
            if name:
                r["name"] = name
                n += 1
    return n


# 요건 글도 화면에 그대로 보인다. 조사하며 적은 줄 id 와 메모가 남은 곳을 사람이 읽는 말로(update178): (과정 id, 요건 id) → [(옛 글, 새 글)]
ROW_TEXTS = {
    ("p-121aa7bb", "ece-core"): [("(ece-intro)", "")],
    ("p-18cd75ef", "cse-core"): [("(공대 공통 3학점은 cse-eng-common)", "(공대 공통 3학점은 별도)")],
    ("p-18cd75ef", "cse-ge-world"): [("(college_common.other eng-social-creative)", "")],
    ("p-97f3ee92", "gw-recommended"): [(
        "목록은 2026학번 판('25.11.05). 'new_in_2026_list' 표시 줄은 2026학번 판에서 굵은 글씨로 새로 들어간 줄이고, 나머지 굵은 곳은 과목번호만 새 번호(F…)로 "
        "바뀐 것이다 → 표시 없는 줄이 2025학번 판과 같다고 본다.", "목록은 2026학번 안내(2025년 11월 5일) 기준")],
    ("p-a758e356", "cls-other-sdm"): [
        ("그 밖 졸업요건은 '기존 전공' 프로그램의 cls-other와 같다(", "그 밖의 졸업 요건은 기존 전공을 주전공으로 할 때와 같음("),
        ("그 밖 졸업요건은 '기존 전공' 프로그램의 cls-other(2019~2024학번 판: 135학점 등)와 같다",
         "그 밖의 졸업 요건은 기존 전공을 주전공으로 할 때와 같음(졸업 135학점, 등록 8학기, 첫 전공 선택 뒤 4개 학기, 평점 2.0, 졸업논문 등)")],
    ("p-b148f5f4", "sw-practicum"): [
        ("은 이 학번엔 전공필수(sw-core) — ", ": 전공필수. "), ("(2025-1 부터 ", "(2025-1부터 "),
        ("들으려면 인간행동과 사회환경·사회복지실천론 선이수, 실습 특강(2025-1부터 실습 전 4회) 필요",
         "수강하려면 인간행동과 사회환경, 사회복지실천론 선이수와 실습 특강(2025년 1학기부터 실습 전 4회) 필요")],
}


def plain_texts(prog: dict) -> int:
    """ROW_TEXTS 대로 요건 글을 고친다. 고친 줄 수"""
    n = 0
    for v in prog.get("versions") or []:
        for r in v.get("requirements") or []:
            new = r.get("text") or ""
            for a, b in ROW_TEXTS.get((prog.get("id"), r.get("id"))) or []:
                new = new.replace(a, b)
            if new != (r.get("text") or ""):
                r["text"] = new
                n += 1
    return n


# 조사 글 → 앱 화면 글(update184, 글은 라이팅 12/15): [{"old": 조사 글, "new": 화면 글}]. 줄임말, 조사 메모('미확인', '본문 못 엶'), 내규 조문 번호만 있는 글을 다시 썼다
SCREEN_TEXTS = Path(__file__).with_name("requirement_texts.json")


def screen_texts(prog: dict, table: dict[str, str]) -> int:
    """글이 표에 있으면 화면 글로 바꾼다. 셀 수 있는 꼴을 만드는 규칙(requirements_lists 등)은 조사 글을 읽으니 다 끝난 뒤에 부른다. 바꾼 줄 수"""
    n = 0
    for v in prog.get("versions") or []:
        for r in v.get("requirements") or []:
            if r.get("text") in table:
                r["text"] = table[r["text"]]
                n += 1
    return n


# 출처 제목은 요건 시트에 '출처: …'로 그대로 보인다(라이팅 11/23 B16·B17, update150): '누리집'은 '홈페이지'로, 조사하며 적은 메모
# (접근 실패, 본문 못 엶, 스캔본, 1차 열람 같은 것)는 제목에서 떼어 memo 로 둔다(앱은 memo 를 쓰지 않는다). 메모가 붙은 제목은 조사 자료의 글 그대로 적어 둔다
SOURCE_MEMOS = {
    "건축학과 학과 자료(1차 eng1 조사 때 WebFetch 요약으로만 읽음: 전공 배정 지침 2017, 건축학전공 이수기준 2020~2022, 건축공학전공 이수기준 2021~2022, ABEEK 이수기준 ver.20240301)":
        ("건축학과 학과 자료(전공 배정 지침 2017, 건축학전공 이수기준 2020~2022, 건축공학전공 이수기준 2021~2022, ABEEK 이수기준 ver.20240301)", "1차 조사 때 WebFetch 요약으로만 읽음"),
    "독어교육과 누리집(접근 실패: robots 차단)": ("독어교육과 누리집", "접근 실패: robots 차단"),
    "불어교육과, 학부 공지('★필독★ 학부 교과과정 개편 안내 (2025~) + 학번별 졸업사정' — 본문 못 엶)":
        ("불어교육과, 학부 공지('★필독★ 학부 교과과정 개편 안내 (2025~) + 학번별 졸업사정')", "본문 못 엶"),
    "불어교육과, 학부 공지(‘학부 교과과정 개편 안내(2025~) + 학번별 졸업사정’ 2024-11-12, 본문 못 엶)":
        ("불어교육과, 학부 공지(‘학부 교과과정 개편 안내(2025~) + 학번별 졸업사정’ 2024-11-12)", "본문 못 엶"),
    "사회교육과 누리집(접근 실패: robots 차단)": ("사회교육과 누리집", "접근 실패: robots 차단"),
    "사회복지학과(1차 열람), 입학 및 학사 안내": ("사회복지학과, 입학 및 학사 안내", "1차 조사 때 열람"),
    "사회복지학과(1차 열람), 학부 커리큘럼": ("사회복지학과, 학부 커리큘럼", "1차 조사 때 열람"),
    "에너지자원공학과, 전공 이수규정(내규)(2023-12-04) — 접근 실패": ("에너지자원공학과, 전공 이수규정(내규)(2023-12-04)", "접근 실패"),
    "영어교육과 누리집(접근 실패: engedu.snu.ac.kr 연결 불가 — 사범대 학과소개에 적힌 주소도 같음)":
        ("영어교육과 누리집", "접근 실패: engedu.snu.ac.kr 연결 불가 — 사범대 학과소개에 적힌 주소도 같음"),
    "영어교육과 누리집(접근 실패: 서버 오류)": ("영어교육과 누리집", "접근 실패: 서버 오류"),
    "윤리교육과 누리집(접근 실패: robots 차단)": ("윤리교육과 누리집", "접근 실패: robots 차단"),
    "자연과학대학 2019 교양 이수기준(통계학과 누리집 게시, 스캔본)": ("자연과학대학 2019 교양 이수기준(통계학과 누리집 게시)", "스캔본"),
    "자연과학대학 2021 교양 이수기준(통계학과 누리집 게시, 스캔본)": ("자연과학대학 2021 교양 이수기준(통계학과 누리집 게시)", "스캔본"),
    "지구과학교육과, 이수규정 게시판(글 링크가 스크립트로만 열려 본문 못 엶)": ("지구과학교육과, 이수규정 게시판", "글 링크가 스크립트로만 열려 본문 못 엶"),
    "지구과학교육과, 이수규정 게시판(글 목록이 스크립트로만 그려짐 → 접근 실패)": ("지구과학교육과, 이수규정 게시판", "글 목록이 스크립트로만 그려짐 → 접근 실패"),
    "컴퓨터공학부, 졸업 규정 - 주전공(다전공 병행)(PDF) — 접근 실패": ("컴퓨터공학부, 졸업 규정 - 주전공(다전공 병행)(PDF)", "접근 실패"),
}
MEMO_WORDS = re.compile(r"접근 실패|못 엶|스캔본|WebFetch|1차 열람")  # 제목에 남으면 안 되는 말(tests/test_requirements.py)
# 수강편람에서 온 출처 제목은 `서울대학교 수강편람`으로 시작하고 범위는 괄호에(라이팅 11/24 ②, update152). `백엔드`·`수집`·`TT Wizard`·`data/history`는 뺀다.
# 학부대학이 낸 '2026학년도 2학기 기초교양 수강편람'은 학교 문서 이름 그대로 둔다
COURSEBOOK_TITLES = {
    "수강편람 자료(TT Wizard 백엔드 수집본, 학기별 개설 과목·교과구분)": "서울대학교 수강편람(학기별 개설 과목, 교과구분)",
    "TT Wizard 수강편람 자료(서울대 수강편람에서 모음)": "서울대학교 수강편람",
    "수강편람 자료(TT Wizard 백엔드 수집본)": "서울대학교 수강편람",
    "TT Wizard 수강편람 자료 data/history(2021-1~2026-2) — 학교 수강편람에서 모은 것": "서울대학교 수강편람(2021년 1학기~2026년 2학기 개설 과목)",
    "수강편람 자료(백엔드 수집본, 과목 번호·이름·학점·교과구분)": "서울대학교 수강편람(과목 번호, 이름, 학점, 교과구분)",
    "수강편람 자료(백엔드 수집)": "서울대학교 수강편람",
    "수강편람 자료(백엔드 수집) 2025-1": "서울대학교 수강편람(2025년 1학기)",
    "수강편람 자료(백엔드 수집) 2026-1": "서울대학교 수강편람(2026년 1학기)",
    "수강편람 자료(백엔드 수집) 2026-2": "서울대학교 수강편람(2026년 2학기)",
    "수강편람 자료(백엔드 수집본, 학기별 교과구분)": "서울대학교 수강편람(학기별 교과구분)",
    "TT Wizard 수강편람 자료(학기별 과목 번호·이름·학점·개설학과·교과구분)": "서울대학교 수강편람(학기별 과목 번호, 이름, 학점, 개설 학과, 교과구분)",
    "TT Wizard 수강편람 자료(2021-1~2026-2 학기별 개설 과목)": "서울대학교 수강편람(2021년 1학기~2026년 2학기 개설 과목)",
    "TT Wizard 수강편람 자료(과목 번호·이름·학점·교과구분)": "서울대학교 수강편람(과목 번호, 이름, 학점, 교과구분)",
    "수강편람 자료(TT Wizard 백엔드, 과목 번호·학점·교과구분)": "서울대학교 수강편람(과목 번호, 학점, 교과구분)",
    "수강편람 자료(학기별 과목 번호·이름·학점)": "서울대학교 수강편람(학기별 과목 번호, 이름, 학점)",
    "수강편람 자료(학기별, TT Wizard 레포 data/history)": "서울대학교 수강편람(학기별)",
    "TT Wizard 수강편람 자료(2021-1~2026-2)": "서울대학교 수강편람(2021년 1학기~2026년 2학기)",
}


# 같은 문서인데 제목이 둘이던 출처와 홈페이지의 한 화면을 '쪽'이라고 적은 출처(라이팅 12/26): 옛 제목 → 다시 읽으며 붙인 제목(라이팅 12/24, update235). 옛 제목은 아래 다듬기를 거친 꼴
ONE_TITLE = {
    "원예생명공학전공 홈페이지 — 학부교과과정": "원예생명공학전공, 학부교과과정",
    "원예생명공학전공 홈페이지 — 학사 졸업": "원예생명공학전공, 학사 졸업",
    "노어노문학과 졸업이수규정(수정 2026-09-18)": "노어노문학과, 졸업이수규정",
    "노어노문학과 졸업이수규정(수정 2026-09-18, 본문 '2026.1월 기준 수정중')": "노어노문학과, 졸업이수규정",
    "노어노문학과 제2전공 및 교직(수정 2026-09-18)": "노어노문학과, 제2전공 및 교직",
    "수의과대학, 학사과정 예과 1년 교과과정(그림, 2025-05 게시)": "수의과대학, 예과 1년 교과과정",
    "수의과대학, 학사과정 예과 2년 교과과정(그림, 2025-05 게시)": "수의과대학, 예과 2년 교과과정",
    "아시아언어문명학부 외국어 및 주이수 언어 이수에 대한 내규(2020.09.23 개정)": "아시아언어문명학부, 외국어 및 주이수 언어 이수에 대한 내규(2020-09-23 개정)",
    "작곡과, 내규(PDF)": "작곡과 작곡·전자음악·지휘전공(대학원 포함) 학사내규(2025.09.03. 개정)",
    "자유전공학부 전공선택 쪽": "자유전공학부 전공선택 안내(근거: 자유전공학부 전공 이수 규정 및 시행세칙 2025.7.30.)",
    "자유전공학부 졸업규정 쪽(학번별 규정 목록)": "자유전공학부 졸업규정(학번별 규정 목록)",
    "자유전공학부 졸업규정 쪽": "자유전공학부 졸업규정(학번별 규정 목록)",
    "공과대학 수업 편성 운영에 관한 지침 제2조·제3조(기계공학부·항공우주공학과 2025학번 규정 쪽 2에 인용)": "공과대학 수업 편성 운영에 관한 지침 제2조·제3조(기계공학부·항공우주공학과 2025학번 규정 2쪽에 인용)",
}


def clean_title(title: str) -> str:
    """출처 제목 하나 다듬기: 수강편람 제목(COURSEBOOK_TITLES), 누리집 → 홈페이지, 스누지니 '졸업이수규정·전공 교과목' → 쉼표(정보 화면 F51 과 같게, 라이팅 11/24 ③), 한 문서에 제목 하나(ONE_TITLE)"""
    title = COURSEBOOK_TITLES.get(title, title).replace("누리집", "홈페이지")
    title = title.replace("졸업이수규정·전공 교과목", "졸업이수규정, 전공 교과목")
    return ONE_TITLE.get(title, title)


def clean_sources(prog: dict) -> int:
    """과정의 출처 제목 다듬기(SOURCE_MEMOS, clean_title). 메모는 title 바로 뒤 memo 에. 스누지니 출처의 locator 도 쉼표로. 바꾼 출처 수"""
    n = 0
    for sid, s in list((prog.get("sources") or {}).items()):
        title = s.get("title") or ""
        new, memo = SOURCE_MEMOS.get(title, (title, None))
        new = clean_title(new)
        loc = s.get("locator")
        new_loc = loc.replace("졸업이수규정·전공 교과목", "졸업이수규정, 전공 교과목") if isinstance(loc, str) else loc
        if new == title and not memo and new_loc == loc:
            continue
        out = {}
        for k, v in s.items():
            out[k] = new if k == "title" else new_loc if k == "locator" else v
            if k == "title" and memo:
                out["memo"] = memo
        prog["sources"][sid] = out
        n += 1
    return n


def term_rank(stem: str) -> int:
    """'2025-1' < '2025-S' < '2025-2' < '2025-W' 차례의 수(학기 이름이 아니면 -1)"""
    m = re.match(r"^(\d{4})-(1|S|2|W)$", stem)
    return int(m.group(1)) * 4 + {"1": 0, "S": 1, "2": 2, "W": 3}[m.group(2)] if m else -1


def history_files(history: Path) -> list[Path]:
    """요건 자료가 덮는 학번(LO~)이 들을 수 있었던 학기의 지난 편람만, 옛 학기부터. data/history/ 에는 편람에 올라 있는 모든 학기(2013~)가 있다(update128)"""
    return [f for f in sorted(history.glob("*.json"), key=lambda f: term_rank(f.stem)) if term_rank(f.stem) >= LO * 4]


# 교과목번호(M1234.000100·L0440.000600·F11.101·E11.146·500.301A·6542.2261 꼴)
CODE_RE = re.compile(r"M\d{4}\.\d{6}|[A-Z]\d{4}\.\d{6}|[A-Z]\d{2}\.\d{3}[A-Z]?|\d{3,4}[A-Z]?\.\d{3,4}[A-Z]?")
OLD_NOTE = re.compile(r"(?:^|[\s(,])(?:구|옛 번호|이전 번호)\s*(" + CODE_RE.pattern + ")")


def survey_old_codes(*rounds) -> dict[str, set[str]]:
    """조사 자료가 과목에 적어 둔 옛 번호: alias('251.209 조직행위론(구, …)')와 note('구 M1312.000900', '옛 번호 211.301 …') → {번호: {옛 번호}}.
    과정 파일에는 이 칸들이 안 남아서 alt_codes 로 옮긴다(clean_alts, 사용자 11/17 '이름이 바뀐 거라 … 이런 과목들도 다 확인')"""
    out: dict[str, set[str]] = {}

    def walk(x):
        if isinstance(x, dict):
            code = x.get("code")
            if isinstance(code, str) and "name" in x:
                for a in x.get("alias") or []:
                    m = CODE_RE.search(str(a))
                    if m and ("구" in str(a) or "옛" in str(a)):
                        out.setdefault(code, set()).add(m.group(0))
                if isinstance(x.get("note"), str):
                    for m in OLD_NOTE.finditer(x["note"]):
                        out.setdefault(code, set()).add(m.group(1))
            for v in x.values():
                walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)

    for r in rounds:
        walk(r)
    return {c: s - {c} for c, s in out.items() if s - {c}}


def clean_alts(prog: dict, old_codes: dict[str, set[str]] | None = None) -> int:
    """과목의 alt_codes 를 번호만으로: 조사 자료가 '번호(설명)'·'번호 이름(학기~)'처럼 적은 것은 번호만 남기고(그대로면 짝이 안 맞는다),
    old_codes(survey_old_codes)의 옛 번호를 더한다. 고친 과목 수"""
    n = 0

    def walk(x):
        nonlocal n
        if isinstance(x, dict):
            code = x.get("code")
            if isinstance(code, str) and "name" in x and ("alt_codes" in x or code in (old_codes or {})):
                got = [m for a in x.get("alt_codes") or [] for m in CODE_RE.findall(str(a))] + sorted((old_codes or {}).get(code, ()))
                got = [a for a in dict.fromkeys(got) if a != code]
                if got != x.get("alt_codes"):
                    n += 1
                if got:
                    x["alt_codes"] = got
                else:
                    x.pop("alt_codes", None)
            for v in x.values():
                walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)

    walk(prog)
    return n


def history_courses(history: Path) -> dict[str, tuple[str, float, str]]:
    """지난 편람 → 교과목번호마다 (이름, 학점, 학기)(가장 최근 학기 것)"""
    out: dict[str, tuple[str, float, str]] = {}
    for f in history_files(history):
        for c in json.loads(f.read_text(encoding="utf-8")).get("courses", []):
            out[c[0]] = (c[1], c[3], f.stem)
    return out


def history_classes(history: Path, since: int) -> dict[int, dict[str, set[str]]]:
    """지난 편람 → 해마다 교과목번호의 교과구분들(since 해부터). requirement_readings 의 book"""
    out: dict[int, dict[str, set[str]]] = {}
    for f in history_files(history):
        if int(f.stem[:4]) >= since:
            for c in json.loads(f.read_text(encoding="utf-8")).get("courses", []):
                out.setdefault(int(f.stem[:4]), {}).setdefault(c[0], set()).add(c[4])
    return out


def _course_of(code: str, known: dict, hist: dict) -> dict:
    if code in known:
        c = known[code]
        return {k: c[k] for k in ("code", "name", "credits", "credits_from", "alt_codes", "note") if k in c}
    if code in hist:
        name, credits, term = hist[code]
        credits = int(credits) if float(credits).is_integer() else credits
        return {"code": code, "name": name, "credits": credits, "credits_from": f"편람 {term} (data/history)"}
    return {"code": code, "name": None, "credits": None}


def fill_code_lists(prog: dict, hist: dict) -> int:
    """분야(extra.groups)·갈래(extra.paths)에 번호(codes)만 있으면 과목 객체(courses: code·name·credits)를 더한다(앱의 졸업 요건 체크박스,
    프론트엔드 11/16 '졸업 요건 체크박스'). 이름·학점은 같은 과정에 적힌 과목, 없으면 지난 편람(가장 최근 학기)에서, 못 찾으면 번호만.
    codes 는 그대로 둔다. 더한 분야·갈래 수"""
    known: dict = {}
    for v in prog.get("versions") or []:
        for r in v.get("requirements") or []:
            e = r.get("extra") or {}
            for c in (r.get("courses") or []) + [c for g in (e.get("groups") or []) + (e.get("paths") or []) for c in (g.get("courses") or [])]:
                known.setdefault(c["code"], c)
    n = 0
    for v in prog.get("versions") or []:
        for r in v.get("requirements") or []:
            e = r.get("extra") or {}
            for g in (e.get("groups") or []) + (e.get("paths") or []):
                if g.get("codes") and not g.get("courses"):
                    g["courses"] = [_course_of(code, known, hist) for code in g["codes"]]
                    n += 1
    return n


# 1차와 2차에서 학과(부)·과정 이름을 다르게 적은 것: 2차 이름 → 1차 이름
ALIAS = {
    ("prof", "수의과대학", "수의예과(예과 2년)"): ("prof", "수의예과", "수의예과(예과 2년)"),
    ("prof", "수의과대학", "수의학과(본과 4년)"): ("prof", "수의학과", "수의학과(본과 4년)"),
    ("prof", "약학대학", "약학과(6년제)"): ("prof", "약학계열(6년제)", "약학과(6년제)"),
    ("prof", "약학대학", "제약학과(6년제)"): ("prof", "약학계열(6년제)", "제약학과(6년제)"),
    ("prof", "의과대학", "의예과(예과 2년)"): ("prof", "의예과", "의예과(예과 2년)"),
    ("prof", "의과대학", "의학과(본과 4년)"): ("prof", "의학과", "의학과(본과 4년)"),
    ("prof", "치의학대학원", "치의학과 학사과정(학사·전문석사 통합과정 3년)"):
        ("prof", "치의학과(학사·전문석사 통합과정의 학사과정)", "치의학과 학사과정(통합과정 3년)"),
    ("snuc", "학부대학", "광역(전공 선택 전 공통)"): ("snuc", "학부대학 광역", "학부대학 광역(전공 선택 전 공통)"),
    ("snuc", "학부대학 자유전공학부", "자유전공학부(기존 전공을 주전공으로)"):
        ("snuc", "자유전공학부(학부대학)", "자유전공학부(기존 전공을 주전공으로)"),
    ("snuc", "학부대학 자유전공학부", "학생설계전공(자유전공학부 주전공)"):
        ("snuc", "자유전공학부(학부대학)", "학생설계전공(자유전공학부 주전공)"),
    ("snuc", "학생설계전공", "학생설계전공(복수전공)"): ("snuc", "학생설계전공(복수전공)", "학생설계전공(복수전공)"),
}
RULE_ONLY = "(유형 공통 규칙)"  # 2차의 연합·연계 유형 규칙: 고르는 과정이 아니라 목록에 넣지 않는다
SELECTION = "다전공 선발 시기"
HISTORY = ROOT / "data" / "history"

# 2차 자료를 백엔드가 고친 것: (조사 묶음, 학과(부), 과정, 판의 학번) → 바꿀 값
FIXES = {
    # 판이 선발 학기로 갈린다(2022-1 신청자부터 39학점). 새 판이 2019~2026 으로 적혀 옛 판과 겹쳐서, 선발 연도 2022~2026 으로
    ("snuc", "학생설계전공(복수전공)", "학생설계전공(복수전공)", (2019, 2026)): {"entry_years": [2022, 2026]},
}


def ge_key_for(agent: str, unit: str | None, program: str | None) -> str | None:
    """과정 → 교양 학점 표(ge_credits.json)의 행. 다전공(연합·연계·학생설계)·본과·광역 1학기처럼 따로 없는 것은 None."""
    u, p = unit or "", program or ""
    if agent in ("hum", "soc", "nat"):
        return {"hum": "인문대학", "soc": "사회과학대학", "nat": "자연과학대학"}[agent]
    if agent == "bnh":
        for k, v in (("간호", "간호대학"), ("경영", "경영대학"), ("소비자학", "생활과학대학 소비자학전공"),
                     ("아동가족", "생활과학대학 아동가족학전공"), ("식품영양", "생활과학대학 식품영양학과"), ("의류", "생활과학대학 의류학과")):
            if k in u + " " + p:
                return v
        return None
    if agent in ("eng1", "eng2"):
        if "광역" in u:
            return None
        for k, v in (("건설환경", "공과대학 건설환경공학부"), ("건축", "공과대학 건축학과"), ("기계", "공과대학 기계공학부(2019~2020 기계항공공학부 기계공학전공)"),
                     ("항공", "공과대학 항공우주공학과(2019~2020 기계항공공학부 우주항공공학전공)"), ("재료", "공과대학 재료공학부"),
                     ("전기", "공과대학 전기·정보공학부"), ("컴퓨터", "공과대학 컴퓨터공학부"), ("화학생물", "공과대학 화학생물공학부"),
                     ("산업", "공과대학 산업공학과"), ("조선", "공과대학 조선해양공학과"), ("에너지", "공과대학 에너지자원공학과"),
                     ("원자핵", "공과대학 원자핵공학과")):
            if k in u:
                return v
        return None
    if agent == "agr":
        if "농경제" in u:
            return "농업생명과학대학 인문계(농경제사회학부)"
        if "스마트" in u:
            return "농업생명과학대학 스마트시스템과학과"
        return "농업생명과학대학 자연계"
    if agent == "arts":
        return "미술대학" if "미술" in u or "디자인" in u or "공예" in u or "회화" in u or "조소" in u or "동양화" in u or "서양화" in u else "음악대학"
    if agent == "edu":
        for k in ("수학교육과", "물리교육과", "화학교육과", "생물교육과", "지구과학교육과"):
            if k in u:
                return "사범대학 " + k
        if "융합학습" in u + p:
            return None
        return "사범대학 교육학과·국어·외국어·사회교육계·윤리·체육교육과"
    if agent == "prof":
        t = u + " " + p
        if "수의예" in t:
            return "수의과대학 수의예과"
        if "약학" in t and "편입" not in t:
            return "약학대학(6년제)"
        if "의예" in t:
            return "의과대학 의예과"
        if "치의" in t:
            return "치의학대학원 학사과정"
        return None
    if agent == "snuc":
        if "광역" in u:
            return "학부대학 광역"
        if "자유전공" in u:
            return "자유전공학부"
        if "첨단" in u:
            return "첨단융합학부"
    return None


def course_depts(history: Path) -> dict[str, list[str]]:
    """지난 편람 → 교과목번호마다 개설 학과 이름들(옛 이름부터, 같은 이름은 한 번)."""
    out: dict[str, list[str]] = {}
    for f in history_files(history):
        for c in json.loads(f.read_text(encoding="utf-8")).get("courses", []):
            names = out.setdefault(c[0], [])
            if c[2] and c[2] not in names:
                names.append(c[2])
    return out


def always_ge(history: Path) -> set[str]:
    """지난 편람에서 늘 교양이던 교과목번호"""
    kinds: dict[str, set[str]] = {}
    for f in history_files(history):
        for c in json.loads(f.read_text(encoding="utf-8")).get("courses", []):
            kinds.setdefault(c[0], set()).add(c[4])
    return {code for code, ks in kinds.items() if ks == {"교양"}}


def prefix(code: str) -> str:
    return code[: code.index(".") + 1] if "." in code else code


MAJOR_TYPES = {"major_required", "major_elective", "major_choose", "double", "minor"}


def major_codes(prog: dict) -> set[str]:
    """과정의 모든 판에서 전공 요건 줄(전필·전선·고르기·복수·부전공)의 과목 번호."""
    return {c["code"] for v in prog["versions"] for r in v["requirements"] if r["type"] in MAJOR_TYPES for c in r["courses"]}


def plain(name: str | None) -> str:
    """괄호 설명을 뺀 이름('국사학과(2022학번까지; …)' → '국사학과')."""
    out, depth = [], 0
    for ch in name or "":
        depth += ch == "("
        if depth == 0:
            out.append(ch)
        depth -= ch == ")" and depth > 0
    return "".join(out).strip()


def derive_depts(progs: list[dict], depts_of: dict[str, list[str]], min_codes: int = 3) -> dict[str, tuple[list[str], list[str]]]:
    """과정마다 (depts, code_prefixes). 학과는 전공 요건 과목이 열린 학과 가운데 학과(부)·과정 이름과 같은 것,
    없으면 과목의 40% 이상이 열린 학과 하나. 같은 학과를 쓰는 과정이 여럿이면 그 과정 과목에만 나오는 번호 앞자리로 가르고,
    가를 앞자리가 없으면 학과를 비운다(요건 목록으로만 알아본다). 공식 목록에서 옮긴 번호와 음악대학의 실기(shared_majors)가 있으면 그것. 다전공(연합·연계·학생설계)은
    여러 학과 과목을 모으는 것이라 학과를 두지 않는다. 편람의 다른 이름은 book_names 가 더한다."""
    picked: dict[str, list[str]] = {}
    codes: dict[str, set[str]] = {}
    known = {d for names in depts_of.values() for d in names}
    for p in progs:
        cs = {c for c in major_codes(p) if c in depts_of}
        codes[p["id"]] = cs
        if p.get("kind") == "multi":
            picked[p["id"]] = []
            continue
        tally: dict[str, int] = {}
        for c in cs:
            for d in depts_of[c]:
                tally[d] = tally.get(d, 0) + 1
        names = list(dict.fromkeys((plain(p.get("unit")), plain(p.get("program")))))
        named = [n for n in names if tally.get(n)] or [n for n in names if n in known]
        if named:
            picked[p["id"]] = named[:1]
        elif len(cs) < min_codes:
            picked[p["id"]] = []
        else:
            top = sorted(tally, key=lambda d: (-tally[d], d))[:1]
            picked[p["id"]] = [d for d in top if tally[d] >= min_codes and tally[d] * 10 >= len(cs) * 4]
    out = {}
    for p in progs:
        ds = picked[p["id"]]
        if not ds:
            out[p["id"]] = ([], [])
            continue
        mine = {prefix(c) for c in codes[p["id"]] if set(depts_of[c]) & set(ds)}
        others = set()
        for q in progs:
            if q["id"] != p["id"] and set(picked[q["id"]]) & set(ds):
                others |= {prefix(c) for c in codes[q["id"]] if set(depts_of[c]) & set(ds)}
        if not others:
            out[p["id"]] = (ds, [])
        else:
            own = sorted(mine - others)
            out[p["id"]] = (ds, own) if own else ([], [])
    for p in progs:
        dept, own = {**shared_majors.OWN, **shared_majors.MUSIC}.get(plain(p.get("program")), (None, None))
        if dept in known and p.get("kind") != "multi":
            out[p["id"]] = ([dept], list(own))
    return out


def book_names(prog: dict) -> int:
    """편람이 다른 이름으로 열거나(BOOK_NAMES) 열던(OLD_NAMES) 학과를 depts 에 더한다. 앞자리가 있는 이름은 dept_prefixes(code_prefixes 바로 뒤)에. 더한 이름 수"""
    name = plain(prog.get("program"))
    more = {**BOOK_NAMES.get(name, {}), **OLD_NAMES.get(name, {})} if prog.get("kind") != "multi" and prog.get("depts") else None
    if not more:
        return 0
    prog["depts"] = [*prog["depts"], *more]
    by = {name: pre for name, pre in more.items() if pre}
    if by:
        put_after(prog, "code_prefixes", "dept_prefixes", by)
    return len(more)


def put_after(prog: dict, key: str, name: str, value) -> None:
    """과정의 칸 key 바로 뒤에 새 칸 name 을 넣는다(파일에서 같이 읽는 칸이 나란히 있게)"""
    items = list(prog.items())
    at = [k for k, _ in items].index(key) + 1
    prog.clear()
    prog.update([*items[:at], (name, value), *items[at:]])


def for_others(prog: dict) -> int:
    """학과가 열지만 다른 학과나 전공의 학생을 위한 과목(shared_majors.FOR_OTHERS)을 for_others 칸에. 부전공이 아니면 전공으로 세지 않는다(update233). 적은 수"""
    codes = shared_majors.FOR_OTHERS.get(plain(prog.get("program")), "").split() if prog.get("kind") != "multi" else []
    if codes:
        put_after(prog, "dept_prefixes" if "dept_prefixes" in prog else "code_prefixes", "for_others", codes)
    return len(codes)


def joint_courses(prog: dict) -> int:
    """학과가 주관하는 연합전공, 연계전공의 과목(shared_majors.JOINT)을 joint_prefixes 칸에. 학과 이름으로 열려도 요건 줄과 인정 규칙에 있는 것만 전공이다(update238). 적은 수"""
    codes = shared_majors.JOINT.get(plain(prog.get("program")), "").split() if prog.get("kind") != "multi" else []
    if codes:
        put_after(prog, next(k for k in ("for_others", "dept_prefixes", "code_prefixes") if k in prog), "joint_prefixes", codes)
    return len(codes)


def last_books(history: Path) -> dict[str, list[list]]:
    """최근 정규 학기 둘의 학사 전공과목: 학기 → 편람 줄"""
    terms = [f for f in history_files(history) if f.stem[5:] in ("1", "2")][-2:]
    return {f.stem: [c for c in json.loads(f.read_text(encoding="utf-8")).get("courses", []) if c[4] in ("전필", "전선") and c[5] == "학사"] for f in terms}


def silent_depts(progs: list[dict], history: Path) -> list[str]:
    """제 학과 이름으로 연 학사 전공과목이 최근 정규 학기 둘 가운데 하나라도 없는 과정: 편람의 학과 이름이 바뀌었을 수 있으니 BOOK_NAMES 를 본다(update232).
    음악대학은 뺀다: 학과 이름이 아니라 음악대학이 여는 과목의 번호(판의 accept_prefixes)로 전공을 가른다"""
    books = last_books(history)
    out = []
    for p in progs:
        own = owner(p, {})
        if not p.get("depts") or p.get("college") == requirements_lists.MUSIC:
            continue
        n = {term: sum(c[2] in p["depts"] and own(c[0], c[2]) for c in b) for term, b in books.items()}
        if n and not min(n.values()):
            out.append(f"{p['program']}({', '.join(p['depts'])}): " + ", ".join(f"{term} {k}과목" for term, k in n.items()))
    return out


def unplaced(progs: list[dict], history: Path) -> list[str]:
    """학과(부) 하나를 나눠 쓰는 전공들이 최근 정규 학기 둘에 연 학사 전공과목 가운데 어느 전공의 것인지 모르는 것: 새 번호로 연 과목이니 shared_majors 에 더한다(update233)"""
    known = {dept: set(shared_majors.LEFT_OUT) for dept in shared_majors.LISTED}
    for p in progs:
        dept, own = shared_majors.OWN.get(plain(p.get("program")), (None, None))
        if dept and p.get("kind") != "multi":
            known[dept] |= {*own, *major_codes(p)}
    return list(dict.fromkeys(f"{c[2]} {c[0]} {c[1]}" for b in last_books(history).values() for c in b if c[2] in known and not c[0].startswith(tuple(known[c[2]]))))


def pid(agent: str, unit: str, program: str) -> str:
    """시범이 아닌 과정의 id: 이름에서 만든 짧은 해시(이름이 그대로면 그대로)."""
    key = (agent, unit, program)
    if key in PILOTS:
        return PILOTS[key]["id"]
    return "p-" + hashlib.sha1("|".join(key).encode("utf-8")).hexdigest()[:8]


class Sources:
    """과정 하나의 출처 표. 같은 (title, url, locator) 는 한 번만."""

    def __init__(self) -> None:
        self.table: dict[str, dict] = {}
        self.seen: dict[tuple, str] = {}

    def ref(self, items) -> list[str]:
        out = []
        for s in items or []:
            if not isinstance(s, dict):
                continue
            url = str(s.get("url") or "")
            if url.startswith("조사 작업 폴더"):  # 2차 조사가 1차 조사 파일을 가리킨 것: 공개 출처가 아니고 1차 출처는 이미 표에 있다
                continue
            k = (s.get("title") or "", url, s.get("locator") or "")
            if k not in self.seen:
                sid = f"s{len(self.table) + 1}"
                self.seen[k] = sid
                d = {kk: s[kk] for kk in ("title", "url", "locator", "accessed", "repo") if s.get(kk)}
                m = re.match(r"^(?:file://|local:)?\s*레포\s+(\S+)", url)
                if m:  # 우리 레포 자료(수강편람 모음 등)는 주소 대신 경로
                    d.pop("url")
                    d["repo"] = m.group(1)
                elif not url and not d.get("repo") and "수강편람" in (s.get("title") or ""):
                    d["repo"] = "data/history/"
                self.table[sid] = d
            if self.seen[k] not in out:
                out.append(self.seen[k])
        return out


def norm_courses(cs) -> list[dict]:
    out = []
    for c in cs if isinstance(cs, list) else []:
        if not isinstance(c, dict) or not c.get("code"):
            continue
        d = {"code": str(c["code"]).strip(), "name": c.get("name") or "", "credits": c.get("credits")}
        alt = c.get("alt_codes")
        if isinstance(alt, list) and alt:
            d["alt_codes"] = [str(a).strip() for a in alt if a]
        out.append(d)
    return out


def norm_req(r: dict, src: Sources) -> dict:
    d = {"id": r.get("id"), "type": r.get("type") or "other",
         "applies_to": r.get("applies_to") if isinstance(r.get("applies_to"), list) else [],
         "text": r.get("text") or "", "min_count": r.get("min_count"), "min_credits": r.get("min_credits"),
         "courses": norm_courses(r.get("courses")),
         "status": r.get("status") if r.get("status") in STATUS else "미확인",
         "src": src.ref(r.get("sources"))}
    if r.get("note"):
        d["note"] = r["note"]
    extra = {k: v for k, v in r.items() if k not in CORE and k not in ("sources", "group")}  # group: 조사 자료의 묶음 이름('교직'). 앱이 쓰지 않는다
    if extra:
        d["extra"] = extra
    return d


def apply_diff(newer: list[dict], diff: dict, warn: list[str], label: str) -> list[dict]:
    """바로 위(더 새) 판의 요건에 차이를 적용한다. 차례는 위 판을 따르고, 더한 요건은 끝에."""
    reqs = [dict(r) for r in newer]
    pos = {r["id"]: i for i, r in enumerate(reqs)}
    for r in diff.get("replace") or []:
        if r["id"] in pos:
            reqs[pos[r["id"]]] = r
        else:
            warn.append(f"{label}: 바꿀 요건 {r['id']} 가 위 판에 없어 더함")
            pos[r["id"]] = len(reqs)
            reqs.append(r)
    gone = set(diff.get("remove") or [])
    for g in gone - set(pos):
        warn.append(f"{label}: 뺄 요건 {g} 가 위 판에 없음")
    reqs = [r for r in reqs if r["id"] not in gone]
    have = {r["id"] for r in reqs}
    for r in diff.get("add") or []:
        if r["id"] in have:
            warn.append(f"{label}: 더할 요건 {r['id']} 가 이미 있어 바꿈")
            reqs = [r if x["id"] == r["id"] else x for x in reqs]
        else:
            reqs.append(r)
            have.add(r["id"])
    return reqs


def expand(p2: dict, round1_reqs: list[dict], src: Sources, warn: list[str]) -> list[dict]:
    """2차 과정의 판들을 요건 전체를 가진 판으로 펼친다(새 판부터)."""
    versions = sorted(p2.get("versions") or [], key=lambda v: -(v.get("entry_years") or [0])[0])
    out, newer = [], None
    for v in versions:
        ey = v.get("entry_years")
        label = f"{p2.get('program')} {ey}"
        if newer is None:
            raw = round1_reqs if v.get("requirements_same_as_round1") or not v.get("requirements") else v["requirements"]
            reqs = [norm_req(r, src) for r in raw]
        else:
            diff = v.get("diff_from_newer") or {}
            nd = {k: [norm_req(r, src) for r in diff.get(k) or []] for k in ("replace", "add")}
            nd["remove"] = list(diff.get("remove") or [])
            reqs = apply_diff(newer, nd, warn, label)
            if v.get("requirements"):          # 옛 판인데 요건 전체를 적은 경우는 그것을 쓴다
                reqs = [norm_req(r, src) for r in v["requirements"]]
        cr = v.get("credits") or {}
        credits = {k: cr.get(k) if isinstance(cr.get(k), int) and not isinstance(cr.get(k), bool) else None
                   for k in ("grad", "ge", "single", "parallel", "double", "minor")}
        words = {k: str(cr[k]) for k in credits if cr.get(k) is not None and credits[k] is None}
        if words:  # 숫자가 아니라 문장으로 적힌 학점(예: 소속 학과 병행 학점)은 따로 둔다
            credits["text"] = words
        credits["status"] = cr.get("status") if cr.get("status") in STATUS else v.get("status") if v.get("status") in STATUS else "미확인"
        credits["src"] = src.ref(cr.get("sources"))
        ver = {"entry_years": ey, "basis": v.get("basis") or "입학 연도", "credits": credits,
               "status": v.get("status") if v.get("status") in STATUS else "미확인", "src": src.ref(v.get("sources")),
               "requirements": reqs}
        diff_text = (v.get("diff_from_newer") or {}).get("text")
        if diff_text:
            ver["changed"] = diff_text
        if v.get("note"):
            ver["note"] = v["note"]
        out.append(ver)
        newer = reqs
    return out


def check_cover(versions: list[dict], exists: list[int], label: str, warn: list[str]) -> None:
    lo, hi = max(LO, exists[0]), min(HI, exists[1])
    seen: dict[int, int] = {}
    for v in versions:
        a, b = v["entry_years"]
        for y in range(max(a, LO), min(b, HI) + 1):
            seen[y] = seen.get(y, 0) + 1
    gaps = [y for y in range(lo, hi + 1) if not seen.get(y)]
    over = [y for y in range(lo, hi + 1) if seen.get(y, 0) > 1]
    if gaps or over:
        warn.append(f"{label}: 빈 학번 {gaps} 겹친 학번 {over}")


def program_years(name: str | None) -> dict:
    """4년이 아닌 과정의 학년 수(years. update186, QA 12/15: 로드맵의 처음 졸업 목표는 마지막 학년의 2학기). 과정 이름에 적힌 것만:
    건축학전공(5년제), 약학과(6년제), 의예과(예과 2년), 치의학과 학사과정(통합과정 3년). 예과는 재학연한도 4년이다(max_years, 학칙 제53조①)"""
    m = re.search(r"\((예과 |통합과정 )?(\d)년제?\)", name or "")
    if not m or m.group(2) == "4":
        return {}
    return {"years": int(m.group(2)), **({"max_years": 4} if m.group(1) == "예과 " else {})}


def with_old_name(ex: list | None, versions: list[dict], old: dict | None) -> list | None:
    """고를 수 있는 학번(exists_for)에 이름이 바뀌기 전의 학번을 넣는다(update235). 기계공학부는 2021학번부터지만 기계항공공학부 기계공학전공으로 들어온
    2019~2020학번의 판도 이 과정에 있다. 2021부터라고만 두어서 그 학번에서는 학과를 고를 수 없었다. 옛 이름이 따로 과정으로 있으면(국사학과) 판이 없어 그대로다"""
    was, lo = (old or {}).get("entry_years"), min((v["entry_years"][0] for v in versions), default=LO)
    return [lo, ex[1]] if ex and was and was[0] <= lo < ex[0] else ex


# 이름이 바뀌었는데 조사 자료에는 옛 이름인 학과(부)(update254): {(대학, 옛 이름): (새 이름, 옛 이름이던 학번)}. 과정과 학과(부)의 id 는 옛 이름으로 만든 그대로 둔다:
# 학과를 골라 둔 사람이 이어진다(dept_catalog.FIRST_NAMES). 건설환경도시공학부: 학부 공지(2025-12-10, 2026-12-07)와 2026학년도 모집단위
RENAMED = {("공과대학", "건설환경공학부"): ("건설환경도시공학부", [2019, 2025])}


def rename(p: dict) -> dict:
    """과정 파일이나 index.json 의 과정을 지금 이름으로. 옛 이름은 predecessor 에 남아 학과를 찾을 때 옛 이름으로도 나온다. 다른 표는 다 옛 이름으로 찾으니 파일을 적기 바로 앞에 바꾼다"""
    old = p.get("unit")
    if (p.get("college"), old) in RENAMED:
        new, years = RENAMED[(p["college"], old)]
        p.update(unit=new, program=p["program"].replace(old, new), predecessor={"unit": old, "program": p["program"], "name": old, "entry_years": years})
        if new in (p.get("depts") or []):  # 편람의 학과 이름도 새 이름이 앞에
            p["depts"] = [new, *(d for d in p["depts"] if d != new)]
    return p


def build_program(p1: dict, p2: dict, meta: dict, checked: str) -> tuple[dict, list[str]]:
    warn: list[str] = []
    src = Sources()
    versions = expand(p2, p1.get("requirements") or [], src, warn)
    ex = p2.get("exists_for") if isinstance(p2.get("exists_for"), list) else None if p2.get("exists_unknown") else [LO, HI]
    ex = with_old_name(ex, versions, p2.get("predecessor"))
    cover = ex or [min(v["entry_years"][0] for v in versions), max(v["entry_years"][1] for v in versions)]
    check_cover(versions, cover, p2.get("program"), warn)
    key = "selection" if versions and all(v["basis"] == SELECTION for v in versions) else "entry"
    struct = p1.get("structure") or {}
    asks = []
    for a in (p2.get("ask_department") or []) + (p1.get("ask_department") or []):
        a = a if isinstance(a, str) else json.dumps(a, ensure_ascii=False)
        if a not in asks:
            asks.append(a)
    prog = {
        "id": meta["id"], "college": p1.get("college"), "unit": p1.get("unit"), "program": p1.get("program"),
        "kind": "multi" if "다전공" in str(p1.get("unit_kind") or "") or p1.get("unit") in MULTI_UNITS else "major",
        "depts": meta["depts"], "code_prefixes": meta["code_prefixes"], "ge_key": meta.get("ge_key"),
        "exists_for": ex, **program_years(p1.get("program")), "version_key": key, "predecessor": p2.get("predecessor"),
        "structure": {k: struct.get(k) for k in ("splits_into", "when", "status") if struct.get(k)},
        "versions": versions,
        "change_points": [{k: c.get(k) for k in ("entry_year", "basis", "what", "status") if c.get(k) is not None}
                          for c in p2.get("change_points") or [] if isinstance(c, dict)],
        "ask_department": asks,
        "sources": src.table,
        "checked_on": checked,
    }
    return prog, warn


def read_ge_table(path: Path) -> dict:
    """교양_학점_학번별 표(백엔드가 학부대학 해마다 이수규정에서 뽑은 것). csv 면 행 이름 → {학번: 학점}."""
    if path.suffix == ".json":
        return json.loads(path.read_text(encoding="utf-8"))
    rows = list(csv.reader(path.open(encoding="utf-8-sig")))
    head = rows[0]
    years = [int(h[:4]) for h in head[1:] if h[:4].isdigit()]
    table = {}
    for r in rows[1:]:
        if not r or not r[0] or r[0].startswith("출처"):
            continue
        table[r[0]] = {str(y): int(v) for y, v in zip(years, r[1:]) if v.strip().isdigit()}
    return {"source": "학부대학, 해마다 단과대학별 교양 이수규정(2019~2024 liberaledu, 2025·2026 대학별 공통교육과정 이수규정)의 '교양 N학점 이상'",
            "urls": ["https://snuc.snu.ac.kr/wp-content/uploads/sites/305/2025/04/liberaledu_2019.pdf",
                     "https://snuc.snu.ac.kr/wp-content/uploads/sites/305/2025/12/liberaledu_2023_2.pdf",
                     "https://snuc.snu.ac.kr/wp-content/uploads/sites/305/2025/12/liberaledu_2024_2.pdf",
                     "https://snuc.snu.ac.kr/wp-content/uploads/sites/305/2026/01/2026학년도-시행-공통교육과정-대학별-이수규정.pdf"],
            "accessed": "2026-11-12", "note": "2019 공대는 이것과 따로 사회성·창의성 6학점", "table": table}


MISPRINTS = {"L0441.00300": "L0441.000300"}  # 대응표의 번호 오타(독문강독의 2024년 번호, update264) → 편람의 번호. 이런 번호는 편람에 없다


def read_course_map(path: Path) -> dict:
    """학교 교양 영역·과목 대응표(2024 → 2025 → 2026)에서 번호 짝과 영역만 뽑는다. 번호 앞의 별표와 이름 뒤의 수업 방식('(하이브리드수업)')은 뺀다."""
    rows = list(csv.reader(path.open(encoding="utf-8-sig")))
    out = []
    for r in rows:
        if len(r) < 14 or not r[2] or r[2] == "교과목번호":
            continue
        row = {}
        for year, (a, s, c, n) in (("2024", (0, 1, 2, 3)), ("2025", (5, 6, 7, 8)), ("2026", (10, 11, 12, 13))):
            code = r[c].strip().lstrip("★")
            if code:
                row[year] = {"code": MISPRINTS.get(code, code), "name": re.sub(r"\s*\(하이브리드\s?수업\)$", "", r[n].strip()), "area": r[a].strip(), "sub": r[s].strip()}
        if "2026" in row and r[9].strip():
            row["2026"]["top"] = r[9].strip()
        if r[4].strip():
            row["note"] = r[4].strip()
        if len(row) >= 2:
            out.append(row)
    return {"source": {"title": "인문대학 공지 '공통교육과정 교과목 영역 인정 기준 안내'(2026-08-07) 붙임 교과목 비교표",
                       "url": "https://humanities.snu.ac.kr/community/notice?md=v&bbsidx=3951", "accessed": "2026-11-12"},
            "note": "옛 학번이 입학 뒤 새로 생긴 교양 과목을 들으면 영역은 입학 연도 규정으로 판정한다(2026-2 기초교양 수강편람). 이 표는 번호 짝과 영역만 옮겼다.",
            "rows": out}


def common_rules(path: Path) -> dict:
    """학사_공통_규정.json → 앱 계산에 쓰는 값만 꼴을 맞춰 담는다(규칙 원문 요약과 출처는 함께 둔다)."""
    data = json.loads(path.read_text(encoding="utf-8"))
    return {
        "checked_on": data["basis"]["checked_on"],
        "grade_points": {"A+": 4.3, "A0": 4.0, "A-": 3.7, "B+": 3.3, "B0": 3.0, "B-": 2.7, "C+": 2.3, "C0": 2.0, "C-": 1.7,
                         "D+": 1.3, "D0": 1.0, "D-": 0.7, "F": 0.0},
        "pass_grades": ["S"], "no_credit_grades": ["F", "U"], "excluded_from_gpa": ["S", "U", "W", "I"],
        "graduation": {"credits_min": 130, "ge_min": 36, "major_min": 39, "gpa_min": 2.0, "major_gpa_min": 2.0},
        "retake": {"max_grade_from_2015": "A0", "eligible_max": "C+", "later_grade_counts": True,
                   "except_units": ["수의과대학", "의과대학"]},
        "transfer_credit_ratio_max": 0.5,
        # 동계도 9학점(update175: 2024 하계부터 2026 동계까지의 계절수업 안내. 학교 학사 안내 '수강'의 동계 6학점은 옛 값)
        "seasonal": {"summer": 9, "winter": 9},
        # 재학연한(update175, 학칙 제53조와 제66조⑤): 학사 8년, 복수전공과 연합전공은 1년 더, 휴학은 6학기까지. 로드맵 졸업 목표의 끝
        "enrollment": {"years": 8, "extend_years": 1, "leave_terms_max": 6},
        "multi_overlap": {"max_courses": 3, "from": "2026-03-01", "old_rule": {"shared_credits": 9, "other_dept_credits": 3},
                          "no_overlap": ["minor", "linked", "designed"]},
        "term_limit": {
            "default": 18,
            "units": [
                {"match": ["간호대학"], "limit": 19},
                {"match": ["수의예과"], "limit": 19},
                {"match": ["약학대학"], "entry_max": 2016, "limit": 20},
                {"match": ["약학대학"], "entry_min": 2017, "limit": 21},
                {"match": ["치의학"], "limit": 21},
                {"match": ["의예과"], "limit": 23},
                {"match": ["수의학과"], "entry_min": 2022, "year": "program", "limit": 25},
                {"match": ["의학과"], "limit": 26},
            ],
            "first_terms": [
                {"match": ["학부대학", "자유전공학부"], "terms": 2, "limit": 20},
                {"match": ["자연과학대학"], "entry_min": 2024, "terms": 2, "limit": 20},
                {"match": ["공과대학 광역"], "entry_min": 2023, "terms": 1, "limit": 22},
                {"match": ["공과대학"], "entry_min": 2021, "terms": 2, "limit": 19},
                {"match": ["사범대학"], "entry_min": 2025, "terms": 2, "limit": 19},
                {"match": ["첨단융합학부"], "terms": 2, "limit": 20},
            ],
            "plus": {"base_max": 20, "gpa_min": 3.3, "limit": 21, "note": "직전 2개 정규학기 평점평균(계절 제외, 재이수 조정 전)"},
            "warning_limit": 15,
            "exempt_codes": ["E11.108", "E31.102", "E51.101", "E51.102", "E52.101", "E52.102", "F31.101", "F33.101", "F34.101", "F35.101"],
        },
        "rules": [{k: r[k] for k in ("id", "topic", "rule", "status") if k in r} for r in data["rules"]],
        "sources": data["sources"],
        "note": "학칙 원문(rule.snu.ac.kr)은 robots 로 막혀 보지 않았다. 학교 학사 안내·2026-2 기초교양 수강편람·2024 교과과정 해설의 인용으로 정리했다. "
                "학기당 상한은 수강편람(2026-2) 값(학교 '수강' 페이지는 옛 값). 학사경고 15학점은 학과 안내 인용(부분). "
                "재학연한과 휴학기간은 법학전문대학원 누리집의 학칙 PDF(2017.12.8 시행본), 계절학기 상한은 2024~2026 계절수업 안내로 봤다(update175).",
    }


MULTI_UNITS = {"연합전공", "연계전공", "학생설계전공", "학생설계전공(복수전공)"}
SNUC_COLLEGE = {"학부대학 광역": "학부대학", "자유전공학부(학부대학)": "학부대학", "첨단융합학부": "첨단융합학부",
                "혁신공유학부": "혁신공유학부", "연합전공": "다전공", "연계전공": "다전공", "학생설계전공(복수전공)": "다전공",
                "학생설계전공": "다전공", "학부대학": "학부대학", "학부대학 자유전공학부": "학부대학"}


def index_entry(p1: dict | None, p2: dict | None, agent: str, built: dict[str, dict]) -> dict:
    unit = (p1 or p2).get("unit")
    program = (p1 or {}).get("program") or (p2 or {}).get("program")
    i = pid(agent, unit, program)
    struct = (p1 or {}).get("structure") or {}
    prog = built.get(i)
    vs = [v.get("entry_years") for v in (prog or p2 or {}).get("versions") or [] if v.get("entry_years")]
    college = (p1 or {}).get("college") or (p2 or {}).get("college")
    if agent == "snuc":
        college = SNUC_COLLEGE.get(unit, college)
    exists = prog["exists_for"] if prog else (p2 or {}).get("exists_for") or [LO, HI]
    return {"id": i, "college": college, "unit": unit, "program": program,
            "unit_kind": (p1 or {}).get("unit_kind"),
            "kind": prog["kind"] if prog else "major",
            "exists_for": exists, "version_key": prog["version_key"] if prog else "entry",
            "predecessor": (p2 or {}).get("predecessor"),
            "splits_into": struct.get("splits_into") or [], "splits_when": struct.get("when"),
            "versions": sorted(vs, key=lambda y: -y[0]),
            "data": prog is not None}


def from_round1(p1: dict, rule: dict | None) -> dict:
    """1차에만 있는 과정(연합·연계전공): 2차 유형 규칙대로 선발 연도 2025~2026 판 하나."""
    rv = ((rule or {}).get("versions") or [{}])[0]
    note = "선발 연도 2025~2026 기준(1차 조사). 그 전에 선발된 학생의 이 과정 규정은 조사하지 않았다."
    if rv.get("note"):
        note += " 유형 규칙(2019~2026 같음): " + rv["note"]
    cr = p1.get("credits") or {}
    return {"program": p1.get("program"), "unit": p1.get("unit"), "exists_unknown": True,
            "versions": [{"entry_years": [2025, 2026], "basis": SELECTION,
                          "status": cr.get("status") if cr.get("status") in STATUS else "부분",
                          "requirements_same_as_round1": True, "credits": cr, "note": note,
                          "sources": (rv.get("sources") or [])}]}


def owner(prog: dict, depts_of: dict[str, list[str]]):
    """번호 → 이 과정 학과의 과목인가(번호 앞자리가 정해진 과정은 그것, 아니면 지난 편람의 개설 학과. 앞자리가 있는 이름은 dept_prefixes 도). 스누지니 전필 목록과 견줄 때(update135).
    dept 를 주면 그 이름으로 연 과목으로 본다"""
    pre, depts, by = prog.get("code_prefixes") or [], set(prog.get("depts") or []), prog.get("dept_prefixes") or {}

    def own(code: str, dept: str | None = None) -> bool:
        if pre:
            return any(code.startswith(p) for p in pre)
        return any(d in depts and (d not in by or code.startswith(tuple(by[d]))) for d in ([dept] if dept else depts_of.get(code) or []))
    return own


def fix(key: tuple, p2: dict) -> dict:
    vs = []
    for v in p2.get("versions") or []:
        f = FIXES.get(key + (tuple(v.get("entry_years") or ()),))
        vs.append({**v, **f} if f else v)
    return {**p2, "versions": vs}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--round1", required=True)
    ap.add_argument("--round2", required=True)
    ap.add_argument("--ge-table", required=True)
    ap.add_argument("--course-map", required=True)
    ap.add_argument("--common", required=True)
    ap.add_argument("--programs", default="all", help="all(기본) 또는 pilots(시범 셋만)")
    ap.add_argument("--history", default=str(HISTORY), help="지난 편람 폴더(전공 과목 학과 정하기)")
    ap.add_argument("--snugenie", default=None, help="스누지니 조사 자료 폴더(공유 폴더 조사_스누지니_20261117/data, update135). 없으면 그 확인을 건너뛴다")
    ap.add_argument("--report", default=None, help="스누지니 반영 보고서(마크다운)를 쓸 곳")
    ap.add_argument("-o", "--output", default=str(OUT))
    args = ap.parse_args(argv)
    out = Path(args.output)
    (out / "programs").mkdir(parents=True, exist_ok=True)
    r1 = json.loads(Path(args.round1).read_text(encoding="utf-8"))
    r2 = json.loads(Path(args.round2).read_text(encoding="utf-8"))
    checked = r2["basis"].get("checked_on", "")
    one = {(p["agent"], p["unit"], p["program"]): p for p in r1["programs"]}
    two = {}
    for p in r2["programs"]:
        k = (p["agent"], p.get("unit"), p.get("program"))
        two[ALIAS.get(k, k)] = p
    rules = {k[1]: p for k, p in two.items() if RULE_ONLY in (k[2] or "")}
    keys = [k for k in dict.fromkeys(list(one) + list(two)) if RULE_ONLY not in (k[2] or "")]
    pick = [k for k in keys if k in PILOTS] if args.programs == "pilots" else keys
    built, warns = {}, {}
    for key in pick:
        p1, p2 = one.get(key), two.get(key)
        if p2 is None:
            p2 = from_round1(p1, rules.get(p1.get("unit")))
        if p1 is None:
            p1 = {"college": p2.get("college"), "unit": p2.get("unit"), "program": p2.get("program"), "requirements": []}
        meta = PILOTS.get(key) or {"id": pid(*key), "depts": [], "code_prefixes": [], "ge_key": ge_key_for(key[0], key[1], key[2])}
        prog, w = build_program(p1, fix(key, p2), meta, checked)
        built[prog["id"]] = prog
        if w:
            warns[prog["id"]] = w
    depts_of = course_depts(Path(args.history))
    general = always_ge(Path(args.history))
    hist = history_courses(Path(args.history))
    book = history_classes(Path(args.history), snugenie.HI - 1)
    course_map = read_course_map(Path(args.course_map))
    tables = requirements_lists.Tables(course_map, hist)
    star = requirements_lists.star_list(r2, tables)
    hum1 = requirements_lists.round1_humanities(r1)
    requirements_lists.ENG_COMMON.update(requirements_lists.eng_common_from(r1))
    ge_table = read_ge_table(Path(args.ge_table))
    counted: dict[str, int] = {}
    named: set[str] = set()
    old_codes = survey_old_codes(r1, r2)
    sg = snugenie.load(args.snugenie)
    if args.snugenie and not sg:
        print(f"  ! 스누지니 조사 자료가 없다: {args.snugenie}")
    pairs = json.loads((OUT / "same_courses.json").read_text(encoding="utf-8")).get("pairs") if (OUT / "same_courses.json").exists() else []
    same = snugenie.Same(pairs)
    most = same_courses.repeats(OUT)  # 번호마다 학점을 얻는 가장 많은 학기 수(손으로 모은 repeat_courses.json)
    pilot_ids = {m["id"] for m in PILOTS.values()}
    own_words = {x["old"]: x["new"] for x in json.loads(SCREEN_TEXTS.read_text(encoding="utf-8"))}
    for i, (ds, pre) in derive_depts(list(built.values()), depts_of).items():
        if i not in pilot_ids:
            built[i]["depts"], built[i]["code_prefixes"] = ds, pre
    for prog in built.values():
        counted["편람의 다른 학과 이름"] = counted.get("편람의 다른 학과 이름", 0) + book_names(prog)  # update232
        counted["다른 학과 학생용 과목"] = counted.get("다른 학과 학생용 과목", 0) + for_others(prog)  # update233
        counted["연합전공과 연계전공 과목"] = counted.get("연합전공과 연계전공 과목", 0) + joint_courses(prog)  # update238
        name_rows(prog)
        fill_code_lists(prog, hist)
        counted["인문대 공통 판 나눔"] = counted.get("인문대 공통 판 나눔", 0) + requirements_lists.expand_humanities(prog, hum1, tables, star)
        counted["판 나눔"] = counted.get("판 나눔", 0) + requirements_lists.split_new_ge(prog)  # update127: 셀 수 있는 꼴로(requirements_lists.py)
        for k, n in requirement_rules.refine(prog).items():  # update135
            counted[k] = counted.get(k, 0) + n
        for k, n in requirement_findings.apply(prog).items():  # update230: 학과 홈페이지에서 다시 찾은 것
            counted[f"다시 찾은 {k}"] = counted.get(f"다시 찾은 {k}", 0) + n
        for k, n in snugenie.apply(prog, sg, same, owner(prog, depts_of), shared_majors.REQUIRED).items():  # update135
            counted[f"스누지니 {k}"] = counted.get(f"스누지니 {k}", 0) + n
        for table in (None, requirement_joint.JOINT):  # update235: 본부 해설로 학점을 확인하기 앞에(학과 글이 해설과 다르면 학과 글)
            for k, n in requirement_readings.apply(prog, sg, hist, book, table).items():
                counted[f"읽은 {k}"] = counted.get(f"읽은 {k}", 0) + n
        for k, n in official_credits.apply(prog, sg).items():  # update234
            counted[f"공식 {k}"] = counted.get(f"공식 {k}", 0) + n
        for k, n in requirement_ge.apply(prog).items():  # update236: 해마다의 대학별 교양 이수규정
            counted[f"교양 책자 {k}"] = counted.get(f"교양 책자 {k}", 0) + n
        counted["줄마다 적은 꼴"] = counted.get("줄마다 적은 꼴", 0) + requirements_shapes.reshape(prog)  # update190
        for k, n in requirements_lists.apply(prog, tables, star).items():
            counted[k] = counted.get(k, 0) + n
        counted["첨단융합학부"] = counted.get("첨단융합학부", 0) + int(sti_rules.apply(prog))  # update178
        counted["규칙 설명"] = counted.get("규칙 설명", 0) + requirement_rules.mark_rules(prog)  # update135
        counted["전공 학점 줄"] = counted.get("전공 학점 줄", 0) + requirements_lists.add_major_totals(prog)  # update135
        for k, n in english_rules.fix_program(prog).items():  # update162: 셀 수 있는 꼴로 바꾼 뒤 영어 규정(TEPS 경계·영어 분야·기초영어 뺌)
            counted[f"영어 규정 {k}"] = counted.get(f"영어 규정 {k}", 0) + n
        counted["대체 번호 정리"] = counted.get("대체 번호 정리", 0) + clean_alts(prog, old_codes)  # 11/17: '번호(설명)' → 번호, 조사 자료의 옛 번호
        counted["대체 번호 고침"] = counted.get("대체 번호 고침", 0) + requirements_counts.fix_alts(prog)  # update190
        counted["대신 들어도 되는 과목"] = counted.get("대신 들어도 되는 과목", 0) + requirements_counts.add_accepted(prog)  # update190
        counted["같은 과목 하나로"] = counted.get("같은 과목 하나로", 0) + requirements_counts.merge_same(prog, course_map, pairs)  # update190
        requirements_counts.fill_codes(prog)  # update190: 갈래마다 번호 목록
        counted["과목 한 번만 적기"] = counted.get("과목 한 번만 적기", 0) + requirements_counts.one_list(prog, course_map, pairs, requirements_lists.countable)  # update190
        counted["여러 학기 수강하는 과목"] = counted.get("여러 학기 수강하는 과목", 0) + requirement_repeats.apply(prog, most)  # update244: 줄마다 인정하는 학기 수
        counted["복수전공과 부전공 나눔"] = counted.get("복수전공과 부전공 나눔", 0) + requirements_counts.split_whole(prog)  # update190
        counted["글 다듬기"] = counted.get("글 다듬기", 0) + plain_texts(prog)  # update178: 화면 글에 남은 줄 id 와 조사 메모
        counted["화면 글"] = counted.get("화면 글", 0) + screen_texts(prog, own_words)  # update184: 조사 글 → 화면 글
        counted["학기 수 글"] = counted.get("학기 수 글", 0) + requirement_repeats.count_texts(prog)  # update244: 음악대학의 '연주 4학기' → '연주 4개 학기'
        counted["역할마다 한 줄"] = counted.get("역할마다 한 줄", 0) + requirements_counts.one_role_each(prog)  # update233
        counted["줄로 확인한 학점"] = counted.get("줄로 확인한 학점", 0) + requirements_counts.prove_credits(prog)  # update235
        counted["복수·부전공 전체 학점 줄"] = counted.get("복수·부전공 전체 학점 줄", 0) + requirements_counts.add_role_totals(prog)  # update190: 글이 이미 화면 글이다
        counted["교양 학점 줄"] = counted.get("교양 학점 줄", 0) + requirements_counts.add_ge_totals(prog, ge_table, requirements_lists.by_major)  # update190
        counted["역할 맞춤"] = counted.get("역할 맞춤", 0) + requirements_counts.fit_roles(prog)  # update190
        counted["되풀이된 필수 줄 뺌"] = counted.get("되풀이된 필수 줄 뺌", 0) + requirements_counts.drop_covered(prog)  # update235
        counted["함께 세는 줄"] = counted.get("함께 세는 줄", 0) + requirements_counts.add_shares(prog)  # update190
        counted["다른 학과 과목 인정 규칙"] = counted.get("다른 학과 과목 인정 규칙", 0) + requirement_accepts.apply(prog, hist)  # update238
        counted["졸업 학점으로도 인정하지 않는 과목"] = counted.get("졸업 학점으로도 인정하지 않는 과목", 0) + requirement_accepts.uncount(prog, hist)  # update242
        counted["비슷한 과목 가운데 몇 과목만 인정"] = counted.get("비슷한 과목 가운데 몇 과목만 인정", 0) + requirement_accepts.alike(prog, hist)  # update267
        counted["전공선택으로 인정하는 대학원 과목"] = counted.get("전공선택으로 인정하는 대학원 과목", 0) + requirement_accepts.graduate(prog)  # update274
        counted["체육 분야에서 뺀 과목"] = counted.get("체육 분야에서 뺀 과목", 0) + requirement_accepts.sports(prog, hist)  # update280
        counted["합에서 뺀 다른 학과 과목"] = counted.get("합에서 뺀 다른 학과 과목", 0) + requirements_counts.leave_out(prog, depts_of, general)  # update230
        counted["교양 줄 이름"] = counted.get("교양 줄 이름", 0) + ge_names(prog)  # update189
        counted["줄 이름"] = counted.get("줄 이름", 0) + requirement_names.apply(prog, named)  # update235
        for k, n in requirement_chosen.apply(prog).items():  # update263
            counted[f"소속에 따라 다른 {k}"] = counted.get(f"소속에 따라 다른 {k}", 0) + n
        counted["출처 제목"] = counted.get("출처 제목", 0) + clean_sources(prog)  # update150: 누리집 → 홈페이지, 조사 메모는 memo 로. update152: 수강편람·스누지니 제목
        counted["합친 과목도 인정하는 줄"] = counted.get("합친 과목도 인정하는 줄", 0) + merged_courses.accept(prog)  # update254
        rename(prog)  # update254
        prog["page"] = dept_pages.page(prog["id"])  # update253
        (out / "programs" / f"{prog['id']}.json").write_text(json.dumps(prog, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    index = [rename(index_entry(one.get(k), two.get(k), k[0], built)) for k in keys]
    # snugenie_checked_on, snugenie_year: 스누지니로 확인한 날과 그 글의 학년도(문서 11/23: 정보 탭 출처 줄 '스누지니 … (2025학년도, 11월 17일 확인)'의 날짜를 화면이 박지 않고 채운다). 조사 자료 없이 돌리면 없다
    head = {"checked_on": CHECKED, "data_year": DATA_YEAR, **({"snugenie_checked_on": snugenie.CHECKED, "snugenie_year": snugenie.YEAR} if sg else {})}
    (out / "index.json").write_text(json.dumps({**head, "cohorts": [LO, HI], "programs": index},
                                               ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    (out / "ge_credits.json").write_text(json.dumps(ge_table, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    (out / "course_map.json").write_text(json.dumps(course_map, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    areas = requirements_lists.build_areas(course_map, history_files(Path(args.history)))  # update128: 요건 시트의 교양 영역별 과목 목록
    (out / "ge_areas.json").write_text(json.dumps(areas, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    common = common_rules(Path(args.common))
    (out / "common.json").write_text(json.dumps(common, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    if args.report and sg:
        Path(args.report).write_text(snugenie.report(sg), encoding="utf-8")
    print(f"과정 파일 {len(built)}개, 목록 {len(index)}개 → {out}")
    print("셀 수 있게 바꾼 줄: " + ", ".join(f"{k} {n}" for k, n in sorted(counted.items(), key=lambda kv: -kv[1])))
    for k, w in warns.items():
        for x in w:
            print(f"  ! {k}: {x}")
    for x in dict.fromkeys(requirement_findings.MISSED):
        print(f"  ! 표에 적었지만 맞는 줄이나 판이 없다: {x}")
    for x in sorted(set(requirement_names.NAMES) - named):
        print(f"  ! 이름을 적었지만 그런 줄이 없다: {x}")
    for x in sorted({p["id"] for p in built.values()} ^ set(dept_pages.PAGES)):
        print(f"  ! '학과 졸업요건' 버튼이 여는 쪽이 없거나, 쪽을 적었지만 그런 과정이 없다: {x}")
    for x in silent_depts(list(built.values()), Path(args.history)):
        print(f"  ! 최근 편람에 학과 이름이 없다: {x}")
    for x in unplaced(list(built.values()), Path(args.history)):
        print(f"  ! 어느 전공의 과목인지 모른다: {x}")
    for x in requirement_repeats.problems(list(built.values()), most):
        print(f"  ! 여러 학기 수강하는 과목: {x}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
