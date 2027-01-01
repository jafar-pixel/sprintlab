"""PROVEN exercise demo videos from the neon GIFs: AI-sharpened (FSRCNN x2), smoothed to 60 fps by motion
interpolation, on the studio background, pulsing rings and logo drawn per frame. Output: looping MP4 (H.264)."""
import os, sys, subprocess, tempfile, shutil
import numpy as np, cv2
from PIL import Image, ImageSequence, ImageDraw, ImageFilter
sys.path.insert(0, os.path.dirname(__file__))
import importlib.util as _u; _s = _u.spec_from_file_location('gym', os.path.join(os.path.dirname(__file__), 'gif-studio.py')); gym = _u.module_from_spec(_s); _s.loader.exec_module(gym)

SR = cv2.dnn_superres.DnnSuperResImpl_create(); SR.readModel('/home/claude/gen/sr/FSRCNN_x2.pb'); SR.setModel('fsrcnn', 2)
SIZE, FPS, SLOW = 720, 60, 1.5

def sharp(f):
    a = np.array(f.convert('RGBA'))
    rgb = SR.upsample(cv2.cvtColor(a[..., :3], cv2.COLOR_RGB2BGR))
    al = cv2.resize(a[..., 3], None, fx=2, fy=2, interpolation=cv2.INTER_LINEAR)
    return Image.fromarray(np.dstack([cv2.cvtColor(rgb, cv2.COLOR_BGR2RGB), al]), 'RGBA')

def make(src, dst, logo_on=True):
    im = Image.open(src)
    frames = [sharp(f) for f in ImageSequence.Iterator(im)]
    dur = (im.info.get('duration') or 100) * SLOW / 1000
    box = None
    for f in frames:
        b = f.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox()
        if b: box = b if not box else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
    w, h = box[2] - box[0], box[3] - box[1]; W = H = SIZE
    s = min(W * .86 / w, H * .80 / h); nw, nh = int(w * s), int(h * s)
    feet = int(H * .90); ox, oy = (W - nw) // 2, feet - nh
    bg = gym.gym(W, H, int(H * .64), gym.ORANGE)
    sh = Image.new('L', (W, H), 0); ImageDraw.Draw(sh).ellipse((ox + nw * .12, feet - 10, ox + nw * .88, feet + 12), fill=150)
    bg = Image.composite(Image.new('RGB', (W, H), (0, 0, 0)), bg, sh.filter(ImageFilter.GaussianBlur(10)))
    tmp = tempfile.mkdtemp()
    try:
        seq = frames + frames[:1]                      # wrap so the loop interpolates back to the start
        for i, f in enumerate(seq):
            fr = bg.copy().convert('RGBA'); fr.alpha_composite(f.crop(box).resize((nw, nh), Image.LANCZOS), (ox, oy))
            fr.convert('RGB').save(f'{tmp}/s{i:03d}.png')
        n_out = int(round(len(frames) * dur * FPS))
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', f'{1 / dur:.5f}', '-i', f'{tmp}/s%03d.png',
                        '-vf', f'minterpolate=fps={FPS}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1', f'{tmp}/m%04d.png'], check=True)
        mids = sorted(x for x in os.listdir(tmp) if x.startswith('m'))
        mids = mids[:min(n_out, len(mids) - 1)]          # the last frame is the first again: drop it for a seamless loop
        lw = int(W * .16); logo = gym.LOGO.resize((lw, int(gym.LOGO.height * lw / gym.LOGO.width)), Image.LANCZOS)
        period = len(frames) * dur                     # rings pulse once per rep
        enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                                '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', dst], stdin=subprocess.PIPE)
        for k, m in enumerate(mids):
            fr = Image.open(f'{tmp}/{m}').convert('RGBA')
            fr.alpha_composite(gym.rings(W, H, (k / FPS) / period, gym.ORANGE))
            if logo_on: fr.alpha_composite(logo, (int(W * .035), int(H * .035)))
            enc.stdin.write(fr.convert('RGB').tobytes())
        enc.stdin.close(); enc.wait()
    finally:
        shutil.rmtree(tmp)

if __name__ == '__main__':
    make(sys.argv[1], sys.argv[2], logo_on='--no-logo' not in sys.argv)
