"""2027년 1학기부터 이론과 연습(실험)이 한 과목으로 합쳐진 교양 28개(update254). 표준 라이브러리만 쓴다.

2027학번은 합친 과목을 듣는다(재료공학부 공지 2026-07-02 의 '2027학년도 시행 공통교육과정 편성 승인내역 총괄표', 학부대학의 2027학년도 신입생 특별시험 안내).
2026학번까지는 옛 과목을 듣는 것이 원칙이고, 합친 과목도 인정하는지는 학과마다 다르다. 엔진은 합친 과목을 이론과 실험을 하나씩 들은 것으로 보고 다시 계산해서(requirements.js inHalves),
인정한다고 밝힌 학과의 줄(ACCEPT)은 채운 것으로, 나머지 줄은 '확인 필요'로 둔다.
그해 대학별 이수규정은 1월 하순에 나오니, 그 전에는 가장 새 판의 옛 과목만 합친 과목으로 바꿔 새 학번에게 보인다(next_entry.py). 조사: 공유 폴더 `졸업_요건/학과_개편_2027학번.md` 4절.

가져올 때(requirements_import.py)는 accept 로 ACCEPT 의 줄에 표시와 글을 더한다. 나머지는 export_web.py 가 웹으로 옮길 때 부른다. 새 학번이 볼 자료에만 쓰고, 옛 학번이 보는 줄은 그대로 둔다:
  row     요건 줄 하나: 이론은 합친 과목으로, 연습과 실험은 빼고, 과목 수를 맞추고, 글은 merged_texts.json 의 것으로
  offers  새 번호의 열린 학기: 새 과목이 열린 학기의 편람이 아직 없으면 옛 이론 과목의 것
  tracks  권장 학기와 선이수에 새 번호
  areas   교양 영역의 과목 표: 옛 번호는 until, 새 번호는 since(학번. requirements.js 의 evaluateProgram 이 그 학번 것만 본다)와 of(옛 이론과 실험)
"""

from __future__ import annotations

import json
from pathlib import Path

FROM = 2027  # 이 학번부터 합친 과목을 듣고, 이해 1학기부터 열린다
# 새 번호 | 새 이름 | 학점 | 이론 | 연습이나 실험
TABLE = """
F31.116 | 수학 및 연습 1 | 3 | F31.104 | F31.104L
F31.117 | 수학 및 연습 2 | 3 | F31.105 | F31.105L
F31.118 | 고급수학 및 연습 1 | 3 | F31.106 | F31.106L
F31.119 | 고급수학 및 연습 2 | 3 | F31.107 | F31.107L
F31.120 | 미적분학 및 연습 1 | 4 | F31.109 | F31.109L
F31.121 | 미적분학 및 연습 2 | 4 | F31.110 | F31.110L
F32.105 | 통계학 및 실험 | 4 | F32.102 | F32.102L
F32.106 | 생명과학을 위한 통계학 및 실험 | 4 | F32.103 | F32.103L
F33.115 | 물리의 기본 및 실험 1 | 4 | F33.103 | F33.106L
F33.116 | 물리의 기본 및 실험 2 | 4 | F33.104 | F33.107L
F33.117 | 물리학 및 실험 | 4 | F33.105 | F33.105L
F33.118 | 물리학 및 실험 1 | 4 | F33.106 | F33.106L
F33.119 | 물리학 및 실험 2 | 4 | F33.107 | F33.107L
F33.120 | 고급물리학 및 실험 1 | 4 | F33.108 | F33.106L
F33.121 | 고급물리학 및 실험 2 | 4 | F33.109 | F33.107L
F33.122 | 천문학 및 실험 1 | 4 | F33.113 | F33.113L
F33.123 | 천문학 및 실험 2 | 4 | F33.114 | F33.114L
F34.108 | 화학 및 실험 | 4 | F34.103 | F34.103L
F34.109 | 고급화학 및 실험 | 4 | F34.106 | F34.103L
F34.110 | 화학 및 실험 1 | 4 | F34.104 | F34.104L
F34.111 | 화학 및 실험 2 | 4 | F34.105 | F34.105L
F35.107 | 생물학 및 실험 | 4 | F35.103 | F35.103L
F35.108 | 생물학 및 실험 1 | 4 | F35.104 | F35.104L
F35.109 | 생물학 및 실험 2 | 4 | F35.105 | F35.105L
F36.106 | 대기과학 및 실험 | 4 | F36.101 | F36.101L
F36.107 | 지구시스템과학 및 실험 | 4 | F36.103 | F36.103L
F36.108 | 지구환경과학 및 실험 | 4 | F36.104 | F36.104L
F36.109 | 해양학 및 실험 | 4 | F36.105 | F36.105L
"""
MERGED = [(code, name, int(credits), theory, lab) for code, name, credits, theory, lab in ([x.strip() for x in line.split("|")] for line in TABLE.strip().splitlines())]
THEORY = {theory: {"code": code, "name": name, "credits": credits} for code, name, credits, theory, _ in MERGED}  # 이론의 옛 번호 → 합친 과목
LABS = {lab for *_, lab in MERGED}
TEXTS = {x["old"]: x["new"] for x in json.loads((Path(__file__).resolve().parent / "merged_texts.json").read_text(encoding="utf-8"))}


