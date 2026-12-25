"""글로 가르는 규칙(requirements_lists)이 못 읽던 요건 줄을 하나씩 읽고 세는 꼴로 적는다(update190, 백엔드 12/15 전수 확인).

requirements_import.py 가 requirements_lists.apply 앞에서 부른다. 조사 자료에서 '확인'인데 앱이 '확인 필요'로 두던 줄이 대상이다:
필수 과목과 전체 학점이 한 줄에 적힌 부전공, 이론과 실험을 짝으로 듣는 과학, 영역으로 세는 교양, 교직, '꼭 들어야 하는 과목'이 낀 목록.
줄은 줄 id(여러 과정에 같은 id 가 있으면 과정 id 까지)와 학번으로 찾고 글은 보지 않는다(글은 뒤에 화면 글로 바뀐다).
조사 자료가 바뀌어 적어 둔 과목이 목록에서 빠지면 멈춘다(_pick). 바꾼 줄은 모두 앱이 셀 수 있어야 한다(requirements_lists.countable).
한 줄을 둘로 나누면 글은 그대로 두고 이름을 다르게 적는다: 뒤 줄의 id 는 '<id>-2', 전체 학점 줄은 '<id>-total'.
분야와 갈래로 나눈 줄에도 여기서는 제 과목을 courses 에 두고, 마지막에 requirements_counts.one_list 가 겹치는 것을 뺀다. 표준 라이브러리만 쓴다.
"""

from __future__ import annotations

import copy

import requirements_lists as lists
from requirements_counts import SPLIT_COURSES, WHOLE, WHOLE_NOTE

# ---------------------------------------------------------------- 도구


def _unique(courses: list[dict]) -> list[dict]:
    """한 줄에 옛 번호와 새 번호로 두 번 적힌 과목(이름이 같다)을 하나로: 뒤 번호는 alt_codes 로(merge_same 과 같은 꼴)"""
    out: dict[str, dict] = {}
    for c in courses:
        key = c.get("name") or c["code"]
        if key not in out:
            out[key] = copy.deepcopy(c)
            continue
        keep = out[key]
        keep["alt_codes"] = list(dict.fromkeys(a for a in [*(keep.get("alt_codes") or []), c["code"], *(c.get("alt_codes") or [])] if a != keep["code"]))
    return list(out.values())


def _pick(r: dict, *names: str) -> list[dict]:
    """줄의 목록에서 이름이나 번호로 과목을 고른다(적은 차례대로). 없으면 멈춘다: 조사 자료가 바뀐 것이다"""
    out = []
    for n in names:
        hit = [c for c in r.get("courses") or [] if n in (c.get("code"), c.get("name"))]
        if len(hit) != 1:
            raise ValueError(f"{r['id']}: 과목 '{n}' 이 목록에 {len(hit)}개")
        out.append(copy.deepcopy(hit[0]))
    return out


def _has(r: dict, *names: str) -> bool:
    return all(any(n in (c.get("code"), c.get("name")) for c in r.get("courses") or []) for n in names)


def _rest(r: dict, taken: list[dict]) -> list[dict]:
    codes = {c["code"] for c in taken}
    return [copy.deepcopy(c) for c in r.get("courses") or [] if c["code"] not in codes]


def _list(courses: list[dict], name: str | None = None, count: int | None = None, credits: float | None = None) -> dict:
    """과목 목록 줄. 기준을 안 적으면 적힌 과목 모두"""
    return {"courses": courses, "min_count": len(courses) if count is None and credits is None else count, "min_credits": credits, "extra": None, "name": name}


def _group(name: str, courses: list[dict], **kw) -> dict:
    return {"name": name, "courses": courses, **kw}


def _groups(groups: list[dict], name: str | None = None, count: int | None = None, credits: float | None = None, courses: list[dict] | None = None, **extra) -> dict:
    """분야 줄. courses 는 분야 과목을 한 번씩(덧붙은 조건 also 의 과목도 어느 분야에 들어 있다)"""
    if courses is None:
        courses = list({c["code"]: c for g in groups for c in g.get("courses") or []}.values())
    return {"courses": copy.deepcopy(courses), "min_count": count, "min_credits": credits, "extra": {"groups": groups, **extra}, "name": name}


def _paths(ways: list[list[dict]], name: str | None = None, count: int = 1) -> dict:
    """갈래 줄: 한 갈래의 과목을 다 들으면 그 갈래를 채운다. count 갈래"""
    paths = [{"name": " + ".join(c["name"] for c in w), "codes": [c["code"] for c in w], "courses": w} for w in ways]
    courses = list({c["code"]: c for w in ways for c in w}.values())
    return {"courses": copy.deepcopy(courses), "min_count": count, "min_credits": None, "extra": {"paths": paths}, "name": name}


def _area(name: str, cur: str, row_name: str | None = None, count: int | None = None, credits: float | None = None) -> dict:
    """교양 영역 줄: 번호 앞자리로 센다"""
    return {"courses": [], "min_count": count, "min_credits": credits, "extra": {"groups": [lists.area_group(name, cur)]}, "name": row_name}


def _plain(r: dict, ctx: dict) -> list[dict]:
    """과목 목록과 기준 수가 있는데 조사하며 적은 덧붙임(extra) 때문에 못 세던 줄 → 덧붙임만 뗀다"""
    return [{"extra": None}]


def _need(r: dict, spec: dict) -> dict:
    return {**spec, "name": f"{WHOLE[r['type']]} 필수"}


def _total(r: dict, credits: float, note: bool = False) -> dict:
    return {"id_suffix": "total", "min_count": None, "min_credits": credits, "extra": None, "name": f"{WHOLE[r['type']]} 전체 학점",
            "sum": {"of": "major", **({"note": WHOLE_NOTE} if note else {})}}


def _cur(ctx: dict) -> str:
    return "new" if ctx["years"][0] >= 2025 else "old"


# ---------------------------------------------------------------- 복수전공과 부전공: 필수와 전체 학점

def _mse_minor(r, ctx):
    return [_need(r, {"min_count": 4, "min_credits": None, "extra": None}), _total(r, 21)]


def _ie_minor(r, ctx):
    return [_need(r, {"min_count": None, "min_credits": 12, "extra": None}), _total(r, 21)]


