"""영어 이수 규정으로 외국어·영어 줄 맞추기(update162, 사용자 12/1 '그 영어 수강 규정도 다시 조사해봐. 텝스 점수에 따라 들을 수 있는 과목 자체가
차이날 거야. 단순히 1과목 들으면 되는 게 아니고').

학교 기준(2026학년도 1학기 기초교양 수강편람 105~109쪽, 2026학년도 시행 공통교육과정 대학별 이수규정. 공유 폴더 졸업_요건/영어_이수_기준.md):
  · 들을 단계: 입학 때 TEPS 로 기초영어 → 대학영어 1 → 대학영어 2(글쓰기·말하기) → 고급영어(7과목). 자기 점수보다 낮은 단계는 수강부적격(성적이 안 나온다).
    앱(web/js/requirements.js tepsBand·ENGLISH_COURSES)이 구간과 단계를 센다. 이 스크립트는 자료에 '몇 과목이 필요한가'와 영어 분야 표시(english)만 적는다.
  · 몇 과목(english_rule): 그 외 대학 New TEPS 525(TEPS 900) 이하 1과목·526 이상 면제, 생활과학대 2025학번까지·사회과학대 2022학번까지 452(800) 이하 1과목,
    인문대 늘 1과목·452 이하 2과목(면제 없음. 영어 줄은 requirements_lists 의 인문대 공통 줄), 수의대 늘 1과목·453(801) 이상이면 '고급영어: 발표'.
  · 기초영어(F21.100, 옛 L0441.000400)는 공통교육 학점이지만 외국어 영역 학점·영어 요건에는 안 든다(줄의 not_counted).
조사 글이 TEPS 를 빠뜨렸거나(약학·의예·치의예·사회과학대 2025~, 스마트시스템과학과, 치의예 2019~2020) 다르게 적은 줄(생활과학대 '충돌',
사범대 영어 목록 줄, 수의예 외국어 1과목)도 이 기준으로 맞춘다. requirements_import.py 가 과정 파일을 쓰기 전에 부르고,
지금 자료에는 `python scripts/english_rules.py` 로 바로 쓴다(여러 번 돌려도 같다). 표준 라이브러리만.
"""

from __future__ import annotations

import argparse
import copy
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from requirement_rules import add_source  # noqa: E402
from requirements_lists import OLD_ENGLISH, area_group  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
PROGRAMS = ROOT / "data" / "requirements" / "programs"

GUIDE = {"title": "2026학년도 1학기 기초교양 수강편람",
         "url": "https://snuc.snu.ac.kr/wp-content/uploads/sites/305/2026/01/★2026학년도-1학기-기초교양-수강편람배포4_20260123.pdf",
         "locator": "TEPS 성적에 따른 영어 교과목 수강 기준(105~107쪽)", "accessed": "2026-12-01"}
RULEBOOK = {"title": "2026학년도 시행 공통교육과정 대학별 이수규정",
            "url": "https://snuc.snu.ac.kr/wp-content/uploads/sites/305/2026/01/2026학년도-시행-공통교육과정-대학별-이수규정.pdf",
            "locator": "단과대학별 교양 이수표 외국어 칸·비고", "accessed": "2026-12-01"}

BASIC = {"new": {"code": "F21.100", "name": "기초영어", "credits": 2, "alt_codes": ["L0441.000400"]},
         "old": {"code": "L0441.000400", "name": "기초영어", "credits": 2, "alt_codes": ["F21.100"]}}
PRESENTATION = {"new": {"code": "F21.303", "name": "고급영어: 발표", "credits": 3, "alt_codes": ["L0441.001400"]},
                "old": {"code": "L0441.001400", "name": "고급영어: 발표", "credits": 3, "alt_codes": ["F21.303"]}}
COND = {525: "입학 때 TEPS 900점(New TEPS 525점) 이하였다면 영어 1과목이 더 필요해요.",
        452: "입학 때 TEPS 800점(New TEPS 452점) 이하였다면 영어 1과목이 더 필요해요."}
