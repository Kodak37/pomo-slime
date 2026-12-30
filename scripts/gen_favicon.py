"""タブのアイコン（frontend/public/app/favicon-32.png）を作る（#362）。

ホーム画面のアイコン（icon-192.png）は 16×16 マスのドット絵を1マス12pxで描いたもの。
各マスの色を取り出して1マス2pxにし、同じ絵の 32×32 にする（ぼかさない）。
使い方: python3 scripts/gen_favicon.py
"""
import os

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = os.path.join(ROOT, 'frontend', 'public', 'app')
SRC = os.path.join(APP, 'icon-192.png')
DST = os.path.join(APP, 'favicon-32.png')
GRID = 16


def main() -> None:
    src = Image.open(SRC).convert('RGB')
    cell = src.width // GRID
    grid = Image.new('RGB', (GRID, GRID))
    for y in range(GRID):
        for x in range(GRID):
            grid.putpixel((x, y), src.getpixel((x * cell + cell // 2, y * cell + cell // 2)))
    # 元の絵がマスの通りに描かれているか（ずれていたら作りなおし方を見なおす）
    for y in range(src.height):
        for x in range(src.width):
            if src.getpixel((x, y)) != grid.getpixel((x // cell, y // cell)):
                raise SystemExit(f'{SRC} が {GRID}×{GRID} マスの絵になっていない（{x},{y}）')
    out = grid.resize((32, 32), Image.NEAREST).quantize(colors=len(grid.getcolors()))
    out.save(DST, optimize=True)
    print(f'{DST}: {os.path.getsize(DST)} バイト')


if __name__ == '__main__':
    main()
