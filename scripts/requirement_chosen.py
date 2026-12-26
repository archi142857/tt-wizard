"""다른 단과대학에서 온 복수전공생과 자유전공학부 학생에게 걸리는 줄(update263).

조사 자료는 주전공을 '그 단과대학에 입학한 학생'으로 보고 적었다. 그래서 두 가지가 틀렸다.
- 자유전공학부 학생이 고른 주전공에 그 단과대학의 교양과 신입생 과목이 다 붙었다. 이 학생의 교양은 자유전공학부 규정을 따르고, 학과가 이 학생에게도 요구하는 것은 몇 가지뿐이다
- 인문대학 전공을 복수전공하는 다른 단과대학 학생에게도 걸리는 의무 셋(소그룹 고전원전읽기, 제2외국어 1과목, 외국어 진행 강좌 3과목)이 빠졌거나, 여덟 학과에만 글로 있어서 앱이 계산하지 못했다

줄에 적는 것(앱에서는 web/js/requirements.js 의 fitPicks 와 evaluateGroups 가 읽는다. 나간 앱은 모두 모르고 지나간다):
- college      "in" 은 주전공이 같은 단과대학인 학생에게만, "out" 은 다른 단과대학인 학생에게만 걸리는 줄. 학과가 자유전공학부 학생만 다르게 보면 "free"(자유전공학부 학생. 복수전공해도)와 "rest"(그 밖의 단과대학)로 가른다
- applies_to   의 chosen: 자유전공학부 학생이 주전공으로 골랐을 때 걸리는 줄. 이 말이 없는 교양 줄은 그 학생에게 걸리지 않는다
- 분야의 maybe [{codes, cond}]: 언제 수강했는지에 따라 인정되는 과목. 외국어문계열 전공생이 제 전공의 언어를 제2외국어로 인정받는 것은 전공에 진입하기 전에 수강한 것뿐이다.
  빈 목록은 '함께 고른 전공의 언어도 여기서 가린다'는 표시다(국어국문학과 학생이 중어중문학과를 복수전공하면 중국어 과목)
- 분야의 min_grade: 성적이 그보다 낮은 과목은 세지 않는다
- either       공식 자료끼리 다르지만(충돌) 이 줄을 채웠으면 어느 자료로 봐도 채운 것이다: 채운 학생에게는 충족, 아니면 확인 필요

줄이 다 정해지고 이름까지 붙은 뒤에 부른다(requirements_import). 그래서 여기서 넣는 줄은 다 된 꼴로 적는다."""
from __future__ import annotations

import copy

import requirement_rules

# 같은 단과대학에 입학한 학생에게만 걸리는 줄: 인문대학 신입생의 삶과 인문학, 첨단융합학부의 공통 전공필수와 등록 횟수(규정 제5조는 자유전공학부 학생에게 적용하지 않는다)
FRESHMEN = {"hum-life", "hum-life-seminar", "sti-future1", "sti-future2", "sti-future3", "sti-regist"}

# 외국어문계열 전공의 제 언어(영어 말고). 여기 없는 과목은 제 언어여도 그냥 인정된다: 노어노문학과의 폴란드어, 서어서문학과의 포르투갈어, 동남아시아, 인도, 서아시아 전공의 주이수 언어가 아닌 지역 언어
_ASIAN = "주이수 언어"
TONGUES = {
    "p-b9aaeb80": ("독일어", "F22.101 F22.102 F22.201 F22.202 F22.301 F22.302 F22.303"),
    "p-2408e57e": ("러시아어", "F23.101 F23.102 F23.201 F23.202 F23.301 F23.302 F23.303 F23.304 F23.305"),
    "p-a9188efc": ("스페인어", "F24.101 F24.102 F24.201 F24.202 F24.301 F24.302 F24.303"),
    "p-e171f470": ("중국어와 한문", "F25.101 F25.102 F25.201 F25.202 F25.301 F25.302 F25.303 F28.101 F28.102 F28.201 F28.302"),
    "p-1d91d72d": ("프랑스어", "F26.101 F26.102 F26.201 F26.202 F26.301 F26.302 F26.303"),
    "p-ef30f28f": ("일본어", "F29.118 F29.119"),
    "p-73756aa5": (_ASIAN, "F29.107 F29.108 F29.110 F29.111"),
    "p-8af8eacd": (_ASIAN, "F29.105 F29.106 F29.126 F29.127"),
    "p-1bcbd6fe": (_ASIAN, "F29.114 F29.115 F29.120 F29.121"),
}
OWN_TONGUE = "{} 과목은 {}에 진입하기 전에 수강한 것만 제2외국어로 인정돼요."  # 언어, 과정 이름: 전공이 둘이면 어느 전공인지 알아야 한다(라이팅 12/26)

