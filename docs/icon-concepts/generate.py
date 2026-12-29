#!/usr/bin/env python3
"""
MailX logo — single geometry source for the web mark, the Android adaptive-icon
layers, the 24dp status-bar glyph and the repo icon.

Coordinate space: the adaptive-icon 108x108 viewport. The mark is the chosen
"Space Glow — S1 Nebula Envelope": a white neon-outline envelope with a
translucent violet fill and a soft violet glow on a deep-space plate with a
violet/indigo nebula, starfield and four-point sparkles.

Gradient/filter coordinates below are in the 108 viewport. The Android adaptive
layers store the whole 108 art scaled by 2/3 about (54,54) (i.e. inside the
centre 72 units the launcher actually renders); the background base gradient
still fills all 108 for bleed.

Run: python3 docs/icon-concepts/generate.py
"""
from __future__ import annotations

import math
import shutil
import struct
import subprocess
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
ANDROID_RES = ROOT / "apps" / "android" / "app" / "src" / "main" / "res"
WEB_PUBLIC = ROOT / "apps" / "web" / "public"
ASSETS = ROOT / "assets"

# ── Space Glow — S1 Nebula Envelope geometry (108 viewport) ──────────────────
ENV_BODY = (29.0, 35.0, 50.0, 38.0, 7.0)  # x, y, w, h, corner radius
ENV_FLAP = ((33.0, 39.5), (54.0, 56.0), (75.0, 39.5))
STROKE = 4.4
CENTER = (54.0, 54.0)
SAFE_RADIUS = 33.0

# ── Palette (MailX accents, packages/ui/src/tokens.css) ──────────────────────
A200 = "#DDD6FE"
A300 = "#C4B5FD"
A400 = "#A78BFA"
A500 = "#8B5CF6"
A600 = "#7C3AED"
A700 = "#6D28D9"
A800 = "#5B21B6"
A900 = "#4C1D95"
PLATE_TOP, PLATE_MID, PLATE_BOTTOM = "#151033", "#0B071A", "#04030A"
INDIGO = "#4F46E5"
MAGENTA = "#C084FC"

STARS = [
    (18, 18, 0.6, 0.55), (29, 27, 0.45, 0.40), (36, 12, 0.65, 0.65),
    (66, 12, 0.5, 0.45), (86, 20, 0.6, 0.55), (94, 40, 0.45, 0.40),
    (14, 46, 0.55, 0.45), (88, 60, 0.6, 0.55), (79, 77, 0.45, 0.40),
    (70, 90, 0.55, 0.45), (40, 86, 0.45, 0.35), (22, 92, 0.55, 0.40),
]
BG_SPARKLES = [(80, 17, 3.1), (15, 36, 2.2), (89, 73, 1.9), (63, 90, 1.4)]
CORNER_SPARKLE = (76.0, 30.0, 3.2)  # glow copy uses 4.2

# Nebula ellipses: (cx, cy, rx, ry, color, opacity)
NEBULAE = [
    (54.0, 53.0, 48.0, 44.0, A400, 0.22, "nebC"),
    (79.0, 20.0, 38.0, 30.0, A600, 0.50, "nebV"),
    (19.0, 87.0, 38.0, 34.0, INDIGO, 0.30, "nebB"),
    (88.0, 84.0, 22.0, 20.0, MAGENTA, 0.18, "nebM"),
]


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


def ellipse_path(cx: float, cy: float, rx: float, ry: float) -> str:
    return (f"M{f(cx - rx)},{f(cy)} a{f(rx)},{f(ry)} 0 1 0 {f(2 * rx)},0 "
            f"a{f(rx)},{f(ry)} 0 1 0 {f(-2 * rx)},0 z")


def sparkle_path(cx: float, cy: float, s: float) -> str:
    k = 0.26
    pts = [
        (cx, cy - s), (cx + s * k, cy - s * k), (cx + s, cy), (cx + s * k, cy + s * k),
        (cx, cy + s), (cx - s * k, cy + s * k), (cx - s, cy), (cx - s * k, cy - s * k),
    ]
    return "M" + " L".join(f"{f(x)},{f(y)}" for x, y in pts) + " Z"


def body_path() -> str:
    return rrect_path(*ENV_BODY)


def flap_path() -> str:
    pts = [f"{f(x)},{f(y)}" for x, y in ENV_FLAP]
    return f"M{pts[0]} L{pts[1]} L{pts[2]}"


