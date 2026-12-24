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

## Social images

In [social/](social/), all drawn by one page, [social/banners.html](social/banners.html):

| File | Size | Use |
|------|------|-----|
| `social-preview.png` | 1280x640 | GitHub social preview (repo Settings) and link cards |
| `square.png` | 1080x1080 | posts |
| `header.png` | 1500x500 | profile header |
| `readme-banner.png` | 1280x360 | top of the README |

Re-render one with headless Edge at its size plus 200 px of height, then crop: `msedge --headless=new --force-device-scale-factor=1 --window-size=1280,840 --screenshot=raw.png file:///.../banners.html#social` and `ffmpeg -i raw.png -vf crop=1280:640:0:0 social-preview.png`. The `#` names are `social`, `square`, `header`, `readme`. The speed figure is copied from the README: change both together.
