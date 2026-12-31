"""교과인증과정(마이크로 디그리) 자료(update287, 사용자가 12/28 에 전한 에브리타임 댓글): 자료 조사가 학교의 편성 목록에서 옮긴 과정.json 을
앱이 읽는 data/requirements/certificates.json 으로 바꾼다.

  python scripts/certificates.py <과정.json>          # data/requirements/certificates.json 을 새로 쓴다
  python scripts/certificates.py <과정.json> --check  # 쓰지 않고 지금 파일과 견준다

어느 학과 학생이든 정해진 과목을 9~13학점 수강하고 졸업하는 학기에 신청하는 과정이다. 졸업 요건이 아니라서 programs/ 와 따로 둔다.

- 학점, 과목 번호, 조건의 값만 옮긴다. 이수기준의 글은 옮기지 않는다. 화면에 나오는 글(묶음 이름, 조건, NOTES)은 라이팅이 봤다.
- 목록에 적힌 번호(no)는 학기마다 바뀐다. 학생이 고른 과정은 id 로 저장하므로 id 를 이름에서 만들고, 이름이 바뀌면 RENAMED 에 처음 이름을 적는다.
- 과목 목록은 입학한 학기의 것이 기준이다(교무과 이수 신청 안내의 FAQ: 재학 중에 바뀌면 운영기관이 정한 대체 교과목으로 이수, 입학하기 전 목록으로는 안 됨).
  그래서 과목마다 목록에 들어온 학기(since)와 마지막으로 있던 학기(until)를 둔다. 처음 목록부터 있던 과목에는 since 가, 지금 목록에 있는 과목에는 until 이 없다.
  가진 목록은 terms 의 여섯 학기다(2022-2, 2023-2, 2024-1 은 못 구했다). 이수기준(학점, 평점)은 지금 목록의 것 하나만 쓴다.
- 옛 과목의 자리를 새 과목이 이어받은 것(SUCCEEDED)은 한 과목으로 본다. 옛 번호가 새 과목의 alt_codes 에 들어간다.
- alt_codes 는 그 자리에 인정되는 다른 번호(크로스리스팅, 대체 교과목, 옛 번호)이고, alt_until 이 있으면 그 학기 목록까지만 인정됐다.
- 과목이 지난 1년에 열렸는지는 학기마다 바뀌므로 이 파일에 적지 않고 웹으로 낼 때 붙인다(with_terms).
- NOTES 의 조건 가운데 로드맵이 지킬 것은 묶음에도 적는다(update289): prior(먼저 수강할 과목, PRIOR)와 only(그 전공의 학생만 수강할 수 있는 묶음, ONLY).
  자료 조사가 '이 과정에서 세는지 적혀 있지 않다'고 한 번호(maybe_codes)는 넣지 않는다. 학생이 과정 시트에서 직접 체크하면 된다."""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "requirements" / "certificates.json"