def argb(color: str, opacity: float = 1.0) -> str:
    rgb = color.lstrip("#").upper()
    a = round(max(0.0, min(1.0, opacity)) * 255)
    return f"#{a:02X}{rgb}"


# ── Raster safe-zone QA (pure stdlib PNG decoder) ────────────────────────────

def decode_png(data: bytes) -> tuple[int, int, bytearray]:
    assert data[:8] == b"\x89PNG\r\n\x1a\n", "not a PNG"
    pos, w, h, bpp, idat = 8, 0, 0, 4, bytearray()
    while pos < len(data):
        ln, ctype = struct.unpack(">I4s", data[pos:pos + 8])
        chunk = data[pos + 8:pos + 8 + ln]
        pos += 12 + ln
        if ctype == b"IHDR":
            w, h, depth, color, _c, _flt, interlace = struct.unpack(">IIBBBBB", chunk)
            assert depth == 8 and interlace == 0, "unsupported PNG"
            bpp = {0: 1, 2: 3, 4: 2, 6: 4}[color]
        elif ctype == b"IDAT":
            idat += chunk
        elif ctype == b"IEND":
            break
    raw = zlib.decompress(bytes(idat))
    stride = w * bpp
    out = bytearray(h * stride)
    prev = bytearray(stride)
    p = 0
    for y in range(h):
        ft = raw[p]; p += 1
        row = bytearray(raw[p:p + stride]); p += stride
        if ft == 1:
            for i in range(bpp, stride):
                row[i] = (row[i] + row[i - bpp]) & 0xFF
        elif ft == 2:
            for i in range(stride):
                row[i] = (row[i] + prev[i]) & 0xFF
        elif ft == 3:
            for i in range(stride):
                a = row[i - bpp] if i >= bpp else 0
                row[i] = (row[i] + ((a + prev[i]) >> 1)) & 0xFF
        elif ft == 4:
            for i in range(stride):
                a = row[i - bpp] if i >= bpp else 0
                b = prev[i]; c = prev[i - bpp] if i >= bpp else 0
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                row[i] = (row[i] + pr) & 0xFF
        out[y * stride:(y + 1) * stride] = row
        prev = row
    return w, h, out


def png_max_radius(png_path: Path, scale_to_108: float = 6.0) -> float:
    w, h, px = decode_png(png_path.read_bytes())
    bpp = len(px) // (w * h)
    cx = cy = w / 2.0
    max_r = 0.0
    for y in range(h):
        base = y * w * bpp
        dy = (y + 0.5) - cy
        for x in range(w):
            if px[base + x * bpp + (bpp - 1)] > 8:
                r = ((x + 0.5 - cx) ** 2 + dy ** 2) ** 0.5
                if r > max_r:
                    max_r = r
    return max_r / (w / 108.0) / (scale_to_108 / 6.0)


def png_alpha_min(png_path: Path) -> int:
    w, h, px = decode_png(png_path.read_bytes())
    bpp = len(px) // (w * h)
    if bpp == 3:  # rsvg-convert emits RGB (no alpha channel) for opaque art
        return 255
    return min(px[i * bpp + bpp - 1] for i in range(w * h))


# ── SVG (web tile + master) ──────────────────────────────────────────────────

def svg_defs(prefix: str = "") -> str:
    p = prefix
    nebulae = "\n".join(
        f'''    <radialGradient id="{p}{gid}" cx=".5" cy=".5" r=".52">
      <stop stop-color="{color}" stop-opacity="{f(opacity)}"/>
      <stop offset="1" stop-color="{color}" stop-opacity="0"/>
    </radialGradient>'''
        for _cx, _cy, _rx, _ry, color, opacity, gid in NEBULAE
    )
    return f'''    <linearGradient id="{p}plate" x1="6" y1="4" x2="102" y2="104" gradientUnits="userSpaceOnUse">
      <stop stop-color="{PLATE_TOP}"/>
      <stop offset=".5" stop-color="{PLATE_MID}"/>
      <stop offset="1" stop-color="{PLATE_BOTTOM}"/>
    </linearGradient>
{nebulae}
    <linearGradient id="{p}band" x1="0" y1="54" x2="108" y2="54" gradientUnits="userSpaceOnUse">
      <stop stop-color="{A300}" stop-opacity="0"/>
      <stop offset=".5" stop-color="{A300}" stop-opacity=".08"/>
      <stop offset="1" stop-color="{A300}" stop-opacity="0"/>
    </linearGradient>
    <filter id="{p}blurBig" filterUnits="userSpaceOnUse" x="0" y="0" width="108" height="108">
      <feGaussianBlur stdDeviation="2.8"/>
    </filter>
    <filter id="{p}blurMid" filterUnits="userSpaceOnUse" x="0" y="0" width="108" height="108">
      <feGaussianBlur stdDeviation="1.1"/>
    </filter>
    <linearGradient id="{p}envFill" x1="29" y1="35" x2="79" y2="73" gradientUnits="userSpaceOnUse">
      <stop stop-color="{A400}" stop-opacity=".58"/>
      <stop offset=".55" stop-color="{A600}" stop-opacity=".42"/>
      <stop offset="1" stop-color="{A800}" stop-opacity=".36"/>
    </linearGradient>'''


