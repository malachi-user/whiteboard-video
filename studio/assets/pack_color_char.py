#!/usr/bin/env python3
# Whiteboard "draw then color" packer for a Codex cartoon (thick black outlines, flat fills, magenta #FF00FF bg).
#
#   python3 assets/pack_color_char.py <src.png> <slug> [--max 900] [--line 70] [--k 12]
#   -> films/lib/wb-char-<slug>.js   window.WB_CHARS[slug] = {w, h, line, strokes, regions, misc}
#   -> assets/cut/<slug>-lines.png / <slug>-regions.png   (previews: check by eye)
#
# line    : outline layer (RGBA webp) — revealed along `strokes` (pen paths, flat [x,y,...], ordered top-down)
# regions : flat-color areas, grouped by marker color; each {img,x,y,w,h,bw,zig,col} is revealed by a zig-zag
#           scribble of width bw (the "coloring" pass), lines are drawn on top so edges stay crisp
# misc    : leftover tiny areas (eyes, specks) — faded in at the end of the color pass
# Needs numpy, scipy and Pillow:  pip install numpy scipy pillow
import base64, io, json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as ndi

args = sys.argv[1:]
src, slug = Path(args[0]), args[1]
opt = lambda k, d: type(d)(args[args.index(k) + 1]) if k in args else d
MX, LINE_T, K = opt('--max', 900), opt('--line', 70), opt('--k', 12)
root = Path(__file__).resolve().parent.parent

# ---- key + despill (same as pack_codex_asset.py) ---------------------------------------------
a = np.array(Image.open(src).convert('RGB')).astype(float)
border = np.concatenate([a[:6].reshape(-1, 3), a[-6:].reshape(-1, 3), a[:, :6].reshape(-1, 3), a[:, -6:].reshape(-1, 3)])
key = np.median(border, axis=0)
alpha = np.clip((np.sqrt(((a - key) ** 2).sum(-1)) / 255. - .22) / (.50 - .22), 0, 1)
r, g, b = a[..., 0], a[..., 1], a[..., 2]
spill = np.clip(np.minimum(r, b) - g, 0, None); a[..., 0] = r - spill; a[..., 2] = b - spill
A = np.array(Image.fromarray((alpha * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.GaussianBlur(1.0))) / 255.
ys, xs = np.where(alpha > .5)
box = (int(xs.min()) - 4, int(ys.min()) - 4, int(xs.max()) + 5, int(ys.max()) + 5)
rgb = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).crop(box)
al = Image.fromarray((A * 255).astype(np.uint8)).crop(box)
s = min(1, MX / max(rgb.size))
if s < 1:
    sz = (round(rgb.width * s), round(rgb.height * s)); rgb = rgb.resize(sz, Image.LANCZOS); al = al.resize(sz, Image.LANCZOS)
RGB = np.array(rgb).astype(float); AL = np.array(al) / 255.
H, W = AL.shape
luma = RGB @ [.299, .587, .114]
chroma = RGB.max(-1) - RGB.min(-1)

# ---- outline layer ---------------------------------------------------------------------------
line_soft = np.clip((LINE_T + 35 - luma) / 70, 0, 1) * (chroma < 60) * AL
line = (luma < LINE_T) & (chroma < 55) & (AL > .5)

def webp(arr_rgba, q=90):
    im = Image.fromarray(arr_rgba.astype(np.uint8), 'RGBA'); buf = io.BytesIO(); im.save(buf, 'WEBP', quality=q, method=6)
    return 'data:image/webp;base64,' + base64.b64encode(buf.getvalue()).decode(), im

L = np.dstack([RGB.clip(0, 70), line_soft * 255])
line_src, line_im = webp(L)

# ---- pen paths over the outline (4px cells, greedy walk, lift on jumps) ------------------------
C = 4
hh, ww = H // C, W // C
cells = line[:hh * C, :ww * C].reshape(hh, C, ww, C).mean((1, 3)) > .2
lab, n = ndi.label(cells, structure=np.ones((3, 3)))
pts = {int(i): np.argwhere(lab == i) for i in range(1, n + 1)}
comps = sorted([p for p in pts.values() if len(p) >= 3], key=lambda p: p[:, 0].min())
strokes, end = [], np.array([0, ww / 2])
while comps:
    # next component: nearest to where the pen is (keeps the hand moving locally, top-down overall)
    j = min(range(len(comps)), key=lambda i: np.abs(comps[i] - end).sum(1).min() + comps[i][:, 0].min() * .6)
    P = comps.pop(j).astype(float)
    left = np.ones(len(P), bool)
    cur = int(np.abs(P - end).sum(1).argmin())
    stroke = []
    while True:
        left[cur] = False; stroke.append(P[cur])
        if not left.any(): break
        idx = np.where(left)[0]; d = np.hypot(*(P[idx] - P[cur]).T)
        k = idx[d.argmin()]
        if d.min() > 3.2:
            if len(stroke) > 2: strokes.append(stroke)
            stroke = []
        cur = k
    if len(stroke) > 2: strokes.append(stroke)
    end = P[cur]
