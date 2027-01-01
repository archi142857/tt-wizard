"""고른 교과인증과정을 로드맵과 남은 요건 과목에 넣는 것(update289): web/js/requirements.js 의 planRoadmap(opts.certs), suggestCourses(certs)"""
import json
import subprocess
from pathlib import Path

import pytest

from test_certificates import ALL, BASE, FIVE, MAJOR, MINOR, TRACK, WORLD, cert, free, ge, listed, names, node, own, total
from test_requirement_accepts import made, row

ROOT = Path(__file__).parents[1]
MORE = {"1": ["A.1:가:전필", "E.1:가", "E.2:가", "E.4:가", "E.6:가", "E.8:가", "G.1:나:교양", "G.4:나:교양"], "2": ["A.2:가:전필", "E.3:가", "E.5:가", "E.7:가", "G.2:나:교양", "G.3:나:교양"]}  # 졸업 요건의 과목이 열리는 학기
OPEN = {"1": ["X.1", "X.2", "X.3"], "2": ["X.4", "X.5"]}


def books(book):
    """학기마다 여는 과목: MORE 에 book 을 더한다. 같은 번호를 다시 적으면 그 줄로 바뀐다"""
    return {h: list({x.split(":")[0]: x for x in MORE.get(h, []) + book.get(h, [])}.values()) for h in ("1", "2", "S", "W", "old", "rare")}


def ask(programs, records, chosen=(), picks=None, book=OPEN, **kw):
    return {"picks": picks or [[MAJOR, "single"]], "entryYear": 2024, "records": records, "data": {**WORLD, "programs": programs}, "chosen": list(chosen) or [p["id"] for p in programs], "books": books(book), **kw}


def other(n):
    """그 밖에 수강한 n학점"""
    return [{**r, "credits": n} for r in free("Z.1")]


def general(*codes):
    """교양으로 여는 과목들"""
    return [f"{c}:나:교양" for c in codes]


def taught(*rows):
    """교양 요건이 rows 인 전공"""
    return [[made(None, *BASE[:3], *rows), "single"]]


def key(n, *codes):
    return row("열쇠", "ge", min_count=n, courses=names(*codes))


def wide(*codes):
    return row("넓은 줄", "ge", min_credits=9, courses=names(*codes))


def whole(n):
    return row("교양 학점", "ge", min_credits=n, sum={"of": "ge"})


EACH = {"each": True, "name": "필수"}
CAP = {"max_count": 1}
NEAR = other(91)  # 남은 것이 전공 24학점, 교양 6학점, 일반선택 9학점인 학생
FULL = ge("G.1", "G.3") + NEAR  # 그 가운데 교양을 채운 학생
EIGHT = own("A.1", "A.2", "E.1", *(f"E.{n}" for n in range(4, 9)))  # 전공 24학점
LAST = {"from": "2028-1", "cap": 6, "seasonal": False}  # 한 해 남았고 한 학기에 6학점까지인 학생
FOREIGN = made(None, *BASE, row("외국어", "other", foreign={"lang": "any", "min_count": 1}))
UNSURE = made(None, *BASE, row("모름", "major_choose", min_count=1, courses=names("E.7"), status="부분"))
MON = ":3:0@540"  # 3학점이고 월요일 9시에 하는 과목
SENIOR = {"entryYear": 2025, "seasonal": False}  # 2027년에 3학년인 학생. 과목의 학년(grades)이 놓일 해를 정한다


def need(*codes, more=()):
    """요건이 이 과목들뿐인 전공"""
    return [[made(None, row("필수", "major_required", min_count=len(codes), courses=names(*codes)), *more), "single"]]


def mine(*codes, when=""):
    """전공필수로 여는 과목들"""
    return [f"{c}:가:전필{when}" for c in codes]


def monday(*codes):
    """시간이 모두 겹치는 다른 학과의 과목들"""
    return [f"{c}:나:전선{MON}" for c in codes]


def turns(n, first, then):
    """first 에서 n학점을 수강한 다음 then 에서 하나를 수강하는 과정"""
    prior = {"credits": n, "group": 0, "depts": ["마"], "text": f"먼저 {n}학점"}
    return cert("차례", n + 3, ({"name": "먼저", "min_credits": n}, first), ({"name": "선택", "min_count": 1, "prior": prior}, then))


def one_each(*lists):
    """묶음마다 하나씩 수강하는 과정"""
    return cert("하나씩", 3 * len(lists), *(({"name": f"묶음 {i}", "min_count": 1}, codes) for i, codes in enumerate(lists)))


def whys():
    """못 넣는 과정: 이름 → (문제, 모자란 학점, 까닭)"""
    few, used, mine = "남은 학기에 열리는 과목이 모자라요", "다른 요건을 채우고 나면 과목이 모자라요", "내 전공 과목만으로는 신청할 수 없어요"
    must, late, passed = (EACH, ["X.1"]), (EACH, [listed("X.9", since="2026-1")]), [{**r, "grade": "S"} for r in free("X.4")]
    own_two = {"1": ["E.9:가", "X.2"], "2": ["E.10:가", "E.11:가"]}
    return {
        "few, taken": (ask([cert("모자람", 9, ["X.1", "X.2", "X.4"])], ALL + free("X.1"), book={"1": ["X.2"], "old": ["X.4"]}), 6, few),
        "few, capped": (ask([cert("상한", 9, ["X.4"], ({"max_credits": 3}, FIVE[:2]))], ALL), 9, few),
        "few, letter": (ask([cert("평점", 9, ["X.1", "X.2", "X.4"], su={"max": 0})], ALL + passed), 9, few),  # 평점이 없어서 인정되지 않는 과목은 다른 데 쓴 것이 아니다
        "mine": (ask([cert("모두 전공", 12, ["A.1", "A.2", "E.9", "E.10"])], ALL, book=own_two), 9, mine),
        "mine, used": (ask([cert("먼저", 9, FIVE[:3]), cert("다음", 9, ["X.1", "E.9", "E.10", "E.11"])], ALL + free(*FIVE[:3]), book=own_two), 9, mine),
        "used, major": (ask([cert("필수와", 6, ["A.1", "A.2", "X.1"])], FULL), 6, used),
        "used, track": (ask([cert("트랙과", 9, ["T.1", "X.1", "X.2"])], ALL + free("T.1"), picks=[[TRACK, "single"]], book={"1": ["X.1", "X.2", "T.7"], "2": ["T.2", "T.3"]}), 9, used),
        "used, two": (ask([cert("먼저", 9, FIVE[:3]), cert("다음", 9, FIVE[2:])], ALL + free(*FIVE[:3])), 9, used),
        "closed": (ask([cert("안 열리는 트랙", 12, (EACH, FIVE[:2]), FIVE[2:])], ALL, book={"1": ["X.3"], "2": ["X.4", "X.5"], "old": FIVE[:2]}), 12, "X.1 외 1과목: 남은 학기에 열리지 않아요"),
        "closed and used": (ask([cert("둘 다", 9, must, ["A.2", "X.2"])], ALL, book={"1": ["X.2"], "old": ["X.1"]}), 9, "X.1: 남은 학기에 열리지 않아요"),
        "closed and few": (ask([cert("둘 다", 12, must, FIVE[1:4])], ALL, book={"1": FIVE[1:3], "old": ["X.1", "X.4"]}), 12, few),
        "closed, late": (ask([cert("늦은 필수", 12, late, ["X.1", "X.2", "X.4"])], ALL, book={**OPEN, "old": ["X.9"]}), 12, few),  # 입학한 뒤 들어온 과목은 꼭 들을 과목이 아니다
    }


