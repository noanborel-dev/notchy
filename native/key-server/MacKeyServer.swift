// Notchy's copy of node-global-key-listener's macOS key helper (MacKeyServer), built here for Apple chips.
//
// WHY (2026-10-20): the npm package (0.3.0) ships bin/MacKeyServer prebuilt for Intel ONLY (`file`: Mach-O x86_64),
// while Notchy ships arm64 only (electron-builder.yml). On an Apple-chip Mac without Rosetta the spawn fails with
// "spawn Unknown system error -86" (EBADARCH) and the hotkey never starts — the beta tester Arjun's dead key. So
// scripts/build-native.sh compiles THIS file as a universal binary (arm64 + x86_64) into native/key-server/build/,
// electron-builder ships it at Contents/Resources/native/MacKeyServer and signs it, and src/main/key-server-path.ts
// points the listener at it (`mac.serverPath`) in dev and packaged builds alike.
//
// Source: https://github.com/LaunchMenu/node-global-key-listener/blob/master/src/bin/MacKeyServer/main.swift
// (last changed upstream 2024-03-01, "Add mouse events support", which is what 0.3.0 ships). MIT licence,
// Copyright (c) LaunchMenu / Sancarn — THIRD_PARTY_LICENSES.md, "node-global-key-listener".
// Changes: `import CoreGraphics`, which Swift 6 needs for CGEventType and the old toolchain implied; and (2026-10-22)
// system-defined key events — brightness, volume, media — reported as KEYBOARD with code 0x10000 + their key type,
// never halted. Owner's friend set F1–F3 to act as standard keys and rebinding still did nothing: that setting covers
// Apple keyboards only, and a keyboard that sends its top row as media keys sent nothing this tap was listening for.
// hotkeys.ts reads such a code during a rebind as MEDIA_KEY and Settings says why. The stdout protocol
// ("KEYBOARD,DOWN,<code>,<x>,<y>,<id>") and the stderr lines (hotkeys.ts reads "Failed to create event tap") are
// otherwise the upstream ones.
//
// 2026-11-02, Secure Input (owner's F5 went dead; docs/engineering/hotkey-paste-install.md, "Secure Input"). Measured on
// his Mac with a throwaway EnableSecureEventInput process and CGEvent-posted keys: the tap hears Control but not F5 or
// Esc, and a Carbon hot key hears F5's press AND release. So while Secure Input is on, and only then, this helper
// registers the key codes the main process asked for ("CARBON,<codes>" on stdin) and prints them in the usual format
// with id 0, which checkInputLoop always ignores, so a reply can never answer the wrong event. Carbon hot keys are only
// delivered through an application event loop (a plain CFRunLoopRun heard nothing, tested), so main now runs NSApplication
// with policy .prohibited: no Dock icon, no menu bar. stderr gains SECURE_INPUT, CARBON_FAILED and TAP_BACK lines.
//
// Three silent deaths closed with it: a tap macOS disabled was never re-enabled (the helper stayed alive and deaf, so
// nothing noticed); a tap that will not come back now exits, so listener-gate.ts restarts it; and stdin closing (Notchy
// gone) now exits instead of leaving an orphan delaying every key by 30ms.
//
// 2026-11-12, Notchy's volume and brightness HUD (docs/superpowers/specs/2026-11-11-notchy-design.md §3B). "HUD,<types>"
// on stdin names the NX key types to hold back (0 volume up, 1 down, 7 mute, 2 brightness up, 3 down;
// src/shared/notchy-hud.ts hudKeyTypes); "HUD," holds back none, which is also the state at start. Only then, and only
// those: a held-back key is still reported as today (so main can make the change through native/notchy-kit) and is
// then dropped, so Apple's HUD does not show and the volume does not move twice. The decision is made here, not by
// main's answer, so a slow main can never let half a key through. Media keys only; no key is stored. The tap is
// re-enabled on tapDisabledByTimeout below, as before.

