"""screenshots.mjs が撮った動きの連続写真（out/<before|after>/motion-<id>/NN.png）を、
1つの GIF（out/<before|after>/motion-<id>.gif）にまとめる（#97）。
ドット絵が見やすいよう2倍に拡大し、1コマ80ミリ秒（スライムの絵と同じ速さ）で繰り返す。

使い方: python3 motion_gif.py out
"""
import glob
import os
import sys
from PIL import Image

root = sys.argv[1]
for d in sorted(glob.glob(os.path.join(root, '*', 'motion-*'))):
    if not os.path.isdir(d):
        continue
    files = sorted(glob.glob(os.path.join(d, '*.png')))
    if not files:
        continue
    frames = []
    for f in files:
        im = Image.open(f).convert('RGB')
        frames.append(im.resize((im.width * 2, im.height * 2), Image.NEAREST))
    out = d.rstrip('/') + '.gif'
    frames[0].save(out, save_all=True, append_images=frames[1:], duration=80, loop=0, optimize=True)
    print(out, len(frames), 'コマ')
