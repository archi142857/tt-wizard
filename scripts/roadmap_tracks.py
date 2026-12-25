"""로드맵 권장 학기(백엔드 update171, 사용자 12/2 '스누지니나 학과 사이트들 다 돌면서 조사하도록 해'):
서울대학교 교과과정(2024학년도 기준, snu.ac.kr/academics/undergraduate/curriculum 의 '전공별 교과목(학사)' PDF,
Undergraduate_Course_List_2024.pdf)의 '학사과정 전공과목 이수표준형태' 표에서 학과·전공마다 과목의 권장 학년과 학기를 읽는다.

  python scripts/roadmap_tracks.py <PDF> --out <폴더>          # 조사 자료(이수표준형태_2024.json, 이수표준형태_2024.md)
  python scripts/roadmap_tracks.py <PDF> --repo                # data/requirements/tracks.json(앱 과정 id 로. 법무 12/3 됨, update172)
  python scripts/roadmap_tracks.py --csv <학기표.csv> --source "<출처>" --repo   # 책자에 없거나 책자보다 새로운 학과 안내를 tracks.json 의 more 에(update178)
  python scripts/roadmap_tracks.py --csv <학기표.csv> --source "<출처>" --beside --repo   # 앞 안내를 두고 그 위에(같은 과목은 새 안내 값, update254)
  python scripts/roadmap_tracks.py --prereqs <선이수.csv> --source "<출처>" [--only <과정 id>] --repo   # 학과 이수체계도의 선이수 화살표를 prereqs 에(update178)
  python scripts/roadmap_tracks.py --rules <조사_교양_기초_선이수_20261215 폴더> --repo   # 과목에 걸린 선이수와 거꾸로 들으면 안 되는 짝을 prereqs 에(update187)

- 표는 학년(1~4, 건축학과 약학은 6까지) 줄 × 학기(I, II) 칸이다. 칸의 과목 번호만 읽는다(과목 이름과 해설 글은 옮기지 않는다). * 는 전공필수, ** 는 선택필수 표시.
  한 학년이 여러 줄이거나(정치외교학부, 역사학부) 한 칸이 두 학년이나 두 학기에 걸치기도 한다(서양화과, 의학과). 칸마다의 자리로 학년과 학기를 정한다(year_bands)
- 표 머리 바로 위 줄이 '이수표준형태'면 새 표, 쪽 맨 위에서 같은 머리로 시작하면 앞 쪽 표가 이어진 것. 머리 없이 이어진 것도 있다(사회복지학과, 의류학과)
- 학과 머리(번호. 이름, 큰 글씨)와 전공 머리(…전공으로 끝나는 굵은 낱말. '복수전공', '부전공' 이수규정 머리와 '타전공' 같은 것은 뺌)로 표가 어느 학과, 전공 것인지 정한다.
  학과 머리 바로 아래 전공 머리보다 앞에 있는 표(학부 1학년 전공탐색 과목 같은 것)는 학과 전체 것
- 앱 과정과 짝: 과정 파일의 program(전공 이름) 또는 unit(학과 이름)을 띄어쓰기와 가운뎃점을 빼고 맞춘다. 앱 이름에 붙은 학과 이름과 괄호는 떼고(short_name),
  연합전공과 연계전공은 둘을 이어서 맞춘다. 마지막 전공 아래에 있어도 학과 전체 것인 표가 있다(WHOLE)
- --csv 는 자료 조사가 학과 그림에서 옮긴 학기표다(칸: 과정 id, 과목 번호, 학년, 학기, 배치 유형). 번호를 모르는 칸, 무순서 추천, 아직 시행 전인
  '변경 예고' 칸, 그림이 틀린 칸(CHART_ERRORS)은 뺀다. '1~2'는 두 학기 다. 첨단융합학부(2024학년도 신설)는 학부 그림이 책자의 표보다 새로워 책자 것을 쓰지 않고(NEWER),
  화학생물공학부는 2026학년도 이수체계도가 책자보다 새롭다(그림에 없는 과목은 책자 값이 남는다)
- --prereqs 는 같은 조사의 화살표 표다(한 줄이 앞 과목 하나와 뒤 과목 하나). 빼는 것: 번호를 모르는 쪽이 있는 화살표(과목군 묶음), 개편안이라 아직 없는 과목,
  권장 학기가 같은 칸인 두 과목(한 학기에 듣게 짠 것이라 뒤로 미루면 안 된다). 표에 없는 것은 OFFICIAL 에 근거와 함께 적는다. 그림은 레포에 두지 않는다(법무 12/2)
- --rules 는 과목에 걸린 조건이다(update187, 사용자 12/15 '필수 선이수랑 권장 선이수는 꼭!!! 구분해야 함. 필수가 훨씬 중요해'). 학과와 상관없이 그 과목을 들으려면
  지켜야 해서 links 에 두고(모든 과정에 쓴다), 그 학부 강좌에만 걸린 조건과 권장은 programs 에 둔다. 폴더의 선이수.csv, 선이수_전공.csv, 역수강_금지.csv 와
  요건 줄 글에 이미 있는 선이수(ROW_LINKS)와 거꾸로 금지(ROW_ORDERS)를 읽는다. 다시 돌리면 이 자료(id: "rules")만 바뀌고 학과 안내는 그대로다
PDF 를 읽을 때만 pdfplumber 가 있어야 한다(pip install pdfplumber)
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CODE = re.compile(r"([A-Z]\d{4}\.\d{6}|\d{3,4}\.[A-Z]\d{3}|[A-Z]\d{2,4}\.\d{3}[A-Z]?|\d{3,4}[A-Z]?\.\d{3,4}[A-Z]?)(\*{0,2})")
DEPT = re.compile(r"^(\d{3,4}[A-Z]?)\.$")
# 책자에 잘못 적힌 번호: 같은 이름으로 편람에 열린 번호로 바로잡는다(2026-12-15. 전에는 앞뒤가 잘린 번호가 들어갔다)
TYPOS = {
    "M15878.001400": "M1587.001400",  # 67쪽 반도체 소재 및 공정(66쪽에는 맞게 적혀 있다)
    "M151.0021": "M1513.0021", "M151.0022": "M1513.0022", "M151.0023": "M1513.0023",  # 60쪽 친환경 선박 추진 시스템, 조선해양 학사논문연구 1, 2
    "500.E305": "500.E303", "500.E.400": "500.E400",  # 73쪽 교육봉사활동, 교직실무
    "M1788.M000": "M1788.000",  # 88쪽 도자공예사, 90쪽 금속공예사
    "M183.000900": "M1853.000900",  # 98쪽 다중언어교육의 이해
    "652.3280": "6521.2280",  # 124쪽 지휘실기
    "6532.3240": "6532.2240", "M2183.03300": "M2183.003300",  # 127쪽 관악실기, 이론(화성, 대위, 분석) 6
    "6543.1259": "6544.1259", "6544.1260": "6545.1260",  # 129쪽 국악작곡실기, 국악이론
    "38.301": "538.301",  # 154쪽 환경경영학
    "M0000.00500": "M0000.000500",  # 165쪽 확률과정론
}
TYPO = re.compile(r"(?<![\w.])(?:" + "|".join(map(re.escape, TYPOS)) + ")")
# 학과 그림의 학기가 틀린 칸: 넣지 않고 책자 값을 그대로 둔다
CHART_ERRORS = {("chem-bio-eng", "458.311A")}  # 무기 및 재료화학: 그림만 3-1. 학부 글의 2026학번 표준이수형태와 책자는 3-2 이고, 편람에는 2015년부터 2학기에만 열렸다
SOURCE = "서울대학교 교과과정(2024학년도 기준) 전공별 교과목(학사)의 이수표준형태"  # 출처 줄 글(법무 12/3): 화면은 앞에 '권장 이수 학기: '


# 마지막 전공 머리 아래에 있지만 학과(부) 전체 것인 표: 책자가 학과의 과목 목록 끝에 표 하나만 둔다. 국악과 표에는 다섯 전공의 실기가 다 들어 있다
WHOLE = {"정치외교학부", "국악과"}
# 책자의 학과 이름 → 앱의 학과 이름: '370X. 약학대학(6년제)'의 표가 옛 약학과(4년제) 과목 목록 바로 뒤에 있다. 약학과와 제약학과가 같이 쓴다
UNITS = {"약학과": "약학계열(6년제)"}
NEWER = {"첨단융합학부"}  # 학과 안내(more)가 책자의 표보다 새로운 학부
HALF = {"I": 1, "Ⅰ": 1, "II": 2, "Ⅱ": 2}  # 표 머리의 학기. 전각 로마 숫자로 적은 학과도 있다


def norm(name: str) -> str:
    return re.sub(r"[\s·⋅ㆍ・.()－\-]", "", str(name or ""))


def short_name(p: dict) -> str:
    """앱의 과정 이름을 책자의 전공 머리 꼴로: 앞에 붙은 학과 이름과 끝의 괄호를 뗀다('공예과 도자공예전공' → '도자공예전공', '건축학전공(5년제)' → '건축학전공')"""
    name, unit = re.sub(r"\([^()]*\)$", "", p["program"] or "").strip(), p["unit"] or ""
    return name[len(unit):].strip() if unit and name.startswith(unit + " ") else name


def _lines(words):
    rows = defaultdict(list)
    for w in words:
        rows[(round(w["top"]), w.get("fontname", ""), round(w.get("size", 0), 1))].append(w)
    return [(top, fn, size, sorted(ws, key=lambda w: w["x0"])) for (top, fn, size), ws in sorted(rows.items())]


def heads_of(page, pn: int) -> list[dict]:
    """쪽의 학과·전공 머리: [{pn, top, x0, kind: 'dept'|'major', code, name}]"""
    out = []
    for top, fn, size, ws in _lines(page.extract_words(extra_attrs=["size", "fontname"])):
        if top < 50:
            continue  # 쪽 머리
        txt = " ".join(w["text"] for w in ws)
        first = ws[0]["text"]
        if size >= 10.5 and DEPT.match(first):
            name = re.split(r"[（(]", " ".join(w["text"] for w in ws[1:]))[0]
            out.append({"pn": pn, "top": top, "x0": ws[0]["x0"], "kind": "dept", "code": DEPT.match(first).group(1), "name": name.strip()})
        elif "SandTm" in fn:
            m = re.match(r"^(\S+전공)(?=[\s(（]|$)", txt)
            if m and not m.group(1).startswith(("타", "주", "다")) and not m.group(1).endswith(("복수전공", "부전공", "연계전공", "연합전공")) and len(m.group(1)) > 3:
                out.append({"pn": pn, "top": top, "x0": ws[0]["x0"], "kind": "major", "code": None, "name": m.group(1)})
    return out


def half_columns(t, head: list) -> dict[int, tuple] | None:
    """표 머리 줄 → {학기: (왼쪽, 오른쪽)}. 학기표가 아니면 None"""
    if "학기" not in (head[0] or ""):
        return None
    at = {HALF[(x or "").strip()]: b for x, b in zip(head, t.rows[0].cells) if (x or "").strip() in HALF}
    return {h: (b[0], b[2]) for h, b in at.items()} if set(at) == {1, 2} else None


def year_bands(labels: list[tuple], cuts: list[float], start: float) -> list[tuple]:
    """학년 칸의 자리 [(위, 아래, [학년 …])]. labels [(글자 가운데, [학년 …])]: 학년 글자는 제 칸의 한가운데에 있어서 그 칸이 끝나는 자리는 앞 칸이 끝난 자리(start)에서
    글자까지의 두 배다. cuts(줄이 끝나는 자리들) 가운데 거기에 가까운 것. 맞는 자리가 없으면 글자가 든 줄만이고, 그 앞에 남은 줄은 앞 학년 것이다(연합전공 정보문화학은 첫 줄에만 학년을 적었다)"""
    out = []
    for mid, years in labels:
        want = 2 * mid - start
        end = min((y for y in cuts if y > mid), key=lambda y: abs(y - want), default=mid)
        if abs(end - want) > 6:
            start = max((y for y in cuts if y < mid), default=start)
            end = min((y for y in cuts if y > mid), default=mid)
            if out:
                out[-1] = (out[-1][0], start, out[-1][2])
        out.append((start, end, years))
        start = end
    return out


def covers(a: float, b: float, c: float, d: float) -> bool:
    """[a, b] 와 [c, d] 가 짧은 쪽의 반 넘게 겹치는가"""
    return min(b, d) - max(a, c) > min(b - a, d - c) / 2


def read_pdf(path: Path) -> list[dict]:
    """PDF → 표 목록 [{dept, dept_name, major, rows: {학년: {1: [(번호, 표시)], 2: [...]}}, pages}]"""
    import pdfplumber

    tables: list[dict] = []
    dept = major = None
    with pdfplumber.open(str(path)) as pdf:
        for pn, page in enumerate(pdf.pages, start=1):
            words = page.extract_words(extra_attrs=["size", "fontname"])
            heads = heads_of(page, pn)
            found = page.find_tables()
            events = [("head", h["top"], h) for h in heads] + [("table", t.bbox[1], t) for t in found]
            for kind, top, obj in sorted(events, key=lambda e: e[1]):
                if kind == "head":
                    if obj["kind"] == "dept":
                        dept, major = obj, None
                    else:
                        major = obj
                    continue
                t = obj
                cells = t.extract()
                if not cells:
                    continue
                x0, y0, x1, y1 = t.bbox
                halves, body = half_columns(t, cells[0]), list(zip(t.rows, cells))
                above = " ".join(w["text"] for w in words if y0 - 30 <= w["bottom"] <= y0)
                here = (dept and dept["code"], major and major["name"])
                follows = bool(tables) and y0 < 120 and tables[-1]["pages"][-1] == pn - 1
                if halves is None:  # 머리 없이 이어진 표: 앞 쪽 끝까지 간 표 뒤에 학기 두 칸만 있다
                    if not (follows and tables[-1]["here"] == here and tables[-1]["bottom"] > 740 and len(cells[0]) == 2 and t.rows[0].cells[0]):
                        continue
                    middle = t.rows[0].cells[0][2]
                    cur, halves, left, top = tables[-1], {1: (x0, middle), 2: (middle, x1)}, (x0 - 60, x0), y0
                else:
                    body, left, top = body[1:], (x0 - 2, t.rows[0].cells[0][2] + 1), t.rows[0].bbox[3]
                    titled = "이수표준형태" in above or "표준 이수체계" in above  # 바이오시스템공학전공의 트랙 B 는 뒤의 말로 적었다
                    if not titled and follows:
                        cur = tables[-1]  # 앞 쪽 표가 이어짐
                    elif titled or not any(x["here"] == here for x in tables):
                        cur = {"dept": dept and dept["code"], "dept_name": dept and dept["name"], "major": major and major["name"],
                               "title": "1학년" if "1학년" in above else "전공", "rows": {}, "pages": [], "here": here}
                        tables.append(cur)
                    else:
                        continue
                cur["pages"].append(pn)
                cur["bottom"] = y1
                labels: list[tuple] = []  # 학년 글자. '1-2'(역사학부)와 두 낱말로 나뉜 '3, 4'(동양화과)도 있다
                for w in sorted(words, key=lambda w: (round(w["top"]), w["x0"])):
                    if left[0] <= w["x0"] and w["x1"] <= left[1] and y0 <= w["top"] and w["bottom"] <= y1 + 1 and re.fullmatch(r"\d(?:[‧·,~\-]\d)?,?", w["text"]):
                        mid, years = (w["top"] + w["bottom"]) / 2, [int(x) for x in re.findall(r"\d", w["text"])]
                        if labels and abs(labels[-1][0] - mid) < 3:
                            labels[-1][1].extend(years)
                        else:
                            labels.append((mid, years))
                boxes = [(box, text) for r, row in body for box, text in zip(r.cells, row) if box and text]
                bands = year_bands(labels, sorted({box[3] for r, _ in body for box in r.cells if box}), top)
                for (bx0, by0, bx1, by1), text in boxes:
                    codes = CODE.findall(TYPO.sub(lambda m: TYPOS[m.group(0)], text))
                    for a, b, years in bands:
                        for year in years if codes and covers(by0, by1, a, b) else ():
                            slot = cur["rows"].setdefault(year, {1: [], 2: []})
                            for half, (hx0, hx1) in halves.items():
                                if covers(bx0, bx1, hx0, hx1):
                                    slot[half] += [c for c in codes if c not in slot[half]]
    return [{k: v for k, v in t.items() if k not in ("here", "bottom")} for t in tables]


def spread(text: str) -> list[int]:
    """'2' → [2], '1~2' → [1, 2], '무순서' → []"""
    ns = [int(x) for x in re.findall(r"\d+", str(text or ""))]
    return list(range(ns[0], ns[-1] + 1)) if ns else []


def read_csv(path: Path) -> dict[str, dict[str, list[str]]]:
    """자료 조사의 학기표 → {과정 id: {번호: ['2-1', …]}}"""
    out: dict = defaultdict(lambda: defaultdict(list))
    with open(path, encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            code = (r.get("과목 번호") or "").strip()
            if not CODE.fullmatch(code) or r.get("배치 유형") == "변경 예고" or (r["과정 id"], code) in CHART_ERRORS:
                continue
            for year in spread(r["학년"]):
                for half in spread(r["학기"]):
                    if (k := f"{year}-{half}") not in out[r["과정 id"]][code]:
                        out[r["과정 id"]][code].append(k)
    return {pid: {c: sorted(ks) for c, ks in sorted(v.items())} for pid, v in sorted(out.items())}


def with_more(data: dict, extra: dict, key: str = "more", beside: bool = False) -> dict:
    """tracks.json 에 학과 안내 하나(source, programs)를 더한다(key: 권장 학기는 more, 선이수는 prereqs). 같은 과정이 든 옛 안내는 바꾼다.
    beside 면 출처가 다른 앞 안내는 두고 뒤에 붙인다: 앱은 뒤의 것을 위에 얹으니 새 안내에 없는 과목은 앞 안내 값이 남는다"""
    keep = [m for m in data.get(key) or [] if m.get("id") or not set(m["programs"]) & set(extra["programs"]) or (beside and m["source"] != extra["source"])]
    return {**data, key: keep + [extra]}


# 그림에 없거나 한 줄로 못 옮긴 선이수를 학부 글에서: 과정 id → [(앞, 뒤, 필수인가)]. 생명과학부 학부 교과과정(biosci.snu.ac.kr, 2026-12-14)과 2024 교과목 개요.
# 생물학실험은 모든 학번 절에 선이수로 적혀 있고, 특수연구 1 과 두 번째 연구실습은 뒤 과목과 한 학기에 같이 들어도 된다고 해서 권장으로 둔다
OFFICIAL = {"life-sciences": [
    *((lab, exp, True) for lab in ("F35.104L", "F35.105L") for exp in ("M1410.000100", "M1410.000200")),  # 생물학실험 1, 2 → 생명과학전공실험 1, 2
    *((bio, exp, False) for bio in ("F35.104", "F35.105") for exp in ("M1410.000100", "M1410.000200")),  # 생물학 1, 2 → 전공실험(2025학번부터의 차례)
    ("M1410.000100", "3346.328", False), ("M1410.000200", "3346.328", False),  # 전공실험 → 특수연구 1
    *(("3346.328", lab, False) for lab in ("3346.324", "3346.414", "3346.325A", "3346.329A")),  # 특수연구 1 → 연구실습 1~4
    *((lab, "3346.412A", False) for lab in ("3346.324", "3346.414", "3346.325A", "3346.329A")),  # 연구실습 → 학위논문연구(넷 중 둘)
    ("3346.330", "3346.218", False),  # 생물학자를 위한 전산학개론 → 생물정보학개론
]}


def since(text: str) -> str | None:
    """'2027-1부터' → '2027-1', '2028학년도부터' → '2028-1', 안 적혔으면 None"""
    m = re.search(r"(20\d\d)(?:-([12])|학년도)부터", str(text or ""))
    return f"{m.group(1)}-{m.group(2) or 1}" if m else None


def read_prereqs(path: Path, cells: dict[str, dict[str, list[str]]], only: list[str] | None = None) -> tuple[dict, dict]:
    """자료 조사의 화살표 표 → ({과정 id: {뒤 과목: [{code, kind, from}]}}, 뺀 까닭마다 수). cells: 과정마다 권장 학기(같은 칸인 화살표를 뺀다)"""
    edges: list = []
    with open(path, encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            if only and r["과정 id"] not in only:
                continue
            why = "개편안" if "개편안" in (r.get("비고") or "") else None
            edges.append((r["과정 id"], r["앞 과목 번호"].strip(), r["뒤 과목 번호"].strip(), r["필수인지 권장인지"] == "필수", since(r["시행 시점"]), why))
    for pid in dict.fromkeys(e[0] for e in edges):
        edges += [(pid, a, b, must, None, None) for a, b, must in OFFICIAL.get(pid, [])]
    out: dict = defaultdict(dict)
    cut: dict[str, int] = defaultdict(int)
    for pid, a, b, must, start, why in edges:
        if not (CODE.fullmatch(a) and CODE.fullmatch(b)):
            why = why or "번호 모름"
        elif (cell := cells.get(pid, {}).get(a)) and cell == cells[pid].get(b):
            why = why or "같은 학기 칸"
        if why:
            cut[why] += 1
            continue
        row = {"code": a, "kind": "required" if must else "recommended", **({"from": start} if must and start else {})}
        have = out[pid].setdefault(b, [])
        if not any(x["code"] == a for x in have):
            have.append(row)
    return {pid: {b: sorted(v, key=lambda x: x["code"]) for b, v in sorted(bs.items())} for pid, bs in sorted(out.items())}, dict(cut)


# 조사 표의 '문서 제목' → 출처 줄 글(화면은 앞에 '선이수: '). 2024 교과목 개요의 권장(수학 1 → 2 같은 번호 차례)은 넣지 않는다: 이름 번호로 이미 잇는다(requirements.js 의 series)
GE_BOOK = "서울대학교 학부대학 기초교양 수강편람(2026학년도 2학기)"
RULE_SOURCES = {
    "학부대학 2026학년도 2학기 기초교양 수강편람": GE_BOOK,
    "전기·정보공학부 공지: 2026학년도 1학기 선이수 지정 교과목 수강 신청 안내": "서울대학교 전기·정보공학부 홈페이지 선이수 지정 교과목 안내(2026)",
    "전기·정보공학부 공지: 2026학년도 2학기 선이수 지정 교과목 수강 신청 안내": "서울대학교 전기·정보공학부 홈페이지 선이수 지정 교과목 안내(2026)",
    "서울대학교 수강편람(수강신청 시스템) 비고": "서울대학교 수강편람의 비고(2025~2026학년도)",
}
# 이름의 번호가 이어져도 차례가 아닌 과목(학부대학 2026-2 편람: 사회봉사는 2026년에 선이수제가 없어졌고, 나머지는 순서를 적은 글이 없다)
APART = [["E20.103", "E20.104", "E20.105"], ["C20.120", "C20.121"], ["E52.103", "E52.104"]]
CORE_APP = ["F37.202", "F37.204", "F37.205", "F37.301", "F37.302", "F37.303"]  # 컴퓨터의 개념 및 실습, 컴퓨팅 핵심 둘, 컴퓨팅 응용 셋
# 요건 줄 글(programs/*.json)에 이미 적혀 있던 필수 선이수: 과정 id → (줄 id, 출처, [(앞 과목(여럿이면 하나만), 뒤 과목들, 조건)]). with 는 같은 학기에 들어도 되는 것.
# 전기·정보공학부와 디지털헬스케어전공 줄은 조사 표에 있다. 줄 글이 바뀌면 tests/test_roadmap.py 가 잡는다
ROW_LINKS = {
    "p-2408e57e": ("rus-prereq", "서울대학교 노어노문학과 홈페이지 졸업이수규정(2026)", [  # 러시아문학사 1, 2
        (["F23.201"], ["106.345", "106.328"], {"entry_min": 2026}),
        (["F23.202"], ["106.345", "106.328"], {"entry_min": 2026, "with": True}),
        (["F23.305"], ["106.345", "106.328"], {"entry_min": 2026, "with": True}),
        (["106.345"], ["106.328"], {"entry_min": 2026}),
        (["F23.201"], ["106.345", "106.328"], {"entry_max": 2025, "with": True}),
        (["F23.202"], ["106.345", "106.328"], {"entry_max": 2025, "with": True}),
        (["F23.304", "032.046"], ["106.345", "106.328"], {"entry_max": 2025, "with": True}),
        (["106.326A"], ["106.338"], {})]),  # 러시아어의 과거와 현재 → 러시아어학개론
    "p-26c40934": ("econ-prereq", "서울대학교 경제학부 홈페이지 선이수 교과목 지정 안내(2025)", [  # 거시경제이론, 경제수학
        (["212.202"], ["212.309", "M1314.001900", "212.303", "M1314.003700", "212.471"], {}),
        (["212.214"], ["212.471"], {})]),
    "p-76b45405": ("iss-prereq", "서울대학교 첨단융합학부 홈페이지 선이수과목 지정 안내(2026)", [(CORE_APP, ["M3637.002500"], {"from": "2027-1"})]),  # 프로그래밍 개발 방법론
    "p-a346f2bb": ("dent-prereq", "서울대학교 교과과정(2024학년도 기준) 전공별 교과목(대학원)", [  # 세포분자생물학, 유전학(2021학번부터)
        ([c], ["3346.001", "300.310"], {"entry_min": 2021}) for c in ("F35.103", "F35.103L", "F34.103", "F34.103L")]),
    "p-a7785a82": ("bm-prereq", "서울대학교 바이오소재공학전공 홈페이지 학부교과과정(2025)", [(["5262.365"], ["5262.366"], {})]),
    "p-b148f5f4": ("sw-practicum", "서울대학교 사회복지학과 홈페이지 실습절차와 요건(2026)", [(["209.219"], ["209.319"], {}), (["209.320"], ["209.319"], {})]),
    "p-d3470527": ("comm-prereq", "서울대학교 교과과정(2024학년도 기준) 전공별 교과목(학사)", [
        (["F11.202"], ["M1312.003000"], {}), (["F12.102"], ["M1312.003000"], {}), (["2114.304"], ["M1312.000800"], {})]),
    "p-d569f217": ("edu-his-practicum-pre", "서울대학교 역사교육과 홈페이지 학과내규(2026)", [  # 학교현장실습: 강독 셋과 역사교육론, 교재연구 및 지도법 둘은 같은 학기도 된다
        *(([c], ["T2184.001200"], {}) for c in ("712.202", "M1858.000200", "712.201", "712.301")),
        *(([c], ["T2184.001200"], {"with": True}) for c in ("712.401", "712.402"))]),
}
# 요건 줄 글에 적힌 거꾸로 금지(뒤 과목을 들었거나 같이 들으면 앞 과목을 못 듣는다. 필수 선이수는 아니다). 과목에 걸린 제한이라 모든 과정에 쓴다(update254):
# 과정 id → (줄 id, 출처, [(앞 과목, 뒤 과목)])
ROW_ORDERS = {
    "p-26c40934": ("econ-principles", "서울대학교 경제학부 홈페이지 경제원론 1, 2 역수강 제한 공지(2026)", [  # 2027년 1학기부터
        ("200.105", "212.201"), ("200.106", "212.202")]),  # 경제원론 1 → 미시경제이론, 경제원론 2 → 거시경제이론
}


def put_link(table: dict, b: str, row: dict) -> None:
    """뒤 과목 b 의 앞 과목 줄 하나를 더한다(같은 짝은 한 번만. 학번이 다르면 따로)"""
    have = table.setdefault(b, [])
    if not any((x["code"], x.get("entry_min"), x.get("entry_max")) == (row["code"], row.get("entry_min"), row.get("entry_max")) for x in have):
        have.append(row)


def read_rules(folder: Path, checked_on: str) -> list[dict]:
    """조사 폴더 → prereqs 에 넣을 안내들 [{id: "rules", checked_on, source, programs, links, apart}]. 출처가 같은 것끼리 하나다.
    줄: code, kind(required | recommended | order 거꾸로 들으면 안 됨), any(뒤 과목 안에서 번호가 같은 줄 가운데 하나만 들으면 됨. 하나뿐이면 '이에 준하는 과목'도 되는 것),
    with(같은 학기도 됨), from(그 학기부터 필수), entry_min, entry_max(학번)"""
    books: dict[str, dict] = {}

    def book(source: str) -> dict:
        return books.setdefault(source, {"id": "rules", "checked_on": checked_on, "source": source, "programs": {}, "links": {}})

    def rows(name: str) -> list[dict]:
        with open(folder / name, encoding="utf-8-sig", newline="") as f:
            return [{k: (v or "").strip() for k, v in r.items()} for r in csv.DictReader(f)]

    wrong = [(r["먼저 들을 과목 번호"], r["나중에 들을 과목 번호"]) for r in rows("역수강_금지.csv")]
    for r in rows("선이수.csv") + rows("선이수_전공.csv"):
        a, b, must, source = r["앞 과목 번호"], r["뒤 과목 번호"], r["필수인지 권장인지"] == "필수", RULE_SOURCES.get(r["문서 제목"])
        if not must and (source is None or (a, b) in wrong or r["적힌 정도"] == "조건이 안 적힘" or re.sub(r"\d$", "", r["앞 과목명"]) == re.sub(r"\d$", "", r["뒤 과목명"])):
            continue  # 이름 번호로만 이은 권장, 거꾸로 들으면 안 되는 짝(아래에서 order 로)
        if not (source and CODE.fullmatch(a) and CODE.fullmatch(b)):
            raise SystemExit(f"읽지 못한 줄: {a} → {b} ({r['문서 제목']})")
        x = book(source)
        own = r["과정 id"] != "모든 과정" and (not must or "강좌에는 없는 조건" in r["비고"])  # 그 학부 강좌에만 걸린 조건과 학과의 권장
        table = x["programs"].setdefault(r["과정 id"], {}) if own else x["links"]
        year = re.match(r"(20\d\d)학번부터", r["적용 학번"])
        row = {"code": a, "kind": "required" if must else "recommended", **({"any": 1} if r["연결 유형"] == "여럿 중 하나" else {}),
               **({"entry_min": int(year.group(1))} if year else {})}
        put_link(table, b, row)
    ge = book(GE_BOOK)
    for a, b in wrong:
        if not any(p["code"] == a and p["kind"] == "required" for p in ge["links"].get(b, [])):
            put_link(ge["links"], b, {"code": a, "kind": "order"})
    ge["apart"] = APART
    for pid, (_, source, links) in ROW_LINKS.items():
        for before, afters, cond in links:
            for b in afters:
                for a in before:
                    put_link(book(source)["programs"].setdefault(pid, {}), b, {"code": a, "kind": "required", **({"any": 1} if len(before) > 1 else {}), **cond})
    for _, source, pairs in ROW_ORDERS.values():
        for a, b in pairs:
            put_link(book(source)["links"], b, {"code": a, "kind": "order"})
    out = []
    for x in books.values():  # 앞 과목은 표의 차례 그대로 둔다(여럿 중 하나일 때 흔한 것이 앞이다)
        x["programs"], x["links"] = {pid: dict(sorted(v.items())) for pid, v in sorted(x["programs"].items())}, dict(sorted(x["links"].items()))
        out.append({k: v for k, v in x.items() if v or k == "programs"})
    return out


def cells_of(data: dict) -> dict[str, dict[str, list[str]]]:
    """tracks.json → {과정 id: {번호: 권장 학기}}(학과 안내가 책자를 덮는다)"""
    out: dict = defaultdict(dict)
    for x in [data, *(data.get("more") or [])]:
        for pid, v in (x.get("programs") or {}).items():
            out[pid].update(v)
    return out


def programs_index(root: Path = ROOT) -> list[dict]:
    out = []
    for f in sorted((root / "data" / "requirements" / "programs").glob("*.json")):
        d = json.loads(f.read_text(encoding="utf-8"))
        # 학과 이름만 바뀐 과정은 책자의 옛 이름으로도 찾는다(건설환경공학부 → 건설환경도시공학부, update254)
        was = (d.get("predecessor") or {}).get("name") if d.get("unit") == d.get("program") else None
        out.append({"id": d["id"], "unit": d.get("unit"), "program": d.get("program"), "college": d.get("college"), "was": was})
    return out


def match(tables: list[dict], progs: list[dict]) -> dict[str, dict[str, list[str]]]:
    """표 → 앱 과정 id → {번호: ['2-1', '2-2' …]}. 학과 전체 표(전공 머리 앞)는 그 학과 과정 모두에"""
    by_prog = defaultdict(lambda: defaultdict(list))
    for t in tables:
        dn, major = norm(UNITS.get(t["dept_name"], t["dept_name"])), None if t["dept_name"] in WHOLE else t["major"]
        if major:
            hits = [p for p in progs if norm(short_name(p)) == norm(major)]
            hits = [p for p in hits if norm(p["unit"]) == dn] or hits
        else:  # 학과 전체 표와 연합전공·연계전공(책자의 머리가 '연합전공 정보문화학')
            hits = [p for p in progs if dn in (norm(p["unit"]), norm((p["unit"] or "") + short_name(p)), norm(p.get("was")) or None)]
        hits = [p for p in hits if p["unit"] not in NEWER]
        for p in hits:
            for year, halves in t["rows"].items():
                for half, codes in halves.items():
                    for code, _ in codes:
                        k = f"{year}-{half}"
                        if k not in by_prog[p["id"]][code]:
                            by_prog[p["id"]][code].append(k)
    return {pid: dict(sorted(v.items())) for pid, v in sorted(by_prog.items())}


def report(tables: list[dict], matched: dict, progs: list[dict]) -> str:
    lines = [f"# 이수표준형태 2024 ({date.today().isoformat()})", "", f"출처: {SOURCE}. 과목 번호와 학년, 학기 칸만 옮겼다.", "",
             f"표 {len(tables)}개, 앱 과정 {len(matched)}개에 짝(과정 {len(progs)}개 중).", ""]
    for t in tables:
        n = sum(len(c) for h in t["rows"].values() for c in h.values())
        lines.append(f"- {t['dept']} {t['dept_name']}{' / ' + t['major'] if t['major'] else ''} ({t['title']}, 쪽 {','.join(map(str, t['pages']))}): 과목 칸 {n}")
    miss = [p for p in progs if p["id"] not in matched]
    lines += ["", f"## 짝이 없는 앱 과정 {len(miss)}개", ""] + [f"- {p['id']} {p['unit']} / {p['program']}" for p in miss]
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("pdf", nargs="?")
    ap.add_argument("--out", help="조사 자료를 쓸 폴더")
    ap.add_argument("--repo", action="store_true", help="data/requirements/tracks.json 을 쓴다")
    ap.add_argument("--csv", help="자료 조사의 학기표(책자에 없는 학과)")
    ap.add_argument("--prereqs", help="자료 조사의 선이수 화살표 표")
    ap.add_argument("--rules", help="자료 조사의 선이수 폴더(선이수.csv, 선이수_전공.csv, 역수강_금지.csv)")
    ap.add_argument("--only", action="append", help="--csv, --prereqs 에서 이 과정 id 만(여러 번)")
    ap.add_argument("--beside", action="store_true", help="--csv 에서 같은 과정의 앞 안내를 두고 그 위에 얹는다")
    ap.add_argument("--source", help="--csv, --prereqs 의 출처 글(화면은 앞에 '권장 이수 학기: ', '선이수: ')")
    ap.add_argument("--checked-on", default=date.today().isoformat(), help="자료를 본 날(기본은 오늘)")
    a = ap.parse_args(argv)
    path = ROOT / "data" / "requirements" / "tracks.json"
    old = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    if a.rules:
        rules = read_rules(Path(a.rules), a.checked_on)
        if a.repo:
            keep = [m for m in old.get("prereqs") or [] if m.get("id") != "rules"]
            path.write_text(json.dumps({**old, "prereqs": keep + rules}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        kinds = defaultdict(int)
        for x in rules:
            for t in [x.get("links") or {}, *x["programs"].values()]:
                for ps in t.values():
                    for p in ps:
                        kinds[p["kind"]] += 1
            print(f"{x['source']}: 모든 과정 {sum(map(len, (x.get('links') or {}).values()))}, 과정 {', '.join(x['programs']) or '없음'}")
        print(dict(kinds))
        return 0
    if a.csv or a.prereqs:
        if not a.source:
            ap.error("--csv 와 --prereqs 에는 --source 가 있어야 한다")
        cut: dict = {}
        if a.csv:
            key, programs = "more", {pid: v for pid, v in read_csv(Path(a.csv)).items() if not a.only or pid in a.only}
        else:
            key, (programs, cut) = "prereqs", read_prereqs(Path(a.prereqs), cells_of(old), a.only)
        extra = {"checked_on": a.checked_on, "source": a.source, "programs": programs}
        if a.repo:
            path.write_text(json.dumps(with_more(old, extra, key, a.beside), ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        count = (lambda v: f"과목 {len(v)}개") if a.csv else (lambda v: f"화살표 {sum(map(len, v.values()))}개")
        print(", ".join(f"{pid} {count(v)}" for pid, v in programs.items()) + (f" · 뺀 것 {cut}" if cut else ""))
        return 0
    if not a.pdf:
        ap.error("PDF 나 --csv, --prereqs 가 있어야 한다")
    tables = read_pdf(Path(a.pdf))
    progs = programs_index()
    matched = match(tables, progs)
    data = {"checked_on": a.checked_on, "source": SOURCE, "programs": matched}
    if a.out:
        out = Path(a.out)
        out.mkdir(parents=True, exist_ok=True)
        raw = [{**t, "rows": {str(y): {str(h): [c + s for c, s in cs] for h, cs in hs.items()} for y, hs in t["rows"].items()}} for t in tables]
        (out / "이수표준형태_2024.json").write_text(json.dumps({"tables": raw, **data}, ensure_ascii=False, indent=1), encoding="utf-8")
        (out / "이수표준형태_2024.md").write_text(report(tables, matched, progs), encoding="utf-8")
    if a.repo:
        data.update({k: old[k] for k in ("more", "prereqs") if old.get(k)})  # 학과 안내에서 옮긴 것은 그대로
        path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"표 {len(tables)}개, 짝 지은 앱 과정 {len(matched)}개 / {len(progs)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
