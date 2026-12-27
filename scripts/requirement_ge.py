"""학부대학이 해마다 내는 '대학별 교양 이수규정' 책자로 교양 줄을 채우고 고친다(update236). requirements_import.py 가 requirements_shapes.reshape 앞에서 부른다.

조사 자료에는 2019~2024학번 교양이 통째로 빠졌거나(사회과학대학, 농업생명과학대학), 학번마다 다른 학점이 한 줄에 섞였거나(미술대학, 음악대학),
'부분'과 '충돌'로 남은 줄이 있었다. 2019~2026학년도 책자 여덟 권을 모든 단과대학, 학과의 교양 줄과 하나씩 견주고, 다른 것만 여기에 적는다.
교양은 학과 안내보다 책자를 앞에 둔다(전공은 그 반대다: requirement_readings.py).

여기서는 글과 상태와 출처만 적는다. 세는 꼴은 글을 읽는 교양 규칙(requirements_lists.GE_RULES)이 만든다.
  BLOCKS   책자의 표 하나를 통째로 옮긴 줄 묶음: 교양 표 이름(ge_key) → (책자의 표, 이미 있는 줄의 id, [(id 끝, [(학번들, 글)])])
  SPREAD   학번마다 다른 값이 한 줄에 섞인 것: 교양 표 이름 → {줄 id: [(학번들, 글)]}
  ROWS     여러 과정에 같은 꼴의 id 로 있는 줄: [(줄 id 정규식, 바꿀 값)]
  FIXES    과정 하나의 줄: 꼴은 requirement_findings.FINDINGS
판은 전공 규정으로 나뉘어 있다. 교양이 그 안에서 학번마다 다르면 판을 더 나누지 않고 줄에 entry_years 를 단다(앱 requirements.js rowsForEntry). 표준 라이브러리만.
"""

from __future__ import annotations

import copy
import re

import requirement_findings as findings
import requirement_rules as rules
import requirements_lists as lists

READ = "2026-12-24"
FIRST, LAST = lists.FIRST_COHORT, lists.LAST_COHORT
OLD, NEW = (FIRST, 2024), (2025, LAST)  # 옛 교양(학문의 기초, 학문의 세계)과 2025학번부터의 공통교육과정

# ---------------------------------------------------------------- 출처

LISTED = "https://snuc.snu.ac.kr/이수규정/"  # 해마다의 책자가 걸린 쪽
_PDF = "https://snuc.snu.ac.kr/wp-content/uploads/sites/305/"
FILES = {2019: "2025/04/liberaledu_2019.pdf", 2020: "2025/04/liberaledu_2020.pdf", 2021: "2025/04/liberaledu_2021.pdf", 2022: "2025/04/liberaledu_2022.pdf",
         2023: "2025/12/liberaledu_2023_2.pdf", 2024: "2025/12/liberaledu_2024_2.pdf"}
PAGES = {  # 책자의 표 → 2019~2024학년도 PDF 쪽
    "사회과학대학": (2, 2, 2, 2, 3, 3), "자연과학대학": (3, 3, 3, 3, 4, 4), "간호대학": (4, 4, 4, 5, 6, 6), "경영대학": (5, 5, 5, 6, 7, 7),
    "공과대학(건축학과)": (13, 13, 6, 7, 9, 9), "공과대학(산업공학과)": (14, 14, 7, 8, 10, 10), "공과대학(원자핵공학과)": (17, 17, 8, 9, 11, 11),
    "공과대학(컴퓨터공학부)": (11, 11, 10, 11, 13, 13), "공과대학(에너지자원공학과)": (16, 16, 15, 16, 18, 18), "공과대학 광역모집": (0, 0, 0, 0, 8, 8),
    "농업생명과학대학 인문계": (18, 18, 18, 19, 21, 21), "농업생명과학대학 자연계": (19, 19, 19, 20, 22, 22), "미술대학": (20, 20, 20, 21, 23, 23),
    "사범대학": (21, 21, 21, 22, 25, 25), "사범대학(수학교육과)": (22, 22, 22, 23, 26, 26), "사범대학(물리, 화학, 생물교육과)": (23, 23, 23, 24, 27, 27),
    "사범대학(지구과학교육과)": (23, 23, 23, 24, 28, 28), "음악대학": (29, 29, 29, 31, 35, 35),
}


