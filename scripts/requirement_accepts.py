"""학과가 전공으로 인정하는 다른 학과 과목과 그 한도(update238). requirements_import.py 가 요건 줄이 다 정해진 뒤, leave_out 앞에 부른다.

앱은 요건 줄에 적힌 과목을 모두 그 과정의 전공으로 센다(web/js/requirements.js ownCourse). 그래서 '지정 과목 12학점까지'의 목록을 줄에 적으면 한도 없이 전공이 되고,
'자연과학대학 전공 과목 20학점까지'처럼 학과나 번호 앞자리로 정한 범위는 적을 곳이 없어 하나도 세지 못했다. 여기서 그 글이 있는 줄에 인정 규칙(accept)을 단다.
한도와 겹침을 지켜 세는 것은 앱이다(requirements.js acceptRules, majorCourses). 자료의 모양은 docs/requirements.md 3절.

ACCEPTS: 과정 id → 줄 id → 규칙(학번마다 다르면 여럿)
  years: 이 학번들의 판에만(없으면 모두). 판의 학번이 규칙 하나에 다 들지 않으면 멈추지 않고 MISSED 에 적는다
  name: 한 과정에 규칙이 둘일 때 화면에서 가르는 이름(update242)
  roles, max, count, letter, alone, twins: 그대로 옮긴다(뜻은 acceptRules)
  parts: 인정하는 과목들. part("번호 번호~대체번호 …", prefixes=…, depts=…, any=…, …). 이름과 학점은 지난 편람에서 찾는다
         LISTED 는 그 줄에 적혀 있던 과목들이다(moved("2114.")이면 그 앞자리만). 과목은 줄에서 규칙으로 옮긴다: 줄에 남은 과목은 한도 없이 전공이다
  offered: 줄의 과목 목록을 요즘 열린 그 앞자리의 과목으로 채운다(한도가 있는 과목을 1과목 이상 들으라는 줄: 무엇을 들을 수 있는지 보인다)
한도와 과목을 정한 글은 그 줄의 출처다. 학과장이나 학부장의 승인을 받은 과목만 인정한다는 범위는 넣지 않는다(앱은 승인을 받았는지 모른다. 줄의 글로만 보인다).
표준 라이브러리만.
"""

from __future__ import annotations

import requirement_findings as findings
import requirement_readings
import shared_majors
from requirements_counts import WHOLE_NOTE

ALL = findings.ALL
S, SP, SPD = ["single"], ["single", "parallel"], ["single", "parallel", "double"]

# 편람이 학사 전공 과목을 여는 이름(2019학년도부터). 단과대학 이름으로 여는 것은 공통 과목이다
SCIENCE = ("자연과학대학", "수리과학부", "통계학과", "물리·천문학부", "화학부", "생명과학부", "지구환경과학부")
ENGINEERING = ("건설환경공학부", "건설환경도시공학부", "건축학과", "기계공학부", "기계항공공학부", "산업공학과", "에너지자원공학과", "원자핵공학과", "재료공학부", "전기·정보공학부",
               "조선해양공학과", "컴퓨터공학부", "항공우주공학과", "화학생물공학부")
PHARMACY = ("약학대학", "약학과", "제약학과")
SOCIAL = ("사회과학대학", "경제학부", "사회복지학과", "사회학과", "심리학과", "언론정보학과", "인류학과", "정치외교학부", "지리학과")
AGRICULTURE = ("농업생명과학대학", "바이오시스템·소재학부", "산림과학부", "스마트시스템과학과", "식물생산과학부", "식품·동물생명공학부", "응용생물화학부", "조경·지역시스템공학부")
ENG_COMMON = ("400.", "M2177.")  # 공과대학 공통 과목


def part(codes: str = "", **kw) -> dict:
    return {**({"codes": codes} if codes else {}), **kw}


def moved(*prefixes: str, **kw) -> dict:
    """그 줄에 적혀 있던 과목들(앞자리를 적으면 그것만)"""
    return {"moved": prefixes, **kw}


LISTED = moved()

# ---------------------------------------------------------------- 번호로 정한 목록
# 2019학년도부터 한 번도 열리지 않은 과목은 뺐다(앱은 2019학번부터 다룬다)

# 고고학전공, 미술사학전공이 홈페이지에 둔 인정 과목. 역사학부로 합쳐진 세 학과의 옛 번호에는 이름과 학점이 같은 역사학부 번호를 붙였다
ARCHAEOLOGY = """
    100.136~M3544.002300 1003.231 109.219~M3544.000200 109.220~M3544.002400 109.301~M3544.000400 109.307~M3544.000500 109.308 109.316~M3544.002500 109.328~M3544.000800
    111.229 111.402 112.321~M3546.000600 114.306 114.311 114.323 114.324 114.412 114.413 206.204A 206.211 206.224 206.232A 206.320 206.329B 206.330A 206.331 206.332A 206.336
    206.420 206.424A 206.425A 208.205 208.222A 208.223 208.226A 208.231A 208.232 208.302 208.317 208.320 208.322 208.326A 208.421A 3345.307 3345.308 3345.309 3345.310
    3345.311 3345.317 3345.406 3345.424 4012.204 4012.403 713.211 713.214 713.226A 713.315 713.422 713.431 713.437"""
