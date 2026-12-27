"""학과가 스누지니에 올린 그 학년도의 졸업이수규정 글을 사람이 읽고 맞춘 요건 줄(update235). requirements_import.py 가 스누지니 반영(snugenie.apply) 뒤, official_credits 앞에 부른다.

snugenie.py 는 전필 목록과 학점처럼 꼴이 정해진 것만 스스로 맞춰 본다. 문장으로 적힌 것(졸업논문, 답사, 어학 성적, 몇 과목 중 몇 과목)은 사람이 읽고 여기에 적는다.
글은 레포에 넣지 않으므로(법무 11/17) 그 글에 있어야 하는 말만 정규식으로 적고, 자료를 가져올 때마다 2019~2026학년도 글과 다시 맞춘다. 말이 없으면 그 학번은 '확인'이 되지 않는다.
READINGS: 과정 id → {
  rows, new, drop, split, asked, ask, changes: requirement_findings.FINDINGS 와 같다. 먼저 넣는다. 새 줄과 고친 줄은 '부분'으로 적고 아래 says 로 확인한다
  says: 줄 id → 그 학년도 글에 있어야 하는 말(정규식). 여러 개면 모두 있어야 한다. 판의 학번마다 맞는 줄이 다르면 판을 나눈다.
        ('…', KEEPS)이면 끝나는 때가 없는 내규라, 글이 아직 없는 뒤 학번에도 이어진다고 본다.
        ('…', Since(2019))이면 그 글이 '2019학번부터 적용'이라고 적은 것이라, 그 말이 앞 학년도 글에 없어도 그 학번부터 확인된다
  book: 전공필수 줄 id → 학번들. 그 해 편람에서 줄의 과목이 모두 전공필수로 열렸다(아니면 멈춘다: 편람이나 줄이 바뀐 것이다). 스누지니 전필 목록이 빈 학번을 확인하는 데 쓴다
}
과목 인정 범위와 한도처럼 채울 것이 없는 줄은 type 을 rule(규칙 설명)로 적는다. 거기 적은 과목(courses)은 앱이 전공 학점으로 센다(requirements.js isMajorCourse).
학년도는 입학(진입) 학년도로 읽는다(snugenie.py). 표준 라이브러리만.
"""

from __future__ import annotations

import copy
import re

import requirement_findings as findings
import snugenie

SPLIT_WHY = "확인된 요건이 학번마다 달라 나눔(update235)"
KEEPS = "이어짐"


class Since(int):
    """그 글이 적은 적용 학번의 시작"""


LO, HI = snugenie.LO, snugenie.HI
BOOK = {"title": "서울대학교 수강편람", "locator": "2025-1·2025-2·2026-1·2026-2 학기, 교과구분·학점", "accessed": "2026-11-12", "repo": "data/history/"}

row = findings.row


def after(id_: str, new: dict, years: tuple = findings.ALL, *sources: dict) -> dict:
    """원래 있던 id_ 줄 뒤에 넣는 새 줄(requirement_rules.NEW_ROWS 의 꼴). 한 줄 뒤에 여럿이면 적은 차례대로.
    출처를 적으면 그 자료로 확인한 줄이고, 없으면 says 로 맞춰 본 글이 출처가 된다"""
    return {"after": id_, "years": years, "sources": sources, "row": {**new, "status": "확인" if sources else "부분"}}


# ---------------------------------------------------------------- 인문대학

ENGLISH = {
    "says": {
        "eng-ling": r"\*어학\(3학점\): ?(영어 말소리의 이해|영어음성학), ?영어와 사회, ?영어담화분석, ?코퍼스 ?영어학, ?고급영문법, ?(영어문장구조의 이해, ?영어의미의 이해, ?영어습득의 이해|영어통사론, ?영어의미론, ?응용영어학특강), "
                    r"?영어발달사, ?영어학특강 중 1과목 이상",
        "eng-tepsw": r"TEPS-Writi\w+ 특별시험 응시, ?71점 미만시 <대학영어2: ?글쓰기> 또는 <고급영어: ?학술작문>을 이수하여 B0이상",
        "eng-thesis": r"졸업논문 작성 및 합격",
        "eng-elective-credit": r"미국사\(112\.206\) ?영국사\(112\.207\).{0,60}영어교육학과 : 전 교과목\(단, 영미어문교육의 기초\(700\.111\)는 제외\)",
    },
    "rows": {
        "eng-ling": {"text": "어학 1과목 3학점: 아래 과목 중 1과목"},
        "eng-elective-credit": {"type": "rule", "text": "전공선택 인정 과목: 미국사, 영국사, 그리고 영어교육과의 모든 전공 과목(영미어문교육의 기초 700.111은 제외)",
                                "courses": findings.courses("112.206 미국사 3; 112.207 영국사 3")},
    },
}

# 전공필수는 듣는 때로 갈린다: 2026학년도 글에 '2025학년도 2학기 이전 수강 시'와 '2026학년도 1학기' 과목이 나란히 있다
FRENCH = {
    "rows": {
        "fre-core-2024": {"text": "전공필수 3과목 9학점. 2025학년도까지는 프랑스어문법과 작문, 프랑스문학개론 1, 프랑스어학개론 2를, 2026학년도부터는 프랑스어의 구조와 의미, 프랑스텍스트분석 입문, 프랑스텍스트분석 심화를 수강",
                          "more": findings.courses("M1239.000900 프랑스어의 구조와 의미 3; M1239.001000 프랑스텍스트분석 입문 3; M1239.001300 프랑스텍스트분석 심화 3"),
                          "sources": (findings._genie(2026),)},
        "fre-thesis": [{"years": (2019, 2023), "text": "졸업논문: 졸업을 신청한 뒤 논문 주제와 지도교수를 정하고, 졸업하기 전에 졸업논문 발표회에서 발표"},
                       {"text": "졸업논문: 졸업논문 발표회에서 발표하고, 지도교수가 승인한 최종본을 제출. 발표회는 4월(1학기)과 10월(2학기)에 열리고, 5학기 이상 수료해야 발표할 수 있음"}],
        "fre-elective-credit": {"type": "rule", "text": "전공선택 인정 과목: 불어교육과의 모든 전공 과목(합해서 6학점까지)"},
    },
    "new": [
        after("fre-thesis", row("fre-foreign-major", "major_choose", "single parallel double", "외국어 진행 강좌인 전공 1과목: 시청각프랑스어연습이나 고급프랑스어회화(2025학년도까지), 프랑스어 연습 1이나 프랑스어 연습 2(2026학년도부터)",
                                "M1239.000800 프랑스어 연습 1 3; M1239.001100 프랑스어 연습 2 3; 104.219B 시청각프랑스어연습 3; 104.418A 고급프랑스어회화 3", 1, 3)),
        after("fre-thesis", row("fre-lang-test", "other", "single parallel double", "프랑스어 자격: SNULT 프랑스어 60점 이상 또는 DELF B1 이상(2019학번부터)"), findings.ALL, findings.FRE_MAJOR, findings._genie(2026)),
    ],
    "says": {
        "fre-core-2024": r"전공필수교과목 이수 : .{0,80}프랑스어문법과 작문.{0,40}프랑스문학개론 1.{0,40}프랑스어학개론 2",
        "fre-elective-credit": r"불어교육과 개설 전공교과목은 .{0,40}통산 6학점까지만 전공 ?선택",
        "fre-foreign-major": r"외국어진행강의 세 과목 이수\(이 가운데 최소 한 과목은 불어불문학과 전공교과목\(시청각프랑스어연습, 고급프랑스어회화\)이어야 함\)",
        "fre-thesis": r"졸업논문 발표회에서 발표한 후 지도교수가 승인한 최종본|졸업 전 졸업논문발표회를 갖는다",
        "fre-lang-test": r"외국어능력시험 선택 응시 후 \(19학번부터\) - SNULT 프랑스어 60점 이상 취득 - DELF B1 이상",
    },
}

PHILOSOPHY = {
    "rows": {"phil-elective-credit": {"type": "rule", "text": f"전공선택으로 인정되는 다른 학과 과목. {findings.NO_CAP}", "courses": findings.courses(
                 "102.421 시경·초사 3; 108.311 의미론 3; 108.413A 컴퓨터언어학 3; M3544.000700 한국근세사상사 3; M3544.002800 한국중세사상사 3; M3544.000100 한국사를 이끈 사상가들 3; "
                 "M3545.002100 전통중국의 사상과 종교 3; 114.319 한국유교 3; 114.323 한국불교 3; M1262.001500 영미미학특강 3; M1262.001300 독일미학특강 3; M1262.001400 동양미학특강 3; "
                 "M3659.000200 시장과 윤리 3; M3659.000300 정치·경제·철학을 위한 경제적 분석 3")},
             "phil-thesis": {"text": "졸업논문: 지도교수를 정해 논문을 제출하고 발표"},
             "phil-double": {"min_count": 3, "min_credits": 39, "text": "복수전공 39학점 이상(전공필수 3과목 9학점 포함)"}},
    "says": {
        "phil-double": [r"전공필수학점 9학점\(기호논리학, 윤리학, 한국철학사\)", r"복수전공-39학점"],
        "phil-thesis": r"졸업논문 지도교수를 선정하고 논문을 제출하고 발표해야 함",
    },
}

LINGUISTICS = {
    "rows": {"ling-other-dept": {"type": "rule"},
             "ling-thesis": {"text": "졸업논문: 졸업을 신청하는 학기의 3주 차까지 지도교수를 정하고, 12주 차까지 논문을 제출해 13주 차에 발표한 뒤 지도교수의 승인을 받아야 함"}},
    "says": {
        "ling-thesis": (r"학사학위논문을 제출하여 승인을 받아야만 졸업할 수 있다", r"12주차까지 학과사무실에 제출하고, 13주차에는 졸업논문 발표회", KEEPS),
        "ling-other-dept": (r"전체 6학점 이하", r"타과 개설 교과목을 언어학과 전공과목으로 인정받고자 하는 경우에는 3학점 이내", KEEPS),
    },
}

RELIGION = {"says": {"rel-thesis": r"졸업 ?논문 발표 : 주전공, 복수전공"}}

AESTHETICS = {"says": {"aes-thesis": r"졸업논문: 졸업논문지도수업 수강 및 졸업논문 제출"}}

_RUS_NEW = "106.240 기초러시아어회화 3; M1242.001600 중급러시아어회화 3; M1242.000600 고급 러시아어 3"
RUSSIAN = {  # 세 과목을 모두 듣는 줄로 읽혔다. 3과목은 인문대학 줄(hum-foreign-taught)과 복수전공 줄이 센다
    "split": (2026,),
    "rows": {
        "rus-foreign-taught": [
            {"years": (2026, 2026), "type": "major_choose", "min_count": 1, "min_credits": 3, "name": "러시아어 회화", "courses": findings.courses(_RUS_NEW), "status": "부분",
             "text": "외국어 진행 강좌 3과목 가운데 1과목은 기초러시아어회화, 중급러시아어회화, 고급 러시아어 중 하나"},
            {"type": "major_choose", "min_count": 1, "min_credits": 3, "name": "러시아어 회화", "status": "부분",
             "courses": findings.courses(_RUS_NEW + "; 106.322B 맥락 속의 러시아어 3; 106.323B 러시아어발음 및 회화연습 3"),
             "text": "외국어 진행 강좌 3과목 가운데 1과목은 기초러시아어회화, 맥락 속의 러시아어, 러시아어발음 및 회화연습 중 하나. 2026학년도부터는 중급러시아어회화나 고급 러시아어로도 채울 수 있음. 러시아어권 재외국민은 해당 없음"},
        ],
    },
    "says": {"rus-foreign-taught": r"외국어 진행 강의 ?: ?3과목 이상 수강 ?\(\*기초러시아어회화, ?(맥락속의 러시아어, ?러시아어 발음과 회화연습 중 1과목|중급러시아어회화, ?고급러시아어 중 1과목)"},
}

CHINESE = {"says": {"chn-core": r"전공필수 3과목 한문 강독, 중국문학사, 고급중국어 포함"}}


def _history(own: str, prefix: str, others: dict[str, str]) -> list[dict]:
    """역사학부의 과목군 요건. 공통과목군 4과목은 같고, 제 전공과목군은 심화전공 9, 주전공과 복수전공 4, 부전공 3과목이다.
    나머지 1과목은 제 전공이 아닌 과목군에서 듣는다: 제 전공이 아닌 과목군을 모두 더한 수로 센다(심화 4+3+3+1, 주전공과 복수전공 4+2+2+1)"""
    base, more = {"공통과목군": "M3533."}, [*others.items()]
    names = [*others]

    def one(id_: str, roles: str, text: str, mine: int, other: int, count: int) -> dict:
        groups = [{"name": "공통과목군", "from": "M3533.", "min_count": 4}, {"name": f"{own} 전공과목군", "from": prefix, "min_count": mine}]
        if other:
            groups += [{"name": f"{n} 전공과목군", "from": p, "min_count": other} for n, p in more]
            groups.append({"name": f"{own}이 아닌 과목군", "prefixes": [*base.values(), *others.values()], "min_count": 5 + 2 * other, "also": True})
        return row(id_, "distribution", roles, text, count=count, credits=3 * count, extra={"groups": groups})

    return [
        after("hist-thesis", one("hist-groups-single", "single", f"과목군별 이수(심화전공): 공통과목군 4과목, {own} 전공과목군 9과목, {names[0]} 전공과목군 3과목, {names[1]} 전공과목군 3과목, "
                                 f"{own}이 아닌 과목군에서 1과목 더", 9, 3, 20), (2023, 2026)),
        after("hist-thesis", one("hist-groups", "parallel double", f"과목군별 이수: 공통과목군 4과목, {own} 전공과목군 4과목, {names[0]} 전공과목군 2과목, {names[1]} 전공과목군 2과목, "
                                        f"{own}이 아닌 과목군에서 1과목 더", 4, 2, 13), (2023, 2026)),
        after("hist-thesis", one("hist-groups-minor", "minor", f"과목군별 이수(부전공): 공통과목군 4과목, {own} 전공과목군 3과목", 3, 0, 7), (2023, 2026)),
    ]


HISTORY_TRIP = {"applies_to": ["single", "parallel", "double"]}  # 학과 글은 심화전공, 주전공, 복수전공만 적었다(부전공은 없음)

KOREAN_HISTORY = {
    "rows": {"hist-fieldtrip": HISTORY_TRIP},
    "new": _history("한국사학", "M3544.", {"동양사학": "M3545.", "서양사학": "M3546."})[:2],  # 부전공의 과목군은 한국사학전공 글에 없다
    "says": {
        "hist-fieldtrip": r"역사학부 답사에 2번 이상 참가하여야 함",
        "hist-groups-single": r"단일심화전공 선택 시 역사학부 공통 전공교과목 12학점, 한국사학전공 전공교과목 27학점, 동양사학전공 전공교과목 9학점, 서양사학전공 전공교과목 9학점, .{0,40}3학점 포함 전공학점 60학점",
        "hist-groups": r"역사학부 공통 전공교과목 12학점, 한국사학전공 전공교과목 12학점, 동양사학전공 전공교과목 6학점, 서양사학전공 전공교과목 6학점, .{0,40}3학점 포함 전공학점 39학점",
    },
}

_OWN_GROUPS = r"공통과목군 중 4과목 ?\(12학점\) .{{0,3}}{own} 전공과목군 중 {n}과목 ?\({cr}학점\)"

ASIAN_HISTORY = {
    "rows": {"hist-fieldtrip": HISTORY_TRIP},
    "new": _history("동양사학", "M3545.", {"한국사학": "M3544.", "서양사학": "M3546."}),
    "says": {
        "hist-fieldtrip": [r"역사학부 답사에 2번 참가하여야 한다", r"역사학부 답사 4회 참가 의무"],
        "hist-groups-single": _OWN_GROUPS.format(own="동양사학", n=9, cr=27),
        "hist-groups": _OWN_GROUPS.format(own="동양사학", n=4, cr=12),
        "hist-groups-minor": r"공통과목군 중 4과목\(12학점\) ?.{0,3}동양사학 전공과목군 중 3과목\(9학점\)",
    },
}

WESTERN_HISTORY = {
    "rows": {"hist-fieldtrip": HISTORY_TRIP,
             "wh-recognized": {"type": "rule", "courses": findings.courses("1061.301 노문사적강독 3; M132.000900 글로벌 냉전의 이해 3; 206.416A 문화와 역사 3; 212.203 경제사 3; 100.160 미술사와 시각문화 3")}},
    "new": _history("서양사학", "M3546.", {"한국사학": "M3544.", "동양사학": "M3545."}),
    "says": {
        "hist-fieldtrip": r"역사학부 답사에 2번 이상 참(여해야|가하여야) 함",
        "wh-recognized": r"서양사학 전공과목군으로 인정받을 수 있다.{0,60}노문사적강독.{0,60}글로벌 냉전의 이해.{0,80}문화와 역사.{0,60}경제사.{0,60}미술사와 시각문화",
        "hist-groups-single": _OWN_GROUPS.format(own="서양사학", n=9, cr=27),
        "hist-groups": _OWN_GROUPS.format(own="서양사학", n=4, cr=12),
        "hist-groups-minor": r"공통과목군 중 4과목 ?\(12학점\) - 서양사학 전공과목군 3과목 ?\(9학점\)",
    },
}

_ASIA_CAP = r"외부학점\(국내외 타대학, 타과부 개설 교과목\) 총계 주·복전 13학점까지, 부전 10학점까지 인정"
_ASIA_LIST = r"전공선택 인정교과목 \[학사과정\] - {n}과목\(이 중 3과목 이내로만 전공인정\)"
_JAPAN = ("M1265.000100 일본의 미술 3; M3545.002400 개관일본사 3; M3545.000700 일본사특강 3 ~ M1249.000200; M3545.000800 일본고중세사 3 ~ 111.227A; M3545.000500 일본근현대사1 3 ~ 111.326; "
          "M3545.000600 일본근현대사2 3 ~ 111.415; M3563.000100 동아시아비교문학론 3; M3563.000500 동아시아비교인문학특강 3; 108.416 일본어의구조 3; 114.325 일본종교 3; 205.345A 일본과 동아시아 3; "
          "216B.341 일본과 국제관계 3; 206.219B 일본문화의 이해 3; M3236.000100 일본학 입문 3; 216A.207 일본정치론 3")


_ASIA_RULE = findings._doc("아시아언어문명학부, 외국어 및 주이수 언어 이수에 대한 내규(2020-09-23 개정)", "https://asia.snu.ac.kr/%ed%95%99%eb%b6%80%ea%b7%9c%ec%a0%95/?mod=document&uid=70",
                           "제1조(2015학번부터)와 첨부 '주이수언어 이수규정 인정 교과목목록'", "2026-11-12")


def _main_lang(text: str, extra: dict) -> dict:
    """주이수 언어 3과목. 첨부 목록의 '필수포함 대상' 과목은 일본어 말고는 어느 언어든 세 과목을 들으면 저절로 들어간다"""
    return {"asia-main-lang": {"status": "확인", "note": None, "name": "주이수 언어", "min_count": 3, "min_credits": None, "text": f"주이수 언어: {text}",
                               "extra": extra, "sources": (_ASIA_RULE,)}}


def _languages(**lists: str) -> dict:
    names = [n.replace("_", "-") for n in lists]
    return _main_lang(f"{', '.join(names)} 중 한 언어로 3과목 이상(교양과 전공 합산)", {"groups": [{"name": n, "courses": findings.courses(cs)} for n, cs in zip(names, lists.values())], "min_in_one_group": 3})


_JAPANESE = "F29.118 고급일본어 1 3 ~ 032.065; F29.119 고급일본어 2 3 ~ 032.066; 1003.272 집중일본어 2 3"
_JAPANESE_ROW = _main_lang("일본어 3과목 이상(교양과 전공 합산). 고급일본어 1, 고급일본어 2, 집중일본어 2 중 1과목 이상을 포함해야 함", {"groups": [
    {"name": "일본어", "min_count": 3, "courses": findings.courses(_JAPANESE + "; 1003.271 집중일본어 1 3; 1003.275 일본문헌강독 1 3; 1003.276 일본문헌강독 2 3; 1003.474 일본문헌 번역연습 3")},
    {"name": "고급일본어, 집중일본어", "min_count": 1, "also": True, "courses": findings.courses(_JAPANESE)}]})
_SOUTHEAST_ROW = _languages(
    말레이_인도네시아어="F29.107 말레이-인도네시아어 1 3 ~ 032.071; F29.108 말레이-인도네시아어 2 3 ~ 032.072; 1003.353 말레이-인도네시아어 강독 1 3; 1003.354 말레이-인도네시아어 강독 2 3",
    베트남어="F29.110 베트남어 1 3 ~ 032.075; F29.111 베트남어 2 3 ~ 032.076; 1003.454 베트남어 강독 1 3; 1003.455 베트남어 강독 2 3",
    타이어="1003.255 집중 타이어 1 3; 1003.256 집중 타이어 2 3; M2751.000200 타이어 강독 3")
_INDIA_ROW = _languages(
    산스크리트어="F29.105 산스크리트어 1 3 ~ 032.063; F29.106 산스크리트어 2 3 ~ 032.064; 1003.411 산스크리트어강독 1 3; 1003.412 산스크리트어강독 2 3",
    힌디어="F29.126 힌디어 1 3 ~ 032.069; F29.127 힌디어 2 3 ~ 032.070; 1003.315 힌디어강독 3")
_WEST_ROW = _languages(
    아랍어="F29.114 아랍어 1 3 ~ 032.067; F29.115 아랍어 2 3 ~ 032.068; M2169.007700 중급 아랍어 1 3; M2752.001400 중급 아랍어 2 3; M2752.000600 고급 아랍어 1 3; M2752.000700 고급 아랍어 2 3",
    페르시아어="1003.234 집중페르시아어 1 3; 1003.235 집중페르시아어 2 3; 1003.433 페르시아어강독 1 3; 1003.434 페르시아어강독 2 3",
    터키어="F29.120 터키어 1 3 ~ 032.073; F29.121 터키어 2 3 ~ 032.074; M2752.001500 중급 터키어 1 3; M2752.001600 중급 터키어 2 3; M2752.000800 고급 터키어 1 3; M2752.000900 고급 터키어 2 3")


def _asia(count: int, **rows) -> dict:
    rows = {"asia-external-cap": {"type": "rule"}, "asia-elective-credit": {"type": "rule", "also": ("minor",)}, **rows}  # 글 첫머리에 '2019학번부터 적용 기준'
    return {"rows": rows, "says": {"asia-external-cap": (_ASIA_CAP, Since(2019)), "asia-elective-credit": (_ASIA_LIST.format(n=count), Since(2019))}}


# 학과 홈페이지의 지금 글도 스누지니의 2019~2024학년도 글과 같다(부전공 24학점). 본부 교과과정 해설의 부전공 21학점과는 다르다
ARCHART = findings._doc("고고미술사학과, 학부 입학/전공/졸업", "https://archart.snu.ac.kr/undergrad/undergrad-apply/", "05 졸업이수규정: 전공진입생, 복수전공생, 부전공생", "2026-12-24")


def _archart_else(p: str) -> list[dict]:
    r = row(f"{p}-other-dept", "rule", "single parallel double minor", "다른 학과 전공 과목의 전공선택 인정: 주전공과 복수전공은 4과목 12학점, 단일전공은 5과목 15학점, 부전공은 2과목 6학점까지")
    return [after(f"{p}-thesis", r, (2019, 2024)), after(f"{p}-thesis", r, (2025, 2026), ARCHART)]


_ARCHART_SAYS = r"주전공 및 복수전공자는 4개\(12학점\), 부전공자는 2개\(6학점\)까지 선택가능 \(단, 08학번 이후 주전공 심화과정생의 경우에는 교과목 5개\(15학점\)까지"


# 단일전공 60은 인문대학 공통 표에 있고, 학과 글은 전공 39학점에 심화과정이나 다른 전공을 더하라고 적는다
_ARCHART_CREDITS = [((2019, 2024), {"minor": 24}, {}, ()), ((2025, 2026), {"minor": 24}, {"parallel": "확인", "double": "확인", "minor": "확인"}, (ARCHART,)),
                    ((2025, 2026), {}, {"single": "확인"}, (findings.HUM_DUTY, ARCHART))]

ART_HISTORY = {
    "credits": _ARCHART_CREDITS,
    "rows": {"arth-thesis": [{"years": (2025, 2026), "text": "졸업논문: 미술사연습을 수강한 뒤 졸업논문 제출", "status": "확인", "sources": (ARCHART,)},
                             {"text": "졸업논문: 미술사연습을 수강한 뒤 졸업논문 제출", "status": "부분"}]},
    "new": [
        after("arth-core", row("arth-core-minor", "major_required", "minor", "부전공 필수: 한국의 미술문화", "100.159 한국의 미술문화 3", 1, 3), (2019, 2024)),
        after("arth-core", row("arth-core-minor", "major_required", "minor", "부전공 필수: 한국의 미술문화", "100.159 한국의 미술문화 3", 1, 3), (2025, 2026), ARCHART),
        *_archart_else("arth"),
    ],
    "says": {"arth-thesis": r"미술사연습 교과목 이수 및 졸업논문 제출", "arth-core-minor": r"부전공생 - 전공교과목을 24학점 이상 이수하여야 하며, 미술사 전공 교과목 한국의 미술문화 필수 이수", "arth-other-dept": _ARCHART_SAYS},
}

