"""졸업 요건 줄을 셈이 맞는 꼴로 바로잡는다(update190, 백엔드 12/15 전수 확인).

requirements_import.py 가 부른다. 조사 자료는 사람이 읽게 적은 글이라 목록을 그대로 세면 틀리는 곳이 있었다(줄마다 세는 꼴은 requirements_shapes.py).
  1. fix_alts    대체 번호(alt_codes) 가운데 잘못 읽힌 것을 고치고, 그 자리에 인정될 뿐 다른 과목인 번호를 or_codes 로 가린다
                 (앱은 alt_codes 를 '같은 과목의 다른 번호'로 보아 둘을 다 들으면 재수강으로 친다)
  2. add_accepted  조사 자료의 글과 쪽지에만 적혀 있던 '대신 들어도 되는 과목'을 or_codes 로(그 과목으로 들은 학생에게 '남음'으로 보였다)
  3. merge_same  한 목록에 옛 번호와 새 번호로 두 번 적힌 과목을 하나로('대학 글쓰기 1' 하나로 두 과목이 찼다)
  4. one_list    분야와 갈래에 든 과목을 줄의 목록에서 뺀다(시트가 둘을 다 그려서 같은 과목이 두 번 나왔다)
  5. split_whole 필수 과목과 전체 학점이 한 줄에 적힌 복수전공과 부전공을 '필수' 줄과 '전체 학점' 줄로
                 (목록에는 필수만 있어서 전공선택을 아무리 들어도 전체 학점이 차지 않았다)
  6. one_role_each    복수전공과 부전공을 함께 적은 줄을 역할마다 한 줄로(update233. 부전공 학생에게도 줄 이름이 '복수전공'으로 나왔다)
  7. add_role_totals  복수전공이나 부전공을 고른 학생에게 전체 학점 줄이 없던 과정에 그 줄을(판의 학점 credits.double, credits.minor)
  8. add_ge_totals    교양 줄은 있는데 세는 '교양 학점' 줄이 없던 판에 그 줄을(판의 학점과 학교 교양 학점 표가 같을 때만)
  9. fit_roles        역할마다 기준이 다른 학점 합 줄에서 기준이 없는 역할을 뺀다(복수전공생에게 '기준 수가 없는 조건'으로 보였다)
  10. add_shares      한 과목을 두 줄에 함께 세는 것이 규정인 줄 짝을 적는다(사범대 기본이수와 전공필수처럼. 앱이 '확인 필요'로 두던 것)
  11. leave_out       전공 학점 합에 들지 않는 다른 학과 과목을 그 합의 sum.not 에 적는다(update230. 주전공만 인정하는 공학개론이 복수전공 학점에도 들어갔다)
표준 라이브러리만 쓴다.
"""

from __future__ import annotations

import copy
import re

import requirement_repeats
import requirements_lists

# ---------------------------------------------------------------- 대체 번호

# 조사 자료의 대체 번호가 범위로 적혀 있거나('652.275~652.278') 다른 과목을 가리키던 것: (과정, 번호) → 맞는 대체 번호
WRONG_ALTS = {
    ("p-8bc02fbf", "M3535.001700"): ["652.275"],  # 음악학세미나 1~4 = 음악이론세미나 1~4(차례대로)
    ("p-8bc02fbf", "M3535.001800"): ["652.276"],
    ("p-8bc02fbf", "M3535.001900"): ["652.277"],
    ("p-8bc02fbf", "M3535.002000"): ["652.278"],
    ("p-38d77850", "034.024"): ["F34.103L"],  # 화학실험. F34.104L 은 '화학실험 1'(034.022)
}

# 같은 과목이 아니라 그 자리에 인정되는 다른 과목(둘 다 들을 수 있다). 번호 → 다른 과목의 번호
OTHER_COURSES = {
    "445.213A": ["M1569.003000", "M1569.002800"],  # 재료물리화학1: 세라믹재료개론이나 금속재료개론으로 대신(재료공학부 2026-09 안내)
    "200.113A": ["M1312.002900"],  # 커뮤니케이션의 이해와 커뮤니케이션학 입문은 2021~2025년에 함께 열렸다
    "M1312.002900": ["200.113A"],
    "6521.2220": ["6521.2240"],  # 작곡실기: 전자음악 전공은 전자음악실기
    "M2183.003200": ["M2183.000100"],  # 지휘자를 위한 피아노: 2021년 1학기까지 선택실기(피아노)
    "M1858.001200": ["M1858.000300"],  # 동아시아고중세사: 2019~2022학년도에 역사교육과 복수전공, 부전공에 진입했으면 동아시아근대사
}

# 한 과목이 둘로 나뉜 것(국악과 합주, 2022년부터 1과 2): 옛 번호 → 나뉜 두 과목. 목록에서는 두 과목으로 적는다
SPLIT_COURSES = {
    "6541.1249": [("M2183.003900", "정악합주1"), ("M2183.004000", "정악합주2")],
    "6541.2250": [("M2183.004100", "국악관악합주1"), ("M2183.004200", "국악관악합주2")],
    "6541.4427": [("M2183.004300", "국악현악합주1"), ("M2183.004400", "국악현악합주2")],
    "6541.3320": [("M2183.004500", "민속악합주1"), ("M2183.004600", "민속악합주2")],
    "6541.4424": [("M2183.004700", "국악실내악1"), ("M2183.004800", "국악실내악2")],
}


def _lists(r: dict):
    """요건 줄에 든 과목 목록들(줄의 courses, 분야와 갈래의 courses)"""
    e = r.get("extra") or {}
    yield r, "courses"
    for k in ("groups", "paths"):
        for g in e.get(k) or []:
            if isinstance(g, dict) and isinstance(g.get("courses"), list):
                yield g, "courses"


