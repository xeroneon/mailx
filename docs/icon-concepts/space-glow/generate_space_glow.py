#!/usr/bin/env python3
"""
MailX — spacey, glowy mail icon concepts (v2, after vision review).

S1 Nebula Envelope : violet-lit neon-outline envelope in a soft nebula + stars
S2 Orbit Mail      : brand-violet luminous envelope inside a tilted orbit ring
S3 Comet Mail      : tilted luminous envelope trailing a bold comet tail

Mail glyph core is checked against the 66dp safe circle (centre 54,54 r 33);
stars, nebula, orbit ring and comet tail are background decoration.

Run: python3 docs/icon-concepts/space-glow/generate_space_glow.py
"""
from __future__ import annotations

import importlib.util
import math
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
SIBLING = HERE.parent / "new-options" / "generate_options.py"

spec = importlib.util.spec_from_file_location("mailx_options", SIBLING)
assert spec is not None and spec.loader is not None
base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)

f = base.f
rrect_path = base.rrect_path
rsvg = base.rsvg
data_uri = base.data_uri
safe_radius_of_png = base.safe_radius_of_png

A100, A200, A300, A400, A500, A600, A700, A800, A900 = (
    base.A100, base.A200, base.A300, base.A400, base.A500,
    base.A600, base.A700, base.A800, base.A900,
)
SAFE_RADIUS = 33.0
SCALE = 6

# ── Shared space background ──────────────────────────────────────────────────

BG_DEFS = f'''    <linearGradient id="plate" x1="6" y1="4" x2="102" y2="104" gradientUnits="userSpaceOnUse">
      <stop stop-color="#151033"/>
      <stop offset=".5" stop-color="#0B071A"/>
      <stop offset="1" stop-color="#04030A"/>
    </linearGradient>
    <radialGradient id="nebV" cx=".5" cy=".5" r=".52">
      <stop stop-color="{A600}" stop-opacity=".50"/>
      <stop offset="1" stop-color="{A600}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="nebB" cx=".5" cy=".5" r=".5">
      <stop stop-color="#4F46E5" stop-opacity=".30"/>
      <stop offset="1" stop-color="#4F46E5" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="nebC" cx=".5" cy=".5" r=".5">
      <stop stop-color="{A400}" stop-opacity=".22"/>
      <stop offset="1" stop-color="{A400}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="nebM" cx=".5" cy=".5" r=".5">
      <stop stop-color="#C084FC" stop-opacity=".18"/>
      <stop offset="1" stop-color="#C084FC" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="band" x1="0" y1="54" x2="108" y2="54" gradientUnits="userSpaceOnUse">
      <stop stop-color="{A300}" stop-opacity="0"/>
      <stop offset=".5" stop-color="{A300}" stop-opacity=".08"/>
      <stop offset="1" stop-color="{A300}" stop-opacity="0"/>
    </linearGradient>'''

NEBULA = '''  <rect x="0" y="0" width="108" height="108"{rx} fill="url(#plate)"/>
  <ellipse cx="54" cy="54" rx="72" ry="19" transform="rotate(-30 54 54)" fill="url(#band)"/>
  <ellipse cx="54" cy="53" rx="48" ry="44" fill="url(#nebC)"/>
  <ellipse cx="79" cy="20" rx="38" ry="30" fill="url(#nebV)"/>
  <ellipse cx="19" cy="87" rx="38" ry="34" fill="url(#nebB)"/>
  <ellipse cx="88" cy="84" rx="22" ry="20" fill="url(#nebM)"/>'''

STARS = [
    (18, 18, 0.6, 0.55), (29, 27, 0.45, 0.40), (36, 12, 0.65, 0.65),
    (66, 12, 0.5, 0.45), (86, 20, 0.6, 0.55), (94, 40, 0.45, 0.40),
    (14, 46, 0.55, 0.45), (88, 60, 0.6, 0.55), (79, 77, 0.45, 0.40),
    (70, 90, 0.55, 0.45), (40, 86, 0.45, 0.35), (22, 92, 0.55, 0.40),
]


