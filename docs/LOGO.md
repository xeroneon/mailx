# MailX brand — Paper Signal

The MailX mark is **Paper Signal**: a carbon-ink chamfered slab carrying a
paper-white envelope, a lime seal sticker and a diagonal acid-lime ink wedge on
warm paper. It is the icon expression of the Graphic Realism / Paper Signal UI.
One geometry source (`docs/icon-concepts/generate.py`, 108-unit adaptive space)
produces every asset, so the web mark, favicons, PWA icons, launcher icon,
themed monochrome icon, status-bar glyph and repo icon cannot drift.

## The mark

- **Paper:** `#F0EFE8` full-bleed background (web tile `rx 22`; full-bleed on
  PWA / apple-touch and Android adaptive layers).
- **Lime ink wedge:** lower-right half — `M108,0 V108 H0 Z` — the diagonal
  passes through the icon centre (x+y=108) so the circular launcher crop stays
  balanced; it peeks through the slab chamfers.
- **Slab:** 56×56 carbon-ink `#0A0B09` octagon with 14-unit chamfers on all four
  corners — `M40,26 H68 L82,40 V68 L68,82 H40 L26,68 V40 Z`. The dark glyph is
  scaled ×0.93 about (54,54) so it breathes inside the Android mask.
- **Envelope:** paper-white `#FBFAF4` body `(38,44,32×22)`, ink flap
  `(38.8,45.4) → (54,57) → (69.2,45.4)` stroke 2.6.
- **Seal sticker:** lime `#C8FF14` circle at (72,72), r 5.2, 1.5 ink outline,
  with a 2.1 ink plus (5.0 long) — the “signal” accent; it survives down to 32px
  while the plus becomes a dot at 16px.
- **Safe circle:** the crisp slab glyph measures max radius **29.18** on the
  66dp safe circle (centre 54,54 r 33) by 6× raster QA.

## Assets produced (re-run `python3 docs/icon-concepts/generate.py`)

| Asset | Path |
|---|---|
| Geometry generator + master | `docs/icon-concepts/generate.py`, `mailx-logo-master.svg` (+ `.png` via rsvg), `mailx-icon-256.png` |
| Concept sheet | `docs/icon-concepts/paper-signal/mailx-paper-signal-sheet.svg/.png` |
| Repo/README icon | `assets/icon.svg` (108 viewBox, rounded tile, 64 px) |
| Web favicon | `apps/web/public/favicon.svg`, `favicon-16x16.png`, `favicon-32x32.png` |
| Web PWA / iOS icons | `apps/web/public/icon-192.png`, `icon-512.png`, `apple-touch-icon.png` (opaque full-bleed) |
| Android adaptive icon | `apps/android/app/src/main/res/drawable/ic_launcher_{background,foreground,monochrome}.xml` + `mipmap-anydpi-v26/ic_launcher{,_round}.xml` |
| Android status-bar icon | `apps/android/app/src/main/res/drawable/ic_stat_mailx.xml` (24dp envelope, stroke 1.5) |
| Android fallback colour | `values/colors.xml` `ic_launcher_background = #FFF0EFE8` (launcher), `mailx_window = #FF0A0B09` (legacy Compose window until the Android screens are rethemed) |
| In-app Compose mark | `apps/android/app/src/main/java/dev/xeroneon/mailx/ui/components/Controls.kt` `LogoMark` |

## Android icon rules (applied)

- 108×108 adaptive viewport: the foreground art is authored at native 108
  coordinates and already lives inside the centre 72 crop (slab 26..82, ×0.93),
  so no 2/3 scaling is applied. `ic_launcher_background.xml` carries the paper
  + lime wedge full-bleed.
- `ic_launcher_foreground.xml` holds the ink slab, paper envelope, ink flap,
  lime seal + ink plus, wrapped in a `<group>` pivot 54 / scale 0.93.
- `ic_launcher_monochrome.xml` is the same geometry as white outlines (single
  alpha mask) wired in both mipmap XMLs.
- `ic_stat_mailx.xml` is a 24dp white envelope + flap (scale 0.42 about the
  envelope centre, stroke 1.5) for the notification shade.
- `minSdk 26` means adaptive XML is the only launcher set; no legacy mipmap PNGs.

## Web notes

- `apps/web/src/routes/__root.tsx` links the SVG favicon, 32/16 PNG favicons,
  manifest, apple-touch-icon and the Paper Signal stylesheet.
- PWA service-worker cache keys are `mailx-*-v5` (bumped with the new icon and
  font set); `sw.js?v=5` is the registration URL. Precache includes both favicon
  PNGs and the self-hosted fonts in `apps/web/public/fonts/`.
- `offline.html` uses the Paper Signal palette and `/favicon.svg`.

## Verification

- `python3 docs/icon-concepts/generate.py` prints the safe-circle radius
  (currently 29.18 ≤ 33) and fails if the slab escapes; all vector XML parses.
- Web PNGs `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` are asserted
  fully opaque (min alpha 255).
- Web build and Android debug compile: `pnpm check` / `./gradlew :app:assembleDebug`.
- Vision review of the concept sheet lives in
  `docs/icon-concepts/paper-signal/`.
