# Setup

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
