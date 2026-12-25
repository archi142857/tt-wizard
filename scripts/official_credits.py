"""전공 학점(단일전공, 다른 전공 병행, 복수전공, 부전공)을 공식 자료로 확인한다(update234). requirements_import.py 가 스누지니 반영(snugenie.apply) 뒤에 부른다.

조사 자료의 학점은 값이 맞는데도 '부분'인 판이 많았다. 그러면 '전공 학점' 줄을 만들 수 없어서(requirements_lists.add_major_totals) 학생이 전공을 몇 학점 들어야 하는지 앱이 알려 주지 못했다
(2025학번은 과정 107개 가운데 52개). 근거는 두 가지다.
  1. 본부의 교과과정 해설(2018, 2020, 2022, 2024년 판)에서 <표 1> 졸업(수료) 이수학점 기준과 <표 2> 복수·부전공 이수학점 기준: MAIN, OTHER. 판마다 그해 신입생의 기준이다.
     판이 없는 해(2019, 2021, 2023)는 앞뒤 판의 학점이 같을 때만 쓴다. 다르면 비고에 적힌 적용 학번(SINCE)이 있을 때만 쓴다.
     2025학번부터는 해설로 확인하지 않는다: 새 판이 없고, 그해에 전공 학점을 바꾼 학과가 여럿이다(조소과, 조선해양공학과, 바이오시스템공학전공, 지역시스템공학전공).
  2. 학과가 스누지니에 올린 그 학년도의 졸업이수규정 글: TEXTS. 사람이 읽고 학점만 옮겼다(원문은 레포에 넣지 않는다, 법무 11/17). 가져올 때마다 그 글에 그 학점이 있는지 본다.
     '단일전공 이수 - 48, 다른 전공 병행이수 - 48' 꼴의 글은 그대로 읽는다(snugenie.STD).
그해 학과 글이 해설과 다르면 학과 글을 따른다. 판의 학점과 같을 때만 그 역할을 '확인'으로 적고(credits.roles) 값은 바꾸지 않는다. 틀린 값은 requirement_findings 에서 고친다.
판의 학번 가운데 일부만 확인되면 판을 나눈다. 음악대학은 세부전공마다 학점이 달라('세부전공별 이수학점 상이') 하지 않는다. 표준 라이브러리만.
"""

from __future__ import annotations

import copy
import re

import requirement_rules as rules
import requirements_lists
import snugenie

ROLES = ("single", "parallel", "double", "minor")
WAS = {"건설환경도시공학부": "건설환경공학부"}  # 해설 2024년 판까지의 이름(update254. 자료의 이름은 지금 것이다: requirements_import.rename)
EDITIONS = (2018, 2020, 2022, 2024)
READ = "2026-12-24"
SPLIT_WHY = "전공 학점을 확인한 학번이 달라 나눔(update234)"
SNU = "https://www.snu.ac.kr/webdata/uploads/kor/file/"
URLS = {2018: SNU + "2020/01/Explanation_kor_2018.pdf", 2020: SNU + "2020/12/Explanation_kor_2020.pdf",
        2022: SNU + "2023/02/Explanation_kor_2022.pdf", 2024: SNU + "2025/04/Explanation_kor_2024.pdf"}
TABLES = {1: "<표 1> 학사과정 졸업(수료) 이수학점 기준(8, 9쪽)", 2: "<표 2> 학사과정 복수·부전공 이수학점 기준(10, 11쪽)"}

