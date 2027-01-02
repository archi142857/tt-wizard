"""로드맵의 교양 자리에서 과목 고르기(web/js/requirements.js planRoadmap 의 swaps 와 alts, update281). 실제 과정과 편람으로 본다.
과목 수는 편람이 바뀌면 달라져서 적지 않는다. 학생마다의 답은 tests/ge_picks_runner.mjs 에서"""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
NODE = shutil.which("node")
KOREAN, MECHANICAL, ARCHITECTURE, BUILDING, ENGLISH, CIVIL = "p-3e203121", "p-d8bff34e", "p-a4068275", "p-90504114", "p-9618364c", "p-1ff44350"
SPANISH, HISTORY, BUSINESS, STATISTICS, SHIP, AEROSPACE = "p-a9188efc", "p-b1cc35e9", "p-dc24e59c", "p-638ed6b5", "p-c91f696e", "p-84fb4524"
EARTH, PHARMACY, DENTAL, CLOTHING, VETERINARY, SPORTS, ECONOMICS = "p-e5fab35c", "p-11daf6a5", "p-a346f2bb", "p-2c21b927", "p-79fbff13", "p-35c6807d", "p-26c40934"
FUTURE = "p-1643f5b3"  # 첨단융합학부 지속가능기술전공
ANIMALS, CROPS, FOOD, FERMENTED = "animal-biotech", "p-1b7f1668", "p-67f0f7cb", "p-e202bbef"  # 동물생명공학전공, 작물생명과학전공, 식품영양학과, 식품생명공학전공
CHEMISTRY, GEOSCIENCE = "p-7e32b985", "p-f61bbb8f"  # 화학교육과, 지구과학교육과
CHEMICAL, LIFE, MEDIA, AREA, MEDICINE = "chem-bio-eng", "p-ff570a3c", "p-d3470527", "p-fb9a2ae0", "p-e7ca2382"  # 화학생물공학부, 응용생명화학전공, 언론정보학과, 지역정보학전공, 제약학과
WELFARE, FRENCH, NUCLEAR, REGION, INSECTS = "p-b148f5f4", "p-1d91d72d", "p-825e63cf", "p-d2e2af8f", "p-d65d42a1"  # 사회복지학과, 불어불문학과, 원자핵공학과, 지역시스템공학전공, 응용생물학전공
CONDUCTING, ELECTRICAL, BIOLOGY = "p-101b786d", "p-121aa7bb", "p-3b9c97b2"  # 작곡과 지휘전공, 전기·정보공학부, 생물교육과
MATHEMATICS, LIFE_SCIENCES, DESIGN = "p-58922b29", "life-sciences", "p-421f1331"  # 수리과학부, 생명과학부, 디자인과 시각디자인전공
CHEMISTS, CHIPS, DRUGS, GEOGRAPHY, PSYCHOLOGY, CONSUMERS = "p-38d77850", "p-76b45405", "p-c1c26b61", "p-259c8d96", "p-03aa5ef6", "p-509f9c7c"  # 화학부, 차세대지능형반도체전공, 혁신신약전공, 지리학과, 심리학과, 소비자학전공
PHILOSOPHY, PHYSICS = "p-4ad4be97", "p-9baede1b"  # 철학과, 물리교육과
TAUGHT = [REGION, INSECTS, "p-e2c4f272", "p-ee20a5ca", CHEMISTRY]  # 외국어 진행 강좌로 수학, 과학 과목을 넣는 과정: 바이오시스템공학전공, 환경재료과학전공까지
# 번호 차례의 영역 이름들
SCIENCES = ["수학", "물리", "화학", "생물", "지구과학", "컴퓨팅"]
KEYS = ["문화 해석과 상상", "역사적 탐구와 철학적 사유", "인간의 이해와 사회 분석", "과학적 사고와 응용"]
VERITAS = ["강좌 1", "강좌 2", "실천"]
WIDER = ["지식의 세계", "공감과 공존", "자율과 창의", "예술", "체육", "학부생 세미나"]
TONGUES = ["독일어", "러시아어", "스페인어", "중국어", "프랑스어", "한국어", "한문", "그 밖의 외국어"]
ANY = ["글쓰기와 말하기", "영어", "제2외국어", *SCIENCES, *KEYS, *(f"베리타스 {x}" for x in VERITAS), *WIDER]
WORLD = ["언어와 문학", "문화와 예술", "역사와 철학", "정치와 경제", "인간과 사회", "자연과 기술", "생명과 환경"]  # 2024학번까지의 학문의 세계

ENGLISH_TOOK = ["C20.145", "C10.132", "F24.302", "C10.144", "E11.204", "C20.111", "V10.112", "C40.132", "E11.133", "C40.126", "F36.105L", "E11.101"]
STATISTICS_TOOK = ["E11.147", "V10.119", "F29.121", "E20.105", "C10.168", "E11.184", "V10.124", "C20.158", "F32.104", "E11.129", "C10.155", "F36.103"]
EARTH_TOOK = ["F12.101", "F29.127", "F11.203", "V30.121", "F29.101", "E12.104", "E11.160", "V30.123", "C40.137", "F21.305", "C40.138", "V30.108"]
WELFARE_TOOK = ["F34.107", "C10.124", "C40.120", "F29.109", "E11.167", "F12.103"]
CHEMISTRY_TOOK = ["C40.110", "C20.155", "E43.121", "F25.101", "F21.303", "E42.101", "F37.302", "F31.201", "E20.107", "C10.167", "C10.114", "C40.138", "F33.106", "F33.106L", "F33.108", "F36.102"]
EARTH_PICKS = ["F31.115", "F36.101L", "C20.126", "F33.103", "E11.185", "041.025", "F33.106L", "F31.105L", "F33.107"]


def who(pid, year, *picks, **more):
    """picks: 고른 차례대로 과목 번호나 [번호, 누른 자리의 학기]"""
    return {"id": pid, "year": year, "picks": list(picks), "lists": True, **more}