def fix_alts(prog: dict) -> int:
    """잘못 읽힌 대체 번호를 고치고(WRONG_ALTS), 둘로 나뉜 과목을 두 과목으로 적고(SPLIT_COURSES), 다른 과목인 대체 번호를 or_codes 로 가린다. 고친 과목 수"""
    n = 0
    for v in prog.get("versions") or []:
        for r in v.get("requirements") or []:
            for box, key in _lists(r):
                out = []
                for c in box.get(key) or []:
                    right, others = WRONG_ALTS.get((prog["id"], c.get("code"))), c.get("or_codes") or []
                    if right is not None and [a for a in c.get("alt_codes") or [] if a not in others] != right:
                        c["alt_codes"] = [*right, *others]
                        n += 1
                    parts = SPLIT_COURSES.get(c.get("code"))
                    if parts and len(c.get("alt_codes") or []) > 1:
                        n += 1
                        for i, (code, name) in enumerate(parts):
                            d = {k: x for k, x in c.items() if k != "alt_codes"}
                            d.update({"code": code, "name": name})
                            if i == 0:
                                d["alt_codes"] = [c["code"]]  # 옛 번호로 들은 것은 첫 과목으로 센다
                            out.append(d)
                        continue
                    other = [a for a in OTHER_COURSES.get(c.get("code"), []) if a in (c.get("alt_codes") or [])]
                    if set(other) - set(others):
                        c["or_codes"] = [*other, *(a for a in others if a not in other)]
                        n += 1
                    out.append(c)
                if box.get(key) is not None:
                    box[key] = out
    return n


# ---------------------------------------------------------------- 대신 들어도 되는 과목

# 목록의 과목 대신 들어도 그 자리에 인정되는 과목. 조사 자료에는 줄의 글과 쪽지에만 있었다: (줄 id, 이 학번까지만(None 이면 모두), 목록의 번호, 대신 인정되는 번호들)
ACCEPTED = [
    # 역사학부로 합쳐지기 전에 들어온 학생(2022학번까지)이 지금 듣는 과목
    ("ah22-core", None, "100.137", ["M2169.004700", "M3545.002300"]),  # 동양사학입문 ← 아시아사입문(2022학년도까지, 2023학년도부터)
    ("ah22-core", None, "111.154A", ["M3533.000500"]),  # 동양사한문사료강독 ← 한문사료강독 2
    ("ah22-core", None, "111.404", ["M3533.000600"]),  # 동양사학연구지도 ← 역사학 논문쓰기 2
    ("kh22-core", None, "109.319B", ["M3533.001500"]),  # 한국사논문쓰기 ← 역사학 논문쓰기 1
    ("kh22-core", None, "109.321", ["M3533.001400"]),  # 한국사한문강독 ← 한문사료강독 1
    ("kh22-minor", None, "109.321", ["M3533.001400"]),
    # 영어영문학과 2026년 개편: 2025학번까지의 개관 과목
    ("eng-survey-19", None, "M1236.000700", ["M1236.005200"]),  # 영국문학개관 1 ← 영문학의 형성
    ("eng-survey-19", None, "M1236.000800", ["M1236.004900"]),  # 영국문학개관 2 ← 영국 문학과 현대적 쟁점
    ("eng-survey-19", None, "M1236.000900", ["M1236.005700"]),  # 미국문학개관 ← 미국문학 주제탐구
    ("chem-ge-chem", None, "034.024", ["034.022"]),  # 화학실험 ← 화학실험 1(화학실험은 2025년부터 열리지 않는다)
    # 커뮤니케이션학 입문 ← 커뮤니케이션의 이해(2025년까지 열렸다)
    ("comm-core", 2025, "M1312.002900", ["200.113A"]), ("comm-minor", 2025, "M1312.002900", ["200.113A"]),
    ("bio-dist", 2022, "M1410.003000", ["3346.217", "3346.215", "3346.216"]),  # 계통분류학 및 실험 ← 옛 계통학 실험 과목
    ("korean-core", None, "6543.1258", ["6544.1259"]),  # 국악과 지휘전공의 국악지휘실기 ← 국악작곡실기(내규의 표에는 이것만 적혀 있다)
    # 응용생물학전공: 다른 학과의 유기화학 1과 생화학 1
    ("ab-core", 2023, "M1678.000400", ["3343.205"]), ("ab-core", 2023, "519.204", ["300.312"]), ("ab-core", 2021, "300.312", ["519.204"]),
]
# 사범대학: 대학 글쓰기 2 는 학과의 '교과 논리 및 논술' 과목으로 대신할 수 있다(교양 학점은 그만큼 더 채워야 한다)
TEACH_WRITING = re.compile(r"edu-\w+-(?:ge|geold)-writing")
TEACH_WRITING_OWN = {"p-f61bbb8f": "700.401A"}  # 논술 과목이 전공 줄의 목록에 없는 학과: 지구과학교육과의 과학논리 및 논술은 전공선택으로 인정될 뿐이다


def _accept(course: dict, codes: list[str]) -> bool:
    """과목 하나에 대신 인정되는 번호를 더한다(alt_codes 와 or_codes 둘 다). 더했으면 True"""
    new = [a for a in codes if a != course["code"] and a not in (course.get("or_codes") or [])]
    if not new:
        return False
    course["alt_codes"] = list(dict.fromkeys([*(course.get("alt_codes") or []), *new]))
    course["or_codes"] = [*(course.get("or_codes") or []), *new]
    return True


def add_accepted(prog: dict) -> int:
    """글과 쪽지에만 적혀 있던 '대신 들어도 되는 과목'을 목록의 과목에 적는다(ACCEPTED, TEACH_WRITING). 더한 과목 수"""
    n = 0
    for v in prog.get("versions") or []:
        rows = v.get("requirements") or []
        last = v["entry_years"][1]
        for r in rows:
            for box, key in _lists(r):
                for c in box.get(key) or []:
                    codes = [a for i, until, code, accepted in ACCEPTED if i == r["id"] and code == c.get("code") and (until is None or last <= until) for a in accepted]
                    n += _accept(c, codes)
            if not TEACH_WRITING.fullmatch(r["id"]) or "대체 가능" not in (r.get("note") or ""):
                continue
            own = {c["code"] for x in rows if x["type"] not in ("ge", "rule") for box, key in _lists(x) for c in box.get(key) or [] if "논술" in (c.get("name") or "")}
            own = own or {TEACH_WRITING_OWN[prog["id"]]} if prog["id"] in TEACH_WRITING_OWN else own
            second = [next((c for c in box.get(key) or [] if (c.get("name") or "").startswith("대학 글쓰기 2")), None) for box, key in _lists(r)]
            if len(own) != 1 or not any(second):
                raise ValueError(f"{prog['id']} {r['id']}: 대학 글쓰기 2 를 대신할 과목이 {len(own)}개")
            n += sum(_accept(c, sorted(own)) for c in second if c)
    return n


