// NotchyKit — Notchy's native helper (2026-11-12). Spec: docs/superpowers/specs/2026-11-11-notchy-design.md §3A.
//
// One process, spawned and supervised by src/main/notchy/kit.ts. It prints one JSON object per line on stdout, each
// in the shape of a NotchyEvent (src/shared/notchy-events.ts, which reads every line and drops anything it cannot
// read whole), and takes one JSON command per line on stdin. stdin closing (Notchy gone) exits.
//
// DUMB ON PURPOSE. It reports raw readings and obeys commands; every decision — which calendar event is "next", what
// its call link is, which AirPods picture a product id gets, what the volume keys do — is TypeScript in
// src/shared/notchy-*.ts, where it is tested on real inputs. The one exception is "send only on change", which saves
// a line per duplicate notification.
//
// EVENTS, NEVER A POLLING TIMER (the #1 complaint about NotchNook/Atoll is idle battery drain):
//   battery      IOPSNotificationCreateRunLoopSource; Low Power from NSProcessInfoPowerStateDidChange
//   accessories  IOPSAccNotificationCreateRunLoopSource (private, dlsym). AirPods battery — left, right, case or one
//                for Max — is in macOS's own accessory power-source list (`pmset -g accps` reads the same list):
//                measured on the owner's Mac 2026-11-12 with AirPods Max connected ("Current Capacity" = 46, "Part
//                Identifier" = Single, "Product ID" = 8202). So NO IOBluetooth and NO Bluetooth prompt: IOBluetooth
//                needs the Bluetooth permission since macOS 11, and IORegistry held no AirPods battery on macOS 26.
//   volume       CoreAudio listeners on the default output (its volume, mute) and on which device is the default
//   brightness   DisplayServicesRegisterForBrightnessChangeNotifications (private, dlsym), built-in display only;
//                CGDisplayRegisterReconfigurationCallback for the lid opening and closing
//   calendar     EKEventStoreChanged, plus ONE one-shot timer at the next boundary main asks for (an event's
//                30-minutes-before, its start, its end). Main picks the meeting; this sends the next 24 hours raw.
//   player       Music's and Spotify's own distributed notifications — the fallback when MediaRemote is closed off.
//                The MediaRemote route itself (mediaremote-adapter through /usr/bin/perl) is spawned by main.
//   wake         NSWorkspace didWake re-reads everything once.
//
// NOTHING LEAVES THE MAC and nothing is written to disk. Calendar text goes to main over the pipe and is drawn on the
// notch; main never logs it (notchy-events.ts describeForLog).

import Foundation
import AppKit
import CoreAudio
import CoreGraphics
import EventKit
import IOKit.ps

let PROTOCOL = 1

// ── OUTPUT ─────────────────────────────────────────────────────────────────
// Every emit runs on the main thread (sources are scheduled on the main run loop; stdin hops to main), so lines
// never interleave.

var lastSent: [String: String] = [:]

func emit(_ obj: [String: Any], dedupeKey: String? = nil) {
    guard JSONSerialization.isValidJSONObject(obj),
          let data = try? JSONSerialization.data(withJSONObject: obj, options: [.sortedKeys]),
          let line = String(data: data, encoding: .utf8) else { return }
    if let key = dedupeKey {
        if lastSent[key] == line { return }
        lastSent[key] = line
    }
    FileHandle.standardOutput.write((line + "\n").data(using: .utf8)!)
}

func logErr(_ s: String) {
    FileHandle.standardError.write((s + "\n").data(using: .utf8)!)
}

var unavailable: [String: String] = [:]

// ── BATTERY ────────────────────────────────────────────────────────────────

