// Cabinet geometry -> parts, fronts, drawer boxes, hardware.
//
// Conventions (all inches):
//  * Width/Height/Depth are overall. Height includes the toe kick, excludes the countertop.
//  * Face frame cabinets: depth includes the face frame unless depthIncludesFF is off.
//    Frameless cabinets: depth is the box only (doors are extra).
//  * Toe kick setback is measured from the front face of the face frame (or box, if frameless).
//  * Sheet parts: L runs with the grain, W across it.
//  * Elevation coordinates: x from the left edge, y up from the floor.
(function (root) {
  const CAB = (root.CAB = root.CAB || {});
  const EPS = 1e-6;
  const floorTo = (x, step) => Math.floor(x / step + EPS) * step;

  function hingesFor(h) {
    if (h <= 40) return 2;
    if (h <= 60) return 3;
    if (h <= 80) return 4;
    return 5;
  }

  function materialIndex(project) {
    const m = {};
    for (const mat of project.materials) m[mat.id] = mat;
    return m;
  }

  // Split `total` among sections; sections with no height share what is left.
  function resolveHeights(sections, total, fmt, warn, what) {
    const hs = sections.map((s) => (s.height > 0 ? s.height : 0));
    const autos = [];
    sections.forEach((s, i) => { if (!(s.height > 0)) autos.push(i); });
    const fixed = hs.reduce((a, b) => a + b, 0);
    if (!autos.length) {
      const diff = total - fixed;
      if (Math.abs(diff) > 1 / 64)
        warn(`${what} heights add up to ${fmt(fixed)} but ${fmt(total)} is available; the last section was adjusted to fit. Leave a height blank to make it automatic.`);
      hs[hs.length - 1] += diff;
    } else {
      const each = (total - fixed) / autos.length;
      autos.forEach((i) => (hs[i] = each));
    }
    hs.forEach((h, i) => {
      if (h <= 0) warn(`Section ${i + 1} has no room (${fmt(h)}). Reduce the other section heights.`);
    });
    return hs;
  }

  CAB.computeCabinet = function (cab, project, fmt) {
    fmt = fmt || ((x) => String(Math.round(x * 1000) / 1000));
    const S = project.settings;
    const mats = materialIndex(project);
    const M = (role) => mats[project.assign[role]] || null;
    const warnings = [];
    const warn = (msg) => warnings.push(msg);
    const parts = [];
    const hw = { hinges: 0, pins: 0, pulls: 0, slides: {} };
    let banding = 0;

    function add(name, role, qty, L, W, notes, band) {
      if (!(qty > 0)) return;
      const mat = M(role);
      if (!mat) { warn(`No material assigned for "${role}" (${name}).`); return; }
      if (!(L > EPS) || !(W > EPS)) {
        warn(`${name} works out to ${fmt(L)} × ${fmt(W)}; check the dimensions.`);
        return;
      }
      parts.push({
        name, role, qty, L, W,
        materialId: mat.id, T: mat.thickness, kind: mat.kind,
        notes: (notes || []).filter(Boolean),
      });
      if (band) banding += band * qty;
    }

    const W = +cab.width, H = +cab.height, D = +cab.depth;
    if (!(W > 0 && H > 0 && D > 0)) {
      warn('Width, height and depth must all be greater than zero.');
      return { parts, warnings, hardware: hw, banding, sections: [], geom: null };
    }

    const carcass = M('carcass');
    const t = carcass ? carcass.thickness : 0.75;
    const carcassBand = carcass && carcass.band;
    const isFF = cab.construction === 'faceframe';
    const ff = cab.faceFrame;
    const ffMat = M('faceFrame');
    const fft = isFF ? (ffMat ? ffMat.thickness : 0.75) : 0;
    const backStyle = cab.back.style;
    const backMat = M('back');
    const tb = backStyle === 'none' ? 0 : backMat ? backMat.thickness : 0.25;

    const toeStyle = cab.toeKick.style;
    const toeH = toeStyle === 'none' ? 0 : +cab.toeKick.height;
    const toeSet = toeStyle === 'none' ? 0 : +cab.toeKick.depth;
    if (toeH >= H) warn('Toe kick is taller than the cabinet.');

    const o = isFF ? +ff.overhang || 0 : 0; // face frame overhang past each side
    const Wbox = W - 2 * o;
    const Dbox = isFF && cab.depthIncludesFF ? D - fft : D;
    const ffFront = isFF ? fft : 0; // face frame sits in front of the box
    const j = cab.joinery.style === 'dado' ? +cab.joinery.dadoDepth : 0;
    if (j >= t) warn('Dado depth must be less than the carcass thickness.');
    const boxBase = toeStyle === 'platform' ? toeH : 0; // elevation of the box bottom edge
    const Hb = H - boxBase; // side panel height
    const Wi = Wbox - 2 * t; // interior width
    const Wp = Wi + 2 * j; // width of panels fitted between the sides
    const zoneBottom = toeH; // where face frame / fronts start

    // Underside of the bottom panel. With a face frame the top of the bottom panel
    // is set flush with the top of the bottom rail.
    let bottomBot = zoneBottom;
    if (isFF) {
      bottomBot = zoneBottom + ff.bottomRail - t;
      if (bottomBot < zoneBottom - EPS) {
        warn(`Bottom rail (${fmt(ff.bottomRail)}) is narrower than the bottom panel (${fmt(t)}); the panel will sit ${fmt(t - ff.bottomRail)} above the rail.`);
        bottomBot = zoneBottom;
      }
    }
    if (toeStyle === 'platform') bottomBot = Math.max(bottomBot, boxBase);

    const bd = backStyle === 'none' ? 0 : tb; // depth taken by the back
    const sideDepth = backStyle === 'applied' ? Dbox - tb : Dbox;
    const panelDepth = Dbox - bd; // bottom / top / interior depth
    const r = Math.min(+cab.back.rabbetDepth || 0, t);
    const notchDepth = toeStyle === 'notched' ? toeSet - ffFront : 0;
    if (toeStyle === 'notched' && notchDepth <= 0)
      warn(`Toe kick setback (${fmt(toeSet)}) must be deeper than the face frame thickness (${fmt(fft)}).`);

    // ---------------------------------------------------------------- carcass
    {
      const notes = [];
      if (toeStyle === 'notched' && notchDepth > 0) notes.push(`Notch ${fmt(notchDepth)} deep × ${fmt(toeH)} high at front bottom`);
      if (backStyle === 'inset') notes.push(`Rabbet ${fmt(tb)} wide × ${fmt(r)} deep on back inside edge`);
      if (j > 0) {
        const fromBottom = bottomBot - boxBase;
        let d = `${fmt(j)} deep dado for bottom, ${fmt(fromBottom)} up from bottom edge`;
        if (cab.top.style === 'full') d += '; dado for top at top edge';
        notes.push(d);
      }
      if (isFF && o > 0) notes.push(`Face frame overhangs ${fmt(o)}`);
      const band = !isFF && carcassBand ? Hb - (toeStyle === 'notched' ? toeH : 0) : 0;
      if (band) notes.push('Edge band front edge');
      add('Side', 'carcass', 2, Hb, sideDepth, notes, band);
    }

    {
      const band = !isFF && carcassBand ? Wp : 0;
      add('Bottom', 'carcass', 1, Wp, panelDepth, band ? ['Edge band front edge'] : [], band);
      if (cab.top.style === 'full') add('Top', 'carcass', 1, Wp, panelDepth, band ? ['Edge band front edge'] : [], band);
      else if (cab.top.style === 'stretchers') {
        const sw = +cab.top.stretcherWidth;
        if (band) {
          add('Top stretcher (front)', 'carcass', 1, Wp, sw, ['Edge band front edge'], band);
          add('Top stretcher (back)', 'carcass', 1, Wp, sw, []);
        } else add('Top stretcher', 'carcass', 2, Wp, sw, ['Front and back']);
      }
    }

    if (backStyle === 'applied') {
      add('Back', 'back', 1, Hb, Wbox, ['Nailed/screwed over the back edges']);
    } else if (backStyle === 'inset') {
      add('Back', 'back', 1, Hb - (bottomBot - boxBase), Wbox - 2 * (t - r), ['Fits the side rabbets; covers back edge of bottom' + (cab.top.style === 'full' ? ' and top' : '')]);
    }

    if (+cab.back.nailers > 0) {
      add('Hanging rail', 'carcass', +cab.back.nailers, Wi, +cab.back.nailerWidth, ['Between sides, in front of the back']);
    }

    // ---------------------------------------------------------------- toe kick
    if (toeStyle === 'notched') {
      add('Toe kick', 'toeKick', 1, Wi, bottomBot, [`Between sides, set ${fmt(notchDepth)} back from the box front; supports bottom`]);
    } else if (toeStyle === 'platform') {
      const tk = M('toeKick');
      const tkt = tk ? tk.thickness : t;
      const pDepth = Dbox - Math.max(0, toeSet - ffFront);
      if (pDepth <= 2 * tkt) warn('Toe kick setback leaves no room for the base platform.');
      const n = Math.max(2, Math.ceil(Wbox / 24) + 1);
      add('Base rail (front/back)', 'toeKick', 2, Wbox, toeH, [`Platform ${fmt(Wbox)} × ${fmt(pDepth)}`]);
      add('Base cross member', 'toeKick', n, pDepth - 2 * tkt, toeH, ['Between front and back rails']);
    }

    // ---------------------------------------------------------------- shelves
    const shelves = cab.shelves;
    let shelfW = 0, shelfD = 0;
    if (+shelves.count > 0) {
      const fixed = shelves.type === 'fixed';
      shelfW = fixed ? Wp : Wi - (+shelves.clearance || 0);
      shelfD = panelDepth - (+shelves.setback || 0);
      const band = carcassBand ? shelfW : 0;
      const notes = [fixed ? (j > 0 ? 'Fixed, in dados' : 'Fixed') : 'Adjustable'];
      if (band) notes.push('Edge band front edge');
      add('Shelf', 'carcass', +shelves.count, shelfW, shelfD, notes, band);
      if (!fixed) hw.pins += 4 * shelves.count;
      if (shelfW > 36) warn(`Shelves span ${fmt(shelfW)}; over 36" plywood shelves tend to sag. Add a divider or a stiffening edge strip.`);
    }

    // ---------------------------------------------------------------- face frame & fronts layout
    const sections = cab.sections && cab.sections.length ? cab.sections : [{ kind: 'open', height: null, count: 1 }];
    const n = sections.length;
    const openings = []; // FF openings or frameless zones
    const fronts = []; // front rectangles (elevation coords)
    const midRails = [];
    const centerStiles = [];
    const sectionInfo = [];
    const ffH = H - toeH;

    if (isFF) {
      const railLen = W - 2 * ff.stile;
      add('Face frame stile', 'faceFrame', 2, ffH, ff.stile, []);
      add('Face frame top rail', 'faceFrame', 1, railLen, ff.topRail, ['Between stiles']);
      add('Face frame bottom rail', 'faceFrame', 1, railLen, ff.bottomRail, ['Between stiles']);
      if (n > 1) add('Face frame mid rail', 'faceFrame', n - 1, railLen, ff.midRail, ['Between stiles']);
      if (ff.stile - o < t - EPS)
        warn(`Face frame stiles (${fmt(ff.stile)}) are narrower than the box side${o ? ' plus overhang' : ''}; the side will show in the opening.`);

      const openTotal = ffH - ff.topRail - ff.bottomRail - (n - 1) * ff.midRail;
      const hs = resolveHeights(sections, openTotal, fmt, warn, 'Opening');
      const ow = railLen;
      let yTop = H - ff.topRail;
      const ov = +S.overlay, gap = +S.frontGap, g = +S.insetGap;
      const inset = ff.fronts === 'inset';
      if (!inset && n > 1 && ff.midRail < 2 * ov + 1 / 32)
        warn(`Mid rails (${fmt(ff.midRail)}) are too narrow for ${fmt(ov)} overlay fronts above and below them.`);

      sections.forEach((s, i) => {
        const oh = hs[i];
        const oy = yTop - oh;
        const ox = ff.stile;
        openings.push({ x: ox, y: oy, w: ow, h: oh, kind: s.kind });
        if (i < n - 1) midRails.push({ y: oy - ff.midRail, h: ff.midRail });
        const count = s.kind === 'door' ? Math.max(1, Math.min(2, +s.count || 1)) : 1;
        const useCS = s.kind === 'door' && count === 2 && ff.centerStile;
        let subs = null;
        if (useCS) {
          const csw = +ff.centerStileWidth;
          const sw2 = (ow - csw) / 2;
          subs = [{ x: ox, w: sw2 }, { x: ox + sw2 + csw, w: sw2 }];
          centerStiles.push({ x: ox + sw2, y: oy, w: csw, h: oh });
          add('Face frame center stile', 'faceFrame', 1, oh, csw, ['Between rails']);
          if (!inset && csw < 2 * ov + 1 / 32) warn(`Center stile (${fmt(csw)}) is too narrow for two ${fmt(ov)} overlay doors.`);
        }
        const rects = [];
        if (s.kind !== 'open') {
          if (inset) {
            if (subs) subs.forEach((sb, k) => rects.push({ x: sb.x + g, y: oy + g, w: sb.w - 2 * g, h: oh - 2 * g, hand: k ? 'R' : 'L' }));
            else if (count === 2) {
              const dw = (ow - 3 * g) / 2;
              rects.push({ x: ox + g, y: oy + g, w: dw, h: oh - 2 * g, hand: 'L' });
              rects.push({ x: ox + 2 * g + dw, y: oy + g, w: dw, h: oh - 2 * g, hand: 'R' });
            } else rects.push({ x: ox + g, y: oy + g, w: ow - 2 * g, h: oh - 2 * g, hand: 'L' });
          } else {
            if (subs) subs.forEach((sb, k) => rects.push({ x: sb.x - ov, y: oy - ov, w: sb.w + 2 * ov, h: oh + 2 * ov, hand: k ? 'R' : 'L' }));
            else if (count === 2) {
              const dw = (ow + 2 * ov - gap) / 2;
              rects.push({ x: ox - ov, y: oy - ov, w: dw, h: oh + 2 * ov, hand: 'L' });
              rects.push({ x: ox - ov + dw + gap, y: oy - ov, w: dw, h: oh + 2 * ov, hand: 'R' });
            } else rects.push({ x: ox - ov, y: oy - ov, w: ow + 2 * ov, h: oh + 2 * ov, hand: 'L' });
          }
        }
        sectionInfo.push({ kind: s.kind, count, open: { w: ow, h: oh }, rects, index: i });
        yTop = oy - ff.midRail;
      });
    } else {
      const hs = resolveHeights(sections, H - toeH, fmt, warn, 'Front');
      const gap = +S.frontGap;
      let zTop = H;
      sections.forEach((s, i) => {
        const zh = hs[i];
        const zy = zTop - zh;
        openings.push({ x: 0, y: zy, w: W, h: zh, kind: s.kind });
        const count = s.kind === 'door' ? Math.max(1, Math.min(2, +s.count || 1)) : 1;
        const rects = [];
        if (s.kind !== 'open') {
          const fy = zy + gap / 2, fh = zh - gap;
          if (count === 2) {
            const dw = (W - 2 * gap) / 2;
            rects.push({ x: gap / 2, y: fy, w: dw, h: fh, hand: 'L' });
            rects.push({ x: gap / 2 + dw + gap, y: fy, w: dw, h: fh, hand: 'R' });
          } else rects.push({ x: gap / 2, y: fy, w: W - gap, h: fh, hand: 'L' });
        }
        sectionInfo.push({ kind: s.kind, count, open: { w: W, h: zh }, rects, index: i });
        zTop = zy;
      });
    }

    // ---------------------------------------------------------------- fronts
    const frontNames = { door: 'Door', drawer: 'Drawer front', false: 'False front' };
    function addFront(kind, w, h) {
      const isDoor = kind === 'door';
      let style = isDoor ? S.doorStyle : S.drawerFrontStyle;
      const name = frontNames[kind];
      const sh = S.shaker;
      if (style === 'shaker') {
        const pw = w - 2 * sh.stile + 2 * (sh.groove - sh.panelGap);
        const ph = h - 2 * sh.rail + 2 * (sh.groove - sh.panelGap);
        if (pw < 1 || ph < 1) {
          warn(`${name} ${fmt(w)} × ${fmt(h)} is too small for a shaker frame; made it a slab.`);
          style = 'slab';
        } else {
          add(`${name} stile`, 'doorFrame', 2, h, sh.stile, ['Shaker frame']);
          add(`${name} rail`, 'doorFrame', 2, w - 2 * sh.stile + 2 * sh.tenon, sh.rail, [`Includes ${fmt(sh.tenon)} stub tenons`]);
          if (isDoor) add(`${name} panel`, 'doorPanel', 1, ph, pw, []);
          else add(`${name} panel`, 'doorPanel', 1, pw, ph, []);
        }
      }
      if (style === 'slab') {
        const m = M('frontSlab');
        const band = m && m.band ? 2 * (w + h) : 0;
        const notes = band ? ['Edge band all edges'] : [];
        if (isDoor) add(name, 'frontSlab', 1, h, w, notes, band);
        else add(name, 'frontSlab', 1, w, h, notes, band);
      }
      if (isDoor) hw.hinges += hingesFor(h);
      if (kind !== 'false') hw.pulls += 1;
      return style;
    }

    for (const sec of sectionInfo) {
      sec.fronts = [];
      for (const rc of sec.rects) {
        if (rc.w <= 0 || rc.h <= 0) {
          warn(`Section ${sec.index + 1}: front works out to ${fmt(rc.w)} × ${fmt(rc.h)}.`);
          continue;
        }
        rc.kind = sec.kind;
        rc.style = addFront(sec.kind, rc.w, rc.h);
        fronts.push(rc);
        sec.fronts.push({ w: rc.w, h: rc.h });
      }
    }

    // ---------------------------------------------------------------- drawer boxes
    const DS = S.drawer;
    const db = M('drawerBox');
    const dbot = M('drawerBottom');
    const dt = db ? db.thickness : 0.5;
    const bg = +DS.bottomGroove || 0;
    for (const sec of sectionInfo) {
      if (sec.kind !== 'drawer') continue;
      let openW, boxH;
      if (isFF) {
        openW = Math.min(sec.open.w, Wi);
        boxH = sec.open.h - DS.heightClearance;
      } else {
        openW = Wi;
        boxH = sec.open.h - S.frontGap - DS.heightClearance;
        if (sec.index === 0 && cab.top.style !== 'none') boxH -= t;
        if (sec.index === n - 1) boxH -= t;
      }
      boxH = floorTo(boxH, 1 / 8);
      const boxW = openW - DS.slideClearance;
      let depth = +DS.fixedDepth > 0 ? +DS.fixedDepth : 0;
      if (!depth) {
        const avail = panelDepth - DS.rearClearance;
        const fits = (DS.slideLengths || []).filter((l) => l <= avail + EPS);
        depth = fits.length ? Math.max(...fits) : 0;
        if (!depth) { warn(`No drawer slide length fits the ${fmt(panelDepth)} interior depth.`); continue; }
      } else if (depth > panelDepth + EPS) warn(`Drawer depth ${fmt(depth)} is deeper than the ${fmt(panelDepth)} interior.`);
      if (boxH < 1.5 || boxW < 3) {
        warn(`Section ${sec.index + 1}: drawer box would be ${fmt(boxW)} × ${fmt(boxH)}; too small.`);
        continue;
      }
      const label = `Box ${fmt(boxW)} W × ${fmt(boxH)} H × ${fmt(depth)} D`;
      const notes = [label];
      if (isFF) {
        const spacer = (Wi - sec.open.w) / 2;
        if (spacer > 1 / 32) notes.push(`Needs ${fmt(spacer)} slide spacers each side`);
      }
      add('Drawer side', 'drawerBox', 2, depth, boxH, notes.concat(bg ? [`Groove ${fmt(bg)} deep for bottom`] : []));
      add('Drawer front/back', 'drawerBox', 2, boxW - 2 * dt, boxH, [label, 'Between sides']);
      if (dbot) add('Drawer bottom', 'drawerBottom', 1, boxW - 2 * dt + 2 * bg, depth - 2 * dt + 2 * bg, [label]);
      hw.slides[depth] = (hw.slides[depth] || 0) + 1;
      sec.box = { w: boxW, h: boxH, d: depth };
    }

    const frontMat = S.doorStyle === 'shaker' ? M('doorFrame') : M('frontSlab');
    const geom = {
      type: cab.type, W, H, D, isFF, o, Wbox, Dbox, Hb, t, tb, fft, ffFront,
      toeStyle, toeH, toeSet, notchDepth, boxBase, bottomBot,
      backStyle, sideDepth, panelDepth,
      topStyle: cab.top.style, stretcherW: +cab.top.stretcherWidth,
      ff: isFF ? { ...ff, H: ffH } : null,
      openings, fronts, midRails, centerStiles,
      frontInset: isFF && ff.fronts === 'inset',
      frontT: frontMat ? frontMat.thickness : 0.75,
      shelves: +shelves.count || 0, shelfD,
      shaker: S.shaker,
    };

    return { parts, warnings, hardware: hw, banding, sections: sectionInfo, geom, interior: { w: Wi, d: panelDepth } };
  };

  CAB.computeProject = function (project, fmt) {
    const out = { cabinets: [], parts: [], warnings: [], hardware: { hinges: 0, pins: 0, pulls: 0, slides: {} }, banding: 0 };
    for (const cab of project.cabinets) {
      const r = CAB.computeCabinet(cab, project, fmt);
      const q = Math.max(1, Math.round(+cab.qty || 1));
      out.cabinets.push({ cab, r });
      for (const p of r.parts) out.parts.push({ ...p, qty: p.qty * q, cabinet: cab.name, cabinetId: cab.id });
      for (const w of r.warnings) out.warnings.push({ cabinet: cab.name, cabinetId: cab.id, msg: w });
      out.hardware.hinges += r.hardware.hinges * q;
      out.hardware.pins += r.hardware.pins * q;
      out.hardware.pulls += r.hardware.pulls * q;
      for (const [k, v] of Object.entries(r.hardware.slides)) out.hardware.slides[k] = (out.hardware.slides[k] || 0) + v * q;
      out.banding += r.banding * q;
    }
    return out;
  };

  // Merge identical parts (same material, name, size, notes) across cabinets.
  CAB.consolidate = function (parts, group) {
    const key = (x) => Math.round(x * 64);
    if (!group) return parts.map((p) => ({ ...p, cabinets: [`${p.cabinet}`] }));
    const map = new Map();
    for (const p of parts) {
      const k = [p.materialId, p.name, key(p.L), key(p.W), p.notes.join('|')].join('~');
      let m = map.get(k);
      if (!m) { m = { ...p, qty: 0, cabinetQty: {} }; map.set(k, m); }
      m.qty += p.qty;
      m.cabinetQty[p.cabinet] = (m.cabinetQty[p.cabinet] || 0) + p.qty;
    }
    return [...map.values()].map((m) => ({
      ...m,
      cabinets: Object.entries(m.cabinetQty).map(([c, q]) => (q > 1 ? `${c}×${q}` : c)),
    }));
  };
})(typeof window !== 'undefined' ? window : globalThis);
