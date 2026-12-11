#!/usr/bin/env bash
# npm run release: preflight, build, sign (electron-builder), then notarize and staple the app and the DMG.
# Uploads nothing (scripts/publish.sh does) and never commits anything.
set -euo pipefail
cd "$(dirname "$0")/.."

bash scripts/release-preflight.sh
set -a; . ./.env; set +a

APP="dist/mac-arm64/Notchy.app"
DMG="dist/Notchy-arm64.dmg"

echo "==> 1/4 build"
rm -rf dist
bash scripts/build-native.sh
npx electron-vite build

echo "==> 2/4 sign (Developer ID from the keychain)"
npx electron-builder --mac --publish never
for f in "$APP" "$DMG"; do [ -e "$f" ] || { echo "missing $f after the build" >&2; exit 1; }; done
codesign --verify --deep --strict "$APP"

echo "==> 3/4 notarize + staple the app, then rebuild the DMG around it"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
ditto -c -k --keepParent "$APP" "$TMP/submit.zip"
bash scripts/notarize.sh "$TMP/submit.zip"
xcrun stapler staple "$APP"
npx electron-builder --mac dmg --prepackaged "$APP" --publish never

echo "==> 4/4 sign, notarize + staple the DMG"
IDENTITY="$(security find-identity -v -p codesigning | grep "Developer ID Application" | grep "($APPLE_TEAM_ID)" | head -1 | sed -E 's/.*"(.*)".*/\1/')"
codesign --sign "$IDENTITY" --force --timestamp "$DMG"
bash scripts/notarize.sh "$DMG"
xcrun stapler staple "$DMG"

bash scripts/verify-release.sh
echo
echo "Release $(node -p "require('./package.json').version") built, notarized and stapled: $DMG"