ART_HISTORY = """
    109.219~M3544.000200 109.220~M3544.002400 109.222~M3544.000300 109.301~M3544.000400 109.307~M3544.000500 109.308 109.316~M3544.002500 109.318~M3544.000700 109.325
    109.406~M3544.002800 109.412 109.416~M3544.001200 111.223B 111.227A 111.229 111.230 111.231~M3545.002100 111.232~M3545.001800 111.326 111.330 111.331 111.402 111.413
    111.414 112.206~M3546.000200 112.207~M3546.001300 112.210~M3546.000800 112.211~M3546.000900 112.301 112.310~M3546.001200 112.311~M3546.000300 112.320A
    112.321~M3546.000600 112.322A~M3546.000700 112.323~M3546.001000 112.324~M3546.001100 112.405~M3546.001400 112.433 114.203 114.204 114.213 114.214 114.216 114.308 114.318
    114.319 114.322 114.323 114.324 114.325 114.402 115.215A 115.303 115.309 115.313 115.317A 115.343 115.402 115.412 115.420A 206.224 206.226 206.228A 206.229A 206.307
    206.320 206.338 206.340 206.425A 208.207 208.210 208.226A 208.231A 208.302 208.318A 208.421A 4012.204 4012.303 4012.403 4012.421A 4012.422A 4012.530 713.303 713.315
    713.414A 713.420 713.421 713.426 713.427 M1249.000100 M1249.000200"""
CHIP = """
    300.214 3343.410 3343.412 400.307 409.307A 409.418C 4190.210 4190.307 4190.407 4190.408 4190.409 430.203A 430.217 430.306 430.309A 430.310 430.314 430.317 430.318 430.322
    430.326 430.328 430.329 430.414 430.417 430.421A 430.424B 430.435 430.452A 430.466 445.206 445.310 445.312 445.325 445.326 445.440 445.687B 445.695 884.301 M1419.001300
    M1419.001800 M1522.000900 M1522.001800 M2608.000200 M2608.001200 M2794.001400 M2794.001900 M2794.002600 M2794.002700 M2794.002900 M2794.004000 M2794.013600"""
CULTURE = """
    101.311A 101.317 102.317A 102.415A 104.406 107.327A 107.437A 108.413A 108.417 109.317~M3544.002600 109.325 113.365 113.463 115.309 115.402 116.435 200.113A 205.244A
    206.338 207.304 207.313 208.317 211.319 211.419A 211.420 212.317 216B.328A 216B.415 251.218 251.326 251.327 326.212 326.413 430.201A 430.211 500.405 600.220A 602.236
    611.2006A 6125.2202 650.2241 650.2242 650.4421~M3535.000400 701.308 701.433 M0000.028600 M1236.001100 M1236.001300 M1307.000700 M1310.001100 M1312.001800 M1312.002800
    M1399.000100 M1522.000600 M1766.000200 M3533.001300"""
JAPAN = "1003.321 212.313 216B.423 300.308 712.223 M1263.000100 M1265.000100"
# 연합전공 인공지능: 대학원 과목도 있다. 특강(920.703)은 학기마다 주제가 달라 뺐다
AI = """
    4190.308 430.322 4190.410 430.638 430.658 4190.426A 4190.307 430.318 4190.409 430.414 4190.414A 4190.406B 4190.427 430.201A M1522.000700 430.306 430.452A 430.457 430.461
    4190.416A 430.310 430.456 406.304 406.317 406.314 400.015 M2177.004900 326.313 326.314 326.411 326.412 326.415 M0000.000500 M1399.000100 108.413A 4190.569 4190.666 4190.678
    430.709A M0000.005300 493.601 493.606A M2681.000700 M1338.002100 251.435 251.331B M1338.001500 M1338.001600 208.231A 208.413A"""
INDUSTRIAL = """
    4190.101 M1522.000900 M1522.001800 4190.306 4190.407 4190.408 4190.426A M2794.002100 M2794.002700 M2794.002800 M2794.003300 M2794.004400 457.203 457.208 457.210A 457.301
    457.302 457.307 458.308 458.401 458.405 465.202 465.319 465.413 300.204 881.003 3341.348 3341.347 881.004 881.319 881.320 3341.201 881.008 3341.202 326.313 326.315
    326.416 251.209~M1338.004000 251.301 251.303 251.305 251.306 251.321 251.322 212.201 212.202"""
PSYCHOLOGY = """
    108.320 108.419 113.463 113.365 113.464 114.310 115.303 205.322C 206.211A 206.424A 211.417 211.225 211.313 209.219 209.325 251.327 251.303 4190.408 2071.301 326.214"""
ASIAN_HISTORY = """
    102.421 113.454 113.357 113.371 216A.308 100.171 1003.275 1003.276 M2753.000200 1003.373A 1003.212 1003.213 1003.231 1003.232 1003.432 1003.351"""