def _iss_minor(r, ctx):
    return [_need(r, {"min_count": None, "min_credits": 8, "extra": None}), _total(r, 24)]


def _chem_minor(r, ctx):
    groups = (r.get("extra") or {}).get("groups")
    if groups:  # 2021학번부터: 물리화학 1, 유기화학 1, 전공실험 1과목
        return [_need(r, _groups(copy.deepcopy(groups), count=len(groups), courses=r.get("courses") or None)), _total(r, 21)]
    labs = _pick(r, "3343.312", "3343.313", "300.314")  # 물리분석실험, 유기무기실험, 생화학실험
    return [_need(r, _groups([_group("전공필수", copy.deepcopy(r["courses"])), _group("전공실험", labs, min_count=1, also=True)], credits=15)), _total(r, 21)]


def _phys_minor(r, ctx):
    groups = copy.deepcopy(r["extra"]["groups"])
    return [_need(r, _groups(groups, count=len(groups), courses=r["courses"])), _total(r, 21)]


def _comm_double(r, ctx):
    return [_need(r, {"min_count": 4, "min_credits": None, "extra": None}), _total(r, 39, note=True)] if ctx["years"][1] <= 2020 else None


def _aero(total: int):
    """항공우주공학과: 전공필수 모두와 공대 공통 한 과목"""
    def shape(r, ctx):
        eng = [copy.deepcopy(c) for c in r["courses"] if c["code"].startswith(("400.", "M2177."))]
        core = _rest(r, eng)
        if not eng:
            return None  # 새 이수규정(2025년부터 뽑힌 학생)에는 공대 공통이 없다: split_whole 이 나눈다
        return [_need(r, _groups([_group("전공필수", core, min_count=len(core)), _group("공과대학 공통", eng, min_count=1)], count=len(core) + 1)), _total(r, total)]
    return shape


def _me_minor(r, ctx):
    if len(r.get("courses") or []) != 10:
        return None
    second = _pick(r, "고체역학", "열역학", "동역학", "유체역학")
    return [_groups([_group("2학년 전공필수", second, min_count=4), _group("3학년 전공필수", _rest(r, second), min_credits=9)], credits=21)]


def _not_minor(r, ctx):
    """통계학과 전공필수 다섯 과목: 부전공에는 부전공 줄(stat-minor)이 따로 있어 같은 과목이 두 줄에 나왔다"""
    return [{"applies_to": [x for x in r["applies_to"] if x != "minor"]}]


def _stat_minor(r, ctx):
    """통계학과 부전공(2023학번부터): 전공필수 다섯 과목. 수리통계 1·2 대신 수리통계 한 과목을 들어도 된다"""
    core = {**r, "courses": ctx["rows"]["stat-core"]["courses"]}

    def way(*middle):
        return [*_pick(core, "확률의 개념 및 응용", "전산통계 및 실험"), *middle, *_pick(core, "회귀분석 및 실습")]
    spec = _paths([way(*_pick(core, "수리통계 1", "수리통계 2")), way(*_pick(r, "수리통계"))])
    spec["extra"]["paths"][1]["alt"] = True
    return [_need(r, spec), _total(r, 21)]


def _kh_minor(r, ctx):
    """국사학과 2022학번까지의 부전공: 전공필수 두 과목(시대사 두 과목은 kh22-era 줄이 부전공에도 걸린다)"""
    core = {**r, "courses": ctx["rows"]["kh22-core"]["courses"]}
    return [_need(r, _list(_pick(core, "한국사를 보는 관점과 자료", "한국사한문강독"))), _total(r, 21)]


def _whole(credits: int, note: bool = False):
    """목록 없이 전체 학점만 남은 복수전공과 부전공(필수는 주전공 줄이 같이 걸린다)"""
    return lambda r, ctx: [{"courses": [], "min_count": None, "min_credits": credits, "extra": None, "name": f"{WHOLE[r['type']]} 전체 학점",
                            "sum": {"of": "major", **({"note": WHOLE_NOTE} if note else {})}}]


# ---------------------------------------------------------------- 교양: 자유 선택

def _free(n: int, total: int):
    """자유 선택 N학점: 교양 합에서 나머지 교양 몫을 뺀 것. total 은 글에 적힌 교양 학점(판의 학점과 다르면 멈춘다)"""
    def shape(r, ctx):
        if ctx["ge_total"] != total:
            raise ValueError(f"{r['id']}: 교양 {ctx['ge_total']}학점, 적어 둔 값 {total}")
        return [{"courses": [], "min_count": None, "min_credits": n, "extra": None, "sum": {"of": "ge", "after": total - n}, "name": "자유 선택 교양"}]
    return shape


def _free_years(table: dict):
    """학번 묶음마다 다른 자유 선택: {(처음, 끝): (학점, 교양 전체)}"""
    def shape(r, ctx):
        lo, hi = ctx["years"]
        hit = next((v for (a, b), v in table.items() if a <= lo and hi <= b), None)
        return _free(*hit)(r, ctx) if hit else None
    return shape


def _cls_free(r, ctx):
    """자유전공학부 2025학번부터: 자유 선택 8학점 안에 사회봉사 1"""
    if ctx["years"][0] < 2025:
        return None
    return [*_free(8, 36)(r, ctx), _list(_pick(r, "사회봉사 1"), "사회봉사 1")]


def _dent_free(r, ctx):
    if ctx["years"][0] >= 2025:  # 전체 교양 4학점 안에 체육 실기 2과목과 사회봉사 1
        return [*_free(4, 44)(r, ctx), _area("체육", "new", "체육", count=2, credits=2), _list(_pick(r, "사회봉사 1"), "사회봉사 1")]
    return _free_years({(2019, 2020): (4, 44)})(r, ctx)


# ---------------------------------------------------------------- 교양: 이론과 실험, 몇 가운데 고르기

def _lab(r, theory: str, lab: str | None = None) -> list[dict]:
    return _pick(r, theory, lab or f"{theory}실험")


def _chem_ways(r) -> list[list[dict]]:
    return [_lab(r, "화학"), _lab(r, "고급화학", "화학실험")]


def _six_labs(r) -> list[list[dict]]:
    return [_lab(r, "물리학"), _lab(r, "고급물리학 1", "물리학실험 1"), _lab(r, "고급물리학 2", "물리학실험 2"), *_chem_ways(r), _lab(r, "생물학")]