# ---------------------------------------------------------------- 같은 과목

class SameCourse:
    """같은 과목으로 볼 번호 묶음. 앱(web/js/requirements.js buildSameCourse)과 같은 규칙: 교양 대응표, 번호가 바뀐 짝, 과목의 alt_codes(or_codes 는 빼고)"""

    def __init__(self, course_map: dict | None, pairs: list[dict] | None, prog: dict | None = None):
        self.parent: dict[str, str] = {}
        first: dict[str, str] = {}
        for row in (course_map or {}).get("rows") or []:
            codes = [row[y]["code"] for y in ("2024", "2025", "2026") if row.get(y) and row[y].get("code")]
            old, new = (row.get("2024") or {}).get("code"), (row.get("2025") or {}).get("code")
            if old and new and first.setdefault(old, new) != new:
                codes = codes[1:]  # 옛 과목 하나가 둘로 나뉘었으면(학생자율세미나) 처음 것만 잇는다
            for c in codes[1:]:
                self.join(codes[0], c)
        for p in pairs or []:
            self.join(p.get("old"), p.get("new"))
        for v in (prog or {}).get("versions") or []:
            for c in (c for r in v.get("requirements") or [] for box, key in _lists(r) for c in box.get(key) or []):
                for a in c.get("alt_codes") or []:
                    if a not in (c.get("or_codes") or []):
                        self.join(c.get("code"), a)

    def find(self, a: str) -> str:
        while self.parent.get(a, a) != a:
            a = self.parent[a]
        return a

    def join(self, a: str | None, b: str | None) -> None:
        if not a or not b:
            return
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.parent[rb] = ra


def _merge(courses: list[dict], same: SameCourse) -> tuple[list[dict], dict[str, str]]:
    """목록에서 같은 과목을 처음 것 하나로(다시 안 열리는 번호 closed 가 먼저면 지금 열리는 번호로). → (새 목록, {뺀 번호: 남긴 번호})"""
    out, at, gone = [], {}, {}
    for c in courses:
        k = same.find(c.get("code") or "")
        if not c.get("code") or k not in at:
            at[k] = c
            out.append(c)
            continue
        keep = at[k]
        if keep.get("closed") and not c.get("closed"):
            out[next(i for i, x in enumerate(out) if x is keep)] = at[k] = c
            gone = {a: (c["code"] if b == keep["code"] else b) for a, b in gone.items()}
            keep, c = c, keep
        if c["code"] != keep["code"]:
            gone[c["code"]] = keep["code"]
        alts = [a for a in [*(keep.get("alt_codes") or []), c["code"], *(c.get("alt_codes") or [])] if a != keep["code"]]
        if alts:
            keep["alt_codes"] = list(dict.fromkeys(alts))
        others = [a for a in [*(keep.get("or_codes") or []), *(c.get("or_codes") or [])] if a != keep["code"]]
        if others:
            keep["or_codes"] = list(dict.fromkeys(others))
        if keep.get("credits") is None and c.get("credits") is not None:
            keep["credits"] = c["credits"]
    return out, gone


def merge_same(prog: dict, course_map: dict | None, pairs: list[dict] | None) -> int:
    """한 목록에 번호만 다르게 두 번 적힌 과목을 하나로(뺀 번호는 alt_codes 로). 고친 줄 수.
    갈래(paths)도 같다: 옛 번호의 '수학 1 + 수학연습 1'과 새 번호의 같은 갈래가 따로 있으면 시트에 두 번 나오고, 여럿을 골라야 하는 줄에서는 한 갈래를 둘로 셌다"""
    same = SameCourse(course_map, pairs, prog)
    n = 0
    for v in prog.get("versions") or []:
        for r in v.get("requirements") or []:
            e = r.get("extra") or {}
            changed = False
            cs, gone = _merge(r.get("courses") or [], same)
            if len(cs) != len(r.get("courses") or []):
                r["courses"], changed = cs, True
            for k in ("groups", "paths"):
                for g in e.get(k) or []:
                    if not isinstance(g, dict):
                        continue
                    if isinstance(g.get("courses"), list):
                        gs, dropped = _merge(g["courses"], same)
                        if len(gs) != len(g["courses"]):
                            g["courses"], changed = gs, True
                            gone.update(dropped)
                    if isinstance(g.get("codes"), list):
                        codes = list(dict.fromkeys(gone.get(c, c) for c in g["codes"]))
                        seen, uniq = set(), []
                        for c in codes:
                            if same.find(c) not in seen:
                                seen.add(same.find(c))
                                uniq.append(c)
                        if uniq != g["codes"]:
                            g["codes"], changed = uniq, True
                    for c in g.get("courses") or []:
                        if isinstance(c, dict) and c.get("code") in gone:  # 줄 목록에서 빠진 번호는 갈래에서도 남은 번호로
                            c["alt_codes"] = [*dict.fromkeys([*(c.get("alt_codes") or []), c["code"]])]
                            c["code"], changed = gone[c["code"]], True
            ways, uniq_ways = set(), []
            for p in e.get("paths") or []:
                key = frozenset(same.find(c) for c in (p.get("codes") or [x["code"] for x in p.get("courses") or []])) if isinstance(p, dict) else None
                if not key or key not in ways:
                    uniq_ways.append(p)
                ways.add(key)
            if len(uniq_ways) != len(e.get("paths") or []):
                e["paths"], changed = uniq_ways, True
            n += changed
    return n