def cases():
    out = {k: q for k, (q, *_) in whys().items()}
    plain, six = cert("자유", 12, FIVE), {"1": ["X.1", "X.2", "X.3", "X.6"], "2": ["X.4", "X.5"]}
    out["seats"] = ask([plain], ALL)
    out["some"] = ask([plain], ALL + free("X.1"))
    out["each"] = ask([cert("꼭", 12, (EACH, ["X.1", "X.4"]), ({"name": "선택"}, ["X.2", "X.3", "X.5"]))], ALL)
    out["all needed"] = ask([cert("셋", 9, ["X.1", "X.2", "X.4"])], ALL)
    out["one half"] = ask([plain], ALL, book={"2": FIVE})
    out["season"] = ask([cert("계절", 9, ["X.1", "X.2", "X.4"])], ALL, book={"S": ["X.1", "X.2"], "2": ["X.4"]}, to="2027-2")
    out["season seats"] = ask([cert("계절", 9, FIVE)], ALL, book={"S": ["X.1", "X.2", "X.3"], "2": ["X.4"]}, to="2027-2")
    out["sizes"] = ask([cert("크기", 10, ["X.1", "X.2", "X.3", "X.4"])], ALL, book={"1": ["X.1:나:전선:4", "X.2:나:전선:1"], "2": ["X.3:나:전선:3", "X.4:나:전선:3"]})
    out["done"] = ask([plain], ALL + free(*FIVE[:4]))
    grown = ["X.1", "X.2", "X.4", "Y.9"]
    out["graduate"] = ask([cert("대학원", 9, grown)], ALL, book={"1": ["X.1", "X.2"], "2": ["X.4", "Y.9:나:전선:3::석사"]})
    out["graduate needed"] = ask([cert("대학원", 12, grown)], ALL, book={"1": ["X.1", "X.2"], "2": ["X.4", "Y.9:나:전선:3::석사"]})
    # 전공과 겹치는 과목
    mix = cert("섞임", 12, ["A.1", "E.1", "E.2", "E.4", "X.1", "X.2"])
    out["overlap"] = ask([mix], FULL)
    out["small"] = ask([{**mix, "credits": 9}], FULL)  # 12학점보다 작은 과정은 겹치지 못한다
    out["lapped"] = ask([cert("겹침", 12, ["A.1", "A.2", *FIVE[:3]])], EIGHT[:1] + EIGHT[2:] + FULL)
    out["minor"] = ask([cert("부", 12, ["M.1", "M.2", "X.1", "X.2", "X.4"])], FULL, picks=[[MAJOR, "parallel"], [MINOR, "minor"]], book={"1": ["X.1", "X.2", "M.1:다", "M.3:다"], "2": ["X.4", "M.2:다", "M.4:다"]})
    mine = cert("내 것", 9, ["E.4", "E.5", "E.6", "E.7", "X.1", "X.4"])
    out["only mine"] = ask([mine], ALL)
    out["only mine, one other"] = ask([cert("내 것", 9, ["E.4", "E.5", "E.6", "E.7", "X.1"])], ALL)
    # 전공이 고를 때: 과정에 쓸 과목은 겹칠 수 있는 만큼만 전공이 먼저 고르고 나머지는 남겨 둔다
    out["leave list"] = ask([cert("남김", 12, ["A.1", "E.1", "X.1", "X.2"])], FULL)
    out["leave sum"] = ask([cert("남김", 12, ["E.4", "E.5", "X.1", "X.2"])], FULL)
    out["leave none"] = ask([cert("다 참", 12, ["A.1", "E.1", "X.1", "X.2", "X.3"])], FULL + free("X.1", "X.2", "X.3"))
    # 묶음의 조건
    out["groups"] = ask([cert("묶음", 12, ({"name": "기초", "min_count": 1}, ["X.1", "X.2"]), ({"name": "심화", "min_credits": 6}, ["X.3", "X.4", "X.5"]))], ALL)
    out["at most"] = ask([cert("하나만", 12, ({"name": "기초", "max_count": 1}, ["X.1", "X.2"]), ["X.3", "X.4", "X.5"])], ALL)
    out["no help"] = ask([cert("하나만", 12, ({"name": "기초", "max_count": 1}, ["X.1", "A.1"]), ["A.2", "X.2", "X.3", "X.4", "X.5"])], FULL + free("X.1"))
    # 묶음의 상한: 둘 가운데 하나만 쓰는 묶음
    out["cap picked"] = ask([cert("하나만", 12, (CAP, FIVE[:2]), [*FIVE[2:], "X.6"])], ALL, book=six, swaps={"X.1": "2027-1", "X.3": "2028-1"})
    out["cap terms"] = ask([cert("하나만", 9, (CAP, FIVE[:2]), FIVE[2:])], ALL, book={"1": FIVE[:2], "2": FIVE[2:]})
    out["cap terms, credits"] = ask([cert("셋까지", 9, ({"max_credits": 3}, FIVE[:2]), FIVE[2:])], ALL, book={"1": FIVE[:2], "2": FIVE[2:]})
    out["cap turns"] = ask([cert("하나만", 6, (CAP, ["X.1", "X.2", "X.6", "X.8"]), ["X.3", "X.7"])], ALL, book={"1": ["X.1", "X.3", "X.7"], "2": ["X.2", "X.6", "X.8"]})
    out["cap credits"] = ask([cert("셋까지", 12, ({"max_credits": 3}, FIVE[:2]), [*FIVE[2:], "X.6"])], ALL + free("X.1"), book=six)
    out["cap big"] = ask([cert("큰 것", 13, (CAP, FIVE[:2]), FIVE[2:])], ALL, book={"1": ["X.1:나:전선:2", "X.2:나:전선:4", "X.3"], "2": ["X.4", "X.5"]})
    out["cap other"] = ask([cert("남의 것", 9, (CAP, ["E.9", "X.1"]), ["E.10", "E.11"])], ALL, book={"1": ["E.9:가", "X.1", "E.10:가"], "2": ["E.11:가"]})
    # 못 넣는 과정
    out["few"] = ask([cert("모자람", 12, ["X.1", "X.2", "X.3", "X.4"])], ALL, book={"1": ["X.1", "X.2"], "2": ["X.3"], "old": ["X.4"]})
    tight = EIGHT + ge("G.1") + NEAR  # 교양 3학점과 일반선택 9학점이 남아 두 학기(LAST)가 꽉 찬다
    out["exact"] = ask([cert("아홉", 9, FIVE)], tight, **LAST)
    out["full"] = ask([plain], tight, **LAST)
    out["ahead"] = ask([cert("앞", 9, ["X.1", "X.2", "X.4"])], tight, **LAST)
    out["clash"] = ask([cert("꼭", 12, (EACH, ["X.1"]), ["X.2", "X.3", "X.4", "X.5"])], EIGHT[1:] + FULL,
                       book={"1": ["A.1:가:전필:3:0@540", "X.1:나:전선:3:0@540", "X.2", "X.3"], "2": ["X.4", "X.5"]}, **{"from": "2028-1"})
    out["clash and full"] = ask([cert("꼭", 12, (EACH, ["X.1"]), ["X.2", "X.3", "X.4", "X.5"])], EIGHT[1:] + FULL,
                                book={"1": ["A.1:가:전필:3:0@540", "X.1:나:전선:3:0@540", "X.2", "X.3", "X.4"], "2": ["X.5"]}, **LAST)
    out["ahead seats"] = ask([cert("앞자리", 9, FIVE[:4])], tight, **LAST)
    out["clash, sum"] = ask([cert("부딪힘", 12, ["E.4", "X.1", "X.2", "X.4", "X.5"])], own("A.2", "E.1", "E.2", "E.6", "E.7", "E.8") + FULL,
                            book={"1": ["A.1:가:전필:3:0@540", "E.4:가:전선:3:0@540", "X.1", "X.2"], "2": ["X.4", "X.5"]}, **{"from": "2028-1"})
    out["high grades"] = ask([cert("높은 학년", 9, (EACH, ["X.1"]), FIVE[1:4])], ALL, grades=dict.fromkeys(FIVE[:4], 4), entryYear=2026, to="2027-2")
    # 과정 둘
    out["two, rest shared"] = ask([cert("먼저", 6, FIVE[:3]), cert("다음", 6, FIVE[1:4])], ALL)
    out["two"] = ask([cert("먼저", 9, FIVE[:4]), cert("다음", 9, FIVE)], ALL)
    out["two, enough"] = ask([cert("먼저", 9, FIVE[:3]), cert("다음", 9, ["X.3", "X.4", "X.5", "X.6"])], ALL, book=six)
    out["two, taken"] = ask([cert("먼저", 9, FIVE[:3]), cert("다음", 9, ["X.3", "X.4", "X.5", "X.6"])], ALL + free(*FIVE[:3]), book=six)
    out["two, shared"] = ask([cert("먼저", 9, FIVE[:4]), cert("다음", 9, ["X.4", "X.5", "X.6"])], ALL, book=six)
    out["two, one lap"] = ask([cert("먼저", 12, ["A.1", *FIVE[:4]]), cert("다음", 12, ["A.1", "Y.1", "Y.2", "Y.3", "Y.4"])], FULL, book={"1": ["X.1", "X.2", "Y.1", "Y.2"], "2": ["X.3", "X.4", "Y.3", "Y.4"]})
    # 학부대학의 과정은 교양 자리도 채운다
    out["ge"] = ask([cert("교양 과정", 9, ["G.1", "G.3", "G.4", "X.1", "X.4"], ge=True)], EIGHT + NEAR)
    out["not ge"] = ask([cert("교양 아님", 9, ["G.1", "G.3", "G.4", "X.1", "X.4"])], EIGHT + NEAR)
    needed = ((EACH, ["G.3"]), ["X.1", "X.4", "G.4"])
    out["ge needed"] = ask([cert("교양 꼭", 9, *needed, ge=True)], EIGHT + NEAR)
    out["not ge, needed"] = ask([cert("교양 꼭", 9, *needed)], EIGHT + NEAR)
    out["ge picked"] = ask([cert("교양 과정", 9, ["G.1", "G.3", "G.4", "X.1", "X.4"], ge=True)], EIGHT + NEAR, swaps={"G.3": "2027-2"})
    out["not ge, picked"] = ask([cert("교양 아님", 9, ["G.1", "G.3", "G.4", "X.1", "X.4"])], EIGHT + NEAR, swaps={"G.3": "2027-2"})
    # 교양 줄의 과목과 과정의 목록이 겹치는 모양
    parts, titles = {"K.1": 3, "K.2": 3, "H.1": 3, "H.1L": 1, "H.2": 3, "H.2L": 1}, {"H.1": "물리학 1", "H.1L": "물리학실험 1", "H.2": "화학 1", "H.2L": "화학실험 1"}
    science = row("과학", "ge", min_credits=7, courses=[{**names(c)[0], "name": titles.get(c, c), "credits": n} for c, n in parts.items()],
                  extra={"groups": [{"name": "컴퓨팅", "codes": ["K.1", "K.2"], "min_count": 1}, {"name": "실험이 있는 과학", "codes": list(titles), "min_credits": 4}]})
    out["ge beside a lab"] = ask([cert("교양 과정", 3, ["K.1", "K.2"], ge=True)], EIGHT + NEAR, picks=taught(science), book={"1": [f"{c}:나:교양:{n}" for c, n in parts.items()]}, names=titles)
    two, ge_cert = taught(key(2, "K.1", "K.2", "K.4")), lambda n, *codes: cert("교양 과정", n, list(codes), ge=True)
    out["ge two of two"] = ask([ge_cert(6, "K.2", "K.4", "K.3")], EIGHT + NEAR, picks=two, book={"2": general("K.2", "K.4"), "S": general("K.3")})
    out["ge two of two, prereq"] = ask([ge_cert(6, "K.2", "K.4", "K.3")], EIGHT + NEAR, picks=taught(key(2, "K.1", "K.2", "K.4"), wide("K.1", "K.2", "K.4", "L.1", "L.2")),
                                       book={"1": general("L.1"), "2": general("K.2", "K.4"), "S": general("K.3")}, prereqs=[["K.4", "L.1", "required"]], names={"L.1": "앞 과목"})
    out["ge two of two, other picked"] = ask([ge_cert(6, "K.2", "K.4", "X.1")], EIGHT + NEAR, picks=two, book={"1": ["X.1"], "2": general("K.2", "K.4")}, swaps={"X.1": "2027-1"})
    out["ge two of two, for another"] = ask([ge_cert(6, "K.2", "K.4", "K.3"), cert("나", 3, ["K.2", "X.1", "X.2"])], EIGHT + NEAR, picks=two,
                                            book={"1": ["X.1", "X.2"], "2": general("K.2", "K.4"), "S": general("K.3")}, swaps={"K.2": "2027-1"})
    out["ge two of three"] = ask([ge_cert(6, "K.1", "K.2", "K.4", "L.3")], EIGHT + NEAR, picks=taught(key(2, "K.1", "K.2", "K.3", "K.4")), book={"2": general("K.1", "K.2", "K.4"), "S": general("L.3")})
    out["ge little left"] = ask([ge_cert(3, "X.2", "H.3", "H.4")], EIGHT + NEAR + [{**ge("H.1")[0], "credits": 2}], picks=taught(row("열쇠", "ge", min_credits=3, courses=names("K.1", "K.2")), whole(6)),
                                book={"1": general("H.3", "H.4", "K.1"), "2": ["X.2", *general("K.2")]})
    out["ge small ones"] = ask([ge_cert(3, "L.2", "X.4", "K.1")], EIGHT + NEAR, picks=taught(whole(12)), book={"1": ["L.2:나:교양:2"], "2": ["K.1:나:교양:1", "X.4"]})
    out["ge wide"] = ask([ge_cert(3, "X.5", "K.1", "K.3")], EIGHT + NEAR, picks=taught(key(1, "K.1", "K.3"), wide("K.1", "K.3", "L.2", "L.3")), book={"2": ["K.1:나:교양:1", "K.3:나:교양", "X.5"]})
    ways = [{"name": name, "codes": codes, "courses": names(*codes)} for name, codes in (("하나", ["H.1", "H.2"]), ("둘", ["H.3", "H.4"]))]
    out["ge paths"] = ask([ge_cert(3, "H.3", "H.5", "X.1")], EIGHT + NEAR, picks=taught(row("수학", "ge", min_count=1, extra={"paths": ways})), book={"2": ["H.3:나:교양", "X.1"]})
    out["ge closed seats"] = ask([ge_cert(3, "L.1", "K.1")], EIGHT + NEAR, picks=taught(key(1, "K.3"), wide("K.1", "K.2", "L.1", "L.2")), book={"1": general("K.1", "L.1")}, to="2027-2", cap=9)
    out["ge not needed"] = ask([cert("교양 과정", 3, (EACH, ["X.1"]), ["G.3"], ge=True)], EIGHT + NEAR, picks=taught(row("꼭 교양", "ge", min_count=1, courses=names("G.3")), whole(6)))
    out["ge last seat"] = ask([ge_cert(9, "H.1", "H.2", "H.3", "H.4")], EIGHT[1:] + ge("G.1") + other(88), picks=taught(whole(12)),
                              book={"1": general("H.1", "H.2"), "2": general("H.3", "H.4")}, seasonal=False, swaps={"H.1": "2028-1"})
    # 자리에서 고르기
    out["pick"] = ask([plain], ALL, swaps={"X.2": "2028-1"})
    out["pick all"] = ask([plain], ALL, swaps={"X.2": "2027-1", "X.4": "2027-2", "X.5": "2028-2", "X.1": "2028-1"})
    out["pick too many"] = ask([plain], ALL, swaps={"X.2": "2027-1", "X.4": "2027-2", "X.5": "2028-2", "X.1": "2028-1", "X.3": "2028-1"})
    out["pick again"] = ask([plain], ALL, swaps={"X.2": "2027-1", "X.3": "X.2"})
    out["pick beside the major"] = ask([mix], FULL, swaps={"X.1": "2027-1", "X.2": "2027-1", "E.2": "2027-1"})
    out["pick what the major lists"] = ask([cert("전공과", 6, (EACH, ["X.1"]), ["E.1", "E.2", "E.3"])], EIGHT[:2] + EIGHT[3:] + FULL, swaps={"E.1": "2027-1"})
    out["pick for the second"] = ask([cert("먼저", 3, FIVE[:3]), cert("다음", 6, [*FIVE[2:], "X.6"])], ALL, book={"1": [*FIVE, "X.6"]}, to="2028-1", seasonal=False, swaps={"X.3": "2028-1"})
    out["pick elsewhere"] = ask([cert("교양 아님", 3, ["G.1", "X.4"])], EIGHT + ge("G.2", "G.3") + NEAR, swaps={"G.1": "2028-1"})
    out["pick away"] = ask([cert("고른 교양", 12, ["A.1", "G.2", "G.3", "X.1", "X.2"])], EIGHT[1:] + NEAR, picks=taught(whole(6)), swaps={"G.2": "2028-1", "G.3": "2028-1"})
    both = {**OPEN, "2": [*OPEN["2"], "G.1:나:교양"]}  # G.1 이 두 학기에 다 열린다
    out["pick first"] = ask([cert("앞", 9, ["X.1", "X.2", "X.4"])], EIGHT + ge("G.3") + NEAR, book=both, swaps={"G.1": "2028-1"}, **LAST)
    out["pick refused"] = ask([cert("앞", 9, ["X.1", "X.2", "X.4"])], EIGHT + ge("G.3") + NEAR, swaps={"G.1": "2028-1"}, **LAST)
    out["pick over a seat"] = ask([cert("뒤", 9, ["X.1", "X.4", "X.5", "X.6"])], EIGHT + ge("G.3") + NEAR, book={"1": ["X.1"], "2": ["X.4", "X.5", "X.6"]}, swaps={"G.2": "2028-2"}, **LAST)
    out["move"] = ask([cert("꼭", 12, (EACH, ["X.1", "X.4"]), ["X.2", "X.3", "X.5"])], ALL, moves={"X.1": "2028-1"})
    out["pick and lay again"] = ask([cert("고리", 6, FIVE[:3])], EIGHT[2:] + other(88), swaps={"G.4": "2027-2"}, cap=6, seasonal=False)
    out["lay again"] = ask([cert("고리", 6, FIVE[:3])], EIGHT[2:] + other(88), moves={"A.2": "2028-1"}, cap=6, seasonal=False)
    # 입학한 뒤 목록에 들어온 과목, 학점을 모르는 과목
    late = [*FIVE[:3], listed("X.4", since="2026-1"), listed("X.5", since="2026-1")]
    out["late"] = ask([cert("늦게", 9, late)], ALL)
    out["late course"] = ask([cert("늦게", 12, late[:4])], ALL)
    out["late needed"] = ask([cert("늦게", 12, late)], ALL)
    out["unknown"] = ask([cert("모름", 9, ["X.1", {"code": "U.1", "name": "U.1"}, {"code": "U.2", "name": "U.2"}, "X.4"])], ALL, book={"1": ["X.1", "U.1"], "2": ["X.4", "U.2"]}, swaps={"U.1": "2027-1"})
    out["rare"] = ask([cert("드묾", 9, ["X.1", "X.4", {"code": "U.9", "name": "U.9"}])], ALL, book={**OPEN, "rare": ["U.9"]})
    out["four credits"] = ask([cert("네 학점", 8, FIVE[:4])], ALL, book={"1": ["X.1:나:전선:4", "X.2:나:전선:4"], "2": ["X.3:나:전선:4", "X.4:나:전선:4"]})
    out["bigger"] = ask([cert("크기", 3, ["X.1", "X.4"])], ALL, book={"1": ["X.1"], "2": ["X.4:나:전선:4"]})
    # 못 쓰는 과목: 이미 수강한 과목보다 먼저 들어야 했던 과목, 트랙과 교직에 쓴 과목
    out["barred"] = ask([plain], ALL + free("Z.9"), prereqs=[["Z.9", "X.1", "order"]])
    out["track"] = ask([cert("트랙과", 9, ["X.1", "X.2", "X.4", "X.5"])], ALL + free("T.1", "T.2"), picks=[[TRACK, "single"]], book={"1": ["X.1", "X.2", "T.1", "T.7"], "2": ["X.4", "X.5", "T.2", "T.3"]}, swaps={"X.1": "2027-1"})
    teacher = made(None, *BASE, row("교직", "other", credit="general", courses=names("P.1", "P.2"), min_count=2))
    out["teaching"] = ask([cert("교직과", 9, ["P.1", "X.1", "X.2", "X.4"])], ALL, picks=[[teacher, "single"]], book={"1": ["X.1", "X.2", "P.2:나:교직"], "2": ["X.4", "P.1:나:교직"]})
    # 외국어진행강좌 요건: 과정이 일반선택 학점을 다 쓰면 외국어 강좌 자리를 더 둔다
    talk, said = {"picks": [[FOREIGN, "single"]], "spoken": ["W.1"]}, {h: [*xs, "W.1"] for h, xs in OPEN.items()}
    out["foreign"] = ask([cert("아홉", 9, FIVE)], ALL, book=said, **talk)
    out["foreign, courses"] = ask([cert("셋", 9, ["X.1", "X.2", "X.4"])], ALL, book=said, **talk)
    out["foreign, full"] = ask([cert("아홉", 9, FIVE)], EIGHT + ge("G.1") + NEAR, book=said, **talk, **LAST)
    out["foreign, ge"] = ask([ge_cert(3, "H.1", "H.2")], EIGHT + ge("G.1") + [{**ge("G.3")[0], "credits": 2}] + other(98), book={"1": [*general("H.1"), "W.1"], "2": [*general("H.2"), "W.1"]}, **talk)
    # 다음 학기에 추천할 과목
    out["suggest"] = ask([cert("섞임", 12, ["A.2", "E.3", "E.5", "X.1", "X.4", "X.5"])], FULL + free("X.4"), picks=[[UNSURE, "single"]])
    out["suggest useful"] = ask([cert("하나만", 12, ({"name": "기초", "max_count": 1}, ["X.1", "X.5"]), ["X.2", "X.3", "X.4"])], ALL + free("X.1"))
    out["suggest another"] = ask([cert("내 것", 9, ["E.3", "E.4", "E.5", "E.6", "X.1", "X.4"])], ALL)
    out["suggest lacking"] = ask([cert("묶음", 6, ({"name": "기초", "min_count": 1}, ["X.3"]), ["X.1", "X.5"])], ALL + free("X.1"))
    out["late degree"] = ask([cert("모자람", 12, ["X.1", "X.2", "X.3", "X.4"])], EIGHT[1:] + FULL, book={"1": ["X.1", "X.2"], "2": ["X.3"], "old": ["X.4"]}, **{"from": "2028-2"})
    return {**out, **asides(), **in_turn(), **making_room(), **timed(), **short_of_room(), **giving_way()}


