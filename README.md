<img src="brand/logo.svg" width="64" alt="Parachute logo">

# Parachute

**Agents at the controls.** Lets an AI agent control your browser and play games: one tool (`do`), short scripts, and loops that run without the model. Zero dependencies; needs Node 22+ and Edge or Chrome.

## A chess game, side by side

![Parachute and Claude in Chrome each playing a full chess game against a bot, clocks running](docs/media/chess.gif)

| | Parachute | Claude in Chrome |
|---|---|---|
| First move to checkmate | **57 s** (16 moves) | 208 s (17 moves) |
| Per move | **3.6 s** | 12.2 s |

The GIF plays at 4x; the clocks show real seconds. [Real-time video](docs/media/chess.mp4).

Both beat chess.com's Zach (100) as Guest, with Stockfish 19 (0.5 s a move) choosing the moves and real clicks making them. The difference is who does the loop: with Parachute one script played the whole game without the model, while with Claude in Chrome the model made each turn (ask the engine, then click and wait). One run each, and the two games differ. Recorded from the page itself on 2026-12-23. Engine help is for bots only: never use it against people.

## Faster than Claude in Chrome in 7 of 7 games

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