def title(first: int, last: int | None = None) -> str:
    """책자의 이름(라이팅 12/24). 2019, 2020학년도 책자만 '단과대학별'이다"""
    last = last or first
    return f"학부대학, {first if first == last else f'{first}~{last}'}학년도 {'단과대학별' if last <= 2020 else '대학별'} 교양 이수규정"


def book(table: str, first: int, last: int | None = None) -> dict:
    """2019~2024학년도 책자의 표. 한 해면 그 PDF, 여러 해면 책자가 해마다 걸린 쪽(줄마다 PDF 여섯을 늘어놓지 않게)"""
    pages = [(y, PAGES[table][y - FIRST]) for y in range(first, (last or first) + 1)]
    if len(pages) == 1:
        return {"title": title(first), "url": _PDF + FILES[first], "locator": f"PDF p.{pages[0][1]} □ {table}", "accessed": READ}
    runs: list[list[int]] = []
    for y, p in pages:
        if runs and runs[-1][2] == p:
            runs[-1][1] = y
        else:
            runs.append([y, y, p])
    where = ", ".join(f"{a if a == b else f'{a}~{b}'}학년도 {p}" for a, b, p in runs)
    return {"title": title(first, last), "url": LISTED, "locator": f"□ {table}(PDF 쪽: {where})", "accessed": READ}


def guide(table: str, page: int) -> dict:
    """2025학년도 표(새내기 길잡이의 이수규정)"""
    return {"title": "학부대학, 2025 서울대 새내기 기초교양교육과정 길잡이(공통교육과정 안내·이수규정)",
            "url": _PDF + "2026/02/2025-서울대-새내기-기초교양교육과정-길잡이_공통교육과정-안내-이수규정.pdf", "locator": f"PDF p.{page} □ {table}", "accessed": READ}


def now(table: str, page: int) -> dict:
    """2026학년도 표('상기 이수규정은 2025학년도 입학생부터 적용함')"""
    return {"title": "학부대학, 2026학년도 시행 단과대학별 공통교육과정 이수 규정", "url": _PDF + "2026/01/2026학년도-시행-공통교육과정-대학별-이수규정.pdf",
            "locator": f"PDF p.{page} □ {table}", "accessed": READ}


BOOK_URL = re.compile(r"/liberaledu_(20\d\d)")


def _titles(prog: dict) -> int:
    """조사 자료가 책자 여섯 권을 열일곱 가지 이름으로 적은 것을 하나로 맞춘다. 줄을 고치기 전에 해야 같은 책자의 같은 쪽이 출처 하나로 묶인다. 맞춘 출처 수"""
    n = 0
    for s in (prog.get("sources") or {}).values():
        if m := BOOK_URL.search(s.get("url") or ""):
            name = title(int(m.group(1)))
            n += s["title"] != name
            s["title"] = name
    return n


# ---------------------------------------------------------------- 되풀이되는 글

ONE_OF_THREE = "대학 글쓰기 1 + 대학 글쓰기 2(인문학, 사회과학, 과학기술글쓰기 중 1과목)"
PAIRS = f"{lists.MATH_TEXT} 중 한 가지"
LABS = "물리학, 화학(또는 고급화학), 생물학, 대기과학, 지구시스템과학 중 2과목 + 해당 실험 동시 수강"
SEVEN = "7개 영역(언어와 문학, 문화와 예술, 역사와 철학, 정치와 경제, 인간과 사회, 자연과 기술, 생명과 환경)"
NATURE = "자연과 기술 또는 생명과 환경 영역 3학점 이상 포함"
KEYS = "지성의 열쇠 9학점: 4개 영역 중 3개 영역 이상"
VERITAS = "베리타스 3학점(베리타스 강좌 1, 강좌 2, 실천 중)"


