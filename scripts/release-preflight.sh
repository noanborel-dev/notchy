#!/usr/bin/env bash
# Refuse a release that cannot finish, in the first second and in plain words. Values are never printed.
#
# A signed, notarized build needs a "Developer ID Application" certificate in the keychain and a way to reach Apple's
# notary service: either a notarytool keychain profile (NOTARY_PROFILE, default "notchy-notary") or APPLE_ID and
# APPLE_APP_SPECIFIC_PASSWORD in .env. Both live only on the machine that releases. `npm run package` needs none of it.
set -euo pipefail
cd "$(dirname "$0")/.."

fail() {
  echo; echo "  NOT RELEASING: $1"; echo; shift
  for line in "$@"; do echo "    $line"; done
  echo; exit 1
}

[ "$(uname)" = "Darwin" ] || fail "a release is built on a Mac"
[ -f .env ] || fail "there is no .env in $(pwd)" "Copy .env.example to .env and fill in APPLE_TEAM_ID (see README, \"Releasing\")."
set -a; . ./.env; set +a
[ -n "${APPLE_TEAM_ID:-}" ] || fail ".env is missing APPLE_TEAM_ID"

security find-identity -v -p codesigning 2>/dev/null | grep "Developer ID Application" | grep -q "($APPLE_TEAM_ID)" \
  || fail "no \"Developer ID Application\" certificate for team $APPLE_TEAM_ID in the keychain"

PROFILE="${NOTARY_PROFILE:-notchy-notary}"
if ! xcrun notarytool history --keychain-profile "$PROFILE" >/dev/null 2>&1; then
  [ -n "${APPLE_ID:-}" ] && [ -n "${APPLE_APP_SPECIFIC_PASSWORD:-}" ] || fail "no way to notarize" \
    "Either store a keychain profile once:" \
    "  xcrun notarytool store-credentials $PROFILE --apple-id <you@example.com> --team-id <TEAMID>" \
    "or put APPLE_ID and APPLE_APP_SPECIFIC_PASSWORD in .env."
fi
echo "preflight: signing certificate and notary access present"