def asides():
    """고른 과목이 과정의 자리를 막는 학생. X.1, X.2 는 1학기에만 열린다"""
    out, half = {}, {"1": ["X.1", "X.2", "X.4", "X.5"], "2": ["X.4", "X.5"]}
    out["aside"] = ask([cert("비킴", 6, ["X.1", "X.2", "X.4"])], EIGHT[1:] + FULL, book=half, swaps={"X.4": "2028-1"}, **LAST)
    out["aside, newest"] = ask([cert("비킴", 9, ["X.1", "X.2", "X.4", "X.5"])], EIGHT + FULL, book=half, swaps={"X.4": "2028-1", "X.5": "2028-1"}, **LAST)
    out["aside, no use"] = ask([cert("앞", 6, ["X.1", "X.2", "X.4"]), cert("다음", 3, ["X.5", "Y.1"])], EIGHT[1:] + FULL,
                               book={"1": ["X.1", "X.2", "X.4", "Y.1"], "2": ["X.4", "X.5"]}, swaps={"X.1": "2028-1", "Y.1": "2028-1"}, **LAST)
    out["aside, no program"] = ask([cert("앞", 9, FIVE)], EIGHT + NEAR, chosen=["없음"], picks=taught(whole(6)), book={"1": general("K.1", "K.2"), "2": general("K.1")},
                                   swaps={"K.1": "2028-1", "K.2": "2028-1"}, **{**LAST, "cap": 3})
    out["aside, chain"] = ask([cert("앞", 6, (EACH, ["X.1"]), ["Y.1", "Y.2"])], EIGHT[2:] + NEAR, picks=need("R.1", "R.2", more=BASE[1:]), book={"1": [*mine("R.1"), *mine("R.2", when=MON), *monday("Y.1"), "X.1", "Y.2"], "2": general("G.1")},
                              prereqs=[["R.2", "R.1", "required"]], names={"R.1": "첫째", "R.2": "둘째"}, cap=6, seasonal=False, swaps={"G.1": "2028-1", "Y.1": "2028-1", "G.4": "2027-2"})
    twice = {"swaps": {"G.6": "2028-1", "G.5": "2027-W", "G.7": "2027-W", "G.8": "2027-W"}, "names": dict(zip(["G.5", "G.6", "G.7", "G.8", "G.9"], ["하늘", "바다", "구름", "바람", "노을"]))}  # G.5 와 G.9 는 6학점
    for name, more in (("aside, earlier first", {"G.9": "2028-1"}), ("aside, all in", {})):
        out[name] = ask([cert("여름", 3, ["X.1", "X.2"])], other(100), picks=need("KA", "KB", "KW", more=[whole(18)]), prereqs=[[x, "KA", "required"] for x in ("G.6", "G.7", "G.8")], to="2028-1", cap=6,
                        book={"1": [*mine("KA", "KB"), *general("G.7", "G.8"), "G.9:나:교양:6"], "2": [*general("G.6"), "G.5:나:교양:6"], "S": ["X.1", "X.2"], "W": [*mine("KW"), "G.5:나:교양:6", *general("G.7", "G.8")]},
                        **{**twice, "swaps": {**twice["swaps"], **more}})
    return out


def in_turn():
    """먼저 수강할 조건이 있는 과정, 다른 전공만 수강할 수 있는 과정"""
    out, ends, x, y = {}, {"1": ["X.1", "Y.1", "Y.2"], "2": ["X.2", "Y.1", "Y.2"]}, ["X.1", "X.2"], ["Y.1", "Y.2"]
    out["turns"] = ask([turns(6, x, y[:1])], ALL, book=ends)
    out["turns, had"] = ask([turns(6, x, y[:1])], ALL + free(*x), book=ends)
    out["turns, too short"] = ask([turns(6, x, y)], ALL, book=ends, to="2027-2")
    out["turns, one by one"] = ask([turns(3, x, y)], EIGHT + NEAR, book={"1": [*x, *y, *general("G.1", "G.2", "G.4")], "2": [*x, *general("G.1", "G.2", "G.4")]}, to="2029-1", cap=3, seasonal=False)
    mixed = {**turns(3, [*x, "X.3"], y), "credits": 9}
    del mixed["groups"][1]["min_count"]
    out["turns, mixed"] = ask([mixed], EIGHT + FULL, book={"1": monday(*x, "X.3", *y)}, to="2029-1", seasonal=False)
    out["turns, two programs"] = ask([turns(3, ["W.5"], ["W.6"]), cert("옆", 12, ({"name": "하나", "min_count": 1}, ["W.7"]), ({"name": "둘", "min_credits": 9}, FIVE[:4]))], EIGHT + ge("G.1", "G.3") + other(82),
                                     book={"1": monday(*FIVE[:4]), "2": ["W.5", "W.6", "W.7"]}, to="2029-1", seasonal=False)
    three = {"picks": need("KA", "KC", "KD"), "grades": {"KA": 3, "KC": 4, "KD": 4}, "to": "2028-1", "cap": 6, **SENIOR}
    out["turns, both halves"] = ask([turns(3, x, y)], other(112), book={"1": [*mine("KA", "KC", "KD"), *x, *y], "2": [*x, *y]}, **three)
    out["turns, one half"] = ask([turns(3, x, y)], other(112), book={"1": [*mine("KA", "KC", "KD"), *x, *y], "2": [*mine("KD"), *x]}, **three)
    out["turns, room"] = ask([turns(3, x, y)], other(118), picks=need("KA", "KB"), book={"1": [*mine("KA", "KB"), *x], "2": [*mine("KB"), *x, *y]}, **LAST)
    out["turns and times"] = ask([turns(3, x, y)], other(121), picks=need("KA"), book={"1": [*mine("KA", when=MON), *monday(*x), *y], "2": [*x, *y]}, to="2027-2", seasonal=False)
    out["turns, picked"] = ask([turns(3, x, y[:1])], other(118), picks=need("KA", "KB"), book={"1": [*mine("KA", when=MON), *monday("X.2"), "Y.1"], "2": [*mine("KB", when=MON), "X.1", *monday("Y.1")]},
                               grades={"KA": 3, "KB": 4}, swaps={"X.2": "2027-2"}, **SENIOR)
    # 이 과정에 없는 과목을 먼저 수강할 인턴십
    intern = {**EACH, "prior": {"count": 2, "codes": ["Z.7", "Z.8", "Z.9"], "text": "먼저 2과목"}}
    out["internship"] = ask([cert("인턴", 9, (intern, ["X.1"]), FIVE[1:])], ALL, book={"1": ["X.2", "X.3"], "2": ["X.4", "X.5"], "S": ["X.1"], "W": ["X.1"]})
    out["internship, after"] = ask([cert("인턴", 9, (intern, ["X.1"]), FIVE[1:])], ALL, book={"1": ["X.2", "X.3"], "S": ["X.1"]}, **{"from": "2028-1", "to": "2028-1"})
    out["internship, over"] = ask([cert("인턴", 3, (intern, ["X.1"]))], other(121), picks=need("KA"), book={"1": [*mine("KA"), "X.1"]}, grades={"KA": 4}, **SENIOR)
    out["locked"] = ask([cert("잠김", 9, ({"name": "프로젝트", "min_count": 1, "only": {"programs": ["u"], "text": "다 전공생만"}}, x), FIVE[2:]), cert("다음", 9, FIVE)], ALL)
    return out


def making_room():
    """과정의 과목이 열리는 학기가 차 있어서 졸업 요건의 과목이 다른 학기로 비키는 학생"""
    out, x, y = {}, ["X.1", "X.2"], ["Y.1", "Y.2"]
    a, two = mine("A.1", "A.2"), {"names": {"A.1": "첫째", "A.2": "둘째"}, **LAST}
    out["room"] = ask([cert("비켜", 6, FIVE[:3])], EIGHT[2:] + FULL, book={"1": [*FIVE[:3], *a], "2": a}, **two)
    out["room, exercise"] = ask([cert("비켜", 6, FIVE[:3])], EIGHT[2:] + FULL, book={"1": [*FIVE[:3], *a], "2": a}, **{**two, "names": {"A.1": "회로이론", "A.2": "회로이론연습"}})
    out["room, choice first"] = ask([cert("비켜", 3, FIVE[:3])], EIGHT[1:7] + FULL, book={"1": [*FIVE[:3], a[0], "E.8:가"], "2": [a[0], "E.8:가"]}, names={"A.1": "첫째", "E.8": "여덟째"}, **LAST)
    out["room, moved back"] = ask([cert("비켜", 6, FIVE[:3])], EIGHT[2:] + FULL, book={"1": [*FIVE[:3], *a], "2": a}, moves={"A.1": "2028-1"}, **two)
    big = [*mine("A.1", when=":6"), a[1]]
    out["room, moved both"] = ask([cert("비켜", 6, FIVE[:3])], EIGHT[2:] + ge("G.1", "G.3") + other(94), book={"1": [*FIVE[:3], *big], "2": big}, moves={"A.1": "2028-1", "A.2": "2028-1"}, **{**two, "cap": 9})
    again = made(None, row("필수", "major_required", min_count=2, courses=[{**names("KA")[0], "times": 2}]))
    out["room, twice"] = ask([cert("비켜", 3, x)], other(121), picks=[[again, "single"]], book={"1": [*x, *mine("KA")], "2": mine("KA")}, **{**LAST, "from": "2027-2", "cap": 3})
    half = {**SENIOR, **LAST, "from": "2027-2"}
    out["room, held"] = ask([cert("하나", 3, y), cert("둘", 3, x)], other(112), picks=need("KA", "KB", "KC", "KD"), book={"1": [*mine("KA", "KD"), *x], "2": [*mine("KB", "KC", when=MON), *mine("KD"), *monday(*x), *y]},
                            grades={"KB": 3, "KC": 4, "KD": 4}, **half)
    out["room, narrow first"] = ask([one_each(y, x)], other(112), picks=need("KA", "KB", "KC", "KD"), book={"1": [*mine("KB"), *x, *y], "2": [*mine("KA", when=MON), *mine("KC", "KD"), *monday(*y)]},
                                    grades={"KA": 3, "KB": 4, "KC": 4, "KD": 4}, **half)
    out["room, chain"] = ask([cert("비켜", 6, FIVE[:3])], other(106), picks=need("KA", "KB", "KC", "KD", "KE", "KF"), book={"1": [*FIVE[:3], *mine("KA", when=":4"), *mine("KB", "KD", "KE")], "2": [*mine("KB", "KC", "KD", "KE"), *mine("KF", when=":2")]},
                             prereqs=[["KF", "KD", "required"], ["KF", "KB", "required"]], grades={"KA": 3, "KC": 3, "KD": 4, "KE": 4, "KF": 4}, cap=7, **SENIOR)
    out["room, picked"] = ask([cert("비켜", 3, x)], other(106), picks=need("KA", "KB", "KC", "KD", "KE", "KF", more=[whole(3)]), book={"1": [*x, *mine("KA", "KB", "KE", "KF"), *general("G.9")], "2": mine("KA", "KB", "KC", "KD", "KF")},
                              grades={"KA": 3, "KB": 3, "KC": 3, "KD": 3, "KE": 4, "KF": 4}, cap=6, swaps={"G.9": "2028-2"}, **SENIOR)
    out["room, summer"] = ask([cert("하나", 3, x), cert("둘", 3, y)], other(118), picks=need("KA", "KB"), book={"1": [*mine("KA", "KB"), *x], "2": [*mine("KB"), *y], "S": y}, **{**LAST, "seasonal": True})
    out["room, emptiest"] = ask([one_each(y, x)], other(115), picks=need("KA", "KC", "KE"), book={"1": [*mine("KA", "KC"), *y], "2": [*mine("KC", "KE", when=MON), *monday(*x)]}, prereqs=[["KC", "KA", "required"]], grades={"KE": 4}, **SENIOR)
    return out