def _foreign(credits: str, teps: int = 900) -> str:
    return f"외국어 2개 교과목 {credits}학점. 입학 때 TEPS {teps}점(New TEPS {lists.TEPS_OLD_NEW[teps]}점) 이하이면 영어 1과목 필수"


MORE = "(외국어를 6학점보다 적게 수강하면 그만큼 늘어남)"  # 외국어는 2020학번까지 4~6학점이고 교양의 합은 같다
FOREIGN = [((2019, 2020), _foreign("4~6")), ((2021, 2024), _foreign("6"))]
FREE = [((2019, 2020), f"전체 교양 교과목 중 자유 선택 14학점{MORE}"), ((2021, 2024), "전체 교양 교과목 중 자유 선택 14학점")]


# ---------------------------------------------------------------- 표 하나를 통째로

BLOCKS = {
    "사회과학대학": ("사회과학대학", r"(.+-ge-soc)-total", [
        ("old-total", [(OLD, "교양 36학점 이상")]),
        ("old-writing", [(OLD, "사고와 표현 4학점: 대학 글쓰기 1, 대학 글쓰기 2: 사회과학글쓰기")]),
        ("old-foreign", [((2019, 2020), _foreign("4~6", 800)), ((2021, 2022), _foreign("6", 800)), ((2023, 2024), _foreign("6"))]),
        ("old-world", [(OLD, f"학문의 세계 12학점: {SEVEN} 중 4개 영역 이상, {NATURE}")]),
        ("old-free", FREE)]),
    "농업생명과학대학 자연계": ("농업생명과학대학 자연계", r"(ge-cals-natural)(?:-.+)?", [
        ("", [(NEW, "교양 36학점 이상")]),
        ("writing", [(NEW, f"글쓰기와 말하기 4학점: {ONE_OF_THREE}")]),
        ("foreign", [(NEW, _foreign("6"))]),
        ("math", [(NEW, f"수학 6학점: {PAIRS}")]),
        ("science", [(NEW, f"과학 8학점: {LABS}")]),
        ("keys", [(NEW, KEYS)]),
        ("veritas", [(NEW, VERITAS)]),
        ("old-total", [(OLD, "교양 36학점 이상")]),
        ("old-writing", [(OLD, f"사고와 표현 4학점: {ONE_OF_THREE}")]),
        ("old-foreign", FOREIGN),
        ("old-math", [(OLD, f"수량적 분석과 추론 6학점: {PAIRS}")]),
        ("old-science", [(OLD, f"과학적 사고와 실험 8학점: {LABS}")]),
        ("old-world", [(OLD, "학문의 세계 12학점: 언어와 문학 또는 문화와 예술 3 + 역사와 철학 3 + 정치와 경제 3 + 인간과 사회 3")])]),
    "농업생명과학대학 인문계(농경제사회학부)": ("농업생명과학대학 인문계", r"(ge-cals-humanities)(?:-.+)?", [
        ("", [(NEW, "교양 36학점 이상")]),
        ("writing", [(NEW, f"글쓰기와 말하기 4학점: {ONE_OF_THREE}")]),
        ("foreign", [(NEW, _foreign("6"))]),
        ("msc", [(NEW, "학문의 토대 > 수학·과학·컴퓨팅 3학점")]),
        ("keys", [(NEW, KEYS)]),
        ("veritas", [(NEW, VERITAS)]),
        ("free", [(NEW, "전체 교양 교과목 중 자유 선택 11학점")]),
        ("old-total", [(OLD, "교양 36학점 이상")]),
        ("old-writing", [(OLD, f"사고와 표현 4학점: {ONE_OF_THREE}")]),
        ("old-foreign", FOREIGN),
        ("old-world", [(OLD, "학문의 세계 6학점: 언어와 문학 또는 문화와 예술 또는 역사와 철학 3 + 정치와 경제 또는 인간과 사회 3")]),
        ("old-nature", [(OLD, "학문의 세계 6학점: 자연과 기술 3 + 생명과 환경 3. 둘 중 한 영역은 학문의 기초(수량적 분석과 추론, 과학적 사고와 실험, 컴퓨터와 정보 활용) "
                              "1과목(3학점)으로 대체 가능")]),
        ("old-free", FREE)]),
    "농업생명과학대학 스마트시스템과학과": (None, r"(smart-ge)(?:-.+)?", [  # 2025학번부터 있는 학과
        ("", [(NEW, "교양 42학점 이상")]),
        ("writing", [(NEW, f"글쓰기와 말하기 4학점: {ONE_OF_THREE}")]),
        ("foreign", [(NEW, _foreign("6"))]),
        ("math", [(NEW, f"수학 6학점: {PAIRS}")]),
        ("science", [(NEW, f"과학 8학점: {LABS}")]),
        ("computing", [(NEW, "컴퓨팅 6학점: 컴퓨터의 개념 및 실습, 과학 계산을 위한 컴퓨터 활용, 인공지능 입문, 컴퓨팅 기초, 컴퓨팅 핵심, 컴퓨팅 응용 중 2과목")]),
        ("keys", [(NEW, KEYS)]),
        ("veritas", [(NEW, VERITAS)])]),
}
LISTS = {"smart-ge-computing": (2, "F37.202 컴퓨터의 개념 및 실습 3; F37.203 과학 계산을 위한 컴퓨터 활용 3; F37.304 인공지능 입문 3; F37.101 컴퓨팅 기초: 처음 만나는 컴퓨팅 3; "
                                   "F37.204 컴퓨팅 핵심: 컴퓨터로 생각하기 3; F37.301 컴퓨팅 응용: 기계학습 개념 및 실습 3; F37.303 컴퓨팅 응용: 자연어처리의 기초 3; "
                                   "F37.302 컴퓨팅 응용: 데이터사이언스의 기초 3")}  # 과목이 정해진 줄: id → (과목 수, 과목)