# 합친 과목도 인정한다고 밝힌 학과의 2026학번까지의 줄: 과정 → 학번, 줄마다 글 끝에 붙일 말, 출처. both: 이론과 연습(실험)을 하나도 수강하지 않은 학생에게만 인정한다
ACCEPT = {
    "p-463194e6": {"years": (2019, 2026), "rows": {
        "mse-ge-math": ". 이론과 연습을 하나도 수강하지 않았으면 2027년 1학기부터 열리는 합친 과목(수학 및 연습 1 등)도 인정",
        "mse-ge-science": ". 이론과 실험을 하나도 수강하지 않았으면 2027년 1학기부터 열리는 합친 과목(물리학 및 실험 1 등)도 인정"}, "both": True,
        "source": {"title": "재료공학부, 2027학년도 공통교양(수학, 통계학, 물리, 화학, 생물학) 교과목 개설 형태 변경 안내(이론과 연습(실험) 과목 통합 운영)",
                   "url": "https://mse.snu.ac.kr/2027%ED%95%99%EB%85%84%EB%8F%84-%EA%B3%B5%ED%86%B5%EA%B5%90%EC%96%91%EC%88%98%ED%95%99-%ED%86%B5%EA%B3%84%ED%95%99-%EB%AC%BC%EB%A6%AC-%ED%99%94%ED%95%99-%EC%83%9D%EB%AC%BC%ED%95%99-%EA%B5%90/",
                   "locator": "공지 본문(2026-07-02)", "accessed": "2026-12-25"}},
    "p-79fbff13": {"years": (2025, 2026), "rows": {
        "vetpre-ge-science": ". 2027년 1학기부터 열리는 합친 과목(물리학 및 실험, 화학 및 실험, 고급화학 및 실험)도 인정"},
        "source": {"title": "수의과대학, 수의예과 공통교육과정 이수기준 정정 안내(2025, 2026학번)", "url": "https://vet.snu.ac.kr/33385", "locator": "공지 본문(2026-08-18)", "accessed": "2026-12-26"}},
}


# ---------------------------------------------------------------- 요건 줄

def accept(prog: dict) -> int:
    """ACCEPT 의 줄에 표시(joined)와 글, 출처를 더한다. 화면 글이 다 정해진 뒤에 부른다(여러 학과가 같은 글을 쓴다). 더한 줄 수.
    졸업 학점으로도 인정하지 않는 이론(전기·정보공학부의 물리학)은 합친 과목도 인정하지 않는다"""
    for v in prog["versions"]:
        for r in v["requirements"]:
            for c in (r.get("uncounted") or {}).get("courses") or []:
                new = [THEORY[x]["code"] for x in [c["code"], *(c.get("alt_codes") or [])] if x in THEORY]
                if new:
                    c["alt_codes"] = [*(c.get("alt_codes") or []), *new]
    a, n = ACCEPT.get(prog["id"]), 0
    if not a:
        return 0
    s = a["source"]
    key = next((k for k, x in prog["sources"].items() if (x["title"], x.get("locator")) == (s["title"], s["locator"])), f"s{max(int(k[1:]) for k in prog['sources']) + 1}")
    for v in prog["versions"]:
        for r in v["requirements"]:
            if r["id"] in a["rows"] and a["years"][0] <= v["entry_years"][0] and v["entry_years"][1] <= a["years"][1]:
                r.update(text=r["text"] + a["rows"][r["id"]], src=[*r["src"], key], joined="both" if a.get("both") else True)
                n += 1
    assert n, prog["id"]
    prog["sources"][key] = dict(s)
    return n


