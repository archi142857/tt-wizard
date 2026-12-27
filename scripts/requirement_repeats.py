"""여러 학기 수강하는 과목(update244): 요건 줄의 과목마다 그 줄에서 인정하는 학기 수(times)를 적는다. requirements_import 가 부른다.

음악대학의 전공실기, 연주, 합창처럼 같은 과목을 학기마다 다시 수강해 학점을 또 얻는 과목이 있다. 어느 과목이 많아야 몇 학기까지 학점을 얻는지는 data/requirements/repeat_courses.json 에 있고(손으로 모은 것),
same_courses.enrich 가 앱 자료(course_map.json 의 repeat)에 붙인다. 여기서는 줄마다 몇 학기가 필요한지를 정한다:
글에서 읽고('피아노실기 8학기', '네 학기 반복 이수 과목 20(국악이론, 국악이론세미나, 연주)'), 글에서 못 읽는 줄만 ROWS 에 적는다.
앱은 이 과목을 학기마다 한 과목으로 펴서 계산한다(requirements.js perSemester). 둘째 학기부터의 번호는 '6531.2220.n2' 꼴이다(SPARE 와 SECOND 도 이 꼴로 적는다). 표준 라이브러리만 쓴다.
"""

from __future__ import annotations

import copy
import re

from requirements_lists import MUSIC

ALL = (2019, 2026)
MOST = 8  # 앱이 칸의 번호를 한 자리로 쓴다(6531.2220.n8. 그 뒤에 F 를 받은 학기는 n9)