TERMS = ["2023-1", "2024-2", "2025-1", "2025-2", "2026-1", "2026-2"]  # 가진 목록
CSE = "https://cse.snu.ac.kr/community/notice/"
LISTS = {  # 목록이 붙어 있는 공지. 2026-2 의 목록은 12/7 안내의 붙임 5 이고 7월 승인 내역과 과목 번호 여섯이 다르다
    "2023-1": ("https://sees.snu.ac.kr/community/notice?md=v&bbsidx=17056", "붙임"),
    "2024-2": (CSE + "23663", "붙임"),
    "2025-1": (CSE + "23973", "붙임"),
    "2025-2": (CSE + "24493", "붙임"),
    "2026-1": (CSE + "25214", "붙임"),
    "2026-2": ("https://ie.snu.ac.kr/notice/?mod=document&uid=6597", "붙임 5"),
}
TITLE, NAMED = "서울대학교, {}학기 시행 교과인증과정{}", {"2023-1": " 승인 내역", "2026-2": " 편성 목록"}  # 문서에 적힌 이름. 나머지 학기의 문서에는 '교과인증과정'까지만 적혀 있거나 이름을 확인하지 못했다(라이팅 12/30)
RULES = {"title": "서울대학교, 2026학년도 2학기 교과인증과정 이수 신청 안내", "url": LISTS["2026-2"][0], "locator": "붙임 1: 유의사항, 중복 인정 기준, FAQ"}
PAGES = {  # 과정을 맡은 곳의 안내
    "데이터 애널리틱스": ("통계학과, 교과인증과정", "https://stat.snu.ac.kr/교과과정/학사과정/교과인증과정/"),
    "데이터 컴퓨팅": ("통계학과, 교과인증과정", "https://stat.snu.ac.kr/교과과정/학사과정/교과인증과정/"),
    "노년학": ("아동가족학과, 교과인증과정", "https://childfamily.snu.ac.kr/under_info3/"),
    "소비자중심사고": ("소비자학과, 교과인증과정", "https://consumer.snu.ac.kr/교과인증과정/"),
    "소비생활 빅데이터 애널리틱스": ("소비자학과, 교과인증과정", "https://consumer.snu.ac.kr/교과인증과정/"),
    "AI융합교육": ("수학교육과, AI융합교육 마이크로 디그리", "https://mathed.snu.ac.kr/ai융합교육-마이크로-디그리/"),
    "그린리더십": ("지속가능발전연구소, 그린리더십 과정 이수 방법", "https://isd.snu.ac.kr/그린리더십과정-이수방법/"),
    "세계 시민성": ("학부대학, 교과인증과정", "https://snuc.snu.ac.kr/en/curricular-certification-programs/"),
    "컴퓨팅과 AI의 기초": ("학부대학, 교과인증과정", "https://snuc.snu.ac.kr/en/curricular-certification-programs/"),
    "첨단융합 기술창업트랙": ("첨단융합학부, 교과인증과정", "https://snuti.snu.ac.kr/교과인증과정/"),
    "첨단융합 창의연구트랙": ("첨단융합학부, 교과인증과정", "https://snuti.snu.ac.kr/교과인증과정/"),
    "첨단융합 정책리더십트랙": ("첨단융합학부, 교과인증과정", "https://snuti.snu.ac.kr/교과인증과정/"),
}

# 목록의 머리 차례(디자인 282판): 혁신공유학부 넷, 단과대학(학교가 쓰는 차례), 첨단융합학부, 학부대학, 연구소
HOSTS = ["혁신공유학부(빅데이터)", "혁신공유학부(차세대반도체)", "혁신공유학부(에너지신산업)", "혁신공유학부(그린바이오)", "인문대학", "사회과학대학", "자연과학대학",
         "간호대학", "공과대학", "농업생명과학대학", "사범대학", "생활과학대학", "첨단융합학부", "학부대학", "지속가능발전연구소"]
GE_HOST = "학부대학"  # 이곳의 과정만 교양 학점과 한도 없이 겹친다
TRACK_HOST = "첨단융합학부"  # 이 학부 학생에게는 졸업 요건의 '교과인증과정 트랙' 줄이 있다

RENAMED: dict[str, str] = {}  # 지금 이름: 처음 이름

# 이수기준의 묶음. 자료 조사의 needs(묶음마다 하나)와 parts(학점이나 과목 수)를 차례로 가리킨다. 여기 없는 것은 과목이 하나인 needs 를 모아 '필수',
# 여럿인 needs 를 '선택 1과목 이상'으로 만든다. 조건이 '이상'이 아닌 묶음은 그만큼만 인정된다('택 1', '나머지 과목 중 6학점')
def least(n, unit, exact=False):
    key = "credits" if unit == "학점" else "count"
    return (f"{n}{unit}" + ("" if exact else " 이상"), {f"min_{key}": n, **({f"max_{key}": n} if exact else {})})