ARCHAEOLOGY = {
    "credits": _ARCHART_CREDITS,
    "rows": {
        "arch-core": [{"years": (2025, 2026), "text": "전공필수 3과목 9학점: 고고학 연구의 기초, 고고학사, 고고학 방법론", "also": ("minor",), "status": "확인", "sources": (ARCHART,)},
                      {"text": "전공필수 3과목 9학점: 고고학 연구의 기초, 고고학사, 고고학 방법론", "also": ("minor",)}],
        "arch-thesis": [{"years": (2025, 2026), "text": "졸업논문: 고고학연습을 수강한 뒤 졸업논문 제출", "status": "확인", "sources": (ARCHART,)},
                        {"text": "졸업논문: 고고학연습을 수강한 뒤 졸업논문 제출", "status": "부분"}],
    },
    "drop": {"arch-summer": findings.ALL},  # 학과 글의 전공필수는 셋뿐이고 고고학 조사방법론은 없다
    "new": _archart_else("arch"),
    "says": {
        "arch-core": [r"고고학 전공필수 교과목\(고고학 연구의 기초, 고고학사, 고고학 방법론\) 9학점을 모두 이수", r"부전공생 - 전공교과목을 24학점 이상 이수하여야 하며, 고고학 전공필수 교과목"],
        "arch-thesis": r"고고학연습 교과목 이수 및 졸업논문 제출",
        "arch-other-dept": _ARCHART_SAYS,
    },
}


# ---------------------------------------------------------------- 사회과학대학

SOCIOLOGY = {"drop": {"socio-groups": findings.ALL}}  # 학과 글은 채울 것을 하나씩 모두 적은 표인데 전공선택 분야의 배분은 없다

SOCIAL_WELFARE = {"rows": {"sw-practicum": {"type": "rule"}}}  # 졸업 요건이 아니라 수강 조건

# 2022학번까지의 서양사학과. 학과 글(2019~2025학년도에 같다)이 2022년 전공별 교과목 목록보다 새 것이다: 사적강독과 논문 과목에 역사학부의 과목이 들어 있고,
# 국사학과나 동양사학과 과목은 단일전공에서만 요구한다
_WH22 = [r"② <서양사를 보는 시각>, <사료로 보는 서양사> 중 1과목 이상 이수 ③ <영문사적강독>, <영어로 역사 읽기> 중 1과목 이상", r"④ <독문사적강독>, <불문사적강독>, <노문사적강독>, <원어로 읽는 유럽사> 중 1과목 이상",
         r"⑤ <서양사연습>, <역사학 논문쓰기 3> 중 1과목 이상", r"⑥ 심화전공자의 경우 국사학과 ?혹은 동양사학과 전공 교과목 1과목 이상", r"복수전공 이수 학점: ①-⑤ \+ 39학점 이수 • 부전공 이수 규정: ② \+ 21학점"]
WESTERN_HISTORY_DEPT = {
    "split": (2020,),
    "rows": {
        "wh22-core": {"status": "부분", "text": "서양사를 보는 시각, 사료로 보는 서양사 중 1과목 이상",
                      "courses": findings.courses("100.141 서양사를 보는 시각 3 ~ M3546.000400; 100.142 사료로 보는 서양사 3 ~ M3546.000500")},
        "wh22-reading": {"type": "major_choose", "min_count": 1, "text": "영문사적강독, 영어로 역사 읽기 중 1과목 이상", "courses": findings.courses("M1250.000200 영문사적강독 2; M3533.000100 영어로 역사 읽기 3")},
        "wh22-thesis": {"text": "졸업논문 과목: 서양사연습, 역사학 논문쓰기 3 중 1과목 이상", "courses": findings.courses("112.432 서양사연습 3; M3533.000800 역사학 논문쓰기 3 3")},
        "wh22-cross": {"applies_to": ["single"], "text": "단일전공은 국사학과나 동양사학과 전공 과목 1과목 이상"},
    },
    "drop": {"wh22-double-minor": findings.ALL},  # 복수전공과 부전공의 필수는 위 줄들이 역할마다 센다
    "new": [
        after("wh22-reading", row("wh22-reading-euro", "major_choose", "single parallel double", "독문사적강독, 불문사적강독, 노문사적강독, 원어로 읽는 유럽사 중 1과목 이상",
                                  "112.326 독문사적강독 2; 112.328 불문사적강독 2; 1061.301 노문사적강독 3; M3533.000200 원어로 읽는 유럽사 3", 1)),
        *(after("wh22-seminar", row("wh22-fieldtrip", "other", "single parallel double", f"답사 {n}회 이상 참여: 서양사학과나 역사학부의 답사(역사학부의 다른 전공이 주관한 답사 포함)", count=n), years)
          for years, n in (((2020, 2020), 1), ((2021, 2022), 2))),
        after("wh22-seminar", row("wh22-elective", "rule", "single parallel double", "전공선택 인정 범위: 국사학과와 동양사학과의 모든 전공 과목, 1학년 때 수강한 역사 계열과 철학 계열의 전공탐색 과목 9학점까지(앱 계산에서는 빠짐), "
                                  "그 밖에 학과가 정한 과목(철학과의 서양고대철학, 서양중세철학은 합해 3학점까지)")),
    ],
    "says": {
        **{rid: _WH22 for rid in ("wh22-core", "wh22-reading", "wh22-reading-euro", "wh22-thesis", "wh22-cross")},
        "wh22-fieldtrip": r"심화전공, 주전공, 복수전공자는 서양사학과 및 역사학부 답사에 [12]번 이상 참여해야 함 \(역사학부 내 타전공 주관 답사 포함\)",
        "wh22-elective": r"서양사학과, 국사학과, 동양사학과 모든 개설 전공 교과목, 역사, 철학\(서양사, 동양사, 국사, 고고미술사, 미학, 철학, 종교\)계열 전탐과목: 9학점 이내\(1학년 수강시에\) .{0,60}\(철학과\): 3학점 이내",
    },
}

COMMUNICATION = {"rows": {
    "comm-own-dept-2016": {"years": (2019, 2019), "name": "학과 개설 과목", "sum": {"of": "major", "own": True}},
    "comm-prereq": {"type": "rule"},
    "comm-elective": {"text": "다른 학과 과목의 전공선택 인정: 주전공과 복수전공은 9학점까지(주전공이 정보문화학 과목을 수강하면 12학점까지), 단일전공은 18학점까지(정보문화학이 아닌 과목은 12학점까지)"},
}, "says": {
    # 2019학년도 글은 39학점 중 30학점을 학과 과목으로 이수하라고 적었다(나머지 9학점)
    "comm-elective": [r"(언론정보학과 개설 교과목을 30학점 이상 이수해야 한다|최대 9학점까지 인정한다)\. .{0,60}정보문화학 개설교과목을 수강하는 경우, 12학점 범위 내에서 전공으로 인정한다"
                      r".{0,140}18학점까지 인정하되, 이 ?중 연합전공 정보문화학을 제외한 다른 학과\(부\)의 과목은 최대 12학점까지 인정한다",
                      r"복수전공 이수규정.{0,420}(언론정보학과 개설 교과목을 30학점 이상 이수해야 한다|전공선택 인정 과목은 최대 9학점까지 인정한다)"],
}}

# 2008년에 고친 내규가 2019~2026학년도에 그대로 있다
ANTHROPOLOGY = {
    "rows": {
        "anth-core": {"also": ("double",)},
        "anth-own-dept": {"type": "major_elective", "applies_to": ["single", "parallel", "double"], "name": "학과 개설 과목", "min_credits": None, "status": "부분",
                          "sum": {"of": "major", "by_role": {"single": 51, "parallel": 30, "double": 30}},
                          "text": "인류학과 개설 전공: 단일전공은 60학점 중 51학점 이상, 다른 전공과 함께 이수하거나 복수전공이면 39학점 중 30학점 이상"},
        "anth-recog": {"type": "rule", "text": "전공선택 인정 과목: 다른 학과의 모든 전공 과목. 인류학과 개설 전공을 기준만큼 이수한 뒤 나머지 9학점까지 채울 수 있음"},
        "anth-premajor": {"type": "major_choose", "applies_to": ["single", "parallel", "double"], "min_count": 1, "min_credits": 3, "text": "전공탐색 과목 1과목: 인류학의 이해"},
        "anth-minor": {"min_credits": 3, "text": "부전공 필수 1과목: 인류학연구방법실습"},
        "anth-thesis": {"also": ("double",), "status": "부분", "text": "졸업논문: 졸업을 신청하는 학기의 직전 학기가 시작한 뒤 2주 안에 주제를 제출하고, 지도교수의 심사를 통과한 뒤 졸업하는 학기가 끝나기 2주 전까지 완성본을 제출"},
    },
    "drop": {"anth-double": findings.ALL},  # 39학점은 복수전공 전체 학점 줄이 센다
    "asked": {"2025·2026학번 내규 변경 여부": None, "복수전공 학과내규": None, "2025학번 전필": None, "단일전공(60)에서 타학과": None, "복수전공 내규": None, "졸업논문 요건": None, "학과장이 인정하는": None},
    "says": {
        "anth-core": r"3\. 복수 전공 학점취득 사항.{0,500}“인류학사”와 “인류학연구방법실습” 2개의 필수과목을 반드시 이수하여야 한다",
        "anth-own-dept": [r"39학점 중 30학점 이상을 인류학과 전공 과목으로 이수하여야 한다\. ?\(02학번 이후\)", r"이 중에서 51학점 이상을 인류학과 전공 과목으로 이수하여야 한다", r"39학점 중 30학점 이상을 인류학과에서 개설한 전공 과목으로 이수하여야 한다"],
        "anth-recog": r"타학과에서 개설한 전공 과목은 모두 전공 학점으로 인정한다",
        "anth-premajor": [r"전공탐색과목인 “인류학의 이해”를 이수해야 한다\. 교양수업인 “인류학개론”으로 대체할 수 있다", r"전공탐색과목인 “인류학의 이해”로 대체할 수 있다"],
        "anth-minor": r"인류학과에서 개설한 전공 교과목을 21학점 이상 이수하여야 한다\. \(2\) 의무사항 “인류학연구방법실습”을 반드시 이수",
        "anth-thesis": [r"졸업 논문을 작성해야 한다", r"\(4\) 졸업논문 졸업논문을 작성해야 한다", r"졸업신청 직전 학기 시작 2주일 이내에 연구 주제를 선정", r"졸업학기 종료 2주 전에 조교실에 완성된 논문을 제출"],
    },
}

# 학부 홈페이지의 다전공 글: 복수전공은 같은 해 입학자와 같은 이수규정(다른 전공과 함께면 39학점), 부전공 21학점
_PSIR_MULTI = findings._doc("정치외교학부, 다전공 > 복수전공/부전공", "https://psir.snu.ac.kr/view/undergraduate/major", "교과목 이수 표('같은 학번의 학생들과 동일한 기준', 타학과 6, 부전공 21)", "2026-11-12")
_PSIR_RULE = findings._doc("정치외교학부, 졸업/이수규정(교양/전공이수규정)", "https://psir.snu.ac.kr/view/undergraduate/liberal-arts", "전공 이수규정, 전공선택 가군, 나군, 다군 표, 전공선택 인정교과목", "2026-12-23")
POLITICAL_SCIENCE = {
    "credits": [((2025, 2026), {}, {"double": "확인", "minor": "확인"}, (_PSIR_MULTI,))],
    "rows": {"psir-ps-double": {"status": "확인", "note": None}},
}
DIPLOMACY = {
    "credits": [((2025, 2026), {}, {"double": "확인", "minor": "확인"}, (_PSIR_MULTI,)), ((2025, 2026), {}, {"single": "확인", "parallel": "확인"}, (_PSIR_RULE,))],
    "rows": {"psir-ir-double": {"status": "확인", "note": None},
             "psir-ir-thesis": {"also": ("double",), "status": "부분", "text": "졸업논문: 졸업논문 과목인 국제정치연습에서 작성. 개강 전에 학부 공지를 보고 논문 계획서를 제출해 수강을 신청"}},
    "asked": {"졸업논문·졸업시험 요건이 있는지": None},
    "says": {"psir-ir-thesis": r"국제정치연습은 학사졸업논문과목으로 매(학기|년 1학기) 개설되는 과목이다.{0,120}논문계획서를 작성하여"},
}


# ---------------------------------------------------------------- 자연과학대학

MATHEMATICS = {
    "new": [after("math-core", row("math-not-allowed", "rule", "single parallel double minor", "수강 금지 과목(다른 학과 학생을 위한 과목): 미분방정식, 선형대수학, 응용해석, 응용해석 1, 복소변수함수론, 해석개론, "
                                   "현대대수학. 수강해도 졸업 학점이나 복수전공, 부전공 학점으로 인정되지 않음"), (2019, 2021))],
    "says": {"math-english": (r"2008학년도 신입생부터 1과목 이상의 영어진행강좌를 수강\(필수\)", KEEPS),
             "math-not-allowed": [r"타전공 및 타학과 학생을 위한 과목 - 881\.003 미분방정식 - 881\.007 선형대수학 - 881\.001 응용해석 1 - 881\.004 복소변수함수론 - 881\.006 응용해석 - 881\.008 해석개론",
                                  r"3341\.001 현대대수학 은 수강금지하고 졸업사정 시 졸업학점으로 인정하지 않는다\(주전공, 복수, 부전공 포함\)"]},
}

ASTRONOMY = {"says": {"astro-choose": r"천문학전공 개설 전공선택과목\(전공필수과목 제외\) 중 2과목을 필수 이수"}}

BIOLOGY = {"says": {"bio-english": r"영어진행강좌 수강 ?: ?주전공교과목 1과목 이상 포함 3과목 이상 영어진행강좌 수강"}}

EARTH_SCIENCE = {
    "rows": {"sees-five": [{"years": (2022, 2024), "status": "확인", "note": None}],  # 2022·2024 전공별 교과목 목록에 있는 말이고, 2025학년도부터의 학부 자료에는 없다
             "sees-elective": {"type": "rule", "text": "전공선택 인정 과목: 자연과학대학의 전공탐색 과목과, 학부장이 인정하는 자연과학대학 과목 15학점까지"}},
    "drop": {"sees-minor": (2025, 2026)},  # 이수표준형태의 과목만 센다는 말은 2022·2024 목록에만 있다. 21학점은 부전공 전체 학점 줄이 센다
    "new": [after("sees-elective", row("sees-thesis-report", "thesis", "single parallel", "졸업논문: 계획 발표와 최종 발표를 하고, 최종 발표를 한 학기의 종강 후 10일 안에 제출"), (2019, 2021))],
    "says": {
        "sees-thesis-report": r"논문발표 - 1차\[계획\]발표.{0,40}2차\[최종\]발표.{0,60}졸업논문제출 - 해당학기 종강 후 10일 이내",
        "sees-elective": r"자연과학대학 전공탐색교과목은 전공으로 인정.{0,140}15학점 범위내에서 지구환경과학부장이 인정하는 교과목",
        "sees-double": r"복수전공 ?이나 연합전공 이수학점 ?- ?39학점",
    },
}


# ---------------------------------------------------------------- 공과대학

# 공과대학 지침은 기계공학부와 항공우주공학과의 이수규정이 옮겨 적은 것으로 읽었다. 생명존중 교육은 2016학번부터 의무, 외국어 진행 강좌 3과목은 2023학번까지 의무이고 2024학번부터 권장이다
_ENG_GUIDE = findings._doc("공과대학 수업 편성 운영에 관한 지침 제2조·제3조(기계공학부·항공우주공학과 2025학번 규정 2쪽에 인용)",
                           "https://me.snu.ac.kr/%ED%95%99%EB%B6%80-%EC%A1%B8%EC%97%85%EA%B7%9C%EC%A0%95/?mod=document&uid=20488", "Ⅱ 졸업이수규정 ※ 공과대학 지침 ①②", "2026-11-12")
# 다전공의 중복 인정은 「학사과정 전공 이수 규정」(2026-03-01 시행)이 정한다. 규정 쪽은 열리지 않아 그 글을 옮겨 적은 쪽으로 읽었다(common.json 의 multi-overlap 과 같은 출처)
_OVERLAP = {"status": "확인", "note": None, "sources": (findings._doc("컴퓨터공학부, 학사 안내(학교 규칙 인용)", "https://cse.snu.ac.kr/ko/academics/undergraduate/guide", "전공과목의 중복 인정", "2026-11-12"),)}
_LIFE = "생명존중(자살예방) 교육 이수(2016학번부터, 공과대학 제공), 졸업 신청 때 이수증 제출"
_MUST = "외국어 진행 강좌 3과목 이상(전공 1과목 이상 포함, 대학영어 제외) 의무"
_ADVISED = "외국어 진행 강좌 3과목 이상(전공 1과목 이상 포함, 대학영어 제외): 2024학번부터는 '권장'(필수 아님)"
_TAUGHT = {"lang": "any", "min_count": 3, "major_count": 1, "exclude": ["대학영어"]}


def _still(unit: str, text: str = _MUST) -> str:
    """지침은 권장으로 바뀌었는데 학과의 그 학번 규정은 의무로 적은 곳. 학과 규정을 따른다"""
    return f"{text}. 공과대학 지침에는 2024학번부터 권장으로, {unit} 규정에는 의무로 적혀 있음"


def _taught(id_: str, text: str = _MUST) -> dict:
    return row(id_, "other", "single parallel", text, count=3, foreign=_TAUGHT)


AEROSPACE = {
    "rows": {"ae-overlap": _OVERLAP,
             # 다전공 기준은 선발된 학기로 갈린다: 2021~2023학번은 2025년 1학기, 2020학번은 2026년 1학기 선발자부터. 주전공의 전공필수 줄은 복수전공에서 뺀다(그 과목은 ae-double 에 있다)
             "ae-major-required": {"years": (2020, 2023), "applies_to": ["single"]},
             **{x: [{"years": (2020, 2020), "selected": ["2026-1", None]}, {"years": (2021, 2023), "selected": ["2025-1", None]}] for x in ("ae-double", "ae-minor")},
             **{x: [{"years": (2020, 2020), "selected": [None, "2025-2"]}, {"years": (2021, 2023), "selected": [None, "2024-2"]}] for x in ("ae-double-old", "ae-minor-old")},
             "ae-thesis": {"status": "부분", "min_count": 2, "min_credits": 3, "text": "졸업논문: 전공필수인 항공우주 통합 시스템 설계 및 제작 1, 2에서 작성",
                           "courses": findings.courses("M3229.002100 항공우주 통합 시스템 설계 및 제작 1 1 ~ M2795.004900 446.473A; M3229.002200 항공우주 통합 시스템 설계 및 제작 2 2 ~ M2795.005000 446.474A")}},
    "asked": {"졸업논문 요건(통합 시스템 설계": None},
    "says": {"ae-thesis": r"논문 필수과목.{0,60}(우주항공|항공우주)통합시스템설계 및 제작1,2|항공우주통합시스템설계 및 제작1,2 \(1,2학점\) - 논문 작성"},
}

_ARCH_INTERN = r"인턴쉽 프로그램 : 2학년\(4학기\) 이상 이수한 학생은 졸업 전까지 인턴십 프로그램\(4주 이상\) 참가"
_ARCH_LIFE = r"생명존중\(자살예방\) 교육 의무\(공대규정\)"
_ARCH_TAUGHT = r"외국어진행강좌 {}\(공대규정\) : 1과목 이상의 전공교과목을 포함하여 3과목 이상의 외국어진행강좌\(대학영어제외\) 수강"
_ARCH_LIFE_ROW = "생명존중(자살예방) 교육 이수(2016학번부터, 공과대학 제공), 이수증을 학과에 제출"
_ARCH_SAFETY = {"text": "안전환경교육: 신입생 교육 2시간, 정기 교육 학기마다 6시간"}

ARCHITECTURE = {
    "rows": {
        "arch5-exhibit-thesis": {"text": "졸업작품과 논문: 5학년 때 건축전에 참가해 졸업작품을 전시하고, 졸업설계논문을 제출"},
        "arch5-edu": _ARCH_SAFETY,
        "arch5-eng-lect": [{"years": (2024, 2024), "type": "rule", "foreign": None, "text": _ADVISED}, {"years": (2025, 2026), "text": _still("학과")}, {"text": _MUST}],
    },
    "drop": {"arch5-kaab": findings.ALL},  # 인증을 졸업 요건으로 적은 자료가 없다. 학과 글은 채울 것을 하나씩 모두 적은 글이다
    "new": [after("arch5-edu", row("arch5-life-respect", "other", "single parallel", _ARCH_LIFE_ROW))],
    "asked": {"KAAB(건축학교육인증)": None},
    "says": {
        "arch5-internship": _ARCH_INTERN,
        "arch5-exhibit-thesis": r"5학년 학생들은 건축전을 참가하여 졸업 작품을 전시 - 졸업설계논문을 작성하여 제출",
        "arch5-life-respect": _ARCH_LIFE,
        "arch5-eng-lect": _ARCH_TAUGHT.format("(의무|권장)"),
    },
}

ARCHITECTURAL_ENGINEERING = {
    "rows": {
        "archae-capstone": {"type": "major_choose", "name": "건축전", "min_count": 1, "min_credits": 3, "courses": findings.courses("4013.402 건축환경설계 3; 4013.403 구조설계 3; 4013.408 건설경영 3"),
                            "text": "건축전 참가: 건축공학시스템설계(2026학년도부터 건축공학캡스톤설계)를 수강하는 학기에 건축환경설계, 구조설계, 건설경영 중 1과목도 함께 수강하고 결과물을 전시"},
        "archae-abeek": {"text": "ABEEK 공학교육인증 조건 충족: 인증 교과목 이수 기준, 학생 포트폴리오, 마지막 학기가 끝나기 전 졸업 인터뷰, 졸업 설문. 교과목별 이수 학점은 학과의 인증 이수기준에서 확인"},
        "archae-edu": _ARCH_SAFETY,
    },
    "new": [
        after("archae-capstone", row("archae-thesis", "thesis", "single parallel", "졸업논문: 지도교수의 심사를 통과한 논문을 학과에 제출")),
        after("archae-capstone", row("archae-teps", "other", "single parallel", "공인영어성적: TEPS 601점(2급) 이상 성적표를 학과에 제출")),
        after("archae-capstone", row("archae-grades", "other", "single parallel", "전공 평점 2.3 이상, 전공필수는 과목마다 C- 이상")),
        after("archae-capstone", row("archae-abeek", "other", "single parallel", "ABEEK 공학교육인증 조건 충족: 인증 교과목 이수 기준, 학생 포트폴리오, 마지막 학기가 끝나기 전 졸업 인터뷰, 졸업 설문. "
                                     "교과목별 이수 학점은 학과의 인증 이수기준에서 확인"), (2019, 2019)),
        after("archae-edu", row("archae-life-respect", "other", "single parallel", _ARCH_LIFE_ROW)),
        after("archae-edu", _taught("archae-foreign-lang-lectures"), (2019, 2023)),
        after("archae-edu", row("archae-foreign-lang-lectures", "rule", "single parallel", _ADVISED, count=3), (2024, 2026)),
    ],
    "asked": {"ABEEK 인증 요건이 졸업 필수인지": None, "2025학번 건축공학전공 이수기준표": None},
    "says": {
        "archae-capstone": r"4학년 학생들은 건축전을 참가하여 졸업 작품을 전시\(건축공학시스템설계 \+ 건축환경설계, 구조설계, 건설경영 중 택 1\)",
        "archae-thesis": r"졸업논문을 작성하고 지도교수의 심사를 통과한 후, 그 결과물을 학과에 제출",
        "archae-teps": r"TEPS 2급 이상 \(601점 이상\) 성적표 학과에 제출",
        "archae-grades": r"전공평점 2\.3이상, 전공필수 개별학점 C- 이상",
        "archae-abeek": [r"ABEEK 공학교육인증 조건을 충족", r"학생포트폴리오 : 작성, 관리, 제출", r"졸업 마지막학기 종료\(종강\) 전 졸업인터뷰를 작성 및 제출"],
        "archae-internship": _ARCH_INTERN,
        "archae-life-respect": _ARCH_LIFE,
        "archae-foreign-lang-lectures": _ARCH_TAUGHT.format("(의무|권장)"),
    },
}

_CBE_TAUGHT = "외국어 진행 강좌 3과목 이상(전공 1과목 이상 포함. 기초영어, 대학영어, 고급영어는 제외) 의무"
_CBE_FOREIGN = {**_TAUGHT, "exclude": ["기초영어", "대학영어", "고급영어"]}
CHEMICAL_BIO = {
    "rows": {
        "cbe-overlap": _OVERLAP,
        "cbe-foreign-lang-lectures": [{"years": (2024, 2026), "status": "부분", "note": None, "foreign": _CBE_FOREIGN, "text": _still("학부", _CBE_TAUGHT)}, {"foreign": _CBE_FOREIGN, "text": _CBE_TAUGHT}],
    },
    "new": [
        after("cbe-gpa", row("cbe-thesis", "thesis", "single parallel", "졸업논문: 2월에 졸업하려면 전해 6월까지, 8월에 졸업하려면 전해 12월까지 지도교수를 정해 작성계획서를 제출하고, 논문 심사에서 S를 받아야 함")),
        *(after("cbe-overlap", row("cbe-elective-scope", "rule", "single", f"전공선택 인정 범위: 전공선택 가운데 4과목은 화학생물공학부에서 개설한 과목이어야 해서 앱은 다른 학과 과목을 {n}학점까지만 인정. "
                                   "인정되는 과목은 공과대학 다른 학과와 자연과학대학의 학부 전공 과목, 화학생물공학부 대학원의 지정 5과목, 경영대학 지정 과목"), years) for years, n in (((2019, 2023), 9), ((2024, 2026), 6))),
    ],
    "asked": {"단일전공 전필 46학점이": None, "단일전공 학생도 졸업논문이 필요한지": None, "외국어 진행 강좌 3과목이 2024학번 이후에도 의무인지": None},
    "says": {
        "cbe-core46-sum": r"전공필수 : 46학점 ① 전공필수 12과목 필수 이수 : 33학점.{0,200}② 선택필수 5과목 중 3과목 필수 이수 : 9학점.{0,120}③ 선택필수 2과목 중 1과목 필수 이수 : 1학점.{0,80}④ 공과대학 공학개론 영역 9과목 중 1과목 필수 이수 : 3학점",
        "cbe-life-respect": r"『생명존중\(자살예방\)교육』 필수 이수\(미이수 시 졸업 불가\)",
        "cbe-foreign-lang-lectures": r"3과목 이상의 외국어 진행강좌 수강 필수\(단, 대학영어프로그램\(기초/대학/고급영어 등\)은 외국어 강좌에서 제외\)",
        "cbe-elective-scope": [r"화학생물공학부 개설 전공선택 교과목 4과목 필수 이수", r"공과대학의 타 학과 및 자연과학대학에서 개설하는 학부 전공 교과목",
                               r"※ 5과목: 이동현상, 반도체화학공정, 생유기화학, 생물공정공학특론, 고급환경공학", r"경영대학 교과목 중 .{0,24}(251\.101 경영학원론 / 251\.205 회계원리|251\.204A 중급회계1 / 251\.205 회계원리)"],
        "cbe-thesis": r"졸업논문 지도교수를 정하고, 졸업논문 지도교수와 면담하여 “졸업논문 작성계획서”를 제출한 후 최종 논문심사 결과 “S”로 판정",
    },
}