COND_TWO = "입학 때 TEPS 800점(New TEPS 452점) 이하였다면 영어 2과목이 필요해요."
COND_PRESENTATION = "입학 때 TEPS 801점(New TEPS 453점) 이상이었다면 '고급영어: 발표'를 수강해야 해요."  # 라이팅 12/1(낱말 표 '들은 → 수강한')
FOREIGN_PREFIXES = {"F21.", "032.", "L0441."}

HUMAN_ECOLOGY = ("2026학년도 1학기 기초교양 수강편람 105쪽 표가 생활과학대 2024~2025학번은 New TEPS 452 이하, 2026학번부터 525 이하로 나눈다"
                 "(2026학년도 이수규정 책자의 '2025학년도 입학생부터 적용'은 표 전체에 붙은 각주). 2025 길잡이·2025 이수규정과 같게 452 로 확인(update162).")
EDUCATION = "외국어 2과목은 영어가 아닌 외국어로도 채운다. 영어 목록(courses)은 extra_research 로 옮기고 외국어 2과목 + 조건부 영어로 센다(update162)."


def english_rule(college: str, unit: str | None, year: int) -> dict:
    """단과대학·학번 → {'always': 늘 필요한 영어 과목 수, 'more': (TEPS 로 필요해지는 과목 수, New TEPS 위 끝) | None, 'presentation': New TEPS 아래 끝 | None}
    (2026학년도 1학기 기초교양 수강편람 105~106쪽 표. 원자핵공학과 2014~2017학번 '2과목 필수'는 자료가 2019학번부터라 없다)"""
    if college == "인문대학":
        return {"always": 1, "more": (2, 452), "presentation": None}
    if college == "수의과대학":
        return {"always": 1, "more": None, "presentation": 453}
    if (college == "생활과학대학" and year <= 2025) or (college == "사회과학대학" and year <= 2022):
        return {"always": 0, "more": (1, 452), "presentation": None}
    return {"always": 0, "more": (1, 525), "presentation": None}


def spans(college: str, unit: str | None, lo: int, hi: int) -> list[tuple[int, int, dict]]:
    """학번 범위를 규정이 같은 토막으로: [(처음, 끝, 규정)]"""
    out: list[tuple[int, int, dict]] = []
    for y in range(lo, hi + 1):
        rule = english_rule(college, unit, y)
        if out and out[-1][2] == rule:
            out[-1] = (out[-1][0], y, rule)
        else:
            out.append((y, y, rule))
    return out


def is_english(g: dict) -> bool:
    """영어 분야: 이름이 '영어…'·'고급영어: 발표'이거나 TEPS 조건이 붙은 것"""
    name = str(g.get("name") or "")
    return name.startswith("영어") or name == "고급영어: 발표" or "TEPS" in str(g.get("cond") or "")


def is_foreign(g: dict) -> bool:
    return g.get("name") == "외국어" and bool(FOREIGN_PREFIXES & set(g.get("prefixes") or []))


def foreign_group(r: dict) -> dict | None:
    return next((g for g in (r.get("extra") or {}).get("groups") or [] if is_foreign(g)), None)


def english_groups(rule: dict, cur: str) -> list[dict]:
    """외국어 줄의 영어 분야: 늘 필요한 것(외국어 분야와 겹쳐 세는 덧붙은 조건) · TEPS 로 필요해지는 것(cond + teps_max) · 발표(cond + teps_min)"""
    where = {"prefixes": ["F21."]} if cur == "new" else {"codes": list(OLD_ENGLISH)}
    out = []
    if rule["always"]:
        out.append({"name": "영어", **where, "area": True, "min_count": rule["always"], "also": True, "english": True})
    if rule["more"]:
        n, top = rule["more"]
        out.append({"name": "영어" if n == 1 else f"영어 {n}과목", **where, "area": True, "min_count": n,
                    "cond": COND[top] if n == 1 else COND_TWO, "teps_max": top, "english": True})
    if rule["presentation"]:
        out.append({"name": "고급영어: 발표", "courses": [dict(PRESENTATION[cur])], "min_count": 1,
                    "cond": COND_PRESENTATION, "teps_min": rule["presentation"], "english": True})
    return out