def sparkle(cx: float, cy: float, s: float, color: str = "#FFFFFF", opacity: float = 0.95) -> str:
    k = 0.26
    pts = [
        (cx, cy - s), (cx + s * k, cy - s * k), (cx + s, cy), (cx + s * k, cy + s * k),
        (cx, cy + s), (cx - s * k, cy + s * k), (cx - s, cy), (cx - s * k, cy - s * k),
    ]
    d = "M" + " L".join(f"{f(x)},{f(y)}" for x, y in pts) + " Z"
    return f'  <path d="{d}" fill="{color}" fill-opacity="{f(opacity)}"/>'


def stars_svg(sparkles: list[tuple[float, float, float]]) -> str:
    out = []
    for cx, cy, r, op in STARS:
        out.append(f'  <circle cx="{f(cx)}" cy="{f(cy)}" r="{f(r)}" fill="#FFFFFF" fill-opacity="{f(op)}"/>')
    for cx, cy, s in sparkles:
        out.append(sparkle(cx, cy, s))
    return "\n".join(out)


def bg_svg(full: bool, sparkles: list[tuple[float, float, float]]) -> str:
    rx = "" if full else ' rx="27"'
    return NEBULA.format(rx=rx) + "\n" + stars_svg(sparkles)


# ── Envelope geometry ────────────────────────────────────────────────────────

ENV_BODY = rrect_path(29, 35, 50, 38, 7)
ENV_FLAP = "M33,39.5 L54,56 L75,39.5"

ENV_BODY_S = rrect_path(30, 36, 48, 36, 7)
ENV_FLAP_S = "M34,40 L54,55.5 L74,40"

ENV_BODY_T = rrect_path(31, 38, 46, 33, 6.5)
ENV_FLAP_T = "M35,42 L54,56.5 L73,42"


# ── S1: Nebula Envelope ──────────────────────────────────────────────────────

def s1_defs() -> str:
    return BG_DEFS + f'''
    <filter id="blurBig" filterUnits="userSpaceOnUse" x="0" y="0" width="108" height="108">
      <feGaussianBlur stdDeviation="2.8"/>
    </filter>
    <filter id="blurMid" filterUnits="userSpaceOnUse" x="0" y="0" width="108" height="108">
      <feGaussianBlur stdDeviation="1.1"/>
    </filter>
    <linearGradient id="envFill" x1="29" y1="35" x2="79" y2="73" gradientUnits="userSpaceOnUse">
      <stop stop-color="{A400}" stop-opacity=".58"/>
      <stop offset=".55" stop-color="{A600}" stop-opacity=".42"/>
      <stop offset="1" stop-color="{A800}" stop-opacity=".36"/>
    </linearGradient>'''


def s1_bg(full: bool) -> str:
    return bg_svg(full, [(80, 17, 3.1), (15, 36, 2.2), (89, 73, 1.9), (63, 90, 1.4)])


def s1_glyph() -> str:
    return f'''  <g fill="none" stroke="{A500}" stroke-width="8" stroke-linejoin="round" stroke-linecap="round" opacity=".72" filter="url(#blurBig)">
    <path d="{ENV_BODY}"/>
    <path d="{ENV_FLAP}"/>
  </g>
  <g fill="none" stroke="{A200}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round" opacity=".5" filter="url(#blurMid)">
    <path d="{ENV_BODY}"/>
    <path d="{ENV_FLAP}"/>
  </g>
  <path d="{ENV_BODY}" fill="url(#envFill)" stroke="#FFFFFF" stroke-width="4.4" stroke-linejoin="round"/>
  <path d="{ENV_FLAP}" fill="none" stroke="#FFFFFF" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"/>
  <g filter="url(#blurMid)" opacity=".85">
    {sparkle(76, 30, 4.2)}
  </g>
  {sparkle(76, 30, 3.2)}'''


def s1_qa() -> str:
    return f'''  <path d="{ENV_BODY}" fill="none" stroke="#FFFFFF" stroke-width="4.4" stroke-linejoin="round"/>
  <path d="{ENV_FLAP}" fill="none" stroke="#FFFFFF" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"/>'''


def s1_mono(color: str) -> str:
    return (f'<path d="{ENV_BODY}" fill="none" stroke="{color}" stroke-width="4.4" stroke-linejoin="round"/>'
            f'<path d="{ENV_FLAP}" fill="none" stroke="{color}" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"/>')