def short_of_room():
    """남은 학기에 졸업 요건을 다 못 넣는 학생: 12학점을 더 수강할 수 있는데 15학점이나 18학점이 남았다(update294)"""
    two, seat, major = cert("둘", 6, (EACH, ["X.1", "X.4"])), cert("자리", 3, ["X.1", "X.2"]), [[made(None, total(39), *BASE[3:]), "single"]]
    areas = taught(*(row(n, "ge", min_count=1, courses=names(*cs)) for n, cs in (("가", ["G.1", "G.2"]), ("나", ["G.3", "G.9"]), ("다", ["G.5", "G.8"]))))
    open_ge = {"1": ["X.1", "X.2", *general("G.1", "G.2", "G.9")], "2": [*general("G.1", "G.2", "G.3", "G.5"), "G.8:나:교양:4"]}
    return {"short, general": ask([two], EIGHT + other(88), picks=taught(whole(9)), **LAST),
            "short, major": ask([two], EIGHT + own("E.2", "E.3") + ge("G.1", "G.3") + other(76), picks=major, **LAST),
            "short, free": ask([two], EIGHT + other(88), picks=taught(whole(3)), **LAST),
            "short, seat": ask([seat], EIGHT + other(91), picks=areas, book=open_ge, **LAST),
            "short, picked": ask([seat], EIGHT + other(91), picks=areas, book=open_ge, swaps={"G.9": "2028-2", "G.8": "2028-2"}, **LAST)}


def giving_way():
    """과목을 옮긴 다음에 과정 때문에 졸업 요건의 자리가 빠지는 학생(update295). 과학 과목은 4학점이라 한 학기(6학점까지)에 3학점 과목과 같이 못 들어간다"""
    science, four = row("과학", "ge", min_count=1, courses=[{**c, "credits": 4} for c in names("G.7", "G.8")]), ["G.7:나:교양:4", "G.8:나:교양:4"]
    seat, must = cert("자리", 3, FIVE), cert("꼭", 3, (EACH, ["X.1"]))
    first, a, start = [*four, *mine("A.1")], [*four, *mine("A.1", "A.2")], {**LAST, "from": "2027-2"}

    def one(prog, late=(), **kw):  # A.1 을 과학 과목의 자리가 있던 학기로 옮긴다
        return ask([prog], EIGHT[1:] + other(99), picks=taught(science), book={"1": [*first, *FIVE[:3]], "2": [*first, *late]}, moves={"A.1": "2028-2"}, **LAST, **kw)

    def two(*progs, x=2, y=3, moves={"A.2": "2028-2"}):  # A.2 를 옮기면 과학 과목은 X.1(x학점)과 Y.1(y학점)이 있는 학기에만 들어갈 수 있다
        return ask(list(progs), EIGHT[2:] + other(102 - x - y), picks=taught(science), book={"1": [*a, f"X.1:나:전선:{x}", f"Y.1:나:전선:{y}"], "2": a}, names={"A.1": "첫째", "A.2": "둘째"}, moves=moves, **start)

    small, large, like = cert("작은", 2, (EACH, ["X.1"])), cert("큰", 3, (EACH, ["Y.1"])), cert("같은", 2, (EACH, ["Y.1"]))
    ones = ["H.1:나:교양:1", "H.5:나:교양:1", *general("H.2", "H.3", "H.4", "G.1")]

    def picks(**swaps):  # 5학점인 교양 과정의 자리에서 차례로 고른다. H.1 과 H.5 는 1학점이다
        return ask([cert("작은 교양", 5, ["H.1", "H.2", "H.3", "H.4", "H.5"], ge=True)], EIGHT + other(103), picks=taught(whole(3)), book={"1": ones, "2": ones}, swaps={k.replace("_", "."): v for k, v in swaps.items()}, seasonal=False, cap=6)

    k = mine("KA", "KB", "KC")
    # 2학점인 KB 를 2학기로 옮기면 3학점 자리가 1학기로 가야 하는데, 거기 있던 1학점 자리가 2학기로 가야 들어간다
    three, single = row("세 학점", "ge", min_count=1, courses=names("G.7", "G.8")), row("한 학점", "ge", min_count=1, courses=[{**c, "credits": 1} for c in names("H.1", "H.5")])
    sizes = [*general("G.7", "G.8"), "H.1:나:교양:1", "H.5:나:교양:1", "KB:가:전필:2"]
    spread = ask([], other(118), picks=need("KA", "KB", "KC", more=[three, single]), book={"1": [k[0], *sizes], "2": [k[2], *sizes]}, moves={"KB": "2028-2"}, **LAST)
    # 1학점인 KB 를 옮기면 세 학점 자리가 빠진다. 과정이 없어도 자리들을 다시 놓아야 들어간다
    alone = ask([cert("한 학점", 1, (EACH, ["X.1"]))], other(118), picks=need("KA", "KB", "KC", more=[three, single]), book={"1": [k[0], *sizes[:4], "KB:가:전필:1", "X.1:나:전선:1"], "2": [k[2], *sizes[:4], "KB:가:전필:1"]}, moves={"KB": "2028-2"}, **LAST)
    # KB 를 KC 가 있는 학기로 옮기면 거기 있던 교양 자리가 빠진다. 3학점이 들어갈 곳은 KD 가 있는 학기의 전공 자리뿐이다
    dear = ask([], own("A.1", "A.2", *(f"E.{n}" for n in range(1, 9))) + other(82), picks=need("KA", "KB", "KC", "KD", more=[three, total(45)]), book={"1": ["KA:가:전필:4", "KB:가:전필:2", *sizes[:2]], "2": [*mine("KC", "KD"), *sizes[:2]]}, names={"KC": "차례 1", "KD": "차례 2"}, moves={"KB": "2027-2"}, **start)
    halves = ask([cert("나눔", 3, FIVE[:3])], EIGHT[1:] + other(99), picks=taught(science), book={"1": [*first, "X.1:나:전선:1", "X.2:나:전선:2", "X.3:나:전선:2"], "2": first}, swaps={"X.1": "2028-1"}, moves={"A.1": "2028-2"}, **LAST)
    general_first = ask([seat], EIGHT[1:] + other(96), chosen=["없음"], picks=taught(science, whole(7)), book={h: [*first, *general("G.1")] for h in "12"}, moves={"A.1": "2028-2"}, **LAST)
    return {"way, no program": one(seat, chosen=["없음"]), "way, general first": general_first, "way, slots again": spread, "way, alone again": alone, "way, major stays": dear, "way, no half": halves, "way, seat": one(seat, FIVE[3:]), "way, course": one(must), "way, closed seat": one(seat), "way, picked": one(seat, swaps={"X.1": "2028-1"}),
            "way, later": two(small, large), "way, earlier": two(large, small), "way, both": two(large, must, x=3),
            "way, either": two(small, like, y=2), "way, or other": two(like, small, y=2), "way, by hand": two(must, x=3, moves={"A.1": "2028-2", "A.2": "2028-1", "X.1": "2027-2"}),
            "way, not its fault": ask([seat], other(114), picks=need("KA", "KB", "KC", more=[science]), book={h: [*four, *k, *FIVE] for h in "12"}, moves={"KB": "2028-1", "KC": "2028-2"}, **start),
            "way, filled again": ask([seat], EIGHT[2:] + other(94), picks=taught(science), book={"1": [*a, *FIVE], "2": a}, names={"A.1": "첫째", "A.2": "둘째"}, moves={"A.1": "2028-2"}, **start),
            "way, small pick": picks(H_2="2027-1", H_1="2028-1", H_3="2027-2"), "way, small picks": picks(H_1="2028-1", H_5="2028-1", H_2="2027-1", H_3="2027-2"), "way, small, full": picks(H_2="2027-1", H_3="2027-2", H_1="2028-1")}


def timed():
    """시간이 겹치는 과목들, 외국어로 진행하는 과목, 편람의 학점"""
    out, x, y = {}, ["X.1", "X.2"], ["Y.1", "Y.2"]
    out["times"] = ask([cert("시간", 6, FIVE[:3])], ALL, book={"1": monday(*FIVE[:3])}, to="2027-2")
    out["times, two years"] = ask([cert("시간", 6, FIVE[:3])], ALL, book={"1": monday(*FIVE[:3])})
    out["times, one way"] = ask([one_each(x, y)], ALL, book={"1": [*monday("X.1", *y), "X.2:나:전선:3:1@540"]}, to="2027-2")
    out["times, room"] = ask([cert("시간", 3, x)], other(106), picks=need("KP", "KQ", "KR"), book={"1": [*mine("KP", when=":3:0@480"), *mine("KQ", when=":3:0@600"), *mine("KR", when=MON), *monday(*x)], "2": mine("KP", "KQ", "KR")},
                             grades={"KP": 4, "KQ": 4, "KR": 3}, **SENIOR)
    out["times, picked"] = ask([cert("시간", 3, x)], EIGHT + ge("G.3") + other(97), book={"1": [f"G.1:나:교양{MON}", *monday(*x)], "2": general("G.1")}, swaps={"G.1": "2028-1"}, **{**LAST, "cap": 18})
    out["fewest first"] = ask([cert("적은 것", 6, ["X.3", "E.6", "X.4"])], own("A.2", "E.1", "E.2", "E.4", "E.5", "E.7", "E.8") + FULL, book={"1": ["E.6:가"], "2": ["X.3"], "W": ["X.4"]})
    # E.8 의 월요일 분반만 외국어로 진행한다
    out["sections"] = ask([cert("시간", 3, x)], EIGHT[:7] + FULL, picks=[[FOREIGN, "single"]], spoken=["E.8"], book={"1": ["E.8:가:전선:3:0@540/1@540", *monday(*x)]}, to="2027-2", seasonal=False)
    out["foreign, seat"] = ask([cert("교양 과정", 3, ["G.1", "G.2"], ge=True)], EIGHT + ge("G.3") + other(100), picks=[[FOREIGN, "single"]], spoken=["G.1"], to="2027-2")
    out["no other course"] = ask([cert("앞", 6, ({"name": "하나", "min_credits": 6}, FIVE[:3])), cert("뒤", 3, FIVE[1:3])], EIGHT + FULL)
    out["credits now"] = ask([cert("적음", 6, ({"name": "하나", "min_credits": 3}, x), ({"name": "둘", "min_count": 1}, y[:1]))], EIGHT + FULL, book={h: [*x, "Y.1:나:전선:1"] for h in "12"})
    return out


def run(asked, tmp):
    (tmp / "cases.json").write_text(json.dumps(asked, ensure_ascii=False), encoding="utf-8")
    p = subprocess.run(["node", str(ROOT / "tests" / "certificate_roadmap_runner.mjs"), str(ROOT), str(tmp / "cases.json")], capture_output=True, text=True, encoding="utf-8", timeout=600)
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


@pytest.fixture(scope="module")
def got(tmp_path_factory):
    return run(cases(), tmp_path_factory.mktemp("roads"))


def seats(x):
    """과정의 자리: (학기, 줄, 학점, 과목 수, 고를 과목)"""
    return [(s["term"], s["row"], s["credits"], s["count"], "".join(c.split(".")[1] for c in s["options"])) for s in x["seats"] if s.get("cert")]


def shown(x):
    """과정의 자리: (자리의 종류, 학기, 학점, 고를 과목)"""
    return [(s["kind"], s["term"], s["credits"], " ".join(s["options"])) for s in x["seats"] if s.get("cert")]


def spots(x):
    """과정의 자리: (학기, 고를 과목)"""
    return [(s["term"], " ".join(s["options"])) for s in x["seats"] if s.get("cert")]


def where(x):
    """로드맵의 과목: 번호 → 학기"""
    return {c: y["term"] for c, y in x["courses"].items()}


def plain_ge(x):
    """과정이 안 쓰는 교양 자리: (줄, 학점)"""
    return [(s["name"], s["credits"]) for s in x["seats"] if s["kind"] == "ge" and not s.get("cert")]


def put(x):
    """과목으로 넣은 과정의 과목: 번호 → 학기"""
    return {c: y["term"] for c, y in x["courses"].items() if y["kind"] == "cert"}


def also(x):
    """졸업 요건으로 넣었는데 과정에도 쓰는 과목: 번호 → 과정"""
    return {c: y["also"] for c, y in x["courses"].items() if "also" in y}


def fine(x, *names):
    """과정을 다 넣었고, 그대로 수강하면 차고, 졸업 요건은 과정이 없을 때보다 나쁘지 않다"""
    assert x["left"] == [] and x["ok"] and x["degree"][0] == x["degree"][1] and not any(x["slotsLeft"].values())
    assert {n: x["after"][n] for n in names} == dict.fromkeys(names, "충족")


