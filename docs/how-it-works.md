# How it works

## Visible agent cursor

The page shows what the agent is doing (`cursor.js`, injected into the tab being driven; `cursor off|on`, or `PARACHUTE_CURSOR=0`): a pointer that glides to each target (longer for longer trips, tighter during fast runs), a ring that shrinks on press, a dashed trail while dragging, a ripple on release, a spinning clock with a countdown while waiting, and a label with an icon per command (click, drag, key, type, scroll, shot, px, js, tabs, loop, ...). Held keys, scrolls and shots flash their own icon. It is white; over a light page it turns black (Parachute reads two pixels beside the pointer once it has rested). A thin border and a top tab mark the controlled tab. Size, label, colour and the border are set with `cursor size|label|theme|border`. It never takes clicks, is hidden from the agent's own `shot`/`px`, and `js`/`loop`/`def` bodies and typed text are not written into the page (only `js`, `type (N chars)`). It never fades: it carries an AGENT tag, reads "idle" between commands and comes back after a reload. Every tab the agent is working on has its own. It is removed on `quit`, STOP or `cursor off` (it stays visible, frozen, if the daemon dies first). It is drawn in the page and never moves your real pointer.

## Why it is fast

- 1 tool, ~25-line description, short calls; a whole plan goes in one call and runs without model round trips.
- CDP straight to the tab (through the extension's `chrome.debugger`, or a websocket in `PARACHUTE_OWN` mode): key/mouse events are pipelined (down/up, move/press/release sent back to back), ~1 ms each.
- State via `js`/`px` (text) instead of screenshots (images); `{expr}` feeds a result into the next command inside the same call.
- Loops move the repeat out of the model entirely; the fastest option is a `setInterval` bot injected with `js`.
- `PARACHUTE_OWN` browser launched for games: DPR 1, sRGB (exact pixel colours), no background/occlusion throttling. In your own browser, colours can shift a little (saturated red reads `#f00500`) and `shot` reports the viewport so css = img px × VPW/IW.

## Files

`parachute.mjs` daemon (CDP, commands, loops, HTTP) · `mcp.mjs` MCP shim + CLI · `ref.txt` tool text · `agents.mjs` registers agents · `ocr.ps1` / `ocr.jxa` text reading (Windows / macOS) · `cursor.js` agent-cursor overlay · `loops.json` saved loops · `ext/` bridge extension (MV3) · `launch.cmd` start Edge with Parachute · `brand/` logo and icon · `data/` settings and logged values · `profile/` own-browser profile (`PARACHUTE_OWN` only)
