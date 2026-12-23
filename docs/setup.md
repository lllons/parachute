# Setup

Start with [INSTALL.md](../INSTALL.md): `node mcp.mjs setup`, then `node mcp.mjs doctor` if anything is wrong.

Without installing the extension: close every Edge window, then `launch.cmd` or the `launch` command starts Edge with the extension and flags that stop a covered window from freezing games. If Edge says it is already running, turn off "Startup boost" and "Continue running background extensions and apps".

(Or run `claude` inside this folder and approve the project server from `.mcp.json`.)

- Your open browser is used: `tabs` lists every tab, `tab ID` picks one (ids are numeric), `new URL` opens another. With no tab picked Parachute opens a new tab; it never takes over one of yours. `quit` never closes your browser.
- Several browsers with the extension: the last one to connect wins.
- `PARACHUTE_OWN=1` skips the extension and launches a separate Edge (or Chrome) with its own profile (`profile`); `PARACHUTE_BROWSER=<exe>` / `PARACHUTE_PROFILE=<dir>` override it.
- **STOP** (the extension's toolbar icon, or Alt+Shift+X) stops loops, releases keys, removes the overlay, detaches the debugger and blocks every command until `resume`. There is no web UI: everything else is a command.
- CLI (same tool): `node mcp.mjs "key space; shot"`.
- Self-check: `node test.mjs` (63 checks, including input into a cross-origin iframe, dialogs, STOP and the bugs fixed so far; needs the extension connected, or `PARACHUTE_OWN=1`).