@node
def test_a_program_gets_seats(got):
    """목록에서 고르는 학점은 과정 이름의 일선 자리로, 꼭 들어야 하는 과목은 과목으로 넣는다. 자리에는 아직 넣지 않은 목록의 과목이 나온다"""
    terms = ["2027-1", "2027-2", "2028-1", "2028-2"]
    x = got["seats"]
    assert seats(x) == [(t, "all", 3, 1, "12345") for t in terms] and put(x) == {} and x["credits"] == 12 and x["base"]["free"] == 9  # 일반선택 9학점을 쓰고 3학점을 더 수강한다
    assert all(s["kind"] == "free" and s["name"] == s["program"] == "자유" for s in x["seats"])  # 지어낸 과정은 id 도 이름이다
    fine(x, "자유")
    x = got["some"]
    assert seats(x) == [(t, "all", 3, 1, "2345") for t in terms[:3]]
    fine(x, "자유")
    x = got["each"]
    assert put(x) == {"X.1": "2027-1", "X.4": "2027-2"} and seats(x) == [(t, "all", 3, 1, "235") for t in terms[2:]]
    assert {(c["cls"], c["label"], c["cert"], c["credits"]) for c in x["courses"].values()} == {("일선", "꼭", True, 3)} and x["counts"] == x["base"]["counts"]  # 요건 과목 수에는 들지 않는다
    fine(x, "꼭")
    for name, want in (("all needed", ["X.1", "X.2", "X.4"]), ("sizes", ["X.1", "X.3", "X.4"])):  # 하나라도 빼면 못 채우는 과목들
        assert sorted(put(got[name])) == want and seats(got[name]) == [], name
    fine(got["all needed"], "셋")
    fine(got["sizes"], "크기")
    x = got["done"]  # 이미 다 채운 과정은 로드맵을 바꾸지 않는다
    assert x["road"] == [] and x["same"] and x["after"] == {"자유": "충족"}


@node
def test_seats_are_where_courses_open(got):
    """자리는 목록의 과목이 열리는 학기에만 둔다. 계절학기에만 열리는 과목도 넣는다"""
    assert [(t, n) for t, _, n, *_ in seats(got["one half"])] == [("2027-2", 6), ("2028-2", 6)]
    assert put(got["season"]) == {"X.1": "2027-S", "X.2": "2027-S", "X.4": "2027-2"}
    assert seats(got["season seats"]) == [("2027-S", "all", 6, 2, "1234"), ("2027-2", "all", 3, 1, "1234")]
    for name, program in (("one half", "자유"), ("season", "계절"), ("season seats", "계절")):
        fine(got[name], program)


@node
def test_credits_of_seats(got):
    """자리의 학점은 고를 과목의 학점이고, 채울 학점보다 작은 과목도 목록에 나온다. 학점을 모르는 과목은 3학점으로 본다"""
    assert seats(got["four credits"]) == [("2027-1", "all", 4, 1, "1234"), ("2027-2", "all", 4, 1, "1234")] and seats(got["bigger"]) == [("2027-1", "all", 3, 1, "14")]
    x = got["ge little left"]  # 교양 학점은 1학점이 남았지만 고를 과목은 3학점이다
    assert shown(x) == [("ge", "2028-1", 3, "H.3 H.4")] and x["credits"] == x["base"]["free"] + x["base"]["ge"] == 13
    assert shown(got["ge small ones"]) == [("free", "2027-2", 3, "L.2 X.4 K.1")]
    x = got["rare"]
    assert put(x) == {"U.9": "2027-1", "X.4": "2027-2", "X.1": "2028-1"} and x["courses"]["U.9"]["credits"] == 3
    x = got["credits now"]  # 목록에는 3학점인 Y.1 이 지금 편람에서는 1학점이다: X.1 과 X.2 가 다 있어야 6학점이 찬다
    assert sorted(put(x)) == ["X.1", "X.2", "Y.1"] and x["courses"]["Y.1"]["credits"] == 1 and x["left"] == [] and x["after"] == {"적음": "충족"}
    for name, program in (("four credits", "네 학점"), ("bigger", "크기"), ("ge little left", "교양 과정"), ("ge small ones", "교양 과정"), ("rare", "드묾")):
        fine(got[name], program)


@node
def test_courses_of_the_major(got):
    """12학점 이상인 과정은 전공과 3학점까지 겹친다. 부전공과는 겹치지 않는다. 내 전공이 아닌 과목이 하나는 있어야 한다"""
    for name, n in (("overlap", 9), ("small", 9)):  # 12학점 과정은 전공필수 A.1 이 겹쳐서, 9학점 과정은 겹치지 못해서 9학점을 더 넣는다
        assert sum(c for _, _, c, *_ in seats(got[name])) == n and got[name]["credits"] == 24 + n, name
        assert [s["group"] for s in got[name]["seats"] if s["row"] == "own"] == ["내 전공이 아닌 과목"] and next(o for _, r, *_, o in seats(got[name]) if r == "own") == "12"
        fine(got[name], "섞임")
    assert (got["overlap"]["road"][0][2], got["small"]["road"][0][2]) == (3, 0)
    x = got["lapped"]  # 이미 수강한 A.1 이 3학점을 겹쳤다: 남은 전공필수 A.2 는 더 겹치지 못한다
    assert put(x).keys() == {"X.1", "X.2", "X.3"} and "A.2" in x["courses"] and also(x) == {}
    fine(x, "겹침")
    x = got["minor"]
    assert sorted(put(x)) == ["M.2", "X.1", "X.2", "X.4"] and x["courses"]["M.1"]["kind"] == "choice" and x["courses"]["M.1"]["label"].endswith("부전공 필수")
    fine(x, "부")
    x = got["only mine"]  # 전공으로 수강한 9학점이 다 차 있어도 다른 학과 과목이 하나 있어야 한다. 그만큼 모자라는 전공 학점은 전공 자리로 채운다
    assert x["road"][0][1] == 9 and seats(x) == [("2028-2", "own", 3, 1, "14")] and [(s["kind"], s["credits"]) for s in x["seats"] if not s.get("cert")] == [("major", 3)]
    fine(x, "내 것")
    x = got["only mine, one other"]
    assert list(put(x)) == ["X.1"] and seats(x) == []
    fine(x, "내 것")


@node
def test_the_major_leaves_courses_for_the_program(got):
    """전공이 여럿 가운데 고를 때는 과정에 꼭 필요한 과목을 남긴다. 겹칠 수 있는 학점만큼은 전공이 먼저 고르고, 이미 다 찬 과정은 보지 않는다"""
    def kinds(x, *codes):
        return [(x["courses"][c]["kind"], x["courses"][c]["cls"]) for c in codes]

    x = got["leave list"]  # 전공필수 A.1 이 3학점을 겹쳐서 E.1 은 일반선택으로 쓴다. 전공은 E.2 를 고른다
    assert kinds(x, "E.1", "E.2") == [("cert", "일선"), ("choice", "전선")] and x["credits"] == 33
    fine(x, "남김")
    x = got["leave sum"]  # 전공 학점이 E.4 를 먼저 골라 겹치고 E.5 는 남긴다
    assert kinds(x, "E.4", "E.5") == [("elective", "전선"), ("cert", "일선")] and x["credits"] == 33
    fine(x, "남김")
    x = got["leave none"]
    assert x["rest"] and x["courses"]["E.1"]["kind"] == "choice"
    x = got["pick what the major lists"]  # 과정의 자리에서 고른 E.1 은 전공이 또 고르지 않는다
    assert kinds(x, "E.1", "E.2") == [("cert", "일선"), ("choice", "전선")] and put(x) == {"E.1": "2027-1", "X.1": "2028-1"} and x["courses"]["E.1"]["list"] == ["E.3"]
    fine(x, "전공과")


@node
def test_courses_used_twice(got):
    """졸업 요건으로 넣은 과목이 과정에도 쓰이면 과정 이름이 붙는다. 과정 때문에 넣은 과목과 넣지 못한 과정에는 붙지 않는다"""
    want = {"overlap": {"A.1": "섞임"}, "leave none": {"A.1": "다 참"}, "leave sum": {"E.4": "남김"}, "two, one lap": {"A.1": "먼저"}, "ge picked": {"G.3": "교양 과정"}, "ge last seat": {"H.1": "교양 과정"}}
    assert {name: also(got[name]) for name in want} == want
    for name in ("small", "minor", "not ge, picked", "ge not needed", "pick away", "ge two of two, for another"):
        assert also(got[name]) == {}, name
    assert got["ge not needed"]["courses"]["G.3"]["label"] == "꼭 교양"  # 과정은 X.1 로 이미 찬다


@node
def test_courses_a_program_cannot_use(got):
    """이제 들을 수 없는 과목, 트랙과 교직에 쓴 과목은 과정에 쓰지 않는다"""
    assert sorted(put(got["barred"])) == ["X.2", "X.3", "X.4", "X.5"]
    x = got["track"]
    assert sorted(put(x)) == ["X.2", "X.4", "X.5"] and (x["courses"]["X.1"]["kind"], x["courses"]["X.1"]["label"]) == ("choice", "트랙")
    x = got["teaching"]
    assert sorted(put(x)) == ["X.1", "X.2", "X.4"] and x["courses"]["P.1"]["label"] == "교직"
    for name, program in (("barred", "자유"), ("track", "트랙과"), ("teaching", "교직과")):
        fine(got[name], program)


@node
def test_groups_of_a_program(got):
    """묶음마다 정한 과목 수와 학점을 채우고, 묶음의 상한을 넘겨 두지 않는다"""
    x = got["groups"]
    assert [(r, o) for _, r, _, _, o in seats(x)] == [("0", "12"), ("1", "345"), ("1", "345"), ("all", "12345")] and [s["group"] for s in x["seats"]] == ["기초", "심화", "심화", None]
    fine(x, "묶음")
    x = got["at most"]
    assert sorted(put(x)) == ["X.3", "X.4", "X.5"] and [(r, n, o) for _, r, _, n, o in seats(x)] == [("all", 1, "12")]
    fine(x, "하나만")
    x = got["no help"]  # 전공필수 A.1 은 상한이 찬 묶음의 과목이라 보탬이 없다. 겹치는 3학점은 A.2 가 쓴다
    assert [(r, o) for _, r, _, _, o in seats(x)] == [("all", "2345")] * 2 and x["credits"] == 30
    fine(x, "하나만")


@node
def test_caps_of_groups(got):
    """상한이 찬 묶음의 과목은 자리의 목록에도, 고른 과목을 바꿀 목록에도 나오지 않는다"""
    x = got["cap picked"]
    assert x["courses"]["X.1"]["list"] == ["X.2", "X.4", "X.5", "X.6"] and x["courses"]["X.3"]["list"] == ["X.4", "X.5", "X.6"] and [o for *_, o in seats(x)] == ["456"] * 2
    assert [o for *_, o in seats(got["cap credits"])] == ["3456"] * 3
    for name in ("cap terms", "cap terms, credits"):  # 1학기에는 X.1 과 X.2 만 열리는데 둘 가운데 하나만 쓴다
        assert [t for t, *_ in seats(got[name])] == ["2027-1", "2027-2", "2028-2"], name
    assert [t for t, *_ in seats(got["cap turns"])] == ["2027-1", "2027-2"] and got["cap turns"]["left"] == []  # 2학기의 과목은 모두 그 묶음이라 1학기에서 X.3 이나 X.7 을 고르면 된다
    assert sorted(put(got["cap big"])) == ["X.2", "X.3", "X.4", "X.5"] and sorted(put(got["cap other"])) == ["E.10", "E.11", "X.1"]
    for name, program in (("cap picked", "하나만"), ("cap credits", "셋까지"), ("cap terms", "하나만"), ("cap terms, credits", "셋까지"), ("cap big", "큰 것"), ("cap other", "남의 것")):
        fine(got[name], program)


@node
def test_why_a_program_is_left_out(got):
    """까닭: 필수 과목이 열리지 않는 것, 내 전공 과목뿐인 것, 과목을 다른 요건에 쓴 것, 그 밖에는 열리는 과목이 모자란 것"""
    for name, (_, credits, why) in whys().items():
        x = got[name]
        assert [y[1:] for y in x["left"]] == [[credits, why, True]] and x["rest"] and not put(x) and not seats(x), name
    assert [got[name]["left"][0][0] for name in ("mine", "closed")] == ["모두 전공 과정", "안 열리는 트랙"]


@node
def test_all_or_nothing(got):
    """다 넣지 못하는 과정은 하나도 넣지 않고 넣지 못한 과목에 한 줄만 둔다. 나머지 로드맵은 과정을 안 고른 것과 같다"""
    few, full = "남은 학기에 열리는 과목이 모자라요", "학기당 최대 학점까지 다 찼어요"
    for name, line in (("few", ["모자람 과정", 12, few, True]), ("full", ["자유 과정", 12, full, True]), ("clash", ["꼭 과정", 12, "X.1: A.1 수업과 시간이 겹쳐요", True]), ("clash and full", ["꼭 과정", 12, full, True])):
        x = got[name]
        assert x["left"] == [line] and x["rest"] and not put(x) and not seats(x) and x["ok"], name
    x = got["graduate"]  # 대학원 과목은 넣지 않는다
    assert sorted(put(x)) == ["X.1", "X.2", "X.4"] and seats(x) == [] and got["graduate needed"]["left"] == [["대학원 과정", 12, few, True]]
    x = got["late degree"]  # 못 넣은 과정 때문에 졸업을 못 한다고 하거나 졸업할 수 있는 학기를 미루지 않는다
    assert x["ok"] is False and x["later"] == ["2029-1", "2029-1"] and [y[0] for y in x["left"]] == ["A.1", "모자람 과정"] and x["rest"]
    x = got["clash, sum"]  # A.1 과 시간이 겹치는 E.4 는 과정 때문에 앞에 두었어도 전공이 다시 고르지 않는다
    assert x["courses"]["E.5"]["kind"] == "elective" and "E.4" not in x["courses"] and [(t, r, c) for t, r, c, *_ in seats(x)] == [("2028-1", "all", 6), ("2028-2", "all", 3), ("2028-2", "own", 3)]
    fine(x, "부딪힘")


