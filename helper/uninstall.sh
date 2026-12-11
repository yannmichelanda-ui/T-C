#!/bin/bash
# Removes the T&C Money-Trap Warner helper.
set -euo pipefail

HOST_NAME="com.tcwarner.helper"
if [ "$(uname)" = "Darwin" ]; then
  APP_SUPPORT="$HOME/Library/Application Support"
  DEFAULT_INSTALL="$APP_SUPPORT/tc-warner"
  DEFAULT_HOSTS="$APP_SUPPORT/Google/Chrome/NativeMessagingHosts:$APP_SUPPORT/BraveSoftware/Brave-Browser/NativeMessagingHosts:$APP_SUPPORT/Microsoft Edge/NativeMessagingHosts:$APP_SUPPORT/Chromium/NativeMessagingHosts"
else
  DEFAULT_INSTALL="$HOME/.local/share/tc-warner"
  DEFAULT_HOSTS="$HOME/.config/google-chrome/NativeMessagingHosts:$HOME/.config/chromium/NativeMessagingHosts"
fi
INSTALL_DIR="${INSTALL_DIR:-$DEFAULT_INSTALL}"
NATIVE_HOSTS_DIRS="${NATIVE_HOSTS_DIRS:-$DEFAULT_HOSTS}"

IFS=':' read -r -a HOST_DIRS <<< "$NATIVE_HOSTS_DIRS"
for dir in "${HOST_DIRS[@]}"; do
  rm -f "$dir/$HOST_NAME.json"
done
rm -rf "$INSTALL_DIR"
echo "Removed the T&C helper."
