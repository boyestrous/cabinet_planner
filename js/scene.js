// Lays the cabinets out in a run and turns each one into a list of boxes for the 3D view.
// Pure data (no three.js) so it can be tested in Node.
//
// World coordinates (inches): x runs left→right along the wall, y is up from the floor,
// z comes out of the wall toward the viewer (the wall is at z = 0).
//
// Layout rule (list order): base cabinets follow each other along the floor, wall cabinets
// follow each other along the upper track, and a tall cabinet starts after whichever track is
// further along and pushes both tracks past it. So "B1, B2, W1, W2" puts W1 above B1.
(function (root) {
  const CAB = (root.CAB = root.CAB || {});

  CAB.layoutScene = function (project, computed, opts) {
    const o = Object.assign({ wallBottom: 54, countertop: true, counterThickness: 1.5, counterOverhang: 1, showFronts: true }, opts || {});
    const boxes = [];
    const cabinets = [];
    const counters = [];
    let lowerX = 0, upperX = 0;

    for (const { cab, r } of computed.cabinets) {
      const g = r.geom;
      if (!g) continue;
      const copies = Math.max(1, Math.round(+cab.qty || 1));
      for (let c = 0; c < copies; c++) {
        let ox, oy = 0;
        if (cab.type === 'wall') { ox = upperX; upperX += g.W; oy = o.wallBottom; }
        else if (cab.type === 'tall') { ox = Math.max(lowerX, upperX); lowerX = upperX = ox + g.W; }
        else { ox = lowerX; lowerX += g.W; }
        const Dt = g.ffFront + g.Dbox; // wall to face of frame / box
        const key = `${cab.id}#${c}`;
        buildCabinet(g, ox, oy, Dt, key, cab.id, boxes, o);
        cabinets.push({ id: cab.id, key, name: copies > 1 ? `${cab.name} (${c + 1}/${copies})` : cab.name, x: ox, y: oy, w: g.W, h: g.H, d: Dt + (o.showFronts && !g.frontInset ? g.frontT : 0), type: cab.type });
        if (cab.type === 'base' && o.countertop) counters.push({ x0: ox, x1: ox + g.W, h: g.H, d: Dt + (g.frontInset ? 0 : g.frontT) });
      }
    }

    // Merge touching base cabinets into continuous countertop runs.
    counters.sort((a, b) => a.x0 - b.x0);
    const runs = [];
    for (const c of counters) {
      const last = runs[runs.length - 1];
      if (last && Math.abs(last.x1 - c.x0) < 1e-6 && Math.abs(last.h - c.h) < 1e-6) { last.x1 = c.x1; last.d = Math.max(last.d, c.d); }
      else runs.push({ ...c });
    }
    for (const run of runs) {
      boxes.push({ x0: run.x0, x1: run.x1, y0: run.h, y1: run.h + o.counterThickness, z0: 0, z1: run.d + o.counterOverhang, mat: 'counter', cab: null });
    }

    const bounds = { x0: 0, x1: Math.max(lowerX, upperX, 1), y0: 0, y1: 1, z0: 0, z1: 1 };
    for (const b of boxes) { bounds.y1 = Math.max(bounds.y1, b.y1); bounds.z1 = Math.max(bounds.z1, b.z1); }
    return { boxes, cabinets, bounds };
  };

  function buildCabinet(g, ox, oy, Dt, key, cabId, boxes, o) {
    // x, y in the cabinet's elevation coords; d measured back from the face of the frame/box.
    const B = (x0, x1, y0, y1, d0, d1, mat) => {
      if (x1 - x0 <= 1e-6 || y1 - y0 <= 1e-6 || d1 - d0 <= 1e-6) return;
      boxes.push({ x0: ox + x0, x1: ox + x1, y0: oy + y0, y1: oy + y1, z0: Dt - d1, z1: Dt - d0, mat, cab: key, cabId });
    };
    const { W, H, t, o: ov, Wbox } = g;
    const xb = g.ffFront;
    const xl = ov, xr = ov + Wbox; // outside of the box
    const nd = g.toeStyle === 'notched' && g.notchDepth > 0 ? g.notchDepth : 0;

    // sides
    for (const [a, b] of [[xl, xl + t], [xr - t, xr]]) {
      if (nd) {
        B(a, b, g.toeH, H, xb, xb + g.sideDepth, 'carcass');
        B(a, b, 0, g.toeH, xb + nd, xb + g.sideDepth, 'carcass');
      } else B(a, b, g.boxBase, H, xb, xb + g.sideDepth, 'carcass');
    }
    // bottom / top
    B(xl + t, xr - t, g.bottomBot, g.bottomBot + t, xb, xb + g.panelDepth, 'carcass');
    if (g.topStyle === 'full') B(xl + t, xr - t, H - t, H, xb, xb + g.panelDepth, 'carcass');
    else if (g.topStyle === 'stretchers') {
      B(xl + t, xr - t, H - t, H, xb, xb + g.stretcherW, 'carcass');
      B(xl + t, xr - t, H - t, H, xb + g.panelDepth - g.stretcherW, xb + g.panelDepth, 'carcass');
    }
    // back
    if (g.backStyle === 'applied') B(xl, xr, g.boxBase, H, xb + g.sideDepth, xb + g.sideDepth + g.tb, 'back');
    else if (g.backStyle === 'inset') B(xl + t / 2, xr - t / 2, g.bottomBot, H, xb + g.Dbox - g.tb, xb + g.Dbox, 'back');
    // toe kick
    if (nd) B(xl + t, xr - t, 0, g.bottomBot, xb + nd, xb + nd + t, 'kick');
    else if (g.toeStyle === 'platform') B(xl, xr, 0, g.toeH, xb + Math.max(0, g.toeSet - g.ffFront), xb + g.Dbox, 'kick');
    // shelves
    if (g.shelves > 0) {
      const lo = g.bottomBot + t, hi = H - (g.topStyle === 'none' ? 0 : t);
      const step = (hi - lo) / (g.shelves + 1);
      for (let i = 1; i <= g.shelves; i++) {
        const y = lo + step * i - t / 2;
        B(xl + t + 0.03, xr - t - 0.03, y, y + t, xb + g.panelDepth - g.shelfD, xb + g.panelDepth, 'shelf');
      }
    }
    // face frame
    if (g.isFF && g.ff) {
      const f = g.ff, T = g.fft;
      B(0, f.stile, g.toeH, H, 0, T, 'frame');
      B(W - f.stile, W, g.toeH, H, 0, T, 'frame');
      B(f.stile, W - f.stile, H - f.topRail, H, 0, T, 'frame');
      B(f.stile, W - f.stile, g.toeH, g.toeH + f.bottomRail, 0, T, 'frame');
      for (const m of g.midRails) B(f.stile, W - f.stile, m.y, m.y + m.h, 0, T, 'frame');
      for (const c of g.centerStiles) B(c.x, c.x + c.w, c.y, c.y + c.h, 0, T, 'frame');
    }
    // fronts
    if (!o.showFronts) return;
    const FT = g.frontT;
    const d0 = g.frontInset ? 0 : -FT; // front face
    for (const fr of g.fronts) {
      const sh = g.shaker;
      const x0 = fr.x, x1 = fr.x + fr.w, y0 = fr.y, y1 = fr.y + fr.h;
      if (fr.style === 'shaker' && fr.w > 2 * sh.stile && fr.h > 2 * sh.rail) {
        B(x0, x0 + sh.stile, y0, y1, d0, d0 + FT, 'front');
        B(x1 - sh.stile, x1, y0, y1, d0, d0 + FT, 'front');
        B(x0 + sh.stile, x1 - sh.stile, y0, y0 + sh.rail, d0, d0 + FT, 'front');
        B(x0 + sh.stile, x1 - sh.stile, y1 - sh.rail, y1, d0, d0 + FT, 'front');
        B(x0 + sh.stile, x1 - sh.stile, y0 + sh.rail, y1 - sh.rail, d0 + FT * 0.55, d0 + FT * 0.8, 'front');
      } else B(x0, x1, y0, y1, d0, d0 + FT, 'front');
      // pulls stick out 1" from the face
      if (fr.kind === 'drawer') {
        const len = Math.min(6, fr.w * 0.35), cy = (y0 + y1) / 2;
        B((x0 + x1) / 2 - len / 2, (x0 + x1) / 2 + len / 2, cy - 0.2, cy + 0.2, d0 - 1, d0, 'pull');
      } else if (fr.kind === 'door') {
        const len = Math.min(4, fr.h * 0.2);
        const inset = Math.min(2, fr.w * 0.12);
        const px = fr.hand === 'R' ? x0 + inset : x1 - inset;
        const py = g.type === 'wall' ? y0 + 2 : y1 - 2 - len;
        B(px - 0.2, px + 0.2, py, py + len, d0 - 1, d0, 'pull');
      }
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