def fill_codes(prog: dict) -> int:
    """갈래(extra.paths)마다 codes 를 채운다. 1차 조사의 자연과학대학 줄에는 과목(courses)만 있어서, 로드맵이 갈래의 번호를 읽다가 멈출 수 있었다. 채운 갈래 수"""
    n = 0
    for v in prog.get("versions") or []:
        for r in v.get("requirements") or []:
            for p in (r.get("extra") or {}).get("paths") or []:
                if isinstance(p, dict) and not p.get("codes") and p.get("courses"):
                    p["codes"] = [c["code"] for c in p["courses"]]
                    n += 1
    return n


def one_list(prog: dict, course_map: dict | None, pairs: list[dict] | None, countable) -> int:
    """분야나 갈래에 든 과목을 줄의 목록에서 뺀다. 요건 시트는 줄의 과목과 분야, 갈래의 과목을 모두 그려서 같은 과목이 두 번 나왔다(사범대 교양 외국어, 공대 수학 등).
    번호만 적힌 분야와 갈래(codes)에는 줄의 과목을 옮겨 적고(줄에 없는 번호가 있으면 영역 표로 이름을 찾는 분야라 그대로), 줄의 과목에만 있던 대체 번호와 학점도 옮긴다.
    어느 분야에도 없는 과목이 하나라도 있으면 그대로 둔다.
    앱이 세는 줄(countable)과, 세지 않아도 분야마다 제 목록이 다 있는 줄(체육교육과 계절 스포츠)만 고친다. 고친 줄 수"""
    same = SameCourse(course_map, pairs, prog)
    n = 0
    for v in prog.get("versions") or []:
        for r in v.get("requirements") or []:
            e = r.get("extra") or {}
            parts = [(k, g) for k in ("groups", "paths") for g in e.get(k) or [] if isinstance(g, dict)]
            own = r.get("courses") or []
            if r.get("type") == "rule" or not own or not parts or not (countable(r) or all(k == "groups" and g.get("courses") for k, g in parts)):
                continue
            at = {same.find(c["code"]): c for c in own}
            bare = [g for _, g in parts if not isinstance(g.get("courses"), list) and g.get("codes") and all(same.find(x) in at for x in g["codes"])]
            inside = {same.find(x) for g in bare for x in g["codes"]} | {same.find(c["code"]) for _, g in parts for c in g.get("courses") or []}
            if set(at) - inside:
                continue
            for g in bare:
                g["courses"] = [copy.deepcopy(at[same.find(x)]) for x in g["codes"]]
            for k, g in parts:
                if k == "groups" and "courses" in g:
                    g.pop("codes", None)  # 갈래는 codes 를 둔다(0.12.5 까지의 앱은 로드맵이 갈래의 번호를 읽는다)
                for c in g.get("courses") or []:
                    c0 = at.get(same.find(c["code"])) or {}
                    for key in ("alt_codes", "or_codes"):
                        mine = [c0["code"]] if key == "alt_codes" and c0 else []  # 줄에는 새 번호, 분야에는 옛 번호로 적힌 것
                        more = [a for a in dict.fromkeys([*mine, *(c0.get(key) or [])]) if a != c["code"] and a not in (c.get(key) or [])]
                        if more:
                            c[key] = [*(c.get(key) or []), *more]
                    if c0.get("closed"):
                        c["closed"] = True
                    if c.get("credits") is None and c0.get("credits") is not None:
                        c["credits"] = c0["credits"]
            r["courses"] = []
            n += 1
    return n


# ---------------------------------------------------------------- 복수전공과 부전공

WHOLE_NOTE = "다른 학과 인정 과목·대학원 과목은 학과 승인이 필요해 세지 않았어요."  # 전공 학점 합 줄(requirements_lists.rule_major_sum)과 같은 글
WHOLE = {"double": "복수전공", "minor": "부전공"}
# 전체 학점에 안 세는 과목: (과정, 줄) → (글에 있는 말, 그 과목이 적힌 줄, 더 뺄 번호). 컴퓨터공학부의 복수전공과 부전공은 공대 공통(번호가 400 이나 M2177 로 시작하는 과목)을 세지 않는다.
# 학번마다 목록이 달라서(2019학번까지 여섯 과목) 모든 판의 목록을 모은다. 더 뺄 번호는 컴퓨터공학부가 연 같은 번호 꼴의 과목이다: 정보통신융합, 고급 데이터마이닝, 딥러닝의 기초.
# 정보통신융합과 딥러닝의 기초를 세는지는 학부 문서에 없다(자료 조사 12/15). 모자란 학점이 다 찼다고 보이는 쪽이 더 나빠서 뺀다
NOT_IN_WHOLE = {("p-18cd75ef", rid): (word, "cse-eng-common", ("400.021", "M2177.003000", "M2177.004300"))
                for rid, word in (("cse-double", "공대 공통"), ("cse-minor", "공과대학 공통"))}