# 스누지니에는 2025학년도까지의 짧은 글만 있다. 학부 홈페이지에 학번마다 표가 따로 있고 2026학번 표도 있다
_CEE_TABLE = findings._doc("건설환경도시공학부, 학부 교과과정(학번별 ‘최소 학점 이수 규정’·‘표준(필수)이수형태’ 표)", "https://cuee.snu.ac.kr/sub4_1_a.php", "학번별 표의 최소 학점 이수 규정, 전공소양, 전공심화, <추가 이수규정>", "2026-12-24")
_CEE = {"status": "확인", "note": None, "sources": (_CEE_TABLE,)}
# 1학점 전공필수의 이름이 두 번 바뀌었다: 건설공학리더십(2020학년도까지), 건설환경공학 입문(2025학년도까지), 건설환경도시공학 개론(2026학년도부터)
_CEE_OLD, _CEE_NEW = "M1586.003300 건설환경공학 입문 1 ~ M1586.005500 457.104", "M1586.005500 건설환경도시공학 개론 1 ~ M1586.003300 457.104"
CIVIL = {
    "split": (2026,),
    "credits": [((2025, 2026), {}, {"single": "확인", "parallel": "확인"}, (_CEE_TABLE,))],
    "rows": {
        "cee-overlap": _OVERLAP,
        "cee-soyang": [{"years": (2026, 2026), "without": ("M1586.003300",), "more": findings.courses(_CEE_NEW)}, {"years": (2022, 2025), "without": ("M1586.003300",), "more": findings.courses(_CEE_OLD)}, _CEE],
        "cee-advanced-distribution": _CEE,
        "cee-major-total-single": {"years": (2026, 2026), **_CEE},
        "cee-major-total-parallel": {"years": (2025, 2026), **_CEE},
        "cee-foreign-lang-lectures": {"years": (2024, 2026), **_CEE, "text": _still("학부", _MUST.replace("대학영어 제외", "대학영어와 고급영어 제외"))},
        "cee-design-12": {**_CEE, "min_credits": None, "courses": [], "text": "설계학점 12학점 이상(학부 전공 54학점 중). 과목별 설계학점은 학부 교과목 표의 괄호 안 숫자"},
    },
    "asked": {"외국어 진행 강좌 3과목이 2024학번 이후에도 필수인가": None, "2026학번 전공소양 1학점 과목": None},
}

_CSE_RULE = findings._doc("컴퓨터공학부, 학부 졸업 규정", "https://cse.snu.ac.kr/ko/academics/undergraduate/degree-requirements", "'외국어진행강좌 수강 의무', 졸업논문, 생명존중(자살예방) 교육 항목", "2026-12-24")
_CSE_THESIS = "졸업논문: 졸업하는 학기에 제출. 지도교수가 허락하면 프로젝트 결과물, 오픈소스나 앱 등록, 인턴, 논문 게재, 창업으로 대신할 수 있으며, 이때도 논문 형식의 보고서를 제출. 2027학년도 1학기부터는 컴퓨터공학 학사논문연구(3학점, S/U)를 필수로 이수"
COMPUTER = {
    "rows": {
        "cse-naegyu": {"years": (2025, 2026), "also": ("parallel",), "min_count": 2, "min_credits": None, "courses": [], "note": None, "status": "부분", "auto": "shape",  # 앞 학번의 묶음(requirements_shapes)과 다르다
                       "text": "전공선택 내규필수 5학점: 소프트웨어 개발의 원리와 실습(4) + 컴퓨터공학세미나 또는 컴퓨팅 살펴보기(1, 1과목만)",
                       "extra": {"groups": [{"name": "소프트웨어 개발의 원리와 실습", "courses": findings.courses("M1522.002400 소프트웨어 개발의 원리와 실습 4"), "min_count": 1},
                                            {"name": "컴퓨터공학세미나 또는 컴퓨팅 살펴보기", "min_count": 1,
                                             "courses": findings.courses("4190.209 컴퓨터공학세미나 1; M1522.007600 컴퓨팅 살펴보기 1; 4190.422 IT-리더십세미나 1")}]}},
        "cse-parallel-courses": {"years": (2025, 2026), "status": "부분", "min_credits": 29, "text": "다른 전공 병행: 전공필수 24학점과 전공선택 내규필수 5학점은 단일전공과 같음"},
        "cse-thesis": {"applies_to": ["single", "parallel"], "min_credits": None, "text": _CSE_THESIS, "sources": (_CSE_RULE,)},
    },
    "new": [
        {"after": "cse-thesis", "years": findings.ALL, "sources": (_CSE_RULE,), "row": row("cse-thesis-double", "thesis", "double", "졸업논문(복수전공): 제출해야 하는지 공개된 자료에서 확인되지 않음", status="미확인")},
        after("cse-thesis", _taught("cse-foreign-lang-lectures", _still("학부")), (2024, 2026), _CSE_RULE),
        after("cse-thesis", _taught("cse-foreign-lang-lectures"), (2019, 2023), _CSE_RULE),
        after("cse-thesis", row("cse-life-respect", "other", "single parallel", "생명존중(자살예방) 교육 이수(2016학번부터, 공과대학 제공). 입학한 첫 학기에 이수하고 이수증 사본을 학부 행정실에 제출"), findings.ALL, _CSE_RULE),
    ],
    "asked": {"주전공(다전공 병행) 2025학번 기준표": None},
    "says": {
        "cse-naegyu": [r"전선내규필수 소프트웨어 개발의 원리와 실습\(4\), 컴퓨터공학세미나\(1\) 또는 컴퓨팅 살펴보기\(1\) 중 1과목 선택", r"컴퓨터공학부 전필 24학점 \+ 전선 내규필수 5학점 \+ 전선 16학점 이상"],
        "cse-parallel-courses": r"컴퓨터공학부 전필 24학점 \+ 전선 내규필수 5학점 \+ 전선 16학점 이상",
        "cse-thesis": r"\[졸업논문: 졸업 마지막 학기 제출\] 학부생은 논문 지도교수의 허락을 받을 경우",
    },
}

ELECTRICAL = {
    # 공과대학 공통 과목은 졸업사정 카드(2019학번, 2025학번)의 '전공선택 인정교과목'에 있다. 2025학번 카드에는 '일부 불인정 가능'과 머신러닝을 위한 기초 수학 및 프로그래밍 실습의 '졸업학점 불인정'이 붙었다
    "new": [after("ece-overlap", row("ece-elective-scope", "rule", "single parallel", f"전공선택 인정 범위: {common}. 공과대학 다른 학과(컴퓨터공학부 포함), 자연과학대학, 경영대학의 전공 과목은 모두 합해 9학점까지 인정. "
                                     "경영대학은 지정 9과목만 3학점까지 인정"), years) for years, common in (
        ((2019, 2019), "공과대학 공통 과목은 학점 제한 없이 인정"),
        ((2020, 2026), "공과대학 공통 과목은 학점 제한 없이 인정(일부 과목은 인정되지 않을 수 있음). "
                       "머신러닝을 위한 기초 수학 및 프로그래밍 실습은 공통 과목이지만 졸업 학점으로도 인정되지 않음"))],
    "says": {
        "ece-intro": r"공학개론의 경우 기계, 산업, 재료, 건설환경, 화학생물, 에너지자원 등 모든 개론 수업에 대해 수강하는 것을 허용하되 컴퓨터공학개론의 경우 수강 대상 과목에서 제외",
        "ece-elective-scope": r"공대 타학과·부\(컴퓨터공학부 포함\), 자연대, 경영대 전공교과목의 경우 최대 9학점까지 전공선택으로 인정 ②경영대는 지정 9과목 251\.101, 251\.204, 251\.205, 251\.209, 251\.215, "
                              r"251\.301, 251\.303, 251\.321, ?251\.332 중 3학점 이내",
    },
}

_ERE_19 = "465.202 에너지환경기술경영 3; {}465.311 암석역학 및 실험 3; 465.313 석유가스공학 및 실험 3; "
_ERE_NEW = "M1594.003900 에너지자원처리공학 3 ~ 465.302"
_ERE_OLD = "465.302 자원처리공학 3 ~ M1594.003900"
_ERE_DESIGN = ("; M1594.004100 에너지자원공학설계 1 ~ M1594.001200", "; M1594.001200 자원공학설계 1 ~ M1594.004100")
_SEISMIC = "M1594.001800 탄성파탐사 3; "
_ERE_NAMES = "에너지자원재료역학, 에너지환경기술경영, 탄성파탐사, 암석역학 및 실험, 석유가스공학 및 실험, 자원처리공학"
ENERGY = {
    "rows": {
        "ere-overlap": _OVERLAP,
        "ere-double": [{"years": years, "status": "부분", "min_count": 7, "min_credits": 19, "text": "복수전공 전공필수 7과목 19학점", "courses": findings.courses(_ERE_19.format(more) + last)}
                       for years, more, last in (((2025, 2026), "M1594.001300 에너지자원재료역학 3; " + _SEISMIC, _ERE_NEW + _ERE_DESIGN[0]), ((2020, 2024), "M1594.001300 에너지자원재료역학 3; " + _SEISMIC, _ERE_OLD + _ERE_DESIGN[1]),
                                                 ((2019, 2019), "465.211 에너지자원역학 3; 465.204 지구물리공학 3; ", _ERE_OLD + _ERE_DESIGN[1]))],
        "ere-minor": [{"years": years, "status": "부분", "min_count": 5, "min_credits": 15, "text": "부전공 전공필수 5과목 15학점", "courses": findings.courses(_ERE_19.format(more) + last)}
                      for years, more, last in (((2025, 2026), _SEISMIC, _ERE_NEW), ((2020, 2024), _SEISMIC, _ERE_OLD), ((2019, 2019), "465.204 지구물리공학 3; ", _ERE_OLD))],
    },
    "asked": {"다른 학과 학생의 복수전공 전필 19학점과": None},
    "says": {
        "ere-double": rf"타과생 복수전공 이수학점 39학점 - 전필 19학점\(({_ERE_NAMES}, 자원공학설계|에너지환경기술경영, 지구물리공학, 에너지자원역학, 자원처리공학, 암석역학 및 실험, 석유가스공학 및 실험, 자원공학설계)\) 및 학과 전선 20학점",
        "ere-minor": r"타과생 부전공 이수학점 21학점 - 전필 15학점\((에너지환경기술경영, 탄성파탐사, 암석역학 및 실험, 석유가스공학 및 실험, 자원처리공학|에너지환경기술경영, 지구물리공학, 자원처리공학, 암석역학 및 실험, 석유가스공학 및 실험)\) 및 학과 전선 6학점",
    },
}

INDUSTRIAL = {
    "new": [
        after("ie-thesis", _taught("ie-foreign-lang-lectures"), (2019, 2023)),
        after("ie-thesis", row("ie-foreign-lang-lectures", "rule", "single parallel", _ADVISED, count=3), (2024, 2026), _ENG_GUIDE),
        after("ie-thesis", row("ie-life-respect", "other", "single parallel", _LIFE), findings.ALL, _ENG_GUIDE),
        after("ie-thesis", row("ie-elective-scope", "rule", "single parallel", "전공선택 인정 범위: 공과대학 공통 과목(산업공학개론 제외), "
                               "수강하기 전에 학과장의 승인을 받은 과목(앱 계산에서는 빠짐), 학과가 정한 다른 학과 과목")),
    ],
    "says": {"ie-elective-scope": [r"아래 목록에 없는 과목이라도 수강 전 학과장의 사전 승인을 받으면 전공 선택 과목으로 인정받을 수 있다\. 공과대학 공통 교과목: 400\.XXX 모든 교과목",
                                   r"컴퓨터 공학과: 4190\.101,4190\.204, 4190\.301, 4190\.306, 4190\.312C, 4190\.407, 4190\.408, 4190\.426A"],
             "ie-grad-seminar": r"대학원세미나수업 1학점을 이수하여야 함\(2004학번부터", "ie-foreign-lang-lectures": r"1과목 이상의 전공교과목을 포함하여 3과목 이상의 외국어진행강좌 수강\(대학영어 제외\)"},
}

MATERIALS = {
    "rows": {
        "mse-overlap": _OVERLAP,
        "mse-major-required": {"years": (2019, 2023), "applies_to": ["single", "parallel"]},  # 재료종합실험까지 13과목은 주전공의 기준. 복수전공은 전공필수 12과목(mse-double)
        "mse-design-12": [{"years": (2024, 2026), "type": "rule", "text": "설계 학점 12학점 이상: 전공필수 과목을 모두 이수하면 채워짐"}, {"text": "설계 학점 12학점 이상(설계가 들어간 과목의 설계 학점을 더한 값)"}],
        "mse-thesis": {"years": (2024, 2026), "status": "확인", "note": None, "text": "졸업논문: 다른 전공을 함께 이수하는 재료공학부 학생은 졸업논문을 작성"},  # 다전공 이수에 관한 세칙 제2조 2 는 2024년 입학생부터
    },
    "new": [
        after("mse-overlap", row("mse-elective-scope", "rule", "single", "전공선택 인정 범위: 공과대학 다른 학과 과목, 자연과학대학 과목, 그 밖의 단과대학 자연계열 학과의 과목(앱 계산에서는 빠짐), 경영대학 지정 10과목"), (2019, 2019)),
        *(after("mse-overlap", row("mse-elective-scope", "rule", "single", f"전공선택 인정 범위: 공과대학 공통 과목 {n}학점까지, "
                                   "공과대학 다른 학과와 다른 단과대학 자연계열 학과의 과목 가운데 학부장이 인정한 과목(앱 계산에서는 빠짐)"), years) for years, n in (((2020, 2020), 3), ((2021, 2026), 6))),
    ],
    "says": {"mse-design-12": r"설계이수학점 12학점 이상 이수",
             "mse-elective-scope": r"자연계열 학과\(부\) 교과목 ② 경영대학 교과목 중 .{0,30}지정된 10개 교과목|400\.XXX 또는 M2177\.XXXXXX 모든 과목\(최대 [36]학점까지 인정\) 2\. .{0,60}중 학부장이 인정하는 과목"},
}

SHIPBUILDING = {
    "new": [after("naoe-thesis", row("naoe-elective-scope", "rule", "single parallel", text), years) for years, text in (
        ((2019, 2019), "전공선택 인정 범위: 공과대학 공통 과목 6학점까지, 공과대학과 자연과학대학의 다른 과목 가운데 학과장이 인정한 과목(앱 계산에서는 빠짐)"),
        ((2020, 2024), "전공선택 인정 범위: 공과대학 공통 과목은 6학점까지 인정"),
        ((2025, 2026), "전공선택 인정 범위: 공과대학 공통 과목과 공과대학 다른 학과의 학사과정 전공 과목을 합해 12학점까지, 다른 전공을 함께 이수하면 6학점까지 인정"))],
    "says": {"naoe-elective-scope": r"공과대학 공통교과목의 전공선택인정은 최대 6학점까지로 한다|공과대학 공통교과목 전체\(교과목 번호가 400으로 시작하거나, ?M2177로 시작하는 교과목, 최대6학점까지 인정\)|"
                                    r"공과대학 타학과\(부\) 전공 학사과정 교과목 최대 12학점까지 인정하며, 타전공병행이수\(부/복수/연계전공 등\)의 경우 최대 6학점까지 인정함"},
}


# ---------------------------------------------------------------- 농업생명과학대학

_CALS_THESIS = findings.rules.BSE_RULES  # 학칙 제88조와 단과대학 「학사학위논문심사에 관한 시행 지침」이라 단과대학의 모든 전공에 걸린다
_CALS_PAPER = "졸업논문(학사학위논문) 심사 합격. 심사는 학칙과 농업생명과학대학 학사학위논문심사 시행 지침을 따름"
_CALS_COMMON = ("500.1", "500.2", "500.3", "500.4", "500.5")  # 단과대학 공통 교과목. 교직 과목(500.E…)은 빠진다

_ARE_MULTI = r"타학과 학생이 우리(전공|학부) 복수전공시: 전공39학점이상\(전필 15, 전선 24\) 부전공시: 전공21학점이상\(전필 15, 전선 6\)"
AGRICULTURAL_ECONOMICS = {
    "rows": {
        "are-double-minor": {"applies_to": ["double"], "min_count": 5, "min_credits": 15, "courses_of": "are-core", "text": "복수전공 전공필수 5과목 15학점"},
    },
    "new": [after("are-double-minor", row("are-minor", "minor", "minor", "부전공 전공필수 5과목 15학점", "", 5, 15, courses_of="are-core")),
            after("are-elective", row("are-thesis", "thesis", "single parallel", "졸업논문: 졸업을 신청한 학기에 논문 심사를 받아야 함"), findings.ALL, _CALS_THESIS)],
    "asked": {"1차 질문(병행·복수·부전공 필수 과목)": None, "병행(39) 때 전필·전선 배분": None, "복수·부전공 필수 과목": None},
    "says": {
        "are-core": r"단일전공 60학점이상\(전필 15, 전선 45\)", "are-elective": r"단일전공 60학점이상\(전필 15, 전선 45\)",
        "are-double-minor": _ARE_MULTI, "are-minor": _ARE_MULTI,
    },
    "book": {"are-core": (2025, 2026)},
}

_RIS_MINOR = r"부전공시: 전공24학점이상\(전필 15 - 경제수학, 지역정보학연구를 뺀 나머지 5과목 이수, 전선 9\)"
REGIONAL_INFORMATION = {
    "rows": {
        "ris-minor": {"min_count": 5, "min_credits": 15, "note": None, "text": "부전공 전공필수 5과목 15학점(전공필수 7과목에서 경제수학, 지역정보학연구 제외)"},
        "ris-double": {"min_count": 7, "min_credits": 20, "courses_of": "ris-core", "sum": None, "text": "복수전공 전공필수 7과목 20학점"},
    },
    "new": [after("ris-elective", row("ris-thesis", "thesis", "single parallel", "졸업논문: 전공필수인 지역정보학연구를 이수한 뒤 논문 심사를 받아야 함"), findings.ALL, _CALS_THESIS)],
    "asked": {"1차 질문(병행·복수·부전공 필수 과목)": None, "복수전공 필수 과목": None, "2025학번 적용 판": None},
    "says": {
        "ris-core": [r"단일전공 48학점이상\(전필 20, 전선 28\)", _RIS_MINOR], "ris-elective": r"단일전공 48학점이상\(전필 20, 전선 28\)",
        "ris-minor": _RIS_MINOR, "ris-double": r"복수전공시: 전공48학점이상\(전필 20, 전선 28\)",
    },
    "book": {"ris-core": (2025, 2026)},
}

CROP = {
    "rows": {"crop-elective": {"status": "확인", "note": None}},
    "drop": {"crop-elective": (2025, 2026)},  # 전공필수가 바뀐 학번은 전선 학점이 따로 적혀 있지 않다. 전공 48학점 줄이 센다
    "accept": [(findings.ALL, _CALS_COMMON)],
    "new": [after("crop-thesis", row("crop-accepted", "rule", "single parallel",
                                     "전공으로 인정되는 다른 학과 과목: 농업생명과학대학 공통 과목(번호가 500으로 시작하는 과목, 교직 과목 제외)과 이수표준형태의 과목. "
                                     "작물학개론은 인정하지 않음. 유기화학, 생화학, 세포생물학, 분자생물학은 농업생명과학대학 강좌만 인정",
                                     "519.002 유기화학 3; 519.003 생화학 3; 300.319 분자생물학 3; 5192.357A 식물해부형태학 및 실험 3; M1678.000600 분석화학 1 3; 5192.250 일반미생물학 3; "
                                     "5172.301 채소학 및 실험 3; 5201.202 농산업경영학 3; 5201.403A 시장경제와 농식품정책 3"))],
    "says": {"crop-accepted": r"타전공 교과목 중 전공 인정 교과목에 농생대 공통교과목\(500\.xxx\)을 포함한다"},
}

# 스누지니 글의 과목(이수표준형태에 있는 다른 학과 과목)에 학과 홈페이지의 '타학과 개설 전선 인정 교과목' 표를 더한다. 표의 유기화학 1·2, 생화학 2, 세포생물학은 농생대 강좌만 되어서 넣지 않는다
_HORT_TABLE = findings._doc("원예생명공학전공, 학부교과과정", "https://hort.snu.ac.kr/학부교과과정/", "이수표준형태(2017학년도 이후 입학)와 타학과 개설 전선 인정 교과목 표", "2026-12-24")
_HORT_MORE = ("500.307 농업법개론 3; 500.308 환경과농업 3; 3346.207A 미생물학 1 3; 3346.322A 미생물학 2 3; 3346.211 현대식물학 3; 3346.218 생물정보학개론 3; 3346.402 발생생물학 3; "
              "3346.407 바이러스학 3; 5171.002 작물학개론 3; 5171.202 재배학 3; 5171.209 식량작물학 3; 5171.311 작물유전체학개론 3; 5171.406 잡초과학 3; 519.203 토양학 3; 519.251 일반생태학 3; "
              "519.253 곤충학및실험 3; 5191.303 식물영양화학 3; 5191.412 미생물생화학 3; 5192.353 농업환경미생물학 3; 5201.201 농업경제학 3; M1698.001100 수목학 3; 5271.321 공원녹지계획 3")
HORTICULTURE = {
    "rows": {
        "hort-core": {"status": "확인", "note": None, "text": "전공필수 11과목 31학점"},
        "hort-elective": {"type": "rule", "text": "전공으로 인정되는 다른 학과 과목은 학과가 정한 과목뿐. 유기화학, 생화학, 세포생물학은 농업생명과학대학에서 개설한 강좌만 인정", "sources": (_HORT_TABLE,),
                          "courses": findings.courses(
                              "519.002 유기화학 3; 5192.357A 식물해부형태학 및 실험 3; 500.203 유전학 및 실험 3; 500.305 식물분류학 및 실험 3; 5192.250 일반미생물학 3; 519.006 분석화학 및 실험 3; "
                              "500.405 컴퓨터프로그래밍개론 3; 5171.304 실험통계학 3; 519.004 토양비료학 및 실험 3; 5192.252 식물병리학총론 3; 300.319 분자생물학 3; 519.304 농약학 3; "
                              "500.207 농업경제학개론 3; 5171.207 작물생태학 3; 5171.309 농업기상학 3; 5171.314 약용식물학 3; 5201.202 농산업경영학 3; " + _HORT_MORE)},
        "hort-thesis": {"status": "확인", "note": None, "courses": [], "text": "학사논문: 3학년 1학기 초에 지도교수와 연구실을 배정받고, 졸업 직전 학기 말에 제출해 심사에서 S를 받아야 함(심사위원 2명 이상)"},
        "hort-minor": {"years": (2023, 2026), "status": "확인", "courses_of": "hort-core", "min_credits": 9, "sum": None, "text": "부전공 전공필수 9학점 이상"},
        "hort-double": {"years": (2023, 2024), "status": "확인", "text": "복수전공 48학점 이상: 주전공 이수규정과 같음"},
    },
    "credits": [((2025, 2026), {}, {"single": "확인", "parallel": "확인"}, (
        findings._doc("원예생명공학전공, 학사 졸업", "https://hort.snu.ac.kr/학사졸업/", "최저 이수학점, 제2전공", "2026-12-24"), _HORT_TABLE)), ((2025, 2026), {}, {"minor": "확인"}, (findings._doc(
        "서울대학교, 2024 전공별 교과목(학사과정)", "https://www.snu.ac.kr/webdata/uploads/kor/file/2025/04/Undergraduate_Course_List_2024.pdf",
        "원예생명공학전공 경과규정(2023학년도 입학생부터 적용), 부전공 이수규정(p.72)", "2026-12-24"),))],
    "asked": {"2025학번 적용 판(2023 규정 그대로인지)": None, "학사논문연구 1·2 이수가": None, "복수전공이 주전공과 같은": None},
    "says": {"hort-elective": (r"타전공 교과목 중 전공 인정 교과목은 다음과 같다\. 5172\.001A 원예생명공학개론\(3\)\(1학년\+타과\) 519\.002 유기화학\(3\) 5192\.357A", KEEPS)},
}

