#!/usr/bin/env python3
"""Native messaging host for the T&C Money-Trap Warner extension.

Chrome starts this program, sends one length-prefixed JSON request on stdin,
and reads one length-prefixed JSON reply from stdout.
"""
from __future__ import annotations

import json
import os
import struct
import sys

import analyze

CONFIG_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "config.json")


def read_message(stream) -> dict | None:
    header = stream.read(4)
    if len(header) < 4:
        return None
    (length,) = struct.unpack("=I", header)
    return json.loads(stream.read(length).decode("utf-8"))


def write_message(stream, obj: dict) -> None:
    data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
    stream.write(struct.pack("=I", len(data)))
    stream.write(data)
    stream.flush()


def load_config() -> dict:
    try:
        with open(CONFIG_PATH, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def main() -> None:
    request = read_message(sys.stdin.buffer)
    if request is None:
        return
    try:
        reply = analyze.handle(request, load_config())
    except Exception as e:  # never let a traceback reach Chrome's stdout
        reply = {"status": "error", "reason": "claude_error", "message": str(e)[:200]}
    write_message(sys.stdout.buffer, reply)


if __name__ == "__main__":
    main()