/*
Description:
  This swift module creates a `CGEventTap` using `CGEvent.tapCreate` and `CGEventTapCallback` to intercept
  events before they reach other applications on the operating system. Event handling is offloaded to the
  calling process. The calling process is to decide whether the events should be caught or propogated.

  The key information sent to the main process is like:
    4,DOWN,1
    4,UP,2
    14,DOWN,3
    14,UP,4
    37,DOWN,5
    37,UP,6
    37,DOWN,7
    37,UP,8
    31,DOWN,9
    31,UP,10
  when `hello` is typed. If `H` is held down for a long period of time, DOWN events are repeated until released.
    4,DOWN,1
    4,DOWN,2
    4,DOWN,3
    4,DOWN,4
    4,DOWN,5
    4,DOWN,6
    4,UP,7
  
  The calling process should send "1,{id}\n" if it wants the tap to block the keypress and "0,{id}\n"
  if it wants the tap to propogate the keypress to the rest of the system (where {id} is the integer id received).

Notes:

  * If you don't respond to a CGEventTap within a certain amount of time (undocumented) the OS will forcefully remove
  you Event Tap. In order to accommodate for this timeout, our process requires all keystrokes to respond within 30ms
  of dispatch. If your process does not respond within 30ms the event will be propogated to the rest of the system.
  * When CGEvent Tap times out it will receive a CGEventType.tapDisabledByTimeout message which will cause this software
  to send a `Timeout error raised on key listener` message to stderr. This should never happen if the timeout system
  in place is correct.
  * The specific timeout time is declared in the `timeoutTime` global variable.

Compilation:

  `swiftc main.swift -o detectKeys`


Other examples of usage of event taps:

  https://gitlab.com/casual-programmer/eventmonitor/-/blob/master/Sources/EventMonitor/EventMonitor.swift
*/


//External imports
import Swift
import Darwin.C

//Import of CGEvent, CGEventTapProxy, CGEventType, CGEvent, ...
import Foundation
import CoreGraphics
import AppKit
import Carbon

// How long to wait before timing out a key response
let timeoutTime: Int64 = 30;

let VK_LCOMMAND : Int64 = 0x37;
let VK_RCOMMAND : Int64 = 0x36;
let VK_LSHIFT   : Int64 = 0x38;
let VK_RSHIFT   : Int64 = 0x3C;
let VK_LALT     : Int64 = 0x3A;
let VK_RALT     : Int64 = 0x3D;
let VK_LCTRL    : Int64 = 0x3B;
let VK_RCTRL    : Int64 = 0x3E;
let VK_CAPSLOCK : Int64 = 0x39;
let VK_FN       : Int64 = 0x3F;
let VK_HELP     : Int64 = 0x12;

/*
  If you don't respond to a CGEventTap within a certain amount of time (undocumented)
  the OS will forcefully remove you Event Tap. In order to prevent this, we implement a custom
  30ms timeout on all propogation requests.

  We use the following variables to do this.
 */
let signalMutex = DispatchSemaphore(value: 1);
let requestTimeoutSemaphore = DispatchSemaphore(value: 0);
let responseSemaphore = DispatchSemaphore(value: 0);
var requestTime: Int64 = 0;
var responseId: Int64 = 0;
var timeoutId: Int64 = 0;
var curId: Int64 = 0;
var output: String = "";

/**
 * getMillis
 * Obtain milliseconds since 1970.
 * @returns Milliseconds since 1970
 */
func getMillis() -> Int64 {
    return Int64(NSDate().timeIntervalSince1970 * 1000);
}

/**
 * haltPropogation
 * Communicates key information with the calling process to identify whether the key event should
 * be propogated to the rest of the OS.
 * @param key    - The key code pressed.
 * @param isDown - true, if a keydown event occurred, false otherwise.
 * @returns Whether the event should be propogated or not.
 * @remark Sends a comma delimited string of the form "keyCode,DOWN,eventID"  or "keyCode,UP,eventID".
 *  Expects "1\n" (halt propogation of event) or "0\n" (do not halt propogation of event)
 * @remark This function timeouts after  30ms and returns false in order to propogate the event to the rest of the OS.
 */