# 2025학번부터 물리화학 1은 편람에서 전공선택이고 2026학년도에는 열리지 않았다. 나머지 12과목은 두 해 모두 전공필수다
_FOOD_LABS = (("분석, 가공", "5251.307A 식품분석실험 2; 5251.406 식품가공 및 공학실험 2"), ("미생물, 위생", "5251.303 식품미생물실험 2; 5251.411 식품위생학실험 2"),
              ("생물공학, 생화학", "5251.403 식품생물공학 실험 2; 5251.408 식품생화학실험 2"))
FOOD = {
    "split": (2022, 2025),
    "rows": {"food-core": [
        {"years": (2025, 2026), "without": ("519.301",), "min_count": 12, "min_credits": 36, "note": None, "text": "전공필수 12과목 36학점"},
        {"years": (2022, 2024), "status": "확인", "note": None, "text": "전공필수 13과목 39학점"},
        {"years": (2021, 2021), "note": None, "text": "전공필수 13과목 39학점"},
    ]},
    "new": [
        after("food-core", row("food-labs", "major_choose", "single parallel", "실험 과목 2과목 이상: 세 분야 중 두 분야에서 1과목 이상씩(2014학번부터)", "", 2,
                               name="실험 과목", extra={"groups": [{"name": n, "courses": findings.courses(cs), "min_count": 1} for n, cs in _FOOD_LABS], "min_groups": 2})),
        after("food-core", row("food-thesis", "thesis", "single parallel", _CALS_PAPER), findings.ALL, _CALS_THESIS),
    ],
    "asked": {"물리화학 1 이 전필에서 빠진 학번": None, "2025학번 전필 목록(물리화학 1 포함 여부)": None, "논문·졸업시험 여부": None},
    "says": {"food-labs": (r"\(분야 1\) 5251\.307/ 식품분석실험 5251\.406/ 식품가공 및 공학실험 \(분야 2\) 5251\.303/ 식품미생물실험 5251\.411/ 식품위생학실험 \(분야 3\) 5251\.403/ 식품생물공학실험 5251\.408/ 식품생화학실험"
                           r".{0,200}분야를 달리하여, 2개 이상의 실험교과목을 반드시 수강", KEEPS)},
    "book": {"food-core": (2025, 2026)},
}

BIOMATERIALS = {
    "new": [after("bm-core", row("bm-thesis", "thesis", "single parallel", "졸업논문: 공개 발표와 심사를 거쳐 합격해야 함. 심사는 학칙과 농업생명과학대학 학사학위논문심사 시행 지침을 따름"), findings.ALL, _CALS_THESIS)],
    "asked": {"졸업논문 여부": None},
}

_STUDIO, _SEMINAR = findings.courses("M1707.000300 졸업작품스튜디오 1 3; M1707.000400 졸업작품스튜디오 2 3"), findings.courses("M1707.001000 졸업논문 세미나 1 3; M1707.001100 졸업논문 세미나 2 3")
LANDSCAPE = {
    "rows": {"la-studio-thesis": [
        {"years": (2022, 2026), "status": "부분", "min_count": 1, "courses": [*_STUDIO, *_SEMINAR], "auto": "shape",
         "text": "졸업작품 또는 졸업논문: 졸업작품스튜디오 1, 2와 졸업논문 세미나 1, 2 중 한쪽을 모두 이수하고 결과물 제출",
         "extra": {"paths": [{"name": " + ".join(c["name"] for c in cs), "codes": [c["code"] for c in cs], "courses": cs} for cs in (_STUDIO, _SEMINAR)]}},
        {"years": (2019, 2021), "status": "부분", "min_count": 2, "min_credits": 6, "courses": _STUDIO, "text": "졸업작품: 졸업작품스튜디오 1, 2를 이수하고 결과물 전시"},
    ]},
    "says": {"la-studio-thesis": (r"졸업작품스튜디오1과 2(를 수강한 후 그 결과물을 졸업작품으로 전시해야 한다| 또는 졸업논문 세미나 1과 2를 수강하고 그 성과물을 도출해야 한다)", KEEPS)},
}

FORESTRY = {
    "rows": {
        "forestenv-thesis": {"min_count": 1, "note": None, "text": "졸업논문: 산림환경학연구(1학점, 전공선택)를 이수하고, 졸업하는 학기의 직전 학기에 논문을 발표해 지도교수와 참석 교수 과반의 합격을 받아야 함"},
        "forestenv-grad-course": {"type": "rule", "status": "확인", "text": "대학원 과목은 3학년부터 전공주임 승인을 받아 수강할 수 있고, 학사 학점이나 석사 학점 중 한쪽으로만 인정"},
    },
    "new": [after("forestenv-intro", row("forestenv-accepted", "rule", "single parallel",
                                         "다른 전공 과목은 통계 인공지능 개론 및 실습(2025학년도까지는 통계학개론 및 실습)만 전공선택으로 인정", "M2179.007700 통계 인공지능 개론 및 실습 3 ~ 500.301A"))],
    "says": {"forestenv-thesis": r"전공선택 교과목 <산림과학개론>, <산림환경학연구> 이수 필수",
             "forestenv-accepted": r"타전공 교과목 중 <통계(학개론| 인공지능 개론) 및 실습>만 전공 선택으로 인정"},
}

_EMS_SCOPE = {"type": "rule", "courses": findings.courses("5272.201 응용공학수학 1 3"), "text": "전공으로 인정되는 다른 학과 과목: 농업생명과학대학(농경제사회학부와 농산업교육 제외), "
              "자연과학대학, 공과대학의 전공 과목은 3학점까지. 응용공학수학 1도 인정"}
# 홈페이지의 표준이수형태는 2023년 기준이고 지금도 그대로다
ENVIRONMENTAL_MATERIALS = {"split": (2023,), "rows": {"ems-elective-scope": [{"years": (2023, 2026), **_EMS_SCOPE, "status": "확인", "note": None}, _EMS_SCOPE]}}

WORKFORCE = {"rows": {"vewd-core": {"note": None}}, "says": {"vewd-core": r"주전공 50학점 이상 \(전필 20학점, 전선 30학점\)"}}

APPLIED_BIOLOGY = {
    "rows": {"ab-elective-scope": {"years": (2024, 2026), "text": "농업생명과학대학 공통 과목(다른 전공의 전공탐색 과목 제외)과 응용생명화학전공 이수표준형태의 과목은 18학점까지 전공선택으로 인정"}},
    "says": {"ab-elective-scope": r"농업생명과학대학 공통과목\(타전공탐색과목 제외\) 및 응용생명화학 전공과목 이수표준형태에 제시된 과목 수강 시, ?18학점 이내에서 전선으로 인정"},
}

APPLIED_LIFE_CHEMISTRY = {"new": [after("alc-core", row("alc-thesis", "thesis", "single parallel", _CALS_PAPER), findings.ALL, _CALS_THESIS)]}

BIOSYSTEMS = {
    "rows": {"bse-minor": {"years": (2019, 2021), "min_count": 8, "min_credits": 24, "courses_of": "bse-core", "text": "부전공 전공필수 8과목 24학점"}},
    "says": {"bse-minor": r"부전공이나 연계전공으로 이수하고자 하는 경우에는“전공필수 교과목\(24학점\)”중에서 24학점 이상을 이수하여야 한다"},
}


# ---------------------------------------------------------------- 사범대학

def _either(list_: str) -> list[dict]:
    """findings.courses 와 같고, '~' 뒤의 번호는 그 자리에 인정될 뿐 다른 과목이다(or_codes). 그냥 '~' 로 적으면 앱이 그 과정 어디서나 두 번호를 같은 과목으로 잇는다"""
    return [{**c, "or_codes": list(c["alt_codes"])} if c.get("alt_codes") else c for c in findings.courses(list_)]


def _basic(text: str, count: int, credits: int | None, groups: list[tuple], **extra) -> dict:
    """기본이수와 교과교육처럼 교원자격으로 묶이는 줄. groups: (분야, 최소 과목 수, 과목)"""
    return {"text": text, "min_count": count, "min_credits": credits, "note": None,
            "extra": {**extra, "groups": [{"name": n, "min_count": k, "courses": _either(cs)} for n, k, cs in groups]}}


def _abroad(credits: int, major: int, text: str, lang: str = "any") -> dict:
    """외국어 진행 강좌 줄(확인되지 않음으로 적혀 있던 것). major: 그 가운데 전공 학점"""
    return {"status": "부분", "text": text, "min_credits": credits, "foreign": {"lang": lang, "min_credits": credits, "major_credits": major}, "note": None, "extra": None, "src": ()}


_BOOK_2024 = findings._doc("서울대학교, 2024 전공별 교과목(학사과정)", "https://www.snu.ac.kr/webdata/uploads/kor/file/2025/04/Undergraduate_Course_List_2024.pdf",
                           "사범대학 709. 독어교육과 pp.97-98(복수전공 이수규정)", "2026-12-24")
_GER_ED_DOUBLE = "복수전공 필수 12과목 36학점: 전공필수 11과목 33학점과 독어교재연구 및 지도법"
_GER_ED_LATE = "늦으면 장학금과 학과 지원 프로그램에서 불이익이 있을 수 있으나, 졸업하는 학기에 제출해도 졸업할 수 있음"


def _ger_ed_test(years: tuple, text: str) -> dict:
    return after("edu-ger-thesis-unknown", row("edu-ger-cert", "other", "single parallel", "독일어 자격증: " + text), years)


GERMAN_EDUCATION = {
    "split": (2022,),
    "rows": {
        "edu-ger-core": {"text": "전공필수 6과목 18학점", "note": None},
        "edu-ger-basic": _basic("기본이수 7과목 21학점 이상: 필수 6과목과, 독어텍스트강독이나 학습독작문 중 1과목", 7, 21, [
            ("필수 6과목", 6, "700.123 독일문화와 생활 3; 700.124 기초독문법 3; 709.203A 기초독어회화실습 3; 709.304B 독어학입문 3; M0000.007200 독일문학사 3; 709.232 독일문학의 이해 3"),
            ("독어텍스트강독, 학습독작문", 1, "709.429B 독어텍스트강독 3; 709.222A 학습독작문 3")]),
        "edu-ger-subjedu": {"type": "major_required", "note": None, "text": "교과교육 4과목 12학점: 독어교재연구 및 지도법, 독문학교수법, 독어교육론, 독어교육세미나-논리 및 논술"},
        "edu-ger-foreign-unknown": _abroad(9, 3, "외국어 진행 강좌 9학점 이상(전공인 기초독어회화실습 3학점 포함)"),
        "edu-ger-thesis-unknown": {"years": (2024, 2026), "status": "부분", "extra": None, "src": (), "text": "졸업논문: 논문을 제출하고 졸업논문 발표회에 참석"},
        "edu-ger-double": [
            {"years": (2024, 2024), "status": "확인", "min_count": 12, "min_credits": 36, "note": None, "text": _GER_ED_DOUBLE, "src": (_BOOK_2024,)},
            {"min_count": 12, "min_credits": 36, "note": None, "text": _GER_ED_DOUBLE + "(2024년 전공별 교과목 목록 기준)"}],
        "edu-ger-minor": {"min_credits": 15, "sum": None, "name": "부전공 필수", "note": None, "text": "부전공 필수: 전공필수 15학점 이상. 어느 과목이 전공필수로 인정되는지는 공개된 자료에서 확인되지 않음"},
    },
    "new": [
        _ger_ed_test((2019, 2020), "ZD(B1 수준)에 합격해야 졸업할 수 있음"),
        _ger_ed_test((2021, 2021), "B1에 합격해야 졸업할 수 있음"),
        _ger_ed_test((2022, 2023), "B1에 합격해야 졸업할 수 있음. 고등학교 때 독일어를 배워 B1이 이미 있으면 B2에 합격해야 함"),
        _ger_ed_test((2024, 2025), "3학년 1학기 전에 B1 취득. 입학 전에 A2나 B1을 취득했으면 4학년 1학기 전까지 B2 취득. " + _GER_ED_LATE),
        _ger_ed_test((2026, 2026), "3학년 1학기 전에 B1, 4학년 1학기까지 B2 취득. " + _GER_ED_LATE),
        after("edu-ger-core", row("edu-ger-outside", "rule", "single parallel", "다른 학과의 독어, 독일문화, 독문학 과목은 2025학년도 1학기부터 전공선택이 아닌 일반선택으로만 인정"),
              findings.ALL, findings._genie(2025, 2026)),
    ],
    "asked": {"주전공 전공필수가 12학점인지": None, "교과교육 4과목 지정": None, "졸업논문·시험 여부": "2023학번까지의 졸업논문 요건(2024학년도 글부터 적혀 있음)", "2025학번 변경 사항": None,
              "2022 목록까지": "복수전공 필수 33학점(2024 목록)이 다른 학번에도 같은지"},
    "says": {
        "edu-ger-core": r"전공필수과목 709\.203A.{0,20}M0000\.007200.{0,15}709\.304B.{0,15}709\.427.{0,15}M1853\.000500.{0,15}709\.317B",
        "edu-ger-basic": [r"기본이수 7과목 21학점 이상", r"2과목 중 택 1 가능.{0,30}709\.429B 독어텍스트강독 또는 709\.222A 학습독작문|2과목 중 택 1 가능 709\.232 독일문학의 이해 709\.429B 독어텍스트강독 또는 709\.222A"],
        "edu-ger-subjedu": r"4과목 필수.{0,20}M1853\.000400 독어교재연구 및 지도법 709\.427 독문학교수법 M1853\.000500 독어교육론 709\.317B",
        "edu-ger-foreign-unknown": r"전공 3학점\(기초독어회화실습\) 포함하여 외국어진행강좌 총 9학점 수강",
        "edu-ger-thesis-unknown": r"졸업논문 제출 - 졸업논문 발표회 참석",
        "edu-ger-cert": r"졸업하려면 (ZD에 합격|B1에 합격|어학자격증에 합격해야 함\(23학 부터는|B1\(고등학교 때까지|어학자격증에 합격해야 함 - (23학번 이전|24학번 부터|26학번부터))",
    },
}

# 전공필수가 학번마다 다르다(2019~2020학번 15과목, 2021 13, 2022 14, 2023 13, 2024학번부터 11과목). 2024학번까지의 옛 과목은 2024년 2학기가 마지막이다
_FR_ED = ("708.236A 프랑스어학습문법 2 3; 708.304A 프랑스문학개관 1 3; 708.305A 프랑스문학개관 2 3; 708.333A 프랑스어교과교육론 1 3; 708.334A 프랑스어교과교육론 2 3; "
          "M1851.000400 프랑스어 교재 분석 및 지도법 3; 708.338A 프랑스어교과논리 및 논술 3; 708.240 프랑스언어학의 이해 2 3; 708.424 프랑스어쓰기지도법 2 3; "
          "708.341 프랑스어회화연습 3 3; 708.342 프랑스어회화연습 4 3; ")
_FR_ED_BASE2, _FR_ED_GRAM1, _FR_ED_SOUND2 = "700.142 프랑스어기초문법 2 3; ", "708.235A 프랑스어학습문법 1 3; ", "M1851.001100 프랑스어 발음 및 듣기 지도법 2 3; "
_FR_ED_NEW = ("M1851.001900 프랑스어 어휘와 문법 3; M1851.002000 프랑스 현대문학강독 3; M1851.002100 심화프랑스어회화 1 3; M1851.002200 심화프랑스어회화 2 3; M1851.002300 프랑스어교과교육론 3; "
              "M1851.002500 프랑스어 발음 및 듣기 지도법 3; M1851.002800 프랑스언어학의 이해 3; M1851.002900 프랑스어 데이터와 언어학 3; 708.304A 프랑스문학개관 1 3; "
              "708.338A 프랑스어교과논리 및 논술 3; M1851.000400 프랑스어 교재 분석 및 지도법 3")
_FR_ED_MOVE = "2025학년도에 과목이 개편되어, 아직 이수하지 않은 과목을 어느 과목으로 대신하는지는 공개된 자료에서 확인되지 않음"
_FR_ED_LIST = ("프랑스어 어휘와 문법, 프랑스 현대문학강독, 심화프랑스어회화 1, 심화프랑스어회화 2, 프랑스어교과교육론, 프랑스어 발음 및 듣기 지도법, 프랑스언어학의 이해, 프랑스어 데이터와 언어학, "
               "프랑스문학개관 1, 프랑스어교과논리 및 논술, 프랑스어 교재 분석 및 지도법")


def _fr_ed_core(years: tuple, count: int, list_: str) -> dict:
    return {"years": years, "status": "부분", "note": None, "min_count": count, "min_credits": 3 * count, "courses": findings.courses(list_),
            "text": f"전공필수 {count}과목 {3 * count}학점. {_FR_ED_MOVE}"}


def _fr_ed_practice(years: tuple, theory: str, more: str = "") -> dict:
    return after("edu-fr-thesis", row("edu-fr-practicum-pre", "rule", "single parallel",
                                      f"학교현장실습: {theory} 실습을 나가기 직전 학기까지 이수하고, 프랑스어 교재 분석 및 지도법은 실습을 나가는 학기에 수강{more}"), years)


FRENCH_EDUCATION = {
    "split": (2022,),
    "rows": {
        "edu-fr-core": [
            _fr_ed_core((2019, 2020), 15, "700.141A 프랑스어기초문법 1 3; " + _FR_ED_BASE2 + _FR_ED_GRAM1 + "708.239 프랑스언어학의 이해 1 3; " + _FR_ED),
            _fr_ed_core((2021, 2021), 13, _FR_ED_BASE2 + _FR_ED_SOUND2 + _FR_ED),
            _fr_ed_core((2022, 2022), 14, _FR_ED_BASE2 + _FR_ED_GRAM1 + _FR_ED_SOUND2 + _FR_ED),
            _fr_ed_core((2023, 2023), 13, _FR_ED_GRAM1 + _FR_ED_SOUND2 + _FR_ED),
            {"years": (2024, 2024), "status": "부분", "note": None, "also": ("double",), "min_count": 11, "min_credits": 33, "courses": findings.courses(_FR_ED_NEW), "text": "전공필수 11과목 33학점",
             "src": (findings.FRED,)},
            {"years": (2025, 2026), "note": None, "text": "전공필수 11과목 33학점"}],
        "edu-fr-double": [
            {"years": (2024, 2024), **findings.whole("double", 52, "복수전공 52학점 이상(전공필수 포함). 전공필수는 복수전공에 진입한 해의 신입생 기준을 따름", src=(findings.FRED,))},
            {"years": (2019, 2023), "text": f"복수전공 필수: 복수전공에 진입한 해의 신입생 전공필수와 같음. 2024년부터 진입하면 11과목 33학점({_FR_ED_LIST})"}],
        "edu-fr-subjedu": {"years": (2024, 2024), "note": None, "courses": findings.courses(
            "M1851.002300 프랑스어교과교육론 3; 708.338A 프랑스어교과논리 및 논술 3; M1851.000400 프랑스어 교재 분석 및 지도법 3; M1851.002700 프랑스어 쓰기 지도법 3; M1851.002400 프랑스어 교수법 3"),
            "text": "교과교육 3과목 8학점 이상(학과가 지정한 과목 목록은 확인되지 않음). 해당할 것으로 보이는 과목: 프랑스어교과교육론, 프랑스어교과논리 및 논술, 프랑스어 교재 분석 및 지도법, "
                    "프랑스어 쓰기 지도법, 프랑스어 교수법"},
        # 2024 전공별 교과목 책자와 지금 홈페이지 교과과정의 글이 같다
        "edu-fr-elective-credit": [{"years": (2024, 2026), "type": "rule", "status": "확인", "note": None}, {"type": "rule"}],
        "edu-fr-foreign-unknown": _abroad(9, 6, "외국어 진행 강좌 9학점 이상(전공 6학점 포함)"),
    },
    "new": [
        _fr_ed_practice((2019, 2023), "프랑스어교과교육론 1과 2는"),
        _fr_ed_practice((2024, 2024), "프랑스어교과교육론은"),
        _fr_ed_practice((2025, 2026), "프랑스어교과교육론은", ". 7학기 이상 등록하고 98학점 이상을 이수해야 신청할 수 있음"),
    ],
    "asked": {"2025학번 전공필수 목록": None, "옛 전필이 목록": None},
    "says": {
        "edu-fr-core": r"전공필수\((45학점\) 프랑스어기초문법1,2|39학점\) 프랑스어기초문법2|42학점\) 프랑스어기초문법2|39학점\) 프랑스어학습문법1,2|33학점\) 프랑스 현대문학강독)",
        "edu-fr-foreign-unknown": r"외국어진행강의 전공 6학점 포함하여 9학점 의무수강",
        "edu-fr-practicum-pre": [r"실습 나가기 직전 학기까지 (모두 )?이수해야 ?함", r"실습 나가는 학기에 수강"],
    },
}

SOCIAL_EDUCATION = {
    "split": (2026,),
    "rows": {
        "edu-soc-core": [{"years": (2019, 2022), "note": None, "text": "전공필수 14과목 42학점"}, {"years": (2023, 2023), "note": None, "text": "전공필수 12과목 36학점"}],
        "edu-soc-foreign-unknown": _abroad(6, 3, "외국어 진행 강좌 6학점 이상(사회교육과 전공 3학점 포함)"),
        "edu-soc-thesis-unknown": {"status": "부분", "text": "졸업논문: 졸업하는 학기에 제출", "extra": None, "src": ()},
        "edu-soc-minor": {"years": (2019, 2023), **findings.sure("부전공 30학점 이상: 전공필수 과목에서 이수", min_credits=30, courses_of="edu-soc-core", name="부전공 전체 학점", src=(findings.SOC_MULTI,))},
    },
    "new": [
        after("edu-soc-core", row("edu-soc-writing", "major_required", "single parallel", "사회과 논리 및 논술 2학점 필수", "M1855.000500 사회과 논리 및 논술 2", 1, 2)),
        after("edu-soc-thesis-unknown", row("edu-soc-survey", "other", "single parallel", "사회조사 발표: 해마다 2학기에 진행하고 보통 3학년 2학기에 발표. 발표하지 않으면 졸업할 수 없음"), (2019, 2025)),
        after("edu-soc-thesis-unknown", row("edu-soc-survey", "other", "single parallel",
                                            "사회조사: 발표를 포함해 3회 이상 참석. 해마다 2학기에 진행하고 보통 3학년 2학기에 발표. 발표하지 않으면 졸업할 수 없음"), (2026, 2026)),
    ],
    "asked": {"졸업논문, 졸업시험 여부": None, "전필에서 빠진 학번": None},
    "says": {
        "edu-soc-core": r"전공필수 과목 이수: (14개 과목, 42학점|12개 과목, 36학점)",
        "edu-soc-writing": r"사회과 논리 및 논술\W{0,3}\(2학점\) 필수 이수",
        "edu-soc-foreign-unknown": r"외국어진행강의 6학점 이상을 이수 하되, 3학점은 사회교육과 전공 과목으로 이수",
        "edu-soc-thesis-unknown": r"졸업논문 미제출자 졸업불가\(졸업학기에 제출\)",
        "edu-soc-survey": r"사회조사 미발표자 졸업불가\(매해 2학기 진행, 통상 3학년 2학기 재학생이 발표\)( - 사회조사 발표 포함 3회 이상 참석)?",
    },
}

# 2022학번부터 전공필수의 동아시아사가 근대사에서 고중세사로 바뀌었다(학과 글). 기본이수 분야의 과목은 해마다의 글, 2025학번부터는 학과 홈페이지를 따른다
_HIS_ED_NOW = findings._doc("역사교육과, 학사규정 > 25학번부터", "https://histoedu.snu.ac.kr/25학번부터/", "교육부 지정 기본이수과목", "2026-12-24")
_HIS_ED_READ = "712.202 국사교육강독 3; M1858.000200 아시아사교육강독 3; 712.201 서양사교육강독 3"
_HIS_ED_KOREA = "712.211 한국고대사 3; 712.311 한국중세사 3; 712.312 한국근세사 3; 712.215 한국근대사 3"
_HIS_ED_TOPICS = ("M1858.001000 한국사 자료탐구 3; M1858.000900 한국의 정치사상과 제도 3; 712.316 한국사회경제사 3; 700.322A 한국문화사 3; 712.223 아시아지역사특강 3; M1858.000700 동아시아사상사 3; "
                  "712.302A 역사와 역사교육 3; M0000.028700 세계사의 이해 3; M1858.000800 역사연구의 새로운 동향 3")
_HIS_ED_CULTURE = "700.322A 한국문화사 3; 712.316 한국사회경제사 3"


def _his_ed_basic(years: tuple, count: int, world: str, modern: str, **kw) -> dict:
    return {"years": years, **kw, **_basic(f"기본이수: 여섯 분야에서 1과목 이상씩{f', 모두 {count}과목 이상' if count > 6 else ''}", count, None, [
        ("역사교육론", 1, "712.301 역사교육론 3"), ("역사학방법론", 1, _HIS_ED_READ), ("분야사", 1, _HIS_ED_CULTURE), ("한국사", 1, _HIS_ED_KOREA), ("세계사", 1, world), ("현대사", 1, modern)])}


