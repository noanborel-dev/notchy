# Notchy

A free notch app for the Mac. Click the black notch at the top of your screen and it opens into what you need: the song that's playing, your AirPods, your battery, a shelf for files, your next call, a timer.

![Notchy open under the notch](site/shots/home-everything.png)

## Install

Download **Notchy-arm64.dmg** from the [latest release](https://github.com/noanborel-dev/notchy/releases/latest), open it and drag Notchy to Applications. It is signed and notarised, so it opens with a double-click like any other app.

You need a Mac with Apple silicon. Notchy works best on one with a notch; on other Macs it hangs from the middle of the menu bar.

The first time it opens, Notchy shows what it does and asks for one permission, Accessibility. That lets it show your volume and brightness and close when you click somewhere else. You can skip it and turn it on later.

## Use it

- **Click the notch** to open Home. Click anywhere else to close it.
- **Music.** Whatever Apple Music or Spotify is playing, with play, pause and skip. The speech-bubble button shows the lyrics.
- **AirPods.** When your AirPods connect, the notch shows the battery of each bud and the case.
- **Charging.** Plug in and the notch shows the percentage.
- **Volume and brightness.** Press the keys and a thin bar beside the notch shows the level.
- **Files.** Drag files onto the notch to keep them on a shelf, then AirDrop them from there.
- **Your next call.** A few minutes before a meeting with a Google Meet, Zoom or Teams link, the notch shows it with a Join button. The first time, macOS asks whether Notchy may read your calendar.
- **Timer and focus.** Drag the ruler to set the time. It keeps running in the notch.

The gear under Home opens Settings: turn each part on or off, turn off online lyrics, open Notchy at login, or quit. Notchy has no Dock icon, so Settings is where you quit it.

## What leaves your Mac

Lyrics. When a song plays and online lyrics are on, Notchy asks [LRCLIB](https://lrclib.net) for that song's lyrics by title and artist. Turn **Online lyrics** off in Settings and nothing is sent at all.

There is no account, no analytics and no update check. Your calendar, your files and your music stay on the Mac.

## Build it yourself

You need Node 20 or newer and the Xcode command line tools (`xcode-select --install`).

```bash
git clone https://github.com/noanborel-dev/notchy.git
cd notchy
npm install
npm run dev
```

`npm test` runs the tests, `npm run package` builds an unsigned app in `dist/`. Signed and notarised builds need an Apple Developer account: copy `.env.example` to `.env`, fill it in, and run `npm run release`.

How it is put together:

- `src/main` is the Electron main process: the notch window, the keys it watches and the bridge to the native helpers.
- `src/renderer/notch` draws the notch, one screen per file in `notchy/screens`.
- `src/shared` holds the logic, tested with Vitest.
- `native/` has the small Swift and Objective-C helpers that read the battery, AirPods, volume, calendar and what's playing.

## Credits and licence

Notchy is MIT licensed; see [LICENSE](LICENSE). It includes [mediaremote-adapter](https://github.com/ungive/mediaremote-adapter) (BSD 3-Clause) to read what's playing, and AirPods renders under CC BY 4.0. The full list is in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).

Notchy is not made by or affiliated with Apple. AirPods, AirDrop and Mac are trademarks of Apple Inc.
