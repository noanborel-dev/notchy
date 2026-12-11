// The notch must never activate Notchy when clicked (2026-10-19). Owner: "when the actual app window is open and you
// click on the notch it brings you the app window… it's really annoying." Measured with a bare Electron 29.4.6 app:
// a window with type 'panel', focusable: false (and every other combination of acceptFirstMouse, transparency and
// setVisibleOnAllWorkspaces) still ACTIVATES the app on a click, and activation raises Notchy's other windows —
// Electron 29's 'panel' is a plain NSWindow, so NSWindowStyleMaskNonactivatingPanel cannot be set (tried: refused).
// AppKit's -[NSWindow _setPreventsActivation:YES] stops it: the probe's click reached the page and the app in front
// stayed in front. It is a PRIVATE AppKit method, fine outside the Mac App Store; if a macOS release removes it,
// respondsToSelector: fails, this returns false, and index.ts's hand-back (the front app re-activated) still works.
// What else lives here: which app is in front (AirDrop from a Finder selection), macOS's own AirDrop sheet, an SF
// Symbol as a mask, a file's quarantine tag (AirDrop arrivals) and each screen's notch size. Nothing here reads text,
// the clipboard or the keyboard.
#import <AppKit/AppKit.h>
#import <objc/runtime.h>
#import <objc/message.h>
#include <node_api.h>

// preventActivation(handle: Buffer from BrowserWindow.getNativeWindowHandle()) -> boolean
static napi_value PreventActivation(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_value result;
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  void* data = nullptr;
  size_t len = 0;
  bool ok = false;
  if (argc == 1 && napi_get_buffer_info(env, argv[0], &data, &len) == napi_ok && len >= sizeof(void*)) {
    NSView* view = *reinterpret_cast<NSView* __unsafe_unretained*>(data);
    NSWindow* win = [view isKindOfClass:[NSView class]] ? view.window : nil;
    SEL sel = NSSelectorFromString(@"_setPreventsActivation:");
    if (win && [win respondsToSelector:sel]) {
      void (*send)(id, SEL, BOOL) = (void (*)(id, SEL, BOOL))[win methodForSelector:sel];
      send(win, sel, YES);
      ok = true;
    }
  }
  napi_get_boolean(env, ok, &result);
  return result;
}


// frontmostBundleId() -> string | null: the app in front, as NSWorkspace sees it.
static napi_value FrontmostBundleId(napi_env env, napi_callback_info info) {
  napi_value result;
  NSString* bid = [[[NSWorkspace sharedWorkspace] frontmostApplication] bundleIdentifier];
  if (bid) napi_create_string_utf8(env, bid.UTF8String, NAPI_AUTO_LENGTH, &result);
  else napi_get_null(env, &result);
  return result;
}

// ── NOTCHY: AIRDROP (2026-11-13, src/main/notchy/airdrop.ts) ─────────────────────────────────────────────────────
// Send: macOS's own AirDrop sheet (NSSharingService, "sendViaAirDrop") with the files the user dragged to the shelf.
// The people picker is macOS's: Apple gives no honest way to list nearby devices, so Notchy never draws a fake one.
// The outcome comes back once through the callback: 'sent', 'cancelled' or 'failed'. Runs on the main thread (every
// N-API call from Electron's main process does), as AppKit needs.
// Receive: the quarantine tag macOS puts on a file that arrived (xattr com.apple.quarantine,
// "flags;hex-time;agent;uuid"); AirDrop's agent is sharingd. Read-only; parsed in shared/notchy-airdrop.ts.
#include <sys/xattr.h>

@interface NotchyAirDropDelegate : NSObject <NSSharingServiceDelegate>
@property (nonatomic, assign) napi_threadsafe_function tsfn;
@end
static NSMutableSet *gAirDropDelegates;
static void AirDropCall(napi_env env, napi_value js, void *, void *data) {
  char *word = (char *)data;
  if (env && js) {
    napi_value arg, undefined;
    napi_create_string_utf8(env, word, NAPI_AUTO_LENGTH, &arg);
    napi_get_undefined(env, &undefined);
    napi_call_function(env, undefined, js, 1, &arg, nullptr);
  }
  free(word);
}
@implementation NotchyAirDropDelegate
- (void)finish:(const char *)word {
  if (!self.tsfn) return;
  napi_call_threadsafe_function(self.tsfn, strdup(word), napi_tsfn_nonblocking);
  napi_release_threadsafe_function(self.tsfn, napi_tsfn_release);
  self.tsfn = nullptr;
  [gAirDropDelegates removeObject:self];
}
- (void)sharingService:(NSSharingService *)s didShareItems:(NSArray *)items { [self finish:"sent"]; }
// 2026-11-15 (worktree-airdrop-real): the window grows out of the notch, not the middle of the screen — the rect is the
// top centre of the screen with the menu bar (where the notch is). AppKit only uses it for the open/close zoom.
- (NSRect)sharingService:(NSSharingService *)s sourceFrameOnScreenForShareItem:(id)item {
  NSScreen *main = NSScreen.screens.firstObject;
  if (!main) return NSZeroRect;
  NSRect f = main.frame;
  return NSMakeRect(NSMidX(f) - 20, NSMaxY(f) - 34, 40, 32);
}
- (void)sharingService:(NSSharingService *)s didFailToShareItems:(NSArray *)items error:(NSError *)error {
  [self finish:(error.code == NSUserCancelledError ? "cancelled" : "failed")];
}
@end