func readBattery() {
    guard let blob = IOPSCopyPowerSourcesInfo()?.takeRetainedValue(),
          let list = IOPSCopyPowerSourcesList(blob)?.takeRetainedValue() as? [CFTypeRef] else { return }
    var battery: [String: Any]? = nil
    for ps in list {
        guard let d = IOPSGetPowerSourceDescription(blob, ps)?.takeUnretainedValue() as? [String: Any] else { continue }
        if (d[kIOPSTypeKey] as? String) == kIOPSInternalBatteryType { battery = d; break }
    }
    let lowPower: Bool
    if #available(macOS 12.0, *) { lowPower = ProcessInfo.processInfo.isLowPowerModeEnabled } else { lowPower = false }
    guard let d = battery else {
        emit(["type": "battery", "present": false, "percent": 0, "charging": false, "pluggedIn": true, "full": false,
              "lowPower": lowPower, "minutesToFull": NSNull(), "minutesToEmpty": NSNull()], dedupeKey: "battery")
        return
    }
    let cur = (d[kIOPSCurrentCapacityKey] as? Int) ?? 0
    let max = (d[kIOPSMaxCapacityKey] as? Int) ?? 100
    let percent = max > 0 ? Int((Double(cur) / Double(max) * 100).rounded()) : cur
    let pluggedIn = (d[kIOPSPowerSourceStateKey] as? String) == kIOPSACPowerValue
    let charging = (d[kIOPSIsChargingKey] as? Bool) ?? false
    let charged = (d[kIOPSIsChargedKey] as? Bool) ?? false
    // -1 is "still calculating"; 0 while charged. Both are sent as null/0 and main reads them so.
    func mins(_ k: String) -> Any { if let m = d[k] as? Int, m >= 0 { return m }; return NSNull() }
    emit(["type": "battery", "present": (d[kIOPSIsPresentKey] as? Bool) ?? true, "percent": percent,
          "charging": charging, "pluggedIn": pluggedIn, "full": charged || (pluggedIn && percent >= 100),
          "lowPower": lowPower, "minutesToFull": charging ? mins(kIOPSTimeToFullChargeKey) : NSNull(),
          "minutesToEmpty": pluggedIn ? NSNull() : mins(kIOPSTimeToEmptyKey)], dedupeKey: "battery")
}

// ── ACCESSORIES (AirPods) ──────────────────────────────────────────────────
// Raw: every Apple headphone part macOS lists, grouped by "Group Identifier". Main turns a group into an AirPods
// event (notchy-airpods.ts): model from the product id, left/right/case/single from "Part Identifier".

let iokit = dlopen("/System/Library/Frameworks/IOKit.framework/IOKit", RTLD_NOW)
typealias PSByType = @convention(c) (Int32) -> Unmanaged<CFTypeRef>?
typealias PSAccNotify = @convention(c) (IOPowerSourceCallbackType, UnsafeMutableRawPointer?) -> Unmanaged<CFRunLoopSource>?
/** kIOPSSourceForAccessories in IOPSKeysPrivate.h. */
let IOPS_SOURCE_FOR_ACCESSORIES: Int32 = 4

func readAccessories() {
    guard let sym = dlsym(iokit, "IOPSCopyPowerSourcesByType") else { return }
    let byType = unsafeBitCast(sym, to: PSByType.self)
    var parts: [[String: Any]] = []
    if let blob = byType(IOPS_SOURCE_FOR_ACCESSORIES)?.takeRetainedValue(),
       let list = IOPSCopyPowerSourcesList(blob)?.takeRetainedValue() as? [CFTypeRef] {
        for ps in list {
            guard let d = IOPSGetPowerSourceDescription(blob, ps)?.takeUnretainedValue() as? [String: Any] else { continue }
            // Apple's vendor id (76) and something worn: AirPods and Beats. A mouse or keyboard is never sent.
            let vendor = (d["Vendor ID"] as? Int) ?? 0
            let category = (d["Accessory Category"] as? String) ?? ""
            guard vendor == 76, ["Headset", "Headphone", "Headphones"].contains(category) else { continue }
            guard (d[kIOPSIsPresentKey] as? Bool) ?? true else { continue }
            let group = (d["Group Identifier"] as? String) ?? (d["Accessory Identifier"] as? String) ?? ""
            guard !group.isEmpty else { continue }
            parts.append([
                "group": group,
                "part": (d["Part Identifier"] as? String) ?? "Single",
                "name": (d[kIOPSNameKey] as? String) ?? "",
                "productId": (d["Product ID"] as? Int) ?? 0,
                "percent": (d[kIOPSCurrentCapacityKey] as? Int) ?? -1,
                "charging": (d[kIOPSIsChargingKey] as? Bool) ?? false,
            ])
        }
    }
    parts.sort { ($0["group"] as! String, $0["part"] as! String) < ($1["group"] as! String, $1["part"] as! String) }
    emit(["type": "accessories", "parts": parts], dedupeKey: "accessories")
}

