# MailX brand — Space Glow "Nebula Envelope"

The MailX mark is a white neon-outline envelope with a translucent violet glass
fill and a soft violet glow, floating on a deep-space plate with a
violet/indigo nebula, a 12-star field and four-point sparkles. One geometry
source (`docs/icon-concepts/generate.py`, 108-unit adaptive-icon space) produces
every asset, so the web mark, favicons, PWA icons, launcher icon, themed
monochrome icon, status-bar glyph and repo icon cannot drift.

## The mark

- **Plate:** deep-space gradient `#151033 → #0B071A → #04030A` (6,4 → 102,104),
  rounded `rx 27` on web/favicon tiles, full-bleed on PWA/apple-touch PNGs and
  Android adaptive layers.
- **Nebula:** four soft radial ellipses — lavender `#A78BFA` .22 at centre
  (54,53 r48/44), violet `#7C3AED` .50 top-right (79,20 r38/30), indigo
  `#4F46E5` .30 bottom-left (19,87 r38/34), magenta `#C084FC` .18 bottom-right
  (88,84 r22/20) — plus a rotated subtle galaxy band (`#C4B5FD` .08).
- **Starfield:** 12 white dots (r .45–.65, opacity .35–.65) and four 4-point
  sparkles (inner ratio .26) around the edges; one extra sparkle at (76,30)
  r 3.2 with a soft halo sits over the envelope's top-right corner.
- **Envelope:** rounded body `x 29, y 35, 50×38, r 7`, V flap from
  `(33,39.5) → (54,56) → (75,39.5)`. Crisp white stroke `4.4`, round joins. Fill
  is a translucent violet glass gradient (`A400 .58 → A600 .42 → A800 .36`).
  Two SVG glow underlays sit behind it: `A500` stroke width 8 blurred 2.8 at .72
  and `A200` stroke width 5 blurred 1.1 at .5.
- **Safe circle:** the crisp glyph core measures max radius **30.90** on the
  66dp safe circle (centre 54,54 r 33) by 6× raster QA. Nebula, stars, sparkles
  and the glow underlays are decorative background layers.
- **Palette:** only MailX accents (`#A78BFA` `#8B5CF6` `#7C3AED` `#6D28D9`
  `#5B21B6` `#4C1D95`, plus cool indigo `#4F46E5` / `#C084FC` nebula tints);
  no AOSP blue.

## Assets produced (re-run `python3 docs/icon-concepts/generate.py`)

| Asset | Path |
|---|---|
| Geometry generator + master | `docs/icon-concepts/generate.py`, `mailx-logo-master.svg` (+ `.png` via rsvg), `mailx-icon-256.png` |
| Repo/README icon | `assets/icon.svg` (108 viewBox, rounded tile, 64 px) |
| Web favicon | `apps/web/public/favicon.svg`, `favicon-16x16.png`, `favicon-32x32.png` |
| Web PWA / iOS icons | `apps/web/public/icon-192.png`, `icon-512.png`, `apple-touch-icon.png` (opaque full-bleed) |
| Android adaptive icon | `apps/android/app/src/main/res/drawable/ic_launcher_{background,foreground,monochrome}.xml` + `mipmap-anydpi-v26/ic_launcher{,_round}.xml` |
| Android status-bar icon | `apps/android/app/src/main/res/drawable/ic_stat_mailx.xml` (24dp, scale .40, stroke 1.76) |
| Android fallback colour | `values/colors.xml` `ic_launcher_background = #FF0B071A` |
| In-app Compose mark | `apps/android/app/src/main/java/dev/xeroneon/mailx/ui/components/Controls.kt` `LogoMark` |

## Android icon rules (applied)

- 108×108 adaptive viewport; `ic_launcher_background.xml` carries the full-bleed
  deep-space plate (linear gradient) plus the nebula/starfield/sparkles, scaled
  by 2/3 about (54,54) into the centre 72 units the launcher actually renders.
- `ic_launcher_foreground.xml` holds the envelope glow strokes (widths
  8→5.33 / 5→3.33), the translucent violet gradient fill and the crisp white
  outline (4.4→2.93), also scaled into the centre 72 so the masked launcher tile
  matches the web tile composition. Vector drawables cannot run SVG blur
  filters, so the glow is approximated with layered translucent strokes.
- `ic_launcher_monochrome.xml` is the same white envelope outline (single alpha
  mask) wired in both mipmap XMLs.
- `ic_stat_mailx.xml` is a 24dp white alpha-mask envelope (`scale .40` centred
  at 12,12, stroke 1.76) for the notification shade.
- `minSdk 26` means adaptive XML is the only launcher set; no legacy mipmap PNGs
  exist. Do not add stale qualified `drawable-v24` duplicates.

## Web notes

- `apps/web/src/routes/__root.tsx` links the SVG favicon, 32/16 PNG favicons,
  manifest and apple-touch-icon; the header/auth logos reuse `/favicon.svg`.
- PWA service-worker cache keys are `mailx-*-v4` (bumped with the new icon
  set); `sw.js?v=4` is the registration URL. Precache includes both favicon PNGs.
- `offline.html` uses the `/favicon.svg` image instead of the old ✉ glyph.

## Verification

- `python3 docs/icon-concepts/generate.py` prints the safe-circle radius
  (currently 30.90 ≤ 33) and fails if the glyph escapes.
- Web PNGs `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` are asserted
  fully opaque (min alpha 255).
- Web build and Android debug compile: `pnpm check` / `./gradlew :app:assembleDebug`
  (resources compile checks the vector XML and aapt gradients).
- Vision review of the chosen concept (S1) and alternates lives in
  `docs/icon-concepts/space-glow/`; the applied mark is `S1-nebula-envelope`.
