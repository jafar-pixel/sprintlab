"""PROVEN GIFs on a dark gym set like the reference video: grey stone wall panels, a lit baseboard strip,
dark rubber floor tiles in perspective, contact shadow. Figures are not altered, only scaled."""
import sys, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageSequence

def noise(W, H, seed=7):
    rng = np.random.default_rng(seed); out = np.zeros((H, W))
    for s, a in [(6, .15), (14, .35), (30, .7), (60, 1.0), (120, .8)]:
        g = rng.random((H // s + 2, W // s + 2))
        out += a * np.array(Image.fromarray((g * 255).astype('uint8')).resize((W + 2 * s, H + 2 * s), Image.BICUBIC))[s:s + H, s:s + W] / 255
    out = (out - out.min()) / (out.max() - out.min())
    return out

def gym(W, H, wall_h, accent):
    n = noise(W, wall_h)
    marble = (24 + 40 * n ** 1.8).astype('uint8')
    wall = Image.fromarray(np.stack([marble, marble, (marble * 1.04).clip(0, 255).astype('uint8')], -1), 'RGB')
    d = ImageDraw.Draw(wall)
    for x in (int(W * .24), int(W * .62), int(W * .93)):      # panel seams
        d.line((x, 0, x, wall_h), fill=(12, 13, 15), width=3)
    # darker toward the edges and top
    vig = Image.new('L', (W, wall_h), 0); ImageDraw.Draw(vig).ellipse((-W * .3, -wall_h * .2, W * 1.3, wall_h * 1.6), fill=255)
    wall = Image.composite(wall, Image.new('RGB', (W, wall_h), (9, 10, 12)), vig.filter(ImageFilter.GaussianBlur(W * .12)))
    img = Image.new('RGB', (W, H), (14, 15, 17)); img.paste(wall, (0, 0))
    # floor tiles in perspective
    d = ImageDraw.Draw(img); vx, fh = W / 2, H - wall_h
    for k in range(1, 7):
        y = wall_h + fh * (k / 6) ** 1.6
        d.line((0, y, W, y), fill=(34, 36, 40), width=2)
    for k in range(-6, 7):
        d.line((vx + k * W * .09, wall_h, vx + k * W * .42, H), fill=(34, 36, 40), width=2)
    # lit baseboard strip and its glow on wall and floor
    strip = Image.new('L', (W, H), 0); ImageDraw.Draw(strip).rectangle((0, wall_h - 5, W, wall_h + 1), fill=255)
    halo = strip.filter(ImageFilter.GaussianBlur(9)).point(lambda v: int(v * .7))
    img = Image.composite(Image.new('RGB', (W, H), accent), img, halo)
    img = Image.composite(Image.new('RGB', (W, H), accent), img, strip)
    return img

ORANGE, CYAN = (255, 132, 43), (55, 201, 255)
LOGO = Image.open('/home/claude/sprintlab/frontend/public/brand/proven-neon-p.png').convert('RGBA')

def rings(W, H, phase, color):
    # pulsing rings half off the left and right edges, like the reference player
    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(layer)
    cy = int(H * .52)
    for side in (-1, 1):
        cx = 0 if side < 0 else W
        for k, r in enumerate((W * .06, W * .095, W * .13)):
            a = int(200 * (0.35 + 0.65 * ((phase + k / 3) % 1)))  # each ring brightens in turn
            d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=color + (a,), width=3)
    return layer.filter(ImageFilter.GaussianBlur(0.6))

def clean(src, dst, size=480, accent=ORANGE, slow=1.5):
    im = Image.open(src)
    frames = [f.convert('RGBA') for f in ImageSequence.Iterator(im)]
    durs = [f.info.get('duration', im.info.get('duration', 100)) for f in ImageSequence.Iterator(im)]
    box = None
    for f in frames:
        b = f.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
        if b: box = b if not box else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
    w, h = box[2] - box[0], box[3] - box[1]
    W = H = size
    scale = min(W * .86 / w, H * .80 / h)
    nw, nh = int(w * scale), int(h * scale)
    feet = int(H * .90); ox, oy = (W - nw) // 2, feet - nh
    wall_h = int(H * .64)
    bg = gym(W, H, wall_h, accent)
    sh = Image.new('L', (W, H), 0)
    ImageDraw.Draw(sh).ellipse((ox + nw * .12, feet - 7, ox + nw * .88, feet + 9), fill=150)
    bg = Image.composite(Image.new('RGB', (W, H), (0, 0, 0)), bg, sh.filter(ImageFilter.GaussianBlur(7)))
    lw = int(W * .16); logo = LOGO.resize((lw, int(LOGO.height * lw / LOGO.width)), Image.LANCZOS)
    out = []
    for i, f in enumerate(frames):
        a = f.crop(box).resize((nw, nh), Image.LANCZOS)
        fr = bg.copy().convert('RGBA'); fr.alpha_composite(a, (ox, oy))
        fr.alpha_composite(rings(W, H, i / len(frames), ORANGE))
        fr.alpha_composite(logo, (int(W * .035), int(H * .035)))
        out.append(fr.convert('RGB').convert('P', palette=Image.ADAPTIVE, colors=255))
    out[0].save(dst, save_all=True, append_images=out[1:], duration=[int(d * slow) for d in durs], loop=0, optimize=True, disposal=1)

if __name__ == '__main__':
    clean(sys.argv[1], sys.argv[2])