# ---------------------------------------------------------------- 교과과정 해설
# 단과대학 → 과정(학과나 전공 이름. ''는 '아래 이외의 학과') → [(첫 판, 끝 판, 학점, 학점)]
ALL = (2018, 2024)
MAIN = {  # <표 1>: 단일전공 이수, 다른 전공 병행 이수
    "인문대학": {
        "": [(*ALL, 60, 39)],
        "불어불문학과 서어서문학과 노어노문학과": [(*ALL, 60, 42)],
        "아시아언어문명학부": [(*ALL, None, 39)],
    },
    "사회과학대학": {"": [(*ALL, 60, 39)]},
    "자연과학대학": {"": [(*ALL, 60, 39)]},
    "간호대학": {"": [(2018, 2018, 96, 96), (2020, 2024, 85, 85)]},
    "경영대학": {"": [(*ALL, 60, 39)]},
    "공과대학": {
        "건축학전공": [(*ALL, 110, 110)],
        "건축공학전공": [(*ALL, 73, 54)],
        "산업공학과": [(2018, 2018, 59, 43), (2020, 2024, 59, 49)],
        "원자핵공학과": [(2018, 2018, 62, 42), (2020, 2024, 62, 48)],
        "조선해양공학과": [(2018, 2018, 62, 39), (2020, 2024, 66, 45)],
        "전기·정보공학부": [(2018, 2018, 63, 42), (2020, 2024, 63, 45)],
        "컴퓨터공학부": [(2018, 2018, 63, 41), (2020, 2024, 63, 45)],
        "재료공학부 건설환경공학부": [(2018, 2018, 62, 54), (2020, 2024, 62, 48)],
        "화학생물공학부": [(2018, 2018, 62, 39), (2020, 2024, 62, 46)],
        "에너지자원공학과": [(2018, 2018, 62, 42), (2020, 2024, 62, 47)],
        "기계공학부": [(2018, 2018, 62, 42), (2020, 2024, 62, 45)],
        "항공우주공학과": [(*ALL, 62, 42)],
    },
    "농업생명과학대학": {
        "": [(*ALL, 48, 48)],
        "조경·지역시스템공학부 바이오시스템공학전공 응용생명화학전공": [(*ALL, 60, 48)],
        "농업·자원경제학전공": [(*ALL, 60, 39)],
        "응용생물학전공": [(2018, 2018, 48, 48), (2020, 2024, 52, 52)],
        "산업인력개발학전공": [(2018, 2020, 48, 48), (2022, 2024, 50, 50)],
    },
    "미술대학": {
        "동양화과": [(2018, 2020, 60, 52), (2022, 2024, 70, 62)],
        "서양화과": [(*ALL, 71, 61)],
        "조소과": [(*ALL, 68, 68)],
        "공예과 디자인과": [(*ALL, 69, 57)],
    },
    "사범대학": {
        "": [(*ALL, 60, 52)],
        "역사교육과": [(*ALL, 65, 59)],
        "교육학과": [(2018, 2020, 60, 52), (2022, 2024, 62, 62)],
    },
    "생활과학대학": {"": [(*ALL, 60, 48)], "아동가족학전공": [(*ALL, 60, 39)]},
    "수의과대학": {"수의예과": [(2018, 2018, 20, 20), (2020, 2024, 23, 23)], "수의학과": [(*ALL, 148, None)]},
    "약학대학": {"": [(2022, 2024, 174, 174)]},  # 6년제
    "의과대학": {"의예과": [(2018, 2022, 23, 23), (2024, 2024, 26, 26)], "의학과": [(*ALL, 148, None)]},
    "치의학대학원": {"": [(*ALL, 49, None)]},  # <표 1-1>
    "첨단융합학부": {"": [(2024, 2024, 60, 48)]},
}
OTHER = {  # <표 2>: 다른 학과 학생이 복수전공, 부전공으로 이수할 때
    "인문대학": {"": [(*ALL, 39, 21)]},
    "사회과학대학": {"": [(*ALL, 39, 21)]},
    "자연과학대학": {"": [(*ALL, 39, 21)]},
    "경영대학": {"": [(*ALL, 39, 21)]},
    "공과대학": {
        "": [(*ALL, 39, 21)],
        "건축학전공": [(*ALL, 110, 66)],
        "건축공학전공 원자핵공학과": [(2018, 2018, 39, 24), (2020, 2024, 39, 21)],
        "화학생물공학부": [(2018, 2022, 39, 24), (2024, 2024, 42, 24)],
        "전기·정보공학부": [(*ALL, 42, 24)],
        "기계공학부 항공우주공학과": [(2018, 2018, 42, 24), (2020, 2024, 39, 21)],
        "재료공학부": [(2018, 2018, 54, 21), (2020, 2024, 48, 21)],
        "건설환경공학부": [(2018, 2018, 54, 21), (2020, 2024, 39, 21)],
    },
    "농업생명과학대학": {
        "": [(*ALL, 48, 24)],
        "응용생물학전공": [(2018, 2018, 48, 24), (2020, 2024, 52, 24)],
        "응용생명화학전공": [(2018, 2022, 48, 24), (2024, 2024, 48, 30)],
        "산업인력개발학전공": [(2018, 2020, 39, 21), (2022, 2024, 41, 21)],
        "농업·자원경제학전공": [(*ALL, 39, 21)],
    },
    "미술대학": {
        "": [(*ALL, 48, 21)],
        "동양화과": [(2018, 2022, 48, 21), (2024, 2024, 62, 21)],
        "조소과": [(2018, 2022, 48, 21), (2024, 2024, 68, 21)],
        "공예과": [(2018, 2020, 48, 21), (2022, 2024, 57, 21)],
        "디자인과": [(*ALL, 57, 21)],
    },
    "사범대학": {"": [(*ALL, 52, 21)], "사회교육과": [(*ALL, 52, 30)], "역사교육과": [(*ALL, 53, 36)]},
    "생활과학대학": {"": [(*ALL, 39, 24)]},
    "첨단융합학부": {"": [(2024, 2024, 39, 24)]},
}
# 비고에 적힌 적용 학번: (과정, 역할들, 그 말이 적힌 판, 첫 학번). 그 학번부터 그 판의 학점이고, 그 앞 학번은 앞 판의 학점이다.
# <표 2> 공과대학의 '2021학년도 2학기 다전공 선발자(2020학번)부터', 화학생물공학부의 '2025학년도 2학기 다전공 선발자(2024학번)부터'는 넣지 않는다: 그 앞 학번이 그 뒤에 선발되면 어느 쪽인지 알 수 없다
SINCE = [
    ("간호학과", ("single", "parallel"), 2020, 2020),
    ("응용생물학전공", ("single", "parallel"), 2020, 2020),
    ("의예과", ("single", "parallel"), 2024, 2024),
    ("공예과", ("double",), 2022, 2017),  # '2017학년도 1학기 이수자부터 적용(진입시기 기준)'. 앞의 두 판은 이 학점을 적지 않았다
]
# 해설로 확인하지 않는 것: 과정 id → 역할들
NOT_GUIDE = {
    "p-d2e2af8f": ROLES,  # 지역시스템공학전공: 학과의 학번별 이수표준형태가 해설과 다르다(2020학번부터 65~71학점, requirement_findings.RURAL)
    "p-41637bd4": ("minor",),  # 국어교육과: 학과 선발 계획의 부전공은 34학점(해설 21)
    "p-ff570a3c": ("minor",),  # 응용생명화학전공: 부전공을 2024학년도 1학기부터 시작하면 30학점이라 학번만으로는 알 수 없다
}

