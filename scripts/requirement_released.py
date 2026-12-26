"""이미 나간 앱이 지금 요건 자료를 잘못 읽지 않게, 웹으로 옮길 때만 바꿔 적는다(update244). export_web 이 부른다.

스토어 앱은 요건 자료를 웹에서 새로 받고(app/src/native.js fetchData) 계산은 앱에 든 코드로 한다. 그래서 새 코드라야 맞게 읽는 자료를 웹에 올리면 나간 앱이 틀린 말을 한다.
나간 코드가 모르는 것: 여러 학기 수강하는 과목(times), 한도를 두고 인정하는 다른 학과 과목(accept), 주전공에서만 전공인 번호(accept_roles), 조건에 따라 수강하지 않아도 되는 과목(spare). 1.0.3 은 전공으로 인정하는 번호(accept_prefixes)도 모른다.
그 줄을 1.0.4 의 자료가 하던 대로 되돌려 적고, 바꾼 칸의 지금 값은 줄의 latest 에 넣는다. 새 코드는 판을 고를 때 latest 를 덮어 읽으니(web/js/requirements.js perSemester) 레포의 자료와 똑같다.
'학과 졸업요건' 버튼이 여는 쪽도 여기서 옛 코드에게 알려 준다(with_page, update253).
1.0.5 와 1.0.6 이 틀리게 읽는 줄(outside, update263)의 지금 값은 latest 가 아니라 from107 에 넣는다: 그 둘은 latest 를 이미 읽는다.
1.0.4 까지의 앱을 쓰는 사람이 없어지면 latest 를, 1.0.6 까지의 앱을 쓰는 사람이 없어지면 from107 과 이 파일, export_web 이 부르는 줄을 지운다(requirements.js 의 current 도). 표준 라이브러리만 쓴다.
"""

from __future__ import annotations

from requirements_lists import MUSIC

# 옛 코드가 모든 과정의 전공 학점 합을 틀리게 계산하는 단과대학: 음악대학은 여러 학기 수강하는 과목 때문에, 미술대학은 주전공에서만 전공인 다른 학과의 미술대학 과목 때문에
COLLEGES = (MUSIC, "미술대학")
# 그 밖의 과정에서 1.0.4 의 자료가 계산하지 않던 합: 과정 → "줄 줄:학번 줄:첫 학번-끝 학번". 옛 코드는 인정 과목이나 둘째 학기부터를 빠뜨려 모자라다고 하거나, 전공이 아닌 과목까지 넣어 너무 일찍
# 채웠다고 한다. 1.0.4 가 이미 계산하던 합(심리학과 2024학번까지)은 같은 까닭이 있어도 그대로 둔다
TOTALS = {
    "p-03aa5ef6": "major-total:2025-2026",  # 심리학과
    "p-0ec7f3f7": "major-total double-total minor-total",  # 미술사학전공
    "p-1bcbd6fe": "major-total asia-double-total asia-minor",  # 서아시아언어문명전공
    "p-1d91d72d": "major-total",  # 불어불문학과
    "p-21e29be7": "ai-total",  # 인공지능
    "p-26c40934": "econ-double-total econ-minor-total",  # 경제학부
    "p-2d920bdb": "major-total",  # 불어교육과
    "p-35c6807d": "major-total:2023 major-total:2025-2026",  # 체육교육과
    "p-3f49cad7": "major-total double-total minor-total",  # 서양사학과
    "p-45680310": "js-total",  # 일본학
    "p-499f3ab6": "ma-total",  # 영상매체예술
    "p-4d92ea73": "aisc-total",  # 인공지능반도체공학
    "p-58032f4f": "major-total:2025-2026 double-total:2025-2026",  # 인류학과
    "p-73756aa5": "major-total asia-double-total asia-minor",  # 동남아시아언어문명전공
    "p-85768b17": "isc-total",  # 정보문화학
    "p-89f20073": "major-total double-total minor-total",  # 동양사학과
    "p-8af8eacd": "major-total",  # 인도언어문명전공
    "p-b13fbed6": "major-total minor-total",  # 사회학과
    "p-b148f5f4": "major-total:2025-2026",  # 사회복지학과
    "p-c91f696e": "naoe-parallel:2020-2024",  # 조선해양공학과
    "p-d3470527": "comm-own-dept-2016",  # 언론정보학과
    "p-d65d42a1": "major-total:2019",  # 응용생물학전공
    "p-db3fc74e": "major-total double-total minor-total",  # 고고학전공
    "p-ee20a5ca": "major-total:2022-2025",  # 환경재료과학전공
    "p-ef30f28f": "major-total asia-double-total asia-minor",  # 일본언어문명전공
    "p-ff570a3c": "major-total:2019-2022 double-total",  # 응용생명화학전공
}
# 1.0.4 의 자료에는 줄의 목록에 있던 인정 과목(update238 이 규칙으로 옮겼다): 과정 → 줄. 목록에 있어야 옛 코드가 전공으로 센다
LISTED = {
    "p-26c40934": "econ-recog", "p-b13fbed6": "socio-recog", "p-d3470527": "comm-elective",
    **{pid: "asia-elective-credit" for pid in ("p-1bcbd6fe", "p-73756aa5", "p-8af8eacd", "p-ef30f28f")},
}


