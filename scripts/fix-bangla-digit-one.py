"""
Give Hind Siliguri the standard Bangla digit one (১, U+09E7).

Hind Siliguri 1.001 draws ১ in Regular, Medium and SemiBold as a looped or comma-like form that
reads like ৬ or ঌ to readers in Bangladesh (its Bold has the usual hooked ১). This takes the ১ from
Noto Sans Bengali at the same weight, scales it to Hind's digit height and puts it in place of
Hind's, in apps/mobile/assets/fonts. Both fonts are SIL OFL 1.1 and Hind declares no Reserved Font
Name, so a modified copy may keep its name.

    python scripts/fix-bangla-digit-one.py <NotoSansBengali[wdth,wght].ttf>

The variable Noto file is on github.com/google/fonts (ofl/notosansbengali). Running it again on
already patched fonts gives the same result.
"""

import sys
from pathlib import Path

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables.ttProgram import Program
from fontTools.varLib import instancer

FONTS = Path(__file__).resolve().parent.parent / "apps" / "mobile" / "assets" / "fonts"
# Hind weight -> the Noto weight drawn at the same stem thickness.
WEIGHTS = {"Regular": 400, "Medium": 500, "SemiBold": 600}
ONE = 0x09E7
TWO = 0x09E8
SIDE = 50  # side bearing each side, close to Hind's own digits (bnZero: 57)


def top_of(font: TTFont, codepoint: int) -> float:
    glyphs = font.getGlyphSet()
    pen = BoundsPen(glyphs)
    glyphs[font.getBestCmap()[codepoint]].draw(pen)
    return pen.bounds[3]


def patch(hind_path: Path, noto_vf: Path, weight: int) -> None:
    noto = instancer.instantiateVariableFont(TTFont(noto_vf), {"wght": weight, "wdth": 100})
    hind = TTFont(hind_path, lazy=False)
    target = hind.getBestCmap()[ONE]

    # Scale so the digits stand as tall as Hind's (measured on ২, which neither font changes).
    scale = top_of(hind, TWO) / top_of(noto, TWO)
    noto_glyphs = noto.getGlyphSet()
    source = noto_glyphs[noto.getBestCmap()[ONE]]
    bounds = BoundsPen(noto_glyphs)
    source.draw(bounds)
    x_min, _, x_max, _ = bounds.bounds
    shift = SIDE - x_min * scale

    pen = TTGlyphPen(None)
    source.draw(TransformPen(pen, (scale, 0, 0, scale, shift, 0)))
    glyph = pen.glyph()
    glyph.program = Program()  # ttfautohint's instructions were for the old outline: none
    glyph.program.fromBytecode(b"")
    hind["glyf"][target] = glyph
    glyph.recalcBounds(hind["glyf"])
    advance = round((x_max - x_min) * scale) + 2 * SIDE
    hind["hmtx"][target] = (advance, glyph.xMin)
    hind.save(hind_path)
    print(f"{hind_path.name}: U+09E7 from Noto Sans Bengali {weight}, scale {scale:.3f}, advance {advance}")


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    noto_vf = Path(sys.argv[1])
    for name, weight in WEIGHTS.items():
        patch(FONTS / f"HindSiliguri-{name}.ttf", noto_vf, weight)


if __name__ == "__main__":
    main()
