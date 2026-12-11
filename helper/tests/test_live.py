"""Real Claude Code checks on synthetic terms. Run with: TC_LIVE=1 python3 -m pytest helper/tests/test_live.py"""
import os
import shutil

import pytest

import analyze

pytestmark = pytest.mark.skipif(os.environ.get("TC_LIVE") != "1", reason="set TC_LIVE=1 to call the real Claude Code")
TERMS = os.path.join(os.path.dirname(__file__), "..", "..", "tests", "fixtures", "terms")


def check(name):
    with open(os.path.join(TERMS, name), encoding="utf-8") as f:
        doc = {"url": f"https://example.test/{name}", "kind": "text", "text": f.read()}
    reply = analyze.handle({"type": "analyze", "docs": [doc]}, {"claude_path": shutil.which("claude")})
    assert reply["status"] == "ok", reply
    return reply["findings"]


def test_tickets():
    findings = check("tickets-en.txt")
    assert any(f["severity"] == "high" and "300" in f["cost"] for f in findings), findings


def test_bike():
    findings = check("bike-rental-nl.txt")
    assert any(f["severity"] == "high" and f["category"] == "liability_loss_damage" and "500" in f["cost"]
               for f in findings), findings
    assert any(f["category"] == "auto_renewal" for f in findings), findings


def test_subscription():
    findings = check("streaming-subscription-en.txt")
    cats = {f["category"] for f in findings}
    assert "auto_renewal" in cats and "cancellation_fee" in cats, findings


def test_clean():
    findings = check("clean-en.txt")
    assert not [f for f in findings if f["severity"] in ("high", "medium")], findings