func startPowerSources() {
    let cb: IOPowerSourceCallbackType = { _ in DispatchQueue.main.async { readBattery(); readAccessories() } }
    if let src = IOPSNotificationCreateRunLoopSource(cb, nil)?.takeRetainedValue() {
        CFRunLoopAddSource(CFRunLoopGetMain(), src, .defaultMode)
    } else { unavailable["battery"] = "no power-source notifications" }
    if let sym = dlsym(iokit, "IOPSAccNotificationCreateRunLoopSource"),
       let src = unsafeBitCast(sym, to: PSAccNotify.self)(cb, nil)?.takeRetainedValue() {
        CFRunLoopAddSource(CFRunLoopGetMain(), src, .defaultMode)
    } else { unavailable["airpods"] = "no accessory notifications" }
    NotificationCenter.default.addObserver(forName: Notification.Name("NSProcessInfoPowerStateDidChangeNotification"), object: nil, queue: .main) { _ in readBattery() }
}

// ── VOLUME ─────────────────────────────────────────────────────────────────

var outputDevice: AudioObjectID = 0

func addr(_ sel: AudioObjectPropertySelector, _ scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal,
          _ el: AudioObjectPropertyElement = kAudioObjectPropertyElementMain) -> AudioObjectPropertyAddress {
    AudioObjectPropertyAddress(mSelector: sel, mScope: scope, mElement: el)
}

func defaultOutput() -> AudioObjectID {
    var a = addr(kAudioHardwarePropertyDefaultOutputDevice)
    var id: AudioObjectID = 0
    var size = UInt32(MemoryLayout<AudioObjectID>.size)
    return AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &a, 0, nil, &size, &id) == noErr ? id : 0
}

/** The elements that carry the volume: the main one when the device has it, else channels 1 and 2 (most USB DACs). */
func volumeElements(_ dev: AudioObjectID) -> [AudioObjectPropertyElement] {
    var main = addr(kAudioDevicePropertyVolumeScalar, kAudioDevicePropertyScopeOutput, kAudioObjectPropertyElementMain)
    if AudioObjectHasProperty(dev, &main) { return [kAudioObjectPropertyElementMain] }
    return [1, 2].filter { el in
        var a = addr(kAudioDevicePropertyVolumeScalar, kAudioDevicePropertyScopeOutput, el)
        return AudioObjectHasProperty(dev, &a)
    }
}

func readFloat(_ dev: AudioObjectID, _ sel: AudioObjectPropertySelector, _ el: AudioObjectPropertyElement) -> Float? {
    var a = addr(sel, kAudioDevicePropertyScopeOutput, el)
    var v: Float32 = 0
    var size = UInt32(MemoryLayout<Float32>.size)
    return AudioObjectGetPropertyData(dev, &a, 0, nil, &size, &v) == noErr ? v : nil
}

func readMuted(_ dev: AudioObjectID) -> Bool {
    var a = addr(kAudioDevicePropertyMute, kAudioDevicePropertyScopeOutput)
    var v: UInt32 = 0
    var size = UInt32(MemoryLayout<UInt32>.size)
    return AudioObjectGetPropertyData(dev, &a, 0, nil, &size, &v) == noErr && v != 0
}

func deviceName(_ dev: AudioObjectID) -> String {
    var a = addr(kAudioObjectPropertyName)
    var name: Unmanaged<CFString>?
    var size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
    guard AudioObjectGetPropertyData(dev, &a, 0, nil, &size, &name) == noErr, let n = name else { return "" }
    return n.takeRetainedValue() as String
}

func transport(_ dev: AudioObjectID) -> String {
    var a = addr(kAudioDevicePropertyTransportType)
    var t: UInt32 = 0
    var size = UInt32(MemoryLayout<UInt32>.size)
    guard AudioObjectGetPropertyData(dev, &a, 0, nil, &size, &t) == noErr else { return "other" }
    switch t {
    case kAudioDeviceTransportTypeBuiltIn: return "builtin"
    case kAudioDeviceTransportTypeBluetooth, kAudioDeviceTransportTypeBluetoothLE: return "bluetooth"
    case kAudioDeviceTransportTypeUSB: return "usb"
    case kAudioDeviceTransportTypeHDMI: return "hdmi"
    case kAudioDeviceTransportTypeDisplayPort: return "displayport"
    case kAudioDeviceTransportTypeAirPlay: return "airplay"
    case kAudioDeviceTransportTypeVirtual, kAudioDeviceTransportTypeAggregate: return "virtual"
    default: return "other"
    }
}

