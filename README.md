<img src="brand/social/readme-banner.png" alt="Parachute: agents at the controls">

# Parachute

**Agents at the controls.** Lets an AI agent control your browser and play games: one tool (`do`), short scripts, and loops that run without the model. Zero dependencies; needs Node 22+ and Edge or Chrome.

## 280% faster than Claude in Chrome

### 2048

![2048, 10 moves, both tools side by side](docs/media/2048.gif)

Played on [play2048.co](https://play2048.co/). Both pick each move from the board with the same rule. [Video](docs/media/2048.mp4).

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

Total time over the six games above: 78 s against 297 s, one run each.

| Game | Parachute | Claude in Chrome |
|---|---|---|
| Chess, to checkmate | **57 s** | 208 s |
| 2048, 10 moves | **2.4 s** | 32.8 s |
| Aim trainer, 10 targets | **0.2 s** | 30.0 s |
| Cookie Clicker, 50 clicks | **2.0 s** | 6.9 s |
| Reaction time, average of 5 | **11 ms** | 117 ms |
| Wordle, 4 guesses | 0.2 s | 0.3 s (about a tie) |

<details>
<summary>How these were measured</summary>

Recorded 2026-12-23 (2048: 2026-12-24), one run each, same model, same Edge. Moves are real mouse and keyboard input; page scripts only read and wait. Clocks run from the first action to the goal, so they leave out the time the model takes to write its first command. Parachute ran each game as one script. Claude in Chrome needed a model turn per move in 2048 and Aim (the next move depends on the last), and one batched call for the other three. Frames come from the page itself; the clips play in real time (chess at 4x).

</details>

## Not only games

| Task | Parachute | Claude in Chrome |
|---|---|---|
| Fill in an order form and send it | **3.3 s** | 10.3 s |
| Read the opening lines of 6 Wikipedia pages | **2.9 s** | 17.9 s |

### Fill in a form

![The same order form filled in and sent by both tools, side by side](docs/media/form.gif)

The same six made-up answers, typed and clicked for real, two calls each. [Video](docs/media/form.mp4).

### Research across tabs

![Six Wikipedia pages read at once by Parachute and one at a time by Claude in Chrome](docs/media/research.gif)

One call each. Parachute opens the six pages in six tabs at once; Claude in Chrome's batched actions run one after another. [Video](docs/media/research.mp4).

<details>
<summary>How these two were measured</summary>

Recorded 2026-12-24, one run each, same model, same Edge. Clocks run from the first action to the result, including the model's time between calls. The Wikipedia pages were loaded once beforehand. The test form's site (httpbin.org) echoes the sender's IP address; it is painted out of the frames.

</details>

## Install

**Paste this into your agent to install it:**

```text
Install Parachute from https://github.com/lllons/parachute on this computer. Clone it with git, read INSTALL.md in it, and follow it: run "node mcp.mjs setup", tell me exactly which clicks to make for the browser extension, and do not click them yourself. Finish by running "node mcp.mjs doctor" and tell me the result.
```

Or do it yourself:

**Windows 10/11 or macOS.** Needs Node 22+ and Edge or Chrome. In this folder:

```powershell
node mcp.mjs setup
```

It connects every agent it finds (Claude Code, Codex, Gemini CLI, Grok Build, VS Code, Claude Desktop, Freebuff and [many more](INSTALL.md), or any MCP client), walks you through adding the extension to Edge or Chrome (`setup chrome` picks Chrome), and checks that it works. It installs itself in your program files (`%LOCALAPPDATA%\Programs\Parachute`, on macOS `~/Applications/Parachute`), so the cloned folder can be deleted afterwards. Or tell your agent: *"read INSTALL.md and install Parachute"*. Something wrong: `node mcp.mjs doctor`.

While the agent works, the browser shows a **"started debugging this browser"** bar. That is expected ([why](INSTALL.md)). The bar and the green border go away 30 seconds after the agent stops; its next command brings them back. Tabs the agent opens sit in a tab group: green and titled **AGENTWORKING** while it works, grey and titled **AGENTDONE** when it stops. It can also work on a tab you already have open (say "look at my tab"), which stays out of the group.

<details>
<summary>For AI agents</summary>

To set Parachute up, read [INSTALL.md](INSTALL.md): the steps, the clicks only the user can make, and how to verify. Then:

- [ref.txt](ref.txt): every command (also the `do` tool's description)
- [docs/setup.md](docs/setup.md): install options
- [docs/limits.md](docs/limits.md): limits and security
- `node mcp.mjs doctor`: what is wrong and how to fix it

| Slow: the model polls | Fast: one script does it |
|---|---|
| `click 400 300`, then a call for `shot`, then a call to click again | `click 400 300; waitfor await js('!!document.querySelector(".done")'); click 500 300` |
| calling `key space` over and over | `loop jump every=30 : key space` |
| calling `shot` until something appears | `on buy await near(740,350,'#e4b53a') :: click 743 349` |
| `wait 3000` and hope the page is ready | `waitfor await js('!!document.querySelector(".ready")')` |
| `shot` to read a number | `js document.querySelector('.score').textContent` |
| opening pages one call at a time | `@new` on its own line before each page's commands: they load side by side |
| clicking and typing a form field by field, call by call | `use fill {"#name":"Ada","submit":"button"}` |
| sending the same failing script again | `why`, then `dry : ...` to check the fix |

More, with explanations: [docs/examples.md](docs/examples.md) (or the `examples` command).

</details>

## Packs

Ready-made scripts, so agents (and you) don't write them again. `packs` lists them; `use NAME` runs one.

| Pack | Does | Example |
|---|---|---|
| `fill` | sets form fields by CSS selector, then submits if asked | `use fill {"#email":"a@example.com","#agree":true,"submit":"button"}` |
| `scrape` | text under CSS selectors, as JSON | `use scrape {"title":"h1","prices":".price"}` |
| `watch` | logs, and clicks if asked, when part of a page changes | `use watch {"watch":".price","click":"#buy"}` |
| `cookie` | Cookie Clicker: clicks, buys, takes golden cookies | `use cookie`, then `stop` |

Add your own: a script file in [packs/](packs), its first line a `#` description; `$ARG` stands for the argument.

## Docs

- [Install](INSTALL.md): setup, doctor, the debugging bar
- [Setup details](docs/setup.md): install options, self-check
- [Commands](docs/commands.md): scripts, waiting, triggers, loops
- [Examples](docs/examples.md): good and bad scripts
- [How it works](docs/how-it-works.md): agent cursor, speed, files
- [Limits and security](docs/limits.md)
- [Benchmark](docs/benchmark.md)
- [Brand](brand/BRAND.md)

## License

[Apache 2.0](LICENSE)