SPREAD = {k: {"ge-foreign": FOREIGN, "ge-free": FREE} for k in ("미술대학", "음악대학")}


def seen(v: dict) -> tuple[int, int]:
    """이 판을 보는 학생의 입학 연도. 전공 진입 연도로 고르는 판은 그보다 앞에 입학한 학생도 본다"""
    lo, hi = v["entry_years"]
    return (FIRST, hi) if lists.by_major(v) else (lo, hi)


def laid(v: dict, base: dict, parts: list[tuple[tuple[int, int], str]], src) -> list[dict]:
    """학번마다 글이 다른 줄을 이 판에 드는 만큼만. 판의 학번을 다 덮지 않는 줄에만 entry_years 를 단다. 첫 줄은 base 의 id, 그다음 줄은 id 끝에 첫 학번.
    src: 글의 학번들 → 출처 열쇠들"""
    lo, hi = seen(v)
    out: list[dict] = []
    for (a, b), text in parts:
        years = [max(a, lo), min(b, hi)]
        if years[0] > years[1]:
            continue
        row = {**copy.deepcopy(base), "id": f"{base['id']}-{years[0]}" if out else base["id"], "text": text, "src": src((a, b))}
        row.pop("entry_years", None)
        if years != [lo, hi]:
            row["entry_years"] = years
        out.append(row)
    return out


def _blocks(prog: dict) -> int:
    """BLOCKS 의 줄을 넣는다. 그 표의 줄이 이미 있으면 그 자리에서 바꾸고(농업생명과학대학), 하나도 없는 옛 학번 판에는 맨 앞에 넣는다(사회과학대학). 넣은 줄 수"""
    if prog.get("kind") != "major" or prog.get("ge_key") not in BLOCKS:
        return 0
    table, own, block = BLOCKS[prog["ge_key"]]
    rows = [r for v in prog["versions"] for r in v["requirements"] if re.fullmatch(own, r["id"])]
    prefix, src = re.fullmatch(own, rows[0]["id"]).group(1), rows[0]["src"]  # 새 교양 줄의 출처는 조사 자료의 것 그대로
    n = 0
    for v in prog["versions"]:
        old = v["requirements"]
        mine = [r for r in old if re.fullmatch(own, r["id"])]
        new = []
        for suffix, parts in block:
            rid = f"{prefix}-{suffix}" if suffix else prefix
            count, codes = LISTS.get(rid) or (None, "")
            base = {"id": rid, "type": "ge", "applies_to": ["single", "parallel"], "text": "", "min_count": count, "min_credits": None,
                    "courses": findings.courses(codes), "status": "확인"}
            new += laid(v, base, parts, lambda years: [rules.add_source(prog, book(table, *years))] if years[1] <= OLD[1] else list(src))
        if not new:
            continue
        if not mine and any(r["type"] == "ge" for r in old):
            raise ValueError(f"{prog['id']} {v['entry_years']}: 다른 교양 줄이 이미 있다")
        at = old.index(mine[0]) if mine else 0
        v["requirements"] = [*old[:at], *new, *(r for r in old[at:] if not any(r is x for x in mine))]
        n += len(new)
    return n