static napi_value AirDropSend(napi_env env, napi_callback_info info) {
  size_t argc = 2; napi_value argv[2]; napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  const char *answer = "unavailable";
  bool isArray = false;
  if (argc == 2 && napi_is_array(env, argv[0], &isArray) == napi_ok && isArray) {
    uint32_t n = 0; napi_get_array_length(env, argv[0], &n);
    NSMutableArray *urls = [NSMutableArray array];
    for (uint32_t i = 0; i < n && i < 50; i++) {
      napi_value v; char buf[4096]; size_t len = 0;
      if (napi_get_element(env, argv[0], i, &v) != napi_ok || napi_get_value_string_utf8(env, v, buf, sizeof(buf), &len) != napi_ok) continue;
      NSString *path = [NSString stringWithUTF8String:buf];
      BOOL dir = NO;
      if (path.length && [path hasPrefix:@"/"] && [[NSFileManager defaultManager] fileExistsAtPath:path isDirectory:&dir]) [urls addObject:[NSURL fileURLWithPath:path isDirectory:dir]];
    }
    NSSharingService *service = [NSSharingService sharingServiceNamed:NSSharingServiceNameSendViaAirDrop];
    if (urls.count == 0) answer = "no-files";
    else if (service && [service canPerformWithItems:urls]) {
      NotchyAirDropDelegate *d = [NotchyAirDropDelegate new];
      napi_value name; napi_create_string_utf8(env, "airdrop", NAPI_AUTO_LENGTH, &name);
      napi_threadsafe_function tsfn;
      if (napi_create_threadsafe_function(env, argv[1], nullptr, name, 0, 1, nullptr, nullptr, nullptr, AirDropCall, &tsfn) == napi_ok) {
        d.tsfn = tsfn;
        if (!gAirDropDelegates) gAirDropDelegates = [NSMutableSet set];
        [gAirDropDelegates addObject:d];
        service.delegate = d;
        [service performWithItems:urls];
        answer = "opened";
      }
    }
  }
  napi_value r; napi_create_string_utf8(env, answer, NAPI_AUTO_LENGTH, &r); return r;
}

// Apple's own symbol as a PNG mask (2026-11-15, owner: "the logo on our Home is not at all the real logo"). The AirDrop
// glyph is not served by NSImage(systemSymbolName:) on macOS 15/26 (it answers nil for "airdrop"); it lives in
// CoreGlyphsPrivate.bundle, which is read here as a fallback — a read-only system file, nothing is written. Drawn black on
// clear at `px` pixels square (aspect kept, centred); the renderer uses it as a CSS mask so any colour works.
// Returns base64 PNG, or null when neither source has the symbol (the renderer then draws its traced SVG).
static napi_value SymbolMask(napi_env env, napi_callback_info info) {
  size_t argc = 2; napi_value argv[2]; napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  napi_value r; napi_get_null(env, &r);
  char name[128]; size_t len = 0; int32_t px = 96;
  if (argc < 1 || napi_get_value_string_utf8(env, argv[0], name, sizeof(name), &len) != napi_ok || len == 0) return r;
  if (argc > 1) napi_get_value_int32(env, argv[1], &px);
  if (px < 16) px = 16; if (px > 512) px = 512;
  @autoreleasepool {
    NSString *n = [NSString stringWithUTF8String:name];
    NSImage *base = [NSImage imageWithSystemSymbolName:n accessibilityDescription:nil];
    if (!base) {
      NSBundle *priv = [NSBundle bundleWithPath:@"/System/Library/CoreServices/CoreGlyphsPrivate.bundle"];
      base = [priv imageForResource:n];
    }
    if (!base) return r;
    NSImageSymbolConfiguration *cfg = [[NSImageSymbolConfiguration configurationWithPointSize:px weight:NSFontWeightRegular]
      configurationByApplyingConfiguration:[NSImageSymbolConfiguration configurationWithPaletteColors:@[NSColor.blackColor]]];
    NSImage *img = [base imageWithSymbolConfiguration:cfg] ?: base;
    NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithBitmapDataPlanes:nullptr pixelsWide:px pixelsHigh:px bitsPerSample:8
      samplesPerPixel:4 hasAlpha:YES isPlanar:NO colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:0 bitsPerPixel:0];
    if (!rep) return r;
    [NSGraphicsContext saveGraphicsState];
    NSGraphicsContext.currentContext = [NSGraphicsContext graphicsContextWithBitmapImageRep:rep];
    NSSize s = img.size;
    double k = s.width > 0 && s.height > 0 ? MIN(px / s.width, px / s.height) : 1;
    [img drawInRect:NSMakeRect((px - s.width * k) / 2, (px - s.height * k) / 2, s.width * k, s.height * k)];
    [NSGraphicsContext restoreGraphicsState];
    NSData *png = [rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
    NSString *b64 = [png base64EncodedStringWithOptions:0];
    if (b64.length) napi_create_string_utf8(env, b64.UTF8String, NAPI_AUTO_LENGTH, &r);
  }
  return r;
}

