#!/usr/bin/env python3
"""產生書籍掃描器 PDF 隱形文字層用的「無字形」TrueType 字型，輸出為 JS 模組。

字型只有兩個空白字形（.notdef 與 glyph 1），寬度 1000/1000 em。PDF 端以
CIDToGIDMap 把所有 CID 對應到 glyph 1，文字以 3 Tr（隱形）繪製，
因此只要能搜尋、選取、複製即可，不需真正的中文字形。
需要：pip install fonttools
"""
import base64
import io
import os

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

fb = FontBuilder(1000, isTTF=True)
glyphs = [".notdef", "blank"]
fb.setupGlyphOrder(glyphs)
fb.setupCharacterMap({0x20: "blank"})
empty = TTGlyphPen(None).glyph()
fb.setupGlyf({g: empty for g in glyphs})
fb.setupHorizontalMetrics({g: (1000, 0) for g in glyphs})
fb.setupHorizontalHeader(ascent=1000, descent=0)
fb.setupNameTable({"familyName": "GlyphLessFont", "styleName": "Regular"})
fb.setupOS2(sTypoAscender=1000, sTypoDescender=0, usWinAscent=1000, usWinDescent=0)
fb.setupPost()
buf = io.BytesIO()
fb.save(buf)
b64 = base64.b64encode(buf.getvalue()).decode()

out = os.path.join(os.path.dirname(__file__), "..", "book-scanner", "js", "glyphless-font.js")
with open(out, "w", encoding="utf-8") as f:
    f.write("// 由 tools/make_glyphless_font.py 產生：PDF 隱形文字層用的無字形 TrueType 字型（base64）\n")
    f.write(f"export const GLYPHLESS_TTF_BASE64 = '{b64}';\n")
print(out, len(buf.getvalue()), "bytes")