# ── S2: Orbit Mail ───────────────────────────────────────────────────────────

def s2_defs() -> str:
    return BG_DEFS + f'''
    <filter id="glowBig" filterUnits="userSpaceOnUse" x="0" y="0" width="108" height="108">
      <feGaussianBlur stdDeviation="3.6"/>
    </filter>
    <filter id="blurSmall" filterUnits="userSpaceOnUse" x="0" y="0" width="108" height="108">
      <feGaussianBlur stdDeviation="2.2"/>
    </filter>
    <linearGradient id="orbitGrad" x1="12" y1="72" x2="96" y2="36" gradientUnits="userSpaceOnUse">
      <stop stop-color="{A700}" stop-opacity=".18"/>
      <stop offset=".3" stop-color="{A100}" stop-opacity=".95"/>
      <stop offset=".62" stop-color="{A300}" stop-opacity=".9"/>
      <stop offset="1" stop-color="{A600}" stop-opacity=".28"/>
    </linearGradient>
    <radialGradient id="faceGlow" cx=".42" cy=".38" r=".66">
      <stop stop-color="#F5F3FF" stop-opacity=".42"/>
      <stop offset="1" stop-color="{A400}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="envSolid" x1="30" y1="36" x2="78" y2="72" gradientUnits="userSpaceOnUse">
      <stop stop-color="{A400}"/>
      <stop offset=".45" stop-color="{A600}"/>
      <stop offset="1" stop-color="{A900}"/>
    </linearGradient>
    <linearGradient id="envRim" x1="30" y1="36" x2="78" y2="72" gradientUnits="userSpaceOnUse">
      <stop stop-color="#FFFFFF" stop-opacity=".85"/>
      <stop offset="1" stop-color="{A200}" stop-opacity=".45"/>
    </linearGradient>'''


def orbit_pt(deg: float) -> tuple[float, float]:
    t = math.radians(deg)
    dx, dy = 40.0 * math.cos(t), 13.0 * math.sin(t)
    r = math.radians(-26)
    return (54 + dx * math.cos(r) - dy * math.sin(r), 54 + dx * math.sin(r) + dy * math.cos(r))


def s2_bg(full: bool) -> str:
    p1 = orbit_pt(-40)
    ring = (
        '  <g transform="rotate(-26 54 54)" fill="none">\n'
        '    <ellipse cx="54" cy="54" rx="40" ry="13" stroke="url(#orbitGrad)" stroke-width="3.2" filter="url(#blurSmall)" opacity=".6"/>\n'
        '    <ellipse cx="54" cy="54" rx="40" ry="13" stroke="url(#orbitGrad)" stroke-width="1.8" opacity=".95"/>\n'
        '  </g>\n'
    )
    star = (
        f'  <g filter="url(#blurSmall)" opacity=".8">{sparkle(p1[0], p1[1], 4.6)}</g>\n'
        f'  {sparkle(p1[0], p1[1], 3.4)}\n'
    )
    return bg_svg(full, [(16, 28, 2.4), (86, 68, 2.0), (58, 90, 1.4)]) + "\n" + ring + star


def s2_glyph() -> str:
    return f'''  <path d="{ENV_BODY_S}" fill="{A500}" opacity=".85" filter="url(#glowBig)"/>
  <path d="{ENV_BODY_S}" fill="url(#envSolid)"/>
  <path d="{ENV_BODY_S}" fill="url(#faceGlow)"/>
  <path d="{ENV_BODY_S}" fill="none" stroke="url(#envRim)" stroke-width="1.6"/>
  <path d="{ENV_FLAP_S}" fill="none" stroke="#F5F3FF" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/>'''


def s2_qa() -> str:
    return f'  <path d="{ENV_BODY_S}" fill="#FFFFFF"/>'


def s2_mono(color: str) -> str:
    return (f'<path d="{ENV_BODY_S}" fill="{color}"/>'
            f'<path d="{ENV_FLAP_S}" fill="none" stroke="#1C1C2A" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/>')


# ── S3: Comet Mail ───────────────────────────────────────────────────────────

TAIL = "M43,61 C35,67 24,76 9,89 C20,86 33,78 47,71 Z"