HISTORY_EDUCATION = {
    "split": (2022,),
    "rows": {
        "edu-his-core": [
            {"years": (2019, 2021), "extra": None, "note": None, "text": "④ 전공필수 18학점: 한국고대사, 동아시아근대사, 서양고대사, 한국근세사, 역사교육론, 역사논문세미나. "
                                                                                "동아시아근대사는 2022년 1학기까지만 열려, 이수하지 않았으면 대신할 과목을 학과에 확인 필요", "courses": findings.courses(
                "712.211 한국고대사 3; M1858.000300 동아시아근대사 3; 712.231 서양고대사 3; 712.312 한국근세사 3; 712.301 역사교육론 3; M1858.001100 역사논문세미나 3")},
            {"years": (2022, 2022), "extra": None, "note": None, "text": "④ 전공필수 18학점: 한국고대사, 동아시아고중세사, 서양고대사, 한국근세사, 역사교육론, 역사논문세미나", "courses": findings.courses(
                "712.211 한국고대사 3; M1858.001200 동아시아고중세사 3; 712.231 서양고대사 3; 712.312 한국근세사 3; 712.301 역사교육론 3; M1858.001100 역사논문세미나 3")}],
        "edu-his-period": [  # 현대사 하나를 꼭 넣으라는 말은 2025학번 글부터 있다
            {"years": (2019, 2021), "auto": "shape", "extra": None, "note": None, "text": "⑤ 시대사 4과목 12학점. 동아시아중세사와 동아시아현대사는 2022년까지 열렸고, 2023년부터 열린 동아시아근세사와 동아시아근현대사도 함께 인정"},
            {"years": (2022, 2022), "auto": "shape", "extra": None, "note": None, "text": "⑤ 시대사 4과목 12학점", "without": ("M1858.000100", "M1858.000500")},
            {"years": (2023, 2024), "auto": "shape", "extra": None, "note": None, "status": "부분", "src": (), "text": "⑤ 시대사 4과목 12학점"}],
        "edu-his-topical": {"years": (2019, 2022), "auto": "shape", "note": None, "courses": [], "text": "⑥ 분류사 및 특수사 4과목 12학점(한국문화사, 한국사회경제사 중 1과목 필수)", "extra": {"groups": [
            {"name": "분류사 및 특수사", "courses": findings.courses(_HIS_ED_TOPICS)},
            {"name": "한국문화사, 한국사회경제사", "min_count": 1, "also": True, "courses": findings.courses(_HIS_ED_CULTURE)}]}},
        "edu-his-elective-credit": [
            {"years": (2019, 2024), "status": "부분", "src": (), "note": None, "text": "인문대학 역사학부(한국사학, 동양사학, 서양사학전공)와 고고미술사학과의 전공 과목은 2과목까지 분류사로 인정"},
            {"years": (2025, 2026), "status": "부분", "src": (), "note": None,
             "text": "인문대학 역사학부(한국사학, 동양사학, 서양사학전공)와 고고미술사학과의 전공 과목은 2과목까지 분류사 및 특수사로 인정. 역사교육과 과목과 이름이 같으면 제외"}],
        "edu-his-moe-basic": [
            _his_ed_basic((2019, 2022), 7, "M1858.000100 동아시아중세사 3; M1858.001200 동아시아고중세사 3; 712.232 서양중세사 3; M1858.000300 동아시아근대사 3; M1858.001300 동아시아근세사 3; 712.233B 서양근대사 3",
                          "712.317 한국현대사 3; M1858.000500 동아시아현대사 3; M1858.001400 동아시아근현대사 3; 712.332A 20세기현대사 3"),
            _his_ed_basic((2023, 2024), 7, "M1858.001200 동아시아고중세사 3; 712.231 서양고대사 3; 712.232 서양중세사 3; 712.233B 서양근대사 3",
                          "712.317 한국현대사 3; M1858.001400 동아시아근현대사 3; 712.332A 20세기현대사 3"),
            _his_ed_basic((2025, 2026), 6, "M1858.001200 동아시아고중세사 3; M1858.001300 동아시아근세사 3; 712.231 서양고대사 3; 712.232 서양중세사 3; 712.233B 서양근대사 3",
                          "712.317 한국현대사 3; M1858.001400 동아시아근현대사 3; 712.332A 20세기현대사 3", status="확인", sources=(_HIS_ED_NOW,))],
    },
    "asked": {"교육부 기본이수 교과군별 과목 대응": None},
    "says": {
        "edu-his-core": r"전공필수( 10과목\(29학점\))? - 국사교육강독, (동양사|동아시아사|아시아사)교육강독, 서양사교육강독, 역사적사고와논술, 역사교육론, 한국고대사, 한국근세사, 서양고대사, 동아시아(근대사|고중세사), 역사논문세미나",
        "edu-his-period": r"시대사 4과목(\(12학점\))? 이상 - 한국중세사, 한국근대사, 한국현대사, 동아시아(중세사, 동아시아현대사|근세사, 동아시아근현대사), 서양중세사, 서양근대사",
        "edu-his-topical": [r"분류사( 및 특수사)? 4과목(\(12학점\))? 이상", r"한국문화사와 한국사회경제사 중 한 과목 필수"],
        "edu-his-elective-credit": r"고고미술사학과 전공과목 중 2과목까지 (분류사 전공으로 인정|전공 과목의 분류사 및 특수사 영역으로 인정)",
        "edu-his-moe-basic": r"교육부지정 기본이수과목 6분야에서 각각 한 과목이상씩 총 7과목 이상",
    },
}

MATHEMATICS_EDUCATION = {
    "new": [
        after("edu-math-thesis", row("edu-math-outside", "rule", "single parallel", "전공선택 인정: 수리과학부와 통계학과 과목 중 수학교육과에 없는 과목만 9학점까지. 수강신청 전에 학과장의 승인을 받아야 함")),
        after("edu-math-thesis", row("edu-math-grad-course", "rule", "single parallel", "대학원 과목은 4학년만 담당교수의 승인을 받아 한 학기에 1과목을 수강할 수 있고, 일반선택으로만 인정")),
    ],
    "says": {
        "edu-math-outside": r"자연대 학점 인정 : 수리과학부, 통계학과 개설 교과목 중 .{0,40}총 9학점까지 인정\(수강 신청 이전에 학과장 승인 필요\)",
        "edu-math-grad-course": r"대학원 개설 교과목 수강 : 4학년에 한하여 담당교수의 승인을 받은 경우 한 학기에 한 과목만 수강 가능 일반선택으로 인정\(전공선택 불가\)",
    },
}

# 학번마다의 이수표가 '교직 기본이수'라고 표시한 전공필수 과목. 2019~2026학번이 모두 같다
CHEMISTRY_EDUCATION = {
    "rows": {"edu-chem-basic": {"courses": findings.courses(
        "718.201 유기화학 1 3; 718.202 유기화학 2 3; 718.208 물리화학 1 3; 718.309 물리화학 2 3; 718.214 분석화학 1 3; 718.215 분석화학 2 3; 718.311 무기화학 1 3; 718.312 무기화학 2 3; "
        "718.305 유기화학실험 2; 718.319 물리화학실험 2; 718.308 분석화학실험 2; 718.456 무기화학실험 2; 718.316 화학교육론 3")}},
    "new": [after("edu-chem-thesis", row("edu-chem-linked", "rule", "single parallel", "학석사 연계과정 학생은 졸업논문이 면제되고, 화학연구 1이나 2 대신 과학교육포럼 1이나 2를 1학점 이수"), (2025, 2026))],
    "says": {"edu-chem-linked": r"학석사 연계과정의 학생의 경우, 졸업논문을 면제하고 화학연구1.{0,60}과학교육포럼2\(716\.708\) 1학점 이수"},
}

EARTH_SCIENCE_EDUCATION = {
    "rows": {
        "edu-earth-subjedu": {"type": "major_required", "min_credits": 9, "without": ("700.401A",), "note": None,
                              "text": "교과교육 3과목 9학점: 지구과학교육론, 지구과학 학습지도 및 교재연구, 지구과학실험 및 탐구지도"},
        "edu-earth-thesis": {"note": None, "text": "졸업논문: 심사를 통과하고 제출"},
        "edu-earth-elective-credit": {"type": "rule", "courses": findings.courses("700.401A 과학논리 및 논술 2"), "text": "전공선택 인정: 과학논리 및 논술, 그리고 사범대학 과학교육계열, 수학교육과, "
                                      "자연과학대학, 공과대학 과목 중 학과장이 지구과학 관련 과목으로 인정한 것"},
        "edu-earth-foreign-unknown": {"years": (2019, 2024), **_abroad(9, 3, "영어 진행 강좌 9학점 이상(전공 3학점 포함)", "영어")},
    },
    "asked": {"2025학번 이수규정(게시판 글) 원문": "기본이수 분야별 과목", "2019~2024학번 학과 이수규정": "2023학번 교양 표"},
    "new": [after("edu-earth-core", row("edu-earth-environment", "major_required", "single parallel", "환경지구과학 3학점: 교과구분은 전공선택이지만 반드시 이수", "M1882.000800 환경지구과학 3", 1, 3))],
    "says": {
        "edu-earth-core": [r"교과내용\(12과목, 36학점 이상\) : 모두 이수", r"교과교육\(3과목, 9학점 이상\) : 모두 이수"],
        "edu-earth-environment": r"교과내용\(12과목, 36학점 이상\) : 모두 이수.{0,200}지구과학야외실습, 환경지구과학",
        "edu-earth-subjedu": r"교과교육\(3과목, 9학점 이상\) : 모두 이수 - \[3-1\]지구과학교육론, \[3-2\]지구과학학습지도및교재연구, \[4-1\]지구과학실험및탐구지도",
        "edu-earth-thesis": r"졸업 논문 심사 통과 및 제출",
        "edu-earth-foreign-unknown": r"3학점 이상의 전공교과목을 포함하여 9학점 이상의 영어진행강좌 수강",
    },
}

_ED_MAIN = findings._doc("교육학과, 학부 > 주전공", "https://learning.snu.ac.kr/주전공/", "졸업 신청 항목", "2026-12-24")
EDUCATION = {
    "rows": {"edu-ed-thesis": {"status": "확인", "note": None, "text": "졸업논문: 졸업 요건을 모두 갖추고 졸업논문을 통과해야 졸업을 신청할 수 있음", "sources": (_ED_MAIN,)}},
}

# 2026학년도에 처음 생긴 전공(전입만)이라 입학 연도와 관계없이 2026학년도 글을 따른다. 인턴십은 아직 열린 적이 없어 번호가 없다
LEARNING_SCIENCES = {
    "rows": {
        "edu-lsci-core": {"status": "확인", "note": None, "sources": (findings._genie(2026),)},
        "edu-lsci-credits-unknown": {"text": "졸업 학점과 복수전공, 부전공 학점: 공개된 자료에서 확인되지 않음"},
    },
    "new": [after("edu-lsci-core", row("edu-lsci-intern", "major_required", "single parallel", "전공필수: 융합학습과학 인턴십 3학점. 아직 개설된 적이 없음", credits=3), findings.ALL, findings._genie(2026))],
}

# 2020학번까지의 내규는 2019~2021학년도 글에 통째로 있고, 2021학번부터의 내규는 홈페이지 표(findings.PE_RULE)에 있다
_PE_THEORY_A = "722.205A 체육사·철학 3; 722.329A 스포츠사회학 3; 722.247A 무용교육 3; 722.210A 여가레크리에이션 3"
_PE_THEORY_B = "722.301 운동생리학 3; 722.341 운동역학 3; 722.244A 건강교육 3; 722.230B 체육측정평가 3; M1886.002400 운동학습및심리 3 ~ M1886.002300 M1886.004100 M1886.004200; 722.400 특수체육 3"
_PE_THEORY_C = "722.205A 체육사·철학 3; 722.329A 스포츠사회학 3; 722.230B 체육측정평가 3; M1886.002300 운동학습및심리-스포츠심리 3 ~ M1886.004100"
_PE_THEORY_D = "722.301 운동생리학 3; 722.341 운동역학 3; 722.400 특수체육 3; 722.244A 건강교육 3; M1886.002400 운동학습및심리-운동학습 3 ~ M1886.004200"
_PE_SIX = r"\[운동생리학\(3\), 운동역학\(3\), 체육측정평가\(2\), 건강교육\(2\), 운동학습 및 심리\(3\), 특수체육\(2\)\] 중 5과목"
PHYSICAL_EDUCATION = {
    "credits": [((2025, 2026), {}, {"single": "확인", "parallel": "확인"}, (findings.PE_RULE,))],
    "rows": {
        "edu-pe-activity": {"years": (2019, 2020), "status": "부분", "text": "특별활동 5회 이상(교양 체육 1, 2 포함)"},
        "edu-pe-practical-total": {"years": (2019, 2020), "courses": [*findings.PE_PRACTICE, *findings.courses("051.001 체육 1 1; 051.002 체육 2 1")], "text": "전공 실기 21학점 이상(실기 전공필수, 특별활동, 계절 스포츠, 교양 체육 1, 2 포함)"},
        "edu-pe-theory-b": {"years": (2019, 2020), "extra": None, "courses": _either(_PE_THEORY_B), "text": "6과목 중 5과목: 운동생리학, 운동역학, 건강교육, 체육측정평가, 운동학습및심리, 특수체육"},
        "edu-pe-foreign": {"years": (2019, 2020), "status": "부분"},
        "edu-pe-basic": [
            {"years": (2019, 2020), **_basic("기본이수: 이론 4과목 중 3과목, 이론 6과목 중 5과목, 실기 3과목", 11, None, [
                ("체육사·철학, 스포츠사회학, 무용교육, 여가레크리에이션", 3, _PE_THEORY_A), ("운동생리학, 운동역학, 건강교육, 체육측정평가, 운동학습및심리, 특수체육", 5, _PE_THEORY_B),
                ("실기", 3, "722.202A 육상 1(트랙) 1; 722.203B 기계체조 1(마루운동) 1; 722.204 수영 1 1")])},
            {"years": (2021, 2026), "status": "확인", "src": (findings.PE_RULE,), **_basic("기본이수 7과목 21학점: 체육사·철학 등 4과목 중 3과목, 운동생리학 등 5과목 중 4과목", 7, 21, [
                ("체육사·철학, 스포츠사회학, 체육측정평가, 스포츠심리학", 3, _PE_THEORY_C), ("운동생리학, 운동역학, 특수체육, 건강교육, 운동학습 및 제어", 4, _PE_THEORY_D)])}],
        "edu-pe-minor": {"note": None, "text": "부전공 21학점. 학과가 낸 이수규정에는 부전공이 '해당사항 없음'으로 적혀 있음"},
    },
    "asked": {"특별활동 횟수": None, "두 과목을 다 들었을 때": None},
    "new": [after("edu-pe-theory-b", row("edu-pe-outside", "rule", "single parallel", "다른 학과의 과목은 전공으로 인정하지 않음"))],
    "says": {
        "edu-pe-activity": r"체육1.2를 포함해 특별활동, 평생스포츠 등 5번 이상을",
        "edu-pe-season": r"여름계절스포츠과목\(요트, 윈드서핑, 스쿠버다이빙 중 택 1\)과 겨울계절스포츠과목\(스키, 스노보드 중 택 1\)을 각 1회씩",
        "edu-pe-practical-total": r"전공 실기과목 총21학점 이상을 必히 이수한다\.\(체육1.2, 특별활동, 평생스포츠 포함\)",
        "edu-pe-theory-b": _PE_SIX,
        "edu-pe-foreign": r"전공교과목 2학점을 포함하여 10학점 이상의 외국어 진행 강좌를",
        "edu-pe-basic": [r"무용교육\(2\), 여가레크리에이션\(2\)\] 중 3과목", _PE_SIX, r"운동실기 \[육상1\(트랙\), 체조1\(마루운동\), 수영1\]"],
        "edu-pe-outside": r"타학과 교과목 불인정",
    },
}

_GEO_ED_BASIC = [
    ("지리교육론", "M1861.000400 지리교육론 3"), ("자연지리학", "700.132 자연지리학 3"), ("인문지리학", "700.131 인문지리학 3"), ("한국지리", "700.331 한국지리 3"),
    ("세계지리", "700.431 세계지리 3; 713.420 유럽지역연구 3; 713.421 아시아지역연구 3; 713.427 아메리카지역연구 3; M1861.000800 아프리카·오세아니아지역연구 3 ~ 713.426"),
    ("지도학", "700.231 지도학 3; 713.432 지리정보체계와 지리교육 3"), ("도시지리학", "713.303 도시지리학 3"), ("경제지리학", "713.228 경제지리교육론 3"), ("문화·역사지리학", "713.315 문화역사지리학 3"),
    ("지형학", "713.211 지형학원론 3"), ("기후학", "713.214 기후환경론 3"), ("인구지리학", "713.226A 인구지리학개론 3"), ("정치지리학", "713.416 정치지리학개론 3"), ("사회지리학", "713.434 사회지리교육론 3")]
_GEO_ED_ENV = "700.108 환경과 지리 3"


def _geo_ed_basic(years: tuple, env_in: str) -> dict:
    """기본이수 분야. 환경과 지리는 2020학번까지 자연지리학, 2021학번부터 환경지리학 분야다"""
    groups = [(n, 1, f"{cs}; {_GEO_ED_ENV}" if n == env_in else cs) for n, cs in _GEO_ED_BASIC] + ([("환경지리학", 1, _GEO_ED_ENV)] if env_in == "환경지리학" else [])
    return {"years": years, "status": "확인", "src": ({**findings.GEOED_DOC, "locator": "기본이수 분야 표", "accessed": "2026-12-24"},),
            **_basic(f"기본이수 7개 분야 21학점 이상: {len(groups)}개 분야 중 7개 분야에서 1과목 이상씩. 같은 분야의 과목을 여러 개 이수해도 한 분야로 계산", 7, 21, groups, min_groups=7)}


GEOGRAPHY_EDUCATION = {
    "credits": [((2025, 2026), {}, {"single": "확인", "parallel": "확인"}, ({**findings.GEOED_DOC, "locator": "전공 이수 학점", "accessed": "2026-12-24"},))],
    "rows": {"edu-geo-basic": [_geo_ed_basic((2019, 2020), "자연지리학"), _geo_ed_basic((2021, 2026), "환경지리학")]},
    "asked": {"기본이수 분야별 과목 표": None},
}

ETHICS_EDUCATION = {
    "credits": [((2025, 2026), {}, {"single": "확인", "parallel": "확인"}, (findings._doc("윤리교육과, 학부과정", "https://ethics.snu.ac.kr/sub_subject/course01.php", "사범대 공통 교과목 표의 전공 칸", "2026-12-24"),))],
}


# ---------------------------------------------------------------- 생활과학대학, 경영대학, 간호대학, 약학대학, 의과대학, 수의과대학

_CS_RULE = findings._doc("소비자학과(소비자학전공), 졸업요건", "https://consumer.snu.ac.kr/졸업요건/", "졸업논문과 선이수 문장", "2026-12-24")
_CS_LIST = findings._doc("소비자학과(소비자학전공), 교과과정", "https://consumer.snu.ac.kr/교과과정/", "표 아래 ※ 주석(교직 과목)", "2026-12-24")
CONSUMER = {
    "rows": {"cs-thesis": {"status": "확인", "note": None, "src": (_CS_RULE,),
                           "text": "졸업논문: 소비자학연구(3학점)를 수강하고 졸업논문을 작성. 2023학년도 1학기부터 소비자학연구를 수강하려면 소비자학과나 다른 학과의 연구방법론 관련 수업을 먼저 이수해야 함"}},
    "drop": {"cs-elective": findings.ALL},  # 전공 학점 합 줄이 센다. 셈에 없는 말(교직 과목)은 새 줄로
    "new": [after("cs-english", row("cs-teaching", "rule", "single parallel double minor",
                                    "교직과정을 이수하지 않으면 생활과학대학 교직 과목(가정교육론, 가정과교재연구 및 지도법, 가정과논술지도법, 주거생활교육론)은 전공으로 인정하지 않음"), findings.ALL, _CS_LIST)],
}

CHILD_FAMILY = {
    "rows": {"cf-thesis": [{"years": (2022, 2025), "status": "확인", "note": None, "text": "졸업논문: 아동가족학논문작성(1학점) 수강과 실적심사 중 하나를 선택",
                            "min_count": 1, "spare": {"codes": ["M2808.003100"], "cond": "실적심사를 선택하면 이 과목을 수강하지 않아도 돼요."},
                            "src": (findings._doc("아동가족학과(아동가족학전공), 학부 졸업요건", "https://childfamily.snu.ac.kr/under_requirements/", "22~23·24·25학번 칸", "2026-12-24"),)},
                           {"years": (2026, 2026), "note": None, "text": "졸업논문: 아동가족학논문작성(1학점) 수강과 실적심사 중 하나를 선택. 2025학번까지의 기준이며, 2026학번 기준은 공개된 자료에서 확인되지 않음"}]},
    "drop": {"cf-elective": findings.ALL},
}

FOOD_NUTRITION = {
    "rows": {"fn-elective-recog": {"type": "rule", "status": "확인", "note": None, "src": ({**findings.FN_RULE, "locator": "전공선택 인정과목", "accessed": "2026-12-24"},),
                                   "text": "다른 학과 과목의 전공선택 인정: 기초유기화학(886.031)은 3학점을 인정하며 유기화학(352.209)과는 중복해 인정되지 않음. 유전학, 물리화학, 미생물학 등은 학과장이 인정한 것만 9학점까지"}},
    "drop": {"fn-major": findings.ALL},
}

CLOTHING_THESIS = {
    "rows": {"cl-thesis": {"status": "확인", "note": None, "src": ({**findings.CL_DOC, "locator": "졸업논문 및 대체 과제(2023학년도 1학기부터)", "accessed": "2026-12-24"},),
                           "text": "졸업논문(가 방식)과 졸업논문 대체 과제(나 방식) 중 하나. 논문은 1~4명이 함께 쓸 수 있고, 대체 과제는 정해진 교과목을 수강한 뒤 성과물을 제출. "
                                   "전공 24학점 이상을 이수한 뒤 3월 10일이나 9월 10일까지 신청하며, 신청하는 학기 이후 한 학기 이상 남아 있어야 함"}},
    "drop": {"cl-major": findings.ALL},
}

BUSINESS = {
    "rows": {
        "biz-elective": {"type": "rule", "status": "확인", "note": None, "extra": None, "min_credits": None,
                         "text": "전공선택 인정: 전공필수를 최저 이수 학점보다 많이 이수하면 초과 학점은 전공선택으로 인정. 다른 학과의 지정 37과목(경제학부, 통계학과, 수리과학부, 산업공학과, 사회학과, 심리학과, 지리학과)과 "
                                 "연합전공 벤처경영학의 전공필수 과목도 전공선택으로 인정",
                         "more": findings.courses("M1338.000200 벤처창업론 3; M2836.000100 창업론 실습 1 3; M1338.000300 창업론 실습 2 3; M1338.000400 기술 트렌드와 사업기회 분석 3; "
                                                  "M1338.000600 사회적 기업의 창업 3; M2171.001500 창조와혁신 3")},
        "biz-seminar": {"text": "졸업 세미나 2학점. 졸업 세미나를 이수하면 졸업논문을 대신함", "sources": (findings._genie(2019, 2026),)},
        "biz-english-score": {"text": "공인영어성적: 졸업을 신청하는 학기에 영어, 말하기, 쓰기 성적을 모두 제출. 영어는 New TEPS 374점, TOEIC 900점, TOEFL iBT 5점(6점 만점) 이상 중 하나, "
                                      "말하기는 TOEFL iBT 4점, TEPS Speaking 67점, TOEIC Speaking 160점, OPIc IM3 이상 중 하나, 쓰기는 TOEFL iBT 4점, TEPS Writing 67점, TOEIC Writing 160점 이상 중 하나. "
                                      "유효기간이 그 학기 시작일(3월 1일이나 9월 1일) 이후에 끝나는 성적만 인정"},
    },
}

NURSING = {  # 2020~2023학년도 글: 2008학년도 신입생부터 의무. 2024~2026학년도 글: 2021학년도 신입생부터 권장
    "rows": {
        "nur-elective": {"text": "전공선택 9학점 이상. 간호학과 과목만 인정", "more": findings.courses("M2186.001100 헬스케어 서비스 혁신 3")},
        "nur-english": {"years": (2019, 2020), "status": "확인", "note": None, "extra": None, "src": (findings._genie(2020, 2023),), "min_count": 3,
                        "foreign": {"lang": "영어", "min_count": 3, "major_count": 1}, "text": "영어 진행 강좌 3과목 이상(전공 과목 포함)"},
    },
    "drop": {"nur-elective": (2019, 2019), "nur-practicum": findings.ALL, "nur-license": findings.ALL, "nur-english": (2021, 2026)},
    "new": [after("nur-free", row("nur-english-advice", "rule", "single parallel", "영어 진행 강좌는 전공 과목을 포함해 3과목 이상 수강을 권장(필수 아님)"), (2021, 2026), findings._genie(2024, 2026))],
    "says": {"nur-elective": r"전공필수 76학점, 전공선택 9학점"},
}

PHARMACY = {  # 약학과와 제약학과의 글이 같다. 졸업논문심사규정과 실무실습 규정이라 끝나는 때가 없다
    "rows": {"pharm-thesis": {"text": "졸업논문: 5학년 2학기 말에 지도교수를 신청하고, 졸업 예정일 3개월 전에 지도교수의 추천을 받아 제출. 학석사 연계과정 평가에 합격하면 제출 면제"}},
    "new": [after("pharm-thesis", row("pharm-practice", "rule", "single parallel",
                                      "실무실습 1,340시간: 제약산업 140시간, 지역약국 200시간, 병원약국 400시간, 심화약학실습 600시간. 전공필수인 실무실습 1~4와 심화약학실습 1, 2로 이수"))],
    "says": {"pharm-thesis": (r"5학년 2학기 말에 신청을 받아", r"졸업예정일로부터 3개월 전에 논문지도교수의 추천을 받아 졸업논문", r"졸업논문제출은 면제", KEEPS),
             "pharm-practice": (r"제약산업실습 140시간, 지역약국실습 200시간 병원약국실습 400시간, 심화약학실습 600시간", KEEPS)},
}

