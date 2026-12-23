<img src="brand/logo.svg" width="64" alt="Parachute logo">

# Parachute

**Agents at the controls.** Lets an AI agent control your browser and play games: one tool (`do`), short scripts, and loops that run without the model. Zero dependencies; needs Node 22+ and Edge or Chrome.

## 280% faster than Claude in Chrome

### 2048

![2048, 10 moves, both tools side by side](docs/media/2048.gif)

Both pick each move from the board with the same rule. [Video](docs/media/2048.mp4).

### Aim trainer

![Aim trainer, 10 targets, both tools side by side](docs/media/aim.gif)

[Video](docs/media/aim.mp4).

### Cookie Clicker

![Cookie Clicker, 50 clicks, both tools side by side](docs/media/clicker.gif)

[Video](docs/media/clicker.mp4).

### Reaction time

![Reaction time, 5 trials, both tools side by side](docs/media/reaction.gif)

Both wait for green with the same in-page watcher. [Video](docs/media/reaction.mp4).

### Wordle

![Wordle, the same 4 guesses, both tools side by side](docs/media/wordle.gif)

Same word, same four guesses, colours read after each. [Video](docs/media/wordle.mp4).

### Chess, a full game

![Parachute and Claude in Chrome each playing a full chess game against a bot, clocks running](docs/media/chess.gif)

| | Parachute | Claude in Chrome |
|---|---|---|
| First move to checkmate | **57 s** (16 moves) | 208 s (17 moves) |
| Per move | **3.6 s** | 12.2 s |

The GIF plays at 4x; the clocks show real seconds. [Real-time video](docs/media/chess.mp4).

<details>
<summary>About the chess run</summary>

Both beat chess.com's Zach (100) as Guest, with Stockfish 19 (0.5 s a move) choosing the moves and real clicks making them. The difference is who does the loop: with Parachute one script played the whole game without the model, while with Claude in Chrome the model made each turn (ask the engine, then click and wait). One run each, and the two games differ. Recorded from the page itself on 2026-12-23. Engine help is for bots only: never use it against people.

</details>

### Results

Total time over the six games above: 77 s against 294 s, one run each.

| Game | Parachute | Claude in Chrome |
|---|---|---|
| Chess, to checkmate | **57 s** | 208 s |
| 2048, 10 moves | **1.8 s** | 30.2 s |
| Aim trainer, 10 targets | **0.2 s** | 30.0 s |
| Cookie Clicker, 50 clicks | **2.0 s** | 6.9 s |
| Reaction time, average of 5 | **11 ms** | 117 ms |
| Wordle, 4 guesses | 0.2 s | 0.3 s (about a tie) |

<details>
<summary>How these were measured</summary>

Recorded 2026-12-23, one run each, same model, same Edge. Moves are real mouse and keyboard input; page scripts only read and wait. Clocks run from the first action to the goal, so they leave out the time the model takes to write its first command. Parachute ran each game as one script. Claude in Chrome needed a model turn per move in 2048 and Aim (the next move depends on the last), and one batched call for the other three. Frames come from the page itself; the clips play in real time (chess at 4x).

</details>

## Install

**Paste this into your agent to install it:**

```text
Install Parachute from https://github.com/lllons/parachute on this computer. Clone it with git into a folder I will keep, read INSTALL.md in it, and follow it: run "node mcp.mjs setup", tell me exactly which clicks to make for the browser extension, and do not click them yourself. Finish by running "node mcp.mjs doctor" and tell me the result.
```

Or do it yourself:

**Windows 10/11 or macOS.** Needs Node 22+ and Edge or Chrome. In this folder:

```powershell
node mcp.mjs setup
```

It connects every agent it finds (Claude Code, Codex, Gemini CLI, Grok Build, VS Code, Claude Desktop, Freebuff and [many more](INSTALL.md), or any MCP client), walks you through adding the extension to Edge or Chrome (`setup chrome` picks Chrome), and checks that it works. Or tell your agent: *"read INSTALL.md and install Parachute"*. Something wrong: `node mcp.mjs doctor`.

While the agent works, the browser shows a **"started debugging this browser"** bar. That is expected ([why](INSTALL.md)).

## Getting started for agents

**Paste this for a first real task:**

```text
Use Parachute to open https://2048game.com, make 10 moves and tell me the score. Do it in as few calls as you can: read the board with js, press the keys in the same script, and use waitfor, loop or on instead of calling again to check. If a call fails, read its [code] line, run "why", fix the script and try again.
```

| Slow: the model polls | Fast: one script does it |
|---|---|
| `click 400 300`, then a call for `shot`, then a call to click again | `click 400 300; waitfor await js('!!document.querySelector(".done")'); click 500 300` |
| calling `key space` over and over | `loop jump every=30 : key space` |
| calling `shot` until something appears | `on buy await near(740,350,'#e4b53a') :: click 743 349` |

<details>
<summary>For AI agents</summary>

To set Parachute up, read [INSTALL.md](INSTALL.md): the steps, the clicks only the user can make, and how to verify. Then:

- [ref.txt](ref.txt): every command (also the `do` tool's description)
- [docs/setup.md](docs/setup.md): install options
- [docs/limits.md](docs/limits.md): limits and security
- `node mcp.mjs doctor`: what is wrong and how to fix it

</details>

## Docs

- [Install](INSTALL.md): setup, doctor, the debugging bar
- [Setup details](docs/setup.md): install options, self-check
- [Commands](docs/commands.md): scripts, waiting, triggers, loops
- [How it works](docs/how-it-works.md): agent cursor, speed, files
- [Limits and security](docs/limits.md)
- [Benchmark](docs/benchmark.md)
- [Brand](brand/BRAND.md)

## License

[Apache 2.0](LICENSE)
