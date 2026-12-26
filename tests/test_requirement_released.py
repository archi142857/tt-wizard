"""이미 나간 앱이 받아 읽는 요건 자료(update244, scripts/requirement_released.py): 옛 계산 코드가 틀리게 셀 줄만 바꿔 적고, 새 코드는 레포의 자료와 똑같이 읽는다"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import export_web as ew  # noqa: E402
import requirement_released as rel  # noqa: E402
from test_requirements import REQ, node, programs  # noqa: E402

PROGS = programs()
SAME = """
import { readFileSync } from "node:fs"; import assert from "node:assert";
import { perSemester, buildSameCourse } from "./web/js/requirements.js";
const [repo, web, map] = JSON.parse(readFileSync(0, "utf8")), codes = (p) => new Set(p.versions.flatMap((v) => v.requirements.flatMap((r) => (r.courses || []).flatMap((c) => [c.code, ...(c.alt_codes || [])]))));
let versions = 0;
for (const [i, a] of repo.entries()) {
  const b = web[i], x = buildSameCourse(map, [a]), y = buildSameCourse(map, [b]);
  a.versions.forEach((v, k) => { versions++; assert.deepStrictEqual(perSemester(b.versions[k]), perSemester(v), `${a.program} ${v.entry_years}`); });
  for (const c of codes(a)) assert.deepStrictEqual([y(c), y.times(c)], [x(c), x.times(c)], `${a.program} ${c}`);
}
console.log(versions);
"""


@pytest.fixture(scope="module")
def web(tmp_path_factory):
    """웹으로 옮긴 자료 폴더"""
    out = tmp_path_factory.mktemp("web")
    ew.export_requirements(REQ, out)
    return out


def test_the_table_points_at_real_rows():
    """표의 줄은 모두 그 학번들에 있는 전공 학점 합이고, LISTED 의 줄은 과목을 인정 규칙으로 옮긴 줄이다"""
    for pid in rel.TOTALS:
        for rid, lo, hi in rel.totals(pid):
            years = [v["entry_years"] for v in PROGS[pid]["versions"] for r in v["requirements"] if r["id"] == rid and (r.get("sum") or {}).get("of") == "major" and lo <= v["entry_years"][0] and v["entry_years"][1] <= hi]
            assert years and (lo == 0 or (lo, hi) == (min(a for a, _ in years), max(b for _, b in years))), (PROGS[pid]["program"], rid, lo, hi, years)  # 0 은 모든 학번
    for pid, rid in rel.LISTED.items():
        rows = [r for v in PROGS[pid]["versions"] for r in v["requirements"] if r["id"] == rid and r.get("accept")]
        assert rows and all(any(part.get("courses") for part in r["accept"]["parts"]) for r in rows), PROGS[pid]["program"]


def test_only_those_rows_change(web):
    """바뀐 줄은 옛 코드에게 과목 목록도 합도 없는 줄(연합전공처럼 목록이 있으면 '부분')이라 '확인 필요'로 남고, 학생이 '이 요건을 채웠어요'로 표시한다. 다른 줄과 칸은 레포의 자료 그대로다"""
    changed = set()
    for pid, prog in PROGS.items():
        out = json.loads((web / "programs" / f"{pid}.json").read_text(encoding="utf-8"))
        assert out["sources"].pop("page") == {"title": "학과 졸업요건", "url": prog["page"]}  # 아래 test_the_button_opens_the_department_page
        assert {k: x for k, x in out.items() if k != "versions"} == {k: x for k, x in prog.items() if k != "versions"}
        for v, w in zip(prog["versions"], out["versions"], strict=True):
            assert {k: x for k, x in w.items() if k != "requirements"} == {k: x for k, x in v.items() if k != "requirements"}
            for r, s in zip(v["requirements"], w["requirements"], strict=True):
                later, latest = s.pop("from107", None), s.pop("latest", None)  # from107 은 1.0.7 부터의 코드만 읽는다(update263)
                assert {**s, **(latest or {}), **(later or {})} == r and (later is not None) == rel.outside(r) and not (later and latest)
                if later:  # 다른 단과대학에서 온 복수전공생의 줄: 글만 남아 옛 로드맵이 자리를 따로 찾지 않는다
                    assert not s["courses"] and s["min_count"] is s["min_credits"] is None and not {"extra", "foreign", "sum"} & set(s) and {"double", "chosen"} & set(s["applies_to"])
                    changed.add((prog["program"], r["id"]))
                    continue
                if latest is None:
                    assert prog["college"] not in rel.COLLEGES or (r.get("sum") or {}).get("of") != "major"
                    continue
                changed.add((prog["program"], r["id"]))
                if "min_count" in latest:  # 과목 없이도 채울 수 있는 줄: 과목 수를 빼면 옛 코드도 '확인 필요'라고 한다(update249)
                    assert rel.spared(r) and s["status"] == "확인" and s["courses"] and s["min_count"] is None and not r.get("min_credits")
                elif "courses" in latest:
                    assert len(s["courses"]) > len(r["courses"]) and r["id"] == rel.LISTED[pid]
                elif r.get("courses"):
                    assert s["status"] == "부분"
                else:
                    assert "sum" not in s and not s.get("courses")
    assert {("피아노과", "major-total"), ("서양화과", "major-total"), ("경제학부", "econ-recog"), ("인공지능", "ai-total"),
            ("생명과학부", "bio-research"), ("아동가족학전공", "cf-thesis"), ("철학과", "hum-double-foreign")} <= changed and ("컴퓨터공학부", "major-total") not in changed


@node
def test_the_button_opens_the_department_page(web):
    """'학과 졸업요건' 버튼(update253): 지금 코드와 이미 나간 앱(1.0.3~1.0.5)이 웹의 자료로 같은 쪽을 연다. 나간 앱의 고르는 법을 아래에 그대로 옮겨 적었다"""
    out = [json.loads((web / "programs" / f"{pid}.json").read_text(encoding="utf-8")) for pid in PROGS]
    run = subprocess.run(["node", "--input-type=module", "-e", """