func haltPropogation(
  isMouse: Bool,
  isDown: Bool,
  keyCode: Int64,
  location: (Double, Double)
) -> Bool {
    curId = curId + 1;
    print("\(isMouse ? "MOUSE" : "KEYBOARD"),\(isDown ? "DOWN" : "UP"),\(keyCode),\(location.0),\(location.1),\(curId)");
    fflush(stdout);

    // Indicate when the next timeout should occur
    requestTime = getMillis() + timeoutTime
    requestTimeoutSemaphore.signal();

    // Wait for any response 
    responseSemaphore.wait();

    return output == "1";
}

/**
 *  Synchronously reads a line from the stdin and tries to report the result to the haltPropogation function (if it hasn't
 *  timed out already)
 */
func checkInputLoop() -> Void {
    while(true) {
        // Retrieve input and extract the code
        // Readlone can return nil if EOF is reached (which it doesn't as we are reading stdin).
        // EOF: Notchy has gone. An orphan would keep its tap and delay every key on the Mac by timeoutTime.
        guard let line: String = readLine(strippingNewline: true) else {exit(0)};
        let parts = line.components(separatedBy: ",")
        let code = parts[0];
        if code == "CARBON" {
            let codes = parts.dropFirst().compactMap { UInt32($0) }
            DispatchQueue.main.async { carbonWanted = codes; syncCarbon() }
            continue
        }
        if code == "HUD" {
            let types = Set(parts.dropFirst().compactMap { Int64($0) }.filter { HUD_ALLOWED.contains($0) })
            DispatchQueue.main.async { hudTypes = types }
            continue
        }
        guard parts.count > 1 else {continue};
        let id = Int64(parts[1]) ?? 0;

        // Lock the signalling, making sure the timeout doesn't signal it's response yet
        signalMutex.wait();
        if(timeoutId < id) {
            // Set the output and signal that there is a response
            responseId = id;
            output = code;
            responseSemaphore.signal();
        }
        signalMutex.signal();
    }
}

/**
 * Synchronously waits until a timeout occurs and reports this to the haltPropogation function if it hasn't received a response
 * yet.
 */
func timeoutLoop() -> Void {
    while(true) {
        // Wait for a timeout to be requested 
        requestTimeoutSemaphore.wait();

        // Calculate how long to sleep in order to wake up at the requested time and start sleeping
        let sleepDuration = requestTime - getMillis();
        if(sleepDuration>0) {
            usleep(UInt32(sleepDuration)*1000);
        }

        // Lock the signalling, making sure the input signalling can't happen before we finished here
        signalMutex.wait();
        timeoutId = timeoutId+1;  
        if(responseId < timeoutId) {
            // Set the output to 0 and signal that there is a response
            output="0";
            responseSemaphore.signal();
        } 
        signalMutex.signal();           
    }
}

/**
 * Prints to stderr for error reporting purposes
 * @param data - Text data to log to stderr
 */
func logErr(_ data: String) -> Void {
  fputs("\(data)\n",stderr);
  fflush(stderr)
}

/**
 * Returns true if key event passed is a onDown message otherwise returns false. This helps us create the isDown param for
 * haltPropogation
 * @param event - Key event received
 * @param keyCode - scanCode of the key pressed
 * @returns True if key is down message, false if key is up message
 */
func getModifierDownState(event: CGEvent, keyCode: Int64) -> Bool {
    switch keyCode {
        case VK_LCOMMAND, VK_RCOMMAND:
            return event.flags.contains(.maskCommand);
        case VK_LSHIFT, VK_RSHIFT:
            return event.flags.contains(.maskShift);
        case VK_LCTRL, VK_RCTRL:
            return event.flags.contains(.maskControl);
        case VK_LALT, VK_RALT:
            return event.flags.contains(.maskAlternate);
        case VK_CAPSLOCK:
            return event.flags.contains(.maskAlphaShift);
        case VK_FN:
            return event.flags.contains(.maskSecondaryFn);
        case VK_HELP:
            return event.flags.contains(.maskHelp);
        default:
            return false;
    }
}