LABS = [NUCLEAR, ELECTRICAL, SHIP, CHEMICAL]  # 물리학은 고르는 자리로, 물리학실험 1, 2 는 과목으로 넣는 공과대학의 넷
# 그 학과에 붙인 복수전공과 부전공. 끝은 물리학의 자리가 모두 정규 학기에 들어가는가(아니면 하나는 여름학기다)
WITH = [(NUCLEAR, GEOGRAPHY, "minor", True), (NUCLEAR, FOOD, "double", False), (NUCLEAR, ECONOMICS, "double", True), (SHIP, PSYCHOLOGY, "minor", True), (SHIP, CONSUMERS, "double", False), (SHIP, PHILOSOPHY, "double", True)]
FRESHMAN = ["F31.104", "F31.104L", "F31.105", "F31.105L", "F33.106", "F33.106L", "F33.107", "F33.107L", "F34.104", "F34.104L", "F11.101"]  # 공과대학의 1학년 과목
ECON = {"id": ECONOMICS, "role": "double", "term": "2026-1"}
FOUR = {"cap": 12, "seasonal": True, "to": "2030-1"}  # 한 학기에 네 과목
ASKS = {
    "korean": who(KOREAN, 2026),
    "korean one": who(KOREAN, 2026, "C10.101"),
    "korean four": who(KOREAN, 2026, "C10.101", "F22.101", "V10.101", "C20.101"),
    "korean spread": who(KOREAN, 2026, "E43.101", "C40.101", "F33.106"),
    **{f"korean {term}": who(KOREAN, 2026, ["C20.110", term]) for term in ("2027-1", "2027-2")},
    "korean elsewhere": who(KOREAN, 2026, ["C10.101", "2027-1"]),
    "korean moved": who(KOREAN, 2026, "C10.101", moves={"C10.101": "2028-1"}),
    "korean 2023": who(KOREAN, 2023),
    "korean 2025": who(KOREAN, 2025),
    **{f"self {year}": who(KOREAN, year, "E11.211") for year in (2024, 2025, 2026)},
    "korean research": who(KOREAN, 2026, "E31.104", took=["E43.101", "E52.103"]),
    "welfare": who(WELFARE, 2026, teps=2, cap=21, took=WELFARE_TOOK),
    "french": who(FRENCH, 2023),
    "double": who(KOREAN, 2024, second=ECON, to="2031-2"),
    "double picks": who(KOREAN, 2024, "C10.101", "F24.101", second=ECON, to="2031-2"),
    "mechanical": who(MECHANICAL, 2026),
    "mechanical teps": who(MECHANICAL, 2026, teps=1),
    "mechanical pair": who(MECHANICAL, 2026, "F31.104", "F31.104L"),
    "mechanical pair back": who(MECHANICAL, 2026, "F31.104L", "F31.104"),
    "architecture": who(ARCHITECTURE, 2026, to="2031-2"),
    "building": who(BUILDING, 2024, to="2031-2"),
    "building one": who(BUILDING, 2024, "M2177.005800", to="2031-2"),
    "building two": who(BUILDING, 2024, "M2177.005800", "E43.105", to="2031-2"),
    "english": who(ENGLISH, 2019, teps=4, took=ENGLISH_TOOK),
    "civil": who(CIVIL, 2024, "F33.106L", "F35.104"),
    "region": who(REGION, 2023, ["F34.103", "2029-1"]),
    "nuclear": who(NUCLEAR, 2025, ["F31.104L", "2029-1"], ["F31.107", "2029-2"]),
    "insects": who(INSECTS, 2024, ["C10.164", "2029-1"], ["F35.103L", "2028-2"], ["F31.105L", "2029-1"], teps=0),
    "spanish": who(SPANISH, 2023, "F22.102", took=["F24.102"]),
    "spanish teps": who(SPANISH, 2023, teps=1),
    "history": who(HISTORY, 2026, "E41.105"),
    "business": who(BUSINESS, 2022, "C10.126", "C30.122", teps=1),
    "statistics": who(STATISTICS, 2019, took=STATISTICS_TOOK),
    "statistics one": who(STATISTICS, 2019, "C30.146", took=STATISTICS_TOOK),
    "statistics two": who(STATISTICS, 2019, "C30.146", "C10.107", took=STATISTICS_TOOK),
    "ship": who(SHIP, 2024),
    "ship lab": who(SHIP, 2024, "F31.106L"),
    "ship term": who(SHIP, 2024, ["F31.106L", "2027-2"]),
    "ship two": who(SHIP, 2024, "F31.106L", "F31.107"),
    "aerospace": who(AEROSPACE, 2023, "F33.106", "F33.107"),
    "chemistry": who(CHEMISTRY, 2024, "F33.103", took=CHEMISTRY_TOOK),
    "earth": who(EARTH, 2021, *EARTH_PICKS, teps=1, took=EARTH_TOOK),
    "pharmacy": who(PHARMACY, 2025, teps=3, cap=21, seasonal=True),
    "pharmacy lab": who(PHARMACY, 2025, "F32.103L", teps=3, cap=21, seasonal=True),
    "dental": who(DENTAL, 2026),
    "dental 2021": who(DENTAL, 2021, teps=4),
    "dental lab": who(DENTAL, 2026, "F34.104L"),
    "clothing": who(CLOTHING, 2019),
    "future": who(FUTURE, 2026),
    "veterinary": who(VETERINARY, 2025, teps=3),
    "veterinary 2023": who(VETERINARY, 2023, teps=4),
    "sports": who(SPORTS, 2023, seasonal=True),
    "animals": who(ANIMALS, 2026),
    "animals slot": who(ANIMALS, 2026, ["F31.111", "2027-1"]),
    "animals course": who(ANIMALS, 2026, ["F31.111", "F31.104"]),
    "animals later": who(ANIMALS, 2026, ["F31.111", "E11.101"]),
    "crops": who(CROPS, 2026),
    "crops course": who(CROPS, 2026, ["F31.106", "F31.104L"]),
    "food": who(FOOD, 2026),
    "food course": who(FOOD, 2026, ["F37.204", "F37.202"]),
    # 이론과 그 실험(update283)
    "theory": who(KOREAN, 2026, "F33.106", ahead=["F33.106", "F33.106L"]),
    "lab": who(KOREAN, 2026, "F33.106L"),
    "honors": who(KOREAN, 2026, "F33.108"),
    "honors chemistry": who(KOREAN, 2026, "F34.106"),
    "no lab": who(KOREAN, 2026, "F33.103"),
    "had lab": who(KOREAN, 2026, "F33.106", took=["F33.106L"]),
    "had theory": who(KOREAN, 2026, "F33.106L", took=["F33.106"]),
    "had honors": who(KOREAN, 2026, "F33.106L", took=["F33.108"]),
    "two sciences": who(KOREAN, 2026, "F33.106", "F35.104"),
    "both": who(KOREAN, 2026, "F33.106", "F33.106L"),
    "both back": who(KOREAN, 2026, "F33.106L", "F33.106"),
    "theory moved": who(KOREAN, 2026, "F33.106", moves={"F33.106": "2028-1"}),
    "lab moved": who(KOREAN, 2026, "F33.106", moves={"F33.106L": "2028-1"}),
    "apart": who(KOREAN, 2026, "F33.106", moves={"F33.106": "2028-1", "F33.106L": "2029-1"}, ahead=["F33.106", "F33.106L"]),
    "left behind": who(KOREAN, 2026, "F33.106", moves={"F33.106": "2028-1", "F33.106L": "2027-1"}),
    "honors left behind": who(KOREAN, 2026, "F33.108", moves={"F33.108": "2028-1", "F33.106L": "2027-1"}),
    "summer": who(NUCLEAR, 2025, ["F33.107", "2027-S"], teps=1, seasonal=True),
    "summer moved": who(NUCLEAR, 2025, ["F33.107", "2027-S"], teps=1, seasonal=True, moves={"F33.107": "2029-2"}),
    "no lab in summer": who(KOREAN, 2026, "F33.107", seasonal=True, moves={"F33.107": "2028-S"}, ahead=["F33.107", "F33.107L"]),
    "closed term": who(KOREAN, 2026, "F33.106", moves={"F33.106": "2028-2"}),  # 물리학 1 은 1학기에만 열린다
    "no room for lab": who(CONDUCTING, 2026, ["F33.107", "2027-2"], teps=3, to="2029-1"),
    "planned lab": who(SHIP, 2024, ["F33.106", "2028-1"], cap=21, to="2029-1"),
    "building 2026": who(BUILDING, 2026),
    "medicine": who(MEDICINE, 2025, seasonal=True),
    "no room": who(MEDIA, 2021, "F33.105L", "F33.107L", teps=0, took=["F31.105L", "F34.105L", "V20.106"]),
    "area": who(AREA, 2023, took=["F33.106L"]),
    "area one": who(AREA, 2023, "F31.106", took=["F33.106L"]),
    "region 2022": who(REGION, 2022),
    "life moved": who(LIFE, 2024, cap=21, moves={"F34.103L": "2027-1"}),
    "had exercise": who(GEOSCIENCE, 2022, teps=0, took=["F31.106L"]),
    **{f"taught {pid}": who(pid, 2026) for pid in TAUGHT},
    # 외국어 진행 강좌로 넣은 교양을 옮기기(update298). F31.105 수학 2, F31.104 수학 1
    "taught": who(INSECTS, 2026, **FOUR),
    "taught to summer": who(INSECTS, 2026, moves={"F31.105": "2028-S"}, **FOUR),
    "exercise to summer": who(INSECTS, 2026, moves={"F31.105L": "2028-S"}, **FOUR),
    "taught apart": who(INSECTS, 2026, moves={"F31.105": "2028-S", "F31.105L": "2029-S"}, ahead=["F31.105", "F31.105L"], **FOUR),
    "taught both": who(FERMENTED, 2026, seasonal=True),
    "taught both later": who(FERMENTED, 2026, seasonal=True, moves={"F31.104": "2028-1"}),
    "taught both later by exercise": who(FERMENTED, 2026, seasonal=True, moves={"F31.104L": "2028-1"}),
    "animals to summer": who(ANIMALS, 2026, seasonal=True, moves={"F31.104": "2027-S"}),
    # 짝이 따라오는 학기의 까닭, 학기가 모자란 로드맵의 짝(update299)
    "electrical lab": who(ELECTRICAL, 2026, ahead=["F33.107L"]),
    "electrical lab moved": who(ELECTRICAL, 2026, moves={"F33.107L": "2029-2"}),
    "pharmacy lab moved": who("p-11daf6a5", 2026, cap=15, to="2029-2", moves={"F35.103L": "2028-1"}, ahead=["F35.103L"]),  # 약학과
    **{f"asked {k}": who("p-9baede1b", 2026, cap=12, to="2029-2", moves={"F36.102L": "2027-1", "F35.103": "2028-1"}, ahead=["F35.103", "F35.103L", "F34.103"][::k]) for k in (1, -1)},  # 물리교육과
    "crowded statistics": who(STATISTICS, 2024, seasonal=True, to="2028-1"),
    "crowded architecture": who(ARCHITECTURE, 2025, to="2028-2"),
    "crowded biology": who(BIOLOGY, 2025, cap=15, seasonal=True, to="2029-2"),
    # 자리 하나는 이론과 그 실험(update301)
    "biology 2024": who(BIOLOGY, 2024),
    "mathematics": who(MATHEMATICS, 2026),
    "tapped and free": who("p-9baede1b", 2023, ["F33.103", "2029-2"], ["F35.104", "2029-2"], ["E43.110", "2027-2"]),
    "earlier stays": who("p-ef30f28f", 2026, ["C10.129", "2028-1"], ["C10.143", "2027-1"], ["F35.104", "2027-2"], teps=3, took=["E20.101", "C30.128", "F25.201"]),
    **{f"lab apart {pid} {year}": who(pid, year, seasonal=True, to="2029-2") for pid in LABS for year in (2022, 2024, 2026)},
    "exercise early": who(LIFE_SCIENCES, 2022, ["F31.105L", "2028-1"]),
    # 먼저 고른 과목은 제 학기에, 앞 과목을 고를 자리는 앞 학기에, 실험은 그 자리의 학기에(update302)
    "stays one": who(CHEMICAL, 2026, ["F33.104", "2027-2"], ["F31.105L", "2028-1"], cap=21, seasonal=True, to="2029-2"),
    "stays two": who(CHEMISTS, 2026, ["C10.157", "2028-2"], ["V30.114", "2029-2"], seasonal=True, to="2029-2"),
    "stays before a prerequisite": who(CIVIL, 2026, ["F31.201", "2027-1"], ["F31.107", "2029-2"], seasonal=True),
    "retried": who(DESIGN, 2025, ["F21.303", "2028-1"], ["F33.108", "2028-1"], cap=21, to="2028-2"),
    "number goes before": who(KOREAN, 2026, ["F33.107", "2027-1"], ["F33.106", "2029-2"], seasonal=True, to="2029-2"),
    "civil after a year": who(CIVIL, 2026, took=["F31.104", "F31.104L", "F31.105", "F31.105L", "F33.106", "F33.106L", "F34.104", "F34.104L"]),
    "chips": who(CHIPS, 2026),
    "drugs": who(DRUGS, 2026),
    **{f"lab with {pid} {other}": who(pid, 2026, role="parallel", second={"id": other, "role": kind, "term": None}, seasonal=True, to="2029-2", ahead=["F33.106L", "F33.107L"]) for pid, other, kind, _ in WITH},
    "too full": who(MECHANICAL, 2026, role="parallel", second={"id": "p-0975d7e3", "role": "double", "term": None}, to="2030-1"),  # 영어교육과 복수전공
    "closed winter": who(KOREAN, 2026, "F33.106", seasonal=True, moves={"F33.106": "2028-W"}),
    # 앞 과목의 자리와 한 학기에, 계절학기에는 거기서 고를 과목이 열리는 자리만(update303)
    "mechanical after a year": who(MECHANICAL, 2026, took=FRESHMAN, to="2029-2"),
    "chemical after a year": who(CHEMICAL, 2026, took=FRESHMAN, to="2029-2"),
    "physics": who(PHYSICS, 2026, seasonal=True, to="2029-2"),
    "physics pick": who(PHYSICS, 2026, ["F21.301", "2027-W"], seasonal=True, to="2029-2"),
    **{f"lab beside {other}": who(NUCLEAR, 2026, ["F31.106L", "2027-S"], role="parallel", second={"id": other, "role": "double", "term": None}, seasonal=True, to="2029-2") for other in (PHILOSOPHY, FOOD)},
    **{f"lab in summer {len(picks)}": who(NUCLEAR, 2026, *picks, role="parallel", second={"id": "p-d569f217", "role": "minor", "term": None}, seasonal=True, to="2029-2") for picks in ([], [["F35.103", "2027-W"]])},  # 역사교육과 부전공
}