static napi_value Quarantine(napi_env env, napi_callback_info info) {
  size_t argc = 1; napi_value argv[1]; napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  char path[4096]; size_t len = 0; char val[512];
  napi_value r; napi_get_null(env, &r);
  if (argc == 1 && napi_get_value_string_utf8(env, argv[0], path, sizeof(path), &len) == napi_ok) {
    ssize_t n = getxattr(path, "com.apple.quarantine", val, sizeof(val) - 1, 0, XATTR_NOFOLLOW);
    if (n > 0) { val[n] = 0; napi_create_string_utf8(env, val, (size_t)n, &r); }
  }
  return r;
}

// notchScreens() -> [{ id, width, safeTop, leftWidth, rightWidth, scale }] (2026-11-28, shared/notch-geometry.ts
// measuredCutout). Electron exposes neither safeAreaInsets nor auxiliaryTopLeftArea (electron#31478), and both are the
// only true source of the camera housing's size: safeAreaInsets.top is its height, the run between the two auxiliary
// areas its width, in points of the current display mode. Read-only; called from the main thread (main/notch-window.ts).
static napi_value NotchScreens(napi_env env, napi_callback_info info) {
  napi_value arr; napi_create_array(env, &arr);
  uint32_t i = 0;
  for (NSScreen* s in [NSScreen screens]) {
    NSNumber* num = s.deviceDescription[@"NSScreenNumber"];
    double safeTop = 0, lw = -1, rw = -1;
    if (@available(macOS 12.0, *)) {
      safeTop = s.safeAreaInsets.top;
      NSRect l = s.auxiliaryTopLeftArea, r = s.auxiliaryTopRightArea;
      if (!NSIsEmptyRect(l)) lw = l.size.width;
      if (!NSIsEmptyRect(r)) rw = r.size.width;
    } else {
      continue; // macOS 11 has no auxiliary areas: no reading, the caller's estimate stands
    }
    napi_value o, v; napi_create_object(env, &o);
    napi_create_double(env, num ? num.doubleValue : 0, &v); napi_set_named_property(env, o, "id", v);
    napi_create_double(env, s.frame.size.width, &v); napi_set_named_property(env, o, "width", v);
    napi_create_double(env, safeTop, &v); napi_set_named_property(env, o, "safeTop", v);
    if (lw >= 0) napi_create_double(env, lw, &v); else napi_get_null(env, &v);
    napi_set_named_property(env, o, "leftWidth", v);
    if (rw >= 0) napi_create_double(env, rw, &v); else napi_get_null(env, &v);
    napi_set_named_property(env, o, "rightWidth", v);
    napi_create_double(env, s.backingScaleFactor, &v); napi_set_named_property(env, o, "scale", v);
    napi_set_element(env, arr, i++, o);
  }
  return arr;
}

static void Export(napi_env env, napi_value exports, const char* name, napi_callback cb) {
  napi_value fn;
  napi_create_function(env, name, NAPI_AUTO_LENGTH, cb, nullptr, &fn);
  napi_set_named_property(env, exports, name, fn);
}

static napi_value Init(napi_env env, napi_value exports) {
  Export(env, exports, "preventActivation", PreventActivation);
  Export(env, exports, "frontmostBundleId", FrontmostBundleId);
  Export(env, exports, "airDropSend", AirDropSend);
  Export(env, exports, "symbolMask", SymbolMask);
  Export(env, exports, "quarantine", Quarantine);
  Export(env, exports, "notchScreens", NotchScreens);
  return exports;
}

NAPI_MODULE(NODE_GYP_MODULE_NAME, Init)