def own(r: dict) -> dict:
    """accept 가 더하기 전의 줄(출처는 그대로)"""
    if not r.get("joined"):
        return r
    end = next(rows[r["id"]] for rows in (a["rows"] for a in ACCEPT.values()) if r["id"] in rows)
    assert r["text"].endswith(end), r["id"]
    return {**{k: x for k, x in r.items() if k != "joined"}, "text": r["text"][:-len(end)]}


def course(c: dict) -> dict | None:
    """이론이면 합친 과목, 연습이나 실험이면 None, 나머지는 그대로. 번호가 2024학번까지의 것이면 alt_codes 로 찾는다"""
    codes = [c["code"], *(c.get("alt_codes") or [])]
    for code in codes:
        if code in THEORY:
            return {**THEORY[code], **({"catalog_class": c["catalog_class"]} if c.get("catalog_class") else {})}
    return None if any(code in LABS for code in codes) else c


def _courses(old: list[dict]) -> list[dict]:
    return [new for new in map(course, old) if new]


def _count(n: int | None, credits: float | None, old: list[dict], new: list[dict]) -> int | None:
    """줄이나 묶음의 과목 수. 다 들어야 하는 목록이면 새 목록의 수, 이론과 실험을 한 과목씩 센 것(한 과목이 평균 3학점이 안 된다)이면 반, 나머지(이론만 셌다)는 그대로"""
    if n is None or len(new) == len(old):
        return n
    if n == len(old):
        return len(new)
    return n // 2 if credits and credits / n < 3 else n


def _path(p: dict) -> dict:
    """묶음을 통째로 고르는 줄의 갈래(extra.paths): 과목 이름을 이은 갈래 이름도 새 이름으로"""
    old = p.get("courses") or []
    new = _courses(old)
    if new == old:
        return p
    joined = " + ".join(c["name"] for c in old)
    out = {**p, "courses": new, "name": " + ".join(c["name"] for c in new) if p.get("name") == joined else TEXTS.get(p.get("name"), p.get("name"))}
    if "codes" in p:
        out["codes"] = [c["code"] for c in new]
    return out


def _group(g: dict) -> dict | None:
    """분야(extra.groups). 실험만 든 분야는 합친 과목에 들어갔으니 없어진다"""
    old = g.get("courses")
    if not old:
        return g
    new = _courses(old)
    if new == old:
        return g
    if not new:
        return None
    n = _count(g.get("min_count"), g.get("min_credits"), old, new)
    return {**g, "courses": new, **({"min_count": n} if n is not None else {}), **({"name": TEXTS[g["name"]]} if g.get("name") in TEXTS else {})}


def row(r: dict) -> dict:
    """합친 과목으로 바꾼 줄(합쳐진 과목이 없으면 그 줄 그대로)"""
    r = own(r)
    out = dict(r)
    if r.get("text") in TEXTS:
        out["text"] = TEXTS[r["text"]]
    old = r.get("courses") or []
    new = _courses(old)
    if new != old:
        out["courses"] = new
        if r.get("min_count") is not None:
            out["min_count"] = _count(r["min_count"], r.get("min_credits"), old, new)
    if (r.get("uncounted") or {}).get("courses"):
        out["uncounted"] = {**r["uncounted"], "courses": _courses(r["uncounted"]["courses"])}
    extra = r.get("extra") or {}
    if extra.get("paths"):
        out["extra"] = {**extra, "paths": [_path(p) for p in extra["paths"]]}
    elif extra.get("groups"):
        groups = [g for g in map(_group, extra["groups"]) if g]
        if groups != extra["groups"]:
            out["extra"] = {**extra, "groups": groups}
            if r.get("min_count") is not None and r["min_count"] == sum(g.get("min_count") or 0 for g in extra["groups"]):
                out["min_count"] = sum(g.get("min_count") or 0 for g in groups)
    return out


# ---------------------------------------------------------------- 로드맵과 영역 표