def _spread(prog: dict) -> int:
    """SPREAD 의 줄을 학번마다 나눈다. 나눈 줄 수"""
    table = SPREAD.get(prog.get("ge_key")) or {}
    n = 0
    for v in prog.get("versions") or []:
        if v["entry_years"][1] > OLD[1]:
            continue
        out = []
        for r in v["requirements"]:
            new = laid(v, r, table[r["id"]], lambda years: [rules.add_source(prog, book(prog["ge_key"], *years))]) if r["id"] in table else None
            out += new or [r]
            n += len(new or [])
        v["requirements"] = out
    return n


# ---------------------------------------------------------------- 사범대학 권장과목

STARS = ("학문의 세계 12학점: 언어와 문학 또는 문화와 예술 3 + 역사와 철학 3 + 정치와 경제 또는 인간과 사회 3 + 자연과 기술 또는 생명과 환경 3, "
         "'언어와 문학, 문화와 예술, 역사와 철학' 영역 권장과목 1과목 필수")
EDUCATION = {"edu-math": "사범대학(수학교육과)", "edu-phy": "사범대학(물리, 화학, 생물교육과)", "edu-chem": "사범대학(물리, 화학, 생물교육과)",
             "edu-bio": "사범대학(물리, 화학, 생물교육과)", "edu-earth": "사범대학(지구과학교육과)"}


def _stars(prog: dict) -> int:
    """사범대학의 '권장과목 1과목 필수'는 학문의 세계 12학점 안에서 채운다. 따로 선 줄이면 로드맵이 한 과목을 더 놓으니, 다른 단과대학처럼 학문의 세계 줄의 조건으로 옮긴다.
    고친 판 수"""
    n = 0
    for v in prog.get("versions") or []:
        rows = {r["id"]: r for r in v["requirements"]}
        for rid in [x for x in rows if x.endswith("-geold-reco")]:
            name = rid.removesuffix("-geold-reco")
            world = rows[f"{name}-geold-world"]
            for k in ("extra", "note"):
                world.pop(k, None)
            world.update({"text": STARS, "status": "확인", "src": [rules.add_source(prog, book(EDUCATION.get(name, "사범대학"), *OLD))]})
            v["requirements"] = [r for r in v["requirements"] if r["id"] != rid]
            n += 1
    return n


# ---------------------------------------------------------------- 여러 과정에 있는 줄

SURE = {"status": "확인", "note": None}
_SCIENCE = "자연과학대학(공통)"
ROWS = [  # 자연과학대학: 필수 과목을 세는 수학 줄, 과학 줄과 따로, 영역 전체가 24학점이다. 확인 필요로 두었을 때는 필수 과목만으로 다 찬 듯이 보였다
    (r"\w+-ge-old-qs-area", {"years": OLD, **SURE, "src": (book("자연과학대학", *OLD),)}),
    (r"\w+-ge-msc-area", {"years": (2025, 2025), **SURE, "src": (guide(_SCIENCE, 6),)}),
    (r"\w+-ge-msc-area", {"years": (2026, 2026), **SURE, "src": ({**now(_SCIENCE, 6), "locator": "PDF p.6~7 □ 자연과학대학(공통)과 기초수학과학 교과목 수강의무 면제"},)}),
]
ONE_YEAR = re.compile(r"(교양 \d+학점 이상)\(20\d\d학번\)")  # 학번이 여럿인 판에도 한 학번만 적혀 있던 글