def svg_art(prefix: str = "", full_bleed: bool = False, inset: bool = False) -> str:
    p = prefix
    start = 2 if inset else 0
    rx = "" if full_bleed else ' rx="27"'
    clip = (
        f'    <clipPath id="{p}tileClip"><rect x="{start}" y="{start}" '
        f'width="{108 - 2 * start}" height="{108 - 2 * start}"{rx}/></clipPath>\n'
        if not full_bleed else ""
    )
    stars = "\n".join(
        f'    <circle cx="{f(cx)}" cy="{f(cy)}" r="{f(r)}" fill="#FFFFFF" fill-opacity="{f(op)}"/>'
        for cx, cy, r, op in STARS
    )
    bg_sparks = "\n".join(
        f'    <path d="{sparkle_path(cx, cy, s)}" fill="#FFFFFF" fill-opacity=".95"/>'
        for cx, cy, s in BG_SPARKLES
    )
    cs_cx, cs_cy, cs_s = CORNER_SPARKLE
    if full_bleed:
        plate_rect = '    <rect x="-2" y="-2" width="112" height="112" fill="url(#' + p + 'plate)"/>'
    else:
        plate_rect = (f'    <rect x="{start}" y="{start}" width="{108 - 2 * start}" '
                      f'height="{108 - 2 * start}"{rx} fill="url(#{p}plate)"/>')
    body = f'''  <defs>
{svg_defs(p)}
{clip}  </defs>
  <g{" clip-path=\"url(#" + p + "tileClip)\"" if clip else ""}>
{plate_rect}
    <ellipse cx="54" cy="54" rx="72" ry="19" transform="rotate(-30 54 54)" fill="url(#{p}band)"/>
    <ellipse cx="54" cy="53" rx="48" ry="44" fill="url(#{p}nebC)"/>
    <ellipse cx="79" cy="20" rx="38" ry="30" fill="url(#{p}nebV)"/>
    <ellipse cx="19" cy="87" rx="38" ry="34" fill="url(#{p}nebB)"/>
    <ellipse cx="88" cy="84" rx="22" ry="20" fill="url(#{p}nebM)"/>
{stars}
{bg_sparks}
    <g fill="none" stroke="{A500}" stroke-width="8" stroke-linejoin="round" stroke-linecap="round" opacity=".72" filter="url(#{p}blurBig)">
      <path d="{body_path()}"/>
      <path d="{flap_path()}"/>
    </g>
    <g fill="none" stroke="{A200}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round" opacity=".5" filter="url(#{p}blurMid)">
      <path d="{body_path()}"/>
      <path d="{flap_path()}"/>
    </g>
    <path d="{body_path()}" fill="url(#{p}envFill)" stroke="#FFFFFF" stroke-width="4.4" stroke-linejoin="round"/>
    <path d="{flap_path()}" fill="none" stroke="#FFFFFF" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"/>
    <g filter="url(#{p}blurMid)" opacity=".85">
      <path d="{sparkle_path(cs_cx, cs_cy, cs_s + 1.0)}" fill="#FFFFFF" fill-opacity=".95"/>
    </g>
    <path d="{sparkle_path(cs_cx, cs_cy, cs_s)}" fill="#FFFFFF" fill-opacity=".95"/>
  </g>'''
    return body


def svg_tile(px: int = 64) -> str:
    """Rounded app tile used for favicon.svg and assets/icon.svg."""
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{px}" height="{px}" viewBox="0 0 108 108" fill="none">
{svg_art(inset=True)}
</svg>
'''


def master_svg(px: int = 512) -> str:
    """108-space master preview: rounded tile art on transparent corners."""
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{px}" height="{px}" viewBox="0 0 108 108" fill="none">
{svg_art()}
</svg>
'''


