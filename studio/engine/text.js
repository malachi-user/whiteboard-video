'use strict';
// SPDX-License-Identifier: MIT
// Original grapheme layout with a deliberately small, predictable bidi resolver.
var T = (() => {
  const graphemes = s =>
    Array.from(new Intl.Segmenter('he', { granularity: 'grapheme' }).segment(String(s)), g => g.segment);
  const font = (size, family = 'Heebo', weight = 700, style = '') =>
    `${style ? style + ' ' : ''}${weight} ${size}px "${family}"`;
  const rtl = s => /[\u0590-\u08ff]/u.test(s);
  const ease = (e, p) => _ease(e || E.outCubic)(clamp(p));
  function layout(c, str, o = {}) {
    const {
      size = 80,
      family = 'Heebo',
      weight = 700,
      tracking = 0,
      lineHeight = 1.15,
      maxWidth = 0,
      align = 'center',
      x = 0,
      y = 0,
      baseline = 'middle',
    } = o;
    const f = o.font || font(size, family, weight),
      actualSize = o.font ? +(o.font.match(/([\d.]+)px/) || [])[1] || size : size,
      gap = tracking * actualSize;
    let dir = o.dir || 'auto';
    if (dir === 'auto') {
      const first = graphemes(str).find(ch => /[\p{L}]/u.test(ch));
      dir = first && rtl(first) ? 'rtl' : 'ltr';
    }
    c.save();
    c.font = f;
    const gs = graphemes(str);
    let wi = -1,
      iw = 0,
      inWord = false;
    const items = gs.map((ch, i) => {
      if (/\s/u.test(ch)) {
        inWord = false;
        iw = 0;
      } else if (!inWord) {
        wi++;
        inWord = true;
        iw = 0;
      }
      return { ch, i, word: wi, iw: iw++, w: ch === '\n' ? 0 : c.measureText(ch).width };
    });
    const rows = [];
    let row = [];
    const width = a => a.reduce((s, g) => s + g.w, 0) + Math.max(0, a.length - 1) * gap;
    const push = () => {
      rows.push(row);
      row = [];
    };
    // Wrap complete tokens; an oversized word stays intact.
    for (let i = 0; i < items.length;) {
      if (items[i].ch === '\n') {
        push();
        i++;
        continue;
      }
      let j = i + 1;
      const space = /\s/u.test(items[i].ch);
      while (j < items.length && items[j].ch !== '\n' && /\s/u.test(items[j].ch) === space) j++;
      const token = items.slice(i, j);
      if (maxWidth && row.length && !space && width([...row, ...token]) > maxWidth) {
        while (row.length && /\s/u.test(row.at(-1).ch)) row.pop();
        push();
      }
      row.push(...token);
      i = j;
    }
    push();
    const height = actualSize + (rows.length - 1) * actualSize * lineHeight;
    const top =
      baseline === 'top' || baseline === 'hanging'
        ? y
        : baseline === 'bottom' || baseline === 'ideographic'
          ? y - height
          : baseline === 'alphabetic'
            ? y - actualSize * 0.8
            : y - height / 2;
    const lines = [],
      glyphs = [];
    rows.forEach((r, line) => {
      const w = width(r),
        ax =
          align === 'start'
            ? dir === 'rtl'
              ? 'right'
              : 'left'
            : align === 'end'
              ? dir === 'rtl'
                ? 'left'
                : 'right'
              : align,
        lx = ax === 'left' ? x : ax === 'right' ? x - w : x - w / 2,
        ly = top + line * actualSize * lineHeight;
      // Resolve neutrals from surrounding strong runs, preserving numeric punctuation.
      const types = r.map(g => (rtl(g.ch) ? 'r' : /[\p{L}\p{N}]/u.test(g.ch) ? 'l' : null));
      for (let i = 0; i < r.length; i++)
        if (!types[i]) {
          let a = i - 1,
            b = i + 1;
          while (a >= 0 && !types[a]) a--;
          while (b < r.length && !types[b]) b++;
          types[i] = a >= 0 && b < r.length && types[a] === types[b] ? types[a] : dir === 'rtl' ? 'r' : 'l';
        }
      const runs = [];
      r.forEach((g, i) => {
        if (!runs.length || runs.at(-1).type !== types[i]) runs.push({ type: types[i], gs: [] });
        runs.at(-1).gs.push(g);
      });
      if (dir === 'rtl') runs.reverse();
      const visual = runs.flatMap(run => (run.type === 'r' ? [...run.gs].reverse() : run.gs));
      let xx = lx;
      for (const g of visual) {
        const ch =
          types[r.indexOf(g)] === 'r' && /[()\[\]{}]/.test(g.ch)
            ? { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{' }[g.ch]
            : g.ch;
        glyphs.push({
          ...g,
          display: ch,
          x: xx,
          y: ly,
          w: g.w,
          h: actualSize,
          cx: xx + g.w / 2,
          cy: ly + actualSize / 2,
          line,
        });
        xx += g.w + gap;
      }
      lines.push({ x: lx, y: ly, w, h: actualSize });
    });
    c.restore();
    glyphs.sort((a, b) => a.i - b.i);
    glyphs.forEach((g, i) => (g.i = i));
    return { glyphs, lines, width: Math.max(0, ...lines.map(l => l.w)), height, dir, font: f };
  }
  function draw(c, L, anim = () => ({}), { color = '#fff', stroke, strokeWidth = 1, shadow, gradient } = {}) {
    c.save();
    c.font = L.font;
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    c.direction = 'ltr';
    for (let i = 0; i < L.glyphs.length; i++) {
      const g = L.glyphs[i],
        a = anim ? anim(g, i, L.glyphs.length) || {} : {};
      if (a.alpha <= 0) continue;
      c.save();
      c.translate(g.cx + (a.dx || 0), g.cy + (a.dy || 0));
      c.rotate(a.rot || 0);
      c.transform((a.sx ?? 1) * (a.scale ?? 1), 0, a.skew || 0, (a.sy ?? 1) * (a.scale ?? 1), 0, 0);
      c.globalAlpha *= clamp(a.alpha ?? 1);
      if (a.blur) c.filter = `blur(${Math.max(0, a.blur) * MF.S}px)`;
      if (shadow) {
        c.shadowColor = shadow.color || '#000';
        c.shadowBlur = (shadow.blur || 0) * MF.S;
        c.shadowOffsetX = (shadow.x || 0) * MF.S;
        c.shadowOffsetY = (shadow.y || 0) * MF.S;
      }
      c.fillStyle = a.color || gradient || color;
      const ch = a.ch ?? g.display ?? g.ch;
      if (stroke) {
        c.strokeStyle = stroke;
        c.lineWidth = strokeWidth;
        c.strokeText(ch, 0, g.h * 0.3);
      }
      c.fillText(ch, 0, g.h * 0.3);
      c.restore();
    }
    c.restore();
  }
  const range = (
    t,
    i,
    n,
    { start = 0, dur = 0.6, overlap = 0.5, order = 'reading', ease: e = E.outCubic, seed = 1 } = {},
  ) => {
    let k = i;
    if (order === 'reverse') k = n - 1 - i;
    if (order === 'center') k = Math.abs(i - (n - 1) / 2);
    if (order === 'edges') k = (n - 1) / 2 - Math.abs(i - (n - 1) / 2);
    if (order === 'random') {
      const ids = Array.from({ length: n }, (_, j) => j).sort((a, b) => hash(a, seed) - hash(b, seed) || a - b);
      k = ids.indexOf(i);
    }
    return dur <= 0 ? +(t >= start) : ease(e, (t - start - k * dur * (1 - clamp(overlap))) / dur);
  };
  const preset =
    (fn, defaults = {}) =>
    (t, t0 = 0, o = {}) => {
      o = { dur: 0.6, stagger: 0.035, ease: E.outCubic, ...defaults, ...o };
      return (g, i, n) => fn(ease(o.ease, (t - t0 - i * o.stagger) / o.dur), g, i, n, o, t - t0 - i * o.stagger);
    };
  const fx = {
    fadeUp: preset((p, g, i, n, o) => ({ dy: (o.dist ?? 60) * (1 - p), alpha: p })),
    scaleIn: preset(p => ({ scale: E.outBack(p), alpha: Math.min(1, p * 4) }), { ease: E.linear }),
    blurIn: preset((p, g, i, n, o) => ({ blur: (o.blur ?? 24) * (1 - p), alpha: p })),
    typewriter:
      (t, t0 = 0, { cps = 16, caret = false } = {}) =>
      (g, i) => ({
        alpha:
          i < Math.floor(Math.max(0, t - t0) * cps)
            ? 1
            : caret && i === Math.floor(Math.max(0, t - t0) * cps) && t >= t0
              ? 1
              : 0,
        ch: caret && i === Math.floor(Math.max(0, t - t0) * cps) ? '|' : g.ch,
      }),
    scramble: (t, t0 = 0, { dur = 0.8, charset = 'אבגדהוזחטיכלמנסעפצקרשת0123456789', seed = 1 } = {}) => {
      const chars = graphemes(charset);
      return (g, i, n) => {
        const p = clamp((t - t0) / dur);
        return {
          alpha: t < t0 ? 0 : 1,
          ch:
            /\s/u.test(g.ch) || p >= 1 || p > i / Math.max(1, n)
              ? g.ch
              : chars[Math.floor(hash(seed, i, Math.floor((t - t0) * 24)) * chars.length)],
        };
      };
    },
    wave:
      (t, { amp = 16, freq = 0.5, speed = 3 } = {}) =>
      (g, i) => ({ dy: amp * Math.sin(t * speed - i * freq) }),
    dropIn: preset((p, g, i, n, o) => ({ dy: -(o.dist ?? 160) * (1 - E.outBounce(p)), alpha: Math.min(1, p * 5) }), {
      ease: E.linear,
    }),
    flipIn: preset(p => ({ sy: Math.sin((p * Math.PI) / 2), skew: (1 - p) * 0.5, alpha: p })),
    stampIn: preset((p, g, i, n, o, tt) => ({ scale: 3 - 2 * p, alpha: p, dx: noise1(tt * 30, i) * (1 - p) * 8 })),
    trackIn: preset((p, g, i, n, o) => ({ dx: (g.cx - o.center) * (1 - p) * (o.spread ?? 2), alpha: p }), {
      center: 0,
    }),
    slideIn: preset(
      (p, g, i, n, o) => ({
        dx: ['left', 'right'].includes(o.from) ? (o.from === 'left' ? -1 : 1) * (o.dist ?? 120) * (1 - p) : 0,
        dy: ['up', 'down'].includes(o.from) ? (o.from === 'up' ? -1 : 1) * (o.dist ?? 120) * (1 - p) : 0,
        alpha: p,
      }),
      { from: 'left' },
    ),
  };
  const out = {
    fadeUp: preset((p, g, i, n, o) => ({ dy: -(o.dist ?? 60) * p, alpha: 1 - p })),
    scale: preset(p => ({ scale: 1 - p, alpha: 1 - p })),
    blur: preset((p, g, i, n, o) => ({ blur: (o.blur ?? 24) * p, alpha: 1 - p })),
    slide: preset(
      (p, g, i, n, o) => ({
        dx: ['left', 'right'].includes(o.from) ? (o.from === 'left' ? -1 : 1) * (o.dist ?? 120) * p : 0,
        dy: ['up', 'down'].includes(o.from) ? (o.from === 'up' ? -1 : 1) * (o.dist ?? 120) * p : 0,
        alpha: 1 - p,
      }),
      { from: 'right' },
    ),
  };
  fx.out = out;
  return {
    font,
    isRTL: rtl,
    layout,
    draw,
    range,
    fx,
    out,
    maskReveal(c, L, t, t0, { dur = 0.6, dir = 'up', ease: e = E.outCubic, stagger = 0.1, color = '#fff' } = {}) {
      L.lines.forEach((l, i) => {
        const p = ease(e, (t - t0 - i * stagger) / dur);
        c.save();
        c.beginPath();
        c.rect(l.x - 2, l.y - 2, l.w + 4, l.h + 4);
        c.clip();
        draw(
          c,
          { ...L, glyphs: L.glyphs.filter(g => g.line === i) },
          () => ({
            dx: (dir === 'left' ? 1 : dir === 'right' ? -1 : 0) * (1 - p) * l.w,
            dy: (dir === 'up' ? 1 : dir === 'down' ? -1 : 0) * (1 - p) * l.h,
          }),
          { color },
        );
        c.restore();
      });
    },
    highlight(c, L, t, t0, { dur = 0.6, color = '#ffe34b', pad = 6, skew = 0, line } = {}) {
      L.lines.forEach((l, i) => {
        if (line !== undefined && i !== line) return;
        const p = prog(t, t0, t0 + dur, E.outCubic),
          w = (l.w + 2 * pad) * p;
        c.save();
        c.fillStyle = color;
        c.translate(L.dir === 'rtl' ? l.x + l.w + pad - w : l.x - pad, l.y - pad);
        c.transform(1, 0, skew, 1, 0, 0);
        c.fillRect(0, 0, w, l.h + pad * 2);
        c.restore();
      });
    },
    underline(c, L, t, t0, { dur = 0.6, color = '#fff', width = 4, offset = 8 } = {}) {
      for (const l of L.lines) {
        const p = prog(t, t0, t0 + dur, E.outCubic),
          x = L.dir === 'rtl' ? l.x + l.w : l.x;
        P.stroke(c, P.line(x, l.y + l.h + offset, x + (L.dir === 'rtl' ? -1 : 1) * l.w * p, l.y + l.h + offset), {
          width,
          color,
        });
      }
    },
    counter(
      t,
      t0,
      t1,
      from,
      to,
      { decimals = 0, prefix = '', suffix = '', ease: e = E.outCubic, separator = ',' } = {},
    ) {
      const value = tween(t, t0, t1, from, to, e),
        parts = value.toFixed(decimals).split('.');
      parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, separator);
      return prefix + parts.join('.') + suffix;
    },
    onPath(
      c,
      str,
      path,
      { offset = 0, size = 40, family = 'Heebo', weight = 700, color = '#fff', align = 'center' } = {},
    ) {
      const L = layout(c, str, { size, family, weight, align: 'left', baseline: 'top' }),
        len = P.length(path);
      const start = offset + (align === 'center' ? (len - L.width) / 2 : align === 'right' ? len - L.width : 0);
      for (const g of L.glyphs) {
        const u = (start + g.cx) / len;
        if (!path.closed && (u < 0 || u > 1)) continue;
        const a = P.at(path, path.closed ? loop(u, 1) : u);
        c.save();
        c.translate(a.x, a.y);
        c.rotate(a.angle);
        draw(c, { ...L, glyphs: [{ ...g, cx: 0, cy: 0 }] }, null, { color });
        c.restore();
      }
    },
    fit(c, str, maxW, { family = 'Heebo', weight = 700, maxSize = 200 } = {}) {
      let lo = 0,
        hi = maxSize;
      for (let i = 0; i < 20; i++) {
        const mid = (lo + hi) / 2;
        if (layout(c, str, { size: mid, family, weight }).width <= maxW) lo = mid;
        else hi = mid;
      }
      return lo;
    },
  };
})();