GROUPS = {
    "미시경제학 고급": [("needs", 0, "경제학부 외 과목", least(3, "학점"))],
    "데이터 애널리틱스": [("needs", 3, "선택", least(1, "과목", True))],
    "AI융합교육": [("needs", 0, "빅데이터 과목", least(3, "학점")), ("parts", 0, "사범대학 과목", least(3, "학점"))],
    "데이터 컴퓨팅": [("parts", 0, "선택", least(2, "과목", True))],
    "빅데이터역사정보": [("parts", 0, "1학점 과목", least(3, "학점"))],
    "식품 소비자 기호 및 감각특성 분석": [("parts", 0, "선택", least(6, "학점", True))],
    "디지털 스토리텔링": [("needs", 0, "선택", least(3, "학점"))],
    "AI와 언어교육": [("needs", i, f"과목군 {i + 1}", least(1, "과목")) for i in range(3)],
    "소비생활 빅데이터 애널리틱스": [("needs", 0, "빅데이터 과목", least(3, "학점")), ("needs", 1, "소비자학 과목", least(3, "학점"))],
    "컴퓨팅과 AI의 기초": [("parts", 0, "기초영역 과목", ("1과목까지", {"max_count": 1}))],
    "지속가능한 AI 리더십": [("needs", 0, "선택", least(1, "과목")), ("parts", 0, "그 밖의 과목", least(2, "과목"))],
    "자율창의 연구": [("parts", 0, "학생자율연구와 학생자율세미나", least(4, "학점"))],
    "글로벌한국어교육": [("parts", 0, "한국어교육 과목", least(6, "학점")), ("needs", 0, "선택", least(3, "학점"))],
    "저널리즘 심화": [("parts", 0, "저널리즘", least(6, "학점")), ("parts", 1, "보도 분야별 전문지식", least(6, "학점"))],
    "융합케어": [("parts", 0, "간호대학 과목", least(6, "학점")), ("needs", 0, "선택", least(1, "과목"))],
    "사회혁신 빅데이터 분석": [("needs", 0, "빅데이터 과목", least(1, "과목")), ("needs", 1, "사회복지 과목", least(1, "과목"))],
}
REST = "그 밖의 과목"

# S/U 로 받은 과목(이수기준 글): 인정하는 학점. 노년학은 학과 안내에 따라 죽음의 과학적 이해만 2025학년도부터 인정한다. 여기 없는 과정은 이수기준에 말이 없다
SU = {**dict.fromkeys(["거시경제학 고급", "미시경제학 고급", "바이오폴리머 입문", "컴퓨테이셔널 사회과학", "세계 속의 한국 대중문화와 미디어", "저널리즘 심화"], {"max": 0}),
      "노년학": {"max": 0, "but": {"E11.174": "2025-1"}},
      "데이터 애널리틱스": {"max": 3}, "데이터 컴퓨팅": {"max": 3}}
NO_SU = "S/U로 수강한 과목은 인정되지 않아요."
SOME_SU = "S/U로 바꿔서 수강한 과목은 3학점까지 인정돼요."

NOTES = {  # 그 과정에만 있는 조건. 라이팅 12/28, 12/31
    **{name: [NO_SU] for name, su in SU.items() if su == {"max": 0}},
    "바이오폴리머 입문": ["주전공이나 복수전공, 부전공이 바이오소재공학전공이면 과목이 모두 전공이라 신청할 수 없어요. " + NO_SU],  # 전공 하나에 과목이 모두 드는 과정은 이것뿐이다
    "노년학": [NO_SU + " 죽음의 과학적 이해만 2025학년도부터 S/U도 인정돼요."],
    "데이터 애널리틱스": [SOME_SU],
    "데이터 컴퓨팅": [SOME_SU],
    "그린리더십": ["그린리더십 인턴십을 수강하려면 이 목록에 없는 그린리더십 과목을 먼저 2과목 수강해야 해요. 이수검정원서와 에세이는 6월 말이나 12월 말까지 지속가능발전연구소에 따로 내야 해요."],
    "반도체 특성화": ["먼저 수강하거나 함께 수강해야 하는 과목이 18학점 더 있어요. 어느 과목인지는 반도체특성화대학 사업단에 확인해 주세요."],
    "파이버융합소재과학": ["프로젝트 두 과목은 의류학과 주전공생과 제2전공생만 수강할 수 있어요(2026년 2학기 수강편람)."],
    "융합케어": ["간호대학 과목 6학점을 먼저 수강해야 나머지 과목을 수강할 수 있어요."],
    "자율창의 연구": ["학생자율연구: 심화는 탐구를 먼저 수강해야 하고, 학생자율세미나: 거주와 배움은 LnL 소속 학생만 수강할 수 있어요."],
}
UNKNOWN = {"반도체 특성화"}  # 공개되지 않은 조건이 있어서 다 채워도 '확인 필요'

