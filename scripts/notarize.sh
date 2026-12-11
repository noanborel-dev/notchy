#!/usr/bin/env bash
# notarize.sh <file>: submit to Apple's notary service and wait. Uses the keychain profile when it works, else the
# Apple ID and app-specific password from .env (passed through the environment, never echoed).
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a
PROFILE="${NOTARY_PROFILE:-notchy-notary}"
if xcrun notarytool history --keychain-profile "$PROFILE" >/dev/null 2>&1; then
  xcrun notarytool submit "$1" --keychain-profile "$PROFILE" --wait
else
  xcrun notarytool submit "$1" --apple-id "$APPLE_ID" --team-id "$APPLE_TEAM_ID" --password "$APPLE_APP_SPECIFIC_PASSWORD" --wait
fi
