import json
import os
import shutil
import stat
import subprocess

HELPER_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXT_ID = open(os.path.join(HELPER_DIR, "extension-id.txt")).read().strip()


def make_bin(tmp_path, with_claude=True):
    b = tmp_path / "bin"
    b.mkdir()
    os.symlink(shutil.which("python3"), b / "python3")
    if with_claude:
        c = b / "claude"
        c.write_text("#!/bin/sh\necho fake\n")
        c.chmod(0o755)
    return b


def run(script, tmp_path, bindir):
    env = {
        "HOME": str(tmp_path / "home"),
        "PATH": f"{bindir}:/usr/bin:/bin",
        "INSTALL_DIR": str(tmp_path / "install"),
        "NATIVE_HOSTS_DIRS": f"{tmp_path / 'hosts1'}:{tmp_path / 'hosts2'}",
    }
    return subprocess.run(["bash", os.path.join(HELPER_DIR, script)], env=env, capture_output=True, text=True)


def test_install_writes_manifest_and_config(tmp_path):
    bindir = make_bin(tmp_path)
    r = run("install.sh", tmp_path, bindir)
    assert r.returncode == 0, r.stderr + r.stdout
    assert "Installed." in r.stdout
    for hosts in ("hosts1", "hosts2"):
        m = json.loads((tmp_path / hosts / "com.tcwarner.helper.json").read_text())
        assert m["name"] == "com.tcwarner.helper"
        assert m["type"] == "stdio"
        assert m["allowed_origins"] == [f"chrome-extension://{EXT_ID}/"]
        assert os.stat(m["path"]).st_mode & stat.S_IXUSR
    cfg = json.loads((tmp_path / "install" / "config.json").read_text())
    assert cfg["claude_path"] == str(bindir / "claude")
    assert cfg["path"].startswith(str(bindir))
    assert (tmp_path / "install" / "tc_helper.py").exists()
    launcher = (tmp_path / "install" / "tc-helper").read_text()
    assert str(bindir / "python3") not in launcher
    assert os.path.realpath(shutil.which("python3")) in launcher
    assert (tmp_path / "install" / "analyze.py").exists()


def test_install_fails_without_claude(tmp_path):
    r = run("install.sh", tmp_path, make_bin(tmp_path, with_claude=False))
    assert r.returncode == 1
    assert "Claude Code" in r.stdout + r.stderr
    assert not (tmp_path / "hosts1" / "com.tcwarner.helper.json").exists()


def test_uninstall_removes_files(tmp_path):
    bindir = make_bin(tmp_path)
    assert run("install.sh", tmp_path, bindir).returncode == 0
    r = run("uninstall.sh", tmp_path, bindir)
    assert r.returncode == 0, r.stderr
    assert not (tmp_path / "hosts1" / "com.tcwarner.helper.json").exists()
    assert not (tmp_path / "install").exists()