DUTIES = "인문대학 졸업이수 의무사항 안내(관련: 인문대학-2710"  # 의무 셋의 출처(과정마다 이미 있다)
SECOND = ("hum-ge25-2ndlang", "hum-ge-2ndlang")  # 주전공의 제2외국어 9학점 줄(2025학번부터, 2024학번까지)
WHO = "인문대학 전공을 선택한 자유전공학부 학생과 다른 단과대학의 복수전공생"
LANGUAGE = "제2외국어(영어 제외) 1과목 이상, 성적 C- 이상: {}"
BEFORE = "(전공외국어는 전공에 진입하기 전에 수강한 것만 인정)"  # 외국어문계열 전공에만: 까닭이 시트에 없으면 제 언어가 왜 빠지는지 알 수 없다(라이팅 12/26)
# 아시아언어문명학부의 외국어 내규(제2조)는 제2외국어 조항이 다른 단과대학의 복수전공생에게 적용되지 않는다고 하고, 자유전공학부 학생은 인문대학 안내처럼 1과목이라고 한다.
# 그래서 네 전공만 줄이 둘이다: 자유전공학부 학생의 줄은 확인(내규가 주전공과 복수전공을 가르지 않는다), 그 밖의 복수전공생의 줄은 충돌(앱에서는 1과목을 이수하기 전까지 확인 필요)
ASIA = {"p-ef30f28f", "p-73756aa5", "p-8af8eacd", "p-1bcbd6fe"}
CLASH = "인문대학 졸업이수 의무사항 안내(2025년 2월)에는 다른 단과대학의 복수전공생에게 적용한다고, 아시아언어문명학부 외국어 이수 내규(2020년 9월)에는 적용하지 않는다고 적혀 있음"

STI = "서울대학교 첨단융합학부 전공 이수 및 졸업 규정(2026.3.6. 개정)"
STI_CHOSEN = {"title": STI, "url": "https://snuti.snu.ac.kr/wp-content/uploads/sites/215/2026/03/서울대학교-첨단융합학부-전공-이수-및-졸업-규정2026.3.6.pdf",
              "locator": "제3조 제1항 제2호, 제5조", "accessed": "2026-12-25"}
BIO_CHOSEN = {"title": "생명과학부, 학부 교과과정", "url": "https://biosci.snu.ac.kr/academics/curriculum/undergraduate",
              "locator": "'※ 전 학번 공통' 문단", "accessed": "2026-12-25"}
# 화학부의 졸업요건 파일은 교양 배분표의 비고에만 자유전공학부 학생을 적었다(자료 조사 12/26): 물리학 1, 물리학 2, 물리학 가운데 1과목, 2013학번부터
CHEM_CHOSEN = {"title": "화학부, '졸업요건 파일[국문]'([국]졸업요건_2026_0513.xlsx, 학위취득과정 페이지 링크)", "url": "https://chem.snu.ac.kr/academics/undergraduate/degree",
               "locator": "학번마다의 시트, 교양 배분표의 비고(화학부 학부생과 자유전공학부 화학전공 학생)", "accessed": "2026-12-26"}
BIO_TEXT = "학과 지정 교양: 생물학 1, 생물학 2, 생물학실험 1, 생물학실험 2 반드시 이수"  # 2025학번부터의 bio-ge-bio 와 같은 글(2027학번에는 merged_texts.json 이 바꾼다)


def _row(id_: str, type_: str, roles: tuple, name: str, text: str, src: list[str], *, count: int | None = None, credits: int | None = None, courses: list | None = None, status: str = "확인", **more) -> dict:
    return {"id": id_, "type": type_, "applies_to": list(roles), "text": text, "min_count": count, "min_credits": credits,
            "courses": courses or [], "status": status, "src": list(src), "name": name, **more}


def _classics(old: bool) -> list[dict]:
    """소그룹 고전원전읽기 1, 2. 2024학번까지는 옛 번호가 앞에 온다"""
    return [{"code": a, "name": f"소그룹 고전원전읽기 {n}", "credits": 1, "alt_codes": [b]}
            for n, a, b in ((n, *((x, y) if old else (y, x))) for n, x, y in ((1, "054.008", "E52.103"), (2, "054.009", "E52.104")))]


