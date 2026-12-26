#!/usr/bin/env python3
"""
MailX logo — single geometry source for the web mark, the Android adaptive-icon
layers, the 24dp status-bar glyph and the repo icon.

Coordinate space: the adaptive-icon 108x108 viewport. The mark is a white
line-art envelope (rounded body + V flap) centred on a violet gradient plate.
Every asset scales the same geometry, so the shipped vectors cannot drift.

Run: python3 docs/icon-concepts/generate.py
"""
from __future__ import annotations

import math
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
ANDROID_RES = ROOT / "apps" / "android" / "app" / "src" / "main" / "res"
WEB_PUBLIC = ROOT / "apps" / "web" / "public"
ASSETS = ROOT / "assets"

# ── Envelope geometry (108 viewport) ─────────────────────────────────────────
BODY = (30.0, 39.0, 48.0, 30.0, 7.0)  # x, y, w, h, corner radius
FLAP = ((32.5, 43.0), (54.0, 57.5), (75.5, 43.0))
STROKE = 4.5
CENTER = (54.0, 54.0)
SAFE_RADIUS = 33.0

# ── Palette (MailX accent ramp, packages/ui/src/tokens.css) ──────────────────
GRAD_START = "#C4B5FD"
GRAD_MID = "#8B5CF6"
GRAD_END = "#7C3AED"
INNER = "#FFFFFF"


def f(v: float) -> str:
    s = f"{round(v, 2):g}"
    return "0" if s == "-0" else s


def rrect_path(x: float, y: float, w: float, h: float, r: float) -> str:
    return (
        f"M{f(x + r)},{f(y)} h{f(w - 2 * r)} "
        f"a{f(r)},{f(r)} 0 0 1 {f(r)},{f(r)} v{f(h - 2 * r)} "
        f"a{f(r)},{f(r)} 0 0 1 {f(-r)},{f(r)} h{f(-(w - 2 * r))} "
        f"a{f(r)},{f(r)} 0 0 1 {f(-r)},{f(-r)} v{f(-(h - 2 * r))} "
        f"a{f(r)},{f(r)} 0 0 1 {f(r)},{f(-r)} z"
    )


def glyph(scale: float = 1.0, center: tuple[float, float] = CENTER) -> dict[str, object]:
    """Envelope body path, flap path and stroke width mapped into a target frame."""
    cx, cy = center

    def tx(x: float, y: float) -> tuple[float, float]:
        return (cx + (x - CENTER[0]) * scale, cy + (y - CENTER[1]) * scale)

    bx, by = tx(BODY[0], BODY[1])
    body = rrect_path(bx, by, BODY[2] * scale, BODY[3] * scale, BODY[4] * scale)
    (x1, y1), (x2, y2), (x3, y3) = (tx(px, py) for px, py in FLAP)
    flap = f"M{f(x1)},{f(y1)} L{f(x2)},{f(y2)} L{f(x3)},{f(y3)}"
    return {"body": body, "flap": flap, "stroke": STROKE * scale}


def safe_radius() -> float:
    x, y, w, h, _r = BODY
    half = STROKE / 2
    corners = [
        (x - half, y - half),
        (x + w + half, y - half),
        (x - half, y + h + half),
        (x + w + half, y + h + half),
    ]
    return max(math.hypot(px - CENTER[0], py - CENTER[1]) for px, py in corners)


def plate_defs(prefix: str = "") -> str:
    return f'''    <linearGradient id="{prefix}plate" x1="6" y1="4" x2="58" y2="62" gradientUnits="userSpaceOnUse">
      <stop stop-color="{GRAD_START}"/>
      <stop offset=".55" stop-color="{GRAD_MID}"/>
      <stop offset="1" stop-color="{GRAD_END}"/>
    </linearGradient>'''


def svg_tile(px: int = 64, viewbox: str = "0 0 64 64") -> str:
    """Rounded-square app tile with the envelope glyph."""
    g = glyph(scale=0.62, center=(32.0, 32.0))
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{px}" height="{px}" viewBox="{viewbox}" fill="none">
  <defs>
{plate_defs()}
  </defs>
  <rect x="2" y="2" width="60" height="60" rx="18" fill="url(#plate)"/>
  <rect x="3.2" y="3.2" width="57.6" height="57.6" rx="16.8" stroke="rgba(255,255,255,0.28)" stroke-width="2.4"/>
  <path d="{g['body']}" stroke="{INNER}" stroke-width="{f(g['stroke'])}" stroke-linejoin="round"/>
  <path d="{g['flap']}" stroke="{INNER}" stroke-width="{f(g['stroke'])}" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
'''


def master_svg(px: int = 512) -> str:
    """108-space master: full-bleed gradient plate + glow + centred envelope."""
    g = glyph()
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{px}" height="{px}" viewBox="0 0 108 108" fill="none">
  <defs>
    <linearGradient id="plate" x1="10" y1="8" x2="98" y2="100" gradientUnits="userSpaceOnUse">
      <stop stop-color="{GRAD_START}"/>
      <stop offset=".55" stop-color="{GRAD_MID}"/>
      <stop offset="1" stop-color="{GRAD_END}"/>
    </linearGradient>
    <radialGradient id="glow" cx="30" cy="24" r="70" gradientUnits="userSpaceOnUse">
      <stop stop-color="#FFFFFF" stop-opacity=".20"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="0" y="0" width="108" height="108" rx="27" fill="url(#plate)"/>
  <rect x="0" y="0" width="108" height="108" rx="27" fill="url(#glow)"/>
  <path d="{g['body']}" stroke="{INNER}" stroke-width="{f(g['stroke'])}" stroke-linejoin="round"/>
  <path d="{g['flap']}" stroke="{INNER}" stroke-width="{f(g['stroke'])}" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
'''