func readVolume() {
    let dev = outputDevice
    guard dev != 0 else { return }
    let els = volumeElements(dev)
    let levels = els.compactMap { readFloat(dev, kAudioDevicePropertyVolumeScalar, $0) }
    let level = levels.isEmpty ? 1 : levels.reduce(0, +) / Float(levels.count)
    var settable = DarwinBoolean(false)
    if let el = els.first {
        var a = addr(kAudioDevicePropertyVolumeScalar, kAudioDevicePropertyScopeOutput, el)
        _ = AudioObjectIsPropertySettable(dev, &a, &settable)
    }
    emit(["type": "volume", "level": Double(level), "muted": readMuted(dev), "device": deviceName(dev),
          "transport": transport(dev), "settable": settable.boolValue], dedupeKey: "volume")
}

let volumeListener: AudioObjectPropertyListenerBlock = { _, _ in DispatchQueue.main.async { readVolume() } }
var listenedDevice: AudioObjectID = 0
var listenedElements: [AudioObjectPropertyElement] = []

func attachOutput() {
    let dev = defaultOutput()
    if listenedDevice != 0 {
        for el in listenedElements {
            var a = addr(kAudioDevicePropertyVolumeScalar, kAudioDevicePropertyScopeOutput, el)
            AudioObjectRemovePropertyListenerBlock(listenedDevice, &a, DispatchQueue.main, volumeListener)
        }
        var m = addr(kAudioDevicePropertyMute, kAudioDevicePropertyScopeOutput)
        AudioObjectRemovePropertyListenerBlock(listenedDevice, &m, DispatchQueue.main, volumeListener)
    }
    outputDevice = dev
    listenedDevice = dev
    listenedElements = dev == 0 ? [] : volumeElements(dev)
    if dev != 0 {
        for el in listenedElements {
            var a = addr(kAudioDevicePropertyVolumeScalar, kAudioDevicePropertyScopeOutput, el)
            AudioObjectAddPropertyListenerBlock(dev, &a, DispatchQueue.main, volumeListener)
        }
        var m = addr(kAudioDevicePropertyMute, kAudioDevicePropertyScopeOutput)
        AudioObjectAddPropertyListenerBlock(dev, &m, DispatchQueue.main, volumeListener)
    }
    readVolume()
}

func startVolume() {
    var a = addr(kAudioHardwarePropertyDefaultOutputDevice)
    AudioObjectAddPropertyListenerBlock(AudioObjectID(kAudioObjectSystemObject), &a, DispatchQueue.main) { _, _ in attachOutput() }
    attachOutput()
}

func setVolume(_ level: Float) {
    let dev = outputDevice
    guard dev != 0 else { return }
    let v = Swift.max(0, Swift.min(1, level))
    for el in volumeElements(dev) {
        var a = addr(kAudioDevicePropertyVolumeScalar, kAudioDevicePropertyScopeOutput, el)
        var f = Float32(v)
        AudioObjectSetPropertyData(dev, &a, 0, nil, UInt32(MemoryLayout<Float32>.size), &f)
    }
    // macOS unmutes when the volume goes up from a muted output; so do we.
    if v > 0 && readMuted(dev) { setMuted(false) }
}

func setMuted(_ muted: Bool) {
    let dev = outputDevice
    guard dev != 0 else { return }
    var a = addr(kAudioDevicePropertyMute, kAudioDevicePropertyScopeOutput)
    guard AudioObjectHasProperty(dev, &a) else { return }
    var v: UInt32 = muted ? 1 : 0
    AudioObjectSetPropertyData(dev, &a, 0, nil, UInt32(MemoryLayout<UInt32>.size), &v)
}

// ── BRIGHTNESS ─────────────────────────────────────────────────────────────
// Built-in display only. On an external display Apple's own HUD shows, as the spec asks.

let displayServices = dlopen("/System/Library/PrivateFrameworks/DisplayServices.framework/DisplayServices", RTLD_NOW)
typealias DSGet = @convention(c) (CGDirectDisplayID, UnsafeMutablePointer<Float>) -> Int32
typealias DSSet = @convention(c) (CGDirectDisplayID, Float) -> Int32
typealias DSRegister = @convention(c) (CGDirectDisplayID, UnsafeRawPointer?, CFNotificationCallback) -> Int32
typealias DSUnregister = @convention(c) (CGDirectDisplayID, UnsafeRawPointer?) -> Int32
let dsGet = dlsym(displayServices, "DisplayServicesGetBrightness").map { unsafeBitCast($0, to: DSGet.self) }
let dsSet = dlsym(displayServices, "DisplayServicesSetBrightness").map { unsafeBitCast($0, to: DSSet.self) }
let dsRegister = dlsym(displayServices, "DisplayServicesRegisterForBrightnessChangeNotifications").map { unsafeBitCast($0, to: DSRegister.self) }
let dsUnregister = dlsym(displayServices, "DisplayServicesUnregisterForBrightnessChangeNotifications").map { unsafeBitCast($0, to: DSUnregister.self) }
var builtinDisplay: CGDirectDisplayID = 0
/** The observer token handed to DisplayServices; any stable address. */
var brightnessObserver = 0