import { readFileSync } from "node:fs"; import { deptLink } from "./web/js/requirements.js";
const CENTRAL = /^https?:\\/\\/(?:www\\.)?snu\\.ac\\.kr\\/|^https?:\\/\\/sugang\\.snu\\.ac\\.kr/;
const old = (p) => { const all = Object.values(p.sources || {}).filter((s) => s.url && !CENTRAL.test(s.url)); return (all.find((s) => /졸업|내규|이수규정|요건/.test(s.title)) || {}).url; };
console.log(JSON.stringify(JSON.parse(readFileSync(0, "utf8")).map((p) => [deptLink(p), old(p)])));
"""], input=json.dumps(out), cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
    assert run.returncode == 0, run.stderr[-1500:]
    assert json.loads(run.stdout) == [[p["page"], p["page"]] for p in PROGS.values()]


def test_rows_met_without_a_course_are_the_only_spared_ones():
    """수강하지 않아도 되는 과목이 몇 개만 있는 줄(음악대학의 전공필수)은 과목 수를 그대로 둔다"""
    codes = lambda *xs: [{"code": x} for x in xs]
    assert rel.spared({"courses": codes("A", "B"), "spare": {"codes": ["A", "B"]}}) and not rel.spared({"courses": codes("A", "B"), "spare": {"codes": ["B"]}})
    assert not rel.spared({"courses": codes("A")}) and not rel.spared({"spare": {"codes": ["A"]}})


@node
def test_new_code_reads_both_the_same(web):
    out = [json.loads((web / "programs" / f"{pid}.json").read_text(encoding="utf-8")) for pid in PROGS]
    course_map = json.loads((web / "course_map.json").read_text(encoding="utf-8"))
    run = subprocess.run(["node", "--input-type=module", "-e", SAME], input=json.dumps([list(PROGS.values()), out, course_map]), cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
    assert run.returncode == 0, run.stderr[-1500:]
    assert int(run.stdout) == sum(len(p["versions"]) for p in PROGS.values())