def _chem_bio(r, ctx):
    """화학(또는 고급화학)과 생물학, 저마다 실험까지. 옛 학번은 여섯 가운데 둘"""
    if _has(r, "물리학"):
        return [_paths(_six_labs(r), count=2)]
    return [_paths(_chem_ways(r), "화학"), _list(_lab(r, "생물학"), "생물학")]


def _dent_science(r, ctx):
    return [_list(_lab(r, "물리학"), "물리학"), _paths(_chem_ways(r), "화학"), _list(_lab(r, "생물학"), "생물학")]


def _vetpre_science(r, ctx):
    ways = [_lab(r, "물리학"), *_chem_ways(r)]
    return [_paths([*ways, _lab(r, "생물학")], count=2)] if _has(r, "생물학") else [_paths(ways)]


def _fn_msc(r, ctx):
    """식품영양학과: 통계학, 화학, 생물학(저마다 실험까지)과 나머지 한 가지"""
    stat = [_lab(r, "통계학"), _lab(r, "생명과학을 위한 통계학")]
    used = [c["name"] for w in stat for c in w] + ["화학", "고급화학", "화학실험", "생물학", "생물학실험", "물리학", "물리학실험"]
    last = [_lab(r, "물리학"), *[[copy.deepcopy(c)] for c in r["courses"] if c["name"] not in used]]  # 생명과학을 위한 수학 1, 컴퓨팅 과목
    last.sort(key=lambda w: w[0]["name"] != "생명과학을 위한 수학 1")
    return [_paths(stat, "통계학"), _paths(_chem_ways(r), "화학"), _list(_lab(r, "생물학"), "생물학"),
            _paths(last, "수학·과학·컴퓨팅" if _cur(ctx) == "new" else "학문의 기초")]


def _cl_msc(r, ctx):
    """의류학과: 1학년 1학기 몫과 2학기 몫이 따로다"""
    second = [_pick(r, "생명과학을 위한 수학 1"), _pick(r, "인문사회계를 위한 수학 1"), _lab(r, "생물학")]
    if _cur(ctx) == "new":
        return [_paths([_lab(r, "통계학"), _pick(r, "컴퓨팅 기초: 처음 만나는 컴퓨팅")], "통계학 또는 컴퓨팅"),
                _paths([*second, _lab(r, "화학")], "수학 또는 과학")]
    return [_list(_lab(r, "통계학"), "통계학"), _paths(second, "수학 또는 과학")]


def _pharm_computing(r, ctx):
    """약학대학: 컴퓨팅 한 과목이나 통계학과 실험. 2023·2024학번의 '컴퓨팅 응용'은 세 과목인데 조사 자료에는 데이터사이언스의 기초만 있었다"""
    stat = _lab(r, "통계학") if _has(r, "통계학") else _lab(r, "생명과학을 위한 통계학")
    ways = [[c] for c in _rest(r, stat)]
    if _has(r, "컴퓨팅 응용: 데이터사이언스의 기초"):
        ways += [[{"code": "L0444.000700", "name": "컴퓨팅 응용: 자연어처리의 기초", "credits": 3}], [{"code": "L0444.000600", "name": "컴퓨팅 응용: 기계학습 개념 및 실습", "credits": 3}]]
    return [_paths([*ways, stat])]


def _premed_math(r, ctx):
    return [_paths([_pick(r, "생명과학을 위한 수학 1"), _pick(r, "생명과학을 위한 수학 2"),
                    _pick(r, "고급수학 1", "고급수학연습 1"), _pick(r, "고급수학 2", "고급수학연습 2")])]


def _bio_math(r, ctx):
    """생명과학부 수학: '생명과학을 위한 수학 1·2로 대체 가능'(bio-ge-alt)을 갈래로 더한다. alt 는 학생이 듣기 시작했을 때만 남은 과목으로 권한다는 표시.
    갈래를 번호로 부르는 2025학번부터의 글은 더한 갈래까지 적는다(라이팅 12/26)"""
    alt = ctx["rows"]["bio-ge-alt"]["extra"]["paths"]
    text = {"text": "수학 (1)~(4) 중 하나(연습 과목은 같은 학기에 함께)"} if r["id"] == "bio-ge-math" else {}
    return [{"extra": {"paths": [*copy.deepcopy(r["extra"]["paths"]), *[{**copy.deepcopy(p), "alt": True} for p in alt]]}, **text}]


def _physics(r, ctx):
    """공과대학 물리학(화학생물공학부는 화학까지): 물리학 1과 2는 저마다 고급물리학이나 물리의 기본으로 대신할 수 있고(물리의 기본은 학과가 받아 주는 만큼만 목록에 있다) 실험은 둘 다.
    전에는 학점만 세서 물리학 1과 물리의 기본 1로도 찼고, 2025학번부터의 줄은 물리학 1·2 를 그 이름 그대로 들어야 찼다"""
    def either(i):
        return _group(f"물리학 {i}", _pick(r, *[n for n in (f"물리학 {i}", f"물리의 기본 {i}", f"고급물리학 {i}") if _has(r, n)]), min_count=1)
    groups = [either(1), either(2), _group("물리학실험", _pick(r, "물리학실험 1", "물리학실험 2"), min_count=2)]
    chem = _rest(r, [c for g in groups for c in g["courses"]])
    if chem:
        groups.append(_group("화학", _pick(r, "화학 1", "화학실험 1", "화학 2", "화학실험 2"), min_count=4))
        if len(chem) != 4:
            raise ValueError(f"{r['id']}: 물리학과 화학 밖의 과목")
    return [_groups(groups, None if chem else "물리학", count=8 if chem else 4, credits=16 if chem else 8)]


def _advanced_chem(r, ctx):
    """화학부 화학: 고급화학 쪽은 고급화학을 들은 학생의 길이다. 과목이 적다고 먼저 권하지 않게 alt 로 둔다"""
    paths = copy.deepcopy(r["extra"]["paths"])
    for p in paths:
        if any(c["name"] == "고급화학" for c in p["courses"]):
            p["alt"] = True
    return [{"extra": {"paths": paths}}]