# ---------------------------------------------------------------- 그 학년도의 학과 졸업이수규정 글(스누지니)
# 과정 id → [((첫 학번, 끝 학번), {역할: 학점})]. '14+12'는 글에 나누어 적힌 학점의 합
TEXTS = {
    # 인문대학
    "p-1d91d72d": [((2019, 2026), {"single": 60, "parallel": 42})],  # 불어불문학과
    "p-2408e57e": [((2019, 2026), {"parallel": 42})],  # 노어노문학과: 2018년 입학생부터
    "p-89f20073": [((2019, 2022), {"single": 60, "parallel": 39, "double": 39, "minor": 21})],  # 동양사학과
    "p-3f49cad7": [((2019, 2022), {"single": 60, "parallel": 39, "double": 39, "minor": 21})],  # 서양사학과
    "p-db3fc74e": [((2019, 2024), {"minor": 24})],  # 고고학전공: 해설은 21
    "p-0ec7f3f7": [((2019, 2024), {"minor": 24})],  # 미술사학전공: 해설은 21
    # 사회과학대학
    "p-03aa5ef6": [((2019, 2026), {"single": 60, "parallel": 39})],  # 심리학과
    "p-58032f4f": [((2019, 2026), {"single": 60, "parallel": 39, "double": 39, "minor": 21})],  # 인류학과
    "p-b13fbed6": [((2019, 2026), {"single": 60, "parallel": 39})],  # 사회학과
    "p-b148f5f4": [((2019, 2026), {"parallel": 39})],  # 사회복지학과: 단일전공(심화) 학점은 적혀 있지 않다
    "p-5235bf07": [((2019, 2026), {"single": 60, "parallel": 39})],  # 정치학전공
    "p-bbf86688": [((2019, 2025), {"single": 60, "parallel": 39})],  # 외교학전공: 2026학년도 칸에는 정치학전공의 글이 올라 있다
    # 공과대학
    "p-90504114": [((2019, 2026), {"single": 73})],  # 건축공학전공
    "p-a4068275": [((2019, 2026), {"single": 110, "parallel": 110})],  # 건축학전공(5년제): 단일과 병행을 가르지 않고 전공 110학점(해설도 둘 다 110)
    "p-1ff44350": [((2019, 2025), {"single": 62})],  # 건설환경공학부
    "p-49fa7eeb": [((2019, 2026), {"single": 59})],  # 산업공학과
    "p-825e63cf": [((2019, 2026), {"single": 62})],  # 원자핵공학과
    "p-121aa7bb": [((2021, 2026), {"single": 63, "parallel": 45})],  # 전기·정보공학부. 부전공, 연계전공과 함께면 48
    "p-18cd75ef": [((2019, 2019), {"single": 63, "parallel": 41, "double": 39, "minor": 21}),
                   ((2020, 2023), {"single": 63, "parallel": 45, "double": 39, "minor": 21})],  # 컴퓨터공학부. 부전공, 연계전공과 함께면 48
    # 농업생명과학대학
    "p-3ba62abd": [((2019, 2025), {"single": 60, "parallel": 39, "double": 39, "minor": 21})],  # 농업·자원경제학전공
    "p-fb9a2ae0": [((2021, 2025), {"single": 48, "parallel": 48, "double": 48, "minor": 24})],  # 지역정보학전공
    "p-55a75f4e": [((2019, 2026), {"single": 48, "parallel": 48})],  # 산림환경학전공
    "p-ee20a5ca": [((2022, 2025), {"single": 48, "parallel": 48})],  # 환경재료과학전공
    "p-ff402de1": [((2019, 2026), {"single": 50, "parallel": 50})],  # 산업인력개발학전공: 주전공 50(2020년 판까지의 해설은 48)
    "p-ff570a3c": [((2019, 2022), {"parallel": 48})],  # 응용생명화학전공
    "p-d65d42a1": [((2019, 2019), {"minor": 24})],  # 응용생물학전공
    # 미술대학
    "p-5c8ee76e": [((2019, 2026), {"single": 70, "parallel": 62})],  # 동양화과: 2018년과 2020년 판 해설은 60, 52
    "p-6a67f329": [((2019, 2026), {"single": 71, "parallel": 61})],  # 서양화과
    "p-1f9e8c1b": [((2024, 2024), {"single": 68, "parallel": 68}), ((2025, 2025), {"single": 70, "parallel": 70})],  # 조소과: 주전공
    "p-b4a82d66": [((2021, 2026), {"single": 69, "parallel": 57})],  # 공예과 금속공예전공
    "p-278a95e3": [((2021, 2026), {"single": 69, "parallel": 57})],  # 공예과 도자공예전공
    "p-421f1331": [((2019, 2026), {"single": 69, "parallel": 57})],  # 디자인과 시각디자인전공
    "p-7c104a63": [((2019, 2026), {"single": 69, "parallel": 57})],  # 디자인과 산업디자인전공
    # 사범대학
    "p-bf59d12c": [((2019, 2026), {"single": 62, "parallel": 62})],  # 교육학과: '복수전공 여부와 무관함'
    "p-41637bd4": [((2019, 2026), {"single": 60, "parallel": 52})],  # 국어교육과
    "p-2d920bdb": [((2019, 2026), {"single": 60, "parallel": 52})],  # 불어교육과
    "p-dcff7393": [((2019, 2026), {"single": 60, "parallel": 52})],  # 독어교육과
    "p-cae89602": [((2019, 2026), {"single": 60, "parallel": 52})],  # 사회교육과
    "p-ddda9e11": [((2019, 2026), {"single": 60, "parallel": 52})],  # 수학교육과
    "p-9baede1b": [((2019, 2026), {"single": 60, "parallel": 52})],  # 물리교육과
    "p-7e32b985": [((2019, 2026), {"single": 60, "parallel": 52})],  # 화학교육과
    "p-f61bbb8f": [((2019, 2026), {"single": 60, "parallel": 52})],  # 지구과학교육과
    # 수의과대학, 의과대학
    "p-79fbff13": [((2019, 2019), {"single": 20, "parallel": 20}), ((2020, 2022), {"single": 23, "parallel": 23}),
                   ((2023, 2025), {"single": 26, "parallel": 26})],  # 수의예과: 전공(필수)학점. 2024년 판 해설은 옛 값 23
    "p-5881562d": [((2025, 2025), {"single": "14+12", "parallel": "14+12"})],  # 의예과: 전공필수와 전공선택
}