/**
 * myCGEventTapCallback
 * [CGEventTapCallback](https://developer.apple.com/documentation/coregraphics/cgeventtapcallback) used by CGEvent.tapCreate
 * @remark returning nil from this callback destroys the event and stops it propogating to
 * other windows in the system, as required. If not captured the event should be returned and `passUnretained`.
 * @remark keyCodes can be found [here](https://stackoverflow.com/a/16125341).
 */
func myCGEventTapCallback(proxy: CGEventTapProxy, type: CGEventType, event: CGEvent, refcon: UnsafeMutableRawPointer?) -> Unmanaged<CGEvent>? {
    if [.keyDown , .keyUp].contains(type) {
        let keyCode = event.getIntegerValueField(.keyboardEventKeycode) //CGKeyCode
        // The display-brightness keys of recent Apple keyboards arrive as plain key codes 144 (up) and 145 (down),
        // not as NX_SYSDEFINED aux buttons like volume (owner's live try, 2026-11-13: the brightness moved and no
        // brightness key ever reached Notchy). Reported as the media key they are, and held back like one.
        if let bt = BRIGHTNESS_KEYCODES[keyCode] {
            _ = haltPropogation(isMouse: false, isDown: type == .keyDown, keyCode: MEDIA_KEY_BASE + bt, location: (0, 0))
            if hudTypes.contains(bt) { return nil }
            return Unmanaged.passUnretained(event)
        }
        if haltPropogation(
             isMouse: false,
             isDown: type == .keyDown,
             keyCode: keyCode,
             location: (0, 0)
           ) {
            return nil
        }

    } else if [.flagsChanged].contains(type) {
        //keycode is still available
        let keyCode = event.getIntegerValueField(.keyboardEventKeycode)
        let downState = getModifierDownState(event: event, keyCode: keyCode);
        if haltPropogation(
             isMouse: false,
             isDown: downState,
             keyCode: keyCode,
             location: (0, 0)
           ) {
            return nil
        }

    } else if [
                .leftMouseDown,
                .leftMouseUp,
                .rightMouseDown,
                .rightMouseUp,
                .otherMouseDown,
                .otherMouseUp,
              ].contains(type) {
        let isDown = [
          .leftMouseDown,
          .rightMouseDown,
          .otherMouseDown,
        ].contains(type)
        let keyCode = event.getIntegerValueField(.mouseEventButtonNumber)
        if haltPropogation(
             isMouse: true,
             isDown: isDown,
             keyCode: keyCode,
             location: (event.location.x, event.location.y)
           ) {
            return nil
        }

    } else if type.rawValue == SYSTEM_DEFINED_TYPE {
        // NX_SYSDEFINED, subtype 8 (NX_SUBTYPE_AUX_CONTROL_BUTTONS): data1 is keyType << 16 | state << 8 | repeat.
        // State 0xA is down, 0xB up. Reported so a rebind can SAY what arrived; never halted (the volume still
        // changes), so the answer from the main process is ignored.
        if let ns = NSEvent(cgEvent: event), ns.subtype.rawValue == 8 {
            let data1 = ns.data1
            let keyType = Int64((data1 & 0xFFFF0000) >> 16)
            let state = (data1 & 0xFF00) >> 8
            if state == 0xA || state == 0xB {
                _ = haltPropogation(
                     isMouse: false,
                     isDown: state == 0xA,
                     keyCode: MEDIA_KEY_BASE + keyType,
                     location: (0, 0)
                   )
                // Notchy's HUD is on for this key (header, 2026-11-12): reported above, dropped here, down and up alike.
                if hudTypes.contains(keyType) { return nil }
            }
        }

    } else if (type == CGEventType.tapDisabledByTimeout || type == CGEventType.tapDisabledByUserInput) {
        // macOS switched the tap off. Upstream only logged it, which left a live helper that hears nothing, and
        // isListenerRunning() still true, so no notice ever showed. Turn it straight back on.
        if (type == CGEventType.tapDisabledByTimeout) { logErr("Timeout error raised on key listener"); }
        CGEvent.tapEnable(tap: helperTap, enable: true)
        logErr("TAP_BACK,\(type == CGEventType.tapDisabledByTimeout ? "timeout" : "input")")
        return nil
    }
    return Unmanaged.passUnretained(event)
}

