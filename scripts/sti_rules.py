"""첨단융합학부 다섯 전공의 졸업 요건 다듬기(update178).

자료 조사의 12/14 점검(공유 폴더 졸업_요건/첨단융합학부_점검.md, 조사_첨단융합학부_20261214/)에서 앱 자료와 달랐던 것을 학부 공식 자료로 다시 확인해
고친다. requirements_import.py 가 셀 수 있는 꼴로 바꾼 뒤(requirements_lists.apply)에 부르고, 혼자 돌리면 지금 과정 파일 다섯을 고친다(여러 번 돌려도 같다):

    python scripts/sti_rules.py --repo

고치는 것:
  1. 전공 과목 번호(code_prefixes): 학부 공통 전공선택(M3639.…)과 옛 번호 M3632.… 가 전공 학점에 안 잡혔다. 번호를 하나씩 적는다(COMMON, OWN).
     지속가능기술은 M3632. 로 다른 전공의 과목까지 잡고 있었다. 트랙 과목 일곱(M3639.000800~.001400 가운데)은 학부의 공통 전공선택 목록에도 있지만 넣지
     않는다: 누구나 트랙 하나(10학점 이상)를 들어야 하고 트랙 과목은 일반선택이 되어 전공 학점과 겹치지 않으니, 넣으면 전공 학점이 실제보다 많아 보인다.
  2. 일반선택이 되는 줄(credit: general): 트랙과 트랙 필수 과목인 '나의 미래 1, 3'(GENERAL_ROWS). 요건은 채우지만 전공 학점에는 안 든다.
  3. '나의 미래 1: 탐색 및 개척' 하나가 2024·2025학번의 '1'과 '3'을 함께 채운다(shares). 다시 안 열리는 옛 과목 둘에 closed.
     옛 '1: 탐색'과 '3: 개척'이 합쳐진 과목이라 둘 다 이 과목과 같은 과목이 아니다(update246): '1: 탐색'만 수강한 학생은 2027학년도부터 합친 과목을 더 듣는데,
     same_courses.json 에 '1: 탐색'의 짝으로 있을 때는 재수강으로 보아 3학점이 빠졌고 로드맵에도 들어가지 않았다.
  4. 2024·2025학번의 학점(교양 51, 전공 60·48)과 베리타스(2026 규정 6학점 소급), 2024학번 과학·컴퓨팅 인정 목록, 창의연구트랙 10학점을 '확인'으로.
  5. 교양 학점 줄(sti-ge-total)이 없던 것을 더한다.
  6. 다른 전공 과목을 전선으로 인정하는 범위 넷은 채울 요건이 아니라 규칙 설명(type rule)으로.
  7. 반도체 선이수의 시행 학기와 새 줄 둘.
  8. 줄 이름(NAMES): 나의 미래 셋이 모두 '지정 과목'으로 보여 무슨 줄인지 알 수 없었다.
  9. 트랙 세 줄을 한 줄로(one_track, update246): 셋 중 하나만 채우면 되는데 세 줄이 따로 '확인 필요'였다. 분야(extra.groups)마다 목록과 학점, 꼭 듣는 과목(needs)을
     적고 extra.track 을 달면 앱이 하나를 채웠는지 계산한다(web/js/requirements.js evaluateTracks).
  10. 2026년 12월 교과과정(update254): 전공 번호대에 있던 과목들이 학부 공통 번호(M3639.)로 옮겨 와 COMMON 에 더했다(옛 번호와 새 번호의 짝은 same_courses.json).
     '캡스톤 프로젝트'와 '기기분석'은 졸업 규정에는 전공필수, 학부 교과목 쪽과 12월 교과과정에는 전공선택이라 전공필수 줄에서 떼어 '충돌' 줄로 둔다(doubted).
그대로 둔 것(공식 자료끼리 다르거나 적용 학번을 모름): 미래 1 의 학점(규정 3, 교과목 쪽과 12월 교과과정 1), 편입생 면제, 학점이 바뀐 과목, 교과인증 9학점(2027년 1월
본부 심의 뒤). 표준 라이브러리만.
"""

from __future__ import annotations

import argparse
import copy
import json
from pathlib import Path

import requirement_rules
import requirements_lists