def full_bleed_svg(px: int = 512) -> str:
    """Opaque full-bleed square for maskable / apple-touch PNGs."""
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{px}" height="{px}" viewBox="0 0 108 108" fill="none">
{svg_art(full_bleed=True)}
</svg>
'''


# ── Android VectorDrawable generation ────────────────────────────────────────

def scale_pt(x: float, y: float, s: float) -> tuple[float, float]:
    return (CENTER[0] + (x - CENTER[0]) * s, CENTER[1] + (y - CENTER[1]) * s)


def android_vector(width: str, height: str, vw: float, vh: float, body: str) -> str:
    return f'''<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:aapt="http://schemas.android.com/aapt"
    android:width="{width}"
    android:height="{height}"
    android:viewportWidth="{f(vw)}"
    android:viewportHeight="{f(vh)}">
{body}
</vector>
'''


def android_scaled_glyph(s: float) -> tuple[str, str, float]:
    bx, by, bw, bh, br = ENV_BODY
    x, y = scale_pt(bx, by, s)
    body = rrect_path(x, y, bw * s, bh * s, br * s)
    (x1, y1), (x2, y2), (x3, y3) = (scale_pt(px, py, s) for px, py in ENV_FLAP)
    flap = f"M{f(x1)},{f(y1)} L{f(x2)},{f(y2)} L{f(x3)},{f(y3)}"
    return body, flap, STROKE * s


# Adaptive layers live on 108 canvas but only the centre 72 units are shown:
# store the full 108 art scaled by 2/3 about (54,54) so the launcher shows the
# same composition as the web tile. Background base gradient stays full-bleed.
ADAPTIVE_S = 2.0 / 3.0


def android_background_xml() -> str:
    s = ADAPTIVE_S
    paths: list[str] = []
    # Full-bleed base plate gradient, coordinates scaled with the art so the
    # centre-72 crop matches the web tile's gradient; bleed clamps to the dark stops.
    g1 = scale_pt(6, 4, s)
    g2 = scale_pt(102, 104, s)
    paths.append(f'''    <path android:pathData="M0,0h108v108h-108z">
        <aapt:attr name="android:fillColor">
            <gradient
                android:type="linear"
                android:startX="{f(g1[0])}" android:startY="{f(g1[1])}"
                android:endX="{f(g2[0])}" android:endY="{f(g2[1])}"
                android:startColor="#FF{PLATE_TOP.lstrip('#')}"
                android:centerColor="#FF{PLATE_MID.lstrip('#')}"
                android:endColor="#FF{PLATE_BOTTOM.lstrip('#')}" />
        </aapt:attr>
    </path>''')
    # Nebulae, scaled into the centre 72.
    for cx, cy, rx, ry, color, opacity, _gid in NEBULAE:
        scx, scy = scale_pt(cx, cy, s)
        paths.append(f'''    <path android:pathData="{ellipse_path(scx, scy, rx * s, ry * s)}">
        <aapt:attr name="android:fillColor">
            <gradient
                android:type="radial"
                android:centerX="{f(scx)}" android:centerY="{f(scy)}"
                android:gradientRadius="{f(max(rx, ry) * s)}"
                android:startColor="{argb(color, opacity)}"
                android:endColor="{argb(color, 0.0)}" />
        </aapt:attr>
    </path>''')
    # Starfield + four-point sparkles, also scaled into the centre 72.
    for cx, cy, r, op in STARS:
        scx, scy = scale_pt(cx, cy, s)
        paths.append(f'    <path android:pathData="{ellipse_path(scx, scy, r * s, r * s)}" android:fillColor="{argb("#FFFFFF", op)}" />')
    for cx, cy, size in BG_SPARKLES:
        scx, scy = scale_pt(cx, cy, s)
        paths.append(f'    <path android:pathData="{sparkle_path(scx, scy, size * s)}" android:fillColor="{argb("#FFFFFF", 0.95)}" />')
    cs_cx, cs_cy, cs_s = CORNER_SPARKLE
    scx, scy = scale_pt(cs_cx, cs_cy, s)
    paths.append(f'    <path android:pathData="{sparkle_path(scx, scy, (cs_s + 1.0) * s)}" android:fillColor="{argb("#FFFFFF", 0.22)}" />')
    paths.append(f'    <path android:pathData="{sparkle_path(scx, scy, cs_s * s)}" android:fillColor="{argb("#FFFFFF", 0.95)}" />')
    return android_vector(
        "108dp", "108dp", 108, 108,
        "<!-- Deep-space plate: violet/indigo nebula, starfield and sparkles (scaled into the centre 72). -->\n"
        + "\n".join(paths),
    )


def android_foreground_xml() -> str:
    s = ADAPTIVE_S
    body, flap, stroke = android_scaled_glyph(s)
    grad_start = scale_pt(29, 35, s)
    grad_end = scale_pt(79, 73, s)
    return android_vector("108dp", "108dp", 108, 108, f'''    <!-- Violet neon glow layers (soft outer, softer inner) -->
    <path
        android:pathData="{body}"
        android:fillColor="#00000000"
        android:strokeColor="{argb(A500, 0.72)}"
        android:strokeWidth="{f(8 * s)}"
        android:strokeLineJoin="round"
        android:strokeLineCap="round" />
    <path
        android:pathData="{flap}"
        android:fillColor="#00000000"
        android:strokeColor="{argb(A500, 0.72)}"
        android:strokeWidth="{f(8 * s)}"
        android:strokeLineJoin="round"
        android:strokeLineCap="round" />
    <path
        android:pathData="{body}"
        android:fillColor="#00000000"
        android:strokeColor="{argb(A200, 0.50)}"
        android:strokeWidth="{f(5 * s)}"
        android:strokeLineJoin="round"
        android:strokeLineCap="round" />
    <path
        android:pathData="{flap}"
        android:fillColor="#00000000"
        android:strokeColor="{argb(A200, 0.50)}"
        android:strokeWidth="{f(5 * s)}"
        android:strokeLineJoin="round"
        android:strokeLineCap="round" />
    <!-- Envelope: translucent violet glass fill + crisp white neon stroke -->
    <path
        android:pathData="{body}"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="{f(stroke)}"
        android:strokeLineJoin="round">
        <aapt:attr name="android:fillColor">
            <gradient
                android:type="linear"
                android:startX="{f(grad_start[0])}" android:startY="{f(grad_start[1])}"
                android:endX="{f(grad_end[0])}" android:endY="{f(grad_end[1])}"
                android:startColor="{argb(A400, 0.58)}"
                android:centerColor="{argb(A600, 0.42)}"
                android:endColor="{argb(A800, 0.36)}" />
        </aapt:attr>
    </path>
    <path
        android:pathData="{flap}"
        android:fillColor="#00000000"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="{f(stroke)}"
        android:strokeLineCap="round"
        android:strokeLineJoin="round" />''')


def android_monochrome_xml() -> str:
    s = ADAPTIVE_S
    body, flap, stroke = android_scaled_glyph(s)
    return android_vector("108dp", "108dp", 108, 108, f'''    <path
        android:pathData="{body}"
        android:fillColor="#00000000"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="{f(stroke)}"
        android:strokeLineJoin="round" />
    <path
        android:pathData="{flap}"
        android:fillColor="#00000000"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="{f(stroke)}"
        android:strokeLineCap="round"
        android:strokeLineJoin="round" />''')


def android_status_xml() -> str:
    # Build the 24dp paths directly from the same geometry (centre 12,12, scale .40).
    x, y = 12 + (ENV_BODY[0] - 54) * 0.40, 12 + (ENV_BODY[1] - 54) * 0.40
    body24 = rrect_path(x, y, ENV_BODY[2] * 0.40, ENV_BODY[3] * 0.40, ENV_BODY[4] * 0.40)
    pts = [f"{f(12 + (px - 54) * 0.40)},{f(12 + (py - 54) * 0.40)}" for px, py in ENV_FLAP]
    flap24 = f"M{pts[0]} L{pts[1]} L{pts[2]}"
    return android_vector("24dp", "24dp", 24, 24, f'''    <path
        android:pathData="{body24}"
        android:fillColor="#00000000"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="{f(4.4 * 0.40)}"
        android:strokeLineJoin="round" />
    <path
        android:pathData="{flap24}"
        android:fillColor="#00000000"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="{f(4.4 * 0.40)}"
        android:strokeLineCap="round"
        android:strokeLineJoin="round" />''')


ADAPTIVE_XML = '''<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />
</adaptive-icon>
'''


def render(svg_text: str, out_png: Path, size: int) -> None:
    tmp = HERE / f".{out_png.name}.tmp.svg"
    tmp.write_text(svg_text, encoding="utf-8")
    try:
        subprocess.run(["rsvg-convert", "-w", str(size), "-h", str(size), str(tmp), "-o", str(out_png)], check=True)
    finally:
        tmp.unlink(missing_ok=True)


def main() -> None:
    # Raster safe-zone QA on the crisp glyph core alone.
    qa_svg = HERE / ".qa-glyph.svg"
    qa_png = HERE / ".qa-glyph.png"
    qa_svg.write_text(
        f'''<svg xmlns="http://www.w3.org/2000/svg" width="648" height="648" viewBox="0 0 108 108" fill="none">
  <path d="{body_path()}" fill="none" stroke="#FFFFFF" stroke-width="{f(STROKE)}" stroke-linejoin="round"/>
  <path d="{flap_path()}" fill="none" stroke="#FFFFFF" stroke-width="{f(STROKE)}" stroke-linejoin="round" stroke-linecap="round"/>