func findBuiltin() -> CGDirectDisplayID {
    var n: UInt32 = 0
    var ids = [CGDirectDisplayID](repeating: 0, count: 16)
    guard CGGetOnlineDisplayList(16, &ids, &n) == .success else { return 0 }
    return ids.prefix(Int(n)).first { CGDisplayIsBuiltin($0) != 0 } ?? 0
}

func readBrightness() {
    guard builtinDisplay != 0, let get = dsGet else {
        emit(["type": "brightness", "available": false, "level": 0], dedupeKey: "brightness")
        return
    }
    var b: Float = 0
    let ok = get(builtinDisplay, &b) == 0
    // Rounded to 1/1000: DisplayServices reports tiny drifts that are not a change anyone made.
    emit(["type": "brightness", "available": ok, "level": ok ? (Double(b) * 1000).rounded() / 1000 : 0], dedupeKey: "brightness")
}

func attachBrightness() {
    let found = findBuiltin()
    if found == builtinDisplay { readBrightness(); return }
    withUnsafePointer(to: &brightnessObserver) { obs in
        if builtinDisplay != 0 { _ = dsUnregister?(builtinDisplay, UnsafeRawPointer(obs)) }
        builtinDisplay = found
        if found != 0 {
            _ = dsRegister?(found, UnsafeRawPointer(obs)) { _, _, _, _, _ in DispatchQueue.main.async { readBrightness() } }
        }
    }
    readBrightness()
}

func startBrightness() {
    if dsGet == nil || dsSet == nil { unavailable["brightness"] = "DisplayServices missing" }
    if dsRegister == nil { unavailable["brightness-changes"] = "no change notifications" }
    CGDisplayRegisterReconfigurationCallback({ _, flags, _ in
        if flags.contains(.beginConfigurationFlag) { return }
        DispatchQueue.main.async { attachBrightness() }
    }, nil)
    attachBrightness()
}

func setBrightness(_ level: Float) {
    guard builtinDisplay != 0, let set = dsSet else { return }
    _ = set(builtinDisplay, Swift.max(0, Swift.min(1, level)))
    // Some Macs send no change notification for our own set; read it back so the HUD always hears the result.
    readBrightness()
}

// ── CALENDAR ───────────────────────────────────────────────────────────────
// Never asks on its own: macOS's prompt shows only after main sends requestCalendar (the user turned meetings on).

let store = EKEventStore()
var calendarTimer: Timer? = nil
/** Main's next boundary (ms since 1970), from the last `wakeAt` command. */
var calendarWake: Double = 0

func calendarAccess() -> String {
    let s = EKEventStore.authorizationStatus(for: .event)
    if #available(macOS 14.0, *) {
        switch s {
        case .fullAccess: return "granted"
        case .writeOnly: return "write-only"
        case .denied: return "denied"
        case .restricted: return "restricted"
        case .notDetermined: return "not-asked"
        @unknown default: return "denied"
        }
    }
    switch s.rawValue {
    case 3: return "granted" // .authorized before macOS 14
    case 2: return "denied"
    case 1: return "restricted"
    default: return "not-asked"
    }
}

func hexColor(_ c: CGColor?) -> Any {
    guard let c = c, let rgb = NSColor(cgColor: c)?.usingColorSpace(.sRGB) else { return NSNull() }
    return String(format: "#%02x%02x%02x", Int(rgb.redComponent * 255), Int(rgb.greenComponent * 255), Int(rgb.blueComponent * 255))
}

