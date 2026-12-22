<img src="brand/logo.svg" width="64" alt="Parachute logo">

# Parachute

**Agents at the controls.** Lets an AI agent control your browser and play games: one tool (`do`), short scripts, and loops that run without the model. Zero dependencies; needs Node 22+ and Edge or Chrome.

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
