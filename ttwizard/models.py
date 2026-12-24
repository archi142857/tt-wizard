"""자료형 정의.

시간은 모두 '하루 시작부터의 분'(0~1440)으로 다룬다. 09:30 → 570.
요일은 0=월 … 4=금 (토·일은 5·6, 탐색에서는 거의 안 쓰임).
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from collections.abc import Iterable

DAY_KO = "월화수목금토일"
DAY_INDEX = {ch: i for i, ch in enumerate(DAY_KO)}


def hm_to_min(text: str) -> int:
    """'09:30' → 570"""
    h, m = text.strip().split(":")
    return int(h) * 60 + int(m)


def min_to_hm(minute: int) -> str:
    """570 → '09:30'"""
    return f"{minute // 60:02d}:{minute % 60:02d}"


@dataclass(frozen=True)
class Meeting:
    """한 번의 수업 시간. 월수 분반은 Meeting 2개를 가진다."""

    day: int  # 0=월 … 4=금
    start: int  # 분
    end: int  # 분
    building: str  # 동 번호 문자열, 예: "301", "220-1". 미정이면 ""
    room: str = ""  # 원문 강의실 표기, 예: "301-118". 여러 곳이면 "5-116/5-208"(merge_duplicate_meetings)

    @property
    def day_ko(self) -> str:
        return DAY_KO[self.day]

    def overlaps(self, other: Meeting) -> bool:
        """같은 요일에 시간이 겹치면 True. 끝나는 시각 == 시작 시각은 겹침 아님."""
        return self.day == other.day and self.start < other.end and other.start < self.end

    def __str__(self) -> str:  # 디버깅용
        where = self.building or "미정"
        return f"{self.day_ko}({min_to_hm(self.start)}~{min_to_hm(self.end)}) {where}"


# 강의실 칸에 이런 값이 오면 '위치 없음'으로 본다.
_NO_LOCATION_WORDS = ("미정", "온라인", "비대면", "원격", "e-learning", "etl", "ETL", "none", "None", "nan")


def parse_building(place: str) -> tuple[str, str]:
    """강의실 원문 → (동 번호, 캠퍼스).

    SNUTT의 PlaceInfo 규칙을 따른다.
      '301-118'      → ('301', '관악')
      '220-1-201'    → ('220-1', '관악')   (세 조각이고 가운데가 한 글자면 앞 둘을 합침)
      '083-302'      → ('83', '관악')      (앞자리 0 제거)
      '#101-1-2'     → ('101-1', '연건')
      '*201'         → ('201', '평창')
      '미정' / ''     → ('', '관악')
    """
    text = (place or "").strip()
    campus = "관악"
    if text.startswith("#"):
        campus = "연건"
        text = text[1:]
    elif text.startswith("*"):
        campus = "평창"
        text = text[1:]
    text = text.replace("(무선랜제공)", "").strip()
    if not text or any(w in text for w in _NO_LOCATION_WORDS):
        return "", campus

    parts = [p for p in text.split("-") if p and not re.fullmatch(r"[A-Za-z]+", p)]
    if not parts:
        return "", campus
    if len(parts) == 3 and len(parts[1]) == 1:
        building = f"{parts[0]}-{parts[1]}"
    else:
        building = parts[0]
    building = building.lstrip("0") or "0"
    return building, campus


def split_place(place: str) -> tuple[str, str]:
    """강의실 원문 한 곳 → (동 번호, 호실). 동은 앞에서 떼므로 붙임표가 든 호실이 잘리지 않는다.
    '38-B105(무선랜제공)' → ('38', 'B105'), '2-104-1' → ('2', '104-1'), '220-1-201' → ('220-1', '201'), '500-D-101' → ('500', 'D-101')"""
    text = re.sub(r"\(.*?\)", "", place or "").strip().lstrip("#*")
    building, _ = parse_building(text)
    head = re.match(rf"0*{re.escape(building)}(?:-+|$)", text) if building else None
    return building, text[head.end():] if head else text


def _one_meeting(block: list[Meeting]) -> Meeting:
    """시간이 겹치는 수업들 → 처음부터 끝까지를 한 번으로 본 수업. 동선은 먼저 시작하는 곳(같으면 더 긴 것, 먼저 적힌 것)의 건물로 잰다."""
    if len(block) == 1:
        return block[0]
    start, end = min(m.start for m in block), max(m.end for m in block)
    main = min((m for m in block if m.building), key=lambda m: (m.start, -m.end), default=block[0])
    rooms: list[str] = []
    for m in [main, *(m for m in block if m is not main)]:
        when = "" if (m.start, m.end) == (start, end) else f"({min_to_hm(m.start)}~{min_to_hm(m.end)})"
        rooms += [r + when for r in m.room.split("/") if r and r + when not in rooms]
    return Meeting(main.day, start, end, main.building, "/".join(rooms))


def merge_duplicate_meetings(meetings: Iterable[Meeting]) -> tuple[Meeting, ...]:
    """한 분반 안에서 같은 요일에 시간이 겹치는 수업을 한 번의 수업으로 합친다. 강의실 원문은 '/'로 잇는다.
    편람은 반을 여러 강의실로 나눈 수업을 강의실마다 한 줄씩 적는다. 그대로 두면 겹치는 두 수업으로 보여 지각이 잘못 잡힌다.
      수(17:00~17:50) 5-116, 수(17:00~17:50) 5-208    → 수 17:00~17:50, 5-116/5-208
      월(17:00~17:50) 2-104-1, 월(17:00~17:50) 3-107  → 월 17:00~17:50, 2-104-1/3-107 (건물이 달라도)
      수(14:00~16:50) 61-321, 수(15:30~16:45) 61-105  → 수 14:00~16:50, 61-321/61-105(15:30~16:45) (일부만 겹치면 그 강의실의 시각을 붙인다)
    """
    blocks: list[list[Meeting]] = []
    for mt in meetings:
        hits = [b for b in blocks if any(mt.overlaps(x) for x in b)]
        if not hits:
            blocks.append([mt])
            continue
        hits[0].append(mt)
        for b in hits[1:]:  # 이 수업이 앞의 두 묶음을 잇는다
            hits[0].extend(b)
            blocks.remove(b)
    return tuple(_one_meeting(b) for b in blocks)


@dataclass(frozen=True)
class Section:
    """분반(강좌) 하나. (course_id, section_no)가 전역 키."""

    course_id: str  # 교과목번호, 예: "M1234.000100"
    section_no: str  # 강좌번호, 예: "001"
    course_name: str
    meetings: tuple[Meeting, ...]
    instructor: str = ""
    department: str = ""
    credit: float = 0.0
    classification: str = ""  # 교과구분(전필/전선/교양 …)
    program: str = ""  # 이수과정(학사/석사/박사/석박사통합)
    status: str = ""  # 개설상태(설강/폐강대상)

    @property
    def key(self) -> str:
        return f"{self.course_id}-{self.section_no}"

    @property
    def buildings(self) -> set[str]:
        return {m.building for m in self.meetings if m.building}

    @property
    def has_location(self) -> bool:
        return all(m.building for m in self.meetings) and len(self.meetings) > 0

    @property
    def label(self) -> str:
        """분반 표기: 061(나민애). 교수가 없으면 061(교수 미정). 웹 화면(app.js 의 sectionLabel)과 같다."""
        return f"{self.section_no}({(self.instructor or '').strip() or '교수 미정'})"

    def conflicts_with(self, other: Section) -> bool:
        return any(a.overlaps(b) for a in self.meetings for b in other.meetings)


@dataclass
class Course:
    """과목 하나와 그 후보 분반들. 사용자가 뺀 분반은 sections에서 제거해 둔다."""

    course_id: str
    name: str
    sections: list[Section] = field(default_factory=list)

    @property
    def n_sections(self) -> int:
        return len(self.sections)


def group_into_courses(sections: Iterable[Section]) -> dict[str, Course]:
    """Section 목록을 교과목번호 기준으로 Course로 묶는다."""
    courses: dict[str, Course] = {}
    for s in sections:
        c = courses.get(s.course_id)
        if c is None:
            c = courses[s.course_id] = Course(course_id=s.course_id, name=s.course_name)
        c.sections.append(s)
    return courses