@pytest.fixture(scope="module")
def out(tmp_path_factory):
    if NODE is None or not (ROOT / "web" / "data" / "semesters" / "2026-1.json").exists():
        pytest.skip("node 나 web/data 가 없다")
    tmp, names = tmp_path_factory.mktemp("picks"), list(ASKS)
    parts = [{k: ASKS[k] for k in names[i::3]} for i in range(3)] + [{"anyone": {"random": 10, "seed": 5}}]  # 넷으로 나눠 한꺼번에
    runs = []
    for i, part in enumerate(parts):
        (tmp / f"{i}.json").write_text(json.dumps(part), encoding="utf-8")
        with open(tmp / f"{i}.out", "wb") as fine, open(tmp / f"{i}.err", "wb") as bad:
            runs.append(subprocess.Popen([NODE, str(ROOT / "tests" / "ge_picks_runner.mjs"), str(ROOT), str(tmp / f"{i}.json")], stdout=fine, stderr=bad, cwd=ROOT))
    try:
        for i, r in enumerate(runs):
            assert r.wait(timeout=900) == 0, (tmp / f"{i}.err").read_text(encoding="utf-8", errors="replace")[-2000:]
    finally:
        for r in runs:
            r.kill()
    return {k: v for i in range(len(parts)) for k, v in json.loads((tmp / f"{i}.out").read_text(encoding="utf-8")).items()}


def slots(answer):
    """{줄 이름: (자리의 학점 합, 자리 수, 고를 과목의 영역 이름들. 나뉘지 않으면 빈 목록)}"""
    return {name: (credits, count, [a for a in areas if a]) for name, credits, count, areas in answer["slots"]}


def names(answer, row):
    return [name for _, name, _ in answer["lists"][row]]


def turn(term):
    """학기의 차례(여름학기는 1학기와 2학기 사이)"""
    return term[:4], "1S2W".index(term[5])


def test_every_slot_offers_its_courses_by_area(out):
    """요건의 영역 이름과 차례로, 번호의 영역으로, 언어마다. 영역이 하나뿐인 자리에는 이름이 없다(디자인 12/27)"""
    assert slots(out["korean"]) == {"글쓰기와 말하기": (2, 1, []), "영어": (3, 1, []), "제2외국어": (9, 3, TONGUES), "수학·과학·컴퓨팅": (3, 1, SCIENCES), "지성의 열쇠": (9, 3, KEYS), "베리타스": (3, 1, VERITAS),
                                    "지성의 확장": (2, 2, WIDER), "교양 학점": (3, 1, ANY)}
    old = slots(out["korean 2023"])
    assert old["학문의 세계"] == (15, 5, WORLD) and old["교양 학점"] == (3, 1, ANY)
    assert old["선택교양"][2] == ["역사적 탐구와 철학적 사유", "베리타스 강좌 1", "베리타스 실천", *WIDER]  # 옛 '교양'의 이름은 지금 번호의 영역
    assert {k: v for k, v in slots(out["mechanical"]).items() if k != "글쓰기와 말하기"} == {"수학": (12, 6, []), "과학": (12, 6, SCIENCES[:4]), "외국어": (6, 2, ["영어", *TONGUES]), "지성의 열쇠": (9, 3, KEYS[:3]), "베리타스": (3, 1, VERITAS)}
    five = slots(out["architecture"])
    assert five["과학"] == (8, 3, SCIENCES[1:5]) and five["수학"] == (3, 1, [])  # 수학 자리에는 전공 과목이 섞여 있다
    assert slots(out["clothing"])["수학 또는 과학"] == (3, 1, ["수학", "생물"])
    assert slots(out["clothing"])["학문의 세계"] == (12, 4, ["언어와 문학, 문화와 예술", "역사와 철학", "정치와 경제, 인간과 사회", "자연과 기술, 생명과 환경"])
    assert slots(out["future"])["수학·과학·컴퓨팅"] == (8, 3, SCIENCES)  # 요건의 '수학', '컴퓨팅'은 '수학·과학·컴퓨팅' 안에 있어서 번호의 영역으로
    tooth = slots(out["dental"])
    assert tooth["체육"] == (2, 2, []) and tooth["화학"] == (4, 2, []) and tooth["자유 선택 교양"][:2] == (1, 1) and tooth["자유 선택 교양"][2][:4] == ["글쓰기와 말하기", "영어", "제2외국어", "수학"]
    assert slots(out["dental 2021"])["선택 교양"] == (2, 2, [])  # 체육 영역이나 적힌 두 과목으로 2학점


def test_lists_are_in_the_order_of_the_areas(out):
    """영역마다 모여 있고, 영역 안은 가나다(한글 다음에 영문)"""
    seen = 0
    for who_, answer in out.items():
        for row, listed in (answer.get("lists") or {}).items():
            areas = [a for a, *_ in listed]
            assert areas == sorted(areas, key=areas.index), (who_, row)
            if any(areas):
                assert all(areas), (who_, row)
                for area in set(areas):
                    mine = [name for a, name, _ in listed if a == area]
                    assert mine == sorted(mine, key=lambda n: (not "가" <= n[0] <= "힣", n)), (who_, row, area)
                    seen += 1
    assert seen > 400


def test_a_pick_fills_its_area(out):
    one, four, spread = out["korean one"], out["korean four"], out["korean spread"]
    first, was = slots(out["korean"]), {"글쓰기와 말하기", "영어"}
    assert one["picked"]["고대그리스.로마문학의 세계"].items() >= {"row": "지성의 열쇠", "area": KEYS[0]}.items()
    assert slots(one) == {**first, "지성의 열쇠": (6, 2, KEYS[1:])}  # 고른 영역은 빠지고 나머지 자리는 그대로
    got = slots(four)
    assert {k: v["row"] for k, v in four["picked"].items()} == {"고대그리스.로마문학의 세계": "지성의 열쇠", "고고학개론": "지성의 열쇠", "초급독일어 1": "제2외국어", "베리타스 강좌 1: 기후위기와 인류": "베리타스"}
    assert "베리타스" not in got and got["지성의 열쇠"] == (3, 1, KEYS[2:]) and got["제2외국어"] == (6, 2, TONGUES) and {k: got[k] for k in was} == {k: first[k] for k in was}
    # 다른 줄의 자리도 그 과목이 든 줄에서만 준다. 1학점짜리 체육을 고르면 남은 1학점은 소그룹 고전원전읽기다
    got = slots(spread)
    assert {v["row"] for v in spread["picked"].values()} == {"지성의 확장", "지성의 열쇠", "수학·과학·컴퓨팅"}
    assert "수학·과학·컴퓨팅" not in got and got["지성의 열쇠"] == (6, 2, KEYS[:3]) and got["지성의 확장"] == (1, 1, ["학부생 세미나"])
    assert all(a["credits"] == out["korean"]["credits"] and a["ge"] == out["korean"]["ge"] and a["not"] == [] for a in (one, four, spread))
    assert one["came"] == four["came"] == [] and spread["came"] == ["물리학실험 1"] and got["교양 학점"][:2] == (2, 1)  # 물리학 1 의 실험(update283). 그 1학점은 교양 학점 자리에서 준다


