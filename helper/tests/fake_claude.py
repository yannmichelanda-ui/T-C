#!/usr/bin/env python3
"""Stand-in for the `claude` CLI in tests. Behaviour chosen by $FAKE_MODE."""
import json
import os
import sys
import time

FINDINGS = {"findings": [{
    "category": "penalty",
    "trigger": "If you can't deliver a ticket you sold",
    "cost": "up to 300% of the ticket price",
    "severity": "high",
    "quote": "the seller shall pay a penalty of up to 300% of the ticket price",
}]}


def emit(obj, code=0):
    print(json.dumps(obj))
    sys.exit(code)


def main():
    stdin = sys.stdin.read()
    log = os.environ.get("FAKE_LOG")
    if log:
        with open(log, "a", encoding="utf-8") as f:
            f.write(json.dumps({"argv": sys.argv[1:], "stdin": stdin, "cwd": os.getcwd(),
                                "env": sorted(os.environ)}) + "\n")
    mode = os.environ.get("FAKE_MODE", "ok")
    if mode == "ok_after_bad":
        counter = log + ".count"
        n = int(open(counter).read()) if os.path.exists(counter) else 0
        open(counter, "w").write(str(n + 1))
        mode = "prose" if n == 0 else "ok"
    if mode == "ok":
        emit({"type": "result", "is_error": False, "result": json.dumps(FINDINGS), "structured_output": FINDINGS})
    if mode == "prose":
        emit({"type": "result", "is_error": False, "result": "Here are the risky clauses I found: ..."})
    if mode == "wrong_shape":
        emit({"type": "result", "is_error": False, "result": "{}", "structured_output": {"items": []}})
    if mode == "login":
        emit({"type": "result", "is_error": True, "result": "Invalid API key · Please run /login"}, 1)
    if mode == "limit":
        emit({"type": "result", "is_error": True, "result": "Claude AI usage limit reached|1765500000"}, 1)
    if mode == "sleep":
        time.sleep(30)
    if mode == "exit1":
        print("boom: something broke", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