def _humanities(prog: dict, v: dict) -> int:
    rows = v["requirements"]
    at = {r["id"]: i for i, r in enumerate(rows)}
    second = rows[next(at[x] for x in SECOND if x in at)]
    taught = rows[at["hum-foreign-taught"]]
    src = [k for k, s in prog["sources"].items() if s["title"].startswith(DUTIES)]
    assert len(src) == 1, (prog["id"], src)
    word, codes = TONGUES.get(prog["id"], ("", ""))
    maybe = [{"codes": codes.split(), "cond": OWN_TONGUE.format(word, prog["program"])}] if word else []
    second["extra"]["groups"][0]["maybe"] = maybe
    old = second["id"] == "hum-ge-2ndlang"
    group = {**{k: second["extra"]["groups"][0][k] for k in ("name", "prefixes", "area")}, "min_count": 1, "min_grade": "C-", "maybe": copy.deepcopy(maybe)}
    extra = {"groups": [group], **({"not_counted": copy.deepcopy(second["extra"]["not_counted"])} if old else {})}
    new = [_row("hum-double-classics", "ge", ("double", "chosen"), "소그룹 고전원전읽기", f"소그룹 고전원전읽기 1 또는 2 중 1과목: {WHO}도 이수", src,
                count=1, courses=_classics(old), college="out")]
    if prog["id"] in ASIA:
        rule = rows[at["asia-2ndlang"]]  # 학부 내규 제2조를 옮긴 줄
        both = [*src, rule["src"][0]]
        new += [_row("hum-chosen-2ndlang", "ge", ("chosen",), "제2외국어", LANGUAGE.format("이 전공을 선택한 자유전공학부 학생에게 적용" + BEFORE), both, count=1, extra=copy.deepcopy(extra), college="free"),
                _row("hum-double-2ndlang", "ge", ("double",), "제2외국어", LANGUAGE.format(CLASH), both, count=1, extra=extra, college="rest", status="충돌", either=True)]
        # 주이수 언어도 전공에 진입하기 전에 수강한 것은 인정한다는 말은 인문대학 안내(참고사항 4)에 있다
        rule["src"] = [*rule["src"], *(s for s in src if s not in rule["src"])]
    else:
        new.append(_row("hum-double-2ndlang", "ge", ("double", "chosen"), "제2외국어", LANGUAGE.format(f"{WHO}에게 적용{BEFORE if word else ''}"), src, count=1, extra=extra, college="out"))
    # 학과의 외국어 진행 강좌 줄이 복수전공생의 것도 계산하면(영어영문, 서어서문, 국사학과, 아시아언어문명학부) 그 줄로 본다. 자유전공학부 학생은 주전공 줄(hum-foreign-taught)이 걸린다
    if not any(r.get("foreign") and "double" in (r.get("applies_to") or []) for r in rows):
        new.append(_row("hum-double-foreign", "other", ("double",), taught["name"], taught["text"], src, count=3, foreign=copy.deepcopy(taught["foreign"]), college="out"))
    rows[at["hum-foreign-taught"] + 1:at["hum-foreign-taught"] + 1] = new
    return len(new)


def _convergence(prog: dict, v: dict) -> int:
    """첨단융합학부: 자유전공학부 학생의 주전공은 다른 전공과 함께 이수하지 않아도 48학점이다"""
    rows = v["requirements"]
    i = next(i for i, r in enumerate(rows) if r["id"] == "major-total")
    rows[i]["college"] = "in"
    rows.insert(i + 1, _row("sti-chosen-total", "other", ("chosen",), "전공 학점", "자유전공학부 학생은 전공 48학점 이상", [requirement_rules.add_source(prog, STI_CHOSEN)],
                            sum={"of": "major", "by_role": {"single": 48, "parallel": 48}}))
    return 1


def _biology(prog: dict, v: dict) -> int:
    """생명과학부: 자유전공학부 학생도 생물학 1, 2 와 실험을 이수한다('생물학 및 실험' 한 학기로는 안 된다)"""
    rows = v["requirements"]
    i, base = next((i, r) for i, r in enumerate(rows) if r["id"] == "bio-ge-bio")
    rows.insert(i + 1, _row("bio-chosen-bio", "ge", ("chosen",), "학과 지정 교양", BIO_TEXT, [requirement_rules.add_source(prog, BIO_CHOSEN)],
                            count=base["min_count"], credits=base["min_credits"], courses=copy.deepcopy(base["courses"])))
    return 1


def _chemistry(prog: dict, v: dict) -> int:
    """화학부: 물리학 1과목은 자유전공학부 학생도 이수한다. 화학부 학생의 줄과 같은 과목이라 그 줄에 chosen 을 더한다"""
    r = next(r for r in v["requirements"] if r["id"] == "chem-ge-phys")
    r["applies_to"] = [*r["applies_to"], "chosen"]
    r["src"] = [*r["src"], requirement_rules.add_source(prog, CHEM_CHOSEN)]
    return 0


def apply(prog: dict) -> dict[str, int]:
    """줄을 더하고 표시한다. {종류: 수}"""
    n = {"새 줄": 0, "신입생 줄": 0}
    more = _humanities if prog["college"] == "인문대학" else _convergence if prog.get("unit") == "첨단융합학부" else {"life-sciences": _biology, "p-38d77850": _chemistry}.get(prog["id"])
    for v in prog.get("versions") or []:
        for r in v.get("requirements") or []:
            if r["id"] in FRESHMEN:
                r["college"] = "in"
                n["신입생 줄"] += 1
        if more:
            n["새 줄"] += more(prog, v)
    return {k: x for k, x in n.items() if x}