# 글만으로는 학기 수를 못 읽는 줄: (과정, 줄) → [(학번, {번호: 학기 수})]. 1 은 그 줄에서 한 번만 인정하는 것
ROWS: dict[tuple[str, str], list[tuple[tuple[int, int], dict[str, int]]]] = {
    ("p-085d9249", "piano-minor"): [((2023, 2026), {"6531.2220": 4}), ((2019, 2022), {"6531.2101": 1, "6531.2209": 1})],  # '전공실기 4개 학기'. 반주는 필수가 한 학기씩
    ("p-085d9249", "piano-core"): [((2019, 2022), {"6531.2101": 1, "6531.2209": 1})],
    # '2023학번 이후 68학점 과목 + 관악합주 2 4학기'
    ("p-3948b64e", "wind-core"): [((2019, 2022), {"650.3307": 4, "6532.1337": 4, "6532.3337": 4, "6532.2240": 8, "6532.1111": 4, "6532.3303": 4, "6532.3111": 4})],
    # '공통 15': 국악개론 및 감상 1·2, 시창청음 1·2, 전통가창실습, 국악사 1·2(11학점)와 연주 4학기
    ("p-13df6045", "korean-core"): [((2025, 2026), {"650.3307": 4})],
    ("p-f76a4a1c", "korean-core"): [((2025, 2026), {"650.3307": 4})],
    # 지휘전공은 학사 내규의 표에 없어 글에 과목 이름이 없다. 다른 네 전공처럼 연주 4학기
    ("p-4ccd7012", "korean-double"): [(ALL, {"650.3307": 4})],
    ("p-4ccd7012", "korean-minor"): [(ALL, {"650.3307": 4})],
    # 합주의 두 학기는 1과 2로 나뉜 번호로 따로 적혀 있다(SECOND)
    **{("p-923b6f9e", rid): [((2019, 2021), {c: 1 for c in ("6541.1249", "6541.4424", "6541.2250", "6541.4427", "6541.3320")})] for rid in ("korean-req-elective", "korean-req-elective-parallel")},
    # '선택실기(국악과 개설) 거문고 포함 2개 학기', '거문고·작곡 포함 3개 학기'
    ("p-f76a4a1c", "korean-req-elective"): [((2021, 2022), {"M2183.000100": 2}), ((2019, 2020), {"M2183.000100": 3})],
    # 글이 다른 줄의 표를 가리킨다: 전공필수 60학점(piano-core), 전공필수 62학점과 72학점(wind-core 에서 학기 수만 다르다)
    ("p-085d9249", "piano-double"): [((2019, 2022), {"650.1289": 4, "650.3307": 4, "6531.2220": 8, "6531.3303": 2, "6531.2101": 1, "6531.2209": 1})],
    ("p-3948b64e", "wind-double"): [
        ((2023, 2026), {"650.3307": 4, "6532.1337": 3, "6532.3337": 3, "6532.2240": 8, "6532.1111": 4, "6532.3303": 2}),
        ((2019, 2022), {"650.3307": 4, "6532.1337": 4, "6532.3337": 4, "6532.2240": 8, "6532.1111": 4, "6532.3303": 4, "6532.3111": 4})],
    # 미술대학: 글에는 '반복해서 수강할 수 있음'이라고만 있다. 학기 수는 repeat_courses.json 의 값
    ("p-5c8ee76e", "dong-y2-practice"): [(ALL, {"601.213A": 1, "601.214A": 1})],  # 2학년에 이수하는 과목이고 한 해에 한 번 열린다
    ("p-5c8ee76e", "dong-y34-studio"): [(ALL, {"601.317": 4, "601.318": 4, "601.319": 4, "601.320": 4})],
    ("p-5c8ee76e", "dong-y34-practice"): [(ALL, {"601.305A": 4, "601.306A": 4, "601.405A": 4, "601.406A": 4, "M0000.031800": 4})],
    ("p-5c8ee76e", "dong-y34-practice-parallel"): [(ALL, {"601.305A": 4, "601.306A": 4, "601.405A": 4, "601.406A": 4, "M0000.031800": 4})],
    ("p-6a67f329", "seo-graduation-work"): [(ALL, {"M1766.004900": 2, "M1766.004800": 2})],
    ("p-6a67f329", "seo-deep"): [(ALL, {"M1766.004900": 1})],  # 작품연구, 심화 연구와 합해 4과목: 같은 과목을 두 번 세는지는 글에 없다
    ("p-1f9e8c1b", "jo-graduation-work"): [(ALL, {"M1767.003100": 2, "M1767.003300": 2})],
    ("p-1f9e8c1b", "jo-y34-studio-2024"): [(ALL, {c: 3 for c in ("603.421", "603.422", "603.305B", "603.426", "603.427", "603.428")})],
    ("p-1f9e8c1b", "jo-studio-2025"): [(ALL, {"603.428": 1})],  # 여섯 과목 가운데 4회: 되풀이해도 되는지는 글에 없다
    **{("p-499f3ab6", rid): [(ALL, {"613.401A": 2, "613.402A": 2, "613.451": 2, "613.452": 2})] for rid in ("ma-studio", "ma-total")},  # 전공 학점의 목록에도 있다
    ("p-35c6807d", "edu-pe-activity"): [(ALL, {"722.225A": 3})],
    ("p-35c6807d", "edu-pe-practical-total"): [(ALL, {"722.225A": 3, "722.241A": 4, "722.243A": 2, "722.250A": 4})],  # 실기 학점의 합이라 학점을 얻는 학기는 모두
}
# 학점 × 학기 수를 다 더해도 줄의 학점과 다른 줄: 까닭
LOOSE = {
    ("p-101b786d", "cond-core"): "보컬 스코어 문헌 연구 및 리딩은 2021년 2학기부터 2학점이다. 2020학번과 2021학번의 학점은 1학점이던 학기를 넣은 값",
    ("p-8bc02fbf", "musicology-double"): "목록을 모두 더하면 40학점이고 그 가운데 39학점 이상",
    ("p-35c6807d", "edu-pe-practical-total"): "학과의 실기 과목을 모두 적은 목록에서 21학점 이상",
}
# 학생이 아는 조건에 따라 듣지 않아도 되는 과목: (과정, 줄) → [(학번, 역할(None 이면 줄의 역할 모두), 번호, 앱에 보일 까닭, 다른 값)]. 줄의 spare {codes, cond, roles?, …} 로 적는다.
# 앱은 남은 과목이 이것뿐이면 '남음' 대신 '확인 필요'로 두고 까닭을 말한다. 함께 이수하는 전공으로 정해지면(partner) 앱이 알아서 빼고 글은 text 로 바꾼다(requirements.js relieved).
# 번호 뒤 :3-4 는 세 번째와 네 번째 학기. 학점은 글과 맞다(현악 68-18=50, 68-2=66, 72-19=53, 관악 68-16=52, 피아노 47-8=39, 50-11=39)
_BY_INSTRUMENT = "클래식기타를 전공하면 관현악 1, 2와 실내악앙상블을, 베이스나 하프를 전공하면 실내악앙상블을 수강하지 않아도 돼요."
_OUTSIDE = {"partner": {"outside": True, "double": False, "minor": False, "linked": False},
            "text": "다른 단과대학 전공을 복수전공하면 전공필수 39학점: 피아노실기 8개 학기, 연주 2개 학기, 실내앙상블 1개 학기, 시창청음 1·2, 서양음악사 1~4, 이론 1~4, 건반화성 2개 학기"}
