# Commands

## The tool

`do(s)`: `s` is a script of commands separated by newline or `;`. Full cheat-sheet = [ref.txt](../ref.txt), which is also the tool description the agent sees.

```
key w+d 500; shot            hold W+D for 0.5 s, then a half-size screenshot
click {await js('T()')}      {expr} is replaced by its value before the command runs
px 300 150 400 150           -> #f7f7f7 #000000   (pixel colours from one capture, no image tokens)
js game.score                runs in the page
```

## Good and bad scripts

More in [examples.md](examples.md). Ready-made scripts: `packs`, `use NAME ARG` (see [packs/](../packs)).

Every call costs a model turn; commands inside one call cost milliseconds.

```
# bad: three calls, and the model looks at a picture in between
click 400 300
shot
click 500 300

# good: one call, waits for the page itself
click 400 300; waitfor await js('!!document.querySelector(".next")'); click 500 300; js document.title

# good: something that repeats runs without the model
loop jump every=30 : key space
```

## When something fails

A failed reply ends with `[code]` and what to do: `tab-closed`, `debugger-detached`, `waitfor-timeout`,
`browser-timeout`, `cross-origin-iframe`, `dialog-open`, `not-connected`, `page-load`, `bad-command`, `page-code`,
`stopped-by-user`.

```
why               last failure, what ran before it, loops that died
why jump          why that loop stopped
verbose; ...      add a timeline of this script to the reply
dry : key a; when false; key b     show what would run, send nothing
```

A loop that dies says so once, at the end of your next reply.

## Sequences and premade tools

A script already is a batch: commands run one after another and stop at the first error. Breaks and reuse:

```
key a; wait 200; key b           # one break
gap 100; key a; key b; click 5 5 # 100 ms between every following command
def reload : key r; wait 400     # save a premade script (no ': ...' = save the last script you ran)
gap 80; run aim reload aim; key e   # chain premade scripts and plain commands, in order
```

`run A B C` runs saved scripts once each, in order; they inherit `gap`, can call other scripts (8 deep max), and any `shot` inside returns its image. Saved scripts and loops share one list (`loops`). `start NAME` repeats a def as a loop.

## Several tabs at once

```
new a.example; new b.example     # each prints its tab id
@101 click 5 5; waitfor await js('window.done')
@202 key space; shot
```

Lines starting `@ID` open a section for that tab; the sections run at the same time, and commands before the first one run first. Each tab has its own pointer, held keys and cursor. A loop or trigger stays on the tab it was made on, so one per tab plays several games at once. Working on a tab does not bring it to the front (`tab ID` does).

A tab you already have open: `tab viewing` (the one you are looking at) or `tab words` from its title or URL. It stays where it is. Tabs Parachute opens itself go in their own tab group: green **AGENTWORKING** while it works, grey **AGENTDONE** when it stops.

## Waiting, data, dialogs

```
waitfor 5000 await js('!!window.ready')   # go on as soon as it is true, instead of guessing a wait
log coins {await js('game.score')}         # record a value (data/log.csv); `log` shows the latest
dialog | dialog accept | dialog dismiss    # a "Leave site?" or alert box: commands fail at once while it is open
stream off                                 # no live frame: every look captures afresh
dry aim                                    # print what a saved script would do, send nothing
```

No browser call can hang longer than 8 s (`PARACHUTE_TIMEOUT`).

## See, react, wake

```
read 835 80 150 48                                          # text in a box: "171.8M  3.8 M/min"
waitfor 600000 num(await read(835,80,150,48)) > 200e6       # one call, however long: it returns when true
waitfor 30000 await still(1000)                             # the screen (or a box) stopped moving
on buy every=500 await near(740,350,'#e4b53a') :: click 743 349   # fires by itself, highest pri first
on | off buy | off
```

Triggers act only between their tab's scripts and during their `waitfor`, only on the tab they were made on, and STOP removes them. Each look uses the live frame the extension holds; a point under the agent cursor is captured afresh with the cursor hidden.

## Loops (the point)

Do something, then turn it into a loop that runs on the daemon at full speed, without the model in the way:

```
key space; wait 20            # try it once
loop jump every=30            # no ': ...' = loop the last script you ran
loop dino every=20 : when (await px(300,150))!='#ffffff'; key space    # reflex: only act when the pixel changes
loops                         # status: running, iterations, last output, errors
stop dino | start dino | run dino | rm dino | stop
```

Loops live in the daemon (survive between agent calls and sessions, saved in `loops.json`, not auto-started). A loop never opens a tab: if its tab goes away it stops with an error. `when EXPR` skips the iteration if falsy, `until EXPR` ends the loop if truthy, `S` is shared state, `n` the iteration. An error stops that loop and shows in `loops`.