def s3_defs() -> str:
    return BG_DEFS + f'''
    <filter id="glowBig" filterUnits="userSpaceOnUse" x="0" y="0" width="108" height="108">
      <feGaussianBlur stdDeviation="3.6"/>
    </filter>
    <filter id="blurTail" filterUnits="userSpaceOnUse" x="0" y="0" width="108" height="108">
      <feGaussianBlur stdDeviation="2.8"/>
    </filter>
    <linearGradient id="envSolid" x1="31" y1="38" x2="77" y2="71" gradientUnits="userSpaceOnUse">
      <stop stop-color="{A400}"/>
      <stop offset=".45" stop-color="{A600}"/>
      <stop offset="1" stop-color="{A900}"/>
    </linearGradient>
    <radialGradient id="faceGlow" cx=".42" cy=".38" r=".66">
      <stop stop-color="#F5F3FF" stop-opacity=".4"/>
      <stop offset="1" stop-color="{A400}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="envRim" x1="31" y1="38" x2="77" y2="71" gradientUnits="userSpaceOnUse">
      <stop stop-color="#FFFFFF" stop-opacity=".85"/>
      <stop offset="1" stop-color="{A200}" stop-opacity=".45"/>
    </linearGradient>
    <linearGradient id="tail" x1="45" y1="66" x2="10" y2="89" gradientUnits="userSpaceOnUse">
      <stop stop-color="#FFFFFF" stop-opacity=".95"/>
      <stop offset=".4" stop-color="{A300}" stop-opacity=".7"/>
      <stop offset="1" stop-color="{A500}" stop-opacity="0"/>
    </linearGradient>'''


def s3_bg(full: bool) -> str:
    tail = (
        f'  <path d="{TAIL}" fill="{A500}" opacity=".8" filter="url(#blurTail)"/>\n'
        f'  <path d="{TAIL}" fill="url(#tail)"/>\n'
        f'  <path d="M35,70 C28,77 21,83 12,88" fill="none" stroke="{A200}" stroke-width="1.6" stroke-linecap="round" opacity=".55"/>\n'
        f'  <circle cx="29" cy="78" r="1.7" fill="#FFFFFF" opacity=".9"/>\n'
        f'  <circle cx="21" cy="84" r="1.2" fill="{A200}" opacity=".8"/>\n'
        f'  <circle cx="14" cy="88" r="0.9" fill="{A300}" opacity=".65"/>\n'
    )
    return bg_svg(full, [(82, 22, 2.8), (18, 40, 1.9), (70, 86, 1.6)]) + "\n" + tail


S3_T = "translate(-2 2) rotate(-12 54 54)"


def s3_glyph() -> str:
    return f'''  <g transform="{S3_T}">
    <path d="{ENV_BODY_T}" fill="{A500}" opacity=".85" filter="url(#glowBig)"/>
    <path d="{ENV_BODY_T}" fill="url(#envSolid)"/>
    <path d="{ENV_BODY_T}" fill="url(#faceGlow)"/>
    <path d="{ENV_BODY_T}" fill="none" stroke="url(#envRim)" stroke-width="1.6"/>
    <path d="{ENV_FLAP_T}" fill="none" stroke="#F5F3FF" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/>
  </g>'''


def s3_qa() -> str:
    return f'<g transform="{S3_T}"><path d="{ENV_BODY_T}" fill="#FFFFFF"/></g>'


def s3_mono(color: str) -> str:
    return (f'<g transform="{S3_T}"><path d="{ENV_BODY_T}" fill="{color}"/>'
            f'<path d="{ENV_FLAP_T}" fill="none" stroke="#1C1C2A" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/></g>')


VARIANTS = [
    {
        "key": "S1", "slug": "nebula-envelope", "name": "Nebula Envelope",
        "blurb": ["Neon-outline envelope with a violet-lit vane", "glowing inside a soft nebula and starfield."],
        "defs": s1_defs, "bg": s1_bg, "glyph": s1_glyph, "qa": s1_qa, "mono": s1_mono,
    },
    {
        "key": "S2", "slug": "orbit-mail", "name": "Orbit Mail",
        "blurb": ["Brand-violet luminous envelope inside a tilted", "orbit ring with one glowing star."],
        "defs": s2_defs, "bg": s2_bg, "glyph": s2_glyph, "qa": s2_qa, "mono": s2_mono,
    },
    {
        "key": "S3", "slug": "comet-mail", "name": "Comet Mail",
        "blurb": ["Tilted luminous envelope trailing a bold", "comet tail through deep space."],
        "defs": s3_defs, "bg": s3_bg, "glyph": s3_glyph, "qa": s3_qa, "mono": s3_mono,
    },
]