WESTERN_HISTORY = """
    116.218 116.219 216A.203 216A.204 216B.211 216B.221 100.149 212.203 208.210 208.318A 1061.301 712.231 1031.301"""
# 공과대학 학과들이 정한 경영대학 과목: 경영학원론, 중급회계1, 회계원리, 조직행위론(조직행동론), 조직구조론(조직이론), 재무관리, 인사관리, 마케팅관리, 국제경영, 현대경영이론
_BIZ = "251.101 251.205 251.209~M1338.004000 251.215~M1338.004100 251.301 251.303 251.321"

# ---------------------------------------------------------------- 학과의 규칙

# 아시아언어문명학부 네 전공의 번호. 네 전공이 함께 쓰는 과목(COMMON)은 어느 전공에나 제 과목이다
_TRACKS = {pid: tuple(c for c in shared_majors.OWN[name][1] if c not in shared_majors.COMMON["아시아언어문명학부"].split()) for pid, name in {
    "p-1bcbd6fe": "서아시아언어문명전공", "p-73756aa5": "동남아시아언어문명전공", "p-8af8eacd": "인도언어문명전공", "p-ef30f28f": "일본언어문명전공"}.items()}


def _asia(pid: str) -> dict:
    others = tuple(p for k, ps in _TRACKS.items() if k != pid for p in ps)
    return {
        "asia-elective-credit": {"name": "다른 학과 과목", "count": 3, "parts": [LISTED]},
        "asia-cross-track": {"name": "다른 세부전공 과목", "count": 2, "parts": [part(prefixes=others, claim=True)], "offered": (others, "2024-1")},
    }


_OTHER_MAJORS = ("500.165", "500.169", "500.170", "500.171", "500.173")  # 농업생명과학대학 공통 과목 가운데 다른 전공의 전공탐색 과목
_LIFE_CHEMISTRY = ("5191.", "M1678.", "519.00", "519.20", "519.30")  # 응용생명화학전공의 번호
_APPLIED_BIOLOGY = ("5192.", "M1677.", "M1679.", "519.25", "519.35")  # 응용생물학전공의 번호
_CALS = ("500.", "M2179.")  # 농업생명과학대학 공통 과목
_HUMANITIES = {"max": {"single": 15, "parallel": 12, "double": 12, "minor": 6}, "count": {"single": 5, "parallel": 4, "double": 4, "minor": 2}}
_GEO_TEACHING = ("M1861.000400", "M1861.000500", "M1861.000600", "M1861.000700")  # 지리교육과의 교직 과목: 지리교육론, 지리교재연구 및 지도법, 지리 논리 및 논술, 지리 평가방법론
_GEOGRAPHY = part(depts=("지리교육과",), out=_GEO_TEACHING)
_HISTORY = ("국사학과", "동양사학과", "서양사학과", "역사학부", "고고미술사학과")
# 역사교육과에 이름이 같은 과목이 있는 것: 한국고대사, 한국중세사, 한국근세사, 한국근대사, 한국현대사, 한국사회경제사, 서양중세사
_SAME_AS_EDU = ("109.219", "M3544.000200", "109.301", "M3544.000400", "109.220", "M3544.002400", "109.222", "M3544.000300", "109.416", "M3544.001200", "109.316", "M3544.002500",
                "112.322A", "M3546.000700")
_PHARMACY = {"pharm-major-elective": {"max": 12, "parts": [part(any=True)]}}
_INFO_CULTURE = ("2114.", "M1313.", "M1317.")  # 연합전공 정보문화학의 번호
# 음악대학의 전공선택은 '음악대학 전과목'. 주전공은 판의 accept_prefixes 로 모두 전공이고, 복수전공은 주전공에도 인정되는 과목이면 셋까지만(update244)
_MUSIC = part(prefixes=requirement_readings.MUSIC_CODES)
_MUSIC_DOUBLE = {"music-elective-scope": {"roles": ["double"], "parts": [_MUSIC]}}
_CONVERGENCE = {"sti-elective-cap": {"max": 9, "parts": [part(depts=("첨단융합학부",))]}}

# 졸업사정 카드의 전공선택 인정교과목. 머신러닝을 위한 기초 수학 및 프로그래밍 실습은 졸업학점으로도 인정하지 않는다(2025학번 카드. 2019학번 카드에는 없다)
_ELECTRICAL_COMMON = [{"name": "공과대학 공통 과목", "years": (2019, 2019), "parts": [part(prefixes=ENG_COMMON)]},
                      {"name": "공과대학 공통 과목", "years": (2020, 2026), "parts": [part(prefixes=ENG_COMMON, out=("M2177.005800",))]}]

OTHERS = "다른 학과 과목"  # 한 과정에 묶음이 둘일 때(공과대학 공통 과목, 대학원 과목 등) 시트에 보이는 이름