@node
def test_two_programs(got):
    """과목 하나는 한 과정에만 쓴다. 먼저 고른 과정이 먼저고, 다음 과정은 남은 과목으로 채운다"""
    x = got["two"]
    assert x["left"] == [["다음 과정", 9, "다른 요건을 채우고 나면 과목이 모자라요", True]] and len(seats(x)) == 3 and x["after"] == {"먼저": "충족", "다음": "9학점 남음"}
    for name in ("two, enough", "two, shared"):
        x = got[name]
        assert {c: y["label"] for c, y in x["courses"].items()} == {"X.1": "먼저", "X.2": "먼저", "X.3": "먼저", "X.4": "다음", "X.5": "다음", "X.6": "다음"}, name
        fine(x, "먼저", "다음")
    x = got["two, taken"]  # 먼저 고른 과정이 이미 쓴 X.3 은 자리에도 안 나온다
    assert sorted(put(x)) == ["X.4", "X.5", "X.6"] and seats(x) == []
    fine(x, "먼저", "다음")
    x = got["two, rest shared"]  # X.2 와 X.3 은 두 과정이 하나씩 쓴다: 어느 쪽이 무엇을 쓸지는 고르게 둔다
    assert {c: y["label"] for c, y in x["courses"].items()} == {"X.1": "먼저", "X.4": "다음"} and sorted((s["name"], *s["options"]) for s in x["seats"]) == [("다음", "X.2", "X.3"), ("먼저", "X.2", "X.3")]
    fine(x, "먼저", "다음")
    x = got["two, one lap"]  # 전공필수 A.1 은 먼저 고른 과정과만 겹친다
    assert sorted(put(x)) == ["Y.1", "Y.2", "Y.3", "Y.4"] and len(seats(x)) == 3 and x["credits"] == 45
    fine(x, "먼저", "다음")


@node
def test_a_full_plan(got):
    """남은 학기가 꽉 차면 과정의 과목이 열리는 학기를 먼저 준다"""
    x = got["exact"]
    assert x["terms"] == {"2028-1": 6, "2028-2": 6} and sum(c for _, _, c, *_ in seats(x)) == 9
    fine(x, "아홉")
    x = got["ahead"]  # X.1 과 X.2 는 1학기에만 열린다: 교양 자리가 2학기로 간다
    assert put(x) == {"X.1": "2028-1", "X.2": "2028-1", "X.4": "2028-2"} and [(s["term"], s["kind"]) for s in x["seats"]] == [("2028-2", "ge")]
    fine(x, "앞")
    x = got["ahead seats"]  # 자리도 같다
    assert [(t, c, n) for t, _, c, n, _ in seats(x)] == [("2028-1", 6, 2), ("2028-2", 3, 1)] and [s["term"] for s in x["seats"] if s["kind"] == "ge"] == ["2028-2"]
    fine(x, "앞자리")
    x = got["high grades"]  # 높은 학년의 과목도 과정이 목표까지 차도록 넣는다
    assert put(x) == {"X.1": "2027-1"} and [(t, o) for t, *_, o in seats(x)] == [("2027-1", "234"), ("2027-2", "234")]
    fine(x, "높은 학년")


@node
def test_a_short_plan_keeps_its_slots(got):
    """목표까지 졸업 요건을 다 못 넣는 로드맵에서는 못 넣은 학점의 합이 그대로여도 과정이 교양이나 전공 자리를 밀어냈을 수 있다: 과정의 학점은 일반선택으로도 세어져서 못 넣은 일반선택이 그만큼 준다.
    그런 과정은 넣지 않는다. 놓여 있던 일반선택 자리만 내준다(update294)"""
    full = "학기당 최대 학점까지 다 찼어요"
    for name, kind in (("short, general", "ge"), ("short, major", "major")):
        x = got[name]
        assert x["left"] == [["둘 과정", 6, full, True]] and x["rest"] and not put(x) and x["slotsLeft"] == {"ge": 0, "major": 0, "free": 6}, name
        assert sum(s["credits"] for s in x["seats"] if s["kind"] == kind) == 9, name
    x = got["short, free"]
    assert x["left"] == [] and sorted(put(x)) == ["X.1", "X.4"] and x["slotsLeft"] == {"ge": 0, "major": 0, "free": 6} and x["degree"][0] == x["degree"][1] == [0, 6, 0]
    # 4학점인 G.8 과 1학기에만 열리는 G.9 를 고르면 과정의 자리와 교양 자리 가운데 하나만 남는다
    x, y = got["short, seat"], got["short, picked"]
    assert x["left"] == [] and spots(x) == [("2028-1", "X.1 X.2")] and x["slotsLeft"] == {"ge": 0, "major": 0, "free": 3}
    assert y["not"] == [] and y["left"] == [["자리 과정", 3, full, True]] and y["slotsLeft"] == {"ge": 0, "major": 0, "free": 3} and [(s["name"], s["term"]) for s in y["seats"] if s["kind"] == "ge"] == [("가", "2028-1")]


@node
def test_a_program_gives_way_after_a_move(got):
    """과목을 옮긴 다음에 과정 때문에 졸업 요건의 자리가 빠지면 과정이 비킨다: 과정의 자리를 다른 학기로 보내고, 그래도 안 되면 과정을 뺀다(update295, QA 12/31)"""
    full, ge_at = "학기당 최대 학점까지 다 찼어요", lambda x: [(s["term"], s["credits"]) for s in x["seats"] if s["kind"] == "ge"]
    x = got["way, no program"]  # 과정이 없어도 아무 과목이나 되는 자리가 막고 있으면 비킨다
    assert ge_at(x) == [("2028-1", 4)] and [(s["term"], s["credits"]) for s in x["seats"] if s["kind"] == "free"] == [("2028-2", 3)] and x["ok"]
    x = got["way, general first"]  # 남은 자리는 교양 총 학점의 자리가 일반선택 자리보다 먼저 쓴다. 일반선택 3학점은 빈 2학점에 나눠 든다(update301)
    assert ge_at(x) == [("2028-1", 4), ("2028-2", 3)] and x["slotsLeft"] == {"ge": 0, "major": 0, "free": 1}
    x = got["way, slots again"]  # 막고 있는 것이 정해진 자리여도 그 자리가 다른 학기로 가면 다 들어간다
    assert ge_at(x) == [("2028-1", 3), ("2028-2", 1)] and where(x) == {"KA": "2028-1", "KB": "2028-2", "KC": "2028-2"} and x["ok"]
    x = got["way, alone again"]
    assert ge_at(x) == [("2028-1", 3), ("2028-2", 1)] and x["left"] == [["한 학점 과정", 3, full, True]] and x["ok"]
    x = got["way, major stays"]  # 교양 자리를 넣으려고 전공 자리를 빼지는 않는다
    assert ge_at(x) == [] and x["slotsLeft"] == {"ge": 3, "major": 0, "free": 0} and [(s["term"], s["credits"]) for s in x["seats"]] == [("2028-2", 3)]
    x = got["way, no half"]  # 고른 X.1 은 빼지 않으니 과정의 남은 자리도 그대로 둔다
    assert put(x) == {"X.1": "2028-1"} and spots(x) == [("2028-1", "X.2 X.3")] and x["left"] == x["not"] == [] and x["slotsLeft"]["ge"] == 4
    x = got["way, seat"]
    assert ge_at(x) == [("2028-1", 4)] and spots(x) == [("2028-2", " ".join(FIVE))]
    fine(x, "자리")
    for name in ("course", "closed seat"):  # 1학기에만 열리는 과목은 갈 학기가 없다
        x = got[f"way, {name}"]
        assert x["left"] == [[{"course": "꼭 과정", "closed seat": "자리 과정"}[name], 3, full, True]] and ge_at(x) == [("2028-1", 4)] and x["ok"] and not put(x) and not spots(x), name
    for name in ("later", "earlier"):  # 작은 과정만 빼서는 자리가 안 난다: 언제 골랐든 큰 과정만 뺀다
        x = got[f"way, {name}"]
        assert put(x) == {"X.1": "2028-1"} and x["left"] == [["큰 과정", 3, full, True]] and ge_at(x) == [("2028-1", 4)] and x["ok"], name
    x = got["way, both"]
    assert put(x) == {} and [y[0] for y in x["left"]] == ["큰 과정", "꼭 과정"] and ge_at(x) == [("2028-1", 4)] and x["ok"]
    for name, code, gone in (("either", "X.1", "같은 과정"), ("or other", "Y.1", "작은 과정")):  # 어느 것을 빼도 되면 나중에 고른 과정을 뺀다
        x = got[f"way, {name}"]
        assert put(x) == {code: "2028-1"} and [y[0] for y in x["left"]] == [gone] and ge_at(x) == [("2028-1", 4)] and x["ok"], name
    for name, term in (("picked", "2028-1"), ("by hand", "2027-2")):  # 직접 고르거나 옮긴 과목은 빼지 않는다
        x = got[f"way, {name}"]
        assert put(x) == {"X.1": term} and x["not"] == x["left"] == [] and x["slotsLeft"]["ge"] == 4, name
    x = got["way, not its fault"]  # 과정을 빼도 자리가 안 난다: 과정의 자리도 제자리에 둔다
    assert spots(x) == [("2028-1", " ".join(FIVE))] and x["left"] == [] and x["slotsLeft"]["ge"] == 4
    x = got["way, filled again"]  # 1학기의 자리를 과학 과목이 쓰면 과정의 자리가 갈 곳이 없다: 그 학점까지 일반선택 자리로 다 넣는다
    assert [y[0] for y in x["left"]] == ["자리 과정"] and not spots(x) and ge_at(x) == [("2028-1", 4)] and sum(s["credits"] for s in x["seats"] if s["kind"] == "free") == 8 and x["ok"]


@node
def test_an_earlier_pick_stays_when_a_later_one_fills_the_program(got):
    """먼저 고른 1학점 과목은 나중에 고른 과목만으로 과정이 차도 남는다. 과정이 찬 다음에 고른 것만 넣지 않는다(update295, QA 12/31: 먼저 고른 과목이 말없이 사라졌다)"""
    x = got["way, small pick"]
    assert put(x) == {"H.1": "2028-1", "H.2": "2027-1", "H.3": "2027-2"} and x["not"] == [] and not spots(x)
    x = got["way, small picks"]
    assert sorted(put(x)) == ["H.1", "H.2", "H.3", "H.5"] and x["not"] == []
    x = got["way, small, full"]
    assert sorted(put(x)) == ["H.2", "H.3"] and x["not"] == [["H.1", None]]


@node
def test_general_education(got):
    """학부대학의 과정은 교양 자리도 채운다. 다른 과정에 쓴 교양 과목은 교양 학점이 되지 않는다"""
    x = got["ge"]  # 영역 자리에 맞는 과목은 G.1 하나다
    assert put(x) == {"G.1": "2027-1"} and x["courses"]["G.1"]["cls"] == "교양" and shown(x) == [("ge", "2027-2", 3, "G.3 G.4"), ("free", "2028-1", 3, "G.3 G.4 X.1 X.4")] and plain_ge(x) == []
    assert x["credits"] == x["base"]["free"] + x["base"]["ge"] == 15 and {tuple(s["general"]) for s in x["seats"] if s.get("cert")} == {("G.3", "G.4")}  # 교양 과목은 교양으로 들어간다
    fine(x, "교양 과정")
    x = got["not ge"]
    assert [(k, c) for k, _, c, _ in shown(x)] == [("free", 3)] * 3 and sum(c for _, c in plain_ge(x)) == 6 and not any(s["general"] for s in x["seats"] if s.get("cert"))
    assert x["left"] == [] and x["ok"]
    for name, cls, slots in (("ge needed", "교양", 1), ("not ge, needed", "일선", 2)):  # 꼭 들어야 하는 교양 과목
        x = got[name]
        assert (x["courses"]["G.3"]["kind"], x["courses"]["G.3"]["cls"]) == ("cert", cls) and len(plain_ge(x)) == slots, name
        assert x["left"] == [] and x["ok"]
    x = got["ge picked"]  # 고른 교양 과목은 교양 학점도 채우고 과정도 채운다
    assert x["courses"]["G.3"]["cls"] == "교양" and x["credits"] == 15 and put(x) == {"G.1": "2027-1"} and shown(x) == [("free", "2028-1", 3, "G.4 X.1 X.4")]
    x = got["not ge, picked"]  # 교양 자리에서 고른 과목은 다른 과정에 쓰지 않는다
    assert x["courses"]["G.3"]["cls"] == "교양" and [(k, c) for k, _, c, _ in shown(x)] == [("free", 3)] * 3 and x["left"] == []


@node
def test_a_program_leaves_the_slot_with_a_lab(got):
    """이론과 실험이 한 자리인 교양 줄에서도 과정의 과목은 제 자리만 쓴다(update301): 과학 4학점은 그대로 남고 일반선택을 더 쓰지 않는다"""
    x = got["ge beside a lab"]
    assert shown(x) == [("ge", "2028-1", 3, "K.1 K.2")] and plain_ge(x) == [("과학", 4)]
    fine(x, "교양 과정")