def full_svg(v: dict, full_bleed: bool, px: int = 512) -> str:
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{px}" height="{px}" viewBox="0 0 108 108" fill="none">
  <defs>
{v["defs"]()}
  </defs>
{v["bg"](full_bleed)}
{v["glyph"]()}
</svg>
'''


def glyph_only_svg(v: dict, px: int = 108 * SCALE) -> str:
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{px}" height="{px}" viewBox="0 0 108 108" fill="none">
  <defs>
{v["defs"]()}
  </defs>
{v["qa"]()}
</svg>
'''


def build_sheet(renders: list[dict]) -> str:
    W = 1460
    HEAD = 120
    ROW = 252
    H = HEAD + ROW * len(renders) + 26
    card, text, muted = "#111119", "#F4F4F6", "#A1A1AA"
    defs = ['<clipPath id="circleHero"><circle cx="70" cy="70" r="70"/></clipPath>']
    parts = [f'  <rect width="{W}" height="{H}" fill="#05050B"/>']
    parts.append(f'  <text x="46" y="58" font-family="DejaVu Sans, sans-serif" font-size="30" font-weight="700" fill="{text}">MailX — spacey glowy mail concepts</text>')
    parts.append(f'  <text x="46" y="88" font-family="DejaVu Sans, sans-serif" font-size="15" fill="{muted}">Nebula Envelope · Orbit Mail · Comet Mail — pick a direction (or ask for a blend).</text>')
    for i, r in enumerate(renders):
        opt = r["opt"]
        defs.append(f'<symbol id="tile{i}" viewBox="0 0 108 108"><image width="108" height="108" href="{data_uri(r["tile_big"])}"/></symbol>')
        defs.append(f'<symbol id="full{i}" viewBox="0 0 108 108"><image width="108" height="108" href="{data_uri(r["full_png"])}"/></symbol>')
        defs.append(f'<symbol id="mono{i}" viewBox="0 0 108 108"><image width="108" height="108" href="{data_uri(r["mono_png"])}"/></symbol>')
    for i, r in enumerate(renders):
        y = HEAD + i * ROW
        opt = r["opt"]
        parts.append(f'  <rect x="26" y="{y + 6}" width="{W - 52}" height="{ROW - 14}" rx="20" fill="{card}" stroke="rgba(255,255,255,0.07)"/>')
        parts.append(f'  <rect x="46" y="{y + 34}" width="80" height="44" rx="22" fill="{A600}"/>')
        parts.append(f'  <text x="86" y="{y + 64}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="21" font-weight="700" fill="#FFFFFF">{opt["key"]}</text>')
        parts.append(f'  <text x="46" y="{y + 118}" font-family="DejaVu Sans, sans-serif" font-size="25" font-weight="700" fill="{text}">{opt["name"]}</text>')
        for j, text_line in enumerate(opt["blurb"]):
            parts.append(f'  <text x="46" y="{y + 148 + j * 21}" font-family="DejaVu Sans, sans-serif" font-size="14" fill="{muted}">{text_line}</text>')
        hx, hy, hs = 390, y + 30, 184
        parts.append(f'  <use href="#tile{i}" x="{hx}" y="{hy}" width="{hs}" height="{hs}"/>')
        parts.append(f'  <text x="{hx + hs / 2}" y="{y + ROW - 28}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="12" fill="{muted}">launcher tile</text>')
        cx, cy = 640, y + 38
        parts.append(f'  <rect x="{cx - 14}" y="{cy - 14}" width="168" height="168" rx="26" fill="#0C0B18" stroke="rgba(255,255,255,0.06)"/>')
        parts.append(f'  <g clip-path="url(#circleHero)" transform="translate({cx}, {cy})">')
        parts.append(f'    <use href="#full{i}" x="0" y="0" width="140" height="140"/>')
        parts.append('  </g>')
        parts.append(f'  <text x="{cx + 70}" y="{y + ROW - 28}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="12" fill="{muted}">circle mask</text>')
        sizes = [96, 72, 54, 40]
        lx, base_y = 860, y + 170
        for s in sizes:
            parts.append(f'  <use href="#tile{i}" x="{lx}" y="{base_y - s}" width="{s}" height="{s}"/>')
            lx += s + 18
        parts.append(f'  <text x="860" y="{y + ROW - 28}" font-family="DejaVu Sans, sans-serif" font-size="12" fill="{muted}">96 · 72 · 54 · 40 px</text>')
        mx, my = 1210, y + 36
        parts.append(f'  <use href="#mono{i}" x="{mx}" y="{my}" width="112" height="112"/>')
        parts.append(f'  <text x="{mx + 56}" y="{y + ROW - 28}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="12" fill="{muted}">monochrome themed</text>')
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
  <defs>
{chr(10).join(defs)}
  </defs>
{chr(10).join(parts)}
</svg>
'''


def main() -> None:
    renders = []
    for v in VARIANTS:
        stem = f'{v["key"]}-{v["slug"]}'
        tile_path = HERE / f"{stem}.svg"
        tile_path.write_text(full_svg(v, full_bleed=False), encoding="utf-8")

        qa_svg = HERE / f".{stem}-qa.svg"
        qa_png = HERE / f".{stem}-qa.png"
        qa_svg.write_text(glyph_only_svg(v), encoding="utf-8")
        rsvg(qa_svg, qa_png, 108 * SCALE)
        radius = safe_radius_of_png(qa_png)
        qa_svg.unlink()
        qa_png.unlink()
        if radius > SAFE_RADIUS:
            raise SystemExit(f'Option {v["key"]} core escapes safe circle: {radius:.2f} > {SAFE_RADIUS}')
        print(f'Option {v["key"]} {v["name"]}: glyph core max radius {radius:.2f} <= {SAFE_RADIUS}')

        full_svg_path = HERE / f".{stem}-full.svg"
        full_png = HERE / f".{stem}-full.png"
        full_svg_path.write_text(full_svg(v, full_bleed=True), encoding="utf-8")
        rsvg(full_svg_path, full_png, 512)
        full_svg_path.unlink()

        tile_png = HERE / f"{stem}.png"
        rsvg(tile_path, tile_png, 256)
        tile_big = HERE / f".{stem}-512.png"
        rsvg(tile_path, tile_big, 512)

        mono_svg = HERE / f".{stem}-mono.svg"
        mono_png = HERE / f".{stem}-mono.png"
        mono_svg.write_text(
            f'''<svg xmlns="http://www.w3.org/2000/svg" width="112" height="112" viewBox="0 0 108 108" fill="none">
  <circle cx="54" cy="54" r="54" fill="#1C1C2A"/>
  <g transform="translate(54,54) scale(0.88) translate(-54,-54)">{v["mono"]("#D9CDFF")}</g>
</svg>
''',
            encoding="utf-8",
        )
        rsvg(mono_svg, mono_png, 112)
        mono_svg.unlink()

        renders.append({
            "opt": v, "tile_png": tile_png, "tile_big": tile_big,
            "full_png": full_png, "mono_png": mono_png,
        })

    sheet_svg = HERE / "mailx-space-glow-sheet.svg"
    sheet_png = HERE / "mailx-space-glow-sheet.png"
    sheet_svg.write_text(build_sheet(renders), encoding="utf-8")
    sheet_h = 120 + 252 * len(VARIANTS) + 26
    subprocess.run(
        ["rsvg-convert", "-w", "2190", "-h", str(int(2190 * sheet_h / 1460)),
         str(sheet_svg), "-o", str(sheet_png)],
        check=True,
    )
    for r in renders:
        r["tile_big"].unlink()
        r["full_png"].unlink()
        r["mono_png"].unlink()
    print("Wrote", sheet_png.name, "and", ", ".join(f'{v["key"]}-{v["slug"]}.png' for v in VARIANTS))


if __name__ == "__main__":
    main()