/** The next 24 hours of events, raw. Main (notchy-meeting.ts) picks the meeting and finds its link. */
func readCalendar() {
    let access = calendarAccess()
    emit(["type": "calendarAccess", "access": access], dedupeKey: "calendarAccess")
    // Off: the access status only (Settings shows it), never an event.
    guard calendarOn else { return }
    guard access == "granted" else {
        emit(["type": "calendar", "events": []], dedupeKey: "calendar")
        return
    }
    let now = Date()
    // From an hour ago, so a meeting under way is still seen.
    let pred = store.predicateForEvents(withStart: now.addingTimeInterval(-3600), end: now.addingTimeInterval(24 * 3600), calendars: nil)
    let events = store.events(matching: pred).prefix(60).map { e -> [String: Any] in
        let me = e.attendees?.first { $0.isCurrentUser }
        return [
            "id": (e.eventIdentifier ?? "") + "@" + String(Int(e.startDate.timeIntervalSince1970)),
            "title": String((e.title ?? "").prefix(300)),
            "start": e.startDate.timeIntervalSince1970 * 1000,
            "end": e.endDate.timeIntervalSince1970 * 1000,
            "allDay": e.isAllDay,
            "declined": me?.participantStatus == .declined,
            "canceled": e.status == .canceled,
            "url": e.url?.absoluteString ?? "",
            "location": String((e.location ?? "").prefix(1000)),
            // Notes hold the call link for most Google and Teams invites. Capped: a link is near the top.
            "notes": String((e.notes ?? "").prefix(8000)),
            "color": hexColor(e.calendar?.cgColor),
            // The other people invited (owner, 2026-11-13: "Guests from calendar" for "tell them I'm 5 minutes late").
            // Read here, on the Mac; they leave it only when he presses Send on the draft. Not the user himself.
            "guests": (e.attendees ?? []).filter { !$0.isCurrentUser }.prefix(30).map { p -> [String: String] in
                let mail = p.url.absoluteString.hasPrefix("mailto:") ? String(p.url.absoluteString.dropFirst(7)) : ""
                return ["name": String((p.name ?? "").prefix(120)), "email": String(mail.removingPercentEncoding?.prefix(254) ?? "")]
            },
        ]
    }
    emit(["type": "calendar", "events": Array(events)], dedupeKey: "calendar")
}

/** One timer, at the moment main said the meeting card may change. Replaced by every `wakeAt`; never repeating. */
func scheduleCalendarWake(_ atMs: Double) {
    calendarTimer?.invalidate()
    calendarTimer = nil
    calendarWake = atMs
    let delay = atMs / 1000 - Date().timeIntervalSince1970
    guard atMs > 0, delay < 2 * 24 * 3600 else { return }
    let t = Timer(timeInterval: Swift.max(0.5, delay), repeats: false) { _ in readCalendar() }
    t.tolerance = 1
    RunLoop.main.add(t, forMode: .common)
    calendarTimer = t
}

// The calendar is read only while main says so: Settings → Notchy → "Next meeting" on (security review of
// notchy-integration 05755a58, 2026-11-12 — it used to start at launch whenever access was granted, which is more than
// /privacy says). A new helper starts with it off; main sends startCalendar on each start when the switch is on.
var calendarOn = false
var calendarObserver: NSObjectProtocol? = nil

func startCalendar() {
    calendarOn = true
    if calendarObserver == nil {
        calendarObserver = NotificationCenter.default.addObserver(forName: .EKEventStoreChanged, object: store, queue: .main) { _ in readCalendar() }
    }
    readCalendar()
}

func stopCalendar() {
    calendarOn = false
    if let o = calendarObserver { NotificationCenter.default.removeObserver(o) }
    calendarObserver = nil
    calendarTimer?.invalidate()
    calendarTimer = nil
    lastSent.removeValue(forKey: "calendar")
    emit(["type": "calendar", "events": []], dedupeKey: "calendar")
}

func requestCalendar() {
    let done: (Bool, Error?) -> Void = { _, _ in DispatchQueue.main.async { store.reset(); readCalendar() } }
    if #available(macOS 14.0, *) { store.requestFullAccessToEvents(completion: done) }
    else { store.requestAccess(to: .event, completion: done) }
}

// ── PLAYER (the fallback) ──────────────────────────────────────────────────
// Music and Spotify post their own track changes as distributed notifications: no Automation prompt, no polling.
// Main uses these only when the MediaRemote route fails its test (notchy-nowplaying.ts).

