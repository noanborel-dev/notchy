#!/usr/bin/env bash
# Checks the exact file that gets uploaded, and the app inside it: notarized, stapled, accepted by Gatekeeper.
set -euo pipefail
cd "$(dirname "$0")/.."
DMG="dist/Notchy-arm64.dmg"
[ -e "$DMG" ] || { echo "missing $DMG" >&2; exit 1; }
xcrun stapler validate "$DMG"
spctl -a -vv -t install "$DMG"
MNT="$(mktemp -d)"
hdiutil attach -nobrowse -readonly -mountpoint "$MNT" "$DMG" >/dev/null
trap 'hdiutil detach "$MNT" >/dev/null 2>&1 || true; rm -rf "$MNT"' EXIT
xcrun stapler validate "$MNT/Notchy.app"
spctl -a -vv "$MNT/Notchy.app"
echo "verify: the DMG and the app inside it are notarized and stapled"