def with_basic(extra: dict, cur: str) -> dict:
    """줄의 not_counted 에 기초영어(이미 있으면 그대로). 키 차례는 groups 바로 다음"""
    have = set()
    for c in extra.get("not_counted") or []:
        have |= {c.get("code"), *(c.get("alt_codes") or [])}
    if {"F21.100", "L0441.000400"} & have:
        return extra
    out = {}
    for k, v in extra.items():
        if k != "not_counted":
            out[k] = v
        if k == "groups":
            out["not_counted"] = list(extra.get("not_counted") or []) + [dict(BASIC[cur])]
    return out


def _by_code(g: dict) -> dict:
    """번호로 적힌 분야와 과목으로 채운 분야(scripts/requirements_counts.py one_list)를 같게 본다"""
    return {**{k: v for k, v in g.items() if k != "courses"}, "codes": [c["code"] for c in g["courses"]]} if g.get("courses") else g


def _bare(g: dict) -> dict:
    """비교용 셈 값(표시 english 와 조건 글은 빼고 조건이 있는지만)"""
    return {**{k: v for k, v in _by_code(g).items() if k not in ("english", "cond")}, "cond": bool(g.get("cond"))}


def _cite(prog: dict, r: dict, sources) -> None:
    for s in sources:
        k = add_source(prog, s)
        if k not in r["src"]:
            r["src"].append(k)


def fix_foreign(prog: dict, r: dict, years: tuple[int, int]) -> list[dict]:
    """외국어 줄(외국어 분야 + 영어 분야) → 학번 토막마다 규정대로. 토막이 둘 이상이면 줄을 학번으로 나눈다(entry_years, 앱 rowsForEntry)"""
    college = prog.get("college") or ""
    cur = "new" if "F21." in (foreign_group(r).get("prefixes") or []) else "old"
    parts = spans(college, prog.get("unit"), *years)
    out = []
    for i, (lo, hi, rule) in enumerate(parts):
        row = copy.deepcopy(r)
        e = row["extra"]
        old = [g for g in e["groups"] if is_english(g)]
        new = [next((g for g in old if _by_code(g) == _by_code(x)), x) for x in english_groups(rule, cur)]  # 이미 맞는 분야는 그대로
        groups, put = [], False
        for g in e["groups"]:
            if is_english(g):
                if not put:
                    groups += new
                    put = True
                continue
            if is_foreign(g) and college == "수의과대학":
                g = {**g, "min_count": 2}  # '영어 1개 교과목 및 외국어 1개 교과목'(6학점): 외국어 영역 2과목, 그 가운데 영어 1과목
            groups.append(g)
            if is_foreign(g) and not old and not put:
                groups += new
                put = True
        e["groups"] = groups
        row["extra"] = with_basic(e, cur)
        if college == "수의과대학":
            row["min_count"] = 2
        if [_bare(g) for g in old] != [_bare(g) for g in new]:
            # 학교 수강 기준표(2014학번부터 학번·단과대학별), 2025학번부터는 그 대학 교양 이수표도(생활과학대 2025학번은 책자가 525 라 표만)
            _cite(prog, row, [GUIDE] + ([RULEBOOK] if lo >= 2025 and not (college == "생활과학대학" and hi <= 2025) else []))
        if len(parts) > 1:
            row["id"] = f"{r['id']}-{lo}" if i else r["id"]
            row["entry_years"] = [lo, hi]
        out.append(row)
    return out


def fix_humanities(prog: dict, r: dict) -> list[dict]:
    """인문대 영어 줄(영어 · 영어 2과목): 2019~2024학번도 2025학번과 같은 경계(452 이하 2과목, 기초교양 수강편람 106쪽 2014~2023학번 표)"""
    row = copy.deepcopy(r)
    e = row["extra"]
    groups, changed = [], False
    for g in e["groups"]:
        if g.get("name") == "영어 2과목" and (g.get("teps_max") != 452 or g.get("cond") != COND_TWO):
            changed = changed or g.get("teps_max") != 452
            g = {**{k: v for k, v in g.items() if k not in ("cond", "teps_max", "english")}, "cond": COND_TWO, "teps_max": 452}
        if not g.get("english"):
            g = {**g, "english": True}
        groups.append(g)
    e["groups"] = groups
    cur = "new" if any("F21." in (g.get("prefixes") or []) for g in groups) else "old"
    row["extra"] = with_basic(e, cur)
    if changed:
        _cite(prog, row, [GUIDE])
    return [row]


