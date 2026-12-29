#!/usr/bin/env python3
"""
MailX icon — “Paper Signal” (Graphic Realism).

One geometry source for the web mark, Android adaptive layers, status-bar
glyph and repo icon: a chamfered carbon-ink slab on warm paper with a lime ink
wedge behind it, carrying a paper-white envelope, a lime registration plus and
a lime “seal” sticker.

Coordinate space: 108x108 (adaptive-icon canvas); the visible launcher crop is
the centre 72 units, so the slab lives at 26..82 (max corner radius 31.3 < 33).

Run: python3 docs/icon-concepts/generate.py
"""
from __future__ import annotations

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
SHEET_DIR = HERE / "paper-signal"

# ── Palette (matches packages/ui/src/tokens.css + paper-signal.css) ──────────
PAPER = "#F0EFE8"
PAPER_HI = "#FBFAF4"
INK = "#0A0B09"
LIME = "#C8FF14"

# ── Geometry (108 viewport) ─────────────────────────────────────────────────
# Lime ink wedge: lower-right half, diagonal through the icon centre (x+y=108).
LIME_WEDGE = "M108,0 V108 H0 Z"
# Die-cut slab: 56x56 with 14-unit chamfers on all four corners (fits r33).
SLAB = "M40,26 H68 L82,40 V68 L68,82 H40 L26,68 V40 Z"
# Paper envelope.
ENV = (38.0, 44.0, 32.0, 22.0)
FLAP = "M38.8,45.4 L54,57 L69.2,45.4"
FLAP_STROKE = 2.6
# Lime seal sticker (bottom-right of slab).
SEAL_C = (72.0, 72.0)
SEAL_R = 5.2
SEAL_STROKE = 1.5
SEAL_PLUS_LEN = 5.0
SEAL_PLUS_STROKE = 2.1
GLYPH_SCALE = 0.93

SAFE_RADIUS = 33.0
CENTER = (54.0, 54.0)


def f(v: float) -> str:
    s = f"{round(v, 2):g}"
    return "0" if s == "-0" else s


def ellipse_path(cx: float, cy: float, rx: float, ry: float) -> str:
    return (
        f"M{f(cx - rx)},{f(cy)} a{f(rx)},{f(ry)} 0 1 0 {f(2 * rx)},0 "
        f"a{f(rx)},{f(ry)} 0 1 0 {f(-2 * rx)},0 z"
    )


def plus_path(cx: float, cy: float, length: float) -> str:
    h = length / 2.0
    return f"M{f(cx - h)},{f(cy)} H{f(cx + h)} M{f(cx)},{f(cy - h)} V{f(cy + h)}"


def rect_path(x: float, y: float, w: float, h: float) -> str:
    return f"M{f(x)},{f(y)} H{f(x + w)} V{f(y + h)} H{f(x)} Z"


# ── Raster safe-zone QA (pure stdlib PNG decoder) ───────────────────────────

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


def png_max_radius(png_path: Path) -> float:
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
    return max_r / (w / 108.0)


def png_alpha_min(png_path: Path) -> int:
    w, h, px = decode_png(png_path.read_bytes())
    bpp = len(px) // (w * h)
    if bpp == 3:
        return 255
    return min(px[i * bpp + bpp - 1] for i in range(w * h))


# ── SVG (web tile + master) ─────────────────────────────────────────────────

def svg_art(prefix: str = "", full_bleed: bool = False, inset: bool = False) -> str:
    p = prefix
    start = 2 if inset else 0
    rx = "" if full_bleed else ' rx="22"'
    clip = (
        f'    <clipPath id="{p}tileClip"><rect x="{start}" y="{start}" '
        f'width="{108 - 2 * start}" height="{108 - 2 * start}"{rx}/></clipPath>\n'
        if not full_bleed else ""
    )
    clip_attr = f' clip-path="url(#{p}tileClip)"' if clip else ""
    return f'''  <defs>
{clip}  </defs>
  <g{clip_attr}>
    <rect x="{-2 if full_bleed else start}" y="{-2 if full_bleed else start}" width="{"112" if full_bleed else 108 - 2 * start}" height="{"112" if full_bleed else 108 - 2 * start}"{rx if not full_bleed else ""} fill="{PAPER}"/>
    <path d="{LIME_WEDGE}" fill="{LIME}"/>
    <g transform="translate(54 54) scale({GLYPH_SCALE}) translate(-54 -54)">
    <path d="{SLAB}" fill="{INK}"/>
    <rect x="{f(ENV[0])}" y="{f(ENV[1])}" width="{f(ENV[2])}" height="{f(ENV[3])}" fill="{PAPER_HI}"/>
    <path d="{FLAP}" fill="none" stroke="{INK}" stroke-width="{FLAP_STROKE}" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="{f(SEAL_C[0])}" cy="{f(SEAL_C[1])}" r="{SEAL_R}" fill="{LIME}" stroke="{INK}" stroke-width="{SEAL_STROKE}"/>
    <path d="{plus_path(*SEAL_C, SEAL_PLUS_LEN)}" fill="none" stroke="{INK}" stroke-width="{SEAL_PLUS_STROKE}"/>
    </g>
  </g>'''