</svg>
''', encoding="utf-8")
    subprocess.run(["rsvg-convert", "-w", "648", "-h", "648", str(qa_svg), "-o", str(qa_png)], check=True)
    radius = png_max_radius(qa_png)
    qa_svg.unlink(missing_ok=True)
    qa_png.unlink(missing_ok=True)
    if radius > SAFE_RADIUS:
        raise SystemExit(f"glyph escapes adaptive safe circle: {radius:.2f} > {SAFE_RADIUS}")

    # Web / repo SVG marks.
    icon_svg = svg_tile(64)
    (ASSETS / "icon.svg").write_text(icon_svg, encoding="utf-8")
    WEB_PUBLIC.mkdir(parents=True, exist_ok=True)
    (WEB_PUBLIC / "favicon.svg").write_text(icon_svg, encoding="utf-8")
    (HERE / "mailx-logo-master.svg").write_text(master_svg(512), encoding="utf-8")

    if shutil.which("rsvg-convert"):
        subprocess.run(
            ["rsvg-convert", "-w", "512", "-h", "512",
             str(HERE / "mailx-logo-master.svg"), "-o", str(HERE / "mailx-logo-master.png")],
            check=True,
        )
        subprocess.run(
            ["rsvg-convert", "-w", "256", "-h", "256",
             str(ASSETS / "icon.svg"), "-o", str(HERE / "mailx-icon-256.png")],
            check=True,
        )
        # Web PNG icons from the same geometry.
        rounded_svg = svg_tile(108)
        full_svg = full_bleed_svg(108)
        render(rounded_svg, WEB_PUBLIC / "favicon-16x16.png", 16)
        render(rounded_svg, WEB_PUBLIC / "favicon-32x32.png", 32)
        render(full_svg, WEB_PUBLIC / "icon-192.png", 192)
        render(full_svg, WEB_PUBLIC / "icon-512.png", 512)
        render(full_svg, WEB_PUBLIC / "apple-touch-icon.png", 180)
        for name in ("icon-192.png", "icon-512.png", "apple-touch-icon.png"):
            alpha_floor = png_alpha_min(WEB_PUBLIC / name)
            if alpha_floor != 255:
                raise SystemExit(f"{name} is not fully opaque (min alpha {alpha_floor})")

    # Android resources.
    drawable = ANDROID_RES / "drawable"
    drawable.mkdir(parents=True, exist_ok=True)
    (drawable / "ic_launcher_background.xml").write_text(android_background_xml(), encoding="utf-8")
    (drawable / "ic_launcher_foreground.xml").write_text(android_foreground_xml(), encoding="utf-8")
    (drawable / "ic_launcher_monochrome.xml").write_text(android_monochrome_xml(), encoding="utf-8")
    (drawable / "ic_stat_mailx.xml").write_text(android_status_xml(), encoding="utf-8")
    mipmap = ANDROID_RES / "mipmap-anydpi-v26"
    mipmap.mkdir(parents=True, exist_ok=True)
    for name in ("ic_launcher.xml", "ic_launcher_round.xml"):
        (mipmap / name).write_text(ADAPTIVE_XML, encoding="utf-8")

    print(f"MailX Space Glow logo generated. Envelope core max radius {radius:.2f} <= safe circle {SAFE_RADIUS}")


if __name__ == "__main__":
    main()