def split_whole(prog: dict) -> int:
    """'전필 7과목 21학점 + 전선 18학점 이상 = 39학점'처럼 필수 과목과 전체 학점이 한 줄에 적힌 복수전공과 부전공 → 두 줄.
    필수 줄은 id, 글, 목록을 그대로 두고 과목 수로 센다(적힌 수, 없으면 목록 모두). 전체 학점 줄(<id>-total)은 전공 과목 학점 합으로 센다.
    학과를 못 정한 과정(depts 없음)의 전체 학점 줄은 셀 수 없어 확인 필요로 둔다.
    여러 학기 수강하는 과목(times, update244)이 있으면 필수 줄은 학점으로 센다: '4학기'를 과목 넷이라고 하지 않는다. 나눈 줄 수"""
    n = 0
    for v in prog.get("versions") or []:
        out = []
        for r in v.get("requirements") or []:
            cs = r.get("courses") or []
            plain = r.get("type") in WHOLE and r.get("status") == "확인" and cs and not r.get("extra") and not r.get("sum") and r.get("min_credits") is not None
            if not plain or any(c.get("credits") is None for c in cs) or requirement_repeats.total(r) >= r["min_credits"]:
                out.append(r)
                continue
            whole = WHOLE[r["type"]]
            total = copy.deepcopy(r)
            total.update({"courses": [], "min_count": None, "name": f"{whole} 전체 학점", "auto": "whole"})
            if requirements_lists.sums_major(prog):
                total["sum"] = {"of": "major"}
                word, where, more = NOT_IN_WHOLE.get((prog["id"], r["id"]), (None, None, ()))
                if word and word in r["text"] and "제외" in r["text"]:
                    total["sum"]["not"] = sorted({c["code"] for w in prog["versions"] for x in w["requirements"] if x["id"] == where for c in x["courses"]} | set(more))
                if re.search(r"인정|타 ?학과|대학원|까지", r["text"]):
                    total["sum"]["note"] = WHOLE_NOTE
            n += 1
            need, again = copy.deepcopy(r), any(c.get("times") for c in cs)
            need.update({"min_count": None if again else r["min_count"] if r.get("min_count") is not None else len(cs), "min_credits": requirement_repeats.total(r) if again else None,
                         "name": f"{whole} 필수", "auto": "whole"})
            total["id"] = f"{r['id']}-total"
            total.pop("note", None)  # 쪽지는 필수 줄에 한 번만
            out += [need, total]
        v["requirements"] = out
    return n


def _needs_all(r: dict) -> bool:
    """목록의 과목을 모두 들어야 하는 줄인가"""
    cs = r.get("courses") or []
    return bool(cs) and ((r.get("min_count") or 0) >= len(cs) or (r.get("min_credits") or 0) >= sum(float(c.get("credits") or 99) * (c.get("times") or 1) for c in cs))


def drop_covered(prog: dict) -> int:
    """split_whole 이 나눈 '복수전공 필수'와 '부전공 필수' 가운데, 그 역할의 다른 줄이 같은 과목을 이미 요구하는 것을 뺀다(update235).
    경제학부 복수전공 학생에게 '전공필수'와 '복수전공 필수'가 같은 다섯 과목으로 두 번 나왔다. 글은 '전체 학점' 줄에 그대로 남는다.
    선발 학기로 가른 줄(selected)은 같은 학기의 줄끼리만 본다. 뺀 줄 수"""
    n = 0
    for v in prog.get("versions") or []:
        rows = v.get("requirements") or []
        out = []
        for r in rows:
            role = r.get("type")
            if role in WHOLE and r.get("courses") and r.get("min_credits") is None and any(q["id"] == f"{r['id']}-total" for q in rows):
                mine = {c["code"] for c in r["courses"]}
                others = [q for q in rows if q is not r and q.get("type") not in ("ge", "rule", *WHOLE) and q.get("status") == "확인" and q.get("courses") and not q.get("extra") and not q.get("sum")
                          and role in (q.get("applies_to") or [role]) and q.get("selected") in (None, r.get("selected"))]
                once = any({c["code"] for c in q["courses"]} == mine and (_needs_all(q) or (q.get("min_count") or 0) >= (r.get("min_count") or 0) > 0) for q in others)
                if once or mine <= {c["code"] for q in others if _needs_all(q) for c in q["courses"]}:
                    n += 1
                    continue
            out.append(r)
        v["requirements"] = out
    return n


def _lists_enough(r: dict, role: str, need: float) -> bool:
    """이 줄이 그 역할의 전체 학점을 이미 세는가: 기준이 전체 학점 이상인 전공 학점 합이나 과목 목록"""
    if role not in (r.get("applies_to") or [role]):
        return False
    s = r.get("sum")
    if isinstance(s, dict):
        # 교과구분을 가린 합도 기준이 전체 이상이면 전체다(응용생명화학전공의 부전공은 '전필 30학점 모두'가 곧 전체 30학점이다)
        return s.get("of") == "major" and ((s.get("by_role") or {}).get(role) or r.get("min_credits") or 0) >= need
    return r.get("type") == role and r.get("status") == "확인" and (r.get("min_credits") or 0) >= need and not (set(r.get("extra") or {}) - {"groups", "not_counted", "min_groups", "min_areas"})


# 조사한 학점을 그대로 믿기 어려워 전체 학점 줄을 더하지 않는 과정: 성악과(복수 68, 부 60은 전필 합인지 전체인지 자료마다 다르다)
DOUBTFUL_TOTALS = {"p-2bae4102"}
KEEP_NAME = re.compile(r"^(?:복수전공|부전공) 이수규정|^복수전공과 부전공|^다전공")
SAID_IN = re.compile(r"\((?:해설[^()]*|\d{4}학번|\d{4} 목록|서울대학교 규정에 따름)\)|'서울대학교 규정에 따른다'|[,:]")  # 학점을 어디서 보았는지 적은 말


def only_credits(r: dict, role: str, need: float) -> bool:
    """글이 그 역할의 전체 학점뿐인 줄인가('복수전공 52학점(해설 표 2)', '부전공(2019학번): 24학점 이상'). '세부 기준은 내규에 따름'이 붙은 줄은 아니다"""
    bare = " ".join(SAID_IN.sub(" ", r.get("text") or "").split())
    return bool(r.get("type") == role and r.get("applies_to") == [role] and re.fullmatch(rf"{WHOLE[role]} {need}(?:학점)?(?: 이상)?", bare))


def one_role_each(prog: dict) -> int:
    """복수전공과 부전공을 한 줄에 적은 것('복수전공(39), 부전공(21)의 필수 과목, 조건')을 역할마다 한 줄로 나눈다. 앱이 글의 앞말로 이름을 지어서 부전공 학생에게도 '복수전공'으로 보였다.
    그 역할에 목록 없는 '세부 기준은 내규에 따름' 줄이 따로 있으면 같은 말이라 더하지 않는다. 글이 이수규정 안내인 줄(KEEP_NAME)은 이름이 맞아서 그대로 둔다.
    줄에 적힌 기준 수는 복수전공의 것이라 부전공의 줄에서는 비운다. 나눈 줄 수"""
    n = 0
    for v in prog.get("versions") or []:
        rows, out = v.get("requirements") or [], []
        for r in rows:
            if r.get("type") != "double" or set(r.get("applies_to") or []) != set(WHOLE) or r.get("name") or KEEP_NAME.match(r.get("text") or ""):
                out.append(r)
                continue
            for role, whole in WHOLE.items():
                if not any(q is not r and q.get("type") == role and q.get("applies_to") == [role] and q.get("status") != "확인" and not q.get("courses") for q in rows):
                    out.append({**copy.deepcopy(r), "type": role, "applies_to": [role], "name": f"{whole} 필수",
                                **({"id": f"{r['id']}-minor", "min_count": None, "min_credits": None} if role == "minor" else {})})
            n += 1
        v["requirements"] = out
    return n