def _calculus(r, ctx):
    """물리학전공과 천문학전공: 미적분학 2와 연습 대신 수학 2와 수학연습 2 도 된다(허가 조건 없음). 학생이 듣기 시작했을 때만 그쪽을 권한다(alt)"""
    first = _pick(r, "미적분학 1", "미적분학연습 1")
    other = [{"code": "F31.105", "name": "수학 2", "credits": 2, "alt_codes": ["L0442.000300"]}, {"code": "F31.105L", "name": "수학연습 2", "credits": 1, "alt_codes": ["L0442.000400"]}]
    spec = _paths([[*first, *_pick(r, "미적분학 2", "미적분학연습 2")], [*copy.deepcopy(first), *other]])
    spec["extra"]["paths"][1]["alt"] = True
    return [spec]


def _arch_science(r, ctx):
    """건축학과: 물리학 1(물리의 기본 1, 고급물리학 1로 대신)과 실험을 넣어 과학 8학점, 통계학과 실험"""
    cur = _cur(ctx)
    area = lists.area_group("과학" if cur == "new" else "과학적 사고와 실험", cur)
    must = [_group("물리학 1", _pick(r, "물리학 1", "물리의 기본 1", "고급물리학 1"), min_count=1, also=True),
            _group("물리학실험 1", _pick(r, "물리학실험 1"), min_count=1, also=True)]
    return [_groups([area, *must], credits=8), _list(_lab(r, "통계학"), "통계학")]


def _fields(*fields: tuple):
    """분야마다 학점이 정해진 과학: (이름, 과목 이름에 든 낱말들, 학점). 낱말이 없으면 나머지 과목. 전에는 12학점만 세서 물리학만 들어도 찼다"""
    def shape(r, ctx):
        courses = [copy.deepcopy(c) for g in (r.get("extra") or {}).get("groups") or [] for c in g["courses"]] or copy.deepcopy(r["courses"])
        groups, used = [], set()
        for name, words, credits in fields:
            own = [c for c in courses if c["code"] not in used and (not words or any(w in c["name"] for w in words))]
            used |= {c["code"] for c in own}
            groups.append(_group(name, own, min_credits=credits))
        if len(used) != len(courses) or sum(g["min_credits"] for g in groups) != r["min_credits"]:
            raise ValueError(f"{r['id']}: 분야가 줄과 맞지 않는다")
        return [_groups(groups, credits=r["min_credits"])]
    return shape


def _arch_math(r, ctx):
    """건축학과 '수학 6~9학점': 수학 1(연습)과 공학수학 2 는 꼭, 공학수학 1 은 교양이 아닌 두 과목으로 대신할 수 있다(그래서 6~9학점). 전에는 6학점만 세서 공학수학 1 없이도 찼다"""
    other = [{"code": "881.007", "name": "선형대수학", "credits": 3}, {"code": "M2177.005800", "name": "머신러닝을 위한 기초 수학 및 프로그래밍 실습", "credits": 3}]
    return [_groups([_group("수학 1, 공학수학 2", _pick(r, "수학 1", "수학연습 1", "공학수학 2"), min_count=3),
                     _group("공학수학 1", _pick(r, "공학수학 1") + other, min_count=1)], count=4)]


def _arch_writing(r, ctx):
    """건축학과 2020~2024학번: 대학 글쓰기 2 는 전공필수 과목(건축디자인이론 2, 건축공학시스템설계)으로 대신한다. 전에는 그 전공 과목 하나로도 찼다"""
    if len(r["courses"]) != 4:
        return None
    return [_groups([_group("대학 글쓰기 1", _pick(r, "대학 글쓰기 1"), min_count=1),
                     _group("대학 글쓰기 2", _pick(r, "대학 글쓰기 2: 과학기술글쓰기", "건축디자인이론 2", "건축공학시스템설계"), min_count=1)], count=2)]


def _writing(r, ctx):
    """'대학 글쓰기 1 + 대학 글쓰기 2 택 1 [+ 말하기와 토론]'을 과목 목록으로만 적은 줄 → 과목마다 분야(다른 과정의 같은 줄을 글로 가르는 requirements_lists.rule_writing 과 같은 꼴).
    목록으로만 세면 대학 글쓰기 2 만 두 과목 들어도 찼고, 로드맵은 꼭 듣는 대학 글쓰기 1 까지 고르는 자리로 두었다"""
    e, cs = r.get("extra") or {}, r["courses"]
    if not lists.countable(r) and not e.get("options"):
        return None  # 목록으로 못 세는 줄은 rule_writing 이 글로 가른다
    first, second, talk = ([c for c in cs if c["name"].startswith(x)] for x in ("대학 글쓰기 1", "대학 글쓰기 2", "말하기와 토론"))
    if e.get("groups") or len(first) != 1 or len(second) < 2 or len(talk) > 1 or len(cs) != 1 + len(second) + len(talk):
        return None
    for c in second:
        if c.get("credits") is None:
            c["credits"] = 2  # 아직 열린 적이 없는 과목(대학 글쓰기 2: 과학기술 커뮤니케이션). 대학 글쓰기 2 는 모두 2학점이다
    groups = [_group("대학 글쓰기 1", copy.deepcopy(first), min_count=1), _group("대학 글쓰기 2", copy.deepcopy(second), min_count=1)]
    return [_groups(groups + [_group("말하기와 토론", copy.deepcopy(talk), min_count=1)] * len(talk), count=2 + len(talk), courses=cs)]


# ---------------------------------------------------------------- 교양: 영역

def _dent_math(r, ctx):
    return [_area("수학", "new", count=1, credits=3) if _cur(ctx) == "new" else _area("수량적 분석과 추론", "old", count=1, credits=3)]


def _dent_computing(r, ctx):
    return [_area("컴퓨팅", "new", count=1, credits=3)] if _cur(ctx) == "new" else None


def _dent_world(r, ctx):
    three = ("언어와 문학", "문화와 예술", "정치와 경제")
    wide = {"name": " · ".join(three), "prefixes": [p for a in three for p in lists.OLD_AREAS[a]], "area": True, "min_credits": 6}
    return [_groups([wide, lists.area_group("역사와 철학", "old", min_credits=3), lists.area_group("인간과 사회", "old", min_credits=3)], "학문의 세계", credits=12),
            {**_groups([lists.area_group(a, "old") for a in three], "학문의 세계 배분", min_areas=2), "id_suffix": "split",
             "text": "학문의 세계 배분 6학점 이상: 3개 영역(언어와 문학, 문화와 예술, 정치와 경제) 중 2개 영역 이상"}]