ACCEPTS: dict[str, dict[str, dict | list[dict]]] = {
    # 인문대학
    "p-9618364c": {"eng-elective-credit": {"parts": [part(depts=("영어교육과",))]}},
    "p-1d91d72d": {"fre-elective-credit": {"max": 6, "parts": [part(depts=("불어교육과",))]}},
    "p-db3fc74e": {"arch-other-dept": {**_HUMANITIES, "parts": [part(ARCHAEOLOGY)]}},
    "p-0ec7f3f7": {"arth-other-dept": {**_HUMANITIES, "parts": [part(ART_HISTORY)]}},
    "p-44f16156": {"kh22-elective": {"parts": [
        part(depts=("동양사학과", "서양사학과", "고고미술사학과"), prefixes=("M3545.", "M3546."), max=9, count=3), part(prefixes=("M3533.",), max=12, count=4)]}},
    # 함께 이수하는 다른 전공의 학과가 연 과목은 복수전공 학점에 들지 않는다
    "p-89f20073": {"ah22-elective": {"max": 9, "alone": ["double"], "parts": [
        part(ASIAN_HISTORY, depts=("국사학과", "서양사학과"), prefixes=("M3544.", "M3546.", "M3533."))]}},
    # 국사학과와 동양사학과 과목은 1과목 이상 들으라는 줄(단일전공)이 센다. 인정은 어느 역할이나 같다
    "p-3f49cad7": {
        "wh22-cross": {"name": "국사학과와 동양사학과 과목", "roles": SPD, "parts": [part(depts=("국사학과", "동양사학과"), prefixes=("M3544.", "M3545."))]},
        "wh22-elective": {"name": "그 밖의 학과 과목", "parts": [part("100.177 113.362", max=3), part(WESTERN_HISTORY)]}},
    **{pid: _asia(pid) for pid in _TRACKS},
    # 사회과학대학
    "p-26c40934": {"econ-recog": {"max": 12, "parts": [LISTED]}},
    "p-b13fbed6": {"socio-recog": {"max": 12, "letter": True, "parts": [LISTED]}},
    # 정보문화학 과목은 목록에 없는 것도 모두 인정한다. 단일전공 18학점, 다른 전공을 함께 이수하는 주전공 12학점까지. 그 밖의 과목은 12학점과 9학점까지
    "p-d3470527": {"comm-elective": {"max": {"single": 18, "parallel": 12, "double": 9}, "parts": [
        moved(*_INFO_CULTURE, prefixes=_INFO_CULTURE), {**LISTED, "max": {"single": 12, "parallel": 9, "double": 9}}]}},
    "p-03aa5ef6": {"psy-recog": {"roles": SPD, "max": 9, "letter": "2022-1", "parts": [
        part(PSYCHOLOGY), part("251.209~M1338.004000 M2171.001400 357.225", since="2023-1")]}},
    "p-259c8d96": {"geog-recog": [
        {"name": OTHERS, "years": (2019, 2022), "roles": SPD, "max": 9, "parts": [_GEOGRAPHY]}, {"name": OTHERS, "years": (2023, 2026), "roles": S, "max": 6, "parts": [_GEOGRAPHY]}]},
    "p-58032f4f": {"anth-recog": {"max": 9, "parts": [part(any=True)]}},
    "p-b148f5f4": {"sw-recog": {"max": 9, "parts": [part(depts=SOCIAL, since="2025-1")]}},
    # 자연과학대학
    "p-58922b29": {"math-elective": {"name": OTHERS, "max": 12, "parts": [part(depts=(*SCIENCE, "공과대학", *ENGINEERING))]}},
    "p-638ed6b5": {"stat-transfer": {"parts": [part(depts=("수리과학부", "컴퓨터공학부"), every=True)]}},
    "p-76162784": {"phys-elective": {"name": OTHERS, "roles": SPD, "max": 15, "parts": [part(depts=(*SCIENCE, "공과대학", *ENGINEERING))]}},
    "p-3b4ed39d": {"astro-elective": {"parts": [part(depts=("물리·천문학부", "수리과학부", "통계학과")), part(depts=(*SCIENCE, "공과대학", *ENGINEERING), max=15)]}},
    "p-38d77850": {"chem-elective": {"max": {"single": 15, "parallel": 6, "double": 6}, "letter": True, "parts": [part(depts=(*SCIENCE, *PHARMACY, "공과대학", *ENGINEERING))]}},
    "life-sciences": {"bio-elective": {"name": OTHERS, "max": 20, "parts": [part(depts=SCIENCE)]}},
    # 공과대학
    "p-18cd75ef": {"cse-elective-scope": {"max": 9, "parts": [part(prefixes=ENG_COMMON, out=("M2177.004300", "400.021"), claim=True)]}},
    # 내용이 같다고 학부가 정한 컴퓨터공학부 과목은 전기·정보공학부 과목을 들었으면 전공이 아니다(ece-overlap). 공통 과목은 9학점 밖에서 한도 없이 인정한다
    "p-121aa7bb": {"ece-major-total": _ELECTRICAL_COMMON, "ece-parallel": _ELECTRICAL_COMMON, "ece-elective-scope": {"name": OTHERS, "max": 9, "parts": [
        part(f"{_BIZ} 251.204A 251.332", max=3), part(depts=(*SCIENCE, *ENGINEERING), out=ENG_COMMON)], "twins": [
        ["M1522.000700", "430.201A"], ["M1522.000600", "430.211"], ["M1522.000900", "430.217", "430.329"], ["4190.307", "430.318"],
        ["4190.308", "430.322"], ["M1522.002100", "M2608.001200"], ["4190.411", "M2608.001200"], ["4190.409", "430.414"]]}},
    # 전공선택 가운데 4과목은 학부가 연 과목이어야 한다. 나머지가 이 한도다(3학점 과목 넷이면 2024학번부터 4학점, 그 앞은 7학점이라 과목 단위로 올렸다)
    "chem-bio-eng": {"cbe-elective-scope": [
        {"years": years, "parts": [part("458.501 458.502 458.503 M1587.000900 458.505"), part(codes, depts=(*SCIENCE, *ENGINEERING), max=most)]}
        for years, codes, most in (((2019, 2023), f"{_BIZ} 251.322", 9), ((2024, 2024), f"{_BIZ} 251.322", 6),
                                   ((2025, 2026), "251.204A 251.205 M1338.004000~251.209 M1338.004100~251.215 251.301 251.303 251.321 251.322 251.332", 6))]},
    "p-463194e6": {"mse-elective-scope": [
        {"years": (2019, 2019), "parts": [part(f"{_BIZ} 251.204A 251.322 251.332", depts=(*SCIENCE, *ENGINEERING))]},
        {"years": (2020, 2020), "max": 3, "parts": [part(prefixes=ENG_COMMON, claim=True)]},
        {"years": (2021, 2026), "max": 6, "parts": [part(prefixes=ENG_COMMON, claim=True)]}]},
    "p-c91f696e": {"naoe-elective-scope": [
        {"years": (2019, 2024), "max": 6, "parts": [part(prefixes=ENG_COMMON, claim=True)]},
        {"years": (2025, 2026), "max": {"single": 12, "parallel": 6}, "parts": [part(prefixes=ENG_COMMON, claim=True), part(depts=ENGINEERING)]}]},
    "p-49fa7eeb": {"ie-elective-scope": {"parts": [part(INDUSTRIAL, prefixes=ENG_COMMON, out=("400.015",))]}},
    "p-825e63cf": {"nuc-elective-scope": [
        {"years": (2019, 2024), "parts": [part(f"{_BIZ} 251.204A 251.322 251.332")]}, {"years": (2025, 2026), "parts": [part(f"{_BIZ} 251.322")]}]},
    # 농업생명과학대학
    "p-d65d42a1": {"ab-elective-scope": [
        {"years": (2019, 2023), "parts": [part(prefixes=(*_CALS, *_LIFE_CHEMISTRY), out=_OTHER_MAJORS)]},
        {"years": (2024, 2026), "max": 18, "parts": [part(prefixes=(*_CALS, *_LIFE_CHEMISTRY), out=_OTHER_MAJORS)]}]},
    "p-ff570a3c": {"alc-elective-scope": [
        {"years": (2019, 2022), "parts": [part(prefixes=_APPLIED_BIOLOGY)]}, {"years": (2023, 2026), "max": 18, "parts": [part(prefixes=(*_CALS, *_APPLIED_BIOLOGY))]}]},
    "p-ee20a5ca": {"ems-elective-scope": {"max": 3, "parts": [part(depts=(*AGRICULTURE, *SCIENCE, "공과대학", *ENGINEERING))]}},
    # 사범대학
    "p-2d920bdb": {"edu-fr-elective-credit": {"parts": [part("112.311~M3546.000300", depts=("불어불문학과",))]}},
    "p-d569f217": {"edu-his-elective-credit": [
        {"years": (2019, 2024), "count": 2, "parts": [part(depts=_HISTORY)]}, {"years": (2025, 2026), "count": 2, "parts": [part(depts=_HISTORY, out=_SAME_AS_EDU)]}]},
    # 약학대학, 첨단융합학부
    "p-11daf6a5": _PHARMACY, "p-e7ca2382": _PHARMACY,
    "p-085d9249": {"piano-double-total": {"parts": [_MUSIC]}},  # '그 외 음악대학 개설 10학점'
    **{pid: _MUSIC_DOUBLE for pid in ("p-13df6045", "p-3948b64e", "p-4ccd7012", "p-63dea661", "p-923b6f9e", "p-f3e53a1e", "p-f76a4a1c")},
    **{pid: _CONVERGENCE for pid in ("p-1643f5b3", "p-76b45405", "p-7fccc8d9", "p-8a8be90a", "p-c1c26b61")},
    # 연합전공, 연계전공
    "p-4d92ea73": {"aisc-total": {"max": 3, "count": 1, "parts": [part(CHIP)]}},
    "p-85768b17": {"isc-total": {"parts": [part(CULTURE, by_main=[6, 3])]}},
    "p-45680310": {"js-total": {"max": 6, "alone": True, "parts": [part(JAPAN)]}},
    # '비슷한 과목은 하나만 인정'(ai-similar)의 짝이 모두 인정 과목이다. 뒤의 것을 들었으면 앞의 것을 인정하지 않는다: 학점이 다르면 많은 쪽을 뒤에(논리설계 및 실험 4학점)
    "p-21e29be7": {"ai-total": {"count": 3, "parts": [part(AI)], "twins": [["430.322", "4190.308"], ["430.658", "4190.410"], ["430.318", "4190.307"], ["430.414", "4190.409"],
                                                                         ["M1522.000700", "430.201A"], ["430.461", "4190.416A"]]}},
}