# 로드맵이 지킬 조건(update289, 디자인과 라이팅 12/31). text 는 라이팅이 본 글로, 로드맵의 설명과 과정 시트에 나온다
# 그린리더십의 다른 과목: 2026학년도 2학기 전공편람 28~32쪽의 핵심 교과목과 학점인정 교과목에서 이 과정의 여섯 과목을 뺀 것(인턴십을 신청하기 전에 이 가운데 2과목)
GREEN = """
045.027 047.003 047.005 047.010 047.012 047.024 047.027 047.028 206.330A 208.326A 208.328 208.408 3345.410 3346.204 3346.410 3346.415 457.210A 458.405
465.202 465.319 465.435 500.308 500.314 5171.207 5192.353 5202.203A 5202.409 5241.311 5241.315B 5271.225 5271.227 5271.313A 5271.314A 5271.413
5272.423 538.301 538.302A 538.303 538.304 538.305 538.306 538.309 538.401 538.402 538.403 538.406 552.224 700.108 700.441 713.214 713.323 719.237
719.433 721.354 801P.111 C30.131 C40.114 C40.116 C40.124 C40.125 C40.129 C40.131 C40.132 C40.134 E11.110 E11.114 E11.190 E11.191 E20.101 E20.106
F36.104 L0549.001200 M1411.000400 M1586.001600 M1586.003100 M1594.002500 M1698.000600 M1698.001200 M1729.000500 M1729.001100 M2173.002400 M3500.003700
""".split()
PRIOR = {  # 과정: (묶음, 그 묶음의 과목보다 먼저 수강할 것). group(그 차례의 묶음)이나 depts(그 학과의 과목)로 credits 학점, 또는 codes 가운데 count 과목
    "그린리더십": ("필수", {"count": 2, "codes": GREEN, "text": "이 과정에 없는 그린리더십 과목을 먼저 2과목 수강해야 해요"}),
    "융합케어": ("선택", {"credits": 6, "group": 0, "depts": ["간호학과", "간호대학"], "text": "간호대학 과목 6학점을 먼저 수강해야 해요"}),
}
ONLY = {  # 과정: (묶음, 그 묶음의 과목을 수강할 수 있는 전공). note: 다른 전공의 학생에게는 text 가 대신하는 NOTES 의 차례
    "파이버융합소재과학": ("선택", {"programs": ["p-2c21b927"], "text": "프로젝트 과목은 의류학과 전공생만 수강할 수 있어요", "note": 0}),
}

# 옛 과목의 자리를 새 과목이 이어받은 것(목록에서 하나가 빠지고 하나가 들어왔고, 이름이 같거나 번호만 바뀌었다): 과정마다 {옛 번호: 새 번호}
SUCCEEDED = {
    "거시경제학 고급": {"212.502": "M1314.004200", "212.702": "M1314.004400"},  # 거시경제학연구 → 1, 고급거시경제학연구 → 2(2023학년도에 번호가 바뀜)
    "미시경제학 고급": {"212.501": "M1314.004100"},
    "데이터 애널리틱스": {"M1399.000600": "M1399.001400", "M1399.000700": "M1399.001500"},
    "AI융합교육": {"T2184.001900": "T1831.001200"},
    "빅데이터 분석": {"M3500.002100": "M3502.018600", "M3502.008600": "M3502.018600"},
    "빅데이터역사정보": {"M3502.007800": "M3500.008200", "M3502.007900": "M3500.008300"},
    "다문화교육": {"M1855.001100": "M1855.001400"},
    "첨단융합 기술창업트랙": {"M3639.000700": "M3639.002800"},
    "첨단융합 창의연구트랙": {"M3639.000700": "M3639.002800", "054.001": "E31.103", "M3637.0001900": "M3637.001900"},  # 끝은 목록의 오타
    "첨단융합 정책리더십트랙": {"M3639.000700": "M3639.002800"},
    "글로벌한국어교육": {"705.328": "M1844.003300"},
}
TYPOS = {"M3637.0001900"}
# 옛 목록에서 둘 가운데 하나를 고르던 자리: 데이터 컴퓨팅의 과목군 2 는 2025-2 목록까지 (공유)알고리즘과 (공유)자료구조와 알고리즘 가운데 하나였다
STOOD_IN = {"데이터 컴퓨팅": {"M3502.000800": ("M3500.004200", "2025-2")}}
IN_GROUP = {"미시경제학 고급": {"881.425": 0}}  # 옛 과목이 들어갈 묶음(GROUPS 의 차례). 나머지는 '그 밖의 과목'이나 머리 없는 묶음

