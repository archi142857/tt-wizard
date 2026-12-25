"""요건 자료보다 새로운 학번(update252, scripts/next_entry.py): 새 해 1학기 편람이 열리면 새 학번도 가장 새 판으로 계산하고, 옛 학번에게 보이는 것은 그대로다"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import export_web as ew  # noqa: E402
import next_entry as ne  # noqa: E402
import requirement_released as rel  # noqa: E402
from test_requirements import REQ, node, programs  # noqa: E402

PROGS = programs()
LAST = json.loads((REQ / "index.json").read_text(encoding="utf-8"))["cohorts"][1]  # 자료의 끝 학번
NEXT = LAST + 1
SEEN = """
import { readFileSync } from "node:fs"; import assert from "node:assert";
import { pickVersionFor, rowsForEntry, versionLabel, versionChoices, gradView, planRoadmap } from "./web/js/requirements.js";
const [before, after, last, common] = JSON.parse(readFileSync(0, "utf8")), next = last + 1, got = { older: 0, newer: 0, closed: 0, notice: 0, moved: 0 };
const NEWER = { mode: "all" };
// 그 학번이 그 역할로 보는 것: 판의 줄과 판 이름, 고를 수 있는 더 새 판
const see = (p, y) => {
  const { version, reason } = pickVersionFor(p, { entryYear: y, majorEntryYear: y + 1 });
  if (!version) return { none: true, reason };
  const { entry_years, known, requirements, ...rest } = rowsForEntry(version, y);
  return { reason, rest, rows: requirements.map(({ entry_years, known, ...r }) => r), label: versionLabel(p, version), choices: versionChoices(p, version, { newer: NEWER, entryYear: y }).map((c) => c.label) };
};
const view = (p, y) => gradView({ common, picks: [{ program: p, version: rowsForEntry(pickVersionFor(p, { entryYear: y, majorEntryYear: y + 1 }).version, y), role: "single", entryYear: y }] });
// 까닭 글의 제 학번('2027학번 내규가 공개되지 않았어요.')과 판의 저장 이름(entry_years)만 다를 수 있다
const plain = (x, y) => JSON.parse(JSON.stringify(x, (k, v) => (k === "entry_years" ? undefined : k === "because" && v ? v.replace(`${y}학번 `, "") : v)));
for (const [i, a] of before.entries()) {
  const b = after[i];
  for (let y = 2019; y <= last; y++) { assert.deepStrictEqual(see(b, y), see(a, y), `${a.program} ${y}`); got.older++; }
  if (a.kind !== "major") { if (a.exists_for) got.moved++; else assert.deepStrictEqual(b, a); continue; }
  if (a.exists_for[1] !== last) { assert.deepStrictEqual(b, a); assert.ok(see(b, next).none); got.closed++; continue; }
  const seen = view(b, next), old = plain(view(a, last), last), now = plain(seen, next), notes = seen.bundles.flatMap((x) => x.rows.filter((r) => r.notice).map((r) => [x.kind, r]));
  assert.strictEqual(notes.length, 1, a.program);
  const [kind, r] = notes[0], range = pickVersionFor(a, { entryYear: last }).version.entry_years, label = range[0] === range[1] ? `${range[0]}학번 규정` : `${range[0]}~${range[1]}학번 규정`;
  assert.deepStrictEqual([kind, r.id, r.name, r.value.kind, r.sheet.meta, r.sheet.detail], ["common", "entry-not-yet", `${next}학번 규정`, "check", `공통 · ${label}`, `${next}학번 규정이 나오기 전까지 ${last}학번 규정으로 계산해요`], a.program);
  got.notice++;
  now.bundles.forEach((x) => { x.rows = x.rows.filter((q) => !q.notice); });
  assert.deepStrictEqual(now.bundles, old.bundles, a.program);
  assert.ok(now.plan.every((x) => x.rows.every((q) => !q.notice)));
  assert.deepStrictEqual(now.plan.map((x) => x.rows), old.plan.map((x) => x.rows), a.program);
  got.newer++;
}
console.log(JSON.stringify(got));
"""


@pytest.fixture(scope="module")
def web(tmp_path_factory):
    """새 해 1학기 편람이 열린 날 웹으로 옮긴 자료(지난 편람은 여기서 볼 것이 아니라 빼고 옮긴다)"""
    src, out = tmp_path_factory.mktemp("data") / "requirements", tmp_path_factory.mktemp("next")
    shutil.copytree(REQ, src)
    ew.export_requirements(src, out, (f"{NEXT}-1", []))
    return out


def read(folder, name):
    return json.loads((folder / name).read_text(encoding="utf-8"))


def test_only_a_newer_year_needs_it():
    for term in ("2026-1", "2026-S", "2026-2", "2026-W", "", None):
        assert ne.gap([2019, 2026], term) is None
    assert ne.gap([2019, 2026], "2027-1") == ne.gap([2019, 2026], "2027-W") == (2026, 2027) and ne.gap([2019, 2027], "2027-1") is None


def test_lists_open_only_what_is_still_there(web):
    """학번을 고르는 목록과 학과 목록: 지금도 있는 과정은 새 학번에도 나오고, 옛 학번에서 끝난 과정(국사학과 등)은 그대로 닫혀 있다"""
    old, new = json.loads((REQ / "index.json").read_text(encoding="utf-8")), read(web, "index.json")
    assert new["cohorts"] == [old["cohorts"][0], NEXT]
    spans = {p["id"]: p["exists_for"] for p in old["programs"]}
    want = {pid: [s[0], NEXT] if s and s[1] == LAST else s for pid, s in spans.items()}
    assert {p["id"]: p["exists_for"] for p in new["programs"]} == want and any(s and s[1] < LAST for s in want.values())
    assert {pid: read(web, f"programs/{pid}.json")["exists_for"] for pid in PROGS} == want
    cat = read(web, "catalog.json")
    assert {pid: p["exists_for"] for pid, p in cat["programs"].items()} == {pid: want[pid] for pid in cat["programs"]}
    units = [u["exists_for"] for c in cat["colleges"] for u in c["units"] if u.get("exists_for")]
    assert units and all(s[1] == NEXT or s[1] < LAST for s in units)


@node
def test_older_entrants_see_the_same_and_new_ones_the_newest(web):
    before, after = [rel.for_old_apps(json.loads(json.dumps(p))) for p in PROGS.values()], [read(web, f"programs/{pid}.json") for pid in PROGS]
    data = [before, after, LAST, json.loads((REQ / "common.json").read_text(encoding="utf-8"))]
    run = subprocess.run(["node", "--input-type=module", "-e", SEEN], input=json.dumps(data), cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
    assert run.returncode == 0, run.stderr[-1800:]
    got = json.loads(run.stdout)
    still = [p for p in PROGS.values() if p["kind"] == "major" and p["exists_for"][1] == LAST]
    assert got["newer"] == got["notice"] == len(still) and got["closed"] == sum(p["kind"] == "major" for p in PROGS.values()) - len(still) > 0, got


def test_more_than_one_year_behind():
    """자료가 두 해 늦어도 그 사이 학번이 다 보인다"""
    prog = next(p for p in PROGS.values() if p["kind"] == "major" and p["exists_for"][1] == LAST)
    v = ne.with_next(prog, LAST, LAST + 2)["versions"][-1]
    assert v["entry_years"] == ["", LAST + 2] and v["requirements"][0]["name"] == f"{NEXT}~{LAST + 2}학번 규정" and v["requirements"][0]["entry_years"] == [NEXT, LAST + 2]