def _cell(table: dict, prog: dict, edition: int, at: int) -> int | None:
    """해설의 그 판, 그 과정의 학점(at: 0 이나 1). 이름이 적힌 줄이 먼저, 없으면 '아래 이외의 학과'"""
    names = table.get("첨단융합학부" if prog.get("unit") == "첨단융합학부" else prog.get("college")) or {}
    program = re.sub(r"\(.*", "", prog.get("program") or "").strip()
    mine = {WAS.get(x, x) for x in (program, prog.get("unit"), re.sub(r"\(.*", "", prog.get("unit") or "").strip())}
    rows = next((rows for key, rows in names.items() if key and mine & set(key.split())), names.get("")) or []
    return next((row[2 + at] for row in rows if row[0] <= edition <= row[1]), None)


def guide(prog: dict, role: str, edition: int) -> int | None:
    """본부 교과과정 해설 그 판의 이 과정 학점"""
    at = ROLES.index(role)
    return _cell(MAIN if at < 2 else OTHER, prog, edition, at % 2)


def guide_editions(prog: dict, role: str, year: int, credits: int) -> tuple[int, ...]:
    """이 학번의 학점이 credits 임을 보이는 해설의 판들(없으면 빈 것)"""
    if role in NOT_GUIDE.get(prog["id"], ()) or prog.get("college") == requirements_lists.MUSIC or not EDITIONS[0] <= year <= EDITIONS[-1]:
        return ()
    before, after = max(e for e in EDITIONS if e <= year), min(e for e in EDITIONS if e >= year)
    names = {re.sub(r"\(.*", "", prog.get("program") or "").strip(), prog.get("unit")}
    for name, roles, edition, first in SINCE:
        if name in names and role in roles and year < edition:  # 비고에 적용 학번이 적힌 판보다 앞의 학번
            before = after = edition if year >= first else before
    return tuple(dict.fromkeys((before, after))) if guide(prog, role, before) == guide(prog, role, after) == credits else ()


