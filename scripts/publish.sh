#!/usr/bin/env bash
# npm run release:publish: upload the notarized DMG to this repo's GitHub Releases, as Notchy-arm64.dmg, so
# https://github.com/noanborel-dev/notchy/releases/latest/download/Notchy-arm64.dmg always points at the newest one.
# Refuses anything not notarized and stapled. Never runs git add.
set -euo pipefail
cd "$(dirname "$0")/.."

REPO="noanborel-dev/notchy"
VERSION="$(node -p "require('./package.json').version")"
TAG="v${VERSION}"
DMG="dist/Notchy-arm64.dmg"
[ -e "$DMG" ] || { echo "Missing $DMG: run 'npm run release' first." >&2; exit 1; }
if [ -n "$(find src native -newer "$DMG" -type f \( -name '*.ts' -o -name '*.tsx' -o -name '*.swift' -o -name '*.mm' \) 2>/dev/null | head -1)" ]; then
  echo "Source files are newer than $DMG: run 'npm run release' again." >&2; exit 1
fi
bash scripts/verify-release.sh || { echo "Not publishing." >&2; exit 1; }
if gh release view "$TAG" --repo "$REPO" >/dev/null 2>&1; then
  gh release upload "$TAG" "$DMG" --repo "$REPO" --clobber
else
  gh release create "$TAG" "$DMG" --repo "$REPO" --target main --title "Notchy $VERSION" --notes "Notchy $VERSION. Download Notchy-arm64.dmg, open it and drag Notchy to Applications."
fi
echo "Published: https://github.com/$REPO/releases/tag/$TAG"