// ── SECURE INPUT ───────────────────────────────────────────────────────────
// Everything below runs on the main thread, as the tap callback does, so stdout lines never interleave.

/** What the main process wants heard while Secure Input is on (hotkeys.ts syncCarbon). */
var carbonWanted: [UInt32] = []
var carbonRefs: [UInt32: EventHotKeyRef] = [:]
var carbonFailed: [UInt32] = []
var secureOn = false
var secureNamedPid: Int32 = -1
var tapOffTicks = 0
/** The tap, for the functions above its creation (a top-level `guard let` is not visible to them). */
var helperTap: CFMachPort!

/** Registered only while Secure Input is on: outside it the tap hears everything, with today's behaviour untouched. */
func syncCarbon() {
    let want = secureOn ? Set(carbonWanted) : Set<UInt32>()
    for (code, ref) in carbonRefs where !want.contains(code) {
        UnregisterEventHotKey(ref)
        carbonRefs[code] = nil
    }
    var failed: [UInt32] = []
    for code in want where carbonRefs[code] == nil {
        var ref: EventHotKeyRef?
        // Modifiers 0: the bare key, as the tap would match it. 0x59415050 is "YAPP".
        let status = RegisterEventHotKey(code, 0, EventHotKeyID(signature: 0x59415050, id: code), GetApplicationEventTarget(), 0, &ref)
        if status == noErr, let ref = ref { carbonRefs[code] = ref } else { failed.append(code) }
    }
    failed.sort()
    if failed != carbonFailed {
        carbonFailed = failed
        logErr("CARBON_FAILED,\(failed.map(String.init).joined(separator: ","))")
    }
}

/** The name macOS gives for Secure Input. It is the app in FRONT when the holder is a background process (measured), so main says "macOS names", never "held by". */
func secureNamed() -> (pid: Int32, name: String) {
    let session = CGSessionCopyCurrentDictionary() as? [String: Any]
    guard let pid = (session?["kCGSSessionSecureInputPID"] as? NSNumber)?.int32Value else { return (-1, "") }
    let name = NSRunningApplication(processIdentifier: pid)?.localizedName ?? ""
    return (pid, name.replacingOccurrences(of: "[,\\r\\n]", with: " ", options: .regularExpression))
}

/** Twice a second: is the tap still on, and has Secure Input changed? */
func helperTick() {
    if !CGEvent.tapIsEnabled(tap: helperTap) {
        CGEvent.tapEnable(tap: helperTap, enable: true)
        if CGEvent.tapIsEnabled(tap: helperTap) {
            tapOffTicks = 0
            logErr("TAP_BACK,off")
        } else {
            tapOffTicks += 1
            // Deaf for 3s and refusing to come back. Exit so listener-gate.ts restarts it, and a refused restart reaches
            // the "can't hear your key" notice. Words kept off "event tap": isTapRefusal would read this as a stale grant.
            if tapOffTicks >= 6 { logErr("Key listening stayed off, restarting the helper"); exit(3) }
        }
    } else {
        tapOffTicks = 0
    }

    let on = IsSecureEventInputEnabled()
    if on != secureOn {
        secureOn = on
        // -2, never a value secureNamed() returns: with no PID reported it gives -1, and "on" would go unannounced (review, 2026-11-04).
        secureNamedPid = -2
        if !on { logErr("SECURE_INPUT,0") }
        syncCarbon()
    }
    if on {
        let named = secureNamed()
        if named.pid != secureNamedPid {
            secureNamedPid = named.pid
            logErr("SECURE_INPUT,1,\(named.name)")
        }
    }
}

func installCarbonHandler() {
    var kinds = [
        EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed)),
        EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyReleased)),
    ]
    InstallEventHandler(GetApplicationEventTarget(), { _, event, _ in
        var id = EventHotKeyID()
        GetEventParameter(event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID), nil, MemoryLayout<EventHotKeyID>.size, nil, &id)
        let isDown = GetEventKind(event) == UInt32(kEventHotKeyPressed)
        print("KEYBOARD,\(isDown ? "DOWN" : "UP"),\(id.id),0,0,0")
        fflush(stdout)
        return noErr
    }, kinds.count, &kinds, nil, nil)
}