@node
def test_a_seat_without_a_choice_is_a_course(got):
    """교양 자리에 맞는 과목이 꼭 고를 만큼만 남으면 자리 대신 그 과목을 넣는다(디자인 12/31)"""
    x = got["ge two of two"]
    assert put(x) == {"K.2": "2027-2", "K.4": "2028-2"} and {(y["cls"], y["label"], y["credits"]) for y in x["courses"].values()} == {("교양", "교양 과정", 3)} and shown(x) == plain_ge(x) == []
    fine(x, "교양 과정")
    x = got["ge two of two, prereq"]  # K.4 의 선이수도 같이 넣는다
    assert put(x) == {"L.1": "2027-1", "K.2": "2027-2", "K.4": "2028-2"} and shown(x) == plain_ge(x) == []
    fine(x, "교양 과정")
    x = got["ge two of two, other picked"]  # X.1 을 고르면 교양 자리의 과목 하나로 찬다
    assert put(x) == {"X.1": "2027-1", "K.2": "2027-2"} and x["courses"]["X.1"]["list"] == ["K.4"] and shown(x) == [] and plain_ge(x) == [("열쇠", 3)]
    fine(x, "교양 과정")
    x = got["ge two of two, for another"]  # 다음 과정의 자리에서 K.2 를 골랐다
    assert {c: (y["label"], y["cls"]) for c, y in x["courses"].items()} == {"K.2": ("나", "일선"), "K.3": ("교양 과정", "교양"), "K.4": ("교양 과정", "교양")} and plain_ge(x) == [("열쇠", 3)] and x["not"] == []
    fine(x, "교양 과정", "나")
    x = got["ge two of three"]
    assert shown(x) == [("ge", t, 3, "K.1 K.2 K.4") for t in ("2027-2", "2028-2")] and put(x) == {} and plain_ge(x) == []
    fine(x, "교양 과정")
    x = got["no other course"]  # X.2 와 X.3 은 두 과정의 자리에 하나씩 쓰여서 X.1 은 바꿀 과목이 없다
    assert put(x) == {"X.1": "2027-1"} and "list" not in x["courses"]["X.1"] and sorted(o for _, o in spots(x)) == ["X.2 X.3"] * 2
    fine(x, "앞", "뒤")


@node
def test_general_education_rows(got):
    """과정의 과목이 교양 자리를 꼭 맞게 채울 때만 그 자리를 쓴다. 갈래로 고르는 줄은 건드리지 않는다"""
    x = got["ge wide"]  # K.1 은 1학점이라 열쇠에 쓰면 넓은 줄이 덜 찬다
    assert put(x) == {"K.3": "2027-2"} and x["courses"]["K.3"]["cls"] == "교양" and shown(x) == [] and plain_ge(x) == [("넓은 줄", 3)] * 2
    x = got["ge paths"]
    assert shown(x) == [("free", "2028-2", 3, "H.3 X.1")] and plain_ge(x) == [("수학", 3)] * 2
    x = got["ge small ones"]
    assert plain_ge(x) == [("교양 학점", 3)] * 4
    x = got["ge closed seats"]  # 넓은 줄에 맞는 K.1 과 L.1 은 1학기에만 열린다
    assert shown(x) == [("ge", "2027-1", 3, "L.1 K.1")] and plain_ge(x) == [("넓은 줄", 3)] * 2 and x["terms"] == {"2027-1": 9, "2027-2": 6}
    x = got["ge last seat"]  # 2028-1 의 자리에서 고르면 그 자리만 없어진다
    assert x["courses"]["H.1"]["term"] == "2028-1" and shown(x) == [("ge", t, 3, "H.2 H.3 H.4") for t in ("2027-2", "2028-2")]
    for name in ("ge wide", "ge paths", "ge closed seats", "ge not needed", "ge last seat"):
        fine(got[name], "교양 과정")


@node
def test_picking_from_a_seat(got):
    """과정의 자리에서 고른 과목은 그 학기에 들어가고, 남은 자리의 목록에서 빠지고, 바꾸거나 뺄 수 있다"""
    x = got["pick"]
    assert put(x) == {"X.2": "2028-1"} and [(t, o) for t, *_, o in seats(x)] == [("2027-1", "1345"), ("2027-2", "1345"), ("2028-2", "1345")]
    c = x["courses"]["X.2"]
    assert c["list"] == ["X.1", "X.3", "X.4", "X.5"] and "out" in c and c["label"] == "자유"
    fine(x, "자유")
    every = {"X.2": "2027-1", "X.4": "2027-2", "X.1": "2028-1", "X.5": "2028-2"}
    x = got["pick all"]
    assert put(x) == every and seats(x) == [] and x["not"] == [] and {tuple(y["list"]) for y in x["courses"].values()} == {("X.3",)}
    fine(x, "자유")
    x = got["pick too many"]  # 다 찬 뒤에 고른 것은 넣지 않는다
    assert put(x) == every and x["not"] == [["X.3", None]]
    x = got["pick again"]
    assert put(x) == {"X.3": "2027-1"} and [o for *_, o in seats(x)] == ["1245"] * 3
    fine(x, "자유")


@node
def test_a_pick_belongs_to_the_tapped_seat(got):
    """고른 과목은 누른 자리의 과정과 묶음에 쓴다"""
    x = got["pick beside the major"]  # 내 전공이 아닌 과목 자리에서 X.1 과 X.2 를, 다른 자리에서 E.2 를 골랐다
    assert set(put(x)) == {"X.1", "X.2", "E.2"} and [(x["courses"][c]["at"], x["courses"][c]["list"]) for c in ("X.1", "X.2", "E.2")] == [("own", ["E.1"]), ("own", ["E.1"]), ("all", ["E.1"])] and x["courses"]["E.3"]["kind"] == "choice"
    fine(x, "섞임")
    x = got["pick for the second"]  # X.3 은 두 과정에 다 있는데 다음 과정의 자리에서 골랐다
    assert x["courses"]["X.3"]["label"] == "다음" and x["courses"]["X.3"]["term"] == "2028-1" and [(s["name"], s["term"], " ".join(s["options"])) for s in x["seats"]] == [("먼저", "2027-1", "X.1 X.2"), ("다음", "2027-1", "X.4 X.5 X.6")]
    fine(x, "먼저", "다음")
    x = got["pick elsewhere"]  # 남은 교양 줄에 안 맞는 G.1 도 과정의 자리에서 고를 수 있다
    assert put(x) == {"G.1": "2028-1"} and x["courses"]["G.1"]["cls"] == "일선" and x["courses"]["G.1"]["list"] == ["X.4"] and seats(x) == []
    fine(x, "교양 아님")
    x = got["pick away"]  # 과정에 있어야 하는 과목을 교양 자리에서 다 골랐다: 고른 것이 먼저다
    assert {c: x["courses"][c]["label"] for c in ("G.2", "G.3")} == {"G.2": "교양 학점", "G.3": "교양 학점"} and x["left"] == [["고른 교양 과정", 12, "다른 요건을 채우고 나면 과목이 모자라요", True]] and x["not"] == [] and x["ok"]


@node
def test_picks_in_a_full_plan(got):
    """꽉 찬 로드맵: 고른 과목은 과정이 남는 학기로 비켜 앉는다. 과정에 꼭 필요한 과목은 밀어내지 못하고, 자리는 밀어낸다"""
    x = got["pick first"]  # 2028-1 의 자리를 눌렀지만 그 학기는 X.1 과 X.2 로 찬다
    assert x["courses"]["G.1"]["term"] == "2028-2" and x["not"] == []
    fine(x, "앞")
    x = got["pick refused"]
    assert x["not"] == [["G.1", "학기당 최대 학점까지 다 찼어요"]] and sorted(put(x)) == ["X.1", "X.2", "X.4"]
    x = got["pick over a seat"]
    assert x["courses"]["G.2"]["term"] == "2028-2" and x["not"] == [] and x["ok"] and [y[0] for y in x["left"]] == ["뒤 과정"] and x["after"]["뒤"] != "충족"


@node
def test_picks_push_seats(got):
    """고른 과목에 밀린 자리가 갈 학기가 다른 자리로 차 있으면 자리들을 처음부터 다시 놓는다"""
    x = got["pick and lay again"]
    assert x["courses"]["G.4"]["term"] == "2028-1" and x["not"] == [] and [(t, c, o) for t, _, c, _, o in seats(x)] == [("2027-1", 3, "123"), ("2028-1", 3, "123")]
    fine(x, "고리")


@node
def test_moving_a_course(got):
    """과정의 과목도 다른 학기로 옮긴다"""
    x = got["move"]
    assert put(x) == {"X.1": "2028-1", "X.4": "2027-2"} and x["moved"] == [["X.1", "2027-1", "2028-1", None]] and sum(c for _, _, c, *_ in seats(x)) == 6
    fine(x, "꼭")
    x = got["lay again"]  # 옮긴 A.2 에 밀린 자리가 갈 수 있는 1학기는 교양 자리로 차 있었다: 자리들을 처음부터 다시 놓는다
    assert x["courses"]["A.2"]["term"] == "2028-1" and [(t, c, o) for t, _, c, _, o in seats(x)] == [("2027-1", 3, "123"), ("2028-1", 3, "123")] and x["left"] == [] and x["ok"]
    fine(x, "고리")


@node
def test_picks_make_way(got):
    """고른 과목이 과정의 자리를 막으면 그 과목이 다른 학기로 비킨다. 나중에 고른 것부터 비키고, 비켜도 소용없으면 누른 학기에 둔다"""
    full = "학기당 최대 학점까지 다 찼어요"
    x = got["aside"]  # 2028-1 의 반은 A.1 이다: X.4 는 2학기로 가야 X.1 이나 X.2 를 고를 자리가 남는다
    assert put(x) == {"X.4": "2028-2"} and spots(x) == [("2028-1", "X.1 X.2")] and x["not"] == []
    fine(x, "비킴")
    x = got["aside, newest"]
    assert put(x) == {"X.4": "2028-1", "X.5": "2028-2"} and spots(x) == [("2028-1", "X.1 X.2")] and x["not"] == []
    fine(x, "비킴")
    x = got["aside, no use"]  # 1학기에만 열리는 Y.1 은 X.1 이 비켜도 앞 과정의 자리가 남지 않는다
    assert put(x) == {"X.1": "2028-1"} and spots(x) == [("2028-2", "X.2 X.4"), ("2028-2", "X.5 Y.1")] and x["not"] == [["Y.1", full]]
    fine(x, "앞", "다음")
    x = got["aside, chain"]  # Y.1 때문에 G.1 이 비켰다. 넣지 못한 G.4 때문에는 아무것도 옮기지 않는다
    assert where(x) == {"R.1": "2027-1", "Y.1": "2027-1", "G.1": "2027-2", "R.2": "2028-1", "X.1": "2028-1"} and x["not"] == [["G.4", full]]
    fine(x, "앞")
    x, before = got["aside, earlier first"], got["aside, all in"]  # G.5 가 비키면 G.9 는 들어가지만 G.6 이 빠진다. 먼저 고른 것이 이긴다
    assert where(before) == where(x) == {"KA": "2027-1", "KB": "2027-1", "G.6": "2027-2", "KW": "2027-W", "G.5": "2027-W", "G.7": "2028-1", "G.8": "2028-1"}
    assert before["not"] == [] and x["not"] == [["G.9", full]]
    x = got["aside, no program"]  # 과정을 고르지 않은 로드맵에서는 비키지 않는다
    assert where(x) == {"K.1": "2028-1"} and x["not"] == [["K.2", full]]


@node
def test_what_to_take_first(got):
    """먼저 수강할 조건이 있는 과목은 조건을 채운 다음 학기부터 되도록 늦게 두고 조건을 적는다. 이미 채웠으면 다른 과목과 같다"""
    x = got["turns"]
    assert put(x) == {"X.1": "2027-1", "X.2": "2027-2", "Y.1": "2028-2"} and {c: y["first"] for c, y in x["courses"].items() if "first" in y} == {"Y.1": "먼저 6학점"}
    assert not any("선이수" in tag for y in x["courses"].values() for tag in y["tags"])  # 태그는 과목 수가 조건일 때만 붙는다
    assert [c for c, *_ in x["sugg"]] == ["X.2"]  # 다음 학기에 추천하지도 않는다
    fine(x, "차례")
    x = got["turns, had"]
    assert put(x) == {"Y.1": "2027-1"} and "first" not in x["courses"]["Y.1"] and [c for c, *_ in x["sugg"]] == ["Y.1"]
    fine(x, "차례")
    x = got["turns, picked"]  # 고른 X.2 는 1학기에만 열린다. 1학기에 있던 KA 가 비키고 Y.1 은 그 뒤에 온다
    assert where(x) == {"X.2": "2027-1", "KA": "2028-1", "Y.1": "2028-1", "KB": "2028-2"} and x["not"] == []
    fine(x, "차례")