def _dent_elective(r, ctx):
    return [_groups([lists.area_group("체육", "old", min_count=2), _group("사회봉사 1", _pick(r, "사회봉사 1"), min_count=1)], credits=3)]


def _vetpre_choice(r, ctx):
    return [{"courses": [], "min_count": None, "extra": {"groups": [{"name": "선택교양", "prefixes": list(lists.OLD_SELECT), "area": True}]}, "name": "선택교양"}]


def _vetpre_expansion(r, ctx):
    return [_area("지성의 확장", "new", "지성의 확장", credits=7)]


def _biz_sports(r, ctx):
    return [_area("체육", "new", "체육", count=1, credits=1)]


def _edu_math_computing(r, ctx):
    return None if r.get("courses") else [_area("컴퓨터와 정보 활용", "old", count=1, credits=2)]


# ---------------------------------------------------------------- 교직(사범대학)

# 2019·2020학번 줄에 옛 번호로 한 번 더 적힌 과목: 옛 번호 → 지금 번호(같은 과목이라 하나로)
OLD_TEACHING = {"700.020": "700.020A", "700.026": "T2184.000200", "700.018": "T2184.001200", "700.019A": "T2184.001300", "700.024": "T2184.001400",
                "700.001A": "T1831.000300"}
TEACHING = ("-teach-intro", "-teach-theory", "-teach-literacy", "-teach-practice")


def _teaching(r, ctx):
    """교직 과목 줄: 덧붙임을 떼고 옛 번호를 하나로"""
    courses = [copy.deepcopy(c) for c in r["courses"] if c["code"] not in OLD_TEACHING]
    at = {c["code"]: c for c in courses}
    for c in r["courses"]:
        new = at.get(OLD_TEACHING.get(c["code"]))
        if new:
            new["alt_codes"] = list(dict.fromkeys([*(new.get("alt_codes") or []), c["code"]]))
    return [{"courses": courses, "extra": None}]


def _ed_teaching_total(r, ctx):
    """교육학과(2023학번까지): 교직이론은 전공으로 갈음해서 교직소양 6과 교육실습 4만"""
    return [{"sum": {"of": "cls", "cls": ["교직"]}, "min_credits": 10, "extra": None, "name": "교직"}]


# ---------------------------------------------------------------- 전공: 꼭 들어야 하는 과목이 낀 목록, 갈래

def _must(name: str, *must: tuple):
    """목록에서 기준만큼, 그 안에 must 의 과목마다 하나: (이름, [번호…])"""
    def shape(r, ctx):
        picked = [(n, _pick(r, *codes)) for n, codes in must]
        return [_groups([_group(name, copy.deepcopy(r["courses"])), *[_group(n, cs, min_count=1, also=True) for n, cs in picked]],
                        count=r.get("min_count"), credits=r.get("min_credits"), courses=r["courses"])]
    return shape


def _science_teaching(first: str):
    """화학·물리교육과 교과교육: 교육론은 늘, 과학논리 및 논술은 2020학번까지"""
    def shape(r, ctx):
        must = [first] + (["과학논리 및 논술"] if ctx["years"][1] <= 2020 else [])
        return _must("교과교육", *[(n, [n]) for n in must])(r, ctx)
    return shape


# 동양사학전공 과목 가운데 이름에 '중국'과 '일본'이 없는 것(수강편람 2023-1~2026-2). 모두 3학점.
# 아시아사입문은 전공과목군 ④, 아시아사세미나와 아시아사특강은 앞 분야의 과목이라 뺐다
ASIA_ELSEWHERE = {
    "M3545.000100": "동아시아 사회경제사 특강", "M3545.000200": "세계사 속의 중앙유라시아사", "M3545.001500": "동남아시아의 역사와 해상무역", "M3545.001600": "개관 베트남사",
    "M3545.001800": "근세무슬림제국과 그 유산", "M3545.001900": "서아시아사 특강", "M3545.002000": "몽골세계제국사", "M3545.002200": "동아시아역사고전독해",
}


def _asia_deep(r, ctx):
    """동양사학전공 심화전공: 아시아사세미나나 아시아사특강 하나와 중국사·일본사 밖의 지역 하나. 전에는 목록에 앞 두 과목만 있어서 둘을 다 들어야 찼다"""
    other = [{"code": c, "name": n, "credits": 3} for c, n in ASIA_ELSEWHERE.items()]
    return [_groups([_group("아시아사세미나 또는 아시아사특강", _pick(r, "아시아사세미나", "아시아사특강"), min_count=1),
                     _group("중국사와 일본사 이외 지역 교과목", other, min_count=1)], count=2, credits=6)]


def _math_teaching(r, ctx):
    if len(r["courses"]) == 3:
        return _plain(r, ctx)
    # 2023학번까지는 10학점이지만 2023년 9월에 바뀐 '세 과목 9학점'으로 이수해도 된다(경과 규정)
    return [_list(_pick(r, "수학교육론", "수학 논리 및 논술", "수학교재연구 및 지도법"), count=3, credits=9)]


def _since(year: int, shape):
    """그 학번부터만(앞 학번은 글로 가르는 규칙이 센다)"""
    return lambda r, ctx: shape(r, ctx) if ctx["years"][0] >= year else None