# ---------------------------------------------------------------- 넣기

# 졸업 학점으로도 인정하지 않는 과목(update242). 과정 id → 줄 id → {years, codes, prefixes, depts, out}. 그 줄의 uncounted 가 되고, 앱은 이 과정의 요건에서 빼고 주전공이면
# 졸업 학점에서도 뺀다(web/js/requirements.js uncountedCourses). depts: 앞자리가 맞아도 이 학과가 연 과목만(E43 에는 조소과 과목도 있다)
# '1~2학년 때 수강한 대학원 과목'은 과목이 아니라 수강한 학년에 따르므로 여기 적지 않는다. 앱이 학년과 학기로 가린다(web/js/requirements.js earlyTerm, update274)
_GENERAL_PE = {"prefixes": ("051.", "E43.", "L0652."), "depts": ("체육교육과",)}
UNCOUNTED: dict[str, dict[str, dict | list[dict]]] = {
    "p-121aa7bb": {"ece-ge-phys": [{"years": (2020, 2026), "codes": "034.005~F33.103 034.006~F33.104 034.007~F33.105"}],
                   "ece-elective-scope": [{"years": (2020, 2026), "codes": "M2177.005800"}]},
    "p-58922b29": {"math-not-allowed": {"codes": "881.003 881.007 881.006 881.001 881.004 881.008 3341.001"}},
    "p-35c6807d": {"edu-pe-ge-pe-excluded": [{"years": (2019, 2020), **_GENERAL_PE, "out": ("051.001", "051.002")}, {"years": (2021, 2026), **_GENERAL_PE}]},
}

