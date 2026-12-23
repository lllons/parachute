# Install Parachute

Written so you can hand it to your agent: **"Read INSTALL.md and install Parachute."**

## What you need

- **Windows 10 or 11, or macOS.** `read` uses the OCR built into each.
- [Node.js](https://nodejs.org) 22 or newer
- Microsoft Edge or Google Chrome
- An agent that can use MCP tools or run commands: Claude Code, Codex, Gemini CLI, Cursor, VS Code, Claude Desktop, Freebuff or another

## Three steps

Open a terminal in the Parachute folder and run:

```powershell
node mcp.mjs setup
```

The first run copies Parachute into your program files (`%LOCALAPPDATA%\Programs\Parachute`, on macOS `~/Applications/Parachute`; no admin rights needed) and sets it up from there, so the folder you cloned can be deleted afterwards. It does this:

1. **Connects your agents.** Adds the `parachute` tool to every one it finds on the computer: Claude Code, Claude
   Desktop, Codex, Gemini CLI, Grok Build, Antigravity, Copilot CLI, Cursor, Windsurf, Devin, VS Code (also Insiders and VSCodium),
   Cline, Roo Code, Kilo Code, OpenCode, Crush, Amp, Zed, Kiro, Amazon Q, Qwen Code, Factory Droid, Junie, Kimi CLI,
   Auggie, Warp, Trae, LM Studio, OpenClaw, Freebuff, Goose, Hermes and Continue. Claude Code, Codex, Gemini CLI,
   Antigravity and Freebuff are also told to use Parachute before other browser tools. A file it changes is kept beside
   it as `*.parachute-bak`. Installed a new agent later? Run setup again.
2. **Opens your browser.** You then make the clicks, which no program is allowed to make for you:
   go to `edge://extensions` or `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, paste
   (the folder path is already copied; on macOS press **Cmd+Shift+G** in the folder window first) and **Select Folder**.
3. **Waits and checks.** It prints `Ready` when everything works.

It uses your default browser if that is Chrome, otherwise Edge. To choose: `node mcp.mjs setup chrome` or
`node mcp.mjs setup edge`.

Then restart your agent and say *"use parachute to open a game and play it"*.

**Another agent?** Add an MCP stdio server: command `node`, argument the full path to `mcp.mjs`. An agent without
MCP can run `node mcp.mjs "tabs"`; `ref.txt` lists the commands.

## The "debugging this browser" bar

While the agent controls a tab, the browser shows a bar saying Parachute **started debugging this browser**.
This is expected: the browser shows it for any extension that can click and type in a page. It goes away, with the green border, 30 seconds after
the agent stops using the browser. To stop the agent, click the Parachute toolbar icon (or press Alt+Shift+X). The bar's
**Cancel** button only detaches until the agent's next command.

## Updates

On the first use of each day Parachute checks its git copy. If there is a newer version, your agent tells you and
asks before updating. To update by hand: `node mcp.mjs update` (pulls, reloads the extension, runs setup again).

## When a call fails

The reply ends with a code such as `[tab-closed]`, `[debugger-detached]`, `[waitfor-timeout]` or
`[cross-origin-iframe]` and what to do. `why` shows the last failure and what ran before it, `why NAME` why a loop
died, `verbose` adds a timeline to a reply, and `dry : cmds` shows what a script would do without sending anything.

If the browser is closed or restarts, the next command starts it again and goes back to the page the agent was on.
Loops are not restarted by themselves: run `start NAME`.

## Something wrong?

```powershell
node mcp.mjs doctor
```

Each line marked `FIX` says the one thing to do.

## Notes for the agent installing this

- Run `node mcp.mjs setup` from the folder that holds this file. It waits up to 5 minutes for the clicks, so
  run it in the background and relay the step 2 instructions to the user. Do not try to click them yourself,
  and do not restart or close their browser without asking.
- Verify with `node mcp.mjs doctor`: every line must start with `ok`.
- Tell the user about the debugging bar before they see it.
- The one tool is `do`; its description is the full command reference.
- Setup installs into `%LOCALAPPDATA%\Programs\Parachute` (macOS `~/Applications/Parachute`). Agents and the extension use that folder: do not move it. `PARACHUTE_HOME` picks another place.