def test_only_courses_that_help_are_offered(out):
    # 경영학과 2019~2022학번의 학문의 세계는 영역마다 하나다(네 영역. 세 영역이면 확인 필요): 이미 고른 문화와 예술, 역사와 철학은 없다
    assert slots(out["business"])["학문의 세계"] == (6, 2, [x for x in WORLD if x not in ("문화와 예술", "역사와 철학")])
    # 영어영문학과: 남은 한 자리에는 권장과목만, 배분의 사회 쪽은 따로 한 자리
    row = slots(out["english"])
    assert row["학문의 세계"] == (3, 1, WORLD[:3]) and row["학문의 세계 배분"][:2] == (3, 1) and row["선택교양"] == (1, 1, ["학부생 세미나"])
    assert all("소그룹" in n for n in names(out["english"], "선택교양"))
    # 초급을 고르면 남은 한 자리는 중급부터. 이미 고른 과목의 연습, 남은 학점보다 큰 짝도 맞는 만큼만
    assert slots(out["spanish"])["제2외국어"][:2] == (3, 1) and not any("초급" in n for n in names(out["spanish"], "제2외국어"))
    assert slots(out["history"])["지성의 확장"] == (1, 1, ["학부생 세미나"])
    # 인문대학은 배분까지 다섯 과목으로 채운다: 2학점 과목은 자리가 하나 더 생겨서 없고, 옛 번호로 2학점이던 과목은 지금 3학점이라 있다
    world = names(out["french"], "학문의 세계")
    assert "생활원예" not in world and {"식생활과 환경", "영양과 건강"} <= {*world}
    assert slots(out["civil"])["과학적 사고와 실험"] == (4, 2, ["화학"])  # 물리학실험 1, 생물학 1 을 골라 그 짝까지 8학점. 화학과 그 실험이 남았다


def test_two_slots_when_one_course_cannot_do(out):
    """통계학과 2019학번: 3학점이 남았는데 네 번째 영역과 권장과목이 따로 남았다. 권장과목은 이미 채운 영역에만 있어 한 과목으로는 안 된다"""
    assert slots(out["statistics"])["학문의 세계"] == (6, 2, WORLD[:5])
    assert slots(out["statistics one"])["학문의 세계"] == (3, 1, WORLD[:3])  # 친밀성과 가족(인간과 사회) 다음은 권장과목
    assert "학문의 세계" not in slots(out["statistics two"]) and out["statistics two"]["not"] == []


def test_one_way_brings_the_rest_of_it(out):
    """수학 1 과 그 연습, 또는 고급수학 1 과 그 연습: 고급수학연습 1 을 고르면 고급수학 1 이 들어오고, 고급수학 2 까지 고르면 그 연습도"""
    first, lab, two = out["ship"], out["ship lab"], out["ship two"]
    assert names(first, "수학 1") == ["수학 1", "수학연습 1", "고급수학 1", "고급수학연습 1"] and not any("실험" in n for n in names(first, "물리학"))
    assert lab["came"] == ["고급수학 1"] and "수학 1" not in slots(lab) and lab["picked"]["고급수학연습 1"]["left"] == 2  # 바꿀 과목은 수학 1 쪽 둘
    assert sorted(two["came"]) == ["고급수학 1", "고급수학연습 2"] and not {"수학 1", "수학 2"} & {*slots(two)}
    # 화학을 고르면 화학실험이 오고, 그 실험을 같이 쓰는 고급화학은 다른 갈래로 다시 나오지 않는다
    assert out["region"]["came"] == ["화학실험"] and [n for a, n, _ in out["region"]["lists"]["과학적 사고와 실험"] if a == "화학"] == []
    # 고급수학 2 를 고르면 고급수학연습 1 은 빼도 도로 들어온다
    assert {k: (v["out"], v["left"]) for k, v in two["picked"].items()} == {"고급수학연습 1": (False, 0), "고급수학 2": (True, 2)}
    assert first["credits"] == lab["credits"] == two["credits"]


def test_a_pick_goes_with_its_companions_or_not_at_all(out):
    """약학과 2025학번: 생명과학을 위한 통계학실험을 고르면 통계학도 들어야 하는데 넣을 학기가 없다. 실험만 넣지 않고 까닭을 말한다"""
    was, now = out["pharmacy"], out["pharmacy lab"]
    assert now["not"] == [["생명과학을 위한 통계학실험", "학기당 최대 학점까지 다 찼어요"]] and now["picked"] == {}
    assert slots(now) == slots(was) and now["lost"] == was["lost"] and now["at"] == was["at"]


def test_a_course_and_its_exercise_share_a_term(out):
    # 둘 다 고른 기록이 있으면(update283 전에 고른 것) 먼저 고른 것이 데려온 것으로 본다
    for a, later in ((out["mechanical pair"], "수학연습 1"), (out["mechanical pair back"], "수학 1")):
        assert a["at"]["수학 1"] == a["at"]["수학연습 1"] and slots(a)["수학"][:2] == (9, 4) and a["not"] == [[later, None]]
    # 따라 들어온 이론과 연습끼리도 한 학기에. 고른 고급수학 2 가 수학 1 을 기다리느라 뒤에 놓이면 그 연습도 기다린다
    a, b = out["insects"]["at"], out["nuclear"]["at"]
    assert a["수학 1"] == a["수학연습 1"] and a["수학 2"] == a["수학연습 2"] == "2029-1" and a["생물학"] == a["생물학실험"] == "2028-2"
    assert b["수학 1"] == b["수학연습 1"] == "2029-1" and b["고급수학 2"] == b["고급수학연습 2"] == "2029-2"
    # 누른 여름학기에는 물리학실험 2 가 안 열리고, 그 실험이 있던 학기에는 자리가 없다: 둘 다 앉을 수 있는 학기로 모은다(update283)
    late = out["summer"]
    assert late["at"]["물리학 2"] == late["at"]["물리학실험 2"] and late["not"] == [] and late["picked"]["물리학 2"]["term"] != "2027-S"
    # 전공 요건에 실험만 적혀 있는 학과: 물리학 1 을 고르면 물리학실험 2 보다 앞에 있던 물리학실험 1 이 그 학기로 온다
    lab = out["planned lab"]
    assert lab["at"]["물리학 1"] == lab["at"]["물리학실험 1"] > lab["at"]["물리학실험 2"] and lab["came"] == lab["not"] == []
    # 고르지 않은 로드맵에서도: 1학점짜리 연습이 먼저 앉은 학기에 수학 1 의 자리가 없으면 연습이 옮겨 온다. 계절학기로도
    a, b = out["building 2026"]["at"], out["medicine"]["at"]
    assert a["수학 1"] == a["수학연습 1"] and b["생물학"] == b["생물학실험"] == "2027-S"


def test_a_lecture_and_its_lab_come_together(out):
    """연계된 이론과 실험은 같은 학기에 수강해야 한다(기초교양 이수규정). 하나를 고르면 짝도 그 학기에 들어온다. 고급물리학 1 과 고급화학은 제 번호의 실험이 없고 물리학실험 1, 화학실험을 같이 수강한다"""
    first = out["korean"]
    for name, pair in {"theory": ("물리학 1", "물리학실험 1"), "lab": ("물리학실험 1", "물리학 1"), "honors": ("고급물리학 1", "물리학실험 1"), "honors chemistry": ("고급화학", "화학실험")}.items():
        a, (mine, came) = out[name], pair
        assert a["came"] == [came] and a["at"][mine] == a["at"][came] and list(a["picked"]) == [mine] and a["not"] == [], name
        assert a["credits"] == first["credits"] and a["ge"] == first["ge"] and "수학·과학·컴퓨팅" not in slots(a) and slots(a)["교양 학점"][:2] == (2, 1), name
    # 짝이 없거나 이미 수강했으면(고급물리학 1 의 실험도) 오지 않는다
    assert all(out[k]["came"] == [] for k in ("no lab", "had lab", "had theory", "had honors"))
    # 교양 학점 자리에서 고른 것도
    two = out["two sciences"]
    assert sorted(two["came"]) == ["물리학실험 1", "생물학실험 1"] and two["picked"]["생물학 1"]["row"] == "교양 학점" and two["at"]["생물학 1"] == two["at"]["생물학실험 1"] and "교양 학점" not in slots(two)
    # 데려온 짝의 학점도 그 자리의 것이다: 4학점 자리는 물리학실험과 물리학으로 다 찬다
    assert out["no room"]["came"] == ["물리학"] and out["no room"]["not"] == [["물리학실험 2", None]]
    # 고른 과목을 바꿀 목록은 데려온 짝도 빼고 본다: 고르기 전의 자리에서 고른 것만 없다
    was, now = names(out["area"], "자연과 기술, 생명과 환경"), out["area one"]["picked"]["고급수학 1"]
    assert "고급수학 1" in was and now["left"] == len(was) - 1
    # 둘 다 고른 기록은 먼저 고른 것만 고른 것이다. 짝에는 바꾸기와 빼기가 없다. 둘 다 고른 것으로 두면 하나를 빼도 다른 것이 도로 데려와 뺄 길이 없다
    for name, mine, came in (("both", "물리학 1", "물리학실험 1"), ("both back", "물리학실험 1", "물리학 1")):
        a = out[name]
        assert a["not"] == [[came, None]] and a["picked"][mine]["out"] is True and a["picked"][came]["out"] is None and a["at"][mine] == a["at"][came], name