# 비슷한 과목을 모두 이수해도 몇 과목만 인정하는 묶음(update267). 과정 id → 줄 id → [과목 번호들 또는 (과목 번호들, 인정하는 과목 수)]. 그 줄의 similar 가 되고, 앱은 그보다 많이 들은 것을
# 이 과정의 줄에 계산하지 않고 로드맵에도 함께 넣지 않는다(web/js/requirements.js similarSets). 모두 그 과정의 과목인 묶음만 적는다: 한도를 두고 인정하는 다른 학과 과목이 들면 위 표의 twins 다
SIMILAR: dict[str, dict[str, list[str | tuple[str, int]]]] = {
    "p-35c6807d": {"edu-pe-theory-one": ["M1886.002300 M1886.002400"]},  # 스포츠심리학, 운동학습 및 제어
    "p-49fa7eeb": {"ie-double-total": ["406.434 400.015"], "ie-minor-total": ["406.434 400.015"]},  # 산업공학의 이해, 산업공학개론
    "p-46b9fb4b": {"fe-total": ["251.420 252.615"]},  # 파생금융상품론, 대신 수강해도 되는 파생금융상품론연구
    "p-4d92ea73": {"aisc-similar": ["430.211 M1522.000600", "430.201A M1522.000700", "445.411 458.502", "M2608.001300 M2608.002900", "3343.402A M1409.002800"]},
    "p-5f19ca61": {"tm-dup": [("200.105 200.106 M2171.001900", 2), "M1338.003000 406.310", "251.207A 406.315"]},
}

# 체육 영역의 과목 가운데 그 줄에 인정하지 않는 것(update280). 앱은 영역을 번호 앞자리로 보므로 뺄 과목을 번호로 적는다(extra.not_counted. 나간 앱도 읽는다).
# - 실기만 인정하는 줄(PRACTICE): 이론 과목 넷을 뺀다. 편람의 수업형태가 이론이고 실습 시간이 없다. 나머지 체육 과목은 모두 실기다
# - 체육만 보는 줄: 번호는 E43. 이지만 조소과가 여는 과목을 뺀다. '예술과 체육' 영역의 과목이라 예술도 보는 줄(E41., E42.)에는 그대로 인정된다
SPORTS, FINE_ARTS = {"051.", "E43.", "L0652."}, {"E41.", "E42."}
SPORTS_THEORY = "E43.101~051.029 E43.116~051.031 E43.117~051.030 E43.130~051.033"  # 건강과 삶, 운동과 건강, 운동과 영양, 현대사회와 스포츠
NOT_SPORTS = "E43.132"  # 손으로 이해하는 물질과 형상
PRACTICE: dict[str, tuple[str, ...]] = {"p-dc24e59c": ("biz-ge-pe", "biz-ge-pe-old"), "p-a346f2bb": ("dent-ge-free-2", "dent-ge-elective"), "p-5881562d": ("premed-arts",)}

