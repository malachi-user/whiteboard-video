'use strict';
// SPDX-License-Identifier: MIT
var FX = (() => {
  const pool = [],
    cache = new Map();
  // Reusable buffers are always cleared. No frame history survives acquisition.
  function acquire(w = MF.W, h = MF.H, s = MF.S) {
    const pw = Math.max(1, Math.round(w * s)),
      ph = Math.max(1, Math.round(h * s));
    let b = pool.find(b => !b.busy && b.cv.width === pw && b.cv.height === ph);
    if (!b) {
      const cv = mkCanvas(pw, ph);
      b = { cv, g: cv.getContext('2d', { willReadFrequently: true }) };
      pool.push(b);
    }
    b.busy = true;
    b.g.reset();
    b.g.setTransform(s, 0, 0, s, 0, 0);
    return b;
  }
  const release = b => {
    b.busy = false;
  };
  function capture(fn, ref) {
    const b = acquire();
    if (ref) b.g.setTransform(ref.getTransform());
    try {
      fn(b.g);
      return b;
    } catch (e) {
      release(b);
      throw e;
    }
  }
  const paint = (c, b, x = 0, y = 0) => {
    c.save();
    c.setTransform(MF.S, 0, 0, MF.S, 0, 0);
    c.drawImage(b.cv, x, y, MF.W, MF.H);
    c.restore();
  };
  const cached = (key, fn) => {
    if (!cache.has(key)) {
      if (cache.size >= 40) cache.delete(cache.keys().next().value);
      cache.set(key, fn());
    }
    return cache.get(key);
  };
  const tint = (src, color) => {
    const b = acquire();
    paint(b.g, src);
    b.g.globalCompositeOperation = 'source-in';
    b.g.fillStyle = color;
    b.g.fillRect(0, 0, MF.W, MF.H);
    b.g.globalCompositeOperation = 'source-over';
    return b;
  };
  const stops = (g, s) => {
    s.forEach(([p, c]) => g.addColorStop(p, c));
    return g;
  };
  const api = {
    layer(c, fn, { alpha = 1, blend = 'source-over', filter = 'none' } = {}) {
      const b = capture(fn, c);
      c.save();
      c.globalAlpha *= alpha;
      c.globalCompositeOperation = blend;
      c.filter = filter;
      paint(c, b);
      c.restore();
      release(b);
    },
    glow(c, fn, { blur = 24, strength = 1, color, passes = 2 } = {}) {
      const b = capture(fn, c),
        q = color ? tint(b, color) : b;
      c.save();
      c.globalCompositeOperation = 'lighter';
      c.filter = `blur(${blur * MF.S}px)`;
      c.globalAlpha *= strength / Math.max(1, passes);
      for (let i = 0; i < passes; i++) paint(c, q);
      c.restore();
      paint(c, b);
      if (q !== b) release(q);
      release(b);
    },
    bloom(c, fn, { blur = 30, strength = 0.8 } = {}) {
      api.glow(c, fn, { blur, strength });
    },
    shadow(c, fn, { blur = 20, x = 10, y = 10, color = '#0009' } = {}) {
      const b = capture(fn, c),
        q = tint(b, color);
      c.save();
      c.filter = `blur(${blur * MF.S}px)`;
      paint(c, q, x, y);
      c.restore();
      paint(c, b);
      release(q);
      release(b);
    },
    longShadow(c, fn, { angle = 45, length = 200, color = '#0008' } = {}) {
      const b = capture(fn, c),
        q = tint(b, color),
        n = Math.max(1, Math.ceil(length / 3));
      for (let i = n; i > 0; i--)
        paint(c, q, (Math.cos(deg(angle)) * length * i) / n, (Math.sin(deg(angle)) * length * i) / n);
      paint(c, b);
      release(q);
      release(b);
    },
    motionBlur(c, drawAt, t, { shutter = 0.5, samples = 6, fps = MF.FPS } = {}) {
      const acc = acquire(),
        n = Math.max(1, samples | 0);
      acc.g.globalCompositeOperation = 'lighter';
      acc.g.globalAlpha = 1 / n;
      for (let i = 0; i < n; i++) {
        const b = capture(g => drawAt(g, t + ((i / (n - 1 || 1) - 0.5) * shutter) / fps), c);
        paint(acc.g, b);
        release(b);
      }
      paint(c, acc);
      release(acc);
    },
    blur(c, fn, px = 12) {
      api.layer(c, fn, { filter: `blur(${px * MF.S}px)` });
    },
    chroma(c, fn, { amount = 6, angle = 0 } = {}) {
      const b = capture(fn, c),
        acc = acquire();
      acc.g.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 3; k++) {
        const q = acquire();
        paint(q.g, b);
        q.g.globalCompositeOperation = 'multiply';
        q.g.fillStyle = ['#f00', '#0f0', '#00f'][k];
        q.g.fillRect(0, 0, MF.W, MF.H);
        q.g.globalCompositeOperation = 'destination-in';
        paint(q.g, b);
        const d = (k - 1) * amount;
        paint(acc.g, q, Math.cos(angle) * d, Math.sin(angle) * d);
        release(q);
      }
      paint(c, acc);
      release(acc);
      release(b);
    },
    glitch(c, fn, t, { amount = 0.5, slices = 14, seed = 1, rgb = 8, fps = 12 } = {}) {
      const b = capture(g => (rgb ? api.chroma(g, fn, { amount: rgb * amount }) : fn(g)), c),
        f = Math.floor(t * fps),
        h = MF.H / slices;
      c.save();
      c.setTransform(MF.S, 0, 0, MF.S, 0, 0);
      for (let i = 0; i < slices; i++) {
        const dx = (hash(seed, i, f) - 0.5) * amount * 160;
        c.drawImage(b.cv, 0, (i * b.cv.height) / slices, b.cv.width, b.cv.height / slices, dx, i * h, MF.W, h + 0.5);
      }
      c.restore();
      release(b);
    },
    pixelate(c, fn, cell = 10) {
      const b = capture(fn, c),
        s = 1 / Math.max(1, cell),
        q = acquire(MF.W, MF.H, s);
      q.g.setTransform(1, 0, 0, 1, 0, 0);
      q.g.drawImage(b.cv, 0, 0, q.cv.width, q.cv.height);
      c.save();
      c.imageSmoothingEnabled = false;
      paint(c, q);
      c.restore();
      release(q);
      release(b);
    },
    halftone(c, fn, { cell = 10, angle = 0.4, color = '#111', bg = '#fff' } = {}) {
      const b = capture(fn, c),
        q = acquire(MF.W, MF.H, 1 / Math.max(2, cell));
      q.g.setTransform(1, 0, 0, 1, 0, 0);
      q.g.drawImage(b.cv, 0, 0, q.cv.width, q.cv.height);
      const d = q.g.getImageData(0, 0, q.cv.width, q.cv.height).data;
      c.save();
      c.setTransform(MF.S, 0, 0, MF.S, 0, 0);
      if (bg) {
        c.fillStyle = bg;
        c.fillRect(0, 0, MF.W, MF.H);
      }
      c.fillStyle = color;
      const cs = Math.cos(angle),
        sn = Math.sin(angle);
      const extent = Math.hypot(MF.W, MF.H) / 2;
      for (let iy = -Math.ceil(extent / cell); iy <= Math.ceil(extent / cell); iy++)
        for (let ix = -Math.ceil(extent / cell); ix <= Math.ceil(extent / cell); ix++) {
          const xx = MF.W / 2 + (ix + 0.5) * cell,
            yy = MF.H / 2 + (iy + 0.5) * cell,
            x = MF.W / 2 + cs * (xx - MF.W / 2) - sn * (yy - MF.H / 2),
            y = MF.H / 2 + sn * (xx - MF.W / 2) + cs * (yy - MF.H / 2);
          if (x < 0 || y < 0 || x >= MF.W || y >= MF.H) continue;
          const j =
              (Math.min(q.cv.height - 1, Math.floor(y / cell)) * q.cv.width +
                Math.min(q.cv.width - 1, Math.floor(x / cell))) *
              4,
            l = (d[j] * 0.2126 + d[j + 1] * 0.7152 + d[j + 2] * 0.0722) / 255,
            r = cell * 0.55 * Math.sqrt(((1 - l) * d[j + 3]) / 255);
          c.beginPath();
          c.arc(x, y, r, 0, TAU);
          c.fill();
        }
      c.restore();
      release(q);
      release(b);
    },
    scanlines(c, { spacing = 4, alpha = 0.12 } = {}) {
      if (spacing <= 0) return;
      c.save();
      c.fillStyle = '#000';
      c.globalAlpha *= alpha;
      for (let y = 0; y < MF.H; y += spacing) c.fillRect(0, y, MF.W, spacing / 2);
      c.restore();
    },
    grain(c, t, { amount = 0.07, size = 1.2, fps = 24, mono = true } = {}) {
      const frame = loop(Math.floor(t * fps), 8),
        tile = cached(`grain/${frame}/${mono}`, () => {
          const cv = mkCanvas(96, 96),
            g = cv.getContext('2d'),
            d = g.createImageData(96, 96),
            r = rng(frame + 293);
          for (let i = 0; i < d.data.length; i += 4) {
            const v = r() * 255;
            d.data[i] = v;
            d.data[i + 1] = mono ? v : r() * 255;
            d.data[i + 2] = mono ? v : r() * 255;
            d.data[i + 3] = 255;
          }
          g.putImageData(d, 0, 0);
          return cv;
        });
      c.save();
      c.globalAlpha *= amount;
      c.globalCompositeOperation = 'soft-light';
      c.scale(size, size);
      c.fillStyle = c.createPattern(tile, 'repeat');
      c.fillRect(0, 0, MF.W / size, MF.H / size);
      c.restore();
    },
    vignette(c, { strength = 0.45, radius = 0.72, color = '#000' } = {}) {
      const r = Math.hypot(MF.W, MF.H) / 2,
        g = api.radial(c, MF.W / 2, MF.H / 2, r * radius * 0.4, r, [
          [0, rgba(color, 0)],
          [1, rgba(color, strength)],
        ]);
      c.save();
      c.fillStyle = g;
      c.fillRect(0, 0, MF.W, MF.H);
      c.restore();
    },
    matte(c, content, matte, { mode = 'alpha' } = {}) {
      const a = capture(content, c),
        b = capture(matte, c);
      a.g.globalCompositeOperation = mode === 'alphaInverted' ? 'destination-out' : 'destination-in';
      paint(a.g, b);
      paint(c, a);
      release(b);
      release(a);
    },
    lightSweep(c, fn, t, t0, { dur = 0.8, angle = -0.5, width = 0.18, color = '#fff', strength = 0.9 } = {}) {
      const b = capture(fn, c);
      paint(c, b);
      const p = clamp((t - t0) / dur);
      if (p > 0 && p < 1) {
        const q = acquire(),
          x = lerp(-MF.W * 0.5, MF.W * 1.5, p),
          w = MF.W * width;
        q.g.save();
        q.g.translate(x, MF.H / 2);
        q.g.rotate(angle);
        q.g.fillStyle = api.linear(q.g, -w, 0, w, 0, [
          [0, rgba(color, 0)],
          [0.5, rgba(color, strength)],
          [1, rgba(color, 0)],
        ]);
        q.g.fillRect(-w, -MF.H * 2, w * 2, MF.H * 4);
        q.g.restore();
        q.g.globalCompositeOperation = 'destination-in';
        paint(q.g, b);
        c.save();
        c.globalCompositeOperation = 'screen';
        paint(c, q);
        c.restore();
        release(q);
      }
      release(b);
    },
    lensFlare(c, x, y, { size = 180, strength = 0.8, color = '#b5e9ff', streak = true } = {}) {
      c.save();
      c.globalCompositeOperation = 'screen';
      c.globalAlpha *= strength;
      c.fillStyle = api.radial(c, x, y, 0, size, [
        [0, '#fff'],
        [0.08, rgba(color, 0.9)],
        [0.3, rgba(color, 0.15)],
        [1, rgba(color, 0)],
      ]);
      c.fillRect(x - size, y - size, size * 2, size * 2);
      if (streak) {
        c.fillStyle = api.linear(c, x - size * 3, y, x + size * 3, y, [
          [0, rgba(color, 0)],
          [0.5, rgba(color, 0.85)],
          [1, rgba(color, 0)],
        ]);
        c.fillRect(x - size * 3, y - 1, size * 6, 2);
      }
      for (let i = 1; i <= 4; i++) {
        const xx = lerp(x, MF.W - x, i * 0.22),
          yy = lerp(y, MF.H - y, i * 0.22);
        P.fill(c, P.circle(xx, yy, size * 0.045 * i, 24), rgba(color, 0.09));
      }
      c.restore();
    },
    linear: (c, x0, y0, x1, y1, s) => stops(c.createLinearGradient(x0, y0, x1, y1), s),
    radial: (c, x, y, r0, r1, s) => stops(c.createRadialGradient(x, y, r0, x, y, r1), s),
    conic: (c, x, y, angle, s) => stops(c.createConicGradient(angle, x, y), s),
    mesh(c, x, y, w, h, points, { res = 48, blur = 0 } = {}) {
      const hh = Math.max(1, Math.round((res * h) / w)),
        b = acquire(res, hh, 1),
        im = b.g.createImageData(res, hh),
        colors = points.map(p => hex2rgb(p.color));
      for (let j = 0; j < hh; j++)
        for (let i = 0; i < res; i++) {
          let total = 0,
            rs = 0,
            gs = 0,
            bs = 0;
          points.forEach((p, k) => {
            const r = p.r || Math.max(w, h) * 0.65,
              v = Math.exp((-((x + (i / res) * w - p.x) ** 2 + (y + (j / hh) * h - p.y) ** 2) / (r * r)) * 3) + 1e-8;
            total += v;
            rs += v * colors[k][0];
            gs += v * colors[k][1];
            bs += v * colors[k][2];
          });
          const k = (j * res + i) * 4;
          im.data[k] = rs / (total || 1);
          im.data[k + 1] = gs / (total || 1);
          im.data[k + 2] = bs / (total || 1);
          im.data[k + 3] = 255;
        }
      b.g.putImageData(im, 0, 0);
      c.save();
      if (blur) c.filter = `blur(${blur * MF.S}px)`;
      c.imageSmoothingEnabled = true;
      c.drawImage(b.cv, x, y, w, h);
      c.restore();
      release(b);
    },
    noiseTexture(w, h, { scale = 1, seed = 1, contrast = 0.4, color = '#fff' } = {}) {
      return cached(JSON.stringify(['noise', w, h, scale, seed, contrast, color, MF.S]), () => {
        const cv = mkCanvas(w * MF.S, h * MF.S),
          g = cv.getContext('2d'),
          d = g.createImageData(cv.width, cv.height),
          rgb = hex2rgb(color);
        for (let y = 0; y < cv.height; y++)
          for (let x = 0; x < cv.width; x++) {
            const v = clamp(0.5 + noise2(x / (MF.S * scale), y / (MF.S * scale), seed) * contrast),
              i = (y * cv.width + x) * 4;
            for (let k = 0; k < 3; k++) d.data[i + k] = rgb[k] * v;
            d.data[i + 3] = 255;
          }
        g.putImageData(d, 0, 0);
        return cv;
      });
    },
    paper(w, h, { tone = '#f3ecdf', fiber = 0.5, seed = 1 } = {}) {
      return cached(JSON.stringify(['paper', w, h, tone, fiber, seed, MF.S]), () => {
        const cv = mkCanvas(w * MF.S, h * MF.S),
          g = cv.getContext('2d');
        g.fillStyle = tone;
        g.fillRect(0, 0, cv.width, cv.height);
        g.globalAlpha = 0.15 * fiber;
        g.drawImage(api.noiseTexture(w, h, { seed, scale: 1.3, contrast: 0.8 }), 0, 0);
        const r = rng(seed);
        g.globalAlpha = 0.06 * fiber;
        g.strokeStyle = '#594839';
        for (let i = 0; i < (w * h) / 120; i++) {
          const x = r() * cv.width,
            y = r() * cv.height;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + r() * 12 * MF.S, y + r() * 2 * MF.S);
          g.stroke();
        }
        return cv;
      });
    },
  };
  return api;
})();
