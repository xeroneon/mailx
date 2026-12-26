# MailX brand — envelope mark rules

The MailX mark is a single white line-art envelope on the violet accent-gradient
rounded plate. One geometry source (`docs/icon-concepts/generate.py`, 108-unit
adaptive-icon space) produces every asset, so the web logo, favicon, launcher
icon, themed icon, status-bar glyph and repo icon cannot drift.

## The mark

- **Plate:** rounded square, `rx 18` on the 64 web tile; full-bleed on the
  Android adaptive background. Gradient from the MailX tokens: `#C4B5FD →
  #8B5CF6 → #7C3AED` (accent ramp, 135°), plus a soft top-left radial glow.
- **Glyph:** a rounded-rectangle envelope body (`x 30, y 39, 48×30, r 7` on the
  108 grid) plus a V flap from `(32.5,43)` to `(54,57.5)` to `(75.5,43)`,
  white stroke `4.5`, round caps/joins. Always stroke the shape — never fill
  it — so the violet plate reads as the inside of the envelope.
- **Safe circle:** adaptive-icon ink stays inside the 66dp safe circle (centre
  54,54, r 33); measured max radius is 31.44.
- **Monochrome layer:** identical geometry as white strokes; the launcher
  tints it, so no gradients/alpha there.
- **Status-bar / notification icon:** `ic_stat_mailx.xml`, 24dp white alpha
  mask (same geometry at 0.4167 scale, centred at 12,12).
- **No letter monogram, no paper/folder-grid clichés, no other colours.**
  Don't hand-tune coordinates — edit `generate.py` and re-run.

## Assets produced (re-run `python3 docs/icon-concepts/generate.py`)

| Asset | Path |
|---|---|
| Geometry generator + master | `docs/icon-concepts/generate.py`, `mailx-logo-master.svg` (+ `.png` via rsvg) |
| Repo/README icon | `assets/icon.svg` |
| Favicon | `apps/web/public/favicon.svg` |
| Android adaptive icon | `apps/android/app/src/main/res/drawable/ic_launcher_{background,foreground,monochrome}.xml` + `mipmap-anydpi-v26/ic_launcher{,_round}.xml` |
| Android status-bar icon | `apps/android/app/src/main/res/drawable/ic_stat_mailx.xml` |

## Android icon rules (applied)

- 108×108 adaptive viewport, full-bleed gradient background vector, foreground
  glyph inside the 66dp safe circle, monochrome layer wired in both mipmap XMLs.
- `values/colors.xml` holds only the `ic_launcher_background` fallback colour and
  the dark window background (`#09090D`).
- `values/themes.xml` uses `Theme.MailX` (window/status/nav bars = `mailx_window`).
- Palette comes from MailX tokens — no AOSP blue.
