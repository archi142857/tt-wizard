"""아이폰 시험이 읽는 안드로이드의 답이 지금 안드로이드 코드의 답과 같은지 본다(update207). 다르면 python tests/ios_golden.py 로 다시 만든다."""
import json

import ios_golden
import pytest


def test_golden_is_current(tmp_path):
    text = ios_golden.build(tmp_path)
    if text is None:
        pytest.skip("JDK 가 없다")
    assert ios_golden.FIXTURE.read_text(encoding="utf-8") == text


def test_golden_covers_every_rule():
    """물음이 한쪽으로 쏠리지 않았는지: 큰 줄 넷, 세 가지 다음 수업, 테마 넷, 겹침, 지각, 두 알림"""
    doc = json.loads(ios_golden.FIXTURE.read_text(encoding="utf-8"))
    at = [c["want"] for c in doc["cases"] if c["ask"][0] == "at"]
    shown = [w for w in at if w.get("next")]
    assert {w["hero"][0] for w in shown} == {0, 1, 2, 3}
    assert {w["next"]["kind"] for w in shown} == {0, 1, 2}
    assert {w["theme"] for w in at} == {0, 1, 2, 3}
    assert any(w["hero"][4] > 0 for w in shown)
    assert any(w["now"] >= 0 for w in at) and any(w["sem"] is None for w in at)
    terms = [c["want"] for c in doc["cases"] if c["ask"][0] == "terms"]
    assert any(b[1] > 1 for w in terms for t in w["terms"] for d in t["days"] for b in d["boxes"])
    notes = [n for c in doc["cases"] if c["ask"][0] == "book" and c["want"] for n in c["want"]["notes"]]
    assert len(notes) >= 5
    # 시간이 정해지지 않은 강의의 줄(update277): 다 보일 때와 넘칠 때, 그런 강의만 있을 때, 옛 자료. 칸의 여백을 줄여 두 줄로 두는 때도
    rows = [tuple(t[:2]) for c in doc["cases"] if c["ask"][0] == "rows" for t in c["want"]]
    assert (0, 0) in rows and any(shown > 1 and more == 0 for shown, more in rows) and any(shown > 1 and more > 0 for shown, more in rows) and any(shown == 1 and more > 0 for shown, more in rows)
    assert any(n == 2 and pad < 3 for n, pad in (c["want"] for c in doc["cases"] if c["ask"][0] == "cell"))
    assert any("시간이 정해졌어요" in n[0] for n in notes)
