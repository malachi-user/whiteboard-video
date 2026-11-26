'use strict';
// SPDX-License-Identifier: MIT
// Original Motion Forge geometry. Angles are radians; all lengths are world units.
var P = (() => {
  const path = (pts, closed = false) => ({ pts, closed });
  const list = p => (Array.isArray(p) ? p : [p]);
  const clone = p =>
    path(
      p.pts.map(v => [...v]),
      p.closed,
    );
  const ellipse = (x, y, rx, ry, n = 96) =>
    path(
      Array.from({ length: Math.max(3, n | 0) }, (_, i) => [
        x + rx * Math.cos((i * TAU) / n),
        y + ry * Math.sin((i * TAU) / n),
      ]),
      true,
    );
  const arc = (x, y, r, a, b, n = 48) =>
    path(Array.from({ length: Math.max(1, n | 0) + 1 }, (_, i) => polar(x, y, r, lerp(a, b, i / Math.max(1, n | 0)))));
  const measure = p => {
    const d = [0],
      q = p.pts;
    for (let i = 1; i < q.length + (p.closed ? 1 : 0); i++)
      d.push(d.at(-1) + Math.hypot(q[i % q.length][0] - q[i - 1][0], q[i % q.length][1] - q[i - 1][1]));
    return d;
  };
  const at = (p, u) => {
    const q = p.pts;
    if (!q.length) return { x: 0, y: 0, angle: 0 };
    if (q.length === 1) return { x: q[0][0], y: q[0][1], angle: 0 };
    const d = measure(p),
      target = clamp(u) * d.at(-1);
    let i = 1;
    while (i < d.length - 1 && d[i] < target) i++;
    const a = q[(i - 1) % q.length],
      b = q[i % q.length],
      f = (target - d[i - 1]) / (d[i] - d[i - 1] || 1);
    return { x: lerp(a[0], b[0], f), y: lerp(a[1], b[1], f), angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
  };
  const sample = (p, n = 160) =>
    path(
      Array.from({ length: Math.max(2, n | 0) }, (_, i) => {
        const a = at(p, i / (p.closed ? n : n - 1));
        return [a.x, a.y];
      }),
      p.closed,
    );
  const bezier = (a, b, c, d, n = 32) =>
    path(
      Array.from({ length: n + 1 }, (_, i) => {
        const t = i / n,
          s = 1 - t;
        return [0, 1].map(k => s * s * s * a[k] + 3 * s * s * t * b[k] + 3 * s * t * t * c[k] + t * t * t * d[k]);
      }),
    );
  const catmull = (pts, closed = false, tension = 0.5, seg = 12) => {
    if (pts.length < 2)
      return path(
        pts.map(p => [...p]),
        closed,
      );
    const out = [],
      n = pts.length,
      get = i => pts[closed ? (i + n) % n : clamp(i, 0, n - 1)];
    for (let i = 0; i < n - (closed ? 0 : 1); i++) {
      const a = get(i - 1),
        b = get(i),
        c = get(i + 1),
        d = get(i + 2);
      out.push(
        ...bezier(
          b,
          b.map((v, k) => v + ((c[k] - a[k]) * tension) / 3),
          c.map((v, k) => v - ((d[k] - b[k]) * tension) / 3),
          c,
          seg,
        ).pts.slice(0, -1),
      );
    }
    if (!closed) out.push([...pts.at(-1)]);
    return path(out, closed);
  };
  function svg(d, { x = 0, y = 0, scale = 1 } = {}) {
    const tok = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?/g) || [],
      out = [];
    let i = 0,
      cmd = '',
      pos = [0, 0],
      start = pos,
      pts = [],
      last = '',
      ctrl = null;
    const flush = closed => {
      if (pts.length) out.push(path(pts, closed));
      pts = [];
    };
    const num = () => {
      if (i >= tok.length || (/[a-z]/i.test(tok[i]) && !/e/i.test(tok[i]))) throw Error('Invalid SVG path');
      return +tok[i++];
    };
    while (i < tok.length) {
      if (/^[a-z]$/i.test(tok[i])) cmd = tok[i++];
      const C = cmd.toUpperCase(),
        rel = cmd !== C,
        base = [...pos],
        point = () => {
          const a = [num(), num()];
          return rel ? a.map((v, k) => v + base[k]) : a;
        };
      if (C === 'Z') {
        flush(true);
        pos = [...start];
        last = C;
        cmd = '';
        continue;
      }
      if (C === 'M') {
        const a = point();
        flush(false);
        pos = a;
        start = [...a];
        pts = [a];
        cmd = rel ? 'l' : 'L';
      } else if (C === 'L') {
        pos = point();
        pts.push(pos);
      } else if (C === 'H') {
        pos = [num() + (rel ? base[0] : 0), base[1]];
        pts.push(pos);
      } else if (C === 'V') {
        pos = [base[0], num() + (rel ? base[1] : 0)];
        pts.push(pos);
      } else if (C === 'C' || C === 'S') {
        const a =
            C === 'C' ? point() : (last === 'C' || last === 'S') && ctrl ? base.map((v, k) => 2 * v - ctrl[k]) : base,
          b = point(),
          e = point();
        pts.push(...bezier(base, a, b, e).pts.slice(1));
        ctrl = b;
        pos = e;
      } else if (C === 'Q' || C === 'T') {
        const a =
            C === 'Q' ? point() : (last === 'Q' || last === 'T') && ctrl ? base.map((v, k) => 2 * v - ctrl[k]) : base,
          e = point();
        pts.push(
          ...bezier(
            base,
            base.map((v, k) => v + (2 / 3) * (a[k] - v)),
            e.map((v, k) => v + (2 / 3) * (a[k] - v)),
            e,
          ).pts.slice(1),
        );
        ctrl = a;
        pos = e;
      } else if (C === 'A') {
        let rx = Math.abs(num()),
          ry = Math.abs(num());
        const phi = deg(num()),
          large = num(),
          sweep = num(),
          e = point(),
          co = Math.cos(phi),
          si = Math.sin(phi),
          dx = (base[0] - e[0]) / 2,
          dy = (base[1] - e[1]) / 2,
          px = co * dx + si * dy,
          py = -si * dx + co * dy;
        if (!rx || !ry) {
          pts.push(e);
        } else if (Math.hypot(...base.map((v, k) => v - e[k])) > 1e-9) {
          const lam = (px * px) / (rx * rx) + (py * py) / (ry * ry);
          if (lam > 1) {
            rx *= Math.sqrt(lam);
            ry *= Math.sqrt(lam);
          }
          const f =
              (large === sweep ? -1 : 1) *
              Math.sqrt(
                Math.max(
                  0,
                  (rx * rx * ry * ry - rx * rx * py * py - ry * ry * px * px) / (rx * rx * py * py + ry * ry * px * px),
                ),
              ),
            cx = (f * rx * py) / ry,
            cy = (-f * ry * px) / rx,
            wx = co * cx - si * cy + (base[0] + e[0]) / 2,
            wy = si * cx + co * cy + (base[1] + e[1]) / 2,
            a = Math.atan2((py - cy) / ry, (px - cx) / rx);
          let da = Math.atan2((-py - cy) / ry, (-px - cx) / rx) - a;
          if (sweep && da < 0) da += TAU;
          if (!sweep && da > 0) da -= TAU;
          const n = Math.max(4, Math.ceil(Math.abs(da) * 16));
          for (let j = 1; j <= n; j++) {
            const an = a + (da * j) / n;
            pts.push([
              wx + co * rx * Math.cos(an) - si * ry * Math.sin(an),
              wy + si * rx * Math.cos(an) + co * ry * Math.sin(an),
            ]);
          }
        }
        pos = e;
      } else throw Error('Unsupported SVG command ' + cmd);
      last = C;
    }
    flush(false);
    return out.map(p => api.transform(p, { x, y, scale }));
  }
  const api = {
    rect(x, y, w, h, r = 0) {
      r = clamp(r, 0, Math.min(Math.abs(w), Math.abs(h)) / 2);
      if (!r)
        return path(
          [
            [x, y],
            [x + w, y],
            [x + w, y + h],
            [x, y + h],
          ],
          true,
        );
      return path(
        [
          [x + w - r, y + r, -Math.PI / 2],
          [x + w - r, y + h - r, 0],
          [x + r, y + h - r, Math.PI / 2],
          [x + r, y + r, Math.PI],
        ].flatMap(([a, b, an]) => arc(a, b, r, an, an + Math.PI / 2, 8).pts),
        true,
      );
    },
    circle: (x, y, r, n = 96) => ellipse(x, y, r, r, n),
    ellipse,
    poly: (x, y, r, n, rot = 0) =>
      path(
        Array.from({ length: n }, (_, i) => polar(x, y, r, rot + (i * TAU) / n)),
        true,
      ),
    star: (x, y, r1, r2, n = 5, rot = 0) =>
      path(
        Array.from({ length: n * 2 }, (_, i) => polar(x, y, i % 2 ? r2 : r1, rot + (i * Math.PI) / n)),
        true,
      ),
    arc,
    line: (a, b, c, d) =>
      path([
        [a, b],
        [c, d],
      ]),
    polyline: (pts, closed = false) =>
      path(
        pts.map(p => [...p]),
        closed,
      ),
    bezier,
    catmull,
    svg,
    length: p => list(p).reduce((s, q) => s + measure(q).at(-1), 0),
    at,
    resample: sample,
    trim(p, start, end, offset = 0) {
      if (Array.isArray(p)) return p.flatMap(q => list(api.trim(q, start, end, offset)));
      if (!p.pts.length) return clone(p);
      if (Math.abs(end - start) >= 1) return clone(p);
      const cut = (s, e) => {
        const d = measure(p),
          len = d.at(-1) || 1,
          a = at(p, s),
          b = at(p, e);
        return path([
          [a.x, a.y],
          ...p.pts.filter((_, i) => d[i] / len > s && d[i] / len < e).map(v => [...v]),
          [b.x, b.y],
        ]);
      };
      if (!p.closed) return cut(clamp(Math.min(start, end) + offset), clamp(Math.max(start, end) + offset));
      const s = loop(start + offset, 1),
        e = loop(end + offset, 1);
      if (s === e) return path([]);
      return e > s ? cut(s, e) : [cut(s, 1), cut(0, e)];
    },
    morph(a, b, t, n = 160) {
      a = sample(a, n);
      b = sample(b, n);
      const area = p =>
        p.reduce((s, v, i) => {
          const q = p[(i + 1) % p.length];
          return s + v[0] * q[1] - q[0] * v[1];
        }, 0);
      if (a.closed && b.closed) {
        if (area(a.pts) * area(b.pts) < 0) b.pts.reverse();
        let best = Infinity,
          shift = 0;
        for (let k = 0; k < n; k++) {
          let cost = 0;
          for (let i = 0; i < n; i++)
            cost += (a.pts[i][0] - b.pts[(i + k) % n][0]) ** 2 + (a.pts[i][1] - b.pts[(i + k) % n][1]) ** 2;
          if (cost < best) {
            best = cost;
            shift = k;
          }
        }
        b.pts = b.pts.map((_, i) => b.pts[(i + shift) % n]);
      } else if (!a.closed && !b.closed) {
        const cost = q => a.pts.reduce((s, v, i) => s + (v[0] - q[i][0]) ** 2 + (v[1] - q[i][1]) ** 2, 0);
        const rev = [...b.pts].reverse();
        if (cost(rev) < cost(b.pts)) b.pts = rev;
      }
      return path(
        a.pts.map((v, i) => v.map((x, k) => lerp(x, b.pts[i][k], t))),
        a.closed,
      );
    },
    transform(p, { x = 0, y = 0, scale = 1, sx = scale, sy = scale, rot = 0, ox = 0, oy = 0 } = {}) {
      if (Array.isArray(p)) return p.map(q => api.transform(q, { x, y, sx, sy, rot, ox, oy }));
      return path(
        p.pts.map(([a, b]) => {
          const q = rot2((a - ox) * sx, (b - oy) * sy, rot);
          return [q[0] + ox + x, q[1] + oy + y];
        }),
        p.closed,
      );
    },
    bounds(p) {
      const pts = list(p).flatMap(q => q.pts);
      if (!pts.length) return { x: 0, y: 0, w: 0, h: 0 };
      const xs = pts.map(q => q[0]),
        ys = pts.map(q => q[1]),
        x = Math.min(...xs),
        y = Math.min(...ys);
      return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
    },
    wiggle(p, t, amp = 10, freq = 2, seed = 1) {
      return path(
        p.pts.map(([x, y], i) => [x + wiggle(t, freq, amp, seed + i * 2), y + wiggle(t, freq, amp, seed + i * 2 + 1)]),
        p.closed,
      );
    },
    zigzag(p, amp = 10, ridges = 12) {
      const n = Math.max(2, ridges * 2),
        q = sample(p, n + 1);
      return path(
        q.pts.map((v, i) => {
          const a = at(p, i / n).angle;
          return [v[0] - Math.sin(a) * amp * (i % 2 ? 1 : -1), v[1] + Math.cos(a) * amp * (i % 2 ? 1 : -1)];
        }),
        p.closed,
      );
    },
    roundCorners(p, r = 10) {
      const q = p.pts,
        out = [];
      q.forEach((b, i) => {
        if (!p.closed && (i === 0 || i === q.length - 1)) {
          out.push([...b]);
          return;
        }
        const a = q[(i + q.length - 1) % q.length],
          d = q[(i + 1) % q.length],
          f = Math.min(0.5, r / (Math.hypot(a[0] - b[0], a[1] - b[1]) || 1)),
          g = Math.min(0.5, r / (Math.hypot(d[0] - b[0], d[1] - b[1]) || 1)),
          s = b.map((v, k) => lerp(v, a[k], f)),
          e = b.map((v, k) => lerp(v, d[k], g));
        out.push(...bezier(s, b, b, e, 8).pts);
      });
      return path(out, p.closed);
    },
    trace(c, p) {
      c.beginPath();
      for (const q of list(p)) {
        q.pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
        if (q.closed) c.closePath();
      }
    },
    fill(c, p, style = '#fff') {
      c.save();
      api.trace(c, p);
      c.fillStyle = style;
      c.fill();
      c.restore();
    },
    stroke(c, p, { width = 2, color = '#fff', cap = 'round', join = 'round', dash = [], dashOffset = 0 } = {}) {
      c.save();
      api.trace(c, p);
      c.strokeStyle = color;
      c.lineWidth = width;
      c.lineCap = cap;
      c.lineJoin = join;
      c.setLineDash(dash);
      c.lineDashOffset = dashOffset;
      c.stroke();
      c.restore();
    },
    draw(c, p, { fill, stroke, width = 2, alpha = 1, cap, join } = {}) {
      c.save();
      c.globalAlpha *= alpha;
      if (fill) api.fill(c, p, fill);
      if (stroke) api.stroke(c, p, { width, color: stroke, cap, join });
      c.restore();
    },
    repeater(
      c,
      n,
      { offset = [0, 0], rotate = 0, scale = 1, opacityFrom = 1, opacityTo = 1, anchor = [0, 0] } = {},
      fn,
    ) {
      for (let i = 0; i < n; i++) {
        c.save();
        c.globalAlpha *= lerp(opacityFrom, opacityTo, i / (n - 1 || 1));
        c.translate(anchor[0] + offset[0] * i, anchor[1] + offset[1] * i);
        c.rotate(rotate * i);
        c.scale(scale ** i, scale ** i);
        c.translate(-anchor[0], -anchor[1]);
        fn(c, i);
        c.restore();
      }
    },
    burst(c, x, y, t, t0, { count = 12, r0 = 30, r1 = 200, width = 5, color = '#fff', dur = 0.8, rot = 0 } = {}) {
      const p = clamp((t - t0) / dur);
      if (p <= 0 || p >= 1) return;
      for (let i = 0; i < count; i++) {
        const a = rot + (i * TAU) / count,
          s = polar(x, y, lerp(r0, r1, E.inQuad(p)), a),
          e = polar(x, y, lerp(r0, r1, E.outCubic(p)), a);
        api.stroke(c, api.line(...s, ...e), { width: width * (1 - p), color });
      }
    },
    ring(c, x, y, r, { width = 3, color = '#fff', trim = [0, 1], offset = 0 } = {}) {
      api.stroke(c, api.trim(api.circle(x, y, r), ...trim, offset), { width, color });
    },
    blob(x, y, r, t, { seed = 1, wobble = 0.18, points = 8, speed = 0.6 } = {}) {
      return catmull(
        Array.from({ length: points }, (_, i) =>
          polar(
            x,
            y,
            r * (1 + wobble * noise2(Math.cos((i * TAU) / points) + t * speed, Math.sin((i * TAU) / points), seed)),
            (i * TAU) / points,
          ),
        ),
        true,
      );
    },
    wave: (a, b, y, amp = 30, freq = 2, phase = 0, seg = 96) =>
      path(
        Array.from({ length: seg + 1 }, (_, i) => [
          lerp(a, b, i / seg),
          y + amp * Math.sin((i / seg) * TAU * freq + phase),
        ]),
      ),
    arrow(a, b, x, y, { head = 24 } = {}) {
      const an = Math.atan2(y - b, x - a);
      return [api.line(a, b, x, y), path([polar(x, y, head, an + 2.6), [x, y], polar(x, y, head, an - 2.6)])];
    },
    grid(c, { spacing = 60, color = '#334', width = 1, x = 0, y = 0, w = MF.W, h = MF.H } = {}) {
      if (spacing <= 0) return;
      const p = [];
      for (let a = x; a <= x + w; a += spacing) p.push(api.line(a, y, a, y + h));
      for (let b = y; b <= y + h; b += spacing) p.push(api.line(x, b, x + w, b));
      api.stroke(c, p, { color, width });
    },
    dots(c, { spacing = 40, r = 2, color = '#445', x = 0, y = 0, w = MF.W, h = MF.H, fn } = {}) {
      if (spacing <= 0) return;
      let i = 0;
      for (let b = y; b <= y + h; b += spacing)
        for (let a = x; a <= x + w; a += spacing) {
          if (fn) fn(c, a, b, i++);
          else api.fill(c, api.circle(a, b, r, 12), color);
        }
    },
    ICONS: {},
    icon(c, name, x, y, size = 24, { fill, stroke = '#fff', width = 1.7 } = {}) {
      const p = api.ICONS[name];
      if (!p) throw Error('Unknown icon ' + name);
      c.save();
      c.translate(x - size / 2, y - size / 2);
      c.scale(size / 24, size / 24);
      api.draw(c, p, { fill, stroke, width });
      c.restore();
    },
  };
  const drawings = {
    heart: 'M12 21 C-4 10 3 0 12 7 C21 0 28 10 12 21Z',
    check: 'M4 12 L10 18 21 5',
    close: 'M5 5 L19 19 M19 5 L5 19',
    plus: 'M12 3 V21 M3 12 H21',
    minus: 'M3 12 H21',
    play: 'M6 3 L21 12 6 21Z',
    pause: 'M7 3 V21 M17 3 V21',
    bolt: 'M14 2 L4 14 H11 L9 22 21 9 H13Z',
    bell: 'M5 17 H19 L17 13 V9 C17 1 7 1 7 9 V13Z M10 21 H14',
    chat: 'M3 3 H21 V17 H10 L4 22 V17 H3Z',
    user: 'M8 6 A4 4 0 1 0 16 6 A4 4 0 1 0 8 6 M3 22 C3 11 21 11 21 22',
    users: 'M6 7 A3 3 0 1 0 12 7 A3 3 0 1 0 6 7 M2 21 C2 12 16 12 16 21 M17 4 C24 4 24 12 17 12 M18 15 Q23 15 23 21',
    lock: 'M4 10 H20 V22 H4Z M7 10 V6 C7 0 17 0 17 6 V10',
    unlock: 'M4 10 H20 V22 H4Z M8 10 V6 C8 0 19 0 19 7',
    rocket: 'M7 16 Q4 6 20 2 Q22 17 12 18Z M8 16 L3 21 M6 11 L2 14 6 15 M14 18 L15 22 18 17',
    chart: 'M3 2 V21 H22 M7 15 L12 9 17 12 22 4',
    bars: 'M5 20 V12 M12 20 V4 M19 20 V8',
    trend: 'M2 19 L9 12 13 15 22 4 M15 4 H22 V11',
    search: 'M15 15 L22 22 M3 9 A6 6 0 1 0 15 9 A6 6 0 1 0 3 9',
    home: 'M2 11 L12 2 22 11 M5 9 V22 H19 V9 M10 22 V15 H14 V22',
    mail: 'M2 4 H22 V20 H2Z M2 4 L12 13 22 4',
    camera: 'M2 7 H7 L9 3 H15 L17 7 H22 V21 H2Z M8 13 A4 4 0 1 0 16 13 A4 4 0 1 0 8 13',
    music: 'M9 17 V5 L21 2 V15 M3 19 A3 2 0 1 0 9 19 A3 2 0 1 0 3 19 M15 17 A3 2 0 1 0 21 17 A3 2 0 1 0 15 17',
    cart: 'M1 3 H4 L7 17 H20 L23 7 H5 M8 21 H9 M18 21 H19',
    gift: 'M3 9 H21 V14 H3Z M5 14 V22 H19 V14 M12 9 V22 M12 9 C0 9 6 -2 12 9 C18 -2 24 9 12 9',
    flame: 'M12 2 C14 9 23 10 20 18 C15 28 0 21 5 12 L8 16 Q6 7 12 2Z',
    sparkle: 'M12 1 L15 9 23 12 15 15 12 23 9 15 1 12 9 9Z',
    cursor: 'M4 2 L21 13 13 15 9 22Z',
    pointer: 'M8 13 V4 C8 0 12 0 12 4 V11 C22 8 23 15 18 22 H10 L3 14 Q3 10 8 13Z',
    calendar: 'M3 5 H21 V22 H3Z M3 11 H21 M8 2 V8 M16 2 V8 M7 15 H10 M14 15 H17',
    clock: 'M2 12 A10 10 0 1 0 22 12 A10 10 0 1 0 2 12 M12 5 V12 L17 15',
    cloud: 'M5 20 C-2 20 0 10 6 11 C5 0 20 0 19 11 C27 11 25 20 19 20Z',
    code: 'M8 5 L1 12 8 19 M16 5 L23 12 16 19 M14 2 L10 22',
    cpu: 'M6 6 H18 V18 H6Z M9 9 H15 V15 H9Z M9 1 V6 M15 1 V6 M9 18 V23 M15 18 V23 M1 9 H6 M18 9 H23 M1 15 H6 M18 15 H23',
    shield: 'M12 2 L22 6 Q21 18 12 23 Q3 18 2 6Z',
    trophy: 'M7 2 H17 V10 Q17 17 12 17 Q7 17 7 10Z M7 5 H2 Q2 13 8 13 M17 5 H22 Q22 13 16 13 M12 17 V22 M7 22 H17',
    bulb: 'M8 17 C-4 0 28 0 16 17Z M8 20 H16 M10 23 H14',
    thumb: 'M7 22 V10 L12 2 Q16 1 14 9 H21 L19 22Z M2 10 H7 V22 H2Z',
    share:
      'M7 12 L18 5 M7 12 L18 20 M3 12 A2 2 0 1 0 7 12 A2 2 0 1 0 3 12 M18 3 A2 2 0 1 0 18 7 A2 2 0 1 0 18 3 M18 18 A2 2 0 1 0 18 22 A2 2 0 1 0 18 18',
    download: 'M12 1 V17 M6 11 L12 17 18 11 M3 17 V23 H21 V17',
    upload: 'M12 17 V1 M6 7 L12 1 18 7 M3 17 V23 H21 V17',
    wifi: 'M2 7 Q12 -1 22 7 M5 11 Q12 5 19 11 M8 15 Q12 11 16 15 M12 19 V20',
    battery: 'M2 6 H20 V20 H2Z M20 10 H23 V16 H20 M5 9 H13 V17 H5Z',
    phone: 'M6 1 H18 V23 H6Z M10 19 H14',
  };
  for (const [name, d] of Object.entries(drawings)) api.ICONS[name] = svg(d);
  api.ICONS.star = [api.star(12, 12, 11, 5)];
  api.ICONS.globe = [api.circle(12, 12, 10), ellipse(12, 12, 4, 10), api.line(2, 12, 22, 12)];
  api.ICONS.target = [api.circle(12, 12, 10), api.circle(12, 12, 6), api.circle(12, 12, 2)];
  api.ICONS.settings = [api.star(12, 12, 11, 8, 10), api.circle(12, 12, 4)];
  return api;
})();
