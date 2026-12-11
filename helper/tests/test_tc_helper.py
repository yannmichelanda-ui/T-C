import io
import json
import struct

import analyze
import tc_helper


def frame(obj):
    data = json.dumps(obj).encode("utf-8")
    return struct.pack("=I", len(data)) + data


def unframe_all(raw):
    out, i = [], 0
    while i < len(raw):
        (n,) = struct.unpack("=I", raw[i:i + 4])
        out.append(json.loads(raw[i + 4:i + 4 + n].decode("utf-8")))
        i += 4 + n
    return out


class FakeStd:
    def __init__(self, data=b""):
        self.buffer = io.BytesIO(data)


def test_roundtrip_message():
    buf = io.BytesIO()
    tc_helper.write_message(buf, {"text": "términos", "n": 1})
    buf.seek(0)
    assert tc_helper.read_message(buf) == {"text": "términos", "n": 1}


def test_read_message_eof_returns_none():
    assert tc_helper.read_message(io.BytesIO(b"")) is None


def test_main_replies_once(monkeypatch, tmp_path):
    (tmp_path / "config.json").write_text(json.dumps({"claude_path": "/x/claude"}))
    monkeypatch.setattr(tc_helper, "CONFIG_PATH", str(tmp_path / "config.json"))
    seen = {}

    def fake_handle(request, config):
        seen["request"], seen["config"] = request, config
        return {"status": "ok", "findings": []}

    monkeypatch.setattr(analyze, "handle", fake_handle)
    stdin, stdout = FakeStd(frame({"type": "ping"})), FakeStd()
    monkeypatch.setattr(tc_helper.sys, "stdin", stdin)
    monkeypatch.setattr(tc_helper.sys, "stdout", stdout)
    tc_helper.main()
    assert unframe_all(stdout.buffer.getvalue()) == [{"status": "ok", "findings": []}]
    assert seen == {"request": {"type": "ping"}, "config": {"claude_path": "/x/claude"}}


def test_main_wraps_exceptions(monkeypatch, tmp_path):
    (tmp_path / "config.json").write_text("{}")
    monkeypatch.setattr(tc_helper, "CONFIG_PATH", str(tmp_path / "config.json"))

    def boom(request, config):
        raise RuntimeError("kaput")

    monkeypatch.setattr(analyze, "handle", boom)
    stdout = FakeStd()
    monkeypatch.setattr(tc_helper.sys, "stdin", FakeStd(frame({"type": "ping"})))
    monkeypatch.setattr(tc_helper.sys, "stdout", stdout)
    tc_helper.main()
    [reply] = unframe_all(stdout.buffer.getvalue())
    assert reply["status"] == "error" and reply["reason"] == "claude_error" and "kaput" in reply["message"]
