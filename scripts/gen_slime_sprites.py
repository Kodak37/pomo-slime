"""スライムの GIF を、全コマを横に並べた1枚絵（スプライト）にし、各コマの頭の動きを書き出す（#97）。

GIF のままだと、ブラウザが勝手に再生するので、頭にのせた帽子をコマに合わせて動かせない
（帽子が頭の上下についていかず、上から貼っただけに見えた）。
そこで画面側（SlimeFigure）が1コマずつ絵を切り替え、同じコマ番号で帽子の位置も動かす。

- 元の GIF（idle / jump / move）は、頭のてっぺん（体の中心付近の列で一番上のドット）を各コマで測る
- 状態ごとの絵（forms/*.gif）は idle の各コマを変形して作っているので（gen_slime_forms.py）、
  頭の動きは idle と同じ量にする（雲やしずくなどの飾りを頭と間違えないため）
- 頭の星だけを抜き出した1枚絵（*-star.png）も書き出す（#121）。画面ではからだの絵の上に重ね、
  からだとは別の色にできるようにする（からだの色を変えると、星も一緒に色が回っていた）
- ほっぺだけを抜き出した1枚絵（*-cheek.png）も書き出す（#130）。頭の星の色を変えると、ほっぺも同じ色になる
- 出力: frontend/public/slime/sprites/*.png と frontend/src/art/slimeSprites.ts

使い方: python3 scripts/gen_slime_sprites.py   （Pillow が必要。gen_slime_forms.py のあとに実行する）
"""
import colorsys
import json
import os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUB = os.path.join(ROOT, 'frontend', 'public', 'slime')
OUT_DIR = os.path.join(PUB, 'sprites')
META_TS = os.path.join(ROOT, 'frontend', 'src', 'art', 'slimeSprites.ts')

GAP = 2           # コマの間のすき間（拡大したときに隣のコマがにじまないように）
ORIGINALS = ['idle', 'jump', 'move']
FORMS = ['normal', 'melted', 'hungry', 'chubby', 'fit', 'sulky',
         'nonbiri', 'muscle', 'gorigori', 'dossiri', 'bouncy', 'kirakira', 'round', 'king']
BODY_CX = 66      # 元の絵の体の中心の列


def frames_of(path):
    im = Image.open(path)
    out = []
    for i in range(im.n_frames):
        im.seek(i)
        out.append((im.convert('RGBA'), im.info.get('duration', 80)))
    return out


def head_of(img):
    """頭のてっぺんの行と、そこから4行下での頭の中心の列"""
    px = img.load()
    w, h = img.size
    opaque = lambda x, y: px[x, y][3] > 128
    top = next(y for y in range(h) if any(opaque(x, y) for x in range(BODY_CX - 8, BODY_CX + 9)))
    row = top + 4
    xs = [x for x in range(w) if opaque(x, row)]
    return top, (min(xs) + max(xs)) / 2 if xs else BODY_CX


def motion(frames):
    """各コマの頭の上下の動き（1コマ目からのドット数）。
    左右の中心も測れるが、どの絵も左右には動かず、測ると±1ドットのゆれが出て帽子がぷるぷるするので使わない"""
    tops = [head_of(f)[0] for f, _ in frames]
    return [t - tops[0] for t in tops]


def is_star(p):
    """頭の星のドット（きいろ）。からだは水色・白・紺、ほっぺはピンクなので、黄色の色相だけで分けられる"""
    if p[3] <= 128:
        return False
    h, s, _ = colorsys.rgb_to_hsv(*(c / 255 for c in p[:3]))
    return 25 / 360 <= h <= 75 / 360 and s >= 0.15


def is_cheek(p):
    """ほっぺのドット（うすいピンク）。からだの水色・白・紺とは色相で分けられる"""
    if p[3] <= 128:
        return False
    h, s, v = colorsys.rgb_to_hsv(*(c / 255 for c in p[:3]))
    return 285 / 360 <= h <= 345 / 360 and s >= 0.08 and v >= 0.6


def only(img, keep):
    out = Image.new('RGBA', img.size, (0, 0, 0, 0))
    src, dst = img.load(), out.load()
    w, h = img.size
    for y in range(h):
        for x in range(w):
            if keep(src[x, y]):
                dst[x, y] = src[x, y]
    return out


def star_only(img):
    return only(img, is_star)


def write_sheet(name, frames):
    w, h = frames[0][0].size
    sheet = Image.new('RGBA', ((w + GAP) * len(frames), h), (0, 0, 0, 0))
    for i, (f, _) in enumerate(frames):
        sheet.paste(f, (i * (w + GAP), 0))
    # 元の GIF と同じく256色にする（色数を減らすとファイルが約1/8になる。見た目は変わらない）
    sheet = sheet.quantize(colors=256, method=Image.Quantize.FASTOCTREE)
    sheet.save(os.path.join(OUT_DIR, f'{name}.png'), optimize=True)
    star = Image.new('RGBA', ((w + GAP) * len(frames), h), (0, 0, 0, 0))
    for i, (f, _) in enumerate(frames):
        star.paste(star_only(f), (i * (w + GAP), 0))
    star.save(os.path.join(OUT_DIR, f'{name}-star.png'), optimize=True)
    cheek = Image.new('RGBA', ((w + GAP) * len(frames), h), (0, 0, 0, 0))
    for i, (f, _) in enumerate(frames):
        cheek.paste(only(f, is_cheek), (i * (w + GAP), 0))
    cheek.save(os.path.join(OUT_DIR, f'{name}-cheek.png'), optimize=True)
    return w, h


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    meta = {}
    idle_motion = None
    for name in ORIGINALS:
        frames = frames_of(os.path.join(PUB, f'{name}.gif'))
        w, h = write_sheet(name, frames)
        dy = motion(frames)
        if name == 'idle':
            idle_motion = dy
        meta[name] = {'w': w, 'h': h, 'frames': len(frames), 'frameMs': frames[0][1], 'dy': dy}
    for form in FORMS:
        frames = frames_of(os.path.join(PUB, 'forms', f'{form}.gif'))
        assert len(frames) == len(idle_motion), form
        w, h = write_sheet(f'form-{form}', frames)
        meta[f'form-{form}'] = {'w': w, 'h': h, 'frames': len(frames), 'frameMs': frames[0][1], 'dy': idle_motion}

    with open(META_TS, 'w', encoding='utf-8') as fp:
        fp.write('// scripts/gen_slime_sprites.py が書き出す。手で直さない\n')
        fp.write('// スライムの1枚絵（public/slime/sprites/*.png、コマを横に並べたもの）の大きさ・コマ数・1コマの長さと、\n')
        fp.write('// 各コマで頭が1コマ目から上下にどれだけ動いたか（元の絵のドット数。下向きが正）\n')
        fp.write(f'export const SPRITE_GAP = {GAP}\n')
        fp.write('export interface SpriteMeta { w: number; h: number; frames: number; frameMs: number; dy: number[] }\n')
        fp.write('export const SPRITES: Record<string, SpriteMeta> = ')
        fp.write(json.dumps(meta, indent=2))
        fp.write('\n')
    for k, v in meta.items():
        print(k, v['frames'], v['frameMs'], 'dy', v['dy'])


if __name__ == '__main__':
    main()