def svg_doc(px: int, full_bleed: bool = False, inset: bool = False) -> str:
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{px}" height="{px}" viewBox="0 0 108 108" fill="none">
{svg_art(full_bleed=full_bleed, inset=inset)}
</svg>
'''


def svg_tile(px: int = 64) -> str:
    return svg_doc(px, inset=True)


def master_svg(px: int = 512) -> str:
    return svg_doc(px)


def full_bleed_svg(px: int = 512) -> str:
    return svg_doc(px, full_bleed=True)


# ── Android VectorDrawables (native 108 canvas; art fits the centre 72) ──────

def android_vector(width: str, height: str, vw: float, vh: float, body: str) -> str:
    return f'''<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="{width}"
    android:height="{height}"
    android:viewportWidth="{f(vw)}"
    android:viewportHeight="{f(vh)}">
{body}
</vector>
'''


def android_background_xml() -> str:
    return android_vector(
        "108dp", "108dp", 108, 108,
        f'''    <!-- Warm paper split diagonally with the lime ink wedge behind the slab. -->
    <path android:pathData="M0,0h108v108h-108z" android:fillColor="#FF{PAPER.lstrip('#')}" />
    <path android:pathData="{LIME_WEDGE}" android:fillColor="#FF{LIME.lstrip('#')}" />''',
    )


def android_foreground_xml() -> str:
    ex, ey, ew, eh = ENV
    return android_vector("108dp", "108dp", 108, 108, f'''    <group android:pivotX="54" android:pivotY="54" android:scaleX="{GLYPH_SCALE}" android:scaleY="{GLYPH_SCALE}">
    <!-- Carbon-ink die-cut slab. -->
    <path android:pathData="{SLAB}" android:fillColor="#FF{INK.lstrip('#')}" />
    <!-- Paper envelope + ink flap. -->
    <path android:pathData="{rect_path(ex, ey, ew, eh)}" android:fillColor="#FF{PAPER_HI.lstrip('#')}" />
    <path
        android:pathData="{FLAP}"
        android:fillColor="#00000000"
        android:strokeColor="#FF{INK.lstrip('#')}"
        android:strokeWidth="{FLAP_STROKE}"
        android:strokeLineCap="round"
        android:strokeLineJoin="round" />
    <!-- Lime seal sticker. -->
    <path
        android:pathData="{ellipse_path(*SEAL_C, SEAL_R, SEAL_R)}"
        android:fillColor="#FF{LIME.lstrip('#')}"
        android:strokeColor="#FF{INK.lstrip('#')}"
        android:strokeWidth="{SEAL_STROKE}" />
    <path
        android:pathData="{plus_path(*SEAL_C, SEAL_PLUS_LEN)}"
        android:fillColor="#00000000"
        android:strokeColor="#FF{INK.lstrip('#')}"
        android:strokeWidth="{SEAL_PLUS_STROKE}" />
    </group>''')


def android_monochrome_xml() -> str:
    ex, ey, ew, eh = ENV
    return android_vector("108dp", "108dp", 108, 108, f'''    <group android:pivotX="54" android:pivotY="54" android:scaleX="{GLYPH_SCALE}" android:scaleY="{GLYPH_SCALE}">
    <path
        android:pathData="{SLAB}"
        android:fillColor="#00000000"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="3"
        android:strokeLineJoin="round" />
    <path
        android:pathData="{rect_path(ex, ey, ew, eh)}"
        android:fillColor="#00000000"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="2.4" />
    <path
        android:pathData="{FLAP}"
        android:fillColor="#00000000"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="2.4"
        android:strokeLineCap="round"
        android:strokeLineJoin="round" />
    <path
        android:pathData="{ellipse_path(*SEAL_C, SEAL_R, SEAL_R)}"
        android:fillColor="#00000000"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="2" />
    <path
        android:pathData="{plus_path(*SEAL_C, SEAL_PLUS_LEN)}"
        android:fillColor="#00000000"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="{SEAL_PLUS_STROKE}" />
    </group>''')


def android_status_xml() -> str:
    # 24dp notification glyph: the envelope + flap scaled about the envelope centre.
    k = 0.42
    ex, ey, ew, eh = ENV
    ecx, ecy = 54.0, 55.0
    x = 12 + (ex - ecx) * k
    y = 12 + (ey - ecy) * k
    body = rect_path(x, y, ew * k, eh * k)
    pts = []
    for token in FLAP.replace("M", "").split(" L"):
        a, b = token.split(",")
        pts.append(f"{f(12 + (float(a) - ecx) * k)},{f(12 + (float(b) - ecy) * k)}")
    flap = "M" + " L".join(pts)
    return android_vector("24dp", "24dp", 24, 24, f'''    <path
        android:pathData="{body}"
        android:fillColor="#00000000"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="1.5"
        android:strokeLineJoin="round" />
    <path
        android:pathData="{flap}"
        android:fillColor="#00000000"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="1.5"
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
        subprocess.run(
            ["rsvg-convert", "-w", str(size), "-h", str(size), str(tmp), "-o", str(out_png)],
            check=True,
        )
    finally:
        tmp.unlink(missing_ok=True)