# light smoothing so the hand doesn't jitter cell to cell
def smooth(st):
    q = np.array(st)[:, ::-1] * C + C / 2
    if len(q) > 4:
        k = np.ones(3) / 3; q = np.stack([np.convolve(np.pad(q[:, i], 1, mode='edge'), k, 'valid') for i in range(2)], 1)
    return [round(v, 1) for v in q.flatten()]
strokes = [smooth(s_) for s_ in strokes]

# ---- flat color regions ----------------------------------------------------------------------
fill = (AL > .6) & ~ndi.binary_dilation(line, iterations=1)
X = RGB[fill]
rng = np.random.default_rng(1)
samp = X[rng.choice(len(X), min(30000, len(X)), replace=False)]
cent = samp[rng.choice(len(samp), K, replace=False)]
for _ in range(25):
    lab_s = ((samp[:, None] - cent[None]) ** 2).sum(-1).argmin(1)
    cent = np.array([samp[lab_s == i].mean(0) if (lab_s == i).any() else cent[i] for i in range(K)])
# merge near-identical centers
keep = []
for c_ in cent:
    if all(np.linalg.norm(c_ - k_) > 28 for k_ in keep): keep.append(c_)
cent = np.array(keep)
labels = np.full((H, W), -1)
labels[fill] = ((X[:, None] - cent[None]) ** 2).sum(-1).argmin(1)
labels = np.where(fill, ndi.median_filter(labels, 5), -1)  # de-speckle AA bands

min_area = max(220, H * W * .0006)
regions, misc_mask = [], np.zeros((H, W), bool)
ANG = -.42
cu, su = np.cos(ANG), np.sin(ANG)
grow_into = (line_soft > .05) | fill
for ci in range(len(cent)):
    lab_c, nc = ndi.label(labels == ci)
    for k in range(1, nc + 1):
        m = lab_c == k; area = int(m.sum())
        if area < min_area: misc_mask |= m; continue
        md = ndi.binary_dilation(m, iterations=3) & grow_into & (AL > .3)
        y0, x0 = np.argwhere(md).min(0); y1, x1 = np.argwhere(md).max(0) + 1
        img = np.dstack([RGB, md * AL * 255])[y0:y1, x0:x1]
        src_, _ = webp(img, 88)
        # zig-zag scribble across the region, rows tilted by ANG, endpoints trimmed to the region extent
        bw = float(np.clip(np.sqrt(area) / 3.2, 14, 52))
        yy, xx = np.nonzero(m)
        u = xx * cu + yy * su; v = -xx * su + yy * cu
        sp = bw * .62
        bins = np.floor((v - v.min()) / sp).astype(int)
        zig = []
        for bi in range(bins.max() + 1):
            sel = bins == bi
            if not sel.any(): continue
            uu, vv = u[sel], v[sel].mean()
            ends = [(uu.min() + bw * .25, vv), (uu.max() - bw * .25, vv)]
            if bi % 2: ends = ends[::-1]
            for (U, V) in ends:
                zig += [round(U * cu - V * su, 1), round(U * su + V * cu, 1)]
        regions.append(dict(src=src_, x=int(x0), y=int(y0), w=int(x1 - x0), h=int(y1 - y0), bw=round(bw, 1), zig=zig,
                            col='#%02x%02x%02x' % tuple(int(c) for c in cent[ci]), cy=float(yy.mean()), ci=ci, area=area))
# order: marker color by color (top-most color first), then each color's areas top-down
first = {}
for rg in regions: first[rg['ci']] = min(first.get(rg['ci'], 1e9), rg['cy'])
regions.sort(key=lambda rg: (first[rg['ci']], rg['cy']))
for rg in regions: rg.pop('cy'); rg.pop('ci')
md = ndi.binary_dilation(misc_mask, iterations=2) & grow_into
misc_src, _ = webp(np.dstack([RGB, md * AL * 255]), 88)

# ---- previews + JS ---------------------------------------------------------------------------
(root / 'assets' / 'cut').mkdir(parents=True, exist_ok=True)
line_im.save(root / 'assets' / 'cut' / f'{slug}-lines.png')
prev = np.zeros((H, W, 3), np.uint8) + 255
for ci in range(len(cent)): prev[labels == ci] = cent[ci]
prev[line] = 0; prev[misc_mask] = [255, 0, 255]
Image.fromarray(prev).save(root / 'assets' / 'cut' / f'{slug}-regions.png')
data = dict(w=W, h=H, line=line_src, strokes=strokes, regions=regions, misc=misc_src)
js = 'window.WB_CHARS = window.WB_CHARS || {};\nwindow.WB_CHARS[' + json.dumps(slug) + '] = ' + json.dumps(data, separators=(',', ':')) + ';\n'
(root / 'films' / 'lib' / f'wb-char-{slug}.js').write_text(js)
print(slug, dict(w=W, h=H, strokes=len(strokes), pen_pts=sum(len(s_) for s_ in strokes) // 2, regions=len(regions),
                 colors=len(cent), kb=len(js) // 1024))