SPARE: dict[tuple[str, str], list[tuple[tuple[int, int], tuple[str, ...] | None, str, str, dict]]] = {
    ("p-63dea661", "string-core"): [((2023, 2026), None, "6532.1337:1-4 6532.3337:1-4 6533.3303:1-2", _BY_INSTRUMENT, {}),
                                    ((2019, 2022), None, "6532.1337:1-4 6532.3337:1-4 6533.3303:1-3", _BY_INSTRUMENT, {})],
    ("p-3948b64e", "wind-core"): [(ALL, None, "6532.1337:1-4 6532.3337:1-4", "색소폰을 전공하면 관현악 1, 2는 전공필수가 아니에요.", {})],
    ("p-085d9249", "piano-core"): [
        ((2025, 2026), ("parallel",), "650.3307:3-4 650.2246 650.2247 M1796.000500 M2183.003300",
         "다른 단과대학 전공을 복수전공하면 시창청음 3, 4와 이론 5, 6은 수강하지 않아도 되고, 연주는 2개 학기만 수강하면 돼요.", _OUTSIDE),
        ((2023, 2024), ("parallel",), "650.1289:3-4 650.3307:3-4 6531.3303:2-2 650.2246 650.2247 M1796.000500 M2183.003300",
         "다른 단과대학 전공을 복수전공하면 시창청음 3, 4와 이론 5, 6은 수강하지 않아도 되고, 건반화성과 연주는 2개 학기씩, 실내앙상블은 1개 학기만 수강하면 돼요.", _OUTSIDE)],
}
# 한 번호를 두 학기 수강하던 과목이 1과 2로 나뉜 것: 옛 번호의 둘째 학기가 2 를 대신한다(국악과 합주)
SECOND = {"M2183.004000": "6541.1249", "M2183.004800": "6541.4424", "M2183.004200": "6541.2250", "M2183.004400": "6541.4427", "M2183.004600": "6541.3320"}

# '건반화성 2학기'는 그 학기에 열리는 과목으로도 읽힌다: 화면 글에는 '2개 학기'로 적는다(라이팅 12/25). '3학년 1학기', '2026년 2학기'는 그대로 둔다
_COUNT = re.compile(r"(?<=[가-힣)\d] )(?<!년 )(?<!학년도 )(?<!학기와 )(?<!점수를 )(\d+)학기(?!제|와 \d학기)")


def codes(c: dict) -> list[str]:
    return [c["code"], *(c.get("alt_codes") or []), *(c.get("or_codes") or [])]


def said(text: str, name: str) -> int | None:
    """글에 적힌 그 과목의 학기 수: '연주 4학기(1~2학년)', '실내악앙상블(중주) 2개 학기', '국악관현악 4회', '전통가창세미나(현 국악가창세미나) 8학기'. 없으면 None"""
    base = re.sub(r"\s*\([^()]*\)$", "", name)
    word = rf"(?<![가-힣A-Za-z]){re.escape(base)}(?![가-힣A-Za-z])"
    m = re.search(rf"{word}(?:\([^()]*\))?\)?\s*(\d+)\s*(?:개\s*)?(?:학기|회)", text)
    if m:
        return int(m[1])
    m = re.search(rf"네 학기 반복 이수 과목 \d+(?:학점)?\([^()]*{word}[^()]*\)", text)
    return 4 if m else None


def semesters(spec: str) -> list[str]:
    """'6532.1337:1-3 650.2246' → ['6532.1337', '6532.1337.n2', '6532.1337.n3', '650.2246']"""
    out = []
    for one in spec.split():
        code, _, span = one.partition(":")
        a, b = map(int, span.split("-")) if span else (1, 1)
        out += [code if k == 1 else f"{code}.n{k}" for k in range(a, b + 1)]
    return out


def _no_list(prog: dict, r: dict) -> bool:
    """학기 수를 적지 않는 줄: 규칙 설명과, 목록이 아니라 전공 학점을 모두 더하는 줄(목록이 함께 있는 연합전공의 합은 ROWS 에 적는다)"""
    return r.get("type") == "rule" or bool(r.get("sum")) and (prog["id"], r["id"]) not in ROWS


def apply(prog: dict, most: dict[str, int]) -> int:
    """줄의 과목마다 times 를 적는다(2 이상일 때만). 과목 수가 목록과 같던 줄은 과목 수를 비운다: 앱이 남은 것을 학점으로 말한다. SPARE 와 SECOND 도 여기서. 적은 과목 수"""
    n = 0
    for v in prog.get("versions") or []:
        lo, hi = v["entry_years"]
        for r in v.get("requirements") or []:
            list_ = [c for c in r.get("courses") or [] if any(x in most for x in codes(c))]
            if not list_ or _no_list(prog, r):
                continue
            here = {x for c in list_ for x in codes(c)}
            for c in r["courses"]:
                old = f"{SECOND[c['code']]}.n2" if SECOND.get(c["code"]) in here else None
                if old and old not in (c.get("alt_codes") or []):
                    c["alt_codes"] = [*(c.get("alt_codes") or []), old]
            for (a, b), roles, spec, cond, more in SPARE.get((prog["id"], r["id"]), ()):
                if a <= lo and hi <= b:
                    r["spare"] = {"codes": semesters(spec), "cond": cond, **({"roles": list(roles)} if roles else {}), **copy.deepcopy(more)}
            hand = next((t for (a, b), t in ROWS.get((prog["id"], r["id"]), ()) if a <= lo and hi <= b), {})
            for c in list_:
                times = next((hand[x] for x in codes(c) if x in hand), None) or said(r["text"], c["name"])
                if times and times > 1:
                    c["times"] = times
                    n += 1
            if any(c.get("times") for c in list_):
                if r.get("min_count") is not None and total(r) == r.get("min_credits"):
                    r["min_count"] = None
                extra = r.get("extra") or {}
                extra.pop("repeat_count", None)  # 조사 자료가 적어 둔 학기 수. 앱은 times 를 본다
                r["extra"] = extra or None
    return n


