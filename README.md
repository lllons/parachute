<img src="brand/logo.svg" width="64" alt="Parachute logo">

# Parachute

**Agents at the controls.** Lets an AI agent control your browser and play games: one tool (`do`), short scripts, and loops that run without the model. Zero dependencies; needs Node 22+ and Edge or Chrome.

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

1. In this folder run `node mcp.mjs setup`. On the extensions page: Developer mode on → **Load unpacked** → paste.
2. Register the tool:

```powershell
claude mcp add parachute -- node C:/Coding/parachute/mcp.mjs
```

Then tell Claude: *"use parachute to open this game and play it"*.

## Try it

```
key w+d 500; shot
loop jump every=30 : key space
```

`stop` ends all loops. The extension's toolbar icon stops everything.

## Docs

- [Setup](docs/setup.md): install options, control UI, self-check
- [Commands](docs/commands.md): scripts, waiting, triggers, loops
- [How it works](docs/how-it-works.md): agent cursor, speed, files
- [Limits and security](docs/limits.md)
- [Benchmark](docs/benchmark.md)
- [Brand](brand/BRAND.md)