def prove_credits(prog: dict) -> int:
    """역할의 전공 학점을 세는 '확인' 줄이 이미 있는데 판의 학점은 아직 '확인'이 아니면 그 줄의 출처로 '확인'으로 적는다. 고친 칸 수"""
    n = 0
    for v in prog.get("versions") or []:
        cr = v.get("credits") or {}
        for role in ("single", "parallel", "double", "minor"):
            if not cr.get(role) or requirements_lists.credit_status(cr, role) == "확인":
                continue
            row = next((r for r in v["requirements"] if r.get("status") == "확인" and role in (r.get("applies_to") or []) and (r.get("sum") or {}).get("of") == "major"
                        and not r["sum"].get("cls") and not r["sum"].get("not") and (r["sum"].get("by_role") or {}).get(role, r.get("min_credits")) == cr[role]), None)
            if row:
                cr.setdefault("roles", {})[role] = {"status": "확인", "src": list(row.get("src") or [])}
                n += 1
    return n


def add_role_totals(prog: dict) -> int:
    """판의 복수전공·부전공 학점이 '확인'인데 그 학점을 세는 줄이 없으면 '복수전공 전체 학점', '부전공 전체 학점' 줄을 더한다.
    그 역할의 줄이 하나도 없는 판이 많았다: 복수전공을 골라도 무엇을 얼마나 들어야 하는지 앱이 알려 주지 못했다. 더한 줄 수.
    같은 역할에 조사가 덜 된 줄이 있으면 이름이 겹치니 '복수전공 필수'로 적는다(글이 이수규정 안내인 줄은 그대로). 글이 학점뿐인 줄(only_credits)은 그 자리를 전체 학점 줄로 바꾼다(update234).
    학점이 이 학번의 자료로 확인되지 않았으면('부분') 마지막으로 나온 학점을 '확인 필요'로 보인다(update234, requirements_lists.add_major_totals 와 같다)"""
    if not requirements_lists.sums_major(prog) or prog["id"] in DOUBTFUL_TOTALS:
        return 0
    n = 0
    for v in prog.get("versions") or []:
        cr, rows = v.get("credits") or {}, v.get("requirements") or []
        for role, whole in WHOLE.items():
            need, status = cr.get(role), requirements_lists.credit_status(cr, role)
            own = next((r for r in rows if r.get("status") == "부분" and not r.get("auto") and only_credits(r, role, need) and requirements_lists.total_of(r, cr)), None)
            for r in rows:  # '복수전공 52학점(세부 기준은 학과 내규에 따름)'이 그대로 전체 학점 줄이 된 것(requirements_lists.unsure_total)
                if r is not own and r.get("status") != "확인" and r.get("sum") and not r.get("name") and re.match(rf"{whole} \d+학점", r.get("text") or ""):
                    r["name"] = f"{whole} 전체 학점"
            if not need or status not in ("확인", "부분") or any(r is not own and _lists_enough(r, role, need) for r in rows):
                continue
            mine = [i for i, r in enumerate(rows) if r.get("type") == role and r is not own]
            for i in mine:
                if rows[i].get("status") != "확인" and not rows[i].get("name") and not KEEP_NAME.match(rows[i].get("text") or ""):
                    rows[i]["name"] = f"{whole} 필수"
            row = {"id": f"{role}-total", "type": role, "applies_to": [role], "text": f"{whole} {need}학점 이상", "min_count": None, "min_credits": need,
                   "courses": [], "status": status, "src": requirements_lists.credit_src(cr, role), "sum": {"of": "major"}, "name": f"{whole} 전체 학점", "auto": "role_total"}
            if own:
                rows[rows.index(own)] = {**row, "id": own["id"], "src": list(dict.fromkeys([*(own.get("src") or []), *row["src"]]))}
            else:
                rows.insert(mine[-1] + 1 if mine else len(rows), row)
            n += 1
        v["requirements"] = rows
    return n


GE_TOTAL_ROW = re.compile(r".+-ge(?:old)?-total")  # 학과 조사 자료의 교양 학점 줄


def add_ge_totals(prog: dict, ge_table: dict | None, by_major) -> int:
    """교양 줄은 있는데 교양 학점을 세는 줄이 없는 판에 '교양 학점' 줄을 더한다. 앱이 입학 연도로 고르는 판(by_major 가 아닌 것)이고,
    판의 교양 학점이 학교 교양 학점 표(ge_credits.json)의 그 학번 값과 모두 같을 때만. 더한 줄 수.
    조사할 때 정하지 못한 교양 학점 줄(GE_TOTAL_ROW, '2019학번 기준은 공개된 자료에서 확인되지 않음')이 있으면 따로 더하지 않고
    그 줄을 채운다: 둘이 같이 있으면 '교양 45학점 이상'과 '확인되지 않음'이 나란히 나온다. 자료끼리 달랐던 줄('충돌')의 글은 쪽지에 남긴다"""
    table = ((ge_table or {}).get("table") or {}).get(prog.get("ge_key") or "") or {}
    n = 0
    for v in prog.get("versions") or []:
        cr, rows = v.get("credits") or {}, v.get("requirements") or []
        ge = [i for i, r in enumerate(rows) if r.get("type") == "ge"]
        total = any((r.get("sum") or {}).get("of") == "ge" and not r["sum"].get("after") for r in rows)
        lo, hi = v["entry_years"]
        if not ge or total or by_major(v) or not cr.get("ge") or any(table.get(str(y)) != cr["ge"] for y in range(lo, hi + 1)):
            continue
        row = {"id": "ge-total", "type": "ge", "applies_to": ["single", "parallel"], "text": f"교양 {cr['ge']}학점 이상", "min_count": None,
               "min_credits": cr["ge"], "courses": [], "status": "확인", "src": list(cr.get("src") or []), "sum": {"of": "ge"}, "name": "교양 학점",
               "auto": "ge_total"}
        own = next((r for r in rows if r["type"] == "ge" and r["status"] != "확인" and not r.get("courses") and GE_TOTAL_ROW.fullmatch(r["id"])), None)
        if own:
            row["id"] = own["id"]
            if own["status"] == "충돌" and own["text"].startswith(f"{row['text']}("):
                row["text"] = own["text"]
            elif own["status"] == "충돌":
                row["note"] = own["text"]
            rows.remove(own)
        rows.insert(ge[0], row)
        n += 1
    return n