# 3학년부터 수강한 대학원 과목을 번호 없이 전공선택으로 인정하는 학과(update274). 과정 id → 줄 id → {depts 나 prefixes, levels(인정하는 이수과정. 없으면 모두), max, roles}. 그 줄의 graduate 가 되고, 앱은 학생이 졸업 학점에 넣기로 한 것만
# 전공에 계산한다(web/js/requirements.js acceptRules). accept 의 parts 로 적으면 나간 앱이 모르는 값을 무시하고 학과의 모든 과목으로 읽는다. 번호를 적은 대학원 과목은 그 줄의 과목 목록에 있다
_SCIENCE_GRADUATE = (*SCIENCE[1:], "과학학과", "뇌인지과학과", "협동과정 계산과학전공", "협동과정 과학사 및 과학철학전공", "협동과정 뇌과학전공", "협동과정 생물정보학전공", "협동과정 유전공학전공",
                     "협동과정 정보보호전공", "협동과정생물물리및화학생물학전공")
GRADUATE: dict[str, dict[str, dict]] = {
    "life-sciences": {"bio-elective": {"depts": _SCIENCE_GRADUATE, "max": 6}},  # '자연과학대학 개설 대학원 과목 이수시 6학점까지만'
    "p-76162784": {"phys-elective": {"prefixes": ("3342.", "M1419."), "levels": ("석사", "석박사통합"), "roles": SPD}},  # 물리·천문학부가 연 것 가운데 물리학전공의 번호(천문학전공은 3345., M1420.). '석사 및 석·박사 교과목'이라 박사 과목은 빠진다. 한도가 없다
    "p-58922b29": {"math-elective": {"depts": ("수리과학부",)}},
    "p-259c8d96": {"geog-recog": {"depts": ("지리학과",), "max": 6}},
}

RENAME = {"since": "from", "out": "not"}  # 파이썬 말이라 다르게 적은 키


def _course(one: str, hist: dict) -> dict | None:
    """'번호~대체번호' → {code, name, credits, alt_codes?}. 이름과 학점은 가장 가까운 편람의 것. 편람에 없으면 None"""
    code, *alts = one.split("~")
    if any(c not in hist for c in (code, *alts)):
        return None
    name, credits, _ = hist[code]
    return {"code": code, "name": name, "credits": int(credits) if float(credits).is_integer() else credits, **({"alt_codes": alts} if alts else {})}


def _part(p: dict, left: list[dict], hist: dict, where: str) -> dict:
    """표의 한 부분 → 자료의 꼴. left: 그 줄에서 아직 옮기지 않은 과목(옮긴 것은 뺀다)"""
    out = {}
    if "moved" in p:
        out["courses"] = [c for c in left if not p["moved"] or c["code"].startswith(p["moved"])]
        left[:] = [c for c in left if c not in out["courses"]]
        if not out["courses"]:
            findings.MISSED.append(f"{where}: 줄에 옮길 과목이 없다")
    if p.get("codes"):
        got = {one: _course(one, hist) for one in p["codes"].split()}
        findings.MISSED.extend(f"{where}: 편람에 없는 번호 {one}" for one, c in got.items() if c is None)
        out["courses"] = [c for c in got.values() if c]
    for k, x in p.items():
        if k not in ("moved", "codes"):
            out[RENAME.get(k, k)] = list(x) if isinstance(x, tuple) else x
    return out


def _slim(c: dict) -> dict:
    """규칙으로 옮기는 과목은 앱이 쓰는 칸만"""
    return {k: c[k] for k in ("code", "name", "credits", "alt_codes") if c.get(k) is not None}


def apply(prog: dict, hist: dict) -> int:
    """과정의 줄에 인정 규칙을 단다. 단 줄 수(판마다)"""
    n = 0
    for rid, specs in (ACCEPTS.get(prog["id"]) or {}).items():
        specs = specs if isinstance(specs, list) else [specs]
        used, where = set(), f"{prog.get('program')} {prog['id']} 인정 규칙 {rid}"
        for v in prog.get("versions") or []:
            lo, hi = v["entry_years"]
            for r in [x for x in v.get("requirements") or [] if x["id"] == rid]:
                i = next((i for i, s in enumerate(specs) if (s.get("years") or ALL)[0] <= lo and hi <= (s.get("years") or ALL)[1]), None)
                if i is None:
                    findings.MISSED.append(f"{where}: {lo}~{hi} 판에 맞는 규칙이 없다")
                    continue
                s, left = specs[i], list(r.get("courses") or [])
                had = len(left)
                parts = [_part(p, left, hist, where) for p in s["parts"]]
                for p in parts:
                    if "courses" in p:
                        p["courses"] = [_slim(c) for c in p["courses"] if c.get("name")]  # 이름이 없는 번호는 2019학년도부터 편람에 없던 것이다
                r["accept"] = {**{k: s[k] for k in ("name", "roles", "max", "count", "letter", "alone", "twins") if k in s}, "parts": parts}
                if len(left) != had:
                    r["courses"] = left
                if s.get("offered"):
                    prefixes, since = s["offered"]
                    r["courses"] = [_course(c, hist) for c in sorted(hist) if c.startswith(prefixes) and hist[c][2] >= since]
                used.add(i)
                n += 1
            if any(r.get("accept") for r in v.get("requirements") or []):
                for r in v["requirements"]:  # 이제 세므로 '학과 승인이 필요해 세지 않았어요'가 틀린 말이 된다
                    if (r.get("sum") or {}).get("note") == WHOLE_NOTE:
                        r["sum"].pop("note")
        findings.MISSED.extend(f"{where}: {s.get('years') or '모든 학번'} 규칙이 맞는 줄이 없다" for i, s in enumerate(specs) if i not in used)
    return n


