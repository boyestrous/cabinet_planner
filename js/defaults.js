// Default materials, settings, cabinet presets and the example project.
(function (root) {
  const CAB = (root.CAB = root.CAB || {});

  CAB.uid = () => Math.random().toString(36).slice(2, 10);

  // kind: 'sheet' (price per sheet) or 'lumber' (price per board foot).
  // Sheets: length is the grain direction. Lumber: length/width are the stock board size.
  CAB.defaultMaterials = () => [
    { id: 'ply34', name: '3/4" Birch Plywood', kind: 'sheet', thickness: 23 / 32, length: 96, width: 48, grain: true, band: true, price: 95 },
    { id: 'ply14', name: '1/4" Birch Plywood', kind: 'sheet', thickness: 7 / 32, length: 96, width: 48, grain: true, band: false, price: 45 },
    { id: 'bb12', name: '1/2" Baltic Birch (12mm)', kind: 'sheet', thickness: 12 / 25.4, length: 60, width: 60, grain: true, band: false, price: 70 },
    { id: 'mdf34', name: '3/4" MDF', kind: 'sheet', thickness: 0.75, length: 97, width: 49, grain: false, band: false, price: 50 },
    { id: 'poplar', name: '4/4 Poplar S4S', kind: 'lumber', thickness: 0.75, length: 96, width: 5.5, grain: true, band: false, price: 4.5 },
    { id: 'maple', name: '4/4 Hard Maple S4S', kind: 'lumber', thickness: 0.75, length: 96, width: 5.5, grain: true, band: false, price: 7.5 },
  ];

  CAB.roles = [
    ['carcass', 'Carcass (sides, bottom, top, shelves)'],
    ['back', 'Back panel'],
    ['toeKick', 'Toe kick / base platform'],
    ['faceFrame', 'Face frame'],
    ['frontSlab', 'Slab doors & drawer fronts'],
    ['doorFrame', 'Shaker stiles & rails'],
    ['doorPanel', 'Shaker panels'],
    ['drawerBox', 'Drawer box sides, fronts & backs'],
    ['drawerBottom', 'Drawer bottoms'],
  ];

  CAB.defaultAssign = () => ({
    carcass: 'ply34',
    back: 'ply14',
    toeKick: 'ply34',
    faceFrame: 'poplar',
    frontSlab: 'ply34',
    doorFrame: 'poplar',
    doorPanel: 'ply14',
    drawerBox: 'bb12',
    drawerBottom: 'ply14',
  });

  CAB.defaultSettings = () => ({
    defaultConstruction: 'faceframe',
    // fronts
    frontGap: 0.125, // gap between adjacent fronts (frameless reveal / pair gap)
    overlay: 0.5, // face frame overlay per edge
    insetGap: 3 / 32, // inset door reveal per edge
    doorStyle: 'shaker', // 'slab' | 'shaker'
    drawerFrontStyle: 'slab',
    shaker: { stile: 2.25, rail: 2.25, tenon: 0.375, groove: 0.375, panelGap: 1 / 16 },
    // drawers
    drawer: {
      slideClearance: 1, // total width deduction (side-mount 1", undermount ~13/32")
      heightClearance: 1, // opening height minus box height
      bottomGroove: 0.25,
      rearClearance: 1,
      fixedDepth: null, // null = pick the longest slide that fits
      slideLengths: [10, 12, 14, 15, 16, 18, 20, 21, 22, 24],
    },
    // cutting
    kerf: 0.125,
    trim: 0, // edge trim on each side of a sheet
    allowRotate: false, // rotate grained parts on sheets
    lumberWaste: 0.15,
    bandWaste: 0.1,
    // 3D view
    view: { wallBottom: 54, countertop: true, showFronts: true, finish: '#d9b88a', counterColor: '#cfcac3' },
  });

  CAB.blankCabinet = () => ({
    id: CAB.uid(),
    name: 'C1',
    qty: 1,
    type: 'base',
    construction: 'faceframe',
    width: 24,
    height: 34.5,
    depth: 24,
    depthIncludesFF: true,
    toeKick: { style: 'notched', height: 4, depth: 3 },
    back: { style: 'inset', rabbetDepth: 0.375, nailers: 0, nailerWidth: 3.5 },
    top: { style: 'stretchers', stretcherWidth: 4 },
    joinery: { style: 'butt', dadoDepth: 0.25 },
    shelves: { count: 1, type: 'adjustable', setback: 0.25, clearance: 1 / 16 },
    faceFrame: {
      stile: 1.5, topRail: 1.5, bottomRail: 1.5, midRail: 1.5,
      centerStile: false, centerStileWidth: 1.5, overhang: 0, fronts: 'overlay',
    },
    sections: [{ kind: 'door', height: null, count: 1 }],
  });

  CAB.presets = [
    { key: 'base', label: 'Base', desc: 'Drawer over doors' },
    { key: 'drawers', label: 'Drawer base', desc: '3 drawers' },
    { key: 'sink', label: 'Sink base', desc: 'False front over doors' },
    { key: 'wall', label: 'Wall', desc: 'Doors, 2 shelves' },
    { key: 'tall', label: 'Tall / pantry', desc: 'Upper & lower doors' },
    { key: 'box', label: 'Open box', desc: 'No fronts' },
  ];

  CAB.makeCabinet = function (key, construction) {
    const c = CAB.blankCabinet();
    const ff = construction === 'faceframe';
    c.construction = construction;
    const drw = ff ? 5 : 6; // FF: opening height. Frameless: front zone height.
    switch (key) {
      case 'base':
        c.width = 24; c.depth = ff ? 24 : 23.25;
        c.sections = [
          { kind: 'drawer', height: drw, count: 1 },
          { kind: 'door', height: null, count: 2 },
        ];
        break;
      case 'drawers':
        c.width = 18; c.depth = ff ? 24 : 23.25; c.shelves.count = 0;
        c.sections = [
          { kind: 'drawer', height: drw, count: 1 },
          { kind: 'drawer', height: null, count: 1 },
          { kind: 'drawer', height: null, count: 1 },
        ];
        break;
      case 'sink':
        c.width = 36; c.depth = ff ? 24 : 23.25; c.shelves.count = 0;
        c.sections = [
          { kind: 'false', height: drw, count: 1 },
          { kind: 'door', height: null, count: 2 },
        ];
        break;
      case 'wall':
        c.type = 'wall'; c.width = 30; c.height = 30; c.depth = 12;
        c.toeKick.style = 'none'; c.top.style = 'full'; c.shelves.count = 2;
        c.back.nailers = 0;
        c.sections = [{ kind: 'door', height: null, count: 2 }];
        break;
      case 'tall':
        c.type = 'tall'; c.width = 24; c.height = 84; c.depth = ff ? 24 : 23.25;
        c.top.style = 'full'; c.shelves.count = 4;
        c.sections = [
          { kind: 'door', height: null, count: 2 },
          { kind: 'door', height: null, count: 2 },
        ];
        break;
      default: // open box
        c.sections = [{ kind: 'open', height: null, count: 1 }];
    }
    return c;
  };

  CAB.nextName = function (cabinets, type) {
    const prefix = type === 'wall' ? 'W' : type === 'tall' ? 'T' : 'B';
    let n = 1;
    const names = new Set(cabinets.map((c) => c.name));
    while (names.has(prefix + n)) n++;
    return prefix + n;
  };

  CAB.newProject = function (withExample) {
    const p = {
      version: 1,
      name: withExample ? 'Example kitchen' : 'New project',
      units: 'in',
      precision: 32,
      settings: CAB.defaultSettings(),
      materials: CAB.defaultMaterials(),
      assign: CAB.defaultAssign(),
      cabinets: [],
    };
    if (withExample) {
      const add = (key, patch) => {
        const c = CAB.makeCabinet(key, 'faceframe');
        Object.assign(c, patch);
        c.name = CAB.nextName(p.cabinets, c.type);
        p.cabinets.push(c);
      };
      add('sink', {});
      add('base', {});
      add('drawers', {});
      add('wall', {});
      add('wall', { width: 15, sections: [{ kind: 'door', height: null, count: 1 }] });
    }
    return p;
  };

  // Fill in any missing fields (older saves / imports) from defaults.
  function merge(def, val) {
    if (val === undefined) return def;
    if (def && typeof def === 'object' && !Array.isArray(def) && val && typeof val === 'object' && !Array.isArray(val)) {
      const out = { ...val };
      for (const k of Object.keys(def)) out[k] = merge(def[k], val[k]);
      return out;
    }
    return val;
  }

  CAB.normalizeProject = function (p) {
    const d = CAB.newProject(false);
    const out = merge(d, p || {});
    out.settings = merge(CAB.defaultSettings(), out.settings);
    out.assign = merge(CAB.defaultAssign(), out.assign);
    if (!Array.isArray(out.materials) || !out.materials.length) out.materials = CAB.defaultMaterials();
    out.cabinets = (out.cabinets || []).map((c) => {
      const m = merge(CAB.blankCabinet(), c);
      if (!m.id) m.id = CAB.uid();
      if (!Array.isArray(m.sections) || !m.sections.length) m.sections = [{ kind: 'open', height: null, count: 1 }];
      return m;
    });
    return out;
  };
})(typeof window !== 'undefined' ? window : globalThis);