def preview_sheet() -> str:
    """Contact sheet: large tile, launcher-circle mask, and small sizes."""
    sizes = [(300, 40, 90), (144, 400, 168), (72, 610, 204), (48, 730, 216), (32, 830, 224), (16, 910, 232)]
    tiles = "\n".join(
        f'  <image x="{x}" y="{y}" width="{s}" height="{s}" href="data:image/svg+xml;base64,{__import__("base64").b64encode(svg_doc(s, full_bleed=True).encode()).decode()}"/>'
        for s, x, y in sizes
    )
    masked = f'''  <defs>
    <clipPath id="launcherMask"><circle cx="540" cy="240" r="144"/></clipPath>
  </defs>
  <g clip-path="url(#launcherMask)">
    <image x="396" y="96" width="288" height="288" href="data:image/svg+xml;base64,{__import__("base64").b64encode(svg_doc(288, full_bleed=True).encode()).decode()}"/>
  </g>
  <circle cx="540" cy="240" r="144" fill="none" stroke="#0A0B09" stroke-opacity=".25" stroke-width="2"/>
  <text x="540" y="444" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="18" font-weight="700" letter-spacing="2" fill="#0A0B09">ANDROID LAUNCHER MASK</text>
  <text x="40" y="52" font-family="Helvetica, Arial, sans-serif" font-size="22" font-weight="800" letter-spacing="3" fill="#0A0B09">MAILX / PAPER SIGNAL</text>
  <text x="1080" y="52" text-anchor="end" font-family="Helvetica, Arial, sans-serif" font-size="14" letter-spacing="2" fill="#0A0B09">GR / PAPER SIGNAL</text>
  <path d="M40,72 H1150" stroke="#0A0B09" stroke-width="1.5"/>
  <path d="M40,330 H1150" stroke="#0A0B09" stroke-opacity=".25" stroke-width="1"/>
  <text x="40" y="470" font-family="Helvetica, Arial, sans-serif" font-size="14" letter-spacing="1.5" fill="#0A0B09">300 / 144 / 72 / 48 / 32 / 16 PX · PAPER #F0EFE8 · INK #0A0B09 · LIME #C8FF14</text>
'''
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="520" viewBox="0 0 1200 520" fill="none">
  <rect width="1200" height="520" fill="{PAPER}"/>
{tiles}
{masked}
</svg>
'''


def main() -> None:
    # Safe-zone QA on the crisp foreground (slab + envelope + marks).
    qa_svg = HERE / ".qa-glyph.svg"
    qa_png = HERE / ".qa-glyph.png"
    qa_svg.write_text(f'''<svg xmlns="http://www.w3.org/2000/svg" width="648" height="648" viewBox="0 0 108 108" fill="none">
  <g transform="translate(54 54) scale({GLYPH_SCALE}) translate(-54 -54)">
    <path d="{SLAB}" fill="{INK}"/>
  </g>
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

    SHEET_DIR.mkdir(parents=True, exist_ok=True)
    (SHEET_DIR / "mailx-paper-signal-sheet.svg").write_text(preview_sheet(), encoding="utf-8")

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
        subprocess.run(
            ["rsvg-convert", "-w", "1200", "-h", "520",
             str(SHEET_DIR / "mailx-paper-signal-sheet.svg"),
             "-o", str(SHEET_DIR / "mailx-paper-signal-sheet.png")],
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

    # Android colour resources.
    colors = ANDROID_RES / "values" / "colors.xml"
    if colors.exists():
        colors.write_text(f'''<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="mailx_window">{INK}</color>
    <color name="ic_launcher_background">{PAPER}</color>
</resources>
''', encoding="utf-8")

    print(f"MailX Paper Signal logo generated. Slab core max radius {radius:.2f} <= safe circle {SAFE_RADIUS}")


if __name__ == "__main__":
    main()
