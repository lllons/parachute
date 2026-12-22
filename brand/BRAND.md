# Parachute

**Agents at the controls.**

The mark is the agent's pointer (white arrow) inside a click ring (mint): [logo.svg](logo.svg).

| Token | Hex | Use |
|-------|-----|-----|
| Ink | `#0B0F14` | background, logo tile |
| Panel | `#121923` | cards |
| Line | `#223042` | borders |
| Text | `#E6EDF3` | text |
| Muted | `#8B9BAD` | secondary text |
| Signal | `#3DFFA2` | agent is active: ring, tab banner, ok states (`#007A50` on light pages) |
| Amber | `#FFB020` | warnings |
| Stop | `#FF4D4F` | STOP, errors |

Wordmark: `PARACHUTE`, bold, letter-spacing .12em, system monospace. The in-page pointer stays white (black on light pages) with an `AGENT` tag so it is never mistaken for the user's.

Regenerate icons after editing the logo: screenshot it at 512 px with headless Edge (`--default-background-color=00000000`), then downscale with ffmpeg to `ext/icons/{16,48,128}.png` and wrap a 256 px copy as `parachute.ico`.