def in_text(text: str | None, credits: int | str) -> bool:
    """글에 그 학점이 적혀 있는가('60학점', '주전공 학점계: 69'). '14+12'는 둘 다"""
    return bool(text) and all(re.search(rf"(?<!\d){n}\s*학점|학점계?\s*:\s*{n}(?!\d)", text) for n in str(credits).split("+"))


def stated(prog: dict, year: int, sg: dict | None) -> dict[str, int]:
    """그 학년도의 학과 글에 적힌 전공 학점 {역할: 학점}. 읽어 옮긴 학점이 글에 없으면 뺀다"""
    text = snugenie._year_text(sg, sg["codes"].get(prog["id"]) or [], year) if sg else None
    if not text:
        return {}
    m = snugenie.STD.search(text)
    out = {"single": int(m.group(3)), "parallel": int(m.group(4))} if m else {}
    for (lo, hi), credits in TEXTS.get(prog["id"]) or []:
        if lo <= year <= hi:
            out.update({role: sum(map(int, str(n).split("+"))) for role, n in credits.items() if in_text(text, n)})
    return out


def _guide_source(prog: dict, edition: int, table: int) -> str:
    """해설 그 판의 출처 열쇠. 조사 자료에 그 표가 이미 있으면 그것"""
    for k, s in (prog.get("sources") or {}).items():
        if s.get("url") == URLS[edition] and re.search(rf"표 ?{table}(?!\d|-)", s.get("locator") or ""):
            return k
    return rules.add_source(prog, {"title": f"서울대학교 {edition} 교과과정 해설", "url": URLS[edition], "locator": TABLES[table], "accessed": READ})