ROOT = Path(__file__).resolve().parents[1]
CHECKED = "2026-12-14"

DIGITAL, DATA, SUSTAIN, SEMI, DRUG = "p-7fccc8d9", "p-8a8be90a", "p-1643f5b3", "p-76b45405", "p-c1c26b61"
PROGRAMS = (DIGITAL, DATA, SUSTAIN, SEMI, DRUG)

# 학부 공통 전공선택(6월과 12월 교과과정, 교과목 쪽, 2024-1~2026-2 편람에서 번호 확인). M3639.003500 부터는 12월 교과과정에서 새로 나온 번호다
COMMON = ["M3639.001500", "M3639.001700", "M3639.001800", "M3639.001900", "M3639.002000", "M3639.002200", "M3639.002300", "M3639.002700",
          "M3639.002900", "M3639.003000", "M3639.003500", "M3639.003600", "M3639.003700", "M3639.003800", "M3639.003900", "M3639.004000",
          "M3639.004100", "M3639.004200", "M3639.004300", "M3639.004400", "M3639.004500", "M3636.000100", "M3636.000500", "M3637.002100"]
# 전공마다 제 과목: 전공 번호대와 학부 번호대(M3632.) 가운데 그 전공 것
OWN = {
    DIGITAL: ["M3634.", "M3632.000500", "M3632.000700", "M3632.000800", "M3632.001000", "M3632.001100"],
    DATA: ["M3635.", "M3632.001200"],
    SUSTAIN: ["M3636.", "M3632.001300", "M3632.001400", "M3632.001500", "M3632.001600", "M3632.001700", "M3632.001800"],
    SEMI: ["M3637.", "M3632.002000"],
    DRUG: ["M3638."],
}

GENERAL_ROWS = ("sti-future1", "sti-future3", "sti-track")
CLOSED = ("M3639.000100", "M3639.000700")  # '나의 미래 1: 탐색'(마지막 개설 2025-1), '나의 미래 3: 개척'(2027학년도 폐지)

# 2024학번의 베리타스 과목(선택교양 '창의와 융합' L0655. 안의 강좌 1, 강좌 2, 실천). 새 번호는 V10., V20., V30. 로 이어진다
VERITAS_2024 = [f"L0655.{n:06d}" for n in (3500, 3600, 3700, 3800, 3900, 4100, 4200, 4300, 4400, 4500, 4600, 4700, 4800, 4900, 5000, 5100)]

SITE = "https://snuti.snu.ac.kr/wp-content/uploads/sites/215/2026/"
BOARD = "https://snuti.snu.ac.kr/category/board-215-GN-IWAuloKV-20230830171309/?board_mode=VIEW&bid="
TRACK_PAGE = {"title": "첨단융합학부 교과인증과정", "url": "https://snuti.snu.ac.kr/교과인증과정/", "locator": "트랙 표와 유의사항", "accessed": "2026-12-25"}
TRACK_APPROVAL = {"title": "2026-2학기 시행 교과인증과정 승인 내역",
                  "url": "https://advising.snu.ac.kr/wp-content/uploads/sites/212/2026/07/2026-2학기-시행-교과인증과정-승인-내역.pdf",
                  "locator": "13~14쪽 번호 30~32: 10학점 이상", "accessed": CHECKED}
DIGITAL_CHART = {"title": "첨단융합학부 전공교과목 이수체계도(디지털헬스케어전공)", "url": SITE + "10/첨단융합학부_전공교과목_이수체계도_디헬_수정261022.png",
                 "locator": "디지털헬스케어 심화영역 1~3", "accessed": CHECKED}
DATA_NOTICE = {"title": "첨단융합학부 공지 '융합데이터과학전공 데이터과학응용영역 교과목 안내'(2026-08-03)", "url": BOARD + "15695", "locator": "본문",
               "accessed": CHECKED}
SEMI_NOTICE = {"title": "첨단융합학부 공지 '차세대지능형반도체전공 전필 <프로그래밍 개발 방법론> 선이수과목 지정 안내'(2026-08-03)", "url": BOARD + "15693",
               "locator": "본문", "accessed": CHECKED}
