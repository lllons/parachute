# Benchmark

## Seven browser games (2026-12-22)

| Game | Task | Claude in Chrome | Parachute |
|---|---|---|---|
| [Wordle](https://hellowordl.net/?seed=2024) | same word, the same 4 guesses, colours read after each | 15.2 s, 4 calls | **13.0 s**, 4 calls |
| [Krillion](https://playdaily.org/krillion) | 7 prompts | 100.1 s, 8 calls (4,100 m) | **75.9 s**, 8 calls (3,950 m) |
| [2048](https://2048game.com/) | 10 moves, each chosen from the board | 32.4 s, 10 calls | **4.1 s**, 1 call |
| [Reaction time](https://humanbenchmark.com/tests/reactiontime) | 5 trials | 103 ms average, 27.2 s, 1 call | **16 ms** average, **22.2 s**, 1 call |
| [Aim trainer](https://humanbenchmark.com/tests/aim) | first 10 targets | 33.4 s, 11 calls | **3.5 s**, 1 call |
| [Typing](https://humanbenchmark.com/tests/typing) | one paragraph | 8.3 s, 464 characters, 2 calls | **3.9 s**, 478 characters, 1 call |
| [Cookie Clicker](https://orteil.dashnet.org/cookieclicker/) | 50 clicks | 20.2 s, 1 call | **6.3 s**, 1 call |

Parachute was faster in all seven. It first lost at typing (12.3 s for 323 characters): its `type` inserted text without key presses, so the game ignored it and each letter had to be pressed in a loop. `type` now presses the keys, and Parachute's typing run was repeated; Claude in Chrome's was not.

**Rules**
- Same model, same Edge tab, one run per tool per game.
- Moves are real mouse and keyboard input. JavaScript may only read the page. If page scripts make the moves, either tool can bot these games and most of the gap goes.
- The clock runs from just before the first action to the goal, so it includes the model writing its commands and every round trip.
- Each tool was used as well as it allows: `browser_batch` with in-page waits for Claude in Chrome, loops and saved commands for Parachute.

**Read with care**
- One run each is not a statistic. Krillion depends on random prompts and model thinking time; an earlier pair of runs was close (73.8 s and 69.7 s).
- Parachute's Krillion time leaves out writing its first command (about 1 to 2 s).
- Typing paragraphs differ between runs.
- Pages were explored with Parachute before timing, and both tools used what was learned.
- Parachute ran through its command line, not as an MCP tool.
- Claude wrote Parachute, chose the games and ran both sides.

## Moving target (2026-12-21)

Same task, same model (Sonnet), two fresh subagents, run one after the other: click a moving target 20 times with real mouse input (`test/game.html`; both may read `window.T()` for the target position). One run each.

| | Claude in Chrome | Parachute |
|---|---|---|
| Tool calls | 26 | **2** |
| Subagent wall time | 89.0 s | **17.7 s** (5x) |
| Page load → game done | 75.1 s | **6.1 s** (12x; includes a `wait 2500` the agent chose) |
| Game-measured, first → 20th hit | 58,804 ms | **420 ms** (140x) |
| Hits / misses | 20 / 0 | 20 / 0 |
| Tokens | 93.7k | 80.9k (mostly fixed prompt + tool text) |

Caveats: n=1 per side; Parachute ran through the Bash CLI (`mcp.mjs "..."`, ~50 ms Node start per call), not the MCP tool, so a registered tool would be slightly faster; Parachute's Chrome was already warm (as the extension was already connected); I wrote both the harness and the test game. The 26 calls include one click batch blocked by auto-mode and a screenshot it forced. The gap is almost entirely model round trips: the extension needs one per look and one per click, Parachute did the whole game in one loop call.

## Notes from Claude in Chrome (probed 2026-12-21)

- Tabs: one tab group per session; `tabs_context_mcp(createIfEmpty)` returns `tabGroupId` + numeric `tabId`s; almost every call needs an explicit `tabId`; tabs you open you must close. Parachute keeps one "current tab" instead (`tab ID` switches), so most calls carry no id.
- `browser_batch`: sequential, stops at first error, coordinates refer to the screenshot taken before the batch. Parachute's `do` is always a batch, and later steps can use earlier results (`{expr}`), which a batch cannot.
- `screenshot scale`: output reports `0.4-scale view; coordinate frame 1272x681` (the laptop runs DPR 1.5, so image px, css px and device px all differ). Parachute forces DPR 1 and prints `shot 1264x705 s=0.5`.
- `javascript_tool` uses REPL semantics with top-level await: same as Parachute's `js`.
- Cost model there: every action is a model round trip and there is no way to store a repeated behaviour. That is what loops fix.