def test_a_lab_follows_its_lecture_when_it_is_moved(out):
    """한쪽을 옮기면 짝도 따라가고 거기가 짝의 원래 학기다. 둘을 따로 옮길 수도 있다: 그때 되돌릴 학기는 없다(옮김을 지우면 다시 따라가 버린다)"""
    for name in ("theory moved", "lab moved"):
        a = out[name]
        assert a["moved"].keys() == {"물리학 1", "물리학실험 1"} and a["at"]["물리학 1"] == a["at"]["물리학실험 1"] == "2028-1", name
    was = out["theory"]["at"]["물리학 1"]
    assert out["theory moved"]["moved"] == {"물리학 1": [was, "2028-1", was], "물리학실험 1": [was, "2028-1", "2028-1"]}
    assert out["lab moved"]["moved"] == {"물리학실험 1": [was, "2028-1", was], "물리학 1": [was, "2028-1", "2028-1"]}
    assert out["apart"]["moved"] == {"물리학 1": [was, "2028-1", None], "물리학실험 1": [was, "2029-1", None]}
    assert was == "2027-1" and out["left behind"]["moved"] == {"물리학 1": [was, "2028-1", was]} and out["left behind"]["at"]["물리학실험 1"] == was
    # 다른 학기에 앉았다가 한 학기로 모은 짝도 같이 옮긴다. 물리학실험 2 는 여름에 안 열리니 물리학 2 만 간다
    at, a, b = out["summer"]["at"]["물리학 2"], out["summer moved"]["moved"], out["no lab in summer"]
    assert a == {"물리학 2": [at, "2029-2", at], "물리학실험 2": [at, "2029-2", "2029-2"]}
    assert b["moved"].keys() == {"물리학 2"} and b["at"]["물리학 2"] == "2028-S" and b["at"]["물리학실험 2"] == out["no lab in summer"]["moved"]["물리학 2"][0]
    # 외국어 진행 강좌로 넣은 화학도 그 실험을 따라간다
    c = out["life moved"]["moved"]
    assert c == {"화학실험": [c["화학"][0], "2027-1", c["화학"][0]], "화학": [c["화학"][0], "2027-1", "2027-1"]}


def test_a_lecture_apart_from_its_lab_is_told(out):
    """같은 학기에 수강해야 하는 둘이 다른 학기에 놓이면 둘 다 알린다(update297). 표시가 없으면 그대로 따라갔다가 규정에 어긋난다"""
    def torn(a, b):  # 떨어진 a 와 b 의 답
        at = out_["at"]
        return at[a] != at[b] and out_["parted"] == {a: [b, at[b]], b: [a, at[a]]}

    # 고르기만 했는데: 물리학 2 를 누른 학기에 놓으면 실험이 들어갈 틈이 없고, 둘 다 들어가는 학기도 없다
    out_ = out["no room for lab"]
    assert torn("물리학 2", "물리학실험 2") and out_["at"]["물리학 2"] == "2027-2" and out_["came"] == ["물리학실험 2"] and out_["not"] == []
    # 둘을 따로 옮겼을 때
    for name in ("apart", "left behind"):
        out_ = out[name]
        assert torn("물리학 1", "물리학실험 1"), name
    out_ = out["honors left behind"]  # 고급물리학 1 의 실험은 물리학실험 1 이다
    assert torn("고급물리학 1", "물리학실험 1")
    # 둘은 알리지 않는다(update299, 디자인 297판). 여름에 이론만 열리면 실험은 정규 학기에 수강할 수밖에 없고, 안 열리는 학기에 놓인 과목에는 그것이 먼저다(짝에는 알린다)
    a = out["no lab in summer"]
    assert a["at"]["물리학 2"] == "2028-S" != a["at"]["물리학실험 2"] and a["parted"] == a["warned"] == {}
    a = out["closed term"]
    assert a["warned"].keys() == {"물리학 1"} and a["warned"]["물리학 1"][0] == "not_offered" and a["parted"] == {"물리학실험 1": ["물리학 1", "2028-2"]}
    # 나머지 학생에게는 없다. 이미 수강한 짝도 알리지 않는다
    assert [k for k, a in out.items() if a.get("parted")] == [k for k in out if k in ("apart", "left behind", "honors left behind", "closed term", "no room for lab", "taught apart", "tapped and free", "retried", "closed winter")]
    assert out["had lab"]["at"]["물리학 1"] and out["had lab"]["parted"] == {}


def test_terms_that_part_a_pair_are_told_before(out):
    """옮기기 전에 학기마다 알려 주는 까닭(moveTo, update299): 짝이 따라오지 못해 떨어지는 학기에는 parted, 따라오는 학기에는 둘의 까닭을 합친 것. 놓은 뒤에야 짝에 경고가 붙으면 늦다"""
    def opens(name, course):
        return {t for t, bars in out[name]["ahead"][course].items() if "not_offered" not in bars}

    def told(name, course, mate):  # 떨어진다고 알려 주는 학기. 안 열리는 학기에는 안 열린다는 것만
        got = {t for t, bars in out[name]["ahead"][course].items() if ["parted", mate] in bars}
        assert got <= opens(name, course), (name, course)
        return got

    # 한 학기에 있으면 어디로 가도 따라온다. 따로 옮겼으면 짝이 있는 학기에만 없다
    assert told("theory", "물리학 1", "물리학실험 1") == told("theory", "물리학실험 1", "물리학 1") == set() and len(opens("theory", "물리학 1")) >= 3
    for name, a, b in (("apart", "물리학 1", "물리학실험 1"), ("taught apart", "수학 2", "수학연습 2")):
        for x, y in ((a, b), (b, a)):
            assert told(name, x, y) == opens(name, x) - {out[name]["at"][y]} and len(opens(name, x)) >= 3, (name, x)
    # 여름에 이론만 열려서 떨어진 짝은 어느 쪽을 들어도 알리지 않는다
    assert told("no lab in summer", "물리학 2", "물리학실험 2") == told("no lab in summer", "물리학실험 2", "물리학 2") == set()
    # 물리학실험 2 만 보면 아무 문제가 없는 학기인데, 따라오는 물리학 2 를 먼저 수강해야 하는 전공 과목이 그 앞에 있다
    then = out["electrical lab moved"]
    assert then["at"]["물리학 2"] == then["at"]["물리학실험 2"] == "2029-2" and then["warned"].keys() == {"물리학 2"}
    assert out["electrical lab"]["ahead"]["물리학실험 2"]["2029-2"] == then["warned"]["물리학 2"] and "next" in then["warned"]["물리학 2"]
    # 이미 그 학기에 있는 짝의 까닭은 그 짝에만 붙는다: 생물학실험을 따라온 생물학은 다른 과목과 시간이 겹치고, 실험은 겹치지 않는다
    lab = out["pharmacy lab moved"]
    assert lab["at"]["생물학"] == "2028-1" and "clash" in lab["warned"]["생물학"] and lab["ahead"]["생물학실험"]["2028-1"] == lab["warned"]["생물학실험"] == ["full"]
    # 물어봐도 로드맵은 그대로라 어느 과목부터 물어봐도 답이 같다
    assert out["asked 1"]["ahead"] == out["asked -1"]["ahead"] and out["asked 1"]["ahead"]["생물학"]["2027-1"] == ["full"]


def test_pairs_share_a_term_when_time_is_short(out):
    """남은 학기가 모자란 로드맵에서도 교양의 이론과 실험은 한 학기에 둔다(update299): 전에는 아무것도 옮기지 않은 학생에게도 떨어진 짝이 있었다"""
    for name, a, b in (("statistics", "통계학", "통계학실험"), ("architecture", "통계학", "통계학실험"), ("biology", "생물학 1", "생물학실험 1")):
        x = out[f"crowded {name}"]
        assert x["parted"] == {} and x["at"][a] == x["at"][b], name


def test_lectures_put_in_for_their_language_are_not_alone(out):
    """외국어 진행 강좌를 채우려고 로드맵이 넣는 수학, 과학 과목도: 전에는 수학연습 1 만 있고 수학 1 이 없는 로드맵이 있었다"""
    pairs = [(f"{a} {n}", f"{b} {n}") for a, b in (("수학", "수학연습"), ("물리학", "물리학실험"), ("화학", "화학실험"), ("생물학", "생물학실험")) for n in (1, 2)]
    seen = 0
    for who_ in [*(f"taught {pid}" for pid in TAUGHT), "region 2022"]:
        at = out[who_]["at"]
        for a, b in pairs:
            assert at.get(a) == at.get(b), (who_, a, b)
            seen += a in at
    assert seen >= 5


def test_a_slot_holds_a_lecture_with_its_lab(out):
    """교양 자리 하나는 이론과 그 실험이나 연습이다(update301). 전에는 이론만의 학점으로 나눠서 수학 12학점이 2학점 자리 여섯, 과학 4학점이 3학점과 1학점 자리라, 그런 과목은 없는 자리가 있고 실험 몫은 다른 학기로 갔다.
    적는 수는 과목 수다: 물리학 1 과 물리학실험 1 의 자리는 4학점, 두 과목"""
    def seats(name, row):  # 학기 차례로 [학점, 과목 수]
        return [(credits, count) for _, title, credits, count in out[name]["seats"] if title == row]

    assert seats("mechanical", "수학") == [(3, 2), (3, 2), (3, 1), (3, 1)]  # 수학 1, 수학 2 와 그 연습, 공학수학 1, 공학수학 2 가 저마다 다른 학기다
    for name, row, credits in (("mechanical", "과학", 12), ("mathematics", "과학 과목", 16), ("biology 2024", "과학적 사고와 실험", 12)):  # 셋째 줄은 실험도 과목 수에 든다: 3과목 + 해당 실험 = 6과목 12학점
        xs = seats(name, row)
        assert sum(c for c, _ in xs) == credits and all(c == 2 * n and n % 2 == 0 for c, n in xs), (name, xs)
    assert seats("biology 2024", "수량적 분석과 추론") == [(3, 2)]
    assert seats("ship", "물리학") == [(3, 1), (3, 1)]  # 실험을 과목으로 넣은 줄에서는 이론만