_PRE_OWN = ("801P.105 바이오창업자들을 위한 마인드세팅과 법 개론 3; 801P.107 의학을 위한 신기술 3; 801P.109 성의학이해 3; 801P.110 한국근현대의학사의 이해 3; 801P.112 바이오연구를 위한 동물실험방법론 3; "
            "801P.113 의료기기 이해를 위한 공학개론 3; M2605.000100 대학생을 위한 지식재산권개요 3; M2605.000400 의대생을 위한 고전읽기 3; M2605.000500 국제의학의 이해 2; M2605.000700 세계예술 속 의학의 이해 2; "
            "M2605.000800 통일의료 2; M2605.001100 의학 전문용어의 길잡이: 원어 어근부터 우리말 용어 제작까지 2; M2605.001300 몸 속으로의 여행: 인체와 수술 2; M2605.001500 의학을 위한 수학응용 3; "
            "M2605.001600 생명과 과학 2; M2605.001700 디지털 데이터 의학개론 2; M2605.001800 의학연구의 실제 1 3; M2605.001900 여성의 건강 2; M2605.002000 사례별 질병 진단의 실제 3; "
            "M2605.002100 의생명과학 논문의 이해 3; M2605.002200 의학연구의 실제 2 3; M2605.002300 사회와 의료현장에서의 리빙랩 3; M2605.002400 의료와 데이터사이언스 3; M2605.002500 바이오헬스케어와 혁신사고 3; "
            "M2605.002600 의료인을 위한 스포츠 리더십 1; M2605.002700 기초의생명과학 2; 300.310 유전학 3; 3346.001 세포분자생물학 3")
_PRE_ELECTIVE = ("전공선택 12학점 이상: 의예과 전공선택 과목과 이공계 대학(자연과학대학, 농업생명과학대학, 공과대학, 수의과대학, 치의학대학원 학사과정){}의 전공과목. "
                 "다른 대학의 교양 과목은 인정하지 않음")
_PRE_DONE = "의예과 수료 기준: 평점 2.0 이상, 심폐소생술 교육, 봉사활동 60시간 이상{}, 인성과 리더십 교육 프로그램 2개 이상, 자기계발 포트폴리오, 독서일기 20편 이상{}"
_PRE_CHOICE = ("의예과 수료 기준(선택): 다음 중 2개 이상. 의예과 CPM 교육과정 20학점 이상(평점 2.0 이상), 인문사회계열 과목 20학점 이상, {}과 연구보고서, {}")
# 예체능 3학점으로 인정하는 과목(의과대학 이수규정 ⑦): 선택교양 '체육'(실기만. 이론 과목은 requirement_accepts.PRACTICE 가 뺀다), '예술실기' 영역의 과목과 예술대학, 곧 미술대학과 음악대학의 교과목.
# '문화와 예술' 영역은 들지 않는다(예체능 과목과 중복인정 불가)
ART_CODES = ("600.", "601.", "602.", "603.", "6101.", "6102.", "6103.", "611.", "6111.", "6121.", "6123.", "6124.", "6125.", "6126.", "613.", "615.",
             "M1765.", "M1766.", "M1767.", "M1773.", "M1774.", "M1775.", "M1782.", "M1783.", "M1788.", "M2182.", "M3388.", "M3389.", "M3411.", "M3412.", "M3418.", "M3419.", "M3420.")
MUSIC_CODES = ("650.", "651.", "652.", "6521.", "6522.", "6531.", "6532.", "6533.", "654.", "6541.", "6542.", "6543.", "6544.", "6545.",
               "M1795.", "M1796.", "M1797.", "M1800.", "M1803.", "M1804.", "M2183.", "M3535.", "M3537.", "T2183.", "M0000.016900")
_PRE_ARTS = {"groups": [{"name": name, "prefixes": list(codes), "area": True} for name, codes in (
    ("체육 실기", ("E43.", "051.", "L0652.")), ("예술 실기", ("E41.", "E42.", "052.", "L0653.")), ("미술대학과 음악대학 과목", (*ART_CODES, *MUSIC_CODES)))]}
PREMED = {
    "rows": {
        "premed-major-required": {"years": (2019, 2020), "text": "전공필수 4과목 11학점", "min_count": 4, "min_credits": 11, "note": None,
                                  "courses": findings.courses("801P.101A 의예과신입생세미나 2; 801P.102 의학입문 3; M2605.000600 의학연구의 이해 3; M2605.001200 자유주제탐구 3")},
        "premed-major-elective": [{"years": (2021, 2023), "text": _PRE_ELECTIVE.format(""), "note": None, "more": findings.courses(_PRE_OWN), "sources": (findings._genie(2021, 2023),)},
                                  {"years": (2024, 2026), "text": _PRE_ELECTIVE.format(", 혁신공유학부"), "note": None,
                                   "more": findings.courses("801P.107 의학을 위한 신기술 3; 801P.112 바이오연구를 위한 동물실험방법론 3; 801P.113 의료기기 이해를 위한 공학개론 3")}],
        "premed-arts": [{"years": (2019, 2020), "extra": _PRE_ARTS, "min_credits": 3, "note": None, "status": "부분", "text": "예체능: 총 74학점 가운데 3학점 이상. 체육은 실기만 인정"},
                        {"years": (2021, 2024), "extra": _PRE_ARTS, "text": "예체능: 총 74학점 가운데 3학점 이상. 체육은 실기만 인정", "sources": (findings._genie(2021, 2024),)},
                        {"years": (2025, 2026), "extra": _PRE_ARTS, "note": None, "text": "예체능: 총 74학점 가운데 3학점 이상. 체육은 실기만 인정"}],
    },
    "new": [
        after("premed-major-required", row("premed-major-elective", "major_elective", "single parallel", _PRE_ELECTIVE.format(""), "801P.108 기초의학통계학 및 실험 3; " + _PRE_OWN, None, 12), (2019, 2020)),
        after("premed-arts", row("premed-completion", "other", "single parallel", _PRE_DONE.format("", "")), (2019, 2023)),
        after("premed-arts", row("premed-completion-2024", "other", "single parallel", _PRE_DONE.format("(재학 중 한 학기는 보라매병원 봉사)", "(한 학기에 5편 이상)")), (2024, 2026)),
        after("premed-arts", row("premed-completion-choice", "other", "single parallel",
                                 _PRE_CHOICE.format("의학연구멘토링 프로그램(2020학년도부터는 의학연구의 실제 과목)", "TEPS 453점이나 TOEFL iBT 100점 이상")), (2019, 2023)),
        after("premed-arts", row("premed-completion-choice-2024", "other", "single parallel",
                                 _PRE_CHOICE.format("의학연구의 실제 과목", "TEPS 453점이나 TOEFL 114점 이상(수료 전 최근 3학기의 유효한 성적)")), (2024, 2026)),
    ],
    "says": {
        "premed-major-required": r"\[전공필수\] 총 11학점 - 의예과신입생세미나\(2\)/ 의학입문\(3\)/ 자유주제탐구\(3\)/ 의학연구의 이해\(3\)",
        "premed-major-elective": r"\[전공선택\] 총 12학점 이상 <의예과 전공>",
        "premed-arts": (r"총 74학점 중 3학점은 예체능 필수\(체육은 실기만 인정\)", KEEPS),  # 2024 전공별 교과목의 이수규정 ⑦, ⑧ '2024학년도 입학생부터 적용한다'
        "premed-completion": [r"심폐소생술 교육을 이수한다", r"60시간 이상의 봉사활동을 수행한다", r"인성, 리더십 교육 프로그램을 2개 이상 이수", r"독서일기를 20편 이상 제출한다\."],
        "premed-completion-2024": (r"심폐소생술 교육을 이수한다", r"재학 중 1학기는 보라매병원 봉사활동 필수", r"독서일기를 20편 이상 제출한다\(단, 한 학기 동안 5편 이상 제출\)", KEEPS),
        "premed-completion-choice": [r"선택 기준\(2개 이상 이수\)", r"인문사회계열 과목을 20학점 이상 이수한다", r"TEPS 453/IBT TOEFL 100점 이상"],
        "premed-completion-choice-2024": (r"선택 기준\(2개 이상 이수\)", r"인문사회계열 과목을 20학점 이상 이수한다", r"TEPS 453/ TOEFL 114점 이상의 영어능력", KEEPS),
    },
}

_VET_1 = findings._doc("수의과대학, 예과 1년 교과과정", "https://vet.snu.ac.kr/prevet1/", "이수학점 표(전공 12, 교양 26)", "2026-12-24")
_VET_2 = findings._doc("수의과대학, 예과 2년 교과과정", "https://vet.snu.ac.kr/prevet2/", "이수학점 표(전공 14, 교양 20, 그 가운데 기타 선택 4)", "2026-12-24")
_VET_GE = findings._doc("수의과대학, 수의예과 공통교육과정 이수기준 정정 안내(2025, 2026학번)", "https://vet.snu.ac.kr/33385", "공지 본문(2026-08-18)", "2026-12-26")
VETERINARY = {
    "credits": [((2026, 2026), {}, {"single": "확인", "parallel": "확인"}, (_VET_1, _VET_2)), ((2025, 2026), {}, {"grad": "확인"}, (_VET_1, _VET_2))],
    "rows": {
        "vetpre-major-required": [{"years": (2023, 2025), "text": "예과 전공필수 11과목 26학점(1학년 12학점, 2학년 14학점)"},
                                  {"years": (2026, 2026), "status": "확인", "note": None, "src": (_VET_1, _VET_2), "text": "예과 전공필수 11과목 26학점(1학년 12학점, 2학년 14학점)"}],
        "vetpre-other-elective": {"years": (2026, 2026), "status": "확인", "note": None, "src": (_VET_2,)},
        "vetpre-ge-expansion": {"years": (2025, 2026), "sources": (_VET_GE,), "text": "지성의 확장 7학점(공감과 공존, 자율과 창의, 예술과 체육, 지식의 세계, 학부생 세미나). 체육 1, 체육 2, 사회봉사 1 권장"},
    },
    "asked": {"이수기준 정정 안내(2025, 2026학번)": None, "2026학번의 예과 전공 학점": None},
}


# ---------------------------------------------------------------- 미술대학

# 전공별 교과목(2022, 2024)의 전공선택 인정과목: '미술대학 각 학과에서 개설하는 전 과목'. 주전공에만 넣는다(다른 미대 학과 학생이 복수전공하면 제 전공 과목이 모두 복수전공으로 세어진다).
# 서양화과는 학과 내규가 서양화과 과목만 인정한다
_ART_CODES = ("600.", "601.", "602.", "603.", "611.", "613.", "6121.", "6123.", "6124.", "6125.", "M1765.", "M1766.", "M1767.", "M1774.", "M1775.", "M1782.", "M1783.", "M1788.", "M2182.",
              "M3388.", "M3389.", "M3411.", "M3412.", "M0000.011300", "M0000.031800")
_ART_ACCEPT = [(findings.ALL, _ART_CODES, ("single", "parallel"))]


def _art_english(text: str = "영어 진행 강좌 6학점 이상(대학영어 포함, 교양과 전공 모두 인정)") -> dict:
    return row("art-english", "other", "single parallel", text, "", None, 6, foreign={"lang": "영어", "min_credits": 6})


_ORI_THEORY = "601.307A 조형론 1 3; 601.308A 조형론 2 3; 601.418 한국회화사 3; 601.417C 근현대동양회화사 3; 600.313 한국근현대회화사 3"
_ORI_PRACTICE = "601.215 신조형 1 2; 601.216 신조형 2 2; 601.305A 벽화기법 1 2; 601.306A 벽화기법 2 2; 601.405A 통합매체 1 2; 601.406A 통합매체 2 2; M0000.031800 통합매체 3 2"
_ORI_STUDIO = "601.317 작품연구: 수묵채색화 3; 601.318 작품연구: 수묵화 3; 601.319 작품연구: 창작과정탐구 3; 601.320 작품연구: 창작과 비평 3"
ORIENTAL_PAINTING = {
    "accept": _ART_ACCEPT,
    "rows": {
        "dong-y2-theory": {"text": "2학년 이론 2과목(6학점): 동양미술사, 한국미술사. 수강편람에는 전공선택으로 적혀 있지만 학과 규정에서는 필수"},
        "dong-elective-scope": {"type": "rule", "text": "전공선택 인정: 미술대학 각 학과에서 개설하는 모든 과목과 지정된 다른 학과 과목(서양현대철학특강 113.462, 동양미학개론 M1262.000400, 동양예술론 100.156, "
                                                        "인류문화와 환경 116.313, 한국의 회화 116.405A, 중국의 회화 116.406A)"},
    },
    "drop": {"dong-y34-dist": findings.ALL},
    "new": [
        after("dong-y2-practice", row("dong-y34-theory", "major_choose", "single parallel", "3~4학년 이론 2과목 이상(6학점)", _ORI_THEORY, 2, 6)),
        after("dong-y2-practice", row("dong-y34-practice", "major_choose", "single", "3~4학년 실기 6과목 이상(12학점): 신조형, 벽화기법, 통합매체. 벽화기법과 통합매체는 반복해서 수강할 수 있음", _ORI_PRACTICE, 6, 12)),
        after("dong-y2-practice", row("dong-y34-practice-parallel", "major_choose", "parallel", "3~4학년 실기 4과목 이상(8학점): 신조형, 벽화기법, 통합매체. 벽화기법과 통합매체는 반복해서 수강할 수 있음",
                                      _ORI_PRACTICE, 4, 8)),
        after("dong-y2-practice", row("dong-y34-studio", "major_choose", "single parallel", "작품연구: 3~4학년에 매 학기 1과목씩 모두 4과목 이상(12학점). 같은 과목을 4개 학기까지 반복해서 수강할 수 있음", _ORI_STUDIO, 4, 12)),
        after("dong-y2-practice", row("dong-exhibit", "thesis", "single parallel", "졸업미전: 4학년에 작품심사 4회. 1학기에 전체 크리틱 2회(3월 말, 5월 말), 2학기에 심사 2회(9월 중순, 11월 초). "
                                      "최종심사를 받는 학기까지 전공 이수 규정을 충족해야 함")),
        after("dong-y2-practice", _art_english()),
        after("dong-elective-scope", row("dong-critique", "rule", "single parallel", "모든 학년이 매 학기 말 과제전에 이미지를 제출하고 크리틱에 반드시 참가")),
    ],
    "says": {
        "art-common-y1-elective": r"아래 과목 중 2과목\(4학점\) 선택이수",
        "dong-y2-theory": [r"600\.225A \* 동양미술사", r"600\.230 \* 한국미술사", r"2학년 이론 2과목, 실기 6과목 이상"],
        "dong-y2-practice": r"2학년 이론 2과목, 실기 6과목 이상",
        "dong-y34-theory": r"3,4학년 이론 2과목 이상, 실기 6과목 이상, 작품연구 매 학기 1회\(총 4회\) 이상",
        "dong-y34-practice": r"3,4학년 이론 2과목 이상, 실기 6과목 이상, 작품연구 매 학기 1회\(총 4회\) 이상",
        "dong-y34-practice-parallel": r"3,4학년 이론 2과목 이상, 실기 4과목 이상, 작품연구 매 학기 1회\(총 4회\) 이상",
        "dong-y34-studio": r"작품연구 매 학기 1회\(총 4회\) 이상",
        "dong-exhibit": [r"4학년 졸업미전 작품심사 4회 \(최종심사를 받는 학기까지 위 전공이수규정을 충족해야 함\)", r"크리틱 2회\(3월 말, 5월 말\)", r"심사 2회\(9월 중순, 11월 초\)"],
        "dong-critique": r"매 학기말 과제전 이미지 제출, 과제전 크리틱 반드시 참가",
        "art-english": r"영어진행강좌 6학점 이상 포함\(대학영어 포함, 교양/전공 무관\)",
    },
}

# 2025학년도 2학기와 2026학년도 1학기에 과목이 바뀌었다. 학과 글은 졸업작품 연구와 발표의 번호를 서로 바꿔 적었다(편람: 연구 M1766.004900, 발표 M1766.004800)
_WES_CORE = r"\(1-1\) 전공필수 1[01]과목 2[45]학점 M1766\.000700 서양화 기초 1, 600\.228A 한국미술과 문화, M1766\.000800 서양화 기초 2, M2182\.000100 서양미술사"
_WES_PRACTICE = ("M1766.002300 영상: 시간과 이미지 2; M1766.002400 영상: 데이터와 이미지 2; M1766.002500 사진: 빛과 프레임 2; M1766.002600 사진: 픽셀과 플랫폼 2; M1766.002700 설치: 관계와 참여 2; "
                 "M1766.002800 설치: 상황과 실천 2; M1766.002900 퍼포먼스: 되기와 하기 2; M1766.003000 사운드: 귀로 보기 그리고 눈으로 듣기 2; M1766.003100 공판화 2; M1766.003200 볼록판화 2; "
                 "M1766.003300 오목판화 2; M1766.003400 평판화 2; 602.342 영상 3 2; 602.435 영상 4 2; 602.343 사진 3 2; 602.436 사진 4 2")
_WES_PAINT = "M1766.001900 회화: 물질과 몸 2; M1766.001500 회화: 서사와 형상화 2; M1766.001600 회화: 확장된 매체성 2; M1766.002000 회화: 평면과 공간 2"
_WES_DRAW = "M1766.002100 드로잉: 조건과 규칙 2; M1766.001700 색 이론과 실천 2; M1766.002200 드로잉: 긋기와 그리기 2; M1766.001800 드로잉: 언어와 이미지 2"
_WES_FINAL = "M1766.004900 서양화 졸업작품 연구 2; M1766.004800 서양화 졸업작품 발표 1"


def _wes_y2(years: tuple, old: bool) -> dict:
    paint, draw = ("; 602.201A 회화 1 2; 602.202A 회화 2 2", "; 602.215 드로잉 1 2; 602.216 드로잉 2 2") if old else ("", "")
    groups = [{"name": "회화", "min_count": 2, "courses": findings.courses(_WES_PAINT + paint)}, {"name": "드로잉과 색", "min_count": 2, "courses": findings.courses(_WES_DRAW + draw)}]
    return after("seo-y1-core", row("seo-y2-practice", "distribution", "single parallel", "2학년 전공선택 실기 4과목(8학점) 이상: 회화에서 2과목, 드로잉과 색에서 2과목", "", 4, 8, extra={"groups": groups}), years)


WESTERN_PAINTING = {
    "split": (2024,),
    "rows": {
        "seo-y2-core-2024": {"years": (2019, 2023), "status": "부분", "note": None, "min_count": 6, "min_credits": 14,
                             "text": "2학년 전공필수 6과목(14학점): 회화 1, 회화 2, 드로잉 1, 드로잉 2, 서양근현대미술사, 한국근현대미술사. 회화와 드로잉은 2025학년도 2학기에 폐지되어 새 과목으로 대체",
                             "courses": _either("602.201A 회화 1 2 ~ M1766.001900 M1766.001500; 602.202A 회화 2 2 ~ M1766.001600 M1766.002000; 602.215 드로잉 1 2 ~ M1766.002100 M1766.001700; "
                                                "602.216 드로잉 2 2 ~ M1766.002200 M1766.001800; M1766.000100 서양근현대미술사 3; M1766.000400 한국근현대미술사 3")},
        "seo-elective-scope": {"type": "rule", "courses": [], "text": "전공 학점 인정: 전공필수 외에는 서양화과에서 개설한 전공과목만 인정(교직 과목인 미술교육론, 미술교재연구 및 지도법은 제외)"},
    },
    "drop": {"seo-transition-34": findings.ALL, "seo-new-core-candidates": findings.ALL, "seo-y2-core-2024": (2024, 2024)},
    "new": [
        after("seo-y1-core", row("seo-history", "major_required", "single parallel", "전공필수 이론 3과목(9학점): 서양근현대미술사, 한국근현대미술사, 동시대 미술의 역사",
                                 "M1766.000100 서양근현대미술사 3; M1766.000400 한국근현대미술사 3; M1766.003500 동시대 미술의 역사 3", 3, 9), (2024, 2026)),
        _wes_y2((2024, 2024), True),
        _wes_y2((2025, 2026), False),
        after("seo-y1-core", row("seo-theory", "major_choose", "single parallel", "서양화과에서 개설한 전공선택 이론 3과목 이상(9학점)",
                                 "M1766.000200 미술과 문화이론 3; M1766.000500 미술과 대중매체 3; M1766.000300 현대미술의 쟁점 1 3; M1766.000600 현대미술의 쟁점 2 3; 602.334 작가와 작품론 1 3; 602.335 작가와 작품론 2 3",
                                 3, 9), (2019, 2024)),
        after("seo-y1-core", row("seo-theory", "major_choose", "single parallel", "서양화과에서 개설한 전공선택 이론 3과목 이상(9학점)",
                                 "M1766.003600 연구와 해석 1: 회화·판화 3; M1766.003700 연구와 해석 2: 사진·영화·무빙이미지 3; M1766.003800 연구와 해석 3: 설치·개념·퍼포먼스 3; "
                                 "M1766.003900 동시대 미술의 쟁점 1 3; M1766.004000 동시대 미술의 쟁점 2 3", 3, 9), (2025, 2026)),
        after("seo-y1-core", row("seo-practice", "major_choose", "single", "영상, 사진, 설치, 판화 실기 6과목 이상(2~4학년)", _WES_PRACTICE, 6, None)),
        after("seo-y1-core", row("seo-practice-parallel", "major_choose", "parallel", "영상, 사진, 설치, 판화 실기 4과목 이상(2~4학년)", _WES_PRACTICE, 4, None)),
        after("seo-y1-core", row("seo-deep", "major_choose", "single parallel", "졸업전시 심사 학기까지 작품연구, 심화 연구, 서양화 졸업작품 연구를 합해 4과목 이상",
                                 "602.341A 작품연구: 매체와 표현 3; 602.339 작품연구: 개념의 시각화 3; 602.337A 작품연구: 개념과 과정 3; M2182.001800 작품연구: 회화 3; 602.336A 작품연구: 형상과 표현 3; "
                                 "602.338 작품연구: 창작의 구조 3; 602.340 작품연구: 의미와 문맥 3; M1766.004900 서양화 졸업작품 연구 2", 4, None), (2019, 2023)),
        after("seo-y1-core", row("seo-deep", "major_choose", "single parallel", "심화 연구 2과목 이상(4학점)",
                                 "M1766.004200 심화 연구: 회화 1 2; M1766.004300 심화 연구: 이미지 실험 1 2; M1766.004400 심화 연구: 개념과 리서치 1 2; M1766.004500 심화 연구: 회화 2 2; "
                                 "M1766.004600 심화 연구: 이미지 실험 2 2; M1766.004700 심화 연구: 개념과 리서치 2 2", 2, 4), (2024, 2026)),
        after("seo-y1-core", row("seo-graduation-work", "major_required", "single parallel",
                                 "졸업전시 예비심사 학기와 본심사 학기에 서양화 졸업작품 연구와 서양화 졸업작품 발표를 함께 수강(2회씩, 6학점). 두 과목은 2026학년도 1학기에 신설", _WES_FINAL, 2, 6), (2019, 2023)),
        after("seo-y1-core", row("seo-graduation-work", "major_required", "single parallel",
                                 "졸업전시 예비심사 학기와 본심사 학기에 서양화 졸업작품 연구와 서양화 졸업작품 발표를 함께 수강(2회씩, 6학점)", _WES_FINAL, 2, 6), (2024, 2026)),
        after("seo-y1-core", row("seo-exhibit", "thesis", "single parallel", "졸업전시: 작품심사 2회(예비심사, 본심사). 심사는 서양화 졸업작품 발표 수업에서 진행")),
        after("seo-y1-core", _art_english("영어 진행 강좌 6학점 이상")),
    ],
    "says": {
        "art-common-core": _WES_CORE, "seo-y1-core": _WES_CORE,
        "art-common-y1-elective": r"\(1-2\) 1학년 전선 실기 4과목 8학점 이상",
        "seo-y2-core-2024": [r"602\.201A 회화 1 \(2025-2학기 폐지\), 602\.215 드로잉 1", r"M1766\.001900 <회화: 물질과 몸> \(회화 1 대체\), M1766\.001500 <회화: 서사와 형상화> \(회화 1 대체\)"],
        "seo-history": r"\(1-1\) 전공필수 11과목 25학점 .{0,200}M1766\.003500 동시대 미술의 역사",
        "seo-y2-practice": r"\(1-3\) 2학년 전선 실기 4과목 8학점 이상",
        "seo-theory": r"서양화과 개설 전선이론 3과목 이상",
        "seo-practice": r"2·3·4학년에 걸쳐 6과목 이상 이수",
        "seo-practice-parallel": r"2·3·4학년에 걸쳐 4과목 이상 이수",
        "seo-deep": r"작품연구·심화연구·서양화 졸업작품 연구 수업을 합해서 최소 4과목 이상 이수|\(1-5\) 심화 연구 2과목 이상",
        "seo-graduation-work": r"졸전예비심사 및 졸전심사 학기에 .{0,8}M1766\.004800 서양화 졸업작품 연구와 M1766\.004900 서양화 졸업작품 발표 수업 필수 수강 \(동일학기 복수 수강 불가, 연구와 발표 동시 수강 필수\)",
        "seo-exhibit": r"졸업전시를 위한 작품심사를 2회 이수해야 하며, <서양화 졸업작품 발표> 수업에서 진행",
        "seo-elective-scope": r"전필과목 외에 서양화과 개설 전공과목만 전공이수학점으로 인정\(교직과목인 미술교육론, 미술교재연구 및 지도법 제외\)",
        "art-english": r"영어진행강좌 6학점 이상",
    },
}

