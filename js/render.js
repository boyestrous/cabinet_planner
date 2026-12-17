// SVG drawings: cabinet front elevation, side section, sheet layouts, lumber sticks.
(function (root) {
  const CAB = (root.CAB = root.CAB || {});
  const NS = 'http://www.w3.org/2000/svg';

  function s(tag, attrs, ...kids) {
    const el = document.createElementNS(NS, tag);
    for (const k in attrs || {}) if (attrs[k] != null) el.setAttribute(k, attrs[k]);
    for (const c of kids.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return el;
  }

  const C = {
    ply: '#ecdcc0',
    plyEdge: '#9a7b4f',
    ff: '#d9bf92',
    interior: '#4a433b',
    kick: '#3b3631',
    front: 'rgba(253,250,244,.92)',
    frontEdge: '#6f5634',
    back: '#c9b28a',
    dim: '#6d655c',
  };

  function svgBox(minX, minY, w, h, cls) {
    return s('svg', { viewBox: `${minX} ${minY} ${w} ${h}`, class: cls, preserveAspectRatio: 'xMidYMid meet' });
  }

  function dimLine(x1, y1, x2, y2, label, fs, vertical) {
    const g = s('g', { class: 'dim' });
    const tick = fs * 0.5;
    g.append(s('line', { x1, y1, x2, y2, stroke: C.dim, 'stroke-width': fs * 0.06 }));
    if (vertical) {
      g.append(s('line', { x1: x1 - tick, y1, x2: x1 + tick, y2: y1, stroke: C.dim, 'stroke-width': fs * 0.06 }));
      g.append(s('line', { x1: x2 - tick, y1: y2, x2: x2 + tick, y2, stroke: C.dim, 'stroke-width': fs * 0.06 }));
      const cx = x1 + fs * 0.45, cy = (y1 + y2) / 2;
      g.append(s('text', { x: cx, y: cy, 'font-size': fs, fill: C.dim, 'text-anchor': 'middle', transform: `rotate(90 ${cx} ${cy})`, 'dominant-baseline': 'auto' }, label));
    } else {
      g.append(s('line', { x1, y1: y1 - tick, x2: x1, y2: y1 + tick, stroke: C.dim, 'stroke-width': fs * 0.06 }));
      g.append(s('line', { x1: x2, y1: y2 - tick, x2, y2: y2 + tick, stroke: C.dim, 'stroke-width': fs * 0.06 }));
      g.append(s('text', { x: (x1 + x2) / 2, y: y1 + fs * 1.25, 'font-size': fs, fill: C.dim, 'text-anchor': 'middle' }, label));
    }
    return g;
  }

  function rect(x, y, w, h, fill, stroke, sw, extra) {
    return s('rect', { x, y, width: Math.max(0, w), height: Math.max(0, h), fill, stroke, 'stroke-width': sw, ...(extra || {}) });
  }

  // ------------------------------------------------------------------ front elevation
  CAB.drawFront = function (g, fmt) {
    const { W, H } = g;
    const big = Math.max(W, H);
    const fs = big * 0.038;
    const sw = big * 0.004;
    const Y = (y) => H - y; // flip to svg coords
    const R = (x, y, w, h, fill, stroke, extra) => rect(x, Y(y + h), w, h, fill, stroke, sw, extra);
    const padL = fs * 0.8, padR = fs * 2.6, padT = fs * 0.8, padB = fs * 2.8;
    const svg = svgBox(-padL, -padT, W + padL + padR, H + padT + padB, 'drawing');

    if (g.toeH > 0) svg.append(R(g.o + (g.toeStyle === 'platform' ? 0 : g.t), 0, g.Wbox - (g.toeStyle === 'platform' ? 0 : 2 * g.t), g.toeH, C.kick, 'none'));
    if (g.toeStyle === 'notched') {
      // sides reach the floor behind the kick
      svg.append(R(g.o, 0, g.t, g.toeH, '#6b645b', 'none'));
      svg.append(R(g.o + g.Wbox - g.t, 0, g.t, g.toeH, '#6b645b', 'none'));
    }

    if (g.isFF) {
      svg.append(R(0, g.toeH, W, H - g.toeH, C.ff, C.plyEdge));
      for (const op of g.openings) svg.append(R(op.x, op.y, op.w, op.h, C.interior, C.plyEdge));
      for (const cs of g.centerStiles) svg.append(R(cs.x, cs.y, cs.w, cs.h, C.ff, C.plyEdge));
    } else {
      svg.append(R(0, g.toeH, W, H - g.toeH, C.ply, C.plyEdge));
      for (const op of g.openings) if (op.kind === 'open') svg.append(R(g.t, Math.max(op.y, g.bottomBot + g.t), W - 2 * g.t, Math.min(op.h, H - g.t - op.y), C.interior, 'none'));
    }

    for (const fr of g.fronts) {
      const shade = fr.kind === 'false' ? 'rgba(245,240,230,.92)' : C.front;
      svg.append(R(fr.x, fr.y, fr.w, fr.h, shade, C.frontEdge));
      if (fr.style === 'shaker') {
        const sh = g.shaker;
        if (fr.w > 2 * sh.stile && fr.h > 2 * sh.rail)
          svg.append(R(fr.x + sh.stile, fr.y + sh.rail, fr.w - 2 * sh.stile, fr.h - 2 * sh.rail, 'none', C.frontEdge, { 'stroke-dasharray': 'none', opacity: 0.7 }));
      }
      // pulls
      if (fr.kind === 'drawer') {
        const len = Math.min(6, fr.w * 0.35);
        const cy = fr.y + fr.h / 2;
        svg.append(s('line', { x1: fr.x + fr.w / 2 - len / 2, x2: fr.x + fr.w / 2 + len / 2, y1: Y(cy), y2: Y(cy), stroke: '#5a5047', 'stroke-width': sw * 3, 'stroke-linecap': 'round' }));
      } else if (fr.kind === 'door') {
        const len = Math.min(4, fr.h * 0.2);
        const px = fr.hand === 'R' ? fr.x + Math.min(2, fr.w * 0.12) : fr.x + fr.w - Math.min(2, fr.w * 0.12);
        const wall = g.type === 'wall';
        const y0 = wall ? fr.y + 2 : fr.y + fr.h - 2 - len;
        svg.append(s('line', { x1: px, x2: px, y1: Y(y0), y2: Y(y0 + len), stroke: '#5a5047', 'stroke-width': sw * 3, 'stroke-linecap': 'round' }));
      }
      const label = `${fmt(fr.w)} × ${fmt(fr.h)}`;
      const lfs = Math.min(fs * 0.8, fr.w / (label.length * 0.55), fr.h * 0.35);
      if (lfs > fs * 0.35) svg.append(s('text', { x: fr.x + fr.w / 2, y: Y(fr.y + fr.h / 2) + (fr.kind === 'drawer' ? -lfs * 0.6 : lfs * 0.35), 'font-size': lfs, 'text-anchor': 'middle', fill: '#6b5d4c' }, label));
    }
    // opening sizes for open sections
    for (const op of g.openings) {
      if (op.kind !== 'open') continue;
      const label = `${fmt(op.w)} × ${fmt(op.h)}`;
      const lfs = Math.min(fs * 0.8, op.w / (label.length * 0.55), op.h * 0.35);
      if (lfs > fs * 0.35) svg.append(s('text', { x: op.x + op.w / 2, y: Y(op.y + op.h / 2), 'font-size': lfs, 'text-anchor': 'middle', fill: '#d6cbbb' }, label));
    }

    svg.append(dimLine(0, H + fs * 0.9, W, H + fs * 0.9, fmt(W), fs));
    svg.append(dimLine(W + fs * 0.9, 0, W + fs * 0.9, H, fmt(H), fs, true));
    return svg;
  };

  // ------------------------------------------------------------------ side section
  CAB.drawSide = function (g, fmt) {
    const { H } = g;
    const front = g.frontInset ? 0 : g.frontT; // fronts proud of the face
    const depthAll = g.ffFront + g.Dbox;
    const big = Math.max(depthAll + front, H);
    const fs = big * 0.038;
    const sw = big * 0.004;
    const X = (x) => x + front; // x=0 is the face of the frame / box
    const Y = (y) => H - y;
    const R = (x, y, w, h, fill, stroke, extra) => rect(X(x), Y(y + h), w, h, fill, stroke, sw, extra);
    const padL = fs * 0.8, padR = fs * 2.6, padT = fs * 0.8, padB = fs * 2.8;
    const W = depthAll + front;
    const svg = svgBox(-padL, -padT, W + padL + padR, H + padT + padB, 'drawing');

    const xb = g.ffFront; // box front
    // side panel
    const pts = [];
    const xe = xb + g.sideDepth;
    const nd = g.notchDepth > 0 ? g.notchDepth : 0;
    if (g.toeStyle === 'notched' && nd > 0) {
      pts.push([xb + nd, 0], [xe, 0], [xe, H], [xb, H], [xb, g.toeH], [xb + nd, g.toeH]);
    } else {
      pts.push([xb, g.boxBase], [xe, g.boxBase], [xe, H], [xb, H]);
    }
    svg.append(s('polygon', { points: pts.map(([x, y]) => `${X(x)},${Y(y)}`).join(' '), fill: C.ply, stroke: C.plyEdge, 'stroke-width': sw }));

    if (g.toeStyle === 'platform') {
      const px = xb + Math.max(0, g.toeSet - g.ffFront);
      svg.append(R(px, 0, xb + g.Dbox - px, g.toeH, '#b79c74', C.plyEdge));
    }
    if (g.toeStyle === 'notched' && nd > 0) svg.append(R(xb + nd, 0, g.t, g.bottomBot, '#c7ad82', C.plyEdge));

    const cut = '#c7ad82';
    svg.append(R(xb, g.bottomBot, g.panelDepth, g.t, cut, C.plyEdge));
    if (g.topStyle === 'full') svg.append(R(xb, H - g.t, g.panelDepth, g.t, cut, C.plyEdge));
    else if (g.topStyle === 'stretchers') {
      svg.append(R(xb, H - g.t, g.stretcherW, g.t, cut, C.plyEdge));
      svg.append(R(xb + g.panelDepth - g.stretcherW, H - g.t, g.stretcherW, g.t, cut, C.plyEdge));
    }
    if (g.backStyle === 'applied') svg.append(R(xb + g.sideDepth, g.boxBase, g.tb, H - g.boxBase, C.back, C.plyEdge));
    else if (g.backStyle === 'inset') svg.append(R(xb + g.Dbox - g.tb, g.bottomBot, g.tb, H - g.bottomBot, C.back, C.plyEdge));

    if (g.shelves > 0) {
      const lo = g.bottomBot + g.t, hi = H - (g.topStyle === 'none' ? 0 : g.t);
      const step = (hi - lo) / (g.shelves + 1);
      for (let i = 1; i <= g.shelves; i++) {
        const y = lo + step * i - g.t / 2;
        svg.append(R(xb + (g.panelDepth - g.shelfD), y, g.shelfD, g.t, 'rgba(199,173,130,.55)', C.plyEdge, { 'stroke-dasharray': `${sw * 4} ${sw * 3}` }));
      }
    }

    if (g.isFF) svg.append(R(0, g.toeH, g.fft, H - g.toeH, C.ff, C.plyEdge));

    for (const fr of g.fronts) {
      if (fr.hand === 'R' && g.fronts.some((o) => o !== fr && Math.abs(o.y - fr.y) < 1e-6)) continue; // one per row
      const x = g.frontInset ? 0 : -front;
      svg.append(R(x, fr.y, g.frontT, fr.h, C.front, C.frontEdge));
    }

    svg.append(dimLine(X(0), H + fs * 0.9, X(depthAll), H + fs * 0.9, fmt(g.D), fs));
    svg.append(dimLine(W + fs * 0.9, 0, W + fs * 0.9, H, fmt(H), fs, true));
    return svg;
  };

  // ------------------------------------------------------------------ sheet layout
  CAB.drawSheet = function (sheet, mat, fmt) {
    const L = mat.length, Wd = mat.width;
    const svg = svgBox(0, 0, L, Wd, 'sheet');
    svg.append(rect(0, 0, L, Wd, '#e9e4dc', '#8f877c', 0.25));
    if (mat.grain) {
      for (let y = 3; y < Wd; y += 3) svg.append(s('line', { x1: 0, x2: L, y1: y, y2: y, stroke: '#ddd5c9', 'stroke-width': 0.12 }));
    }
    for (const p of sheet.placements) {
      const g = s('g', {});
      g.append(rect(p.x, p.y, p.l, p.w, '#e8cf9f', '#7d6038', 0.18));
      const pc = p.piece;
      const dims = `${fmt(pc.L)} × ${fmt(pc.W)}`;
      g.append(s('title', {}, `${pc.cabinet} · ${pc.name}\n${dims}${p.rot ? '\n(rotated: grain runs across)' : ''}`));
      const vertical = p.w > p.l * 1.25;
      const len = vertical ? p.w : p.l;
      const thick = vertical ? p.l : p.w;
      const t1 = `${pc.cabinet} ${pc.name}`;
      const fs = Math.min(2.6, thick * 0.3, len / (Math.max(t1.length, dims.length) * 0.56));
      if (fs >= 0.75) {
        const cx = p.x + p.l / 2, cy = p.y + p.w / 2;
        const tg = s('g', vertical ? { transform: `rotate(-90 ${cx} ${cy})` } : {});
        tg.append(s('text', { x: cx, y: cy - fs * 0.15, 'font-size': fs, 'text-anchor': 'middle', fill: '#3d3024', 'font-weight': 600 }, t1));
        tg.append(s('text', { x: cx, y: cy + fs * 1.0, 'font-size': fs * 0.9, 'text-anchor': 'middle', fill: '#5c4a35' }, dims + (p.rot ? ' ↻' : '')));
        g.append(tg);
      }
      svg.append(g);
    }
    return svg;
  };

  // ------------------------------------------------------------------ lumber stick
  CAB.drawStick = function (bar, stockLen, width, fmt) {
    const h = 6;
    const svg = svgBox(0, 0, stockLen, h, 'stick');
    svg.append(rect(0, 0, stockLen, h, '#e9e4dc', '#8f877c', 0.15));
    for (const c of bar.cuts) {
      svg.append(rect(c.offset, 0, c.len, h, '#e8cf9f', '#7d6038', 0.15));
      const label = `${c.cabinet} ${c.name.replace('Face frame ', 'FF ')} ${fmt(c.len)}`;
      const fs = Math.min(2.4, c.len / (label.length * 0.55));
      const g = s('g', {}, s('title', {}, `${c.cabinet} · ${c.name}: ${fmt(c.len)} × ${fmt(width)}`));
      if (fs >= 0.9) g.append(s('text', { x: c.offset + c.len / 2, y: h / 2 + fs * 0.35, 'font-size': fs, 'text-anchor': 'middle', fill: '#3d3024' }, label));
      svg.append(g);
    }
    return svg;
  };
})(typeof window !== 'undefined' ? window : globalThis);
