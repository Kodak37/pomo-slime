"""README の絵（docs/images/*.png）を 256 色にして小さくする（#268）。
フルカラーのままだと1枚 100KB をこえるが、256 色にすると 20KB ほどになる。見た目はほぼ変わらない。

使い方: python3 shrink_png.py <PNG ...>   （Pillow が必要）
"""
import sys
from PIL import Image

for path in sys.argv[1:]:
    img = Image.open(path).convert('RGB')
    img.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(path, optimize=True)
