<img src="brand/logo.svg" width="64" alt="Parachute logo">

# Parachute

**Agents at the controls.** Lets an AI agent control your browser and play games: one tool (`do`), short scripts, and loops that run without the model. Zero dependencies; needs Node 22+ and Edge or Chrome.

## Side by side

| Game | Parachute | Claude in Chrome |
|---|---|---|
| Chess, to checkmate | **57 s** | 208 s |
| 2048, 10 moves | **1.8 s** | 30.2 s |
| Aim trainer, 10 targets | **0.2 s** | 30.0 s |
| Cookie Clicker, 50 clicks | **2.0 s** | 6.9 s |
| Reaction time, average of 5 | **11 ms** | 117 ms |
| Wordle, 4 guesses | 0.2 s | 0.3 s (about a tie) |

Recorded 2026-12-23, one run each, same model, same Edge. Moves are real mouse and keyboard input; page scripts only read and wait. Clocks run from the first action to the goal, so they leave out the time the model takes to write its first command. Parachute ran each game as one script. Claude in Chrome needed a model turn per move in 2048 and Aim (the next move depends on the last), and one batched call for the other three. Frames come from the page itself; the clips play in real time (chess at 4x).

### 2048

![2048, 10 moves, both tools side by side](docs/media/2048.gif)

Both pick each move from the board with the same rule. [Video](docs/media/2048.mp4).

### Aim trainer

![Aim trainer, 10 targets, both tools side by side](docs/media/aim.gif)

[Video](docs/media/aim.mp4).

### Cookie Clicker

![Cookie Clicker, 50 clicks, both tools side by side](docs/media/cookie.gif)

[Video](docs/media/cookie.mp4).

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

Both beat chess.com's Zach (100) as Guest, with Stockfish 19 (0.5 s a move) choosing the moves and real clicks making them. The difference is who does the loop: with Parachute one script played the whole game without the model, while with Claude in Chrome the model made each turn (ask the engine, then click and wait). One run each, and the two games differ. Recorded from the page itself on 2026-12-23. Engine help is for bots only: never use it against people.

## An earlier round: faster in 7 of 7 games

These are the 2026-12-22 runs, with different scripts, so the numbers differ from those above.

| Game | Claude in Chrome | Parachute |
|---|---|---|
| 2048, 10 moves | 32.4 s | **4.1 s** |
| Aim trainer, 10 targets | 33.4 s | **3.5 s** |
| Cookie Clicker, 50 clicks | 20.2 s | **6.3 s** |
| Reaction time, average | 103 ms | **16 ms** |
| Krillion, 7 prompts | 100.1 s | **75.9 s** |
| Wordle, 4 guesses | 15.2 s | **13.0 s** |
| Typing, one paragraph | 8.3 s (464 chars) | **3.9 s** (478 chars) |

One run each, real mouse and keyboard input, scripts only read the page. Typing was rerun after a fix. [Rules and caveats](docs/benchmark.md).

## Install

**Windows 10/11 only.** Needs Node 22+ and Edge or Chrome. In this folder:

```powershell
node mcp.mjs setup
```

It connects Claude Code, walks you through adding the browser extension, and checks that it works. Or tell your agent: *"read INSTALL.md and install Parachute"*. Something wrong: `node mcp.mjs doctor`.

While the agent works, the browser shows a **"started debugging this browser"** bar. That is expected ([why](INSTALL.md)).

## Try it

```
key w+d 500; shot
loop jump every=30 : key space
```

`stop` ends all loops. The extension's toolbar icon stops everything.

Several tabs at once (ids come from `new` or `tabs`):

```
@101 loop a every=30 : key space
@202 click 400 300; shot
```

## Docs

- [Install](INSTALL.md): setup, doctor, the debugging bar
- [Setup details](docs/setup.md): install options, self-check
- [Commands](docs/commands.md): scripts, waiting, triggers, loops
- [How it works](docs/how-it-works.md): agent cursor, speed, files
- [Limits and security](docs/limits.md)
- [Benchmark](docs/benchmark.md)
- [Brand](brand/BRAND.md)
