// UI: state, forms, tabs.
(function () {
  const CAB = window.CAB;
  const STORE = 'cabinet-planner.project.v1';
  const UIKEY = 'cabinet-planner.ui.v1';

  let P = load();
  let ui = Object.assign({ tab: 'design', sel: null, group: true }, readJSON(UIKEY) || {});
  const TABS = ['design', '3d', 'cutlist', 'layout', 'settings'];
  if (TABS.includes(location.hash.slice(1))) ui.tab = location.hash.slice(1);
  window.addEventListener('hashchange', () => {
    const t = location.hash.slice(1);
    if (TABS.includes(t) && t !== ui.tab) { ui.tab = t; commit(); }
  });
  if (!P.cabinets.some((c) => c.id === ui.sel)) ui.sel = P.cabinets[0] ? P.cabinets[0].id : null;

  function readJSON(k) {
    try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; }
  }
  function load() {
    const saved = readJSON(STORE);
    return saved ? CAB.normalizeProject(saved) : CAB.newProject(true);
  }
  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify(P));
      localStorage.setItem(UIKEY, JSON.stringify(ui));
    } catch (e) { /* storage full or disabled */ }
  }

  // ------------------------------------------------------------------ helpers
  const fmt = (x) => CAB.units.format(x, P.units, P.precision);
  const fmtU = (x) => fmt(x) + (P.units === 'mm' ? ' mm' : '"');
  const unitLabel = () => (P.units === 'mm' ? 'mm' : 'in');
  const money = (x) => '$' + (Math.round(x * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const matById = (id) => P.materials.find((m) => m.id === id);
  const selected = () => P.cabinets.find((c) => c.id === ui.sel) || null;

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const k in props || {}) {
      const v = props[k];
      if (v == null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return el;
  }

  // full re-render, keeping focus on the same field
  function commit() {
    save();
    render();
  }
  // re-render only what depends on computed results (keeps the form intact)
  function commitSoft() {
    save();
    if (ui.tab === 'design') {
      const R = compute();
      replace('sidebar', sidebar(R));
      replace('preview', preview(R));
    } else if (ui.tab === '3d') {
      mount3d(compute());
    }
  }
  function replace(id, node) {
    const old = document.getElementById(id);
    if (old) old.replaceWith(node);
  }

  // ------------------------------------------------------------------ form controls
  let keySeq = 0;
  function dim(obj, key, opts = {}) {
    const k = opts.k || `f${keySeq++}`;
    const inp = h('input', {
      type: 'text', class: 'dim', 'data-k': k, inputmode: 'decimal',
      value: obj[key] == null ? '' : CAB.units.formatInput(obj[key], P.units),
      placeholder: opts.placeholder || '',
    });
    inp.addEventListener('change', () => {
      const raw = inp.value.trim();
      if (raw === '' && opts.allowEmpty) {
        obj[key] = null;
      } else {
        const v = CAB.units.parse(raw, P.units);
        if (!isFinite(v) || v < 0 || (opts.positive && v === 0)) { inp.classList.add('bad'); return; }
        obj[key] = v;
        inp.value = CAB.units.formatInput(v, P.units);
      }
      inp.classList.remove('bad');
      opts.struct ? commit() : commitSoft();
    });
    return inp;
  }
  function num(obj, key, opts = {}) {
    const k = opts.k || `f${keySeq++}`;
    const inp = h('input', { type: 'number', class: 'num', 'data-k': k, value: obj[key] ?? '', min: opts.min ?? 0, max: opts.max, step: opts.step || 1 });
    inp.addEventListener('change', () => {
      const v = parseFloat(inp.value);
      if (!isFinite(v) || v < (opts.min ?? 0)) { inp.classList.add('bad'); return; }
      inp.classList.remove('bad');
      obj[key] = opts.step && opts.step < 1 ? v : Math.round(v);
      opts.struct ? commit() : commitSoft();
    });
    return inp;
  }
  function text(obj, key, opts = {}) {
    const k = opts.k || `f${keySeq++}`;
    const inp = h('input', { type: 'text', 'data-k': k, value: obj[key] ?? '', class: opts.class });
    inp.addEventListener('change', () => { obj[key] = inp.value; opts.struct ? commit() : commitSoft(); });
    return inp;
  }
  function select(obj, key, options, opts = {}) {
    const k = opts.k || `f${keySeq++}`;
    const sel = h('select', { 'data-k': k }, options.map(([v, l]) => h('option', { value: v }, l)));
    sel.value = String(obj[key]);
    sel.addEventListener('change', () => {
      const raw = sel.value;
      obj[key] = typeof obj[key] === 'number' ? +raw : raw;
      if (opts.onChange) opts.onChange(raw);
      opts.soft ? commitSoft() : commit();
    });
    return sel;
  }
  function check(obj, key, label, opts = {}) {
    const k = opts.k || `f${keySeq++}`;
    const inp = h('input', { type: 'checkbox', 'data-k': k, checked: !!obj[key] });
    inp.addEventListener('change', () => { obj[key] = inp.checked; opts.soft ? commitSoft() : commit(); });
    return h('label', { class: 'check' }, inp, h('span', {}, label));
  }
  function field(label, control, hint) {
    return h('label', { class: 'field' }, h('span', { class: 'lbl' }, label), control, hint ? h('small', {}, hint) : null);
  }
  function card(title, ...body) {
    return h('section', { class: 'card' }, h('h3', {}, title), ...body);
  }
  function grid(...kids) { return h('div', { class: 'grid' }, ...kids); }

  // ------------------------------------------------------------------ compute
  function compute() {
    return CAB.computeProject(P, fmtU);
  }

  // ------------------------------------------------------------------ layout
  function render() {
    const ae = document.activeElement;
    const focusK = ae && ae.dataset ? ae.dataset.k : null;
    keySeq = 0;
    const R = compute();
    const app = document.getElementById('app');
    app.replaceChildren(header(), main(R));
    if (focusK) {
      const el = app.querySelector(`[data-k="${focusK}"]`);
      if (el) el.focus();
    }
    if (ui.tab === '3d') mount3d(R);
  }

  function header() {
    const tabs = [['design', 'Cabinets'], ['3d', '3D view'], ['cutlist', 'Cut list'], ['layout', 'Sheet layout'], ['settings', 'Materials & settings']];
    const fileInput = h('input', { type: 'file', accept: '.json,application/json', class: 'hidden' });
    fileInput.addEventListener('change', async () => {
      const f = fileInput.files[0];
      if (!f) return;
      try {
        P = CAB.normalizeProject(JSON.parse(await f.text()));
        ui.sel = P.cabinets[0] ? P.cabinets[0].id : null;
        commit();
      } catch (e) { alert('Could not read that file: ' + e.message); }
    });
    return h('header', { class: 'top' },
      h('div', { class: 'brand' }, h('span', { class: 'logo' }, '▤'), 'Cabinet Planner'),
      h('input', { class: 'project-name', 'data-k': 'pname', value: P.name, title: 'Project name', onchange: (e) => { P.name = e.target.value; save(); } }),
      h('nav', { class: 'tabs' }, tabs.map(([k, l]) => h('button', { class: ui.tab === k ? 'tab on' : 'tab', onclick: () => { ui.tab = k; history.replaceState(null, '', '#' + k); commit(); } }, l))),
      h('div', { class: 'tools' },
        h('label', { class: 'mini' }, 'Units ', select(P, 'units', [['in', 'inches'], ['mm', 'mm']], { k: 'units' })),
        P.units === 'in' ? h('label', { class: 'mini' }, 'Round to ', select(P, 'precision', [[16, '1/16'], [32, '1/32'], [64, '1/64'], [0, 'decimal']], { k: 'prec' })) : null,
        h('button', { class: 'ghost', onclick: () => { if (confirm('Start a new, empty project? The current one will be replaced (export it first if you want to keep it).')) { P = CAB.newProject(false); ui.sel = null; commit(); } } }, 'New'),
        h('button', { class: 'ghost', onclick: () => fileInput.click() }, 'Open…'),
        h('button', { class: 'ghost', onclick: exportJSON }, 'Save file'),
        h('button', { class: 'ghost', onclick: () => window.print() }, 'Print'),
        fileInput,
      ));
  }

  function main(R) {
    if (ui.tab === 'cutlist') return h('main', { class: 'page' }, cutListPage(R));
    if (ui.tab === 'layout') return h('main', { class: 'page' }, layoutPage(R));
    if (ui.tab === 'settings') return h('main', { class: 'page' }, settingsPage());
    if (ui.tab === '3d') return h('main', { class: 'page3d' }, view3dPage(R));
    return h('main', { class: 'design' }, sidebar(R), editor(), preview(R));
  }

  // ------------------------------------------------------------------ design tab
  function sidebar(R) {
    const list = P.cabinets.map((c, i) => {
      const warn = R.warnings.some((w) => w.cabinetId === c.id);
      return h('li', { class: c.id === ui.sel ? 'cab on' : 'cab', onclick: () => { ui.sel = c.id; commit(); } },
        h('div', { class: 'cab-name' }, c.name, c.qty > 1 ? h('span', { class: 'badge' }, '×' + c.qty) : null, warn ? h('span', { class: 'warn-dot', title: 'Has warnings' }, '!') : null),
        h('div', { class: 'cab-dims' }, `${fmt(c.width)} × ${fmt(c.height)} × ${fmt(c.depth)}`),
        h('div', { class: 'cab-type' }, `${c.type} · ${c.construction === 'faceframe' ? 'face frame' : 'frameless'}`));
    });
    const addBtns = CAB.presets.map((p) => h('button', {
      class: 'preset', title: p.desc,
      onclick: () => {
        const c = CAB.makeCabinet(p.key, P.settings.defaultConstruction);
        c.name = CAB.nextName(P.cabinets, c.type);
        P.cabinets.push(c);
        ui.sel = c.id;
        commit();
      },
    }, '+ ' + p.label));
    return h('aside', { id: 'sidebar', class: 'sidebar' },
      h('h2', {}, 'Cabinets'),
      P.cabinets.length ? h('ul', { class: 'cab-list' }, list) : h('p', { class: 'muted' }, 'No cabinets yet. Add one below.'),
      h('h4', {}, 'Add cabinet'),
      h('div', { class: 'presets' }, addBtns),
      h('p', { class: 'muted small' }, `New cabinets use ${P.settings.defaultConstruction === 'faceframe' ? 'face frame' : 'frameless'} construction (change in Materials & settings).`));
  }

  function editor() {
    const c = selected();
    if (!c) return h('section', { class: 'editor empty' }, h('p', {}, 'Add or select a cabinet to edit it.'));
    const isFF = c.construction === 'faceframe';
    const k = (s) => `${c.id}.${s}`;
    const idx = P.cabinets.indexOf(c);
    const move = (d) => { const j = idx + d; if (j < 0 || j >= P.cabinets.length) return; P.cabinets.splice(idx, 1); P.cabinets.splice(j, 0, c); commit(); };

    const actions = h('div', { class: 'actions' },
      h('button', { class: 'ghost', title: 'Move up', onclick: () => move(-1) }, '↑'),
      h('button', { class: 'ghost', title: 'Move down', onclick: () => move(1) }, '↓'),
      h('button', { class: 'ghost', onclick: () => {
        const copy = JSON.parse(JSON.stringify(c));
        copy.id = CAB.uid();
        copy.name = CAB.nextName(P.cabinets, c.type);
        P.cabinets.splice(idx + 1, 0, copy);
        ui.sel = copy.id;
        commit();
      } }, 'Duplicate'),
      h('button', { class: 'ghost danger', onclick: () => {
        if (!confirm(`Delete ${c.name}?`)) return;
        P.cabinets.splice(idx, 1);
        ui.sel = P.cabinets[Math.min(idx, P.cabinets.length - 1)]?.id || null;
        commit();
      } }, 'Delete'));

    const basics = card('Cabinet',
      grid(
        field('Name', text(c, 'name', { k: k('name'), struct: true })),
        field('Quantity', num(c, 'qty', { min: 1, k: k('qty') })),
        field('Type', select(c, 'type', [['base', 'Base'], ['wall', 'Wall / upper'], ['tall', 'Tall']], { k: k('type'), soft: true })),
        field('Construction', select(c, 'construction', [['faceframe', 'Face frame'], ['frameless', 'Frameless (European)']], { k: k('cons') })),
        field(`Width (${unitLabel()})`, dim(c, 'width', { k: k('w'), positive: true })),
        field(`Height (${unitLabel()})`, dim(c, 'height', { k: k('h'), positive: true }), 'Floor to top of box; no countertop'),
        field(`Depth (${unitLabel()})`, dim(c, 'depth', { k: k('d'), positive: true }), isFF ? null : 'Box only; doors add their thickness'),
      ),
      isFF ? check(c, 'depthIncludesFF', 'Depth includes the face frame', { k: k('dff'), soft: true }) : null);

    const tk = c.toeKick;
    const toe = card('Toe kick',
      grid(
        field('Style', select(tk, 'style', [['none', 'None'], ['notched', 'Notched sides'], ['platform', 'Separate base platform']], { k: k('toe') })),
        tk.style !== 'none' ? field('Height', dim(tk, 'height', { k: k('toeh') })) : null,
        tk.style !== 'none' ? field('Setback', dim(tk, 'depth', { k: k('toed') }), isFF ? 'From face of face frame' : 'From front of box') : null,
      ));

    const box = card('Box',
      grid(
        field('Back', select(c.back, 'style', [['none', 'None'], ['inset', 'Inset in rabbets'], ['applied', 'Applied (nailed on)']], { k: k('back') })),
        c.back.style === 'inset' ? field('Rabbet depth', dim(c.back, 'rabbetDepth', { k: k('rab') }), 'Into the side thickness') : null,
        field('Top', select(c.top, 'style', [['stretchers', 'Stretchers'], ['full', 'Full panel'], ['none', 'None']], { k: k('top') })),
        c.top.style === 'stretchers' ? field('Stretcher width', dim(c.top, 'stretcherWidth', { k: k('strw') })) : null,
        field('Joinery', select(c.joinery, 'style', [['butt', 'Butt (screws / pocket)'], ['dado', 'Dadoes']], { k: k('join') })),
        c.joinery.style === 'dado' ? field('Dado depth', dim(c.joinery, 'dadoDepth', { k: k('dado') })) : null,
        field('Hanging rails', num(c.back, 'nailers', { min: 0, max: 4, k: k('nail') })),
        +c.back.nailers > 0 ? field('Rail width', dim(c.back, 'nailerWidth', { k: k('nailw') })) : null,
      ));

    const sh = c.shelves;
    const shelves = card('Shelves',
      grid(
        field('Count', num(sh, 'count', { min: 0, max: 20, k: k('shn') })),
        field('Type', select(sh, 'type', [['adjustable', 'Adjustable (pins)'], ['fixed', 'Fixed']], { k: k('sht'), soft: true })),
        field('Front setback', dim(sh, 'setback', { k: k('shs') })),
        sh.type === 'adjustable' ? field('Side clearance', dim(sh, 'clearance', { k: k('shc') }), 'Total, both sides') : null,
      ));

    const f = c.faceFrame;
    const ff = isFF ? card('Face frame',
      grid(
        field('Stile width', dim(f, 'stile', { k: k('ffs') })),
        field('Top rail', dim(f, 'topRail', { k: k('fft') })),
        field('Bottom rail', dim(f, 'bottomRail', { k: k('ffb') }), 'Bottom panel sits flush with its top'),
        field('Mid rail', dim(f, 'midRail', { k: k('ffm') })),
        field('Side overhang', dim(f, 'overhang', { k: k('ffo') }), 'Per side, for scribing'),
        field('Fronts', select(f, 'fronts', [['overlay', `Overlay (${fmtU(P.settings.overlay)})`], ['inset', 'Inset']], { k: k('fff') })),
      ),
      check(f, 'centerStile', 'Center stile between pairs of doors', { k: k('ffcs') }),
      f.centerStile ? grid(field('Center stile width', dim(f, 'centerStileWidth', { k: k('ffcw') }))) : null,
    ) : null;

    const secRows = c.sections.map((s, i) => {
      const mv = (d) => { const j = i + d; if (j < 0 || j >= c.sections.length) return; c.sections.splice(i, 1); c.sections.splice(j, 0, s); commit(); };
      return h('div', { class: 'sec-row' },
        h('span', { class: 'sec-n' }, i + 1),
        select(s, 'kind', [['door', 'Door(s)'], ['drawer', 'Drawer'], ['false', 'False front'], ['open', 'Open']], { k: k(`sk${i}`) }),
        s.kind === 'door' ? select(s, 'count', [[1, '1 door'], [2, '2 doors']], { k: k(`sc${i}`) }) : h('span', { class: 'sec-pad' }),
        dim(s, 'height', { k: k(`sh${i}`), allowEmpty: true, placeholder: 'auto' }),
        h('span', { class: 'sec-btns' },
          h('button', { class: 'icon', title: 'Move up', onclick: () => mv(-1) }, '↑'),
          h('button', { class: 'icon', title: 'Move down', onclick: () => mv(1) }, '↓'),
          h('button', { class: 'icon', title: 'Remove', disabled: c.sections.length < 2 ? true : null, onclick: () => { c.sections.splice(i, 1); commit(); } }, '✕')));
    });
    const layout = card('Front layout (top to bottom)',
      h('p', { class: 'muted small' }, isFF
        ? 'Heights are face frame opening heights. Leave blank to share the remaining space.'
        : 'Heights are the space each front occupies (front + gap). Leave blank to share the remaining space.'),
      h('div', { class: 'sec-head' }, h('span'), h('span', {}, 'Kind'), h('span', {}, 'Count'), h('span', {}, `Height (${unitLabel()})`), h('span')),
      secRows,
      h('button', { class: 'ghost small', onclick: () => { c.sections.push({ kind: 'drawer', height: null, count: 1 }); commit(); } }, '+ Add section'));

    return h('section', { class: 'editor', id: 'editor' },
      h('div', { class: 'editor-head' }, h('h2', {}, c.name), actions),
      basics, toe, box, shelves, ff, layout);
  }

  function preview(R) {
    const c = selected();
    if (!c) return h('section', { id: 'preview', class: 'preview' });
    const entry = R.cabinets.find((x) => x.cab.id === c.id);
    const r = entry.r;
    const warn = r.warnings.length ? h('div', { class: 'warnings' }, r.warnings.map((w) => h('div', { class: 'warning' }, '⚠ ', w))) : null;
    const drawings = r.geom ? h('div', { class: 'drawings' },
      h('figure', {}, CAB.drawFront(r.geom, fmt), h('figcaption', {}, 'Front')),
      h('figure', {}, CAB.drawSide(r.geom, fmt), h('figcaption', {}, 'Side section'))) : null;

    const secTable = r.sections.length ? h('table', { class: 'tbl compact' },
      h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Section'), h('th', {}, c.construction === 'faceframe' ? 'Opening' : 'Zone'), h('th', {}, 'Front(s)'), h('th', {}, 'Drawer box (W × H × D)'))),
      h('tbody', {}, r.sections.map((s) => h('tr', {},
        h('td', {}, s.index + 1),
        h('td', {}, { door: s.count === 2 ? 'Doors (pair)' : 'Door', drawer: 'Drawer', false: 'False front', open: 'Open' }[s.kind]),
        h('td', {}, `${fmt(s.open.w)} × ${fmt(s.open.h)}`),
        h('td', {}, s.fronts && s.fronts.length ? `${s.fronts.length > 1 ? s.fronts.length + ' × ' : ''}${fmt(s.fronts[0].w)} × ${fmt(s.fronts[0].h)}` : '—'),
        h('td', {}, s.box ? `${fmt(s.box.w)} × ${fmt(s.box.h)} × ${fmt(s.box.d)}` : '—'))))) : null;

    const parts = CAB.consolidate(r.parts.map((p) => ({ ...p, cabinet: c.name })), true);
    const qty = Math.max(1, c.qty || 1);
    return h('section', { id: 'preview', class: 'preview' },
      warn, drawings,
      h('p', { class: 'muted small' }, `Interior: ${fmtU(r.interior?.w)} wide × ${fmtU(r.interior?.d)} deep.`),
      secTable,
      h('h3', {}, `Parts for one ${c.name}`, qty > 1 ? h('span', { class: 'muted' }, ` (building ${qty})`) : null),
      partsTable(parts, false));
  }

  function partsTable(parts, showCabs) {
    const byMat = groupBy(parts, (p) => p.materialId);
    const rows = [];
    for (const [mid, list] of byMat) {
      const m = matById(mid);
      rows.push(h('tr', { class: 'mat-row' }, h('td', { colspan: showCabs ? 7 : 6 }, m ? m.name : mid, h('span', { class: 'muted' }, m ? `  ${fmtU(m.thickness)} actual` : ''))));
      for (const p of list) rows.push(h('tr', {},
        h('td', {}, p.name),
        h('td', { class: 'n' }, p.qty),
        h('td', { class: 'n' }, fmt(p.L)),
        h('td', { class: 'n' }, fmt(p.W)),
        h('td', { class: 'n' }, fmt(p.T)),
        showCabs ? h('td', { class: 'cabs' }, p.cabinets.join(', ')) : null,
        h('td', { class: 'notes' }, p.notes.join('; '))));
    }
    return h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {},
        h('th', {}, 'Part'), h('th', { class: 'n' }, 'Qty'),
        h('th', { class: 'n', title: 'Along the grain' }, `Length (${unitLabel()})`), h('th', { class: 'n' }, `Width (${unitLabel()})`), h('th', { class: 'n' }, 'Thick'),
        showCabs ? h('th', {}, 'Cabinets') : null, h('th', {}, 'Notes'))),
      h('tbody', {}, rows));
  }

  function groupBy(arr, fn) {
    const m = new Map();
    for (const x of arr) { const k = fn(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
    return m;
  }

  // ------------------------------------------------------------------ cut list tab
  function cutListPage(R) {
    if (!P.cabinets.length) return h('p', { class: 'muted' }, 'Add some cabinets first.');
    const plan = CAB.planMaterials(P, R.parts);
    const parts = CAB.consolidate(R.parts, ui.group);
    const totalCabs = P.cabinets.reduce((a, c) => a + Math.max(1, c.qty || 1), 0);

    const shopping = h('table', { class: 'tbl compact' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Material'), h('th', { class: 'n' }, 'Buy'), h('th', { class: 'n' }, 'Yield'), h('th', { class: 'n' }, 'Est. cost'))),
      h('tbody', {},
        plan.sheets.map((s) => h('tr', {},
          h('td', {}, s.mat.name, s.oversize.length ? h('span', { class: 'bad-text' }, ` (${s.oversize.length} part(s) bigger than a sheet)`) : null),
          h('td', { class: 'n' }, `${s.count} sheet${s.count === 1 ? '' : 's'}`),
          h('td', { class: 'n' }, s.count ? Math.round((s.area / (s.count * s.mat.length * s.mat.width)) * 100) + '%' : '—'),
          h('td', { class: 'n' }, money(s.cost)))),
        plan.lumber.map((l) => h('tr', {},
          h('td', {}, l.mat.name, h('div', { class: 'muted small' }, l.groups.map((g) => `${g.bars.length} × ${fmtU(l.mat.length)} sticks ripped to ${fmtU(g.width)}${g.tooWide ? ' (wider than stock!)' : ''}`).join('; '))),
          h('td', { class: 'n' }, `${l.boards} board${l.boards === 1 ? '' : 's'}`, h('div', { class: 'muted small' }, `${fmt(l.mat.width)} × ${fmt(l.mat.length)}, ≈${Math.round(l.bf * 10) / 10} bd ft`)),
          h('td', { class: 'n' }, ''),
          h('td', { class: 'n' }, money(l.cost)))),
        R.banding > 0 ? h('tr', {}, h('td', {}, 'Edge banding'), h('td', { class: 'n' }, `${Math.ceil((R.banding * (1 + P.settings.bandWaste)) / 12)} ft`), h('td'), h('td')) : null,
        h('tr', { class: 'total' }, h('td', {}, 'Total'), h('td'), h('td'), h('td', { class: 'n' }, money(plan.cost)))));

    const hw = R.hardware;
    const slides = Object.entries(hw.slides).sort((a, b) => +a[0] - +b[0]);
    const hardware = h('table', { class: 'tbl compact' }, h('tbody', {},
      hw.hinges ? h('tr', {}, h('td', {}, 'Hinges'), h('td', { class: 'n' }, hw.hinges)) : null,
      slides.map(([len, n]) => h('tr', {}, h('td', {}, `Drawer slides, ${fmtU(+len)} (pairs)`), h('td', { class: 'n' }, n))),
      hw.pins ? h('tr', {}, h('td', {}, 'Shelf pins'), h('td', { class: 'n' }, hw.pins)) : null,
      hw.pulls ? h('tr', {}, h('td', {}, 'Pulls / knobs'), h('td', { class: 'n' }, hw.pulls)) : null));

    const warnings = R.warnings.length ? card('Warnings', R.warnings.map((w) => h('div', { class: 'warning' }, h('b', {}, w.cabinet + ': '), w.msg))) : null;

    return h('div', { class: 'cutlist' },
      h('div', { class: 'page-head' },
        h('div', {}, h('h2', {}, P.name, ' — cut list'), h('p', { class: 'muted' }, `${totalCabs} cabinet${totalCabs === 1 ? '' : 's'}, ${R.parts.reduce((a, p) => a + p.qty, 0)} parts. Length runs with the grain.`)),
        h('div', { class: 'actions no-print' },
          check(ui, 'group', 'Merge identical parts'),
          h('button', { class: 'ghost', onclick: () => exportCSV(parts) }, 'Export CSV'),
          h('button', { class: 'ghost', onclick: () => window.print() }, 'Print'))),
      warnings,
      h('div', { class: 'two-col' }, card('Shopping list', shopping), card('Hardware', hardware)),
      card('Parts', partsTable(parts, true)));
  }

  // ------------------------------------------------------------------ layout tab
  function layoutPage(R) {
    if (!P.cabinets.length) return h('p', { class: 'muted' }, 'Add some cabinets first.');
    const plan = CAB.planMaterials(P, R.parts);
    const S = P.settings;
    const blocks = [];
    for (const s of plan.sheets) {
      blocks.push(h('section', { class: 'card sheet-group' },
        h('h3', {}, s.mat.name, h('span', { class: 'muted' }, ` · ${s.count} sheet${s.count === 1 ? '' : 's'} of ${fmt(s.mat.length)} × ${fmt(s.mat.width)}`)),
        s.oversize.length ? h('div', { class: 'warning' }, '⚠ Too big for one sheet: ', s.oversize.map((p) => `${p.cabinet} ${p.name} (${fmt(p.L)} × ${fmt(p.W)})`).join(', ')) : null,
        h('div', { class: 'sheets' }, s.sheets.map((sh, i) => h('figure', { class: 'sheet-fig' },
          CAB.drawSheet(sh, s.mat, fmt),
          h('figcaption', {}, `Sheet ${i + 1} · ${sh.placements.length} parts · ${Math.round(sh.util * 100)}% used`))))));
    }
    for (const l of plan.lumber) {
      blocks.push(h('section', { class: 'card sheet-group' },
        h('h3', {}, l.mat.name, h('span', { class: 'muted' }, ` · ${fmt(l.mat.length)} sticks`)),
        l.groups.map((g) => h('div', { class: 'stick-group' },
          h('h4', {}, `Ripped to ${fmtU(g.width)} — ${g.bars.length} stick${g.bars.length === 1 ? '' : 's'}`, h('span', { class: 'muted' }, ` (${g.perBoard} per ${fmtU(l.mat.width)} board)`)),
          g.oversize.length ? h('div', { class: 'warning' }, '⚠ Longer than stock: ', g.oversize.map((c) => `${c.cabinet} ${c.name} ${fmtU(c.len)}`).join(', ')) : null,
          g.bars.map((b) => CAB.drawStick(b, l.mat.length, g.width, fmt))))));
    }
    return h('div', {},
      h('div', { class: 'page-head' },
        h('div', {}, h('h2', {}, 'Sheet layout'),
          h('p', { class: 'muted' }, `Guillotine cuts with a ${fmtU(S.kerf)} kerf${S.trim ? `, ${fmtU(S.trim)} edge trim` : ''}. Grain runs left to right${S.allowRotate ? '; parts may be rotated' : ''}. Hover a part for details.`)),
        h('div', { class: 'actions no-print' }, check(S, 'allowRotate', 'Allow rotating grained parts'), h('button', { class: 'ghost', onclick: () => window.print() }, 'Print'))),
      blocks);
  }

  // ------------------------------------------------------------------ 3D tab
  function view3dPage(R) {
    const V = P.settings.view;
    if (!P.cabinets.length) return h('p', { class: 'muted pad' }, 'Add some cabinets first.');
    const color = (key, label) => h('label', { class: 'check' },
      h('input', { type: 'color', value: V[key], oninput: (e) => { V[key] = e.target.value; commitSoft(); } }), h('span', {}, label));
    const c = selected();
    const n = P.cabinets.reduce((a, x) => a + Math.max(1, x.qty || 1), 0);
    const info = c
      ? h('div', { class: 'sel-info' },
        h('b', {}, c.name), ` ${fmt(c.width)} × ${fmt(c.height)} × ${fmt(c.depth)}`, c.qty > 1 ? ` ×${c.qty}` : '',
        h('button', { class: 'ghost small', onclick: () => { ui.tab = 'design'; history.replaceState(null, '', '#design'); commit(); } }, 'Edit'))
      : h('div', { class: 'sel-info muted' }, 'Click a cabinet to select it.');
    const snapshot = () => {
      const url = CAB.view3dSnapshot && CAB.view3dSnapshot();
      if (!url) return;
      const a = h('a', { href: url, download: `${slug()}-3d.png` });
      document.body.append(a); a.click(); a.remove();
    };
    return h('div', { class: 'view3d-wrap' },
      h('div', { class: 'toolbar3d no-print' },
        check(V, 'showFronts', 'Doors & drawer fronts', { soft: true }),
        check(V, 'countertop', 'Countertop', { soft: true }),
        h('label', { class: 'check' }, h('span', {}, 'Wall cabinets start at'), h('span', { class: 'inline-dim' }, dim(V, 'wallBottom', { k: 'v3wb' })), h('span', { class: 'muted' }, 'above floor')),
        color('finish', 'Face frame & fronts'),
        color('counterColor', 'Countertop'),
        h('span', { class: 'spacer' }),
        h('button', { class: 'ghost small', onclick: () => CAB.view3dReset && CAB.view3dReset() }, 'Reset view'),
        h('button', { class: 'ghost small', onclick: () => CAB.view3dReset && CAB.view3dReset('front') }, 'Front view'),
        h('button', { class: 'ghost small', onclick: snapshot }, 'Save image')),
      h('div', { id: 'view3d', class: 'view3d' }, h('div', { class: 'loading' }, 'Loading 3D…')),
      h('div', { class: 'status3d' }, info,
        h('span', { class: 'muted small' }, `${n} cabinet${n === 1 ? '' : 's'} in list order: base and wall cabinets each follow their own row; tall cabinets span both. Drag to orbit, right-drag to pan, scroll to zoom.`)));
  }

  function mount3d(R) {
    const host = document.getElementById('view3d');
    if (!host) return;
    CAB.loadThree().then(() => {
      if (ui.tab !== '3d' || !host.isConnected) return;
      const l = host.querySelector('.loading');
      if (l) l.remove();
      const V = P.settings.view;
      const layout = CAB.layoutScene(P, R, V);
      CAB.mount3d(host, layout, {
        finish: V.finish, counterColor: V.counterColor, selectedId: ui.sel,
        onSelect: (id) => { if (id && id !== ui.sel) { ui.sel = id; commit(); } },
      });
    }).catch((e) => { host.textContent = '3D view could not load: ' + e.message; });
  }

  // ------------------------------------------------------------------ settings tab
  function settingsPage() {
    const S = P.settings;
    const matRows = P.materials.map((m) => h('tr', {},
      h('td', {}, text(m, 'name', { class: 'wide' })),
      h('td', {}, select(m, 'kind', [['sheet', 'Sheet'], ['lumber', 'Lumber']])),
      h('td', {}, dim(m, 'thickness', { positive: true })),
      h('td', {}, dim(m, 'length', { positive: true })),
      h('td', {}, dim(m, 'width', { positive: true })),
      h('td', { class: 'c' }, m.kind === 'sheet' ? h('input', { type: 'checkbox', checked: m.grain, onchange: (e) => { m.grain = e.target.checked; save(); } }) : '—'),
      h('td', { class: 'c' }, m.kind === 'sheet' ? h('input', { type: 'checkbox', checked: m.band, onchange: (e) => { m.band = e.target.checked; save(); } }) : '—'),
      h('td', {}, num(m, 'price', { step: 0.01 })),
      h('td', {}, h('button', { class: 'icon', title: 'Delete material', onclick: () => {
        const used = Object.entries(P.assign).filter(([, v]) => v === m.id).map(([k]) => k);
        if (used.length) { alert(`"${m.name}" is still used for: ${used.join(', ')}. Assign something else first.`); return; }
        P.materials.splice(P.materials.indexOf(m), 1);
        commit();
      } }, '✕'))));

    const matOptions = P.materials.map((m) => [m.id, m.name]);
    const assign = CAB.roles.map(([role, label]) => field(label, select(P.assign, role, matOptions)));

    return h('div', { class: 'settings' },
      card('Materials',
        h('p', { class: 'muted small' }, 'Thickness is the actual measured thickness (plywood is usually under nominal). Sheet length is the grain direction. Lumber length/width is the stock board you buy. Price is per sheet, or per board foot for lumber.'),
        h('table', { class: 'tbl mats' },
          h('thead', {}, h('tr', {}, ['Name', 'Kind', `Thick (${unitLabel()})`, `Length (${unitLabel()})`, `Width (${unitLabel()})`, 'Grain', 'Edge band', 'Price', ''].map((t) => h('th', {}, t)))),
          h('tbody', {}, matRows)),
        h('button', { class: 'ghost small', onclick: () => { P.materials.push({ id: CAB.uid(), name: 'New material', kind: 'sheet', thickness: 0.75, length: 96, width: 48, grain: true, band: true, price: 0 }); commit(); } }, '+ Add material')),
      card('What each part is made from', h('div', { class: 'grid wide' }, ...assign)),
      h('div', { class: 'two-col' },
        card('Doors & drawer fronts',
          grid(
            field('Door style', select(S, 'doorStyle', [['slab', 'Slab'], ['shaker', 'Shaker (5-piece)']])),
            field('Drawer front style', select(S, 'drawerFrontStyle', [['slab', 'Slab'], ['shaker', 'Shaker (5-piece)']])),
            field('Gap between fronts', dim(S, 'frontGap'), 'Frameless reveal; gap between door pairs'),
            field('Overlay', dim(S, 'overlay'), 'Face frame overlay per edge'),
            field('Inset reveal', dim(S, 'insetGap'), 'Per edge, inset fronts'),
          ),
          h('h4', {}, 'Shaker frame'),
          grid(
            field('Stile width', dim(S.shaker, 'stile')),
            field('Rail width', dim(S.shaker, 'rail')),
            field('Tenon length', dim(S.shaker, 'tenon'), 'Added to each rail end'),
            field('Panel groove depth', dim(S.shaker, 'groove')),
            field('Panel clearance', dim(S.shaker, 'panelGap'), 'Per edge, in the groove'),
          )),
        card('Drawer boxes',
          grid(
            field('Slide clearance', dim(S.drawer, 'slideClearance'), 'Total width: side-mount ≈ 1", undermount ≈ 13/32"'),
            field('Height clearance', dim(S.drawer, 'heightClearance'), 'Opening height minus box height'),
            field('Bottom groove depth', dim(S.drawer, 'bottomGroove')),
            field('Rear clearance', dim(S.drawer, 'rearClearance'), 'Space behind the box'),
            field('Fixed box depth', dim(S.drawer, 'fixedDepth', { allowEmpty: true, placeholder: 'auto' }), 'Blank = longest slide that fits'),
          ),
          field('Available slide lengths (inches)', (() => {
            const inp = h('input', { type: 'text', value: S.drawer.slideLengths.join(', ') });
            inp.addEventListener('change', () => {
              const v = inp.value.split(/[,\s]+/).map(Number).filter((x) => x > 0);
              if (!v.length) { inp.classList.add('bad'); return; }
              S.drawer.slideLengths = v.sort((a, b) => a - b);
              inp.classList.remove('bad');
              save();
            });
            return inp;
          })()))),
      card('Cutting & defaults',
        grid(
          field('Saw kerf', dim(S, 'kerf')),
          field('Sheet edge trim', dim(S, 'trim'), 'Removed from each sheet edge'),
          field('Lumber waste', num(S, 'lumberWaste', { step: 0.05 }), 'Fraction, e.g. 0.15'),
          field('New cabinets', select(S, 'defaultConstruction', [['faceframe', 'Face frame'], ['frameless', 'Frameless']])),
        ),
        check(S, 'allowRotate', 'Allow rotating grained parts on sheets'),
        h('div', { class: 'actions' },
          h('button', { class: 'ghost', onclick: () => { if (confirm('Reset settings and materials to defaults? Cabinets are kept.')) { P.settings = CAB.defaultSettings(); P.materials = CAB.defaultMaterials(); P.assign = CAB.defaultAssign(); commit(); } } }, 'Reset settings to defaults'),
          h('button', { class: 'ghost', onclick: () => { if (confirm('Replace the current project with the example kitchen?')) { P = CAB.newProject(true); ui.sel = P.cabinets[0].id; commit(); } } }, 'Load example project'))));
  }

  // ------------------------------------------------------------------ export
  function download(name, mime, data) {
    const a = h('a', { href: URL.createObjectURL(new Blob([data], { type: mime })), download: name });
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  }
  const slug = () => (P.name || 'project').replace(/[^\w-]+/g, '-').toLowerCase();
  function exportJSON() {
    download(`${slug()}.cabinets.json`, 'application/json', JSON.stringify(P, null, 2));
  }
  function exportCSV(parts) {
    const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = [['Material', 'Part', 'Qty', `Length (${unitLabel()})`, `Width (${unitLabel()})`, `Thickness (${unitLabel()})`, 'Cabinets', 'Notes']];
    for (const p of parts) {
      const m = matById(p.materialId);
      rows.push([m ? m.name : p.materialId, p.name, p.qty, fmt(p.L), fmt(p.W), fmt(p.T), p.cabinets.join(' '), p.notes.join('; ')]);
    }
    download(`${slug()}-cutlist.csv`, 'text/csv', rows.map((r) => r.map(q).join(',')).join('\n'));
  }

  // settings page edits change computed results everywhere; re-render on tab switch is enough,
  // but keep the header's units/precision changes immediate.
  render();
})();