# 2024학년도 글이 2019학번부터의 기준을 적었다(외국어를 '2019-2020학번'과 '2021학번부터'로 나눔. 2022, 2024년 전공별 교과목도 '2019학년도 입학생부터'). 2026학년도 글은 비어 있다
_SCU_WOOD = [("목조", "603.203 목조 1 2; 603.204 목조 2 2", "M1767.001500 목조 1: 형태와 기법 2; M1767.001600 목조 2: 재료와 맥락 2"),
             ("석조", "603.205 석조 1 2; 603.206 석조 2 2", "M1767.001300 석조 1: 형태와 기법 2; M1767.001400 석조 2: 재료와 맥락 2"),
             ("금속조", "603.207 금속조 1 2; 603.208 금속조 2 2", "M1767.001700 금속조 1: 형태와 기법 2; M1767.001800 금속조 2: 재료와 맥락 2")]
SCULPTURE = {
    "accept": _ART_ACCEPT,
    "rows": {
        "jo-y2-practice-2024": {"type": "major_choose", "status": "부분", "note": None, "min_count": 4, "min_credits": 8, "courses": [],
                                "extra": {"groups": [{"name": n, "min_count": 1, "courses": findings.courses(old)} for n, old, _ in _SCU_WOOD]},
                                "text": "2학년 전공선택 실기: 목조, 석조, 금속조에서 학기마다 2과목 이상, 모두 4과목(8학점) 이상. 분야마다 1과목 이상 이수하고, 같은 분야의 과목은 한 학기에 함께 수강할 수 없음"},
        "jo-y34-theory": {"years": (2019, 2024), "text": "3학년 필수 이론 2과목(6학점): 현대조각론 1, 현대조각론 2"},
        "jo-elective-scope": {"type": "rule", "text": "전공선택 인정: 미술대학 각 학과에서 개설하는 모든 과목과 지정된 다른 학과 과목(예술심리학 115.303, 미술사론 115.313, 미술비평론 115.412)"},
    },
    "drop": {"jo-y34-theory": (2025, 2026), "jo-new-core-candidates": findings.ALL},
    "new": [
        after("jo-y1-core", row("jo-studio-choose", "major_choose", "single parallel", "2~3학년 선택 실기 4과목 중 3과목 이상(6학점): 주형기법, 점토조각연구, 디지털조각, 3D 미디어 구현기법",
                                "603.218C 주형기법 2; 603.417 점토조각연구 2; 603.331A 디지털조각 2; 603.420 3D 미디어 구현기법 2", 3, 6), (2019, 2024)),
        after("jo-y1-core", row("jo-y34-lecture", "major_choose", "single parallel", "3~4학년 이론 2과목(6학점) 모두 이수: 공간예술의 이해, 조각가 연구 세미나",
                                "M1767.000100 공간예술의 이해 3; M0000.011300 조각가 연구 세미나 3", 2, 6), (2019, 2024)),
        after("jo-y1-core", row("jo-core-2025", "major_required", "single parallel", "2~3학년 전공필수 4과목(10학점): 소조 1, 소조 2, 근현대조각사, 현대조각론 1",
                                "M1767.001900 소조 1: 인체와 재현 2; M1767.002000 소조 2: 형상과 표현 2; M1767.002300 근현대조각사 3; 603.413 현대조각론 1 3", 4, 10), (2025, 2026)),
        after("jo-y1-core", row("jo-materials-2025", "distribution", "single parallel", "목조, 석조, 금속조에서 각 1과목 이상(6학점). 같은 분야의 과목은 한 학기에 함께 수강할 수 없음", "", 3, 6,
                                extra={"groups": [{"name": n, "min_count": 1, "courses": findings.courses(new)} for n, _, new in _SCU_WOOD]}), (2025, 2026)),
        after("jo-y1-core", row("jo-elective-2025", "major_choose", "single parallel", "2~3학년 전공선택 9과목 중 3과목 이상(6학점)",
                                "603.417 점토조각연구 2; 603.218C 주형기법 2; M1767.002100 디지털조각 1: 키네틱 아트 2; M1767.002200 3D 미디어 워크숍 1 2; M1767.002900 영상: 시간과 공간 2; "
                                "M1767.002600 디지털조각 2: 피지컬 컴퓨팅 2; M1767.002700 3D 미디어 워크숍 2 2; M1767.003000 퍼포먼스: 몸과 사물 2; M1767.002800 예술과 사회적 실천 2", 3, 6), (2025, 2026)),
        after("jo-y1-core", row("jo-studio-2025", "major_choose", "single parallel", "작품연구 4회 이상(12학점)",
                                "M1767.001100 작품연구: 대상과 표상 3; M1767.000800 작품연구: 자연·역사·문화 3; M1767.001200 작품연구: 예술과 기술 3; M1767.001000 작품연구: 창작과 해석 3; "
                                "M1767.000900 작품연구: 물질과 경험 3; 603.428 작품연구: 시간·조형 3", 4, 12), (2025, 2026)),
        after("jo-y1-core", row("jo-theory-2025", "major_choose", "single parallel", "2~4학년 이론 6과목 중 4과목 이상(12학점): 전공필수인 근현대조각사와 현대조각론 1 외에 2과목(6학점) 이상을 더 이수",
                                "M1767.002400 한국조각의 이해 3; 603.414 현대조각론 2 3; M1767.000100 공간예술의 이해 3; M1767.002500 작가와 전시 3", 2, 6), (2025, 2026)),
        after("jo-y1-core", row("jo-graduation-work", "major_required", "single parallel", "4학년 때 조소 졸업작품 연구와 조소 졸업작품 발표를 두 학기 연속으로 수강(학기마다 6학점, 모두 12학점)",
                                "M1767.003100 조소 졸업작품 연구 5; M1767.003300 조소 졸업작품 발표 1", 2, 12), (2025, 2026)),
        after("jo-y1-core", row("jo-exhibit", "thesis", "single parallel", "졸업미전 통과. 복수전공이나 연합전공을 이수하면 그 전공의 학사 논문도 통과해야 함")),
        after("jo-y1-core", _art_english("영어 진행 강좌 6학점 이상")),
    ],
    "says": {
        "art-common-core": (r"600\.228A 한국미술과 문화＊", r"M2182\.000100 서양미술사 \*", Since(2019)),
        "jo-y1-core": (r"M1767\.000200 조소 기초 1\*", r"M1767\.000300 조소 기초 2\*", Since(2019)),
        "art-common-y1-elective": (r"선택과목 10개 중 각 학기당 2과목 이상 수강", Since(2019)),
        "jo-y2-practice-2024": (r"전공선택실기과목 6개 중 한 학기 2과목 이상 수강 한 학기 내 동일 분야 과목 동시 수강불가", r"각 분야 과목 \(목조, 금속조, 석조\) 최소 1회 수강", Since(2019)),
        "jo-y34-theory": (r"현대 조각론은 3학년 필수 과목으로 반드시 수강 \(1, 2모두 수강\)", Since(2019)),
        "jo-studio-choose": (r"4개 과목 중 3과목 이상 수강", Since(2019)),
        "jo-y34-lecture": (r"M1767\.000100 공간예술의이해 M0000\.011300 조각가연구세미나 -2과목 모두 수강", Since(2019)),
        "jo-y34-studio-2024": (r"작품연구 과목 중 2과목 이상을 필히 이수", r"통산 영역별로 최소 1회 이상, 총 8회 이상", Since(2019)),
        "jo-core-2025": [r"M1767\.001900 소조 1: 인체와 재현＊ M1767\.002000 소조 2: 형상과 표현＊", r"M1767\.002300 근현대 조각사\* \(2학년 전필\) 603\.413 현대조각론 1\* \(3학년 전필\)"],
        "jo-materials-2025": r"소조 2회, 목조, 금속조, 석조 각 1회 이상 수강 \(10학점\)",
        "jo-elective-2025": r"9개 과목 중 3과목 이상 수강\(6학점\)",
        "jo-studio-2025": r"작품연구 : 시간·조형 총 4회 이상 수강\(12학점\)",
        "jo-theory-2025": r"이론 6과목 중 4과목 이상 수강\(12학점\)",
        "jo-graduation-work": r"조소 졸업작품 연구 M1767\.003300 조소 졸업작품 발표 2개학기 연속 수강 필수 \(12학점\)",
        "jo-exhibit": (r"졸업미전 통과\(복수/연합전공의 경우 해당전공의 학사 논문도 통과해야함\)", Since(2019)),
        "art-english": (r"영어강좌 6학점 이상 이수", Since(2019)),
    },
    "book": {"art-common-core": (2026, 2026), "jo-y1-core": (2026, 2026), "jo-core-2025": (2026, 2026), "jo-graduation-work": (2026, 2026)},
}

# 2021학년도 글은 학점과 졸업전시만, 2022학년도 글부터 과목까지 적었다. 2019~2021학번은 전공별 교과목(2022, 2024)이 적은 적용 학번으로 확인한다('2016, 2017, 2018학번부터')
_CRAFT_CORE = r"M1788\.001000\* 공예기초 1 - M1788\.001100\* 공예기초 2 - 600\.228A\* 한국미술과 문화 - M2182\.000100\* 서양미술사"
_CRAFT_OLD = {"years": (2019, 2021), "status": "확인"}
_CRAFT_SPLIT = (2021, 2022, 2024)


def _craft(own: str, advice: str, rows: dict, **kw) -> dict:
    """금속공예전공과 도자공예전공에 같이 있는 줄. own: 제 전공의 공예사 과목"""
    multi = {"years": (2021, 2021), "status": "부분", "note": None}
    return {
        "split": _CRAFT_SPLIT, "accept": _ART_ACCEPT,
        "rows": {
            "art-common-core": _CRAFT_OLD, "craft-y1-core": _CRAFT_OLD, "art-common-y1-elective": _CRAFT_OLD,
            "craft-entry": {"type": "rule"},
            "craft-elective-scope": {"type": "rule", "text": "전공선택 인정: 미술대학 각 학과에서 개설하는 모든 과목과 지정된 다른 학과 과목(예술사회학 115.309, 예술심리학 115.303, 미술사론 115.313, 영상미학 115.402, "
                                                             "미술비평론 115.412, 지각심리학 및 실험 207.303, 경영학특강 251.328)"},
            "craft-double": {**multi, "text": f"복수전공: 전공필수는 {own} 3학점이고, 졸업전시도 필수"},
            "craft-minor": {**multi, "text": f"부전공: 전공필수는 {own} 3학점"},
            **rows,
        },
        "drop": kw["drop"],
        "new": [
            *kw["new"],
            after("craft-y1-core", row("craft-exhibit", "thesis", "single parallel", "졸업전시: 예심과 종심을 통과한 뒤 졸업작품전에 작품을 전시하고 S 판정을 받아야 함"), (2021, 2021)),
            after("craft-y1-core", row("craft-exhibit", "thesis", "single parallel", "졸업전시 필수"), (2022, 2026)),
            after("craft-y1-core", _art_english()),
            after("craft-entry", row("craft-advice", "rule", "single parallel", f"1학년 2학기에 {advice} 수강을 권장(필수 아님)"), (2024, 2026)),
        ],
        "says": {
            "art-common-core": _CRAFT_CORE, "craft-y1-core": _CRAFT_CORE,
            "art-common-y1-elective": r"\(아래 교과목 중 선택하여\) 8학점 수강 필수",
            "craft-exhibit": r"졸업전시: 예심 통과 > 종심 통과 > 졸업작품전에 작품을 전시하고 S판정|졸업전시 필수 ",
            "craft-advice": rf"1학년 2학기 <{advice}> 이수를 권장한다",
            "art-english": r"영어진행 강의: 6|영어진행강좌: 6학점 이상\(대학영어 포함, 교양/전공 무관\)",
            "craft-double": rf"복수전공 - 학점계: \d+ - 전필 학점: 3 \(전필 교과목: {own}\) - 졸업전시 필수",
            "craft-minor": rf"부전공 -학점계: 21 -전필 학점: 3 \(전필 교과목: {own}\)",
            **kw["says"],
        },
    }


_METAL = ("M1788.001300 금속공예 성형기법 1 3; M1788.001400 금속공예 성형기법 2 3; 6124.2103 장신구 1 3; 6124.2104 장신구 2 3; 6124.2115 금속재료 및 기법 1 3; 6124.2116 금속재료 및 기법 2 3; "
          "6124.3101 금속공예 1 3; 6124.3102 금속공예 2 3; 6124.3103 장신구 3 3; 6124.3104 장신구 4 3; 6124.3111 금속재료 및 기법 3 2; 6124.4101 금속공예 3 3; 6124.4102 금속공예 4 3; "
          "6124.4103 인체와 장식 1 3; 6124.4104 인체와 장식 2 3; 6124.4105 공간과 장식 1 3; 6124.4106 공간과 장식 2 3")
_METAL_TWO = "; 6121.3205 금속형태와구조 3; 6121.3206 제품금속 3"
METAL_CRAFT = _craft(
    "금속공예사", "금속재료 및 기법의 기초",
    {"metal-history": [{"years": (2019, 2021), "status": "확인", "note": None, "text": "금속공예사 필수(2016학번부터). 2023학년도 2학기를 끝으로 열리지 않아, 대신 수강할 과목은 학과에 확인 필요"},
                       {"years": (2022, 2023), "note": None, "text": "금속공예사 필수(2016학번부터). 2023학년도 2학기를 끝으로 열리지 않아, 대신 수강할 과목은 학과에 확인 필요"}],
     "metal-y2-practice": _CRAFT_OLD},
    drop={"metal-history": (2024, 2026), "metal-y2-practice": (2022, 2026)},
    new=[after("craft-y1-core", row("metal-all", "major_choose", "single parallel", "금속공예전공 실기 과목을 모두 이수(2~4학년 20과목)", _METAL + _METAL_TWO + "; 6124.3112 금속재료 및 기법 4 2", 20, None), (2022, 2023)),
         after("craft-y1-core", row("metal-all", "major_choose", "single", "2~4학년 동안 학기마다 열리는 금속공예전공 과목을 모두 이수(19과목)", _METAL + _METAL_TWO, 19, None), (2024, 2026)),
         after("craft-y1-core", row("metal-all-parallel", "major_choose", "parallel", "2~4학년 동안 학기마다 열리는 금속공예전공 과목을 모두 이수(17과목). 금속형태와구조, 제품금속은 선택", _METAL, 17, None), (2024, 2026))],
    says={"metal-history": r"<금속공예사>를 포함하여 주전공 전필 교과목 21학점 이상",
          "metal-all": r"모든 금속공예전공 실기 과목 이수|2~4학년 과정 전공 개설강좌를 모두 이수한다\. - 전공 개설강좌란, 당해 학기 개설된 모든 금속공예전공 교과목을 의미한다",
          "metal-all-parallel": r"3학년 과정 <금속형태와구조>, <제품금속>을 선택 이수할 수 있다"},
)

_CER_Y2 = "6123.2113 물레성형 1 3; 6123.2114 물레성형 2 3; M1774.005100 자유성형기법 1 3; M1774.004600 자유성형기법 2 3; M1774.005000 도자공예입문 1 3; 6123.2110 도자와 문화 1 3"
_CER_Y3 = "M1774.005200 도자재료연구 3; 6123.3110 도자와 문화 2 3"
_CER_Y3_MORE = "6123.3103 제품도자 1 3; 6123.3104 제품도자 2 3; M3388.000800 물레성형 3 3"  # 표에 없는 물레성형 3은 2025, 2026학년도 1학기에 열렸다: '나머지 3개의 전공 실기 개설강좌'
_CER_Y4 = "6123.4111 도자조형 1 3; 6123.4112 도자조형 2 3; 6123.4113 도자산업 및 유통 1 3; 6123.4114 도자산업 및 유통 2 3; M1774.004800 개별연구 및 세미나 3 3; M1774.004900 개별연구 및 세미나 4 3"
_CER_SEMINAR = "; 6123.4109 개별연구 및 세미나 1 3; 6123.4110 개별연구 및 세미나 2 3"


def _groups(*parts: tuple) -> dict:
    return {"groups": [{"name": n, "min_count": k, "courses": findings.courses(cs)} for n, k, cs in parts]}


CERAMIC_CRAFT = _craft(
    "도자공예사", "물레성형 기초",
    {"ceramic-history": [{"years": (2019, 2021), "status": "확인", "note": None}, {"years": (2022, 2026), "note": None}], "ceramic-y2-practice": _CRAFT_OLD},
    drop={"ceramic-y2-practice": (2022, 2026)},
    new=[after("craft-y1-core", row("ceramic-y23", "major_choose", "single", "2~3학년에 열리는 도자공예전공 과목을 모두 이수(이론 포함). 부전공을 함께 이수하는 주전공도 같은 기준",
                                    f"{_CER_Y2}; M1774.005300 도자공예입문 2 3; {_CER_Y3}; 6123.3103 제품도자 1 3; 6123.3104 제품도자 2 3{_CER_SEMINAR}; 611.2007 공예와 문화 3; 611.3001A 현대공예론 3; 6123.3001 공예작가론 1 3"),
               (2022, 2023)),
         after("craft-y1-core", row("ceramic-y4", "major_choose", "single", "4학년 전공 실기를 학기마다 2과목 이상, 모두 4과목 이상(12학점). 부전공을 함께 이수하는 주전공도 같은 기준", _CER_Y4, 4, 12), (2022, 2023)),
         after("craft-y1-core", row("ceramic-parallel", "distribution", "parallel",
                                    "복수전공을 함께 이수하는 주전공의 실기 14과목: 2학년 실기 6과목, 도자재료연구, 도자와 문화 2, 도자조형 1, 도자조형 2, 그리고 개별연구 및 세미나 1과 제품도자 1, 개별연구 및 세미나 2와 제품도자 2, 도자산업 및 유통 1과 2, 개별연구 및 세미나 3과 4에서 1과목씩. 이론 과목도 모두 이수. 부전공을 함께 이수하면 단일전공과 같은 기준", "", 14, None,
                                    extra=_groups(("2학년 실기", 6, _CER_Y2), ("3학년 필수", 2, _CER_Y3), ("개별연구 및 세미나 1, 제품도자 1", 1, "6123.4109 개별연구 및 세미나 1 3; 6123.3103 제품도자 1 3"),
                                                  ("개별연구 및 세미나 2, 제품도자 2", 1, "6123.4110 개별연구 및 세미나 2 3; 6123.3104 제품도자 2 3"), ("도자조형", 2, "6123.4111 도자조형 1 3; 6123.4112 도자조형 2 3"),
                                                  ("도자산업 및 유통", 1, "6123.4113 도자산업 및 유통 1 3; 6123.4114 도자산업 및 유통 2 3"),
                                                  ("개별연구 및 세미나 3, 4", 1, "M1774.004800 개별연구 및 세미나 3 3; M1774.004900 개별연구 및 세미나 4 3"))), (2022, 2023)),
         after("craft-y1-core", row("ceramic-theory", "major_choose", "single parallel", "2~3학년 이론 과목을 모두 이수: 공예의 발명, 현대 공예론, 도자공예작가론, 그리고 전공필수인 도자공예사",
                                    "M3388.000500 공예의 발명 3; M3388.000600 현대 공예론 3; M3388.000700 도자공예작가론 3", 3, 9), (2024, 2026)),
         after("craft-y1-core", row("ceramic-y23", "major_choose", "single", "2~3학년 동안 학기마다 열리는 도자공예전공 실기 과목을 모두 이수(11과목)", f"{_CER_Y2}; {_CER_Y3}; {_CER_Y3_MORE}", 11, None), (2024, 2026)),
         after("craft-y1-core", row("ceramic-y23-parallel", "distribution", "parallel", "2~3학년 실기 10과목: 2학년 실기 6과목, 도자재료연구, 도자와 문화 2, 그리고 나머지 3학년 실기 중 2과목 이상", "", 10, None,
                                    extra=_groups(("2학년 실기", 6, _CER_Y2), ("3학년 필수", 2, _CER_Y3), ("나머지 3학년 실기", 2, _CER_Y3_MORE))), (2024, 2026)),
         after("craft-y1-core", row("ceramic-y4", "major_choose", "single parallel", "4학년 전공 실기를 학기마다 2과목 이상, 모두 4과목 이상(12학점)", _CER_Y4 + _CER_SEMINAR, 4, 12), (2024, 2026))],
    says={"ceramic-history": r"000200\* ?도자공예사",
          "ceramic-y23": r"2, 3학년: 전공개설수업은 모두 수강|2~3학년 과정 전공 실기 개설강좌를 모두 이수한다\. - 전공 개설강좌란, 당해 학기 개설된 모든 도자공예전공 교과목을 의미한다",
          "ceramic-y4": r"4학년은 매 학기 최소 2개 이상 전공 실기과목을 수강|4학년 과정 전공 실기 개설강좌를 매 학기 2개 이상 이수한다",
          "ceramic-parallel": [r"<타전공 병행 이수\(복수전공\)> \* 이론 교과목 모두 이수", r"<도자조형 1~2> 필수\. 1학기 : <도자산업 및 유통 1~2> 중 1수업 이상\. 2학기 : <개별연구 및 세미나 3~4> 중 1수업 이상"],
          "ceramic-theory": r"2~3학년 과정 전공 이론 개설강좌 4과목 모두 이수한다",
          "ceramic-y23-parallel": r"3학년 과정 1학기 <도자재료연구>, 2학기 <도자와 문화 2> 필수 이수하고, 나머지 3개의 전공 실기 개설강좌 중 2개 이상 이수한다"},
)

_DESIGN_CORE = r"디자인사를 포함한 전공필수교과목 총 21학점을 필수로 이수|1학년 필수과목\(8과목\)및 디자인사, 전공필수교과목을 필수로 이수"
DESIGN = {  # 산업디자인전공과 시각디자인전공의 글이 같다. 21학점 = 미술대학 공통 6 + 디자인기초 4 + 1학년 공통 전공선택 8 + 디자인사 3
    "accept": _ART_ACCEPT,
    "rows": {"design-history": {"status": "부분", "note": None, "min_count": 1, "min_credits": 3, "text": "디자인사 3학점 필수. 수강편람에는 전공선택으로 적혀 있지만 학과 규정에서는 필수"}},
    "new": [
        after("design-history", row("design-exhibit", "thesis", "single parallel",
                                    "졸업전시: 세부전공이 정한 전공필수를 모두 이수한 뒤 담당 교수의 허락을 받아 4학년 졸업전시 교과를 수강. 예비발표와 졸업심사를 통과해야 전시할 수 있음")),
        after("design-history", _art_english("영어 진행 강좌 6학점 이상(수강편람에 영어 강의로 표시된 과목은 모두 인정)")),
    ],
    "says": {
        "design-history": _DESIGN_CORE, "art-common-y1-elective": _DESIGN_CORE,
        "design-exhibit": [r"각 세부전공이 정한 전공필수과목을 모두 이수한 후", r"졸업심사를 통과한 자에 한하여 졸업전시가 가능하다"],
        "art-english": r"영어진행강의 6학점 이상 이수하여야 하며, 어떤 강좌든 수강편람 우측에 'e' 표시가 되어 있는 교과는 영어강의로 인정된다",
    },
}


# ---------------------------------------------------------------- 음악대학

# 전공별 교과목(2024)의 전공선택 인정과목: 학과마다 '음악대학 전과목'. 주전공은 여기서(accept), 복수전공은 주전공과 겹쳐 인정받는 과목 수를 봐야 해서
# requirement_accepts.py 의 규칙으로 넣는다(update244). 대학원 과목(657., 661. 등)은 학과장 승인이 있어야 해서 뺀다
_MUSIC_SCOPE = {"music-elective-scope": {"type": "rule", "text": "전공선택 인정: 음악대학에서 개설하는 모든 과목"}}
_MUSIC_SCOPE_DOUBLE = {"music-elective-scope": {**_MUSIC_SCOPE["music-elective-scope"], "applies_to": ["single", "parallel", "double"]}}  # 복수전공에도 전공선택 학점이 있는 전공
_MUSIC_SUBSTITUTE = {"music-practice-substitute": {"type": "rule"}}


def _music(rows: dict, **rest) -> dict:
    return {"accept": [(findings.ALL, MUSIC_CODES, ("single", "parallel"))], "rows": rows, **rest}


def _piano_with(n: int, core: str, years: tuple) -> dict:
    """다른 전공과 함께 이수할 때의 주전공 학점: 다른 단과대학 전공을 복수전공하면 49학점(내규의 복수전공 표)"""
    return {"years": years, "status": "확인", "name": "전공 학점",
            "text": f"다른 전공과 함께 이수하면 주전공 {n}학점 이상(전공필수 {core}, 전공선택 10). 다른 단과대학 전공을 복수전공하면 주전공 49학점(전공필수 39, 전공선택 10). "
                    "이때 전공필수는 피아노실기 8개 학기, 연주 2개 학기, 실내앙상블 1개 학기, 시창청음 1·2, 서양음악사 1~4, 이론 1~4, 건반화성 2개 학기",
            "sum": {"of": "major", "by_role": {"parallel": n}, "partner": {"double": n, "outside": 49, "minor": n, "linked": n}, "floor": 49, "cond": "다른 단과대학 전공을 복수전공하면 주전공 49학점이에요."}}


PIANO = _music({**_MUSIC_SUBSTITUTE,
                "piano-parallel": [_piano_with(57, "47", (2025, 2026)), _piano_with(60, "50", (2023, 2024))],
                "piano-elective": {"sum": {"of": "major", "but": ["piano-core"]}},  # 전공필수 줄에 든 과목과 학기를 뺀 나머지
                "piano-double": {"years": (2019, 2022), "courses_of": "piano-core"}})  # '전공필수 60학점(2019~2022학번 표)'