def _bse_track(r, ctx):
    """바이오시스템공학전공: 고른 트랙의 과목. 2021학번까지는 트랙공통 9학점과 고른 트랙 14학점이고, 트랙공통에는 세 과목 가운데 둘이 꼭 든다.
    회귀분석 및 실습은 학과 누리집의 표에 없지만 학교 이수규정이 그 셋에 넣었다. 다른 전공과 함께 이수하면 두 표를 합해 48학점이면 되어(bse-multi) 이 줄들은 단일전공에만 건다"""
    cs = r["courses"]
    if not any("(Track" in c["name"] for c in cs):
        a = _pick(r, "5261.325", "5261.326", "5261.425")
        b = _rest(r, a)
        if len(b) != 4:
            raise ValueError(f"{r['id']}: 트랙 B 과목 {len(b)}개")
        spec = _paths([a, b])
        for p, name in zip(spec["extra"]["paths"], ("트랙 A", "트랙 B")):
            p["name"] = name
        return [spec]
    part = {k: [{**copy.deepcopy(c), "name": c["name"].replace(f" ({k})", "")} for c in cs if c["name"].endswith(f"({k})")] for k in ("Track 공통", "Track 1", "Track 2")}
    if sum(map(len, part.values())) != len(cs):
        raise ValueError(f"{r['id']}: 트랙을 모르는 과목")
    labs = _pick({**r, "courses": part["Track 공통"]}, "마이크로프로세서응용", "바이오센서·생체계측 및 실험") + [{"code": "326.313", "name": "회귀분석 및 실습", "credits": 3}]
    common = _groups([_group("트랙공통", [*part["Track 공통"], copy.deepcopy(labs[2])]), _group(", ".join(c["name"] for c in labs), labs, min_count=2, also=True)], "트랙공통", credits=9)
    track = _groups([_group("트랙 1", part["Track 1"], min_credits=14), _group("트랙 2", part["Track 2"], min_credits=14)], "선택한 트랙", min_groups=1)
    return [{**common, "applies_to": ["single"]}, {**track, "applies_to": ["single"]}]


def _pairs(r, ctx):
    """디자인과 졸업전시 수업: 고른 그룹마다 1·2 두 과목 다. 전에는 네 그룹에서 하나씩 들어도 찼다"""
    e = copy.deepcopy(r["extra"])
    for g in e["groups"]:
        g["min_count"] = len(g["courses"])
    return [{"extra": e}]


def _cse_rules(r, ctx):
    """컴퓨터공학부 전선 내규필수: 세미나 하나와 창의적통합설계 하나, 2020학번부터 소프트웨어 개발의 원리와 실습. 전에는 학점만 세서 창의적통합설계 1, 2 로도 찼다"""
    groups = [_group("컴퓨터공학세미나 또는 IT-리더십세미나", _pick(r, "컴퓨터공학세미나", "IT-리더십세미나", "컴퓨팅 살펴보기"), min_count=1),
              _group("창의적통합설계 1 또는 2", _pick(r, "M1522.000200", "M1522.000300"), min_count=1)]
    if _has(r, "소프트웨어 개발의 원리와 실습"):
        groups.insert(0, _group("소프트웨어 개발의 원리와 실습", _pick(r, "소프트웨어 개발의 원리와 실습"), min_count=1))
    return [_groups(groups, count=len(groups), courses=r["courses"])]


def _korean_elective(r, ctx):
    """국악과 기악전공 필수전선: 국악분석과 합주 네 가지(관악·타악은 국악관악합주, 현악은 국악현악합주). 2022학번은 이론 1도"""
    def split(code):
        return [{"code": c, "name": n, "credits": 1} for c, n in SPLIT_COURSES[code]]
    if ctx["years"][0] < 2022:
        return None  # 2021학번까지는 같은 합주를 두 학기씩 들어 한 번씩 세서는 맞지 않는다
    groups = [_group(c["name"], [copy.deepcopy(c)], min_count=1) for c in r["courses"] if c["code"] in ("M1797.001700", "M2183.004900")]
    if len(groups) != (2 if ctx["years"][0] == 2022 else 1):
        raise ValueError(f"{r['id']}: 이론과 국악분석 {len(groups)}개")
    groups += [_group("정악합주", split("6541.1249"), min_count=1), _group("국악실내악", split("6541.4424"), min_count=1),
               _group("민속악합주", split("6541.3320"), min_count=1),
               _group("국악관악합주 또는 국악현악합주", split("6541.2250") + split("6541.4427"), min_count=1)]
    return [_groups(groups, count=len(groups), credits=sum(g["courses"][0]["credits"] for g in groups))]


def _korean_analysis(r, ctx):
    """국악과 다른 전공의 2023학번부터: 국악분석 하나뿐인 줄(선택실기를 더 듣는 과정은 같은 과목을 학기마다 들어 못 센다)"""
    return [{"min_count": 1, "min_credits": 2, "extra": None}] if len(r["courses"]) == 1 else None


def _all(r, ctx):
    """기준 수 없이 필수 과목만 적힌 줄 → 적힌 과목 모두"""
    return [{"min_count": len(r["courses"]), "min_credits": None, "extra": None}]


def _ab_thesis(r, ctx):
    """응용생물학논문연구 1·2: 옛 번호(응용생물학실험)와 새 번호로 두 번 적힌 것을 하나로"""
    cs = _pick(r, "M1677.000200", "M1677.000300")
    for c, old in zip(cs, ("5192.463", "5192.464")):
        if _has(r, old):
            c["alt_codes"] = [old]
    return [_list(cs)]


# ---------------------------------------------------------------- 전공 학점 합

def _partner(low: int, high: int, designed=lambda year: None, note: bool = False):
    """무엇과 함께 이수하는지에 따라 주전공 학점이 다른 줄: 복수전공이나 연합전공이면 low, 부전공이나 연계전공이면 high. designed 는 학생설계전공의 학점
    (학번 → 학점, 자료끼리 다르면 None). 앱은 함께 이수하는 과정을 알면 그 학점 하나로 세고(requirements.js partnerKind),
    모르면 low 부터 high 사이를 확인하게 한다(0.12.5 까지의 앱은 늘 이렇게 센다)"""
    def shape(r, ctx):
        own = designed(ctx["years"][0])
        by = {"double": low, "joint": low, "linked": high, "minor": high, **({"designed": own} if own else {})}
        who = "복수전공이나 연합전공" + ("" if own == high else ", 학생설계전공")
        return [{"courses": [], "min_count": None, "min_credits": high, "extra": None,
                 "sum": {"of": "major", "partner": by, "floor": low, "cond": f"{who}과 함께 이수하면 주전공 {low}학점이에요.", **({"note": WHOLE_NOTE} if note else {})}}]
    return shape


def _ece_designed(year: int):
    """전기·정보공학부의 학생설계전공: 2020학번은 48학점, 2022학번부터는 학부 카드와 학교 이수규정이 모두 45학점(2024 해설 표만 48학점).
    2021학번은 학부 카드가 45, 학교 이수규정이 48로 달라 2021~2023학번 판은 비워 둔다"""
    return 48 if year <= 2020 else 45 if year >= 2024 else None


