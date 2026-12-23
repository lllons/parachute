# Limits and security

- Windows and macOS. Linux is not supported. On macOS the extension path has not been tried by hand, `launch` and `cmd` key shortcuts (copy, select all) are untested.
- A "started debugging this browser" bar shows while a tab is attached; the browser requires it. The tab is let go (bar and border gone) 30 s after the last script, unless a loop or trigger is running; `PARACHUTE_IDLE` sets the milliseconds.
- Tabs worked on at the same time are kept rendering with focus emulation; tested in `PARACHUTE_OWN` mode, not yet through the extension.
- Browser only. Native-window input (SendInput) is not built.
- Your browser's debug port is blocked on the default profile (Chrome/Edge 136+), hence the extension. A tab in the background may be throttled by the browser itself: keep the game tab in front.
- Edge does not deliver debugger input sent to the page into cross-origin iframes, so Parachute sends it to the iframe's own session. A drag that leaves such an iframe loses its tail.
- Screenshots are cut and scaled by the extension (by the daemon in `PARACHUTE_OWN` mode), never with CDP's `clip`: a clipped capture makes Chrome show only that rectangle on your screen. On a 1900x1000 game window: a shot ~70 ms with the live frame, ~110 ms without; `near` ~25 ms; `read` ~100 ms; `px` (exact, always a capture) ~120 ms.
- `read` uses the OCR built into Windows (`ocr.ps1`): fine for counters and labels, not exact on small outlined game fonts (icons can come out as stray characters; `num()` takes the first number).
- The live frame is a ~15 fps screencast that stops 20 s after the last look; it is not used in `PARACHUTE_OWN` mode.
- `js` and `waitfor` see the top page only, not inside cross-origin iframes: read those games with `px`/`shot`.
- Verified 2026-12-22: all checks pass in `PARACHUTE_OWN` mode with a fresh profile, and did on the everyday Edge profile before the rename from Player. Surviving an Edge restart has not been seen; the Alt+Shift+X shortcut has not been tried.
- Edge ignores `edge://` addresses given on the command line, so `setup` opens the extensions page through the connected extension; without it, type the address yourself.
- Computer-control tools see browsers but cannot click them, so "Load unpacked" is always your two clicks.
- `px` is one 1x1 screenshot per point (parallel, a few ms each); punctuation keys are sent with no key code.
- Security: the daemon listens on 127.0.0.1 only, checks the Host header (DNS rebinding) and requires an `x-parachute` header on `/do` (web pages cannot send it cross-origin). Anything that can run local commands can still drive the browser, as with any CDP setup.
- `js`/`loop` lines take the rest of the line (put them last or use newlines); `;` inside `when`/`until`/`{}` is not supported.