def offers(data: dict) -> dict:
    """offers.json 에 새 번호를 더한다. 새 과목이 열린 학기의 편람이 아직 없는 학기(1, 2, 여름, 겨울)는 옛 이론 과목이 열리던 학기로 본다"""
    seen = {t[5:] for t in data["terms"] if int(t[:4]) >= FROM}
    at = {"1": 1, "2": 2, "S": 4, "W": 5}
    courses = dict(data["courses"])
    for code, _, _, theory, _ in MERGED:
        old, own = courses.get(theory), courses.get(code)
        if not old:
            continue
        none = "0" * len(old[1])
        full = lambda x: [*x, none, none][:6]  # noqa: E731  여름과 겨울 칸은 열린 적이 없으면 빠져 있다
        a, b = full(old), full(own) if own else [old[0], none, none, old[3], none, none]
        for term, i in at.items():
            if term not in seen:
                b[i] = a[i]
        courses[code] = b if b[4] != none or b[5] != none else b[:4]
    return {**data, "courses": courses}


def _to(rows: list[dict]) -> dict[str, dict]:
    """옛 번호(교과과정 해설의 2024 번호 포함) → 합친 과목. rows: course_map.json 의 대응표"""
    out = dict(THEORY)
    for r in rows:
        for y in ("2025", "2026"):
            if (r.get(y) or {}).get("code") in THEORY:
                out[r["2024"]["code"]] = THEORY[r[y]["code"]]
    return out


def tracks(data: dict, rows: list[dict]) -> dict:
    """tracks.json 의 권장 학기와 선이수에 새 번호. 옛 번호의 선이수는 옛 학번에만, 새 번호의 것은 새 학번에만(entry_max, entry_min)"""
    to, rank = _to(rows), {"required": 0, "order": 1, "recommended": 2}

    def terms(table: dict) -> dict:
        return {**table, **{to[code]["code"]: at for code, at in table.items() if code in to}}

    def links(before: list[dict]) -> list[dict]:
        """이론과 실험이 같이 걸린 선이수는 합친 과목 한 번으로, 더 센 쪽으로"""
        mine = {to[x["code"]]["code"] for x in before if x["code"] in to}
        out: list[dict] = []
        for x in before:
            code = x["code"]
            if code not in to and code not in LABS:
                out.append(x)
                continue
            out.append({**x, "entry_max": FROM - 1})
            # 실험은 함께 걸린 이론의 과목으로, 이론이 없으면 번호가 같은 이론의 과목으로
            new = to[code]["code"] if code in to else next((c for c, _, _, _, lab in MERGED if lab == code and c in mine), THEORY.get(code[:-1], {}).get("code"))
            have = next((y for y in out if y["code"] == new), None)
            if have is None:
                out.append({**x, "code": new, "entry_min": FROM})
            elif rank[x["kind"]] < rank[have["kind"]]:
                have["kind"] = x["kind"]
        return out

    def book(table: dict) -> dict:
        out = {}
        for code, before in table.items():
            out[code] = before if code in to or code in LABS else links(before)
            if code in to:  # 합친 과목 사이의 차례: 수학 및 연습 2 는 수학 및 연습 1 뒤
                out[to[code]["code"]] = [{k: v for k, v in x.items() if k != "entry_min"} if x.get("entry_min") == FROM else x for x in links(before) if x.get("entry_max") != FROM - 1]
        return out

    return {**data, "programs": {pid: terms(t) for pid, t in data["programs"].items()},
            "more": [{**m, "programs": {pid: terms(t) for pid, t in m["programs"].items()}} for m in data.get("more") or []],
            "prereqs": [{**p, **({"programs": {pid: book(t) for pid, t in p["programs"].items()}} if p.get("programs") else {}),
                         **({"links": book(p["links"])} if p.get("links") else {})} for p in data.get("prereqs") or []]}


def areas(data: dict) -> dict:
    """ge_areas.json: 옛 과목은 until(마지막 학번), 합친 과목은 since(첫 학번)와 of([옛 이론, 옛 연습이나 실험]). 차례는 이름순 그대로(same_courses.grow_areas)"""
    gone, out = set(THEORY) | LABS, {}
    for area, a in data["areas"].items():
        new = [{"code": code, "name": name, "credits": credits, "since": FROM, "of": [theory, lab]} for code, name, credits, theory, lab in MERGED if code.startswith(area)]
        have = {c["code"] for c in new}
        old = [{**c, "until": FROM - 1} if c["code"] in gone else c for c in a["courses"] if c["code"] not in have]
        out[area] = {**a, "courses": sorted([*old, *new], key=lambda c: (c["name"], c["code"]))} if new else a
    return {**data, "areas": out}
