"""スライムの状態ごとの絵（#87）を、元の GIF（CC0, cute-slime by zhengxiaoyao0716）から作る。

元の絵は 128×128・約240色の細かいドット絵で、手で1ドットずつ描き直すと雰囲気が崩れる。
そこで、元の各コマを「変形」して作る（色・線・ハイライトは元の絵のまま）:
  - melted（とけた）: 背を低く、下ほど横に広げて水たまりのように。ふちを波打たせ、しずくを足す
  - hungry（おなかすいた）: 少しへたって下に広がる。汗のしずく
  - chubby（ぽっちゃり）: 横に太く、おなかをふくらませる
  - fit（ひきしまった）: 細く、少し背を高く。きらっと光る
  - sulky（しょんぼり）: 少し縮こまり、頭の上にどんよりした雲
表情（目と口）も姿ごとに描きかえる（with_face。#103）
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


def warp_smooth(src, fn, ss=3):
    """warp と同じ変形を、1ドットを ss×ss に分けて拾い、平均して作る（#152）。
    縦や横に大きく縮める姿（とけた など）は、最近傍で拾うだけだと拾われなかった行の線やハイライトが抜け、
    まだら（ガビガビ）になっていた"""
    out = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    sp, op = src.load(), out.load()
    offs = [(i + 0.5) / ss - 0.5 for i in range(ss)]
    n = ss * ss
    for y in range(H):
        for x in range(W):
            r = g = b = a = 0
            for oy in offs:
                for ox in offs:
                    s = fn(x + ox, y + oy)
                    if s is None:
                        continue
                    sx, sy = int(round(s[0])), int(round(s[1]))
                    if 0 <= sx < W and 0 <= sy < H:
                        c = sp[sx, sy]
                        r += c[0] * c[3]; g += c[1] * c[3]; b += c[2] * c[3]; a += c[3]
            if a:
                op[x, y] = (round(r / a), round(g / a), round(b / a), round(a / n))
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


# ── 表情（#103）──────────────────────────────────────────────
# 元の絵の目（縦長の黒い楕円）と口を、姿ごとの表情に描きかえる。
# 体を変形してから描く（変形前に1ドットの線を描くと、変形で線がとぎれるため）。手順:
#   1. 元のコマから目と口を消した絵を作り、目と口のある絵と同じように変形する
#   2. 2枚の差が、変形後の目と口の場所になる
#   3. 目と口を消した絵の、その場所に表情を描く
EYE_BOXES = [(OFF + 37, OFF + 48), (OFF + 65, OFF + 77)]   # 元の絵で左目・右目を探す列の範囲
EYE_ROWS = (45, 61)
MOUTH_BOX = ((OFF + 50, OFF + 59), (56, 63))
DARK = (48, 49, 68, 255)
MID = (110, 130, 160, 255)       # 線のふちをなじませる中間の色
SHINE = (250, 252, 255, 255)
FACES = {'melted': 'tired', 'hungry': 'half', 'chubby': 'happy', 'fit': 'shine', 'sulky': 'sad',
         # 育ちの姿（#139・#140）
         'nonbiri': 'calm', 'muscle': 'shine', 'gorigori': 'shine', 'dossiri': 'happy',
         'bouncy': 'happy', 'kirakira': 'shine', 'round': 'happy', 'king': 'shine'}


def lum(c):
    return (c[0] + c[1] + c[2]) / 3


def find_dark(img, xs, ys, th=200):
    p = img.load()
    pts = [(x, y) for y in range(*ys) for x in range(*xs) if p[x, y][3] > 200 and lum(p[x, y]) < th]
    if not pts:
        return None
    return min(x for x, _ in pts), max(x for x, _ in pts), min(y for _, y in pts), max(y for _, y in pts)


def erase_face(f):
    """元のコマから目と口を消す（まわりの体の色でぬる）"""
    g = f.copy()
    eyes = [find_dark(g, xs, EYE_ROWS) for xs in EYE_BOXES]
    mouth = find_dark(g, *MOUTH_BOX)
    if not all(eyes) or not mouth:
        return g
    body = g.getpixel((eyes[0][0] - 3, (eyes[0][2] + eyes[0][3]) // 2))
    p = g.load()
    for x0, x1, y0, y1 in eyes + [mouth]:
        for y in range(y0 - 1, y1 + 2):
            for x in range(x0 - 1, x1 + 2):
                if p[x, y][3] > 200 and lum(p[x, y]) < 205:
                    p[x, y] = body
    return g


def face_boxes(plain, blank):
    """変形後の絵で、目と口がある場所（2枚の差）を、左目・右目・口に分ける"""
    a, b = plain.load(), blank.load()
    pts = [(x, y) for y in range(H) for x in range(W) if a[x, y] != b[x, y] and lum(a[x, y]) < 170]
    if not pts:
        return None
    cx = (min(x for x, _ in pts) + max(x for x, _ in pts)) / 2
    def box(sel):
        q = [pt for pt in pts if sel(pt)]
        return (min(x for x, _ in q), max(x for x, _ in q), min(y for _, y in q), max(y for _, y in q)) if q else None
    width = max(x for x, _ in pts) - min(x for x, _ in pts)
    left = box(lambda pt: pt[0] < cx - width * 0.25)
    right = box(lambda pt: pt[0] > cx + width * 0.25)
    mouth = box(lambda pt: abs(pt[0] - cx) <= width * 0.25)
    if not (left and right and mouth):
        return None
    return [left, right], mouth


def draw_face(g, eyes, mouth, kind):
    mx = (mouth[0] + mouth[1]) // 2
    my = (mouth[2] + mouth[3]) // 2
    for i, (x0, x1, y0, y1) in enumerate(eyes):
        cx = (x0 + x1) // 2
        mid = (y0 + y1) // 2
        if kind == 'calm':       # のんびり: 目をとじて、ほっとした横線の目
            put(g, [(x, mid + 1) for x in range(x0 - 1, x1 + 2)], DARK)
        elif kind == 'tired':      # とけた: 力の抜けた横線の目
            put(g, [(x, mid) for x in range(x0 - 1, x1 + 2)], DARK)
            put(g, [(x, mid + 1) for x in range(x0, x1 + 1)], MID)
        elif kind == 'half':     # はらぺこ: 半分とじた目
            put(g, [(x, y) for y in range(mid, y1 + 1) for x in range(x0, x1 + 1)], DARK)
            put(g, [(x, mid - 1) for x in range(x0 - 1, x1 + 2)], DARK)
        elif kind == 'sad':      # しょんぼり: 下半分だけの目と、外へ下がるまぶた
            put(g, [(x, y) for y in range(mid + 1, y1 + 1) for x in range(x0, x1 + 1)], DARK)
            outer, inner = (x0 - 1, x1 + 1) if i == 0 else (x1 + 1, x0 - 1)
            step = 1 if inner > outer else -1
            xs = list(range(outer, inner + step, step))
            for k, x in enumerate(xs):
                put(g, [(x, mid - 1 - (k * 2) // max(1, len(xs) - 1))], DARK)
        elif kind == 'happy':    # ぽっちゃり: にっこり ^ ^（2ドットの太さ）
            top = mid - 2
            arc = [(x0 - 1, top + 3), (x0, top + 2), (x0 + 1, top + 1), (cx, top), (x1 - 1, top + 1), (x1, top + 2), (x1 + 1, top + 3)]
            if x1 - x0 >= 4:
                arc += [(cx - 1, top), (cx + 1, top)]
            put(g, arc, DARK)
            put(g, [(x, y + 1) for x, y in arc], DARK)
        elif kind == 'shine':    # ひきしまった: 目はそのまま、きらっとした光を足す
            put(g, [(x, y) for y in range(y0, y1 + 1) for x in range(x0, x1 + 1)], DARK)
            put(g, [(x0 + 1, y0 + 1), (x0 + 2, y0 + 1), (x0 + 1, y0 + 2), (x0 + 2, y0 + 2)], SHINE)
            put(g, [(x1 - 1, y1 - 2)], SHINE)
    if kind in ('happy', 'shine', 'calm'):       # 口: にっこり
        put(g, [(mx - 3, my - 1), (mx - 2, my), (mx - 1, my + 1), (mx, my + 1), (mx + 1, my + 1), (mx + 2, my), (mx + 3, my - 1)], DARK)
    elif kind == 'sad':                  # 口: への字
        put(g, [(mx - 3, my + 1), (mx - 2, my), (mx - 1, my - 1), (mx, my - 1), (mx + 1, my - 1), (mx + 2, my), (mx + 3, my + 1)], DARK)
    elif kind == 'half':                 # 口: ぽかんと開いた小さな口
        put(g, [(mx - 1, my - 2), (mx, my - 2), (mx + 1, my - 2), (mx - 2, my - 1), (mx + 2, my - 1), (mx - 2, my), (mx + 2, my), (mx - 1, my + 1), (mx, my + 1), (mx + 1, my + 1)], DARK)
        put(g, [(mx - 1, my - 1), (mx, my - 1), (mx + 1, my - 1), (mx - 1, my), (mx, my), (mx + 1, my)], (190, 80, 100, 255))
    elif kind == 'tired':                # 口: ふにゃっとした波線
        put(g, [(mx - 3, my), (mx - 2, my - 1), (mx - 1, my), (mx, my + 1), (mx + 1, my), (mx + 2, my - 1), (mx + 3, my)], DARK)


def with_face(fn, frames, kind):
    plain = fn(frames)
    blank = fn([erase_face(f) for f in frames])
    out = []
    for a, b in zip(plain, blank):
        boxes = face_boxes(a, b)
        if boxes is None:
            out.append(a)      # 見つからなければ元の顔のまま
            continue
        draw_face(b, boxes[0], boxes[1], kind)
        out.append(b)
    return out


EDGE = (60, 130, 190, 255)
FILL = (152, 230, 239, 255)
HI = (249, 250, 250, 255)


def melted(frames):
    out = []
    n = len(frames)
    for i, f in enumerate(frames):
        t = 2 * math.pi * i / n
        body = warp_smooth(f, body_scale(0.46, 1.05, 1.32, wobble=1.2, t=t))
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


# ── 育ちの姿（#139・#140）──────────────────────────────────
# 直近7日間の世話で決まる姿。1段目より2段目が「進んだ」と一目で分かるよう、変形を強め、飾りを足す。
# 飾りは白・灰色で描く（体の色替えは hue-rotate なので、白なら色が変わらない）
WHITE = (255, 255, 255, 255)
PALE = (214, 226, 236, 255)
GRAY = (120, 132, 150, 255)


def uniform(sy, sx):
    """足元を基準に、縦を sy 倍、横を sx 倍"""
    return body_scale(sy, sx, sx)


def sparkle(img, x, y, r=3, color=WHITE):
    put(img, [(x, y - k) for k in range(1, r + 1)] + [(x, y + k) for k in range(1, r + 1)]
        + [(x - k, y) for k in range(1, r + 1)] + [(x + k, y) for k in range(1, r + 1)], color)
    put(img, [(x, y)], WHITE)


def arms(img, size, y_frac=0.45):
    """左右に力こぶ（体の色の丸）。体のふちを探して、その外側にくっつける"""
    p = img.load()
    y = int(BASE - (BASE - TOP) * y_frac)
    row = [x for x in range(W) if p[x, y][3] > 200]
    if not row:
        return
    left, right = min(row), max(row)
    body = p[(left + right) // 2 - 14, y]
    edge = p[left, y]
    for cx, sign in ((left + size // 3, -1), (right - size // 3, 1)):
        cy = y - size // 2
        fill, rim = [], []
        for yy in range(cy - size, cy + size + 1):
            for xx in range(cx - size, cx + size + 1):
                d = math.hypot((xx - cx) / size, (yy - cy) / (size * 0.85))
                if d <= 1:
                    (rim if d > 0.78 else fill).append((xx, yy))
        put(img, fill, body)
        put(img, rim, edge)
        put(img, [(cx - sign * (size // 3), cy - size // 2)], WHITE)


def headband(img):
    """おでこのはちまき（白）。頭のてっぺんから少し下の行に、体の幅いっぱいに引く"""
    p = img.load()
    top = next((y for y in range(H) if sum(1 for x in range(W) if p[x, y][3] > 200) >= 6), TOP)
    for y in range(top + 17, top + 23):
        xs = [x for x in range(W) if p[x, y][3] > 200]
        if xs:
            put(img, [(x, y) for x in range(min(xs), max(xs) + 1)], WHITE if y < top + 21 else PALE)
    # 結び目のたれ
    xs = [x for x in range(W) if p[x, top + 19][3] > 200]
    if xs:
        tx = max(xs)
        put(img, [(tx + 1, top + 19), (tx + 2, top + 20), (tx + 3, top + 21), (tx + 2, top + 22), (tx + 4, top + 22), (tx + 3, top + 23), (tx + 5, top + 23)], WHITE)


def nonbiri(frames):
    return [warp(f, uniform(0.94, 1.06)) for f in frames]


def muscle(frames):
    out = []
    for f in frames:
        g = warp(f, body_scale(1.04, 1.1, 0.92))   # 肩が広く、足元が細い
        arms(g, 8, 0.36)
        out.append(g)
    return out


def gorigori(frames):
    out = []
    for i, f in enumerate(frames):
        g = warp(f, body_scale(1.08, 1.2, 0.9))
        arms(g, 11, 0.38)
        headband(g)
        if (i // 3) % 4 == 0:
            sparkle(g, CX + 46, 26, 3)
        out.append(g)
    return out


def dossiri(frames):
    def fn(x, y):
        if y > BASE:
            return None
        src_y = BASE - (BASE - y) / 0.9
        v = max(0.0, min(1.0, (BASE - src_y) / (BASE - TOP)))
        sx = 1.3 + 0.08 * math.sin(math.pi * v)
        return (CX + (x - CX) / sx, src_y)
    return [warp(f, fn) for f in frames]


def bouncy(frames):
    out = []
    n = len(frames)
    for i, f in enumerate(frames):
        g = warp(f, body_scale(1.1, 0.9, 0.96))    # 背が高く、ばねのよう
        # 足元の、はねた跡の線
        put(g, [(CX - 34 + k, BASE + 3) for k in range(6)] + [(CX + 29 + k, BASE + 3) for k in range(6)], PALE)
        # ゆっくり上がる音符
        y = 34 - (i * 2) % 16
        x = CX + 40
        put(g, [(x, y - k) for k in range(7)] + [(x + 1, y - 6), (x + 2, y - 5)], WHITE)
        put(g, [(x - 2, y), (x - 1, y), (x - 2, y + 1), (x - 1, y + 1), (x - 3, y)], WHITE)
        out.append(g)
    return out


def kirakira(frames):
    out = []
    pos = [(-50, 26, 4), (46, 16, 5), (-44, 62, 3), (54, 58, 4), (8, 6, 3)]
    for i, f in enumerate(frames):
        g = warp(f, body_scale(1.12, 0.9, 0.96))
        for k, (dx, y, r) in enumerate(pos):
            if (i // 2 + k) % 3 != 0:       # 順番にまたたく
                sparkle(g, CX + dx, y, r)
                put(g, [(CX + dx - 1, y - 1), (CX + dx + 1, y - 1), (CX + dx - 1, y + 1), (CX + dx + 1, y + 1)], PALE)
        out.append(g)
    return out


def round_(frames):
    return [warp(f, uniform(0.9, 1.14)) for f in frames]


def king(frames):
    out = []
    n = len(frames)
    for i, f in enumerate(frames):
        body = warp(f, uniform(0.98, 1.22))
        g = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        # 体のまわりの、ゆっくり回る光の粒（後光）
        for k in range(12):
            a = 2 * math.pi * (k / 12 + i / (n * 3))
            x = int(round(CX + 70 * math.cos(a)))
            y = int(round(72 + 46 * math.sin(a)))
            if y < BASE - 2:
                put(g, [(x + dx, y + dy) for dx in (-2, -1, 0, 1, 2) for dy in (-1, 0, 1) if abs(dx) + abs(dy) <= 2], PALE)
                put(g, [(x, y), (x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)], WHITE)
        g.alpha_composite(body)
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
    for name, fn in [('normal', normal), ('melted', melted), ('hungry', hungry), ('chubby', chubby), ('fit', fit), ('sulky', sulky),
                     ('nonbiri', nonbiri), ('muscle', muscle), ('gorigori', gorigori), ('dossiri', dossiri),
                     ('bouncy', bouncy), ('kirakira', kirakira), ('round', round_), ('king', king)]:
        out = with_face(fn, frames, FACES[name]) if name in FACES else fn(frames)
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