# 연건에서만 하는 수업은 지난 편람(data/history)에 없다. 열린 학기는 offers.json 에 있고 학점은 여기 적는다(수강편람 2025-1, 2025-2, 2026-1)
CREDITS = {"M1991.004400": 1, "M2186.001700": 3, "M2186.001900": 2, "M1991.005700": 3}
# 목록에 적힌 번호로는 열린 적이 없고 다른 번호로 열린 과목(라이팅 12/31). 그 번호로 수강한 것이 인정되는지는 학교 글에 없어서 alt_codes 에 넣지 않고, 마지막으로 열린 학기와 학점만 그 번호에서 본다
OPENED_AS = {"C40.114": "045.014", "M3500.008900": "M3502.007600", "M3500.009300": "M1594.003300"}


def names_of(history: Path) -> tuple[dict, dict]:
    """편람의 과목 이름과 학점(가장 새 학기의 것)"""
    order = lambda f: (f.stem[:4], "1S2W".index(f.stem[5]))
    names, credits = {}, {}
    for f in sorted(history.glob("*.json"), key=order):
        for code, name, _dept, credit, *_ in json.loads(f.read_text(encoding="utf-8"))["courses"]:
            names[code], credits[code] = name.replace(" : ", ": "), credit
    return names, credits


def whole(x):
    return int(x) if x is not None and float(x).is_integer() else x