def _elective(credits: int):
    return lambda r, ctx: [{"courses": [], "min_count": None, "min_credits": credits, "extra": None, "sum": {"of": "major", "cls": ["전선"], "note": WHOLE_NOTE}}]


def _phys_elective(r, ctx):
    return [{"courses": [], "min_count": None, "min_credits": None, "extra": None,
             "sum": {"of": "major", "by_role": {"single": 45, "parallel": 24}, "cls": ["전선"], "note": WHOLE_NOTE}}]


def _major_total(r, ctx):
    """'지정된 전공 교과목 중 54학점'처럼 전공 전체 학점만 적힌 줄(기준은 줄의 min_credits)"""
    return [{"courses": [], "min_count": None, "extra": None, "sum": {"of": "major"}, "name": "전공 학점"}]


def _pharm_elective(r, ctx):
    """약학대학 전공선택 64학점: 목록은 학과가 적은 전공선택 과목이라 남겨 두고(전공 과목을 알아보는 데 쓴다) 학점은 교과구분으로 센다"""
    return [{"min_count": None, "extra": None, "sum": {"of": "major", "cls": ["전선"], "note": WHOLE_NOTE}}]


# ---------------------------------------------------------------- 외국어 진행 강좌

def _english(count: int, major: int, *exclude: str, lang: str = "any") -> dict:
    return {"lang": lang, "min_count": count, "major_count": major, **({"exclude": list(exclude)} if exclude else {})}


def _life_and_english(*exclude: str):
    """생명존중 교육과 외국어 진행 강좌가 한 줄에 적힌 것 → 앞은 그대로(앱이 모른다), 외국어 진행 강좌는 세는 줄로. 2024학번부터는 권장이라 나누지 않는다"""
    def shape(r, ctx):
        return None if ctx["years"][1] > 2023 else [{"_open": True}, {"id_suffix": "foreign", "foreign": _english(3, 1, *exclude), "name": "외국어 진행 강좌"}]
    return shape


def _english_and_life(r, ctx):
    return [{"foreign": _english(3, 1, "대학영어"), "name": "외국어 진행 강좌"}, {"_open": True, "id_suffix": "life", "name": "생명존중 교육"}]


def _fn_english(r, ctx):
    return [{"foreign": _english(3, 1, "대학영어", "고급영어", lang="영어"), "name": "영어 진행 강좌"}]


def _biz_english(r, ctx):
    """경영학과: 영어로 진행하는 전공 과목만. 단일전공 5과목, 다전공과 복수전공 3과목"""
    def row(n, roles):
        return {"foreign": _english(n, n, lang="영어"), "applies_to": roles, "extra": None, "name": "영어 진행 전공강좌"}
    return [row(5, ["single"]), row(3, ["parallel", "double"])]


# ---------------------------------------------------------------- 표와 적용

SHAPES = {
    # 복수전공과 부전공
    "mse-minor": _mse_minor, "ie-minor": _ie_minor, "iss-minor": _iss_minor, "chem-minor": _chem_minor, "phys-minor": _phys_minor,
    "comm-double": _comm_double, "ae-double-old": _aero(39), "ae-double": _aero(42), "ae-minor-old": _aero(21), "ae-minor": _aero(24),
    "me-minor": _me_minor, "chem-double": _whole(39), "biz-double": _whole(39), "biz-minor": _whole(21),
    "stat-core": _not_minor, "stat-minor": _since(2023, _stat_minor), "kh22-minor": _kh_minor,
    # 교양
    "cl-ge-free": _free(7, 40), "cs-ge-free": _free_years({(2019, 2020): (14, 40)}), "cf-ge-free": _free_years({(2019, 2020): (14, 36)}),
    "premed-ge-free": _free_years({(2019, 2020): (5, 41)}), "vetpre-ge-free": _free_years({(2020, 2020): (6, 42), (2021, 2022): (6, 43)}),
    "biz-ge-free": _free_years({(2019, 2020): (3, 36)}), "cls-ge-free": _cls_free, "dent-ge-free": _dent_free,
    "pharm-ge-science": _chem_bio, "nur-ge-msc": _chem_bio, "premed-ge-science": _chem_bio, "dent-ge-science": _dent_science,
    "vetpre-ge-science": _vetpre_science, "fn-ge-msc": _fn_msc, "cl-ge-msc": _cl_msc, "pharm-ge-computing": _pharm_computing,
    "premed-ge-math": _premed_math, "bio-ge-math": _bio_math, "bio-ge-old-math": _bio_math, "archae-ge-sci": _arch_science, "arch5-ge-sci": _arch_science,
    "archae-ge-math": _arch_math, "arch5-ge-math": _arch_math, "archae-ge-writing": _arch_writing, "arch5-ge-writing": _arch_writing,
    "cee-ge-science": _fields(("물리학", ["물리"], 4), ("화학", ["화학"], 4), ("생물학, 지구과학", [], 4)),
    "ae-ge-science": _fields(("물리학 1·2", ["물리"], 8), ("그 밖의 과학", [], 4)), "me-ge-science": _fields(("물리학 1·2", ["물리"], 8), ("그 밖의 과학", [], 4)),
    "ece-ge-phys": _physics, "nuc-ge-phys": _physics, "naoe-ge-phys": _physics, "cbe-ge-science": _physics, "chem-ge-chem": _advanced_chem,
    "phys-ge-calc": _since(2022, _calculus), "astro-ge-calc": _since(2022, _calculus),  # 2021학번까지는 권장이라 요건이 아니다
    "dent-ge-math": _dent_math, "dent-ge-computing": _dent_computing, "dent-ge-world": _dent_world, "dent-ge-elective": _dent_elective,
    "vetpre-ge-choice": _vetpre_choice, "vetpre-ge-expansion": _vetpre_expansion, "biz-ge-pe": _biz_sports, "edu-math-geold-comp": _edu_math_computing,
    # 교직
    "edu-ed-teach-total": _ed_teaching_total,
    # 전공 과목 목록
    "edu-kor-subjedu": _plain, "edu-eng-core": _plain, "edu-phy-basic": _plain, "edu-his-subjedu": _plain, "edu-geo-subjedu": _plain,
    "edu-ed-subjedu": _plain, "edu-math-subjedu": _math_teaching, "comm-core": _plain, "biz-basic": _plain, "vet-main-elective": _since(2020, _plain),
    "edu-chem-subjedu": _science_teaching("화학교육론"), "edu-phy-subjedu": _science_teaching("물리교육론"),
    "edu-his-period": _must("시대사", ("한국현대사, 동아시아근현대사, 20세기현대사", ["712.317", "M1858.001400", "712.332A"])),
    "edu-his-topical": _must("분류사 및 특수사", ("한국문화사, 한국사회경제사", ["700.322A", "712.316"])),
    "ah-deep": _asia_deep, "bse-track": _bse_track, "ems-intro": _all, "ems-thesis": _all, "forestenv-intro": _all, "vewd-thesis": _all, "ab-thesis": _ab_thesis,
    "edu-pe-theory-a": _plain, "vd-capstone": _pairs, "id-capstone": _pairs, "cse-naegyu": _cse_rules,
    "ece-sel": _since(2020, _must("지정 전공선택", ("창의공학설계", ["400.018"]))),
    ("p-923b6f9e", "korean-req-elective"): _korean_elective, ("p-13df6045", "korean-req-elective"): _korean_analysis,
    # 전공 학점 합
    "cse-parallel": _since(2020, _partner(45, 48, lambda y: 48)), "ece-parallel": _since(2020, _partner(45, 48, _ece_designed)),
    "me-major-total-parallel": _since(2020, _partner(45, 48, lambda y: 48)), "mse-major-total-parallel": _since(2020, _partner(48, 54, lambda y: 54)),
    "ie-parallel": _since(2020, _partner(49, 59, lambda y: 59, note=True)),
    "psir-ps-single": _elective(51), "psir-ir-single": _elective(51), "phys-elective": _since(2025, _phys_elective),
    "pharm-major-elective": _pharm_elective, "bse-major-total": _major_total, "bse-multi": _major_total,
    # 외국어 진행 강좌
    "ece-edu": _life_and_english("대학영어", "고급영어"), "nuc-edu": _life_and_english("대학영어"), "naoe-edu": _english_and_life,
    "fn-english": _fn_english, "biz-english-courses": _biz_english,
}


