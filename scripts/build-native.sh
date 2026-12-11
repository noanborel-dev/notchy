#!/usr/bin/env bash
# Builds native/notch-window (the notch's "never activate Notchy" add-on) against the Electron in node_modules.
# Skipped when the .node is newer than its source. macOS only; anywhere else, or on a failure, the app runs without
# it (index.ts falls back to handing the front back after a notch click).
set -euo pipefail
cd "$(dirname "$0")/.."
[ "$(uname)" = "Darwin" ] || exit 0

# The global key helper (native/key-server, 2026-10-20). node-global-key-listener ships it for Intel only, and an
# Apple-chip Mac without Rosetta cannot spawn that (error -86): built here as a universal binary, and refused unless
# it carries arm64 (src/main/key-server-binary.test.ts checks the same).
KS=native/key-server
KSOUT=$KS/build/MacKeyServer
if [ ! -f "$KSOUT" ] || [ "$KS/MacKeyServer.swift" -nt "$KSOUT" ]; then
  mkdir -p "$KS/build"
  for A in arm64 x86_64; do
    swiftc -O -target "$A-apple-macos11" "$KS/MacKeyServer.swift" -o "$KS/build/MacKeyServer-$A"
  done
  lipo -create "$KS/build/MacKeyServer-arm64" "$KS/build/MacKeyServer-x86_64" -output "$KSOUT"
  rm -f "$KS/build/MacKeyServer-arm64" "$KS/build/MacKeyServer-x86_64"
  echo "native: built $KSOUT ($(lipo -archs "$KSOUT"))"
fi
lipo -archs "$KSOUT" | grep -qw arm64 || { echo "native: $KSOUT has no arm64 slice" >&2; exit 1; }
# Notchy's helper (native/notchy-kit, 2026-11-12): battery, AirPods, volume, brightness, calendar, player events as
# JSON lines (src/main/notchy/kit.ts). Universal like the key helper; its Info.plist is embedded for the calendar line.
NK=native/notchy-kit
NKOUT=$NK/build/NotchyKit
if [ ! -f "$NKOUT" ] || [ "$NK/NotchyKit.swift" -nt "$NKOUT" ] || [ "$NK/Info.plist" -nt "$NKOUT" ]; then
  mkdir -p "$NK/build"
  for A in arm64 x86_64; do
    swiftc -O -swift-version 5 -target "$A-apple-macos11" "$NK/NotchyKit.swift" -o "$NK/build/NotchyKit-$A" \
      -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker "$NK/Info.plist"
  done
  lipo -create "$NK/build/NotchyKit-arm64" "$NK/build/NotchyKit-x86_64" -output "$NKOUT"
  rm -f "$NK/build/NotchyKit-arm64" "$NK/build/NotchyKit-x86_64"
  echo "native: built $NKOUT ($(lipo -archs "$NKOUT"))"
fi
lipo -archs "$NKOUT" | grep -qw arm64 || { echo "native: $NKOUT has no arm64 slice" >&2; exit 1; }

# Now playing (2026-11-12): mediaremote-adapter (BSD-3, vendored at a pinned commit in $NK/vendor, see its VERSION),
# built with clang instead of its CMake (no cmake on a stock Mac). The framework is loaded by /usr/bin/perl, which is
# still entitled to MediaRemote since macOS 15.4; never linked into Notchy. src/main/notchy/now-playing.ts.
MRA=$NK/vendor/mediaremote-adapter
MRAOUT=$NK/build/mediaremote
# A real versioned framework (Versions/A + Info.plist + symlinks): the flat one (binary + _CodeSignature only) failed
# notarization for 0.1.74, "The signature of the binary is invalid." (2026-11-15).
MRAFWDIR=$MRAOUT/MediaRemoteAdapter.framework
MRAFW=$MRAFWDIR/Versions/A/MediaRemoteAdapter
if [ ! -f "$MRAFW" ] || [ -n "$(find "$MRA/src" "$MRA/include" -newer "$MRAFW" -print -quit)" ]; then
  rm -rf "$MRAFWDIR"
  mkdir -p "$MRAFWDIR/Versions/A/Resources"
  cat > "$MRAFWDIR/Versions/A/Resources/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>MediaRemoteAdapter</string>
<key>CFBundleIdentifier</key><string>com.notchy.mediaremoteadapter</string>
<key>CFBundleName</key><string>MediaRemoteAdapter</string>
<key>CFBundlePackageType</key><string>FMWK</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>CFBundleVersion</key><string>1</string>
</dict></plist>
PLIST
  ln -s A "$MRAFWDIR/Versions/Current"
  ln -s Versions/Current/MediaRemoteAdapter "$MRAFWDIR/MediaRemoteAdapter"
  ln -s Versions/Current/Resources "$MRAFWDIR/Resources"
  clang -dynamiclib -fobjc-arc -fvisibility=default -arch arm64 -arch x86_64 -mmacosx-version-min=11.0 \
    -I"$MRA/include" -I"$MRA/src" "$MRA"/src/adapter/*.m "$MRA"/src/private/*.m "$MRA"/src/utility/*.m \
    -framework Foundation -framework AppKit -framework UniformTypeIdentifiers \
    -install_name @rpath/MediaRemoteAdapter.framework/MediaRemoteAdapter -o "$MRAFW"
  clang -fobjc-arc -arch arm64 -arch x86_64 -mmacosx-version-min=11.0 -I"$MRA/src/test" \
    "$MRA/src/test/main.m" "$MRA/src/test/NowPlayingTest.m" -framework Foundation -framework MediaPlayer \
    -o "$MRAOUT/MediaRemoteAdapterTestClient"
  cp "$MRA/bin/mediaremote-adapter.pl" "$MRAOUT/mediaremote-adapter.pl"
  echo "native: built $MRAOUT"
fi

DIR=native/notch-window
OUT=$DIR/build/Release/notch_window.node
if [ -f "$OUT" ] && [ "$OUT" -nt "$DIR/notch_window.mm" ] && [ "$OUT" -nt "$DIR/binding.gyp" ]; then exit 0; fi
EV=$(node -p "require('electron/package.json').version")
LOG=$(mktemp)
if ! ( cd "$DIR" && ../../node_modules/.bin/node-gyp rebuild --target="$EV" --arch=arm64 --dist-url=https://electronjs.org/headers ) >"$LOG" 2>&1; then cat "$LOG"; rm -f "$LOG"; exit 1; fi
rm -f "$LOG"
echo "native: built $OUT for Electron $EV"