def program(p: dict, names: dict, credits: dict) -> dict:
    title = p["name"]
    now = {c["code"] for c in p["courses"]}
    after = SUCCEEDED.get(title, {})
    olds = p.get("old_courses") or []
    first = min(t for c in p["courses"] + olds for t in c["lists"])
    assert set(after) <= {c["code"] for c in olds} | {"T2184.001900"}, (title, "옛 목록에 없는 과목을 이어받았다")
    assert set(after.values()) <= now, (title, "지금 목록에 없는 과목이 이어받았다")
    made = {}
    for c in p["courses"]:
        code = c["code"]
        credit = credits.get(code, credits.get(OPENED_AS.get(code), CREDITS.get(code, c["credits"])))
        alts = dict.fromkeys(c.get("alt_codes") or [])
        alts.update({a: None for a, b in after.items() if b == code and a not in TYPOS})
        ends = {x["alt"]: x["last_list"] for x in p.get("old_cross") or [] if after.get(x["code"], x["code"]) == code}
        ends.update({a: end for a, (b, end) in STOOD_IN.get(title, {}).items() if b == code})
        since = min([*c["lists"], *(t for o in olds if after.get(o["code"]) == code for t in o["lists"])])
        made[code] = {"code": code, "name": names.get(code) or c["name"], **({"credits": whole(credit)} if credit is not None else {}),
                      **({"alt_codes": [*alts, *ends]} if alts or ends else {}), **({"alt_until": ends} if ends else {}),
                      **({"since": since} if since > first else {})}
    gone = {}
    for o in olds:
        code = o["code"]
        if code in after or code in STOOD_IN.get(title, {}) or code in TYPOS:
            continue
        credit = credits.get(code, o.get("credits"))
        gone[code] = {"code": code, "name": names.get(code) or o["name"], **({"credits": whole(credit)} if credit is not None else {}),
                      **({"since": o["lists"][0]} if o["lists"][0] > first else {}), "until": o["lists"][-1]}

    needs, parts = p.get("needs") or [], p.get("parts") or []
    table = GROUPS.get(title, [])
    told = {(k, i) for k, i, *_ in table}
    assert all((k, i) in told for k, src in (("parts", parts),) for i in range(len(src))), (title, "이름을 안 정한 묶음")
    must = [n[0] for i, n in enumerate(needs) if len(n) == 1 and ("needs", i) not in told]
    groups = [{"name": "필수", "each": True, "courses": must}] if must else []
    for kind, i, name, (need, cond) in table:
        src = needs[i] if kind == "needs" else parts[i]["codes"]
        if kind == "parts":
            want = {"min_credits": "min_credits", "min_courses": "min_count", "max_courses": "max_count"}
            assert all(cond.get(want[k]) == v for k, v in parts[i].items() if k in want), (title, name, "조건이 자료 조사와 다르다")
        groups.append({"name": name, "need": need, **cond, "courses": list(src)})
    for i, n in enumerate(needs):
        if len(n) > 1 and ("needs", i) not in told:
            need, cond = least(1, "과목")
            groups.append({"name": "선택", "need": need, **cond, "courses": list(n)})
    start = 1 if must else 0
    for code, at in IN_GROUP.get(title, {}).items():
        groups[start + at]["courses"].append(code)
    placed = [c for g in groups for c in g["courses"]]
    assert len(placed) == len(set(placed)), (title, "두 묶음에 든 과목")
    left = [c for c in [*made, *gone] if c not in placed]
    if left:
        assert not any(g["name"] == REST for g in groups), (title, "그 밖의 과목이 둘")
        groups.append({**({"name": REST} if groups else {}), "courses": left})
    every = {**made, **gone}
    for g in groups:
        g["courses"] = [every[c] for c in g["courses"]]
    for key, tables in (("prior", PRIOR), ("only", ONLY)):
        if title in tables:
            name, cond = tables[title]
            [group] = [g for g in groups if g.get("name") == name]
            assert not set(cond.get("codes", [])) & set(every), (title, "이 과정의 과목이 먼저 수강할 과목에도 있다")
            assert "group" not in cond or groups[cond["group"]].get("min_credits", 0) >= cond["credits"], (title, "로드맵은 그 묶음의 자리로 조건을 채우는데 묶음의 기준이 더 작다")
            group[key] = cond

    host = p["org"]
    assert host in HOSTS, host
    page = PAGES.get(title)
    return {
        "id": "c-" + hashlib.sha1(RENAMED.get(title, title).encode()).hexdigest()[:8], "no": p["no"], "name": title, "host": host, "first": first,
        "credits": p["min_credits"],
        **({"gpa": {"min": p["gpa"]["min"], **({"over": True} if p["gpa"]["over"] else {})}} if p.get("gpa") else {}),
        **({"su": SU[title]} if title in SU else {}),
        **({"ge": True} if host == GE_HOST else {}), **({"track": True} if host == TRACK_HOST else {}),
        **({"partners": True} if p.get("other_univ") else {}), **({"unknown": True} if title in UNKNOWN else {}),
        **({"notes": NOTES[title]} if title in NOTES else {}),
        **({"page": {"title": page[0], "url": page[1]}} if page else {}),
        "groups": groups,
    }


def build(found: dict, history: Path) -> dict:
    names, credits = names_of(history)
    checked = found["meta"]["made_on"]
    programs = [program(p, names, credits) for p in found["undergraduate"]]
    known = {p["name"] for p in programs}
    for table in (PAGES, RENAMED, GROUPS, SU, NOTES, SUCCEEDED, STOOD_IN, IN_GROUP, dict.fromkeys(UNKNOWN), PRIOR, ONLY):
        assert set(table) <= known, set(table) - known
    listed = {c["code"] for p in programs for g in p["groups"] for c in g["courses"]}
    assert {*CREDITS, *OPENED_AS} <= listed and not {*CREDITS, *OPENED_AS} & set(credits), "지난 편람에 있거나 목록에 없는 번호"
    ids = [p["id"] for p in programs]
    assert len(ids) == len(set(ids))
    assert sorted({t for p in found["undergraduate"] for c in p["courses"] for t in c["lists"]}) == TERMS
    rules = found["rules"]
    over = rules["overlap_major"]
    return {
        "checked_on": checked,
        "max": rules["max_certs"],
        "overlap": {"from": over["cert_min_credits"], "credits": over["max_credits"]},
        "apply": {"term": TERMS[-1], "from": rules["apply"]["now"]["from"], "to": rules["apply"]["now"]["to"]},
        "terms": TERMS,
        "lists": {t: {"title": TITLE.format(t, NAMED.get(t, "")), "url": url, "locator": at, "accessed": checked} for t, (url, at) in LISTS.items()},
        "rules": {**RULES, "accessed": checked},
        "hosts": HOSTS,
        "programs": programs,
    }


