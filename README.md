<img src="brand/logo.svg" width="64" alt="Parachute logo">

# Parachute

**Agents at the controls.** Brand sheet: [brand/BRAND.md](brand/BRAND.md).

Fast game control for agents. One MCP tool (`do`), one background daemon, saved loops. Browser games first (Chromium over CDP, zero dependencies, Node 22+). Works on the tabs of your own open Edge/Chrome through a small extension.

## Use it

1. Get the extension into Edge, one of two ways:
   - **Permanent:** `node mcp.mjs setup` (opens `edge://extensions` and copies the folder path), then Developer mode on → **Load unpacked** → paste. A program cannot do these clicks for you. (Chrome: same at `chrome://extensions`.)
   - **Per run:** close every Edge window, then `launch.cmd` or the `launch` command: starts Edge with the extension and flags that stop a covered window from freezing games. If Edge says it is already running, turn off "Startup boost" and "Continue running background extensions and apps".

   The browser shows a "debugging this browser" bar while a tab is attached.
2. Register the tool:

```powershell
claude mcp add parachute -- node C:/Coding/parachute/mcp.mjs   # once, any folder
```

(Or run `claude` inside this folder and approve the project server from `.mcp.json`.) Then tell Claude: *"use parachute to open <game url> and play it"*.

- Your open browser is used: `tabs` lists every tab, `tab ID` picks one (ids are numeric), `new URL` opens another. With no tab picked Parachute opens a new tab; it never takes over one of yours. `quit` never closes your browser.
- Several browsers with the extension: the last one to connect wins.
- `PARACHUTE_OWN=1` skips the extension and launches a separate Edge (or Chrome) with its own profile (`profile`); `PARACHUTE_BROWSER=<exe>` / `PARACHUTE_PROFILE=<dir>` override it.
- Control UI: http://127.0.0.1:7788 : connection status with a one-click fix, setup and self-test, **STOP** (or Esc), dialog Stay/Leave, hidden-tab warning, command box, screenshot (click it to build a `click X Y`), loops with start/once/dry/rm, data table with CSV, action log with replay and export, overlay settings.
- **STOP** (UI button, the extension's toolbar icon, or Alt+Shift+X) stops loops, releases keys, removes the overlay, detaches the debugger and blocks every command until `resume`.
- CLI (same tool): `node mcp.mjs "key space; shot"`.
- Self-check: `node test.mjs` (59 checks, including input into a cross-origin iframe, dialogs, STOP and the bugs fixed so far; needs the extension connected, or `PARACHUTE_OWN=1`).

## The tool

`do(s)`: `s` is a script of commands separated by newline or `;`. Full cheat-sheet = [ref.txt](ref.txt), which is also the tool description the agent sees.

```
key w+d 500; shot            hold W+D for 0.5 s, then a half-size screenshot
click {await js('T()')}      {expr} is replaced by its value before the command runs
px 300 150 400 150           -> #f7f7f7 #000000   (pixel colours from one capture, no image tokens)
js game.score                runs in the page
```

## Sequences and premade tools

A script already is a batch: commands run one after another and stop at the first error. Breaks and reuse:

```
key a; wait 200; key b           # one break
gap 100; key a; key b; click 5 5 # 100 ms between every following command
def reload : key r; wait 400     # save a premade script (no ': ...' = save the last script you ran)
gap 80; run aim reload aim; key e   # chain premade scripts and plain commands, in order
```

`run A B C` runs saved scripts once each, in order; they inherit `gap`, can call other scripts (8 deep max), and any `shot` inside returns its image. Saved scripts and loops share one list (`loops`; the UI has run/start/stop/rm buttons). `start NAME` repeats a def as a loop.

## Waiting, data, dialogs

```
waitfor 5000 await js('!!window.ready')   # go on as soon as it is true, instead of guessing a wait
log coins {await js('game.score')}         # record a value (data/log.csv); `log` shows the latest
dialog | dialog accept | dialog dismiss    # a "Leave site?" or alert box: commands fail at once while it is open
stream off                                 # no live frame: every look captures afresh
dry aim                                    # print what a saved script would do, send nothing
```

No browser call can hang longer than 8 s (`PARACHUTE_TIMEOUT`).

## See, react, wake

```
read 835 80 150 48                                          # text in a box: "171.8M  3.8 M/min"
waitfor 600000 num(await read(835,80,150,48)) > 200e6       # one call, however long: it returns when true
waitfor 30000 await still(1000)                             # the screen (or a box) stopped moving
on buy every=500 await near(740,350,'#e4b53a') :: click 743 349   # fires by itself, highest pri first
on | off buy | off
```

Triggers act only between your scripts and during their `waitfor`, only on the tab they were made on, and STOP removes them. Each look uses the live frame the extension holds; a point under the agent cursor is captured afresh with the cursor hidden.

## Loops (the point)

Do something, then turn it into a loop that runs on the daemon at full speed, without the model in the way:

```
key space; wait 20            # try it once
loop jump every=30            # no ': ...' = loop the last script you ran
loop dino every=20 : when (await px(300,150))!='#ffffff'; key space    # reflex: only act when the pixel changes
loops                         # status: running, iterations, last output, errors
stop dino | start dino | run dino | rm dino | stop
```

Loops live in the daemon (survive between agent calls and sessions, saved in `loops.json`, not auto-started). A loop never opens a tab: if its tab goes away it stops with an error. `when EXPR` skips the iteration if falsy, `until EXPR` ends the loop if truthy, `S` is shared state, `n` the iteration. An error stops that loop and shows in `loops`.

## Visible agent cursor

The page shows what the agent is doing (`cursor.js`, injected into the tab being driven; `cursor off|on`, or `PARACHUTE_CURSOR=0`): a pointer that glides to each target, a ring that shrinks on press, a dashed trail while dragging, a ripple on release, a spinning clock with a countdown while waiting, and a label with an icon per command (click, drag, key, type, scroll, shot, px, js, tabs, loop, ...). Held keys, scrolls and shots flash their own icon. It is white; over a light page it turns black (Parachute reads two pixels beside the pointer once it has rested). A thin border and a top tab mark the controlled tab. Size, label, colour and the border are set in the UI or with `cursor size|label|theme|border`. It never takes clicks, is hidden from the agent's own `shot`/`px`, and `js`/`loop`/`def` bodies and typed text are not written into the page (only `js`, `type (N chars)`). It never fades: it carries an AGENT tag, reads "idle" between commands and comes back after a reload. It is removed on `quit`, on a tab switch or with `cursor off` (it stays visible, frozen, if the daemon dies first). It is drawn in the page and never moves your real pointer. The control UI's screenshot includes it.

## Why it is fast

- 1 tool, ~25-line description, short calls; a whole plan goes in one call and runs without model round trips.
- CDP straight to the tab (through the extension's `chrome.debugger`, or a websocket in `PARACHUTE_OWN` mode): key/mouse events are pipelined (down/up, move/press/release sent back to back), ~1 ms each.
- State via `js`/`px` (text) instead of screenshots (images); `{expr}` feeds a result into the next command inside the same call.
- Loops move the repeat out of the model entirely; the fastest option is a `setInterval` bot injected with `js`.
- `PARACHUTE_OWN` browser launched for games: DPR 1, sRGB (exact pixel colours), no background/occlusion throttling. In your own browser, colours can shift a little (saturated red reads `#f00500`) and `shot` reports the viewport so css = img px × VPW/IW.

## Notes from Claude in Chrome (probed 2026-12-21)

- Tabs: one tab group per session; `tabs_context_mcp(createIfEmpty)` returns `tabGroupId` + numeric `tabId`s; almost every call needs an explicit `tabId`; tabs you open you must close. Parachute keeps one "current tab" instead (`tab ID` switches), so most calls carry no id.
- `browser_batch`: sequential, stops at first error, coordinates refer to the screenshot taken before the batch. Parachute's `do` is always a batch, and later steps can use earlier results (`{expr}`), which a batch cannot.
- `screenshot scale`: output reports `0.4-scale view; coordinate frame 1272x681` (the laptop runs DPR 1.5, so image px, css px and device px all differ). Parachute forces DPR 1 and prints `shot 1264x705 s=0.5`.
- `javascript_tool` uses REPL semantics with top-level await: same as Parachute's `js`.
- Cost model there: every action is a model round trip and there is no way to store a repeated behaviour. That is what loops fix.

## Benchmark

Same task, same model (Sonnet), two fresh subagents, run one after the other: click a moving target 20 times with real mouse input (`test/game.html`; both may read `window.T()` for the target position). One run each, 2026-12-21.

| | Claude in Chrome | Parachute |
|---|---|---|
| Tool calls | 26 | **2** |
| Subagent wall time | 89.0 s | **17.7 s** (5x) |
| Page load → game done | 75.1 s | **6.1 s** (12x; includes a `wait 2500` the agent chose) |
| Game-measured, first → 20th hit | 58,804 ms | **420 ms** (140x) |
| Hits / misses | 20 / 0 | 20 / 0 |
| Tokens | 93.7k | 80.9k (mostly fixed prompt + tool text) |

Caveats: n=1 per side; Parachute ran through the Bash CLI (`mcp.mjs "..."`, ~50 ms Node start per call), not the MCP tool, so a registered tool would be slightly faster; Parachute's Chrome was already warm (as the extension was already connected); I wrote both the harness and the test game. The 26 calls include one click batch blocked by auto-mode and a screenshot it forced. The gap is almost entirely model round trips: the extension needs one per look and one per click, Parachute did the whole game in one loop call.

## Limits

- Browser only. Native-window input (SendInput) is not built.
- Your browser's debug port is blocked on the default profile (Chrome/Edge 136+), hence the extension. A tab in the background may be throttled by the browser itself: keep the game tab in front.
- Edge does not deliver debugger input sent to the page into cross-origin iframes, so Parachute sends it to the iframe's own session. A drag that leaves such an iframe loses its tail.
- Screenshots are cut and scaled by the extension (by the daemon in `PARACHUTE_OWN` mode), never with CDP's `clip`: a clipped capture makes Chrome show only that rectangle on your screen. On a 1900x1000 game window: a shot ~70 ms with the live frame, ~110 ms without; `near` ~25 ms; `read` ~100 ms; `px` (exact, always a capture) ~120 ms.
- `read` uses the OCR built into Windows (`ocr.ps1`): fine for counters and labels, not exact on small outlined game fonts (icons can come out as stray characters; `num()` takes the first number).
- The live frame is a ~15 fps screencast that stops 20 s after the last look; it is not used in `PARACHUTE_OWN` mode.
- `js` and `waitfor` see the top page only, not inside cross-origin iframes: read those games with `px`/`shot`.
- Verified 2026-12-22: all checks pass on the everyday Edge profile and in `PARACHUTE_OWN` mode with a fresh profile. The permanent install is done on this laptop (surviving an Edge restart not yet seen); the Alt+Shift+X shortcut has not been tried.
- Edge ignores `edge://` addresses given on the command line, so `setup` opens the extensions page through the connected extension; without it, type the address yourself.
- Computer-control tools see browsers but cannot click them, so "Load unpacked" is always your two clicks.
- `px` is one 1x1 screenshot per point (parallel, a few ms each); `key` vk codes for punctuation are approximate.
- Security: the daemon listens on 127.0.0.1 only, checks the Host header (DNS rebinding) and requires an `x-parachute` header on `/do` (web pages cannot send it cross-origin). Anything that can run local commands can still drive the browser, as with any CDP setup.
- `js`/`loop` lines take the rest of the line (put them last or use newlines); `;` inside `when`/`until`/`{}` is not supported.

## Files

`parachute.mjs` daemon (CDP, commands, loops, HTTP) · `mcp.mjs` MCP shim + CLI · `ui.html` control UI · `ref.txt` tool text · `cursor.js` agent-cursor overlay · `test.mjs` + `test/game.html` self-check · `loops.json` saved loops · `ext/` bridge extension (MV3) · `launch.cmd` start Edge with Parachute · `brand/` logo and icon · `data/` settings, logged values, game notes · `profile/` own-browser profile (`PARACHUTE_OWN` only)
