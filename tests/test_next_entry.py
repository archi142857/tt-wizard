"""요건 자료보다 새로운 학번(update252, 254, scripts/next_entry.py): 새 해 1학기 편람이 열리면 새 학번도 가장 새 판으로 계산하고, 옛 학번에게 보이는 것은 그대로다.
합쳐진 교양이 제대로 바뀌는지는 test_merged_courses.py"""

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
import merged_courses as mc  # noqa: E402
import next_entry as ne  # noqa: E402
import requirement_released as rel  # noqa: E402
from test_requirements import REQ, node, programs  # noqa: E402

PROGS = programs()
LAST = json.loads((REQ / "index.json").read_text(encoding="utf-8"))["cohorts"][1]  # 자료의 끝 학번
NEXT = LAST + 1
ENDED = [pid for pid in ne.ENDED if ne.stays(pid, LAST)]  # 정말 이 학번에서 끝난 과정
READY = [pid for pid, r in ne.READY.items() if r["year"] == NEXT]  # 새 학번의 규정이 벌써 나온 과정
ADDED = [a["id"] for a in ne.added(NEXT)]  # 새로 생겨 요건이 아직 없는 과정
SEEN = """
import { readFileSync } from "node:fs"; import assert from "node:assert";
import { pickVersionFor, rowsForEntry, versionLabel, versionChoices, gradView, planRoadmap } from "./web/js/requirements.js";
const { before, after, want, last, common, ended, ready } = JSON.parse(readFileSync(0, "utf8")), next = last + 1, got = { older: 0, newer: 0, closed: 0, notice: 0, moved: 0, ready: 0 };
const newer = (p) => (ready.includes(p.id) ? null : { mode: "all" });
// 그 학번이 그 역할로 보는 것: 판의 줄과 판 이름, 고를 수 있는 더 새 판
const see = (p, y) => {
  const { version, reason } = pickVersionFor(p, { entryYear: y, majorEntryYear: y + 1 });
  if (!version) return { none: true, reason };
  const { entry_years, known, requirements, ...rest } = rowsForEntry(version, y);
  return { reason, rest, rows: requirements.map(({ entry_years, known, ...r }) => r), label: versionLabel(p, version), choices: versionChoices(p, version, { newer: newer(p), entryYear: y }).map((c) => c.label) };
};
const view = (p, y) => gradView({ common, picks: [{ program: p, version: rowsForEntry(pickVersionFor(p, { entryYear: y, majorEntryYear: y + 1 }).version, y), role: "single", entryYear: y }] });
// 까닭 글의 제 학번('2027학번 내규가 공개되지 않았어요.')과 판의 저장 이름(entry_years), 앞 학번의 줄과 함께 있는 판의 줄 id 끝(-2027)만 다를 수 있다
const plain = (x, y) => JSON.parse(JSON.stringify(x, (k, v) => (k === "entry_years" ? undefined : k === "because" && v ? v.replace(`${y}학번 `, "") : k === "id" ? String(v).replace(`-${next}`, "") : v)));
for (const [i, a] of before.entries()) {
  const b = after[i];
  for (let y = 2019; y <= last; y++) { assert.deepStrictEqual(see(b, y), see(a, y), `${a.program} ${y}`); got.older++; }
  if (a.kind !== "major") { if (a.exists_for) got.moved++; else assert.deepStrictEqual(b, a); continue; }
  if (a.exists_for[1] !== last || ended.includes(a.id)) { assert.deepStrictEqual(b, a); assert.ok(see(b, next).none, a.program); got.closed++; continue; }
  // 새 학번이 보는 것은 끝 학번의 판에서 합쳐진 교양만 바꾼 것(want)과 같고, 규정이 아직 없다는 줄 하나가 더 있다
  const seen = view(b, next), old = plain(view(want[i], last), last), now = plain(seen, next), notes = seen.bundles.flatMap((x) => x.rows.filter((r) => r.notice).map((r) => [x.kind, r]));
  if (ready.includes(a.id)) {
    assert.deepStrictEqual([notes.length, see(b, next).label], [0, `${next}학번 규정`]);
    assert.deepStrictEqual(now.bundles.map((x) => x.rows.map((r) => [r.id, r.value.text])), old.bundles.map((x) => x.rows.map((r) => [r.id, r.value.text])));
    got.ready++; continue;
  }
  assert.strictEqual(notes.length, 1, a.program);
  const [kind, r] = notes[0], range = pickVersionFor(a, { entryYear: last }).version.entry_years, label = range[0] === range[1] ? `${range[0]}학번 규정` : `${range[0]}~${range[1]}학번 규정`;
  assert.deepStrictEqual([kind, r.id, r.name, r.value.kind, r.sheet.meta, r.sheet.detail], ["common", "entry-not-yet", `${next}학번 규정`, "check", `공통 · ${label}`, `${next}학번 규정은 준비 중이라 ${last}학번 규정으로 계산해요`]);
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
    """학번을 고르는 목록과 학과 목록: 지금도 있는 과정은 새 학번에도 나오고, 옛 학번에서 끝난 과정(국사학과, 의예과 등)은 그대로 닫혀 있고, 새로 생긴 과정이 더해진다"""
    old, new = json.loads((REQ / "index.json").read_text(encoding="utf-8")), read(web, "index.json")
    assert new["cohorts"] == [old["cohorts"][0], NEXT]
    spans = {p["id"]: p["exists_for"] for p in old["programs"]}
    assert not set(ADDED) & set(spans)  # 조사 자료에 들어온 과정은 next_entry.ADDED 에서 뺀다
    want = {pid: [s[0], NEXT] if s and s[1] == LAST and pid not in ENDED else s for pid, s in spans.items()} | {a["id"]: [a["first"], NEXT] for a in ne.added(NEXT)}
    assert {p["id"]: p["exists_for"] for p in new["programs"]} == want and any(s and s[1] < LAST for s in want.values())
    assert {pid: read(web, f"programs/{pid}.json")["exists_for"] for pid in want} == want
    cat = read(web, "catalog.json")
    assert {pid: p["exists_for"] for pid, p in cat["programs"].items()} == {pid: want[pid] for pid in cat["programs"]} and set(ADDED) <= set(cat["programs"])
    units = {u["id"]: u for c in cat["colleges"] for u in c["units"]}
    for u in units.values():
        spans = [want[pid] for pid in u["programs"] if want.get(pid)]
        if u.get("exists_for") and spans:
            assert u["exists_for"] == [min(s[0] for s in spans), max(s[1] for s in spans)], u["name"]
    assert len({(c["name"], u["name"]) for c in cat["colleges"] for u in c["units"]}) == len(units)  # 새 학과의 이름이 있던 학과와 겹치면 고르는 창에서 갈리지 않는다


def test_new_department_without_rules(web):
    """새로 생긴 과정(2027학번부터의 의학과 6년제)은 판이 없다: 있던 의예과와 의학과(본과 4년)의 요건을 보여 주지 않는다. 디자인 12/25"""
    index = {p["id"]: p for p in read(web, "index.json")["programs"]}
    if NEXT >= 2027:
        assert [index[pid]["exists_for"][1] for pid in ("p-5881562d", "p-fccadae3")] == [2026, 2026]  # 의예과, 의학과(본과 4년)
        assert [(p["program"], p["exists_for"][0]) for p in index.values() if p["college"] == "의과대학" and p["exists_for"][1] >= 2027] == [("의학과(6년제)", 2027)]
    for pid in ADDED:
        prog = read(web, f"programs/{pid}.json")
        assert prog["versions"] == [] == index[pid]["versions"] and prog["id"] == pid and prog["program"] == index[pid]["program"]
        some = next(p for p in PROGS.values() if p["kind"] == "major")
        assert set(prog) <= set(some) | {"exists_for", "years"} and set(index[pid]) == set(index[some["id"]])  # 화면이 읽는 칸이 다른 과정과 같다


def test_row_ids_stay_unique(web):
    """요건 시트는 판에서 줄을 id 로 찾는다(나간 앱도). 전공 진입 연도로 고르는 판에는 앞 학번의 줄과 새 학번의 줄이 함께 있어서, 같은 id 면 27학번의 시트에 옛 과목이 나온다"""
    both = 0
    for pid in PROGS:
        for v in read(web, f"programs/{pid}.json")["versions"]:
            ids = [r["id"] for r in v["requirements"]]
            assert len(ids) == len(set(ids)), (pid, sorted(i for i in ids if ids.count(i) > 1))
            both += sum(i.endswith(f"-{NEXT}") for i in ids)
    assert both or NEXT != mc.FROM


@node
def test_older_entrants_see_the_same_and_new_ones_the_newest(web):
    before, after = [rel.for_old_apps(json.loads(json.dumps(p))) for p in PROGS.values()], [read(web, f"programs/{pid}.json") for pid in PROGS]
    want = [{**p, "versions": [{**v, "requirements": [mc.row(r) for r in v["requirements"]]} if NEXT >= mc.FROM and v["entry_years"][1] == LAST else v for v in p["versions"]]} for p in before]
    data = {"before": before, "after": after, "want": want, "last": LAST, "common": json.loads((REQ / "common.json").read_text(encoding="utf-8")), "ended": ENDED, "ready": READY}
    run = subprocess.run(["node", "--input-type=module", "-e", SEEN], input=json.dumps(data), cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
    assert run.returncode == 0, run.stderr[-1800:]
    got = json.loads(run.stdout)
    still = [p for p in PROGS.values() if p["kind"] == "major" and p["exists_for"][1] == LAST and p["id"] not in ENDED]
    assert got["newer"] == got["notice"] == len(still) - len(READY) and got["ready"] == len(READY), got
    assert got["closed"] == sum(p["kind"] == "major" for p in PROGS.values()) - len(still) > 0, got


def test_ready_rules_change_every_text_they_name(web):
    """새 학번의 규정이 벌써 나온 과정: 그 학번의 판이 따로 있고, 바꿀 글이 다 바뀌고, 근거가 그 문서다"""
    for pid in READY:
        ready, prog, before = ne.READY[pid], read(web, f"programs/{pid}.json"), PROGS[pid]
        v = prog["versions"][-1]
        assert v["entry_years"] == [NEXT, NEXT] and "known" not in v and all(r.get("id") != ne.NOTICE for r in v["requirements"])
        old = next(x for x in before["versions"] if x["entry_years"][1] == LAST)
        assert set(ready["texts"]) <= {r["text"] for r in old["requirements"]} and set(ready["texts"].values()) <= {r["text"] for r in v["requirements"]}
        assert {k for r in v["requirements"] for k in r["src"]} == {next(k for k, s in prog["sources"].items() if s == ready["source"])} and prog["versions"][:-1] == before["versions"]


def test_more_than_one_year_behind():
    """자료가 두 해 늦어도 그 사이 학번이 다 보인다"""
    prog = next(p for p in PROGS.values() if p["kind"] == "major" and p["exists_for"][1] == LAST and p["id"] not in [*ENDED, *READY])
    v = ne.with_next(prog, LAST, LAST + 2)["versions"][-1]
    assert v["entry_years"] == ["", LAST + 2] and v["requirements"][0]["name"] == f"{NEXT}~{LAST + 2}학번 규정" and v["requirements"][0]["entry_years"] == [NEXT, LAST + 2]
