#!/bin/bash
# One-time setup: lets the T&C Money-Trap Warner extension use Claude Code on this computer.
set -euo pipefail

HOST_NAME="com.tcwarner.helper"
SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
EXT_ID="$(tr -d '[:space:]' < "$SRC_DIR/extension-id.txt")"

PY="$(command -v python3 || true)"
if [ -z "$PY" ] || ! "$PY" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)'; then
  echo "Python 3.9 or newer is needed. On a Mac, run: xcode-select --install"
  exit 1
fi

# Record the real interpreter, not a pyenv/asdf shim that only works inside a shell.
PY="$("$PY" -c 'import os, sys; print(os.path.realpath(sys.executable))')"

CLAUDE="$(command -v claude || true)"
if [ -z "$CLAUDE" ]; then
  echo "Claude Code wasn't found. Install Claude Code, log in once by running 'claude', then run this again."
  exit 1
fi

if [ "$(uname)" = "Darwin" ]; then
  APP_SUPPORT="$HOME/Library/Application Support"
  DEFAULT_INSTALL="$APP_SUPPORT/tc-warner"
  DEFAULT_HOSTS="$APP_SUPPORT/Google/Chrome/NativeMessagingHosts"
  for browser in "BraveSoftware/Brave-Browser" "Microsoft Edge" "Chromium"; do
    [ -d "$APP_SUPPORT/$browser" ] && DEFAULT_HOSTS="$DEFAULT_HOSTS:$APP_SUPPORT/$browser/NativeMessagingHosts"
  done
else
  DEFAULT_INSTALL="$HOME/.local/share/tc-warner"
  DEFAULT_HOSTS="$HOME/.config/google-chrome/NativeMessagingHosts"
  [ -d "$HOME/.config/chromium" ] && DEFAULT_HOSTS="$DEFAULT_HOSTS:$HOME/.config/chromium/NativeMessagingHosts"
fi
INSTALL_DIR="${INSTALL_DIR:-$DEFAULT_INSTALL}"
NATIVE_HOSTS_DIRS="${NATIVE_HOSTS_DIRS:-$DEFAULT_HOSTS}"

mkdir -p "$INSTALL_DIR"
cp "$SRC_DIR/tc_helper.py" "$SRC_DIR/analyze.py" "$INSTALL_DIR/"
LAUNCHER="$INSTALL_DIR/tc-helper"
printf '#!/bin/bash\nexec "%s" "%s" "$@"\n' "$PY" "$INSTALL_DIR/tc_helper.py" > "$LAUNCHER"
chmod 755 "$LAUNCHER"

"$PY" - "$INSTALL_DIR/config.json" "$CLAUDE" "$PATH" <<'PYEOF'
import json, sys
with open(sys.argv[1], "w", encoding="utf-8") as f:
    json.dump({"claude_path": sys.argv[2], "path": sys.argv[3]}, f, indent=2)
PYEOF

IFS=':' read -r -a HOST_DIRS <<< "$NATIVE_HOSTS_DIRS"
for dir in "${HOST_DIRS[@]}"; do
  mkdir -p "$dir"
  "$PY" - "$dir/$HOST_NAME.json" "$LAUNCHER" "$EXT_ID" "$HOST_NAME" <<'PYEOF'
import json, sys
path, launcher, ext_id, name = sys.argv[1:5]
with open(path, "w", encoding="utf-8") as f:
    json.dump({
        "name": name,
        "description": "T&C Money-Trap Warner helper (runs Claude Code)",
        "path": launcher,
        "type": "stdio",
        "allowed_origins": [f"chrome-extension://{ext_id}/"],
    }, f, indent=2)
PYEOF
done

echo "Claude Code found at: $CLAUDE"
echo "Installed. Reload the extension and press Test helper in its options."