def test_a_slot_shares_the_term_of_the_lab_it_goes_with(out):
    """이론은 고르는 자리로, 그 실험은 과목으로 넣는 학과에서도 둘을 한 학기에 둔다(update301). 전에는 물리학실험 1 이 2027년에, 물리학의 자리가 2029년에 있었다"""
    for pid in LABS:
        for year in (2022, 2024, 2026):
            a, both = out[f"lab apart {pid} {year}"], []
            rows = {row for _, row, *_ in a["seats"] if row in ("물리학", "과학", "과학적 사고와 실험")}
            for lab in ("물리학실험 1", "물리학실험 2"):
                lecture = lab.replace("실험", "")
                if lecture in a["at"]:  # 전기·정보공학부의 물리학 2 는 과목이다
                    assert a["at"][lecture] == a["at"][lab], (pid, year, lab)
                else:
                    both.append(any(term == a["at"][lab] and row in rows for term, row, *_ in a["seats"]))
            assert all(both) and turn(a["at"]["물리학실험 1"]) < turn(a["at"]["물리학실험 2"]), (pid, year, both)  # 자리를 따라가다 실험 2 가 실험 1 을 앞서지도 않는다


def test_labs_share_the_term_of_the_slot_with_a_second_major(out):
    """복수전공이나 부전공까지 넣어 학기가 빠듯해도 실험은 그 이론을 고를 자리와 한 학기다(update302, QA 1/2). 자리를 먼저 잡으면 못 넣는 것이 생겨 자리를 나중에 둘 때, 전에는 실험 둘이 2027년에 남고 자리 둘은 2029년에 있었다.
    이론의 자리가 여름학기면 실험은 따라가지 않는다(update303, QA 1/2): 지난여름에 안 열린 물리학실험 1 이 여름학기에 `시간 미정`으로 놓였다. 못 채울 자리와 맞바꾸느라 실험을 둔 학기의 자리를 여름학기로 보내지도 않는다"""
    for pid, other, _, regular in WITH:
        a = out[f"lab with {pid} {other}"]
        labs, seats = [a["at"][f"물리학실험 {n}"] for n in (1, 2)], [term for term, row, *_ in a["seats"] if row == "물리학"]
        assert a["lost"] == [] and len(seats) == 2 and [lab[5] for lab in labs] == ["1", "2"] and all(lab == seat or seat[5] in "SW" for lab, seat in zip(labs, seats)), (pid, other, labs, seats)
        assert (labs == seats) == regular, (pid, other, labs, seats)
        for n in (1, 2):  # 자리의 학기에 두었어도 옮길 때는 실험이 열리는 학기 모두
            assert [t for t, why in a["ahead"][f"물리학실험 {n}"].items() if t[5] in "12" and "not_offered" not in why] == [f"{year}-{n}" for year in (2027, 2028, 2029)], (pid, other, n)


def test_a_pick_does_not_send_a_lab_to_summer(out):
    """과목을 고른 뒤에도 실험은 지난해에 안 열린 여름학기로 비키지 않는다(update303). 여름학기 자리에서 고급수학연습 1 을 고르면 둘이 2027년 1학기에 앉으면서 물리학실험 1 이 여름학기로 밀렸다.
    그러지 않으면 고른 과목이 들어갈 수 없을 때만 비킨다"""
    a, b = out[f"lab beside {PHILOSOPHY}"], out[f"lab beside {FOOD}"]
    assert a["not"] == b["not"] == [] and a["at"]["고급수학 1"] == a["at"]["고급수학연습 1"] and a["at"]["물리학실험 1"][5] == "1"
    assert b["at"]["고급수학 1"] == b["at"]["고급수학연습 1"] and b["at"]["물리학실험 1"][5] == "S" and "시간 미정" in b["tags"]["물리학실험 1"]


def test_a_lab_waits_for_a_summer_only_when_something_is_left_out(out):
    """지난여름에 안 열린 실험을 여름학기에 두는 것은 그러지 않으면 빠지는 과목이 있을 때만이다(update303): 여기서는 플라즈마전자역학 2 가 빠졌다. 그 뒤에 과목을 골라도 실험은 있던 학기에 그대로다"""
    for a in (out["lab in summer 0"], out["lab in summer 1"]):
        assert a["lost"] == a["not"] == [] and a["at"]["물리학실험 1"] == "2027-S" and "시간 미정" in a["tags"]["물리학실험 1"]


def test_slots_of_earlier_courses_come_first(out):
    """넣은 과목의 앞 과목을 고를 자리는 그 과목보다 앞 학기다(update302, QA 1/2): 공학수학 1, 2 를 고를 자리와 공학수학 3, 물리학 1, 2 의 자리와 기초회로 이론 및 실습, 화학 1, 2 의 자리와 유기화학의 기초"""
    for name, row, course in (("civil after a year", "수학", "공학수학 3"), ("chips", "과학", "기초회로 이론 및 실습"), ("drugs", "과학", "유기화학의 기초")):
        a = out[name]
        terms = [turn(term) for term, title, *_ in a["seats"] if title == row]
        assert a["lost"] == [] and len(terms) == 2 and max(terms) < turn(a["at"][course]), name
    # 다 못 넣는 로드맵에서는 공학수학 3 의 앞 과목이 아니라, 처음부터 차례대로 남는다: 수학 1, 수학 2 와 그 연습
    assert [s for s in out["too full"]["seats"] if s[1] == "수학"] == [["2030-1", "수학", 6, 4]]


def test_a_course_shares_its_own_year_with_the_slot_before_it(out):
    """앞 과목을 고를 자리는 그 과목의 권장 학기까지 와도 된다(update303, QA 1/2). 전에는 자리보다 뒤 학기만 보아서, 3학년이 차 있으면 2학년 2학기의 공학수학 3 이 4학년 2학기로 갔다"""
    for name, courses in (("mechanical after a year", {"공학수학 3": "2027-2"}), ("chemical after a year", {"물리화학 2": "2027-2", "무기 및 재료화학": "2028-2"})):
        a = out[name]
        assert a["lost"] == [] and {k: a["at"][k] for k in courses} == courses, name
    terms = [term for term, row, *_ in out["mechanical after a year"]["seats"] if row == "수학"]  # 공학수학 1, 2 의 자리. 둘은 한 학기가 아니다
    assert terms == ["2027-1", "2027-2"]


def test_slots_in_seasonal_terms_have_a_course_to_pick(out):
    """계절학기의 교양 자리에는 최근 세 해의 그 계절학기에 열린 과목이 있다(update303, 디자인 1/2). 전에는 열린 적이 없는 `베리타스`의 자리가 겨울학기에 있는데도 다 넣었다고 했다"""
    assert {k: a["half"]["empty"] for k, a in out.items() if k != "anyone" and a["half"]["empty"]} == {}
    seats = out["physics"]["seats"]
    assert [term[5] for term, row, *_ in seats if row == "베리타스"] == ["2"] and any(term[5] == "W" for term, *_ in seats)


def test_lists_tell_what_opens_in_the_seasonal_term(out):
    """계절학기의 자리, 거기서 고른 과목, 거기로 옮긴 과목의 목록에는 과목마다 그 계절학기에 열리는지를 적는다(update303, 디자인 299판: 열리는 과목이 앞에 온다).
    로드맵이 계절학기에 놓은 과목과 짝을 따라간 과목에는 적지 않는다: 바꾼 과목이 그 학기에 안 남을 때가 많다. 정규 학기에도 적지 않는다"""
    assert {k: a["half"]["wrong"] for k, a in out.items() if k != "anyone" and a["half"]["wrong"]} == {}
    assert "고급영어: 문학" in out["physics pick"]["half"]["here"] and sorted(out["sports"]["half"]["plain"]) == ["스키", "요트"]  # 요트와 스키는 로드맵이 계절학기에 놓은 과목이다
    assert "물리학 2" in out["no lab in summer"]["half"]["here"] and "물리학 1" in out["closed winter"]["half"]["here"]
    a = out["taught to summer"]["half"]  # 수학 2 를 여름학기로 옮겼고 수학연습 2 가 따라갔다
    assert "수학 2" in a["here"] and "수학연습 2" in a["plain"]