# 한 과목을 두 줄에 함께 세는 줄 짝(줄 id 꼴 둘). 앱은 목록이 일부만 겹치는 두 줄에 한 과목이 걸리면 어느 줄에 셀지 몰라 '확인 필요'로 두는데, 아래는 함께 세는 것이 규정이다
SHARES = [
    (r"edu-\w+-(?:moe-)?(?:basic|subjedu)", r"edu-.+"),  # 사범대 기본이수와 교과교육: 전공으로 들은 과목 가운데 정해진 것이 있는지 보는 조건(교원자격)이라 전공필수·전공선택으로 쓴 과목을 다시 센다
    (r"ae-thesis", r"ae-major-required"),  # 항공우주공학과 졸업논문: 전공필수인 통합 시스템 설계 및 제작 1, 2에서 쓴다
    (r"nuc-lab", r"nuc-core"),  # 원자핵공학과 실험 3과목: '핵공학기초실험 포함'이고 그 과목은 전공필수다
    (r"(?:archae|arch5)-ge-writing", r"(?:archae|arch5)-core-major"),  # 건축학과 2020~2024학번: 전공필수 과목이 대학 글쓰기 2 를 대신한다
    (r"gem-core|gem-intern", r"gem-dist"),  # 글로벌환경경영학: 전공필수 과목도 소속 밖 계열 과목으로 센다
    (r"hist-thesis|kh-view|ah-intro|wh-euro", r"hist-groups(?:-single|-minor)?"),  # 역사학부: 요건마다 공통과목군, 전공과목군의 과목이라고 적혀 있고, 과목군별 과목 수에 든다
    (r"seo-deep", r"seo-graduation-work"),  # 서양화과 2023학번까지: 작품연구, 심화 연구와 졸업작품 연구를 합해 4과목
    (TEACH_WRITING.pattern, r"edu-\w+-(?!ge-|geold-).+"),  # 사범대 대학 글쓰기 2: 학과의 논술 과목으로 대신하면 그 과목은 전공으로도 센다
]


def add_shares(prog: dict) -> int:
    """SHARES 의 두 줄이 같은 판에 있고 겹치는 과목이 있으면 앞 줄에 shares(함께 세는 줄의 id)를 적는다. 적은 줄 수"""
    n = 0
    for v in prog.get("versions") or []:
        rows = [(r, {x for box, k in _lists(r) for c in box.get(k) or [] for x in [c["code"], *(c.get("alt_codes") or [])]}) for r in v.get("requirements") or [] if r["type"] != "rule"]
        for one, two in SHARES:
            for a, mine in rows:
                if not re.fullmatch(one, a["id"]):
                    continue
                ids = [b["id"] for b, other in rows if b is not a and re.fullmatch(two, b["id"]) and mine & other and a["id"] not in (b.get("shares") or [])
                       and b["id"] not in (a.get("shares") or [])]
                if ids:
                    a["shares"] = list(dict.fromkeys([*(a.get("shares") or []), *ids]))
                    n += 1
    return n


def fit_roles(prog: dict) -> int:
    """역할마다 기준이 다른 학점 합 줄(sum.by_role)에서 기준이 적히지 않은 역할을 applies_to 에서 뺀다. 고친 줄 수"""
    n = 0
    for v in prog.get("versions") or []:
        for r in v.get("requirements") or []:
            roles = (r.get("sum") or {}).get("by_role")
            if not roles or r.get("min_credits") is not None or not r.get("applies_to"):
                continue
            keep = [x for x in r["applies_to"] if x in roles]
            if keep and keep != r["applies_to"]:
                r["applies_to"] = keep
                n += 1
    return n


# ---------------------------------------------------------------- 다른 학과 과목

COMMON = ("400.", "M2177.")  # 공과대학 공통 과목의 번호 앞자리
GENERAL = ("hum-life", "hum-life-seminar")  # 인문대학의 삶과 인문학, 삶과 인문학 세미나: 꼭 듣지만 교과구분이 일반선택이라 전공 학점이 아니다