func startPlayers() {
    let dnc = DistributedNotificationCenter.default()
    for (name, bundle) in [("com.apple.Music.playerInfo", "com.apple.Music"), ("com.spotify.client.PlaybackStateChanged", "com.spotify.client")] {
        dnc.addObserver(forName: Notification.Name(name), object: nil, queue: .main) { n in
            let u = n.userInfo ?? [:]
            func s(_ k: String) -> String { (u[k] as? String) ?? "" }
            func d(_ k: String) -> Double { (u[k] as? NSNumber)?.doubleValue ?? 0 }
            // Music: "Total Time" in ms. Spotify: "Duration" in ms, "Playback Position" in seconds.
            let duration = bundle == "com.apple.Music" ? d("Total Time") / 1000 : d("Duration") / 1000
            emit(["type": "player", "bundleId": bundle, "state": s("Player State"), "title": s("Name"), "artist": s("Artist"),
                  "album": s("Album"), "duration": duration, "elapsed": d("Playback Position"),
                  // Spotify's own "spotify:track:…" (empty for Music): what Spotify's lyrics are asked for by (notchy-lyrics.md).
                  "trackId": s("Track ID"),
                  "at": Date().timeIntervalSince1970 * 1000])
        }
    }
}

// ── IMAGES ─────────────────────────────────────────────────────────────────
// Product pictures from the Mac's own catalogues, loaded only when main asks, from /System/Library/PrivateFrameworks
// only, downscaled, sent once (main caches by key). Never shipped with Notchy. Reference: docs/design/notchy/tools/extract.swift.

let IMAGE_MAX_SIDE = 240

/** One of macOS's own SF Symbols, drawn white at 64 pt (the compact pill's glyph). macOS 11+. */
func loadSymbol(key: String, name: String) {
    guard #available(macOS 11.0, *),
          let base = NSImage(systemSymbolName: name, accessibilityDescription: nil),
          let sized = base.withSymbolConfiguration(NSImage.SymbolConfiguration(pointSize: 64, weight: .regular)) else {
        emit(["type": "imageMissing", "key": key])
        return
    }
    let w = Int(sized.size.width.rounded(.up)) * 2, h = Int(sized.size.height.rounded(.up)) * 2
    guard w > 0, h > 0, let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: w, pixelsHigh: h, bitsPerSample: 8,
                                                      samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                                                      colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0) else { return }
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
    let rect = NSRect(x: 0, y: 0, width: w, height: h)
    sized.draw(in: rect)
    // The symbol is a template: fill what it drew with white.
    NSColor.white.set()
    rect.fill(using: .sourceAtop)
    NSGraphicsContext.restoreGraphicsState()
    guard let png = bitmap.representation(using: .png, properties: [:]) else { return }
    emit(["type": "image", "key": key, "png": png.base64EncodedString(), "width": w, "height": h])
}

func loadImage(key: String, framework: String, name: String) {
    if framework == "SFSymbol" { loadSymbol(key: key, name: name); return }
    guard framework.range(of: "^[A-Za-z0-9]+$", options: .regularExpression) != nil,
          let bundle = Bundle(path: "/System/Library/PrivateFrameworks/\(framework).framework"),
          let image = bundle.image(forResource: name) else {
        emit(["type": "imageMissing", "key": key])
        return
    }
    var best: NSImageRep? = nil
    for rep in image.representations where rep.pixelsWide > (best?.pixelsWide ?? 0) { best = rep }
    guard let rep = best, rep.pixelsWide > 0, rep.pixelsHigh > 0 else { emit(["type": "imageMissing", "key": key]); return }
    let scale = Swift.min(1, Double(IMAGE_MAX_SIDE) / Double(Swift.max(rep.pixelsWide, rep.pixelsHigh)))
    let w = Swift.max(1, Int((Double(rep.pixelsWide) * scale).rounded()))
    let h = Swift.max(1, Int((Double(rep.pixelsHigh) * scale).rounded()))
    guard let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: w, pixelsHigh: h, bitsPerSample: 8,
                                        samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                                        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0) else { return }
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
    NSGraphicsContext.current?.imageInterpolation = .high
    rep.draw(in: NSRect(x: 0, y: 0, width: w, height: h), from: .zero, operation: .copy, fraction: 1,
             respectFlipped: true, hints: nil)
    NSGraphicsContext.restoreGraphicsState()
    guard let png = bitmap.representation(using: .png, properties: [:]) else { return }
    emit(["type": "image", "key": key, "png": png.base64EncodedString(), "width": w, "height": h])
}