def test_an_earlier_pick_gives_way_last(out):
    """이어 고를 때 먼저 고른 과목은 제 학기에 남는다(update302, QA 1/2). 전에는 새 과목이나 그 선이수가 차례에서 앞이면 먼저 고른 과목을 밀어냈다: 물리의 기본 2 가 2027년 2학기에서 2029년 2학기로.
    번호가 앞인 과목을 나중에 골라도 먼저 고른 과목은 그대로 두고, 새 과목을 그보다 앞 학기에 둔다"""
    for name, first, term in (("stays one", "물리의 기본 2", "2027-2"), ("stays two", "프랑스어권 문화의 이해", "2028-2"), ("stays before a prerequisite", "공학수학 1", "2027-1"), ("number goes before", "물리학 2", "2027-2")):
        a = out[name]
        assert a["not"] == [] and len(a["picked"]) == 2 and a["at"][first] == term, name
    for name, one, two in (("stays before a prerequisite", "고급수학 1", "고급수학 2"), ("number goes before", "물리학 1", "물리학 2")):
        assert turn(out[name]["at"][one]) < turn(out[name]["at"][two]), name
    a = out["retried"]  # 학기가 차 있어도 다른 과목이 비켜서 들어간다. 먼저 고른 과목도 로드맵에 남는다
    assert a["not"] == [] and a["at"]["고급물리학 1"] == "2028-1" and "고급영어: 발표" in a["at"]


def test_a_pick_keeps_its_prerequisite(out):
    """고른 과목을 따라온 과목이 번호가 앞인 과목과 한 학기에 놓여도 이어진 선이수로 적는다(update301, QA 1/2). 손으로 옮겼을 때만 적어서, 수학 1 과 한 학기가 된 수학 2 에 '이어진 선이수 과목이 없어요'라고 했다"""
    a = out["exercise early"]
    assert a["at"]["수학 1"] == a["at"]["수학 2"] == a["at"]["수학연습 2"] == "2028-1"
    assert a["after"]["수학 2"] == ["수학 1"]


def test_a_pick_comes_back_to_its_tapped_term(out):
    """뒤에 고른 과목의 자리가 생기면 먼저 누른 학기로 돌아온다(update301): 물리교육과 2023학번이 생물학 1 까지 고르고 2027-2 의 1학점 자리에서 고른 수영 3 이 2029-2 에 놓였다"""
    a = out["tapped and free"]
    assert a["not"] == [] and a["at"]["수영 3(자유형)"] == "2027-2"


def test_a_later_pick_never_drops_an_earlier_one(out):
    """교양 총 학점의 자리에서 고른 과목은 뒤에 고른 과목이 그 학점을 다 채워도 남는다(update301). 전에는 말없이 사라졌다: 일본언어문명전공 2026학번의 영시의 이해 다음에 생물학 1"""
    a = out["earlier stays"]
    assert a["not"] == [] and {"서양미술사입문", "영시의 이해", "생물학 1"} <= a["picked"].keys() and a["at"]["영시의 이해"] == "2027-1"


def test_half_year_tags_are_left_out_in_seasonal_terms(out):
    """계절학기에 열려서 거기 놓인 과목과 거기서 고를 과목에는 '1학기만', '2학기만'을 달지 않는다(update302, QA 1/2: '4학년 여름학기 · 물리학 · 2학기만'). 그 학기에 안 열리는 것에는 단다.
    여름학기에도 열리는 과목은 '1학기와 여름학기만'이다(update303)"""
    assert {k: a["half"]["open"] for k, a in out.items() if k != "anyone" and a["half"]["open"]} == {}
    a, b, c = out["no lab in summer"], out["closed term"], out["closed winter"]  # 물리학 2 를 여름학기로, 물리학 1 을 2학기와 겨울학기로 옮긴 것
    assert not any("학기만" in t for t in a["tags"]["물리학 2"]) and "2학기만" in a["tags"]["물리학실험 2"] and a["half"]["shut"] > 0
    assert "1학기와 여름학기만" in b["tags"]["물리학 1"] and "1학기와 여름학기만" in c["tags"]["물리학 1"] and c["at"]["물리학 1"] == "2028-W"


def test_lectures_put_in_for_their_language_go_to_any_term(out):
    """외국어 진행 강좌를 채우려고 넣은 교양도 어느 분반이든 열리는 학기로 옮긴다(update298, 사용자 12/31 "여기서 내가 수2를 계절에 듣는다 하고 싶은데"). 전에는 그 언어로 진행하는 분반이 없으면 안 열리는 학기라고 했다.
    그런 학기로 가면 세지 않고 일반선택 자리에 표시한다. 짝도 같이 가고 나머지 과목은 그대로다"""
    math, was = {"수학 2", "수학연습 2"}, out["taught"]
    home = was["at"]["수학 2"]
    assert math <= set(was["spoken"]) and was["at"]["수학연습 2"] == home == "2027-2" and was["marked"] == 0
    for name, mine, mate in (("taught to summer", "수학 2", "수학연습 2"), ("exercise to summer", "수학연습 2", "수학 2")):
        a = out[name]
        assert a["moved"] == {mine: [home, "2028-S", home], mate: [home, "2028-S", "2028-S"]} and a["warned"] == a["parted"] == {}, name
        assert a["at"] == {**was["at"], **dict.fromkeys(math, "2028-S")} and a["credits"] == was["credits"] and a["lost"] == [], name
        assert not math & set(a["spoken"]) and a["marked"] >= 4, name
    a = out["taught apart"]
    assert a["moved"] == {"수학 2": [home, "2028-S", None], "수학연습 2": [home, "2029-S", None]} and a["parted"].keys() == math
    # 그 언어로 진행하는 분반이 있는 학기로 가면 그대로 센다. 둘 다 외국어 진행 강좌로 들어온 짝도 서로 따라간다
    was = out["taught both"]
    assert {"수학 1", "수학연습 1"} <= set(was["spoken"]) and was["at"]["수학 1"] == was["at"]["수학연습 1"] == "2027-1"
    for name in ("taught both later", "taught both later by exercise"):
        a = out[name]
        assert a["at"] == {**was["at"], "수학 1": "2028-1", "수학연습 1": "2028-1"} and a["spoken"] == was["spoken"] and a["marked"] == was["marked"] and a["parted"] == {}, name
    a = out["animals to summer"]  # 이론만 외국어 진행 강좌로 셌다
    assert a["at"]["수학 1"] == a["at"]["수학연습 1"] == "2027-S" and "수학 1" not in a["spoken"] and a["marked"] == 3
    # 옮기거나 바꾼 뒤에 옮길 수 없는 새 과목이 들어오지 않는다
    assert {k: a["stuck"] for k, a in out.items() if a.get("stuck")} == {}


def test_a_pick_sits_in_the_term_of_the_tapped_slot(out):
    """누른 자리만 없어지고 나머지 자리는 그대로다. 2학기에만 열리는 과목을 1학기 자리에서 고르면 가까운 학기에 놓인다"""
    row, first = "지성의 열쇠", out["korean"]["spots"]["지성의 열쇠"]
    assert len(first) == 2
    for name, code, term in (("korean 2027-1", "동아시아의 왕권", "2027-1"), ("korean 2027-2", "동아시아의 왕권", "2027-2"), ("korean elsewhere", "고대그리스.로마문학의 세계", "2027-1")):
        a, less = out[name], {**first, term: first[term] - 1}
        assert a["spots"][row] == {t: n for t, n in less.items() if n} and (a["picked"][code]["term"] == term) == (name != "korean elsewhere"), name
    # 같이 들어온 고급수학 1 과 한 학기에: 고급수학연습 1 만 들어가는 더 가까운 학기가 있어도
    lab = out["ship term"]
    assert lab["came"] == ["고급수학 1"] and lab["at"]["고급수학 1"] == lab["at"]["고급수학연습 1"]


def test_a_slot_has_at_least_one_credit(out):
    """화학교육과의 '과학 12학점'은 여섯 과목이다. 물리학 1 과 고급물리학 1 을 둘 다 수강하면 다섯 과목에 13학점이라, 남은 한 과목의 자리가 0학점이었다"""
    assert slots(out["chemistry"])["과학적 사고와 실험"][:2] == (1, 1) and out["chemistry"]["not"] == []


def test_any_course_fills_the_total(out):
    """'교양 학점' 자리. 교양이 아닌 과목으로 교양 줄을 채우면 총 학점이 모자라게 되어 새로 생기고, 거기서도 고른다"""
    assert "교양 학점" not in slots(out["building"])
    one, two = out["building one"], out["building two"]
    assert one["picked"]["머신러닝을 위한 기초 수학 및 프로그래밍 실습"]["row"] == "수량적 분석과 추론" and slots(one)["교양 학점"] == (2, 1, ANY)
    assert two["not"] == [] and two["picked"]["댄스스포츠"].items() >= {"row": "교양 학점", "area": "체육"}.items() and slots(two)["교양 학점"] == (1, 1, ANY)
    # 필수 선이수가 있으면 그 과목도 온다
    research = out["korean research"]
    assert research["picked"]["학생자율연구: 심화"]["row"] == "교양 학점" and research["came"] == ["학생자율연구: 탐구"] and "교양 학점" not in slots(research)
    # 화학 줄의 짝이 아닌 실험은 자유 선택 교양으로
    assert out["dental lab"]["picked"]["화학실험 1"].items() >= {"row": "자유 선택 교양", "area": "화학"}.items() and "자유 선택 교양" not in slots(out["dental lab"])