SEMI_CHART = {"title": "첨단융합학부 전공교과목 이수체계도(차세대지능형반도체전공)", "url": SITE + "12/반도체전공_261214.png", "locator": "선이수 화살표와 주석",
              "accessed": CHECKED}

COURSE_PAGE = {"title": "첨단융합학부 교과목", "url": "https://snuti.snu.ac.kr/교과목/", "locator": "전공별 전공필수, 전공선택 교과목", "accessed": "2026-12-25"}
CURRICULUM = {"title": "첨단융합학부 전공 교과과정(2026.12. 기준)", "url": SITE + "12/첨단융합학부-전공-교과과정2026.12.기준.pdf", "locator": "전공마다 * 표시",
              "accessed": "2026-12-25"}

RULE, SURE = "rule", "확인"
# 졸업 규정(2026-03-06, 2024학번부터 적용) [표4]에는 전공필수인데 교과목 쪽과 12월 교과과정에는 전공선택인 과목: 과정 → (전공필수 줄, 새 줄, 과목 번호)
DOUBTED = {DATA: ("ids-core", "ids-capstone", "M3635.001000"), SUSTAIN: ("st-core", "st-instrument", "M3632.001500")}
DOUBT_TEXT = "{}: 졸업 규정(2026년 3월)에는 전공필수로, 전공 교과과정(2026년 12월)에는 전공선택으로 적혀 있음"
NAMES = {"sti-future1": "나의 미래 1", "sti-future2": "나의 미래 2", "sti-future3": "나의 미래 3", "sti-track": "교과인증과정 트랙"}
# 교과인증과정의 트랙(가져온 자료의 줄 → 이름, 둘 중 하나를 꼭 듣는 과목, 목록 위에 보이는 조건). 9학점으로 줄이고 둘 중 하나 조건을 없애는 안이 2027년 1월 본부 심의에 올라 있다:
# 확정되면 TRACK_CREDITS 와 이 표를 고친다
TRACK_CREDITS = 10
TRACKS = {
    "sti-track-startup": ("기술창업트랙", ("M3639.001100", "M3639.000900"), "창업 인턴십 또는 창업 시뮬레이션 중 1과목 필수"),
    "sti-track-research": ("창의연구트랙", ("M3639.001200", "M3639.001000"), "연구 인턴십 또는 캡스톤 첨단융합연구 중 1과목 필수"),
    "sti-track-policy": ("정책리더십트랙", ("M3639.001300", "M3639.001400"), "정책 인턴십 또는 디지털 리더십 개발과 코칭 중 1과목 필수"),
}
FUTURE, OLD_THIRD = "M3639.002800", "M3639.000700"  # '나의 미래 1: 탐색 및 개척', 전에 있던 '3: 개척'
# 신약연구실험 1 은 창의연구트랙의 2025-2 승인 내역에만 있었고 2026-2 에 처음 열려서, 트랙으로 들은 학생이 없다
NOT_IN_TRACK = ("M3638.001200",)
TRACK_TEXT = ("교과인증과정의 세 트랙 중 하나를 10학점 이상 이수. '나의 미래 1: 탐색 및 개척'(이전 '나의 미래 3: 개척')은 어느 트랙이든 필수. "
              "트랙 과목은 교과구분을 일반선택으로 변경 신청해야 인정되고, 그만큼 전공이나 교양 학점에서 빠짐")
TEXTS = {  # 화면의 '이수 규칙'에 나오는 글
    "dh-advanced": ("디지털헬스케어 심화영역 1, 2, 3의 과목은 영역마다 6학점까지 전공선택으로 인정하고 다른 학과 과목 9학점 제한에 넣지 않음. "
                    "영역 1: 확률론 개론, 수리통계, 최적화개론. 영역 2: 고분자재료개론, 첨단전자재료, 반도체 소재 및 공정. "
                    "영역 3: 분자생물학, 신경생물학, 시스템신경과학개론"),
    "iss-prereq": "선이수(2027학년도 1학기부터): 프로그래밍 개발 방법론은 컴퓨터의 개념 및 실습, 컴퓨팅 핵심, 컴퓨팅 응용 중 하나를 먼저 이수",
    "iss-prereq-circuit": "선이수(2028학년도부터): 기초전자회로 및 실습은 기초회로 이론 및 실습을 먼저 이수",
    "iss-prereq-alt": ("2026학년도 1학기까지 컴퓨팅 기초를 이수한 2024, 2025학번은 컴퓨터공학부 컴퓨터프로그래밍(M1522.000600)을 이수하면 "
                       "프로그래밍 개발 방법론을 이수한 것으로 인정"),
}
VERITAS_TEXT = "베리타스(강좌 1, 강좌 2, 실천) 영역에서 6학점 이상"
# 확인이 끝나 '학과에 물을 것'에서 빼는 것: 전공선택 신청 요건(지난 일), 베리타스 소급 뒤 교양 합(51 그대로), 창의연구트랙 학점(10)
ASKED = ("종전 제3조 제1항 제3호", "종전 전공선택 지침 제3조 제1항 제3호", "베리타스 2026 규정 소급 뒤", "창의연구 트랙")


