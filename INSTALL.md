# Install Parachute

Written so you can hand it to your agent: **"Read INSTALL.md and install Parachute."**

## What you need

- **Windows 10 or 11.** Parachute is built and tested only on Windows (`read` uses the OCR built into Windows).
- [Node.js](https://nodejs.org) 22 or newer
- Microsoft Edge or Google Chrome
- Claude Code, or another agent that can use MCP tools

## Three steps

Open a terminal in the Parachute folder and run:

```powershell
node mcp.mjs setup
```

It does this:

1. **Connects your agent.** Adds the `parachute` tool to Claude Code, using wherever you put this folder.
   It also copies `parachute.md` into your `.claude` folder and adds `@parachute.md` to your `CLAUDE.md`, so
   Claude Code reads it at every start and uses Parachute before Claude in Chrome. Remove that line to undo.
2. **Opens the extensions page.** You then make three clicks, which no program is allowed to make for you:
   turn on **Developer mode**, click **Load unpacked**, paste (the folder path is already copied) and **Select Folder**.
3. **Waits and checks.** It prints `Ready` when everything works.

Then restart your agent and say *"use parachute to open a game and play it"*.

## The "debugging this browser" bar

While the agent controls a tab, the browser shows a bar saying Parachute **started debugging this browser**.
This is expected: the browser shows it for any extension that can click and type in a page. It goes away when
Parachute stops. To stop the agent, click the Parachute toolbar icon (or press Alt+Shift+X). The bar's
**Cancel** button only detaches until the agent's next command.

## Updates

On the first use of each day Parachute checks its git copy. If there is a newer version, your agent tells you and
asks before updating. To update by hand: `node mcp.mjs update` (pulls, reloads the extension, runs setup again).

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
- Not Claude Code? Add an MCP stdio server: command `node`, argument the full path to `mcp.mjs`. The one tool
  is `do`; its description is the full command reference.
- Do not move the folder after installing. If it moves, run setup again and reload the extension.
