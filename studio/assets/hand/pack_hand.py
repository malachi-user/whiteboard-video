#!/usr/bin/env python3
# Key the Codex magenta backdrop of the whiteboard hand -> RGBA WebP, embedded as JS for file:// films.
import base64, io, json, sys
from pathlib import Path
from PIL import Image, ImageFilter
import numpy as np
D = Path(__file__).parent
name = sys.argv[1] if len(sys.argv) > 1 else 'hand-b'
im = Image.open(D / 'source' / f'{name}.png').convert('RGB')
a = np.array(im).astype(float)
border = np.concatenate([a[:6].reshape(-1, 3), a[-6:].reshape(-1, 3), a[:, :6].reshape(-1, 3)])
key = np.median(border, axis=0)
d = np.sqrt(((a - key) ** 2).sum(-1)) / 255.
alpha = np.clip((d - .22) / (.50 - .22), 0, 1)
# despill: magenta = r,b high vs g -> clamp r and b toward g on semi-transparent / edge pixels
r, g, b = a[..., 0], a[..., 1], a[..., 2]
spill = np.clip(np.minimum(r, b) - g, 0, None)
w = np.ones_like(alpha)
a[..., 0] = r - spill * w
a[..., 2] = b - spill * w
# right edge: the forearm is cut by the frame -> keep it opaque (it is off-screen in the film anyway)
A = Image.fromarray((alpha * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.GaussianBlur(1.0))
out = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).convert('RGBA'); out.putalpha(A)
ys, xs = np.where(alpha > .5)
bbox = [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())]
# tip = left-most opaque pixel in the lower half
low = np.where(alpha[im.height // 2:] > .5)
i = np.argmin(low[1]); tip = [int(low[1][i]), int(low[0][i] + im.height // 2)]
out.save(D / f'{name}-cut.png')
buf = io.BytesIO(); out.save(buf, 'WEBP', quality=90, method=6)
meta = {'w': im.width, 'h': im.height, 'tip': tip, 'bbox': bbox, 'key': [int(x) for x in key]}
(D.parent.parent / 'films' / 'lib' / 'wb-hand.js').write_text(
  'window.WB_HAND=' + json.dumps('data:image/webp;base64,' + base64.b64encode(buf.getvalue()).decode()) + ';\nwindow.WB_HAND_META=' + json.dumps(meta) + ';\n')
print(meta, len(buf.getvalue()) // 1024, 'KB')