def rows(prog: dict, *ids: str):
    """(판, 줄): 그 id 의 줄들"""
    for v in prog["versions"]:
        for r in v["requirements"]:
            if r["id"] in ids:
                yield v, r


def cite(prog: dict, r: dict, *sources: dict) -> None:
    """줄의 src 끝에 출처를 더한다(과정 sources 에도)"""
    r["src"] = list(dict.fromkeys(list(r.get("src") or []) + [requirement_rules.add_source(prog, s) for s in sources]))


def name_rows(prog: dict) -> None:
    for _, r in rows(prog, *NAMES):
        r["name"] = NAMES[r["id"]]


def prefixes(pid: str) -> list[str]:
    own = OWN[pid]
    return own + [c for c in COMMON if not c.startswith(tuple(own))]


def credit_totals(prog: dict) -> None:
    """2024·2025학번 학점을 '확인'으로(학부의 학번별 졸업요건 쪽: 교양 51, 전공 60, 다른 전공과 함께면 48), 교양 학점 줄 더하기"""
    for v in prog["versions"]:
        cr, year = v["credits"], v["entry_years"][0]
        cr["status"] = v["status"] = SURE
        if v.get("changed"):
            v["changed"] = v["changed"].replace("베리타스 9(소급 6?)", "베리타스 6(2026 규정 소급)")
        if any(r["id"] == "sti-ge-total" for r in v["requirements"]):
            continue
        row = {"id": "sti-ge-total", "type": "ge", "applies_to": ["single", "parallel"], "text": f"교양 {cr['ge']}학점 이상({year}학번)",
               "min_count": None, "min_credits": cr["ge"], "courses": [], "status": SURE, "src": list(cr.get("src") or []),
               "sum": {"of": "ge"}, "name": "교양 학점", "auto": "rule_total"}
        at = next(i for i, r in enumerate(v["requirements"]) if r["type"] == "ge")
        v["requirements"].insert(at, row)


def general_credit(prog: dict) -> None:
    """트랙과 '나의 미래 1, 3': 일반선택이 되는 줄. 2024·2025학번의 1과 3은 한 과목으로 함께 채운다"""
    for _, r in rows(prog, *GENERAL_ROWS):
        r["credit"] = "general"
        if r["id"] == "sti-future3":
            r["shares"] = ["sti-future1"]
        for c in r["courses"]:
            if c["code"] in CLOSED:
                c["closed"] = True


def liberal_arts(prog: dict) -> None:
    """베리타스(2026 규정 6학점 소급), 2024학번 과학·컴퓨팅 인정 목록"""
    for v, r in rows(prog, "sti-ge-veritas"):
        year = v["entry_years"][0]
        if year >= 2026:
            continue
        pre = ["V10.", "V20.", "V30."] + (VERITAS_2024 if year == 2024 else [])
        r.update({"text": VERITAS_TEXT, "min_count": None, "min_credits": 6, "status": SURE, "name": "베리타스", "auto": "rule_veritas",
                  "extra": {"groups": [{"name": "베리타스", "prefixes": pre, "area": True}]},
                  "note": f"{year} 규정은 강좌 1, 실천, 강좌 2 각 3으로 9학점. 학부가 2026 규정(6학점)을 소급 적용하고 교양 합은 51 그대로다({year}학번 졸업요건 쪽)."})
    for v, r in rows(prog, "sti-ge-sci", "sti-ge-comp"):
        if v["entry_years"][0] != 2024:
            continue
        r["status"] = SURE
        if r["id"] == "sti-ge-sci":
            r["note"] = "2024 판 인정 목록 그대로(고급물리학 1·2와 고급화학은 2025 판부터). 실험 과목 동시 수강 원칙."
            continue
        r["note"] = ("2024 판 인정 목록 그대로. 2025년에 새로 생긴 F37.102·F37.205 는 학부대학 비교표에 2024 영역이 없어 넣지 않는다. "
                     "컴퓨터의 개념과 실습은 컴퓨팅 기초·핵심과 중복 인정 안 함.")
        for c in r["courses"]:
            if c["code"] == "F37.301" and not c.get("name"):
                c.update({"name": "컴퓨팅 응용: 기계학습 개념 및 실습", "credits": 3.0})