def test_total_slots_leave_out_what_does_not_count(out):
    """체육교육과 학생의 체육 실기는 졸업 학점이 아니다. 없어진 번호 체계의 과목은 다시 열리지 않는다. 이미 수강한 과목도 없다"""
    for who_, ask in ASKS.items():
        assert not {code for row in out[who_]["lists"].values() for *_, code in row} & {*ask.get("took", [])}, who_
    assert "교양 학점" in out["welfare"]["lists"]
    listed = out["sports"]["lists"]["교양 학점"]
    assert [n for a, n, _ in listed if a == "체육"] == ["손으로 이해하는 물질과 형상"] and len(listed) > 300
    rows = json.loads((ROOT / "data" / "requirements" / "course_map.json").read_text(encoding="utf-8"))["rows"]
    renumbered = {r["2024"]["code"] for r in rows if r.get("2024") and (r.get("2025") or r.get("2026"))}
    world = {code for a in out.values() for row in ("교양 학점", "선택교양", "학문의 세계") for *_, code in (a.get("lists") or {}).get(row, [])}
    assert len(world) > 400 and all(code[0] in "FCVE" or code in renumbered for code in world)


def test_earlier_picks_stay(out):
    """아홉을 차례로 골라도 먼저 고른 것이 빠지지 않는다"""
    a = out["earth"]
    assert len(a["picked"]) == len(EARTH_PICKS) and a["not"] == [] and a["lost"] == [] and {k: v[:2] for k, v in slots(a).items()} == {"과학적 사고와 실험": (1, 1)}


def test_moved_courses_are_in_the_area_of_the_entry_year(out):
    """자아탐색과 자아실현: 2025학번에게는 지성의 열쇠, 2026학번부터 지성의 확장(update282)"""
    mine = {year: out[f"self {year}"]["picked"]["자아탐색과 자아실현"] for year in (2024, 2025, 2026)}
    assert {y: (p["row"], p["area"]) for y, p in mine.items()} == {2024: ("학문의 세계", "역사와 철학"), 2025: ("지성의 열쇠", KEYS[1]), 2026: ("지성의 확장", WIDER[0])}
    now, new = out["korean 2025"], out["korean"]
    moved = {"자아탐색과 자아실현", "약과 건강", "현대국가와 행정", "생활구강건강관리", "불확실성의 수학적 이해"}
    assert moved <= {*names(now, "지성의 열쇠")} and not moved & {*names(now, "지성의 확장")}
    assert moved <= {*names(new, "지성의 확장")} and not moved & {*names(new, "지성의 열쇠")}
    # 교양 학점 자리의 목록에서도. 지금의 영역으로 요건을 보지 않는 2023학번에게는 편람에 있는 번호의 영역
    shown = {year: {n: a for a, n, _ in out[f"korean {year}"]["lists"]["교양 학점"] if n in moved} for year in (2023, 2025)}
    assert shown == {2023: dict.fromkeys(moved, WIDER[0]), 2025: {**dict.fromkeys(moved, KEYS[3]), "자아탐색과 자아실현": KEYS[1], "현대국가와 행정": KEYS[2]}}


def test_a_pick_can_be_changed_or_taken_out(out):
    """물리학 1 과 2 를 골랐다: 어느 쪽을 빼도 다시 들어오지 않으니 둘 다 바꿀 수 있다. 목록은 그 과목을 빼고 본 것이다"""
    assert all(p["left"] > 10 for p in out["aerospace"]["picked"].values()) and len(out["aerospace"]["picked"]) == 2
    assert out["korean one"]["picked"]["고대그리스.로마문학의 세계"]["left"] == len(names(out["korean"], "지성의 열쇠")) - 1
    assert all(p["out"] for name in ("korean one", "aerospace", "earth") for p in out[name]["picked"].values())
    # 고급수학 2 의 필수 선이수를 채운 수학 1 은 수학연습 1 을 골라서 들어왔다. 연습을 바꾸면 수학 1 도 같이 바뀌니 바꿀 수 있다
    assert out["nuclear"]["picked"]["수학연습 1"].items() >= {"out": True, "left": 2}.items()


def test_a_course_put_in_for_its_language_can_be_changed(out):
    """외국어 진행 강좌도 채우려고 로드맵이 교양 자리에 넣은 과목(동물생명공학전공의 수학 1)도 자리처럼 바꾼다. 고르면 도로 들어올 같은 갈래의 수학연습 1 은 목록에 없고, 다른 갈래를 고르면 넣어 둔 것이 빠진다"""
    math = {"생명과학을 위한 수학 1", "생명과학을 위한 수학 2", "고급수학 1", "고급수학연습 1", "고급수학 2", "고급수학연습 2"}
    was = out["animals"]["taught"]
    assert was["수학 1"]["why"] == ["수학", "외국어 진행 강좌"] and {n for _, n in was["수학 1"]["list"]} == math
    for name, before in (("animals slot", None), ("animals course", "F31.104"), ("animals later", None)):  # 자리에서, 그 과목을 눌러, 그 과목이 이제 로드맵에 없을 때(돌아올 것이 없어 자리에서 고른 것과 같다, update284)
        a = out[name]
        assert list(a["picked"]) == ["생명과학을 위한 수학 1"] and "생명과학을 위한 수학 2" in a["came"] and not {"수학 1", "수학"} & {*a["at"], *slots(a)} and a["from"] == [before], name
    assert out["animals course"]["picked"]["생명과학을 위한 수학 1"]["term"] == was["수학 1"]["term"]
    assert {k: {n for _, n in x["list"]} for k, x in out["crops"]["taught"].items()} == {"수학 1": math, "수학연습 1": math}
    assert "고급수학연습 1" in out["crops course"]["at"] and not {"수학 1", "수학연습 1"} & set(out["crops course"]["at"])
    # 제 짝도 목록에 없다(update283): 고급수학연습 1 을 수강해서 수학 1 만 넣었을 때 수학연습 1 을 고르면 수학 1 이 도로 들어온다
    assert [n for _, n in out["had exercise"]["taught"]["수학 1"]["list"]] == ["고급수학 1"]
    food = out["food"]["taught"]["컴퓨터의 개념 및 실습"]
    assert food["area"] == "컴퓨팅" and list(dict.fromkeys(a for a, _ in food["list"])) == ["수학", "물리", "컴퓨팅"]
    assert "컴퓨터의 개념 및 실습" not in out["food course"]["at"] and out["food course"]["picked"]["컴퓨팅 핵심: 컴퓨터로 생각하기"]["term"] == food["term"]


def test_lists_are_made_when_they_are_read(out):
    """화면은 로드맵을 그릴 때 자리와 과목을 다 읽지만 여는 목록은 하나다. '교양 학점'의 목록은 오백 과목이 넘는다"""
    assert {a["early"] for k, a in out.items() if k != "anyone"} == {0}


def test_a_pick_can_be_moved(out):
    a, b = out["korean one"], out["korean moved"]
    assert a["picked"]["고대그리스.로마문학의 세계"]["term"] != "2028-1" == b["picked"]["고대그리스.로마문학의 세계"]["term"] and slots(a) == slots(b)


def test_english_follows_the_teps_band(out):
    was, now = ([n for a, n, _ in out[k]["lists"]["외국어"] if a == "영어"] for k in ("mechanical", "mechanical teps"))
    assert len(was) > 5 and now and all(n.startswith("대학영어 2") for n in now) and slots(out["mechanical teps"])["외국어"][:2] == (3, 1)
    advanced = [n for a, n, _ in out["veterinary"]["lists"]["외국어"] if a == "영어"]
    assert advanced and all(n.startswith("고급영어") for n in advanced)
    # 자리로 못 두고 과목으로 넣는 영어: 인문대학은 구간이 낮으면 두 과목, 수의예과는 따로 적힌 고급영어: 발표가 영어 한 과목도 채운다
    assert [n for n in out["spanish teps"]["at"] if "영어" in n][:1] == ["대학영어 1"] and len([n for n in out["spanish teps"]["at"] if n.startswith("대학영어")]) == 2 and "영어" not in slots(out["spanish teps"])
    assert [n for n in out["veterinary 2023"]["at"] if "영어" in n] == ["고급영어: 발표"]


def test_picks_with_a_second_major(out):
    was, now = out["double"], out["double picks"]
    assert {k: v["row"] for k, v in now["picked"].items()} == {"고대그리스.로마문학의 세계": "학문의 세계", "초급스페인어 1": "제2외국어"} and now["not"] == []
    first = slots(was)
    assert first["제2외국어"] == (9, 3, TONGUES) and first["학문의 세계"] == (15, 5, WORLD)
    assert slots(now) == {**first, "제2외국어": (6, 2, TONGUES), "학문의 세계": (12, 4, WORLD)} and now["credits"] == was["credits"]  # 15학점, 다섯 영역이 아니라 네 영역이라 같은 영역에서 하나 더 들어도 된다


def test_anyone_can_fill_every_slot(out):
    """무작위 학생이 자리가 없어질 때까지 아무 과목이나 고른다: 먼저 고른 것이 빠지거나, 까닭 없이 못 넣거나, 누른 학기에 놓을 수 있는데 다른 학기에 놓거나, 뺄 수 없거나, 다 뺐을 때 처음과 다르면 bad.
    그다음 짝이 있는 과목을 옮겨 본다: 옮기기 전에 알려 준 까닭이 옮긴 뒤와 다르면 bad(update299)"""
    a = out["anyone"]
    assert a["bad"] == [] and a["students"] == 10 and a["picks"] - a["refused"] > 50 and a["still"] <= a["picks"] / 20
    assert a["moved"] > 15 and a["along"] > 5 and a["apart"] > 2
