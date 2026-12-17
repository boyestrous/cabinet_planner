// Sheet nesting (guillotine cuts, so every layout can be cut on a table saw or track saw)
// and 1-D stock-length cutting for solid lumber.
(function (root) {
  const CAB = (root.CAB = root.CAB || {});
  const EPS = 1e-6;

  const SORTS = {
    area: (a, b) => b.L * b.W - a.L * a.W,
    long: (a, b) => Math.max(b.L, b.W) - Math.max(a.L, a.W) || b.L * b.W - a.L * a.W,
    short: (a, b) => Math.min(b.L, b.W) - Math.min(a.L, a.W) || b.L * b.W - a.L * a.W,
    length: (a, b) => b.L - a.L || b.W - a.W,
    width: (a, b) => b.W - a.W || b.L - a.L,
  };
  const FITS = {
    area: (r, pw, ph) => r.w * r.h - pw * ph,
    shortSide: (r, pw, ph) => Math.min(r.w - pw, r.h - ph),
    longSide: (r, pw, ph) => Math.max(r.w - pw, r.h - ph),
  };
  // true = split so the leftover strip above the part spans the full free-rect width
  const SPLITS = {
    shorterLeftover: (r, pw, ph) => r.w - pw <= r.h - ph,
    longerLeftover: (r, pw, ph) => r.w - pw > r.h - ph,
    minArea: (r, pw, ph) => pw * (r.h - ph) > (r.w - pw) * ph,
    maxArea: (r, pw, ph) => pw * (r.h - ph) <= (r.w - pw) * ph,
    rip: () => true, // full-length strips first
    crosscut: () => false,
  };

  // pieces: [{L, W, canRotate, ...}] with L along the sheet length (x) and W across (y).
  function runOnce(pieces, sheet, kerf, trim, fit, split) {
    const sheets = [];
    const newSheet = () => {
      const s = { free: [{ x: trim, y: trim, w: sheet.L - 2 * trim, h: sheet.W - 2 * trim }], placements: [], used: 0 };
      sheets.push(s);
      return s;
    };
    for (const p of pieces) {
      let best = null;
      const tryIn = (s) => {
        for (let i = 0; i < s.free.length; i++) {
          const r = s.free[i];
          const orients = p.canRotate ? [false, true] : [false];
          for (const rot of orients) {
            const pw = rot ? p.W : p.L;
            const ph = rot ? p.L : p.W;
            if (pw <= r.w + EPS && ph <= r.h + EPS) {
              const score = FITS[fit](r, pw, ph);
              if (!best || score < best.score - EPS) best = { s, i, r, pw, ph, rot, score };
            }
          }
        }
      };
      for (const s of sheets) tryIn(s);
      if (!best) tryIn(newSheet());
      if (!best) return null; // shouldn't happen: oversize pieces are filtered out first
      const { s, i, r, pw, ph, rot } = best;
      s.free.splice(i, 1);
      s.placements.push({ x: r.x, y: r.y, l: pw, w: ph, rot, piece: p });
      s.used += pw * ph;
      const rw = r.w - pw - kerf;
      const rh = r.h - ph - kerf;
      if (SPLITS[split](r, pw, ph)) {
        if (rh > EPS) s.free.push({ x: r.x, y: r.y + ph + kerf, w: r.w, h: rh });
        if (rw > EPS) s.free.push({ x: r.x + pw + kerf, y: r.y, w: rw, h: ph });
      } else {
        if (rw > EPS) s.free.push({ x: r.x + pw + kerf, y: r.y, w: rw, h: r.h });
        if (rh > EPS) s.free.push({ x: r.x, y: r.y + ph + kerf, w: pw, h: rh });
      }
    }
    return sheets;
  }

  CAB.packSheets = function (pieces, sheet, opts) {
    const kerf = opts.kerf || 0;
    const trim = opts.trim || 0;
    const uw = sheet.L - 2 * trim, uh = sheet.W - 2 * trim;
    const fits = (p) => (p.L <= uw + EPS && p.W <= uh + EPS) || (p.canRotate && p.W <= uw + EPS && p.L <= uh + EPS);
    const ok = pieces.filter(fits);
    const oversize = pieces.filter((p) => !fits(p));
    let best = null;
    for (const sortKey of Object.keys(SORTS)) {
      const sorted = ok.slice().sort(SORTS[sortKey]);
      for (const fit of Object.keys(FITS)) {
        for (const split of Object.keys(SPLITS)) {
          const sheets = runOnce(sorted, sheet, kerf, trim, fit, split);
          if (!sheets) continue;
          const last = sheets.length ? sheets[sheets.length - 1].used : 0;
          if (!best || sheets.length < best.sheets.length || (sheets.length === best.sheets.length && last < best.last - EPS))
            best = { sheets, last };
        }
      }
    }
    const sheets = best ? best.sheets : [];
    // Fullest sheets first.
    sheets.sort((a, b) => b.used - a.used);
    return {
      sheets: sheets.map((s) => ({ placements: s.placements, used: s.used, util: s.used / (sheet.L * sheet.W) })),
      oversize,
    };
  };

  // items: [{len, ...}] -> bars of stockLen
  CAB.packLinear = function (items, stockLen, kerf) {
    const ok = items.filter((i) => i.len <= stockLen + EPS).sort((a, b) => b.len - a.len);
    const oversize = items.filter((i) => i.len > stockLen + EPS);
    const bars = [];
    for (const it of ok) {
      let best = null;
      for (const b of bars) {
        if (b.rem >= it.len - EPS && (!best || b.rem < best.rem)) best = b;
      }
      if (!best) { best = { cuts: [], rem: stockLen, pos: 0 }; bars.push(best); }
      best.cuts.push({ ...it, offset: best.pos });
      best.pos += it.len + kerf;
      best.rem = stockLen - best.pos;
    }
    return { bars: bars.map((b) => ({ cuts: b.cuts, used: b.cuts.reduce((a, c) => a + c.len, 0) })), oversize };
  };

  // Full material plan for a computed project.
  CAB.planMaterials = function (project, parts) {
    const S = project.settings;
    const mats = {};
    for (const m of project.materials) mats[m.id] = m;
    const byMat = new Map();
    for (const p of parts) {
      if (!byMat.has(p.materialId)) byMat.set(p.materialId, []);
      byMat.get(p.materialId).push(p);
    }
    const sheets = [], lumber = [];
    let cost = 0;
    for (const [mid, list] of byMat) {
      const mat = mats[mid];
      if (!mat) continue;
      if (mat.kind === 'sheet') {
        const pieces = [];
        for (const p of list) {
          for (let i = 0; i < p.qty; i++)
            pieces.push({ L: p.L, W: p.W, name: p.name, cabinet: p.cabinet, canRotate: S.allowRotate || !mat.grain });
        }
        const res = CAB.packSheets(pieces, { L: mat.length, W: mat.width }, { kerf: S.kerf, trim: S.trim });
        const area = pieces.reduce((a, p) => a + p.L * p.W, 0);
        const c = res.sheets.length * (+mat.price || 0);
        cost += c;
        sheets.push({ mat, ...res, count: res.sheets.length, area, cost: c });
      } else {
        const groups = new Map();
        for (const p of list) {
          const k = Math.round(p.W * 64);
          if (!groups.has(k)) groups.set(k, { width: p.W, items: [] });
          for (let i = 0; i < p.qty; i++) groups.get(k).items.push({ len: p.L, name: p.name, cabinet: p.cabinet });
        }
        const gs = [];
        let boards = 0, volume = 0;
        for (const g of [...groups.values()].sort((a, b) => b.width - a.width)) {
          const res = CAB.packLinear(g.items, mat.length, S.kerf);
          const perBoard = Math.max(1, Math.floor((mat.width + S.kerf + EPS) / (g.width + S.kerf)));
          const tooWide = g.width > mat.width + EPS;
          const nb = Math.ceil(res.bars.length / perBoard);
          const total = g.items.reduce((a, i) => a + i.len, 0);
          volume += total * g.width * mat.thickness;
          boards += nb;
          gs.push({ width: g.width, ...res, perBoard, boards: nb, total, tooWide });
        }
        // Board feet are priced at nominal thickness (S4S 3/4" = 4/4).
        const nominal = Math.ceil((mat.thickness + 0.2) * 4) / 4;
        const bfBoards = (boards * mat.length * mat.width * nominal) / 144;
        const bfNeeded = ((volume / mat.thickness) * nominal * (1 + (+S.lumberWaste || 0))) / 144;
        const bf = Math.max(bfBoards, bfNeeded);
        const c = bf * (+mat.price || 0);
        cost += c;
        lumber.push({ mat, groups: gs, boards, bf, cost: c });
      }
    }
    return { sheets, lumber, cost };
  };
})(typeof window !== 'undefined' ? window : globalThis);