def proofs(prog: dict, year: int, credits: dict, sg: dict | None) -> dict[str, tuple]:
    """이 학번의 전공 학점 가운데 공식 자료로 확인되는 역할 → ('guide', 판들) 또는 ('text',)"""
    said, out = stated(prog, year, sg), {}
    for role in ROLES:
        n = credits.get(role)
        if not n or said.get(role, n) != n:
            continue
        editions = guide_editions(prog, role, year, n)
        if editions:
            out[role] = ("guide", editions)
        elif role in said:
            out[role] = ("text",)
    return out


def apply(prog: dict, sg: dict | None) -> dict[str, int]:
    """과정 하나의 판마다 아직 '확인'이 아닌 전공 학점을 확인한다. 판의 학번마다 확인된 역할이 다르면 판을 나눈다(새 학번이 먼저). 고친 것 수(종류별)"""
    done = {"판 나눔": 0, "학점": 0}
    if prog.get("kind") == "multi":
        return done
    out = []
    for v in prog.get("versions") or []:
        cr, (lo, hi) = v.get("credits") or {}, v["entry_years"]
        found = {y: {k: p for k, p in proofs(prog, y, cr, sg).items() if not requirements_lists.credit_sure(cr, k)} for y in range(lo, hi + 1)}
        spans: list[list[int]] = []
        for y in range(lo, hi + 1):
            if spans and set(found[y]) == set(found[spans[-1][0]]):
                spans[-1][1] = y
            else:
                spans.append([y, y])
        done["판 나눔"] += len(spans) - 1
        for a, b in reversed(spans):
            w = v if len(spans) == 1 else copy.deepcopy(v)
            if len(spans) > 1:
                w["entry_years"], w["split"] = [a, b], SPLIT_WHY
            for role in found[a]:
                keys: list[str] = []
                read = [y for y in range(a, b + 1) if found[y][role][0] == "text"]
                for e in sorted({e for y in range(a, b + 1) if found[y][role][0] == "guide" for e in found[y][role][1]}, reverse=True):
                    keys.append(_guide_source(prog, e, 1 if ROLES.index(role) < 2 else 2))
                if read:
                    keys.append(snugenie._source(prog, read))
                w["credits"].setdefault("roles", {})[role] = {"status": "확인", "src": keys}
                done["학점"] += 1
            out.append(w)
    prog["versions"] = out
    return done