def track_courses(courses: list[dict]) -> list[dict]:
    """트랙 하나의 과목 목록. 전에 들은 '나의 미래 3: 개척'은 '1: 탐색 및 개척' 대신 인정되는 과목으로 그 줄에 붙인다"""
    return [{**c, **({"alt_codes": [OLD_THIRD], "or_codes": [OLD_THIRD]} if c["code"] == FUTURE else {})}
            for c in courses if c["code"] not in (OLD_THIRD, *NOT_IN_TRACK)]


def one_track(prog: dict) -> None:
    """세 트랙 가운데 하나를 채우는 요건을 한 줄로(update246). 이미 한 줄이면 이름과 조건, 학점만 지금 표대로"""
    for v in prog["versions"]:
        reqs = v["requirements"]
        old = {r["id"]: r for r in reqs if r["id"] in TRACKS}
        row = next((r for r in reqs if r["id"] == "sti-track"), None)
        lists = [old[i]["courses"] for i in TRACKS] if old else [g["courses"] for g in row["extra"]["groups"]]
        new = {"id": "sti-track", "type": "other", "applies_to": ["single", "parallel"], "text": TRACK_TEXT, "min_count": None, "min_credits": TRACK_CREDITS,
               "courses": [], "status": SURE, "src": [] if old else row["src"],
               "note": "본부 2026-2 승인 내역과 학부 쪽이 모두 10학점(창의연구트랙은 2025-2 승인 내역에서 11). 연구 인턴십은 2025.7 목록 2학점, 2026.6 판 3학점.",
               "extra": {"groups": [{"name": name, "cond": cond, "min_credits": TRACK_CREDITS, "courses": track_courses(cs), "needs": [[FUTURE], list(one)]}
                                    for (name, one, cond), cs in zip(TRACKS.values(), lists)], "track": 1}}
        if old:
            cite(prog, new, TRACK_PAGE, TRACK_APPROVAL)
            at = min(i for i, r in enumerate(reqs) if r["id"] in TRACKS)
            v["requirements"] = [new if i == at else r for i, r in enumerate(reqs) if i == at or r["id"] not in TRACKS]
        else:
            row.update(new)


def scope_rules(prog: dict) -> None:
    """다른 전공·학과 과목을 전선으로 인정하는 범위: 채울 요건이 아니라 규칙 설명(화면의 '이수 규칙')"""
    for _, r in rows(prog, "dh-advanced", "ids-applied", "iss-advanced", "ips-design"):
        r.update({"type": RULE, "status": SURE})
        if r["id"] == "dh-advanced":
            r["text"] = TEXTS["dh-advanced"]
            r.pop("note", None)
            cite(prog, r, DIGITAL_CHART)
        elif r["id"] == "ids-applied":
            r["note"] = "과목 목록은 학부 공지(2026-08-03)에 있고, 듣기 전에 전공주임 승인을 받는다."
            cite(prog, r, DATA_NOTICE)
        elif r["id"] == "iss-advanced":
            r["note"] = "심화영역 과목은 이수체계도(2026-12-14)에 표시돼 있다."
            cite(prog, r, SEMI_CHART)