def uncount(prog: dict, hist: dict) -> int:
    """졸업 학점으로도 인정하지 않는 과목을 그 줄에(UNCOUNTED). 단 줄 수(판마다)"""
    n = 0
    for rid, specs in (UNCOUNTED.get(prog["id"]) or {}).items():
        where = f"{prog.get('program')} {prog['id']} 졸업 학점으로도 인정하지 않는 과목 {rid}"
        for s in specs if isinstance(specs, list) else [specs]:
            first, last = s.get("years") or ALL
            rows = [r for v in prog.get("versions") or [] if first <= v["entry_years"][0] and v["entry_years"][1] <= last for r in v.get("requirements") or [] if r["id"] == rid]
            if not rows:
                findings.MISSED.append(f"{where}: {first}~{last} 에 맞는 줄이 없다")
            for r in rows:
                r["uncounted"] = {k: [_slim(c) for c in x] if k == "courses" else x for k, x in _part({k: x for k, x in s.items() if k != "years"}, [], hist, where).items()}
                n += 1
    return n


def alike(prog: dict, hist: dict) -> int:
    """비슷한 과목 가운데 몇 과목만 인정하는 묶음을 그 줄에(SIMILAR). 단 줄 수(판마다)"""
    n = 0
    for rid, sets in (SIMILAR.get(prog["id"]) or {}).items():
        where = f"{prog.get('program')} {prog['id']} 비슷한 과목 {rid}"
        similar = [{"codes": x.split()} if isinstance(x, str) else {"codes": x[0].split(), "most": x[1]} for x in sets]
        findings.MISSED.extend(f"{where}: 편람에 없는 번호 {c}" for s in similar for c in s["codes"] if c not in hist)
        rows = [r for v in prog.get("versions") or [] for r in v.get("requirements") or [] if r["id"] == rid]
        if not rows:
            findings.MISSED.append(f"{where}: 맞는 줄이 없다")
        for r in rows:
            r["similar"] = [{**s, "codes": list(s["codes"])} for s in similar]
            n += 1
    return n


def sports(prog: dict, hist: dict) -> int:
    """체육 분야가 있는 줄에 인정하지 않는 과목을 적는다(PRACTICE, NOT_SPORTS). 적은 줄 수(판마다)"""
    n, left, where = 0, set(PRACTICE.get(prog["id"]) or ()), f"{prog.get('program')} {prog['id']} 체육"
    for r in [r for v in prog.get("versions") or [] for r in v.get("requirements") or []]:
        extra = r.get("extra") or {}
        areas = {p for g in extra.get("groups") or [] for p in g.get("prefixes") or ()}
        if not areas & SPORTS:
            continue
        out = SPORTS_THEORY.split() if r["id"] in (PRACTICE.get(prog["id"]) or ()) else []
        out += [NOT_SPORTS] if "E43." in areas and not areas & FINE_ARTS else []
        left.discard(r["id"])
        if not out:
            continue
        got = {one: _course(one, hist) for one in out}
        findings.MISSED.extend(f"{where} {r['id']}: 편람에 없는 번호 {one}" for one, c in got.items() if c is None)
        have = {c["code"] for c in extra.get("not_counted") or []}
        extra["not_counted"] = [*(extra.get("not_counted") or []), *(c for c in got.values() if c and c["code"] not in have)]
        n += 1
    findings.MISSED.extend(f"{where} {rid}: 체육 분야가 있는 줄이 없다" for rid in sorted(left))
    return n


def graduate(prog: dict) -> int:
    """번호 없이 전공선택으로 인정하는 대학원 과목의 범위를 그 줄에(GRADUATE). 단 줄 수(판마다)"""
    n = 0
    for rid, spec in (GRADUATE.get(prog["id"]) or {}).items():
        rows = [r for v in prog.get("versions") or [] for r in v.get("requirements") or [] if r["id"] == rid]
        if not rows:
            findings.MISSED.append(f"{prog.get('program')} {prog['id']} 대학원 과목 {rid}: 맞는 줄이 없다")
        for r in rows:
            r["graduate"] = {k: list(x) if isinstance(x, (list, tuple)) else x for k, x in spec.items()}
            n += 1
    return n