_VOCAL_SURE = {"single": "확인", "parallel": "확인"}
VOCAL = _music(  # 2019~2023학년도 글은 전필 72학점과 68학점을 오가고, 2025학년도 글이 '2024학번 이전 68학점 이상, 2025학번 부터 70학점 이상'으로 정리한다(지금 내규와 같다)
    {**_MUSIC_SCOPE, **_MUSIC_SUBSTITUTE},
    credits=[((2019, 2022), {}, _VOCAL_SURE, (findings._genie(2025, 2026),)), ((2025, 2026), {}, _VOCAL_SURE, (findings._genie(2025, 2026),))],
    asked={"2019~2022학번 전필이 68": None, "해설 표 1(68)과 내규(70)": None})
WINDS = _music({**_MUSIC_SCOPE_DOUBLE, **_MUSIC_SUBSTITUTE, "wind-sax": {"type": "rule"}, "wind-flute-piccolo": {"type": "rule"}})
STRINGS = _music(
    {**_MUSIC_SCOPE_DOUBLE, **_MUSIC_SUBSTITUTE, "string-viola": {"type": "rule"}, "string-rules": {"type": "rule"},
     "string-instrument": {"type": "rule", "min_credits": None},  # 악기마다 다른 전공선택은 '전공 학점' 줄이 센다
     "string-recital": {"text": "졸업연주: 학과 졸업 규정에 곡목이나 시간 같은 조건이 나오지 않아 학과에 확인 필요", "note": None}},
    drop={"string-viola": (2019, 2022)},  # 같은 말이 string-rules 에 있다
    asked={"졸업연주 조건(규정": None})
MUSICOLOGY = _music(
    {**_MUSIC_SCOPE},
    new=[after("musicology-basic", row("musicology-english", "other", "single parallel",
                                       "영어 진행 강좌 4학점 이상(전공 과목 2학점 포함). 대학영어도 인정하며, 외국인 교원의 전공실기와 부전공악기는 인정하지 않음", "", None, 4,
                                       foreign={"lang": "영어", "min_credits": 4, "major_credits": 2, "exclude": ["실기", "부전공악기"]})),
         after("musicology-basic", row("musicology-courses-rule", "rule", "single parallel",
                                       "화성법, 대위법, 시창청음, 건반화성은 음악학과에서 개설한 강좌로 이수(졸업하는 해에는 지도교수의 인정서를 내면 다른 전공의 강좌도 전공필수로 인정). "
                                       "부전공악기는 4개 학기까지만 학점 인정"), (2023, 2026))],
    says={"musicology-english": (r"주전공교과목\(전공필수/전공선택\) 2학점을 포함한 4학점 이상의 영어진행강좌 수강 필수", Since(2019)),
          "musicology-courses-rule": [r"기초이론교과목\(화성법, 대위법, 시창청음, 건반화성\)은 반드시 작곡과\(이론전공\)으로 개설된 강좌", r"\[부전공악기\]는 4개학기까지 반복이수 가능"],
          "music-elective-scope": r"음악대학 내 타 전공 개설 교과목을 수강할 경우 \[전공선택\] 과목으로 인정"})

_COMP_COMMON = "시창청음 1~4, 악기론 1~2, 화성법(작곡) 1~4, 대위법(작곡) 1~4, 음악분석 1~{n}, 서양음악사 1~4, "
_COMP_ENDED = "현대음악사는 2023년 1학기가 마지막 개설이라, 이수하지 않은 과목이 있으면 학과에 확인 필요"
COMPOSITION = _music(
    {**_MUSIC_SCOPE,
     "comp-core": {"years": (2019, 2022),
                   "text": "전공필수 69학점(2019~2022학번, 작곡, 전자음악): " + _COMP_COMMON.format(n=4) + "작곡실기(또는 전자음악실기) 8개 학기, 작곡 포럼 6개 학기, 멀티미디어음악 입문 1개 학기, "
                           "관현악법(작) 1~2, 현대음악사 1~2. " + _COMP_ENDED}},
    credits=[((2019, 2022), {}, {"single": "확인", "parallel": "확인"}, (findings._genie(2019, 2022),))],
    says={"comp-core": r"전공 필수 교과목: 69학점\(단, 지휘전공은 \d+학점\) - 내규상 전필\(현대음악사\) 포함"})
# 학년도별 글의 지휘전공 학점(66, 86)은 내규의 학번별 표(65, 75, 77, 78)와 다르다. 과목별 학점을 더하면 표와 맞는다
_COND_DOC = {**findings.COMP_DOC, "locator": "1~2쪽 학번별 전공필수 표(지휘전공 2019학번 65, 2020학번 75, 2021학번 77, 2022학번 78)"}
_COND_PRACTICE = ("지휘실기 8개 학기, 작곡 포럼 6개 학기, 관현악법(작) 1~2, 보컬 스코어 문헌 연구 및 리딩 4개 학기, 총보독법 2개 학기, 지휘자를 위한 피아노 4개 학기, 현대음악사 1~2. "
                  "보컬 스코어 과목은 2021년 2학기부터 2학점이며, 그 전에 1학점으로 이수한 학기도 학기 수로 인정. ")
CONDUCTING = _music(
    {**_MUSIC_SCOPE,
     "cond-core": [{"years": (y, y), "status": "확인", "note": None, "sources": (_COND_DOC,),
                    "text": f"전공필수 {n}학점({y}학번, 지휘): " + _COMP_COMMON.format(n=2) + _COND_PRACTICE + _COMP_ENDED} for y, n in ((2020, 75), (2021, 77), (2022, 78))]
     + [{"years": (2019, 2019), "status": "확인", "note": None, "sources": (_COND_DOC,),
         "text": "전공필수 65학점(2019학번, 지휘): " + _COMP_COMMON.format(n=2) + "지휘실기 8개 학기, 작곡 포럼 6개 학기, 관현악법(작) 1~2, 현대음악사 1~2, 보컬 스코어 리딩 1개 학기. " + _COMP_ENDED}]},
    credits=[((2019, 2022), {}, {"single": "확인", "parallel": "확인"}, (_COND_DOC,))])

# 음악대학의 모든 과목을 전공으로 세므로(accept) 전공 1과목이 곧 음악대학 개설 1과목이다
_KOREAN_ENGLISH = {"korean-english-course": {"text": "음악대학에서 개설하는 영어 진행 강좌 1과목 이상(2026학번부터)", "note": None,
                                             "foreign": {"lang": "영어", "min_count": 1, "major_count": 1}}}
KOREAN_MUSIC = _music({**_MUSIC_SCOPE_DOUBLE, **_KOREAN_ENGLISH})


def _korean_elective(who: str) -> dict:
    return _music({**_MUSIC_SCOPE_DOUBLE, **_KOREAN_ENGLISH, "korean-req-elective": {
        "years": (2023, 2026), "text": f"필수 전공선택 4학점(2023학번부터): 국악분석, {who}",
        "courses": findings.courses("M2183.004900 국악분석 2; M2183.000100 선택실기 1"), "min_credits": 4, "note": None}})


KOREAN_MUSIC_COMPOSITION = _korean_elective("선택실기(국악과에서 개설한 과목 중 자유 선택) 2개 학기")
KOREAN_MUSIC_THEORY = _korean_elective("선택실기 2개 학기(거문고 1개 학기, 국악과에서 개설한 다른 선택실기 1개 학기)")  # 학사 내규 Ⅲ(15쪽), 20학번까지는 작곡도


# ---------------------------------------------------------------- 자료 조사가 12월 24일에 찾은 글(원자핵공학과의 다전공, 스마트시스템과학과의 운영내규)

_ENG_MULTI = findings._doc("공과대학, 공지('2025학년도 2학기 다전공 선발계획(안)')", "https://eng.snu.ac.kr/communication/notice/notice?md=v&bbsidx=5798",
                           "1쪽 복수전공 표와 3쪽 부전공 표의 원자핵공학과 칸", "2026-12-24")
NUCLEAR = {
    "credits": [((2025, 2026), {}, {"double": "확인", "minor": "확인"}, (_ENG_MULTI,))],
    "rows": {
        "nuc-double": {"status": "확인", "note": None, "min_credits": None, "sum": None, "name": "복수전공 필수", "sources": (_ENG_MULTI,),
                       "text": "복수전공 39학점 이상: 전공필수 27학점, 전공선택 3학점, 실험 교과목 9학점(학과가 정한 과목)과 졸업논문. 2025학년도 2학기 선발 기준"},
        "nuc-minor": {"status": "확인", "note": None, "min_credits": 21, "sum": None, "name": "부전공 필수", "courses_of": "nuc-core", "sources": (_ENG_MULTI,),
                      "text": "부전공 21학점 이상: 모두 학과가 정한 전공필수 과목으로 이수. 2025학년도 2학기 선발 기준"},
    },
    "drop": {"nuc-dm-courses": findings.ALL},  # 필수 과목을 모른다던 줄
    "new": [after("nuc-minor", row("nuc-minor-lab", "minor", "minor", "부전공에 전공필수 실험 3학점 포함: 핵공학기초실험", "409.223 핵공학기초실험 3", 1, 3, name="부전공 필수 실험"),
                  findings.ALL, _ENG_MULTI),
            after("nuc-thesis", row("nuc-elective-scope", "rule", "single", "전공선택 인정 범위: 공과대학과 자연과학대학의 전공 과목 가운데 학과장이 승인한 과목(앱 계산에서는 빠짐), 경영대학 지정 과목"))],
    "says": {"nuc-elective-scope": [r"공과대학 및 자연과학대학의 각 학과에서 개설하는 전공 교과목 중 학과장이 승인하는 교과목 <경영대학 전공선택 인정교과목>",
                                    r"251\.101 \S+ (251\.204A \S+ )?251\.205 \S+ 251\.209 \S+ 251\.215 \S+ 251\.301 \S+ 251\.303 \S+ 251\.321 \S+ 251\.322 국제경영"]},
}

# 내규 이름에 '(안)'이 있고 교수회의에서 확정한 날부터 시행한다고 적혀 있어 모두 '부분'으로 둔다. 전공필수의 합은 글마다 다르다(별표 1은 29학점, 제6조와 별표 2는 28학점)
_SMART = findings._doc("스마트시스템과학과, 학사과정 운영내규(안)", "http://smsys.snu.ac.kr/bbs/board.php?bo_table=s4_3&wr_id=4", "제4조~제9조, 제13조~제18조, 별표 1과 2(2026-09-10 제정, 2025학년도 입학자부터)", "2026-12-24")
_SMART_CHECK = " 학과가 공개한 운영내규(안)의 기준이라 확정되었는지 학과에 확인 필요"


def _smart(new: dict) -> dict:
    """운영내규(안)의 줄. 학점을 모르는 과목 셋은 전공선택 목록에 학점 없이 넣는다(열두 과목 32학점에서 나머지를 빼면 셋의 합은 5학점)"""
    if new["id"] == "smart-elective":
        new = {**new, "courses": [*new["courses"], *({"code": c, "name": n, "credits": None} for c, n in (
            ("M3704.001700", "스마트시스템과학 학사논문연구"), ("M3704.001600", "스마트시스템과학 세미나"), ("M3704.001500", "스마트시스템과학 인턴십")))]}
    return {"after": "smart-core", "years": (2025, 2026), "sources": (_SMART,), "row": {**new, "status": "부분"}}


SMART = {
    "credits": [((2025, 2026), {"single": 48, "parallel": 48, "double": 48, "minor": 24}, {"single": "부분", "parallel": "부분", "double": "부분", "minor": "부분"}, (_SMART,))],
    "rows": {"smart-core-seen": {
        "id": "smart-core", "applies_to": ["single", "parallel", "double", "minor"], "note": None, "status": "부분", "name": "전공필수", "sources": (_SMART,),
        "text": "전공필수 10과목 28학점(다른 전공과 함께 이수하면 24학점, 복수전공 18학점, 부전공 9학점). 아래 9과목과 새로 열릴 스마트시스템 피지컬 AI." + _SMART_CHECK,
        "courses": findings.courses(
            "M3704.001800 스마트시스템과학개론 2; M3705.001000 스마트시스템 알고리즘 기초 3 ~ M3704.000500; M3705.000800 실험통계학 3; M3704.001100 스마트시스템 기계학습 및 딥러닝 3; "
            "M3704.002400 기후스마트농업 시스템 개론 3; M3704.002200 농업인공지능개론 3; M3704.001200 스마트시스템 클라우드 컴퓨팅 3; M3704.002000 환경 데이터 마이닝 3; M3704.001300 스마트시스템 캡스톤 디자인 3")}},
    "drop": {"smart-credits": findings.ALL},
    "accept": [((2025, 2026), ["500."])],
    "new": [_smart(r) for r in (
        row("smart-elective", "major_elective", "single parallel double minor",
            "전공선택 20학점(다른 전공과 함께 이수하면 24학점, 복수전공 30학점, 부전공 15학점). 아래 9과목, 새로 열릴 농업시스템 모델링 및 지속가능성 평가, 농업 로보틱스 개론, "
            "스마트 동물세포생물학, 그리고 번호가 500으로 시작하는 농업생명과학대학 공통 과목(교직 과목 제외)." + _SMART_CHECK,
            "M3705.000100 스마트 작물생산 기초 3; M3704.002100 시스템식물생산공학 3; M3705.000900 스마트농업 정보시스템 3; M3705.000400 식물모델링 및 시뮬레이션 3; "
            "M3704.001900 동물스마트팜시스템 개론 3; M3704.000800 데이터 기반 스마트 농산업 경영 혁신 전략 3", name="전공선택"),
        row("smart-track", "major_elective", "single parallel",
            "전공심화 분야(정밀농업, 작물환경, 바이오, 농식품경제) 하나를 3학년 1학기 수강신청 전에 선택해 그 분야의 전공선택 인정 과목 4과목 12학점 이상 이수. 분야별 과목은 학과가 따로 정함."
            + _SMART_CHECK, name="전공심화 분야"),
        row("smart-thesis", "thesis", "single parallel double",
            "졸업논문을 제출해 심사를 통과해야 함(캡스톤 디자인이나 인턴십으로 대신할 수 없음). 단일전공은 스마트시스템과학 세미나와 스마트시스템과학 학사논문연구도 이수. 복수전공의 기준은 학과가 따로 정함."
            + _SMART_CHECK),
    )],
    "asked": {"주전공 학점·전필 전체 목록": "학과가 공개한 운영내규(안)가 그대로 확정되었는지(전공 학점, 전공필수 10과목, 전공심화 분야마다의 과목, 복수전공의 필수 과목)",
              "주전공 학점(단일": None, "전공필수 전체 목록": None, "복수전공·부전공 제공": None, "졸업논문 여부": None},
}


READINGS: dict[str, dict] = {
    "p-9618364c": ENGLISH,
    "p-1d91d72d": FRENCH,
    "p-4ad4be97": PHILOSOPHY,
    "p-1f5bd1b5": LINGUISTICS,
    "p-26490b22": RELIGION,
    "p-60140ad3": AESTHETICS,
    "p-e171f470": CHINESE,
    "p-2408e57e": RUSSIAN,
    "p-b1cc35e9": KOREAN_HISTORY,
    "p-c43beb02": ASIAN_HISTORY,
    "p-5e5648a7": WESTERN_HISTORY,
    "p-3f49cad7": WESTERN_HISTORY_DEPT,
    "p-1bcbd6fe": _asia(5, **_WEST_ROW),
    "p-73756aa5": _asia(6, **_SOUTHEAST_ROW),
    "p-8af8eacd": _asia(5, **_INDIA_ROW),
    "p-ef30f28f": _asia(12, **_JAPANESE_ROW, **{"asia-elective-credit": {"type": "rule", "also": ("minor",), "text": "전공선택 인정 교과목: 지정된 과목 중 3과목까지", "courses": findings.courses(_JAPAN)}}),
    "p-0ec7f3f7": ART_HISTORY,
    "p-db3fc74e": ARCHAEOLOGY,
    "p-b13fbed6": SOCIOLOGY,
    "p-b148f5f4": SOCIAL_WELFARE,
    "p-d3470527": COMMUNICATION,
    "p-58032f4f": ANTHROPOLOGY,
    "p-5235bf07": POLITICAL_SCIENCE,
    "p-bbf86688": DIPLOMACY,
    "p-58922b29": MATHEMATICS,
    "p-3b4ed39d": ASTRONOMY,
    "life-sciences": BIOLOGY,
    "p-e5fab35c": EARTH_SCIENCE,
    "p-84fb4524": AEROSPACE,
    # 기계공학부 2019학번: 창의공학설계는 전공필수라 창의성 교과목군으로 다시 세지 않는다(그 학번 졸업규정). 목록에 남아 있어 두 요건에 걸렸다
    "p-d8bff34e": {"rows": {"me-eng-social-creative": {"years": (2019, 2019), "without": ("400.018",)}}},
    "p-a4068275": ARCHITECTURE,
    "p-90504114": ARCHITECTURAL_ENGINEERING,
    "chem-bio-eng": CHEMICAL_BIO,
    "p-1ff44350": CIVIL,
    "p-18cd75ef": COMPUTER,
    "p-121aa7bb": ELECTRICAL,
    "p-5754ebe4": ENERGY,
    "p-49fa7eeb": INDUSTRIAL,
    "p-463194e6": MATERIALS,
    "p-c91f696e": SHIPBUILDING,
    "p-3ba62abd": AGRICULTURAL_ECONOMICS,
    "p-fb9a2ae0": REGIONAL_INFORMATION,
    "p-1b7f1668": CROP,
    "p-1b7a392b": HORTICULTURE,
    "p-ff402de1": WORKFORCE,
    "p-55a75f4e": FORESTRY,
    "p-ee20a5ca": ENVIRONMENTAL_MATERIALS,
    "p-e202bbef": FOOD,
    "p-a7785a82": BIOMATERIALS,
    "p-3d1bae16": LANDSCAPE,
    "p-d65d42a1": APPLIED_BIOLOGY,
    "p-ff570a3c": APPLIED_LIFE_CHEMISTRY,
    "p-e2c4f272": BIOSYSTEMS,
    "p-dcff7393": GERMAN_EDUCATION,
    "p-2d920bdb": FRENCH_EDUCATION,
    "p-cae89602": SOCIAL_EDUCATION,
    "p-d569f217": HISTORY_EDUCATION,
    "p-ddda9e11": MATHEMATICS_EDUCATION,
    "p-7e32b985": CHEMISTRY_EDUCATION,
    "p-f61bbb8f": EARTH_SCIENCE_EDUCATION,
    "p-bf59d12c": EDUCATION,
    "p-2249d85e": LEARNING_SCIENCES,
    "p-35c6807d": PHYSICAL_EDUCATION,
    "p-f17d6c49": GEOGRAPHY_EDUCATION,
    "p-56afea81": ETHICS_EDUCATION,
    "p-509f9c7c": CONSUMER,
    "p-db64f2a8": CHILD_FAMILY,
    "p-67f0f7cb": FOOD_NUTRITION,
    "p-2c21b927": CLOTHING_THESIS,
    "p-dc24e59c": BUSINESS,
    "p-234741e0": NURSING,
    "p-11daf6a5": PHARMACY,
    "p-e7ca2382": PHARMACY,
    "p-5881562d": PREMED,
    "p-79fbff13": VETERINARY,
    "p-5c8ee76e": ORIENTAL_PAINTING,
    "p-6a67f329": WESTERN_PAINTING,
    "p-1f9e8c1b": SCULPTURE,
    "p-b4a82d66": METAL_CRAFT,
    "p-278a95e3": CERAMIC_CRAFT,
    "p-7c104a63": DESIGN,
    "p-421f1331": DESIGN,
    "p-085d9249": PIANO,
    "p-2bae4102": VOCAL,
    "p-3948b64e": WINDS,
    "p-63dea661": STRINGS,
    "p-8bc02fbf": MUSICOLOGY,
    "p-a0bdc6e6": COMPOSITION,
    "p-101b786d": CONDUCTING,
    "p-923b6f9e": KOREAN_MUSIC,
    "p-13df6045": KOREAN_MUSIC,
    "p-f76a4a1c": KOREAN_MUSIC_THEORY,
    "p-f3e53a1e": KOREAN_MUSIC_COMPOSITION,
    "p-4ccd7012": KOREAN_MUSIC_COMPOSITION,
    "p-825e63cf": NUCLEAR,
    "p-a0fa364e": SMART,
}


# ---------------------------------------------------------------- 넣기

def text_of(sg: dict, pid: str, year: int) -> str:
    """그 학년도 글(빈칸은 하나로, 보이지 않는 글자는 빼고)"""
    t = snugenie._year_text(sg, sg["codes"].get(pid) or [], year) or ""
    return re.sub(r"\s+", " ", re.sub("[\u200b\u200c\u200d\ufeff]", "", t)).strip()


def _patterns(rule) -> tuple[list[str], bool, int | None]:
    parts = [rule] if isinstance(rule, str) else list(rule)
    return [p for p in parts if isinstance(p, str) and p != KEEPS], KEEPS in parts, next((int(p) for p in parts if isinstance(p, Since)), None)


def proven(sg: dict, pid: str, rule) -> set[int]:
    """이 말이 모두 있는 학년도. KEEPS 이면 글이 없는 학년도는 바로 앞 글대로, Since 이면 글이 적은 적용 학번부터"""
    pats, keeps, since = _patterns(rule)
    texts = {y: text_of(sg, pid, y) for y in range(LO, HI + 1)}
    have = [y for y in texts if texts[y]]
    ok = {y for y in have if all(re.search(p, texts[y]) for p in pats)}
    if keeps:
        ok |= {y for y in texts if not texts[y] and max((h for h in have if h < y), default=None) in ok}
    return ok | (set(range(since, min(ok))) if since and ok else set())


def read_in(sg: dict, pid: str, rule, a: int, b: int) -> list[int]:
    """a~b 학번을 확인한 글의 학년도: 그 사이의 글, 없으면 이어지는 앞 글(KEEPS)이나 그 학번부터라고 적은 뒤 글(Since)"""
    pats = _patterns(rule)[0]
    have = [y for y in range(LO, HI + 1) if (t := text_of(sg, pid, y)) and all(re.search(p, t) for p in pats)]
    return [y for y in have if a <= y <= b] or [y for y in have if y < a][-1:] or [y for y in have if y > b][:1]


def list_groups(prog: dict, hist: dict) -> int:
    """분야의 from(번호 앞자리) → 지난 편람에 그 앞자리로 열린 전공 과목(courses). hist: 번호 → (이름, 학점, 학기). 채운 분야 수"""
    n = 0
    for v in prog.get("versions") or []:
        for r in v.get("requirements") or []:
            for g in (r.get("extra") or {}).get("groups") or []:
                if "from" in g:
                    pre = g.pop("from")
                    g["courses"] = [{"code": c, "name": hist[c][0], "credits": int(hist[c][1])} for c in sorted(hist) if c.startswith(pre)]
                    n += 1
    return n


def by_book(prog: dict, claims: dict, book: dict[int, dict[str, set[str]]]) -> int:
    """편람의 전공필수 표시로 줄을 확인한다(book). book: 해 → 번호 → 그 해의 교과구분들. 확인한 줄 수"""
    n = 0
    for v in prog.get("versions") or []:
        for r in v.get("requirements") or []:
            years = claims.get(r["id"])
            if not years or r.get("status") == "확인" or not findings.rules._covers(years, v):
                continue
            for y in range(v["entry_years"][0], v["entry_years"][1] + 1):
                other = [c["name"] for c in r["courses"] if not any("전필" in book[y].get(x, ()) for x in (c["code"], *(c.get("alt_codes") or [])))]
                if other:
                    raise ValueError(f"{prog['id']} {r['id']}: {y}년 편람에서 전공필수가 아닌 과목 {other}")
            snugenie._confirm(r, findings.rules.add_source(prog, BOOK))
            r.pop("note", None)
            n += 1
    return n


def apply(prog: dict, sg: dict | None, hist: dict, book: dict[int, dict[str, set[str]]] | None = None, table: dict[str, dict] | None = None) -> dict[str, int]:
    """과정 하나에 READINGS(또는 같은 꼴의 table)를 넣는다. 고친 것 수(종류별)"""
    f = (READINGS if table is None else table).get(prog["id"])
    if not f or not sg:
        return {}
    done = findings.apply(prog, f)
    done["과목군 목록"] = list_groups(prog, hist)
    done["편람 확인"] = by_book(prog, f.get("book") or {}, book or {})
    ok = {rid: proven(sg, prog["id"], rule) for rid, rule in (f.get("says") or {}).items()}
    ids = {r["id"] for v in prog.get("versions") or [] for r in v.get("requirements") or []}
    findings.MISSED.extend(f"{prog.get('program')} {prog['id']}: {k} {rid}" for k in ("says", "book") for rid in f.get(k) or {} if rid not in ids)
    out, cut, n = [], 0, 0
    for v in prog.get("versions") or []:
        lo, hi = v["entry_years"]
        here = [r["id"] for r in v.get("requirements") or [] if r["id"] in ok and r.get("status") != "확인"]
        spans: list[list[int]] = []
        found = {y: frozenset(rid for rid in here if y in ok[rid]) for y in range(lo, hi + 1)}
        for y in range(lo, hi + 1):
            if spans and found[y] == found[spans[-1][0]]:
                spans[-1][1] = y
            else:
                spans.append([y, y])
        cut += len(spans) - 1
        for a, b in reversed(spans):
            w = v if len(spans) == 1 else copy.deepcopy(v)
            if len(spans) > 1:
                w["entry_years"], w["split"] = [a, b], SPLIT_WHY
            for r in w["requirements"]:
                if r["id"] in found[a]:
                    snugenie._confirm(r, snugenie._source(prog, read_in(sg, prog["id"], f["says"][r["id"]], a, b)))
                    r.pop("note", None)
                    n += 1
            out.append(w)
    prog["versions"] = out
    return {k: c for k, c in {**done, "판 나눔": done.get("판 나눔", 0) + cut, "확인한 줄": n}.items() if c}
