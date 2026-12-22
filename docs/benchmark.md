# Benchmark

Same task, same model (Sonnet), two fresh subagents, run one after the other: click a moving target 20 times with real mouse input (`test/game.html`; both may read `window.T()` for the target position). One run each, 2026-12-21.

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