# 조사할 때 '부분'이나 '충돌'이던 줄 가운데 학교 이수규정(졸업이수규정 2026~2020학년도)으로 정해진 것. 쪽지는 그대로 두고 '확인'으로 센다:
# 컴퓨터공학부 2025학번부터 '45학점 이상(복수, 연합), 48학점 이상(부, 연계)', 전기·정보공학부 2021학번부터는 학생설계전공만 자료끼리 다르다(_ece_designed)
SETTLED = {"cse-parallel", "ece-parallel"}


def _ai_choice(prog: dict) -> int:
    """연합전공 인공지능 전공선택필수: 영역마다 따로 적힌 네 줄 → 네 영역 가운데 둘 이상, 6학점"""
    names = {"ai-sel-linalg": "선형대수", "ai-sel-ml": "기계학습", "ai-sel-ai": "인공지능", "ai-sel-dl": "딥러닝의 기초"}
    n = 0
    for v in prog.get("versions") or []:
        rows = [r for r in v.get("requirements") or [] if r["id"] in names and r["status"] == "확인"]
        if len(rows) != len(names):
            continue
        new = lists._replace(rows[0], [_groups([_group(names[r["id"]], copy.deepcopy(r["courses"])) for r in rows], "전공선택필수", count=2, credits=6, min_groups=2)], "shape")[0]
        new.update({"id": "ai-sel", "text": "전공선택필수 6학점 이상: 4개 영역(선형대수, 기계학습, 인공지능, 딥러닝의 기초) 중 2개 영역 이상",
                    "src": list(dict.fromkeys(s for r in rows for s in r.get("src") or []))})
        v["requirements"] = [new if r is rows[0] else r for r in v["requirements"] if r is rows[0] or r not in rows]
        n += len(rows)
    return n


def reshape(prog: dict) -> int:
    """과정 하나의 판마다 SHAPES 에 적힌 줄을 세는 꼴로. 바꾼 줄 수. 바꾼 줄에는 auto 'shape' 를 달아 글로 가르는 규칙이 다시 보지 않게 한다"""
    n = _ai_choice(prog)
    for v in prog.get("versions") or []:
        out, at = [], {r["id"]: r for r in v.get("requirements") or []}
        for r in v.get("requirements") or []:
            teach = r["id"].endswith(TEACHING)
            if teach:
                r["credit"] = "general"  # 교직 과목은 전공 학점이 아니다(상태와 상관없이: 전공 과목은 요건 줄의 목록으로도 알아본다)
            shape = SHAPES.get((prog["id"], r["id"])) or SHAPES.get(r["id"]) or (_teaching if teach else _writing if r.get("type") == "ge" else None)
            ctx = {"years": r.get("entry_years") or v["entry_years"], "ge_total": (v.get("credits") or {}).get("ge"), "rows": at}
            status = "확인" if r["id"] in SETTLED else r.get("status")
            work = {**r, "courses": _unique(r.get("courses") or []), "status": status}
            specs = shape(work, ctx) if shape and status == "확인" and r.get("type") != "rule" and not r.get("auto") else None
            if not specs:
                out.append(r)
                continue
            opened = [s.pop("_open", False) for s in specs]  # 나눠도 학생이 확인해야 하는 몫(생명존중 교육)
            rows = lists._replace(work, copy.deepcopy(specs), "shape")
            for i, x in enumerate(rows):
                if i:
                    x.pop("note", None)  # 쪽지는 첫 줄에 한 번만
                if x.get("name") is None:
                    x.pop("name", None)
                    if not i and r.get("name"):
                        x["name"] = r["name"]
                if not lists.countable(x) and not opened[i]:
                    raise ValueError(f"{prog['id']} {x['id']}: 앱이 셀 수 없는 꼴")
            out += rows
            n += 1
        # 교육학개론은 교직이론 목록에도 있다: 한 과목짜리 줄을 앞에(로드맵이 먼저 놓고 교직이론이 그 과목을 다시 쓴다)
        intro = next((i for i, r in enumerate(out) if r["id"].endswith("-teach-intro")), None)
        theory = next((i for i, r in enumerate(out) if r["id"].endswith("-teach-theory")), None)
        if intro is not None and theory is not None and theory < intro:
            out.insert(theory, out.pop(intro))
        v["requirements"] = out
    return n