def with_terms(data: dict, past: tuple[dict, str | None], offers: dict | None = None) -> dict:
    """웹으로 낼 때(export_web.py) 지난 편람(same_courses.read_history 의 답)과 열린 학기 표(offers.json. 지난 편람에 없는 연건 수업도 있다)로 붙이는 것

    - 과목의 last: 지난 1년에 열리지 않았으면 마지막으로 열린 학기, 열린 적이 없으면 null. 지난 1년은 가장 새 정규학기까지의 네 학기다(2026-2 면 2025-W, 2026-1, 2026-S, 2026-2).
      그 뒤 계절학기의 편람이 나와 있으면 그 학기도 넣는다. 지금도 인정되는 다른 번호로 열린 것도 센다
    - 과목의 offered(update289): 인정되는 다른 번호가 있으면 열린 적이 있는 번호마다 { name, credits, last? }. 다른 번호는 입학한 학기마다 달라서(alt_until) 그 학생에게 보일 last 와 학점,
      이름이 다른 과목(via)은 앱이 이것으로 정한다(requirements.js certFor)
    - recent(update289): 학기마다 열린 학기 표의 끝 해까지 3해의 첫 해. 로드맵이 열릴 것으로 보는 기간(offeredIn)과 같다"""
    from same_courses import tord

    hist, latest = past
    if not latest:
        return data
    ago = tord(latest) // 2 * 2 - 4  # 가장 새 정규학기의 1년 전 같은 학기
    halves = {"1": 1, "2": 2, "S": 4, "W": 5}  # 열린 학기 표의 몇째 칸

    def opened(code: str) -> list[str]:
        bits, other = (offers or {}).get("courses", {}).get(code) or [], OPENED_AS.get(code)
        return [*(hist.get(code) or {}).get("terms", []), *(f"{offers['years'][0] + i}-{h}" for h, at in halves.items() for i, b in enumerate(str((bits[at:] or [""])[0])) if b == "1"), *(opened(other) if other else [])]

    def late(codes: list[str]) -> dict:
        last = max((t for code in codes for t in opened(code)), key=tord, default=None)
        return {} if last and tord(last) > ago else {"last": last}

    def seen(code: str) -> dict:
        h = hist.get(code) or {}
        return {**({"name": h["name"].replace(" : ", ": "), "credits": whole(h["credits"])} if h else {}), **late([code])}

    def dated(c: dict) -> dict:
        alts, ended = c.get("alt_codes") or [], c.get("alt_until") or {}
        return {**c, **late([c["code"], *(a for a in alts if a not in ended)]), **({"offered": {n: seen(n) for n in [c["code"], *alts] if opened(n)}} if alts else {})}

    ends = {t[5:]: int(t[:4]) for t in (offers or {}).get("terms", [])}  # 차례대로 적혀 있어서 학기마다 가장 새 해가 남는다
    return {**data, **({"recent": {h: ends.get(h, offers["years"][1]) - 2 for h in halves}} if offers else {}),
            "programs": [{**p, "groups": [{**g, "courses": [dated(c) for c in g["courses"]]} for g in p["groups"]]} for p in data["programs"]]}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("found", type=Path, help="자료 조사의 과정.json")
    ap.add_argument("--check", action="store_true", help="쓰지 않고 지금 파일과 견준다")
    ap.add_argument("--out", type=Path, default=OUT)
    a = ap.parse_args()
    data = build(json.loads(a.found.read_text(encoding="utf-8")), ROOT / "data" / "history")
    text = json.dumps(data, ensure_ascii=False, indent=1) + "\n"
    if a.check:
        same = a.out.exists() and a.out.read_text(encoding="utf-8") == text
        print("같음" if same else "다름")
        sys.exit(0 if same else 1)
    a.out.write_bytes(text.encode("utf-8"))
    print(f"과정 {len(data['programs'])}개, 과목 {sum(len(g['courses']) for p in data['programs'] for g in p['groups'])}줄, {len(text.encode()):,}바이트")


if __name__ == "__main__":
    main()
