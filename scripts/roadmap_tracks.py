"""로드맵 권장 학기(백엔드 update171, 사용자 12/2 '스누지니나 학과 사이트들 다 돌면서 조사하도록 해'):
서울대학교 교과과정(2024학년도 기준, snu.ac.kr/academics/undergraduate/curriculum 의 '전공별 교과목(학사)' PDF,
Undergraduate_Course_List_2024.pdf)의 '학사과정 전공과목 이수표준형태' 표에서 학과·전공마다 과목의 권장 학년과 학기를 읽는다.

  python scripts/roadmap_tracks.py <PDF> --out <폴더>          # 조사 자료(이수표준형태_2024.json, 이수표준형태_2024.md)
  python scripts/roadmap_tracks.py <PDF> --repo                # data/requirements/tracks.json(앱 과정 id 로. 법무 12/3 됨, update172)

- 표는 학년(1~4) 줄 × 학기(I, II) 칸이다. 칸의 과목 번호만 읽는다(과목 이름과 해설 글은 옮기지 않는다). * 는 전공필수, ** 는 선택필수 표시
- 표 머리 바로 위 줄이 '이수표준형태'면 새 표, 쪽 맨 위에서 같은 머리로 시작하면 앞 쪽 표가 이어진 것
- 학과 머리(번호. 이름, 큰 글씨)와 전공 머리(…전공으로 끝나는 굵은 낱말. '복수전공', '부전공' 이수규정 머리와 '타전공' 같은 것은 뺌)로 표가 어느 학과, 전공 것인지 정한다.
  학과 머리 바로 아래 전공 머리보다 앞에 있는 표(학부 1학년 전공탐색 과목 같은 것)는 학과 전체 것
- 앱 과정과 짝: 과정 파일의 program(전공 이름) 또는 unit(학과 이름)을 띄어쓰기와 가운뎃점을 빼고 맞춘다
pdfplumber 가 있어야 한다(pip install pdfplumber)
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CODE = re.compile(r"(M\d{4}\.\d{6}|[A-Z]\d{2,4}\.\d{3}[A-Z]?|\d{3,4}[A-Z]?\.\d{3,4}[A-Z]?)(\*{0,2})")
DEPT = re.compile(r"^(\d{3,4}[A-Z]?)\.$")
SOURCE = "서울대학교 교과과정(2024학년도 기준) 전공별 교과목(학사)의 이수표준형태"  # 출처 줄 글(법무 12/3): 화면은 앞에 '권장 이수 학기: '


def norm(name: str) -> str:
    return re.sub(r"[\s·⋅ㆍ・.()]", "", str(name or ""))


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
                if not cells or len(cells[0]) < 3 or "학기" not in (cells[0][0] or "") or (cells[0][1] or "").strip() != "I":
                    continue
                x0, y0, x1, y1 = t.bbox
                above = " ".join(w["text"] for w in words if y0 - 30 <= w["bottom"] <= y0)
                fresh = "이수표준형태" in above
                if not fresh and tables and y0 < 120:
                    cur = tables[-1]  # 앞 쪽 표가 이어짐
                elif fresh:
                    cur = {"dept": dept and dept["code"], "dept_name": dept and dept["name"], "major": major and major["name"],
                           "title": "1학년" if "1학년" in above else "전공", "rows": {}, "pages": []}
                    tables.append(cur)
                else:
                    continue
                cur["pages"].append(pn)
                labels = [w for w in words if x0 - 2 <= w["x0"] and w["x1"] <= x0 + 60 and y0 <= w["top"] and w["bottom"] <= y1 + 1 and w["text"].isdigit()]
                for r, row in zip(t.rows[1:], cells[1:]):
                    ry0, ry1 = r.bbox[1], r.bbox[3]
                    lab = [w["text"] for w in labels if ry0 - 1 <= (w["top"] + w["bottom"]) / 2 <= ry1 + 1]
                    if not lab:
                        continue
                    year = int(lab[0])
                    slot = cur["rows"].setdefault(year, {1: [], 2: []})
                    for half, text in ((1, row[1]), (2, row[2])):
                        for m in CODE.finditer(text or ""):
                            if (m.group(1), m.group(2)) not in slot[half]:
                                slot[half].append((m.group(1), m.group(2)))
    return tables


def programs_index(root: Path = ROOT) -> list[dict]:
    out = []
    for f in sorted((root / "data" / "requirements" / "programs").glob("*.json")):
        d = json.loads(f.read_text(encoding="utf-8"))
        out.append({"id": d["id"], "unit": d.get("unit"), "program": d.get("program"), "college": d.get("college")})
    return out


def match(tables: list[dict], progs: list[dict]) -> dict[str, dict[str, list[str]]]:
    """표 → 앱 과정 id → {번호: ['2-1', '2-2' …]}. 학과 전체 표(전공 머리 앞)는 그 학과 과정 모두에"""
    by_prog = defaultdict(lambda: defaultdict(list))
    for t in tables:
        dn = norm(t["dept_name"])
        if t["major"]:
            hits = [p for p in progs if norm(p["program"]) == norm(t["major"]) and (norm(p["unit"]) == dn or not dn)]
            if not hits:
                hits = [p for p in progs if norm(p["program"]) == norm(t["major"])]
        else:
            hits = [p for p in progs if norm(p["unit"]) == dn and (norm(p["program"]) == dn or True)]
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
    ap.add_argument("pdf")
    ap.add_argument("--out", help="조사 자료를 쓸 폴더")
    ap.add_argument("--repo", action="store_true", help="data/requirements/tracks.json 을 쓴다")
    a = ap.parse_args(argv)
    tables = read_pdf(Path(a.pdf))
    progs = programs_index()
    matched = match(tables, progs)
    data = {"checked_on": date.today().isoformat(), "source": SOURCE, "programs": matched}
    if a.out:
        out = Path(a.out)
        out.mkdir(parents=True, exist_ok=True)
        raw = [{**t, "rows": {str(y): {str(h): [c + s for c, s in cs] for h, cs in hs.items()} for y, hs in t["rows"].items()}} for t in tables]
        (out / "이수표준형태_2024.json").write_text(json.dumps({"tables": raw, **data}, ensure_ascii=False, indent=1), encoding="utf-8")
        (out / "이수표준형태_2024.md").write_text(report(tables, matched, progs), encoding="utf-8")
    if a.repo:
        (ROOT / "data" / "requirements" / "tracks.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"표 {len(tables)}개, 짝 지은 앱 과정 {len(matched)}개 / {len(progs)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
