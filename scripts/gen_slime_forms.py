"""スライムの状態ごとの絵（#87）を、元の GIF（CC0, cute-slime by zhengxiaoyao0716）から作る。

元の絵は 128×128・約240色の細かいドット絵で、手で1ドットずつ描き直すと雰囲気が崩れる。
そこで、元の各コマを「変形」して作る（色・線・ハイライトは元の絵のまま）:
  - melted（とけた）: 背を低く、下ほど横に広げて水たまりのように。ふちを波打たせ、しずくを足す
  - hungry（おなかすいた）: 少しへたって下に広がる。汗のしずく
  - chubby（ぽっちゃり）: 横に太く、おなかをふくらませる
  - fit（ひきしまった）: 細く、少し背を高く。きらっと光る
  - sulky（しょんぼり）: 少し縮こまり、頭の上にどんよりした雲
出力は 160×128（太った姿が収まるよう横を広げた）。頭の位置は frontend/src/art/slimeForms.ts に書き出す。

使い方: python3 scripts/gen_slime_forms.py   （Pillow が必要）
"""
import json
import math
import os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'frontend', 'public', 'slime', 'idle.gif')
OUT_DIR = os.path.join(ROOT, 'frontend', 'public', 'slime', 'forms')
META_TS = os.path.join(ROOT, 'frontend', 'src', 'art', 'slimeForms.ts')

W, H = 160, 128
OFF = (W - 128) // 2      # 元の絵を横に寄せる量
BASE = 109                # 元の絵の足元の行
CX = 66 + OFF             # 体の中心の列（出力の座標）
TOP = 23                  # 元の絵の頭のてっぺんの行


def load_frames():
    im = Image.open(SRC)
    frames = []
    for i in range(im.n_frames):
        im.seek(i)
        f = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        f.paste(im.convert('RGBA'), (OFF, 0))
        frames.append(f)
    return frames, im.info.get('duration', 80)


def warp(src, fn):
    """出力の各ドットが、元の絵のどこから来るかを fn(x, y) で決める（最近傍で拾う）"""
    out = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    sp, op = src.load(), out.load()
    for y in range(H):
        for x in range(W):
            s = fn(x, y)
            if s is None:
                continue
            sx, sy = int(round(s[0])), int(round(s[1]))
            if 0 <= sx < W and 0 <= sy < H:
                op[x, y] = sp[sx, sy]
    return out


def body_scale(sy, sx_top, sx_bottom, wobble=0.0, t=0.0):
    """足元を基準に、縦を sy 倍、横を上で sx_top 倍・下で sx_bottom 倍にする変形"""
    def fn(x, y):
        if y > BASE:
            return None
        src_y = BASE - (BASE - y) / sy
        v = max(0.0, min(1.0, (BASE - src_y) / (BASE - TOP)))  # 0=足元, 1=頭
        sx = sx_bottom + (sx_top - sx_bottom) * v
        dx = wobble * math.sin(y * 0.35 + t) if wobble else 0
        return (CX + (x - CX - dx) / sx, src_y)
    return fn


def put(img, pts, color):
    p = img.load()
    for x, y in pts:
        if 0 <= x < W and 0 <= y < H:
            p[x, y] = color