def doubted(prog: dict) -> None:
    """전공필수인지 공식 자료끼리 다른 과목(DOUBTED)을 전공필수 줄에서 떼어 바로 아래 '충돌' 줄로. 이수한 학생에게는 어느 자료로 봐도 채운 줄이다(either)"""
    if prog["id"] not in DOUBTED:
        return
    core_id, new_id, code = DOUBTED[prog["id"]]
    for v in prog["versions"]:
        reqs = v["requirements"]
        if any(r["id"] == new_id for r in reqs):
            continue
        at = next(i for i, r in enumerate(reqs) if r["id"] == core_id)
        core = reqs[at]
        course = next(c for c in core["courses"] if c["code"] == code)
        for r in [core, *(r for r in reqs if r["type"] == "double" and any(c["code"] == code for c in r["courses"]))]:  # 복수전공의 '전공필수 모두'도
            r["courses"] = [c for c in r["courses"] if c["code"] != code]
            r["min_count"] -= 1
        core["min_credits"] -= course["credits"]
        row = {"id": new_id, "type": "major_required", "applies_to": list(core["applies_to"]), "text": DOUBT_TEXT.format(course["name"]), "min_count": 1,
               "min_credits": None, "courses": [course], "status": "충돌", "either": True, "src": core["src"][:1]}
        cite(prog, row, COURSE_PAGE, CURRICULUM)
        reqs.insert(at + 1, row)


def semiconductor(prog: dict) -> None:
    """반도체 선이수: 시행 학기와 새 줄 둘(기초회로, 2024·2025학번 대체 인정)"""
    if prog["id"] != SEMI:
        return
    for v in prog["versions"]:
        reqs = v["requirements"]
        at = next(i for i, r in enumerate(reqs) if r["id"] == "iss-prereq")
        first = reqs[at]
        first["text"] = TEXTS["iss-prereq"]
        cite(prog, first, SEMI_NOTICE)
        have = {r["id"] for r in reqs}
        for r in reqs:  # 전에 더한 줄도 지금 글로
            if r["id"] in TEXTS:
                r["text"] = TEXTS[r["id"]]
        base = {"type": RULE, "applies_to": list(first["applies_to"]), "min_count": None, "min_credits": None, "status": SURE}
        new = []
        if "iss-prereq-circuit" not in have:
            r = {"id": "iss-prereq-circuit", **base, "text": TEXTS["iss-prereq-circuit"], "courses": [
                {"code": "M3637.002400", "name": "기초전자회로 및 실습", "credits": 4},
                {"code": "M3639.002700", "name": "기초회로 이론 및 실습", "credits": 4}], "src": []}
            cite(prog, r, SEMI_CHART)
            new.append(r)
        if v["entry_years"][0] <= 2025 and "iss-prereq-alt" not in have:
            r = {"id": "iss-prereq-alt", **base, "text": TEXTS["iss-prereq-alt"], "courses": [], "src": []}
            cite(prog, r, SEMI_NOTICE)
            new.append(r)
        v["requirements"] = reqs[:at + 1] + new + reqs[at + 1:]


def apply(prog: dict) -> bool:
    """첨단융합학부 다섯 전공이면 고친다. 고친 과정인지"""
    if prog["id"] not in PROGRAMS:
        return False
    prog["code_prefixes"] = prefixes(prog["id"])
    one_track(prog)
    name_rows(prog)
    credit_totals(prog)
    general_credit(prog)
    liberal_arts(prog)
    scope_rules(prog)
    doubted(prog)
    semiconductor(prog)
    prog["ask_department"] = [q for q in prog.get("ask_department") or [] if not any(w in q for w in ASKED)]
    prog["checked_on"] = CHECKED
    return True


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="첨단융합학부 다섯 전공의 졸업 요건 다듬기(update178)")
    ap.add_argument("--repo", action="store_true", help="data/requirements/programs 의 다섯 파일을 고친다(없으면 바뀌는 파일만 말한다)")
    args = ap.parse_args(argv)
    for pid in PROGRAMS:
        path = ROOT / "data" / "requirements" / "programs" / f"{pid}.json"
        old = json.loads(path.read_text(encoding="utf-8"))
        new = copy.deepcopy(old)
        apply(new)
        requirements_lists.add_major_totals(new)
        print(f"{pid} {new['program']}: {'바뀜' if new != old else '그대로'}")
        if args.repo and new != old:
            path.write_bytes((json.dumps(new, ensure_ascii=False, indent=1) + "\n").encode("utf-8"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