@node
def test_seats_in_turn(got):
    """자리도 차례를 지킨다: 조건이 되는 자리를 먼저 두고, 그때 조건이 있는 자리가 들어갈 마지막 학기를 남긴다"""
    x, y = "X.1 X.2", "Y.1 Y.2"
    for name, want in (("turns, both halves", [("2027-1", x), ("2027-2", y)]), ("turns, one half", [("2027-2", x), ("2028-1", y)]), ("turns, one by one", [("2028-1", x), ("2029-1", y)]), ("turns, room", [("2028-1", x), ("2028-2", y)])):
        assert spots(got[name]) == want and got[name]["left"] == [] and got[name]["after"] == {"차례": "충족"}, name
    assert where(got["turns, both halves"]) == {"KA": "2027-1", "KC": "2028-1", "KD": "2028-1"} and where(got["turns, room"]) == {"KA": "2028-1", "KB": "2028-2"}  # KB 가 2학기로 비킨다
    x = got["turns, mixed"]  # 첫 묶음의 과목으로도 채울 수 있는 자리는 조건과 상관없다
    assert [(s["term"], s["group"], len(s["options"])) for s in x["seats"]] == [("2027-1", "먼저", 3), ("2028-1", None, 5), ("2029-1", None, 5)]
    fine(x, "차례")
    x = got["turns, two programs"]  # 조건은 그 과정에만 있다
    assert put(x) == {"W.5": "2027-2", "W.6": "2028-2", "W.7": "2028-2"} and [t for t, _ in spots(x)] == ["2027-1", "2028-1", "2029-1"]
    fine(x, "차례", "옆")
    for name, credits in (("turns, too short", 9), ("turns and times", 6)):  # 첫 자리는 시간이 겹쳐서 2학기로 가고, 그러면 다음 자리가 갈 학기가 없다
        assert got[name]["left"] == [["차례 과정", credits, "선이수 과목을 먼저 수강할 학기가 모자라요", True]] and got[name]["rest"] and got[name]["ok"], name


@node
def test_an_internship_comes_late(got):
    """이 과정에 없는 과목이 조건이면 그 과목은 넣지 않고 글과 태그로 알린다. 인턴십은 되도록 늦은 학기에 두는데, 목표 학기 다음의 방학은 다른 때가 없을 때만이다"""
    for name, want in (("internship", {"X.1": "2028-S"}), ("internship, after", {"X.2": "2028-1", "X.3": "2028-1", "X.1": "2028-S"}), ("internship, over", {"X.1": "2028-1"})):  # 2028-2 다음의 겨울에도 열린다
        x = got[name]
        assert put(x) == want and (x["courses"]["X.1"]["first"], x["courses"]["X.1"]["tags"][-1]) == ("먼저 2과목", "필수 선이수 2과목"), name
        fine(x, "인턴")
    x = got["internship, over"]  # 한 학기에 고르게 나눈 학점을 넘겨도 늦게 둔다
    assert where(x)["KA"] == "2028-1" and [s["term"] for s in x["seats"]] == ["2027-1"]


@node
def test_programs_for_another_major(got):
    """다른 전공만 수강할 수 있는 과목이 꼭 필요한 과정은 그 까닭을 적고 넣지 않는다. 다음 과정은 넣는다"""
    x = got["locked"]
    assert x["left"] == [["잠김 과정", 9, "다 전공생만", True]] and {s["name"] for s in x["seats"]} == {"다음"} and len(spots(x)) == 3 and x["ok"]
    assert {name for *_, names in x["sugg"] for name in names} == {"다음"}


@node
def test_courses_make_room(got):
    """과정의 과목이 열리는 학기가 차 있으면 졸업 요건의 과목이 다른 정규 학기로 비킨다. 전공선택부터, 되도록 늦은 학기에서, 가장 빈 학기로 간다"""
    x, y = "X.1 X.2", "Y.1 Y.2"
    for name, courses, want in (
            ("room", {"A.1": "2028-2", "A.2": "2028-2"}, [("2028-1", "X.1 X.2 X.3")]),
            ("room, choice first", {"A.1": "2028-1", "E.8": "2028-2"}, [("2028-1", "X.1 X.2 X.3")]),
            ("room, held", {"KB": "2027-2", "KA": "2028-1", "KC": "2028-2", "KD": "2028-2"}, [("2027-2", y), ("2028-1", x)]),
            ("room, narrow first", {"KA": "2027-2", "KC": "2027-2", "KB": "2028-1", "KD": "2028-2"}, [("2028-1", x), ("2028-2", y)]),
            ("room, chain", {"KA": "2027-1", "KB": "2027-2", "KC": "2027-2", "KD": "2028-1", "KE": "2028-2", "KF": "2028-2"}, [("2027-1", "X.1 X.2 X.3"), ("2028-1", "X.1 X.2 X.3")]),
            ("room, summer", {"KA": "2028-1", "KB": "2028-2"}, [("2028-1", x), ("2028-2", y)]),  # Y 는 2028-S 에도 열리지만 KB 가 정규 학기로 간다
            ("room, emptiest", {"KA": "2027-1", "KE": "2027-2", "KC": "2028-1"}, [("2028-1", y), ("2028-2", x)])):
        assert where(got[name]) == courses and spots(got[name]) == want and got[name]["left"] == [] and set(got[name]["after"].values()) == {"충족"}, name
    full = "학기당 최대 학점까지 다 찼어요"
    for name, credits in (("room, exercise", 6), ("room, twice", 3)):  # 연습과 같이 수강하는 과목과 여러 학기 수강하는 과목은 비키지 않는다
        assert got[name]["left"] == [["비켜 과정", credits, full, True]] and got[name]["rest"], name


@node
def test_seats_lost_to_picks_and_moves(got):
    """고르거나 옮긴 과목 때문에 과정의 자리가 빠지면 졸업 학점은 아무 과목이나 고르는 자리로 채우고, 과목은 새로 비키지 않는다"""
    full = "학기당 최대 학점까지 다 찼어요"
    for name, credits, seats_, rest in (("room, moved back", 3, [("2028-1", "X.1 X.2 X.3")], [("2028-2", 3)]), ("room, moved both", 6, [], [("2028-2", 3)]), ("room, picked", 3, [], [("2028-2", 3)])):
        x = got[name]
        assert x["left"] == [["비켜 과정", credits, full, True]] and spots(x) == seats_ and [(s["term"], s["credits"]) for s in x["seats"] if not s.get("cert")] == rest, name
    assert got["room, moved back"]["slotsLeft"]["free"] == 3 and not got["room, moved back"]["ok"] and got["room, moved both"]["ok"]  # 둘 학기가 없으면 모자란다고 알린다. 졸업 학점을 넘긴 만큼은 두지 않는다
    assert where(got["room, picked"])["G.9"] == "2028-1" and got["room, picked"]["not"] == []


@node
def test_seats_fit_the_timetable(got):
    """자리마다 그 학기의 과목들, 다른 자리와 시간이 겹치지 않는 과목이 있다"""
    x = got["times"]  # 셋이 모두 같은 시간이라 한 학기에 하나만 된다
    assert x["left"] == [["시간 과정", 6, "다른 과목과 시간이 겹쳐요", True]] and x["rest"] and x["ok"]
    x = got["times, two years"]
    assert [t for t, _ in spots(x)] == ["2027-1", "2028-1"]
    fine(x, "시간")
    x = got["times, one way"]  # X.2 와 Y 하나
    assert spots(x) == [("2027-1", "X.1 X.2"), ("2027-1", "Y.1 Y.2")]
    fine(x, "하나씩")
    x = got["times, room"]  # KP 와 KQ 도 X 와 겹친다: KR 만 비켜서는 소용없다
    assert where(x) == {"KR": "2027-2", "KP": "2028-1", "KQ": "2028-1"} and spots(x) == [("2027-1", "X.1 X.2")]
    fine(x, "시간")
    x = got["times, picked"]  # 누른 학기의 G.1 은 X 와 겹쳐서 2학기로 간다
    assert where(x) == {"G.1": "2028-2"} and spots(x) == [("2028-1", "X.1 X.2")] and x["not"] == []
    fine(x, "시간")
    x = got["fewest first"]  # 내 전공이 아닌 과목은 둘뿐이라 그 자리를 먼저 둔다
    assert [(s["term"], s["row"]) for s in x["seats"] if s.get("cert")] == [("2027-2", "own"), ("2028-1", "all")]
    fine(x, "적은 것")


@node
def test_courses_added_after_entry_and_unknown_credits(got):
    """입학한 뒤 목록에 들어온 과목은 없으면 못 채울 때만 넣는다(확인 필요). 학점을 모르는 과목은 고른 자리의 학점이다"""
    assert sorted(put(got["late"])) == ["X.1", "X.2", "X.3"] and got["late"]["after"] == {"늦게": "충족"}
    x = got["late course"]
    assert {c: bool(y.get("check")) for c, y in x["courses"].items()} == {"X.1": False, "X.2": False, "X.3": False, "X.4": True} and x["after"] == {"늦게": "확인 필요"}
    x = got["late needed"]
    assert {o for *_, o in seats(x)} == {"12345"} and x["after"] == {"늦게": "확인 필요"} and x["left"] == []
    x = got["unknown"]
    assert put(x) == {"U.1": "2027-1"} and x["courses"]["U.1"]["credits"] == 3 and [o for *_, o in seats(x)] == ["124"] * 2
    fine(x, "모름")


@node
def test_foreign_lectures(got):
    """외국어진행강좌 요건: 과정이 일반선택 학점을 다 쓰면 외국어 강좌를 수강할 자리를 따로 둔다"""
    x = got["foreign"]
    assert [(s["credits"], bool(s.get("cert"))) for s in x["seats"] if s.get("foreign")] == [(3, False)] and sum(c for _, _, c, *_ in seats(x)) == 9 and x["notes"] == []
    fine(x, "아홉")
    for name, program, n in (("foreign, courses", "셋", 12), ("foreign, ge", "교양 과정", 6)):  # 과목으로 넣은 학점과, 교양 자리를 넘친 학점도 같다
        x = got[name]
        assert [s["credits"] for s in x["seats"] if s.get("foreign")] == [3] and x["credits"] == n and x["notes"] == [], name
        fine(x, program)
    x = got["foreign, full"]  # 그 자리를 더 둘 학기가 없으면 과정을 넣지 않는다
    assert x["left"] == [["아홉 과정", 9, "학기당 최대 학점까지 다 찼어요", True]] and x["terms"] == {"2028-1": 6, "2028-2": 6} and x["rest"]
    x = got["foreign, seat"]  # 과정의 자리를 외국어로 진행하는 과목으로 바꾸어도 과정의 과목이다
    c = x["courses"]["G.1"]
    assert (c["kind"], c["label"], c["cls"], c["tags"], c["list"]) == ("cert", "교양 과정", "교양", ["외국어 진행"], ["G.2"]) and seats(x) == [] and x["notes"] == []
    fine(x, "교양 과정")
    x = got["sections"]  # E.8 의 외국어 분반은 X 와 겹친다: 외국어 강좌 자리를 따로 둔다
    assert spots(x) == [("2027-1", "X.1 X.2")] and [(s["term"], s["credits"]) for s in x["seats"] if s.get("foreign")] == [("2027-2", 3)] and x["notes"] == []
    fine(x, "시간")


@node
def test_suggestions(got):
    """남은 요건 과목: 졸업 요건의 과목 다음에 과정의 과목이 나온다. 이미 수강한 과목은 빠지고, 시간표 짜 보기에는 들어가지 않는다"""
    x = got["suggest"]
    assert [(c, s) for c, s, *_ in x["sugg"]] == [("A.2", "need"), ("E.3", "choose"), ("E.7", "maybe"), ("E.5", "cert"), ("X.5", "cert")]
    assert {c: (tag, names) for c, _, tag, names in x["sugg"]} == {"A.2": ("필수", ["필수", "섞임"]), "E.3": ("고름", ["고름", "섞임"]), "E.7": ("확인 필요", ["모름"]), "E.5": ("섞임", ["섞임"]), "X.5": ("섞임", ["섞임"])}
    assert all(y["term"] == y["termPlain"] for y in got.values()) and x["term"] == ["A.2", "E.3", "E.7"] and got["seats"]["term"] == []
    assert got["done"]["sugg"] == [] == got["late"]["sugg"]  # 입학한 뒤 목록에 들어온 과목은 없으면 못 채울 때만 나온다
    for name, want in (("late needed", ["X.4", "X.5"]), ("suggest useful", ["X.4"]), ("suggest another", ["X.4"]), ("suggest lacking", [])):  # 상한이 찬 묶음의 과목, 내 전공 과목만 쓴 과정의 전공 과목, 묶음 하나만 모자란 과정의 다른 과목은 보탬이 안 된다
        assert [c for c, *_ in got[name]["sugg"]] == want, name
    for name in ("only mine, one other", "few, letter"):  # 이미 수강했으면 과정에 쓰지 않은 과목도 나오지 않는다
        assert got[name]["sugg"] == [], name


@node
def test_anyone_can_choose(tmp_path):
    """레포 자료: 아무 학생이 과정을 하나나 둘 골라도 졸업 요건은 그대로고, 넣은 과정은 자리마다 과목을 고르고 다 수강하면 찬다"""
    x = run({"a": {"random": 24, "seed": 4}}, tmp_path)["a"]
    assert x["bad"] == [] and x["students"] == 24 and x["planned"] >= 12 and x["short"] >= 6 and x["shortPlanned"] >= 1 and x["picked"] >= 25 and x["filled"] >= 5 and x["kept"] >= 24, x


@node
def test_the_first_plan_is_kept(tmp_path):
    """과목을 고르거나 옮길 때마다 아무것도 바꾸지 않은 로드맵부터 다시 짜지 않는다(opts.keep, update293). 결과가 같은지는 test_anyone_can_choose 가 견준다"""
    x = run({"a": {"kept": True}}, tmp_path)["a"]
    assert x["first"] and x["again"] == 0 and x["less"]  # 시간표가 되는지 묻는 수: 같은 것을 다시 부르면 0, 과목을 골라도 새로 짤 때의 반이 안 된다
    assert x["left"] == [1, 1]  # 못 넣은 과정의 줄이 부를 때마다 늘지 않는다
    assert x["early"][0] == x["early"][1] and x["early"][0]  # 가장 이른 목표는 목표를 바꿔 가며 짜니 남겨 둔 것을 쓰지 않는다
    assert x["other"]  # 바꾼 과목을 이미 수강했으면 바꾸지 않은 로드맵도 달라서 새로 짠다
