# Good and bad scripts

One rule: **every call costs a model turn (seconds); a command inside a call costs milliseconds.** Put the whole plan,
including the waiting and the checking, into one call. `packs` lists ready-made scripts: look there first.

## Wait on the page, not on a guess

```
# bad: guesses, then looks, then maybe guesses again
click 400 300; wait 3000; shot

# good: goes on the moment it is true, fails loudly if it never is
click 400 300; waitfor await js('!!document.querySelector(".done")'); click 500 300
```

## Read text, not pictures

```
# bad: a picture costs tokens, and the model has to read numbers off it
shot 1

# good: exact values, a few tokens
js document.querySelector('.score').textContent
read 835 80 150 48                  # for canvas games, where there is no DOM text
```

## Repeat without the model

```
# bad: one call per press, forever
key space          (call)
key space          (call)

# good: runs on its own at full speed, and stops by itself
loop jump every=30 : key space
loop jump every=30 : until await js('window.dead'); key space
```

## React to changes with a trigger

```
# bad: the model polls
shot               (call)
shot               (call)

# good: fires by itself between your calls and during waitfor (not during `wait`)
on buy every=500 await near(740,350,'#e4b53a') :: click 743 349
use watch {"watch":".price","click":"#buy"}
```

## Many tabs at once

```
# bad: one page after another, one call each
go https://a.example; js document.title          (call)
go https://b.example; js document.title          (call)

# good: one call, the pages load side by side
@new
go https://a.example
use scrape {"title":"h1","price":".price"}
close
@new
go https://b.example
use scrape {"title":"h1","price":".price"}
close
```

## Forms

```
# bad: a call per field
click 200 100; type Ada          (call)
click 200 140; type 555-0100     (call)

# good: one call, by selector
use fill {"#name":"Ada","#phone":"555-0100","#terms":true,"submit":"button[type=submit]"}

# good, when real key presses matter: one call, tab between fields
click 200 100; type Ada; key tab; type 555-0100; key enter
```

## Get positions from the page, don't eyeball them

```
# bad: coordinates guessed from a screenshot, stale after the page scrolls
click 412 287

# good: asked from the page at the moment of the click
click {await js('(r=>(r.x+r.width/2)+" "+(r.y+r.height/2))(document.querySelector("#go").getBoundingClientRect())')}
```

## Keep what you will run again

```
# bad: writing the same ten lines in every session
def reload : key r; waitfor await js('!document.hidden')
run reload reload
# good: and for common jobs, start from a pack
use cookie
```

## When it fails, ask why before retrying

```
# bad: send the same script again
# good:
why                      last failure, what ran before it, loops that died
dry : key a; click 5 5   show what a script would do, send nothing
verbose; ...             add a timeline to the reply
```
