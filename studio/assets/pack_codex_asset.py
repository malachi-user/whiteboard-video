#!/usr/bin/env python3
# Generic packer for Codex image_gen elements on a magenta #FF00FF backdrop (icons, props, characters,
# stickers, emoji-style art) -> transparent WebP embedded as JS, so file:// films can draw it on canvas.
#
#   python3 assets/pack_codex_asset.py <src.png> <slug> [--max 900]
#   -> films/lib/wb-asset-<slug>.js  defines  window.WB_ASSETS['<slug>'] = {src, w, h, bbox}
#   -> assets/cut/<slug>-cut.png     (preview of the cutout; check it by eye for pink fringes)
#
# In the film:  <script src="lib/wb-asset-<slug>.js"></script>
#   const img = new Image(); img.src = WB_ASSETS.<slug>.src; await img.decode();   (inside init)
# Same keying as assets/hand/pack_hand.py (border-median key, full despill, MinFilter 5 + blur 1 mask
# shrink, which removes the pink halo). The hand keeps its own script because it also finds the marker tip.
import base64, io, json, sys
from pathlib import Path
from PIL import Image, ImageFilter
import numpy as np

args = sys.argv[1:]
if len(args) < 2:
    sys.exit(__doc__ if __doc__ else 'usage: pack_codex_asset.py <src.png> <slug> [--max 900]')
src, slug = Path(args[0]), args[1]
mx = int(args[args.index('--max') + 1]) if '--max' in args else 900
root = Path(__file__).resolve().parent.parent

im = Image.open(src).convert('RGB')
a = np.array(im).astype(float)
border = np.concatenate([a[:6].reshape(-1, 3), a[-6:].reshape(-1, 3), a[:, :6].reshape(-1, 3), a[:, -6:].reshape(-1, 3)])
key = np.median(border, axis=0)
alpha = np.clip((np.sqrt(((a - key) ** 2).sum(-1)) / 255. - .22) / (.50 - .22), 0, 1)
r, g, b = a[..., 0], a[..., 1], a[..., 2]
spill = np.clip(np.minimum(r, b) - g, 0, None)
a[..., 0] = r - spill
a[..., 2] = b - spill
A = Image.fromarray((alpha * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.GaussianBlur(1.0))
out = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).convert('RGBA'); out.putalpha(A)
ys, xs = np.where(alpha > .5)
out = out.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))  # trim to content
if max(out.size) > mx:
    s = mx / max(out.size); out = out.resize((round(out.width * s), round(out.height * s)), Image.LANCZOS)
(root / 'assets' / 'cut').mkdir(parents=True, exist_ok=True)
out.save(root / 'assets' / 'cut' / f'{slug}-cut.png')
buf = io.BytesIO(); out.save(buf, 'WEBP', quality=90, method=6)
meta = {'w': out.width, 'h': out.height, 'key': [int(x) for x in key]}
js = ('window.WB_ASSETS = window.WB_ASSETS || {};\nwindow.WB_ASSETS[' + json.dumps(slug) + '] = ' +
      json.dumps({'src': 'data:image/webp;base64,' + base64.b64encode(buf.getvalue()).decode(), **meta}) + ';\n')
(root / 'films' / 'lib' / f'wb-asset-{slug}.js').write_text(js)
print(slug, meta, len(buf.getvalue()) // 1024, 'KB')