def android_vector(width: str, height: str, vw: float, vh: float, paths: str) -> str:
    return f'''<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="{width}"
    android:height="{height}"
    android:viewportWidth="{f(vw)}"
    android:viewportHeight="{f(vh)}">
{paths}
</vector>
'''


def glyph_paths_xml(g: dict[str, object]) -> str:
    return (
        f'    <path\n'
        f'        android:pathData="{g["body"]}"\n'
        f'        android:fillColor="#00000000"\n'
        f'        android:strokeColor="#FF{INNER.lstrip("#")}"\n'
        f'        android:strokeWidth="{f(g["stroke"])}"\n'
        f'        android:strokeLineJoin="round" />\n'
        f'    <path\n'
        f'        android:pathData="{g["flap"]}"\n'
        f'        android:fillColor="#00000000"\n'
        f'        android:strokeColor="#FF{INNER.lstrip("#")}"\n'
        f'        android:strokeWidth="{f(g["stroke"])}"\n'
        f'        android:strokeLineCap="round"\n'
        f'        android:strokeLineJoin="round" />'
    )


BACKGROUND_XML = f'''<?xml version="1.0" encoding="utf-8"?>
<!-- MailX adaptive-icon background: full-bleed violet gradient + soft glow.
     Colors come from the MailX token ramp in packages/ui/src/tokens.css. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:aapt="http://schemas.android.com/aapt"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path android:pathData="M0,0h108v108h-108z">
        <aapt:attr name="android:fillColor">
            <gradient
                android:type="linear"
                android:startX="10" android:startY="8"
                android:endX="98" android:endY="100"
                android:startColor="#FF{GRAD_START.lstrip("#")}"
                android:centerColor="#FF{GRAD_MID.lstrip("#")}"
                android:endColor="#FF{GRAD_END.lstrip("#")}" />
        </aapt:attr>
    </path>
    <path android:pathData="M-40,24 a70,70 0 1 0 140,0 a70,70 0 1 0 -140,0 z">
        <aapt:attr name="android:fillColor">
            <gradient
                android:type="radial"
                android:centerX="30" android:centerY="24"
                android:gradientRadius="70"
                android:startColor="#33FFFFFF"
                android:endColor="#00FFFFFF" />
        </aapt:attr>
    </path>
</vector>
'''

ADAPTIVE_XML = '''<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />
</adaptive-icon>
'''


def main() -> None:
    radius = safe_radius()
    if radius > SAFE_RADIUS:
        raise SystemExit(f"glyph escapes adaptive safe circle: {radius:.2f} > {SAFE_RADIUS}")

    icon = svg_tile(64)
    (ASSETS / "icon.svg").write_text(icon, encoding="utf-8")
    WEB_PUBLIC.mkdir(parents=True, exist_ok=True)
    (WEB_PUBLIC / "favicon.svg").write_text(icon, encoding="utf-8")

    here = HERE
    (here / "mailx-logo-master.svg").write_text(master_svg(512), encoding="utf-8")

    drawable = ANDROID_RES / "drawable"
    drawable.mkdir(parents=True, exist_ok=True)
    (drawable / "ic_launcher_background.xml").write_text(BACKGROUND_XML, encoding="utf-8")

    fg = glyph()
    (drawable / "ic_launcher_foreground.xml").write_text(
        android_vector("108dp", "108dp", 108, 108, glyph_paths_xml(fg)), encoding="utf-8"
    )
    (drawable / "ic_launcher_monochrome.xml").write_text(
        android_vector("108dp", "108dp", 108, 108, glyph_paths_xml(fg)), encoding="utf-8"
    )

    stat = glyph(scale=0.4167, center=(12.0, 12.0))
    (drawable / "ic_stat_mailx.xml").write_text(
        android_vector("24dp", "24dp", 24, 24, glyph_paths_xml(stat)), encoding="utf-8"
    )

    mipmap = ANDROID_RES / "mipmap-anydpi-v26"
    mipmap.mkdir(parents=True, exist_ok=True)
    for name in ("ic_launcher.xml", "ic_launcher_round.xml"):
        (mipmap / name).write_text(ADAPTIVE_XML, encoding="utf-8")

    # Runnable PNG previews when rsvg-convert is available.
    if shutil.which("rsvg-convert"):
        subprocess.run(
            ["rsvg-convert", "-w", "512", "-h", "512",
             str(here / "mailx-logo-master.svg"), "-o", str(here / "mailx-logo-master.png")],
            check=True,
        )
        subprocess.run(
            ["rsvg-convert", "-w", "256", "-h", "256",
             str(ASSETS / "icon.svg"), "-o", str(here / "mailx-icon-256.png")],
            check=True,
        )

    print(f"MailX logo generated. Envelope max radius {radius:.2f} <= safe circle {SAFE_RADIUS}")


if __name__ == "__main__":
    main()