//Define an event mask to quickly narrow down to the events we desire to capture
let keyEventMask =
  (1 << CGEventType.flagsChanged.rawValue)
  | (1 << CGEventType.keyDown.rawValue)
  | (1 << CGEventType.keyUp.rawValue)

let mouseEventMask =
  (1 << CGEventType.leftMouseDown.rawValue)
  | (1 << CGEventType.leftMouseUp.rawValue)
  | (1 << CGEventType.rightMouseDown.rawValue)
  | (1 << CGEventType.rightMouseUp.rawValue)
  | (1 << CGEventType.otherMouseDown.rawValue)
  | (1 << CGEventType.otherMouseUp.rawValue)

// NX_SYSDEFINED (14) has no CGEventType case. Media keys arrive as these.
let SYSTEM_DEFINED_TYPE: UInt32 = 14
let MEDIA_KEY_BASE: Int64 = 0x10000
/** The only key types "HUD,…" may name: volume up/down, brightness up/down, mute. Play, next, keyboard light stay Apple's. */
let HUD_ALLOWED: Set<Int64> = [0, 1, 2, 3, 7]
/**
 * Media keys that arrive as plain key codes instead of NX aux buttons → their NX key type. kVK 144/145 are the
 * display-brightness keys of recent Apple keyboards; kVK_VolumeUp/Down/Mute (72/73/74) are what many Bluetooth
 * keyboards send (owner, 2026-11-13: "it doesn't register my mute button on my Bluetooth keyboard, yet it does on my
 * actual Mac").
 */
let BRIGHTNESS_KEYCODES: [Int64: Int64] = [144: 2, 145: 3, 72: 0, 73: 1, 74: 7]
/** What Notchy's HUD holds back right now. Read and written on the main thread only (the tap callback runs there). */
var hudTypes: Set<Int64> = []

let eventMask =
  keyEventMask
  | mouseEventMask
  | (1 << SYSTEM_DEFINED_TYPE)


//Create the event tap using [CGEvent.tapCreate](https://developer.apple.com/documentation/coregraphics/cgevent/1454426-tapcreate)
guard let eventTap = CGEvent.tapCreate(
        tap: .cgSessionEventTap,
        place: .headInsertEventTap,
        options: .defaultTap,
        eventsOfInterest: CGEventMask(eventMask),
        callback: myCGEventTapCallback,
        userInfo: nil
      ) else {
    logErr("Failed to create event tap. This may be because the application this is embedded within hasn't received permission. Please go to System Preferences > Security > Accesibility to add this application to the trusted applications.")
    exit(1)
}
helperTap = eventTap


//Launch threads for timeout system
let inputThread = DispatchQueue(label: "Input thread")
inputThread.async {
  checkInputLoop()
}
let timeoutThread = DispatchQueue(label: "Timeout thread")
timeoutThread.async {
  timeoutLoop()
}

//Enable tab and run event loop.
let runLoopSource = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, eventTap, 0)
CFRunLoopAddSource(CFRunLoopGetCurrent(), runLoopSource, .commonModes)
CGEvent.tapEnable(tap: eventTap, enable: true)

installCarbonHandler()
helperTick()
let tickTimer = Timer(timeInterval: 0.5, repeats: true) { _ in helperTick() }
tickTimer.tolerance = 0.1
RunLoop.main.add(tickTimer, forMode: .common)

// NSApplication rather than CFRunLoopRun: Carbon hot keys need its event loop. .prohibited: no Dock icon, no menu bar,
// never the active app. Held out of App Nap, which an NSApplication would otherwise be open to, and a napped tap
// answers late and gets disabled by macOS.
let keepAwake = ProcessInfo.processInfo.beginActivity(options: [.userInitiatedAllowingIdleSystemSleep, .latencyCritical], reason: "Hearing the dictation key")
let application = NSApplication.shared
application.setActivationPolicy(.prohibited)
application.run() //Note: This is a blocking call