def _rows(prog: dict) -> int:
    """ROWS 의 줄과 교양 학점 줄의 글을 고친다. 고친 줄 수"""
    n = 0
    for v in prog.get("versions") or []:
        for r in v["requirements"]:
            for fact in (f for pattern, f in ROWS if re.fullmatch(pattern, r["id"]) and rules._covers(f["years"], v)):
                rules._set_fact(prog, r, fact)
                n += 1
            if r["type"] == "ge" and (m := ONE_YEAR.fullmatch(r["text"])):
                r["text"] = m.group(1)
                n += 1
    return n


# ---------------------------------------------------------------- 과정 하나의 줄

def _world(k: int) -> str:
    return f"학문의 세계 12학점: {SEVEN} 중 {k}개 영역 이상"


def _architecture(p: str) -> dict:
    """건축학전공과 건축공학전공(표가 같다). 2019학번은 본부 해설이 없어 비어 있던 줄까지"""
    table = "공과대학(건축학과)"
    own = {"years": (2019, 2019), **SURE, "src": (book(table, 2019),)}
    return {"rows": {
        f"{p}-ge-writing": {**own, "min_count": 2, "text": "사고와 표현 2~4학점: [1-1] 대학 글쓰기 1(필수), [1-2] 대학 글쓰기 2: 과학기술글쓰기. 대학 글쓰기 2는 건축디자인이론 2나 "
                                                           "건축공학시스템설계로 대체 가능(대체하면 교양 학점으로는 인정되지 않음)",
                            "courses": findings.courses("L0440.000600 대학 글쓰기 1 2 ~ F11.101; L0440.000900 대학 글쓰기 2: 과학기술글쓰기 2 ~ F11.203; "
                                                        "M1498.002000 건축디자인이론 2 3; 4013.315 건축공학시스템설계 3")},
        f"{p}-ge-lang": {**own, "text": _foreign("4~6")},
        f"{p}-ge-math": {**own, "auto": "ge_book", "min_credits": 9, "name": "수량적 분석과 추론",  # auto: 2020학번부터의 표를 읽는 꼴(requirements_shapes)을 건너뛴다
                         "text": "수량적 분석과 추론 9학점: [1-1] 수학 1과 수학연습 1(또는 고급수학 1과 고급수학연습 1), [1-2] 수학 2와 수학연습 2(또는 고급수학 2와 고급수학연습 2), [2-1] 공학수학 1",
                         "courses": findings.courses("L0442.000100 수학 1 2 ~ F31.104; L0442.000200 수학연습 1 1 ~ F31.104L; L0442.000500 고급수학 1 2 ~ F31.106; "
                                                     "L0442.000600 고급수학연습 1 1 ~ F31.106L; L0442.000300 수학 2 2 ~ F31.105; L0442.000400 수학연습 2 1 ~ F31.105L; "
                                                     "L0442.000700 고급수학 2 2 ~ F31.107; L0442.000800 고급수학연습 2 1 ~ F31.107L; 033.014 공학수학 1 3 ~ F31.201")},
        f"{p}-ge-world": [{"years": (2020, 2023), **SURE, "src": (book(table, 2020, 2023),)},
                          {**own, "text": "학문의 세계 12학점: 언어와 문학 3 + 문화와 예술 3 + 역사와 철학 3 + 정치와 경제 또는 인간과 사회 3"}]}}


BUSINESS = {  # 경영대학의 학번별 졸업기준(조사 자료에 이미 있는 출처와 같다)
    (2021, 2022): findings._doc("경영대학, 졸업기준(2021~2022학번) PDF <2026.03.25. 개정>", "https://cba.snu.ac.kr/download/b33zba6ze92zdc1zaebz728z860z7a1z710zb64z04",
                                "4항 교양(외국어 6, 학문의 세계 '3개 영역 이상'), 5항 전공(전필 30)", "2026-11-12"),
    (2019, 2020): findings._doc("경영대학, 졸업기준(2019~2020학번) PDF <2026.03.25. 개정>", "https://cba.snu.ac.kr/download/973zbafz38bzf50z346z34fz1e4zc86z5a0z87czd5",
                                "4항 교양(외국어 4-6, 전체 교양 3-5, 학문의 세계 '3개 영역 이상'), 5항 전공(전필 30, 2영역 생산관리 251.320)", "2026-11-12")}