# 다른 학과 과목을 하나도 세지 않는 합: (과정, 줄) → 그렇게 읽은 글. leave_out 의 규칙만으로는 남는 것과, 인정 규칙(accept)이 있는 역할의 것을 적는다
OWN_ONLY = {
    ("chem-bio-eng", "cbe-parallel"): r"학부 개설 교과목만|지정된 12과목",
    ("p-1ff44350", "cee-major-54"): r"학부 전공 54학점",
    ("p-1ff44350", "cee-major-total-single"): r"단일전공 전공 62학점",  # 공과대학 공통 과목은 전공이 아니라 필수 지정 과목 학점에 든다
    ("p-463194e6", "mse-major-total-parallel"): r"재료공학부 개설 전공교과목",
    ("p-49fa7eeb", "ie-dept-elective"): r"산업공학과 개설 과목만",
    ("p-58032f4f", "anth-own-dept"): r"인류학과 개설 전공",
    ("p-638ed6b5", "stat-minor-total"): r"통계학과 개설 전공과목",
    ("p-825e63cf", "nuc-dept-48"): r"학과 개설 교과목 48학점",
}
# 역할을 가리지 않고 목록의 과목을 모두 세는 합: 정치학전공과 외교학전공의 부전공은 '가군, 나군, 다군 구분 없이', 바이오시스템공학전공(2019~2021학번)은 '전공최소이수교과목, 단일전공 교과목 중 48학점'
ANY_LIST = {("p-5235bf07", "psir-ps-minor-total"), ("p-bbf86688", "psir-ir-minor-total"), ("p-e2c4f272", "bse-multi"), ("p-e2c4f272", "bse-double")}
# 학과가 열거나 전공필수 줄에 있어도 그 합에는 인정하지 않는다고 적힌 과목: (과정, 줄들, 번호, 그 판의 글이나 쪽지에 있는 말)
REFUSED = [
    ("p-49fa7eeb", ("ie-dept-elective", "ie-major-total", "ie-parallel"), "400.015", r"산업공학개론.{0,14} 소속 학생 주전공으로 인정하지 않음"),
    ("p-509f9c7c", ("cs-double-total", "cs-minor-total"), "M2174.001600", r"신입생세미나.{0,20} 불인정"),
    ("p-db64f2a8", ("cf-double", "cf-minor"), "M2174.001600", r"신입생세미나.{0,20} 불인정"),
    ("p-638ed6b5", ("major-total", "stat-double"), "M1399.000900", r"수리통계\(M1399\.000900\) 이수 불가"),
]


def leave_out(prog: dict, depts_of: dict[str, list[str]], always_ge: set[str]) -> int:
    """전공 학점 합(sum.of major)에 들지 않는 과목의 번호를 sum.not 에 적는다. 앱은 어느 줄의 목록에든 적힌 과목을 그 과정의 전공 과목으로 보아서(isMajorCourse),
    주전공만 인정하는 다른 학과 과목(공과대학 공통 공학개론, 타 학과 인정 과목)이 복수전공과 부전공의 학점에도 들어갔다.
    다른 학과 과목은 그 합과 역할이 겹치는 줄이나 전공필수 줄의 목록에 있을 때만 센다(전공필수는 주전공의 줄에만 적힌 과정이 많다).
    판이 그 역할에 앞자리로 인정하는 과목(accept_prefixes 와 accept_roles)과 한도 없이 인정하는 규칙(accept)에 드는 과목은 전공이라 그대로 둔다(음악대학, update244).
    일반선택인 줄(GENERAL)에는 credit 을 적는다.
    depts_of: 지난 편람의 번호 → 연 학과들, always_ge: 늘 교양이던 번호(앱이 어차피 전공으로 안 세어 적지 않는다). 고친 줄 수"""
    own, by, joint, n = set(prog.get("depts") or []), prog.get("dept_prefixes") or {}, tuple(prog.get("joint_prefixes") or []), 0
    if own and prog.get("college") == "사범대학":
        own.add("사범대학")  # 과학논리 및 논술: 과학 계열 교육과들의 교과교육 과목을 사범대학이 함께 연다

    def ours(code: str) -> bool:  # 다른 과정과 나눠 쓰는 이름은 제 번호일 때만(dept_prefixes). 학과가 주관하는 연합전공, 연계전공의 과목(joint_prefixes)은 아니다
        return not code.startswith(joint) and any(d in own and (d not in by or code.startswith(tuple(by[d]))) for d in depts_of.get(code) or [])

    for v in prog.get("versions") or []:
        rows, at = v.get("requirements") or [], {}
        for r in rows:
            if r["id"] in GENERAL and r.get("credit") != "general":
                r["credit"] = "general"
                n += 1
            if r["type"] == "ge" or r.get("credit") == "general":
                continue
            for box, key in _lists(r):
                for c in box.get(key) or []:
                    for code in (c["code"], *(c.get("alt_codes") or [])):
                        at.setdefault(code, []).append(r)
        if not own:
            continue
        others = {code: rs for code, rs in at.items() if (code in depts_of or code.startswith(COMMON)) and code not in always_ge and not ours(code)}
        wide = [(set(x["accept"].get("roles") or x.get("applies_to") or []), tuple(p["prefixes"]), set(p.get("not") or [])) for x in rows
                if x.get("accept") and not {"max", "count"} & set(x["accept"]) for p in x["accept"]["parts"] if p.get("prefixes") and not {"max", "count", "from", "until"} & set(p)]
        wide.append((set(v.get("accept_roles") or ("single", "parallel", "double", "minor")), tuple(v.get("accept_prefixes") or []), set()))
        said = "\n".join(f"{r['text']}\n{r.get('note') or ''}" for r in rows)
        for r in rows:
            s, k = r.get("sum") or {}, (prog["id"], r["id"])
            if s.get("of") != "major":
                continue
            off = set(s.get("not") or []) | {code for pid, ids, code, word in REFUSED if pid == k[0] and k[1] in ids and re.search(word, said)}
            if k in OWN_ONLY and re.search(OWN_ONLY[k], r["text"]):
                off |= set(others)
                if any(set((x.get("accept") or {}).get("roles") or x.get("applies_to") or []) & set(r.get("applies_to") or []) for x in rows if x.get("accept")) and not s.get("own"):
                    s["own"] = True  # 한도 안에서 인정한 다른 학과 과목도 이 합에는 들지 않는다(update238)
                    n += 1
            elif k not in ANY_LIST:
                roles = {x for w in r.get("applies_to") or [] for x in (("single", "parallel") if w == "chosen" else (w,))}  # chosen: 자유전공학부 학생이 고른 주전공(requirement_chosen)
                taken = {code for code in others for who, pre, no in wide if roles <= who and code.startswith(pre) and code not in no}
                off |= {code for code, rs in others.items() if code not in taken and not any(x["type"] == "major_required" or roles & set(x.get("applies_to") or roles) for x in rs)}
            if off != set(s.get("not") or []):
                s["not"] = sorted(off)
                n += 1
    return n