// ── PLAYER BUTTONS (2026-11-13) ────────────────────────────────────────────
// The music card's play/pause, next, previous, sent from this already-running process: MediaRemote's
// MRMediaRemoteSendCommand (dlopen; private). macOS 15.4 closed READING now-playing to ordinary processes; sending was
// left open (checked: the symbol is there on macOS 26.6; whether it acts is the hand test). Before, every press
// started perl and the adapter (~25 ms measured here). The answer says whether MediaRemote took it; on false main falls
// back to perl, then AppleScript (src/main/notchy/index.ts media).

let mediaRemote = dlopen("/System/Library/PrivateFrameworks/MediaRemote.framework/MediaRemote", RTLD_NOW)
typealias MRSendCommand = @convention(c) (UInt32, CFDictionary?) -> Bool
let mrSendCommand = dlsym(mediaRemote, "MRMediaRemoteSendCommand").map { unsafeBitCast($0, to: MRSendCommand.self) }
/** MRCommand numbers: 2 toggle play/pause, 4 next track, 5 previous track. */
let MEDIA_COMMANDS: [String: UInt32] = ["play-pause": 2, "next": 4, "previous": 5]

typealias MRSetElapsed = @convention(c) (Double) -> Void
let mrSetElapsed = dlsym(mediaRemote, "MRMediaRemoteSetElapsedTime").map { unsafeBitCast($0, to: MRSetElapsed.self) }

/** Seek (2026-11-13, owner: "you should be able to change the actual time of the song"). No answer from MediaRemote: ok
 *  only says the call exists; main checks the position actually moved and falls back if not. */
func seekMedia(_ seconds: Double, id: Int) {
    var ok = false
    if let set = mrSetElapsed, seconds.isFinite, seconds >= 0 { set(seconds); ok = true }
    emit(["type": "mediaSent", "id": id, "action": "seek", "ok": ok, "us": 0])
}

func sendMedia(_ action: String, id: Int) {
    let t0 = DispatchTime.now().uptimeNanoseconds
    var ok = false
    if let cmd = MEDIA_COMMANDS[action], let send = mrSendCommand { ok = send(cmd, nil) }
    let us = Int((DispatchTime.now().uptimeNanoseconds - t0) / 1000)
    emit(["type": "mediaSent", "id": id, "action": action, "ok": ok, "us": us])
}

// ── COMMANDS ───────────────────────────────────────────────────────────────

func readAll() {
    readBattery(); readAccessories(); readVolume(); readBrightness(); readCalendar()
}

func handle(_ line: String) {
    guard let data = line.data(using: .utf8),
          let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
          let cmd = obj["cmd"] as? String else { return }
    func num(_ k: String) -> Float? { (obj[k] as? NSNumber)?.floatValue }
    switch cmd {
    case "setVolume": if let v = num("level") { setVolume(v) }
    case "setMuted": if let m = obj["muted"] as? Bool { setMuted(m) }
    case "setBrightness": if let v = num("level") { setBrightness(v) }
    case "media": if let a = obj["action"] as? String { sendMedia(a, id: (obj["id"] as? NSNumber)?.intValue ?? 0) }
    case "seek": if let v = (obj["seconds"] as? NSNumber)?.doubleValue { seekMedia(v, id: (obj["id"] as? NSNumber)?.intValue ?? 0) }
    case "requestCalendar": requestCalendar()
    case "startCalendar": startCalendar()
    case "stopCalendar": stopCalendar()
    case "calendarWakeAt": scheduleCalendarWake((obj["at"] as? NSNumber)?.doubleValue ?? 0)
    case "loadImage":
        if let k = obj["key"] as? String, let f = obj["framework"] as? String, let n = obj["name"] as? String { loadImage(key: k, framework: f, name: n) }
    case "refresh":
        lastSent.removeAll()
        readAll()
    default: break
    }
}

let stdinThread = Thread {
    while let line = readLine(strippingNewline: true) {
        DispatchQueue.main.async { handle(line) }
    }
    exit(0) // stdin closed: Notchy has gone.
}

// ── START ──────────────────────────────────────────────────────────────────

startPowerSources()
startVolume()
startBrightness()
startPlayers()
NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main) { _ in
    lastSent.removeAll()
    readAll()
}
emit(["type": "hello", "protocol": PROTOCOL, "unavailable": unavailable])
readBattery()
readAccessories()
stdinThread.start()
// Not App Nap'd: a napped helper answers a volume key late. Idle sleep stays allowed.
let activity = ProcessInfo.processInfo.beginActivity(options: [.userInitiatedAllowingIdleSystemSleep], reason: "Notchy events")
RunLoop.main.run()