def _areas(*names: str, **kw) -> dict:
    """새 교양 영역을 세는 값(융합학습과학전공: 학번이 여러 체계에 걸치는 판이라 글을 읽는 규칙이 어느 체계인지 모른다)"""
    return {"groups": [lists.area_group(a, "new") for a in names], **kw}


_LEARNING = {"entry_years": None, "status": "확인", "note": None, "min_count": None, "src": (now("사범대학(융합학습과학전공)", 36),)}

FIXES: dict[str, dict] = {
    "p-18cd75ef": {"rows": {"cse-ge-world": [{"years": (2020, 2023), **SURE, "src": (book("공과대학(컴퓨터공학부)", 2020, 2023),)},
                                             {"years": (2019, 2019), **SURE, "src": (book("공과대학(컴퓨터공학부)", 2019),)}]}},
    "p-90504114": _architecture("archae"), "p-a4068275": _architecture("arch5"),
    "p-825e63cf": {"rows": {"nuc-ge-world": {  # 책자의 '문화와 예술 (3)'과 '인간과 사회 (3)'은 따로 있는 창의성, 사회성 교과목(nuc-social-creative)이다
        "years": (2019, 2019), **SURE, "src": (book("공과대학(원자핵공학과)", 2019),), "text": "학문의 세계 6학점: 역사와 철학 3 + 언어와 문학 또는 정치와 경제 3"}}},
    "p-49fa7eeb": {"rows": {"ie-ge-world": [  # 공과대학 다른 학과와 달리 일곱 영역이 다 든다
        {"years": (2020, 2023), "text": _world(3), "src": (book("공과대학(산업공학과)", 2020, 2023),)},
        {"years": (2024, 2024), "text": _world(4), "src": (book("공과대학(산업공학과)", 2024),)}]}},
    "p-5754ebe4": {"rows": {"ere-ge-computing": {
        "years": (2023, 2023), "text": "컴퓨터와 정보 활용 3학점: 컴퓨터의 개념 및 실습, 컴퓨팅 기초, 컴퓨팅 핵심, 컴퓨팅 응용 중 3학점", "src": (book("공과대학(에너지자원공학과)", 2023),),
        "courses": findings.courses("035.001 컴퓨터의 개념 및 실습 3; L0444.000400 컴퓨팅 기초: 처음 만나는 컴퓨팅 3; L0444.000500 컴퓨팅 핵심: 컴퓨터로 생각하기 3; "
                                    "L0444.000600 컴퓨팅 응용: 기계학습 개념 및 실습 3; L0444.000700 컴퓨팅 응용: 자연어처리의 기초 3; L0444.000800 컴퓨팅 응용: 데이터사이언스의 기초 3")}}},
    "p-1ff44350": {"rows": {"cee-ge-computing": {"years": (2026, 2026), "text": "컴퓨팅 3학점: [1-2] 컴퓨터의 개념 및 실습", "src": (now("공과대학(건설환경공학부)", 12),)}}},
    "p-dc24e59c": {"rows": {"biz-ge-world": [  # 2022학번까지는 책자(4개)와 경영대학 졸업기준(3개)이 다르다(requirements_lists.rule_world)
        *({"years": years, **SURE, "extra": None, "min_count": None, "src": (own, book("경영대학", 2019, 2022)),
           "text": f"{_world(4)}, {NATURE}. 경영대학 졸업기준에는 3개 영역 이상으로 적혀 있음"} for years, own in BUSINESS.items()),
        *({"years": (y, y), **SURE, "extra": None, "min_count": None, "sources": (book("경영대학", y),), "text": f"{_world(4)}, {NATURE}"} for y in (2023, 2024))]}},
    "p-234741e0": {"rows": {"nur-ge-free": [{"years": (y, y), **SURE, "extra": None, "min_credits": None, "src": (book("간호대학", y),),
                                             "text": f"전체 교양 교과목 중 자유 선택 3학점{MORE}"} for y in (2019, 2020)]}},
    "p-d75e8638": {"rows": {"eng-gw-ge-total": [
        {"years": (2023, 2024), **SURE, "sum": {"of": "ge"}, "name": "교양 학점", "src": (book("공과대학 광역모집", 2023, 2024),)},
        {"years": (2025, 2026), **SURE, "sum": {"of": "ge"}, "name": "교양 학점", "src": (guide("공과대학 광역모집 [1-1]", 10), now("공과대학 광역모집 [1-1]", 11))}]}},
    "p-38d77850": {"rows": {"chem-ge-keys": [  # 화학부 안내에는 '4개 영역 중 3개'로만 적혀 있다
        {"years": (2025, 2025), **SURE, "extra": None, "src": (guide(_SCIENCE, 6),)}, {"years": (2026, 2026), **SURE, "extra": None, "src": (now(_SCIENCE, 6),)}]}},
    **{pid: {"rows": {"pharm-ge-computing": {"years": (2025, 2026), **SURE, "extra": None, "src": (guide("약학대학(6년제)", 46), now("약학대학(6년제)", 42))}}}
       for pid in ("p-11daf6a5", "p-e7ca2382")},
    "p-2249d85e": {  # 2026학년도에 새로 생긴 전공이라 표가 하나다: '입학년도와 관계없이 2026학년도 기준 2, 3, 4학년 학생에 적용함'
        "rows": {
            "edu-lsci-ge-total": {**_LEARNING, "text": "교양 36학점 이상"},
            "edu-lsci-ge-writing": {**_LEARNING, "min_count": 2},
            "edu-lsci-ge-lang": {**_LEARNING, "min_count": 2, "text": _foreign("6"), "name": "외국어", "extra": {"groups": [lists.area_group("외국어", "new", min_count=2)]}},
            "edu-lsci-ge-msc": {**_LEARNING, "text": "학문의 토대 > 수학·과학·컴퓨팅 6학점", "name": "수학·과학·컴퓨팅", "extra": _areas("수학·과학·컴퓨팅")},
            "edu-lsci-ge-keys": {**_LEARNING, "text": KEYS, "name": "지성의 열쇠", "extra": _areas(*lists.KEYS, min_areas=3)},
            "edu-lsci-ge-veritas": {**_LEARNING, "text": VERITAS, "name": "베리타스", "extra": _areas("베리타스")},
            "edu-lsci-ge-pe": {**_LEARNING, "min_credits": 2, "text": "지성의 확장 > 예술과 체육 2학점: 체육 영역 1학점 이상 포함", "name": "예술과 체육",
                               "extra": {"groups": [lists.area_group("예술과 체육", "new"), lists.area_group("체육", "new", min_credits=1, also=True)]}},
            "edu-lsci-ge-free": _LEARNING}},
}


# 입학 연도와 상관없이 한 해의 교양 표를 쓰는 과정 → 그해(update282). 융합학습과학전공은 '입학년도와 관계없이 2026학년도 기준 2, 3, 4학년 학생에 적용함'이라, 2026학년도에 영역이 바뀐 과목(공공행정의 이해)도 그해의 영역으로 본다
TABLE_YEAR = {"p-2249d85e": 2026}


def apply(prog: dict) -> dict[str, int]:
    """과정 하나의 교양 줄을 책자대로. 넣거나 고친 줄 수(종류별)"""
    if prog["id"] in TABLE_YEAR:
        for v in prog["versions"]:
            v["ge_year"] = TABLE_YEAR[prog["id"]]
    done = {"이름": _titles(prog), "표": _blocks(prog), "학번마다": _spread(prog), "권장과목": _stars(prog), "여러 과정": _rows(prog)}
    for k, n in findings.apply(prog, FIXES.get(prog["id"]) or {}).items():
        done[k] = done.get(k, 0) + n
    return {k: n for k, n in done.items() if n}