def convert(prog: dict, r: dict, years: tuple[int, int], why: str) -> list[dict]:
    """외국어 분야가 없는 외국어 줄(생활과학대 '충돌', 사범대 영어 목록 줄) → 외국어 2과목 + 규정의 영어(조사 자료의 extra·courses 는 extra_research 로)"""
    cur = "new" if years[0] >= 2025 else "old"
    row = copy.deepcopy(r)
    research = row.get("extra_research") if isinstance(row.get("extra_research"), dict) else (row.get("extra") or {})
    if row.get("courses"):
        research = {**research, "courses": row["courses"]}
    if research:
        row["extra_research"] = research
    row.update({"courses": [], "extra": {"groups": [area_group("외국어", cur, min_count=2)]}, "status": "확인", "name": "외국어", "auto": "english_rules",
                "note": ((row.get("note") or "") + " " + why).strip()})
    return fix_foreign(prog, row, years)


def fix_program(prog: dict) -> dict[str, int]:
    """과정 하나의 외국어·영어 줄을 규정대로. 고친 줄 수(종류별)"""
    done: dict[str, int] = {}
    college = prog.get("college") or ""
    for v in prog.get("versions") or []:
        out = []
        for r in v.get("requirements") or []:
            years = tuple(r.get("entry_years") or v["entry_years"])
            text, kind = r.get("text") or "", None
            if r.get("type") != "ge":
                pass
            elif r.get("status") == "확인" and foreign_group(r):
                kind, rows = "외국어 줄", fix_foreign(prog, r, years)
            elif r.get("auto") == "humanities" and r.get("name") == "영어":
                kind, rows = "인문대 영어 줄", fix_humanities(prog, r)
            elif college == "생활과학대학" and r.get("status") == "충돌" and text.startswith("외국어 2개 교과목"):
                kind, rows = "생활과학대 충돌 줄", convert(prog, r, years, HUMAN_ECOLOGY)
            elif (r.get("status") == "확인" and not r.get("extra") and text.startswith("외국어 2개 교과목") and r.get("courses")
                  and all(str(c.get("code")).startswith(("F21.", "L0441.")) for c in r["courses"])):
                kind, rows = "영어 목록 줄", convert(prog, r, years, EDUCATION)
            if kind is None:
                out.append(r)
                continue
            if rows != [r]:
                done[kind] = done.get(kind, 0) + 1
            out += rows
        v["requirements"] = out
    return done


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="영어 이수 규정으로 외국어·영어 줄 맞추기(update162)")
    ap.add_argument("--programs", default=str(PROGRAMS), help="과정 파일 폴더(기본 data/requirements/programs)")
    ap.add_argument("--check", action="store_true", help="고칠 것이 있으면 1 을 돌려준다(파일은 그대로)")
    args = ap.parse_args(argv)
    total: dict[str, int] = {}
    changed = 0
    for f in sorted(Path(args.programs).glob("*.json")):
        before = f.read_text(encoding="utf-8")
        prog = json.loads(before)
        for k, n in fix_program(prog).items():
            total[k] = total.get(k, 0) + n
        after = json.dumps(prog, ensure_ascii=False, indent=1) + "\n"
        if after != before:
            changed += 1
            if not args.check:
                f.write_text(after, encoding="utf-8")
    print(f"영어 규정: 과정 파일 {changed}개 {'고칠 것 있음' if args.check else '고침'}"
          + (" · " + ", ".join(f"{k} {n}" for k, n in sorted(total.items())) if total else ""))
    return 1 if args.check and changed else 0


if __name__ == "__main__":
    raise SystemExit(main())