def totals(pid: str) -> list[tuple[str, int, int]]:
    """TOTALS 의 한 과정 → [(줄, 첫 학번, 끝 학번)]"""
    out = []
    for one in TOTALS.get(pid, "").split():
        rid, _, years = one.partition(":")
        first, _, last = years.partition("-")
        out.append((rid, int(first or 0), int(last or first or 9999)))
    return out


def spared(r: dict) -> bool:
    """과목을 하나도 수강하지 않고도 채울 수 있는 줄인가(졸업논문 과목 대신 실적심사). 옛 코드는 과목이 남았다고 하니 과목 수를 빼서 전처럼 '확인 필요'로 보이게 한다(update249)"""
    codes, courses = (r.get("spare") or {}).get("codes") or [], r.get("courses") or []
    return bool(courses) and all(c["code"] in codes for c in courses)


def outside(r: dict) -> bool:
    """다른 단과대학에서 온 복수전공생에게만 걸리는 줄인가(update263, requirement_chosen). 옛 코드는 주전공의 단과대학을 보지 않아 같은 단과대학 학생에게도 보이고, 로드맵에서는 주전공의 같은
    요건과 자리를 나눠 쓰지 못한다: 외국어 진행 강좌 3과목이 더 있어야 한다며 다 채우지 못한다고 했다(360가지 중 93가지). 그래서 옛 앱에는 글만 보이고 학생이 직접 표시한다.
    1.0.5 와 1.0.6 은 latest 를 읽으니 지금 값은 1.0.7 부터의 코드만 읽는 from107 에 둔다"""
    return r.get("college") not in (None, "in")


def with_page(prog: dict) -> dict:
    """옛 코드는 출처 가운데 제목에 졸업, 내규, 이수규정, 요건이 든 첫 문서를 연다. 과정마다 고른 쪽(dept_pages.py)을 그 제목으로 맨 앞에 넣는다. 가리키는 줄이 없어서 출처 글에는 나오지 않는다"""
    return {**prog, "sources": {"page": {"title": "학과 졸업요건", "url": prog["page"]}, **prog["sources"]}} if prog.get("page") else prog


def for_old_apps(prog: dict) -> dict:
    """웹으로 옮길 과정. 합은 옛 앱에서 학생이 '이 요건을 채웠어요'로 표시하는 줄이 되고, 과목 목록이 있는 합(연합전공)은 '확인 필요'가 된다"""
    prog, hidden, all_ = with_page(prog), totals(prog["id"]), prog.get("college") in COLLEGES

    def row(r: dict, lo: int, hi: int) -> dict:
        if spared(r):
            return {**r, "min_count": None, "latest": {"min_count": r["min_count"]}}
        if outside(r):
            return {**{k: x for k, x in r.items() if k not in ("extra", "foreign")}, "courses": [], "min_count": None, "from107": {k: r[k] for k in ("courses", "min_count", "extra", "foreign") if k in r}}
        if r.get("accept") and r["id"] == LISTED.get(prog["id"]):
            listed = [c for p in r["accept"]["parts"] for c in p.get("courses") or []]
            return {**r, "courses": [*(r.get("courses") or []), *listed], "latest": {"courses": r.get("courses") or []}}
        if (r.get("sum") or {}).get("of") != "major" or not (all_ or any(r["id"] == rid and a <= lo and hi <= b for rid, a, b in hidden)):
            return r
        if r.get("courses"):
            return {**r, "status": "부분", "latest": {"status": r["status"]}}
        return {**{k: x for k, x in r.items() if k != "sum"}, "latest": {"sum": r["sum"]}}

    if not (hidden or all_ or prog["id"] in LISTED or any(spared(r) or outside(r) for v in prog["versions"] for r in v["requirements"])):
        return prog
    return {**prog, "versions": [{**v, "requirements": [row(r, *v["entry_years"]) for r in v["requirements"]]} for v in prog["versions"]]}