def drop(img, x, y, r, edge, fill, hi):
    """しずく（上がとがった丸）"""
    pts_e, pts_f = [], []
    for dy in range(-r * 2, r + 1):
        for dx in range(-r, r + 1):
            rr = r if dy >= 0 else r * (1 + dy / (2 * r))
            d = math.hypot(dx, max(dy, 0)) if dy >= 0 else abs(dx)
            if d <= rr:
                (pts_e if d > rr - 1 else pts_f).append((x + dx, y + dy))
    put(img, pts_f, fill)
    put(img, pts_e, edge)
    put(img, [(x - max(1, r // 2), y)], hi)


EDGE = (60, 130, 190, 255)
FILL = (152, 230, 239, 255)
HI = (249, 250, 250, 255)


def melted(frames):
    out = []
    n = len(frames)
    for i, f in enumerate(frames):
        t = 2 * math.pi * i / n
        body = warp(f, body_scale(0.46, 1.05, 1.32, wobble=1.2, t=t))
        g = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        # 体の下に広がる水たまり（ふちがゆっくり波打つ）
        rx = 74 + 2 * math.sin(t)
        pool_e, pool_f = [], []
        for y in range(BASE - 6, BASE + 8):
            for x in range(W):
                d = ((x - CX) / rx) ** 2 + ((y - BASE) / 6.5) ** 2
                if d <= 1:
                    (pool_e if d > 0.8 else pool_f).append((x, y))
        put(g, pool_f, (152, 230, 239, 210))
        put(g, pool_e, (80, 160, 205, 230))
        put(g, [(CX - 40 + k, BASE + 2) for k in range(10)], (230, 248, 250, 230))
        g.alpha_composite(body)
        # 体のふちを伝って落ちるしずく（ゆっくり伸び縮みする）
        for k, bx in enumerate((CX - 50, CX + 46)):
            grow = int(3 * (1 + math.sin(t + k * 2.1)))
            drop(g, bx, BASE - 10 + grow, 3, EDGE, FILL, HI)
        out.append(g)
    return out


def hungry(frames):
    out = []
    for i, f in enumerate(frames):
        g = warp(f, body_scale(0.8, 0.98, 1.12))
        # 汗のしずく（ゆっくり下がる）
        y = 46 + (i % 12)
        drop(g, CX + 40, y, 3, EDGE, FILL, HI)
        out.append(g)
    return out


def chubby(frames):
    def fn(x, y):
        if y > BASE:
            return None
        src_y = BASE - (BASE - y) / 0.95
        v = max(0.0, min(1.0, (BASE - src_y) / (BASE - TOP)))
        sx = 1.22 + 0.12 * math.sin(math.pi * v)  # おなかのあたりが一番太い
        return (CX + (x - CX) / sx, src_y)
    return [warp(f, fn) for f in frames]


def fit(frames):
    out = []
    n = len(frames)
    for i, f in enumerate(frames):
        g = warp(f, body_scale(1.06, 0.86, 0.9))
        # きらっ（数コマだけ光る）
        if (i // 3) % 4 == 0:
            sx, sy = CX + 36, 30
            put(g, [(sx, sy - 3), (sx, sy - 2), (sx, sy - 1), (sx, sy + 1), (sx, sy + 2), (sx, sy + 3),
                    (sx - 3, sy), (sx - 2, sy), (sx - 1, sy), (sx + 1, sy), (sx + 2, sy), (sx + 3, sy)], (255, 236, 140, 255))
            put(g, [(sx, sy)], (255, 255, 255, 255))
        out.append(g)
    return out


def sulky(frames):
    out = []
    n = len(frames)
    for i, f in enumerate(frames):
        g = warp(f, body_scale(0.9, 0.94, 1.0))
        # 頭の上のどんよりした雲（左右に少しゆれる）と雨つぶ
        cx = CX - 2 + int(round(2 * math.sin(2 * math.pi * i / n)))
        cy = 14
        cloud_f, cloud_e = [], []
        puffs = [(-14, 2, 9), (-2, -3, 11), (12, 1, 9), (0, 4, 13)]
        for x in range(cx - 26, cx + 26):
            for y in range(cy - 16, cy + 12):
                inside = [((x - cx - px) / r) ** 2 + ((y - cy - py) / (r * 0.75)) ** 2 for px, py, r in puffs]
                m = min(inside)
                if m <= 1:
                    (cloud_e if m > 0.78 else cloud_f).append((x, y))
        put(g, cloud_f, (138, 144, 160, 240))
        put(g, cloud_e, (88, 94, 112, 255))
        put(g, [(cx - 8 + k, cy - 9) for k in range(8)], (180, 186, 200, 255))
        for k, rx in enumerate((-10, 0, 10)):
            ry = cy + 12 + ((i * 2 + k * 5) % 12)
            put(g, [(cx + rx, ry), (cx + rx, ry + 1), (cx + rx, ry + 2)], (110, 165, 225, 255))
        out.append(g)
    return out


def normal(frames):
    return frames


def head_of(img):
    """頭のてっぺん（不透明な最初の行）と、その行の中心"""
    p = img.load()
    for y in range(H):
        xs = [x for x in range(W) if p[x, y][3] > 128 and p[x, y][1] > 200 and p[x, y][2] > p[x, y][0]]  # 体の水色だけ（雲などは数えない）
        if len(xs) >= 6:
            return y, (min(xs) + max(xs)) / 2
    return TOP, CX


def save_gif(frames, path, duration):
    # 透明を保ったまま保存する（パレット化で色が少し減るが、元も GIF なので同じ条件）
    pal = [f.convert('RGBA') for f in frames]
    pal[0].save(path, save_all=True, append_images=pal[1:], duration=duration, loop=0, disposal=2,
                transparency=0, optimize=False)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    frames, duration = load_frames()
    meta = {}
    for name, fn in [('normal', normal), ('melted', melted), ('hungry', hungry), ('chubby', chubby), ('fit', fit), ('sulky', sulky)]:
        out = fn(frames)
        save_gif(out, os.path.join(OUT_DIR, f'{name}.gif'), duration * (2 if name == 'melted' else 1))
        top, cx = head_of(out[0])
        meta[name] = {'headTop': round(top / H, 4), 'headCenterX': round(cx / W, 4)}
        print(name, meta[name])
    with open(META_TS, 'w') as f:
        f.write('// scripts/gen_slime_forms.py が書き出す。手で直さない\n')
        f.write('// 状態ごとの絵（public/slime/forms/*.gif、160×128）での、頭のてっぺん（高さに対する割合）と頭の中心（幅に対する割合）\n')
        f.write('export const FORM_GIF_SIZE = { w: 160, h: 128 }\n')
        f.write('export const FORM_HEAD: Record<string, { headTop: number; headCenterX: number }> = ')
        f.write(json.dumps(meta, ensure_ascii=False, indent=2))
        f.write('\n')


if __name__ == '__main__':
    main()
