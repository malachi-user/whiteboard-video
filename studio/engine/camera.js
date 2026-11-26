'use strict';
// SPDX-License-Identifier: MIT
var CAM = (() => {
  const sub = (a, b) => a.map((v, i) => v - b[i]),
    dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0),
    cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    norm = a => {
      const d = Math.hypot(...a) || 1;
      return a.map(v => v / d);
    };
  const rotate = (v, rx = 0, ry = 0, rz = 0) => {
    let [x, y, z] = v;
    [y, z] = rot2(y, z, rx);
    [z, x] = rot2(z, x, ry);
    [x, y] = rot2(x, y, rz);
    return [x, y, z];
  };
  const orient = (m, center = [0, 0, 0]) => {
    m.faces = m.faces.map(f => {
      const a = m.vertices[f[0]],
        b = m.vertices[f[1]],
        d = m.vertices[f[2]];
      return dot(cross(sub(b, a), sub(d, a)), sub(a, center)) < 0 ? [...f].reverse() : f;
    });
    return m;
  };
  function create({ x = 0, y = 0, z = -1000, rx = 0, ry = 0, rz = 0, fov = 50, target } = {}) {
    let right, up, forward;
    if (target) {
      const t = Array.isArray(target) ? target : [target.x || 0, target.y || 0, target.z || 0];
      forward = norm(sub(t, [x, y, z]));
      right = norm(cross(Math.abs(forward[1]) > 0.999 ? [0, 0, 1] : [0, 1, 0], forward));
      up = cross(forward, right);
      const r = right,
        u = up;
      right = r.map((v, i) => v * Math.cos(rz) + u[i] * Math.sin(rz));
      up = u.map((v, i) => v * Math.cos(rz) - r[i] * Math.sin(rz));
    } else {
      right = rotate([1, 0, 0], rx, ry, rz);
      up = rotate([0, 1, 0], rx, ry, rz);
      forward = rotate([0, 0, 1], rx, ry, rz);
    }
    const view = (a, b, c) => {
      const v = [a - x, b - y, c - z];
      return [dot(v, right), dot(v, up), dot(v, forward)];
    };
    const project = (a, b, c) => {
      const v = view(a, b, c),
        f = MF.H / (2 * Math.tan(deg(fov) / 2)),
        s = f / Math.max(0.001, v[2]);
      return { x: MF.W / 2 + v[0] * s, y: MF.H / 2 + v[1] * s, s, z: v[2], visible: v[2] > 1 };
    };
    return { x, y, z, rx, ry, rz, fov, target, project, view };
  }
  const mesh = {
    box(w = 200, h = w, d = w) {
      const vertices = [];
      for (const z of [-d / 2, d / 2])
        for (const y of [-h / 2, h / 2]) for (const x of [-w / 2, w / 2]) vertices.push([x, y, z]);
      return orient({
        vertices,
        faces: [
          [0, 1, 3, 2],
          [4, 6, 7, 5],
          [0, 4, 5, 1],
          [2, 3, 7, 6],
          [0, 2, 6, 4],
          [1, 5, 7, 3],
        ],
      });
    },
    icosphere(r = 200, subdiv = 1) {
      const q = (1 + Math.sqrt(5)) / 2,
        vertices = [];
      for (const a of [-1, 1]) for (const b of [-q, q]) vertices.push([0, a, b], [a, b, 0], [b, 0, a]);
      const faces = [];
      for (let i = 0; i < 12; i++)
        for (let j = i + 1; j < 12; j++)
          for (let k = j + 1; k < 12; k++) {
            const n = cross(sub(vertices[j], vertices[i]), sub(vertices[k], vertices[i]));
            if (Math.hypot(...n) < 1e-6) continue;
            const ds = vertices.map(v => dot(n, sub(v, vertices[i])));
            if (ds.every(d => d >= -1e-6) || ds.every(d => d <= 1e-6)) faces.push([i, j, k]);
          }
      let m = orient({ vertices: vertices.map(v => norm(v).map(a => a * r)), faces });
      for (let s = 0; s < clamp(subdiv | 0, 0, 4); s++) {
        const mids = new Map(),
          v = m.vertices.map(a => [...a]),
          mid = (a, b) => {
            const key = [Math.min(a, b), Math.max(a, b)].join('/');
            if (!mids.has(key)) {
              mids.set(key, v.length);
              v.push(norm(v[a].map((x, k) => (x + v[b][k]) / 2)).map(x => x * r));
            }
            return mids.get(key);
          },
          f = [];
        for (const [a, b, c] of m.faces) {
          const ab = mid(a, b),
            bc = mid(b, c),
            ca = mid(c, a);
          f.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
        }
        m = { vertices: v, faces: f };
      }
      return m;
    },
    torus(R = 200, r = 65, seg = 24, side = 12) {
      const vertices = [],
        faces = [];
      for (let i = 0; i < seg; i++)
        for (let j = 0; j < side; j++) {
          const a = (i * TAU) / seg,
            b = (j * TAU) / side;
          vertices.push([(R + r * Math.cos(b)) * Math.cos(a), (R + r * Math.cos(b)) * Math.sin(a), r * Math.sin(b)]);
        }
      for (let i = 0; i < seg; i++)
        for (let j = 0; j < side; j++) {
          const a = i * side + j,
            b = ((i + 1) % seg) * side + j,
            c = ((i + 1) % seg) * side + ((j + 1) % side),
            d = i * side + ((j + 1) % side);
          faces.push([a, b, c, d]);
        }
      return { vertices, faces };
    },
    cylinder(r = 120, h = 240, seg = 32) {
      const vertices = [],
        faces = [];
      for (const y of [-h / 2, h / 2])
        for (let i = 0; i < seg; i++) vertices.push([r * Math.cos((i * TAU) / seg), y, r * Math.sin((i * TAU) / seg)]);
      for (let i = 0; i < seg; i++) faces.push([i, (i + 1) % seg, ((i + 1) % seg) + seg, i + seg]);
      faces.push(
        Array.from({ length: seg }, (_, i) => i),
        Array.from({ length: seg }, (_, i) => i + seg),
      );
      return orient({ vertices, faces });
    },
    plane(w = 600, d = 600, nx = 8, nz = 8) {
      const vertices = [],
        faces = [];
      for (let z = 0; z <= nz; z++)
        for (let x = 0; x <= nx; x++) vertices.push([(x / nx - 0.5) * w, 0, (z / nz - 0.5) * d]);
      for (let z = 0; z < nz; z++)
        for (let x = 0; x < nx; x++) {
          const a = z * (nx + 1) + x;
          faces.push([a, a + 1, a + nx + 2, a + nx + 1]);
        }
      return { vertices, faces };
    },
    transform(m, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1 } = {}) {
      return {
        ...m,
        vertices: m.vertices.map(v =>
          rotate(
            v.map(a => a * s),
            rx,
            ry,
            rz,
          ).map((a, i) => a + [x, y, z][i]),
        ),
        faces: m.faces.map(f => [...f]),
      };
    },
  };
  const iso = (x, y, z, { scale = 1, ox = MF.W / 2, oy = MF.H / 2 } = {}) => [
    ox + (((x - y) * Math.sqrt(3)) / 2) * scale,
    oy + ((x + y) / 2 - z) * scale,
  ];
  return {
    create,
    mesh,
    iso,
    parallax(c, layers, cam, { focus = 1000, aperture = 0 } = {}) {
      for (const l of [...layers].sort((a, b) => cam.project(0, 0, b.z).z - cam.project(0, 0, a.z).z)) {
        const p = cam.project(0, 0, l.z);
        if (!p.visible) continue;
        c.save();
        c.translate(p.x, p.y);
        c.rotate(-cam.rz);
        c.scale(p.s, p.s);
        const blur = Math.abs(p.z - focus) * aperture * 0.01;
        if (blur) c.filter = `blur(${blur * MF.S}px)`;
        l.draw(c);
        c.restore();
      }
    },
    shake(t, { amp = 12, freq = 14, seed = 1, t0 = 0, decay = 0 } = {}) {
      if (t < t0) return { x: 0, y: 0, rot: 0 };
      const a = amp * Math.exp(-(t - t0) * decay);
      return {
        x: wiggle(t - t0, freq, a, seed),
        y: wiggle(t - t0, freq, a, seed + 1),
        rot: wiggle(t - t0, freq, a * 0.001, seed + 2),
      };
    },
    orbit(t, { radius = 1000, speed = 0.3, height = -200, target = [0, 0, 0] } = {}) {
      const q = Array.isArray(target) ? target : [target.x || 0, target.y || 0, target.z || 0];
      return {
        x: q[0] + Math.sin(t * speed) * radius,
        y: q[1] + height,
        z: q[2] - Math.cos(t * speed) * radius,
        target: q,
      };
    },
    isoBox(c, x, y, z, w, d, h, { top = '#9fe5ff', left = '#3884b2', right = '#225379', stroke, iso: o = {} } = {}) {
      const points = [
        [x, y, z],
        [x + w, y, z],
        [x + w, y + d, z],
        [x, y + d, z],
        [x, y, z + h],
        [x + w, y, z + h],
        [x + w, y + d, z + h],
        [x, y + d, z + h],
      ].map(v => iso(...v, o));
      for (const [f, color] of [
        [[3, 2, 6, 7], left],
        [[1, 2, 6, 5], right],
        [[4, 5, 6, 7], top],
      ])
        P.draw(
          c,
          P.polyline(
            f.map(i => points[i]),
            true,
          ),
          { fill: color, stroke, width: 1 },
        );
    },
    isoGrid(c, { n = 10, size = 80, color = '#334', iso: o = {} } = {}) {
      for (let i = 0; i <= n; i++) {
        P.stroke(c, P.polyline([iso(i * size, 0, 0, o), iso(i * size, n * size, 0, o)]), { color, width: 1 });
        P.stroke(c, P.polyline([iso(0, i * size, 0, o), iso(n * size, i * size, 0, o)]), { color, width: 1 });
      }
    },
    render(
      c,
      meshes,
      cam,
      {
        light = [0.4, -0.8, -0.5],
        ambient = 0.35,
        style = 'flat',
        colors = ['#79dfff', '#ad84ff', '#ffb866'],
        stroke,
        strokeWidth = 1,
      } = {},
    ) {
      const faces = [],
        li = norm(light);
      (Array.isArray(meshes) ? meshes : [meshes]).forEach((m, mi) => {
        const vv = m.vertices.map(v => cam.view(...v));
        for (let fi = 0; fi < m.faces.length; fi++) {
          const face = m.faces[fi],
            a = m.vertices[face[0]],
            b = m.vertices[face[1]],
            d = m.vertices[face[2]],
            normal = norm(cross(sub(b, a), sub(d, a))),
            va = vv[face[0]],
            vn = cross(sub(vv[face[1]], va), sub(vv[face[2]], va));
          if (dot(vn, va) >= 0) continue;
          const points = face.map(i => cam.project(...m.vertices[i]));
          if (points.some(p => !p.visible)) continue;
          let shade = ambient + (1 - ambient) * Math.max(0, dot(normal, li));
          if (style === 'toon') shade = Math.round(shade * 3) / 3;
          if (style === 'lowpoly') shade *= 0.88 + 0.12 * hash(mi, fi);
          const base = hex2rgb(m.color || colors[mi % colors.length]);
          faces.push({
            points,
            z: points.reduce((s, p) => s + p.z, 0) / points.length,
            color: rgb2hex(...base.slice(0, 3).map(v => v * shade)),
          });
        }
      });
      faces.sort((a, b) => b.z - a.z);
      c.save();
      c.lineJoin = 'round';
      for (const f of faces) {
        P.draw(
          c,
          P.polyline(
            f.points.map(p => [p.x, p.y]),
            true,
          ),
          {
            fill: style === 'wire' ? null : f.color,
            stroke: stroke || (style === 'wire' ? '#bdefff' : f.color),
            width: stroke ? strokeWidth : style === 'wire' ? strokeWidth : 0.6,
          },
        );
      }
      c.restore();
    },
    extrude(c, fn, { depth = 24, angle = 0.8, dark = '#000', steps = Math.ceil(depth) } = {}) {
      const front = layer(fn),
        side = layer(g => {
          drawLayer(g, front);
          g.globalCompositeOperation = 'source-in';
          g.fillStyle = dark;
          g.fillRect(0, 0, MF.W, MF.H);
        });
      for (let i = steps; i > 0; i--)
        drawLayer(c, side, (Math.cos(angle) * depth * i) / steps, (Math.sin(angle) * depth * i) / steps);
      drawLayer(c, front);
    },
  };
})();