def count_texts(prog: dict) -> int:
    """음악대학 글의 학기 수를 'N개 학기'로 바꾼다. 다른 대학에는 '2학기에 열리고' 같은 글이 있어 쓰지 않는다. 바꾼 글 수"""
    n = 0
    for v in prog["versions"] if prog.get("college") == MUSIC else ():
        for r in v.get("requirements") or []:
            text = _COUNT.sub(r"\1개 학기", r["text"])
            n += text != r["text"]
            r["text"] = text
    return n


def total(r: dict) -> int | float | None:
    """목록의 학점 × 학기 수의 합. 학점을 모르는 과목이 있으면 None"""
    list_ = r.get("courses") or []
    n = None if any(c.get("credits") is None for c in list_) else sum(float(c["credits"]) * (c.get("times") or 1) for c in list_)
    return int(n) if n is not None and float(n).is_integer() else n


def problems(progs: list[dict], most: dict[str, int]) -> list[str]:
    """고칠 것: 학기 수를 모르는 과목, 앱에 보일 글과 다른 학기 수, 표보다 많은 학기, 학점의 합이 줄의 학점과 다르거나 모자라는 '확인' 줄, 쓰이지 않은 ROWS"""
    out, used = [], set()
    for p in progs:
        for v in p.get("versions") or []:
            lo, hi = v["entry_years"]
            for r in v.get("requirements") or []:
                key, where = (p["id"], r["id"]), f"{p['program']} {lo}~{hi} {r['id']}"
                if _no_list(p, r):
                    continue
                rows = [t for (a, b), t in ROWS.get(key, ()) if a <= lo and hi <= b]
                used |= {(key, (a, b)) for (a, b), _ in ROWS.get(key, ()) if a <= lo and hi <= b}
                hand = rows[0] if rows else {}
                list_ = r.get("courses") or []
                for c in list_:
                    top = max((most.get(x, 1) for x in codes(c)), default=1)
                    if (c.get("times") or 1) > min(top, MOST):
                        out.append(f"{where}: {c['name']} {c['times']}학기인데 표에는 {top}학기까지다")
                    if top == 1 or any(x in hand for x in codes(c)) or r["status"] == "미확인":
                        continue
                    text = said(r["text"], c["name"])  # 앱에 보일 글(가져오며 읽은 것은 조사 글이라 다를 수 있다)
                    if text is None and not c.get("times"):
                        out.append(f"{where}: {c['name']} {c['code']}: 몇 학기 인정하는지 모른다")
                    elif text is not None and text != (c.get("times") or 1):
                        out.append(f"{where}: {c['name']} {c['code']}: 글에는 {text}학기인데 {c.get('times') or 1}학기로 적었다")
                list_codes = {x for c in list_ for x in semesters(f"{c['code']}:1-{c.get('times') or 1}")}
                out += [f"{where}: spare 의 {x}가 목록에 없다" for x in (r.get("spare") or {}).get("codes") or [] if x not in list_codes]
                n = total(r) if r["status"] == "확인" and r.get("min_credits") and not r.get("extra") and not r.get("sum") and any(x in most for c in list_ for x in codes(c)) else None
                every = r["type"] not in ("major_choose", "major_elective") and r.get("min_count") is None and any(c.get("times") for c in list_)  # 목록을 모두 이수하는 줄
                if n is not None and key not in LOOSE and (n < r["min_credits"] or every and n > r["min_credits"]):
                    out.append(f"{where}: 학점 × 학기 수의 합 {n:g}이 줄의 {r['min_credits']}학점과 다르다")
    out += [f"ROWS 의 {pid} {rid} {years}가 쓰이지 않았다" for (pid, rid), rows in ROWS.items() for years, _ in rows if ((pid, rid), years) not in used]
    rows = {(p["id"], r["id"]) for p in progs for v in p.get("versions") or [] for r in v.get("requirements") or [] if r.get("spare")}
    out += [f"SPARE 의 {pid} {rid} 줄이 없다" for pid, rid in SPARE if (pid, rid) not in rows]
    return out
